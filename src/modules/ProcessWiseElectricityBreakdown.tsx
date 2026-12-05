import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Save, Plus, Printer, FileSpreadsheet, Pencil, Lock, CheckCircle2, AlertCircle,
  Zap, Gauge, Factory, TrendingDown, Trash2,
} from 'lucide-react';
import { UNIT_DIRECTORY } from '../utils/unitDirectory';
import type { InventoryRestGet, InventoryRestSet } from '../utils/inventoryDataEntry';
import {
  InventorySaveStatus,
  loadInventoryPayload,
  normalizeNumericInput,
  useHybridAutoSave,
  useInventoryGrid,
} from '../utils/inventoryDataEntry';
import { getUnitSignatoryProfiles, resolveUnitSignatoryProfile } from './SettingsPanel';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */
export interface ProcessWiseElectricityBreakdownProps {
  selectedUnit: string;
  selectedYear: string;
  userRole?: string;
  restGet?: InventoryRestGet;
  restSet?: InventoryRestSet;
  [key: string]: any;
}

type ProcessGroup = 'admin' | 'support' | 'production';

interface ProcessColumn {
  id: string;
  name: string;
  meter: string;
  group: ProcessGroup;
  custom: boolean;
}

type ValueMap = Record<string, Record<string, string>>;

interface LinkedData {
  pcs: number[];
  purchase: number[];
  solar: number[];
  generated: number[];
  pcsFound: boolean;
  elecFound: boolean;
  loading: boolean;
}

interface KpiCell {
  id: string;
  label: string;
  shortName: string;
  colIds: string[];
  group: ProcessGroup;
  color: string;
}

type LayoutCell =
  | { kind: 'process'; col: ProcessColumn }
  | { kind: 'kpi'; kpi: KpiCell };

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT = MONTHS.map(m => m.slice(0, 3));

const PALETTE = [
  '#34d399', '#38bdf8', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c',
  '#22d3ee', '#a3e635', '#f87171', '#2dd4bf', '#facc15', '#818cf8',
];

const GROUP_META: Record<ProcessGroup, {
  label: string; band: string; sub: string; tint: string; print: string; option: string;
}> = {
  admin: {
    label: 'Admin & Common Services',
    band: 'bg-sky-500/20 text-sky-200',
    sub: 'bg-sky-500/10 text-sky-100',
    tint: 'bg-sky-500/[0.04]',
    print: '#e0f2fe',
    option: 'Admin & Common Services',
  },
  support: {
    label: 'Support Processes',
    band: 'bg-amber-500/20 text-amber-200',
    sub: 'bg-amber-500/10 text-amber-100',
    tint: 'bg-amber-500/[0.04]',
    print: '#fef3c7',
    option: 'Support Process',
  },
  production: {
    label: 'Core Production Processes',
    band: 'bg-emerald-500/20 text-emerald-200',
    sub: 'bg-emerald-500/10 text-emerald-100',
    tint: 'bg-emerald-500/[0.04]',
    print: '#d1fae5',
    option: 'Core Production Process (with KPI)',
  },
};

const makeDefaultColumns = (): ProcessColumn[] => [
  { id: 'admin_office', name: 'Admin & Office', meter: '', group: 'admin', custom: false },
  { id: 'canteen_dining', name: 'Canteen & Dining', meter: '', group: 'admin', custom: false },
  { id: 'ground_childcare_medical', name: 'Ground / Childcare / Medical', meter: '', group: 'admin', custom: false },
  { id: 'utility', name: 'Utility', meter: '', group: 'support', custom: false },
  { id: 'mcd_store', name: 'MCD / Store', meter: '', group: 'support', custom: false },
  { id: 'cutting', name: 'Cutting', meter: '', group: 'production', custom: false },
  { id: 'sewing', name: 'Sewing', meter: '', group: 'production', custom: false },
  { id: 'finishing', name: 'Finishing', meter: '', group: 'production', custom: false },
  { id: 'packaging', name: 'Packaging', meter: '', group: 'production', custom: false },
];

const emptyLinked = (): LinkedData => ({
  pcs: new Array(12).fill(0),
  purchase: new Array(12).fill(0),
  solar: new Array(12).fill(0),
  generated: new Array(12).fill(0),
  pcsFound: false,
  elecFound: false,
  loading: true,
});

/* ------------------------------------------------------------------ */
/*  Pure helpers                                                       */
/* ------------------------------------------------------------------ */
const isObj = (v: any): boolean => !!v && typeof v === 'object' && !Array.isArray(v);

const n = (val: any): number => {
  if (val === null || val === undefined) return 0;
  const num = parseFloat(String(val).replace(/,/g, ''));
  return isNaN(num) ? 0 : num;
};

const sumTree = (v: any): number => {
  if (Array.isArray(v)) return v.reduce((s: number, x: any) => s + sumTree(x), 0);
  if (isObj(v)) return Object.values(v).reduce((s: number, x: any) => s + sumTree(x), 0);
  return n(v);
};

const numericLeaves = (value: any, path = ''): { key: string; value: number }[] => {
  if (Array.isArray(value)) return value.flatMap((x, i) => numericLeaves(x, `${path}[${i}]`));
  if (isObj(value)) return Object.entries(value).flatMap(([k, x]) => numericLeaves(x, path ? `${path}.${k}` : k));
  const num = n(value);
  return path && num !== 0 ? [{ key: path, value: num }] : [];
};

const fmt = (v: number): string =>
  v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmt0 = (v: number): string =>
  v.toLocaleString('en-US', { maximumFractionDigits: 0 });

const fmtKpi = (v: number | null): string => (v === null ? 'N/A' : v.toFixed(5));

const fmtPct = (v: number | null): string => (v === null ? 'N/A' : `${v.toFixed(1)}%`);

const compact = (v: number): string => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${+(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${+(v / 1e3).toFixed(1)}k`;
  return `${+v.toFixed(2)}`;
};

const niceCeil = (v: number): number => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nf * p;
};

const esc = (s: string): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const monthIndexFromKey = (key: any): number => {
  const s = String(key ?? '').trim().toLowerCase();
  if (!s) return -1;
  if (/^[a-z]/.test(s)) return MONTHS.findIndex(m => m.toLowerCase().startsWith(s.slice(0, 3)));
  const num = Number(s);
  return Number.isInteger(num) && num >= 0 && num < 12 ? num : -1;
};

/** Normalises any inventory payload (month map, array, {months}, {rows}) into 12 month slots. */
const toMonthRows = (payload: any): any[] => {
  const out: any[] = new Array(12).fill(null);
  let src: any = payload?.data ?? payload?.rows ?? payload;
  if (isObj(src) && Array.isArray(src.months)) src = src.months;
  if (isObj(src) && isObj(src.rows)) src = src.rows;
  if (Array.isArray(src)) {
    src.forEach((row: any, i: number) => {
      if (!isObj(row)) return;
      const idx = monthIndexFromKey(row.month);
      const slot = idx >= 0 ? idx : i;
      if (slot < 12) out[slot] = row;
    });
    return out;
  }
  if (isObj(src)) {
    Object.entries(src).forEach(([key, row]) => {
      if (!isObj(row)) return;
      const idx = monthIndexFromKey(key) >= 0 ? monthIndexFromKey(key) : monthIndexFromKey((row as any).month);
      if (idx >= 0) out[idx] = row;
    });
  }
  return out;
};

const extractShipPcs = (row: any): number => {
  if (!isObj(row)) return 0;
  const direct = row.shipPcs ?? row.ship_pcs ?? row.shipmentPcs ?? row.shipment_pcs ?? row.shipmentProductionPcs;
  if (direct !== undefined && direct !== null) return sumTree(direct);
  return numericLeaves(row)
    .filter(l => /ship.*(pcs|piece)|(pcs|piece).*ship/i.test(l.key))
    .reduce((s, l) => s + l.value, 0);
};

const extractElectricity = (row: any): { purchase: number; solar: number; generated: number } => {
  if (!isObj(row)) return { purchase: 0, solar: 0, generated: 0 };
  let purchase = sumTree(row.offPeak) + sumTree(row.peak);
  if (purchase === 0) purchase = sumTree(row.flat) || n(row.pe_meter1_flat);
  const solar = sumTree(row.solar) || n(row.solar_meter1_kwh);
  const generated = sumTree(row.generators) || n(row.gen1_kwh);
  return { purchase, solar, generated };
};

const fetchLinkedPayload = async (
  unit: string,
  year: string,
  moduleId: string,
  localKeys: string[],
  restGet?: InventoryRestGet,
): Promise<any | null> => {
  try {
    const payload: any = await loadInventoryPayload({ unit, year, moduleId, storageKey: localKeys[0], restGet });
    if (payload) return payload;
  } catch (e) {
    console.warn(`Linked payload load failed for ${moduleId}`, e);
  }
  if (restGet) {
    try {
      const doc: any = await restGet(`inventory_data/${unit}_${year}_${moduleId}`);
      if (doc?.data) return doc.data;
    } catch (e) {
      console.warn(`Linked Firestore read failed for ${moduleId}`, e);
    }
  }
  for (const key of localKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* ignore corrupt draft */ }
  }
  return null;
};

const sanitizeColumns = (raw: any): ProcessColumn[] => {
  if (!Array.isArray(raw)) return makeDefaultColumns();
  const seen = new Set<string>();
  const out: ProcessColumn[] = [];
  raw.forEach((c: any) => {
    if (!c || typeof c.id !== 'string' || seen.has(c.id)) return;
    const group: ProcessGroup = c.group === 'admin' || c.group === 'support' || c.group === 'production' ? c.group : 'production';
    seen.add(c.id);
    out.push({ id: c.id, name: String(c.name ?? ''), meter: String(c.meter ?? ''), group, custom: !!c.custom });
  });
  return out.length ? out : makeDefaultColumns();
};

const getUnitInfo = (code: string) => {
  const fallback = { fullName: code || 'Unknown Unit', address: 'Dhaka, Bangladesh' };
  if (!code) return fallback;
  try {
    const dir = UNIT_DIRECTORY as any;
    let found: any = null;
    if (Array.isArray(dir)) found = dir.find((u: any) => u && (u.code === code || u.id === code));
    else if (dir && typeof dir === 'object') found = dir[code];
    if (found) {
      return {
        fullName: typeof found === 'string' ? found : found.fullName || found.name || code,
        address: (typeof found === 'object' && found.address) || 'Dhaka, Bangladesh',
      };
    }
  } catch (e) {
    console.error('UNIT_DIRECTORY lookup failed', e);
  }
  return fallback;
};

/* ------------------------------------------------------------------ */
/*  Shared UI atoms                                                    */
/* ------------------------------------------------------------------ */
const GLASS = 'rounded-2xl border border-white/10 bg-slate-900/60 backdrop-blur-xl shadow-xl shadow-black/30';

const INPUT_BASE =
  'w-full rounded-md border border-white/10 bg-slate-950/60 px-2 py-1 text-xs text-emerald-50 outline-none transition ' +
  'placeholder:text-slate-500 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30 ' +
  'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-transparent disabled:text-slate-200';

const HEADER_INPUT =
  'w-full min-w-[100px] rounded-md border border-white/15 bg-slate-950/70 px-2 py-1 text-center text-xs text-white outline-none ' +
  'placeholder:text-slate-500 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30';

/* ------------------------------------------------------------------ */
/*  Charts (dependency-free SVG)                                       */
/* ------------------------------------------------------------------ */
interface Slice { label: string; value: number; color: string }

const DonutChart: React.FC<{ slices: Slice[]; total: number }> = ({ slices, total }) => {
  const [hover, setHover] = useState<number | null>(null);
  const R = 70;
  const C = 2 * Math.PI * R;
  let acc = 0;
  const active = hover !== null ? slices[hover] : null;
  return (
    <div className="flex flex-col items-center gap-4">
      <svg viewBox="0 0 200 200" className="w-full max-w-[250px]">
        <circle cx="100" cy="100" r={R} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="26" />
        {slices.map((s, i) => {
          const len = total > 0 ? (s.value / total) * C : 0;
          const offset = -acc;
          acc += len;
          return (
            <circle
              key={s.label + i}
              cx="100" cy="100" r={R} fill="none"
              stroke={s.color}
              strokeWidth={hover === i ? 32 : 26}
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={offset}
              transform="rotate(-90 100 100)"
              style={{ transition: 'stroke-width 120ms ease', cursor: 'pointer' }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <title>{`${s.label}: ${fmt(s.value)} kWh (${total > 0 ? ((s.value / total) * 100).toFixed(1) : '0.0'}%)`}</title>
            </circle>
          );
        })}
        <text x="100" y="92" textAnchor="middle" fontSize="9" fill="#94a3b8">
          {active ? active.label : 'Metered total'}
        </text>
        <text x="100" y="110" textAnchor="middle" fontSize="15" fontWeight="700" fill="#ecfdf5">
          {compact(active ? active.value : total)}
        </text>
        <text x="100" y="124" textAnchor="middle" fontSize="9" fill="#6ee7b7">
          {active && total > 0 ? `${((active.value / total) * 100).toFixed(1)}% · kWh` : 'kWh'}
        </text>
      </svg>
      <ul className="grid w-full grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {slices.map((s, i) => (
          <li
            key={s.label + i}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs ${hover === i ? 'bg-white/10' : ''}`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
              <span className="truncate text-slate-200">{s.label}</span>
            </span>
            <span className="shrink-0 font-semibold text-emerald-200">
              {total > 0 ? ((s.value / total) * 100).toFixed(1) : '0.0'}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const StackedBarChart: React.FC<{ series: Slice[][]; labels: string[]; seriesNames: string[]; colors: string[] }> = ({
  series, labels, seriesNames, colors,
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 300, L = 58, R = 12, T = 14, B = 34;
  const iw = W - L - R;
  const ih = H - T - B;
  const totals = labels.map((_, mi) => series[mi].reduce((s, x) => s + x.value, 0));
  const max = niceCeil(Math.max(...totals, 0));
  const step = iw / labels.length;
  const bw = step * 0.62;
  const ticks = [0, 1, 2, 3, 4, 5].map(i => (max / 5) * i);
  const hovered = hover !== null ? series[hover].filter(x => x.value > 0).sort((a, b) => b.value - a.value) : [];

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {ticks.map(t => {
          const y = T + ih - (t / max) * ih;
          return (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y} y2={y} stroke="rgba(255,255,255,0.07)" />
              <text x={L - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8">{compact(t)}</text>
            </g>
          );
        })}
        {labels.map((label, mi) => {
          const x = L + step * mi + (step - bw) / 2;
          let acc = 0;
          return (
            <g key={label}>
              {hover === mi && <rect x={L + step * mi} y={T} width={step} height={ih} fill="rgba(255,255,255,0.05)" />}
              {series[mi].map((s, si) => {
                if (s.value <= 0) return null;
                const h = (s.value / max) * ih;
                const y = T + ih - acc - h;
                acc += h;
                return <rect key={si} x={x} y={y} width={bw} height={h} fill={colors[si]} rx="1.5" opacity={hover === null || hover === mi ? 1 : 0.55} />;
              })}
              <text x={L + step * mi + step / 2} y={H - 14} textAnchor="middle" fontSize="10" fill="#94a3b8">{label}</text>
              <rect
                x={L + step * mi} y={T} width={step} height={ih} fill="transparent"
                onMouseEnter={() => setHover(mi)} onMouseLeave={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      <div className="mt-2 min-h-[44px] rounded-lg border border-white/10 bg-slate-950/50 px-3 py-2 text-xs text-slate-300">
        {hover === null ? (
          'Hover a month to see its process-wise breakdown.'
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-white">{MONTHS[hover]} · {fmt0(totals[hover])} kWh</span>
            {hovered.map(h => (
              <span key={h.label} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm" style={{ background: colors[seriesNames.indexOf(h.label)] }} />
                {h.label}: {fmt0(h.value)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const KpiLineChart: React.FC<{ kpis: KpiCell[]; data: (number | null)[][] }> = ({ kpis, data }) => {
  const [hover, setHover] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const W = 760, H = 300, L = 66, R = 14, T = 14, B = 34;
  const iw = W - L - R;
  const ih = H - T - B;
  const visible = kpis.map((k, i) => ({ k, i })).filter(({ k }) => !hidden[k.id]);
  const allVals = visible.flatMap(({ i }) => data[i].filter((v): v is number => v !== null));
  const max = niceCeil(Math.max(...allVals, 0.00001));
  const xAt = (mi: number) => L + (iw * (mi + 0.5)) / 12;
  const yAt = (v: number) => T + ih - (v / max) * ih;
  const ticks = [0, 1, 2, 3, 4, 5].map(i => (max / 5) * i);

  const pathFor = (vals: (number | null)[]): string => {
    let d = '';
    let pen = false;
    vals.forEach((v, mi) => {
      if (v === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${xAt(mi).toFixed(1)} ${yAt(v).toFixed(1)} `;
      pen = true;
    });
    return d.trim();
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {kpis.map(k => (
          <button
            key={k.id}
            type="button"
            onClick={() => setHidden(h => ({ ...h, [k.id]: !h[k.id] }))}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
              hidden[k.id] ? 'border-white/10 bg-transparent text-slate-500' : 'border-white/20 bg-white/5 text-slate-100'
            }`}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: hidden[k.id] ? '#475569' : k.color }} />
            {k.shortName}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {ticks.map(t => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={yAt(t)} y2={yAt(t)} stroke="rgba(255,255,255,0.07)" />
            <text x={L - 8} y={yAt(t) + 3} textAnchor="end" fontSize="10" fill="#94a3b8">{t.toFixed(4)}</text>
          </g>
        ))}
        {MONTH_SHORT.map((m, mi) => (
          <g key={m}>
            {hover === mi && <rect x={L + (iw / 12) * mi} y={T} width={iw / 12} height={ih} fill="rgba(255,255,255,0.05)" />}
            <text x={xAt(mi)} y={H - 14} textAnchor="middle" fontSize="10" fill="#94a3b8">{m}</text>
          </g>
        ))}
        {visible.map(({ k, i }) => (
          <g key={k.id}>
            <path d={pathFor(data[i])} fill="none" stroke={k.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {data[i].map((v, mi) => v === null ? null : (
              <circle key={mi} cx={xAt(mi)} cy={yAt(v)} r={hover === mi ? 4.5 : 3} fill={k.color} />
            ))}
          </g>
        ))}
        {MONTH_SHORT.map((m, mi) => (
          <rect
            key={`h${m}`} x={L + (iw / 12) * mi} y={T} width={iw / 12} height={ih} fill="transparent"
            onMouseEnter={() => setHover(mi)} onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      <div className="mt-2 min-h-[44px] rounded-lg border border-white/10 bg-slate-950/50 px-3 py-2 text-xs text-slate-300">
        {hover === null ? (
          'Hover a month to compare process intensity (kWh / Pcs).'
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-white">{MONTHS[hover]}</span>
            {visible.map(({ k, i }) => (
              <span key={k.id} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: k.color }} />
                {k.shortName}: {fmtKpi(data[i][hover])}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Main component                                                     */
/* ------------------------------------------------------------------ */
export default function ProcessWiseElectricityBreakdown({
  selectedUnit,
  selectedYear,
  userRole,
  restGet,
  restSet,
}: ProcessWiseElectricityBreakdownProps) {
  const isViewer = userRole === 'viewer';
  const safeUnit = selectedUnit || 'UNKNOWN';
  const safeYear = selectedYear || '2025';
  const storageKey = `process_electricity_${safeUnit}_${safeYear}`;
  const unitInfo = getUnitInfo(safeUnit);

  const [columns, setColumns] = useState<ProcessColumn[]>(makeDefaultColumns);
  const [values, setValues] = useState<ValueMap>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [isEditing, setIsEditing] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [loadedKey, setLoadedKey] = useState('');
  const [newGroup, setNewGroup] = useState<ProcessGroup>('production');
  const [linked, setLinked] = useState<LinkedData>(emptyLinked);
  const [linkTick, setLinkTick] = useState(0);
  const [selectedPrintProfileId, setSelectedPrintProfileId] = useState('');
  const printProfiles = getUnitSignatoryProfiles(safeUnit);
  useEffect(() => { setSelectedPrintProfileId(''); }, [safeUnit]);

  const { gridHandlers, gridError, reportGridError } = useInventoryGrid();
  const { status, error, saveNow } = useHybridAutoSave({
    unit: safeUnit,
    year: safeYear,
    moduleId: 'process_electricity',
    storageKey,
    payload: { columns, values, remarks },
    restGet,
    restSet,
    enabled: !isViewer && isEditing,
    ready: loadedKey === storageKey,
  });

  /* ---------------- Load saved breakdown ---------------- */
  useEffect(() => {
    let cancelled = false;
    setLoadedKey('');
    setIsEditing(false);

    const load = async () => {
      const parsed: any = await loadInventoryPayload({
        unit: safeUnit,
        year: safeYear,
        moduleId: 'process_electricity',
        storageKey,
        restGet,
      });
      if (cancelled) return;
      try {
        const cols = sanitizeColumns(parsed?.columns);
        const nextValues: ValueMap = {};
        const nextRemarks: Record<string, string> = {};
        MONTHS.forEach(m => {
          nextValues[m] = {};
          cols.forEach(c => {
            const raw = parsed?.values?.[m]?.[c.id];
            nextValues[m][c.id] = raw === undefined || raw === null ? '' : String(raw);
          });
          nextRemarks[m] = String(parsed?.remarks?.[m] ?? '');
        });
        setColumns(cols);
        setValues(nextValues);
        setRemarks(nextRemarks);
      } catch (e) {
        console.error('Failed to parse process-wise electricity data', e);
        setColumns(makeDefaultColumns());
        setValues({});
        setRemarks({});
      }
      if (!cancelled) setLoadedKey(storageKey);
    };

    void load();
    return () => { cancelled = true; };
  }, [storageKey, safeUnit, safeYear, restGet]);

  /* ---------------- Live link: Production + Electricity ---------------- */
  useEffect(() => {
    const bump = () => setLinkTick(t => t + 1);
    window.addEventListener('inventory-data-changed', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('inventory-data-changed', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadLinked = async () => {
      // Production & Operations is stored under moduleId "prod_ops"
      const [prod, elec] = await Promise.all([
        fetchLinkedPayload(safeUnit, safeYear, 'prod_ops', [
          `prod_ops_${safeUnit}_${safeYear}`,
          `production_operations_${safeUnit}_${safeYear}`,
          `production_${safeUnit}_${safeYear}`,
        ], restGet),
        fetchLinkedPayload(safeUnit, safeYear, 'elec_solar', [
          `elec_solar_${safeUnit}_${safeYear}`,
          `electricity_solar_${safeUnit}_${safeYear}`,
        ], restGet),
      ]);
      if (cancelled) return;
      const next = emptyLinked();
      next.loading = false;
      if (prod) {
        const rows = toMonthRows(prod);
        rows.forEach((row, i) => { next.pcs[i] = extractShipPcs(row); });
        next.pcsFound = next.pcs.some(v => v > 0);
      }
      if (elec) {
        const rows = toMonthRows(elec);
        rows.forEach((row, i) => {
          const e = extractElectricity(row);
          next.purchase[i] = e.purchase;
          next.solar[i] = e.solar;
          next.generated[i] = e.generated;
        });
        next.elecFound = rows.some((_, i) => next.purchase[i] + next.solar[i] + next.generated[i] > 0);
      }
      setLinked(next);
    };
    void loadLinked();
    return () => { cancelled = true; };
  }, [safeUnit, safeYear, restGet, linkTick]);

  /* ---------------- Editing actions ---------------- */
  const handleSave = () => {
    if (isViewer || !isEditing) return;
    void saveNow().then((saved: any) => {
      if (!saved) return;
      setIsSaved(true);
      setIsEditing(false);
      setTimeout(() => setIsSaved(false), 3000);
    });
  };

  const setCell = (month: string, colId: string, raw: string) => {
    if (isViewer || !isEditing) return;
    let value = raw.trim();
    if (/^n(\/a?)?$/i.test(value)) {
      value = value.toUpperCase();
    } else if (value !== '') {
      const normalized = normalizeNumericInput(raw);
      if (normalized === null) {
        reportGridError(raw.trim().startsWith('-') ? 'Negative value not allowed' : 'Invalid text pasted in numeric cell');
        return;
      }
      value = normalized;
    }
    setValues(prev => ({ ...prev, [month]: { ...(prev[month] || {}), [colId]: value } }));
  };

  const setRemark = (month: string, text: string) => {
    if (isViewer || !isEditing) return;
    setRemarks(prev => ({ ...prev, [month]: text }));
  };

  const updateColumn = (id: string, patch: Partial<ProcessColumn>) => {
    if (isViewer || !isEditing) return;
    setColumns(prev => prev.map(c => (c.id === id ? { ...c, ...patch } : c)));
  };

  const addColumn = () => {
    if (isViewer || !isEditing) return;
    const id = `custom_${Date.now().toString(36)}`;
    setColumns(prev => [...prev, { id, name: 'New Process', meter: '', group: newGroup, custom: true }]);
  };

  const removeColumn = (id: string) => {
    if (isViewer || !isEditing) return;
    const col = columns.find(c => c.id === id);
    if (!col || !col.custom) return;
    if (!window.confirm(`Delete process column "${col.name || 'Unnamed'}" and all of its monthly values?`)) return;
    setColumns(prev => prev.filter(c => c.id !== id));
    setValues(prev => {
      const next: ValueMap = {};
      Object.keys(prev).forEach(m => {
        const { [id]: _removed, ...rest } = prev[m] || {};
        next[m] = rest;
      });
      return next;
    });
  };

  /* ---------------- Derived layout ---------------- */
  const colName = useCallback((c: ProcessColumn) => c.name.trim() || 'Unnamed Process', []);

  const colorOf = useMemo(() => {
    const map: Record<string, string> = {};
    columns.forEach((c, i) => { map[c.id] = PALETTE[i % PALETTE.length]; });
    return map;
  }, [columns]);

  const groups = useMemo(() => ({
    admin: columns.filter(c => c.group === 'admin'),
    support: columns.filter(c => c.group === 'support'),
    production: columns.filter(c => c.group === 'production'),
  }), [columns]);

  const { cells, kpis } = useMemo(() => {
    const list: LayoutCell[] = [];
    const kpiList: KpiCell[] = [];
    groups.admin.forEach(col => list.push({ kind: 'process', col }));
    if (groups.admin.length) {
      const kpi: KpiCell = {
        id: 'kpi_admin',
        label: 'Admin Electricity KPI (kWh / Pcs)',
        shortName: 'Admin',
        colIds: groups.admin.map(c => c.id),
        group: 'admin',
        color: colorOf[groups.admin[0].id],
      };
      list.push({ kind: 'kpi', kpi });
      kpiList.push(kpi);
    }
    groups.support.forEach(col => list.push({ kind: 'process', col }));
    groups.production.forEach(col => {
      list.push({ kind: 'process', col });
      const kpi: KpiCell = {
        id: `kpi_${col.id}`,
        label: `${colName(col)} Electricity KPI (kWh / Pcs)`,
        shortName: colName(col),
        colIds: [col.id],
        group: 'production',
        color: colorOf[col.id],
      };
      list.push({ kind: 'kpi', kpi });
      kpiList.push(kpi);
    });
    return { cells: list, kpis: kpiList };
  }, [groups, colorOf, colName]);

  /* ---------------- Calculations ---------------- */
  const cellKwh = useCallback((m: string, colId: string) => n(values[m]?.[colId]), [values]);

  const monthSub = useMemo(
    () => MONTHS.map(m => columns.reduce((s, c) => s + cellKwh(m, c.id), 0)),
    [columns, cellKwh],
  );
  const monthFactory = useMemo(
    () => MONTHS.map((_, i) => linked.purchase[i] + linked.solar[i] + linked.generated[i]),
    [linked],
  );
  const colAnnual = useMemo(() => {
    const map: Record<string, number> = {};
    columns.forEach(c => { map[c.id] = MONTHS.reduce((s, m) => s + cellKwh(m, c.id), 0); });
    return map;
  }, [columns, cellKwh]);

  const kpiMonth = useCallback((mi: number, colIds: string[]): number | null => {
    const kwh = colIds.reduce((s, id) => s + cellKwh(MONTHS[mi], id), 0);
    const pcs = linked.pcs[mi];
    return pcs > 0 && kwh > 0 ? kwh / pcs : null;
  }, [cellKwh, linked.pcs]);

  const kpiAnnual = useCallback((colIds: string[]): number | null => {
    let kwh = 0;
    let pcs = 0;
    MONTHS.forEach((m, mi) => {
      if (linked.pcs[mi] > 0) {
        kwh += colIds.reduce((s, id) => s + cellKwh(m, id), 0);
        pcs += linked.pcs[mi];
      }
    });
    return pcs > 0 && kwh > 0 ? kwh / pcs : null;
  }, [cellKwh, linked.pcs]);

  const totalMetered = monthSub.reduce((s, v) => s + v, 0);
  const totalFactory = monthFactory.reduce((s, v) => s + v, 0);
  const totalPcs = linked.pcs.reduce((s, v) => s + v, 0);
  const coverage = totalFactory > 0 ? (totalMetered / totalFactory) * 100 : null;
  const unaccounted = totalFactory > 0 ? totalFactory - totalMetered : null;

  const topProcess = useMemo(() => {
    const ranked = columns
      .map(c => ({ c, v: colAnnual[c.id] || 0 }))
      .filter(x => x.v > 0)
      .sort((a, b) => b.v - a.v);
    return ranked[0] || null;
  }, [columns, colAnnual]);

  const kpiRanking = useMemo(
    () => kpis
      .map(k => ({ k, v: kpiAnnual(k.colIds) }))
      .filter((x): x is { k: KpiCell; v: number } => x.v !== null)
      .sort((a, b) => a.v - b.v),
    [kpis, kpiAnnual],
  );
  const bestKpi = kpiRanking[0] || null;
  const worstKpi = kpiRanking.length > 1 ? kpiRanking[kpiRanking.length - 1] : null;

  const chartCols = useMemo(() => columns.filter(c => (colAnnual[c.id] || 0) > 0), [columns, colAnnual]);
  const donutSlices: Slice[] = chartCols.map(c => ({ label: colName(c), value: colAnnual[c.id], color: colorOf[c.id] }));
  const stackSeries: Slice[][] = MONTHS.map(m =>
    chartCols.map(c => ({ label: colName(c), value: cellKwh(m, c.id), color: colorOf[c.id] })),
  );
  const kpiChartData = kpis.map(k => MONTHS.map((_, mi) => kpiMonth(mi, k.colIds)));

  const coverageClass = (pct: number | null): string => {
    if (pct === null) return 'text-slate-500';
    if (pct >= 95 && pct <= 105) return 'text-emerald-300';
    if (pct >= 80 && pct <= 120) return 'text-amber-300';
    return 'text-rose-300';
  };

  /* ---------------- Export / print ---------------- */
  const buildReportHtml = (isPrint: boolean): string => {
    const border = 'border:1px solid #000;';
    const th = (txt: string, bg: string, o: { cs?: number; rs?: number; size?: number } = {}) =>
      `<th${o.cs ? ` colspan="${o.cs}"` : ''}${o.rs ? ` rowspan="${o.rs}"` : ''} style="${border}padding:4px;background-color:${bg};text-align:center;font-size:${o.size ?? 10}px;">${esc(txt)}</th>`;
    const td = (txt: string, o: { bold?: boolean; bg?: string; left?: boolean } = {}) =>
      `<td style="${border}padding:4px;font-size:10px;text-align:${o.left ? 'left' : 'right'};${o.bold ? 'font-weight:bold;' : ''}${o.bg ? `background-color:${o.bg};` : ''}">${esc(txt)}</td>`;

    const hasAdmin = groups.admin.length > 0;
    const row1 =
      `<tr>${th('Month', '#f3f4f6', { rs: 3 })}` +
      (hasAdmin ? th(GROUP_META.admin.label.toUpperCase(), GROUP_META.admin.print, { cs: groups.admin.length + 1, size: 11 }) : '') +
      (groups.support.length ? th(GROUP_META.support.label.toUpperCase(), GROUP_META.support.print, { cs: groups.support.length, size: 11 }) : '') +
      (groups.production.length ? th(GROUP_META.production.label.toUpperCase(), GROUP_META.production.print, { cs: groups.production.length * 2, size: 11 }) : '') +
      th('ELECTRICITY RECONCILIATION', '#ede9fe', { cs: 4, size: 11 }) +
      th('Remarks', '#f3f4f6', { rs: 3 }) +
      '</tr>';

    const row2 =
      '<tr>' +
      cells.map(cell => cell.kind === 'process'
        ? th(colName(cell.col), GROUP_META[cell.col.group].print, { size: 10 })
        : th(cell.kpi.label, '#ecfeff', { rs: 2, size: 9 })).join('') +
      th('Sub Total (kWh)', '#ede9fe', { rs: 2 }) +
      th('Total Electricity Consumption (PE + Generated + Solar) (kWh)', '#ede9fe', { rs: 2, size: 9 }) +
      th('Metered Coverage (%)', '#ede9fe', { rs: 2 }) +
      th('Unaccounted / Loss (kWh)', '#ede9fe', { rs: 2 }) +
      '</tr>';

    const row3 =
      '<tr>' +
      cells.filter(c => c.kind === 'process').map(cell =>
        th((cell as { kind: 'process'; col: ProcessColumn }).col.meter || '—', '#ffffff', { size: 9 })).join('') +
      '</tr>';

    let body = '';
    MONTHS.forEach((m, mi) => {
      const cov = monthFactory[mi] > 0 ? (monthSub[mi] / monthFactory[mi]) * 100 : null;
      body += `<tr>${td(m, { bold: true, left: true })}`;
      cells.forEach(cell => {
        if (cell.kind === 'process') body += td(values[m]?.[cell.col.id] ?? '');
        else body += td(fmtKpi(kpiMonth(mi, cell.kpi.colIds)), { bg: '#ecfeff' });
      });
      body += td(fmt(monthSub[mi]), { bold: true, bg: '#f5f3ff' });
      body += td(monthFactory[mi] > 0 ? fmt(monthFactory[mi]) : 'N/A', { bold: true, bg: '#f5f3ff' });
      body += td(fmtPct(cov), { bg: '#f5f3ff' });
      body += td(monthFactory[mi] > 0 ? fmt(monthFactory[mi] - monthSub[mi]) : 'N/A', { bg: '#f5f3ff' });
      body += td(remarks[m] || '', { left: true });
      body += '</tr>';
    });

    let foot = `<tr style="background-color:#e5e7eb;font-weight:bold;">${td('Annual Total / Avg', { bold: true, left: true })}`;
    cells.forEach(cell => {
      if (cell.kind === 'process') foot += td(fmt(colAnnual[cell.col.id] || 0), { bold: true });
      else foot += td(fmtKpi(kpiAnnual(cell.kpi.colIds)), { bold: true, bg: '#ecfeff' });
    });
    foot += td(fmt(totalMetered), { bold: true });
    foot += td(totalFactory > 0 ? fmt(totalFactory) : 'N/A', { bold: true });
    foot += td(fmtPct(coverage), { bold: true });
    foot += td(unaccounted !== null ? fmt(unaccounted) : 'N/A', { bold: true });
    foot += td('—', { left: true });
    foot += '</tr>';

    const letterhead = `
      <table style="width:100%;border:none;border-collapse:collapse;margin-bottom:10px;">
        <tr>
          <td style="border:none;width:260px;text-align:left;vertical-align:top;">
            <img src="${window.location.origin}/epyllion-logo.png" alt="Epyllion" height="78" style="height:78px;width:auto;max-width:250px;object-fit:contain;" onerror="this.style.display='none'" />
          </td>
          <td style="border:none;text-align:center;">
            <h1 style="color:#065f46;margin:0;font-size:24px;">Epyllion Group</h1>
            <h2 style="margin:5px 0;font-size:18px;">${esc(unitInfo.fullName)}</h2>
            <p style="margin:0;font-size:12px;color:#555;">${esc(unitInfo.address)}</p>
            <p style="margin:8px 0 2px 0;font-size:14px;font-weight:bold;">Process Wise Electricity Breakdown</p>
            <p style="margin:0;font-size:12px;font-weight:bold;color:#065f46;">Reporting Year: ${esc(safeYear)}</p>
          </td>
          <td style="border:none;width:260px;"></td>
        </tr>
      </table>`;

    const signatories = resolveUnitSignatoryProfile(safeUnit, 'Operations & Production', selectedPrintProfileId);
    const sigCell = (label: string, person: { name: string; designation: string; signatureUrl: string }) =>
      `<td style="border:none;width:30%;text-align:center;padding-top:0;">${person.signatureUrl ? `<img src="${esc(person.signatureUrl)}" alt="" style="display:block;max-height:42px;max-width:130px;margin:0 auto 4px;object-fit:contain;"/>` : '<div style="height:46px;"></div>'}<div style="border-top:1px solid #333;padding-top:6px;font-size:11px;font-weight:bold;">${label}</div><div style="font-size:10px;">${esc(person.name)}</div><div style="font-size:9px;color:#555;">${esc(person.designation)}</div></td>`;
    const signature = `
      <table style="width:100%;border:none;border-collapse:collapse;margin-top:70px;page-break-inside:avoid;">
        <tr>${sigCell('Prepared By', signatories.preparedBy)}<td style="border:none;width:5%;"></td>${sigCell('Checked By', signatories.checkedBy)}<td style="border:none;width:5%;"></td>${sigCell('Approved By', signatories.approvedBy)}</tr>
      </table>`;

    return `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>Process Wise Electricity Breakdown - ${esc(safeUnit)} ${esc(safeYear)}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; }
          table.data { border-collapse: collapse; width: 100%; }
          ${isPrint ? `@media print {
            @page { size: A4 landscape; margin: 8mm; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 0; }
          }` : ''}
        </style>
      </head>
      <body>
        ${letterhead}
        <table class="data">
          <thead>${row1}${row2}${row3}</thead>
          <tbody>${body}</tbody>
          <tfoot>${foot}</tfoot>
        </table>
        <p style="font-size:10px;color:#555;margin-top:8px;">
          KPI = process kWh ÷ shipment production (Pcs) from Production &amp; Operations. Total Electricity = Purchased Grid + Generated + Solar. N/A = no production or no metered consumption.
        </p>
        ${signature}
      </body>
      </html>`;
  };

  const handleExport = () => {
    const html = buildReportHtml(false);
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Process_Wise_Electricity_Breakdown_${safeUnit}_${safeYear}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    const html = buildReportHtml(true);
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Please allow pop-ups to print the report.');
      return;
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 500);
  };

  /* ---------------- Render ---------------- */
  const thBase = 'border-b border-r border-white/10 px-2 py-2 text-center align-middle';
  const tdBase = 'border-b border-r border-white/10 px-1.5 py-1';
  const locked = !isEditing || isViewer;

  const statCard = (icon: React.ReactNode, title: string, value: string, sub: string, tone: string) => (
    <div className={`${GLASS} p-4`}>
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
        {title}
      </div>
      <div className="mt-3 truncate text-2xl font-bold text-white">{value}</div>
      <div className="mt-1 truncate text-xs text-slate-400">{sub}</div>
    </div>
  );

  return (
    <div {...gridHandlers} className="mx-auto w-full max-w-[96vw] space-y-5 text-slate-100">
      {/* Header */}
      <div className={`${GLASS} p-5`}>
        <div className="flex flex-col items-start justify-between gap-4 xl:flex-row xl:items-center">
          <div>
            <h1 className="text-2xl font-bold text-white">Process Wise Electricity Breakdown</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-sm text-slate-400">{unitInfo.fullName}</p>
              <span className="inline-flex items-center rounded border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-200">
                Reporting Year: {safeYear}
              </span>
              <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${
                locked ? 'border-white/15 bg-white/5 text-slate-300' : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              }`}>
                {locked ? <Lock size={12} /> : <Pencil size={12} />}
                {isViewer ? 'Read-only' : locked ? 'Locked' : 'Editing'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isViewer && (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  disabled={isEditing}
                  className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Pencil size={16} /> Edit
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!isEditing}
                  className="flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Save size={16} /> Save Data ({safeYear})
                </button>
              </>
            )}
            {isSaved && (
              <span className="flex items-center gap-1 text-sm font-medium text-emerald-300">
                <CheckCircle2 size={16} /> Saved
              </span>
            )}
            <InventorySaveStatus status={status} error={error} gridError={gridError} />
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
            >
              <FileSpreadsheet size={16} /> Download Excel (.xls)
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:bg-white/10"
            >
              <Printer size={16} /> Print / Save PDF
            </button>
            {printProfiles.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                Print signatories
                <select value={selectedPrintProfileId || resolveUnitSignatoryProfile(safeUnit, 'Operations & Production').id}
                  onChange={e => setSelectedPrintProfileId(e.target.value)}
                  className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-xs text-slate-100">
                  {printProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>

        {isViewer && (
          <div className="mt-4 flex items-center gap-2 rounded-md border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            <AlertCircle size={16} /> You are viewing this data in read-only mode. Contact an admin for edit access.
          </div>
        )}

        {/* Live link status */}
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            linked.pcsFound ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-100' : 'border-amber-400/30 bg-amber-500/10 text-amber-100'
          }`}>
            {linked.pcsFound ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <AlertCircle size={14} className="mt-0.5 shrink-0" />}
            <span>
              {linked.loading
                ? 'Loading Shipment Production (Pcs)…'
                : linked.pcsFound
                  ? `Shipment Production linked live from Production & Operations — ${fmt0(totalPcs)} Pcs for ${safeYear}.`
                  : 'No Shipment Production (Pcs) found. Enter it in Production & Operations — KPI columns show N/A until then.'}
            </span>
          </div>
          <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            linked.elecFound ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-100' : 'border-amber-400/30 bg-amber-500/10 text-amber-100'
          }`}>
            {linked.elecFound ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <AlertCircle size={14} className="mt-0.5 shrink-0" />}
            <span>
              {linked.loading
                ? 'Loading total factory electricity…'
                : linked.elecFound
                  ? `Total electricity synced from Purchase Electricity & Solar — ${fmt0(totalFactory)} kWh (Grid + Generated + Solar).`
                  : 'No Purchase / Solar / Generated electricity found. Coverage and loss stay N/A until it is entered.'}
            </span>
          </div>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCard(
          <Zap size={15} />, 'Total Process Metered (kWh)', fmt0(totalMetered),
          totalFactory > 0 ? `of ${fmt0(totalFactory)} kWh factory electricity` : 'Factory total not linked yet',
          'bg-emerald-500/20 text-emerald-300',
        )}
        {statCard(
          <Gauge size={15} />, 'Meter Coverage', fmtPct(coverage),
          unaccounted !== null
            ? unaccounted >= 0
              ? `${fmt0(unaccounted)} kWh unaccounted / distribution loss`
              : `${fmt0(Math.abs(unaccounted))} kWh metered above factory total — check meters`
            : 'Sub-Total ÷ Total Factory Electricity',
          'bg-sky-500/20 text-sky-300',
        )}
        {statCard(
          <Factory size={15} />, 'Highest Consuming Process',
          topProcess ? colName(topProcess.c) : 'N/A',
          topProcess && totalMetered > 0
            ? `${fmt0(topProcess.v)} kWh · ${((topProcess.v / totalMetered) * 100).toFixed(1)}% of metered`
            : 'Enter process kWh to rank',
          'bg-amber-500/20 text-amber-300',
        )}
        {statCard(
          <TrendingDown size={15} />, 'Best Process Intensity (kWh/Pcs)',
          bestKpi ? bestKpi.v.toFixed(5) : 'N/A',
          bestKpi
            ? `${bestKpi.k.shortName}${worstKpi ? ` · highest: ${worstKpi.k.shortName} ${worstKpi.v.toFixed(5)}` : ''}`
            : 'Needs process kWh and shipment Pcs',
          'bg-violet-500/20 text-violet-300',
        )}
      </div>

      {/* Column manager */}
      {!isViewer && (
        <div className={`${GLASS} flex flex-wrap items-center gap-3 px-4 py-3 text-sm`}>
          <span className="font-semibold text-slate-200">Process columns</span>
          <select
            value={newGroup}
            onChange={e => setNewGroup(e.target.value as ProcessGroup)}
            disabled={!isEditing}
            className="rounded-md border border-white/10 bg-slate-950/70 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-emerald-400 disabled:opacity-40"
          >
            {(Object.keys(GROUP_META) as ProcessGroup[]).map(g => (
              <option key={g} value={g}>{GROUP_META[g].option}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={addColumn}
            disabled={!isEditing}
            className="flex items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={14} /> Add Process Column
          </button>
          <span className="text-xs text-slate-400">
            {isEditing
              ? 'Click a process or meter name in the table header to rename it. Custom columns can be deleted (Knitting, Dyeing, Washing, Printing, Embroidery…).'
              : 'Press Edit to rename processes, map sub-meters, add columns or enter kWh.'}
          </span>
        </div>
      )}

      {/* Matrix */}
      <div className={`${GLASS} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th
                  rowSpan={3}
                  className={`${thBase} sticky left-0 z-30 w-28 min-w-[112px] bg-slate-900 text-xs font-bold text-slate-200`}
                >
                  Month
                </th>
                {groups.admin.length > 0 && (
                  <th colSpan={groups.admin.length + 1} className={`${thBase} text-xs font-bold uppercase tracking-wide ${GROUP_META.admin.band}`}>
                    {GROUP_META.admin.label}
                  </th>
                )}
                {groups.support.length > 0 && (
                  <th colSpan={groups.support.length} className={`${thBase} text-xs font-bold uppercase tracking-wide ${GROUP_META.support.band}`}>
                    {GROUP_META.support.label}
                  </th>
                )}
                {groups.production.length > 0 && (
                  <th colSpan={groups.production.length * 2} className={`${thBase} text-xs font-bold uppercase tracking-wide ${GROUP_META.production.band}`}>
                    {GROUP_META.production.label}
                  </th>
                )}
                <th colSpan={4} className={`${thBase} bg-violet-500/20 text-xs font-bold uppercase tracking-wide text-violet-200`}>
                  Electricity Reconciliation
                </th>
                <th rowSpan={3} className={`${thBase} min-w-[200px] border-r-0 bg-slate-800/70 text-xs font-bold text-slate-200`}>
                  Remarks
                </th>
              </tr>

              {/* Row 2 — process names / KPI + reconciliation titles */}
              <tr>
                {cells.map(cell => cell.kind === 'process' ? (
                  <th key={cell.col.id} className={`${thBase} min-w-[140px] ${GROUP_META[cell.col.group].sub}`}>
                    <div className="flex items-center gap-1">
                      {isEditing ? (
                        <input
                          type="text"
                          value={cell.col.name}
                          onChange={e => updateColumn(cell.col.id, { name: e.target.value })}
                          placeholder="Process name"
                          title="Click to edit process name"
                          className={HEADER_INPUT}
                        />
                      ) : (
                        <span className="w-full text-xs font-bold leading-tight">{colName(cell.col)}</span>
                      )}
                      {isEditing && cell.col.custom && (
                        <button
                          type="button"
                          onClick={() => removeColumn(cell.col.id)}
                          title="Delete this process column"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-rose-400/40 bg-rose-500/10 text-rose-300 transition hover:bg-rose-500/25"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </th>
                ) : (
                  <th key={cell.kpi.id} rowSpan={2} className={`${thBase} min-w-[118px] bg-cyan-500/10 text-[11px] font-semibold leading-tight text-cyan-100`}>
                    {cell.kpi.label}
                  </th>
                ))}
                <th rowSpan={2} className={`${thBase} min-w-[110px] bg-violet-500/10 text-[11px] font-semibold text-violet-100`}>Sub Total (kWh)</th>
                <th rowSpan={2} className={`${thBase} min-w-[170px] bg-violet-500/10 text-[11px] font-semibold leading-tight text-violet-100`}>
                  Total Electricity Consumption (PE + Generated + Solar) (kWh)
                </th>
                <th rowSpan={2} className={`${thBase} min-w-[96px] bg-violet-500/10 text-[11px] font-semibold leading-tight text-violet-100`}>Metered Coverage (%)</th>
                <th rowSpan={2} className={`${thBase} min-w-[118px] bg-violet-500/10 text-[11px] font-semibold leading-tight text-violet-100`}>Unaccounted / Loss (kWh)</th>
              </tr>

              {/* Row 3 — meter name / no. */}
              <tr>
                {cells.filter(c => c.kind === 'process').map(cell => {
                  const col = (cell as { kind: 'process'; col: ProcessColumn }).col;
                  return (
                    <th key={col.id} className={`${thBase} ${GROUP_META[col.group].sub} font-normal`}>
                      {isEditing ? (
                        <input
                          type="text"
                          value={col.meter}
                          onChange={e => updateColumn(col.id, { meter: e.target.value })}
                          placeholder="Meter Name / Meter No."
                          title="Meter Name / Meter No."
                          className={`${HEADER_INPUT} text-[11px]`}
                        />
                      ) : (
                        <span className="block text-[11px] italic text-slate-300">{col.meter || 'Meter Name / No. —'}</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {MONTHS.map((m, mi) => {
                const cov = monthFactory[mi] > 0 ? (monthSub[mi] / monthFactory[mi]) * 100 : null;
                return (
                  <tr key={m} className="transition-colors hover:bg-white/[0.03]">
                    <td className={`${tdBase} sticky left-0 z-20 bg-slate-900 px-3 text-xs font-bold text-slate-100`}>{m}</td>
                    {cells.map(cell => cell.kind === 'process' ? (
                      <td key={cell.col.id} className={`${tdBase} ${GROUP_META[cell.col.group].tint}`}>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={values[m]?.[cell.col.id] ?? ''}
                          onChange={e => setCell(m, cell.col.id, e.target.value)}
                          disabled={locked}
                          placeholder="0"
                          className={`${INPUT_BASE} text-right`}
                        />
                      </td>
                    ) : (
                      <td key={cell.kpi.id} className={`${tdBase} bg-cyan-500/[0.06] text-right font-mono text-xs font-semibold ${
                        kpiMonth(mi, cell.kpi.colIds) === null ? 'text-slate-500' : 'text-cyan-200'
                      }`}>
                        {fmtKpi(kpiMonth(mi, cell.kpi.colIds))}
                      </td>
                    ))}
                    <td className={`${tdBase} bg-violet-500/[0.07] text-right text-xs font-bold text-violet-100`}>{fmt(monthSub[mi])}</td>
                    <td className={`${tdBase} bg-violet-500/[0.07] text-right text-xs font-bold ${monthFactory[mi] > 0 ? 'text-violet-100' : 'text-slate-500'}`}>
                      {monthFactory[mi] > 0 ? fmt(monthFactory[mi]) : 'N/A'}
                    </td>
                    <td className={`${tdBase} bg-violet-500/[0.07] text-right text-xs font-bold ${coverageClass(cov)}`}>{fmtPct(cov)}</td>
                    <td className={`${tdBase} bg-violet-500/[0.07] text-right text-xs ${
                      monthFactory[mi] > 0 && monthFactory[mi] - monthSub[mi] < 0 ? 'font-semibold text-rose-300' : 'text-slate-200'
                    }`}>
                      {monthFactory[mi] > 0 ? fmt(monthFactory[mi] - monthSub[mi]) : 'N/A'}
                    </td>
                    <td className={`${tdBase} border-r-0`}>
                      <input
                        type="text"
                        value={remarks[m] ?? ''}
                        onChange={e => setRemark(m, e.target.value)}
                        disabled={locked}
                        placeholder="Remarks"
                        className={`${INPUT_BASE} text-left`}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="bg-slate-800/80">
                <td className={`${tdBase} sticky left-0 z-20 bg-slate-800 px-3 text-xs font-bold text-white`}>Annual Total / Avg</td>
                {cells.map(cell => cell.kind === 'process' ? (
                  <td key={cell.col.id} className={`${tdBase} text-right text-xs font-bold text-emerald-200`}>{fmt(colAnnual[cell.col.id] || 0)}</td>
                ) : (
                  <td key={cell.kpi.id} className={`${tdBase} text-right font-mono text-xs font-bold text-cyan-200`}>{fmtKpi(kpiAnnual(cell.kpi.colIds))}</td>
                ))}
                <td className={`${tdBase} text-right text-xs font-bold text-violet-100`}>{fmt(totalMetered)}</td>
                <td className={`${tdBase} text-right text-xs font-bold text-violet-100`}>{totalFactory > 0 ? fmt(totalFactory) : 'N/A'}</td>
                <td className={`${tdBase} text-right text-xs font-bold ${coverageClass(coverage)}`}>{fmtPct(coverage)}</td>
                <td className={`${tdBase} text-right text-xs font-bold text-violet-100`}>{unaccounted !== null ? fmt(unaccounted) : 'N/A'}</td>
                <td className={`${tdBase} border-r-0 text-xs text-slate-400`}>KPI avg = Σ kWh ÷ Σ Pcs</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-5 xl:grid-cols-3">
        <div className={`${GLASS} p-5`}>
          <h2 className="mb-1 text-base font-bold text-white">Process Share of Electricity</h2>
          <p className="mb-4 text-xs text-slate-400">Annual share of metered kWh by process</p>
          {donutSlices.length > 0 ? (
            <DonutChart slices={donutSlices} total={totalMetered} />
          ) : (
            <div className="flex h-48 items-center justify-center text-sm text-slate-500">Enter process kWh to see the share chart.</div>
          )}
        </div>

        <div className={`${GLASS} p-5 xl:col-span-2`}>
          <h2 className="mb-1 text-base font-bold text-white">Monthly Process-Wise Electricity (kWh)</h2>
          <p className="mb-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
            {chartCols.length > 0
              ? chartCols.map(c => (
                <span key={c.id} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm" style={{ background: colorOf[c.id] }} />
                  {colName(c)}
                </span>
              ))
              : 'Stacked by process, January – December'}
          </p>
          {chartCols.length > 0 ? (
            <StackedBarChart
              series={stackSeries}
              labels={MONTH_SHORT}
              seriesNames={chartCols.map(colName)}
              colors={chartCols.map(c => colorOf[c.id])}
            />
          ) : (
            <div className="flex h-48 items-center justify-center text-sm text-slate-500">Enter process kWh to see the monthly stacked chart.</div>
          )}
        </div>

        <div className={`${GLASS} p-5 xl:col-span-3`}>
          <h2 className="mb-1 text-base font-bold text-white">Process KPI Trend (kWh / Pcs)</h2>
          <p className="mb-4 text-xs text-slate-400">Monthly electricity intensity per shipped piece — click a legend chip to show or hide a line</p>
          {kpiChartData.some(series => series.some(v => v !== null)) ? (
            <KpiLineChart kpis={kpis} data={kpiChartData} />
          ) : (
            <div className="flex h-48 items-center justify-center text-center text-sm text-slate-500">
              KPI trend appears once process kWh and shipment production (Pcs) are both available.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}