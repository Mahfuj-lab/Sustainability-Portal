import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3, Droplets, FileSpreadsheet, FlaskConical, Layers, Lock, Printer, Recycle, RefreshCw,
  Save, Target, Trash2, TrendingDown, TrendingUp, Unlock, Wind, Zap,
} from 'lucide-react';
import type { InventoryRestGet, InventoryRestSet } from '../utils/inventoryDataEntry';
import { extractInventoryPayload, InventorySaveStatus, loadInventoryPayload, useHybridAutoSave } from '../utils/inventoryDataEntry';

// ============================================================
// PROPS & SHARED TYPES
// ============================================================
interface KpiManagementProps {
  activeSubModule: string;
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole: string;
  restGet?: InventoryRestGet;
  restSet?: InventoryRestSet;
}

interface KpiDefinition {
  id: string;
  label: string;
  unit: string;
}

interface KpiValue {
  target: string;
  actual: string;
}

type KpiValues = Record<string, KpiValue>;

// ============================================================
// NON-ENVIRONMENTAL KPI TABS (kept intact)
// ============================================================
const DEFINITIONS: Record<string, KpiDefinition[]> = {
  kpi_administrative: [
    { id: 'utility_cost', label: 'Utility Cost', unit: 'BDT' },
    { id: 'utility_documents', label: 'Utility Bills Filed On Time', unit: '%' },
    { id: 'environment_budget', label: 'Environmental Budget Utilization', unit: '%' },
    { id: 'supplier_assessments', label: 'Sustainability Supplier Assessments', unit: 'count' },
    { id: 'green_procurement', label: 'Green Procurement Share', unit: '%' },
  ],
  kpi_hr: [
    { id: 'turnover', label: 'Employee Turnover Rate', unit: '%' },
    { id: 'training_hours', label: 'Training Hours per Employee', unit: 'hours' },
    { id: 'female_workforce', label: 'Women in Workforce', unit: '%' },
    { id: 'female_leadership', label: 'Women in Leadership', unit: '%' },
    { id: 'safety_training', label: 'Safety Training Completion', unit: '%' },
    { id: 'absenteeism', label: 'Absenteeism Rate', unit: '%' },
  ],
  kpi_compliance: [
    { id: 'higg_fem', label: 'Higg FEM Score', unit: '%' },
    { id: 'slcp', label: 'SLCP Assessment Completion', unit: '%' },
    { id: 'capa', label: 'CAPA Closure Rate', unit: '%' },
    { id: 'permits', label: 'Valid Legal Permits', unit: '%' },
    { id: 'audit_findings', label: 'Overdue Audit Findings', unit: 'count' },
    { id: 'legal_reviews', label: 'Legal Register Review Completion', unit: '%' },
  ],
};

const MODULE_TITLES: Record<string, string> = {
  kpi_environmental: 'Environmental KPI',
  kpi_administrative: 'Administrative KPI',
  kpi_hr: 'HR KPI',
  kpi_compliance: 'Compliance KPI',
};

const emptyValues = (definitions: KpiDefinition[]): KpiValues =>
  Object.fromEntries(definitions.map(({ id }) => [id, { target: '', actual: '' }]));

const asValues = (value: unknown, definitions: KpiDefinition[]): KpiValues => {
  const defaults = emptyValues(definitions);
  if (!value || typeof value !== 'object') return defaults;
  Object.entries(defaults).forEach(([id, initial]) => {
    const stored = (value as Record<string, unknown>)[id];
    if (stored && typeof stored === 'object') {
      const record = stored as Record<string, unknown>;
      defaults[id] = {
        target: typeof record.target === 'string' || typeof record.target === 'number' ? String(record.target) : initial.target,
        actual: typeof record.actual === 'string' || typeof record.actual === 'number' ? String(record.actual) : initial.actual,
      };
    }
  });
  return defaults;
};

// ============================================================
// GENERIC TARGET-vs-ACTUAL TABLE (Administrative / HR / Compliance)
// ============================================================
const GenericKpiModule: React.FC<KpiManagementProps> = ({
  activeSubModule, selectedUnit, unitFullName, selectedYear, userRole, restGet, restSet,
}) => {
  const moduleId = DEFINITIONS[activeSubModule] ? activeSubModule : 'kpi_administrative';
  const definitions = DEFINITIONS[moduleId];
  const storageKey = `kpi_${selectedUnit}_${selectedYear}_${moduleId}`;
  const isViewer = userRole === 'viewer';
  const [values, setValues] = useState<KpiValues>(() => emptyValues(definitions));
  const [loadedKey, setLoadedKey] = useState('');
  const { status, error, saveNow } = useHybridAutoSave({
    unit: selectedUnit,
    year: selectedYear,
    moduleId,
    storageKey,
    payload: { values },
    restGet,
    restSet,
    enabled: !isViewer,
    ready: loadedKey === storageKey,
  });

  useEffect(() => {
    let cancelled = false;
    setLoadedKey('');
    void loadInventoryPayload({ unit: selectedUnit, year: selectedYear, moduleId, storageKey, restGet }).then((payload) => {
      if (cancelled) return;
      setValues(asValues(payload?.values, definitions));
      setLoadedKey(storageKey);
    });
    return () => { cancelled = true; };
  }, [definitions, moduleId, restGet, selectedUnit, selectedYear, storageKey]);

  const updateValue = (id: string, field: keyof KpiValue, value: string) => {
    if (isViewer) return;
    setValues((previous) => ({
      ...previous,
      [id]: { ...(previous[id] || { target: '', actual: '' }), [field]: value },
    }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-600">
            <BarChart3 size={14} /> KPI Management
          </div>
          <h2 className="text-xl font-bold text-gray-800">{MODULE_TITLES[moduleId]}</h2>
          <p className="mt-1 text-sm font-medium text-gray-500">{unitFullName} ({selectedUnit}) &bull; {selectedYear}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!isViewer && (
            <button type="button" onClick={() => { void saveNow(); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              <Save size={15} /> Save KPI Data
            </button>
          )}
          <InventorySaveStatus status={status} error={error} />
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-100/80 px-4 py-2 text-sm text-gray-700">
        <Target size={16} className="text-emerald-600" />
        <span className="font-semibold">{MODULE_TITLES[moduleId]}</span>
        <span className="text-gray-400">&mdash;</span>
        <span>Target vs. Actual</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              <th className="border-b border-gray-200 px-4 py-3 text-left font-semibold whitespace-normal leading-tight">KPI</th>
              <th className="border-b border-gray-200 px-3 py-3 text-left font-semibold whitespace-normal leading-tight">Unit</th>
              <th className="border-b border-gray-200 px-3 py-3 text-right font-semibold whitespace-normal leading-tight">Annual Target</th>
              <th className="border-b border-gray-200 px-3 py-3 text-right font-semibold whitespace-normal leading-tight">Actual</th>
              <th className="border-b border-gray-200 px-3 py-3 text-right font-semibold whitespace-normal leading-tight">Variance</th>
              <th className="border-b border-gray-200 px-3 py-3 text-right font-semibold whitespace-normal leading-tight">Achievement</th>
            </tr>
          </thead>
          <tbody>
            {definitions.map((definition) => {
              const row = values[definition.id] || { target: '', actual: '' };
              const target = Number(row.target) || 0;
              const actual = Number(row.actual) || 0;
              const hasNumbers = row.target !== '' && row.actual !== '';
              const variance = actual - target;
              const achievement = target !== 0 ? (actual / target) * 100 : null;
              return (
                <tr key={definition.id} className="border-b border-gray-100 last:border-0">
                  <td className="px-4 py-3 font-medium text-gray-800">{definition.label}</td>
                  <td className="px-3 py-3 text-gray-600">{definition.unit}</td>
                  <td className="px-3 py-2 text-right">
                    <input type="number" step="any" value={row.target} disabled={isViewer} onChange={(event) => updateValue(definition.id, 'target', event.target.value)} aria-label={`${definition.label} annual target`} className="w-24 rounded-md border border-gray-300 px-2 py-1.5 text-right text-gray-800 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-gray-50" />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input type="number" step="any" value={row.actual} disabled={isViewer} onChange={(event) => updateValue(definition.id, 'actual', event.target.value)} aria-label={`${definition.label} actual`} className="w-24 rounded-md border border-gray-300 px-2 py-1.5 text-right text-gray-800 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-gray-50" />
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-gray-700">{hasNumbers ? variance.toFixed(2) : '—'}</td>
                  <td className="px-3 py-3 text-right tabular-nums font-semibold text-gray-800">{achievement === null ? '—' : `${achievement.toFixed(1)}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Unit and reporting year follow the portal selection. Changes are saved locally and synchronized to Firestore when available.</p>
    </div>
  );
};

// ============================================================
// ENVIRONMENTAL ENGINE — CONSTANTS & HELPERS
// ============================================================
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FACTORIES = ['EKWL', 'DKL', 'DDL', 'EKWL-HW', 'ESL', 'ESL-Extention', 'EFL', 'EKL', 'EPL', 'EWL'];
const GROUP_UNIT = 'Epyllion Group';
const GROUP_LABEL = 'Epyllion Group (All 10 Units Consolidated)';

interface Factors { grid_electricity: number; natural_gas: number; diesel: number; petrol_octane: number; cng: number }
const DEFAULT_FACTORS: Factors = { grid_electricity: 0.62, natural_gas: 2.02, diesel: 2.68, petrol_octane: 2.31, cng: 2.02 };
const DEFAULT_NCV: Factors = { grid_electricity: 3.6, natural_gas: 38.3, diesel: 36.0, petrol_octane: 32.0, cng: 38.3 };

const C_OK = '#10b981';
const C_WARN = '#f59e0b';
const C_BAD = '#e11d48';
const C_NEUTRAL = '#38bdf8';

const n = (v: unknown): number => {
  const x = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(x) ? x : 0;
};
const isObj = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object';
const safeParse = (s: string | null): any => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
const safeKey = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '-');
const lsGet = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };

const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
const NOISE = /bdt|cost|price|taka|percent|%|ratio|(^|[_\s-])rate($|[_\s-])|_rate|rate_/i;

const sumFields = (rows: any[], include: RegExp, exclude?: RegExp): number =>
  rows.reduce((s, r) => s + Object.keys(r || {}).reduce(
    (a, k) => (include.test(k) && !(exclude && exclude.test(k)) && !isObj(r[k]) ? a + n(r[k]) : a), 0), 0);

const sumNumeric = (value: any): number => {
  if (Array.isArray(value)) return value.reduce((s: number, i: any) => s + sumNumeric(i), 0);
  if (isObj(value)) return Object.values(value).reduce<number>((s, i) => s + sumNumeric(i), 0);
  return n(value);
};

const flattenRows = (d: any, key?: string, depth = 0): any[] => {
  if (d === null || d === undefined || depth > 7) return [];
  if (Array.isArray(d)) return d.flatMap(x => flattenRows(x, undefined, depth + 1));
  if (!isObj(d)) return [];
  const entries = Object.entries(d);
  if (!entries.length) return [];
  const isContainer = entries.some(([, v]) => isObj(v) && (Array.isArray(v) ? v.some(isObj) : Object.keys(v).length > 0));
  if (!isContainer) return key && MONTH_RE.test(key) && !('month' in d) ? [{ ...d, month: key }] : [d];
  return entries.flatMap(([k, v]) => flattenRows(v, k, depth + 1));
};

const isTotalRow = (r: any) => ['month', 'label', 'name', 'particulars', 'period', 'row']
  .some(k => typeof r?.[k] === 'string' && /^\s*(grand\s*)?(total|sum|average|avg)\b/i.test(r[k]));

const monthIndexOf = (r: any): number => {
  const raw = r?.month ?? r?.Month ?? r?.period ?? '';
  if (typeof raw === 'number' && raw >= 1 && raw <= 12) return raw - 1;
  const m = String(raw).trim().match(MONTH_RE);
  return m ? MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase()) : -1;
};

const inventoryMonthName = (key: string): string | undefined => {
  const named = MONTHS.find(m => m.toLowerCase() === key.toLowerCase().slice(0, 3));
  if (named) return named;
  const idx = Number(key);
  return Number.isInteger(idx) && idx >= 0 && idx < 12 ? MONTHS[idx] : undefined;
};

const inventoryMonthRows = (payload: any): any[] => {
  let source = payload?.data ?? payload?.rows ?? payload;
  if (isObj(source) && Array.isArray(source.months)) {
    return source.months.map((row: any, i: number) => ({ ...row, month: row?.month || MONTHS[i] }));
  }
  if (isObj(source) && isObj(source.rows)) source = source.rows;
  if (Array.isArray(source)) return source.map((row: any, i: number) => ({ ...row, month: row?.month || MONTHS[i] }));
  if (isObj(source)) {
    const entries = Object.entries(source).filter(([, row]) => isObj(row) && !Array.isArray(row));
    if (entries.length) {
      return entries.map(([key, row]) => ({ ...(row as Record<string, any>), month: (row as any).month || inventoryMonthName(key) }));
    }
  }
  return flattenRows(source);
};

const normModuleId = (id: string): string => {
  const key = String(id || '').toLowerCase().replace(/^inv_/, '');
  const aliases: Record<string, string> = {
    electricity_solar: 'elec_solar', fuel_vehicles: 'ng_diesel_veh', natural_gas_diesel_vehicles: 'ng_diesel_veh',
    boiler_gen: 'boiler_gen_comp', production_operations: 'prod_ops', production: 'prod_ops', water: 'water_withdrawal',
    solid_waste: 'waste_mgmt', waste: 'waste_mgmt', wastewater: 'wastewater_etp',
  };
  return aliases[key] || key;
};

const normalizeRows = (moduleId: string, payload: any, year?: number): any[] => {
  const key = normModuleId(moduleId);
  const rows = inventoryMonthRows(payload);

  if (key === 'refrigerant_ods') {
    const defaults: Record<string, number> = {
      r22: 1810, r407c: 1774, r410a: 2088, r134a: 1430, r32: 675,
    };
    const customRefs = Array.isArray(payload?.customRefs) ? payload.customRefs : [];
    const storedFactors = year
      ? safeParse(lsGet('sustainability_factors_by_year'))?.[String(year)]
      : undefined;
    const configuredGwp = (value: any, normalizedName: string, depth = 0): number => {
      if (!isObj(value) || depth > 4) return 0;
      for (const [key, nested] of Object.entries(value)) {
        const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
        if ([normalizedName, `gwp${normalizedName}`, `${normalizedName}gwp`].includes(normalizedKey)) {
          const direct = n(nested);
          if (direct > 0) return direct;
          if (isObj(nested)) {
            const nestedValue = n(nested.gwp ?? nested.value ?? nested.factor);
            if (nestedValue > 0) return nestedValue;
          }
        }
        const nestedValue = configuredGwp(nested, normalizedName, depth + 1);
        if (nestedValue > 0) return nestedValue;
      }
      return 0;
    };
    const gwpFor = (name: string): number => {
      const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const custom = customRefs.find((ref: any) =>
        typeof ref?.name === 'string' && ref.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized);
      return n(custom?.gwp) || configuredGwp(storedFactors, normalized) || defaults[normalized] || 0;
    };
    return rows.map(row => {
      const values = isObj(row.values) ? row.values : {};
      let refrigerantKg = 0;
      let refrigerantT = 0;
      Object.entries(values).forEach(([name, value]) => {
        const kg = n(value);
        refrigerantKg += kg;
        refrigerantT += (kg * gwpFor(name)) / 1000;
      });
      return { ...row, refrigerantKg, refrigerantT };
    });
  }

  if (key === 'waste_mgmt') {
    const custom = isObj(payload?.custom) ? payload.custom : {};
    const sumGroups = (row: any, groups: string[], prefixes: string[]) => {
      const ids = new Set<string>();
      Object.keys(row || {}).filter(id => prefixes.some(p => id.startsWith(p))).forEach(id => ids.add(id));
      groups.forEach(g => {
        const items = Array.isArray(custom[g]) ? custom[g] : [];
        items.forEach((item: any) => { if (typeof item?.id === 'string') ids.add(item.id); });
      });
      return [...ids].reduce((s, id) => s + n(row[id]), 0);
    };
    return rows.map(row => {
      const nonHaz = sumGroups(row, ['textile', 'plastic', 'othernonhaz'], ['textile_', 'plastic_', 'othernonhaz_']);
      const haz = sumGroups(row, ['electronics', 'electrical', 'chemdrum', 'hazother'], ['electronics_', 'electrical_', 'chemdrum_', 'hazother_']);
      const rec = sumGroups(row, ['recycle'], ['rr_', 'recycle_']);
      return {
        month: row.month,
        dashboardHazardous: n(row.dashboardHazardous) || haz,
        dashboardNonHazardous: n(row.dashboardNonHazardous) || nonHaz,
        dashboardGenerated: n(row.sum_gen ?? row.totalGenerated) || haz + nonHaz,
        dashboardRecycled: n(row.sum_rec ?? row.totalRecycled) || rec,
      };
    });
  }

  return rows.map(row => {
    const x = { ...row };
    if (key === 'elec_solar' && ('offPeak' in row || 'peak' in row || 'solar' in row)) {
      x.pe_meter1_offpeak = sumNumeric(row.offPeak);
      x.pe_meter1_peak = sumNumeric(row.peak);
      x.pe_meter1_flat = sumNumeric(row.flat);
      x.solar_meter1_kwh = sumNumeric(row.solar);
      x.gen1_kwh = sumNumeric(row.generators);
    } else if (key === 'ng_diesel_veh' && ('ngValues' in row || 'genDieselValues' in row || 'boilerDieselValues' in row)) {
      x.ng_meter1_m3 = sumNumeric(row.ngValues) || n(row.ng_meter1_m3);
      x.diesel_gen1_l = sumNumeric(row.genDieselValues) || n(row.diesel_gen1_l);
      x.diesel_boiler_l = sumNumeric(row.boilerDieselValues) || n(row.diesel_boiler_l);
      x.vehicle_diesel_l = n(row.vehDieselL) || n(row.vehicle_diesel_l);
      x.vehicle_cng_m3 = n(row.vehCngM3) || n(row.vehicle_cng_m3);
      x.vehicle_octane_l = n(row.vehOctaneL) || n(row.vehicle_octane_l);
    } else if (key === 'boiler_gen_comp' && ('boilerNgValues' in row || 'genDieselValues' in row || 'boilerDieselValues' in row)) {
      x.ng_meter1_m3 = sumNumeric(row.boilerNgValues) || n(row.ng_meter1_m3);
      x.diesel_gen1_l = sumNumeric(row.genDieselValues) || n(row.diesel_gen1_l);
      x.diesel_boiler_l = sumNumeric(row.boilerDieselValues) || n(row.diesel_boiler_l);
    } else if (key === 'prod_ops') {
      x.prod_pcs_stst = sumNumeric(row.prodPcs) || n(row.prod_pcs_stst);
      x.shipment_pcs = sumNumeric(row.shipPcs) || n(row.shipment_pcs);
      x.shipment_kg = sumNumeric(row.shipKg) || n(row.shipment_kg);
      x.shipment_sam = sumNumeric(row.shipSam) || n(row.shipment_sam);
      x.floor_kg = n(row.total_production_kg ?? row.totalProductionKg ?? row.floor_kg);
      x.floor_sam = n(row.total_production_sam ?? row.totalProductionSam ?? row.floor_sam)
        || sumNumeric(row.prodSam)
        || sumNumeric(row.prodPcs) * n(row.averageSMV);
    }
    return x;
  });
};

const rowTotalPE = (r: any) => {
  const m1 = n(r.pe_meter1_offpeak) + n(r.pe_meter1_peak);
  const m2 = n(r.pe_meter2_offpeak) + n(r.pe_meter2_peak);
  return (m1 || n(r.pe_meter1_flat)) + (m2 || n(r.pe_meter2_flat));
};
const rowTotalNG = (r: any) => n(r.ng_meter1_m3) + n(r.ng_meter2_m3);
const rowTotalDiesel = (r: any) => n(r.diesel_gen1_l) + n(r.diesel_gen2_l) + n(r.diesel_boiler_l);
const rowTotalPcs = (r: any) => n(r.prod_pcs_stst) + n(r.prod_pcs_ca) + n(r.prod_pcs_ms) + n(r.prod_pcs_varner)
  + n(r.prod_pcs_next) + n(r.prod_pcs_fenatech) + n(r.prod_pcs_4f);

const mergeFuelRows = (primaryRows: any[], boilerRows: any[]): any[] => {
  const rowAt = (rows: any[], mi: number) =>
    rows.find(r => monthIndexOf(r) === mi) ||
    (rows.length === 12 ? rows[mi] : mi === 0 && rows.length === 1 ? rows[0] : undefined);
  return MONTHS.map((month, mi) => {
    const p = rowAt(primaryRows, mi) || {};
    const b = rowAt(boilerRows, mi) || {};
    const gas = rowTotalNG(p) > 0 ? p : b;
    const diesel = rowTotalDiesel(p) > 0 ? p : b;
    return {
      month,
      ng_meter1_m3: n(gas.ng_meter1_m3), ng_meter2_m3: n(gas.ng_meter2_m3),
      diesel_gen1_l: n(diesel.diesel_gen1_l), diesel_gen2_l: n(diesel.diesel_gen2_l), diesel_boiler_l: n(diesel.diesel_boiler_l),
      vehicle_diesel_l: n(p.vehicle_diesel_l), vehicle_cng_m3: n(p.vehicle_cng_m3), vehicle_octane_l: n(p.vehicle_octane_l),
    };
  });
};

// ---------- Monthly base-quantity record (every KPI is derived from these) ----------
const COMP_KEYS = [
  'grid', 'solar', 'gen', 'ng', 'diesel', 'vDiesel', 'vCng', 'vOct',
  'wMun', 'wGnd', 'wRain', 'wTotal', 'wRecycled', 'wDomestic', 'etp', 'wwRec',
  'haz', 'nonHaz', 'wasteRec', 'wasteGen', 'pcs', 'kg', 'sam', 'floorPcs', 'floorKg', 'floorSam', 'manpower',
  'scope3T', 'rejectKg', 'chemKg', 'refrigerantKg', 'refrigerantT', 'airReadings', 'zdhcNum', 'zdhcDen',
] as const;
type CompKey = typeof COMP_KEYS[number];
type Comp = Record<CompKey, number> & { active: boolean };

const emptyComp = (): Comp => {
  const c = { active: false } as Comp;
  COMP_KEYS.forEach(k => { c[k] = 0; });
  return c;
};
const addInto = (t: Comp, p: Partial<Record<CompKey, number>>) => {
  (Object.keys(p) as CompKey[]).forEach(k => { t[k] += p[k] || 0; });
};
// Merge units (everything adds, including manpower)
const mergeUnitComps = (a: Comp[], b: Comp[]): Comp[] =>
  a.map((c, i) => { const t = emptyComp(); addInto(t, c); addInto(t, b[i]); return t; });
// Aggregate months into a period (manpower = average headcount of the months included)
const sumComps = (list: Comp[]): Comp => {
  const t = emptyComp();
  let mp = 0; let mpCount = 0;
  list.forEach(c => {
    COMP_KEYS.forEach(k => { if (k !== 'manpower') t[k] += c[k]; });
    if (c.manpower > 0) { mp += c.manpower; mpCount += 1; }
    if (c.active) t.active = true;
  });
  t.manpower = mpCount ? mp / mpCount : 0;
  return t;
};
const isActiveComp = (c: Comp) => ['grid', 'solar', 'ng', 'diesel', 'vDiesel', 'wTotal', 'wasteGen', 'pcs', 'kg', 'chemKg', 'refrigerantKg', 'airReadings', 'scope3T', 'rejectKg']
  .some(k => c[k as CompKey] > 0);

const NOISE_W = /bdt|cost|price|total|recycl|reuse|%|percent|ratio|(^|[_\s-])rate($|[_\s-])/i;
const waterComp = (r: any): Partial<Record<CompKey, number>> => {
  let mun: number; let gnd: number; let rain: number;
  let reuse = 0;
  if ('municipal' in r || 'ground' in r) {
    mun = sumNumeric(r.municipal); gnd = sumNumeric(r.ground);
    rain = sumNumeric(r.rain ?? r.rainwater ?? r.surface);
    reuse = sumNumeric(r.reuse) + n(r.condensate);
  } else {
    mun = sumFields([r], /municipal|wasa|supply/i, NOISE_W);
    gnd = sumFields([r], /ground|deep|well|bore/i, NOISE_W);
    rain = sumFields([r], /rain|harvest|surface/i, NOISE_W);
    reuse = sumFields([r], /recycl|reuse|reclaim/i, NOISE);
  }
  const rainRecycled = rain + reuse;
  let total = mun + gnd + rainRecycled;
  if (!total) total = n(r.total_withdrawal_m3) || sumFields([r], /(total.*(m3|m³|withdraw))|(withdraw.*total)/i, /bdt|cost/i);
  return {
    wMun: mun, wGnd: gnd, wRain: rainRecycled, wTotal: total, wRecycled: reuse,
    wDomestic: sumFields([r], /domestic|drinking|sanitation|canteen/i, NOISE_W),
  };
};

const wasteComp = (r: any): Partial<Record<CompKey, number>> => {
  const strs = Object.values(r || {}).filter(v => typeof v === 'string').join(' ');
  const cat = /non[\s_-]?hazard/i.test(strs) ? 'non' : /hazard/i.test(strs) ? 'haz' : '';
  let haz = n(r.dashboardHazardous) || sumFields([r], /hazard/i, /non[\s_-]?hazard|bdt|cost|percent|%|(^|[_\s-])rate/i);
  let non = n(r.dashboardNonHazardous) || sumFields([r], /non[\s_-]?hazard/i, NOISE);
  if (!n(r.dashboardHazardous) && !n(r.dashboardNonHazardous) && !haz && !non && cat) {
    const q = sumFields([r], /(qty|quantity|weight|kg|amount|total)/i, /bdt|cost|percent|%|price|recycl|(^|[_\s-])rate/i);
    if (cat === 'haz') haz = q; else non = q;
  }
  const rec = n(r.dashboardRecycled) || sumFields([r], /recycl|reuse/i, NOISE);
  let gen = n(r.dashboardGenerated) || sumFields([r], /(total|generat)/i, /bdt|cost|percent|%|recycl|(^|[_\s-])rate/i);
  if (!gen) gen = haz + non;
  return { haz, nonHaz: non, wasteRec: rec, wasteGen: gen };
};

const MANPOWER_EXC = /bdt|cost|hour|overtime|(^|[_\s-])ot($|[_\s-])|absent|turnover|rate|percent|%|leave|productiv|efficien|per_|target|plan|working|day/i;
const prodComp = (r: any): Partial<Record<CompKey, number>> => ({
  pcs: n(r.shipment_pcs) || sumNumeric(r.shipPcs) || sumFields([r], /(shipment|ship)[\s_.-]*(pcs|piece)/i, NOISE),
  kg: n(r.shipment_kg) || sumNumeric(r.shipKg) || sumFields([r], /(shipment|ship)[\s_.-]*(kg|weight)/i, NOISE),
  sam: n(r.shipment_sam) || sumNumeric(r.shipSam) || sumFields([r], /(shipment|ship)[\s_.-]*sam/i, NOISE),
  floorPcs: rowTotalPcs(r),
  floorKg: n(r.floor_kg) || n(r.total_production_kg) || sumFields([r], /(actual|production|floor)[\s_.-]*(kg|weight)/i, NOISE),
  floorSam: n(r.floor_sam) || sumFields([r], /(actual|production|floor)[\s_.-]*sam/i, NOISE),
  manpower: n(r.totalManpower ?? r.total_manpower ?? r.manpower_total) || sumNumeric(r.manpower ?? r.manPower)
    || sumFields([r], /(man.?power|head.?count|employee|worker|operator|staff)/i, MANPOWER_EXC),
});

const ETP_INC = /(treat|etp|outlet|effluent|discharge|flow).*(m3|m³)|(m3|m³).*(treat|etp|outlet|discharge|effluent)/i;
const ETP_EXC = /bdt|cost|percent|%|recycl|reuse|inlet|ph($|_)|bod|cod|tss|tds|colou?r|temp|rate/i;

interface Buckets { elec: any[]; fuel: any[]; prod: any[]; water: any[]; ww: any[]; waste: any[]; air: any[]; ref: any[] }

const buildMonths = (b: Buckets): Comp[] => {
  const out: Comp[] = Array.from({ length: 12 }, () => emptyComp());
  const put = (rows: any[], fn: (r: any) => Partial<Record<CompKey, number>>) => {
    const list = rows.filter(r => isObj(r) && !isTotalRow(r));
    const positional = list.length === 12 && list.every(r => monthIndexOf(r) < 0);
    list.forEach((r, i) => {
      let mi = monthIndexOf(r);
      if (mi < 0) mi = positional ? i : -1;
      if (mi >= 0) addInto(out[mi], fn(r));
    });
  };
  put(b.elec, r => ({
    grid: rowTotalPE(r) || sumFields([r], /(purchas|grid|^pe_|electric).*kwh/i, /solar|gen|bdt|cost|domestic|production|total|rate/i) || (n(r.pe_domestic_kwh) + n(r.pe_production_kwh)),
    solar: (n(r.solar_meter1_kwh) + n(r.solar_meter2_kwh)) || sumFields([r], /solar/i, NOISE),
    gen: n(r.gen1_kwh) + n(r.gen2_kwh),
  }));
  put(b.fuel, r => ({
    ng: rowTotalNG(r) || sumFields([r], /(natural.?gas|^ng_).*(m3|m³)/i, NOISE),
    diesel: rowTotalDiesel(r) || sumFields([r], /^diesel.*(_l$|litre|liter)/i, /bdt|cost|rate|vehicle/i),
    vDiesel: n(r.vehicle_diesel_l), vCng: n(r.vehicle_cng_m3), vOct: n(r.vehicle_octane_l),
  }));
  put(b.prod, prodComp);
  put(b.water, waterComp);
  put(b.ww, r => ({
    etp: sumFields([r], ETP_INC, ETP_EXC),
    wwRec: sumFields([r], /recycl|reuse|reclaim/i, NOISE),
  }));
  put(b.waste, wasteComp);
  put(b.ref, r => ({ refrigerantKg: n(r.refrigerantKg), refrigerantT: n(r.refrigerantT) }));
  put(b.air, () => ({ airReadings: 1 }));
  return out;
};

// ---------- Data fetch (Firestore inventory_data first, localStorage draft fallback) ----------
const fetchModule = async (
  unit: string, year: number, fsIds: string[], lsPrefixes: string[], restGet?: InventoryRestGet,
): Promise<{ moduleId: string; payload: any } | null> => {
  if (restGet) {
    const docs = await Promise.all(fsIds.map(async id => {
      try { return await restGet(`inventory_data/${unit}_${year}_${id}`); } catch { return null; }
    }));
    for (let i = 0; i < fsIds.length; i += 1) {
      const payload = extractInventoryPayload(docs[i]);
      if (payload !== null && payload !== undefined) return { moduleId: fsIds[i], payload };
    }
  }
  for (const prefix of lsPrefixes) {
    const p = safeParse(lsGet(`${prefix}_${unit}_${year}`));
    if (p && typeof p === 'object') return { moduleId: prefix, payload: p };
  }
  return null;
};

interface ChemMetrics { monthly: number[]; num: number; den: number; expiring: number }

const deriveChem = (payload: any, year: number): ChemMetrics => {
  const m: ChemMetrics = { monthly: Array(12).fill(0), num: 0, den: 0, expiring: 0 };
  const data = isObj(payload?.data) ? payload.data : payload;
  const rows = data?.rows;
  if (!isObj(rows)) return m;
  const reportMonth = typeof data?.meta?.reportingMonth === 'string' ? /^(\d{4})-(\d{2})$/.exec(data.meta.reportingMonth) : null;
  const usageMonth = reportMonth && Number(reportMonth[1]) === year ? Number(reportMonth[2]) - 1 : -1;
  let usage = 0;
  Object.entries(rows).forEach(([section, list]) => {
    if (!Array.isArray(list)) return;
    list.forEach((row: any) => {
      if (!isObj(row) || typeof row.name !== 'string' || !row.name.trim()) return;
      const has = [row.start, row.delivered, row.end].some(v => v !== '' && v != null);
      if (has) usage += n(row.start) + n(row.delivered) - n(row.end);
      if (section === 'production' || section === 'others') {
        m.den += 1;
        if (row.level === 'Level 1' || row.level === 'Level 2' || row.level === 'Level 3') m.num += 1;
      }
    });
  });
  if (usageMonth >= 0 && usageMonth < 12) m.monthly[usageMonth] = Math.max(0, usage);
  return m;
};

interface ManualStore { scope3: string[]; reject: string[] }
const emptyManual = (): ManualStore => ({ scope3: Array(12).fill(''), reject: Array(12).fill('') });
const asManual = (v: unknown): ManualStore => {
  const base = emptyManual();
  if (!isObj(v)) return base;
  (['scope3', 'reject'] as const).forEach(k => {
    const arr = (v as any)[k];
    if (Array.isArray(arr)) base[k] = Array.from({ length: 12 }, (_, i) => (arr[i] === undefined || arr[i] === null ? '' : String(arr[i])));
  });
  return base;
};

interface LoadedYear { months: Comp[]; chem: ChemMetrics; manual: ManualStore; hasData: boolean }

const loadUnitYear = async (unit: string, year: number, restGet?: InventoryRestGet): Promise<LoadedYear> => {
  const [elec, fuelP, fuelB, prod, water, ww, waste, air, ref, chemDoc, kpiDoc] = await Promise.all([
    fetchModule(unit, year, ['elec_solar', 'electricity_solar'], ['elec_solar', 'electricity_solar'], restGet),
    fetchModule(unit, year, ['ng_diesel_veh', 'fuel_vehicles'], ['ng_diesel_veh', 'fuel_vehicles'], restGet),
    fetchModule(unit, year, ['boiler_gen_comp', 'boiler_gen'], ['boiler_gen_comp', 'boiler_gen'], restGet),
    fetchModule(unit, year, ['prod_ops', 'production_operations'], ['prod_ops', 'production_operations', 'production'], restGet),
    fetchModule(unit, year, ['water_withdrawal', 'water'], ['water_withdrawal', 'water'], restGet),
    fetchModule(unit, year, ['wastewater_etp', 'wastewater'], ['wastewater_etp', 'wastewater'], restGet),
    fetchModule(unit, year, ['waste_mgmt', 'solid_waste', 'waste'], ['waste_mgmt', 'waste'], restGet),
    fetchModule(unit, year, ['air_emission', 'air'], ['air_emission', 'air'], restGet),
    fetchModule(unit, year, ['refrigerant_ods', 'refrigerant'], ['refrigerant_ods', 'refrigerant'], restGet),
    fetchModule(unit, year, ['chemical', 'chemical_zdhc'], ['chemical_inventory', 'chemical_zdhc', 'chemical'], restGet),
    loadInventoryPayload({
      unit, year: String(year), moduleId: 'kpi_environmental', storageKey: `kpi_${unit}_${year}_kpi_environmental`, restGet,
    }).catch(() => null),
  ]);

  const b: Buckets = { elec: [], fuel: [], prod: [], water: [], ww: [], waste: [], air: [], ref: [] };
  if (elec) b.elec = normalizeRows(elec.moduleId, elec.payload);
  if (fuelP || fuelB) {
    b.fuel = mergeFuelRows(
      fuelP ? normalizeRows(fuelP.moduleId, fuelP.payload) : [],
      fuelB ? normalizeRows(fuelB.moduleId, fuelB.payload) : [],
    );
  }
  if (prod) b.prod = normalizeRows(prod.moduleId, prod.payload);
  if (water) b.water = normalizeRows(water.moduleId, water.payload);
  if (ww) b.ww = normalizeRows(ww.moduleId, ww.payload);
  if (waste) b.waste = normalizeRows(waste.moduleId, waste.payload);
  if (air) b.air = normalizeRows(air.moduleId, air.payload);
  if (ref) b.ref = normalizeRows(ref.moduleId, ref.payload, year);

  // Legacy collections fallback
  if (restGet && (!b.elec.length || !b.fuel.length || !b.prod.length)) {
    const [e, p] = await Promise.all([
      restGet(`energy_data/${unit}_${year}`).catch(() => null),
      restGet(`production_data/${unit}_${year}`).catch(() => null),
    ]);
    const eRows = flattenRows(e?.rows);
    const pRows = flattenRows(p?.rows);
    if (!b.elec.length) b.elec = eRows;
    if (!b.fuel.length) b.fuel = eRows;
    if (!b.prod.length) b.prod = pRows;
  }

  const months = buildMonths(b);
  // Water fallback for recycled wastewater when no ETP form exists
  if (!ww) months.forEach(c => { c.wwRec = c.wwRec || c.wRecycled; });
  const chem = deriveChem(chemDoc?.payload, year);
  const manual = asManual(kpiDoc?.manual);
  const hasData = months.some(c => isActiveComp(c));
  return { months, chem, manual, hasData };
};

const loadYear = async (scope: string, year: number, restGet?: InventoryRestGet): Promise<LoadedYear> => {
  if (scope !== GROUP_UNIT) return loadUnitYear(scope, year, restGet);
  const parts = await Promise.all(FACTORIES.map(u => loadUnitYear(u, year, restGet)));
  let months = parts[0].months.map(() => emptyComp());
  const chem: ChemMetrics = { monthly: Array(12).fill(0), num: 0, den: 0, expiring: 0 };
  const manual = emptyManual();
  parts.forEach(p => {
    months = mergeUnitComps(months, p.months);
    p.chem.monthly.forEach((v, i) => { chem.monthly[i] += v; });
    chem.num += p.chem.num; chem.den += p.chem.den;
    (['scope3', 'reject'] as const).forEach(k => {
      p.manual[k].forEach((v, i) => { manual[k][i] = String(n(manual[k][i]) + n(v) || ''); });
    });
  });
  return { months, chem, manual, hasData: parts.some(p => p.hasData) };
};

// Final monthly comps: inventory + chemical + manual (Scope 3 / reject garments) injected
const finalizeMonths = (L: LoadedYear, manual: ManualStore, productionSource: 'shipment' | 'floor'): Comp[] =>
  L.months.map((c, i) => {
    const x: Comp = { ...c };
    x.pcs = productionSource === 'floor' ? x.floorPcs : x.pcs;
    x.kg = productionSource === 'floor' ? x.floorKg : x.kg;
    x.sam = productionSource === 'floor' ? x.floorSam : x.sam;
    x.scope3T = n(manual.scope3[i]);
    x.rejectKg = n(manual.reject[i]);
    x.chemKg = L.chem.monthly[i];
    x.active = isActiveComp(x);
    if (x.active) { x.zdhcNum = L.chem.num; x.zdhcDen = L.chem.den; }
    return x;
  });

// ---------- BTE (Baseline, Target, Evaluation) saved targets: long-term reduction % per resource ----------
type CatId = 'base' | 'energy' | 'ghg' | 'water' | 'waste' | 'chem' | 'air';

const scanBteTargets = (scope: string): Partial<Record<CatId, number>> => {
  const units = scope === GROUP_UNIT ? FACTORIES : [scope];
  const sums: Partial<Record<CatId, { s: number; c: number }>> = {};
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('bte_')) continue;
      const unit = units.find(u => key.startsWith(`bte_${safeKey(u)}_`));
      if (!unit) continue;
      const resource = key.split('_')[4] || '';
      const cfg = safeParse(lsGet(key));
      const pct = n(cfg?.ltPct);
      if (!(pct > 0)) continue;
      const cat: CatId | null = /ghg|carbon|emission/i.test(resource) ? 'ghg'
        : /water/i.test(resource) ? 'water'
          : /waste/i.test(resource) ? 'waste'
            : /chem/i.test(resource) ? 'chem'
              : /energy|electric|fuel|gas|diesel|solar/i.test(resource) ? 'energy' : null;
      if (!cat) continue;
      const cur = sums[cat] || { s: 0, c: 0 };
      cur.s += pct; cur.c += 1; sums[cat] = cur;
    }
  } catch { /* storage unavailable */ }
  const out: Partial<Record<CatId, number>> = {};
  (Object.keys(sums) as CatId[]).forEach(k => { const v = sums[k]; if (v && v.c) out[k] = v.s / v.c; });
  return out;
};

// ============================================================
// KPI ROW DEFINITIONS
// ============================================================
type Dir = 'lower' | 'higher' | 'none';
type Status = 'ok' | 'warn' | 'bad' | 'none';
type Basis = 'pcs' | 'kg' | 'sam' | 'person' | 'any';
type ViewMode = 'normalized' | 'absolute' | 'side';

interface Ctx { f: Factors; v: Factors }
interface RowDef {
  id: string; label: string; unit: string; cat: CatId; mode: 'abs' | 'norm' | 'base'; basis: Basis;
  kind: 'sum' | 'avg' | 'ratio'; dir: Dir; dec: number; manualKey?: 'scope3' | 'reject';
  compute: (c: Comp, x: Ctx) => number | null;
}

const pos = (v: number): number | null => (v > 0 ? v : null);
const ratio = (a: number, b: number, k = 1): number | null => (a > 0 && b > 0 ? (a * k) / b : null);
const energyMJ = (c: Comp, x: Ctx) => (c.grid + c.solar) * x.v.grid_electricity + c.ng * x.v.natural_gas
  + (c.diesel + c.vDiesel) * x.v.diesel + c.vCng * x.v.cng + c.vOct * x.v.petrol_octane;
const scope1T = (c: Comp, x: Ctx) => (c.ng * x.f.natural_gas + (c.diesel + c.vDiesel) * x.f.diesel + c.vCng * x.f.cng + c.vOct * x.f.petrol_octane) / 1000 + c.refrigerantT;
const scope2T = (c: Comp, x: Ctx) => (c.grid * x.f.grid_electricity) / 1000;
const ghgT = (c: Comp, x: Ctx) => scope1T(c, x) + scope2T(c, x) + c.scope3T;

const ROWS: RowDef[] = [
  // Production & manpower denominators
  { id: 'prod_pcs', label: 'Total Production', unit: 'Pcs', cat: 'base', mode: 'base', basis: 'any', kind: 'sum', dir: 'none', dec: 0, compute: c => pos(c.pcs) },
  { id: 'prod_kg', label: 'Total Production', unit: 'Kg', cat: 'base', mode: 'base', basis: 'any', kind: 'sum', dir: 'none', dec: 0, compute: c => pos(c.kg) },
  { id: 'manpower', label: 'Total Manpower', unit: 'Persons', cat: 'base', mode: 'base', basis: 'any', kind: 'avg', dir: 'none', dec: 0, compute: c => pos(c.manpower) },
  // Energy
  { id: 'energy_mj', label: 'Total Energy', unit: 'MJ', cat: 'energy', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: (c, x) => pos(energyMJ(c, x)) },
  { id: 'grid_kwh', label: 'Grid Electricity', unit: 'kWh', cat: 'energy', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.grid) },
  { id: 'solar_kwh', label: 'Solar Power', unit: 'kWh', cat: 'energy', mode: 'abs', basis: 'any', kind: 'sum', dir: 'higher', dec: 0, compute: c => pos(c.solar) },
  { id: 'solar_share', label: 'Solar Power Share', unit: '% of energy', cat: 'energy', mode: 'norm', basis: 'any', kind: 'ratio', dir: 'higher', dec: 1, compute: (c, x) => { const e = energyMJ(c, x); return e > 0 && (c.solar > 0 || c.grid > 0) ? Math.min(100, (c.solar * x.v.grid_electricity / e) * 100) : null; } },
  { id: 'ng_m3', label: 'Natural Gas', unit: 'm³', cat: 'energy', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.ng) },
  { id: 'diesel_l', label: 'Diesel (stationary + vehicles)', unit: 'L', cat: 'energy', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.diesel + c.vDiesel) },
  { id: 'ei_pcs', label: 'Normalized Energy', unit: 'MJ/Pcs', cat: 'energy', mode: 'norm', basis: 'pcs', kind: 'ratio', dir: 'lower', dec: 2, compute: (c, x) => ratio(energyMJ(c, x), c.pcs) },
  { id: 'ei_kg', label: 'Normalized Energy', unit: 'MJ/Kg', cat: 'energy', mode: 'norm', basis: 'kg', kind: 'ratio', dir: 'lower', dec: 2, compute: (c, x) => ratio(energyMJ(c, x), c.kg) },
  { id: 'ei_sam', label: 'Normalized Energy', unit: 'MJ/SAM', cat: 'energy', mode: 'norm', basis: 'sam', kind: 'ratio', dir: 'lower', dec: 2, compute: (c, x) => ratio(energyMJ(c, x), c.sam) },
  { id: 'ei_person', label: 'Normalized Energy', unit: 'MJ/Person', cat: 'energy', mode: 'norm', basis: 'person', kind: 'ratio', dir: 'lower', dec: 0, compute: (c, x) => ratio(energyMJ(c, x), c.manpower) },
  // GHG
  { id: 'scope1', label: 'Scope 1', unit: 'tCO₂e', cat: 'ghg', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 2, compute: (c, x) => pos(scope1T(c, x)) },
  { id: 'refrigerant_kg', label: 'Refrigerant Consumption', unit: 'kg', cat: 'ghg', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 2, compute: c => pos(c.refrigerantKg) },
  { id: 'scope2', label: 'Scope 2', unit: 'tCO₂e', cat: 'ghg', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 2, compute: (c, x) => pos(scope2T(c, x)) },
  { id: 'scope3', label: 'Scope 3 (manual entry)', unit: 'tCO₂e', cat: 'ghg', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 2, manualKey: 'scope3', compute: c => pos(c.scope3T) },
  { id: 'ghg_total', label: 'Total GHG', unit: 'tCO₂e', cat: 'ghg', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 2, compute: (c, x) => pos(ghgT(c, x)) },
  { id: 'ghg_pcs', label: 'Normalized GHG', unit: 'kg CO₂e/Pcs', cat: 'ghg', mode: 'norm', basis: 'pcs', kind: 'ratio', dir: 'lower', dec: 3, compute: (c, x) => ratio(ghgT(c, x), c.pcs, 1000) },
  { id: 'ghg_kg', label: 'Normalized GHG', unit: 'kg CO₂e/Kg', cat: 'ghg', mode: 'norm', basis: 'kg', kind: 'ratio', dir: 'lower', dec: 3, compute: (c, x) => ratio(ghgT(c, x), c.kg, 1000) },
  { id: 'ghg_sam', label: 'Normalized GHG', unit: 'kg CO₂e/SAM', cat: 'ghg', mode: 'norm', basis: 'sam', kind: 'ratio', dir: 'lower', dec: 3, compute: (c, x) => ratio(ghgT(c, x), c.sam, 1000) },
  { id: 'ghg_person', label: 'Normalized GHG', unit: 'kg CO₂e/Person', cat: 'ghg', mode: 'norm', basis: 'person', kind: 'ratio', dir: 'lower', dec: 1, compute: (c, x) => ratio(ghgT(c, x), c.manpower, 1000) },
  // Water & wastewater
  { id: 'w_mun', label: 'Municipal Water', unit: 'm³', cat: 'water', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.wMun) },
  { id: 'w_gnd', label: 'Ground Water', unit: 'm³', cat: 'water', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.wGnd) },
  { id: 'w_rain', label: 'Rain / Recycled Water', unit: 'm³', cat: 'water', mode: 'abs', basis: 'any', kind: 'sum', dir: 'higher', dec: 0, compute: c => pos(c.wRain) },
  { id: 'w_total', label: 'Total Water', unit: 'm³', cat: 'water', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.wTotal) },
  { id: 'w_prod_lpp', label: 'Production Water', unit: 'L/Pcs', cat: 'water', mode: 'norm', basis: 'pcs', kind: 'ratio', dir: 'lower', dec: 2, compute: c => ratio(c.wTotal - c.wDomestic, c.pcs, 1000) },
  { id: 'w_dom_pp', label: 'Domestic Water', unit: 'm³/Person', cat: 'water', mode: 'norm', basis: 'person', kind: 'ratio', dir: 'lower', dec: 2, compute: c => ratio(c.wDomestic, c.manpower) },
  { id: 'w_total_pp', label: 'Total Water', unit: 'm³/Person', cat: 'water', mode: 'norm', basis: 'person', kind: 'ratio', dir: 'lower', dec: 2, compute: c => ratio(c.wTotal, c.manpower) },
  { id: 'etp_m3', label: 'ETP Treated Wastewater', unit: 'm³', cat: 'water', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.etp) },
  { id: 'etp_lpp', label: 'Wastewater Intensity', unit: 'L/Pcs', cat: 'water', mode: 'norm', basis: 'pcs', kind: 'ratio', dir: 'lower', dec: 2, compute: c => ratio(c.etp, c.pcs, 1000) },
  { id: 'etp_rec_pct', label: 'Wastewater Recycled', unit: '%', cat: 'water', mode: 'norm', basis: 'any', kind: 'ratio', dir: 'higher', dec: 1, compute: c => (c.etp > 0 && c.wwRec > 0 ? Math.min(100, (c.wwRec / c.etp) * 100) : null) },
  // Waste & circularity
  { id: 'waste_nonhaz', label: 'Non-Hazardous Waste', unit: 'kg', cat: 'waste', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.nonHaz) },
  { id: 'waste_haz', label: 'Hazardous Waste', unit: 'kg', cat: 'waste', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.haz) },
  { id: 'waste_rec_pct', label: 'Recycled / Reused', unit: '%', cat: 'waste', mode: 'norm', basis: 'any', kind: 'ratio', dir: 'higher', dec: 1, compute: c => (c.wasteGen > 0 ? Math.min(100, (c.wasteRec / c.wasteGen) * 100) : null) },
  { id: 'waste_gpp', label: 'Solid Waste Intensity', unit: 'g/Pcs', cat: 'waste', mode: 'norm', basis: 'pcs', kind: 'ratio', dir: 'lower', dec: 2, compute: c => ratio(c.wasteGen, c.pcs, 1000) },
  { id: 'reject_kg', label: 'Reject Garments (manual entry)', unit: 'kg', cat: 'waste', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 1, manualKey: 'reject', compute: c => pos(c.rejectKg) },
  // Chemical
  { id: 'chem_kg', label: 'Total Chemical Used', unit: 'kg', cat: 'chem', mode: 'abs', basis: 'any', kind: 'sum', dir: 'lower', dec: 0, compute: c => pos(c.chemKg) },
  { id: 'chem_gpk', label: 'Chemical Intensity', unit: 'g/Kg', cat: 'chem', mode: 'norm', basis: 'kg', kind: 'ratio', dir: 'lower', dec: 2, compute: c => ratio(c.chemKg, c.kg, 1000) },
  { id: 'zdhc_pct', label: 'ZDHC Compliant (Level 1-3)', unit: '%', cat: 'chem', mode: 'norm', basis: 'any', kind: 'ratio', dir: 'higher', dec: 1, compute: c => (c.zdhcDen > 0 ? (c.zdhcNum / c.zdhcDen) * 100 : null) },
  { id: 'air_records', label: 'Air Monitoring Records', unit: 'records', cat: 'air', mode: 'abs', basis: 'any', kind: 'sum', dir: 'none', dec: 0, compute: c => pos(c.airReadings) },
];
const ROW_BY_ID: Record<string, RowDef> = Object.fromEntries(ROWS.map(r => [r.id, r]));

const SECTION_LABEL: Record<CatId, string> = {
  base: 'Production & Manpower Denominators',
  energy: 'Energy & Fuel KPIs',
  ghg: 'GHG Emissions KPIs',
  water: 'Water & Wastewater KPIs',
  waste: 'Waste & Circularity KPIs',
  chem: 'Chemical (ZDHC) KPIs',
  air: 'Air Emission Monitoring',
};

const statusOf = (val: number | null, tgt: number | null, dir: Dir): Status => {
  if (val === null || tgt === null || !(tgt > 0) || dir === 'none') return 'none';
  if (dir === 'lower') return val <= tgt ? 'ok' : val <= tgt * 1.05 ? 'warn' : 'bad';
  return val >= tgt ? 'ok' : val >= tgt * 0.95 ? 'warn' : 'bad';
};
const STATUS_COLOR: Record<Status, string> = { ok: C_OK, warn: C_WARN, bad: C_BAD, none: C_NEUTRAL };
const CELL_CLASS: Record<Status, string> = {
  ok: 'bg-emerald-100 text-emerald-900', warn: 'bg-amber-100 text-amber-900', bad: 'bg-rose-100 text-rose-900', none: 'text-gray-800',
};
const STATUS_TEXT: Record<Status, string> = { ok: 'On track', warn: 'Watch (≤5%)', bad: 'CAP required', none: 'No target' };

const fmt = (v: number | null | undefined, dec = 2): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dec });

interface EvalOut { monthly: (number | null)[]; ytd: number | null }
const evalRow = (def: RowDef, months: Comp[], x: Ctx, ov?: string[], mask?: boolean[]): EvalOut => {
  const monthly = months.map((c, i) => {
    const o = ov?.[i];
    if (o !== undefined && o !== '') return n(o);
    return def.compute(c, x);
  });
  const idx = monthly.map((_, i) => i).filter(i => monthly[i] !== null && (!mask || mask[i]));
  let ytd: number | null = null;
  if (idx.length) {
    const hasOv = !!ov && idx.some(i => ov[i] !== undefined && ov[i] !== '');
    if (def.kind === 'sum') ytd = idx.reduce((s, i) => s + (monthly[i] as number), 0);
    else if (def.kind === 'avg' || hasOv) ytd = idx.reduce((s, i) => s + (monthly[i] as number), 0) / idx.length;
    else ytd = def.compute(sumComps(idx.map(i => months[i])), x);
  }
  return { monthly, ytd };
};

interface RowResult {
  def: RowDef; monthly: (number | null)[]; ytd: number | null;
  annualTarget: number | null; targetSource: 'manual' | 'bte' | 'none';
  monthTarget: number | null; ytdTarget: number | null; baseYtd: number | null;
  status: Status; variancePct: number | null; unlocked: boolean; synced: boolean;
}

// ============================================================
// SVG CHARTS
// ============================================================
const Sparkline: React.FC<{ values: (number | null)[]; color: string }> = ({ values, color }) => {
  const W = 110; const H = 30;
  const nums = values.filter((v): v is number => v !== null);
  if (nums.length < 2) return <div className="h-[30px] w-[110px] text-[10px] text-gray-400">no trend yet</div>;
  const min = Math.min(...nums); const max = Math.max(...nums); const span = max - min || 1;
  const pts = values.map((v, i) => (v === null ? null : `${(i / 11) * W},${H - 3 - ((v - min) / span) * (H - 6)}`)).filter(Boolean).join(' ');
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

const ComboChart: React.FC<{ values: (number | null)[]; target: number | null; base: number | null; unit: string; dir: Dir }> = ({ values, target, base, unit, dir }) => {
  const W = 640; const H = 270; const pl = 52; const pr = 14; const pt = 16; const pb = 30;
  const nums = values.filter((v): v is number => v !== null);
  const max = Math.max(...nums, target || 0, base || 0, 0.0001) * 1.18;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const bw = ((W - pl - pr) / 12) * 0.58;
  const cx = (i: number) => pl + ((W - pl - pr) / 12) * (i + 0.5);
  const line = values.map((v, i) => (v === null ? null : `${cx(i)},${y(v)}`)).filter(Boolean).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Monthly KPI trend versus target">
      {[0, 0.25, 0.5, 0.75, 1].map(t => (
        <g key={t}>
          <line x1={pl} x2={W - pr} y1={y(max * t)} y2={y(max * t)} stroke="#e5e7eb" strokeDasharray={t === 0 ? undefined : '3 3'} />
          <text x={pl - 6} y={y(max * t) + 3} textAnchor="end" fontSize="10" fill="#6b7280">{fmt(max * t, max < 10 ? 2 : 0)}</text>
        </g>
      ))}
      {values.map((v, i) => v === null ? null : (
        <rect key={i} x={cx(i) - bw / 2} y={y(v)} width={bw} height={Math.max(1, H - pb - y(v))} rx="3" fill={STATUS_COLOR[statusOf(v, target, dir)]} opacity="0.9">
          <title>{`${MONTHS[i]}: ${fmt(v, 3)} ${unit}`}</title>
        </rect>
      ))}
      {line && <polyline points={line} fill="none" stroke="#0f172a" strokeOpacity="0.55" strokeWidth="1.5" />}
      {target !== null && <line x1={pl} x2={W - pr} y1={y(target)} y2={y(target)} stroke="#6366f1" strokeWidth="2" strokeDasharray="6 4" />}
      {base !== null && <line x1={pl} x2={W - pr} y1={y(base)} y2={y(base)} stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="2 3" />}
      {MONTHS.map((m, i) => <text key={m} x={cx(i)} y={H - 10} textAnchor="middle" fontSize="10" fill="#6b7280">{m}</text>)}
    </svg>
  );
};

interface StackSeries { name: string; color: string; values: number[] }
const StackedChart: React.FC<{ series: StackSeries[]; unit: string }> = ({ series, unit }) => {
  const W = 640; const H = 250; const pl = 56; const pr = 12; const pt = 14; const pb = 28;
  const totals = MONTHS.map((_, i) => series.reduce((s, x) => s + x.values[i], 0));
  const max = Math.max(...totals, 0.0001) * 1.1;
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const bw = ((W - pl - pr) / 12) * 0.6;
  const cx = (i: number) => pl + ((W - pl - pr) / 12) * (i + 0.5);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Monthly resource mix">
      {[0, 0.5, 1].map(t => (
        <g key={t}>
          <line x1={pl} x2={W - pr} y1={y(max * t)} y2={y(max * t)} stroke="#e5e7eb" strokeDasharray={t === 0 ? undefined : '3 3'} />
          <text x={pl - 6} y={y(max * t) + 3} textAnchor="end" fontSize="10" fill="#6b7280">{fmt(max * t, 0)}</text>
        </g>
      ))}
      {MONTHS.map((m, i) => {
        let acc = 0;
        return (
          <g key={m}>
            {series.map(s => {
              const v = s.values[i]; const y0 = y(acc); acc += v; const y1 = y(acc);
              return v > 0 ? <rect key={s.name} x={cx(i) - bw / 2} y={y1} width={bw} height={Math.max(0, y0 - y1)} fill={s.color}><title>{`${m} • ${s.name}: ${fmt(v, 0)} ${unit}`}</title></rect> : null;
            })}
            <text x={cx(i)} y={H - 9} textAnchor="middle" fontSize="10" fill="#6b7280">{m}</text>
          </g>
        );
      })}
    </svg>
  );
};

const Donut: React.FC<{ series: { name: string; color: string; value: number }[] }> = ({ series }) => {
  const total = series.reduce((s, x) => s + x.value, 0);
  const R = 46; const CIRC = 2 * Math.PI * R;
  let offset = 0;
  return (
    <svg viewBox="0 0 120 120" className="h-36 w-36 shrink-0" role="img" aria-label="Year-to-date source share">
      <circle cx="60" cy="60" r={R} fill="none" stroke="#f1f5f9" strokeWidth="16" />
      {total > 0 && series.map(s => {
        const len = (s.value / total) * CIRC;
        const el = (
          <circle key={s.name} cx="60" cy="60" r={R} fill="none" stroke={s.color} strokeWidth="16"
            strokeDasharray={`${len} ${CIRC - len}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)">
            <title>{`${s.name}: ${fmt((s.value / total) * 100, 1)}%`}</title>
          </circle>
        );
        offset += len;
        return el;
      })}
      <text x="60" y="64" textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">YTD</text>
    </svg>
  );
};

const VarianceChart: React.FC<{ items: { label: string; pct: number; status: Status }[] }> = ({ items }) => {
  const rowH = 24; const W = 640; const labelW = 190; const H = items.length * rowH + 24;
  const maxAbs = Math.min(100, Math.max(10, ...items.map(i => Math.abs(i.pct))));
  const mid = labelW + (W - labelW - 20) / 2;
  const scale = (W - labelW - 20) / 2 / maxAbs;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Variance to target by KPI">
      <line x1={mid} x2={mid} y1={4} y2={H - 16} stroke="#94a3b8" />
      {items.map((it, i) => {
        const w = Math.min(Math.abs(it.pct), maxAbs) * scale;
        const yy = 6 + i * rowH;
        return (
          <g key={it.label}>
            <text x={labelW - 8} y={yy + 13} textAnchor="end" fontSize="10.5" fill="#334155">{it.label.length > 30 ? `${it.label.slice(0, 29)}…` : it.label}</text>
            <rect x={it.pct >= 0 ? mid : mid - w} y={yy + 2} width={Math.max(1, w)} height={14} rx="3" fill={STATUS_COLOR[it.status]}>
              <title>{`${it.label}: ${it.pct > 0 ? '+' : ''}${fmt(it.pct, 1)}% vs target`}</title>
            </rect>
            <text x={it.pct >= 0 ? mid + w + 4 : mid - w - 4} y={yy + 13} textAnchor={it.pct >= 0 ? 'start' : 'end'} fontSize="10" fill="#475569">{`${it.pct > 0 ? '+' : ''}${fmt(it.pct, 1)}%`}</text>
          </g>
        );
      })}
      <text x={mid - 6} y={H - 3} textAnchor="end" fontSize="10" fill="#64748b">◄ below target</text>
      <text x={mid + 6} y={H - 3} textAnchor="start" fontSize="10" fill="#64748b">above target ►</text>
    </svg>
  );
};

// ============================================================
// ENVIRONMENTAL KPI DASHBOARD
// ============================================================
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'normalized', label: 'Normalized Intensity KPI' },
  { id: 'absolute', label: 'Absolute Consumption KPI' },
  { id: 'side', label: 'Side-by-Side Comparison' },
];
const BASES: { id: Basis; label: string }[] = [
  { id: 'pcs', label: 'per Pcs' }, { id: 'kg', label: 'per Kg' }, { id: 'sam', label: 'per SAM' }, { id: 'person', label: 'per Person' },
];
const CATEGORY_PILLS: { id: 'all' | CatId; label: string }[] = [
  { id: 'all', label: 'All Environmental KPIs' },
  { id: 'energy', label: 'Energy & Fuel' },
  { id: 'ghg', label: 'GHG Emissions' },
  { id: 'water', label: 'Water & Wastewater' },
  { id: 'waste', label: 'Waste & Circularity' },
  { id: 'chem', label: 'Chemical (ZDHC)' },
  { id: 'air', label: 'Air Emissions' },
];

interface CardDef { id: string; title: string; icon: React.ElementType; primary: string; secondary: string; accent: string }
const CARDS: CardDef[] = [
  { id: 'energy', title: 'Specific Energy Intensity', icon: Zap, primary: 'ei_pcs', secondary: 'ei_kg', accent: '#f59e0b' },
  { id: 'ghg', title: 'Carbon / GHG Intensity', icon: Wind, primary: 'ghg_pcs', secondary: 'ghg_kg', accent: '#64748b' },
  { id: 'water', title: 'Specific Water Consumption', icon: Droplets, primary: 'w_prod_lpp', secondary: 'w_dom_pp', accent: '#0ea5e9' },
  { id: 'ww', title: 'Wastewater & ETP Intensity', icon: Layers, primary: 'etp_lpp', secondary: 'etp_rec_pct', accent: '#14b8a6' },
  { id: 'waste', title: 'Solid Waste & Recycling Rate', icon: Trash2, primary: 'waste_gpp', secondary: 'waste_rec_pct', accent: '#a855f7' },
  { id: 'chem', title: 'Chemical Intensity & ZDHC', icon: FlaskConical, primary: 'chem_gpk', secondary: 'zdhc_pct', accent: '#ec4899' },
];

const TREND_TABS: { id: string; label: string; rowId: string }[] = [
  { id: 'energy', label: 'Energy Intensity', rowId: 'ei_pcs' },
  { id: 'ghg', label: 'GHG Intensity', rowId: 'ghg_pcs' },
  { id: 'water', label: 'Water Intensity', rowId: 'w_prod_lpp' },
  { id: 'waste', label: 'Waste Rate', rowId: 'waste_gpp' },
];

const printCss = `
@media print {
  @page { size: A3 landscape; margin: 10mm; }
  body * { visibility: hidden !important; }
  #env-kpi-print, #env-kpi-print * { visibility: visible !important; }
  #env-kpi-print { position: absolute; left: 0; top: 0; width: 100%; }
  .no-print { display: none !important; }
  .print-only { display: block !important; }
  .print-flex { display: flex !important; }
  #env-kpi-print .overflow-x-auto { overflow: visible !important; }
  #env-kpi-print * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
.print-only { display: none; }
.print-flex { display: none; }
`;

const EnvironmentalKpiDashboard: React.FC<KpiManagementProps> = ({
  selectedUnit, unitFullName, selectedYear, userRole, restGet, restSet,
}) => {
  const moduleId = 'kpi_environmental';
  const isViewer = userRole === 'viewer';
  const [scope, setScope] = useState(selectedUnit);
  useEffect(() => { setScope(selectedUnit); }, [selectedUnit]);
  const isGroup = scope === GROUP_UNIT;
  const year = Number(selectedYear) || new Date().getFullYear();
  const [baseYear, setBaseYear] = useState(year - 1);
  useEffect(() => { setBaseYear(year - 1); }, [year]);
  const storageKey = `kpi_${scope}_${selectedYear}_${moduleId}`;

  // UI state
  const [viewMode, setViewMode] = useState<ViewMode>('normalized');
  const [basis, setBasis] = useState<Basis>('pcs');
  const [productionSource, setProductionSource] = useState<'shipment' | 'floor'>('shipment');
  const [category, setCategory] = useState<'all' | CatId>('all');
  const [trendTab, setTrendTab] = useState('energy');
  const [mixTab, setMixTab] = useState<'energy' | 'water'>('energy');

  // Persisted state
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [manual, setManual] = useState<ManualStore>(emptyManual());
  const [overrides, setOverrides] = useState<Record<string, string[]>>({});
  const [unlocked, setUnlocked] = useState<Record<string, boolean>>({});
  const [legacy, setLegacy] = useState<unknown>({});
  const [loadedKey, setLoadedKey] = useState('');

  // Live inventory data
  const [data, setData] = useState<LoadedYear | null>(null);
  const [baseData, setBaseData] = useState<LoadedYear | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [tick, setTick] = useState(0);
  const [factors, setFactors] = useState<Factors>(DEFAULT_FACTORS);
  const [ncv, setNcv] = useState<Factors>(DEFAULT_NCV);
  const [signedBy, setSignedBy] = useState({ prepared: '', reviewed: '', approved: '' });

  const { status, error, saveNow } = useHybridAutoSave({
    unit: scope,
    year: selectedYear,
    moduleId,
    storageKey,
    payload: {
      values: legacy,
      methodology: viewMode === 'absolute' ? 'absolute' : 'normalized',
      viewMode, basis, targets, manual, overrides, unlocked,
    },
    restGet,
    restSet,
    enabled: !isViewer,
    ready: loadedKey === storageKey,
  });

  // Load saved KPI document (targets, manual entries, locks)
  useEffect(() => {
    let cancelled = false;
    setLoadedKey('');
    void loadInventoryPayload({ unit: scope, year: selectedYear, moduleId, storageKey, restGet }).then((payload) => {
      if (cancelled) return;
      setLegacy(payload?.values ?? {});
      setTargets(isObj(payload?.targets) ? Object.fromEntries(Object.entries(payload.targets).map(([k, v]) => [k, String(v ?? '')])) : {});
      setManual(asManual(payload?.manual));
      setOverrides(isObj(payload?.overrides) ? (payload.overrides as Record<string, string[]>) : {});
      setUnlocked(isObj(payload?.unlocked) ? (payload.unlocked as Record<string, boolean>) : {});
      if (payload?.viewMode === 'normalized' || payload?.viewMode === 'absolute' || payload?.viewMode === 'side') setViewMode(payload.viewMode);
      else if (payload?.methodology === 'absolute') setViewMode('absolute');
      if (payload?.basis === 'pcs' || payload?.basis === 'kg' || payload?.basis === 'sam' || payload?.basis === 'person') setBasis(payload.basis);
      setLoadedKey(storageKey);
    });
    return () => { cancelled = true; };
  }, [moduleId, restGet, scope, selectedYear, storageKey]);

  // Load inventory data (current + base year) — Firestore first, localStorage fallback
  useEffect(() => {
    let off = false;
    setLoading(true);
    Promise.all([loadYear(scope, year, restGet), loadYear(scope, baseYear, restGet)]).then(([a, b]) => {
      if (off) return;
      setData(a); setBaseData(b); setSyncedAt(new Date()); setLoading(false);
    }).catch(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [scope, year, baseYear, restGet, tick]);

  // Emission factors & NCV (same sources as the dashboard)
  useEffect(() => {
    let off = false;
    if (!restGet) return undefined;
    restGet('settings/emission_factors').then(ef => {
      if (off || !ef) return;
      setFactors({
        grid_electricity: n(ef.grid_electricity) || DEFAULT_FACTORS.grid_electricity,
        natural_gas: n(ef.natural_gas) || DEFAULT_FACTORS.natural_gas,
        diesel: n(ef.diesel) || DEFAULT_FACTORS.diesel,
        petrol_octane: n(ef.petrol_octane) || DEFAULT_FACTORS.petrol_octane,
        cng: n(ef.cng) || DEFAULT_FACTORS.cng,
      });
    }).catch(() => undefined);
    const pick = (o: any): Factors | null => {
      if (!isObj(o)) return null;
      const out = { ...DEFAULT_NCV }; let found = false;
      (Object.keys(DEFAULT_NCV) as (keyof Factors)[]).forEach(k => { if (n(o[k]) > 0) { out[k] = n(o[k]); found = true; } });
      return found ? out : null;
    };
    const local = pick(safeParse(lsGet(`ncv_factors_${year}`))) || pick(safeParse(lsGet('ncv_factors')));
    if (local) setNcv(local);
    else restGet('settings/ncv_factors').then(r => { if (!off) { const p = pick(r); if (p) setNcv(p); } }).catch(() => undefined);
    return () => { off = true; };
  }, [restGet, year]);

  const ctx: Ctx = useMemo(() => ({ f: factors, v: ncv }), [factors, ncv]);
  const bteTargets = useMemo(() => scanBteTargets(scope), [scope, tick]);

  // Effective monthly records
  const ownManual = isGroup ? (data?.manual ?? emptyManual()) : manual;
  const months = useMemo(() => (data ? finalizeMonths(data, ownManual, productionSource) : Array.from({ length: 12 }, () => emptyComp())), [data, ownManual, productionSource]);
  const baseMonths = useMemo(() => (baseData ? finalizeMonths(baseData, baseData.manual, productionSource) : Array.from({ length: 12 }, () => emptyComp())), [baseData, productionSource]);
  const mask = useMemo(() => months.map(c => c.active), [months]);
  const activeCount = mask.filter(Boolean).length;

  const results: RowResult[] = useMemo(() => ROWS.map(def => {
    const ov = !isGroup && unlocked[def.id] ? overrides[def.id] : undefined;
    const cur = evalRow(def, months, ctx, ov);
    const baseAligned = evalRow(def, baseMonths, ctx, undefined, mask.some(Boolean) ? mask : undefined);
    const baseFull = evalRow(def, baseMonths, ctx);
    const manualTarget = targets[def.id] !== undefined && targets[def.id] !== '' ? n(targets[def.id]) : null;
    let annual: number | null = manualTarget !== null && manualTarget > 0 ? manualTarget : null;
    let source: RowResult['targetSource'] = annual !== null ? 'manual' : 'none';
    if (annual === null && def.dir === 'lower' && def.cat !== 'base') {
      const pct = bteTargets[def.cat];
      if (pct && baseFull.ytd !== null && baseFull.ytd > 0) { annual = baseFull.ytd * (1 - pct / 100); source = 'bte'; }
    }
    const monthTarget = annual === null ? null : def.kind === 'sum' ? annual / 12 : annual;
    const nonNull = cur.monthly.filter(v => v !== null).length;
    const ytdTarget = annual === null ? null : def.kind === 'sum' ? (annual / 12) * nonNull : annual;
    const st = statusOf(cur.ytd, ytdTarget, def.dir);
    const refForVar = ytdTarget ?? baseAligned.ytd;
    const variancePct = cur.ytd !== null && refForVar !== null && refForVar > 0 ? ((cur.ytd - refForVar) / refForVar) * 100 : null;
    return {
      def, monthly: cur.monthly, ytd: cur.ytd, annualTarget: annual, targetSource: source, monthTarget, ytdTarget,
      baseYtd: baseAligned.ytd, status: st, variancePct, unlocked: !!ov || (!isGroup && !!unlocked[def.id]),
      synced: !def.manualKey,
    };
  }), [months, baseMonths, ctx, overrides, unlocked, targets, bteTargets, isGroup, mask]);
  const resById = useMemo(() => Object.fromEntries(results.map(r => [r.def.id, r])) as Record<string, RowResult>, [results]);

  // ----- editing handlers -----
  const setTarget = (id: string, v: string) => { if (!isViewer) setTargets(p => ({ ...p, [id]: v })); };
  const setManualCell = (key: 'scope3' | 'reject', i: number, v: string) => {
    if (isViewer || isGroup) return;
    setManual(p => ({ ...p, [key]: p[key].map((x, j) => (j === i ? v : x)) }));
  };
  const setOverrideCell = (id: string, i: number, v: string) => {
    if (isViewer || isGroup) return;
    setOverrides(p => {
      const arr = p[id] ? [...p[id]] : Array(12).fill('');
      arr[i] = v;
      return { ...p, [id]: arr };
    });
  };
  const toggleLock = (id: string) => { if (!isViewer && !isGroup) setUnlocked(p => ({ ...p, [id]: !p[id] })); };

  // ----- visible rows -----
  const visibleRows = useMemo(() => results.filter(r => {
    const d = r.def;
    if (d.cat !== 'base' && category !== 'all' && d.cat !== category) return false;
    if (d.cat === 'base') return true;
    if (viewMode === 'absolute') return d.mode === 'abs';
    if (viewMode === 'normalized') return d.mode === 'norm' && (d.basis === 'any' || d.basis === basis);
    return true;
  }), [results, category, viewMode, basis]);

  const sections = useMemo(() => (['base', 'energy', 'ghg', 'water', 'waste', 'chem', 'air'] as CatId[])
    .map(cat => ({ cat, rows: visibleRows.filter(r => r.def.cat === cat) })).filter(s => s.rows.length), [visibleRows]);

  // ----- chart data -----
  const trend = TREND_TABS.find(t => t.id === trendTab) || TREND_TABS[0];
  const trendRes = resById[trend.rowId];

  const energySeries: StackSeries[] = useMemo(() => [
    { name: 'Grid', color: '#6366f1', values: months.map(c => c.grid * ncv.grid_electricity) },
    { name: 'Solar', color: '#facc15', values: months.map(c => c.solar * ncv.grid_electricity) },
    { name: 'Natural Gas', color: '#38bdf8', values: months.map(c => c.ng * ncv.natural_gas + c.vCng * ncv.cng) },
    { name: 'Diesel', color: '#f97316', values: months.map(c => (c.diesel + c.vDiesel) * ncv.diesel + c.vOct * ncv.petrol_octane) },
  ], [months, ncv]);
  const waterSeries: StackSeries[] = useMemo(() => [
    { name: 'Municipal', color: '#0ea5e9', values: months.map(c => c.wMun) },
    { name: 'Ground', color: '#14b8a6', values: months.map(c => c.wGnd) },
    { name: 'Rain / Recycled', color: '#a3e635', values: months.map(c => c.wRain) },
  ], [months]);
  const mixSeries = mixTab === 'energy' ? energySeries : waterSeries;
  const mixUnit = mixTab === 'energy' ? 'MJ' : 'm³';

  const varianceItems = useMemo(() => results
    .filter(r => r.def.cat !== 'base' && r.status !== 'none' && r.variancePct !== null && r.targetSource !== 'none')
    .map(r => {
      const raw = r.variancePct as number;
      // Orient so that "beating target" is always green regardless of direction
      return { label: `${r.def.label} (${r.def.unit})`, pct: raw, status: r.status };
    })
    .sort((a, b) => a.pct - b.pct).slice(0, 18), [results]);
  const capCount = varianceItems.filter(i => i.status === 'bad').length;

  // ----- exports -----
  const exportExcel = () => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const head = ['KPI', 'Unit', ...MONTHS, 'YTD Total / Avg', 'Annual Target', 'Target Source', 'Status'];
    const body = results.map(r => [
      r.def.label, r.def.unit, ...r.monthly.map(v => (v === null ? '—' : String(Number(v.toFixed(r.def.dec + 2))))),
      r.ytd === null ? '—' : String(Number(r.ytd.toFixed(r.def.dec + 2))),
      r.annualTarget === null ? '—' : String(Number(r.annualTarget.toFixed(r.def.dec + 2))),
      r.targetSource, STATUS_TEXT[r.status],
    ]);
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body>
<h3>Epyllion Group - Environmental Monthly KPI Tracking</h3>
<p>${esc(isGroup ? GROUP_LABEL : `${unitFullName === scope ? scope : (scope === selectedUnit ? unitFullName : scope)} (${scope})`)} - FY ${year} - Base year ${baseYear}</p>
<table border="1"><thead><tr>${head.map(h => `<th style="background:#047857;color:#fff">${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${body.map(r => `<tr>${r.map(c => `<td>${esc(String(c))}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Environmental_KPI_${safeKey(scope)}_${year}.xls`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const brandLogo = lsGet('corporate_brand_logo') || '/epyllion-logo.png';
  const scopeName = isGroup ? GROUP_LABEL : (scope === selectedUnit ? `${unitFullName} (${scope})` : scope);
  const syncedLabel = syncedAt ? syncedAt.toLocaleTimeString() : '—';

  const cellTone = (r: RowResult, v: number | null): Status => (v === null ? 'none' : statusOf(v, r.monthTarget, r.def.dir));

  return (
    <div id="env-kpi-print" className="space-y-5">
      <style>{printCss}</style>

      {/* PRINT HEADER (logo top-left) */}
      <div className="print-flex items-center justify-between border-b-2 border-emerald-700 pb-3">
        <img src={brandLogo} alt="Epyllion" style={{ height: 52, width: 'auto' }} onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        <div className="text-right">
          <div className="text-lg font-bold text-emerald-800">Environmental Monthly KPI Tracking Report</div>
          <div className="text-xs text-gray-600">{scopeName} • FY {year} • Base year {baseYear}</div>
        </div>
      </div>

      {/* 1. CONTROL BAR */}
      <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-sky-50 p-5 shadow-sm no-print">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-600">
              <BarChart3 size={14} /> KPI Management
            </div>
            <h2 className="text-xl font-bold text-gray-800">Environmental Monthly KPI Tracking Dashboard</h2>
            <p className="mt-1 text-sm font-medium text-gray-500">{scopeName} &bull; FY {year}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {['HIGG FEM 4.0', 'GRI 302 / 303 / 305 / 306', 'SBTi', 'ZDHC MRSL'].map(t => (
                <span key={t} className="rounded-full border border-emerald-200 bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">{t}</span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="env-kpi-scope">Unit scope</label>
            <select id="env-kpi-scope" value={scope} onChange={e => setScope(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500">
              <option value={GROUP_UNIT}>{GROUP_LABEL}</option>
              {FACTORIES.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
            <label className="sr-only" htmlFor="env-kpi-base">Base year</label>
            <select id="env-kpi-base" value={baseYear} onChange={e => setBaseYear(Number(e.target.value))} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500">
              {Array.from({ length: 8 }, (_, i) => year - 1 - i).map(y => <option key={y} value={y}>Base year {y}</option>)}
            </select>
            <button type="button" onClick={() => setTick(t => t + 1)} title="Re-sync from Inventory Management" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Sync
            </button>
            {!isViewer && (
              <button type="button" onClick={() => { void saveNow(); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow hover:bg-emerald-700">
                <Save size={15} /> Save KPI Data
              </button>
            )}
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              <Printer size={14} /> Print / PDF
            </button>
            <button type="button" onClick={exportExcel} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
              <FileSpreadsheet size={14} /> Excel (.xls)
            </button>
            <InventorySaveStatus status={status} error={error} />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-gray-500">View</span>
          <label className="ml-1 inline-flex items-center gap-2 text-xs font-semibold text-gray-600">
            Production denominator
            <select value={productionSource} onChange={event => setProductionSource(event.target.value as 'shipment' | 'floor')}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700">
              <option value="shipment">Production (Shipment)</option>
              <option value="floor">Actual Production (Floor)</option>
            </select>
          </label>
          {VIEW_MODES.map(m => (
            <button key={m.id} type="button" onClick={() => setViewMode(m.id)} className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${viewMode === m.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}>{m.label}</button>
          ))}
          {viewMode === 'normalized' && (
            <div className="ml-1 flex items-center gap-1 rounded-lg bg-white/70 p-1 ring-1 ring-gray-200">
              {BASES.map(b => (
                <button key={b.id} type="button" onClick={() => setBasis(b.id)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${basis === b.id ? 'bg-sky-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}>{b.label}</button>
              ))}
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {CATEGORY_PILLS.map(p => (
            <button key={p.id} type="button" onClick={() => setCategory(p.id)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${category === p.id ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'}`}>{p.label}</button>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-gray-500">
          {loading ? 'Syncing inventory records…' : `Actuals auto-synced from Inventory Management (Firestore / local drafts) at ${syncedLabel}.`}
          {' '}{data && !data.hasData && !loading ? 'No inventory data found for this scope and year yet. ' : ''}
          Locked cells are auto-synced; unlock a row to apply a manual override.
          {isGroup ? ' Group view is read-only for actuals: consolidated from all 10 units.' : ''}
        </p>
      </div>

      {/* 2. SUMMARY CARDS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {CARDS.map(card => {
          const p = resById[card.primary]; const s = resById[card.secondary];
          const Icon = card.icon;
          const better = p.variancePct === null ? null : p.def.dir === 'higher' ? p.variancePct >= 0 : p.variancePct <= 0;
          const tone = p.variancePct === null ? 'bg-gray-100 text-gray-600' : better ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700';
          const refLabel = p.targetSource !== 'none' ? 'vs target' : 'vs base year';
          return (
            <div key={card.id} className="rounded-2xl border border-white/70 bg-white/70 p-4 shadow-lg backdrop-blur-md ring-1 ring-gray-200/70">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: `${card.accent}22`, color: card.accent }}><Icon size={16} /></span>
                  <h3 className="text-[12px] font-bold leading-tight text-gray-800">{card.title}</h3>
                </div>
                <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${tone}`}>
                  {p.variancePct === null ? 'n/a' : (<>{p.variancePct > 0 ? <TrendingUp size={10} /> : <TrendingDown size={10} />}{p.variancePct > 0 ? '+' : ''}{fmt(p.variancePct, 1)}%</>)}
                </span>
              </div>
              <div className="mt-3 flex items-end justify-between gap-2">
                <div>
                  <div className="text-2xl font-extrabold tabular-nums text-gray-900">{fmt(p.ytd, p.def.dec)}</div>
                  <div className="text-[10px] font-semibold text-gray-500">{p.def.unit} • YTD actual</div>
                </div>
                <Sparkline values={p.monthly} color={card.accent} />
              </div>
              <div className="mt-2 text-[11px] text-gray-600">
                <span className="font-semibold">{fmt(s.ytd, s.def.dec)}</span> {s.def.unit}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-0.5 border-t border-gray-200/70 pt-2 text-[10px] text-gray-500">
                <span>Annual target</span><span className="text-right font-semibold text-gray-700">{p.annualTarget === null ? '—' : fmt(p.annualTarget, p.def.dec)}</span>
                <span>Base {baseYear}</span><span className="text-right font-semibold text-gray-700">{fmt(p.baseYtd, p.def.dec)}</span>
                <span>Variance</span><span className="text-right font-semibold text-gray-700">{refLabel}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. TRACKING MATRIX */}
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-gray-800">12-Month KPI Tracking Matrix — {scopeName} • {year}</h3>
            <p className="text-[11px] text-gray-500">Cells compare with the monthly target benchmark (annual target ÷ 12 for totals; full target for intensities).</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-emerald-300" /> Within / below target</span>
            <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-amber-300" /> Within 5%</span>
            <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded bg-rose-300" /> Exceeds target</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1500px] border-collapse text-xs">
            <thead className="bg-gray-50 text-gray-700">
              <tr>
                <th className="sticky left-0 z-10 min-w-[230px] border-b border-gray-200 bg-gray-50 px-3 py-2 text-left font-semibold">KPI</th>
                <th className="border-b border-gray-200 px-2 py-2 text-left font-semibold">Unit</th>
                {MONTHS.map(m => <th key={m} className="border-b border-gray-200 px-1 py-2 text-right font-semibold">{m}</th>)}
                <th className="border-b border-gray-200 bg-emerald-50 px-2 py-2 text-right font-semibold">YTD Total / Avg</th>
                <th className="border-b border-gray-200 px-2 py-2 text-right font-semibold">Annual Target</th>
                <th className="border-b border-gray-200 px-2 py-2 text-left font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {sections.length === 0 && (
                <tr><td colSpan={17} className="px-4 py-8 text-center text-gray-500">No KPIs match the current filter.</td></tr>
              )}
              {sections.map(sec => (
                <React.Fragment key={sec.cat}>
                  <tr><td colSpan={17} className="bg-emerald-700 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-white">{SECTION_LABEL[sec.cat]}</td></tr>
                  {sec.rows.map(r => {
                    const d = r.def;
                    const manualRow = !!d.manualKey;
                    const lockedCell = isViewer || isGroup || (!manualRow && !unlocked[d.id]);
                    return (
                      <tr key={d.id} className="border-b border-gray-100 hover:bg-gray-50/60">
                        <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-medium text-gray-800">
                          <div className="flex items-center gap-1.5">
                            {!manualRow && (
                              <button type="button" onClick={() => toggleLock(d.id)} disabled={isViewer || isGroup} title={unlocked[d.id] ? 'Unlocked: manual override active' : 'Auto-synced from inventory (locked). Click to override.'} className="text-gray-400 hover:text-emerald-600 disabled:cursor-not-allowed no-print">
                                {unlocked[d.id] && !isGroup ? <Unlock size={12} className="text-amber-600" /> : <Lock size={12} />}
                              </button>
                            )}
                            <span>{d.label}</span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-gray-500">{d.unit}</td>
                        {r.monthly.map((v, i) => {
                          const tone = cellTone(r, v);
                          const editable = !lockedCell && d.cat !== 'base';
                          const rawVal = manualRow ? manual[d.manualKey as 'scope3' | 'reject'][i] : (overrides[d.id]?.[i] ?? '');
                          return (
                            <td key={i} className={`px-1 py-1 text-right tabular-nums ${CELL_CLASS[tone]}`}>
                              {editable ? (
                                <input
                                  type="number" step="any" value={rawVal} placeholder={v === null ? '—' : fmt(v, d.dec)}
                                  onChange={e => (manualRow ? setManualCell(d.manualKey as 'scope3' | 'reject', i, e.target.value) : setOverrideCell(d.id, i, e.target.value))}
                                  aria-label={`${d.label} ${MONTHS[i]}`}
                                  className="w-16 rounded border border-gray-300 bg-white/80 px-1 py-0.5 text-right text-xs text-gray-900 focus:border-emerald-500 focus:outline-none"
                                />
                              ) : (
                                <span className="px-1">{v === null ? '—' : fmt(v, d.dec)}</span>
                              )}
                            </td>
                          );
                        })}
                        <td className={`bg-emerald-50/60 px-2 py-1.5 text-right font-bold tabular-nums ${CELL_CLASS[r.status]}`}>{fmt(r.ytd, d.dec)}</td>
                        <td className="px-2 py-1 text-right">
                          {d.dir === 'none' ? <span className="text-gray-400">—</span> : (
                            <div className="flex flex-col items-end">
                              <input
                                type="number" step="any" value={targets[d.id] ?? ''} disabled={isViewer}
                                placeholder={r.annualTarget === null ? 'set' : fmt(r.annualTarget, d.dec)}
                                onChange={e => setTarget(d.id, e.target.value)} aria-label={`${d.label} annual target`}
                                className="w-20 rounded border border-gray-300 px-1 py-0.5 text-right text-xs text-gray-800 focus:border-emerald-500 focus:outline-none disabled:bg-gray-50"
                              />
                              {r.targetSource === 'bte' && <span className="text-[9px] font-semibold text-indigo-600">from BTE</span>}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold" style={{ color: STATUS_COLOR[r.status] }}>
                            <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[r.status] }} />{STATUS_TEXT[r.status]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-gray-100 px-4 py-2 text-[10px] text-gray-500">
          YTD intensities are re-computed from aggregated numerators and denominators (weighted, not averaged). Manpower shows the average of reporting months.
          {activeCount > 0 ? ` ${activeCount} month(s) reporting.` : ''} Scope 3 and reject garments are manual entries; Group view sums each unit's saved entries.
        </p>
      </div>

      {/* 4. CHARTS */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Chart 1 */}
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-gray-800">Monthly KPI Trend vs. Target</h3>
              <p className="text-[11px] text-gray-500">{trendRes.def.label} ({trendRes.def.unit}) • bars coloured by target status</p>
            </div>
            <div className="flex flex-wrap gap-1 no-print">
              {TREND_TABS.map(t => (
                <button key={t.id} type="button" onClick={() => setTrendTab(t.id)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${trendTab === t.id ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{t.label}</button>
              ))}
            </div>
          </div>
          <ComboChart values={trendRes.monthly} target={trendRes.monthTarget} base={trendRes.def.kind === 'sum' ? null : resById[trend.rowId].baseYtd} unit={trendRes.def.unit} dir={trendRes.def.dir} />
          <div className="mt-1 flex flex-wrap gap-3 text-[10px] font-semibold text-gray-500">
            <span className="inline-flex items-center gap-1"><span className="h-0.5 w-5 bg-indigo-500" /> Target</span>
            <span className="inline-flex items-center gap-1"><span className="h-0.5 w-5 bg-slate-400" /> Base {baseYear}</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: C_OK }} /> On track</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: C_WARN }} /> Within 5%</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: C_BAD }} /> Exceeds</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: C_NEUTRAL }} /> No target set</span>
          </div>
        </div>

        {/* Chart 2 */}
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-gray-800">Monthly Resource Mix Breakdown</h3>
              <p className="text-[11px] text-gray-500">{mixTab === 'energy' ? 'Energy source mix (MJ): Grid • Solar • Gas • Diesel' : 'Water source mix (m³): Municipal • Ground • Rain / Recycled'}</p>
            </div>
            <div className="flex gap-1 no-print">
              {(['energy', 'water'] as const).map(t => (
                <button key={t} type="button" onClick={() => setMixTab(t)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${mixTab === t ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{t === 'energy' ? 'Energy Mix' : 'Water Mix'}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-col items-center gap-3 lg:flex-row">
            <div className="w-full flex-1"><StackedChart series={mixSeries} unit={mixUnit} /></div>
            <div className="flex flex-col items-center gap-2">
              <Donut series={mixSeries.map(s => ({ name: s.name, color: s.color, value: s.values.reduce((a, b) => a + b, 0) }))} />
              <div className="space-y-0.5 text-[10px] font-semibold text-gray-600">
                {mixSeries.map(s => {
                  const tot = mixSeries.reduce((a, x) => a + x.values.reduce((p, q) => p + q, 0), 0);
                  const v = s.values.reduce((a, b) => a + b, 0);
                  return <div key={s.name} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}: {tot > 0 ? fmt((v / tot) * 100, 1) : '—'}%</div>;
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Chart 3 */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-gray-800">Target Achievement &amp; Variance</h3>
            <p className="text-[11px] text-gray-500">YTD variance to target per KPI. Green = beating target, amber = within 5%, red = needs CAP intervention.</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${capCount > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
            {varianceItems.length ? `${capCount} KPI(s) need CAP intervention` : 'No targets set yet'}
          </span>
        </div>
        {varianceItems.length ? <VarianceChart items={varianceItems} /> : (
          <p className="py-8 text-center text-sm text-gray-500">Enter annual targets in the matrix (or save a reduction target in Baseline, Target, Evaluation) to see which KPIs are beating target.</p>
        )}
      </div>

      {/* PRINT SIGNATURE FOOTER */}
      <div className="print-only mt-6 border-t-2 border-emerald-700 pt-4">
        <div className="grid grid-cols-3 gap-8 text-xs text-gray-700">
          {([['prepared', 'Prepared by'], ['reviewed', 'Reviewed by'], ['approved', 'Approved by']] as const).map(([k, l]) => (
            <div key={k}>
              <div className="h-10 border-b border-gray-500">{signedBy[k]}</div>
              <div className="mt-1 font-semibold">{l}</div>
              <div className="text-[10px] text-gray-500">Name / Signature / Date</div>
            </div>
          ))}
        </div>
        <div className="mt-3 text-[10px] text-gray-500">Generated {new Date().toLocaleString()} • Epyllion Group Sustainability Portal • HIGG FEM 4.0 / GRI / SBTi / ZDHC aligned</div>
      </div>

      {/* Optional signatory names (screen only; printed in footer) */}
      <div className="no-print flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
        <Recycle size={12} className="text-emerald-600" /> Report signatories (optional, printed in footer):
        {([['prepared', 'Prepared by'], ['reviewed', 'Reviewed by'], ['approved', 'Approved by']] as const).map(([k, l]) => (
          <input key={k} value={signedBy[k]} onChange={e => setSignedBy(p => ({ ...p, [k]: e.target.value }))} placeholder={l} aria-label={l} className="w-32 rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 focus:border-emerald-500 focus:outline-none" />
        ))}
      </div>
    </div>
  );
};

// ============================================================
// ROUTER
// ============================================================
const KpiManagement: React.FC<KpiManagementProps> = (props) => {
  const moduleId = props.activeSubModule === 'kpi_absolute' || props.activeSubModule === 'kpi_normalized'
    ? 'kpi_environmental'
    : props.activeSubModule;
  if (moduleId === 'kpi_administrative' || moduleId === 'kpi_hr' || moduleId === 'kpi_compliance') {
    return <GenericKpiModule {...props} activeSubModule={moduleId} />;
  }
  return <EnvironmentalKpiDashboard {...props} activeSubModule="kpi_environmental" />;
};

export default KpiManagement;