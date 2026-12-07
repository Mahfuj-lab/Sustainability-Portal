/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================
// HR TOTAL MANPOWER COMMAND CENTER
// ESG Data Management -> Human Resource -> Summary
// Firestore: hr_manpower/{unit}_{yyyy-mm-dd}        (daily entry document)
//            hr_manpower/{unit}_summary_{yyyy}      (compact daily summaries for period analytics)
//            hr_manpower/{unit}_latest              (latest morning summary for the Dashboard)
// localStorage mirrors: hr_manpower/{unit}_{date}, hr_manpower_summary_{unit}_{yyyy}, hr_manpower_latest_{unit}
// HRMS XLS/XLSX/CSV/PDF files are parsed in browser memory only — the file itself is never stored or uploaded.
// ============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { CORPORATE_CSS, corporateHeader, signatureFooter } from './printKit';
import {
  Activity, AlertTriangle, ArrowDownToLine, Briefcase, CalendarDays, CheckCircle2, Cog, FileSpreadsheet,
  HeartPulse, Layers, Lock, Plus, Printer, RefreshCw, Save, Sparkles, Target, Trash2, Unlock, Upload, UserCheck, UserX, Users,
} from 'lucide-react';
import { employeeMirrorKey, syncEmployeeMirror } from './TotalManpowerDatabase';

// ---------- Types ----------
type SectionId = 'SEWING' | 'CUTTING' | 'FINISHING' | 'QUALITY' | 'HR_OTHERS';
type GroupId = 'sewing' | 'cutting' | 'finishing' | 'quality' | 'hr' | 'others';
type Metric = 'budget' | 'onRoll' | 'toBePresent' | 'present' | 'absent' | 'leave' | 'sickLeave';
type SummaryCell = Partial<Record<Metric, number | null>>;
type Cat = 'operator' | 'asstOperator' | 'ironman' | 'inputman';
type LineMetric = 'budget' | 'onRoll' | 'present' | 'gatePass';
type LineCell = Partial<Record<LineMetric, number | null>>;
type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';
type EntryView = 'summary' | 'lines';
type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

interface LineRow { id: string; floor: string; name: string; cats: Partial<Record<Cat, LineCell>>; machines?: number | null; }
interface DayDoc {
  unit: string; date: string; summary: Record<string, SummaryCell>; lines: LineRow[];
  machineTotal?: number;
  updatedAt?: string; updatedBy?: string; source?: string; carriedFrom?: string;
}
interface Calc {
  budget: number; onRoll: number; toBePresent: number; present: number; absent: number; leave: number; sick: number;
  absentPct: number; leavePct: number; laPct: number; totalLeavePct: number; presentAfterLeave: number; gap: number;
}
interface DaySummary {
  date: string; updatedAt: string; budget: number; onRoll: number; toBePresent: number; present: number;
  absent: number; leave: number; sick: number; gap: number; machines: number;
  groups: Partial<Record<GroupId, number>>; lines: { name: string; present: number; budget: number }[];
}
interface RowDef { key: string; label: string; section: SectionId; group: GroupId; match?: RegExp; auto?: string[]; }

export interface TotalManpowerManagerProps {
  selectedUnit: string;
  unitFullName?: string;
  /** Official factory address and Epyllion logo URL for the corporate print header. */
  unitAddress?: string;
  epyllionLogoUrl?: string;
  /** Permission to edit (module access + year not locked). Falls back to userRole !== 'viewer'. */
  canEdit?: boolean;
  pageEditing?: boolean;
  userRole?: string;
  userName?: string;
  /** Midnight Pro (Dark) active? Light themes get the light skin. Defaults to dark. */
  isDark?: boolean;
  restGet: (path: string) => Promise<any>;
  /** Cache-bypassing read used by the Sync button; rejects with `status` 429 when Firestore quota is exhausted. */
  restGetFresh?: (path: string) => Promise<any>;
  restSet: (collectionId: string, docId: string, data: any) => Promise<any>;
}

// ---------- Constants ----------
const SECTIONS: { id: SectionId; label: string; color: string }[] = [
  { id: 'SEWING', label: 'SEWING', color: '#10b981' },
  { id: 'CUTTING', label: 'CUTTING', color: '#3b82f6' },
  { id: 'FINISHING', label: 'FINISHING', color: '#a78bfa' },
  { id: 'QUALITY', label: 'QUALITY', color: '#f59e0b' },
  { id: 'HR_OTHERS', label: 'HR & OTHERS', color: '#f472b6' },
];
const GROUPS: { id: GroupId; label: string; color: string }[] = [
  { id: 'sewing', label: 'Sewing', color: '#10b981' },
  { id: 'cutting', label: 'Cutting', color: '#3b82f6' },
  { id: 'finishing', label: 'Finishing', color: '#a78bfa' },
  { id: 'quality', label: 'Quality', color: '#f59e0b' },
  { id: 'hr', label: 'HR', color: '#f472b6' },
  { id: 'others', label: 'IE/MCD/MNT/Others', color: '#22d3ee' },
];
const R = (key: string, label: string, section: SectionId, group: GroupId, match?: RegExp, auto?: string[]): RowDef =>
  ({ key, label, section, group, match, auto });
const ROW_DEFS: RowDef[] = [
  R('sew_operator', 'Operator', 'SEWING', 'sewing', /^(sewing )?(sr |jr )?(machine )?operators?\b/),
  R('sew_asst_operator', 'Asst. Operator', 'SEWING', 'sewing', /\b(asst|assistant|helpers?)\b/),
  R('sew_line_ironman', 'Line Ironman', 'SEWING', 'sewing', /iron|press/),
  R('sew_subtotal', 'Auto Sub-Total (Workstation Wise)', 'SEWING', 'sewing', undefined, ['sew_operator', 'sew_asst_operator', 'sew_line_ironman']),
  R('sew_inputman', 'Inputman', 'SEWING', 'sewing', /input/),
  R('sew_training_line', 'Training Line', 'SEWING', 'sewing', /training|trainee/),
  R('sew_staff', 'Staff', 'SEWING', 'sewing', /staff|supervisor|line chief/),
  R('cut_staff', 'Mgt & Non-Mgt Staff', 'CUTTING', 'cutting', /staff|mgt|management/),
  R('cut_workers', 'Workers', 'CUTTING', 'cutting', /worker|cutter|helper|operator/),
  R('fin_staff', 'Staff', 'FINISHING', 'finishing', /staff/),
  R('fin_workers', 'Workers', 'FINISHING', 'finishing', /^(?!.*(iron|press)).*(worker|helper|packer|folder)/),
  R('fin_ironman', 'Finishing Ironman (Worker)', 'FINISHING', 'finishing', /iron|press/),
  R('fin_subtotal', 'Auto Sub-Total (Finishing Worker)', 'FINISHING', 'finishing', undefined, ['fin_workers', 'fin_ironman']),
  R('q_staff', 'Staff', 'QUALITY', 'quality', /^(?!.*non)(qa |qc |quality )?(staff|mgt|management|officer|executive)/),
  R('q_non_mgt_staff', 'Non-Management Staff', 'QUALITY', 'quality', /non/),
  R('q_sewing_qi', 'Sewing QI', 'QUALITY', 'quality', /sewing/),
  R('q_finishing_qi', 'Finishing QI', 'QUALITY', 'quality', /finishing/),
  R('q_cutting_qi', 'Cutting QI', 'QUALITY', 'quality', /cutting/),
  R('q_mcd_qi', 'MCD QI', 'QUALITY', 'quality', /mcd/),
  R('q_size_set_qi', 'Size Set-QI + Operator', 'QUALITY', 'quality', /size/),
  R('q_subtotal', 'Auto Sub-Total (Quality)', 'QUALITY', 'quality', undefined,
    ['q_sewing_qi', 'q_finishing_qi', 'q_cutting_qi', 'q_mcd_qi', 'q_size_set_qi']),
  R('hr_others', 'HR Others', 'HR_OTHERS', 'hr', /^(hr|human|admin)/),
  R('hr_ie', 'IE', 'HR_OTHERS', 'others', /^ie\b|industrial/),
  R('hr_mcd', 'MCD', 'HR_OTHERS', 'others', /^mcd\b|merchandis/),
  R('hr_op', 'OP', 'HR_OTHERS', 'others', /^op\b|^operation/),
  R('hr_pla', 'PLA', 'HR_OTHERS', 'others', /^pla\b|planning/),
  R('hr_epm', 'EPM', 'HR_OTHERS', 'others', /^epm\b/),
  R('hr_mnt', 'MNT', 'HR_OTHERS', 'others', /^mnt\b|mainten/),
  R('hr_assurance', 'Assurance', 'HR_OTHERS', 'others', /assurance|compliance/),
  R('hr_finance', 'Finance & Accounts', 'HR_OTHERS', 'others', /financ|account/),
  R('hr_itd', 'ITD', 'HR_OTHERS', 'others', /^itd?\b|information/),
  R('hr_lnd', 'L&D', 'HR_OTHERS', 'others', /^l d\b|^l and d\b|^ld\b|learning/),
];
const INPUT_DEFS = ROW_DEFS.filter(d => !d.auto);
// Department sub-totals (auto rows) glow amber, the sub-total-less CUTTING block gets its own teal tint and GRAND TOTAL stays the strongest emerald.
// The matching td colours live in index.css under .mp-native because Midnight Pro's blanket td/th remap would otherwise hide a <tr> tint.
const HL_ROW = {
  amber: 'mp-hl-amber bg-amber-500/20 text-amber-200 font-bold [&>td]:border-y [&>td]:border-amber-400/50',
  teal: 'mp-hl-teal bg-teal-500/18 text-teal-100 font-semibold [&>td]:border-y [&>td]:border-teal-400/40',
  grand: 'mp-hl-grand bg-emerald-500/25 text-white font-extrabold [&>td]:border-t-2 [&>td]:border-emerald-400',
} as const;
const rowHighlight = (d: RowDef): keyof typeof HL_ROW | null => (d.auto ? 'amber' : d.section === 'CUTTING' ? 'teal' : null);
const METRICS: Metric[] = ['budget', 'onRoll', 'toBePresent', 'present', 'absent', 'leave', 'sickLeave'];

type SumColKey = Metric | 'absentPct' | 'leavePct' | 'laPct' | 'totalLeavePct' | 'presentAfterLeave' | 'gap';
// `label` feeds the CSV / print exports; `head` is the shorter on-screen header for the ultra-narrow columns.
const SUMMARY_COLS: { key: SumColKey; label: string; head: string; input: boolean; pct?: boolean }[] = [
  { key: 'budget', label: 'Budget', head: 'Budget', input: true },
  { key: 'onRoll', label: 'On Roll', head: 'On Roll', input: true },
  { key: 'toBePresent', label: 'To Be Present', head: 'To Be Present', input: true },
  { key: 'present', label: 'Present', head: 'Present', input: true },
  { key: 'absent', label: 'Absent', head: 'Absent', input: true },
  { key: 'absentPct', label: 'Absent %', head: 'Absent %', input: false, pct: true },
  { key: 'leave', label: 'Leave', head: 'Leave', input: true },
  { key: 'leavePct', label: 'Leave %', head: 'Leave %', input: false, pct: true },
  { key: 'laPct', label: 'Leave + Absent %', head: 'Leave + Absent %', input: false, pct: true },
  { key: 'sickLeave', label: "Today's Sick Leave", head: 'Sick Leave', input: true },
  { key: 'totalLeavePct', label: 'Total Leave %', head: 'Total Leave %', input: false, pct: true },
  { key: 'presentAfterLeave', label: "Today's Present After Leave", head: 'Present After Leave', input: false },
  { key: 'gap', label: 'Gap', head: 'Gap', input: false },
];

const CATS: { id: Cat; label: string; color: string }[] = [
  { id: 'operator', label: 'Operator', color: '#10b981' },
  { id: 'asstOperator', label: 'Asst. Operator', color: '#22d3ee' },
  { id: 'ironman', label: 'Line Ironman / Pressingman', color: '#a78bfa' },
  { id: 'inputman', label: 'Inputman', color: '#f59e0b' },
];
type LineSubKey = LineMetric | 'total' | 'absent' | 'pctAbs';
const LINE_SUB_COLS: { key: LineSubKey; label: string; head: string; input: boolean }[] = [
  { key: 'budget', label: 'Budget', head: 'Budget', input: true },
  { key: 'onRoll', label: 'On Roll', head: 'On Roll', input: true },
  { key: 'present', label: 'Present As per HRMS', head: 'Present (HRMS)', input: true },
  { key: 'gatePass', label: 'Gate Pass', head: 'Gate Pass', input: true },
  { key: 'total', label: 'Total Present', head: 'Total Present', input: false },
  { key: 'absent', label: 'Total Absent/Leave', head: 'Total Absent / Leave', input: false },
  { key: 'pctAbs', label: 'Absenteeism/Leave %', head: 'Absent / Leave %', input: false },
];
const LINE_COLS: { cat: Cat | null; key: string; input: boolean }[] = [
  ...CATS.flatMap(c => LINE_SUB_COLS.map(s => ({ cat: c.id as Cat | null, key: s.key as string, input: s.input }))),
  { cat: null, key: 'machines', input: true },
];
type LineGroupView = 'g1' | 'g2' | 'all';
// Two-group views are narrow enough to sit on screen without horizontal scrolling; the full matrix keeps the wide table.
const LINE_GROUP_VIEWS: { id: LineGroupView; label: string; cats: Cat[] }[] = [
  { id: 'g1', label: '1. Operator & Asst. Operator', cats: ['operator', 'asstOperator'] },
  { id: 'g2', label: '2. Line Ironman / Pressingman & Inputman', cats: ['ironman', 'inputman'] },
  { id: 'all', label: 'All 4 Groups (Full Matrix)', cats: ['operator', 'asstOperator', 'ironman', 'inputman'] },
];
const CAT_TO_SUMMARY: Record<Cat, string> = {
  operator: 'sew_operator', asstOperator: 'sew_asst_operator', ironman: 'sew_line_ironman', inputman: 'sew_inputman',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- Helpers ----------
const num = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(x) ? x : 0;
};
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const round2 = (v: number) => Math.round(v * 100) / 100;
const fmtN = (v: number, d = 0) => (Number.isFinite(v) ? v : 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pad = (n: number) => String(n).padStart(2, '0');
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => toISO(new Date());
const parseISO = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (iso: string, days: number) => { const d = parseISO(iso); d.setDate(d.getDate() + days); return toISO(d); };
const prettyDate = (iso: string) => { const d = parseISO(iso); return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const uid = () => Math.random().toString(36).slice(2, 10);
const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const lineKey = (name: string) => norm(name).replace(/\b0+(\d)/g, '$1');
const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};
const escapeHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const readJSON = (key: string): any => { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch { return null; } };
const writeJSON = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { console.error(`Could not write "${key}" to this device.`, error); }
};
const dayKey = (u: string, d: string) => `hr_manpower/${u}_${d}`;
const yearKey = (u: string, y: string) => `hr_manpower_summary_${u}_${y}`;
const latestKey = (u: string) => `hr_manpower_latest_${u}`;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------- Calculations ----------
const effTbp = (c: SummaryCell) => (c.toBePresent === null || c.toBePresent === undefined ? num(c.onRoll) : num(c.toBePresent));
const calcCell = (c: SummaryCell = {}): Calc => {
  const budget = num(c.budget), onRoll = num(c.onRoll), toBePresent = effTbp(c), present = num(c.present);
  const absent = num(c.absent), leave = num(c.leave), sick = num(c.sickLeave);
  return {
    budget, onRoll, toBePresent, present, absent, leave, sick,
    absentPct: pct(absent, onRoll), leavePct: pct(leave, onRoll), laPct: pct(absent + leave, onRoll),
    totalLeavePct: pct(absent + leave + sick, onRoll), presentAfterLeave: Math.max(0, present - sick), gap: toBePresent - present,
  };
};
const sumCells = (cells: SummaryCell[]): SummaryCell => {
  const out: SummaryCell = {};
  METRICS.forEach(m => { out[m] = 0; });
  cells.forEach(c => METRICS.forEach(m => { out[m] = num(out[m]) + (m === 'toBePresent' ? effTbp(c || {}) : num((c || {})[m])); }));
  return out;
};
const colValue = (c: Calc, key: SumColKey): number => {
  switch (key) {
    case 'sickLeave': return c.sick;
    default: return (c as any)[key] ?? 0;
  }
};
const computeTable = (summary: Record<string, SummaryCell>) => {
  const rows: Record<string, Calc> = {};
  ROW_DEFS.forEach(d => { rows[d.key] = calcCell(d.auto ? sumCells(d.auto.map(k => summary[k] || {})) : summary[d.key] || {}); });
  const grand = calcCell(sumCells(INPUT_DEFS.map(d => summary[d.key] || {})));
  const groups = {} as Record<GroupId, Calc>;
  GROUPS.forEach(g => { groups[g.id] = calcCell(sumCells(INPUT_DEFS.filter(d => d.group === g.id).map(d => summary[d.key] || {}))); });
  return { rows, grand, groups };
};
const lineCellCalc = (c: LineCell = {}) => {
  const budget = num(c.budget), onRoll = num(c.onRoll), present = num(c.present), gatePass = num(c.gatePass);
  const total = present + gatePass;
  const absent = Math.max(0, onRoll - total);
  return { budget, onRoll, present, gatePass, total, absent, pctAbs: pct(absent, onRoll) };
};
const sumLineCells = (cells: (LineCell | undefined)[]): LineCell => {
  const out: LineCell = { budget: 0, onRoll: 0, present: 0, gatePass: 0 };
  cells.forEach(c => (['budget', 'onRoll', 'present', 'gatePass'] as LineMetric[]).forEach(m => { out[m] = num(out[m]) + num(c?.[m]); }));
  return out;
};
const lineTotal = (l: LineRow) => lineCellCalc(sumLineCells(CATS.map(c => l.cats[c.id])));

const defaultLines = (): LineRow[] => [
  ...Array.from({ length: 8 }, (_, i) => ({ id: uid(), floor: 'Unit 01', name: `Line-${i + 1}`, cats: {} })),
  { id: uid(), floor: 'Unit 02', name: 'Line-9', cats: {} },
  { id: uid(), floor: 'Unit 02', name: 'Line-10', cats: {} },
];
const emptyDoc = (unit: string, date: string): DayDoc => ({ unit, date, summary: {}, lines: defaultLines() });
const normalizeDoc = (raw: any, unit: string, date: string): DayDoc => {
  const summary: Record<string, SummaryCell> = {};
  if (raw?.summary && typeof raw.summary === 'object') {
    Object.entries(raw.summary).forEach(([k, v]) => { if (v && typeof v === 'object') summary[k] = { ...(v as SummaryCell) }; });
  }
  const lines: LineRow[] = Array.isArray(raw?.lines) && raw.lines.length
    ? raw.lines.filter(Boolean).map((l: any, i: number) => ({
      id: String(l.id || uid()), floor: String(l.floor ?? ''), name: String(l.name || `Line-${i + 1}`),
      cats: l.cats && typeof l.cats === 'object' ? { ...l.cats } : {}, machines: l.machines ?? null,
    }))
    : defaultLines();
  return {
    unit, date, summary, lines, updatedAt: raw?.updatedAt || undefined, updatedBy: raw?.updatedBy || undefined,
    source: raw?.source || undefined, carriedFrom: raw?.carriedFrom || undefined,
    machineTotal: raw?.machineTotal == null ? undefined : num(raw.machineTotal),
  };
};
const hasData = (d: DayDoc) =>
  Object.values(d.summary).some(c => Object.values(c || {}).some(v => v !== null && v !== undefined))
  || d.machineTotal !== undefined
  || d.lines.some(l => num(l.machines) > 0 || Object.values(l.cats).some(c => Object.values(c || {}).some(v => v !== null && v !== undefined)));
const carryForward = (prev: DayDoc, unit: string, date: string): DayDoc => {
  const summary: Record<string, SummaryCell> = {};
  Object.entries(prev.summary).forEach(([k, c]) => {
    if (c && (c.budget != null || c.onRoll != null)) summary[k] = { budget: c.budget ?? null, onRoll: c.onRoll ?? null };
  });
  const lines: LineRow[] = prev.lines.map(l => ({
    id: l.id, floor: l.floor, name: l.name, machines: null,
    cats: Object.fromEntries(CATS.map(c => [c.id, { budget: l.cats[c.id]?.budget ?? null, onRoll: l.cats[c.id]?.onRoll ?? null }])) as LineRow['cats'],
  }));
  return { unit, date, summary, lines, carriedFrom: prev.date };
};
const buildDaySummary = (d: DayDoc): DaySummary => {
  const t = computeTable(d.summary);
  const groups: Partial<Record<GroupId, number>> = {};
  GROUPS.forEach(g => { groups[g.id] = t.groups[g.id].present; });
  return {
    date: d.date, updatedAt: d.updatedAt || new Date().toISOString(),
    budget: t.grand.budget, onRoll: t.grand.onRoll, toBePresent: t.grand.toBePresent, present: t.grand.present,
    absent: t.grand.absent, leave: t.grand.leave, sick: t.grand.sick, gap: t.grand.gap,
    machines: d.machineTotal ?? d.lines.reduce((a, l) => a + num(l.machines), 0), groups,
    lines: d.lines.map(l => { const x = lineTotal(l); return { name: l.name, present: x.total, budget: x.budget }; }),
  };
};
const emptySummary = (date: string): DaySummary => ({
  date, updatedAt: '', budget: 0, onRoll: 0, toBePresent: 0, present: 0, absent: 0, leave: 0, sick: 0, gap: 0, machines: 0, groups: {}, lines: [],
});
const avgSummaries = (list: DaySummary[]): DaySummary | null => {
  if (!list.length) return null;
  const k = list.length;
  const out = emptySummary(list[list.length - 1].date);
  (['budget', 'onRoll', 'toBePresent', 'present', 'absent', 'leave', 'sick', 'gap', 'machines'] as const)
    .forEach(f => { out[f] = Math.round(list.reduce((a, s) => a + num(s[f]), 0) / k); });
  GROUPS.forEach(g => { out.groups[g.id] = Math.round(list.reduce((a, s) => a + num(s.groups?.[g.id]), 0) / k); });
  const byLine = new Map<string, { name: string; present: number; budget: number; n: number }>();
  list.forEach(s => (s.lines || []).forEach(l => {
    const key = lineKey(l.name);
    const cur = byLine.get(key) || { name: l.name, present: 0, budget: 0, n: 0 };
    cur.present += num(l.present); cur.budget += num(l.budget); cur.n += 1;
    byLine.set(key, cur);
  }));
  out.lines = [...byLine.values()].map(l => ({ name: l.name, present: Math.round(l.present / l.n), budget: Math.round(l.budget / l.n) }));
  return out;
};
const mergeDays = (a: DaySummary[], b: DaySummary[]): DaySummary[] => {
  const map = new Map<string, DaySummary>();
  [...(a || []), ...(b || [])].forEach(s => {
    if (!s?.date) return;
    const cur = map.get(String(s.date));
    if (!cur || String(s.updatedAt || '') >= String(cur.updatedAt || '')) map.set(String(s.date), s);
  });
  return [...map.values()].sort((x, y) => String(x.date).localeCompare(String(y.date)));
};
const latestPayload = (unit: string, s: DaySummary) => ({
  unit, date: s.date, budget: s.budget, onRoll: s.onRoll, toBePresent: s.toBePresent, present: s.present,
  absent: s.absent, leave: s.leave, sick: s.sick, gap: s.gap, machines: s.machines,
  attendancePct: round2(pct(s.present, s.onRoll)), absentPct: round2(pct(s.absent, s.onRoll)),
  leavePct: round2(pct(s.leave + s.sick, s.onRoll)), updatedAt: new Date().toISOString(),
});
const publishLocalLatest = (unit: string, s: DaySummary) => {
  if (s.onRoll <= 0) return null;
  const prev = readJSON(latestKey(unit));
  if (prev?.date && String(prev.date) > s.date) return null;
  const latest = latestPayload(unit, s);
  writeJSON(latestKey(unit), latest);
  return latest;
};
const pruneLocalDays = (unit: string, keepFrom: string) => {
  try {
    const prefix = `hr_manpower/${unit}_`;
    const remove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const d = k.slice(prefix.length);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < keepFrom) remove.push(k);
    }
    remove.forEach(k => localStorage.removeItem(k));
  } catch (error) {
    console.error('Could not prune old manpower drafts from this device.', error);
  }
};
const findPreviousDoc = async (unit: string, date: string, restGet: (p: string) => Promise<any>): Promise<DayDoc | null> => {
  for (let i = 1; i <= 45; i++) {
    const d = addDays(date, -i);
    const local = readJSON(dayKey(unit, d));
    if (local) { const doc = normalizeDoc(local, unit, d); if (hasData(doc)) return doc; }
  }
  const y = Number(date.slice(0, 4));
  for (const year of [y, y - 1]) {
    try {
      const s = await restGet(`hr_manpower/${unit}_summary_${year}`);
      const prevDates = (Array.isArray(s?.days) ? s.days : []).map((x: any) => String(x?.date || '')).filter((d: string) => d && d < date).sort();
      const last = prevDates.pop();
      if (last) {
        const r = await restGet(`hr_manpower/${unit}_${last}`);
        if (r) { const doc = normalizeDoc(r, unit, last); if (hasData(doc)) return doc; }
      }
    } catch (error) {
      console.error('Could not look up the previous working day for carry-forward.', error);
      return null;
    }
  }
  return null;
};

// ---------- Period buckets ----------
const buildBuckets = (date: string, period: Period): { label: string; dates: string[] }[] => {
  if (period === 'daily' || period === 'weekly') {
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(date, i - 6);
      const dt = parseISO(d);
      return { label: `${DOW[dt.getDay()]} ${pad(dt.getDate())}`, dates: [d] };
    });
  }
  const dt = parseISO(date);
  if (period === 'monthly') {
    return Array.from({ length: dt.getDate() }, (_, i) => ({ label: String(i + 1), dates: [toISO(new Date(dt.getFullYear(), dt.getMonth(), i + 1))] }));
  }
  return MONTHS.map((m, mi) => {
    if (mi > dt.getMonth()) return { label: m, dates: [] };
    const last = mi === dt.getMonth() ? dt.getDate() : new Date(dt.getFullYear(), mi + 1, 0).getDate();
    return { label: m, dates: Array.from({ length: last }, (_, i) => toISO(new Date(dt.getFullYear(), mi, i + 1))) };
  });
};
const periodCaption = (date: string, period: Period) => {
  const dt = parseISO(date);
  if (period === 'daily') return `Single Day • ${prettyDate(date)}`;
  if (period === 'weekly') return `Weekly • ${prettyDate(addDays(date, -6))} – ${prettyDate(date)}`;
  if (period === 'monthly') return `Monthly • ${MONTHS[dt.getMonth()]} ${dt.getFullYear()} (MTD avg.)`;
  return `Yearly • ${dt.getFullYear()} (YTD avg.)`;
};

// ---------- HRMS Excel / CSV extraction (in-memory only) ----------
interface ParsedLine { name: string; floor?: string; cats: Partial<Record<Cat, LineCell>>; machines?: number; }
interface ParseResult { summary: Record<string, SummaryCell>; lines: Map<string, ParsedLine>; machineTotal?: number; }
const isNumeric = (v: unknown) => (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' && /^\s*-?[\d,]+(\.\d+)?\s*$/.test(v));
const metricOf = (cell: unknown): string | null => {
  const raw = String(cell ?? '');
  const s = norm(raw);
  if (!s || /%|percent|ratio|\brate\b/.test(s)) return null;
  if (/leave.*absent|absent.*leave|after leave|total present|total absent|\bgap\b|sub ?total/.test(s)) return null;
  if (/budget|approved|sanction/.test(s)) return 'budget';
  if (/on ?roll|roll strength|enrolled|head ?count/.test(s)) return 'onRoll';
  if (/to be present|expected|scheduled/.test(s)) return 'toBePresent';
  if (/sick/.test(s)) return 'sickLeave';
  if (/gate ?pass/.test(s)) return 'gatePass';
  if (/running|machine/.test(s)) return 'machines';
  if (/present|attend/.test(s)) return 'present';
  if (/absent/.test(s)) return 'absent';
  if (/leave/.test(s)) return 'leave';
  return null;
};
const catOf = (cell: unknown): Cat | null => {
  const s = norm(cell);
  if (!s) return null;
  if (/asst|assistant|helper/.test(s)) return 'asstOperator';
  if (/iron|press/.test(s)) return 'ironman';
  if (/input/.test(s)) return 'inputman';
  if (/operator|\bopr?\b/.test(s)) return 'operator';
  return null;
};
const SECTION_FULL: [SectionId, RegExp][] = [
  ['SEWING', /^sewing( section| dept| department| floor)?$/],
  ['CUTTING', /^cutting( section| dept| department)?$/],
  ['FINISHING', /^finishing( section| dept| department)?$/],
  ['QUALITY', /^(quality|qa|qc)( section| dept| department| assurance| control)?$/],
  ['HR_OTHERS', /^(hr( and)? others?|others?|support|admin(istration)?|hr)( section| dept| department)?$/],
];
const SECTION_PREFIX: [SectionId, RegExp][] = [
  ['SEWING', /^sewing\b/], ['CUTTING', /^cutting\b/], ['FINISHING', /^finishing\b/], ['QUALITY', /^(quality|qa|qc)\b/], ['HR_OTHERS', /^hr( and)? others\b/],
];
const sectionOf = (s: string): SectionId | null => SECTION_FULL.find(([, rx]) => rx.test(s))?.[0] || null;
const LINE_METRICS: LineMetric[] = ['budget', 'onRoll', 'present', 'gatePass'];
const CAT_ORDER: Cat[] = ['operator', 'asstOperator', 'ironman', 'inputman'];
type GroupCols = Partial<Record<Cat, Partial<Record<LineMetric, number>>>>;
// Standard Sewing Line-Wise template: Col B (1), Col K (10), Col V (21), Col AE (30) — Operator, Asst. Operator, Line Ironman / Pressingman, Inputman.
const DEFAULT_BUDGET_COLS = [1, 10, 21, 30];
/** Every BUDGET column of the Line header row, left to right. */
const budgetAnchors = (header: unknown[]): number[] => header.map((v, c) => (metricOf(v) === 'budget' ? c : -1)).filter(c => c >= 0);
/**
 * Each workstation group starts at its BUDGET column and runs over four fixed columns:
 * budget = b, onRoll (ON ROLL) = b + 1, present (Present As per HRMS) = b + 2, gatePass (Gate Pass) = b + 3.
 * The first four BUDGET columns on the Line header row map to Operator, Asst. Operator, Line Ironman and Inputman in that order.
 * When the header does not carry four BUDGET columns the standard template columns are used.
 */
const workstationGroups = (header: unknown[]): GroupCols => {
  const anchors = budgetAnchors(header);
  const starts = anchors.length >= CAT_ORDER.length ? anchors.slice(0, CAT_ORDER.length) : DEFAULT_BUDGET_COLS;
  const out: GroupCols = {};
  CAT_ORDER.forEach((cat, i) => {
    const b = starts[i];
    out[cat] = { budget: b, onRoll: b + 1, present: b + 2, gatePass: b + 3 };
  });
  return out;
};
const matchDesignation = (section: SectionId | null, label: string): RowDef | null => {
  const s = norm(label);
  if (!s || /total|grand/.test(s)) return null;
  if ((section === 'HR_OTHERS' && s === 'others') || /^(hr|human resources?) others$/.test(s)) return ROW_DEFS.find(d => d.key === 'hr_others') || null;
  const tryIn = (sec: SectionId, text: string) => INPUT_DEFS.find(d => d.section === sec && d.match?.test(text)) || null;
  if (section) { const hit = tryIn(section, s); if (hit) return hit; }
  for (const [sec, rx] of SECTION_PREFIX) {
    const m = s.match(rx);
    if (m) { const rest = s.slice(m[0].length).trim(); const hit = tryIn(sec, rest || s); if (hit) return hit; }
  }
  if (!section) { const all = INPUT_DEFS.filter(d => d.match?.test(s)); if (all.length === 1) return all[0]; }
  return null;
};
const parseSheetRows = (rows: unknown[][], result: ParseResult) => {
  let r = 0;
  while (r < rows.length) {
    const header = (rows[r] || []) as unknown[];
    const metrics = header.map(metricOf);
    if (metrics.filter(Boolean).length < 2) { r += 1; continue; }
    const above = (rows[r - 1] || []) as unknown[];
    const groups = workstationGroups(header);
    const hasWorkstationGroups = budgetAnchors(header).length >= CAT_ORDER.length || rows.slice(Math.max(0, r - 4), r + 1)
      .some(row => row.filter(value => catOf(value)).length >= 2);
    // TOTAL RUNNING MACHINE can sit above the Line header as well as below it.
    for (let k = 0; k < r; k += 1) {
      const prior = (rows[k] || []) as unknown[];
      const at = prior.findIndex(value => /total running machine/i.test(String(value ?? '')));
      const total = at >= 0 ? prior.slice(at + 1).find(value => isNumeric(value) && num(value) >= 0) : undefined;
      if (total !== undefined) result.machineTotal = Math.round(num(total));
    }
    const cats: (Cat | null)[] = [];
    let carry: Cat | null = null;
    for (let c = 0; c < Math.max(header.length, above.length); c++) {
      const cc = catOf(above[c]);
      if (cc) carry = cc; else if (norm(above[c])) carry = null;
      cats[c] = carry;
    }
    const wide = metrics.some((m, c) => m && m !== 'machines' && cats[c]);
    let section: SectionId | null = null;
    let floor = '';
    let i = r + 1;
    for (; i < rows.length; i++) {
      const row = (rows[i] || []) as unknown[];
      const machineLabelColumn = row.findIndex(value => /total running machine/i.test(String(value ?? '')));
      const runningMachineTotal = machineLabelColumn >= 0
        ? row.slice(machineLabelColumn + 1).find(value => isNumeric(value) && num(value) >= 0)
        : undefined;
      if (runningMachineTotal !== undefined) result.machineTotal = Math.round(num(runningMachineTotal));
      const hasNums = metrics.some((m, c) => m && isNumeric(row[c])) || runningMachineTotal !== undefined;
      if (!hasNums && row.map(metricOf).filter(Boolean).length >= 2) break;
      const texts = row.slice(0, 4).map((v, c) => ({ c, s: String(v ?? '').trim() })).filter(t => t.s && !isNumeric(t.s) && !metrics[t.c]);
      if (!texts.length) continue;
      const joined = norm(texts.map(t => t.s).join(' '));
      const lineMatch = joined.match(/\b(?:line|ln)\s*0*(\d{1,3})\b/);
      const floorMatch = joined.match(/\b(unit|floor)\s*0*(\d{1,2})\b/);
      if (floorMatch && !lineMatch) floor = `${floorMatch[1] === 'unit' ? 'Unit' : 'Floor'} ${pad(Number(floorMatch[2]))}`;
      if (!hasNums) { const sec = sectionOf(joined); if (sec) section = sec; continue; }
      if (lineMatch && (wide || hasWorkstationGroups || !matchDesignation(section, joined))) {
        const name = `Line-${Number(lineMatch[1])}`;
        const rowFloor = floorMatch ? `${floorMatch[1] === 'unit' ? 'Unit' : 'Floor'} ${pad(Number(floorMatch[2]))}` : floor;
        const entry = result.lines.get(lineKey(name)) || { name, cats: {} };
        if (rowFloor) entry.floor = rowFloor;
        const fallbackCat = catOf(joined.replace(/\b(?:line|ln)\s*\d+\b/, '')) || 'operator';
        const metricColumnCount = metrics.filter(m => m && m !== 'machines').length;
        if (runningMachineTotal !== undefined && entry.machines === undefined) entry.machines = Math.round(num(runningMachineTotal));
        if (hasWorkstationGroups) {
          (Object.entries(groups) as [Cat, Partial<Record<LineMetric, number>>][]).forEach(([cat, cols]) => {
            const cell = { ...(entry.cats[cat] || {}) };
            (Object.entries(cols) as [LineMetric, number][]).forEach(([metric, col]) => {
              const value = row[col];
              if (isNumeric(value)) cell[metric] = Math.round(num(value));
            });
            if (Object.keys(cell).length) entry.cats[cat] = cell;
          });
        }
        metrics.forEach((m, c) => {
          if (!m || !isNumeric(row[c])) return;
          if (wide || hasWorkstationGroups) return;
          const v = Math.round(num(row[c]));
          if (m === 'machines') { entry.machines = v; return; }
          if (!['budget', 'onRoll', 'present', 'gatePass'].includes(m)) return;
          const cat = cats[c] || catOf(header[c]) || (metricColumnCount === 1 ? fallbackCat : null);
          if (!cat) return;
          entry.cats[cat] = { ...(entry.cats[cat] || {}), [m]: v };
        });
        result.lines.set(lineKey(name), entry);
        continue;
      }
      if (wide) continue;
      let label = joined;
      if (texts.length > 1) {
        const sec = sectionOf(norm(texts[0].s));
        if (sec) { section = sec; label = norm(texts.slice(1).map(t => t.s).join(' ')); }
      }
      const def = matchDesignation(section, label);
      if (!def) continue;
      const cell: SummaryCell = { ...(result.summary[def.key] || {}) };
      metrics.forEach((m, c) => {
        if (!m || !isNumeric(row[c])) return;
        if ((METRICS as string[]).includes(m)) (cell as any)[m] = Math.round(num(row[c]));
      });
      result.summary[def.key] = cell;
    }
    r = i;
  }
};
const linesCovered = (result: ParseResult): number =>
  CATS.filter(c => [...result.lines.values()].some(l => Object.keys(l.cats[c.id] || {}).length > 0)).length;
/**
 * "AI Smart Parse": when the column mapper cannot fill all four workstation groups (shifted columns / rows, unusual labels), the sheet is sent to
 * /api/gemini-chat as [columnIndex, text] pairs (manpower numbers and line names only — no employee data) and the AI returns every line with its
 * Operator / Asst. Operator / Line Ironman / Inputman [budget, onRoll, present, gatePass] numbers.
 */
const aiParseLineSheets = async (sheets: unknown[][][]): Promise<Map<string, ParsedLine>> => {
  const lineCount = (rows: unknown[][]) => rows.filter(r => (r || []).slice(0, 5).some(v => /\b(line|ln)\s*-?\s*0*\d+\b/i.test(String(v ?? '')))).length;
  const rows = [...sheets].sort((a, b) => lineCount(b) - lineCount(a))[0] || [];
  if (!rows.length) throw new Error('The file has no rows to read.');
  const text = rows.slice(0, 140).map((r, i) => {
    const pairs = ((r || []) as unknown[]).map((v, c) => [c, String(v ?? '').trim().slice(0, 30)] as [number, string]).filter(([, s]) => s !== '').slice(0, 70);
    return pairs.length ? `${i}: ${JSON.stringify(pairs)}` : '';
  }).filter(Boolean).join('\n');
  const prompt = [
    'Read a garment-factory SEWING LINE-WISE manpower sheet. Each row is given as "rowIndex: [[columnIndex, cellText], ...]" (empty cells are omitted, so columns may be shifted or merged).',
    'Four horizontal groups appear left to right: OPERATOR, Asst OP (assistant operator / helper), LINE IRONMAN / PRESSINGMAN, INPUTMAN. Each group has the columns Budget, On Roll, Present (as per HRMS) and Gate Pass; ignore Total Present, Absent, Leave and % columns.',
    'Find the header rows, work out which columns belong to which group, and read one record per sewing line (Line-1, Line-2 …). Skip floor / unit sub-total, total and grand-total rows.',
    'Reply with ONLY this JSON, no prose: {"lines":[{"line":"Line-1","floor":"Unit 01","machines":null,"operator":[budget,onRoll,present,gatePass],"asstOperator":[b,o,p,g],"ironman":[b,o,p,g],"inputman":[b,o,p,g]}]}',
    'Use null for blank cells, numbers (not strings) otherwise. "floor" is the unit / floor the line belongs to (or null). "machines" is the total running machines of that line (or null).',
    text,
  ].join('\n');
  const response = await fetch('/api/gemini-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task: 'parse_line_manpower', prompt, systemInstruction: 'You are a precise spreadsheet-extraction assistant. Output valid JSON only.' }),
  });
  const body = await response.json().catch(() => ({})) as { reply?: string; error?: string };
  if (!response.ok) throw new Error(body.error || `AI request failed (${response.status}).`);
  const json = /\{[\s\S]*\}/.exec(String(body.reply || ''));
  if (!json) throw new Error('The AI service returned no data.');
  let parsed: any;
  try { parsed = JSON.parse(json[0]); } catch { throw new Error('The AI answer could not be read.'); }
  const out = new Map<string, ParsedLine>();
  (Array.isArray(parsed?.lines) ? parsed.lines : []).forEach((l: any) => {
    const n = /(\d{1,3})/.exec(String(l?.line ?? ''));
    if (!n) return;
    const name = `Line-${Number(n[1])}`;
    const entry: ParsedLine = { name, cats: {} };
    const floor = /(unit|floor)\s*0*(\d{1,2})/i.exec(String(l?.floor ?? ''));
    if (floor) entry.floor = `${/unit/i.test(floor[1]) ? 'Unit' : 'Floor'} ${pad(Number(floor[2]))}`;
    if (l?.machines !== null && l?.machines !== undefined && isNumeric(l.machines)) entry.machines = Math.round(num(l.machines));
    CATS.forEach(c => {
      const arr = l?.[c.id];
      if (!Array.isArray(arr)) return;
      const cell: LineCell = {};
      LINE_METRICS.forEach((m, i) => { if (arr[i] !== null && arr[i] !== undefined && isNumeric(arr[i])) cell[m] = Math.round(num(arr[i])); });
      if (Object.keys(cell).length) entry.cats[c.id] = cell;
    });
    if (Object.keys(entry.cats).length) out.set(lineKey(name), entry);
  });
  if (!out.size) throw new Error('The AI service found no sewing lines in this sheet.');
  return out;
};
const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell); cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
};
const parsePdfGrid = async (file: File): Promise<unknown[][]> => {
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const document = await loadingTask.promise;
  const rows: unknown[][] = [];
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines: { y: number; items: { x: number; width: number; text: string }[] }[] = [];
      content.items.forEach((item: any) => {
        if (typeof item.str !== 'string' || !item.str.trim() || !Array.isArray(item.transform)) return;
        const x = Number(item.transform[4]) || 0;
        const y = Number(item.transform[5]) || 0;
        let line = lines.find(candidate => Math.abs(candidate.y - y) < 2.5);
        if (!line) { line = { y, items: [] }; lines.push(line); }
        line.items.push({ x, width: Number(item.width) || 0, text: item.str.trim() });
      });
      lines.sort((a, b) => b.y - a.y).forEach(line => {
        const cells: string[] = [];
        let previous: { x: number; width: number; text: string } | undefined;
        line.items.sort((a, b) => a.x - b.x).forEach(item => {
          const last = previous;
          if (!last || item.x - (last.x + last.width) > 18) cells.push(item.text);
          else cells[cells.length - 1] = `${cells[cells.length - 1]} ${item.text}`;
          previous = item;
        });
        if (cells.some(cell => cell.trim())) rows.push(cells);
      });
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }
  return rows;
};
const parseClipboardGrid = (text: string) => text.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map(row => row.split('\t'));
const parseCell = (raw: string): number | null | undefined => {
  const s = raw.trim().replace(/,/g, '');
  if (s === '' || s === '-') return null;
  const v = Number(s.replace(/%$/, ''));
  return Number.isFinite(v) ? v : undefined;
};

// ---------- Dashboard integration (Hero Ticker + 6-card KPI "Human Resource" group) ----------
export const HR_KPI_OPTIONS: Array<{
  id: string; label: string; unit: string; icon: any; color: string; decimals: number;
  group: 'Human Resource'; standard: string; better: 'up' | 'down' | 'flat'; ring?: boolean;
}> = [
  { id: 'hr_present_manpower', label: "Today's Present Manpower", unit: 'persons', icon: UserCheck, color: '#10b981', decimals: 0, group: 'Human Resource', standard: 'GRI 2-7 • HRMS', better: 'up' },
  { id: 'hr_attendance_rate', label: 'Attendance Rate', unit: '%', icon: Activity, color: '#06b6d4', decimals: 2, group: 'Human Resource', standard: 'GRI 401 • HRMS', better: 'up' },
  { id: 'hr_absent_leave_pct', label: 'Absenteeism & Leave', unit: '%', icon: UserX, color: '#f43f5e', decimals: 2, group: 'Human Resource', standard: 'GRI 403 • HRMS', better: 'down' },
  // Rich team-leader cards (rendered by the Dashboard as HrRichKpiCard, see HR_RICH_KPI_IDS)
  { id: 'hr_live_pulse', label: "HR: Today's Live Attendance & Budget Pulse", unit: 'persons', icon: Activity, color: '#10b981', decimals: 0, group: 'Human Resource', standard: 'Summary • HRMS', better: 'up' },
  { id: 'hr_hris_breakdown', label: 'HR: Total Manpower & Staff/Worker Breakdown', unit: 'persons', icon: Users, color: '#6366f1', decimals: 0, group: 'Human Resource', standard: 'Total Manpower • HRIS', better: 'flat' },
  { id: 'hr_sewing_live', label: 'HR: Sewing Line & Running Machines', unit: 'machines', icon: Cog, color: '#14b8a6', decimals: 0, group: 'Human Resource', standard: 'Sewing • Summary', better: 'up' },
  { id: 'hr_maternity_turnover', label: 'HR: Maternity & Separation Turnover', unit: 'persons', icon: HeartPulse, color: '#ec4899', decimals: 0, group: 'Human Resource', standard: 'Total Manpower • HRIS', better: 'down' },
];
/** Presets that render as the multi-metric HR card instead of a single-value KPI card. */
export const HR_RICH_KPI_IDS = new Set(['hr_live_pulse', 'hr_hris_breakdown', 'hr_sewing_live', 'hr_maternity_turnover']);

/** Live HR snapshot for the rich Dashboard cards: today's Summary (device copy of hr_manpower/{unit}_{date}) and the Total Manpower HRIS mirror. */
export interface HrRichSnapshot {
  date: string;
  /** entry = today's attendance saved for every unit, partial = only some units, headcount = nothing entered yet (On Roll from Total Manpower). */
  attendance: 'entry' | 'partial' | 'headcount';
  pulse: { onRoll: number; budget: number; present: number | null; absentLeave: number | null; attendBase: number };
  hris: { records: number; active: number; male: number; female: number; ms: number; nms: number; workers: number };
  sewing: { machines: number; onRoll: number; budget: number; present: number | null; attendBase: number };
  turnover: { maternity: number; separated: number; last12: number; ratePct: number };
}

const HR_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Newest saved day (on or before today) of a unit that passes `usable`, read from the device copy of the Summary. */
const latestDayDoc = (unit: string, today: string, usable: (doc: DayDoc) => boolean): DayDoc | null => {
  const prefix = `hr_manpower/${unit}_`;
  const dates: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i) || '';
    const d = k.startsWith(prefix) ? k.slice(prefix.length) : '';
    if (HR_DAY_RE.test(d) && d <= today) dates.push(d);
  }
  for (const d of dates.sort().reverse()) {
    const doc = normalizeDoc(readJSON(dayKey(unit, d)), unit, d);
    if (usable(doc)) return doc;
  }
  return null;
};
const machinesOf = (doc: DayDoc): number => doc.machineTotal ?? doc.lines.reduce((a, l) => a + num(l.machines), 0);
/** Rich Dashboard snapshot. Today's attendance is used when entered; otherwise On Roll falls back to the active Total Manpower headcount. */
const richSnapshot = (units: string[], today: string): HrRichSnapshot => {
  const snap: HrRichSnapshot = {
    date: today, attendance: 'headcount',
    pulse: { onRoll: 0, budget: 0, present: null, absentLeave: null, attendBase: 0 },
    hris: { records: 0, active: 0, male: 0, female: 0, ms: 0, nms: 0, workers: 0 },
    sewing: { machines: 0, onRoll: 0, budget: 0, present: null, attendBase: 0 },
    turnover: { maternity: 0, separated: 0, last12: 0, ratePct: 0 },
  };
  const yearAgo = addDays(today, -365);
  let attended = 0, sewAttended = 0, present = 0, absentLeave = 0, sewPresent = 0;
  units.forEach(u => {
    const records: any[] = readJSON(employeeMirrorKey(u))?.employees ?? [];
    const active = records.filter(e => e.status === 'Active');
    const separated = records.filter(e => e.status === 'Separated');
    snap.hris.records += records.length;
    snap.hris.active += active.length;
    snap.hris.male += active.filter(e => e.gender === 'Male').length;
    snap.hris.female += active.filter(e => e.gender === 'Female').length;
    snap.hris.ms += active.filter(e => e.category === 'Management Staff').length;
    snap.hris.nms += active.filter(e => e.category === 'Non-Management Staff').length;
    snap.hris.workers += active.filter(e => e.category === 'Worker').length;
    snap.turnover.maternity += records.filter(e => e.status === 'Maternity Leave').length;
    snap.turnover.separated += separated.length;
    snap.turnover.last12 += separated.filter(e => String(e.separationDate || '') >= yearAgo).length;

    const localTable = computeTable(normalizeDoc(readJSON(dayKey(u, today)), u, today).summary);
    const localEntered = localTable.grand.present + localTable.grand.absent + localTable.grand.leave + localTable.grand.sick > 0;
    // Today's attendance may have been saved on another device: the cloud latest copy (hr_manpower_latest_{unit}) then stands in for the pulse.
    const latest = readJSON(latestKey(u));
    const remoteToday = latest?.date === today && num(latest.present) + num(latest.absent) + num(latest.leave) + num(latest.sick) > 0 ? latest : null;
    const todayGrand = localEntered ? localTable.grand : remoteToday ? calcCell({ ...remoteToday, sickLeave: remoteToday.sick }) : null;
    const sewingToday = localEntered ? localTable.groups.sewing : null;
    const sewingHeadcount = active.filter(e => e.department === 'Sewing').length;
    const onRoll = todayGrand && todayGrand.onRoll > 0 ? todayGrand.onRoll : active.length;
    const sewOnRoll = sewingToday && sewingToday.onRoll > 0 ? sewingToday.onRoll : sewingHeadcount;
    const budgetTable = latestDayDoc(u, today, d => computeTable(d.summary).grand.budget > 0);
    const budgets = budgetTable ? computeTable(budgetTable.summary) : null;
    const machineDoc = latestDayDoc(u, today, d => machinesOf(d) > 0);
    snap.pulse.onRoll += onRoll;
    snap.pulse.budget += budgets?.grand.budget ?? 0;
    snap.sewing.onRoll += sewOnRoll;
    snap.sewing.budget += budgets?.groups.sewing.budget ?? 0;
    snap.sewing.machines += machineDoc ? machinesOf(machineDoc) : 0;
    if (todayGrand) {
      attended += 1;
      present += todayGrand.present;
      absentLeave += todayGrand.absent + todayGrand.leave + todayGrand.sick;
      snap.pulse.attendBase += onRoll;
    }
    if (sewingToday) {
      sewAttended += 1;
      sewPresent += sewingToday.present;
      snap.sewing.attendBase += sewOnRoll;
    }
  });
  snap.attendance = attended === 0 ? 'headcount' : attended === units.length ? 'entry' : 'partial';
  if (attended) {
    snap.pulse.present = present;
    snap.pulse.absentLeave = absentLeave;
  }
  if (sewAttended) snap.sewing.present = sewPresent;
  // Same definition as the Total Manpower stats: separations in the last 12 months over on roll (active + maternity) plus those separations.
  snap.turnover.ratePct = pct(snap.turnover.last12, snap.hris.active + snap.turnover.maternity + snap.turnover.last12);
  return snap;
};

/** Live HR manpower for the Dashboard: KPI values, monthly series (current year), Hero Ticker lines and the rich HR card snapshot. */
export const useHrManpowerLive = (units: string[], restGet?: (path: string) => Promise<any>) => {
  const [tick, setTick] = useState(0);
  const key = units.join('|');
  useEffect(() => {
    const bump = () => setTick(t => t + 1);
    window.addEventListener('hr-manpower-updated', bump);
    window.addEventListener('hr-employee-master-updated', bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener('hr-manpower-updated', bump);
      window.removeEventListener('hr-employee-master-updated', bump);
      window.removeEventListener('storage', bump);
    };
  }, []);
  useEffect(() => {
    if (!restGet || !key) return;
    let cancelled = false;
    const year = String(new Date().getFullYear());
    (async () => {
      let changed = false;
      await Promise.all(key.split('|').map(async u => {
        try {
          if (await syncEmployeeMirror(u, restGet)) changed = true;
        } catch (error) { console.error(`Could not load the employee master for ${u}.`, error); }
        try {
          const remote = await restGet(`hr_manpower/${u}_latest`);
          const local = readJSON(latestKey(u));
          if (remote?.date && (!local?.date || String(remote.date) > String(local.date)
            || (remote.date === local.date && String(remote.updatedAt || '') > String(local.updatedAt || '')))) {
            const copy = { ...remote };
            delete copy.id;
            writeJSON(latestKey(u), copy);
            changed = true;
          }
        } catch (error) { console.error(`Could not load the latest HR manpower for ${u}.`, error); }
        try {
          const s = await restGet(`hr_manpower/${u}_summary_${year}`);
          if (Array.isArray(s?.days)) {
            const local = readJSON(yearKey(u, year));
            writeJSON(yearKey(u, year), mergeDays(s.days, Array.isArray(local) ? local : []));
            changed = true;
          }
        } catch (error) { console.error(`Could not load the HR manpower summary for ${u}.`, error); }
      }));
      if (!cancelled && changed) setTick(t => t + 1);
    })();
    return () => { cancelled = true; };
  }, [key, restGet]);
  return useMemo(() => {
    void tick;
    const list = key ? key.split('|') : [];
    const today = todayISO();
    const latest = list.map(u => ({ u, v: readJSON(latestKey(u)) })).filter(x => x.v && num(x.v.onRoll) > 0);
    const kpi: Record<string, number> = {};
    const tickerItems: string[] = [];
    if (latest.length) {
      const present = latest.reduce((a, x) => a + num(x.v.present), 0);
      const onRoll = latest.reduce((a, x) => a + num(x.v.onRoll), 0);
      const absent = latest.reduce((a, x) => a + num(x.v.absent), 0);
      const leave = latest.reduce((a, x) => a + num(x.v.leave) + num(x.v.sick), 0);
      kpi.hr_present_manpower = present;
      kpi.hr_attendance_rate = pct(present, onRoll);
      kpi.hr_absent_leave_pct = pct(absent + leave, onRoll);
      latest.forEach(({ u, v }) => {
        const when = v.date === today ? "Today's Manpower" : `Manpower (${prettyDate(String(v.date))})`;
        tickerItems.push(`${u} ${when}: ${fmtN(num(v.present))} Present / ${fmtN(num(v.onRoll))} On Roll (${pct(num(v.present), num(v.onRoll)).toFixed(1)}% Attendance, ${pct(num(v.absent), num(v.onRoll)).toFixed(2)}% Absent)`);
      });
      if (latest.length > 1) {
        tickerItems.unshift(`Group Manpower: ${fmtN(present)} Present / ${fmtN(onRoll)} On Roll (${pct(present, onRoll).toFixed(1)}% Attendance) across ${latest.length} units`);
      }
    }
    const year = String(new Date().getFullYear());
    const present = Array(12).fill(0), onRoll = Array(12).fill(0), absLeave = Array(12).fill(0);
    list.forEach(u => {
      const days: DaySummary[] = Array.isArray(readJSON(yearKey(u, year))) ? readJSON(yearKey(u, year)) : [];
      for (let m = 0; m < 12; m++) {
        const md = days.filter(s => Number(String(s.date).slice(5, 7)) === m + 1 && num(s.onRoll) > 0);
        if (!md.length) continue;
        present[m] += md.reduce((a, s) => a + num(s.present), 0) / md.length;
        onRoll[m] += md.reduce((a, s) => a + num(s.onRoll), 0) / md.length;
        absLeave[m] += md.reduce((a, s) => a + num(s.absent) + num(s.leave) + num(s.sick), 0) / md.length;
      }
    });
    const series: Record<string, number[]> = {
      hr_present_manpower: present.map(v => Math.round(v)),
      hr_attendance_rate: present.map((v, i) => pct(v, onRoll[i])),
      hr_absent_leave_pct: absLeave.map((v, i) => pct(v, onRoll[i])),
    };
    return { kpi, series, tickerItems, rich: richSnapshot(list, today) };
  }, [tick, key]);
};

// ---------- Visual primitives ----------
const NeonKpi: React.FC<{
  label: string; value: string; sub?: string; icon: React.ElementType; color: string; bar?: number; index: number;
}> = ({ label, value, sub, icon: Icon, color, bar, index }) => (
  <div className="hrm-fade relative overflow-hidden rounded-2xl border border-slate-700/60 bg-[#131c2e] p-4 backdrop-blur-xl transition-transform duration-200 hover:-translate-y-1"
    style={{ animationDelay: `${index * 60}ms`, boxShadow: `0 18px 40px -24px ${color}, inset 0 0 0 1px ${color}22` }}>
    <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-40 blur-3xl" style={{ background: color }} />
    <div className="relative flex items-start justify-between gap-2">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
        style={{ background: `linear-gradient(135deg, ${color}, ${color}88)`, boxShadow: `0 0 18px -4px ${color}` }}>
        <Icon size={15} />
      </span>
    </div>
    <p className="relative mt-2 text-2xl font-extrabold tabular-nums tracking-tight text-white sm:text-[26px]" style={{ textShadow: `0 0 18px ${color}66` }}>{value}</p>
    {sub && <p className="relative mt-0.5 text-[11px] font-semibold text-slate-400">{sub}</p>}
    {bar !== undefined && (
      <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(0, Math.min(100, bar))}%`, background: `linear-gradient(90deg, ${color}, ${color}aa)`, boxShadow: `0 0 10px ${color}` }} />
      </div>
    )}
  </div>
);

const ChartPanel: React.FC<{ title: string; sub: string; icon: React.ElementType; color: string; className?: string; children: React.ReactNode }> = ({ title, sub, icon: Icon, color, className = '', children }) => (
  <div className={`relative overflow-hidden rounded-2xl border border-slate-700/60 bg-[#131c2e] p-4 backdrop-blur-xl sm:p-5 ${className}`}>
    <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full opacity-25 blur-3xl" style={{ background: color }} />
    <div className="relative mb-3 flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}88)`, boxShadow: `0 8px 20px -8px ${color}` }}><Icon size={17} /></span>
      <div><h4 className="text-sm font-extrabold text-white">{title}</h4><p className="text-[11px] text-slate-400">{sub}</p></div>
    </div>
    <div className="relative">{children}</div>
  </div>
);

const NeonDonut: React.FC<{ data: { label: string; value: number; color: string }[]; centerLabel: string }> = ({ data, centerLabel }) => {
  const [hi, setHi] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.value, 0);
  const cx = 110, cy = 110, r = 78, sw = 24, C = 2 * Math.PI * r;
  const active = data.filter(d => d.value > 0).length;
  let acc = 0;
  const act = hi !== null ? data[hi] : null;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <svg viewBox="0 0 220 220" className="h-48 w-48 shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth={sw} />
        {total > 0 && data.map((d, i) => {
          const frac = d.value / total;
          const len = Math.max(0, frac * C - (active > 1 ? 3 : 0));
          const off = acc * C;
          acc += frac;
          if (d.value <= 0) return null;
          return (
            <circle key={d.label} cx={cx} cy={cy} r={r} fill="none" stroke={d.color} strokeWidth={hi === i ? sw + 7 : sw}
              strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} transform={`rotate(-90 ${cx} ${cy})`}
              className="cursor-pointer" onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}
              style={{ transition: 'stroke-width .2s, opacity .2s', opacity: hi === null || hi === i ? 1 : 0.35, filter: `drop-shadow(0 0 ${hi === i ? 10 : 5}px ${d.color})` }} />
          );
        })}
        <text x={cx} y={cy - 12} textAnchor="middle" fontSize={10} fontWeight={700} fill="#94a3b8">{act ? act.label : centerLabel}</text>
        <text x={cx} y={cy + 12} textAnchor="middle" fontSize={22} fontWeight={800} fill="#f8fafc">{act ? fmtN(act.value) : fmtN(total)}</text>
        <text x={cx} y={cy + 30} textAnchor="middle" fontSize={10} fontWeight={600} fill="#94a3b8">{act && total ? `${((act.value / total) * 100).toFixed(1)}%` : 'persons'}</text>
      </svg>
      <div className="w-full flex-1 space-y-1.5">
        {total <= 0 && <p className="text-xs text-slate-400">No section data entered for this selection yet.</p>}
        {data.map((d, i) => (
          <div key={d.label} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}
            className={`rounded-xl border px-3 py-1.5 transition-all ${hi === i ? 'border-slate-500/70 bg-[#1e293b]' : 'border-slate-700/60 bg-[#1e293b]/50'}`}>
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
              <span className="flex items-center gap-2 text-slate-200"><span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color, boxShadow: `0 0 8px ${d.color}` }} />{d.label}</span>
              <span className="tabular-nums text-white">{fmtN(d.value)} <span className="font-medium text-slate-400">• {total ? ((d.value / total) * 100).toFixed(1) : '0.0'}%</span></span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const TrendChart: React.FC<{ labels: string[]; att: (number | null)[]; abs: (number | null)[]; lv: (number | null)[] }> = ({ labels, att, abs, lv }) => {
  const gid = useRef(uid()).current;
  const [hi, setHi] = useState<number | null>(null);
  const W = 680, H = 260, PL = 40, PR = 42, PT = 16, PB = 30;
  const iw = W - PL - PR, ih = H - PT - PB, cnt = labels.length;
  const attVals = att.filter((v): v is number => v !== null);
  const empty = !attVals.length;
  const lo = attVals.length ? Math.max(0, Math.floor((Math.min(...attVals) - 4) / 5) * 5) : 0;
  const rMax = Math.max(2, Math.ceil((Math.max(1, ...abs.map(v => v ?? 0), ...lv.map(v => v ?? 0)) * 1.25) / 2) * 2);
  const x = (i: number) => PL + (cnt > 1 ? (i / (cnt - 1)) * iw : iw / 2);
  const yL = (v: number) => PT + ih - ((v - lo) / Math.max(1, 100 - lo)) * ih;
  const yR = (v: number) => PT + ih - (v / rMax) * ih;
  const segments = (vals: (number | null)[], y: (v: number) => number) => {
    const segs: [number, number][][] = [];
    let cur: [number, number][] = [];
    vals.forEach((v, i) => { if (v === null) { if (cur.length) segs.push(cur); cur = []; } else cur.push([x(i), y(v)]); });
    if (cur.length) segs.push(cur);
    return segs;
  };
  const path = (segs: [number, number][][]) => segs.map(s => s.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')).join(' ');
  const attSegs = segments(att, yL), absSegs = segments(abs, yR), lvSegs = segments(lv, yR);
  const area = attSegs.filter(s => s.length > 1).map(s => `${path([s])} L${s[s.length - 1][0].toFixed(1)},${PT + ih} L${s[0][0].toFixed(1)},${PT + ih} Z`).join(' ');
  const step = Math.max(1, Math.ceil(cnt / 12));
  const series = [
    { name: 'Attendance %', color: '#10b981', segs: attSegs, vals: att },
    { name: 'Absent %', color: '#f43f5e', segs: absSegs, vals: abs },
    { name: 'Leave % (incl. sick)', color: '#f59e0b', segs: lvSegs, vals: lv },
  ];
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-300">
        {series.map(s => <span key={s.name} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}` }} />{s.name}</span>)}
        <span className="ml-auto text-[10px] text-slate-500">Left: attendance • Right: absent / leave</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" onMouseLeave={() => setHi(null)}>
          <defs>
            <linearGradient id={`att-${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity=".45" /><stop offset="100%" stopColor="#10b981" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map(k => {
            const yy = PT + ih - (k / 4) * ih;
            return (
              <g key={k}>
                <line x1={PL} x2={W - PR} y1={yy} y2={yy} stroke="rgba(255,255,255,.07)" strokeDasharray={k ? '3 4' : undefined} />
                <text x={PL - 6} y={yy + 3} textAnchor="end" fontSize={9} fill="#6ee7b7">{Math.round(lo + ((100 - lo) * k) / 4)}%</text>
                <text x={W - PR + 6} y={yy + 3} fontSize={9} fill="#fda4af">{((rMax * k) / 4).toFixed(1)}%</text>
              </g>
            );
          })}
          {labels.map((lb, i) => (i % step === 0 || i === cnt - 1) && (
            <text key={`${lb}-${i}`} x={x(i)} y={H - 10} textAnchor="middle" fontSize={9.5} fill={hi === i ? '#f8fafc' : '#94a3b8'} fontWeight={hi === i ? 800 : 500}>{lb}</text>
          ))}
          {hi !== null && <line x1={x(hi)} x2={x(hi)} y1={PT} y2={PT + ih} stroke="#94a3b8" strokeDasharray="3 3" opacity={0.6} />}
          {area && <path d={area} fill={`url(#att-${gid})`} />}
          {series.map(s => (
            <g key={s.name}>
              <path d={path(s.segs)} fill="none" stroke={s.color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 6px ${s.color}aa)` }} />
              {s.segs.flat().map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={2.6} fill={s.color} />)}
            </g>
          ))}
          <rect x={PL} y={PT} width={iw} height={ih} fill="transparent"
            onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); setHi(Math.max(0, Math.min(cnt - 1, Math.round(((e.clientX - r.left) / r.width) * (cnt - 1))))); }} />
          {empty && <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={12} fill="#94a3b8">No saved attendance for this period yet</text>}
        </svg>
        {hi !== null && !empty && (
          <div className="pointer-events-none absolute top-1 z-10 min-w-[150px] rounded-xl border border-slate-700/60 bg-[#0f172a]/95 px-3 py-2 text-[11px] text-slate-100 shadow-2xl"
            style={{ left: `${Math.min(80, Math.max(16, (x(hi) / W) * 100))}%`, transform: 'translateX(-50%)' }}>
            <p className="mb-1 font-extrabold">{labels[hi]}</p>
            {series.map(s => (
              <p key={s.name} className="flex justify-between gap-3"><span style={{ color: s.color }}>{s.name}</span><b className="tabular-nums">{s.vals[hi] === null ? '—' : `${(s.vals[hi] as number).toFixed(2)}%`}</b></p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const LineBars: React.FC<{ data: { name: string; present: number; budget: number }[] }> = ({ data }) => {
  const gid = useRef(uid()).current;
  const [hi, setHi] = useState<number | null>(null);
  const band = 66, PL = 44, PR = 12, PT = 18, PB = 34, H = 270;
  const W = Math.max(640, PL + PR + data.length * band);
  const ih = H - PT - PB;
  const max = niceMax(Math.max(1, ...data.flatMap(d => [d.present, d.budget])));
  const y = (v: number) => PT + ih - (v / max) * ih;
  const bw = Math.min(22, band * 0.3);
  return (
    <div className="overflow-x-auto">
      <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-300">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-cyan-300/80 bg-cyan-400/20" />Budget</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-400 shadow-[0_0_8px_#34d399]" />Total Present</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: W }} className="block h-auto w-full" onMouseLeave={() => setHi(null)}>
        <defs>
          <linearGradient id={`pb-${gid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6ee7b7" /><stop offset="100%" stopColor="#059669" /></linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map(k => {
          const v = (max * k) / 4;
          return (
            <g key={k}>
              <line x1={PL} x2={W - PR} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.07)" strokeDasharray={k ? '3 4' : undefined} />
              <text className="mp-axis-label" x={PL - 6} y={y(v) + 3} textAnchor="end" fontSize={9} fill="#94a3b8">{Math.round(v)}</text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const cx = PL + i * band + band / 2;
          const short = d.budget > 0 && d.present < d.budget;
          return (
            <g key={`${d.name}-${i}`} onMouseEnter={() => setHi(i)}>
              {hi === i && <rect x={PL + i * band + 3} y={PT} width={band - 6} height={ih} rx={8} fill="rgba(255,255,255,.05)" />}
              <rect x={cx - bw - 2} y={y(d.budget)} width={bw} height={Math.max(0, PT + ih - y(d.budget))} rx={5}
                fill="rgba(34,211,238,.15)" stroke="#22d3ee" strokeWidth={1.2} style={{ filter: 'drop-shadow(0 0 5px rgba(34,211,238,.6))' }} />
              <rect x={cx + 2} y={y(d.present)} width={bw} height={Math.max(0, PT + ih - y(d.present))} rx={5}
                fill={`url(#pb-${gid})`} style={{ filter: 'drop-shadow(0 0 6px rgba(16,185,129,.7))' }} />
              <text className="mp-axis-label" x={cx} y={H - 12} textAnchor="middle" fontSize={10} fontWeight={hi === i ? 800 : 600} fill={hi === i ? '#fff' : '#cbd5e1'}>{d.name}</text>
              {(hi === i || data.length <= 12) && (
                <text x={cx} y={Math.min(y(d.budget), y(d.present)) - 5} textAnchor="middle" fontSize={9} fontWeight={700} fill={short ? '#fda4af' : '#6ee7b7'}>
                  {d.budget > 0 ? `${pct(d.present, d.budget).toFixed(0)}%` : fmtN(d.present)}
                </text>
              )}
            </g>
          );
        })}
        {!data.length && <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={12} fill="#94a3b8">No sewing lines configured</text>}
      </svg>
      {hi !== null && data[hi] && (
        <p className="mt-1 text-[11px] text-slate-300">
          <b className="text-white">{data[hi].name}</b> • Present {fmtN(data[hi].present)} / Budget {fmtN(data[hi].budget)} • Gap {fmtN(data[hi].budget - data[hi].present)}
        </p>
      )}
    </div>
  );
};

const NumInput: React.FC<{
  value: number | null | undefined; editable: boolean; onChange: (v: number | null) => void;
  onPaste?: React.ClipboardEventHandler<HTMLInputElement>; placeholder?: string; label: string;
}> = ({ value, editable, onChange, onPaste, placeholder, label }) => {
  // Locked cells render plain text: Midnight Pro paints every <input> #0F172A, which would punch dark boxes through tinted rows.
  if (!editable) return <span className="block w-full px-0.5 py-1 text-right text-[11.5px] tabular-nums" title={label}>{value ?? ''}</span>;
  return (
    <input type="number" inputMode="numeric" aria-label={label} value={value ?? ''} placeholder={placeholder}
      onChange={e => {
        const raw = e.target.value;
        if (raw === '') onChange(null);
        else { const v = Number(raw); if (Number.isFinite(v)) onChange(v); }
      }}
      onPaste={onPaste}
      onWheel={e => e.currentTarget.blur()}
      className="w-full min-w-[44px] rounded-md border border-emerald-500/30 bg-[#0f172a] px-1 py-1 text-right text-[11.5px] tabular-nums text-slate-100 outline-none transition [appearance:textfield] placeholder:text-slate-600 focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400/40 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
  );
};

// ============================================================
// MAIN COMPONENT
// ============================================================
const TotalManpowerManager: React.FC<TotalManpowerManagerProps> = ({
  selectedUnit, unitFullName, unitAddress, epyllionLogoUrl, canEdit, pageEditing, userRole, userName, isDark = true, restGet, restGetFresh, restSet,
}) => {
  const unit = selectedUnit;
  const allowEdit = canEdit ?? (!!userRole && userRole !== 'viewer');
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const [period, setPeriod] = useState<Period>('daily');
  const [entryView, setEntryView] = useState<EntryView>('summary');
  const [lineGroupView, setLineGroupView] = useState<LineGroupView>('g1');
  const visCatIds = (LINE_GROUP_VIEWS.find(v => v.id === lineGroupView) || LINE_GROUP_VIEWS[0]).cats;
  const visCats = CATS.filter(c => visCatIds.includes(c.id));
  // Columns on screen (paste targets follow what the user sees, never the hidden groups).
  const visCols = LINE_COLS.filter(col => col.cat === null || visCatIds.includes(col.cat));
  const compactLines = lineGroupView !== 'all';
  const [doc, setDoc] = useState<DayDoc>(() => emptyDoc(unit, todayISO()));
  const [loading, setLoading] = useState(true);
  const [localEditing, setLocalEditing] = useState(false);
  const editing = pageEditing === undefined ? localEditing : pageEditing;
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [lastSaved, setLastSaved] = useState('');
  const [manualSaving, setManualSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error' | 'info'; text: string } | null>(null);
  const [yearSummaries, setYearSummaries] = useState<Record<string, DaySummary[]>>({});
  const [reloadTick, setReloadTick] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const aiForceRef = useRef(false);
  const docRef = useRef<DayDoc>(doc);
  const dirtyRef = useRef(false);
  const versionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const editable = allowEdit && editing;

  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  useEffect(() => { if (!allowEdit) setLocalEditing(false); }, [allowEdit]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.tone === 'ok' ? 4000 : 8000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // ---------- Persistence ----------
  const persist = useCallback(async (d: DayDoc, _mode: 'auto' | 'manual'): Promise<boolean> => {
    const startVersion = versionRef.current;
    const stamp = new Date().toISOString();
    const y = d.date.slice(0, 4);
    const payload: DayDoc = { ...d, unit, updatedAt: stamp, updatedBy: userName || userRole || '' };
    writeJSON(dayKey(unit, d.date), payload);
    const daySum = buildDaySummary(payload);
    const localYear = mergeDays(Array.isArray(readJSON(yearKey(unit, y))) ? readJSON(yearKey(unit, y)) : [], [daySum]);
    writeJSON(yearKey(unit, y), localYear);
    setYearSummaries(prev => ({ ...prev, [y]: mergeDays(prev[y] || [], [daySum]) }));
    const latest = publishLocalLatest(unit, daySum);
    window.dispatchEvent(new CustomEvent('hr-manpower-updated', { detail: { unit } }));
    setSaveState('saving');
    try {
      await restSet('hr_manpower', `${unit}_${d.date}`, { ...payload, year: y, moduleId: 'hr_summary', subModule: 'esg_human_resource' });
      let remoteDays: DaySummary[] = [];
      try {
        const remote = await restGet(`hr_manpower/${unit}_summary_${y}`);
        if (Array.isArray(remote?.days)) remoteDays = remote.days;
      } catch (error) { console.error('Could not read the cloud manpower summary before merging.', error); }
      await restSet('hr_manpower', `${unit}_summary_${y}`, { unit, year: y, days: mergeDays(remoteDays, localYear), updatedAt: stamp });
      if (latest) {
        try {
          const remoteLatest = await restGet(`hr_manpower/${unit}_latest`);
          if (!remoteLatest?.date || String(remoteLatest.date) <= latest.date) await restSet('hr_manpower', `${unit}_latest`, latest);
        } catch (error) { console.error('Could not publish the latest manpower summary to the cloud.', error); }
      }
      pruneLocalDays(unit, addDays(todayISO(), -60));
      if (versionRef.current === startVersion) setDirty(false);
      setSaveState('saved');
      setLastSaved(stamp);
      return true;
    } catch (error) {
      setSaveState('error');
      setNotice({ tone: 'error', text: `Cloud save failed (${errMsg(error)}). Your entries are kept on this device and will be re-sent on the next save.` });
      return false;
    }
  }, [unit, restGet, restSet, userName, userRole]);
  const persistRef = useRef(persist);
  useEffect(() => { persistRef.current = persist; }, [persist]);

  // ---------- Load the selected day (with daily carry-forward) ----------
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setDirty(false);
    setSaveState('idle');
    (async () => {
      const local = readJSON(dayKey(unit, selectedDate));
      let remote: any = null;
      try { remote = await restGet(`hr_manpower/${unit}_${selectedDate}`); } catch (error) {
        console.error('Could not load the cloud manpower record.', error);
        if (!cancelled) setNotice({ tone: 'warn', text: 'Cloud copy unavailable — showing the draft saved on this device.' });
      }
      const chosen = local && remote ? (String(local.updatedAt || '') > String(remote.updatedAt || '') ? local : remote) : local || remote;
      let next: DayDoc;
      if (chosen) next = normalizeDoc(chosen, unit, selectedDate);
      else {
        const prev = await findPreviousDoc(unit, selectedDate, restGet);
        next = prev ? carryForward(prev, unit, selectedDate) : emptyDoc(unit, selectedDate);
      }
      if (cancelled) return;
      versionRef.current += 1;
      docRef.current = next;
      setDoc(next);
      setDirty(false);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
      if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
      if (dirtyRef.current) void persistRef.current(docRef.current, 'auto');
    };
  }, [unit, selectedDate, restGet, reloadTick]);

  // ---------- Load period summaries ----------
  const yearsNeeded = useMemo(() => {
    const start = period === 'daily' || period === 'weekly' ? addDays(selectedDate, -6) : selectedDate;
    return [...new Set([selectedDate.slice(0, 4), start.slice(0, 4)])].sort();
  }, [selectedDate, period]);
  const yearsKey = yearsNeeded.join(',');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out: Record<string, DaySummary[]> = {};
      await Promise.all(yearsKey.split(',').map(async y => {
        const local = readJSON(yearKey(unit, y));
        let remote: DaySummary[] = [];
        try { const r = await restGet(`hr_manpower/${unit}_summary_${y}`); if (Array.isArray(r?.days)) remote = r.days; } catch (error) {
          console.error(`Could not load the ${y} manpower summary.`, error);
        }
        const merged = mergeDays(remote, Array.isArray(local) ? local : []);
        writeJSON(yearKey(unit, y), merged);
        out[y] = merged;
      }));
      if (!cancelled) setYearSummaries(prev => ({ ...prev, ...out }));
    })();
    return () => { cancelled = true; };
  }, [unit, yearsKey, restGet, reloadTick]);

  // ---------- Local draft + live broadcast + auto-save ----------
  useEffect(() => {
    if (!dirty) return;
    const stamp = new Date().toISOString();
    writeJSON(dayKey(unit, doc.date), { ...doc, updatedAt: stamp });
    if (publishLocalLatest(unit, buildDaySummary({ ...doc, updatedAt: stamp }))) {
      window.dispatchEvent(new CustomEvent('hr-manpower-updated', { detail: { unit } }));
    }
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { timerRef.current = null; void persistRef.current(docRef.current, 'auto'); }, 3000);
  }, [doc, dirty, unit]);

  // ---------- Portal page bar integration (App "Edit" / "Save Data") ----------
  useEffect(() => {
    const onEditing = (e: Event) => {
      if (allowEdit && pageEditing === undefined) setLocalEditing(Boolean((e as CustomEvent).detail));
    };
    const onSave = (e: Event) => {
      const detail = (e as CustomEvent<{ promises?: Promise<boolean>[] }>).detail;
      if (allowEdit && Array.isArray(detail?.promises)) detail.promises.push(persistRef.current(docRef.current, 'manual'));
    };
    window.addEventListener('portal-page-editing-changed', onEditing);
    window.addEventListener('portal-save-request', onSave);
    return () => {
      window.removeEventListener('portal-page-editing-changed', onEditing);
      window.removeEventListener('portal-save-request', onSave);
    };
  }, [allowEdit, pageEditing]);

  // ---------- Mutations ----------
  const mutate = useCallback((fn: (d: DayDoc) => DayDoc) => {
    if (!editable) return;
    versionRef.current += 1;
    setDoc(prev => { const next = fn(prev); docRef.current = next; return next; });
    setDirty(true);
    setSaveState('pending');
  }, [editable]);
  const setSummaryCell = (key: string, metric: Metric, v: number | null) =>
    mutate(d => ({ ...d, summary: { ...d.summary, [key]: { ...(d.summary[key] || {}), [metric]: v } } }));
  const setLineCell = (id: string, cat: Cat, metric: LineMetric, v: number | null) =>
    mutate(d => ({ ...d, lines: d.lines.map(l => (l.id === id ? { ...l, cats: { ...l.cats, [cat]: { ...(l.cats[cat] || {}), [metric]: v } } } : l)) }));
  const setLineField = (id: string, field: 'floor' | 'name', v: string) =>
    mutate(d => ({ ...d, lines: d.lines.map(l => (l.id === id ? { ...l, [field]: v } : l)) }));
  const setMachines = (id: string, v: number | null) =>
    mutate(d => ({ ...d, machineTotal: undefined, lines: d.lines.map(l => (l.id === id ? { ...l, machines: v } : l)) }));
  const nextLineName = (lines: LineRow[]) => {
    const nums = lines.map(l => Number(lineKey(l.name).match(/(\d+)/)?.[1] || 0));
    return `Line-${Math.max(0, ...nums) + 1}`;
  };
  const addLine = () => mutate(d => {
    const floor = d.lines[d.lines.length - 1]?.floor || 'Unit 01';
    return { ...d, lines: [...d.lines, { id: uid(), floor, name: nextLineName(d.lines), cats: {} }] };
  });
  const addFloor = () => mutate(d => {
    const floors = new Set(d.lines.map(l => l.floor));
    let n = floors.size + 1;
    while (floors.has(`Unit ${pad(n)}`)) n += 1;
    return { ...d, lines: [...d.lines, { id: uid(), floor: `Unit ${pad(n)}`, name: nextLineName(d.lines), cats: {} }] };
  });
  const removeLine = (id: string) => mutate(d => ({ ...d, lines: d.lines.filter(l => l.id !== id) }));
  const pushLinesToSummary = () => mutate(d => {
    const summary = { ...d.summary };
    CATS.forEach(c => {
      const t = lineCellCalc(sumLineCells(d.lines.map(l => l.cats[c.id])));
      const key = CAT_TO_SUMMARY[c.id];
      summary[key] = { ...(summary[key] || {}), budget: t.budget, onRoll: t.onRoll, present: t.total };
    });
    return { ...d, summary };
  });

  const handleSummaryPaste = (rowIdx: number, colIdx: number) => (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text/plain');
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const grid = parseClipboardGrid(text);
    mutate(d => {
      const summary = { ...d.summary };
      grid.forEach((cells, r) => {
        const def = ROW_DEFS[rowIdx + r];
        if (!def || def.auto) return;
        cells.forEach((raw, c) => {
          const col = SUMMARY_COLS[colIdx + c];
          if (!col || !col.input) return;
          const v = parseCell(raw);
          if (v === undefined) return;
          summary[def.key] = { ...(summary[def.key] || {}), [col.key]: v };
        });
      });
      return { ...d, summary };
    });
  };
  const handleLinePaste = (rowIdx: number, colIdx: number) => (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text/plain');
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const grid = parseClipboardGrid(text);
    mutate(d => {
      const lines = d.lines.map(l => ({ ...l, cats: { ...l.cats } }));
      grid.forEach((cells, r) => {
        const line = lines[rowIdx + r];
        if (!line) return;
        cells.forEach((raw, c) => {
          const col = visCols[colIdx + c];
          if (!col || !col.input) return;
          const v = parseCell(raw);
          if (v === undefined) return;
          if (col.key === 'machines') line.machines = v;
          else if (col.cat) line.cats[col.cat] = { ...(line.cats[col.cat] || {}), [col.key]: v };
        });
      });
      return { ...d, lines };
    });
  };

  // ---------- In-memory HRMS extraction ----------
  const onExcelPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !editable) return;
    setImporting(true);
    try {
      if (!/\.(csv|xls|xlsx|pdf)$/i.test(file.name)) {
        setNotice({ tone: 'warn', text: 'Upload an HRMS XLS, XLSX, CSV, or text-based PDF file.' });
        return;
      }
      const result: ParseResult = { summary: {}, lines: new Map() };
      let sheets: unknown[][][];
      if (/\.pdf$/i.test(file.name)) {
        const rows = await parsePdfGrid(file);
        sheets = [rows];
      } else if (/\.csv$/i.test(file.name)) {
        sheets = [parseCsv(await file.text())];
      } else {
        const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
        sheets = workbook.SheetNames.map(sheetName =>
          XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, raw: false, defval: '' }));
      }
      sheets.forEach(sheet => parseSheetRows(sheet, result));
      // AI Smart Parse fallback: the mapper left a workstation group empty (or found nothing at all), or the user asked for it explicitly.
      let aiNote = '';
      const forceAi = aiForceRef.current;
      aiForceRef.current = false;
      const incomplete = forceAi || (result.lines.size > 0 ? linesCovered(result) < CATS.length : !Object.keys(result.summary).length);
      if (incomplete) {
        setNotice({ tone: 'warn', text: forceAi ? 'Running AI Smart Parse…' : 'Some groups were not recognised by the column mapper — running AI Smart Parse…' });
        try {
          const ai = await aiParseLineSheets(sheets);
          ai.forEach((p, key) => {
            const cur = result.lines.get(key);
            if (!cur) { result.lines.set(key, p); return; }
            if (p.floor && !cur.floor) cur.floor = p.floor;
            if (p.machines !== undefined && cur.machines === undefined) cur.machines = p.machines;
            // Forced runs trust the AI for every group; automatic runs only fill the groups the mapper missed.
            CATS.forEach(c => { if (p.cats[c.id] && (forceAi || !Object.keys(cur.cats[c.id] || {}).length)) cur.cats[c.id] = p.cats[c.id]; });
          });
          aiNote = ` AI Smart Parse mapped ${ai.size} line(s) across ${linesCovered(result)} of ${CATS.length} groups.`;
        } catch (error) {
          aiNote = ` AI Smart Parse could not help: ${errMsg(error)}`;
        }
      }
      const s = Object.keys(result.summary).length;
      const l = result.lines.size;
      if (!s && !l) {
        setNotice({ tone: 'warn', text: `No recognisable manpower table found in "${file.name}". The sheet needs a header row with Budget / On Roll / Present columns and designation or Line-N labels.${aiNote}` });
        return;
      }
      mutate(d => {
        const summary = { ...d.summary };
        Object.entries(result.summary).forEach(([k, c]) => { summary[k] = { ...(summary[k] || {}), ...c }; });
        const lines = d.lines.map(x => ({ ...x, cats: { ...x.cats } }));
        result.lines.forEach(p => {
          let line = lines.find(x => lineKey(x.name) === lineKey(p.name));
          if (!line) {
            const floor = p.floor || lines[lines.length - 1]?.floor || 'Unit 01';
            line = { id: uid(), floor, name: p.name, cats: {} };
            let at = -1;
            lines.forEach((x, i) => { if (x.floor === floor) at = i; });
            if (at >= 0) lines.splice(at + 1, 0, line); else lines.push(line);
          }
          if (p.floor) line.floor = p.floor;
          CATS.forEach(c => { const pc = p.cats[c.id]; if (pc) line!.cats[c.id] = { ...(line!.cats[c.id] || {}), ...pc }; });
          if (p.machines !== undefined) line.machines = p.machines;
        });
        return { ...d, summary, lines, machineTotal: result.machineTotal, source: 'hrms-excel' };
      });
      setNotice({ tone: 'ok', text: `Extracted ${s} designation row(s) and ${l} sewing line(s) from "${file.name}" in browser memory. Only the numbers were kept — the file itself was not uploaded or stored.${aiNote}` });
    } catch (error) {
      setNotice({ tone: 'error', text: `Could not read "${file.name}": ${errMsg(error)}` });
    } finally {
      setImporting(false);
    }
  };

  // ---------- Derived data ----------
  const table = useMemo(() => computeTable(doc.summary), [doc.summary]);
  const liveSummary = useMemo(() => buildDaySummary(doc), [doc]);
  const view = useMemo(() => {
    const map = new Map<string, DaySummary>();
    Object.values(yearSummaries).forEach(list => list.forEach(s => { if (s?.date) map.set(String(s.date), s); }));
    if (liveSummary.onRoll > 0 || dirty) map.set(doc.date, liveSummary);
    const valid = (s: DaySummary | undefined): s is DaySummary => !!s && num(s.onRoll) > 0;
    const buckets = buildBuckets(selectedDate, period);
    const stats = buckets.map(b => avgSummaries(b.dates.map(d => map.get(d)).filter(valid)));
    const periodDays = buckets.flatMap(b => b.dates).map(d => map.get(d)).filter(valid);
    const source = period === 'daily' ? liveSummary : avgSummaries(periodDays) || emptySummary(selectedDate);
    return { buckets, stats, source, dayCount: period === 'daily' ? (liveSummary.onRoll > 0 ? 1 : 0) : periodDays.length };
  }, [yearSummaries, liveSummary, dirty, doc.date, selectedDate, period]);

  const S = view.source;
  const attendancePct = pct(S.present, S.onRoll);
  const absentPct = pct(S.absent, S.onRoll);
  const leaveAll = S.leave + S.sick;
  const leavePct = pct(leaveAll, S.onRoll);
  const avgTag = period === 'daily' ? '' : ' (avg.)';
  const kpis = [
    { label: 'Total Budget', value: fmtN(S.budget), sub: `Sanctioned manpower${avgTag}`, icon: Briefcase, color: '#22d3ee', bar: pct(S.onRoll, S.budget) },
    { label: 'Total On Roll', value: fmtN(S.onRoll), sub: `${pct(S.onRoll, S.budget).toFixed(1)}% of budget`, icon: Users, color: '#3b82f6', bar: pct(S.onRoll, S.budget) },
    { label: 'To Be Present', value: fmtN(S.toBePresent), sub: `Scheduled today${avgTag}`, icon: Target, color: '#a78bfa', bar: pct(S.toBePresent, S.onRoll) },
    { label: period === 'daily' ? "Today's Present" : 'Avg. Present', value: fmtN(S.present), sub: `${attendancePct.toFixed(2)}% attendance`, icon: UserCheck, color: '#10b981', bar: attendancePct },
    { label: 'Absent & %', value: fmtN(S.absent), sub: `${absentPct.toFixed(2)}% of on roll`, icon: UserX, color: '#f43f5e', bar: absentPct * 5 },
    { label: 'Leave (incl. Sick) & %', value: fmtN(leaveAll), sub: `${leavePct.toFixed(2)}% • sick ${fmtN(S.sick)}`, icon: HeartPulse, color: '#f59e0b', bar: leavePct * 5 },
    { label: 'Manpower Gap', value: fmtN(S.gap), sub: `To be present − present • vacancy ${fmtN(S.budget - S.onRoll)}`, icon: AlertTriangle, color: '#fb7185', bar: pct(Math.abs(S.gap), S.toBePresent) * 5 },
    { label: 'Total Running Machines', value: fmtN(S.machines), sub: `${pct(S.machines, S.present).toFixed(1)} per 100 present`, icon: Cog, color: '#2dd4bf', bar: pct(S.machines, Math.max(S.machines, ...[S.present])) },
  ];
  const donutUsesOnRoll = period === 'daily' && GROUPS.every(g => !num(S.groups?.[g.id])) && table.grand.onRoll > 0;
  const donutData = GROUPS.map(g => ({ label: g.label, color: g.color, value: donutUsesOnRoll ? table.groups[g.id].onRoll : num(S.groups?.[g.id]) }));
  const trendAtt = view.stats.map(s => (s ? pct(s.present, s.onRoll) : null));
  const trendAbs = view.stats.map(s => (s ? pct(s.absent, s.onRoll) : null));
  const trendLv = view.stats.map(s => (s ? pct(s.leave + s.sick, s.onRoll) : null));
  const barData = (S.lines && S.lines.length ? S.lines : liveSummary.lines);

  const floorGroups = useMemo(() => {
    const groups: { floor: string; lines: { line: LineRow; index: number }[] }[] = [];
    doc.lines.forEach((line, index) => {
      const last = groups[groups.length - 1];
      if (last && last.floor === line.floor) last.lines.push({ line, index });
      else groups.push({ floor: line.floor, lines: [{ line, index }] });
    });
    return groups;
  }, [doc.lines]);

  // ---------- Actions ----------
  const handleSave = async () => {
    if (!allowEdit) return;
    if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    setManualSaving(true);
    const ok = await persist(docRef.current, 'manual');
    setManualSaving(false);
    if (ok) {
      if (pageEditing === undefined) setLocalEditing(false);
      setNotice({ tone: 'ok', text: `Saved to cloud • ${unit} • ${prettyDate(doc.date)}` });
    }
  };
  const changeDate = (value: string) => { if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { setNotice(null); setSelectedDate(value); } };
  // Sync: wipe every fsc_* cache entry (App's restGetFresh also clears the in-memory map), re-read the selected day straight
  // from Firestore, then reload the view. HTTP 429 is surfaced as a toast instead of silently falling back to stale data.
  const handleSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      if (restGetFresh) await restGetFresh(`hr_manpower/${unit}_${selectedDate}`);
      else {
        Object.keys(localStorage).filter(k => k.startsWith('fsc_')).forEach(k => localStorage.removeItem(k));
        await restGet(`hr_manpower/${unit}_${selectedDate}`);
      }
      setNotice(null);
      setReloadTick(t => t + 1);
      window.dispatchEvent(new CustomEvent('hr-manpower-updated', { detail: { unit } }));
      setToast({ tone: 'ok', text: `Synced ${prettyDate(selectedDate)} from Firestore — cache cleared.` });
    } catch (error) {
      const quota = (error as { status?: number })?.status === 429 || /\b429\b|quota/i.test(errMsg(error));
      setToast(quota
        ? { tone: 'warn', text: 'Firestore quota exceeded (HTTP 429). Cache was cleared, but the latest cloud copy could not be fetched — showing the data saved on this device. Please try Sync again in a minute.' }
        : { tone: 'error', text: `Sync failed: ${errMsg(error)}. Showing the data saved on this device.` });
    } finally {
      setSyncing(false);
    }
  };

  const summaryAoa = (): (string | number)[][] => {
    const aoa: (string | number)[][] = [['Section', 'Designation', ...SUMMARY_COLS.map(c => c.label)]];
    SECTIONS.forEach(sec => ROW_DEFS.filter(d => d.section === sec.id).forEach((d, i) => {
      aoa.push([i === 0 ? sec.label : '', d.label, ...SUMMARY_COLS.map(c => round2(colValue(table.rows[d.key], c.key)))]);
    }));
    aoa.push(['GRAND TOTAL', '', ...SUMMARY_COLS.map(c => round2(colValue(table.grand, c.key)))]);
    return aoa;
  };
  const lineValues = (cats: Partial<Record<Cat, LineCell>>, machines: number, list: typeof CATS = CATS) => [
    ...list.flatMap(c => { const k = lineCellCalc(cats[c.id]); return [k.budget, k.onRoll, k.present, k.gatePass, k.total, k.absent, round2(k.pctAbs)]; }),
    machines,
  ];
  const linesAoa = (): (string | number)[][] => {
    const aoa: (string | number)[][] = [
      ['Floor', 'Line', ...CATS.flatMap(c => [c.label, '', '', '', '', '', '']), 'Total Running Machine'],
      ['', '', ...CATS.flatMap(() => LINE_SUB_COLS.map(s => s.label)), ''],
    ];
    doc.lines.forEach(l => aoa.push([l.floor, l.name, ...lineValues(l.cats, num(l.machines))]));
    const totalCats = Object.fromEntries(CATS.map(c => [c.id, sumLineCells(doc.lines.map(l => l.cats[c.id]))])) as Partial<Record<Cat, LineCell>>;
    aoa.push(['TOTAL', '', ...lineValues(totalCats, doc.machineTotal ?? doc.lines.reduce((a, l) => a + num(l.machines), 0))]);
    return aoa;
  };
  const kpiAoa = (): (string | number)[][] => [
    ['Metric', 'Value', 'Note'],
    ...kpis.map(k => [k.label, k.value, k.sub || '']),
    ['Attendance %', round2(attendancePct), ''],
  ];
  const title = `HR Total Manpower — ${unitFullName || unit}`;
  const exportExcel = () => {
    try {
      const csv = (rows: (string | number)[][]) => rows.map(row => row.map(value => {
        const text = String(value ?? '');
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
      }).join(',')).join('\r\n');
      const report = [
        [title], [`Date: ${prettyDate(doc.date)} • View: ${periodCaption(selectedDate, period)}`], [],
        ['Section Summary'], ...summaryAoa(), [],
        ['Line-Wise'], ...linesAoa(), [],
        ['KPI Dashboard'], ...kpiAoa(),
      ];
      const url = URL.createObjectURL(new Blob(['\uFEFF', csv(report)], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `HR_Manpower_${unit}_${doc.date}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setNotice({ tone: 'error', text: `Excel export failed: ${errMsg(error)}` });
    }
  };
  const printReport = () => {
    const tableHtml = (aoa: (string | number)[][], headRows: number) => `<table>${aoa.map((row, i) =>
      `<tr class="${i < headRows ? 'h' : /TOTAL/.test(String(row[0])) ? 't' : ''}">${row.map(c => `<${i < headRows ? 'th' : 'td'}>${escapeHtml(typeof c === 'number' ? fmtN(c, Number.isInteger(c) ? 0 : 2) : c)}</${i < headRows ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
      body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;margin:18px}h1{font-size:18px;margin:0}h2{font-size:13px;margin:18px 0 6px;color:#047857}
      p{font-size:11px;color:#475569;margin:2px 0 10px}table{border-collapse:collapse;width:100%;font-size:9.5px}th,td{border:1px solid #cbd5e1;padding:3px 5px;text-align:right}
      th{background:#ecfdf5;color:#065f46}td:first-child,td:nth-child(2),th:first-child,th:nth-child(2){text-align:left}tr.t td{font-weight:700;background:#f1f5f9}
      .k{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.k div{border:1px solid #a7f3d0;border-radius:8px;padding:6px}.k b{display:block;font-size:15px}
      @page{size:A4 landscape;margin:10mm}${CORPORATE_CSS}</style></head><body>
      ${corporateHeader({ unitName: unitFullName || unit, unitAddress, logoUrl: epyllionLogoUrl }, title, `${prettyDate(doc.date)} • ${periodCaption(selectedDate, period)}`)}
      <div class="k">${kpis.map(k => `<div>${escapeHtml(k.label)}<b>${escapeHtml(k.value)}</b>${escapeHtml(k.sub || '')}</div>`).join('')}</div>
      <h2>Section &amp; Designation Wise Manpower Status</h2>${tableHtml(summaryAoa(), 1)}
      <h2>Floor &amp; Line-Wise Sewing Breakdown</h2>${tableHtml(linesAoa(), 2)}
      ${signatureFooter()}
      <script>window.onload=function(){window.print();}</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { setNotice({ tone: 'warn', text: 'Pop-up blocked — allow pop-ups for this site to print or save as PDF.' }); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  const statusChip = saveState === 'saving' ? 'Saving…' : saveState === 'pending' ? 'Unsaved — auto-saving' : saveState === 'error' ? 'Cloud save failed'
    : saveState === 'saved' ? `Auto-saved ${new Date(lastSaved).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
  // Tables are w-full / auto-layout: header cells wrap over 2-3 lines so the numeric columns share 100% of the width with no empty gap on the right.
  const thBase = 'whitespace-normal break-words leading-tight text-[10.5px] py-2 align-bottom font-bold uppercase tracking-tight text-emerald-200';
  const thCls = `${thBase} px-2`;
  const thNumCls = `${thBase} px-2 min-w-[56px]`;
  const tdCls = 'whitespace-nowrap px-2 py-2 text-right tabular-nums text-xs';
  const autoTd = `${tdCls} font-semibold text-cyan-200 bg-cyan-400/[0.04]`;
  const fmtCol = (v: number, isPct?: boolean) => (isPct ? `${v.toFixed(2)}%` : fmtN(v));
  const toastTone = toast?.tone === 'ok' ? 'border-emerald-400/40 text-emerald-100' : toast?.tone === 'warn' ? 'border-amber-400/50 text-amber-100' : 'border-rose-400/50 text-rose-100';

  return (
    <div className={`mp-native ${isDark ? '' : 'mp-light'} relative w-full space-y-5 overflow-hidden rounded-3xl border p-3 shadow-2xl sm:p-5 ${isDark ? 'border-slate-700/60 bg-[#0b1120] text-slate-100' : 'border-slate-200 bg-slate-50 text-slate-800'}`}
      style={{ backgroundImage: isDark
        ? 'radial-gradient(900px 420px at 0% -10%, rgba(16,185,129,.16), transparent 60%), radial-gradient(700px 400px at 100% 0%, rgba(34,211,238,.09), transparent 60%), radial-gradient(600px 400px at 50% 110%, rgba(99,102,241,.08), transparent 60%)'
        : 'radial-gradient(900px 420px at 0% -10%, rgba(16,185,129,.10), transparent 60%), radial-gradient(700px 400px at 100% 0%, rgba(34,211,238,.08), transparent 60%)' }}>
      <style>{`@keyframes hrmFade{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}.hrm-fade{animation:hrmFade .5s cubic-bezier(.2,.8,.2,1) both}
        @media(prefers-reduced-motion:reduce){.hrm-fade{animation:none}}`}</style>

      {/* HEADER */}
      <section className="mp-skin flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-[0_0_28px_-4px_rgba(16,185,129,.9)]"><Users size={22} /></span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-extrabold tracking-tight text-slate-100 sm:text-2xl">HR Command Center</h2>
              <p className="truncate text-[11px] font-medium text-emerald-200/80">{unitFullName || unit} • Human Resource › Summary</p>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">{periodCaption(selectedDate, period)} • {view.dayCount} day(s) with data</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-xl border border-slate-700/60 bg-[#131c2e] px-3 py-2 text-xs font-semibold">
            <CalendarDays size={15} className="text-emerald-300" />
            <input type="date" value={selectedDate} max="2099-12-31" onChange={e => changeDate(e.target.value)} aria-label="Select date"
              className={`bg-transparent text-xs font-semibold text-slate-100 outline-none ${isDark ? '[color-scheme:dark]' : ''}`} />
          </label>
          <button type="button" onClick={() => changeDate(todayISO())} className="rounded-xl border border-slate-700/60 bg-[#131c2e] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-[#1e293b]">Today</button>
          <div className="inline-flex rounded-xl border border-slate-700/60 bg-[#131c2e] p-1">
            {(['daily', 'weekly', 'monthly', 'yearly'] as Period[]).map(p => (
              <button key={p} type="button" onClick={() => setPeriod(p)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-bold capitalize transition ${period === p ? 'bg-emerald-500 text-white shadow-[0_0_16px_-2px_rgba(16,185,129,.9)]' : 'text-slate-300 hover:bg-[#1e293b]'}`}>{p}</button>
            ))}
          </div>
        </div>
      </section>

      {/* TOOLBAR */}
      <section className="mp-skin flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-700/60 bg-[#131c2e] px-3 py-2.5 backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${editable ? 'border-amber-400/40 bg-amber-400/10 text-amber-200' : 'border-slate-700/60 bg-[#1e293b] text-slate-300'}`}>
            {editable ? <Unlock size={12} /> : <Lock size={12} />}{editable ? 'Editing Enabled' : allowEdit ? 'Locked' : 'View Only'}
          </span>
          {statusChip && <span className={`text-[11px] font-semibold ${saveState === 'error' ? 'text-rose-300' : saveState === 'saved' ? 'text-emerald-300' : 'text-amber-200'}`}>{statusChip}</span>}
          {loading && <span className="text-[11px] text-emerald-300">Loading {prettyDate(selectedDate)}…</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={syncing} onClick={() => void handleSync()} title="Clear cached data and re-fetch this date from Firestore" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/60 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-[#1e293b] disabled:cursor-wait disabled:opacity-70"><RefreshCw size={13} className={loading || syncing ? 'animate-spin' : ''} /> {syncing ? 'Syncing…' : 'Sync'}</button>
          <button type="button" onClick={printReport} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/60 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-[#1e293b]"><Printer size={13} /> Print / PDF</button>
          <button type="button" onClick={exportExcel} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"><FileSpreadsheet size={13} /> Export CSV</button>
          {allowEdit && !editing && pageEditing === undefined && (
            <button type="button" onClick={() => { setNotice(null); setLocalEditing(true); }} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-[0_0_18px_-4px_rgba(245,158,11,.9)] hover:bg-amber-600"><Unlock size={13} /> Edit</button>
          )}
          {allowEdit && editing && pageEditing === undefined && (
            <button type="button" disabled={manualSaving} onClick={() => void handleSave()} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-[0_0_18px_-4px_rgba(16,185,129,.9)] hover:bg-emerald-600 disabled:opacity-60"><Save size={13} /> {manualSaving ? 'Saving…' : 'Save Data'}</button>
          )}
        </div>
      </section>

      {notice && (
        <div role={notice.tone === 'error' ? 'alert' : 'status'} className={`mp-skin flex items-start justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${notice.tone === 'ok' ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'
          : notice.tone === 'error' ? 'border-rose-400/30 bg-rose-500/10 text-rose-100' : notice.tone === 'warn' ? 'border-amber-400/30 bg-amber-500/10 text-amber-100' : 'border-cyan-400/30 bg-cyan-500/10 text-cyan-100'}`}>
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="shrink-0 font-bold opacity-70 hover:opacity-100" aria-label="Dismiss">×</button>
        </div>
      )}
      {doc.carriedFrom && !dirty && !loading && (
        <div className="mp-skin rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-100">
          Budget &amp; On Roll carried forward from {prettyDate(doc.carriedFrom)}. Enter today's attendance and save.
        </div>
      )}

      {/* KPI CARDS */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map((k, i) => <NeonKpi key={k.label} index={i} {...k} />)}
      </section>

      {/* CHARTS */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <ChartPanel className="lg:col-span-2" title="Section-Wise Manpower" sub={donutUsesOnRoll ? 'On roll by section (present not entered yet)' : `Present by section${avgTag}`} icon={Layers} color="#10b981">
          <NeonDonut data={donutData} centerLabel={donutUsesOnRoll ? 'On Roll' : 'Present'} />
        </ChartPanel>
        <ChartPanel className="lg:col-span-3" title="Attendance vs. Absenteeism & Leave" sub={period === 'yearly' ? 'Monthly averages • YTD' : period === 'monthly' ? 'Daily • month to date' : 'Daily • last 7 days'} icon={Activity} color="#22d3ee">
          <TrendChart labels={view.buckets.map(b => b.label)} att={trendAtt} abs={trendAbs} lv={trendLv} />
        </ChartPanel>
        <ChartPanel className="lg:col-span-5" title="Sewing Line-Wise Present vs. Budget" sub={`Total present (HRMS + gate pass) against line budget${avgTag}`} icon={Target} color="#a78bfa">
          <LineBars data={barData} />
        </ChartPanel>
      </section>

      {/* DATA ENTRY */}
      <section className="mp-skin rounded-2xl border border-slate-700/60 bg-[#131c2e] backdrop-blur-xl">
        <div className="flex flex-col gap-3 border-b border-slate-700/60 p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400" htmlFor="hrm-entry-view">Entry View</label>
            <select id="hrm-entry-view" value={entryView} onChange={e => setEntryView(e.target.value as EntryView)}
              className="rounded-xl border border-emerald-400/30 bg-[#0f172a] px-3 py-2 text-xs font-bold text-slate-100 outline-none focus:ring-2 focus:ring-emerald-400/40">
              <option value="summary">Section &amp; Designation Wise Summary Entry</option>
              <option value="lines">Sewing Line-Wise Manpower Entry</option>
            </select>
            {entryView === 'lines' && (
              <select aria-label="Sewing line-wise group view" value={lineGroupView} onChange={e => setLineGroupView(e.target.value as LineGroupView)}
                className="rounded-xl border border-violet-400/30 bg-[#0f172a] px-3 py-2 text-xs font-bold text-slate-100 outline-none focus:ring-2 focus:ring-violet-400/40">
                {LINE_GROUP_VIEWS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            )}
            <span className="text-[11px] text-slate-400">Entry date: <b className="text-slate-200">{prettyDate(doc.date)}</b></span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept=".xls,.xlsx,.csv,.pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf" className="hidden" onChange={e => void onExcelPicked(e)} />
            <button type="button" disabled={!editable || importing} onClick={() => { aiForceRef.current = false; fileRef.current?.click(); }}
              title={editable ? 'Numbers are read in browser memory; the file is never stored' : 'Click Edit to enable extraction'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-100 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-40">
              <Upload size={13} /> {importing ? 'Extracting…' : '📤 Extract HRMS XLS / XLSX / CSV / PDF'}
            </button>
            {entryView === 'lines' && editable && (
              <>
                <button type="button" disabled={importing} onClick={() => { aiForceRef.current = true; fileRef.current?.click(); }}
                  title="Upload the sewing line sheet and let AI map shifted columns / rows into all 4 groups (only line names and manpower numbers are sent)"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/10 px-3 py-2 text-xs font-bold text-violet-100 hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-40">
                  <Sparkles size={13} /> {importing ? 'Parsing…' : 'AI Smart Parse'}
                </button>
                <button type="button" onClick={addLine} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/10"><Plus size={13} /> Add Line</button>
                <button type="button" onClick={addFloor} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/10"><Plus size={13} /> Add Line / Floor</button>
                <button type="button" onClick={pushLinesToSummary} title="Copy line totals into Sewing Operator / Asst. Operator / Line Ironman / Inputman"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/30 px-3 py-2 text-xs font-bold text-violet-200 hover:bg-violet-500/10"><ArrowDownToLine size={13} /> Push totals to Sewing summary</button>
              </>
            )}
          </div>
        </div>
        <p className="px-4 pt-2 text-[10px] text-slate-500">
          {editable ? 'Tip: copy a block of cells from Excel and press Ctrl+V in any cell — values fill rightwards and downwards. Blue columns are calculated automatically.'
            : 'Locked mode — click Edit to enter or extract data. Blue columns are calculated automatically.'}
        </p>

        {entryView === 'summary' ? (
          <div className="overflow-x-auto p-2 sm:p-3">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr className="bg-emerald-500/10">
                  <th className={`${thCls} sticky left-0 z-20 w-[34px] min-w-[34px] max-w-[34px] !px-0.5 bg-slate-900 text-center`}>Sec</th>
                  <th className={`${thCls} sticky left-[34px] z-20 min-w-[165px] bg-slate-900 text-left`}>Designation</th>
                  {SUMMARY_COLS.map(c => <th key={c.key} title={c.label} className={`${thNumCls} text-right ${c.input ? '' : 'text-cyan-200'}`}>{c.head}</th>)}
                </tr>
              </thead>
              <tbody>
                {SECTIONS.map(sec => {
                  const defs = ROW_DEFS.filter(d => d.section === sec.id);
                  return defs.map((d, i) => {
                    const idx = ROW_DEFS.indexOf(d);
                    const calc = table.rows[d.key];
                    const cell = doc.summary[d.key] || {};
                    const hl = rowHighlight(d);
                    return (
                      <tr key={d.key} className={hl ? HL_ROW[hl] : `${i % 2 ? 'bg-white/[0.02]' : ''} hover:bg-emerald-400/[0.06]`}>
                        {i === 0 && (
                          <td rowSpan={defs.length} className="sticky left-0 z-10 w-[34px] min-w-[34px] max-w-[34px] border-b border-slate-700/60 bg-[#0b1120] px-0.5 py-1 align-middle text-[10px] font-extrabold tracking-wider">
                            <span className="inline-flex items-center justify-center rounded-md px-0.5 py-1 [writing-mode:vertical-rl] rotate-180 whitespace-nowrap" style={{ color: sec.color, background: `${sec.color}1f`, boxShadow: `0 0 12px -4px ${sec.color}` }}>{sec.label}</span>
                          </td>
                        )}
                        <td className={`sticky left-[34px] z-10 min-w-[165px] whitespace-normal break-words border-b border-slate-700/40 bg-[#0b1120] px-2 py-2 text-xs leading-tight ${hl ? '' : 'text-slate-200'}`}>{d.label}</td>
                        {SUMMARY_COLS.map((col, ci) => (col.input && !d.auto ? (
                          <td key={col.key} className="min-w-[56px] border-b border-slate-700/40 px-2 py-1 text-right">
                            <NumInput label={`${d.label} ${col.label}`} value={cell[col.key as Metric]} editable={editable}
                              placeholder={col.key === 'toBePresent' && calc.onRoll ? String(calc.onRoll) : undefined}
                              onChange={v => setSummaryCell(d.key, col.key as Metric, v)} onPaste={handleSummaryPaste(idx, ci)} />
                          </td>
                        ) : (
                          <td key={col.key} className={`border-b border-slate-700/40 ${hl ? `${tdCls} font-semibold` : col.input ? `${tdCls} text-cyan-100` : autoTd} ${!hl && col.key === 'gap' && calc.gap > 0 ? 'text-rose-300' : ''}`}>
                            {fmtCol(colValue(calc, col.key), col.pct)}
                          </td>
                        )))}
                      </tr>
                    );
                  });
                })}
                <tr className={HL_ROW.grand}>
                  <td className="sticky left-0 z-10 w-[34px] min-w-[34px] max-w-[34px] px-0.5 py-2 text-center text-[10px] tracking-wider" colSpan={1}>
                    <span className="inline-block [writing-mode:vertical-rl] rotate-180 whitespace-nowrap">GRAND</span>
                  </td>
                  <td className="sticky left-[34px] z-10 min-w-[165px] px-2 py-2 text-xs">GRAND TOTAL</td>
                  {SUMMARY_COLS.map(col => <td key={col.key} className={`${tdCls} py-2`}>{fmtCol(colValue(table.grand, col.key), col.pct)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto p-2 sm:p-3">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr className="bg-emerald-500/10">
                  <th rowSpan={2} className={`${thCls} sticky left-0 z-20 w-[76px] min-w-[76px] max-w-[76px] bg-slate-900 text-left`}>Floor</th>
                  <th rowSpan={2} className={`${thCls} sticky left-[76px] z-20 min-w-[76px] bg-slate-900 text-left`}>Line</th>
                  {visCats.map(c => (
                    <th key={c.id} colSpan={LINE_SUB_COLS.length} className={`${thCls} border-l border-slate-700/60 text-center`} style={{ color: c.color }}>{c.label}</th>
                  ))}
                  <th rowSpan={2} className={`${thBase} ${compactLines ? 'px-1' : 'px-2 min-w-[64px]'} border-l border-slate-700/60 text-right`}>Total Running Machine</th>
                  {editable && <th rowSpan={2} className={thCls} />}
                </tr>
                <tr className="bg-emerald-500/[0.06]">
                  {visCats.map(c => LINE_SUB_COLS.map((s, si) => (
                    <th key={`${c.id}-${s.key}`} title={s.label} className={`${compactLines ? `${thBase} px-1` : thNumCls} text-right ${si === 0 ? 'border-l border-slate-700/60' : ''} ${s.input ? '' : 'text-cyan-200'}`}>{s.head}</th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {floorGroups.map(group => {
                  const fCats = Object.fromEntries(CATS.map(c => [c.id, sumLineCells(group.lines.map(x => x.line.cats[c.id]))])) as Partial<Record<Cat, LineCell>>;
                  const fMachines = group.lines.reduce((a, x) => a + num(x.line.machines), 0);
                  return (
                    <React.Fragment key={`${group.floor}-${group.lines[0].line.id}`}>
                      {group.lines.map(({ line, index }) => (
                        <tr key={line.id} className={`${index % 2 ? 'bg-white/[0.02]' : ''} hover:bg-emerald-400/[0.06]`}>
                          <td className="sticky left-0 z-10 w-[76px] min-w-[76px] max-w-[76px] border-b border-slate-700/40 bg-[#0b1120] px-1 py-1">
                            {editable ? <input value={line.floor} onChange={e => setLineField(line.id, 'floor', e.target.value)} aria-label="Floor"
                              className="w-full min-w-0 rounded-md border border-emerald-500/30 bg-[#0f172a] px-1 py-1 text-xs text-slate-100 outline-none" />
                              : <span className="text-slate-300">{line.floor}</span>}
                          </td>
                          <td className="sticky left-[76px] z-10 min-w-[76px] border-b border-slate-700/40 bg-[#0b1120] px-1 py-1 font-bold">
                            {editable ? <input value={line.name} onChange={e => setLineField(line.id, 'name', e.target.value)} aria-label="Line name"
                              className="w-full min-w-0 rounded-md border border-emerald-500/30 bg-[#0f172a] px-1 py-1 text-xs font-bold text-slate-100 outline-none" />
                              : <span className="text-slate-100">{line.name}</span>}
                          </td>
                          {visCats.map((c, catIdx) => {
                            const cell = line.cats[c.id] || {};
                            const k = lineCellCalc(cell);
                            return LINE_SUB_COLS.map((s, si) => {
                              const colIdx = catIdx * LINE_SUB_COLS.length + si;
                              const border = si === 0 ? 'border-l border-slate-700/60' : '';
                              if (s.input) {
                                return (
                                  <td key={`${c.id}-${s.key}`} className={`${compactLines ? 'min-w-0 px-1' : 'min-w-[56px] px-2'} border-b border-slate-700/40 py-1 text-right ${border}`}>
                                    <NumInput label={`${line.name} ${c.label} ${s.label}`} value={cell[s.key as LineMetric]} editable={editable}
                                      onChange={v => setLineCell(line.id, c.id, s.key as LineMetric, v)} onPaste={handleLinePaste(index, colIdx)} />
                                  </td>
                                );
                              }
                              const val = s.key === 'total' ? fmtN(k.total) : s.key === 'absent' ? fmtN(k.absent) : `${k.pctAbs.toFixed(2)}%`;
                              return <td key={`${c.id}-${s.key}`} className={`border-b border-slate-700/40 ${autoTd} ${compactLines ? '!px-1' : ''} ${border} ${s.key === 'pctAbs' && k.pctAbs > 5 ? 'text-rose-300' : ''}`}>{val}</td>;
                            });
                          })}
                          <td className={`${compactLines ? 'min-w-0 px-1' : 'min-w-[64px] px-2'} border-b border-l border-slate-700/60 py-1 text-right`}>
                            <NumInput label={`${line.name} running machines`} value={line.machines} editable={editable}
                              onChange={v => setMachines(line.id, v)} onPaste={handleLinePaste(index, visCols.length - 1)} />
                          </td>
                          {editable && (
                            <td className="border-b border-slate-700/40 px-1 text-center">
                              <button type="button" onClick={() => removeLine(line.id)} aria-label={`Remove ${line.name}`} className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"><Trash2 size={13} /></button>
                            </td>
                          )}
                        </tr>
                      ))}
                      <tr className="mp-hl-violet bg-violet-500/10 font-bold text-violet-100">
                        <td className="sticky left-0 z-10 w-[76px] min-w-[76px] max-w-[76px] px-2 py-2" colSpan={1}>{group.floor || '—'}</td>
                        <td className="sticky left-[76px] z-10 min-w-[76px] px-2 py-2">Sub-Total</td>
                        {lineValues(fCats, fMachines, visCats).map((v, i) => (
                          <td key={i} className={`${tdCls} ${compactLines ? '!px-1' : ''} ${i % LINE_SUB_COLS.length === 0 ? 'border-l border-slate-700/60' : ''}`}>
                            {i < visCols.length - 1 && i % LINE_SUB_COLS.length === LINE_SUB_COLS.length - 1 ? `${Number(v).toFixed(2)}%` : fmtN(Number(v))}
                          </td>
                        ))}
                        {editable && <td />}
                      </tr>
                    </React.Fragment>
                  );
                })}
                {(() => {
                  const tCats = Object.fromEntries(CATS.map(c => [c.id, sumLineCells(doc.lines.map(l => l.cats[c.id]))])) as Partial<Record<Cat, LineCell>>;
                  const vals = lineValues(tCats, doc.machineTotal ?? doc.lines.reduce((a, l) => a + num(l.machines), 0), visCats);
                  return (
                    <tr className={HL_ROW.grand}>
                      <td className="sticky left-0 z-10 w-[76px] min-w-[76px] max-w-[76px] px-2 py-2">ALL</td>
                      <td className="sticky left-[76px] z-10 min-w-[76px] px-2 py-2">GRAND TOTAL</td>
                      {vals.map((v, i) => (
                        <td key={i} className={`${tdCls} py-2 ${compactLines ? '!px-1' : ''} ${i % LINE_SUB_COLS.length === 0 ? 'border-l border-slate-700/60' : ''}`}>
                          {i < visCols.length - 1 && i % LINE_SUB_COLS.length === LINE_SUB_COLS.length - 1 ? `${Number(v).toFixed(2)}%` : fmtN(Number(v))}
                        </td>
                      ))}
                      {editable && <td />}
                    </tr>
                  );
                })()}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/60 px-4 py-2.5 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={12} className="text-emerald-400" /> Auto-saves to this device instantly and to the cloud 3 s after each change • XLS/XLSX/CSV/PDF imports are processed in memory; raw files are never stored.</span>
          {doc.updatedAt && <span>Last saved {new Date(doc.updatedAt).toLocaleString()}{doc.updatedBy ? ` by ${doc.updatedBy}` : ''}</span>}
        </div>
      </section>
      {toast && (
        <div role={toast.tone === 'ok' ? 'status' : 'alert'} className={`fixed bottom-5 right-5 z-[100] flex max-w-sm items-start gap-3 rounded-xl border bg-[#131c2e] px-4 py-3 text-xs font-semibold shadow-2xl ${toastTone}`}>
          <span className="flex-1 leading-snug">{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="shrink-0 font-bold opacity-70 hover:opacity-100" aria-label="Dismiss">×</button>
        </div>
      )}
    </div>
  );
};

export default TotalManpowerManager;