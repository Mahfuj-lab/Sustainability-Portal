/**
 * Administration › General Store Monitoring
 * ---------------------------------------------------------------------------
 * File:   src/modules/GeneralStoreMonitoring.tsx
 * Scope:  one factory unit (`unitId`) – Firestore collection
 *         `admin_store_monitoring_${unitId}` + a lightweight localStorage cache.
 *
 * What it does
 *  1. Reads the Annual Budget workbook (.xlsx/.xls/.xlsb/.csv) and keeps ONLY
 *     "General office stationery" and "Production stationery" rows
 *     (each matching workbook row retained; Yearly / Monthly / Weekly budget derived).
 *  2. Reads the Weekly / Monthly Store-Issue workbook (or manual entry) and keeps ONLY
 *     budgeted items, auto-pricing every issue from the Budget `Rate`.
 *  3. Executive dashboard, early over-consumption warning, charts, two tables,
 *     Excel/CSV export and a corporate print / PDF layout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle, Check, ChevronDown, Download, FileSpreadsheet, Lock, Pencil, Plus,
  Printer, RefreshCw, Save, Search, SlidersHorizontal, Trash2, Unlock, Upload, X,
} from 'lucide-react';
import { firestoreRequest } from '../services/firestoreAuthClient';

/* ============================================================================
 * TYPES
 * ========================================================================== */
export interface GeneralStoreMonitoringProps {
  unitId: string;
  unitName: string;
  unitAddress: string;
  epyllionLogoUrl: string;
  currentUser: { full_name?: string; email?: string } | null;
  isDark: boolean;
  canEdit: boolean;
}
interface MatrixRow { item: BudgetItem; monthQty: number[]; totalQty: number; usedAmt: number; remaining: number; }

type Cat = 'General office stationery' | 'Production stationery';
type WeekNo = 1 | 2 | 3 | 4;
type Mode = 'epy' | 'light' | 'dark';
type Status = 'Safe' | 'Warning' | 'Over Budget';
type TabId = 'compare' | 'register';

interface BudgetItem {
  key: string;
  name: string;
  category: Cat;
  uom: string;
  rate: number;
  yearlyQty: number;
  yearlyAmt: number;
  rows: number;
}
interface BudgetMeta { fy: string; fileName: string; uploadedAt: string; uploadedBy: string; sheet: string; }
interface IssueEntry {
  id: string;
  date: string;      // YYYY-MM-DD
  month: string;     // YYYY-MM
  fy: string;        // 2026-27
  week: WeekNo;
  dept: string;
  itemKey: string;   // BudgetItem.key
  itemName: string;  // name as written in the issue file / form
  qty: number;
  remarks: string;
  source: 'Excel' | 'Manual';
  enteredBy: string;
  enteredAt: string; // ISO timestamp
}
interface StoreData {
  budget: BudgetItem[];
  meta: BudgetMeta | null;
  issues: IssueEntry[];
  aliases: Record<string, string>; // normalised issue name -> normalised budget name | IGNORE
  updatedAt: string;
  updatedBy: string;
}
interface SheetData { name: string; rows: unknown[][]; }

interface CompareRow {
  item: BudgetItem;
  yearlyQty: number; yearlyAmt: number;
  monthlyQty: number; monthlyAmt: number;
  weeklyQty: number; weeklyAmt: number;
  periodQty: number; periodAmt: number;
  issuedQty: number; usedAmt: number;
  remQty: number; remAmt: number;
  pct: number; status: Status;
}
interface RegisterRow { entry: IssueEntry; item: BudgetItem | null; rate: number; amount: number; category: string; uom: string; }
interface DeptRow { dept: string; qty: number; amt: number; share: number; }
interface WarnRow { item: BudgetItem; w12Qty: number; monthlyQty: number; pct: number; }

interface ColDef<T> {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  defaultOn: boolean;
  value: (r: T) => string | number;
  text: (r: T) => string;
  render?: (r: T) => ReactNode;
  foot?: (rows: T[]) => string;
}

/* ============================================================================
 * CONSTANTS
 * ========================================================================== */
const CATS: Cat[] = ['General office stationery', 'Production stationery'];
const WEEKS: WeekNo[] = [1, 2, 3, 4];
const IGNORE = '__ignore__';
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FY_MONTH_NAMES = ['July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March', 'April', 'May', 'June'];
const DEFAULT_DEPTS = ['Admin', 'Quality', 'Sewing', 'Cutting', 'Finishing', 'MCD', 'Maintenance', 'IE', 'Medical', 'Operation', 'Security', 'EPM', 'Accounts', 'IT', 'Marketing & Merchandising'];
const PAGE_SIZE = 100;
const CHUNK_CHARS = 600_000; // keeps every Firestore document well under the 1 MiB limit
const CACHE_LIMIT_CHARS = 1_500_000; // localStorage safety (5 MB quota shared with the whole portal)
const DONUT_COLORS = ['#008542', '#E59819', '#2563EB', '#9333EA', '#DC2626', '#0891B2', '#CA8A04', '#DB2777', '#64748B'];

interface Palette {
  canvas: string; card: string; cardSoft: string; border: string; text: string; muted: string;
  thead: string; theadText: string; accent: string; accent2: string; accentSoft: string;
  input: string; hover: string; rowAlt: string; track: string;
  safe: string; safeBg: string; warn: string; warnBg: string; over: string; overBg: string;
  shadow: string;
}
const PALETTES: Record<Mode, Palette> = {
  epy: {
    canvas: '#F4F7F6', card: '#FFFFFF', cardSoft: '#F8FAFC', border: '#CBD5E1', text: '#0F172A', muted: '#475569',
    thead: '#008542', theadText: '#FFFFFF', accent: '#008542', accent2: '#E59819', accentSoft: '#E6F4EC',
    input: '#FFFFFF', hover: '#F1F5F9', rowAlt: '#F8FAFC', track: '#E2E8F0',
    safe: '#047857', safeBg: '#DCFCE7', warn: '#B45309', warnBg: '#FEF3C7', over: '#B91C1C', overBg: '#FEE2E2',
    shadow: '0 1px 2px rgba(15,23,42,.06)',
  },
  light: {
    canvas: '#F8FAFC', card: '#FFFFFF', cardSoft: '#F8FAFC', border: '#E2E8F0', text: '#0F172A', muted: '#64748B',
    thead: '#047857', theadText: '#FFFFFF', accent: '#059669', accent2: '#E59819', accentSoft: '#ECFDF5',
    input: '#FFFFFF', hover: '#F1F5F9', rowAlt: '#F8FAFC', track: '#E2E8F0',
    safe: '#047857', safeBg: '#D1FAE5', warn: '#B45309', warnBg: '#FEF3C7', over: '#B91C1C', overBg: '#FEE2E2',
    shadow: '0 8px 24px -14px rgba(15,23,42,.25)',
  },
  dark: {
    canvas: '#0b1120', card: '#131c2e', cardSoft: '#0f1729', border: '#263449', text: '#E2E8F0', muted: '#94A3B8',
    thead: '#0f3d33', theadText: '#D1FAE5', accent: '#10b981', accent2: '#F59E0B', accentSoft: '#0e2a26',
    input: '#0b1120', hover: '#1a2640', rowAlt: '#111a2c', track: '#1e293b',
    safe: '#34D399', safeBg: '#0e3a2e', warn: '#FBBF24', warnBg: '#3a2c0a', over: '#F87171', overBg: '#3b1517',
    shadow: 'none',
  },
};

/* ============================================================================
 * SMALL HELPERS
 * ========================================================================== */
const num = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const x = parseFloat(v.replace(/[,\s৳]/g, ''));
    return Number.isFinite(x) ? x : 0;
  }
  return 0;
};
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
const normHeader = (v: unknown): string => str(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const normStr = (v: unknown): string => str(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const fmtN = (v: number, d = 2): string => (Number.isFinite(v) ? v : 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtQ = (v: number): string => (Number.isFinite(v) ? v : 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fmtPct = (v: number): string => (v >= 9999 ? '∞' : `${(Number.isFinite(v) ? v : 0).toFixed(1)}%`);
const pad2 = (n: number): string => String(n).padStart(2, '0');
const nowIso = (): string => new Date().toISOString();
const todayIso = (): string => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const safeJson = <T,>(s: string | null): T | null => { if (!s) return null; try { return JSON.parse(s) as T; } catch { return null; } };
const lsGet = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string): boolean => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const lsDel = (k: string): void => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
const escHtml = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : typeof e === 'string' ? e : 'Unknown error');

const fnv = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
};
const uid = (): string => `m_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/* ---------- dates / financial year (Bangladesh FY: Jul → Jun) ---------- */
const daysInMonth = (y: number, m: number): number => new Date(y, m, 0).getDate();
const monthKeyOf = (iso: string): string => iso.slice(0, 7);
const fyOfMonth = (mk: string): string => {
  const y = parseInt(mk.slice(0, 4), 10); const m = parseInt(mk.slice(5, 7), 10);
  const s = m >= 7 ? y : y - 1;
  return `${s}-${pad2((s + 1) % 100)}`;
};
const fyStart = (fy: string): number => parseInt(fy.slice(0, 4), 10);
const currentFy = (): string => fyOfMonth(todayIso().slice(0, 7));
const fyMonths = (fy: string): string[] => {
  const s = fyStart(fy);
  return [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].map(m => `${m >= 7 ? s : s + 1}-${pad2(m)}`);
};
const monthLabel = (mk: string): string => `${MONTH_SHORT[parseInt(mk.slice(5, 7), 10) - 1] ?? mk} ${mk.slice(0, 4)}`;
const weekOfDay = (d: number): WeekNo => (d <= 7 ? 1 : d <= 14 ? 2 : d <= 21 ? 3 : 4);
const weekOfIso = (iso: string): WeekNo => weekOfDay(parseInt(iso.slice(8, 10), 10) || 1);
const fmtDate = (iso: string): string => (iso.length >= 10 ? `${iso.slice(8, 10)}-${MONTH_SHORT[parseInt(iso.slice(5, 7), 10) - 1] ?? ''}-${iso.slice(0, 4)}` : iso);

const validYmd = (y: number, m: number, d: number): string | null => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
};
const MONTH_NAMES: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** Excel serial / Date / text → ISO date (day-first for dd/mm/yyyy, as used in Bangladesh). */
function parseDate(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : validYmd(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return null;
    const d = new Date(Math.round((Math.floor(v) - 25569) * 86400000));
    return validYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = str(v);
  if (!s) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return validYmd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) return validYmd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[-\s.,]+([A-Za-z]{3,9})[-\s.,]+(\d{2,4})/.exec(s);
  if (m) { const mo = MONTH_NAMES[m[2].slice(0, 3).toLowerCase()]; if (mo) return validYmd(m[3].length === 2 ? 2000 + +m[3] : +m[3], mo, +m[1]); }
  if (/^\d{5}(\.\d+)?$/.test(s)) return parseDate(parseFloat(s));
  return null;
}

/* ---------- units of measure ---------- */
const UOM_MAP: Record<string, string> = {
  rim: 'ream', ream: 'ream', pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', nos: 'pcs', no: 'pcs', each: 'pcs',
  pkt: 'pkt', pk: 'pkt', packet: 'pkt', pack: 'pkt', kg: 'kg', kgs: 'kg', ltr: 'ltr', liter: 'ltr', litre: 'ltr', l: 'ltr',
  mtr: 'meter', meter: 'meter', metre: 'meter', m: 'meter', dzn: 'doz', doz: 'doz', dozen: 'doz',
};
const uomNorm = (u: string): string => { const k = normStr(u).replace(/ /g, ''); return UOM_MAP[k] ?? k; };

/* ---------- department clean-up ---------- */
const DEPT_FIX: Record<string, string> = {
  opration: 'Operation', 'merketing & merchandising': 'Marketing & Merchandising', 'marketing & merchandising': 'Marketing & Merchandising',
  accounce: 'Accounts', accounts: 'Accounts',
};
const deptCanon = new Map<string, string>();
function cleanDept(v: unknown): string {
  const s = str(v);
  if (!s || /^(null|undefined|n\/a|na|nil|-)$/i.test(s)) return 'Unassigned';
  const k = s.toLowerCase();
  const fixed = DEPT_FIX[k];
  if (fixed) return fixed;
  const seen = deptCanon.get(k);
  if (seen) return seen;
  deptCanon.set(k, s);
  return s;
}

/* ============================================================================
 * ITEM-NAME MATCHING (exact → alias → fuzzy)
 * ========================================================================== */
const SPELL: Record<string, string> = {
  ribon: 'ribbon', rubbar: 'rubber', pattarn: 'pattern', sharpner: 'sharpener', ragister: 'register', envelop: 'envelope',
  numbaring: 'numbering', clipe: 'clip', busket: 'basket', towal: 'towel', stappler: 'stapler', markar: 'marker',
};
const STOP = new Set(['for', 'of', 'the', 'a', 'an', 'and', 'with', 'in', 'to', 'good', 'quality', 'new', 'type', 'a3', 'a4', 'a5', 'f', 'c', 'fc', 's', 'no', 'pcs', 'pc', 'nos']);
function tokenize(name: string): string[] {
  const out: string[] = [];
  for (const raw of name.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ')) {
    if (!raw || /^\d+$/.test(raw)) continue;
    let w = SPELL[raw] ?? raw;
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    w = SPELL[w] ?? w;
    if (!STOP.has(w)) out.push(w);
  }
  return out;
}

type MatchKind = 'exact' | 'alias' | 'fuzzy' | 'ignored' | 'none';
interface MatchResult { item: BudgetItem | null; kind: MatchKind; }
type Matcher = (name: string, uom: string, typeOk: boolean) => MatchResult;

function buildMatcher(budget: BudgetItem[], aliases: Record<string, string>, fuzzyOn: boolean): Matcher {
  const byNorm = new Map<string, BudgetItem[]>();
  const bySorted = new Map<string, BudgetItem[]>();
  const meta = budget.map(b => { const t = tokenize(b.name); return { b, set: new Set(t), sorted: [...t].sort().join('') }; });
  for (const b of budget) {
    const k = normStr(b.name);
    byNorm.set(k, [...(byNorm.get(k) ?? []), b]);
  }
  for (const m of meta) bySorted.set(m.sorted, [...(bySorted.get(m.sorted) ?? []), m.b]);
  const pick = (c: BudgetItem[], uom: string): BudgetItem => c.find(x => uomNorm(x.uom) === uom) ?? c[0];
  const cache = new Map<string, MatchResult>();
  return (name, uom, typeOk) => {
    const nk = normStr(name);
    const ck = `${nk}|${uom}|${typeOk ? 1 : 0}`;
    const hit = cache.get(ck);
    if (hit) return hit;
    const u = uomNorm(uom);
    let res: MatchResult = { item: null, kind: 'none' };
    const al = aliases[nk];
    if (al === IGNORE) res = { item: null, kind: 'ignored' };
    else if (al && byNorm.has(al)) res = { item: pick(byNorm.get(al) ?? [], u), kind: 'alias' };
    else {
      const toks = tokenize(name);
      const sorted = [...toks].sort().join('');
      const exact = byNorm.get(nk) ?? bySorted.get(sorted);
      if (exact && exact.length) res = { item: pick(exact, u), kind: 'exact' };
      else if (fuzzyOn && typeOk && toks.length) {
        const iset = new Set(toks);
        let best: BudgetItem | null = null; let bestScore = 0; let tie = false;
        for (const m of meta) {
          if (!m.set.size) continue;
          let inter = 0;
          for (const t of m.set) if (iset.has(t)) inter++;
          if (!inter) continue;
          const union = m.set.size + iset.size - inter;
          const jac = inter / union;
          const budgetInIssue = inter === m.set.size;
          const issueInBudget = inter === iset.size;
          const ok = (budgetInIssue && m.set.size >= 2) || (budgetInIssue && m.set.size === 1 && iset.size <= 2)
            || (issueInBudget && iset.size >= 2) || jac >= 0.6;
          if (!ok) continue;
          const score = jac + (budgetInIssue ? 0.05 : 0);
          if (score > bestScore + 1e-9) { best = m.b; bestScore = score; tie = false; }
          else if (Math.abs(score - bestScore) <= 1e-9 && best && normStr(best.name) !== normStr(m.b.name)) tie = true;
        }
        if (best && !tie) res = { item: pick(byNorm.get(normStr(best.name)) ?? [best], u), kind: 'fuzzy' };
      }
    }
    cache.set(ck, res);
    return res;
  };
}

/* ============================================================================
 * WORKBOOK READING  (.xlsx .xls .xlsb .csv)
 * ========================================================================== */
interface CfbEntry { content?: ArrayLike<number>; }
interface CfbApi { read: (data: Uint8Array, opts: { type: string }) => unknown; find: (cfb: unknown, path: string) => CfbEntry | null; }

/**
 * Minimal BIFF12 (.xlsb) reader. SheetJS aborts on workbooks that contain structured
 * table references in defined names ("Unsupported PtgList"), which is exactly what the
 * Store-Issue register uses, so we read cell values straight from the binary records.
 */
function readXlsbFallback(buf: ArrayBuffer): SheetData[] {
  const cfbApi = (XLSX as unknown as { CFB?: CfbApi }).CFB;
  if (!cfbApi) throw new Error('This .xlsb file could not be opened. Please save it as .xlsx and upload again.');
  const cfb = cfbApi.read(new Uint8Array(buf), { type: 'array' });
  const get = (p: string): Uint8Array | null => { const e = cfbApi.find(cfb, `/${p}`); return e && e.content ? Uint8Array.from(e.content) : null; };
  const dec = new TextDecoder('utf-16le');
  const each = (b: Uint8Array, cb: (t: number, o: number, dv: DataView) => void): void => {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let p = 0;
    while (p < b.length) {
      let t = b[p++];
      if (t & 0x80) t = (t & 0x7f) | ((b[p++] & 0x7f) << 7);
      let len = 0; let sh = 0;
      for (let i = 0; i < 4; i++) { const x = b[p++]; len += (x & 0x7f) * 2 ** sh; sh += 7; if (!(x & 0x80)) break; }
      cb(t, p, dv);
      p += len;
    }
  };
  const wstr = (dv: DataView, b: Uint8Array, o: number): { s: string; n: number } => {
    const n = dv.getUint32(o, true);
    return { s: dec.decode(b.subarray(o + 4, o + 4 + n * 2)), n: 4 + n * 2 };
  };
  const sst: string[] = [];
  const sb = get('xl/sharedStrings.bin');
  if (sb) each(sb, (t, o, dv) => { if (t === 19) sst.push(wstr(dv, sb, o + 1).s); });
  const wbb = get('xl/workbook.bin');
  if (!wbb) throw new Error('This .xlsb file could not be opened. Please save it as .xlsx and upload again.');
  const sheets: { name: string; rid: string }[] = [];
  each(wbb, (t, o, dv) => {
    if (t === 156) { const rid = wstr(dv, wbb, o + 8); const nm = wstr(dv, wbb, o + 8 + rid.n); sheets.push({ name: nm.s, rid: rid.s }); }
  });
  const relBytes = get('xl/_rels/workbook.bin.rels');
  const relXml = relBytes ? new TextDecoder().decode(relBytes) : '';
  const relMap: Record<string, string> = {};
  for (const m of relXml.match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = /Id="([^"]+)"/.exec(m); const tg = /Target="([^"]+)"/.exec(m);
    if (id && tg) relMap[id[1]] = tg[1].replace(/^\//, '').replace(/^xl\//, '');
  }
  const f64 = new DataView(new ArrayBuffer(8));
  const out: SheetData[] = [];
  for (const sh of sheets) {
    const target = relMap[sh.rid];
    const b = target ? get(`xl/${target}`) : null;
    if (!b) continue;
    const rows: unknown[][] = [];
    let R = -1;
    each(b, (t, o, dv) => {
      if (t === 0) { R = dv.getUint32(o, true); return; }
      if (t < 1 || t > 11 || R < 0) return;
      const C = dv.getUint32(o, true); const vo = o + 8;
      let v: unknown = null;
      switch (t) {
        case 2: {
          const rk = dv.getUint32(vo, true); let x: number;
          if (rk & 2) x = rk >> 2; else { f64.setUint32(0, 0, true); f64.setUint32(4, rk & 0xfffffffc, true); x = f64.getFloat64(0, true); }
          v = rk & 1 ? x / 100 : x; break;
        }
        case 4: case 10: v = dv.getUint8(vo) !== 0; break;
        case 5: case 9: v = dv.getFloat64(vo, true); break;
        case 6: case 8: v = wstr(dv, b, vo).s; break;
        case 7: v = sst[dv.getUint32(vo, true)] ?? null; break;
        default: v = null;
      }
      if (v === null || v === undefined) return;
      const row = rows[R] ?? (rows[R] = []);
      row[C] = v;
    });
    out.push({ name: sh.name, rows: Array.from(rows, r => r ?? []) });
  }
  return out;
}

async function readWorkbook(file: File): Promise<SheetData[]> {
  const buf = await file.arrayBuffer();
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const toSheets = (wb: XLSX.WorkBook): SheetData[] => wb.SheetNames.map(name => ({
    name,
    rows: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false }),
  }));
  try {
    const wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellFormula: false, cellHTML: false, cellStyles: false, cellNF: false, cellText: false, cellDates: false });
    return toSheets(wb);
  } catch (e) {
    if (ext === 'xlsb' || /unsupported/i.test(errMsg(e))) {
      try { return readXlsbFallback(buf); } catch (e2) { throw new Error(errMsg(e2)); }
    }
    throw new Error(`The file could not be read (${errMsg(e)}). Supported: .xlsx, .xls, .xlsb, .csv`);
  }
}

/* ---------- header detection helpers ---------- */
interface FieldSpec { exact: string[]; contains?: string[]; }
function mapColumns(header: unknown[], specs: Record<string, FieldSpec>): Record<string, number> {
  const norm = Array.from({ length: header.length }, (_, i) => normHeader(header[i]));
  const used = new Set<number>();
  const out: Record<string, number> = {};
  const order = Object.keys(specs);
  for (const key of order) {
    let idx = -1;
    for (const ex of specs[key].exact) { const i = norm.findIndex((h, n) => h === ex && !used.has(n)); if (i >= 0) { idx = i; break; } }
    if (idx < 0) for (const c of specs[key].contains ?? []) { const i = norm.findIndex((h, n) => h.includes(c) && !used.has(n)); if (i >= 0) { idx = i; break; } }
    out[key] = idx;
    if (idx >= 0) used.add(idx);
  }
  return out;
}
const catOf = (v: unknown): Cat | null => {
  const s = normHeader(v);
  if (/^general office station(er|ar)(y|ies)$/.test(s)) return 'General office stationery';
  if (/^production station(er|ar)(y|ies)$/.test(s)) return 'Production stationery';
  return null;
};

/* ============================================================================
 * ANNUAL BUDGET PARSER
 * ========================================================================== */
const BUDGET_SPECS: Record<string, FieldSpec> = {
  head: { exact: ['bgt head', 'budget head', 'head', 'sub category', 'sub group', 'item head'] },
  group: { exact: ['group', 'category', 'item group', 'item category', 'budget group'] },
  name: { exact: ['type item name', 'item name', 'name of item', 'items', 'item', 'particulars', 'material name', 'product name', 'description'], contains: ['item name'] },
  uom: { exact: ['uom', 'unit of measure', 'unit', 'mou'] },
  qty: { exact: ['qty', 'quantity', 'budget qty', 'yearly qty', 'annual qty'] },
  code: { exact: ['code', 'item code', 'material code', 'item no', 'item number'] },
  rate: { exact: ['rate', 'unit rate', 'unit price', 'price', 'rate bdt', 'rate tk'] },
  freq: { exact: ['yearly frequency', 'frequency', 'freq', 'yearly freq'] },
  total: { exact: ['total amount', 'budget amount', 'yearly amount', 'total'] },
  bill: { exact: ['bill amount', 'amount'] },
  fy: { exact: ['financial year', 'fy', 'year', 'budget year'] },
};
interface BudgetParse {
  items: BudgetItem[]; fy: string; sheet: string; headerRow: number;
  scanned: number; matchedRows: number; skippedNoName: number;
  totals: Record<Cat, { items: number; amt: number }>;
}
function fyFromText(s: string): string | null {
  const m = /(?:^|[^0-9])(\d{2}|\d{4})\s*[-–/]\s*(\d{2}|\d{4})(?![0-9])/.exec(s);
  if (!m) return null;
  let a = +m[1]; const b = +m[2] % 100;
  if (a < 100) a += 2000;
  if (a < 2000 || a > 2100 || (a + 1) % 100 !== b) return null;
  return `${a}-${pad2(b)}`;
}
function parseBudget(sheets: SheetData[], fileName: string): BudgetParse {
  let best: { sheet: SheetData; hi: number; cols: Record<string, number>; score: number } | null = null;
  for (const sh of sheets) {
    const scan = Math.min(sh.rows.length, 60);
    for (let i = 0; i < scan; i++) {
      const row = sh.rows[i] ?? [];
      if (row.length < 3) continue;
      const cols = mapColumns(row, BUDGET_SPECS);
      if (cols.name < 0 || (cols.head < 0 && cols.group < 0)) continue;
      const score = [cols.head, cols.group, cols.name, cols.uom, cols.qty, cols.rate, cols.freq, cols.total, cols.bill].filter(c => c >= 0).length;
      if (!best || score > best.score || (score === best.score && sh.rows.length > best.sheet.rows.length)) best = { sheet: sh, hi: i, cols, score };
    }
  }
  if (!best || (best.cols.qty < 0 && best.cols.total < 0 && best.cols.bill < 0)) {
    throw new Error('Could not find the budget table. The sheet needs columns like "Group / BGT Head", "Type / Item Name", "Qty", "Rate" and "Total Amount".');
  }
  const { sheet, hi, cols } = best;
  const items: BudgetItem[] = [];
  const fyVotes = new Map<string, number>();
  let matchedRows = 0; let skippedNoName = 0; let scanned = 0;
  for (let r = hi + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r]; if (!row) continue;
    scanned++;
    const cat = (cols.head >= 0 ? catOf(row[cols.head]) : null) ?? (cols.group >= 0 ? catOf(row[cols.group]) : null);
    if (!cat) continue;
    const name = str(row[cols.name]);
    if (!name || /^(sub\s*)?total\b/i.test(name)) { skippedNoName++; continue; }
    const q = cols.qty >= 0 ? num(row[cols.qty]) : 0;
    const f = cols.freq >= 0 ? num(row[cols.freq]) : 0;
    const rate = cols.rate >= 0 ? num(row[cols.rate]) : 0;
    const total = (cols.total >= 0 ? num(row[cols.total]) : 0) || (cols.bill >= 0 ? num(row[cols.bill]) : 0);
    const yq = q * (f || 1);
    const ya = rate > 0 && yq > 0 ? yq * rate : total;
    if (yq <= 0 && ya <= 0) { skippedNoName++; continue; }
    const uom = cols.uom >= 0 ? str(row[cols.uom]) : '';
    const code = cols.code >= 0 ? str(row[cols.code]) : '';
    const key = `${cat === 'General office stationery' ? 'G' : 'P'}|${r + 1}|${normStr(code)}|${normStr(name)}|${uomNorm(uom)}`;
    matchedRows++;
    if (cols.fy >= 0) { const fy = fyFromText(str(row[cols.fy])); if (fy) fyVotes.set(fy, (fyVotes.get(fy) ?? 0) + 1); }
    items.push({ key, name, category: cat, uom: uom || 'Pcs', rate: yq > 0 ? ya / yq : rate, yearlyQty: yq, yearlyAmt: ya, rows: 1 });
  }
  if (!items.length) throw new Error('No "General office stationery" or "Production stationery" rows were found in this file.');
  items.sort((a, b) => (a.category === b.category ? a.name.localeCompare(b.name) : a.category === CATS[0] ? -1 : 1));
  let fy = [...fyVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  if (!fy) fy = fyFromText(fileName) ?? currentFy();
  const totals: BudgetParse['totals'] = { 'General office stationery': { items: 0, amt: 0 }, 'Production stationery': { items: 0, amt: 0 } };
  for (const it of items) { totals[it.category].items++; totals[it.category].amt += it.yearlyAmt; }
  return { items, fy, sheet: sheet.name, headerRow: hi + 1, scanned, matchedRows, skippedNoName, totals };
}

/* ============================================================================
 * STORE-ISSUE PARSER  (matched against the budget, priced from budget Rate)
 * ========================================================================== */
const ISSUE_SPECS: Record<string, FieldSpec> = {
  name: { exact: ['item name', 'name of item', 'item', 'items', 'material name', 'product name', 'particulars'], contains: ['item name'] },
  qty: { exact: ['issued qty', 'issue qty', 'issued quantity', 'issue quantity', 'qty', 'quantity'], contains: ['issued qty', 'issue qty', 'qty', 'quantity'] },
  dept: { exact: ['user department', 'department', 'dept', 'used by', 'user dept', 'issued to'], contains: ['department', 'dept'] },
  date: { exact: ['transaction date', 'issue date', 'date', 'issued date', 'issue dt'], contains: ['date'] },
  type: { exact: ['item type', 'category', 'item category', 'type', 'item group'] },
  uom: { exact: ['mou', 'uom', 'unit', 'unit of measure'] },
  desc: { exact: ['item description', 'description', 'specification', 'spec'] },
  color: { exact: ['color', 'colour'] },
  size: { exact: ['size'] },
  voucher: { exact: ['voucher no', 'voucher number', 'voucher', 'issue voucher', 'reference no', 'reference number', 'ref no'] },
};
interface IssueTable { sheet: string; headerRow: number; rows: unknown[][]; cols: Record<string, number>; }
function locateIssueTable(sheets: SheetData[]): IssueTable {
  let best: (IssueTable & { score: number }) | null = null;
  for (const sh of sheets) {
    const scan = Math.min(sh.rows.length, 60);
    for (let i = 0; i < scan; i++) {
      const row = sh.rows[i] ?? [];
      if (row.length < 3) continue;
      const cols = mapColumns(row, ISSUE_SPECS);
      if (cols.name < 0 || cols.qty < 0 || cols.date < 0) continue;
      const score = Object.values(cols).filter(c => c >= 0).length;
      if (!best || score > best.score || (score === best.score && sh.rows.length > best.rows.length)) best = { sheet: sh.name, headerRow: i, rows: sh.rows, cols, score };
    }
  }
  if (!best) throw new Error('Could not find the issue table. The sheet needs at least "Item Name", "Issued Qty" and a "Date" column.');
  return best;
}
const relevantType = (t: string): boolean => !t || /station|print|consum|general|office/i.test(t);

interface ReviewRow { norm: string; name: string; count: number; qty: number; kind: MatchKind; budgetName: string; }
interface IssueAnalysis {
  entries: IssueEntry[];
  scanned: number; outOfScope: number; invalid: number;
  exact: number; alias: number; fuzzy: number; ignored: number; unmatched: number;
  review: ReviewRow[];
  fyList: string[];
}
function analyzeIssues(t: IssueTable, fyOpt: string, matcher: Matcher, user: string): IssueAnalysis {
  const c = t.cols;
  const entries: IssueEntry[] = [];
  const nth = new Map<string, number>();
  const review = new Map<string, ReviewRow>();
  const fys = new Set<string>();
  const stamp = nowIso();
  let scanned = 0; let outOfScope = 0; let invalid = 0; let exact = 0; let alias = 0; let fuzzy = 0; let ignored = 0; let unmatched = 0;
  const get = (row: unknown[], i: number): unknown => (i >= 0 ? row[i] : undefined);
  for (let r = t.headerRow + 1; r < t.rows.length; r++) {
    const row = t.rows[r]; if (!row) continue;
    const name = str(row[c.name]);
    const qty = num(row[c.qty]);
    const date = parseDate(row[c.date]);
    if (!name || qty <= 0 || !date) { invalid++; continue; }
    const mk = monthKeyOf(date); const fy = fyOfMonth(mk);
    fys.add(fy);
    if (fyOpt !== 'ALL' && fy !== fyOpt) { outOfScope++; continue; }
    scanned++;
    const type = str(get(row, c.type)); const uom = str(get(row, c.uom));
    const res = matcher(name, uom, relevantType(type));
    if (res.kind === 'ignored') { ignored++; continue; }
    const nk = normStr(name);
    if (!res.item) {
      if (relevantType(type)) {
        unmatched++;
        const rv = review.get(nk) ?? { norm: nk, name, count: 0, qty: 0, kind: 'none' as MatchKind, budgetName: '' };
        rv.count++; rv.qty += qty; review.set(nk, rv);
      }
      continue;
    }
    if (res.kind === 'exact') exact++; else if (res.kind === 'alias') alias++;
    else {
      fuzzy++;
      const rv = review.get(nk) ?? { norm: nk, name, count: 0, qty: 0, kind: 'fuzzy' as MatchKind, budgetName: res.item.name };
      rv.count++; rv.qty += qty; review.set(nk, rv);
    }
    const dept = cleanDept(get(row, c.dept));
    const remarksBase = [str(get(row, c.desc)), str(get(row, c.color)), str(get(row, c.size))].filter(Boolean).join(' / ');
    const voucher = str(get(row, c.voucher));
    const remarks = [remarksBase, voucher ? `Voucher: ${voucher}` : ''].filter(Boolean).join(' / ');
    const base = `${date}|${dept}|${nk}|${qty}|${remarksBase}`;
    const n = (nth.get(base) ?? 0) + 1; nth.set(base, n);
    entries.push({
      id: `x_${fnv(base)}_${n}`, date, month: mk, fy, week: weekOfIso(date), dept, itemKey: res.item.key, itemName: name, qty,
      remarks, source: 'Excel', enteredBy: user, enteredAt: stamp,
    });
  }
  const reviewList = [...review.values()].sort((a, b) => (a.kind === b.kind ? b.count - a.count : a.kind === 'fuzzy' ? -1 : 1));
  return { entries, scanned, outOfScope, invalid, exact, alias, fuzzy, ignored, unmatched, review: reviewList, fyList: [...fys].sort().reverse() };
}

/** Re-bind stored issue lines after a new budget is applied (keeps what still matches). */
function rebindIssues(issues: IssueEntry[], budget: BudgetItem[], aliases: Record<string, string>): { kept: IssueEntry[]; dropped: number } {
  const keys = new Set(budget.map(b => b.key));
  const matcher = buildMatcher(budget, aliases, true);
  const kept: IssueEntry[] = [];
  let dropped = 0;
  for (const e of issues) {
    if (keys.has(e.itemKey)) { kept.push(e); continue; }
    const m = matcher(e.itemName, '', true);
    if (m.item) kept.push({ ...e, itemKey: m.item.key }); else dropped++;
  }
  return { kept, dropped };
}

/* ============================================================================
 * PERSISTENCE  (Firestore + lightweight localStorage cache)
 * ========================================================================== */
const EMPTY_STORE: StoreData = { budget: [], meta: null, issues: [], aliases: {}, updatedAt: '', updatedBy: '' };
const collectionOf = (unitId: string): string => `admin_store_monitoring_${unitId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
const cacheKeyOf = (unitId: string): string => `gsm_cache_v1_${unitId}`;
const fsReq = firestoreRequest as unknown as (path: string, init?: RequestInit) => Promise<Response>;

type IssueTuple = [string, string, string, number, string, string, string, number, string, string, string, string];
const packIssue = (e: IssueEntry): IssueTuple => [e.id, e.date, e.month, e.week, e.dept, e.itemKey, e.itemName, e.qty, e.remarks, e.source === 'Excel' ? 'X' : 'M', e.enteredBy, e.enteredAt];
function unpackIssue(t: unknown): IssueEntry | null {
  if (!Array.isArray(t) || t.length < 12) return null;
  const [id, date, month, week, dept, itemKey, itemName, qty, remarks, src, by, at] = t as unknown[];
  if (typeof id !== 'string' || typeof date !== 'string' || typeof month !== 'string' || typeof itemKey !== 'string') return null;
  const w = Number(week);
  if (!(w >= 1 && w <= 4) || typeof qty !== 'number') return null;
  return {
    id, date, month, fy: fyOfMonth(month), week: w as WeekNo, dept: str(dept) || 'Unassigned', itemKey, itemName: str(itemName), qty,
    remarks: str(remarks), source: src === 'X' ? 'Excel' : 'Manual', enteredBy: str(by), enteredAt: str(at),
  };
}
const isBudgetItem = (b: unknown): b is BudgetItem => {
  const o = b as Partial<BudgetItem> | null;
  return !!o && typeof o.key === 'string' && typeof o.name === 'string' && (o.category === CATS[0] || o.category === CATS[1]) && typeof o.rate === 'number' && typeof o.yearlyQty === 'number';
};

async function fsGet(col: string, id: string): Promise<string | null> {
  const r = await fsReq(`${col}/${id}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore read failed (HTTP ${r.status})`);
  const j = await r.json() as { fields?: Record<string, { stringValue?: string }> };
  return j.fields?.payload?.stringValue ?? null;
}
async function fsPut(col: string, id: string, payload: string, by: string): Promise<void> {
  const r = await fsReq(`${col}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { payload: { stringValue: payload }, updatedAt: { stringValue: nowIso() }, updatedBy: { stringValue: by } } }),
  });
  if (!r.ok) throw new Error(`Firestore save failed (HTTP ${r.status})${r.status === 403 ? ' – no permission for this collection' : r.status === 429 ? ' – quota exceeded' : ''}`);
}
async function fsDel(col: string, id: string): Promise<void> {
  const r = await fsReq(`${col}/${id}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) throw new Error(`Firestore delete failed (HTTP ${r.status})`);
}

interface RemoteMeta { budget?: unknown; meta?: BudgetMeta | null; aliases?: Record<string, string>; updatedAt?: string; updatedBy?: string; chunks?: number; }
async function loadRemote(unitId: string): Promise<{ store: StoreData; chunks: number } | null> {
  const col = collectionOf(unitId);
  const raw = await fsGet(col, 'meta');
  if (raw === null) return null;
  const m = safeJson<RemoteMeta>(raw) ?? {};
  const chunks = Math.max(0, Math.min(200, Number(m.chunks) || 0));
  const parts = await Promise.all(Array.from({ length: chunks }, (_, i) => fsGet(col, `issues_${i}`)));
  const issues: IssueEntry[] = [];
  for (const p of parts) {
    const arr = safeJson<unknown[]>(p);
    if (Array.isArray(arr)) for (const t of arr) { const e = unpackIssue(t); if (e) issues.push(e); }
  }
  return {
    chunks,
    store: {
      budget: Array.isArray(m.budget) ? m.budget.filter(isBudgetItem) : [],
      meta: m.meta ?? null, issues, aliases: m.aliases && typeof m.aliases === 'object' ? m.aliases : {},
      updatedAt: m.updatedAt ?? '', updatedBy: m.updatedBy ?? '',
    },
  };
}
async function saveRemote(unitId: string, store: StoreData, prevChunks: number, by: string): Promise<number> {
  const col = collectionOf(unitId);
  const chunks: string[] = [];
  let cur: IssueTuple[] = []; let size = 2;
  for (const e of store.issues) {
    const t = packIssue(e); const len = JSON.stringify(t).length + 1;
    if (size + len > CHUNK_CHARS && cur.length) { chunks.push(JSON.stringify(cur)); cur = []; size = 2; }
    cur.push(t); size += len;
  }
  if (cur.length) chunks.push(JSON.stringify(cur));
  for (let i = 0; i < chunks.length; i++) await fsPut(col, `issues_${i}`, chunks[i], by);
  const meta: RemoteMeta = { budget: store.budget, meta: store.meta, aliases: store.aliases, updatedAt: store.updatedAt, updatedBy: store.updatedBy, chunks: chunks.length };
  await fsPut(col, 'meta', JSON.stringify(meta), by);
  for (let i = chunks.length; i < prevChunks; i++) await fsDel(col, `issues_${i}`);
  return chunks.length;
}

interface CacheShape { savedAt: string; unsaved: boolean; issuesIncluded: boolean; store: StoreData; }
function readCache(unitId: string): CacheShape | null {
  const c = safeJson<CacheShape>(lsGet(cacheKeyOf(unitId)));
  if (!c || !c.store || !Array.isArray(c.store.budget)) return null;
  const issues: IssueEntry[] = [];
  for (const e of (c.store.issues ?? []) as unknown[]) {
    const o = e as IssueEntry;
    if (o && typeof o.id === 'string' && typeof o.itemKey === 'string' && typeof o.qty === 'number' && typeof o.date === 'string') issues.push({ ...o, fy: fyOfMonth(o.month) });
  }
  return { ...c, store: { ...EMPTY_STORE, ...c.store, budget: c.store.budget.filter(isBudgetItem), issues } };
}
function writeCache(unitId: string, store: StoreData, unsaved: boolean): void {
  const full = JSON.stringify({ savedAt: nowIso(), unsaved, issuesIncluded: true, store } satisfies CacheShape);
  if (full.length <= CACHE_LIMIT_CHARS) { if (lsSet(cacheKeyOf(unitId), full)) return; }
  // too big for localStorage: keep only the small parts (budget + aliases), Firestore holds the rest
  const slim = JSON.stringify({ savedAt: nowIso(), unsaved: false, issuesIncluded: false, store: { ...store, issues: [] } } satisfies CacheShape);
  if (!lsSet(cacheKeyOf(unitId), slim)) lsDel(cacheKeyOf(unitId));
}

/* ============================================================================
 * CALCULATIONS
 * ========================================================================== */
interface Filters { cat: 'ALL' | Cat; fy: string; month: string; week: 'ALL' | WeekNo; dept: string; search: string; }
const statusOf = (pct: number): Status => (pct >= 100 ? 'Over Budget' : pct >= 75 ? 'Warning' : 'Safe');
const issuePass = (e: IssueEntry, f: Filters): boolean =>
  e.fy === f.fy && (f.month === 'ALL' || e.month === f.month) && (f.week === 'ALL' || e.week === f.week) && (f.dept === 'ALL' || e.dept === f.dept);
const periodFactor = (f: Filters): number => (f.month !== 'ALL' ? 1 / 12 : 1) * (f.week !== 'ALL' ? 1 / 4 : 1);
const periodLabel = (f: Filters): string => {
  const parts = [f.month === 'ALL' ? `FY ${f.fy}` : monthLabel(f.month)];
  if (f.week !== 'ALL') parts.push(`Week ${f.week}`);
  return parts.join(' · ');
};

function buildCompare(budget: BudgetItem[], issues: IssueEntry[], f: Filters): CompareRow[] {
  const issued = new Map<string, number>();
  for (const e of issues) if (issuePass(e, f)) issued.set(e.itemKey, (issued.get(e.itemKey) ?? 0) + e.qty);
  const k = periodFactor(f);
  const rows: CompareRow[] = [];
  for (const item of budget) {
    if (f.cat !== 'ALL' && item.category !== f.cat) continue;
    const issuedQty = issued.get(item.key) ?? 0;
    const periodQty = item.yearlyQty * k; const periodAmt = item.yearlyAmt * k;
    const usedAmt = issuedQty * item.rate;
    const pct = periodQty > 0 ? (issuedQty / periodQty) * 100 : issuedQty > 0 ? 9999 : 0;
    rows.push({
      item, yearlyQty: item.yearlyQty, yearlyAmt: item.yearlyAmt,
      monthlyQty: item.yearlyQty / 12, monthlyAmt: item.yearlyAmt / 12,
      weeklyQty: item.yearlyQty / 48, weeklyAmt: item.yearlyAmt / 48,
      periodQty, periodAmt, issuedQty, usedAmt, remQty: periodQty - issuedQty, remAmt: periodAmt - usedAmt, pct, status: statusOf(pct),
    });
  }
  return rows;
}
const issueDedupKey = (e: IssueEntry): string =>
  `${e.date}|${normStr(e.itemName)}|${normStr(e.dept)}|${e.qty}|${normStr(e.remarks)}`;
function filterNewIssues(entries: IssueEntry[], existing: IssueEntry[]): { entries: IssueEntry[]; skipped: number } {
  const remaining = new Map<string, number>();
  const ids = new Set(existing.map(e => e.id));
  for (const e of existing) remaining.set(issueDedupKey(e), (remaining.get(issueDedupKey(e)) ?? 0) + 1);
  const fresh: IssueEntry[] = [];
  let skipped = 0;
  for (const e of entries) {
    const key = issueDedupKey(e);
    const count = remaining.get(key) ?? 0;
    if (ids.has(e.id) || count > 0) {
      skipped++;
      if (count > 0) remaining.set(key, count - 1);
    } else {
      fresh.push(e);
      ids.add(e.id);
      remaining.set(key, count + 1);
    }
  }
  return { entries: fresh, skipped };
}
function buildRegister(issues: IssueEntry[], itemMap: Map<string, BudgetItem>, f: Filters): RegisterRow[] {
  const out: RegisterRow[] = [];
  for (const e of issues) {
    if (!issuePass(e, f)) continue;
    const item = itemMap.get(e.itemKey) ?? null;
    if (f.cat !== 'ALL' && item?.category !== f.cat) continue;
    const rate = item?.rate ?? 0;
    out.push({ entry: e, item, rate, amount: e.qty * rate, category: item?.category ?? '—', uom: item?.uom ?? '' });
  }
  return out.sort((a, b) => (a.entry.date === b.entry.date ? b.entry.enteredAt.localeCompare(a.entry.enteredAt) : b.entry.date.localeCompare(a.entry.date)));
}
function buildDepts(reg: RegisterRow[], metric: 'amt' | 'qty'): DeptRow[] {
  const m = new Map<string, { qty: number; amt: number }>();
  for (const r of reg) { const x = m.get(r.entry.dept) ?? { qty: 0, amt: 0 }; x.qty += r.entry.qty; x.amt += r.amount; m.set(r.entry.dept, x); }
  const tot = [...m.values()].reduce((s, x) => s + (metric === 'amt' ? x.amt : x.qty), 0);
  return [...m.entries()].map(([dept, x]) => ({ dept, qty: x.qty, amt: x.amt, share: tot > 0 ? ((metric === 'amt' ? x.amt : x.qty) / tot) * 100 : 0 }))
    .sort((a, b) => (metric === 'amt' ? b.amt - a.amt : b.qty - a.qty));
}
/** Month used by the early-warning engine: selected month → current month → latest month with data. */
function warnMonthOf(f: Filters, issues: IssueEntry[]): string {
  if (f.month !== 'ALL') return f.month;
  const months = new Set(fyMonths(f.fy));
  const cm = todayIso().slice(0, 7);
  if (months.has(cm)) return cm;
  const have = [...new Set(issues.filter(e => e.fy === f.fy).map(e => e.month))].sort();
  return have[have.length - 1] ?? fyMonths(f.fy)[0];
}
function buildWarnings(budget: BudgetItem[], issues: IssueEntry[], f: Filters, month: string): WarnRow[] {
  const w12 = new Map<string, number>();
  for (const e of issues) if (e.month === month && e.week <= 2) w12.set(e.itemKey, (w12.get(e.itemKey) ?? 0) + e.qty);
  const out: WarnRow[] = [];
  for (const item of budget) {
    if (f.cat !== 'ALL' && item.category !== f.cat) continue;
    const q = w12.get(item.key) ?? 0; const mq = item.yearlyQty / 12;
    if (q > 0 && q > 0.75 * mq) out.push({ item, w12Qty: q, monthlyQty: mq, pct: mq > 0 ? (q / mq) * 100 : 9999 });
  }
  return out.sort((a, b) => b.pct - a.pct);
}

/* ============================================================================
 * EXPORT / PRINT HELPERS
 * ========================================================================== */
function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const csvCell = (v: string | number): string => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCsv = (head: string[], rows: (string | number)[][]): string => [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
const stampName = (): string => { const d = new Date(); return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}`; };

interface PrintOpts {
  title: string; logoUrl: string; unitName: string; unitAddress: string; filterText: string;
  kpis: { label: string; value: string }[]; head: string[]; align: string[]; rows: string[][]; footer: string[] | null;
  warnings: string[]; user: string;
}
function buildPrintHtml(o: PrintOpts): string {
  const cell = (v: string, a: string, th = false): string => {
    const cls = v === 'Safe' ? 'st-safe' : v === 'Warning' ? 'st-warn' : v === 'Over Budget' ? 'st-over' : '';
    return `<${th ? 'th' : 'td'} class="${a} ${cls}">${escHtml(v)}</${th ? 'th' : 'td'}>`;
  };
  const body = o.rows.map(r => `<tr>${r.map((v, i) => cell(v, o.align[i] ?? 'left')).join('')}</tr>`).join('');
  const foot = o.footer ? `<tfoot><tr>${o.footer.map((v, i) => cell(v, o.align[i] ?? 'left', true)).join('')}</tr></tfoot>` : '';
  const kp = o.kpis.map(k => `<div class="kpi"><span>${escHtml(k.label)}</span><b>${escHtml(k.value)}</b></div>`).join('');
  const warn = o.warnings.length
    ? `<div class="warn"><b>Early Over-Consumption Warning</b> – ${o.warnings.map(escHtml).join(' &nbsp;|&nbsp; ')}</div>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(o.title)} – ${escHtml(o.unitName)}</title>
<style>
@page{size:A4 landscape;margin:10mm}
*{box-sizing:border-box}
body{font-family:Inter,Segoe UI,Arial,sans-serif;color:#0F172A;font-size:10px;margin:0;font-variant-numeric:tabular-nums}
.hd{display:flex;align-items:center;gap:14px;border-bottom:2px solid #008542;padding-bottom:8px;margin-bottom:8px}
.hd img{height:46px;max-width:150px;object-fit:contain}
.hd .t{flex:1}.hd h1{margin:0;font-size:16px;color:#008542}.hd h2{margin:2px 0 0;font-size:12px}.hd p{margin:2px 0 0;color:#475569;font-size:9.5px}
.meta{display:flex;justify-content:space-between;color:#475569;font-size:9.5px;margin-bottom:6px;gap:12px}
.kpis{display:grid;grid-template-columns:repeat(${Math.max(1, Math.min(6, o.kpis.length))},1fr);gap:6px;margin-bottom:8px}
.kpi{border:1px solid #CBD5E1;border-left:3px solid #E59819;padding:5px 7px;border-radius:4px}.kpi span{display:block;color:#475569;font-size:8.5px;text-transform:uppercase;letter-spacing:.04em}.kpi b{font-size:11.5px}
.warn{border:1px solid #E59819;background:#FEF3C7;padding:5px 8px;border-radius:4px;margin-bottom:8px;font-size:9.5px}
table{width:100%;border-collapse:collapse}
th{background:#008542;color:#fff;font-weight:700;padding:4px 5px;border:1px solid #006B35;font-size:9px}
td{padding:3px 5px;border:1px solid #CBD5E1;font-size:9px}
tbody tr:nth-child(even) td{background:#F8FAFC}
tfoot th{background:#E6F4EC;color:#0F172A;border:1px solid #CBD5E1}
.left{text-align:left}.right{text-align:right}.center{text-align:center}
.st-safe{color:#047857;font-weight:700}.st-warn{color:#B45309;font-weight:700}.st-over{color:#B91C1C;font-weight:700}
thead{display:table-header-group}tr{page-break-inside:avoid}
.sign{display:flex;gap:28px;margin-top:34px;page-break-inside:avoid}
.sign div{flex:1;text-align:center;border-top:1px solid #0F172A;padding-top:4px;font-weight:700;font-size:10px}
.ft{margin-top:10px;color:#64748B;font-size:8.5px;display:flex;justify-content:space-between}
</style></head><body>
<div class="hd"><img src="${escHtml(o.logoUrl)}" alt="Epyllion Group" onerror="this.style.display='none'"/>
<div class="t"><h1>Epyllion Group</h1><h2>${escHtml(o.unitName)}</h2><p>${escHtml(o.unitAddress)}</p></div>
<div style="text-align:right"><h2>Administration – General Store Monitoring</h2><p>${escHtml(o.title)}</p></div></div>
<div class="meta"><span>${escHtml(o.filterText)}</span><span>Printed: ${escHtml(new Date().toLocaleString('en-GB'))} by ${escHtml(o.user)}</span></div>
<div class="kpis">${kp}</div>${warn}
<table><thead><tr>${o.head.map((h, i) => cell(h, o.align[i] ?? 'left', true)).join('')}</tr></thead><tbody>${body}</tbody>${foot}</table>
<div class="sign"><div>Prepared By</div><div>Checked By</div><div>Approved By</div></div>
<div class="ft"><span>${escHtml(o.unitName)} · Administration</span><span>Amounts in BDT · priced from the approved annual budget rate</span></div>
<script>window.addEventListener('load',function(){setTimeout(function(){window.focus();window.print();},350);});</script>
</body></html>`;
}

/* ============================================================================
 * UI PRIMITIVES
 * ========================================================================== */
function useThemeMode(isDark: boolean): Mode {
  const read = (): string => (typeof document === 'undefined' ? '' : document.documentElement.getAttribute('data-theme') ?? '');
  const [attr, setAttr] = useState<string>(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setAttr(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  if (isDark) return 'dark';
  return attr === 'epyllion_minimal' ? 'epy' : 'light';
}

const inputCls = 'rounded-lg border px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-[#008542]/30 disabled:opacity-60';
const btnCls = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const inputSty = (P: Palette): CSSProperties => ({ background: P.input, color: P.text, borderColor: P.border });
const primarySty = (P: Palette): CSSProperties => ({ background: P.accent, color: '#FFFFFF', border: `1px solid ${P.accent}` });
const ghostSty = (P: Palette): CSSProperties => ({ background: P.card, color: P.text, border: `1px solid ${P.border}` });
const dangerSty = (P: Palette): CSSProperties => ({ background: P.overBg, color: P.over, border: `1px solid ${P.over}55` });
const statusSty = (P: Palette, s: Status): CSSProperties => (s === 'Safe' ? { background: P.safeBg, color: P.safe } : s === 'Warning' ? { background: P.warnBg, color: P.warn } : { background: P.overBg, color: P.over });

function Modal({ P, title, onClose, wide, children, footer }: { P: Palette; title: string; onClose: () => void; wide?: boolean; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/55 p-3" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`flex max-h-[92vh] w-full flex-col rounded-2xl border ${wide ? 'max-w-5xl' : 'max-w-lg'}`} style={{ background: P.card, borderColor: P.border, color: P.text, boxShadow: '0 24px 60px -20px rgba(0,0,0,.5)' }}>
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: P.border }}>
          <h3 className="text-sm font-extrabold">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1" style={{ color: P.muted }}><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3" style={{ borderColor: P.border }}>{footer}</div>}
      </div>
    </div>
  );
}

function Popover({ P, label, icon, children, right }: { P: Palette; label: string; icon: ReactNode; children: (close: () => void) => ReactNode; right?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" className={btnCls} style={ghostSty(P)} onClick={() => setOpen(o => !o)} aria-expanded={open}>
        {icon}{label}<ChevronDown size={13} />
      </button>
      {open && (
        <div className={`absolute z-50 mt-1 min-w-[190px] rounded-xl border p-1.5 ${right ? 'right-0' : 'left-0'}`} style={{ background: P.card, borderColor: P.border, boxShadow: '0 14px 34px -14px rgba(0,0,0,.45)' }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function Donut({ P, data, centerTop, centerBottom, label }: { P: Palette; data: { label: string; value: number; color: string }[]; centerTop: string; centerBottom: string; label: string }) {
  const R = 52; const C = 2 * Math.PI * R;
  const total = data.reduce((s, d) => s + d.value, 0);
  let off = 0;
  return (
    <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0" role="img" aria-label={label}>
      <circle cx="70" cy="70" r={R} fill="none" stroke={P.track} strokeWidth="22" />
      {total > 0 && data.map(d => {
        const len = (d.value / total) * C;
        const el = (
          <circle key={d.label} cx="70" cy="70" r={R} fill="none" stroke={d.color} strokeWidth="22" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)">
            <title>{`${d.label}: ${fmtN(d.value, 0)} (${((d.value / total) * 100).toFixed(1)}%)`}</title>
          </circle>
        );
        off += len;
        return el;
      })}
      <text x="70" y="66" textAnchor="middle" fontSize="11" fontWeight="800" fill={P.text}>{centerTop}</text>
      <text x="70" y="80" textAnchor="middle" fontSize="8" fill={P.muted}>{centerBottom}</text>
    </svg>
  );
}

function Legend({ P, items, fmt }: { P: Palette; items: { label: string; value: number; color: string; extra?: string }[]; fmt: (v: number) => string }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  return (
    <ul className="min-w-0 flex-1 space-y-1">
      {items.map(i => (
        <li key={i.label} className="flex items-center gap-2 text-[11px]">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: i.color }} />
          <span className="min-w-0 flex-1 truncate" title={i.label}>{i.label}</span>
          {i.extra && <span style={{ color: P.muted }}>{i.extra}</span>}
          <span className="font-bold">{fmt(i.value)}</span>
          <span className="w-11 text-right" style={{ color: P.muted }}>{total > 0 ? `${((i.value / total) * 100).toFixed(1)}%` : '0%'}</span>
        </li>
      ))}
    </ul>
  );
}

function BarCompare({ P, rows, metric, topN }: { P: Palette; rows: CompareRow[]; metric: 'amt' | 'qty'; topN: number | 'ALL' }) {
  const list = useMemo(() => {
    const sorted = [...rows].sort((a, b) => (metric === 'amt' ? b.usedAmt - a.usedAmt : b.issuedQty - a.issuedQty));
    return topN === 'ALL' ? sorted : sorted.slice(0, topN);
  }, [rows, metric, topN]);
  const gmax = useMemo(() => Math.max(1, ...list.map(r => Math.max(r.periodAmt, r.usedAmt))), [list]);
  if (!list.length) return <p className="py-8 text-center text-xs" style={{ color: P.muted }}>No budget items for the selected filters.</p>;
  return (
    <div className="space-y-2.5" role="list" aria-label="Budget versus actual">
      {list.map(r => {
        const b = metric === 'amt' ? r.periodAmt : r.periodQty;
        const a = metric === 'amt' ? r.usedAmt : r.issuedQty;
        const scale = metric === 'amt' ? gmax : Math.max(b, a, 1e-9);
        const over = r.pct >= 100; const warn = r.pct >= 75;
        const actCol = over ? P.over : warn ? P.accent2 : P.accent;
        return (
          <div key={r.item.key} role="listitem" title={`${r.item.name} (${r.item.uom}) – budget ${fmtQ(r.periodQty)} / issued ${fmtQ(r.issuedQty)} · ${fmtPct(r.pct)}`}>
            <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="min-w-0 truncate font-semibold">{r.item.name} <span style={{ color: P.muted }}>({r.item.uom})</span></span>
              <span className="shrink-0 font-bold" style={{ color: actCol }}>{fmtPct(r.pct)}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: P.track }}><div className="h-full rounded-full" style={{ width: `${Math.min(100, (b / scale) * 100)}%`, background: P.muted, opacity: 0.55 }} /></div>
              <span className="w-24 shrink-0 text-right text-[10px]" style={{ color: P.muted }}>{metric === 'amt' ? fmtN(b, 0) : fmtQ(b)}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: P.track }}><div className="h-full rounded-full" style={{ width: `${Math.min(100, (a / scale) * 100)}%`, background: actCol }} /></div>
              <span className="w-24 shrink-0 text-right text-[10px] font-bold">{metric === 'amt' ? fmtN(a, 0) : fmtQ(a)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Kpi({ P, label, value, sub, tone, progress, extra }: { P: Palette; label: string; value: string; sub?: string; tone?: 'safe' | 'warn' | 'over'; progress?: number; extra?: ReactNode }) {
  const edge = tone === 'over' ? P.over : tone === 'warn' ? P.accent2 : P.accent;
  return (
    <div className="rounded-xl border p-3" style={{ background: P.card, borderColor: P.border, borderLeft: `4px solid ${edge}`, boxShadow: P.shadow }}>
      <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: P.muted }}>{label}</p>
      <p className="mt-1 text-lg font-black leading-tight tabular-nums" style={{ color: tone === 'over' ? P.over : P.text }}>{value}</p>
      {sub && <p className="mt-0.5 text-[11px] tabular-nums" style={{ color: P.muted }}>{sub}</p>}
      {progress !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: P.track }}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, progress))}%`, background: edge }} />
        </div>
      )}
      {extra}
    </div>
  );
}

/* ============================================================================
 * MODALS
 * ========================================================================== */
function BudgetImportModal({ P, parse, fileName, existingIssues, aliases, onApply, onClose }: {
  P: Palette; parse: BudgetParse; fileName: string; existingIssues: IssueEntry[]; aliases: Record<string, string>;
  onApply: () => void; onClose: () => void;
}) {
  const impact = useMemo(() => rebindIssues(existingIssues, parse.items, aliases), [existingIssues, parse.items, aliases]);
  const totalAmt = parse.totals[CATS[0]].amt + parse.totals[CATS[1]].amt;
  return (
    <Modal P={P} title="Confirm Annual Budget Upload" onClose={onClose}
      footer={<>
        <button type="button" className={btnCls} style={ghostSty(P)} onClick={onClose}>Cancel</button>
        <button type="button" className={btnCls} style={primarySty(P)} onClick={onApply}><Check size={14} />Apply Budget</button>
      </>}>
      <div className="space-y-3 text-xs">
        <p><b>{fileName}</b> · sheet “{parse.sheet}” · header row {parse.headerRow} · Financial Year <b>{parse.fy}</b></p>
        <div className="grid grid-cols-2 gap-2">
          {CATS.map(c => (
            <div key={c} className="rounded-lg border p-2.5" style={{ borderColor: P.border, background: P.cardSoft }}>
              <p className="text-[10px] font-extrabold uppercase" style={{ color: P.muted }}>{c}</p>
              <p className="text-base font-black tabular-nums">{parse.totals[c].items} items</p>
              <p className="tabular-nums" style={{ color: P.muted }}>BDT {fmtN(parse.totals[c].amt, 2)} / year</p>
            </div>
          ))}
        </div>
        <ul className="list-disc space-y-1 pl-5" style={{ color: P.muted }}>
          <li>{parse.scanned.toLocaleString()} budget rows scanned – only the {parse.matchedRows} “General office stationery / Production stationery” rows were kept; all other budget heads were ignored.</li>
          <li>{parse.matchedRows} matching budget row(s) are retained individually, including repeated item names.</li>
          <li>Total yearly stationery budget: <b style={{ color: P.text }}>BDT {fmtN(totalAmt, 2)}</b> · monthly ÷12 = BDT {fmtN(totalAmt / 12, 2)}.</li>
        </ul>
        {existingIssues.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border p-2.5" style={{ borderColor: P.border, background: impact.dropped ? P.warnBg : P.accentSoft, color: impact.dropped ? P.warn : P.text }}>
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>{existingIssues.length.toLocaleString()} saved issue line(s) will be re-priced with the new budget rates.{impact.dropped ? ` ${impact.dropped} line(s) belong to items that are not in the new budget and will be removed.` : ''}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

function IssueImportModal({ P, table, fileName, budget, aliases, defaultFy, user, existingIssues, onApply, onClose }: {
  P: Palette; table: IssueTable; fileName: string; budget: BudgetItem[]; aliases: Record<string, string>; defaultFy: string; user: string; existingIssues: IssueEntry[];
  onApply: (r: { entries: IssueEntry[]; aliases: Record<string, string>; mode: 'merge' | 'replace' }) => void; onClose: () => void;
}) {
  const [fyOpt, setFyOpt] = useState<string>(defaultFy);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [fuzzyOn, setFuzzyOn] = useState(true);
  const [local, setLocal] = useState<Record<string, string>>(aliases);
  const [busy, setBusy] = useState(false);
  const matcher = useMemo(() => buildMatcher(budget, local, fuzzyOn), [budget, local, fuzzyOn]);
  const analysis = useMemo(() => analyzeIssues(table, fyOpt, matcher, user), [table, fyOpt, matcher, user]);
  const names = useMemo(() => [...new Map(budget.map(b => [normStr(b.name), b.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [budget]);
  const { entries: freshEntries, skipped: skippedEntries } = useMemo(() => {
    const fySet = new Set(analysis.entries.map(entry => entry.fy));
    const base = mode === 'replace'
      ? existingIssues.filter(entry => !(entry.source === 'Excel' && fySet.has(entry.fy)))
      : existingIssues;
    return filterNewIssues(analysis.entries, base);
  }, [analysis.entries, existingIssues, mode]);
  const fresh = freshEntries.length;
  const fyOptions = useMemo(() => ['ALL', ...new Set([defaultFy, ...analysis.fyList])], [analysis.fyList, defaultFy]);
  const setAlias = (norm: string, v: string): void => setLocal(prev => { const n = { ...prev }; if (v) n[norm] = v; else delete n[norm]; return n; });
  const rows = analysis.review.slice(0, 80);
  const lines = analysis.entries.length;
  const amt = useMemo(() => { const m = new Map(budget.map(b => [b.key, b.rate])); return freshEntries.reduce((s, e) => s + e.qty * (m.get(e.itemKey) ?? 0), 0); }, [freshEntries, budget]);
  return (
    <Modal P={P} wide title="Import Store Issue File – Budgeted Items Only" onClose={onClose}
      footer={<>
        <span className="mr-auto text-[11px]" style={{ color: P.muted }}>{fresh.toLocaleString()} new issue entries · {skippedEntries.toLocaleString()} previously uploaded entries skipped</span>
        <button type="button" className={btnCls} style={ghostSty(P)} onClick={onClose}>Cancel</button>
        <button type="button" disabled={busy || !lines} className={btnCls} style={primarySty(P)}
          onClick={() => { setBusy(true); onApply({ entries: analysis.entries, aliases: local, mode }); }}><Check size={14} />Import {fresh.toLocaleString()} new entr{fresh === 1 ? 'y' : 'ies'}</button>
      </>}>
      <div className="space-y-3 text-xs">
        <p><b>{fileName}</b> · sheet “{table.sheet}” · header row {table.headerRow + 1} · detected columns: Item Name, Issued Qty, Date{table.cols.dept >= 0 ? ', User Department' : ''}{table.cols.type >= 0 ? ', Item Type' : ''}. No rate needed – every line is priced from the budget rate.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 font-semibold">Import Financial Year
            <select className={inputCls} style={inputSty(P)} value={fyOpt} onChange={e => setFyOpt(e.target.value)}>
              {fyOptions.map(f => <option key={f} value={f}>{f === 'ALL' ? 'All years in file' : `FY ${f}${f === defaultFy ? ' (budget year)' : ''}`}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-semibold">If lines already exist
            <select className={inputCls} style={inputSty(P)} value={mode} onChange={e => setMode(e.target.value as 'merge' | 'replace')}>
              <option value="merge">Merge – skip lines already saved</option>
              <option value="replace">Replace previous Excel imports for these years</option>
            </select>
          </label>
          <label className="flex items-center gap-2 pb-1.5 font-semibold"><input type="checkbox" checked={fuzzyOn} onChange={e => setFuzzyOn(e.target.checked)} />Smart name matching (spelling / spec variants)</label>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {([['Rows in scope', analysis.scanned], ['Exact match', analysis.exact], ['Smart match', analysis.fuzzy], ['Saved rules', analysis.alias], ['Not budgeted (skipped)', analysis.unmatched + analysis.ignored]] as [string, number][]).map(([l, v]) => (
            <div key={l} className="rounded-lg border p-2" style={{ borderColor: P.border, background: P.cardSoft }}>
              <p className="text-[10px] font-extrabold uppercase" style={{ color: P.muted }}>{l}</p>
              <p className="text-base font-black tabular-nums">{v.toLocaleString()}</p>
            </div>
          ))}
        </div>
        <p style={{ color: P.muted }}>Priced value of the lines to import: <b style={{ color: P.text }}>BDT {fmtN(amt, 2)}</b>. Items outside the two budget groups (chemicals, fuel, medicine, printed forms, …) are ignored automatically.</p>
        {rows.length > 0 && (
          <div>
            <p className="mb-1 font-extrabold">Match review <span className="font-normal" style={{ color: P.muted }}>– check smart matches; assign or exclude items. Your choices are remembered for next time.</span></p>
            <div className="max-h-72 overflow-auto rounded-lg border" style={{ borderColor: P.border }}>
              <table className="w-full text-[11px]">
                <thead style={{ background: P.thead, color: P.theadText }}>
                  <tr><th className="px-2 py-1.5 text-left">Item in issue file</th><th className="px-2 py-1.5 text-right">Lines</th><th className="px-2 py-1.5 text-right">Qty</th><th className="px-2 py-1.5 text-left">Counted as budget item</th></tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.norm} style={{ background: i % 2 ? P.rowAlt : 'transparent' }}>
                      <td className="px-2 py-1 font-semibold">{r.name}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{r.count}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{fmtQ(r.qty)}</td>
                      <td className="px-2 py-1">
                        <select className={`${inputCls} w-full`} style={inputSty(P)} value={local[r.norm] ?? ''} onChange={e => setAlias(r.norm, e.target.value)}>
                          <option value="">{r.kind === 'fuzzy' ? `Auto → ${r.budgetName}` : 'Not a budget item (skip)'}</option>
                          <option value={IGNORE}>Exclude – not a budget item</option>
                          {names.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {analysis.review.length > rows.length && <p className="mt-1" style={{ color: P.muted }}>Showing the {rows.length} most frequent of {analysis.review.length} names.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}

function ManualEntryModal({ P, budget, depts, entry, user, onSave, onClose }: {
  P: Palette; budget: BudgetItem[]; depts: string[]; entry: IssueEntry | null; user: string; onSave: (e: IssueEntry) => void; onClose: () => void;
}) {
  const [date, setDate] = useState(entry?.date ?? todayIso());
  const [month, setMonth] = useState(entry?.month ?? todayIso().slice(0, 7));
  const [week, setWeek] = useState<WeekNo>(entry?.week ?? weekOfIso(todayIso()));
  const [itemKey, setItemKey] = useState(entry?.itemKey ?? '');
  const [qty, setQty] = useState(entry ? String(entry.qty) : '');
  const [dept, setDept] = useState(entry?.dept ?? '');
  const [remarks, setRemarks] = useState(entry?.remarks ?? '');
  const [err, setErr] = useState('');
  const item = budget.find(b => b.key === itemKey) ?? null;
  const monthOpts = useMemo(() => { const s = new Set(fyMonths(fyOfMonth(date.slice(0, 7) || todayIso().slice(0, 7)))); s.add(month); return [...s].sort(); }, [date, month]);
  const onDate = (v: string): void => {
    setDate(v);
    const p = parseDate(v);
    if (p) { setMonth(monthKeyOf(p)); setWeek(weekOfIso(p)); }
  };
  const submit = (): void => {
    const d = parseDate(date); const q = parseFloat(qty);
    if (!d) return setErr('Enter a valid issue date.');
    if (!item) return setErr('Select a budgeted item.');
    if (!(q > 0)) return setErr('Issued quantity must be greater than zero.');
    if (!dept.trim()) return setErr('Enter the user department.');
    onSave({
      id: entry?.id ?? uid(), date: d, month, fy: fyOfMonth(month), week, dept: cleanDept(dept), itemKey: item.key, itemName: item.name, qty: q,
      remarks: remarks.trim(), source: entry?.source ?? 'Manual', enteredBy: entry?.enteredBy ?? user, enteredAt: entry?.enteredAt ?? nowIso(),
    });
  };
  const lbl = 'flex flex-col gap-1 text-xs font-semibold';
  return (
    <Modal P={P} title={entry ? 'Edit Issue Entry' : 'Manual Issue Entry'} onClose={onClose}
      footer={<>
        {err && <span className="mr-auto text-[11px] font-semibold" style={{ color: P.over }}>{err}</span>}
        <button type="button" className={btnCls} style={ghostSty(P)} onClick={onClose}>Cancel</button>
        <button type="button" className={btnCls} style={primarySty(P)} onClick={submit}><Check size={14} />{entry ? 'Update Entry' : 'Add Entry'}</button>
      </>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={lbl}>Issue Date<input type="date" className={inputCls} style={inputSty(P)} value={date} onChange={e => onDate(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className={lbl}>Week
            <select className={inputCls} style={inputSty(P)} value={week} onChange={e => setWeek(Number(e.target.value) as WeekNo)}>{WEEKS.map(w => <option key={w} value={w}>Week {w}</option>)}</select>
          </label>
          <label className={lbl}>Month
            <select className={inputCls} style={inputSty(P)} value={month} onChange={e => setMonth(e.target.value)}>{monthOpts.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
          </label>
        </div>
        <label className={`${lbl} sm:col-span-2`}>Item Name (budgeted items only)
          <select className={inputCls} style={inputSty(P)} value={itemKey} onChange={e => setItemKey(e.target.value)}>
            <option value="">— Select item —</option>
            {CATS.map(c => (
              <optgroup key={c} label={c}>
                {budget.filter(b => b.category === c).map(b => <option key={b.key} value={b.key}>{b.name} ({b.uom})</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label className={lbl}>Issued Qty{item ? ` (${item.uom})` : ''}<input type="number" min="0" step="any" className={inputCls} style={inputSty(P)} value={qty} onChange={e => setQty(e.target.value)} /></label>
        <label className={lbl}>User Department
          <input list="gsm-depts" className={inputCls} style={inputSty(P)} value={dept} onChange={e => setDept(e.target.value)} placeholder="e.g. Sewing" />
          <datalist id="gsm-depts">{depts.map(d => <option key={d} value={d} />)}</datalist>
        </label>
        <label className={`${lbl} sm:col-span-2`}>Remarks<input className={inputCls} style={inputSty(P)} value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Optional" /></label>
        {item && (
          <div className="rounded-lg border p-2.5 text-xs sm:col-span-2" style={{ borderColor: P.border, background: P.accentSoft }}>
            Budget Rate <b className="tabular-nums">BDT {fmtN(item.rate, 2)}</b> / {item.uom} · Used Amount <b className="tabular-nums">BDT {fmtN((parseFloat(qty) || 0) * item.rate, 2)}</b> · Monthly budget {fmtQ(item.yearlyQty / 12)} {item.uom}
          </div>
        )}
      </div>
    </Modal>
  );
}

function DataToolsModal({ P, store, onClose, onRemoveAlias, onClearExcel, onClearIssues, onClearBudget }: {
  P: Palette; store: StoreData; onClose: () => void; onRemoveAlias: (k: string) => void; onClearExcel: () => void; onClearIssues: () => void; onClearBudget: () => void;
}) {
  const aliasList = Object.entries(store.aliases);
  const excelCount = store.issues.filter(i => i.source === 'Excel').length;
  const nameOf = (k: string): string => (k === IGNORE ? 'Excluded (not a budget item)' : store.budget.find(b => normStr(b.name) === k)?.name ?? k);
  return (
    <Modal P={P} title="Data Tools & Matching Rules" onClose={onClose}>
      <div className="space-y-4 text-xs">
        <section>
          <p className="mb-1 font-extrabold">Saved matching rules ({aliasList.length})</p>
          {aliasList.length === 0 ? <p style={{ color: P.muted }}>No rules yet. Rules are created in the issue-import “Match review”.</p> : (
            <div className="max-h-52 overflow-auto rounded-lg border" style={{ borderColor: P.border }}>
              {aliasList.map(([k, v]) => (
                <div key={k} className="flex items-center gap-2 border-b px-2 py-1 last:border-0" style={{ borderColor: P.border }}>
                  <span className="min-w-0 flex-1 truncate"><b>{k}</b> → {nameOf(v)}</span>
                  <button type="button" aria-label={`Remove rule ${k}`} onClick={() => onRemoveAlias(k)} style={{ color: P.over }}><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="space-y-2">
          <p className="font-extrabold">Clear data</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnCls} style={dangerSty(P)} disabled={!excelCount} onClick={onClearExcel}><Trash2 size={13} />Clear Excel-imported issues ({excelCount.toLocaleString()})</button>
            <button type="button" className={btnCls} style={dangerSty(P)} disabled={!store.issues.length} onClick={onClearIssues}><Trash2 size={13} />Clear ALL issue lines ({store.issues.length.toLocaleString()})</button>
            <button type="button" className={btnCls} style={dangerSty(P)} disabled={!store.budget.length} onClick={onClearBudget}><Trash2 size={13} />Clear budget &amp; issues</button>
          </div>
          <p style={{ color: P.muted }}>Changes are applied to the screen first – press Save Data (or leave Auto-Save ON) to write them to Firestore.</p>
        </section>
      </div>
    </Modal>
  );
}

/* ============================================================================
 * TABLE DEFINITIONS
 * ========================================================================== */
const sum = <T,>(rows: T[], pick: (r: T) => number): number => rows.reduce((s, r) => s + pick(r), 0);

function compareCols(P: Palette): ColDef<CompareRow>[] {
  const neg = (v: number): CSSProperties | undefined => (v < 0 ? { color: P.over, fontWeight: 700 } : undefined);
  return [
    { key: 'item', label: 'Item Name', defaultOn: true, value: r => r.item.name, text: r => r.item.name, render: r => <span className="font-bold">{r.item.name}</span>, foot: () => 'TOTAL' },
    { key: 'cat', label: 'Category', defaultOn: true, value: r => r.item.category, text: r => r.item.category },
    { key: 'uom', label: 'UOM', defaultOn: true, value: r => r.item.uom, text: r => r.item.uom },
    { key: 'rate', label: 'Budget Rate (BDT)', align: 'right', defaultOn: true, value: r => r.item.rate, text: r => fmtN(r.item.rate, 2) },
    { key: 'yq', label: 'Yearly Budget Qty', align: 'right', defaultOn: true, value: r => r.yearlyQty, text: r => fmtQ(r.yearlyQty) },
    { key: 'ya', label: 'Yearly Budget (BDT)', align: 'right', defaultOn: false, value: r => r.yearlyAmt, text: r => fmtN(r.yearlyAmt, 2), foot: rows => fmtN(sum(rows, r => r.yearlyAmt), 2) },
    { key: 'mq', label: 'Monthly Budget Qty (÷12)', align: 'right', defaultOn: true, value: r => r.monthlyQty, text: r => fmtQ(r.monthlyQty) },
    { key: 'ma', label: 'Monthly Budget (BDT)', align: 'right', defaultOn: true, value: r => r.monthlyAmt, text: r => fmtN(r.monthlyAmt, 2), foot: rows => fmtN(sum(rows, r => r.monthlyAmt), 2) },
    { key: 'wq', label: 'Weekly Budget Qty (÷4)', align: 'right', defaultOn: false, value: r => r.weeklyQty, text: r => fmtQ(r.weeklyQty) },
    { key: 'wa', label: 'Weekly Budget (BDT)', align: 'right', defaultOn: false, value: r => r.weeklyAmt, text: r => fmtN(r.weeklyAmt, 2), foot: rows => fmtN(sum(rows, r => r.weeklyAmt), 2) },
    { key: 'pq', label: 'Active Period Budget Qty', align: 'right', defaultOn: true, value: r => r.periodQty, text: r => fmtQ(r.periodQty) },
    { key: 'iq', label: 'Issued Qty', align: 'right', defaultOn: true, value: r => r.issuedQty, text: r => fmtQ(r.issuedQty) },
    { key: 'ua', label: 'Used Amount (BDT)', align: 'right', defaultOn: true, value: r => r.usedAmt, text: r => fmtN(r.usedAmt, 2), foot: rows => fmtN(sum(rows, r => r.usedAmt), 2) },
    { key: 'rq', label: 'Remaining Qty', align: 'right', defaultOn: true, value: r => r.remQty, text: r => fmtQ(r.remQty), render: r => <span style={neg(r.remQty)}>{fmtQ(r.remQty)}</span> },
    { key: 'ra', label: 'Remaining Amount (BDT)', align: 'right', defaultOn: true, value: r => r.remAmt, text: r => fmtN(r.remAmt, 2), render: r => <span style={neg(r.remAmt)}>{fmtN(r.remAmt, 2)}</span>, foot: rows => fmtN(sum(rows, r => r.remAmt), 2) },
    {
      key: 'pct', label: 'Consumption %', align: 'right', defaultOn: true, value: r => Math.min(r.pct, 9999), text: r => fmtPct(r.pct),
      foot: rows => { const b = sum(rows, r => r.periodAmt); return b > 0 ? fmtPct((sum(rows, r => r.usedAmt) / b) * 100) : '0.0%'; },
    },
    {
      key: 'st', label: 'Status', align: 'center', defaultOn: true, value: r => r.status, text: r => r.status,
      render: r => <span className="inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold" style={statusSty(P, r.status)}>{r.status === 'Safe' ? 'Safe <75%' : r.status === 'Warning' ? 'Warning 75–99%' : 'Over Budget ≥100%'}</span>,
    },
  ];
}
function registerCols(): ColDef<RegisterRow>[] {
  return [
    { key: 'date', label: 'Date', defaultOn: true, value: r => r.entry.date, text: r => fmtDate(r.entry.date), foot: () => 'TOTAL' },
    { key: 'week', label: 'Week', align: 'center', defaultOn: true, value: r => r.entry.week, text: r => `Week ${r.entry.week}` },
    { key: 'dept', label: 'User Department', defaultOn: true, value: r => r.entry.dept, text: r => r.entry.dept },
    {
      key: 'item', label: 'Item Name', defaultOn: true, value: r => r.item?.name ?? r.entry.itemName, text: r => r.item?.name ?? r.entry.itemName,
      render: r => <span className="font-bold" title={r.item && normStr(r.item.name) !== normStr(r.entry.itemName) ? `As issued: ${r.entry.itemName}` : undefined}>{r.item?.name ?? r.entry.itemName}</span>,
    },
    { key: 'cat', label: 'Category', defaultOn: true, value: r => r.category, text: r => r.category },
    { key: 'qty', label: 'Issued Qty', align: 'right', defaultOn: true, value: r => r.entry.qty, text: r => fmtQ(r.entry.qty) },
    { key: 'uom', label: 'UOM', defaultOn: true, value: r => r.uom, text: r => r.uom },
    { key: 'rate', label: 'Budget Rate (BDT)', align: 'right', defaultOn: true, value: r => r.rate, text: r => fmtN(r.rate, 2) },
    { key: 'amt', label: 'Used Amount (BDT)', align: 'right', defaultOn: true, value: r => r.amount, text: r => fmtN(r.amount, 2), foot: rows => fmtN(sum(rows, r => r.amount), 2) },
    { key: 'rem', label: 'Remarks', defaultOn: true, value: r => r.entry.remarks, text: r => r.entry.remarks },
    {
      key: 'by', label: 'Entered By', defaultOn: true, value: r => r.entry.enteredBy, text: r => r.entry.enteredBy,
      render: r => <span title={r.entry.enteredAt ? new Date(r.entry.enteredAt).toLocaleString('en-GB') : undefined}>{r.entry.enteredBy || '—'}</span>,
    },
    { key: 'src', label: 'Source', align: 'center', defaultOn: false, value: r => r.entry.source, text: r => r.entry.source },
  ];
}

function sortRows<T>(rows: T[], cols: ColDef<T>[], key: string, dir: 'asc' | 'desc'): T[] {
  const c = cols.find(x => x.key === key);
  if (!c) return rows;
  const m = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = c.value(a); const y = c.value(b);
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * m;
  });
}

function DataTable<T>({ P, cols, rows, rowKey, sort, onSort, actions, empty }: {
  P: Palette; cols: ColDef<T>[]; rows: T[]; rowKey: (r: T) => string; sort: { key: string; dir: 'asc' | 'desc' }; onSort: (k: string) => void;
  actions?: (r: T) => ReactNode; empty: string;
}) {
  const hasFoot = cols.some(c => c.foot);
  const al = (a?: string): string => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');
  return (
    <div className="max-h-[70vh] overflow-auto rounded-xl border" style={{ borderColor: P.border }}>
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr>
            {cols.map(c => (
              <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                className={`sticky top-0 z-10 cursor-pointer select-none whitespace-nowrap px-2 py-2 font-extrabold ${al(c.align)}`}
                style={{ background: P.thead, color: P.theadText, borderBottom: `2px solid ${P.accent2}` }} onClick={() => onSort(c.key)}>
                {c.label}{sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
              </th>
            ))}
            {actions && <th className="sticky top-0 z-10 px-2 py-2" style={{ background: P.thead, color: P.theadText, borderBottom: `2px solid ${P.accent2}` }}>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={cols.length + (actions ? 1 : 0)} className="px-3 py-10 text-center" style={{ color: P.muted }}>{empty}</td></tr>}
          {rows.map((r, i) => (
            <tr key={rowKey(r)} style={{ background: i % 2 ? P.rowAlt : P.card, borderBottom: `1px solid ${P.border}` }}>
              {cols.map(c => <td key={c.key} className={`whitespace-nowrap px-2 py-1.5 tabular-nums ${al(c.align)}`}>{c.render ? c.render(r) : c.text(r)}</td>)}
              {actions && <td className="whitespace-nowrap px-2 py-1.5 text-center">{actions(r)}</td>}
            </tr>
          ))}
        </tbody>
        {hasFoot && rows.length > 0 && (
          <tfoot>
            <tr>
              {cols.map(c => (
                <td key={c.key} className={`sticky bottom-0 whitespace-nowrap px-2 py-2 font-extrabold tabular-nums ${al(c.align)}`} style={{ background: P.accentSoft, borderTop: `2px solid ${P.accent}` }}>
                  {c.foot ? c.foot(rows) : ''}
                </td>
              ))}
              {actions && <td className="sticky bottom-0" style={{ background: P.accentSoft, borderTop: `2px solid ${P.accent}` }} />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/* ============================================================================
 * MAIN COMPONENT
 * ========================================================================== */
interface Notice { kind: 'ok' | 'err' | 'info'; text: string; }
interface FilterState { cat: 'ALL' | Cat; fy: string; month: string; week: 'ALL' | WeekNo; dept: string; search: string; }
const FILTER_DEFAULT: FilterState = { cat: 'ALL', fy: '', month: 'ALL', week: 'ALL', dept: 'ALL', search: '' };

function FullFyMatrix({ P, rows }: { P: Palette; rows: MatrixRow[] }) {
  const monthTotals = FY_MONTH_NAMES.map((_, month) => sum(rows, row => row.monthQty[month] ?? 0));
  const yearlyQty = sum(rows, row => row.item.yearlyQty);
  const totalQty = sum(rows, row => row.totalQty);
  const totalUsed = sum(rows, row => row.usedAmt);
  const totalRemaining = sum(rows, row => row.remaining);
  return (
    <div className="overflow-auto rounded-xl border" style={{ borderColor: P.border }}>
      <table className="min-w-max text-[11px]">
        <thead style={{ background: P.thead, color: P.theadText }}>
          <tr>
            {['Item Name', 'Category', 'UOM', 'Rate (BDT)', 'Yearly Budget Qty', 'Monthly Budget (÷12)', ...FY_MONTH_NAMES, 'Total YTD Issued Qty', 'Total Used (BDT)', 'Remaining Balance (BDT)'].map((heading, index) => (
              <th key={heading} className={`whitespace-nowrap px-2.5 py-2 font-extrabold ${index < 3 ? 'text-left' : 'text-right'}`}>{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={row.item.key} style={{ background: rowIndex % 2 ? P.rowAlt : P.card }}>
              <td className="px-2.5 py-1.5 font-bold">{row.item.name}</td>
              <td className="px-2.5 py-1.5">{row.item.category}</td>
              <td className="px-2.5 py-1.5">{row.item.uom}</td>
              <td className="px-2.5 py-1.5 text-right tabular-nums">{fmtN(row.item.rate, 2)}</td>
              <td className="px-2.5 py-1.5 text-right tabular-nums">{fmtQ(row.item.yearlyQty)}</td>
              <td className="px-2.5 py-1.5 text-right tabular-nums">{fmtQ(row.item.yearlyQty / 12)}</td>
              {FY_MONTH_NAMES.map((month, index) => {
                const qty = row.monthQty[index] ?? 0;
                const over = qty > row.item.yearlyQty / 12;
                return <td key={month} className="px-2.5 py-1.5 text-right tabular-nums" style={over ? { background: P.overBg, color: P.over, fontWeight: 700 } : undefined}>{fmtQ(qty)}</td>;
              })}
              <td className="px-2.5 py-1.5 text-right font-bold tabular-nums">{fmtQ(row.totalQty)}</td>
              <td className="px-2.5 py-1.5 text-right tabular-nums">{fmtN(row.usedAmt, 2)}</td>
              <td className="px-2.5 py-1.5 text-right tabular-nums">{fmtN(row.remaining, 2)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={21} className="px-3 py-8 text-center" style={{ color: P.muted }}>No budget items match the filters.</td></tr>}
        </tbody>
        {rows.length > 0 && (
          <tfoot style={{ background: P.accentSoft, fontWeight: 800, borderTop: `2px solid ${P.accent}` }}>
            <tr>
              <td className="px-2.5 py-2">TOTAL</td><td /><td />
              <td className="px-2.5 py-2 text-right">—</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{fmtQ(yearlyQty)}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{fmtQ(yearlyQty / 12)}</td>
              {monthTotals.map((qty, index) => <td key={FY_MONTH_NAMES[index]} className="px-2.5 py-2 text-right tabular-nums">{fmtQ(qty)}</td>)}
              <td className="px-2.5 py-2 text-right tabular-nums">{fmtQ(totalQty)}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{fmtN(totalUsed, 2)}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{fmtN(totalRemaining, 2)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export default function GeneralStoreMonitoring({ unitId, unitName, unitAddress, epyllionLogoUrl, currentUser, isDark, canEdit }: GeneralStoreMonitoringProps) {
  const mode = useThemeMode(isDark);
  const P = PALETTES[mode];
  const user = currentUser?.full_name?.trim() || currentUser?.email?.trim() || 'Unknown user';

  /* ---------------- core state ---------------- */
  const [store, setStore] = useState<StoreData>(EMPTY_STORE);
  const storeRef = useRef<StoreData>(EMPTY_STORE);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const failedRef = useRef<StoreData | null>(null);
  const remoteChunks = useRef(0);
  const [savedAt, setSavedAt] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [autoSave, setAutoSave] = useState<boolean>(() => lsGet('gsm_autosave') !== '0');
  const editing = canEdit && unlocked;

  /* ---------------- view state ---------------- */
  const [filters, setFilters] = useState<FilterState>(FILTER_DEFAULT);
  const [tab, setTab] = useState<TabId>('compare');
  const [barMetric, setBarMetric] = useState<'amt' | 'qty'>('amt');
  const [deptMetric, setDeptMetric] = useState<'amt' | 'qty'>('amt');
  const [topN, setTopN] = useState<number | 'ALL'>(10);
  const [viewMode, setViewMode] = useState<'standard' | 'matrix'>('standard');
  const [showWarn, setShowWarn] = useState(true);
  const [page, setPage] = useState(0);
  const [sorts, setSorts] = useState<Record<TabId, { key: string; dir: 'asc' | 'desc' }>>({ compare: { key: '', dir: 'asc' }, register: { key: '', dir: 'desc' } });
  const [colVis, setColVis] = useState<Record<TabId, Record<string, boolean>>>(() => safeJson<Record<TabId, Record<string, boolean>>>(lsGet('gsm_cols_v1')) ?? { compare: {}, register: {} });

  /* ---------------- modals ---------------- */
  const [budgetImport, setBudgetImport] = useState<{ parse: BudgetParse; fileName: string } | null>(null);
  const [issueImport, setIssueImport] = useState<{ table: IssueTable; fileName: string } | null>(null);
  const [manual, setManual] = useState<{ entry: IssueEntry | null } | null>(null);
  const [tools, setTools] = useState(false);
  const budgetFileRef = useRef<HTMLInputElement>(null);
  const issueFileRef = useRef<HTMLInputElement>(null);

  /* ---------------- mutate / persistence ---------------- */
  const mutate = useCallback((fn: (s: StoreData) => StoreData): void => {
    const next = { ...fn(storeRef.current), updatedAt: nowIso(), updatedBy: user };
    storeRef.current = next;
    setStore(next);
    setDirty(true);
  }, [user]);

  useEffect(() => {
    let alive = true;
    setLoading(true); setStore(EMPTY_STORE); storeRef.current = EMPTY_STORE; setDirty(false); setUnlocked(false);
    setFilters(FILTER_DEFAULT); setNotice(null); setSavedAt(''); failedRef.current = null; remoteChunks.current = 0;
    const cache = readCache(unitId);
    const apply = (s: StoreData, d: boolean): void => { storeRef.current = s; setStore(s); setDirty(d); };
    void (async () => {
      if (cache?.unsaved) { apply(cache.store, true); setNotice({ kind: 'info', text: 'Unsaved local changes from your last session were restored. Press Save Data to write them to Firestore.' }); }
      try {
        const remote = await loadRemote(unitId);
        if (!alive) return;
        remoteChunks.current = remote?.chunks ?? 0;
        if (!cache?.unsaved) {
          if (remote) { apply(remote.store, false); writeCache(unitId, remote.store, false); }
          else if (cache) apply(cache.store, false);
        }
      } catch (e) {
        if (!alive) return;
        if (cache && !cache.unsaved) apply(cache.store, false);
        setNotice({ kind: 'err', text: `Could not read Firestore (${errMsg(e)}).${cache ? ' Showing the last cached copy.' : ''}` });
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [unitId]);

  useEffect(() => {
    if (loading) return;
    const t = window.setTimeout(() => writeCache(unitId, store, dirty), 700);
    return () => window.clearTimeout(t);
  }, [store, dirty, loading, unitId]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent): void => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const saveNow = useCallback(async (): Promise<void> => {
    if (!canEdit || savingRef.current) return;
    savingRef.current = true; setSaving(true);
    const snap = storeRef.current;
    try {
      remoteChunks.current = await saveRemote(unitId, snap, remoteChunks.current, user);
      failedRef.current = null;
      if (storeRef.current === snap) { setDirty(false); writeCache(unitId, snap, false); }
      setSavedAt(nowIso());
      setNotice({ kind: 'ok', text: 'Saved to Firestore.' });
    } catch (e) {
      failedRef.current = snap;
      setNotice({ kind: 'err', text: `Save failed – ${errMsg(e)}. Your changes are kept on this device; press Save Data to retry.` });
    } finally { savingRef.current = false; setSaving(false); }
  }, [canEdit, unitId, user]);

  useEffect(() => {
    if (!autoSave || !dirty || !canEdit || loading || saving) return;
    if (failedRef.current === storeRef.current) return;
    const t = window.setTimeout(() => { void saveNow(); }, 1500);
    return () => window.clearTimeout(t);
  }, [autoSave, dirty, canEdit, loading, saving, store, saveNow]);

  useEffect(() => { if (notice?.kind === 'ok') { const t = window.setTimeout(() => setNotice(null), 3500); return () => window.clearTimeout(t); } return undefined; }, [notice]);

  const toggleAuto = (): void => { const v = !autoSave; setAutoSave(v); lsSet('gsm_autosave', v ? '1' : '0'); };
  const toggleCol = (t: TabId, k: string, def: boolean): void => setColVis(prev => {
    const n = { ...prev, [t]: { ...prev[t], [k]: !(prev[t][k] ?? def) } };
    lsSet('gsm_cols_v1', JSON.stringify(n));
    return n;
  });

  /* ---------------- derived data ---------------- */
  const defaultFy = store.meta?.fy ?? store.issues.map(i => i.fy).sort().pop() ?? currentFy();
  const f: Filters = useMemo(() => ({ ...filters, fy: filters.fy || defaultFy }), [filters, defaultFy]);
  const setF = (patch: Partial<FilterState>): void => { setFilters(p => ({ ...p, ...patch })); setPage(0); };
  const itemMap = useMemo(() => new Map(store.budget.map(b => [b.key, b])), [store.budget]);
  const fyOptions = useMemo(() => [...new Set([defaultFy, currentFy(), ...store.issues.map(i => i.fy)])].sort().reverse(), [defaultFy, store.issues]);
  const deptOptions = useMemo(() => [...new Set(store.issues.map(i => i.dept))].sort((a, b) => a.localeCompare(b)), [store.issues]);
  const deptSuggestions = useMemo(() => [...new Set([...DEFAULT_DEPTS, ...deptOptions])].sort((a, b) => a.localeCompare(b)), [deptOptions]);
  const search = f.search.trim().toLowerCase();

  const compareAll = useMemo(() => buildCompare(store.budget, store.issues, f), [store.budget, store.issues, f]);
  const annualCompare = useMemo(
    () => buildCompare(store.budget, store.issues, { ...f, month: 'ALL', week: 'ALL', dept: 'ALL' }),
    [store.budget, store.issues, f],
  );
  const registerAll = useMemo(() => buildRegister(store.issues, itemMap, f), [store.issues, itemMap, f]);
  const cCols = useMemo(() => compareCols(P), [P]);
  const rCols = useMemo(() => registerCols(), []);
  const visCompare = useMemo(() => cCols.filter(c => colVis.compare[c.key] ?? c.defaultOn), [cCols, colVis]);
  const visRegister = useMemo(() => rCols.filter(c => colVis.register[c.key] ?? c.defaultOn), [rCols, colVis]);

  const compareRows = useMemo(() => {
    const filtered = search ? compareAll.filter(r => `${r.item.name} ${r.item.category} ${r.item.uom}`.toLowerCase().includes(search)) : compareAll;
    return sortRows(filtered, cCols, sorts.compare.key, sorts.compare.dir);
  }, [compareAll, search, cCols, sorts.compare]);
  const registerRows = useMemo(() => {
    const filtered = search ? registerAll.filter(r => `${r.entry.itemName} ${r.item?.name ?? ''} ${r.entry.dept} ${r.entry.remarks} ${r.category}`.toLowerCase().includes(search)) : registerAll;
    return sortRows(filtered, rCols, sorts.register.key, sorts.register.dir);
  }, [registerAll, search, rCols, sorts.register]);
  const pageCount = Math.max(1, Math.ceil(registerRows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pagedRegister = useMemo(() => registerRows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE), [registerRows, safePage]);

  const kpi = useMemo(() => {
    const budAmt = sum(compareAll, r => r.periodAmt); const budQty = sum(compareAll, r => r.periodQty);
    const usedAmt = sum(compareAll, r => r.usedAmt); const issQty = sum(compareAll, r => r.issuedQty);
    return {
      items: compareAll.length,
      gos: compareAll.filter(r => r.item.category === CATS[0]).length, ps: compareAll.filter(r => r.item.category === CATS[1]).length,
      budAmt, budQty, usedAmt, issQty, remAmt: budAmt - usedAmt, remQty: budQty - issQty, util: budAmt > 0 ? (usedAmt / budAmt) * 100 : 0,
    };
  }, [compareAll]);
  const annualKpi = useMemo(() => {
    const budAmt = sum(annualCompare, r => r.yearlyAmt); const budQty = sum(annualCompare, r => r.yearlyQty);
    const usedAmt = sum(annualCompare, r => r.usedAmt); const issQty = sum(annualCompare, r => r.issuedQty);
    return {
      items: annualCompare.length,
      gos: annualCompare.filter(r => r.item.category === CATS[0]).length,
      ps: annualCompare.filter(r => r.item.category === CATS[1]).length,
      budAmt, budQty, usedAmt, issQty, remAmt: budAmt - usedAmt, remQty: budQty - issQty,
      util: budAmt > 0 ? (usedAmt / budAmt) * 100 : 0,
    };
  }, [annualCompare]);
  const matrixRows = useMemo(() => {
    const months = fyMonths(f.fy);
    const issued = new Map<string, number[]>();
    for (const entry of store.issues) {
      if (entry.fy !== f.fy || (f.dept !== 'ALL' && entry.dept !== f.dept)) continue;
      const monthIndex = months.indexOf(entry.month);
      if (monthIndex < 0) continue;
      const values = issued.get(entry.itemKey) ?? Array.from({ length: 12 }, () => 0);
      values[monthIndex] += entry.qty;
      issued.set(entry.itemKey, values);
    }
    return store.budget
      .filter(item => f.cat === 'ALL' || item.category === f.cat)
      .filter(item => !search || `${item.name} ${item.category} ${item.uom}`.toLowerCase().includes(search))
      .map(item => {
        const monthQty = issued.get(item.key) ?? Array.from({ length: 12 }, () => 0);
        const totalQty = sum(monthQty, value => value);
        const usedAmt = totalQty * item.rate;
        return { item, monthQty, totalQty, usedAmt, remaining: item.yearlyAmt - usedAmt };
      });
  }, [store.budget, store.issues, f.fy, f.cat, f.dept, search]);
  const warnMonth = useMemo(() => warnMonthOf(f, store.issues), [f, store.issues]);
  const warnings = useMemo(() => buildWarnings(store.budget, store.issues, f, warnMonth), [store.budget, store.issues, f, warnMonth]);
  const deptRows = useMemo(() => buildDepts(registerAll, deptMetric), [registerAll, deptMetric]);
  const deptSlices = useMemo(() => {
    const val = (d: DeptRow): number => (deptMetric === 'amt' ? d.amt : d.qty);
    const top = deptRows.slice(0, 8);
    const rest = deptRows.slice(8);
    const items = top.map((d, i) => ({ label: d.dept, value: val(d), color: DONUT_COLORS[i % DONUT_COLORS.length], extra: deptMetric === 'amt' ? `${fmtQ(d.qty)} qty` : `BDT ${fmtN(d.amt, 0)}` }));
    if (rest.length) items.push({ label: `Others (${rest.length})`, value: sum(rest, val), color: DONUT_COLORS[8], extra: '' });
    return items;
  }, [deptRows, deptMetric]);
  const catSlices = useMemo(() => CATS.map((c, i) => {
    const rows = registerAll.filter(r => r.category === c);
    return { label: c, value: deptMetric === 'amt' ? sum(rows, r => r.amount) : sum(rows, r => r.entry.qty), color: i === 0 ? DONUT_COLORS[0] : DONUT_COLORS[1], extra: deptMetric === 'amt' ? `${fmtQ(sum(rows, r => r.entry.qty))} qty` : `BDT ${fmtN(sum(rows, r => r.amount), 0)}` };
  }), [registerAll, deptMetric]);
  const fmtMetric = (v: number): string => (deptMetric === 'amt' ? `BDT ${fmtN(v, 0)}` : fmtQ(v));
  const period = periodLabel(f);
  const filterText = `Category: ${f.cat === 'ALL' ? 'All' : f.cat} | FY ${f.fy} | ${f.month === 'ALL' ? 'All months' : monthLabel(f.month)} | ${f.week === 'ALL' ? 'All weeks' : `Week ${f.week}`} | Dept: ${f.dept === 'ALL' ? 'All' : f.dept}${search ? ` | Search: “${f.search.trim()}”` : ''}`;

  /* ---------------- file handlers ---------------- */
  const pickFile = async (file: File | undefined, kind: 'budget' | 'issue'): Promise<void> => {
    if (!file) return;
    if (!editing) { setNotice({ kind: 'err', text: 'Unlock to Edit before uploading.' }); return; }
    if (kind === 'issue' && !store.budget.length) { setNotice({ kind: 'err', text: 'Upload the Annual Budget first – issue lines are matched and priced from it.' }); return; }
    setBusy(`Reading ${file.name}…`); setNotice(null);
    await new Promise(r => setTimeout(r, 40));
    try {
      const sheets = await readWorkbook(file);
      if (kind === 'budget') setBudgetImport({ parse: parseBudget(sheets, file.name), fileName: file.name });
      else setIssueImport({ table: locateIssueTable(sheets), fileName: file.name });
    } catch (e) { setNotice({ kind: 'err', text: errMsg(e) }); }
    finally { setBusy(''); }
  };

  const applyBudget = (): void => {
    if (!budgetImport) return;
    const { parse, fileName } = budgetImport;
    const impact = rebindIssues(storeRef.current.issues, parse.items, storeRef.current.aliases);
    mutate(s => ({ ...s, budget: parse.items, issues: impact.kept, meta: { fy: parse.fy, fileName, uploadedAt: nowIso(), uploadedBy: user, sheet: parse.sheet } }));
    setFilters(p => ({ ...p, fy: parse.fy }));
    setBudgetImport(null);
    setNotice({ kind: 'ok', text: `Budget applied: ${parse.items.length} items for FY ${parse.fy}${impact.dropped ? ` · ${impact.dropped} issue line(s) removed (item not in new budget)` : ''}.` });
  };
  const applyIssues = (r: { entries: IssueEntry[]; aliases: Record<string, string>; mode: 'merge' | 'replace' }): void => {
    let added = 0; let skipped = 0;
    mutate(s => {
      const fys = new Set(r.entries.map(e => e.fy));
      const base = r.mode === 'replace' ? s.issues.filter(e => !(e.source === 'Excel' && fys.has(e.fy))) : s.issues;
      const fresh = filterNewIssues(r.entries, base);
      added = fresh.entries.length;
      skipped = fresh.skipped;
      return { ...s, issues: [...base, ...fresh.entries], aliases: r.aliases };
    });
    setIssueImport(null);
    setFilters(p => ({ ...p, fy: p.fy || store.meta?.fy || '' }));
    setNotice({ kind: 'ok', text: `Imported ${added.toLocaleString()} new issue entr${added === 1 ? 'y' : 'ies'}; skipped ${skipped.toLocaleString()} previously uploaded entr${skipped === 1 ? 'y' : 'ies'}. Non-budget items were ignored.` });
  };
  const saveManual = (e: IssueEntry): void => {
    mutate(s => ({ ...s, issues: s.issues.some(x => x.id === e.id) ? s.issues.map(x => (x.id === e.id ? e : x)) : [...s.issues, e] }));
    setManual(null);
    setNotice({ kind: 'ok', text: 'Issue entry saved.' });
  };
  const deleteEntry = (e: IssueEntry): void => {
    if (!window.confirm(`Delete issue of ${fmtQ(e.qty)} × ${e.itemName} (${e.dept}, ${fmtDate(e.date)})?`)) return;
    mutate(s => ({ ...s, issues: s.issues.filter(x => x.id !== e.id) }));
  };

  /* ---------------- export / print ---------------- */
  const exportExcel = (): void => {
    const wb = XLSX.utils.book_new();
    const add = (name: string, aoa: (string | number)[][], widths?: number[]): void => {
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      if (widths) ws['!cols'] = widths.map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, name);
    };
    add('Summary', [
      ['Epyllion Group'], [unitName], [unitAddress], ['Administration – General Store Monitoring'], [filterText], [`Generated ${new Date().toLocaleString('en-GB')} by ${user}`], [],
      ['Total Budgeted Items', kpi.items], [`Active Period Budget Qty (${period})`, kpi.budQty], ['Active Period Budget (BDT)', kpi.budAmt],
      ['Actual Issued Qty', kpi.issQty], ['Used Amount (BDT)', kpi.usedAmt], ['Remaining Qty', kpi.remQty], ['Remaining Amount (BDT)', kpi.remAmt], ['Utilization %', Number(kpi.util.toFixed(2))],
      [`Early-warning items (Week 1+2 > 75% of monthly budget, ${monthLabel(warnMonth)})`, warnings.length],
    ], [58, 24]);
    add('Budget vs Actual', [cCols.map(c => c.label), ...compareRows.map(r => cCols.map(c => c.value(r)))], cCols.map(c => Math.max(12, c.label.length + 2)));
    add('Issue Register', [rCols.map(c => c.label), ...registerRows.map(r => rCols.map(c => c.value(r)))], rCols.map(c => Math.max(12, c.label.length + 2)));
    add('Department Summary', [['User Department', 'Issued Qty', 'Used Amount (BDT)', 'Share % (by selected metric)'], ...deptRows.map(d => [d.dept, d.qty, Number(d.amt.toFixed(2)), Number(d.share.toFixed(2))])], [28, 14, 20, 24]);
    add('Budget Master', [['Item Name', 'Category', 'UOM', 'Budget Rate (BDT)', 'Yearly Qty', 'Yearly Amount (BDT)', 'Monthly Qty', 'Monthly Amount (BDT)', 'Weekly Qty', 'Weekly Amount (BDT)'],
      ...store.budget.map(b => [b.name, b.category, b.uom, b.rate, b.yearlyQty, b.yearlyAmt, b.yearlyQty / 12, b.yearlyAmt / 12, b.yearlyQty / 48, b.yearlyAmt / 48])], [30, 26, 10, 16, 14, 20, 14, 20, 14, 20]);
    XLSX.writeFile(wb, `General_Store_Monitoring_${unitId}_FY${f.fy}_${stampName()}.xlsx`);
  };
  const exportCsv = (): void => {
    const csv = tab === 'compare'
      ? toCsv(cCols.map(c => c.label), compareRows.map(r => cCols.map(c => c.value(r))))
      : toCsv(rCols.map(c => c.label), registerRows.map(r => rCols.map(c => c.value(r))));
    downloadBlob(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), `General_Store_${tab === 'compare' ? 'Budget_vs_Actual' : 'Issue_Register'}_${unitId}_${stampName()}.csv`);
  };
  const doPrint = (): void => {
    const w = window.open('', '_blank');
    if (!w) { setNotice({ kind: 'err', text: 'The print window was blocked – allow pop-ups for this site and try again.' }); return; }
    const isCmp = tab === 'compare';
    const cols = (isCmp ? visCompare : visRegister) as ColDef<CompareRow & RegisterRow>[];
    const rows = (isCmp ? compareRows : registerRows) as (CompareRow & RegisterRow)[];
    const hasFoot = cols.some(c => c.foot);
    const html = buildPrintHtml({
      title: isCmp ? 'Budget vs. Actual Compare Table' : 'Department-Wise Issue Register', logoUrl: new URL(epyllionLogoUrl, window.location.href).href,
      unitName, unitAddress, filterText: `${filterText} | Period: ${period}`, user,
      kpis: [
        { label: 'Budgeted Items', value: String(kpi.items) }, { label: `Budget (BDT) · ${period}`, value: fmtN(kpi.budAmt, 0) },
        { label: 'Used Amount (BDT)', value: fmtN(kpi.usedAmt, 0) }, { label: 'Remaining (BDT)', value: fmtN(kpi.remAmt, 0) },
        { label: 'Utilization', value: fmtPct(kpi.util) }, { label: 'Early Warnings', value: String(warnings.length) },
      ],
      head: cols.map(c => c.label), align: cols.map(c => c.align ?? 'left'), rows: rows.map(r => cols.map(c => c.text(r))),
      footer: hasFoot ? cols.map(c => (c.foot ? c.foot(rows) : '')) : null,
      warnings: warnings.slice(0, 8).map(w2 => `${w2.item.name}: ${fmtQ(w2.w12Qty)} of ${fmtQ(w2.monthlyQty)} ${w2.item.uom} (${fmtPct(w2.pct)})`),
    });
    w.document.open(); w.document.write(html); w.document.close();
  };

  /* ---------------- data tools ---------------- */
  const confirmDo = (msg: string, fn: () => void): void => { if (window.confirm(msg)) fn(); };

  /* ---------------- render helpers ---------------- */
  const card = { background: P.card, borderColor: P.border, boxShadow: P.shadow } as const;
  const sel = `${inputCls} min-w-[120px]`;
  const labelCls = 'flex flex-col gap-1 text-[10px] font-extrabold uppercase tracking-wide';
  const onSort = (t: TabId) => (k: string): void => setSorts(p => ({ ...p, [t]: { key: k, dir: p[t].key === k && p[t].dir === 'asc' ? 'desc' : 'asc' } }));
  const hasBudget = store.budget.length > 0;
  const activeCols = tab === 'compare' ? cCols : rCols;
  const lockTitle = canEdit ? (unlocked ? 'Lock – stop editing' : 'Unlock to edit this module') : 'You have view-only access to this module';

  return (
    <div className="space-y-4 tabular-nums" style={{ color: P.text }} data-gsm-theme={mode}>
      <input ref={budgetFileRef} type="file" accept=".xlsx,.xls,.xlsb,.csv" className="hidden" onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; void pickFile(fl, 'budget'); }} />
      <input ref={issueFileRef} type="file" accept=".xlsx,.xls,.xlsb,.csv" className="hidden" onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; void pickFile(fl, 'issue'); }} />

      <section className="rounded-2xl border p-3" style={card} aria-label="Stationery category">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wide" style={{ color: P.muted }}>Dashboard Category</p>
            <p className="text-xs font-semibold">Filter all dashboard figures and views</p>
          </div>
          <div className="inline-flex max-w-full flex-wrap overflow-hidden rounded-lg border" style={{ borderColor: P.border }} role="group" aria-label="Dashboard category">
            {([
              ['ALL', 'General & Production'],
              [CATS[0], 'General Office Stationery'],
              [CATS[1], 'Production Stationery'],
            ] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={filters.cat === value}
                className="px-3 py-2 text-xs font-extrabold transition-colors"
                style={filters.cat === value ? { background: P.accent, color: '#fff' } : { background: P.card, color: P.text }}
                onClick={() => setF({ cat: value })}>{label}</button>
            ))}
          </div>
        </div>
      </section>

      {/* ============ HEADER / TOOLBAR ============ */}
      <section className="rounded-2xl border p-4" style={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em]" style={{ color: P.accent2 }}>Administration</p>
            <h2 className="text-lg font-black leading-tight">General Store Monitoring</h2>
            <p className="mt-0.5 text-xs" style={{ color: P.muted }}>{unitName} · General office &amp; Production stationery · {period}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
              <span className="rounded-full px-2 py-0.5" style={editing ? { background: P.warnBg, color: P.warn } : { background: P.accentSoft, color: P.accent }}>{editing ? 'EDIT MODE' : canEdit ? 'LOCKED' : 'VIEW ONLY'}</span>
              <span className="rounded-full px-2 py-0.5" style={dirty ? { background: P.warnBg, color: P.warn } : { background: P.safeBg, color: P.safe }}>{saving ? 'SAVING…' : dirty ? 'UNSAVED CHANGES' : 'ALL CHANGES SAVED'}</span>
              {savedAt && <span style={{ color: P.muted }}>Last saved {new Date(savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
              {store.meta && <span style={{ color: P.muted }}>Budget: {store.meta.fileName} · FY {store.meta.fy}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={!canEdit} title={lockTitle} className={btnCls} style={unlocked && canEdit ? { background: P.accent2, color: '#fff', border: `1px solid ${P.accent2}` } : ghostSty(P)} onClick={() => setUnlocked(u => !u)}>
              {unlocked && canEdit ? <><Unlock size={14} />Lock</> : <><Lock size={14} />Unlock to Edit</>}
            </button>
            <button type="button" role="switch" aria-checked={autoSave} disabled={!canEdit} onClick={toggleAuto} className={btnCls} style={ghostSty(P)} title="Automatically save changes to Firestore">
              <span className="relative inline-block h-4 w-7 rounded-full transition-colors" style={{ background: autoSave ? P.accent : P.track }}>
                <span className="absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all" style={{ left: autoSave ? 14 : 2 }} />
              </span>
              Auto-Save ({autoSave ? 'ON' : 'OFF'})
            </button>
            <button type="button" disabled={!canEdit || saving || loading} className={btnCls} style={primarySty(P)} onClick={() => { void saveNow(); }}>
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}Save Data
            </button>
            <Popover P={P} right label="Export Excel/CSV" icon={<Download size={14} />}>
              {close => (
                <div className="flex flex-col gap-1">
                  <button type="button" className={`${btnCls} justify-start`} style={ghostSty(P)} disabled={!hasBudget} onClick={() => { exportExcel(); close(); }}><FileSpreadsheet size={14} />Excel workbook (all sheets)</button>
                  <button type="button" className={`${btnCls} justify-start`} style={ghostSty(P)} disabled={!hasBudget} onClick={() => { exportCsv(); close(); }}><Download size={14} />CSV – current tab</button>
                </div>
              )}
            </Popover>
            <button type="button" className={btnCls} style={ghostSty(P)} disabled={!hasBudget} onClick={doPrint}><Printer size={14} />Print / PDF</button>
          </div>
        </div>
        {editing && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: P.border }}>
            <span className="text-[10px] font-extrabold uppercase tracking-wide" style={{ color: P.muted }}>Data entry</span>
            <button type="button" className={btnCls} style={primarySty(P)} disabled={!!busy} onClick={() => budgetFileRef.current?.click()}><Upload size={14} />Upload Annual Budget</button>
            <button type="button" className={btnCls} style={primarySty(P)} disabled={!!busy || !hasBudget} onClick={() => issueFileRef.current?.click()}><Upload size={14} />Upload Weekly / Monthly Issue</button>
            <button type="button" className={btnCls} style={ghostSty(P)} disabled={!hasBudget} onClick={() => setManual({ entry: null })}><Plus size={14} />Manual Issue Entry</button>
            <button type="button" className={btnCls} style={ghostSty(P)} onClick={() => setTools(true)}><SlidersHorizontal size={14} />Data Tools</button>
            {busy && <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: P.accent }}><RefreshCw size={13} className="animate-spin" />{busy}</span>}
          </div>
        )}
      </section>

      {notice && (
        <div role="status" className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold"
          style={notice.kind === 'err' ? { background: P.overBg, color: P.over, borderColor: `${P.over}55` } : notice.kind === 'ok' ? { background: P.safeBg, color: P.safe, borderColor: `${P.safe}55` } : { background: P.warnBg, color: P.warn, borderColor: `${P.warn}55` }}>
          <AlertCircle size={14} className="mt-0.5 shrink-0" /><span className="flex-1">{notice.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}><X size={14} /></button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border p-10 text-center text-xs" style={{ ...card, color: P.muted }}><RefreshCw size={18} className="mx-auto mb-2 animate-spin" />Loading store data for {unitName}…</div>
      ) : !hasBudget ? (
        <div className="rounded-2xl border p-10 text-center" style={card}>
          <FileSpreadsheet size={34} className="mx-auto mb-3" style={{ color: P.accent }} />
          <h3 className="text-sm font-extrabold">No annual budget loaded for {unitName}</h3>
          <p className="mx-auto mt-1 max-w-xl text-xs" style={{ color: P.muted }}>
            {canEdit ? 'Click “Unlock to Edit”, then “Upload Annual Budget”. Only the “General office stationery” and “Production stationery” rows are imported; the weekly / monthly issue file is matched against them and priced from the budget rate.' : 'An authorised editor needs to upload the annual budget for this unit first.'}
          </p>
        </div>
      ) : (
        <>
          {/* ============ FIXED ANNUAL AND SELECTED-PERIOD KPI ROWS ============ */}
          <section className="space-y-2" aria-label="Annual and selected-period key figures">
            <p className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: P.muted }}>Annual FY Overview · FY {f.fy} · unaffected by month and week selection</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi P={P} label="TOTAL BUDGETED ITEMS" value={String(annualKpi.items)} sub={`Office ${annualKpi.gos} · Production ${annualKpi.ps}`} />
              <Kpi P={P} label="ANNUAL BUDGET (FY)" value={`BDT ${fmtN(annualKpi.budAmt, 0)}`} sub={`Qty ${fmtQ(annualKpi.budQty)}`} />
              <Kpi P={P} label="ANNUAL ISSUED (YTD)" value={`BDT ${fmtN(annualKpi.usedAmt, 0)}`} sub={`Qty ${fmtQ(annualKpi.issQty)}`} tone={annualKpi.util >= 100 ? 'over' : undefined} />
              <Kpi P={P} label="ANNUAL REMAINING BALANCE" value={`BDT ${fmtN(annualKpi.remAmt, 0)}`} sub={`Qty ${fmtQ(annualKpi.remQty)} · ${fmtPct(annualKpi.util)} utilized`} tone={annualKpi.remAmt < 0 ? 'over' : undefined} />
            </div>
            <p className="pt-1 text-[10px] font-extrabold uppercase tracking-wider" style={{ color: P.muted }}>Selected Month / Week · {period}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi P={P} label="MONTHLY / PERIOD BUDGET" value={`BDT ${fmtN(kpi.budAmt, 0)}`} sub={`Qty ${fmtQ(kpi.budQty)}`} />
              <Kpi P={P} label="PERIOD ACTUAL ISSUED" value={`BDT ${fmtN(kpi.usedAmt, 0)}`} sub={`Qty ${fmtQ(kpi.issQty)}`} tone={kpi.util >= 100 ? 'over' : undefined} />
              <Kpi P={P} label="PERIOD REMAINING & UTILIZATION %" value={`BDT ${fmtN(kpi.remAmt, 0)}`} sub={`Qty ${fmtQ(kpi.remQty)} · ${fmtPct(kpi.util)} utilized`} tone={kpi.remAmt < 0 ? 'over' : undefined} />
              <button type="button" className="text-left" onClick={() => setShowWarn(s => !s)} aria-expanded={showWarn} aria-label="Toggle early over-consumption warning list">
                <Kpi P={P} label="EARLY OVER-CONSUMPTION ALERT" value={`${warnings.length} item${warnings.length === 1 ? '' : 's'}`} sub={`Week 1 + 2 > 75% of monthly budget · ${monthLabel(warnMonth)}`} tone={warnings.length ? 'over' : 'safe'} />
              </button>
            </div>
          </section>

          {warnings.length > 0 && showWarn && (
            <section className="rounded-2xl border p-3" style={{ background: P.warnBg, borderColor: `${P.warn}66`, color: P.text }} role="alert">
              <div className="mb-2 flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0" style={{ color: P.warn }} />
                <div>
                  <p className="text-xs font-extrabold" style={{ color: P.warn }}>Early Over-Consumption Warning – {monthLabel(warnMonth)}</p>
                  <p className="text-[11px]" style={{ color: P.muted }}>Week 1 + Week 2 issues have already used more than 75% of the monthly budget (annual ÷ 12). Please control further issues for the rest of the month.</p>
                </div>
              </div>
              <div className="overflow-auto rounded-lg border" style={{ borderColor: `${P.warn}55`, background: P.card }}>
                <table className="w-full text-[11px]">
                  <thead><tr style={{ background: P.thead, color: P.theadText }}>
                    {['Item', 'UOM', 'Week 1+2 Issued', 'Monthly Budget Qty', 'Used of Month', 'Left for Wk 3–4', 'Amount Used (BDT)'].map((h, i) => <th key={h} className={`px-2 py-1.5 font-extrabold ${i > 1 ? 'text-right' : 'text-left'}`}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {warnings.slice(0, 12).map((w, i) => (
                      <tr key={w.item.key} style={{ background: i % 2 ? P.rowAlt : P.card }}>
                        <td className="px-2 py-1 font-bold">{w.item.name}</td><td className="px-2 py-1">{w.item.uom}</td>
                        <td className="px-2 py-1 text-right">{fmtQ(w.w12Qty)}</td><td className="px-2 py-1 text-right">{fmtQ(w.monthlyQty)}</td>
                        <td className="px-2 py-1 text-right font-extrabold" style={{ color: w.pct >= 100 ? P.over : P.warn }}>{fmtPct(w.pct)}</td>
                        <td className="px-2 py-1 text-right" style={w.monthlyQty - w.w12Qty < 0 ? { color: P.over, fontWeight: 700 } : undefined}>{fmtQ(w.monthlyQty - w.w12Qty)}</td>
                        <td className="px-2 py-1 text-right">{fmtN(w.w12Qty * w.item.rate, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {warnings.length > 12 && <p className="mt-1 text-[11px]" style={{ color: P.muted }}>+ {warnings.length - 12} more item(s) – see the full list in the Budget vs. Actual table.</p>}
            </section>
          )}

          {/* ============ CHARTS ============ */}
          <section className="grid gap-3 lg:grid-cols-5">
            <div className="rounded-2xl border p-3 lg:col-span-3" style={card}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wide">Budget vs. Actual Issued</h3>
                  <p className="text-[11px]" style={{ color: P.muted }}>{period} · grey = budget, colour = actual{barMetric === 'qty' ? ' · quantity bars are scaled per item (units differ)' : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex overflow-hidden rounded-lg border" style={{ borderColor: P.border }} role="group" aria-label="Chart metric">
                    {(['amt', 'qty'] as const).map(m => (
                      <button key={m} type="button" aria-pressed={barMetric === m} className="px-2.5 py-1 text-[11px] font-bold" style={barMetric === m ? { background: P.accent, color: '#fff' } : { background: P.card, color: P.text }} onClick={() => setBarMetric(m)}>{m === 'amt' ? 'BDT' : 'Qty'}</button>
                    ))}
                  </div>
                  <select aria-label="Items shown" className={inputCls} style={inputSty(P)} value={topN} onChange={e => setTopN(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}>
                    {[8, 10, 15, 25, 40].map(n => <option key={n} value={n}>Top {n}</option>)}
                    <option value="ALL">All Items</option>
                  </select>
                </div>
              </div>
              <BarCompare P={P} rows={compareAll} metric={barMetric} topN={topN} />
              <div className="mt-3 flex flex-wrap gap-3 text-[10px]" style={{ color: P.muted }}>
                <span><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: P.accent }} />Safe &lt;75%</span>
                <span><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: P.accent2 }} />Warning 75–99%</span>
                <span><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: P.over }} />Over ≥100%</span>
              </div>
            </div>
            <div className="space-y-3 lg:col-span-2">
              <div className="rounded-2xl border p-3" style={card}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide">Department-Wise Consumption</h3>
                  <div className="inline-flex overflow-hidden rounded-lg border" style={{ borderColor: P.border }} role="group" aria-label="Share metric">
                    {(['amt', 'qty'] as const).map(m => (
                      <button key={m} type="button" aria-pressed={deptMetric === m} className="px-2.5 py-1 text-[11px] font-bold" style={deptMetric === m ? { background: P.accent, color: '#fff' } : { background: P.card, color: P.text }} onClick={() => setDeptMetric(m)}>{m === 'amt' ? 'BDT' : 'Qty'}</button>
                    ))}
                  </div>
                </div>
                {deptSlices.length === 0 ? <p className="py-8 text-center text-xs" style={{ color: P.muted }}>No issues recorded for these filters.</p> : (
                  <div className="flex items-center gap-3">
                    <Donut P={P} data={deptSlices} label="Department share" centerTop={deptMetric === 'amt' ? fmtN(sum(deptRows, d => d.amt), 0) : fmtQ(sum(deptRows, d => d.qty))} centerBottom={deptMetric === 'amt' ? 'BDT used' : 'qty issued'} />
                    <Legend P={P} items={deptSlices} fmt={fmtMetric} />
                  </div>
                )}
              </div>
              <div className="rounded-2xl border p-3" style={card}>
                <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide">Category Split</h3>
                {sum(catSlices, c => c.value) === 0 ? <p className="py-6 text-center text-xs" style={{ color: P.muted }}>No issues recorded for these filters.</p> : (
                  <div className="flex items-center gap-3">
                    <Donut P={P} data={catSlices} label="Category split" centerTop={deptMetric === 'amt' ? fmtN(sum(catSlices, c => c.value), 0) : fmtQ(sum(catSlices, c => c.value))} centerBottom={deptMetric === 'amt' ? 'BDT used' : 'qty issued'} />
                    <Legend P={P} items={catSlices} fmt={fmtMetric} />
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ============ FILTERS ============ */}
          <section className="rounded-2xl border p-3" style={card}>
            <div className="flex flex-wrap items-end gap-3">
              <label className={labelCls} style={{ color: P.muted }}>Financial Year
                <select className={sel} style={inputSty(P)} value={f.fy} onChange={e => setF({ fy: e.target.value, month: 'ALL' })}>{fyOptions.map(y => <option key={y} value={y}>FY {y}</option>)}</select>
              </label>
              <label className={labelCls} style={{ color: P.muted }}>Month
                <select className={sel} style={inputSty(P)} value={filters.month} onChange={e => setF({ month: e.target.value })}>
                  <option value="ALL">All Months</option>{fyMonths(f.fy).map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
              </label>
              <label className={labelCls} style={{ color: P.muted }}>Week
                <select className={sel} style={inputSty(P)} value={String(filters.week)} onChange={e => setF({ week: e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as WeekNo) })}>
                  <option value="ALL">All Weeks</option>{WEEKS.map(w => <option key={w} value={w}>Week {w}</option>)}
                </select>
              </label>
              <label className={labelCls} style={{ color: P.muted }}>User Department
                <select className={sel} style={inputSty(P)} value={filters.dept} onChange={e => setF({ dept: e.target.value })}>
                  <option value="ALL">All Departments</option>{deptOptions.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label className={`${labelCls} min-w-[180px] flex-1`} style={{ color: P.muted }}>Search
                <span className="relative block">
                  <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2" style={{ color: P.muted }} />
                  <input className={`${inputCls} w-full pl-7`} style={inputSty(P)} placeholder="Item, department, remarks…" value={filters.search} onChange={e => setF({ search: e.target.value })} />
                </span>
              </label>
              <Popover P={P} right label="Columns" icon={<SlidersHorizontal size={14} />}>
                {() => (
                  <div className="max-h-72 overflow-auto pr-1">
                    <p className="px-1 pb-1 text-[10px] font-extrabold uppercase" style={{ color: P.muted }}>{tab === 'compare' ? 'Budget vs. Actual' : 'Issue Register'} columns</p>
                    {(activeCols as ColDef<unknown>[]).map(c => (
                      <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:opacity-80">
                        <input type="checkbox" checked={colVis[tab][c.key] ?? c.defaultOn} onChange={() => toggleCol(tab, c.key, c.defaultOn)} />{c.label}
                      </label>
                    ))}
                  </div>
                )}
              </Popover>
              <button type="button" className={btnCls} style={ghostSty(P)} onClick={() => { setFilters(FILTER_DEFAULT); setPage(0); }}><RefreshCw size={13} />Reset</button>
            </div>
            {f.fy !== (store.meta?.fy ?? f.fy) && <p className="mt-2 text-[11px]" style={{ color: P.warn }}>Note: the uploaded budget is for FY {store.meta?.fy}. Issues of FY {f.fy} are priced at those budget rates.</p>}
            {f.dept !== 'ALL' && <p className="mt-2 text-[11px]" style={{ color: P.muted }}>The department filter narrows issued quantities; the budget itself is unit-wide, so department figures show their share of the unit budget.</p>}
          </section>

          {/* ============ TABS ============ */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border p-1" style={{ borderColor: P.border, background: P.card }} role="tablist">
                {([['compare', 'Budget vs. Actual Compare Table'], ['register', 'Department-Wise Issue Register']] as [TabId, string][]).map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className="rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors"
                    style={tab === id ? { background: P.accent, color: '#fff', boxShadow: `inset 0 -3px 0 ${P.accent2}` } : { color: P.text }}>{label}</button>
                ))}
              </div>
              {tab === 'compare' && (
                <div className="inline-flex overflow-hidden rounded-lg border" style={{ borderColor: P.border }} role="group" aria-label="View mode">
                  {([['standard', 'Standard Compare'], ['matrix', 'Full FY Matrix (July – June)']] as const).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={viewMode === value} onClick={() => setViewMode(value)}
                      className="px-3 py-1.5 text-[11px] font-extrabold"
                      style={viewMode === value ? { background: P.accent, color: '#fff' } : { background: P.card, color: P.text }}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px]" style={{ color: P.muted }}>
                {tab === 'compare' ? `${viewMode === 'matrix' ? matrixRows.length : compareRows.length} item(s) · ${viewMode === 'matrix' ? `full FY ${f.fy} issued quantities` : `remaining & consumption against ${period}`}` : `${registerRows.length.toLocaleString()} issue line(s) · priced at budget rate`}
              </p>
            </div>
            {tab === 'compare' ? (
              viewMode === 'matrix'
                ? <FullFyMatrix P={P} rows={matrixRows} />
                : <DataTable P={P} cols={visCompare} rows={compareRows} rowKey={r => r.item.key} sort={sorts.compare} onSort={onSort('compare')} empty="No budget items match the filters." />
            ) : (
              <>
                <DataTable P={P} cols={visRegister} rows={pagedRegister} rowKey={r => r.entry.id} sort={sorts.register} onSort={onSort('register')} empty="No issue lines for the selected filters."
                  actions={editing ? r => (
                    <span className="inline-flex gap-1.5">
                      <button type="button" aria-label="Edit entry" title="Edit" style={{ color: P.accent }} onClick={() => setManual({ entry: r.entry })}><Pencil size={13} /></button>
                      <button type="button" aria-label="Delete entry" title="Delete" style={{ color: P.over }} onClick={() => deleteEntry(r.entry)}><Trash2 size={13} /></button>
                    </span>
                  ) : undefined} />
                {registerRows.length > PAGE_SIZE && (
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: P.muted }}>Page {safePage + 1} of {pageCount} · totals in the footer cover the {PAGE_SIZE} rows on this page; exports include everything.</span>
                    <span className="flex gap-2">
                      <button type="button" className={btnCls} style={ghostSty(P)} disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
                      <button type="button" className={btnCls} style={ghostSty(P)} disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>Next</button>
                    </span>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}

      {/* ============ MODALS ============ */}
      {budgetImport && <BudgetImportModal P={P} parse={budgetImport.parse} fileName={budgetImport.fileName} existingIssues={store.issues} aliases={store.aliases} onApply={applyBudget} onClose={() => setBudgetImport(null)} />}
      {issueImport && (
        <IssueImportModal P={P} table={issueImport.table} fileName={issueImport.fileName} budget={store.budget} aliases={store.aliases} defaultFy={store.meta?.fy ?? currentFy()} user={user}
          existingIssues={store.issues} onApply={applyIssues} onClose={() => setIssueImport(null)} />
      )}
      {manual && <ManualEntryModal P={P} budget={store.budget} depts={deptSuggestions} entry={manual.entry} user={user} onSave={saveManual} onClose={() => setManual(null)} />}
      {tools && (
        <DataToolsModal P={P} store={store} onClose={() => setTools(false)}
          onRemoveAlias={k => mutate(s => { const a = { ...s.aliases }; delete a[k]; return { ...s, aliases: a }; })}
          onClearExcel={() => confirmDo('Remove all Excel-imported issue lines? Manual entries are kept.', () => mutate(s => ({ ...s, issues: s.issues.filter(i => i.source !== 'Excel') })))}
          onClearIssues={() => confirmDo('Remove ALL issue lines (Excel and manual)? The budget is kept.', () => mutate(s => ({ ...s, issues: [] })))}
          onClearBudget={() => confirmDo('Remove the budget AND all issue lines for this unit?', () => { mutate(s => ({ ...s, budget: [], meta: null, issues: [] })); setTools(false); })} />
      )}
    </div>
  );
}