import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Leaf, LogOut, Users, Settings, BarChart3, Zap, Flame, Factory,
  FileSpreadsheet, Save, X, Check, AlertCircle, Menu, Eye, EyeOff, Shield, Plus,
  ChevronDown, ChevronRight, Box, TrendingUp, Target, Globe, FileCheck, Scale, FolderOpen,
  Home, Droplets, Recycle, Cloud, Fuel, Sun, Cog, Wind, Snowflake, FlaskConical, Truck,
  Trash2, Waves, Boxes, ClipboardList, Building2, Clock, LayoutGrid, SlidersHorizontal,
  Activity, Layers, ShieldCheck, RefreshCw, ArrowUpRight, ArrowDownRight
} from 'lucide-react';
import InventoryManagement from './modules/InventoryManagement';
import SettingsPanel, { THEMES } from './modules/SettingsPanel';
import FactoryProfile from './modules/FactoryProfile';
import KpiManagement from './modules/KpiManagement';
import BaselineTargetEvaluation from './modules/BaselineTargetEvaluation';
import LongTermStrategy from './modules/LongTermStrategy';
import LicensePermitTracking from './modules/LicensePermitTracking';
import LegalRequirementMonitoring from './modules/LegalRequirementMonitoring';
import SustainabilitySummary from './modules/SustainabilitySummary';
import McdDataManagement from './modules/McdDataManagement';
import HumanResource from './modules/HumanResource';
import DocumentsModule from './modules/DocumentsModule';
import CustomExcelExport from './modules/CustomExcelExport';
import {
  auth,
  firestoreRequest,
  logFirestoreWrite,
  provisioningAuth,
  setFirestoreAuditContext,
} from './services/firestoreAuthClient';
type ThemeKey = string;

// ============================================================
// FIRESTORE REST API (authenticated through the shared client)
// ============================================================
const toFSValue = (v: any): any => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFSValue) } };
  if (typeof v === 'object') {
    const fields: any = {};
    Object.keys(v).forEach(k => { fields[k] = toFSValue(v[k]); });
    return { mapValue: { fields } };
  }
  return { nullValue: null };
};

const fromFSValue = (fv: any): any => {
  if (!fv) return null;
  if ('stringValue' in fv) return fv.stringValue;
  if ('integerValue' in fv) return parseInt(fv.integerValue, 10);
  if ('doubleValue' in fv) return fv.doubleValue;
  if ('booleanValue' in fv) return fv.booleanValue;
  if ('nullValue' in fv) return null;
  if ('arrayValue' in fv) return (fv.arrayValue.values || []).map(fromFSValue);
  if ('mapValue' in fv) return fromFSFields(fv.mapValue.fields || {});
  return null;
};

const fromFSFields = (fields: any): any => {
  const o: any = {};
  Object.keys(fields || {}).forEach(k => { o[k] = fromFSValue(fields[k]); });
  return o;
};

const toFSFields = (obj: any): any => {
  const fields: any = {};
  Object.keys(obj || {}).forEach(k => { fields[k] = toFSValue(obj[k]); });
  return fields;
};

const restGet = async (path: string) => {
  const r = await firestoreRequest(path);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GET ${path} failed: ${r.status}`);
  const json = await r.json();
  return { id: json.name?.split('/').pop(), ...fromFSFields(json.fields || {}) };
};

const restList = async (collectionId: string) => {
  const docs: any[] = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({ pageSize: '1000' });
    if (pageToken) params.set('pageToken', pageToken);
    const r = await firestoreRequest(`${collectionId}?${params}`);
    if (!r.ok) {
      if (r.status === 404) return [];
      throw new Error(`LIST ${collectionId} failed: ${r.status}`);
    }
    const json = await r.json();
    docs.push(...(json.documents || []).map((d: any) => ({ id: d.name?.split('/').pop(), ...fromFSFields(d.fields || {}) })));
    pageToken = json.nextPageToken || '';
  } while (pageToken);
  return docs;
};

const restListCollectionIds = async (parentPath = ''): Promise<string[]> => {
  const collectionIds: string[] = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams();
    if (pageToken) params.set('pageToken', pageToken);
    const path = `${parentPath ? `/${parentPath}` : ''}:listCollectionIds${params.toString() ? `?${params}` : ''}`;
    const r = await firestoreRequest(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageSize: 1000, pageToken: pageToken || undefined }),
    });
    if (!r.ok) throw new Error(`LIST COLLECTIONS failed: ${r.status} ${await r.text()}`);
    const json = await r.json();
    collectionIds.push(...(json.collectionIds || []));
    pageToken = json.nextPageToken || '';
  } while (pageToken);
  return collectionIds;
};

const restExportAllDocuments = async (): Promise<{ collection: string; id: string; data: any }[]> => {
  const exported: { collection: string; id: string; data: any }[] = [];
  const pendingCollections = await restListCollectionIds();
  while (pendingCollections.length) {
    const collection = pendingCollections.shift()!;
    const documents = await restList(collection);
    for (const document of documents) {
      const { id, ...data } = document;
      exported.push({ collection, id: String(id || ''), data });
      pendingCollections.push(...(await restListCollectionIds(`${collection}/${id}`)));
    }
  }
  return exported;
};

const restSet = async (collectionId: string, docId: string, data: any) => {
  const r = await firestoreRequest(`${collectionId}/${docId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFSFields(data) }),
  });
  if (!r.ok) throw new Error(`SET failed: ${r.status} ${await r.text()}`);
  await logWriteWithNotification(collectionId, data);
  return true;
};

const restPatch = async (collectionId: string, docId: string, data: any) => {
  const mask = Object.keys(data).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const r = await firestoreRequest(`${collectionId}/${docId}?${mask}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFSFields(data) }),
  });
  if (!r.ok) throw new Error(`PATCH failed: ${r.status} ${await r.text()}`);
  await logWriteWithNotification(collectionId, data);
  return true;
};

const logWriteWithNotification = async (collectionId: string, data: Record<string, unknown>) => {
  try {
    await logFirestoreWrite(collectionId, data);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Failed to write Firestore audit log after a successful save.', error);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('portal-audit-error', { detail: message }));
    }
  }
};

const restQuery = async (collectionId: string, filters: { field: string; value: string }[]) => {
  const r = await firestoreRequest(':runQuery', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: filters.map(f => ({
              fieldFilter: {
                field: { fieldPath: f.field },
                op: 'EQUAL',
                value: { stringValue: f.value },
              },
            })),
          },
        },
      },
    }),
  });
  if (!r.ok) throw new Error(`QUERY failed: ${r.status} ${await r.text()}`);
  const json = await r.json();
  const results: any[] = [];
  (json || []).forEach((row: any) => {
    if (row.document) {
      results.push({ id: row.document.name?.split('/').pop(), ...fromFSFields(row.document.fields || {}) });
    }
  });
  return results;
};

// ============================================================
// TYPES & CONSTANTS
// ============================================================
type Role = 'super_admin' | 'editor' | 'viewer';
type UserStatus = 'pending' | 'approved' | 'rejected';
interface UserRecord {
  id?: string;
  email: string;
  password?: string;
  full_name: string;
  role: Role;
  status: UserStatus;
  allowedModules: string[];
  allowedUnits: string[];
}

// Backward-compatible permission aliases (old module ids -> restructured ids)
const LEGACY_PERMISSION_MAP: Record<string, string[]> = {
  mcd_data_management: ['esg_data_management'],
  mcd_fabrics: ['esg_mcd_data'],
  mcd_accessories: ['esg_mcd_data'],
  legal_requirement: ['license_permit'],
  lp_social: ['lp_tracking'],
  lp_environment: ['lp_tracking'],
  human_resource: ['esg_human_resource'],
  hr_total_manpower: ['esg_human_resource'],
};

const normalizeUser = (raw: any): UserRecord => {
  const safeRaw = { ...(raw || {}) };
  delete safeRaw.password;
  const storedModules: string[] = Array.isArray(raw?.allowedModules) ? raw.allowedModules
    : Array.isArray(raw?.allowed_modules) ? raw.allowed_modules : [];
  const allowedModules: string[] = Array.from(new Set(
    storedModules.flatMap((id: string) => [id, ...(LEGACY_PERMISSION_MAP[id] || [])]),
  ));
  const allowedUnits = Array.isArray(raw?.allowedUnits) ? raw.allowedUnits
    : Array.isArray(raw?.allowed_factories) ? raw.allowed_factories : [];
  return {
    ...safeRaw,
    role: raw?.role === 'super_admin' ? 'super_admin' : raw?.role === 'editor' || raw?.role === 'entry_user' ? 'editor' : 'viewer',
    status: raw?.role === 'super_admin' || raw?.status === 'active' || raw?.status === 'approved'
      ? 'approved'
      : raw?.status === 'pending' ? 'pending' : raw?.status === 'rejected' ? 'rejected' : 'approved',
    allowedModules: allowedModules.filter((id: unknown) =>
      id === 'dashboard' || MODULE_PERMISSION_OPTIONS.some(option => option.id === id)),
    allowedUnits: allowedUnits.filter((unit: unknown) => typeof unit === 'string' && FACTORIES.includes(unit)),
  };
};

interface EmissionFactors { grid_electricity: number; natural_gas: number; diesel: number; petrol_octane: number; cng: number; }
interface EnergyRow {
  month: string; pe_meter1_offpeak: number; pe_meter1_peak: number; pe_meter1_flat: number;
  pe_meter2_offpeak: number; pe_meter2_peak: number; pe_meter2_flat: number;
  pe_total_bdt: number; pe_domestic_kwh: number; pe_production_kwh: number;
  solar_meter1_kwh: number; solar_meter2_kwh: number; gen1_kwh: number; gen2_kwh: number;
  ng_meter1_m3: number; ng_meter2_m3: number; ng_total_bdt: number;
  diesel_gen1_l: number; diesel_gen2_l: number; diesel_boiler_l: number; diesel_total_bdt: number;
  vehicle_diesel_l: number; vehicle_cng_m3: number; vehicle_octane_l: number;
}
interface ProductionRow {
  month: string; man_power: number; working_days: number; available_hour: number;
  produce_hour: number; total_npt_hour: number; average_smv: number;
  prod_pcs_stst: number; prod_pcs_ca: number; prod_pcs_ms: number; prod_pcs_varner: number;
  prod_pcs_next: number; prod_pcs_fenatech: number; prod_pcs_4f: number; total_production_kg: number;
}

const FACTORIES = ['EKWL', 'DKL', 'DDL', 'EKWL-HW', 'ESL', 'ESL-Extention', 'EFL', 'EKL', 'EPL', 'EWL'];

const UNIT_DIRECTORY: Record<string, string> = {
  'EKWL': 'Epyllion Knitwears Ltd.',
  'DKL': 'Dekko Knitwears Ltd.',
  'DDL': 'Dazzling Dresses Ltd.',
  'EKWL-HW': 'Epyllion Knitwears Ltd. (HW)',
  'ESL': 'Epyllion Style Ltd.',
  'ESL-Extention': 'Epyllion Style Ltd.(Extention)',
  'EFL': 'Epyllion Fabrics Ltd.',
  'EKL': 'Epyllion Knitex Ltd.',
  'EPL': 'Epyllion Limited.',
  'EWL': 'Epyllion Washing Ltd.',
  'Epyllion Group': 'Epyllion Group (Corporate Consolidated - All 10 Units)',
};

// Corporate Head Office consolidated pseudo-unit (aggregates all FACTORIES)
const GROUP_UNIT = 'Epyllion Group';
const GROUP_ALLOWED_MODULES = ['dashboard', 'user_management', 'settings'];

// Backward-compatible alias used by all module props
const UNIT_FULL_NAMES = UNIT_DIRECTORY;

const YEARS = [2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const DEFAULT_FACTORS: EmissionFactors = { grid_electricity: 0.62, natural_gas: 2.02, diesel: 2.68, petrol_octane: 2.31, cng: 2.02 };

// Net Calorific Value defaults (MJ per unit). Overridden by Settings year-wise NCV factors when found.
const DEFAULT_NCV: EmissionFactors = { grid_electricity: 3.6, natural_gas: 38.3, diesel: 36.0, petrol_octane: 32.0, cng: 38.3 };

const P_E_FIELDS: { key: keyof EnergyRow; label: string }[] = [
  { key:'pe_meter1_offpeak', label:'PE M1 Off (kWh)' }, { key:'pe_meter1_peak', label:'PE M1 Peak (kWh)' },
  { key:'pe_meter1_flat', label:'PE M1 Flat (kWh)' }, { key:'pe_meter2_offpeak', label:'PE M2 Off (kWh)' },
  { key:'pe_meter2_peak', label:'PE M2 Peak (kWh)' }, { key:'pe_meter2_flat', label:'PE M2 Flat (kWh)' },
  { key:'pe_total_bdt', label:'PE Total (BDT)' }, { key:'pe_domestic_kwh', label:'PE Domestic (kWh)' },
  { key:'pe_production_kwh', label:'PE Production (kWh)' }, { key:'solar_meter1_kwh', label:'Solar M1 (kWh)' },
  { key:'solar_meter2_kwh', label:'Solar M2 (kWh)' }, { key:'gen1_kwh', label:'Gen1 (kWh)' },
  { key:'gen2_kwh', label:'Gen2 (kWh)' },
];
const NG_FIELDS: { key: keyof EnergyRow; label: string }[] = [
  { key:'ng_meter1_m3', label:'NG M1 (m³)' }, { key:'ng_meter2_m3', label:'NG M2 (m³)' },
  { key:'ng_total_bdt', label:'NG Total (BDT)' }, { key:'diesel_gen1_l', label:'Diesel Gen1 (L)' },
  { key:'diesel_gen2_l', label:'Diesel Gen2 (L)' }, { key:'diesel_boiler_l', label:'Diesel Boiler (L)' },
  { key:'diesel_total_bdt', label:'Diesel Total (BDT)' }, { key:'vehicle_diesel_l', label:'Veh Diesel (L)' },
  { key:'vehicle_cng_m3', label:'Veh CNG (m³)' }, { key:'vehicle_octane_l', label:'Veh Octane (L)' },
];
const PROD_FIELDS: { key: keyof ProductionRow; label: string }[] = [
  { key:'man_power', label:'Man Power' }, { key:'working_days', label:'Working Days' },
  { key:'available_hour', label:'Available Hour' }, { key:'produce_hour', label:'Produce Hour' },
  { key:'total_npt_hour', label:'Total NPT Hour' }, { key:'average_smv', label:'Avg SMV' },
  { key:'prod_pcs_stst', label:'Pcs STST' }, { key:'prod_pcs_ca', label:'Pcs CA' },
  { key:'prod_pcs_ms', label:'Pcs MS' }, { key:'prod_pcs_varner', label:'Pcs Varner' },
  { key:'prod_pcs_next', label:'Pcs Next' }, { key:'prod_pcs_fenatech', label:'Pcs Fenatech' },
  { key:'prod_pcs_4f', label:'Pcs 4F' }, { key:'total_production_kg', label:'Total Prod (kg)' },
];

// Updated Modules array
const MODULES = [
  {
    id: 'factory_profile',
    label: 'Factory Profile',
    icon: Factory,
    subModules: [
      { id: 'fp_basic_info', label: 'Basic Information' },
      { id: 'fp_premises', label: 'Factory Premises' },
      { id: 'fp_working_hour', label: 'Working Hour & Payment System' },
      { id: 'fp_floor_glance', label: 'Floor At a Glance' },
      { id: 'fp_machinery_list', label: 'Machinery List' },
    ],
  },
  {
    id: 'inventory_mgmt',
    label: 'Inventory Management',
    icon: Box,
    subModules: [
      { id: 'inv_production_operations', label: 'Production & Operations' },
      { id: 'inv_electricity_solar', label: 'Purchase Electricity & Solar' },
      { id: 'inv_fuel_vehicles', label: 'Natural Gas, Diesel, Vehicles' },
      { id: 'inv_steam_boiler', label: 'Boiler & Generator' },
      { id: 'inv_water_withdrawal', label: 'Water Withdrawal' },
      { id: 'inv_wastewater_etp', label: 'Wastewater & ETP' },
      { id: 'inv_solid_waste', label: 'Waste Management' },
      { id: 'inv_air_emission', label: 'Air Emission & Stack Monitoring' },
      { id: 'inv_refrigerant', label: 'Refrigerant & ODS' },
      { id: 'inv_chemical', label: 'Chemical Inventory & ZDHC' },
      { id: 'inv_transport', label: 'Employee Commuting & Logistics' },
      { id: 'inv_ghg_summary', label: 'GHG Emission Summary (Scope 1, 2, 3)' },
    ],
  },
  {
    id: 'kpi_mgmt',
    label: 'KPI Management',
    icon: TrendingUp,
    subModules: [
      { id: 'kpi_normalized', label: 'Normalized' },
      { id: 'kpi_absolute', label: 'Absolute' },
    ],
  },
  {
    id: 'baseline_target',
    label: 'Baseline, Target, Evaluation',
    icon: Target,
    subModules: [
      { id: 'bte_normalized', label: 'Normalized' },
      { id: 'bte_absolute', label: 'Absolute' },
    ],
  },
  {
    id: 'long_term_strategy',
    label: 'Long Term Strategy',
    icon: Target,
    subModules: [{ id: 'lts_main', label: 'Strategy Overview' }],
  },
  {
    id: 'license_permit',
    label: 'License & Permit',
    icon: FileCheck,
    subModules: [
      { id: 'lp_tracking', label: 'License & Permit Tracking' },
      { id: 'legal_main', label: 'Legal Requirement Monitoring' },
    ],
  },
  {
    id: 'sustainability_summary',
    label: 'Sustainability Summary',
    icon: TrendingUp,
    subModules: [{ id: 'sus_summary_main', label: 'Executive Dashboard' }],
  },
  {
    id: 'esg_data_management',
    label: 'ESG Data Management',
    icon: Globe,
    subModules: [
      { id: 'esg_social_compliance', label: 'Social Compliance' },
      { id: 'esg_fire_safety', label: 'Fire, Health & Safety' },
      { id: 'esg_human_resource', label: 'Human Resource' },
      { id: 'esg_administrative', label: 'Administrative' },
      { id: 'esg_mcd_data', label: 'MCD Data' },
    ],
  },
  {
    id: 'human_resource',
    label: 'Human Resource',
    icon: Users,
    subModules: [
      { id: 'hr_total_manpower', label: 'Total Manpower' },
      { id: 'hr_work_station', label: 'Work Station' },
      { id: 'hr_summary', label: 'Summary' },
      { id: 'hr_gate_pass', label: 'Gate pass Report' },
    ],
  },
  {
    id: 'documents',
    label: 'Documents',
    icon: FolderOpen,
    subModules: [
      { id: 'doc_hr', label: 'HR' },
      { id: 'doc_admin', label: 'Admin' },
      { id: 'doc_social', label: 'Social' },
      { id: 'doc_environment', label: 'Environment' },
      { id: 'doc_fire_safety', label: 'Fire, Health & Safety' },
    ],
  },
];

const MODULE_PERMISSION_OPTIONS = [
  ...MODULES.flatMap(module => [
    { id: module.id, label: module.label },
    ...module.subModules.map(subModule => ({ id: subModule.id, label: `${module.label} / ${subModule.label}` })),
  ]),
  { id: 'excel_export', label: 'Custom Excel Export' },
  { id: 'settings', label: 'Settings' },
];

// ============================================================
// HELPERS
// ============================================================
const n = (v: any): number => { const x = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : parseFloat(v); return isNaN(x) ? 0 : x; };
const fmt = (v: number, d = 2): string => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const safeParse = (s: string | null): any => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
const ssGet = (k: string): string | null => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssSet = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch {} };

const emptyEnergyRow = (month: string): EnergyRow => ({
  month, pe_meter1_offpeak:0, pe_meter1_peak:0, pe_meter1_flat:0, pe_meter2_offpeak:0, pe_meter2_peak:0, pe_meter2_flat:0,
  pe_total_bdt:0, pe_domestic_kwh:0, pe_production_kwh:0, solar_meter1_kwh:0, solar_meter2_kwh:0, gen1_kwh:0, gen2_kwh:0,
  ng_meter1_m3:0, ng_meter2_m3:0, ng_total_bdt:0, diesel_gen1_l:0, diesel_gen2_l:0, diesel_boiler_l:0, diesel_total_bdt:0,
  vehicle_diesel_l:0, vehicle_cng_m3:0, vehicle_octane_l:0,
});
const emptyProdRow = (month: string): ProductionRow => ({
  month, man_power:0, working_days:0, available_hour:0, produce_hour:0, total_npt_hour:0, average_smv:0,
  prod_pcs_stst:0, prod_pcs_ca:0, prod_pcs_ms:0, prod_pcs_varner:0, prod_pcs_next:0, prod_pcs_fenatech:0, prod_pcs_4f:0, total_production_kg:0,
});

const rowTotalPE = (r: EnergyRow) => {
  const meter1Split = n(r.pe_meter1_offpeak) + n(r.pe_meter1_peak);
  const meter2Split = n(r.pe_meter2_offpeak) + n(r.pe_meter2_peak);
  // Flat is derived from the split readings; use it only for legacy flat-only records.
  return (meter1Split || n(r.pe_meter1_flat)) + (meter2Split || n(r.pe_meter2_flat));
};
const rowTotalNG = (r: EnergyRow) => n(r.ng_meter1_m3)+n(r.ng_meter2_m3);
const rowTotalDiesel = (r: EnergyRow) => n(r.diesel_gen1_l)+n(r.diesel_gen2_l)+n(r.diesel_boiler_l);
const rowTotalProductionPcs = (r: ProductionRow) => n(r.prod_pcs_stst)+n(r.prod_pcs_ca)+n(r.prod_pcs_ms)+n(r.prod_pcs_varner)+n(r.prod_pcs_next)+n(r.prod_pcs_fenatech)+n(r.prod_pcs_4f);
const rowEfficiency = (r: ProductionRow) => {
  const avail = n(r.man_power)*n(r.working_days)*n(r.available_hour);
  const prod = n(r.man_power)*n(r.working_days)*n(r.produce_hour);
  return avail > 0 ? (prod/avail)*100 : 0;
};

const buildCSV = (headers: string[], rows: (string | number)[][]): string => {
  const esc = (v: any) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(',')];
  rows.forEach(r => lines.push(r.map(esc).join(',')));
  return '\uFEFF' + lines.join('\r\n');
};
const downloadCSV = (filename: string, csv: string) => {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
};

// ---------- Dashboard data engine (Firestore `inventory_data` + localStorage fallbacks) ----------
// Inventory modules auto-save to Firestore `inventory_data/{unit}_{year}_{moduleId}` ({ unit, year, moduleId, data }) and
// mirror a draft to localStorage. The dashboard reads those documents, normalises any stored shape into flat rows,
// buckets them by inventory category and derives every KPI from the same base quantities (so Group = true weighted sum).
const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object';
const NOISE = /bdt|cost|price|taka|percent|%|ratio|(^|[_\s-])rate($|[_\s-])|_rate|rate_/i;

// Flattens {rows:{Jan:{}}}, [{}], {Jan:{}}, {sections:[...]} or a flat object into an array of row objects.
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

const sumFields = (rows: any[], include: RegExp, exclude?: RegExp): number =>
  rows.reduce((s, r) => s + Object.keys(r || {}).reduce(
    (a, k) => (include.test(k) && !(exclude && exclude.test(k)) ? a + n(r[k]) : a), 0), 0);

const isTotalRow = (r: any) => ['month', 'label', 'name', 'particulars', 'period', 'row']
  .some(k => typeof r?.[k] === 'string' && /^\s*(grand\s*)?(total|sum|average|avg)\b/i.test(r[k]));
const monthIndexOf = (r: any): number => {
  const raw = r?.month ?? r?.Month ?? r?.period ?? '';
  if (typeof raw === 'number' && raw >= 1 && raw <= 12) return raw - 1;
  const m = String(raw).trim().match(MONTH_RE);
  return m ? MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase()) : -1;
};

type InvCat = 'elec' | 'fuel' | 'prod' | 'water' | 'ww' | 'waste';
const INV_CATS: InvCat[] = ['elec', 'fuel', 'prod', 'water', 'ww', 'waste'];
const INV_CAT_MODULE_IDS: Record<InvCat, string> = {
  elec: 'inv_electricity_solar', fuel: 'inv_fuel_vehicles', prod: 'inv_production_operations',
  water: 'inv_water_withdrawal', ww: 'inv_wastewater_etp', waste: 'inv_solid_waste',
};
const classifyModule = (id: string): InvCat | null => {
  const s = String(id || '').toLowerCase();
  if (/waste.?water|etp/.test(s)) return 'ww';
  if (/solid|waste/.test(s)) return 'waste';
  if (/water/.test(s)) return 'water';
  if (/electric|solar/.test(s)) return 'elec';
  if (/fuel|vehicle|natural|diesel|\bgas\b/.test(s)) return 'fuel';
  if (/production/.test(s)) return 'prod';
  return null;
};

// Base quantities (absolute). Every KPI is derived from these, which is what makes Group consolidation exact.
const COMP_KEYS = ['pe', 'solar', 'gen', 'ng', 'diesel', 'vDiesel', 'vCng', 'vOct', 'water', 'wwRec', 'haz', 'nonHaz', 'wasteRec', 'wasteGen', 'pcs', 'kg'] as const;
type CompKey = typeof COMP_KEYS[number];
type Comp = Record<CompKey, number>;
const emptyComp = (): Comp => COMP_KEYS.reduce((o, k) => { o[k] = 0; return o; }, {} as Comp);
const addComp = (t: Comp, p: Partial<Comp>) => { (Object.keys(p) as CompKey[]).forEach(k => { t[k] += p[k] || 0; }); };
const sumComps = (list: Comp[]): Comp => { const t = emptyComp(); list.forEach(c => COMP_KEYS.forEach(k => { t[k] += c[k]; })); return t; };
const hasActivity = (c: Comp) => COMP_KEYS.some(k => c[k] > 0);

const elecComp = (r: any): Partial<Comp> => ({
  pe: rowTotalPE(r) || sumFields([r], /(purchas|grid|^pe_|electric).*kwh/i, /solar|gen|bdt|cost|domestic|production|total|rate/i) || (n(r.pe_domestic_kwh) + n(r.pe_production_kwh)),
  solar: (n(r.solar_meter1_kwh) + n(r.solar_meter2_kwh)) || sumFields([r], /solar/i, NOISE),
  gen: n(r.gen1_kwh) + n(r.gen2_kwh),
});
const fuelComp = (r: any): Partial<Comp> => ({
  ng: rowTotalNG(r) || sumFields([r], /(natural.?gas|^ng_).*(m3|m³)/i, NOISE),
  diesel: rowTotalDiesel(r) || sumFields([r], /^diesel.*(_l$|litre|liter)/i, /bdt|cost|rate|vehicle/i),
  vDiesel: n(r.vehicle_diesel_l), vCng: n(r.vehicle_cng_m3), vOct: n(r.vehicle_octane_l),
});
const prodComp = (r: any): Partial<Comp> => ({
  pcs: rowTotalProductionPcs(r) || sumFields([r], /(pcs|piece|qty|quantity)/i, /bdt|cost|rate|smv|percent|%|npt|hour|efficiency/i),
  kg: n(r.total_production_kg) || sumFields([r], /(kg|weight)/i, NOISE),
});
const waterOf = (r: any): number => {
  let w = sumFields([r], /(total.*(m3|m³|withdraw))|(withdraw.*total)/i, /bdt|cost/i);
  if (!w) w = sumFields([r], /(m3|m³|withdraw|ground|municipal|surface|rain)/i, /bdt|cost|total|month|recycl|reuse/i);
  return w;
};
const recycledWaterOf = (r: any): number => sumFields([r], /recycl|reuse|reclaim/i, NOISE);
const wasteComp = (r: any): Partial<Comp> => {
  const strs = Object.values(r || {}).filter(v => typeof v === 'string').join(' ');
  const cat = /non[\s_-]?hazard/i.test(strs) ? 'non' : /hazard/i.test(strs) ? 'haz' : '';
  let haz = sumFields([r], /hazard/i, /non[\s_-]?hazard|bdt|cost|percent|%|(^|[_\s-])rate/i);
  let non = sumFields([r], /non[\s_-]?hazard/i, NOISE);
  if (!haz && !non && cat) {
    const q = sumFields([r], /(qty|quantity|weight|kg|amount|total)/i, /bdt|cost|percent|%|price|recycl|(^|[_\s-])rate/i);
    if (cat === 'haz') haz = q; else non = q;
  }
  const rec = sumFields([r], /recycl|reuse/i, NOISE);
  let gen = sumFields([r], /(total|generat)/i, /bdt|cost|percent|%|recycl|(^|[_\s-])rate/i);
  if (!gen) gen = haz + non;
  if (!gen) gen = sumFields([r], /./, /bdt|cost|percent|%|year|^id$|recycl|reuse|price|(^|[_\s-])rate/i);
  return { haz, nonHaz: non, wasteRec: rec, wasteGen: gen };
};

type Buckets = Record<InvCat, any[]>;
const emptyBuckets = (): Buckets => ({ elec: [], fuel: [], prod: [], water: [], ww: [], waste: [] });

// 13 slots: index 0-11 = Jan-Dec, 12 = rows that carry no month label (counted in annual totals only)
const buildMonthly = (b: Buckets): Comp[] => {
  const out: Comp[] = Array.from({ length: 13 }, () => emptyComp());
  const put = (rows: any[], fn: (r: any) => Partial<Comp>) => {
    const list = rows.filter(r => isObj(r) && !isTotalRow(r));
    const positional = list.length === 12 && list.every(r => monthIndexOf(r) < 0);
    list.forEach((r, i) => {
      let mi = monthIndexOf(r);
      if (mi < 0) mi = positional ? i : 12;
      addComp(out[mi], fn(r));
    });
  };
  put(b.elec, elecComp);
  put(b.fuel, fuelComp);
  put(b.prod, prodComp);
  put(b.water, r => ({ water: waterOf(r) }));
  put(b.ww.length ? b.ww : b.water, r => ({ wwRec: recycledWaterOf(r) }));
  put(b.waste, wasteComp);
  return out;
};

// Derives all 19 KPIs from base quantities. Used for a month, a unit, a year or the whole group alike.
const deriveKpis = (c: Comp, f: EmissionFactors, v: EmissionFactors): Record<string, number> => {
  const scope1Kg = c.ng * f.natural_gas + (c.diesel + c.vDiesel) * f.diesel + c.vCng * f.cng + c.vOct * f.petrol_octane;
  const scope2Kg = c.pe * f.grid_electricity;
  const ghgKg = scope1Kg + scope2Kg;
  const energyMJ = (c.pe + c.solar) * v.grid_electricity + c.ng * v.natural_gas
    + (c.diesel + c.vDiesel) * v.diesel + c.vCng * v.cng + c.vOct * v.petrol_octane;
  const solarMJ = c.solar * v.grid_electricity;
  const pcs = c.pcs;
  return {
    electricity: c.pe,
    ghg: ghgKg / 1000,
    water: c.water,
    recycling: c.wasteGen > 0 ? Math.min(100, (c.wasteRec / c.wasteGen) * 100) : 0,
    diesel: c.diesel,
    natural_gas: c.ng,
    energy_mj: energyMJ,
    production: pcs,
    renewable_share: energyMJ > 0 ? Math.min(100, (solarMJ / energyMJ) * 100) : 0,
    ghg_intensity_pcs: pcs > 0 ? ghgKg / pcs : 0,
    energy_intensity_pcs: pcs > 0 ? energyMJ / pcs : 0,
    water_intensity_pcs: pcs > 0 ? (c.water * 1000) / pcs : 0,
    solar_generation: c.solar,
    wastewater_recycled: c.wwRec,
    hazardous_waste: c.haz,
    non_hazardous_waste: c.nonHaz,
    production_kg: c.kg,
    scope1_ghg: scope1Kg / 1000,
    scope2_ghg: scope2Kg / 1000,
  };
};

// Finds localStorage drafts regardless of key shape: tokens must contain an exact unit code + a year + a recognisable module.
const LOCAL_SKIP = /kpi|baseline|target|bte_|mcd|esg_|hr_|doc_|licen|legal|lts_|fp_|status|theme|logo|session/i;
const buildLocalIndex = (): Record<string, Partial<Record<InvCat, string[]>>> => {
  const idx: Record<string, Partial<Record<InvCat, string[]>>> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || LOCAL_SKIP.test(k)) continue;
      const tokens = k.split(/[_:|/]/);
      const u = tokens.find(t => FACTORIES.includes(t));
      const y = tokens.find(t => /^20\d\d$/.test(t));
      if (!u || !y) continue;
      const cat = classifyModule(tokens.filter(t => t !== u && t !== y).join('_'));
      if (!cat) continue;
      const slot = (idx[`${u}|${y}`] = idx[`${u}|${y}`] || {});
      (slot[cat] = slot[cat] || []).push(k);
    }
  } catch {}
  return idx;
};

// Fetches saved inventory documents (Firestore first, then localStorage drafts, then legacy energy/production docs).
const loadDashboardBuckets = async (
  unit: string, year: number, isGroup: boolean, accessible: string[],
): Promise<Record<string, Record<number, Buckets>>> => {
  const docs = new Map<string, any>();
  const add = (list: any[]) => list.forEach(d => { if (d?.id) docs.set(d.id, d); });
  if (isGroup) {
    try { add(await restList('inventory_data')); } catch (e) { console.error('Group inventory load failed.', e); }
  } else {
    const res = await Promise.allSettled([
      restQuery('inventory_data', [{ field: 'unit', value: unit }]),
      restQuery('inventory_data', [{ field: 'year', value: String(year) }]),
    ]);
    res.forEach(r => { if (r.status === 'fulfilled') add(r.value); });
  }

  const out: Record<string, Record<number, Buckets>> = {};
  const slot = (u: string, y: number): Buckets => {
    out[u] = out[u] || {};
    out[u][y] = out[u][y] || emptyBuckets();
    return out[u][y];
  };
  docs.forEach(d => {
    const parts = String(d.id).split('_');
    const u = String(d.unit || parts[0]);
    const y = parseInt(String(d.year ?? parts[1]), 10);
    const cat = classifyModule(String(d.moduleId || parts.slice(2).join('_')));
    if (!cat || !y || !accessible.includes(u)) return;
    slot(u, y)[cat].push(...flattenRows(d.data));
  });

  if (!isGroup) {
    const missing = INV_CATS.filter(c => !(out[unit]?.[year]?.[c]?.length));
    await Promise.all(missing.map(async c => {
      try {
        const d = await restGet(`inventory_data/${unit}_${year}_${INV_CAT_MODULE_IDS[c]}`);
        if (d) slot(unit, year)[c].push(...flattenRows(d.data));
      } catch {}
    }));
  }

  const local = buildLocalIndex();
  await Promise.all(accessible.map(async u => {
    const b = slot(u, year);
    const keys = local[`${u}|${year}`] || {};
    INV_CATS.forEach(c => {
      if (!b[c].length) (keys[c] || []).forEach(k => b[c].push(...flattenRows(safeParse(localStorage.getItem(k)))));
    });
    if (!b.elec.length || !b.fuel.length || !b.prod.length) {
      const [e, p] = await Promise.all([
        restGet(`energy_data/${u}_${year}`).catch(() => null),
        restGet(`production_data/${u}_${year}`).catch(() => null),
      ]);
      const eRows = flattenRows(e?.rows);
      const pRows = flattenRows(p?.rows);
      if (!b.elec.length) b.elec.push(...eRows);
      if (!b.fuel.length) b.fuel.push(...eRows);
      if (!b.prod.length) b.prod.push(...pRows);
    }
  }));
  return out;
};

interface DashModel {
  hasData: boolean;
  kpi: Record<string, number>;
  prevHas: boolean;
  prevKpi: Record<string, number>;
  monthlyKpi: Record<string, number[]>;
  yearKpi: { year: number; kpi: Record<string, number>; has: boolean }[];
  perUnit: { unit: string; kpi: Record<string, number>; has: boolean }[];
}

const buildDashModel = (
  buckets: Record<string, Record<number, Buckets>>,
  ctx: { unit: string; year: number; isGroup: boolean; compareUnits: string[]; factors: EmissionFactors; ncv: EmissionFactors },
): DashModel => {
  const { unit, year, isGroup, compareUnits, factors, ncv } = ctx;
  const scopeUnits = isGroup ? [...FACTORIES] : [unit];
  const cache = new Map<string, Comp[]>();
  const monthlyOf = (u: string, y: number): Comp[] => {
    const key = `${u}|${y}`;
    let v = cache.get(key);
    if (!v) {
      const b = buckets[u]?.[y];
      v = b ? buildMonthly(b) : Array.from({ length: 13 }, () => emptyComp());
      cache.set(key, v);
    }
    return v;
  };
  const scopeMonthly = (y: number): Comp[] =>
    Array.from({ length: 13 }, (_, m) => sumComps(scopeUnits.map(u => monthlyOf(u, y)[m])));
  const derive = (c: Comp) => deriveKpis(c, factors, ncv);
  const cur = scopeMonthly(year);
  const curTotal = sumComps(cur);
  const kpi = derive(curTotal);
  const prevTotal = sumComps(scopeMonthly(year - 1));
  const monthKpis = cur.slice(0, 12).map(derive);
  const monthlyKpi: Record<string, number[]> = {};
  Object.keys(kpi).forEach(k => { monthlyKpi[k] = monthKpis.map(m => m[k]); });
  return {
    hasData: hasActivity(curTotal),
    kpi,
    prevHas: hasActivity(prevTotal),
    prevKpi: derive(prevTotal),
    monthlyKpi,
    yearKpi: YEARS.map(y => { const t = sumComps(scopeMonthly(y)); return { year: y, kpi: derive(t), has: hasActivity(t) }; }),
    perUnit: compareUnits.map(u => { const t = sumComps(monthlyOf(u, year)); return { unit: u, kpi: derive(t), has: hasActivity(t) }; }),
  };
};

// ---------- Dashboard KPI catalogue (GRI / Higg FEM 4.0 / SBTi) ----------
interface KpiOption {
  id: string; label: string; unit: string; icon: any; color: string; decimals: number;
  group: 'Energy' | 'Emissions' | 'Water' | 'Waste' | 'Production'; standard: string;
  better: 'up' | 'down' | 'flat'; ring?: boolean;
}
const KPI_GROUPS: KpiOption['group'][] = ['Energy', 'Emissions', 'Water', 'Waste', 'Production'];
const KPI_OPTIONS: KpiOption[] = [
  { id: 'electricity', label: 'Total Purchased Electricity', unit: 'kWh', icon: Zap, color: '#f59e0b', decimals: 2, group: 'Energy', standard: 'GRI 302-1', better: 'down' },
  { id: 'ghg', label: 'Total GHG Footprint', unit: 'Ton CO₂e', icon: Cloud, color: '#64748b', decimals: 2, group: 'Emissions', standard: 'GRI 305 • SBTi', better: 'down' },
  { id: 'water', label: 'Total Water Withdrawal', unit: 'm³', icon: Droplets, color: '#0ea5e9', decimals: 2, group: 'Water', standard: 'GRI 303-3 • Higg FEM', better: 'down' },
  { id: 'recycling', label: 'Waste Recycling Rate', unit: '%', icon: Recycle, color: '#10b981', decimals: 2, group: 'Waste', standard: 'GRI 306-4', better: 'up', ring: true },
  { id: 'diesel', label: 'Total Diesel Consumption', unit: 'L', icon: Fuel, color: '#f97316', decimals: 2, group: 'Energy', standard: 'GRI 302-1', better: 'down' },
  { id: 'natural_gas', label: 'Total Natural Gas', unit: 'm³', icon: Flame, color: '#f43f5e', decimals: 2, group: 'Energy', standard: 'GRI 302-1', better: 'down' },
  { id: 'energy_mj', label: 'Total Energy Consumption', unit: 'MJ', icon: BarChart3, color: '#8b5cf6', decimals: 2, group: 'Energy', standard: 'GRI 302-1', better: 'down' },
  { id: 'production', label: 'Total Production Quantity', unit: 'pcs', icon: Boxes, color: '#14b8a6', decimals: 2, group: 'Production', standard: 'Higg FEM', better: 'flat' },
  { id: 'renewable_share', label: 'Renewable Energy Share', unit: '%', icon: Sun, color: '#22c55e', decimals: 2, group: 'Energy', standard: 'GRI 302 • SBTi', better: 'up', ring: true },
  { id: 'ghg_intensity_pcs', label: 'GHG Intensity per Piece', unit: 'kg CO₂e/pcs', icon: Activity, color: '#6366f1', decimals: 4, group: 'Emissions', standard: 'GRI 305-4 • SBTi', better: 'down' },
  { id: 'energy_intensity_pcs', label: 'Energy Intensity per Piece', unit: 'MJ/pcs', icon: Zap, color: '#a855f7', decimals: 3, group: 'Energy', standard: 'GRI 302-3', better: 'down' },
  { id: 'water_intensity_pcs', label: 'Water Intensity per Piece', unit: 'L/pcs', icon: Droplets, color: '#06b6d4', decimals: 3, group: 'Water', standard: 'GRI 303 • Higg FEM', better: 'down' },
  { id: 'solar_generation', label: 'Total Solar Generation', unit: 'kWh', icon: Sun, color: '#eab308', decimals: 2, group: 'Energy', standard: 'GRI 302 • Higg FEM', better: 'up' },
  { id: 'wastewater_recycled', label: 'Wastewater Recycled / Reused', unit: 'm³', icon: Waves, color: '#3b82f6', decimals: 2, group: 'Water', standard: 'GRI 303-3 • ZDHC', better: 'up' },
  { id: 'hazardous_waste', label: 'Total Hazardous Waste', unit: 'kg', icon: FlaskConical, color: '#ef4444', decimals: 2, group: 'Waste', standard: 'GRI 306-3', better: 'down' },
  { id: 'non_hazardous_waste', label: 'Total Non-Hazardous Waste', unit: 'kg', icon: Trash2, color: '#84cc16', decimals: 2, group: 'Waste', standard: 'GRI 306-3', better: 'down' },
  { id: 'production_kg', label: 'Total Production Weight', unit: 'kg', icon: Box, color: '#0d9488', decimals: 2, group: 'Production', standard: 'Higg FEM', better: 'flat' },
  { id: 'scope1_ghg', label: 'Scope 1 Direct GHG', unit: 'Ton CO₂e', icon: Cog, color: '#ec4899', decimals: 2, group: 'Emissions', standard: 'GHG Protocol • SBTi', better: 'down' },
  { id: 'scope2_ghg', label: 'Scope 2 Indirect GHG', unit: 'Ton CO₂e', icon: Wind, color: '#d946ef', decimals: 2, group: 'Emissions', standard: 'GHG Protocol • SBTi', better: 'down' },
];
const MAX_KPI_CARDS = 6;
const DEFAULT_KPI_SELECTION = ['electricity', 'ghg', 'water', 'recycling', 'renewable_share', 'ghg_intensity_pcs'];

// ---------- Unit status strip (Higg FEM 4.0 / SBTi / GRI) ----------
interface UnitStatus { higg_fem: string; sbti: string; gri: string; }
const HIGG_OPTIONS = ['Not Started', 'In Progress', 'Self-Assessment Submitted', 'Verified'];
const SBTI_OPTIONS = ['Not Committed', 'Committed', 'Targets Submitted', 'Targets Validated'];
const GRI_OPTIONS = ['Not Reported', 'Reporting With Reference', 'Reporting In Accordance'];
const DEFAULT_STATUS: UnitStatus = { higg_fem: HIGG_OPTIONS[0], sbti: SBTI_OPTIONS[0], gri: GRI_OPTIONS[0] };
const statusTone = (opts: string[], v: string) => {
  const i = opts.indexOf(v);
  if (i <= 0) return 'bg-gray-100 text-gray-600 border-gray-200';
  if (i === opts.length - 1) return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  return 'bg-amber-100 text-amber-700 border-amber-200';
};

// ============================================================
// DATA TABLE COMPONENT
// ============================================================
interface DataTableProps {
  title: string; subtitle?: string; rows: any[]; fields: { key: string; label: string }[];
  canEdit: boolean; onCellChange: (mi: number, key: string, val: string) => void; onSave: () => void;
  extraRows?: { label: string; getter: (r: any) => number }[];
}
const DataTable: React.FC<DataTableProps> = ({ title, subtitle, rows, fields, canEdit, onCellChange, onSave, extraRows }) => (
  <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 flex-wrap gap-2">
      <div>
        <h2 className="text-sm font-bold text-gray-800">{title}</h2>
        {subtitle && <p className="text-[11px] text-gray-500 mt-0.5">{subtitle}</p>}
      </div>
      {canEdit && (
        <button onClick={onSave} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm">
          <Save size={14} /> Save
        </button>
      )}
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-emerald-50/60 text-emerald-800">
            <th className="px-2 py-2 text-left font-semibold sticky left-0 bg-emerald-50/60 z-10">Month</th>
            {fields.map(f => <th key={f.key} className="px-2 py-2 text-right font-semibold whitespace-nowrap">{f.label}</th>)}
            {extraRows?.map((r, i) => <th key={'x'+i} className="px-2 py-2 text-right font-semibold whitespace-nowrap bg-emerald-100/70">{r.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, mi) => (
            <tr key={row.month} className={mi % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
              <td className="px-2 py-1.5 font-semibold text-gray-700 sticky left-0 bg-inherit z-10">{row.month}</td>
              {fields.map(f => (
                <td key={f.key} className="px-1 py-1">
                  <input type="number" value={row[f.key] || ''} disabled={!canEdit}
                    onChange={e => onCellChange(mi, f.key, e.target.value)}
                    className="w-24 text-right px-2 py-1 border border-transparent hover:border-gray-200 focus:border-emerald-400 focus:bg-emerald-50/40 rounded text-xs disabled:bg-transparent disabled:cursor-not-allowed outline-none" />
                </td>
              ))}
              {extraRows?.map((r, i) => (
                <td key={'x'+i} className="px-2 py-1.5 text-right font-semibold text-emerald-700 bg-emerald-50/40 whitespace-nowrap">{fmt(r.getter(row), 1)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

// ============================================================
// EXECUTIVE HOME DASHBOARD
// ============================================================
// ---------- Visual primitives (pure React + SVG, zero chart libraries) ----------
const fmtSmart = (v: number, d = 2): string => {
  const a = Math.abs(v);
  if (a >= 1e9) return `${fmt(v / 1e9, 2)}B`;
  if (a >= 1e7) return `${fmt(v / 1e6, 2)}M`;
  return fmt(v, d);
};
const fmtAxis = (v: number): string => {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return a >= 100 ? v.toFixed(0) : a >= 1 ? v.toFixed(1) : v.toFixed(2);
};
const niceMax = (v: number): number => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};

const useCountUp = (target: number, duration = 900): number => {
  const [val, setVal] = useState(0);
  const cur = useRef(0);
  useEffect(() => {
    const to = Number.isFinite(target) ? target : 0;
    const reduce = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { cur.current = to; setVal(to); return; }
    const from = cur.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      cur.current = from + (to - from) * (1 - Math.pow(1 - p, 3));
      setVal(cur.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
};

const dTok = (dark: boolean) => ({
  title: dark ? 'text-slate-100' : 'text-slate-800',
  sub: dark ? 'text-slate-400' : 'text-slate-500',
  card: dark ? 'bg-slate-900/60 border-white/10' : 'bg-white/75 border-white/70',
  chip: dark ? 'bg-white/10 text-slate-200 border-white/10' : 'bg-white/80 text-slate-600 border-slate-200',
  hover: dark ? 'hover:bg-white/10' : 'hover:bg-slate-100',
  track: dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)',
  axis: dark ? '#94a3b8' : '#64748b',
  grid: dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)',
  rowAlt: dark ? 'bg-white/[0.03]' : 'bg-slate-50/70',
  divider: dark ? 'border-white/10' : 'border-slate-200/70',
});

const GlassPanel: React.FC<{ dark: boolean; className?: string; children: React.ReactNode }> = ({ dark, className = '', children }) => (
  <div className={`rounded-2xl border backdrop-blur-xl shadow-[0_8px_30px_-12px_rgba(15,23,42,0.25)] ${dark ? 'bg-slate-900/60 border-white/10' : 'bg-white/75 border-white/70'} ${className}`}>
    {children}
  </div>
);

const Sparkline: React.FC<{ data: number[]; color: string; decimals: number }> = ({ data, color, decimals }) => {
  const uid = useRef(Math.random().toString(36).slice(2, 8)).current;
  const [hi, setHi] = useState<number | null>(null);
  const [drawn, setDrawn] = useState(false);
  const sig = data.join(',');
  useEffect(() => {
    setDrawn(false);
    const id = window.setTimeout(() => setDrawn(true), 40);
    return () => window.clearTimeout(id);
  }, [sig]);
  const W = 240, H = 48, P = 4, cnt = data.length;
  if (!data.some(v => v > 0)) {
    return (
      <div className="h-12 flex items-end" title="No monthly breakdown available yet">
        <div className="w-full border-t border-dashed" style={{ borderColor: `${color}66` }} />
      </div>
    );
  }
  const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
  const pts = data.map((v, i) => [
    P + (i / Math.max(1, cnt - 1)) * (W - 2 * P),
    max === min ? H / 2 : H - P - 2 - ((v - min) / range) * (H - 2 * P - 4),
  ]);
  const d = pts.reduce((acc, p, i) => i === 0
    ? `M${p[0].toFixed(1)},${p[1].toFixed(1)}`
    : `${acc} C${((pts[i - 1][0] + p[0]) / 2).toFixed(1)},${pts[i - 1][1].toFixed(1)} ${((pts[i - 1][0] + p[0]) / 2).toFixed(1)},${p[1].toFixed(1)} ${p[0].toFixed(1)},${p[1].toFixed(1)}`, '');
  const area = `${d} L${W - P},${H} L${P},${H} Z`;
  return (
    <div className="relative"
      onMouseMove={e => {
        const r = e.currentTarget.getBoundingClientRect();
        setHi(Math.max(0, Math.min(cnt - 1, Math.round(((e.clientX - r.left) / r.width) * (cnt - 1)))));
      }}
      onMouseLeave={() => setHi(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block overflow-visible">
        <defs>
          <linearGradient id={`sg-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.38" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#sg-${uid})`} style={{ opacity: drawn ? 1 : 0, transition: 'opacity .8s ease .3s' }} />
        <path d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" pathLength={1}
          style={{ strokeDasharray: 1, strokeDashoffset: drawn ? 0 : 1, transition: 'stroke-dashoffset 1.1s ease', filter: `drop-shadow(0 2px 4px ${color}66)` }} />
      </svg>
      {hi !== null && (
        <>
          <div className="absolute w-2.5 h-2.5 rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{ left: `${(pts[hi][0] / W) * 100}%`, top: `${(pts[hi][1] / H) * 100}%`, background: color, boxShadow: `0 0 10px ${color}` }} />
          <div className="absolute -top-7 px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[10px] whitespace-nowrap pointer-events-none shadow-lg"
            style={{ left: `${Math.min(82, Math.max(18, (pts[hi][0] / W) * 100))}%`, transform: 'translateX(-50%)' }}>
            {MONTHS[hi]} · {fmtSmart(data[hi], decimals)}
          </div>
        </>
      )}
    </div>
  );
};

const Ring: React.FC<{ value: number; color: string; dark: boolean; size?: number; label?: string }> = ({ value, color, dark, size = 64, label }) => {
  const r = (size - 10) / 2, C = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? 'rgba(255,255,255,.10)' : 'rgba(15,23,42,.08)'} strokeWidth={6} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - v / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ filter: `drop-shadow(0 0 4px ${color}99)` }} />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize={size > 70 ? 15 : 12} fontWeight={700} fill={dark ? '#e2e8f0' : '#1e293b'}>
        {label ?? `${Math.round(v)}%`}
      </text>
    </svg>
  );
};

interface ChartSeries { name: string; color: string; values: number[]; }
const SeriesChart: React.FC<{
  labels: string[]; series: ChartSeries[]; mode: 'bar' | 'line'; stacked?: boolean; unit: string; dark: boolean; decimals?: number;
}> = ({ labels, series, mode, stacked = false, unit, dark, decimals = 1 }) => {
  const t = dTok(dark);
  const uid = useRef(Math.random().toString(36).slice(2, 8)).current;
  const W = 640, H = 270, PL = 54, PR = 14, PT = 14, PB = 34;
  const iw = W - PL - PR, ih = H - PT - PB, cnt = labels.length;
  const [hi, setHi] = useState<number | null>(null);
  const [on, setOn] = useState(false);
  const sig = `${mode}|${labels.join('|')}|${series.map(s => s.name + s.values.join(',')).join(';')}`;
  useEffect(() => {
    setOn(false);
    const id = window.setTimeout(() => setOn(true), 40);
    return () => window.clearTimeout(id);
  }, [sig]);
  const col = (i: number) => series.map(s => s.values[i] || 0);
  const tot = (i: number) => stacked ? col(i).reduce((a, b) => a + b, 0) : Math.max(0, ...col(i));
  const maxV = niceMax(Math.max(0, ...labels.map((_, i) => tot(i))));
  const y = (v: number) => PT + ih - (v / maxV) * ih;
  const band = iw / Math.max(1, cnt);
  const px = (i: number) => PL + (cnt > 1 ? (i / (cnt - 1)) * iw : iw / 2);
  const xAt = (i: number) => mode === 'bar' ? PL + (i + 0.5) * band : px(i);
  const empty = labels.every((_, i) => tot(i) <= 0);
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    setHi(mode === 'bar' ? Math.min(cnt - 1, Math.max(0, Math.floor(fx * cnt))) : Math.max(0, Math.min(cnt - 1, Math.round(fx * (cnt - 1)))));
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2 px-1">
        {series.map(s => (
          <span key={s.name} className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${t.sub}`}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}88` }} />{s.name}
          </span>
        ))}
        <span className={`ml-auto text-[10px] uppercase tracking-wider ${t.sub}`}>{unit}</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" onMouseLeave={() => setHi(null)}>
          <defs>
            {series.map((s, si) => (
              <linearGradient key={si} id={`ag-${uid}-${si}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.30" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {[0, 1, 2, 3, 4].map(k => {
            const v = (maxV * k) / 4;
            return (
              <g key={k}>
                <line x1={PL} x2={W - PR} y1={y(v)} y2={y(v)} stroke={t.grid} strokeDasharray={k === 0 ? undefined : '3 4'} />
                <text x={PL - 8} y={y(v) + 3} textAnchor="end" fontSize="10" fill={t.axis}>{fmtAxis(v)}</text>
              </g>
            );
          })}
          {labels.map((lb, i) => (
            <text key={`${lb}-${i}`} x={xAt(i)} y={H - 12} textAnchor="middle" fontSize="10" fill={hi === i ? (dark ? '#e2e8f0' : '#0f172a') : t.axis}>
              {lb.length > 9 ? `${lb.slice(0, 8)}…` : lb}
            </text>
          ))}
          {mode === 'bar' && labels.map((lb, i) => {
            const vals = col(i);
            const bw = Math.min(stacked || series.length === 1 ? 46 : 22, (band * 0.64) / (stacked ? 1 : series.length));
            const groupW = stacked ? bw : bw * series.length;
            const gx = PL + i * band + (band - groupW) / 2;
            let acc = 0;
            return (
              <g key={`${lb}-${i}`}>
                {hi === i && <rect x={PL + i * band + 2} y={PT} width={band - 4} height={ih} rx={6} fill={dark ? 'rgba(255,255,255,.05)' : 'rgba(15,23,42,.04)'} />}
                {series.map((s, si) => {
                  const v = vals[si];
                  const h = Math.max(0, (v / maxV) * ih);
                  const bx = stacked ? gx : gx + si * bw;
                  const yy = stacked ? y(acc + v) : y(v);
                  if (stacked) acc += v;
                  return (
                    <rect key={s.name} x={bx} y={yy} width={Math.max(2, bw - (stacked ? 0 : 2))} height={h} rx={stacked && si < series.length - 1 ? 0 : 5}
                      fill={s.color} opacity={hi === null || hi === i ? 1 : 0.45}
                      style={{
                        transformOrigin: `${bx + bw / 2}px ${PT + ih}px`, transformBox: 'view-box', transform: `scaleY(${on ? 1 : 0})`,
                        transition: `transform .75s cubic-bezier(.2,.8,.2,1) ${i * 45}ms, opacity .2s`,
                        filter: hi === i ? `drop-shadow(0 0 6px ${s.color}aa)` : undefined,
                      } as any} />
                  );
                })}
              </g>
            );
          })}
          {mode === 'line' && (
            <>
              {hi !== null && <line x1={px(hi)} x2={px(hi)} y1={PT} y2={PT + ih} stroke={t.axis} strokeDasharray="3 3" opacity={0.6} />}
              {series.map((s, si) => {
                const pts = labels.map((_, i) => [px(i), y(s.values[i] || 0)]);
                const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
                return (
                  <g key={s.name}>
                    <path d={`${d} L${px(cnt - 1)},${PT + ih} L${px(0)},${PT + ih} Z`} fill={`url(#ag-${uid}-${si})`} style={{ opacity: on ? 1 : 0, transition: 'opacity .9s ease .3s' }} />
                    <path d={d} fill="none" stroke={s.color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" pathLength={1}
                      style={{ strokeDasharray: 1, strokeDashoffset: on ? 0 : 1, transition: 'stroke-dashoffset 1.1s ease', filter: `drop-shadow(0 2px 5px ${s.color}77)` }} />
                    {hi !== null && <circle cx={pts[hi][0]} cy={pts[hi][1]} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />}
                  </g>
                );
              })}
            </>
          )}
          <rect x={PL} y={PT} width={iw} height={ih} fill="transparent" onMouseMove={onMove} />
          {empty && (
            <text x={W / 2} y={H / 2 - 8} textAnchor="middle" fontSize="12" fill={t.axis}>No saved data for this selection yet</text>
          )}
        </svg>
        {hi !== null && !empty && (
          <div className="pointer-events-none absolute z-10 top-1 px-2.5 py-1.5 rounded-lg text-[11px] shadow-xl bg-slate-900/95 text-white border border-white/10"
            style={{ left: `${Math.min(86, Math.max(14, (xAt(hi) / W) * 100))}%`, transform: 'translateX(-50%)' }}>
            <div className="font-semibold mb-0.5">{labels[hi]}</div>
            {series.map(s => (
              <div key={s.name} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2 h-2 rounded-full" style={{ background: s.color }} />{s.name}: <b>{fmtSmart(s.values[hi] || 0, decimals)}</b> {unit}
              </div>
            ))}
            {stacked && series.length > 1 && (
              <div className="mt-0.5 pt-0.5 border-t border-white/10">Total: <b>{fmtSmart(tot(hi), decimals)}</b></div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ---------- ESG metric groups used by the analytics & unit comparison charts ----------
const METRICS: { id: string; label: string; unit: string; stacked: boolean; decimals: number; series: { name: string; key: string; color: string }[] }[] = [
  { id: 'energy', label: 'Energy', unit: 'MJ', stacked: false, decimals: 0, series: [{ name: 'Total Energy', key: 'energy_mj', color: '#8b5cf6' }] },
  { id: 'ghg', label: 'Scope 1 & 2 GHG', unit: 'Ton CO₂e', stacked: true, decimals: 1, series: [{ name: 'Scope 1 (Direct)', key: 'scope1_ghg', color: '#ec4899' }, { name: 'Scope 2 (Indirect)', key: 'scope2_ghg', color: '#6366f1' }] },
  { id: 'water', label: 'Water', unit: 'm³', stacked: false, decimals: 0, series: [{ name: 'Water Withdrawal', key: 'water', color: '#0ea5e9' }] },
  { id: 'waste', label: 'Waste', unit: 'kg', stacked: true, decimals: 0, series: [{ name: 'Hazardous', key: 'hazardous_waste', color: '#ef4444' }, { name: 'Non-hazardous', key: 'non_hazardous_waste', color: '#84cc16' }] },
  { id: 'electricity', label: 'Electricity', unit: 'kWh', stacked: true, decimals: 0, series: [{ name: 'Purchased', key: 'electricity', color: '#f59e0b' }, { name: 'Solar', key: 'solar_generation', color: '#eab308' }] },
  { id: 'production', label: 'Production', unit: 'pcs', stacked: false, decimals: 0, series: [{ name: 'Production', key: 'production', color: '#14b8a6' }] },
];

const Pills: React.FC<{ items: { id: string; label: string }[]; value: string; onChange: (id: string) => void; dark: boolean }> = ({ items, value, onChange, dark }) => (
  <div className={`inline-flex flex-wrap gap-1 p-1 rounded-xl border ${dark ? 'bg-white/5 border-white/10' : 'bg-slate-100/80 border-slate-200'}`}>
    {items.map(it => (
      <button key={it.id} onClick={() => onChange(it.id)}
        className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all ${value === it.id
          ? 'bg-emerald-500 text-white shadow-[0_4px_14px_-4px_rgba(16,185,129,.8)]'
          : dark ? 'text-slate-300 hover:bg-white/10' : 'text-slate-600 hover:bg-white'}`}>
        {it.label}
      </button>
    ))}
  </div>
);

// ---------- Glassmorphic 3D KPI card ----------
const KpiCard: React.FC<{
  opt: KpiOption; value: number; prev: number | null; series: number[]; dark: boolean; index: number; year: number;
}> = ({ opt, value, prev, series, dark, index, year }) => {
  const t = dTok(dark);
  const Icon = opt.icon;
  const shown = useCountUp(value);
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    el.style.transform = `perspective(900px) rotateX(${((y / r.height) - 0.5) * -6}deg) rotateY(${((x / r.width) - 0.5) * 6}deg) translateY(-3px)`;
  };
  const onLeave = () => { if (ref.current) ref.current.style.transform = ''; };
  const delta = prev !== null && prev !== 0 ? ((value - prev) / Math.abs(prev)) * 100 : null;
  const good = delta === null || opt.better === 'flat' ? null : opt.better === 'down' ? delta < 0 : delta > 0;
  const tone = good === null
    ? (dark ? 'text-slate-300 bg-white/10' : 'text-slate-500 bg-slate-100')
    : good ? 'text-emerald-500 bg-emerald-500/10' : 'text-rose-500 bg-rose-500/10';
  const DIcon = delta !== null && delta < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave}
      className="esg-fade-up group relative rounded-2xl p-px transition-transform duration-200 ease-out will-change-transform"
      style={{ animationDelay: `${index * 70}ms`, transformStyle: 'preserve-3d' }}>
      <div className="pointer-events-none absolute -inset-px rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{ background: `radial-gradient(240px circle at var(--mx,50%) var(--my,50%), ${opt.color}, transparent 70%)` }} />
      <div className="pointer-events-none absolute inset-0 rounded-2xl" style={{ boxShadow: `inset 0 0 0 1px ${dark ? 'rgba(255,255,255,.09)' : 'rgba(15,23,42,.07)'}` }} />
      <div className={`relative rounded-[15px] overflow-hidden p-4 backdrop-blur-xl shadow-[0_14px_36px_-18px_rgba(15,23,42,0.45)] group-hover:shadow-[0_26px_50px_-20px_rgba(15,23,42,0.55)] transition-shadow ${dark ? 'bg-slate-900/80' : 'bg-white/85'}`}>
        <div className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{ background: `radial-gradient(280px circle at var(--mx,50%) var(--my,50%), ${opt.color}1f, transparent 60%)` }} />
        <div className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-30" style={{ background: opt.color }} />
        <div className="relative flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: `linear-gradient(135deg, ${opt.color}40, ${opt.color}12)`, color: opt.color, boxShadow: `0 6px 16px -8px ${opt.color}` }}>
              <Icon size={18} />
            </div>
            <div className="min-w-0">
              <p className={`text-[11px] font-semibold leading-tight ${t.sub}`}>{opt.label}</p>
              <p className="text-[9px] font-medium tracking-wide uppercase mt-0.5" style={{ color: opt.color }}>{opt.standard}</p>
            </div>
          </div>
          {opt.ring && <Ring value={shown} color={opt.color} dark={dark} size={58} />}
        </div>
        <div className="relative mt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className={`text-2xl font-bold tracking-tight truncate ${t.title}`} title={`${fmt(value, opt.decimals)} ${opt.unit}`}>{fmtSmart(shown, opt.decimals)}</p>
            <p className={`text-[10px] font-medium ${t.sub}`}>{opt.unit}</p>
          </div>
          {delta !== null && (
            <span className={`shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${tone}`} title={`vs FY ${year - 1}`}>
              <DIcon size={11} />{Math.abs(delta).toFixed(1)}%
            </span>
          )}
        </div>
        <div className="relative mt-2"><Sparkline data={series} color={opt.color} decimals={opt.decimals} /></div>
        <p className={`relative text-[9px] mt-1 ${t.sub}`}>Monthly trend • FY {year}{delta !== null ? ` • vs FY ${year - 1}` : ''}</p>
      </div>
    </div>
  );
};

// ---------- ESG Analytics & Performance Visualization ----------
const AnalyticsSection: React.FC<{ model: DashModel | null; unit: string; year: number; isGroup: boolean; dark: boolean }> = ({ model, unit, year, isGroup, dark }) => {
  const t = dTok(dark);
  const [metric, setMetric] = useState('energy');
  const [view, setView] = useState<'monthly' | 'year' | 'unit'>('monthly');
  const m = METRICS.find(x => x.id === metric) || METRICS[0];
  const labels = view === 'monthly' ? MONTHS : view === 'year' ? YEARS.map(String) : (model?.perUnit.map(u => u.unit) || []);
  const series: ChartSeries[] = m.series.map(s => ({
    name: s.name, color: s.color,
    values: !model ? labels.map(() => 0)
      : view === 'monthly' ? model.monthlyKpi[s.key] || labels.map(() => 0)
      : view === 'year' ? model.yearKpi.map(y => y.kpi[s.key] || 0)
      : model.perUnit.map(u => u.kpi[s.key] || 0),
  }));
  const scopeName = isGroup ? 'Epyllion Group' : unit;
  return (
    <section>
      <div className="flex items-center gap-2 mb-3">
        <Activity size={15} className="text-emerald-500" />
        <h3 className={`text-sm font-bold ${t.title}`}>ESG Analytics & Performance Visualization</h3>
        <span className={`text-[11px] ${t.sub}`}>• {scopeName} • FY {year}</span>
      </div>
      <GlassPanel dark={dark} className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Pills dark={dark} value={metric} onChange={setMetric} items={METRICS.slice(0, 4).map(x => ({ id: x.id, label: x.label }))} />
          <Pills dark={dark} value={view} onChange={v => setView(v as any)}
            items={[{ id: 'monthly', label: 'Monthly Trend' }, { id: 'year', label: 'By Year' }, { id: 'unit', label: 'By Unit' }]} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          {m.series.map(s => (
            <div key={s.key} className={`rounded-xl border px-3 py-2 ${t.chip}`}>
              <p className="text-[10px] font-medium opacity-80 flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: s.color }} />{s.name}</p>
              <p className="text-sm font-bold mt-0.5">{fmtSmart(model?.kpi[s.key] || 0, m.decimals)} <span className="text-[10px] font-medium opacity-70">{m.unit}</span></p>
            </div>
          ))}
          <div className={`rounded-xl border px-3 py-2 ${t.chip}`}>
            <p className="text-[10px] font-medium opacity-80">View</p>
            <p className="text-sm font-bold mt-0.5">{view === 'monthly' ? `Jan–Dec ${year}` : view === 'year' ? `${YEARS[0]}–${YEARS[YEARS.length - 1]}` : `${labels.length} units • FY ${year}`}</p>
          </div>
        </div>
        <SeriesChart labels={labels} series={series} mode={view === 'monthly' ? 'line' : 'bar'} stacked={m.stacked} unit={m.unit} dark={dark} decimals={m.decimals} />
      </GlassPanel>
    </section>
  );
};

// ---------- Group: Unit-by-Unit Comparison (chart + breakdown table) ----------
const UNIT_COLS: { key: string; label: string; unit: string; d: number }[] = [
  { key: 'electricity', label: 'Electricity', unit: 'kWh', d: 0 },
  { key: 'energy_mj', label: 'Energy', unit: 'MJ', d: 0 },
  { key: 'scope1_ghg', label: 'Scope 1', unit: 't CO₂e', d: 1 },
  { key: 'scope2_ghg', label: 'Scope 2', unit: 't CO₂e', d: 1 },
  { key: 'ghg', label: 'Total GHG', unit: 't CO₂e', d: 1 },
  { key: 'water', label: 'Water', unit: 'm³', d: 0 },
  { key: 'hazardous_waste', label: 'Haz. Waste', unit: 'kg', d: 0 },
  { key: 'non_hazardous_waste', label: 'Non-Haz.', unit: 'kg', d: 0 },
  { key: 'production', label: 'Production', unit: 'pcs', d: 0 },
  { key: 'ghg_intensity_pcs', label: 'GHG / pc', unit: 'kg', d: 3 },
  { key: 'renewable_share', label: 'Renewable', unit: '%', d: 1 },
];

const UnitComparison: React.FC<{ model: DashModel | null; year: number; dark: boolean }> = ({ model, year, dark }) => {
  const t = dTok(dark);
  const [metric, setMetric] = useState('energy');
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'energy_mj', dir: 'desc' });
  const m = METRICS.find(x => x.id === metric) || METRICS[0];
  const rows = useMemo(() => {
    const list = [...(model?.perUnit || [])];
    list.sort((a, b) => {
      const av = sort.key === 'unit' ? 0 : a.kpi[sort.key] || 0;
      const bv = sort.key === 'unit' ? 0 : b.kpi[sort.key] || 0;
      if (sort.key === 'unit') return sort.dir === 'asc' ? a.unit.localeCompare(b.unit) : b.unit.localeCompare(a.unit);
      return sort.dir === 'asc' ? av - bv : bv - av;
    });
    return list;
  }, [model, sort]);
  const totalEnergy = model?.kpi.energy_mj || 0;
  const reporting = (model?.perUnit || []).filter(u => u.has).length;
  const toggleSort = (key: string) => setSort(s => s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' });
  const series: ChartSeries[] = m.series.map(s => ({ name: s.name, color: s.color, values: (model?.perUnit || []).map(u => u.kpi[s.key] || 0) }));
  return (
    <section>
      <div className="flex items-center gap-2 mb-3">
        <Layers size={15} className="text-emerald-500" />
        <h3 className={`text-sm font-bold ${t.title}`}>Unit-by-Unit Comparison</h3>
        <span className={`text-[11px] ${t.sub}`}>• {reporting}/{FACTORIES.length} units with saved data • FY {year}</span>
      </div>
      <GlassPanel dark={dark} className="p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Pills dark={dark} value={metric} onChange={setMetric} items={METRICS.map(x => ({ id: x.id, label: x.label }))} />
        </div>
        <SeriesChart labels={(model?.perUnit || []).map(u => u.unit)} series={series} mode="bar" stacked={m.stacked} unit={m.unit} dark={dark} decimals={m.decimals} />
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-[11px] min-w-[960px]">
            <thead>
              <tr className={`text-left ${t.sub}`}>
                <th className="px-2 py-2 font-semibold cursor-pointer select-none" onClick={() => toggleSort('unit')}>Unit {sort.key === 'unit' ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-2 py-2 font-semibold">Energy Share</th>
                {UNIT_COLS.map(c => (
                  <th key={c.key} className="px-2 py-2 font-semibold text-right cursor-pointer select-none whitespace-nowrap" onClick={() => toggleSort(c.key)}>
                    {c.label} <span className="font-normal opacity-60">({c.unit})</span> {sort.key === c.key ? (sort.dir === 'asc' ? '▲' : '▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const share = totalEnergy > 0 ? ((r.kpi.energy_mj || 0) / totalEnergy) * 100 : 0;
                return (
                  <tr key={r.unit} className={`${i % 2 ? t.rowAlt : ''} ${t.hover} transition-colors ${t.title}`}>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <span className={`w-1.5 h-1.5 rounded-full ${r.has ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,.9)]' : 'bg-slate-400'}`} />{r.unit}
                      </span>
                      {!r.has && <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded-full bg-slate-500/15 text-slate-500">No data</span>}
                    </td>
                    <td className="px-2 py-2 w-32">
                      <div className="flex items-center gap-1.5">
                        <div className="h-1.5 flex-1 rounded-full overflow-hidden" style={{ background: t.track }}>
                          <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-700" style={{ width: `${Math.min(100, share)}%` }} />
                        </div>
                        <span className={`w-9 text-right ${t.sub}`}>{share.toFixed(1)}%</span>
                      </div>
                    </td>
                    {UNIT_COLS.map(c => <td key={c.key} className="px-2 py-2 text-right tabular-nums">{fmt(r.kpi[c.key] || 0, c.d)}</td>)}
                  </tr>
                );
              })}
              <tr className={`border-t-2 font-bold ${t.divider} ${t.title}`}>
                <td className="px-2 py-2.5">Epyllion Group</td>
                <td className="px-2 py-2.5 text-[10px] text-emerald-500">Σ / weighted</td>
                {UNIT_COLS.map(c => <td key={c.key} className="px-2 py-2.5 text-right tabular-nums">{fmt(model?.kpi[c.key] || 0, c.d)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <p className={`text-[10px] ${t.sub}`}>Absolute values (electricity, GHG, water, waste, production) are summed across all 10 units; % and per-piece KPIs are recomputed from the aggregated numerators and denominators (weighted, not averaged).</p>
      </GlassPanel>
    </section>
  );
};

// ---------- Framework status (Higg FEM 4.0 / SBTi / GRI) ----------
const stageColor = (i: number, len: number) => i <= 0 ? '#94a3b8' : i === len - 1 ? '#10b981' : i === 1 ? '#f59e0b' : '#38bdf8';
const FRAMEWORKS: { key: keyof UnitStatus; title: string; sub: string; opts: string[]; icon: any; color: string }[] = [
  { key: 'higg_fem', title: 'Higg FEM 4.0', sub: 'Facility Environmental Module', opts: HIGG_OPTIONS, icon: ShieldCheck, color: '#10b981' },
  { key: 'sbti', title: 'SBTi', sub: 'Science Based Targets initiative', opts: SBTI_OPTIONS, icon: Target, color: '#6366f1' },
  { key: 'gri', title: 'GRI Reporting', sub: 'Global Reporting Initiative Standards', opts: GRI_OPTIONS, icon: FileCheck, color: '#0ea5e9' },
];

const FrameworkCard: React.FC<{
  fw: typeof FRAMEWORKS[number]; value: string; groupValues?: string[]; canEdit: boolean; dark: boolean; index: number; onChange: (v: string) => void;
}> = ({ fw, value, groupValues, canEdit, dark, index, onChange }) => {
  const t = dTok(dark);
  const Icon = fw.icon;
  const len = fw.opts.length;
  const idx = Math.max(0, fw.opts.indexOf(value));
  const pct = groupValues && groupValues.length
    ? (groupValues.reduce((s, v) => s + Math.max(0, fw.opts.indexOf(v)), 0) / (groupValues.length * (len - 1))) * 100
    : (idx / (len - 1)) * 100;
  const shown = useCountUp(pct, 800);
  return (
    <div className="esg-fade-up group relative rounded-2xl p-px" style={{ animationDelay: `${index * 80}ms` }}>
      <div className="absolute inset-0 rounded-2xl opacity-60 group-hover:opacity-100 transition-opacity" style={{ background: `linear-gradient(135deg, ${fw.color}66, transparent 55%)` }} />
      <div className={`relative rounded-[15px] p-4 backdrop-blur-xl ${dark ? 'bg-slate-900/85' : 'bg-white/90'}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${fw.color}22`, color: fw.color }}><Icon size={20} /></div>
            <div className="min-w-0">
              <p className={`text-sm font-bold ${t.title}`}>{fw.title}</p>
              <p className={`text-[10px] ${t.sub}`}>{fw.sub}</p>
            </div>
          </div>
          <Ring value={shown} color={fw.color} dark={dark} size={58} />
        </div>
        {groupValues ? (
          <div className="mt-4">
            <div className="flex h-2 rounded-full overflow-hidden" style={{ background: t.track }}>
              {fw.opts.map((o, i) => {
                const c = groupValues.filter(v => v === o).length;
                return c ? <div key={o} title={`${o}: ${c}`} style={{ width: `${(c / groupValues.length) * 100}%`, background: stageColor(i, len) }} /> : null;
              })}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1">
              {fw.opts.map((o, i) => (
                <span key={o} className={`flex items-center gap-1.5 text-[10px] ${t.sub}`}>
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: stageColor(i, len) }} />
                  <span className="truncate">{o}</span>
                  <b className={`ml-auto ${t.title}`}>{groupValues.filter(v => v === o).length}</b>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="mt-4 flex gap-1">
              {fw.opts.map((o, i) => (
                <div key={o} title={o} className="h-1.5 flex-1 rounded-full transition-all duration-500"
                  style={{ background: i <= idx ? stageColor(idx, len) : t.track, boxShadow: i <= idx ? `0 0 8px ${stageColor(idx, len)}88` : undefined }} />
              ))}
            </div>
            {canEdit ? (
              <select value={value} onChange={e => onChange(e.target.value)}
                className={`mt-3 w-full text-xs font-semibold px-2.5 py-2 rounded-xl border focus:outline-none focus:ring-2 focus:ring-emerald-400/50 ${dark ? 'bg-slate-800 text-slate-100 border-white/10' : 'bg-white text-slate-700 border-slate-200'}`}>
                {fw.opts.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <span className="mt-3 inline-block text-xs font-semibold px-2.5 py-1 rounded-full border"
                style={{ color: stageColor(idx, len), borderColor: `${stageColor(idx, len)}55`, background: `${stageColor(idx, len)}14` }}>{value}</span>
            )}
          </>
        )}
      </div>
    </div>
  );
};

// ---------- Home dashboard ----------
interface DashboardHomeProps {
  unit: string; year: number; isGroup: boolean; dark: boolean;
  model: DashModel | null; loading: boolean; error: string; updatedAt: Date | null; onRefresh: () => void;
  kpiSelection: string[]; onKpiToggle: (id: string) => void; onKpiReset: () => void;
  status: UnitStatus; onStatusChange: (key: keyof UnitStatus, value: string) => void;
  groupStatuses: Record<string, UnitStatus>; canEdit: boolean;
}

const DashboardHome: React.FC<DashboardHomeProps> = ({
  unit, year, isGroup, dark, model, loading, error, updatedAt, onRefresh, kpiSelection, onKpiToggle, onKpiReset,
  status, onStatusChange, groupStatuses, canEdit,
}) => {
  const t = dTok(dark);
  const [customOpen, setCustomOpen] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  let brandLogo = '/epyllion-logo.png';
  try { brandLogo = localStorage.getItem('corporate_brand_logo') || '/epyllion-logo.png'; } catch {}
  const reporting = (model?.perUnit || []).filter(u => u.has).length;
  const groupList = FACTORIES.map(f => groupStatuses[f] || DEFAULT_STATUS);

  return (
    <div className="space-y-7 pb-4">
      <style>{`
        @keyframes esgFadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        .esg-fade-up { animation: esgFadeUp .55s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes esgShimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        .esg-shimmer { background-size: 200% 100%; animation: esgShimmer 1.6s linear infinite; }
        @keyframes esgFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
        @media (prefers-reduced-motion: reduce) { .esg-fade-up, .esg-shimmer { animation: none; } }
      `}</style>

      {/* HERO */}
      <section className="relative overflow-hidden rounded-3xl p-5 sm:p-8 text-white shadow-[0_24px_60px_-24px_rgba(16,185,129,0.55)] border border-white/10"
        style={{ background: 'radial-gradient(1000px 380px at 88% -25%, rgba(16,185,129,.55), transparent 60%), radial-gradient(700px 320px at -8% 125%, rgba(56,189,248,.32), transparent 60%), linear-gradient(135deg,#020617,#0f172a 55%,#064e3b)' }}>
        <div className="absolute inset-0 opacity-[0.13]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)', backgroundSize: '38px 38px', WebkitMaskImage: 'radial-gradient(ellipse at 75% 0%, #000, transparent 70%)', maskImage: 'radial-gradient(ellipse at 75% 0%, #000, transparent 70%)' } as any} />
        <div className="absolute -right-10 top-6 w-44 h-44 rounded-full bg-emerald-400/20 blur-3xl" style={{ animation: 'esgFloat 7s ease-in-out infinite' }} />
        <div className="absolute right-40 -bottom-10 w-40 h-40 rounded-full bg-sky-400/20 blur-3xl" style={{ animation: 'esgFloat 9s ease-in-out infinite' }} />
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="shrink-0 bg-white/90 backdrop-blur rounded-2xl p-3 shadow-xl w-36 h-20 flex items-center justify-center">
            {logoOk ? (
              <img src={brandLogo} alt="Epyllion Group" className="max-h-full max-w-full object-contain" onError={() => setLogoOk(false)} />
            ) : (
              <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-sm"><Leaf size={18} /> Epyllion</div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-xl sm:text-3xl font-bold leading-tight tracking-tight">Epyllion Sustainability &amp; ESG Portal</h2>
            <p className="text-xs sm:text-sm text-emerald-50/80 mt-1">Real-time ESG intelligence • GRI • Higg FEM 4.0 • SBTi</p>
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              {isGroup ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-[11px] font-semibold shadow-[0_0_24px_-4px_rgba(52,211,153,.8)]">
                  <Layers size={12} /> Corporate Consolidated View • All 10 Units Aggregated
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur border border-white/20 text-[11px] font-semibold">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-300"></span>
                  </span>
                  <Building2 size={12} /> {unit} - {UNIT_DIRECTORY[unit] || unit}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur border border-white/20 text-[11px] font-semibold"><Clock size={12} /> FY {year}</span>
              {isGroup && model && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur border border-white/20 text-[11px] font-semibold">{reporting}/{FACTORIES.length} units with saved data</span>
              )}
              <button onClick={onRefresh} disabled={loading} title="Re-sync from saved data"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur border border-white/20 text-[11px] font-semibold transition-colors disabled:opacity-60">
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                {loading ? 'Syncing…' : updatedAt ? `Synced ${updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Sync'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs px-4 py-2.5">Could not load some saved data: {error}</div>}
      {model && !model.hasData && !loading && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs px-4 py-2.5">
          No saved inventory data found for {isGroup ? 'any unit' : unit} • FY {year}. KPIs populate automatically once Production, Electricity, Fuel, Water, Wastewater and Waste records are saved.
        </div>
      )}

      {/* LIVE KPI GRID */}
      <section>
        <div className="flex items-center justify-between mb-3 relative gap-3 flex-wrap">
          <div>
            <h3 className={`text-sm font-bold ${t.title}`}>Live Key Performance Indicators</h3>
            <p className={`text-[11px] ${t.sub}`}>
              {isGroup ? 'Aggregated from saved data across all 10 units' : `Auto-synced from saved data for ${unit}`} • FY {year}
            </p>
          </div>
          <div className="relative">
            <button onClick={() => setCustomOpen(o => !o)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold shadow-sm backdrop-blur ${t.chip} ${t.hover}`}>
              <SlidersHorizontal size={13} /> Customize Cards ({kpiSelection.length}/{MAX_KPI_CARDS}) <ChevronDown size={13} className={`transition-transform ${customOpen ? 'rotate-180' : ''}`} />
            </button>
            {customOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setCustomOpen(false)} />
                <div className="absolute right-0 mt-2 w-[22rem] max-w-[92vw] max-h-[26rem] overflow-y-auto z-30 rounded-2xl border border-slate-200 bg-white shadow-2xl p-3">
                  <p className="text-[11px] text-slate-500 px-1 pb-2">Pick up to {MAX_KPI_CARDS} metrics (GRI / Higg FEM 4.0 / SBTi). Saved on this device.</p>
                  {KPI_GROUPS.map(g => (
                    <div key={g} className="mb-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1">{g}</p>
                      {KPI_OPTIONS.filter(o => o.group === g).map(o => {
                        const sel = kpiSelection.includes(o.id);
                        const full = !sel && kpiSelection.length >= MAX_KPI_CARDS;
                        const OIcon = o.icon;
                        return (
                          <button key={o.id} disabled={full} onClick={() => onKpiToggle(o.id)}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors ${sel ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700 hover:bg-slate-50'} ${full ? 'opacity-40 cursor-not-allowed' : ''}`}>
                            <span className="w-6 h-6 rounded-md flex items-center justify-center shrink-0" style={{ background: `${o.color}22`, color: o.color }}><OIcon size={13} /></span>
                            <span className="flex-1 leading-tight">{o.label} <span className="text-slate-400">({o.unit})</span></span>
                            <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${sel ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300'}`}>{sel && <Check size={10} />}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  <div className="flex gap-2 pt-2 border-t border-slate-100 sticky bottom-0 bg-white">
                    <button onClick={onKpiReset} className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg font-semibold text-slate-600 hover:bg-slate-50">Reset</button>
                    <button onClick={() => setCustomOpen(false)} className="flex-1 px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold flex items-center justify-center gap-1"><Check size={13} /> Done</button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
        {loading && !model ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {kpiSelection.map(id => (
              <div key={id} className={`h-44 rounded-2xl border esg-shimmer ${dark ? 'border-white/10' : 'border-slate-200'}`}
                style={{ backgroundImage: `linear-gradient(90deg, ${dark ? 'rgba(255,255,255,.04), rgba(255,255,255,.10), rgba(255,255,255,.04)' : 'rgba(148,163,184,.12), rgba(148,163,184,.28), rgba(148,163,184,.12)'})` }} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {kpiSelection.map((id, i) => {
              const opt = KPI_OPTIONS.find(o => o.id === id) || KPI_OPTIONS[0];
              return (
                <KpiCard key={`${id}-${year}-${unit}`} opt={opt} index={i} year={year} dark={dark}
                  value={model?.kpi[opt.id] || 0}
                  prev={model && model.prevHas ? model.prevKpi[opt.id] ?? 0 : null}
                  series={model?.monthlyKpi[opt.id] || Array(12).fill(0)} />
              );
            })}
          </div>
        )}
      </section>

      {isGroup && <UnitComparison model={model} year={year} dark={dark} />}

      <AnalyticsSection model={model} unit={unit} year={year} isGroup={isGroup} dark={dark} />

      {/* FRAMEWORK STATUS */}
      <section>
        <div className="flex items-center gap-2 mb-3">
          <Shield size={15} className="text-emerald-500" />
          <h3 className={`text-sm font-bold ${t.title}`}>Framework Status • {isGroup ? 'Epyllion Group (10 units)' : unit} • FY {year}</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {FRAMEWORKS.map((fw, i) => (
            <FrameworkCard key={fw.key} fw={fw} index={i} dark={dark} canEdit={canEdit && !isGroup}
              value={status[fw.key]} groupValues={isGroup ? groupList.map(s => s[fw.key]) : undefined}
              onChange={v => onStatusChange(fw.key, v)} />
          ))}
        </div>
        {isGroup && <p className={`text-[10px] mt-2 ${t.sub}`}>Group progress = average framework stage across all 10 units. Select a single unit to update its status.</p>}
      </section>
    </div>
  );
};

// ============================================================
// ESG DATA MANAGEMENT — Unit & Year scoped tracking tables
// (Firestore: esg_data/{unit}_{year}_{subModule}, with localStorage draft fallback)
// ============================================================
interface EsgCol { key: string; label: string; type: 'text' | 'number' | 'date' | 'select'; options?: string[]; w: string; }
interface EsgConfig { title: string; subtitle: string; cols: EsgCol[]; seed: string[]; defaults: Record<string, any>; }
const ESG_STATUS = ['Pending', 'In Progress', 'Compliant', 'Partially Compliant', 'Non-Compliant', 'N/A'];
const esgTone = (s: string) =>
  s === 'Compliant' ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
    : s === 'In Progress' ? 'bg-sky-100 text-sky-700 border-sky-200'
    : s === 'Partially Compliant' ? 'bg-amber-100 text-amber-700 border-amber-200'
    : s === 'Non-Compliant' ? 'bg-red-100 text-red-700 border-red-200'
    : 'bg-gray-100 text-gray-600 border-gray-200';
const ESG_CONFIG: Record<string, EsgConfig> = {
  esg_social_compliance: {
    title: 'Social Compliance Tracking',
    subtitle: 'Labour, workplace and third-party social audit requirements for the selected unit and year.',
    cols: [
      { key: 'item', label: 'Compliance Item', type: 'text', w: 'min-w-[240px]' },
      { key: 'standard', label: 'Standard / Code', type: 'text', w: 'min-w-[150px]' },
      { key: 'status', label: 'Status', type: 'select', options: ESG_STATUS, w: 'min-w-[150px]' },
      { key: 'responsible', label: 'Responsible Person', type: 'text', w: 'min-w-[150px]' },
      { key: 'dueDate', label: 'Due / Audit Date', type: 'date', w: 'min-w-[140px]' },
      { key: 'remarks', label: 'Remarks', type: 'text', w: 'min-w-[200px]' },
    ],
    seed: ['Child Labour & Young Worker Policy', 'Forced Labour & Freedom of Movement', 'Freedom of Association & Collective Bargaining', 'Working Hours & Overtime', 'Wages & Benefits', 'Anti-Harassment & Grievance Mechanism', 'Participation Committee / Worker Welfare Committee', 'Third-party Social Audit (BSCI / SLCP / SMETA)'],
    defaults: { standard: '', status: 'Pending', responsible: '', dueDate: '', remarks: '' },
  },
  esg_fire_safety: {
    title: 'Fire, Health & Safety Tracking',
    subtitle: 'Drills, inspections, trainings and safety-committee activity for the selected unit and year.',
    cols: [
      { key: 'item', label: 'Activity / Inspection', type: 'text', w: 'min-w-[240px]' },
      { key: 'frequency', label: 'Frequency', type: 'select', options: ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly'], w: 'min-w-[130px]' },
      { key: 'lastDone', label: 'Last Done', type: 'date', w: 'min-w-[140px]' },
      { key: 'nextDue', label: 'Next Due', type: 'date', w: 'min-w-[140px]' },
      { key: 'qty', label: 'Qty / Participants', type: 'number', w: 'min-w-[120px]' },
      { key: 'status', label: 'Status', type: 'select', options: ESG_STATUS, w: 'min-w-[150px]' },
      { key: 'remarks', label: 'Remarks', type: 'text', w: 'min-w-[200px]' },
    ],
    seed: ['Fire Drill & Evacuation', 'Fire Extinguisher Inspection', 'Fire Alarm & Detection System Test', 'Emergency Exit & Assembly Point Check', 'Safety Committee Meeting', 'First-Aid & Medical Training', 'Electrical Safety Inspection', 'Accident / Lost Time Injury Review'],
    defaults: { frequency: 'Monthly', lastDone: '', nextDue: '', qty: '', status: 'Pending', remarks: '' },
  },
  esg_administrative: {
    title: 'Administrative Compliance Tracking',
    subtitle: 'Licences, management reviews, audits and administrative actions for the selected unit and year.',
    cols: [
      { key: 'item', label: 'Administrative Item', type: 'text', w: 'min-w-[240px]' },
      { key: 'category', label: 'Category', type: 'select', options: ['License', 'Meeting', 'Audit', 'Training', 'Documentation', 'Other'], w: 'min-w-[140px]' },
      { key: 'responsible', label: 'Responsible Person', type: 'text', w: 'min-w-[150px]' },
      { key: 'dueDate', label: 'Due Date', type: 'date', w: 'min-w-[140px]' },
      { key: 'status', label: 'Status', type: 'select', options: ESG_STATUS, w: 'min-w-[150px]' },
      { key: 'remarks', label: 'Remarks', type: 'text', w: 'min-w-[200px]' },
    ],
    seed: ['Trade License Renewal', 'Management Review Meeting', 'Internal Audit', 'Supplier & Contractor Code-of-Conduct Acknowledgement', 'Administrative Staff Training', 'Brand / Customer Audit Visit', 'Corrective & Preventive Action (CAPA) Closure Review'],
    defaults: { category: 'Documentation', responsible: '', dueDate: '', status: 'Pending', remarks: '' },
  },
};
const newUid = () => Math.random().toString(36).slice(2, 10);

const EsgDataTable: React.FC<{ subModule: string; unit: string; year: number; canEdit: boolean }> = ({ subModule, unit, year, canEdit }) => {
  const cfg = ESG_CONFIG[subModule] || ESG_CONFIG.esg_social_compliance;
  const docId = `${unit}_${year}_${subModule}`;
  const lsKey = `esg_data_${docId}`;
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [filter, setFilter] = useState('All');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true); setMsg(null); setFilter('All');
      let loaded: any[] | null = null;
      try {
        const d = await restGet(`esg_data/${docId}`);
        if (d && Array.isArray(d.rows)) loaded = d.rows;
      } catch (e) { console.error('ESG data load failed.', e); }
      if (!loaded) {
        const ls = safeParse(localStorage.getItem(lsKey));
        if (Array.isArray(ls)) loaded = ls;
      }
      if (cancelled) return;
      setRows(loaded ?? cfg.seed.map(item => ({ _id: newUid(), item, ...cfg.defaults })));
      setDirty(false);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [docId, lsKey, cfg]);

  const setCell = (id: string, key: string, val: any) => {
    if (!canEdit) return;
    setRows(prev => prev.map(r => r._id === id ? { ...r, [key]: val } : r));
    setDirty(true); setMsg(null);
  };
  const addRow = () => { if (!canEdit) return; setRows(prev => [...prev, { _id: newUid(), item: '', ...cfg.defaults }]); setDirty(true); };
  const delRow = (id: string) => { if (!canEdit) return; setRows(prev => prev.filter(r => r._id !== id)); setDirty(true); };
  const save = async () => {
    if (!canEdit) return;
    setSaving(true); setMsg(null);
    try { localStorage.setItem(lsKey, JSON.stringify(rows)); } catch {}
    try {
      await restSet('esg_data', docId, { unit, year: String(year), subModule, rows, updatedAt: new Date().toISOString() });
      setDirty(false);
      setMsg({ ok: true, text: `Saved • ${unit} • ${year}` });
    } catch (e: any) {
      setMsg({ ok: false, text: `Save failed: ${e?.message || e}. Draft kept on this device.` });
    } finally { setSaving(false); }
  };

  const counts = ESG_STATUS.map(s => ({ s, c: rows.filter(r => r.status === s).length }));
  const applicable = rows.filter(r => r.status !== 'N/A').length;
  const done = rows.filter(r => r.status === 'Compliant').length;
  const pct = applicable ? (done / applicable) * 100 : 0;
  const visible = filter === 'All' ? rows : rows.filter(r => r.status === filter);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-emerald-50/70 to-transparent">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-bold text-gray-800">{cfg.title}</h2>
            <p className="text-[11px] text-gray-500 mt-0.5 max-w-xl">{cfg.subtitle}</p>
            <div className="mt-2 inline-flex items-center gap-2 text-[11px] font-semibold">
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">{unit}</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">FY {year}</span>
              {dirty && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Unsaved changes</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canEdit && (
              <button onClick={addRow} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700">
                <Plus size={14} /> Add Row
              </button>
            )}
            {canEdit && (
              <button onClick={save} disabled={saving || !dirty}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm">
                <Save size={14} /> {saving ? 'Saving…' : 'Save'}
              </button>
            )}
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-[180px]">
            <div className="h-2 w-40 rounded-full bg-gray-100 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-700" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[11px] font-semibold text-gray-600">{pct.toFixed(0)}% compliant</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setFilter('All')} className={`px-2.5 py-1 rounded-full border text-[10px] font-semibold ${filter === 'All' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>All ({rows.length})</button>
            {counts.filter(x => x.c > 0).map(x => (
              <button key={x.s} onClick={() => setFilter(filter === x.s ? 'All' : x.s)}
                className={`px-2.5 py-1 rounded-full border text-[10px] font-semibold ${esgTone(x.s)} ${filter === x.s ? 'ring-2 ring-offset-1 ring-emerald-400' : ''}`}>{x.s} ({x.c})</button>
            ))}
          </div>
        </div>
        {msg && <p role="status" className={`mt-2 text-[11px] font-semibold ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
      </div>
      {loading ? (
        <div className="p-6 text-xs text-emerald-600 animate-pulse">Loading {cfg.title}…</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-emerald-50/60 text-emerald-800">
                <th className="px-3 py-2 text-left font-semibold w-10">#</th>
                {cfg.cols.map(c => <th key={c.key} className={`px-2 py-2 text-left font-semibold whitespace-nowrap ${c.w}`}>{c.label}</th>)}
                {canEdit && <th className="px-2 py-2 w-10" />}
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr><td colSpan={cfg.cols.length + 2} className="px-4 py-8 text-center text-gray-400">No rows to show.</td></tr>
              )}
              {visible.map((r, i) => (
                <tr key={r._id} className={`${i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'} hover:bg-emerald-50/30 transition-colors`}>
                  <td className="px-3 py-1.5 text-gray-400">{i + 1}</td>
                  {cfg.cols.map(c => (
                    <td key={c.key} className="px-1 py-1">
                      {c.type === 'select' ? (
                        <select value={r[c.key] ?? ''} disabled={!canEdit} onChange={e => setCell(r._id, c.key, e.target.value)}
                          className={`w-full px-2 py-1 rounded-lg border text-xs font-semibold outline-none focus:ring-2 focus:ring-emerald-300 disabled:cursor-not-allowed ${c.key === 'status' ? esgTone(r[c.key]) : 'bg-white border-gray-200 text-gray-700'}`}>
                          {(c.options || []).map(o => <option key={o} value={o}>{o}</option>)}
                        </select>
                      ) : (
                        <input type={c.type} value={r[c.key] ?? ''} disabled={!canEdit}
                          onChange={e => setCell(r._id, c.key, c.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
                          className="w-full px-2 py-1.5 border border-transparent hover:border-gray-200 focus:border-emerald-400 focus:bg-emerald-50/40 rounded text-xs outline-none bg-transparent disabled:cursor-not-allowed" />
                      )}
                    </td>
                  ))}
                  {canEdit && (
                    <td className="px-1 py-1 text-center">
                      <button onClick={() => delRow(r._id)} title="Remove row" className="p-1 rounded text-gray-300 hover:text-red-600 hover:bg-red-50"><Trash2 size={13} /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ============================================================
// MAIN APP
// ============================================================
const App: React.FC = () => {
  const [user, setUser] = useState<UserRecord | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [factors, setFactors] = useState<EmissionFactors>(DEFAULT_FACTORS);

  // Unit & Year persisted in sessionStorage so a browser refresh never resets them
  const [factory, setFactory] = useState<string>(() => {
    const v = ssGet('selectedUnit');
    return v && (FACTORIES.includes(v) || v === GROUP_UNIT) ? v : 'EKWL';
  });
  const [year, setYear] = useState<number>(() => {
    const v = parseInt(ssGet('selectedYear') || '', 10);
    if (YEARS.includes(v)) return v;
    const cy = new Date().getFullYear();
    return YEARS.includes(cy) ? cy : 2026;
  });
  useEffect(() => { ssSet('selectedUnit', factory); }, [factory]);
  useEffect(() => { ssSet('selectedYear', String(year)); }, [year]);

  const [currentTheme, setCurrentTheme] = useState<ThemeKey>(() => {
    return (localStorage.getItem('portal_theme') as ThemeKey) || 'emerald';
  });
  const themeConfig = THEMES.find(t => t.id === currentTheme) || THEMES[0];
  
  // Home Dashboard is the landing page; accordions start collapsed
  const [activeModule, setActiveModule] = useState<string>('dashboard');
  const [expandedModules, setExpandedModules] = useState<string[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => typeof window === 'undefined' ? true : window.innerWidth >= 768);
  useEffect(() => {
    setFirestoreAuditContext(user ? { userEmail: user.email, role: user.role, unit: factory } : null);
  }, [user, factory]);

  const [energyRows, setEnergyRows] = useState<EnergyRow[]>([]);
  const [prodRows, setProdRows] = useState<ProductionRow[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: any) => {
      if (!active) return;
      if (!firebaseUser) {
        localStorage.removeItem('sp_session');
        setUser(null);
        setBootLoading(false);
        return;
      }

      setBootLoading(true);
      try {
        let latestUser: any = null;
        for (let attempt = 0; attempt < 5 && !latestUser; attempt++) {
          latestUser = await restGet(`users/${firebaseUser.uid}`);
          if (!latestUser && firebaseUser.email) {
            const matches = await restQuery('users', [
              { field: 'email', value: firebaseUser.email.trim().toLowerCase() },
            ]);
            latestUser = matches.find((match: any) => match.id === firebaseUser.uid) || matches[0] || null;
          }
          if (!latestUser && attempt < 4) {
            await new Promise<void>(resolve => window.setTimeout(resolve, 400));
          }
        }
        if (!latestUser) throw new Error('Account profile no longer exists.');

        const currentUser = normalizeUser(latestUser);
        currentUser.id = latestUser.id || firebaseUser.uid;
        if (currentUser.status === 'rejected') {
          localStorage.removeItem('sp_session');
          setUser(null);
          setBootError('Your account has been rejected. Please contact an administrator.');
          await signOut(auth);
          return;
        }
        setUser(currentUser);
        setBootError('');
        localStorage.setItem('sp_session', JSON.stringify(currentUser));
      } catch (error) {
        console.error('Unable to restore the authenticated user profile.', error);
        localStorage.removeItem('sp_session');
        setUser(null);
        setBootError('Unable to verify your saved session. Please sign in again.');
        try {
          await signOut(auth);
        } catch (signOutError) {
          console.error('Could not clear the invalid Firebase Auth session.', signOutError);
        }
      } finally {
        if (active) setBootLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const s = await restGet('settings/general');
        if (s && s.logo_url) setLogoUrl(s.logo_url);
        const ef = await restGet('settings/emission_factors');
        if (ef) {
          setFactors({
            grid_electricity: n(ef.grid_electricity) || DEFAULT_FACTORS.grid_electricity,
            natural_gas: n(ef.natural_gas) || DEFAULT_FACTORS.natural_gas,
            diesel: n(ef.diesel) || DEFAULT_FACTORS.diesel,
            petrol_octane: n(ef.petrol_octane) || DEFAULT_FACTORS.petrol_octane,
            cng: n(ef.cng) || DEFAULT_FACTORS.cng,
          });
        }
      } catch (error) {
        console.error('Failed to load portal settings.', error);
      }
    })();
  }, [user]);

  const isSuper = user?.role === 'super_admin';
  const isViewer = user?.role === 'viewer';
  const canEdit = !isViewer;

  const userAllowedModules = useMemo(() => {
    if (!user) return [];
    return isSuper ? [
      ...MODULES.flatMap(m => [m.id, ...m.subModules.map(s => s.id)]),
      'settings', 'excel_export',
    ] : user.allowedModules;
  }, [user, isSuper]);

  const userAllowedFactories = useMemo(() => {
    if (!user) return [];
    if (isSuper) return [...FACTORIES];
    return user.allowedUnits || [];
  }, [user, isSuper]);

  const canViewGroup = useMemo(
    () => !!user && (isSuper || FACTORIES.every(f => (user.allowedUnits || []).includes(f))),
    [user, isSuper],
  );
  const isGroup = factory === GROUP_UNIT;
  const unitSelectorOptions = useMemo(
    () => canViewGroup ? [GROUP_UNIT, ...userAllowedFactories] : userAllowedFactories,
    [canViewGroup, userAllowedFactories],
  );

  useEffect(() => {
    if (!user) return;
    if (isGroup) { if (!canViewGroup) setFactory(userAllowedFactories[0] || ''); return; }
    if (isSuper && !factory) setFactory(FACTORIES[0]);
    else if (!isSuper && !userAllowedFactories.includes(factory)) setFactory(userAllowedFactories[0] || '');
  }, [user, userAllowedFactories, factory, isSuper, isGroup, canViewGroup]);

  const canAccessModule = useCallback((moduleId: string) => {
    if (isSuper) return true;
    if (userAllowedModules.includes(moduleId)) return true;
    const parent = MODULES.find(m => m.subModules.some(s => s.id === moduleId));
    return Boolean(parent && userAllowedModules.includes(parent.id));
  }, [isSuper, userAllowedModules]);

  const hasUnitAccess = isGroup ? canViewGroup : (isSuper || userAllowedFactories.includes(factory));

  useEffect(() => {
    if (!user) return;
    if (activeModule === 'dashboard' || activeModule === 'user_management' && isSuper) return;
    if (!canAccessModule(activeModule)) {
      setActiveModule('dashboard');
    }
  }, [user, canAccessModule, activeModule, isSuper]);

  const loadData = useCallback(async () => {
    if (!user) return;
    if (factory === GROUP_UNIT) {
      setEnergyRows(MONTHS.map(emptyEnergyRow)); setProdRows(MONTHS.map(emptyProdRow)); setDataLoading(false);
      return;
    }
    if (!isSuper && !user.allowedUnits.includes(factory)) {
      setEnergyRows([]);
      setProdRows([]);
      setDataLoading(false);
      return;
    }
    setDataLoading(true);
    try {
      const [eSnap, pSnap] = await Promise.all([
        restGet(`energy_data/${factory}_${year}`),
        restGet(`production_data/${factory}_${year}`),
      ]);
      if (eSnap && eSnap.rows) {
        setEnergyRows(MONTHS.map(m => ({ ...emptyEnergyRow(m), ...(eSnap.rows[m] || {}), month: m })));
      } else setEnergyRows(MONTHS.map(emptyEnergyRow));
      if (pSnap && pSnap.rows) {
        setProdRows(MONTHS.map(m => ({ ...emptyProdRow(m), ...(pSnap.rows[m] || {}), month: m })));
      } else setProdRows(MONTHS.map(emptyProdRow));
    } catch { setEnergyRows(MONTHS.map(emptyEnergyRow)); setProdRows(MONTHS.map(emptyProdRow)); }
    finally { setDataLoading(false); }
  }, [user, factory, year, isSuper]);

  useEffect(() => { loadData(); }, [loadData]);

  const saveEnergy = async () => {
    if (!canEdit || !hasUnitAccess) return;
    try {
      const existing = await restGet(`energy_data/${factory}_${year}`);
      const months = existing ? Object.keys(existing.rows || {}).filter(month => MONTHS.includes(month)) : [];
      if (existing && months.length === 0) months.push('the existing monthly records');
      if (months.length && !window.confirm(`An existing record for ${factory} • ${months.join(', ')} • ${year} will be overwritten. Continue?`)) return;
      const rowsObj: any = {};
      energyRows.forEach(r => { rowsObj[r.month] = r; });
      await restSet('energy_data', `${factory}_${year}`, { factory, year, rows: rowsObj });
      alert('Energy data saved.');
    } catch (e: any) { alert('Save failed: ' + e.message); }
  };
  const saveProd = async () => {
    if (!canEdit || !hasUnitAccess) return;
    try {
      const existing = await restGet(`production_data/${factory}_${year}`);
      const months = existing ? Object.keys(existing.rows || {}).filter(month => MONTHS.includes(month)) : [];
      if (existing && months.length === 0) months.push('the existing monthly records');
      if (months.length && !window.confirm(`An existing record for ${factory} • ${months.join(', ')} • ${year} will be overwritten. Continue?`)) return;
      const rowsObj: any = {};
      prodRows.forEach(r => { rowsObj[r.month] = r; });
      await restSet('production_data', `${factory}_${year}`, { factory, year, rows: rowsObj });
      alert('Production data saved.');
    } catch (e: any) { alert('Save failed: ' + e.message); }
  };

  const updateEnergyCell = (mi: number, key: string, val: string) => {
    if (!canEdit) return;
    setEnergyRows(prev => { const c = [...prev]; (c[mi] as any)[key] = val === '' ? 0 : n(val); return c; });
  };
  const updateProdCell = (mi: number, key: string, val: string) => {
    if (!canEdit) return;
    setProdRows(prev => { const c = [...prev]; (c[mi] as any)[key] = val === '' ? 0 : n(val); return c; });
  };

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign out failed.', error);
      setBootError('Sign out failed. Please try again.');
      return;
    }
    localStorage.removeItem('sp_session');
    setUser(null);
    setBootError('');
    setActiveModule('dashboard');
    setExpandedModules([]);
  }, []);

  useEffect(() => {
    if (!user) return;

    let timer: ReturnType<typeof setTimeout>;
    let lastActivity = 0;
    const resetIdleTimer = () => {
      const now = Date.now();
      if (now - lastActivity < 1000) return;
      lastActivity = now;
      clearTimeout(timer);
      timer = setTimeout(() => { void logout(); }, 30 * 60 * 1000);
    };
    const activityEvents: Array<keyof WindowEventMap> = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];
    activityEvents.forEach(eventName => window.addEventListener(eventName, resetIdleTimer, { passive: true }));
    resetIdleTimer();
    return () => {
      clearTimeout(timer);
      activityEvents.forEach(eventName => window.removeEventListener(eventName, resetIdleTimer));
    };
  }, [user, logout]);

  useEffect(() => {
    const parent = MODULES.find(m => m.subModules.some(s => s.id === activeModule));
    if (parent) setExpandedModules(prev => prev.includes(parent.id) ? prev : [...prev, parent.id]);
  }, [activeModule]);

  const toggleExpand = (id: string) => {
    setExpandedModules(prev => 
      prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id]
    );
  };

  const ghg = useMemo<any>(() => {
    const totalPEkWh = energyRows.reduce((s, r) => s + rowTotalPE(r), 0);
    const totalSolar = energyRows.reduce((s, r) => s + n(r.solar_meter1_kwh) + n(r.solar_meter2_kwh), 0);
    const totalNGm3 = energyRows.reduce((s, r) => s + rowTotalNG(r), 0);
    const totalDieselL = energyRows.reduce((s, r) => s + rowTotalDiesel(r), 0);
    const totalVehDiesel = energyRows.reduce((s, r) => s + n(r.vehicle_diesel_l), 0);
    const totalVehCNG = energyRows.reduce((s, r) => s + n(r.vehicle_cng_m3), 0);
    const totalVehOctane = energyRows.reduce((s, r) => s + n(r.vehicle_octane_l), 0);
    const totalGenkWh = energyRows.reduce((s, r) => s + n(r.gen1_kwh) + n(r.gen2_kwh), 0);
    const totalProdPcs = prodRows.reduce((s, r) => s + rowTotalProductionPcs(r), 0);
    const totalProdKg = prodRows.reduce((s, r) => s + n(r.total_production_kg), 0);
    const ghgPE = totalPEkWh * factors.grid_electricity;
    const ghgNG = totalNGm3 * factors.natural_gas;
    const ghgDiesel = totalDieselL * factors.diesel;
    const ghgVehicle = totalVehDiesel*factors.diesel + totalVehCNG*factors.cng + totalVehOctane*factors.petrol_octane;
    const totalGHGkg = ghgPE + ghgNG + ghgDiesel + ghgVehicle;
    const totalGHGton = totalGHGkg / 1000;
    return {
      totalPEkWh, totalSolar, totalNGm3, totalDieselL, totalVehDiesel, totalVehCNG, totalVehOctane, totalGenkWh, totalProdPcs, totalProdKg,
      ghgPE, ghgNG, ghgDiesel, ghgVehicle, totalGHGkg, totalGHGton,
      ghgPerPcs: totalProdPcs > 0 ? totalGHGkg/totalProdPcs : 0,
      ghgPerKg: totalProdKg > 0 ? totalGHGkg/totalProdKg : 0,
      energyPerPcs: totalProdPcs > 0 ? (totalPEkWh+totalSolar+totalGenkWh)/totalProdPcs : 0,
    };
  }, [energyRows, prodRows, factors]);

  // ---------- DASHBOARD: KPI selection (up to 6 cards, persisted in localStorage) ----------
  const [kpiSelection, setKpiSelection] = useState<string[]>(() => {
    const s = safeParse(localStorage.getItem('dashboard_kpi_selection'));
    if (Array.isArray(s) && s.length >= 1 && s.length <= MAX_KPI_CARDS && new Set(s).size === s.length
      && s.every((x: any) => KPI_OPTIONS.some(o => o.id === x))) return s;
    return DEFAULT_KPI_SELECTION;
  });
  const persistKpi = (next: string[]) => { try { localStorage.setItem('dashboard_kpi_selection', JSON.stringify(next)); } catch {} return next; };
  const toggleKpi = (id: string) => setKpiSelection(prev => {
    if (prev.includes(id)) return prev.length > 1 ? persistKpi(prev.filter(x => x !== id)) : prev;
    return prev.length < MAX_KPI_CARDS ? persistKpi([...prev, id]) : prev;
  });
  const resetKpi = () => setKpiSelection(persistKpi([...DEFAULT_KPI_SELECTION]));

  // ---------- DASHBOARD: year-wise NCV factors from Settings ----------
  const [ncv, setNcv] = useState<EmissionFactors>(DEFAULT_NCV);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const pick = (src: any): EmissionFactors | null => {
      if (!src || typeof src !== 'object') return null;
      const byYear = src[String(year)] || src[year];
      const o = byYear && typeof byYear === 'object' ? byYear : src;
      const out: EmissionFactors = { ...DEFAULT_NCV };
      let found = false;
      (Object.keys(DEFAULT_NCV) as (keyof EmissionFactors)[]).forEach(k => {
        if (n(o[k]) > 0) { out[k] = n(o[k]); found = true; }
      });
      return found ? out : null;
    };
    (async () => {
      const local = pick(safeParse(localStorage.getItem(`ncv_factors_${year}`))) || pick(safeParse(localStorage.getItem('ncv_factors')));
      if (local) { if (!cancelled) setNcv(local); return; }
      try {
        const remote = pick(await restGet('settings/ncv_factors'));
        if (!cancelled) setNcv(remote || DEFAULT_NCV);
      } catch { if (!cancelled) setNcv(DEFAULT_NCV); }
    })();
    return () => { cancelled = true; };
  }, [year, user]);

  // ---------- DASHBOARD: unit status strip (Higg FEM 4.0, SBTi, GRI) ----------
  const [unitStatus, setUnitStatus] = useState<UnitStatus>(DEFAULT_STATUS);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      if (factory === GROUP_UNIT) return;
      const local = safeParse(localStorage.getItem(`unit_status_${factory}_${year}`));
      if (local && typeof local === 'object') { if (!cancelled) setUnitStatus({ ...DEFAULT_STATUS, ...local }); return; }
      try {
        const remote = await restGet(`unit_status/${factory}_${year}`);
        if (!cancelled) setUnitStatus(remote ? {
          higg_fem: remote.higg_fem || DEFAULT_STATUS.higg_fem,
          sbti: remote.sbti || DEFAULT_STATUS.sbti,
          gri: remote.gri || DEFAULT_STATUS.gri,
        } : DEFAULT_STATUS);
      } catch { if (!cancelled) setUnitStatus(DEFAULT_STATUS); }
    })();
    return () => { cancelled = true; };
  }, [user, factory, year]);

  const changeUnitStatus = async (key: keyof UnitStatus, value: string) => {
    if (!canEdit || factory === GROUP_UNIT) return;
    const next = { ...unitStatus, [key]: value };
    setUnitStatus(next);
    try { localStorage.setItem(`unit_status_${factory}_${year}`, JSON.stringify(next)); } catch {}
    try { await restSet('unit_status', `${factory}_${year}`, { factory, year, ...next }); } catch {}
  };

  // ---------- DASHBOARD: live data (Firestore inventory docs + localStorage fallbacks) ----------
  const [dashBuckets, setDashBuckets] = useState<Record<string, Record<number, Buckets>> | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashError, setDashError] = useState('');
  const [dashTick, setDashTick] = useState(0);
  const [dashUpdated, setDashUpdated] = useState<Date | null>(null);
  const [groupStatuses, setGroupStatuses] = useState<Record<string, UnitStatus>>({});

  useEffect(() => {
    const bump = () => setDashTick(t => t + 1);
    window.addEventListener('inventory-data-changed', bump);
    return () => window.removeEventListener('inventory-data-changed', bump);
  }, []);

  useEffect(() => {
    if (!user || activeModule !== 'dashboard' || !hasUnitAccess || !factory) return;
    let cancelled = false;
    setDashLoading(true);
    loadDashboardBuckets(factory, year, isGroup, isGroup ? [...FACTORIES] : userAllowedFactories)
      .then(r => { if (!cancelled) { setDashBuckets(r); setDashError(''); setDashUpdated(new Date()); } })
      .catch(e => { if (!cancelled) setDashError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!cancelled) setDashLoading(false); });
    return () => { cancelled = true; };
  }, [user, activeModule, factory, year, hasUnitAccess, isGroup, userAllowedFactories, dashTick]);

  const dashModel = useMemo<DashModel | null>(() => dashBuckets
    ? buildDashModel(dashBuckets, {
        unit: factory, year, isGroup, compareUnits: isGroup ? [...FACTORIES] : userAllowedFactories, factors, ncv,
      })
    : null,
  [dashBuckets, factory, year, isGroup, userAllowedFactories, factors, ncv]);

  useEffect(() => {
    if (!user || !isGroup || !canViewGroup || activeModule !== 'dashboard') return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(FACTORIES.map(async (u): Promise<[string, UnitStatus]> => {
        const local = safeParse(localStorage.getItem(`unit_status_${u}_${year}`));
        if (local && typeof local === 'object') return [u, { ...DEFAULT_STATUS, ...local }];
        try {
          const r = await restGet(`unit_status/${u}_${year}`);
          return [u, r ? {
            higg_fem: r.higg_fem || DEFAULT_STATUS.higg_fem,
            sbti: r.sbti || DEFAULT_STATUS.sbti,
            gri: r.gri || DEFAULT_STATUS.gri,
          } : DEFAULT_STATUS];
        } catch { return [u, DEFAULT_STATUS]; }
      }));
      if (!cancelled) setGroupStatuses(Object.fromEntries(entries));
    })();
    return () => { cancelled = true; };
  }, [user, isGroup, canViewGroup, year, activeModule, dashTick]);

  const [exportModule, setExportModule] = useState('purchase_electricity');
  const [exportCols, setExportCols] = useState<string[]>([]);
  const [exportDropOpen, setExportDropOpen] = useState(false);

  const exportFieldMap: Record<string, { key: string; label: string }[]> = {
    purchase_electricity: P_E_FIELDS.map(f => ({ key: f.key as string, label: f.label })),
    natural_gas: NG_FIELDS.map(f => ({ key: f.key as string, label: f.label })),
    production: PROD_FIELDS.map(f => ({ key: f.key as string, label: f.label })),
  };

  useEffect(() => {
    const list = exportFieldMap[exportModule] || [];
    setExportCols(list.map(f => f.key));
  }, [exportModule]);

  const doExport = () => {
    const list = exportFieldMap[exportModule] || [];
    const selected = list.filter(f => exportCols.includes(f.key));
    const source = exportModule === 'production' ? prodRows : energyRows;
    const headers = ['Month', ...selected.map(f => f.label)];
    const data = source.map((r: any) => [r.month, ...selected.map(f => r[f.key] ?? '')]);
    const csv = buildCSV(headers, data);
    downloadCSV(`${factory}_${year}_${exportModule}.csv`, csv);
  };

  const [allUsers, setAllUsers] = useState<UserRecord[]>([]);
  const [userLoading, setUserLoading] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [newUserOpen, setNewUserOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<'users' | 'audit'>('users');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditLogError, setAuditLogError] = useState('');
  const [newUser, setNewUser] = useState<Omit<UserRecord,'id'>>({
    email: '', password: '', full_name: '', role: 'viewer', status: 'approved', allowedModules: [], allowedUnits: [],
  });
  const [backupLoading, setBackupLoading] = useState(false);

  useEffect(() => {
    const onAuditError = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setAuditLogError(detail || 'An audit log could not be saved.');
    };
    window.addEventListener('portal-audit-error', onAuditError);
    return () => window.removeEventListener('portal-audit-error', onAuditError);
  }, []);

  const loadUsers = async () => {
    setUserLoading(true);
    try { const list = await restList('users'); setAllUsers(list.map(normalizeUser)); }
    catch (e: any) { alert('Failed to load users: ' + e.message); }
    finally { setUserLoading(false); }
  };
  useEffect(() => { if (activeModule === 'user_management' && isSuper) loadUsers(); }, [activeModule, isSuper]);

  const loadAuditLogs = async () => {
    setAuditLoading(true);
    setAuditLogError(current => current.startsWith('Failed to load audit logs:') ? '' : current);
    try {
      const logs = await restList('audit_logs');
      setAuditLogs(logs.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || ''))));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setAuditLogError(`Failed to load audit logs: ${message}`);
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (activeModule === 'user_management' && isSuper && adminTab === 'audit') void loadAuditLogs();
  }, [activeModule, isSuper, adminTab]);

  const addNewUser = async () => {
    if (!newUser.email || !newUser.password || !newUser.full_name) { alert('Fill all fields'); return; }
    let credential: Awaited<ReturnType<typeof createUserWithEmailAndPassword>> | null = null;
    try {
      const email = newUser.email.trim().toLowerCase();
      credential = await createUserWithEmailAndPassword(provisioningAuth, email, newUser.password);
      const userData = { ...newUser };
      delete userData.password;
      await restSet('users', credential.user.uid, { ...userData, email });
      setNewUserOpen(false);
      setNewUser({ email: '', password: '', full_name: '', role: 'viewer', status: 'approved', allowedModules: [], allowedUnits: [] });
      await loadUsers();
    } catch (error) {
      if (credential) {
        try {
          await deleteUser(credential.user);
        } catch (cleanupError) {
          console.error('Could not remove the newly created Auth account after profile creation failed.', cleanupError);
        }
      }
      alert('Failed to create user: ' + (error instanceof Error ? error.message : String(error)));
    } finally {
      if (provisioningAuth.currentUser) {
        try {
          await signOut(provisioningAuth);
        } catch (error) {
          console.error('Could not sign out the user-provisioning Auth instance.', error);
        }
      }
    }
  };
  const saveUserEdit = async () => {
    if (!editingUser || !editingUser.id) return;
    try {
      const { id, ...data } = editingUser;
      await restPatch('users', id, data);
      setEditingUser(null);
      loadUsers();
    } catch (e: any) { alert('Failed: ' + e.message); }
  };
  const setUserApproval = async (target: UserRecord, status: UserStatus) => {
    if (!target.id || target.role === 'super_admin' && status !== 'approved') return;
    try {
      await restPatch('users', target.id, { status });
      await loadUsers();
    } catch (e: any) { alert(`Failed to ${status === 'approved' ? 'approve' : 'reject'} user: ` + e.message); }
  };
  const downloadDatabaseBackup = async () => {
    setBackupLoading(true);
    try {
      const documents = await restExportAllDocuments();
      const csv = buildCSV(
        ['Collection', 'Document ID', 'Data (JSON)'],
        documents.map(document => [
          document.collection,
          document.id,
          JSON.stringify(document.data, (key, value) => key.toLowerCase() === 'password' ? '[REDACTED]' : value),
        ]),
      );
      const today = new Date();
      const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      downloadCSV(`firestore-full-backup-${date}.csv`, csv);
    } catch (e: any) {
      alert('Database backup failed: ' + e.message);
    } finally {
      setBackupLoading(false);
    }
  };

  const [settingsLogo, setSettingsLogo] = useState(logoUrl);
  const [settingsFactors, setSettingsFactors] = useState<EmissionFactors>(factors);
  useEffect(() => { setSettingsLogo(logoUrl); }, [logoUrl]);
  useEffect(() => { setSettingsFactors(factors); }, [factors]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setSettingsLogo(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const saveSettings = async () => {
    try {
      await restSet('settings', 'general', { logo_url: settingsLogo });
      await restSet('settings', 'emission_factors', settingsFactors);
      setLogoUrl(settingsLogo); setFactors(settingsFactors);
      alert('Settings saved.');
    } catch (e: any) { alert('Save failed: ' + e.message); }
  };

  const findActiveModuleAndSub = () => {
    for (const mod of MODULES) {
      const sub = mod.subModules.find(s => s.id === activeModule);
      if (sub) return { mainModule: mod, subModule: sub };
    }
    return null;
  };

  const activeRoute = findActiveModuleAndSub();

  if (bootLoading) return <div className="min-h-screen flex items-center justify-center bg-white"><div className="animate-pulse text-emerald-600 text-sm">Loading...</div></div>;
  if (!user) return <LoginScreen onLogin={setUser} initialError={bootError} />;
  if (user.status !== 'approved') return <ApprovalStatusScreen status={user.status} onLogout={logout} />;

  const isDark = /-(800|900|950)\b|black|\[#[01]/i.test(`${themeConfig.pageBg || ''} ${themeConfig.sidebarBg || ''}`);
  const navHover = isDark ? 'hover:bg-white/10' : 'hover:bg-black/5';
  const navActive = isDark ? 'bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30' : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
  const navDivider = isDark ? 'border-white/10' : 'border-black/10';
  const unitLabel = (f: string) => f === GROUP_UNIT ? 'Epyllion Group • All 10 Units' : f;
  const selectCls = 'text-xs px-2.5 py-1.5 border border-gray-200 rounded-xl bg-white text-gray-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-400/50';

  const renderNav = (onNavigate?: () => void) => {
    const go = (id: string) => { setActiveModule(id); onNavigate?.(); };
    const visibleModules = MODULES.filter(m => isSuper || userAllowedModules.includes(m.id) || m.subModules.some(s => canAccessModule(s.id)));
    const sysItem = (id: string, label: string, Icon: any) => (
      <button key={id} onClick={() => go(id)}
        className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-sm transition-all ${activeModule === id ? `${navActive} font-semibold` : `opacity-80 hover:opacity-100 ${navHover}`}`}>
        <Icon size={16} /><span className="flex-1">{label}</span>
      </button>
    );
    return (
      <>
        <nav className="p-3 space-y-1 flex-1">
          <button onClick={() => go('dashboard')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm transition-all ${activeModule === 'dashboard' ? `${navActive} font-semibold shadow-sm` : `opacity-80 hover:opacity-100 ${navHover}`}`}>
            <Home size={16} /><span className="flex-1">Dashboard</span>
            {isGroup && <Layers size={13} className="text-emerald-500" />}
          </button>
          <p className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] opacity-50">Modules</p>
          {visibleModules.map(m => {
            const Icon = m.icon;
            const isExpanded = expandedModules.includes(m.id);
            const subs = m.subModules.filter(sub => canAccessModule(sub.id));
            const hasActive = subs.some(s => s.id === activeModule);
            return (
              <div key={m.id} className="flex flex-col">
                <button onClick={() => toggleExpand(m.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-sm transition-all ${navHover} ${hasActive ? 'font-semibold' : 'opacity-80 hover:opacity-100'}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon size={16} className={hasActive ? 'text-emerald-500' : 'opacity-70'} />
                    <span className="truncate">{m.label}</span>
                  </div>
                  <ChevronDown size={14} className={`shrink-0 opacity-60 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                </button>
                {isExpanded && (
                  <div className={`ml-[18px] mt-1 mb-1 space-y-0.5 border-l pl-3 ${navDivider}`}>
                    {subs.map(sub => (
                      <button key={sub.id} onClick={() => go(sub.id)}
                        className={`relative w-full text-left px-3 py-1.5 rounded-lg text-xs transition-all ${activeModule === sub.id ? `${navActive} font-semibold` : `opacity-70 hover:opacity-100 ${navHover}`}`}>
                        {activeModule === sub.id && <span className="absolute -left-[13px] top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,.9)]" />}
                        {sub.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div className={`p-3 border-t space-y-1 mt-auto ${navDivider}`}>
          {canAccessModule('excel_export') && sysItem('excel_export', 'Custom Excel Export', FileSpreadsheet)}
          {isSuper && sysItem('user_management', 'User Management', Users)}
          {canAccessModule('settings') && sysItem('settings', 'Settings', Settings)}
        </div>
      </>
    );
  };

  return (
    <div className={`h-screen flex flex-col transition-colors duration-300 ${themeConfig.pageBg}`}>
      {/* HEADER (theme switching lives in Settings only) */}
      <header className={`${themeConfig.headerBg} ${themeConfig.sidebarText} border-b shrink-0 z-40 backdrop-blur-xl transition-colors duration-300`}>
        <div className="flex items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="opacity-70 hover:opacity-100 transition-opacity"><Menu size={20} /></button>
            <button onClick={() => setActiveModule('dashboard')} className="flex items-center gap-2 text-left" title="Home Dashboard">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-700 flex items-center justify-center shadow-[0_6px_18px_-6px_rgba(16,185,129,.9)]">
                <Leaf className="text-white" size={18} />
              </div>
              <div>
                <h1 className="text-sm font-bold leading-tight">Sustainability</h1>
                <p className="text-[10px] text-emerald-500 font-medium">ESG Portal</p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden md:flex items-center gap-2">
              <span className="text-[11px] opacity-60">Unit</span>
              <select value={factory} onChange={e => setFactory(e.target.value)} className={selectCls}>
                {unitSelectorOptions.map(f => <option key={f} value={f}>{unitLabel(f)}</option>)}
              </select>
              <span className="text-[11px] opacity-60">Year</span>
              <select value={year} onChange={e => setYear(parseInt(e.target.value))} className={selectCls}>
                {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="flex flex-col items-end max-w-[120px] sm:max-w-none">
              <span className="text-xs font-semibold truncate max-w-full">{user.full_name}</span>
              <span className="text-[10px] text-emerald-500 uppercase">{user.role.replace('_', ' ')}</span>
            </div>
            <button onClick={logout} title="Logout" className="p-2 rounded-xl opacity-70 hover:opacity-100 hover:bg-red-500/10 hover:text-red-500 transition-all"><LogOut size={18} /></button>
          </div>
        </div>

        <div className="md:hidden px-4 pb-2 flex gap-2">
          <select value={factory} onChange={e => setFactory(e.target.value)} className={`flex-1 ${selectCls}`}>
            {unitSelectorOptions.map(f => <option key={f} value={f}>{unitLabel(f)}</option>)}
          </select>
          <select value={year} onChange={e => setYear(parseInt(e.target.value))} className={`flex-1 ${selectCls}`}>
            {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* SIDEBAR */}
        {sidebarOpen && (
          <aside className={`w-64 shrink-0 ${themeConfig.sidebarBg} ${themeConfig.sidebarText} border-r flex-col h-full overflow-y-auto hidden md:flex transition-colors duration-300`}>
            {renderNav()}
          </aside>
        )}

        {/* MOBILE DRAWER */}
        {sidebarOpen && (
          <div className="md:hidden fixed inset-0 z-30 flex">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
            <div className={`relative w-72 max-w-[85%] h-full shadow-2xl overflow-y-auto flex flex-col ${themeConfig.sidebarBg} ${themeConfig.sidebarText}`}>
              <div className={`flex items-center justify-between p-4 border-b ${navDivider}`}>
                <span className="text-sm font-bold">Menu</span>
                <button onClick={() => setSidebarOpen(false)}><X size={18} /></button>
              </div>
              {renderNav(() => setSidebarOpen(false))}
            </div>
          </div>
        )}

        {/* MAIN CONTENT AREA */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 overflow-y-auto">
          {!hasUnitAccess ? (
            <div className="max-w-xl mx-auto mt-12 rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
              <h2 className="text-lg font-bold text-amber-900">No Units Assigned</h2>
              <p className="mt-2 text-sm text-amber-800">An administrator must assign one or more units to your account before you can view portal data.</p>
            </div>
          ) : !canAccessModule(activeModule) && activeModule !== 'dashboard' ? (
            <div className="max-w-xl mx-auto mt-12 rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
              <h2 className="text-lg font-bold text-amber-900">Module Not Assigned</h2>
              <p className="mt-2 text-sm text-amber-800">An administrator must grant access to this module.</p>
            </div>
          ) : isGroup && !GROUP_ALLOWED_MODULES.includes(activeModule) ? (
            <div className="max-w-xl mx-auto mt-12 rounded-2xl border border-emerald-200 bg-white/80 backdrop-blur p-6 text-center shadow-sm">
              <Layers className="mx-auto text-emerald-600" size={28} />
              <h2 className="mt-3 text-lg font-bold text-gray-800">Corporate Consolidated View</h2>
              <p className="mt-2 text-sm text-gray-600">Epyllion Group aggregates all 10 units on the Dashboard. Data-entry and unit-level modules need a single unit — pick one below.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {userAllowedFactories.map(f => (
                  <button key={f} onClick={() => setFactory(f)} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50">{f}</button>
                ))}
              </div>
              <button onClick={() => setActiveModule('dashboard')} className="mt-4 text-xs font-semibold text-emerald-700 hover:underline">Back to Consolidated Dashboard</button>
            </div>
          ) : <>
          {activeModule === 'dashboard' ? (
            <DashboardHome
              unit={factory}
              year={year}
              isGroup={isGroup}
              dark={isDark}
              model={dashModel}
              loading={dashLoading}
              error={dashError}
              updatedAt={dashUpdated}
              onRefresh={() => setDashTick(t => t + 1)}
              kpiSelection={kpiSelection}
              onKpiToggle={toggleKpi}
              onKpiReset={resetKpi}
              status={unitStatus}
              onStatusChange={changeUnitStatus}
              groupStatuses={groupStatuses}
              canEdit={canEdit}
            />
          ) : (
            <div className="mb-6 bg-white/60 backdrop-blur-xl rounded-2xl p-4 border border-white/60 shadow-sm flex items-center justify-between">
              <div>
                <h1 className="text-xl font-bold text-gray-800">{UNIT_FULL_NAMES[factory] || factory}</h1>
                <p className="text-xs text-gray-500 mt-1 font-medium tracking-wide uppercase">Sustainability Portal &bull; {year}</p>
              </div>
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-100 font-semibold text-xs">
                Active Unit: {factory}
              </div>
            </div>
          )}

          {activeModule === 'excel_export' && (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
              <h2 className="text-sm font-bold text-gray-800">Custom Excel Export (CSV)</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Module</label>
                  <select value={exportModule} onChange={e => setExportModule(e.target.value)} className="w-full text-xs px-2 py-2 border border-gray-200 rounded-lg">
                    <option value="purchase_electricity">Purchase Electricity & Solar</option>
                    <option value="natural_gas">Natural Gas, Diesel & Vehicles</option>
                    <option value="production">Production & Operations</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Unit</label>
                  <select value={factory} onChange={e => setFactory(e.target.value)} className="w-full text-xs px-2 py-2 border border-gray-200 rounded-lg">
                    {userAllowedFactories.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Year</label>
                  <select value={year} onChange={e => setYear(parseInt(e.target.value))} className="w-full text-xs px-2 py-2 border border-gray-200 rounded-lg">
                    {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Columns</label>
                <button onClick={() => setExportDropOpen(!exportDropOpen)} className="w-full text-left text-xs px-3 py-2 border border-gray-200 rounded-lg bg-white flex items-center justify-between">
                  <span>{exportCols.length} of {(exportFieldMap[exportModule]||[]).length} selected</span>
                  <Menu size={14} />
                </button>
                {exportDropOpen && (
                  <div className="mt-1 p-2 border border-gray-200 rounded-lg bg-white max-h-60 overflow-y-auto">
                    {(exportFieldMap[exportModule]||[]).map(f => (
                      <label key={f.key} className="flex items-center gap-2 px-2 py-1 hover:bg-emerald-50 rounded cursor-pointer text-xs">
                        <input type="checkbox" checked={exportCols.includes(f.key)}
                          onChange={e => setExportCols(prev => e.target.checked ? [...prev, f.key] : prev.filter(k => k !== f.key))} />
                        {f.label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <button onClick={doExport} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold">
                <FileSpreadsheet size={14} /> Download CSV
              </button>
            </div>
          )}

                   {activeModule === 'user_management' && isSuper && (
                     <div className="mb-3 flex gap-2 border-b border-gray-200">
                       <button onClick={() => setAdminTab('users')} className={`px-3 py-2 text-xs font-semibold border-b-2 ${adminTab === 'users' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                         Users
                       </button>
                       <button onClick={() => setAdminTab('audit')} className={`px-3 py-2 text-xs font-semibold border-b-2 ${adminTab === 'audit' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                         Audit Logs
                       </button>
                     </div>
                   )}

                   {activeModule === 'user_management' && isSuper && adminTab === 'users' && (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                <h2 className="text-sm font-bold text-gray-800">User Management</h2>
                <div className="flex flex-wrap justify-end gap-2">
                  <button onClick={downloadDatabaseBackup} disabled={backupLoading} className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold">
                    <FileSpreadsheet size={14} /> {backupLoading ? 'Preparing Backup...' : 'Download Full Database Backup (CSV/Excel)'}
                  </button>
                  <button onClick={() => setNewUserOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold">
                    <Plus size={14} /> Add User
                  </button>
                </div>
              </div>
              {userLoading ? (
                <div className="p-4 text-xs text-emerald-600">Loading users...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-emerald-50/60 text-emerald-800">
                        <th className="px-3 py-2 text-left font-semibold">Name</th>
                        <th className="px-3 py-2 text-left font-semibold">Email</th>
                        <th className="px-3 py-2 text-left font-semibold">Role</th>
                        <th className="px-3 py-2 text-left font-semibold">Status</th>
                        <th className="px-3 py-2 text-left font-semibold">Modules</th>
                        <th className="px-3 py-2 text-left font-semibold">Units</th>
                        <th className="px-3 py-2 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allUsers.map((u, i) => (
                        <tr key={u.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                          <td className="px-3 py-2">{u.full_name}</td>
                          <td className="px-3 py-2">{u.email}</td>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${u.role === 'super_admin' ? 'bg-emerald-100 text-emerald-700' : u.role === 'editor' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
                              {u.role}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${u.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : u.status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                              {u.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-[10px] text-gray-500">{u.allowedModules.length} modules</td>
                          <td className="px-3 py-2 text-[10px] text-gray-500">{u.allowedUnits.length} units</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            {u.status !== 'approved' && <button onClick={() => setUserApproval(u, 'approved')} className="text-emerald-600 hover:underline text-[11px] mr-2">Approve</button>}
                            {u.status !== 'rejected' && u.role !== 'super_admin' && <button onClick={() => setUserApproval(u, 'rejected')} className="text-red-600 hover:underline text-[11px] mr-2">Reject</button>}
                            <button onClick={() => setEditingUser(u)} className="text-emerald-600 hover:underline text-[11px]">Edit</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

                                    {activeModule.startsWith('kpi_') && (
            <KpiManagement
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {activeModule.startsWith('bte_') && (
                         <BaselineTargetEvaluation
                activeSubModule={activeModule}
                selectedUnit={factory}
                unitFullName={UNIT_FULL_NAMES[factory] || factory}
                selectedYear={year.toString()}
                userRole={user?.role || 'viewer'}
              />
          )}

          {activeModule === 'lts_main' && (
                         <LongTermStrategy
                selectedUnit={factory}
                unitFullName={UNIT_FULL_NAMES[factory] || factory}
                selectedYear={year.toString()}
                userRole={user?.role || 'viewer'}
              />
          )}

          {activeModule === 'lp_tracking' && (
            <LicensePermitTracking
              activeSubModule="lp_social"
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {activeModule === 'legal_main' && (
            <LegalRequirementMonitoring
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {activeModule === 'sus_summary_main' && (
            <SustainabilitySummary
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {(activeModule === 'esg_social_compliance' || activeModule === 'esg_fire_safety' || activeModule === 'esg_administrative') && (
            <EsgDataTable
              key={`${activeModule}_${factory}_${year}`}
              subModule={activeModule}
              unit={factory}
              year={year}
              canEdit={canEdit && hasUnitAccess}
            />
          )}

          {activeModule === 'esg_human_resource' && (
            <HumanResource
              activeSubModule="hr_total_manpower"
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {activeModule === 'esg_mcd_data' && (
            <McdDataManagement
              activeSubModule="mcd_fabrics"
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {activeModule.startsWith('mcd_') && (
            <McdDataManagement
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {activeModule.startsWith('hr_') && (
            <HumanResource
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
            />
          )}

          {activeModule.startsWith('doc_') && (
                         <DocumentsModule
                activeSubModule={activeModule}
                selectedUnit={factory}
                unitFullName={UNIT_FULL_NAMES[factory] || factory}
                selectedYear={year.toString()}
                userRole={user?.role || 'viewer'}
              />
          )}

          {activeModule === 'excel_export' && (
            <CustomExcelExport
              selectedUnit={factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
              allowedUnits={userAllowedFactories}
              restGet={restGet}
            />
          )}

                  {activeModule.startsWith('fp_') && (
            <FactoryProfile
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              userRole={user?.role || 'viewer'}
              restGet={restGet}
              restSet={restSet as any}
              
            />
          )}


          {activeModule.startsWith('inv_') && (
            <InventoryManagement
              activeSubModule={activeModule}
              selectedUnit={factory}
              selectedYear={year.toString()}
              userRole={user?.role || 'viewer'}
              restGet={restGet}
              restSet={restSet}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsPanel
              currentThemeId={localStorage.getItem('portal_theme') || 'emerald'}
              onThemeChange={(newTheme: any) => {
                const id = typeof newTheme === 'string' ? newTheme : newTheme.id;
                localStorage.setItem('portal_theme', id);
                window.location.reload();
              }}
              userRole={user?.role || 'viewer'}
              restGet={restGet}
            />
          )}
          </>}
        </main>
      </div>

      {/* EDIT USER MODAL */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold">Edit User</h3>
              <button onClick={() => setEditingUser(null)}><X size={18} /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Full Name</label>
                <input value={editingUser.full_name} onChange={e => setEditingUser({ ...editingUser, full_name: e.target.value })} className="w-full px-2 py-1.5 border border-gray-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Role</label>
                <select value={editingUser.role} onChange={e => setEditingUser({ ...editingUser, role: e.target.value as Role })} className="w-full px-2 py-1.5 border border-gray-200 rounded-lg">
                  <option value="super_admin">super_admin</option>
                  <option value="editor">editor</option>
                  <option value="viewer">viewer</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Modules</label>
                <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
                  {MODULE_PERMISSION_OPTIONS.map(option => (
                    <label key={option.id} className="flex items-center gap-2 text-[11px]">
                      <input type="checkbox" checked={editingUser.allowedModules.includes(option.id)}
                        onChange={e => setEditingUser({ ...editingUser, allowedModules: e.target.checked ? [...editingUser.allowedModules, option.id] : editingUser.allowedModules.filter(x => x !== option.id) })} />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Units</label>
                <div className="grid grid-cols-3 gap-1">
                  {FACTORIES.map(f => (
                    <label key={f} className="flex items-center gap-2 text-[11px]">
                      <input type="checkbox" checked={editingUser.allowedUnits.includes(f)}
                        onChange={e => setEditingUser({ ...editingUser, allowedUnits: e.target.checked ? [...editingUser.allowedUnits, f] : editingUser.allowedUnits.filter(x => x !== f) })} />
                      {f}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setEditingUser(null)} className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg">Cancel</button>
              <button onClick={saveUserEdit} className="px-3 py-1.5 text-xs bg-emerald-600 text-white rounded-lg font-semibold">Save</button>
            </div>
          </div>
        </div>
      )}

      {activeModule === 'user_management' && isSuper && adminTab === 'audit' && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <div>
              <h2 className="text-sm font-bold text-gray-800">Audit Logs</h2>
              <p className="text-xs text-gray-500">{auditLogs.length} event(s)</p>
            </div>
            <button onClick={() => void loadAuditLogs()} disabled={auditLoading} className="px-3 py-1.5 text-xs font-semibold border border-gray-200 rounded-lg disabled:opacity-60">
              {auditLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
          {auditLogError && <p role="alert" className="px-4 py-3 text-xs text-red-700 bg-red-50">{auditLogError}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-emerald-50/60 text-emerald-800">
                  <th className="px-3 py-2 text-left font-semibold">Timestamp</th>
                  <th className="px-3 py-2 text-left font-semibold">User Email</th>
                  <th className="px-3 py-2 text-left font-semibold">Role</th>
                  <th className="px-3 py-2 text-left font-semibold">Unit</th>
                  <th className="px-3 py-2 text-left font-semibold">Module</th>
                  <th className="px-3 py-2 text-left font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {auditLoading && <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">Loading audit logs...</td></tr>}
                {!auditLoading && auditLogs.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">No audit logs found.</td></tr>}
                {!auditLoading && auditLogs.map((entry, index) => (
                  <tr key={entry.id || `${entry.timestamp}-${index}`} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                    <td className="px-3 py-2 whitespace-nowrap">{entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}</td>
                    <td className="px-3 py-2">{entry.userEmail || '—'}</td>
                    <td className="px-3 py-2">{entry.role || '—'}</td>
                    <td className="px-3 py-2">{entry.unit || '—'}</td>
                    <td className="px-3 py-2">{entry.module || '—'}</td>
                    <td className="px-3 py-2">{entry.action || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* NEW USER MODAL */}
      {newUserOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold">Add New User</h3>
              <button onClick={() => setNewUserOpen(false)}><X size={18} /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Full Name</label>
                <input value={newUser.full_name} onChange={e => setNewUser({ ...newUser, full_name: e.target.value })} className="w-full px-2 py-1.5 border border-gray-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Email</label>
                <input value={newUser.email} onChange={e => setNewUser({ ...newUser, email: e.target.value })} className="w-full px-2 py-1.5 border border-gray-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Password</label>
                <input type="password" value={newUser.password || ''} onChange={e => setNewUser({ ...newUser, password: e.target.value })} className="w-full px-2 py-1.5 border border-gray-200 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Role</label>
                <select value={newUser.role} onChange={e => setNewUser({ ...newUser, role: e.target.value as Role })} className="w-full px-2 py-1.5 border border-gray-200 rounded-lg">
                  <option value="super_admin">super_admin</option>
                  <option value="editor">editor</option>
                  <option value="viewer">viewer</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Modules</label>
                <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
                  {MODULE_PERMISSION_OPTIONS.map(option => (
                    <label key={option.id} className="flex items-center gap-2 text-[11px]">
                      <input type="checkbox" checked={newUser.allowedModules.includes(option.id)}
                        onChange={e => setNewUser({ ...newUser, allowedModules: e.target.checked ? [...newUser.allowedModules, option.id] : newUser.allowedModules.filter(x => x !== option.id) })} />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Units</label>
                <div className="grid grid-cols-3 gap-1">
                  {FACTORIES.map(f => (
                    <label key={f} className="flex items-center gap-2 text-[11px]">
                      <input type="checkbox" checked={newUser.allowedUnits.includes(f)}
                        onChange={e => setNewUser({ ...newUser, allowedUnits: e.target.checked ? [...newUser.allowedUnits, f] : newUser.allowedUnits.filter(x => x !== f) })} />
                      {f}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setNewUserOpen(false)} className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg">Cancel</button>
              <button onClick={addNewUser} className="px-3 py-1.5 text-xs bg-emerald-600 text-white rounded-lg font-semibold">Create</button>
            </div>
          </div>
        </div>
      )}

      {/* PERMANENT DEVELOPER CREDIT & SUPPORT FOOTER */}
      <footer className="shrink-0 text-center text-[11px] text-gray-400 py-3 border-t border-gray-100 bg-white">
        © 2026 Sustainability Portal • Designed &amp; Developed by Md. Mahfuj Rahman Rasel | Support: +880 1705-472581
      </footer>
    </div>
  );
};

// ============================================================
// LOGIN SCREEN
// ============================================================
const ApprovalStatusScreen: React.FC<{ status: UserStatus; onLogout: () => void }> = ({ status, onLogout }) => (
  <div className="min-h-screen flex items-center justify-center bg-emerald-50 px-4">
    <div className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-8 text-center shadow-xl">
      <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
        {status === 'pending' ? <Clock size={26} /> : <AlertCircle size={26} />}
      </div>
      <h1 className="text-xl font-bold text-gray-800">
        {status === 'pending' ? 'Waiting for Admin Approval' : 'Account Not Approved'}
      </h1>
      <p className="mt-2 text-sm text-gray-600">
        {status === 'pending'
          ? 'Your account is pending review. You will be able to access the portal after a Super Admin approves your account.'
          : 'Your account was rejected. Please contact a Super Admin for assistance.'}
      </p>
      <button onClick={onLogout} className="mt-6 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
        Return to Sign In
      </button>
    </div>
  </div>
);

const LoginScreen: React.FC<{ onLogin: (u: UserRecord) => void; initialError?: string }> = ({ onLogin, initialError }) => {
  const [mode, setMode] = useState<'signin'|'signup'|'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError || '');
  const [notice, setNotice] = useState('');

  const handleSignin = async () => {
    setError('');
    setNotice('');
    if (!email.trim() || !password) { setError('Email and password are required.'); return; }
    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const matches = await restQuery('users', [{ field: 'email', value: normalizedEmail }]);
      const profile = matches.find((match: any) => match.id === credential.user.uid) || matches[0];
      if (!profile) {
        await signOut(auth);
        setError('Your account profile could not be found. Please contact an administrator.');
        return;
      }
      const u = normalizeUser(profile);
      u.id = profile.id || credential.user.uid;
      if (u.status === 'rejected') {
        await signOut(auth);
        setError('Your account has been rejected. Please contact an administrator.');
        return;
      }
      onLogin(u);
    } catch (e: any) {
      const message = e?.code === 'auth/invalid-credential' || e?.code === 'auth/user-not-found' || e?.code === 'auth/wrong-password'
        ? 'Invalid email or password.'
        : e?.code === 'auth/network-request-failed'
          ? 'Network offline. Check your connection and try again.'
          : e?.message || 'Sign in failed.';
      setError(message);
    }
    finally { setLoading(false); }
  };

  const handleSignup = async () => {
    setError('');
    setNotice('');
    if (!email.trim() || !password || !fullName.trim()) { setError('All fields are required.'); return; }
    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      const newUser: Omit<UserRecord,'id'> = {
        email: normalizedEmail,
        full_name: fullName.trim(),
        role: 'viewer',
        status: 'pending',
        allowedModules: [],
        allowedUnits: [],
      };
      try {
        await restSet('users', credential.user.uid, newUser);
      } catch (saveError) {
        try {
          await deleteUser(credential.user);
        } catch (cleanupError) {
          throw new Error(`Account profile could not be saved, and the temporary Auth account could not be removed: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`);
        }
        throw saveError;
      }
      const u: UserRecord = { id: credential.user.uid, ...newUser };
      onLogin(u);
    } catch (e: any) { setError(e.message || 'Sign up failed.'); }
    finally { setLoading(false); }
  };

  const handlePasswordReset = async () => {
    setError('');
    setNotice('');
    if (!email.trim()) { setError('Enter your account email first.'); return; }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim().toLowerCase());
      setNotice('If an account exists for this email, a password reset link has been sent.');
    } catch (e: any) {
      if (e?.code === 'auth/user-not-found') {
        setNotice('If an account exists for this email, a password reset link has been sent.');
      } else {
        setError(e?.code === 'auth/network-request-failed' ? 'Network offline. Check your connection and try again.' : e.message || 'Password reset failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col relative">
      <img 
        src="https://i.ibb.co/8nj060LX/epyllion.png" 
        alt="Epyllion Group" 
        className="h-12 w-auto object-contain fixed top-5 left-6" 
      />
      <div className="flex-1 flex items-center justify-center px-4 py-10 mt-10">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-2xl shadow-xl shadow-emerald-100/60 border border-emerald-100 p-8">
            <div className="flex flex-col items-center mb-6">
              <h1 className="text-2xl font-bold text-gray-800">Sustainability Portal</h1>
              <p className="text-sm text-emerald-600 mt-1">
                {mode === 'signin' ? 'Sign in to your account' : mode === 'signup' ? 'Create a new account' : 'Reset your password'}
              </p>
            </div>
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0" /> <span>{error}</span>
              </div>
            )}
            {notice && <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{notice}</div>}
            <div className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Full Name</label>
                  <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="John Doe"
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400" />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400" />
              </div>
              {mode !== 'reset' && <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Password</label>
                <div className="relative">
                  <input type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••"
                    className="w-full px-3 py-2.5 pr-10 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400" />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-emerald-600">
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>}
              <button onClick={mode === 'signin' ? handleSignin : mode === 'signup' ? handleSignup : handlePasswordReset} disabled={loading}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm shadow-md shadow-emerald-200">
                {loading ? 'Please wait...' : mode === 'signin' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'}
              </button>
            </div>
            <div className="mt-5 text-center text-sm text-gray-500">
              {mode === 'signin' && (
                <div className="space-y-2">
                  <div>Don't have an account? <button onClick={() => { setMode('signup'); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Sign Up</button></div>
                  <button onClick={() => { setMode('reset'); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Forgot Password?</button>
                </div>
              )}
              {mode === 'signup' && (
                <>Already have an account? <button onClick={() => { setMode('signin'); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Sign In</button></>
              )}
              {mode === 'reset' && (
                <button onClick={() => { setMode('signin'); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Back to Sign In</button>
              )}
            </div>
            {mode === 'signup' && <div className="mt-4 p-3 rounded-lg bg-emerald-50/60 border border-emerald-100 text-[11px] text-emerald-700">
              <Shield size={12} className="inline mr-1" />New accounts require administrator approval before access.
            </div>}
          </div>
        </div>
      </div>
      <footer className="text-center text-[11px] text-gray-400 py-5 border-t border-gray-100">
        © 2026 Sustainability Portal • Designed &amp; Developed by Md. Mahfuj Rahman Rasel | Support: +880 1705-472581
      </footer>
    </div>
  );
};

export default App;