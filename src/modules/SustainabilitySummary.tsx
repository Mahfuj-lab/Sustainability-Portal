// =====================================================================================================
// src/modules/SustainabilitySummary.tsx
// Sustainability & Executive Summary Dashboard — central executive analytics hub
// Standards: GRI 302/303/305/306, Higg FEM 4.0, SBTi, ZDHC MRSL, ISO 14001 / 45001
//
// DATA SOURCES (all read-only, nothing here overwrites inventory):
//   Firestore  inventory_data/{unit}_{year}_{moduleId}   (+ localStorage drafts, same as App.tsx dashboard)
//   Firestore  esg_data/{targetKey}                       (Baseline / Target / CAP configs from BaselineTargetEvaluation)
//   Firestore  esg_data/{unit}_{year}_{esg_social_compliance | esg_fire_safety | legal*}
//   Firestore  settings/emission_factors , settings/ncv_factors
//   Writes     esg_data/{unit}_{year}_sus_summary_audit   (audit-readiness inputs entered on this screen)
//
// FUTURE-READY HOOKS (schemas documented in HR_SCHEMA / MCD_SCHEMA below):
//   inventory_data/{unit}_{year}_hr    inventory_data/{unit}_{year}_mcd
// =====================================================================================================
import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3, Factory, Zap, Flame, Droplets, Trash2, Wind, Beaker, ShieldCheck, Users, Wallet,
  LayoutDashboard, Printer, FileSpreadsheet, RefreshCw, Target, TrendingDown, TrendingUp,
  CheckCircle2, AlertTriangle, Info, Layers, Recycle, Sprout, Gauge, ClipboardCheck, HardHat, Shirt as ShirtIcon, Package, Activity,
} from 'lucide-react';
import { getUnitSignatoryProfiles, resolveUnitSignatoryProfile } from './SettingsPanel';
import { loadAuditCapSummary } from './AuditFileManager';
import type { AuditCapSummary } from './AuditFileManager';

// ============================================================
// TYPES & PROPS
// ============================================================
type RestGet = (path: string) => Promise<any>;
type RestSet = (collectionId: string, docId: string, data: any) => Promise<any>;

interface SustainabilitySummaryProps {
  activeSubModule?: string;
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole: string;
  restGet?: RestGet;
  restSet?: RestSet;
}

type Freq = 'weekly' | 'monthly' | 'semi' | 'yearly';
type DashId = 'sustainability' | 'compliance' | 'hr' | 'cost' | 'master';
type Basis = 'Pcs' | 'Kg' | 'SAM';
type Comp = Record<string, number>;
type ModKey = 'prod' | 'elec' | 'fuel' | 'boiler' | 'water' | 'ww' | 'waste' | 'air' | 'ref' | 'comm' | 'chem' | 'hr' | 'mcd';

// ============================================================
// CONSTANTS
// ============================================================
const FACTORIES = ['EKWL', 'DKL', 'DDL', 'EKWL-HW', 'ESL', 'ESL-Extention', 'EFL', 'EKL', 'EPL', 'EWL'];
const UNIT_NAMES: Record<string, string> = {
  'EKWL': 'Epyllion Knitwears Ltd.', 'DKL': 'Dekko Knitwears Ltd.', 'DDL': 'Dazzling Dresses Ltd.',
  'EKWL-HW': 'Epyllion Knitwears Ltd. (HW)', 'ESL': 'Epyllion Style Ltd.', 'ESL-Extention': 'Epyllion Style Ltd.(Extention)',
  'EFL': 'Epyllion Fabrics Ltd.', 'EKL': 'Epyllion Knitex Ltd.', 'EPL': 'Epyllion Limited.', 'EWL': 'Epyllion Washing Ltd.',
};
const GROUP_KEY = '__GROUP__';
const GROUP_LABEL = 'Epyllion Group (All 10 Units Consolidated)';
const YEARS = [2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;

const DEFAULT_FACTORS = { grid_electricity: 0.62, natural_gas: 2.02, diesel: 2.68, petrol_octane: 2.31, cng: 2.02 };
const DEFAULT_NCV = { grid_electricity: 3.6, natural_gas: 38.3, diesel: 36.0, petrol_octane: 32.0, cng: 38.3 };
type Factors = typeof DEFAULT_FACTORS;

const DASHBOARDS: { id: DashId; label: string }[] = [
  { id: 'sustainability', label: '1. Sustainability Summary Dashboard' },
  { id: 'compliance', label: '2. Compliance & Legal Dashboard' },
  { id: 'hr', label: '3. Human Resource (HR) Dashboard' },
  { id: 'cost', label: '4. Administrative & Utility Cost Dashboard' },
  { id: 'master', label: '5. Master Executive Dashboard (All 4 Combined)' },
];
const FREQS: { id: Freq; label: string }[] = [
  { id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' },
  { id: 'semi', label: 'Semi-Annually (H1 / H2)' }, { id: 'yearly', label: 'Yearly (Full Year)' },
];

// Palette (dark / emerald / cyan / amber / violet)
const P = {
  emerald: '#34d399', cyan: '#22d3ee', amber: '#fbbf24', violet: '#a78bfa', rose: '#fb7185', blue: '#60a5fa',
  slate: '#94a3b8', crimson: '#e11d48', green: '#059669', ink: '#0f172a', ink2: '#1e293b',
};
const GOOD = '#059669';  // Emerald Green  = reduction / on-track
const BAD = '#be123c';   // Crimson Red    = increase / off-track

// ----- Module storage map: Firestore doc ids + localStorage prefixes (mirrors App.tsx dashboard engine) -----
const MODULE_SOURCES: Record<ModKey, { ids: string[]; ls: string[] }> = {
  prod: { ids: ['prod_ops', 'production_operations'], ls: ['prod_ops', 'production_operations', 'production'] },
  elec: { ids: ['elec_solar', 'electricity_solar'], ls: ['elec_solar', 'electricity_solar'] },
  fuel: { ids: ['ng_diesel_veh', 'fuel_vehicles'], ls: ['ng_diesel_veh', 'fuel_vehicles'] },
  boiler: { ids: ['boiler_gen_comp', 'boiler_gen'], ls: ['boiler_gen_comp', 'boiler_gen'] },
  water: { ids: ['water_withdrawal', 'water'], ls: ['water_withdrawal', 'water'] },
  ww: { ids: ['wastewater_etp', 'wastewater'], ls: ['wastewater_etp', 'wastewater'] },
  waste: { ids: ['waste_mgmt', 'solid_waste'], ls: ['waste_mgmt', 'waste'] },
  air: { ids: ['air_emission', 'air'], ls: ['air_emission', 'air'] },
  ref: { ids: ['refrigerant_ods', 'refrigerant'], ls: ['refrigerant_ods', 'refrigerant'] },
  comm: { ids: ['commuting_logistics'], ls: ['commuting_logistics'] },
  chem: { ids: ['chemical', 'chemical_zdhc'], ls: ['chemical_inventory'] },
  hr: { ids: ['hr', 'hr_summary', 'hr_total_manpower', 'human_resource'], ls: ['hr', 'hr_data'] },
  mcd: { ids: ['mcd', 'mcd_fabrics', 'mcd_data'], ls: ['mcd', 'mcd_data'] },
};

// ----- Baseline / Target store discovery. Resource tokens inside the BTE key come from ./bte/engine. -----
// EDIT HERE if your BaselineTargetEvaluation resource ids differ (e.g. 'energy' instead of 'elec').
const BTE_COLLECTION = 'esg_data';
const BTE_HINTS: Record<string, { resources: string[]; unitOpts: string[]; scopes?: string[] }> = {
  energy: { resources: ['elec', 'energy'], unitOpts: ['kWh', 'MJ'] },
  ghg: { resources: ['ghg'], unitOpts: ['tCO2e', 'kgCO2e'], scopes: ['total'] },
  ghg1: { resources: ['ghg'], unitOpts: ['tCO2e', 'kgCO2e'], scopes: ['scope1', 'scope_1', 's1'] },
  ghg2: { resources: ['ghg'], unitOpts: ['tCO2e', 'kgCO2e'], scopes: ['scope2', 'scope_2', 's2'] },
  ghg3: { resources: ['ghg'], unitOpts: ['tCO2e', 'kgCO2e'], scopes: ['scope3', 'scope_3', 's3'] },
  water: { resources: ['water'], unitOpts: ['m³', 'm3', 'L'] },
  ww: { resources: ['wastewater', 'ww'], unitOpts: ['m³', 'm3'] },
  waste: { resources: ['waste'], unitOpts: ['kg', 'ton'] },
  chem: { resources: ['chemical', 'chem'], unitOpts: ['kg'] },
};

// ----- Future-ready schemas (documented for the HR / MCD modules to follow) -----
// inventory_data/{unit}_{year}_hr  => { unit, year, moduleId:'hr', data:{ rows:{ Jan:{...}, ... Dec:{...} } } }
const HR_FIELDS: { k: string; c: string; label: string; unit: string; snapshot?: boolean }[] = [
  { k: 'male', c: 'hrMale', label: 'Male workforce (avg headcount)', unit: 'persons', snapshot: true },
  { k: 'female', c: 'hrFemale', label: 'Female workforce (avg headcount)', unit: 'persons', snapshot: true },
  { k: 'staff', c: 'hrStaff', label: 'Staff (avg headcount)', unit: 'persons', snapshot: true },
  { k: 'worker', c: 'hrWorker', label: 'Workers (avg headcount)', unit: 'persons', snapshot: true },
  { k: 'newJoiners', c: 'hrJoin', label: 'New joiners', unit: 'persons' },
  { k: 'leavers', c: 'hrLeave', label: 'Leavers / separations', unit: 'persons' },
  { k: 'absentDays', c: 'hrAbs', label: 'Absent man-days', unit: 'days' },
  { k: 'workingDays', c: 'hrWd', label: 'Working days', unit: 'days' },
  { k: 'trainingEhsHrs', c: 'hrTrEhs', label: 'Training hours - EHS', unit: 'hrs' },
  { k: 'trainingChemHrs', c: 'hrTrChem', label: 'Training hours - Chemical safety', unit: 'hrs' },
  { k: 'trainingFireHrs', c: 'hrTrFire', label: 'Training hours - Fire drill', unit: 'hrs' },
  { k: 'ltiCases', c: 'hrLti', label: 'Lost-time injury cases', unit: 'cases' },
  { k: 'hoursWorked', c: 'hrHrs', label: 'Total hours worked', unit: 'hrs' },
  { k: 'firstAidCases', c: 'hrFa', label: 'First-aid cases', unit: 'cases' },
  { k: 'medicalVisits', c: 'hrMed', label: 'Medical centre visits', unit: 'visits' },
  { k: 'childcareUsers', c: 'hrChild', label: 'Childcare centre utilisation', unit: 'child-days' },
  { k: 'gatePassCount', c: 'hrGp', label: 'Gate-pass out events', unit: 'events' },
  { k: 'gatePassMinutes', c: 'hrGpMin', label: 'Gate-pass out duration', unit: 'minutes' },
];
// inventory_data/{unit}_{year}_mcd  => { unit, year, moduleId:'mcd', data:{ rows:{ Jan:{...}, ... } } }
const MCD_FIELDS: { k: string; c: string; label: string; unit: string }[] = [
  { k: 'knitFabricKg', c: 'mcdKnit', label: 'Knit fabric issued', unit: 'kg' },
  { k: 'wovenFabricKg', c: 'mcdWoven', label: 'Woven fabric issued', unit: 'kg' },
  { k: 'threadKg', c: 'mcdThread', label: 'Sewing thread', unit: 'kg' },
  { k: 'trimsPcs', c: 'mcdTrims', label: 'Trims / labels / buttons', unit: 'pcs' },
  { k: 'cartonPcs', c: 'mcdCarton', label: 'Cartons', unit: 'pcs' },
  { k: 'polyKg', c: 'mcdPoly', label: 'Poly bags / accessories', unit: 'kg' },
  { k: 'fabricWasteKg', c: 'mcdWaste', label: 'Fabric wastage', unit: 'kg' },
  { k: 'gotsKg', c: 'mcdGots', label: 'GOTS certified material', unit: 'kg' },
  { k: 'ocsKg', c: 'mcdOcs', label: 'OCS certified material', unit: 'kg' },
  { k: 'grsKg', c: 'mcdGrs', label: 'GRS certified material', unit: 'kg' },
  { k: 'bciKg', c: 'mcdBci', label: 'BCI cotton', unit: 'kg' },
];

// ============================================================
// SMALL UTILITIES
// ============================================================
const num = (v: any): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const s = v.replace(/,/g, '').trim();
  if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return 0;
  const x = parseFloat(s);
  return Number.isFinite(x) ? x : 0;
};
const isObj = (v: any): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const deepSum = (v: any, depth = 0): number => {
  if (depth > 6 || v === null || v === undefined) return 0;
  if (Array.isArray(v)) return v.reduce((s: number, x: any) => s + deepSum(x, depth + 1), 0);
  if (isObj(v)) return Object.values(v).reduce((s: number, x: any) => s + deepSum(x, depth + 1), 0);
  return num(v);
};
const deepStats = (v: any, depth = 0): { sum: number; n: number } => {
  if (depth > 6 || v === null || v === undefined) return { sum: 0, n: 0 };
  if (Array.isArray(v) || isObj(v)) {
    const list: any[] = Array.isArray(v) ? v : Object.values(v);
    return list.reduce((a: { sum: number; n: number }, x: any) => { const s = deepStats(x, depth + 1); return { sum: a.sum + s.sum, n: a.n + s.n }; }, { sum: 0, n: 0 });
  }
  const x = num(v);
  return x > 0 ? { sum: x, n: 1 } : { sum: 0, n: 0 };
};
const fieldSum = (r: any, include: RegExp, exclude?: RegExp): number => {
  if (!isObj(r)) return 0;
  return Object.keys(r).reduce((s, k) => (include.test(k) && !(exclude && exclude.test(k)) ? s + deepSum(r[k]) : s), 0);
};
const fieldStats = (r: any, include: RegExp, exclude?: RegExp) => {
  const t = { sum: 0, n: 0 };
  if (!isObj(r)) return t;
  Object.keys(r).forEach(k => { if (include.test(k) && !(exclude && exclude.test(k))) { const s = deepStats(r[k]); t.sum += s.sum; t.n += s.n; } });
  return t;
};
const NOISE = /bdt|cost|price|taka|percent|%|ratio|(^|[_\s-])rate($|[_\s-])|_rate|rate_/i;
const C = (c: Comp, k: string) => c[k] || 0;
const addComp = (t: Comp, p: Comp) => { Object.keys(p).forEach(k => { t[k] = (t[k] || 0) + p[k]; }); };
const scaleComp = (t: Comp, s: number) => { Object.keys(t).forEach(k => { t[k] *= s; }); };
const sumComps = (list: Comp[]): Comp => { const t: Comp = {}; list.forEach(c => addComp(t, c)); return t; };

const fmt = (v: number | null | undefined, d = 2): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtA = (v: number | null | undefined): string => {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  return fmt(v, a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a === 0 ? 0 : 3);
};
const fmtPct = (v: number | null | undefined, d = 1): string => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
const pctOf = (a: number, b: number): number => (b > 0 ? (a / b) * 100 : 0);
const safeKey = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '-');
const readLS = (k: string): any => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { return null; } };
const writeLS = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full */ } };
const pearson = (a: number[], b: number[]): number | null => {
  const idx = a.map((_, i) => i).filter(i => a[i] > 0 && b[i] > 0);
  if (idx.length < 3) return null;
  const x = idx.map(i => a[i]), y = idx.map(i => b[i]);
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let sxy = 0, sxx = 0, syy = 0;
  x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; syy += (y[i] - my) ** 2; });
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
};
const pool = async <T,>(items: T[], limit: number, fn: (x: T) => Promise<void>): Promise<void> => {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; try { await fn(items[idx]); } catch { /* keep going */ } }
  });
  await Promise.all(workers);
};

// ============================================================
// ROW EXTRACTION & NORMALISATION (mirrors the App.tsx dashboard engine)
// ============================================================
const monthIdx = (r: any): number => {
  const raw = r?.month ?? r?.Month ?? r?.period ?? '';
  if (typeof raw === 'number' && raw >= 1 && raw <= 12) return raw - 1;
  const m = String(raw).trim().match(MONTH_RE);
  return m ? MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase()) : -1;
};
const isTotalRow = (r: any) => ['month', 'label', 'name', 'particulars', 'period', 'row']
  .some(k => typeof r?.[k] === 'string' && /^\s*(grand\s*)?(total|sum|average|avg)\b/i.test(r[k]));
const monthNameFromKey = (key: string): string | undefined => {
  const named = MONTHS.find(m => m.toLowerCase() === key.toLowerCase().slice(0, 3));
  if (named) return named;
  const i = Number(key);
  return Number.isInteger(i) && i >= 0 && i < 12 ? MONTHS[i] : undefined;
};
const flatten = (d: any, key?: string, depth = 0): any[] => {
  if (d === null || d === undefined || depth > 7) return [];
  if (Array.isArray(d)) return d.flatMap(x => flatten(x, undefined, depth + 1));
  if (!isObj(d)) return [];
  const entries = Object.entries(d);
  if (!entries.length) return [];
  const isContainer = entries.some(([, v]) => (Array.isArray(v) ? v.some(isObj) : isObj(v) && Object.keys(v).length > 0));
  if (!isContainer) return key && MONTH_RE.test(key) && !('month' in d) ? [{ ...d, month: key }] : [d];
  return entries.flatMap(([k, v]) => flatten(v, k, depth + 1));
};
const extractRows = (payload: any): any[] => {
  let src = payload?.data ?? payload?.rows ?? payload;
  if (isObj(src) && Array.isArray(src.months)) return src.months.map((r: any, i: number) => ({ ...r, month: r?.month || MONTHS[i] }));
  if (isObj(src) && isObj(src.rows)) src = src.rows;
  if (Array.isArray(src)) return src.filter(isObj).map((r: any, i: number) => ({ ...r, month: r?.month || MONTHS[i] }));
  if (isObj(src)) {
    const entries = Object.entries(src).filter(([, r]) => isObj(r));
    if (entries.length) return entries.map(([k, r]) => ({ ...(r as Record<string, any>), month: (r as any).month || monthNameFromKey(k) }));
  }
  return flatten(src);
};

const normalizeRows = (mod: ModKey, payload: any): any[] => {
  const rows = extractRows(payload);
  if (mod === 'waste') {
    const custom = isObj(payload?.custom) ? payload.custom : isObj(payload?.data?.custom) ? payload.data.custom : {};
    const sumGroups = (row: any, groups: string[], prefixes: string[]) => {
      const ids = new Set<string>();
      Object.keys(row || {}).filter(id => prefixes.some(p => id.startsWith(p))).forEach(id => ids.add(id));
      groups.forEach(g => { (Array.isArray(custom[g]) ? custom[g] : []).forEach((it: any) => { if (typeof it?.id === 'string') ids.add(it.id); }); });
      return [...ids].reduce((s, id) => s + num(row[id]), 0);
    };
    return rows.map(row => {
      const nonH = sumGroups(row, ['textile', 'plastic', 'othernonhaz'], ['textile_', 'plastic_', 'othernonhaz_']);
      const haz = sumGroups(row, ['electronics', 'electrical', 'chemdrum', 'hazother'], ['electronics_', 'electrical_', 'chemdrum_', 'hazother_']);
      const rec = sumGroups(row, ['recycle'], ['rr_', 'recycle_']);
      return {
        ...row,
        dashboardHazardous: num(row.dashboardHazardous) || haz,
        dashboardNonHazardous: num(row.dashboardNonHazardous) || nonH,
        dashboardGenerated: num(row.sum_gen ?? row.totalGenerated) || haz + nonH,
        dashboardRecycled: num(row.sum_rec ?? row.totalRecycled) || rec,
      };
    });
  }
  return rows.map(row => {
    const x = { ...row };
    if (mod === 'elec' && ('offPeak' in row || 'peak' in row || 'solar' in row)) {
      x.pe_meter1_offpeak = deepSum(row.offPeak); x.pe_meter1_peak = deepSum(row.peak); x.pe_meter1_flat = deepSum(row.flat);
      x.solar_meter1_kwh = deepSum(row.solar); x.gen1_kwh = deepSum(row.generators);
    } else if ((mod === 'fuel' || mod === 'boiler') && ('ngValues' in row || 'boilerNgValues' in row || 'genDieselValues' in row || 'boilerDieselValues' in row)) {
      x.ng_meter1_m3 = deepSum(mod === 'fuel' ? row.ngValues : row.boilerNgValues) || num(row.ng_meter1_m3);
      x.diesel_gen1_l = deepSum(row.genDieselValues) || num(row.diesel_gen1_l);
      x.diesel_boiler_l = deepSum(row.boilerDieselValues) || num(row.diesel_boiler_l);
      if (mod === 'fuel') {
        x.vehicle_diesel_l = num(row.vehDieselL) || num(row.vehicle_diesel_l);
        x.vehicle_cng_m3 = num(row.vehCngM3) || num(row.vehicle_cng_m3);
        x.vehicle_octane_l = num(row.vehOctaneL) || num(row.vehicle_octane_l);
      }
    } else if (mod === 'prod' && 'prodPcs' in row) {
      x.prod_pcs_stst = deepSum(row.prodPcs);
      x.shipment_pcs = deepSum(row.shipPcs);
      x.shipment_kg = deepSum(row.shipKg);
      x.shipment_sam = deepSum(row.shipSam);
      x.floor_kg = num(row.total_production_kg ?? row.totalProductionKg);
      x.floor_sam = deepSum(row.prodSam) || (x.prod_pcs_stst * num(row.averageSMV));
    } else if (mod === 'water' && ('municipal' in row || 'ground' in row)) {
      x.total_withdrawal_m3 = deepSum(row.municipal) + deepSum(row.ground) + deepSum(row.rain) + deepSum(row.rainwater) + deepSum(row.surface);
      x.recycled_reuse_m3 = deepSum(row.reuse) + num(row.condensate);
    }
    return x;
  });
};

const monthSlot = (rows: any[], i: number, positionalOK: boolean): number => {
  const mi = monthIdx(rows[i]);
  return mi >= 0 ? mi : positionalOK ? i : 12;
};
const mergeFuelRows = (primary: any[], boiler: any[]): any[] => {
  const rowAt = (rows: any[], m: number) =>
    rows.find(r => monthIdx(r) === m) || (rows.length === 12 ? rows[m] : m === 0 && rows.length === 1 ? rows[0] : undefined);
  const gasOf = (r: any) => num(r.ng_meter1_m3) + num(r.ng_meter2_m3);
  const dieselOf = (r: any) => num(r.diesel_gen1_l) + num(r.diesel_gen2_l) + num(r.diesel_boiler_l);
  return MONTHS.map((month, m) => {
    const p = rowAt(primary, m) || {}, b = rowAt(boiler, m) || {};
    const gas = gasOf(p) > 0 ? p : b, dsl = dieselOf(p) > 0 ? p : b;
    const other = fieldSum(p, /furnace|biomass|coal|lpg|husk|wood|pellet/i, NOISE) || fieldSum(b, /furnace|biomass|coal|lpg|husk|wood|pellet/i, NOISE);
    return {
      month, ng_meter1_m3: num(gas.ng_meter1_m3), ng_meter2_m3: num(gas.ng_meter2_m3), ng_total_bdt: num(gas.ng_total_bdt),
      diesel_gen1_l: num(dsl.diesel_gen1_l), diesel_gen2_l: num(dsl.diesel_gen2_l), diesel_boiler_l: num(dsl.diesel_boiler_l), diesel_total_bdt: num(dsl.diesel_total_bdt),
      vehicle_diesel_l: num(p.vehicle_diesel_l), vehicle_cng_m3: num(p.vehicle_cng_m3), vehicle_octane_l: num(p.vehicle_octane_l), other_fuel_qty: other,
    };
  });
};

// ----- row -> component quantity -----
const elecRow = (r: any): Comp => {
  const m1 = num(r.pe_meter1_offpeak) + num(r.pe_meter1_peak), m2 = num(r.pe_meter2_offpeak) + num(r.pe_meter2_peak);
  const pe = (m1 || num(r.pe_meter1_flat)) + (m2 || num(r.pe_meter2_flat))
    || (num(r.pe_domestic_kwh) + num(r.pe_production_kwh))
    || fieldSum(r, /(purchas|grid|^pe_|electric).*kwh/i, /solar|gen|bdt|cost|domestic|production|total|rate/i);
  return {
    pe, solar: (num(r.solar_meter1_kwh) + num(r.solar_meter2_kwh)) || fieldSum(r, /solar/i, NOISE),
    genKwh: num(r.gen1_kwh) + num(r.gen2_kwh), peBdt: num(r.pe_total_bdt),
  };
};
const fuelRow = (r: any): Comp => {
  const ng = num(r.ng_meter1_m3) + num(r.ng_meter2_m3) || fieldSum(r, /(natural.?gas|^ng_).*(m3|m³)/i, NOISE);
  let dGen = num(r.diesel_gen1_l) + num(r.diesel_gen2_l);
  const dBoiler = num(r.diesel_boiler_l);
  if (!dGen && !dBoiler) dGen = fieldSum(r, /^diesel.*(_l$|litre|liter)/i, /bdt|cost|rate|vehicle/i);
  return {
    ng, dGen, dBoiler, vDiesel: num(r.vehicle_diesel_l), vCng: num(r.vehicle_cng_m3), vOct: num(r.vehicle_octane_l),
    otherFuel: num(r.other_fuel_qty) || fieldSum(r, /furnace|biomass|coal|lpg|husk|wood|pellet/i, NOISE),
    ngBdt: num(r.ng_total_bdt), dieselBdt: num(r.diesel_total_bdt),
  };
};
const prodRow = (r: any): Comp => {
  const floorPcs = num(r.prod_pcs_stst) + num(r.prod_pcs_ca) + num(r.prod_pcs_ms) + num(r.prod_pcs_varner) + num(r.prod_pcs_next) + num(r.prod_pcs_fenatech) + num(r.prod_pcs_4f);
  const pcs = num(r.shipment_pcs) || deepSum(r.shipPcs) || fieldSum(r, /(shipment|ship)[\s_.-]*(pcs|piece)/i, NOISE);
  const kg = num(r.shipment_kg) || deepSum(r.shipKg) || fieldSum(r, /(shipment|ship)[\s_.-]*(kg|weight)/i, NOISE);
  const sam = num(r.shipment_sam) || deepSum(r.shipSam) || fieldSum(r, /(shipment|ship)[\s_.-]*sam/i, NOISE);
  const smv = num(r.average_smv);
  const man = num(r.man_power);
  return {
    pcs, kg, sam, floorPcs, floorKg: num(r.floor_kg) || num(r.total_production_kg), floorSam: num(r.floor_sam) || floorPcs * smv,
    smvSum: smv, smvN: smv > 0 ? 1 : 0, manSum: man, manN: man > 0 ? 1 : 0, prodWd: num(r.working_days),
  };
};
const recycledWaterOf = (r: any): number =>
  'recycled_reuse_m3' in r ? num(r.recycled_reuse_m3) : fieldSum(r, /recycl|reuse|reclaim|condensate|gr[ae]y/i, NOISE);
const waterRow = (r: any): Comp => {
  const wMuni = fieldSum(r, /municipal|wasa|supply/i, NOISE), wGround = fieldSum(r, /ground|deep|well|dtw/i, NOISE);
  const wRain = fieldSum(r, /rain/i, NOISE), wSurface = fieldSum(r, /surface|river|lake|pond/i, NOISE);
  let wTotal = num(r.total_withdrawal_m3) || wMuni + wGround + wRain + wSurface;
  if (!wTotal) wTotal = fieldSum(r, /(total.*(m3|m³|withdraw))|(withdraw.*total)/i, /bdt|cost/i);
  if (!wTotal) wTotal = fieldSum(r, /(m3|m³|withdraw)/i, /bdt|cost|total|month|recycl|reuse|percent|%/i);
  return {
    wMuni, wGround, wRain, wSurface, wTotal,
    wProd: fieldSum(r, /(prod|process|industrial).*(m3|m³|water)/i, NOISE),
    wDomestic: fieldSum(r, /domestic.*(m3|m³|water)/i, NOISE),
  };
};
const wwRow = (r: any): Comp => ({
  wwGen: fieldSum(r, /(inlet|influent|generat|raw).*(m3|m³|flow|vol)/i, NOISE),
  etpTreated: fieldSum(r, /(treated|outlet|effluent|discharge).*(m3|m³|flow|vol)/i, NOISE),
});
const wasteRow = (r: any): Comp => {
  const strs = Object.values(r || {}).filter(v => typeof v === 'string').join(' ');
  const cat = /non[\s_-]?hazard/i.test(strs) ? 'non' : /hazard/i.test(strs) ? 'haz' : '';
  let haz = num(r.dashboardHazardous) || fieldSum(r, /hazard/i, /non[\s_-]?hazard|bdt|cost|percent|%|(^|[_\s-])rate|dashboard/i);
  let non = num(r.dashboardNonHazardous) || fieldSum(r, /non[\s_-]?hazard/i, /bdt|cost|percent|%|(^|[_\s-])rate|dashboard/i);
  if (!num(r.dashboardHazardous) && !num(r.dashboardNonHazardous) && !haz && !non && cat) {
    const q = fieldSum(r, /(qty|quantity|weight|kg|amount|total)/i, /bdt|cost|percent|%|price|recycl|(^|[_\s-])rate/i);
    if (cat === 'haz') haz = q; else non = q;
  }
  const rec = num(r.dashboardRecycled) || fieldSum(r, /recycl|reuse/i, NOISE);
  let gen = num(r.dashboardGenerated) || fieldSum(r, /(total|generat)/i, /bdt|cost|percent|%|recycl|(^|[_\s-])rate|dashboard/i);
  if (!gen) gen = haz + non;
  return {
    haz, nonHaz: non, wasteRec: rec, wasteGen: gen,
    landfill: fieldSum(r, /landfill/i, NOISE), incin: fieldSum(r, /incinerat/i, NOISE),
    rejA: fieldSum(r, /reject.*(grade[\s_-]?a|[\s_-]a$)/i, NOISE), rejB: fieldSum(r, /reject.*(grade[\s_-]?b|[\s_-]b$)/i, NOISE),
    rejC: fieldSum(r, /reject.*(grade[\s_-]?c|[\s_-]c$)/i, NOISE),
    vendorRec: fieldSum(r, /vendor|third.?party|recover/i, /bdt|cost|percent|%|price|(^|[_\s-])rate|haz/i),
  };
};
const AIR: { k: string; re: RegExp }[] = [
  { k: 'pm25', re: /pm[\s_.]?2[._]?5/i }, { k: 'pm10', re: /pm[\s_.]?10/i },
  { k: 'sox', re: /sox|so2|so_x|sulph?ur/i }, { k: 'nox', re: /nox|no2|no_x|nitrogen/i },
  { k: 'co', re: /(^|[_\s-])co($|[_\s-])|carbon.?monoxide/i },
];
const airRow = (r: any): Comp => {
  const o: Comp = {};
  AIR.forEach(a => { const s = fieldStats(r, a.re, NOISE); o[`a_${a.k}`] = s.sum; o[`a_${a.k}_n`] = s.n; });
  return o;
};
const refRow = (r: any): Comp => {
  const total = fieldSum(r, /total.*kg|kg.*total/i, /bdt|cost|gwp|co2/i);
  const parts = total || fieldSum(r, /top.?up|refill|recharg|leak|added/i, /bdt|cost|gwp|co2|ods|percent|%|date/i);
  return { refKg: parts, refCo2eT: fieldSum(r, /co2e|tco2|t_co2/i, /bdt|cost/i) };
};
const commRow = (r: any): Comp => ({ commCo2eT: fieldSum(r, /co2e|tco2|t_co2/i, /bdt|cost/i) });
const treeRow = (r: any): Comp => ({ trees: fieldSum(r, /tree|sapling|plantation/i, /bdt|cost|percent|%/i) });
const exactOr = (r: any, k: string, rx?: RegExp, ex?: RegExp): number =>
  r[k] !== undefined && r[k] !== '' && r[k] !== null ? deepSum(r[k]) : rx ? fieldSum(r, rx, ex) : 0;
const HR_RX: Record<string, RegExp> = {
  male: /(^|_)male(_|$)/i, female: /(^|_)female(_|$)/i, staff: /(^|_)staff(_|$)/i, worker: /(^|_)workers?(_|$)/i,
  newJoiners: /joiner|new.?hire|recruit/i, leavers: /leaver|resign|separat|turnover.?count/i, absentDays: /absent.*day|absence/i,
  workingDays: /working.?days/i, trainingEhsHrs: /ehs.*(hour|hrs)/i, trainingChemHrs: /chem.*(hour|hrs)/i, trainingFireHrs: /fire.*(hour|hrs)/i,
  ltiCases: /lti|lost.?time/i, hoursWorked: /hours?.?worked|man.?hours/i, firstAidCases: /first.?aid/i, medicalVisits: /medical/i,
  childcareUsers: /child.?care|daycare/i, gatePassCount: /gate.?pass.*(count|events|no)/i, gatePassMinutes: /gate.?pass.*(min|duration)/i,
};
const hrRow = (r: any): Comp => {
  const o: Comp = {};
  HR_FIELDS.forEach(f => { o[f.c] = exactOr(r, f.k, HR_RX[f.k], NOISE); });
  const total = o.hrMale + o.hrFemale || o.hrStaff + o.hrWorker || exactOr(r, 'totalManpower', /total.*(man.?power|workforce|headcount)/i);
  o.hrTotal = total; o.hrN = total > 0 ? 1 : 0;
  return o;
};
const MCD_RX: Record<string, RegExp> = {
  knitFabricKg: /knit.*(kg|fabric)/i, wovenFabricKg: /woven.*(kg|fabric)/i, threadKg: /thread/i, trimsPcs: /trim|label|button/i,
  cartonPcs: /carton/i, polyKg: /poly/i, fabricWasteKg: /wast/i, gotsKg: /gots/i, ocsKg: /ocs/i, grsKg: /grs/i, bciKg: /bci/i,
};
const mcdRow = (r: any): Comp => {
  const o: Comp = {};
  MCD_FIELDS.forEach(f => { o[f.c] = exactOr(r, f.k, MCD_RX[f.k], NOISE); });
  return o;
};

const buildMonthly = (rows: Partial<Record<ModKey, any[]>>): Comp[] => {
  const out: Comp[] = Array.from({ length: 13 }, () => ({}));
  const put = (list: any[] | undefined, fn: (r: any) => Comp) => {
    if (!list) return;
    const clean = list.filter(r => isObj(r) && !isTotalRow(r));
    const positional = clean.length === 12 && clean.every(r => monthIdx(r) < 0);
    clean.forEach((r, i) => addComp(out[monthSlot(clean, i, positional)], fn(r)));
  };
  put(rows.elec, elecRow); put(rows.fuel, fuelRow); put(rows.prod, prodRow); put(rows.water, waterRow);
  put(rows.ww, wwRow); put(rows.waste, wasteRow); put(rows.air, airRow); put(rows.ref, refRow);
  put(rows.comm, commRow); put(rows.hr, hrRow); put(rows.mcd, mcdRow);
  const wwList = rows.ww && rows.ww.length ? rows.ww : rows.water;
  put(wwList, r => ({ wRecycled: recycledWaterOf(r) }));
  (['air', 'comm', 'waste', 'ref'] as ModKey[]).forEach(k => put(rows[k], treeRow));
  return out;
};

// ============================================================
// CHEMICAL INVENTORY (CIL 2.0 / ZDHC) — same derivation as App.tsx
// ============================================================
interface ChemMetrics { total: number; usage: number; zdhcScope: number; l1: number; l2: number; l3: number; expiring: number; monthlyUsage: number[]; }
const emptyChem = (): ChemMetrics => ({ total: 0, usage: 0, zdhcScope: 0, l1: 0, l2: 0, l3: 0, expiring: 0, monthlyUsage: Array(12).fill(0) });
const deriveChem = (payload: any, year: number): ChemMetrics => {
  const m = emptyChem();
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  const rows = data?.rows;
  if (!isObj(rows)) return m;
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const rm = typeof data?.meta?.reportingMonth === 'string' ? /^(\d{4})-(\d{2})$/.exec(data.meta.reportingMonth) : null;
  const usageMonth = rm && Number(rm[1]) === year ? Number(rm[2]) - 1 : -1;
  Object.entries(rows).forEach(([section, list]) => {
    if (!Array.isArray(list)) return;
    list.forEach((row: any) => {
      if (!isObj(row) || typeof row.name !== 'string' || !row.name.trim()) return;
      m.total += 1;
      const has = [row.start, row.delivered, row.end].some(v => v !== '' && v != null);
      if (has) m.usage += num(row.start) + num(row.delivered) - num(row.end);
      if (section === 'production' || section === 'others') {
        m.zdhcScope += 1;
        if (row.level === 'Level 1') m.l1 += 1;
        if (row.level === 'Level 2') m.l2 += 1;
        if (row.level === 'Level 3') m.l3 += 1;
      }
      if (typeof row.expiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.expiry)) {
        const e = Date.parse(`${row.expiry}T00:00:00Z`);
        if (Number.isFinite(e) && Math.round((e - today) / 86400000) <= 60) m.expiring += 1;
      }
    });
  });
  if (usageMonth >= 0 && usageMonth < 12) m.monthlyUsage[usageMonth] = m.usage;
  return m;
};

// ============================================================
// LIVE LOADER (Firestore first, then localStorage drafts; cached 60 s)
// ============================================================
interface UnitData { monthly: Comp[]; chem: ChemMetrics; has: Record<string, boolean>; any: boolean; }
const unitCache = new Map<string, { t: number; data: UnitData }>();

const fetchModule = async (restGet: RestGet | undefined, unit: string, year: number, mod: ModKey): Promise<any | null> => {
  const src = MODULE_SOURCES[mod];
  if (restGet) {
    for (const id of src.ids) {
      try {
        const d = await restGet(`inventory_data/${unit}_${year}_${id}`);
        if (d && d.data !== undefined && d.data !== null) return d.data;
      } catch { /* try next id */ }
    }
  }
  for (const p of src.ls) {
    const v = readLS(`${p}_${unit}_${year}`);
    if (v !== null && typeof v === 'object') return v;
  }
  return null;
};

const fetchInventoryPayload = async (restGet: RestGet | undefined, unit: string, year: number, moduleId: string, localKey: string): Promise<any | null> => {
  if (restGet) {
    try {
      const doc = await restGet(`inventory_data/${unit}_${year}_${moduleId}`);
      if (doc?.data !== undefined && doc.data !== null) return doc.data;
    } catch (error) {
      console.error(`Could not load ${moduleId} for ${unit} (${year}).`, error);
    }
  }
  const local = readLS(localKey);
  return isObj(local) ? local : null;
};

const loadUnitYear = async (restGet: RestGet | undefined, unit: string, year: number): Promise<UnitData> => {
  const key = `${unit}|${year}`;
  const hit = unitCache.get(key);
  if (hit && Date.now() - hit.t < 60000) return hit.data;

  const mods: ModKey[] = ['prod', 'elec', 'fuel', 'boiler', 'water', 'ww', 'waste', 'air', 'ref', 'comm', 'chem', 'hr', 'mcd'];
  const raw: Partial<Record<ModKey, any>> = {};
  await Promise.all(mods.map(async m => { raw[m] = await fetchModule(restGet, unit, year, m); }));

  const rows: Partial<Record<ModKey, any[]>> = {};
  const has: Record<string, boolean> = {};
  (['prod', 'elec', 'water', 'ww', 'waste', 'air', 'ref', 'comm', 'hr', 'mcd'] as ModKey[]).forEach(m => {
    if (raw[m] !== null && raw[m] !== undefined) { rows[m] = normalizeRows(m, raw[m]); has[m] = rows[m]!.length > 0; } else has[m] = false;
  });
  if (raw.fuel !== null && raw.fuel !== undefined || raw.boiler !== null && raw.boiler !== undefined) {
    rows.fuel = mergeFuelRows(raw.fuel ? normalizeRows('fuel', raw.fuel) : [], raw.boiler ? normalizeRows('boiler', raw.boiler) : []);
    has.fuel = true;
  } else has.fuel = false;

  // legacy fallback (energy_data / production_data) exactly like App.tsx
  if (restGet && (!rows.elec?.length || !rows.fuel?.length || !rows.prod?.length)) {
    const [e, p] = await Promise.all([
      restGet(`energy_data/${unit}_${year}`).catch(() => null), restGet(`production_data/${unit}_${year}`).catch(() => null),
    ]);
    const eRows = flatten(e?.rows), pRows = flatten(p?.rows);
    if (!rows.elec?.length && eRows.length) { rows.elec = eRows; has.elec = true; }
    if (!rows.fuel?.length && eRows.length) { rows.fuel = eRows; has.fuel = true; }
    if (!rows.prod?.length && pRows.length) { rows.prod = pRows; has.prod = true; }
  }

  const monthly = buildMonthly(rows);
  let chem = emptyChem();
  if (raw.chem !== null && raw.chem !== undefined) { chem = deriveChem(raw.chem, year); has.chem = chem.total > 0; } else has.chem = false;
  monthly.forEach((c, i) => { if (i < 12) c.chemKg = chem.monthlyUsage[i] || 0; });

  const data: UnitData = { monthly, chem, has, any: Object.values(has).some(Boolean) };
  unitCache.set(key, { t: Date.now(), data });
  return data;
};

// ============================================================
// PERIODS
// ============================================================
interface Period { freq: Freq; year: number; month: number; week: number; half: number }
const daysIn = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
const weekFractions = (year: number, month: number): number[] => {
  const d = daysIn(year, month);
  const f: number[] = [];
  let left = d;
  while (left > 0) { const take = Math.min(7, left); f.push(take / d); left -= take; }
  return f;
};
const periodMonths = (p: Period): number[] =>
  p.freq === 'weekly' || p.freq === 'monthly' ? [p.month] : p.freq === 'semi' ? (p.half === 0 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11]) : MONTHS.map((_, i) => i);
const periodScale = (p: Period): number => (p.freq === 'weekly' ? weekFractions(p.year, p.month)[p.week] ?? 1 : 1);
const periodComp = (monthly: Comp[], p: Period): Comp => {
  const t: Comp = {};
  periodMonths(p).forEach(m => addComp(t, monthly[m] || {}));
  if (p.freq === 'yearly') addComp(t, monthly[12] || {});
  const s = periodScale(p);
  if (s !== 1) scaleComp(t, s);
  return t;
};
const periodLabel = (p: Period): string =>
  p.freq === 'weekly' ? `Week ${p.week + 1} of ${MONTHS_FULL[p.month]} ${p.year}` :
  p.freq === 'monthly' ? `${MONTHS_FULL[p.month]} ${p.year}` :
  p.freq === 'semi' ? `${p.half === 0 ? 'H1 (Jan–Jun)' : 'H2 (Jul–Dec)'} ${p.year}` : `Full Year ${p.year}`;
const periodMonthCount = (p: Period): number => (p.freq === 'weekly' || p.freq === 'monthly' ? periodScale(p) : periodMonths(p).length);
const trendBuckets = (monthly: Comp[], p: Period): { label: string; comp: Comp }[] => {
  if (p.freq === 'weekly') {
    const fr = weekFractions(p.year, p.month);
    return fr.map((f, i) => { const c = { ...(monthly[p.month] || {}) }; scaleComp(c, f); return { label: `W${i + 1}`, comp: c }; });
  }
  const months = p.freq === 'semi' ? periodMonths(p) : MONTHS.map((_, i) => i);
  return months.map(m => ({ label: MONTHS[m], comp: monthly[m] || {} }));
};
const highlightIndex = (p: Period): number =>
  p.freq === 'weekly' ? p.week : p.freq === 'monthly' ? p.month : -1;

// ============================================================
// METRICS (all absolute quantities + derived values for one Comp)
// ============================================================
interface Params {
  refGwp: number; landfillEf: number; incinEf: number; otherFuelNcv: number; otherFuelEf: number; treeKgYr: number;
  tGrid: number; tNg: number; tDiesel: number; tOct: number; tCng: number; tVehMaint: number;
  tWaterM3: number; tEtpM3: number; tHazKg: number; tNonHazKg: number; tScrapKg: number;
}
const DEFAULT_PARAMS: Params = {
  refGwp: 1810, landfillEf: 0.5, incinEf: 1.0, otherFuelNcv: 25, otherFuelEf: 0, treeKgYr: 21.77,
  tGrid: 12, tNg: 30, tDiesel: 105, tOct: 125, tCng: 43, tVehMaint: 0, tWaterM3: 8, tEtpM3: 25, tHazKg: 25, tNonHazKg: 3, tScrapKg: 25,
};
interface Metrics {
  pcs: number; kg: number; sam: number; floorPcs: number; floorKg: number; floorSam: number; smv: number;
  gridKwh: number; solarKwh: number; genKwh: number; ngM3: number; dieselGenL: number; dieselBoilerL: number; otherFuel: number;
  vDieselL: number; vCngM3: number; vOctL: number;
  mjGrid: number; mjSolar: number; mjNg: number; mjDiesel: number; mjOther: number; mjVeh: number; energyMJ: number; renewPct: number;
  s1Stat: number; s1Veh: number; s1Ref: number; s1: number; s2: number; s3Waste: number; s3Comm: number; s3: number; ghg: number;
  vehCo2eT: number;
  waterTotal: number; wMuni: number; wGround: number; wRain: number; wSurface: number; wRecycled: number; wProd: number; wDomestic: number;
  wwGen: number; etpTreated: number; reusePct: number;
  haz: number; nonHaz: number; wasteGen: number; wasteRec: number; recPct: number; landfill: number; incin: number; otherDisp: number;
  rejA: number; rejB: number; rejC: number; vendorRec: number;
  chemKg: number;
  air: Record<string, number | null>; trees: number; treeOffsetT: number;
}
interface Ctx { f: Factors; ncv: Factors; params: Params }
const deriveMetrics = (c: Comp, x: Ctx): Metrics => {
  const { f, ncv, params: p } = x;
  const pe = C(c, 'pe'), solar = C(c, 'solar'), ng = C(c, 'ng'), dG = C(c, 'dGen'), dB = C(c, 'dBoiler');
  const vD = C(c, 'vDiesel'), vC = C(c, 'vCng'), vO = C(c, 'vOct'), oth = C(c, 'otherFuel');
  const mjGrid = pe * ncv.grid_electricity, mjSolar = solar * ncv.grid_electricity, mjNg = ng * ncv.natural_gas;
  const mjDiesel = (dG + dB) * ncv.diesel, mjOther = oth * p.otherFuelNcv;
  const mjVeh = vD * ncv.diesel + vC * ncv.cng + vO * ncv.petrol_octane;
  const energyMJ = mjGrid + mjSolar + mjNg + mjDiesel + mjOther + mjVeh;
  const s1Stat = (ng * f.natural_gas + (dG + dB) * f.diesel + oth * p.otherFuelEf) / 1000;
  const s1Veh = (vD * f.diesel + vC * f.cng + vO * f.petrol_octane) / 1000;
  const s1Ref = C(c, 'refCo2eT') > 0 ? C(c, 'refCo2eT') : (C(c, 'refKg') * p.refGwp) / 1000;
  const s1 = s1Stat + s1Veh + s1Ref;
  const s2 = (pe * f.grid_electricity) / 1000;
  const landfill = C(c, 'landfill'), incin = C(c, 'incin');
  const wasteGen = C(c, 'wasteGen'), wasteRec = C(c, 'wasteRec');
  const disposed = Math.max(0, wasteGen - wasteRec);
  const otherDisp = Math.max(0, disposed - landfill - incin);
  const s3Waste = ((landfill + otherDisp) * p.landfillEf + incin * p.incinEf) / 1000;
  const s3Comm = C(c, 'commCo2eT');
  const s3 = s3Waste + s3Comm;
  const wTotal = C(c, 'wTotal'), wRec = C(c, 'wRecycled');
  const air: Record<string, number | null> = {};
  AIR.forEach(a => { const n = C(c, `a_${a.k}_n`); air[a.k] = n > 0 ? C(c, `a_${a.k}`) / n : null; });
  const trees = C(c, 'trees');
  return {
    pcs: C(c, 'pcs'), kg: C(c, 'kg'), sam: C(c, 'sam'),
    floorPcs: C(c, 'floorPcs'), floorKg: C(c, 'floorKg'), floorSam: C(c, 'floorSam'),
    smv: C(c, 'smvN') > 0 ? C(c, 'smvSum') / C(c, 'smvN') : 0,
    gridKwh: pe, solarKwh: solar, genKwh: C(c, 'genKwh'), ngM3: ng, dieselGenL: dG, dieselBoilerL: dB, otherFuel: oth,
    vDieselL: vD, vCngM3: vC, vOctL: vO,
    mjGrid, mjSolar, mjNg, mjDiesel, mjOther, mjVeh, energyMJ, renewPct: pctOf(mjSolar, energyMJ),
    s1Stat, s1Veh, s1Ref, s1, s2, s3Waste, s3Comm, s3, ghg: s1 + s2 + s3, vehCo2eT: s1Veh,
    waterTotal: wTotal, wMuni: C(c, 'wMuni'), wGround: C(c, 'wGround'), wRain: C(c, 'wRain'), wSurface: C(c, 'wSurface'),
    wRecycled: wRec, wProd: C(c, 'wProd'), wDomestic: C(c, 'wDomestic'),
    wwGen: C(c, 'wwGen') || C(c, 'etpTreated'), etpTreated: C(c, 'etpTreated'), reusePct: Math.min(100, pctOf(wRec, wTotal + wRec)),
    haz: C(c, 'haz'), nonHaz: C(c, 'nonHaz'), wasteGen, wasteRec, recPct: Math.min(100, pctOf(wasteRec, wasteGen)), landfill, incin, otherDisp,
    rejA: C(c, 'rejA'), rejB: C(c, 'rejB'), rejC: C(c, 'rejC'), vendorRec: C(c, 'vendorRec'),
    chemKg: C(c, 'chemKg'), air, trees, treeOffsetT: (trees * p.treeKgYr) / 1000,
  };
};

// ----- KPI definitions: Baseline vs Target vs Actual -----
interface KpiDef {
  id: string; label: string; short: string; color: string; icon: React.ElementType;
  abs: (m: Metrics) => number; mult: number; absUnit: string; intUnit: string; // intUnit prefix for /Pcs or /Kg
}
const KPI_DEFS: KpiDef[] = [
  { id: 'energy', label: 'Energy', short: 'Energy', color: P.amber, icon: Zap, abs: m => m.energyMJ, mult: 1, absUnit: 'MJ', intUnit: 'MJ' },
  { id: 'ghg', label: 'GHG – Total (Scope 1+2+3)', short: 'GHG Total', color: P.blue, icon: Wind, abs: m => m.ghg, mult: 1000, absUnit: 'tCO₂e', intUnit: 'kg CO₂e' },
  { id: 'ghg1', label: 'GHG – Scope 1', short: 'Scope 1', color: P.rose, icon: Flame, abs: m => m.s1, mult: 1000, absUnit: 'tCO₂e', intUnit: 'kg CO₂e' },
  { id: 'ghg2', label: 'GHG – Scope 2', short: 'Scope 2', color: P.violet, icon: Zap, abs: m => m.s2, mult: 1000, absUnit: 'tCO₂e', intUnit: 'kg CO₂e' },
  { id: 'ghg3', label: 'GHG – Scope 3', short: 'Scope 3', color: P.cyan, icon: Layers, abs: m => m.s3, mult: 1000, absUnit: 'tCO₂e', intUnit: 'kg CO₂e' },
  { id: 'water', label: 'Water Withdrawal', short: 'Water', color: P.cyan, icon: Droplets, abs: m => m.waterTotal, mult: 1000, absUnit: 'm³', intUnit: 'L' },
  { id: 'ww', label: 'Wastewater', short: 'Wastewater', color: P.violet, icon: Droplets, abs: m => m.wwGen, mult: 1000, absUnit: 'm³', intUnit: 'L' },
  { id: 'waste', label: 'Solid Waste', short: 'Waste', color: P.rose, icon: Trash2, abs: m => m.wasteGen, mult: 1000, absUnit: 'kg', intUnit: 'g' },
  { id: 'chem', label: 'Chemical', short: 'Chemical', color: P.emerald, icon: Beaker, abs: m => m.chemKg, mult: 1000, absUnit: 'kg', intUnit: 'g' },
];
const intensityOf = (m: Metrics, k: KpiDef, basis: Basis, productionSource: 'shipment' | 'floor' = 'shipment'): number | null => {
  const den = productionSource === 'floor'
    ? basis === 'Pcs' ? m.floorPcs : basis === 'Kg' ? m.floorKg : m.floorSam
    : basis === 'Pcs' ? m.pcs : basis === 'Kg' ? m.kg : m.sam;
  return den > 0 ? (k.abs(m) * k.mult) / den : null;
};

// ============================================================
// BASELINE / TARGET / CAP DISCOVERY (reads BaselineTargetEvaluation store, read-only)
// ============================================================
interface PlanRow { id?: string; action?: string; status?: string; targetPct?: string; section?: string; responsible?: string }
interface TargetCfg {
  found: boolean; name: string; ltPct: number; duration: number; startYear: number | null; stStart: string; stEnd: string;
  review: string; plan: PlanRow[];
}
const kpiFromKey = (key: string): string | null => {
  const k = key.toLowerCase();
  if (/wastewater|waste-?water|_ww_|-ww-|etp/.test(k)) return 'ww';
  if (/chem/.test(k)) return 'chem';
  if (/water/.test(k)) return 'water';
  if (/ghg|emission|carbon|co2/.test(k)) return /scope[-_]?1|[-_]s1[-_]/.test(k) ? 'ghg1' : /scope[-_]?2|[-_]s2[-_]/.test(k) ? 'ghg2' : /scope[-_]?3|[-_]s3[-_]/.test(k) ? 'ghg3' : 'ghg';
  if (/waste/.test(k)) return 'waste';
  if (/elec|energy|fuel|gas|diesel|solar/.test(k)) return 'energy';
  return null;
};
const toTargetCfg = (c: any): TargetCfg => ({
  found: true, name: String(c?.targetName || ''), ltPct: num(c?.ltPct), duration: Math.max(1, num(c?.duration) || 5),
  startYear: c?.startDate ? parseInt(String(c.startDate).slice(0, 4), 10) || null : null,
  stStart: String(c?.shortTermStartYear || ''), stEnd: String(c?.shortTermEndYear || ''), review: String(c?.reviewFrequency || ''),
  plan: Array.isArray(c?.plan) ? c.plan.filter((r: any) => isObj(r) && (String(r.action || '').trim() || num(r.targetPct) > 0)) : [],
});
const keyCandidates = (unit: string, baseYear: number, kpi: string): string[] => {
  const h = BTE_HINTS[kpi];
  const out: string[] = [];
  const cat = kpi === 'energy' || kpi === 'water' ? 'Production' : 'Production';
  h.resources.forEach(res => h.unitOpts.forEach(uo => (h.scopes || ['total']).forEach(sc => {
    out.push(safeKey(`bte_${unit}_${baseYear}_Normalized_${res}_${cat}_${sc}_All Sources_All Waste_All Items_Recycled / Reused_Pcs_${uo}`));
  })));
  return out.slice(0, 6);
};
const loadTargets = async (units: string[], baseYear: number, restGet: RestGet | undefined): Promise<Record<string, Record<string, TargetCfg>>> => {
  const out: Record<string, Record<string, TargetCfg>> = {};
  units.forEach(u => { out[u] = {}; });
  // 1) localStorage scan: every key BTE has ever autosaved
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('bte_') || key.startsWith('bte_profile_')) continue;
      units.forEach(u => {
        if (!key.startsWith(`bte_${safeKey(u)}_${baseYear}_`)) return;
        const kpi = kpiFromKey(key.slice(`bte_${safeKey(u)}_${baseYear}_`.length));
        if (!kpi || out[u][kpi]) return;
        const cfg = readLS(key);
        if (isObj(cfg)) out[u][kpi] = toTargetCfg(cfg);
      });
    }
  } catch { /* ignore */ }
  // 2) Firestore esg_data/{targetKey}
  if (restGet) {
    const jobs: { u: string; kpi: string }[] = [];
    units.forEach(u => Object.keys(BTE_HINTS).forEach(kpi => { if (!out[u][kpi]) jobs.push({ u, kpi }); }));
    await pool(jobs, 8, async ({ u, kpi }) => {
      for (const key of keyCandidates(u, baseYear, kpi)) {
        try {
          const d = await restGet(`${BTE_COLLECTION}/${key}`);
          if (d?.config && isObj(d.config)) { out[u][kpi] = toTargetCfg(d.config); return; }
        } catch { /* next */ }
      }
    });
  }
  return out;
};

// ============================================================
// COMPLIANCE / LEGAL / AUDIT READINESS
// ============================================================
type StatusClass = 'ok' | 'partial' | 'non' | 'pending';
const statusClass = (s: any): StatusClass => {
  const t = String(s || '').toLowerCase();
  if (/non[\s-]?compl|overdue|expired|fail|reject|not met|open|major/.test(t)) return 'non';
  if (/partial|expir|due|renew|soon|progress/.test(t)) return 'partial';
  if (/compl|valid|active|\bok\b|done|closed|met|pass|yes|approved|verified/.test(t)) return 'ok';
  return 'pending';
};
const parseDate = (v: any): number | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : null;
};
interface Tally { total: number; ok: number; partial: number; non: number; pending: number; soon: number; overdue: number; found: boolean }
const emptyTally = (): Tally => ({ total: 0, ok: 0, partial: 0, non: 0, pending: 0, soon: 0, overdue: 0, found: false });
const tallyRows = (rows: any[]): Tally => {
  const t = emptyTally();
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  rows.forEach(r => {
    if (!isObj(r)) return;
    const name = ['item', 'requirement', 'name', 'title', 'law', 'description', 'compliance_item', 'permit'].map(k => r[k]).find(v => typeof v === 'string' && v.trim());
    if (!name) return;
    t.found = true; t.total += 1;
    const statusRaw = r.status ?? r.complianceStatus ?? r.compliance ?? r.state ?? '';
    let cls = statusClass(statusRaw);
    const dateKey = Object.keys(r).find(k => /expiry|expire|valid.?(till|until|to)|renewal|due/i.test(k) && parseDate(r[k]) !== null);
    if (dateKey) {
      const days = Math.round(((parseDate(r[dateKey]) as number) - today) / 86400000);
      if (days < 0) { t.overdue += 1; cls = 'non'; } else if (days <= 60) { t.soon += 1; if (cls === 'ok' || cls === 'pending') cls = 'partial'; }
    }
    t[cls] += 1;
  });
  return t;
};
interface AuditInputs {
  higgFem: string; fslm: string; slcp: string; rscFire: string; rscElec: string; rscStruct: string; bsci: string; sedex: string; ncOpen: string; ncClosed: string;
}
const EMPTY_AUDIT: AuditInputs = { higgFem: '', fslm: '', slcp: '', rscFire: '', rscElec: '', rscStruct: '', bsci: '', sedex: '', ncOpen: '', ncClosed: '' };
const AUDIT_STATUS = ['', 'Not Started', 'In Progress', 'Verified', 'Expired', 'Not Applicable'];
interface ComplianceUnit { legal: Tally; social: Tally; fire: Tally; fireCap: { fire: number | null; elec: number | null; struct: number | null }; audit: AuditInputs }

const loadEsgRows = async (restGet: RestGet | undefined, unit: string, year: number, subs: string[], lsHints: string[]): Promise<any[]> => {
  if (restGet) {
    for (const s of subs) {
      try { const d = await restGet(`esg_data/${unit}_${year}_${s}`); if (d && Array.isArray(d.rows) && d.rows.length) return d.rows; if (d && d.data) { const r = extractRows(d.data); if (r.length) return r; } } catch { /* next */ }
      try { const d = await restGet(`inventory_data/${unit}_${year}_${s}`); if (d?.data) { const r = extractRows(d.data); if (r.length) return r; } } catch { /* next */ }
    }
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const lower = key.toLowerCase();
      if (!key.includes(`${unit}_${year}`) || !lsHints.some(h => lower.includes(h))) continue;
      const v = readLS(key);
      const rows = Array.isArray(v) ? v : isObj(v) && Array.isArray(v.rows) ? v.rows : extractRows(v);
      if (rows.length) return rows;
    }
  } catch { /* ignore */ }
  return [];
};
const closure = (rows: any[], rx: RegExp): number | null => {
  const sub = rows.filter(r => isObj(r) && rx.test(String(r.item || r.name || r.requirement || '')));
  if (!sub.length) return null;
  return pctOf(sub.filter(r => statusClass(r.status) === 'ok').length, sub.length);
};
const loadCompliance = async (units: string[], year: number, restGet: RestGet | undefined): Promise<Record<string, ComplianceUnit>> => {
  const out: Record<string, ComplianceUnit> = {};
  await pool(units, 4, async u => {
    const [legalRows, socialRows, fireRows, auditDoc] = await Promise.all([
      loadEsgRows(restGet, u, year, ['legal_main', 'legal', 'legal_requirements', 'legal_requirement_monitoring'], ['legal']),
      loadEsgRows(restGet, u, year, ['esg_social_compliance'], ['esg_social_compliance', 'social_compliance']),
      loadEsgRows(restGet, u, year, ['esg_fire_safety'], ['esg_fire_safety', 'fire_safety']),
      restGet ? restGet(`esg_data/${u}_${year}_sus_summary_audit`).catch(() => null) : Promise.resolve(null),
    ]);
    const local = readLS(`sus_audit_${u}_${year}`);
    const ad = (auditDoc?.data && isObj(auditDoc.data) ? auditDoc.data : isObj(local) ? local : {}) as Partial<AuditInputs>;
    out[u] = {
      legal: tallyRows(legalRows), social: tallyRows(socialRows), fire: tallyRows(fireRows),
      fireCap: { fire: closure(fireRows, /fire|evacuat|alarm|extinguish/i), elec: closure(fireRows, /electric|wiring|panel/i), struct: closure(fireRows, /structur|building|load/i) },
      audit: { ...EMPTY_AUDIT, ...ad },
    };
  });
  return out;
};
const mergeTally = (list: Tally[]): Tally => list.reduce((a, t) => ({
  total: a.total + t.total, ok: a.ok + t.ok, partial: a.partial + t.partial, non: a.non + t.non, pending: a.pending + t.pending,
  soon: a.soon + t.soon, overdue: a.overdue + t.overdue, found: a.found || t.found,
}), emptyTally());

// ============================================================
// CHARTS (dependency-free SVG)
// ============================================================
interface Series { name: string; color: string; values: (number | null)[]; dash?: boolean }
const niceMax = (v: number): number => {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};

const ComboChart: React.FC<{
  labels: string[]; bars: Series[]; lines: Series[]; unit: string; highlight?: number; height?: number;
}> = ({ labels, bars, lines, unit, highlight = -1, height = 280 }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = height, L = 56, R = 16, T = 16, B = 34;
  const all = [...bars, ...lines].flatMap(s => s.values.filter((v): v is number => v !== null && Number.isFinite(v)));
  const max = niceMax(Math.max(0, ...all));
  const iw = W - L - R, ih = H - T - B;
  const gw = iw / Math.max(1, labels.length);
  const bw = Math.min(26, (gw * 0.7) / Math.max(1, bars.length));
  const y = (v: number) => T + ih - (v / max) * ih;
  const xc = (i: number) => L + gw * i + gw / 2;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(t => max * t);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Combo chart">
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#334155" strokeWidth="0.6" strokeDasharray={i ? '3 4' : ''} />
            <text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{fmtA(t)}</text>
          </g>
        ))}
        {labels.map((lb, i) => (
          <g key={lb + i}>
            {(hover === i || highlight === i) && <rect x={L + gw * i} y={T} width={gw} height={ih} fill="#ffffff" opacity={hover === i ? 0.07 : 0.04} />}
            {bars.map((s, j) => {
              const v = s.values[i];
              if (v === null || v === undefined || v <= 0) return null;
              const x0 = xc(i) - (bw * bars.length) / 2 + j * bw;
              return <rect key={s.name} x={x0} y={y(v)} width={bw - 2} height={T + ih - y(v)} rx={2} fill={s.color} opacity={highlight >= 0 && highlight !== i ? 0.55 : 0.95} />;
            })}
            <text x={xc(i)} y={H - 14} textAnchor="middle" fontSize="10" fill={highlight === i ? '#f8fafc' : '#94a3b8'} fontWeight={highlight === i ? 700 : 400}>{lb}</text>
            <rect x={L + gw * i} y={T} width={gw} height={ih + B} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
          </g>
        ))}
        {lines.map(s => {
          const pts = s.values.map((v, i) => (v === null || v === undefined ? null : [xc(i), y(v)] as [number, number]));
          const d = pts.map((p, i) => (p ? `${pts.slice(0, i).some(Boolean) && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : '')).join(' ');
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2.2} strokeDasharray={s.dash ? '6 4' : ''} strokeLinejoin="round" />
              {!s.dash && pts.map((p, i) => (p ? <circle key={i} cx={p[0]} cy={p[1]} r={hover === i ? 4.5 : 2.8} fill={s.color} /> : null))}
            </g>
          );
        })}
        <text x={L} y={10} fontSize="9" fill="#94a3b8">{unit}</text>
      </svg>
      {hover !== null && (
        <div className="absolute top-2 right-2 bg-slate-950/95 border border-slate-600 rounded-lg px-3 py-2 text-[11px] text-slate-100 shadow-lg pointer-events-none">
          <div className="font-bold mb-1">{labels[hover]}</div>
          {[...bars, ...lines].map(s => (
            <div key={s.name} className="flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: s.color }} />{s.name}: <b>{fmtA(s.values[hover])}</b></div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-300">
        {[...bars, ...lines].map(s => (
          <span key={s.name} className="flex items-center gap-1.5">
            <span className="inline-block" style={{ width: 14, height: s.dash || lines.includes(s) ? 3 : 10, background: s.color, borderRadius: 2 }} />{s.name}
          </span>
        ))}
      </div>
    </div>
  );
};

const arcPath = (cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) => {
  const p = (r: number, a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  return `M${x0},${y0} A${r1},${r1} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${large} 0 ${x3},${y3} Z`;
};
const DonutChart: React.FC<{ slices: { label: string; value: number; color: string }[]; centerLabel?: string; unit?: string; dark?: boolean }> = ({ slices, centerLabel, unit, dark = true }) => {
  const [active, setActive] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const txt = dark ? 'text-slate-200' : 'text-gray-700';
  let acc = -Math.PI / 2;
  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <svg viewBox="0 0 160 160" className="w-40 h-40 shrink-0">
        {total <= 0 ? <circle cx="80" cy="80" r="56" fill="none" stroke={dark ? '#334155' : '#e5e7eb'} strokeWidth="22" /> :
          slices.map((s, i) => {
            if (s.value <= 0) return null;
            const a0 = acc, a1 = acc + (s.value / total) * Math.PI * 2 - 0.0001;
            acc += (s.value / total) * Math.PI * 2;
            const full = s.value / total > 0.9999;
            return full
              ? <circle key={i} cx="80" cy="80" r="56" fill="none" stroke={s.color} strokeWidth="22" />
              : <path key={i} d={arcPath(80, 80, active === i ? 42 : 45, active === i ? 76 : 72, a0, a1)} fill={s.color} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}><title>{`${s.label}: ${fmtA(s.value)} (${fmt(pctOf(s.value, total), 1)}%)`}</title></path>;
          })}
        <text x="80" y="76" textAnchor="middle" fontSize="13" fontWeight="700" fill={dark ? '#f8fafc' : '#111827'}>
          {active !== null ? `${fmt(pctOf(slices[active].value, total), 1)}%` : centerLabel ?? fmtA(total)}
        </text>
        <text x="80" y="92" textAnchor="middle" fontSize="8" fill="#94a3b8">{active !== null ? slices[active].label : unit ?? ''}</text>
      </svg>
      <ul className={`text-[11px] space-y-1 min-w-[140px] ${txt}`}>
        {slices.map((s, i) => (
          <li key={s.label} className={`flex items-center gap-2 ${active === i ? 'font-bold' : ''}`} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}>
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} />
            <span className="flex-1">{s.label}</span><span>{fmt(pctOf(Math.max(0, s.value), total), 1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const RadarChart: React.FC<{ axes: { label: string; value: number | null }[] }> = ({ axes }) => {
  const cx = 150, cy = 140, R = 100, n = axes.length;
  const pt = (i: number, r: number) => [cx + r * Math.sin((2 * Math.PI * i) / n), cy - r * Math.cos((2 * Math.PI * i) / n)];
  const poly = axes.map((a, i) => pt(i, (R * (a.value ?? 0)) / 100).join(',')).join(' ');
  return (
    <svg viewBox="0 0 300 280" className="w-full max-w-sm mx-auto">
      {[0.25, 0.5, 0.75, 1].map(f => <polygon key={f} points={axes.map((_, i) => pt(i, R * f).join(',')).join(' ')} fill="none" stroke="#334155" strokeWidth="0.8" />)}
      {axes.map((a, i) => { const [x, y] = pt(i, R); const [lx, ly] = pt(i, R + 18); return (
        <g key={a.label}>
          <line x1={cx} y1={cy} x2={x} y2={y} stroke="#334155" strokeWidth="0.8" />
          <text x={lx} y={ly} textAnchor="middle" fontSize="10" fill="#cbd5e1" fontWeight="600">{a.label}</text>
          <text x={lx} y={ly + 11} textAnchor="middle" fontSize="9" fill={P.cyan}>{a.value === null ? 'n/a' : Math.round(a.value)}</text>
        </g>); })}
      <polygon points={poly} fill={P.emerald} fillOpacity="0.28" stroke={P.emerald} strokeWidth="2" />
      {axes.map((a, i) => { const [x, y] = pt(i, (R * (a.value ?? 0)) / 100); return <circle key={i} cx={x} cy={y} r="3.5" fill={P.amber}><title>{`${a.label}: ${a.value === null ? 'n/a' : Math.round(a.value)}`}</title></circle>; })}
    </svg>
  );
};

const StackedBars: React.FC<{ rows: { label: string; segments: { name: string; value: number; color: string }[] }[]; unit: string }> = ({ rows, unit }) => {
  const max = Math.max(1e-9, ...rows.map(r => r.segments.reduce((s, x) => s + Math.max(0, x.value), 0)));
  const names = rows[0]?.segments.map(s => ({ n: s.name, c: s.color })) ?? [];
  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-3 text-[11px] text-slate-300">{names.map(s => <span key={s.n} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.c }} />{s.n}</span>)}<span className="text-slate-500">({unit})</span></div>
      <div className="space-y-2">
        {rows.map(r => {
          const tot = r.segments.reduce((s, x) => s + Math.max(0, x.value), 0);
          return (
            <div key={r.label} className="flex items-center gap-3">
              <span className="w-24 shrink-0 text-[11px] font-semibold text-slate-300 truncate">{r.label}</span>
              <div className="flex-1 h-4 bg-slate-800 rounded-full overflow-hidden flex">
                {r.segments.map(s => s.value > 0 && <div key={s.name} style={{ width: `${(s.value / max) * 100}%`, background: s.color }} title={`${s.name}: ${fmtA(s.value)}`} />)}
              </div>
              <span className="w-20 text-right text-[11px] text-slate-200 tabular-nums">{fmtA(tot)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================
// UI ATOMS
// ============================================================
const selectCls = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500';
const inputCls = 'w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-gray-50';
const th = 'px-3 py-2 text-left text-[11px] font-bold text-gray-600 bg-gray-50 border-b border-gray-200 whitespace-nowrap';
const td = 'px-3 py-2 text-xs text-gray-800 border-b border-gray-100 whitespace-nowrap';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block min-w-[120px]"><span className="block text-[11px] font-bold text-gray-500 mb-1">{label}</span>{children}</label>
);
const Section: React.FC<{ icon: React.ReactNode; title: string; sub?: string; badge?: React.ReactNode; dark?: boolean; children: React.ReactNode }> = ({ icon, title, sub, badge, dark, children }) => (
  <section className={`rounded-xl border shadow-sm overflow-hidden ${dark ? 'bg-slate-900 border-slate-700' : 'bg-white border-gray-200'}`}>
    <header className={`flex items-center justify-between gap-3 px-5 py-3 border-b ${dark ? 'border-slate-700' : 'border-gray-100 bg-gradient-to-r from-emerald-50/70 to-cyan-50/50'}`}>
      <div>
        <h3 className={`flex items-center gap-2 text-sm font-bold ${dark ? 'text-slate-100' : 'text-gray-800'}`}><span className={dark ? 'text-emerald-400' : 'text-emerald-600'}>{icon}</span>{title}</h3>
        {sub && <p className={`text-[11px] mt-0.5 ${dark ? 'text-slate-400' : 'text-gray-500'}`}>{sub}</p>}
      </div>
      {badge}
    </header>
    <div className="p-5">{children}</div>
  </section>
);
const Tile: React.FC<{
  label: string; value: string; unit?: string; sub?: string; icon?: React.ElementType;
  color?: string; dev?: number | null; progress?: number | null; sparkline?: number[];
}> = ({ label, value, unit, sub, icon: Icon, color = P.emerald, dev, progress, sparkline }) => {
  const points = sparkline && sparkline.length > 1
    ? sparkline.map((v, i) => `${(i / (sparkline.length - 1)) * 56},${18 - (Math.max(0, v) / Math.max(1, ...sparkline)) * 16}`).join(' ')
    : '';
  const progressValue = progress === null || progress === undefined ? null : clamp(progress, 0, 100);
  return (
    <div className="rounded-xl p-px shadow-sm transition-shadow hover:shadow-md" style={{
      background: `linear-gradient(135deg, ${color}a8, ${color}20 58%, #e2e8f0)`,
      boxShadow: `0 8px 24px ${color}12`,
    }}>
      <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[11px] border border-white/80 bg-white p-4">
        <div className="pointer-events-none absolute -right-7 -top-8 h-24 w-24 rounded-full opacity-10 blur-2xl" style={{ backgroundColor: color }} />
        <div className="relative mb-2 flex items-start justify-between gap-2">
          <p className="text-[11px] font-semibold leading-tight text-gray-500">{label}</p>
          {Icon && <span className="rounded-lg p-2" style={{ color, backgroundColor: `${color}14`, boxShadow: `0 0 16px ${color}25` }}><Icon size={16} /></span>}
        </div>
        <div className="relative flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span className="text-2xl font-black text-gray-800 tabular-nums">{value}</span>
            {unit && <span className="text-[11px] font-semibold text-gray-400">{unit}</span>}
          </div>
          {progressValue !== null && (
            <div className="relative h-10 w-10 shrink-0" role="img" aria-label={`${Math.round(progressValue)}% progress`}>
              <svg viewBox="0 0 40 40" className="-rotate-90">
                <circle cx="20" cy="20" r="16" fill="none" stroke="#e5e7eb" strokeWidth="4" />
                <circle cx="20" cy="20" r="16" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round"
                  strokeDasharray={`${(progressValue / 100) * 100.53} 100.53`} />
              </svg>
              <span className="absolute inset-0 grid place-items-center text-[9px] font-bold text-gray-600">{Math.round(progressValue)}%</span>
            </div>
          )}
        </div>
        <div className="relative mt-1.5 flex min-h-5 items-center justify-between gap-2">
          {sub ? <span className="text-[10px] text-gray-500">{sub}</span> : <span />}
          {dev !== undefined && <DevBadge dev={dev} />}
          {points && <svg viewBox="0 0 56 20" className="h-5 w-14 shrink-0 overflow-visible" aria-hidden="true">
            <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".8" />
          </svg>}
        </div>
      </div>
    </div>
  );
};
const DevBadge: React.FC<{ dev: number | null | undefined }> = ({ dev }) => {
  if (dev === null || dev === undefined || !Number.isFinite(dev)) return <span className="text-[10px] text-gray-400">no baseline</span>;
  const good = dev <= 0;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: good ? '#d1fae5' : '#ffe4e6', color: good ? GOOD : BAD }}>
      {good ? <TrendingDown size={11} /> : <TrendingUp size={11} />}{fmtPct(dev)}
    </span>
  );
};
const Bar: React.FC<{ label: string; value: number; max?: number; color: string; right?: string; dark?: boolean }> = ({ label, value, max = 100, color, right, dark }) => (
  <div>
    <div className={`flex justify-between text-[11px] font-semibold mb-1 ${dark ? 'text-slate-300' : 'text-gray-600'}`}><span>{label}</span><span>{right ?? `${fmt(value, 1)}%`}</span></div>
    <div className={`w-full rounded-full h-2 ${dark ? 'bg-slate-700' : 'bg-gray-100'}`}><div className="h-2 rounded-full transition-all" style={{ width: `${clamp(pctOf(value, max), 0, 100)}%`, background: color }} /></div>
  </div>
);
const Chip: React.FC<{ tone: 'ok' | 'warn' | 'bad' | 'info' | 'mute'; children: React.ReactNode }> = ({ tone, children }) => {
  const m = { ok: 'bg-emerald-50 text-emerald-700 border-emerald-200', warn: 'bg-amber-50 text-amber-700 border-amber-200', bad: 'bg-rose-50 text-rose-700 border-rose-200', info: 'bg-sky-50 text-sky-700 border-sky-200', mute: 'bg-gray-100 text-gray-600 border-gray-200' }[tone];
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${m}`}>{children}</span>;
};
const Pending: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2 text-xs"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{text}</div>
);

const KV: React.FC<{ rows: { l: string; v: string; u?: string; bold?: boolean }[] }> = ({ rows }) => (
  <table className="w-full">
    <tbody>
      {rows.map((r, i) => (
        <tr key={i} className={r.bold ? 'bg-gray-50' : ''}>
          <td className={`${td} ${r.bold ? 'font-bold' : ''}`}>{r.l}</td>
          <td className={`${td} text-right tabular-nums ${r.bold ? 'font-bold' : 'font-semibold'}`}>{r.v}</td>
          <td className={`${td} text-gray-400`}>{r.u || ''}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
const DataTable: React.FC<{ head: string[]; rows: React.ReactNode[][]; foot?: React.ReactNode[] }> = ({ head, rows, foot }) => (
  <div className="overflow-x-auto">
    <table className="w-full border-collapse">
      <thead><tr>{head.map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={td}>{c}</td>)}</tr>)}
        {foot && <tr className="bg-gray-50 font-bold">{foot.map((c, j) => <td key={j} className={td}>{c}</td>)}</tr>}
      </tbody>
    </table>
  </div>
);
const PT: React.FC<{ head: string[]; rows: (string | number)[][] }> = ({ head, rows }) => (
  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14, fontSize: 11 }}>
    <thead><tr>{head.map(h => <th key={h} style={{ border: '1px solid #94a3b8', background: '#ecfdf5', padding: '4px 6px', textAlign: 'left' }}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{c}</td>)}</tr>)}</tbody>
  </table>
);

// ============================================================
// PREVIEW (manual) HR / MCD inputs -> monthly comps (used only until the real module has saved data)
// ============================================================
const previewMonthly = (fields: { k: string; c: string; snapshot?: boolean }[], prev: Record<string, string>, hr: boolean): Comp[] | null => {
  if (!fields.some(f => num(prev[f.k]) > 0)) return null;
  return Array.from({ length: 13 }, (_, i) => {
    const c: Comp = {};
    if (i >= 12) return c;
    fields.forEach(f => { const v = num(prev[f.k]); if (v > 0) c[f.c] = f.snapshot ? v : v / 12; });
    if (hr) {
      const total = C(c, 'hrMale') + C(c, 'hrFemale') || C(c, 'hrStaff') + C(c, 'hrWorker');
      c.hrTotal = total; c.hrN = total > 0 ? 1 : 0;
    }
    return c;
  });
};

const costOf = (m: Metrics, c: Comp, p: Params, months: number) => {
  const rec = (recorded: number, calc: number) => (recorded > 0 ? recorded : calc);
  const elec = rec(C(c, 'peBdt'), m.gridKwh * p.tGrid);
  const ng = rec(C(c, 'ngBdt'), m.ngM3 * p.tNg);
  const diesel = rec(C(c, 'dieselBdt'), (m.dieselGenL + m.dieselBoilerL) * p.tDiesel);
  const vehFuel = m.vDieselL * p.tDiesel + m.vOctL * p.tOct + m.vCngM3 * p.tCng;
  const veh = vehFuel + p.tVehMaint * months;
  const water = m.waterTotal * p.tWaterM3 + m.wwGen * p.tEtpM3;
  const wasteDisp = m.haz * p.tHazKg + Math.max(0, m.wasteGen - m.wasteRec - m.haz) * p.tNonHazKg;
  const scrap = m.wasteRec * p.tScrapKg;
  const gross = elec + ng + diesel + veh + water + wasteDisp;
  const net = gross - scrap;
  return {
    elec, solarSave: m.solarKwh * p.tGrid, ng, diesel, veh, vehFuel, vehMaint: p.tVehMaint * months, water, wasteDisp, scrap, gross, net,
    perPcs: m.pcs > 0 ? net / m.pcs : null, perKg: m.kg > 0 ? net / m.kg : null,
    recElec: C(c, 'peBdt') > 0, recNg: C(c, 'ngBdt') > 0, recDiesel: C(c, 'dieselBdt') > 0,
  };
};

const baselineScore = (dev: number | null): number | null => (dev === null ? null : clamp(50 - 5 * dev, 0, 100));
const avgOf = (xs: (number | null)[]): number | null => { const v = xs.filter((x): x is number => x !== null && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

// ============================================================
// MAIN COMPONENT
// ============================================================
const SustainabilitySummary: React.FC<SustainabilitySummaryProps> = ({ selectedUnit, unitFullName, selectedYear, userRole, restGet, restSet }) => {
  const canEdit = userRole !== 'viewer';
  const [scope, setScope] = useState<string>(FACTORIES.includes(selectedUnit) ? selectedUnit : GROUP_KEY);
  useEffect(() => { setScope(FACTORIES.includes(selectedUnit) ? selectedUnit : GROUP_KEY); }, [selectedUnit]);
  const [year, setYear] = useState<number>(parseInt(selectedYear, 10) || new Date().getFullYear());
  useEffect(() => { const y = parseInt(selectedYear, 10); if (y) setYear(y); }, [selectedYear]);
  const [baseYear, setBaseYear] = useState<number>(Math.min(2024, (parseInt(selectedYear, 10) || 2025) - 1));
  const [freq, setFreq] = useState<Freq>('yearly');
  const [month, setMonth] = useState<number>(Math.max(0, new Date().getMonth() - 1));
  const [week, setWeek] = useState(0);
  const [half, setHalf] = useState(0);
  const [dash, setDash] = useState<DashId>('sustainability');
  const [basis, setBasis] = useState<Basis>('Pcs');
  const [productionSource, setProductionSource] = useState<'shipment' | 'floor'>('shipment');
  const [trendKpi, setTrendKpi] = useState('energy');
  const [cmpMetric, setCmpMetric] = useState<'energy' | 'ghg' | 'waste' | 'cost'>('energy');
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [data, setData] = useState<Record<number, Record<string, UnitData>>>({});
  const [processDocs, setProcessDocs] = useState<Record<string, any>>({});
  const [mcdDocs, setMcdDocs] = useState<Record<string, any>>({});
  const [targets, setTargets] = useState<Record<string, Record<string, TargetCfg>>>({});
  const [compl, setCompl] = useState<Record<string, ComplianceUnit>>({});
  const [auditCapByUnit, setAuditCapByUnit] = useState<Record<string, AuditCapSummary | null>>({});
  const [factors, setFactors] = useState<Factors>(DEFAULT_FACTORS);
  const [ncv, setNcv] = useState<Factors>(DEFAULT_NCV);
  const [params, setParamsState] = useState<Params>(() => ({ ...DEFAULT_PARAMS, ...(readLS('sus_summary_params_v1') || {}) }));
  const setParam = (k: keyof Params, v: string) => setParamsState(p => { const n = { ...p, [k]: num(v) }; writeLS('sus_summary_params_v1', n); return n; });
  const [hrPrev, setHrPrev] = useState<Record<string, string>>({});
  const [mcdPrev, setMcdPrev] = useState<Record<string, string>>({});
  const [auditDraft, setAuditDraft] = useState<AuditInputs>(EMPTY_AUDIT);
  const [auditMsg, setAuditMsg] = useState('');
  const [selectedPrintProfileId, setSelectedPrintProfileId] = useState('');
  const printProfiles = scope === GROUP_KEY ? [] : getUnitSignatoryProfiles(scope);

  const isGroup = scope === GROUP_KEY;
  useEffect(() => { setSelectedPrintProfileId(''); }, [scope]);
  const scopeUnits = useMemo(() => (isGroup ? FACTORIES : [scope]), [isGroup, scope]);
  const unitsKey = scopeUnits.join('|');
  const scopeName = isGroup ? GROUP_LABEL : `${UNIT_NAMES[scope] || scope} (${scope})`;
  const period: Period = { freq, year, month, week: Math.min(week, weekFractions(year, month).length - 1), half };
  const needCompliance = dash === 'compliance' || dash === 'master';

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const entries = await Promise.all(scopeUnits.map(async unit => [
        unit, await loadAuditCapSummary(restGet, unit, String(year)),
      ] as const));
      if (!cancelled) setAuditCapByUnit(Object.fromEntries(entries));
    };
    void refresh();
    window.addEventListener('portal-audit-cap-changed', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('portal-audit-cap-changed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [restGet, unitsKey, year]);

  // ---------- settings: emission factors + NCV ----------
  useEffect(() => {
    let off = false;
    (async () => {
      if (!restGet) return;
      try {
        const ef = await restGet('settings/emission_factors');
        if (ef && !off) {
          const src = isObj(ef[String(year)]) ? ef[String(year)] : ef;
          setFactors({
            grid_electricity: num(src.grid_electricity) || DEFAULT_FACTORS.grid_electricity, natural_gas: num(src.natural_gas) || DEFAULT_FACTORS.natural_gas,
            diesel: num(src.diesel) || DEFAULT_FACTORS.diesel, petrol_octane: num(src.petrol_octane) || DEFAULT_FACTORS.petrol_octane, cng: num(src.cng) || DEFAULT_FACTORS.cng,
          });
        }
      } catch { /* defaults */ }
      const pick = (src: any): Factors | null => {
        if (!isObj(src)) return null;
        const o = isObj(src[String(year)]) ? src[String(year)] : src;
        const out = { ...DEFAULT_NCV }; let found = false;
        (Object.keys(DEFAULT_NCV) as (keyof Factors)[]).forEach(k => { if (num(o[k]) > 0) { out[k] = num(o[k]); found = true; } });
        return found ? out : null;
      };
      const local = pick(readLS(`ncv_factors_${year}`)) || pick(readLS('ncv_factors'));
      if (local) { if (!off) setNcv(local); return; }
      try { const r = pick(await restGet('settings/ncv_factors')); if (!off) setNcv(r || DEFAULT_NCV); } catch { if (!off) setNcv(DEFAULT_NCV); }
    })();
    return () => { off = true; };
  }, [restGet, year]);

  // ---------- live inventory (Firestore + localStorage), current & base year ----------
  useEffect(() => {
    let off = false;
    setLoading(true);
    (async () => {
      const years = [...new Set([year, baseYear])];
      const out: Record<number, Record<string, UnitData>> = {};
      await Promise.all(years.map(async y => {
        out[y] = {};
        await pool(scopeUnits, 4, async u => { out[y][u] = await loadUnitYear(restGet, u, y); });
      }));
      if (!off) { setData(out); setSyncedAt(new Date()); setLoading(false); }
    })();
    return () => { off = true; };
  }, [unitsKey, year, baseYear, restGet, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let off = false;
    (async () => {
      const processByUnit: Record<string, any> = {};
      const mcdByUnit: Record<string, any> = {};
      await pool(scopeUnits, 4, async unit => {
        const [processData, mcdData] = await Promise.all([
          fetchInventoryPayload(restGet, unit, year, 'process_electricity', `process_electricity_${unit}_${year}`),
          fetchInventoryPayload(restGet, unit, year, 'mcd', `mcd_inventory_${unit}_${year}_mcd`),
        ]);
        if (processData) processByUnit[unit] = processData;
        if (mcdData) mcdByUnit[unit] = mcdData;
      });
      if (!off) { setProcessDocs(processByUnit); setMcdDocs(mcdByUnit); }
    })();
    return () => { off = true; };
  }, [unitsKey, scopeUnits, year, restGet, tick]);

  // ---------- baseline / target / CAP store ----------
  useEffect(() => {
    let off = false;
    loadTargets(scopeUnits, baseYear, restGet).then(t => { if (!off) setTargets(t); }).catch(() => undefined);
    return () => { off = true; };
  }, [unitsKey, baseYear, restGet, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- compliance (lazy) ----------
  useEffect(() => {
    if (!needCompliance) return;
    let off = false;
    loadCompliance(scopeUnits, year, restGet).then(c => { if (!off) setCompl(c); }).catch(() => undefined);
    return () => { off = true; };
  }, [unitsKey, year, restGet, tick, needCompliance]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!isGroup && compl[scope]) setAuditDraft(compl[scope].audit); if (isGroup) setAuditDraft(EMPTY_AUDIT); }, [compl, scope, isGroup]);

  // ---------- manual HR / MCD preview inputs (localStorage only; never written to the module schemas) ----------
  useEffect(() => {
    setHrPrev(readLS(`sus_preview_${scope}_${year}_hr`) || {});
    setMcdPrev(readLS(`sus_preview_${scope}_${year}_mcd`) || {});
  }, [scope, year]);
  const setPrev = (kind: 'hr' | 'mcd', k: string, v: string) => {
    const setter = kind === 'hr' ? setHrPrev : setMcdPrev;
    setter(p => { const n = { ...p, [k]: v }; writeLS(`sus_preview_${scope}_${year}_${kind}`, n); return n; });
  };

  // ---------- auto refresh when inventory modules save ----------
  useEffect(() => {
    let t: number | undefined;
    const onChanged = () => { window.clearTimeout(t); t = window.setTimeout(() => { unitCache.clear(); setTick(x => x + 1); }, 3500); };
    window.addEventListener('inventory-data-changed', onChanged);
    window.addEventListener('storage', onChanged);
    return () => { window.removeEventListener('inventory-data-changed', onChanged); window.removeEventListener('storage', onChanged); window.clearTimeout(t); };
  }, []);
  const refresh = () => { unitCache.clear(); setTick(x => x + 1); };

  // ============================================================
  // MODEL
  // ============================================================
  const ctx: Ctx = useMemo(() => ({ f: factors, ncv, params }), [factors, ncv, params]);
  const model = useMemo(() => {
    const curData = data[year] || {}, baseData = data[baseYear] || {};
    const monthlyOf = (d: Record<string, UnitData>, units: string[]): Comp[] => Array.from({ length: 13 }, (_, m) => sumComps(units.map(u => d[u]?.monthly[m] || {})));
    const live = (d: Record<string, UnitData>, k: string) => scopeUnits.filter(u => d[u]?.has[k]).length;
    let curMonthly = monthlyOf(curData, scopeUnits);
    const unitsHr = live(curData, 'hr'), unitsMcd = live(curData, 'mcd'), unitsProd = Math.max(1, live(curData, 'prod'));
    const hrPm = unitsHr === 0 ? previewMonthly(HR_FIELDS, hrPrev, true) : null;
    const mcdPm = unitsMcd === 0 ? previewMonthly(MCD_FIELDS, mcdPrev, false) : null;
    [hrPm, mcdPm].forEach(pm => { if (pm) curMonthly = curMonthly.map((c, i) => { const t = { ...c }; addComp(t, pm[i]); return t; }); });
    const baseMonthly = monthlyOf(baseData, scopeUnits);
    const curComp = periodComp(curMonthly, period);
    const baseComp = periodComp(baseMonthly, { ...period, freq: 'yearly', year: baseYear });
    const cur = deriveMetrics(curComp, ctx), base = deriveMetrics(baseComp, ctx);
    const hasBase = base.pcs > 0 || base.energyMJ > 0;
    const hasData = scopeUnits.some(u => curData[u]?.any);
    const reporting = scopeUnits.filter(u => curData[u]?.any).length;

    const tAgg = (kpi: string): TargetCfg | null => {
      const list = scopeUnits.map(u => targets[u]?.[kpi]).filter((x): x is TargetCfg => !!x);
      if (!list.length) return null;
      const avg = (f: (t: TargetCfg) => number) => list.reduce((s, t) => s + f(t), 0) / list.length;
      return { found: true, name: list[0].name, ltPct: avg(t => t.ltPct), duration: Math.max(1, Math.round(avg(t => t.duration))), startYear: list[0].startYear, stStart: list[0].stStart, stEnd: list[0].stEnd, review: list[0].review, plan: list.flatMap(t => t.plan) };
    };
    const kpiRows = KPI_DEFS.map(k => {
      const actual = intensityOf(cur, k, basis, productionSource), b = hasBase ? intensityOf(base, k, basis, productionSource) : null, t = tAgg(k.id);
      const elapsed = clamp(year - baseYear, 0, t ? t.duration : 99);
      const yearlyPct = t ? t.ltPct / t.duration : 0;
      const redToDate = t ? yearlyPct * elapsed : null;
      const targetNow = b !== null && t && redToDate !== null ? b * (1 - redToDate / 100) : null;
      const targetLT = b !== null && t ? b * (1 - t.ltPct / 100) : null;
      const dev = b !== null && b > 0 && actual !== null ? ((actual - b) / b) * 100 : null;
      const ach = redToDate && redToDate > 0 && dev !== null ? (-dev / redToDate) * 100 : null;
      const onTrack = actual !== null && targetNow !== null ? actual <= targetNow : dev !== null ? dev <= 0 : null;
      return { k, actual, base: b, t, targetNow, targetLT, dev, ach, onTrack, redToDate, absActual: k.abs(cur), absBase: hasBase ? k.abs(base) : null };
    });
    const rowOf = (id: string) => kpiRows.find(r => r.k.id === id)!;

    // CAP / improvement plan progress
    const plans = KPI_DEFS.flatMap(k => { const t = tAgg(k.id); const r = rowOf(k.id); return (t?.plan || []).map(p => ({ kpi: k, p, base: r.base })); });
    const cnt = (s: string) => plans.filter(x => x.p.status === s).length;
    const done = plans.filter(x => x.p.status === 'Implemented' || x.p.status === 'Continuous Practice');
    const cap = {
      total: plans.length, implemented: cnt('Implemented'), partial: cnt('Partially Implemented'), progress: cnt('In progress'), continuous: cnt('Continuous Practice'), non: cnt('Non implemented'),
      implPct: plans.length ? (done.length / plans.length) * 100 : null,
      perKpi: KPI_DEFS.map(k => {
        const mine = plans.filter(x => x.kpi.id === k.id);
        const pot = mine.reduce((s, x) => s + num(x.p.targetPct), 0);
        const ach = mine.filter(x => x.p.status === 'Implemented' || x.p.status === 'Continuous Practice').reduce((s, x) => s + num(x.p.targetPct), 0);
        const b = rowOf(k.id).base;
        return { k, actions: mine.length, potPct: pot, achPct: ach, potAbs: b !== null ? (b * pot) / 100 : null, achAbs: b !== null ? (b * ach) / 100 : null };
      }),
    };

    // trend series for selected KPI
    const kd = KPI_DEFS.find(k => k.id === trendKpi) || KPI_DEFS[0];
    const buckets = trendBuckets(curMonthly, period);
    const kr = rowOf(kd.id);
    const trend = {
      labels: buckets.map(b => b.label),
      actual: buckets.map(b => intensityOf(deriveMetrics(b.comp, ctx), kd, basis, productionSource)),
      base: buckets.map(() => kr.base), target: buckets.map(() => kr.targetNow), lt: buckets.map(() => kr.targetLT), kd,
    };
    const prodBuckets = buckets.map(b => deriveMetrics(b.comp, ctx));

    // 12-month series (correlations)
    const m12 = MONTHS.map((_, i) => deriveMetrics(curMonthly[i] || {}, ctx));
    const cost12 = MONTHS.map((_, i) => costOf(m12[i], curMonthly[i] || {}, params, 1).net);
    const corr = [
      { a: 'Production (Pcs)', b: 'Energy (MJ)', r: pearson(m12.map(m => m.pcs), m12.map(m => m.energyMJ)) },
      { a: 'Energy (MJ)', b: 'GHG (tCO₂e)', r: pearson(m12.map(m => m.energyMJ), m12.map(m => m.ghg)) },
      { a: 'Production (Pcs)', b: 'Water (m³)', r: pearson(m12.map(m => m.pcs), m12.map(m => m.waterTotal)) },
      { a: 'Production (Pcs)', b: 'Waste (kg)', r: pearson(m12.map(m => m.pcs), m12.map(m => m.wasteGen)) },
      { a: 'Energy (MJ)', b: 'Utility cost (TK)', r: pearson(m12.map(m => m.energyMJ), cost12) },
    ];

    // per unit (group comparison)
    const perUnit = scopeUnits.map(u => {
      const c = periodComp(curData[u]?.monthly || Array.from({ length: 13 }, () => ({})), period);
      const m = deriveMetrics(c, ctx);
      return { unit: u, m, cost: costOf(m, c, params, periodMonthCount(period)), has: !!curData[u]?.any };
    });

    // chemical aggregate
    const chemAgg = scopeUnits.reduce((a, u) => { const c = curData[u]?.chem; if (!c) return a; return { total: a.total + c.total, scope: a.scope + c.zdhcScope, l1: a.l1 + c.l1, l2: a.l2 + c.l2, l3: a.l3 + c.l3, expiring: a.expiring + c.expiring }; }, { total: 0, scope: 0, l1: 0, l2: 0, l3: 0, expiring: 0 });

    // cost
    const months = periodMonthCount(period);
    const cost = costOf(cur, curComp, params, months);
    const baseCost = hasBase ? costOf(base, baseComp, params, 12) : null;
    const costDev = baseCost && baseCost.perPcs && cost.perPcs !== null ? ((cost.perPcs - baseCost.perPcs) / baseCost.perPcs) * 100 : null;

    // HR
    const hrStatus: 'live' | 'preview' | 'none' = unitsHr > 0 ? 'live' : hrPm ? 'preview' : 'none';
    const uh = Math.max(1, unitsHr || (hrPm ? 1 : 1));
    const n = C(curComp, 'hrN') / uh;
    const av = (k: string) => (n > 0 ? C(curComp, k) / n : 0);
    const male = av('hrMale'), female = av('hrFemale'), staff = av('hrStaff'), worker = av('hrWorker');
    const prodMan = C(curComp, 'manN') > 0 ? C(curComp, 'manSum') / (C(curComp, 'manN') / unitsProd) : 0;
    const total = male + female || staff + worker || av('hrTotal') || 0;
    const wd = C(curComp, 'hrWd') / uh;
    const hoursEst = !(C(curComp, 'hrHrs') > 0);
    const hours = C(curComp, 'hrHrs') > 0 ? C(curComp, 'hrHrs') : total * wd * 8;
    const trainTotal = C(curComp, 'hrTrEhs') + C(curComp, 'hrTrChem') + C(curComp, 'hrTrFire');
    const hr = {
      status: hrStatus, total, male, female, staff, worker, prodMan, femalePct: pctOf(female, male + female), staffPct: pctOf(staff, staff + worker),
      joiners: C(curComp, 'hrJoin'), leavers: C(curComp, 'hrLeave'), turnover: total > 0 ? pctOf(C(curComp, 'hrLeave'), total) : 0,
      absRate: total > 0 && wd > 0 ? pctOf(C(curComp, 'hrAbs'), total * wd) : 0,
      trEhs: C(curComp, 'hrTrEhs'), trChem: C(curComp, 'hrTrChem'), trFire: C(curComp, 'hrTrFire'), trPerWorker: total > 0 ? trainTotal / total : 0,
      lti: C(curComp, 'hrLti'), ltifr: hours > 0 ? (C(curComp, 'hrLti') * 1e6) / hours : 0, hoursEst, hours,
      fa: C(curComp, 'hrFa'), med: C(curComp, 'hrMed'), child: C(curComp, 'hrChild'),
      gp: C(curComp, 'hrGp'), gpMin: C(curComp, 'hrGpMin'), gpAvg: C(curComp, 'hrGp') > 0 ? C(curComp, 'hrGpMin') / C(curComp, 'hrGp') : 0,
    };
    // MCD
    const mcdStatus: 'live' | 'preview' | 'none' = unitsMcd > 0 ? 'live' : mcdPm ? 'preview' : 'none';
    const fabric = C(curComp, 'mcdKnit') + C(curComp, 'mcdWoven');
    const cert = C(curComp, 'mcdGots') + C(curComp, 'mcdOcs') + C(curComp, 'mcdGrs') + C(curComp, 'mcdBci');
    const mcd = {
      status: mcdStatus, knit: C(curComp, 'mcdKnit'), woven: C(curComp, 'mcdWoven'), thread: C(curComp, 'mcdThread'), trims: C(curComp, 'mcdTrims'),
      carton: C(curComp, 'mcdCarton'), poly: C(curComp, 'mcdPoly'), waste: C(curComp, 'mcdWaste'), fabric,
      wastePct: pctOf(C(curComp, 'mcdWaste'), fabric), certPct: Math.min(100, pctOf(cert, fabric)),
      gots: pctOf(C(curComp, 'mcdGots'), fabric), ocs: pctOf(C(curComp, 'mcdOcs'), fabric), grs: pctOf(C(curComp, 'mcdGrs'), fabric), bci: pctOf(C(curComp, 'mcdBci'), fabric),
    };

    // compliance
    const cu = scopeUnits.map(u => compl[u]).filter((x): x is ComplianceUnit => !!x);
    const legal = mergeTally(cu.map(c => c.legal)), social = mergeTally(cu.map(c => c.social)), fire = mergeTally(cu.map(c => c.fire));
    const numAvg = (f: (c: ComplianceUnit) => string | number | null) => avgOf(cu.map(c => { const v = f(c); return v === '' || v === null ? null : num(v); }).filter(v => v !== null && v !== undefined) as number[]);
    const compSummary = {
      legal, social, fire, legalPct: legal.total ? pctOf(legal.ok, legal.total) : null,
      higg: numAvg(c => c.audit.higgFem),
      rscFire: numAvg(c => c.audit.rscFire || c.fireCap.fire), rscElec: numAvg(c => c.audit.rscElec || c.fireCap.elec), rscStruct: numAvg(c => c.audit.rscStruct || c.fireCap.struct),
      ncOpen: cu.reduce((s, c) => s + num(c.audit.ncOpen), 0), ncClosed: cu.reduce((s, c) => s + num(c.audit.ncClosed), 0),
      verified: (f: (a: AuditInputs) => string) => cu.filter(c => f(c.audit) === 'Verified').length,
      statusOf: (f: (a: AuditInputs) => string) => { const v = cu.map(c => f(c.audit)).filter(Boolean); return v.length ? (isGroup ? `${v.filter(x => x === 'Verified').length}/${cu.length} verified` : v[0]) : '—'; },
      loaded: cu.length > 0,
    };

    // radar pillars (0-100)
    const zdhcConf = chemAgg.scope > 0 ? pctOf(chemAgg.l1 + chemAgg.l2 + chemAgg.l3, chemAgg.scope) : null;
    const pillars = [
      { label: 'Energy', value: avgOf([baselineScore(rowOf('energy').dev), hasData ? cur.renewPct : null]) },
      { label: 'Water', value: avgOf([baselineScore(rowOf('water').dev), cur.waterTotal > 0 ? cur.reusePct : null]) },
      { label: 'Waste', value: avgOf([baselineScore(rowOf('waste').dev), cur.wasteGen > 0 ? cur.recPct : null]) },
      { label: 'Chemical', value: avgOf([baselineScore(rowOf('chem').dev), zdhcConf]) },
      { label: 'Compliance', value: compSummary.legalPct },
    ];
    const envScore = avgOf(pillars.slice(0, 4).map(p => p.value));
    const hrScore = hrStatus === 'none' ? null : clamp(100 - hr.absRate * 4 - hr.turnover * 1.5 - hr.ltifr * 10, 0, 100);
    const costScore = baselineScore(costDev);

    return {
      cur, base, hasBase, hasData, reporting, curComp, curMonthly, kpiRows, rowOf, cap, trend, prodBuckets, corr, perUnit, chemAgg, cost, baseCost, costDev,
      hr, mcd, compSummary, pillars, zdhcConf, scores: { env: envScore, comp: compSummary.legalPct, hr: hrScore, cost: costScore }, m12, cost12,
    };
  }, [data, targets, compl, ctx, params, year, baseYear, freq, month, week, half, basis, productionSource, trendKpi, hrPrev, mcdPrev, unitsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { cur, base, hasBase, hasData, kpiRows, cap, cost, hr, mcd, compSummary } = model;
  const processAnalysis = useMemo(() => {
    const processMap = new Map<string, { name: string; kwh: number }>();
    let columns = 0, metered = 0;
    const scale = periodScale(period);
    scopeUnits.forEach(unit => {
      const doc = processDocs[unit];
      if (!Array.isArray(doc?.columns) || !isObj(doc?.values)) return;
      const values = doc.values;
      doc.columns.forEach((column: any) => {
        if (!column || typeof column.id !== 'string') return;
        columns += 1;
        if (String(column.meter || '').trim()) metered += 1;
        const name = String(column.name || column.id);
        const current = processMap.get(name) || { name, kwh: 0 };
        periodMonths(period).forEach(index => {
          const monthRow = values[MONTHS_FULL[index]] || values[MONTHS[index]] || values[String(index)] || values[String(index + 1)] || {};
          current.kwh += num(monthRow[column.id]) * scale;
        });
        processMap.set(name, current);
      });
    });
    const items = [...processMap.values()].sort((a, b) => b.kwh - a.kwh);
    return {
      items,
      totalKwh: items.reduce((total, item) => total + item.kwh, 0),
      meterCoverage: columns ? (metered / columns) * 100 : null,
      intensity: cur.pcs > 0 ? items.reduce((total, item) => total + item.kwh, 0) / cur.pcs : null,
    };
  }, [processDocs, scopeUnits, period, cur.pcs]);
  const mcdAnalysis = useMemo(() => {
    let accessoryPcs = 0, accessoryKg = 0, renewable = 0, certified = 0, conventional = 0;
    scopeUnits.forEach(unit => {
      const doc = mcdDocs[unit];
      const accessories = doc?.accessories?.months || {};
      periodMonths(period).forEach(index => {
        const items = accessories[MONTHS[index]] || accessories[MONTHS_FULL[index]] || [];
        if (Array.isArray(items)) items.forEach((item: any) => { accessoryPcs += num(item?.pcs); accessoryKg += num(item?.kg); });
      });
      const rows = Array.isArray(doc?.fabrics?.rows) ? doc.fabrics.rows : [];
      periodMonths(period).forEach(index => {
        const month = MONTHS[index];
        const row = rows.find((item: any) => String(item?.month || '').toLowerCase().startsWith(month.toLowerCase())) || rows[index] || {};
        renewable += num(row.renewable);
        conventional += num(row.conventional);
        certified += ['bci', 'gots', 'ocs', 'grs', 'rcs', 'regenagri', 'masterOfFlax', 'fairtrade', 'otherCertified']
          .reduce((sum, key) => sum + num(row[key]), 0);
      });
    });
    return { accessoryPcs, accessoryKg, renewable, certified, conventional };
  }, [mcdDocs, scopeUnits, period]);
  const kdef = (id: string) => KPI_DEFS.find(k => k.id === id)!;
  const periodTxt = periodLabel(period);
  const dashLabel = DASHBOARDS.find(d => d.id === dash)!.label;
  const saveAudit = async () => {
    if (isGroup) return;
    writeLS(`sus_audit_${scope}_${year}`, auditDraft);
    try {
      if (restSet) await restSet('esg_data', `${scope}_${year}_sus_summary_audit`, { unit: scope, year: String(year), subModule: 'sus_summary_audit', data: auditDraft, updatedAt: new Date().toISOString() });
      setAuditMsg('Saved');
    } catch (e: any) { setAuditMsg(`Saved locally — cloud sync failed (${e?.message || 'error'})`); }
    setCompl(c => ({ ...c, [scope]: { ...(c[scope] || { legal: emptyTally(), social: emptyTally(), fire: emptyTally(), fireCap: { fire: null, elec: null, struct: null } }), audit: auditDraft } }));
    window.setTimeout(() => setAuditMsg(''), 3000);
  };

  // ============================================================
  // SHARED SECTIONS
  // ============================================================
  const noData = !hasData && !loading;
  const statusChip = (on: boolean | null) => on === null ? <Chip tone="mute">No data</Chip> : on ? <Chip tone="ok"><CheckCircle2 size={11} />On-track</Chip> : <Chip tone="bad"><AlertTriangle size={11} />Off-track</Chip>;
  const unitOf = (k: KpiDef) => `${k.intUnit}/${basis}`;

  const ScoreCard = () => (
    <Section icon={<Target size={16} />} title="Baseline vs Target vs Actual Scorecard" sub={`Base year ${baseYear} • ${periodTxt} • intensity per ${basis} • green = reduction, red = increase`}
      badge={<Chip tone="info">{kpiRows.filter(r => r.t).length}/{kpiRows.length} targets found</Chip>}>
      <DataTable
        head={['KPI', 'Unit', `Baseline ${baseYear}`, 'Long-term Target', 'Target (to date)', 'Actual', 'Deviation %', 'Target Achievement %', 'Status']}
        rows={kpiRows.map(r => [
          <span className="font-semibold">{r.k.label}</span>, unitOf(r.k), fmtA(r.base),
          r.t ? <span>{fmtA(r.targetLT)} <span className="text-gray-400">(−{fmt(r.t.ltPct, 1)}%)</span></span> : <span className="text-gray-400">Target not set</span>,
          fmtA(r.targetNow), <b>{fmtA(r.actual)}</b>,
          <span className="font-bold" style={{ color: r.dev === null ? '#9ca3af' : r.dev <= 0 ? GOOD : BAD }}>{fmtPct(r.dev)}</span>,
          r.ach === null ? '—' : <span className="font-bold" style={{ color: r.ach >= 100 ? GOOD : r.ach >= 0 ? '#b45309' : BAD }}>{fmt(r.ach, 0)}%</span>,
          statusChip(r.onTrack),
        ])} />
      {!kpiRows.some(r => r.t) && <p className="text-[11px] text-gray-500 mt-3">No saved targets were found for base year {baseYear}. Save a target in Baseline → Target → Evaluation (same base year) and it appears here automatically.</p>}
    </Section>
  );
  const CapCard = () => (
    <Section icon={<ClipboardCheck size={16} />} title="CAP / Improvement Plan Progress" sub="From the Baseline-Target-Evaluation implementation plans"
      badge={cap.implPct !== null ? <Chip tone={cap.implPct >= 50 ? 'ok' : 'warn'}>{fmt(cap.implPct, 0)}% implemented</Chip> : <Chip tone="mute">No plan saved</Chip>}>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        {[['Total Actions', cap.total, P.slate], ['Implemented', cap.implemented, P.emerald], ['Continuous', cap.continuous, P.violet], ['In Progress / Partial', cap.progress + cap.partial, P.amber], ['Not Implemented', cap.non, P.rose]].map(([l, v, c]) => (
          <div key={String(l)} className="rounded-lg border border-gray-200 p-3" style={{ borderLeft: `4px solid ${c}` }}><p className="text-[10px] font-semibold text-gray-500">{l}</p><p className="text-xl font-black text-gray-800">{v}</p></div>
        ))}
      </div>
      <DataTable head={['KPI', 'Actions', 'Potential saving (% of baseline)', 'Achieved (% of baseline)', 'Potential (abs)', 'Achieved (abs)']}
        rows={cap.perKpi.filter(p => p.actions > 0).map(p => [p.k.short, p.actions, `${fmt(p.potPct, 1)}%`, <b style={{ color: GOOD }}>{fmt(p.achPct, 1)}%</b>, `${fmtA(p.potAbs)} ${unitOf(p.k)}`, `${fmtA(p.achAbs)} ${unitOf(p.k)}`])} />
      {cap.total === 0 && <p className="text-[11px] text-gray-500">Achieved = actions marked Implemented or Continuous Practice. Savings are baseline KPI × planned target %, as in the plan table.</p>}
    </Section>
  );
  const TrendCard = () => (
    <Section dark icon={<BarChart3 size={16} />} title={`${trendKpiDef().label} — Actual vs Baseline vs Target`} sub={`${periodTxt} • ${unitOf(model.trend.kd)}`}
      badge={<div className="flex gap-2">
        <select className="rounded bg-slate-800 border border-slate-600 text-slate-100 text-xs px-2 py-1" value={trendKpi} onChange={e => setTrendKpi(e.target.value)}>{KPI_DEFS.map(k => <option key={k.id} value={k.id}>{k.short}</option>)}</select>
      </div>}>
      <ComboChart labels={model.trend.labels} unit={unitOf(model.trend.kd)} highlight={highlightIndex(period)}
        bars={[{ name: 'Actual performance', color: model.trend.kd.color, values: model.trend.actual }]}
        lines={[{ name: 'Base-year benchmark', color: P.slate, values: model.trend.base, dash: true }, { name: 'Target trajectory (to date)', color: P.emerald, values: model.trend.target, dash: true }, { name: 'Long-term target', color: P.violet, values: model.trend.lt, dash: true }]} />
    </Section>
  );
  const trendKpiDef = () => model.trend.kd;
  const RadarCard = () => (
    <Section dark icon={<Gauge size={16} />} title="5-Pillar ESG & Operational Score" sub="0–100 • baseline trend (50 = no change, −10% = 100) blended with circularity / conformance">
      <RadarChart axes={model.pillars} />
    </Section>
  );
  const UnitCompare = () => !isGroup ? null : (
    <Section dark icon={<Layers size={16} />} title="Unit-by-Unit Comparison" sub={`All 10 units • ${periodTxt}`}
      badge={<select className="rounded bg-slate-800 border border-slate-600 text-slate-100 text-xs px-2 py-1" value={cmpMetric} onChange={e => setCmpMetric(e.target.value as any)}>
        <option value="energy">Energy mix (MJ)</option><option value="ghg">GHG scopes (tCO₂e)</option><option value="waste">Waste (kg)</option><option value="cost">Utility cost (TK)</option></select>}>
      <StackedBars unit={cmpMetric === 'energy' ? 'MJ' : cmpMetric === 'ghg' ? 'tCO₂e' : cmpMetric === 'waste' ? 'kg' : 'TK'}
        rows={model.perUnit.map(u => ({
          label: u.unit,
          segments: cmpMetric === 'energy' ? [{ name: 'Grid', value: u.m.mjGrid, color: P.amber }, { name: 'Solar', value: u.m.mjSolar, color: P.emerald }, { name: 'Natural gas', value: u.m.mjNg, color: P.cyan }, { name: 'Diesel', value: u.m.mjDiesel + u.m.mjVeh, color: P.rose }, { name: 'Other', value: u.m.mjOther, color: P.violet }]
            : cmpMetric === 'ghg' ? [{ name: 'Scope 1', value: u.m.s1, color: P.rose }, { name: 'Scope 2', value: u.m.s2, color: P.violet }, { name: 'Scope 3', value: u.m.s3, color: P.cyan }]
            : cmpMetric === 'waste' ? [{ name: 'Recycled / reused', value: u.m.wasteRec, color: P.emerald }, { name: 'Disposal', value: Math.max(0, u.m.wasteGen - u.m.wasteRec), color: P.rose }]
            : [{ name: 'Electricity', value: u.cost.elec, color: P.amber }, { name: 'Gas', value: u.cost.ng, color: P.cyan }, { name: 'Diesel', value: u.cost.diesel, color: P.rose }, { name: 'Vehicles', value: u.cost.veh, color: P.violet }, { name: 'Water/ETP', value: u.cost.water, color: P.blue }, { name: 'Waste', value: u.cost.wasteDisp, color: P.slate }],
        }))} />
      <p className="text-[10px] text-slate-500 mt-3">Units without saved data: {model.perUnit.filter(u => !u.has).map(u => u.unit).join(', ') || 'none'}</p>
    </Section>
  );

  // ============================================================
  // VIEW 1 — SUSTAINABILITY
  // ============================================================
  const viewSustain = () => {
    const g = kpiRows.find(r => r.k.id === 'ghg')!;
    const ghgTargetAbs = g.absBase !== null && g.t && g.redToDate !== null ? g.absBase * (1 - g.redToDate / 100) : null;
    const dispo = Math.max(0, cur.wasteGen - cur.wasteRec);
    const fmtAir = (v: number | null) => (v === null ? 'Not recorded' : fmt(v, 2));
    return (
      <div className="space-y-6">
        {noData && <Pending text={`No saved inventory data found for ${scopeName} in ${year}. Values below stay at 0 until Production, Energy, Water and Waste modules are saved.`} />}
        <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4">
          <Tile label="Total Production" value={fmtA(cur.pcs)} unit="Pcs" icon={Factory} color={P.emerald} sub={`${fmtA(cur.kg)} Kg • SMV ${fmt(cur.smv, 2)}`} sparkline={model.m12.map(m => m.pcs)} />
          <Tile label="Total Energy" value={fmtA(cur.energyMJ)} unit="MJ" icon={Zap} color={P.amber} dev={kpiRows[0].dev} sub={`${fmt(cur.renewPct, 1)}% renewable`} progress={cur.renewPct} sparkline={model.m12.map(m => m.energyMJ)} />
          <Tile label="Total GHG (S1+2+3)" value={fmtA(cur.ghg)} unit="tCO₂e" icon={Wind} color={P.blue} dev={g.dev} sub={`S1 ${fmtA(cur.s1)} • S2 ${fmtA(cur.s2)}`} sparkline={model.m12.map(m => m.ghg)} />
          <Tile label="Water Withdrawal" value={fmtA(cur.waterTotal)} unit="m³" icon={Droplets} color={P.cyan} dev={model.rowOf('water').dev} sub={`${fmt(cur.reusePct, 1)}% reused`} progress={cur.reusePct} sparkline={model.m12.map(m => m.waterTotal)} />
          <Tile label="Solid Waste" value={fmtA(cur.wasteGen)} unit="kg" icon={Trash2} color={P.rose} dev={model.rowOf('waste').dev} sub={`${fmt(cur.recPct, 1)}% recycled`} progress={cur.recPct} sparkline={model.m12.map(m => m.wasteGen)} />
          <Tile label="Chemicals Used" value={fmtA(cur.chemKg)} unit="kg" icon={Beaker} color={P.violet} dev={model.rowOf('chem').dev} sub={`ZDHC ${model.zdhcConf === null ? '—' : fmt(model.zdhcConf, 0)}%`} progress={model.zdhcConf} sparkline={model.m12.map(m => m.chemKg)} />
        </div>
        <ScoreCard />
        <Section icon={<Gauge size={16} />} title="Intensity Metrics — per Pcs, Kg and SAM" sub={`Compared with ${baseYear} baseline • ${periodTxt}`}>
          <DataTable head={['Metric', 'Unit / Pcs', 'Actual', 'Baseline', 'Dev %', 'Unit / Kg', 'Actual', 'Baseline', 'Dev %', 'Unit / SAM', 'Actual', 'Baseline', 'Dev %']}
            rows={['energy', 'ghg', 'water', 'waste', 'chem'].map(id => {
              const k = kdef(id);
              const a1 = intensityOf(cur, k, 'Pcs', productionSource), b1 = hasBase ? intensityOf(base, k, 'Pcs', productionSource) : null;
              const a2 = intensityOf(cur, k, 'Kg', productionSource), b2 = hasBase ? intensityOf(base, k, 'Kg', productionSource) : null;
              const a3 = intensityOf(cur, k, 'SAM', productionSource), b3 = hasBase ? intensityOf(base, k, 'SAM', productionSource) : null;
              const d = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? ((a - b) / b) * 100 : null);
              return [<b>{k.short}</b>, `${k.intUnit}/Pcs`, fmtA(a1), fmtA(b1), <DevBadge dev={d(a1, b1)} />, `${k.intUnit}/Kg`, fmtA(a2), fmtA(b2), <DevBadge dev={d(a2, b2)} />, `${k.intUnit}/SAM`, fmtA(a3), fmtA(b3), <DevBadge dev={d(a3, b3)} />];
            })} />
        </Section>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6"><div className="xl:col-span-2"><TrendCard /></div><RadarCard /></div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <Section icon={<Zap size={16} />} title="Energy Breakdown (GRI 302)" sub="All sources in native units and unified MJ">
            <div className="grid md:grid-cols-2 gap-4 items-start">
              <DataTable head={['Source', 'Qty', 'Unit', 'MJ']} rows={[
                ['Grid electricity', fmtA(cur.gridKwh), 'kWh', fmtA(cur.mjGrid)], ['Solar (captive / rooftop)', fmtA(cur.solarKwh), 'kWh', fmtA(cur.mjSolar)],
                ['Natural gas', fmtA(cur.ngM3), 'm³', fmtA(cur.mjNg)], ['Diesel – generator', fmtA(cur.dieselGenL), 'L', fmtA(cur.dieselGenL * ncv.diesel)],
                ['Diesel – boiler', fmtA(cur.dieselBoilerL), 'L', fmtA(cur.dieselBoilerL * ncv.diesel)], ['Furnace oil / biomass / other', fmtA(cur.otherFuel), 'unit', fmtA(cur.mjOther)],
                ['Company vehicles', '—', 'L / m³', fmtA(cur.mjVeh)]]} foot={['Total', '', '', fmtA(cur.energyMJ)]} />
              <div className="bg-slate-900 rounded-lg p-4"><DonutChart unit="MJ" slices={[
                { label: 'Grid', value: cur.mjGrid, color: P.amber }, { label: 'Solar', value: cur.mjSolar, color: P.emerald }, { label: 'Natural gas', value: cur.mjNg, color: P.cyan },
                { label: 'Diesel', value: cur.mjDiesel, color: P.rose }, { label: 'Other fuels', value: cur.mjOther, color: P.violet }, { label: 'Vehicles', value: cur.mjVeh, color: P.blue }]} /></div>
            </div>
            <div className="mt-4"><Bar label="Renewable energy share" value={cur.renewPct} color={P.emerald} /></div>
          </Section>
          <Section icon={<Wind size={16} />} title="GHG Emissions (SBTi & GHG Protocol)" sub="tCO₂e using portal emission factors">
            <div className="grid md:grid-cols-2 gap-4 items-start">
              <KV rows={[
                { l: 'Scope 1 – stationary combustion', v: fmtA(cur.s1Stat), u: 'tCO₂e' }, { l: 'Scope 1 – company vehicles', v: fmtA(cur.s1Veh), u: 'tCO₂e' },
                { l: 'Scope 1 – refrigerants / ODS', v: fmtA(cur.s1Ref), u: 'tCO₂e' }, { l: 'Scope 1 total', v: fmtA(cur.s1), u: 'tCO₂e', bold: true },
                { l: 'Scope 2 – purchased electricity', v: fmtA(cur.s2), u: 'tCO₂e', bold: true },
                { l: 'Scope 3 – waste (est.)', v: fmtA(cur.s3Waste), u: 'tCO₂e' }, { l: 'Scope 3 – transport / commuting', v: fmtA(cur.s3Comm), u: 'tCO₂e' },
                { l: 'Scope 3 total', v: fmtA(cur.s3), u: 'tCO₂e', bold: true }, { l: 'TOTAL', v: fmtA(cur.ghg), u: 'tCO₂e', bold: true }]} />
              <div className="bg-slate-900 rounded-lg p-4"><DonutChart unit="tCO₂e" slices={[{ label: 'Scope 1', value: cur.s1, color: P.rose }, { label: 'Scope 2', value: cur.s2, color: P.violet }, { label: 'Scope 3', value: cur.s3, color: P.cyan }]} /></div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              {[['Baseline total', g.absBase], ['SBTi target (to date)', ghgTargetAbs], ['Actual', cur.ghg]].map(([l, v]) => <div key={String(l)} className="rounded-lg border border-gray-200 p-2"><p className="text-[10px] text-gray-500">{l}</p><p className="font-black text-gray-800">{fmtA(v as number | null)}</p><p className="text-[10px] text-gray-400">tCO₂e</p></div>)}
            </div>
            <p className="text-[10px] text-gray-400 mt-2">Absolute totals (period) vs {baseYear} annual baseline; Scope 3 waste uses editable EFs in the Rates panel.</p>
          </Section>
          <Section icon={<Droplets size={16} />} title="Water & Wastewater Balance (GRI 303)">
            <div className="grid md:grid-cols-2 gap-4 items-start">
              <KV rows={[
                { l: 'Municipal', v: fmtA(cur.wMuni), u: 'm³' }, { l: 'Groundwater', v: fmtA(cur.wGround), u: 'm³' }, { l: 'Rainwater harvested', v: fmtA(cur.wRain), u: 'm³' },
                { l: 'Surface water', v: fmtA(cur.wSurface), u: 'm³' }, { l: 'Recycled / gray water', v: fmtA(cur.wRecycled), u: 'm³' }, { l: 'Total withdrawal', v: fmtA(cur.waterTotal), u: 'm³', bold: true },
                { l: 'Production water', v: fmtA(cur.wProd), u: 'm³' }, { l: 'Domestic water', v: fmtA(cur.wDomestic), u: 'm³' },
                { l: 'Wastewater generated', v: fmtA(cur.wwGen), u: 'm³' }, { l: 'ETP treated volume', v: fmtA(cur.etpTreated), u: 'm³' }, { l: 'Water reuse / recycling rate', v: fmt(cur.reusePct, 1), u: '%', bold: true }]} />
              <div className="bg-slate-900 rounded-lg p-4"><DonutChart unit="m³" slices={[{ label: 'Municipal', value: cur.wMuni, color: P.cyan }, { label: 'Ground', value: cur.wGround, color: P.blue }, { label: 'Rain', value: cur.wRain, color: P.emerald }, { label: 'Surface', value: cur.wSurface, color: P.violet }, { label: 'Recycled', value: cur.wRecycled, color: P.amber }]} /></div>
            </div>
          </Section>
          <Section icon={<Recycle size={16} />} title="Waste & Circularity (GRI 306)">
            <div className="grid md:grid-cols-2 gap-4 items-start">
              <KV rows={[
                { l: 'Hazardous waste', v: fmtA(cur.haz), u: 'kg' }, { l: 'Non-hazardous waste', v: fmtA(cur.nonHaz), u: 'kg' }, { l: 'Total generated', v: fmtA(cur.wasteGen), u: 'kg', bold: true },
                { l: 'Landfill', v: fmtA(cur.landfill + cur.otherDisp), u: 'kg' }, { l: 'Incineration', v: fmtA(cur.incin), u: 'kg' }, { l: 'Recycled & reused', v: fmtA(cur.wasteRec), u: 'kg' },
                { l: 'Recycled & reused rate', v: fmt(cur.recPct, 1), u: '%', bold: true },
                { l: 'Reject garments – Grade A / B / C', v: `${fmtA(cur.rejA)} / ${fmtA(cur.rejB)} / ${fmtA(cur.rejC)}`, u: 'kg' }, { l: '3rd-party vendor recovery', v: fmtA(cur.vendorRec), u: 'kg' }]} />
              <div className="bg-slate-900 rounded-lg p-4"><DonutChart unit="kg" slices={[{ label: 'Recycled / reused', value: cur.wasteRec, color: P.emerald }, { label: 'Landfill', value: cur.landfill + cur.otherDisp, color: P.amber }, { label: 'Incineration', value: cur.incin, color: P.rose }]} centerLabel={`${fmt(cur.recPct, 0)}%`} /></div>
            </div>
            <p className="text-[10px] text-gray-400 mt-2">Disposal not split in the waste module is shown as landfill ({fmtA(dispo)} kg disposed in total).</p>
          </Section>
          <Section icon={<Beaker size={16} />} title="Chemical Management (CIL 2.0 • ZDHC MRSL)">
            <KV rows={[
              { l: 'Chemicals used (period)', v: fmtA(cur.chemKg), u: 'kg' }, { l: 'Registered chemical products', v: fmtA(model.chemAgg.total), u: 'items' },
              { l: 'ZDHC Level 1 share', v: fmt(pctOf(model.chemAgg.l1, model.chemAgg.scope), 1), u: '%' }, { l: 'ZDHC Level 2 share', v: fmt(pctOf(model.chemAgg.l2, model.chemAgg.scope), 1), u: '%' },
              { l: 'ZDHC Level 3 share', v: fmt(pctOf(model.chemAgg.l3, model.chemAgg.scope), 1), u: '%' },
              { l: 'MRSL conformance (any level)', v: model.zdhcConf === null ? '—' : fmt(model.zdhcConf, 1), u: '%', bold: true }, { l: 'Expired / expiring ≤60 days', v: fmtA(model.chemAgg.expiring), u: 'items' }]} />
            <div className="mt-3 space-y-2">
              <Bar label="Level 1" value={pctOf(model.chemAgg.l1, model.chemAgg.scope)} color={P.amber} /><Bar label="Level 2" value={pctOf(model.chemAgg.l2, model.chemAgg.scope)} color={P.cyan} /><Bar label="Level 3" value={pctOf(model.chemAgg.l3, model.chemAgg.scope)} color={P.emerald} />
            </div>
          </Section>
          <Section icon={<Wind size={16} />} title="Air Emissions, Vehicles & Green Belt">
            <KV rows={[
              { l: 'Stack PM2.5 (avg)', v: fmtAir(cur.air.pm25), u: 'mg/Nm³' }, { l: 'Stack PM10 (avg)', v: fmtAir(cur.air.pm10), u: 'mg/Nm³' }, { l: 'SOx (avg)', v: fmtAir(cur.air.sox), u: 'mg/Nm³' },
              { l: 'NOx (avg)', v: fmtAir(cur.air.nox), u: 'mg/Nm³' }, { l: 'CO (avg)', v: fmtAir(cur.air.co), u: 'mg/Nm³' },
              { l: 'Vehicle diesel', v: fmtA(cur.vDieselL), u: 'L' }, { l: 'Vehicle octane', v: fmtA(cur.vOctL), u: 'L' }, { l: 'Vehicle CNG', v: fmtA(cur.vCngM3), u: 'm³' },
              { l: 'Vehicle emissions', v: fmtA(cur.vehCo2eT), u: 'tCO₂e', bold: true }, { l: 'Trees planted / green belt', v: fmtA(cur.trees), u: 'trees' }, { l: 'Estimated annual offset', v: fmt(cur.treeOffsetT, 2), u: 'tCO₂e' }]} />
          </Section>
        </div>
        <Section icon={<ShirtIcon size={16} />} title="Fabrics & Accessories Consumption (MCD)" badge={mcdBadge()}>
          {mcd.status === 'none' && <Pending text="Awaiting MCD Module Sync — values show 0. Use the preview inputs in the Rates & Data-Hooks panel, or save inventory_data/{unit}_{year}_mcd and this fills automatically." />}
          <div className="grid md:grid-cols-2 gap-4 mt-3">
            <KV rows={[
              { l: 'Knit fabric issued', v: fmtA(mcd.knit), u: 'kg' }, { l: 'Woven fabric issued', v: fmtA(mcd.woven), u: 'kg' }, { l: 'Sewing thread', v: fmtA(mcd.thread), u: 'kg' },
              { l: 'Trims / labels', v: fmtA(mcd.trims), u: 'pcs' }, { l: 'Cartons', v: fmtA(mcd.carton), u: 'pcs' }, { l: 'Poly / accessories', v: fmtA(mcd.poly), u: 'kg' }]} />
            <div className="space-y-2"><Bar label="Fabric wastage" value={mcd.wastePct} max={15} color={P.rose} right={`${fmt(mcd.wastePct, 2)}%`} />
              <Bar label="Certified / sustainable material" value={mcd.certPct} color={P.emerald} /><Bar label="GOTS" value={mcd.gots} color={P.cyan} /><Bar label="OCS" value={mcd.ocs} color={P.blue} /><Bar label="GRS" value={mcd.grs} color={P.violet} /><Bar label="BCI" value={mcd.bci} color={P.amber} /></div>
          </div>
        </Section>
        <Section icon={<Zap size={16} />} title="Process-Wise Electricity Breakdown" sub={`${periodTxt} • meter assignment coverage`}>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Process Consumption" value={fmtA(processAnalysis.totalKwh)} unit="kWh" icon={Zap} color={P.amber} />
            <Tile label="Process Intensity" value={processAnalysis.intensity === null ? '—' : fmt(processAnalysis.intensity, 4)} unit="kWh/Pcs" icon={Gauge} color={P.cyan} />
            <Tile label="Meter Coverage" value={processAnalysis.meterCoverage === null ? '—' : fmt(processAnalysis.meterCoverage, 1)} unit="%" icon={Activity} color={P.emerald} />
            <Tile label="Processes Tracked" value={fmtA(processAnalysis.items.length)} icon={Factory} color={P.violet} />
          </div>
          {processAnalysis.items.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-lg border border-gray-200 p-4">
                <h4 className="mb-3 text-xs font-bold text-gray-700">Process consumption (kWh)</h4>
                <div className="space-y-3">
                  {processAnalysis.items.map(item => (
                    <Bar key={item.name} label={item.name} value={item.kwh} max={Math.max(1, ...processAnalysis.items.map(x => x.kwh))}
                      color={P.amber} right={`${fmtA(item.kwh)} kWh`} />
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-gray-200 p-4">
                <h4 className="mb-3 text-xs font-bold text-gray-700">Consumption share by process</h4>
                <DonutChart unit="kWh" slices={processAnalysis.items.map((item, index) => ({
                  label: item.name, value: item.kwh,
                  color: [P.amber, P.cyan, P.emerald, P.violet, P.rose, P.blue, P.slate][index % 7],
                }))} />
              </div>
            </div>
          ) : <Pending text="No saved process electricity columns were found for this unit and year." />}
          <div className="mt-4">
            <DataTable head={['Process', 'Consumption (kWh)', 'Intensity (kWh/Pcs)']}
              rows={processAnalysis.items.map(item => [item.name, fmtA(item.kwh), cur.pcs > 0 ? fmt(item.kwh / cur.pcs, 5) : '—'])} />
          </div>
        </Section>
        <Section icon={<ShirtIcon size={16} />} title="MCD Materials Analytics" sub={`${periodTxt} • Accessories / Trims and Fabrics`}>
          <div className="grid gap-4 md:grid-cols-3">
            <Tile label="Accessories / Trims" value={fmtA(mcdAnalysis.accessoryPcs)} unit="pcs" icon={Layers} color={P.cyan} />
            <Tile label="Accessory Weight" value={fmtA(mcdAnalysis.accessoryKg)} unit="kg" icon={Package} color={P.violet} />
            <Tile label="Renewable Fabric Input" value={fmtA(mcdAnalysis.renewable)} unit="kg" icon={Sprout} color={P.emerald} />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-gray-200 p-4">
              <h4 className="mb-3 text-xs font-bold text-gray-700">Fabrics: Renewable, Certified &amp; Conventional</h4>
              <DonutChart unit="kg" slices={[
                { label: 'Renewable', value: mcdAnalysis.renewable, color: P.emerald },
                { label: 'Certified', value: mcdAnalysis.certified, color: P.cyan },
                { label: 'Conventional', value: mcdAnalysis.conventional, color: P.slate },
              ]} />
            </div>
            <div className="rounded-lg border border-gray-200 p-4">
              <DataTable head={['MCD Material', 'Total', 'Unit']} rows={[
                ['Accessories & trims', fmtA(mcdAnalysis.accessoryPcs), 'pcs'],
                ['Accessories weight', fmtA(mcdAnalysis.accessoryKg), 'kg'],
                ['Renewable fabrics', fmtA(mcdAnalysis.renewable), 'kg'],
                ['Certified fabrics', fmtA(mcdAnalysis.certified), 'kg'],
                ['Conventional fabrics', fmtA(mcdAnalysis.conventional), 'kg'],
              ]} />
            </div>
          </div>
        </Section>
        <UnitCompare />
        <CapCard />
      </div>
    );
  };
  const mcdBadge = () => mcd.status === 'live' ? <Chip tone="ok">Live MCD data</Chip> : mcd.status === 'preview' ? <Chip tone="warn">Manual preview</Chip> : <Chip tone="mute">Awaiting MCD Module Sync</Chip>;
  const hrBadge = () => hr.status === 'live' ? <Chip tone="ok">Live HR data</Chip> : hr.status === 'preview' ? <Chip tone="warn">Manual preview</Chip> : <Chip tone="mute">Awaiting HR Module Sync</Chip>;

  // ============================================================
  // VIEW 2 — COMPLIANCE & LEGAL
  // ============================================================
  const setAudit = (k: keyof AuditInputs, v: string) => setAuditDraft(a => ({ ...a, [k]: v }));
  const viewCompliance = () => {
    const L = compSummary.legal;
    const ncRate = compSummary.ncOpen + compSummary.ncClosed > 0 ? pctOf(compSummary.ncClosed, compSummary.ncOpen + compSummary.ncClosed) : null;
    const pctTxt = (v: number | null) => (v === null ? 'Awaiting data' : `${fmt(v, 1)}%`);
    const auditCaps = scopeUnits.map(unit => auditCapByUnit[unit]).filter((item): item is AuditCapSummary => !!item);
    const auditTotalCaps = auditCaps.reduce((sum, item) => sum + item.totalCaps, 0);
    const auditClosedCaps = auditCaps.reduce((sum, item) => sum + item.closedCaps, 0);
    const auditOpenNcs = auditCaps.reduce((sum, item) => sum + item.openNcs, 0);
    const auditOverdueCaps = auditCaps.reduce((sum, item) => sum + item.overdueCaps, 0);
    const auditClosureRate = auditTotalCaps > 0 ? pctOf(auditClosedCaps, auditTotalCaps) : null;
    const upcomingAuditCaps = auditCaps.flatMap(item => item.upcoming.map(upcoming => ({
      ...upcoming, unit: isGroup ? item.unit : '',
    }))).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
    return (
      <div className="space-y-6">
        {!compSummary.loaded && <Pending text="Loading compliance records…" />}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Tile label="Total Legal Requirements" value={fmtA(L.total)} icon={ShieldCheck} color={P.cyan} sub="Benchmark: 27+ per unit" />
          <Tile label="In-Compliance" value={compSummary.legalPct === null ? '—' : fmt(compSummary.legalPct, 1)} unit="%" icon={CheckCircle2} color={GOOD} sub={`${L.ok} compliant`} progress={compSummary.legalPct} />
          <Tile label="Expiring Soon (≤60 d)" value={fmtA(L.soon)} icon={AlertTriangle} color={P.amber} sub="Yellow watch-list" />
          <Tile label="Overdue / Expired / Non-compliant" value={fmtA(L.overdue + L.non)} icon={AlertTriangle} color={BAD} sub="Red — action needed" />
        </div>
        {L.total === 0 && compSummary.loaded && <Pending text="No Legal Requirement Monitoring records were found for this scope/year (checked esg_data & localStorage). Counts populate as soon as the module saves." />}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Section dark icon={<ShieldCheck size={16} />} title="Regulatory & Permit Health" sub={`${scopeName} • ${year}`}>
            <DonutChart unit="requirements" slices={[{ label: 'Compliant', value: L.ok, color: P.emerald }, { label: 'Expiring / partial', value: L.partial, color: P.amber }, { label: 'Overdue / non-compliant', value: L.non, color: P.crimson }, { label: 'Pending', value: L.pending, color: P.slate }]} centerLabel={compSummary.legalPct === null ? '—' : `${fmt(compSummary.legalPct, 0)}%`} />
          </Section>
          <Section icon={<ClipboardCheck size={16} />} title="Social & Buyer Audit Readiness" sub="Higg • SLCP • RSC/Accord • BSCI / SEDEX">
            <div className="grid grid-cols-2 gap-3 text-xs">
              {[['Higg FEM score', pctTxt(compSummary.higg)], ['Higg FSLM', compSummary.statusOf(a => a.fslm)], ['SLCP', compSummary.statusOf(a => a.slcp)],
                ['RSC – Fire CAP closure', pctTxt(compSummary.rscFire)], ['RSC – Electrical CAP closure', pctTxt(compSummary.rscElec)], ['RSC – Structural CAP closure', pctTxt(compSummary.rscStruct)],
                ['Amfori BSCI', compSummary.statusOf(a => a.bsci)], ['SEDEX', compSummary.statusOf(a => a.sedex)], ['Chemical / SDS expiry alerts', `${model.chemAgg.expiring}`],
                ['NC closure rate', pctTxt(ncRate)]].map(([l, v]) => (
                <div key={l} className="rounded-lg border border-gray-200 p-2.5"><p className="text-[10px] text-gray-500 font-semibold">{l}</p><p className="font-bold text-gray-800 mt-0.5">{v}</p></div>
              ))}
            </div>
          </Section>
          <Section icon={<Users size={16} />} title="Social & Fire/Safety Tracking" sub="From Social Compliance and Fire, Health & Safety modules">
            <div className="space-y-3">
              <Bar label={`Social compliance (${compSummary.social.ok}/${compSummary.social.total})`} value={pctOf(compSummary.social.ok, compSummary.social.total)} color={P.emerald} />
              <Bar label={`Fire & safety (${compSummary.fire.ok}/${compSummary.fire.total})`} value={pctOf(compSummary.fire.ok, compSummary.fire.total)} color={P.cyan} />
              <Bar label={`Legal (${L.ok}/${L.total})`} value={pctOf(L.ok, L.total)} color={P.violet} />
              <p className="text-[11px] text-gray-500">Non-compliant items — social: {compSummary.social.non}, fire: {compSummary.fire.non}, legal: {L.non}.</p>
            </div>
          </Section>
        </div>
        <Section icon={<ClipboardCheck size={16} />} title="Audit & CAP Command Center"
          sub={`${auditCaps.length} unit(s) • live from Documents → Audit File`}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Audits Recorded" value={fmtA(auditCaps.reduce((sum, item) => sum + item.totalAudits, 0))} icon={ClipboardCheck} color={P.cyan} />
            <Tile label="Open Findings" value={fmtA(auditOpenNcs)} icon={AlertTriangle} color={P.amber} />
            <Tile label="CAP Closure Rate" value={auditClosureRate === null ? '—' : fmt(auditClosureRate, 1)} unit="%" icon={CheckCircle2} color={GOOD} progress={auditClosureRate} />
            <Tile label="Overdue CAPs" value={fmtA(auditOverdueCaps)} icon={AlertTriangle} color={BAD} />
          </div>
          {upcomingAuditCaps.length > 0 ? (
            <div className="mt-4 space-y-2">
              {upcomingAuditCaps.map(item => (
                <div key={`${item.unit}-${item.date}-${item.label}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs">
                  <span className="font-semibold text-gray-700">{item.unit ? `${item.unit} • ` : ''}{item.label}</span>
                  <span className="text-gray-500">{item.date} • {item.days === 0 ? 'Due today' : `${item.days} day(s) remaining`}</span>
                </div>
              ))}
            </div>
          ) : <p className="mt-3 text-xs text-gray-500">No upcoming audit or CAP deadlines are currently recorded.</p>}
        </Section>
        {!isGroup ? (
          <Section icon={<FileSpreadsheet size={16} />} title="Audit-Readiness Inputs" sub="Saved to esg_data/{unit}_{year}_sus_summary_audit. Fire/electrical/structural closure auto-fills from Fire & Safety rows when blank."
            badge={canEdit ? <button onClick={saveAudit} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">Save {auditMsg && `• ${auditMsg}`}</button> : <Chip tone="mute">View only</Chip>}>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Field label="Higg FEM score %"><input className={inputCls} disabled={!canEdit} inputMode="decimal" value={auditDraft.higgFem} onChange={e => setAudit('higgFem', e.target.value)} /></Field>
              {([['fslm', 'Higg FSLM'], ['slcp', 'SLCP'], ['bsci', 'Amfori BSCI'], ['sedex', 'SEDEX']] as const).map(([k, l]) => (
                <Field key={k} label={l}><select className={inputCls} disabled={!canEdit} value={auditDraft[k]} onChange={e => setAudit(k, e.target.value)}>{AUDIT_STATUS.map(s => <option key={s} value={s}>{s || '—'}</option>)}</select></Field>))}
              {([['rscFire', 'RSC Fire CAP closure %'], ['rscElec', 'RSC Electrical CAP closure %'], ['rscStruct', 'RSC Structural CAP closure %'], ['ncOpen', 'Open NCs'], ['ncClosed', 'Closed NCs']] as const).map(([k, l]) => (
                <Field key={k} label={l}><input className={inputCls} disabled={!canEdit} inputMode="decimal" value={auditDraft[k]} onChange={e => setAudit(k, e.target.value)} /></Field>))}
            </div>
          </Section>
        ) : (
          <Section icon={<Layers size={16} />} title="Unit Compliance Matrix" sub="Per-unit legal compliance">
            <DataTable head={['Unit', 'Legal reqs', 'In-compliance %', 'Expiring', 'Overdue / non', 'Higg FEM %']}
              rows={FACTORIES.map(u => { const c = compl[u]; return [<b>{u}</b>, c ? c.legal.total : '—', c && c.legal.total ? fmt(pctOf(c.legal.ok, c.legal.total), 1) : '—', c ? c.legal.soon : '—', c ? c.legal.overdue + c.legal.non : '—', c && c.audit.higgFem ? c.audit.higgFem : '—']; })} />
          </Section>
        )}
      </div>
    );
  };

  // ============================================================
  // VIEW 3 — HUMAN RESOURCE
  // ============================================================
  const viewHr = () => (
    <div className="space-y-6">
      {hr.status === 'none' && <Pending text={`Awaiting HR Module Sync — all values show 0. When inventory_data/{unit}_{year}_hr is saved they populate automatically. Total manpower from Production module: ${fmtA(hr.prodMan)}.`} />}
      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4">
        <Tile label="Total Manpower" value={fmtA(hr.total || 0)} icon={Users} color={P.cyan} sub={`${fmt(hr.femalePct, 1)}% female`} progress={hr.femalePct} />
        <Tile label="Staff : Worker" value={`${fmt(hr.staffPct, 0)} : ${fmt(hr.total > 0 ? 100 - hr.staffPct : 0, 0)}`} unit="%" icon={Users} color={P.violet} progress={hr.staffPct} />
        <Tile label="New Joiners" value={fmtA(hr.joiners)} icon={Users} color={P.emerald} />
        <Tile label="Turnover / Attrition" value={fmt(hr.turnover, 2)} unit="%" icon={TrendingDown} color={P.amber} sub="period basis" />
        <Tile label="Absenteeism" value={fmt(hr.absRate, 2)} unit="%" icon={Users} color={P.rose} />
        <Tile label="LTIFR" value={fmt(hr.ltifr, 2)} unit="/1M hrs" icon={HardHat} color={BAD} sub={hr.hoursEst ? 'hours estimated' : `${fmtA(hr.hours)} hrs`} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Section dark icon={<Users size={16} />} title="Workforce Demographics" badge={hrBadge()}>
          <div className="space-y-5">
            <DonutChart unit="persons" slices={[{ label: 'Male', value: hr.male, color: P.cyan }, { label: 'Female', value: hr.female, color: P.violet }]} centerLabel={`${fmt(hr.femalePct, 0)}% F`} />
            <DonutChart unit="persons" slices={[{ label: 'Staff', value: hr.staff, color: P.amber }, { label: 'Workers', value: hr.worker, color: P.emerald }]} />
          </div>
        </Section>
        <Section icon={<HardHat size={16} />} title="Safety, Training & Welfare (ISO 45001)">
          <KV rows={[
            { l: 'Male / Female', v: `${fmtA(hr.male)} / ${fmtA(hr.female)}`, u: 'persons' }, { l: 'Gender ratio (F : M)', v: `${fmt(hr.femalePct, 1)} : ${fmt(hr.total > 0 ? 100 - hr.femalePct : 0, 1)}`, u: '%' },
            { l: 'Training – EHS', v: fmtA(hr.trEhs), u: 'hrs' }, { l: 'Training – Chemical safety', v: fmtA(hr.trChem), u: 'hrs' }, { l: 'Training – Fire drill', v: fmtA(hr.trFire), u: 'hrs' },
            { l: 'Training hours per worker', v: fmt(hr.trPerWorker, 2), u: 'hrs', bold: true }, { l: 'Lost-time injuries', v: fmtA(hr.lti), u: 'cases' }, { l: 'LTIFR', v: fmt(hr.ltifr, 2), u: 'per 1M hrs', bold: true },
            { l: 'First-aid cases', v: fmtA(hr.fa), u: 'cases' }, { l: 'Medical centre visits', v: fmtA(hr.med), u: 'visits' }, { l: 'Childcare utilisation', v: fmtA(hr.child), u: 'child-days' }]} />
        </Section>
        <Section icon={<Gauge size={16} />} title="Gate-Pass Out-Time Analytics">
          <KV rows={[{ l: 'Gate-pass out events', v: fmtA(hr.gp), u: 'events' }, { l: 'Total out duration', v: fmtA(hr.gpMin), u: 'minutes' }, { l: 'Average duration / event', v: fmt(hr.gpAvg, 1), u: 'min', bold: true }]} />
          <div className="mt-4 space-y-2"><Bar label="Absenteeism" value={hr.absRate} max={15} color={P.rose} right={`${fmt(hr.absRate, 2)}%`} /><Bar label="Turnover" value={hr.turnover} max={20} color={P.amber} right={`${fmt(hr.turnover, 2)}%`} /></div>
        </Section>
      </div>
    </div>
  );

  // ============================================================
  // VIEW 4 — ADMINISTRATIVE & UTILITY COST
  // ============================================================
  const viewCost = () => {
    const src = (rec: boolean) => <Chip tone={rec ? 'ok' : 'warn'}>{rec ? 'Recorded BDT' : 'Tariff × qty'}</Chip>;
    const items: [string, number, string, React.ReactNode][] = [
      ['Electricity bill (grid)', cost.elec, P.amber, src(cost.recElec)], ['Natural gas bill', cost.ng, P.cyan, src(cost.recNg)],
      ['Diesel & generator fuel', cost.diesel, P.rose, src(cost.recDiesel)], ['Vehicle fuel, maintenance & transport', cost.veh, P.violet, src(false)],
      ['Water & ETP chemical / operation', cost.water, P.blue, src(false)], ['Waste disposal', cost.wasteDisp, P.slate, src(false)],
    ];
    return (
      <div className="space-y-6">
        {noData && <Pending text="No consumption data saved yet — costs will auto-calculate from inventory × the tariffs in the Rates panel." />}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Tile label="Total Utility Cost (gross)" value={fmtA(cost.gross)} unit="৳ TK" icon={Wallet} color={P.amber} />
          <Tile label="Scrap / Jhut / Carton Resale" value={`+${fmtA(cost.scrap)}`} unit="৳ TK" icon={Recycle} color={P.emerald} sub="revenue" />
          <Tile label="Net Cost per Pcs" value={fmt(cost.perPcs, 2)} unit="TK/Pcs" icon={Wallet} color={P.cyan} dev={model.costDev} sub={`${fmt(cost.perKg, 2)} TK/Kg`} />
          <Tile label="Solar Cost Savings" value={fmtA(cost.solarSave)} unit="৳ TK" icon={Sprout} color={P.emerald} sub={`${fmtA(cur.solarKwh)} kWh avoided`} />
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2"><Section icon={<Wallet size={16} />} title="Utility & Operational Cost Breakdown (৳ / TK)" sub={periodTxt}>
            <DataTable head={['Cost head', 'Amount (TK)', 'Share %', 'Basis']}
              rows={[...items.map(i => [i[0], fmtA(i[1]), fmt(pctOf(i[1], cost.gross), 1), i[3]]),
                [<span style={{ color: GOOD }} className="font-semibold">Less: scrap / jhut / carton resale</span>, <b style={{ color: GOOD }}>+{fmtA(cost.scrap)}</b>, '', <Chip tone="warn">Tariff × qty</Chip>],
                [<span className="text-gray-400">Solar savings (avoided grid cost, not deducted)</span>, <span className="text-gray-400">{fmtA(cost.solarSave)}</span>, '', '']]}
              foot={['Net utility cost', fmtA(cost.net), `${fmt(cost.perPcs, 2)} TK/Pcs`, `${fmt(cost.perKg, 2)} TK/Kg`]} />
          </Section></div>
          <Section dark icon={<Wallet size={16} />} title="Cost Mix" sub="Gross, before resale">
            <DonutChart unit="TK" slices={items.map(i => ({ label: i[0].split(' (')[0].split(',')[0], value: i[1], color: i[2] }))} />
          </Section>
        </div>
        <Section dark icon={<BarChart3 size={16} />} title="Monthly Net Utility Cost" sub={`${year} • TK`}>
          <ComboChart labels={MONTHS} unit="TK" highlight={freq === 'monthly' || freq === 'weekly' ? month : -1}
            bars={[{ name: 'Net utility cost', color: P.amber, values: model.cost12 }]}
            lines={model.baseCost ? [{ name: `${baseYear} monthly average`, color: P.slate, values: MONTHS.map(() => model.baseCost!.net / 12), dash: true }] : []} />
        </Section>
        <UnitCompare />
      </div>
    );
  };

  // ============================================================
  // VIEW 5 — MASTER EXECUTIVE
  // ============================================================
  const scoreTone = (v: number | null) => (v === null ? '#9ca3af' : v >= 70 ? GOOD : v >= 45 ? '#b45309' : BAD);
  const viewMaster = () => {
    const depts: [string, number | null, string, string][] = [
      ['Sustainability (Env.)', model.scores.env, 'Energy • Water • Waste • Chemical', 'Awaiting inventory / baseline'],
      ['Compliance & Legal', model.scores.comp, `${compSummary.legal.ok}/${compSummary.legal.total} requirements in compliance`, 'Awaiting legal data'],
      ['Human Resource', model.scores.hr, `Absenteeism ${fmt(hr.absRate, 1)}% • LTIFR ${fmt(hr.ltifr, 2)}`, 'Awaiting HR Module Sync'],
      ['Administrative & Cost', model.scores.cost, `${fmt(cost.perPcs, 2)} TK/Pcs net`, 'Awaiting baseline cost'],
    ];
    return (
      <div className="space-y-6">
        {noData && <Pending text={`No saved inventory data found for ${scopeName} in ${year}.`} />}
        <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-4">
          <Tile label="Production" value={fmtA(cur.pcs)} unit="Pcs" icon={Factory} color={P.emerald} sparkline={model.m12.map(m => m.pcs)} />
          <Tile label="Energy" value={fmtA(cur.energyMJ)} unit="MJ" icon={Zap} color={P.amber} dev={kpiRows[0].dev} progress={cur.renewPct} sparkline={model.m12.map(m => m.energyMJ)} />
          <Tile label="GHG" value={fmtA(cur.ghg)} unit="tCO₂e" icon={Wind} color={P.blue} dev={model.rowOf('ghg').dev} sparkline={model.m12.map(m => m.ghg)} />
          <Tile label="Water" value={fmtA(cur.waterTotal)} unit="m³" icon={Droplets} color={P.cyan} dev={model.rowOf('water').dev} progress={cur.reusePct} sparkline={model.m12.map(m => m.waterTotal)} />
          <Tile label="Waste Recycled" value={fmt(cur.recPct, 1)} unit="%" icon={Recycle} color={P.rose} progress={cur.recPct} sparkline={model.m12.map(m => m.wasteRec)} />
          <Tile label="Legal Compliance" value={compSummary.legalPct === null ? '—' : fmt(compSummary.legalPct, 0)} unit="%" icon={ShieldCheck} color={P.violet} progress={compSummary.legalPct} />
          <Tile label="Manpower" value={hr.status === 'none' ? '—' : fmtA(hr.total)} icon={Users} color={P.cyan} sub={hr.status === 'none' ? 'Awaiting HR' : undefined} />
          <Tile label="Net Cost / Pcs" value={fmt(cost.perPcs, 2)} unit="TK" icon={Wallet} color={P.amber} dev={model.costDev} />
        </div>
        <ScoreCard />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6"><div className="xl:col-span-2"><TrendCard /></div><RadarCard /></div>
        <Section icon={<LayoutDashboard size={16} />} title="Department Health Scorecards" sub="0–100 • higher is healthier">
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {depts.map(([l, v, sub, na]) => (
              <div key={l} className="rounded-xl border border-gray-200 p-4" style={{ borderTop: `4px solid ${scoreTone(v)}` }}>
                <p className="text-xs font-bold text-gray-600">{l}</p>
                <p className="text-3xl font-black mt-1" style={{ color: scoreTone(v) }}>{v === null ? '—' : fmt(v, 0)}</p>
                <p className="text-[11px] text-gray-500 mt-1">{v === null ? na : sub}</p>
              </div>))}
          </div>
        </Section>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <Section icon={<Layers size={16} />} title="Cross-Pillar Correlations" sub="Pearson r across the 12 months of the selected year (|r| ≥ 0.7 = strong)">
            <DataTable head={['Driver', 'Outcome', 'r', 'Reading']} rows={model.corr.map(c => [c.a, c.b, c.r === null ? '—' : fmt(c.r, 2), c.r === null ? 'Not enough months' : Math.abs(c.r) >= 0.7 ? <Chip tone="info">Strong {c.r > 0 ? '+' : '−'}</Chip> : Math.abs(c.r) >= 0.4 ? <Chip tone="warn">Moderate</Chip> : <Chip tone="mute">Weak</Chip>])} />
          </Section>
          <CapCard />
        </div>
        <UnitCompare />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Section icon={<ShieldCheck size={16} />} title="Compliance Snapshot"><KV rows={[{ l: 'Legal in-compliance', v: compSummary.legalPct === null ? '—' : fmt(compSummary.legalPct, 1), u: '%' }, { l: 'Expiring soon', v: fmtA(compSummary.legal.soon) }, { l: 'Overdue / non-compliant', v: fmtA(compSummary.legal.overdue + compSummary.legal.non) }, { l: 'Higg FEM', v: compSummary.higg === null ? '—' : fmt(compSummary.higg, 1), u: '%' }]} /></Section>
          <Section icon={<Users size={16} />} title="Workforce Snapshot" badge={hrBadge()}><KV rows={[{ l: 'Manpower', v: fmtA(hr.total), u: 'persons' }, { l: 'Female share', v: fmt(hr.femalePct, 1), u: '%' }, { l: 'Turnover', v: fmt(hr.turnover, 2), u: '%' }, { l: 'LTIFR', v: fmt(hr.ltifr, 2) }]} /></Section>
          <Section icon={<Wallet size={16} />} title="Cost Snapshot"><KV rows={[{ l: 'Net utility cost', v: fmtA(cost.net), u: 'TK' }, { l: 'Per Pcs', v: fmt(cost.perPcs, 2), u: 'TK' }, { l: 'Per Kg', v: fmt(cost.perKg, 2), u: 'TK' }, { l: 'Scrap resale', v: fmtA(cost.scrap), u: 'TK' }]} /></Section>
        </div>
      </div>
    );
  };

  // ============================================================
  // RATES PANEL + FUTURE-READY DATA HOOKS
  // ============================================================
  const RatesPanel = () => {
    const rate = (k: keyof Params, l: string) => <Field key={k} label={l}><input className={inputCls} inputMode="decimal" value={String(params[k])} onChange={e => setParam(k, e.target.value)} /></Field>;
    return (
      <details className="bg-white rounded-xl border border-gray-200 shadow-sm print:hidden">
        <summary className="cursor-pointer px-5 py-3 text-sm font-bold text-gray-800">Rates, Factors & Plug-and-Play Data Hooks (HR / MCD)</summary>
        <div className="p-5 space-y-6 border-t border-gray-100">
          <div>
            <h4 className="text-xs font-bold text-gray-600 mb-2">Unit tariffs (৳ TK) — used only where inventory has no recorded BDT amount. Defaults are placeholders: set your actual rates.</h4>
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
              {rate('tGrid', 'Grid TK/kWh')}{rate('tNg', 'Natural gas TK/m³')}{rate('tDiesel', 'Diesel TK/L')}{rate('tOct', 'Octane TK/L')}{rate('tCng', 'CNG TK/m³')}{rate('tVehMaint', 'Vehicle maint. TK/month')}
              {rate('tWaterM3', 'Water TK/m³')}{rate('tEtpM3', 'ETP op. TK/m³')}{rate('tHazKg', 'Hazardous disposal TK/kg')}{rate('tNonHazKg', 'Non-haz disposal TK/kg')}{rate('tScrapKg', 'Scrap resale TK/kg')}
            </div>
          </div>
          <div>
            <h4 className="text-xs font-bold text-gray-600 mb-2">Estimation factors (editable)</h4>
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
              {rate('refGwp', 'Refrigerant GWP (if CO₂e not logged)')}{rate('landfillEf', 'Landfill kgCO₂e/kg')}{rate('incinEf', 'Incineration kgCO₂e/kg')}{rate('otherFuelNcv', 'Other-fuel NCV MJ/unit')}{rate('otherFuelEf', 'Other-fuel EF kgCO₂e/unit')}{rate('treeKgYr', 'Tree CO₂ kg/yr')}
            </div>
            <p className="text-[10px] text-gray-500 mt-2">Grid/NG/diesel/octane/CNG emission factors and NCVs come from Settings (settings/emission_factors, settings/ncv_factors).</p>
          </div>
          <div className="grid xl:grid-cols-2 gap-6">
            <div>
              <h4 className="text-xs font-bold text-gray-600 mb-1 flex items-center gap-2">HR preview (annual) {hrBadge()}</h4>
              <p className="text-[10px] text-gray-500 mb-2">Schema: <code>inventory_data/{'{unit}'}_{'{year}'}_hr</code> → <code>data.rows.Jan…Dec</code> with keys: {HR_FIELDS.map(f => f.k).join(', ')}. Preview is used only while no HR document exists; headcounts = average, others = yearly totals.</p>
              <div className="grid grid-cols-2 gap-2">{HR_FIELDS.map(f => <Field key={f.k} label={`${f.label} (${f.unit})`}><input className={inputCls} inputMode="decimal" value={hrPrev[f.k] ?? ''} onChange={e => setPrev('hr', f.k, e.target.value)} /></Field>)}</div>
            </div>
            <div>
              <h4 className="text-xs font-bold text-gray-600 mb-1 flex items-center gap-2">MCD preview (annual) {mcdBadge()}</h4>
              <p className="text-[10px] text-gray-500 mb-2">Schema: <code>inventory_data/{'{unit}'}_{'{year}'}_mcd</code> → <code>data.rows.Jan…Dec</code> with keys: {MCD_FIELDS.map(f => f.k).join(', ')}.</p>
              <div className="grid grid-cols-2 gap-2">{MCD_FIELDS.map(f => <Field key={f.k} label={`${f.label} (${f.unit})`}><input className={inputCls} inputMode="decimal" value={mcdPrev[f.k] ?? ''} onChange={e => setPrev('mcd', f.k, e.target.value)} /></Field>)}</div>
            </div>
          </div>
        </div>
      </details>
    );
  };

  // ============================================================
  // PRINT / PDF / EXCEL REPORT
  // ============================================================
  let brandLogo = '/epyllion-logo.png';
  try { brandLogo = localStorage.getItem('corporate_brand_logo') || brandLogo; } catch { /* default */ }
  const showSus = dash === 'sustainability' || dash === 'master';
  const showComp = dash === 'compliance' || dash === 'master';
  const showHr = dash === 'hr' || dash === 'master';
  const showCost = dash === 'cost' || dash === 'master';
  const printSignatories = resolveUnitSignatoryProfile(scope, 'Environment & Sustainability', selectedPrintProfileId);
  const doPrint = () => {
    const prev = document.title; document.title = ' ';
    const restore = () => { document.title = prev; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.setTimeout(() => window.print(), 60);
  };
  const doExcel = () => {
    const el = document.getElementById('sus-print-root');
    if (!el) return;
    const html = `<html><head><meta charset="utf-8"></head><body>${el.innerHTML}</body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `Executive_Summary_${isGroup ? 'Epyllion_Group' : scope}_${freq}_${year}.xls`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
  };
  const PrintReport = () => (
    <div id="sus-print-root" style={{ fontFamily: 'Arial, sans-serif', color: '#0f172a' }}>
      <table style={{ width: '100%', marginBottom: 12 }}><tbody><tr>
        <td style={{ width: 140, verticalAlign: 'top' }}><img src={brandLogo} alt="Epyllion" style={{ height: 52 }} /></td>
        <td style={{ verticalAlign: 'top' }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Sustainability & Executive Summary Report</div>
          <div style={{ fontSize: 12 }}>{dashLabel.replace(/^\d\.\s*/, '')}</div>
          <div style={{ fontSize: 11 }}>{scopeName} • {periodTxt} • Base year {baseYear} • Generated {new Date().toLocaleDateString('en-GB')}</div>
        </td></tr></tbody></table>
      <h3 style={{ fontSize: 13 }}>1. Executive Key Figures</h3>
      <PT head={['Metric', 'Value', 'Unit']} rows={[
        ['Total production', fmtA(cur.pcs), 'Pcs'], ['Total production', fmtA(cur.kg), 'Kg'], ['Total energy', fmtA(cur.energyMJ), 'MJ'], ['Total GHG (Scope 1+2+3)', fmtA(cur.ghg), 'tCO₂e'],
        ['Water withdrawal', fmtA(cur.waterTotal), 'm³'], ['Solid waste (recycled %)', `${fmtA(cur.wasteGen)} (${fmt(cur.recPct, 1)}%)`, 'kg'], ['Net utility cost', fmtA(cost.net), 'TK']]} />
      <h3 style={{ fontSize: 13 }}>Process-Wise Electricity Breakdown</h3>
      <PT head={['Process', 'Consumption (kWh)', 'Intensity (kWh/Pcs)']}
        rows={processAnalysis.items.map(item => [item.name, fmtA(item.kwh), cur.pcs > 0 ? fmt(item.kwh / cur.pcs, 5) : '—'])} />
      <PT head={['Meter coverage', 'Total process consumption', 'Accessories / trims', 'Accessory weight', 'Renewable fabrics', 'Certified fabrics', 'Conventional fabrics']}
        rows={[[processAnalysis.meterCoverage === null ? '—' : `${fmt(processAnalysis.meterCoverage, 1)}%`, fmtA(processAnalysis.totalKwh), fmtA(mcdAnalysis.accessoryPcs), fmtA(mcdAnalysis.accessoryKg), fmtA(mcdAnalysis.renewable), fmtA(mcdAnalysis.certified), fmtA(mcdAnalysis.conventional)]]} />
      {showSus && (<>
        <h3 style={{ fontSize: 13 }}>2. Baseline vs Target vs Actual (per {basis})</h3>
        <PT head={['KPI', 'Unit', `Baseline ${baseYear}`, 'LT Target', 'Target to date', 'Actual', 'Deviation %', 'Achievement %']}
          rows={kpiRows.map(r => [r.k.label, unitOf(r.k), fmtA(r.base), r.t ? `${fmtA(r.targetLT)} (−${fmt(r.t.ltPct, 1)}%)` : 'Target not set', fmtA(r.targetNow), fmtA(r.actual), fmtPct(r.dev), r.ach === null ? '—' : `${fmt(r.ach, 0)}%`])} />
        <h3 style={{ fontSize: 13 }}>Energy, GHG, Water, Waste & Chemical</h3>
        <PT head={['Parameter', 'Value', 'Unit']} rows={[
          ['Grid electricity', fmtA(cur.gridKwh), 'kWh'], ['Solar generation', fmtA(cur.solarKwh), 'kWh'], ['Natural gas', fmtA(cur.ngM3), 'm³'], ['Diesel (generator + boiler)', fmtA(cur.dieselGenL + cur.dieselBoilerL), 'L'], ['Renewable share', fmt(cur.renewPct, 1), '%'],
          ['Scope 1', fmtA(cur.s1), 'tCO₂e'], ['Scope 2', fmtA(cur.s2), 'tCO₂e'], ['Scope 3 (est.)', fmtA(cur.s3), 'tCO₂e'],
          ['Wastewater generated / ETP treated', `${fmtA(cur.wwGen)} / ${fmtA(cur.etpTreated)}`, 'm³'], ['Water reuse rate', fmt(cur.reusePct, 1), '%'],
          ['Hazardous / non-hazardous waste', `${fmtA(cur.haz)} / ${fmtA(cur.nonHaz)}`, 'kg'], ['Recycled & reused', fmt(cur.recPct, 1), '%'],
          ['Chemicals used', fmtA(cur.chemKg), 'kg'], ['ZDHC / MRSL conformance', model.zdhcConf === null ? '—' : fmt(model.zdhcConf, 1), '%']]} />
        <h3 style={{ fontSize: 13 }}>CAP / Improvement Plan Progress</h3>
        <PT head={['Total actions', 'Implemented', 'Continuous', 'In progress / partial', 'Not implemented', 'Implemented %']}
          rows={[[cap.total, cap.implemented, cap.continuous, cap.progress + cap.partial, cap.non, cap.implPct === null ? '—' : `${fmt(cap.implPct, 0)}%`]]} />
      </>)}
      {showComp && (<>
        <h3 style={{ fontSize: 13 }}>Compliance & Legal</h3>
        <PT head={['Parameter', 'Value']} rows={[
          ['Total legal requirements', compSummary.legal.total], ['In-compliance %', compSummary.legalPct === null ? '—' : fmt(compSummary.legalPct, 1)], ['Expiring soon', compSummary.legal.soon],
          ['Overdue / non-compliant', compSummary.legal.overdue + compSummary.legal.non], ['Higg FEM score %', compSummary.higg === null ? '—' : fmt(compSummary.higg, 1)],
          ['Chemical / SDS expiry alerts', model.chemAgg.expiring], ['NC closed / open', `${compSummary.ncClosed} / ${compSummary.ncOpen}`]]} />
      </>)}
      {showHr && (<>
        <h3 style={{ fontSize: 13 }}>Human Resource {hr.status === 'none' ? '(Awaiting HR Module Sync)' : hr.status === 'preview' ? '(manual preview)' : ''}</h3>
        <PT head={['Parameter', 'Value']} rows={[
          ['Total manpower', fmtA(hr.total)], ['Male / Female', `${fmtA(hr.male)} / ${fmtA(hr.female)}`], ['New joiners', fmtA(hr.joiners)], ['Turnover %', fmt(hr.turnover, 2)], ['Absenteeism %', fmt(hr.absRate, 2)],
          ['Training hrs / worker', fmt(hr.trPerWorker, 2)], ['LTIFR (per 1M hrs)', fmt(hr.ltifr, 2)], ['First-aid cases', fmtA(hr.fa)], ['Gate-pass events / avg minutes', `${fmtA(hr.gp)} / ${fmt(hr.gpAvg, 1)}`]]} />
      </>)}
      {showCost && (<>
        <h3 style={{ fontSize: 13 }}>Administrative & Utility Cost (৳ TK)</h3>
        <PT head={['Cost head', 'Amount (TK)']} rows={[
          ['Electricity (grid)', fmtA(cost.elec)], ['Natural gas', fmtA(cost.ng)], ['Diesel & generator fuel', fmtA(cost.diesel)], ['Vehicle fuel, maintenance & transport', fmtA(cost.veh)],
          ['Water & ETP', fmtA(cost.water)], ['Waste disposal', fmtA(cost.wasteDisp)], ['Scrap / jhut / carton resale (+)', fmtA(cost.scrap)], ['Net utility cost', fmtA(cost.net)],
          ['Cost per Pcs (TK)', fmt(cost.perPcs, 2)], ['Cost per Kg (TK)', fmt(cost.perKg, 2)], ['Solar savings (avoided)', fmtA(cost.solarSave)]]} />
      </>)}
      <table style={{ width: '100%', marginTop: 40 }}><tbody><tr>
        {([
          ['Prepared By', printSignatories.preparedBy],
          ['Checked By', printSignatories.checkedBy],
          ['Approved By', printSignatories.approvedBy],
        ] as const).map(([label, person]) => <td key={label} style={{ width: '33%', textAlign: 'center', paddingTop: 12 }}>
          {person.signatureUrl && <img src={person.signatureUrl} alt="" style={{ display: 'block', maxHeight: 40, maxWidth: 130, objectFit: 'contain', margin: '0 auto 4px' }} />}
          <div style={{ borderTop: '1px solid #0f172a', margin: '0 18px', paddingTop: 4, fontSize: 11 }}>{label}<br />{person.name}<br /><span style={{ fontSize: 9, color: '#64748b' }}>{person.designation} / Date</span></div>
        </td>)}
      </tr></tbody></table>
    </div>
  );

  // ============================================================
  // RENDER
  // ============================================================
  const weeks = weekFractions(year, month).length;
  return (
    <div className="space-y-6">
      <style>{`#sus-print-root{display:none}
@media print{body *{visibility:hidden!important}#sus-print-root,#sus-print-root *{visibility:visible!important}
#sus-print-root{display:block!important;position:absolute;left:0;top:0;width:100%;padding:8px}@page{size:A4;margin:12mm}}`}</style>

      {/* EXECUTIVE CONTROL BAR */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 mb-1"><BarChart3 size={14} /> Executive Analytics Hub • GRI • Higg FEM 4.0 • SBTi • ZDHC • ISO 14001/45001</div>
            <h2 className="text-2xl font-bold text-gray-800">Sustainability & Executive Summary Dashboard</h2>
            <p className="text-sm text-gray-500 mt-1">{isGroup ? GROUP_LABEL : `${unitFullName && selectedUnit === scope ? unitFullName : UNIT_NAMES[scope]} (${scope})`} • {periodTxt}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-100 text-[11px] font-bold text-emerald-700">
              <span className={`w-2 h-2 rounded-full bg-emerald-500 ${loading ? 'animate-pulse' : ''}`} />{loading ? 'Syncing…' : `Live • ${model.reporting}/${scopeUnits.length} units with data${syncedAt ? ` • ${syncedAt.toLocaleTimeString()}` : ''}`}
            </span>
            <button onClick={refresh} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50"><RefreshCw size={13} />Refresh</button>
            <button onClick={doPrint} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"><Printer size={13} />Print / PDF</button>
            <button onClick={doExcel} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-900"><FileSpreadsheet size={13} />Excel</button>
            {!isGroup && printProfiles.length > 0 && (
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600">
                Print signatories
                <select value={selectedPrintProfileId || resolveUnitSignatoryProfile(scope, 'Environment & Sustainability').id}
                  onChange={e => setSelectedPrintProfileId(e.target.value)} className={selectCls}>
                  {printProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3 items-end">
          <div className="col-span-2"><Field label="Unit Scope"><select className={selectCls} value={scope} onChange={e => setScope(e.target.value)}>
            <option value={GROUP_KEY}>{GROUP_LABEL}</option>{FACTORIES.map(u => <option key={u} value={u}>{u} — {UNIT_NAMES[u]}</option>)}</select></Field></div>
          <div className="col-span-2"><Field label="Dashboard"><select className={selectCls} value={dash} onChange={e => setDash(e.target.value as DashId)}>{DASHBOARDS.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</select></Field></div>
          <div className="col-span-2"><Field label="Time Period / Frequency"><select className={selectCls} value={freq} onChange={e => setFreq(e.target.value as Freq)}>{FREQS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select></Field></div>
          <Field label="Year"><select className={selectCls} value={year} onChange={e => setYear(Number(e.target.value))}>{YEARS.map(y => <option key={y} value={y}>{y}</option>)}</select></Field>
          <Field label="Base Year"><select className={selectCls} value={baseYear} onChange={e => setBaseYear(Number(e.target.value))}>{YEARS.filter(y => y < year).concat(YEARS.includes(baseYear) && baseYear >= year ? [baseYear] : []).map(y => <option key={y} value={y}>{y}</option>)}</select></Field>
          {(freq === 'weekly' || freq === 'monthly') && <Field label="Month"><select className={selectCls} value={month} onChange={e => { setMonth(Number(e.target.value)); setWeek(0); }}>{MONTHS_FULL.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></Field>}
          {freq === 'weekly' && <Field label="Week"><select className={selectCls} value={Math.min(week, weeks - 1)} onChange={e => setWeek(Number(e.target.value))}>{Array.from({ length: weeks }, (_, i) => <option key={i} value={i}>Week {i + 1}</option>)}</select></Field>}
          {freq === 'semi' && <Field label="Half"><select className={selectCls} value={half} onChange={e => setHalf(Number(e.target.value))}><option value={0}>H1 (Jan–Jun)</option><option value={1}>H2 (Jul–Dec)</option></select></Field>}
          <Field label="Intensity basis"><div className="flex rounded-lg border border-gray-300 overflow-hidden">{(['Pcs', 'Kg', 'SAM'] as Basis[]).map(b => <button key={b} onClick={() => setBasis(b)} className={`flex-1 px-3 py-2 text-sm font-semibold ${basis === b ? 'bg-emerald-600 text-white' : 'bg-white text-gray-600'}`}>per {b}</button>)}</div></Field>
          <Field label="Production denominator source">
            <select className={selectCls} value={productionSource} onChange={e => setProductionSource(e.target.value as 'shipment' | 'floor')}>
              <option value="shipment">Production (Shipment)</option>
              <option value="floor">Actual Production (Floor)</option>
            </select>
          </Field>
        </div>
        {freq === 'weekly' && <p className="text-[10px] text-gray-500 mt-2 flex items-center gap-1"><Info size={11} />Inventory modules record monthly totals; weekly figures are the month pro-rated by days in the week.</p>}
      </div>

      {dash === 'sustainability' && viewSustain()}
      {dash === 'compliance' && viewCompliance()}
      {dash === 'hr' && viewHr()}
      {dash === 'cost' && viewCost()}
      {dash === 'master' && viewMaster()}
      {RatesPanel()}
      {PrintReport()}
    </div>
  );
};

export default SustainabilitySummary;