import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { auth } from '../services/firestoreAuthClient';
import {
  Clock, Plus, X, Check, AlertCircle, Upload, Download, FileSpreadsheet, Mail,
  Users, Send, Eye, ChevronDown, ChevronRight, RefreshCw, Trash2, Printer,
  CheckCircle2, XCircle, RotateCcw, Settings, BarChart3, PieChart, ArrowLeft,
  ArrowRight, Building2, Calendar, Filter, Search, Info, ShieldCheck, Save,
  FileCheck, ClipboardList, TrendingUp, UserCheck, MessageSquare, CornerDownLeft,
  CircleDot, AlertTriangle, Layers, DollarSign, Utensils
} from 'lucide-react';

// ============================================================
// TYPES
// ============================================================
type ThemeMode = 'epyllion_minimal' | 'midnight_pro';

interface OTEmployee {
  officeId: string;
  name: string;
  designation: string;
  department: string;
  staffCategory: 'MS' | 'NMS' | 'Worker';
  basicSalary: number;
  otHours: number;
  otAmount: number;
  tiffinEligible: boolean;
  tiffinCount: number;
  tiffinCost: number;
  source: 'uploaded' | 'manual' | 'lookup';
}

interface OTComment {
  id: string;
  stage: string;
  stageName: string;
  action: 'approved' | 'rejected' | 'sent_back' | 'forwarded' | 'commented' | 'acknowledged';
  comment: string;
  actor: string;
  actorEmail: string;
  role: string;
  timestamp: string;
}

interface OTApprovalFlow {
  gpVerified: boolean;
  gpVerifiedBy: string;
  gpVerifiedAt: string;
  gpJustification: string;
  unitHeadAcknowledged: boolean;
  unitHeadAckBy: string;
  unitHeadAckAt: string;
  unitHeadAckComment: string;
  unitHeadAckDecision: 'yes' | 'no' | '';
  cooApproved: boolean;
  cooApprovedBy: string;
  cooApprovedAt: string;
  cooApprovalComment: string;
  cooDecision: 'yes' | 'no' | '';
}

interface OTDepartmentRequest {
  id: string;
  department: string;
  startTime: string;
  endTime: string;
  otTimeWindow: string;
  otHours: number;
  msHeadcount: number;
  nmsHeadcount: number;
  workerHeadcount: number;
  totalManpower: number;
  totalOTHours: number;
}

type OTStatus =
  | 'Pending GP Verification'
  | 'Pending Unit Head Acknowledgement'
  | 'Sent Back to GP'
  | 'Pending COO Approval'
  | 'Approved'
  | 'Rejected';

interface OTRequest {
  id: string;
  unitId: string;
  unitName: string;
  date: string;
  department: string;
  departments: OTDepartmentRequest[];
  otTimeWindow: string;
  otHours: number;
  msHeadcount: number;
  nmsHeadcount: number;
  workerHeadcount: number;
  remarks: string;
  status: OTStatus;
  currentStage: number;
  employees: OTEmployee[];
  tiffinRate: number;
  tiffinThreshold: number;
  totalOTHours: number;
  totalOTAmount: number;
  totalTiffinCount: number;
  totalTiffinCost: number;
  flow: OTApprovalFlow;
  comments: OTComment[];
  createdBy: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
  sentBackReason?: string;
}

interface OTEmailConfig {
  ieTeam: string[];
  gpTeam: string[];
  unitOpHead: string[];
  unitHrHead: string[];
  coo: string[];
  complianceEmails: string[];
  adminEmails: string[];
  cpEmails: string[];
  othersEmails: string[];
}

interface ManpowerEmployee {
  officeId: string;
  name: string;
  designation: string;
  department: string;
  section?: string;
  line?: string;
  staffCategory: 'MS' | 'NMS' | 'Worker';
  basicSalary: number;
}

interface OverTimeMonitoringProps {
  unitId: string;
  unitName: string;
  theme?: ThemeMode;
  currentUser?: {
    name: string;
    email: string;
    role: string;
  };
  canEdit?: boolean;
  isSuperAdmin?: boolean;
  emailAction?: { otReqId: string; otAction: 'yes' | 'no'; stage?: string } | null;
  onEmailActionHandled?: () => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const normalizeEmail = (email?: string): string => (email || '').trim().toLowerCase();

const normalizeEmailList = (emails: unknown): string[] =>
  Array.isArray(emails) ? emails.filter((email): email is string => typeof email === 'string') : [];

const STAGE_ROLE_LABELS: Record<number, string> = {
  1: 'IE Team',
  2: 'GP Team',
  3: 'Unit Operation Head / Unit HR Head',
  4: 'COO',
};

const getRequestActionStage = (status: OTStatus): number | null =>
  status === 'Pending GP Verification' ? 2
    : status === 'Pending Unit Head Acknowledgement' ? 3
      : status === 'Pending COO Approval' ? 4 : null;

// ============================================================
// THEME STYLES
// ============================================================
const THEME_STYLES: Record<ThemeMode, {
  bg: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentLight: string;
  accentOrange: string;
  headerBg: string;
  headerText: string;
  inputBg: string;
  inputBorder: string;
  pillActive: string;
  pillInactive: string;
  tableHeader: string;
  tableRowHover: string;
  successBg: string;
  successText: string;
  warningBg: string;
  warningText: string;
  dangerBg: string;
  dangerText: string;
  infoBg: string;
  infoText: string;
}> = {
  epyllion_minimal: {
    bg: '#F4F7F6',
    cardBg: '#FFFFFF',
    cardBorder: '#CBD5E1',
    textPrimary: '#0F172A',
    textSecondary: '#64748B',
    accent: '#008542',
    accentLight: '#E8F5EE',
    accentOrange: '#E59819',
    headerBg: '#008542',
    headerText: '#FFFFFF',
    inputBg: '#FFFFFF',
    inputBorder: '#CBD5E1',
    pillActive: '#008542',
    pillInactive: '#F1F5F9',
    tableHeader: '#F8FAFC',
    tableRowHover: '#F8FAFC',
    successBg: '#DCFCE7',
    successText: '#166534',
    warningBg: '#FEF3C7',
    warningText: '#92400E',
    dangerBg: '#FEE2E2',
    dangerText: '#991B1B',
    infoBg: '#DBEAFE',
    infoText: '#1E40AF',
  },
  midnight_pro: {
    bg: '#0b1120',
    cardBg: '#131c2e',
    cardBorder: '#1E293B',
    textPrimary: '#F1F5F9',
    textSecondary: '#94A3B8',
    accent: '#10b981',
    accentLight: '#064E3B',
    accentOrange: '#F59E0B',
    headerBg: '#10b981',
    headerText: '#0b1120',
    inputBg: '#1E293B',
    inputBorder: '#334155',
    pillActive: '#10b981',
    pillInactive: '#1E293B',
    tableHeader: '#1E293B',
    tableRowHover: '#1E293B',
    successBg: '#064E3B',
    successText: '#6EE7B7',
    warningBg: '#78350F',
    warningText: '#FCD34D',
    dangerBg: '#7F1D1D',
    dangerText: '#FCA5A5',
    infoBg: '#1E3A5F',
    infoText: '#93C5FD',
  },
};

// ============================================================
// CONSTANTS
// ============================================================
const WORKFLOW_STAGES = [
  { id: 1, name: 'IE Entry', label: 'IE Team Entry', status: 'Pending GP Verification' },
  { id: 2, name: 'GP Verification', label: 'GP Team Verification', status: 'Pending Unit Head Acknowledgement' },
  { id: 3, name: 'Unit Head Ack', label: 'Unit Head Acknowledgement', status: 'Pending Unit Head Acknowledgement' },
  { id: 4, name: 'COO Approval', label: 'COO Final Approval', status: 'Pending COO Approval' },
  { id: 5, name: 'Completed', label: 'Approved / Rejected', status: 'Approved' },
];

const DEFAULT_TIFFIN_RATE = 50;
const DEFAULT_TIFFIN_THRESHOLD = 2;
const LABOUR_ACT_OT_DIVISOR = 208;
const LABOUR_ACT_OT_MULTIPLIER = 2;
const PRESET_DEPARTMENTS = ['MCD', 'Cutting', 'Sewing', 'Finishing', 'Packaging', 'IE', 'Quality', 'HR & Admin'];
const QUICK_TIMES = ['17:00', '19:00', '20:00', '22:00'];

// ============================================================
// UTILITY FUNCTIONS
// ============================================================
const n = (v: any): number => {
  if (v === null || v === undefined || v === '') return 0;
  const x = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : parseFloat(v);
  return isNaN(x) ? 0 : x;
};

const fmt = (v: number, d = 2): string =>
  v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const fmtBDT = (v: number): string => `৳${fmt(v, 0)}`;

const generateId = (): string =>
  `ot_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const createDepartmentRow = (): OTDepartmentRequest => ({
  id: generateId(),
  department: '',
  startTime: '20:00',
  endTime: '22:00',
  otTimeWindow: '8:00 PM – 10:00 PM',
  otHours: 2,
  msHeadcount: 0,
  nmsHeadcount: 0,
  workerHeadcount: 0,
  totalManpower: 0,
  totalOTHours: 0,
});

const formatTime = (time: string): string => {
  if (!time) return '';
  const [hours, minutes] = time.split(':').map(Number);
  const period = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${period}`;
};

const formatPresetTime = (time: string): string => {
  const [hours, minutes] = time.split(':').map(Number);
  return `${String(hours % 12 || 12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
};

const getOTDuration = (startTime: string, endTime: string): number => {
  if (!startTime || !endTime) return 0;
  const [startHour, startMinute] = startTime.split(':').map(Number);
  const [endHour, endMinute] = endTime.split(':').map(Number);
  let minutes = (endHour * 60 + endMinute) - (startHour * 60 + startMinute);
  if (minutes < 0) minutes += 24 * 60;
  return minutes / 60;
};

const formatOTWindow = (startTime: string, endTime: string): string =>
  startTime && endTime ? `${formatTime(startTime)} – ${formatTime(endTime)}` : '';

const formatDateTime = (iso: string): string => {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

const formatDate = (iso: string): string => {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
};

const sanitizeUnitId = (unitId: string): string =>
  unitId.replace(/[^A-Za-z0-9_-]+/g, '_');

// ============================================================
// FIRESTORE HELPERS (Self-contained, uses same REST pattern)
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

// Use the shared firestoreRequest from the portal's auth client
// This is imported dynamically to avoid circular dependency issues
let firestoreRequestFn: ((path: string, options?: RequestInit) => Promise<Response>) | null = null;

const initFirestoreRequest = async () => {
  if (firestoreRequestFn) return firestoreRequestFn;
  try {
    const module = await import('../services/firestoreAuthClient');
    firestoreRequestFn = module.firestoreRequest;
    return firestoreRequestFn;
  } catch (e) {
    console.error('Failed to load firestoreAuthClient:', e);
    return null;
  }
};

const fsGet = async (path: string): Promise<any> => {
  const req = await initFirestoreRequest();
  if (!req) return null;
  try {
    const r = await req(path);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GET ${path} failed: ${r.status}`);
    const j = await r.json();
    return { id: j.name?.split('/').pop(), ...fromFSFields(j.fields || {}) };
  } catch (e) {
    console.error('fsGet error:', e);
    return null;
  }
};

const fsList = async (collectionId: string): Promise<any[]> => {
  const req = await initFirestoreRequest();
  if (!req) throw new Error('Firestore is unavailable.');
  try {
    const docs: any[] = [];
    let pt = '';
    do {
      const p = new URLSearchParams({ pageSize: '1000' });
      if (pt) p.set('pageToken', pt);
      const r = await req(collectionId + '?' + p);
      if (!r.ok) {
        if (r.status === 404) return [];
        throw new Error(`LIST ${collectionId} failed: ${r.status}`);
      }
      const j = await r.json();
      docs.push(...(j.documents || []).map((d: any) => ({
        id: d.name?.split('/').pop(),
        ...fromFSFields(d.fields || {}),
      })));
      pt = j.nextPageToken || '';
    } while (pt);
    return docs;
  } catch (e) {
    console.error('fsList error:', e);
    throw e;
  }
};

const fsSet = async (collectionId: string, docId: string, data: any): Promise<boolean> => {
  const req = await initFirestoreRequest();
  if (!req) return false;
  try {
    const r = await req(`${collectionId}/${docId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: toFSFields(data) }),
    });
    if (!r.ok) throw new Error(`SET failed: ${r.status} ${await r.text()}`);
    return true;
  } catch (e) {
    console.error('fsSet error:', e);
    return false;
  }
};

// ============================================================
// EXCEL/CSV PARSER (Lightweight, uses xlsx if available)
// ============================================================
const parseSpreadsheet = async (file: File): Promise<any[]> => {
  const XLSX = await import('xlsx');
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
};

// ============================================================
// MAIN COMPONENT
// ============================================================
const OverTimeMonitoring: React.FC<OverTimeMonitoringProps> = ({
  unitId,
  unitName,
  theme = 'epyllion_minimal',
  currentUser = { name: 'Current User', email: 'user@epyllion.com', role: 'editor' },
  canEdit = false,
  isSuperAdmin = false,
  emailAction,
  onEmailActionHandled,
  onNotify: onNotifyProp,
}) => {
  const S = THEME_STYLES[theme];
  const safeUnitId = sanitizeUnitId(unitId);
  const [notice, setNotice] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [emailError, setEmailError] = useState('');
  const onNotify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setNotice({ message, type });
    onNotifyProp?.(message, type);
  };

  // ---- State ----
  const [activeTab, setActiveTab] = useState<'dashboard' | 'requests' | 'new-request' | 'roster'>('dashboard');
  const [requests, setRequests] = useState<OTRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [emailConfig, setEmailConfig] = useState<OTEmailConfig>({
    ieTeam: [], gpTeam: [], unitOpHead: [], unitHrHead: [], coo: [],
    complianceEmails: [], adminEmails: [], cpEmails: [], othersEmails: [],
  });
  const [emailConfigLoaded, setEmailConfigLoaded] = useState(false);
  const [showEmailConfig, setShowEmailConfig] = useState(false);
  const [showApprovalModal, setShowApprovalModal] = useState<{
    requestId: string;
    action: 'yes' | 'no';
    stage: number;
  } | null>(null);
  const [approvalComment, setApprovalComment] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<OTRequest | null>(null);
  const [showRequestDetail, setShowRequestDetail] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [manpowerMaster, setManpowerMaster] = useState<ManpowerEmployee[]>([]);
  const [loadingManpower, setLoadingManpower] = useState(false);
  const [uploadedEmployees, setUploadedEmployees] = useState<OTEmployee[]>([]);
  const [tiffinRate, setTiffinRate] = useState(DEFAULT_TIFFIN_RATE);
  const [tiffinThreshold, setTiffinThreshold] = useState(DEFAULT_TIFFIN_THRESHOLD);
  const [manualOfficeId, setManualOfficeId] = useState('');
  const [showManualEntry, setShowManualEntry] = useState(false);

  // New request form state
  const [formDate, setFormDate] = useState(new Date().toISOString().split('T')[0]);
  const [formDepartments, setFormDepartments] = useState<OTDepartmentRequest[]>([createDepartmentRow()]);
  const [customDepartments, setCustomDepartments] = useState<string[]>([]);
  const [customDepartmentRowId, setCustomDepartmentRowId] = useState<string | null>(null);
  const [customDepartmentDraft, setCustomDepartmentDraft] = useState('');
  const [formRemarks, setFormRemarks] = useState('');
  const canManageEmailConfig = canEdit || isSuperAdmin || normalizeEmail(currentUser.role) === 'super_admin';

  const isStageEmailAuthorized = useCallback((stage: number): boolean => {
    const userEmail = normalizeEmail(currentUser?.email);
    const configuredEmails = stage === 1 ? emailConfig.ieTeam
      : stage === 2 ? emailConfig.gpTeam
        : stage === 3 ? [...emailConfig.unitOpHead, ...emailConfig.unitHrHead]
          : stage === 4 ? emailConfig.coo : [];
    if (stage === 1 && emailConfigLoaded && configuredEmails.length === 0) return !!userEmail;
    return !!userEmail && configuredEmails.some(email => normalizeEmail(email) === userEmail);
  }, [currentUser.email, emailConfig, emailConfigLoaded]);

  const hasStageActionAccess = useCallback((stage: number): boolean =>
    isStageEmailAuthorized(stage), [isStageEmailAuthorized]);

  const stageLockMessage = useCallback((stage: number): string =>
    `🔒 Authorized Only for ${STAGE_ROLE_LABELS[stage] || `Stage ${stage}`} Email`, []);

  const renderStageLock = (stage: number) => (
    <span role="status" style={{
      display: 'inline-flex', alignItems: 'center', padding: '7px 10px',
      borderRadius: '7px', background: S.warningBg, color: S.warningText,
      fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap',
    }}>
      {stageLockMessage(stage)}
    </span>
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`ot_custom_departments_${safeUnitId}`);
      const departments = saved ? JSON.parse(saved) : [];
      setCustomDepartments(Array.isArray(departments)
        ? departments.filter((department): department is string => typeof department === 'string')
        : []);
    } catch (error) {
      console.error('Could not load custom OT departments:', error);
      setCustomDepartments([]);
      onNotify('Could not load saved custom departments.', 'error');
    }
  }, [safeUnitId]);

  const updateDepartmentRow = (id: string, updates: Partial<OTDepartmentRequest>) => {
    setFormDepartments(rows => rows.map(row => {
      if (row.id !== id) return row;
      const updated = { ...row, ...updates };
      const otHours = getOTDuration(updated.startTime, updated.endTime);
      const totalManpower = updated.msHeadcount + updated.nmsHeadcount + updated.workerHeadcount;
      return {
        ...updated,
        otHours,
        otTimeWindow: formatOTWindow(updated.startTime, updated.endTime),
        totalManpower,
        totalOTHours: otHours * totalManpower,
      };
    }));
  };

  const addCustomDepartment = (rowId: string) => {
    const department = customDepartmentDraft.trim();
    if (!department) {
      onNotify('Enter a department or line name.', 'error');
      return;
    }
    const updatedDepartments = Array.from(new Set([...customDepartments, department]))
      .filter(savedDepartment => !PRESET_DEPARTMENTS.includes(savedDepartment));
    try {
      localStorage.setItem(`ot_custom_departments_${safeUnitId}`, JSON.stringify(updatedDepartments));
    } catch (error) {
      console.error('Could not save custom OT department:', error);
      onNotify('Could not save the custom department. Please check browser storage settings.', 'error');
      return;
    }
    setCustomDepartments(updatedDepartments);
    updateDepartmentRow(rowId, { department });
    setCustomDepartmentRowId(null);
    setCustomDepartmentDraft('');
  };

  const formGrandTotals = formDepartments.reduce((totals, row) => ({
    ms: totals.ms + row.msHeadcount,
    nms: totals.nms + row.nmsHeadcount,
    worker: totals.worker + row.workerHeadcount,
    manpower: totals.manpower + row.totalManpower,
    manHours: totals.manHours + row.totalOTHours,
  }), { ms: 0, nms: 0, worker: 0, manpower: 0, manHours: 0 });

  // ---- Derived data ----
  const filteredRequests = useMemo(() => {
    let list = [...requests];
    if (statusFilter !== 'all') {
      list = list.filter(r => r.status === statusFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(r =>
        r.department.toLowerCase().includes(q) ||
        r.departments.some(department => department.department.toLowerCase().includes(q)) ||
        r.date.includes(q) ||
        r.status.toLowerCase().includes(q) ||
        r.unitName.toLowerCase().includes(q)
      );
    }
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [requests, statusFilter, searchQuery]);

  const kpiStats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter(r =>
      r.status === 'Pending GP Verification' ||
      r.status === 'Pending Unit Head Acknowledgement' ||
      r.status === 'Pending COO Approval'
    ).length;
    const approved = requests.filter(r => r.status === 'Approved').length;
    const rejected = requests.filter(r => r.status === 'Rejected').length;

    const totalOTHours = requests.reduce((sum, r) => sum + r.totalOTHours, 0);
    const totalOTAmount = requests.reduce((sum, r) => sum + r.totalOTAmount, 0);
    const totalTiffinCount = requests.reduce((sum, r) => sum + r.totalTiffinCount, 0);
    const totalTiffinCost = requests.reduce((sum, r) => sum + r.totalTiffinCost, 0);

    const totalMS = requests.reduce((sum, r) => sum + r.msHeadcount, 0);
    const totalNMS = requests.reduce((sum, r) => sum + r.nmsHeadcount, 0);
    const totalWorker = requests.reduce((sum, r) => sum + r.workerHeadcount, 0);

    return {
      total, pending, approved, rejected,
      totalOTHours, totalOTAmount, totalTiffinCount, totalTiffinCost,
      totalMS, totalNMS, totalWorker,
    };
  }, [requests]);

  const departmentChartData = useMemo(() => {
    const map = new Map<string, { hours: number; cost: number; count: number }>();
    requests.forEach(r => {
      const departments = r.departments.length ? r.departments : [{
        department: r.department || 'Unspecified',
        totalOTHours: r.totalOTHours,
      }];
      departments.forEach(department => {
        const dept = department.department || 'Unspecified';
        const current = map.get(dept) || { hours: 0, cost: 0, count: 0 };
        const departmentHours = department.totalOTHours || 0;
        current.hours += departmentHours;
        current.cost += r.totalOTHours > 0
          ? r.totalOTAmount * departmentHours / r.totalOTHours
          : 0;
        current.count += 1;
        map.set(dept, current);
      });
    });
    return Array.from(map.entries())
      .map(([dept, data]) => ({ dept, ...data }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 8);
  }, [requests]);

  const staffCategoryData = useMemo(() => {
    return [
      { label: 'Management Staff (MS)', value: kpiStats.totalMS, color: '#008542' },
      { label: 'Non-Management Staff (NMS)', value: kpiStats.totalNMS, color: '#E59819' },
      { label: 'Worker', value: kpiStats.totalWorker, color: '#3B82F6' },
    ].filter(d => d.value > 0);
  }, [kpiStats]);

  // ---- Load data on mount ----
  useEffect(() => {
    loadAllData();
  }, [unitId]);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    setEmailConfigLoaded(false);
    try {
      // Load OT requests from Firestore
      const fsRequests = await fsList(`ot_requests_${safeUnitId}`);
      const mappedRequests: OTRequest[] = fsRequests.map((doc: any) => ({
        id: doc.id || generateId(),
        unitId: doc.unitId || unitId,
        unitName: doc.unitName || unitName,
        date: doc.date || '',
        department: doc.department || '',
        departments: Array.isArray(doc.departments) && doc.departments.length
          ? doc.departments.map((department: any) => ({
            id: String(department.id || generateId()),
            department: String(department.department || ''),
            startTime: String(department.startTime || ''),
            endTime: String(department.endTime || ''),
            otTimeWindow: String(department.otTimeWindow || ''),
            otHours: n(department.otHours),
            msHeadcount: n(department.msHeadcount),
            nmsHeadcount: n(department.nmsHeadcount),
            workerHeadcount: n(department.workerHeadcount),
            totalManpower: n(department.totalManpower),
            totalOTHours: n(department.totalOTHours),
          }))
          : doc.department ? [{
            id: generateId(),
            department: String(doc.department),
            startTime: '',
            endTime: '',
            otTimeWindow: String(doc.otTimeWindow || ''),
            otHours: n(doc.otHours),
            msHeadcount: n(doc.msHeadcount),
            nmsHeadcount: n(doc.nmsHeadcount),
            workerHeadcount: n(doc.workerHeadcount),
            totalManpower: n(doc.msHeadcount) + n(doc.nmsHeadcount) + n(doc.workerHeadcount),
            totalOTHours: n(doc.totalOTHours),
          }] : [],
        otTimeWindow: doc.otTimeWindow || '',
        otHours: n(doc.otHours),
        msHeadcount: n(doc.msHeadcount),
        nmsHeadcount: n(doc.nmsHeadcount),
        workerHeadcount: n(doc.workerHeadcount),
        remarks: doc.remarks || '',
        status: doc.status || 'Pending GP Verification',
        currentStage: n(doc.currentStage) || 1,
        employees: Array.isArray(doc.employees) ? doc.employees : [],
        tiffinRate: n(doc.tiffinRate) || DEFAULT_TIFFIN_RATE,
        tiffinThreshold: n(doc.tiffinThreshold) || DEFAULT_TIFFIN_THRESHOLD,
        totalOTHours: n(doc.totalOTHours),
        totalOTAmount: n(doc.totalOTAmount),
        totalTiffinCount: n(doc.totalTiffinCount),
        totalTiffinCost: n(doc.totalTiffinCost),
        flow: doc.flow || {
          gpVerified: false, gpVerifiedBy: '', gpVerifiedAt: '', gpJustification: '',
          unitHeadAcknowledged: false, unitHeadAckBy: '', unitHeadAckAt: '',
          unitHeadAckComment: '', unitHeadAckDecision: '',
          cooApproved: false, cooApprovedBy: '', cooApprovedAt: '',
          cooApprovalComment: '', cooDecision: '',
        },
        comments: Array.isArray(doc.comments) ? doc.comments : [],
        createdBy: doc.createdBy || currentUser.name,
        createdByEmail: doc.createdByEmail || currentUser.email,
        createdAt: doc.createdAt || new Date().toISOString(),
        updatedAt: doc.updatedAt || new Date().toISOString(),
        sentBackReason: doc.sentBackReason,
      }));
      setRequests(mappedRequests);

      // Load email config
      const configDoc = await fsGet(`ot_email_config_${safeUnitId}/config`);
      if (configDoc) {
        const gpTeam = normalizeEmailList(configDoc.gpTeam ?? configDoc.gpEmails);
        const unitOpHead = normalizeEmailList(configDoc.unitOpHead ?? configDoc.unitHeadEmails);
        const unitHrHead = normalizeEmailList(configDoc.unitHrHead ?? configDoc.hrHeadEmails);
        const coo = normalizeEmailList(configDoc.coo ?? configDoc.cooEmails);
        setEmailConfig({
          ieTeam: normalizeEmailList(configDoc.ieTeam),
          gpTeam,
          unitOpHead,
          unitHrHead,
          coo,
          complianceEmails: normalizeEmailList(configDoc.complianceEmails),
          adminEmails: normalizeEmailList(configDoc.adminEmails),
          cpEmails: normalizeEmailList(configDoc.cpEmails),
          othersEmails: normalizeEmailList(configDoc.othersEmails),
        });
      }
      setEmailConfigLoaded(true);

      // Load manpower master
      await loadManpowerMaster();
    } catch (e) {
      console.error('Error loading OT data:', e);
      setNotice({ message: 'Could not load OT data. Please try again.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [unitId, unitName, safeUnitId, currentUser]);

  const loadManpowerMaster = useCallback(async () => {
    setLoadingManpower(true);
    try {
      // Try Firestore first
      const fsDoc = await fsGet(`hr_employee_master_${safeUnitId}/roster`);
      if (fsDoc && Array.isArray(fsDoc.employees)) {
        setManpowerMaster(fsDoc.employees);
      } else {
        // Try localStorage
        const local = localStorage.getItem(`hr_emp_master_${safeUnitId}`);
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed)) {
            setManpowerMaster(parsed);
          } else if (parsed && Array.isArray(parsed.employees)) {
            setManpowerMaster(parsed.employees);
          }
        }
      }
    } catch (e) {
      console.error('Error loading manpower master:', e);
    } finally {
      setLoadingManpower(false);
    }
  }, [safeUnitId]);

  const handledEmailAction = useRef<typeof emailAction>(null);
  useEffect(() => {
    if (!emailAction || loading || handledEmailAction.current === emailAction) return;
    handledEmailAction.current = emailAction;
    const request = requests.find(r => r.id === emailAction.otReqId);
    const stage = request?.status === 'Pending GP Verification' ? 2
      : request?.status === 'Pending Unit Head Acknowledgement' ? 3
        : request?.status === 'Pending COO Approval' ? 4 : null;
    if (!request) {
      setNotice({ message: 'The OT request was not found in this unit or could not be loaded.', type: 'error' });
    } else if (!stage || (emailAction.stage && emailAction.stage !== String(stage))) {
      setNotice({ message: 'This OT email action is no longer valid for the request’s current stage.', type: 'error' });
    } else if (!hasStageActionAccess(stage)) {
      setNotice({ message: stageLockMessage(stage), type: 'error' });
    } else {
      setApprovalComment('');
      setShowApprovalModal({ requestId: request.id, action: emailAction.otAction, stage });
    }
    onEmailActionHandled?.();
  }, [emailAction, loading, requests, onEmailActionHandled, hasStageActionAccess, stageLockMessage]);

  // ---- Lookup employee by Office ID ----
  const lookupEmployee = useCallback((officeId: string): ManpowerEmployee | null => {
    if (!officeId) return null;
    const normalized = officeId.trim().toLowerCase();
    const found = manpowerMaster.find(emp =>
      String(emp.officeId || '').trim().toLowerCase() === normalized
    );
    return found || null;
  }, [manpowerMaster]);

  // ---- Calculate OT for an employee ----
  const calculateEmployeeOT = useCallback((
    emp: Partial<OTEmployee>,
    hours: number,
    importedAmount?: number,
    importedTiffin?: boolean,
  ): OTEmployee => {
    const staffCategory = emp.staffCategory || 'Worker';
    const basic = n(emp.basicSalary);
    let otAmount = importedAmount ?? 0;

    // Bangladesh Labour Act formula for Workers: (Basic / 208) * 2 * otHours
    if (staffCategory === 'Worker' && !importedAmount) {
      otAmount = (basic / LABOUR_ACT_OT_DIVISOR) * LABOUR_ACT_OT_MULTIPLIER * hours;
    }

    const tiffinEligible = importedTiffin ?? (hours >= tiffinThreshold);
    const tiffinCount = tiffinEligible ? 1 : 0;
    const tiffinCost = tiffinCount * tiffinRate;

    return {
      officeId: emp.officeId || '',
      name: emp.name || '',
      designation: emp.designation || '',
      department: emp.department || '',
      staffCategory,
      basicSalary: basic,
      otHours: hours,
      otAmount: Math.round(otAmount * 100) / 100,
      tiffinEligible,
      tiffinCount,
      tiffinCost,
      source: emp.source || 'manual',
    };
  }, [tiffinRate, tiffinThreshold]);

  // ---- Handle file upload ----
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const rows = await parseSpreadsheet(file);
      if (!rows.length) {
        onNotify?.('No data found in the uploaded file.', 'error');
        return;
      }

      const employees: OTEmployee[] = [];
      for (const row of rows) {
        // Try to find Office ID column
        const officeIdKey = Object.keys(row).find(k =>
          /office.?id|^id$|employee.?id|emp.?id/i.test(k)
        );
        const officeId = officeIdKey ? String(row[officeIdKey] || '').trim() : '';
        if (!officeId) continue;

        // Try OT Hours
        const otHoursKey = Object.keys(row).find(k => /ot.?hour|overtime.?hour|hours/i.test(k));
        const otHours = n(otHoursKey ? row[otHoursKey] : 0);

        // Try OT Amount
        const otAmountKey = Object.keys(row).find(k => /ot.?amount|overtime.?amount/i.test(k));
        const importedAmount = otAmountKey ? n(row[otAmountKey]) : undefined;

        // Try Name, Designation, Department from file
        const nameKey = Object.keys(row).find(k => /name|employee.?name/i.test(k));
        const designationKey = Object.keys(row).find(k => /designation|position/i.test(k));
        const departmentKey = Object.keys(row).find(k => /department|section|line/i.test(k));

        const fileName = nameKey ? String(row[nameKey] || '').trim() : '';
        const fileDesignation = designationKey ? String(row[designationKey] || '').trim() : '';
        const fileDepartment = departmentKey ? String(row[departmentKey] || '').trim() : '';

        // Auto-lookup from Total Manpower
        const master = lookupEmployee(officeId);

        const emp: Partial<OTEmployee> = {
          officeId,
          name: master?.name || fileName,
          designation: master?.designation || fileDesignation,
          department: master?.department || fileDepartment,
          staffCategory: master?.staffCategory || 'Worker',
          basicSalary: master?.basicSalary || 0,
          source: master ? 'lookup' : 'uploaded',
        };

        employees.push(calculateEmployeeOT(emp, otHours, importedAmount));
      }

      if (!employees.length) {
        onNotify?.('Could not extract employee records. Ensure the file has Office ID/ID and OT Hours columns.', 'error');
        return;
      }

      setUploadedEmployees(employees);
      onNotify?.(`Loaded ${employees.length} employee(s) from file.`, 'success');
    } catch (err) {
      console.error('File parse error:', err);
      onNotify?.('Failed to parse the file. Ensure it is a valid Excel/CSV.', 'error');
    }
  };

  // ---- Handle manual Office ID entry ----
  const handleManualAdd = () => {
    if (!manualOfficeId.trim()) {
      onNotify?.('Please enter an Office ID.', 'error');
      return;
    }
    const master = lookupEmployee(manualOfficeId);
    const emp: Partial<OTEmployee> = {
      officeId: manualOfficeId.trim(),
      name: master?.name || '',
      designation: master?.designation || '',
      department: master?.department || '',
      staffCategory: master?.staffCategory || 'Worker',
      basicSalary: master?.basicSalary || 0,
      source: master ? 'lookup' : 'manual',
    };
    const calculated = calculateEmployeeOT(emp, tiffinThreshold, undefined);
    setUploadedEmployees(prev => [...prev, calculated]);
    setManualOfficeId('');
    onNotify?.(master ? `Added ${master.name}` : `Added ${emp.officeId} (not found in master)`, 'success');
  };

  // ---- Update employee in uploaded list ----
  const updateUploadedEmployee = (index: number, updates: Partial<OTEmployee>) => {
    setUploadedEmployees(prev => {
      const next = [...prev];
      const updated = { ...next[index], ...updates };
      // Recalculate
      const recalculated = calculateEmployeeOT(
        updated,
        updated.otHours,
        updates.otAmount !== undefined ? updates.otAmount : undefined,
        updates.tiffinEligible,
      );
      next[index] = recalculated;
      return next;
    });
  };

  const removeUploadedEmployee = (index: number) => {
    setUploadedEmployees(prev => prev.filter((_, i) => i !== index));
  };

  // ---- Populate form from roster ----
  const populateFormFromRoster = () => {
    if (!uploadedEmployees.length) {
      onNotify?.('No employees in roster to populate from.', 'error');
      return;
    }
    const msCount = uploadedEmployees.filter(e => e.staffCategory === 'MS').length;
    const nmsCount = uploadedEmployees.filter(e => e.staffCategory === 'NMS').length;
    const workerCount = uploadedEmployees.filter(e => e.staffCategory === 'Worker').length;

    setFormDepartments(rows => rows.map((row, index) => index === 0
      ? { ...row, msHeadcount: msCount, nmsHeadcount: nmsCount, workerHeadcount: workerCount,
        totalManpower: msCount + nmsCount + workerCount, totalOTHours: row.otHours * (msCount + nmsCount + workerCount) }
      : row));
    setActiveTab('new-request');
    onNotify?.('Populated headcounts from roster.', 'success');
  };

  // ---- Send email via API ----
  const sendOTEmail = async (payload: {
    kind: 'approval_request' | 'gp_forward' | 'unit_head_request' | 'coo_request' | 'sent_back' | 'final_approved' | 'rejected';
    request: OTRequest;
    recipients: string[];
    comment?: string;
  }) => {
    try {
      setEmailError('');
      const portalUrl = new URL(window.location.pathname, window.location.origin);
      portalUrl.searchParams.set('module', 'hr');
      portalUrl.searchParams.set('sub', 'ot');
      portalUrl.searchParams.set('unit', unitId);
      const stage = payload.request.status === 'Pending GP Verification' ? 2
        : payload.request.status === 'Pending Unit Head Acknowledgement' ? 3
          : payload.request.status === 'Pending COO Approval' ? 4 : null;
      const yesUrl = new URL(portalUrl);
      const noUrl = new URL(portalUrl);
      yesUrl.searchParams.set('otReqId', payload.request.id);
      noUrl.searchParams.set('otReqId', payload.request.id);
      if (stage) {
        yesUrl.searchParams.set('otStage', String(stage));
        noUrl.searchParams.set('otStage', String(stage));
      }
      yesUrl.searchParams.set('otAction', 'yes');
      noUrl.searchParams.set('otAction', 'no');
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/send-ot-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          kind: payload.kind === 'unit_head_request' || payload.kind === 'coo_request' || payload.kind === 'gp_forward'
            ? 'approval_request' : payload.kind === 'rejected' ? 'sent_back' : payload.kind,
          unitName,
          to: payload.recipients,
          stageLabel: payload.request.status,
          request: {
            reqNo: payload.request.id,
            date: payload.request.date,
            department: payload.request.department,
            departments: payload.request.departments.map(department => ({
              department: department.department,
              window: department.otTimeWindow,
              hours: department.otHours,
              ms: department.msHeadcount,
              nms: department.nmsHeadcount,
              worker: department.workerHeadcount,
              totalManpower: department.totalManpower,
              manHours: department.totalOTHours,
            })),
            window: payload.request.otTimeWindow,
            hours: payload.request.otHours,
            ms: payload.request.msHeadcount,
            nms: payload.request.nmsHeadcount,
            worker: payload.request.workerHeadcount,
            totalManpower: payload.request.msHeadcount + payload.request.nmsHeadcount + payload.request.workerHeadcount,
            manHours: payload.request.totalOTHours,
            ieRemarks: payload.request.remarks,
            submittedBy: payload.request.createdBy,
            status: payload.request.status,
          },
          portalUrl: portalUrl.toString(),
          ...(stage ? { actions: { yesUrl: yesUrl.toString(), noUrl: noUrl.toString() } } : {}),
          ...(payload.comment ? { comment: { by: currentUser.name, text: payload.comment } } : {}),
        }),
      });
      const result = await response.json() as { sent?: boolean; reason?: string; error?: string };
      if (!response.ok || !result.sent) throw new Error(result.error || result.reason || `HTTP ${response.status}`);
    } catch (e) {
      setEmailError(`OT email was not sent: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // ---- Save request ----
  const saveRequest = async (request: OTRequest): Promise<boolean> => {
    setSaving(true);
    try {
      const saved = await fsSet(`ot_requests_${safeUnitId}`, request.id, request);
      if (!saved) {
        throw new Error('Could not save the OT request to Firestore.');
      }
      return true;
    } catch (e) {
      console.error('Save failed:', e);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // ---- Create new request (Stage 1) ----
  const handleCreateRequest = async () => {
    if (!hasStageActionAccess(1)) { onNotify(stageLockMessage(1), 'error'); return; }
    if (!formDepartments.length || formDepartments.some(row => !row.department.trim())) {
      onNotify?.('Please select a department for every row.', 'error');
      return;
    }
    if (formDepartments.some(row => !row.startTime || !row.endTime || row.otHours <= 0)) {
      onNotify?.('Please choose a valid start and end time for every department.', 'error');
      return;
    }
    if (formGrandTotals.manpower === 0) {
      onNotify?.('Please enter at least one headcount.', 'error');
      return;
    }

    const totalOTHours = formGrandTotals.manHours;
    const requestDepartments = formDepartments.map(row => ({
      ...row,
      department: row.department.trim(),
      otTimeWindow: formatOTWindow(row.startTime, row.endTime),
    }));
    const employeesTotalOT = uploadedEmployees.reduce((sum, e) => sum + e.otHours, 0);
    const employeesTotalAmount = uploadedEmployees.reduce((sum, e) => sum + e.otAmount, 0);
    const employeesTiffinCount = uploadedEmployees.reduce((sum, e) => sum + e.tiffinCount, 0);
    const employeesTiffinCost = uploadedEmployees.reduce((sum, e) => sum + e.tiffinCost, 0);

    const request: OTRequest = {
      id: generateId(),
      unitId,
      unitName,
      date: formDate,
      department: requestDepartments.map(row => row.department).join(', '),
      departments: requestDepartments,
      otTimeWindow: requestDepartments.map(row => `${row.department}: ${row.otTimeWindow}`).join('; '),
      otHours: requestDepartments.reduce((sum, row) => sum + row.otHours, 0),
      msHeadcount: formGrandTotals.ms,
      nmsHeadcount: formGrandTotals.nms,
      workerHeadcount: formGrandTotals.worker,
      remarks: formRemarks.trim(),
      status: 'Pending GP Verification',
      currentStage: 1,
      employees: uploadedEmployees,
      tiffinRate,
      tiffinThreshold,
      totalOTHours: employeesTotalOT || totalOTHours,
      totalOTAmount: employeesTotalAmount,
      totalTiffinCount: employeesTiffinCount,
      totalTiffinCost: employeesTiffinCost,
      flow: {
        gpVerified: false, gpVerifiedBy: '', gpVerifiedAt: '', gpJustification: '',
        unitHeadAcknowledged: false, unitHeadAckBy: '', unitHeadAckAt: '',
        unitHeadAckComment: '', unitHeadAckDecision: '',
        cooApproved: false, cooApprovedBy: '', cooApprovedAt: '',
        cooApprovalComment: '', cooDecision: '',
      },
      comments: [],
      createdBy: currentUser.name,
      createdByEmail: currentUser.email,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const saved = await saveRequest(request);
    if (saved) {
      setRequests(prev => [request, ...prev]);
      // Send email to GP team
      if (emailConfig.gpTeam.length > 0) {
        await sendOTEmail({
          kind: 'approval_request',
          request,
          recipients: emailConfig.gpTeam,
        });
      }
      onNotify?.('Request created and pending GP Team verification.', 'success');
      // Reset form
      setUploadedEmployees([]);
      setFormDepartments([createDepartmentRow()]);
      setCustomDepartmentRowId(null);
      setCustomDepartmentDraft('');
      setFormRemarks('');
      setActiveTab('requests');
    } else {
      onNotify?.('Failed to save request.', 'error');
    }
  };

  // ---- Open approval modal ----
  const openApprovalModal = (requestId: string, action: 'yes' | 'no', stage: number) => {
    if (!hasStageActionAccess(stage)) { onNotify(stageLockMessage(stage), 'error'); return; }
    setApprovalComment('');
    setShowApprovalModal({ requestId, action, stage });
  };

  // ---- Handle approval action ----
  const handleApprovalSubmit = async () => {
    if (!showApprovalModal) return;
    const { requestId, action, stage } = showApprovalModal;
    if (!hasStageActionAccess(stage)) {
      setShowApprovalModal(null);
      onNotify(stageLockMessage(stage), 'error');
      return;
    }
    const request = requests.find(r => r.id === requestId);
    if (!request) return;
    if (getRequestActionStage(request.status) !== stage) {
      setShowApprovalModal(null);
      onNotify('This OT request is no longer at the stage selected for this action.', 'error');
      return;
    }

    // Validation
    if (action === 'no' && !approvalComment.trim()) {
      onNotify?.('Comment is mandatory when rejecting.', 'error');
      return;
    }

    const now = new Date().toISOString();
    const updated: OTRequest = { ...request, flow: { ...request.flow }, updatedAt: now };
    let emailToSend: { kind: 'unit_head_request' | 'coo_request' | 'sent_back' | 'final_approved'; recipients: string[] } | null = null;
    const newComment: OTComment = {
      id: generateId(),
      stage: `stage_${stage}`,
      stageName: WORKFLOW_STAGES[stage - 1]?.name || `Stage ${stage}`,
      action: action === 'yes' ? 'approved' : 'rejected',
      comment: approvalComment.trim(),
      actor: currentUser.name,
      actorEmail: currentUser.email,
      role: currentUser.role,
      timestamp: now,
    };

    if (stage === 2) {
      // GP Team verification
      if (action === 'yes') {
        if (!approvalComment.trim()) {
          onNotify?.('Proper Justification is mandatory for GP verification.', 'error');
          return;
        }
        updated.flow.gpVerified = true;
        updated.flow.gpVerifiedBy = currentUser.name;
        updated.flow.gpVerifiedAt = now;
        updated.flow.gpJustification = approvalComment.trim();
        updated.status = 'Pending Unit Head Acknowledgement';
        updated.currentStage = 3;
        updated.comments = [...request.comments, newComment];
        // Email Unit Head & HR Head
        const recipients = [...emailConfig.unitOpHead, ...emailConfig.unitHrHead];
        if (recipients.length > 0) {
          emailToSend = { kind: 'unit_head_request', recipients };
        }
      } else {
        // GP rejects
        updated.status = 'Sent Back to GP';
        updated.currentStage = 1;
        updated.sentBackReason = approvalComment.trim();
        updated.comments = [...request.comments, newComment];
      }
    } else if (stage === 3) {
      // Unit Head acknowledgement
      if (action === 'yes') {
        updated.flow.unitHeadAcknowledged = true;
        updated.flow.unitHeadAckBy = currentUser.name;
        updated.flow.unitHeadAckAt = now;
        updated.flow.unitHeadAckComment = approvalComment.trim();
        updated.flow.unitHeadAckDecision = 'yes';
        updated.status = 'Pending COO Approval';
        updated.currentStage = 4;
        updated.comments = [...request.comments, newComment];
        // Email COO
        if (emailConfig.coo.length > 0) {
          emailToSend = { kind: 'coo_request', recipients: emailConfig.coo };
        }
      } else {
        updated.flow.unitHeadAcknowledged = true;
        updated.flow.unitHeadAckBy = currentUser.name;
        updated.flow.unitHeadAckAt = now;
        updated.flow.unitHeadAckComment = approvalComment.trim();
        updated.flow.unitHeadAckDecision = 'no';
        updated.status = 'Sent Back to GP';
        updated.currentStage = 1;
        updated.sentBackReason = approvalComment.trim();
        updated.comments = [...request.comments, newComment];
        // Email GP Team
        if (emailConfig.gpTeam.length > 0) {
          emailToSend = { kind: 'sent_back', recipients: emailConfig.gpTeam };
        }
      }
    } else if (stage === 4) {
      // COO approval
      if (action === 'yes') {
        updated.flow.cooApproved = true;
        updated.flow.cooApprovedBy = currentUser.name;
        updated.flow.cooApprovedAt = now;
        updated.flow.cooApprovalComment = approvalComment.trim();
        updated.flow.cooDecision = 'yes';
        updated.status = 'Approved';
        updated.currentStage = 5;
        updated.comments = [...request.comments, newComment];
        // Email final approval to Compliance, Admin, CP, Others
        const recipients = [
          ...emailConfig.complianceEmails,
          ...emailConfig.adminEmails,
          ...emailConfig.cpEmails,
          ...emailConfig.othersEmails,
        ];
        if (recipients.length > 0) {
          emailToSend = { kind: 'final_approved', recipients };
        }
      } else {
        updated.flow.cooApproved = true;
        updated.flow.cooApprovedBy = currentUser.name;
        updated.flow.cooApprovedAt = now;
        updated.flow.cooApprovalComment = approvalComment.trim();
        updated.flow.cooDecision = 'no';
        updated.status = 'Sent Back to GP';
        updated.currentStage = 1;
        updated.sentBackReason = approvalComment.trim();
        updated.comments = [...request.comments, newComment];
        // Email GP Team
        if (emailConfig.gpTeam.length > 0) {
          emailToSend = { kind: 'sent_back', recipients: emailConfig.gpTeam };
        }
      }
    }

    const saved = await saveRequest(updated);
    if (saved) {
      setRequests(prev => prev.map(r => r.id === updated.id ? updated : r));
      if (emailToSend) {
        await sendOTEmail({ ...emailToSend, request: updated, comment: approvalComment.trim() });
      }
      onNotify?.(
        action === 'yes' ? 'Approval recorded.' : 'Rejection recorded and sent back.',
        action === 'yes' ? 'success' : 'info',
      );
    } else {
      onNotify?.('Failed to save approval decision.', 'error');
    }

    setShowApprovalModal(null);
    setApprovalComment('');
  };

  // ---- Save email config ----
  const handleSaveEmailConfig = async () => {
    if (!canManageEmailConfig) { onNotify('Only SUPER_ADMIN or users with module edit access can change email settings.', 'error'); return; }
    const saved = await fsSet(`ot_email_config_${safeUnitId}`, 'config', {
      ieTeam: emailConfig.ieTeam,
      gpTeam: emailConfig.gpTeam,
      unitOpHead: emailConfig.unitOpHead,
      unitHrHead: emailConfig.unitHrHead,
      coo: emailConfig.coo,
      gpEmails: emailConfig.gpTeam,
      unitHeadEmails: emailConfig.unitOpHead,
      hrHeadEmails: emailConfig.unitHrHead,
      cooEmails: emailConfig.coo,
      complianceEmails: emailConfig.complianceEmails,
      adminEmails: emailConfig.adminEmails,
      cpEmails: emailConfig.cpEmails,
      othersEmails: emailConfig.othersEmails,
    });
    if (saved) {
      onNotify?.('Email routing configuration saved.', 'success');
      setShowEmailConfig(false);
    } else {
      onNotify?.('Failed to save email configuration.', 'error');
    }
  };

  // ---- Export to CSV ----
  const handleExportCSV = () => {
    const headers = [
      'Date', 'Department', 'OT Time Window', 'Status',
      'MS Headcount', 'NMS Headcount', 'Worker Headcount',
      'Total OT Hours', 'Total OT Amount (BDT)',
      'Tiffin Count', 'Tiffin Cost (BDT)',
      'Created By', 'Created At',
    ];
    const rows = filteredRequests.map(r => [
      r.date, r.department, r.otTimeWindow, r.status,
      r.msHeadcount, r.nmsHeadcount, r.workerHeadcount,
      fmt(r.totalOTHours), fmt(r.totalOTAmount),
      r.totalTiffinCount, fmt(r.totalTiffinCost),
      r.createdBy, formatDateTime(r.createdAt),
    ]);
    const csv = [
      headers.join(','),
      ...rows.map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')),
    ].join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ot_monitoring_${unitId}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('CSV exported.', 'success');
  };

  // ---- Print ----
  const handlePrint = () => {
    window.print();
  };

  // ============================================================
  // RENDER HELPERS
  // ============================================================
  const getStatusBadgeStyle = (status: OTStatus) => {
    switch (status) {
      case 'Approved': return { bg: S.successBg, text: S.successText };
      case 'Rejected': return { bg: S.dangerBg, text: S.dangerText };
      case 'Sent Back to GP': return { bg: S.warningBg, text: S.warningText };
      case 'Pending COO Approval': return { bg: S.infoBg, text: S.infoText };
      default: return { bg: S.warningBg, text: S.warningText };
    }
  };

  const getStageIndex = (status: OTStatus): number => {
    switch (status) {
      case 'Pending GP Verification': return 1;
      case 'Pending Unit Head Acknowledgement': return 2;
      case 'Pending COO Approval': return 3;
      case 'Approved': return 4;
      case 'Sent Back to GP': return 1;
      case 'Rejected': return 4;
      default: return 1;
    }
  };

  // ============================================================
  // RENDER: DASHBOARD TAB
  // ============================================================
  const renderDashboard = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px' }}>
        <KPICard
          icon={<Users size={20} />}
          label="MS / NMS / Worker"
          value={`${kpiStats.totalMS} / ${kpiStats.totalNMS} / ${kpiStats.totalWorker}`}
          sub="Total Headcount"
          S={S}
        />
        <KPICard
          icon={<Clock size={20} />}
          label="Total OT Hours"
          value={fmt(kpiStats.totalOTHours, 0)}
          sub={`${fmtBDT(kpiStats.totalOTAmount)} OT Cost`}
          S={S}
        />
        <KPICard
          icon={<Utensils size={20} />}
          label="Tiffin Packets"
          value={fmt(kpiStats.totalTiffinCount, 0)}
          sub={`${fmtBDT(kpiStats.totalTiffinCost)} Tiffin Cost`}
          S={S}
        />
        <KPICard
          icon={<ClipboardList size={20} />}
          label="Requests"
          value={String(kpiStats.total)}
          sub={`${kpiStats.pending} Pending · ${kpiStats.approved} Approved`}
          S={S}
        />
      </div>

      {/* Charts Row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        {/* Bar Chart - Department-wise OT */}
        <div style={{ background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '14px', fontWeight: 600, color: S.textPrimary, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BarChart3 size={16} /> Department-wise OT Hours
          </h3>
          {departmentChartData.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: S.textSecondary, fontSize: '13px' }}>
              No data yet
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {departmentChartData.map(d => {
                const maxHours = Math.max(...departmentChartData.map(x => x.hours), 1);
                const pct = (d.hours / maxHours) * 100;
                return (
                  <div key={d.dept}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px', color: S.textPrimary }}>
                      <span>{d.dept}</span>
                      <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmt(d.hours, 0)} hrs</span>
                    </div>
                    <div style={{ height: '8px', background: S.pillInactive, borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: S.accent, borderRadius: '4px', transition: 'width 0.3s' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Donut Chart - MS vs NMS vs Worker */}
        <div style={{ background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '14px', fontWeight: 600, color: S.textPrimary, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PieChart size={16} /> Staff Category Distribution
          </h3>
          {staffCategoryData.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: S.textSecondary, fontSize: '13px' }}>
              No data yet
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
              <div style={{ position: 'relative', width: '120px', height: '120px', flexShrink: 0 }}>
                <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                  {(() => {
                    const total = staffCategoryData.reduce((sum, d) => sum + d.value, 0);
                    let offset = 0;
                    return staffCategoryData.map((d, i) => {
                      const pct = (d.value / total) * 100;
                      const dash = `${pct} ${100 - pct}`;
                      const circle = (
                        <circle
                          key={i}
                          cx="18" cy="18" r="15.9155"
                          fill="none"
                          stroke={d.color}
                          strokeWidth="3"
                          strokeDasharray={dash}
                          strokeDashoffset={-offset}
                        />
                      );
                      offset += pct;
                      return circle;
                    });
                  })()}
                </svg>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                {staffCategoryData.map(d => {
                  const total = staffCategoryData.reduce((sum, x) => sum + x.value, 0);
                  const pct = total > 0 ? ((d.value / total) * 100).toFixed(1) : '0';
                  return (
                    <div key={d.label} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
                      <div style={{ width: '10px', height: '10px', borderRadius: '2px', background: d.color, flexShrink: 0 }} />
                      <span style={{ color: S.textPrimary, flex: 1 }}>{d.label}</span>
                      <span style={{ fontWeight: 600, color: S.textPrimary, fontVariantNumeric: 'tabular-nums' }}>{d.value} ({pct}%)</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Requests */}
      <div style={{ background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px', padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: S.textPrimary }}>Recent Requests</h3>
          <button
            onClick={() => setActiveTab('requests')}
            style={{
              background: 'none', border: 'none', color: S.accent, fontSize: '12px',
              fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px',
            }}
          >
            View All <ArrowRight size={12} />
          </button>
        </div>
        {requests.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: S.textSecondary, fontSize: '13px' }}>
            No OT requests yet. Create your first request to get started.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {requests.slice(0, 5).map(r => {
              const badge = getStatusBadgeStyle(r.status);
              return (
                <div
                  key={r.id}
                  onClick={() => { setSelectedRequest(r); setShowRequestDetail(true); }}
                  style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '12px', background: S.tableRowHover, borderRadius: '8px',
                    cursor: 'pointer', fontSize: '13px',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontWeight: 600, color: S.textPrimary }}>{r.department}</span>
                    <span style={{ fontSize: '11px', color: S.textSecondary }}>{formatDate(r.date)} · {r.otTimeWindow}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '11px', color: S.textSecondary, fontVariantNumeric: 'tabular-nums' }}>
                      {r.msHeadcount + r.nmsHeadcount + r.workerHeadcount} emp · {fmt(r.totalOTHours, 0)} hrs
                    </span>
                    <span style={{
                      padding: '3px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: 600,
                      background: badge.bg, color: badge.text, whiteSpace: 'nowrap',
                    }}>
                      {r.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  // ============================================================
  // RENDER: REQUESTS TAB
  // ============================================================
  const renderRequests = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Filter Bar */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: S.textSecondary }} />
          <input
            type="text"
            placeholder="Search department, date, status..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{
              width: '100%', padding: '8px 12px 8px 32px', fontSize: '13px',
              background: S.inputBg, border: `1px solid ${S.inputBorder}`,
              borderRadius: '8px', color: S.textPrimary, outline: 'none',
            }}
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          style={{
            padding: '8px 12px', fontSize: '13px', background: S.inputBg,
            border: `1px solid ${S.inputBorder}`, borderRadius: '8px',
            color: S.textPrimary, outline: 'none', cursor: 'pointer',
          }}
        >
          <option value="all">All Statuses</option>
          <option value="Pending GP Verification">Pending GP Verification</option>
          <option value="Pending Unit Head Acknowledgement">Pending Unit Head Ack</option>
          <option value="Pending COO Approval">Pending COO Approval</option>
          <option value="Sent Back to GP">Sent Back to GP</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
        </select>
        <button
          onClick={handleExportCSV}
          style={{
            display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
            background: S.pillInactive, border: `1px solid ${S.inputBorder}`,
            borderRadius: '8px', color: S.textPrimary, fontSize: '13px',
            fontWeight: 500, cursor: 'pointer',
          }}
        >
          <Download size={14} /> Export
        </button>
        <button
          onClick={handlePrint}
          style={{
            display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
            background: S.pillInactive, border: `1px solid ${S.inputBorder}`,
            borderRadius: '8px', color: S.textPrimary, fontSize: '13px',
            fontWeight: 500, cursor: 'pointer',
          }}
        >
          <Printer size={14} /> Print
        </button>
      </div>

      {/* Requests Table */}
      <div style={{ background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px', overflow: 'hidden' }}>
        {filteredRequests.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: S.textSecondary, fontSize: '13px' }}>
            No requests found. Adjust filters or create a new request.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: S.tableHeader }}>
                  {['Date', 'Department', 'OT Window', 'MS/NMS/Wkr', 'OT Hours', 'OT Amount', 'Tiffin', 'Status', 'Actions'].map(h => (
                    <th key={h} style={{
                      padding: '10px 12px', textAlign: 'left', fontWeight: 600,
                      color: S.textSecondary, fontSize: '11px', textTransform: 'uppercase',
                      letterSpacing: '0.5px', whiteSpace: 'nowrap',
                    }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRequests.map(r => {
                  const badge = getStatusBadgeStyle(r.status);
                  const actionStage = getRequestActionStage(r.status);
                  return (
                    <tr
                      key={r.id}
                      style={{ borderTop: `1px solid ${S.cardBorder}`, transition: 'background 0.15s' }}
                      onMouseEnter={e => (e.currentTarget.style.background = S.tableRowHover)}
                      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td style={{ padding: '10px 12px', color: S.textPrimary, whiteSpace: 'nowrap' }}>{formatDate(r.date)}</td>
                      <td style={{ padding: '10px 12px', color: S.textPrimary, fontWeight: 500 }}>{r.department}</td>
                      <td style={{ padding: '10px 12px', color: S.textSecondary, fontSize: '12px', whiteSpace: 'nowrap' }}>{r.otTimeWindow}</td>
                      <td style={{ padding: '10px 12px', color: S.textPrimary, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {r.msHeadcount} / {r.nmsHeadcount} / {r.workerHeadcount}
                      </td>
                      <td style={{ padding: '10px 12px', color: S.textPrimary, fontVariantNumeric: 'tabular-nums' }}>{fmt(r.totalOTHours, 0)}</td>
                      <td style={{ padding: '10px 12px', color: S.textPrimary, fontVariantNumeric: 'tabular-nums' }}>{fmtBDT(r.totalOTAmount)}</td>
                      <td style={{ padding: '10px 12px', color: S.textPrimary, fontVariantNumeric: 'tabular-nums' }}>{r.totalTiffinCount} ({fmtBDT(r.totalTiffinCost)})</td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          padding: '3px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: 600,
                          background: badge.bg, color: badge.text, whiteSpace: 'nowrap',
                        }}>
                          {r.status}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <ActionButton
                            icon={<Eye size={14} />}
                            onClick={() => { setSelectedRequest(r); setShowRequestDetail(true); }}
                            title="View Details"
                            S={S}
                          />
                          {hasStageActionAccess(2) && r.status === 'Pending GP Verification' && (
                            <>
                              <ActionButton
                                icon={<CheckCircle2 size={14} />}
                                onClick={() => openApprovalModal(r.id, 'yes', 2)}
                                title="Verify (Yes)"
                                S={S}
                                color={S.accent}
                              />
                              <ActionButton
                                icon={<XCircle size={14} />}
                                onClick={() => openApprovalModal(r.id, 'no', 2)}
                                title="Reject (No)"
                                S={S}
                                color="#DC2626"
                              />
                            </>
                          )}
                          {hasStageActionAccess(3) && r.status === 'Pending Unit Head Acknowledgement' && (
                            <>
                              <ActionButton
                                icon={<CheckCircle2 size={14} />}
                                onClick={() => openApprovalModal(r.id, 'yes', 3)}
                                title="Acknowledge (Yes)"
                                S={S}
                                color={S.accent}
                              />
                              <ActionButton
                                icon={<XCircle size={14} />}
                                onClick={() => openApprovalModal(r.id, 'no', 3)}
                                title="Reject (No)"
                                S={S}
                                color="#DC2626"
                              />
                            </>
                          )}
                          {hasStageActionAccess(4) && r.status === 'Pending COO Approval' && (
                            <>
                              <ActionButton
                                icon={<CheckCircle2 size={14} />}
                                onClick={() => openApprovalModal(r.id, 'yes', 4)}
                                title="Approve (Yes)"
                                S={S}
                                color={S.accent}
                              />
                              <ActionButton
                                icon={<XCircle size={14} />}
                                onClick={() => openApprovalModal(r.id, 'no', 4)}
                                title="Reject (No)"
                                S={S}
                                color="#DC2626"
                              />
                            </>
                          )}
                          {actionStage !== null && !hasStageActionAccess(actionStage) && renderStageLock(actionStage)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );

  // ============================================================
  // RENDER: NEW REQUEST TAB
  // ============================================================
  const renderNewRequest = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Form Card */}
      <div style={{ background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px', padding: '24px' }}>
        <h3 style={{ margin: '0 0 20px', fontSize: '15px', fontWeight: 600, color: S.textPrimary, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Plus size={16} /> New Extra OT Request (Stage 1 — IE Team Entry)
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
          <FormField label="Date" S={S}>
            <input
              type="date"
              value={formDate}
              onChange={e => setFormDate(e.target.value)}
              style={inputStyle(S)}
            />
          </FormField>
        </div>

        <div style={{ height: '16px' }} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {formDepartments.map((row, index) => (
            <section key={row.id} style={{
              padding: '16px', border: `1px solid ${S.cardBorder}`, borderRadius: '10px',
              background: S.tableRowHover,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '14px' }}>
                <strong style={{ color: S.textPrimary, fontSize: '13px' }}>Department {index + 1}</strong>
                <button
                  type="button"
                  onClick={() => {
                    setFormDepartments(rows => rows.filter(item => item.id !== row.id));
                    if (customDepartmentRowId === row.id) {
                      setCustomDepartmentRowId(null);
                      setCustomDepartmentDraft('');
                    }
                  }}
                  aria-label={`Remove department ${index + 1}`}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '5px', padding: '6px 9px',
                    color: '#DC2626', background: 'transparent', border: `1px solid ${S.cardBorder}`,
                    borderRadius: '6px', cursor: 'pointer', fontSize: '12px',
                  }}
                >
                  <Trash2 size={13} /> Remove
                </button>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', marginBottom: '6px', color: S.textSecondary, fontSize: '12px', fontWeight: 600 }}>
                  Department
                </label>
                <select
                  value={row.department || (customDepartmentRowId === row.id ? '__add_custom__' : '')}
                  onChange={e => {
                    if (e.target.value === '__add_custom__') {
                      setCustomDepartmentRowId(row.id);
                      setCustomDepartmentDraft('');
                    } else {
                      setCustomDepartmentRowId(current => current === row.id ? null : current);
                      updateDepartmentRow(row.id, { department: e.target.value });
                    }
                  }}
                  style={{ ...inputStyle(S), cursor: 'pointer' }}
                >
                  <option value="">Select a department...</option>
                  {PRESET_DEPARTMENTS.map(department => <option key={department} value={department}>{department}</option>)}
                  {customDepartments.map(department => <option key={department} value={department}>{department}</option>)}
                  <option value="__add_custom__">+ Add Custom Department...</option>
                </select>
                {customDepartmentRowId === row.id && (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    <input
                      type="text"
                      value={customDepartmentDraft}
                      onChange={e => setCustomDepartmentDraft(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') addCustomDepartment(row.id); }}
                      placeholder="Type a department or line name"
                      style={inputStyle(S)}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => addCustomDepartment(row.id)}
                      style={{
                        padding: '8px 14px', color: '#FFFFFF', background: S.accent, border: 'none',
                        borderRadius: '7px', cursor: 'pointer', fontWeight: 600,
                      }}
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '12px' }}>
                <FormField label="Start Time" S={S}>
                  <input
                    type="time"
                    value={row.startTime}
                    onChange={e => updateDepartmentRow(row.id, { startTime: e.target.value })}
                    style={inputStyle(S)}
                  />
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {QUICK_TIMES.map(time => (
                      <button key={time} type="button" onClick={() => updateDepartmentRow(row.id, { startTime: time })} style={{
                        padding: '3px 6px', fontSize: '10px', color: S.textSecondary, background: S.cardBg,
                        border: `1px solid ${S.cardBorder}`, borderRadius: '12px', cursor: 'pointer',
                      }}>{formatPresetTime(time)}</button>
                    ))}
                  </div>
                </FormField>
                <FormField label="End Time" S={S}>
                  <input
                    type="time"
                    value={row.endTime}
                    onChange={e => updateDepartmentRow(row.id, { endTime: e.target.value })}
                    style={inputStyle(S)}
                  />
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {QUICK_TIMES.map(time => (
                      <button key={time} type="button" onClick={() => updateDepartmentRow(row.id, { endTime: time })} style={{
                        padding: '3px 6px', fontSize: '10px', color: S.textSecondary, background: S.cardBg,
                        border: `1px solid ${S.cardBorder}`, borderRadius: '12px', cursor: 'pointer',
                      }}>{formatPresetTime(time)}</button>
                    ))}
                  </div>
                </FormField>
                <FormField label="Auto OT Hours" S={S}>
                  <div style={{
                    ...inputStyle(S), boxSizing: 'border-box', minHeight: '36px',
                    display: 'flex', alignItems: 'center', fontWeight: 600,
                  }}>
                    {fmt(row.otHours, 2)} hrs
                  </div>
                  <div style={{ marginTop: '6px', color: S.textSecondary, fontSize: '11px' }}>{row.otTimeWindow || 'Choose both times'}</div>
                </FormField>
                <FormField label="Management Staff (MS)" S={S}>
                  <input type="number" min="0" step="1" value={row.msHeadcount} onChange={e => updateDepartmentRow(row.id, { msHeadcount: Math.max(0, Math.floor(n(e.target.value))) })} style={inputStyle(S)} />
                </FormField>
                <FormField label="Non-Management Staff (NMS)" S={S}>
                  <input type="number" min="0" step="1" value={row.nmsHeadcount} onChange={e => updateDepartmentRow(row.id, { nmsHeadcount: Math.max(0, Math.floor(n(e.target.value))) })} style={inputStyle(S)} />
                </FormField>
                <FormField label="Worker" S={S}>
                  <input type="number" min="0" step="1" value={row.workerHeadcount} onChange={e => updateDepartmentRow(row.id, { workerHeadcount: Math.max(0, Math.floor(n(e.target.value))) })} style={inputStyle(S)} />
                </FormField>
              </div>
            </section>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setFormDepartments(rows => [...rows, createDepartmentRow()])}
          style={{
            display: 'flex', alignItems: 'center', gap: '6px', marginTop: '14px', padding: '9px 14px',
            color: S.accent, background: S.accentLight, border: `1px solid ${S.accent}`,
            borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600,
          }}
        >
          <Plus size={15} /> Add Another Department
        </button>

        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px',
          marginTop: '16px', padding: '16px', background: S.accentLight, border: `1px solid ${S.accent}`,
          borderRadius: '9px',
        }}>
          {[
            ['Total MS', formGrandTotals.ms],
            ['Total NMS', formGrandTotals.nms],
            ['Total Worker', formGrandTotals.worker],
            ['Total Manpower', formGrandTotals.manpower],
            ['Total OT Man-Hours', fmt(formGrandTotals.manHours, 2)],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <div style={{ color: S.textSecondary, fontSize: '11px' }}>{label}</div>
              <div style={{ color: S.textPrimary, fontSize: '15px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
            </div>
          ))}
        </div>

        <div style={{ height: '16px' }} />

        <FormField label="Remarks" S={S}>
          <textarea
            value={formRemarks}
            onChange={e => setFormRemarks(e.target.value)}
            placeholder="Any additional notes..."
            rows={2}
            style={{ ...inputStyle(S), resize: 'vertical' }}
          />
        </FormField>

        {/* Roster Summary */}
        {uploadedEmployees.length > 0 && (
          <div style={{
            marginTop: '20px', padding: '16px', background: S.accentLight,
            borderRadius: '8px', border: `1px solid ${S.accent}`,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h4 style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: S.textPrimary }}>
                Roster Summary ({uploadedEmployees.length} employees)
              </h4>
              <button
                onClick={() => { setUploadedEmployees([]); }}
                style={{
                  background: 'none', border: 'none', color: S.textSecondary,
                  cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px',
                }}
              >
                <Trash2 size={12} /> Clear
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', fontSize: '12px', color: S.textPrimary }}>
              <div>
                <div style={{ color: S.textSecondary, fontSize: '11px' }}>Total OT Hours</div>
                <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {fmt(uploadedEmployees.reduce((s, e) => s + e.otHours, 0), 0)} hrs
                </div>
              </div>
              <div>
                <div style={{ color: S.textSecondary, fontSize: '11px' }}>Total OT Amount</div>
                <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {fmtBDT(uploadedEmployees.reduce((s, e) => s + e.otAmount, 0))}
                </div>
              </div>
              <div>
                <div style={{ color: S.textSecondary, fontSize: '11px' }}>Tiffin Count</div>
                <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {uploadedEmployees.reduce((s, e) => s + e.tiffinCount, 0)}
                </div>
              </div>
              <div>
                <div style={{ color: S.textSecondary, fontSize: '11px' }}>Tiffin Cost</div>
                <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {fmtBDT(uploadedEmployees.reduce((s, e) => s + e.tiffinCost, 0))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: '12px', marginTop: '24px', justifyContent: 'flex-end' }}>
          <button
            onClick={() => setActiveTab('roster')}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
              background: S.pillInactive, border: `1px solid ${S.inputBorder}`,
              borderRadius: '8px', color: S.textPrimary, fontSize: '13px',
              fontWeight: 500, cursor: 'pointer',
            }}
          >
            <Upload size={14} /> Upload Roster
          </button>
          <button
            onClick={handleCreateRequest}
            disabled={saving}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
              background: S.accent, border: 'none', borderRadius: '8px',
              color: '#FFFFFF', fontSize: '13px', fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
            {saving ? 'Saving...' : 'Submit & Notify GP Team'}
          </button>
        </div>
      </div>
    </div>
  );

  // ============================================================
  // RENDER: ROSTER TAB (Employee-wise Extra OT Uploader)
  // ============================================================
  const renderRoster = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Upload Card */}
      <div style={{ background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px', padding: '24px' }}>
        <h3 style={{ margin: '0 0 16px', fontSize: '15px', fontWeight: 600, color: S.textPrimary, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileSpreadsheet size={16} /> Employee-wise Extra OT & Tiffin Uploader
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '16px' }}>
          <FormField label="Tiffin Rate (BDT)" S={S}>
            <input
              type="number"
              min="0"
              value={tiffinRate}
              onChange={e => setTiffinRate(n(e.target.value))}
              style={inputStyle(S)}
            />
          </FormField>
          <FormField label="Tiffin Eligibility Threshold (OT Hours ≥)" S={S}>
            <input
              type="number"
              step="0.5"
              min="0"
              value={tiffinThreshold}
              onChange={e => setTiffinThreshold(n(e.target.value))}
              style={inputStyle(S)}
            />
          </FormField>
        </div>

        {/* Upload area */}
        <div style={{
          border: `2px dashed ${S.cardBorder}`, borderRadius: '12px',
          padding: '32px', textAlign: 'center', background: S.tableRowHover,
        }}>
          <Upload size={32} style={{ color: S.textSecondary, marginBottom: '12px' }} />
          <div style={{ fontSize: '13px', color: S.textPrimary, marginBottom: '8px', fontWeight: 500 }}>
            Upload Excel / CSV file with employee OT data
          </div>
          <div style={{ fontSize: '11px', color: S.textSecondary, marginBottom: '16px' }}>
            Supported columns: Office ID/ID, OT Hours (required); Name, Designation, Department, OT Amount (optional)
          </div>
          <label style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px',
            padding: '10px 20px', background: S.accent, borderRadius: '8px',
            color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
          }}>
            <Upload size={14} /> Choose File
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        {/* Manual entry */}
        <div style={{ marginTop: '16px', display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <FormField label="Or enter Office ID manually" S={S}>
              <input
                type="text"
                value={manualOfficeId}
                onChange={e => setManualOfficeId(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleManualAdd(); }}
                placeholder="e.g., EKWL-001"
                style={inputStyle(S)}
              />
            </FormField>
          </div>
          <button
            onClick={handleManualAdd}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px',
              background: S.accentOrange, border: 'none', borderRadius: '8px',
              color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              marginBottom: '1px',
            }}
          >
            <Plus size={14} /> Add
          </button>
        </div>

        {/* Populate button */}
        {uploadedEmployees.length > 0 && (
          <div style={{ marginTop: '16px', display: 'flex', gap: '8px' }}>
            <button
              onClick={populateFormFromRoster}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
                background: S.accent, border: 'none', borderRadius: '8px',
                color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
              }}
            >
              <ArrowRight size={14} /> Populate Approval Request from Roster
            </button>
          </div>
        )}
      </div>

      {/* Employee List */}
      {uploadedEmployees.length > 0 && (
        <div style={{ background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px', overflow: 'hidden' }}>
          <div style={{
            padding: '14px 20px', borderBottom: `1px solid ${S.cardBorder}`,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <h4 style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: S.textPrimary }}>
              Uploaded Employees ({uploadedEmployees.length})
            </h4>
            <div style={{ fontSize: '12px', color: S.textSecondary, display: 'flex', gap: '16px' }}>
              <span>Total OT: <strong style={{ color: S.textPrimary }}>{fmt(uploadedEmployees.reduce((s, e) => s + e.otHours, 0), 0)} hrs</strong></span>
              <span>Total Amount: <strong style={{ color: S.textPrimary }}>{fmtBDT(uploadedEmployees.reduce((s, e) => s + e.otAmount, 0))}</strong></span>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: S.tableHeader }}>
                  {['Office ID', 'Name', 'Designation', 'Department', 'Category', 'Basic', 'OT Hours', 'OT Amount', 'Tiffin', ''].map(h => (
                    <th key={h} style={{
                      padding: '10px 12px', textAlign: 'left', fontWeight: 600,
                      color: S.textSecondary, fontSize: '10px', textTransform: 'uppercase',
                      letterSpacing: '0.5px', whiteSpace: 'nowrap',
                    }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {uploadedEmployees.map((emp, idx) => (
                  <tr key={idx} style={{ borderTop: `1px solid ${S.cardBorder}` }}>
                    <td style={{ padding: '8px 12px', color: S.textPrimary, fontWeight: 500, whiteSpace: 'nowrap' }}>{emp.officeId}</td>
                    <td style={{ padding: '8px 12px', color: S.textPrimary }}>{emp.name || '—'}</td>
                    <td style={{ padding: '8px 12px', color: S.textSecondary }}>{emp.designation || '—'}</td>
                    <td style={{ padding: '8px 12px', color: S.textSecondary }}>{emp.department || '—'}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <span style={{
                        padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 600,
                        background: emp.staffCategory === 'MS' ? S.accentLight : emp.staffCategory === 'NMS' ? S.infoBg : S.warningBg,
                        color: emp.staffCategory === 'MS' ? S.accent : emp.staffCategory === 'NMS' ? S.infoText : S.warningText,
                      }}>
                        {emp.staffCategory}
                      </span>
                    </td>
                    <td style={{ padding: '8px 12px', color: S.textPrimary, fontVariantNumeric: 'tabular-nums' }}>{fmtBDT(emp.basicSalary)}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={emp.otHours}
                        onChange={e => updateUploadedEmployee(idx, { otHours: n(e.target.value) })}
                        style={{
                          width: '70px', padding: '4px 6px', fontSize: '12px',
                          background: S.inputBg, border: `1px solid ${S.inputBorder}`,
                          borderRadius: '4px', color: S.textPrimary, outline: 'none',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      />
                    </td>
                    <td style={{ padding: '8px 12px', color: S.textPrimary, fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>
                      {fmtBDT(emp.otAmount)}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <span style={{
                        padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 600,
                        background: emp.tiffinEligible ? S.successBg : S.pillInactive,
                        color: emp.tiffinEligible ? S.successText : S.textSecondary,
                      }}>
                        {emp.tiffinEligible ? `1 × ${fmtBDT(emp.tiffinCost)}` : 'No'}
                      </span>
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <button
                        onClick={() => removeUploadedEmployee(idx)}
                        style={{
                          background: 'none', border: 'none', color: '#DC2626',
                          cursor: 'pointer', padding: '4px', borderRadius: '4px',
                        }}
                        title="Remove"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  // ============================================================
  // RENDER: REQUEST DETAIL MODAL
  // ============================================================
  const renderRequestDetail = () => {
    if (!selectedRequest || !showRequestDetail) return null;
    const r = selectedRequest;
    const badge = getStatusBadgeStyle(r.status);
    const currentStageIdx = getStageIndex(r.status);
    const actionStage = getRequestActionStage(r.status);

    return (
      <ModalOverlay onClose={() => setShowRequestDetail(false)} S={S}>
        <div style={{ maxWidth: '800px', width: '100%', maxHeight: '85vh', overflow: 'auto' }}>
          {/* Header */}
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '20px 24px', borderBottom: `1px solid ${S.cardBorder}`,
            position: 'sticky', top: 0, background: S.cardBg, zIndex: 1,
          }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: S.textPrimary }}>
                OT Request — {r.department}
              </h3>
              <div style={{ fontSize: '12px', color: S.textSecondary, marginTop: '4px' }}>
                {formatDate(r.date)} · {r.otTimeWindow} · Created by {r.createdBy}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{
                padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 600,
                background: badge.bg, color: badge.text,
              }}>
                {r.status}
              </span>
              <button
                onClick={() => setShowRequestDetail(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: S.textSecondary, padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div style={{ padding: '24px' }}>
            {/* 5-Step Visual Flow */}
            <div style={{ marginBottom: '24px' }}>
              <h4 style={{ margin: '0 0 16px', fontSize: '13px', fontWeight: 600, color: S.textPrimary }}>Approval Workflow</h4>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0' }}>
                {WORKFLOW_STAGES.map((stage, idx) => {
                  const isCompleted = idx < currentStageIdx;
                  const isCurrent = idx === currentStageIdx - 1;
                  const isRejected = r.status === 'Rejected';
                  return (
                    <React.Fragment key={stage.id}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
                        <div style={{
                          width: '32px', height: '32px', borderRadius: '50%',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: isCompleted ? S.accent : isCurrent ? (isRejected ? '#DC2626' : S.accentOrange) : S.pillInactive,
                          color: isCompleted || isCurrent ? '#FFFFFF' : S.textSecondary,
                          fontSize: '12px', fontWeight: 600,
                          border: isCurrent ? `2px solid ${S.accent}` : 'none',
                        }}>
                          {isCompleted ? <Check size={14} /> : stage.id}
                        </div>
                        <div style={{
                          fontSize: '10px', color: isCompleted || isCurrent ? S.textPrimary : S.textSecondary,
                          fontWeight: isCurrent ? 600 : 400, marginTop: '6px', textAlign: 'center',
                          maxWidth: '80px', lineHeight: 1.2,
                        }}>
                          {stage.label}
                        </div>
                      </div>
                      {idx < WORKFLOW_STAGES.length - 1 && (
                        <div style={{
                          height: '2px', flex: 1, marginTop: '-16px',
                          background: isCompleted ? S.accent : S.pillInactive,
                          minWidth: '20px',
                        }} />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '24px' }}>
              <SummaryCard label="MS" value={String(r.msHeadcount)} S={S} />
              <SummaryCard label="NMS" value={String(r.nmsHeadcount)} S={S} />
              <SummaryCard label="Worker" value={String(r.workerHeadcount)} S={S} />
              <SummaryCard label="OT Hours" value={fmt(r.totalOTHours, 0)} S={S} />
              <SummaryCard label="OT Amount" value={fmtBDT(r.totalOTAmount)} S={S} />
              <SummaryCard label="Tiffin Count" value={String(r.totalTiffinCount)} S={S} />
              <SummaryCard label="Tiffin Cost" value={fmtBDT(r.totalTiffinCost)} S={S} />
              <SummaryCard label="OT Window" value={r.otTimeWindow} S={S} />
            </div>

            {r.departments.length > 0 && (
              <div style={{ marginBottom: '20px', overflowX: 'auto' }}>
                <h4 style={{ margin: '0 0 10px', fontSize: '13px', fontWeight: 600, color: S.textPrimary }}>Department Breakdown</h4>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: S.tableHeader }}>
                      {['Department', 'OT Window', 'OT Hours', 'MS / NMS / Worker', 'Manpower', 'Man-Hours'].map(label => (
                        <th key={label} style={{ padding: '8px', textAlign: 'left', color: S.textSecondary, fontWeight: 600 }}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.departments.map(department => (
                      <tr key={department.id} style={{ borderTop: `1px solid ${S.cardBorder}` }}>
                        <td style={{ padding: '8px', color: S.textPrimary }}>{department.department}</td>
                        <td style={{ padding: '8px', color: S.textSecondary }}>{department.otTimeWindow}</td>
                        <td style={{ padding: '8px', color: S.textPrimary }}>{fmt(department.otHours, 2)}</td>
                        <td style={{ padding: '8px', color: S.textPrimary }}>
                          {department.msHeadcount} / {department.nmsHeadcount} / {department.workerHeadcount}
                        </td>
                        <td style={{ padding: '8px', color: S.textPrimary }}>{department.totalManpower}</td>
                        <td style={{ padding: '8px', color: S.textPrimary }}>{fmt(department.totalOTHours, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Remarks */}
            {r.remarks && (
              <div style={{ marginBottom: '20px', padding: '12px', background: S.tableRowHover, borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: S.textSecondary, marginBottom: '4px', fontWeight: 600 }}>Remarks</div>
                <div style={{ fontSize: '13px', color: S.textPrimary }}>{r.remarks}</div>
              </div>
            )}

            {/* GP Justification */}
            {r.flow.gpJustification && (
              <div style={{ marginBottom: '20px', padding: '12px', background: S.infoBg, borderRadius: '8px' }}>
                <div style={{ fontSize: '11px', color: S.infoText, marginBottom: '4px', fontWeight: 600 }}>
                  GP Justification (by {r.flow.gpVerifiedBy})
                </div>
                <div style={{ fontSize: '13px', color: S.textPrimary }}>{r.flow.gpJustification}</div>
              </div>
            )}

            {/* Audit Trail */}
            <div>
              <h4 style={{ margin: '0 0 12px', fontSize: '13px', fontWeight: 600, color: S.textPrimary, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MessageSquare size={14} /> Audit Log & Comments
              </h4>
              {r.comments.length === 0 ? (
                <div style={{ fontSize: '12px', color: S.textSecondary, padding: '12px', textAlign: 'center', background: S.tableRowHover, borderRadius: '8px' }}>
                  No comments yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {r.comments.map(c => (
                    <div key={c.id} style={{
                      padding: '10px 12px', background: S.tableRowHover, borderRadius: '8px',
                      borderLeft: `3px solid ${c.action === 'approved' ? S.accent : c.action === 'rejected' ? '#DC2626' : S.accentOrange}`,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: S.textPrimary }}>{c.actor}</span>
                        <span style={{ fontSize: '11px', color: S.textSecondary }}>{formatDateTime(c.timestamp)}</span>
                      </div>
                      <div style={{ fontSize: '11px', color: S.textSecondary, marginBottom: '4px' }}>
                        {c.stageName} · <span style={{
                          color: c.action === 'approved' ? S.accent : c.action === 'rejected' ? '#DC2626' : S.accentOrange,
                          fontWeight: 600,
                        }}>{c.action}</span>
                      </div>
                      {c.comment && (
                        <div style={{ fontSize: '12px', color: S.textPrimary }}>{c.comment}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Stage-specific Action Buttons */}
            {hasStageActionAccess(2) && r.status === 'Pending GP Verification' && (
              <div style={{ display: 'flex', gap: '12px', marginTop: '24px', justifyContent: 'flex-end' }}>
                <button
                  onClick={() => { setShowRequestDetail(false); openApprovalModal(r.id, 'no', 2); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
                    background: '#FEE2E2', border: 'none', borderRadius: '8px',
                    color: '#DC2626', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  <XCircle size={14} /> Reject
                </button>
                <button
                  onClick={() => { setShowRequestDetail(false); openApprovalModal(r.id, 'yes', 2); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
                    background: S.accent, border: 'none', borderRadius: '8px',
                    color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  <CheckCircle2 size={14} /> Verify & Forward
                </button>
              </div>
            )}

            {hasStageActionAccess(3) && r.status === 'Pending Unit Head Acknowledgement' && (
              <div style={{ display: 'flex', gap: '12px', marginTop: '24px', justifyContent: 'flex-end' }}>
                <button
                  onClick={() => { setShowRequestDetail(false); openApprovalModal(r.id, 'no', 3); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
                    background: '#FEE2E2', border: 'none', borderRadius: '8px',
                    color: '#DC2626', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  <XCircle size={14} /> Reject (Send Back)
                </button>
                <button
                  onClick={() => { setShowRequestDetail(false); openApprovalModal(r.id, 'yes', 3); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
                    background: S.accent, border: 'none', borderRadius: '8px',
                    color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  <CheckCircle2 size={14} /> Acknowledge & Forward
                </button>
              </div>
            )}

            {hasStageActionAccess(4) && r.status === 'Pending COO Approval' && (
              <div style={{ display: 'flex', gap: '12px', marginTop: '24px', justifyContent: 'flex-end' }}>
                <button
                  onClick={() => { setShowRequestDetail(false); openApprovalModal(r.id, 'no', 4); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
                    background: '#FEE2E2', border: 'none', borderRadius: '8px',
                    color: '#DC2626', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  <XCircle size={14} /> Reject
                </button>
                <button
                  onClick={() => { setShowRequestDetail(false); openApprovalModal(r.id, 'yes', 4); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 18px',
                    background: S.accent, border: 'none', borderRadius: '8px',
                    color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  <CheckCircle2 size={14} /> Final Approve
                </button>
              </div>
            )}
            {actionStage !== null && !hasStageActionAccess(actionStage) && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '24px' }}>
                {renderStageLock(actionStage)}
              </div>
            )}
          </div>
        </div>
      </ModalOverlay>
    );
  };

  // ============================================================
  // RENDER: APPROVAL MODAL
  // ============================================================
  const renderApprovalModal = () => {
    if (!showApprovalModal) return null;
    const { action, stage } = showApprovalModal;
    if (!hasStageActionAccess(stage)) return null;
    const isYes = action === 'yes';

    return (
      <ModalOverlay onClose={() => { setShowApprovalModal(null); setApprovalComment(''); }} S={S}>
        <div style={{ maxWidth: '480px', width: '100%' }}>
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '20px 24px', borderBottom: `1px solid ${S.cardBorder}`,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {isYes ? <CheckCircle2 size={20} style={{ color: S.accent }} /> : <XCircle size={20} style={{ color: '#DC2626' }} />}
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: S.textPrimary }}>
                {isYes ? 'Confirm Approval' : 'Confirm Rejection'}
              </h3>
            </div>
            <button
              onClick={() => { setShowApprovalModal(null); setApprovalComment(''); }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: S.textSecondary, padding: '4px' }}
            >
              <X size={18} />
            </button>
          </div>

          <div style={{ padding: '24px' }}>
            <div style={{
              padding: '12px', borderRadius: '8px', marginBottom: '16px',
              background: isYes ? S.successBg : S.dangerBg,
              fontSize: '12px', color: isYes ? S.successText : S.dangerText,
              display: 'flex', alignItems: 'flex-start', gap: '8px',
            }}>
              <Info size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                {isYes
                  ? `This will advance the request to the next stage.${stage === 4 ? ' The request will be marked as Approved and final emails will be sent.' : ''}`
                  : 'This will send the request back to the GP Team with your comment as the reason. A comment is mandatory.'}
              </span>
            </div>

            <FormField
              label={isYes
                ? (stage === 2 ? 'Proper Justification (mandatory)' : 'Comment (optional)')
                : 'Rejection Reason (mandatory)'}
              S={S}
            >
              <textarea
                value={approvalComment}
                onChange={e => setApprovalComment(e.target.value)}
                placeholder={isYes
                  ? (stage === 2 ? 'Why is Extra OT needed? (e.g., urgent shipment, production backlog)' : 'Any additional notes...')
                  : 'Explain why this request is being rejected...'}
                rows={3}
                style={{ ...inputStyle(S), resize: 'vertical' }}
              />
            </FormField>

            <div style={{ display: 'flex', gap: '12px', marginTop: '20px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => { setShowApprovalModal(null); setApprovalComment(''); }}
                style={{
                  padding: '10px 18px', background: S.pillInactive,
                  border: `1px solid ${S.inputBorder}`, borderRadius: '8px',
                  color: S.textPrimary, fontSize: '13px', fontWeight: 500, cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleApprovalSubmit}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  padding: '10px 18px',
                  background: isYes ? S.accent : '#DC2626',
                  border: 'none', borderRadius: '8px',
                  color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                }}
              >
                {isYes ? <Check size={14} /> : <Send size={14} />}
                {isYes ? 'Confirm & Forward' : 'Done & Send Back'}
              </button>
            </div>
          </div>
        </div>
      </ModalOverlay>
    );
  };

  // ============================================================
  // RENDER: EMAIL CONFIG MODAL
  // ============================================================
  const renderEmailConfig = () => {
    if (!showEmailConfig || !canManageEmailConfig) return null;

    const emailFields: { key: keyof OTEmailConfig; label: string; description: string }[] = [
      { key: 'ieTeam', label: 'IE Team', description: 'Authorized to create requests and submit roster details (Stage 1)' },
      { key: 'gpTeam', label: 'GP Team', description: 'Authorized for verification, justification, and send-back (Stage 2)' },
      { key: 'unitOpHead', label: 'Unit Operation Head', description: 'Authorized for request acknowledgement (Stage 3)' },
      { key: 'unitHrHead', label: 'Unit HR Head', description: 'Authorized for request acknowledgement (Stage 3)' },
      { key: 'coo', label: 'COO', description: 'Authorized for final approval or send-back (Stage 4)' },
      { key: 'complianceEmails', label: 'Corporate Compliance Team', description: 'Receives final approved summaries' },
      { key: 'adminEmails', label: 'Unit Admin Team', description: 'Receives final approved summaries' },
      { key: 'cpEmails', label: 'CP Team', description: 'Receives final approved summaries' },
      { key: 'othersEmails', label: 'Others', description: 'Additional recipients for final approved summaries' },
    ];

    return (
      <ModalOverlay onClose={() => setShowEmailConfig(false)} S={S}>
        <div style={{ maxWidth: '600px', width: '100%', maxHeight: '85vh', overflow: 'auto' }}>
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '20px 24px', borderBottom: `1px solid ${S.cardBorder}`,
            position: 'sticky', top: 0, background: S.cardBg, zIndex: 1,
          }}>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: S.textPrimary, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Mail size={16} /> Email Routing Setup — {unitName}
            </h3>
            <button
              onClick={() => setShowEmailConfig(false)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: S.textSecondary, padding: '4px' }}
            >
              <X size={18} />
            </button>
          </div>

          <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {emailFields.map(f => (
              <div key={f.key}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: S.textPrimary, marginBottom: '2px' }}>
                  {f.label}
                </div>
                <div style={{ fontSize: '11px', color: S.textSecondary, marginBottom: '6px' }}>
                  {f.description}
                </div>
                <textarea
                  value={emailConfig[f.key].join('\n')}
                  onChange={e => {
                    const emails = e.target.value.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
                    setEmailConfig(prev => ({ ...prev, [f.key]: emails }));
                  }}
                  placeholder="one@epyllion.com&#10;two@epyllion.com"
                  rows={2}
                  style={{ ...inputStyle(S), resize: 'vertical', fontSize: '12px' }}
                />
              </div>
            ))}

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowEmailConfig(false)}
                style={{
                  padding: '10px 18px', background: S.pillInactive,
                  border: `1px solid ${S.inputBorder}`, borderRadius: '8px',
                  color: S.textPrimary, fontSize: '13px', fontWeight: 500, cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEmailConfig}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  padding: '10px 18px', background: S.accent,
                  border: 'none', borderRadius: '8px', color: '#FFFFFF',
                  fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                }}
              >
                <Save size={14} /> Save Configuration
              </button>
            </div>
          </div>
        </div>
      </ModalOverlay>
    );
  };

  // ============================================================
  // MAIN RENDER
  // ============================================================
  if (loading) {
    return (
      <div style={{
        background: S.bg, minHeight: '400px', display: 'flex',
        alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
        gap: '12px', color: S.textSecondary,
      }}>
        <RefreshCw size={24} className="animate-spin" />
        <span style={{ fontSize: '13px' }}>Loading OT Monitoring data...</span>
      </div>
    );
  }

  return (
    <div style={{ background: S.bg, minHeight: '100%', padding: '20px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {notice && (
        <div role={notice.type === 'error' ? 'alert' : 'status'} style={{ marginBottom: 12, color: notice.type === 'error' ? '#DC2626' : S.textPrimary }}>
          {notice.message} <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">×</button>
        </div>
      )}
      {emailError && (
        <div role="alert" style={{ marginBottom: 12, color: '#DC2626' }}>
          {emailError} <button type="button" onClick={() => setEmailError('')} aria-label="Dismiss email error">×</button>
        </div>
      )}
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: S.textPrimary, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={20} style={{ color: S.accent }} /> Over Time (OT) Monitoring
          </h2>
          <div style={{ fontSize: '12px', color: S.textSecondary, marginTop: '2px' }}>
            {unitName} · 5-Stage Approval Workflow
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          {canManageEmailConfig && <button
            onClick={() => setShowEmailConfig(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
              background: S.cardBg, border: `1px solid ${S.cardBorder}`,
              borderRadius: '8px', color: S.textPrimary, fontSize: '12px',
              fontWeight: 500, cursor: 'pointer',
            }}
          >
            <Mail size={14} /> Email Setup
          </button>}
          {hasStageActionAccess(1) ? <>
          <button
            onClick={() => { setActiveTab('roster'); }}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
              background: S.cardBg, border: `1px solid ${S.cardBorder}`,
              borderRadius: '8px', color: S.textPrimary, fontSize: '12px',
              fontWeight: 500, cursor: 'pointer',
            }}
          >
            <Upload size={14} /> Upload Roster
          </button>
          <button
            onClick={() => { setActiveTab('new-request'); }}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
              background: S.accent, border: 'none', borderRadius: '8px',
              color: '#FFFFFF', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
            }}
          >
            <Plus size={14} /> New Request
          </button>
          </> : renderStageLock(1)}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '20px', borderBottom: `1px solid ${S.cardBorder}`, paddingBottom: '0' }}>
        {[
          { id: 'dashboard' as const, label: 'Dashboard', icon: <BarChart3 size={14} /> },
          { id: 'requests' as const, label: 'Requests', icon: <ClipboardList size={14} /> },
          { id: 'new-request' as const, label: 'New Request', icon: <Plus size={14} /> },
          { id: 'roster' as const, label: 'Roster Upload', icon: <Upload size={14} /> },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              padding: '10px 16px', background: 'none',
              border: 'none', borderBottom: activeTab === tab.id ? `2px solid ${S.accent}` : '2px solid transparent',
              color: activeTab === tab.id ? S.accent : S.textSecondary,
              fontSize: '13px', fontWeight: activeTab === tab.id ? 600 : 500,
              cursor: 'pointer', transition: 'all 0.15s',
            }}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'dashboard' && renderDashboard()}
      {activeTab === 'requests' && renderRequests()}
      {activeTab === 'new-request' && (hasStageActionAccess(1) ? renderNewRequest() : (
        <div style={{ padding: '24px', textAlign: 'center', background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px' }}>
          {renderStageLock(1)}
        </div>
      ))}
      {activeTab === 'roster' && (hasStageActionAccess(1) ? renderRoster() : (
        <div style={{ padding: '24px', textAlign: 'center', background: S.cardBg, border: `1px solid ${S.cardBorder}`, borderRadius: '12px' }}>
          {renderStageLock(1)}
        </div>
      ))}

      {/* Modals */}
      {renderRequestDetail()}
      {renderApprovalModal()}
      {canManageEmailConfig && renderEmailConfig()}

      {/* Print styles */}
      <style>{`
        @media print {
          body { background: white !important; }
          button { display: none !important; }
        }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .animate-spin { animation: spin 1s linear infinite; }
      `}</style>
    </div>
  );
};

// ============================================================
// SUB-COMPONENTS
// ============================================================
const KPICard: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  S: typeof THEME_STYLES['epyllion_minimal'];
}> = ({ icon, label, value, sub, S }) => (
  <div style={{
    background: S.cardBg, border: `1px solid ${S.cardBorder}`,
    borderRadius: '12px', padding: '16px',
  }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
      <div style={{
        width: '32px', height: '32px', borderRadius: '8px',
        background: S.accentLight, display: 'flex', alignItems: 'center',
        justifyContent: 'center', color: S.accent,
      }}>
        {icon}
      </div>
      <span style={{ fontSize: '11px', color: S.textSecondary, fontWeight: 500 }}>{label}</span>
    </div>
    <div style={{ fontSize: '20px', fontWeight: 700, color: S.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
      {value}
    </div>
    <div style={{ fontSize: '11px', color: S.textSecondary, marginTop: '2px' }}>{sub}</div>
  </div>
);

const SummaryCard: React.FC<{
  label: string;
  value: string;
  S: typeof THEME_STYLES['epyllion_minimal'];
}> = ({ label, value, S }) => (
  <div style={{
    background: S.tableRowHover, borderRadius: '8px', padding: '10px 12px',
    display: 'flex', flexDirection: 'column', gap: '2px',
  }}>
    <span style={{ fontSize: '10px', color: S.textSecondary, textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600 }}>
      {label}
    </span>
    <span style={{ fontSize: '14px', fontWeight: 700, color: S.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
      {value}
    </span>
  </div>
);

const FormField: React.FC<{
  label: string;
  children: React.ReactNode;
  S: typeof THEME_STYLES['epyllion_minimal'];
}> = ({ label, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
    <label style={{ fontSize: '11px', fontWeight: 600, color: '#64748B' }}>{label}</label>
    {children}
  </div>
);

const ActionButton: React.FC<{
  icon: React.ReactNode;
  onClick: () => void;
  title: string;
  S: typeof THEME_STYLES['epyllion_minimal'];
  color?: string;
}> = ({ icon, onClick, title, S, color }) => (
  <button
    onClick={onClick}
    title={title}
    style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      width: '28px', height: '28px', borderRadius: '6px',
      background: 'transparent', border: `1px solid ${S.cardBorder}`,
      color: color || S.textSecondary, cursor: 'pointer',
      transition: 'all 0.15s',
    }}
    onMouseEnter={e => { e.currentTarget.style.background = S.tableRowHover; }}
    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
  >
    {icon}
  </button>
);

const ModalOverlay: React.FC<{
  children: React.ReactNode;
  onClose: () => void;
  S: typeof THEME_STYLES['epyllion_minimal'];
}> = ({ children, onClose, S }) => (
  <div
    onClick={onClose}
    style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 9999, padding: '20px',
    }}
  >
    <div
      onClick={e => e.stopPropagation()}
      style={{
        background: S.cardBg, borderRadius: '12px',
        border: `1px solid ${S.cardBorder}`, overflow: 'hidden',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}
    >
      {children}
    </div>
  </div>
);

const inputStyle = (S: typeof THEME_STYLES['epyllion_minimal']): React.CSSProperties => ({
  width: '100%',
  padding: '8px 12px',
  fontSize: '13px',
  background: S.inputBg,
  border: `1px solid ${S.inputBorder}`,
  borderRadius: '8px',
  color: S.textPrimary,
  outline: 'none',
  fontFamily: 'inherit',
});

export default OverTimeMonitoring;