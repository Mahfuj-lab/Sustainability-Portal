/* eslint-disable @typescript-eslint/no-explicit-any */
// ============================================================
// EMPLOYEE GATE PASS & OUT-TIME REGISTER
// Human Resource -> Gate pass Report
// Firestore: hr_gate_pass_{unitId}/register   (JSON payload of every pass)     localStorage mirror: hr_gate_pass_{unitId}
// Employee details are looked up from the Total Manpower master (localStorage hr_emp_master_{unitId} -> Firestore hr_employee_master_{unitId}).
// ============================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { ChevronDown, DoorOpen, FileSpreadsheet, Lock, Printer, Save, Trash2, Unlock } from 'lucide-react';
import { employeeMirrorKey, fetchEmployeeMasterFromCloud } from './TotalManpowerDatabase';
import { CORPORATE_CSS, PRINT_TRIGGER, corporateHeader, esc, openPrintWindow, signatureFooter } from './printKit';

export interface GatePassManagerProps {
  selectedUnit: string;
  unitFullName?: string;
  unitAddress?: string;
  epyllionLogoUrl?: string;
  /** Edit permission for this sub-module (Edit / Entry access + year not locked). View-only users get a read-only register. */
  canEdit?: boolean;
  userName?: string;
  userEmail?: string;
  isDark?: boolean;
  restGet: (path: string) => Promise<any>;
  restSet: (collectionId: string, docId: string, data: any) => Promise<any>;
}

interface Pass {
  id: string; date: string; empId: string; name: string; designation: string; department: string;
  outTime: string; inTime: string; minutes: number; purpose: string; note: string; enteredAt: string; enteredBy: string;
}
type Period = 'day' | 'week' | 'month' | 'semi' | 'year';

const PURPOSES = ['Personal', 'Medical', 'Bank / Official', 'Emergency', 'Others'];
const PERIODS: { id: Period; label: string }[] = [
  { id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' },
  { id: 'semi', label: 'Semi-Quarterly' }, { id: 'year', label: 'Annually' },
];
const COLS: { id: string; label: string; heads: string[]; get: (p: Pass) => (string | number)[] }[] = [
  { id: 'date', label: 'Date', heads: ['Date'], get: p => [p.date] },
  { id: 'empId', label: 'Office ID', heads: ['Office ID'], get: p => [p.empId] },
  { id: 'name', label: 'Name', heads: ['Name'], get: p => [p.name] },
  { id: 'designation', label: 'Designation', heads: ['Designation'], get: p => [p.designation] },
  { id: 'department', label: 'Department/Section', heads: ['Department / Section'], get: p => [p.department] },
  { id: 'out', label: 'Out Time', heads: ['Out Time'], get: p => [p.outTime] },
  { id: 'in', label: 'In Time', heads: ['In Time'], get: p => [p.inTime] },
  { id: 'mins', label: 'Gate Pass Time (Mins)', heads: ['Gate Pass Time (Mins)'], get: p => [p.minutes] },
  { id: 'purpose', label: 'Purpose', heads: ['Purpose'], get: p => [p.note ? `${p.purpose} — ${p.note}` : p.purpose] },
  { id: 'audit', label: 'Entry Date & Entered By', heads: ['Entry Date & Time', 'Entered By'], get: p => [p.enteredAt, p.enteredBy] },
];
const ALL_COLS = COLS.map(c => c.id);

const pad = (n: number) => String(n).padStart(2, '0');
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return toISO(d); };
const unitIdOf = (u: string) => String(u || 'unit').replace(/[^A-Za-z0-9_-]+/g, '_');
const idKey = (v: string) => String(v || '').trim().toUpperCase();
const toMin = (t: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const fromMin = (m: number) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };
const fmtDur = (m: number) => `${Math.floor(m / 60)} hr ${pad(m % 60)} min`;
const periodRange = (p: Period, a: string): [string, string] => {
  if (p === 'day') return [a, a];
  if (p === 'week') return [addDays(a, -6), a];
  if (p === 'semi') return [addDays(a, -44), a];
  if (p === 'month') return [`${a.slice(0, 7)}-01`, toISO(new Date(Number(a.slice(0, 4)), Number(a.slice(5, 7)), 0))];
  return [`${a.slice(0, 4)}-01-01`, `${a.slice(0, 4)}-12-31`];
};
const readJSON = (k: string): any => { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch { return null; } };
const sumMin = (l: Pass[]) => l.reduce((s, p) => s + (p.minutes || 0), 0);

interface Draft { date: string; empId: string; name: string; designation: string; department: string; outTime: string; inTime: string; minutes: string; purpose: string; note: string }
const blank = (): Draft => ({ date: toISO(new Date()), empId: '', name: '', designation: '', department: '', outTime: '', inTime: '', minutes: '', purpose: 'Personal', note: '' });

const GatePassManager: React.FC<GatePassManagerProps> = ({
  selectedUnit, unitFullName, unitAddress, epyllionLogoUrl, canEdit, userName, userEmail, isDark = true, restGet, restSet,
}) => {
  const unit = selectedUnit;
  const unitId = unitIdOf(unit);
  const collectionId = `hr_gate_pass_${unitId}`;
  const localKey = `hr_gate_pass_${unitId}`;
  const autoKey = `hr_gate_pass_autosave_${unitId}`;
  const allowEdit = !!canEdit;

  const [records, setRecords] = useState<Pass[]>([]);
  const [unlocked, setUnlocked] = useState(false);
  const [autoSave, setAutoSave] = useState(() => localStorage.getItem(autoKey) !== 'off');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [idOpen, setIdOpen] = useState(false);
  const [employees, setEmployees] = useState<Map<string, any>>(new Map());
  const [period, setPeriod] = useState<Period>('month');
  const [anchor, setAnchor] = useState(() => toISO(new Date()));
  const [lookup, setLookup] = useState('');
  const [topN, setTopN] = useState(10);
  const [cols, setCols] = useState<string[]>(ALL_COLS);
  const [colMenu, setColMenu] = useState(false);

  const editable = allowEdit && unlocked;
  const recRef = useRef<Pass[]>([]);
  const dirtyRef = useRef(false);
  const autoRef = useRef(autoSave);
  const verRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  autoRef.current = autoSave;
  recRef.current = records;
  useEffect(() => { if (!allowEdit) setUnlocked(false); }, [allowEdit]);

  // ---------- Employee master (Total Manpower) — device mirror + Firestore, for the active unit ----------
  useEffect(() => {
    let off = false;
    const readLocal = () => {
      const m = new Map<string, any>();
      (readJSON(employeeMirrorKey(unit))?.employees || []).forEach((e: any) => m.set(idKey(e.empId), e));
      return m;
    };
    setEmployees(readLocal());
    // Cloud copy is merged in; when the device copy holds unsaved edits, those win over the cloud for the same ID.
    void fetchEmployeeMasterFromCloud(unit, restGet).then(cloud => {
      if (off || !cloud) return;
      const unsaved = readJSON(employeeMirrorKey(unit))?.synced === false;
      setEmployees(prev => {
        const m = new Map(prev);
        cloud.forEach(e => { const k = idKey(e.empId); if (!(unsaved && m.has(k))) m.set(k, e); });
        return m;
      });
    }).catch(() => undefined);
    const refresh = () => setEmployees(readLocal());
    window.addEventListener('hr-employee-master-updated', refresh);
    return () => { off = true; window.removeEventListener('hr-employee-master-updated', refresh); };
  }, [unit, restGet]);

  // ---------- Load / save ----------
  useEffect(() => {
    let off = false;
    const local = readJSON(localKey);
    setRecords(Array.isArray(local?.records) ? local.records : []);
    setDirty(false); dirtyRef.current = false;
    void restGet(`${collectionId}/register`).then(remote => {
      if (off || !remote?.payload || dirtyRef.current) return;
      if (local?.savedAt && String(local.savedAt) >= String(remote.updatedAt)) return;
      try {
        const list = JSON.parse(remote.payload);
        if (Array.isArray(list)) { setRecords(list); try { localStorage.setItem(localKey, JSON.stringify({ unit, savedAt: remote.updatedAt, records: list })); } catch { /* mirror only */ } }
      } catch { /* ignore a corrupt remote payload */ }
    }).catch(() => undefined);
    return () => { off = true; };
  }, [unit, collectionId, localKey, restGet]);

  const persist = useCallback(async (mode: 'auto' | 'manual') => {
    const list = recRef.current;
    const ver = verRef.current;
    const stamp = new Date().toISOString();
    try { localStorage.setItem(localKey, JSON.stringify({ unit, savedAt: stamp, records: list })); } catch { /* quota */ }
    setSaving(true);
    try {
      await restSet(collectionId, 'register', { unit, count: list.length, payload: JSON.stringify(list), updatedAt: stamp, updatedBy: userEmail || userName || '' });
      if (ver === verRef.current) { dirtyRef.current = false; setDirty(false); }
      setMsg({ tone: 'ok', text: mode === 'auto' ? 'Auto-saved.' : 'Gate pass register saved.' });
    } catch {
      setMsg({ tone: 'warn', text: 'Saved on this device, but the cloud save failed. Press Save Data to retry.' });
    } finally { setSaving(false); }
  }, [unit, collectionId, localKey, restSet, userEmail, userName]);

  const commit = (list: Pass[]) => {
    verRef.current += 1; recRef.current = list; setRecords(list);
    dirtyRef.current = true; setDirty(true);
    if (autoRef.current) {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => { timerRef.current = null; void persist('auto'); }, 1500);
    }
  };
  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);
  const toggleAuto = () => {
    const next = !autoSave;
    setAutoSave(next); autoRef.current = next;
    try { localStorage.setItem(autoKey, next ? 'on' : 'off'); } catch { /* preference only */ }
    if (!next && timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    if (next && dirtyRef.current) void persist('auto');
  };

  // ---------- Entry form ----------
  const matched = employees.get(idKey(draft.empId));
  // Instant suggestions: any employee whose ID or name contains what has been typed so far.
  const suggestions = useMemo(() => {
    const q = draft.empId.trim().toUpperCase();
    if (!q) return [];
    return [...employees.values()]
      .filter(e => idKey(String(e.empId || '')).includes(q) || String(e.name || '').toUpperCase().includes(q))
      .sort((a, b) => Number(!idKey(a.empId).startsWith(q)) - Number(!idKey(b.empId).startsWith(q)) || String(a.empId).localeCompare(String(b.empId), undefined, { numeric: true, sensitivity: 'base' }))
      .slice(0, 8);
  }, [employees, draft.empId]);
  const setId = (v: string) => {
    const e = employees.get(idKey(v));
    setDraft(d => ({ ...d, empId: v, ...(e ? { name: e.name || '', designation: e.designation || '', department: [e.department, e.section && e.section !== e.department ? e.section : ''].filter(Boolean).join(' / ') } : {}) }));
  };
  const setOut = (v: string) => setDraft(d => {
    const o = toMin(v), i = toMin(d.inTime), m = Number(d.minutes);
    if (o !== null && i !== null) return { ...d, outTime: v, minutes: String(((i - o) + 1440) % 1440) };
    if (o !== null && m > 0) return { ...d, outTime: v, inTime: fromMin(o + m) };
    return { ...d, outTime: v };
  });
  const setIn = (v: string) => setDraft(d => {
    const o = toMin(d.outTime), i = toMin(v);
    return o !== null && i !== null ? { ...d, inTime: v, minutes: String(((i - o) + 1440) % 1440) } : { ...d, inTime: v };
  });
  const setMins = (v: string) => setDraft(d => {
    const o = toMin(d.outTime), m = Number(v);
    return o !== null && m > 0 ? { ...d, minutes: v, inTime: fromMin(o + m) } : { ...d, minutes: v };
  });
  const addPass = () => {
    if (!editable) return;
    const mins = Number(draft.minutes);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return setMsg({ tone: 'warn', text: 'Select a valid date.' });
    if (!draft.empId.trim() || !draft.name.trim()) return setMsg({ tone: 'warn', text: 'Office ID and Name are required.' });
    if (toMin(draft.outTime) === null) return setMsg({ tone: 'warn', text: 'Enter the Out Time.' });
    if (!(mins > 0)) return setMsg({ tone: 'warn', text: 'Enter the In Time or the gate pass minutes.' });
    const pass: Pass = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date: draft.date, empId: draft.empId.trim(), name: draft.name.trim(),
      designation: draft.designation.trim(), department: draft.department.trim(), outTime: draft.outTime, inTime: draft.inTime || fromMin((toMin(draft.outTime) || 0) + mins),
      minutes: Math.round(mins), purpose: draft.purpose, note: draft.note.trim(),
      enteredAt: new Date().toLocaleString(), enteredBy: [userName, userEmail ? `(${userEmail})` : ''].filter(Boolean).join(' ') || 'Unknown',
    };
    commit([...recRef.current, pass]);
    setDraft(d => ({ ...blank(), date: d.date }));
    setMsg({ tone: 'ok', text: `Gate pass added for ${pass.name} (${pass.empId}).${autoRef.current ? '' : ' Press Save Data to store it.'}` });
  };

  // ---------- Period views ----------
  const [from, to] = periodRange(period, anchor);
  const inPeriod = useMemo(() => records.filter(r => r.date >= from && r.date <= to), [records, from, to]);
  const lookupKey = idKey(lookup);
  const empRecords = useMemo(() => (lookupKey ? records.filter(r => idKey(r.empId) === lookupKey) : []), [records, lookupKey]);
  const shown = useMemo(() => (lookupKey ? inPeriod.filter(r => idKey(r.empId) === lookupKey) : inPeriod)
    .slice().sort((a, b) => (b.date + b.outTime).localeCompare(a.date + a.outTime)), [inPeriod, lookupKey]);
  const leaders = useMemo(() => {
    const g = new Map<string, { empId: string; name: string; designation: string; count: number; minutes: number }>();
    inPeriod.forEach(r => {
      const k = idKey(r.empId), cur = g.get(k) || { empId: r.empId, name: r.name, designation: r.designation, count: 0, minutes: 0 };
      cur.count += 1; cur.minutes += r.minutes; g.set(k, cur);
    });
    return [...g.values()].sort((a, b) => b.minutes - a.minutes || b.count - a.count).slice(0, topN);
  }, [inPeriod, topN]);
  const profile = lookupKey ? (employees.get(lookupKey) || empRecords[0]) : null;
  const rangeLabel = from === to ? from : `${from} to ${to}`;

  // ---------- Export / print ----------
  const picked = COLS.filter(c => cols.includes(c.id));
  const heads = picked.flatMap(c => c.heads);
  const rowsOf = () => shown.map(p => picked.flatMap(c => c.get(p)));
  const guard = () => {
    if (!shown.length) { setMsg({ tone: 'warn', text: 'Nothing to export — no gate passes in this view.' }); return false; }
    if (!picked.length) { setMsg({ tone: 'warn', text: 'Tick at least one column in Export Columns.' }); return false; }
    return true;
  };
  const exportFile = (kind: 'xlsx' | 'csv') => {
    if (!guard()) return;
    const safe = rowsOf().map(r => r.map(c => (typeof c === 'string' && /^[=@]|^[+-](?![\d\s])/.test(c) ? `'${c}` : c)));
    const ws = XLSX.utils.aoa_to_sheet([heads, ...safe]);
    const base = `GatePass_${unitId}_${from}_${to}`;
    if (kind === 'csv') {
      const url = URL.createObjectURL(new Blob([`﻿${XLSX.utils.sheet_to_csv(ws)}`], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = `${base}.csv`; document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } else {
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Gate Pass'); XLSX.writeFile(wb, `${base}.xlsx`);
    }
  };
  const printReport = () => {
    if (!guard()) return;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Gate Pass Register — ${esc(unitFullName || unit)}</title><style>
@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a}${CORPORATE_CSS}
table{width:100%;border-collapse:collapse;font-size:9.5px}thead{display:table-header-group}tr{page-break-inside:avoid}
th{background:#065f46;color:#fff;text-align:left;padding:5px 6px;font-size:9px;text-transform:uppercase}
td{padding:3.5px 6px;border-bottom:1px solid #e2e8f0;vertical-align:top}tbody tr:nth-child(even) td{background:#f1f5f9}
.k{font-size:10.5px;margin:0 0 8px}</style></head><body>
${corporateHeader({ unitName: unitFullName || unit, unitAddress, logoUrl: epyllionLogoUrl }, 'Employee Gate Pass Register', `${rangeLabel} • ${PERIODS.find(p => p.id === period)?.label}${lookupKey ? ` • ID ${lookup.trim()}` : ''}`)}
<p class="k">Total passes: <b>${shown.length}</b> • Total time: <b>${esc(fmtDur(sumMin(shown)))}</b></p>
<table><thead><tr><th>SL</th>${heads.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
${rowsOf().map((r, i) => `<tr><td>${i + 1}</td>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('\n')}
</tbody></table>${signatureFooter()}${PRINT_TRIGGER}</body></html>`;
    if (!openPrintWindow(html)) setMsg({ tone: 'warn', text: 'Pop-up blocked — allow pop-ups for this site to print or save as PDF.' });
  };

  // ---------- Skin ----------
  const card = isDark ? 'rounded-2xl border border-slate-700/60 bg-[#131c2e] text-slate-100' : 'rounded-2xl border border-slate-200 bg-white text-slate-800';
  const inp = `rounded-lg border px-2.5 py-1.5 text-xs outline-none disabled:opacity-60 ${isDark ? 'border-slate-600 bg-[#0b1120] text-slate-100 [color-scheme:dark]' : 'border-slate-300 bg-white text-slate-800'}`;
  const btn = `inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${isDark ? 'border-slate-600 text-slate-200 hover:bg-[#1e293b]' : 'border-slate-300 text-slate-700 hover:bg-slate-100'}`;
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';
  const th = `px-2 py-2 text-left text-[10.5px] font-bold uppercase ${isDark ? 'text-emerald-200' : 'text-emerald-800'}`;
  const td = 'px-2 py-1.5 text-xs';
  const lbl = `flex flex-col gap-1 text-[11px] font-semibold ${muted}`;

  const logTable = (list: Pass[], withDelete: boolean) => (
    <div className="overflow-x-auto">
      <table className="min-w-full">
        <thead><tr>{['Date', 'Office ID', 'Name', 'Designation', 'Department / Section', 'Out', 'In', 'Mins', 'Purpose', 'Entry Date & Entered By'].map(h => <th key={h} className={th}>{h}</th>)}{withDelete && <th className={th} />}</tr></thead>
        <tbody className={isDark ? 'divide-y divide-slate-700/50' : 'divide-y divide-slate-200'}>
          {list.length === 0 && <tr><td colSpan={11} className={`${td} py-8 text-center ${muted}`}>No gate passes in this view.</td></tr>}
          {list.map(p => (
            <tr key={p.id}>
              <td className={td}>{p.date}</td><td className={`${td} font-semibold`}>{p.empId}</td><td className={td}>{p.name}</td><td className={td}>{p.designation}</td><td className={td}>{p.department}</td>
              <td className={td}>{p.outTime}</td><td className={td}>{p.inTime}</td><td className={`${td} font-bold`}>{p.minutes}</td>
              <td className={td}>{p.purpose}{p.note ? ` — ${p.note}` : ''}</td><td className={`${td} ${muted}`}>{p.enteredAt} • {p.enteredBy}</td>
              {withDelete && <td className={td}>{editable && <button type="button" title="Delete" onClick={() => commit(recRef.current.filter(r => r.id !== p.id))} className="text-rose-400 hover:text-rose-300"><Trash2 size={13} /></button>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className={`w-full space-y-4 rounded-3xl border p-3 sm:p-5 ${isDark ? 'border-slate-700/60 bg-[#0b1120] text-slate-100' : 'border-slate-200 bg-slate-50 text-slate-800'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white"><DoorOpen size={20} /></span>
          <div><h2 className="text-lg font-extrabold">Employee Gate Pass Register</h2><p className={`text-[11px] ${muted}`}>{unitFullName || unit} • Human Resource › Gate pass Report</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty && <span className="rounded-full border border-amber-400/50 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-300">Unsaved Changes</span>}
          {allowEdit
            ? (unlocked
              ? <button type="button" onClick={() => setUnlocked(false)} className={btn}><Lock size={13} /> Lock Register</button>
              : <button type="button" onClick={() => setUnlocked(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-white hover:bg-amber-600"><Unlock size={13} /> Unlock to Edit</button>)
            : <span className={`text-[11px] ${muted}`}>View only — Edit / Entry permission required.</span>}
          <button type="button" onClick={toggleAuto} disabled={!allowEdit} className={btn}>Auto-Save: {autoSave ? 'ON' : 'OFF'}</button>
          <button type="button" onClick={() => void persist('manual')} disabled={!editable || saving} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-50"><Save size={13} /> {saving ? 'Saving…' : 'Save Data'}</button>
        </div>
      </div>
      {msg && <div role="status" className={`flex justify-between rounded-xl border px-4 py-2 text-xs font-medium ${msg.tone === 'ok' ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300' : 'border-amber-400/30 bg-amber-500/10 text-amber-300'}`}><span>{msg.text}</span><button type="button" onClick={() => setMsg(null)} aria-label="Dismiss">×</button></div>}

      {/* ENTRY FORM */}
      <section className={`${card} p-4`}>
        <h3 className="mb-3 text-sm font-bold">New Gate Pass Entry {!editable && <span className={`text-[11px] font-normal ${muted}`}>— {allowEdit ? 'click Unlock to Edit to add entries' : 'read-only'}</span>}</h3>
        <fieldset disabled={!editable} className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <label className={lbl}>Date<input type="date" className={inp} value={draft.date} onChange={e => setDraft(d => ({ ...d, date: e.target.value }))} /></label>
          <div className="relative">
            <label className={lbl}>Office ID<input className={inp} value={draft.empId} onChange={e => { setId(e.target.value); setIdOpen(true); }} onFocus={() => setIdOpen(true)} onBlur={() => setIdOpen(false)} placeholder="e.g. 1001 or name" autoComplete="off" /></label>
            {idOpen && suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-auto rounded-lg border border-slate-600 bg-[#0f172a] py-1 text-xs shadow-xl">
                {suggestions.map(s => (
                  <li key={s.empId}>
                    <button type="button" onMouseDown={e => { e.preventDefault(); setId(s.empId); setIdOpen(false); }} className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-slate-200 hover:bg-emerald-500/15">
                      <span className="font-semibold">{s.empId}</span><span className="truncate text-slate-400">{s.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <label className={`${lbl} lg:col-span-2`}>Name<input className={inp} value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} placeholder={matched ? '' : 'Auto-filled from Total Manpower'} /></label>
          <label className={lbl}>Designation<input className={inp} value={draft.designation} onChange={e => setDraft(d => ({ ...d, designation: e.target.value }))} /></label>
          <label className={lbl}>Department / Section<input className={inp} value={draft.department} onChange={e => setDraft(d => ({ ...d, department: e.target.value }))} /></label>
          <label className={lbl}>Out Time<input type="time" className={inp} value={draft.outTime} onChange={e => setOut(e.target.value)} /></label>
          <label className={lbl}>In Time<input type="time" className={inp} value={draft.inTime} onChange={e => setIn(e.target.value)} /></label>
          <label className={lbl}>Gate Pass Time (Mins)<input type="number" min={1} className={inp} value={draft.minutes} onChange={e => setMins(e.target.value)} /></label>
          <label className={`${lbl} lg:col-span-3`}>Note (optional)<input className={inp} value={draft.note} onChange={e => setDraft(d => ({ ...d, note: e.target.value }))} /></label>
          <div className="col-span-2 flex flex-wrap items-center gap-1.5 md:col-span-4 lg:col-span-5">
            <span className={`text-[11px] font-semibold ${muted}`}>Purpose:</span>
            {PURPOSES.map(p => (
              <button key={p} type="button" onClick={() => setDraft(d => ({ ...d, purpose: p }))}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${draft.purpose === p ? 'border-emerald-500 bg-emerald-500 text-white' : isDark ? 'border-slate-600 text-slate-300' : 'border-slate-300 text-slate-600'}`}>{p}</button>
            ))}
            {draft.empId.trim() && <span className={`ml-2 text-[11px] ${matched ? 'text-emerald-400' : 'text-amber-400'}`}>{matched ? '✓ Matched in Total Manpower' : 'ID not found — enter details manually'}</span>}
          </div>
          <button type="button" onClick={addPass} className="self-end rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600">Add Gate Pass</button>
        </fieldset>
        <p className={`mt-2 text-[11px] ${muted}`}>Entry date &amp; time and the logged-in user ({userName || userEmail || 'you'}) are recorded automatically in the last column.</p>
      </section>

      {/* PERIOD + LOOKUP + EXPORT */}
      <section className={`${card} flex flex-wrap items-end gap-3 p-4`}>
        <label className={lbl}>As of<input type="date" className={inp} value={anchor} onChange={e => e.target.value && setAnchor(e.target.value)} /></label>
        <div className="flex flex-wrap gap-1">
          {PERIODS.map(p => <button key={p.id} type="button" onClick={() => setPeriod(p.id)} className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${period === p.id ? 'bg-emerald-500 text-white' : isDark ? 'bg-[#1e293b] text-slate-300' : 'bg-slate-100 text-slate-600'}`}>{p.label}</button>)}
        </div>
        <label className={lbl}>Employee History — Office ID<input className={inp} value={lookup} onChange={e => setLookup(e.target.value)} placeholder="Search Office ID" /></label>
        {lookup && <button type="button" className={btn} onClick={() => setLookup('')}>Clear</button>}
        <div className="relative ml-auto flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={() => setColMenu(o => !o)}>Export Columns <ChevronDown size={13} /></button>
          {colMenu && (
            <div className={`absolute right-0 top-full z-20 mt-1 w-64 rounded-xl border p-2 shadow-xl ${isDark ? 'border-slate-600 bg-[#131c2e]' : 'border-slate-200 bg-white'}`}>
              <div className="mb-1 flex justify-between text-[11px]"><button type="button" onClick={() => setCols(ALL_COLS)} className="text-emerald-400">All</button><button type="button" onClick={() => setCols([])} className="text-rose-400">None</button></div>
              {COLS.map(c => <label key={c.id} className="flex items-center gap-2 px-1 py-0.5 text-xs"><input type="checkbox" checked={cols.includes(c.id)} onChange={() => setCols(cols.includes(c.id) ? cols.filter(x => x !== c.id) : ALL_COLS.filter(x => x === c.id || cols.includes(x)))} />{c.label}</label>)}
            </div>
          )}
          <button type="button" className={btn} onClick={() => exportFile('xlsx')}><FileSpreadsheet size={13} /> Export Excel</button>
          <button type="button" className={btn} onClick={() => exportFile('csv')}><FileSpreadsheet size={13} /> CSV</button>
          <button type="button" className={btn} onClick={printReport}><Printer size={13} /> Print / PDF</button>
        </div>
      </section>

      {/* EMPLOYEE HISTORY */}
      {lookupKey && (
        <section className={`${card} space-y-3 p-4`}>
          {profile ? (
            <div>
              <h3 className="text-sm font-bold">{profile.name} <span className={`font-normal ${muted}`}>• ID {profile.empId}</span></h3>
              <p className={`text-[11px] ${muted}`}>{[profile.designation, profile.department].filter(Boolean).join(' • ') || '—'}</p>
            </div>
          ) : <p className={`text-xs ${muted}`}>No employee or gate pass found for ID “{lookup.trim()}”.</p>}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
            {PERIODS.map(p => {
              const [a, b] = periodRange(p.id, anchor);
              const l = empRecords.filter(r => r.date >= a && r.date <= b);
              return (
                <button key={p.id} type="button" onClick={() => setPeriod(p.id)} className={`rounded-xl border p-3 text-left ${period === p.id ? 'border-emerald-500' : isDark ? 'border-slate-700' : 'border-slate-200'}`}>
                  <div className={`text-[10px] font-bold uppercase ${muted}`}>{p.id === 'day' ? 'Daily' : p.id === 'week' ? 'Weekly' : p.id === 'month' ? 'Monthly' : p.label}</div>
                  <div className="text-lg font-extrabold">{l.length} <span className="text-[11px] font-medium">passes</span></div>
                  <div className="text-xs text-emerald-400">{fmtDur(sumMin(l))}</div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* LEADERBOARD */}
      <section className={`${card} p-4`}>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold">Top Gate Pass Takers <span className={`text-[11px] font-normal ${muted}`}>• {rangeLabel}</span></h3>
          <select className={inp} value={topN} onChange={e => setTopN(Number(e.target.value))} aria-label="Leaderboard size">{[10, 20, 30].map(n => <option key={n} value={n}>Top {n}</option>)}</select>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead><tr>{['#', 'Office ID', 'Name', 'Designation', 'Passes', 'Total Time'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody className={isDark ? 'divide-y divide-slate-700/50' : 'divide-y divide-slate-200'}>
              {leaders.length === 0 && <tr><td colSpan={6} className={`${td} py-6 text-center ${muted}`}>No gate passes in this period.</td></tr>}
              {leaders.map((l, i) => (
                <tr key={l.empId} onClick={() => setLookup(l.empId)} className="cursor-pointer hover:bg-emerald-500/10">
                  <td className={td}>{i + 1}</td><td className={`${td} font-semibold`}>{l.empId}</td><td className={td}>{l.name}</td><td className={td}>{l.designation}</td>
                  <td className={td}>{l.count}</td><td className={`${td} font-bold`}>{fmtDur(l.minutes)} <span className={muted}>({l.minutes} min)</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* REGISTER */}
      <section className={`${card} p-4`}>
        <h3 className="mb-2 text-sm font-bold">{lookupKey ? `Gate Pass Log — ID ${lookup.trim()}` : 'Gate Pass Register'} <span className={`text-[11px] font-normal ${muted}`}>• {rangeLabel} • {shown.length} pass(es) • {fmtDur(sumMin(shown))}</span></h3>
        {logTable(shown, true)}
      </section>
    </div>
  );
};

export default GatePassManager;
