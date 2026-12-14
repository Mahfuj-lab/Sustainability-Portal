import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Vercel Serverless Function — POST /api/send-ot-email
 *
 * Sends the Extra OT approval-flow notification emails (with Yes / No action buttons).
 *
 * Providers (first one configured wins):
 *   1. Resend  -> RESEND_API_KEY                      (plain HTTPS, no extra dependency)
 *   2. SMTP    -> SMTP_HOST, SMTP_USER, SMTP_PASS     (needs `npm i nodemailer`)
 *                 optional: SMTP_PORT (default 587), SMTP_SECURE ("true" for 465)
 *
 * Sender:       OT_MAIL_FROM   e.g. "Epyllion OT Monitoring <ot@yourdomain.com>"
 *               (falls back to SMTP_USER / Resend's onboarding sender)
 *
 * Hardening (all optional but recommended):
 *   OT_ALLOWED_DOMAINS   comma list, e.g. "epyllion.com,epyllion-group.com" -> recipients limited to these domains
 *   PORTAL_BASE_URL      e.g. "https://portal.yourdomain.com" -> action-button links must start with it
 *   FIREBASE_API_KEY     your Firebase web API key -> caller must send a valid Firebase ID token (Authorization: Bearer ...)
 *   AUTH_OTP_SECRET      optional private secret for auth OTP challenges (falls back to a configured mail-provider secret)
 *
 * When no provider is configured the endpoint answers 200 { sent:false, mode:"portal-only" } so the
 * portal keeps working and logs the step as "Portal-Only Mode".
 */

type Req = {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
};
type Res = {
  status: (code: number) => Res;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
  end: () => void;
};

type EmailKind = 'approval_request' | 'sent_back' | 'returned_ie' | 'final_approved';
type AuthOtpPurpose = 'password_reset' | 'inactivity';

interface AuthOtpRequest {
  kind: 'auth_otp_send' | 'auth_otp_verify';
  purpose: AuthOtpPurpose;
  email: string;
  code?: string;
  challenge?: string;
}

interface AuthOtpChallenge {
  email: string;
  purpose: AuthOtpPurpose;
  expiresAt: number;
  nonce: string;
  signature: string;
}

interface OtSummary {
  reqNo?: string;
  date?: string;
  department?: string;
  line?: string;
  window?: string;
  hours?: number;
  ms?: number;
  nms?: number;
  worker?: number;
  totalManpower?: number;
  manHours?: number;
  ieRemarks?: string;
  justificationType?: string;
  justification?: string;
  submittedBy?: string;
  status?: string;
  approvedAt?: string;
  departments?: Array<{
    department?: string;
    window?: string;
    hours?: number;
    ms?: number;
    nms?: number;
    worker?: number;
    totalManpower?: number;
    manHours?: number;
  }>;
}

interface Payload {
  kind: EmailKind;
  to: string[];
  cc?: string[];
  unitName?: string;
  recipientRole?: string;
  stageLabel?: string;
  request?: OtSummary;
  comment?: { by?: string; text?: string };
  actions?: { yesUrl?: string; noUrl?: string; yesLabel?: string; noLabel?: string };
  portalUrl?: string;
}

const KINDS: EmailKind[] = ['approval_request', 'sent_back', 'returned_ie', 'final_approved'];
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;
const AUTH_OTP_TTL_MS = 10 * 60 * 1000;
const authOtpSendHistory = new Map<string, number[]>();
const authOtpVerifyHistory = new Map<string, number[]>();

const env = (k: string): string => (process.env[k] || '').trim();

const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const clip = (v: unknown, max: number): string => String(v ?? '').slice(0, max);

const authOtpSecret = (): string =>
  env('AUTH_OTP_SECRET') || env('RESEND_API_KEY') || env('SMTP_PASS');

const getBearerToken = (req: Req): string => {
  const header = req.headers.authorization;
  const bearer = (Array.isArray(header) ? header[0] : header) || '';
  return bearer.replace(/^Bearer\s+/i, '');
};

function isAuthOtpPurpose(value: unknown): value is AuthOtpPurpose {
  return value === 'password_reset' || value === 'inactivity';
}

function isWithinRateLimit(history: Map<string, number[]>, key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (history.get(key) || []).filter(timestamp => now - timestamp < windowMs);
  if (recent.length >= limit) {
    history.set(key, recent);
    return false;
  }
  recent.push(now);
  history.set(key, recent);
  if (history.size > 5000) {
    for (const [entryKey, timestamps] of history) {
      if (!timestamps.some(timestamp => now - timestamp < windowMs)) history.delete(entryKey);
    }
  }
  return true;
}

function buildOtpSignature(secret: string, email: string, purpose: AuthOtpPurpose, expiresAt: number, nonce: string, code: string): string {
  return createHmac('sha256', secret)
    .update(`${email}\n${purpose}\n${expiresAt}\n${nonce}\n${code}`)
    .digest('hex');
}

async function sendAuthOtpEmail(email: string, code: string, purpose: AuthOtpPurpose): Promise<void> {
  const subject = purpose === 'password_reset'
    ? 'Your Sustainability Portal password verification code'
    : 'Your Sustainability Portal security verification code';
  const purposeText = purpose === 'password_reset' ? 'password reset' : '15-day security verification';
  const text = `Your ${purposeText} code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#0F172A"><h2 style="color:#008542">${esc(subject)}</h2><p>Use this code to continue with ${esc(purposeText)}:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px;padding:12px 0">${esc(code)}</p><p style="color:#64748B">This code expires in 10 minutes. If you did not request it, ignore this email.</p><p style="font-size:11px;color:#64748B">Epyllion ESG &amp; Operations Portal</p></div>`;
  const hasResend = !!env('RESEND_API_KEY');
  const hasSmtp = !!(env('SMTP_HOST') && env('SMTP_USER') && env('SMTP_PASS'));
  if (!hasResend && !hasSmtp) throw new Error('Email provider is not configured.');

  const from = env('OT_MAIL_FROM')
    || (hasResend ? 'Epyllion Portal <onboarding@resend.dev>' : `Epyllion Portal <${env('SMTP_USER')}>`);
  if (hasResend) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], subject, html, text }),
    });
    const result = await response.json().catch(() => ({})) as { message?: string };
    if (!response.ok) throw new Error(result.message || `Email provider responded with HTTP ${response.status}.`);
    return;
  }

  const moduleName = 'nodemailer';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const imported: any = await import(moduleName);
  const mailer = imported.default || imported;
  const port = Number(env('SMTP_PORT') || 587);
  const transport = mailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: env('SMTP_SECURE') ? env('SMTP_SECURE') === 'true' : port === 465,
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
  });
  await transport.sendMail({ from, to: email, subject, html, text });
}

function cleanEmails(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const allowed = env('OT_ALLOWED_DOMAINS')
    .toLowerCase()
    .split(/[,\s;]+/)
    .filter(Boolean);
  const out = new Set<string>();
  for (const raw of list) {
    const e = String(raw || '').trim().toLowerCase();
    if (!EMAIL_RE.test(e) || e.length > 254) continue;
    if (allowed.length && !allowed.includes(e.split('@')[1])) continue;
    out.add(e);
  }
  return [...out].slice(0, 25);
}

function safeUrl(u: unknown): string {
  const url = String(u || '').trim();
  if (!url || url.length > 1500) return '';
  const base = env('PORTAL_BASE_URL').replace(/\/+$/, '');
  if (base) return url.startsWith(base + '/') || url === base ? url : '';
  return /^https:\/\//i.test(url) || /^http:\/\/localhost(:\d+)?\//i.test(url) ? url : '';
}

function subjectOf(p: Payload): string {
  const no = p.request?.reqNo || 'OT Request';
  const unit = p.unitName ? ` | ${p.unitName}` : '';
  switch (p.kind) {
    case 'final_approved':
      return `[Approved] Extra OT ${no}${unit}`;
    case 'sent_back':
      return `[Action Required] Extra OT ${no} sent back for justification${unit}`;
    case 'returned_ie':
      return `[Returned] Extra OT ${no} returned to IE Team${unit}`;
    default:
      return `[Action Required] Extra OT ${no} — ${p.stageLabel || 'Approval'}${unit}`;
  }
}

function introOf(p: Payload): string {
  switch (p.kind) {
    case 'final_approved':
      return 'The following Extra OT request has been <b>fully approved</b> by the COO. Please find the approved summary below for your records and necessary action.';
    case 'sent_back':
      return 'The following Extra OT request has been <b>sent back to the GP Team</b> with a comment. Please review the feedback, update the justification and forward it again.';
    case 'returned_ie':
      return 'The following Extra OT request has been <b>returned to the IE Team</b> by the GP Team. Please correct the entry and resubmit it from the portal.';
    default:
      return 'An Extra OT request is waiting for your decision. You can act directly from this email (one click) or open it inside the portal.';
  }
}

function buildHtml(p: Payload): string {
  const r = p.request || {};
  const accent = p.kind === 'final_approved' ? '#008542' : p.kind === 'approval_request' ? '#008542' : '#E59819';
  const rows: Array<[string, string]> = [
    ['Request No.', r.reqNo || '—'],
    ['Unit', p.unitName || '—'],
    ['OT Date', r.date || '—'],
    ['Department / Section / Line', [r.department, r.line].filter(Boolean).join(' / ') || '—'],
    ['OT Time Window', `${r.window || '—'}${r.hours != null ? ` (${r.hours} hrs)` : ''}`],
    ['Management Staff (MS)', String(r.ms ?? 0)],
    ['Non-Management Staff (NMS)', String(r.nms ?? 0)],
    ['Worker', String(r.worker ?? 0)],
    ['Total Manpower', String(r.totalManpower ?? 0)],
    ['Total OT Man-Hours', String(r.manHours ?? 0)],
    ['IE Remarks', r.ieRemarks || '—'],
    ['Justification', r.justificationType ? `${r.justificationType}${r.justification ? ' — ' + r.justification : ''}` : '—'],
    ['Submitted By', r.submittedBy || '—'],
    ['Current Status', r.status || p.stageLabel || '—'],
  ];
  if (r.approvedAt) rows.push(['Approved At', r.approvedAt]);

  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;border:1px solid #E2E8F0;background:#F4F7F6;font-weight:600;color:#334155;width:38%;font-size:13px">${esc(k)}</td>` +
        `<td style="padding:8px 12px;border:1px solid #E2E8F0;color:#0F172A;font-size:13px">${esc(v)}</td></tr>`,
    )
    .join('');

  const departmentRows = (r.departments || [])
    .map(department =>
      `<tr><td style="padding:7px 10px;border:1px solid #E2E8F0">${esc(department.department || '—')}</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0">${esc(department.window || '—')}</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">${esc(department.hours ?? 0)}</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">${esc(department.ms ?? 0)} / ${esc(department.nms ?? 0)} / ${esc(department.worker ?? 0)}</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">${esc(department.totalManpower ?? 0)}</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">${esc(department.manHours ?? 0)}</td></tr>`,
    )
    .join('');
  const departmentBreakdown = departmentRows
    ? `<h3 style="font-size:14px;margin:20px 0 8px;color:#0F172A">Department Breakdown</h3>` +
      `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:12px">` +
      `<thead><tr style="background:#F4F7F6;font-weight:600"><td style="padding:7px 10px;border:1px solid #E2E8F0">Department</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0">OT Window</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">OT Hours</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">MS / NMS / Worker</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">Manpower</td>` +
      `<td style="padding:7px 10px;border:1px solid #E2E8F0;text-align:right">Man-Hours</td></tr></thead><tbody>${departmentRows}</tbody></table>`
    : '';

  const yes = safeUrl(p.actions?.yesUrl);
  const no = safeUrl(p.actions?.noUrl);
  const buttons =
    yes || no
      ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0 6px"><tr>` +
        (yes
          ? `<td style="padding-right:12px"><a href="${esc(yes)}" style="display:inline-block;background:#008542;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px">${esc(clip(p.actions?.yesLabel || '✅ Yes — Approve / Acknowledge', 80))}</a></td>`
          : '') +
        (no
          ? `<td><a href="${esc(no)}" style="display:inline-block;background:#B91C1C;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px">${esc(clip(p.actions?.noLabel || '❌ No — Send Back with Comment', 80))}</a></td>`
          : '') +
        `</tr></table><p style="font-size:12px;color:#64748B;margin:6px 0 0">You must be signed in to the portal. Each link works once; after it is used the request moves on.</p>`
      : '';

  const comment = p.comment?.text
    ? `<div style="margin:16px 0;padding:12px 14px;border-left:4px solid #E59819;background:#FFF8EC;font-size:13px;color:#0F172A"><b>Comment${p.comment.by ? ' from ' + esc(p.comment.by) : ''}:</b><br/>${esc(clip(p.comment.text, 2000)).replace(/\n/g, '<br/>')}</div>`
    : '';

  const portal = safeUrl(p.portalUrl);
  const portalLink = portal
    ? `<p style="font-size:13px;margin:14px 0 0"><a href="${esc(portal)}" style="color:#008542;font-weight:600">Open in Portal →</a></p>`
    : '';

  return `<!doctype html><html><body style="margin:0;padding:0;background:#F4F7F6;font-family:Segoe UI,Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F4F7F6;padding:24px 0"><tr><td align="center">
<table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background:#ffffff;border:1px solid #CBD5E1;border-radius:12px;overflow:hidden">
<tr><td style="background:${accent};padding:18px 24px;color:#ffffff"><div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:.9">Epyllion Group · Over Time (OT) Monitoring</div>
<div style="font-size:20px;font-weight:700;margin-top:4px">${esc(p.stageLabel || 'Extra OT Notification')}</div></td></tr>
<tr><td style="padding:22px 24px;color:#0F172A;font-size:14px;line-height:1.55">
<p style="margin:0 0 12px">Dear ${esc(p.recipientRole || 'Team')},</p>
<p style="margin:0 0 14px">${introOf(p)}</p>
${comment}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-top:8px">${table}</table>
${departmentBreakdown}
${buttons}${portalLink}
</td></tr>
<tr><td style="padding:14px 24px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B">This is an automated message from the Epyllion ESG &amp; Operations Portal. Please do not forward action links to other people.</td></tr>
</table></td></tr></table></body></html>`;
}

function buildText(p: Payload): string {
  const r = p.request || {};
  const lines = [
    `${p.stageLabel || 'Extra OT Notification'} — ${r.reqNo || ''}`,
    `Unit: ${p.unitName || '-'}`,
    `Date: ${r.date || '-'} | ${r.department || '-'} ${r.line || ''}`,
    `Window: ${r.window || '-'} (${r.hours ?? '-'} hrs)`,
    `MS ${r.ms ?? 0} | NMS ${r.nms ?? 0} | Worker ${r.worker ?? 0} | Total ${r.totalManpower ?? 0} | Man-hours ${r.manHours ?? 0}`,
    ...(r.departments || []).map(department =>
      `  ${department.department || '-'}: ${department.window || '-'} (${department.hours ?? 0} hrs) | MS ${department.ms ?? 0}, NMS ${department.nms ?? 0}, Worker ${department.worker ?? 0}, Total ${department.totalManpower ?? 0} | Man-hours ${department.manHours ?? 0}`,
    ),
    r.justificationType ? `Justification: ${r.justificationType} — ${r.justification || ''}` : '',
    p.comment?.text ? `Comment${p.comment.by ? ' (' + p.comment.by + ')' : ''}: ${p.comment.text}` : '',
  ];
  const yes = safeUrl(p.actions?.yesUrl);
  const no = safeUrl(p.actions?.noUrl);
  if (yes) lines.push(`YES: ${yes}`);
  if (no) lines.push(`NO: ${no}`);
  return lines.filter(Boolean).join('\n');
}

async function firebaseTokenEmail(idToken: string): Promise<string | null> {
  const key = env('FIREBASE_API_KEY');
  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!r.ok) return null;
    const j = await r.json() as { users?: Array<{ email?: string }> };
    return j.users?.[0]?.email || null;
  } catch {
    return null;
  }
}

async function verifyFirebaseToken(idToken: string): Promise<boolean> {
  return !!(await firebaseTokenEmail(idToken));
}

async function handleAuthOtpRequest(req: Req, res: Res, body: AuthOtpRequest): Promise<void> {
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254 || !isAuthOtpPurpose(body.purpose)) {
    res.status(400).json({ sent: false, verified: false, error: 'Invalid authentication OTP request.' });
    return;
  }

  if (body.purpose === 'inactivity') {
    const token = getBearerToken(req);
    if (!env('FIREBASE_API_KEY') || !token) {
      res.status(401).json({ sent: false, verified: false, error: 'A signed-in Firebase account is required.' });
      return;
    }
    const tokenEmail = await firebaseTokenEmail(token);
    if (!tokenEmail || tokenEmail.trim().toLowerCase() !== email) {
      res.status(401).json({ sent: false, verified: false, error: 'The signed-in account does not match this email.' });
      return;
    }
  }

  const secret = authOtpSecret();
  if (!secret) {
    res.status(503).json({ sent: false, verified: false, error: 'Email OTP security is not configured.' });
    return;
  }
  const forwardedFor = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor || 'unknown').split(',')[0].trim();
  const rateKey = `${body.purpose}:${email}:${ip}`;

  if (body.kind === 'auth_otp_send') {
    if (!isWithinRateLimit(authOtpSendHistory, rateKey, 5, 60 * 60 * 1000)) {
      res.status(429).json({ sent: false, error: 'Too many codes requested. Try again later.' });
      return;
    }
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    const expiresAt = Date.now() + AUTH_OTP_TTL_MS;
    const nonce = randomBytes(16).toString('hex');
    const signature = buildOtpSignature(secret, email, body.purpose, expiresAt, nonce, code);
    const challenge = Buffer.from(JSON.stringify({ email, purpose: body.purpose, expiresAt, nonce, signature }))
      .toString('base64url');
    try {
      await sendAuthOtpEmail(email, code, body.purpose);
      res.status(200).json({ sent: true, challenge, expiresInSeconds: AUTH_OTP_TTL_MS / 1000 });
    } catch (error) {
      console.error('Could not send authentication OTP email.', error);
      res.status(503).json({ sent: false, error: 'Could not send the verification email. Try again later.' });
    }
    return;
  }

  if (!isWithinRateLimit(authOtpVerifyHistory, rateKey, 10, 15 * 60 * 1000)) {
    res.status(429).json({ verified: false, error: 'Too many verification attempts. Request a new code later.' });
    return;
  }
  const code = String(body.code || '').trim();
  if (!/^\d{6}$/.test(code) || !body.challenge || body.challenge.length > 2000) {
    res.status(400).json({ verified: false, error: 'Enter the six-digit verification code.' });
    return;
  }
  try {
    const challenge = JSON.parse(Buffer.from(body.challenge, 'base64url').toString('utf8')) as AuthOtpChallenge;
    if (
      challenge.email !== email
      || challenge.purpose !== body.purpose
      || !Number.isFinite(challenge.expiresAt)
      || challenge.expiresAt <= Date.now()
      || typeof challenge.nonce !== 'string'
      || typeof challenge.signature !== 'string'
    ) {
      res.status(400).json({ verified: false, error: 'The verification code expired or is invalid. Request a new code.' });
      return;
    }
    const expected = Buffer.from(buildOtpSignature(secret, email, body.purpose, challenge.expiresAt, challenge.nonce, code), 'hex');
    const actual = Buffer.from(challenge.signature, 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      res.status(400).json({ verified: false, error: 'The verification code is incorrect.' });
      return;
    }
    res.status(200).json({ verified: true, email, purpose: body.purpose });
  } catch {
    res.status(400).json({ verified: false, error: 'The verification code is invalid. Request a new code.' });
  }
}

async function sendViaResend(from: string, p: Payload, to: string[], cc: string[]) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to,
      ...(cc.length ? { cc } : {}),
      subject: subjectOf(p),
      html: buildHtml(p),
      text: buildText(p),
    }),
  });
  const j = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!r.ok) throw new Error(j.message || `Resend responded with HTTP ${r.status}`);
  return j.id || '';
}

async function sendViaSmtp(from: string, p: Payload, to: string[], cc: string[]) {
  const moduleName = 'nodemailer';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nm: any = await import(moduleName).catch(() => null);
  if (!nm) throw new Error('SMTP selected but the "nodemailer" package is not installed (npm i nodemailer).');
  const lib = nm.default || nm;
  const port = Number(env('SMTP_PORT') || 587);
  const transport = lib.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: env('SMTP_SECURE') ? env('SMTP_SECURE') === 'true' : port === 465,
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
  });
  const info = await transport.sendMail({
    from,
    to: to.join(', '),
    ...(cc.length ? { cc: cc.join(', ') } : {}),
    subject: subjectOf(p),
    html: buildHtml(p),
    text: buildText(p),
  });
  return String(info?.messageId || '');
}

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ sent: false, error: 'Method not allowed' });
    return;
  }

  let parsedBody: unknown;
  try {
    parsedBody = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    res.status(400).json({ sent: false, error: 'Invalid JSON body' });
    return;
  }
  if (!parsedBody || typeof parsedBody !== 'object') {
    res.status(400).json({ sent: false, error: 'Invalid request body' });
    return;
  }

  const parsedKind = (parsedBody as { kind?: unknown }).kind;
  if (parsedKind === 'auth_otp_send' || parsedKind === 'auth_otp_verify') {
    await handleAuthOtpRequest(req, res, parsedBody as AuthOtpRequest);
    return;
  }

  // Optional caller authentication (Firebase ID token).
  if (env('FIREBASE_API_KEY')) {
    const idToken = getBearerToken(req);
    if (!idToken || !(await verifyFirebaseToken(idToken))) {
      res.status(401).json({ sent: false, error: 'Unauthorized' });
      return;
    }
  }

  const body = parsedBody as Payload;
  if (!body || !KINDS.includes(body.kind)) {
    res.status(400).json({ sent: false, error: 'Invalid or missing "kind"' });
    return;
  }

  const to = cleanEmails(body.to);
  const cc = cleanEmails(body.cc).filter((e) => !to.includes(e));
  if (!to.length) {
    res.status(400).json({ sent: false, error: 'No valid recipient emails (check OT_ALLOWED_DOMAINS and the routing setup).' });
    return;
  }

  // Trim free-text fields so the endpoint cannot be used to relay large payloads.
  const payload: Payload = {
    ...body,
    unitName: clip(body.unitName, 120),
    recipientRole: clip(body.recipientRole, 120),
    stageLabel: clip(body.stageLabel, 120),
    request: body.request
      ? {
          ...body.request,
          ieRemarks: clip(body.request.ieRemarks, 1500),
          justification: clip(body.request.justification, 2000),
        }
      : {},
  };

  const hasResend = !!env('RESEND_API_KEY');
  const hasSmtp = !!(env('SMTP_HOST') && env('SMTP_USER') && env('SMTP_PASS'));
  if (!hasResend && !hasSmtp) {
    res.status(200).json({
      sent: false,
      mode: 'portal-only',
      reason: 'Email provider not configured (set RESEND_API_KEY or SMTP_HOST / SMTP_USER / SMTP_PASS).',
    });
    return;
  }

  const from =
    env('OT_MAIL_FROM') ||
    (hasResend ? 'Epyllion OT Monitoring <onboarding@resend.dev>' : `Epyllion OT Monitoring <${env('SMTP_USER')}>`);

  try {
    const id = hasResend ? await sendViaResend(from, payload, to, cc) : await sendViaSmtp(from, payload, to, cc);
    res.status(200).json({ sent: true, mode: hasResend ? 'resend' : 'smtp', id, recipients: to.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    res.status(502).json({ sent: false, mode: hasResend ? 'resend' : 'smtp', error: message });
  }
}