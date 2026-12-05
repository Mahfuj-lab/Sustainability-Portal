import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Target, TrendingUp, Lock, Unlock, Plus, Trash2, Printer, FileSpreadsheet, RefreshCw, Users, Factory, Calculator, BarChart3,
} from 'lucide-react';
import type { InventoryRestGet, InventoryRestSet } from '../utils/inventoryDataEntry';
import { UNIT_DIRECTORY } from '../utils/unitDirectory';
import {
  MONTHS, YEARS, UNIT_NAMES, UNIT_CODES, RESOURCES, getResource, GHG_SCOPES, WATER_SOURCES, WASTE_TYPES, NONHAZ_ITEMS, HAZ_ITEMS,
  DISPOSAL_METHODS, DEFAULT_PROCESSES, PLAN_STATUSES, DEFAULT_FACTORS, MODULE_LABELS,
  loadBundle, buildSeries, withOverrides, baselineSummary, assess, yearlyReview, manpowerAverage, denominatorOf, denomLabel,
  fmt, fmtPct, fin, num, addYearsISO, yearsBetweenISO,
} from './bte/engine';
import type { Bundle, Mode, Selection, Customs, Factors, YearSeries } from './bte/engine';
import { MonthlyChart, TrajectoryChart, DonutChart } from './bte/charts';
import { getUnitSignatoryProfiles, resolveUnitSignatoryProfile } from './SettingsPanel';

// ============================================================
// TYPES
// ============================================================
interface Props {
  activeSubModule: string; selectedUnit: string; unitFullName: string; selectedYear: string; userRole: string;
  restGet?: InventoryRestGet; restSet?: InventoryRestSet;
}
interface Member { id: string; name: string; designation: string; department: string; contact: string }
interface PlanRow {
  id: string; action: string; section: string; description: string; findings: string; proposed: string; responsible: string;
  startDate: string; targetPct: string; implDate: string; status: string; remarks: string;
}
interface Profile {
  factoryName: string; address: string; type: string; manpower: string; processes: string[]; customProcesses: string[];
  advisory: Member[]; implementation: Member[];
}
interface Config {
  targetName: string; reviewFrequency: string; ltPct: string; duration: string; startDate: string; endDate: string;
  shortTermStartYear: string; shortTermEndYear: string; shortTermStartDate: string; shortTermEndDate: string;
  plan: PlanRow[]; ovActual: (number | null)[]; ovDenom: (number | null)[]; customs: Customs;
}

const COLLECTION = 'esg_data'; // change here if your Firestore rules expect another collection
const uid = () => Math.random().toString(36).slice(2, 9);
const blankMember = (): Member => ({ id: uid(), name: '', designation: '', department: '', contact: '' });
const blankPlan = (): PlanRow => ({ id: uid(), action: '', section: '', description: '', findings: '', proposed: '', responsible: '', startDate: '', targetPct: '', implDate: '', status: 'In progress', remarks: '' });
const STATUS_COLORS: Record<string, string> = {
  Implemented: '#34d399', 'Partially Implemented': '#22d3ee', 'In progress': '#fbbf24', 'Continuous Practice': '#a78bfa', 'Non implemented': '#fb7185',
};
const inputCls = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-gray-50 disabled:text-gray-500';
const cellInput = 'w-full min-w-[110px] rounded border border-gray-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-gray-50';
const th = 'px-2 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-gray-600 bg-gray-50 border-b border-gray-200 whitespace-nowrap';
const td = 'px-2 py-1.5 text-xs text-gray-800 border-b border-gray-100 align-top';

const defaultSelection = (): Selection => ({
  resource: 'elec', unitOpt: 'kWh', category: 'Production', wasteType: 'All Waste', wasteItem: 'All Items',
  ghgScope: 'total', waterSource: 'All Sources', disposal: 'Recycled / Reused', denom: 'Pcs', productionBasis: 'shipment',
});
const defaultConfig = (baseYear: number, name: string): Config => ({
  targetName: name, reviewFrequency: 'Annual', ltPct: '5', duration: '5',
  startDate: `${baseYear + 1}-01-01`, endDate: addYearsISO(`${baseYear + 1}-01-01`, 5),
  shortTermStartYear: String(baseYear + 1), shortTermEndYear: String(baseYear + 1),
  shortTermStartDate: `${baseYear + 1}-01-01`, shortTermEndDate: `${baseYear + 1}-12-31`,
  plan: [blankPlan()], ovActual: Array(12).fill(null), ovDenom: Array(12).fill(null),
  customs: { sources: [], wasteNon: [], wasteHaz: [] },
});

const safeKey = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '-');
const readLS = (k: string) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { return null; } };
const writeLS = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } };

// ============================================================
// SMALL UI PIECES
// ============================================================
const Field: React.FC<{ label: string; children: React.ReactNode; hint?: string }> = ({ label, children, hint }) => (
  <label className="block">
    <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-[10px] text-gray-400 mt-0.5">{hint}</span>}
  </label>
);
const Card: React.FC<{ icon: React.ReactNode; title: string; badge?: React.ReactNode; children: React.ReactNode }> = ({ icon, title, badge, children }) => (
  <section className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
    <header className="flex items-center justify-between gap-3 px-5 py-3 border-b border-gray-100 bg-gradient-to-r from-emerald-50/70 to-cyan-50/50">
      <h3 className="flex items-center gap-2 text-sm font-bold text-gray-800"><span className="text-emerald-600">{icon}</span>{title}</h3>
      {badge}
    </header>
    <div className="p-5">{children}</div>
  </section>
);
const Sel: React.FC<{ value: string; onChange: (v: string) => void; options: string[]; disabled?: boolean }> = ({ value, onChange, options, disabled }) => (
  <select className={inputCls} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
    {options.map(o => <option key={o} value={o}>{o}</option>)}
  </select>
);
const devCls = (v: number | null) => (v === null ? 'text-gray-400' : v <= 0 ? 'bg-emerald-50 text-emerald-700 font-semibold' : 'bg-red-50 text-red-700 font-semibold');

// ============================================================
// MAIN COMPONENT
// ============================================================
const BaselineTargetEvaluation: React.FC<Props> = ({ activeSubModule, selectedUnit, unitFullName, userRole, restGet, restSet }) => {
  const isGroup = !UNIT_CODES.includes(selectedUnit);
  const [pageEditing, setPageEditing] = useState(false);
  const roleCanEdit = userRole !== 'viewer';
  const canEdit = roleCanEdit && pageEditing;
  const isSuper = userRole === 'super_admin';

  // ---------- control bar state ----------
  const [unit, setUnit] = useState(isGroup ? UNIT_CODES[0] : selectedUnit);
  const [assessYear, setAssessYear] = useState(2025);
  const [baseYear, setBaseYear] = useState(2024);
  const [mode, setMode] = useState<Mode>(activeSubModule === 'bte_absolute' ? 'Absolute' : 'Normalized');
  const [sel, setSel] = useState<Selection>(defaultSelection());
  useEffect(() => { setMode(activeSubModule === 'bte_absolute' ? 'Absolute' : 'Normalized'); }, [activeSubModule]);
  useEffect(() => { if (!isGroup) setUnit(selectedUnit); }, [selectedUnit, isGroup]);

  const def = getResource(sel.resource);
  const patch = (p: Partial<Selection>) => setSel(s => ({ ...s, ...p }));
  const changeResource = (id: string) => {
    const r = RESOURCES.find(x => x.id === id)!;
    patch({ resource: r.id, unitOpt: r.units[0], wasteItem: 'All Items', waterSource: 'All Sources', processId: undefined });
  };
  const denomKind = denominatorOf(sel);
  const unitLabel = sel.unitOpt;
  const kpiUnit = mode === 'Normalized' ? `${unitLabel}/${denomLabel(denomKind)}` : unitLabel;

  // ---------- inventory bundles (live) ----------
  const [bundles, setBundles] = useState<Record<number, Bundle>>({});
  const [tick, setTick] = useState(0);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState('');
  const [factors, setFactors] = useState<Factors>(DEFAULT_FACTORS);
  const processOptions = useMemo<Array<{ id: string; name: string }>>(() => {
    const options = new Map<string, { id: string; name: string }>();
    [bundles[baseYear]?.processElectricity, bundles[assessYear]?.processElectricity].forEach(raw => {
      if (!Array.isArray(raw?.columns)) return;
      raw.columns.forEach((column: any) => {
        if (column && typeof column.id === 'string') options.set(column.id, { id: column.id, name: String(column.name || column.id) });
      });
    });
    DEFAULT_PROCESSES.forEach(name => {
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      if (!options.has(id)) options.set(id, { id, name });
    });
    return [...options.values()];
  }, [bundles, baseYear, assessYear]);
  useEffect(() => {
    if (sel.resource !== 'process_electricity' || processOptions.length === 0) return;
    if (!processOptions.some(option => option.id === sel.processId)) patch({ processId: processOptions[0].id });
  }, [sel.resource, sel.processId, processOptions]);

  useEffect(() => {
    let t: number | undefined;
    const refresh = () => setTick(x => x + 1);
    const onChanged = () => { window.clearTimeout(t); t = window.setTimeout(refresh, 3500); }; // wait for the 2s Firestore debounce
    window.addEventListener('inventory-data-changed', onChanged);
    window.addEventListener('storage', onChanged);
    const iv = window.setInterval(refresh, 60000);
    return () => { window.removeEventListener('inventory-data-changed', onChanged); window.removeEventListener('storage', onChanged); window.clearInterval(iv); window.clearTimeout(t); };
  }, []);

  useEffect(() => {
    if (!restGet) return;
    restGet('settings/emission_factors').then(d => {
      if (!d) return;
      const src = d[String(baseYear)] && typeof d[String(baseYear)] === 'object' ? d[String(baseYear)] : d;
      const next = { ...DEFAULT_FACTORS };
      (Object.keys(DEFAULT_FACTORS) as (keyof Factors)[]).forEach(k => { const v = num(src[k]); if (v > 0) next[k] = v; });
      setFactors(next);
    }).catch(() => undefined);
  }, [restGet, baseYear]);

  // ---------- profile (factory info + teams) ----------
  const profileKey = `bte_profile_${safeKey(unit)}`;
  const unitInfo = UNIT_DIRECTORY[unit];
  const defaultFactoryName = unitInfo?.fullName || UNIT_NAMES[unit] || unitFullName;
  const defaultFactoryAddress = unitInfo?.address || '';
  const defaultFactoryProcesses = unitInfo?.processes || DEFAULT_PROCESSES;
  const [profile, setProfile] = useState<Profile>({
    factoryName: defaultFactoryName, address: defaultFactoryAddress, type: '', manpower: '', processes: defaultFactoryProcesses, customProcesses: [], advisory: [blankMember()], implementation: [blankMember()],
  });
  const [profileLoaded, setProfileLoaded] = useState(false);
  useEffect(() => {
    let off = false; setProfileLoaded(false);
    (async () => {
      let doc: any = null;
      try { doc = restGet ? (await restGet(`${COLLECTION}/${profileKey}`))?.config : null; } catch { /* fall back */ }
      doc = doc || readLS(profileKey);
      if (off) return;
      setProfile({
        type: '', manpower: '',
        customProcesses: [],
        advisory: [blankMember()], implementation: [blankMember()],
        ...(doc || {}),
        factoryName: doc?.factoryName || defaultFactoryName,
        address: doc?.address || defaultFactoryAddress,
        processes: Array.isArray(doc?.processes) && doc.processes.length ? doc.processes : defaultFactoryProcesses,
      });
      setProfileLoaded(true);
    })();
    return () => { off = true; };
  }, [unit, profileKey, restGet, defaultFactoryName, defaultFactoryAddress, defaultFactoryProcesses]);

  // ---------- target config (per unit/base-year/resource/selection/mode) ----------
  const targetKey = safeKey(`bte_${unit}_${baseYear}_${mode}_${sel.resource}_${sel.category}_${sel.ghgScope}_${sel.waterSource}_${sel.wasteType}_${sel.wasteItem}_${sel.disposal}_${sel.denom}_${sel.productionBasis}_${sel.unitOpt}${sel.resource === 'process_electricity' ? `_${sel.processId || 'unselected'}` : ''}`);
  const ghgScopeLabel = GHG_SCOPES.find(scope => scope.value === sel.ghgScope)?.label;
  const autoName = `${sel.resource === 'ghg' ? `${ghgScopeLabel} ` : def.usesCategory ? `${sel.category} ` : ''}${def.label} ${mode === 'Normalized' ? 'Intensity' : 'Absolute'} Reduction Target`;
  const [cfg, setCfg] = useState<Config>(defaultConfig(baseYear, autoName));
  const [cfgLoaded, setCfgLoaded] = useState(false);
  const [saveState, setSaveState] = useState('');
  useEffect(() => {
    const onEditingChange = (event: Event) => {
      setPageEditing((event as CustomEvent<boolean>).detail === true);
    };
    window.addEventListener('portal-page-editing-changed', onEditingChange);
    return () => window.removeEventListener('portal-page-editing-changed', onEditingChange);
  }, []);
  const reviewStartYear = Number(cfg.shortTermStartYear) || baseYear + 1;
  const reviewEndYear = Number(cfg.shortTermEndYear) || reviewStartYear;
  const reviewYears = useMemo(
    () => [...new Set([
      baseYear,
      ...Array.from(
        { length: Math.max(0, reviewEndYear - reviewStartYear + 1) },
        (_, k) => reviewStartYear + k,
      ),
    ])].sort((a, b) => a - b),
    [baseYear, reviewStartYear, reviewEndYear],
  );
  const inventoryYears = useMemo(() => [...new Set([baseYear, assessYear, ...reviewYears])], [baseYear, assessYear, reviewYears]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setInventoryError('');
    const loadYears = async () => {
      try {
        const res = await Promise.all(inventoryYears.map(async year => [year, await loadBundle(unit, year, restGet)] as const));
        if (cancelled) return;
        setBundles(Object.fromEntries(res));
        setSyncedAt(new Date());
      } catch (error) {
        if (cancelled) return;
        console.error(`Failed to load inventory for ${unit} (${inventoryYears.join(', ')})`, error);
        setInventoryError(error instanceof Error ? error.message : String(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadYears();
    return () => { cancelled = true; };
  }, [unit, inventoryYears, restGet, tick]);
  useEffect(() => {
    let off = false; setCfgLoaded(false);
    (async () => {
      let doc: any = null;
      try { doc = restGet ? (await restGet(`${COLLECTION}/${targetKey}`))?.config : null; } catch { /* local */ }
      doc = doc || readLS(targetKey);
      if (off) return;
      const base = defaultConfig(baseYear, autoName);
      setCfg(doc ? {
        ...base,
        ...doc,
        shortTermStartDate: doc.shortTermStartDate || `${doc.shortTermStartYear || base.shortTermStartYear}-01-01`,
        shortTermEndDate: doc.shortTermEndDate || `${doc.shortTermEndYear || base.shortTermEndYear}-12-31`,
        customs: { ...base.customs, ...(doc.customs || {}) },
      } : base);
      setCfgLoaded(true);
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, restGet]);

  useEffect(() => {
    if (pageEditing && canEdit && cfgLoaded) setSaveState('Unsaved changes');
  }, [cfg, pageEditing, canEdit, cfgLoaded]);
  useEffect(() => {
    if (pageEditing && canEdit && profileLoaded) setSaveState('Unsaved changes');
  }, [profile, pageEditing, canEdit, profileLoaded]);

  useEffect(() => {
    const onSaveRequest = (event: Event) => {
      const request = (event as CustomEvent<{ promises: Promise<boolean>[] }>).detail;
      if (!request || !canEdit || !cfgLoaded || !profileLoaded) return;
      const save = async () => {
        writeLS(targetKey, cfg);
        writeLS(profileKey, profile);
        if (!restSet) throw new Error('Cloud storage is unavailable for Baseline & Target Evaluation.');
        await Promise.all([
          restSet(COLLECTION, targetKey, { unit, year: String(baseYear), subModule: 'bte_target', config: cfg, updatedAt: new Date().toISOString() }),
          restSet(COLLECTION, profileKey, { unit, year: 'profile', subModule: 'bte_profile', config: profile, updatedAt: new Date().toISOString() }),
        ]);
        setSaveState('Saved to Cloud!');
        return true;
      };
      request.promises.push(save().catch(error => {
        const message = error instanceof Error ? error.message : String(error);
        setSaveState(`Cloud save failed: ${message}`);
        return false;
      }));
    };
    window.addEventListener('portal-save-request', onSaveRequest);
    return () => window.removeEventListener('portal-save-request', onSaveRequest);
  }, [canEdit, cfgLoaded, profileLoaded, targetKey, profileKey, cfg, profile, restSet, unit, baseYear]);

  const setC = (p: Partial<Config>) => setCfg(c => ({ ...c, ...p }));
  const setP = (p: Partial<Profile>) => setProfile(c => ({ ...c, ...p }));

  // ---------- computed data ----------
  const ctx = useMemo(() => ({ factors, customs: cfg.customs }), [factors, cfg.customs]);
  const [unlocked, setUnlocked] = useState(false);
  useEffect(() => { setUnlocked(false); }, [targetKey]);
  const rawBase = useMemo(() => buildSeries(bundles[baseYear], sel, ctx, baseYear), [bundles, baseYear, sel, ctx]);
  const baseSeries: YearSeries | null = useMemo(() => withOverrides(rawBase, { actual: cfg.ovActual, denom: cfg.ovDenom }), [rawBase, cfg.ovActual, cfg.ovDenom]);
  const seriesByYear = useMemo(() => {
    const o: Record<number, YearSeries | null> = {};
    inventoryYears.forEach(y => { o[y] = y === baseYear ? baseSeries : buildSeries(bundles[y], sel, ctx, y); });
    return o;
  }, [inventoryYears, bundles, sel, ctx, baseYear, baseSeries]);
  const bs = useMemo(() => baselineSummary(baseSeries, mode), [baseSeries, mode]);

  const ltPct = num(cfg.ltPct), duration = num(cfg.duration);
  const shortTermDuration = yearsBetweenISO(cfg.shortTermStartDate, cfg.shortTermEndDate);
  const yearlyPct = shortTermDuration > 0 ? ltPct / shortTermDuration : 0;
  const targetFinal = bs.kpi !== null ? fin(bs.kpi * (1 - ltPct / 100)) : null;
  const assessment = useMemo(() => assess(mode, baseSeries, seriesByYear[assessYear] || null), [mode, baseSeries, seriesByYear, assessYear]);
  const review = useMemo(
    () => yearlyReview(mode, baseYear, Math.max(0, reviewEndYear - baseYear), baseSeries, seriesByYear, yearlyPct, shortTermDuration, reviewStartYear)
      .filter(row => row.year === baseYear || (row.year >= reviewStartYear && row.year <= reviewEndYear)),
    [mode, baseYear, baseSeries, seriesByYear, yearlyPct, shortTermDuration, reviewStartYear, reviewEndYear],
  );
  const autoManpower = manpowerAverage(bundles[baseYear]);

  const unitDirty = (v: string) => { setUnit(v); };
  const startEdit = (v: string) => {
    const nextDuration = yearsBetweenISO(v, cfg.endDate);
    setC({ startDate: v, duration: String(nextDuration) });
  };
  const endEdit = (v: string) => {
    const nextDuration = yearsBetweenISO(cfg.startDate, v);
    setC({ endDate: v, duration: String(nextDuration) });
  };
  const shortTermStartEdit = (value: string) => setC({
    shortTermStartDate: value,
    shortTermStartYear: value ? String(new Date(`${value}T00:00:00`).getFullYear()) : '',
  });
  const shortTermEndEdit = (value: string) => setC({
    shortTermEndDate: value,
    shortTermEndYear: value ? String(new Date(`${value}T00:00:00`).getFullYear()) : '',
  });

  const addCustom = (kind: 'source' | 'non' | 'haz') => {
    const name = window.prompt(kind === 'source' ? 'New water source name:' : 'New waste item name:')?.trim();
    if (!name) return;
    const c = cfg.customs;
    if (kind === 'source') { setC({ customs: { ...c, sources: [...c.sources, name] } }); patch({ waterSource: name }); }
    else { setC({ customs: { ...c, [kind === 'non' ? 'wasteNon' : 'wasteHaz']: [...(kind === 'non' ? c.wasteNon : c.wasteHaz), name] } }); patch({ wasteItem: name }); }
  };
  const wasteItems = useMemo(() => {
    const non = [...NONHAZ_ITEMS, ...cfg.customs.wasteNon], haz = [...HAZ_ITEMS, ...cfg.customs.wasteHaz];
    return sel.wasteType === 'Non-Hazardous Waste' ? non : sel.wasteType === 'Hazardous Waste' ? haz : [...non, ...haz];
  }, [sel.wasteType, cfg.customs]);

  // ---------- plan rows ----------
  const baselineRef = bs.kpi;
  const savings = (r: PlanRow) => (baselineRef !== null ? fin((baselineRef * num(r.targetPct)) / 100) : null);
  const setRow = (id: string, p: Partial<PlanRow>) => setC({ plan: cfg.plan.map(r => (r.id === id ? { ...r, ...p } : r)) });
  const statusSlices = PLAN_STATUSES.map(s => ({ label: s, value: cfg.plan.filter(r => r.status === s).length, color: STATUS_COLORS[s] }));

  // ---------- print / export ----------
  const [out, setOut] = useState({ baseline: false, plan: false, assessment: false, full: false });
  const [outYears, setOutYears] = useState<number[]>([assessYear]);
  const [selectedPrintProfileId, setSelectedPrintProfileId] = useState('');
  const printProfiles = getUnitSignatoryProfiles(unit);
  const printSignatories = resolveUnitSignatoryProfile(unit, 'Environment & Sustainability', selectedPrintProfileId);
  useEffect(() => { setSelectedPrintProfileId(''); }, [unit]);
  useEffect(() => { setOutYears([assessYear]); }, [assessYear]);
  const want = (k: 'baseline' | 'plan' | 'assessment') => out.full || out[k];
  const anyOut = out.full || out.baseline || out.plan || out.assessment;
  const doPrint = () => {
    if (!anyOut) { window.alert('Select at least one report section to print.'); return; }
    const prev = document.title; document.title = ' ';
    const restore = () => { document.title = prev; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.setTimeout(() => window.print(), 50);
  };
  const doExcel = () => {
    if (!anyOut) { window.alert('Select at least one report section to export.'); return; }
    const el = document.getElementById('bte-print-body');
    if (!el) return;
    const html = `<html><head><meta charset="utf-8"></head><body>${el.innerHTML}</body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `Baseline_Target_${unit}_${baseYear}_${def.label.replace(/\W+/g, '_')}.xls`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
  };

  // ---------- reusable tables (screen + print) ----------
  const assessTable = (year: number, a: typeof assessment) => (
    <table className="w-full border-collapse">
      <thead><tr>
        <th className={th}>Month</th><th className={th}>{def.label} ({unitLabel})</th>
        {mode === 'Normalized' && <th className={th}>{denomLabel(denomKind)} qty</th>}
        <th className={th}>KPI ({kpiUnit})</th><th className={th}>Baseline KPI</th><th className={th}>Deviation (%)</th><th className={th}>Overall Achievement (%)</th>
      </tr></thead>
      <tbody>
        {a.rows.map(r => (
          <tr key={r.month}>
            <td className={td}>{r.month} {year}</td><td className={td}>{fmt(r.actual)}</td>
            {mode === 'Normalized' && <td className={td}>{fmt(r.denom)}</td>}
            <td className={td}>{fmt(r.kpi)}</td><td className={td}>{fmt(r.baseKpi)}</td>
            <td className={`${td} ${devCls(r.dev)}`}>{fmtPct(r.dev)}</td><td className={`${td} ${devCls(r.cumAchv)}`}>{fmtPct(r.cumAchv)}</td>
          </tr>
        ))}
        <tr className="font-bold bg-gray-50">
          <td className={td}>Total</td><td className={td}>{fmt(a.total?.actual)}</td>
          {mode === 'Normalized' && <td className={td}>{fmt(a.total?.denom)}</td>}
          <td className={td}>{fmt(a.total?.kpi)}</td><td className={td}>{fmt(a.total?.baseKpi)}</td><td className={td}>—</td>
          <td className={`${td} ${devCls(a.total?.achv ?? null)}`}>{fmtPct(a.total?.achv)}</td>
        </tr>
      </tbody>
    </table>
  );
  const yearlyTable = (
    <table className="w-full border-collapse">
      <thead><tr>
        <th className={th}>Year</th><th className={th}>{def.label} ({unitLabel})</th>{mode === 'Normalized' && <th className={th}>{denomLabel(denomKind)} qty</th>}
        <th className={th}>KPI ({kpiUnit})</th><th className={th}>Baseline KPI</th><th className={th}>Target KPI</th><th className={th}>Achievement (%)</th><th className={th}>Target met</th>
      </tr></thead>
      <tbody>
        {review.map(r => (
          <tr key={r.year}>
            <td className={td}>{r.year}{r.k === 0 ? ' (Base)' : ''}</td><td className={td}>{fmt(r.actual)}</td>{mode === 'Normalized' && <td className={td}>{fmt(r.denom)}</td>}
            <td className={td}>{fmt(r.kpi)}</td><td className={td}>{fmt(r.baseKpi)}</td><td className={td}>{fmt(r.targetKpi)}</td>
            <td className={`${td} ${devCls(r.achv)}`}>{fmtPct(r.achv)}</td>
            <td className={td}>{r.met === null ? '—' : r.met ? 'Yes' : 'No'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const baselineTable = (editable: boolean) => (
    <table className="w-full border-collapse">
      <thead><tr>
        <th className={th}>Month</th><th className={th}>{def.label} ({unitLabel})</th>
        {mode === 'Normalized' && <th className={th}>{denomLabel(denomKind)} qty</th>}
        <th className={th}>KPI ({kpiUnit})</th><th className={th}>Baseline KPI</th>
      </tr></thead>
      <tbody>
        {MONTHS.map((m, i) => {
          const a = baseSeries?.actual[i] ?? 0, d = baseSeries?.denom[i] ?? 0;
          const kpi = mode === 'Normalized' ? (d > 0 ? a / d : null) : a;
          return (
            <tr key={m}>
              <td className={td}>{m} {baseYear}</td>
              <td className={td}>{editable ? <input className={cellInput} inputMode="decimal" value={cfg.ovActual[i] ?? Number(a.toFixed(4))} onChange={e => { const v = [...cfg.ovActual]; v[i] = e.target.value === '' ? null : num(e.target.value); setC({ ovActual: v }); }} /> : fmt(a)}</td>
              {mode === 'Normalized' && <td className={td}>{editable ? <input className={cellInput} inputMode="decimal" value={cfg.ovDenom[i] ?? d} onChange={e => { const v = [...cfg.ovDenom]; v[i] = e.target.value === '' ? null : num(e.target.value); setC({ ovDenom: v }); }} /> : fmt(d)}</td>}
              <td className={td}>{fmt(kpi)}</td><td className={td}>{i === 0 ? fmt(bs.kpi) : ''}</td>
            </tr>
          );
        })}
        <tr className="font-bold bg-gray-50">
          <td className={td}>Total</td><td className={td}>{fmt(bs.totalActual)}</td>{mode === 'Normalized' && <td className={td}>{fmt(bs.totalDenom)}</td>}
          <td className={td}>{fmt(bs.kpi)}</td><td className={td}>{fmt(bs.kpi)}</td>
        </tr>
      </tbody>
    </table>
  );
  const planTable = (editable: boolean) => (
    <table className="w-full border-collapse min-w-[1500px]">
      <thead><tr>
        {['No', 'Improvement Action', 'Section', 'Description', 'Findings / Problems Before Taking Actions', 'Description of Proposed Actions', 'Implementation Responsible',
          `Baseline Consumption/Use (${kpiUnit})`, 'Starting Date', 'Target Reduction %', 'Potential Savings Opportunity', 'Implementation Date', 'Current Status', 'Comments & Remarks']
          .map(h => <th key={h} className={th}>{h}</th>)}
        {editable && <th className={th} />}
      </tr></thead>
      <tbody>
        {cfg.plan.map((r, i) => {
          const txt = (k: keyof PlanRow, type = 'text') => editable
            ? <textarea rows={type === 'long' ? 3 : 2} className={cellInput} value={r[k] as string} disabled={!canEdit} onChange={e => setRow(r.id, { [k]: e.target.value } as any)} />
            : <>{r[k] as string}</>;
          const dt = (k: 'startDate' | 'implDate') => editable ? <input type="date" className={cellInput} value={r[k]} disabled={!canEdit} onChange={e => setRow(r.id, { [k]: e.target.value })} /> : <>{r[k]}</>;
          return (
            <tr key={r.id}>
              <td className={td}>{i + 1}</td><td className={td}>{txt('action')}</td><td className={td}>{txt('section')}</td><td className={td}>{txt('description')}</td>
              <td className={td}>{txt('findings', 'long')}</td><td className={td}>{txt('proposed', 'long')}</td><td className={td}>{txt('responsible')}</td>
              <td className={`${td} bg-gray-50`}>{fmt(baselineRef)}</td><td className={td}>{dt('startDate')}</td>
              <td className={td}>{editable ? <input className={cellInput} inputMode="decimal" value={r.targetPct} disabled={!canEdit} onChange={e => setRow(r.id, { targetPct: e.target.value })} /> : r.targetPct ? `${r.targetPct}%` : ''}</td>
              <td className={`${td} bg-emerald-50 font-semibold text-emerald-700`}>{fmt(savings(r))}</td><td className={td}>{dt('implDate')}</td>
              <td className={td}>{editable ? <Sel value={r.status} options={PLAN_STATUSES} disabled={!canEdit} onChange={v => setRow(r.id, { status: v })} /> : r.status}</td>
              <td className={td}>{txt('remarks')}</td>
              {editable && <td className={td}>{canEdit && <button title="Remove row" className="text-red-500 hover:text-red-700" onClick={() => setC({ plan: cfg.plan.filter(x => x.id !== r.id) })}><Trash2 size={14} /></button>}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  const teamText = (list: Member[]) => list.filter(m => m.name).map((m, i) => `${i + 1}. ${m.name}, ${m.designation}${m.department ? ', ' + m.department : ''}${m.contact ? ', ' + m.contact : ''}`).join('  ');
  const factoryInfoRows: [string, string][] = [
    ['Factory Name', profile.factoryName], ['Factory Address', profile.address], ['Factory Type', profile.type],
    ['Processes', profile.processes.join(', ')], ['Manpower', profile.manpower || (autoManpower ? String(autoManpower) : '')],
    ['Advisory Team', teamText(profile.advisory)], ['Implementation Team', teamText(profile.implementation)],
  ];
  const targetRows: [string, string][] = [
    ['Target Name', cfg.targetName], ['Target Type', mode], ['Normalized Matrix', mode === 'Normalized' ? `${def.usesCategory && sel.category === 'Domestic' ? 'Manpower (Per Person)' : sel.denom}` : 'N/A (Absolute)'],
    ['Base Year', String(baseYear)], ['Long-Term Target', `${cfg.ltPct}% reduction`], ['Target Duration', `${cfg.duration} years`],
    ['Long-Term Target Timeline', `${cfg.startDate} → ${cfg.endDate}`],
    ['Short-Term Target Timeline', `${cfg.shortTermStartYear} → ${cfg.shortTermEndYear}`],
    ['Short-Term Yearly Reduction', `${yearlyPct.toFixed(2)}%`],
    [`Baseline KPI (${kpiUnit})`, fmt(bs.kpi)], ['Target Final KPI', fmt(targetFinal)], ['Review Frequency', cfg.reviewFrequency],
  ];
  const KV: React.FC<{ rows: [string, string][] }> = ({ rows }) => (
    <table className="w-full border-collapse"><tbody>{rows.map(([k, v]) => (<tr key={k}><td className={`${td} font-bold w-56 bg-gray-50`}>{k}</td><td className={td}>{v || '—'}</td></tr>))}</tbody></table>
  );

  const trajYears = review.map(r => r.year);
  const trajTarget = review.map(r => r.targetKpi);
  const trajActual = review.map(r => r.kpi);

  const srcChips = bundles[baseYear]?.src;

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="space-y-6">
      <style>{`
        .bte-print-portal{display:none}
        @media print{
          @page{size:A4 landscape;margin:10mm}
          body > *:not(.bte-print-portal){display:none !important}
          .bte-print-portal{display:block !important;padding:0;color:#111;background:#fff;font-size:10.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
          .bte-print-portal table{font-size:10pt}
          .bte-print-portal th,.bte-print-portal td{font-size:10pt !important;line-height:1.3;padding:5px 7px}
          .bte-print-portal h3{font-size:14pt !important;line-height:1.25}
          .bte-print-portal h4{font-size:12pt !important}
          .bte-print-portal table{page-break-inside:auto} .bte-print-portal tr{page-break-inside:avoid}
          .bte-break{break-before:page;page-break-before:always}
          .bte-print-section{break-inside:avoid;page-break-inside:avoid}
        }`}</style>

      {isGroup && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Epyllion Group is a consolidated view. Baseline &amp; targets are set per unit, so a unit has been selected for you below.
        </div>
      )}

      {/* HEADER */}
      <div className="relative overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm p-6">
        <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-gradient-to-br from-emerald-300/30 to-cyan-300/30 blur-2xl" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 mb-1 uppercase tracking-wide"><TrendingUp size={14} /> Strategy &amp; Evaluation</div>
            <h2 className="text-xl font-bold text-gray-800">Baseline, Target Set &amp; Evaluation</h2>
            <p className="text-sm text-gray-500 mt-1">{UNIT_NAMES[unit]} ({unit}) • Base {baseYear} → Assessment {assessYear}</p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-1 font-semibold">
              <span className={`w-2 h-2 rounded-full bg-emerald-500 ${loading ? 'animate-pulse' : ''}`} />
              {loading ? 'Syncing inventory…' : `Live • synced ${syncedAt ? syncedAt.toLocaleTimeString() : '—'}`}
            </span>
            <button onClick={() => setTick(t => t + 1)} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50"><RefreshCw size={13} /> Refresh</button>
            <span className="text-gray-500">{canEdit ? saveState : 'Read-only'}</span>
          </div>
        </div>
      </div>

      {/* CONTROL BAR */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Unit"><Sel value={unit} onChange={unitDirty} options={UNIT_CODES} /></Field>
          <Field label="Base Year"><Sel value={String(baseYear)} onChange={v => setBaseYear(Number(v))} options={YEARS.map(String)} /></Field>
          <Field label="Assessment Year"><Sel value={String(assessYear)} onChange={v => setAssessYear(Number(v))} options={YEARS.map(String)} /></Field>
          <Field label="Target Mode">
            <div className="flex rounded-lg border border-gray-300 overflow-hidden">
              {(['Normalized', 'Absolute'] as Mode[]).map(m => (
                <button key={m} onClick={() => setMode(m)} className={`flex-1 px-3 py-2 text-sm font-semibold ${mode === m ? 'bg-emerald-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>{m}</button>
              ))}
            </div>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Resource">
            <select className={inputCls} value={sel.resource} onChange={e => changeResource(e.target.value)}>
              {RESOURCES.map((r, i) => <option key={r.id} value={r.id}>{i + 1}. {r.label}</option>)}
            </select>
          </Field>
          {def.units.length > 1 && <Field label="Unit of Measure"><Sel value={sel.unitOpt} onChange={v => patch({ unitOpt: v })} options={def.units} /></Field>}
          {def.process && (
            <Field label="Process / Section">
              <select className={inputCls} value={sel.processId || ''} onChange={e => patch({ processId: e.target.value })}>
                {processOptions.length
                  ? processOptions.map(option => <option key={option.id} value={option.id}>{option.name}</option>)
                  : <option value="">No saved process columns found</option>}
              </select>
            </Field>
          )}
          {def.waste && (<>
            <Field label="Waste Type"><Sel value={sel.wasteType} onChange={v => patch({ wasteType: v as any, wasteItem: 'All Items' })} options={[...WASTE_TYPES]} /></Field>
            <Field label="Waste Item">
              <select className={inputCls} value={sel.wasteItem} onChange={e => {
                if (e.target.value === '__non') addCustom('non'); else if (e.target.value === '__haz') addCustom('haz'); else patch({ wasteItem: e.target.value });
              }}>
                <option>All Items</option>
                {wasteItems.map(i => <option key={i}>{i}</option>)}
                {sel.wasteType !== 'Hazardous Waste' && <option value="__non">+ Add Custom Waste (Non-Hazardous)</option>}
                {sel.wasteType !== 'Non-Hazardous Waste' && <option value="__haz">+ Add Custom Waste (Hazardous)</option>}
              </select>
            </Field>
          </>)}
          {sel.resource === 'waste_disposal' && <Field label="Disposal Method"><Sel value={sel.disposal} onChange={v => patch({ disposal: v })} options={DISPOSAL_METHODS} /></Field>}
          {def.water && (
            <Field label="Water Source (Higg FEM)">
              <select className={inputCls} value={sel.waterSource} onChange={e => (e.target.value === '__add' ? addCustom('source') : patch({ waterSource: e.target.value }))}>
                <option>All Sources</option>{[...WATER_SOURCES, ...cfg.customs.sources].map(s => <option key={s}>{s}</option>)}<option value="__add">+ Add Source</option>
              </select>
            </Field>
          )}
          {def.usesCategory && (
            <Field label={sel.resource === 'ghg' ? 'GHG Scope' : def.water ? 'Usage Category' : 'Category'}>
              {sel.resource === 'ghg'
                ? <select className={inputCls} value={sel.ghgScope} onChange={e => patch({ ghgScope: e.target.value as Selection['ghgScope'] })}>
                  {GHG_SCOPES.map(scope => <option key={scope.value} value={scope.value}>{scope.label}</option>)}
                </select>
                : <Sel value={sel.category} onChange={v => patch({ category: v as any })}
                  options={sel.resource === 'wastewater' ? ['Domestic', 'Production'] : def.water ? ['Production', 'Domestic'] : ['Production', 'Domestic']} />}
            </Field>
          )}
          {mode === 'Normalized' && (
            <Field label="Normalization Matrix" hint={denomKind === 'Manpower' ? 'Domestic targets normalize by manpower (per person)' : 'Per unit of production'}>
              {denomKind === 'Manpower'
                ? <input className={inputCls} disabled value="Manpower (Per Person)" />
                : <Sel value={sel.denom} onChange={v => patch({ denom: v as any })} options={['Pcs', 'Kg', 'SAM']} />}
            </Field>
          )}
          {mode === 'Normalized' && denomKind !== 'Manpower' && (
            <Field label="Production denominator source">
              <select className={inputCls} value={sel.productionBasis}
                onChange={e => patch({ productionBasis: e.target.value as Selection['productionBasis'] })}>
                <option value="shipment">Production (Shipment)</option>
                <option value="floor">Actual Production (Floor)</option>
              </select>
            </Field>
          )}
        </div>
        <p className="text-[11px] text-gray-400">Resource: <b>{def.label}</b> • {def.process ? 'Process electricity is normalized against the selected shipment-production denominator for each month.' : 'Conversions: 1 kWh = 3.6 MJ, 1 m³ NG = 38.3 MJ, 1 L diesel = 35.8 MJ.'}</p>
      </div>

      {/* SECTION 1 */}
      <Card icon={<Factory size={16} />} title="Section 1 — Factory Information & Governance">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Factory Name"><input className={inputCls} disabled={!canEdit} value={profile.factoryName} onChange={e => setP({ factoryName: e.target.value })} /></Field>
          <Field label="Factory Type"><input className={inputCls} placeholder="e.g. Cut to pack" disabled={!canEdit} value={profile.type} onChange={e => setP({ type: e.target.value })} /></Field>
          <Field label="Factory Address"><input className={inputCls} disabled={!canEdit} value={profile.address} onChange={e => setP({ address: e.target.value })} /></Field>
          <Field label="Manpower" hint={profile.manpower ? '' : autoManpower ? `Auto-filled from Production & Operations (avg ${baseYear})` : 'No Operations data found'}>
            <input className={inputCls} inputMode="numeric" disabled={!canEdit} value={profile.manpower || (autoManpower ? String(autoManpower) : '')} onChange={e => setP({ manpower: e.target.value })} />
          </Field>
        </div>
        <div className="mt-4">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1">Factory Processes</span>
          <div className="flex flex-wrap gap-2">
            {[...new Set([...defaultFactoryProcesses, ...DEFAULT_PROCESSES, ...profile.customProcesses])].map(p => {
              const on = profile.processes.includes(p);
              return <button key={p} disabled={!canEdit} onClick={() => setP({ processes: on ? profile.processes.filter(x => x !== p) : [...profile.processes, p] })}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-gray-300 text-gray-600 hover:bg-gray-50'}`}>{p}</button>;
            })}
            {canEdit && <button className="rounded-full border border-dashed border-emerald-400 px-3 py-1 text-xs font-semibold text-emerald-700" onClick={() => {
              const n = window.prompt('New process name:')?.trim(); if (n) setP({ customProcesses: [...profile.customProcesses, n], processes: [...profile.processes, n] });
            }}>+ Add Process</button>}
          </div>
        </div>
        {(['advisory', 'implementation'] as const).map(key => (
          <div key={key} className="mt-5">
            <div className="flex items-center justify-between mb-2">
              <h4 className="flex items-center gap-2 text-sm font-bold text-gray-700"><Users size={14} className="text-emerald-600" />{key === 'advisory' ? 'Advisory Team' : 'Implementation Team'}</h4>
              {canEdit && <button className="text-xs font-semibold text-emerald-700 hover:underline" onClick={() => setP({ [key]: [...profile[key], blankMember()] } as any)}><Plus size={12} className="inline" /> Add Member</button>}
            </div>
            <div className="overflow-x-auto"><table className="w-full border-collapse"><thead><tr>
              {['#', 'Name', 'Designation', 'Department', 'Contact Information', ''].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>{profile[key].map((m, i) => (
                <tr key={m.id}><td className={td}>{i + 1}</td>
                  {(['name', 'designation', 'department', 'contact'] as const).map(f => (
                    <td key={f} className={td}><input className={cellInput} disabled={!canEdit} value={m[f]} onChange={e => setP({ [key]: profile[key].map(x => x.id === m.id ? { ...x, [f]: e.target.value } : x) } as any)} /></td>))}
                  <td className={td}>{canEdit && profile[key].length > 1 && <button className="text-red-500" onClick={() => setP({ [key]: profile[key].filter(x => x.id !== m.id) } as any)}><Trash2 size={14} /></button>}</td></tr>))}
              </tbody></table></div>
          </div>
        ))}
      </Card>

      {/* SECTION 2 */}
      <Card icon={<Calculator size={16} />} title="Section 2 — Target Details & Reduction Math">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Target Name"><input className={inputCls} disabled={!canEdit} value={cfg.targetName} onChange={e => setC({ targetName: e.target.value })} /></Field>
          <Field label="Target Type"><input className={inputCls} disabled value={mode} /></Field>
          <Field label="Normalized Matrix"><input className={inputCls} disabled value={mode === 'Normalized' ? (denomKind === 'Manpower' ? 'Per Person' : `Per ${sel.denom}`) : 'N/A (Absolute)'} /></Field>
          <Field label="Base Year"><input className={inputCls} disabled value={baseYear} /></Field>
          <Field label="Review Frequency"><Sel value={cfg.reviewFrequency} onChange={v => setC({ reviewFrequency: v })} options={['Monthly', 'Bi-annually', 'Annual']} disabled={!canEdit} /></Field>
          <Field label="Long-Term Reduction %"><input className={inputCls} inputMode="decimal" disabled={!canEdit} value={cfg.ltPct} onChange={e => setC({ ltPct: e.target.value })} /></Field>
          <Field label="Target Duration (Years)"><input className={inputCls} disabled value={duration > 0 ? duration.toFixed(2) : '—'} /></Field>
          <Field label="Long-Term Start Date"><input type="date" className={inputCls} disabled={!canEdit} value={cfg.startDate} onChange={e => startEdit(e.target.value)} /></Field>
          <Field label="Long-Term End Date"><input type="date" className={inputCls} min={cfg.startDate || undefined} disabled={!canEdit} value={cfg.endDate} onChange={e => endEdit(e.target.value)} /></Field>
          <Field label="Short-Term Start Date"><input type="date" className={inputCls} disabled={!canEdit} value={cfg.shortTermStartDate} onChange={e => shortTermStartEdit(e.target.value)} /></Field>
          <Field label="Short-Term End Date"><input type="date" className={inputCls} min={cfg.shortTermStartDate || undefined} disabled={!canEdit} value={cfg.shortTermEndDate} onChange={e => shortTermEndEdit(e.target.value)} /></Field>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[['Baseline KPI', `${fmt(bs.kpi)} ${kpiUnit}`], ['Target Final KPI', `${fmt(targetFinal)} ${kpiUnit}`],
            ['Long-Term Timeline', `${cfg.startDate} → ${cfg.endDate}`],
            ['Short-Term Timeline', `${cfg.shortTermStartYear} → ${cfg.shortTermEndYear}`],
            ['Short-Term Yearly Reduction', `${yearlyPct.toFixed(2)} % / year`]].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-emerald-200 bg-gradient-to-br from-emerald-50 to-cyan-50 px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">{k}</div><div className="text-lg font-bold text-gray-800">{v}</div>
            </div>))}
        </div>
        <p className="mt-2 text-[11px] text-gray-400">Target Final KPI = Baseline KPI × (1 − {ltPct}% ÷ 100). Yearly reduction = {ltPct}% ÷ {duration || 0} years.</p>
      </Card>

      {/* SECTION 3 */}
      <Card icon={<Lock size={16} />} title={`Section 3 — Baseline Analysis (Base Year ${baseYear})`}
        badge={<div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-gray-600">{unlocked ? <Unlock size={12} /> : <Lock size={12} />}{unlocked ? 'Override mode' : 'Locked • from Inventory'}</span>
          {isSuper && <button disabled={!canEdit} className="text-[11px] font-semibold text-emerald-700 hover:underline disabled:opacity-50" onClick={() => setUnlocked(u => !u)}>{unlocked ? 'Lock again' : 'Unlock Override'}</button>}
          {isSuper && unlocked && <button disabled={!canEdit} className="text-[11px] font-semibold text-red-600 hover:underline disabled:opacity-50" onClick={() => setC({ ovActual: Array(12).fill(null), ovDenom: Array(12).fill(null) })}>Reset to inventory</button>}
        </div>}>
        <div className="mb-3 flex flex-wrap gap-2 text-[11px]">
          {srcChips && Object.entries(srcChips).map(([k, v]) => (
            <span key={k} className={`rounded-full border px-2 py-0.5 ${v === 'none' ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{MODULE_LABELS[k]}: {v}</span>))}
        </div>
        {inventoryError && <p role="alert" className="mb-3 text-xs font-semibold text-red-600">Inventory sync failed: {inventoryError}</p>}
        <div className="overflow-x-auto">{baselineTable(unlocked && isSuper && canEdit)}</div>
        {(bs.totalActual === 0) && <p className="mt-3 text-xs text-amber-700">No {def.label} data found for {unit} {baseYear}. Enter it in Inventory Management (or check the module chips above).</p>}
      </Card>

      {/* SECTION 4 */}
      <Card icon={<Target size={16} />} title="Section 4 — Implementation / Improvement Plan"
        badge={canEdit ? <button className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700" onClick={() => setC({ plan: [...cfg.plan, blankPlan()] })}><Plus size={13} /> Add Action Row</button> : undefined}>
        <div className="text-xs text-gray-500 mb-3">Factory: <b>{profile.factoryName}</b> • EMS Responsible: <b>{profile.implementation[0]?.name || '—'}</b> • Activity: {def.label} reduction</div>
        <div className="overflow-x-auto">{planTable(true)}</div>
      </Card>

      {/* SECTION 5 */}
      <Card icon={<BarChart3 size={16} />} title={`Section 5 — Target Evaluation (Assessment Year ${assessYear})`}
        badge={<span className="text-[11px] text-gray-500">Auto-synced • <span className="text-emerald-600 font-semibold">green</span> = reduction, <span className="text-red-600 font-semibold">red</span> = increase</span>}>
        <div className="overflow-x-auto">{assessTable(assessYear, assessment)}</div>
        <h4 className="mt-6 mb-2 text-sm font-bold text-gray-700">Yearly Target Review (Base Year + selected short-term range)</h4>
        <div className="overflow-x-auto">{yearlyTable}</div>
      </Card>

      {/* CHARTS */}
      <div className="grid gap-4 lg:grid-cols-2">
        {[
          { t: `Monthly Actual vs Baseline — ${assessYear}`, c: <MonthlyChart labels={MONTHS} actual={assessment.rows.map(r => r.kpi)} baseline={assessment.rows.map(r => r.baseKpi)} /> },
          { t: 'Multi-Year Reduction Trajectory', c: <TrajectoryChart years={trajYears} target={trajTarget} actual={trajActual} /> },
        ].map(x => (
          <div key={x.t} className="rounded-xl border border-cyan-500/20 bg-slate-950 text-slate-200 p-4 shadow-[0_0_24px_-8px_rgba(34,211,238,0.5)]">
            <div className="text-xs font-bold uppercase tracking-wider text-cyan-300 mb-2">{x.t} <span className="text-slate-500 normal-case">({kpiUnit})</span></div>{x.c}
          </div>))}
        <div className="rounded-xl border border-cyan-500/20 bg-slate-950 text-slate-200 p-4 lg:col-span-2 shadow-[0_0_24px_-8px_rgba(52,211,153,0.5)]">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-300 mb-2">Improvement Plan Status</div><DonutChart slices={statusSlices} />
        </div>
      </div>

      {/* EXPORT */}
      <Card icon={<Printer size={16} />} title="Print / PDF / Excel Export">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          {([['baseline', 'Baseline Page Only'], ['plan', 'Target Set & Implementation Plan Only'], ['assessment', 'Yearly Assessment']] as const).map(([k, l]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={out[k]} onChange={e => setOut({ ...out, [k]: e.target.checked })} />{l}</label>))}
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={out.full} onChange={e => setOut({ ...out, full: e.target.checked })} />Complete Full Report</label>
        </div>
        {(out.assessment || out.full) && (
          <div className="mt-3 flex flex-wrap gap-3 text-sm"><span className="text-xs font-bold uppercase text-gray-500">Assessment years:</span>
            {reviewYears.slice(1).map(y => (
              <label key={y} className="flex items-center gap-1"><input type="checkbox" checked={outYears.includes(y)} onChange={e => setOutYears(e.target.checked ? [...outYears, y].sort() : outYears.filter(v => v !== y))} />{y}</label>))}
          </div>)}
        <div className="mt-4 flex gap-3">
          <button onClick={doPrint} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><Printer size={15} /> Print / Save PDF</button>
          <button onClick={doExcel} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"><FileSpreadsheet size={15} /> Export Excel</button>
          {printProfiles.length > 0 && (
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-600">
              Print signatories
              <select value={selectedPrintProfileId || resolveUnitSignatoryProfile(unit, 'Environment & Sustainability').id}
                onChange={e => setSelectedPrintProfileId(e.target.value)} className={inputCls}>
                {printProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
              </select>
            </label>
          )}
        </div>
      </Card>

      {/* PRINT PORTAL (only visible when printing) */}
      {createPortal(
        <div className="bte-print-portal">
          <div id="bte-print-body">
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, borderBottom: '2px solid #059669', paddingBottom: 8, marginBottom: 12 }}>
              <img src={(() => { try { return localStorage.getItem('corporate_brand_logo') || '/epyllion-logo.png'; } catch { return '/epyllion-logo.png'; } })()} alt="Epyllion" style={{ height: 48 }} onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              <div style={{ flex: 1, textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 700 }}>Baseline, Target Setting &amp; Evaluation — {def.label}</div>
                <div style={{ fontSize: 11, color: '#555' }}>{profile.factoryName} ({unit}) • {mode} • Base Year {baseYear}</div>
              </div>
            </div>
            {out.full ? (
              <>
                <section className="bte-print-section">
                  <h3>Section 1 — Factory Information &amp; Governance</h3><KV rows={factoryInfoRows} />
                  <h3>Section 2 — Target Details &amp; Long-Term / Short-Term Settings</h3><KV rows={targetRows} />
                </section>
                <section className="bte-break">
                  <h3>Section 3 — Baseline Analysis (Base Year {baseYear})</h3>{baselineTable(false)}
                </section>
                <section className="bte-break">
                  <h3>Section 4 — Implementation / Improvement Plan</h3>{planTable(false)}
                </section>
                <section className="bte-break">
                  <h3>Section 5 — Yearly Assessment (Assessment Year {assessYear})</h3>
                  {assessTable(assessYear, assessment)}
                </section>
                <section className="bte-break">
                  <h3>Total Yearly Summary Evaluation</h3>{yearlyTable}
                  <h3>Visual Evaluation Charts</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div style={{ background: '#fff', color: '#334155' }}><MonthlyChart labels={MONTHS} actual={assessment.rows.map(r => r.kpi)} baseline={assessment.rows.map(r => r.baseKpi)} /></div>
                    <div style={{ background: '#fff', color: '#334155' }}><TrajectoryChart years={trajYears} target={trajTarget} actual={trajActual} /></div>
                    <div style={{ gridColumn: '1 / -1', background: '#fff', color: '#334155' }}><DonutChart slices={statusSlices} /></div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, gap: 24 }}>
                    {[
                      { label: 'Prepared By', person: printSignatories.preparedBy },
                      { label: 'Checked By', person: printSignatories.checkedBy },
                      { label: 'Approved By', person: printSignatories.approvedBy },
                    ].map(({ label, person }) => (
                      <div key={label} style={{ flex: 1, textAlign: 'center', fontSize: 11 }}>
                        {person.signatureUrl && <img src={person.signatureUrl} alt="" style={{ maxHeight: 40, maxWidth: 130, objectFit: 'contain', margin: '0 auto 4px' }} />}
                        <div style={{ borderTop: '1px solid #111', paddingTop: 4, marginTop: 8 }}><b>{label}</b></div>
                        <div>{person.name}</div><div style={{ color: '#666' }}>{person.designation}</div>
                      </div>))}
                  </div>
                </section>
              </>
            ) : (
              <>
                {want('baseline') && (<><h3>Baseline Analysis — Base Year {baseYear}</h3>{baselineTable(false)}</>)}
                {want('plan') && (<div>
                  <h3>Factory Information</h3><KV rows={factoryInfoRows} />
                  <h3>Target Details</h3><KV rows={targetRows} />
                  <h3>Implementation Plan</h3>{planTable(false)}</div>)}
                {want('assessment') && outYears.map(y => (
                  <div key={y} className="bte-break"><h3>Target Evaluation — Assessment Year {y}</h3>{assessTable(y, assess(mode, baseSeries, seriesByYear[y] || null))}</div>))}
                {want('assessment') && (<div><h3>Yearly Target Review</h3>{yearlyTable}</div>)}
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, gap: 24 }}>
                  {[
                    { label: 'Prepared By', person: printSignatories.preparedBy },
                    { label: 'Checked By', person: printSignatories.checkedBy },
                    { label: 'Approved By', person: printSignatories.approvedBy },
                  ].map(({ label, person }) => (
                    <div key={label} style={{ flex: 1, textAlign: 'center', fontSize: 11 }}>
                      {person.signatureUrl && <img src={person.signatureUrl} alt="" style={{ maxHeight: 40, maxWidth: 130, objectFit: 'contain', margin: '0 auto 4px' }} />}
                      <div style={{ borderTop: '1px solid #111', paddingTop: 4, marginTop: 8 }}><b>{label}</b></div>
                      <div>{person.name}</div><div style={{ color: '#666' }}>{person.designation}</div>
                    </div>))}
                </div>
              </>
            )}
          </div>
        </div>, document.body)}
    </div>
  );
};

export default BaselineTargetEvaluation;