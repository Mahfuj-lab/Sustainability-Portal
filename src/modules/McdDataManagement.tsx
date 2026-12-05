import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Package, Shirt, Lock, Pencil, Save, X, Printer, FileSpreadsheet, Plus, Trash2, AlertCircle, Check,
  Cloud, CloudOff, LayoutGrid, Layers, Leaf, Recycle, ShieldCheck, Scale, TrendingUp, Activity, Clock,
} from 'lucide-react';
import { getUnitSignatoryProfiles, resolveUnitSignatoryProfile } from './SettingsPanel';

// ============================================================
// MCD DATA MANAGEMENT — Accessories/Trims + Fabrics Input & Certification
// Firestore: inventory_data/{unit}_{year}_mcd  ({ unit, year, moduleId, data })
// localStorage draft: mcd_inventory_{unit}_{year}_mcd
// ============================================================

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const YEARS = [2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
const DEFAULT_MATERIAL_TYPES = [
  'Plant-based textile', 'Synthetic textile', 'Synthetic polymer', 'Plastic', 'Metal',
  'Paper-based', 'Natural rubber', 'Wood / Cellulosic', 'Other',
];
const ADD_CUSTOM = '__add_custom_type__';
const AUTO_SAVE_MS = 3000;
const TOLERANCE = 0.01;

const TYPE_COLORS = ['#10b981', '#38bdf8', '#a78bfa', '#f59e0b', '#94a3b8', '#f472b6', '#84cc16', '#fb923c', '#64748b', '#22d3ee', '#e879f9', '#facc15'];

interface AccessoryItem {
  id: string;
  name: string;
  materialType: string;
  pcs: number;
  kg: number;
  manufacturer: string;
  country: string;
  remarks: string;
}

type CertKey = 'bci' | 'gots' | 'ocs' | 'grs' | 'rcs' | 'regenagri' | 'masterOfFlax' | 'fairtrade' | 'otherCertified' | 'conventional';

interface FabricRow extends Record<CertKey, number> {
  month: string;
  renewable: number;
  nonRenewable: number;
  remarks: string;
}

interface McdData {
  version: number;
  accessories: { months: Partial<Record<string, AccessoryItem[]>>; customTypes: string[] };
  fabrics: { rows: FabricRow[] };
  updatedAt: string;
}

const CERT_FIELDS: { key: CertKey; label: string; color: string }[] = [
  { key: 'bci', label: 'BCI', color: '#22c55e' },
  { key: 'gots', label: 'GOTS', color: '#10b981' },
  { key: 'ocs', label: 'OCS', color: '#14b8a6' },
  { key: 'grs', label: 'GRS', color: '#06b6d4' },
  { key: 'rcs', label: 'RCS', color: '#38bdf8' },
  { key: 'regenagri', label: 'Regenagri', color: '#84cc16' },
  { key: 'masterOfFlax', label: 'Master of Flax', color: '#a78bfa' },
  { key: 'fairtrade', label: 'FairTrade', color: '#f59e0b' },
  { key: 'otherCertified', label: 'Other Certified', color: '#f472b6' },
  { key: 'conventional', label: 'Conventional', color: '#64748b' },
];

interface McdDataManagementProps {
  activeSubModule?: string;
  selectedUnit: string;
  unitFullName?: string;
  selectedYear: string;
  userRole?: string;
  canEdit?: boolean;
  pageEditing?: boolean;
  restGet?: (path: string) => Promise<any>;
  restSet?: (collectionId: string, docId: string, data: any) => Promise<any>;
  logoSrc?: string;
  sectionPermissions?: Partial<Record<'accessories' | 'fabrics', boolean>>;
}

// ---------- helpers ----------
const num = (v: unknown): number => {
  const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(x) ? x : 0;
};
const fmt = (v: number, d = 2) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtQ = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en-US') : fmt(v, 2));
const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const emptyFabricRow = (month: string): FabricRow => ({
  month, renewable: 0, nonRenewable: 0, remarks: '',
  bci: 0, gots: 0, ocs: 0, grs: 0, rcs: 0, regenagri: 0, masterOfFlax: 0, fairtrade: 0, otherCertified: 0, conventional: 0,
});

const emptyData = (): McdData => ({
  version: 1,
  accessories: { months: {}, customTypes: [] },
  fabrics: { rows: MONTHS.map(m => emptyFabricRow(m)) },
  updatedAt: '',
});

const normalizeItem = (raw: any): AccessoryItem => ({
  id: typeof raw?.id === 'string' && raw.id ? raw.id : uid(),
  name: String(raw?.name ?? ''),
  materialType: String(raw?.materialType ?? ''),
  pcs: num(raw?.pcs),
  kg: num(raw?.kg),
  manufacturer: String(raw?.manufacturer ?? ''),
  country: String(raw?.country ?? ''),
  remarks: String(raw?.remarks ?? ''),
});

const normalizeData = (raw: any): McdData => {
  const base = emptyData();
  if (!raw || typeof raw !== 'object') return base;
  const rawMonths = raw.accessories?.months && typeof raw.accessories.months === 'object' ? raw.accessories.months : {};
  MONTHS.forEach(m => {
    if (Array.isArray(rawMonths[m])) base.accessories.months[m] = rawMonths[m].map(normalizeItem);
  });
  base.accessories.customTypes = Array.isArray(raw.accessories?.customTypes)
    ? raw.accessories.customTypes.filter((t: unknown) => typeof t === 'string' && t.trim()).map((t: string) => t.trim())
    : [];
  const rawRows: any[] = Array.isArray(raw.fabrics?.rows) ? raw.fabrics.rows : [];
  base.fabrics.rows = MONTHS.map((m, i) => {
    const r = rawRows.find(x => x?.month === m) || rawRows[i] || {};
    const row = emptyFabricRow(m);
    row.renewable = num(r.renewable);
    row.nonRenewable = num(r.nonRenewable);
    row.remarks = String(r.remarks ?? '');
    CERT_FIELDS.forEach(f => { row[f.key] = num(r[f.key]); });
    return row;
  });
  base.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : '';
  return base;
};

// Items for a month: stored rows, or a carry-forward template from the latest earlier month that has rows.
const monthItemsOf = (d: McdData, mi: number): { items: AccessoryItem[]; carriedFrom: number | null } => {
  const stored = d.accessories.months[MONTHS[mi]];
  if (Array.isArray(stored)) return { items: stored, carriedFrom: null };
  for (let p = mi - 1; p >= 0; p--) {
    const prev = d.accessories.months[MONTHS[p]];
    if (Array.isArray(prev) && prev.length) {
      return {
        items: prev.map(it => ({ ...it, pcs: 0, kg: 0, remarks: '' })),
        carriedFrom: p,
      };
    }
  }
  return { items: [], carriedFrom: null };
};

const fabricTotal = (r: FabricRow) => CERT_FIELDS.reduce((s, f) => s + num(r[f.key]), 0);
const fabricVariance = (r: FabricRow) => num(r.renewable) + num(r.nonRenewable) - fabricTotal(r);
const fabricHasData = (r: FabricRow) => fabricTotal(r) > 0 || num(r.renewable) > 0 || num(r.nonRenewable) > 0;
const fabricMismatch = (r: FabricRow) => fabricHasData(r) && Math.abs(fabricVariance(r)) > TOLERANCE;

// ---------- small inputs ----------
const inputCls = 'w-full rounded-lg border border-white/10 bg-slate-900/80 px-2 py-1.5 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-emerald-400/70 focus:ring-1 focus:ring-emerald-400/40';

const NumInput: React.FC<{ value: number; onChange: (v: number) => void; disabled?: boolean; className?: string; label: string }> = ({ value, onChange, disabled, className = '', label }) => {
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => {
    if (num(text) !== value) setText(value ? String(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  if (disabled) {
    return <span className={`block text-right tabular-nums ${value ? 'text-slate-100' : 'text-slate-500'} ${className}`}>{value ? fmtQ(value) : '—'}</span>;
  }
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={e => {
        const t = e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
        setText(t);
        onChange(num(t));
      }}
      className={`${inputCls} text-right tabular-nums ${className}`}
    />
  );
};

const AutoText: React.FC<{ value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string; label: string }> = ({ value, onChange, disabled, placeholder, label }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, disabled]);
  if (disabled) return <span className={`block whitespace-pre-wrap break-words ${value ? 'text-slate-100' : 'text-slate-500'}`}>{value || '—'}</span>;
  return (
    <textarea
      ref={ref}
      aria-label={label}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={e => onChange(e.target.value)}
      className={`${inputCls} resize-none overflow-hidden leading-snug`}
    />
  );
};

// ---------- glass primitives & charts (dependency-free SVG) ----------
const Glass: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`rounded-2xl border border-white/10 bg-slate-900/70 shadow-xl shadow-black/30 backdrop-blur-xl ${className}`}>{children}</div>
);

const KpiTile: React.FC<{ label: string; value: string; unit?: string; sub?: string; icon: any; color: string }> = ({ label, value, unit, sub, icon: Icon, color }) => (
  <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 p-4 shadow-lg shadow-black/20 backdrop-blur-xl">
    <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full blur-2xl opacity-40" style={{ background: color }} />
    <div className="relative flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}99)`, boxShadow: `0 8px 18px -8px ${color}` }}>
        <Icon size={15} />
      </span>
      <p className="text-[11px] font-bold leading-tight text-slate-300">{label}</p>
    </div>
    <p className="relative mt-3 truncate text-2xl font-extrabold tabular-nums text-white" title={`${value} ${unit || ''}`}>{value}<span className="ml-1 text-xs font-semibold text-slate-400">{unit}</span></p>
    {sub && <p className="relative mt-0.5 text-[10px] font-medium text-slate-400">{sub}</p>}
  </div>
);

interface Slice { label: string; value: number; color: string; }

const Donut: React.FC<{ slices: Slice[]; unit: string; centerTitle: string }> = ({ slices, unit, centerTitle }) => {
  const [hi, setHi] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = 66, sw = 22, C = 2 * Math.PI * r;
  let acc = 0;
  if (total <= 0) return <div className="flex h-44 items-center justify-center text-xs text-slate-400">No data for this selection yet.</div>;
  const act = hi !== null ? slices[hi] : null;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0">
        <circle cx={90} cy={90} r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth={sw} />
        {slices.map((s, i) => {
          const frac = Math.max(0, s.value) / total;
          const off = acc * C;
          acc += frac;
          if (frac <= 0) return null;
          return (
            <circle key={s.label} cx={90} cy={90} r={r} fill="none" stroke={s.color} strokeWidth={hi === i ? sw + 6 : sw}
              strokeDasharray={`${Math.max(0, frac * C - (slices.length > 1 ? 2 : 0))} ${C}`} strokeDashoffset={-off}
              transform="rotate(-90 90 90)" className="cursor-pointer transition-all duration-200"
              style={{ opacity: hi === null || hi === i ? 1 : 0.35 }}
              onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} />
          );
        })}
        <text x={90} y={80} textAnchor="middle" fontSize={10} fontWeight={700} fill="#94a3b8">{act ? act.label.slice(0, 18) : centerTitle}</text>
        <text x={90} y={101} textAnchor="middle" fontSize={18} fontWeight={800} fill="#f1f5f9">{act ? `${pct(act.value, total).toFixed(1)}%` : fmtQ(Math.round(total * 100) / 100)}</text>
        <text x={90} y={117} textAnchor="middle" fontSize={9} fontWeight={600} fill="#94a3b8">{act ? `${fmtQ(Math.round(act.value * 100) / 100)} ${unit}` : unit}</text>
      </svg>
      <div className="w-full flex-1 space-y-1.5">
        {slices.filter(s => s.value > 0).map(s => {
          const i = slices.indexOf(s);
          return (
            <div key={s.label} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${hi === i ? 'border-emerald-400/50 bg-white/10' : 'border-white/10 bg-white/5'}`}>
              <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-200">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}` }} />
                <span className="truncate">{s.label}</span>
              </span>
              <span className="shrink-0 tabular-nums text-slate-300">{fmtQ(Math.round(s.value * 100) / 100)} {unit} • <b className="text-white">{pct(s.value, total).toFixed(1)}%</b></span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const HBars: React.FC<{ items: Slice[]; unit: string }> = ({ items, unit }) => {
  const total = items.reduce((s, x) => s + Math.max(0, x.value), 0);
  const max = Math.max(0, ...items.map(i => i.value));
  if (total <= 0) return <div className="flex h-32 items-center justify-center text-xs text-slate-400">No data for this selection yet.</div>;
  return (
    <div className="space-y-2">
      {items.map(it => (
        <div key={it.label} className="flex items-center gap-2">
          <span className="w-28 shrink-0 truncate text-[11px] font-semibold text-slate-300" title={it.label}>{it.label}</span>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${max > 0 ? (it.value / max) * 100 : 0}%`, background: `linear-gradient(90deg, ${it.color}, ${it.color}aa)`, boxShadow: `0 0 10px ${it.color}66` }} />
          </div>
          <span className="w-36 shrink-0 text-right text-[10px] tabular-nums text-slate-300">{fmtQ(Math.round(it.value * 100) / 100)} {unit} • <b className="text-white">{pct(it.value, total).toFixed(1)}%</b></span>
        </div>
      ))}
    </div>
  );
};

const MonthBars: React.FC<{ series: { name: string; color: string; values: number[] }[]; unit: string; highlight?: [number, number] }> = ({ series, unit, highlight }) => {
  const [hi, setHi] = useState<number | null>(null);
  const W = 640, H = 230, PL = 52, PR = 10, PT = 12, PB = 28;
  const iw = W - PL - PR, ih = H - PT - PB, band = iw / 12;
  const totals = MONTHS.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.values[i] || 0), 0));
  const rawMax = Math.max(0, ...totals);
  const p = rawMax > 0 ? Math.pow(10, Math.floor(Math.log10(rawMax))) : 1;
  const f = rawMax / p;
  const maxV = rawMax > 0 ? (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p : 1;
  const y = (v: number) => PT + ih - (v / maxV) * ih;
  const axis = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : v.toFixed(v >= 10 ? 0 : 1));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        {series.map(s => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.name}
          </span>
        ))}
        <span className="ml-auto text-[10px] uppercase tracking-wider text-slate-400">{unit}</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" onMouseLeave={() => setHi(null)}>
          {[0, 1, 2, 3, 4].map(k => {
            const v = (maxV * k) / 4;
            return (
              <g key={k}>
                <line x1={PL} x2={W - PR} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.07)" strokeDasharray={k ? '3 4' : undefined} />
                <text x={PL - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">{axis(v)}</text>
              </g>
            );
          })}
          {MONTHS.map((m, i) => {
            const inRange = !highlight || (i >= highlight[0] && i <= highlight[1]);
            let acc = 0;
            const bw = Math.min(30, band * 0.6);
            const bx = PL + i * band + (band - bw) / 2;
            return (
              <g key={m} opacity={inRange ? 1 : 0.3} onMouseEnter={() => setHi(i)}>
                {hi === i && <rect x={PL + i * band + 2} y={PT} width={band - 4} height={ih} rx={6} fill="rgba(255,255,255,.05)" />}
                {series.map((s, si) => {
                  const v = Math.max(0, s.values[i] || 0);
                  const h = (v / maxV) * ih;
                  const yy = y(acc + v);
                  acc += v;
                  return <rect key={s.name} x={bx} y={yy} width={bw} height={h} rx={si === series.length - 1 ? 4 : 0} fill={s.color} />;
                })}
                <text x={PL + i * band + band / 2} y={H - 9} textAnchor="middle" fontSize={10} fontWeight={hi === i ? 800 : 500} fill={hi === i ? '#f1f5f9' : '#94a3b8'}>{m}</text>
                <rect x={PL + i * band} y={PT} width={band} height={ih + PB} fill="transparent" />
              </g>
            );
          })}
          {rawMax <= 0 && <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={12} fill="#94a3b8">No monthly data saved yet</text>}
        </svg>
        {hi !== null && rawMax > 0 && (
          <div className="pointer-events-none absolute top-1 z-10 rounded-lg border border-white/10 bg-slate-950/95 px-2.5 py-1.5 text-[11px] text-white shadow-xl"
            style={{ left: `${Math.min(82, Math.max(16, ((PL + hi * band + band / 2) / W) * 100))}%`, transform: 'translateX(-50%)' }}>
            <p className="mb-0.5 font-bold">{MONTHS[hi]}</p>
            {series.map(s => (
              <p key={s.name} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}: <b>{fmtQ(Math.round((s.values[hi] || 0) * 100) / 100)}</b> {unit}
              </p>
            ))}
            {series.length > 1 && <p className="mt-0.5 border-t border-white/10 pt-0.5">Total: <b>{fmtQ(Math.round(totals[hi] * 100) / 100)}</b> {unit}</p>}
          </div>
        )}
      </div>
    </div>
  );
};

const Segmented: React.FC<{ items: { id: string; label: string }[]; value: string; onChange: (id: string) => void }> = ({ items, value, onChange }) => (
  <div className="inline-flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
    {items.map(it => (
      <button key={it.id} type="button" onClick={() => onChange(it.id)}
        className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all ${value === it.id ? 'bg-emerald-500 text-white shadow-[0_4px_14px_-4px_rgba(16,185,129,.8)]' : 'text-slate-300 hover:bg-white/10'}`}>
        {it.label}
      </button>
    ))}
  </div>
);

const selectCls = 'rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1.5 text-xs font-semibold text-slate-100 outline-none focus:border-emerald-400/70 disabled:opacity-60';

// ============================================================
// MAIN COMPONENT
// ============================================================
const McdDataManagement: React.FC<McdDataManagementProps> = ({
  activeSubModule, selectedUnit, unitFullName, selectedYear, userRole, canEdit, pageEditing, restGet, restSet, logoSrc, sectionPermissions,
}) => {
  // Portal mode (App.tsx): the page-level Edit / Save Data / Cancel bar unlocks the page and
  // passes an editor/admin role only while unlocked. Standalone mode: pass `canEdit` and the
  // component shows its own Edit / Save Data / Cancel buttons.
  const portalMode = pageEditing !== undefined || canEdit === undefined;
  const roleUnlocked = userRole === 'super_admin' || userRole === 'admin' || userRole === 'editor';
  const [tab, setTab] = useState<'accessories' | 'fabrics'>(
    /fabric/i.test(activeSubModule || '') ? 'fabrics' : 'accessories',
  );
  const [selectedPrintProfileId, setSelectedPrintProfileId] = useState('');
  const printProfiles = getUnitSignatoryProfiles(selectedUnit);
  useEffect(() => { setSelectedPrintProfileId(''); }, [selectedUnit]);
  useEffect(() => {
    if (activeSubModule) setTab(/fabric/i.test(activeSubModule) ? 'fabrics' : 'accessories');
  }, [activeSubModule]);
  const [year, setYear] = useState<string>(selectedYear);
  useEffect(() => { setYear(selectedYear); }, [selectedYear]);
  // Editing is only possible for the portal's active year (the portal checks year locks for that year).
  const viewingOtherYear = year !== selectedYear;

  const docId = `${selectedUnit}_${year}_mcd`;
  const lsKey = `mcd_inventory_${docId}`;

  const [data, setData] = useState<McdData>(emptyData);
  const dataRef = useRef<McdData>(data);
  const [loading, setLoading] = useState(true);
  const [localEditing, setLocalEditing] = useState(false);
  const editAllowed = !viewingOtherYear
    && (portalMode ? roleUnlocked : !!canEdit)
    && sectionPermissions?.[tab] !== false;
  const editing = !loading && editAllowed && (portalMode ? pageEditing === true && roleUnlocked : localEditing);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'warn' | 'error' | 'info'; text: string } | null>(null);
  const snapshotRef = useRef<McdData | null>(null);
  const editingRef = useRef(editing);
  const dirtyRef = useRef(dirty);
  editingRef.current = editing;
  dirtyRef.current = dirty;
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());

  const brandLogo = useMemo(() => {
    try { return logoSrc || localStorage.getItem('corporate_brand_logo') || '/epyllion-logo.png'; } catch { return logoSrc || '/epyllion-logo.png'; }
  }, [logoSrc]);

  // ---------- load ----------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLocalEditing(false);
      setStatus(null);
      let remote: McdData | null = null;
      let remoteFailed = false;
      if (restGet) {
        try {
          const doc = await restGet(`inventory_data/${docId}`);
          if (doc?.data) remote = normalizeData(doc.data);
        } catch (error) {
          console.error('Could not load MCD data from Firestore.', error);
          remoteFailed = true;
        }
      }
      let local: McdData | null = null;
      let localPending = false;
      try {
        const raw = JSON.parse(localStorage.getItem(lsKey) || 'null');
        if (raw && typeof raw === 'object') {
          local = normalizeData(raw);
          localPending = raw.pendingSync === true;
        }
      } catch (error) {
        console.error('Could not read the local MCD draft.', error);
      }
      let chosen = remote || local || emptyData();
      let pending = false;
      if (local && localPending && (!remote || Date.parse(local.updatedAt || '') > Date.parse(remote.updatedAt || ''))) {
        chosen = local;
        pending = true;
      }
      if (cancelled) return;
      dataRef.current = chosen;
      setData(chosen);
      setDirty(pending);
      if (pending) setStatus({ tone: 'warn', text: 'Unsynced changes restored from this device. Unlock with Edit, then Save Data to sync them to the cloud.' });
      else if (remoteFailed) setStatus({ tone: 'warn', text: 'Cloud data could not be loaded. Showing the copy saved on this device.' });
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [docId, lsKey, restGet]);

  // ---------- local draft persistence ----------
  useEffect(() => {
    if (!dirty || loading) return;
    try { localStorage.setItem(lsKey, JSON.stringify({ ...data, pendingSync: true })); } catch (error) { console.error('Could not save the MCD draft locally.', error); }
  }, [data, dirty, loading, lsKey]);

  const mutate = useCallback((fn: (d: McdData) => McdData) => {
    if (!editingRef.current) return;
    const next = { ...fn(dataRef.current), updatedAt: new Date().toISOString() };
    dataRef.current = next;
    setData(next);
    setDirty(true);
  }, []);

  // ---------- cloud save (serialized so an older write can never land after a newer one) ----------
  const writeCloud = useCallback((payload: McdData): Promise<void> => {
    const run = saveChainRef.current.catch(() => undefined).then(() => restSet!('inventory_data', docId, {
      unit: selectedUnit,
      year: String(year),
      moduleId: 'mcd',
      subModule: 'esg_mcd_data',
      data: payload,
      updatedAt: new Date().toISOString(),
    }));
    saveChainRef.current = run;
    return run.then(() => undefined);
  }, [restSet, docId, selectedUnit, year]);

  const saveCloud = useCallback(async (): Promise<boolean> => {
    const current = dataRef.current;
    const payload: McdData = { ...current, updatedAt: current.updatedAt || new Date().toISOString() };
    if (!restSet) {
      try { localStorage.setItem(lsKey, JSON.stringify({ ...payload, pendingSync: false })); } catch {}
      if (dataRef.current === current) setDirty(false);
      setStatus({ tone: 'warn', text: 'Saved on this device only — cloud saving is not connected for this page.' });
      return true;
    }
    setSaving(true);
    try {
      await writeCloud(payload);
      if (dataRef.current === current) {
        setDirty(false);
        try { localStorage.setItem(lsKey, JSON.stringify({ ...payload, pendingSync: false })); } catch {}
      }
      setStatus({ tone: 'ok', text: `Saved to cloud • ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` });
      window.dispatchEvent(new CustomEvent('inventory-data-changed'));
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus({ tone: 'error', text: `Cloud save failed: ${message}. Your draft is kept on this device.` });
      return false;
    } finally {
      setSaving(false);
    }
  }, [restSet, lsKey, writeCloud]);

  // ---------- auto-save while editing ----------
  useEffect(() => {
    if (!editing || !dirty) return;
    const timer = window.setTimeout(() => { void saveCloud(); }, AUTO_SAVE_MS);
    return () => window.clearTimeout(timer);
  }, [data, editing, dirty, saveCloud]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // ---------- edit lifecycle ----------
  // Snapshot the data each time editing starts, so Cancel can undo edits (including auto-saved ones).
  useEffect(() => {
    if (editing) {
      snapshotRef.current = clone(dataRef.current);
      setStatus(s => (s?.tone === 'error' || s?.tone === 'warn' ? s : null));
    } else {
      snapshotRef.current = null;
      setAddingTypeFor(null);
    }
  }, [editing]);

  const restoreSnapshot = useCallback(() => {
    const snap = snapshotRef.current;
    snapshotRef.current = null;
    dirtyRef.current = false;
    editingRef.current = false;
    setDirty(false);
    setLocalEditing(false);
    if (!snap) return;
    const reverted: McdData = { ...snap, updatedAt: new Date().toISOString() };
    dataRef.current = reverted;
    setData(reverted);
    // Mark the revert as pending first: if the page reloads before the cloud write finishes,
    // the reload still shows the reverted data instead of the auto-saved edits.
    try { localStorage.setItem(lsKey, JSON.stringify({ ...reverted, pendingSync: true })); } catch {}
    setStatus({ tone: 'info', text: 'Changes discarded.' });
    if (restSet) {
      writeCloud(reverted)
        .then(() => {
          try { localStorage.setItem(lsKey, JSON.stringify({ ...reverted, pendingSync: false })); } catch {}
          window.dispatchEvent(new CustomEvent('inventory-data-changed'));
        })
        .catch(error => console.error('Could not revert auto-saved MCD changes in the cloud.', error));
    }
  }, [lsKey, restSet, writeCloud]);

  const saveAndLock = useCallback(async () => {
    const ok = await saveCloud();
    if (ok) setLocalEditing(false);
    return ok;
  }, [saveCloud]);

  // Hook into the page-level Save Data / Cancel bar in App.tsx.
  useEffect(() => {
    const onSave = (e: Event) => {
      const detail = (e as CustomEvent<{ promises: Promise<boolean>[] }>).detail;
      if (detail?.promises && editingRef.current) detail.promises.push(saveAndLock());
    };
    const onCancel = (e: Event) => {
      const detail = (e as CustomEvent<{ restore: Array<() => void> }>).detail;
      if (detail?.restore && editingRef.current) detail.restore.push(restoreSnapshot);
    };
    window.addEventListener('portal-save-request', onSave);
    window.addEventListener('portal-page-cancel', onCancel);
    return () => {
      window.removeEventListener('portal-save-request', onSave);
      window.removeEventListener('portal-page-cancel', onCancel);
    };
  }, [saveAndLock, restoreSnapshot]);

  // ============================================================
  // ACCESSORIES STATE & DERIVED DATA
  // ============================================================
  const now = new Date();
  const [activeMonth, setActiveMonth] = useState<number>(() => (Number(selectedYear) === now.getFullYear() ? now.getMonth() : 0));
  const [accView, setAccView] = useState<'entry' | 'matrix'>('entry');
  const [fromMonth, setFromMonth] = useState(0);
  const [toMonth, setToMonth] = useState(11);
  const [matrixBasis, setMatrixBasis] = useState<'pcs' | 'kg' | 'both'>('both');
  const [breakdownBasis, setBreakdownBasis] = useState<'pcs' | 'kg'>('kg');
  const [addingTypeFor, setAddingTypeFor] = useState<string | null>(null);
  const [newTypeText, setNewTypeText] = useState('');

  const materialTypes = useMemo(() => {
    const list = [...DEFAULT_MATERIAL_TYPES];
    data.accessories.customTypes.forEach(t => { if (!list.some(x => x.toLowerCase() === t.toLowerCase())) list.push(t); });
    return list;
  }, [data.accessories.customTypes]);
  const typeColor = useCallback((t: string) => {
    const i = materialTypes.indexOf(t);
    return TYPE_COLORS[(i >= 0 ? i : materialTypes.length) % TYPE_COLORS.length];
  }, [materialTypes]);

  const { items: monthItems, carriedFrom } = useMemo(() => monthItemsOf(data, activeMonth), [data, activeMonth]);

  const updateMonthItems = (mi: number, fn: (items: AccessoryItem[]) => AccessoryItem[]) => {
    mutate(d => ({
      ...d,
      accessories: { ...d.accessories, months: { ...d.accessories.months, [MONTHS[mi]]: fn(monthItemsOf(d, mi).items.map(it => ({ ...it }))) } },
    }));
  };
  const setItemField = (id: string, key: keyof AccessoryItem, value: string | number) =>
    updateMonthItems(activeMonth, items => items.map(it => (it.id === id ? { ...it, [key]: value } : it)));
  const addItem = () => updateMonthItems(activeMonth, items => [...items, {
    id: uid(), name: '', materialType: DEFAULT_MATERIAL_TYPES[0], pcs: 0, kg: 0, manufacturer: '', country: '', remarks: '',
  }]);
  const removeItem = (id: string) => updateMonthItems(activeMonth, items => items.filter(it => it.id !== id));

  const confirmCustomType = (itemId: string) => {
    const t = newTypeText.trim().replace(/\s+/g, ' ');
    if (!t) return;
    const existing = materialTypes.find(x => x.toLowerCase() === t.toLowerCase());
    const finalType = existing || t;
    mutate(d => {
      const months = { ...d.accessories.months };
      const items = monthItemsOf(d, activeMonth).items.map(it => (it.id === itemId ? { ...it, materialType: finalType } : it));
      months[MONTHS[activeMonth]] = items;
      return {
        ...d,
        accessories: {
          months,
          customTypes: existing ? d.accessories.customTypes : [...d.accessories.customTypes, finalType],
        },
      };
    });
    setAddingTypeFor(null);
    setNewTypeText('');
  };

  const monthTotals = useMemo(() => MONTHS.map(m => {
    const items = data.accessories.months[m];
    return Array.isArray(items)
      ? items.reduce((s, it) => ({ pcs: s.pcs + num(it.pcs), kg: s.kg + num(it.kg) }), { pcs: 0, kg: 0 })
      : { pcs: 0, kg: 0 };
  }), [data]);

  const lo = Math.min(fromMonth, toMonth);
  const hiM = Math.max(fromMonth, toMonth);
  const fullYearRange = lo === 0 && hiM === 11;
  const periodLabel = lo === hiM ? `${MONTHS[lo]} ${year}` : `${MONTHS[lo]}–${MONTHS[hiM]} ${year}`;

  const periodTotals = useMemo(() => monthTotals.slice(lo, hiM + 1).reduce((s, t) => ({ pcs: s.pcs + t.pcs, kg: s.kg + t.kg }), { pcs: 0, kg: 0 }), [monthTotals, lo, hiM]);
  const activeMonthTotals = useMemo(() => monthItems.reduce((s, it) => ({ pcs: s.pcs + num(it.pcs), kg: s.kg + num(it.kg) }), { pcs: 0, kg: 0 }), [monthItems]);

  const periodByType = useMemo(() => {
    const map = new Map<string, { pcs: number; kg: number }>();
    for (let mi = lo; mi <= hiM; mi++) {
      const items = data.accessories.months[MONTHS[mi]];
      if (!Array.isArray(items)) continue;
      items.forEach(it => {
        const key = it.materialType || 'Unspecified';
        const cur = map.get(key) || { pcs: 0, kg: 0 };
        cur.pcs += num(it.pcs);
        cur.kg += num(it.kg);
        map.set(key, cur);
      });
    }
    return [...map.entries()].map(([type, v]) => ({ type, ...v })).sort((a, b) => b[breakdownBasis] - a[breakdownBasis]);
  }, [data, lo, hiM, breakdownBasis]);

  const matrix = useMemo(() => {
    const order: string[] = [];
    const info = new Map<string, AccessoryItem>();
    const vals = new Map<string, { pcs: number[]; kg: number[] }>();
    MONTHS.forEach((m, mi) => {
      const items = data.accessories.months[m];
      if (!Array.isArray(items)) return;
      items.forEach(it => {
        if (!vals.has(it.id)) {
          order.push(it.id);
          vals.set(it.id, { pcs: Array(12).fill(0), kg: Array(12).fill(0) });
        }
        info.set(it.id, it);
        const v = vals.get(it.id)!;
        v.pcs[mi] += num(it.pcs);
        v.kg[mi] += num(it.kg);
      });
    });
    return order.map(id => {
      const v = vals.get(id)!;
      const sum = (a: number[], from = 0, to = 11) => a.slice(from, to + 1).reduce((s, x) => s + x, 0);
      return {
        item: info.get(id)!,
        pcs: v.pcs, kg: v.kg,
        annualPcs: sum(v.pcs), annualKg: sum(v.kg),
        periodPcs: sum(v.pcs, lo, hiM), periodKg: sum(v.kg, lo, hiM),
      };
    });
  }, [data, lo, hiM]);

  const annualTotals = useMemo(() => monthTotals.reduce((s, t) => ({ pcs: s.pcs + t.pcs, kg: s.kg + t.kg }), { pcs: 0, kg: 0 }), [monthTotals]);

  // ============================================================
  // FABRICS DERIVED DATA
  // ============================================================
  const fabricRows = data.fabrics.rows;
  const setFabricField = (mi: number, key: keyof FabricRow, value: number | string) => {
    mutate(d => ({
      ...d,
      fabrics: { rows: d.fabrics.rows.map((r, i) => (i === mi ? { ...r, [key]: value } : r)) },
    }));
  };
  const fabricAnnual = useMemo(() => {
    const t = emptyFabricRow('Annual Total');
    fabricRows.forEach(r => {
      t.renewable += num(r.renewable);
      t.nonRenewable += num(r.nonRenewable);
      CERT_FIELDS.forEach(f => { t[f.key] += num(r[f.key]); });
    });
    return t;
  }, [fabricRows]);
  const fabricAnnualTotal = fabricTotal(fabricAnnual);
  const certifiedKg = fabricAnnualTotal - fabricAnnual.conventional;
  const renewSum = fabricAnnual.renewable + fabricAnnual.nonRenewable;
  const mismatchCount = fabricRows.filter(fabricMismatch).length;
  const reportedMonths = fabricRows.filter(fabricHasData).length;

  // ============================================================
  // PRINT / PDF & EXCEL EXPORT
  // ============================================================
  const absoluteLogo = useMemo(() => {
    if (/^data:/i.test(brandLogo)) return brandLogo;
    try { return new URL(brandLogo, window.location.origin).href; } catch { return brandLogo; }
  }, [brandLogo]);

  const buildReportHtml = (forExcel: boolean): string => {
    const unitName = unitFullName || selectedUnit;
    const title = tab === 'accessories' ? 'MCD Data — Accessories, Trims & Other Materials' : 'MCD Data — Fabrics Input & Certification Breakdown';
    const th = (t: string, extra = '') => `<th ${extra}>${esc(t)}</th>`;
    const td = (t: unknown, cls = '') => `<td${cls ? ` class="${cls}"` : ''}>${esc(t)}</td>`;
    const n2 = (v: number) => fmt(v, 2);
    let body = '';

    if (tab === 'accessories') {
      body += `<h3>A. Purchases — ${esc(MONTHS[activeMonth])} ${esc(year)}</h3><table><thead><tr>`
        + ['SL No.', 'Name', 'Material Type', 'Purchase Qty (Pcs)', 'Purchase Qty (Kg)', 'Manufacturer Name', 'Manufacturer Country', 'Remarks'].map(h => th(h)).join('')
        + '</tr></thead><tbody>';
      body += monthItems.length
        ? monthItems.map((it, i) => `<tr>${td(i + 1, 'c')}${td(it.name)}${td(it.materialType)}${td(n2(num(it.pcs)), 'n')}${td(n2(num(it.kg)), 'n')}${td(it.manufacturer)}${td(it.country)}${td(it.remarks)}</tr>`).join('')
        : `<tr><td colspan="8" class="c">No items recorded for this month.</td></tr>`;
      body += `<tr class="tot"><td colspan="3">Month Total</td>${td(n2(activeMonthTotals.pcs), 'n')}${td(n2(activeMonthTotals.kg), 'n')}<td colspan="3"></td></tr></tbody></table>`;

      body += `<h3>B. Monthwise Totals — ${esc(year)} (Period: ${esc(periodLabel)})</h3><table><thead><tr>`
        + ['SL No.', 'Name', 'Material Type', 'Manufacturer Name', 'Country'].map(h => th(h, 'rowspan="2"')).join('')
        + MONTHS.map(m => th(m, 'colspan="2"')).join('')
        + (fullYearRange ? '' : th('Period Total', 'colspan="2"'))
        + th('Annual Total', 'colspan="2"') + '</tr><tr>'
        + Array(12 + (fullYearRange ? 1 : 2)).fill(0).map(() => `${th('Pcs')}${th('Kg')}`).join('') + '</tr></thead><tbody>';
      body += matrix.length ? matrix.map((r, i) => `<tr>${td(i + 1, 'c')}${td(r.item.name)}${td(r.item.materialType)}${td(r.item.manufacturer)}${td(r.item.country)}`
        + MONTHS.map((_, mi) => `${td(n2(r.pcs[mi]), 'n')}${td(n2(r.kg[mi]), 'n')}`).join('')
        + (fullYearRange ? '' : `${td(n2(r.periodPcs), 'n')}${td(n2(r.periodKg), 'n')}`)
        + `${td(n2(r.annualPcs), 'n')}${td(n2(r.annualKg), 'n')}</tr>`).join('')
        : `<tr><td colspan="${5 + 2 * (12 + (fullYearRange ? 1 : 2))}" class="c">No saved items.</td></tr>`;
      body += `<tr class="tot"><td colspan="5">Grand Total</td>${monthTotals.map(t => `${td(n2(t.pcs), 'n')}${td(n2(t.kg), 'n')}`).join('')}`
        + (fullYearRange ? '' : `${td(n2(periodTotals.pcs), 'n')}${td(n2(periodTotals.kg), 'n')}`)
        + `${td(n2(annualTotals.pcs), 'n')}${td(n2(annualTotals.kg), 'n')}</tr></tbody></table>`;

      body += `<h3>C. Material Type Breakdown — ${esc(periodLabel)}</h3><table><thead><tr>${th('Material Type')}${th('Qty (Pcs)')}${th('Qty (Kg)')}${th('Share of Kg (%)')}</tr></thead><tbody>`
        + (periodByType.length ? periodByType.map(r => `<tr>${td(r.type)}${td(n2(r.pcs), 'n')}${td(n2(r.kg), 'n')}${td(pct(r.kg, periodTotals.kg).toFixed(1), 'n')}</tr>`).join('') : '<tr><td colspan="4" class="c">No data.</td></tr>')
        + `<tr class="tot">${td('Total')}${td(n2(periodTotals.pcs), 'n')}${td(n2(periodTotals.kg), 'n')}${td('100.0', 'n')}</tr></tbody></table>`;
    } else {
      body += `<p class="kpi">Total Fabric Input: <b>${n2(fabricAnnualTotal)} Kg</b> &nbsp;|&nbsp; Renewable Share: <b>${pct(fabricAnnual.renewable, renewSum).toFixed(1)}%</b> &nbsp;|&nbsp; Certified / Sustainable Share: <b>${pct(certifiedKg, fabricAnnualTotal).toFixed(1)}%</b> (${n2(certifiedKg)} Kg) &nbsp;|&nbsp; Reconciliation issues: <b>${mismatchCount}</b></p>`;
      body += `<table><thead><tr>${th('Month')}${th('Total Input (Kg)')}${th('Renewable Input (Kg)')}${th('Non-Renewable Input (Kg)')}`
        + CERT_FIELDS.map(f => th(`${f.label} (Kg)`)).join('') + `${th('Reconciliation')}${th('Remarks')}</tr></thead><tbody>`;
      body += fabricRows.map(r => {
        const mism = fabricMismatch(r);
        return `<tr${mism ? ' class="warn"' : ''}>${td(r.month, 'c')}${td(n2(fabricTotal(r)), 'n')}${td(n2(num(r.renewable)), 'n')}${td(n2(num(r.nonRenewable)), 'n')}`
          + CERT_FIELDS.map(f => td(n2(num(r[f.key])), 'n')).join('')
          + td(!fabricHasData(r) ? '—' : mism ? `Variance ${fabricVariance(r) > 0 ? '+' : ''}${n2(fabricVariance(r))} Kg` : 'OK', 'c')
          + `${td(r.remarks)}</tr>`;
      }).join('');
      body += `<tr class="tot">${td('Annual Total')}${td(n2(fabricAnnualTotal), 'n')}${td(n2(fabricAnnual.renewable), 'n')}${td(n2(fabricAnnual.nonRenewable), 'n')}`
        + CERT_FIELDS.map(f => td(n2(fabricAnnual[f.key]), 'n')).join('') + `${td(mismatchCount ? `${mismatchCount} issue(s)` : 'OK', 'c')}${td('')}</tr></tbody></table>`;
    }

    const signatories = resolveUnitSignatoryProfile(selectedUnit, 'MCD / Materials', selectedPrintProfileId);
    const signatureCell = (label: string, person: { name: string; designation: string; signatureUrl: string }) =>
      `<td>${person.signatureUrl ? `<img src="${esc(person.signatureUrl)}" alt="" style="display:block;max-height:42px;max-width:130px;margin:0 auto 4px;object-fit:contain;"/>` : '<div style="height:46px;"></div>'}<div class="line"></div><b>${label}</b><br/>${esc(person.name)}<br/>${esc(person.designation)}<br/>Date:</td>`;
    const signatures = `<table class="sig"><tr>${signatureCell('Prepared By', signatories.preparedBy)}${signatureCell('Checked By', signatories.checkedBy)}${signatureCell('Approved By', signatories.approvedBy)}</tr></table>`;
    const style = `
      body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:18px;font-size:11px}
      .head{display:flex;align-items:center;gap:16px;border-bottom:3px solid #059669;padding-bottom:10px;margin-bottom:12px}
      .head img{height:56px;width:auto;object-fit:contain}
      h1{font-size:16px;margin:0;color:#065f46} h2{font-size:12px;margin:2px 0 0;color:#334155;font-weight:normal}
      h3{font-size:12px;margin:16px 0 6px;color:#065f46}
      table{border-collapse:collapse;width:100%;margin-bottom:6px}
      th,td{border:1px solid #cbd5e1;padding:4px 6px;vertical-align:top}
      th{background:#d1fae5;color:#065f46;font-weight:bold;text-align:center}
      td.n{text-align:right;mso-number-format:"#,##0.00"} td.c{text-align:center}
      tr.tot td{background:#ecfdf5;font-weight:bold} tr.warn td{background:#fef3c7}
      .kpi{background:#f0fdf4;border:1px solid #bbf7d0;padding:6px 8px;border-radius:6px}
      table.sig{margin-top:48px;border:none} table.sig td{border:none;width:33%;padding:0 18px;text-align:left;font-size:11px;line-height:1.7}
      .line{border-top:1px solid #0f172a;margin-bottom:4px;width:80%}
      .foot{margin-top:16px;font-size:9px;color:#64748b}
      @page{size:A4 landscape;margin:10mm}`;
    const header = forExcel
      ? `<table style="border:none"><tr><td style="border:none" colspan="3"><img src="${esc(absoluteLogo)}" height="56" alt="Epyllion"/></td></tr>
         <tr><td style="border:none;font-size:16px;font-weight:bold;color:#065f46" colspan="10">${esc(title)}</td></tr>
         <tr><td style="border:none" colspan="10">${esc(unitName)} (${esc(selectedUnit)}) • Reporting Year ${esc(year)} • Generated ${esc(new Date().toLocaleString())}</td></tr></table>`
      : `<div class="head"><img src="${esc(absoluteLogo)}" alt="Epyllion Group" onerror="this.style.display='none'"/><div><h1>${esc(title)}</h1><h2>${esc(unitName)} (${esc(selectedUnit)}) • Reporting Year ${esc(year)} • Generated ${esc(new Date().toLocaleString())}</h2></div></div>`;
    const xmlns = forExcel ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"' : '';
    const excelMeta = forExcel ? '<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>MCD Data</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->' : '';
    return `<!DOCTYPE html><html${xmlns}><head><meta charset="utf-8"/><title>${esc(title)}</title>${excelMeta}<style>${style}</style></head><body>${header}${body}${signatures}<p class="foot">Epyllion Sustainability &amp; ESG Portal • MCD Data Management</p></body></html>`;
  };

  const handlePrint = () => {
    const html = buildReportHtml(false);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      setStatus({ tone: 'error', text: 'Print preview could not be opened in this browser.' });
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    const run = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => { if (iframe.parentNode) iframe.parentNode.removeChild(iframe); }, 1500);
      }
    };
    const img = doc.querySelector('img');
    if (img && !img.complete) {
      img.addEventListener('load', run, { once: true });
      img.addEventListener('error', run, { once: true });
    } else {
      window.setTimeout(run, 150);
    }
  };

  const handleExcel = () => {
    const html = buildReportHtml(true);
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MCD_${tab === 'accessories' ? 'Accessories' : 'Fabrics'}_${selectedUnit}_${year}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ============================================================
  // RENDER
  // ============================================================
  const statusTone = status?.tone === 'ok' ? 'text-emerald-300' : status?.tone === 'error' ? 'text-rose-300' : status?.tone === 'warn' ? 'text-amber-300' : 'text-slate-300';
  const thCls = 'px-2 py-2 text-left text-[11px] font-bold text-emerald-200 whitespace-nowrap';

  const renderToolbar = () => (
    <Glass className="relative overflow-hidden p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-emerald-500/25 blur-3xl" />
      <div className="pointer-events-none absolute -left-10 -bottom-16 h-40 w-40 rounded-full bg-sky-500/15 blur-3xl" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-lg shadow-emerald-500/40"><Layers size={19} /></span>
            <div>
              <h2 className="text-base font-extrabold text-white">MCD Data Management</h2>
              <p className="text-[11px] font-medium text-slate-400">Material Composition &amp; Certification Data • ESG Data Management</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-emerald-200">{selectedUnit} • {unitFullName || selectedUnit}</span>
            <label className="inline-flex items-center gap-1.5 text-slate-300">Reporting Year
              <select aria-label="Reporting year" value={year} disabled={editing} onChange={e => setYear(e.target.value)} className={selectCls}>
                {!YEARS.includes(Number(year)) && <option value={year}>{year}</option>}
                {YEARS.map(y => <option key={y} value={String(y)}>{y}</option>)}
              </select>
            </label>
            {!portalMode && <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${editing ? 'border-amber-400/40 bg-amber-400/10 text-amber-200' : 'border-white/10 bg-white/5 text-slate-300'}`}>
              {editing ? <><Pencil size={11} /> Editing • auto-save on</> : <><Lock size={11} /> {viewingOtherYear ? `Viewing ${year}` : 'Locked'}</>}
            </span>}
            {dirty && <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-amber-200"><CloudOff size={11} /> Unsynced changes</span>}
            {saving && <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-400/10 px-2.5 py-1 text-sky-200"><Cloud size={11} className="animate-pulse" /> Saving…</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editing && !portalMode ? (
            <>
              <button type="button" onClick={() => void (portalMode ? saveCloud() : saveAndLock())} disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-500/30 hover:bg-emerald-500 disabled:opacity-50">
                <Save size={14} /> {saving ? 'Saving…' : 'Save Data'}
              </button>
              {!portalMode && (
                <button type="button" onClick={restoreSnapshot} disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50">
                  <X size={14} /> Cancel
                </button>
              )}
            </>
          ) : !portalMode && editAllowed ? (
            <button type="button" onClick={() => setLocalEditing(true)} disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-amber-500/30 hover:bg-amber-600 disabled:opacity-50">
              <Pencil size={14} /> Edit
            </button>
          ) : null}
          <button type="button" onClick={handlePrint} disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-white/10 disabled:opacity-50">
            <Printer size={14} /> Print / PDF
          </button>
          <button type="button" onClick={handleExcel} disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50">
            <FileSpreadsheet size={14} /> Excel
          </button>
          {printProfiles.length > 0 && (
            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
              Print signatories
              <select value={selectedPrintProfileId || resolveUnitSignatoryProfile(selectedUnit, 'MCD / Materials').id}
                onChange={e => setSelectedPrintProfileId(e.target.value)} className={selectCls}>
                {printProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>
      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <div className="hidden sm:block">
          <Segmented value={tab} onChange={id => setTab(id as 'accessories' | 'fabrics')} items={[
            { id: 'accessories', label: 'Accessories, Trims & Other Materials' },
            { id: 'fabrics', label: 'Fabrics Input & Certification Breakdown' },
          ]} />
        </div>
        <label className="w-full text-[11px] font-semibold text-slate-300 sm:hidden">Sub-section
          <select aria-label="MCD sub-section" value={tab} onChange={e => setTab(e.target.value as 'accessories' | 'fabrics')} className={`${selectCls} mt-1 w-full`}>
            <option value="accessories">Accessories, Trims &amp; Other Materials</option>
            <option value="fabrics">Fabrics Input &amp; Certification Breakdown</option>
          </select>
        </label>
        {status && <p role="status" className={`text-[11px] font-semibold ${statusTone}`}>{status.text}</p>}
      </div>
    </Glass>
  );

  // ---------- ACCESSORIES ----------
  const renderAccessories = () => {
    const typeSlices: Slice[] = periodByType.map(r => ({ label: r.type, value: r[breakdownBasis], color: typeColor(r.type) }));
    const basisCols = matrixBasis === 'both' ? (['pcs', 'kg'] as const) : ([matrixBasis] as const);
    return (
      <div className="space-y-5">
        {/* Controls */}
        <Glass className="p-4">
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-[11px] font-semibold text-slate-300">Active Month
              <select aria-label="Active reporting month" value={activeMonth} onChange={e => { setActiveMonth(Number(e.target.value)); setAddingTypeFor(null); }} className={`${selectCls} mt-1 block`}>
                {MONTHS.map((m, i) => <option key={m} value={i}>{m} {year}</option>)}
              </select>
            </label>
            <div className="text-[11px] font-semibold text-slate-300">
              <span className="flex items-center gap-1"><Clock size={11} /> Period Range</span>
              <div className="mt-1 flex items-center gap-1.5">
                <select aria-label="From month" value={fromMonth} onChange={e => setFromMonth(Number(e.target.value))} className={selectCls}>
                  {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                </select>
                <span className="text-slate-500">to</span>
                <select aria-label="To month" value={toMonth} onChange={e => setToMonth(Number(e.target.value))} className={selectCls}>
                  {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                </select>
                {!fullYearRange && <button type="button" onClick={() => { setFromMonth(0); setToMonth(11); }} className="text-[10px] text-emerald-300 hover:underline">Full year</button>}
              </div>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setAccView(v => (v === 'entry' ? 'matrix' : 'entry'))}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${accView === 'matrix' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30' : 'border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'}`}>
                <LayoutGrid size={14} /> {accView === 'matrix' ? 'Back to Monthly Entry' : 'Monthwise Total View'}
              </button>
            </div>
          </div>
        </Glass>

        {/* Summary dashboard */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiTile label={`Purchased • ${MONTHS[activeMonth]}`} value={fmtQ(Math.round(activeMonthTotals.pcs * 100) / 100)} unit="Pcs" sub={`${fmtQ(Math.round(activeMonthTotals.kg * 100) / 100)} Kg this month`} icon={Package} color="#10b981" />
          <KpiTile label={`Period Total (Pcs) • ${periodLabel}`} value={fmtQ(Math.round(periodTotals.pcs * 100) / 100)} unit="Pcs" icon={Layers} color="#38bdf8" />
          <KpiTile label={`Period Total (Kg) • ${periodLabel}`} value={fmtQ(Math.round(periodTotals.kg * 100) / 100)} unit="Kg" icon={Scale} color="#a78bfa" />
          <KpiTile label="Material Types Used" value={String(periodByType.length)} unit="types" sub={`${matrix.length} items tracked in ${year}`} icon={Recycle} color="#f59e0b" />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
          <Glass className="p-5 lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-white">Material Type Breakdown</h3>
                <p className="text-[11px] text-slate-400">{periodLabel}</p>
              </div>
              <Segmented value={breakdownBasis} onChange={id => setBreakdownBasis(id as 'pcs' | 'kg')} items={[{ id: 'kg', label: 'Kg' }, { id: 'pcs', label: 'Pcs' }]} />
            </div>
            <Donut slices={typeSlices} unit={breakdownBasis === 'kg' ? 'Kg' : 'Pcs'} centerTitle="Total" />
          </Glass>
          <Glass className="p-5 lg:col-span-3">
            <div className="mb-3">
              <h3 className="text-sm font-extrabold text-white">Monthly Purchase Trend</h3>
              <p className="text-[11px] text-slate-400">Jan–Dec {year} • highlighted months fall inside the selected period</p>
            </div>
            <MonthBars unit={breakdownBasis === 'kg' ? 'Kg' : 'Pcs'} highlight={[lo, hiM]}
              series={[{ name: breakdownBasis === 'kg' ? 'Purchase (Kg)' : 'Purchase (Pcs)', color: '#10b981', values: monthTotals.map(t => t[breakdownBasis]) }]} />
          </Glass>
        </div>

        {accView === 'entry' ? (
          <Glass className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-white">Accessories, Trims &amp; Other Materials — {MONTHS[activeMonth]} {year}</h3>
                <p className="text-[11px] text-slate-400">{monthItems.length} item(s) • {fmtQ(Math.round(activeMonthTotals.pcs * 100) / 100)} Pcs • {fmtQ(Math.round(activeMonthTotals.kg * 100) / 100)} Kg</p>
              </div>
              {carriedFrom !== null && (
                <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 text-[10px] font-semibold text-sky-200">
                  ↻ Items carried forward from {MONTHS[carriedFrom]} — quantities start at 0{editing ? '' : ' (click Edit to record purchases)'}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-xs">
                <thead className="bg-emerald-500/10">
                  <tr>
                    <th className={`${thCls} w-12 text-center`}>SL No.</th>
                    <th className={`${thCls} min-w-[200px]`}>Name</th>
                    <th className={`${thCls} min-w-[190px]`}>Material Type</th>
                    <th className={`${thCls} w-32 text-right`}>Purchase Qty (Pcs)</th>
                    <th className={`${thCls} w-32 text-right`}>Purchase Qty (Kg)</th>
                    <th className={`${thCls} min-w-[170px]`}>Manufacturer Name</th>
                    <th className={`${thCls} min-w-[140px]`}>Manufacturer Country</th>
                    <th className={`${thCls} min-w-[170px]`}>Remarks</th>
                    {editing && <th className={`${thCls} w-10`} />}
                  </tr>
                </thead>
                <tbody>
                  {monthItems.length === 0 && (
                    <tr><td colSpan={editing ? 9 : 8} className="px-4 py-8 text-center text-slate-400">
                      No items recorded for {MONTHS[activeMonth]} yet.{!editing ? ' Unlock with Edit to add items.' : ''}
                    </td></tr>
                  )}
                  {monthItems.map((it, i) => {
                    const missingName = !it.name.trim() && (num(it.pcs) > 0 || num(it.kg) > 0);
                    return (
                      <tr key={it.id} className={`border-t border-white/5 align-top text-slate-100 transition-colors hover:bg-white/[0.04] ${i % 2 ? 'bg-white/[0.02]' : ''}`}>
                        <td className="px-2 py-2 text-center font-semibold text-slate-400">{i + 1}</td>
                        <td className="px-1.5 py-1.5">
                          <AutoText label={`Item ${i + 1} name`} value={it.name} disabled={!editing} placeholder="Item name" onChange={v => setItemField(it.id, 'name', v)} />
                          {missingName && <p className="mt-0.5 text-[10px] font-semibold text-amber-300">⚠️ Name required for recorded quantity</p>}
                        </td>
                        <td className="px-1.5 py-1.5">
                          {!editing ? (
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: typeColor(it.materialType) }} />{it.materialType || '—'}
                            </span>
                          ) : addingTypeFor === it.id ? (
                            <div className="flex items-center gap-1">
                              <input autoFocus aria-label="New material type" value={newTypeText} placeholder="New material type"
                                onChange={e => setNewTypeText(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirmCustomType(it.id); } if (e.key === 'Escape') setAddingTypeFor(null); }}
                                className={inputCls} />
                              <button type="button" aria-label="Add material type" onClick={() => confirmCustomType(it.id)} className="rounded-md bg-emerald-600 p-1.5 text-white hover:bg-emerald-500"><Check size={12} /></button>
                              <button type="button" aria-label="Cancel new material type" onClick={() => setAddingTypeFor(null)} className="rounded-md border border-white/10 p-1.5 text-slate-300 hover:bg-white/10"><X size={12} /></button>
                            </div>
                          ) : (
                            <select aria-label={`Item ${i + 1} material type`} value={it.materialType}
                              onChange={e => {
                                if (e.target.value === ADD_CUSTOM) { setAddingTypeFor(it.id); setNewTypeText(''); }
                                else setItemField(it.id, 'materialType', e.target.value);
                              }}
                              className={inputCls}>
                              {it.materialType && !materialTypes.includes(it.materialType) && <option value={it.materialType}>{it.materialType}</option>}
                              {!it.materialType && <option value="">Select type…</option>}
                              {materialTypes.map(t => <option key={t} value={t}>{t}</option>)}
                              <option value={ADD_CUSTOM}>+ Add Custom Type</option>
                            </select>
                          )}
                        </td>
                        <td className="px-1.5 py-1.5"><NumInput label={`Item ${i + 1} purchase pcs`} value={num(it.pcs)} disabled={!editing} onChange={v => setItemField(it.id, 'pcs', v)} /></td>
                        <td className="px-1.5 py-1.5"><NumInput label={`Item ${i + 1} purchase kg`} value={num(it.kg)} disabled={!editing} onChange={v => setItemField(it.id, 'kg', v)} /></td>
                        <td className="px-1.5 py-1.5"><AutoText label={`Item ${i + 1} manufacturer`} value={it.manufacturer} disabled={!editing} placeholder="Manufacturer" onChange={v => setItemField(it.id, 'manufacturer', v)} /></td>
                        <td className="px-1.5 py-1.5"><AutoText label={`Item ${i + 1} country`} value={it.country} disabled={!editing} placeholder="Country" onChange={v => setItemField(it.id, 'country', v)} /></td>
                        <td className="px-1.5 py-1.5"><AutoText label={`Item ${i + 1} remarks`} value={it.remarks} disabled={!editing} placeholder="Remarks" onChange={v => setItemField(it.id, 'remarks', v)} /></td>
                        {editing && (
                          <td className="px-1 py-1.5 text-center">
                            <button type="button" title="Remove item" aria-label={`Remove item ${i + 1}`} onClick={() => removeItem(it.id)} className="rounded-md p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"><Trash2 size={13} /></button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                {monthItems.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-emerald-400/30 bg-emerald-500/10 font-bold text-white">
                      <td colSpan={3} className="px-3 py-2.5">Month Total • {MONTHS[activeMonth]}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmt(activeMonthTotals.pcs)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmt(activeMonthTotals.kg)}</td>
                      <td colSpan={editing ? 4 : 3} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {editing && (
              <div className="border-t border-white/10 px-4 py-3">
                <button type="button" onClick={addItem}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-emerald-400/50 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/10">
                  <Plus size={14} /> Add New Item
                </button>
              </div>
            )}
          </Glass>
        ) : (
          <Glass className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-white">Monthwise Total View — {year}</h3>
                <p className="text-[11px] text-slate-400">Period {periodLabel} highlighted • read-only summary of saved months</p>
              </div>
              <Segmented value={matrixBasis} onChange={id => setMatrixBasis(id as 'pcs' | 'kg' | 'both')} items={[{ id: 'pcs', label: 'Pcs' }, { id: 'kg', label: 'Kg' }, { id: 'both', label: 'Both' }]} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-emerald-500/10">
                  <tr>
                    {['SL No.', 'Name', 'Material Type', 'Manufacturer Name', 'Country'].map(h => (
                      <th key={h} rowSpan={matrixBasis === 'both' ? 2 : 1} className={`${thCls} ${h === 'SL No.' ? 'text-center' : ''} ${h === 'Name' ? 'sticky left-0 z-10 bg-slate-900 min-w-[160px]' : ''}`}>{h}</th>
                    ))}
                    {MONTHS.map((m, mi) => (
                      <th key={m} colSpan={basisCols.length} className={`${thCls} text-center ${mi >= lo && mi <= hiM ? '' : 'opacity-40'}`}>{m}</th>
                    ))}
                    {!fullYearRange && <th colSpan={basisCols.length} className={`${thCls} bg-sky-500/15 text-center text-sky-200`}>Period Total</th>}
                    <th colSpan={basisCols.length} className={`${thCls} bg-emerald-500/20 text-center`}>Annual Total</th>
                  </tr>
                  {matrixBasis === 'both' && (
                    <tr>
                      {Array.from({ length: 12 + (fullYearRange ? 1 : 2) }).map((_, gi) => basisCols.map(b => (
                        <th key={`${gi}-${b}`} className="px-2 py-1 text-right text-[10px] font-semibold uppercase text-emerald-300/80">{b}</th>
                      )))}
                    </tr>
                  )}
                </thead>
                <tbody>
                  {matrix.length === 0 && (
                    <tr><td colSpan={5 + basisCols.length * (12 + (fullYearRange ? 1 : 2))} className="px-4 py-8 text-center text-slate-400">No saved items for {year} yet.</td></tr>
                  )}
                  {matrix.map((r, i) => (
                    <tr key={r.item.id} className={`border-t border-white/5 text-slate-100 hover:bg-white/[0.04] ${i % 2 ? 'bg-white/[0.02]' : ''}`}>
                      <td className="px-2 py-2 text-center text-slate-400">{i + 1}</td>
                      <td className="sticky left-0 z-10 bg-slate-900/95 px-2 py-2 font-semibold">{r.item.name || '—'}</td>
                      <td className="px-2 py-2 whitespace-nowrap"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: typeColor(r.item.materialType) }} />{r.item.materialType || '—'}</td>
                      <td className="px-2 py-2">{r.item.manufacturer || '—'}</td>
                      <td className="px-2 py-2">{r.item.country || '—'}</td>
                      {MONTHS.map((m, mi) => basisCols.map(b => (
                        <td key={`${m}-${b}`} className={`px-2 py-2 text-right tabular-nums ${mi >= lo && mi <= hiM ? '' : 'opacity-40'} ${r[b][mi] ? '' : 'text-slate-600'}`}>{r[b][mi] ? fmtQ(Math.round(r[b][mi] * 100) / 100) : '–'}</td>
                      )))}
                      {!fullYearRange && basisCols.map(b => (
                        <td key={`p-${b}`} className="bg-sky-500/10 px-2 py-2 text-right font-semibold tabular-nums text-sky-100">{fmt(b === 'pcs' ? r.periodPcs : r.periodKg)}</td>
                      ))}
                      {basisCols.map(b => (
                        <td key={`a-${b}`} className="bg-emerald-500/10 px-2 py-2 text-right font-bold tabular-nums">{fmt(b === 'pcs' ? r.annualPcs : r.annualKg)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {matrix.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-emerald-400/30 bg-emerald-500/10 font-bold text-white">
                      <td colSpan={5} className="px-3 py-2.5">Grand Total</td>
                      {monthTotals.map((t, mi) => basisCols.map(b => (
                        <td key={`${mi}-${b}`} className={`px-2 py-2.5 text-right tabular-nums ${mi >= lo && mi <= hiM ? '' : 'opacity-40'}`}>{fmtQ(Math.round(t[b] * 100) / 100)}</td>
                      )))}
                      {!fullYearRange && basisCols.map(b => <td key={`pt-${b}`} className="bg-sky-500/15 px-2 py-2.5 text-right tabular-nums">{fmt(periodTotals[b])}</td>)}
                      {basisCols.map(b => <td key={`at-${b}`} className="bg-emerald-500/20 px-2 py-2.5 text-right tabular-nums">{fmt(annualTotals[b])}</td>)}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </Glass>
        )}
      </div>
    );
  };

  // ---------- FABRICS ----------
  const renderFabrics = () => {
    const certSlices: Slice[] = CERT_FIELDS.map(f => ({ label: f.label, value: fabricAnnual[f.key], color: f.color }));
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiTile label="Total Fabric Input" value={fmtQ(Math.round(fabricAnnualTotal * 100) / 100)} unit="Kg" sub={`${reportedMonths}/12 months reported • FY ${year}`} icon={Shirt} color="#10b981" />
          <KpiTile label="Renewable Share" value={pct(fabricAnnual.renewable, renewSum).toFixed(1)} unit="%" sub={`${fmtQ(Math.round(fabricAnnual.renewable * 100) / 100)} Kg renewable`} icon={Leaf} color="#22c55e" />
          <KpiTile label="Certified / Sustainable Share" value={pct(certifiedKg, fabricAnnualTotal).toFixed(1)} unit="%" sub={`${fmtQ(Math.round(certifiedKg * 100) / 100)} Kg certified`} icon={ShieldCheck} color="#38bdf8" />
          <KpiTile label="Reconciliation Check" value={mismatchCount ? String(mismatchCount) : 'OK'} unit={mismatchCount ? 'month(s)' : ''} sub={mismatchCount ? 'Renewable + Non-Renewable ≠ Total' : 'All months balanced'} icon={mismatchCount ? AlertCircle : Check} color={mismatchCount ? '#f43f5e' : '#14b8a6'} />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Glass className="p-5">
            <h3 className="text-sm font-extrabold text-white">Renewable vs. Non-Renewable</h3>
            <p className="mb-3 text-[11px] text-slate-400">Share of annual input (% &amp; Kg)</p>
            <Donut unit="Kg" centerTitle="Ren. + Non-Ren." slices={[
              { label: 'Renewable', value: fabricAnnual.renewable, color: '#22c55e' },
              { label: 'Non-Renewable', value: fabricAnnual.nonRenewable, color: '#f43f5e' },
            ]} />
          </Glass>
          <Glass className="p-5">
            <h3 className="text-sm font-extrabold text-white">Certified / Sustainable vs. Conventional</h3>
            <p className="mb-3 text-[11px] text-slate-400">Annual input by material standard (% &amp; Kg)</p>
            <HBars items={certSlices} unit="Kg" />
          </Glass>
        </div>

        <Glass className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <TrendingUp size={16} className="text-emerald-400" />
            <div>
              <h3 className="text-sm font-extrabold text-white">Monthly Fabric Input Trend</h3>
              <p className="text-[11px] text-slate-400">Jan–Dec {year} • certified vs. conventional (Kg)</p>
            </div>
          </div>
          <MonthBars unit="Kg" series={[
            { name: 'Certified / Sustainable', color: '#10b981', values: fabricRows.map(r => fabricTotal(r) - num(r.conventional)) },
            { name: 'Conventional', color: '#64748b', values: fabricRows.map(r => num(r.conventional)) },
          ]} />
        </Glass>

        <Glass className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <div>
              <h3 className="text-sm font-extrabold text-white">Fabrics Input &amp; Certification Breakdown — {year}</h3>
              <p className="text-[11px] text-slate-400">Total Input is auto-calculated from all certification + conventional columns and cannot be edited.</p>
            </div>
            {mismatchCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[10px] font-bold text-rose-200">
                <AlertCircle size={12} /> {mismatchCount} month(s) need reconciliation
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1500px] text-xs">
              <thead className="bg-emerald-500/10">
                <tr>
                  <th className={`${thCls} sticky left-0 z-10 bg-slate-900 w-16`}>Month</th>
                  <th className={`${thCls} bg-emerald-500/20 text-right`}><span className="inline-flex items-center gap-1"><Lock size={10} /> Total Input (Kg)</span></th>
                  <th className={`${thCls} text-right`}>Renewable Input (Kg)</th>
                  <th className={`${thCls} text-right`}>Non-Renewable Input (Kg)</th>
                  {CERT_FIELDS.map(f => <th key={f.key} className={`${thCls} text-right`}>{f.label} (Kg)</th>)}
                  <th className={`${thCls} min-w-[180px]`}>Remarks</th>
                </tr>
              </thead>
              <tbody>
                {fabricRows.map((r, mi) => {
                  const total = fabricTotal(r);
                  const mism = fabricMismatch(r);
                  const variance = fabricVariance(r);
                  return (
                    <React.Fragment key={r.month}>
                      <tr className={`border-t border-white/5 align-top text-slate-100 transition-colors ${mism ? 'bg-rose-500/10 hover:bg-rose-500/15' : mi % 2 ? 'bg-white/[0.02] hover:bg-white/[0.04]' : 'hover:bg-white/[0.04]'}`}>
                        <td className={`sticky left-0 z-10 px-2 py-2 font-bold ${mism ? 'bg-rose-950/90 text-rose-200' : 'bg-slate-900/95'}`}>{r.month}</td>
                        <td className="bg-emerald-500/10 px-2 py-2 text-right font-extrabold tabular-nums text-emerald-100" title="Auto-calculated">{total ? fmt(total) : '—'}</td>
                        <td className="px-1.5 py-1.5"><NumInput label={`${r.month} renewable input`} value={num(r.renewable)} disabled={!editing} onChange={v => setFabricField(mi, 'renewable', v)} className="min-w-[96px]" /></td>
                        <td className="px-1.5 py-1.5"><NumInput label={`${r.month} non-renewable input`} value={num(r.nonRenewable)} disabled={!editing} onChange={v => setFabricField(mi, 'nonRenewable', v)} className="min-w-[96px]" /></td>
                        {CERT_FIELDS.map(f => (
                          <td key={f.key} className="px-1.5 py-1.5"><NumInput label={`${r.month} ${f.label} kg`} value={num(r[f.key])} disabled={!editing} onChange={v => setFabricField(mi, f.key, v)} className="min-w-[88px]" /></td>
                        ))}
                        <td className="px-1.5 py-1.5"><AutoText label={`${r.month} remarks`} value={r.remarks} disabled={!editing} placeholder="Remarks" onChange={v => setFabricField(mi, 'remarks', v)} /></td>
                      </tr>
                      {mism && (
                        <tr className="bg-rose-500/10">
                          <td colSpan={5 + CERT_FIELDS.length} className="px-3 pb-2">
                            <span role="alert" className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200">
                              ⚠️ Renewable + Non-Renewable must equal Total Input!
                              <span className="font-semibold text-rose-100">
                                {fmt(num(r.renewable) + num(r.nonRenewable))} Kg vs {fmt(total)} Kg • Variance {variance > 0 ? '+' : ''}{fmt(variance)} Kg
                              </span>
                            </span>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-emerald-400/30 bg-emerald-500/10 font-bold text-white">
                  <td className="sticky left-0 z-10 bg-emerald-950 px-2 py-2.5">Annual Total</td>
                  <td className="bg-emerald-500/20 px-2 py-2.5 text-right tabular-nums">{fmt(fabricAnnualTotal)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmt(fabricAnnual.renewable)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmt(fabricAnnual.nonRenewable)}</td>
                  {CERT_FIELDS.map(f => <td key={f.key} className="px-2 py-2.5 text-right tabular-nums">{fmt(fabricAnnual[f.key])}</td>)}
                  <td className="px-2 py-2.5 text-[10px] font-semibold text-slate-300">
                    {Math.abs(renewSum - fabricAnnualTotal) > TOLERANCE ? `Annual variance ${fmt(renewSum - fabricAnnualTotal)} Kg` : 'Balanced'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Glass>
      </div>
    );
  };

  return (
    <div className="space-y-5 text-slate-100">
      {renderToolbar()}
      {loading ? (
        <Glass className="flex items-center gap-2 p-6 text-xs text-emerald-300">
          <Activity size={14} className="animate-pulse" /> Loading MCD data for {selectedUnit} • {year}…
        </Glass>
      ) : tab === 'accessories' ? renderAccessories() : renderFabrics()}
    </div>
  );
};

export default McdDataManagement;