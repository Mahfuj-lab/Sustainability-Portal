import React, { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import { UNIT_DIRECTORY } from '../utils/unitDirectory';
import {
  DEFAULT_HR_FIELD_VISIBILITY, HR_FIELD_META, HR_FIELD_VISIBILITY_COLLECTION, HR_FIELD_VISIBILITY_DOC, HR_FIELD_VISIBILITY_PATH,
  normalizeHrFieldVisibility, readLocalHrFieldVisibility, writeLocalHrFieldVisibility,
  type HrFieldKey, type HrFieldVisibility,
} from '../utils/hrFieldVisibility';

export type ThemeKey = 'emerald' | 'navy' | 'midnight' | 'teal' | 'slate' | 'epyllion_minimal';

export interface ThemeConfig {
  id: ThemeKey;
  name: string;
  description: string;
  sidebarBg: string;
  sidebarText: string;
  headerBg: string;
  mainBg: string;
  pageBg: string;
  cardBg: string;
  accentBg: string;
  accentText: string;
  previewPrimary: string;
  previewSecondary: string;
  previewTertiary?: string;
}

export const THEMES: ThemeConfig[] = [
  {
    id: 'epyllion_minimal',
    name: 'Epyllion Corporate Minimal',
    description: 'Crisp executive ERP look: Epyllion green and sun orange on pure white cards.',
    sidebarBg: 'bg-white border-r border-[#CBD5E1]',
    sidebarText: 'text-[#0F172A] font-medium',
    headerBg: 'bg-white border-b border-[#CBD5E1] text-[#0F172A]',
    mainBg: 'bg-[#F4F7F6]',
    pageBg: 'bg-[#F4F7F6]',
    cardBg: 'bg-white',
    accentBg: 'bg-[#008542]',
    accentText: 'text-white',
    previewPrimary: '#008542',
    previewSecondary: '#E59819',
    previewTertiary: '#FFFFFF',
  },
  {
    id: 'emerald',
    name: 'Emerald Eco',
    description: 'Fresh, sustainable greens for everyday ESG reporting.',
    sidebarBg: 'bg-white border-r border-gray-200',
    sidebarText: 'text-gray-700 font-medium',
    headerBg: 'bg-white border-b border-gray-200 text-gray-800',
    mainBg: 'bg-[#f8fafc]',
    pageBg: 'bg-[#f8fafc]',
    cardBg: 'bg-white',
    accentBg: 'bg-emerald-600',
    accentText: 'text-white',
    previewPrimary: '#065f46',
    previewSecondary: '#34d399',
  },
  {
    id: 'navy',
    name: 'Corporate Navy',
    description: 'Classic corporate blues with a professional tone.',
    sidebarBg: 'bg-slate-900',
    sidebarText: 'text-slate-100',
    headerBg: 'bg-blue-900',
    mainBg: 'bg-slate-100',
    pageBg: 'bg-slate-100',
    cardBg: 'bg-white',
    accentBg: 'bg-blue-700',
    accentText: 'text-white',
    previewPrimary: '#1e3a8a',
    previewSecondary: '#60a5fa',
  },
  {
    id: 'midnight',
    name: 'Midnight Pro (Dark)',
    description: 'Dark, low-glare interface for extended reporting sessions.',
    sidebarBg: 'bg-black',
    sidebarText: 'text-slate-200',
    headerBg: 'bg-neutral-900',
    mainBg: 'bg-neutral-950',
    pageBg: 'bg-neutral-950',
    cardBg: 'bg-neutral-900',
    accentBg: 'bg-indigo-500',
    accentText: 'text-white',
    previewPrimary: '#111827',
    previewSecondary: '#818cf8',
  },
  {
    id: 'teal',
    name: 'Teal Ocean',
    description: 'Calm teal tones reflecting water stewardship goals.',
    sidebarBg: 'bg-teal-900',
    sidebarText: 'text-teal-100',
    headerBg: 'bg-teal-800',
    mainBg: 'bg-teal-50',
    pageBg: 'bg-teal-50',
    cardBg: 'bg-white',
    accentBg: 'bg-teal-600',
    accentText: 'text-white',
    previewPrimary: '#134e4a',
    previewSecondary: '#2dd4bf',
  },
  {
    id: 'slate',
    name: 'Slate Minimal',
    description: 'Neutral, distraction-free layout focused on content.',
    sidebarBg: 'bg-slate-800',
    sidebarText: 'text-slate-100',
    headerBg: 'bg-slate-700',
    mainBg: 'bg-slate-50',
    pageBg: 'bg-slate-50',
    cardBg: 'bg-white',
    accentBg: 'bg-slate-600',
    accentText: 'text-white',
    previewPrimary: '#334155',
    previewSecondary: '#94a3b8',
  },
];
interface EmissionFactor {
  id: string;
  name: string;
  unit: string;
  kgCO2ePerUnit: number;
  mjPerUnit: number;
  custom?: boolean;
}

const UNITS: string[] = [
  'EKWL',
  'DKL',
  'DDL',
  'EKWL-HW',
  'ESL',
  'ESL-Extention',
  'EFL',
  'EKL',
  'EPL',
  'EWL',
];

const BASE_FACTORS: EmissionFactor[] = [
  { id: 'grid', name: 'Bangladesh Grid Electricity', unit: 'kWh', kgCO2ePerUnit: 0.62, mjPerUnit: 3.6 },
  { id: 'gas', name: 'Natural Gas', unit: 'm³', kgCO2ePerUnit: 2.02, mjPerUnit: 38.3 },
  { id: 'diesel', name: 'Diesel', unit: 'L', kgCO2ePerUnit: 2.68, mjPerUnit: 36.4 },
  { id: 'furnace', name: 'Furnace Oil', unit: 'L', kgCO2ePerUnit: 3.15, mjPerUnit: 39.5 },
  { id: 'cng', name: 'CNG', unit: 'kg', kgCO2ePerUnit: 2.75, mjPerUnit: 48.0 },
  { id: 'lpg', name: 'LPG', unit: 'kg', kgCO2ePerUnit: 2.98, mjPerUnit: 46.1 },
  { id: 'biomass', name: 'Biomass', unit: 'kg', kgCO2ePerUnit: 0.02, mjPerUnit: 15.0 },
  { id: 'r22', name: 'Refrigerant R-22', unit: 'kg', kgCO2ePerUnit: 1810, mjPerUnit: 0 },
  { id: 'r410a', name: 'Refrigerant R-410A', unit: 'kg', kgCO2ePerUnit: 2088, mjPerUnit: 0 },
  { id: 'r134a', name: 'Refrigerant R-134a', unit: 'kg', kgCO2ePerUnit: 1430, mjPerUnit: 0 },
];

const YEARS: number[] = [2023, 2024, 2025, 2026, 2027];

interface LockState {
  locked: boolean;
  lastUpdated: string;
}

interface AlertRules {
  licenseExpiryWarningDays: number;
  criticalAlertDays: number;
  monthlySubmissionDeadlineDay: number;
  emailOnLock: boolean;
  emailOnFactorChange: boolean;
  emailOnMissingData: boolean;
  smsOnCritical: boolean;
  dailyDigest: boolean;
  weeklySummary: boolean;
}

export type SettingsTab = 'lock' | 'reports' | 'alerts' | 'ticker' | 'bulk' | 'factors' | 'branding' | 'activity' | 'hrprivacy';

export interface FactorSet {
  ngMjPerM3: number;
  ngKwhPerM3: number;
  dieselMjPerLiter: number;
  gridElecKgCo2PerKwh: number;
  ngKgCo2PerM3: number;
  dieselKgCo2PerLiter: number;
  cngKgCo2PerM3: number;
  petrolKgCo2PerLiter: number;
  r22Gwp: number;
  r134aGwp: number;
  r410aGwp: number;
  r404aGwp: number;
  r32Gwp: number;
  // Water & waste (optional so previously saved years stay valid)
  waterSupplyKgCo2PerM3?: number;
  wastewaterKgCo2PerM3?: number;
  wasteLandfillKgCo2PerTon?: number;
  wasteRecycledKgCo2PerTon?: number;
  wasteIncinerationKgCo2PerTon?: number;
}

export const DEFAULT_FACTORS: FactorSet = {
  ngMjPerM3: 38.30,
  ngKwhPerM3: 10.64,
  dieselMjPerLiter: 35.80,
  gridElecKgCo2PerKwh: 0.6200,
  ngKgCo2PerM3: 2.0213,
  dieselKgCo2PerLiter: 2.5123,
  cngKgCo2PerM3: 2.0213,
  petrolKgCo2PerLiter: 2.3147,
  r22Gwp: 1810,
  r134aGwp: 1430,
  r410aGwp: 2088,
  r404aGwp: 3922,
  r32Gwp: 675,
  waterSupplyKgCo2PerM3: 0.149,
  wastewaterKgCo2PerM3: 0.272,
  wasteLandfillKgCo2PerTon: 458,
  wasteRecycledKgCo2PerTon: 21,
  wasteIncinerationKgCo2PerTon: 21,
};

/* ------------------------------------------------------------------ */
/* Group Logo, Unit Stamp Seal & Digital Signature Manager (types)     */
/* ------------------------------------------------------------------ */

export interface SignatoryInfo {
  name: string;
  designation: string;
  signatureUrl: string;
}

export interface DepartmentSignatoryProfile {
  id: string;
  name: string;
  preparedBy: SignatoryInfo;
  checkedBy: SignatoryInfo;
  approvedBy: SignatoryInfo;
}

export interface UnitSignatoryRecord {
  stampUrl: string;
  preparedBy: SignatoryInfo;
  checkedBy: SignatoryInfo;
  approvedBy: SignatoryInfo;
  profiles?: DepartmentSignatoryProfile[];
}

export type UnitSignatoriesConfig = Record<string, UnitSignatoryRecord>;

const LOGO_STORAGE_KEY = 'corporate_brand_logo';
const DEFAULT_LOGO_URL = '/epyllion-logo.png';
const SIGNATORIES_STORAGE_KEY = 'unit_signatories_config';
const CUSTOM_UNIT_OPTION = '__custom_unit__';
const MAX_IMAGE_UPLOAD_BYTES = 8 * 1024 * 1024;

const emptySignatory = (): SignatoryInfo => ({ name: '', designation: '', signatureUrl: '' });
const emptyDepartmentProfile = (name = 'Environment & Sustainability', id = uid('profile')): DepartmentSignatoryProfile => ({
  id, name, preparedBy: emptySignatory(), checkedBy: emptySignatory(), approvedBy: emptySignatory(),
});

const emptyUnitRecord = (): UnitSignatoryRecord => ({
  stampUrl: '',
  preparedBy: emptySignatory(),
  checkedBy: emptySignatory(),
  approvedBy: emptySignatory(),
  profiles: [emptyDepartmentProfile()],
});

function normalizeSignatory(value: unknown): SignatoryInfo {
  const obj = (value && typeof value === 'object' ? value : {}) as Partial<SignatoryInfo>;
  return {
    name: typeof obj.name === 'string' ? obj.name : '',
    designation: typeof obj.designation === 'string' ? obj.designation : '',
    signatureUrl: typeof obj.signatureUrl === 'string' ? obj.signatureUrl : '',
  };
}

function normalizeUnitRecord(value: unknown): UnitSignatoryRecord {
  const obj = (value && typeof value === 'object' ? value : {}) as Partial<UnitSignatoryRecord>;
  return {
    stampUrl: typeof obj.stampUrl === 'string' ? obj.stampUrl : '',
    preparedBy: normalizeSignatory(obj.preparedBy),
    checkedBy: normalizeSignatory(obj.checkedBy),
    approvedBy: normalizeSignatory(obj.approvedBy),
    profiles: Array.isArray(obj.profiles) ? obj.profiles.filter((profile): profile is DepartmentSignatoryProfile => !!profile && typeof profile === 'object')
      .map((profile) => ({
        id: typeof profile.id === 'string' && profile.id ? profile.id : uid('profile'),
        name: typeof profile.name === 'string' ? profile.name : 'Department',
        preparedBy: normalizeSignatory(profile.preparedBy),
        checkedBy: normalizeSignatory(profile.checkedBy),
        approvedBy: normalizeSignatory(profile.approvedBy),
      })) : [],
  };
}

const profilesForRecord = (record: UnitSignatoryRecord): DepartmentSignatoryProfile[] => record.profiles?.length
  ? record.profiles
  : [{
    id: 'legacy-default',
    name: 'Environment & Sustainability',
    preparedBy: record.preparedBy,
    checkedBy: record.checkedBy,
    approvedBy: record.approvedBy,
  }];

function loadUnitSignatories(): UnitSignatoriesConfig {
  try {
    const raw = localStorage.getItem(SIGNATORIES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: UnitSignatoriesConfig = {};
    Object.keys(parsed).forEach((code) => {
      result[code] = normalizeUnitRecord((parsed as Record<string, unknown>)[code]);
    });
    return result;
  } catch (e) {
    console.error('Failed to load unit signatories', e);
    return {};
  }
}

export const getUnitSignatoryProfiles = (unitCode: string): DepartmentSignatoryProfile[] => {
  const record = loadUnitSignatories()[unitCode];
  if (!record) return [];
  return profilesForRecord(record);
};

export const resolveUnitSignatoryProfile = (
  unitCode: string,
  department: string,
  selectedProfileId?: string,
): DepartmentSignatoryProfile => {
  const profiles = getUnitSignatoryProfiles(unitCode);
  const selected = selectedProfileId ? profiles.find(profile => profile.id === selectedProfileId) : undefined;
  if (selected) return selected;
  const normalizedDepartment = department.trim().toLowerCase();
  const matching = profiles.find(profile => profile.name.trim().toLowerCase() === normalizedDepartment)
    || profiles.find(profile => profile.name.trim().toLowerCase().includes(normalizedDepartment));
  return matching || profiles[0] || emptyDepartmentProfile(department, 'empty');
};

function loadBrandLogo(): string {
  try {
    const stored = localStorage.getItem(LOGO_STORAGE_KEY);
    if (stored && stored.length > 0) return stored;
  } catch (e) {
    console.error('Failed to load brand logo', e);
  }
  return DEFAULT_LOGO_URL;
}

function isUnitConfigured(rec: UnitSignatoryRecord | undefined): boolean {
  if (!rec) return false;
  const hasSignatory = (s: SignatoryInfo) => Boolean(s.name.trim() || s.designation.trim() || s.signatureUrl);
  return Boolean(rec.stampUrl) || hasSignatory(rec.preparedBy) || hasSignatory(rec.checkedBy) || hasSignatory(rec.approvedBy);
}

/**
 * UNIT_DIRECTORY may be an array of strings, an array of objects
 * ({ code, name }), or an object keyed by unit code. Normalise all shapes.
 */
function extractUnitEntries(dir: unknown): Array<{ code: string; name: string }> {
  const out: Array<{ code: string; name: string }> = [];
  const pushEntry = (code: unknown, name: unknown) => {
    if (typeof code === 'string' && code.trim()) {
      out.push({ code: code.trim(), name: typeof name === 'string' ? name : '' });
    }
  };
  if (Array.isArray(dir)) {
    dir.forEach((item) => {
      if (typeof item === 'string') {
        pushEntry(item, '');
      } else if (item && typeof item === 'object') {
        const o = item as Record<string, unknown>;
        pushEntry(o.code ?? o.unitCode ?? o.id ?? o.key, o.name ?? o.unitName ?? o.fullName ?? o.label);
      }
    });
  } else if (dir && typeof dir === 'object') {
    Object.entries(dir as Record<string, unknown>).forEach(([key, val]) => {
      if (typeof val === 'string') {
        pushEntry(key, val);
      } else if (val && typeof val === 'object') {
        const o = val as Record<string, unknown>;
        pushEntry(o.code ?? o.unitCode ?? key, o.name ?? o.unitName ?? o.fullName ?? o.label);
      } else {
        pushEntry(key, '');
      }
    });
  }
  const seen = new Set<string>();
  return out.filter((e) => {
    if (seen.has(e.code)) return false;
    seen.add(e.code);
    return true;
  });
}

/**
 * Reads an image file, scales it down (keeping aspect ratio) to maxWidth
 * using an HTML5 Canvas, and returns a Base64 Data URL.
 * PNG inputs stay PNG so transparency (stamps, signatures) is preserved.
 */
function compressImageToDataUrl(file: File, maxWidth: number, forcePng = false): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g)$/i.test(file.type)) {
      reject(new Error('Only PNG or JPG images are supported.'));
      return;
    }
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      reject(new Error('Image is too large. Choose a file under 8 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('The selected file is not a valid image.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing is not supported in this browser.'));
          return;
        }
        const keepPng = forcePng || /png/i.test(file.type);
        if (!keepPng) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
  hint?: string;
  maxWidth?: number;
  forcePng?: boolean;
  accept?: string;
  previewHeightClass?: string;
}

function ImageUploadField({
  label,
  value,
  onChange,
  disabled = false,
  hint,
  maxWidth = 300,
  forcePng = false,
  accept = 'image/png,image/jpeg',
  previewHeightClass = 'h-24',
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string>('');

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, maxWidth, forcePng);
      setError('');
      onChange(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  return (
    <div>
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div
        className={
          'mt-1 flex items-center justify-center rounded-md border border-dashed border-slate-300 overflow-hidden ' +
          previewHeightClass
        }
        style={{
          backgroundColor: '#ffffff',
          backgroundImage:
            'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
          backgroundSize: '12px 12px',
          backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
        }}
      >
        {value ? (
          <img src={value} alt={label} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-xs text-slate-400">No image uploaded</span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleFile}
          disabled={disabled}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
          className="px-3 py-1.5 text-xs font-semibold rounded-md border border-emerald-500 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {value ? 'Replace image' : 'Upload image'}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => {
              setError('');
              onChange('');
            }}
            disabled={disabled}
            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Remove
          </button>
        )}
      </div>
      {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

interface SignatoryEditorProps {
  title: string;
  value: SignatoryInfo;
  onChange: (next: SignatoryInfo) => void;
  disabled?: boolean;
}

function SignatoryEditor({ title, value, onChange, disabled = false }: SignatoryEditorProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h4 className="text-sm font-bold text-slate-800 mb-3 border-b border-slate-100 pb-2">{title}</h4>
      <div className="space-y-3">
        <label className="block">
          <span className="text-xs font-medium text-slate-600">Full Name</span>
          <input
            type="text"
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            disabled={disabled}
            placeholder="e.g. Md. Rahim Uddin"
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:border-emerald-500 disabled:bg-slate-50"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-600">Designation</span>
          <input
            type="text"
            value={value.designation}
            onChange={(e) => onChange({ ...value, designation: e.target.value })}
            disabled={disabled}
            placeholder="e.g. Sustainability Officer"
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:border-emerald-500 disabled:bg-slate-50"
          />
        </label>
        <ImageUploadField
          label="Signature Image (PNG)"
          value={value.signatureUrl}
          onChange={(url) => onChange({ ...value, signatureUrl: url })}
          disabled={disabled}
          maxWidth={300}
          forcePng
          accept="image/png"
          previewHeightClass="h-20"
          hint="Transparent PNG works best. Auto-compressed to 300px wide."
        />
      </div>
    </div>
  );
}

type RestGetFn = (path: string) => unknown;
type RestSetFn = (...args: any[]) => unknown;

export interface SettingsPanelProps {
  currentThemeId: string;
  onThemeChange: (newTheme: any) => void;
  theme?: any;
  userRole?: string;
  restGet?: RestGetFn;
  restList?: (collectionId: string) => Promise<any[]>;
  savePortalSetting?: (key: string, value: unknown) => Promise<unknown>;
  initialTab?: string;
  /** App.tsx signature: restSet(collectionId, docId, data) */
  restSet?: RestSetFn;
  /** Optional hook: return live KPI values for a unit (or 'GROUP') and year. */
  getKpiSnapshot?: (unit: string, year: number) => Promise<Record<string, number | string | null>>;
  /** Optional hook: plug in a real AI engine. Receives the report payload, returns narrative text. */
  generateAiReport?: (payload: Record<string, unknown>) => Promise<string>;
  allowedUnits?: string[];
  allowedModules?: string[];
  settingsAccess?: Record<string, 'none' | 'view' | 'edit'>;
  isDataLocked?: (unit: string, year: number | string, monthIndex?: number) => boolean;
  [key: string]: any;
}

function readNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/* ------------------------------------------------------------------ */
/* Shared utilities & persistence layer                                */
/* ------------------------------------------------------------------ */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const nowIso = (): string => new Date().toISOString();
const uid = (prefix: string): string => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const cleanPhone = (v: string): string => v.replace(/[^\d+]/g, '');
const isPhone = (v: string): boolean => /^\+?\d{8,15}$/.test(cleanPhone(v));
const stripUndefined = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const uniq = <T,>(arr: T[]): T[] => Array.from(new Set(arr));
const daysInMonth = (y: number, m: number): number => new Date(y, m + 1, 0).getDate();
const isSuperRole = (role?: string): boolean => {
  const r = (role || '').toLowerCase();
  return r === 'super_admin' || r === 'superadmin';
};

function readLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.error(`Failed to write ${key} to localStorage`, e);
    return false;
  }
}

/** Recursively merges saved data into defaults so newly added fields never become undefined. */
function deepMerge<T>(base: T, raw: unknown): T {
  if (Array.isArray(base)) return (Array.isArray(raw) ? raw : base) as unknown as T;
  if (base && typeof base === 'object') {
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Object.keys(raw as Record<string, unknown>).forEach((k) => {
        const r = (raw as Record<string, unknown>)[k];
        out[k] = k in out ? deepMerge(out[k], r) : r;
      });
    }
    return out as T;
  }
  if (base === null || base === undefined) return (raw ?? base) as T;
  return (typeof raw === typeof base ? raw : base) as T;
}

/** restGet returns `{ id, ...fields }` (or null). Strip bookkeeping keys and tolerate `{ data }` wrappers. */
function unwrapDoc(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const inner = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data) ? (obj.data as Record<string, unknown>) : obj;
  const { id: _id, updatedAt: _u, ...rest } = inner;
  void _id;
  void _u;
  return rest;
}

function currentActor(): { name: string; email: string; role: string; unit: string } {
  const s = readLocal<Record<string, any>>('sp_session') || {};
  return {
    name: s.full_name || s.name || s.email || 'System user',
    email: s.email || '',
    role: s.role || '',
    unit: s.allowedUnits?.[0] || '',
  };
}

/** Writes a "Settings Change" event into the same audit trail the portal already uses. */
async function logSettingsActivity(restSet: RestSetFn | undefined, module: string, summary: string, unit = '', year = ''): Promise<void> {
  const actor = currentActor();
  const event = {
    id: uid('settings'),
    timestamp: nowIso(),
    userName: actor.name,
    userEmail: actor.email,
    role: actor.role,
    unit,
    module,
    year,
    action: 'Settings Change',
    summary: summary.slice(0, 600),
    device: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    status: 'Completed',
  };
  const stored = readLocal<unknown[]>('portal_activity_logs');
  writeLocal('portal_activity_logs', [event, ...(Array.isArray(stored) ? stored : [])].slice(0, 5000));
  try {
    if (restSet) await Promise.resolve(restSet('portal_activity_logs', event.id, event));
  } catch (e) {
    console.error('Settings change could not be written to the cloud audit log.', e);
  }
}

interface SettingsDocOptions<T> {
  docId: string;
  localKey: string;
  defaults: T;
  restGet?: RestGetFn;
  restSet?: RestSetFn;
  module: string;
  describe?: (value: T) => string;
  afterSave?: (value: T) => void;
}

/**
 * Local-first, Firestore-backed settings document (`settings/<docId>`).
 * Always writes localStorage; then Firestore via restSet('settings', docId, data).
 */
function useSettingsDoc<T extends object>(o: SettingsDocOptions<T>) {
  const { docId, localKey, defaults, restGet, restSet, module, describe, afterSave } = o;
  const defaultsRef = useRef(defaults);
  const [value, setValue] = useState<T>(() => deepMerge(defaults, readLocal(localKey)));
  const valueRef = useRef(value);
  valueRef.current = value;
  const dirtyRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    dirtyRef.current = false;
    setDirty(false);
    setValue(deepMerge(defaultsRef.current, readLocal(localKey)));
    let cancelled = false;
    (async () => {
      try {
        const raw = restGet ? unwrapDoc(await Promise.resolve(restGet(`settings/${docId}`))) : null;
        if (!cancelled && raw && !dirtyRef.current) {
          const next = deepMerge(defaultsRef.current, raw);
          setValue(next);
          writeLocal(localKey, next);
        }
      } catch (e) {
        console.error(`Failed to load settings/${docId} from Firestore.`, e);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [restGet, docId, localKey]);

  const update = useCallback((fn: (prev: T) => T) => {
    setValue((prev) => fn(prev));
    dirtyRef.current = true;
    setDirty(true);
    setSavedAt('');
  }, []);

  const discard = useCallback(() => {
    setValue(deepMerge(defaultsRef.current, readLocal(localKey)));
    dirtyRef.current = false;
    setDirty(false);
    setError('');
  }, [localKey]);

  const save = useCallback(async (): Promise<boolean> => {
    setSaving(true);
    setError('');
    const snapshot = stripUndefined(valueRef.current);
    const localOk = writeLocal(localKey, snapshot);
    let ok = false;
    try {
      if (!restSet) throw new Error('Cloud storage is unavailable.');
      await Promise.resolve(restSet('settings', docId, { ...snapshot, updatedAt: nowIso() }));
      ok = true;
      dirtyRef.current = false;
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString());
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(localOk ? `Saved on this browser, but cloud sync failed: ${msg}` : `Save failed: ${msg}`);
    }
    if (localOk) {
      const summary = describe ? describe(snapshot) : `Saved ${module} settings`;
      try { afterSave?.(snapshot); } catch (e) { console.error('afterSave failed', e); }
      if (ok) void logSettingsActivity(restSet, module, summary);
    }
    setSaving(false);
    return ok;
  }, [localKey, docId, restSet, describe, afterSave, module]);

  return { value, update, dirty, saving, savedAt, error, loaded, save, discard };
}

/* ------------------------------------------------------------------ */
/* Reusable UI primitives                                              */
/* ------------------------------------------------------------------ */

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400';
const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50';
const btnGhost =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
const btnDanger =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50';

function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${checked ? 'bg-emerald-600' : 'bg-slate-300'}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

function Card({ title, subtitle, right, children, className = '' }: { title?: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-white/70 bg-white/80 p-5 shadow-sm backdrop-blur ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            {title && <h3 className="text-sm font-bold text-slate-800">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </div>
  );
}

function SectionHeader({ no, title, subtitle }: { no: number; title: string; subtitle: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-sm font-bold text-white shadow">{no}</span>
      <div>
        <h2 className="text-xl font-bold text-slate-800">{title}</h2>
        <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}

function Badge({ tone, children }: { tone: 'green' | 'red' | 'amber' | 'slate' | 'blue'; children: React.ReactNode }) {
  const map = {
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    slate: 'bg-slate-50 text-slate-600 border-slate-200',
    blue: 'bg-sky-50 text-sky-700 border-sky-200',
  } as const;
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${map[tone]}`}>{children}</span>;
}

interface SaveBarProps {
  dirty: boolean;
  saving: boolean;
  savedAt: string;
  error: string;
  onSave: () => void;
  onDiscard?: () => void;
  disabled?: boolean;
  label?: string;
  blockedReason?: string;
}

function SaveBar({ dirty, saving, savedAt, error, onSave, onDiscard, disabled, label = 'Save Settings', blockedReason }: SaveBarProps) {
  return (
    <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-white/70 bg-white/90 px-4 py-3 shadow-lg backdrop-blur">
      {error && <span role="alert" className="mr-auto text-xs font-medium text-red-600">{error}</span>}
      {!error && blockedReason && <span className="mr-auto text-xs font-medium text-amber-700">{blockedReason}</span>}
      {!error && !blockedReason && dirty && <span className="mr-auto text-xs font-medium text-amber-700">● Unsaved changes</span>}
      {!error && !blockedReason && !dirty && savedAt && <span className="mr-auto text-xs font-medium text-emerald-700">✓ Saved at {savedAt}</span>}
      {onDiscard && (
        <button type="button" className={btnGhost} onClick={onDiscard} disabled={!dirty || saving}>Discard</button>
      )}
      <button type="button" className={btnPrimary} onClick={onSave} disabled={disabled || !dirty || saving || Boolean(blockedReason)}>
        {saving ? 'Saving…' : label}
      </button>
    </div>
  );
}

function ChipToggleGroup<T extends string>({ options, selected, onChange, disabled }: { options: Array<{ id: T; label: string }>; selected: T[]; onChange: (next: T[]) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = selected.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((s) => s !== o.id) : [...selected, o.id])}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function NumberListEditor({ values, onChange, disabled, suffix = 'd', min = 0, max = 365 }: { values: number[]; onChange: (next: number[]) => void; disabled?: boolean; suffix?: string; min?: number; max?: number }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const n = Math.round(Number(draft));
    if (!Number.isFinite(n) || n < min || n > max || values.includes(n)) { setDraft(''); return; }
    onChange([...values, n].sort((a, b) => b - a));
    setDraft('');
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {values.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
          {v}{suffix}
          <button type="button" disabled={disabled} aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="text-emerald-600 hover:text-red-600 disabled:opacity-40">×</button>
        </span>
      ))}
      <input
        type="number"
        value={draft}
        disabled={disabled}
        min={min}
        max={max}
        placeholder="+ days"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        onBlur={add}
        className="w-20 rounded-full border border-dashed border-slate-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-emerald-500 disabled:opacity-50"
      />
    </div>
  );
}

function UnitPicker({ units, selected, onChange, disabled }: { units: string[]; selected: string[]; onChange: (next: string[]) => void; disabled?: boolean }) {
  const label = selected.length === 0 ? 'All units' : selected.length <= 2 ? selected.join(', ') : `${selected.slice(0, 2).join(', ')} +${selected.length - 2}`;
  return (
    <details className="relative">
      <summary className={`cursor-pointer list-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm ${disabled ? 'pointer-events-none opacity-50' : ''}`}>{label} ▾</summary>
      <div className="absolute right-0 z-20 mt-1 max-h-60 w-48 overflow-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
        <button type="button" className="mb-1 w-full rounded px-2 py-1 text-left text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50" onClick={() => onChange([])}>All units (clear)</button>
        {units.map((u) => (
          <label key={u} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50">
            <input type="checkbox" checked={selected.includes(u)} onChange={() => onChange(selected.includes(u) ? selected.filter((s) => s !== u) : [...selected, u])} />
            {u}
          </label>
        ))}
      </div>
    </details>
  );
}

interface SectionCtx {
  restGet?: RestGetFn;
  restSet?: RestSetFn;
  restList?: (collectionId: string) => Promise<any[]>;
  canEdit: boolean;
  isSuper: boolean;
  isAdmin: boolean;
  units: string[];
  userRole?: string;
  getKpiSnapshot?: SettingsPanelProps['getKpiSnapshot'];
  generateAiReport?: SettingsPanelProps['generateAiReport'];
}

/* ------------------------------------------------------------------ */
/* Section 1 — Data Lock & Unit Control (yearly + monthly)             */
/* ------------------------------------------------------------------ */

export interface UnitYearLock {
  yearLocked: boolean;
  months: boolean[];
  updatedAt: string;
  updatedBy: string;
}
export type DataLockMatrix = Record<string, Record<string, UnitYearLock>>;

const emptyLock = (): UnitYearLock => ({ yearLocked: false, months: Array(12).fill(false), updatedAt: '', updatedBy: '' });

/**
 * Helper for data-entry modules: is this unit/year (and optionally month 0–11) locked?
 * Reads the matrix the Settings panel saves to localStorage ('portal_data_locks').
 */
export function isDataLocked(unit: string, year: number | string, monthIndex?: number): boolean {
  const rec = readLocal<{ matrix?: DataLockMatrix }>('portal_data_locks')?.matrix?.[String(year)]?.[unit];
  if (!rec) return false;
  if (rec.yearLocked) return true;
  const months = Array.isArray(rec.months) ? rec.months : [];
  return monthIndex === undefined ? months.length === 12 && months.every(Boolean) : Boolean(months[monthIndex]);
}

function rangeLabel(months: boolean[]): string {
  const parts: string[] = [];
  let i = 0;
  while (i < 12) {
    if (!months[i]) { i++; continue; }
    let j = i;
    while (j + 1 < 12 && months[j + 1]) j++;
    parts.push(i === j ? MONTHS[i] : `${MONTHS[i]}–${MONTHS[j]}`);
    i = j + 1;
  }
  return parts.join(', ');
}

function LockSection({ ctx }: { ctx: SectionCtx }) {
  const { restGet, restSet, canEdit, units } = ctx;
  const changes = useRef<string[]>([]);
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [extraYears, setExtraYears] = useState<number[]>([]);
  const [throughMonth, setThroughMonth] = useState<number>(8);

  const afterSave = useCallback((v: { matrix: DataLockMatrix }) => {
    Object.keys(v.matrix).forEach((y) => {
      const legacy: Record<string, LockState> = {};
      Object.entries(v.matrix[y]).forEach(([unit, rec]) => {
        legacy[unit] = { locked: rec.yearLocked || (rec.months || []).every(Boolean), lastUpdated: rec.updatedAt ? new Date(rec.updatedAt).toLocaleString() : '—' };
      });
      writeLocal(`dataLock:${y}`, legacy);
    });
    const legacyYear = v.matrix[String(year)];
    if (legacyYear && restSet) {
      const locks: Record<string, LockState> = {};
      Object.entries(legacyYear).forEach(([unit, rec]) => {
        locks[unit] = { locked: rec.yearLocked || (rec.months || []).every(Boolean), lastUpdated: rec.updatedAt || '' };
      });
      void Promise.resolve(restSet('settings', `data_lock_${year}`, { year, locks, updatedAt: nowIso() })).catch((e: unknown) => console.error('Legacy lock mirror failed', e));
    }
    window.dispatchEvent(new Event('portal-data-locks-changed'));
  }, [restSet, year]);

  const describe = useCallback(() => {
    const text = changes.current.slice(-15).join('; ') || 'Data lock settings saved';
    changes.current = [];
    return text;
  }, []);

  const doc = useSettingsDoc<{ matrix: DataLockMatrix }>({
    docId: 'data_locks', localKey: 'portal_data_locks', defaults: { matrix: {} },
    restGet, restSet, module: 'Data Lock & Unit Control', describe, afterSave,
  });

  const years = useMemo(() => {
    const base = [2023, 2024, 2025, 2026, 2027, ...YEARS];
    return uniq([...base, ...Object.keys(doc.value.matrix).map(Number).filter((n) => Number.isFinite(n)), ...extraYears, year]).sort((a, b) => a - b);
  }, [doc.value.matrix, extraYears, year]);

  const getRec = (unit: string): UnitYearLock => {
    const r = doc.value.matrix[String(year)]?.[unit];
    return r ? { ...emptyLock(), ...r, months: Array.from({ length: 12 }, (_, i) => Boolean(r.months?.[i])) } : emptyLock();
  };

  const mutate = (targets: string[], fn: (rec: UnitYearLock) => UnitYearLock, note: string) => {
    if (!canEdit) return;
    const actor = currentActor().name;
    doc.update((prev) => {
      const yearMap = { ...(prev.matrix[String(year)] || {}) };
      targets.forEach((u) => {
        const cur = yearMap[u] ? { ...emptyLock(), ...yearMap[u] } : emptyLock();
        yearMap[u] = { ...fn(cur), updatedAt: nowIso(), updatedBy: actor };
      });
      return { matrix: { ...prev.matrix, [String(year)]: yearMap } };
    });
    changes.current.push(`${targets.length === units.length ? 'ALL UNITS' : targets.join('/')} ${year}: ${note}`);
  };

  const toggleYear = (unit: string) => {
    const rec = getRec(unit);
    if (rec.yearLocked && !window.confirm(`Unlock the entire ${year} for ${unit}? Users will be able to edit all months again.`)) return;
    mutate([unit], (r) => ({ ...r, yearLocked: !r.yearLocked }), rec.yearLocked ? 'full-year UNLOCKED' : 'full-year LOCKED');
  };
  const toggleMonth = (unit: string, m: number) => {
    const rec = getRec(unit);
    mutate([unit], (r) => ({ ...r, months: r.months.map((v, i) => (i === m ? !v : v)) }), `${MONTHS[m]} ${rec.months[m] ? 'unlocked' : 'locked'}`);
  };
  const lockThrough = (targets: string[], upTo: number, lock: boolean) =>
    mutate(targets, (r) => ({ ...r, months: r.months.map((v, i) => (i <= upTo ? lock : v)) }), `${lock ? 'locked' : 'unlocked'} Jan–${MONTHS[upTo]}`);

  const stats = useMemo(() => {
    let yearLocked = 0, partial = 0;
    units.forEach((u) => {
      const r = doc.value.matrix[String(year)]?.[u];
      if (r?.yearLocked) yearLocked++;
      else if (r?.months?.some(Boolean)) partial++;
    });
    return { yearLocked, partial, open: units.length - yearLocked - partial };
  }, [doc.value.matrix, units, year]);

  return (
    <div>
      <SectionHeader no={1} title="Data Lock & Unit Control" subtitle="Lock verified data per unit — for a whole year, or month by month (e.g. Jan–Sep audited, Oct–Dec still open)." />
      {!canEdit && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">Lock controls are view-only for your role.</p>}

      <Card className="mb-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Year</span>
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${inputCls} mt-1 w-28`}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <button type="button" className={btnGhost} disabled={!canEdit} onClick={() => setExtraYears((p) => [...p, Math.max(...years) + 1])}>+ Add Year</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="red">{stats.yearLocked} year-locked</Badge>
            <Badge tone="amber">{stats.partial} partially locked</Badge>
            <Badge tone="green">{stats.open} open</Badge>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <span className="text-xs font-bold text-slate-700">Bulk actions · all units · {year}</span>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Lock / unlock Jan →
            <select value={throughMonth} onChange={(e) => setThroughMonth(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
              {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
            </select>
          </label>
          <button type="button" className={btnGhost} disabled={!canEdit} onClick={() => lockThrough(units, throughMonth, true)}>🔒 Lock Jan–{MONTHS[throughMonth]}</button>
          <button type="button" className={btnGhost} disabled={!canEdit} onClick={() => lockThrough(units, throughMonth, false)}>🔓 Unlock Jan–{MONTHS[throughMonth]}</button>
          <button type="button" className={btnDanger} disabled={!canEdit} onClick={() => { if (window.confirm(`Lock the FULL year ${year} for every unit?`)) mutate(units, (r) => ({ ...r, yearLocked: true }), 'full-year LOCKED'); }}>Lock full year (all)</button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {units.map((unit) => {
          const rec = getRec(unit);
          const lockedCount = rec.months.filter(Boolean).length;
          const status = rec.yearLocked ? <Badge tone="red">Full year locked</Badge> : lockedCount === 12 ? <Badge tone="red">All 12 months locked</Badge> : lockedCount > 0 ? <Badge tone="amber">Locked: {rangeLabel(rec.months)}</Badge> : <Badge tone="green">Open for entry</Badge>;
          return (
            <Card key={unit} title={unit} subtitle={rec.updatedAt ? `Last change ${new Date(rec.updatedAt).toLocaleString()} · ${rec.updatedBy}` : 'No lock history for this year'} right={status}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <button type="button" disabled={!canEdit} onClick={() => toggleYear(unit)} className={rec.yearLocked ? btnDanger : btnPrimary}>
                  {rec.yearLocked ? '🔓 Unlock Full Year' : `🔒 Lock Full Year ${year}`}
                </button>
                <div className="flex gap-1.5">
                  <button type="button" className={btnGhost} disabled={!canEdit || rec.yearLocked} onClick={() => lockThrough([unit], throughMonth, true)}>Lock Jan–{MONTHS[throughMonth]}</button>
                  <button type="button" className={btnGhost} disabled={!canEdit || rec.yearLocked} onClick={() => lockThrough([unit], 11, false)}>Unlock all months</button>
                </div>
              </div>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12 xl:grid-cols-6 2xl:grid-cols-12">
                {MONTHS.map((m, i) => {
                  const locked = rec.yearLocked || rec.months[i];
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={!canEdit || rec.yearLocked}
                      aria-pressed={locked}
                      onClick={() => toggleMonth(unit, i)}
                      title={`${m} ${year}: ${locked ? 'Locked' : 'Open'}`}
                      className={`rounded-lg border py-2 text-[11px] font-bold transition disabled:cursor-not-allowed ${locked ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'} ${rec.yearLocked ? 'opacity-70' : ''}`}
                    >
                      {locked ? '🔒' : '○'}<span className="block">{m}</span>
                    </button>
                  );
                })}
              </div>
              {rec.yearLocked && <p className="mt-2 text-[11px] text-slate-500">Full-year lock overrides month settings. Unlock the year to manage months individually.</p>}
            </Card>
          );
        })}
      </div>
      <SaveBar {...doc} onSave={() => void doc.save()} onDiscard={doc.discard} disabled={!canEdit} label="Save Lock Settings" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 2 — AI Auto-Report Generator & Email Dispatch Scheduler     */
/* ------------------------------------------------------------------ */

type ReportTypeId = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual';

const REPORT_TYPES: Array<{ id: ReportTypeId; label: string; cadence: string; blurb: string }> = [
  { id: 'weekly', label: 'Weekly Digest', cadence: 'Weekly', blurb: 'Open actions, data-entry progress, upcoming deadlines.' },
  { id: 'monthly', label: 'Monthly KPI & Inventory', cadence: 'Monthly', blurb: 'Energy, GHG, water, waste, chemical inventory and production KPIs.' },
  { id: 'quarterly', label: 'Quarterly ESG Review', cadence: 'Quarterly', blurb: 'Trend vs. target, SBTi trajectory, compliance status.' },
  { id: 'semiannual', label: 'Semi-Annual Audit Pack', cadence: 'Semi-Annually', blurb: 'Audit readiness, CAP status, certificate & license register.' },
  { id: 'annual', label: 'Annual Sustainability Report', cadence: 'Annually', blurb: 'Full-year performance, Scope 1/2 inventory, executive narrative.' },
];

interface ReportScheduleItem { enabled: boolean; time: string; weekday: number; dayOfMonth: number }
interface ReportRecipient { id: string; name: string; email: string; active: boolean; reportTypes: ReportTypeId[]; units: string[] }
interface ProcessHeadRoute { id: string; processName: string; headName: string; email: string }
interface ReportConfig {
  masterEnabled: boolean;
  timezone: string;
  tone: 'executive' | 'technical' | 'investor';
  language: 'en' | 'bn' | 'bilingual';
  attachPdf: boolean;
  attachExcel: boolean;
  senderName: string;
  replyTo: string;
  sections: Record<'kpis' | 'energy' | 'ghg' | 'water' | 'waste' | 'chemical' | 'compliance' | 'commentary', boolean>;
  schedules: Record<ReportTypeId, ReportScheduleItem>;
  recipients: ReportRecipient[];
  processHeads: ProcessHeadRoute[];
}

const DEFAULT_PROCESS_HEADS = ['Cutting', 'Sewing', 'Finishing', 'Packaging', 'Utility', 'Admin', 'MCD', 'Admin & Office']
  .map((processName) => ({ id: processName.toLowerCase().replace(/[^a-z0-9]+/g, '_'), processName, headName: '', email: '' }));
const DEFAULT_REPORT_CONFIG: ReportConfig = {
  masterEnabled: false,
  timezone: 'Asia/Dhaka',
  tone: 'executive',
  language: 'en',
  attachPdf: true,
  attachExcel: false,
  senderName: 'Sustainability & Compliance Portal',
  replyTo: '',
  sections: { kpis: true, energy: true, ghg: true, water: true, waste: true, chemical: true, compliance: true, commentary: true },
  schedules: {
    weekly: { enabled: true, time: '08:00', weekday: 0, dayOfMonth: 1 },
    monthly: { enabled: true, time: '08:00', weekday: 0, dayOfMonth: 5 },
    quarterly: { enabled: true, time: '09:00', weekday: 0, dayOfMonth: 10 },
    semiannual: { enabled: false, time: '09:00', weekday: 0, dayOfMonth: 15 },
    annual: { enabled: false, time: '09:00', weekday: 0, dayOfMonth: 20 },
  },
  recipients: [],
  processHeads: DEFAULT_PROCESS_HEADS,
};

function nextRunDate(type: ReportTypeId, s: ReportScheduleItem, from: Date = new Date()): Date {
  const [hh, mm] = s.time.split(':').map((x) => Number(x) || 0);
  if (type === 'weekly') {
    const d = new Date(from);
    d.setHours(hh, mm, 0, 0);
    d.setDate(d.getDate() + ((s.weekday - d.getDay() + 7) % 7));
    if (d <= from) d.setDate(d.getDate() + 7);
    return d;
  }
  const months = type === 'monthly' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : type === 'quarterly' ? [0, 3, 6, 9] : type === 'semiannual' ? [0, 6] : [0];
  for (let y = from.getFullYear(); y <= from.getFullYear() + 1; y++) {
    for (const m of months) {
      const d = new Date(y, m, Math.min(s.dayOfMonth, daysInMonth(y, m)), hh, mm, 0, 0);
      if (d > from) return d;
    }
  }
  return from;
}

function reportPeriodLabel(type: ReportTypeId, now: Date = new Date()): string {
  const y = now.getFullYear(), m = now.getMonth();
  const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  if (type === 'weekly') { const end = new Date(now); end.setDate(end.getDate() - 1); const start = new Date(end); start.setDate(start.getDate() - 6); return `${fmt(start)} – ${fmt(end)}`; }
  if (type === 'monthly') { const d = new Date(y, m - 1, 1); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }
  if (type === 'quarterly') { const q = Math.floor(m / 3); return q === 0 ? `Q4 ${y - 1}` : `Q${q} ${y}`; }
  if (type === 'semiannual') return m < 6 ? `H2 ${y - 1}` : `H1 ${y}`;
  return `FY ${y - 1}`;
}

interface PreviewState {
  title: string;
  period: string;
  scope: string;
  engine: 'ai-hook' | 'template';
  kpis: Array<{ label: string; value: string }>;
  narrative: string;
  generatedAt: string;
}

function ReportsSection({ ctx, groupName }: { ctx: SectionCtx; groupName: string }) {
  const { restGet, restSet, canEdit, units, getKpiSnapshot, generateAiReport } = ctx;
  const doc = useSettingsDoc<ReportConfig>({
    docId: 'report_scheduler', localKey: 'portal_report_scheduler', defaults: DEFAULT_REPORT_CONFIG,
    restGet, restSet, module: 'AI Report Scheduler',
    describe: (v) => `Report scheduler saved: ${v.recipients.length} recipient(s), ${REPORT_TYPES.filter((t) => v.schedules[t.id]?.enabled).length} report type(s) enabled`,
  });
  const cfg = doc.value;
  const [previewType, setPreviewType] = useState<ReportTypeId>('monthly');
  const [previewScope, setPreviewScope] = useState<string>('GROUP');
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewMsg, setPreviewMsg] = useState('');

  const patch = (p: Partial<ReportConfig>) => doc.update((prev) => ({ ...prev, ...p }));
  const patchSchedule = (id: ReportTypeId, p: Partial<ReportScheduleItem>) =>
    doc.update((prev) => ({ ...prev, schedules: { ...prev.schedules, [id]: { ...prev.schedules[id], ...p } } }));
  const patchRecipient = (id: string, p: Partial<ReportRecipient>) =>
    doc.update((prev) => ({ ...prev, recipients: prev.recipients.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const addRecipient = () =>
    doc.update((prev) => ({ ...prev, recipients: [...prev.recipients, { id: uid('rcp'), name: '', email: '', active: true, reportTypes: ['weekly', 'monthly'], units: [] }] }));
  const processHeads = Array.isArray(cfg.processHeads) ? cfg.processHeads : DEFAULT_PROCESS_HEADS;
  const patchProcessHead = (id: string, p: Partial<ProcessHeadRoute>) =>
    doc.update((prev) => ({ ...prev, processHeads: (Array.isArray(prev.processHeads) ? prev.processHeads : DEFAULT_PROCESS_HEADS).map((route) => route.id === id ? { ...route, ...p } : route) }));
  const addProcessHead = () =>
    doc.update((prev) => ({
      ...prev,
      processHeads: [...(Array.isArray(prev.processHeads) ? prev.processHeads : DEFAULT_PROCESS_HEADS), {
        id: uid('process'), processName: '', headName: '', email: '',
      }],
    }));
  const processHeadReports = async (scope: string) => {
    if (!restGet) return [];
    const now = new Date();
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const reportYear = previous.getFullYear();
    const monthIndex = previous.getMonth();
    const monthFull = MONTHS_FULL[monthIndex];
    const monthShort = MONTHS[monthIndex];
    const targetUnits = scope === 'GROUP' ? units : [scope];
    const reports: Record<string, unknown>[] = [];
    const sumNumbers = (value: any): number => {
      if (typeof value === 'number' || typeof value === 'string') return readNumber(value, 0);
      if (Array.isArray(value)) return value.reduce((sum, item) => sum + sumNumbers(item), 0);
      if (value && typeof value === 'object') return Object.values(value).reduce((sum: number, item: any) => sum + sumNumbers(item), 0);
      return 0;
    };
    const readMonth = (payload: any, name: string, short: string) => {
      const source = payload?.data ?? payload;
      const rows = source?.rows ?? source?.months ?? source;
      if (Array.isArray(rows)) return rows.find((row: any) => String(row?.month || '').toLowerCase().startsWith(short.toLowerCase())) || {};
      return rows?.[name] || rows?.[short] || rows?.[String(monthIndex)] || rows?.[String(monthIndex + 1)] || {};
    };
    for (const route of processHeads.filter((item) => item.processName.trim() && isEmail(item.email))) {
      for (const unit of targetUnits) {
        try {
          const processDoc: any = await restGet(`inventory_data/${unit}_${reportYear}_process_electricity`);
          const productionDoc: any = await restGet(`inventory_data/${unit}_${reportYear}_prod_ops`);
          const processData = processDoc?.data ?? processDoc;
          const column = (Array.isArray(processData?.columns) ? processData.columns : [])
            .find((item: any) => String(item?.name || '').trim().toLowerCase() === route.processName.trim().toLowerCase());
          if (!column) continue;
          const processMonth = processData?.values?.[monthFull] || processData?.values?.[monthShort] || {};
          const productionMonth = readMonth(productionDoc, monthFull, monthShort);
          const kwh = sumNumbers(processMonth[column.id]);
          const shipmentPcs = sumNumbers(productionMonth?.shipPcs);
          let baselineIntensity: number | null = null;
          let targetIntensity: number | null = null;
          for (let baseYear = reportYear - 1; baseYear >= 2022; baseYear -= 1) {
            const rawKey = `bte_${unit}_${baseYear}_Normalized_process_electricity_Production_total_All_Sources_All_Waste_All_Items_Recycled_Reused_Pcs_shipment_kWh_${column.id}`;
            const targetKey = rawKey.replace(/[^A-Za-z0-9_-]+/g, '-');
            let targetDoc: any = null;
            try { targetDoc = await restGet(`esg_data/${targetKey}`); } catch { targetDoc = null; }
            const targetConfig = targetDoc?.config;
            if (!targetConfig) continue;
            const [processBaseDocRaw, productionBaseDocRaw] = await Promise.all([
              restGet(`inventory_data/${unit}_${baseYear}_process_electricity`),
              restGet(`inventory_data/${unit}_${baseYear}_prod_ops`),
            ]);
            const processBaseDoc: any = processBaseDocRaw;
            const productionBaseDoc: any = productionBaseDocRaw;
            const processBase = processBaseDoc?.data ?? processBaseDoc;
            const productionBase = productionBaseDoc?.data ?? productionBaseDoc;
            const baseColumn = (Array.isArray(processBase?.columns) ? processBase.columns : [])
              .find((item: any) => item.id === column.id);
            if (!baseColumn) continue;
            let totalKwh = 0, totalPcs = 0;
            MONTHS.forEach((baseMonth, index) => {
              const full = MONTHS_FULL[index];
              totalKwh += sumNumbers(processBase?.values?.[full]?.[baseColumn.id] ?? processBase?.values?.[baseMonth]?.[baseColumn.id]);
              totalPcs += sumNumbers(readMonth(productionBase, full, baseMonth)?.shipPcs);
            });
            if (totalPcs > 0) {
              baselineIntensity = totalKwh / totalPcs;
              const duration = Math.max(1, readNumber(targetConfig.duration, 1));
              const reduction = readNumber(targetConfig.ltPct, 0) / duration * Math.max(0, reportYear - baseYear);
              targetIntensity = baselineIntensity * Math.max(0, 1 - reduction / 100);
            }
            break;
          }
          const intensity = shipmentPcs > 0 ? kwh / shipmentPcs : null;
          reports.push({
            unit, processName: route.processName, processHead: route.headName, email: route.email,
            period: `${monthFull} ${reportYear}`, kwh, shipmentPcs, kwhPerPcs: intensity,
            baselineKwhPerPcs: baselineIntensity, targetKwhPerPcs: targetIntensity,
            deviationVsTargetPct: intensity !== null && targetIntensity !== null && targetIntensity > 0
              ? ((intensity - targetIntensity) / targetIntensity) * 100 : null,
          });
        } catch (error) {
          console.error(`Could not prepare monthly process report for ${unit} / ${route.processName}.`, error);
        }
      }
    }
    return reports;
  };

  const problems = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    cfg.recipients.forEach((r, i) => {
      const e = r.email.trim().toLowerCase();
      if (!r.active) return;
      if (!isEmail(e)) out.push(`Recipient #${i + 1}: enter a valid email`);
      else if (seen.has(e)) out.push(`Duplicate recipient: ${e}`);
      else seen.add(e);
      if (isEmail(e) && r.reportTypes.length === 0) out.push(`${e}: choose at least one report type`);
    });
    processHeads.forEach((route, i) => {
      if (!route.headName.trim() && !route.email.trim()) return;
      if (!route.processName.trim()) out.push(`Process head #${i + 1}: enter a process name`);
      if (!route.headName.trim()) out.push(`Process head #${i + 1}: enter the process head name`);
      if (!isEmail(route.email)) out.push(`Process head #${i + 1}: enter a valid email`);
    });
    return out;
  }, [cfg.recipients, processHeads]);

  const matchingRecipients = (type: ReportTypeId, scope: string) =>
    cfg.recipients.filter((r) => r.active && isEmail(r.email) && r.reportTypes.includes(type) && (scope === 'GROUP' || r.units.length === 0 || r.units.includes(scope)));

  const runPreview = async () => {
    setPreviewBusy(true);
    setPreviewMsg('');
    const meta = REPORT_TYPES.find((t) => t.id === previewType)!;
    const period = reportPeriodLabel(previewType);
    const year = new Date().getFullYear();
    let snapshot: Record<string, number | string | null> = {};
    try {
      if (getKpiSnapshot) snapshot = await getKpiSnapshot(previewScope, year);
    } catch (e) {
      console.error('KPI snapshot failed', e);
    }
    const kpiDefs: Array<{ key: string; label: string; section: keyof ReportConfig['sections'] }> = [
      { key: 'energyIntensity', label: 'Energy intensity', section: 'energy' },
      { key: 'ghgTotal', label: 'GHG (tCO₂e)', section: 'ghg' },
      { key: 'water', label: 'Water (m³)', section: 'water' },
      { key: 'waste', label: 'Waste (t)', section: 'waste' },
      { key: 'production', label: 'Production (pcs)', section: 'kpis' },
      { key: 'chemicalAlerts', label: 'Chemical SDS alerts', section: 'chemical' },
    ];
    const kpis = kpiDefs.filter((d) => cfg.sections[d.section]).map((d) => ({ label: d.label, value: snapshot[d.key] === undefined || snapshot[d.key] === null ? '—' : String(snapshot[d.key]) }));
    const scopeLabel = previewScope === 'GROUP' ? `${groupName} (all units)` : previewScope;
    const payload = { type: previewType, period, scope: previewScope, tone: cfg.tone, language: cfg.language, sections: cfg.sections, kpis: snapshot };
    let narrative = '';
    let engine: PreviewState['engine'] = 'template';
    try {
      if (generateAiReport) { narrative = await generateAiReport(payload); engine = 'ai-hook'; }
    } catch (e) {
      setPreviewMsg(`AI engine error: ${e instanceof Error ? e.message : String(e)} — showing the structured template instead.`);
    }
    if (!narrative) {
      const connected = Object.keys(snapshot).length > 0;
      narrative = [
        `${meta.label} for ${scopeLabel} — reporting period ${period}.`,
        connected
          ? 'Headline metrics above are taken from the live data feed. Review the movement against target and prior period before circulating.'
          : 'No live KPI feed is connected to this preview, so values show “—”. Connect the getKpiSnapshot prop (or your backend report worker) to populate real figures.',
        cfg.sections.compliance ? 'Compliance: licenses, certificates, chemical SDS validity and CAP deadlines will be summarised here from the alert register.' : '',
        cfg.sections.commentary ? `Executive commentary (${cfg.tone} tone, ${cfg.language === 'bn' ? 'Bangla' : cfg.language === 'bilingual' ? 'English + Bangla' : 'English'}) is generated by the AI engine at dispatch time.` : '',
      ].filter(Boolean).join('\n\n');
    }
    setPreview({ title: meta.label, period, scope: scopeLabel, engine, kpis, narrative, generatedAt: new Date().toLocaleString() });
    setPreviewBusy(false);
  };

  const queueTest = async () => {
    if (!preview) return;
    const targets = matchingRecipients(previewType, previewScope);
    let processReports: Record<string, unknown>[] = [];
    if (previewType === 'monthly') processReports = await processHeadReports(previewScope);
    const processEmails = processHeads.filter((route) => route.processName.trim() && route.headName.trim() && isEmail(route.email))
      .map((route) => route.email.trim().toLowerCase());
    const recipients = [...new Set([...targets.map((target) => target.email.trim().toLowerCase()), ...processEmails])];
    if (recipients.length === 0) { setPreviewMsg('No active recipient is routed to this report type / unit. Add one in the matrix above and save.'); return; }
    try {
      if (!restSet) throw new Error('Cloud storage is unavailable.');
      const id = uid('rptq');
      await Promise.resolve(restSet('report_dispatch_queue', id, {
        id, status: 'test_requested', reportType: previewType, scope: previewScope, period: preview.period,
        recipients, processReports, requestedBy: currentActor().email || currentActor().name,
        requestedAt: nowIso(), previewText: preview.narrative.slice(0, 4000),
      }));
      void logSettingsActivity(restSet, 'AI Report Scheduler', `Test report queued (${previewType}, ${previewScope}) → ${recipients.length} recipient(s)`);
      setPreviewMsg(`✓ Test dispatch queued for ${recipients.length} recipient(s)${processReports.length ? ` with ${processReports.length} process report(s)` : ''}. A backend worker must consume report_dispatch_queue to send the email.`);
    } catch (e) {
      setPreviewMsg(`Could not queue the test: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const sectionOptions: Array<{ id: keyof ReportConfig['sections']; label: string }> = [
    { id: 'kpis', label: 'Group & unit KPIs' }, { id: 'energy', label: 'Energy' }, { id: 'ghg', label: 'GHG' }, { id: 'water', label: 'Water' },
    { id: 'waste', label: 'Waste' }, { id: 'chemical', label: 'Chemical' }, { id: 'compliance', label: 'Compliance' }, { id: 'commentary', label: 'AI executive commentary' },
  ];

  return (
    <div>
      <SectionHeader no={2} title="AI Auto-Report Generator & Email Dispatch Scheduler" subtitle="Schedule AI-written sustainability & compliance reports and route each report type and unit to the right inbox." />

      <Card title="Master switch & AI options" className="mb-4" right={<div className="flex items-center gap-2 text-xs font-semibold text-slate-600">Auto-dispatch <Toggle checked={cfg.masterEnabled} disabled={!canEdit} label="Enable auto dispatch" onChange={(v) => patch({ masterEnabled: v })} /></div>}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <label className="block"><span className="text-xs font-semibold text-slate-600">Tone</span>
            <select disabled={!canEdit} value={cfg.tone} onChange={(e) => patch({ tone: e.target.value as ReportConfig['tone'] })} className={`${inputCls} mt-1`}>
              <option value="executive">Executive summary</option><option value="technical">Technical / EMS team</option><option value="investor">Buyer & investor</option>
            </select></label>
          <label className="block"><span className="text-xs font-semibold text-slate-600">Language</span>
            <select disabled={!canEdit} value={cfg.language} onChange={(e) => patch({ language: e.target.value as ReportConfig['language'] })} className={`${inputCls} mt-1`}>
              <option value="en">English</option><option value="bn">Bangla</option><option value="bilingual">English + Bangla</option>
            </select></label>
          <label className="block"><span className="text-xs font-semibold text-slate-600">Sender name</span>
            <input disabled={!canEdit} value={cfg.senderName} onChange={(e) => patch({ senderName: e.target.value })} className={`${inputCls} mt-1`} /></label>
          <label className="block"><span className="text-xs font-semibold text-slate-600">Reply-to email</span>
            <input disabled={!canEdit} type="email" value={cfg.replyTo} placeholder="esg@company.com" onChange={(e) => patch({ replyTo: e.target.value })} className={`${inputCls} mt-1`} /></label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="text-xs font-semibold text-slate-600">Compile:</span>
          <ChipToggleGroup disabled={!canEdit} options={sectionOptions} selected={sectionOptions.filter((s) => cfg.sections[s.id]).map((s) => s.id)} onChange={(next) => patch({ sections: Object.fromEntries(sectionOptions.map((s) => [s.id, next.includes(s.id)])) as ReportConfig['sections'] })} />
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" disabled={!canEdit} checked={cfg.attachPdf} onChange={(e) => patch({ attachPdf: e.target.checked })} /> Attach PDF</label>
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" disabled={!canEdit} checked={cfg.attachExcel} onChange={(e) => patch({ attachExcel: e.target.checked })} /> Attach Excel</label>
        </div>
      </Card>

      <Card title="Report schedule" subtitle={`Times are in ${cfg.timezone}. Quarterly runs in Jan/Apr/Jul/Oct, semi-annual in Jan/Jul, annual in Jan.`} className="mb-4">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="py-2 pr-3">On</th><th className="pr-3">Report</th><th className="pr-3">Cadence</th><th className="pr-3">Send on</th><th className="pr-3">Time</th><th>Next run</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {REPORT_TYPES.map((t) => {
                const s = cfg.schedules[t.id];
                return (
                  <tr key={t.id}>
                    <td className="py-2 pr-3"><Toggle checked={s.enabled} disabled={!canEdit} label={`Enable ${t.label}`} onChange={(v) => patchSchedule(t.id, { enabled: v })} /></td>
                    <td className="pr-3"><div className="font-semibold text-slate-800">{t.label}</div><div className="text-[11px] text-slate-500">{t.blurb}</div></td>
                    <td className="pr-3 text-xs text-slate-600">{t.cadence}</td>
                    <td className="pr-3">
                      {t.id === 'weekly'
                        ? <select disabled={!canEdit} value={s.weekday} onChange={(e) => patchSchedule(t.id, { weekday: Number(e.target.value) })} className={`${inputCls} w-24`}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
                        : <label className="flex items-center gap-1 text-xs text-slate-600">Day <input disabled={!canEdit} type="number" min={1} max={28} value={s.dayOfMonth} onChange={(e) => patchSchedule(t.id, { dayOfMonth: Math.min(28, Math.max(1, readNumber(e.target.value, 1))) })} className={`${inputCls} w-16`} /></label>}
                    </td>
                    <td className="pr-3"><input disabled={!canEdit} type="time" value={s.time} onChange={(e) => patchSchedule(t.id, { time: e.target.value || '08:00' })} className={`${inputCls} w-28`} /></td>
                    <td className="text-xs text-slate-600">{s.enabled && cfg.masterEnabled ? nextRunDate(t.id, s).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : <Badge tone="slate">Paused</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Recipient & routing matrix" subtitle="Choose which report types — and which units — each email address receives. Leave units on “All units” for group-wide reports." className="mb-4"
        right={<button type="button" className={btnPrimary} disabled={!canEdit} onClick={addRecipient}>+ Add Recipient</button>}>
        {cfg.recipients.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">No recipients yet. Click “+ Add Recipient”.</p>
        ) : (
          <div className="space-y-3">
            {cfg.recipients.map((r) => {
              const bad = r.active && !isEmail(r.email);
              return (
                <div key={r.id} className={`rounded-xl border p-3 ${r.active ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-70'}`}>
                  <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_1.4fr_auto_auto_auto]">
                    <input disabled={!canEdit} value={r.name} placeholder="Name / role" onChange={(e) => patchRecipient(r.id, { name: e.target.value })} className={inputCls} />
                    <input disabled={!canEdit} type="email" value={r.email} placeholder="name@company.com" onChange={(e) => patchRecipient(r.id, { email: e.target.value })} className={`${inputCls} ${bad ? 'border-red-400 ring-1 ring-red-200' : ''}`} />
                    <UnitPicker units={units} selected={r.units} disabled={!canEdit} onChange={(next) => patchRecipient(r.id, { units: next })} />
                    <div className="flex items-center gap-2 text-xs text-slate-600">Active <Toggle checked={r.active} disabled={!canEdit} label="Recipient active" onChange={(v) => patchRecipient(r.id, { active: v })} /></div>
                    <button type="button" className={btnDanger} disabled={!canEdit} onClick={() => doc.update((prev) => ({ ...prev, recipients: prev.recipients.filter((x) => x.id !== r.id) }))}>Remove</button>
                  </div>
                  <div className="mt-3"><ChipToggleGroup disabled={!canEdit} options={REPORT_TYPES.map((t) => ({ id: t.id, label: t.label }))} selected={r.reportTypes} onChange={(next) => patchRecipient(r.id, { reportTypes: next })} /></div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Process Head Notification Table" subtitle="Route the previous month’s process electricity, shipment intensity and saved baseline / target comparison to each process head." className="mb-4"
        right={<button type="button" className={btnPrimary} disabled={!canEdit} onClick={addProcessHead}>+ Add Process Head</button>}>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr><th className="py-2 pr-3">Process Name</th><th className="pr-3">Process Head Name</th><th className="pr-3">Email</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {processHeads.map((route, index) => (
                <tr key={route.id}>
                  <td className="py-2 pr-3"><input disabled={!canEdit} value={route.processName} placeholder="e.g. Cutting" onChange={(e) => patchProcessHead(route.id, { processName: e.target.value })} className={inputCls} /></td>
                  <td className="pr-3"><input disabled={!canEdit} value={route.headName} placeholder="Name" onChange={(e) => patchProcessHead(route.id, { headName: e.target.value })} className={inputCls} /></td>
                  <td className="pr-3"><input disabled={!canEdit} type="email" value={route.email} placeholder="name@company.com" onChange={(e) => patchProcessHead(route.id, { email: e.target.value })} className={`${inputCls} ${route.email && !isEmail(route.email) ? 'border-red-400' : ''}`} /></td>
                  <td className="text-right"><button type="button" className={btnDanger} disabled={!canEdit || index < DEFAULT_PROCESS_HEADS.length} onClick={() => doc.update((prev) => ({ ...prev, processHeads: processHeads.filter((item) => item.id !== route.id) }))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Monthly dispatch includes each matched process’s kWh, kWh/pcs, baseline and target when saved process data and a BTE target are available. The configured report worker consumes the saved routing table and queued report payload.</p>
      </Card>

      <Card title="Test / Preview AI Report" subtitle="Builds a preview using your current (even unsaved) settings. Nothing is emailed unless you queue a test.">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block"><span className="text-xs font-semibold text-slate-600">Report</span>
            <select value={previewType} onChange={(e) => setPreviewType(e.target.value as ReportTypeId)} className={`${inputCls} mt-1 w-60`}>{REPORT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label className="block"><span className="text-xs font-semibold text-slate-600">Scope</span>
            <select value={previewScope} onChange={(e) => setPreviewScope(e.target.value)} className={`${inputCls} mt-1 w-44`}><option value="GROUP">Group (all units)</option>{units.map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
          <button type="button" className={btnPrimary} disabled={previewBusy} onClick={() => void runPreview()}>{previewBusy ? 'Generating…' : '✨ Test / Preview AI Report Now'}</button>
        </div>
        {previewMsg && <p role="status" className="mt-3 text-xs font-medium text-slate-700">{previewMsg}</p>}
        {preview && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="bg-gradient-to-r from-emerald-700 to-teal-600 px-5 py-4 text-white">
              <div className="text-[11px] uppercase tracking-wider opacity-80">{groupName} · Sustainability & Compliance</div>
              <div className="text-lg font-bold">{preview.title}</div>
              <div className="text-xs opacity-90">{preview.scope} · {preview.period}</div>
            </div>
            <div className="grid grid-cols-2 gap-3 p-5 md:grid-cols-3 lg:grid-cols-6">
              {preview.kpis.map((k) => (
                <div key={k.label} className="rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="text-[11px] text-slate-500">{k.label}</div><div className="text-lg font-bold text-slate-800">{k.value}</div></div>
              ))}
            </div>
            <div className="whitespace-pre-line px-5 pb-5 text-sm leading-relaxed text-slate-700">{preview.narrative}</div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <span className="text-[11px] text-slate-500">{preview.engine === 'ai-hook' ? 'Narrative from your AI engine' : 'Structured template (AI engine not connected)'} · generated {preview.generatedAt}</span>
              <div className="flex gap-2">
                <button type="button" className={btnGhost} onClick={() => void navigator.clipboard?.writeText(`${preview.title} — ${preview.scope} — ${preview.period}\n\n${preview.narrative}`)}>Copy text</button>
                <button type="button" className={btnGhost} onClick={() => void queueTest()}>Queue test email to matching recipients</button>
              </div>
            </div>
          </div>
        )}
      </Card>
      <SaveBar {...doc} onSave={() => void doc.save()} onDiscard={doc.discard} disabled={!canEdit} blockedReason={problems[0]} label="Save Report Scheduler" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 3 — Smart Alerts, WhatsApp & Email Notification Rules       */
/* ------------------------------------------------------------------ */

type AlertTypeId = 'deadline' | 'license' | 'chemical' | 'calendar' | 'cap';

const ALERT_TYPES: Array<{ id: AlertTypeId; label: string; short: string; blurb: string }> = [
  { id: 'deadline', label: 'Monthly Data Submission Deadline Reminder', short: 'Data deadline', blurb: 'Reminds unit teams before the monthly data-entry cut-off.' },
  { id: 'license', label: 'License & Certificate Expiry Alert', short: 'License / cert', blurb: 'Boiler, ETP, fire, environmental clearance and other certificates.' },
  { id: 'chemical', label: 'Chemical & SDS Expiry Alert', short: 'Chemical / SDS', blurb: 'Yellow warning and red critical thresholds for chemical & SDS validity.' },
  { id: 'calendar', label: 'Audit Date & Off-Day Calendar Sync', short: 'Audit calendar', blurb: 'Reminders before buyer / ISO / Higg audits, driven by the portal calendar.' },
  { id: 'cap', label: 'Buyer Data & CAP Closure / Submission Alert', short: 'CAP / buyer', blurb: 'Corrective Action Plan submission and closure deadlines.' },
];

interface AlertChannelRule { enabled: boolean; email: boolean; whatsapp: boolean; leadDays: number[] }
interface AlertContact { id: string; name: string; email: string; whatsapp: string; units: string[]; routes: Record<AlertTypeId, { email: boolean; whatsapp: boolean }> }
interface AlertConfig {
  sendTime: string;
  quietHours: { enabled: boolean; from: string; to: string };
  weeklyOffDays: number[];
  skipOnOffDays: boolean;
  offDayAction: 'skip' | 'previous' | 'next';
  monthlyDeadlineDay: number;
  rules: Record<AlertTypeId, AlertChannelRule>;
  chemical: { yellowDays: number; redDays: number };
  cap: { teams: string; submissionLeadDays: number[]; closureLeadDays: number[]; escalateAfterOverdueDays: number; notifyBuyerLead: boolean };
  contacts: AlertContact[];
}

const noRoutes = (): AlertContact['routes'] => ({
  deadline: { email: false, whatsapp: false }, license: { email: false, whatsapp: false }, chemical: { email: false, whatsapp: false },
  calendar: { email: false, whatsapp: false }, cap: { email: false, whatsapp: false },
});

const DEFAULT_ALERT_CONFIG: AlertConfig = {
  sendTime: '09:00',
  quietHours: { enabled: true, from: '20:00', to: '07:00' },
  weeklyOffDays: [5],
  skipOnOffDays: true,
  offDayAction: 'previous',
  monthlyDeadlineDay: 5,
  rules: {
    deadline: { enabled: true, email: true, whatsapp: true, leadDays: [5, 1] },
    license: { enabled: true, email: true, whatsapp: true, leadDays: [60, 30, 7] },
    chemical: { enabled: true, email: true, whatsapp: false, leadDays: [] },
    calendar: { enabled: true, email: true, whatsapp: true, leadDays: [14, 7, 1] },
    cap: { enabled: true, email: true, whatsapp: true, leadDays: [] },
  },
  chemical: { yellowDays: 60, redDays: 30 },
  cap: { teams: 'Compliance, EHS, Merchandising', submissionLeadDays: [7, 3, 1], closureLeadDays: [14, 7, 2], escalateAfterOverdueDays: 3, notifyBuyerLead: true },
  contacts: [],
};

/* ---- calendar helpers ---- */
interface CalEvent { id: string; title: string; start: Date; end: Date; kind: 'audit' | 'off' | 'other' }
const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function parseDay(raw: unknown): Date | null {
  if (typeof raw === 'string') {
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const t = Date.parse(raw);
    return Number.isNaN(t) ? null : startOfDay(new Date(t));
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return startOfDay(new Date(raw));
  return null;
}

function normalizeCalendarEvent(e: Record<string, any>, index: number): CalEvent | null {
  const start = parseDay(e.date ?? e.start ?? e.startDate ?? e.eventDate ?? e.from);
  if (!start) return null;
  const end = parseDay(e.endDate ?? e.end ?? e.to) ?? start;
  const title = String(e.title ?? e.name ?? e.event ?? e.description ?? 'Untitled event');
  const text = `${title} ${e.type ?? ''} ${e.category ?? ''} ${e.kind ?? ''}`.toLowerCase();
  const kind: CalEvent['kind'] = /holiday|off[\s-]?day|closed|weekend|eid|vacation/.test(text) ? 'off'
    : /audit|higg|iso|buyer|inspection|assessment|certification|sedex|bsci|wrap|lcp/.test(text) ? 'audit' : 'other';
  return { id: String(e.id ?? `${index}`), title, start, end: end < start ? start : end, kind };
}

function adjustFireDate(date: Date, offDays: Set<string>, weeklyOff: number[], action: 'skip' | 'previous' | 'next'): Date | null {
  const isOff = (d: Date) => offDays.has(dayKey(d)) || weeklyOff.includes(d.getDay());
  if (!isOff(date)) return date;
  if (action === 'skip') return null;
  const d = new Date(date);
  for (let i = 0; i < 14; i++) {
    d.setDate(d.getDate() + (action === 'previous' ? -1 : 1));
    if (!isOff(d)) return d;
  }
  return null;
}

function AlertsSection({ ctx }: { ctx: SectionCtx }) {
  const { restGet, restSet, restList, canEdit, units } = ctx;
  const doc = useSettingsDoc<AlertConfig>({
    docId: 'alert_routing', localKey: 'portal_alert_routing', defaults: DEFAULT_ALERT_CONFIG,
    restGet, restSet, module: 'Smart Alerts & Notification Rules',
    describe: (v) => `Alert rules saved: ${ALERT_TYPES.filter((t) => v.rules[t.id]?.enabled).length} alert type(s) on, ${v.contacts.length} routed contact(s)`,
  });
  const legacy = useSettingsDoc<AlertRules>({
    docId: 'alert_rules', localKey: 'alertRules', restGet, restSet, module: 'General Event Notifications',
    defaults: { licenseExpiryWarningDays: 90, criticalAlertDays: 30, monthlySubmissionDeadlineDay: 5, emailOnLock: true, emailOnFactorChange: true, emailOnMissingData: true, smsOnCritical: false, dailyDigest: false, weeklySummary: true },
  });
  const cfg = doc.value;
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [calState, setCalState] = useState<'loading' | 'ok' | 'empty' | 'error'>('loading');
  const [calError, setCalError] = useState('');

  const patch = (p: Partial<AlertConfig>) => doc.update((prev) => ({ ...prev, ...p }));
  const patchRule = (id: AlertTypeId, p: Partial<AlertChannelRule>) => doc.update((prev) => ({ ...prev, rules: { ...prev.rules, [id]: { ...prev.rules[id], ...p } } }));
  const patchContact = (id: string, p: Partial<AlertContact>) => doc.update((prev) => ({ ...prev, contacts: prev.contacts.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  const setRoute = (cid: string, type: AlertTypeId, ch: 'email' | 'whatsapp', v: boolean) =>
    doc.update((prev) => ({ ...prev, contacts: prev.contacts.map((c) => (c.id === cid ? { ...c, routes: { ...c.routes, [type]: { ...c.routes[type], [ch]: v } } } : c)) }));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let raw: any[] = [];
        if (restList) raw = await restList('portal_calendar_events');
        if (raw.length === 0) { const local = readLocal<any[]>('portal_calendar_events'); if (Array.isArray(local)) raw = local; }
        const list = raw.map((e, i) => normalizeCalendarEvent(e, i)).filter((e): e is CalEvent => e !== null);
        if (!cancelled) { setEvents(list); setCalState(list.length ? 'ok' : 'empty'); }
      } catch (e) {
        if (!cancelled) { setCalState('error'); setCalError(e instanceof Error ? e.message : String(e)); }
      }
    })();
    return () => { cancelled = true; };
  }, [restList]);

  const offSet = useMemo(() => {
    const s = new Set<string>();
    events.filter((e) => e.kind === 'off').forEach((e) => {
      const d = new Date(e.start);
      for (let i = 0; i < 31 && d <= e.end; i++) { s.add(dayKey(d)); d.setDate(d.getDate() + 1); }
    });
    return s;
  }, [events]);

  const schedule = useMemo(() => {
    const today = startOfDay(new Date());
    return events.filter((e) => e.kind === 'audit' && e.start >= today).sort((a, b) => a.start.getTime() - b.start.getTime()).slice(0, 5).map((ev) => ({
      ev,
      fires: [...cfg.rules.calendar.leadDays].sort((a, b) => b - a).map((lead) => {
        const raw = new Date(ev.start); raw.setDate(raw.getDate() - lead);
        const adj = cfg.skipOnOffDays ? adjustFireDate(raw, offSet, cfg.weeklyOffDays, cfg.offDayAction) : raw;
        return { lead, raw, adj, past: raw < today };
      }),
    }));
  }, [events, cfg.rules.calendar.leadDays, cfg.skipOnOffDays, cfg.offDayAction, cfg.weeklyOffDays, offSet]);

  const problems = useMemo(() => {
    const out: string[] = [];
    cfg.contacts.forEach((c, i) => {
      const wantsEmail = Object.values(c.routes).some((r) => r.email);
      const wantsWa = Object.values(c.routes).some((r) => r.whatsapp);
      if (wantsEmail && !isEmail(c.email)) out.push(`Contact #${i + 1}: valid email required for email routes`);
      if (wantsWa && !isPhone(c.whatsapp)) out.push(`Contact #${i + 1}: valid WhatsApp number (with country code, e.g. +8801…) required`);
    });
    if (cfg.chemical.redDays >= cfg.chemical.yellowDays) out.push('Chemical: red threshold must be fewer days than yellow');
    return out;
  }, [cfg.contacts, cfg.chemical]);

  const fmt = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
  const channelBlock = (id: AlertTypeId) => (
    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
      <label className="flex items-center gap-1.5"><input type="checkbox" disabled={!canEdit} checked={cfg.rules[id].email} onChange={(e) => patchRule(id, { email: e.target.checked })} /> ✉ Email</label>
      <label className="flex items-center gap-1.5"><input type="checkbox" disabled={!canEdit} checked={cfg.rules[id].whatsapp} onChange={(e) => patchRule(id, { whatsapp: e.target.checked })} /> 💬 WhatsApp</label>
    </div>
  );

  return (
    <div>
      <SectionHeader no={3} title="Smart Alerts, WhatsApp & Email Notification Rules" subtitle="Lead-time thresholds, channels and per-contact routing for every compliance alert." />

      <Card title="Global delivery rules" className="mb-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <label className="block"><span className="text-xs font-semibold text-slate-600">Daily send time</span><input type="time" disabled={!canEdit} value={cfg.sendTime} onChange={(e) => patch({ sendTime: e.target.value || '09:00' })} className={`${inputCls} mt-1`} /></label>
          <label className="block"><span className="text-xs font-semibold text-slate-600">Monthly submission deadline (day)</span><input type="number" min={1} max={28} disabled={!canEdit} value={cfg.monthlyDeadlineDay} onChange={(e) => patch({ monthlyDeadlineDay: Math.min(28, Math.max(1, readNumber(e.target.value, 5))) })} className={`${inputCls} mt-1`} /></label>
          <div className="md:col-span-2">
            <span className="text-xs font-semibold text-slate-600">Quiet hours (WhatsApp held until morning)</span>
            <div className="mt-1 flex items-center gap-2">
              <Toggle checked={cfg.quietHours.enabled} disabled={!canEdit} label="Quiet hours" onChange={(v) => patch({ quietHours: { ...cfg.quietHours, enabled: v } })} />
              <input type="time" disabled={!canEdit || !cfg.quietHours.enabled} value={cfg.quietHours.from} onChange={(e) => patch({ quietHours: { ...cfg.quietHours, from: e.target.value } })} className={`${inputCls} w-28`} />
              <span className="text-xs text-slate-500">to</span>
              <input type="time" disabled={!canEdit || !cfg.quietHours.enabled} value={cfg.quietHours.to} onChange={(e) => patch({ quietHours: { ...cfg.quietHours, to: e.target.value } })} className={`${inputCls} w-28`} />
            </div>
          </div>
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {ALERT_TYPES.map((t) => {
          const r = cfg.rules[t.id];
          return (
            <Card key={t.id} title={t.label} subtitle={t.blurb} right={<Toggle checked={r.enabled} disabled={!canEdit} label={`Enable ${t.short}`} onChange={(v) => patchRule(t.id, { enabled: v })} />} className={r.enabled ? '' : 'opacity-60'}>
              <div className="space-y-3">
                {channelBlock(t.id)}
                {t.id === 'deadline' && (<div><span className="text-xs font-semibold text-slate-600">Days before deadline (day {cfg.monthlyDeadlineDay} of each month)</span><div className="mt-1"><NumberListEditor values={r.leadDays} disabled={!canEdit} max={28} onChange={(v) => patchRule(t.id, { leadDays: v })} /></div></div>)}
                {t.id === 'license' && (<div><span className="text-xs font-semibold text-slate-600">Days before expiry</span><div className="mt-1"><NumberListEditor values={r.leadDays} disabled={!canEdit} onChange={(v) => patchRule(t.id, { leadDays: v })} /></div></div>)}
                {t.id === 'chemical' && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block"><span className="text-xs font-semibold text-amber-700">🟡 Yellow — warn within (days)</span><input type="number" min={1} disabled={!canEdit} value={cfg.chemical.yellowDays} onChange={(e) => patch({ chemical: { ...cfg.chemical, yellowDays: readNumber(e.target.value, 60) } })} className={`${inputCls} mt-1`} /></label>
                    <label className="block"><span className="text-xs font-semibold text-red-700">🔴 Red — critical within (days)</span><input type="number" min={0} disabled={!canEdit} value={cfg.chemical.redDays} onChange={(e) => patch({ chemical: { ...cfg.chemical, redDays: readNumber(e.target.value, 30) } })} className={`${inputCls} mt-1`} /></label>
                  </div>
                )}
                {t.id === 'calendar' && (
                  <>
                    <div><span className="text-xs font-semibold text-slate-600">Days before each audit</span><div className="mt-1"><NumberListEditor values={r.leadDays} disabled={!canEdit} onChange={(v) => patchRule(t.id, { leadDays: v })} /></div></div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                      <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-700">Skip alerts on factory off-days</span><Toggle checked={cfg.skipOnOffDays} disabled={!canEdit} label="Skip off-days" onChange={(v) => patch({ skipOnOffDays: v })} /></div>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <span>If a reminder lands on an off-day:</span>
                        <select disabled={!canEdit || !cfg.skipOnOffDays} value={cfg.offDayAction} onChange={(e) => patch({ offDayAction: e.target.value as AlertConfig['offDayAction'] })} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5">
                          <option value="previous">Send on previous working day</option><option value="next">Send on next working day</option><option value="skip">Skip it</option>
                        </select>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-600"><span>Weekly off-days:</span>
                        <ChipToggleGroup disabled={!canEdit} options={WEEKDAYS.map((d, i) => ({ id: String(i), label: d }))} selected={cfg.weeklyOffDays.map(String)} onChange={(next) => patch({ weeklyOffDays: next.map(Number).sort() })} />
                      </div>
                    </div>
                  </>
                )}
                {t.id === 'cap' && (
                  <>
                    <div><span className="text-xs font-semibold text-slate-600">Days before CAP submission</span><div className="mt-1"><NumberListEditor values={cfg.cap.submissionLeadDays} disabled={!canEdit} onChange={(v) => patch({ cap: { ...cfg.cap, submissionLeadDays: v } })} /></div></div>
                    <div><span className="text-xs font-semibold text-slate-600">Days before CAP closure</span><div className="mt-1"><NumberListEditor values={cfg.cap.closureLeadDays} disabled={!canEdit} onChange={(v) => patch({ cap: { ...cfg.cap, closureLeadDays: v } })} /></div></div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block"><span className="text-xs font-semibold text-slate-600">Responsible teams</span><input disabled={!canEdit} value={cfg.cap.teams} onChange={(e) => patch({ cap: { ...cfg.cap, teams: e.target.value } })} className={`${inputCls} mt-1`} /></label>
                      <label className="block"><span className="text-xs font-semibold text-slate-600">Escalate when overdue (days)</span><input type="number" min={0} disabled={!canEdit} value={cfg.cap.escalateAfterOverdueDays} onChange={(e) => patch({ cap: { ...cfg.cap, escalateAfterOverdueDays: readNumber(e.target.value, 3) } })} className={`${inputCls} mt-1`} /></label>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" disabled={!canEdit} checked={cfg.cap.notifyBuyerLead} onChange={(e) => patch({ cap: { ...cfg.cap, notifyBuyerLead: e.target.checked } })} /> Also notify buyer-facing lead</label>
                  </>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Card title="Live calendar sync" subtitle="Reads the portal Holiday / Off-Day & Audit Calendar (portal_calendar_events)." className="mb-4"
        right={calState === 'ok' ? <Badge tone="green">Connected · {events.filter((e) => e.kind === 'audit').length} audits · {events.filter((e) => e.kind === 'off').length} off-day entries</Badge> : calState === 'loading' ? <Badge tone="slate">Loading…</Badge> : calState === 'empty' ? <Badge tone="amber">Connected · no events found</Badge> : <Badge tone="red">Could not read calendar</Badge>}>
        {calState === 'error' && <p className="text-xs text-red-600">{calError}</p>}
        {calState === 'ok' && schedule.length === 0 && <p className="text-xs text-slate-500">No upcoming audit events found in the calendar.</p>}
        <div className="space-y-2">
          {schedule.map(({ ev, fires }) => (
            <div key={ev.id} className="rounded-xl border border-slate-100 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold text-slate-800">{ev.title}</span><Badge tone="blue">{fmt(ev.start)}</Badge></div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {fires.map((f) => (
                  <span key={f.lead} className={`rounded-full border px-2 py-0.5 text-[11px] ${f.past ? 'border-slate-200 bg-slate-50 text-slate-400 line-through' : f.adj === null ? 'border-red-200 bg-red-50 text-red-600' : f.adj.getTime() !== f.raw.getTime() ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
                    {f.lead}d before → {f.past ? 'already passed' : f.adj === null ? 'skipped (off-day)' : f.adj.getTime() !== f.raw.getTime() ? `moved to ${fmt(f.adj)}` : fmt(f.adj)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Notification routing table" subtitle="Choose which email / WhatsApp number receives which alert. Leave units on “All units” for group-wide recipients." className="mb-4"
        right={<button type="button" className={btnPrimary} disabled={!canEdit} onClick={() => doc.update((prev) => ({ ...prev, contacts: [...prev.contacts, { id: uid('ctc'), name: '', email: '', whatsapp: '', units: [], routes: noRoutes() }] }))}>+ Add Contact</button>}>
        {cfg.contacts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">No contacts yet. Add a contact, then tick ✉ / 💬 under each alert.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th className="py-2 pr-3">Contact</th><th className="pr-3">Email</th><th className="pr-3">WhatsApp</th><th className="pr-3">Units</th>{ALERT_TYPES.map((t) => <th key={t.id} className="px-2 text-center">{t.short}</th>)}<th /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {cfg.contacts.map((c) => {
                  const needsEmail = Object.values(c.routes).some((r) => r.email);
                  const needsWa = Object.values(c.routes).some((r) => r.whatsapp);
                  return (
                    <tr key={c.id}>
                      <td className="py-2 pr-3"><input disabled={!canEdit} value={c.name} placeholder="Name / role" onChange={(e) => patchContact(c.id, { name: e.target.value })} className={`${inputCls} min-w-[9rem]`} /></td>
                      <td className="pr-3"><input disabled={!canEdit} type="email" value={c.email} placeholder="name@company.com" onChange={(e) => patchContact(c.id, { email: e.target.value })} className={`${inputCls} min-w-[12rem] ${needsEmail && !isEmail(c.email) ? 'border-red-400' : ''}`} /></td>
                      <td className="pr-3"><input disabled={!canEdit} value={c.whatsapp} placeholder="+8801XXXXXXXXX" onChange={(e) => patchContact(c.id, { whatsapp: e.target.value })} className={`${inputCls} min-w-[10rem] ${needsWa && !isPhone(c.whatsapp) ? 'border-red-400' : ''}`} /></td>
                      <td className="pr-3"><UnitPicker units={units} selected={c.units} disabled={!canEdit} onChange={(next) => patchContact(c.id, { units: next })} /></td>
                      {ALERT_TYPES.map((t) => (
                        <td key={t.id} className="px-2 text-center">
                          <div className="inline-flex gap-1">
                            <button type="button" disabled={!canEdit} aria-pressed={c.routes[t.id].email} title="Email" onClick={() => setRoute(c.id, t.id, 'email', !c.routes[t.id].email)} className={`h-7 w-7 rounded-md border text-xs ${c.routes[t.id].email ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-400'}`}>✉</button>
                            <button type="button" disabled={!canEdit} aria-pressed={c.routes[t.id].whatsapp} title="WhatsApp" onClick={() => setRoute(c.id, t.id, 'whatsapp', !c.routes[t.id].whatsapp)} className={`h-7 w-7 rounded-md border text-xs ${c.routes[t.id].whatsapp ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-400'}`}>💬</button>
                          </div>
                        </td>
                      ))}
                      <td><button type="button" className={btnDanger} disabled={!canEdit} onClick={() => doc.update((prev) => ({ ...prev, contacts: prev.contacts.filter((x) => x.id !== c.id) }))}>Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-500">WhatsApp numbers must include the country code. WhatsApp delivery requires an approved WhatsApp Business template on your sending backend.</p>
      </Card>
      <SaveBar {...doc} onSave={() => void doc.save()} onDiscard={doc.discard} disabled={!canEdit} blockedReason={problems[0]} label="Save Alert Rules" />

      <Card title="General event notifications (existing rules)" subtitle="Original portal switches — still saved as ‘alertRules’." className="mt-6">
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {([['licenseExpiryWarningDays', 'License expiry warning (days)', 0], ['criticalAlertDays', 'Critical alert (days)', 0], ['monthlySubmissionDeadlineDay', 'Monthly submission deadline (day)', 1]] as Array<[keyof AlertRules, string, number]>).map(([key, label, min]) => (
            <label key={key} className="block"><span className="text-xs font-semibold text-slate-600">{label}</span>
              <input type="number" min={min} max={key === 'monthlySubmissionDeadlineDay' ? 28 : undefined} disabled={!canEdit} value={Number(legacy.value[key])} onChange={(e) => legacy.update((p) => ({ ...p, [key]: Math.max(min, readNumber(e.target.value, min)) }))} className={`${inputCls} mt-1`} /></label>
          ))}
        </div>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
          {([['emailOnLock', 'Email when a unit is locked'], ['emailOnFactorChange', 'Email when emission factors change'], ['emailOnMissingData', 'Email on missing monthly data'], ['smsOnCritical', 'SMS for critical alerts'], ['dailyDigest', 'Daily email digest'], ['weeklySummary', 'Weekly summary report']] as Array<[keyof AlertRules, string]>).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between px-4 py-3"><span className="text-sm text-slate-700">{label}</span><Toggle checked={Boolean(legacy.value[key])} disabled={!canEdit} label={label} onChange={(v) => legacy.update((p) => ({ ...p, [key]: v }))} /></div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-end gap-3">
          {legacy.error && <span className="mr-auto text-xs text-red-600">{legacy.error}</span>}
          {legacy.savedAt && !legacy.dirty && <span className="text-xs text-emerald-700">✓ Saved at {legacy.savedAt}</span>}
          <button type="button" className={btnPrimary} disabled={!canEdit || !legacy.dirty || legacy.saving} onClick={() => void legacy.save()}>Save General Rules</button>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 4 — Dashboard Live Hero News Ticker & Insight Banner        */
/* ------------------------------------------------------------------ */

type TickerSourceId = 'energy' | 'production' | 'ghg' | 'water' | 'waste' | 'chemical' | 'compliance' | 'process_electricity';

const TICKER_SOURCES: Array<{ id: TickerSourceId; label: string; icon: string; thresholdLabel: string; unit: string; sample: (u: string, v: number) => string }> = [
  { id: 'energy', label: 'Energy', icon: '⚡', thresholdLabel: 'Flag change ≥', unit: '%', sample: (u, v) => `${u}: Energy intensity decreased ${v}% this month` },
  { id: 'process_electricity', label: 'Process-Wise Electricity', icon: '🔌', thresholdLabel: 'Flag change ≥', unit: '%', sample: (u, v) => `${u}: process electricity is ${v}% below its saved target` },
  { id: 'production', label: 'Production', icon: '🏭', thresholdLabel: 'Flag change ≥', unit: '%', sample: (u, v) => `${u}: Production reached 1.41M pcs (+${v}% vs last month)` },
  { id: 'ghg', label: 'GHG', icon: '🌍', thresholdLabel: 'Flag change ≥', unit: '%', sample: (u, v) => `${u}: GHG emissions down ${v}% vs. baseline` },
  { id: 'water', label: 'Water', icon: '💧', thresholdLabel: 'Flag change ≥', unit: '%', sample: (u, v) => `${u}: Water consumption per unit improved ${v}%` },
  { id: 'waste', label: 'Waste', icon: '♻️', thresholdLabel: 'Flag change ≥', unit: '%', sample: (u, v) => `${u}: Waste diversion up ${v}% this quarter` },
  { id: 'chemical', label: 'Chemical', icon: '🧪', thresholdLabel: 'Warn within', unit: 'days', sample: (u, v) => `Alert: ${u} chemical SDS expiring in ${v} days` },
  { id: 'compliance', label: 'Compliance Deadlines', icon: '📅', thresholdLabel: 'Look ahead', unit: 'days', sample: (_u, v) => `Alert: Boiler License expiring in ${v} days` },
];

interface TickerConfig {
  enabled: boolean;
  mode: 'scroll' | 'rotate';
  speedSeconds: number;
  rotateSeconds: number;
  pauseOnHover: boolean;
  maxItems: number;
  refreshMinutes: number;
  severityColors: boolean;
  units: string[];
  sources: Record<TickerSourceId, { enabled: boolean; threshold: number }>;
  customMessages: string[];
}

const DEFAULT_TICKER: TickerConfig = {
  enabled: true, mode: 'scroll', speedSeconds: 45, rotateSeconds: 6, pauseOnHover: true, maxItems: 12, refreshMinutes: 15, severityColors: true, units: [],
  sources: {
    energy: { enabled: true, threshold: 3 }, production: { enabled: true, threshold: 5 }, ghg: { enabled: true, threshold: 3 }, water: { enabled: true, threshold: 5 },
    waste: { enabled: true, threshold: 5 }, chemical: { enabled: true, threshold: 30 }, compliance: { enabled: true, threshold: 30 },
    process_electricity: { enabled: true, threshold: 5 },
  },
  customMessages: [],
};

function TickerSection({ ctx }: { ctx: SectionCtx }) {
  const { restGet, restSet, canEdit, units } = ctx;
  const doc = useSettingsDoc<TickerConfig>({
    docId: 'hero_ticker', localKey: 'portal_hero_ticker', defaults: DEFAULT_TICKER, restGet, restSet, module: 'Dashboard Hero Ticker',
    describe: (v) => `Hero ticker saved: ${TICKER_SOURCES.filter((s) => v.sources[s.id]?.enabled).length} source(s), mode ${v.mode}`,
    afterSave: () => window.dispatchEvent(new Event('portal-hero-ticker-changed')),
  });
  const cfg = doc.value;
  const [custom, setCustom] = useState('');
  const [idx, setIdx] = useState(0);
  const patch = (p: Partial<TickerConfig>) => doc.update((prev) => ({ ...prev, ...p }));
  const patchSource = (id: TickerSourceId, p: Partial<{ enabled: boolean; threshold: number }>) => doc.update((prev) => ({ ...prev, sources: { ...prev.sources, [id]: { ...prev.sources[id], ...p } } }));

  const items = useMemo(() => {
    const pool = cfg.units.length ? cfg.units : units.slice(0, 3);
    const out: Array<{ text: string; tone: 'good' | 'warn' | 'info' }> = [];
    TICKER_SOURCES.filter((s) => cfg.sources[s.id].enabled).forEach((s, i) => {
      const u = pool[i % Math.max(1, pool.length)] || 'GROUP';
      const warn = s.id === 'chemical' || s.id === 'compliance';
      out.push({ text: s.sample(u, s.id === 'compliance' ? Math.min(18, cfg.sources[s.id].threshold) : cfg.sources[s.id].threshold + 1.2), tone: warn ? 'warn' : 'good' });
    });
    cfg.customMessages.forEach((m) => out.push({ text: m, tone: 'info' }));
    return out.slice(0, cfg.maxItems);
  }, [cfg, units]);

  useEffect(() => {
    if (cfg.mode !== 'rotate' || items.length < 2) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % items.length), Math.max(2, cfg.rotateSeconds) * 1000);
    return () => window.clearInterval(t);
  }, [cfg.mode, cfg.rotateSeconds, items.length]);

  const toneCls = (t: 'good' | 'warn' | 'info') => (!cfg.severityColors ? 'text-white' : t === 'good' ? 'text-emerald-200' : t === 'warn' ? 'text-amber-200' : 'text-sky-200');

  return (
    <div>
      <SectionHeader no={4} title="Dashboard Live Hero News Ticker & Insight Banner" subtitle="Control the live insight ticker shown beneath the Dashboard header." />
      <style>{'@keyframes sp-marquee{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}'}</style>

      <Card title="Live preview" className="mb-4" right={<div className="flex items-center gap-2 text-xs font-semibold text-slate-600">Ticker on <Toggle checked={cfg.enabled} disabled={!canEdit} label="Enable ticker" onChange={(v) => patch({ enabled: v })} /></div>}>
        <div className={`overflow-hidden rounded-xl bg-gradient-to-r from-slate-900 via-emerald-900 to-slate-900 px-4 py-3 text-sm font-medium shadow-inner ${cfg.enabled ? '' : 'opacity-40'}`}>
          {items.length === 0 ? <span className="text-slate-300">No insight sources enabled.</span> : cfg.mode === 'scroll' ? (
            <div className="group flex w-max whitespace-nowrap" style={{ animation: `sp-marquee ${Math.max(10, cfg.speedSeconds)}s linear infinite` }}
              onMouseEnter={(e) => { if (cfg.pauseOnHover) e.currentTarget.style.animationPlayState = 'paused'; }} onMouseLeave={(e) => { e.currentTarget.style.animationPlayState = 'running'; }}>
              {[...items, ...items].map((it, i) => <span key={i} className={`mr-10 ${toneCls(it.tone)}`}>● {it.text}</span>)}
            </div>
          ) : <div className={toneCls(items[idx % items.length].tone)}>● {items[idx % items.length].text}</div>}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Preview uses sample values. The Dashboard fills in real figures from live unit data, using the thresholds below.</p>
      </Card>

      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Insight sources & thresholds" subtitle="Only changes at or above the threshold produce a ticker line.">
          <div className="space-y-2">
            {TICKER_SOURCES.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><span>{s.icon}</span>{s.label}</div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <span>{s.thresholdLabel}</span>
                  <input type="number" min={0} disabled={!canEdit || !cfg.sources[s.id].enabled} value={cfg.sources[s.id].threshold} onChange={(e) => patchSource(s.id, { threshold: Math.max(0, readNumber(e.target.value, 0)) })} className={`${inputCls} w-20 py-1`} />
                  <span>{s.unit}</span>
                  <Toggle checked={cfg.sources[s.id].enabled} disabled={!canEdit} label={`Enable ${s.label}`} onChange={(v) => patchSource(s.id, { enabled: v })} />
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Display behaviour">
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="text-xs font-semibold text-slate-600">Mode</span><select disabled={!canEdit} value={cfg.mode} onChange={(e) => patch({ mode: e.target.value as TickerConfig['mode'] })} className={`${inputCls} mt-1`}><option value="scroll">Continuous scroll</option><option value="rotate">Rotate one at a time</option></select></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">{cfg.mode === 'scroll' ? 'Loop duration (sec)' : 'Seconds per item'}</span><input type="number" min={2} disabled={!canEdit} value={cfg.mode === 'scroll' ? cfg.speedSeconds : cfg.rotateSeconds} onChange={(e) => patch(cfg.mode === 'scroll' ? { speedSeconds: Math.max(10, readNumber(e.target.value, 45)) } : { rotateSeconds: Math.max(2, readNumber(e.target.value, 6)) })} className={`${inputCls} mt-1`} /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Max items</span><input type="number" min={1} max={30} disabled={!canEdit} value={cfg.maxItems} onChange={(e) => patch({ maxItems: Math.min(30, Math.max(1, readNumber(e.target.value, 12))) })} className={`${inputCls} mt-1`} /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Refresh every (min)</span><input type="number" min={1} disabled={!canEdit} value={cfg.refreshMinutes} onChange={(e) => patch({ refreshMinutes: Math.max(1, readNumber(e.target.value, 15)) })} className={`${inputCls} mt-1`} /></label>
          </div>
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between text-sm text-slate-700">Pause on hover <Toggle checked={cfg.pauseOnHover} disabled={!canEdit} label="Pause on hover" onChange={(v) => patch({ pauseOnHover: v })} /></div>
            <div className="flex items-center justify-between text-sm text-slate-700">Severity colours <Toggle checked={cfg.severityColors} disabled={!canEdit} label="Severity colours" onChange={(v) => patch({ severityColors: v })} /></div>
            <div className="flex items-center justify-between text-sm text-slate-700">Units included <UnitPicker units={units} selected={cfg.units} disabled={!canEdit} onChange={(n) => patch({ units: n })} /></div>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <span className="text-xs font-semibold text-slate-600">Custom announcements</span>
            <div className="mt-1 flex gap-2">
              <input disabled={!canEdit} value={custom} placeholder="e.g. Higg FEM verification visit on 12 Jan" onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && custom.trim()) { patch({ customMessages: [...cfg.customMessages, custom.trim()] }); setCustom(''); } }} className={inputCls} />
              <button type="button" className={btnGhost} disabled={!canEdit || !custom.trim()} onClick={() => { patch({ customMessages: [...cfg.customMessages, custom.trim()] }); setCustom(''); }}>Add</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {cfg.customMessages.map((m, i) => <span key={`${m}-${i}`} className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs text-sky-800">{m}<button type="button" disabled={!canEdit} aria-label="Remove message" onClick={() => patch({ customMessages: cfg.customMessages.filter((_, x) => x !== i) })}>×</button></span>)}
            </div>
          </div>
        </Card>
      </div>
      <SaveBar {...doc} onSave={() => void doc.save()} onDiscard={doc.discard} disabled={!canEdit} label="Save Ticker Settings" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 5 — Bulk Operations & Data Entry Protection                 */
/* ------------------------------------------------------------------ */

interface BulkSectionProps {
  canEdit: boolean;
  assignedModules: string[];
  bulkEnabled: boolean;
  requireEdit: boolean;
  busy: boolean;
  error: string;
  onBulk: (v: boolean) => void;
  onRequireEdit: (v: boolean) => void;
}

function BulkSection({ canEdit, assignedModules, bulkEnabled, requireEdit, busy, error, onBulk, onRequireEdit }: BulkSectionProps) {
  const cards: Array<{ title: string; desc: string; on: boolean; onChange: (v: boolean) => void; onText: string; offText: string; danger: boolean }> = [
    {
      title: 'Enable Bulk Column / Row Copy, Paste & Delete', desc: 'Lets users in Edit mode select a row or column and copy, paste or clear many cells at once.',
      on: bulkEnabled, onChange: onBulk, onText: 'ON — multi-cell operations allowed', offText: 'OFF (default) — single-cell paste and single-box entry only', danger: false,
    },
    {
      title: 'Require Edit Button Unlock on All Modules', desc: 'Data-entry grids stay read-only until the user presses Edit. Prevents accidental changes.',
      on: requireEdit, onChange: onRequireEdit, onText: 'ON (default) — Edit button must be pressed first', offText: 'OFF — grids are editable immediately (not recommended)', danger: true,
    },
  ];
  return (
    <div>
      <SectionHeader no={5} title="Bulk Operations & Data Entry Protection" subtitle="Guard rails that prevent accidental mass edits and unintended changes." />
      {!canEdit && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">These protections are view-only for your assigned modules.</p>}
      {!canEdit && <p className="mb-4 -mt-2 text-[11px] text-slate-500">Module scope: {assignedModules.length ? assignedModules.map(id => id.replace(/_/g, ' ')).join(', ') : 'No modules assigned'}.</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {cards.map((c) => (
          <Card key={c.title} className={c.on ? 'ring-1 ring-emerald-200' : ''}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-800">{c.title}</h3>
                <p className="mt-1 text-xs text-slate-500">{c.desc}</p>
                <div className="mt-3"><Badge tone={c.on ? 'green' : c.danger ? 'red' : 'slate'}>{c.on ? c.onText : c.offText}</Badge></div>
              </div>
              <Toggle checked={c.on} disabled={!canEdit || busy} label={c.title} onChange={c.onChange} />
            </div>
          </Card>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 text-xs font-semibold text-red-600">{error}</p>}
      <p className="mt-4 text-xs text-slate-500">Saved to this browser and to portal settings in Firestore; every module picks the change up immediately.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 6 — Emission Factors & Unit Conversion Standards            */
/* ------------------------------------------------------------------ */

type FactorKey = keyof FactorSet;
const FACTOR_GROUPS: Array<{ title: string; note: string; fields: Array<{ key: FactorKey; label: string; unit: string; step: string }> }> = [
  { title: 'Grid Electricity', note: 'Location-based grid factor', fields: [{ key: 'gridElecKgCo2PerKwh', label: 'Grid Electricity', unit: 'kg CO₂e/kWh', step: '0.0001' }] },
  { title: 'Natural Gas', note: 'Emission factor & net calorific value', fields: [
    { key: 'ngKgCo2PerM3', label: 'Emission factor', unit: 'kg CO₂e/m³', step: '0.0001' },
    { key: 'ngMjPerM3', label: 'Energy content', unit: 'MJ/m³', step: '0.01' },
    { key: 'ngKwhPerM3', label: 'Energy content', unit: 'kWh/m³', step: '0.01' }] },
  { title: 'Diesel', note: 'Emission factor & net calorific value', fields: [
    { key: 'dieselKgCo2PerLiter', label: 'Emission factor', unit: 'kg CO₂e/L', step: '0.0001' },
    { key: 'dieselMjPerLiter', label: 'Energy content', unit: 'MJ/L', step: '0.01' }] },
  { title: 'Other Fuels', note: 'CNG & petrol / octane', fields: [
    { key: 'cngKgCo2PerM3', label: 'CNG', unit: 'kg CO₂e/m³', step: '0.0001' },
    { key: 'petrolKgCo2PerLiter', label: 'Octane / Petrol', unit: 'kg CO₂e/L', step: '0.0001' }] },
  { title: 'Water & Waste', note: 'Indicative defaults — set to your adopted source (DEFRA, IPCC, national)', fields: [
    { key: 'waterSupplyKgCo2PerM3', label: 'Water supply', unit: 'kg CO₂e/m³', step: '0.001' },
    { key: 'wastewaterKgCo2PerM3', label: 'Wastewater treatment', unit: 'kg CO₂e/m³', step: '0.001' },
    { key: 'wasteLandfillKgCo2PerTon', label: 'Waste to landfill', unit: 'kg CO₂e/t', step: '0.1' },
    { key: 'wasteRecycledKgCo2PerTon', label: 'Waste recycled', unit: 'kg CO₂e/t', step: '0.1' },
    { key: 'wasteIncinerationKgCo2PerTon', label: 'Waste incinerated', unit: 'kg CO₂e/t', step: '0.1' }] },
  { title: 'Refrigerant GWP (IPCC)', note: 'Global warming potential per kg', fields: [
    { key: 'r22Gwp', label: 'R-22', unit: 'GWP', step: '1' }, { key: 'r134aGwp', label: 'R-134a', unit: 'GWP', step: '1' },
    { key: 'r410aGwp', label: 'R-410A', unit: 'GWP', step: '1' }, { key: 'r404aGwp', label: 'R-404A', unit: 'GWP', step: '1' },
    { key: 'r32Gwp', label: 'R-32', unit: 'GWP', step: '1' }] },
];

function FactorsSection({ ctx }: { ctx: SectionCtx }) {
  const { restGet, restSet, isSuper, isAdmin } = ctx;
  const canEdit = isSuper || isAdmin;
  const [year, setYear] = useState<number>(2025);
  const [editing, setEditing] = useState(false);
  const [publishLive, setPublishLive] = useState(false);
  const [extraYears, setExtraYears] = useState<number[]>([]);
  const [notice, setNotice] = useState('');

  const doc = useSettingsDoc<Record<string, FactorSet>>({
    docId: 'factors_by_year', localKey: 'sustainability_factors_by_year', defaults: {}, restGet, restSet, module: 'Emission Factors',
    describe: () => `Emission factors saved for ${year}${publishLive ? ' (published as live portal default)' : ''}`,
    afterSave: (v) => {
      if (!publishLive) return;
      const f = { ...DEFAULT_FACTORS, ...(v[String(year)] || {}) };
      const live = { grid_electricity: f.gridElecKgCo2PerKwh, natural_gas: f.ngKgCo2PerM3, diesel: f.dieselKgCo2PerLiter, petrol_octane: f.petrolKgCo2PerLiter, cng: f.cngKgCo2PerM3 };
      const ncv = { grid_electricity: 3.6, natural_gas: f.ngMjPerM3, diesel: f.dieselMjPerLiter, petrol_octane: 32, cng: f.ngMjPerM3 };
      writeLocal(`ncv_factors_${year}`, ncv);
      if (restSet) {
        void Promise.resolve(restSet('settings', 'emission_factors', live)).catch((e: unknown) => console.error('Live emission-factor publish failed', e));
        void Promise.resolve(restSet('settings', 'ncv_factors', { [String(year)]: ncv })).catch((e: unknown) => console.error('Live NCV publish failed', e));
      }
    },
  });
  const register = useSettingsDoc<{ factors: EmissionFactor[] }>({
    docId: `emission_register_${year}`, localKey: `emission_register_${year}`, defaults: { factors: BASE_FACTORS }, restGet, restSet, module: 'Emission Factor Register',
    describe: () => `Extended fuel & refrigerant register saved for ${year}`,
    afterSave: (v) => writeLocal(`emissionFactors:${year}`, v.factors),
  });

  const years = useMemo(() => uniq([...YEARS, ...Object.keys(doc.value).map(Number).filter((n) => Number.isFinite(n)), ...extraYears, year]).sort((a, b) => a - b), [doc.value, extraYears, year]);
  const current: FactorSet = { ...DEFAULT_FACTORS, ...(doc.value[String(year)] || {}) };
  const setField = (key: FactorKey, raw: string) => doc.update((prev) => ({ ...prev, [String(year)]: { ...DEFAULT_FACTORS, ...(prev[String(year)] || {}), [key]: Math.max(0, readNumber(raw, 0)) } }));
  const setReg = (id: string, p: Partial<EmissionFactor>) => register.update((prev) => ({ factors: prev.factors.map((f) => (f.id === id ? { ...f, ...p } : f)) }));

  const lockedMsg = !editing ? 'Locked — press Edit to change values.' : '';
  const startEdit = () => { setEditing(true); setNotice(''); };
  const cancelEdit = () => { doc.discard(); register.discard(); setEditing(false); };
  const saveAll = async () => {
    const results = await Promise.all([doc.dirty ? doc.save() : Promise.resolve(true), register.dirty ? register.save() : Promise.resolve(true)]);
    if (results.every(Boolean)) { setEditing(false); setNotice(`✓ Factors saved and locked for ${year}`); }
  };
  const anyDirty = doc.dirty || register.dirty;
  const anyError = doc.error || register.error;
  const addYear = () => {
    const next = Math.max(...years) + 1;
    setExtraYears((p) => [...p, next]);
    doc.update((prev) => ({ ...prev, [String(next)]: { ...DEFAULT_FACTORS, ...(prev[String(year)] || {}) } }));
    setYear(next);
    setEditing(true);
  };

  return (
    <div>
      <SectionHeader no={6} title="Emission Factors & Unit Conversion Standards" subtitle="Year-wise grid, fuel, water, waste and refrigerant factors — protected by Edit / Save lock." />
      {!canEdit && <p className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600">Only Admin can change this</p>}
      <Card className="mb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block"><span className="text-xs font-semibold text-slate-600">Year</span>
              <select disabled={editing} value={year} onChange={(e) => { setYear(Number(e.target.value)); setNotice(''); }} className={`${inputCls} mt-1 w-28`}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
            <button type="button" className={btnGhost} disabled={!canEdit || editing} onClick={addYear}>+ Add Year</button>
            {editing ? <Badge tone="amber">✏️ Editing {year}</Badge> : <Badge tone="slate">🔒 Locked</Badge>}
          </div>
          <div className="flex gap-2">
            {!editing ? <button type="button" className={btnPrimary} disabled={!canEdit} onClick={startEdit}>✏️ Edit</button> : (<>
              <button type="button" className={btnGhost} onClick={cancelEdit}>Cancel</button>
              <button type="button" className={btnPrimary} disabled={!anyDirty || doc.saving || register.saving} onClick={() => void saveAll()}>💾 Save &amp; Lock</button></>)}
          </div>
        </div>
        {editing && <label className="mt-3 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={publishLive} onChange={(e) => setPublishLive(e.target.checked)} /> Also publish {year} grid / fuel factors as the portal’s live default (settings/emission_factors &amp; NCV)</label>}
        {notice && <p role="status" className="mt-3 text-xs font-semibold text-emerald-700">{notice}</p>}
        {anyError && <p role="alert" className="mt-3 text-xs font-semibold text-red-600">{anyError}</p>}
        {lockedMsg && <p className="mt-3 text-[11px] text-slate-500">{lockedMsg}</p>}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {FACTOR_GROUPS.map((g) => (
          <Card key={g.title} title={g.title} subtitle={g.note}>
            <div className="space-y-3">
              {g.fields.map((f) => (
                <label key={f.key} className="block"><span className="text-xs font-medium text-slate-600">{f.label}</span>
                  <div className="mt-1 flex items-center gap-2">
                    <input type="number" step={f.step} min={0} disabled={!editing || !canEdit} value={current[f.key] ?? 0} onChange={(e) => setField(f.key, e.target.value)} className={inputCls} />
                    <span className="w-24 shrink-0 text-[11px] text-slate-500">{f.unit}</span>
                  </div></label>
              ))}
            </div>
          </Card>
        ))}
      </div>

      <details className="mt-4 rounded-2xl border border-white/70 bg-white/80 p-5 shadow-sm backdrop-blur">
        <summary className="cursor-pointer text-sm font-bold text-slate-800">Extended fuel &amp; refrigerant register ({year})</summary>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2 text-left">Factor</th><th className="px-3 py-2 text-left">Unit</th><th className="px-3 py-2 text-right">kg CO₂e / unit</th><th className="px-3 py-2 text-right">MJ / unit</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {register.value.factors.map((f) => (
                <tr key={f.id}>
                  <td className="px-3 py-2">{f.custom ? <input disabled={!editing} value={f.name} onChange={(e) => setReg(f.id, { name: e.target.value })} className={inputCls} /> : <span className="font-medium text-slate-700">{f.name}</span>}</td>
                  <td className="px-3 py-2">{f.custom ? <input disabled={!editing} value={f.unit} onChange={(e) => setReg(f.id, { unit: e.target.value })} className={`${inputCls} w-24`} /> : <span className="text-slate-500">{f.unit}</span>}</td>
                  <td className="px-3 py-2 text-right"><input type="number" step="0.01" min={0} disabled={!editing || !canEdit} value={f.kgCO2ePerUnit} onChange={(e) => setReg(f.id, { kgCO2ePerUnit: Math.max(0, readNumber(e.target.value, 0)) })} className={`${inputCls} w-28 text-right`} /></td>
                  <td className="px-3 py-2 text-right"><input type="number" step="0.01" min={0} disabled={!editing || !canEdit} value={f.mjPerUnit} onChange={(e) => setReg(f.id, { mjPerUnit: Math.max(0, readNumber(e.target.value, 0)) })} className={`${inputCls} w-28 text-right`} /></td>
                  <td className="px-3 py-2 text-right">{f.custom && <button type="button" disabled={!editing} className="text-xs font-semibold text-red-600 disabled:opacity-40" onClick={() => register.update((prev) => ({ factors: prev.factors.filter((x) => x.id !== f.id) }))}>Remove</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className={`${btnGhost} mt-3`} disabled={!editing || !canEdit} onClick={() => register.update((prev) => ({ factors: [...prev.factors, { id: `custom-${Date.now()}`, name: 'New Custom Factor', unit: 'unit', kgCO2ePerUnit: 0, mjPerUnit: 0, custom: true }] }))}>+ Add Custom Factor</button>
      </details>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 7 — Theme, Branding & White-Label Appearance                */
/* ------------------------------------------------------------------ */

interface BrandingConfig {
  groupName: string;
  sbtiBaselineYear: number;
  tagline: string;
  hidePoweredBy: boolean;
  pdfHeader: { enabled: boolean; showLogo: boolean; showGroupName: boolean; showUnit: boolean; showReportTitle: boolean };
  pdfFooter: { enabled: boolean; showPageNumbers: boolean; showGeneratedAt: boolean; showConfidentiality: boolean; confidentialityText: string; showSignatories: boolean };
}

const DEFAULT_BRANDING: BrandingConfig = {
  groupName: 'Epyllion Group', sbtiBaselineYear: 2022, tagline: '', hidePoweredBy: false,
  pdfHeader: { enabled: true, showLogo: true, showGroupName: true, showUnit: true, showReportTitle: true },
  pdfFooter: { enabled: true, showPageNumbers: true, showGeneratedAt: true, showConfidentiality: true, confidentialityText: 'Confidential — for internal and buyer disclosure use only', showSignatories: true },
};

function BrandAssetsManager({ canEdit, userRole }: { canEdit: boolean; userRole?: string }) {
  const directoryEntries = useMemo(() => extractUnitEntries(UNIT_DIRECTORY as unknown), []);
  const [brandLogo, setBrandLogo] = useState<string>(() => loadBrandLogo());
  const [logoNotice, setLogoNotice] = useState<string>('');
  const [unitConfig, setUnitConfig] = useState<UnitSignatoriesConfig>(() => loadUnitSignatories());
  const [customUnits, setCustomUnits] = useState<string[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<string>(() => {
    const entries = extractUnitEntries(UNIT_DIRECTORY as unknown);
    return entries.length > 0 ? entries[0].code : UNITS[0];
  });
  const [unitDraft, setUnitDraft] = useState<UnitSignatoryRecord>(() => {
    const entries = extractUnitEntries(UNIT_DIRECTORY as unknown);
    const first = entries.length > 0 ? entries[0].code : UNITS[0];
    const cfg = loadUnitSignatories();
    return cfg[first] ? normalizeUnitRecord(cfg[first]) : emptyUnitRecord();
  });
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const draftProfiles = profilesForRecord(unitDraft);
  const selectedProfile = draftProfiles.find(profile => profile.id === selectedProfileId) || draftProfiles[0];
  useEffect(() => {
    if (!draftProfiles.some(profile => profile.id === selectedProfileId)) setSelectedProfileId(draftProfiles[0]?.id || '');
  }, [draftProfiles, selectedProfileId]);
  const [addingCustomUnit, setAddingCustomUnit] = useState<boolean>(false);
  const [customUnitInput, setCustomUnitInput] = useState<string>('');
  const [customUnitError, setCustomUnitError] = useState<string>('');
  const [unitSaved, setUnitSaved] = useState<string>('');
  const [unitSaveError, setUnitSaveError] = useState<string>('');
  useEffect(() => {
    if (!logoNotice) return;
    const t = setTimeout(() => setLogoNotice(''), 3000);
    return () => clearTimeout(t);
  }, [logoNotice]);

  useEffect(() => {
    if (!unitSaved) return;
    const t = setTimeout(() => setUnitSaved(''), 3500);
    return () => clearTimeout(t);
  }, [unitSaved]);
  // ---- Group Logo handlers ----
  const handleLogoChange = (dataUrl: string): void => {
    if (!dataUrl) {
      handleResetLogo();
      return;
    }
    try {
      localStorage.setItem(LOGO_STORAGE_KEY, dataUrl);
      setBrandLogo(dataUrl);
      setLogoNotice('✓ Group logo saved');
    } catch (e) {
      setLogoNotice('Could not save the logo. Browser storage may be full.');
    }
  };

  const handleResetLogo = (): void => {
    try {
      localStorage.removeItem(LOGO_STORAGE_KEY);
    } catch (e) {
      console.error('Failed to reset logo', e);
    }
    setBrandLogo(DEFAULT_LOGO_URL);
    setLogoNotice('✓ Logo reset to default');
  };

  // ---- Unit stamp & signatory handlers ----
  const unitOptions = useMemo<Array<{ code: string; name: string }>>(() => {
    const list = [...directoryEntries];
    const known = new Set(list.map((e) => e.code));
    [...customUnits, ...Object.keys(unitConfig)].forEach((code) => {
      if (!known.has(code)) {
        known.add(code);
        list.push({ code, name: 'Custom unit' });
      }
    });
    return list;
  }, [directoryEntries, customUnits, unitConfig]);

  const configuredUnits = useMemo<Array<{ code: string; name: string; record: UnitSignatoryRecord }>>(() => {
    return Object.keys(unitConfig)
      .filter((code) => isUnitConfigured(unitConfig[code]))
      .map((code) => {
        const match = unitOptions.find((o) => o.code === code);
        return { code, name: match ? match.name : '', record: unitConfig[code] };
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [unitConfig, unitOptions]);

  const selectUnit = (code: string): void => {
    setSelectedUnit(code);
    const next = unitConfig[code] ? normalizeUnitRecord(unitConfig[code]) : emptyUnitRecord();
    setUnitDraft(next);
    setSelectedProfileId(profilesForRecord(next)[0]?.id || '');
    setUnitSaved('');
    setUnitSaveError('');
  };

  const handleUnitSelectChange = (value: string): void => {
    if (value === CUSTOM_UNIT_OPTION) {
      setAddingCustomUnit(true);
      setCustomUnitInput('');
      setCustomUnitError('');
      return;
    }
    setAddingCustomUnit(false);
    setCustomUnitError('');
    selectUnit(value);
  };

  const handleConfirmCustomUnit = (): void => {
    const code = customUnitInput.trim().toUpperCase();
    if (!code) {
      setCustomUnitError('Enter a unit code.');
      return;
    }
    if (!/^[A-Z0-9][A-Z0-9 _-]{0,29}$/.test(code)) {
      setCustomUnitError('Use letters, numbers, spaces, hyphens or underscores (max 30 characters).');
      return;
    }
    const exists = unitOptions.some((o) => o.code.toUpperCase() === code);
    if (!exists) {
      setCustomUnits((prev) => [...prev, code]);
    }
    const resolved = unitOptions.find((o) => o.code.toUpperCase() === code)?.code ?? code;
    setAddingCustomUnit(false);
    setCustomUnitError('');
    setCustomUnitInput('');
    selectUnit(resolved);
  };

  const updateProfileSignatory = (
    field: 'preparedBy' | 'checkedBy' | 'approvedBy',
    next: SignatoryInfo
  ): void => {
    setUnitDraft((prev) => ({
      ...prev,
      profiles: profilesForRecord(prev).map(profile => profile.id === selectedProfileId ? { ...profile, [field]: next } : profile),
    }));
    setUnitSaved('');
  };

  const updateProfileName = (name: string): void => {
    setUnitDraft(prev => ({
      ...prev,
      profiles: profilesForRecord(prev).map(profile => profile.id === selectedProfileId ? { ...profile, name } : profile),
    }));
    setUnitSaved('');
  };

  const addDepartmentProfile = (): void => {
    const profile = emptyDepartmentProfile('New Department');
    setUnitDraft(prev => ({ ...prev, profiles: [...profilesForRecord(prev), profile] }));
    setSelectedProfileId(profile.id);
    setUnitSaved('');
  };

  const removeDepartmentProfile = (): void => {
    if (draftProfiles.length <= 1 || !selectedProfile) return;
    const remaining = draftProfiles.filter(profile => profile.id !== selectedProfile.id);
    setUnitDraft(prev => ({ ...prev, profiles: remaining }));
    setSelectedProfileId(remaining[0]?.id || '');
    setUnitSaved('');
  };

  const handleSaveUnitConfig = (): void => {
    if (!selectedUnit || !selectedProfile) return;
    const nextConfig: UnitSignatoriesConfig = {
      ...unitConfig,
      [selectedUnit]: {
        stampUrl: unitDraft.stampUrl,
        profiles: draftProfiles.map(profile => ({
          ...profile,
          name: profile.name.trim(),
          preparedBy: { ...profile.preparedBy, name: profile.preparedBy.name.trim(), designation: profile.preparedBy.designation.trim() },
          checkedBy: { ...profile.checkedBy, name: profile.checkedBy.name.trim(), designation: profile.checkedBy.designation.trim() },
          approvedBy: { ...profile.approvedBy, name: profile.approvedBy.name.trim(), designation: profile.approvedBy.designation.trim() },
        })),
        preparedBy: selectedProfile.preparedBy,
        checkedBy: selectedProfile.checkedBy,
        approvedBy: selectedProfile.approvedBy,
      },
    };
    try {
      localStorage.setItem(SIGNATORIES_STORAGE_KEY, JSON.stringify(nextConfig));
      setUnitConfig(nextConfig);
      setUnitSaveError('');
      setUnitSaved(`✓ ${draftProfiles.length} signatory profile(s) saved for ${selectedUnit}`);
    } catch (e) {
      setUnitSaveError('Could not save. Browser storage may be full — try smaller images.');
    }
  };

  const handleRemoveUnitConfig = (code: string): void => {
    const nextConfig: UnitSignatoriesConfig = { ...unitConfig };
    delete nextConfig[code];
    try {
      localStorage.setItem(SIGNATORIES_STORAGE_KEY, JSON.stringify(nextConfig));
      setUnitConfig(nextConfig);
      if (code === selectedUnit) {
        const empty = emptyUnitRecord();
        setUnitDraft(empty);
        setSelectedProfileId(profilesForRecord(empty)[0]?.id || '');
      }
      setUnitSaveError('');
      setUnitSaved(`✓ Configuration removed for ${code}`);
    } catch (e) {
      setUnitSaveError('Could not update browser storage.');
    }
  };

  return (
          <div className="space-y-0">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-slate-800">
                Group Logo, Unit Stamp Seal &amp; Digital Signature Manager
              </h2>
              <p className="text-sm text-slate-500">
                Set one logo for the whole group, then add a stamp and signatories for each unit. Everything here is applied to Excel and PDF reports automatically.
              </p>
            </div>

            {/* Part 1: Common Group Logo */}
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm mb-6">
              <h3 className="text-sm font-bold text-slate-800 mb-3 border-b border-slate-100 pb-2">
                Epyllion Group Logo (all units &amp; reports)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <ImageUploadField
                    label="Group Logo (PNG or JPG)"
                    value={brandLogo === DEFAULT_LOGO_URL ? '' : brandLogo}
                    onChange={handleLogoChange}
                    disabled={!canEdit}
                    maxWidth={300}
                    previewHeightClass="h-28"
                    hint="Auto-compressed to a maximum width of 300px."
                  />
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={handleResetLogo}
                      hidden={!canEdit}
                      disabled={brandLogo === DEFAULT_LOGO_URL}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Reset to Default Logo
                    </button>
                    {logoNotice && (
                      <span
                        role="status"
                        className={
                          'ml-3 text-xs font-medium ' +
                          (logoNotice.startsWith('✓') ? 'text-emerald-700' : 'text-red-600')
                        }
                      >
                        {logoNotice}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <span className="text-xs font-medium text-slate-600">Live preview</span>
                  <div className="mt-1 rounded-md border border-emerald-200 bg-emerald-50 p-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-16 w-32 items-center justify-center rounded border border-slate-200 bg-white p-1">
                        <img
                          src={brandLogo}
                          alt="Epyllion Group Logo preview"
                          className="max-h-full max-w-full object-contain"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
                          }}
                          onLoad={(e) => {
                            (e.currentTarget as HTMLImageElement).style.visibility = 'visible';
                          }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-emerald-800">
                        {brandLogo === DEFAULT_LOGO_URL ? 'Default logo in use' : 'Custom logo in use'}
                      </span>
                    </div>
                    <p className="mt-3 text-xs text-emerald-800">
                      This common Group Logo will automatically appear on the TOP-LEFT of all Excel &amp; PDF reports across all units.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Part 2: Unit-wise Stamp Seal & Signatory Manager */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Unit-wise Stamp Seal &amp; Signatories</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Choose a unit, upload its stamp, and add the people who prepare, check and approve its reports.
                  </p>
                </div>
                <label className="block md:w-72">
                  <span className="text-xs font-medium text-slate-600">Unit</span>
                  <select
                    value={addingCustomUnit ? CUSTOM_UNIT_OPTION : selectedUnit}
                    onChange={(e) => handleUnitSelectChange(e.target.value)}
                    disabled={!canEdit}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {unitOptions.map((u) => (
                      <option key={u.code} value={u.code}>
                        {u.name ? `${u.code} — ${u.name}` : u.code}
                        {isUnitConfigured(unitConfig[u.code]) ? '  ✓' : ''}
                      </option>
                    ))}
                    <option value={CUSTOM_UNIT_OPTION}>+ Add Custom Unit Code</option>
                  </select>
                </label>
              </div>

              {addingCustomUnit && (
                <div className="mb-4 rounded-md border border-dashed border-emerald-400 bg-white p-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-600">New unit code</span>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={customUnitInput}
                        onChange={(e) => {
                          setCustomUnitInput(e.target.value);
                          setCustomUnitError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleConfirmCustomUnit();
                          }
                        }}
                        disabled={!canEdit}
                        placeholder="e.g. EXWL"
                        className="w-48 rounded border border-slate-300 px-2 py-1.5 text-sm uppercase focus:outline-none focus:border-emerald-500 disabled:bg-slate-50"
                      />
                      <button
                        type="button"
                        onClick={handleConfirmCustomUnit}
                        hidden={!canEdit}
                        className="px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Add unit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingCustomUnit(false);
                          setCustomUnitError('');
                        }}
                        className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </label>
                  {customUnitError && <p className="mt-1 text-xs text-red-600">{customUnitError}</p>}
                </div>
              )}

              {!addingCustomUnit && selectedUnit && (
                <>
                  <div className="mb-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                    <h4 className="text-sm font-bold text-slate-800 mb-3 border-b border-slate-100 pb-2">
                      Company Stamp / Seal — {selectedUnit}
                    </h4>
                    <div className="max-w-xs">
                      <ImageUploadField
                        label="Stamp image (transparent PNG or JPG)"
                        value={unitDraft.stampUrl}
                        onChange={(url) => {
                          setUnitDraft((prev) => ({ ...prev, stampUrl: url }));
                          setUnitSaved('');
                        }}
                        disabled={!canEdit}
                        maxWidth={300}
                        previewHeightClass="h-32"
                        hint="Auto-compressed to a maximum width of 300px. PNG keeps transparency."
                      />
                    </div>
                  </div>

                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <label className="block min-w-64 flex-1">
                      <span className="text-xs font-medium text-slate-600">Department signatory profile</span>
                      <select value={selectedProfile.id} disabled={!canEdit} onChange={(e) => setSelectedProfileId(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500">
                        {draftProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name || 'Unnamed Department'}</option>)}
                      </select>
                    </label>
                    <label className="block min-w-64 flex-1">
                      <span className="text-xs font-medium text-slate-600">Profile name</span>
                      <input disabled={!canEdit} value={selectedProfile.name} onChange={(e) => updateProfileName(e.target.value)}
                        placeholder="Environment & Sustainability" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
                    </label>
                    <button type="button" className="px-3 py-1.5 text-xs font-semibold rounded-md border border-emerald-300 text-emerald-700 hover:bg-emerald-50" disabled={!canEdit} onClick={addDepartmentProfile}>+ Add Department Signatory Profile</button>
                    <button type="button" className="px-3 py-1.5 text-xs font-semibold rounded-md border border-red-200 text-red-600 hover:bg-red-50" disabled={!canEdit || draftProfiles.length <= 1} onClick={removeDepartmentProfile}>Remove Profile</button>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
                    <SignatoryEditor
                      title="Prepared By"
                      value={selectedProfile.preparedBy}
                      onChange={(next) => updateProfileSignatory('preparedBy', next)}
                      disabled={!canEdit}
                    />
                    <SignatoryEditor
                      title="Checked By"
                      value={selectedProfile.checkedBy}
                      onChange={(next) => updateProfileSignatory('checkedBy', next)}
                      disabled={!canEdit}
                    />
                    <SignatoryEditor
                      title="Approved By"
                      value={selectedProfile.approvedBy}
                      onChange={(next) => updateProfileSignatory('approvedBy', next)}
                      disabled={!canEdit}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3">
                    {unitSaved && (
                      <span
                        role="status"
                        className="text-sm text-emerald-800 font-medium bg-emerald-100 border border-emerald-200 px-3 py-1 rounded-full"
                      >
                        {unitSaved}
                      </span>
                    )}
                    {unitSaveError && <span className="text-sm text-red-600">{unitSaveError}</span>}
                    <button
                      type="button"
                      onClick={handleSaveUnitConfig}
                      hidden={!canEdit}
                      className="px-5 py-2 text-sm font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                    >
                      Save Unit Stamp &amp; Signatures
                    </button>
                  </div>
                  {!canEdit && (
                    <p className="mt-2 text-xs text-amber-600 text-right">
                      Your role ({userRole}) can view but not edit stamps and signatures.
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Summary of configured units */}
            <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
                <h3 className="text-sm font-bold text-slate-800">Configured units</h3>
                <span className="text-xs text-slate-500">
                  {configuredUnits.length} of {unitOptions.length} units set up
                </span>
              </div>
              {configuredUnits.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No unit has a stamp or signatory yet. Pick a unit above and save its details to see it here.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {configuredUnits.map(({ code, name, record }) => {
                    const people: Array<{ label: string; info: SignatoryInfo }> = [
                      { label: 'Prepared', info: record.preparedBy },
                      { label: 'Checked', info: record.checkedBy },
                      { label: 'Approved', info: record.approvedBy },
                    ];
                    return (
                      <li key={code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-slate-200 bg-white">
                            {record.stampUrl ? (
                              <img src={record.stampUrl} alt={`${code} stamp`} className="max-h-full max-w-full object-contain" />
                            ) : (
                              <span className="text-[10px] text-slate-400">No stamp</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-800">
                              {code}
                              {name && <span className="ml-2 text-xs font-normal text-slate-500">{name}</span>}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              {people.map((p) => {
                                const done = Boolean(p.info.name.trim() || p.info.signatureUrl);
                                return (
                                  <span
                                    key={p.label}
                                    className={
                                      'text-xs px-2 py-0.5 rounded-full border ' +
                                      (done
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                        : 'bg-slate-50 border-slate-200 text-slate-400')
                                    }
                                  >
                                    {p.label}
                                    {p.info.name.trim() ? `: ${p.info.name.trim()}` : done ? '' : ': not set'}
                                    {p.info.signatureUrl ? ' ✍' : ''}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAddingCustomUnit(false);
                              selectUnit(code);
                            }}
                            hidden={!canEdit}
                            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-emerald-500 text-emerald-700 hover:bg-emerald-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveUnitConfig(code)}
                            hidden={!canEdit}
                            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
  );
}

function BrandingSection({ ctx, currentThemeId, onThemeChange }: { ctx: SectionCtx; currentThemeId: string; onThemeChange: (t: any) => void }) {
  const { restGet, restSet, canEdit, userRole } = ctx;
  const doc = useSettingsDoc<BrandingConfig>({
    docId: 'branding', localKey: 'portal_branding', defaults: DEFAULT_BRANDING, restGet, restSet, module: 'Theme & Branding',
    describe: (v) => `Branding saved: group “${v.groupName}”, SBTi baseline ${v.sbtiBaselineYear}`,
    afterSave: (v) => {
      try { localStorage.setItem('corporate_group_name', v.groupName); localStorage.setItem('sbti_baseline_year', String(v.sbtiBaselineYear)); } catch (e) { console.error(e); }
      window.dispatchEvent(new Event('portal-branding-changed'));
    },
  });
  const cfg = doc.value;
  const patch = (p: Partial<BrandingConfig>) => doc.update((prev) => ({ ...prev, ...p }));
  const header: Array<[keyof BrandingConfig['pdfHeader'], string]> = [['enabled', 'Show PDF header'], ['showLogo', 'Group logo (top-left)'], ['showGroupName', 'Group name'], ['showUnit', 'Unit name'], ['showReportTitle', 'Report title']];
  const footer: Array<[keyof Omit<BrandingConfig['pdfFooter'], 'confidentialityText'>, string]> = [['enabled', 'Show PDF footer'], ['showPageNumbers', 'Page numbers'], ['showGeneratedAt', 'Generated date & time'], ['showConfidentiality', 'Confidentiality line'], ['showSignatories', 'Prepared / Checked / Approved block']];
  return (
    <div>
      <SectionHeader no={7} title="Theme, Branding & White-Label Appearance" subtitle="Accent themes, group identity, SBTi baseline and report header / footer branding." />
      <Card title="Accent theme presets" subtitle="Click a theme to apply it instantly." className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {THEMES.map((t) => {
            const selected = currentThemeId === t.id;
            return (
              <button key={t.id} type="button" onClick={() => onThemeChange(t.id)} className={`rounded-xl border p-3 text-left transition hover:shadow-md ${selected ? 'border-emerald-600 bg-white ring-2 ring-emerald-300' : 'border-slate-200 bg-white'}`}>
                <div className="mb-2 flex items-center justify-between"><div className="flex gap-1.5"><span className="h-5 w-5 rounded-full border border-white shadow" style={{ backgroundColor: t.previewPrimary }} /><span className="h-5 w-5 rounded-full border border-white shadow" style={{ backgroundColor: t.previewSecondary }} />{t.previewTertiary && <span className="h-5 w-5 rounded-full border border-slate-300 shadow" style={{ backgroundColor: t.previewTertiary }} />}</div>{selected && <Badge tone="green">Active</Badge>}</div>
                <div className="text-sm font-semibold text-slate-800">{t.name}</div><div className="mt-0.5 text-[11px] text-slate-500">{t.description}</div>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Corporate identity">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block"><span className="text-xs font-semibold text-slate-600">Corporate Group Name</span><input disabled={!canEdit} value={cfg.groupName} onChange={(e) => patch({ groupName: e.target.value })} className={`${inputCls} mt-1`} /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">SBTi Baseline Year</span>
              <select disabled={!canEdit} value={cfg.sbtiBaselineYear} onChange={(e) => patch({ sbtiBaselineYear: Number(e.target.value) })} className={`${inputCls} mt-1`}>{[2018, 2019, 2020, 2021, 2022, 2023, 2024].map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
            <label className="block sm:col-span-2"><span className="text-xs font-semibold text-slate-600">Tagline (optional, shown on reports)</span><input disabled={!canEdit} value={cfg.tagline} onChange={(e) => patch({ tagline: e.target.value })} className={`${inputCls} mt-1`} /></label>
          </div>
          <div className="mt-4 flex items-center justify-between text-sm text-slate-700">Hide “powered by” credit (white-label) <Toggle checked={cfg.hidePoweredBy} disabled={!canEdit} label="White-label" onChange={(v) => patch({ hidePoweredBy: v })} /></div>
        </Card>
        <Card title="PDF header & footer branding">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">{header.map(([k, l]) => <div key={k} className="flex items-center justify-between text-sm text-slate-700">{l}<Toggle checked={cfg.pdfHeader[k]} disabled={!canEdit} label={l} onChange={(v) => patch({ pdfHeader: { ...cfg.pdfHeader, [k]: v } })} /></div>)}</div>
            <div className="space-y-2">{footer.map(([k, l]) => <div key={k} className="flex items-center justify-between text-sm text-slate-700">{l}<Toggle checked={cfg.pdfFooter[k]} disabled={!canEdit} label={l} onChange={(v) => patch({ pdfFooter: { ...cfg.pdfFooter, [k]: v } })} /></div>)}</div>
          </div>
          <label className="mt-4 block"><span className="text-xs font-semibold text-slate-600">Confidentiality text</span><input disabled={!canEdit || !cfg.pdfFooter.showConfidentiality} value={cfg.pdfFooter.confidentialityText} onChange={(e) => patch({ pdfFooter: { ...cfg.pdfFooter, confidentialityText: e.target.value } })} className={`${inputCls} mt-1`} /></label>
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white text-[10px] text-slate-500">
            {cfg.pdfHeader.enabled && <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2">{cfg.pdfHeader.showLogo ? <span className="font-bold text-emerald-700">[LOGO]</span> : <span />}<span>{[cfg.pdfHeader.showGroupName && cfg.groupName, cfg.pdfHeader.showUnit && 'EKWL', cfg.pdfHeader.showReportTitle && 'Energy Report 2026'].filter(Boolean).join(' · ')}</span></div>}
            <div className="px-3 py-6 text-center text-slate-300">report body</div>
            {cfg.pdfFooter.enabled && <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-2"><span>{cfg.pdfFooter.showConfidentiality ? cfg.pdfFooter.confidentialityText : ''}</span><span>{[cfg.pdfFooter.showGeneratedAt && 'Generated 03 Dec 2026', cfg.pdfFooter.showPageNumbers && 'Page 1 of 1'].filter(Boolean).join(' · ')}</span></div>}
          </div>
        </Card>
      </div>
      <SaveBar {...doc} onSave={() => void doc.save()} onDiscard={doc.discard} disabled={!canEdit} label="Save Branding" />
      <Card title="Group logo, unit stamps & signatories" subtitle="Logo and per-unit stamp / signatures are applied to all Excel and PDF reports." className="mt-6"><BrandAssetsManager canEdit={canEdit} userRole={userRole} /></Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section 8 — Activity Log (Live Audit Trail)                          */
/* ------------------------------------------------------------------ */

type ActivityView = 'online' | 'logins' | 'changes';
type LogEntry = Record<string, any>;
const ONLINE_WINDOW_MS = 90000;

function parseDevice(ua: unknown): string {
  const s = String(ua || '');
  if (!s) return '—';
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : 'Browser';
  const os = /Windows/.test(s) ? 'Windows' : /Android/.test(s) ? 'Android' : /iPhone|iPad|iOS/.test(s) ? 'iOS' : /Mac OS X/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : 'Unknown OS';
  return `${browser} · ${os}${/Mobile/.test(s) ? ' (mobile)' : ''}`;
}

const entryTime = (e: LogEntry): string => String(e.timestamp || e.lastSeenAt || '');
const fmtTime = (v: unknown): string => { const t = v ? new Date(String(v)) : null; return t && !Number.isNaN(t.getTime()) ? t.toLocaleString() : '—'; };
const isOnline = (e: LogEntry): boolean => e.action === 'Login' && e.status === 'Active' && Date.now() - new Date(e.lastSeenAt || e.timestamp).getTime() <= ONLINE_WINDOW_MS;

function ActivitySection({ ctx }: { ctx: SectionCtx }) {
  const { restList, isSuper } = ctx;
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<ActivityView>('online');
  const [search, setSearch] = useState('');
  const [unit, setUnit] = useState('');
  const [user, setUser] = useState('');
  const [role, setRole] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    let local: LogEntry[] = [];
    try { const p = readLocal<LogEntry[]>('portal_activity_logs'); if (Array.isArray(p)) local = p; } catch (e) { console.error(e); }
    try {
      if (!restList) throw new Error('Activity log cloud access is unavailable.');
      const cloud = await restList('portal_activity_logs');
      const merged = new Map<string, LogEntry>();
      [...local, ...cloud].forEach((entry, i) => {
        const key = String(entry.id || entry.eventId || `${entry.timestamp}-${i}`);
        const prev = merged.get(key);
        // keep the freshest copy of a session (heartbeat) record
        if (!prev || String(entry.lastSeenAt || entry.timestamp || '') >= String(prev.lastSeenAt || prev.timestamp || '')) merged.set(key, entry);
      });
      const next = [...merged.values()].sort((a, b) => entryTime(b).localeCompare(entryTime(a)));
      setLogs(next);
      writeLocal('portal_activity_logs', next.slice(0, 5000));
    } catch (e) {
      setLogs(local);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [restList]);

  useEffect(() => {
    if (!isSuper) return;
    void load();
    const t = window.setInterval(() => { void load(); setTick((n) => n + 1); }, 15000);
    return () => window.clearInterval(t);
  }, [isSuper, load]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const u = user.toLowerCase();
    return logs.filter((e) => {
      const who = `${e.userName || ''} ${e.userEmail || ''}`.toLowerCase();
      const day = entryTime(e).slice(0, 10);
      const isLogin = e.action === 'Login';
      if (view === 'logins' && !isLogin) return false;
      if (view === 'changes' && isLogin) return false;
      return (!unit || e.unit === unit) && (!role || e.role === role) && (!u || who.includes(u)) && (!action || e.action === action)
        && (!from || day >= from) && (!to || day <= to)
        && (!q || `${who} ${e.unit || ''} ${e.module || ''} ${e.summary || ''} ${e.role || ''}`.toLowerCase().includes(q));
    });
  }, [logs, view, search, unit, user, role, action, from, to]);

  const online = useMemo(() => {
    const byUser = new Map<string, LogEntry>();
    logs.filter(isOnline).forEach((e) => { const k = String(e.userEmail || e.userName); const p = byUser.get(k); if (!p || entryTime(e) > entryTime(p)) byUser.set(k, e); });
    return [...byUser.values()];
  }, [logs]);

  const unitOptions = useMemo(() => uniq(logs.map((e) => String(e.unit || '')).filter(Boolean)).sort(), [logs]);
  const roleOptions = useMemo(() => uniq(logs.map((e) => String(e.role || '')).filter(Boolean)).sort(), [logs]);
  const actionOptions = useMemo(() => uniq(logs.map((e) => String(e.action || '')).filter(Boolean)).sort(), [logs]);

  const columns = view === 'changes'
    ? ['When', 'Who', 'Role', 'Unit', 'Module', 'Year', 'What changed', 'Action']
    : ['Time', 'User', 'Role', 'Unit', 'Device', 'Status'];
  const rowOf = (e: LogEntry): string[] => view === 'changes'
    ? [fmtTime(e.timestamp), `${e.userName || '—'} ${e.userEmail ? `<${e.userEmail}>` : ''}`.trim(), e.role || '—', e.unit || '—', e.module || '—', e.year || '—', e.summary || '—', e.action || '—']
    : [fmtTime(e.timestamp), `${e.userName || '—'} ${e.userEmail ? `<${e.userEmail}>` : ''}`.trim(), e.role || '—', e.unit || '—', parseDevice(e.device), isOnline(e) ? 'Online' : e.status === 'Active' ? 'Inactive (heartbeat expired)' : e.status || '—'];

  const exportExcel = () => {
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table border="1"><thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${filtered.map((e) => `<tr>${rowOf(e).map((c) => `<td>${esc(String(c))}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
    const url = URL.createObjectURL(new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `portal_${view === 'changes' ? 'data_modification_trail' : 'login_history'}_${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const exportCsv = () => {
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [columns, ...filtered.map(rowOf)].map((r) => r.map(q).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'portal_activity_log.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  if (!isSuper) {
    return (<div><SectionHeader no={8} title="Activity Log" subtitle="Live audit trail." /><p className="rounded-xl border border-red-200 bg-red-50 px-4 py-6 text-center text-sm font-semibold text-red-700">🔒 This section is restricted.</p></div>);
  }

  const views: Array<{ id: ActivityView; label: string }> = [{ id: 'online', label: `🟢 Active Users (${online.length})` }, { id: 'logins', label: 'Login History' }, { id: 'changes', label: 'Data Modification Trail' }];
  const sel = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs';

  return (
    <div>
      <style>{'@media print{body *{visibility:hidden!important}#sp-activity-print,#sp-activity-print *{visibility:visible!important}#sp-activity-print{position:absolute;left:0;top:0;width:100%}.sp-no-print{display:none!important}}'}</style>
      <SectionHeader no={8} title="Activity Log (Live Audit Trail)" subtitle="Who is online, who logged in from where, and who changed which data. Refreshes every 15 seconds." />
      <div className="sp-no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-white/70 bg-white/80 p-1 shadow-sm backdrop-blur">
          {views.map((v) => <button key={v.id} type="button" onClick={() => setView(v.id)} className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${view === v.id ? 'bg-emerald-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>{v.label}</button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnGhost} disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : '↻ Refresh'}</button>
          {view !== 'online' && <><button type="button" className={btnPrimary} onClick={exportExcel}>Export Excel</button><button type="button" className={btnGhost} onClick={exportCsv}>CSV</button></>}
          <button type="button" className={btnGhost} onClick={() => window.print()}>🖨 Print</button>
        </div>
      </div>

      {view !== 'online' && (
        <div className="sp-no-print mb-4 grid grid-cols-1 gap-3 rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur sm:grid-cols-2 lg:grid-cols-4">
          <input aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user, module, change…" className={sel} />
          <input aria-label="Filter by user" value={user} onChange={(e) => setUser(e.target.value)} placeholder="Filter by user / email" className={sel} />
          <select aria-label="Filter by unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={sel}><option value="">All units</option>{unitOptions.map((u) => <option key={u}>{u}</option>)}</select>
          <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)} className={sel}><option value="">All roles</option>{roleOptions.map((r) => <option key={r}>{r}</option>)}</select>
          {view === 'changes' && <select aria-label="Filter by action" value={action} onChange={(e) => setAction(e.target.value)} className={sel}><option value="">All actions</option>{actionOptions.filter((a) => a !== 'Login').map((a) => <option key={a}>{a}</option>)}</select>}
          <label className="flex items-center gap-2 text-xs text-slate-600">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${sel} min-w-0 flex-1`} /></label>
          <label className="flex items-center gap-2 text-xs text-slate-600">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${sel} min-w-0 flex-1`} /></label>
        </div>
      )}
      {error && <p role="alert" className="sp-no-print mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{error} — showing locally cached events.</p>}

      <div id="sp-activity-print" className="overflow-hidden rounded-2xl border border-white/70 bg-white/90 shadow-sm backdrop-blur">
        {view === 'online' ? (
          <div className="p-4">
            <div className="mb-3 text-xs text-slate-500">A user is shown as online if their session heartbeat arrived in the last 90 seconds.</div>
            {online.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No users are online right now.</p> : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {online.map((e) => (
                  <div key={String(e.id)} className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-500" />
                    <div className="min-w-0 text-xs">
                      <div className="truncate text-sm font-semibold text-slate-800">{e.userName || '—'}</div>
                      <div className="truncate text-slate-500">{e.userEmail || '—'}</div>
                      <div className="mt-1 text-slate-600">{e.role || '—'} · {e.unit || 'All units'}</div>
                      <div className="text-slate-500">{parseDevice(e.device)}</div>
                      <div className="text-[11px] text-slate-400">Signed in {fmtTime(e.timestamp)} · last seen {fmtTime(e.lastSeenAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">{filtered.length} event(s)</div>
            <table className="w-full text-xs">
              <thead className="bg-emerald-50 text-emerald-900"><tr>{columns.map((c) => <th key={c} className="px-3 py-2 text-left font-semibold">{c}</th>)}</tr></thead>
              <tbody>
                {loading && logs.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-slate-500">Loading…</td></tr>}
                {!loading && filtered.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-slate-500">No matching events.</td></tr>}
                {filtered.slice(0, 500).map((e, i) => (
                  <tr key={String(e.id || e.eventId || `${e.timestamp}-${i}`)} className={i % 2 ? 'bg-slate-50/60' : 'bg-white'}>
                    {rowOf(e).map((c, ci) => <td key={ci} className={`px-3 py-2 align-top ${ci === rowOf(e).length - 1 && c === 'Online' ? 'font-semibold text-emerald-700' : ''} ${view === 'changes' && ci === 6 ? 'max-w-md' : ''}`}>{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > 500 && <p className="px-4 py-2 text-[11px] text-slate-500">Showing the latest 500 of {filtered.length}. Narrow the filters or export to see all.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* HR Employee Field Visibility & Privacy Control (SUPER_ADMIN)        */
/* ------------------------------------------------------------------ */

function HrPrivacySection({ ctx }: { ctx: SectionCtx }) {
  const { restGet, restSet, isSuper } = ctx;
  const [vis, setVis] = useState<HrFieldVisibility>(() => readLocalHrFieldVisibility());
  const [busy, setBusy] = useState<HrFieldKey | ''>('');
  const [note, setNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);

  useEffect(() => {
    if (!isSuper || !restGet) return;
    let cancelled = false;
    (async () => {
      try {
        const doc = await Promise.resolve(restGet(HR_FIELD_VISIBILITY_PATH));
        if (cancelled || !doc) return;
        const next = normalizeHrFieldVisibility(doc);
        setVis(next);
        writeLocalHrFieldVisibility(next);
      } catch (e) {
        console.error('Failed to load the HR field visibility from Firestore.', e);
      }
    })();
    return () => { cancelled = true; };
  }, [isSuper, restGet]);

  if (!isSuper) {
    return (<div><SectionHeader no={9} title="HR Employee Field Visibility & Privacy Control" subtitle="Super Admin only." /><p className="rounded-xl border border-red-200 bg-red-50 px-4 py-6 text-center text-sm font-semibold text-red-700">🔒 This section is restricted.</p></div>);
  }

  // Every switch applies instantly: device copy first (re-renders Total Manpower at once), then Firestore.
  const flip = async (key: HrFieldKey, show: boolean) => {
    const next = { ...vis, [key]: show };
    const label = HR_FIELD_META.find((m) => m.key === key)?.label || key;
    setVis(next);
    setBusy(key);
    setNote(null);
    const localOk = writeLocalHrFieldVisibility(next);
    try {
      if (!restSet) throw new Error('Cloud storage is unavailable.');
      await Promise.resolve(restSet(HR_FIELD_VISIBILITY_COLLECTION, HR_FIELD_VISIBILITY_DOC, { ...next, updatedAt: nowIso(), updatedBy: userLabel(ctx) }));
      setNote({ tone: 'ok', text: `${label} is now ${show ? 'shown' : 'hidden'} in Total Manpower.` });
      void logSettingsActivity(restSet, 'HR Employee Field Visibility', `${label} set to ${show ? 'Show' : 'Hide'}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setNote({ tone: 'warn', text: `${label} is now ${show ? 'shown' : 'hidden'} on this browser, but the cloud save failed: ${msg}${localOk ? '' : ' (device copy also failed)'}` });
    } finally {
      setBusy('');
    }
  };
  const reset = async () => {
    setVis({ ...DEFAULT_HR_FIELD_VISIBILITY });
    writeLocalHrFieldVisibility({ ...DEFAULT_HR_FIELD_VISIBILITY });
    try {
      if (!restSet) throw new Error('Cloud storage is unavailable.');
      await Promise.resolve(restSet(HR_FIELD_VISIBILITY_COLLECTION, HR_FIELD_VISIBILITY_DOC, { ...DEFAULT_HR_FIELD_VISIBILITY, updatedAt: nowIso(), updatedBy: userLabel(ctx) }));
      setNote({ tone: 'ok', text: 'Restored the default privacy settings.' });
    } catch (e) {
      setNote({ tone: 'warn', text: `Defaults restored on this browser, but the cloud save failed: ${e instanceof Error ? e.message : String(e)}` });
    }
  };

  return (
    <div>
      <SectionHeader no={9} title="HR Employee Field Visibility & Privacy Control" subtitle="Choose which employee fields appear in Total Manpower. Hidden fields stay stored — they are simply not shown or exported." />
      <Card title="HR Employee Field Visibility & Privacy Control" subtitle="Applies to the Employee Profile Dossier, the Directory columns and the Export Columns list for every user."
        right={<button type="button" className={btnGhost} onClick={() => void reset()}>Restore defaults</button>}>
        <ul className="divide-y divide-slate-100">
          {HR_FIELD_META.map((m) => (
            <li key={m.key} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">{m.label} {m.sensitive && <span className="ml-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">Sensitive</span>}</p>
                <p className="text-xs text-slate-500">{m.hint}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={`w-12 text-right text-xs font-bold ${vis[m.key] ? 'text-emerald-700' : 'text-slate-500'}`}>{vis[m.key] ? 'Show' : 'Hide'}</span>
                <Toggle checked={vis[m.key]} disabled={busy === m.key} label={`${m.label}: ${vis[m.key] ? 'Show' : 'Hide'}`} onChange={(v) => void flip(m.key, v)} />
              </div>
            </li>
          ))}
        </ul>
        {note && <p role="status" className={`mt-3 rounded-lg border px-3 py-2 text-xs ${note.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>{note.text}</p>}
        <p className="mt-3 text-[11px] text-slate-400">Saved to Firestore ({HR_FIELD_VISIBILITY_PATH}) and this browser (hr_field_visibility_config).</p>
      </Card>
    </div>
  );
}
const userLabel = (ctx: SectionCtx): string => ctx.userRole || '';

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

const TAB_ALIASES: Record<string, SettingsTab> = { theme: 'branding', branding: 'branding', factors: 'factors', lock: 'lock', alerts: 'alerts', bulk: 'bulk', activity: 'activity', reports: 'reports', ticker: 'ticker', hrprivacy: 'hrprivacy' };

export default function SettingsPanel({
  currentThemeId,
  onThemeChange,
  userRole,
  restGet,
  restSet,
  restList,
  savePortalSetting,
  initialTab,
  getKpiSnapshot,
  generateAiReport,
  allowedUnits,
  settingsAccess,
  allowedModules = [],
}: SettingsPanelProps) {
  const resolveTab = (t?: string): SettingsTab => (t && TAB_ALIASES[t]) || 'lock';
  const [activeTab, setActiveTab] = useState<SettingsTab>(resolveTab(initialTab));
  const [bulkOperationsEnabled, setBulkOperationsEnabled] = useState(false);
  const [requireEditUnlock, setRequireEditUnlock] = useState(true);
  const [bulkSettingBusy, setBulkSettingBusy] = useState(false);
  const [bulkSettingError, setBulkSettingError] = useState('');

  const isSuper = isSuperRole(userRole);
  const isAdmin = ['admin', 'unit_admin'].includes((userRole || '').toLowerCase());
  const settingsKeyByTab: Record<SettingsTab, string> = {
    lock: 'unit_lock', reports: 'ai_scheduler', alerts: 'alert_rules', ticker: 'hero_ticker',
    bulk: 'bulk_operations', factors: 'emission_factors', branding: 'theme', activity: 'calendar_reminders', hrprivacy: 'hr_field_visibility',
  };
  const canEdit = useMemo<boolean>(() => {
    if (!userRole) return true;
    if (isSuper || isAdmin) return true;
    if (settingsAccess) return settingsAccess[settingsKeyByTab[activeTab]] === 'edit';
    return ['manager', 'editor', 'entry_user'].includes(userRole.toLowerCase());
  }, [userRole, isSuper, isAdmin, settingsAccess, activeTab]);

  const directoryEntries = useMemo(() => extractUnitEntries(UNIT_DIRECTORY as unknown), []);
  const allUnits = useMemo(() => {
    const directoryUnits = uniq([...UNITS, ...directoryEntries.map((e) => e.code)]);
    return allowedUnits ? directoryUnits.filter((unit) => allowedUnits.includes(unit)) : directoryUnits;
  }, [directoryEntries, allowedUnits]);
  const brandingDoc = readLocal<BrandingConfig>('portal_branding');
  const groupName = brandingDoc?.groupName || localStorage.getItem('corporate_group_name') || DEFAULT_BRANDING.groupName;

  useEffect(() => { setActiveTab(resolveTab(initialTab)); }, [initialTab]);

  // Load bulk / edit-unlock preferences (Firestore first, localStorage fallback) — same keys as before.
  useEffect(() => {
    let cancelled = false;
    const storedBulk = localStorage.getItem('portal_bulk_operations');
    const storedEdit = localStorage.getItem('portal_require_edit_unlock');
    (async () => {
      try {
        const value: any = await Promise.resolve(restGet ? restGet('settings/portal_preferences') : null);
        if (cancelled) return;
        const settings = value?.data && typeof value.data === 'object' ? value.data : value;
        const bulk = typeof settings?.bulkOperationsEnabled === 'boolean' ? settings.bulkOperationsEnabled : storedBulk === 'true';
        const edit = typeof settings?.requireEditUnlock === 'boolean' ? settings.requireEditUnlock : storedEdit !== 'false';
        setBulkOperationsEnabled(bulk);
        setRequireEditUnlock(edit);
        localStorage.setItem('portal_bulk_operations', String(bulk));
        localStorage.setItem('portal_require_edit_unlock', String(edit));
        window.dispatchEvent(new Event('portal-bulk-operations-changed'));
        window.dispatchEvent(new Event('portal-edit-unlock-changed'));
      } catch (error) {
        if (!cancelled) {
          setBulkOperationsEnabled(storedBulk === 'true');
          setRequireEditUnlock(storedEdit !== 'false');
          console.error('Failed to load portal preferences from Firestore.', error);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [restGet]);

  const savePreference = async (key: 'bulkOperationsEnabled' | 'requireEditUnlock', enabled: boolean) => {
    const isBulk = key === 'bulkOperationsEnabled';
    const previous = isBulk ? bulkOperationsEnabled : requireEditUnlock;
    setBulkSettingBusy(true);
    setBulkSettingError('');
    try {
      if (!savePortalSetting) throw new Error('Cloud settings storage is unavailable.');
      await savePortalSetting(key, enabled);
      localStorage.setItem(isBulk ? 'portal_bulk_operations' : 'portal_require_edit_unlock', String(enabled));
      if (isBulk) setBulkOperationsEnabled(enabled); else setRequireEditUnlock(enabled);
      window.dispatchEvent(new Event(isBulk ? 'portal-bulk-operations-changed' : 'portal-edit-unlock-changed'));
      void logSettingsActivity(effRestSet, 'Bulk Operations & Data Entry Protection', `${isBulk ? 'Bulk column/row operations' : 'Edit-button unlock requirement'} turned ${enabled ? 'ON' : 'OFF'}`);
    } catch (error) {
      if (isBulk) setBulkOperationsEnabled(previous); else setRequireEditUnlock(previous);
      setBulkSettingError(error instanceof Error ? error.message : String(error));
    } finally {
      setBulkSettingBusy(false);
    }
  };
  const handleBulkOperationsChange = (v: boolean) => { void savePreference('bulkOperationsEnabled', v); };
  const handleEditUnlockChange = (v: boolean) => {
    if (!v && !window.confirm('Turn OFF the Edit-button requirement? Data-entry grids will become editable immediately in every module.')) return;
    void savePreference('requireEditUnlock', v);
  };

  // App.tsx currently mounts this panel without restSet. When it is missing, settings documents are stored as
  // `cfg_<docId>` fields inside settings/portal_preferences through the existing savePortalSetting channel.
  const effRestSet = useMemo<RestSetFn | undefined>(() => {
    if (restSet) return restSet;
    if (!savePortalSetting) return undefined;
    return async (collection: string, docId: string, data: unknown) => {
      if (collection === 'settings') return savePortalSetting(`cfg_${docId}`, data);
      if (collection === 'portal_activity_logs') return true; // kept in the local audit trail only
      throw new Error('Pass restSet to SettingsPanel to enable this cloud write.');
    };
  }, [restSet, savePortalSetting]);
  const effRestGet = useMemo<RestGetFn | undefined>(() => {
    if (restSet || !restGet) return restGet;
    return async (path: string) => {
      if (path.startsWith('settings/') && path !== 'settings/portal_preferences') {
        const prefs: any = await Promise.resolve(restGet('settings/portal_preferences'));
        return prefs?.[`cfg_${path.slice('settings/'.length)}`] ?? null;
      }
      return restGet(path);
    };
  }, [restGet, restSet]);

  const ctx: SectionCtx = { restGet: effRestGet, restSet: effRestSet, restList, canEdit, isSuper, isAdmin, units: allUnits, userRole, getKpiSnapshot, generateAiReport };

  const nav: Array<{ id: SettingsTab; no: number; label: string; icon: string }> = [
    { id: 'branding', no: 7, label: 'Theme & Branding', icon: '🎨' },
    { id: 'bulk', no: 5, label: 'Bulk Ops & Entry Protection', icon: '🛡️' },
    { id: 'factors', no: 6, label: 'Emission Factors & Units', icon: '⚗️' },
    ...(isAdmin || isSuper ? [{ id: 'lock' as const, no: 1, label: 'Data Lock & Unit Control', icon: '🔒' }] : []),
    ...(isSuper ? [
      { id: 'reports' as const, no: 2, label: 'AI Auto-Report Scheduler', icon: '✨' },
      { id: 'alerts' as const, no: 3, label: 'Smart Alerts & Notifications', icon: '🔔' },
      { id: 'ticker' as const, no: 4, label: 'Hero News Ticker', icon: '📰' },
      { id: 'activity' as const, no: 8, label: 'Activity Log (Audit Trail)', icon: '🧾' },
      { id: 'hrprivacy' as const, no: 9, label: 'HR Field Visibility & Privacy', icon: '🙈' },
    ] : []),
  ];
  const visibleNav = nav;
  useEffect(() => {
    if (visibleNav.some((item) => item.id === activeTab)) return;
    if (visibleNav[0]) setActiveTab(visibleNav[0].id);
  }, [visibleNav, activeTab]);

  return (
    <div className="min-h-full w-full rounded-3xl bg-gradient-to-br from-slate-50 via-white to-emerald-50/50 p-4 sm:p-6">
      <div className="mx-auto max-w-[1400px]">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-800">Sustainability &amp; Compliance Settings Command Center</h1>
          <p className="mt-1 text-sm text-slate-500">Governance, automation, notifications and standards for {groupName}.</p>
        </div>
        <div className="flex flex-col gap-6 lg:flex-row">
          <nav aria-label="Settings sections" className="sp-no-print lg:sticky lg:top-4 lg:w-64 lg:shrink-0 lg:self-start">
            <div className="flex gap-2 overflow-x-auto rounded-2xl border border-white/70 bg-white/70 p-2 shadow-sm backdrop-blur lg:flex-col lg:overflow-visible">
              {visibleNav.map((n) => (
                <button key={n.id} type="button" aria-current={activeTab === n.id ? 'page' : undefined} onClick={() => setActiveTab(n.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${activeTab === n.id ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow' : 'text-slate-600 hover:bg-white'}`}>
                  <span className={`flex h-6 w-6 items-center justify-center rounded-lg text-xs ${activeTab === n.id ? 'bg-white/20' : 'bg-slate-100'}`}>{n.icon}</span>
                  <span className="whitespace-nowrap lg:whitespace-normal">{n.label}</span>
                </button>
              ))}
            </div>
          </nav>
          <main className="min-w-0 flex-1">
            {activeTab === 'lock' && <LockSection ctx={ctx} />}
            {activeTab === 'reports' && <ReportsSection ctx={ctx} groupName={groupName} />}
            {activeTab === 'alerts' && <AlertsSection ctx={ctx} />}
            {activeTab === 'ticker' && <TickerSection ctx={ctx} />}
            {activeTab === 'bulk' && <BulkSection canEdit={isSuper || isAdmin} assignedModules={allowedModules} bulkEnabled={bulkOperationsEnabled} requireEdit={requireEditUnlock} busy={bulkSettingBusy} error={bulkSettingError} onBulk={handleBulkOperationsChange} onRequireEdit={handleEditUnlockChange} />}
            {activeTab === 'factors' && <FactorsSection ctx={ctx} />}
            {activeTab === 'branding' && <BrandingSection ctx={ctx} currentThemeId={currentThemeId} onThemeChange={onThemeChange} />}
            {activeTab === 'activity' && <ActivitySection ctx={ctx} />}
            {activeTab === 'hrprivacy' && <HrPrivacySection ctx={ctx} />}
          </main>
        </div>
      </div>
    </div>
  );
}