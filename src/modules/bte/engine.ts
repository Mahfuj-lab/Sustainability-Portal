// ============================================================
// BTE ENGINE — inventory loading, unit conversion, KPI math
// Pure TypeScript (no React). Reads the same Firestore docs / localStorage
// drafts that the Inventory Management forms write.
// ============================================================
import { extractInventoryPayload } from '../../utils/inventoryDataEntry';

export type InventoryRestGet = (path: string) => Promise<any>;

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const YEARS = [2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];

export const UNIT_NAMES: Record<string, string> = {
  EKWL: 'Epyllion Knitwears Ltd.', DKL: 'Dekko Knitwears Ltd.', DDL: 'Dazzling Dresses Ltd.',
  'EKWL-HW': 'Epyllion Knitwears Ltd. (HW)', ESL: 'Epyllion Style Ltd.',
  'ESL-Extention': 'Epyllion Style Ltd.(Extention)', EFL: 'Epyllion Fabrics Ltd.',
  EKL: 'Epyllion Knitex Ltd.', EPL: 'Epyllion Limited.', EWL: 'Epyllion Washing Ltd.',
};
export const UNIT_CODES = Object.keys(UNIT_NAMES);

// Fixed conversion factors requested in the specification
export const KWH_TO_MJ = 3.6;
export const M3_TO_MJ = 38.3;
export const L_TO_MJ = 35.8;

export type Mode = 'Normalized' | 'Absolute';
export type Category = 'Production' | 'Domestic';
export type DenomKind = 'Pcs' | 'Kg' | 'SAM' | 'Manpower';
export type ResourceId =
  | 'total_energy' | 'total_water' | 'total_waste' | 'elec' | 'ng' | 'diesel'
  | 'water_withdrawal' | 'wastewater' | 'ghg' | 'waste_generation' | 'waste_disposal' | 'process_electricity';

export interface ResourceDef {
  id: ResourceId; label: string; units: string[]; baseUnit: string;
  usesCategory?: boolean; categoryOptions?: string[]; waste?: boolean; water?: boolean;
  process?: boolean;
}
export const RESOURCES: ResourceDef[] = [
  { id: 'total_energy', label: 'Total Energy', units: ['MJ', 'kWh'], baseUnit: 'MJ' },
  { id: 'total_water', label: 'Total Water', units: ['m³'], baseUnit: 'm³' },
  { id: 'total_waste', label: 'Total Waste', units: ['kg', 'Ton'], baseUnit: 'kg', waste: true },
  { id: 'elec', label: 'Purchase Electricity', units: ['kWh', 'MJ'], baseUnit: 'kWh', usesCategory: true },
  { id: 'ng', label: 'Natural Gas', units: ['m³', 'MJ'], baseUnit: 'm³', usesCategory: true },
  { id: 'diesel', label: 'Diesel Consumption', units: ['L', 'MJ'], baseUnit: 'L', usesCategory: true },
  { id: 'water_withdrawal', label: 'Water Withdrawal', units: ['m³'], baseUnit: 'm³', usesCategory: true, water: true },
  { id: 'wastewater', label: 'Wastewater & ETP', units: ['m³'], baseUnit: 'm³', usesCategory: true },
  { id: 'ghg', label: 'GHG Emissions (CO₂e)', units: ['kg CO₂e', 'Ton CO₂e'], baseUnit: 'kg CO₂e', usesCategory: true },
  { id: 'waste_generation', label: 'Waste Generation', units: ['kg', 'Ton'], baseUnit: 'kg', waste: true },
  { id: 'waste_disposal', label: 'Waste Disposal Method', units: ['kg', 'Ton'], baseUnit: 'kg', waste: true },
  { id: 'process_electricity', label: 'Process-Wise Electricity', units: ['kWh'], baseUnit: 'kWh', process: true },
];
export const getResource = (id: ResourceId) => RESOURCES.find(r => r.id === id) || RESOURCES[0];

export const WATER_SOURCES = ['Municipal Water', 'Ground Water', 'Rain Water', 'Surface Water', 'Gray Water'];
export const WASTE_TYPES = ['All Waste', 'Non-Hazardous Waste', 'Hazardous Waste'] as const;
export const NONHAZ_ITEMS = ['Textile Waste / Jhut', 'Carton', 'Plastic / Poly', 'Paper', 'Metal Scrap', 'Food Waste'];
export const HAZ_ITEMS = ['Electronics Waste (E-Waste)', 'Electrical Waste', 'Chemical Drum', 'Burn Oil / Used Oil', 'ETP Sludge'];
export const DISPOSAL_METHODS = ['Recycled / Reused', 'Landfill', 'Incineration', 'All Disposed'];
export const DEFAULT_PROCESSES = [
  'Admin & Office', 'Canteen & Dining', 'Ground / Childcare / Medical', 'Utility', 'MCD / Store',
  'Cutting', 'Sewing', 'Finishing', 'Packaging',
];
export const PLAN_STATUSES = ['Implemented', 'Partially Implemented', 'In progress', 'Continuous Practice', 'Non implemented'];

export interface Selection {
  resource: ResourceId; unitOpt: string; category: Category;
  ghgScope: GhgScope;
  wasteType: typeof WASTE_TYPES[number]; wasteItem: string; waterSource: string;
  disposal: string; denom: 'Pcs' | 'Kg' | 'SAM'; productionBasis: 'shipment' | 'floor';
  processId?: string;
}
export type GhgScope = 'total' | 'scope12' | 'scope1' | 'scope2' | 'scope3';
export const GHG_SCOPES: { value: GhgScope; label: string }[] = [
  { value: 'total', label: 'Total GHG (Scope 1 + 2 + 3)' },
  { value: 'scope12', label: 'Scope 1 & 2 (Operational)' },
  { value: 'scope1', label: 'Scope 1 (Direct Emissions)' },
  { value: 'scope2', label: 'Scope 2 (Purchased Electricity)' },
  { value: 'scope3', label: 'Scope 3 (Value Chain)' },
];
export interface Factors { grid_electricity: number; natural_gas: number; diesel: number; petrol_octane: number; cng: number }
export const DEFAULT_FACTORS: Factors = { grid_electricity: 0.62, natural_gas: 2.02, diesel: 2.68, petrol_octane: 2.31, cng: 2.02 };
export interface Customs { sources: string[]; wasteNon: string[]; wasteHaz: string[] }

export const denominatorOf = (sel: Selection): DenomKind => {
  const def = getResource(sel.resource);
  return def.usesCategory && sel.category === 'Domestic' ? 'Manpower' : sel.denom;
};
export const denomLabel = (d: DenomKind) => (d === 'Manpower' ? 'Person' : d);

// ---------- formatting (never NaN) ----------
export const fin = (x: number | null | undefined): number | null =>
  typeof x === 'number' && Number.isFinite(x) ? x : null;
export const fmt = (v: number | null | undefined, forceDecimals?: number): string => {
  const x = fin(v);
  if (x === null) return '—';
  if (forceDecimals !== undefined) return x.toLocaleString(undefined, { minimumFractionDigits: forceDecimals, maximumFractionDigits: forceDecimals });
  const a = Math.abs(x);
  if (a >= 1000) return x.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (a >= 100) return x.toFixed(1);
  if (a >= 1) return x.toFixed(2);
  if (a === 0) return '0';
  return x.toFixed(4);
};
export const fmtPct = (v: number | null | undefined): string => {
  const x = fin(v);
  return x === null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(2)}%`;
};
export const num = (v: any): number => {
  const x = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(x) ? x : 0;
};

// ---------- unit conversion ----------
export const convert = (res: ResourceId, unitOpt: string, v: number): number => {
  if (unitOpt === 'MJ') {
    if (res === 'elec') return v * KWH_TO_MJ;
    if (res === 'ng') return v * M3_TO_MJ;
    if (res === 'diesel') return v * L_TO_MJ;
    return v;
  }
  if (res === 'total_energy' && unitOpt === 'kWh') return v / KWH_TO_MJ;
  if (unitOpt === 'Ton' || unitOpt === 'Ton CO₂e') return v / 1000;
  return v;
};

// ============================================================
// Leaf walker / month-row normalisation (mirrors App.tsx helpers)
// ============================================================
const isObj = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object';
const NOISE = /bdt|cost|price|taka|percent|%|ratio|(^|[._\s-])rate($|[._\s-])|_rate|rate_|pressure|temperature|(^|[._\s-])(hours?|hrs)($|[._\s-])|capacity|efficiency|remark|opening|closing|reading|(^|\.)(id|year|month|label|name)$|(^|[._\s-])(ph|bod|cod|tss|tds|colou?r|ammonia|chromium|sulphide)($|[._\s-])/i;
const DOM_RE = /domestic|canteen|dormitor|hostel|residential|kitchen|quarter|guest/i;
const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;

interface Leaf { path: string; value: number }
const leaves = (v: any, path = '', out: Leaf[] = [], depth = 0): Leaf[] => {
  if (v === null || v === undefined || depth > 8) return out;
  if (Array.isArray(v)) { v.forEach((x, i) => leaves(x, `${path}[${i}]`, out, depth + 1)); return out; }
  if (isObj(v)) { Object.entries(v).forEach(([k, x]) => leaves(x, path ? `${path}.${k}` : k, out, depth + 1)); return out; }
  if (typeof v === 'number' || typeof v === 'string') {
    const x = num(v);
    if (x && !NOISE.test(path)) out.push({ path, value: x });
  }
  return out;
};
const sum = (ls: Leaf[]) => ls.reduce((s, l) => s + l.value, 0);
const split = (row: any, pred: (p: string) => boolean) => {
  const ls = leaves(row).filter(l => pred(l.path));
  const d = sum(ls.filter(l => DOM_RE.test(l.path)));
  return { p: Math.max(sum(ls) - d, 0), d };
};

const monthKeyIndex = (k: string, numericBase: 0 | 1 = 0): number => {
  const m = k.match(MONTH_RE);
  if (m) return MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase());
  const i = Number(k);
  if (!Number.isInteger(i)) return -1;
  if (numericBase === 1) return i >= 1 && i <= 12 ? i - 1 : -1;
  return i >= 0 && i < 12 ? i : -1;
};
const rowMonthIndex = (r: any): number => {
  const raw = r?.month ?? r?.Month ?? r?.period ?? '';
  if (typeof raw === 'number' && raw >= 1 && raw <= 12) return raw - 1;
  if (typeof raw === 'number' && raw === 0) return 0;
  if (typeof raw === 'string' && /^\d{1,2}$/.test(raw.trim())) {
    const n = Number(raw);
    return n >= 1 && n <= 12 ? n - 1 : n === 0 ? 0 : -1;
  }
  const m = String(raw).trim().match(MONTH_RE);
  return m ? MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase()) : -1;
};
const isTotalRow = (r: any) => ['month', 'label', 'name', 'particulars', 'period', 'row']
  .some(k => typeof r?.[k] === 'string' && /^\s*(grand\s*)?(total|sum|average|avg)\b/i.test(r[k]));

/** Normalises any stored inventory shape to exactly 12 slots (Jan–Dec), null where there is no row. */
export const monthRows = (payload: any): (any | null)[] => {
  const out: (any | null)[] = Array(12).fill(null);
  if (!payload) return out;
  let src = payload;
  for (let depth = 0; depth < 4 && isObj(src) && !Array.isArray(src); depth += 1) {
    if (Array.isArray(src.months)) { src = src.months; break; }
    if (src.data !== undefined) { src = src.data; continue; }
    if (src.rows !== undefined) { src = src.rows; continue; }
    if (src.monthly !== undefined) { src = src.monthly; continue; }
    break;
  }
  let list: any[] = [];
  if (Array.isArray(src)) {
    list = src.map((r: any, i: number) => ({ ...(isObj(r) ? r : {}), month: r?.month || MONTHS[i] }));
  } else if (isObj(src)) {
    const entries = Object.entries(src).filter(([, r]) => isObj(r) && !Array.isArray(r));
    const numericBase: 0 | 1 = entries.some(([k]) => k === '0') ? 0 : 1;
    list = entries
      .filter(([k]) => monthKeyIndex(k, numericBase) >= 0)
      .map(([k, r]) => ({ ...(r as any), month: (r as any).month || MONTHS[monthKeyIndex(k, numericBase)] }));
  }
  list.filter(r => isObj(r) && !isTotalRow(r)).forEach(r => {
    const i = rowMonthIndex(r);
    if (i >= 0 && !out[i]) out[i] = r;
  });
  return out;
};

// ============================================================
// Inventory loading (Firestore first -> localStorage draft -> legacy docs)
// ============================================================
export interface Bundle {
  elec: any; fuel: any; boiler: any; prod: any; water: any; ww: any; waste: any;
  refrigerant: any; chemical: any; commuting: any; processElectricity: any;
  src: Record<string, 'firestore' | 'local' | 'legacy' | 'none'>;
}
const MODULES: Record<string, string[]> = {
  elec: ['elec_solar', 'electricity_solar'],
  fuel: ['ng_diesel_veh', 'fuel_vehicles', 'natural_gas_diesel_vehicles'],
  boiler: ['boiler_gen_comp', 'boiler_gen', 'steam_boiler'],
  prod: ['prod_ops', 'production_operations'],
  water: ['water_withdrawal', 'water'],
  ww: ['wastewater_etp', 'wastewater'],
  waste: ['waste_mgmt', 'solid_waste', 'waste'],
  refrigerant: ['refrigerant_ods'],
  chemical: ['chemical_zdhc', 'chemical', 'chemical_inventory'],
  commuting: ['commuting_logistics'],
  processElectricity: ['process_electricity'],
};
export const MODULE_LABELS: Record<string, string> = {
  elec: 'Electricity & Solar', fuel: 'NG / Diesel / Vehicles', boiler: 'Boiler & Generator',
  prod: 'Production & Operations', water: 'Water Withdrawal', ww: 'Wastewater & ETP', waste: 'Waste Management',
  refrigerant: 'Refrigerant & ODS', chemical: 'Chemical Inventory', commuting: 'Commuting & Logistics',
  processElectricity: 'Process-Wise Electricity',
};

const readLocal = (prefixes: string[], unit: string, year: number): any => {
  try {
    for (const p of prefixes) {
      const keys = [`${p}_${unit}_${year}`, `inventory_data/${unit}_${year}_${p}`];
      for (const key of keys) {
        const raw = window.localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (typeof parsed !== 'object' || Object.keys(parsed).length > 0)) return parsed;
        }
      }
    }
  } catch { /* storage unavailable */ }
  return null;
};

export const loadBundle = async (unit: string, year: number, restGet?: InventoryRestGet): Promise<Bundle> => {
  const bundle: Bundle = { elec: null, fuel: null, boiler: null, prod: null, water: null, ww: null, waste: null, refrigerant: null, chemical: null, commuting: null, processElectricity: null, src: {} };
  await Promise.all(Object.keys(MODULES).map(async key => {
    let payload: any = null;
    let source: Bundle['src'][string] = 'none';
    if (restGet) {
      for (const id of MODULES[key]) {
        try {
          const doc = await restGet(`inventory_data/${unit}_${year}_${id}`);
          const p = extractInventoryPayload(doc);
          if (p !== null && p !== undefined && (typeof p !== 'object' || Object.keys(p).length > 0)) {
            payload = p; source = 'firestore'; break;
          }
        } catch { /* try next alias */ }
      }
    }
    if (payload === null) {
      const local = readLocal(MODULES[key], unit, year);
      if (local) { payload = local; source = 'local'; }
    }
    (bundle as any)[key] = payload;
    bundle.src[key] = source;
  }));
  // legacy energy_data / production_data documents (same fallback the dashboard uses)
  if (restGet && (!bundle.elec || !bundle.fuel || !bundle.prod)) {
    const [e, p] = await Promise.all([
      restGet(`energy_data/${unit}_${year}`).catch(() => null),
      restGet(`production_data/${unit}_${year}`).catch(() => null),
    ]);
    if (e?.rows) { if (!bundle.elec) { bundle.elec = { rows: e.rows }; bundle.src.elec = 'legacy'; } if (!bundle.fuel) { bundle.fuel = { rows: e.rows }; bundle.src.fuel = 'legacy'; } }
    if (p?.rows && !bundle.prod) { bundle.prod = { rows: p.rows }; bundle.src.prod = 'legacy'; }
  }
  return bundle;
};

// ============================================================
// Month extractors
// ============================================================
const PE_MAIN = /^(offpeak|peak|flat|pe_meter\d+_(offpeak|peak|flat))/i;
const elecMonth = (row: any) => {
  if (!row) return { p: 0, d: 0 };
  const ls = leaves(row);
  const offPeakAndPeak = sum(ls.filter(l => /^(offpeak|peak|pe_meter\d+_(offpeak|peak))/i.test(l.path)));
  const flat = sum(ls.filter(l => /^(flat|pe_meter\d+_flat)/i.test(l.path)));
  const measured = offPeakAndPeak || flat;
  const explicitD = num(row.purchaseDomestic) || num(row.pe_domestic_kwh) || num(row.domesticGridKwh) || num(row.gridDomesticKwh);
  const explicitP = num(row.purchaseProduction) || num(row.pe_production_kwh) || num(row.productionGridKwh) || num(row.gridProductionKwh);
  if (explicitD > 0 || explicitP > 0) return { p: explicitP, d: explicitD };
  if (measured > 0) {
    const d = sum(ls.filter(l => PE_MAIN.test(l.path) && DOM_RE.test(l.path)));
    return { p: Math.max(measured - d, 0), d };
  }
  const grid = sum(ls.filter(l => /(purchas|grid|electric).*kwh/i.test(l.path) && !/solar|gen|domestic|production/i.test(l.path)));
  return { p: grid, d: 0 };
};
const NG_RE = /(^|[._])(boiler)?ng(values|[_\d[.]|$)|natural.?gas/i;
const DIESEL_RE = /diesel/i;
const VEH_RE = /veh/i;
const sumStoredNumbers = (value: any): number => {
  if (Array.isArray(value)) return value.reduce((total, item) => total + num(item), 0);
  if (isObj(value)) return Object.values(value).reduce((total, item) => total + num(item), 0);
  return num(value);
};
const fuelMonth = (pr: any, bo: any, elec: { p: number; d: number }) => {
  const ngMeters = sumStoredNumbers(pr?.ngValues);
  const boilerNg = sumStoredNumbers(bo?.ngValues);
  const ngP = pr ? split(pr, p => NG_RE.test(p) && !/cng|veh/i.test(p)) : { p: 0, d: 0 };
  const ngB = bo ? split(bo, p => NG_RE.test(p) && !/cng|veh/i.test(p)) : { p: 0, d: 0 };
  const ng = ngMeters || boilerNg
    ? { p: ngMeters || boilerNg, d: 0 }
    : ngP.p + ngP.d > 0 ? ngP : ngB;

  const generatorDiesel = sumStoredNumbers(pr?.genDieselValues);
  const boilerDiesel = sumStoredNumbers(pr?.boilerDieselValues) || sumStoredNumbers(bo?.boilerDieselValues);
  const exactDiesel = generatorDiesel + boilerDiesel;
  const dieselLeaves = (pr ? leaves(pr) : []).concat(bo ? leaves(bo) : [])
    .filter(({ path }) => DIESEL_RE.test(path) && !VEH_RE.test(path) && !/(mj|bdt|tk|cost|price|percent|efficiency)/i.test(path));
  const fallbackDiesel = sum(dieselLeaves.filter(({ path }) => /total.*diesel|diesel.*total/i.test(path)));
  const generator = generatorDiesel || (exactDiesel ? 0 : fallbackDiesel);
  const boiler = boilerDiesel || (exactDiesel ? 0 : Math.max(sum(dieselLeaves) - generator, 0));
  const generatorTotal = generatorDiesel || generator;
  const electricityTotal = elec.p + elec.d;
  const domesticShare = electricityTotal > 0 ? elec.d / electricityTotal : 0;
  const diesel = exactDiesel || generator || boiler
    ? { p: generatorTotal * (1 - domesticShare) + boiler, d: generatorTotal * domesticShare }
    : split(pr, p => DIESEL_RE.test(p) && !VEH_RE.test(p));
  const vl = pr ? leaves(pr) : [];
  return {
    ng, diesel,
    vDiesel: sum(vl.filter(l => /veh/i.test(l.path) && /diesel/i.test(l.path))),
    vCng: sum(vl.filter(l => /cng/i.test(l.path))),
    vOct: sum(vl.filter(l => /octane|petrol/i.test(l.path))),
  };
};

const SRC_RE: Record<string, RegExp> = {
  'Municipal Water': /municipal|wasa|supply/i,
  'Ground Water': /ground|deep.?tube|submersible|dtw/i,
  'Rain Water': /rain/i,
  'Surface Water': /surface|river|pond|lake/i,
  'Gray Water': /gr[ae]y/i,
};
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const waterMonth = (row: any, source: string, customs: Customs) => {
  if (!row) return { p: 0, d: 0 };
  const sumField = (field: string) => sumStoredNumbers(row[field]);
  const municipalTotal = sumField('municipal');
  const groundTotal = sumField('ground');
  const municipalDomestic = num(row.mDomestic);
  const municipalProduction = num(row.mProduction);
  const groundDomestic = num(row.gDomestic);
  const groundProduction = num(row.gProduction);
  const hasExactSplit = municipalDomestic + municipalProduction + groundDomestic + groundProduction > 0;
  if (source === 'Municipal Water' && (municipalTotal || hasExactSplit)) {
    return {
      p: municipalProduction || Math.max(municipalTotal - municipalDomestic, 0),
      d: municipalDomestic,
    };
  }
  if (source === 'Ground Water' && (groundTotal || hasExactSplit)) {
    return {
      p: groundProduction || Math.max(groundTotal - groundDomestic, 0),
      d: groundDomestic,
    };
  }
  if (source === 'Rain Water' && ('rainCollect' in row || 'rainUse' in row)) {
    return { p: num(row.rainCollect), d: 0 };
  }
  if (source === 'Gray Water' && ('reuse' in row || 'condensate' in row)) {
    return { p: sumField('reuse') + num(row.condensate), d: 0 };
  }
  if (source === 'All Sources' && (municipalTotal || groundTotal || hasExactSplit)) {
    return {
      p: (municipalProduction || Math.max(municipalTotal - municipalDomestic, 0))
        + (groundProduction || Math.max(groundTotal - groundDomestic, 0))
        + num(row.rainCollect) + sumField('surface') + sumField('surfaceWater'),
      d: municipalDomestic + groundDomestic,
    };
  }
  const ls = leaves(row).filter(l => !/recycl|reuse|reclaim|condensate/i.test(l.path) || /gr[ae]y/i.test(l.path));
  const known = [...Object.values(SRC_RE), ...customs.sources.map(s => new RegExp(escapeRe(s), 'i'))];
  const pred = (path: string) => {
    if (source === 'All Sources') return known.some(re => re.test(path));
    const re = SRC_RE[source] || new RegExp(escapeRe(source), 'i');
    return re.test(path);
  };
  let matched = ls.filter(l => pred(l.path));
  if (!matched.length && source === 'All Sources') matched = ls.filter(l => /withdraw|m3|m³/i.test(l.path));
  const d = sum(matched.filter(l => DOM_RE.test(l.path)));
  return { p: Math.max(sum(matched) - d, 0), d };
};
const wwMonth = (row: any) => {
  if (!row) return { p: 0, d: 0 };
  const ls = leaves(row);
  let pick = ls.filter(l => /discharge|outlet|effluent/i.test(l.path));
  if (!pick.length) pick = ls.filter(l => /inlet|flow|treated|wastewater|(^|[._])ww/i.test(l.path));
  const d = sum(pick.filter(l => DOM_RE.test(l.path)));
  return { p: Math.max(sum(pick) - d, 0), d };
};

const ITEM_RE: Record<string, RegExp> = {
  'Textile Waste / Jhut': /textile|jhut/i, Carton: /carton|cardboard/i, 'Plastic / Poly': /plastic|poly/i,
  Paper: /paper/i, 'Metal Scrap': /metal|scrap/i, 'Food Waste': /food/i,
  'Electronics Waste (E-Waste)': /electronic|e.?waste/i, 'Electrical Waste': /electrical/i,
  'Chemical Drum': /chem|drum/i, 'Burn Oil / Used Oil': /oil/i, 'ETP Sludge': /sludge|etp/i,
};
const ITEM_ID_RE: Record<string, RegExp> = {
  'Textile Waste / Jhut': /^textile_1$/i,
  Carton: /^othernonhaz_carton$/i,
  'Plastic / Poly': /^plastic_/i,
  'Electronics Waste (E-Waste)': /^electronics_/i,
  'Chemical Drum': /^chemdrum_/i,
};
const NONHAZ_PFX = /^(textile|plastic|othernonhaz|carton|paper|metal|food|jhut|nonhaz)/i;
const HAZ_PFX = /^(electronics|electrical|chemdrum|hazother|etp|sludge|oil|burn|chemical|haz)/i;
const NONHAZ_GROUPS = ['textile', 'plastic', 'othernonhaz'];
const HAZ_GROUPS = ['electronics', 'electrical', 'chemdrum', 'hazother'];

const wasteMonth = (row: any, payload: any, sel: Selection, customs: Customs, mode: 'generated' | 'recycled' | 'landfill' | 'incineration'): number => {
  if (!row) return 0;
  const custom = isObj(payload?.custom) ? payload.custom : {};
  const customMap = new Map<string, { kind: 'non' | 'haz'; label: string }>();
  NONHAZ_GROUPS.forEach(g => (Array.isArray(custom[g]) ? custom[g] : []).forEach((it: any) => it?.id && customMap.set(it.id, { kind: 'non', label: String(it.label || it.name || it.title || it.id) })));
  HAZ_GROUPS.forEach(g => (Array.isArray(custom[g]) ? custom[g] : []).forEach((it: any) => it?.id && customMap.set(it.id, { kind: 'haz', label: String(it.label || it.name || it.title || it.id) })));

  const ls = leaves(row);
  if (mode === 'landfill') return sum(ls.filter(l => /landfill/i.test(l.path)));
  if (mode === 'incineration') return sum(ls.filter(l => /inciner/i.test(l.path)));

  const itemRe = sel.wasteItem && !/^All/.test(sel.wasteItem)
    ? (ITEM_RE[sel.wasteItem] || new RegExp(escapeRe(sel.wasteItem), 'i')) : null;
  const itemIdRe = sel.wasteItem && !/^All/.test(sel.wasteItem) ? ITEM_ID_RE[sel.wasteItem] : null;
  let total = 0; let classified = false;
  ls.forEach(l => {
    const seg = l.path.split(/[.[]/)[0];
    if (/^(sum_|dashboard|total|month)/i.test(seg)) return;
    const isRec = /^(rr_|recycle_)/i.test(seg);
    if (isRec !== (mode === 'recycled')) return;
    const id = seg.replace(/^(rr_|recycle_)/i, '');
    const cm = customMap.get(id) || customMap.get(seg);
    const kind = cm ? cm.kind : NONHAZ_PFX.test(id) ? 'non' : HAZ_PFX.test(id) ? 'haz' : null;
    if (!kind) return;
    classified = true;
    if (sel.wasteType === 'Non-Hazardous Waste' && kind !== 'non') return;
    if (sel.wasteType === 'Hazardous Waste' && kind !== 'haz') return;
    if (itemIdRe ? !itemIdRe.test(id) : itemRe && !itemRe.test(`${id} ${cm?.label || ''}`)) return;
    total += l.value;
  });
  if (!classified && !itemRe && !itemIdRe) {
    const haz = num(row.dashboardHazardous); const non = num(row.dashboardNonHazardous);
    if (mode === 'recycled') return num(row.dashboardRecycled ?? row.sum_rec);
    if (sel.wasteType === 'Hazardous Waste') return haz;
    if (sel.wasteType === 'Non-Hazardous Waste') return non;
    return haz + non || num(row.dashboardGenerated ?? row.sum_gen);
  }
  return total;
};

// ---------- denominators ----------
const pickMetric = (row: any, part: RegExp, tot: RegExp, exclude?: RegExp): number => {
  if (!row) return 0;
  const ls = leaves(row).filter(l => part.test(l.path) && !(exclude && exclude.test(l.path)));
  const totals = ls.filter(l => tot.test(l.path));
  return totals.length ? totals[0].value : sum(ls);
};
const denomMonth = (row: any, kind: DenomKind, productionBasis: 'shipment' | 'floor' = 'shipment'): number => {
  if (!row) return 0;
  if (kind === 'Pcs') {
    if (productionBasis === 'shipment') {
      const shipped = sum(leaves(row.shipPcs));
      if (shipped > 0) return shipped;
      return sum(leaves(row).filter(l => /(shipment|ship)[\s_.-]*(pcs|piece)/i.test(l.path)));
    }
    if ('prodPcs' in row) { const s = sum(leaves(row.prodPcs)); if (s) return s; }
    const pcs = num(row.totalProductionPcs ?? row.total_production_pcs ?? row.productionPcs ?? row.totalPcs ?? row.pcs);
    if (pcs > 0) return pcs;
    const legacy = leaves(row).filter(l => /^prod_pcs_/i.test(l.path));
    return legacy.length ? sum(legacy) : 0;
  }
  if (kind === 'Kg') {
    if (productionBasis === 'shipment') {
      const shipped = sum(leaves(row.shipKg));
      if (shipped > 0) return shipped;
      return sum(leaves(row).filter(l => /(shipment|ship)[\s_.-]*(kg|weight)/i.test(l.path)));
    }
    return num(row.total_production_kg ?? row.totalProductionKg ?? row.productionKg ?? row.kg)
      || pickMetric(row, /kg|weight/i, /total/i, /waste|yarn|fabric/i);
  }
  if (kind === 'SAM') {
    const nested = productionBasis === 'shipment' ? row.shipSam : row.prodSam;
    const sam = sum(leaves(nested));
    if (sam > 0) return sam;
    return sum(leaves(row).filter(l => productionBasis === 'shipment'
      ? /(shipment|ship)[\s_.-]*sam/i.test(l.path)
      : /(^|[._\s-])(total_?)?sam($|[._\s\d-])/i.test(l.path)));
  }
  return pickMetric(row, /man.?power|worker|employee|headcount|staff/i, /total/i, /absent|leave|overtime|(^|[._])ot($|[._])|turnover|new|resign/i);
};

const refrigerantScope1 = (row: any, payload: any, year?: number): number => {
  if (!row) return 0;
  const explicitTotal = num(row.totalGhg ?? row.totalGhgEmission);
  if (explicitTotal) return explicitTotal;
  const gwp: Record<string, number> = { r22: 1810, r407c: 1774, r410a: 2088, r134a: 1430, r32: 675 };
  try {
    const factors = JSON.parse(window.localStorage.getItem('sustainability_factors_by_year') || '{}');
    const yearFactors = year === undefined ? {} : factors[String(year)] || {};
    Object.entries(yearFactors).forEach(([name, value]) => {
      const factor = num(value);
      if (factor > 0) gwp[name.toLowerCase().replace(/[^a-z0-9]/g, '')] = factor;
    });
  } catch {
    // Keep documented GWP defaults when browser storage is unavailable.
  }
  const customRefs = Array.isArray(payload?.customRefs) ? payload.customRefs : [];
  customRefs.forEach((ref: any) => {
    if (ref?.name && num(ref.gwp) > 0) gwp[String(ref.name).toLowerCase().replace(/[^a-z0-9]/g, '')] = num(ref.gwp);
  });
  const values = isObj(row.values) ? row.values : {};
  return Object.entries(values).reduce((total, [name, amount]) => {
    const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    return total + num(amount) * (gwp[key] || 0);
  }, 0);
};

const directScopeEmissions = (row: any, scope: 1 | 3): number => {
  if (!row) return 0;
  const matching = leaves(row).filter(({ path }) =>
    new RegExp(`scope[\\s_.-]*${scope}.*(ghg|co2|emission)|(ghg|co2|emission).*scope[\\s_.-]*${scope}`, 'i').test(path)
  );
  const totals = matching.filter(({ path }) => /total|sum/i.test(path));
  return sum(totals.length ? totals : matching);
};

// ============================================================
// Series construction
// ============================================================
export interface YearSeries { actual: number[]; denom: number[] }
export interface Ctx { factors: Factors; customs: Customs }

export const buildSeries = (b: Bundle | undefined, sel: Selection, ctx: Ctx, year?: number): YearSeries | null => {
  if (!b) return null;
  const rE = monthRows(b.elec), rF = monthRows(b.fuel), rB = monthRows(b.boiler);
  const rP = monthRows(b.prod), rW = monthRows(b.water), rWW = monthRows(b.ww), rWS = monthRows(b.waste);
  const rR = monthRows(b.refrigerant), rC = monthRows(b.chemical), rCommute = monthRows(b.commuting);
  const f = ctx.factors;
  const kind = denominatorOf(sel);
  const pick = (v: { p: number; d: number }) => (sel.category === 'Domestic' ? v.d : v.p);

  const actual = MONTHS.map((_, m) => {
    const e = elecMonth(rE[m]);
    const fu = fuelMonth(rF[m], rB[m], e);
    switch (sel.resource) {
      case 'process_electricity': {
        const monthName = MONTHS[m];
        const values = b.processElectricity?.values || {};
        const row = values[monthName] || values[String(m)] || values[String(m + 1)] || {};
        return num(row[sel.processId || '']);
      }
      case 'elec': return pick(e);
      case 'ng': return pick(fu.ng);
      case 'diesel': return pick(fu.diesel);
      case 'total_energy': return (e.p + e.d) * KWH_TO_MJ + (fu.ng.p + fu.ng.d) * M3_TO_MJ + (fu.diesel.p + fu.diesel.d) * L_TO_MJ;
      case 'ghg': {
        const scope1 = (fu.ng.p + fu.ng.d) * f.natural_gas + (fu.diesel.p + fu.diesel.d) * f.diesel
          + fu.vDiesel * f.diesel + fu.vCng * f.cng + fu.vOct * f.petrol_octane
          + refrigerantScope1(rR[m], b.refrigerant, year)
          + directScopeEmissions(rR[m], 1);
        const scope2 = (e.p + e.d) * f.grid_electricity;
        const scope3 = [rWS[m], rWW[m], rW[m], rP[m], rF[m], rB[m], rE[m], rC[m], rCommute[m]]
          .reduce((total, row) => total + directScopeEmissions(row, 3), 0);
        if (sel.ghgScope === 'scope1') return scope1;
        if (sel.ghgScope === 'scope2') return scope2;
        if (sel.ghgScope === 'scope3') return scope3;
        if (sel.ghgScope === 'scope12') return scope1 + scope2;
        return scope1 + scope2 + scope3;
      }
      case 'total_water': { const w = waterMonth(rW[m], 'All Sources', ctx.customs); return w.p + w.d; }
      case 'water_withdrawal': return pick(waterMonth(rW[m], sel.waterSource || 'All Sources', ctx.customs));
      case 'wastewater': return pick(wwMonth(rWW[m]));
      case 'total_waste': case 'waste_generation': return wasteMonth(rWS[m], b.waste, sel, ctx.customs, 'generated');
      case 'waste_disposal': {
        if (sel.disposal === 'Recycled / Reused') return wasteMonth(rWS[m], b.waste, sel, ctx.customs, 'recycled');
        if (sel.disposal === 'Landfill') return wasteMonth(rWS[m], b.waste, sel, ctx.customs, 'landfill');
        if (sel.disposal === 'Incineration') return wasteMonth(rWS[m], b.waste, sel, ctx.customs, 'incineration');
        return wasteMonth(rWS[m], b.waste, sel, ctx.customs, 'generated');
      }
      default: return 0;
    }
  }).map(v => convert(sel.resource, sel.unitOpt, v));
  const denom = MONTHS.map((_, m) => denomMonth(rP[m], kind, sel.productionBasis));
  return { actual, denom };
};

export const manpowerAverage = (b: Bundle | undefined): number | null => {
  if (!b) return null;
  const rows = monthRows(b.prod).map(r => denomMonth(r, 'Manpower')).filter(v => v > 0);
  return rows.length ? Math.round(sum(rows.map(v => ({ path: '', value: v }))) / rows.length) : null;
};

// ============================================================
// KPI / evaluation math
// ============================================================
export const withOverrides = (s: YearSeries | null, ov?: { actual?: (number | null)[]; denom?: (number | null)[] }): YearSeries | null => {
  if (!s) return null;
  return {
    actual: s.actual.map((v, i) => (ov?.actual?.[i] != null ? (ov.actual[i] as number) : v)),
    denom: s.denom.map((v, i) => (ov?.denom?.[i] != null ? (ov.denom[i] as number) : v)),
  };
};

export const baselineSummary = (s: YearSeries | null, mode: Mode) => {
  if (!s) return { totalActual: 0, totalDenom: 0, kpi: null as number | null };
  const totalActual = s.actual.reduce((a, b) => a + b, 0);
  const totalDenom = s.denom.reduce((a, b) => a + b, 0);
  return { totalActual, totalDenom, kpi: mode === 'Normalized' ? (totalDenom > 0 ? fin(totalActual / totalDenom) : null) : totalActual };
};

export interface AssessRow {
  month: string; actual: number | null; denom: number | null; kpi: number | null;
  baseKpi: number | null; dev: number | null; cumAchv: number | null;
}
export interface AssessTotal { actual: number; denom: number; kpi: number | null; baseKpi: number | null; achv: number | null; reported: number }

export const assess = (mode: Mode, base: YearSeries | null, cur: YearSeries | null): { rows: AssessRow[]; total: AssessTotal | null } => {
  const bs = baselineSummary(base, mode);
  const rows: AssessRow[] = MONTHS.map(m => ({ month: m, actual: null, denom: null, kpi: null, baseKpi: null, dev: null, cumAchv: null }));
  if (!cur) return { rows, total: null };
  let lastActual = -1;
  cur.actual.forEach((v, i) => { if (v > 0) lastActual = i; });
  let cumA = 0, cumD = 0, cumBase = 0, reported = 0;
  const pct = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? fin(((a - b) / b) * 100) : null);
  cur.actual.forEach((a, i) => {
    const d = cur.denom[i];
    const isReported = i <= lastActual && (mode === 'Absolute' || d > 0);
    if (!isReported) return;
    reported++;
    const r = rows[i];
    r.actual = a; r.denom = d;
    cumA += a; cumD += d;
    if (mode === 'Normalized') {
      r.kpi = d > 0 ? fin(a / d) : null;
      r.baseKpi = bs.kpi;
      r.dev = pct(r.kpi, r.baseKpi);
      r.cumAchv = pct(cumD > 0 ? fin(cumA / cumD) : null, bs.kpi);
    } else {
      const bm = base ? base.actual[i] : 0;
      cumBase += bm;
      r.kpi = a; r.baseKpi = bm > 0 ? bm : null;
      r.dev = pct(a, r.baseKpi);
      r.cumAchv = pct(cumA, cumBase > 0 ? cumBase : null);
    }
  });
  if (!reported) return { rows, total: null };
  const total: AssessTotal = mode === 'Normalized'
    ? { actual: cumA, denom: cumD, kpi: cumD > 0 ? fin(cumA / cumD) : null, baseKpi: bs.kpi, achv: pct(cumD > 0 ? cumA / cumD : null, bs.kpi), reported }
    : { actual: cumA, denom: cumD, kpi: cumA, baseKpi: cumBase > 0 ? cumBase : null, achv: pct(cumA, cumBase > 0 ? cumBase : null), reported };
  return { rows, total };
};

export interface YearReviewRow {
  year: number; k: number; actual: number | null; denom: number | null; kpi: number | null;
  baseKpi: number | null; targetKpi: number | null; achv: number | null; met: boolean | null;
}
export const yearlyReview = (
  mode: Mode, baseYear: number, count: number, base: YearSeries | null,
  seriesByYear: Record<number, YearSeries | null>, yearlyPct: number, duration: number, reductionStartYear = baseYear + 1,
): YearReviewRow[] => {
  const bs = baselineSummary(base, mode);
  const out: YearReviewRow[] = [];
  for (let k = 0; k <= count; k++) {
    const year = baseYear + k;
    if (k === 0) {
      out.push({ year, k, actual: bs.totalActual || null, denom: bs.totalDenom || null, kpi: bs.kpi, baseKpi: bs.kpi, targetKpi: bs.kpi, achv: bs.kpi !== null ? 0 : null, met: null });
      continue;
    }
    const a = assess(mode, base, seriesByYear[year] || null).total;
    const elapsedYears = Math.max(0, year - reductionStartYear + 1);
    const steps = Math.min(elapsedYears, duration > 0 ? duration : elapsedYears);
    const factor = 1 - (yearlyPct * steps) / 100;
    const baseRef = a?.baseKpi ?? null;
    const target = baseRef !== null ? fin(baseRef * factor) : null;
    out.push({
      year, k, actual: a ? a.actual : null, denom: a ? a.denom : null, kpi: a?.kpi ?? null,
      baseKpi: baseRef, targetKpi: target, achv: a?.achv ?? null,
      met: a && a.kpi !== null && target !== null ? a.kpi <= target : null,
    });
  }
  return out;
};

// ---------- dates ----------
export const addYearsISO = (iso: string, years: number): string => {
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return '';
  const whole = Math.trunc(years);
  d.setFullYear(d.getFullYear() + whole);
  const frac = years - whole;
  if (frac) d.setMonth(d.getMonth() + Math.round(frac * 12));
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
};
export const yearsBetweenISO = (a: string, b: string): number => {
  const d1 = new Date(a + 'T00:00:00'), d2 = new Date(b + 'T00:00:00');
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 0;
  return Math.round(((d2.getTime() - d1.getTime() + 86400000) / (365.25 * 86400000)) * 100) / 100;
};