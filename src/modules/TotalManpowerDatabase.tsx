/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================
// HR TOTAL MANPOWER — ENTERPRISE HRIS & WORKFORCE ANALYTICS
// ESG Data Management -> Human Resource -> Total Manpower
// Unit-scoped employee master (1,200+ records per unit).
// Firestore: hr_employee_master_{unitId}/meta          (record count + last-saved stamp)
//            hr_employee_master_{unitId}/b0 … b11      (employees hashed into 12 buckets; each bucket stores a JSON `payload` string
//                                                       so a bucket stays far below the 1 MB document limit and is not field-indexed)
// localStorage mirror: hr_emp_master_{unitId}
// HRMS XLS/XLSX/CSV files are parsed in browser memory only — the file itself is never stored or uploaded.
// ============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { CORPORATE_CSS, corporateHeader, signatureFooter } from './printKit';
import {
  AlertTriangle, Baby, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Download, FileSpreadsheet, HeartPulse, IdCard,
  Layers, LogOut, Lock, Pencil, Phone, Printer, RefreshCw, RotateCcw, Save, Search, Sparkles, Trash2, Unlock, Upload, UserCheck, UserPlus, UserX, Users, X,
} from 'lucide-react';
import {
  HR_FIELD_VISIBILITY_EVENT, HR_FIELD_VISIBILITY_KEY, HR_FIELD_VISIBILITY_PATH, normalizeHrFieldVisibility, readLocalHrFieldVisibility,
  writeLocalHrFieldVisibility, type HrFieldKey, type HrFieldVisibility,
} from '../utils/hrFieldVisibility';

// ---------- Types ----------
type Category = 'Management Staff' | 'Non-Management Staff' | 'Worker';
type Department = 'Sewing' | 'Cutting' | 'Quality Assurance' | 'Finishing' | 'HR, Admin & Compliance' | 'Store & Material Control' | 'Maintenance'
  | 'Industrial Engineering' | 'Product Development Center' | 'Finance & Accounts' | 'ICT' | 'Learning & Development'
  | 'Engineering & Project Management' | 'Assurance' | 'Operation' | 'Others';
type Gender = 'Male' | 'Female' | '';
type Status = 'Active' | 'Maternity Leave' | 'Separated';
type TabId = 'directory' | 'separation' | 'maternity';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type FieldKey = 'empId' | 'name' | 'designation' | 'department' | 'category' | 'gender' | 'mobile' | 'joiningDate' | 'dob' | 'age' | 'status'
  | 'separationType' | 'separationDate' | 'separationRemarks' | 'maternityStartDate' | 'maternityExpectedReturn'
  | 'punchCard' | 'emergencyPhone' | 'grade' | 'bloodGroup' | 'line' | 'section' | 'subSection' | 'education' | 'confirmationDate' | 'separated' | 'salutation'
  | 'currentSalary' | 'nid' | 'tin' | 'bankAccount' | 'mobileAccount' | 'address' | 'permanentAddress' | 'shift' | 'religion' | 'maritalStatus' | 'absentFrom';

interface Employee {
  empId: string; name: string; category: Category; department: Department; designation: string; gender: Gender; mobile: string;
  emergencyPhone: string; punchCard: string; grade: string; bloodGroup: string; line: string; section: string; subSection: string; education: string; confirmationDate: string;
  joiningDate: string; dob: string; age: number | null; serviceYears: string; status: Status;
  separationType: string; separationDate: string; separationRemarks: string; absentFrom: string; maternityStartDate: string; maternityExpectedReturn: string;
  /** Full HRMS data: kept in the database even while a field is hidden by the Super Admin privacy switches. */
  currentSalary: string; nid: string; tin: string; bankAccount: string; mobileAccount: string; address: string; permanentAddress: string;
  shift: string; religion: string; maritalStatus: string;
  /** Raw "Staff Category" text from the HRMS file (Office Staff / Production Staff / Worker …) — the input of the Management / Non-Management rule. */
  hrmsCategory: string;
  /** Every other HRMS column, keyed by its header text. */
  extraFields: Record<string, string>;
}
interface Filters { q: string; status: string; category: string; department: string; designation: string; gender: string; service: string; grade: string; }

export interface TotalManpowerDatabaseProps {
  selectedUnit: string;
  unitFullName?: string;
  /** Official factory address and Epyllion logo URL for the corporate print header. */
  unitAddress?: string;
  epyllionLogoUrl?: string;
  /** Permission to edit (module access + year not locked). Falls back to userRole !== 'viewer'. */
  canEdit?: boolean;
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
const CATEGORIES: Category[] = ['Management Staff', 'Non-Management Staff', 'Worker'];
const DEPARTMENTS: Department[] = [
  'Sewing', 'Cutting', 'Quality Assurance', 'Finishing', 'HR, Admin & Compliance', 'Store & Material Control', 'Maintenance', 'Industrial Engineering',
  'Product Development Center', 'Finance & Accounts', 'ICT', 'Learning & Development', 'Engineering & Project Management', 'Assurance', 'Operation', 'Others',
];
const STATUSES: Status[] = ['Active', 'Maternity Leave', 'Separated'];
const SEPARATION_TYPES = [
  'Resign', 'Absent (Lefty / Unauthorized Absence)', 'Termination', 'Discharge', 'Dismissal', 'Death', 'Retrenchment', 'Retired', 'Removal', 'Others',
];
const DEPT_COLORS: Record<Department, string> = {
  Sewing: '#10b981', Cutting: '#3b82f6', 'Quality Assurance': '#f59e0b', Finishing: '#a78bfa', 'HR, Admin & Compliance': '#f472b6',
  'Store & Material Control': '#22d3ee', Maintenance: '#fb923c', 'Industrial Engineering': '#84cc16', 'Product Development Center': '#e879f9',
  'Finance & Accounts': '#fbbf24', ICT: '#38bdf8', 'Learning & Development': '#2dd4bf', 'Engineering & Project Management': '#f87171',
  Assurance: '#c084fc', Operation: '#a3e635', Others: '#94a3b8',
};
const MALE_COLOR = '#22d3ee';
const FEMALE_COLOR = '#f472b6';
// Known designations per department (the form suggestions and the Line-up order). The matrix itself shows every designation that is actually on file.
const DEPT_DESIGNATIONS: Partial<Record<Department, string[]>> = {
  Sewing: ['Senior Operator', 'Operator', 'Junior Operator', 'Assistant Operator', 'Line Chief / Supervisor'],
  Cutting: ['Senior Cutting Man', 'Cutting Man', 'Junior Cutting Man', 'Assistant Cutting Man', 'Assistant / Helper (Cutting)', 'Scissorman', 'Lay-man', 'Numberingman', 'Bundlingman'],
  'Quality Assurance': ['Senior Quality Inspector', 'Quality Inspector', 'Junior Quality Inspector', 'Assistant Quality', 'Quality Auditor'],
  Finishing: ['Senior Iron Man', 'Iron Man', 'Packing Man', 'Folding Man', 'Junior Finishing Operator', 'Assistant / Helper (Finishing)', 'Receiveman', 'Tagman', 'Polyman', 'Spotman'],
  'HR, Admin & Compliance': ['Cleaner', 'Loader', 'Checker', 'Security Guard', 'Commander', 'Office Assistant'],
  'Store & Material Control': ['Store Assistant', 'Loader'],
};
// Designations that are staff roles rather than floor workers.
const NON_MGT_DESIGNATIONS = ['Line Chief / Supervisor', 'Office Assistant', 'Store Assistant', 'Quality Auditor'];
// Matched against the lower-cased, punctuation-free designation (sr/jr/asst already expanded). Named roles that exist in any department are checked first,
// so "Assistant Manager" is not read as a helper; the department rules follow; cross-department worker titles come last.
const ROLE_RULES_FIRST: { name: string; re: RegExp }[] = [
  { name: 'Assistant General Manager', re: /\bassistant general manager\b|\bagm\b/ },
  { name: 'Deputy General Manager', re: /\bdeputy general manager\b|\bdgm\b/ },
  { name: 'General Manager', re: /\bgeneral manager\b|\bgm\b/ },
  { name: 'Senior Executive', re: /\bsenior executive\b/ },
  { name: 'Executive', re: /\bexecutive\b/ },
  { name: 'Assistant Manager', re: /\bassistant manager\b/ },
  { name: 'Manager', re: /\bmanager\b/ },
  { name: 'Quality Auditor', re: /\bquality auditor\b/ },
  { name: 'Store Assistant', re: /\bstore assistant\b/ },
  { name: 'In-Charge', re: /\bin ?charge\b|\bincharge\b/ },
  { name: 'Commander', re: /\bcommander\b/ },
];
const ROLE_RULES_LAST: { name: string; re: RegExp }[] = [
  { name: 'Supervisor', re: /\bsupervisor\b/ },
  { name: 'Scissorman', re: /\bscissor ?man\b/ },
  { name: 'Lay-man', re: /\blay ?man\b/ },
  { name: 'Numberingman', re: /\bnumbering ?man\b/ },
  { name: 'Bundlingman', re: /\bbundling ?man\b/ },
  { name: 'Receiveman', re: /\breceive ?man\b/ },
  { name: 'Tagman', re: /\btag ?man\b/ },
  { name: 'Polyman', re: /\bpoly ?man\b/ },
  { name: 'Spotman', re: /\bspot ?man\b/ },
  { name: 'Loader', re: /\bloader\b/ },
];
const DESIG_RULES: Partial<Record<Department, { name: string; re: RegExp }[]>> = {
  Sewing: [
    { name: 'Line Chief / Supervisor', re: /line chief|supervisor|line leader|line in ?charge/ },
    { name: 'Senior Operator', re: /senior.*operator/ },
    { name: 'Junior Operator', re: /junior.*operator/ },
    { name: 'Assistant Operator', re: /(assistant|helper).*operator|operator.*(assistant|helper)|^(sewing )?(assistant|helper)$/ },
    { name: 'Operator', re: /operator/ },
  ],
  Cutting: [
    { name: 'Senior Cutting Man', re: /senior.*(cutting|cutter)/ },
    { name: 'Junior Cutting Man', re: /junior.*(cutting|cutter)/ },
    { name: 'Assistant Cutting Man', re: /assistant.*(cutting ?man|cutter)/ },
    { name: 'Assistant / Helper (Cutting)', re: /assistant|helper/ },
    { name: 'Cutting Man', re: /cutting|cutter/ },
  ],
  'Quality Assurance': [
    { name: 'Senior Quality Inspector', re: /senior.*(quality|inspector|\bqi\b|\bqc\b|checker)/ },
    { name: 'Junior Quality Inspector', re: /junior.*(quality|inspector|\bqi\b|\bqc\b|checker)/ },
    { name: 'Assistant Quality', re: /assistant|helper/ },
    { name: 'Quality Inspector', re: /inspector|quality|\bqi\b|\bqc\b|\bqa\b|checker/ },
  ],
  Finishing: [
    { name: 'Senior Iron Man', re: /senior.*(iron|press)/ },
    { name: 'Iron Man', re: /iron|press/ },
    { name: 'Packing Man', re: /pack/ },
    { name: 'Folding Man', re: /fold/ },
    { name: 'Junior Finishing Operator', re: /junior/ },
    { name: 'Assistant / Helper (Finishing)', re: /assistant|helper/ },
  ],
  'HR, Admin & Compliance': [
    { name: 'Cleaner', re: /clean|sweeper|janitor/ },
    { name: 'Loader', re: /load/ },
    { name: 'Checker', re: /checker/ },
    { name: 'Security Guard', re: /security|guard|watchman/ },
    { name: 'Office Assistant', re: /office|peon|assistant|attendant/ },
  ],
};
const SERVICE_BRACKETS: { id: string; label: string; test: (y: number) => boolean }[] = [
  { id: 'lt1', label: 'Below 1 yr', test: y => y < 1 },
  { id: '1-3', label: '1 – 3 yrs', test: y => y >= 1 && y < 3 },
  { id: '3-5', label: '3 – 5 yrs', test: y => y >= 3 && y < 5 },
  { id: '5-10', label: '5 – 10 yrs', test: y => y >= 5 && y < 10 },
  { id: '10+', label: '10+ yrs', test: y => y >= 10 },
];
const BUCKETS = 12;
const PAGE_SIZES = [25, 50, 100, 200];
const MATERNITY_DAYS = 112; // 16 weeks — default expected return, editable in the form
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EMPTY_FILTERS: Filters = { q: '', status: '', category: '', department: '', designation: '', gender: '', service: '', grade: '' };

// ---------- Style tokens (Midnight Pro glass; .mp-skin blocks flip to the light skin on every other theme — see index.css) ----------
const CARD = 'mp-skin rounded-2xl border border-slate-700/60 bg-[#131c2e] backdrop-blur-xl';
const INPUT = 'w-full rounded-lg border border-slate-700/60 bg-[#0f172a] px-3 py-2 text-xs text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400/40 disabled:cursor-not-allowed disabled:opacity-60';
const LABEL = 'mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400';
const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/60 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-[#1e293b] disabled:cursor-not-allowed disabled:opacity-40';
const BTN_PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow-[0_0_18px_-4px_rgba(16,185,129,.9)] transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50';
const BTN_AMBER = 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-[0_0_18px_-4px_rgba(245,158,11,.9)] transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50';
const BTN_ACCENT = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40';
const BTN_DANGER = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40';
const TH = 'whitespace-nowrap px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-tight text-slate-300';
const TD = 'whitespace-nowrap border-b border-slate-700/40 px-3 py-2 text-xs text-slate-300';
const STATUS_CLS: Record<Status, string> = {
  Active: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
  'Maternity Leave': 'border-violet-400/30 bg-violet-500/10 text-violet-200',
  Separated: 'border-rose-400/30 bg-rose-500/10 text-rose-300',
};

// ---------- Generic helpers ----------
const pad = (n: number) => String(n).padStart(2, '0');
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => toISO(new Date());
const isoOk = (s: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
};
const parseISO = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDaysISO = (iso: string, days: number) => { const d = parseISO(iso); d.setDate(d.getDate() + days); return toISO(d); };
const diffDays = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
const prettyDate = (iso: string) => (isoOk(iso) ? `${pad(parseISO(iso).getDate())} ${MONTHS[parseISO(iso).getMonth()]} ${parseISO(iso).getFullYear()}` : '—');
const prettyStamp = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const fmtN = (v: number) => (Number.isFinite(v) ? v : 0).toLocaleString('en-US');
const normText = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const idKey = (s: string) => s.trim().toUpperCase();
const cleanId = (v: unknown) => normText(v).replace(/\.0+$/, '');
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const readJSON = (key: string): any => { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch { return null; } };
const writeJSON = (key: string, value: unknown): boolean => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (error) { console.error(`Could not write "${key}" to this device.`, error); return false; }
};
/** Compact device-mirror row: only the lookup fields Gate Pass and the Manpower dashboard read. Full records stay in Firestore. */
const MIRROR_FIELDS = ['empId', 'punchCard', 'name', 'designation', 'department', 'section', 'line', 'grade', 'gender', 'mobile', 'category', 'status', 'separationType', 'separationDate', 'joiningDate'] as const;
const toMirror = (e: Employee) => Object.fromEntries(MIRROR_FIELDS.map(k => [k, e[k]]));
const writeMirror = (key: string, unit: string, savedAt: string, synced: boolean, list: Employee[]): boolean =>
  writeJSON(key, { unit, savedAt, synced, compact: true, employees: list.map(toMirror) });
const naturalCompare =(a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

// ---------- Derived employee values ----------
const calcAge = (dob: string, ref = todayISO()): number | null => {
  if (!isoOk(dob)) return null;
  const b = parseISO(dob), r = parseISO(ref);
  let age = r.getFullYear() - b.getFullYear();
  if (r.getMonth() < b.getMonth() || (r.getMonth() === b.getMonth() && r.getDate() < b.getDate())) age -= 1;
  return age >= 0 && age < 120 ? age : null;
};
const ageOf = (e: Employee): number | null => (isoOk(e.dob) ? calcAge(e.dob) : typeof e.age === 'number' ? e.age : null);
const yearsBetween = (from: string, to: string): number | null => {
  if (!isoOk(from) || !isoOk(to)) return null;
  const days = diffDays(from, to);
  return days < 0 ? null : days / 365.25;
};
const serviceEndOf = (e: Employee) => (e.status === 'Separated' && isoOk(e.separationDate) ? e.separationDate : todayISO());
const serviceOf = (e: Employee): number | null => yearsBetween(e.joiningDate, serviceEndOf(e));
const fmtService = (y: number | null) => (y === null ? '' : `${y.toFixed(1)} yrs`);
const fmtAge = (a: number | null) => (a === null ? '—' : `${a} yrs`);

// ---------- Normalisation (used by import, forms and loading from storage) ----------
const normGender = (raw: unknown): Gender => {
  const t = normText(raw).toLowerCase().replace(/\.$/, '');
  if (!t) return '';
  if (/^(f|female|woman|girl|w|ms|mrs|miss)$|^fem/.test(t)) return 'Female';
  if (/^(m|male|man|boy|mr)$|^mal/.test(t)) return 'Male';
  return '';
};
const normDepartment = (rawDept: unknown, rawDesig: unknown): Department => {
  const probe = (t: string): Department | null => {
    if (!t) return null;
    const exact = DEPARTMENTS.find(d => d.toLowerCase() === t);
    if (exact) return exact;
    if (/^assurance\b/.test(t)) return 'Assurance';
    if (/sew|stitch|assembly/.test(t)) return 'Sewing';
    if (/cut|spread/.test(t)) return 'Cutting';
    if (/quality|\bq\.?c\b|\bq\.?a\b|\bqi\b|inspect/.test(t)) return 'Quality Assurance';
    if (/finish|iron|press|pack|fold|poly/.test(t)) return 'Finishing';
    if (/mainten|\bmnt\b|mechanic|electric/.test(t)) return 'Maintenance';
    if (/store|warehouse|inventory|material/.test(t)) return 'Store & Material Control';
    if (/\bie\b|industrial|\bpla\b|plan/.test(t)) return 'Industrial Engineering';
    if (/engineer|project|\bepm\b/.test(t)) return 'Engineering & Project Management';
    if (/learning|training|\bl ?& ?d\b/.test(t)) return 'Learning & Development';
    if (/product dev|\bpdc\b|merchandis|\bmcd\b/.test(t)) return 'Product Development Center';
    if (/financ|account|\bfin\b|treasury/.test(t)) return 'Finance & Accounts';
    if (/\bict\b|\bit\b|information tech|software|network|computer/.test(t)) return 'ICT';
    if (/operation|\bop\b/.test(t)) return 'Operation';
    if (/\bhr\b|human|admin|security|clean|welfare|complian|canteen|medical|transport|load/.test(t)) return 'HR, Admin & Compliance';
    return null;
  };
  const d = normText(rawDept).toLowerCase();
  if (d) return probe(d) || 'Others';
  return probe(normText(rawDesig).toLowerCase()) || 'Others';
};
const ruleText = (raw: string) => raw.toLowerCase()
  .replace(/\bsr\b\.?/g, 'senior').replace(/\bjr\b\.?/g, 'junior').replace(/\basst\b\.?/g, 'assistant')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Maps free-text designations onto the normalised list: named roles first, then the department rules, then cross-department worker titles; anything unmatched is kept as typed. */
const canonDesignation = (dept: Department, raw: unknown): string => {
  const t = normText(raw);
  if (!t) return '';
  const list = DEPT_DESIGNATIONS[dept];
  const exact = list?.find(n => n.toLowerCase() === t.toLowerCase());
  if (exact) return exact;
  const dn = ruleText(t);
  for (const r of [...ROLE_RULES_FIRST, ...(DESIG_RULES[dept] || []), ...ROLE_RULES_LAST]) if (r.re.test(dn)) return r.name;
  return t;
};
/** Matrix bucket of an employee: its normalised designation, so every designation on file shows as its own chip (no generic "Others" bucket). */
const desigBucket = (e: Employee): string => e.designation || 'Not specified';
const inferCategory = (dept: Department, designation: string): Category => {
  const list = DEPT_DESIGNATIONS[dept];
  if (list?.includes(designation)) return NON_MGT_DESIGNATIONS.includes(designation) ? 'Non-Management Staff' : 'Worker';
  const dn = ruleText(designation);
  if (/\b(manager|officer|executive|engineer|director|head|gm|agm|dgm|merchandiser|accountant|consultant|coordinator)\b/.test(dn)) return 'Management Staff';
  if (/supervisor|line chief|chief|in ?charge|clerk|keeper|secretary|data entry|cashier|nurse|technician|mechanic|electrician|staff|trainer|commander|auditor/.test(dn)) return 'Non-Management Staff';
  return 'Worker';
};
/** Current Salary as a number; null when blank / not a number. */
const salaryOf = (raw: unknown): number | null => {
  const t = normText(raw).replace(/[,৳\s]|tk\.?|bdt/gi, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const normSalary = (raw: unknown): string => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? String(Math.round(raw * 100) / 100) : '';
  const n = salaryOf(raw);
  return n === null ? normText(raw) : String(Math.round(n * 100) / 100);
};
/**
 * Staff Category code of the HRMS file: MS / Management Staff, NMS / Non-Management Staff / Non Management Staff, Worker.
 * Any other text returns null, so the designation and Current Salary rule decides instead.
 */
const staffCodeOf = (raw: unknown): Category | null => {
  const t = ruleText(String(raw ?? ''));
  if (/^(ms|management staff)$/.test(t)) return 'Management Staff';
  if (/^(nms|non management staff|non management)$/.test(t)) return 'Non-Management Staff';
  if (/^workers?$/.test(t)) return 'Worker';
  return null;
};
/**
 * Management / Non-Management / Worker. The HRMS Staff Category (MS, NMS, Worker) is the primary source of truth.
 * Only a blank Staff Category falls back to the designation and Current Salary: staff designations with Current Salary 0 (or blank) are
 * Management Staff, above 0 are Non-Management Staff; every other row is Worker.
 */
const classifyEmployee = (e: Pick<Employee, 'designation' | 'hrmsCategory' | 'currentSalary' | 'department'>): Category => {
  const code = staffCodeOf(e.hrmsCategory);
  if (code) return code;
  if (inferCategory(e.department, normText(e.designation)) === 'Worker') return 'Worker';
  const salary = salaryOf(e.currentSalary) ?? 0;
  if (salary === 0) return 'Management Staff';
  return salary > 0 ? 'Non-Management Staff' : 'Worker';
};
const inferSepType = (raw: string): string => {
  const t = raw.toLowerCase();
  const table: [RegExp, string][] = [
    [/resign/, SEPARATION_TYPES[0]], [/abscond|absent|lefty|unauthori|absence/, SEPARATION_TYPES[1]], [/terminat/, SEPARATION_TYPES[2]],
    [/discharg/, SEPARATION_TYPES[3]], [/dismiss/, SEPARATION_TYPES[4]], [/death|dead|expire|died/, SEPARATION_TYPES[5]],
    [/retrench/, SEPARATION_TYPES[6]], [/retire/, SEPARATION_TYPES[7]], [/remov/, SEPARATION_TYPES[8]],
  ];
  for (const [re, label] of table) if (re.test(t)) return label;
  return '';
};
const normSepType = (raw: unknown): string => {
  const t = normText(raw);
  if (!t) return '';
  return SEPARATION_TYPES.find(s => s.toLowerCase() === t.toLowerCase()) || inferSepType(t) || (/other/i.test(t) ? 'Others' : '');
};
const normStatus = (raw: unknown): { status: Status; type: string } | null => {
  const t = normText(raw).toLowerCase();
  if (!t) return null;
  if (/matern/.test(t)) return { status: 'Maternity Leave', type: '' };
  if (/sepa|left|resign|terminat|discharg|dismiss|death|dead|expire|retrench|retire|remov|abscond|absent|inactive|exit/.test(t)) return { status: 'Separated', type: inferSepType(t) };
  if (/active|working|regular|on ?roll|current/.test(t)) return { status: 'Active', type: '' };
  return null;
};
/** Identity-like cell (NID, TIN, account no, any extra column) as text: large Excel numbers stay full-length instead of turning into 1.2e+16. */
const idText = (v: unknown): string => {
  if (typeof v === 'number') return Number.isFinite(v) ? v.toLocaleString('fullwide', { useGrouping: false, maximumFractionDigits: 6 }) : '';
  return normText(v).replace(/^(\d+)\.0+$/, '$1');
};
/** Phone / mobile / emergency numbers: strips spaces and dashes and restores the leading 0 Excel drops (1705472581 -> 01705472581). */
const normMobile = (raw: unknown): string => {
  let t = normText(raw).replace(/\.0+$/, '');
  if (/^[+\d][\d\s-]*$/.test(t)) t = t.replace(/[\s-]+/g, '');
  return /^1\d{9}$/.test(t) ? `0${t}` : t;
};
/** Grade codes such as W-1…W-4 / E-1…E-4: "w1", "W 2" and "e-3" all become W-1, W-2, E-3. */
const normGrade = (raw: unknown): string => {
  const t = normText(raw).toUpperCase();
  const m = /^([A-Z]{1,3})[\s-]*(\d{1,2})$/.exec(t);
  return m ? `${m[1]}-${Number(m[2])}` : t;
};
const normBlood = (raw: unknown): string => {
  const t = normText(raw).toUpperCase().replace(/\s+/g, '');
  const m = /^(AB|A|B|O)(\+|-|POSITIVE|NEGATIVE|POS|NEG)?$/.exec(t);
  if (!m) return normText(raw).toUpperCase();
  return `${m[1]}${m[2] ? (/^(\+|POS)/.test(m[2]) ? '+' : '-') : ''}`;
};
/** Department from the first recognisable of Department / Section / SubSection, falling back to the designation. */
const normDepartmentMulti = (cands: unknown[], rawDesig: unknown): Department => {
  for (const c of cands) {
    if (!normText(c)) continue;
    const d = normDepartment(c, '');
    if (d !== 'Others') return d;
  }
  return normDepartment('', rawDesig);
};
/** Accepts ISO, dd/mm/yyyy, dd-mm-yyyy, dd-MMM-yyyy, "MMM dd, yyyy", JS dates and Excel serial numbers. Returns ISO or ''. */
const parseDateLoose = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : toISO(v);
  const fromSerial = (n: number) => {
    if (!(n > 59 && n < 80000)) return '';
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
    const iso = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    return isoOk(iso) ? iso : '';
  };
  if (typeof v === 'number') return fromSerial(v);
  const s = normText(v);
  if (!s) return '';
  if (/^\d{5}$/.test(s)) return fromSerial(Number(s));
  const yearOf = (y: string) => { const n = Number(y); return y.length === 4 ? n : n <= (new Date().getFullYear() % 100) + 1 ? 2000 + n : 1900 + n; };
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) { const iso = `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`; return isoOk(iso) ? iso : ''; }
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(s);
  if (m) { const iso = `${yearOf(m[3])}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`; return isoOk(iso) ? iso : ''; }
  const mon = (t: string) => MONTHS.findIndex(x => x.toLowerCase() === t.slice(0, 3).toLowerCase()) + 1;
  m = /^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]*(\d{2}|\d{4})$/.exec(s);
  if (m && mon(m[2])) { const iso = `${yearOf(m[3])}-${pad(mon(m[2]))}-${pad(Number(m[1]))}`; return isoOk(iso) ? iso : ''; }
  m = /^([A-Za-z]{3,9})[-/. ]+(\d{1,2})[,\s/.-]+(\d{4})$/.exec(s);
  if (m && mon(m[1])) { const iso = `${m[3]}-${pad(mon(m[1]))}-${pad(Number(m[2]))}`; return isoOk(iso) ? iso : ''; }
  return '';
};

const blankEmployee = (id: string): Employee => ({
  empId: id, name: '', category: 'Worker', department: 'Others', designation: '', gender: '', mobile: '',
  emergencyPhone: '', punchCard: '', grade: '', bloodGroup: '', line: '', section: '', subSection: '', education: '', confirmationDate: '',
  joiningDate: '', dob: '', age: null, serviceYears: '',
  status: 'Active', separationType: '', separationDate: '', separationRemarks: '', absentFrom: '', maternityStartDate: '', maternityExpectedReturn: '',
  currentSalary: '', nid: '', tin: '', bankAccount: '', mobileAccount: '', address: '', permanentAddress: '', shift: '', religion: '', maritalStatus: '',
  hrmsCategory: '', extraFields: {},
});
const normExtras = (raw: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const key = normText(k), val = normText(v);
      if (key && val) out[key] = val;
    }
  }
  return out;
};
/** Rebuilds an employee with a fixed key order and valid enumerations (storage, Firestore and the import all pass through here). */
const normEmp = (raw: any): Employee | null => {
  const id = cleanId(raw?.empId);
  if (!id) return null;
  const dept: Department = DEPARTMENTS.includes(raw?.department) ? raw.department : normDepartment(raw?.department, raw?.designation);
  const age = typeof raw?.age === 'number' && Number.isFinite(raw.age) ? raw.age : null;
  return {
    empId: id,
    name: normText(raw?.name),
    category: CATEGORIES.includes(raw?.category) ? raw.category : inferCategory(dept, normText(raw?.designation)),
    department: dept,
    designation: normText(raw?.designation),
    gender: raw?.gender === 'Male' || raw?.gender === 'Female' ? raw.gender : '',
    mobile: normText(raw?.mobile),
    emergencyPhone: normText(raw?.emergencyPhone),
    punchCard: normText(raw?.punchCard),
    grade: normText(raw?.grade),
    bloodGroup: normText(raw?.bloodGroup),
    line: normText(raw?.line),
    section: normText(raw?.section),
    subSection: normText(raw?.subSection),
    education: normText(raw?.education),
    confirmationDate: isoOk(raw?.confirmationDate) ? raw.confirmationDate : '',
    joiningDate: isoOk(raw?.joiningDate) ? raw.joiningDate : '',
    dob: isoOk(raw?.dob) ? raw.dob : '',
    age,
    serviceYears: normText(raw?.serviceYears),
    status: STATUSES.includes(raw?.status) ? raw.status : 'Active',
    separationType: normText(raw?.separationType),
    separationDate: isoOk(raw?.separationDate) ? raw.separationDate : '',
    separationRemarks: normText(raw?.separationRemarks),
    absentFrom: isoOk(raw?.absentFrom) ? raw.absentFrom : '',
    maternityStartDate: isoOk(raw?.maternityStartDate) ? raw.maternityStartDate : '',
    maternityExpectedReturn: isoOk(raw?.maternityExpectedReturn) ? raw.maternityExpectedReturn : '',
    currentSalary: normText(raw?.currentSalary),
    nid: normText(raw?.nid),
    tin: normText(raw?.tin),
    bankAccount: normText(raw?.bankAccount),
    mobileAccount: normText(raw?.mobileAccount),
    address: normText(raw?.address),
    permanentAddress: normText(raw?.permanentAddress),
    shift: normText(raw?.shift),
    religion: normText(raw?.religion),
    maritalStatus: normText(raw?.maritalStatus),
    hrmsCategory: normText(raw?.hrmsCategory),
    extraFields: normExtras(raw?.extraFields),
  };
};
/** Refreshes the stored derived values (age / service years) and drops fields that do not apply to the current status. */
const finalizeEmployee = (e: Employee): Employee => {
  const o: Employee = { ...e };
  if (o.status !== 'Separated') { o.separationType = ''; o.separationDate = ''; o.separationRemarks = ''; o.absentFrom = ''; }
  if (o.status !== 'Maternity Leave') { o.maternityStartDate = ''; o.maternityExpectedReturn = ''; }
  o.age = ageOf(o);
  o.serviceYears = fmtService(serviceOf(o));
  return normEmp(o) || o;
};
const DIFF_FIELDS: (keyof Employee)[] = [
  'name', 'category', 'department', 'designation', 'gender', 'mobile', 'emergencyPhone', 'punchCard', 'grade', 'bloodGroup', 'line', 'section', 'subSection',
  'education', 'confirmationDate', 'joiningDate', 'dob', 'status',
  'separationType', 'separationDate', 'separationRemarks', 'absentFrom', 'maternityStartDate', 'maternityExpectedReturn',
  'currentSalary', 'nid', 'tin', 'bankAccount', 'mobileAccount', 'address', 'permanentAddress', 'shift', 'religion', 'maritalStatus', 'hrmsCategory',
];
const diffFields = (a: Employee, b: Employee): string[] => {
  const out = DIFF_FIELDS.filter(k => a[k] !== b[k]) as string[];
  if (JSON.stringify(a.extraFields) !== JSON.stringify(b.extraFields)) out.push('extraFields');
  if (!a.dob && !b.dob && a.age !== b.age) out.push('age');
  return out;
};

// ---------- HRMS import (Excel / CSV) ----------
const FIELD_LABEL: Record<FieldKey, string> = {
  empId: 'Employee ID', name: 'Name', designation: 'Designation', department: 'Department', category: 'Category', gender: 'Gender',
  mobile: 'Mobile / Phone', joiningDate: 'Joining Date', dob: 'DOB', age: 'Age', status: 'Status', separationType: 'Separation Type',
  separationDate: 'Separation Date', separationRemarks: 'Separation Remarks', absentFrom: 'Absent From', maternityStartDate: 'Maternity Start', maternityExpectedReturn: 'Maternity Return',
  punchCard: 'Punch Card', emergencyPhone: 'Emergency Phone', grade: 'Grade', bloodGroup: 'Blood Group', line: 'Line', section: 'Section', subSection: 'SubSection',
  education: 'Education', confirmationDate: 'Confirmation Date', separated: 'Separated', salutation: 'Salutation (gender fallback only)',
  currentSalary: 'Current Salary', nid: 'National ID', tin: 'TIN', bankAccount: 'Bank Account No', mobileAccount: 'Mobile A/C No',
  address: 'Present Address', permanentAddress: 'Permanent Address', shift: 'Shift', religion: 'Religion', maritalStatus: 'Marital Status',
};
const FIELD_ALIASES: [FieldKey, string[]][] = [
  ['empId', ['id', 'empid', 'employeeid', 'employeeidno', 'empidno', 'idnumber', 'employeeno', 'employeenumber', 'empnumber', 'employeecode', 'empcode', 'empno', 'idno', 'staffid', 'workerid', 'payrollid', 'code']],
  ['name', ['name', 'employee', 'employeename', 'empname', 'fullname', 'staffname', 'workername']],
  ['designation', ['designation', 'desig', 'position', 'jobtitle', 'post', 'jobposition']],
  ['department', ['department', 'dept', 'departmentsection', 'sectiondepartment', 'deptsection', 'departmentname', 'deptname']],
  ['subSection', ['subsection', 'subsec', 'subsectionname', 'subsecname']],
  ['section', ['section', 'sec', 'sectionname', 'secname']],
  ['category', ['category', 'employeecategory', 'empcategory', 'emptype', 'employeetype', 'stafftype', 'workertype', 'staffcategory', 'type']],
  ['line', ['line', 'lineno', 'linename', 'linenumber', 'lineid', 'sewingline']],
  ['grade', ['grade', 'grd', 'empgrade', 'gradecode', 'employeegrade', 'gradelevel']],
  ['punchCard', ['punchcard', 'punchcardno', 'punchcardnumber', 'punch', 'punchno', 'punchid', 'card', 'cardno', 'cardnumber', 'cardid', 'attendancecard']],
  ['bloodGroup', ['bloodgroup', 'blood', 'bg', 'bloodgrp', 'bloodgroupname']],
  ['education', ['education', 'qualification', 'educationalqualification', 'educationqualification', 'eduqualification', 'lasteducation']],
  ['confirmationDate', ['confirmationdate', 'confirmdate', 'confirmation', 'dateofconfirmation']],
  ['gender', ['gender', 'sex']],
  ['salutation', ['salutation', 'title', 'prefix']],
  ['emergencyPhone', ['emergencyphone', 'emergencycontact', 'emergencyphoneno', 'emergencymobile', 'emergencycontactno', 'emergencyno', 'emergencynumber', 'emergencycontactnumber']],
  ['mobile', ['mobile', 'mobileno', 'mobilenumber', 'phone', 'phoneno', 'phonenumber', 'contact', 'contactno', 'cell', 'cellno', 'cellmobile', 'mobilecell', 'mobilephone']],
  ['joiningDate', ['joiningdate', 'joindate', 'dateofjoining', 'doj', 'joining', 'dateofjoin', 'joiningdt']],
  ['dob', ['dob', 'dateofbirth', 'birthdate', 'dobage', 'dateofbirthage', 'birthday']],
  ['age', ['age', 'empage', 'ageyears']],
  ['status', ['status', 'empstatus', 'employeestatus', 'activestatus', 'currentstatus']],
  ['separated', ['separated', 'separationflag', 'isseparated', 'left']],
  ['separationType', ['separationtype', 'leftreason', 'reasonofleaving', 'separationreason', 'exittype']],
  ['separationDate', ['separationdate', 'leftdate', 'resigndate', 'dateofseparation', 'lastworkingday', 'lwd', 'dateofleaving', 'exitdate']],
  ['separationRemarks', ['separationremarks', 'remarks', 'remark', 'separationremark']],
  ['maternityStartDate', ['maternitystartdate', 'maternityleavestart', 'leavestartdate', 'maternitystart']],
  ['maternityExpectedReturn', ['maternityexpectedreturn', 'expectedreturndate', 'expectedreturn', 'maternityreturndate', 'maternityend']],
  ['currentSalary', ['currentsalary', 'salary', 'presentsalary', 'monthlysalary', 'salaryamount']],
  ['nid', ['nationalid', 'nationalidno', 'nationalidnumber', 'nid', 'nidno', 'nidnumber']],
  ['tin', ['tin', 'tinno', 'tinnumber']],
  ['bankAccount', ['bankaccountno', 'bankaccount', 'bankaccountnumber', 'bankacno', 'bankac', 'accountno', 'acno']],
  ['mobileAccount', ['mobileacno', 'mobileaccountno', 'mobileaccount', 'mobileac', 'mobileacc', 'mobilebankingno', 'mobilebankingaccount']],
  ['address', ['presentaddress', 'presentadd', 'currentaddress', 'address']],
  ['permanentAddress', ['permanentaddress', 'permanentadd', 'parmanentaddress']],
  ['shift', ['shift', 'shiftname', 'shifttype']],
  ['religion', ['religion']],
  ['maritalStatus', ['maritalstatus', 'marital', 'marriagestatus']],
];
const FIELD_FUZZY: [FieldKey, (k: string) => boolean][] = [
  ['currentSalary', k => /^(current|present)?salary$/.test(k)],
  ['nid', k => /nationalid|^nid/.test(k)],
  ['tin', k => /^tin(no|number)?$/.test(k)],
  ['mobileAccount', k => /mobile(ac|acc|account|banking)|bkashno|nagadno|rocketno/.test(k)],
  ['bankAccount', k => /bank(ac|account)|^(ac|acc|account)(no|number)$/.test(k)],
  ['permanentAddress', k => /perman.*add|parman.*add/.test(k)],
  ['address', k => /present.*add|current.*add|^address/.test(k)],
  ['maritalStatus', k => /marital/.test(k)],
  ['shift', k => /^shift/.test(k)],
  ['religion', k => /religion/.test(k)],
  ['emergencyPhone', k => /emergency|alternat/.test(k)],
  ['separationDate', k => /(separat|left|resign|leaving|exit).*date|date.*(separat|leaving|exit)/.test(k)],
  ['confirmationDate', k => /confirm/.test(k)],
  ['dob', k => /birth|dob/.test(k)],
  ['joiningDate', k => /join|doj/.test(k)],
  ['punchCard', k => /punch|attendancecard/.test(k)],
  ['mobile', k => /mobile|phone|contact|cell/.test(k)],
  ['designation', k => /desig|position|jobtitle/.test(k)],
  ['subSection', k => /subsec/.test(k)],
  ['department', k => /dept|department/.test(k)],
  ['section', k => /^sec|section/.test(k)],
  ['line', k => /^line(no|name|number|id)?$/.test(k)],
  ['grade', k => /grade|^grd/.test(k)],
  ['bloodGroup', k => /blood/.test(k)],
  ['education', k => /educat|qualif/.test(k)],
  ['gender', k => /gender|^sex/.test(k)],
  ['salutation', k => /salutation/.test(k)],
  ['status', k => /status/.test(k)],
  ['category', k => /categ/.test(k)],
  ['empId', k => /^(emp|employee|staff|worker|payroll)(id|no|number|code)$/.test(k) || /^(emp|employee|staff|worker).*(id|no|code)$/.test(k)],
  ['name', k => /name/.test(k) && !/father|mother|spouse|husband|nick|company|unit|dept|department|section|designation|line/.test(k)],
];
const hkey = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
type HeaderMap = Partial<Record<FieldKey, number>>;
/** Only garbled Bijoy-Bangla headers (any non-ASCII character) are skipped; every other HRMS column is imported. */
// Line breaks inside a header ("Absent\nFrom") are normalised to a space first, so they are not mistaken for non-ASCII text.
const isExcludedHeader = (raw: unknown): boolean => /[^\x20-\x7E]/.test(String(raw ?? '').replace(/\s+/g, ' '));
/** Identity / pay / banking headers: still imported, but their values are never sent to the AI column matcher. */
const isSensitiveHeader = (raw: unknown): boolean =>
  /nationalid|^nid|bank|account|salary|^tin$|^tin(no|number)|mobileac|acno|accno|wage|gross|passport|bkash|nagad|address/.test(hkey(raw));
const mapHeaderRow = (cells: any[]): HeaderMap => {
  const map: HeaderMap = {};
  const usedCols = new Set<number>();
  const keys = cells.map((c, i) => { if (isExcludedHeader(c)) { usedCols.add(i); return ''; } return hkey(c); });
  keys.forEach((k, i) => {
    if (!k) return;
    for (const [f, aliases] of FIELD_ALIASES) {
      if (map[f] === undefined && aliases.includes(k)) { map[f] = i; usedCols.add(i); break; }
    }
  });
  keys.forEach((k, i) => {
    if (!k || usedCols.has(i)) return;
    for (const [f, test] of FIELD_FUZZY) {
      if (map[f] === undefined && test(k)) { map[f] = i; usedCols.add(i); break; }
    }
  });
  // A file that only has a "Card No" column uses it as the employee ID.
  if (map.empId === undefined && map.punchCard !== undefined) map.empId = map.punchCard;
  return map;
};
const REQUIRED_FIELDS: FieldKey[] = ['empId', 'name'];
const missingRequired = (map: HeaderMap) => REQUIRED_FIELDS.filter(f => map[f] === undefined);

interface ParsedRow {
  rowNo: number; id: string; name: string; rawDesig: string; rawDept: string; rawSection: string; rawSubSection: string; rawCategory: string; gender: Gender; mobile: string;
  emergency: string; punchCard: string; grade: string; bloodGroup: string; line: string; education: string; confirmDate: string;
  joining: string; dob: string; age: number | null | undefined; status: { status: Status; type: string } | null;
  sepType: string; sepDate: string; sepRemarks: string; matStart: string; matReturn: string; issues: string[];
  currentSalary: string; nid: string; tin: string; bankAccount: string; mobileAccount: string; address: string; permanentAddress: string;
  shift: string; religion: string; maritalStatus: string; hasSalaryCol: boolean; extras: Record<string, string>;
}
interface ImportScan { fileName: string; rows: any[][]; headerIdx: number; map: HeaderMap; }
interface ImportPreview {
  fileName: string;
  mapped: { field: FieldKey; header: string }[];
  unmapped: string[];
  excluded: string[];
  parsed: ParsedRow[];
  rows: { rowNo: number; kind: 'new' | 'update' | 'unchanged'; emp: Employee; changed: string[] }[];
  invalid: { rowNo: number; reason: string }[];
  stats: { total: number; newCount: number; updated: number; unchanged: number; invalid: number; duplicates: number; noGender: number; badDates: number };
}

/** Folds one parsed HRMS row into an existing employee (or a brand-new record). Only values present in the file overwrite stored ones. */
const mergeRow = (ex: Employee | undefined, p: ParsedRow): Employee => {
  const e: Employee = ex ? { ...ex, extraFields: { ...ex.extraFields } } : blankEmployee(p.id);
  if (p.name) e.name = p.name;
  const dept: Department = p.rawDept || p.rawSection || p.rawSubSection ? normDepartmentMulti([p.rawDept, p.rawSection, p.rawSubSection], p.rawDesig) : ex ? ex.department : normDepartment('', p.rawDesig);
  e.department = dept;
  if (p.rawDesig) e.designation = canonDesignation(dept, p.rawDesig);
  if (p.rawCategory) e.hrmsCategory = p.rawCategory;
  if (p.currentSalary) e.currentSalary = p.currentSalary;
  // Category is derived from staff category + designation + Current Salary every time the file carries any of those inputs.
  if (!ex || p.rawCategory || p.rawDesig || p.hasSalaryCol) e.category = classifyEmployee(e);
  if (p.gender) e.gender = p.gender;
  if (p.mobile) e.mobile = p.mobile;
  if (p.emergency) e.emergencyPhone = p.emergency;
  if (p.punchCard) e.punchCard = p.punchCard;
  if (p.grade) e.grade = p.grade;
  if (p.bloodGroup) e.bloodGroup = p.bloodGroup;
  if (p.line) e.line = p.line;
  if (p.rawSection) e.section = p.rawSection;
  if (p.rawSubSection) e.subSection = p.rawSubSection;
  if (p.education) e.education = p.education;
  if (p.nid) e.nid = p.nid;
  if (p.tin) e.tin = p.tin;
  if (p.bankAccount) e.bankAccount = p.bankAccount;
  if (p.mobileAccount) e.mobileAccount = p.mobileAccount;
  if (p.address) e.address = p.address;
  if (p.permanentAddress) e.permanentAddress = p.permanentAddress;
  if (p.shift) e.shift = p.shift;
  if (p.religion) e.religion = p.religion;
  if (p.maritalStatus) e.maritalStatus = p.maritalStatus;
  Object.assign(e.extraFields, p.extras);
  if (p.confirmDate) e.confirmationDate = p.confirmDate;
  if (p.joining) e.joiningDate = p.joining;
  if (p.dob) e.dob = p.dob;
  if (p.age !== undefined && p.age !== null && !e.dob) e.age = p.age;
  const status: Status | null = p.status ? p.status.status : p.sepDate ? 'Separated' : p.matStart ? 'Maternity Leave' : null;
  // A plain "Active" row never pulls someone out of Maternity Leave / Separated — those are changed through their own entries.
  if (status === 'Active') { if (!ex || e.status === 'Active') e.status = 'Active'; }
  else if (status === 'Maternity Leave') {
    e.status = status;
    e.maternityStartDate = p.matStart || e.maternityStartDate;
    e.maternityExpectedReturn = p.matReturn || e.maternityExpectedReturn || (e.maternityStartDate ? addDaysISO(e.maternityStartDate, MATERNITY_DAYS) : '');
  } else if (status === 'Separated') {
    e.status = status;
    e.separationType = p.sepType || (p.status && p.status.type) || e.separationType;
    e.separationDate = p.sepDate || e.separationDate;
    e.separationRemarks = p.sepRemarks || e.separationRemarks;
  } else {
    if (e.status === 'Separated') {
      if (p.sepType) e.separationType = p.sepType;
      if (p.sepRemarks) e.separationRemarks = p.sepRemarks;
    }
    if (e.status === 'Maternity Leave') {
      if (p.matReturn) e.maternityExpectedReturn = p.matReturn;
    }
  }
  return finalizeEmployee(e);
};

const sheetRows = (wb: XLSX.WorkBook, sheetName: string): any[][] => {
  const ws = wb.Sheets[sheetName];
  return ws ? XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, raw: true, defval: '' }) : [];
};
/** First row (within the top 25) that looks like a header: several filled, mostly non-numeric cells. */
const guessHeaderRow = (rows: any[][]): number => {
  for (let i = 0; i < Math.min(rows.length, 25); i += 1) {
    const filled = (rows[i] || []).filter(c => normText(c) !== '');
    if (filled.length >= 3 && filled.filter(c => typeof c === 'string' && !/^[\d.\s/-]+$/.test(c)).length >= filled.length * 0.6) return i;
  }
  return 0;
};
/**
 * Finds the header row (it may sit below title / blank rows and on any sheet) and maps its columns with the fuzzy header detector.
 * The best row wins: the one that maps both Employee ID and Name, then the one that maps the most fields.
 */
const scanWorkbook = (wb: XLSX.WorkBook, fileName: string): ImportScan => {
  if (!wb.SheetNames.length) throw new Error('The file has no sheets.');
  let best: (ImportScan & { score: number }) | null = null;
  for (const sheetName of wb.SheetNames) {
    const rows = sheetRows(wb, sheetName);
    for (let i = 0; i < Math.min(rows.length, 25); i += 1) {
      const map = mapHeaderRow(rows[i] || []);
      const score = Object.keys(map).length + (map.empId !== undefined && map.name !== undefined ? 100 : 0);
      if (score > 0 && (!best || score > best.score)) best = { fileName, rows, headerIdx: i, map, score };
    }
  }
  if (best) return { fileName: best.fileName, rows: best.rows, headerIdx: best.headerIdx, map: best.map };
  const rows = sheetRows(wb, wb.SheetNames[0]);
  if (!rows.length) throw new Error('The first sheet is empty.');
  return { fileName, rows, headerIdx: guessHeaderRow(rows), map: {} };
};

const AI_FIELD_HELP =
  'empId (employee ID / ID No / Emp ID; use a Card No column only when no other ID exists), name, designation, department, section (Sec), subSection, '
  + 'category (staff category: Management / Non-Management / Worker), gender (Sex; Male/Female), mobile (phone / cell / mobile), emergencyPhone, punchCard (attendance card), '
  + 'grade (W-1…W-4, E-1…E-4), bloodGroup, line (sewing line), education, joiningDate (DOJ), confirmationDate, dob (date of birth; may hold age), age, status, '
  + 'separated (separated flag or date), separationType, separationDate, separationRemarks, maternityStartDate, maternityExpectedReturn, salutation, '
  + 'currentSalary, nid (national ID), tin, bankAccount, mobileAccount (bKash / Nagad no), address (present), permanentAddress, shift, religion, maritalStatus';
/**
 * "Smart AI Column Match": sends ONLY the header row plus two sample rows (identity / pay / banking columns blanked out) to /api/gemini-chat
 * and returns the heuristic map extended with the AI's answer. Heuristic matches are never overridden.
 */
const aiMatchColumns = async (scan: ImportScan): Promise<HeaderMap> => {
  const header = scan.rows[scan.headerIdx] || [];
  const blocked = new Set<number>();
  header.forEach((h, i) => { if (isExcludedHeader(h) || isSensitiveHeader(h)) blocked.add(i); });
  const samples = scan.rows.slice(scan.headerIdx + 1).filter(r => (r || []).some(c => normText(c) !== '')).slice(0, 2);
  const clean = (r: any[]) => header.map((_, i) => (blocked.has(i) ? '' : normText(r?.[i]).slice(0, 60)));
  const prompt = [
    'Map the columns of a garment-factory HRMS employee spreadsheet onto database fields.',
    `Allowed field keys: ${AI_FIELD_HELP}.`,
    'Rules: answer per column INDEX (0-based); use each field key at most once; use null for any column that matches no field, including columns whose header is "(ignored)".',
    'Reply with ONLY this JSON, no prose: {"mapping": {"0": "empId", "1": null, "2": "name"}} covering every column index.',
    `Header row: ${JSON.stringify(header.map((h, i) => (blocked.has(i) ? '(ignored)' : normText(h).slice(0, 60))))}`,
    ...samples.map((r, i) => `Sample row ${i + 1}: ${JSON.stringify(clean(r))}`),
  ].join('\n');
  const response = await fetch('/api/gemini-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task: 'map_hrms_columns', prompt, systemInstruction: 'You are a precise data-mapping assistant. Output valid JSON only.' }),
  });
  const result = await response.json().catch(() => ({})) as { reply?: string; error?: string };
  if (!response.ok) throw new Error(result.error || `AI request failed (${response.status}).`);
  const json = /\{[\s\S]*\}/.exec(String(result.reply || ''));
  if (!json) throw new Error('The AI service returned no mapping.');
  let parsed: any;
  try { parsed = JSON.parse(json[0]); } catch { throw new Error('The AI mapping could not be read.'); }
  const answer = parsed && typeof parsed.mapping === 'object' && parsed.mapping ? parsed.mapping : parsed;
  const map: HeaderMap = { ...scan.map };
  const usedCols = new Set<number>(Object.values(map) as number[]);
  for (const [idx, field] of Object.entries(answer || {})) {
    const col = Number(idx);
    const key = field as FieldKey;
    if (!Number.isInteger(col) || col < 0 || col >= header.length || blocked.has(col) || usedCols.has(col)) continue;
    if (typeof field !== 'string' || !(key in FIELD_LABEL) || map[key] !== undefined) continue;
    map[key] = col;
    usedCols.add(col);
  }
  return map;
};

const buildPreview = (scan: ImportScan, existing: Employee[]): ImportPreview => {
  const { rows, headerIdx, map, fileName } = scan;
  const headerCells = rows[headerIdx] || [];
  const mapped = (Object.keys(map) as FieldKey[]).map(field => ({ field, header: normText(headerCells[map[field] as number]) }));
  const mappedCols = new Set(Object.values(map) as number[]);
  const excluded = headerCells.map(h => (isExcludedHeader(h) ? normText(h) || '(garbled header)' : '')).filter(Boolean);
  // "Unit" is implied by the selected unit and "Experience…" is recalculated from the joining date, so neither is kept as an extra column.
  // Every other column the detector did not map is stored per employee in `extraFields`.
  const extraCols: { col: number; key: string }[] = [];
  const usedKeys = new Set<string>();
  headerCells.forEach((h, i) => {
    const label = normText(h);
    if (!label || mappedCols.has(i) || isExcludedHeader(h) || /^(unit|experience|sl|sno|serial)/.test(hkey(h))) return;
    let key = label.slice(0, 80);
    if (usedKeys.has(key)) key = `${key} (${i + 1})`;
    usedKeys.add(key);
    extraCols.push({ col: i, key });
  });
  const unmapped = extraCols.map(c => c.key);

  const cell = (row: any[], f: FieldKey): any => (map[f] === undefined ? undefined : row[map[f] as number]);
  const parsed: ParsedRow[] = [];
  const invalid: ImportPreview['invalid'] = [];
  let noGender = 0, badDates = 0;
  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const row = rows[i] || [];
    if (row.every(c => normText(c) === '')) continue;
    const rowNo = i + 1;
    const id = cleanId(cell(row, 'empId'));
    const name = normText(cell(row, 'name'));
    if (!id) { invalid.push({ rowNo, reason: 'Missing Employee ID' }); continue; }
    if (!name) { invalid.push({ rowNo, reason: `ID ${id}: missing Name` }); continue; }
    const issues: string[] = [];
    const dateField = (f: FieldKey, label: string): string => {
      const raw = cell(row, f);
      if (raw === undefined || normText(raw) === '') return '';
      const iso = parseDateLoose(raw);
      if (!iso) { issues.push(`${label} "${normText(raw)}" not understood`); badDates += 1; }
      return iso;
    };
    // The "DOB/Age" column may hold either a date or a plain age in years.
    const rawDob = cell(row, 'dob');
    let dob = '';
    let age: number | null | undefined;
    if (typeof rawDob === 'number' && rawDob > 0 && rawDob < 120) age = Math.round(rawDob);
    else if (/^\d{1,2}$/.test(normText(rawDob))) age = Number(normText(rawDob));
    else dob = dateField('dob', 'DOB');
    const rawAge = cell(row, 'age');
    if (age === undefined && rawAge !== undefined && /^\d{1,3}(\.0+)?$/.test(normText(rawAge))) age = Math.round(Number(normText(rawAge)));
    // The Gender column is authoritative; the salutation (Mr / Mrs / Ms) is only a fallback when it is blank.
    const gender = normGender(cell(row, 'gender')) || normGender(cell(row, 'salutation'));
    if (!gender) noGender += 1;
    let status = normStatus(normText(cell(row, 'status')));
    let sepDate = dateField('separationDate', 'Separation date');
    const rawSeparated = normText(cell(row, 'separated'));
    if (rawSeparated) {
      const iso = parseDateLoose(cell(row, 'separated'));
      if (iso) { if (!sepDate) sepDate = iso; if (!status) status = { status: 'Separated', type: '' }; }
      else if (/^(y|yes|true|1)$/i.test(rawSeparated)) { if (!status) status = { status: 'Separated', type: '' }; }
      else if (/^(n|no|false|0)$/i.test(rawSeparated)) { if (!status) status = { status: 'Active', type: '' }; }
      else if (!status) status = normStatus(rawSeparated);
    }
    parsed.push({
      rowNo, id, name,
      rawDesig: normText(cell(row, 'designation')), rawDept: normText(cell(row, 'department')), rawSection: normText(cell(row, 'section')),
      rawSubSection: normText(cell(row, 'subSection')), rawCategory: normText(cell(row, 'category')),
      gender, mobile: normMobile(cell(row, 'mobile')), emergency: normMobile(cell(row, 'emergencyPhone')),
      punchCard: cleanId(cell(row, 'punchCard')), grade: normGrade(cell(row, 'grade')), bloodGroup: normBlood(cell(row, 'bloodGroup')),
      line: cleanId(cell(row, 'line')), education: normText(cell(row, 'education')), confirmDate: dateField('confirmationDate', 'Confirmation date'),
      joining: dateField('joiningDate', 'Joining date'), dob, age,
      status, sepType: normSepType(cell(row, 'separationType')),
      sepDate, sepRemarks: normText(cell(row, 'separationRemarks')),
      matStart: dateField('maternityStartDate', 'Maternity start'), matReturn: dateField('maternityExpectedReturn', 'Maternity return'), issues,
      currentSalary: normSalary(cell(row, 'currentSalary') ?? ''), nid: idText(cell(row, 'nid')), tin: idText(cell(row, 'tin')),
      bankAccount: idText(cell(row, 'bankAccount')), mobileAccount: normMobile(idText(cell(row, 'mobileAccount'))),
      address: normText(cell(row, 'address')), permanentAddress: normText(cell(row, 'permanentAddress')),
      shift: normText(cell(row, 'shift')), religion: normText(cell(row, 'religion')), maritalStatus: normText(cell(row, 'maritalStatus')),
      hasSalaryCol: map.currentSalary !== undefined,
      extras: Object.fromEntries(extraCols.map(c => [c.key, idText(row[c.col])] as [string, string]).filter(([, v]) => v !== '')),
    });
  }

  // Dry-run against the current master so the preview shows exactly what the upsert will do.
  const work = new Map(existing.map(e => [idKey(e.empId), e]));
  const seen = new Set<string>();
  const rowsOut: ImportPreview['rows'] = [];
  let duplicates = 0, newCount = 0, updated = 0, unchanged = 0;
  for (const p of parsed) {
    const k = idKey(p.id);
    const ex = work.get(k);
    if (seen.has(k)) duplicates += 1;
    seen.add(k);
    const emp = mergeRow(ex, p);
    const changed = ex ? diffFields(ex, emp) : [];
    const kind = !ex ? 'new' : changed.length ? 'update' : 'unchanged';
    work.set(k, emp);
    rowsOut.push({ rowNo: p.rowNo, kind, emp, changed });
  }
  const finalKinds = new Map<string, 'new' | 'update' | 'unchanged'>();
  rowsOut.forEach(r => {
    const k = idKey(r.emp.empId), prev = finalKinds.get(k);
    finalKinds.set(k, prev === 'new' ? 'new' : prev === 'update' && r.kind === 'unchanged' ? 'update' : r.kind);
  });
  finalKinds.forEach(v => { if (v === 'new') newCount += 1; else if (v === 'update') updated += 1; else unchanged += 1; });
  return {
    fileName, mapped, unmapped, excluded, parsed, rows: rowsOut, invalid,
    stats: { total: parsed.length + invalid.length, newCount, updated, unchanged, invalid: invalid.length, duplicates, noGender, badDates },
  };
};

// ---------- Export / download ----------
const downloadBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
};
// Neutralises spreadsheet formula injection from imported text ("=cmd…", "@…", "-x…") while leaving phone numbers like +8801… intact.
const safeCell = (v: string | number): string | number => (typeof v === 'string' && /^[=@]|^[+-](?![\d\s])/.test(v) ? `'${v}` : v);
const exportTable = (aoa: (string | number)[][], base: string, kind: 'xlsx' | 'csv', sheetName: string) => {
  const safe = aoa.map((row, ri) => (ri === 0 ? row : row.map(safeCell)));
  const ws = XLSX.utils.aoa_to_sheet(safe);
  if (kind === 'csv') {
    downloadBlob(new Blob([`﻿${XLSX.utils.sheet_to_csv(ws)}`], { type: 'text/csv;charset=utf-8' }), `${base}.csv`);
    return;
  }
  ws['!cols'] = aoa[0].map((h, i) => ({ wch: Math.min(40, Math.max(10, String(h).length + 2, ...aoa.slice(1, 60).map(r => String(r[i] ?? '').length + 2))) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${base}.xlsx`);
};
/** Columns the user can tick in the "Export Columns" dropdown; the same selection drives the Excel / CSV download and the Print / PDF view. */
interface ExportCol { id: string; label: string; heads: string[]; get: (e: Employee) => (string | number)[]; def: boolean; gate?: HrFieldKey }
const EXPORT_COLS: ExportCol[] = [
  { id: 'empId', label: 'Employee ID', heads: ['Employee ID'], get: e => [e.empId], def: true },
  { id: 'punchCard', label: 'Punch Card', heads: ['Punch Card'], get: e => [e.punchCard], def: false },
  { id: 'name', label: 'Name', heads: ['Name'], get: e => [e.name], def: true },
  { id: 'category', label: 'Category', heads: ['Category'], get: e => [e.category], def: true },
  { id: 'department', label: 'Department', heads: ['Department'], get: e => [e.department], def: true },
  { id: 'section', label: 'Section', heads: ['Section'], get: e => [e.section], def: false },
  { id: 'designation', label: 'Designation', heads: ['Designation'], get: e => [e.designation], def: true },
  { id: 'grade', label: 'Grade', heads: ['Grade'], get: e => [e.grade], def: true },
  { id: 'line', label: 'Line', heads: ['Line'], get: e => [e.line], def: false },
  { id: 'shift', label: 'Shift', heads: ['Shift'], get: e => [e.shift], def: false },
  { id: 'gender', label: 'Gender', heads: ['Gender'], get: e => [e.gender], def: true },
  { id: 'religion', label: 'Religion', heads: ['Religion'], get: e => [e.religion], def: false },
  { id: 'maritalStatus', label: 'Marital Status', heads: ['Marital Status'], get: e => [e.maritalStatus], def: false },
  { id: 'mobile', label: 'Mobile Number', heads: ['Mobile Number'], get: e => [e.mobile], def: true, gate: 'mobile' },
  { id: 'emergencyPhone', label: 'Emergency Phone', heads: ['Emergency Phone'], get: e => [e.emergencyPhone], def: false, gate: 'emergencyPhone' },
  { id: 'currentSalary', label: 'Current Salary', heads: ['Current Salary'], get: e => [salaryOf(e.currentSalary) ?? ''], def: false, gate: 'currentSalary' },
  { id: 'nid', label: 'National ID (NID)', heads: ['National ID'], get: e => [e.nid], def: false, gate: 'nid' },
  { id: 'tin', label: 'TIN Number', heads: ['TIN'], get: e => [e.tin], def: false, gate: 'tin' },
  { id: 'bankAccount', label: 'Bank Account No', heads: ['Bank Account No'], get: e => [e.bankAccount], def: false, gate: 'bankAccount' },
  { id: 'mobileAccount', label: 'Mobile A/C No', heads: ['Mobile A/C No'], get: e => [e.mobileAccount], def: false, gate: 'mobileAccount' },
  { id: 'address', label: 'Present / Permanent Address', heads: ['Present Address', 'Permanent Address'], get: e => [e.address, e.permanentAddress], def: false, gate: 'address' },
  { id: 'joiningDate', label: 'Joining Date', heads: ['Joining Date'], get: e => [prettyDate(e.joiningDate)], def: true },
  { id: 'service', label: 'Service Year', heads: ['Service Year'], get: e => [fmtService(serviceOf(e))], def: true },
  { id: 'age', label: 'Age', heads: ['Age'], get: e => [ageOf(e) ?? ''], def: true },
  { id: 'bloodGroup', label: 'Blood Group', heads: ['Blood Group'], get: e => [e.bloodGroup], def: false, gate: 'bloodEducation' },
  { id: 'education', label: 'Education', heads: ['Education'], get: e => [e.education], def: false, gate: 'bloodEducation' },
  { id: 'status', label: 'Status', heads: ['Status'], get: e => [e.status], def: true },
  { id: 'separation', label: 'Separation Type & Date', heads: ['Separation Type', 'Separation Date'], get: e => [e.separationType, e.separationDate ? prettyDate(e.separationDate) : ''], def: false },
];
const DEFAULT_EXPORT_COLS = EXPORT_COLS.filter(c => c.def).map(c => c.id);
/** Which privacy switch (if any) controls a free-form extra HRMS column, judged from its header text. */
const extraGate = (header: string): HrFieldKey | null => {
  const h = header.toLowerCase();
  if (/emergency/.test(h)) return 'emergencyPhone';
  if (/salary|wage|gross|basic|allowance|bonus|incentive|deduction|payment|\bpay\b/.test(h)) return 'currentSalary';
  if (/bank|account|a\/c|bkash|nagad|rocket|wallet/.test(h)) return 'bankAccount';
  if (/passport|national|\bnid\b|\btin\b|birth ?cert/.test(h)) return 'nid';
  if (/address|village|thana|upazila|district|post ?office/.test(h)) return 'address';
  if (/phone|mobile|cell|contact/.test(h)) return 'mobile';
  if (/blood|educat|qualif/.test(h)) return 'bloodEducation';
  return null;
};
const visibleExtras = (e: Employee, vis: HrFieldVisibility): [string, string][] =>
  Object.entries(e.extraFields).filter(([k]) => { const g = extraGate(k); return !g || vis[g]; });
const escapeHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
/** Clean landscape corporate print view: unit, date, active filters, headcount and only the ticked columns. */
const buildPrintHtml = (o: { unitName: string; unitAddress?: string; logoUrl?: string; filterSummary: string; heads: string[]; rows: (string | number)[][]; male: number; female: number }): string => `<!doctype html>
<html><head><meta charset="utf-8"><title>Manpower Report — ${escapeHtml(o.unitName)}</title><style>
@page{size:A4 landscape;margin:10mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a}
${CORPORATE_CSS}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px;font-size:10.5px}
.chip{border:1px solid #cbd5e1;border-radius:999px;padding:2px 9px;background:#f8fafc}.chip b{color:#047857}
table{width:100%;border-collapse:collapse;font-size:9.5px}
thead{display:table-header-group}tr{page-break-inside:avoid}
th{background:#065f46;color:#fff;text-align:left;padding:5px 6px;font-size:9px;text-transform:uppercase;letter-spacing:.03em}
td{padding:3.5px 6px;border-bottom:1px solid #e2e8f0;vertical-align:top}
tbody tr:nth-child(even) td{background:#f1f5f9}
.ft{margin-top:8px;font-size:9px;color:#64748b;display:flex;justify-content:space-between}
</style></head><body>
${corporateHeader({ unitName: o.unitName, unitAddress: o.unitAddress, logoUrl: o.logoUrl }, 'Total Manpower Report', `${prettyDate(todayISO())} • Headcount: ${fmtN(o.rows.length)}`)}
<div class="chips"><span class="chip">Filters: <b>${escapeHtml(o.filterSummary)}</b></span><span class="chip">Male: <b>${escapeHtml(fmtN(o.male))}</b></span><span class="chip">Female: <b>${escapeHtml(fmtN(o.female))}</b></span></div>
<table><thead><tr><th>SL</th>${o.heads.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>
${o.rows.map((r, i) => `<tr><td>${i + 1}</td>${r.map(c => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('\n')}
</tbody></table>
${signatureFooter()}
<script>window.addEventListener('load',function(){setTimeout(function(){window.focus();window.print();},250);});</script>
</body></html>`;
const downloadTemplate = () => {
  const head = ['Employee ID No', 'Punch Card', 'Employee Name', 'Department', 'Section', 'Designation', 'Staff Category', 'Line', 'Grade', 'Blood Group',
    'Joining Date', 'Gender', 'Birth Date', 'Phone', 'Emergency Phone', 'Education', 'Status', 'Current Salary', 'Shift'];
  const aoa: string[][] = [
    head,
    ['1001', '50001', 'Rahima Begum', 'Sewing', 'Sewing Line', 'Senior Operator', 'Worker', '5', 'W-2', 'B+', '2019-03-15', 'FEMALE', '1992-07-21', '01711000001', '01811000011', 'SSC', 'Active', '12500', 'A'],
    ['1002', '50002', 'Karim Uddin', 'Cutting', 'Cutting', 'Cutting Man', 'Worker', '', 'W-3', 'O+', '2020-01-10', 'MALE', '1990-02-11', '1811000002', '01911000012', 'HSC', 'Active', '14000', 'A'],
    ['1003', '50003', 'Nasrin Akter', 'Sewing', 'Sewing Line', 'Line Chief / Supervisor', 'NMS', '5', 'E-1', 'A+', '2017-08-01', 'FEMALE', '1988-11-30', '01911000003', '01711000013', 'HSC', 'Active', '22000', 'A'],
    ['1004', '50004', 'Jahid Hasan', 'HR & Admin', 'HR', 'HR Executive', 'MS', '', 'E-3', 'AB+', '2018-05-20', 'MALE', '1991-12-05', '01611000004', '01711000014', 'BBA', 'Active', '0', 'G'],
  ];
  const info: string[][] = [
    ['Column', 'Notes'],
    ['Employee ID No / Employee Name', 'Required. Rows with an existing Employee ID update that employee; new IDs are added.'],
    ['Punch Card / Line / Grade / Blood Group / Education', 'Optional. Grade such as W-1…W-4 or E-1…E-4. Blank cells never erase stored data.'],
    ['Staff Category', 'MS | NMS | Worker (or Management Staff | Non-Management Staff | Worker; Non Management Staff also accepted). This is the primary source of the category.'],
    ['Department / Section / SubSection', `${DEPARTMENTS.join(' | ')} — the first recognisable of Department, Section and SubSection is used; Section / SubSection are also stored as typed.`],
    ['Designation', 'Free text is matched to the standard garment designations (e.g. "Sr. Operator" -> Senior Operator).'],
    ['Gender', 'Male | Female (the Gender column is trusted over Salutation).'],
    ['Phone / Emergency Phone', '10-digit numbers without the leading 0 are corrected (1705472581 -> 01705472581).'],
    ['Joining Date / Birth Date', 'yyyy-mm-dd, dd/mm/yyyy, dd-MMM-yyyy or an Excel date. A plain number in a Birth Date / Age column is read as Age.'],
    ['Status / Separated', 'Active | Maternity Leave | Separated (optional columns: Separation Type, Separation Date, Separation Remarks, Confirmation Date).'],
    ['Never imported', 'Only garbled Bijoy Bangla columns are skipped. Everything else is stored — Current Salary, National ID, TIN, Bank Account No, Mobile A/C No, Present / Permanent Address, Shift, Religion, Marital Status and any additional column (kept per employee). The Super Admin privacy switches in Settings decide which of them are shown or exported.'],
    ['Current Salary / Staff Category', 'Only when Staff Category is blank: a staff designation with Current Salary 0 (or blank) -> Management Staff; salary above 0 -> Non-Management Staff; floor designations (Operator, Helper, Cutting, Quality, Finishing, Cleaner, Security …) -> Worker.'],
    ['Re-uploading', 'Employees are matched by Employee ID (trimmed, upper-case): existing rows are updated, new IDs are added, nothing is duplicated. Maternity Leave / Separated status is preserved.'],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = head.map(h => ({ wch: Math.max(14, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, 'HRMS Template');
  const wsInfo = XLSX.utils.aoa_to_sheet(info);
  wsInfo['!cols'] = [{ wch: 22 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Instructions');
  XLSX.writeFile(wb, 'HRMS_Employee_Template.xlsx');
};

// ---------- Maternity / Separation register import (full HRMS file or a simple ID-based sheet) ----------
type RegKind = 'maternity' | 'separation';
interface RegRow { rowNo: number; next: Employee; detail: string; isNew: boolean }
interface RegPreview { kind: RegKind; fileName: string; rows: RegRow[]; invalid: { rowNo: number; reason: string }[]; skipped: number; duplicates: number }
interface RegImportState { busy: boolean; error: string; preview: RegPreview | null }
// Header spellings that only make sense inside a register sheet ("Date", "Start Date" …), so they are not part of the global HRMS aliases.
const REG_EXTRA_ALIASES: Record<RegKind, [FieldKey, string[]][]> = {
  maternity: [
    ['maternityStartDate', ['startdate', 'fromdate', 'leavefrom', 'leavestartdate', 'maternitydate', 'datefrom']],
    ['maternityExpectedReturn', ['returndate', 'enddate', 'todate', 'leaveto', 'leaveend', 'leaveenddate', 'dateto', 'returnon']],
  ],
  separation: [
    ['separationDate', ['date', 'lastday', 'lastworkingdate', 'separationon', 'separatedfrom']],
    ['separationType', ['type', 'reason', 'separationcategory']],
    ['absentFrom', ['absentfrom']],
  ],
};
const scanRegisterWorkbook = (wb: XLSX.WorkBook, fileName: string, kind: RegKind): ImportScan => {
  if (!wb.SheetNames.length) throw new Error('The file has no sheets.');
  const wanted: FieldKey[] = kind === 'maternity' ? ['maternityStartDate', 'maternityExpectedReturn', 'status'] : ['separationType', 'separationDate', 'separationRemarks', 'status'];
  let best: (ImportScan & { score: number }) | null = null;
  for (const sheetName of wb.SheetNames) {
    const rows = sheetRows(wb, sheetName);
    for (let i = 0; i < Math.min(rows.length, 25); i += 1) {
      const cells = rows[i] || [];
      const map = mapHeaderRow(cells);
      const used = new Set(Object.values(map) as number[]);
      for (const [field, aliases] of REG_EXTRA_ALIASES[kind]) {
        if (map[field] !== undefined) continue;
        const col = cells.findIndex((c, ci) => !used.has(ci) && !isExcludedHeader(c) && aliases.includes(hkey(c)));
        if (col >= 0) { map[field] = col; used.add(col); }
      }
      const score = (map.empId !== undefined ? 100 : 0) + wanted.filter(f => map[f] !== undefined).length;
      if (map.empId !== undefined && (!best || score > best.score)) best = { fileName, rows, headerIdx: i, map, score };
    }
  }
  if (!best) throw new Error('Could not find an "Employee ID No" column. Use Download Sample for the expected layout.');
  return { fileName: best.fileName, rows: best.rows, headerIdx: best.headerIdx, map: best.map };
};
/** Links every row to the unit's master employee by Employee ID and prepares the register change (service year is recalculated by finalizeEmployee). */
const buildRegisterPreview = (scan: ImportScan, kind: RegKind, existing: Employee[]): RegPreview => {
  const { rows, headerIdx, map, fileName } = scan;
  const master = new Map(existing.map(e => [idKey(e.empId), e]));
  const cell = (row: any[], f: FieldKey): any => (map[f] === undefined ? undefined : row[map[f] as number]);
  const out = new Map<string, RegRow>();
  const invalid: RegPreview['invalid'] = [];
  let skipped = 0, duplicates = 0;
  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const row = rows[i] || [];
    if (row.every(c => normText(c) === '')) continue;
    const rowNo = i + 1;
    const id = cleanId(cell(row, 'empId'));
    if (!id) { invalid.push({ rowNo, reason: 'Missing Employee ID' }); continue; }
    const key = idKey(id);
    const ex = master.get(key);
    const status = normStatus(normText(cell(row, 'status')));
    let next: Employee, detail: string;
    if (kind === 'separation') {
      const rawType = normText(cell(row, 'separationType'));
      const date = parseDateLoose(cell(row, 'separationDate'));
      // A full HRMS file lists everybody: rows with no separation data (still Active) are simply not separations.
      if (ex && !date && !rawType && status?.status !== 'Separated') { skipped += 1; continue; }
      if (!date) { invalid.push({ rowNo, reason: `ID ${id}: Separated From / Separation Date is missing or not a valid date` }); continue; }
      // ID not in the active master (standalone separation sheet): the full employee record is built from the sheet, so the active headcount is unchanged.
      const base: Employee = ex ?? (normEmp({
        empId: id, name: cell(row, 'name'), designation: cell(row, 'designation'), section: cell(row, 'section'), line: cell(row, 'line'),
        department: normDepartmentMulti([cell(row, 'department'), cell(row, 'section'), cell(row, 'line')], cell(row, 'designation')),
        joiningDate: parseDateLoose(cell(row, 'joiningDate')), dob: parseDateLoose(cell(row, 'dob')),
        currentSalary: idText(cell(row, 'currentSalary')), nid: idText(cell(row, 'nid')),
      }) as Employee);
      if (base.joiningDate && date < base.joiningDate) { invalid.push({ rowNo, reason: `ID ${id}: separation date is before the joining date (${prettyDate(base.joiningDate)})` }); continue; }
      const type = normSepType(rawType) || (rawType ? 'Others' : '') || status?.type || (base.status === 'Separated' ? base.separationType : '');
      const remarks = normText(cell(row, 'separationRemarks')) || (base.status === 'Separated' ? base.separationRemarks : '');
      next = finalizeEmployee({ ...base, status: 'Separated', separationType: type, separationDate: date, separationRemarks: remarks, absentFrom: parseDateLoose(cell(row, 'absentFrom')) || base.absentFrom });
      detail = `${type || 'Type not specified'} • ${prettyDate(date)} • Service ${fmtService(serviceOf(next)) || '—'}${ex ? '' : ' • new record'}`;
    } else {
      if (!ex) { invalid.push({ rowNo, reason: `ID ${id}: not found in this unit's employee master (import the HRMS file first)` }); continue; }
      const start = parseDateLoose(cell(row, 'maternityStartDate'));
      if (!start && status?.status !== 'Maternity Leave') { skipped += 1; continue; }
      if (!start) { invalid.push({ rowNo, reason: `ID ${id}: Maternity Start Date is missing or not a valid date` }); continue; }
      if (ex.gender === 'Male') { invalid.push({ rowNo, reason: `ID ${id}: maternity leave applies to female employees only` }); continue; }
      if (ex.status === 'Separated') { invalid.push({ rowNo, reason: `ID ${id}: employee is separated — reinstate before assigning leave` }); continue; }
      const ret = parseDateLoose(cell(row, 'maternityExpectedReturn')) || addDaysISO(start, MATERNITY_DAYS);
      if (ret <= start) { invalid.push({ rowNo, reason: `ID ${id}: expected return must be after the start date` }); continue; }
      next = finalizeEmployee({ ...ex, status: 'Maternity Leave', maternityStartDate: start, maternityExpectedReturn: ret });
      detail = `${prettyDate(start)} → ${prettyDate(ret)} • Service ${fmtService(serviceOf(next)) || '—'}`;
    }
    if (out.has(key)) duplicates += 1;
    out.set(key, { rowNo, next, detail, isNew: !ex });
  }
  return { kind, fileName, rows: [...out.values()], invalid, skipped, duplicates };
};
const downloadRegisterSample = (kind: RegKind) => {
  const sep = kind === 'separation';
  const head = sep ? ['Employee ID No', 'Separation Type', 'Separation Date', 'Remarks'] : ['Employee ID No', 'Maternity Start Date', 'Expected Return Date', 'Remarks'];
  const aoa: string[][] = sep
    ? [head, ['1001', 'Resign', '2025-03-31', 'Personal reason'], ['1002', 'Absent (Lefty / Unauthorized Absence)', '2025-04-10', 'Absent since 01-Apr'], ['1003', 'Retired', '2025-05-01', '']]
    : [head, ['1001', '2025-06-01', '2025-09-21', 'First child'], ['1005', '2025-07-15', '', 'Return date defaults to 16 weeks after the start']];
  const info: string[][] = sep
    ? [['Column', 'Notes'],
      ['Employee ID No', 'Required. Must already exist in this unit\'s employee master — the row is linked to that profile.'],
      ['Separation Type', `Optional. One of: ${SEPARATION_TYPES.map((t, i) => `${i + 1}. ${t}`).join('  |  ')}. Free text is matched to the closest type.`],
      ['Separation Date', 'Required. yyyy-mm-dd, dd/mm/yyyy, dd-MMM-yyyy or an Excel date. Service Year is calculated from the joining date up to this date.'],
      ['Remarks', 'Optional.'],
      ['Full HRMS file', 'A full HRMS export also works: rows with a Separation Date / Separation Type / Status = Separated are imported, the other rows are ignored.']]
    : [['Column', 'Notes'],
      ['Employee ID No', 'Required. Must already exist in this unit\'s employee master — the row is linked to that profile.'],
      ['Maternity Start Date', 'Required. yyyy-mm-dd, dd/mm/yyyy, dd-MMM-yyyy or an Excel date.'],
      ['Expected Return Date', `Optional. Defaults to ${MATERNITY_DAYS / 7} weeks after the start date.`],
      ['Remarks', 'Optional.'],
      ['Full HRMS file', 'A full HRMS export also works: rows with a Maternity Start Date (or Status = Maternity Leave with a start date) are imported, the other rows are ignored.']];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = head.map(h => ({ wch: Math.max(18, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, sep ? 'Separation Sample' : 'Maternity Sample');
  const wsInfo = XLSX.utils.aoa_to_sheet(info);
  wsInfo['!cols'] = [{ wch: 24 }, { wch: 120 }];
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Instructions');
  XLSX.writeFile(wb, sep ? 'Separation_Register_Sample.xlsx' : 'Maternity_Leave_Sample.xlsx');
};

// ---------- Storage keys ----------
const unitIdOf = (u: string) => String(u || 'unit').replace(/[^A-Za-z0-9_-]+/g, '_');
const bucketOf = (id: string) => {
  let h = 5381;
  const k = idKey(id);
  for (let i = 0; i < k.length; i += 1) h = ((h << 5) + h + k.charCodeAt(i)) >>> 0;
  return h % BUCKETS;
};

// ---------- Visual primitives ----------
const GenderBar: React.FC<{ male: number; female: number }> = ({ male, female }) => {
  const t = male + female;
  return (
    <div className="relative mt-3 flex h-1.5 overflow-hidden rounded-full bg-white/10" title={`Male ${male} • Female ${female}`}>
      <div className="h-full transition-all duration-700" style={{ width: t ? `${(male / t) * 100}%` : '0%', background: MALE_COLOR, boxShadow: `0 0 10px ${MALE_COLOR}` }} />
      <div className="h-full transition-all duration-700" style={{ width: t ? `${(female / t) * 100}%` : '0%', background: FEMALE_COLOR, boxShadow: `0 0 10px ${FEMALE_COLOR}` }} />
    </div>
  );
};

const HeroCard: React.FC<{
  label: string; value: number; color: string; icon: React.ElementType; active: boolean; index: number; onClick: () => void;
  male?: number; female?: number; sub?: string;
}> = ({ label, value, color, icon: Icon, active, index, onClick, male, female, sub }) => (
  <button type="button" onClick={onClick} aria-pressed={active} title={`Show ${label} in the directory`}
    className={`tmd-fade relative overflow-hidden rounded-2xl border bg-[#131c2e] p-4 text-left backdrop-blur-xl transition duration-200 hover:-translate-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${active ? 'border-emerald-400/70' : 'border-slate-700/60'}`}
    style={{ animationDelay: `${index * 60}ms`, boxShadow: `0 18px 40px -24px ${color}, inset 0 0 0 1px ${active ? `${color}66` : `${color}22`}` }}>
    <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-40 blur-3xl" style={{ background: color }} />
    <div className="relative flex items-start justify-between gap-2">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}88)`, boxShadow: `0 0 18px -4px ${color}` }}>
        <Icon size={15} />
      </span>
    </div>
    <p className="relative mt-2 text-2xl font-extrabold tabular-nums tracking-tight text-white sm:text-[26px]" style={{ textShadow: `0 0 18px ${color}66` }}>{fmtN(value)}</p>
    {male !== undefined && female !== undefined && (
      <p className="relative mt-0.5 flex flex-wrap gap-x-3 text-[11px] font-semibold">
        <span style={{ color: MALE_COLOR }}>♂ Male {fmtN(male)}</span>
        <span style={{ color: FEMALE_COLOR }}>♀ Female {fmtN(female)}</span>
      </p>
    )}
    {sub && <p className="relative mt-0.5 text-[11px] font-semibold text-slate-400">{sub}</p>}
    {male !== undefined && female !== undefined && <GenderBar male={male} female={female} />}
  </button>
);

const Modal: React.FC<{
  title: string; icon: React.ElementType; onClose: () => void; wide?: boolean; children: React.ReactNode; footer?: React.ReactNode;
}> = ({ title, icon: Icon, onClose, wide, children, footer }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`mp-skin w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} rounded-2xl border border-slate-700/60 bg-[#131c2e] shadow-2xl`}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-700/60 px-5 py-3.5">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-100"><Icon size={16} className="text-emerald-300" /> {title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-[#1e293b] hover:text-slate-100"><X size={16} /></button>
        </div>
        <div className="max-h-[68vh] overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-700/60 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string; hint?: string }> = ({ label, children, className = '', hint }) => (
  <label className={`block ${className}`}>
    <span className={LABEL}>{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[10px] text-slate-500">{hint}</span>}
  </label>
);

const Info: React.FC<{ label: string; value: React.ReactNode; className?: string }> = ({ label, value, className = '' }) => (
  <div className={`min-w-0 ${className}`}>
    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
    <p className="mt-0.5 break-words text-xs font-semibold text-slate-100">{value || '—'}</p>
  </div>
);

const StatusBadge: React.FC<{ status: Status }> = ({ status }) => (
  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${STATUS_CLS[status]}`}>{status}</span>
);

const Pager: React.FC<{ page: number; pages: number; total: number; size: number; onPage: (p: number) => void; onSize: (s: number) => void }> = ({ page, pages, total, size, onPage, onSize }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/60 px-4 py-2.5 text-[11px] text-slate-400">
    <span>{total ? `Showing ${fmtN((page - 1) * size + 1)}–${fmtN(Math.min(page * size, total))} of ${fmtN(total)}` : 'No records'}</span>
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-1.5">Rows
        <select value={size} onChange={e => onSize(Number(e.target.value))} className="rounded-md border border-slate-700/60 bg-[#0f172a] px-1.5 py-1 text-[11px] text-slate-100 outline-none">
          {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page" className={`${BTN} !px-2 !py-1`}><ChevronLeft size={14} /></button>
      <span className="font-semibold text-slate-200">Page {page} / {pages}</span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page" className={`${BTN} !px-2 !py-1`}><ChevronRight size={14} /></button>
    </div>
  </div>
);

const Dossier: React.FC<{
  emp: Employee; editable: boolean; vis: HrFieldVisibility; onClose: () => void; onEdit: () => void; onSeparate: () => void; onMaternity: () => void; onReturn: () => void; onReinstate: () => void;
}> = ({ emp, editable, vis, onClose, onEdit, onSeparate, onMaternity, onReturn, onReinstate }) => {
  const color = emp.gender === 'Female' ? FEMALE_COLOR : emp.gender === 'Male' ? MALE_COLOR : '#94a3b8';
  const initials = emp.name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '#';
  const salary = salaryOf(emp.currentSalary);
  const extras = visibleExtras(emp, vis);
  return (
    <div className={`${CARD} relative overflow-hidden p-4 sm:p-5`} aria-label={`Employee profile ${emp.empId}`}>
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-25 blur-3xl" style={{ background: color }} />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-extrabold text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}77)`, boxShadow: `0 0 24px -6px ${color}` }}>{initials}</span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300"><IdCard size={12} /> Employee Profile Dossier</p>
            <h4 className="truncate text-lg font-extrabold text-slate-100">{emp.name || '—'}</h4>
            <p className="text-xs text-slate-400">ID <b className="text-slate-100">{emp.empId}</b> • {emp.designation || 'No designation'} • {emp.department}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={emp.status} />
          {editable && (
            <>
              <button type="button" onClick={onEdit} className={BTN}><Pencil size={13} /> Edit</button>
              {emp.status === 'Active' && <button type="button" onClick={onMaternity} disabled={emp.gender === 'Male'} title={emp.gender === 'Male' ? 'Maternity leave applies to female employees' : ''} className={BTN}><Baby size={13} /> Maternity Leave</button>}
              {emp.status === 'Maternity Leave' && <button type="button" onClick={onReturn} className={BTN_ACCENT}><RotateCcw size={13} /> Return to Active</button>}
              {emp.status !== 'Separated' && <button type="button" onClick={onSeparate} className={BTN_DANGER}><LogOut size={13} /> Record Separation</button>}
              {emp.status === 'Separated' && <button type="button" onClick={onReinstate} className={BTN_ACCENT}><RotateCcw size={13} /> Reinstate</button>}
            </>
          )}
          <button type="button" onClick={onClose} aria-label="Close profile" className="rounded-md p-1.5 text-slate-400 hover:bg-[#1e293b] hover:text-slate-100"><X size={16} /></button>
        </div>
      </div>
      <div className="relative mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
        <Info label="Employee ID" value={emp.empId} />
        <Info label="Category" value={emp.category} />
        <Info label="Department" value={emp.department} />
        <Info label="Designation" value={emp.designation} />
        <Info label="Gender" value={emp.gender} />
        {vis.mobile && <Info label="Mobile" value={emp.mobile} />}
        {vis.emergencyPhone && <Info label="Emergency Phone" value={emp.emergencyPhone} />}
        <Info label="Punch Card" value={emp.punchCard} />
        <Info label="Grade" value={emp.grade} />
        <Info label="Line" value={emp.line} />
        <Info label="Section" value={emp.section} />
        <Info label="SubSection" value={emp.subSection} />
        <Info label="Shift" value={emp.shift} />
        <Info label="Religion" value={emp.religion} />
        <Info label="Marital Status" value={emp.maritalStatus} />
        {vis.bloodEducation && <Info label="Blood Group" value={emp.bloodGroup} />}
        {vis.bloodEducation && <Info label="Education" value={emp.education} />}
        {vis.currentSalary && <Info label="Current Salary" value={salary === null ? '' : fmtN(salary)} />}
        {vis.nid && <Info label="National ID (NID)" value={emp.nid} />}
        {vis.tin && <Info label="TIN Number" value={emp.tin} />}
        {vis.bankAccount && <Info label="Bank Account No" value={emp.bankAccount} />}
        {vis.mobileAccount && <Info label="Mobile A/C No" value={emp.mobileAccount} />}
        {vis.address && <Info label="Present Address" value={emp.address} className="col-span-2" />}
        {vis.address && <Info label="Permanent Address" value={emp.permanentAddress} className="col-span-2" />}
        <Info label="Confirmation Date" value={emp.confirmationDate ? prettyDate(emp.confirmationDate) : ''} />
        <Info label="Joining Date" value={prettyDate(emp.joiningDate)} />
        <Info label={emp.status === 'Separated' ? 'Service Year (to separation)' : 'Service Year'} value={fmtService(serviceOf(emp))} />
        <Info label="Date of Birth" value={prettyDate(emp.dob)} />
        <Info label="Age" value={fmtAge(ageOf(emp))} />
        {emp.status === 'Separated' && (
          <>
            <Info label="Separation Type" value={emp.separationType} />
            <Info label="Separation Date" value={prettyDate(emp.separationDate)} />
            <Info label="Remarks" value={emp.separationRemarks} className="col-span-2" />
          </>
        )}
        {emp.status === 'Maternity Leave' && (
          <>
            <Info label="Leave Start" value={prettyDate(emp.maternityStartDate)} />
            <Info label="Expected Return" value={prettyDate(emp.maternityExpectedReturn)} />
          </>
        )}
      </div>
      {extras.length > 0 && (
        <div className="relative mt-4 border-t border-slate-700/60 pt-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300">Additional HRMS fields</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
            {extras.map(([k, v]) => <Info key={k} label={k} value={v} />)}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// MAIN COMPONENT
// ============================================================
interface FormState { mode: 'add' | 'edit'; draft: Employee; catTouched: boolean; error: string; }
interface SepForm { idInput: string; type: string; date: string; remarks: string; error: string; }
interface MatForm { idInput: string; start: string; ret: string; retTouched: boolean; error: string; }
interface ConfirmState { title: string; body: string; label: string; danger?: boolean; onConfirm: () => void; }
interface ImportState { busy: boolean; error: string; preview: ImportPreview | null; scan: ImportScan | null; aiBusy: boolean; aiNote: string; }

/** Device mirror key of a unit's employee master (same sanitised unit id as the Firestore collection). */
export const employeeMirrorKey = (unit: string) => `hr_emp_master_${unitIdOf(unit)}`;
/**
 * Dashboard sync: refreshes this device's employee mirror from Firestore when the cloud copy is newer.
 * Reads the small meta document first and the 12 buckets only when the cloud copy changed. Unsaved local edits are never overwritten.
 */
export const syncEmployeeMirror = async (unit: string, restGet: (path: string) => Promise<any>): Promise<boolean> => {
  const collectionId = `hr_employee_master_${unitIdOf(unit)}`;
  const localKey = employeeMirrorKey(unit);
  const local = readJSON(localKey);
  if (local?.synced === false) return false;
  const meta = await restGet(`${collectionId}/meta`);
  if (!meta?.updatedAt || String(meta.updatedAt) <= String(local?.savedAt || '')) return false;
  const docs = await Promise.all(Array.from({ length: BUCKETS }, (_, i) => restGet(`${collectionId}/b${i}`).catch(() => null)));
  const remote: Employee[] = [];
  for (const d of docs) {
    if (!d || typeof d.payload !== 'string') continue;
    try {
      (JSON.parse(d.payload) as unknown[]).forEach(raw => { const e = normEmp(raw); if (e) remote.push(e); });
    } catch { return false; }
  }
  if (remote.length !== Number(meta.count || 0)) return false;
  writeMirror(localKey, unit, String(meta.updatedAt), true, remote);
  window.dispatchEvent(new Event('hr-employee-master-updated'));
  return true;
};

/** Reads the unit's employee master straight from Firestore (meta + buckets). Returns null when no cloud copy exists. Used by Gate Pass lookups. */
export const fetchEmployeeMasterFromCloud = async (unit: string, restGet: (path: string) => Promise<any>): Promise<Employee[] | null> => {
  const collectionId = `hr_employee_master_${unitIdOf(unit)}`;
  const meta = await restGet(`${collectionId}/meta`);
  if (!meta?.updatedAt) return null;
  const docs = await Promise.all(Array.from({ length: BUCKETS }, (_, i) => restGet(`${collectionId}/b${i}`).catch(() => null)));
  const out: Employee[] = [];
  docs.forEach(d => {
    if (!d || typeof d.payload !== 'string') return;
    try { (JSON.parse(d.payload) as unknown[]).forEach(raw => { const e = normEmp(raw); if (e) out.push(e); }); } catch { /* skip a corrupt bucket */ }
  });
  return out;
};

const TotalManpowerDatabase: React.FC<TotalManpowerDatabaseProps> = ({
  selectedUnit, unitFullName, unitAddress, epyllionLogoUrl, canEdit, userRole, userName, isDark = true, restGet, restGetFresh, restSet,
}) => {
  const unit = selectedUnit;
  const unitId = unitIdOf(unit);
  const collectionId = `hr_employee_master_${unitId}`;
  const localKey = `hr_emp_master_${unitId}`;
  const autoKey = `hr_emp_autosave_${unitId}`;
  const allowEdit = canEdit ?? (!!userRole && userRole !== 'viewer');

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [autoSave, setAutoSave] = useState<boolean>(() => localStorage.getItem(autoKey) !== 'off');
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [lastSaved, setLastSaved] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [tab, setTab] = useState<TabId>('directory');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [form, setForm] = useState<FormState | null>(null);
  const [sepForm, setSepForm] = useState<SepForm | null>(null);
  const [matForm, setMatForm] = useState<MatForm | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [imp, setImp] = useState<ImportState | null>(null);
  const [sepFilter, setSepFilter] = useState({ q: '', type: '', department: '', month: '', from: '', to: '' });
  const [matFilter, setMatFilter] = useState({ q: '', department: '' });
  const [sepPage, setSepPage] = useState(1);
  const [matPage, setMatPage] = useState(1);
  const exportKey = `hr_emp_export_cols_${unitId}`;
  const [exportCols, setExportCols] = useState<string[]>(() => {
    const saved = readJSON(exportKey);
    const ids = Array.isArray(saved) ? saved.filter((id: unknown) => EXPORT_COLS.some(c => c.id === id)) : [];
    return ids.length ? ids : DEFAULT_EXPORT_COLS;
  });
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [vis, setVis] = useState<HrFieldVisibility>(() => readLocalHrFieldVisibility());
  const [regImp, setRegImp] = useState<RegImportState | null>(null);
  const regFileRef = useRef<HTMLInputElement>(null);
  const regKindRef = useRef<RegKind>('separation');
  const colMenuRef = useRef<HTMLDivElement>(null);
  const editable = allowEdit && unlocked;
  const editableRef = useRef(editable);
  const empsRef = useRef<Employee[]>([]);
  const dirtyRef = useRef(false);
  const autoRef = useRef(autoSave);
  const versionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const chainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const sigsRef = useRef<(string | undefined)[]>([]);
  const remoteKnownRef = useRef(false);
  const forceRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLDivElement>(null);
  editableRef.current = editable;
  autoRef.current = autoSave;

  useEffect(() => { if (!allowEdit) setUnlocked(false); }, [allowEdit]);
  // Super Admin field-visibility switches: the Settings panel announces changes on this window; the Firestore copy is read once per mount.
  useEffect(() => {
    const onChange = (e: Event) => setVis(normalizeHrFieldVisibility((e as CustomEvent).detail));
    const onStorage = (e: StorageEvent) => { if (e.key === HR_FIELD_VISIBILITY_KEY) setVis(readLocalHrFieldVisibility()); };
    window.addEventListener(HR_FIELD_VISIBILITY_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    let cancelled = false;
    Promise.resolve(restGet(HR_FIELD_VISIBILITY_PATH)).then(doc => {
      if (cancelled || !doc) return;
      writeLocalHrFieldVisibility(normalizeHrFieldVisibility(doc));
    }).catch(error => console.error('Could not load the HR field visibility from Firestore — using the device copy.', error));
    return () => { cancelled = true; window.removeEventListener(HR_FIELD_VISIBILITY_EVENT, onChange); window.removeEventListener('storage', onStorage); };
  }, [restGet]);
  useEffect(() => {
    if (!colMenuOpen) return;
    const onDown = (e: MouseEvent) => { if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) setColMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setColMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [colMenuOpen]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.tone === 'ok' ? 4500 : 9000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // ---------- Persistence ----------
  const doPersist = useCallback(async (mode: 'auto' | 'manual'): Promise<boolean> => {
    const list = empsRef.current;
    const startVersion = versionRef.current;
    const stamp = new Date().toISOString();
    const stored = writeMirror(localKey, unit, stamp, false, list);
    setSaveState('saving');
    try {
      const buckets: Employee[][] = Array.from({ length: BUCKETS }, () => []);
      list.forEach(e => buckets[bucketOf(e.empId)].push(e));
      for (let i = 0; i < BUCKETS; i += 1) {
        const payload = JSON.stringify(buckets[i]);
        if (sigsRef.current[i] === payload) continue;
        if (sigsRef.current[i] === undefined && !buckets[i].length && !remoteKnownRef.current) continue;
        await restSet(collectionId, `b${i}`, { unit, bucket: i, count: buckets[i].length, payload, updatedAt: stamp });
        sigsRef.current[i] = payload;
      }
      await restSet(collectionId, 'meta', { unit, count: list.length, buckets: BUCKETS, schema: 1, updatedAt: stamp, updatedBy: userName || userRole || '' });
      remoteKnownRef.current = true;
      writeMirror(localKey, unit, stamp, true, list);
      window.dispatchEvent(new Event('hr-employee-master-updated'));
      if (versionRef.current === startVersion) { dirtyRef.current = false; setDirty(false); }
      setSaveState('saved');
      setLastSaved(stamp);
      if (mode === 'manual') setToast({ tone: 'ok', text: `Saved ${fmtN(list.length)} employee records to Firestore and this device • ${new Date(stamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` });
      return true;
    } catch (error) {
      console.error('Could not save the employee master to Firestore.', error);
      setSaveState('error');
      setToast({ tone: 'error', text: `Cloud save failed (${errMsg(error)}). ${stored ? 'Your changes are kept on this device — press Save Data to retry.' : 'Changes are NOT saved — press Save Data to retry.'}` });
      return false;
    }
  }, [unit, collectionId, localKey, restSet, userName, userRole]);
  const persist = useCallback((mode: 'auto' | 'manual'): Promise<boolean> => {
    if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    chainRef.current = chainRef.current.then(() => doPersist(mode), () => doPersist(mode));
    return chainRef.current;
  }, [doPersist]);
  const persistRef = useRef(persist);
  useEffect(() => { persistRef.current = persist; }, [persist]);

  const scheduleSave = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { timerRef.current = null; void persistRef.current('auto'); }, 1500);
  }, []);

  /** Single entry point for every change to the master: updates memory, flags it unsaved and (when Auto-Save is ON) debounces the write. */
  const commit = useCallback((next: Employee[]) => {
    if (!editableRef.current) return;
    versionRef.current += 1;
    empsRef.current = next;
    setEmployees(next);
    dirtyRef.current = true;
    setDirty(true);
    // Device mirror is refreshed on every change so Gate Pass lookups see imports and edits immediately (cloud copy stays flagged unsaved until Save).
    writeMirror(localKey, unit, new Date().toISOString(), false, next);
    window.dispatchEvent(new Event('hr-employee-master-updated'));
    if (autoRef.current) scheduleSave();
  }, [scheduleSave, localKey, unit]);

  const toggleAutoSave = () => {
    const next = !autoSave;
    setAutoSave(next);
    autoRef.current = next;
    try { localStorage.setItem(autoKey, next ? 'on' : 'off'); } catch { /* preference only */ }
    if (next && dirtyRef.current) scheduleSave();
    if (!next && timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
  };

  // ---------- Load (device copy first, then the cloud when it is newer) ----------
  useEffect(() => {
    let cancelled = false;
    const force = forceRef.current;
    forceRef.current = false;
    setLoading(true);
    (async () => {
      const local = readJSON(localKey);
      let list: Employee[] = [];
      let localSaved = '';
      // A compact device copy lacks the full columns, so it is never used as the working set — the cloud copy is always loaded instead.
      if (local && Array.isArray(local.employees) && !local.compact) {
        list = local.employees.map(normEmp).filter((e: Employee | null): e is Employee => !!e);
        localSaved = String(local.savedAt || '');
        if (!cancelled) {
          empsRef.current = list; setEmployees(list);
          writeMirror(localKey, unit, localSaved, local.synced !== false, list);
          window.dispatchEvent(new Event('hr-employee-master-updated'));
          if (local.synced === false) {
            dirtyRef.current = true; setDirty(true);
            if (autoRef.current) scheduleSave();
            setToast({ tone: 'warn', text: 'This device holds changes that were not saved to the cloud yet — they will be re-sent on the next save.' });
          }
        }
      } else if (local?.compact && local.synced === false && !cancelled) {
        setToast({ tone: 'warn', text: 'Unsaved edits kept on this device were in compact form and cannot be restored — the cloud copy is loaded. Please re-enter them.' });
      }
      const get = force && restGetFresh ? restGetFresh : restGet;
      try {
        const meta = await get(`${collectionId}/meta`);
        remoteKnownRef.current = !!meta;
        const shouldPull = !!meta?.updatedAt && !dirtyRef.current && (!localSaved || String(meta.updatedAt) > localSaved || force);
        if (shouldPull) {
          const docs = await Promise.all(Array.from({ length: BUCKETS }, (_, i) => get(`${collectionId}/b${i}`).catch(() => null)));
          const remote: Employee[] = [];
          const sigs: (string | undefined)[] = [];
          let failed = false;
          docs.forEach((d, i) => {
            if (d && typeof d.payload === 'string') {
              try {
                const arr = JSON.parse(d.payload);
                const norm = (Array.isArray(arr) ? arr : []).map(normEmp).filter((e: Employee | null): e is Employee => !!e);
                remote.push(...norm);
                sigs[i] = JSON.stringify(norm);
              } catch { failed = true; }
            } else sigs[i] = '[]';
          });
          if (cancelled) return;
          if (!failed && remote.length === Number(meta.count || 0)) {
            sigsRef.current = sigs;
            empsRef.current = remote; setEmployees(remote);
            writeMirror(localKey, unit, String(meta.updatedAt), true, remote);
            window.dispatchEvent(new Event('hr-employee-master-updated'));
            setLastSaved(String(meta.updatedAt));
            if (force) setToast({ tone: 'ok', text: `Synced ${fmtN(remote.length)} employee records from Firestore.` });
          } else {
            setToast({ tone: 'warn', text: `Cloud copy looks incomplete (${fmtN(remote.length)} of ${fmtN(Number(meta.count || 0))} records) — showing the copy on this device.` });
          }
        } else if (!cancelled) {
          if (localSaved) setLastSaved(localSaved);
          if (force) setToast({ tone: meta ? 'ok' : 'warn', text: meta ? 'Already up to date.' : 'No cloud copy exists for this unit yet.' });
        }
      } catch (error) {
        console.error('Could not load the cloud employee master.', error);
        const quota = (error as any)?.status === 429;
        if (!cancelled) setToast({ tone: 'warn', text: quota ? 'Firestore quota reached (HTTP 429) — showing the copy saved on this device.' : 'Cloud copy unavailable — showing the copy saved on this device.' });
      }
      if (!cancelled) { setLoading(false); setSyncing(false); }
    })();
    return () => {
      cancelled = true;
      if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
      if (dirtyRef.current && autoRef.current) void persistRef.current('auto');
    };
  }, [unit, collectionId, localKey, restGet, restGetFresh, reloadTick, scheduleSave]);

  // ---------- Portal page bar ("Save Data") + unload guard ----------
  useEffect(() => {
    const onSave = (e: Event) => {
      const detail = (e as CustomEvent<{ promises?: Promise<boolean>[] }>).detail;
      if (allowEdit && dirtyRef.current && Array.isArray(detail?.promises)) detail.promises.push(persistRef.current('manual'));
    };
    window.addEventListener('portal-save-request', onSave);
    return () => window.removeEventListener('portal-save-request', onSave);
  }, [allowEdit]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  const handleSync = () => {
    if (dirtyRef.current) { setToast({ tone: 'warn', text: 'You have unsaved changes — press Save Data before syncing from the cloud.' }); return; }
    forceRef.current = true;
    setSyncing(true);
    setReloadTick(t => t + 1);
  };

  // ---------- Derived data ----------
  const sorted = useMemo(() => [...employees].sort((a, b) => naturalCompare(a.empId, b.empId)), [employees]);
  const idIndex = useMemo(() => new Map(employees.map(e => [idKey(e.empId), e])), [employees]);

  const stats = useMemo(() => {
    const by = (fn: (e: Employee) => boolean) => { const l = employees.filter(fn); return { total: l.length, m: l.filter(e => e.gender === 'Male').length, f: l.filter(e => e.gender === 'Female').length }; };
    const active = by(e => e.status === 'Active');
    const today = todayISO();
    const yearAgo = addDaysISO(today, -365);
    const sep = employees.filter(e => e.status === 'Separated');
    const sep12 = sep.filter(e => e.separationDate && e.separationDate >= yearAgo).length;
    const mat = employees.filter(e => e.status === 'Maternity Leave');
    const onRoll = active.total + mat.length;
    return {
      active,
      mgt: by(e => e.status === 'Active' && e.category === 'Management Staff'),
      nonMgt: by(e => e.status === 'Active' && e.category === 'Non-Management Staff'),
      workers: by(e => e.status === 'Active' && e.category === 'Worker'),
      maternity: { total: mat.length, overdue: mat.filter(e => e.maternityExpectedReturn && e.maternityExpectedReturn < today).length },
      separated: { ...by(e => e.status === 'Separated'), last12: sep12, rate: onRoll + sep12 ? (sep12 / (onRoll + sep12)) * 100 : 0 },
    };
  }, [employees]);

  const matrix = useMemo(() => {
    const map = new Map<Department, { total: number; m: number; f: number; buckets: Map<string, { total: number; m: number; f: number }> }>();
    DEPARTMENTS.forEach(d => map.set(d, { total: 0, m: 0, f: 0, buckets: new Map() }));
    employees.forEach(e => {
      if (e.status !== 'Active') return;
      const d = map.get(e.department);
      if (!d) return;
      d.total += 1;
      if (e.gender === 'Male') d.m += 1;
      if (e.gender === 'Female') d.f += 1;
      const b = desigBucket(e);
      const cur = d.buckets.get(b) || { total: 0, m: 0, f: 0 };
      cur.total += 1;
      if (e.gender === 'Male') cur.m += 1;
      if (e.gender === 'Female') cur.f += 1;
      d.buckets.set(b, cur);
    });
    return map;
  }, [employees]);

  const designationOptions = useMemo(() => {
    const set = new Set<string>();
    if (filters.department) (DEPT_DESIGNATIONS[filters.department as Department] || []).forEach(n => set.add(n));
    else Object.values(DEPT_DESIGNATIONS).forEach(l => (l || []).forEach(n => set.add(n)));
    employees.forEach(e => { if (!filters.department || e.department === filters.department) set.add(desigBucket(e)); });
    return [...set];
  }, [employees, filters.department]);

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const bracket = SERVICE_BRACKETS.find(b => b.id === filters.service);
    return sorted.filter(e => {
      if (filters.status && e.status !== filters.status) return false;
      if (filters.category && e.category !== filters.category) return false;
      if (filters.department && e.department !== filters.department) return false;
      if (filters.designation && desigBucket(e) !== filters.designation) return false;
      if (filters.gender && e.gender !== filters.gender) return false;
      if (filters.grade && e.grade !== filters.grade) return false;
      if (bracket) { const y = serviceOf(e); if (y === null || !bracket.test(y)) return false; }
      if (q && !(e.empId.toLowerCase().includes(q) || e.name.toLowerCase().includes(q) || (vis.mobile && e.mobile.toLowerCase().includes(q)) || e.punchCard.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [sorted, filters, vis.mobile]);
  const gradeOptions = useMemo(() => [...new Set(employees.map(e => e.grade).filter(Boolean))].sort(naturalCompare), [employees]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages);
  const pageRows = useMemo(() => filtered.slice((safePage - 1) * pageSize, safePage * pageSize), [filtered, safePage, pageSize]);

  const dossierEmp = useMemo(() => {
    const q = filters.q.trim();
    if (q) {
      const exact = idIndex.get(idKey(q));
      if (exact) return exact;
      if (q.length >= 3 && filtered.length === 1) return filtered[0];
    }
    return selectedId ? idIndex.get(idKey(selectedId)) || null : null;
  }, [filters.q, idIndex, filtered, selectedId]);

  const sepRows = useMemo(() => {
    const q = sepFilter.q.trim().toLowerCase();
    return employees.filter(e => e.status === 'Separated').filter(e => {
      if (sepFilter.type && (sepFilter.type === '__none' ? !!e.separationType : e.separationType !== sepFilter.type)) return false;
      if (sepFilter.department && e.department !== sepFilter.department) return false;
      if (sepFilter.month && (e.separationDate || '').slice(0, 7) !== sepFilter.month) return false;
      if (sepFilter.from && (!e.separationDate || e.separationDate < sepFilter.from)) return false;
      if (sepFilter.to && (!e.separationDate || e.separationDate > sepFilter.to)) return false;
      if (q && !(e.empId.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))) return false;
      return true;
    }).sort((a, b) => (b.separationDate || '').localeCompare(a.separationDate || '') || naturalCompare(a.empId, b.empId));
  }, [employees, sepFilter]);
  // Months that actually have separations (YYYY-MM, newest first) for the Month Filter dropdown.
  const sepMonths = useMemo(() => {
    const months = new Set<string>();
    employees.forEach(e => { if (e.status === 'Separated' && isoOk(e.separationDate)) months.add(e.separationDate.slice(0, 7)); });
    return [...months].sort((a, b) => b.localeCompare(a));
  }, [employees]);
  const sepTypeCounts = useMemo(() => {
    const m = new Map<string, number>();
    employees.forEach(e => { if (e.status === 'Separated') m.set(e.separationType || '__none', (m.get(e.separationType || '__none') || 0) + 1); });
    return m;
  }, [employees]);
  const matRows = useMemo(() => {
    const q = matFilter.q.trim().toLowerCase();
    return employees.filter(e => e.status === 'Maternity Leave').filter(e => {
      if (matFilter.department && e.department !== matFilter.department) return false;
      if (q && !(e.empId.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))) return false;
      return true;
    }).sort((a, b) => (a.maternityExpectedReturn || '9999').localeCompare(b.maternityExpectedReturn || '9999') || naturalCompare(a.empId, b.empId));
  }, [employees, matFilter]);

  const sepPages = Math.max(1, Math.ceil(sepRows.length / pageSize)), sepSafe = Math.min(sepPage, sepPages);
  const matPages = Math.max(1, Math.ceil(matRows.length / pageSize)), matSafe = Math.min(matPage, matPages);

  // ---------- Filter helpers ----------
  const setFilter = (patch: Partial<Filters>) => { setFilters(f => ({ ...f, ...patch })); setPage(1); setSelectedId(''); };
  const drill = (part: Partial<Filters>) => {
    setFilters({ ...EMPTY_FILTERS, ...part });
    setTab('directory'); setPage(1); setSelectedId('');
    window.setTimeout(() => dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  const selectRow = (id: string) => {
    setSelectedId(id);
    window.setTimeout(() => dirRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  };
  const filterIs = (part: Partial<Filters>) => (Object.keys(EMPTY_FILTERS) as (keyof Filters)[]).every(k => filters[k] === (part[k] ?? ''));
  const activeChips = (['status', 'category', 'department', 'designation', 'grade', 'gender', 'service'] as const)
    .filter(k => filters[k])
    .map(k => ({ key: k, label: k === 'service' ? `Service: ${SERVICE_BRACKETS.find(b => b.id === filters.service)?.label || ''}` : k === 'grade' ? `Grade: ${filters.grade}` : filters[k] }));

  // ---------- Exports ----------
  const stampName = (label: string) => `Manpower_${unitId}_${label}_${todayISO()}`;
  const availableCols = useMemo(() => EXPORT_COLS.filter(c => !c.gate || vis[c.gate]), [vis]);
  const pickedCols = availableCols.filter(c => exportCols.includes(c.id));
  const setCols = (ids: string[]) => { setExportCols(ids); writeJSON(exportKey, ids); };
  const toggleCol = (id: string) => setCols(exportCols.includes(id) ? exportCols.filter(x => x !== id) : EXPORT_COLS.map(c => c.id).filter(x => x === id || exportCols.includes(x)));
  const filterSummary = () => {
    const parts = activeChips.map(c => (c.key === 'status' ? `Status: ${c.label}` : c.key === 'category' ? `Category: ${c.label}` : c.key === 'department' ? `Department: ${c.label}` : c.key === 'designation' ? `Designation: ${c.label}` : c.key === 'gender' ? `Gender: ${c.label}` : c.label));
    if (filters.q.trim()) parts.push(`Search: “${filters.q.trim()}”`);
    return parts.length ? parts.join(' • ') : 'None (all employees)';
  };
  const exportFiltered = (kind: 'xlsx' | 'csv') => {
    if (!filtered.length) { setToast({ tone: 'warn', text: 'Nothing to export — the current filter has no employees.' }); return; }
    if (!pickedCols.length) { setToast({ tone: 'warn', text: 'Tick at least one column in Export Columns.' }); return; }
    exportTable([pickedCols.flatMap(c => c.heads), ...filtered.map(e => pickedCols.flatMap(c => c.get(e)))], stampName('Filtered'), kind, 'Employees');
  };
  const printFiltered = () => {
    if (!filtered.length) { setToast({ tone: 'warn', text: 'Nothing to print — the current filter has no employees.' }); return; }
    if (!pickedCols.length) { setToast({ tone: 'warn', text: 'Tick at least one column in Export Columns.' }); return; }
    const w = window.open('', '_blank');
    if (!w) { setToast({ tone: 'error', text: 'The print window was blocked — allow pop-ups for this site and try again.' }); return; }
    w.document.write(buildPrintHtml({
      unitName: unitFullName || unit, unitAddress, logoUrl: epyllionLogoUrl, filterSummary: filterSummary(), heads: pickedCols.flatMap(c => c.heads),
      rows: filtered.map(e => pickedCols.flatMap(c => c.get(e))),
      male: filtered.filter(e => e.gender === 'Male').length, female: filtered.filter(e => e.gender === 'Female').length,
    }));
    w.document.close();
  };
  const exportSep = (kind: 'xlsx' | 'csv') => {
    if (!sepRows.length) { setToast({ tone: 'warn', text: 'No separation records to export.' }); return; }
    exportTable([
      ['Employee ID', 'Name', 'Designation', 'Department', 'Joining Date', 'Separation Date', 'Separation Type', 'Service Year', 'Remarks'],
      ...sepRows.map(e => [e.empId, e.name, e.designation, e.department, prettyDate(e.joiningDate), prettyDate(e.separationDate), e.separationType, fmtService(serviceOf(e)), e.separationRemarks]),
    ], stampName('Separation_Register'), kind, 'Separation Register');
  };
  const exportMat = (kind: 'xlsx' | 'csv') => {
    if (!matRows.length) { setToast({ tone: 'warn', text: 'No maternity leave records to export.' }); return; }
    const today = todayISO();
    exportTable([
      ['Employee ID', 'Name', 'Designation', 'Department', 'Leave Start', 'Expected Return', 'Days On Leave', 'Return Status'],
      ...matRows.map(e => [e.empId, e.name, e.designation, e.department, prettyDate(e.maternityStartDate), prettyDate(e.maternityExpectedReturn),
        e.maternityStartDate ? Math.max(0, diffDays(e.maternityStartDate, today)) : '',
        e.maternityExpectedReturn && e.maternityExpectedReturn < today ? `Overdue ${diffDays(e.maternityExpectedReturn, today)} d` : 'On leave']),
    ], stampName('Maternity_Register'), kind, 'Maternity Register');
  };

  // ---------- Mutations ----------
  const replaceEmployee = (next: Employee) => {
    const k = idKey(next.empId);
    commit(empsRef.current.map(e => (idKey(e.empId) === k ? next : e)));
  };
  const openAdd = () => {
    setForm({ mode: 'add', catTouched: false, error: '', draft: { ...blankEmployee(''), department: 'Sewing' } });
  };
  const openEdit = (e: Employee) => setForm({ mode: 'edit', catTouched: true, error: '', draft: { ...e } });
  const patchDraft = (patch: Partial<Employee>) => setForm(f => {
    if (!f) return f;
    const draft = { ...f.draft, ...patch };
    if (!f.catTouched && ('department' in patch || 'designation' in patch)) {
      const canon = canonDesignation(draft.department, draft.designation);
      draft.category = inferCategory(draft.department, canon);
    }
    return { ...f, draft, error: '' };
  });
  const submitForm = () => {
    if (!form) return;
    const d = form.draft;
    const id = cleanId(d.empId);
    const fail = (error: string) => setForm({ ...form, error });
    if (!id) return fail('Employee ID is required.');
    if (!normText(d.name)) return fail('Name is required.');
    if (!d.gender) return fail('Select a gender.');
    if (!isoOk(d.joiningDate)) return fail('Enter a valid joining date.');
    if (d.dob && !isoOk(d.dob)) return fail('Date of birth is not valid.');
    if (d.dob && d.dob >= d.joiningDate) return fail('Date of birth must be before the joining date.');
    if (d.mobile && !/^[+\d][\d\s-]{6,17}$/.test(d.mobile.trim())) return fail('Mobile number looks invalid (digits, +, spaces and - only).');
    if (d.emergencyPhone && !/^[+\d][\d\s-]{6,17}$/.test(d.emergencyPhone.trim())) return fail('Emergency phone looks invalid (digits, +, spaces and - only).');
    if (form.mode === 'add' && idIndex.has(idKey(id))) return fail(`Employee ID ${id} already exists (${idIndex.get(idKey(id))?.name}). Edit that record instead.`);
    const next = finalizeEmployee({
      ...d, empId: id, name: normText(d.name), designation: canonDesignation(d.department, d.designation), mobile: normMobile(d.mobile), emergencyPhone: normMobile(d.emergencyPhone),
      grade: normGrade(d.grade), bloodGroup: normBlood(d.bloodGroup), punchCard: cleanId(d.punchCard), line: cleanId(d.line),
      section: normText(d.section), subSection: normText(d.subSection), education: normText(d.education),
    });
    if (form.mode === 'add') commit([...empsRef.current, next]);
    else replaceEmployee(next);
    setForm(null);
    setToast({ tone: 'ok', text: form.mode === 'add' ? `Added ${next.name} (${next.empId}).${autoRef.current ? '' : ' Press Save Data to store it.'}` : `Updated ${next.name} (${next.empId}).${autoRef.current ? '' : ' Press Save Data to store it.'}` });
  };
  const askDelete = (e: Employee) => setConfirm({
    title: 'Delete employee record', danger: true, label: 'Delete',
    body: `Permanently remove ${e.name} (ID ${e.empId}) from the ${unit} employee master? Use Record Separation instead if the employee has left — that keeps the history.`,
    onConfirm: () => { commit(empsRef.current.filter(x => idKey(x.empId) !== idKey(e.empId))); setSelectedId(''); },
  });
  const askReinstate = (e: Employee) => setConfirm({
    title: 'Reinstate employee', label: 'Reinstate',
    body: `Return ${e.name} (ID ${e.empId}) to Active status? The separation details will be cleared.`,
    onConfirm: () => replaceEmployee(finalizeEmployee({ ...e, status: 'Active' })),
  });
  const returnToActive = (e: Employee) => {
    replaceEmployee(finalizeEmployee({ ...e, status: 'Active' }));
    setToast({ tone: 'ok', text: `${e.name} (${e.empId}) is back to Active.` });
  };

  const openSep = (id = '') => setSepForm({ idInput: id, type: '', date: todayISO(), remarks: '', error: '' });
  const sepTarget = sepForm ? idIndex.get(idKey(sepForm.idInput)) || null : null;
  const submitSep = () => {
    if (!sepForm) return;
    const fail = (error: string) => setSepForm({ ...sepForm, error });
    if (!sepTarget) return fail('Enter a valid Employee ID from this unit.');
    if (!sepForm.type) return fail('Select a separation type.');
    if (!isoOk(sepForm.date)) return fail('Enter the separation date.');
    if (sepTarget.joiningDate && sepForm.date < sepTarget.joiningDate) return fail('Separation date cannot be before the joining date.');
    replaceEmployee(finalizeEmployee({ ...sepTarget, status: 'Separated', separationType: sepForm.type, separationDate: sepForm.date, separationRemarks: normText(sepForm.remarks) }));
    setSepForm(null);
    setToast({ tone: 'ok', text: `${sepTarget.name} (${sepTarget.empId}) moved to Separated — ${sepForm.type}.` });
  };

  const openMat = (id = '') => { const s = todayISO(); setMatForm({ idInput: id, start: s, ret: addDaysISO(s, MATERNITY_DAYS), retTouched: false, error: '' }); };
  const matTarget = matForm ? idIndex.get(idKey(matForm.idInput)) || null : null;
  const submitMat = () => {
    if (!matForm) return;
    const fail = (error: string) => setMatForm({ ...matForm, error });
    if (!matTarget) return fail('Enter a valid Employee ID from this unit.');
    if (matTarget.gender === 'Male') return fail('Maternity leave can only be assigned to female employees.');
    if (matTarget.status === 'Separated') return fail('This employee is separated — reinstate them before assigning leave.');
    if (!isoOk(matForm.start)) return fail('Enter the leave start date.');
    if (!isoOk(matForm.ret) || matForm.ret <= matForm.start) return fail('Expected return date must be after the start date.');
    replaceEmployee(finalizeEmployee({ ...matTarget, status: 'Maternity Leave', maternityStartDate: matForm.start, maternityExpectedReturn: matForm.ret }));
    setMatForm(null);
    setToast({ tone: 'ok', text: `${matTarget.name} (${matTarget.empId}) assigned to Maternity Leave until ${prettyDate(matForm.ret)}.` });
  };

  // ---------- Import ----------
  const onFilePicked = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) { setToast({ tone: 'error', text: 'Please choose an .xlsx, .xls or .csv HRMS file.' }); return; }
    if (file.size > 15 * 1024 * 1024) { setToast({ tone: 'error', text: 'File is larger than 15 MB — split it and import in parts.' }); return; }
    setImp({ busy: true, error: '', preview: null, scan: null, aiBusy: false, aiNote: '' });
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const scan = scanWorkbook(wb, file.name);
      const preview = missingRequired(scan.map).length ? null : buildPreview(scan, empsRef.current);
      setImp({ busy: false, error: '', preview, scan, aiBusy: false, aiNote: '' });
    } catch (error) {
      setImp({ busy: false, error: errMsg(error), preview: null, scan: null, aiBusy: false, aiNote: '' });
    }
  };
  /** Smart AI Column Match: asks the AI to place any columns the fuzzy detector could not recognise, then rebuilds the preview. */
  const runAiMatch = async () => {
    const scan = imp?.scan;
    if (!scan) return;
    setImp(i => (i ? { ...i, aiBusy: true, aiNote: '', error: '' } : i));
    try {
      const map = await aiMatchColumns(scan);
      const added = Object.keys(map).length - Object.keys(scan.map).length;
      const next: ImportScan = { ...scan, map };
      const missing = missingRequired(map);
      if (missing.length) {
        setImp(i => (i ? { ...i, scan: next, preview: null, aiBusy: false, aiNote: `AI matched ${added} more column(s) but still could not find: ${missing.map(f => FIELD_LABEL[f]).join(', ')}.` } : i));
      } else {
        const preview = buildPreview(next, empsRef.current);
        setImp(i => (i ? { ...i, scan: next, preview, aiBusy: false, aiNote: added > 0 ? `AI matched ${added} additional column(s).` : 'AI found no additional columns to match.' } : i));
      }
    } catch (error) {
      setImp(i => (i ? { ...i, aiBusy: false, error: `Smart AI Column Match failed: ${errMsg(error)}` } : i));
    }
  };
  /** Zero-duplicate upsert: employees are matched by trimmed, upper-cased Employee ID; matches are merged, unknown IDs are added. */
  const applyImport = () => {
    if (!imp?.preview) return;
    const map = new Map<string, Employee>();
    empsRef.current.forEach(e => map.set(idKey(e.empId), e));
    imp.preview.parsed.forEach(p => { const k = idKey(p.id); map.set(k, mergeRow(map.get(k), p)); });
    commit([...map.values()]);
    const s = imp.preview.stats;
    setImp(null);
    setToast({ tone: 'ok', text: `HRMS import applied — Updated: ${fmtN(s.updated + s.unchanged)}, New Added: ${fmtN(s.newCount)}, Duplicates Skipped: ${fmtN(s.duplicates)}${s.updated ? ` (${fmtN(s.updated)} with changed data)` : ''}.${autoRef.current ? '' : ' Press Save Data to store the changes.'}` });
  };

  /** One-click category refresh: re-runs the Staff Category / designation / Current Salary rule over every employee. */
  const askRecalculate = () => {
    const withSalary = empsRef.current.filter(e => normText(e.currentSalary) !== '').length;
    setConfirm({
      title: 'Recalculate Categories', label: 'Recalculate',
      body: `Re-classify all ${fmtN(empsRef.current.length)} employees from the HRMS Staff Category: MS / Management Staff -> Management Staff, NMS / Non-Management Staff -> Non-Management Staff, Worker -> Worker. `
        + `Only a blank Staff Category falls back to designation and Current Salary. `
        + `${fmtN(withSalary)} employee(s) have a Current Salary stored${withSalary < empsRef.current.length ? ' — re-import the HRMS file first so every salary is stored, otherwise blank-category staff with no stored salary will be counted as Management Staff' : ''}.`,
      onConfirm: () => {
        let changed = 0;
        const next = empsRef.current.map(e => {
          const category = classifyEmployee(e);
          if (category === e.category) return e;
          changed += 1;
          return { ...e, category };
        });
        if (changed) commit(next);
        const count = (c: Category) => next.filter(e => e.category === c).length;
        setToast({ tone: 'ok', text: `Categories recalculated: ${fmtN(changed)} changed • Management ${fmtN(count('Management Staff'))} • Non-Management ${fmtN(count('Non-Management Staff'))} • Worker ${fmtN(count('Worker'))}.${changed && !autoRef.current ? ' Press Save Data to store the changes.' : ''}` });
      },
    });
  };

  // ---------- Maternity / Separation register import ----------
  const pickRegisterFile = (kind: RegKind) => { regKindRef.current = kind; regFileRef.current?.click(); };
  const onRegisterFilePicked = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    const kind = regKindRef.current;
    ev.target.value = '';
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) { setToast({ tone: 'error', text: 'Please choose an .xlsx, .xls or .csv file.' }); return; }
    if (file.size > 15 * 1024 * 1024) { setToast({ tone: 'error', text: 'File is larger than 15 MB — split it and import in parts.' }); return; }
    setRegImp({ busy: true, error: '', preview: null });
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const preview = buildRegisterPreview(scanRegisterWorkbook(wb, file.name, kind), kind, empsRef.current);
      setRegImp({ busy: false, error: '', preview });
    } catch (error) {
      setRegImp({ busy: false, error: errMsg(error), preview: null });
    }
  };
  const applyRegisterImport = () => {
    const p = regImp?.preview;
    if (!p || !p.rows.length) return;
    const repl = new Map(p.rows.filter(r => !r.isNew).map(r => [idKey(r.next.empId), r.next]));
    commit([...empsRef.current.map(e => repl.get(idKey(e.empId)) || e), ...p.rows.filter(r => r.isNew).map(r => r.next)]);
    setRegImp(null);
    setToast({ tone: 'ok', text: `${p.kind === 'maternity' ? 'Maternity Leave' : 'Separation'} import applied — ${fmtN(p.rows.length)} employee(s) updated${p.invalid.length ? `, ${fmtN(p.invalid.length)} row(s) skipped` : ''}.${autoRef.current ? '' : ' Press Save Data to store the changes.'}` });
  };

  // ---------- Render ----------
  const statusChip = saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Cloud save failed'
    : lastSaved ? `Saved ${prettyStamp(lastSaved)}` : '';
  const toastTone = toast?.tone === 'ok' ? 'border-emerald-400/40 text-emerald-100' : toast?.tone === 'warn' ? 'border-amber-400/50 text-amber-100' : 'border-rose-400/50 text-rose-100';
  const showDossier = !!dossierEmp && tab === 'directory';
  // ID, Punch Card, Name, Designation, Department, Category, Section, Grade, Line, Gender, Joining, Service, Age, Status are always shown.
  const dirColCount = 14 + (editable ? 1 : 0) + (['mobile', 'emergencyPhone', 'bloodEducation', 'currentSalary', 'nid', 'tin', 'bankAccount', 'mobileAccount'] as const).filter(k => vis[k]).length + (vis.address ? 2 : 0);
  const isEmpty = !loading && employees.length === 0;

  return (
    <div className={`mp-native ${isDark ? '' : 'mp-light'} relative w-full space-y-5 overflow-hidden rounded-3xl border p-3 shadow-2xl sm:p-5 ${isDark ? 'border-slate-700/60 bg-[#0b1120] text-slate-100' : 'border-slate-200 bg-slate-50 text-slate-800'}`}
      style={{ backgroundImage: isDark
        ? 'radial-gradient(900px 420px at 0% -10%, rgba(16,185,129,.16), transparent 60%), radial-gradient(700px 400px at 100% 0%, rgba(34,211,238,.09), transparent 60%), radial-gradient(600px 400px at 50% 110%, rgba(99,102,241,.08), transparent 60%)'
        : 'radial-gradient(900px 420px at 0% -10%, rgba(16,185,129,.10), transparent 60%), radial-gradient(700px 400px at 100% 0%, rgba(34,211,238,.08), transparent 60%)' }}>
      <style>{`@keyframes tmdFade{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}.tmd-fade{animation:tmdFade .5s cubic-bezier(.2,.8,.2,1) both}
        @media(prefers-reduced-motion:reduce){.tmd-fade{animation:none}}`}</style>

      {/* HEADER */}
      <section className="mp-skin flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-[0_0_28px_-4px_rgba(16,185,129,.9)]"><Users size={22} /></span>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold tracking-tight text-slate-100 sm:text-2xl">Total Manpower — HRIS &amp; Workforce Analytics</h2>
            <p className="truncate text-[11px] font-medium text-emerald-200/80">{unitFullName || unit} • Human Resource › Total Manpower • {fmtN(employees.length)} employee record(s)</p>
          </div>
        </div>
        {loading && <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300"><RefreshCw size={12} className="animate-spin" /> Loading employee master…</span>}
      </section>

      {/* COMMAND BAR */}
      <section className="mp-skin space-y-3 rounded-2xl border border-slate-700/60 bg-[#131c2e] px-3 py-3 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${editable ? 'border-amber-400/40 bg-amber-400/10 text-amber-200' : 'border-slate-700/60 bg-[#1e293b] text-slate-300'}`}>
              {editable ? <Unlock size={12} /> : <Lock size={12} />}{editable ? 'Editing Enabled' : allowEdit ? 'Locked (View Only)' : 'View Only'}
            </span>
            {allowEdit && (editable
              ? <button type="button" onClick={() => setUnlocked(false)} className={BTN}><Lock size={13} /> Lock</button>
              : <button type="button" onClick={() => setUnlocked(true)} className={BTN_AMBER}><Unlock size={13} /> Unlock to Edit</button>)}
            {dirty && <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-3 py-1 text-[11px] font-bold text-amber-200"><AlertTriangle size={12} /> Unsaved Changes</span>}
            {statusChip && !dirty && <span className={`text-[11px] font-semibold ${saveState === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>{statusChip}</span>}
            {saveState === 'error' && dirty && <span className="text-[11px] font-semibold text-rose-300">Cloud save failed</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" role="switch" aria-checked={autoSave} onClick={toggleAutoSave} title="When ON, edits are saved automatically 1.5 s after the last change"
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold transition ${autoSave ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200' : 'border-slate-700/60 text-slate-300'}`}>
              <span className={`relative inline-block h-4 w-7 rounded-full transition ${autoSave ? 'bg-emerald-500' : 'bg-slate-600'}`}>
                <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${autoSave ? 'left-3.5' : 'left-0.5'}`} />
              </span>
              Auto-Save: {autoSave ? 'ON' : 'OFF'}
            </button>
            <button type="button" disabled={saveState === 'saving' || (!dirty && !editable)} onClick={() => void persist('manual')} className={BTN_PRIMARY}><Save size={13} /> {saveState === 'saving' ? 'Saving…' : 'Save Data'}</button>
            <button type="button" disabled={syncing || loading} onClick={handleSync} title="Clear cached data and re-fetch the employee master from Firestore" className={BTN}><RefreshCw size={13} className={syncing || loading ? 'animate-spin' : ''} /> {syncing ? 'Syncing…' : 'Sync'}</button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-700/60 pt-3">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={e => void onFilePicked(e)} />
          <button type="button" disabled={!editable} onClick={openAdd} className={BTN_ACCENT}><UserPlus size={13} /> Add New Joiner</button>
          <button type="button" disabled={!editable || imp?.busy} onClick={() => fileRef.current?.click()} title={editable ? 'Numbers are read in browser memory; the file is never stored' : 'Unlock to Edit to import'} className={BTN_ACCENT}><Upload size={13} /> Import HRMS Excel / CSV</button>
          <button type="button" onClick={downloadTemplate} className={BTN}><Download size={13} /> Download HRMS Template</button>
          <input ref={regFileRef} type="file" accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={e => void onRegisterFilePicked(e)} />
          <button type="button" disabled={!editable || employees.length === 0} onClick={askRecalculate} title="Re-classify Management / Non-Management / Worker from Staff Category, designation and Current Salary" className={BTN_ACCENT}><RefreshCw size={13} /> Recalculate Categories</button>
          <button type="button" disabled={!editable} onClick={() => openSep()} className={BTN_DANGER}><LogOut size={13} /> Record Separation</button>
          <button type="button" disabled={!editable} onClick={() => openMat()} className={BTN}><Baby size={13} /> Assign Maternity Leave</button>
          {!editable && <span className="text-[11px] text-slate-500">{allowEdit ? 'Locked — click Unlock to Edit to add, edit, delete, import or record separations / maternity leave.' : 'You have view-only access to this module.'}</span>}
        </div>
      </section>

      {isEmpty && (
        <section className="mp-skin flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-700/60 bg-[#131c2e] px-6 py-12 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"><Users size={26} /></span>
          <h3 className="text-base font-bold text-slate-100">No employee records for {unit} yet</h3>
          <p className="max-w-lg text-xs text-slate-400">Download the HRMS template, fill in your employee list and import it — or add new joiners one by one. {allowEdit ? 'Click Unlock to Edit to begin.' : ''}</p>
        </section>
      )}

      {/* HERO CARDS */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <HeroCard index={0} label="Total Active Manpower" value={stats.active.total} male={stats.active.m} female={stats.active.f} color="#10b981" icon={Users}
          sub={stats.maternity.total ? `+ ${fmtN(stats.maternity.total)} on maternity leave` : undefined}
          active={filterIs({ status: 'Active' })} onClick={() => drill({ status: 'Active' })} />
        <HeroCard index={1} label="Management Staff" value={stats.mgt.total} male={stats.mgt.m} female={stats.mgt.f} color="#3b82f6" icon={Layers}
          active={filterIs({ status: 'Active', category: 'Management Staff' })} onClick={() => drill({ status: 'Active', category: 'Management Staff' })} />
        <HeroCard index={2} label="Non-Management Staff" value={stats.nonMgt.total} male={stats.nonMgt.m} female={stats.nonMgt.f} color="#a78bfa" icon={UserCheck}
          active={filterIs({ status: 'Active', category: 'Non-Management Staff' })} onClick={() => drill({ status: 'Active', category: 'Non-Management Staff' })} />
        <HeroCard index={3} label="Total Workers" value={stats.workers.total} male={stats.workers.m} female={stats.workers.f} color="#f59e0b" icon={Users}
          active={filterIs({ status: 'Active', category: 'Worker' })} onClick={() => drill({ status: 'Active', category: 'Worker' })} />
        <HeroCard index={4} label="On Maternity Leave" value={stats.maternity.total} color="#f472b6" icon={HeartPulse}
          sub={stats.maternity.overdue ? `${fmtN(stats.maternity.overdue)} past expected return` : 'All within expected leave'}
          active={filterIs({ status: 'Maternity Leave' })} onClick={() => drill({ status: 'Maternity Leave' })} />
        <HeroCard index={5} label="Separated / Turnover" value={stats.separated.total} color="#f43f5e" icon={UserX}
          sub={`Last 12 mo: ${fmtN(stats.separated.last12)} • ${stats.separated.rate.toFixed(1)}% turnover`}
          active={filterIs({ status: 'Separated' })} onClick={() => drill({ status: 'Separated' })} />
      </section>

      {/* DEPARTMENT & DESIGNATION MATRIX */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-100">Department &amp; Designation Matrix</h3>
            <p className="text-[11px] text-slate-400">Active manpower only — click a department or a designation chip to inspect those employees below.</p>
          </div>
          <span className="inline-flex items-center gap-3 text-[11px] font-semibold">
            <span style={{ color: MALE_COLOR }}>♂ Male</span><span style={{ color: FEMALE_COLOR }}>♀ Female</span>
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {DEPARTMENTS.map((dept, di) => {
            const d = matrix.get(dept)!;
            const color = DEPT_COLORS[dept];
            const chips: string[] = [...d.buckets.entries()].sort((a, b) => b[1].total - a[1].total).map(([k]) => k);
            const deptActive = filterIs({ status: 'Active', department: dept });
            return (
              <div key={dept} className={`${CARD} tmd-fade relative overflow-hidden p-4`} style={{ animationDelay: `${di * 40}ms` }}>
                <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-20 blur-3xl" style={{ background: color }} />
                <button type="button" onClick={() => drill({ status: 'Active', department: dept })} aria-pressed={deptActive} title={`Show all active ${dept} employees`}
                  className={`relative flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition hover:bg-[#1e293b] ${deptActive ? 'border-emerald-400/60' : 'border-slate-700/60'}`}>
                  <span className="flex items-center gap-2">
                    <span className="h-8 w-1.5 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />
                    <span>
                      <span className="block text-sm font-extrabold text-slate-100">{dept}</span>
                      <span className="block text-[11px] font-semibold"><span style={{ color: MALE_COLOR }}>♂ {fmtN(d.m)}</span> <span className="text-slate-500">•</span> <span style={{ color: FEMALE_COLOR }}>♀ {fmtN(d.f)}</span></span>
                    </span>
                  </span>
                  <span className="text-2xl font-extrabold tabular-nums text-slate-100">{fmtN(d.total)}</span>
                </button>
                <div className="relative mt-3 flex flex-wrap gap-1.5">
                  {chips.length === 0 && <span className="text-[11px] text-slate-500">No active employees in this department.</span>}
                  {chips.map(name => {
                    const b = d.buckets.get(name);
                    const on = filterIs({ status: 'Active', department: dept, designation: name });
                    return (
                      <button key={name} type="button" onClick={() => drill({ status: 'Active', department: dept, designation: name })} aria-pressed={on}
                        title={`${name}: ${b ? `${b.m} male, ${b.f} female` : 'none'}`}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:bg-[#1e293b] ${on ? 'border-emerald-400/70 bg-emerald-500/10 text-emerald-200' : 'border-slate-700/60 text-slate-300'} ${b ? '' : 'opacity-60'}`}>
                        {name}
                        <span className="rounded-full bg-slate-700/50 px-1.5 text-[10px] font-extrabold tabular-nums text-slate-100">{fmtN(b?.total || 0)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* TABS */}
      <div ref={dirRef} className="scroll-mt-4">
        <div className="mp-skin inline-flex flex-wrap rounded-xl border border-slate-700/60 bg-[#131c2e] p-1">
          {([
            ['directory', 'Employee Directory', filtered.length],
            ['separation', 'Separation Register', stats.separated.total],
            ['maternity', 'Maternity Leave Register', stats.maternity.total],
          ] as [TabId, string, number][]).map(([id, label, count]) => (
            <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id}
              className={`rounded-lg px-3.5 py-1.5 text-[11.5px] font-bold transition ${tab === id ? 'bg-emerald-500 text-white shadow-[0_0_16px_-2px_rgba(16,185,129,.9)]' : 'text-slate-300 hover:bg-[#1e293b]'}`}>
              {label} <span className={`ml-1 rounded-full px-1.5 text-[10px] ${tab === id ? 'bg-white/20' : 'bg-slate-700/50'}`}>{fmtN(count)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* DIRECTORY */}
      {tab === 'directory' && (
        <section className="space-y-3">
          {showDossier && dossierEmp && (
            <Dossier emp={dossierEmp} editable={editable} vis={vis}
              onClose={() => { setSelectedId(''); if (filters.q) setFilter({ q: '' }); }}
              onEdit={() => openEdit(dossierEmp)} onSeparate={() => openSep(dossierEmp.empId)} onMaternity={() => openMat(dossierEmp.empId)}
              onReturn={() => returnToActive(dossierEmp)} onReinstate={() => askReinstate(dossierEmp)} />
          )}

          <div className={`${CARD}`}>
            <div className="space-y-3 border-b border-slate-700/60 p-3 sm:p-4">
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={filters.q} onChange={e => setFilter({ q: e.target.value })} aria-label="Employee ID, punch card, name or mobile lookup"
                  placeholder={vis.mobile ? 'Type an Employee ID for an instant profile — or search by punch card / name / mobile' : 'Type an Employee ID for an instant profile — or search by punch card / name'}
                  className={`${INPUT} !py-2.5 pl-9 text-sm`} />
              </div>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
                <select aria-label="Status" value={filters.status} onChange={e => setFilter({ status: e.target.value })} className={INPUT}>
                  <option value="">All Statuses</option>{STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <select aria-label="Category" value={filters.category} onChange={e => setFilter({ category: e.target.value })} className={INPUT}>
                  <option value="">All Categories</option>{CATEGORIES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <select aria-label="Department" value={filters.department} onChange={e => setFilter({ department: e.target.value, designation: '' })} className={INPUT}>
                  <option value="">All Departments</option>{DEPARTMENTS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <select aria-label="Designation" value={filters.designation} onChange={e => setFilter({ designation: e.target.value })} className={INPUT}>
                  <option value="">All Designations</option>{designationOptions.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <select aria-label="Grade" value={filters.grade} onChange={e => setFilter({ grade: e.target.value })} className={INPUT}>
                  <option value="">All Grades</option>{gradeOptions.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
                <select aria-label="Gender" value={filters.gender} onChange={e => setFilter({ gender: e.target.value })} className={INPUT}>
                  <option value="">All Genders</option><option value="Male">Male</option><option value="Female">Female</option>
                </select>
                <select aria-label="Service year bracket" value={filters.service} onChange={e => setFilter({ service: e.target.value })} className={INPUT}>
                  <option value="">Any Service Year</option>{SERVICE_BRACKETS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-bold text-slate-200">{fmtN(filtered.length)} of {fmtN(employees.length)} employees</span>
                  {activeChips.map(c => (
                    <span key={c.key} className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-200">
                      {c.label}
                      <button type="button" aria-label={`Clear ${c.key} filter`} onClick={() => setFilter({ [c.key]: '' } as Partial<Filters>)} className="opacity-70 hover:opacity-100"><X size={11} /></button>
                    </span>
                  ))}
                  {(activeChips.length > 0 || filters.q) && <button type="button" onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); setSelectedId(''); }} className="font-semibold text-slate-400 underline hover:text-slate-100">Clear all</button>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div ref={colMenuRef} className="relative">
                    <button type="button" onClick={() => setColMenuOpen(o => !o)} aria-expanded={colMenuOpen} aria-haspopup="true" title="Choose the columns included in Excel / CSV and Print / PDF" className={BTN}>
                      Export Columns ▾ <span className="rounded-full bg-slate-700/50 px-1.5 text-[10px] font-extrabold tabular-nums text-slate-100">{pickedCols.length}</span>
                    </button>
                    {colMenuOpen && (
                      <div className="mp-skin absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-700/60 bg-[#131c2e] p-3 shadow-2xl">
                        <div className="mb-2 flex items-center justify-between text-[11px] font-bold">
                          <button type="button" onClick={() => setCols(availableCols.map(c => c.id))} className="text-emerald-300 hover:underline">Select All</button>
                          <button type="button" onClick={() => setCols(DEFAULT_EXPORT_COLS)} className="text-slate-400 hover:underline">Reset Default</button>
                        </div>
                        <div className="max-h-64 space-y-0.5 overflow-y-auto">
                          {availableCols.map(c => (
                            <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-slate-200 hover:bg-[#1e293b]">
                              <input type="checkbox" checked={exportCols.includes(c.id)} onChange={() => toggleCol(c.id)} className="h-3.5 w-3.5 accent-emerald-500" />
                              {c.label}
                            </label>
                          ))}
                        </div>
                        <p className="mt-2 border-t border-slate-700/60 pt-2 text-[10px] text-slate-500">Applies to the filtered list: {fmtN(filtered.length)} employee(s).</p>
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => exportFiltered('xlsx')} className={BTN_ACCENT}><FileSpreadsheet size={13} /> Export Excel</button>
                  <button type="button" onClick={() => exportFiltered('csv')} className={BTN}><Download size={13} /> CSV</button>
                  <button type="button" onClick={printFiltered} className={BTN}><Printer size={13} /> Print / PDF</button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 text-xs">
                <thead className="mp-thead bg-[#1e293b]">
                  <tr>
                    <th className={TH}>ID</th><th className={TH}>Punch Card</th><th className={TH}>Name</th><th className={TH}>Designation</th><th className={TH}>Department</th>
                    <th className={TH}>Category</th><th className={TH}>Section</th><th className={TH}>Grade</th><th className={TH}>Line</th><th className={TH}>Gender</th>
                    {vis.mobile && <th className={TH}>Mobile</th>}
                    {vis.emergencyPhone && <th className={TH}>Emergency Phone</th>}
                    {vis.bloodEducation && <th className={TH}>Blood</th>}
                    {vis.currentSalary && <th className={TH}>Current Salary</th>}
                    {vis.nid && <th className={TH}>National ID</th>}
                    {vis.tin && <th className={TH}>TIN</th>}
                    {vis.bankAccount && <th className={TH}>Bank Account No</th>}
                    {vis.mobileAccount && <th className={TH}>Mobile A/C No</th>}
                    {vis.address && <th className={TH}>Present Address</th>}
                    {vis.address && <th className={TH}>Permanent Address</th>}
                    <th className={TH}>Joining Date</th><th className={TH}>Service Year</th>
                    <th className={TH}>Age</th><th className={TH}>Status</th>{editable && <th className={`${TH} text-right`}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.length === 0 && (
                    <tr><td colSpan={dirColCount} className="px-4 py-12 text-center text-xs text-slate-400">
                      {employees.length === 0 ? 'No employee records yet.' : 'No employees match the current search and filters.'}
                    </td></tr>
                  )}
                  {pageRows.map(e => (
                    <tr key={e.empId} onClick={() => selectRow(e.empId)} className="cursor-pointer hover:bg-emerald-400/[0.06]">
                      <td className={`${TD} font-bold text-emerald-300`}>{e.empId}</td>
                      <td className={TD}>{e.punchCard || '—'}</td>
                      <td className={`${TD} font-semibold text-slate-100`}>{e.name}</td>
                      <td className={TD}>{e.designation || '—'}</td>
                      <td className={TD}><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: DEPT_COLORS[e.department] }} />{e.department}</td>
                      <td className={TD}>{e.category}</td>
                      <td className={TD}>{e.section || '—'}</td>
                      <td className={`${TD} font-semibold`}>{e.grade || '—'}</td>
                      <td className={TD}>{e.line || '—'}</td>
                      <td className={TD}><span style={{ color: e.gender === 'Female' ? FEMALE_COLOR : e.gender === 'Male' ? MALE_COLOR : undefined }}>{e.gender || '—'}</span></td>
                      {vis.mobile && <td className={TD}>{e.mobile ? <span className="inline-flex items-center gap-1"><Phone size={11} className="text-slate-500" />{e.mobile}</span> : '—'}</td>}
                      {vis.emergencyPhone && <td className={TD}>{e.emergencyPhone || '—'}</td>}
                      {vis.bloodEducation && <td className={TD}>{e.bloodGroup || '—'}</td>}
                      {vis.currentSalary && <td className={`${TD} tabular-nums`}>{salaryOf(e.currentSalary) === null ? '—' : fmtN(salaryOf(e.currentSalary) as number)}</td>}
                      {vis.nid && <td className={TD}>{e.nid || '—'}</td>}
                      {vis.tin && <td className={TD}>{e.tin || '—'}</td>}
                      {vis.bankAccount && <td className={TD}>{e.bankAccount || '—'}</td>}
                      {vis.mobileAccount && <td className={TD}>{e.mobileAccount || '—'}</td>}
                      {vis.address && <td className={`${TD} max-w-[220px] truncate`} title={e.address}>{e.address || '—'}</td>}
                      {vis.address && <td className={`${TD} max-w-[220px] truncate`} title={e.permanentAddress}>{e.permanentAddress || '—'}</td>}
                      <td className={TD}>{prettyDate(e.joiningDate)}</td>
                      <td className={`${TD} tabular-nums`}>{fmtService(serviceOf(e)) || '—'}</td>
                      <td className={`${TD} tabular-nums`}>{fmtAge(ageOf(e))}</td>
                      <td className={TD}><StatusBadge status={e.status} /></td>
                      {editable && (
                        <td className={`${TD} text-right`} onClick={ev => ev.stopPropagation()}>
                          <button type="button" onClick={() => openEdit(e)} aria-label={`Edit ${e.name}`} className="rounded p-1.5 text-slate-400 hover:bg-emerald-500/15 hover:text-emerald-300"><Pencil size={13} /></button>
                          <button type="button" onClick={() => askDelete(e)} aria-label={`Delete ${e.name}`} className="rounded p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"><Trash2 size={13} /></button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={safePage} pages={pages} total={filtered.length} size={pageSize} onPage={setPage} onSize={s => { setPageSize(s); setPage(1); setSepPage(1); setMatPage(1); }} />
          </div>
        </section>
      )}

      {/* SEPARATION REGISTER */}
      {tab === 'separation' && (
        <section className={CARD}>
          <div className="space-y-3 border-b border-slate-700/60 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-100">Separation / Lefty Register</h3>
                <p className="text-[11px] text-slate-400">{fmtN(sepRows.length)} record(s) • service year is counted up to the separation date</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={!editable} onClick={() => openSep()} className={BTN_DANGER}><LogOut size={13} /> Record Separation</button>
                <button type="button" disabled={!editable || regImp?.busy} onClick={() => pickRegisterFile('separation')} title={editable ? 'Excel / CSV with Employee ID No, Separation Type, Separation Date, Remarks' : 'Unlock to Edit to import'} className={BTN_ACCENT}><Upload size={13} /> Import Separation Excel/CSV</button>
                <button type="button" onClick={() => downloadRegisterSample('separation')} className={BTN}><Download size={13} /> Download Sample</button>
                <button type="button" onClick={() => exportSep('xlsx')} className={BTN_ACCENT}><FileSpreadsheet size={13} /> Excel</button>
                <button type="button" onClick={() => exportSep('csv')} className={BTN}><Download size={13} /> CSV</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => { setSepFilter(f => ({ ...f, type: '' })); setSepPage(1); }} aria-pressed={!sepFilter.type}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:bg-[#1e293b] ${!sepFilter.type ? 'border-rose-400/60 bg-rose-500/10 text-rose-300' : 'border-slate-700/60 text-slate-300'}`}>
                All<span className="rounded-full bg-slate-700/50 px-1.5 text-[10px] font-extrabold tabular-nums text-slate-100">{fmtN([...sepTypeCounts.values()].reduce((a, b) => a + b, 0))}</span>
              </button>
              {SEPARATION_TYPES.map((t, i) => (
                <button key={t} type="button" onClick={() => { setSepFilter(f => ({ ...f, type: f.type === t ? '' : t })); setSepPage(1); }} aria-pressed={sepFilter.type === t}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:bg-[#1e293b] ${sepFilter.type === t ? 'border-rose-400/60 bg-rose-500/10 text-rose-300' : 'border-slate-700/60 text-slate-300'}`}>
                  {i + 1}. {t}<span className="rounded-full bg-slate-700/50 px-1.5 text-[10px] font-extrabold tabular-nums text-slate-100">{fmtN(sepTypeCounts.get(t) || 0)}</span>
                </button>
              ))}
              {(sepTypeCounts.get('__none') || 0) > 0 && (
                <button type="button" onClick={() => { setSepFilter(f => ({ ...f, type: f.type === '__none' ? '' : '__none' })); setSepPage(1); }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${sepFilter.type === '__none' ? 'border-rose-400/60 bg-rose-500/10 text-rose-300' : 'border-slate-700/60 text-slate-300'}`}>
                  Not specified<span className="rounded-full bg-slate-700/50 px-1.5 text-[10px] font-extrabold text-slate-100">{fmtN(sepTypeCounts.get('__none') || 0)}</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
              <input value={sepFilter.q} onChange={e => { setSepFilter(f => ({ ...f, q: e.target.value })); setSepPage(1); }} placeholder="Search ID / name" aria-label="Search separation register" className={`${INPUT} col-span-2 md:col-span-1`} />
              <select aria-label="Department" value={sepFilter.department} onChange={e => { setSepFilter(f => ({ ...f, department: e.target.value })); setSepPage(1); }} className={INPUT}>
                <option value="">All Departments</option>{DEPARTMENTS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select aria-label="Month" value={sepFilter.month} onChange={e => { setSepFilter(f => ({ ...f, month: e.target.value })); setSepPage(1); }} className={INPUT}>
                <option value="">All Months</option>
                {sepMonths.map(m => <option key={m} value={m}>{new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })}</option>)}
              </select>
              <input type="date" aria-label="Separated from" value={sepFilter.from} onChange={e => { setSepFilter(f => ({ ...f, from: e.target.value })); setSepPage(1); }} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`} />
              <input type="date" aria-label="Separated to" value={sepFilter.to} onChange={e => { setSepFilter(f => ({ ...f, to: e.target.value })); setSepPage(1); }} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead className="mp-thead bg-[#1e293b]">
                <tr>
                  <th className={TH}>ID</th><th className={TH}>Name</th><th className={TH}>Designation</th><th className={TH}>Department</th><th className={TH}>Joining Date</th>
                  <th className={TH}>Separation Date</th><th className={TH}>Type</th><th className={TH}>Service Year</th><th className={TH}>Remarks</th>{editable && <th className={`${TH} text-right`}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {sepRows.length === 0 && <tr><td colSpan={editable ? 10 : 9} className="px-4 py-12 text-center text-xs text-slate-400">No separation records match.</td></tr>}
                {sepRows.slice((sepSafe - 1) * pageSize, sepSafe * pageSize).map(e => (
                  <tr key={e.empId} className="hover:bg-emerald-400/[0.06]">
                    <td className={`${TD} font-bold text-emerald-300`}>{e.empId}</td>
                    <td className={`${TD} font-semibold text-slate-100`}>{e.name}</td>
                    <td className={TD}>{e.designation || '—'}</td>
                    <td className={TD}>{e.department}</td>
                    <td className={TD}>{prettyDate(e.joiningDate)}</td>
                    <td className={TD}>{prettyDate(e.separationDate)}</td>
                    <td className={TD}><span className="inline-flex rounded-full border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[10.5px] font-bold text-rose-300">{e.separationType || 'Not specified'}</span></td>
                    <td className={`${TD} tabular-nums`}>{fmtService(serviceOf(e)) || '—'}</td>
                    <td className={`${TD} max-w-[260px] truncate`} title={e.separationRemarks}>{e.separationRemarks || '—'}</td>
                    {editable && (
                      <td className={`${TD} text-right`}>
                        <button type="button" onClick={() => openSep(e.empId)} aria-label={`Edit separation of ${e.name}`} className="rounded p-1.5 text-slate-400 hover:bg-emerald-500/15 hover:text-emerald-300"><Pencil size={13} /></button>
                        <button type="button" onClick={() => askReinstate(e)} aria-label={`Reinstate ${e.name}`} title="Reinstate as Active" className="rounded p-1.5 text-slate-400 hover:bg-emerald-500/15 hover:text-emerald-300"><RotateCcw size={13} /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={sepSafe} pages={sepPages} total={sepRows.length} size={pageSize} onPage={setSepPage} onSize={s => { setPageSize(s); setPage(1); setSepPage(1); setMatPage(1); }} />
        </section>
      )}

      {/* MATERNITY REGISTER */}
      {tab === 'maternity' && (
        <section className={CARD}>
          <div className="space-y-3 border-b border-slate-700/60 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-100">Maternity Leave Register</h3>
                <p className="text-[11px] text-slate-400">{fmtN(matRows.length)} employee(s) currently on maternity leave</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={!editable} onClick={() => openMat()} className={BTN}><Baby size={13} /> Assign Maternity Leave</button>
                <button type="button" disabled={!editable || regImp?.busy} onClick={() => pickRegisterFile('maternity')} title={editable ? 'Excel / CSV with Employee ID No, Maternity Start Date, Expected Return Date, Remarks' : 'Unlock to Edit to import'} className={BTN_ACCENT}><Upload size={13} /> Import Maternity Excel/CSV</button>
                <button type="button" onClick={() => downloadRegisterSample('maternity')} className={BTN}><Download size={13} /> Download Sample</button>
                <button type="button" onClick={() => exportMat('xlsx')} className={BTN_ACCENT}><FileSpreadsheet size={13} /> Excel</button>
                <button type="button" onClick={() => exportMat('csv')} className={BTN}><Download size={13} /> CSV</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <input value={matFilter.q} onChange={e => { setMatFilter(f => ({ ...f, q: e.target.value })); setMatPage(1); }} placeholder="Search ID / name" aria-label="Search maternity register" className={INPUT} />
              <select aria-label="Department" value={matFilter.department} onChange={e => { setMatFilter(f => ({ ...f, department: e.target.value })); setMatPage(1); }} className={INPUT}>
                <option value="">All Departments</option>{DEPARTMENTS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead className="mp-thead bg-[#1e293b]">
                <tr>
                  <th className={TH}>ID</th><th className={TH}>Name</th><th className={TH}>Designation</th><th className={TH}>Department</th><th className={TH}>Leave Start</th>
                  <th className={TH}>Expected Return</th><th className={TH}>Days On Leave</th><th className={TH}>Return Status</th>{editable && <th className={`${TH} text-right`}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {matRows.length === 0 && <tr><td colSpan={editable ? 9 : 8} className="px-4 py-12 text-center text-xs text-slate-400">No employees are on maternity leave.</td></tr>}
                {matRows.slice((matSafe - 1) * pageSize, matSafe * pageSize).map(e => {
                  const today = todayISO();
                  const overdue = !!e.maternityExpectedReturn && e.maternityExpectedReturn < today;
                  const left = e.maternityExpectedReturn ? diffDays(today, e.maternityExpectedReturn) : null;
                  return (
                    <tr key={e.empId} className="hover:bg-emerald-400/[0.06]">
                      <td className={`${TD} font-bold text-emerald-300`}>{e.empId}</td>
                      <td className={`${TD} font-semibold text-slate-100`}>{e.name}</td>
                      <td className={TD}>{e.designation || '—'}</td>
                      <td className={TD}>{e.department}</td>
                      <td className={TD}>{prettyDate(e.maternityStartDate)}</td>
                      <td className={TD}>{prettyDate(e.maternityExpectedReturn)}</td>
                      <td className={`${TD} tabular-nums`}>{e.maternityStartDate ? `${Math.max(0, diffDays(e.maternityStartDate, today))} d` : '—'}</td>
                      <td className={TD}>
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${overdue ? 'border-rose-400/30 bg-rose-500/10 text-rose-300' : 'border-violet-400/30 bg-violet-500/10 text-violet-200'}`}>
                          {left === null ? 'On leave' : overdue ? `Overdue ${-left} d` : left === 0 ? 'Returns today' : `${left} d to return`}
                        </span>
                      </td>
                      {editable && (
                        <td className={`${TD} text-right`}>
                          <button type="button" onClick={() => returnToActive(e)} className={`${BTN_ACCENT} !px-2.5 !py-1`}><RotateCcw size={12} /> Return to Active</button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager page={matSafe} pages={matPages} total={matRows.length} size={pageSize} onPage={setMatPage} onSize={s => { setPageSize(s); setPage(1); setSepPage(1); setMatPage(1); }} />
        </section>
      )}

      <p className="mp-skin flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
        <CheckCircle2 size={12} className="text-emerald-400" />
        Stored in Firestore ({collectionId}) and on this device ({localKey}). HRMS files are processed in memory only. Service year = decimal years from joining date (to the separation date once separated).
        <CalendarDays size={12} className="ml-1" /> Dates in files are read as dd/mm/yyyy unless written yyyy-mm-dd.
      </p>

      {/* EMPLOYEE FORM */}
      {form && (
        <Modal title={form.mode === 'add' ? 'Add New Joiner' : `Edit Employee — ${form.draft.empId}`} icon={form.mode === 'add' ? UserPlus : Pencil} wide onClose={() => setForm(null)}
          footer={<>
            {form.error && <span role="alert" className="mr-auto text-[11px] font-semibold text-rose-300">{form.error}</span>}
            <button type="button" onClick={() => setForm(null)} className={BTN}>Cancel</button>
            <button type="button" onClick={submitForm} className={BTN_PRIMARY}><Save size={13} /> {form.mode === 'add' ? 'Add Employee' : 'Update Employee'}</button>
          </>}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Employee ID *"><input value={form.draft.empId} disabled={form.mode === 'edit'} onChange={e => patchDraft({ empId: e.target.value })} className={INPUT} autoFocus={form.mode === 'add'} /></Field>
            <Field label="Full Name *"><input value={form.draft.name} onChange={e => patchDraft({ name: e.target.value })} className={INPUT} /></Field>
            <Field label="Department *">
              <select value={form.draft.department} onChange={e => patchDraft({ department: e.target.value as Department })} className={INPUT}>{DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}</select>
            </Field>
            <Field label="Designation" hint="Pick a standard designation or type your own — typed text is matched to the standard list.">
              <input list="tmd-desig-list" value={form.draft.designation} onChange={e => patchDraft({ designation: e.target.value })} className={INPUT} />
              <datalist id="tmd-desig-list">{(DEPT_DESIGNATIONS[form.draft.department] || []).filter(n => !/^Others/.test(n)).map(n => <option key={n} value={n} />)}</datalist>
            </Field>
            <Field label="Category *">
              <select value={form.draft.category} onChange={e => { const category = e.target.value as Category; setForm(f => (f ? { ...f, catTouched: true, draft: { ...f.draft, category } } : f)); }} className={INPUT}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Gender *">
              <select value={form.draft.gender} onChange={e => patchDraft({ gender: e.target.value as Gender })} className={INPUT}>
                <option value="">Select…</option><option value="Male">Male</option><option value="Female">Female</option>
              </select>
            </Field>
            {vis.mobile && <Field label="Mobile"><input value={form.draft.mobile} inputMode="tel" onChange={e => patchDraft({ mobile: e.target.value })} className={INPUT} placeholder="01XXXXXXXXX" /></Field>}
            {vis.emergencyPhone && <Field label="Emergency Phone"><input value={form.draft.emergencyPhone} inputMode="tel" onChange={e => patchDraft({ emergencyPhone: e.target.value })} className={INPUT} placeholder="01XXXXXXXXX" /></Field>}
            <Field label="Punch Card"><input value={form.draft.punchCard} onChange={e => patchDraft({ punchCard: e.target.value })} className={INPUT} /></Field>
            <Field label="Grade" hint="e.g. W-1 … W-4 (workers), E-1 … E-4 (staff)"><input value={form.draft.grade} list="tmd-grade-list" onChange={e => patchDraft({ grade: e.target.value })} className={INPUT} />
              <datalist id="tmd-grade-list">{['W-1', 'W-2', 'W-3', 'W-4', 'E-1', 'E-2', 'E-3', 'E-4'].map(g => <option key={g} value={g} />)}</datalist>
            </Field>
            <Field label="Line"><input value={form.draft.line} onChange={e => patchDraft({ line: e.target.value })} className={INPUT} /></Field>
            <Field label="Section"><input value={form.draft.section} onChange={e => patchDraft({ section: e.target.value })} className={INPUT} /></Field>
            <Field label="SubSection"><input value={form.draft.subSection} onChange={e => patchDraft({ subSection: e.target.value })} className={INPUT} /></Field>
            {vis.bloodEducation && <Field label="Blood Group">
              <select value={form.draft.bloodGroup} onChange={e => patchDraft({ bloodGroup: e.target.value })} className={INPUT}>
                <option value="">Unknown</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </Field>}
            {vis.bloodEducation && <Field label="Education"><input value={form.draft.education} onChange={e => patchDraft({ education: e.target.value })} className={INPUT} /></Field>}
            <Field label="Confirmation Date"><input type="date" value={form.draft.confirmationDate} onChange={e => patchDraft({ confirmationDate: e.target.value })} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`} /></Field>
            <Field label="Joining Date *"><input type="date" value={form.draft.joiningDate} onChange={e => patchDraft({ joiningDate: e.target.value })} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`} /></Field>
            <Field label="Date of Birth"><input type="date" value={form.draft.dob} onChange={e => patchDraft({ dob: e.target.value })} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2"><p className={LABEL}>Age (auto)</p><p className="text-sm font-extrabold text-emerald-200">{fmtAge(isoOk(form.draft.dob) ? calcAge(form.draft.dob) : form.draft.age)}</p></div>
              <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2"><p className={LABEL}>Service Year (auto)</p><p className="text-sm font-extrabold text-emerald-200">{fmtService(serviceOf(form.draft)) || '—'}</p></div>
            </div>
          </div>
          {form.mode === 'edit' && form.draft.status !== 'Active' && (
            <p className="mt-3 text-[11px] text-slate-400">Status is <b className="text-slate-200">{form.draft.status}</b> — use the separation / maternity entries (or Reinstate) to change it.</p>
          )}
        </Modal>
      )}

      {/* SEPARATION MODAL */}
      {sepForm && (
        <Modal title="Separation / Lefty Entry" icon={LogOut} onClose={() => setSepForm(null)}
          footer={<>
            {sepForm.error && <span role="alert" className="mr-auto text-[11px] font-semibold text-rose-300">{sepForm.error}</span>}
            <button type="button" onClick={() => setSepForm(null)} className={BTN}>Cancel</button>
            <button type="button" onClick={submitSep} className={BTN_DANGER}><LogOut size={13} /> Confirm Separation</button>
          </>}>
          <div className="space-y-3">
            <Field label="Employee ID *"><input value={sepForm.idInput} autoFocus onChange={e => setSepForm({ ...sepForm, idInput: e.target.value, error: '' })} placeholder="Type the Employee ID" className={INPUT} /></Field>
            {sepForm.idInput.trim() && !sepTarget && <p className="text-[11px] font-semibold text-rose-300">No employee with ID “{sepForm.idInput.trim()}” in {unit}.</p>}
            {sepTarget && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-700/60 bg-[#0f172a] p-3 sm:grid-cols-3">
                <Info label="Name" value={sepTarget.name} />
                <Info label="Designation" value={sepTarget.designation} />
                <Info label="Department" value={sepTarget.department} />
                <Info label="Joining Date" value={prettyDate(sepTarget.joiningDate)} />
                <Info label="Current Status" value={sepTarget.status} />
                <Info label="Service Year (to separation date)" value={isoOk(sepForm.date) ? fmtService(yearsBetween(sepTarget.joiningDate, sepForm.date)) : ''} />
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Separation Type *">
                <select value={sepForm.type} onChange={e => setSepForm({ ...sepForm, type: e.target.value, error: '' })} className={INPUT}>
                  <option value="">Select type…</option>{SEPARATION_TYPES.map((t, i) => <option key={t} value={t}>{i + 1}. {t}</option>)}
                </select>
              </Field>
              <Field label="Separation Date *"><input type="date" value={sepForm.date} onChange={e => setSepForm({ ...sepForm, date: e.target.value, error: '' })} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`} /></Field>
            </div>
            <Field label="Remarks"><textarea value={sepForm.remarks} rows={2} onChange={e => setSepForm({ ...sepForm, remarks: e.target.value })} className={INPUT} /></Field>
          </div>
        </Modal>
      )}

      {/* MATERNITY MODAL */}
      {matForm && (
        <Modal title="Assign Maternity Leave" icon={Baby} onClose={() => setMatForm(null)}
          footer={<>
            {matForm.error && <span role="alert" className="mr-auto text-[11px] font-semibold text-rose-300">{matForm.error}</span>}
            <button type="button" onClick={() => setMatForm(null)} className={BTN}>Cancel</button>
            <button type="button" onClick={submitMat} className={BTN_PRIMARY}><Baby size={13} /> Assign Leave</button>
          </>}>
          <div className="space-y-3">
            <Field label="Employee ID *"><input value={matForm.idInput} autoFocus onChange={e => setMatForm({ ...matForm, idInput: e.target.value, error: '' })} placeholder="Type the Employee ID" className={INPUT} /></Field>
            {matForm.idInput.trim() && !matTarget && <p className="text-[11px] font-semibold text-rose-300">No employee with ID “{matForm.idInput.trim()}” in {unit}.</p>}
            {matTarget && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-700/60 bg-[#0f172a] p-3 sm:grid-cols-3">
                <Info label="Name" value={matTarget.name} /><Info label="Designation" value={matTarget.designation} /><Info label="Department" value={matTarget.department} />
                <Info label="Gender" value={matTarget.gender} /><Info label="Joining Date" value={prettyDate(matTarget.joiningDate)} /><Info label="Current Status" value={matTarget.status} />
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Leave Start Date *">
                <input type="date" value={matForm.start} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`}
                  onChange={e => setMatForm({ ...matForm, start: e.target.value, ret: !matForm.retTouched && isoOk(e.target.value) ? addDaysISO(e.target.value, MATERNITY_DAYS) : matForm.ret, error: '' })} />
              </Field>
              <Field label="Expected Return Date *" hint={`Defaults to ${MATERNITY_DAYS / 7} weeks after the start date.`}>
                <input type="date" value={matForm.ret} className={`${INPUT} ${isDark ? '[color-scheme:dark]' : ''}`} onChange={e => setMatForm({ ...matForm, ret: e.target.value, retTouched: true, error: '' })} />
              </Field>
            </div>
          </div>
        </Modal>
      )}

      {/* IMPORT MODAL */}
      {imp && (
        <Modal title="HRMS Excel / CSV Import" icon={FileSpreadsheet} wide onClose={() => setImp(null)}
          footer={<>
            <button type="button" onClick={() => setImp(null)} className={BTN}>Cancel</button>
            <button type="button" onClick={applyImport} disabled={!imp.preview || imp.preview.parsed.length === 0 || (imp.preview.stats.newCount + imp.preview.stats.updated === 0)} className={BTN_PRIMARY}>
              <Upload size={13} /> {imp.preview ? `Import ${fmtN(imp.preview.stats.newCount + imp.preview.stats.updated)} record(s)` : 'Import'}
            </button>
          </>}>
          {imp.busy && <p className="flex items-center gap-2 text-xs font-semibold text-emerald-300"><RefreshCw size={13} className="animate-spin" /> Reading file…</p>}
          {imp.error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">{imp.error}</p>}
          {imp.scan && !imp.preview && !imp.busy && (
            <div className="space-y-3">
              <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200">
                Could not find the required column(s): {missingRequired(imp.scan.map).map(f => FIELD_LABEL[f]).join(', ')}. The header row was matched on {Object.keys(imp.scan.map).length} column(s) in “{imp.scan.fileName}”.
              </p>
              {Object.keys(imp.scan.map).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(imp.scan.map) as FieldKey[]).map(f => <span key={f} className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200">{normText((imp.scan?.rows[imp.scan.headerIdx] || [])[imp.scan?.map[f] as number])} → {FIELD_LABEL[f]}</span>)}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={imp.aiBusy} onClick={() => void runAiMatch()} className={BTN_PRIMARY}><Sparkles size={13} className={imp.aiBusy ? 'animate-pulse' : ''} /> {imp.aiBusy ? 'Matching…' : 'Smart AI Column Match'}</button>
                <span className="text-[10.5px] text-slate-500">Sends only the header row + 2 sample rows (identity / pay columns blanked) to the AI and maps every shuffled column automatically. Or use Download HRMS Template for the expected layout.</span>
              </div>
              {imp.aiNote && <p className="text-[11px] font-semibold text-amber-200">{imp.aiNote}</p>}
            </div>
          )}
          {imp.preview && (() => {
            const p = imp.preview;
            const tone = (k: string) => (k === 'new' ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300' : k === 'update' ? 'border-amber-400/30 bg-amber-500/10 text-amber-200' : 'border-slate-700/60 text-slate-400');
            return (
              <div className="space-y-4">
                <p className="text-xs text-slate-400">File: <b className="text-slate-100">{p.fileName}</b> • {fmtN(p.stats.total)} data row(s) read</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {([['New', p.stats.newCount, '#10b981'], ['Updated', p.stats.updated, '#f59e0b'], ['Unchanged', p.stats.unchanged, '#94a3b8'], ['Invalid', p.stats.invalid, '#f43f5e']] as [string, number, string][]).map(([l, v, c]) => (
                    <div key={l} className="rounded-xl border border-slate-700/60 bg-[#0f172a] px-3 py-2"><p className={LABEL}>{l}</p><p className="text-xl font-extrabold tabular-nums" style={{ color: c }}>{fmtN(v)}</p></div>
                  ))}
                </div>
                {(p.stats.duplicates > 0 || p.stats.noGender > 0 || p.stats.badDates > 0) && (
                  <ul className="space-y-0.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-200">
                    {p.stats.duplicates > 0 && <li>• {fmtN(p.stats.duplicates)} duplicate Employee ID row(s) in the file — merged into one employee (the last occurrence wins); no duplicate records are created.</li>}
                    {p.stats.noGender > 0 && <li>• {fmtN(p.stats.noGender)} row(s) have no recognisable gender (left blank — they will not count in Male / Female splits).</li>}
                    {p.stats.badDates > 0 && <li>• {fmtN(p.stats.badDates)} date value(s) could not be read and were skipped.</li>}
                  </ul>
                )}
                <div>
                  <p className={LABEL}>Detected columns</p>
                  <div className="flex flex-wrap gap-1.5">
                    {p.mapped.map(m => <span key={m.field} className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200">{m.header} → {FIELD_LABEL[m.field]}</span>)}
                    {p.unmapped.map(u => <span key={u} className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-sky-300" title="Not a core field — stored per employee as an additional HRMS field">{u} (extra)</span>)}
                    {p.excluded.map((u, i) => <span key={`${u}-${i}`} className="rounded-full border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-rose-300" title="Garbled Bijoy-Bangla header — skipped">{u} (skipped)</span>)}
                  </div>
                  {p.unmapped.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button type="button" disabled={imp.aiBusy} onClick={() => void runAiMatch()} className={BTN_ACCENT}><Sparkles size={13} className={imp.aiBusy ? 'animate-pulse' : ''} /> {imp.aiBusy ? 'Matching…' : 'Smart AI Column Match'}</button>
                      <span className="text-[10.5px] text-slate-500">Extra columns are kept as additional fields. To place one of them in a core field instead, send only the header row + 2 sample rows (identity / pay / address columns blanked) to the AI.</span>
                    </div>
                  )}
                  {imp.aiNote && <p className="mt-2 text-[11px] font-semibold text-emerald-300">{imp.aiNote}</p>}
                </div>
                {p.rows.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-700/60">
                    <table className="w-full border-separate border-spacing-0 text-xs">
                      <thead className="mp-thead bg-[#1e293b]"><tr><th className={TH}>Row</th><th className={TH}>Action</th><th className={TH}>ID</th><th className={TH}>Name</th><th className={TH}>Department</th><th className={TH}>Designation</th><th className={TH}>Gender</th><th className={TH}>Status</th></tr></thead>
                      <tbody>
                        {p.rows.slice(0, 12).map(r => (
                          <tr key={`${r.rowNo}-${r.emp.empId}`}>
                            <td className={`${TD} tabular-nums`}>{r.rowNo}</td>
                            <td className={TD}><span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${tone(r.kind)}`} title={r.changed.join(', ')}>{r.kind === 'new' ? 'New' : r.kind === 'update' ? `Update (${r.changed.length})` : 'Unchanged'}</span></td>
                            <td className={`${TD} font-bold text-emerald-300`}>{r.emp.empId}</td><td className={TD}>{r.emp.name}</td><td className={TD}>{r.emp.department}</td>
                            <td className={TD}>{r.emp.designation || '—'}</td><td className={TD}>{r.emp.gender || '—'}</td><td className={TD}>{r.emp.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {p.rows.length > 12 && <p className="border-t border-slate-700/40 px-3 py-1.5 text-[10.5px] text-slate-500">…and {fmtN(p.rows.length - 12)} more row(s).</p>}
                  </div>
                )}
                {p.invalid.length > 0 && (
                  <div>
                    <p className={LABEL}>Skipped rows</p>
                    <ul className="max-h-24 space-y-0.5 overflow-y-auto text-[11px] text-rose-300">
                      {p.invalid.slice(0, 20).map(i => <li key={i.rowNo}>Row {i.rowNo}: {i.reason}</li>)}
                      {p.invalid.length > 20 && <li>…and {p.invalid.length - 20} more.</li>}
                    </ul>
                  </div>
                )}
                <p className="text-[10.5px] text-slate-500">Employees are matched by Employee ID (trimmed, upper-case): existing ones are updated with the values present in the file (blank cells never erase stored data), unknown IDs are added — nothing is duplicated. Maternity Leave / Separated status is preserved. {autoSave ? 'Auto-Save is ON — changes are stored automatically.' : 'Auto-Save is OFF — press Save Data afterwards.'}</p>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* MATERNITY / SEPARATION REGISTER IMPORT MODAL */}
      {regImp && (
        <Modal title={regImp.preview?.kind === 'maternity' ? 'Maternity Leave Excel / CSV Import' : regImp.preview?.kind === 'separation' ? 'Separation Register Excel / CSV Import' : 'Register Import'} icon={FileSpreadsheet} wide onClose={() => setRegImp(null)}
          footer={<>
            <button type="button" onClick={() => setRegImp(null)} className={BTN}>Cancel</button>
            <button type="button" onClick={applyRegisterImport} disabled={!regImp.preview || regImp.preview.rows.length === 0} className={BTN_PRIMARY}>
              <Upload size={13} /> {regImp.preview ? `Import ${fmtN(regImp.preview.rows.length)} record(s)` : 'Import'}
            </button>
          </>}>
          {regImp.busy && <p className="flex items-center gap-2 text-xs font-semibold text-emerald-300"><RefreshCw size={13} className="animate-spin" /> Reading file…</p>}
          {regImp.error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300">{regImp.error}</p>}
          {regImp.preview && (() => {
            const p = regImp.preview;
            return (
              <div className="space-y-4">
                <p className="text-xs text-slate-400">File: <b className="text-slate-100">{p.fileName}</b> — each row is linked to the employee master by Employee ID.</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {([['Ready to import', p.rows.length, '#10b981'], ['Invalid', p.invalid.length, '#f43f5e'], ['No register data (ignored)', p.skipped, '#94a3b8'], ['Duplicate IDs merged', p.duplicates, '#f59e0b']] as [string, number, string][]).map(([l, v, c]) => (
                    <div key={l} className="rounded-xl border border-slate-700/60 bg-[#0f172a] px-3 py-2"><p className={LABEL}>{l}</p><p className="text-xl font-extrabold tabular-nums" style={{ color: c }}>{fmtN(v)}</p></div>
                  ))}
                </div>
                {p.rows.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-700/60">
                    <table className="w-full border-separate border-spacing-0 text-xs">
                      <thead className="mp-thead bg-[#1e293b]"><tr><th className={TH}>Row</th><th className={TH}>ID</th><th className={TH}>Name</th><th className={TH}>Department</th><th className={TH}>Joining Date</th><th className={TH}>{p.kind === 'maternity' ? 'Leave' : 'Separation'}</th></tr></thead>
                      <tbody>
                        {p.rows.slice(0, 12).map(r => (
                          <tr key={`${r.rowNo}-${r.next.empId}`}>
                            <td className={`${TD} tabular-nums`}>{r.rowNo}</td>
                            <td className={`${TD} font-bold text-emerald-300`}>{r.next.empId}</td><td className={TD}>{r.next.name}</td><td className={TD}>{r.next.department}</td>
                            <td className={TD}>{prettyDate(r.next.joiningDate)}</td><td className={TD}>{r.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {p.rows.length > 12 && <p className="border-t border-slate-700/40 px-3 py-1.5 text-[10.5px] text-slate-500">…and {fmtN(p.rows.length - 12)} more row(s).</p>}
                  </div>
                )}
                {p.invalid.length > 0 && (
                  <div>
                    <p className={LABEL}>Skipped rows</p>
                    <ul className="max-h-24 space-y-0.5 overflow-y-auto text-[11px] text-rose-300">
                      {p.invalid.slice(0, 20).map(i => <li key={i.rowNo}>Row {i.rowNo}: {i.reason}</li>)}
                      {p.invalid.length > 20 && <li>…and {p.invalid.length - 20} more.</li>}
                    </ul>
                  </div>
                )}
                <p className="text-[10.5px] text-slate-500">{autoSave ? 'Auto-Save is ON — changes are stored automatically.' : 'Auto-Save is OFF — press Save Data afterwards.'} Service Year is recalculated for every imported employee.</p>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* CONFIRM */}
      {confirm && (
        <Modal title={confirm.title} icon={AlertTriangle} onClose={() => setConfirm(null)}
          footer={<>
            <button type="button" onClick={() => setConfirm(null)} className={BTN}>Cancel</button>
            <button type="button" onClick={() => { const c = confirm; setConfirm(null); c.onConfirm(); }} className={confirm.danger ? BTN_DANGER : BTN_PRIMARY}>{confirm.label}</button>
          </>}>
          <p className="text-xs leading-relaxed text-slate-300">{confirm.body}</p>
        </Modal>
      )}

      {toast && (
        <div role={toast.tone === 'ok' ? 'status' : 'alert'} className={`fixed bottom-5 right-5 z-[300] flex max-w-sm items-start gap-3 rounded-xl border bg-[#131c2e] px-4 py-3 text-xs font-semibold shadow-2xl ${toastTone}`}>
          <span className="flex-1 leading-snug">{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="shrink-0 font-bold opacity-70 hover:opacity-100" aria-label="Dismiss">×</button>
        </div>
      )}
    </div>
  );
};

export default TotalManpowerDatabase;
