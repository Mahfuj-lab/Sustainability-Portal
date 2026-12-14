import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  Leaf, LogOut, Users, Settings, BarChart3, Zap, Flame, Factory,
  FileSpreadsheet, Save, X, Check, AlertCircle, Menu, Eye, EyeOff, Shield, Plus,
  ChevronDown, ChevronRight, Box, TrendingUp, Target, Globe, FileCheck, Scale, FolderOpen,
  Home, Droplets, Recycle, Cloud, Fuel, Sun, Cog, Wind, Snowflake, FlaskConical, Truck,
  Trash2, Waves, Boxes, ClipboardList, Building2, Clock, LayoutGrid, SlidersHorizontal,
  Activity, Layers, ShieldCheck, RefreshCw, ArrowLeft, ArrowUpRight, ArrowDownRight,
  Search, Volume2, VolumeX, HeartHandshake
} from 'lucide-react';
import InventoryManagement from './modules/InventoryManagement';
import SettingsPanel, { isDataLocked, THEMES } from './modules/SettingsPanel';
import UserManagement from './modules/UserManagement';
import FactoryProfile from './modules/FactoryProfile';
import KpiManagement from './modules/KpiManagement';
import BaselineTargetEvaluation from './modules/BaselineTargetEvaluation';
import LongTermStrategy from './modules/LongTermStrategy';
import LicensePermitTracking from './modules/LicensePermitTracking';
import LegalRequirementMonitoring from './modules/LegalRequirementMonitoring';
import MrslRslMonitoring from './modules/MrslRslMonitoring';
import SustainabilitySummary from './modules/SustainabilitySummary';
import McdDataManagement from './modules/McdDataManagement';
import ProcessWiseElectricityBreakdown from './modules/ProcessWiseElectricityBreakdown';
import HumanResource from './modules/HumanResource';
import OverTimeMonitoring from './modules/OverTimeMonitoring';
import WelfareCounselling from './modules/WelfareCounselling';
import GeneralStoreMonitoring from './modules/GeneralStoreMonitoring';
import { HR_KPI_OPTIONS, HR_RICH_KPI_IDS, useHrManpowerLive, type HrRichSnapshot } from './modules/TotalManpowerManager';
import DocumentsModule from './modules/DocumentsModule';
import CorporateCalendar from './modules/CorporateCalendar';
import AuditFileManager, { auditTickerMessages, loadAuditCapSummary } from './modules/AuditFileManager';
import CustomExcelExport from './modules/CustomExcelExport';
import { UNIT_DIRECTORY as FACTORY_DIRECTORY } from './utils/unitDirectory';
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

const FS_TTL=180000,fsM=new Map();const rC=(k:string,ig:boolean)=>{const m=fsM.get(k);if(m&&(ig||Date.now()-m.t<FS_TTL))return{h:1,d:m.d};try{const p=JSON.parse(localStorage.getItem('fsc_'+k)||'0');if(p&&(ig||Date.now()-p.t<FS_TTL)){fsM.set(k,p);return{h:1,d:p.d}}}catch{}return{h:0}};const wC=(k:string,d:any)=>{const e={t:Date.now(),d};fsM.set(k,e);try{localStorage.setItem('fsc_'+k,JSON.stringify(e))}catch{}};const invC=(p:string)=>{const col=p.split('/')[0];for(const k of [...fsM.keys()])if(k.includes(p)||k.includes('l:'+col))fsM.delete(k);try{Object.keys(localStorage).forEach(k=>{if(k.startsWith('fsc_')&&(k.includes(p)||k.includes('l:'+col)))localStorage.removeItem(k)})}catch{}};
const clearAllFsCache=()=>{fsM.clear();try{Object.keys(localStorage).filter(k=>k.startsWith('fsc_')).forEach(k=>localStorage.removeItem(k))}catch{}};
// Force-refresh read (inner "Sync" buttons): clears every fsc_* entry, bypasses stale cache and, unlike restGet, throws on HTTP 429 so the caller can warn the user.
const restGetFresh = async (path: string) => {
  clearAllFsCache();
  const r = await firestoreRequest(path);
  if (r.status === 404) { wC('g:' + path, null); return null; }
  if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Firestore quota exceeded (HTTP 429)' : `GET ${path} failed: ${r.status}`), { status: r.status });
  const j = await r.json(), res = { id: j.name?.split('/').pop(), ...fromFSFields(j.fields || {}) };
  wC('g:' + path, res);
  return res;
};
const restGet = async (path: string) => {
  const ck = 'g:' + path, f = rC(ck, false);
  if (f.h) return f.d;
  try {
    const r = await firestoreRequest(path);
    if (r.status === 404) { wC(ck, null); return null; }
    if (!r.ok) {
      const s = rC(ck, true);
      if (s.h) return s.d;
      // 429 / other fail: never cache empty fallback
      if (r.status === 429) return null;
      throw new Error('GET ' + path + ' failed: ' + r.status);
    }
    const j = await r.json(), res = { id: j.name?.split('/').pop(), ...fromFSFields(j.fields || {}) };
    wC(ck, res);
    return res;
  } catch (e) {
    // Network / parse errors: prefer stale cache; never cache null fallback
    const s = rC(ck, true);
    if (s.h) return s.d;
    return null;
  }
};

const restList = async (collectionId: string): Promise<any[]> => {
  const ck = 'l:' + collectionId, f = rC(ck, false);
  if (f.h) return f.d;
  try {
    const docs: any[] = [];
    let pt = '';
    do {
      const p = new URLSearchParams({ pageSize: '1000' });
      if (pt) p.set('pageToken', pt);
      const r = await firestoreRequest(collectionId + '?' + p);
      if (!r.ok) {
        if (r.status === 404) { wC(ck, []); return []; }
        const s = rC(ck, true);
        if (s.h) return s.d;
        // 429 / other fail: never cache empty fallback
        if (r.status === 429) return [];
        throw new Error('LIST ' + collectionId + ' failed: ' + r.status);
      }
      const j = await r.json();
      docs.push(...(j.documents || []).map((d: any) => ({ id: d.name?.split('/').pop(), ...fromFSFields(d.fields || {}) })));
      pt = j.nextPageToken || '';
    } while (pt);
    wC(ck, docs);
    return docs;
  } catch (e) {
    // Network / parse errors: prefer stale cache; never cache [] fallback
    const s = rC(ck, true);
    if (s.h) return s.d;
    return [];
  }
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
    const documents = await restList(collection).catch(() => []);
    for (const document of documents) {
      const { id, ...data } = document;
      exported.push({ collection, id: String(id || ''), data });
      pendingCollections.push(...(await restListCollectionIds(`${collection}/${id}`)));
    }
  }
  return exported;
};

const restSet = async (collectionId: string, docId: string, data: any) => {
  invalidateLiveSearchCache();
  const r = await firestoreRequest(`${collectionId}/${docId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFSFields(data) }),
  });
  if (!r.ok) throw new Error(`SET failed: ${r.status} ${await r.text()}`);
  await logWriteWithNotification(collectionId, data);
  if (collectionId === 'inventory_data' || collectionId === 'esg_data') {
    try {
      await recordPortalActivity(data, docId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('The data was saved, but its portal activity event could not be recorded.', error);
      window.dispatchEvent(new CustomEvent('portal-audit-error', { detail: message }));
    }
  }
  return true;
};

const restPatch = async (collectionId: string, docId: string, data: any) => {
  invalidateLiveSearchCache();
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

const restDelete = async (collectionId: string, docId: string) => {
  invalidateLiveSearchCache();
  const r = await firestoreRequest(`${collectionId}/${docId}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) throw new Error(`DELETE ${collectionId}/${docId} failed: ${r.status} ${await r.text()}`);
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

const recordPortalActivity = async (data: Record<string, any>, documentId: string) => {
  const session = safeParse(localStorage.getItem('sp_session')) || {};
  const payload = data.data && typeof data.data === 'object' ? data.data : data.config && typeof data.config === 'object' ? data.config : data;
  const changedPaths: string[] = [];
  const collectPaths = (value: any, path = '') => {
    if (changedPaths.length >= 12 || value === null || value === undefined) return;
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (changedPaths.length < 12) collectPaths(item, `${path}[${index + 1}]`);
      });
    } else if (typeof value === 'object') {
      Object.entries(value).forEach(([key, child]) => {
        if (changedPaths.length < 12 && !['updatedAt', 'unit', 'year', 'moduleId', 'subModule'].includes(key)) {
          collectPaths(child, path ? `${path}.${key}` : key);
        }
      });
    } else if (path) {
      changedPaths.push(path);
    }
  };
  collectPaths(payload);
  const eventId = `data_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const event = {
    id: eventId,
    timestamp: new Date().toISOString(),
    userName: session.full_name || session.name || session.email || 'Unknown user',
    userEmail: session.email || '',
    role: session.role || '',
    unit: data.unit || data.factory || session.allowedUnits?.[0] || '',
    module: data.moduleId || data.subModule || documentId,
    year: String(data.year || ''),
    action: 'Data Update',
    summary: changedPaths.length ? `Updated fields/rows: ${changedPaths.join(', ')}` : 'Updated saved records.',
    device: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    status: 'Completed',
  };
  await persistPortalActivityEvent(event);
};

const persistPortalActivityEvent = async (event: Record<string, any>) => {
  const stored = safeParse(localStorage.getItem('portal_activity_logs'));
  const events = Array.isArray(stored) ? stored : [];
  const next = [event, ...events.filter(item => item?.id !== event.id)].slice(0, 5000);
  localStorage.setItem('portal_activity_logs', JSON.stringify(next));
  await restSet('portal_activity_logs', event.id, event);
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
type Role = 'super_admin' | 'admin' | 'editor' | 'viewer';
type ModulePermission = 'editor' | 'viewer';
type UserStatus = 'pending' | 'approved' | 'rejected';
interface UserRecord {
  id?: string;
  email: string;
  phone?: string;
  lastLoginAt?: string | number;
  password?: string;
  full_name: string;
  role: Role;
  status: UserStatus;
  allowedModules: string[];
  allowedUnits: string[];
  modulePermissions: Record<string, ModulePermission>;
  moduleAccess: Record<string, 'edit_export' | 'view_export' | 'none'>;
  settingsAccess: Record<string, 'none' | 'view' | 'edit'>;
  searchAccess?: boolean;
  voiceAiAccess?: boolean;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

// Backward-compatible permission aliases (old module ids -> restructured ids)
const LEGACY_PERMISSION_MAP: Record<string, string[]> = {
  mcd_data_management: ['esg_data_management'],
  mcd_fabrics: ['esg_mcd_fabrics'],
  mcd_accessories: ['esg_mcd_accessories'],
  legal_requirement: ['license_permit'],
  lp_social: ['lp_tracking'],
  lp_environment: ['lp_tracking'],
  human_resource: ['esg_human_resource'],
  hr_total_manpower: ['esg_human_resource', 'hr_summary'],
  kpi_normalized: ['kpi_environmental'],
  kpi_absolute: ['kpi_environmental'],
};

const FIFTEEN_DAYS_MS = 15 * 24 * 60 * 60 * 1000;

const requiresInactivityVerification = (user: UserRecord, now = Date.now()): boolean => {
  if (String(user.role).trim().toLowerCase() === 'super_admin') return false;
  const lastLogin = typeof user.lastLoginAt === 'number'
    ? user.lastLoginAt
    : Date.parse(String(user.lastLoginAt || ''));
  return Number.isFinite(lastLogin) && now - lastLogin >= FIFTEEN_DAYS_MS;
};

const updateLastLogin = async (user: UserRecord, uid: string): Promise<UserRecord> => {
  const lastLoginAt = new Date().toISOString();
  await restPatch('users', uid, { lastLoginAt });
  return { ...user, id: uid, lastLoginAt };
};

const normalizeUser = (raw: any): UserRecord => {
  const safeRaw = { ...(raw || {}) };
  delete safeRaw.password;
  const storedModules: string[] = Array.isArray(raw?.allowedModules) ? raw.allowedModules
    : Array.isArray(raw?.allowed_modules) ? raw.allowed_modules : [];
  const allowedModules: string[] = Array.from(new Set(
    storedModules.flatMap((id: string) => [id, ...(LEGACY_PERMISSION_MAP[id] || [])]),
  ));
  const rawPermissions = raw?.modulePermissions && typeof raw.modulePermissions === 'object'
    ? raw.modulePermissions
    : raw?.module_permissions && typeof raw.module_permissions === 'object' ? raw.module_permissions : {};
  const modulePermissions = Object.fromEntries(
    Object.entries(rawPermissions).filter(([id, permission]) =>
      MODULE_PERMISSION_OPTIONS.some(option => option.id === id)
      && (permission === 'editor' || permission === 'viewer')),
  ) as Record<string, ModulePermission>;
  const rawAccess = raw?.moduleAccess && typeof raw.moduleAccess === 'object' ? raw.moduleAccess : null;
  const moduleAccess = Object.fromEntries(
    MODULE_PERMISSION_OPTIONS.map(option => {
      const explicit = rawAccess?.[option.id];
      if (explicit === 'edit_export' || explicit === 'view_export' || explicit === 'none') return [option.id, explicit];
      const parent = MODULES.find(module => module.subModules.some(sub => sub.id === option.id));
      const parentId = parent?.id || (option.id === 'esg_mcd_accessories' || option.id === 'esg_mcd_fabrics' ? 'esg_mcd_data' : undefined);
      const parentAccess = parentId ? rawAccess?.[parentId] : undefined;
      if (parentAccess === 'edit_export' || parentAccess === 'view_export' || parentAccess === 'none') return [option.id, parentAccess];
      const legacyPermission = modulePermissions[option.id] || (parentId ? modulePermissions[parentId] : undefined);
      if (!storedModules.includes(option.id) && !allowedModules.includes(option.id) && !(parentId && (storedModules.includes(parentId) || allowedModules.includes(parentId)))) return [option.id, 'none'];
      return [option.id, raw?.role === 'viewer' || legacyPermission === 'viewer' ? 'view_export' : 'edit_export'];
    }),
  ) as UserRecord['moduleAccess'];
  const rawSettingsAccess = raw?.settingsAccess && typeof raw.settingsAccess === 'object' && Object.keys(raw.settingsAccess).length
    ? raw.settingsAccess
    : null;
  const legacySettingsLevel = raw?.role === 'editor' && modulePermissions.settings === 'editor' ? 'edit'
    : allowedModules.includes('settings') ? 'view' : 'none';
  const settingsAccess = Object.fromEntries(
    ['theme', 'emission_factors', 'unit_lock', 'alert_rules', 'bulk_operations', 'ai_scheduler', 'calendar_reminders', 'hero_ticker']
      .map(key => [key, raw?.role === 'super_admin' ? 'edit'
        : rawSettingsAccess
          ? (rawSettingsAccess[key] === 'view' || rawSettingsAccess[key] === 'edit' ? rawSettingsAccess[key] : 'none')
          : legacySettingsLevel]),
  ) as UserRecord['settingsAccess'];
  const allowedUnits = Array.isArray(raw?.allowedUnits) ? raw.allowedUnits
    : Array.isArray(raw?.allowed_factories) ? raw.allowed_factories : [];
  return {
    ...safeRaw,
    role: raw?.role === 'super_admin' ? 'super_admin'
      : raw?.role === 'admin' || raw?.role === 'unit_admin' ? 'admin'
        : raw?.role === 'editor' || raw?.role === 'entry_user' ? 'editor' : 'viewer',
    status: raw?.role === 'super_admin' || raw?.status === 'active' || raw?.status === 'approved'
      ? 'approved'
      : raw?.status === 'pending' ? 'pending' : raw?.status === 'rejected' ? 'rejected' : 'approved',
    allowedModules: Array.from(new Set([
      ...allowedModules.filter((id: unknown) => id === 'dashboard' || MODULE_PERMISSION_OPTIONS.some(option => option.id === id)),
      ...Object.keys(modulePermissions),
    ])),
    allowedUnits: allowedUnits.filter((unit: unknown) => typeof unit === 'string' && FACTORIES.includes(unit)),
    modulePermissions,
    moduleAccess,
    settingsAccess,
    searchAccess: raw?.searchAccess === true,
    voiceAiAccess: raw?.voiceAiAccess === true,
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
  shipPcs?: Record<string, number | string>; shipKg?: Record<string, number | string>; shipSam?: Record<string, number | string>;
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
const GROUP_ALLOWED_MODULES = ['dashboard', 'user_management', 'settings', 'doc_calendar', 'doc_audit_file'];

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
      { id: 'inv_process_electricity', label: 'Process Wise Electricity Breakdown' },
      { id: 'inv_ghg_summary', label: 'GHG Emission Summary (Scope 1, 2, 3)' },
    ],
  },
  {
    id: 'kpi_mgmt',
    label: 'KPI Management',
    icon: TrendingUp,
    subModules: [
      { id: 'kpi_environmental', label: 'Environmental KPI' },
      { id: 'kpi_administrative', label: 'Administrative KPI' },
      { id: 'kpi_hr', label: 'HR KPI' },
      { id: 'kpi_compliance', label: 'Compliance KPI' },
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
      { id: 'mrsl_rsl_monitoring', label: 'MRSL / RSL Monitoring' },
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
      { id: 'hr_summary', label: 'Summary' },
      { id: 'hr_total_manpower', label: 'Total Manpower' },
      { id: 'hr_ot_monitoring', label: 'Over Time (OT) Monitoring' },
      { id: 'hr_gate_pass', label: 'Gate pass Report' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Building2,
    subModules: [
      { id: 'admin_general_store', label: 'General Store Monitoring' },
      // future Administration sub-modules: add them here, e.g. { id: 'admin_xxx', label: 'Xxx' }
    ],
  },
  {
    id: 'welfare_counselling',
    label: 'Welfare & Counselling',
    icon: HeartHandshake,
    subModules: [
      { id: 'wc_counselling', label: 'Counselling' },
      { id: 'wc_maternity', label: 'Maternity' },
      { id: 'wc_grievance', label: 'Grievance' },
      { id: 'wc_injury_register', label: 'Injury Register' },
      { id: 'wc_benefit', label: 'Benefit' },
      { id: 'wc_others', label: 'Others' },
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
      { id: 'doc_calendar', label: 'Calendar' },
      { id: 'doc_audit_file', label: 'Audit File' },
    ],
  },
];

const MODULE_PERMISSION_OPTIONS = [
  ...MODULES.flatMap(module => [
    { id: module.id, label: module.label },
    ...module.subModules.map(subModule => ({
      id: subModule.id,
      label: subModule.id === 'admin_general_store' ? '↳ Admin — General Store Monitoring' : `${module.label} / ${subModule.label}`,
    })),
  ]),
  { id: 'excel_export', label: 'Custom Excel Export' },
  { id: 'settings', label: 'Settings' },
  { id: 'esg_mcd_accessories', label: 'ESG Data Management / MCD Data — Accessories & Trims' },
  { id: 'esg_mcd_fabrics', label: 'ESG Data Management / MCD Data — Fabrics Input' },
];

// ============================================================
// HELPERS
// ============================================================
const n = (v: any): number => { const x = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : parseFloat(v); return isNaN(x) ? 0 : x; };
const sumNumericTree = (value: any): number => {
  if (Array.isArray(value)) return value.reduce((total, item) => total + sumNumericTree(item), 0);
  if (value && typeof value === 'object') return Object.values(value).reduce<number>((total, item) => total + sumNumericTree(item), 0);
  return n(value);
};
const fmt = (v: number, d = 2): string => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const safeParse = (s: string | null): any => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
const ssGet = (k: string): string | null => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssSet = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch {} };
const requestPortalAi = async (payload: Record<string, unknown>): Promise<string> => {
  const response = await fetch('/api/gemini-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json() as { reply?: string; error?: string };
  if (!response.ok) throw new Error(result.error || `AI request failed (${response.status}).`);
  const reply = String(result.reply || '').trim();
  if (!reply) throw new Error('The AI service returned an empty response.');
  return reply;
};

/** Last year offered in the AI search dropdown; grows automatically once the calendar passes 2030. */
const LAST_SEARCH_YEAR = Math.max(2030, new Date().getFullYear() + 1);
/** Year options for the AI search dropdown. 0 = All Years. */
const SEARCH_YEARS = [0, ...Array.from({ length: LAST_SEARCH_YEAR - 2022 }, (_, index) => 2023 + index)];

/** Firestore snapshot of one or more units is reused for 30 seconds; every save clears it. */
const LIVE_SEARCH_TTL = 30000;
let liveSearchCache: { key: string; at: number; records: SavedWorkspaceRecord[] } | null = null;
const invalidateLiveSearchCache = () => { liveSearchCache = null; };

/** Every Firestore inventory document for the units (all years, all modules), plus gate pass and manpower registers. */
const fetchFirestoreSearchRecords = async (units: string[]): Promise<SavedWorkspaceRecord[]> => {
  const reads = units.map(async unit => {
    const unitId = unit.replace(/[^A-Za-z0-9_-]+/g, '_');
    const [inventory, gatePass, manpower] = await Promise.all([
      restQuery('inventory_data', [{ field: 'unit', value: unit }]).catch(() => []),
      restGet(`hr_gate_pass_${unitId}/register`).catch(() => null),
      restGet(`hr_manpower/${unit}_latest`).catch(() => null),
    ]);
    let list: unknown = null;
    try { list = gatePass?.payload ? JSON.parse(gatePass.payload) : null; } catch { list = null; }
    const records: SavedWorkspaceRecord[] = (inventory as any[]).map(doc => ({ ...doc, unit: doc.unit || unit, moduleId: doc.moduleId || doc.id?.split('_').slice(2).join('_') }));
    if (Array.isArray(list)) records.push({ unit, moduleId: 'hr_gate_pass', data: { records: list.slice(-300) } });
    if (manpower?.date) records.push({ unit, moduleId: 'hr_total_manpower', data: manpower });
    return records;
  });
  return (await Promise.all(reads)).flat();
};

/** Device copies of every saved inventory draft (all years, all modules) plus gate pass and manpower. Always read fresh. */
const scanLocalSearchRecords = (units: string[]): SavedWorkspaceRecord[] => {
  const records: SavedWorkspaceRecord[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const draft = key ? parseInventoryStorageKey(key) : null;
      if (key && draft && units.includes(draft.unit)) {
        const data = safeParse(localStorage.getItem(key));
        if (data && typeof data === 'object') records.push({ unit: draft.unit, year: draft.year, moduleId: draft.moduleId, data });
      }
    }
  } catch (error) {
    console.error('Could not scan local search drafts.', error);
  }
  units.forEach(unit => {
    const unitId = unit.replace(/[^A-Za-z0-9_-]+/g, '_');
    const gatePass = safeParse(localStorage.getItem(`hr_gate_pass_${unitId}`))?.records;
    if (Array.isArray(gatePass)) records.push({ unit, moduleId: 'hr_gate_pass', data: { records: gatePass.slice(-300) } });
    const manpower = safeParse(localStorage.getItem(`hr_manpower_latest_${unit}`));
    if (manpower) records.push({ unit, moduleId: 'hr_total_manpower', data: manpower });
  });
  return records;
};

/** Live records for the AI prompt: device copies first (freshest on this device), then Firestore fills gaps from other devices. */
const loadLiveSearchRecords = async (units: string[]): Promise<SavedWorkspaceRecord[]> => {
  const key = [...units].sort().join('|');
  if (!liveSearchCache || liveSearchCache.key !== key || Date.now() - liveSearchCache.at >= LIVE_SEARCH_TTL) {
    liveSearchCache = { key, at: Date.now(), records: await fetchFirestoreSearchRecords(units) };
  }
  const local = scanLocalSearchRecords(units);
  const seen = new Set(local.map(record => `${record.unit}|${record.year ?? ''}|${record.moduleId}`));
  return [...local, ...liveSearchCache.records.filter(record => !seen.has(`${record.unit}|${record.year ?? ''}|${record.moduleId}`))];
};

interface SavedWorkspaceRecord {
  id?: string;
  unit?: string;
  year?: string | number;
  moduleId?: string;
  subModule?: string;
  data?: any;
  config?: any;
  rows?: any;
  [key: string]: any;
}

interface DataQualityAlert {
  id: string;
  message: string;
  unit: string;
  year: string;
  moduleId: string;
  month?: string;
  value?: string;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_INDEX = (value: unknown): number => {
  const text = String(value ?? '').trim().toLowerCase();
  return MONTH_NAMES.findIndex(month => month.toLowerCase() === text.slice(0, 3));
};

const moduleDisplayName = (moduleId: string): string => {
  const id = (moduleId || '').toLowerCase();
  if (/doc_calendar/.test(id)) return 'Corporate Calendar';
  if (/doc_audit_file/.test(id)) return 'Audit File & CAP Command Center';
  if (/hr_summary|hr_total_manpower|human_resource/.test(id)) return 'Human Resource — Summary';
  if (/production|prod_ops/.test(id)) return 'Production & Operations';
  if (/electric|solar/.test(id)) return 'Purchase Electricity & Solar';
  if (/natural|fuel|diesel|boiler/.test(id)) return 'Natural Gas, Diesel & Vehicles';
  if (/water/.test(id)) return 'Water Withdrawal';
  if (/wastewater|etp/.test(id)) return 'Wastewater & ETP';
  if (/waste/.test(id)) return 'Waste Management';
  if (/bte_target|baseline/.test(id)) return 'Baseline & Target Evaluation';
  if (/kpi/.test(id)) return 'KPI Management';
  if (/sus_summary/.test(id)) return 'Sustainability Summary';
  if (/license_permit/.test(id)) return 'License & Permit Tracking';
  if (/legal/.test(id)) return 'Legal Requirement Monitoring';
  if (/mrsl|rsl/.test(id)) return 'MRSL / RSL Monitoring';
  if (/document|policy|sop|doc_/.test(id)) return 'Documents & Policies';
  return moduleId.replace(/[_-]+/g, ' ').replace(/\b\w/g, char => char.toUpperCase()) || 'Saved Data';
};

const monthlyRows = (value: any, rows: Array<{ month: string; row: Record<string, any> }> = [], depth = 0): Array<{ month: string; row: Record<string, any> }> => {
  if (!value || depth > 8) return rows;
  if (Array.isArray(value)) {
    value.forEach(item => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const index = MONTH_INDEX(item.month ?? item.Month ?? item.period);
        if (index >= 0) rows.push({ month: MONTH_NAMES[index], row: item });
        else monthlyRows(item, rows, depth + 1);
      } else monthlyRows(item, rows, depth + 1);
    });
    return rows;
  }
  if (typeof value !== 'object') return rows;
  const monthIndex = MONTH_INDEX(value.month ?? value.Month ?? value.period);
  if (monthIndex >= 0) {
    rows.push({ month: MONTH_NAMES[monthIndex], row: value });
    return rows;
  }
  Object.entries(value).forEach(([key, child]) => {
    const index = MONTH_INDEX(key);
    if (index >= 0 && child && typeof child === 'object' && !Array.isArray(child)) {
      rows.push({ month: MONTH_NAMES[index], row: child as Record<string, any> });
    } else monthlyRows(child, rows, depth + 1);
  });
  return rows;
};

const numericLeaves = (value: any, prefix = '', depth = 0): Array<{ key: string; value: number }> => {
  if (depth > 5 || value === null || value === undefined) return [];
  if (Array.isArray(value)) return value.flatMap((item, index) => numericLeaves(item, `${prefix}[${index + 1}]`, depth + 1));
  if (typeof value === 'object') return Object.entries(value).flatMap(([key, child]) =>
    numericLeaves(child, prefix ? `${prefix}.${key}` : key, depth + 1));
  if (typeof value !== 'number' && typeof value !== 'string') return [];
  const number = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(number) ? [{ key: prefix, value: number }] : [];
};

const metricLabel = (key: string): string | null => {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (/workingdays/.test(normalized)) return 'Working Days';
  if (/manpower|attendance|employees/.test(normalized)) return 'Manpower';
  if (/electric|kwh|gridpower|pemeter|purchasedelectricity|offpeak|peak/.test(normalized)) return 'Electricity';
  if (/naturalgas|ngmeter|gasconsumption/.test(normalized)) return 'Natural Gas';
  if (/water|withdrawal/.test(normalized)) return 'Water';
  if (/production|prodpcs|shipment|output/.test(normalized)) return 'Production';
  if (/ghg|emission|co2e/.test(normalized)) return 'GHG Emissions';
  return null;
};

const voiceMetricValue = (row: Record<string, any>, metric: string): { value: number; unit: string } | null => {
  const fields = numericLeaves(row).filter(item => metricLabel(item.key) === metric);
  if (!fields.length) return null;
  if (metric === 'Electricity') {
    const splitValues = fields.filter(item => /pe_meter.*(offpeak|peak)/i.test(item.key));
    if (splitValues.length) return { value: splitValues.reduce((sum, item) => sum + item.value, 0), unit: 'kWh' };
    const flatValues = fields.filter(item => /pe_meter.*flat/i.test(item.key));
    const picked = flatValues.length ? flatValues : fields;
    return { value: picked.reduce((sum, item) => sum + item.value, 0), unit: 'kWh' };
  }
  if (metric === 'Production') {
    const pieces = fields.filter(item => /pcs|piece|shipment/i.test(item.key));
    const picked = pieces.length ? pieces : fields.filter(item => /kg/i.test(item.key)).length
      ? fields.filter(item => /kg/i.test(item.key)) : fields;
    return { value: picked.reduce((sum, item) => sum + item.value, 0), unit: pieces.length ? 'pcs' : /kg/i.test(picked[0]?.key || '') ? 'kg' : '' };
  }
  if (metric === 'Water') {
    const totals = fields.filter(item => /total.*(withdraw|water)|withdraw.*total/i.test(item.key));
    const picked = totals.length ? totals.slice(0, 1) : fields;
    return { value: picked.reduce((sum, item) => sum + item.value, 0), unit: 'm³' };
  }
  if (metric === 'GHG Emissions') {
    const totals = fields.filter(item => /total.*(ghg|emission)|(?:ghg|emission).*total/i.test(item.key));
    const picked = totals.length ? totals.slice(0, 1) : fields;
    return { value: picked.reduce((sum, item) => sum + item.value, 0), unit: 'tCO₂e' };
  }
  const totals = fields.filter(item => /total.*manpower|manpower.*total|^man[_ .]?power$/i.test(item.key));
  const picked = totals.length ? totals.slice(0, 1) : fields;
  return { value: picked.reduce((sum, item) => sum + item.value, 0), unit: metric === 'Manpower' ? 'people' : '' };
};

const scanDataQuality = (records: SavedWorkspaceRecord[], unitScope: string[], year: number): DataQualityAlert[] => {
  const scoped = records.filter(record =>
    unitScope.includes(String(record.unit || ''))
    && Number(record.year) >= year - 1
    && Number(record.year) <= year
    && !String(record.moduleId || '').includes('_certificate')
    && !String(record.moduleId || '').includes('_attachment'),
  );
  const alerts: DataQualityAlert[] = [];
  const groups = new Map<string, Array<{ year: number; monthIndex: number; month: string; field: string; value: number; row: Record<string, any>; record: SavedWorkspaceRecord }>>();
  scoped.forEach(record => {
    const moduleId = String(record.moduleId || record.subModule || record.id || 'saved_data');
    const recordYear = Number(record.year);
    const rows = monthlyRows(record.data ?? record.config ?? record.rows ?? record);
    rows.forEach(({ month, row }) => {
      const monthIndex = MONTH_INDEX(month);
      if (monthIndex < 0) return;
      numericLeaves(row).forEach(({ key, value }) => {
        const metric = metricLabel(key);
        if (!metric || /cost|price|rate|percent|percentage|target|baseline/i.test(key)) return;
        const groupKey = `${record.unit}:${moduleId}:${key}`;
        const values = groups.get(groupKey) || [];
        values.push({ year: recordYear, monthIndex, month, field: key, value, row, record });
        groups.set(groupKey, values);
      });
    });
  });

  groups.forEach((values, groupKey) => {
    const [unit, moduleId, field] = groupKey.split(':');
    const label = metricLabel(field) || field;
    const nonZero = values.filter(item => item.value > 0);
    if (/working.?days/i.test(field)) {
      values.filter(item => item.year === year && item.value > 31).forEach(item => alerts.push({
        id: `range:${groupKey}:${item.year}:${item.monthIndex}:${item.value}`,
        message: `${moduleDisplayName(moduleId)} • ${label} (${field}) in ${item.month} is ${item.value.toLocaleString()} (maximum 31). Please verify the entry.`,
        unit, year: String(item.year), moduleId, month: item.month, value: field,
      }));
    }

    if (nonZero.length >= 2) {
      const monthNumber = (item: { year: number; monthIndex: number }) => item.year * 12 + item.monthIndex;
      const presentMonths = new Set(nonZero.map(monthNumber));
      const ordered = [...presentMonths].sort((a, b) => a - b);
      for (let current = ordered[0] + 1; current < ordered[ordered.length - 1]; current++) {
        const missingYear = Math.floor(current / 12);
        const missingMonth = current % 12;
        if (missingYear !== year || presentMonths.has(current)) continue;
        const blank = values.find(item => item.year === missingYear && item.monthIndex === missingMonth);
        if (!blank || blank.value === 0) alerts.push({
          id: `missing:${groupKey}:${missingYear}:${missingMonth}`,
          message: `${moduleDisplayName(moduleId)} • ${label} (${field}) in ${MONTH_NAMES[missingMonth]} appears blank between recorded months. Please cross-check this month.`,
          unit, year: String(missingYear), moduleId, month: MONTH_NAMES[missingMonth], value: field,
        });
      }
    }

    if (nonZero.length >= 4) {
      const sorted = nonZero.map(item => item.value).sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      if (median <= 0) return;
      nonZero.filter(item => item.year === year).forEach(item => {
        const deviation = Math.abs(item.value - median) / median;
        if (deviation >= 0.14) alerts.push({
          id: `fluctuation:${groupKey}:${item.year}:${item.monthIndex}:${item.value}`,
          message: `${moduleDisplayName(moduleId)} • ${label} (${field}) in ${item.month} (${item.value.toLocaleString()}) differs sharply from the monthly historical median (${median.toLocaleString()}). Please verify the entry.`,
          unit, year: String(item.year), moduleId, month: item.month, value: field,
        });
      });
    }
  });
  return alerts;
};

const routeForRecord = (record: SavedWorkspaceRecord): string => {
  const moduleKey = String(record.moduleId || '').toLowerCase();
  const subModuleKey = String(record.subModule || '').toLowerCase();
  const id = `${moduleKey} ${subModuleKey} ${record.category || ''} ${record.type || ''} ${record.id || ''}`.toLowerCase();
  if (subModuleKey.startsWith('doc_')) return subModuleKey;
  if (subModuleKey.startsWith('kpi_')) return subModuleKey;
  if (moduleKey.startsWith('kpi_')) return moduleKey;
  // HR manpower records (new and legacy tags) open Human Resource -> Summary
  if (subModuleKey === 'esg_human_resource' || moduleKey === 'esg_human_resource') return 'hr_summary';
  if (subModuleKey.startsWith('esg_')) return subModuleKey;
  if (moduleKey.startsWith('esg_')) return moduleKey;
  // Saved manpower records (and legacy ones tagged hr_total_manpower) now live under Human Resource -> Summary.
  if (subModuleKey === 'hr_total_manpower' || moduleKey === 'hr_total_manpower') return 'hr_summary';
  if (subModuleKey.startsWith('hr_')) return subModuleKey;
  if (moduleKey.startsWith('hr_')) return moduleKey;
  if (subModuleKey.startsWith('wc_')) return subModuleKey;
  if (moduleKey.startsWith('wc_')) return moduleKey;
  if (subModuleKey.startsWith('fp_')) return subModuleKey;
  if (moduleKey.startsWith('fp_')) return moduleKey;
  if (/prod_ops|production/.test(id)) return 'inv_production_operations';
  if (/elec|solar/.test(id)) return 'inv_electricity_solar';
  if (/boiler|gen_comp/.test(id)) return 'inv_steam_boiler';
  if (/ng_diesel|fuel|natural.?gas/.test(id)) return 'inv_fuel_vehicles';
  if (/water/.test(id)) return 'inv_water_withdrawal';
  if (/wastewater|etp/.test(id)) return 'inv_wastewater_etp';
  if (/waste/.test(id)) return 'inv_solid_waste';
  if (/chemical/.test(id)) return 'inv_chemical';
  if (/refrigerant/.test(id)) return 'inv_refrigerant';
  if (/air_emission/.test(id)) return 'inv_air_emission';
  if (/process.?wise.?electricity|process_electricity/.test(id)) return 'inv_process_electricity';
  if (/commuting|transport/.test(id)) return 'inv_fuel_vehicles';
  if (/ghg/.test(id)) return 'inv_ghg_summary';
  if (/bte_normalized/.test(id)) return 'bte_normalized';
  if (/bte_absolute/.test(id)) return 'bte_absolute';
  if (/bte|baseline/.test(id)) return /normalized|intensity/i.test(JSON.stringify(record.config || record.data || {})) ? 'bte_normalized' : 'bte_absolute';
  if (/kpi/.test(id)) return 'kpi_environmental';
  if (/sus_summary/.test(id)) return 'sus_summary_main';
  if (/^mcd|mcd_data/.test(moduleKey) || /mcd/.test(subModuleKey)) return 'esg_mcd_data';
  if (/human_resource/.test(id)) return 'hr_summary';
  if (/long_term_strategy|strategy/.test(id)) return 'lts_main';
  if (/factory_profile/.test(id)) return 'fp_basic_info';
  if (/license_permit/.test(id)) return 'lp_tracking';
  if (/legal/.test(id)) return 'legal_main';
  if (/mrsl|rsl/.test(id)) return 'mrsl_rsl_monitoring';
  if (/doc_audit_file|audit.?file|audit.?cap/.test(id)) return 'doc_audit_file';
  if (/document|policy|sop/.test(id)) return 'doc_admin';
  return '';
};

const categoryForRecord = (record: SavedWorkspaceRecord): string => {
  const id = `${record.moduleId || ''} ${record.subModule || ''} ${record.category || ''} ${record.type || ''} ${record.id || ''}`.toLowerCase();
  if (/bte|baseline|target/.test(id)) return 'Baseline & Target';
  if (/kpi|sus_summary|sustainability_summary/.test(id)) return 'KPI & Summary';
  if (/license|permit|legal|mrsl|rsl|document|policy|sop|doc_/.test(id)) return 'Licenses & Docs';
  return 'Inventory';
};

const recordSearchText = (record: SavedWorkspaceRecord): string => {
  try {
    const text = JSON.stringify(record).toLowerCase();
    return `${text} ${text.replace(/[^a-z0-9]/g, '')}`;
  } catch { return ''; }
};

const searchQueryTokens = (query: string): string[] => {
  const filler = new Set(['the', 'what', 'how', 'many', 'much', 'please', 'tell', 'me', 'is', 'was', 'for', 'in', 'of', 'and', 'koto', 'silo', 'ase', 'ki', 'er', 'meyad', 'din', 'baki', 'status', 'epyllion', 'group', 'total', 'all']);
  const monthAliases: Record<string, string> = {
    january: 'jan', february: 'feb', march: 'mar', april: 'apr', may: 'may', june: 'jun',
    july: 'jul', august: 'aug', september: 'sep', october: 'oct', november: 'nov', december: 'dec',
  };
  return query.toLowerCase().split(/\s+/).filter(Boolean).map(term => monthAliases[term] || term).filter(term => !filler.has(term));
};

const searchHighlightTerms = (record: SavedWorkspaceRecord, query: string): string[] => {
  const terms = searchQueryTokens(query).filter(term =>
    !FACTORIES.some(unit => unit.toLowerCase() === term)
    && !/^20\d{2}$/.test(term)
    && !['inventory', 'baseline', 'target', 'kpi', 'summary', 'license', 'licenses', 'docs'].includes(term),
  );
  const rows = monthlyRows(record.data ?? record.config ?? record.rows);
  const match = rows.find(item => {
    const text = JSON.stringify(item.row).toLowerCase();
    const fields = numericLeaves(item.row);
    return terms.every(term =>
      text.includes(term)
      || item.month.toLowerCase().includes(term)
      || (metricLabel(term) !== null && fields.some(field => metricLabel(field.key) === metricLabel(term))),
    );
  });
  if (!match) return terms.slice(0, 3);
  const values = numericLeaves(match.row).filter(item => item.value !== 0).slice(0, 2).map(item => String(item.value));
  return [match.month, ...values].filter(Boolean);
};

const speechAliases: Record<string, string> = {
  utpadon: 'production', utpadan: 'production', উৎপাদন: 'production',
  pani: 'water', paani: 'water', পানি: 'water',
  biddut: 'electricity', bidyut: 'electricity', বিদ্যুৎ: 'electricity',
  jonbol: 'manpower', jon: 'manpower', জনবল: 'manpower', জন: 'manpower',
  meyad: 'expiry', মেয়াদ: 'expiry', মেয়াদ: 'expiry',
  license: 'license', লাইসেন্স: 'license',
  audit: 'audit', অডিট: 'audit',
  koto: 'howmuch', কত: 'howmuch',
  baki: 'remaining', বাকি: 'remaining',
  din: 'days', দিন: 'days',
  ase: 'is', ache: 'is', আছে: 'is', আসে: 'is',
  fire: 'fire', ফায়ার: 'fire', ফায়ার: 'fire',
};

const normalizeSpeechQuery = (query: string): string => query.toLowerCase()
  .replace(/উৎপাদন/g, ' production ')
  .replace(/পানি/g, ' water ')
  .replace(/বিদ্যুৎ/g, ' electricity ')
  .replace(/জনবল/g, ' manpower ')
  .replace(/লাইসেন্স(?:ের|এর)?/g, ' license ')
  .replace(/মেয়াদ|মেয়াদ/g, ' expiry ')
  .replace(/কত/g, ' howmuch ')
  .replace(/দিন/g, ' days ')
  .replace(/বাকি/g, ' remaining ')
  .replace(/আছে|আসে/g, ' is ')
  .replace(/ফায়ার|ফায়ার/g, ' fire ')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
  .split(/\s+/)
  .filter(Boolean)
  .map(term => speechAliases[term] || term)
  .join(' ');

const unitsMentionedInQuery = (query: string): string[] => {
  const tokens = normalizeSpeechQuery(query).split(/\s+/).filter(Boolean);
  return FACTORIES.filter(unit => tokens.includes(unit.toLowerCase()));
};

const tokenDistanceAtMostOne = (left: string, right: string): boolean => {
  if (Math.abs(left.length - right.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (left.length > right.length) i++;
    else if (right.length > left.length) j++;
    else { i++; j++; }
  }
  return edits + (i < left.length || j < right.length ? 1 : 0) <= 1;
};

const voiceTermMatches = (text: string, term: string): boolean => {
  const normalizedText = normalizeSpeechQuery(text);
  const normalizedTerm = normalizeSpeechQuery(term);
  if (normalizedText.includes(normalizedTerm)) return true;
  if (normalizedTerm.length < 5) return false;
  return normalizedText.split(/\s+/).some(token => tokenDistanceAtMostOne(token, normalizedTerm));
};

type SmartMetric = 'Manpower' | 'Electricity' | 'Water' | 'GHG Emissions' | 'Shipment Production' | 'Actual Production';
type SmartAnswer = { answer: string; record: SavedWorkspaceRecord; terms: string[] };

const detectSmartMetric = (query: string): SmartMetric | null => {
  const normalized = normalizeSpeechQuery(query);
  if (/actual production|floor production|actualproduction|floorproduction/.test(normalized)) return 'Actual Production';
  if (/shipment production|shipment|ship pcs/.test(normalized)) return 'Shipment Production';
  if (/production|produce|output/.test(normalized)) return 'Shipment Production';
  if (/manpower|man power|employee|attendance|attend|howmuch.*manpower/.test(normalized)) return 'Manpower';
  if (/electricity|electric|kwh/.test(normalized)) return 'Electricity';
  if (/water|withdraw/.test(normalized)) return 'Water';
  if (/ghg|emission|carbon|co2/.test(normalized)) return 'GHG Emissions';
  return null;
};

const directSmartMetricValue = (row: Record<string, any>, metric: SmartMetric): { value: number; unit: string } | null => {
  if (metric === 'Shipment Production') {
    const shipment = row.shipPcs ?? row.ship_pcs ?? row.shipmentPcs ?? row.shipment_pcs ?? row.shipmentProductionPcs;
    if (shipment !== undefined && shipment !== null) return { value: sumNumericTree(shipment), unit: 'pcs' };
    const shipmentFields = numericLeaves(row).filter(item => /shipment.*(pcs|piece)|(?:pcs|piece).*shipment/i.test(item.key));
    if (shipmentFields.length) return { value: shipmentFields.reduce((sum, item) => sum + item.value, 0), unit: 'pcs' };
    return null;
  }
  if (metric === 'Actual Production') {
    const fields = numericLeaves(row);
    const pieceFields = fields.filter(item => /prod_pcs_|actual.*production.*(pcs|piece)|floor.*production.*(pcs|piece)/i.test(item.key));
    if (pieceFields.length) return { value: pieceFields.reduce((sum, item) => sum + item.value, 0), unit: 'pcs' };
    const actualFields = fields.filter(item => /actual.*production|floor.*production|total_production_kg/i.test(item.key));
    if (actualFields.length) return { value: actualFields.reduce((sum, item) => sum + item.value, 0), unit: /kg/i.test(actualFields[0].key) ? 'kg' : 'pcs' };
    return null;
  }
  return voiceMetricValue(row, metric);
};

const queryMonthIndex = (query: string): number => {
  const normalized = normalizeSpeechQuery(query);
  const aliases = [
    ['jan', 'january', 'জানুয়ারি', 'জানুয়ারি'], ['feb', 'february', 'ফেব্রুয়ারি', 'ফেব্রুয়ারি'],
    ['mar', 'march', 'মার্চ'], ['apr', 'april', 'এপ্রিল'], ['may', 'মে'],
    ['jun', 'june', 'জুন'], ['jul', 'july', 'জুলাই'], ['aug', 'august', 'আগস্ট'],
    ['sep', 'sept', 'september', 'সেপ্টেম্বর'], ['oct', 'october', 'অক্টোবর'],
    ['nov', 'november', 'নভেম্বর'], ['dec', 'december', 'ডিসেম্বর'],
  ];
  return aliases.findIndex(group => group.some(alias => normalized.includes(alias)));
};

const answerSmartMetric = (
  query: string,
  records: SavedWorkspaceRecord[],
  activeUnit: string,
  selectedYear: number,
  allUnits: boolean,
  selectedMonth: number,
): SmartAnswer | null => {
  const metric = detectSmartMetric(query);
  if (!metric) return null;
  const requestedYear = Number(query.match(/\b20\d{2}\b/)?.[0]) || selectedYear;
  const queriedUnits = unitsMentionedInQuery(query);
  const targetUnits = queriedUnits.length ? queriedUnits : allUnits || activeUnit === GROUP_UNIT ? FACTORIES : [activeUnit];
  const queryMonth = queryMonthIndex(query);
  const month = queryMonth >= 0 ? queryMonth : selectedMonth;
  const scoped = records.filter(record =>
    targetUnits.includes(String(record.unit || ''))
    && String(record.year || '') === String(requestedYear),
  );
  const values: Array<{ record: SavedWorkspaceRecord; month: string; value: number; unit: string }> = [];
  scoped.forEach(record => monthlyRows(record.data ?? record.config ?? record.rows).forEach(({ month: rowMonth, row }) => {
    if (month >= 0 && MONTH_INDEX(rowMonth) !== month) return;
    const value = directSmartMetricValue(row, metric);
    if (value) values.push({ record, month: rowMonth, ...value });
  }));
  const preferred = metric === 'Shipment Production'
    ? values.filter(item => /production_data|ship/i.test(`${item.record.moduleId || ''} ${item.record.id || ''}`))
    : metric === 'Actual Production'
      ? values.filter(item => /inv_production|production_operations|prod_ops/i.test(`${item.record.moduleId || ''} ${item.record.subModule || ''} ${item.record.id || ''}`))
      : values;
  const candidates = preferred.length ? preferred : values;
  if (!candidates.length) return null;
  const bestByUnit = new Map<string, typeof candidates[number]>();
  candidates.forEach(item => {
    const key = `${item.record.unit}:${item.month}`;
    if (!bestByUnit.has(key)) bestByUnit.set(key, item);
  });
  const unique = [...bestByUnit.values()];
  const total = unique.reduce((sum, item) => sum + item.value, 0);
  const unit = unique[0].unit;
  const metricLabelText = metric === 'Shipment Production' ? 'Shipment Production' : metric;
  const unitLabelText = queriedUnits.length ? queriedUnits.join(', ') : allUnits || activeUnit === GROUP_UNIT ? 'Epyllion Group' : activeUnit;
  const monthLabel = month >= 0 ? MONTH_NAMES[month] : 'all months';
  const answer = `${unitLabelText} • ${requestedYear} • ${monthLabel} — ${metricLabelText}: ${total.toLocaleString()}${unit ? ` ${unit}` : ''}.`;
  const first = unique[0];
  return { answer, record: first.record, terms: [first.month, String(first.value)].filter(Boolean) };
};

const answerFromSavedRecords = (
  query: string,
  records: SavedWorkspaceRecord[],
  activeUnit: string,
  activeYear: number,
): { answer: string; record: SavedWorkspaceRecord; terms: string[] } | null => {
  const normalized = normalizeSpeechQuery(query);
  const parsedYear = Number(normalized.match(/\b20\d{2}\b/)?.[0]);
  const requestedYear = parsedYear || activeYear;
  let monthIndex = queryMonthIndex(query);
  if (monthIndex < 0 && /today|ajke|আজকে/.test(normalized)) monthIndex = new Date().getMonth();
  const namedUnits = unitsMentionedInQuery(query);
  const targetUnits = activeUnit === GROUP_UNIT ? (namedUnits.length ? namedUnits : FACTORIES) : [activeUnit];
  const scoped = records.filter(record =>
    targetUnits.includes(String(record.unit || ''))
    && String(record.year || '') === String(requestedYear),
  );
  const voiceTerms = normalized.split(/\s+/).filter(term => term.length > 2 && !/^(the|what|how|many|much|total|please|tell|me|is|was|for|in|of|and|koto|silo|ase|ki|er|meyad|din|baki|status|ki)$/.test(term));
  const registerRecords = records.filter(record =>
    targetUnits.includes(String(record.unit || ''))
    && (!parsedYear || String(record.year || '') === String(requestedYear))
    && /license|permit|legal|mrsl|rsl|document|policy|sop/i.test(
      `${record.moduleId || ''} ${record.subModule || ''} ${record.category || ''} ${record.type || ''} ${record.id || ''}`,
    ));
  const collectObjects = (value: any, output: Record<string, any>[] = [], depth = 0): Record<string, any>[] => {
    if (!value || depth > 7) return output;
    if (Array.isArray(value)) value.forEach(item => collectObjects(item, output, depth + 1));
    else if (typeof value === 'object') {
      output.push(value);
      Object.values(value).forEach(item => collectObjects(item, output, depth + 1));
    }
    return output;
  };
  const expiryMatch = registerRecords.flatMap(record => collectObjects(record.data ?? record.rows ?? record))
    .find(row => {
      const text = `${row.name || ''} ${row.title || ''} ${row.policy || ''} ${row.license || ''} ${row.requirement || ''} ${row.documentName || ''} ${row.fileName || ''}`.toLowerCase();
      return voiceTerms.some(term => voiceTermMatches(text, term)) && (row.validUpTo || row.expiryDate || row.expiry || row.status);
    });
  if (expiryMatch) {
    const name = String(expiryMatch.name || expiryMatch.title || expiryMatch.policy || expiryMatch.license || expiryMatch.requirement || 'Saved register entry');
    const expiry = String(expiryMatch.validUpTo || expiryMatch.expiryDate || expiryMatch.expiry || '');
    if (expiry && Number.isFinite(Date.parse(expiry))) {
      const today = new Date();
      const target = new Date(expiry.length === 10 ? `${expiry}T00:00:00` : expiry);
      const days = Math.ceil((target.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
      const validity = days < 0 ? `expired ${Math.abs(days)} day${days === -1 ? '' : 's'} ago` : days === 0 ? 'expires today' : `${days} day${days === 1 ? '' : 's'} remaining`;
      const source = registerRecords.find(record => collectObjects(record.data ?? record.rows ?? record).includes(expiryMatch)) || registerRecords[0];
      const displayName = activeUnit === GROUP_UNIT && !namedUnits.length ? `${name} (${source?.unit || 'unit not listed'})` : name;
      if (source) return { answer: `${displayName}: valid up to ${expiry}; ${validity}.`, record: source, terms: [name] };
    }
    const source = registerRecords.find(record => collectObjects(record.data ?? record.rows ?? record).includes(expiryMatch));
    const displayName = activeUnit === GROUP_UNIT && !namedUnits.length ? `${name} (${source?.unit || 'unit not listed'})` : name;
    if (source) return { answer: `${displayName}: saved status is ${String(expiryMatch.status || 'not specified')}.`, record: source, terms: [name] };
  }

  const metric = detectSmartMetric(query);
  if (metric) {
    const candidates: Array<{ record: SavedWorkspaceRecord; month: string; value: number; key: string }> = [];
    scoped.forEach(record => monthlyRows(record.data ?? record.config ?? record.rows).forEach(({ month, row }) => {
      if (monthIndex >= 0 && MONTH_INDEX(month) !== monthIndex) return;
      const metricValue = directSmartMetricValue(row, metric);
      if (metricValue && metricValue.value > 0) candidates.push({ record, month, value: metricValue.value, key: metricValue.unit });
    }));
    const sourceRank = (record: SavedWorkspaceRecord): number => {
      const source = `${record.moduleId || ''} ${record.subModule || ''} ${record.id || ''}`.toLowerCase();
      if (metric === 'Manpower' || metric === 'Shipment Production' || metric === 'Actual Production') return /prod_ops|production_data|production/.test(source) ? 0 : /human_resource|hr_|manpower/.test(source) ? 1 : 5;
      if (metric === 'Electricity') return /elec_solar|energy_data|electric/.test(source) ? 0 : 5;
      if (metric === 'Water') return /water/.test(source) ? 0 : 5;
      return /ghg|emission/.test(source) ? 0 : /kpi|summary/.test(source) ? 1 : 5;
    };
    const bestByUnitMonth = new Map<string, typeof candidates[number]>();
    candidates.forEach(candidate => {
      const key = `${candidate.record.unit}:${candidate.month}`;
      const current = bestByUnitMonth.get(key);
      if (!current || sourceRank(candidate.record) < sourceRank(current.record)) bestByUnitMonth.set(key, candidate);
    });
    const uniqueCandidates = [...bestByUnitMonth.values()];
    if (uniqueCandidates.length) {
      const total = uniqueCandidates.reduce((sum, item) => sum + item.value, 0);
      const monthName = monthIndex >= 0 ? MONTH_NAMES[monthIndex] : '';
      const label = metric === 'Manpower' && /today|ajke|আজকে|আজ/.test(normalized) ? 'saved monthly manpower'
        : metric === 'Shipment Production' ? 'Shipment Production' : metric;
      const scopeName = namedUnits.length ? namedUnits.join(', ') : activeUnit;
      const unit = uniqueCandidates[0].key ? ` ${uniqueCandidates[0].key}` : '';
      const answer = `${scopeName} ${requestedYear}${monthName ? ` ${monthName}` : ''} ${label}: ${total.toLocaleString()}${unit}.`
        + (metric === 'Manpower' && /today|ajke|আজকে/.test(normalized) ? ' The portal stores monthly manpower, not live attendance.' : '');
      return { answer, record: uniqueCandidates[0].record, terms: [monthName, String(uniqueCandidates[0].value)].filter(Boolean) };
    }
  }

  const documentMatch = scoped.find(record => {
    const text = recordSearchText(record);
    return voiceTerms.length > 0 && voiceTerms.some(term => voiceTermMatches(text, term));
  });
  if (documentMatch) {
    const indexedText = collectObjects(documentMatch.data ?? documentMatch)
      .map(row => typeof row.extractedText === 'string' ? row.extractedText : '')
      .filter(Boolean)
      .join(' ')
      .trim();
    const matchIndex = indexedText
      ? Math.max(0, voiceTerms.map(term => indexedText.toLowerCase().indexOf(term.toLowerCase())).find(index => index >= 0) ?? 0)
      : -1;
    const excerpt = matchIndex >= 0
      ? `${matchIndex > 0 ? '…' : ''}${indexedText.slice(Math.max(0, matchIndex - 100), matchIndex + 260).trim()}${matchIndex + 260 < indexedText.length ? '…' : ''}`
      : '';
    const visibleFields = numericLeaves(documentMatch.data ?? documentMatch.config ?? documentMatch).slice(0, 4)
      .map(item => `${item.key.replace(/[_\.]/g, ' ')}: ${item.value.toLocaleString()}`).join('; ');
    return {
      answer: `${moduleDisplayName(routeForRecord(documentMatch) || String(documentMatch.moduleId || documentMatch.subModule || ''))} record for ${documentMatch.unit || 'the selected unit'} (${documentMatch.year || requestedYear}) found${excerpt ? ` — ${excerpt}` : visibleFields ? ` — ${visibleFields}` : '.'}`,
      record: documentMatch,
      terms: searchHighlightTerms(documentMatch, query),
    };
  }
  return null;
};

const answerInBangla = (answer: string): string => {
  const metricNames: Record<string, string> = {
    'Shipment Production': 'শিপমেন্ট উৎপাদন',
    'Actual Production': 'প্রকৃত উৎপাদন',
    'saved monthly manpower': 'সংরক্ষিত মাসিক জনবল',
    Production: 'উৎপাদন',
    Manpower: 'জনবল',
    Electricity: 'বিদ্যুৎ ব্যবহার',
    Water: 'পানি ব্যবহার',
    'GHG Emissions': 'গ্রিনহাউস গ্যাস নির্গমন',
  };
  const banglaMonths = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  const direct = answer.match(/^(.+?)\s*•\s*(20\d{2})\s*•\s*(.*?)\s*—\s*(.+?):\s*([\d,]+)(?:\s+([^\s.]+))?\.$/);
  if (direct) {
    const [, unit, year, month, metric, value, suffix = ''] = direct;
    const monthIndex = MONTH_INDEX(month);
    const banglaMonth = monthIndex >= 0 ? banglaMonths[monthIndex] : 'সব মাসে';
    const banglaMetric = metricNames[metric] || metric;
    return `${unit} ${year} সালের ${banglaMonth} মাসে ${banglaMetric}: ${value}${suffix ? ` ${suffix}` : ''}।`;
  }
  const savedMetric = answer.match(/^(.+?)\s+(20\d{2})(?:\s+([A-Za-z]{3}))?\s+(.+?):\s*([\d,]+)(?:\s+([^\s.]+))?\./);
  if (savedMetric) {
    const [, unit, year, month = '', metric, value, suffix = ''] = savedMetric;
    const monthIndex = MONTH_INDEX(month);
    const banglaMonth = monthIndex >= 0 ? banglaMonths[monthIndex] : 'সব মাসে';
    return `${unit} ${year} সালের ${banglaMonth} মাসে ${metricNames[metric] || metric}: ${value}${suffix ? ` ${suffix}` : ''}।`;
  }
  const expiry = answer.match(/^(.+?): valid up to (\d{4}-\d{2}-\d{2}); (.+)\.$/);
  if (expiry) {
    const [, name, date, validity] = expiry;
    const remaining = validity.match(/(\d+) day(?:s)? remaining/);
    if (remaining) return `${name}-এর মেয়াদ ${date} পর্যন্ত; আর ${remaining[1]} দিন বাকি।`;
    if (validity === 'expires today') return `${name}-এর মেয়াদ আজ শেষ হবে (${date})।`;
    const expired = validity.match(/expired (\d+) days? ago/);
    if (expired) return `${name}-এর মেয়াদ ${date}-এ শেষ হয়েছে; ${expired[1]} দিন আগে মেয়াদ শেষ হয়েছে।`;
  }
  const status = answer.match(/^(.+?): saved status is (.+)\.$/);
  if (status) return `${status[1]}-এর সংরক্ষিত অবস্থা: ${status[2]}।`;
  const notFound = answer.match(/^I couldn't find a matching saved record for "(.+)" in (.+) • (20\d{2})\.$/);
  if (notFound) return `${notFound[2]} • ${notFound[3]}-এ "${notFound[1]}"-এর কোনো মিলে যাওয়া সংরক্ষিত তথ্য পাওয়া যায়নি।`;
  return answer;
};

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
  elec: 'elec_solar', fuel: 'ng_diesel_veh', prod: 'prod_ops',
  water: 'water_withdrawal', ww: 'wastewater_etp', waste: 'waste_mgmt',
};
const normalizeInventoryModuleId = (id: string): string => {
  const key = String(id || '').toLowerCase().replace(/^inv_/, '');
  const aliases: Record<string, string> = {
    electricity_solar: 'elec_solar',
    fuel_vehicles: 'ng_diesel_veh',
    natural_gas_diesel_vehicles: 'ng_diesel_veh',
    boiler_gen: 'boiler_gen_comp',
    production_operations: 'prod_ops',
    water: 'water_withdrawal',
    solid_waste: 'waste_mgmt',
    waste: 'waste_mgmt',
    refrigerant: 'refrigerant_ods',
    chemical: 'chemical_zdhc',
    air: 'air_emission',
  };
  return aliases[key] || key;
};
const classifyModule = (id: string): InvCat | null => {
  const s = normalizeInventoryModuleId(id);
  if (/waste.?water|etp/.test(s)) return 'ww';
  if (/solid|waste/.test(s)) return 'waste';
  if (/water/.test(s)) return 'water';
  if (/electric|solar/.test(s)) return 'elec';
  if (/fuel|vehicle|natural|diesel|boiler|generator|gen_comp|\bgas\b/.test(s)) return 'fuel';
  if (/production|prod_ops/.test(s)) return 'prod';
  return null;
};

interface LocalInventoryDraft {
  key: string;
  unit: string;
  year: string;
  moduleId: string;
}

const INVENTORY_STORAGE_PREFIXES: { prefix: string; moduleId: string }[] = [
  { prefix: 'ghg_summary_remarks', moduleId: 'ghg_summary' },
  { prefix: 'wastewater_etp', moduleId: 'wastewater_etp' },
  { prefix: 'wastewater', moduleId: 'wastewater_etp' },
  { prefix: 'boiler_gen_comp', moduleId: 'boiler_gen_comp' },
  { prefix: 'boiler_gen', moduleId: 'boiler_gen_comp' },
  { prefix: 'ng_diesel_veh', moduleId: 'ng_diesel_veh' },
  { prefix: 'fuel_vehicles', moduleId: 'ng_diesel_veh' },
  { prefix: 'elec_solar', moduleId: 'elec_solar' },
  { prefix: 'electricity_solar', moduleId: 'elec_solar' },
  { prefix: 'prod_ops', moduleId: 'prod_ops' },
  { prefix: 'production_operations', moduleId: 'prod_ops' },
  { prefix: 'production', moduleId: 'prod_ops' },
  { prefix: 'water_withdrawal', moduleId: 'water_withdrawal' },
  { prefix: 'water', moduleId: 'water_withdrawal' },
  { prefix: 'waste_mgmt', moduleId: 'waste_mgmt' },
  { prefix: 'waste', moduleId: 'waste_mgmt' },
  { prefix: 'air_emission', moduleId: 'air_emission' },
  { prefix: 'air', moduleId: 'air_emission' },
  { prefix: 'refrigerant_ods', moduleId: 'refrigerant_ods' },
  { prefix: 'refrigerant', moduleId: 'refrigerant_ods' },
  { prefix: 'chemical_zdhc', moduleId: 'chemical_zdhc' },
  { prefix: 'chemical', moduleId: 'chemical_zdhc' },
  { prefix: 'commuting_logistics', moduleId: 'commuting_logistics' },
  { prefix: 'ghg_summary', moduleId: 'ghg_summary' },
];

const parseInventoryStorageKey = (key: string): LocalInventoryDraft | null => {
  for (const { prefix, moduleId } of INVENTORY_STORAGE_PREFIXES) {
    const start = `${prefix}_`;
    if (!key.startsWith(start)) continue;
    const rest = key.slice(start.length);
    const yearSeparator = rest.lastIndexOf('_');
    if (yearSeparator < 1) return null;
    const unit = rest.slice(0, yearSeparator);
    const year = rest.slice(yearSeparator + 1);
    if (!/^20\d{2}$/.test(year) || !FACTORIES.includes(unit)) return null;
    return { key, unit, year, moduleId };
  }
  return null;
};

const readLocalInventoryDrafts = (): (LocalInventoryDraft & { data: any })[] => {
  const drafts: (LocalInventoryDraft & { data: any })[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const draft = parseInventoryStorageKey(key);
      if (!draft) continue;
      const data = safeParse(localStorage.getItem(key));
      if (data === null || typeof data !== 'object') continue;
      drafts.push({ ...draft, data });
    }
  } catch (error) {
    console.error('Could not read local inventory drafts for cloud migration.', error);
  }
  return drafts;
};

const sumNumericValues = (value: any): number => {
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + sumNumericValues(item), 0);
  if (isObj(value)) return Object.values(value).reduce<number>((sum, item) => sum + sumNumericValues(item), 0);
  return n(value);
};

const inventoryMonthName = (key: string): string | undefined => {
  const namedMonth = MONTHS.find(month => month.toLowerCase().startsWith(key.toLowerCase().slice(0, 3)));
  if (namedMonth) return namedMonth;
  const index = Number(key);
  return Number.isInteger(index) && index >= 0 && index < MONTHS.length ? MONTHS[index] : undefined;
};

const inventoryMonthRows = (payload: any): any[] => {
  let source = payload?.data ?? payload?.rows ?? payload;
  if (isObj(source) && Array.isArray(source.months)) return source.months.map((row: any, i: number) => ({
    ...row,
    month: row?.month || MONTHS[i],
  }));
  if (isObj(source) && isObj(source.rows)) source = source.rows;
  if (Array.isArray(source)) return source.map((row: any, i: number) => ({
    ...row,
    month: row?.month || MONTHS[i],
  }));
  if (isObj(source)) {
    const entries = Object.entries(source).filter(([, row]) => isObj(row) && !Array.isArray(row));
    if (entries.length) return entries.map(([key, row]) => ({
      ...(row as Record<string, any>),
      month: (row as any).month || inventoryMonthName(key),
    }));
  }
  return flattenRows(source);
};

const normalizeInventoryRows = (moduleId: string, payload: any): any[] => {
  const moduleKey = normalizeInventoryModuleId(moduleId);
  const rows = inventoryMonthRows(payload);

  if (moduleKey === 'waste_mgmt' || moduleKey === 'solid_waste') {
    const custom = payload?.custom && typeof payload.custom === 'object' ? payload.custom : {};
    const sumGroups = (row: any, groups: string[], prefixes: string[]) => {
      const ids = new Set<string>();
      Object.keys(row || {}).filter(id => prefixes.some(prefix => id.startsWith(prefix))).forEach(id => ids.add(id));
      groups.forEach(group => {
        const items = Array.isArray(custom[group]) ? custom[group] : [];
        items.forEach((item: any) => { if (typeof item?.id === 'string') ids.add(item.id); });
      });
      return [...ids].reduce((sum, id) => sum + n(row[id]), 0);
    };
    return rows.map(row => {
      const nonHazardous = sumGroups(row, ['textile', 'plastic', 'othernonhaz'], ['textile_', 'plastic_', 'othernonhaz_']);
      const hazardous = sumGroups(row, ['electronics', 'electrical', 'chemdrum', 'hazother'], ['electronics_', 'electrical_', 'chemdrum_', 'hazother_']);
      const recycled = sumGroups(row, ['recycle'], ['rr_', 'recycle_']);
      return {
        month: row.month,
        dashboardHazardous: n(row.dashboardHazardous) || hazardous,
        dashboardNonHazardous: n(row.dashboardNonHazardous) || nonHazardous,
        dashboardGenerated: n(row.sum_gen ?? row.totalGenerated) || hazardous + nonHazardous,
        dashboardRecycled: n(row.sum_rec ?? row.totalRecycled) || recycled,
      };
    });
  }

  return rows.map(row => {
    const normalized = { ...row };
    if (moduleKey === 'elec_solar' && ('offPeak' in row || 'peak' in row || 'solar' in row)) {
      normalized.pe_meter1_offpeak = sumNumericValues(row.offPeak);
      normalized.pe_meter1_peak = sumNumericValues(row.peak);
      normalized.pe_meter1_flat = sumNumericValues(row.flat);
      normalized.solar_meter1_kwh = sumNumericValues(row.solar);
      normalized.gen1_kwh = sumNumericValues(row.generators);
    } else if (moduleKey === 'ng_diesel_veh' && ('ngValues' in row || 'genDieselValues' in row || 'boilerDieselValues' in row)) {
      normalized.ng_meter1_m3 = sumNumericValues(row.ngValues) || n(row.ng_meter1_m3);
      normalized.diesel_gen1_l = sumNumericValues(row.genDieselValues) || n(row.diesel_gen1_l);
      normalized.diesel_boiler_l = sumNumericValues(row.boilerDieselValues) || n(row.diesel_boiler_l);
      normalized.vehicle_diesel_l = n(row.vehDieselL) || n(row.vehicle_diesel_l);
      normalized.vehicle_cng_m3 = n(row.vehCngM3) || n(row.vehicle_cng_m3);
      normalized.vehicle_octane_l = n(row.vehOctaneL) || n(row.vehicle_octane_l);
    } else if (moduleKey === 'boiler_gen_comp' && ('boilerNgValues' in row || 'genDieselValues' in row || 'boilerDieselValues' in row)) {
      normalized.ng_meter1_m3 = sumNumericValues(row.boilerNgValues) || n(row.ng_meter1_m3);
      normalized.diesel_gen1_l = sumNumericValues(row.genDieselValues) || n(row.diesel_gen1_l);
      normalized.diesel_boiler_l = sumNumericValues(row.boilerDieselValues) || n(row.diesel_boiler_l);
    } else if (moduleKey === 'prod_ops' && 'prodPcs' in row) {
      normalized.prod_pcs_stst = sumNumericValues(row.prodPcs);
    } else if (moduleKey === 'water_withdrawal' && ('municipal' in row || 'ground' in row)) {
      normalized.total_withdrawal_m3 = sumNumericValues(row.municipal) + sumNumericValues(row.ground);
      normalized.recycled_reuse_m3 = sumNumericValues(row.reuse) + n(row.condensate);
    }
    return normalized;
  });
};

const mergeFuelRows = (primaryRows: any[], boilerRows: any[]): any[] => {
  const rowAt = (rows: any[], monthIndex: number) =>
    rows.find(row => monthIndexOf(row) === monthIndex) ||
    (rows.length === MONTHS.length ? rows[monthIndex] : monthIndex === 0 && rows.length === 1 ? rows[0] : undefined);

  return MONTHS.map((month, monthIndex) => {
    const primary = rowAt(primaryRows, monthIndex) || {};
    const boiler = rowAt(boilerRows, monthIndex) || {};
    const gas = rowTotalNG(primary) > 0 ? primary : boiler;
    const diesel = rowTotalDiesel(primary) > 0 ? primary : boiler;
    return {
      month,
      ng_meter1_m3: n(gas.ng_meter1_m3),
      ng_meter2_m3: n(gas.ng_meter2_m3),
      diesel_gen1_l: n(diesel.diesel_gen1_l),
      diesel_gen2_l: n(diesel.diesel_gen2_l),
      diesel_boiler_l: n(diesel.diesel_boiler_l),
      vehicle_diesel_l: n(primary.vehicle_diesel_l),
      vehicle_cng_m3: n(primary.vehicle_cng_m3),
      vehicle_octane_l: n(primary.vehicle_octane_l),
    };
  });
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
  pcs: sumNumericTree(r.shipPcs) || sumFields([r], /(shipment|ship)[\s_.-]*(pcs|piece)/i, NOISE),
  kg: sumNumericTree(r.shipKg) || sumFields([r], /(shipment|ship)[\s_.-]*(kg|weight)/i, NOISE),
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
  let haz = n(r.dashboardHazardous) || sumFields([r], /hazard/i, /non[\s_-]?hazard|bdt|cost|percent|%|(^|[_\s-])rate/i);
  let non = n(r.dashboardNonHazardous) || sumFields([r], /non[\s_-]?hazard/i, NOISE);
  if (!n(r.dashboardHazardous) && !n(r.dashboardNonHazardous) && !haz && !non && cat) {
    const q = sumFields([r], /(qty|quantity|weight|kg|amount|total)/i, /bdt|cost|percent|%|price|recycl|(^|[_\s-])rate/i);
    if (cat === 'haz') haz = q; else non = q;
  }
  const rec = n(r.dashboardRecycled) || sumFields([r], /recycl|reuse/i, NOISE);
  let gen = n(r.dashboardGenerated) || sumFields([r], /(total|generat)/i, /bdt|cost|percent|%|recycl|(^|[_\s-])rate/i);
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
const buildLocalIndex = (): Record<string, Partial<Record<InvCat, LocalInventoryDraft[]>>> => {
  const idx: Record<string, Partial<Record<InvCat, LocalInventoryDraft[]>>> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const draft = parseInventoryStorageKey(key);
      if (!draft) continue;
      const cat = classifyModule(draft.moduleId);
      if (!cat) continue;
      const slot = (idx[`${draft.unit}|${draft.year}`] = idx[`${draft.unit}|${draft.year}`] || {});
      (slot[cat] = slot[cat] || []).push(draft);
    }
  } catch (error) {
    console.error('Could not index local inventory drafts.', error);
  }
  return idx;
};

// Fetches saved inventory documents (Firestore first, then localStorage drafts, then legacy energy/production docs).
const loadDashboardBuckets = async (
  unit: string, year: number, isGroup: boolean, accessible: string[],
): Promise<Record<string, Record<number, Buckets>>> => {
  const docs = new Map<string, any>();
  const add = (list: any[]) => list.forEach(d => { if (d?.id) docs.set(d.id, d); });
  if (isGroup) {
    try { add(await restList('inventory_data').catch(() => [])); } catch (e) { console.error('Group inventory load failed.', e); }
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
  const fuelSources = new Map<string, { unit: string; year: number; primary: any[]; boiler: any[] }>();
  docs.forEach(d => {
    const parts = String(d.id).split('_');
    const u = String(d.unit || parts[0]);
    const y = parseInt(String(d.year ?? parts[1]), 10);
    const moduleId = normalizeInventoryModuleId(String(d.moduleId || parts.slice(2).join('_')));
    const cat = classifyModule(moduleId);
    if (!cat || !y || !accessible.includes(u)) return;
    const rows = normalizeInventoryRows(moduleId, d.data);
    if (cat === 'fuel' && (moduleId === 'ng_diesel_veh' || moduleId === 'boiler_gen_comp')) {
      const key = `${u}|${y}`;
      const source = fuelSources.get(key) || { unit: u, year: y, primary: [], boiler: [] };
      source[moduleId === 'ng_diesel_veh' ? 'primary' : 'boiler'] = rows;
      fuelSources.set(key, source);
      return;
    }
    slot(u, y)[cat].push(...rows);
  });
  fuelSources.forEach(source => {
    slot(source.unit, source.year).fuel.push(...mergeFuelRows(source.primary, source.boiler));
  });

  if (!isGroup) {
    const missing = INV_CATS.filter(c => !(out[unit]?.[year]?.[c]?.length));
    await Promise.all(missing.map(async c => {
      try {
        const d = await restGet(`inventory_data/${unit}_${year}_${INV_CAT_MODULE_IDS[c]}`);
        if (d) slot(unit, year)[c].push(...normalizeInventoryRows(INV_CAT_MODULE_IDS[c], d.data));
        if (c === 'fuel' && !slot(unit, year).fuel.length) {
          const boiler = await restGet(`inventory_data/${unit}_${year}_boiler_gen_comp`);
          if (boiler) slot(unit, year).fuel.push(...mergeFuelRows([], normalizeInventoryRows('boiler_gen_comp', boiler.data)));
        }
      } catch (error) {
        console.error(`Could not load ${c} inventory data from Firestore.`, error);
      }
    }));
  }

  const local = buildLocalIndex();
  await Promise.all(accessible.map(async u => {
    const b = slot(u, year);
    const drafts = local[`${u}|${year}`] || {};
    INV_CATS.forEach(c => {
      if (b[c].length) return;
      const entries = drafts[c] || [];
      if (c === 'fuel') {
        const primary = entries.find(draft => draft.moduleId === 'ng_diesel_veh');
        const boiler = entries.find(draft => draft.moduleId === 'boiler_gen_comp');
        if (primary || boiler) {
          b.fuel.push(...mergeFuelRows(
            primary ? normalizeInventoryRows(primary.moduleId, safeParse(localStorage.getItem(primary.key))) : [],
            boiler ? normalizeInventoryRows(boiler.moduleId, safeParse(localStorage.getItem(boiler.key))) : [],
          ));
          return;
        }
      }
      entries.forEach(draft => b[c].push(...normalizeInventoryRows(
        draft.moduleId,
        safeParse(localStorage.getItem(draft.key)),
      )));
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

interface ChemicalMetrics {
  total: number;
  usage: number;
  zdhcScope: number;
  l1: number;
  l2: number;
  l3: number;
  expiredOrExpiring: number;
  monthlyUsage: number[];
}

const emptyChemicalMetrics = (): ChemicalMetrics => ({
  total: 0, usage: 0, zdhcScope: 0, l1: 0, l2: 0, l3: 0,
  expiredOrExpiring: 0, monthlyUsage: Array(12).fill(0),
});

const deriveChemicalMetrics = (payload: any, year: number): ChemicalMetrics => {
  const metrics = emptyChemicalMetrics();
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  const rows = data?.rows;
  if (!isObj(rows)) return metrics;

  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const reportMonth = typeof data?.meta?.reportingMonth === 'string'
    ? /^(\d{4})-(\d{2})$/.exec(data.meta.reportingMonth)
    : null;
  const usageMonth = reportMonth && Number(reportMonth[1]) === year
    ? Number(reportMonth[2]) - 1
    : -1;

  Object.entries(rows).forEach(([section, sectionRows]) => {
    if (!Array.isArray(sectionRows)) return;
    sectionRows.forEach((row: any) => {
      if (!row || typeof row !== 'object' || typeof row.name !== 'string' || !row.name.trim()) return;
      metrics.total += 1;
      const start = row.start === '' || row.start == null ? 0 : n(row.start);
      const delivered = row.delivered === '' || row.delivered == null ? 0 : n(row.delivered);
      const end = row.end === '' || row.end == null ? 0 : n(row.end);
      const hasUsage = [row.start, row.delivered, row.end].some(value => value !== '' && value != null);
      if (hasUsage) metrics.usage += start + delivered - end;

      if (section === 'production' || section === 'others') {
        metrics.zdhcScope += 1;
        if (row.level === 'Level 1') metrics.l1 += 1;
        if (row.level === 'Level 2') metrics.l2 += 1;
        if (row.level === 'Level 3') metrics.l3 += 1;
      }

      if (typeof row.expiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.expiry)) {
        const expiry = Date.parse(`${row.expiry}T00:00:00Z`);
        if (Number.isFinite(expiry)) {
          const days = Math.round((expiry - todayUtc) / 86400000);
          if (days <= 60) metrics.expiredOrExpiring += 1;
        }
      }
    });
  });
  if (usageMonth >= 0 && usageMonth < 12) metrics.monthlyUsage[usageMonth] = metrics.usage;
  return metrics;
};

const loadDashboardChemicalMetrics = async (
  units: string[],
  year: number,
): Promise<Record<string, ChemicalMetrics>> => {
  const result: Record<string, ChemicalMetrics> = {};
  await Promise.all(units.map(async unit => {
    const storageKey = `chemical_inventory_${unit}_${year}`;
    let payload: any = null;
    try {
      const doc = await restGet(`inventory_data/${unit}_${year}_chemical`);
      if (doc?.data !== undefined && doc.data !== null) payload = doc.data;
    } catch (error) {
      console.error(`Could not load chemical inventory for ${unit} FY ${year}.`, error);
    }
    if (payload === null) {
      try {
        payload = safeParse(localStorage.getItem(storageKey));
      } catch (error) {
        console.error(`Could not read chemical inventory draft "${storageKey}".`, error);
      }
    }
    result[unit] = deriveChemicalMetrics(payload, year);
  }));
  return result;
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
  chemicalByUnit: Record<string, ChemicalMetrics>,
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
  const chemicalStats = scopeUnits.reduce((total, u) => {
    const current = chemicalByUnit[u] || emptyChemicalMetrics();
    total.total += current.total;
    total.usage += current.usage;
    total.zdhcScope += current.zdhcScope;
    total.l1 += current.l1;
    total.l2 += current.l2;
    total.l3 += current.l3;
    total.expiredOrExpiring += current.expiredOrExpiring;
    current.monthlyUsage.forEach((value, index) => { total.monthlyUsage[index] += value; });
    return total;
  }, emptyChemicalMetrics());
  const chemicalKpis = (stats: ChemicalMetrics): Record<string, number> => ({
    chemical_total: stats.total,
    chemical_usage: stats.usage,
    chemical_zdhc_l1_pct: stats.zdhcScope ? (stats.l1 / stats.zdhcScope) * 100 : 0,
    chemical_zdhc_l2_pct: stats.zdhcScope ? (stats.l2 / stats.zdhcScope) * 100 : 0,
    chemical_zdhc_l3_pct: stats.zdhcScope ? (stats.l3 / stats.zdhcScope) * 100 : 0,
    chemical_expiring: stats.expiredOrExpiring,
  });
  Object.assign(kpi, chemicalKpis(chemicalStats));
  const prevTotal = sumComps(scopeMonthly(year - 1));
  const monthKpis = cur.slice(0, 12).map(derive);
  const monthlyKpi: Record<string, number[]> = {};
  Object.keys(kpi).forEach(k => { monthlyKpi[k] = monthKpis.map(m => m[k]); });
  monthlyKpi.chemical_usage = chemicalStats.monthlyUsage;
  return {
    hasData: hasActivity(curTotal),
    kpi,
    prevHas: hasActivity(prevTotal),
    prevKpi: derive(prevTotal),
    monthlyKpi,
    yearKpi: YEARS.map(y => { const t = sumComps(scopeMonthly(y)); return { year: y, kpi: derive(t), has: hasActivity(t) }; }),
    perUnit: compareUnits.map(u => {
      const t = sumComps(monthlyOf(u, year));
      return { unit: u, kpi: { ...derive(t), ...chemicalKpis(chemicalByUnit[u] || emptyChemicalMetrics()) }, has: hasActivity(t) };
    }),
  };
};

// ---------- Dashboard KPI catalogue (GRI / Higg FEM 4.0 / SBTi) ----------
interface KpiOption {
  id: string; label: string; unit: string; icon: any; color: string; decimals: number;
  group: 'Energy' | 'Emissions' | 'Water' | 'Waste' | 'Production' | 'Chemical' | 'Human Resource'; standard: string;
  better: 'up' | 'down' | 'flat'; ring?: boolean;
}
const KPI_GROUPS: KpiOption['group'][] = ['Energy', 'Emissions', 'Water', 'Waste', 'Production', 'Chemical', 'Human Resource'];
const KPI_OPTIONS: KpiOption[] = [
  { id: 'electricity', label: 'Total Purchased Electricity', unit: 'kWh', icon: Zap, color: '#f59e0b', decimals: 2, group: 'Energy', standard: 'GRI 302-1', better: 'down' },
  { id: 'ghg', label: 'Total GHG Footprint', unit: 'Ton CO₂e', icon: Cloud, color: '#e11d48', decimals: 2, group: 'Emissions', standard: 'GRI 305 • SBTi', better: 'down' },
  { id: 'water', label: 'Total Water Withdrawal', unit: 'm³', icon: Droplets, color: '#0ea5e9', decimals: 2, group: 'Water', standard: 'GRI 303-3 • Higg FEM', better: 'down' },
  { id: 'recycling', label: 'Waste Recycling Rate', unit: '%', icon: Recycle, color: '#10b981', decimals: 2, group: 'Waste', standard: 'GRI 306-4', better: 'up', ring: true },
  { id: 'diesel', label: 'Total Diesel Consumption', unit: 'L', icon: Fuel, color: '#f97316', decimals: 2, group: 'Energy', standard: 'GRI 302-1', better: 'down' },
  { id: 'natural_gas', label: 'Total Natural Gas', unit: 'm³', icon: Flame, color: '#2563eb', decimals: 2, group: 'Energy', standard: 'GRI 302-1', better: 'down' },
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
  { id: 'chemical_total', label: 'Total Chemicals', unit: 'chemicals', icon: FlaskConical, color: '#14b8a6', decimals: 0, group: 'Chemical', standard: 'ZDHC CMSIG', better: 'down' },
  { id: 'chemical_usage', label: 'Monthly Chemical Usage', unit: 'kg', icon: FlaskConical, color: '#0d9488', decimals: 2, group: 'Chemical', standard: 'ZDHC CMSIG', better: 'down' },
  { id: 'chemical_zdhc_l1_pct', label: 'ZDHC Level 1 Compliance', unit: '%', icon: ShieldCheck, color: '#10b981', decimals: 2, group: 'Chemical', standard: 'ZDHC MRSL', better: 'up', ring: true },
  { id: 'chemical_zdhc_l2_pct', label: 'ZDHC Level 2 Compliance', unit: '%', icon: ShieldCheck, color: '#3b82f6', decimals: 2, group: 'Chemical', standard: 'ZDHC MRSL', better: 'up', ring: true },
  { id: 'chemical_zdhc_l3_pct', label: 'ZDHC Level 3 Compliance', unit: '%', icon: ShieldCheck, color: '#8b5cf6', decimals: 2, group: 'Chemical', standard: 'ZDHC MRSL', better: 'up', ring: true },
  { id: 'chemical_expiring', label: 'Expired / Expiring Chemicals', unit: 'chemicals', icon: AlertCircle, color: '#f97316', decimals: 0, group: 'Chemical', standard: 'ZDHC CMSIG', better: 'down' },
  ...HR_KPI_OPTIONS,
];
const CHEMICAL_KPI_IDS = new Set(['chemical_total', 'chemical_usage', 'chemical_zdhc_l1_pct', 'chemical_zdhc_l2_pct', 'chemical_zdhc_l3_pct', 'chemical_expiring']);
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
  card: dark ? 'bg-slate-900/70 border-white/10' : 'bg-white border-slate-200/90',
  chip: dark ? 'bg-white/10 text-slate-200 border-white/10' : 'bg-white/80 text-slate-600 border-slate-200',
  hover: dark ? 'hover:bg-white/10' : 'hover:bg-slate-100',
  track: dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)',
  axis: dark ? '#94a3b8' : '#64748b',
  grid: dark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)',
  rowAlt: dark ? 'bg-white/[0.03]' : 'bg-slate-50/70',
  divider: dark ? 'border-white/10' : 'border-slate-200/70',
});

const GlassPanel: React.FC<{ dark: boolean; className?: string; children: React.ReactNode }> = ({ dark, className = '', children }) => (
  <div className={`rounded-2xl border backdrop-blur-xl ${dark ? 'bg-slate-900/70 border-white/10 shadow-xl shadow-black/30' : 'bg-white/95 border-slate-200/90 shadow-xl shadow-slate-200/70'} ${className}`}>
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

// ---------- Per-KPI visual identity (all 18 cards: accent pair, sparkline style, gauge) ----------
const KPI_STYLE: Record<string, { c2: string; spark: 'area' | 'bars' | 'step' }> = {
  electricity: { c2: '#fb923c', spark: 'area' }, ghg: { c2: '#fb7185', spark: 'area' },
  water: { c2: '#22d3ee', spark: 'area' }, recycling: { c2: '#2dd4bf', spark: 'bars' },
  diesel: { c2: '#facc15', spark: 'step' }, natural_gas: { c2: '#38bdf8', spark: 'area' },
  energy_mj: { c2: '#e879f9', spark: 'bars' }, production: { c2: '#34d399', spark: 'bars' },
  renewable_share: { c2: '#a3e635', spark: 'area' }, ghg_intensity_pcs: { c2: '#a78bfa', spark: 'step' },
  energy_intensity_pcs: { c2: '#f472b6', spark: 'step' }, water_intensity_pcs: { c2: '#67e8f9', spark: 'area' },
  solar_generation: { c2: '#fdba74', spark: 'bars' }, wastewater_recycled: { c2: '#818cf8', spark: 'area' },
  hazardous_waste: { c2: '#fb923c', spark: 'bars' }, non_hazardous_waste: { c2: '#4ade80', spark: 'step' },
  production_kg: { c2: '#5eead4', spark: 'area' }, scope1_ghg: { c2: '#f9a8d4', spark: 'step' },
  scope2_ghg: { c2: '#c084fc', spark: 'bars' },
};

const gaugePct = (opt: KpiOption, value: number, series: number[]): number => {
  if (opt.ring) return Math.max(0, Math.min(100, value));
  const nz = series.filter(v => v > 0);
  if (!nz.length) return 0;
  const mx = Math.max(...nz);
  return Math.max(0, Math.min(100, (nz.reduce((a, b) => a + b, 0) / nz.length / mx) * 100));
};

const KpiSpark: React.FC<{ data: number[]; color: string; c2: string; variant: 'area' | 'bars' | 'step'; decimals: number }> = ({ data, color, c2, variant, decimals }) => {
  const uid = useRef(Math.random().toString(36).slice(2, 8)).current;
  const [hi, setHi] = useState<number | null>(null);
  const [drawn, setDrawn] = useState(false);
  const sig = data.join(',');
  useEffect(() => {
    setDrawn(false);
    const id = window.setTimeout(() => setDrawn(true), 60);
    return () => window.clearTimeout(id);
  }, [sig]);
  const W = 240, H = 40, P = 4, cnt = data.length;
  if (!data.some(v => v > 0)) {
    return <div className="h-16 flex items-end" title="No monthly breakdown available yet"><div className="w-full border-t-2 border-dashed" style={{ borderColor: `${color}66` }} /></div>;
  }
  const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
  const pts = data.map((v, i) => [
    P + (i / Math.max(1, cnt - 1)) * (W - 2 * P),
    max === min ? H / 2 : H - P - 3 - ((v - min) / range) * (H - 2 * P - 6),
  ]);
  const smooth = pts.reduce((a, p, i) => i === 0 ? `M${p[0].toFixed(1)},${p[1].toFixed(1)}`
    : `${a} C${((pts[i - 1][0] + p[0]) / 2).toFixed(1)},${pts[i - 1][1].toFixed(1)} ${((pts[i - 1][0] + p[0]) / 2).toFixed(1)},${p[1].toFixed(1)} ${p[0].toFixed(1)},${p[1].toFixed(1)}`, '');
  const stepP = pts.reduce((a, p, i) => i === 0 ? `M${p[0].toFixed(1)},${p[1].toFixed(1)}` : `${a} L${p[0].toFixed(1)},${pts[i - 1][1].toFixed(1)} L${p[0].toFixed(1)},${p[1].toFixed(1)}`, '');
  const line = variant === 'step' ? stepP : smooth;
  const area = `${line} L${W - P},${H} L${P},${H} Z`;
  const bw = (W - 2 * P) / cnt;
  return (
    <div className="relative"
      onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); setHi(Math.max(0, Math.min(cnt - 1, Math.round(((e.clientX - r.left) / r.width) * (cnt - 1))))); }}
      onMouseLeave={() => setHi(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-16 block overflow-visible">
        <defs>
          <linearGradient id={`ks-a-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.45" /><stop offset="100%" stopColor={c2} stopOpacity="0" /></linearGradient>
          <linearGradient id={`ks-l-${uid}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor={color} /><stop offset="100%" stopColor={c2} /></linearGradient>
          <linearGradient id={`ks-b-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c2} /><stop offset="100%" stopColor={color} /></linearGradient>
        </defs>
        {variant === 'bars' ? data.map((v, i) => {
          const h = Math.max(2, (v / (max || 1)) * (H - 2 * P));
          return <rect key={i} x={P + i * bw + bw * 0.14} y={H - P - h} width={bw * 0.72} height={h} rx={2.5} fill={`url(#ks-b-${uid})`}
            style={{ transformBox: 'fill-box', transformOrigin: 'bottom', transform: drawn ? 'scaleY(1)' : 'scaleY(0)', transition: `transform .7s cubic-bezier(.2,.8,.2,1) ${i * 35}ms, opacity .2s`, opacity: hi === null || hi === i ? 1 : 0.4 }} />;
        }) : (
          <>
            <path d={area} fill={`url(#ks-a-${uid})`} style={{ opacity: drawn ? 1 : 0, transition: 'opacity .9s ease .3s' }} />
            <path d={line} fill="none" stroke={`url(#ks-l-${uid})`} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" pathLength={1}
              style={{ strokeDasharray: 1, strokeDashoffset: drawn ? 0 : 1, transition: 'stroke-dashoffset 1.2s ease', filter: `drop-shadow(0 3px 5px ${color}77)` }} />
          </>
        )}
      </svg>
      {hi !== null && (
        <>
          {variant !== 'bars' && <div className="absolute w-2.5 h-2.5 rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{ left: `${(pts[hi][0] / W) * 100}%`, top: `${(pts[hi][1] / H) * 100}%`, background: color, boxShadow: `0 0 12px ${color}` }} />}
          <div className="absolute -top-8 px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap pointer-events-none shadow-xl z-10"
            style={{ left: `${Math.min(80, Math.max(20, (pts[hi][0] / W) * 100))}%`, transform: 'translateX(-50%)' }}>
            {MONTHS[hi]} · {fmtSmart(data[hi], decimals)}
          </div>
        </>
      )}
    </div>
  );
};

const GaugeRing: React.FC<{ pct: number; color: string; c2: string; dark: boolean; size?: number }> = ({ pct, color, c2, dark, size = 40 }) => {
  const uid = useRef(Math.random().toString(36).slice(2, 8)).current;
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); const id = window.setTimeout(() => setOn(true), 80); return () => window.clearTimeout(id); }, [pct]);
  const shown = useCountUp(pct, 1000);
  const sw = 8, r = (size - sw - 4) / 2, C = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="w-10 h-10 shrink-0">
      <defs><linearGradient id={`gr-${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor={color} /><stop offset="100%" stopColor={c2} /></linearGradient></defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={dark ? 'rgba(255,255,255,.10)' : `${color}22`} strokeWidth={sw} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#gr-${uid})`} strokeWidth={sw} strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - (on ? v : 0) / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1)', filter: `drop-shadow(0 0 5px ${color}aa)` }} />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontSize={15} fontWeight={800} fill={dark ? '#f1f5f9' : '#0f172a'} style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(shown)}%</text>
    </svg>
  );
};

// ---------- Vibrant KPI card (identical richness for all 18 KPIs) ----------
const KpiCard: React.FC<{
  opt: KpiOption; value: number; prev: number | null; series: number[]; dark: boolean; index: number; year: number;
}> = ({ opt, value, prev, series, dark, index, year }) => {
  const t = dTok(dark);
  const Icon = opt.icon;
  const st = KPI_STYLE[opt.id] || { c2: opt.color, spark: 'area' as const };
  const shown = useCountUp(value);
  const pct = gaugePct(opt, value, series);
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    el.style.transform = `perspective(900px) rotateX(${((y / r.height) - 0.5) * -5}deg) rotateY(${((x / r.width) - 0.5) * 5}deg) translateY(-4px)`;
  };
  const onLeave = () => { if (ref.current) ref.current.style.transform = ''; };
  const delta = prev !== null && prev !== 0 ? ((value - prev) / Math.abs(prev)) * 100 : null;
  const good = delta === null || opt.better === 'flat' ? null : opt.better === 'down' ? delta < 0 : delta > 0;
  const tone = good === null
    ? (dark ? 'text-slate-200 bg-white/10' : 'text-slate-600 bg-slate-100')
    : good ? 'text-emerald-600 bg-emerald-500/15' : 'text-rose-600 bg-rose-500/15';
  const DIcon = delta !== null && delta < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave}
      className="esg-fade-up group relative rounded-[22px] p-[1.5px] transition-transform duration-200 ease-out will-change-transform"
      style={{ animationDelay: `${index * 70}ms`, background: `linear-gradient(140deg, ${opt.color}, ${st.c2}66 45%, ${opt.color}30)`, boxShadow: `0 22px 44px -24px ${opt.color}aa, 0 0 0 1px ${opt.color}18` }}>
      <div className="relative rounded-[21px] overflow-hidden p-6"
        style={{ background: dark ? `linear-gradient(150deg, ${opt.color}26, #0b1220 58%, ${st.c2}12)` : `linear-gradient(150deg, ${opt.color}1f, #ffffff 46%, ${st.c2}14)` }}>
        <div className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full blur-3xl opacity-40 group-hover:opacity-70 transition-opacity" style={{ background: opt.color }} />
        <div className="pointer-events-none absolute -left-10 -bottom-12 w-32 h-32 rounded-full blur-3xl opacity-20" style={{ background: st.c2 }} />
        <div className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{ background: `radial-gradient(260px circle at var(--mx,50%) var(--my,50%), ${opt.color}22, transparent 60%)` }} />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white"
              style={{ background: `linear-gradient(135deg, ${opt.color}, ${st.c2})`, boxShadow: `0 10px 22px -8px ${opt.color}` }}>
              <Icon size={17} />
            </div>
            <div className="min-w-0 pt-0.5">
              <p className={`text-xs font-bold leading-tight ${t.title}`}>{opt.label}</p>
              <p className="text-[9px] font-bold tracking-wider uppercase mt-1" style={{ color: opt.color }}>{opt.standard}</p>
            </div>
          </div>
          <div className="flex flex-col items-center gap-0.5 shrink-0">
            <GaugeRing pct={pct} color={opt.color} c2={st.c2} dark={dark} />
            <span className={`text-[8px] font-semibold uppercase tracking-wider ${t.sub}`}>{opt.ring ? (opt.id === 'renewable_share' ? 'renewable' : 'recycled') : 'avg ÷ peak'}</span>
          </div>
        </div>
        <div className="relative mt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className={`text-3xl font-extrabold tracking-tight tabular-nums truncate ${t.title}`} title={`${fmt(value, opt.decimals)} ${opt.unit}`}>{fmtSmart(shown, opt.decimals)}</p>
            <p className={`text-[11px] font-semibold ${t.sub}`}>{opt.unit}</p>
          </div>
          {delta !== null && (
            <span className={`shrink-0 inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[11px] font-extrabold ${tone}`} title={`vs FY ${year - 1}`}>
              <DIcon size={12} />{Math.abs(delta).toFixed(1)}%
            </span>
          )}
        </div>
        <div className="relative mt-2.5 h-16"><KpiSpark data={series} color={opt.color} c2={st.c2} variant={st.spark} decimals={opt.decimals} /></div>
        <p className={`relative text-[9px] font-medium mt-1 ${t.sub}`}>Monthly trend • FY {year}{delta !== null ? ` • vs FY ${year - 1}` : ''}</p>
      </div>
    </div>
  );
};

// ---------- Human Resource rich KPI card (team-leader view; presets listed in HR_RICH_KPI_IDS) ----------
const HrRichKpiCard: React.FC<{
  opt: KpiOption; rich: HrRichSnapshot; dark: boolean; index: number; onOpen: (moduleId: string) => void;
}> = ({ opt, rich, dark, index, onOpen }) => {
  const t = dTok(dark);
  const Icon = opt.icon;
  const st = KPI_STYLE[opt.id] || { c2: opt.color, spark: 'area' as const };
  const target = opt.id === 'hr_hris_breakdown' ? 'hr_total_manpower' : 'hr_summary';
  const ratio = (v: number, base: number): number | null => (base > 0 ? (v / base) * 100 : null);
  const pctText = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}%`);
  const tile = (label: string, value: string, badge: string | null, color: string) => (
    <div className={`min-w-0 rounded-xl border px-1.5 py-1.5 ${dark ? 'border-white/10 bg-white/[0.04]' : 'border-slate-200/80 bg-white/70'}`}>
      <p className={`truncate text-[10px] font-bold uppercase tracking-wider ${t.sub}`}>{label}</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-1 gap-y-0.5">
        <p className={`whitespace-nowrap text-sm font-extrabold tabular-nums ${t.title}`}>{value}</p>
        {badge !== null && <span className="shrink-0 whitespace-nowrap rounded-md px-1 py-0.5 text-[9.5px] font-bold tabular-nums" style={{ color, background: `${color}22` }}>{badge}</span>}
      </div>
    </div>
  );
  const bar = (v: number | null, color: string) => (
    <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: t.track }}>
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(0, Math.min(100, v ?? 0))}%`, background: `linear-gradient(90deg, ${color}, ${st.c2})` }} />
    </div>
  );
  let body: React.ReactNode;
  let footer: string;
  if (opt.id === 'hr_live_pulse') {
    const p = rich.pulse;
    const fill = ratio(p.onRoll, p.budget);
    body = (
      <>
        <div className="grid grid-cols-3 gap-2">
          {tile('Present', p.present === null ? '—' : fmt(p.present, 0), p.present === null ? null : pctText(ratio(p.present, p.attendBase)), '#10b981')}
          {tile('Absent & Leave', p.absentLeave === null ? '—' : fmt(p.absentLeave, 0), p.absentLeave === null ? null : pctText(ratio(p.absentLeave, p.attendBase)), '#f43f5e')}
          {tile('On Roll / Budget', `${fmt(p.onRoll, 0)} / ${fmt(p.budget, 0)}`, `${pctText(fill)} fill`, opt.color)}
        </div>
        {bar(fill, opt.color)}
      </>
    );
    footer = rich.attendance === 'entry'
      ? `Today's attendance entered • ${rich.date}`
      : rich.attendance === 'partial'
        ? `Attendance entered for some units • ${rich.date}`
        : `Today's attendance not entered yet — On Roll uses the Total Manpower active headcount • ${rich.date}`;
  } else if (opt.id === 'hr_hris_breakdown') {
    const h = rich.hris;
    const male = ratio(h.male, h.active) ?? 0;
    const groups: [string, number][] = [['MS', h.ms], ['NMS', h.nms], ['Workers', h.workers]];
    body = (
      <>
        <div className="flex items-end justify-between gap-2">
          <p className={`text-3xl font-extrabold tabular-nums tracking-tight ${t.title}`}>{fmt(h.active, 0)}</p>
          <p className={`pb-1 text-[11px] font-semibold ${t.sub}`}>active manpower</p>
        </div>
        <div className="mt-3 flex h-2 overflow-hidden rounded-full" style={{ background: t.track }}>
          <div className="h-full" style={{ width: `${male}%`, background: '#22d3ee' }} />
          <div className="h-full flex-1" style={{ background: '#f472b6' }} />
        </div>
        <div className={`mt-1.5 flex justify-between text-[11px] font-semibold ${t.sub}`}>
          <span style={{ color: '#22d3ee' }}>♂ Male {pctText(ratio(h.male, h.active))} • {fmt(h.male, 0)}</span>
          <span style={{ color: '#f472b6' }}>♀ Female {pctText(ratio(h.female, h.active))} • {fmt(h.female, 0)}</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {groups.map(([label, n]) => (
            <span key={label} className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-bold tabular-nums ${t.chip}`}>
              {label} {pctText(ratio(n, h.active))} <span className={t.sub}>({fmt(n, 0)})</span>
            </span>
          ))}
        </div>
      </>
    );
    footer = h.records === 0
      ? 'No Total Manpower data on this device yet — the cloud copy syncs on the next Dashboard load'
      : `Total Manpower HRIS • ${fmt(h.records, 0)} records on file`;
  } else if (opt.id === 'hr_sewing_live') {
    const s = rich.sewing;
    body = (
      <div className="grid grid-cols-3 gap-2">
        {tile('Running Machines', fmt(s.machines, 0), null, opt.color)}
        {tile('Sewing Present', s.present === null ? '—' : fmt(s.present, 0), s.present === null ? null : pctText(ratio(s.present, s.attendBase)), '#10b981')}
        {tile('On Roll / Budget', `${fmt(s.onRoll, 0)} / ${fmt(s.budget, 0)}`, `${pctText(ratio(s.onRoll, s.budget))} fill`, opt.color)}
      </div>
    );
    footer = `Sewing group from today's Summary • machines from the latest entered day • ${rich.date}`;
  } else {
    const tv = rich.turnover;
    body = (
      <div className="grid grid-cols-2 gap-2">
        {tile('On Maternity Leave', fmt(tv.maternity, 0), null, '#ec4899')}
        {tile('Separated / Turnover', fmt(tv.separated, 0), `${tv.ratePct.toFixed(2)}%`, '#f43f5e')}
      </div>
    );
    footer = `Last 12 months: ${fmt(tv.last12, 0)} separations • turnover = separations ÷ (on roll + separations)`;
  }
  return (
    <div role="button" tabIndex={0} onClick={() => onOpen(target)} onKeyDown={e => { if (e.key === 'Enter') onOpen(target); }}
      title={target === 'hr_total_manpower' ? 'Open Human Resource → Total Manpower' : 'Open Human Resource → Summary'}
      className="esg-fade-up group relative cursor-pointer rounded-[22px] p-[1.5px] transition-transform duration-200 ease-out hover:-translate-y-1"
      style={{ animationDelay: `${index * 70}ms`, background: `linear-gradient(140deg, ${opt.color}, ${st.c2}66 45%, ${opt.color}30)`, boxShadow: `0 22px 44px -24px ${opt.color}aa, 0 0 0 1px ${opt.color}18` }}>
      <div className="relative h-full overflow-hidden rounded-[21px] p-5"
        style={{ background: dark ? `linear-gradient(150deg, ${opt.color}26, #0b1220 58%, ${st.c2}12)` : `linear-gradient(150deg, ${opt.color}1f, #ffffff 46%, ${st.c2}14)` }}>
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full opacity-40 blur-3xl group-hover:opacity-70 transition-opacity" style={{ background: opt.color }} />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ background: `linear-gradient(135deg, ${opt.color}, ${st.c2})`, boxShadow: `0 10px 22px -8px ${opt.color}` }}>
              <Icon size={17} />
            </div>
            <div className="min-w-0 pt-0.5">
              <p className={`text-xs font-bold leading-tight ${t.title}`}>{opt.label}</p>
              <p className="mt-1 text-[9px] font-bold uppercase tracking-wider" style={{ color: opt.color }}>{opt.standard}</p>
            </div>
          </div>
          {opt.id === 'hr_live_pulse' && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-600">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />LIVE
            </span>
          )}
        </div>
        <div className="relative mt-4">{body}</div>
        <p className={`relative mt-3 text-[10px] font-medium leading-snug ${t.sub}`}>{footer}</p>
      </div>
    </div>
  );
};

// ---------- ESG Performance & Resource Analytics (dependency-free SVG) ----------
const useReveal = (sig: string, delay = 60) => {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); const id = window.setTimeout(() => setOn(true), delay); return () => window.clearTimeout(id); }, [sig, delay]);
  return on;
};

const ChartCard: React.FC<{ dark: boolean; title: string; sub: string; icon: any; color: string; className?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ dark, title, sub, icon: I, color, className = '', right, children }) => {
  const t = dTok(dark);
  return (
    <GlassPanel dark={dark} className={`relative overflow-hidden p-5 ${className}`}>
      <div className="pointer-events-none absolute -right-12 -top-12 w-40 h-40 rounded-full blur-3xl opacity-25" style={{ background: color }} />
      <div className="relative flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}99)`, boxShadow: `0 8px 20px -8px ${color}` }}><I size={18} /></div>
          <div><h4 className={`text-sm font-extrabold ${t.title}`}>{title}</h4><p className={`text-[11px] font-medium ${t.sub}`}>{sub}</p></div>
        </div>
        {right}
      </div>
      <div className="relative">{children}</div>
    </GlassPanel>
  );
};

const DonutMix: React.FC<{ slices: { name: string; value: number; color: string; raw: string }[]; dark: boolean }> = ({ slices, dark }) => {
  const t = dTok(dark);
  const [hi, setHi] = useState<number | null>(null);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const on = useReveal(slices.map(s => s.value).join(','));
  const cx = 110, cy = 110, r = 78, sw = 26, C = 2 * Math.PI * r;
  let acc = 0;
  if (total <= 0) return <div className={`h-56 flex items-center justify-center text-xs font-medium ${t.sub}`}>No energy data saved for this scope yet.</div>;
  const act = hi !== null ? slices[hi] : null;
  return (
    <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5">
      <svg viewBox="0 0 220 220" className="w-52 h-52 shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={t.track} strokeWidth={sw} />
        {slices.map((s, i) => {
          const frac = s.value / total, len = Math.max(0, frac * C - (slices.length > 1 ? 2.5 : 0)), off = acc * C;
          acc += frac;
          if (s.value <= 0) return null;
          return (
            <circle key={s.name} cx={cx} cy={cy} r={r} fill="none" stroke={s.color} strokeWidth={hi === i ? sw + 8 : sw}
              strokeDasharray={`${on ? len : 0} ${C}`} strokeDashoffset={-off} transform={`rotate(-90 ${cx} ${cy})`} className="cursor-pointer"
              style={{ transition: `stroke-dasharray 1s cubic-bezier(.2,.8,.2,1) ${i * 120}ms, stroke-width .2s, opacity .2s`, opacity: hi === null || hi === i ? 1 : 0.4, filter: hi === i ? `drop-shadow(0 0 8px ${s.color})` : undefined }}
              onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} />
          );
        })}
        <text x={cx} y={cy - 10} textAnchor="middle" fontSize={act ? 11 : 10} fontWeight={700} fill={dark ? '#94a3b8' : '#64748b'}>{act ? act.name : 'Total Energy'}</text>
        <text x={cx} y={cy + 12} textAnchor="middle" fontSize={act ? 22 : 19} fontWeight={800} fill={dark ? '#f1f5f9' : '#0f172a'}>{act ? `${((act.value / total) * 100).toFixed(1)}%` : fmtSmart(total, 0)}</text>
        <text x={cx} y={cy + 30} textAnchor="middle" fontSize={10} fontWeight={600} fill={dark ? '#94a3b8' : '#64748b'}>{act ? act.raw : 'MJ'}</text>
      </svg>
      <div className="flex-1 w-full space-y-2">
        {slices.map((s, i) => (
          <div key={s.name} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}
            className={`rounded-xl border px-3 py-2 transition-all cursor-default ${hi === i ? 'scale-[1.02] shadow-lg' : ''} ${t.chip}`} style={hi === i ? { borderColor: s.color } : undefined}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[11px] font-bold"><span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}` }} />{s.name}</span>
              <span className="text-[11px] font-extrabold tabular-nums">{((s.value / total) * 100).toFixed(1)}%</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full overflow-hidden" style={{ background: t.track }}>
              <div className="h-full rounded-full transition-all duration-1000" style={{ width: on ? `${(s.value / total) * 100}%` : '0%', background: `linear-gradient(90deg, ${s.color}, ${s.color}aa)` }} />
            </div>
            <p className={`text-[10px] mt-1 font-medium ${t.sub}`}>{s.raw} • {fmtSmart(s.value, 0)} MJ</p>
          </div>
        ))}
      </div>
    </div>
  );
};

const TrendCombo: React.FC<{ water: number[]; elec: number[]; prod: number[]; dark: boolean }> = ({ water, elec, prod, dark }) => {
  const t = dTok(dark);
  const [hi, setHi] = useState<number | null>(null);
  const uid = useRef(Math.random().toString(36).slice(2, 8)).current;
  const on = useReveal(`${water.join()}|${elec.join()}|${prod.join()}`);
  const W = 640, H = 280, PL = 40, PR = 12, PT = 14, PB = 30, iw = W - PL - PR, ih = H - PT - PB, band = iw / 12;
  const nrm = (a: number[]) => { const m = Math.max(0, ...a); return a.map(v => (m > 0 ? v / m : 0)); };
  const nw = nrm(water), ne = nrm(elec), np = nrm(prod);
  const empty = ![...water, ...elec, ...prod].some(v => v > 0);
  const y = (f: number) => PT + ih - f * ih;
  const bx = (i: number) => PL + i * band + band / 2;
  const pts = np.map((f, i) => [bx(i), y(f)]);
  const line = pts.reduce((a, p, i) => i === 0 ? `M${p[0]},${p[1]}` : `${a} C${(pts[i - 1][0] + p[0]) / 2},${pts[i - 1][1]} ${(pts[i - 1][0] + p[0]) / 2},${p[1]} ${p[0]},${p[1]}`, '');
  const area = `${line} L${pts[11][0]},${PT + ih} L${pts[0][0]},${PT + ih} Z`;
  const bwid = band * 0.26;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2">
        {[['Water (m³)', '#0ea5e9'], ['Electricity (kWh)', '#f59e0b'], ['Production (pcs)', '#10b981']].map(([n2, c]) => (
          <span key={n2} className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${t.sub}`}><span className="w-2.5 h-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}88` }} />{n2}</span>
        ))}
        <span className={`text-[10px] ml-auto ${t.sub}`}>Each series scaled to its own peak (100%)</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block">
          <defs>
            <linearGradient id={`tc-p-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity=".42" /><stop offset="100%" stopColor="#10b981" stopOpacity="0" /></linearGradient>
            <linearGradient id={`tc-w-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#38bdf8" /><stop offset="100%" stopColor="#0369a1" /></linearGradient>
            <linearGradient id={`tc-e-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fbbf24" /><stop offset="100%" stopColor="#d97706" /></linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map(f => (
            <g key={f}><line x1={PL} x2={W - PR} y1={y(f)} y2={y(f)} stroke={t.grid} strokeDasharray={f === 0 ? undefined : '3 5'} />
              <text x={PL - 6} y={y(f) + 3} textAnchor="end" fontSize={9} fill={t.axis}>{Math.round(f * 100)}%</text></g>
          ))}
          {hi !== null && <rect x={PL + hi * band} y={PT} width={band} height={ih} rx={6} fill={dark ? 'rgba(255,255,255,.06)' : 'rgba(16,185,129,.09)'} />}
          {nw.map((f, i) => <rect key={`w${i}`} x={bx(i) - bwid - 1} y={y(f)} width={bwid} height={Math.max(0, f * ih)} rx={3} fill={`url(#tc-w-${uid})`}
            style={{ transformBox: 'fill-box', transformOrigin: 'bottom', transform: on ? 'scaleY(1)' : 'scaleY(0)', transition: `transform .8s cubic-bezier(.2,.8,.2,1) ${i * 40}ms` }} />)}
          {ne.map((f, i) => <rect key={`e${i}`} x={bx(i) + 1} y={y(f)} width={bwid} height={Math.max(0, f * ih)} rx={3} fill={`url(#tc-e-${uid})`}
            style={{ transformBox: 'fill-box', transformOrigin: 'bottom', transform: on ? 'scaleY(1)' : 'scaleY(0)', transition: `transform .8s cubic-bezier(.2,.8,.2,1) ${i * 40 + 60}ms` }} />)}
          <path d={area} fill={`url(#tc-p-${uid})`} style={{ opacity: on ? 1 : 0, transition: 'opacity 1s ease .4s' }} />
          <path d={line} fill="none" stroke="#10b981" strokeWidth={3} strokeLinecap="round" pathLength={1}
            style={{ strokeDasharray: 1, strokeDashoffset: on ? 0 : 1, transition: 'stroke-dashoffset 1.4s ease', filter: 'drop-shadow(0 4px 6px rgba(16,185,129,.5))' }} />
          {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={hi === i ? 5 : 3} fill="#10b981" stroke="#fff" strokeWidth={1.5} style={{ opacity: on ? 1 : 0, transition: 'opacity .6s ease 1s' }} />)}
          {MONTHS.map((m, i) => <text key={m} x={bx(i)} y={H - 10} textAnchor="middle" fontSize={10} fontWeight={hi === i ? 800 : 500} fill={hi === i ? (dark ? '#f1f5f9' : '#0f172a') : t.axis}>{m}</text>)}
          {MONTHS.map((m, i) => <rect key={`h${m}`} x={PL + i * band} y={PT} width={band} height={ih + PB} fill="transparent" onMouseEnter={() => setHi(i)} onMouseMove={() => setHi(i)} onMouseLeave={() => setHi(null)} />)}
        </svg>
        {hi !== null && !empty && (
          <div className="absolute top-2 pointer-events-none rounded-xl bg-slate-900/95 text-white px-3 py-2 text-[11px] shadow-2xl min-w-[150px] z-10"
            style={{ left: `${Math.min(78, Math.max(14, (bx(hi) / W) * 100))}%`, transform: 'translateX(-50%)' }}>
            <p className="font-extrabold mb-1">{MONTHS[hi]}</p>
            <p className="flex justify-between gap-3"><span className="text-sky-300">Water</span><b className="tabular-nums">{fmtSmart(water[hi], 0)} m³</b></p>
            <p className="flex justify-between gap-3"><span className="text-amber-300">Electricity</span><b className="tabular-nums">{fmtSmart(elec[hi], 0)} kWh</b></p>
            <p className="flex justify-between gap-3"><span className="text-emerald-300">Production</span><b className="tabular-nums">{fmtSmart(prod[hi], 0)} pcs</b></p>
          </div>
        )}
        {empty && <div className={`absolute inset-0 flex items-center justify-center text-xs font-medium ${t.sub}`}>No monthly data saved yet.</div>}
      </div>
    </div>
  );
};

const BENCH_METRICS = [
  { id: 'ghg', label: 'GHG' }, { id: 'energy_mj', label: 'Energy' }, { id: 'water', label: 'Water' },
  { id: 'renewable_share', label: 'Renewable %' }, { id: 'recycling', label: 'Recycling %' },
];
const SCORE_ROWS = ['ghg', 'energy_mj', 'water', 'renewable_share', 'recycling', 'ghg_intensity_pcs'];

const Scorecards: React.FC<{ model: DashModel | null; isGroup: boolean; dark: boolean; year: number }> = ({ model, isGroup, dark, year }) => {
  const t = dTok(dark);
  const [metric, setMetric] = useState('ghg');
  const [hi, setHi] = useState<string | null>(null);
  const on = useReveal(`${metric}|${isGroup}|${model?.kpi.ghg}|${model?.kpi.energy_mj}`);
  if (!model) return <div className={`h-40 flex items-center justify-center text-xs ${t.sub}`}>Loading scorecards…</div>;
  if (isGroup) {
    const opt = KPI_OPTIONS.find(o => o.id === metric) || KPI_OPTIONS[0];
    const st = KPI_STYLE[opt.id] || { c2: opt.color, spark: 'area' as const };
    const rows = [...model.perUnit].sort((a, b) => (b.kpi[metric] || 0) - (a.kpi[metric] || 0));
    const mx = opt.ring ? 100 : Math.max(1, ...rows.map(r => r.kpi[metric] || 0));
    return (
      <div>
        <div className="mb-4"><Pills dark={dark} value={metric} onChange={setMetric} items={BENCH_METRICS} /></div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-2.5">
          {rows.map((r, i) => {
            const v = r.kpi[metric] || 0;
            return (
              <div key={r.unit} onMouseEnter={() => setHi(r.unit)} onMouseLeave={() => setHi(null)}
                className={`relative flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors ${hi === r.unit ? (dark ? 'bg-white/10' : 'bg-slate-100') : ''} ${r.has ? '' : 'opacity-50'}`}>
                <span className="w-5 text-[10px] font-extrabold tabular-nums text-slate-400">{i + 1}</span>
                <span className={`w-20 shrink-0 text-xs font-bold ${t.title}`}>{r.unit}</span>
                <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: t.track }}>
                  <div className="h-full rounded-full" style={{ width: on ? `${Math.max(r.has ? 2 : 0, (v / mx) * 100)}%` : '0%', background: `linear-gradient(90deg, ${opt.color}, ${st.c2})`, boxShadow: hi === r.unit ? `0 0 12px ${opt.color}` : undefined, transition: `width 1s cubic-bezier(.2,.8,.2,1) ${i * 50}ms` }} />
                </div>
                <span className={`w-24 text-right text-[11px] font-extrabold tabular-nums ${t.title}`}>{r.has ? fmtSmart(v, opt.decimals > 2 ? 2 : opt.decimals) : 'No data'}</span>
                {hi === r.unit && r.has && (
                  <div className="absolute -top-8 right-2 px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-xl z-10 pointer-events-none">
                    {UNIT_DIRECTORY[r.unit] || r.unit} · {fmt(v, opt.decimals)} {opt.unit}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className={`text-[10px] mt-3 ${t.sub}`}>{opt.label} ({opt.unit}) • ranked highest → lowest • FY {year}</p>
      </div>
    );
  }
  return (
    <div>
      <div className="space-y-4">
        {SCORE_ROWS.map((id, i) => {
          const opt = KPI_OPTIONS.find(o => o.id === id)!;
          const st = KPI_STYLE[id] || { c2: opt.color, spark: 'area' as const };
          const actual = model.kpi[id] || 0;
          const base = model.prevHas ? model.prevKpi[id] ?? 0 : 0;
          const hasBase = model.prevHas && base > 0;
          const target = hasBase ? (opt.better === 'up' ? Math.min(100, base * 1.05) : base * 0.95) : 0;
          const scale = opt.ring ? 100 : Math.max(actual, target, 1e-9) * 1.18;
          const onTrack = hasBase && (opt.better === 'up' ? actual >= target : actual <= target);
          const Icon = opt.icon;
          return (
            <div key={id} onMouseEnter={() => setHi(id)} onMouseLeave={() => setHi(null)} className="relative">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className={`flex items-center gap-2 text-xs font-bold ${t.title}`}>
                  <span className="w-6 h-6 rounded-lg flex items-center justify-center text-white" style={{ background: `linear-gradient(135deg, ${opt.color}, ${st.c2})` }}><Icon size={13} /></span>{opt.label}
                </span>
                <span className="flex items-center gap-2">
                  <span className={`text-[11px] font-extrabold tabular-nums ${t.title}`}>{fmtSmart(actual, opt.decimals)} <span className={`font-medium ${t.sub}`}>{opt.unit}</span></span>
                  {hasBase
                    ? <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${onTrack ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'}`}>{onTrack ? 'On track' : 'Off track'}</span>
                    : <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${t.chip}`}>No baseline</span>}
                </span>
              </div>
              <div className="relative h-3.5 rounded-full" style={{ background: t.track }}>
                <div className="h-full rounded-full" style={{ width: on ? `${Math.min(100, (actual / scale) * 100)}%` : '0%', background: `linear-gradient(90deg, ${opt.color}, ${st.c2})`, boxShadow: `0 0 12px ${opt.color}66`, transition: `width 1s cubic-bezier(.2,.8,.2,1) ${i * 70}ms` }} />
                {hasBase && <div className="absolute -top-1 -bottom-1 w-0.5 rounded-full" style={{ left: `${Math.min(100, (target / scale) * 100)}%`, background: dark ? '#f8fafc' : '#0f172a' }} title="Target" />}
              </div>
              {hi === id && hasBase && (
                <div className="absolute -top-7 right-0 px-2 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-semibold whitespace-nowrap shadow-xl z-10 pointer-events-none">
                  Target {fmt(target, opt.decimals)} • FY {year - 1}: {fmt(base, opt.decimals)} {opt.unit}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className={`text-[10px] mt-3 ${t.sub}`}>Target = 5% improvement vs FY {year - 1} (vertical marker). Actual = FY {year} saved data.</p>
    </div>
  );
};

const AnalyticsSection: React.FC<{ model: DashModel | null; unit: string; year: number; isGroup: boolean; dark: boolean; ncv?: EmissionFactors }> = ({ model, unit, year, isGroup, dark, ncv }) => {
  const t = dTok(dark);
  const f = ncv || DEFAULT_NCV;
  const k = model?.kpi || {};
  const gridMJ = (k.electricity || 0) * f.grid_electricity;
  const solarMJ = (k.solar_generation || 0) * f.grid_electricity;
  const gasMJ = (k.natural_gas || 0) * f.natural_gas;
  const dieselMJ = (k.diesel || 0) * f.diesel;
  const otherMJ = Math.max(0, (k.energy_mj || 0) - gridMJ - solarMJ - gasMJ - dieselMJ);
  const slices = [
    { name: 'Grid Electricity', value: gridMJ, color: '#f59e0b', raw: `${fmtSmart(k.electricity || 0, 0)} kWh` },
    { name: 'Solar Renewable', value: solarMJ, color: '#22c55e', raw: `${fmtSmart(k.solar_generation || 0, 0)} kWh` },
    { name: 'Natural Gas', value: gasMJ, color: '#3b82f6', raw: `${fmtSmart(k.natural_gas || 0, 0)} m³` },
    { name: 'Diesel & Other Fuels', value: dieselMJ + otherMJ, color: '#f43f5e', raw: `${fmtSmart(k.diesel || 0, 0)} L diesel` },
  ];
  const z = Array(12).fill(0);
  const scopeName = isGroup ? 'Epyllion Group' : unit;
  return (
    <section>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/40"><Activity size={15} className="text-white" /></div>
        <h3 className={`text-base font-extrabold ${t.title}`}>ESG Performance &amp; Resource Analytics</h3>
        <span className={`text-[11px] font-medium ${t.sub}`}>• {scopeName} • FY {year}</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <ChartCard dark={dark} className="lg:col-span-2" title="Energy & Carbon Mix" sub="Share of total energy (MJ) by source" icon={Flame} color="#f59e0b">
          <DonutMix slices={slices} dark={dark} />
        </ChartCard>
        <ChartCard dark={dark} className="lg:col-span-3" title="12-Month Resource & Production Trend" sub="Jan–Dec • Water, Electricity & Production" icon={TrendingUp} color="#10b981">
          <TrendCombo water={model?.monthlyKpi.water || z} elec={model?.monthlyKpi.electricity || z} prod={model?.monthlyKpi.production || z} dark={dark} />
        </ChartCard>
        <ChartCard dark={dark} className="lg:col-span-5" title={isGroup ? 'Unit-by-Unit Benchmark' : 'Sustainability Scorecard'}
          sub={isGroup ? 'All 10 units ranked on the selected metric' : `${unit} • actual vs target`} icon={isGroup ? Layers : Target} color="#6366f1">
          <Scorecards model={model} isGroup={isGroup} dark={dark} year={year} />
        </ChartCard>
      </div>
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
  groupStatuses: Record<string, UnitStatus>; canEdit: boolean; ncv?: EmissionFactors;
  restGet: (path: string) => Promise<any>; units: string[]; calendarNotifications: string[]; onOpenModule: (moduleId: string) => void;
}

const DashboardHome: React.FC<DashboardHomeProps> = ({
  unit, year, isGroup, dark, model, loading, error, updatedAt, onRefresh, kpiSelection, onKpiToggle, onKpiReset,
  status, onStatusChange, groupStatuses, canEdit, ncv, restGet, units, calendarNotifications, onOpenModule,
}) => {
  const t = dTok(dark);
  const [customOpen, setCustomOpen] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const [tickerConfig, setTickerConfig] = useState<any>(null);
  const [expiryAlerts, setExpiryAlerts] = useState<string[]>([]);
  const [processTickerAlerts, setProcessTickerAlerts] = useState<string[]>([]);
  const [auditCapTickerAlerts, setAuditCapTickerAlerts] = useState<string[]>([]);
  const [tickerIndex, setTickerIndex] = useState(0);
  let brandLogo = '/epyllion-logo.png';
  try { brandLogo = localStorage.getItem('corporate_brand_logo') || '/epyllion-logo.png'; } catch {}
  const reporting = (model?.perUnit || []).filter(u => u.has).length;
  const groupList = FACTORIES.map(f => groupStatuses[f] || DEFAULT_STATUS);
  const hrLive = useHrManpowerLive(isGroup ? FACTORIES : [unit], restGet);

  useEffect(() => {
    const readTicker = () => {
      try {
        const saved = safeParse(localStorage.getItem('portal_hero_ticker'));
        setTickerConfig(saved && typeof saved === 'object' ? saved : {
          enabled: true,
          mode: 'scroll',
          speedSeconds: 45,
          maxItems: 12,
          sources: { production: { enabled: true }, energy: { enabled: true }, ghg: { enabled: true }, chemical: { enabled: true }, compliance: { enabled: true } },
          customMessages: [],
        });
      } catch (error) {
        console.error('Could not read the Dashboard hero ticker preference.', error);
        setTickerConfig(null);
      }
    };
    readTicker();
    window.addEventListener('portal-hero-ticker-changed', readTicker);
    window.addEventListener('storage', readTicker);
    return () => {
      window.removeEventListener('portal-hero-ticker-changed', readTicker);
      window.removeEventListener('storage', readTicker);
    };
  }, []);

  useEffect(() => {
    if (!tickerConfig?.enabled) { setExpiryAlerts([]); return; }
    let cancelled = false;
    const monitoredUnits = (Array.isArray(tickerConfig.units) && tickerConfig.units.length
      ? tickerConfig.units
      : isGroup ? units : [unit]).filter((name: string) => units.includes(name));
    const loadExpiryAlerts = async () => {
      const alerts: string[] = [];
      const today = new Date();
      const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
      await Promise.all(monitoredUnits.map(async (name: string) => {
        const sources = [
          { path: `inventory_data/${name}_${year}_license_permit_register`, type: 'license' },
          { path: `esg_data/${name}_${year}_esg_administrative`, type: 'audit' },
        ];
        for (const source of sources) {
          try {
            const doc = await restGet(source.path);
            const data = doc?.data && typeof doc.data === 'object' ? doc.data : doc;
            const rows = Array.isArray(data?.rows) ? data.rows : [];
            rows.forEach((row: any) => {
              const date = source.type === 'license'
                ? (row?.permanent ? '' : row?.validUpTo || row?.expiry)
                : row?.nextDue || row?.dueDate || row?.expiry;
              if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
              const days = Math.ceil((Date.parse(`${date}T00:00:00Z`) - todayUtc) / 86400000);
              const limit = Number(tickerConfig.sources?.compliance?.threshold) || 30;
              if (days <= limit) {
                alerts.push(`${name}: ${row?.name || row?.item || (source.type === 'license' ? 'License' : 'Audit')} ${days < 0 ? `expired ${Math.abs(days)}d ago` : `expires in ${days}d`}`);
              }
            });
          } catch (error) {
            console.error(`Could not load ${source.type} expiry data for ${name}.`, error);
          }
        }
      }));
      if (!cancelled) setExpiryAlerts(alerts.slice(0, 8));
    };
    void loadExpiryAlerts();
    return () => { cancelled = true; };
  }, [tickerConfig, restGet, unit, year, isGroup, units]);

  useEffect(() => {
    if (!tickerConfig?.enabled || tickerConfig.sources?.process_electricity?.enabled === false) {
      setProcessTickerAlerts([]);
      return;
    }
    let cancelled = false;
    const readPayload = async (unitName: string, targetYear: number, moduleId: string, localKey: string) => {
      try {
        const doc = await restGet(`inventory_data/${unitName}_${targetYear}_${moduleId}`);
        if (doc?.data && typeof doc.data === 'object') return doc.data;
      } catch (error) {
        console.error(`Could not load ${moduleId} for ${unitName} (${targetYear}).`, error);
      }
      try {
        const local = safeParse(localStorage.getItem(localKey));
        if (local && typeof local === 'object') return local;
      } catch (error) {
        console.error(`Could not read the local ${moduleId} data for ${unitName} (${targetYear}).`, error);
      }
      return null;
    };
    const loadProcessAlerts = async () => {
      const monitoredUnits = (Array.isArray(tickerConfig.units) && tickerConfig.units.length
        ? tickerConfig.units : isGroup ? units : [unit]).filter((name: string) => units.includes(name));
      const alerts: string[] = [];
      await Promise.all(monitoredUnits.map(async (name: string) => {
        const [processData, productionData] = await Promise.all([
          readPayload(name, year, 'process_electricity', `process_electricity_${name}_${year}`),
          readPayload(name, year, 'prod_ops', `prod_ops_${name}_${year}`),
        ]);
        if (!Array.isArray(processData?.columns) || !processData?.values) return;
        const productionRows = monthlyRows(productionData?.rows ?? productionData?.data ?? productionData);
        const processRows = MONTH_NAMES.map((monthName: string, index: number) => ({
          index,
          values: processData.values[monthName] || processData.values[monthName.slice(0, 3)] || {},
        }));
        let latestIndex = -1;
        for (let index = processRows.length - 1; index >= 0; index -= 1) {
          if (processData.columns.some((column: any) => n(processRows[index].values[column.id]) > 0)) { latestIndex = index; break; }
        }
        if (latestIndex < 0) return;
        const currentProduction = productionRows.find(row => MONTH_INDEX(row.month) === latestIndex)?.row;
        const shipmentPcs = sumNumericTree(currentProduction?.shipPcs);
        const periodMonth = MONTH_NAMES[latestIndex];
        await Promise.all(processData.columns.map(async (column: any) => {
          const kwh = n(processRows[latestIndex].values[column.id]);
          if (!(kwh > 0)) return;
          const intensity = shipmentPcs > 0 ? kwh / shipmentPcs : null;
          let baselineIntensity: number | null = null;
          let targetIntensity: number | null = null;
          for (let baseYear = year - 1; baseYear >= Math.max(2022, year - 6); baseYear -= 1) {
            const rawKey = `bte_${name}_${baseYear}_Normalized_process_electricity_Production_total_All_Sources_All_Waste_All_Items_Recycled_Reused_Pcs_shipment_kWh_${column.id}`;
            const targetKey = rawKey.replace(/[^A-Za-z0-9_-]+/g, '-');
            let targetConfig = safeParse(localStorage.getItem(targetKey));
            if (targetConfig?.config) targetConfig = targetConfig.config;
            if (!targetConfig && restGet) {
              try {
                const targetDoc = await restGet(`esg_data/${targetKey}`);
                targetConfig = targetDoc?.config || null;
              } catch (error) {
                console.error(`Could not load the process electricity target for ${name} / ${column.name}.`, error);
              }
            }
            if (!targetConfig) continue;
            const [baseProcess, baseProduction] = await Promise.all([
              readPayload(name, baseYear, 'process_electricity', `process_electricity_${name}_${baseYear}`),
              readPayload(name, baseYear, 'prod_ops', `prod_ops_${name}_${baseYear}`),
            ]);
            const baseColumn = baseProcess?.columns?.find((item: any) => item.id === column.id);
            if (!baseColumn) continue;
            const baseRows = monthlyRows(baseProduction?.rows ?? baseProduction?.data ?? baseProduction);
            let kwhTotal = 0, pcsTotal = 0;
            MONTH_NAMES.forEach((monthName: string, index: number) => {
              const row = baseProcess.values?.[monthName] || baseProcess.values?.[monthName.slice(0, 3)] || {};
              kwhTotal += n(row[baseColumn.id]);
              const productionRow = baseRows.find(item => MONTH_INDEX(item.month) === index)?.row;
              pcsTotal += sumNumericTree(productionRow?.shipPcs);
            });
            if (pcsTotal > 0) {
              baselineIntensity = kwhTotal / pcsTotal;
              const duration = Math.max(1, n(targetConfig.duration));
              const reduction = (n(targetConfig.ltPct) / duration) * (year - baseYear);
              targetIntensity = baselineIntensity * Math.max(0, 1 - reduction / 100);
            }
            break;
          }
          const reference = targetIntensity ?? baselineIntensity;
          const deviation = intensity !== null && reference !== null && reference > 0
            ? ((intensity - reference) / reference) * 100 : null;
          alerts.push(`${name} ${column.name} Electricity: ${fmt(kwh, 0)} kWh${intensity === null ? '' : ` (${fmt(intensity, 4)} kWh/pcs)`}${deviation === null ? '' : ` — ${Math.abs(deviation).toFixed(1)}% ${deviation <= 0 ? 'below' : 'above'} ${targetIntensity === null ? 'baseline' : 'target'}`}`);
        }));
      }));
      if (!cancelled) setProcessTickerAlerts(alerts.slice(0, 8));
    };
    void loadProcessAlerts();
    return () => { cancelled = true; };
  }, [tickerConfig, restGet, unit, year, isGroup, units]);

  useEffect(() => {
    let cancelled = false;
    const monitoredUnits = isGroup ? FACTORIES : [unit];
    const refreshAuditSummaries = async () => {
      const summaries = await Promise.all(monitoredUnits.map(name => loadAuditCapSummary(restGet, name, String(year))));
      if (cancelled) return;
      setAuditCapTickerAlerts(summaries.flatMap(summary => auditTickerMessages(summary)));
    };
    void refreshAuditSummaries();
    window.addEventListener('portal-audit-cap-changed', refreshAuditSummaries);
    window.addEventListener('storage', refreshAuditSummaries);
    return () => {
      cancelled = true;
      window.removeEventListener('portal-audit-cap-changed', refreshAuditSummaries);
      window.removeEventListener('storage', refreshAuditSummaries);
    };
  }, [restGet, unit, year, isGroup]);

  const tickerItems = useMemo(() => {
    if (!tickerConfig?.enabled) return [];
    const enabled = (key: string) => tickerConfig.sources?.[key]?.enabled !== false;
    const items: string[] = [];
    if (enabled('production')) {
      items.push(`Live shipment production: ${fmt(model?.kpi.production || 0, 0)} pcs${isGroup ? ' across all 10 units' : ` at ${unit}`}`);
    }
    if (enabled('energy') && model) {
      items.push(`Energy intensity: ${fmt(model.kpi.energy_intensity_pcs, 2)} MJ/pc`);
    }
    if (enabled('ghg') && model) {
      items.push(`GHG intensity: ${fmt(model.kpi.ghg_intensity_pcs, 3)} kg CO₂e/pc`);
    }
    if (enabled('compliance')) {
      items.push(...(expiryAlerts.length ? expiryAlerts : ['No upcoming license or audit expiries found']));
      items.push(...auditCapTickerAlerts);
    }
    if (enabled('chemical') && model?.kpi.chemical_expiring) {
      items.push(`${model.kpi.chemical_expiring} chemical SDS item(s) expired or expiring soon`);
    }
    if (tickerConfig.sources?.process_electricity?.enabled !== false) items.push(...processTickerAlerts);
    if (tickerConfig.sources?.human_resource?.enabled !== false) items.push(...hrLive.tickerItems);
    items.push(...calendarNotifications);
    if (Array.isArray(tickerConfig.customMessages)) items.push(...tickerConfig.customMessages);
    return items.slice(0, Math.max(1, Number(tickerConfig.maxItems) || 12));
  }, [tickerConfig, model, isGroup, unit, expiryAlerts, processTickerAlerts, calendarNotifications, auditCapTickerAlerts, hrLive.tickerItems]);

  useEffect(() => {
    if (tickerConfig?.mode !== 'rotate' || tickerItems.length < 2) return;
    const timer = window.setInterval(
      () => setTickerIndex(index => (index + 1) % tickerItems.length),
      Math.max(2, Number(tickerConfig.rotateSeconds) || 6) * 1000,
    );
    return () => window.clearInterval(timer);
  }, [tickerConfig, tickerItems.length]);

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
      <section className="relative overflow-hidden rounded-3xl px-5 py-4 sm:px-8 sm:py-6 text-white shadow-[0_24px_60px_-24px_rgba(16,185,129,0.55)] border border-white/10"
        style={{ background: 'radial-gradient(1000px 380px at 88% -25%, rgba(16,185,129,.55), transparent 60%), radial-gradient(700px 320px at -8% 125%, rgba(56,189,248,.32), transparent 60%), linear-gradient(135deg,#020617,#0f172a 55%,#064e3b)' }}>
        <div className="absolute inset-0 opacity-[0.13]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)', backgroundSize: '38px 38px', WebkitMaskImage: 'radial-gradient(ellipse at 75% 0%, #000, transparent 70%)', maskImage: 'radial-gradient(ellipse at 75% 0%, #000, transparent 70%)' } as any} />
        <div className="absolute -right-10 top-6 w-44 h-44 rounded-full bg-emerald-400/20 blur-3xl" style={{ animation: 'esgFloat 7s ease-in-out infinite' }} />
        <div className="absolute right-40 -bottom-10 w-40 h-40 rounded-full bg-sky-400/20 blur-3xl" style={{ animation: 'esgFloat 9s ease-in-out infinite' }} />
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="shrink-0 bg-white/90 backdrop-blur rounded-2xl p-3 shadow-xl w-36 h-20 flex items-center justify-center">
            {logoOk ? (
              <img src={brandLogo} alt="Epyllion Group" style={{ height: '64px', width: 'auto', transform: 'scale(1.3)', objectFit: 'contain' }} onError={() => setLogoOk(false)} />
            ) : (
              <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-sm"><Leaf size={18} /> Epyllion</div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-xl sm:text-3xl font-bold leading-tight tracking-tight">Epyllion Sustainability &amp; ESG Portal</h2>
            <p className="text-xs sm:text-sm text-emerald-50/90 mt-1.5 font-medium">Centralized Environmental Inventory, Compliance &amp; Sustainability Data Centre</p>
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

      {calendarNotifications.length > 0 && (
        <section aria-label="Upcoming calendar notifications" className="space-y-2">
          {calendarNotifications.map((notice, index) => (
            <div key={`${index}-${notice}`} className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-sm">
              {notice}
            </div>
          ))}
        </section>
      )}

      {tickerConfig?.enabled && tickerItems.length > 0 && (
        <section aria-label="Live sustainability and compliance insights" className="overflow-hidden rounded-2xl border border-slate-700/70 bg-gradient-to-r from-slate-950 via-emerald-950 to-slate-950 px-4 py-3 text-xs text-white shadow-lg">
          <div className="mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-200">
            <Activity size={13} className="animate-pulse" /> Live Sustainability &amp; Compliance Insights
          </div>
          {tickerConfig.mode === 'rotate'
            ? <p key={tickerIndex} className="animate-pulse font-medium">{tickerItems[tickerIndex % tickerItems.length]}</p>
            : <div className="flex w-max whitespace-nowrap gap-10" style={{ animation: `esgTickerMarquee ${Math.max(15, Number(tickerConfig.speedSeconds) || 45)}s linear infinite` }}>
              {[...tickerItems, ...tickerItems].map((item, index) => <span key={`${index}-${item}`} className="font-medium">● {item}</span>)}
            </div>}
          <style>{'@keyframes esgTickerMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}@media(prefers-reduced-motion:reduce){.animate-pulse{animation:none!important}}'}</style>
        </section>
      )}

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
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold shadow-md backdrop-blur ${t.chip} ${t.hover}`}>
              <SlidersHorizontal size={13} /> Customize Cards ({kpiSelection.length}/{MAX_KPI_CARDS}) <ChevronDown size={13} className={`transition-transform ${customOpen ? 'rotate-180' : ''}`} />
            </button>
            {customOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setCustomOpen(false)} />
                <div className="absolute right-0 mt-2 w-[22rem] max-w-[92vw] max-h-[26rem] overflow-y-auto z-30 rounded-2xl border border-slate-200 bg-white shadow-2xl p-3">
                  <p className="text-[11px] text-slate-500 px-1 pb-2">Choose any {MAX_KPI_CARDS} of {KPI_OPTIONS.length} KPIs — picking another replaces the oldest card. Saved on this device.</p>
                  {KPI_GROUPS.map(g => (
                    <div key={g} className="mb-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1">{g}</p>
                      {KPI_OPTIONS.filter(o => o.group === g).map(o => {
                        const sel = kpiSelection.includes(o.id);
                        const OIcon = o.icon;
                        return (
                          <button key={o.id} onClick={() => onKpiToggle(o.id)}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors ${sel ? 'bg-emerald-50 text-emerald-800 font-semibold ring-1 ring-emerald-200' : 'text-slate-700 hover:bg-slate-50'}`}>
                            <span className="w-6 h-6 rounded-md flex items-center justify-center shrink-0" style={{ background: `linear-gradient(135deg, ${o.color}, ${(KPI_STYLE[o.id] || { c2: o.color }).c2})`, color: '#fff' }}><OIcon size={13} /></span>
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
          <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {kpiSelection.map(id => (
              <div key={id} className={`h-56 rounded-[22px] border esg-shimmer ${dark ? 'border-white/10' : 'border-slate-200'}`}
                style={{ backgroundImage: `linear-gradient(90deg, ${dark ? 'rgba(255,255,255,.04), rgba(255,255,255,.10), rgba(255,255,255,.04)' : 'rgba(148,163,184,.12), rgba(148,163,184,.28), rgba(148,163,184,.12)'})` }} />
            ))}
          </div>
        ) : (
          <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {kpiSelection.map((id, i) => {
              const opt = KPI_OPTIONS.find(o => o.id === id) || KPI_OPTIONS[0];
              if (HR_RICH_KPI_IDS.has(opt.id)) return <HrRichKpiCard key={`${id}-${unit}`} opt={opt} rich={hrLive.rich} dark={dark} index={i} onOpen={onOpenModule} />;
              return (
                <KpiCard key={`${id}-${year}-${unit}`} opt={opt} index={i} year={year} dark={dark}
                  value={hrLive.kpi[opt.id] ?? model?.kpi[opt.id] ?? 0}
                  prev={model && model.prevHas && !CHEMICAL_KPI_IDS.has(opt.id) ? model.prevKpi[opt.id] ?? 0 : null}
                  series={hrLive.series[opt.id] || model?.monthlyKpi[opt.id] || Array(12).fill(0)} />
              );
            })}
          </div>
        )}
      </section>

      {isGroup && <UnitComparison model={model} year={year} dark={dark} />}

      <AnalyticsSection model={model} unit={unit} year={year} isGroup={isGroup} dark={dark} ncv={ncv} />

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
  const [securityVerificationUser, setSecurityVerificationUser] = useState<UserRecord | null>(null);
  const authAttemptInProgress = useRef(false);
  const handleLogin = useCallback((profile: UserRecord) => {
    authAttemptInProgress.current = false;
    setSecurityVerificationUser(null);
    setUser(profile);
    setBootError('');
    try { localStorage.setItem('sp_session', JSON.stringify(profile)); }
    catch (error) { console.error('Could not cache the activity profile.', error); }
  }, []);
  const beginAuthAttempt = useCallback(() => {
    authAttemptInProgress.current = true;
  }, []);
  const endAuthAttempt = useCallback(() => {
    authAttemptInProgress.current = false;
  }, []);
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
    const saved = localStorage.getItem('portal_theme');
    return THEMES.some(t => t.id === saved) ? (saved as ThemeKey) : 'epyllion_minimal';
  });
  const themeConfig = THEMES.find(t => t.id === currentTheme) || THEMES[0];
  useEffect(() => { document.documentElement.setAttribute('data-theme', currentTheme); }, [currentTheme]);
  const handleThemeChange = useCallback((id: ThemeKey) => {
    setCurrentTheme(id);
    try { localStorage.setItem('portal_theme', id); } catch (e) { console.error(e); }
    void (async () => {
      try {
        const existing = await restGet('settings/portal_preferences');
        if (existing) await restPatch('settings', 'portal_preferences', { theme: id });
        else await restSet('settings', 'portal_preferences', { theme: id });
      } catch (e) { console.error('Failed to save theme preference to Firestore.', e); }
    })();
  }, []);

  // Home Dashboard is the landing page; accordions start collapsed
  const [activeModule, setActiveModule] = useState<string>('dashboard');
  const [otEmailAction, setOtEmailAction] = useState<{ otReqId: string; otAction: 'yes' | 'no'; stage?: string } | null>(null);
  const [otLinkError, setOtLinkError] = useState('');
  const otLinkHandled = useRef(false);
  const [pageEditing, setPageEditing] = useState(false);
  const [pageContentVersion, setPageContentVersion] = useState(0);
  const [pageSaving, setPageSaving] = useState(false);
  const [pageSavedAt, setPageSavedAt] = useState('');
  const [pageSaveError, setPageSaveError] = useState('');
  const [requireEditUnlock, setRequireEditUnlock] = useState(() => localStorage.getItem('portal_require_edit_unlock') !== 'false');
  const [bulkOperationsEnabled, setBulkOperationsEnabled] = useState(() => localStorage.getItem('portal_bulk_operations') === 'true');
  const [qualityAlerts, setQualityAlerts] = useState<DataQualityAlert[]>([]);
  const [verifiedQualityAlerts, setVerifiedQualityAlerts] = useState<string[]>([]);
  const [qualityScanError, setQualityScanError] = useState('');
  const [calendarNotifications, setCalendarNotifications] = useState<string[]>([]);
  const [searchText, setSearchText] = useState('');
  const [searchCategory, setSearchCategory] = useState('All');
  const [searchUnitScope, setSearchUnitScope] = useState<'active' | 'all'>('active');
  const [searchYear, setSearchYear] = useState<number>(0);
  const [searchMonth, setSearchMonth] = useState(-1);
  const [smartSearchAnswer, setSmartSearchAnswer] = useState<SmartAnswer | null>(null);
  const [smartSearchLoading, setSmartSearchLoading] = useState(false);
  const [searchRecords, setSearchRecords] = useState<SavedWorkspaceRecord[] | null>(null);
  const [searchError, setSearchError] = useState('');
  const [highlightRequest, setHighlightRequest] = useState<{ terms: string[]; moduleId: string } | null>(null);
  const [voiceAnswer, setVoiceAnswer] = useState<{ answer: string; record?: SavedWorkspaceRecord; terms: string[] } | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [liveConversationMode, setLiveConversationMode] = useState(false);
  const [voiceConversationTurns, setVoiceConversationTurns] = useState<Array<{ question: string; answer: string }>>([]);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState<'bn-BD' | 'en-US'>(() =>
    typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('bn') ? 'bn-BD' : 'en-US');
  const [voiceError, setVoiceError] = useState('');
  const speechRecognition = useRef<SpeechRecognitionLike | null>(null);
  const liveConversationRef = useRef(false);
  const voiceProcessingRef = useRef(false);
  const voiceConversationRef = useRef<Array<{ question: string; answer: string }>>([]);
  const restartRecognitionRef = useRef<() => void>(() => undefined);
  const restartTimerRef = useRef<number | null>(null);
  useEffect(() => { liveConversationRef.current = liveConversationMode; }, [liveConversationMode]);
  useEffect(() => { voiceConversationRef.current = voiceConversationTurns; }, [voiceConversationTurns]);
  const [settingsStartTab, setSettingsStartTab] = useState('theme');
  const [gridSelection, setGridSelection] = useState<{ kind: 'row' | 'column'; count: number; rowCount: number } | null>(null);
  const isDataEntryPage = activeModule.startsWith('inv_') || activeModule.startsWith('fp_')
    || activeModule.startsWith('kpi_') || activeModule.startsWith('bte_')
    || activeModule.startsWith('legal_') || activeModule.startsWith('license_')
    || activeModule.startsWith('mrsl_') || activeModule.startsWith('hr_')
    || activeModule.startsWith('mcd_') || activeModule.startsWith('esg_')
    || activeModule.startsWith('lts_') || activeModule.startsWith('doc_')
    || activeModule === 'lp_tracking' || activeModule === 'sus_summary_main';
  useEffect(() => {
    setPageEditing(false);
    setPageSavedAt('');
    setPageSaveError('');
    setGridSelection(null);
  }, [activeModule, factory, year]);
  useEffect(() => {
    const refreshPreferences = () => {
      setRequireEditUnlock(localStorage.getItem('portal_require_edit_unlock') !== 'false');
      setBulkOperationsEnabled(localStorage.getItem('portal_bulk_operations') === 'true');
    };
    window.addEventListener('portal-edit-unlock-changed', refreshPreferences);
    window.addEventListener('portal-bulk-operations-changed', refreshPreferences);
    window.addEventListener('storage', refreshPreferences);
    return () => {
      window.removeEventListener('portal-edit-unlock-changed', refreshPreferences);
      window.removeEventListener('portal-bulk-operations-changed', refreshPreferences);
      window.removeEventListener('storage', refreshPreferences);
    };
  }, []);
  const moduleHistory = useRef<string[]>([]);
  const trackedModule = useRef(activeModule);
  const backNavigation = useRef(false);
  const historyBootstrapped = useRef(false);
  type PortalHistoryState = { module: string; modal?: 'editUser' | 'newUser' | 'voice' | 'sidebar' | null };
  const pushPortalHistory = useCallback((state: PortalHistoryState, replace = false) => {
    const method = replace ? 'replaceState' : 'pushState';
    try { window.history[method](state, '', window.location.href); } catch { /* ignore */ }
  }, []);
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
    let unsubscribe: (() => void) | null = null;
    const initializeAuth = async () => {
      try {
        await setPersistence(auth, browserSessionPersistence);
        if (!active) return;
        try { localStorage.removeItem('sp_session'); }
        catch (error) { console.error('Could not clear the cached activity profile.', error); }
        unsubscribe = onAuthStateChanged(auth, async (firebaseUser: any) => {
          if (!active || authAttemptInProgress.current) return;
          if (!firebaseUser) {
            localStorage.removeItem('sp_session');
            setUser(null);
            setSecurityVerificationUser(null);
            setBootLoading(false);
            return;
          }

          setBootLoading(true);
          try {
            let latestUser: any = null;
            for (let attempt = 0; attempt < 5 && !latestUser; attempt++) {
              latestUser = await restGetFresh(`users/${firebaseUser.uid}`);
              if (!latestUser && firebaseUser.email) {
                const matches = await restQuery('users', [
                  { field: 'email', value: firebaseUser.email.trim().toLowerCase() },
                ]);
                latestUser = matches.find((match: any) => match.id === firebaseUser.uid) || null;
              }
              if (!latestUser && attempt < 4) {
                await new Promise<void>(resolve => window.setTimeout(resolve, 400));
              }
            }
            if (!latestUser) throw new Error('Account profile could not be verified.');

            const profile = normalizeUser(latestUser);
            profile.id = latestUser.id || firebaseUser.uid;
            if (profile.status === 'rejected') {
              localStorage.removeItem('sp_session');
              setUser(null);
              setSecurityVerificationUser(null);
              setBootError('Your account has been rejected. Please contact an administrator.');
              await signOut(auth);
              return;
            }
            if (requiresInactivityVerification(profile)) {
              setUser(null);
              setSecurityVerificationUser(profile);
              setBootError('');
              return;
            }
            handleLogin(await updateLastLogin(profile, firebaseUser.uid));
          } catch (error) {
            console.error('Could not verify the signed-in user profile.', error);
            localStorage.removeItem('sp_session');
            setUser(null);
            setSecurityVerificationUser(null);
            setBootError('Unable to verify your account profile. Please sign in again.');
            await signOut(auth).catch(signOutError => {
              console.error('Could not clear the unverified Firebase session.', signOutError);
            });
          } finally {
            if (active) setBootLoading(false);
          }
        });
      } catch (error) {
        console.error('Could not establish browser-session Firebase persistence.', error);
        await signOut(auth).catch(signOutError => {
          console.error('Could not clear Firebase auth after persistence setup failed.', signOutError);
        });
        if (active) {
          setBootError('Secure browser-session sign-in could not be initialized. Reload and try again.');
          setBootLoading(false);
        }
      }
    };
    void initializeAuth();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [handleLogin]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const prefs = await restGet('settings/portal_preferences');
        const savedTheme = typeof prefs?.theme === 'string' ? prefs.theme : '';
        if (THEMES.some(t => t.id === savedTheme) && savedTheme !== localStorage.getItem('portal_theme')) {
          localStorage.setItem('portal_theme', savedTheme);
          setCurrentTheme(savedTheme);
        }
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
  const isAdmin = user?.role === 'admin';
  const isViewer = user?.role === 'viewer';
  const activeParentModule = MODULES.find(module => module.subModules.some(sub => sub.id === activeModule));
  const settingsTabAccessId: Record<string, string> = {
    branding: 'theme', factors: 'emission_factors', lock: 'unit_lock', alerts: 'alert_rules',
    bulk: 'bulk_operations', reports: 'ai_scheduler', ticker: 'hero_ticker',
  };
  const canAccessSettingsTab = useCallback((tab: string) => {
    if (isSuper || isAdmin) return true;
    const accessKey = settingsTabAccessId[tab];
    if (!accessKey) return false;
    const access = user?.settingsAccess?.[accessKey];
    return access === 'view' || access === 'edit';
  }, [isSuper, isAdmin, user]);
  const getModuleAccess = useCallback((moduleId: string): 'edit_export' | 'view_export' | 'none' => {
    if (isSuper || (isAdmin && moduleId !== 'settings' && moduleId !== 'user_management')) return 'edit_export';
    if (!user || moduleId === 'user_management') return 'none';
    if (moduleId === 'settings') {
      return Object.keys(settingsTabAccessId).some(canAccessSettingsTab) ? 'view_export' : 'none';
    }
    if (moduleId === 'doc_calendar' || moduleId === 'doc_audit_file') {
      const documentAccess = user.moduleAccess?.documents;
      if (documentAccess === 'edit_export' || documentAccess === 'view_export') return documentAccess;
      const assignedDocuments = ['doc_hr', 'doc_admin', 'doc_social', 'doc_environment', 'doc_fire_safety']
        .map(id => user.moduleAccess?.[id])
        .filter((access): access is 'edit_export' | 'view_export' => access === 'edit_export' || access === 'view_export');
      if (assignedDocuments.includes('edit_export')) return 'edit_export';
      if (assignedDocuments.includes('view_export')) return 'view_export';
      if (user.allowedModules.includes('documents')) return user.role === 'viewer' ? 'view_export' : 'edit_export';
      if (user.allowedModules.some(id => ['doc_hr', 'doc_admin', 'doc_social', 'doc_environment', 'doc_fire_safety'].includes(id))) {
        return user.role === 'viewer' ? 'view_export' : 'edit_export';
      }
    }
    const parent = MODULES.find(module => module.subModules.some(sub => sub.id === moduleId));
    const parentId = parent?.id || moduleId;
    const storedAccess = user.moduleAccess;
    const legacyId = moduleId === 'hr_ot_monitoring' ? 'hr_work_station' : moduleId;
    if (moduleId === 'esg_mcd_data' && storedAccess && storedAccess[moduleId] === 'none') {
      const sectionAccess = [storedAccess.esg_mcd_accessories, storedAccess.esg_mcd_fabrics];
      if (sectionAccess.includes('edit_export')) return 'edit_export';
      if (sectionAccess.includes('view_export')) return 'view_export';
    }
    if (storedAccess && Object.prototype.hasOwnProperty.call(storedAccess, moduleId)) {
      const direct = storedAccess[moduleId];
      return direct === 'edit_export' || direct === 'view_export' ? direct : 'none';
    }
    if (legacyId !== moduleId && storedAccess && Object.prototype.hasOwnProperty.call(storedAccess, legacyId)) {
      const legacy = storedAccess[legacyId];
      return legacy === 'edit_export' || legacy === 'view_export' ? legacy : 'none';
    }
    if (storedAccess && Object.prototype.hasOwnProperty.call(storedAccess, parentId)) {
      const parentAccess = storedAccess[parentId];
      return parentAccess === 'edit_export' || parentAccess === 'view_export' ? parentAccess : 'none';
    }
    const legacyPermission = user.modulePermissions?.[moduleId] ?? user.modulePermissions?.[legacyId] ?? user.modulePermissions?.[parentId];
    if (legacyPermission === 'editor') return 'edit_export';
    if (legacyPermission === 'viewer' || user.role === 'viewer') {
      return user.allowedModules.includes(moduleId) || user.allowedModules.includes(legacyId) || user.allowedModules.includes(parentId) ? 'view_export' : 'none';
    }
    if (user.allowedModules.includes(moduleId) || user.allowedModules.includes(legacyId) || user.allowedModules.includes(parentId)) {
      return user.role === 'editor' ? 'edit_export' : 'view_export';
    }
    return user.moduleAccess?.[moduleId] ?? user.moduleAccess?.[parentId] ?? 'none';
  }, [isSuper, isAdmin, user, canAccessSettingsTab]);
  const activeModuleAccess = getModuleAccess(activeModule);
  useEffect(() => {
    if (!user || user.status !== 'approved') {
      setCalendarNotifications([]);
      return;
    }
    let active = true;
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const events = await restList('portal_calendar_events').catch(() => []);
        if (!active) return;
        const allowedUnits = new Set(isSuper || isAdmin ? FACTORIES : user.allowedUnits);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const messages = events.flatMap(event => {
          if (!(event.notify === true || event.notify === 'Yes')) return [];
          if (event.unit && event.unit !== 'All Units' && !allowedUnits.has(String(event.unit))) return [];
          if (factory !== GROUP_UNIT && event.unit && event.unit !== 'All Units' && event.unit !== factory) return [];
          const dateText = String(event.date || event.start || '');
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return [];
          const date = new Date(`${dateText}T00:00:00`);
          const days = Math.ceil((date.getTime() - today.getTime()) / 86400000);
          if (days < 0 || days > 30) return [];
          const title = String(event.note || event.title || event.tag || 'Calendar reminder');
          const tag = String(event.tag || event.kind || '').toLowerCase();
          if (/holiday|off-day|off day/.test(tag)) return [`🎉 Your holiday is coming, let's enjoy! ${title} (${dateText})`];
          if (/audit/.test(tag)) return [`Audit reminder: ${title} is scheduled for ${dateText} (${days} day${days === 1 ? '' : 's'} remaining).`];
          if (/submission/.test(tag)) return [`Submission reminder: ${title} is due ${dateText} (${days} day${days === 1 ? '' : 's'} remaining).`];
          if (/buyer/.test(tag)) return [`Buyer mail reminder: ${title} (${dateText}).`];
          return [`Calendar reminder: ${title} (${dateText}).`];
        });
        setCalendarNotifications(messages.slice(0, 8));
      } catch (error) {
        console.error('Could not load upcoming calendar notifications.', error);
      } finally {
        loading = false;
      }
    };
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 15 * 60 * 1000);
    window.addEventListener('portal-calendar-events-changed', refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('portal-calendar-events-changed', refresh);
    };
  }, [user, isSuper, isAdmin, factory]);
  const canEdit = activeModuleAccess === 'edit_export';
  const yearLocked = isDataLocked(factory, year);
  const effectivePageEditing = isDataEntryPage && canEdit && !yearLocked && (!requireEditUnlock || pageEditing);
  const effectiveModuleRole = effectivePageEditing
    ? (user?.role === 'super_admin' || user?.role === 'admin' ? user.role : 'editor')
    : 'viewer';
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('portal-page-editing-changed', {
      detail: effectivePageEditing,
    }));
  }, [activeModule, isDataEntryPage, effectivePageEditing]);
  const loginActivityId = useRef('');

  useEffect(() => {
    if (!user || user.status !== 'approved') return;
    const id = `login_${user.id || user.email}_${Date.now()}`;
    loginActivityId.current = id;
    const timestamp = new Date().toISOString();
    const updateHeartbeat = () => {
      void persistPortalActivityEvent({
        id,
        timestamp,
        lastSeenAt: new Date().toISOString(),
        userName: user.full_name,
        userEmail: user.email,
        role: user.role,
        unit: user.allowedUnits?.[0] || '',
        module: 'Login',
        year: '',
        action: 'Login',
        summary: 'User session started.',
        device: navigator.userAgent,
        status: 'Active',
      }).catch(error => {
        console.error('Failed to update the active-session heartbeat.', error);
      });
    };
    updateHeartbeat();
    const interval = window.setInterval(updateHeartbeat, 30000);
    return () => {
      window.clearInterval(interval);
      if (loginActivityId.current === id) loginActivityId.current = '';
    };
  }, [user]);

  useEffect(() => {
    const onSelection = (event: Event) => {
      const detail = (event as CustomEvent<{ kind: 'row' | 'column'; count: number; rowCount: number } | null>).detail;
      setGridSelection(detail);
    };
    window.addEventListener('portal-grid-selection', onSelection);
    return () => window.removeEventListener('portal-grid-selection', onSelection);
  }, []);

  const saveCurrentPage = async () => {
    if (!isDataEntryPage || !effectivePageEditing || !canEdit) return;
    setPageSaving(true);
    setPageSaveError('');
    const request = new CustomEvent<{ promises: Promise<boolean>[] }>('portal-save-request', {
      detail: { promises: [] },
    });
    window.dispatchEvent(request);
    try {
      if (!request.detail.promises.length) {
        throw new Error('No saveable sections are registered for this page.');
      }
      const results = await Promise.all(request.detail.promises);
      if (results.some(saved => !saved)) throw new Error('One or more sections could not be saved to the cloud.');
      setPageSavedAt(new Date().toLocaleString());
      setPageEditing(false);
    } catch (error) {
      setPageSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setPageSaving(false);
    }
  };

  const cancelCurrentPage = () => {
    const request = new CustomEvent<{ restore: Array<() => void> }>('portal-page-cancel', {
      detail: { restore: [] },
    });
    window.dispatchEvent(request);
    request.detail.restore.forEach(restore => restore());
    setPageEditing(false);
    setPageSavedAt('');
    setPageSaveError('');
    setGridSelection(null);
    setPageContentVersion(version => version + 1);
  };

  const runGridAction = async (action: 'copy' | 'clear' | 'delete') => {
    const request = new CustomEvent<{ action: 'copy' | 'clear' | 'delete'; promises: Promise<boolean>[] }>('portal-grid-action', {
      detail: { action, promises: [] },
    });
    window.dispatchEvent(request);
    if (action === 'copy') {
      try {
        if (!request.detail.promises.length || (await Promise.all(request.detail.promises)).some(result => !result)) {
          setPageSaveError('Unable to copy the selected cells.');
        }
      } catch (error) {
        setPageSaveError(error instanceof Error ? error.message : String(error));
      }
    }
  };

  const navigateToRecord = (record: SavedWorkspaceRecord, terms: string[], keepVoiceCard = false) => {
    const moduleId = routeForRecord(record);
    if (record.unit && FACTORIES.includes(record.unit)) setFactory(record.unit);
    const recordYear = Number(record.year);
    if (Number.isInteger(recordYear) && recordYear > 2000) setYear(recordYear);
    setActiveModule(moduleId);
    setHighlightRequest({ terms, moduleId });
    if (!keepVoiceCard) {
      setSearchText('');
      setVoiceAnswer(null);
    }
  };

  const scheduleRecognitionRestart = () => {
    if (!liveConversationRef.current) return;
    if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
    restartTimerRef.current = window.setTimeout(() => restartRecognitionRef.current(), 300);
  };

  const speakAnswer = (text: string) => {
    if (voiceMuted || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(voiceLanguage === 'bn-BD' ? answerInBangla(text) : text);
    utterance.lang = voiceLanguage;
    if (voiceLanguage === 'bn-BD') {
      const banglaVoice = window.speechSynthesis.getVoices().find(voice => voice.lang.toLowerCase() === 'bn-bd');
      if (banglaVoice) utterance.voice = banglaVoice;
    }
    utterance.onend = scheduleRecognitionRestart;
    utterance.onerror = scheduleRecognitionRestart;
    if (liveConversationRef.current) {
      if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = window.setTimeout(scheduleRecognitionRestart, Math.max(5000, Math.min(30000, text.length * 90)));
    }
    window.speechSynthesis.speak(utterance);
  };

  const answerVoiceQuestion = async (question: string) => {
    const query = question.trim();
    if (!query) return;
    voiceProcessingRef.current = true;
    setVoiceError('');
    const previousTurns = voiceConversationRef.current.slice(-6);
    const isFollowUp = /^(and|also|what about|how about|এর|আর|ওটা|ওটার|সেটা|সেটার|তাহলে)\b/i.test(query)
      || query.split(/\s+/).length <= 3;
    const priorQuestion = previousTurns[previousTurns.length - 1]?.question;
    const searchQuery = isFollowUp && priorQuestion ? `${priorQuestion} ${query}` : query;
    try {
      let records: SavedWorkspaceRecord[] = [];
      try {
        records = await loadSearchRecords();
      } catch (error) {
        console.error('Could not load saved records for the voice assistant.', error);
      }
      const permittedRecords = records.filter(record => {
        const moduleId = routeForRecord(record);
        return Boolean(moduleId) && canAccessModule(moduleId);
      });
      const voiceUnits = factory === GROUP_UNIT
        ? (canViewAllTenUnits ? FACTORIES : userAllowedFactories)
        : [factory];
      const scopedRecords = permittedRecords.filter(record => voiceUnits.includes(String(record.unit || '')));
      const hasManpowerAccess = canAccessModule('hr_summary') || canAccessModule('hr_total_manpower');
      const liveManpower = hasManpowerAccess ? await Promise.all(voiceUnits.map(async unit => {
        const key = `hr_manpower_latest_${unit}`;
        let latest = null;
        try {
          latest = safeParse(localStorage.getItem(key));
        } catch (error) {
          console.warn(`Could not read local live manpower for ${unit}.`, error);
        }
        try {
          const remote = await restGet(`hr_manpower/${unit}_latest`);
          if (remote?.date && (!latest?.date || String(remote.date) > String(latest.date)
            || (String(remote.date) === String(latest.date)
              && String(remote.updatedAt || '') > String(latest.updatedAt || '')))) {
            latest = remote;
            try {
              localStorage.setItem(key, JSON.stringify(remote));
            } catch (error) {
              console.warn(`Could not cache live manpower for ${unit}.`, error);
            }
          }
        } catch (error) {
          console.warn(`Could not refresh live manpower for ${unit}; using the local latest record.`, error);
        }
        return latest ? { unit, ...latest } : null;
      })) : [];
      const compactRecords = (predicate: (record: SavedWorkspaceRecord) => boolean, limit = 20) =>
        scopedRecords.filter(predicate).slice(0, limit).map(record => {
          const data = record.data ?? record.config ?? record.rows ?? {};
          const serialized = JSON.stringify(data);
          return {
            unit: record.unit,
            year: record.year,
            moduleId: record.moduleId,
            subModule: record.subModule,
            data: serialized.length > 1800 ? `${serialized.slice(0, 1800)}…` : data,
          };
        });
      const documentRecords = scopedRecords.filter(record =>
        /document|policy|sop|certificate|license|legal|notice/i.test(
          `${record.moduleId || ''} ${record.subModule || ''} ${record.id || ''} ${record.category || ''}`,
        ) && Boolean(record.extractedText || record.data?.extractedText || record.data?.data?.extractedText));
      const indexedDocuments = documentRecords.slice(0, 20).map(record => {
        const data = record.data ?? {};
        return {
          unit: record.unit,
          year: record.year,
          name: record.name || data.name || data.data?.name || record.fileName || data.fileName,
          fileName: record.fileName || data.fileName || data.data?.fileName,
          extractedText: String(record.extractedText || data.extractedText || data.data?.extractedText || '').slice(0, 5000),
        };
      });
      const voiceSnapshot = {
        selectedUnit: factory,
        selectedYear: year,
        liveManpower: liveManpower.filter(Boolean),
        inventoryProductionEnergyAndGhg: compactRecords(record =>
          /inventory|shipment|production|prod_ops/i.test(`${record.moduleId || ''} ${record.subModule || ''} ${record.id || ''}`)),
        processWiseElectricity: compactRecords(record =>
          /process.?wise|electricity.?breakdown/i.test(`${record.moduleId || ''} ${record.subModule || ''} ${record.id || ''}`)),
        mcdAndAuditCaps: compactRecords(record =>
          /mcd|audit.?file|audit.?cap|doc_audit_file/i.test(`${record.moduleId || ''} ${record.subModule || ''} ${record.id || ''}`)),
        baselinesAndKpis: compactRecords(record =>
          /baseline|kpi/i.test(`${record.moduleId || ''} ${record.subModule || ''} ${record.id || ''}`)),
        licensesAndCalendar: compactRecords(record =>
          /license|permit|legal|calendar/i.test(`${record.moduleId || ''} ${record.subModule || ''} ${record.id || ''}`)),
        indexedDocuments,
      };
      let answerText = '';
      let geminiFailure = '';
      const history = previousTurns.flatMap(turn => [
        { role: 'user' as const, parts: [{ text: turn.question }] },
        { role: 'model' as const, parts: [{ text: turn.answer }] },
      ]);
      const languageName = voiceLanguage === 'bn-BD' ? 'Bangla (বাংলা)' : 'English';
      try {
        answerText = await requestPortalAi({
          task: 'voice_chat',
          systemInstruction: `You are the warm, natural Epyllion Sustainability & ESG Portal AI Assistant. Converse fluently in ${languageName}, matching the selected voice language. Use the complete supplied portal snapshot and conversation history, including indexed document contents, for factual answers. Never invent values, dates, or documents. If a fact is missing, explain that naturally and offer a useful follow-up. Be concise, helpful, and conversational.`,
          history,
          prompt: `User question: ${query}\n\nLive structured portal data and indexed document contents:\n${JSON.stringify(voiceSnapshot)}`,
        });
      } catch (error) {
        geminiFailure = error instanceof Error ? error.message : String(error);
        console.error('Voice AI endpoint failed; using the local assistant fallback.', error);
      }
      if (!answerText) {
        const answer = answerFromSavedRecords(searchQuery, scopedRecords, factory, year);
        answerText = answer
          ? (voiceLanguage === 'bn-BD' ? answerInBangla(answer.answer) : answer.answer)
          : voiceLanguage === 'bn-BD'
            ? `আপনার প্রশ্নটি বুঝেছি। ${factory} • ${year}-এর উপলব্ধ তথ্যে নির্দিষ্ট উত্তরটি এখন নিশ্চিত করতে পারছি না। আপনি চাইলে বিষয়টি একটু অন্যভাবে বলুন, অথবা কোন ইউনিট ও সময়ের তথ্য জানতে চান তা জানাতে পারেন।`
            : `I understand your question. I can't verify that specific detail from the available ${factory} • ${year} records right now. You can rephrase it or tell me which unit and time period you mean.`;
      }
      if (geminiFailure) setVoiceError(`The voice AI endpoint is unavailable; using the local assistant. ${geminiFailure}`);
      setVoiceAnswer({ answer: answerText, terms: [] });
      const turns = [...voiceConversationRef.current, { question: query, answer: answerText }].slice(-6);
      voiceConversationRef.current = turns;
      setVoiceConversationTurns(turns);
      speakAnswer(answerText);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setVoiceError(`Voice search failed: ${message}`);
    } finally {
      voiceProcessingRef.current = false;
      scheduleRecognitionRestart();
    }
  };

  const canUseGlobalSearch = isSuper || user?.searchAccess === true;
  const canUseVoiceAssistant = isSuper || user?.voiceAiAccess === true;
  const canViewAllTenUnits = isSuper || isAdmin || FACTORIES.every(unit => (user?.allowedUnits || []).includes(unit));
  const stopVoiceAssistant = (closePanel = false) => {
    liveConversationRef.current = false;
    setLiveConversationMode(false);
    if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
    speechRecognition.current?.stop();
    window.speechSynthesis?.cancel();
    setVoiceListening(false);
    if (closePanel) {
      setVoiceAnswer(null);
      setVoiceError('');
    }
  };
  const beginRecognition = () => {
    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError('Speech recognition is not supported in this browser.');
      return;
    }
    const recognition = new Recognition();
    recognition.lang = voiceLanguage;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = event => {
      const transcript = Array.from(event.results).map(result => result[0]?.transcript || '').join(' ').trim();
      if (!transcript) return;
      if (/^(stop|বন্ধ করো|বন্ধ কর|থামো)[.!?।\s]*$/i.test(transcript)) {
        stopVoiceAssistant();
        return;
      }
      void answerVoiceQuestion(transcript);
    };
    recognition.onerror = event => {
      setVoiceError(`Speech recognition error: ${event.error}.`);
      setVoiceListening(false);
      if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error)) {
        liveConversationRef.current = false;
        setLiveConversationMode(false);
      } else if (event.error !== 'aborted' && liveConversationRef.current) {
        scheduleRecognitionRestart();
      }
    };
    recognition.onend = () => {
      setVoiceListening(false);
      if (liveConversationRef.current && !voiceProcessingRef.current && !window.speechSynthesis?.speaking) {
        scheduleRecognitionRestart();
      }
    };
    speechRecognition.current = recognition;
    setVoiceListening(true);
    try {
      recognition.start();
    } catch (error) {
      setVoiceListening(false);
      setVoiceError(error instanceof Error ? error.message : 'Speech recognition could not start.');
    }
  };
  restartRecognitionRef.current = () => {
    if (!liveConversationRef.current || voiceListening || voiceProcessingRef.current) return;
    if (window.speechSynthesis?.speaking) { scheduleRecognitionRestart(); return; }
    beginRecognition();
  };
  const startVoiceAssistant = () => {
    if (!canUseVoiceAssistant) return;
    if (liveConversationRef.current) {
      stopVoiceAssistant(true);
      return;
    }
    setVoiceError('');
    setVoiceAnswer(null);
    setVoiceConversationTurns([]);
    voiceConversationRef.current = [];
    liveConversationRef.current = true;
    setLiveConversationMode(true);
    beginRecognition();
  };

  const renderSearchBar = () => (
    <div className="relative w-full max-w-[480px]">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-emerald-300/70" />
        <input
          value={searchText}
          onChange={event => { setSearchText(event.target.value); setSmartSearchAnswer(null); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void performSmartSearch(); } }}
          onFocus={() => { if (searchText.trim().length >= 2 && !searchRecords) void loadSearchRecords().catch(() => undefined); }}
          placeholder="Ask AI about saved portal data…"
          aria-label="AI smart search"
          className="w-full rounded-xl border border-emerald-400/25 bg-slate-950/85 py-2 pl-9 pr-3 text-xs text-slate-100 shadow-inner shadow-black/30 outline-none placeholder:text-slate-400 focus:border-emerald-300/60 focus:ring-1 focus:ring-emerald-300/30"
        />
      </div>
      {searchText.trim().length > 0 && (
        <div className="absolute left-0 top-full z-[70] mt-2 w-[min(90vw,520px)] rounded-2xl border border-emerald-400/20 bg-slate-950/95 p-3 text-slate-100 shadow-2xl shadow-black/40 backdrop-blur-xl">
          <div className="mb-2 grid grid-cols-3 gap-1.5">
            <label className="text-[9px] font-semibold text-slate-400">Unit
              <select value={searchUnitScope} onChange={event => { setSearchUnitScope(event.target.value as 'active' | 'all'); setSmartSearchAnswer(null); }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-[10px] text-slate-100">
                <option value="active">Active Unit</option>
                <option value="all" disabled={!canViewAllTenUnits}>All 10 Units</option>
              </select>
            </label>
            <label className="text-[9px] font-semibold text-slate-400">Year
              <select value={searchYear} onChange={event => { setSearchYear(Number(event.target.value)); setSmartSearchAnswer(null); }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-[10px] text-slate-100">
                {SEARCH_YEARS.map(value => <option key={value} value={value}>{value || 'All Years'}</option>)}
              </select>
            </label>
            <label className="text-[9px] font-semibold text-slate-400">Month
              <select value={searchMonth} onChange={event => { setSearchMonth(Number(event.target.value)); setSmartSearchAnswer(null); }}
                className="mt-1 w-full rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-[10px] text-slate-100">
                <option value={-1}>All</option>
                {MONTH_NAMES.map((month, index) => <option key={month} value={index}>{month}</option>)}
              </select>
            </label>
          </div>
          <div className="mb-2 flex flex-wrap gap-1">
            {['All', 'Inventory', 'Baseline & Target', 'KPI & Summary', 'Licenses & Docs'].map(category => (
              <button key={category} type="button" onClick={() => { setSearchCategory(category); setSmartSearchAnswer(null); }}
                className={`rounded-full border px-2 py-1 text-[9px] font-semibold ${searchCategory === category ? 'border-emerald-300/50 bg-emerald-400/15 text-emerald-200' : 'border-white/10 text-slate-400 hover:bg-white/5'}`}>
                {category}
              </button>
            ))}
          </div>
          {searchError && <p role="alert" className="px-2 py-2 text-[11px] text-rose-300">{searchError}</p>}
          {smartSearchLoading && <p className="px-2 py-2 text-[11px] text-emerald-200">Checking live saved data…</p>}
          {smartSearchAnswer && (
            <div className="mb-2 rounded-xl border border-emerald-300/30 bg-emerald-400/10 p-3">
              <p className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-200">Direct data answer</p>
              <p className="mt-1 text-sm font-bold text-white">{smartSearchAnswer.answer}</p>
              <button type="button" onClick={() => navigateToRecord(smartSearchAnswer.record, smartSearchAnswer.terms)}
                className="mt-2 w-full rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-left text-[10px] font-bold text-amber-100 hover:bg-amber-400/20">
                Open {moduleDisplayName(routeForRecord(smartSearchAnswer.record))} →
              </button>
            </div>
          )}
          {searchText.trim().length < 2 ? <p className="px-2 py-3 text-[11px] text-slate-400">Enter at least 2 characters.</p>
            : !searchRecords ? <p className="px-2 py-3 text-[11px] text-slate-400">Loading saved records…</p>
              : searchResults.length ? searchResults.map((record, index) => {
                const title = moduleDisplayName(routeForRecord(record) || String(record.moduleId || record.subModule || record.id || ''));
                return (
                  <button key={`${record.id || title}_${index}`} type="button"
                    onClick={() => navigateToRecord(record, searchHighlightTerms(record, searchText))}
                    className="block w-full rounded-xl px-3 py-2 text-left hover:bg-emerald-400/10">
                    <span className="block truncate text-xs font-bold text-slate-100">{title}</span>
                    <span className="mt-1 block truncate text-[10px] text-slate-400">{record.unit || 'Group'} • {record.year || '—'} • {categoryForRecord(record)}</span>
                  </button>
                );
              })
                : !smartSearchAnswer && <p className="px-2 py-3 text-[11px] text-slate-400">No matching saved records in this scope.</p>}
          {!smartSearchLoading && searchText.trim().length >= 2 && !smartSearchAnswer && (
            <button type="button" onClick={() => void performSmartSearch()}
              className="mt-1 w-full rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white hover:bg-emerald-500">Ask AI Data Search ↵</button>
          )}
        </div>
      )}
    </div>
  );

  const userAllowedModules = useMemo(() => {
    if (!user) return [];
    return isSuper ? [
      ...MODULES.flatMap(m => [m.id, ...m.subModules.map(s => s.id)]),
      'settings', 'excel_export',
    ] : isAdmin ? [
      ...MODULES.flatMap(m => [m.id, ...m.subModules.map(s => s.id)]),
      'excel_export',
    ] : [...new Set([...user.allowedModules, ...Object.keys(user.modulePermissions || {})])];
  }, [user, isSuper, isAdmin]);

  const userAllowedFactories = useMemo(() => {
    if (!user) return [];
    if (isSuper || isAdmin) return [...FACTORIES];
    return user.allowedUnits || [];
  }, [user, isSuper, isAdmin]);

  const migratedInventoryDocuments = useRef(new Set<string>());
  useEffect(() => {
    if (!user || user.status !== 'approved' || isViewer) return;
    let active = true;
    let running = false;
    const allowedUnits = new Set(userAllowedFactories);
    const migrateLocalInventory = async () => {
      if (!active || running || !navigator.onLine) return;
      running = true;
      let changed = false;
      try {
        for (const draft of readLocalInventoryDrafts()) {
          if (!active) break;
          if (!allowedUnits.has(draft.unit)) continue;
          const documentId = `${draft.unit}_${draft.year}_${draft.moduleId}`;
          const completedKey = `${user.id}:${documentId}`;
          if (migratedInventoryDocuments.current.has(completedKey)) continue;
          try {
            const existing = await restGet(`inventory_data/${documentId}`);
            if (!active) break;
            if (existing) {
              migratedInventoryDocuments.current.add(completedKey);
              continue;
            }
            await restSet('inventory_data', documentId, {
              unit: draft.unit,
              year: draft.year,
              moduleId: draft.moduleId,
              data: draft.data,
              updatedAt: new Date().toISOString(),
            });
            migratedInventoryDocuments.current.add(completedKey);
            changed = true;
          } catch (error) {
            console.error(`Could not migrate local inventory draft "${draft.key}".`, error);
          }
        }
      } finally {
        running = false;
        if (changed && active) window.dispatchEvent(new CustomEvent('inventory-data-changed'));
      }
    };

    void migrateLocalInventory();
    window.addEventListener('online', migrateLocalInventory);
    return () => {
      active = false;
      window.removeEventListener('online', migrateLocalInventory);
    };
  }, [user, isViewer, userAllowedFactories]);

  const canViewGroup = useMemo(
    () => !!user && (isSuper || isAdmin || FACTORIES.every(f => (user.allowedUnits || []).includes(f))),
    [user, isSuper, isAdmin],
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

  const canAccessModule = useCallback((moduleId: string) => getModuleAccess(moduleId) !== 'none',
    [getModuleAccess]);

  const hasUnitAccess = isGroup ? canViewGroup : (isSuper || isAdmin || userAllowedFactories.includes(factory));

  useEffect(() => {
    if (!user || user.status !== 'approved' || otLinkHandled.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('module') !== 'hr' || url.searchParams.get('sub') !== 'ot') return;
    otLinkHandled.current = true;
    const requestId = url.searchParams.get('otReqId');
    const action = url.searchParams.get('otAction');
    const unit = url.searchParams.get('unit');
    const stage = url.searchParams.get('otStage') || undefined;
    if (!canAccessModule('hr_ot_monitoring')) {
      setOtLinkError('You do not have access to Over Time (OT) Monitoring.');
    } else if (unit && (!FACTORIES.includes(unit) || !userAllowedFactories.includes(unit))) {
      setOtLinkError('You do not have access to the unit in this OT email link.');
    } else if ((requestId || action) && (!requestId || (action !== 'yes' && action !== 'no'))) {
      setOtLinkError('The OT email action link is invalid.');
    } else {
      if (unit) setFactory(unit);
      setActiveModule('hr_ot_monitoring');
      if (requestId && (action === 'yes' || action === 'no')) {
        setOtEmailAction({ otReqId: requestId, otAction: action, stage });
      }
    }
    ['module', 'sub', 'otReqId', 'otAction', 'otStage', 'unit'].forEach(key => url.searchParams.delete(key));
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [user, canAccessModule, userAllowedFactories]);

  const loadSearchRecords = useCallback(async (refresh = false) => {
    if (searchRecords && !refresh) return searchRecords;
    setSearchError('');
    try {
      const [inventory, esg, energy, production, calendar, documentIndexes, indexedDocuments, auditFiles] = await Promise.all([
        restList('inventory_data').catch(() => []), restList('esg_data').catch(() => []), restList('energy_data').catch(() => []), restList('production_data').catch(() => []),
        restList('portal_calendar_events').catch(() => []), restList('document_search_index').catch(() => []), restList('portal_document_index').catch(() => []),
        restList('audit_files').catch(() => []),
      ]);
      const records = [
        ...inventory, ...esg, ...documentIndexes, ...indexedDocuments,
        ...auditFiles.map(record => ({ ...record, moduleId: 'doc_audit_file', subModule: 'doc_audit_file' })),
        ...energy.map(record => ({ ...record, unit: record.unit || record.factory, moduleId: record.moduleId || 'elec_solar' })),
        ...production.map(record => ({ ...record, unit: record.unit || record.factory, moduleId: record.moduleId || 'prod_ops' })),
        ...calendar.flatMap(record => {
          const date = String(record.date || record.start || '');
          const eventUnits = record.unit === 'All Units' ? FACTORIES : [record.unit || ''];
          return eventUnits.map(unit => ({
            ...record,
            unit,
            moduleId: 'documents_repository',
            subModule: 'doc_calendar',
            year: record.year || String(new Date(date).getFullYear()),
            data: { title: record.title, note: record.note, tag: record.tag, date, notify: record.notify },
          }));
        }),
      ].filter(record => !String(record.moduleId || '').includes('_certificate') && !String(record.moduleId || '').includes('_attachment')) as SavedWorkspaceRecord[];
      setSearchRecords(records);
      return records;
    } catch (error) {
      console.error('Could not load saved records for global search.', error);
      const message = error instanceof Error ? error.message : String(error);
      setSearchError(`Search could not load saved records: ${message}`);
      throw error;
    }
  }, [searchRecords]);

  useEffect(() => {
    const invalidate = () => setSearchRecords(null);
    window.addEventListener('inventory-data-changed', invalidate);
    window.addEventListener('storage', invalidate);
    return () => {
      window.removeEventListener('inventory-data-changed', invalidate);
      window.removeEventListener('storage', invalidate);
    };
  }, []);

  useEffect(() => {
    if (!user || user.status !== 'approved' || !hasUnitAccess) {
      setQualityAlerts([]);
      return;
    }
    let active = true;
    let running = false;
    const scan = async () => {
      if (running) return;
      running = true;
      try {
        const [inventory, esg, energy, production] = await Promise.all([
          restList('inventory_data').catch(() => []), restList('esg_data').catch(() => []), restList('energy_data').catch(() => []), restList('production_data').catch(() => []),
        ]);
        if (!active) return;
        const local = readLocalInventoryDrafts().map(draft => ({
          unit: draft.unit, year: draft.year, moduleId: draft.moduleId, data: draft.data,
        }));
        const records = [
          ...inventory, ...esg, ...local,
          ...energy.map(record => ({ ...record, unit: record.unit || record.factory, moduleId: record.moduleId || 'elec_solar' })),
          ...production.map(record => ({ ...record, unit: record.unit || record.factory, moduleId: record.moduleId || 'prod_ops' })),
        ] as SavedWorkspaceRecord[];
        const scope = isGroup ? FACTORIES : [factory];
        const alerts = scanDataQuality(records, scope, year);
        setQualityAlerts(alerts);
        setVerifiedQualityAlerts(current => current.filter(id => alerts.some(alert => alert.id === id)));
        setQualityScanError('');
      } catch (error) {
        if (!active) return;
        console.error('Could not scan saved records for data quality alerts.', error);
        setQualityScanError('The data-quality scan is temporarily unavailable. Please try again.');
      } finally {
        running = false;
      }
    };
    void scan();
    const refresh = () => { void scan(); };
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('inventory-data-changed', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('inventory-data-changed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [user, hasUnitAccess, isGroup, factory, year]);

  const moduleQualityAlertQueue = activeModule === 'dashboard' ? [] : qualityAlerts
    .filter(alert => routeForRecord({ moduleId: alert.moduleId } as SavedWorkspaceRecord) === activeModule);
  const activeModuleQualityAlerts = moduleQualityAlertQueue.filter(alert => !verifiedQualityAlerts.includes(alert.id));
  const activeQualityAlertPosition = moduleQualityAlertQueue.length - activeModuleQualityAlerts.length + 1;
  const activeQualityAlert = activeModuleQualityAlerts[0]
    || (activeModule !== 'dashboard' && qualityScanError && !verifiedQualityAlerts.includes('quality-scan-error')
      ? { id: 'quality-scan-error', message: qualityScanError, unit: factory, year: String(year), moduleId: '' }
      : undefined);

  const searchResults = useMemo(() => {
    const queryTerms = searchQueryTokens(normalizeSpeechQuery(searchText));
    if (!searchRecords || queryTerms.length === 0) return [];
    const namedUnits = unitsMentionedInQuery(searchText);
    const scope = searchUnitScope === 'all' && canViewAllTenUnits
      ? namedUnits.length ? namedUnits : FACTORIES
      : isGroup ? namedUnits.length ? namedUnits : FACTORIES : [factory];
    const selectedYear = Number(normalizeSpeechQuery(searchText).match(/\b20\d{2}\b/)?.[0]) || searchYear;
    const queryMonth = queryMonthIndex(searchText);
    const selectedMonth = queryMonth >= 0 ? queryMonth : searchMonth;
    return searchRecords
      .filter(record => scope.includes(String(record.unit || '')))
      .filter(record => !selectedYear || String(record.year || '') === String(selectedYear))
      .filter(record => selectedMonth < 0 || monthlyRows(record.data ?? record.config ?? record.rows).some(row => MONTH_INDEX(row.month) === selectedMonth)
        || Number(String(record.date || '').slice(5, 7)) - 1 === selectedMonth)
      .filter(record => {
        const moduleId = routeForRecord(record);
        return Boolean(moduleId) && canAccessModule(moduleId);
      })
      .filter(record => searchCategory === 'All' || categoryForRecord(record) === searchCategory)
      .filter(record => {
        const text = `${recordSearchText(record)} ${moduleDisplayName(routeForRecord(record) || String(record.moduleId || record.subModule || ''))} ${categoryForRecord(record)}`.toLowerCase();
        return queryTerms.every(term => voiceTermMatches(text, term));
      })
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .slice(0, 8);
  }, [searchRecords, searchText, searchCategory, searchUnitScope, searchYear, searchMonth, isGroup, factory, canViewAllTenUnits, canAccessModule]);

  const performSmartSearch = async () => {
    if (searchText.trim().length < 2) return;
    setSmartSearchLoading(true);
    setSmartSearchAnswer(null);
    setSearchError('');
    try {
      const records = await loadSearchRecords(true);
      const canQueryAll = canViewAllTenUnits && searchUnitScope === 'all';
      const unitScope = canQueryAll || isGroup ? FACTORIES : [factory];
      // Year: one mentioned in the question wins, otherwise the dropdown (defaults to All Years, independent of the header year). 0 = All Years.
      const queryYear = Number(searchText.match(/\b20\d{2}\b/)?.[0]) || 0;
      const aiYear = queryYear || searchYear;
      const liveRecords = await loadLiveSearchRecords(unitScope);
      const liveSet = new Set(liveRecords);
      const accessibleRecords = [...liveRecords, ...records].filter(record => {
        const moduleId = routeForRecord(record);
        return unitScope.includes(String(record.unit || '')) && Boolean(moduleId) && canAccessModule(moduleId);
      });
      const categoryRecords = searchCategory === 'All' ? accessibleRecords
        : accessibleRecords.filter(record => categoryForRecord(record) === searchCategory);
      const metricAnswer = aiYear ? answerSmartMetric(searchText, categoryRecords, factory, aiYear, canQueryAll || isGroup, searchMonth) : null;
      const direct = metricAnswer || (aiYear > 0 && !detectSmartMetric(searchText)
        ? answerFromSavedRecords(searchText, categoryRecords, factory, aiYear)
        : null);
      const candidate = direct?.record || categoryRecords.find(record =>
        /portal_document_index|document_search_index|document|policy|sop|certificate|license|legal/i.test(
          `${record.id || ''} ${record.moduleId || ''} ${record.subModule || ''}`,
        )) || categoryRecords[0];
      if (candidate) {
        // Live Firestore/device data goes first so it is never cut off by the evidence limit.
        const evidenceRecords = [...categoryRecords.filter(record => liveSet.has(record)), ...categoryRecords.filter(record => !liveSet.has(record)).slice(0, 12)];
        const evidence = evidenceRecords.map(record => ({
          unit: record.unit,
          year: record.year,
          moduleId: record.moduleId,
          name: record.name || record.data?.name || record.fileName,
          data: record.data,
          extractedText: record.extractedText || record.data?.extractedText || record.data?.data?.extractedText,
        }));
        try {
          const answer = await requestPortalAi({
            task: 'smart_search',
            systemInstruction: 'Answer the user using only the supplied authorized sustainability portal records and indexed document text. Cite unit, year, document, or record details where available. If evidence is insufficient, state that clearly. Be concise.',
            prompt: `Question: ${searchText}\nYear scope: ${aiYear || 'All Years (2024–2030)'}\n\nAuthorized matching portal records and document text:\n${JSON.stringify(evidence).slice(0, 50000)}`,
          });
          setSmartSearchAnswer({ answer, record: candidate, terms: searchQueryTokens(searchText) });
        } catch (error) {
          console.warn('AI Smart Search is unavailable; showing the matching saved-record answer.', error);
          setSmartSearchAnswer(direct);
        }
      } else {
        setSmartSearchAnswer(direct);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSearchError(`Search could not load saved records: ${message}`);
    } finally {
      setSmartSearchLoading(false);
    }
  };

  useEffect(() => {
    window.addEventListener('storage', invalidateLiveSearchCache);
    return () => window.removeEventListener('storage', invalidateLiveSearchCache);
  }, []);

  useEffect(() => {
    if (searchText.trim().length < 2 || searchRecords) return;
    const timer = window.setTimeout(() => { void loadSearchRecords().catch(() => undefined); }, 200);
    return () => window.clearTimeout(timer);
  }, [searchText, searchRecords, loadSearchRecords]);

  useEffect(() => {
    if (!highlightRequest || activeModule !== highlightRequest.moduleId) return;
    const timeout = window.setTimeout(() => {
      const rows = Array.from(document.querySelectorAll<HTMLElement>('tr, [role="row"], article, li, main section, main div'))
        .filter(row => row.getClientRects().length > 0);
      const normalizedTerms = highlightRequest.terms.map(term => term.toLowerCase()).filter(Boolean);
      const includesTerm = (text: string, term: string) => text.toLowerCase().replace(/,/g, '').includes(term.replace(/,/g, ''));
      const matchesAll = rows.filter(row => {
        const text = row.innerText;
        return normalizedTerms.length > 0 && normalizedTerms.every(term => includesTerm(text, term));
      }).sort((a, b) => a.innerText.length - b.innerText.length);
      const target = matchesAll[0] || rows.filter(row =>
        normalizedTerms.some(term => term.length > 2 && includesTerm(row.innerText, term)),
      ).sort((a, b) => a.innerText.length - b.innerText.length)[0];
      if (!target) return;
      const preferredTerm = normalizedTerms.slice(1).find(term => term.length > 0) || normalizedTerms[0];
      const cell = Array.from(target.querySelectorAll<HTMLElement>('td, th')).find(item =>
        includesTerm(item.innerText, preferredTerm)) || target;
      cell.classList.add('ring-2', 'ring-amber-400', 'bg-amber-400/20');
      cell.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      window.setTimeout(() => cell.classList.remove('ring-2', 'ring-amber-400', 'bg-amber-400/20'), 6500);
    }, 750);
    return () => window.clearTimeout(timeout);
  }, [highlightRequest, activeModule, factory, year]);

  useEffect(() => () => {
    speechRecognition.current?.stop();
    window.speechSynthesis?.cancel();
  }, []);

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
    if (!isSuper && !isAdmin && !user.allowedUnits.includes(factory)) {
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
    const activeId = loginActivityId.current;
    if (activeId) {
      const events = safeParse(localStorage.getItem('portal_activity_logs'));
      const current = Array.isArray(events) ? events.find((entry: any) => entry?.id === activeId) : null;
      if (current) {
        try {
          await persistPortalActivityEvent({ ...current, lastSeenAt: new Date().toISOString(), status: 'Logged out' });
        } catch (error) {
          console.error('Could not mark the activity session as logged out.', error);
          window.dispatchEvent(new CustomEvent('portal-audit-error', { detail: 'The logout event could not be saved to the activity log.' }));
        }
      }
    }
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign out failed.', error);
      setBootError('Sign out failed. Please try again.');
      return;
    }
    localStorage.removeItem('sp_session');
    setUser(null);
    setSecurityVerificationUser(null);
    authAttemptInProgress.current = false;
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
    const totalProdPcs = prodRows.reduce((s, r) => s + sumNumericTree(r.shipPcs), 0);
    const totalProdKg = prodRows.reduce((s, r) => s + sumNumericTree(r.shipKg), 0);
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
    const retained = prev.slice(Math.max(0, prev.length - MAX_KPI_CARDS + 1));
    return persistKpi([...retained, id]);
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
  const [dashChemicalMetrics, setDashChemicalMetrics] = useState<Record<string, ChemicalMetrics>>({});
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
    const accessibleUnits = isGroup ? [...FACTORIES] : userAllowedFactories;
    Promise.all([
      loadDashboardBuckets(factory, year, isGroup, accessibleUnits),
      loadDashboardChemicalMetrics(accessibleUnits, year),
    ])
      .then(([buckets, chemicalMetrics]) => {
        if (!cancelled) {
          setDashBuckets(buckets);
          setDashChemicalMetrics(chemicalMetrics);
          setDashError('');
          setDashUpdated(new Date());
        }
      })
      .catch(e => { if (!cancelled) setDashError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!cancelled) setDashLoading(false); });
    return () => { cancelled = true; };
  }, [user, activeModule, factory, year, hasUnitAccess, isGroup, userAllowedFactories, dashTick]);

  const dashModel = useMemo<DashModel | null>(() => dashBuckets
    ? buildDashModel(dashBuckets, dashChemicalMetrics, {
        unit: factory, year, isGroup, compareUnits: isGroup ? [...FACTORIES] : userAllowedFactories, factors, ncv,
      })
    : null,
  [dashBuckets, dashChemicalMetrics, factory, year, isGroup, userAllowedFactories, factors, ncv]);

  const getKpiSnapshot = useCallback(async (scope: string, reportYear: number) => {
    const grouped = scope === 'GROUP';
    const permittedUnits = isSuper || isAdmin ? [...FACTORIES] : userAllowedFactories;
    if (!grouped && !permittedUnits.includes(scope)) throw new Error(`Unit access denied: ${scope}`);
    const units = grouped ? permittedUnits : [scope];
    const [buckets, chemicals] = await Promise.all([
      loadDashboardBuckets(grouped ? GROUP_UNIT : scope, reportYear, grouped, units),
      loadDashboardChemicalMetrics(units, reportYear),
    ]);
    const snapshotModel = buildDashModel(buckets, chemicals, {
      unit: grouped ? GROUP_UNIT : scope,
      year: reportYear,
      isGroup: grouped,
      compareUnits: grouped ? units : permittedUnits,
      factors,
      ncv,
    });
    const kpi = snapshotModel.kpi;
    return {
      production: kpi.production,
      productionPcs: kpi.production,
      energyIntensity: kpi.energy_intensity_pcs,
      ghgTotal: kpi.ghg,
      water: kpi.water,
      waste: kpi.waste,
      chemicalAlerts: units.reduce((total, unitName) => total + (chemicals[unitName]?.expiredOrExpiring || 0), 0),
    };
  }, [isSuper, isAdmin, userAllowedFactories, factors, ncv]);

  const generateAiReport = useCallback(async (payload: Record<string, unknown>) => {
    const metrics = payload.kpis && typeof payload.kpis === 'object'
      ? payload.kpis as Record<string, number | string | null>
      : {};
    const scope = typeof payload.scope === 'string' ? payload.scope : 'selected units';
    const period = typeof payload.period === 'string' ? payload.period : 'the selected reporting period';
    const production = metrics.production;
    const intensity = metrics.energyIntensity;
    const ghg = metrics.ghgTotal;
    return [
      `Sustainability performance for ${scope} during ${period}.`,
      `Shipment production: ${production ?? '—'} pcs; energy intensity: ${intensity ?? '—'} MJ/pc; GHG emissions: ${ghg ?? '—'} tCO₂e.`,
      'Review the live metrics and compliance alerts against the reporting-period targets before distribution.',
    ].join(' ');
  }, []);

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
    email: '', password: '', full_name: '', role: 'viewer', status: 'approved', allowedModules: [], allowedUnits: [], modulePermissions: {},
    moduleAccess: {}, settingsAccess: {},
  });
  const [backupLoading, setBackupLoading] = useState(false);

  // ---------- Browser History API: mobile hardware/gesture back navigates modules & closes overlays ----------
  useEffect(() => {
    if (!historyBootstrapped.current) {
      historyBootstrapped.current = true;
      pushPortalHistory({ module: activeModule }, true);
      trackedModule.current = activeModule;
      return;
    }
    if (trackedModule.current !== activeModule) {
      if (!backNavigation.current) {
        moduleHistory.current.push(trackedModule.current);
        pushPortalHistory({ module: activeModule });
      }
      backNavigation.current = false;
      trackedModule.current = activeModule;
    }
  }, [activeModule, pushPortalHistory]);

  // Dashboard mount guard: once a user is signed in, keep one extra in-app entry beneath the current one. The first mobile Back press then lands on an
  // in-app entry (absorbed by the popstate handler below) instead of leaving the portal or bouncing the user to the login page.
  const guardedUser = useRef('');
  useEffect(() => {
    if (!user) { guardedUser.current = ''; return; }
    if (guardedUser.current === user.email) return;
    guardedUser.current = user.email;
    pushPortalHistory({ module: activeModule }, true);
    pushPortalHistory({ module: activeModule });
  }, [user, activeModule, pushPortalHistory]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const state = (event.state || {}) as PortalHistoryState;
      let closedOverlay = false;
      if (editingUser) { setEditingUser(null); closedOverlay = true; }
      if (newUserOpen) { setNewUserOpen(false); closedOverlay = true; }
      if (voiceAnswer || voiceError || voiceListening || liveConversationMode) {
        setVoiceAnswer(null);
        setVoiceError('');
        setVoiceListening(false);
        setLiveConversationMode(false);
        if (speechRecognition.current) {
          try { speechRecognition.current.stop(); } catch { /* ignore */ }
        }
        closedOverlay = true;
      }
      if (typeof window !== 'undefined' && window.innerWidth < 768 && sidebarOpen) {
        setSidebarOpen(false);
        closedOverlay = true;
      }
      if (closedOverlay) {
        // Re-push current module so closing an overlay does not leave the page
        pushPortalHistory({ module: activeModule });
        return;
      }
      const nextModule = state.module || 'dashboard';
      if (nextModule !== activeModule) {
        backNavigation.current = true;
        setActiveModule(nextModule);
        return;
      }
      // Already on this module (typically Dashboard) — keep the user inside the app
      pushPortalHistory({ module: activeModule || 'dashboard' });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeModule, editingUser, newUserOpen, voiceAnswer, voiceError, voiceListening, liveConversationMode, sidebarOpen, pushPortalHistory]);

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }
    const previousModule = moduleHistory.current.pop() || 'dashboard';
    backNavigation.current = true;
    setActiveModule(previousModule);
  };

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
    try { const list = await restList('users').catch(() => []); setAllUsers(list.map(normalizeUser)); }
    catch (e: any) { alert('Failed to load users: ' + e.message); }
    finally { setUserLoading(false); }
  };
  useEffect(() => { if (activeModule === 'user_management' && isSuper) loadUsers(); }, [activeModule, isSuper]);

  const loadAuditLogs = async () => {
    setAuditLoading(true);
    setAuditLogError(current => current.startsWith('Failed to load audit logs:') ? '' : current);
    try {
      const logs = await restList('audit_logs').catch(() => []);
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
      setNewUser({
        email: '', password: '', full_name: '', role: 'viewer', status: 'approved',
        allowedModules: [], allowedUnits: [], modulePermissions: {}, moduleAccess: {}, settingsAccess: {},
      });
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
  if (!user) return <LoginScreen
    onLogin={handleLogin}
    initialError={bootError}
    securityVerificationUser={securityVerificationUser}
    onSecurityVerificationRequired={profile => setSecurityVerificationUser(profile)}
    onAuthAttemptStart={beginAuthAttempt}
    onAuthAttemptEnd={endAuthAttempt}
  />;
  if (user.status !== 'approved') return <ApprovalStatusScreen status={user.status} onLogout={logout} />;

  const isDark = /-(800|900|950)\b|black|\[#[01]/i.test(`${themeConfig.pageBg || ''} ${themeConfig.sidebarBg || ''}`);
  const isEpyllion = currentTheme === 'epyllion_minimal';
  const navHover = isDark ? 'hover:bg-white/10' : isEpyllion ? 'hover:bg-[#F4F7F6]' : 'hover:bg-emerald-50';
  const navText = isDark ? 'text-slate-100' : isEpyllion ? 'text-[#0F172A]' : 'text-slate-800';
  const navMuted = isDark ? 'text-slate-400' : 'text-slate-500';
  const navDivider = isDark ? 'border-white/10' : isEpyllion ? 'border-[#CBD5E1]' : 'border-slate-200';
  const navActive = isEpyllion
    ? 'bg-[#008542] text-white shadow-sm ring-1 ring-[#E59819]/70'
    : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-[0_10px_26px_-8px_rgba(16,185,129,.85)] ring-1 ring-emerald-300/60';
  const navSubActive = isEpyllion
    ? 'bg-[#008542] text-white shadow-sm'
    : 'bg-emerald-500 text-white shadow-[0_8px_20px_-8px_rgba(16,185,129,.9)]';
  const BADGES: Record<string, string> = {
    dashboard: 'from-emerald-400 to-teal-600 shadow-emerald-500/50',
    factory_profile: 'from-sky-400 to-blue-600 shadow-sky-500/50',
    inventory_mgmt: 'from-amber-400 to-orange-600 shadow-amber-500/50',
    kpi_mgmt: 'from-violet-400 to-purple-600 shadow-violet-500/50',
    baseline_target: 'from-rose-400 to-pink-600 shadow-rose-500/50',
    long_term_strategy: 'from-indigo-400 to-indigo-700 shadow-indigo-500/50',
    license_permit: 'from-cyan-400 to-cyan-700 shadow-cyan-500/50',
    legal_requirement: 'from-fuchsia-400 to-fuchsia-700 shadow-fuchsia-500/50',
    sustainability_summary: 'from-lime-400 to-green-600 shadow-lime-500/50',
    esg_data_management: 'from-teal-400 to-emerald-700 shadow-teal-500/50',
    human_resource: 'from-pink-400 to-red-500 shadow-pink-500/50',
    administration: 'from-orange-400 to-amber-600 shadow-orange-500/50',
    welfare_counselling: 'from-emerald-400 to-teal-600 shadow-emerald-500/50',
    documents: 'from-yellow-400 to-amber-600 shadow-yellow-500/50',
    excel_export: 'from-green-400 to-green-700 shadow-green-500/50',
    user_management: 'from-blue-400 to-indigo-600 shadow-blue-500/50',
    settings: 'from-slate-400 to-slate-700 shadow-slate-500/50',
  };
  const FALLBACK_BADGES = ['from-sky-400 to-blue-600 shadow-sky-500/50', 'from-orange-400 to-red-500 shadow-orange-500/50', 'from-violet-400 to-purple-600 shadow-violet-500/50', 'from-teal-400 to-cyan-600 shadow-teal-500/50'];
  const badge = (id: string, Icon: any, active = false, idx = 0) => (
    <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white bg-gradient-to-br shadow-lg ${active ? 'from-white/30 to-white/10 shadow-black/10 ring-1 ring-white/40' : (BADGES[id] || FALLBACK_BADGES[idx % FALLBACK_BADGES.length])}`}>
      <Icon size={16} strokeWidth={2.3} />
    </span>
  );
  const unitLabel = (f: string) => f === GROUP_UNIT ? 'Epyllion Group • All 10 Units' : f;
  const selectCls = 'text-xs px-2.5 py-1.5 border border-gray-200 rounded-xl bg-white text-gray-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-400/50';
  const sectionLabel = (text: string) => (
    <div className="flex items-center gap-2 px-3 pt-5 pb-2">
      <span className={`text-[10px] font-extrabold uppercase tracking-[0.16em] ${navMuted}`}>{text}</span>
      <span className={`flex-1 border-t ${navDivider}`} />
    </div>
  );

  const renderNav = (onNavigate?: () => void) => {
    const go = (id: string) => { setActiveModule(id); onNavigate?.(); };
    const visibleModules = MODULES.filter(m => isSuper || userAllowedModules.includes(m.id) || m.subModules.some(s => canAccessModule(s.id)));
    const sysItem = (id: string, label: string, Icon: any) => (
      <button key={id} onClick={() => go(id)}
        className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-2xl text-left text-sm font-semibold transition-all duration-200 ${activeModule === id ? navActive : `${navText} ${navHover}`}`}>
        {badge(id, Icon, activeModule === id)}<span className="flex-1">{label}</span>
      </button>
    );
    return (
      <>
        <nav className="p-3 space-y-1 flex-1">
          {sectionLabel('Overview')}
          <button onClick={() => go('dashboard')}
            className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-2xl text-left text-sm font-semibold transition-all duration-200 ${activeModule === 'dashboard' ? navActive : `${navText} ${navHover}`}`}>
            {badge('dashboard', Home, activeModule === 'dashboard')}<span className="flex-1">Dashboard</span>
            {isGroup && <Layers size={13} className={activeModule === 'dashboard' ? 'text-white' : 'text-emerald-500'} />}
          </button>
          {sectionLabel('Modules')}
          {visibleModules.map((m, mi) => {
            const Icon = m.icon;
            const isExpanded = expandedModules.includes(m.id);
            const subs = m.subModules.filter(sub => canAccessModule(sub.id));
            const hasActive = subs.some(s => s.id === activeModule);
            const epyParentOn = isEpyllion && (hasActive || isExpanded);
            return (
              <div key={m.id} className="flex flex-col">
                <button onClick={() => toggleExpand(m.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-2xl text-left text-sm font-semibold transition-all duration-200 ${epyParentOn ? 'epy-parent-on bg-[#008542] text-white shadow-sm ring-1 ring-[#E59819]/70 hover:bg-[#006B35]' : `${navText} ${navHover} ${hasActive ? (isDark ? 'bg-white/10' : isEpyllion ? 'bg-[#F4F7F6] ring-1 ring-[#CBD5E1]' : 'bg-emerald-50 ring-1 ring-emerald-200') : ''}`}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    {badge(m.id, Icon, false, mi)}
                    <span className="truncate">{m.label}</span>
                  </div>
                  <ChevronDown size={15} className={`shrink-0 ${navMuted} transition-transform duration-300 ${isExpanded ? 'rotate-180 text-emerald-500' : ''}`} />
                </button>
                <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`} aria-hidden={!isExpanded}>
                  <div className="overflow-hidden">
                    <div className={`ml-[26px] mt-1 mb-1.5 space-y-0.5 border-l-2 pl-3 ${navDivider}`}>
                      {subs.map(sub => (
                        <button key={sub.id} tabIndex={isExpanded ? 0 : -1} onClick={() => go(sub.id)}
                          className={`relative w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200 ${activeModule === sub.id ? navSubActive : `${isDark ? 'text-slate-300' : 'text-slate-700'} ${navHover}`}`}>
                          {sub.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
        <div className={`p-3 pt-1 border-t space-y-1 mt-auto ${navDivider}`}>
          {sectionLabel('System')}
          {canAccessModule('excel_export') && sysItem('excel_export', 'Custom Excel Export', FileSpreadsheet)}
          {isSuper && sysItem('user_management', 'User Management', Users)}
          {canAccessModule('settings') && sysItem('settings', 'Settings', Settings)}
        </div>
      </>
    );
  };

  return (
    <div data-theme={currentTheme === 'midnight' ? 'midnight-dark' : isEpyllion ? 'epyllion_minimal' : 'portal-light'}
      className={`relative h-screen flex flex-col transition-colors duration-300 ${themeConfig.pageBg}`}>
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0" style={{
        backgroundImage: isEpyllion ? 'none' : isDark
          ?'radial-gradient(900px 520px at 8% -8%, rgba(16,185,129,.20), transparent 60%), radial-gradient(800px 520px at 100% 0%, rgba(56,189,248,.14), transparent 60%), radial-gradient(700px 500px at 50% 115%, rgba(99,102,241,.14), transparent 60%)'
          : 'radial-gradient(900px 520px at 8% -8%, rgba(16,185,129,.17), transparent 60%), radial-gradient(800px 520px at 100% 0%, rgba(56,189,248,.14), transparent 60%), radial-gradient(700px 500px at 50% 115%, rgba(100,116,139,.16), transparent 60%), linear-gradient(rgba(15,23,42,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(15,23,42,.035) 1px, transparent 1px)',
        backgroundSize: isDark ? undefined : 'auto, auto, auto, 36px 36px, 36px 36px',
      }} />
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
              <button onClick={handleBack} title="Go back" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold shadow-sm hover:bg-gray-50 transition-colors">
                <ArrowLeft size={14} /> Back
              </button>
              {canUseGlobalSearch && <div className="hidden lg:block">{renderSearchBar()}</div>}
              {canUseVoiceAssistant && <button type="button" onClick={startVoiceAssistant} title="Start or end a live voice conversation"
                aria-label={liveConversationMode ? 'End voice conversation' : 'Start live voice conversation'}
                className={`rounded-xl border px-2.5 py-2 text-sm transition-colors ${voiceListening ? 'border-rose-400/40 bg-rose-500/15 text-rose-200' : 'border-emerald-400/25 bg-slate-950/85 text-emerald-200 hover:bg-slate-900'}`}>
                🎙️
              </button>}
              <span className="text-[11px] opacity-60">Unit</span>
              <select value={factory} onChange={e => setFactory(e.target.value)} className={selectCls}>
                {unitSelectorOptions.map(f => <option key={f} value={f}>{unitLabel(f)}</option>)}
              </select>
              <span className="text-[11px] opacity-60">Year</span>
              <select value={year} onChange={e => setYear(parseInt(e.target.value))} className={selectCls}>
                {!YEARS.includes(year) && <option value={year}>{year}</option>}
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

        {canUseGlobalSearch && <div className="hidden px-4 pb-2 md:flex lg:hidden">
          <div className="w-full">{renderSearchBar()}</div>
        </div>}

        <div className="md:hidden px-4 pb-2 flex flex-wrap items-center gap-2">
          <button onClick={handleBack} title="Go back" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-semibold shadow-sm">
            <ArrowLeft size={14} /> Back
          </button>
          <select value={factory} onChange={e => setFactory(e.target.value)} className={`flex-1 ${selectCls}`}>
            {unitSelectorOptions.map(f => <option key={f} value={f}>{unitLabel(f)}</option>)}
          </select>
          <select value={year} onChange={e => setYear(parseInt(e.target.value))} className={`flex-1 ${selectCls}`}>
            {!YEARS.includes(year) && <option value={year}>{year}</option>}
            {YEARS.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          {canUseGlobalSearch && <div className="w-full">{renderSearchBar()}</div>}
          {canUseVoiceAssistant && <button type="button" onClick={startVoiceAssistant} title="Speak English, Bengali, or Banglish"
            aria-label={voiceListening ? 'Stop voice assistant' : 'Start voice assistant'}
            className={`rounded-xl border px-3 py-2 text-sm transition-colors ${voiceListening ? 'border-rose-400/40 bg-rose-500/15 text-rose-200' : 'border-emerald-400/25 bg-slate-950/85 text-emerald-200 hover:bg-slate-900'}`}>
            🎙️ Voice
          </button>}
        </div>
      </header>

      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
        {/* SIDEBAR */}
        {sidebarOpen && (
          <aside className={`relative w-72 shrink-0 ${themeConfig.sidebarBg} ${navText} border-r-2 ${navDivider} shadow-2xl shadow-slate-900/15 flex-col h-full overflow-y-auto hidden md:flex transition-colors duration-300`}>
            <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: isEpyllion ? 'none' : isDark
              ? 'radial-gradient(420px 260px at 0% 0%, rgba(16,185,129,.22), transparent 65%), radial-gradient(360px 300px at 100% 100%, rgba(56,189,248,.14), transparent 65%)'
              : 'radial-gradient(420px 260px at 0% 0%, rgba(16,185,129,.16), transparent 65%), radial-gradient(360px 300px at 100% 100%, rgba(99,102,241,.10), transparent 65%), linear-gradient(180deg, rgba(255,255,255,.55), rgba(241,245,249,.35))' }} />
            <div className="relative flex flex-col flex-1 min-h-full">{renderNav()}</div>
          </aside>
        )}

        {/* MOBILE DRAWER */}
        {sidebarOpen && (
          <div className="md:hidden fixed inset-0 z-30 flex">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
            <div className={`relative w-72 max-w-[85%] h-full shadow-2xl overflow-y-auto flex flex-col ${themeConfig.sidebarBg} ${navText}`}>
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
          {activeQualityAlert && (
            <div role="alert" className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <span><strong className="mr-1">Alert {activeModuleQualityAlerts.length ? `${activeQualityAlertPosition} of ${moduleQualityAlertQueue.length}` : '1 of 1'} · {moduleDisplayName(activeQualityAlert.moduleId || activeModule)}</strong>
                {activeQualityAlert.unit} • {activeQualityAlert.year} — {activeQualityAlert.message}</span>
              <button type="button"
                onClick={() => {
                  if (activeQualityAlert.id === 'quality-scan-error') setQualityScanError('');
                  else setVerifiedQualityAlerts(current => [...current, activeQualityAlert.id]);
                }}
                className="shrink-0 rounded-md border border-amber-400/60 px-2.5 py-1 font-bold hover:bg-amber-100"
                aria-label="Verify and dismiss this data-quality alert">✓ Check</button>
            </div>
          )}
          {otLinkError && (
            <div role="alert" className="mb-4 flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {otLinkError}
              <button type="button" onClick={() => setOtLinkError('')} aria-label="Dismiss OT link error"><X size={16} /></button>
            </div>
          )}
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
          {isDataEntryPage && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-3 py-1 text-xs font-bold ${effectivePageEditing ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                  {yearLocked ? '🔒 Locked by Settings' : effectivePageEditing ? '✏️ Editing Enabled' : '🔒 View Mode'}
                </span>
                {pageSavedAt && <span className="text-xs font-semibold text-emerald-700">Saved to Cloud! {pageSavedAt}</span>}
                {pageSaveError && <span role="alert" className="text-xs font-semibold text-red-600">{pageSaveError}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {gridSelection && effectivePageEditing && bulkOperationsEnabled && (
                  <>
                    <span className="text-[11px] text-slate-500">{gridSelection.kind === 'row' ? `${gridSelection.rowCount} row(s) selected` : `${gridSelection.count} cells selected`}</span>
                    <button type="button" onClick={() => void runGridAction('copy')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Copy {gridSelection.kind}</button>
                    <button type="button" onClick={() => void runGridAction('clear')} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">Clear {gridSelection.kind}</button>
                    {gridSelection.kind === 'row' && <button type="button" onClick={() => void runGridAction('delete')} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">Delete Selected Rows</button>}
                  </>
                )}
                {!effectivePageEditing ? (
                  requireEditUnlock && canEdit && !yearLocked && <button type="button" onClick={() => { setPageSaveError(''); setPageEditing(true); }} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600">Edit</button>
                ) : (
                  <>
                    <button type="button" disabled={pageSaving} onClick={() => void saveCurrentPage()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                      <Save size={14} /> {pageSaving ? 'Saving…' : 'Save Data'}
                    </button>
                    <button type="button" disabled={pageSaving} onClick={cancelCurrentPage} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                  </>
                )}
              </div>
            </div>
          )}
          <div key={`${activeModule}-${factory}-${year}-${pageContentVersion}`} className="min-w-0">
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
              onRefresh={() => { clearAllFsCache(); setDashTick(t => t + 1); }}
              kpiSelection={kpiSelection}
              onKpiToggle={toggleKpi}
              onKpiReset={resetKpi}
              onOpenModule={setActiveModule}
              status={unitStatus}
              onStatusChange={changeUnitStatus}
              groupStatuses={groupStatuses}
              canEdit={canEdit}
              ncv={ncv}
              restGet={restGet}
              units={userAllowedFactories}
              calendarNotifications={calendarNotifications}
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

                   {activeModule === '__legacy_user_management__' && isSuper && (
                     <div className="mb-3 flex gap-2 border-b border-gray-200">
                       <button onClick={() => setAdminTab('users')} className={`px-3 py-2 text-xs font-semibold border-b-2 ${adminTab === 'users' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                         Users
                       </button>
                       <button onClick={() => setAdminTab('audit')} className={`px-3 py-2 text-xs font-semibold border-b-2 ${adminTab === 'audit' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                         Audit Logs
                       </button>
                     </div>
                   )}

                   {activeModule === '__legacy_user_management__' && isSuper && adminTab === 'users' && (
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

                                    {activeModule === 'user_management' && isSuper && (
                                      <UserManagement
                                        currentUser={user}
                                        userRole={user.role}
                                        restGet={restGet}
                                        restSet={restSet}
                                        restList={restList}
                                        restDelete={restDelete}
                                        onCreateUser={async ({ email, password, fullName, role }) => {
                                          const credential = await createUserWithEmailAndPassword(provisioningAuth, email, password);
                                          try {
                                            await signOut(provisioningAuth);
                                          } catch (error) {
                                            console.error('Could not sign out the user-provisioning Auth instance.', error);
                                          }
                                          return { id: credential.user.uid };
                                        }}
                                      />
                                    )}

                                    {activeModule.startsWith('kpi_') && (
            <KpiManagement
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
            />
          )}

          {activeModule.startsWith('bte_') && (
                         <BaselineTargetEvaluation
                activeSubModule={activeModule}
                selectedUnit={factory}
                unitFullName={UNIT_FULL_NAMES[factory] || factory}
                selectedYear={year.toString()}
                userRole={effectiveModuleRole}
                restGet={restGet}
                restSet={restSet}
              />
          )}

          {activeModule === 'lts_main' && (
                         <LongTermStrategy
                selectedUnit={factory}
                unitFullName={UNIT_FULL_NAMES[factory] || factory}
                selectedYear={year.toString()}
                userRole={effectiveModuleRole}
              />
          )}

          {activeModule === 'lp_tracking' && (
            <LicensePermitTracking
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
              UNIT_DIRECTORY={FACTORY_DIRECTORY}
              logoSrc="/epyllion-logo.png"
            />
          )}

          {activeModule === 'mrsl_rsl_monitoring' && (
            <MrslRslMonitoring
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
              UNIT_DIRECTORY={FACTORY_DIRECTORY}
              logoSrc="/epyllion-logo.png"
            />
          )}

          {activeModule === 'legal_main' && (
            <LegalRequirementMonitoring
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
              UNIT_DIRECTORY={FACTORY_DIRECTORY}
              logoSrc="/epyllion-logo.png"
            />
          )}

          {activeModule === 'sus_summary_main' && (
            <SustainabilitySummary
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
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
              activeSubModule="hr_summary"
              unitAddress={FACTORY_DIRECTORY[factory]?.address || ''}
              epyllionLogoUrl="/epyllion-logo.png"
              userName={user.full_name}
              userEmail={user.email}
              canEditModule={canEdit && !yearLocked}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              isDark={currentTheme === 'midnight'}
              restGet={restGet}
              restGetFresh={restGetFresh}
              restSet={restSet}
            />
          )}

          {activeModule === 'esg_mcd_data' && (
            <McdDataManagement
              activeSubModule="mcd_accessories"
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
              sectionPermissions={{
                accessories: getModuleAccess('esg_mcd_accessories') === 'edit_export',
                fabrics: getModuleAccess('esg_mcd_fabrics') === 'edit_export',
              }}
            />
          )}

          {activeModule.startsWith('mcd_') && (
            <McdDataManagement
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              pageEditing={effectivePageEditing}
              restGet={restGet}
              restSet={restSet}
            />
          )}

          {activeModule === 'hr_ot_monitoring' && (
            canAccessModule('hr_ot_monitoring') ? (
              <OverTimeMonitoring
                unitId={factory}
                unitName={UNIT_FULL_NAMES[factory] || factory}
                theme={currentTheme === 'midnight' ? 'midnight_pro' : 'epyllion_minimal'}
                currentUser={{
                  name: user.full_name,
                  email: user.email,
                  role: effectiveModuleRole,
                }}
                canEdit={effectivePageEditing && hasUnitAccess}
                isSuperAdmin={user?.role === 'super_admin'}
                emailAction={otEmailAction}
                onEmailActionHandled={() => setOtEmailAction(null)}
              />
            ) : (
              <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                You do not have access to this Human Resource sub-module.
              </div>
            )
          )}

          {activeModule.startsWith('hr_') && activeModule !== 'hr_ot_monitoring' && (
            <HumanResource
              activeSubModule={activeModule}
              unitAddress={FACTORY_DIRECTORY[factory]?.address || ''}
              epyllionLogoUrl="/epyllion-logo.png"
              userName={user.full_name}
              userEmail={user.email}
              subModuleAccess={Object.fromEntries(['hr_summary', 'hr_total_manpower', 'hr_gate_pass'].map(id => [id, canAccessModule(id)]))}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              pageEditing={effectivePageEditing}
              canEditModule={canEdit && !yearLocked}
              isDark={currentTheme === 'midnight'}
              restGet={restGet}
              restGetFresh={restGetFresh}
              restSet={restSet}
            />
          )}

          {activeModule === 'admin_general_store' && (
            <GeneralStoreMonitoring
              key={factory}
              unitId={factory}
              unitName={UNIT_FULL_NAMES[factory] || factory}
              unitAddress={FACTORY_DIRECTORY[factory]?.address || ''}
              epyllionLogoUrl="/epyllion-logo.png"
              currentUser={user}
              isDark={currentTheme === 'midnight'}
              canEdit={canEdit && hasUnitAccess && !yearLocked}
            />
          )}

          {activeModule.startsWith('wc_') && (
            <WelfareCounselling
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              isDark={currentTheme === 'midnight'}
              onSelectSubModule={setActiveModule}
              subModuleAccess={Object.fromEntries(['wc_counselling', 'wc_maternity', 'wc_grievance', 'wc_injury_register', 'wc_benefit', 'wc_others'].map(id => [id, canAccessModule(id)]))}
            />
          )}

          {activeModule === 'doc_calendar' && (
            <CorporateCalendar
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              pageEditing={effectivePageEditing}
              restList={restList}
              restSet={restSet}
            />
          )}

          {activeModule === 'doc_audit_file' && (
            <AuditFileManager
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
            />
          )}

          {activeModule.startsWith('doc_') && activeModule !== 'doc_calendar' && activeModule !== 'doc_audit_file' && (
            <DocumentsModule
                activeSubModule={activeModule}
                selectedUnit={factory}
                unitFullName={UNIT_FULL_NAMES[factory] || factory}
                selectedYear={year.toString()}
                userRole={effectiveModuleRole}
                restGet={restGet}
                restSet={restSet}
              />
          )}

          {activeModule === 'excel_export' && (
            <CustomExcelExport
              selectedUnit={factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              allowedUnits={userAllowedFactories}
              restGet={restGet}
            />
          )}

                  {activeModule.startsWith('fp_') && (
            <FactoryProfile
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
              
            />
          )}


          {activeModule.startsWith('inv_') && activeModule !== 'inv_process_electricity' && (
            <InventoryManagement
              activeSubModule={activeModule}
              selectedUnit={factory}
              unitFullName={UNIT_FULL_NAMES[factory] || factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              restGet={restGet}
              restSet={restSet}
            />
          )}

          {activeModule === 'inv_process_electricity' && (
            <ProcessWiseElectricityBreakdown
              selectedUnit={factory}
              selectedYear={year.toString()}
              userRole={effectiveModuleRole}
              pageEditing={effectivePageEditing}
              restGet={restGet}
              restSet={restSet}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsPanel
              currentThemeId={currentTheme}
              onThemeChange={(newTheme: any) => handleThemeChange(typeof newTheme === 'string' ? newTheme : newTheme.id)}
              userRole={user.role}
              restGet={restGet}
              restSet={restSet}
              restList={restList}
              allowedUnits={userAllowedFactories}
              allowedModules={userAllowedModules}
              settingsAccess={user.settingsAccess}
              isDataLocked={(unit: string, selectedYear: number | string, monthIndex?: number) => isDataLocked(unit, selectedYear, monthIndex)}
              getKpiSnapshot={getKpiSnapshot}
              generateAiReport={generateAiReport}
              savePortalSetting={async (key: string, value: unknown) => {
                const existing = await restGet('settings/portal_preferences');
                if (existing) return restPatch('settings', 'portal_preferences', { [key]: value });
                return restSet('settings', 'portal_preferences', { [key]: value });
              }}
              initialTab={settingsStartTab}
            />
          )}
          </div>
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
                  <option value="admin">Admin</option>
                  <option value="editor">editor</option>
                  <option value="viewer">viewer</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Modules</label>
                <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
                  {MODULE_PERMISSION_OPTIONS.map(option => (
                    <div key={option.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <label className="flex min-w-0 items-center gap-2">
                        <input type="checkbox" checked={editingUser.allowedModules.includes(option.id)}
                          onChange={e => {
                            const modulePermissions = { ...(editingUser.modulePermissions || {}) };
                            if (e.target.checked) {
                              modulePermissions[option.id] = modulePermissions[option.id] || (editingUser.role === 'editor' ? 'editor' : 'viewer');
                            } else {
                              delete modulePermissions[option.id];
                            }
                            setEditingUser({
                              ...editingUser,
                              allowedModules: e.target.checked
                                ? [...editingUser.allowedModules, option.id]
                                : editingUser.allowedModules.filter(x => x !== option.id),
                              modulePermissions,
                            });
                          }} />
                        <span className="truncate">{option.label}</span>
                      </label>
                      {editingUser.allowedModules.includes(option.id) && (
                        <select aria-label={`${option.label} permission`} value={editingUser.modulePermissions?.[option.id] || (editingUser.role === 'editor' ? 'editor' : 'viewer')}
                          onChange={e => setEditingUser({
                            ...editingUser,
                            modulePermissions: { ...(editingUser.modulePermissions || {}), [option.id]: e.target.value as ModulePermission },
                          })}
                          className="rounded border border-gray-200 bg-white px-1 py-0.5 text-[10px]">
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor</option>
                        </select>
                      )}
                    </div>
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

      {activeModule === '__legacy_user_management__' && isSuper && adminTab === 'audit' && (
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
                  <option value="admin">Admin</option>
                  <option value="editor">editor</option>
                  <option value="viewer">viewer</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Modules</label>
                <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
                  {MODULE_PERMISSION_OPTIONS.map(option => (
                    <div key={option.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <label className="flex min-w-0 items-center gap-2">
                        <input type="checkbox" checked={newUser.allowedModules.includes(option.id)}
                          onChange={e => {
                            const modulePermissions = { ...(newUser.modulePermissions || {}) };
                            if (e.target.checked) {
                              modulePermissions[option.id] = modulePermissions[option.id] || (newUser.role === 'editor' ? 'editor' : 'viewer');
                            } else {
                              delete modulePermissions[option.id];
                            }
                            setNewUser({
                              ...newUser,
                              allowedModules: e.target.checked
                                ? [...newUser.allowedModules, option.id]
                                : newUser.allowedModules.filter(x => x !== option.id),
                              modulePermissions,
                            });
                          }} />
                        <span className="truncate">{option.label}</span>
                      </label>
                      {newUser.allowedModules.includes(option.id) && (
                        <select aria-label={`${option.label} permission`} value={newUser.modulePermissions?.[option.id] || (newUser.role === 'editor' ? 'editor' : 'viewer')}
                          onChange={e => setNewUser({
                            ...newUser,
                            modulePermissions: { ...(newUser.modulePermissions || {}), [option.id]: e.target.value as ModulePermission },
                          })}
                          className="rounded border border-gray-200 bg-white px-1 py-0.5 text-[10px]">
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor</option>
                        </select>
                      )}
                    </div>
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

      {canUseVoiceAssistant && (voiceAnswer || voiceError || voiceListening) && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 p-3 sm:items-center sm:p-6">
        <section role="dialog" aria-modal="true" aria-labelledby="voice-assistant-title" aria-live="polite"
          className="w-full max-w-[480px] rounded-2xl border border-emerald-400/25 bg-slate-950/95 p-5 text-slate-100 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 id="voice-assistant-title" className="text-sm font-extrabold tracking-wide text-emerald-200">Live AI Voice Conversation</h2>
            <button type="button" onClick={() => stopVoiceAssistant(true)}
              aria-label="Close voice answer" className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"><X size={15} /></button>
          </div>
          <label className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-slate-300">
            <input type="checkbox" checked={liveConversationMode} onChange={event => {
              const enabled = event.target.checked;
              liveConversationRef.current = enabled;
              setLiveConversationMode(enabled);
              if (!enabled) {
                if (restartTimerRef.current) window.clearTimeout(restartTimerRef.current);
                speechRecognition.current?.stop();
                window.speechSynthesis?.cancel();
                setVoiceListening(false);
              } else if (!voiceListening) beginRecognition();
            }} className="accent-emerald-500" />
            Live Conversation Mode
            <span className="font-normal text-slate-500">• keeps up to 6 turns in context</span>
          </label>
          {voiceListening && <p className="mb-2 text-[11px] text-emerald-300">Listening…</p>}
          {liveConversationMode && <p className="mb-2 text-[10px] text-slate-400">Say “Stop”, “বন্ধ করো” or “থামো” to end the conversation.</p>}
          {voiceAnswer && <p className="text-sm leading-relaxed text-slate-100">{voiceLanguage === 'bn-BD' ? answerInBangla(voiceAnswer.answer) : voiceAnswer.answer}</p>}
          {voiceError && <p role="alert" className="mt-2 text-[11px] text-rose-300">{voiceError}</p>}
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <label className="mr-auto text-[10px] font-semibold text-slate-400">Voice
              <select value={voiceLanguage} onChange={event => {
                if (voiceListening) speechRecognition.current?.stop();
                setVoiceLanguage(event.target.value as 'bn-BD' | 'en-US');
              }} className="ml-1 rounded-lg border border-white/10 bg-slate-900 px-2 py-1 text-[10px] text-slate-100">
                <option value="bn-BD">বাংলা</option>
                <option value="en-US">English</option>
              </select>
            </label>
            <button type="button" onClick={() => {
              const nextMuted = !voiceMuted;
              setVoiceMuted(nextMuted);
              if (nextMuted) window.speechSynthesis?.cancel();
            }} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] font-semibold text-slate-300 hover:bg-white/10">
              {voiceMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}{voiceMuted ? 'Unmute' : 'Mute'}
            </button>
            {liveConversationMode && <button type="button" onClick={() => stopVoiceAssistant(true)}
              className="rounded-lg border border-rose-400/30 px-2.5 py-1.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/10">End Conversation</button>}
            {voiceAnswer && <button type="button" disabled={voiceMuted} onClick={() => speakAnswer(voiceAnswer.answer)}
              className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-40">Replay</button>}
            {voiceAnswer?.record && <button type="button" onClick={() => {
              const record = voiceAnswer.record;
              if (record) navigateToRecord(record, voiceAnswer.terms, true);
            }} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-500">Go to Module</button>}
          </div>
        </section>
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
          ? 'Your account is pending review. You will be able to access the portal after an administrator approves your account.'
          : 'Your account was rejected. Please contact an administrator for assistance.'}
      </p>
      <button onClick={onLogout} className="mt-6 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
        Return to Sign In
      </button>
    </div>
  </div>
);

const LoginScreen: React.FC<{
  onLogin: (u: UserRecord) => void;
  initialError?: string;
  securityVerificationUser?: UserRecord | null;
  onSecurityVerificationRequired: (u: UserRecord) => void;
  onAuthAttemptStart: () => void;
  onAuthAttemptEnd: () => void;
}> = ({ onLogin, initialError, securityVerificationUser, onSecurityVerificationRequired, onAuthAttemptStart, onAuthAttemptEnd }) => {
  const [mode, setMode] = useState<'signin'|'signup'|'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+880 ');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError || '');
  const [notice, setNotice] = useState('');
  const [securityCode, setSecurityCode] = useState('');
  const [securityChallenge, setSecurityChallenge] = useState('');
  const [securityOtpSent, setSecurityOtpSent] = useState(false);
  const securityRequestUserId = useRef<string | null>(null);
  const [resetCode, setResetCode] = useState('');
  const [resetChallenge, setResetChallenge] = useState('');
  const [resetOtpSent, setResetOtpSent] = useState(false);

  useEffect(() => { setError(initialError || ''); }, [initialError]);
  useEffect(() => {
    if (!securityVerificationUser) {
      securityRequestUserId.current = null;
      setSecurityChallenge('');
      setSecurityOtpSent(false);
      setSecurityCode('');
      return;
    }
    if (securityRequestUserId.current === securityVerificationUser.id) return;
    securityRequestUserId.current = securityVerificationUser.id || null;
    setEmail(securityVerificationUser.email);
    setSecurityCode('');
    void sendSecurityCode();
  // The challenge should be sent once when a new signed-in profile requires it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [securityVerificationUser?.id]);

  const sendOtp = async (purpose: 'password_reset' | 'inactivity', targetEmail: string): Promise<string> => {
    const token = purpose === 'inactivity' ? await auth.currentUser?.getIdToken() : undefined;
    if (purpose === 'inactivity' && !token) throw new Error('Your sign-in expired. Please sign in again.');
    const response = await fetch('/api/send-ot-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ kind: 'auth_otp_send', purpose, email: targetEmail }),
    });
    const result = await response.json().catch(() => ({})) as { sent?: boolean; challenge?: string; error?: string };
    if (!response.ok || !result.sent || !result.challenge) {
      throw new Error(result.error || 'Could not send the verification code. Try again later.');
    }
    return result.challenge;
  };

  const verifyOtp = async (
    purpose: 'password_reset' | 'inactivity',
    targetEmail: string,
    challenge: string,
    code: string,
  ): Promise<void> => {
    const token = purpose === 'inactivity' ? await auth.currentUser?.getIdToken() : undefined;
    if (purpose === 'inactivity' && !token) throw new Error('Your sign-in expired. Please sign in again.');
    const response = await fetch('/api/send-ot-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ kind: 'auth_otp_verify', purpose, email: targetEmail, challenge, code }),
    });
    const result = await response.json().catch(() => ({})) as { verified?: boolean; error?: string };
    if (!response.ok || !result.verified) throw new Error(result.error || 'The verification code could not be verified.');
  };

  const sendSecurityCode = async () => {
    if (!securityVerificationUser) return;
    setLoading(true);
    setError('');
    try {
      const challenge = await sendOtp('inactivity', securityVerificationUser.email);
      setSecurityChallenge(challenge);
      setSecurityOtpSent(true);
      setNotice(`A six-digit security code was sent to ${securityVerificationUser.email}.`);
    } catch (otpError) {
      setError(otpError instanceof Error ? otpError.message : 'Could not send the security code.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignin = async () => {
    setError('');
    setNotice('');
    if (!email.trim() || !password) { setError('Email and password are required.'); return; }
    setLoading(true);
    onAuthAttemptStart();
    try {
      await setPersistence(auth, browserSessionPersistence);
      const normalizedEmail = email.trim().toLowerCase();
      const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      let profile = await restGetFresh(`users/${credential.user.uid}`);
      if (!profile) {
        const matches = await restQuery('users', [{ field: 'email', value: normalizedEmail }]);
        profile = matches.find((match: any) => match.id === credential.user.uid) || null;
      }
      if (!profile) {
        await signOut(auth);
        onAuthAttemptEnd();
        setError('Your account profile could not be found. Please contact an administrator.');
        return;
      }
      const u = normalizeUser(profile);
      u.id = profile.id || credential.user.uid;
      if (u.status === 'rejected') {
        await signOut(auth);
        onAuthAttemptEnd();
        setError('Your account has been rejected. Please contact an administrator.');
        return;
      }
      if (requiresInactivityVerification(u)) {
        setSecurityCode('');
        setSecurityChallenge('');
        setSecurityOtpSent(false);
        onSecurityVerificationRequired(u);
        return;
      }
      onLogin(await updateLastLogin(u, credential.user.uid));
    } catch (e: any) {
      onAuthAttemptEnd();
      if (auth.currentUser) await signOut(auth).catch(signOutError => console.error('Could not clear the failed sign-in.', signOutError));
      const message = e?.code === 'auth/invalid-credential' || e?.code === 'auth/user-not-found' || e?.code === 'auth/wrong-password'
        ? 'Invalid email or password.'
        : e?.code === 'auth/network-request-failed'
          ? 'Network offline. Check your connection and try again.'
          : e?.message || 'Sign in failed.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleSecurityVerify = async () => {
    if (!securityVerificationUser || !securityChallenge || !/^\d{6}$/.test(securityCode.trim())) {
      setError('Enter the six-digit verification code sent to your email.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await verifyOtp('inactivity', securityVerificationUser.email, securityChallenge, securityCode.trim());
      const uid = securityVerificationUser.id;
      if (!uid) throw new Error('The account profile could not be identified. Please sign in again.');
      onLogin(await updateLastLogin(securityVerificationUser, uid));
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : 'Security verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    setError('');
    setNotice('');
    const normalizedPhone = phone.replace(/[\s()-]/g, '');
    if (!email.trim() || !password || !fullName.trim() || !normalizedPhone) { setError('All fields are required.'); return; }
    if (!/^\+8801[3-9]\d{8}$/.test(normalizedPhone)) {
      setError('Enter a valid Bangladesh mobile number, for example +880 1712345678.');
      return;
    }
    setLoading(true);
    onAuthAttemptStart();
    try {
      await setPersistence(auth, browserSessionPersistence);
      const normalizedEmail = email.trim().toLowerCase();
      const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      const newUser: Omit<UserRecord,'id'> = {
        email: normalizedEmail,
        phone: normalizedPhone,
        lastLoginAt: new Date().toISOString(),
        full_name: fullName.trim(),
        role: 'viewer',
        status: 'pending',
        allowedModules: [],
        allowedUnits: [],
        modulePermissions: {},
        moduleAccess: {},
        settingsAccess: {},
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
      onLogin({ id: credential.user.uid, ...newUser });
    } catch (e: any) {
      onAuthAttemptEnd();
      if (auth.currentUser) await signOut(auth).catch(signOutError => console.error('Could not clear the failed signup session.', signOutError));
      setError(e.message || 'Sign up failed.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setError('');
    setNotice('');
    setResetChallenge('');
    setResetOtpSent(false);
    setResetCode('');
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) { setError('Enter your account email first.'); return; }
    setLoading(true);
    try {
      const matches = await restQuery('users', [{ field: 'email', value: normalizedEmail }]);
      if (!matches.length) {
        try { await sendPasswordResetEmail(auth, normalizedEmail); } catch (resetError: any) {
          if (resetError?.code !== 'auth/user-not-found') throw resetError;
        }
        setNotice('If an account exists for this email, a password reset link has been sent.');
        return;
      }
      try {
        const challenge = await sendOtp('password_reset', normalizedEmail);
        setResetChallenge(challenge);
        setResetOtpSent(true);
        setNotice(`A six-digit verification code was sent to ${normalizedEmail}.`);
      } catch (otpError) {
        await sendPasswordResetEmail(auth, normalizedEmail);
        setNotice('Email verification is temporarily unavailable. A secure Firebase password reset link has been sent instead.');
        console.error('Email OTP delivery failed; Firebase reset email fallback was used.', otpError);
      }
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

  const handleResetVerify = async () => {
    setError('');
    const normalizedEmail = email.trim().toLowerCase();
    if (!resetChallenge || !/^\d{6}$/.test(resetCode.trim())) {
      setError('Enter the six-digit verification code sent to your email.');
      return;
    }
    setLoading(true);
    try {
      await verifyOtp('password_reset', normalizedEmail, resetChallenge, resetCode.trim());
      await sendPasswordResetEmail(auth, normalizedEmail);
      setNotice('Email verified. A secure password reset link has been sent to your inbox.');
      setResetChallenge('');
      setResetOtpSent(false);
      setResetCode('');
    } catch (e: any) {
      if (e?.code === 'auth/user-not-found') {
        setNotice('If an account exists for this email, a password reset link has been sent.');
      } else {
        setError(e.message || 'Could not complete password recovery.');
      }
    } finally {
      setLoading(false);
    }
  };

  const lockedForSecurity = Boolean(securityVerificationUser);
  const formMode = lockedForSecurity ? 'security' : mode;
  const action = formMode === 'security' ? handleSecurityVerify
    : formMode === 'signin' ? handleSignin
      : formMode === 'signup' ? handleSignup
        : resetOtpSent ? handleResetVerify : handlePasswordReset;

  return (
    <div className="min-h-screen bg-white flex flex-col relative">
      <img src="https://i.ibb.co/8nj060LX/epyllion.png" alt="Epyllion Group" className="fixed top-5 left-6" style={{ height: '72px', width: 'auto', objectFit: 'contain' }} />
      <div className="flex-1 flex items-center justify-center px-4 py-10 mt-10">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-2xl shadow-xl shadow-emerald-100/60 border border-emerald-100 p-8">
            <div className="flex flex-col items-center mb-6">
              <h1 className="text-2xl font-bold text-gray-800">Sustainability Portal</h1>
              <p className="text-sm text-emerald-600 mt-1">
                {formMode === 'signin' ? 'Sign in to your account'
                  : formMode === 'signup' ? 'Create a new account'
                    : formMode === 'security' ? '15-Day Security Verification' : 'Reset your password'}
              </p>
            </div>
            {error && <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"><AlertCircle size={16} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
            {notice && <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{notice}</div>}
            <div className="space-y-4">
              {formMode === 'signup' && <>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Full Name</label>
                  <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="John Doe" autoComplete="name" className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Mobile Number</label>
                  <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+880 1712345678" autoComplete="tel" required className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400" />
                  <p className="mt-1 text-[11px] text-gray-500">Bangladesh format: +880 1XXXXXXXXX</p>
                </div>
              </>}
              {formMode !== 'security' && <>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Email</label>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" disabled={formMode === 'reset' && resetOtpSent} className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:bg-gray-50" />
                </div>
                {(formMode === 'signin' || formMode === 'signup') && <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Password</label>
                  <div className="relative">
                    <input type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" autoComplete={formMode === 'signin' ? 'current-password' : 'new-password'} className="w-full px-3 py-2.5 pr-10 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400" />
                    <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-emerald-600">{showPw ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </div>
                </div>}
              </>}
              {formMode === 'security' && <p className="text-sm text-gray-600">Confirm your identity with the six-digit code sent to <strong>{securityVerificationUser?.email}</strong>.</p>}
              {formMode === 'security' && securityOtpSent && (
                <button type="button" onClick={sendSecurityCode} disabled={loading} className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50">Resend security code</button>
              )}
              {formMode === 'security' && <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={securityCode} onChange={e => setSecurityCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit email code" className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-emerald-400" />}
              {formMode === 'reset' && resetOtpSent && <>
                <p className="text-sm text-gray-600">Enter the six-digit code sent to your registered email. After verification, Firebase will email a secure password-reset link.</p>
                <button type="button" onClick={handlePasswordReset} disabled={loading} className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50">Resend verification code</button>
                <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={resetCode} onChange={e => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit email code" className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-emerald-400" />
              </>}
              <button onClick={action} disabled={loading || formMode === 'security' && !securityOtpSent} className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm shadow-md shadow-emerald-200">
                {loading ? 'Please wait...' : formMode === 'signin' ? 'Sign In'
                  : formMode === 'signup' ? 'Create Account'
                    : formMode === 'security' ? 'Verify & Continue'
                      : resetOtpSent ? 'Verify Code & Send Reset Link' : 'Send Email Verification Code'}
              </button>
              {formMode === 'security' && !securityOtpSent && <button type="button" onClick={sendSecurityCode} disabled={loading} className="w-full rounded-lg border border-emerald-200 py-2 text-sm font-semibold text-emerald-700 disabled:opacity-50">Send Security Code</button>}
            </div>
            {!lockedForSecurity && <div className="mt-5 text-center text-sm text-gray-500">
              {mode === 'signin' && <div className="space-y-2">
                <div>Don't have an account? <button onClick={() => { setMode('signup'); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Sign Up</button></div>
                <button onClick={() => { setMode('reset'); setResetOtpSent(false); setResetChallenge(''); setResetCode(''); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Forgot Password?</button>
              </div>}
              {mode === 'signup' && <>Already have an account? <button onClick={() => { setMode('signin'); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Sign In</button></>}
              {mode === 'reset' && <button onClick={() => { setMode('signin'); setResetOtpSent(false); setResetChallenge(''); setResetCode(''); setError(''); setNotice(''); }} className="text-emerald-600 font-semibold hover:underline">Back to Sign In</button>}
            </div>}
            {formMode === 'signup' && <div className="mt-4 p-3 rounded-lg bg-emerald-50/60 border border-emerald-100 text-[11px] text-emerald-700"><Shield size={12} className="inline mr-1" />New accounts require administrator approval before access.</div>}
          </div>
        </div>
      </div>
      <footer className="text-center text-[11px] text-gray-400 py-5 border-t border-gray-100">© 2026 Sustainability Portal • Designed &amp; Developed by Md. Mahfuj Rahman Rasel | Support: +880 1705-472581</footer>
    </div>
  );
};

export default App;








