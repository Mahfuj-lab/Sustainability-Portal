// =====================================================================================================
// src/modules/AuditFileManager.tsx
// Audit File & AI CAP Command Center  —  Documents → Audit File (doc_audit_file)
//
// PERSISTENCE   Firestore  audit_files/{unit}_{year}            (restGet / restSet)
//               Firestore  portal_file_blobs/{attachmentId}_chunk_{n}  (chunked uploads, ≤10 MB each file)
//               localStorage  audit_files/{unit}_{year}         (instant draft + offline fallback)
// EDIT MODEL    Default LOCKED. The portal's top bar owns Edit / Save Data / Cancel:
//               • `pageEditing` prop → unlocks inputs      • `portal-save-request`  → manual save
//               • `portal-page-cancel` → restore last save  • Auto-save → debounced after every change
//               Print / PDF and Excel export are ALWAYS active (even in View Mode).
// AI            server-side Gemini endpoint (text + vision) with a context-aware offline writer /
//               smart-writer fallback, so every AI button works with or without a key.
//
// PORTAL-WIDE SYNC (named exports below)
//   readAuditCapSummary(unit, year)               → sync, from localStorage
//   loadAuditCapSummary(restGet, unit, year)      → async, Firestore → localStorage fallback
//   auditTickerMessages(summary)                  → string[] for the Dashboard hero ticker
//   window event 'portal-audit-cap-changed'       → fired after every save
//
//   Sustainability Summary:   const s = await loadAuditCapSummary(restGet, unit, year);   // s.closureRate, s.overdueCaps …
//   Dashboard hero ticker:    items.push(...auditTickerMessages(await loadAuditCapSummary(restGet, unit, year)));
// =====================================================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ClipboardCheck, ShieldAlert, CheckCircle2, AlarmClock, Gauge, UploadCloud, Sparkles, FileText,
  Printer, FileSpreadsheet, Plus, Trash2, Eye, Download, Lock, X, ChevronDown, ChevronRight,
  ScanLine, Layers, Table, List, Paperclip, Lightbulb, Camera, RefreshCw, Search, Pencil,
} from 'lucide-react';
import { getUnitSignatoryProfiles, resolveUnitSignatoryProfile } from './SettingsPanel';
import { extractReadableFileText } from './documentTextIndex';
import { blobToDataUrl, cacheFileBlob, dataUrlToBlob, loadFileBlob, saveFileDataUrl } from '../utils/filePersistence';

// ============================================================
// TYPES
// ============================================================
type RestGet = (path: string) => Promise<any>;
type RestSet = (collectionId: string, docId: string, data: any) => Promise<any>;

export interface AuditFileManagerProps {
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole: string;
  pageEditing?: boolean;
  restGet?: RestGet;
  restSet?: RestSet;
}

type Mode = 'standard' | 'pdca' | 'fishbone' | 'why5';
type CapStatus = 'Open' | 'In Progress' | 'Pending Verification' | 'Closed';
type AuditStatus = 'Planned' | 'In Progress' | 'Completed' | 'CAP Submitted' | 'Closed';

interface Attachment { id: string; name: string; mime: string; size: number; uploadedAt: string; stored: boolean; chunks?: number; }
interface CustomCol { id: string; label: string; type: 'text' | 'select' | 'date' | 'number'; options?: string[]; }
interface CapRow {
  id: string; ncNo: string; department: string; finding: string;
  f: Record<string, string>;            // framework fields (root, immediate, cap, verify, plan, do, check, act, man…, why1…)
  custom: Record<string, string>;       // custom-column values keyed by CustomCol.id
  responsible: string; designation: string; contact: string; target: string;
  status: CapStatus; evidence: Attachment | null;
}
interface AuditSession {
  id: string; category: string; subType: string; date: string; leadAuditor: string; score: string;
  capDeadline: string; status: AuditStatus; notes: string; mode: Mode; files: Attachment[]; rows: CapRow[];
}
interface AuditDoc {
  unit: string; year: string; audits: AuditSession[]; customCols: CustomCol[];
  customOptions: Record<string, string[]>; updatedAt: string;
}
interface ExtractedNc { ncNo: string; clause: string; finding: string; deadline: string; severity: string; }

export interface AuditCapSummary {
  unit: string; year: string; totalAudits: number; openNcs: number; closedCaps: number; overdueCaps: number;
  totalCaps: number; closureRate: number | null; upcoming: { date: string; label: string; days: number }[]; updatedAt: string;
}

// ============================================================
// CONSTANTS
// ============================================================
const MAX_BYTES = 10 * 1024 * 1024;
const SUMMARY_LS_KEY = 'portal_audit_cap_summary_v1';
const GLOBAL_OPTS_LS = 'audit_file_custom_options_v1';
const AUDIT_FILE_ACCEPT = '.pdf,.xls,.xlsx,.csv,.doc,.docx,.png,.jpg,.jpeg,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,image/*';

const CATEGORIES: { id: string; label: string; group: string; addLabel: string; subs: string[] }[] = [
  { id: 'buyer', label: 'Buyer CoC Audit', group: 'Buyer CoC', addLabel: '+ Add Buyer Name', subs: ['Buyer Name 1 (H&M)', 'Buyer Name 2 (M&S)', 'Buyer Name 3 (NEXT)', 'Buyer Name 4 (C&A)'] },
  { id: 'cert', label: 'Certification / Standard Audit', group: 'Certification', addLabel: '+ Add Certification', subs: ['GOTS', 'GRS', 'OCS', 'RCS', 'RAF', 'RegenagriCS', 'BCI', 'Oeko-Tex Standard 100', 'STeP by Oeko-Tex'] },
  { id: 'compliance', label: 'Compliance Audit', group: 'Compliance', addLabel: '+ Add Compliance Audit', subs: ['BWB (Better Work Bangladesh)', 'SEDEX / SMETA', 'LRQA', 'BSCI (amfori)', 'RSC Electrical', 'RSC Structural', 'RSC Fire Safety'] },
  { id: 'corp', label: 'Corporate Internal Audit', group: 'Internal', addLabel: '+ Add Sub-Type', subs: ['Environmental Audit', 'Social Compliance Audit', 'Fire & Safety Audit', 'QMS (Quality Management)'] },
  { id: 'internal', label: 'Internal Audit', group: 'Internal', addLabel: '+ Add Sub-Type', subs: ['Unit Internal Audit', 'Pre-Buyer Mock Audit', 'Monthly Safety Walkthrough'] },
  { id: 'third', label: '3rd Party Audit', group: 'Certification', addLabel: '+ Add Sub-Type', subs: ['Higg FEM Verification', 'SLCP Verification', 'ZDHC Wastewater/Chemical', 'ISO 14001 / 45001'] },
  { id: 'energy', label: 'Energy Audit', group: 'Energy/Water/Env', addLabel: '+ Add Sub-Type', subs: ['Internal Energy Audit', '3rd Party / Buyer Energy Audit'] },
  { id: 'water', label: 'Water Audit', group: 'Energy/Water/Env', addLabel: '+ Add Sub-Type', subs: ['Internal Water Audit', '3rd Party / AWS Water Audit'] },
  { id: 'env', label: 'Environmental Audit', group: 'Energy/Water/Env', addLabel: '+ Add Sub-Type', subs: ['DoE / Regulatory Audit', 'ETP & Chemical Audit', 'GHG & Air Emission Audit'] },
];
const CHART_GROUPS = ['Buyer CoC', 'Certification', 'Compliance', 'Internal', 'Energy/Water/Env'];
const DEPARTMENTS = ['Compliance', 'HR/Admin', 'Maintenance', 'Production', 'Chemical/ETP', 'Fire Safety'];
const CAP_STATUSES: CapStatus[] = ['Open', 'In Progress', 'Pending Verification', 'Closed'];
const AUDIT_STATUSES: AuditStatus[] = ['Planned', 'In Progress', 'Completed', 'CAP Submitted', 'Closed'];
const MODES: { id: Mode; label: string; short: string }[] = [
  { id: 'standard', label: 'Standard CAP Mode', short: 'Standard CAP' },
  { id: 'pdca', label: 'PDCA Cycle Mode', short: 'PDCA' },
  { id: 'fishbone', label: 'Fishbone (Ishikawa 6M) Mode', short: 'Fishbone 6M' },
  { id: 'why5', label: '5-Why Analysis Mode', short: '5-Why' },
];
const MODE_KEYS: Record<Mode, string[]> = {
  standard: ['root', 'immediate', 'cap', 'verify'],
  pdca: ['plan', 'do', 'check', 'act'],
  fishbone: ['man', 'machine', 'material', 'method', 'environment', 'measurement', 'root', 'cap'],
  why5: ['why1', 'why2', 'why3', 'why4', 'why5', 'root', 'cap'],
};
const FIELD_LABEL: Record<string, string> = {
  root: 'Root Cause', immediate: 'Immediate Correction', cap: 'Corrective & Preventive Action (CAP)', verify: 'Verification / Effectiveness Check',
  plan: 'PLAN — Problem, Root Cause & Targets', do: 'DO — Implementation', check: 'CHECK — Verification of Results', act: 'ACT — Standardise & Prevent Recurrence',
  man: 'Man (People)', machine: 'Machine', material: 'Material', method: 'Method', environment: 'Environment', measurement: 'Measurement',
  why1: 'Why 1', why2: 'Why 2', why3: 'Why 3', why4: 'Why 4', why5: 'Why 5',
};
const fieldLabel = (mode: Mode, key: string) =>
  key === 'root' && mode === 'fishbone' ? 'Core Root Cause' : key === 'root' && mode === 'why5' ? 'Systemic Root Cause' : FIELD_LABEL[key] || key;

const DEFAULT_COLS: CustomCol[] = [
  { id: 'col_clause', label: 'Clause Ref', type: 'text' },
  { id: 'col_severity', label: 'Severity', type: 'select', options: ['Critical', 'Major', 'Minor'] },
];
const COL_PRESETS: CustomCol[] = [
  { id: 'col_clause', label: 'Clause Ref', type: 'text' },
  { id: 'col_severity', label: 'Severity', type: 'select', options: ['Critical', 'Major', 'Minor'] },
  { id: 'col_evidence', label: 'Verification Evidence', type: 'text' },
  { id: 'col_cost', label: 'Cost Estimate (BDT)', type: 'number' },
  { id: 'col_buyer_comment', label: 'Buyer Comment', type: 'text' },
  { id: 'col_priority', label: 'Priority', type: 'select', options: ['High', 'Medium', 'Low'] },
];

const C = { emerald: '#34d399', cyan: '#22d3ee', amber: '#fbbf24', rose: '#fb7185', violet: '#a78bfa', blue: '#60a5fa', slate: '#94a3b8' };

// ============================================================
// SMALL UTILITIES
// ============================================================
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const daysBetween = (iso: string) => Math.ceil((new Date(`${iso}T00:00:00`).getTime() - new Date(`${todayISO()}T00:00:00`).getTime()) / 86400000);
const fmtDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : iso || '—');
const cap1 = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const readLS = (k: string): any => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };
const writeLS = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } };
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const newRow = (n: number): CapRow => ({
  id: uid(), ncNo: `NC-${n}`, department: 'Compliance', finding: '', f: {}, custom: {}, responsible: '', designation: '',
  contact: '', target: '', status: 'Open', evidence: null,
});
const newAudit = (category: string, subType: string): AuditSession => ({
  id: uid(), category, subType, date: todayISO(), leadAuditor: '', score: '', capDeadline: '', status: 'In Progress',
  notes: '', mode: 'standard', files: [], rows: [],
});
const emptyDoc = (unit: string, year: string): AuditDoc => ({ unit, year, audits: [], customCols: DEFAULT_COLS, customOptions: {}, updatedAt: '' });

const normalizeDoc = (raw: any, unit: string, year: string): AuditDoc => {
  const d = emptyDoc(unit, year);
  if (!raw || typeof raw !== 'object') return d;
  const arr = <T,>(v: any): T[] => (Array.isArray(v) ? v : []);
  d.customCols = arr<CustomCol>(raw.customCols).length ? arr<CustomCol>(raw.customCols) : DEFAULT_COLS;
  d.customOptions = raw.customOptions && typeof raw.customOptions === 'object' ? raw.customOptions : {};
  d.updatedAt = String(raw.updatedAt || '');
  d.audits = arr<any>(raw.audits).map(a => ({
    id: a.id || uid(), category: a.category || 'buyer', subType: a.subType || '', date: a.date || '', leadAuditor: a.leadAuditor || '',
    score: String(a.score ?? ''), capDeadline: a.capDeadline || '', status: (a.status || 'In Progress') as AuditStatus, notes: a.notes || '',
    mode: (a.mode || 'standard') as Mode, files: arr<Attachment>(a.files),
    rows: arr<any>(a.rows).map(r => ({
      id: r.id || uid(), ncNo: r.ncNo || '', department: r.department || 'Compliance', finding: r.finding || '',
      f: r.f && typeof r.f === 'object' ? r.f : {}, custom: r.custom && typeof r.custom === 'object' ? r.custom : {},
      responsible: r.responsible || '', designation: r.designation || '', contact: r.contact || '', target: r.target || '',
      status: (r.status || 'Open') as CapStatus, evidence: r.evidence && r.evidence.id ? r.evidence : null,
    })),
  }));
  return d;
};

// ---------- status / stats ----------
type RowState = 'closed' | 'progress' | 'open' | 'overdue';
const rowState = (r: CapRow, today = todayISO()): RowState =>
  r.status === 'Closed' ? 'closed' : r.target && r.target < today ? 'overdue' : r.status === 'Open' ? 'open' : 'progress';

const computeStats = (audits: AuditSession[]) => {
  const today = todayISO();
  const st = { closed: 0, progress: 0, open: 0, overdue: 0 };
  const catAgg: Record<string, { audits: number; closed: number; open: number }> = {};
  CHART_GROUPS.forEach(g => { catAgg[g] = { audits: 0, closed: 0, open: 0 }; });
  const dep: Record<string, number> = {};
  DEPARTMENTS.forEach(d => { dep[d] = 0; });
  let total = 0;
  audits.forEach(a => {
    const g = CATEGORIES.find(c => c.id === a.category)?.group || 'Compliance';
    if (a.status !== 'Planned') catAgg[g].audits += 1;
    a.rows.forEach(r => {
      total += 1;
      const s = rowState(r, today); st[s] += 1;
      if (s === 'closed') catAgg[g].closed += 1; else catAgg[g].open += 1;
      if (s !== 'closed') dep[DEPARTMENTS.includes(r.department) ? r.department : 'Compliance'] += 1;
    });
  });
  const conducted = audits.filter(a => a.status !== 'Planned').length;
  const openNcs = st.open + st.progress + st.overdue;
  return { total, conducted, openNcs, st, catAgg, dep, rate: total ? Math.round((st.closed / total) * 1000) / 10 : null };
};

// ============================================================
// PORTAL-WIDE SUMMARY (exported for Sustainability Summary + Dashboard ticker)
// ============================================================
export const computeAuditCapSummary = (doc: AuditDoc): AuditCapSummary => {
  const s = computeStats(doc.audits);
  const up: AuditCapSummary['upcoming'] = [];
  doc.audits.forEach(a => {
    if (a.status === 'Closed') return;
    const label = a.subType || CATEGORIES.find(c => c.id === a.category)?.label || 'Audit';
    if (a.capDeadline) { const d = daysBetween(a.capDeadline); if (d >= 0 && d <= 45) up.push({ date: a.capDeadline, label: `${label} CAP submission`, days: d }); }
    const due = a.rows.filter(r => r.status !== 'Closed' && r.target && daysBetween(r.target) >= 0 && daysBetween(r.target) <= 30).sort((x, y) => x.target.localeCompare(y.target));
    if (due.length) up.push({ date: due[0].target, label: `${due.length} CAP action(s) for ${label}`, days: daysBetween(due[0].target) });
  });
  up.sort((a, b) => a.date.localeCompare(b.date));
  return {
    unit: doc.unit, year: doc.year, totalAudits: s.conducted, openNcs: s.openNcs, closedCaps: s.st.closed, overdueCaps: s.st.overdue,
    totalCaps: s.total, closureRate: s.rate, upcoming: up.slice(0, 8), updatedAt: new Date().toISOString(),
  };
};
export const readAuditCapSummary = (unit: string, year: string): AuditCapSummary | null => {
  const all = readLS(SUMMARY_LS_KEY); return (all && all[`${unit}_${year}`]) || null;
};
export const loadAuditCapSummary = async (restGet: RestGet | undefined, unit: string, year: string): Promise<AuditCapSummary | null> => {
  if (restGet) {
    try { const d = await restGet(`audit_files/${unit}_${year}`); if (d?.summary && typeof d.summary === 'object') return d.summary as AuditCapSummary; } catch { /* local */ }
  }
  return readAuditCapSummary(unit, year);
};
export const auditTickerMessages = (s: AuditCapSummary | null): string[] => {
  if (!s || !s.totalCaps) return [];
  const out = [`Audit CAP closure rate ${s.closureRate ?? 0}% (${s.closedCaps}/${s.totalCaps} closed)${s.overdueCaps ? ` • ${s.overdueCaps} overdue` : ''}`];
  s.upcoming.slice(0, 4).forEach(u => out.push(`CAP deadline ${fmtDate(u.date)} — ${u.label} (${u.days === 0 ? 'due today' : `${u.days} day${u.days === 1 ? '' : 's'} left`})`));
  return out;
};
const publishSummary = (doc: AuditDoc) => {
  const all = readLS(SUMMARY_LS_KEY) || {};
  all[`${doc.unit}_${doc.year}`] = computeAuditCapSummary(doc);
  writeLS(SUMMARY_LS_KEY, all);
  try { window.dispatchEvent(new CustomEvent('portal-audit-cap-changed')); } catch { /* ssr */ }
};

// ============================================================
// ATTACHMENTS (≤10 MB) — chunked Firestore storage + IndexedDB cache
// ============================================================
const blobCache = new Map<string, string>();
const readDataUrl = (file: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(file); });
const compressImage = (dataUrl: string): Promise<string> => new Promise(res => {
  const img = new Image();
  img.onload = () => {
    const max = 1800; const k = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    const cx = cv.getContext('2d'); if (!cx) return res(dataUrl);
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
    res(cv.toDataURL('image/jpeg', 0.82));
  };
  img.onerror = () => res(dataUrl); img.src = dataUrl;
});
const makeAttachment = async (file: File): Promise<Attachment> => {
  const okType = /^image\//i.test(file.type) || /^(application\/pdf|application\/msword|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document)|text\/csv)$/i.test(file.type)
    || /\.(pdf|xls|xlsx|csv|doc|docx|jpe?g|png)$/i.test(file.name);
  if (!okType) throw new Error(`"${file.name}" is not a supported audit document.`);
  if (file.size > MAX_BYTES) throw new Error(`"${file.name}" is ${(file.size / 1048576).toFixed(1)} MB — the limit is 10 MB.`);
  let url = await readDataUrl(file);
  let mime = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : /\.csv$/i.test(file.name) ? 'text/csv' : /\.xlsx$/i.test(file.name) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : /\.xls$/i.test(file.name) ? 'application/vnd.ms-excel' : /\.docx$/i.test(file.name) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : /\.doc$/i.test(file.name) ? 'application/msword' : /^image\//i.test(file.type) ? file.type : 'application/octet-stream');
  if (/^image\//.test(mime) && file.size > 900_000) { url = await compressImage(url); mime = 'image/jpeg'; }
  const id = uid(); blobCache.set(id, url);
  try { await cacheFileBlob(id, await dataUrlToBlob(url)); }
  catch (error) { console.warn(`Could not cache audit file "${file.name}" locally.`, error); }
  return { id, name: file.name, mime, size: file.size, uploadedAt: new Date().toISOString(), stored: false };
};
const loadDataUrl = async (att: Attachment, restGet?: RestGet): Promise<string | null> => {
  const hit = blobCache.get(att.id); if (hit) return hit;
  if (att.chunks) {
    try {
      const blob = await loadFileBlob({ fileId: att.id, chunkCount: att.chunks, mimeType: att.mime }, restGet);
      const dataUrl = await blobToDataUrl(blob);
      blobCache.set(att.id, dataUrl);
      return dataUrl;
    } catch (error) {
      if (!restGet) throw error;
      try {
        let legacy = '';
        for (let i = 0; i < att.chunks; i += 1) {
          const chunk = await restGet(`audit_file_blobs/${att.id}_${i}`);
          if (typeof chunk?.data !== 'string') return null;
          legacy += chunk.data;
        }
        blobCache.set(att.id, legacy);
        return legacy;
      } catch {
        throw error;
      }
    }
  }
  return null;
};
const storeBlob = async (att: Attachment, restSet: RestSet): Promise<number> => {
  const url = blobCache.get(att.id); if (!url) throw new Error(`Attachment "${att.name}" is no longer in memory — please upload it again.`);
  const metadata = await saveFileDataUrl(att.id, url, restSet, att.name, att.mime, att.size);
  return metadata.chunkCount;
};
const allAttachments = (d: AuditDoc): Attachment[] => d.audits.flatMap(a => [...a.files, ...a.rows.map(r => r.evidence).filter((x): x is Attachment => !!x)]);

// ============================================================
// AI ENGINE — smart writer (offline) + Gemini (optional) + scan / text → CAP parser
// ============================================================
interface Topic { re: RegExp; dept: string; subject: string; cause: string; imm: string; fix: string; prev: string; verify: string; }
const TOPICS: Topic[] = [
  { re: /chemical|drum|spill|containment|sds|msds|zdhc|mrsl|solvent|dye\s?stuff|hazardous/i, dept: 'Chemical/ETP', subject: 'chemical storage and handling',
    cause: 'secondary containment, GHS labelling and SDS availability were not systematically verified at the chemical store and at the point of use',
    imm: 'The affected chemical drums were immediately moved onto spill-containment trays, labelled as per GHS, and the area was cordoned off and inspected by the EHS team.',
    fix: 'secondary containment bunds, GHS labels and current SDS were installed at every chemical storage and use point',
    prev: 'a weekly chemical-store checklist, an approved ZDHC MRSL-aligned chemical inventory and annual refresher training for chemical handlers have been introduced',
    verify: 'The EHS Manager verified containment, labelling and SDS availability on site; photographs and the signed checklist are retained as evidence.' },
  { re: /fire|extinguisher|exit|evacuat|alarm|hydrant|sprinkler|assembly|smoke/i, dept: 'Fire Safety', subject: 'fire safety and emergency preparedness',
    cause: 'periodic inspection of fire-fighting equipment, exits and evacuation arrangements was not formally scheduled or recorded',
    imm: 'The blocked or defective fire-safety item was rectified immediately, the exit route was cleared, and the shift supervisors were instructed to keep all routes free at all times.',
    fix: 'defective equipment was repaired or replaced, exit routes and signage were restored, and the inspection schedule was formalised',
    prev: 'a monthly fire-equipment inspection tag system, quarterly evacuation drills and a fire-safety committee review have been put in place',
    verify: 'The Fire Safety Officer re-inspected all points, drill records and inspection tags were checked, and photographic evidence is attached.' },
  { re: /electric|earth|wiring|panel|mccb|short\s?circuit|cable|rcd|thermal\s?scan|load/i, dept: 'Maintenance', subject: 'electrical safety',
    cause: 'preventive maintenance and thermographic checks of electrical panels, wiring and earthing were not carried out at the defined frequency',
    imm: 'The affected panel or cable was isolated, made safe and tagged out by a licensed electrician until rectification was completed.',
    fix: 'wiring and protective devices were repaired to standard, earthing continuity was tested and panel covers and labelling were restored',
    prev: 'a preventive maintenance plan with quarterly thermal scanning, earth-resistance testing and licensed-electrician sign-off has been implemented',
    verify: 'Test reports (earthing, insulation, thermography) were reviewed by the Maintenance Head and are retained for the auditor.' },
  { re: /ppe|mask|glove|helmet|goggle|safety\s?shoe|protective\s?equipment|respirator/i, dept: 'Compliance', subject: 'personal protective equipment (PPE)',
    cause: 'PPE requirements were not matched to job-specific risk assessments and issuance and usage were not monitored on the floor',
    imm: 'Suitable PPE was issued immediately to the concerned workers and the supervisors enforced usage with on-the-spot briefings.',
    fix: 'a PPE matrix per process was prepared and PPE of the correct type and size was issued and recorded for all exposed workers',
    prev: 'daily supervisor checks, a PPE issuance register and monthly safety-committee audits have been introduced',
    verify: 'Floor observation confirmed correct PPE usage; the issuance register and observation checklist are attached.' },
  { re: /overtime|working\s?hours|excess\s?hours|rest\s?day|weekly\s?off|60\s?hours|shift/i, dept: 'HR/Admin', subject: 'working hours and overtime control',
    cause: 'production planning did not cap overtime against the legal and buyer limits, and hours were not monitored in real time',
    imm: 'Overtime was stopped for the affected sections and workers were given their rest days as per law.',
    fix: 'overtime approval was centralised with HR, and capacity planning was aligned with order loading to remain within the legal limit',
    prev: 'a weekly working-hours dashboard, automatic alerts at 90% of the limit and a monthly review with Production and Merchandising are now in place',
    verify: 'Attendance and payroll records for the last three months were reviewed and confirm that hours are within the limit.' },
  { re: /wage|salary|payment|bonus|benefit|leave|maternity|provident|festival|allowance|payslip/i, dept: 'HR/Admin', subject: 'wages, benefits and leave entitlements',
    cause: 'payroll calculations and leave records were not cross-checked against the applicable law and the buyer code of conduct before disbursement',
    imm: 'The shortfall was calculated and paid to all affected workers, and the payment evidence was recorded.',
    fix: 'the payroll template was corrected to reflect legal entitlements, and a second-level verification step was added before release',
    prev: 'a monthly payroll compliance checklist reviewed by the Compliance Manager and an annual legal-entitlement refresher for HR have been established',
    verify: 'Payroll sheets, bank advices and worker interviews were reviewed to confirm correct and timely payment.' },
  { re: /train|awareness|induction|orientation|competen|drill/i, dept: 'HR/Admin', subject: 'training and awareness',
    cause: 'a training needs analysis and annual training calendar did not cover this requirement, and attendance was not tracked to completion',
    imm: 'A special briefing session was conducted immediately for the concerned employees and attendance was recorded.',
    fix: 'the training needs analysis was updated, a calendar with owners was approved, and the training was delivered to all relevant personnel',
    prev: 'a training matrix with completion tracking, post-training assessments and induction coverage for all new joiners has been implemented',
    verify: 'Attendance sheets, test results and sample worker interviews confirm awareness and understanding.' },
  { re: /etp|effluent|waste\s?water|wastewater|discharge|sludge|bod|cod|ph\b|doe/i, dept: 'Chemical/ETP', subject: 'effluent treatment and wastewater discharge',
    cause: 'ETP operating parameters and discharge quality were not monitored at the required frequency and deviations were not escalated',
    imm: 'The ETP operation was optimised immediately, the discharge was re-sampled and untreated discharge was prevented until limits were met.',
    fix: 'the treatment process was tuned, dosing and online monitoring were calibrated, and a corrective maintenance job was completed',
    prev: 'daily parameter logging, weekly third-party laboratory testing and a defined escalation trigger for out-of-limit values have been introduced',
    verify: 'Laboratory reports for consecutive samples show compliance with DoE limits and are attached.' },
  { re: /guard|machine|needle|moving\s?part|lockout|loto|interlock|emergency\s?stop|boiler|pressure\s?vessel|compressor/i, dept: 'Maintenance', subject: 'machine and equipment safety',
    cause: 'machine guards and safety devices were not covered by a documented pre-use inspection and preventive maintenance routine',
    imm: 'The unsafe machine was stopped and tagged out, and guards or safety devices were restored before restarting.',
    fix: 'guards, interlocks and emergency stops were repaired or installed and a safe-operating procedure was issued',
    prev: 'daily pre-use checks, a preventive maintenance schedule and annual third-party inspection of pressure systems have been implemented',
    verify: 'The Maintenance Head and Safety Officer verified each machine on site; inspection records and photographs are retained.' },
  { re: /record|document|policy|procedure|sop|register|log\b|license|licence|certificate|renew|expired/i, dept: 'Compliance', subject: 'documentation and record control',
    cause: 'document ownership, review dates and renewal tracking were not centrally controlled, so requirements lapsed without an alert',
    imm: 'The missing or expired document was prepared or renewed immediately and filed in the compliance library.',
    fix: 'a master document register with owners, revision status and renewal dates was created and the gaps were closed',
    prev: 'automated 60-day expiry reminders, a quarterly document audit and a clear responsibility matrix have been established',
    verify: 'The Compliance Manager reviewed the updated register and the relevant records, which are attached to the audit file.' },
  { re: /grievance|committee|worker\s?voice|complaint|harass|union|participation|safety\s?committee|pc\b|wpc/i, dept: 'HR/Admin', subject: 'worker grievance and committee mechanisms',
    cause: 'committee meetings and grievance follow-ups were not scheduled with accountable owners, and minutes were not tracked to closure',
    imm: 'A committee meeting was convened immediately, pending grievances were reviewed and responses were communicated to the workers.',
    fix: 'the committee was reconstituted with elected representatives, a meeting calendar was approved and a grievance tracker was introduced',
    prev: 'monthly meetings with minutes shared on the notice board, quarterly management review of grievances and anonymous feedback boxes have been implemented',
    verify: 'Minutes, grievance logs and worker interviews were reviewed and confirm functioning of the mechanism.' },
  { re: /ventilat|noise|heat|temperature|lighting|lux|dust|air\s?quality|humidity|ergonom/i, dept: 'Maintenance', subject: 'workplace environment (ventilation, lighting, noise and heat)',
    cause: 'workplace environmental parameters were not measured periodically against the legal and buyer limits',
    imm: 'Temporary corrective measures such as additional ventilation, task lighting or hearing protection were provided immediately.',
    fix: 'ventilation, lighting and noise-control improvements were implemented in the affected areas',
    prev: 'quarterly measurement of lux, noise, temperature and dust, with results reviewed by the safety committee, has been established',
    verify: 'Fresh measurement reports demonstrate that all parameters are within permissible limits.' },
  { re: /housekeep|walkway|aisle|obstruct|blocked|storage|stack|clutter|pallet/i, dept: 'Production', subject: 'housekeeping and aisle management',
    cause: 'floor layout markings and 5S responsibilities were not clearly assigned or inspected daily',
    imm: 'The obstructed aisles and walkways were cleared immediately and materials were relocated to designated storage areas.',
    fix: 'aisles and storage zones were marked, and 5S ownership by section was assigned',
    prev: 'daily 5S walk-through by line supervisors and a weekly scoring system reviewed by management have been introduced',
    verify: 'Walk-through photographs and 5S score sheets over the last four weeks confirm sustained compliance.' },
  { re: /energy|electricity|meter|kwh|water\s?use|consumption|leak|solar|boiler\s?efficiency|steam/i, dept: 'Maintenance', subject: 'energy and water monitoring',
    cause: 'sub-metering and consumption reviews were not in place at the process level, so inefficiencies were not detected early',
    imm: 'Identified leaks and idle-running equipment were corrected immediately.',
    fix: 'sub-meters were installed or calibrated and a baseline with reduction targets was established',
    prev: 'a monthly energy and water review meeting and automatic variance alerts have been implemented',
    verify: 'Meter readings and monthly comparison reports confirm the improvement.' },
  { re: /first\s?aid|medical|doctor|nurse|clinic|injur|accident|incident/i, dept: 'HR/Admin', subject: 'first aid and medical response',
    cause: 'first-aid stock, trained responders and accident-investigation records were not reviewed against a defined checklist',
    imm: 'First-aid boxes were replenished and the required first-aiders were identified and informed.',
    fix: 'trained first-aiders were nominated for each shift and a standard accident investigation format was implemented',
    prev: 'monthly first-aid inspection, annual first-aid training and trend analysis of incidents by the safety committee have been introduced',
    verify: 'Inspection checklists, training certificates and incident records were reviewed on site.' },
];
const pickTopic = (t: string) => TOPICS.find(x => x.re.test(t));
const guessDept = (t: string) => pickTopic(t)?.dept || 'Compliance';
const kwClean = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');

export const localWrite = (key: string, mode: Mode, kw: string, finding: string): string => {
  const context = [kwClean(finding), kwClean(kw)].filter(Boolean).join('; ');
  const tp = pickTopic(context);
  const k = context || 'the reported non-conformity';
  const kl = k.toLowerCase();
  const subject = tp?.subject ?? kl;
  const cause = tp?.cause ?? `the controls governing ${kl} were not defined, implemented or verified on a routine basis`;
  const imm = tp?.imm ?? `Immediate containment was carried out: the affected area or process relating to ${kl} was secured, the gap was corrected on the spot and the concerned supervisors were briefed.`;
  const fix = tp?.fix ?? `a documented procedure and a clear ownership matrix for ${kl} were established and implemented in all concerned areas`;
  const prev = tp?.prev ?? `periodic checklist-based inspection, refresher training and monthly management review of ${kl} have been introduced`;
  const verify = tp?.verify ?? 'The Compliance team re-inspected the area, confirmed that the corrective measures are effective and sustained, and retained record and photographic evidence for the auditor.';
  const S = cap1(subject);
  switch (key) {
    case 'root':
      if (mode === 'fishbone') return `Core root cause (consolidated from the 6M analysis): ${cause}. The gap in ${subject} persisted because no single owner, documented method and periodic verification were in place.`;
      if (mode === 'why5') return `Systemic root cause: the management system lacked a defined owner, a documented control and a periodic verification step for ${subject}, because ${cause}.`;
      return `Root cause analysis established that ${cause}. The absence of a documented control, clear ownership and routine verification allowed the gap in ${subject} to remain undetected.`;
    case 'immediate': return imm;
    case 'cap': return `Corrective action: ${fix}. Preventive action: ${prev}. Responsibility and target dates have been assigned, and progress is reviewed in the monthly compliance review meeting until closure is verified.`;
    case 'verify': return verify;
    case 'plan': return `Problem: ${S} did not meet the requirement. Root cause: ${cause}. Objective: restore full compliance and prevent recurrence. Resources, owner and target date have been identified and approved by management.`;
    case 'do': return `Implementation completed: ${fix}. The concerned employees were briefed and the changes were communicated to all relevant shifts and supervisors.`;
    case 'check': return verify;
    case 'act': return `The corrected practice has been standardised: ${prev}. Lessons learned were shared across all units and the procedure was updated to prevent recurrence.`;
    case 'man': return `People: responsible staff and supervisors had limited awareness of the requirement for ${subject}, and roles were not clearly defined.`;
    case 'machine': return `Machine / Equipment: facilities and equipment related to ${subject} were not covered by preventive maintenance or pre-use checks.`;
    case 'material': return `Material: materials and consumables used for ${subject} were not controlled against a defined specification or approved list.`;
    case 'method': return `Method: no documented SOP or inspection method existed for ${subject}, because ${cause}.`;
    case 'environment': return `Environment: workplace layout and conditions did not support compliant practice for ${subject}, and area ownership was unclear.`;
    case 'measurement': return `Measurement: no periodic checklist, KPI or internal audit measured ${subject}, so deviations were not identified early.`;
    case 'why1': return `${S} was found non-compliant because ${cause}.`;
    case 'why2': return `This occurred because the responsible team had no clear procedure or checklist covering ${subject}.`;
    case 'why3': return `The procedure was missing because the requirement had not been translated into the unit's compliance calendar and ownership matrix.`;
    case 'why4': return `The matrix was incomplete because periodic gap assessment against legal and buyer standards was not performed with sufficient frequency.`;
    case 'why5': return `Management review did not track ${subject} as a monitored KPI, leaving no systemic trigger for early detection.`;
    default: return k;
  }
};

const callGemini = async (prompt: string, file?: { base64: string; mimeType: string }, task = 'audit_cap_write'): Promise<string> => {
  const r = await fetch('/api/gemini-chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      task,
      prompt,
      ...(file ? { fileBase64: file.base64, mimeType: file.mimeType } : {}),
      systemInstruction: 'You are a Senior RMG Compliance, ISO 14001/45001, Higg FEM 4.0 and ZDHC Lead Auditor. Be factual, specific to the exact non-conformity, and never invent evidence, names, dates, completed actions, or legal requirements.',
    }),
  });
  const payload = await r.json() as { reply?: string; error?: string };
  if (!r.ok) throw new Error(payload.error || `AI request failed (${r.status}).`);
  return String(payload.reply || '').trim();
};

const MODE_STYLE: Record<Mode, string> = {
  standard: 'Standard CAP (Finding → Root Cause → Immediate Correction → Corrective & Preventive Action → Verification)',
  pdca: 'PDCA cycle (Plan, Do, Check, Act)',
  fishbone: 'Fishbone / Ishikawa 6M analysis (Man, Machine, Material, Method, Environment, Measurement → Core Root Cause)',
  why5: '5-Why root cause analysis (Why 1 to Why 5 → Systemic Root Cause)',
};
export const aiWrite = async (key: string, mode: Mode, kw: string, row: CapRow): Promise<{ text: string; engine: 'Gemini' | 'Smart Writer' }> => {
  const keywords = kw.trim();
  const ctx = Object.entries(row.f).filter(([field, value]) => value && field !== key)
    .map(([field, value]) => `${fieldLabel(mode, field)}: ${value}`).join('\n');
  const prompt = `Write only the "${fieldLabel(mode, key)}" section of an audit-grade CAP.\nActive framework: ${MODE_STYLE[mode]}.\nExact NC / Finding Description: ${row.finding || '(not provided)'}\nUser Keywords (must be considered, not treated as a replacement for the finding): ${keywords || '(none provided)'}\n${ctx ? `Other completed CAP sections:\n${ctx}\n` : ''}Use specific, evidence-led language tied directly to this finding. Distinguish root cause, immediate correction, preventive action, and verification as appropriate for the selected framework. Do not generate unrelated boilerplate or assert that an action is already complete unless the finding or provided context supports it. Use concise, editable language without markdown headings.`;
  try {
    const text = await callGemini(prompt);
    if (text) return { text, engine: 'Gemini' };
  } catch (error) {
    console.error('Audit CAP AI generation failed; using the local writer.', error);
  }
  return { text: localWrite(key, mode, keywords, row.finding), engine: 'Smart Writer' };
};

// ---------- date / text → NC rows ----------
const mkISO = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m, d)); return t.getUTCMonth() === m && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''; };
const MON: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const toISO = (s: string): string => {
  const t = s.trim(); let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return mkISO(+m[1], +m[2] - 1, +m[3]);
  if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))) { let y = +m[3]; if (y < 100) y += 2000; return mkISO(y, +m[2] - 1, +m[1]); }
  if ((m = t.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})/))) { const mi = MON[m[2].slice(0, 3).toLowerCase()]; return mi === undefined ? '' : mkISO(+m[3], mi, +m[1]); }
  if ((m = t.match(/^([A-Za-z]{3,9})[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]+(\d{4})/))) { const mi = MON[m[1].slice(0, 3).toLowerCase()]; return mi === undefined ? '' : mkISO(+m[3], mi, +m[2]); }
  return '';
};
const normSev = (s: string) => (/critical|zero/i.test(s) ? 'Critical' : /major/i.test(s) ? 'Major' : /minor|observ/i.test(s) ? 'Minor' : '');
const DEADLINE_RE = /(?:deadline|due\s*date|due|target\s*date|target|complete(?:d)?\s*by|closure\s*date|timeline|submit(?:ted)?\s*by)\s*[:\-–]?\s*((?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})|(?:\d{1,2}(?:st|nd|rd|th)?[\s-]+[A-Za-z]{3,9}[\s,-]+\d{4})|(?:[A-Za-z]{3,9}[\s-]+\d{1,2}(?:st|nd|rd|th)?,?[\s-]+\d{4}))/i;
const CLAUSE_RE = /\b(?:clause|section|sec\.?|ref(?:erence)?|article|req(?:uirement)?|standard)\s*(?:no\.?|#)?\s*[:\-]?\s*([A-Z]{0,4}[-\s]?\d+(?:\.\d+){0,4}(?:\([a-z0-9]+\))?)/i;
const SEV_RE = /\b(critical|zero[\s-]?tolerance|major|minor|observation)\b/i;

export const parseFindingsText = (raw: string): ExtractedNc[] => {
  const text = raw.replace(/\r/g, '').replace(/\t/g, ' ');
  const lines = text.split('\n');
  const R1 = /^\s*(?:NC|N\.C\.|Non[\s-]?conformity|Finding|Observation|Issue|Item)\s*(?:No\.?|#|number)?\s*[:.\-]?\s*([A-Za-z]{0,3}[-\s]?\d{1,3}(?:\.\d{1,2})?)\s*[.):\-–]?\s*(.*)$/i;
  const R2 = /^\s*(\d{1,3})\s*[.)]\s+(\S.*)$/;
  const h1 = lines.filter(l => R1.test(l)).length; const h2 = lines.filter(l => R2.test(l)).length;
  const useR = h1 > 0 || h2 >= 2;
  let blocks: { no: string; body: string[] }[] = [];
  if (useR) {
    let cur: { no: string; body: string[] } | null = null;
    for (const l of lines) {
      const m = l.match(R1) || (h1 > 0 || h2 >= 2 ? l.match(R2) : null);
      if (m) { cur = { no: String(m[1]).replace(/\s+/g, '').replace(/^0+(?=\d)/, ''), body: [m[2] || ''] }; blocks.push(cur); }
      else if (cur && l.trim()) cur.body.push(l.trim());
    }
  } else {
    blocks = text.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 12).map((p, i) => ({ no: String(i + 1), body: [p.replace(/\n/g, ' ')] }));
  }
  return blocks.map(b => {
    let body = b.body.join(' ').replace(/\s+/g, ' ').trim();
    let deadline = ''; const dm = body.match(DEADLINE_RE);
    if (dm) { deadline = toISO(dm[1]); body = body.replace(dm[0], ' '); }
    const cm = body.match(CLAUSE_RE) || body.match(/\((?:[A-Za-z .]{0,15})?(\d+\.\d+(?:\.\d+){0,3})\)/);
    const sm = body.match(SEV_RE);
    body = body.replace(/^(?:finding|description|observation|non[\s-]?conformity)\s*[:\-–]\s*/i, '')
      .replace(/[\s.,;|-]*\b(?:critical|zero[\s-]?tolerance|major|minor)\s*$/i, '')
      .replace(/\s+([.,;])/g, '$1').replace(/([.,;])(?:\s*[.,;])+/g, '$1').replace(/\s{2,}/g, ' ').trim();
    return { ncNo: /^\d/.test(b.no) ? `NC-${b.no}` : b.no.toUpperCase(), clause: cm ? cm[1].trim() : '', finding: body, deadline, severity: sm ? normSev(sm[1]) : '' };
  }).filter(x => x.finding.length > 3);
};

const EXTRACT_PROMPT = `You are reading an audit report or Corrective Action Plan (CAP) form from a garment factory audit. Extract EVERY non-conformity / finding / observation. Return ONLY a JSON array. Each element: {"ncNo": string (e.g. "NC-1" or the number shown), "clause": string (standard clause or reference, "" if none), "finding": string (full finding description, cleaned), "deadline": string (ISO yyyy-mm-dd target / due date, "" if none), "severity": "Critical" | "Major" | "Minor" | ""}. Do not add commentary.`;
const parseJsonList = (t: string): ExtractedNc[] => {
  const s = t.replace(/```json|```/g, '').trim(); const a = s.indexOf('['); const b = s.lastIndexOf(']');
  if (a < 0 || b < 0) return [];
  const arr = JSON.parse(s.slice(a, b + 1));
  return (Array.isArray(arr) ? arr : []).map((x: any, i: number) => ({
    ncNo: String(x.ncNo || `NC-${i + 1}`), clause: String(x.clause || ''), finding: String(x.finding || ''),
    deadline: toISO(String(x.deadline || '')) || '', severity: normSev(String(x.severity || '')),
  })).filter(x => x.finding.length > 3);
};
const crudePdfText = (dataUrl: string): string => {
  try {
    const bin = atob(dataUrl.split(',')[1] || ''); const out: string[] = [];
    (bin.match(/\(([^()\\]{2,})\)\s*Tj/g) || []).forEach(m => out.push(m.replace(/^\(|\)\s*Tj$/g, '')));
    (bin.match(/\[(?:[^\]]*)\]\s*TJ/g) || []).forEach(m => out.push((m.match(/\(([^()\\]*)\)/g) || []).map(x => x.slice(1, -1)).join('')));
    return out.join('\n');
  } catch { return ''; }
};
export const extractFromSource = async (opts: { text: string; dataUrl?: string | null }): Promise<{ items: ExtractedNc[]; engine: string; note?: string }> => {
  const { text, dataUrl } = opts;
  try {
    const file = dataUrl?.match(/^data:([^;]+);base64,(.*)$/);
    const prompt = `${EXTRACT_PROMPT}${text.trim() ? `\n\nAUDIT TEXT:\n${text}` : ''}`;
    const reply = await callGemini(prompt, !text.trim() && file ? { mimeType: file[1], base64: file[2] } : undefined, 'extract_audit_cap');
    const items = parseJsonList(reply);
    if (items.length) return { items, engine: 'Gemini AI' };
  } catch (error) {
    console.error('Audit file AI extraction failed; using the local parser.', error);
  }
  let src = text;
  let note: string | undefined;
  if (!src.trim() && dataUrl) {
    if (/^data:application\/pdf/i.test(dataUrl)) { src = crudePdfText(dataUrl); if (src.trim().length < 40) note = 'This scanned PDF could not be read by the server AI. Paste the findings text below and retry.'; }
    else note = 'This image could not be read by the server AI. Paste the findings text below and retry.';
  }
  return { items: src.trim() ? parseFindingsText(src) : [], engine: 'Smart Parser (offline)', note };
};

const extractSpreadsheetFindings = async (file: File): Promise<{ items: ExtractedNc[]; engine: string; note?: string }> => {
  try {
    const dataUrl = await readDataUrl(file);
    const encoded = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
    if (encoded) {
      const reply = await callGemini(
        `${EXTRACT_PROMPT}\nRead the attached spreadsheet and extract each NC, its clause, finding, severity, and any target/deadline.`,
        { mimeType: encoded[1], base64: encoded[2] },
        'extract_audit_cap',
      );
      const aiItems = parseJsonList(reply);
      if (aiItems.length) return { items: aiItems, engine: 'Gemini Spreadsheet Extraction' };
    }
  } catch (error) {
    console.error('Audit spreadsheet AI extraction failed; using the local parser.', error);
  }
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
  const sheetRows = workbook.SheetNames.map(name => ({
    name,
    rows: XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], { header: 1, raw: false, defval: '' }),
  }));
  const items: ExtractedNc[] = [];
  let fallbackText = '';
  sheetRows.forEach(({ name, rows }) => {
    fallbackText += `\nSheet: ${name}\n${XLSX.utils.sheet_to_csv(workbook.Sheets[name])}`;
    const headerIndex = rows.findIndex(row => row.some(cell => /finding|non.?conform|observation|description|issue|gap/i.test(String(cell))));
    if (headerIndex < 0) return;
    const header = rows[headerIndex].map(cell => String(cell).trim().toLowerCase());
    const column = (pattern: RegExp) => header.findIndex(cell => pattern.test(cell));
    const findingCol = column(/finding|non.?conform|observation|description|issue|gap/);
    if (findingCol < 0) return;
    const ncCol = column(/^(nc|nc no|nc number|finding no|item no|serial no|sl no)\b/);
    const clauseCol = column(/clause|section|reference|standard/);
    const deadlineCol = column(/deadline|due date|target date|closure date|timeline/);
    const severityCol = column(/severity|criticality|rating/);
    rows.slice(headerIndex + 1).forEach(row => {
      const finding = String(row[findingCol] || '').trim();
      if (finding.length < 4) return;
      const nc = ncCol >= 0 ? String(row[ncCol] || '').trim() : '';
      items.push({
        ncNo: nc ? (/^nc[\s-]?/i.test(nc) ? nc : `NC-${nc}`) : `NC-${items.length + 1}`,
        clause: clauseCol >= 0 ? String(row[clauseCol] || '').trim() : '',
        finding,
        deadline: deadlineCol >= 0 ? toISO(String(row[deadlineCol] || '')) : '',
        severity: severityCol >= 0 ? normSev(String(row[severityCol] || '')) : '',
      });
    });
  });
  if (items.length) return { items, engine: 'Excel / CSV Parser' };
  return extractFromSource({ text: fallbackText });
};

const extractAuditFile = async (file: File): Promise<{ items: ExtractedNc[]; engine: string; note?: string }> => {
  if (/\.(xls|xlsx|csv)$/i.test(file.name)) return extractSpreadsheetFindings(file);
  const text = await extractReadableFileText(file);
  if (text.trim().length >= 40) return extractFromSource({ text });
  const dataUrl = await readDataUrl(file);
  return extractFromSource({ text: '', dataUrl });
};

// ============================================================
// STYLE TOKENS + SMALL PRESENTATIONAL COMPONENTS
// ============================================================
const inp = 'w-full rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/60 read-only:bg-slate-900/30 read-only:cursor-default disabled:opacity-70 disabled:cursor-not-allowed [color-scheme:dark]';
const glass = 'rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.35)]';
const btnGhost = 'inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition';
const btnEmerald = 'inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-1.5 text-xs font-bold text-white shadow-lg shadow-emerald-900/40 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-40 disabled:cursor-not-allowed transition';
const statusChip = (s: string) =>
  s === 'Closed' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' : s === 'Pending Verification' ? 'bg-violet-500/15 text-violet-300 border-violet-400/30'
    : s === 'In Progress' ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30' : 'bg-amber-500/15 text-amber-300 border-amber-400/30';

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <label className={`block ${className || ''}`}><span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>{children}</label>
);

const KpiCard: React.FC<{ icon: React.ReactNode; label: string; value: string | number; sub?: string; tone: string }> = ({ icon, label, value, sub, tone }) => (
  <div className={`${glass} relative overflow-hidden p-4`}>
    <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-20 blur-2xl" style={{ background: tone }} />
    <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400"><span style={{ color: tone }}>{icon}</span>{label}</div>
    <div className="mt-2 text-3xl font-extrabold text-white">{value}</div>
    {sub && <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>}
  </div>
);

const Legend: React.FC<{ items: { label: string; color: string; value?: number }[] }> = ({ items }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1">{items.map(i => (
    <span key={i.label} className="inline-flex items-center gap-1.5 text-[11px] text-slate-300"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.label}{i.value !== undefined && <b className="text-white">{i.value}</b>}</span>
  ))}</div>
);

const Donut: React.FC<{ slices: { label: string; value: number; color: string }[]; top: string; bottom: string }> = ({ slices, top, bottom }) => {
  const total = slices.reduce((s, x) => s + x.value, 0); const R = 52; const L = 2 * Math.PI * R; let acc = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 140 140" className="h-40 w-40 shrink-0">
        <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="16" />
        {total > 0 && slices.map(s => {
          const len = (s.value / total) * L;
          const el = s.value > 0 ? <circle key={s.label} cx="70" cy="70" r={R} fill="none" stroke={s.color} strokeWidth="16" strokeDasharray={`${len} ${L - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)"><title>{`${s.label}: ${s.value}`}</title></circle> : null;
          acc += len; return el;
        })}
        <text x="70" y="68" textAnchor="middle" className="fill-white" style={{ fontSize: 22, fontWeight: 800 }}>{top}</text>
        <text x="70" y="85" textAnchor="middle" style={{ fontSize: 9, fill: '#94a3b8', letterSpacing: 1 }}>{bottom}</text>
      </svg>
      <div className="space-y-1.5">{slices.map(s => (
        <div key={s.label} className="flex items-center gap-2 text-xs text-slate-300"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} /><span className="w-24">{s.label}</span><b className="text-white">{s.value}</b>
          <span className="text-slate-500">{total ? `${Math.round((s.value / total) * 100)}%` : '0%'}</span></div>
      ))}</div>
    </div>
  );
};

const StackedBars: React.FC<{ groups: { label: string; sub: string; segs: { name: string; value: number; color: string }[] }[] }> = ({ groups }) => {
  const W = 560; const H = 230; const pad = { l: 28, r: 8, t: 14, b: 44 };
  const max = Math.max(1, ...groups.map(g => g.segs.reduce((s, x) => s + x.value, 0)));
  const bw = (W - pad.l - pad.r) / groups.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      {[0, 0.25, 0.5, 0.75, 1].map(t => { const y = pad.t + (H - pad.t - pad.b) * (1 - t); return <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="rgba(255,255,255,0.07)" /><text x={pad.l - 4} y={y + 3} textAnchor="end" style={{ fontSize: 8, fill: '#64748b' }}>{Math.round(max * t)}</text></g>; })}
      {groups.map((g, i) => {
        let y = H - pad.b; const x = pad.l + i * bw + bw * 0.22; const w = bw * 0.56; const tot = g.segs.reduce((s, z) => s + z.value, 0);
        return (
          <g key={g.label}>
            {g.segs.map(s => { const h = (s.value / max) * (H - pad.t - pad.b); y -= h; return h > 0 ? <rect key={s.name} x={x} y={y} width={w} height={h} rx="3" fill={s.color}><title>{`${g.label} • ${s.name}: ${s.value}`}</title></rect> : null; })}
            {tot > 0 && <text x={x + w / 2} y={y - 4} textAnchor="middle" style={{ fontSize: 10, fontWeight: 700, fill: '#fff' }}>{tot}</text>}
            <text x={x + w / 2} y={H - pad.b + 13} textAnchor="middle" style={{ fontSize: 9, fill: '#cbd5e1' }}>{g.label}</text>
            <text x={x + w / 2} y={H - pad.b + 25} textAnchor="middle" style={{ fontSize: 8, fill: '#64748b' }}>{g.sub}</text>
          </g>
        );
      })}
    </svg>
  );
};

const HBars: React.FC<{ items: { label: string; value: number; color: string }[] }> = ({ items }) => {
  const max = Math.max(1, ...items.map(i => i.value));
  return (
    <div className="space-y-2.5">{items.map(i => (
      <div key={i.label} className="flex items-center gap-3">
        <span className="w-24 shrink-0 text-xs text-slate-300">{i.label}</span>
        <div className="h-5 flex-1 overflow-hidden rounded-md bg-white/5"><div className="h-full rounded-md transition-all duration-500" style={{ width: `${(i.value / max) * 100}%`, background: i.color, minWidth: i.value ? 6 : 0 }} /></div>
        <b className="w-6 text-right text-xs text-white">{i.value}</b>
      </div>
    ))}</div>
  );
};

const PT: React.FC<{ head: string[]; rows: (string | number)[][]; small?: boolean }> = ({ head, rows, small }) => (
  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 10, fontSize: small ? 9 : 10.5 }}>
    <thead><tr>{head.map(h => <th key={h} style={{ border: '1px solid #475569', background: '#e2e8f0', padding: '4px 5px', textAlign: 'left' }}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} style={{ pageBreakInside: 'avoid' }}>{r.map((c, j) => <td key={j} style={{ border: '1px solid #94a3b8', padding: '3px 5px', verticalAlign: 'top', whiteSpace: 'pre-wrap' }}>{c as any}</td>)}</tr>)}</tbody>
  </table>
);

// ============================================================
// MAIN COMPONENT
// ============================================================
const inpC = `${inp} !py-1 !px-2 !text-xs`;
const ensureCols = (cols: CustomCol[]) => { const have = new Set(cols.map(c => c.id)); return [...cols, ...DEFAULT_COLS.filter(c => !have.has(c.id))]; };

const AuditFileManager: React.FC<AuditFileManagerProps> = ({ selectedUnit, unitFullName, selectedYear, userRole, pageEditing, restGet, restSet }) => {
  const unit = selectedUnit; const year = selectedYear;
  const docId = `${unit}_${year}`; const lsKey = `audit_files/${docId}`;
  const editable = (pageEditing === undefined ? true : pageEditing) && userRole !== 'viewer';

  // ---------- core state ----------
  const [doc, setDoc] = useState<AuditDoc>(() => normalizeDoc(readLS(lsKey), unit, year));
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [save, setSave] = useState<{ s: 'idle' | 'saving' | 'saved' | 'error'; at: string; msg: string }>({ s: 'idle', at: '', msg: '' });
  const docRef = useRef(doc); docRef.current = doc;
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  const savedSnap = useRef<string>(JSON.stringify(doc));

  // ---------- UI state ----------
  const [catId, setCatId] = useState('buyer');
  const [subSel, setSubSel] = useState('');
  const [adding, setAdding] = useState(false);
  const [newOpt, setNewOpt] = useState('');
  const [selAuditId, setSelAuditId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'grid'>('cards');
  const [statusFilter, setStatusFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [activeField, setActiveField] = useState<{ rowId: string; key: string } | null>(null);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [undoMap, setUndoMap] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [scanText, setScanText] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanMsg, setScanMsg] = useState('');
  const [scanFileId, setScanFileId] = useState('');
  const [uploadMsg, setUploadMsg] = useState('');
  const [colPanel, setColPanel] = useState(false);
  const [colLabel, setColLabel] = useState('');
  const [colType, setColType] = useState<CustomCol['type']>('text');
  const [colOpts, setColOpts] = useState('');
  const [viewer, setViewer] = useState<{ name: string; url: string; mime: string } | null>(null);
  const [printScope, setPrintScope] = useState<'selected' | 'all'>('all');
  const [profileId, setProfileId] = useState('');

  const edit = (fn: (d: AuditDoc) => AuditDoc) => { if (!editable) return; setDoc(p => fn(p)); setDirty(true); };

  // ---------- persistence ----------
  const persist = async (silent: boolean): Promise<boolean> => {
    const d0 = docRef.current;
    setSave(s => ({ ...s, s: 'saving', msg: '' }));
    try {
      const stored: Record<string, number> = {};
      if (restSet) for (const a of allAttachments(d0)) if (!a.stored && blobCache.has(a.id)) stored[a.id] = await storeBlob(a, restSet);
      const mark = (d: AuditDoc): AuditDoc => {
        const m = (a: Attachment): Attachment => (stored[a.id] !== undefined ? { ...a, stored: true, chunks: stored[a.id] } : a);
        return { ...d, audits: d.audits.map(au => ({ ...au, files: au.files.map(m), rows: au.rows.map(r => ({ ...r, evidence: r.evidence ? m(r.evidence) : null })) })) };
      };
      const d1 = mark(d0); const updatedAt = new Date().toISOString();
      const payload = clean({ ...d1, unit, year, moduleId: 'doc_audit_file', updatedAt, summary: computeAuditCapSummary(d1) });
      writeLS(lsKey, payload);
      if (restSet) await restSet('audit_files', docId, payload);
      publishSummary(d1);
      savedSnap.current = JSON.stringify(d1);
      if (Object.keys(stored).length) setDoc(p => mark(p));
      if (docRef.current === d0 || Object.keys(stored).length) setDirty(false);
      setSave({ s: 'saved', at: new Date().toLocaleTimeString(), msg: restSet ? '' : 'Saved locally (cloud unavailable)' });
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('Audit file save failed', e);
      setSave({ s: 'error', at: '', msg: silent ? `Auto-save failed — ${msg}` : msg });
      return false;
    }
  };
  const persistRef = useRef(persist); persistRef.current = persist;

  useEffect(() => {
    let off = false;
    (async () => {
      setLoading(true);
      const local = readLS(lsKey); let remote: any = null;
      if (restGet) { try { remote = await restGet(`audit_files/${docId}`); } catch (e) { console.error('Audit file load failed', e); } }
      if (off) return;
      const pick = remote && (!local || String(remote.updatedAt || '') >= String(local.updatedAt || '')) ? remote : local;
      const d = normalizeDoc(pick, unit, year);
      const g = readLS(GLOBAL_OPTS_LS) || {};
      Object.keys(g).forEach(k => { d.customOptions[k] = Array.from(new Set([...(d.customOptions[k] || []), ...(g[k] || [])])); });
      savedSnap.current = JSON.stringify(normalizeDoc(remote || local, unit, year));
      setDoc(d); setDirty(false); setLoading(false);
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId]);

  // draft + debounced auto-save
  useEffect(() => {
    if (!dirty) return;
    writeLS(lsKey, { ...doc, unit, year, updatedAt: new Date().toISOString() });
    if (!editable) return;
    const t = window.setTimeout(() => { void persistRef.current(true); }, 2200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, dirty, editable]);

  // flush pending edits when leaving the page
  useEffect(() => () => { if (dirtyRef.current) void persistRef.current(true); }, []);

  // portal top-bar contract: Save Data / Cancel
  useEffect(() => {
    const onSave = (e: Event) => { (e as CustomEvent<{ promises: Promise<boolean>[] }>).detail?.promises?.push(persistRef.current(false)); };
    const onCancel = (e: Event) => {
      (e as CustomEvent<{ restore: Array<() => void> }>).detail?.restore?.push(() => {
        try {
          const d = normalizeDoc(JSON.parse(savedSnap.current), unit, year);
          dirtyRef.current = false; docRef.current = d; setDoc(d); setDirty(false); writeLS(lsKey, d);
        } catch { /* keep */ }
      });
    };
    window.addEventListener('portal-save-request', onSave); window.addEventListener('portal-page-cancel', onCancel);
    return () => { window.removeEventListener('portal-save-request', onSave); window.removeEventListener('portal-page-cancel', onCancel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit, year]);

  // ---------- derived ----------
  const cat = CATEGORIES.find(c => c.id === catId) || CATEGORIES[0];
  const subsFor = (cid: string) => [...(CATEGORIES.find(c => c.id === cid)?.subs || []), ...(doc.customOptions[cid] || [])];
  const visible = doc.audits.filter(a => a.category === catId && (!subSel || a.subType === subSel)).sort((a, b) => b.date.localeCompare(a.date));
  const audit = doc.audits.find(a => a.id === selAuditId) || null;
  const stats = useMemo(() => computeStats(doc.audits), [doc.audits]);
  const aid = audit?.id;
  const mode: Mode = audit?.mode || 'standard';
  const catLabel = (id: string) => CATEGORIES.find(c => c.id === id)?.label || id;
  const rowsShown = (audit?.rows || []).filter(r => (statusFilter === 'All' || (statusFilter === 'Overdue' ? rowState(r) === 'overdue' : r.status === statusFilter))
    && (!query.trim() || `${r.ncNo} ${r.finding} ${r.responsible} ${Object.values(r.f).join(' ')}`.toLowerCase().includes(query.toLowerCase())));

  // ---------- mutations ----------
  const upAudit = (patch: Partial<AuditSession>) => edit(d => ({ ...d, audits: d.audits.map(a => (a.id === aid ? { ...a, ...patch } : a)) }));
  const upRow = (rid: string, patch: Partial<CapRow>) => edit(d => ({ ...d, audits: d.audits.map(a => (a.id !== aid ? a : { ...a, rows: a.rows.map(r => (r.id === rid ? { ...r, ...patch } : r)) })) }));
  const upF = (rid: string, key: string, val: string) => edit(d => ({ ...d, audits: d.audits.map(a => (a.id !== aid ? a : { ...a, rows: a.rows.map(r => (r.id === rid ? { ...r, f: { ...r.f, [key]: val } } : r)) })) }));
  const upCustom = (rid: string, col: string, val: string) => edit(d => ({ ...d, audits: d.audits.map(a => (a.id !== aid ? a : { ...a, rows: a.rows.map(r => (r.id === rid ? { ...r, custom: { ...r.custom, [col]: val } } : r)) })) }));
  const addRow = () => { if (!audit) return; const r = newRow(audit.rows.length + 1); upAudit({ rows: [...audit.rows, r] }); setExpanded(x => ({ ...x, [r.id]: true })); };
  const delRow = (rid: string) => { if (!audit || !window.confirm('Delete this NC / CAP row?')) return; upAudit({ rows: audit.rows.filter(r => r.id !== rid) }); };
  const createAudit = () => {
    if (!editable) return;
    const a = newAudit(catId, subSel || subsFor(catId)[0] || '');
    edit(d => ({ ...d, audits: [...d.audits, a] })); setSelAuditId(a.id);
  };
  const deleteAudit = () => {
    if (!audit || !window.confirm(`Delete audit session "${audit.subType || catLabel(audit.category)}" and all its CAP rows?`)) return;
    edit(d => ({ ...d, audits: d.audits.filter(a => a.id !== audit.id) })); setSelAuditId(null);
  };
  const addCustomOption = () => {
    const v = newOpt.trim(); if (!v || !editable) return;
    edit(d => ({ ...d, customOptions: { ...d.customOptions, [catId]: Array.from(new Set([...(d.customOptions[catId] || []), v])) } }));
    const g = readLS(GLOBAL_OPTS_LS) || {}; g[catId] = Array.from(new Set([...(g[catId] || []), v])); writeLS(GLOBAL_OPTS_LS, g);
    setSubSel(v); setNewOpt(''); setAdding(false);
  };
  const addColumn = (preset?: CustomCol) => {
    const col: CustomCol = preset ? preset : { id: `col_${uid()}`, label: colLabel.trim(), type: colType, options: colType === 'select' ? colOpts.split(',').map(s => s.trim()).filter(Boolean) : undefined };
    if (!col.label || doc.customCols.some(c => c.id === col.id)) return;
    edit(d => ({ ...d, customCols: [...d.customCols, col] })); setColLabel(''); setColOpts(''); setColType('text');
  };
  const removeColumn = (id: string) => { if (window.confirm('Remove this column? Its values in all rows will be hidden.')) edit(d => ({ ...d, customCols: d.customCols.filter(c => c.id !== id) })); };

  // ---------- uploads / viewer ----------
  const handleUpload = async (list: FileList | null, kind: 'audit' | 'evidence', rowId?: string) => {
    if (!list || !list.length || !editable || !audit) return;
    const out: Attachment[] = []; const errs: string[] = []; const extracted: ExtractedNc[] = [];
    for (const file of Array.from(list)) {
      try {
        out.push(await makeAttachment(file));
      } catch (error) {
        errs.push(error instanceof Error ? error.message : String(error));
        continue;
      }
      if (kind === 'audit') {
        try {
          const result = await extractAuditFile(file);
          extracted.push(...result.items);
          if (result.note) errs.push(`${file.name}: ${result.note}`);
        } catch (error) {
          errs.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    if (out.length) {
      if (kind === 'audit') { upAudit({ files: [...audit.files, ...out] }); setScanFileId(out[out.length - 1].id); }
      else if (rowId) upRow(rowId, { evidence: out[0] });
    }
    if (kind === 'audit' && extracted.length) {
      const rows = extracted.map(item => ({
        ...newRow(audit.rows.length + 1), ncNo: item.ncNo, department: guessDept(item.finding), finding: item.finding,
        target: item.deadline, custom: { col_clause: item.clause, col_severity: item.severity },
      }));
      edit(d => ({
        ...d,
        customCols: ensureCols(d.customCols),
        audits: d.audits.map(item => item.id === audit.id ? { ...item, rows: [...item.rows, ...rows] } : item),
      }));
      setExpanded(current => ({ ...current, ...Object.fromEntries(rows.map(row => [row.id, true])) }));
    }
    const uploadedMessage = out.length
      ? `${out.length} file(s) added${extracted.length ? `; ${extracted.length} finding(s) extracted into editable CAP rows` : ''} — saved automatically; use Save Data to confirm.`
      : '';
    setUploadMsg([uploadedMessage, ...errs].filter(Boolean).join(' '));
  };
  const blobOf = async (att: Attachment) => { const u = await loadDataUrl(att, restGet); if (!u) { setUploadMsg('File content is not available on this device yet.'); return null; } return (await fetch(u)).blob(); };
  const openAtt = async (att: Attachment) => { const b = await blobOf(att); if (b) setViewer({ name: att.name, url: URL.createObjectURL(b), mime: att.mime }); };
  const closeViewer = () => { if (viewer) URL.revokeObjectURL(viewer.url); setViewer(null); };
  const downloadAtt = async (att: Attachment) => {
    const b = await blobOf(att); if (!b) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = att.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---------- AI ----------
  const aiFill = async (row: CapRow, key: string) => {
    if (!editable || !audit) return; const bk = `${row.id}:${key}`; setAiBusy(bk);
    try {
      const keywords = row.f[key] || '';
      const res = await aiWrite(key, audit.mode, keywords, row);
      setUndoMap(u => ({ ...u, [bk]: keywords })); upF(row.id, key, res.text);
      setNote(`${fieldLabel(audit.mode, key)} written by ${res.engine}.`);
    } finally { setAiBusy(null); }
  };
  const aiFillAll = async (row: CapRow) => {
    if (!editable || !audit) return; setAiBusy(`${row.id}:*`);
    try {
      const patch: Record<string, string> = {}; let engine = '';
      for (const k of MODE_KEYS[audit.mode]) if (!row.f[k]) { const r = await aiWrite(k, audit.mode, '', { ...row, f: { ...row.f, ...patch } }); patch[k] = r.text; engine = r.engine; }
      if (Object.keys(patch).length) { edit(d => ({ ...d, audits: d.audits.map(a => (a.id !== aid ? a : { ...a, rows: a.rows.map(r => (r.id === row.id ? { ...r, f: { ...r.f, ...patch } } : r)) })) })); setNote(`${Object.keys(patch).length} empty section(s) drafted by ${engine}.`); }
    } finally { setAiBusy(null); }
  };
  const convertScan = async () => {
    if (!editable || !audit) return; setScanBusy(true); setScanMsg('');
    try {
      let res: { items: ExtractedNc[]; engine: string; note?: string };
      if (scanText.trim()) res = await extractFromSource({ text: scanText });
      else {
        const attachment = audit.files.find(file => file.id === scanFileId) || audit.files[audit.files.length - 1];
        const dataUrl = attachment ? await loadDataUrl(attachment, restGet) : null;
        if (!attachment || !dataUrl) { setScanMsg('Upload a scan / PDF above, or paste the raw findings text, then convert.'); return; }
        const blob = await (await fetch(dataUrl)).blob();
        res = await extractAuditFile(new File([blob], attachment.name, { type: attachment.mime }));
      }
      if (!res.items.length) { setScanMsg(res.note || 'No findings were detected. Try pasting the text with one finding per line (e.g. "NC 1. …").'); return; }
      const rows: CapRow[] = res.items.map(x => ({ ...newRow(0), ncNo: x.ncNo, department: guessDept(x.finding), finding: x.finding, target: x.deadline, custom: { col_clause: x.clause, col_severity: x.severity } }));
      edit(d => ({ ...d, customCols: ensureCols(d.customCols), audits: d.audits.map(a => (a.id === aid ? { ...a, rows: [...a.rows, ...rows] } : a)) }));
      setExpanded(x => { const n = { ...x }; rows.forEach(r => { n[r.id] = true; }); return n; });
      setScanMsg(`✔ ${res.engine}: ${rows.length} NC row(s) extracted into the CAP editor below.`); setScanText('');
    } catch (e) { setScanMsg(`Conversion failed — ${e instanceof Error ? e.message : String(e)}`); } finally { setScanBusy(false); }
  };

  // ---------- export ----------
  let brandLogo = '/epyllion-logo.png';
  try { brandLogo = localStorage.getItem('corporate_brand_logo') || brandLogo; } catch { /* default */ }
  let profiles: any[] = []; try { profiles = getUnitSignatoryProfiles(unit) || []; } catch { /* group view */ }
  let sign: any = null; try { sign = resolveUnitSignatoryProfile(unit, 'Compliance', profileId); } catch { /* none */ }
  const printAudits = printScope === 'selected' && audit ? [audit] : doc.audits;
  const doPrint = () => {
    const prev = document.title; document.title = ' ';
    const restore = () => { document.title = prev; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore); window.setTimeout(() => window.print(), 60);
  };
  const doExcel = () => {
    const el = document.getElementById('audit-print-root'); if (!el) return;
    const html = `<html><head><meta charset="utf-8"></head><body>${el.innerHTML}</body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Audit_File_CAP_${unit}_${year}.xls`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
  };
  const rootPrint = (r: CapRow, m: Mode) => {
    if (m === 'pdca') return r.f.plan || '';
    if (m === 'fishbone') return ['man', 'machine', 'material', 'method', 'environment', 'measurement'].filter(k => r.f[k]).map(k => r.f[k]).concat(r.f.root ? [`CORE ROOT CAUSE: ${r.f.root}`] : []).join('\n');
    if (m === 'why5') return ['why1', 'why2', 'why3', 'why4', 'why5'].filter(k => r.f[k]).map((k, i) => `Why ${i + 1}: ${r.f[k]}`).concat(r.f.root ? [`SYSTEMIC ROOT CAUSE: ${r.f.root}`] : []).join('\n');
    return [r.f.root, r.f.immediate ? `Immediate correction: ${r.f.immediate}` : ''].filter(Boolean).join('\n');
  };
  const capPrint = (r: CapRow, m: Mode) =>
    m === 'pdca' ? [r.f.do && `DO: ${r.f.do}`, r.f.check && `CHECK: ${r.f.check}`, r.f.act && `ACT: ${r.f.act}`].filter(Boolean).join('\n')
      : [r.f.cap, m === 'standard' && r.f.verify ? `Verification: ${r.f.verify}` : ''].filter(Boolean).join('\n');
  const capGrid = (r: CapRow) => (mode === 'pdca' ? capPrint(r, 'pdca') : r.f.cap || '');
  const rootGrid = (r: CapRow) => (mode === 'pdca' ? r.f.plan || '' : r.f.root || '');
  const sigPeople: [string, any][] = sign ? [['Prepared By', sign.preparedBy], ['Checked By', sign.checkedBy], ['Approved By', sign.approvedBy]] : [['Prepared By', {}], ['Checked By', {}], ['Approved By', {}]];

  // ============================================================
  // RENDER HELPERS
  // ============================================================
  const customInput = (row: CapRow, col: CustomCol, compact = false) => {
    const v = row.custom[col.id] || ''; const set = (x: string) => upCustom(row.id, col.id, x); const cls = compact ? inpC : inp;
    if (col.type === 'select') return <select className={cls} disabled={!editable} value={v} onChange={e => set(e.target.value)}><option value="">—</option>{(col.options || []).map(o => <option key={o} value={o}>{o}</option>)}</select>;
    return <input className={cls} readOnly={!editable} type={col.type === 'date' ? 'date' : col.type === 'number' ? 'number' : 'text'} value={v} onChange={e => set(e.target.value)} />;
  };
  const attChip = (att: Attachment, onRemove?: () => void) => (
    <span key={att.id} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200">
      <Paperclip size={11} className="shrink-0 text-emerald-300" /><span className="max-w-[160px] truncate" title={att.name}>{att.name}</span>
      <span className="text-slate-500">{(att.size / 1024).toFixed(0)} KB</span>
      <button type="button" onClick={() => void openAtt(att)} title="View" className="text-cyan-300 hover:text-cyan-200"><Eye size={13} /></button>
      <button type="button" onClick={() => void downloadAtt(att)} title="Download" className="text-emerald-300 hover:text-emerald-200"><Download size={13} /></button>
      {editable && onRemove && <button type="button" onClick={onRemove} title="Remove" className="text-rose-300 hover:text-rose-200"><X size={13} /></button>}
    </span>
  );

  const renderFw = (r: CapRow, key: string) => {
    const bk = `${r.id}:${key}`; const busy = aiBusy === bk || aiBusy === `${r.id}:*`;
    return (
      <div key={key}>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/90">{fieldLabel(mode, key)}</span>
          {editable && (
            <span className="flex items-center gap-1">
              {undoMap[bk] !== undefined && <button type="button" onClick={() => { upF(r.id, key, undoMap[bk]); setUndoMap(u => { const n = { ...u }; delete n[bk]; return n; }); }} className="inline-flex items-center gap-1 rounded-md border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"><RefreshCw size={10} />Undo</button>}
              <button type="button" disabled={busy} onClick={() => void aiFill(r, key)} className="rounded-md bg-gradient-to-r from-violet-500/80 to-fuchsia-500/80 px-2 py-0.5 text-[10px] font-bold text-white hover:from-violet-400 hover:to-fuchsia-400 disabled:opacity-50">{busy ? 'Writing…' : '✨ AI Write'}</button>
            </span>
          )}
        </div>
        <textarea className={`${inp} min-h-[84px] resize-y`} rows={3} readOnly={!editable} value={r.f[key] || ''}
          onFocus={() => setActiveField({ rowId: r.id, key })} onChange={e => upF(r.id, key, e.target.value)}
          placeholder={editable ? 'Type manually — or enter 2–4 keywords (e.g. “secondary containment missing chemical drum”) and click ✨ AI Write' : ''} />
      </div>
    );
  };

  // ============================================================
  // SECTION 1 — EXECUTIVE DASHBOARD
  // ============================================================
  const renderDashboard = () => {
    const sum = computeAuditCapSummary(doc);
    const slices = [{ label: 'Closed', value: stats.st.closed, color: C.emerald }, { label: 'In Progress', value: stats.st.progress, color: C.cyan }, { label: 'Open', value: stats.st.open, color: C.amber }, { label: 'Overdue', value: stats.st.overdue, color: C.rose }];
    const groups = CHART_GROUPS.map(g => ({ label: g, sub: `${stats.catAgg[g].audits} audit${stats.catAgg[g].audits === 1 ? '' : 's'}`, segs: [{ name: 'Closed NCs', value: stats.catAgg[g].closed, color: C.emerald }, { name: 'Open NCs', value: stats.catAgg[g].open, color: C.amber }] }));
    const depColors = [C.cyan, C.violet, C.amber, C.emerald, C.rose, C.blue];
    return (
      <section className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <KpiCard icon={<ClipboardCheck size={14} />} label="Total Audits Conducted" value={stats.conducted} sub={`${doc.audits.length} session(s) on file`} tone={C.cyan} />
          <KpiCard icon={<ShieldAlert size={14} />} label="Open Non-Conformities" value={stats.openNcs} sub={`of ${stats.total} NCs raised`} tone={C.amber} />
          <KpiCard icon={<CheckCircle2 size={14} />} label="Closed / Verified CAPs" value={stats.st.closed} sub="effectiveness verified" tone={C.emerald} />
          <KpiCard icon={<AlarmClock size={14} />} label="Overdue CAPs" value={stats.st.overdue} sub="past target date" tone={C.rose} />
          <KpiCard icon={<Gauge size={14} />} label="CAP Closure Rate" value={stats.rate === null ? '—' : `${stats.rate}%`} sub={`${stats.st.closed}/${stats.total} closed`} tone={C.violet} />
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          <div className={`${glass} p-4`}>
            <h3 className="mb-3 text-sm font-bold text-white">CAP Status Breakdown</h3>
            <Donut slices={slices} top={stats.rate === null ? '—' : `${stats.rate}%`} bottom="CLOSED" />
          </div>
          <div className={`${glass} p-4`}>
            <h3 className="mb-2 text-sm font-bold text-white">Audits & NCs by Audit Category</h3>
            <StackedBars groups={groups} />
            <Legend items={[{ label: 'Closed NCs', color: C.emerald }, { label: 'Open NCs', color: C.amber }]} />
          </div>
          <div className={`${glass} p-4`}>
            <h3 className="mb-3 text-sm font-bold text-white">Department-Wise Open CAPs</h3>
            <HBars items={DEPARTMENTS.map((d, i) => ({ label: d, value: stats.dep[d], color: depColors[i % depColors.length] }))} />
          </div>
        </div>
        {sum.upcoming.length > 0 && (
          <div className={`${glass} flex flex-wrap items-center gap-2 px-4 py-3`}>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300"><AlarmClock size={14} />Upcoming CAP deadlines</span>
            {sum.upcoming.slice(0, 5).map((u, i) => <span key={i} className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-100">{fmtDate(u.date)} • {u.label} • {u.days === 0 ? 'today' : `${u.days}d`}</span>)}
          </div>
        )}
      </section>
    );
  };

  // ============================================================
  // SECTION 2 — CASCADING SELECTOR + SESSIONS
  // ============================================================
  const renderSelector = () => (
    <section className={`${glass} p-4`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white"><Layers size={15} className="text-emerald-300" />Audit Type & Sessions</h3>
        <button type="button" disabled={!editable} onClick={createAudit} className={btnEmerald}><Plus size={13} />New Audit Session</button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Audit Type">
          <select className={inp} value={catId} onChange={e => { setCatId(e.target.value); setSubSel(''); setAdding(false); setSelAuditId(null); }}>
            {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Audit Sub-Type">
          <select className={inp} value={subSel} onChange={e => { if (e.target.value === '__add__') { setAdding(true); return; } setAdding(false); setSubSel(e.target.value); setSelAuditId(null); }}>
            <option value="">All — {cat.label}</option>
            {subsFor(catId).map(s => <option key={s} value={s}>{s}</option>)}
            <option value="__add__" disabled={!editable}>{cat.addLabel}</option>
          </select>
        </Field>
      </div>
      {adding && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3">
          <input autoFocus className={`${inp} max-w-sm`} value={newOpt} placeholder={`${cat.addLabel.replace('+ ', '')} …`} onChange={e => setNewOpt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addCustomOption(); }} />
          <button type="button" onClick={addCustomOption} disabled={!newOpt.trim() || !editable} className={btnEmerald}><Plus size={13} />Add</button>
          <button type="button" onClick={() => { setAdding(false); setNewOpt(''); }} className={btnGhost}>Cancel</button>
          {!editable && <span className="text-[11px] text-amber-300">Click Edit in the top bar to add options.</span>}
        </div>
      )}
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {visible.map(a => {
          const total = a.rows.length; const closed = a.rows.filter(r => r.status === 'Closed').length; const on = a.id === selAuditId;
          return (
            <button key={a.id} type="button" onClick={() => setSelAuditId(a.id)} className={`rounded-xl border p-3 text-left transition ${on ? 'border-emerald-400/60 bg-emerald-500/10 ring-1 ring-emerald-400/40' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'}`}>
              <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-bold text-white">{a.subType || cat.label}</span><span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${a.status === 'Closed' ? statusChip('Closed') : statusChip('In Progress')}`}>{a.status}</span></div>
              <div className="mt-1 text-[11px] text-slate-400">{fmtDate(a.date)} • {a.leadAuditor || 'Auditor not set'}{a.score ? ` • Score ${a.score}` : ''}</div>
              <div className="mt-2 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-emerald-400" style={{ width: `${total ? (closed / total) * 100 : 0}%` }} /></div><span className="text-[10px] text-slate-300">{closed}/{total} CAPs</span></div>
            </button>
          );
        })}
        {!visible.length && <div className="col-span-full rounded-xl border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">No audit sessions for this selection yet.{editable ? ' Click “New Audit Session” to start.' : ' Click Edit in the top bar, then create one.'}</div>}
      </div>
    </section>
  );

  // ============================================================
  // SECTION 2b/3 — SESSION DETAILS, UPLOADER, AI SCAN CONVERTER
  // ============================================================
  const renderSession = () => {
    if (!audit) return null;
    return (
      <section className="space-y-4">
        <div className={`${glass} p-4`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">{catLabel(audit.category)} <span className="text-slate-400">→</span> {audit.subType || '—'}</h3>
            <button type="button" disabled={!editable} onClick={deleteAudit} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-40"><Trash2 size={13} />Delete Session</button>
          </div>
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Field label="Audit Date"><input type="date" className={inp} readOnly={!editable} disabled={!editable} value={audit.date} onChange={e => upAudit({ date: e.target.value })} /></Field>
            <Field label="Lead Auditor / Firm"><input className={inp} readOnly={!editable} value={audit.leadAuditor} onChange={e => upAudit({ leadAuditor: e.target.value })} placeholder="e.g. SGS / Buyer team" /></Field>
            <Field label="Audit Score / Rating"><input className={inp} readOnly={!editable} value={audit.score} onChange={e => upAudit({ score: e.target.value })} placeholder="e.g. 82% / B / Silver" /></Field>
            <Field label="CAP Submission Deadline"><input type="date" className={inp} readOnly={!editable} disabled={!editable} value={audit.capDeadline} onChange={e => upAudit({ capDeadline: e.target.value })} /></Field>
            <Field label="Status"><select className={inp} disabled={!editable} value={audit.status} onChange={e => upAudit({ status: e.target.value as AuditStatus })}>{AUDIT_STATUSES.map(s => <option key={s}>{s}</option>)}</select></Field>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {/* uploader */}
          <div className={`${glass} p-4`}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white"><UploadCloud size={15} className="text-cyan-300" />Original Audit Report & Scan Uploader</h3>
            <div className="flex flex-wrap gap-2">
              <label className={`${btnEmerald} ${editable ? 'cursor-pointer' : 'pointer-events-none opacity-40'}`}><UploadCloud size={13} />Upload Report / Scan<input type="file" multiple accept={AUDIT_FILE_ACCEPT} className="hidden" disabled={!editable} onChange={e => { void handleUpload(e.target.files, 'audit'); e.target.value = ''; }} /></label>
              <label className={`${btnGhost} ${editable ? 'cursor-pointer' : 'pointer-events-none opacity-40'}`}><Camera size={13} />Mobile Camera Scan<input type="file" accept={AUDIT_FILE_ACCEPT} capture="environment" className="hidden" disabled={!editable} onChange={e => { void handleUpload(e.target.files, 'audit'); e.target.value = ''; }} /></label>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">JPG / PNG / PDF • max 10 MB per file • photos are auto-compressed.</p>
            <div className="mt-3 flex flex-wrap gap-2">{audit.files.map(f => attChip(f, () => upAudit({ files: audit.files.filter(x => x.id !== f.id) })))}{!audit.files.length && <span className="text-xs text-slate-500">No documents uploaded.</span>}</div>
            {uploadMsg && <p className="mt-2 text-[11px] text-amber-300">{uploadMsg}</p>}
          </div>

          {/* AI scan → CAP */}
          <div className={`${glass} border-violet-400/20 p-4`}>
            <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-white"><ScanLine size={15} className="text-violet-300" />✨ AI Scan-to-Editable CAP Extractor</h3>
            <p className="mb-2 text-[11px] text-slate-400">Engine: server-side Gemini AI with a local parser fallback for text extraction.</p>
            {audit.files.length > 0 && (
              <select className={`${inp} mb-2`} disabled={!editable} value={scanFileId || audit.files[audit.files.length - 1].id} onChange={e => setScanFileId(e.target.value)}>
                {audit.files.map(f => <option key={f.id} value={f.id}>Source file: {f.name}</option>)}
              </select>
            )}
            <textarea className={`${inp} min-h-[88px]`} readOnly={!editable} value={scanText} onChange={e => setScanText(e.target.value)} placeholder={'…or paste raw audit findings here, e.g.\nNC 1. Clause 4.2 — Fire exit blocked in sewing floor B. Deadline: 15/03/2026\nNC 2. Clause 7.1 — Chemical drums without secondary containment. Due: 30 Mar 2026'} />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" disabled={!editable || scanBusy} onClick={() => void convertScan()} className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-fuchsia-500 px-3 py-2 text-xs font-bold text-white shadow-lg shadow-violet-900/40 hover:from-violet-400 hover:to-fuchsia-400 disabled:opacity-40"><Sparkles size={13} />{scanBusy ? 'Converting…' : 'Convert Scan / PDF to Editable CAP Form'}</button>
              {!editable && <span className="text-[11px] text-amber-300">Unlock with Edit to convert.</span>}
            </div>
            {scanMsg && <p className={`mt-2 text-[11px] ${scanMsg.startsWith('✔') ? 'text-emerald-300' : 'text-amber-300'}`}>{scanMsg}</p>}
          </div>
        </div>
      </section>
    );
  };

  // ============================================================
  // SECTION 3/4 — MULTI-FRAMEWORK CAP EDITOR (cards + Excel-like grid)
  // ============================================================
  const renderCard = (r: CapRow, idx: number) => {
    const open = !!expanded[r.id]; const st = rowState(r);
    const ak = activeField?.rowId === r.id ? activeField.key : MODE_KEYS[mode][0];
    const sug = r.finding.trim() ? localWrite(ak, mode, '', r.finding) : '';
    const keys = MODE_KEYS[mode];
    const groups = mode === 'fishbone' ? [keys.slice(0, 6), keys.slice(6)] : mode === 'why5' ? [keys.slice(0, 5), keys.slice(5)] : [keys];
    const gcls = (g: number) => (mode === 'fishbone' && g === 0 ? 'md:grid-cols-3' : mode === 'why5' && g === 0 ? 'md:grid-cols-1' : 'md:grid-cols-2');
    return (
      <div key={r.id} className={`rounded-2xl border ${st === 'overdue' ? 'border-rose-400/40' : 'border-white/10'} bg-white/[0.03]`}>
        <button type="button" onClick={() => setExpanded(x => ({ ...x, [r.id]: !open }))} className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left">
          {open ? <ChevronDown size={15} className="text-emerald-300" /> : <ChevronRight size={15} className="text-slate-400" />}
          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">{r.ncNo || `#${idx + 1}`}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-slate-100">{r.finding || <em className="text-slate-500">No finding description yet</em>}</span>
          {r.custom.col_severity && <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-slate-300">{r.custom.col_severity}</span>}
          <span className="text-[11px] text-slate-400">{r.responsible || 'Unassigned'} • {r.target ? fmtDate(r.target) : 'No date'}</span>
          {st === 'overdue' && <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">OVERDUE</span>}
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusChip(r.status)}`}>{r.status}</span>
        </button>
        {open && (
          <div className="space-y-4 border-t border-white/10 p-4">
            <div className="grid gap-3 md:grid-cols-4">
              <Field label="NC No."><input className={inp} readOnly={!editable} value={r.ncNo} onChange={e => upRow(r.id, { ncNo: e.target.value })} /></Field>
              <Field label="Department"><select className={inp} disabled={!editable} value={r.department} onChange={e => upRow(r.id, { department: e.target.value })}>{DEPARTMENTS.map(d => <option key={d}>{d}</option>)}</select></Field>
              <Field label="Status"><select className={inp} disabled={!editable} value={r.status} onChange={e => upRow(r.id, { status: e.target.value as CapStatus })}>{CAP_STATUSES.map(s => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Target Completion Date"><input type="date" className={inp} readOnly={!editable} disabled={!editable} value={r.target} onChange={e => upRow(r.id, { target: e.target.value })} /></Field>
            </div>
            <Field label="NC / Finding Description"><textarea className={`${inp} min-h-[70px]`} rows={2} readOnly={!editable} value={r.finding} onChange={e => upRow(r.id, { finding: e.target.value })} placeholder="Describe the non-conformity exactly as written in the audit report" /></Field>

            {editable && sug && sug !== r.f[ak] && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-amber-200"><Lightbulb size={13} />Live AI Suggestion • {fieldLabel(mode, ak)}</div>
                <p className="text-xs leading-relaxed text-amber-50/90">{sug}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => upF(r.id, ak, sug)} className="rounded-md bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-900 hover:bg-amber-300">Insert</button>
                  <button type="button" onClick={() => upF(r.id, ak, `${r.f[ak] ? `${r.f[ak]} ` : ''}${sug}`)} className="rounded-md border border-amber-300/40 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/10">Append</button>
                  <button type="button" disabled={aiBusy === `${r.id}:*`} onClick={() => void aiFillAll(r)} className="rounded-md border border-violet-300/40 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-400/10 disabled:opacity-50">{aiBusy === `${r.id}:*` ? 'Drafting…' : '✨ Draft all empty sections'}</button>
                </div>
              </div>
            )}

            {groups.map((g, gi) => <div key={gi} className={`grid gap-3 ${gcls(gi)}`}>{g.map(k => renderFw(r, k))}</div>)}

            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Responsible Person Name"><input className={inp} readOnly={!editable} value={r.responsible} onChange={e => upRow(r.id, { responsible: e.target.value })} /></Field>
              <Field label="Designation"><input className={inp} readOnly={!editable} value={r.designation} onChange={e => upRow(r.id, { designation: e.target.value })} /></Field>
              <Field label="Contact Number"><input className={inp} readOnly={!editable} value={r.contact} onChange={e => upRow(r.id, { contact: e.target.value })} inputMode="tel" /></Field>
            </div>
            {doc.customCols.length > 0 && <div className="grid gap-3 md:grid-cols-4">{doc.customCols.map(c => <Field key={c.id} label={c.label}>{customInput(r, c)}</Field>)}</div>}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Closure Evidence</span>
                {r.evidence ? attChip(r.evidence, () => upRow(r.id, { evidence: null })) : <span className="text-xs text-slate-500">None attached</span>}
                <label className={`${btnGhost} ${editable ? 'cursor-pointer' : 'pointer-events-none opacity-40'}`}><UploadCloud size={12} />Upload<input type="file" accept={AUDIT_FILE_ACCEPT} className="hidden" disabled={!editable} onChange={e => { void handleUpload(e.target.files, 'evidence', r.id); e.target.value = ''; }} /></label>
              </div>
              <button type="button" disabled={!editable} onClick={() => delRow(r.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-40"><Trash2 size={12} />Delete Row</button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderGrid = () => (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="min-w-full text-xs">
        <thead><tr className="bg-slate-900/80 text-left text-[10px] uppercase tracking-wider text-slate-400">
          {['#', 'NC No.', 'Finding', 'Dept', mode === 'pdca' ? 'Plan (Root Cause)' : 'Root Cause', mode === 'pdca' ? 'Do / Check / Act' : 'CAP', 'Responsible', 'Designation', 'Contact', 'Target', 'Status', 'Evidence'].map(h => <th key={h} className="whitespace-nowrap px-2 py-2">{h}</th>)}
          {doc.customCols.map(c => <th key={c.id} className="whitespace-nowrap px-2 py-2">{c.label}{editable && <button type="button" onClick={() => removeColumn(c.id)} className="ml-1 text-rose-300 hover:text-rose-200" title="Remove column">×</button>}</th>)}
          <th className="px-2 py-2" />
        </tr></thead>
        <tbody>
          {rowsShown.map((r, i) => (
            <tr key={r.id} className={`border-t border-white/5 align-top ${rowState(r) === 'overdue' ? 'bg-rose-500/5' : ''}`}>
              <td className="px-2 py-1.5 text-slate-500">{i + 1}</td>
              <td className="px-1 py-1"><input className={`${inpC} w-[80px]`} readOnly={!editable} value={r.ncNo} onChange={e => upRow(r.id, { ncNo: e.target.value })} /></td>
              <td className="px-1 py-1"><textarea className={`${inpC} min-w-[220px]`} rows={2} readOnly={!editable} value={r.finding} onChange={e => upRow(r.id, { finding: e.target.value })} /></td>
              <td className="px-1 py-1"><select className={inpC} disabled={!editable} value={r.department} onChange={e => upRow(r.id, { department: e.target.value })}>{DEPARTMENTS.map(d => <option key={d}>{d}</option>)}</select></td>
              <td className="px-1 py-1"><textarea className={`${inpC} min-w-[220px]`} rows={2} readOnly={!editable} value={rootGrid(r)} onChange={e => upF(r.id, mode === 'pdca' ? 'plan' : 'root', e.target.value)} /></td>
              <td className="px-1 py-1"><textarea className={`${inpC} min-w-[220px]`} rows={2} readOnly={!editable || mode === 'pdca'} value={capGrid(r)} onChange={e => upF(r.id, 'cap', e.target.value)} title={mode === 'pdca' ? 'Edit Do / Check / Act in Card view' : ''} /></td>
              <td className="px-1 py-1"><input className={`${inpC} min-w-[120px]`} readOnly={!editable} value={r.responsible} onChange={e => upRow(r.id, { responsible: e.target.value })} /></td>
              <td className="px-1 py-1"><input className={`${inpC} min-w-[110px]`} readOnly={!editable} value={r.designation} onChange={e => upRow(r.id, { designation: e.target.value })} /></td>
              <td className="px-1 py-1"><input className={`${inpC} min-w-[110px]`} readOnly={!editable} value={r.contact} onChange={e => upRow(r.id, { contact: e.target.value })} /></td>
              <td className="px-1 py-1"><input type="date" className={`${inpC} min-w-[125px]`} readOnly={!editable} disabled={!editable} value={r.target} onChange={e => upRow(r.id, { target: e.target.value })} /></td>
              <td className="px-1 py-1"><select className={`${inpC} min-w-[130px]`} disabled={!editable} value={r.status} onChange={e => upRow(r.id, { status: e.target.value as CapStatus })}>{CAP_STATUSES.map(s => <option key={s}>{s}</option>)}</select></td>
              <td className="px-1 py-1">{r.evidence ? attChip(r.evidence) : <span className="text-slate-600">—</span>}</td>
              {doc.customCols.map(c => <td key={c.id} className="px-1 py-1">{customInput(r, c, true)}</td>)}
              <td className="px-1 py-1"><button type="button" disabled={!editable} onClick={() => delRow(r.id)} className="text-rose-300 hover:text-rose-200 disabled:opacity-30"><Trash2 size={13} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderEditor = () => {
    if (!audit) return null;
    return (
      <section className={`${glass} p-4`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white"><Pencil size={15} className="text-emerald-300" />AI CAP Command Center <span className="text-xs font-normal text-slate-400">({audit.rows.length} NC row{audit.rows.length === 1 ? '' : 's'})</span></h3>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={!editable} onClick={addRow} className={btnEmerald}><Plus size={13} />Add NC Row</button>
            <button type="button" disabled={!editable} onClick={() => setColPanel(v => !v)} className={btnGhost}><Table size={13} />+ Add Custom Column / Section</button>
          </div>
        </div>

        {/* framework switcher */}
        <div className="mb-3 flex flex-wrap gap-1.5 rounded-xl bg-slate-950/60 p-1.5">
          {MODES.map(m => (
            <button key={m.id} type="button" disabled={!editable} onClick={() => upAudit({ mode: m.id })} title={m.label}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition disabled:cursor-default ${mode === m.id ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow' : 'text-slate-300 hover:bg-white/10'}`}>{m.label}</button>
          ))}
        </div>
        <p className="mb-3 text-[11px] text-slate-400">
          {mode === 'standard' && 'Finding → Root Cause → Immediate Correction → Corrective & Preventive Action → Verification'}
          {mode === 'pdca' && 'Plan → Do → Check → Act'}
          {mode === 'fishbone' && 'Man • Machine • Material • Method • Environment • Measurement → Core Root Cause → CAP'}
          {mode === 'why5' && 'Why 1 → Why 2 → Why 3 → Why 4 → Why 5 → Systemic Root Cause → CAP'}
          {!editable && ' • Switching framework is available in Edit mode.'}
        </p>

        {colPanel && editable && (
          <div className="mb-3 space-y-3 rounded-xl border border-cyan-400/30 bg-cyan-500/5 p-3">
            <div className="flex flex-wrap items-center gap-2"><span className="text-[11px] font-bold text-cyan-200">Quick add:</span>
              {COL_PRESETS.filter(p => !doc.customCols.some(c => c.id === p.id)).map(p => <button key={p.id} type="button" onClick={() => addColumn(p)} className={btnGhost}><Plus size={11} />{p.label}</button>)}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Custom column name" className="w-52"><input className={inp} value={colLabel} onChange={e => setColLabel(e.target.value)} placeholder="e.g. Buyer Ref No." /></Field>
              <Field label="Type" className="w-32"><select className={inp} value={colType} onChange={e => setColType(e.target.value as CustomCol['type'])}><option value="text">Text</option><option value="select">Dropdown</option><option value="date">Date</option><option value="number">Number</option></select></Field>
              {colType === 'select' && <Field label="Options (comma separated)" className="w-64"><input className={inp} value={colOpts} onChange={e => setColOpts(e.target.value)} placeholder="Critical, Major, Minor" /></Field>}
              <button type="button" disabled={!colLabel.trim()} onClick={() => addColumn()} className={btnEmerald}><Plus size={13} />Add Column</button>
            </div>
            <div className="flex flex-wrap gap-1.5">{doc.customCols.map(c => <span key={c.id} className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-200">{c.label}<button type="button" onClick={() => removeColumn(c.id)} className="text-rose-300 hover:text-rose-200"><X size={11} /></button></span>)}</div>
          </div>
        )}

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1"><Search size={13} className="absolute left-2.5 top-2.5 text-slate-500" /><input className={`${inp} !pl-8`} placeholder="Search NC, finding, responsible…" value={query} onChange={e => setQuery(e.target.value)} /></div>
          <select className={`${inp} !w-auto`} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>{['All', ...CAP_STATUSES, 'Overdue'].map(s => <option key={s}>{s}</option>)}</select>
          <div className="flex overflow-hidden rounded-lg border border-white/10">
            <button type="button" onClick={() => setViewMode('cards')} className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold ${viewMode === 'cards' ? 'bg-emerald-500 text-white' : 'bg-white/5 text-slate-300'}`}><List size={13} />Cards</button>
            <button type="button" onClick={() => setViewMode('grid')} className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold ${viewMode === 'grid' ? 'bg-emerald-500 text-white' : 'bg-white/5 text-slate-300'}`}><Table size={13} />Grid</button>
          </div>
        </div>
        {note && <p className="mb-2 text-[11px] text-violet-300">✨ {note}</p>}

        {!audit.rows.length ? (
          <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">No NC / CAP rows yet — add one manually, or use the AI Scan-to-Editable CAP Extractor above.</div>
        ) : viewMode === 'grid' ? renderGrid() : <div className="space-y-3">{rowsShown.map((r, i) => renderCard(r, i))}{!rowsShown.length && <p className="p-4 text-center text-xs text-slate-500">No rows match the filter.</p>}</div>}
      </section>
    );
  };

  // ============================================================
  // PRINT / PDF / EXCEL REPORT (always available)
  // ============================================================
  const renderPrint = () => {
    const ps = computeStats(printAudits);
    return (
      <div id="audit-print-root" style={{ fontFamily: 'Arial, sans-serif', color: '#0f172a' }}>
        <table style={{ width: '100%', marginBottom: 10 }}><tbody><tr>
          <td style={{ width: 150, verticalAlign: 'top' }}><img src={brandLogo} alt="Epyllion" style={{ height: 52 }} /></td>
          <td style={{ verticalAlign: 'top' }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>Audit File & CAP Report</div>
            <div style={{ fontSize: 12 }}>{unitFullName || unit} ({unit})</div>
            <div style={{ fontSize: 11 }}>Reporting year {year} • Generated {new Date().toLocaleDateString('en-GB')} • {printScope === 'selected' && audit ? 'Selected audit' : 'All audit sessions'}</div>
          </td></tr></tbody></table>
        <h3 style={{ fontSize: 13 }}>1. Executive Audit & CAP Summary</h3>
        <PT head={['Audits Conducted', 'Total NCs', 'Open NCs', 'Closed / Verified CAPs', 'Overdue CAPs', 'CAP Closure Rate']}
          rows={[[ps.conducted, ps.total, ps.openNcs, ps.st.closed, ps.st.overdue, ps.rate === null ? '—' : `${ps.rate}%`]]} />
        <h3 style={{ fontSize: 13 }}>2. Audit Register</h3>
        <PT head={['Audit Type', 'Sub-Type', 'Audit Date', 'Lead Auditor / Firm', 'Score / Rating', 'CAP Deadline', 'Status', 'NCs', 'Closed']}
          rows={printAudits.map(a => [catLabel(a.category), a.subType || '—', fmtDate(a.date), a.leadAuditor || '—', a.score || '—', fmtDate(a.capDeadline), a.status, a.rows.length, a.rows.filter(r => r.status === 'Closed').length])} />
        {printAudits.map((a, ai) => (
          <div key={a.id} style={{ marginTop: 10 }}>
            <h3 style={{ fontSize: 13 }}>{3 + ai}. {catLabel(a.category)} — {a.subType || '—'} ({fmtDate(a.date)}) • {MODES.find(m => m.id === a.mode)?.short} CAP</h3>
            <PT small head={['S/L', 'NC No.', 'Dept', 'NC / Finding', a.mode === 'pdca' ? 'Plan' : 'Root Cause Analysis', 'Corrective & Preventive Action', 'Responsible (Name / Designation / Contact)', 'Target', 'Status', 'Evidence', ...doc.customCols.map(c => c.label)]}
              rows={a.rows.map((r, i) => [i + 1, r.ncNo, r.department, r.finding, rootPrint(r, a.mode), capPrint(r, a.mode), [r.responsible, r.designation, r.contact].filter(Boolean).join('\n') || '—', fmtDate(r.target), rowState(r) === 'overdue' ? `${r.status} (OVERDUE)` : r.status, r.evidence?.name || '—', ...doc.customCols.map(c => r.custom[c.id] || '')])} />
          </div>
        ))}
        <table style={{ width: '100%', marginTop: 36 }}><tbody><tr>
          {sigPeople.map(([label, person]) => (
            <td key={label} style={{ width: '33%', textAlign: 'center', paddingTop: 12 }}>
              {person?.signatureUrl && <img src={person.signatureUrl} alt="" style={{ display: 'block', maxHeight: 40, maxWidth: 130, objectFit: 'contain', margin: '0 auto 4px' }} />}
              <div style={{ borderTop: '1px solid #0f172a', margin: '0 18px', paddingTop: 4, fontSize: 11 }}>{label}<br />{person?.name || ''}<br /><span style={{ fontSize: 9, color: '#64748b' }}>{person?.designation || ''} / Date</span></div>
            </td>
          ))}
        </tr></tbody></table>
      </div>
    );
  };

  // ============================================================
  // RENDER
  // ============================================================
  const pill = loading ? { t: 'Loading…', c: 'text-slate-300 border-white/15 bg-white/5' }
    : save.s === 'saving' ? { t: 'Saving…', c: 'text-cyan-200 border-cyan-400/30 bg-cyan-500/10' }
      : save.s === 'error' ? { t: save.msg, c: 'text-rose-200 border-rose-400/40 bg-rose-500/10' }
        : dirty ? { t: 'Unsaved changes — auto-save pending', c: 'text-amber-200 border-amber-400/30 bg-amber-500/10' }
          : { t: save.s === 'saved' ? `Saved ${save.at}${save.msg ? ` • ${save.msg}` : ''}` : 'All changes saved', c: 'text-emerald-200 border-emerald-400/30 bg-emerald-500/10' };

  return (
    <>
      <style>{`#audit-print-root{display:none}
@media print{body *{visibility:hidden!important}#audit-print-root,#audit-print-root *{visibility:visible!important}
#audit-print-root{display:block!important;position:absolute;left:0;top:0;width:100%;padding:6px}@page{size:A4 landscape;margin:10mm}}`}</style>

      <div className="print:hidden space-y-5 rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-4 text-slate-100 md:p-6">
        {/* HEADER */}
        <header className={`${glass} flex flex-col gap-3 p-5 lg:flex-row lg:items-center lg:justify-between`}>
          <div>
            <div className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-emerald-300"><Sparkles size={13} />Documents • Audit File • AI CAP Engine</div>
            <h2 className="bg-gradient-to-r from-white via-emerald-200 to-cyan-200 bg-clip-text text-2xl font-extrabold text-transparent">Audit File & AI CAP Command Center</h2>
            <p className="mt-1 text-xs text-slate-400">{unitFullName || unit} ({unit}) • {year}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${editable ? 'border-amber-400/30 bg-amber-500/10 text-amber-200' : 'border-white/15 bg-white/5 text-slate-300'}`}>{editable ? <><Pencil size={11} />Editing • Auto-save ON</> : <><Lock size={11} />View Mode — click Edit (top bar) to modify</>}</span>
            <span className={`inline-flex max-w-xs items-center gap-1.5 truncate rounded-full border px-3 py-1 text-[11px] font-semibold ${pill.c}`} role={save.s === 'error' ? 'alert' : undefined}>{pill.t}</span>
            <button type="button" onClick={() => { setLoading(true); void (async () => { try { const d = restGet ? await restGet(`audit_files/${docId}`) : null; if (d && !dirtyRef.current) setDoc(normalizeDoc(d, unit, year)); } finally { setLoading(false); } })(); }} className={btnGhost}><RefreshCw size={12} />Refresh</button>
            <select value={printScope} onChange={e => setPrintScope(e.target.value as 'selected' | 'all')} className={`${inp} !w-auto !py-1.5 !text-xs`}><option value="all">Export: all audits</option><option value="selected" disabled={!audit}>Export: selected audit</option></select>
            {profiles.length > 0 && <select value={profileId || (sign?.id ?? '')} onChange={e => setProfileId(e.target.value)} className={`${inp} !w-auto !py-1.5 !text-xs`} title="Print signatories">{profiles.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
            <button type="button" onClick={doPrint} className={btnEmerald}><Printer size={13} />Print / PDF</button>
            <button type="button" onClick={doExcel} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-600"><FileSpreadsheet size={13} />Excel</button>
          </div>
        </header>

        {renderDashboard()}
        {renderSelector()}
        {renderSession()}
        {renderEditor()}
        {!audit && visible.length > 0 && <p className="flex items-center justify-center gap-2 text-center text-xs text-slate-500"><FileText size={13} />Select an audit session above to open its uploads, AI converter and CAP editor.</p>}
      </div>

      {renderPrint()}

      {viewer && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm print:hidden" onClick={closeViewer}>
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
              <span className="truncate text-sm font-bold text-white">{viewer.name}</span>
              <div className="flex items-center gap-2">
                <a href={viewer.url} download={viewer.name} className={btnEmerald}><Download size={13} />Download</a>
                <button type="button" onClick={closeViewer} className={btnGhost}><X size={13} />Close</button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-slate-950">
              {/pdf|text\//i.test(viewer.mime) ? <iframe title={viewer.name} src={viewer.url} className="h-full w-full bg-white" />
                : /^image\//i.test(viewer.mime) ? <img src={viewer.url} alt={viewer.name} className="mx-auto max-h-full max-w-full object-contain" />
                  : <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-slate-300"><FileSpreadsheet size={28} /><p>Preview is not available for this file type. Use Download to open it.</p></div>}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default AuditFileManager;