import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Users, UserPlus, ShieldCheck, Shield, Crown, Building2, Pencil, X, Save, Search,
  Activity, Download, Lock, RefreshCw, AlertCircle, CheckCircle2, Eye, Edit3, Ban,
  Clock, LayoutGrid, List, Settings, UserCheck, UserX, Trash2, Filter, ShieldAlert,
  Home, TrendingUp, Target, FileCheck, Globe, FolderOpen, FileSpreadsheet, Factory, Box, HeartHandshake,
} from 'lucide-react';
import { UNIT_DIRECTORY } from '../utils/unitDirectory';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
export interface UserManagementProps {
  currentUser?: any;
  userRole?: string;
  restGet?: (path: string) => Promise<any>;
  restSet?: (collectionId: string, docId: string, data: any) => Promise<any>;
  /** Optional: lists a whole Firestore collection (App.tsx `restList`). Enables the live `users` collection mode. */
  restList?: (collectionId: string) => Promise<any[]>;
  /** Optional: permanently removes a Firestore profile document. */
  restDelete?: (collectionId: string, docId: string) => Promise<any>;
  /** Optional: provisions a Firebase Auth account + profile (App.tsx `addNewUser` logic). */
  onCreateUser?: (input: { email: string; password: string; fullName: string; role: RoleKey }) => Promise<{ id: string }>;
  [key: string]: any;
}

type RoleKey = 'super_admin' | 'admin' | 'editor' | 'viewer';
type UserState = 'active' | 'pending' | 'suspended';
type Access = 'edit_export' | 'view_export' | 'none';
type SettingsLevel = 'none' | 'view' | 'edit';

interface PortalUser {
  id: string;
  fullName: string;
  email: string;
  designation: string;
  role: RoleKey;
  state: UserState;
  searchAccess: boolean;
  voiceAiAccess: boolean;
  units: string[];
  moduleAccess: Record<string, Access>;
  settingsAccess: Record<string, SettingsLevel>;
  createdAt?: string;
  raw: Record<string, any>;
}

interface ActivityEvent {
  id: string;
  timestamp: string;
  lastSeenAt?: string;
  userName: string;
  userEmail: string;
  role: string;
  unit: string;
  module: string;
  action: string;
  summary: string;
  status: string;
}

const UNIT_CODES = ['EKWL', 'DKL', 'DDL', 'EKWL-HW', 'ESL', 'ESL-Extention', 'EFL', 'EKL', 'EPL', 'EWL'];
const unitLabel = (code: string) => (code === 'ESL-Extention' ? 'ESL-Extension' : code);

const ROLE_META: Record<RoleKey, { label: string; short: string; desc: string; chip: string; glow: string; icon: any }> = {
  super_admin: {
    label: 'Super Admin', short: 'Super Admin', icon: Crown,
    desc: 'Unrestricted control: all 10 units, User Management, System Settings and Activity Logs.',
    chip: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/30', glow: 'from-fuchsia-500 to-purple-600',
  },
  admin: {
    label: 'Admin (Corporate Head Office)', short: 'Admin', icon: ShieldCheck,
    desc: 'Operates all 10 units at once (view, edit, bulk copy-paste, export). Blocked from User Management, Super Admin profiles/logs and critical settings.',
    chip: 'bg-sky-500/15 text-sky-300 border-sky-400/30', glow: 'from-sky-500 to-blue-600',
  },
  editor: {
    label: 'Editor (Module-Level Control)', short: 'Editor', icon: Edit3,
    desc: 'Assigned units plus a per-module matrix: Edit & Export, View & Export Only, or No Access.',
    chip: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30', glow: 'from-emerald-500 to-teal-600',
  },
  viewer: {
    label: 'Viewer', short: 'Viewer', icon: Eye,
    desc: 'Read-only plus print/download on approved modules. No write capability anywhere.',
    chip: 'bg-slate-500/15 text-slate-300 border-slate-400/30', glow: 'from-slate-500 to-slate-700',
  },
};
const ROLE_ORDER: RoleKey[] = ['super_admin', 'admin', 'editor', 'viewer'];

const MODULE_DEFS: { id: string; label: string; icon: any; parentId?: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'factory_profile', label: 'Factory Profile', icon: Factory },
  { id: 'inventory_mgmt', label: 'Inventory Management', icon: Box },
  { id: 'inv_production_operations', label: 'Inventory / Production & Operations', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_electricity_solar', label: 'Inventory / Purchase Electricity & Solar', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_fuel_vehicles', label: 'Inventory / Natural Gas, Diesel, Vehicles', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_steam_boiler', label: 'Inventory / Boiler & Generator', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_water_withdrawal', label: 'Inventory / Water Withdrawal', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_wastewater_etp', label: 'Inventory / Wastewater & ETP', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_solid_waste', label: 'Inventory / Waste Management', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_air_emission', label: 'Inventory / Air Emission', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_refrigerant', label: 'Inventory / Refrigerant & ODS', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_chemical', label: 'Inventory / Chemical Inventory', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_process_electricity', label: 'Inventory / Process Wise Electricity Breakdown', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'inv_ghg_summary', label: 'Inventory / GHG Emission Summary', icon: Box, parentId: 'inventory_mgmt' },
  { id: 'kpi_mgmt', label: 'KPI Management', icon: TrendingUp },
  { id: 'baseline_target', label: 'Baseline & Target', icon: Target },
  { id: 'long_term_strategy', label: 'Long Term Strategy', icon: Target },
  { id: 'license_permit', label: 'License & Permit', icon: FileCheck },
  { id: 'sustainability_summary', label: 'Sustainability Summary', icon: TrendingUp },
  { id: 'esg_data_management', label: 'ESG Data Management', icon: Globe },
  { id: 'esg_social_compliance', label: 'ESG / Social Compliance', icon: Globe, parentId: 'esg_data_management' },
  { id: 'esg_fire_safety', label: 'ESG / Fire, Health & Safety', icon: Globe, parentId: 'esg_data_management' },
  { id: 'esg_human_resource', label: 'ESG / Human Resource', icon: Globe, parentId: 'esg_data_management' },
  { id: 'esg_administrative', label: 'ESG / Administrative', icon: Globe, parentId: 'esg_data_management' },
  { id: 'esg_mcd_data', label: 'ESG / MCD Data', icon: Globe, parentId: 'esg_data_management' },
  { id: 'esg_mcd_accessories', label: 'ESG / MCD Data — Accessories & Trims', icon: Globe, parentId: 'esg_mcd_data' },
  { id: 'esg_mcd_fabrics', label: 'ESG / MCD Data — Fabrics Input', icon: Globe, parentId: 'esg_mcd_data' },
  { id: 'human_resource', label: 'Human Resource', icon: Users },
  { id: 'hr_summary', label: '↳ HR — Summary', icon: Users, parentId: 'human_resource' },
  { id: 'hr_total_manpower', label: '↳ HR — Total Manpower', icon: Users, parentId: 'human_resource' },
  { id: 'hr_ot_monitoring', label: '↳ HR — Over Time (OT) Monitoring', icon: Clock, parentId: 'human_resource' },
  { id: 'hr_gate_pass', label: '↳ HR — Gate pass Report', icon: Users, parentId: 'human_resource' },
  { id: 'administration', label: 'Administration', icon: Building2 },
  { id: 'admin_general_store', label: '↳ Admin — General Store Monitoring', icon: Building2, parentId: 'administration' },
  { id: 'welfare_counselling', label: 'Welfare & Counselling', icon: HeartHandshake },
  { id: 'wc_counselling', label: '↳ Welfare — Counselling', icon: HeartHandshake, parentId: 'welfare_counselling' },
  { id: 'wc_maternity', label: '↳ Welfare — Maternity', icon: HeartHandshake, parentId: 'welfare_counselling' },
  { id: 'wc_grievance', label: '↳ Welfare — Grievance', icon: HeartHandshake, parentId: 'welfare_counselling' },
  { id: 'wc_injury_register', label: '↳ Welfare — Injury Register', icon: HeartHandshake, parentId: 'welfare_counselling' },
  { id: 'wc_benefit', label: '↳ Welfare — Benefit', icon: HeartHandshake, parentId: 'welfare_counselling' },
  { id: 'wc_others', label: '↳ Welfare — Others', icon: HeartHandshake, parentId: 'welfare_counselling' },
  { id: 'documents', label: 'Documents', icon: FolderOpen },
  { id: 'excel_export', label: 'Custom Excel Export', icon: FileSpreadsheet },
];

const SETTINGS_TABS: { id: string; label: string; hint: string }[] = [
  { id: 'theme', label: 'Theme & Appearance', hint: 'Portal themes and branding' },
  { id: 'emission_factors', label: 'Emission Factors', hint: 'GHG & NCV factors' },
  { id: 'unit_lock', label: 'Monthly / Yearly Unit Lock', hint: 'Lock periods per unit' },
  { id: 'alert_rules', label: 'Alert & Notification Rules', hint: 'Thresholds and recipients' },
  { id: 'bulk_operations', label: 'Bulk Operations Toggle', hint: 'Copy / clear / delete selection tools' },
  { id: 'ai_scheduler', label: 'AI Auto-Report Scheduler', hint: 'Scheduled automated reports' },
  { id: 'calendar_reminders', label: 'Calendar & Audit Reminders', hint: 'Compliance calendar' },
  { id: 'hero_ticker', label: 'Dashboard Insight Ticker', hint: 'Live dashboard sustainability and compliance ticker' },
];

const ACTION_FILTERS = ['All', 'Login', 'Data Update', 'Permission Change', 'User Created', 'Status Change', 'User Removed'];
const ONLINE_WINDOW_MS = 90_000;

/* ============================================================
   HELPERS
   ============================================================ */
const safeParse = (s: string | null): any => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
const genId = (p: string) => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const resolveUnitName = (code: string): string => {
  const directory = UNIT_DIRECTORY as unknown;
  if (Array.isArray(directory)) {
    const f = (directory as any[]).find(u => u && (u.code === code || u.id === code));
    if (f) return f.fullName || f.name || code;
  } else if (directory && typeof directory === 'object') {
    const obj = directory as Record<string, any>;
    const v = obj[code];
    if (typeof v === 'string') return v;
    if (v) return v.fullName || v.name || code;
    const f = Object.values(obj).find((u: any) => u && typeof u === 'object' && (u.code === code || u.id === code)) as any;
    if (f) return f.fullName || f.name || code;
  }
  return unitLabel(code);
};

const initials = (name: string, email: string) => {
  const src = (name || email || '?').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};
const AVATAR_GRADS = ['from-emerald-400 to-teal-600', 'from-sky-400 to-blue-600', 'from-violet-400 to-purple-600', 'from-amber-400 to-orange-600', 'from-rose-400 to-pink-600', 'from-cyan-400 to-indigo-600'];
const avatarGrad = (key: string) => AVATAR_GRADS[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_GRADS.length];

const timeAgo = (iso?: string): string => {
  if (!iso) return 'Never';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'Never';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString();
};

const allModulesAccess = (level: Access): Record<string, Access> =>
  Object.fromEntries(MODULE_DEFS.map(m => [m.id, level]));
const allSettings = (level: SettingsLevel): Record<string, SettingsLevel> =>
  Object.fromEntries(SETTINGS_TABS.map(t => [t.id, level]));

const normalizeRole = (r: any): RoleKey =>
  r === 'super_admin' ? 'super_admin'
    : r === 'admin' || r === 'unit_admin' ? 'admin'
      : r === 'editor' || r === 'entry_user' || r === 'data_entry' ? 'editor' : 'viewer';

const normalizeUser = (raw: any): PortalUser => {
  const role = normalizeRole(raw?.role);
  const rawStatus = String(raw?.status || '');
  const state: UserState = role === 'super_admin' ? 'active'
    : rawStatus === 'pending' ? 'pending'
      : rawStatus === 'rejected' || rawStatus === 'suspended' ? 'suspended' : 'active';

  const storedModules: string[] = Array.isArray(raw?.allowedModules) ? raw.allowedModules
    : Array.isArray(raw?.allowed_modules) ? raw.allowed_modules : Array.isArray(raw?.modules) ? raw.modules : [];
  const perms = raw?.modulePermissions && typeof raw.modulePermissions === 'object' ? raw.modulePermissions
    : raw?.module_permissions && typeof raw.module_permissions === 'object' ? raw.module_permissions : {};

  let moduleAccess: Record<string, Access>;
  if (role === 'admin' || role === 'super_admin') {
    moduleAccess = allModulesAccess('edit_export');
  } else if (raw?.moduleAccess && typeof raw.moduleAccess === 'object') {
    moduleAccess = Object.fromEntries(MODULE_DEFS.map(m => {
      const v = raw.moduleAccess[m.id] ?? (m.id === 'hr_ot_monitoring' ? raw.moduleAccess.hr_work_station : undefined)
        ?? (m.parentId ? raw.moduleAccess[m.parentId] : undefined);
      return [m.id, v === 'edit_export' || v === 'view_export' ? v : 'none'];
    })) as Record<string, Access>;
  } else {
    moduleAccess = Object.fromEntries(MODULE_DEFS.map(m => {
      const inherited = m.parentId && (storedModules.includes(m.parentId) || raw?.moduleAccess?.[m.parentId]);
      const legacyId = m.id === 'hr_ot_monitoring' ? 'hr_work_station' : m.id;
      if (!storedModules.includes(m.id) && !storedModules.includes(legacyId) && !inherited) return [m.id, 'none'];
      const p = perms[m.id] || perms[legacyId] || (m.parentId ? perms[m.parentId] : undefined);
      const level: Access = role === 'viewer' || p === 'viewer' ? 'view_export' : 'edit_export';
      return [m.id, level];
    })) as Record<string, Access>;
  }
  if (role === 'viewer') {
    Object.keys(moduleAccess).forEach(k => { if (moduleAccess[k] === 'edit_export') moduleAccess[k] = 'view_export'; });
  }

  let settingsAccess: Record<string, SettingsLevel> = allSettings('none');
  if (role === 'super_admin') settingsAccess = allSettings('edit');
  else if (raw?.settingsAccess && typeof raw.settingsAccess === 'object') {
    SETTINGS_TABS.forEach(t => {
      const v = raw.settingsAccess[t.id];
      settingsAccess[t.id] = v === 'view' || v === 'edit' ? v : 'none';
    });
  }

  const unitsRaw: string[] = Array.isArray(raw?.allowedUnits) ? raw.allowedUnits
    : Array.isArray(raw?.allowed_factories) ? raw.allowed_factories : Array.isArray(raw?.units) ? raw.units : [];
  const units = role === 'admin' || role === 'super_admin' || raw?.allUnits
    ? [...UNIT_CODES]
    : unitsRaw.filter((u: any) => typeof u === 'string' && UNIT_CODES.includes(u));

  const { password: _pw, ...rest } = raw || {};
  return {
    id: String(raw?.id || genId('user')),
    fullName: String(raw?.full_name || raw?.fullName || ''),
    email: String(raw?.email || '').toLowerCase(),
    designation: String(raw?.designation || ''),
    role, state, units, moduleAccess, settingsAccess,
    searchAccess: raw?.searchAccess === true,
    voiceAiAccess: raw?.voiceAiAccess === true,
    createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : undefined,
    raw: rest,
  };
};

/** Converts the console model back into the exact schema App.tsx's `normalizeUser` / permission logic reads. */
const buildRaw = (u: PortalUser): Record<string, any> => {
  const base: Record<string, any> = { ...(u.raw || {}) };
  delete base.password; delete base.id;
  const top = u.role === 'admin' || u.role === 'super_admin';
  const access: Record<string, Access> = top ? allModulesAccess('edit_export')
    : Object.fromEntries(MODULE_DEFS.map(m => {
      const v = u.moduleAccess[m.id] || 'none';
      return [m.id, u.role === 'viewer' && v === 'edit_export' ? 'view_export' : v];
    })) as Record<string, Access>;
  const settings: Record<string, SettingsLevel> = u.role === 'super_admin' ? allSettings('edit') : u.settingsAccess;

  const allowedModules: string[] = [];
  const modulePermissions: Record<string, 'editor' | 'viewer'> = {};
  MODULE_DEFS.forEach(m => {
    const a = access[m.id];
    if (a === 'none') return;
    allowedModules.push(m.id);
    if (m.id !== 'dashboard' && !top) modulePermissions[m.id] = a === 'edit_export' ? 'editor' : 'viewer';
  });
  const settingsValues = Object.values(settings);
  if (settingsValues.some(v => v !== 'none')) {
    allowedModules.push('settings');
    if (!top) modulePermissions.settings = settingsValues.includes('edit') && u.role !== 'viewer' ? 'editor' : 'viewer';
  }

  return {
    ...base,
    email: u.email.trim().toLowerCase(),
    full_name: u.fullName.trim(),
    designation: u.designation.trim(),
    role: u.role,
    status: u.role === 'super_admin' ? 'approved' : u.state === 'pending' ? 'pending' : u.state === 'suspended' ? 'rejected' : 'approved',
    allowedModules,
    allowedUnits: top ? [...UNIT_CODES] : u.units,
    modulePermissions,
    moduleAccess: access,
    settingsAccess: settings,
    searchAccess: u.searchAccess,
    voiceAiAccess: u.voiceAiAccess,
    createdAt: u.createdAt || base.createdAt || new Date().toISOString(),
  };
};

const describeChanges = (prev: PortalUser | undefined, next: PortalUser): string => {
  if (!prev) {
    return `Created ${next.email} as ${ROLE_META[next.role].short} (${next.state}).`;
  }
  const parts: string[] = [];
  if (prev.role !== next.role) parts.push(`role ${ROLE_META[prev.role].short} → ${ROLE_META[next.role].short}`);
  if (prev.state !== next.state) parts.push(`status ${prev.state} → ${next.state}`);
  if (prev.fullName !== next.fullName) parts.push('name updated');
  if (prev.designation !== next.designation) parts.push('designation updated');
  if (prev.searchAccess !== next.searchAccess) parts.push(`Global AI Search Bar access ${next.searchAccess ? 'granted' : 'revoked'}`);
  if (prev.voiceAiAccess !== next.voiceAiAccess) parts.push(`AI Voice Assistant access ${next.voiceAiAccess ? 'granted' : 'revoked'}`);
  const addedU = next.units.filter(x => !prev.units.includes(x));
  const removedU = prev.units.filter(x => !next.units.includes(x));
  if (next.role === 'editor' || next.role === 'viewer') {
    if (addedU.length) parts.push(`units +${addedU.map(unitLabel).join(', ')}`);
    if (removedU.length) parts.push(`units −${removedU.map(unitLabel).join(', ')}`);
  }
  const labels: Record<Access, string> = { edit_export: 'Edit & Export', view_export: 'View & Export', none: 'No Access' };
  MODULE_DEFS.forEach(m => {
    if (prev.moduleAccess[m.id] !== next.moduleAccess[m.id]) {
      parts.push(`${m.label}: ${labels[prev.moduleAccess[m.id]]} → ${labels[next.moduleAccess[m.id]]}`);
    }
  });
  SETTINGS_TABS.forEach(t => {
    if (prev.settingsAccess[t.id] !== next.settingsAccess[t.id]) {
      parts.push(`Settings/${t.label}: ${prev.settingsAccess[t.id]} → ${next.settingsAccess[t.id]}`);
    }
  });
  return parts.length ? `Updated ${next.email}: ${parts.join('; ')}.` : `Saved ${next.email} (no permission changes).`;
};

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/* ============================================================
   SMALL UI PIECES
   ============================================================ */
const Glass: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-xl shadow-black/30 ${className}`}>{children}</div>
);

const Avatar: React.FC<{ user: Pick<PortalUser, 'fullName' | 'email'>; size?: number }> = ({ user, size = 40 }) => (
  <div className={`shrink-0 rounded-xl bg-gradient-to-br ${avatarGrad(user.email || user.fullName)} flex items-center justify-center text-white font-extrabold shadow-lg`}
    style={{ width: size, height: size, fontSize: size * 0.36 }}>
    {initials(user.fullName, user.email)}
  </div>
);

const RoleBadge: React.FC<{ role: RoleKey }> = ({ role }) => {
  const m = ROLE_META[role]; const I = m.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${m.chip}`}>
      <I size={12} /> {m.short}
    </span>
  );
};

const StateBadge: React.FC<{ state: UserState }> = ({ state }) => {
  const cfg = state === 'active' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
    : state === 'pending' ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
      : 'bg-rose-500/15 text-rose-300 border-rose-400/30';
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold capitalize ${cfg}`}>{state}</span>;
};

/* ============================================================
   MAIN COMPONENT
   ============================================================ */
export default function UserManagement({
  currentUser, userRole, restGet, restSet, restList, restDelete, onCreateUser,
}: UserManagementProps) {
  const effectiveRole = normalizeRole(userRole || currentUser?.role);
  const isSuper = effectiveRole === 'super_admin';
  const currentEmail = String(currentUser?.email || '').toLowerCase();

  const [tab, setTab] = useState<'users' | 'logs'>('users');
  const [users, setUsers] = useState<PortalUser[]>([]);
  const [mode, setMode] = useState<'collection' | 'document'>(restList ? 'collection' : 'document');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<'table' | 'cards'>('table');

  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('All Units');
  const [roleFilter, setRoleFilter] = useState<'all' | RoleKey>('all');
  const [stateFilter, setStateFilter] = useState<'all' | 'active' | 'attention'>('all');

  const [drawer, setDrawer] = useState<{ draft: PortalUser; isNew: boolean; password: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [drawerError, setDrawerError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState<PortalUser | null>(null);

  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [logUnit, setLogUnit] = useState('All Units');
  const [logAction, setLogAction] = useState('All');
  const [logSearch, setLogSearch] = useState('');
  const [tick, setTick] = useState(0);

  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  /* ---------- load users (Firestore first, localStorage mirror as fallback) ---------- */
  const loadUsers = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      let list: any[] | null = null;
      if (restList) {
        try { list = await restList('users'); setMode('collection'); }
        catch (e) { console.error('Users collection load failed.', e); }
      }
      if (!list && restGet) {
        try {
          const doc = await restGet('settings/portal_users');
          if (doc) {
            const arr = Array.isArray(doc.users) ? doc.users : Array.isArray(doc) ? doc : null;
            if (arr) { list = arr; setMode('document'); }
          }
        } catch (e) { console.error('portal_users load failed.', e); }
      }
      if (!list) {
        const cached = safeParse(localStorage.getItem('portal_users_cache'));
        if (Array.isArray(cached)) list = cached;
        else if (restList || restGet) setLoadError('Could not reach the database. Showing no users.');
      }
      const normalized = (list || []).map(normalizeUser);
      setUsers(normalized);
      try { localStorage.setItem('portal_users_cache', JSON.stringify(normalized.map(u => ({ ...u.raw, id: u.id })))); } catch { /* storage full or blocked */ }
    } finally {
      setLoading(false);
    }
  }, [restList, restGet]);
  useEffect(() => { if (isSuper) void loadUsers(); }, [isSuper, loadUsers]);

  /* ---------- load activity (drives "last active" and the Activity tab) ---------- */
  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      let list: any[] = [];
      if (restList) {
        try { list = await restList('portal_activity_logs'); } catch (e) { console.error('Activity load failed.', e); }
      }
      const local = safeParse(localStorage.getItem('portal_activity_logs'));
      if (Array.isArray(local)) {
        const seen = new Set(list.map(x => x?.id));
        local.forEach(x => { if (x && !seen.has(x.id)) list.push(x); });
      }
      const normalized: ActivityEvent[] = list.filter(x => x && typeof x === 'object').map((x: any) => ({
        id: String(x.id || genId('evt')),
        timestamp: String(x.timestamp || ''),
        lastSeenAt: typeof x.lastSeenAt === 'string' ? x.lastSeenAt : undefined,
        userName: String(x.userName || 'Unknown'),
        userEmail: String(x.userEmail || '').toLowerCase(),
        role: String(x.role || ''),
        unit: String(x.unit || '—'),
        module: String(x.module || '—'),
        action: String(x.action || '—'),
        summary: String(x.summary || x.details || ''),
        status: String(x.status || ''),
      })).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      setEvents(normalized);
    } finally {
      setEventsLoading(false);
    }
  }, [restList]);
  useEffect(() => { if (isSuper) void loadEvents(); }, [isSuper, loadEvents]);

  // refresh "online now" indicators
  useEffect(() => {
    if (!isSuper) return;
    const id = window.setInterval(() => { setTick(t => t + 1); void loadEvents(); }, 30_000);
    return () => window.clearInterval(id);
  }, [isSuper, loadEvents]);

  /* ---------- derived ---------- */
  // Hierarchy rule: anyone who is not a Super Admin never receives Super Admin records or their logs.
  const visibleUsers = useMemo(() => users.filter(u => isSuper || u.role !== 'super_admin'), [users, isSuper]);
  const superEmails = useMemo(() => new Set(users.filter(u => u.role === 'super_admin').map(u => u.email)), [users]);
  const visibleEvents = useMemo(
    () => events.filter(e => isSuper || (e.role !== 'super_admin' && !superEmails.has(e.userEmail))),
    [events, isSuper, superEmails],
  );

  const lastActive = useMemo(() => {
    const map = new Map<string, { at: string; online: boolean }>();
    visibleEvents.forEach(e => {
      const at = e.lastSeenAt || e.timestamp;
      if (!e.userEmail || !at) return;
      const online = e.action === 'Login' && e.status === 'Active' && Date.now() - Date.parse(at) < ONLINE_WINDOW_MS;
      const cur = map.get(e.userEmail);
      if (!cur || at > cur.at || (online && !cur.online)) map.set(e.userEmail, { at: !cur || at > cur.at ? at : cur.at, online: online || !!cur?.online });
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleEvents, tick]);

  const stats = useMemo(() => ({
    active: visibleUsers.filter(u => u.state === 'active').length,
    supers: visibleUsers.filter(u => u.role === 'super_admin').length,
    admins: visibleUsers.filter(u => u.role === 'admin').length,
    editors: visibleUsers.filter(u => u.role === 'editor').length,
    viewers: visibleUsers.filter(u => u.role === 'viewer').length,
    attention: visibleUsers.filter(u => u.state !== 'active').length,
    pending: visibleUsers.filter(u => u.state === 'pending').length,
    suspended: visibleUsers.filter(u => u.state === 'suspended').length,
  }), [visibleUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleUsers.filter(u => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (stateFilter === 'active' && u.state !== 'active') return false;
      if (stateFilter === 'attention' && u.state === 'active') return false;
      if (unitFilter !== 'All Units' && !u.units.includes(unitFilter)) return false;
      if (q && !`${u.fullName} ${u.email} ${u.designation}`.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.fullName.localeCompare(b.fullName));
  }, [visibleUsers, search, roleFilter, stateFilter, unitFilter]);

  const filteredEvents = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return visibleEvents.filter(e => {
      if (logUnit !== 'All Units' && e.unit !== logUnit) return false;
      if (logAction !== 'All' && e.action !== logAction) return false;
      if (q && !`${e.userName} ${e.userEmail} ${e.summary}`.toLowerCase().includes(q)) return false;
      return true;
    }).slice(0, 500);
  }, [visibleEvents, logUnit, logAction, logSearch]);

  /* ---------- audit trail ---------- */
  const logEvent = useCallback(async (action: string, summary: string, targetUnit = 'All Units') => {
    const session = safeParse(localStorage.getItem('sp_session')) || {};
    const event = {
      id: genId('perm'),
      timestamp: new Date().toISOString(),
      userName: currentUser?.full_name || session.full_name || currentEmail || 'Super Admin',
      userEmail: currentEmail || session.email || '',
      role: 'super_admin',
      unit: targetUnit,
      module: 'User Management',
      year: '',
      action,
      summary,
      device: typeof navigator === 'undefined' ? '' : navigator.userAgent,
      status: 'Completed',
    };
    try {
      const stored = safeParse(localStorage.getItem('portal_activity_logs'));
      const next = [event, ...(Array.isArray(stored) ? stored : [])].slice(0, 5000);
      localStorage.setItem('portal_activity_logs', JSON.stringify(next));
    } catch { /* ignore quota errors; the cloud copy below is authoritative */ }
    if (restSet) {
      try { await restSet('portal_activity_logs', event.id, event); }
      catch (e) {
        console.error('Could not write the permission audit event.', e);
        showToast(false, 'Saved, but the audit event could not be written to the cloud log.');
      }
    }
    void loadEvents();
  }, [currentUser, currentEmail, restSet, showToast, loadEvents]);

  /* ---------- persistence ---------- */
  const persistRaw = useCallback(async (id: string, raw: Record<string, any>, nextUsers: PortalUser[]) => {
    if (!restSet) throw new Error('Database connection (restSet) is not available.');
    if (mode === 'collection') {
      await restSet('users', id, raw);
    } else {
      await restSet('settings', 'portal_users', {
        users: nextUsers.map(u => ({ ...u.raw, id: u.id })),
        updatedAt: new Date().toISOString(),
      });
    }
    try { localStorage.setItem('portal_users_cache', JSON.stringify(nextUsers.map(u => ({ ...u.raw, id: u.id })))); } catch { /* ignore */ }
  }, [mode, restSet]);

  const activeSuperCount = useMemo(() => users.filter(u => u.role === 'super_admin' && u.state === 'active').length, [users]);

  /* ---------- drawer ---------- */
  const openNew = () => {
    if (!onCreateUser) {
      showToast(true, 'New people sign up from the login page and appear here as Pending. Open them, assign role, units and modules, then save.');
      setStateFilter('attention');
      return;
    }
    setDrawerError('');
    setDrawer({
      isNew: true, password: '',
      draft: {
        id: '', fullName: '', email: '', designation: '', role: 'viewer', state: 'active', units: [],
        moduleAccess: allModulesAccess('none'), settingsAccess: allSettings('none'), raw: {},
        searchAccess: false,
        voiceAiAccess: false,
      },
    });
  };
  const openEdit = (u: PortalUser) => { setDrawerError(''); setDrawer({ draft: structuredClone(u), isNew: false, password: '' }); };
  const closeDrawer = () => { if (!saving) setDrawer(null); };

  const patchDraft = (patch: Partial<PortalUser>) =>
    setDrawer(d => (d ? { ...d, draft: { ...d.draft, ...patch } } : d));

  const changeRole = (role: RoleKey) => setDrawer(d => {
    if (!d) return d;
    const prev = d.draft;
    let moduleAccess = { ...prev.moduleAccess };
    let settingsAccess = { ...prev.settingsAccess };
    let units = prev.units;
    if (role === 'super_admin') { moduleAccess = allModulesAccess('edit_export'); settingsAccess = allSettings('edit'); units = [...UNIT_CODES]; }
    else if (role === 'admin') {
      moduleAccess = allModulesAccess('edit_export'); units = [...UNIT_CODES];
      if (prev.role === 'super_admin') settingsAccess = allSettings('none');
    } else {
      if (prev.role === 'super_admin') settingsAccess = allSettings('none');
      if (prev.role === 'admin' || prev.role === 'super_admin') units = [];
      if (role === 'viewer') {
        Object.keys(moduleAccess).forEach(k => { if (moduleAccess[k] === 'edit_export') moduleAccess[k] = 'view_export'; });
        Object.keys(settingsAccess).forEach(k => { if (settingsAccess[k] === 'edit') settingsAccess[k] = 'view'; });
      }
    }
    return { ...d, draft: { ...prev, role, moduleAccess, settingsAccess, units } };
  });

  const setAllModules = (level: Access) => setDrawer(d => {
    if (!d) return d;
    const lvl: Access = d.draft.role === 'viewer' && level === 'edit_export' ? 'view_export' : level;
    return { ...d, draft: { ...d.draft, moduleAccess: allModulesAccess(lvl) } };
  });

  const validate = (d: { draft: PortalUser; isNew: boolean; password: string }): string => {
    const u = d.draft;
    if (!u.fullName.trim()) return 'Full name is required.';
    if (!/^\S+@\S+\.\S+$/.test(u.email.trim())) return 'A valid email / login ID is required.';
    const clash = users.find(x => x.id !== u.id && x.email === u.email.trim().toLowerCase());
    if (clash) return 'Another account already uses this email.';
    if (d.isNew && onCreateUser && d.password.length < 6) return 'Temporary password must be at least 6 characters.';
    if ((u.role === 'editor' || u.role === 'viewer') && u.units.length === 0) return 'Assign at least one unit.';
    if ((u.role === 'editor' || u.role === 'viewer') && !Object.values(u.moduleAccess).some(v => v !== 'none')) {
      return 'Grant at least one module (Edit & Export or View & Export).';
    }
    const prev = users.find(x => x.id === u.id);
    if (prev && prev.role === 'super_admin' && (u.role !== 'super_admin' || u.state !== 'active') && activeSuperCount <= 1) {
      return 'At least one active Super Admin must remain.';
    }
    if (prev && prev.email === currentEmail && (u.role !== 'super_admin' || u.state !== 'active')) {
      return 'You cannot demote or suspend your own account.';
    }
    return '';
  };

  const saveDrawer = async () => {
    if (!drawer || !isSuper) return;
    const problem = validate(drawer);
    if (problem) { setDrawerError(problem); return; }
    setSaving(true); setDrawerError('');
    try {
      let draft: PortalUser = { ...drawer.draft, email: drawer.draft.email.trim().toLowerCase() };
      if (drawer.isNew && onCreateUser) {
        const created = await onCreateUser({ email: draft.email, password: drawer.password, fullName: draft.fullName.trim(), role: draft.role });
        draft = { ...draft, id: created.id };
      }
      const prev = users.find(u => u.id === draft.id);
      const raw = buildRaw(draft);
      const saved: PortalUser = normalizeUser({ ...raw, id: draft.id });
      const nextUsers = prev ? users.map(u => (u.id === saved.id ? saved : u)) : [...users, saved];
      await persistRaw(saved.id, raw, nextUsers);
      setUsers(nextUsers);
      await logEvent(prev ? 'Permission Change' : 'User Created', describeChanges(prev, saved));
      showToast(true, `Saved ${saved.fullName || saved.email} • ${ROLE_META[saved.role].short} permissions are live.`);
      setDrawer(null);
    } catch (e) {
      setDrawerError(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  /* ---------- quick actions ---------- */
  const quickState = async (u: PortalUser, state: UserState) => {
    if (!isSuper || u.state === state) return;
    if (u.role === 'super_admin' && state !== 'active') {
      if (activeSuperCount <= 1) { showToast(false, 'At least one active Super Admin must remain.'); return; }
    }
    if (u.email === currentEmail && state !== 'active') { showToast(false, 'You cannot suspend your own account.'); return; }
    try {
      const updated = { ...u, state };
      const raw = buildRaw(updated);
      const saved = normalizeUser({ ...raw, id: u.id });
      const nextUsers = users.map(x => (x.id === u.id ? saved : x));
      await persistRaw(u.id, raw, nextUsers);
      setUsers(nextUsers);
      await logEvent('Status Change', `${u.email}: ${u.state} → ${state}.`);
      showToast(true, `${u.fullName || u.email} is now ${state}.`);
    } catch (e) {
      showToast(false, `Update failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const removeUser = async (u: PortalUser) => {
    if (!isSuper || !restDelete) return;
    if (u.role === 'super_admin' && activeSuperCount <= 1) { showToast(false, 'At least one active Super Admin must remain.'); return; }
    if (u.email === currentEmail) { showToast(false, 'You cannot remove your own account.'); return; }
    try {
      const nextUsers = users.filter(x => x.id !== u.id);
      if (mode === 'collection') await restDelete('users', u.id);
      else await persistRaw(u.id, {}, nextUsers);
      setUsers(nextUsers);
      await logEvent('User Removed', `Removed profile ${u.email}. The Firebase Auth login must be deleted separately in the Firebase console.`);
      showToast(true, `Removed ${u.fullName || u.email}.`);
    } catch (e) {
      showToast(false, `Remove failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setConfirmRemove(null);
    }
  };

  const exportLogs = () => {
    const header = ['Timestamp', 'User', 'Email', 'Role', 'Unit', 'Module', 'Action', 'Summary'];
    const rows = filteredEvents.map(e => [e.timestamp, e.userName, e.userEmail, e.role, e.unit, e.module, e.action, e.summary]);
    const csv = '\uFEFF' + [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url; a.download = `activity-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  /* ============================================================
     ACCESS GATE — Super Admin only
     ============================================================ */
  if (!isSuper) {
    return (
      <div className="mx-auto mt-10 max-w-lg rounded-3xl border border-rose-400/30 bg-slate-950 p-8 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300"><Lock size={26} /></div>
        <h2 className="text-lg font-extrabold text-slate-100">Restricted Area</h2>
        <p className="mt-2 text-sm text-slate-400">User Management and permission governance are available to Super Admins only.</p>
      </div>
    );
  }

  /* ============================================================
     RENDER
     ============================================================ */
  const accessSummary = (u: PortalUser) => {
    if (u.role === 'super_admin') return 'Full control';
    if (u.role === 'admin') return 'All modules • All units';
    const vals = Object.values(u.moduleAccess);
    return `${vals.filter(v => v === 'edit_export').length} edit • ${vals.filter(v => v === 'view_export').length} view`;
  };
  const unitChips = (u: PortalUser) => (u.role === 'admin' || u.role === 'super_admin' || u.units.length === UNIT_CODES.length)
    ? <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"><Building2 size={11} /> All 10 Units</span>
    : u.units.length === 0
      ? <span className="text-[11px] text-slate-500">No units</span>
      : <div className="flex flex-wrap gap-1">{u.units.map(c => (
        <span key={c} title={resolveUnitName(c)} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">{unitLabel(c)}</span>
      ))}</div>;
  const presence = (u: PortalUser) => {
    const a = lastActive.get(u.email);
    if (a?.online) return <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" /></span>Online now</span>;
    return <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400"><Clock size={11} />{timeAgo(a?.at)}</span>;
  };
  const rowActions = (u: PortalUser) => (
    <div className="inline-flex items-center gap-1">
      {u.state === 'pending' && (
        <button type="button" onClick={() => void quickState(u, 'active')} title="Approve" className="rounded-lg p-1.5 text-emerald-300 hover:bg-emerald-500/15"><UserCheck size={15} /></button>
      )}
      <button type="button" onClick={() => openEdit(u)} title="Edit permissions" className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"><Pencil size={15} /></button>
      {u.state === 'suspended'
        ? <button type="button" onClick={() => void quickState(u, 'active')} title="Reactivate" className="rounded-lg p-1.5 text-emerald-300 hover:bg-emerald-500/15"><UserCheck size={15} /></button>
        : <button type="button" onClick={() => void quickState(u, 'suspended')} title={u.state === 'pending' ? 'Reject' : 'Suspend'} className="rounded-lg p-1.5 text-amber-300 hover:bg-amber-500/15"><Ban size={15} /></button>}
      {restDelete && (
        <button type="button" onClick={() => setConfirmRemove(u)} title="Remove profile" className="rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/15"><Trash2 size={15} /></button>
      )}
    </div>
  );

  const kpis: { label: string; value: number; sub?: string; icon: any; grad: string; onClick: () => void; on: boolean }[] = [
    { label: 'Total Active Users', value: stats.active, icon: Users, grad: 'from-emerald-400 to-teal-600', on: stateFilter === 'active' && roleFilter === 'all', onClick: () => { setRoleFilter('all'); setStateFilter(s => (s === 'active' ? 'all' : 'active')); } },
    { label: 'Super Admins', value: stats.supers, icon: Crown, grad: 'from-fuchsia-400 to-purple-600', on: roleFilter === 'super_admin', onClick: () => { setStateFilter('all'); setRoleFilter(r => (r === 'super_admin' ? 'all' : 'super_admin')); } },
    { label: 'Corporate Admins', sub: 'All 10 Units', value: stats.admins, icon: ShieldCheck, grad: 'from-sky-400 to-blue-600', on: roleFilter === 'admin', onClick: () => { setStateFilter('all'); setRoleFilter(r => (r === 'admin' ? 'all' : 'admin')); } },
    { label: 'Unit Editors', value: stats.editors, icon: Edit3, grad: 'from-lime-400 to-green-600', on: roleFilter === 'editor', onClick: () => { setStateFilter('all'); setRoleFilter(r => (r === 'editor' ? 'all' : 'editor')); } },
    { label: 'Viewers', value: stats.viewers, icon: Eye, grad: 'from-slate-400 to-slate-600', on: roleFilter === 'viewer', onClick: () => { setStateFilter('all'); setRoleFilter(r => (r === 'viewer' ? 'all' : 'viewer')); } },
    { label: 'Suspended / Pending', sub: `${stats.suspended} suspended • ${stats.pending} pending`, value: stats.attention, icon: ShieldAlert, grad: 'from-amber-400 to-orange-600', on: stateFilter === 'attention', onClick: () => { setRoleFilter('all'); setStateFilter(s => (s === 'attention' ? 'all' : 'attention')); } },
  ];

  const selectCls = 'rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-200 outline-none focus:ring-2 focus:ring-emerald-400/50';

  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-slate-950 p-4 text-slate-100 shadow-2xl sm:p-6"
      style={{ backgroundImage: 'radial-gradient(900px 420px at 5% -10%, rgba(16,185,129,.22), transparent 60%), radial-gradient(700px 420px at 100% 0%, rgba(56,189,248,.14), transparent 60%), radial-gradient(700px 420px at 50% 120%, rgba(99,102,241,.16), transparent 60%)' }}>
      {/* HEADER */}
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-[0_10px_30px_-8px_rgba(16,185,129,.9)]"><Shield size={24} className="text-white" /></div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">Identity, Access &amp; Permission Governance</h1>
            <p className="text-xs font-medium text-slate-400">Enterprise console • Super Admin exclusive • 4-tier roles with module &amp; settings matrices</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { void loadUsers(); void loadEvents(); }} disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-60">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-bold text-white shadow-[0_10px_26px_-8px_rgba(16,185,129,.9)] hover:brightness-110">
            <UserPlus size={14} /> Add User
          </button>
        </div>
      </div>

      {/* TABS */}
      <div className="relative mt-5 inline-flex gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
        {([['users', 'Users & Permissions', Users], ['logs', 'Activity & Audit Logs', Activity]] as const).map(([id, label, I]) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all ${tab === id ? 'bg-emerald-500 text-white shadow-[0_6px_18px_-6px_rgba(16,185,129,.9)]' : 'text-slate-300 hover:bg-white/10'}`}>
            <I size={14} /> {label}
          </button>
        ))}
      </div>

      {loadError && <div role="alert" className="relative mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"><AlertCircle size={14} /> {loadError}</div>}

      {tab === 'users' && (
        <div className="relative mt-5 space-y-5">
          {/* KPI CARDS */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            {kpis.map(k => {
              const I = k.icon;
              return (
                <button key={k.label} type="button" onClick={k.onClick}
                  className={`group relative overflow-hidden rounded-2xl border p-4 text-left backdrop-blur-xl transition-all hover:-translate-y-0.5 ${k.on ? 'border-emerald-400/60 bg-white/10 ring-1 ring-emerald-400/40' : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.07]'}`}>
                  <div className={`pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gradient-to-br ${k.grad} opacity-25 blur-2xl transition-opacity group-hover:opacity-50`} />
                  <div className={`relative mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${k.grad} text-white shadow-lg`}><I size={17} /></div>
                  <p className="relative text-3xl font-extrabold tabular-nums">{loading ? '–' : k.value}</p>
                  <p className="relative mt-0.5 text-[11px] font-bold text-slate-300">{k.label}</p>
                  {k.sub && <p className="relative text-[10px] text-slate-500">{k.sub}</p>}
                </button>
              );
            })}
          </div>

          {/* FILTER BAR */}
          <Glass className="flex flex-wrap items-center gap-2 p-3">
            <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2">
              <Search size={14} className="text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email or designation…"
                className="w-full bg-transparent text-xs text-slate-100 outline-none placeholder:text-slate-500" />
              {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={13} className="text-slate-400" /></button>}
            </label>
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-slate-400" />
              <select value={unitFilter} onChange={e => setUnitFilter(e.target.value)} className={selectCls} aria-label="Filter by unit">
                <option value="All Units">All Units</option>
                {UNIT_CODES.map(c => <option key={c} value={c}>{unitLabel(c)}</option>)}
              </select>
              <select value={roleFilter} onChange={e => setRoleFilter(e.target.value as 'all' | RoleKey)} className={selectCls} aria-label="Filter by role">
                <option value="all">All Roles</option>
                {ROLE_ORDER.map(r => <option key={r} value={r}>{ROLE_META[r].short}</option>)}
              </select>
              <select value={stateFilter} onChange={e => setStateFilter(e.target.value as 'all' | 'active' | 'attention')} className={selectCls} aria-label="Filter by status">
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="attention">Suspended / Pending</option>
              </select>
            </div>
            <div className="ml-auto inline-flex rounded-xl border border-white/10 bg-white/5 p-0.5">
              <button type="button" onClick={() => setView('table')} aria-label="Table view" className={`rounded-lg p-2 ${view === 'table' ? 'bg-emerald-500 text-white' : 'text-slate-300 hover:bg-white/10'}`}><List size={14} /></button>
              <button type="button" onClick={() => setView('cards')} aria-label="Card view" className={`rounded-lg p-2 ${view === 'cards' ? 'bg-emerald-500 text-white' : 'text-slate-300 hover:bg-white/10'}`}><LayoutGrid size={14} /></button>
            </div>
          </Glass>

          {/* DIRECTORY */}
          {loading ? (
            <Glass className="p-10 text-center text-sm text-slate-400"><RefreshCw size={16} className="mr-2 inline animate-spin" />Loading directory…</Glass>
          ) : filteredUsers.length === 0 ? (
            <Glass className="p-10 text-center text-sm text-slate-400">No users match the current filters.</Glass>
          ) : view === 'table' ? (
            <Glass className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.03] text-left text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3">User</th><th className="px-3 py-3">Assigned Units</th><th className="px-3 py-3">Role</th>
                      <th className="px-3 py-3">Access</th><th className="px-3 py-3">Last Active</th><th className="px-3 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map(u => (
                      <tr key={u.id} className="border-b border-white/5 transition-colors hover:bg-white/[0.04]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar user={u} />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-100">{u.fullName || '—'}{u.email === currentEmail && <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">YOU</span>}</p>
                              <p className="truncate text-[11px] text-slate-400">{u.designation || 'No designation'}</p>
                              <p className="truncate text-[11px] text-slate-500">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="max-w-[220px] px-3 py-3">{unitChips(u)}</td>
                        <td className="px-3 py-3"><RoleBadge role={u.role} /></td>
                        <td className="px-3 py-3 text-[11px] text-slate-300">{accessSummary(u)}</td>
                        <td className="px-3 py-3">{presence(u)}</td>
                        <td className="px-3 py-3"><StateBadge state={u.state} /></td>
                        <td className="px-4 py-3 text-right">{rowActions(u)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Glass>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredUsers.map(u => (
                <Glass key={u.id} className="p-4 transition-all hover:-translate-y-0.5 hover:bg-white/[0.07]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar user={u} size={46} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{u.fullName || '—'}</p>
                        <p className="truncate text-[11px] text-slate-400">{u.designation || 'No designation'}</p>
                        <p className="truncate text-[11px] text-slate-500">{u.email}</p>
                      </div>
                    </div>
                    <StateBadge state={u.state} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2"><RoleBadge role={u.role} /><span className="text-[11px] text-slate-400">{accessSummary(u)}</span></div>
                  <div className="mt-3">{unitChips(u)}</div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">{presence(u)}{rowActions(u)}</div>
                </Glass>
              ))}
            </div>
          )}
          <p className="text-[10px] text-slate-500">Storage: {mode === 'collection' ? 'Firestore “users” collection (live accounts)' : 'Firestore settings/portal_users document'} • local mirror kept on this device • every change is written to portal_activity_logs.</p>
        </div>
      )}

      {tab === 'logs' && (
        <div className="relative mt-5 space-y-4">
          <Glass className="flex flex-wrap items-center gap-2 p-3">
            <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2">
              <Search size={14} className="text-slate-400" />
              <input value={logSearch} onChange={e => setLogSearch(e.target.value)} placeholder="Search user or summary…" className="w-full bg-transparent text-xs outline-none placeholder:text-slate-500" />
            </label>
            <select value={logUnit} onChange={e => setLogUnit(e.target.value)} className={selectCls} aria-label="Filter by unit">
              <option value="All Units">All Units</option>
              {UNIT_CODES.map(c => <option key={c} value={c}>{unitLabel(c)}</option>)}
            </select>
            <select value={logAction} onChange={e => setLogAction(e.target.value)} className={selectCls} aria-label="Filter by action">
              {ACTION_FILTERS.map(a => <option key={a} value={a}>{a === 'All' ? 'All Actions' : a}</option>)}
            </select>
            <button type="button" onClick={exportLogs} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10"><Download size={14} /> Export CSV</button>
            <button type="button" onClick={() => void loadEvents()} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10"><RefreshCw size={14} className={eventsLoading ? 'animate-spin' : ''} /> Refresh</button>
          </Glass>
          <Glass className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-xs">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-left text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3">Timestamp</th><th className="px-3 py-3">User</th><th className="px-3 py-3">Unit</th>
                    <th className="px-3 py-3">Module</th><th className="px-3 py-3">Action</th><th className="px-3 py-3">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {eventsLoading && filteredEvents.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading activity…</td></tr>}
                  {!eventsLoading && filteredEvents.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No activity found.</td></tr>}
                  {filteredEvents.map(e => (
                    <tr key={e.id} className="border-b border-white/5 hover:bg-white/[0.04]">
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-300">{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</td>
                      <td className="px-3 py-2.5"><p className="font-bold text-slate-100">{e.userName}</p><p className="text-[11px] text-slate-500">{e.userEmail || e.role}</p></td>
                      <td className="px-3 py-2.5 text-slate-300">{unitLabel(e.unit)}</td>
                      <td className="px-3 py-2.5 text-slate-300">{e.module}</td>
                      <td className="px-3 py-2.5"><span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-200">{e.action}</span></td>
                      <td className="max-w-[360px] px-3 py-2.5 text-slate-400">{e.summary || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Glass>
          <p className="text-[10px] text-slate-500">Showing up to 500 most recent events. Activity Log access is restricted to Super Admins; Super Admin activity is never exposed to other roles.</p>
        </div>
      )}

      {/* PERMISSION DRAWER */}
      {drawer && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeDrawer} />
          <div role="dialog" aria-modal="true" aria-label="User permissions"
            className="relative flex h-full w-full max-w-3xl flex-col border-l border-white/10 bg-slate-950 text-slate-100 shadow-2xl"
            style={{ backgroundImage: 'radial-gradient(600px 300px at 0% 0%, rgba(16,185,129,.16), transparent 60%)' }}>
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar user={drawer.draft} size={44} />
                <div className="min-w-0">
                  <h2 className="truncate text-base font-extrabold">{drawer.isNew ? 'Add New User' : drawer.draft.fullName || drawer.draft.email}</h2>
                  <p className="text-[11px] text-slate-400">Permission Drawer • changes apply only after “Save User &amp; Permissions”</p>
                </div>
              </div>
              <button type="button" onClick={closeDrawer} aria-label="Close" className="rounded-lg p-2 text-slate-300 hover:bg-white/10"><X size={18} /></button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {/* PROFILE */}
              <section>
                <h3 className="mb-3 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">1 • Profile</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {([['Full Name', 'fullName', 'text'], ['Email / Login ID', 'email', 'email'], ['Designation', 'designation', 'text']] as const).map(([label, key, type]) => (
                    <label key={key} className="block">
                      <span className="text-[11px] font-semibold text-slate-400">{label}</span>
                      <input type={type} value={drawer.draft[key]} disabled={key === 'email' && !drawer.isNew}
                        onChange={e => patchDraft({ [key]: e.target.value } as Partial<PortalUser>)}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-400/50 disabled:opacity-60" />
                    </label>
                  ))}
                  {drawer.isNew && onCreateUser && (
                    <label className="block">
                      <span className="text-[11px] font-semibold text-slate-400">Temporary Password</span>
                      <input type="password" value={drawer.password} onChange={e => setDrawer(d => (d ? { ...d, password: e.target.value } : d))}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-400/50" />
                    </label>
                  )}
                  {drawer.draft.role !== 'super_admin' && (
                    <label className="block">
                      <span className="text-[11px] font-semibold text-slate-400">Account Status</span>
                      <select value={drawer.draft.state} onChange={e => patchDraft({ state: e.target.value as UserState })}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-400/50">
                        <option value="active">Active (approved)</option>
                        <option value="pending">Pending approval</option>
                        <option value="suspended">Suspended (login blocked)</option>
                      </select>
                    </label>
                  )}
                </div>
              </section>

              {/* ROLE */}
              <section>
                <h3 className="mb-3 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">2 • Role</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {ROLE_ORDER.map(r => {
                    const m = ROLE_META[r]; const I = m.icon; const sel = drawer.draft.role === r;
                    return (
                      <button key={r} type="button" onClick={() => changeRole(r)}
                        className={`rounded-2xl border p-3 text-left transition-all ${sel ? 'border-emerald-400/70 bg-emerald-500/10 ring-1 ring-emerald-400/40' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'}`}>
                        <div className="flex items-center gap-2">
                          <span className={`flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${m.glow} text-white`}><I size={15} /></span>
                          <span className="text-xs font-extrabold">{m.label}</span>
                          {sel && <CheckCircle2 size={15} className="ml-auto text-emerald-400" />}
                        </div>
                        <p className="mt-2 text-[11px] leading-snug text-slate-400">{m.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* UNITS */}
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">3 • Unit Access</h3>
                  {(drawer.draft.role === 'editor' || drawer.draft.role === 'viewer') && (
                    <div className="flex gap-2 text-[11px] font-semibold">
                      <button type="button" onClick={() => patchDraft({ units: [...UNIT_CODES] })} className="rounded-lg border border-white/10 px-2 py-1 text-slate-300 hover:bg-white/10">Select all</button>
                      <button type="button" onClick={() => patchDraft({ units: [] })} className="rounded-lg border border-white/10 px-2 py-1 text-slate-300 hover:bg-white/10">Clear</button>
                    </div>
                  )}
                </div>
                {drawer.draft.role === 'admin' || drawer.draft.role === 'super_admin' ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-200"><Building2 size={14} /> This role automatically covers all 10 units.</div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    {UNIT_CODES.map(c => {
                      const on = drawer.draft.units.includes(c);
                      return (
                        <button key={c} type="button" title={resolveUnitName(c)}
                          onClick={() => patchDraft({ units: on ? drawer.draft.units.filter(x => x !== c) : [...drawer.draft.units, c] })}
                          className={`rounded-xl border px-2 py-2 text-xs font-bold transition-all ${on ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200' : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'}`}>
                          {unitLabel(c)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* MODULE MATRIX */}
              <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">4 • Granular Module Permission Matrix</h3>
                  {(drawer.draft.role === 'editor' || drawer.draft.role === 'viewer') && (
                    <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                      {drawer.draft.role === 'editor' && <button type="button" onClick={() => setAllModules('edit_export')} className="rounded-lg border border-emerald-400/30 px-2 py-1 text-emerald-300 hover:bg-emerald-500/10">All Edit &amp; Export</button>}
                      <button type="button" onClick={() => setAllModules('view_export')} className="rounded-lg border border-sky-400/30 px-2 py-1 text-sky-300 hover:bg-sky-500/10">All View Only</button>
                      <button type="button" onClick={() => setAllModules('none')} className="rounded-lg border border-white/10 px-2 py-1 text-slate-300 hover:bg-white/10">Revoke all</button>
                    </div>
                  )}
                </div>
                {drawer.draft.role === 'admin' || drawer.draft.role === 'super_admin' ? (
                  <div className="flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2.5 text-xs text-sky-200"><ShieldCheck size={14} /> {drawer.draft.role === 'super_admin' ? 'Super Admin' : 'Admin'} has Edit &amp; Export on every operational module across all units. User Management stays Super Admin only.</div>
                ) : (
                  <Glass className="divide-y divide-white/5 overflow-hidden">
                    {MODULE_DEFS.map(m => {
                      const I = m.icon; const cur = drawer.draft.moduleAccess[m.id] || 'none';
                      const isSub = m.label.startsWith('↳');
                      const opts: { v: Access; label: string; on: string }[] = [
                        { v: 'edit_export', label: 'Edit & Export', on: 'bg-emerald-500 text-white' },
                        { v: 'view_export', label: 'View & Export', on: 'bg-sky-500 text-white' },
                        { v: 'none', label: 'No Access', on: 'bg-slate-600 text-white' },
                      ];
                      return (
                        <div key={m.id} className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 ${isSub ? 'bg-white/[0.02] pl-9' : ''}`}>
                          <span className={`flex items-center gap-2 text-xs ${isSub ? 'font-semibold text-slate-300' : 'font-bold text-slate-200'}`}>{!isSub && <I size={14} className="text-slate-400" />}{m.label}</span>
                          <div className="inline-flex rounded-lg border border-white/10 bg-slate-900/80 p-0.5" role="radiogroup" aria-label={`${m.label} access`}>
                            {opts.map(o => {
                              const disabled = o.v === 'edit_export' && drawer.draft.role === 'viewer';
                              return (
                                <button key={o.v} type="button" role="radio" aria-checked={cur === o.v} disabled={disabled}
                                  onClick={() => patchDraft({ moduleAccess: { ...drawer.draft.moduleAccess, [m.id]: o.v } })}
                                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold transition-all ${cur === o.v ? o.on : 'text-slate-400 hover:bg-white/10'} ${disabled ? 'cursor-not-allowed opacity-30' : ''}`}>
                                  {o.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </Glass>
                )}
                <p className="mt-2 text-[10px] text-slate-500">“View &amp; Export Only” hides the Edit button but keeps print/download. “No Access” hides the module entirely.</p>
              </section>

              {/* SETTINGS MATRIX */}
              <section>
                <h3 className="mb-3 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">5 • Settings Visibility &amp; Control</h3>
                {drawer.draft.role === 'super_admin' ? (
                  <div className="flex items-center gap-2 rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2.5 text-xs text-fuchsia-200"><Crown size={14} /> Super Admin controls every settings tab.</div>
                ) : (
                  <Glass className="divide-y divide-white/5 overflow-hidden">
                    {SETTINGS_TABS.map(t => {
                      const cur = drawer.draft.settingsAccess[t.id] || 'none';
                      const opts: { v: SettingsLevel; label: string; on: string }[] = [
                        { v: 'none', label: 'Hidden', on: 'bg-slate-600 text-white' },
                        { v: 'view', label: 'View', on: 'bg-sky-500 text-white' },
                        { v: 'edit', label: 'Modify', on: 'bg-emerald-500 text-white' },
                      ];
                      return (
                        <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                          <div><p className="flex items-center gap-2 text-xs font-bold text-slate-200"><Settings size={13} className="text-slate-400" />{t.label}</p><p className="ml-5 text-[10px] text-slate-500">{t.hint}</p></div>
                          <div className="inline-flex rounded-lg border border-white/10 bg-slate-900/80 p-0.5" role="radiogroup" aria-label={`${t.label} settings access`}>
                            {opts.map(o => {
                              const disabled = o.v === 'edit' && drawer.draft.role === 'viewer';
                              return (
                                <button key={o.v} type="button" role="radio" aria-checked={cur === o.v} disabled={disabled}
                                  onClick={() => patchDraft({ settingsAccess: { ...drawer.draft.settingsAccess, [t.id]: o.v } })}
                                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold transition-all ${cur === o.v ? o.on : 'text-slate-400 hover:bg-white/10'} ${disabled ? 'cursor-not-allowed opacity-30' : ''}`}>
                                  {o.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex items-center justify-between gap-2 bg-rose-500/5 px-3 py-2.5">
                      <p className="flex items-center gap-2 text-xs font-bold text-slate-300"><Lock size={13} className="text-rose-300" />Activity Log</p>
                      <span className="rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-300">Super Admin only</span>
                    </div>
                  </Glass>
                )}
              </section>

              {isSuper && (
                <section>
                  <h3 className="mb-3 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">6 • Smart Tools Access</h3>
                  {drawer.draft.role === 'super_admin' ? (
                    <div className="flex items-center gap-2 rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2.5 text-xs text-fuchsia-200"><Crown size={14} /> This role always has access to both smart tools.</div>
                  ) : (
                    <div className="space-y-2">
                      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-xs text-slate-200">
                        <span><span className="block font-bold">Global AI Search Bar Access</span><span className="mt-1 block text-[10px] text-slate-500">Grant access to global search and direct data answers.</span></span>
                        <input type="checkbox" checked={drawer.draft.searchAccess} onChange={e => patchDraft({ searchAccess: e.target.checked })} aria-label="Global AI Search Bar Access" className="h-4 w-4 accent-emerald-500" />
                      </label>
                      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-xs text-slate-200">
                        <span><span className="block font-bold">AI Voice Assistant Access</span><span className="mt-1 block text-[10px] text-slate-500">Grant access to voice search and spoken answers.</span></span>
                        <input type="checkbox" checked={drawer.draft.voiceAiAccess} onChange={e => patchDraft({ voiceAiAccess: e.target.checked })} aria-label="AI Voice Assistant Access" className="h-4 w-4 accent-emerald-500" />
                      </label>
                    </div>
                  )}
                </section>
              )}
            </div>

            <div className="border-t border-white/10 bg-slate-950/90 px-5 py-4 backdrop-blur">
              {drawerError && <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"><AlertCircle size={14} className="mt-0.5 shrink-0" />{drawerError}</div>}
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={closeDrawer} disabled={saving} className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-50">Cancel</button>
                <button type="button" onClick={() => void saveDrawer()} disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-[0_10px_26px_-8px_rgba(16,185,129,.9)] hover:brightness-110 disabled:opacity-60">
                  <Save size={15} /> {saving ? 'Saving…' : 'Save User & Permissions'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REMOVE CONFIRM */}
      {confirmRemove && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-slate-950 p-5 text-slate-100 shadow-2xl">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300"><UserX size={20} /></div>
            <h3 className="text-sm font-extrabold">Remove {confirmRemove.fullName || confirmRemove.email}?</h3>
            <p className="mt-1 text-xs text-slate-400">This deletes the portal profile. The Firebase Auth login must be deleted separately. This action is logged.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRemove(null)} className="rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10">Cancel</button>
              <button type="button" onClick={() => void removeUser(confirmRemove)} className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700">Remove</button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST */}
      {toast && (
        <div role="status" className={`fixed bottom-6 left-1/2 z-[70] flex max-w-[92vw] -translate-x-1/2 items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-xl ${toast.ok ? 'border-emerald-400/40 bg-emerald-950/90 text-emerald-100' : 'border-rose-400/40 bg-rose-950/90 text-rose-100'}`}>
          {toast.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" /> : <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose-400" />}
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="ml-2 opacity-70 hover:opacity-100"><X size={14} /></button>
        </div>
      )}
    </div>
  );
}