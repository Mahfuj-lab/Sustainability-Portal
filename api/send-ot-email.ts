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

const env = (k: string): string => (process.env[k] || '').trim();

const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const clip = (v: unknown, max: number): string => String(v ?? '').slice(0, max);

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

async function verifyFirebaseToken(idToken: string): Promise<boolean> {
  const key = env('FIREBASE_API_KEY');
  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!r.ok) return false;
    const j = (await r.json()) as { users?: unknown[] };
    return Array.isArray(j.users) && j.users.length > 0;
  } catch {
    return false;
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

  // Optional caller authentication (Firebase ID token).
  if (env('FIREBASE_API_KEY')) {
    const h = req.headers.authorization;
    const bearer = (Array.isArray(h) ? h[0] : h) || '';
    const idToken = bearer.replace(/^Bearer\s+/i, '');
    if (!idToken || !(await verifyFirebaseToken(idToken))) {
      res.status(401).json({ sent: false, error: 'Unauthorized' });
      return;
    }
  }

  let body: Payload;
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as Payload;
  } catch {
    res.status(400).json({ sent: false, error: 'Invalid JSON body' });
    return;
  }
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