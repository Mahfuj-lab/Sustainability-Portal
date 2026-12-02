import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Plus, Trash2, Save, CheckCircle2, Factory, Layers, Download, Building2, Users,
  Camera, Link2, MapPin, Stethoscope, Flame, Clock, Wallet, Award, Search, Droplets,
  Ruler, Zap, Cog, X, Upload, ClipboardCheck, ShieldCheck, AlertTriangle, RefreshCw,
  Image as ImageIcon, Wrench
} from 'lucide-react';
// @ts-ignore
import { UNIT_DIRECTORY } from '../utils/unitDirectory';
import type { InventoryRestSet } from '../utils/inventoryDataEntry';

// ============================================================
// PROPS (unchanged)
// ============================================================
interface FactoryProfileProps {
  activeSubModule: string;
  selectedUnit: string;
  unitFullName: string;
  userRole: string;
  restGet: (path: string) => Promise<any>;
  restSet: InventoryRestSet;
}

// ============================================================
// TYPES
// ============================================================
type IconType = React.ComponentType<{ size?: number; className?: string }>;
type ModuleId = 'fp_basic_info' | 'fp_premises' | 'fp_working_hour' | 'fp_floor_glance' | 'fp_machinery_list';

interface CustomField { id: string; label: string; value: string; }
interface Contact { id: string; name: string; designation: string; department: string; phone: string; email: string; }
interface QtyRow { id: string; label: string; qty: string; custom?: boolean; }
interface Machine { id: string; name: string; qty: number; category?: string; }
interface FloorRow { id: string; name: string; sections: { id: string; name: string }[]; remarks: string; }
interface BuildingRow { id: string; name: string; floors: FloorRow[]; }
interface Photo { id: string; label: string; src: string; }

// ============================================================
// CONSTANTS (structure only — NO factory data is pre-filled)
// ============================================================
const MODULE_IDS: ModuleId[] = ['fp_basic_info', 'fp_premises', 'fp_working_hour', 'fp_floor_glance', 'fp_machinery_list'];

const MODULE_TITLES: Record<string, string> = {
  fp_basic_info: 'Basic Information, Health & Fire Safety',
  fp_premises: 'Factory Premises',
  fp_working_hour: 'Working Hour, Payment & Compliance',
  fp_floor_glance: 'Floor At a Glance',
  fp_machinery_list: 'Machinery List',
};

const STANDARDS = ['HIGG FEM 4.0', 'SLCP', 'RSC / ACCORD', 'Amfori BSCI', 'SEDEX SMETA', 'ISO 14001 / 45001'];

const DEFAULT_MACHINES = [
  "Lock Stitch Auto (1-Needle)", "Flat lock flat bed", "Lock Stitch Vertical",
  "Lock Stitch (2-Needle)", "Chain Stitch (1-Needle)", "Scolop Stitch",
  "Chain Stitch (3-Needle)", "Over Lock (3-Thread)", "Over Lock (4-Thread)",
  "Cutting Machine", "Over Lock (6-Thread)", "Over Lock (Thread Less)",
  "Cylinder Bed Normal (FL)", "Cylinder Bed Small (FL)", "Cylinder Bed Auto (FL)",
  "Flat Bed (FL)", "Flat Lock Auto Hemming (FL)", "Winda Fabric Shrinking & Forming Machine",
  "Feed of the Arm (FOA)", "Kansai Special (MNCS)", "Kansai Back Tape",
  "Cycle Stitch", "Button Hole", "Button Stitch", "Bar Tack",
  "Snap Button (YKK)", "Snap Button (Nagi Shing)", "Rib Cutter",
  "Fusing (Heat Seal)", "Boiler", "Compressor Machine", "Needle Detector Machine",
  "Juki Pump", "Deep Pump", "Water Pump", "Heat Press Machine", "Band Knife Machine"
];

const MACHINE_CATEGORIES = ['Cutting', 'Sewing', 'Finishing', 'Utility', 'Other'];
const CATEGORY_STYLE: Record<string, string> = {
  Cutting: 'bg-amber-100 text-amber-700 border-amber-200',
  Sewing: 'bg-sky-100 text-sky-700 border-sky-200',
  Finishing: 'bg-violet-100 text-violet-700 border-violet-200',
  Utility: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Other: 'bg-slate-100 text-slate-600 border-slate-200',
};

const PROCESS_OPTIONS = [
  'Knitting', 'Weaving', 'Spinning', 'Dyeing', 'Washing', 'Printing', 'Embroidery',
  'Cutting', 'Sewing', 'Pressing (Iron)', 'Finishing'
];

const OWNERSHIP_TYPES = ['Sole Proprietorship', 'Partnership', 'Private Limited Company', 'Public Limited Company', 'Joint Venture', 'Foreign Owned', 'Other'];

const CERT_SUGGESTIONS = [
  'HIGG FEM', 'HIGG FSLM / SLCP', 'SEDEX SMETA', 'Amfori BSCI', 'WRAP', 'GOTS', 'OCS',
  'GRS', 'RCS', 'OEKO-TEX', 'ISO 14001', 'ISO 45001', 'Better Work'
];
const CERT_STATUS = ['Active', 'Ownership', 'Pending', 'Expired'];
const AUDIT_TYPES = ['Initial', 'Periodic', 'Verification'];
const SAFETY_ORGS = ['RSC', 'ACCORD', 'Nirapon', 'National Initiative (NI)', 'DIFE'];
const SAFETY_CATEGORIES = ['Fire Safety', 'Electrical Safety', 'Structural Safety'];
const SAFETY_STATUS = ['Not Started', 'On Progress', 'Completed', 'Closed', 'Colour Letter Issued', 'No Colour Letter'];
const TIME_KEEPING = ['Proximity Card', 'Card Punch', 'Biometric', 'Face Recognition', 'Manual Register'];

const SFT_TO_SQM = 0.09290304;
const SFT_PER_KATHA = 720; // Bangladesh standard: 1 Katha = 720 sft

const DEFAULT_PHOTO_LABELS = ['Front Gate / Building Exterior', 'Reception / Production Floor'];

const DEFAULT_EXTINGUISHERS = [
  { id: 'ext_abc', label: 'ABC (5kg)' },
  { id: 'ext_co2', label: 'CO2' },
  { id: 'ext_foam', label: 'Foam' },
  { id: 'ext_auto', label: 'Auto Fire Ball / System' },
];

const DEFAULT_FIRE_EQUIPMENT = [
  'Hose Reel / Pipe', 'Fire Alarm (Sounder)', 'Fire Hook', 'Fire Beater', 'Stretcher', 'Gas Mask',
  'Blanket', 'Goggles', 'Hand Gloves', 'Shovel', 'Lock Cutter', 'Fire Alarm Switch',
  'Smoke Detector', 'Multi Detector', 'Heat Detector', 'Helmet'
].map((label, i) => ({ id: `eq_${i}`, label }));

const DEFAULT_COMMITTEES = [
  'Welfare Committee', 'Participation Committee (PC)', 'Safety Committee'
].map((name, i) => ({ id: `com_${i}`, name, exists: '', total: '', mgmt: '', worker: '', custom: false }));

interface AreaDef { key: string; label: string; prod: boolean; inTotal?: boolean; }
const DEFAULT_AREAS: AreaDef[] = [
  { key: 'knitting', label: 'Knitting', prod: true },
  { key: 'weaving', label: 'Weaving', prod: true },
  { key: 'dyeing', label: 'Dyeing', prod: true },
  { key: 'washing', label: 'Washing', prod: true },
  { key: 'printing', label: 'Printing', prod: true },
  { key: 'embroidery', label: 'Embroidery', prod: true },
  { key: 'cutting', label: 'Cutting', prod: true },
  { key: 'sewing', label: 'Sewing', prod: true },
  { key: 'finishing', label: 'Finishing', prod: true },
  { key: 'packaging', label: 'Packaging', prod: true },
  { key: 'office', label: 'Office', prod: false },
  { key: 'warehouse', label: 'Warehouse', prod: false },
  { key: 'fabricsStore', label: 'Fabrics Store', prod: false },
  { key: 'accessoriesStore', label: 'Accessories Store', prod: false },
  { key: 'finishedGoodsStore', label: 'Finished Goods Store', prod: false },
  { key: 'needleFree', label: 'Needle Free Zone', prod: false, inTotal: false },
  { key: 'workerDining', label: 'Worker Dining', prod: false },
  { key: 'utility', label: 'Utility / Boiler / Generator', prod: false },
  { key: 'chemicalStore', label: 'Chemical Store', prod: false },
  { key: 'medicalChildcare', label: 'Medical / Childcare', prod: false },
];

// legacy premises keys -> new department keys (so previously saved data is carried over)
const LEGACY_AREA_KEYS: Record<string, string> = {
  cutting: 'cutArea', sewing: 'sewArea', finishing: 'finishArea', warehouse: 'warehouseArea',
  fabricsStore: 'fabricsWHArea', finishedGoodsStore: 'finishedWHArea', accessoriesStore: 'accWHArea',
  workerDining: 'diningArea', utility: 'utilityArea',
};
const AREA_PROCESS: Record<string, string> = {
  knitting: 'knitting', weaving: 'weaving', dyeing: 'dyeing', washing: 'washing',
  printing: 'printing', embroidery: 'embroidery', cutting: 'cutting', sewing: 'sewing',
  finishing: 'finishing',
};

// ============================================================
// SMALL HELPERS
// ============================================================
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const obj = (v: any): any => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v: any): any[] => (Array.isArray(v) ? v : []);
const toNum = (v: any): number => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return isFinite(n) ? n : 0;
};
const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d });
const hasVal = (v: any) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && String(v).trim() !== '');
const pctOf = (vals: any[]) => (vals.length ? Math.round((vals.filter(hasVal).length / vals.length) * 100) : 0);
const esc = (v: any) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
const nextFloorName = (floors: { name: string }[]) => {
  const idx = floors.filter(f => !/basement/i.test(f.name || '')).length;
  return idx === 0 ? 'Ground Floor' : `${ordinal(idx)} Floor`;
};
const fmtDate = (d: string) => {
  if (!d) return '';
  const t = new Date(d);
  if (isNaN(t.getTime())) return d;
  return t.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const ratioStr = (x: number) => (x > 0 ? `${x.toFixed(1).replace(/\.0$/, '')} : 1` : '');

const inferCategory = (name: string): string => {
  const n = (name || '').toLowerCase();
  if (/(boiler|compressor|pump|generator|transformer)/.test(n)) return 'Utility';
  if (/(cutting|band knife|rib cutter|shrink|spreader|cutter)/.test(n)) return 'Cutting';
  if (/(fusing|heat press|needle detector|iron|press|steam|wrapping|packing|finish)/.test(n)) return 'Finishing';
  if (/(lock|stitch|over|flat|cylinder|feed of|foa|kansai|button|bar tack|snap|scolop|scallop|zig|eyelet|sewing|plain|chain|cycle|arm)/.test(n)) return 'Sewing';
  return 'Other';
};

// ---------- derived calculations (shared by UI + PDF) ----------
const calcManpower = (b: any) => {
  const m = toNum(b.totalMale), f = toNum(b.totalFemale), s = toNum(b.totalStaff);
  const mp = m + f > 0 ? Math.round((m / (m + f)) * 100) : 0;
  return { m, f, s, total: m + f + s, ratio: m + f > 0 ? `${mp}:${100 - mp}` : '' };
};
const calcToilets = (b: any, man: { m: number; f: number; total: number }) => {
  const staff = toNum(b.staffToilets), male = toNum(b.maleToilets), female = toNum(b.femaleToilets);
  const total = staff + male + female;
  return {
    staff, male, female, total,
    overall: total > 0 && man.total > 0 ? man.total / total : 0,
    maleRatio: male > 0 && man.m > 0 ? man.m / male : 0,
    femaleRatio: female > 0 && man.f > 0 ? man.f / female : 0,
  };
};
const calcAreas = (areas: any[]) => {
  let prod = 0, total = 0;
  areas.forEach(a => {
    const v = toNum(a.sft);
    if (a.inTotal !== false) { total += v; if (a.prod) prod += v; }
  });
  return { prod, total, prodSqm: prod * SFT_TO_SQM, totalSqm: total * SFT_TO_SQM };
};
const sumQty = (rows: { qty: any }[]) => rows.reduce((s, r) => s + toNum(r.qty), 0);
const calcBuildings = (bds: BuildingRow[]) => {
  const perBuilding = bds.map(b => ({ id: b.id, sft: b.floors.reduce((s, f: any) => s + toNum(f.sft), 0) }));
  return {
    buildings: bds.length,
    floors: bds.reduce((s, b) => s + b.floors.length, 0),
    sft: perBuilding.reduce((s, b) => s + b.sft, 0),
    perBuilding,
  };
};

// ============================================================
// NORMALIZERS — turn whatever is stored (legacy or new) into the full doc shape
// ============================================================
const defaultPhotos = (): Photo[] => DEFAULT_PHOTO_LABELS.map(label => ({ id: uid(), label, src: '' }));

const normBasic = (raw: any) => {
  const r = obj(raw);
  const contact = (c: any): Contact => ({ name: '', designation: '', department: '', phone: '', email: '', ...obj(c), id: obj(c).id || uid() });
  return {
    basicInfo: obj(r.basicInfo),
    contacts: arr(r.contacts).map(contact),
    complianceTeam: arr(r.complianceTeam).map(contact),
    customFields: arr(r.customFields),
    coverPhotos: Array.isArray(r.coverPhotos) && r.coverPhotos.length
      ? r.coverPhotos.map((p: any) => ({ id: obj(p).id || uid(), label: obj(p).label || '', src: obj(p).src || '' }))
      : defaultPhotos(),
    committees: Array.isArray(r.committees) ? r.committees : DEFAULT_COMMITTEES.map(c => ({ ...c })),
    extinguishers: Array.isArray(r.extinguishers) ? r.extinguishers : DEFAULT_EXTINGUISHERS.map(e => ({ ...e, qty: '' })),
    fireEquipment: Array.isArray(r.fireEquipment) ? r.fireEquipment : DEFAULT_FIRE_EQUIPMENT.map(e => ({ ...e, qty: '' })),
  };
};

const normPremises = (raw: any, processes: string[] = []) => {
  const r = obj(raw);
  const p = obj(r.premises);
  const activeProcesses = new Set(processes.map(process => process.trim().toLowerCase()));
  const relevantAreas = DEFAULT_AREAS.filter(area => {
    const process = AREA_PROCESS[area.key];
    return !process || activeProcesses.has(process);
  });
  let areas: any[];
  if (Array.isArray(r.areas)) {
    areas = r.areas.filter((a: any) => {
      const process = AREA_PROCESS[obj(a).key];
      return obj(a).custom || !process || activeProcesses.has(process);
    }).map((a: any) => ({
      id: obj(a).id || uid(), key: obj(a).key || '', label: obj(a).label || '', sft: obj(a).sft ?? '',
      prod: !!obj(a).prod, inTotal: obj(a).inTotal !== false, custom: !!obj(a).custom,
    }));
  } else {
    areas = relevantAreas.map(d => {
      const legacy = p[LEGACY_AREA_KEYS[d.key]];
      return {
        id: `area_${d.key}`, key: d.key, label: d.label, sft: hasVal(legacy) ? String(legacy) : '',
        prod: d.prod, inTotal: d.inTotal !== false, custom: false,
      };
    });
    if (hasVal(p.otherArea)) {
      areas.push({ id: uid(), key: '', label: 'Other Areas (previous entry)', sft: String(p.otherArea), prod: false, inTotal: true, custom: true });
    }
  }
  return {
    premises: p,
    customFields: arr(r.customFields),
    buildingBreakdown: arr(r.buildingBreakdown).map((b: any) => ({
      id: obj(b).id || uid(), name: obj(b).name || '',
      floors: arr(obj(b).floors).map((f: any) => ({ id: obj(f).id || uid(), name: obj(f).name || '', sft: obj(f).sft ?? '' })),
    })),
    areas,
  };
};

const normWorking = (raw: any) => {
  const r = obj(raw);
  return {
    workingHour: obj(r.workingHour),
    customFields: arr(r.customFields),
    certifications: arr(r.certifications).map((c: any) => ({ name: '', status: '', auditType: '', score: '', validUntil: '', ...obj(c), id: obj(c).id || uid() })),
    accordRows: arr(r.accordRows).map((c: any) => ({ org: '', category: '', auditNo: '', status: '', cap: '', remarks: '', ...obj(c), id: obj(c).id || uid() })),
  };
};

const defaultBuildings = (): BuildingRow[] => [{
  id: uid(), name: 'Building-1',
  floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', 'Rooftop'].map(name => ({ id: uid(), name, sections: [], remarks: '' })),
}];

const normFloors = (raw: any) => {
  const r = obj(raw);
  const floorOf = (f: any): FloorRow => ({
    id: obj(f).id || uid(), name: obj(f).name || '',
    sections: arr(obj(f).sections).map((s: any) => ({ id: obj(s).id || uid(), name: obj(s).name || '' })),
    remarks: obj(f).remarks || '',
  });
  if (Array.isArray(r.buildings)) {
    return { buildings: r.buildings.map((b: any) => ({ id: obj(b).id || uid(), name: obj(b).name || '', floors: arr(obj(b).floors).map(floorOf) })) as BuildingRow[] };
  }
  if (Array.isArray(r.floors)) {
    // legacy flat floors -> grouped by (optional) building tag, otherwise one building
    const groups: Record<string, BuildingRow> = {};
    const order: string[] = [];
    r.floors.forEach((f: any) => {
      const bName = obj(f).building || 'Building-1';
      if (!groups[bName]) { groups[bName] = { id: obj(f).buildingId || uid(), name: bName, floors: [] }; order.push(bName); }
      groups[bName].floors.push(floorOf(f));
    });
    return { buildings: order.map(k => groups[k]) };
  }
  return { buildings: defaultBuildings() };
};

const getInitialMachines = (): Machine[] =>
  DEFAULT_MACHINES.map(name => ({ id: uid(), name, qty: 0, category: inferCategory(name) }));

const normMachines = (raw: any) => {
  const r = obj(raw);
  if (Array.isArray(r.machines) && r.machines.length > 0) {
    return {
      machines: r.machines.map((m: any) => ({
        id: obj(m).id || uid(), name: obj(m).name || '', qty: Number(obj(m).qty) || 0,
        category: MACHINE_CATEGORIES.includes(obj(m).category) ? obj(m).category : inferCategory(obj(m).name || ''),
      })) as Machine[],
    };
  }
  return { machines: getInitialMachines() };
};

const NORMALIZERS: Record<ModuleId, (raw: any) => any> = {
  fp_basic_info: normBasic,
  fp_premises: normPremises,
  fp_working_hour: normWorking,
  fp_floor_glance: normFloors,
  fp_machinery_list: normMachines,
};

// what is actually written to Firestore (legacy keys are always kept)
const toPayload = (mod: string, d: any): any => {
  if (mod === 'fp_floor_glance') {
    return {
      buildings: d.buildings,
      floors: d.buildings.flatMap((b: BuildingRow) =>
        b.floors.map(f => ({ id: f.id, name: f.name, sections: f.sections, remarks: f.remarks, building: b.name, buildingId: b.id }))),
    };
  }
  return d;
};

// ============================================================
// PROGRESS
// ============================================================
const computeProgress = (mod: string, d: any): { overall: number; parts: Record<string, number> } => {
  if (!d) return { overall: 0, parts: {} };
  const parts: Record<string, number> = {};
  if (mod === 'fp_basic_info') {
    const b = d.basicInfo;
    parts.photos = Math.min(100, Math.round((d.coverPhotos.filter((p: Photo) => p.src).length / 2) * 100));
    parts.identity = pctOf([b.name, b.address, b.zip, b.ownershipType, b.owner, b.yearsOperation, b.lines, b.buyer, b.capacity, b.gps]);
    parts.workforce = pctOf([b.totalMale, b.totalFemale, b.totalStaff]);
    parts.processes = arr(b.processes).length ? 100 : 0;
    parts.contacts = d.contacts.some((c: Contact) => hasVal(c.name)) ? 100 : 0;
    parts.welfare = pctOf([b.doctor, b.nurse, b.childCare, b.dining, b.firstAid, b.firstAider, b.drinkingWater, b.complainBox, b.contractWorkers]);
    parts.sanitation = pctOf([b.staffToilets, b.maleToilets, b.femaleToilets]);
    parts.fire = pctOf([b.buildingApproval, b.layoutApproval, b.emergencyLight, b.ffFighter, b.ffRescuer, b.ffFirstAider,
      sumQty(d.extinguishers) > 0 ? 'x' : '', sumQty(d.fireEquipment) > 0 ? 'x' : '']);
  } else if (mod === 'fp_premises') {
    const p = d.premises;
    const bc = calcBuildings(d.buildingBreakdown);
    parts.land = pctOf([p.landSft || p.landArea, p.buildings || (bc.buildings ? 'x' : ''), p.floors || (bc.floors ? 'x' : '')]);
    parts.infra = pctOf([p.fireDetect, p.hydrant, p.reserveTank, p.fireDoor, p.exits, p.eyeWash]);
    parts.utilities = pctOf([p.generatorKva, p.boilerCapacity, p.etpArea, p.etpCapacity]);
    parts.areas = Math.min(100, Math.round((d.areas.filter((a: any) => toNum(a.sft) > 0).length / 6) * 100));
  } else if (mod === 'fp_working_hour') {
    const w = d.workingHour;
    parts.hours = pctOf([w.daysWeek, w.hoursDay, w.overtime, w.breakHour, w.shifts, w.timeKeeping]);
    parts.payment = pctOf([w.paySlip, w.paymentPeriod, w.handbook, w.minWage, w.maternityBenefit, w.annualLeave, w.wageSystem]);
    parts.compliance = d.certifications.length || d.accordRows.length ? 100 : 0;
  } else if (mod === 'fp_floor_glance') {
    const floors = d.buildings.flatMap((b: BuildingRow) => b.floors);
    parts.floors = floors.length ? Math.round((floors.filter((f: FloorRow) => f.sections.some(s => hasVal(s.name))).length / floors.length) * 100) : 0;
  } else if (mod === 'fp_machinery_list') {
    parts.machines = d.machines.length ? Math.round((d.machines.filter((m: Machine) => toNum(m.qty) > 0).length / d.machines.length) * 100) : 0;
  }
  const v = Object.values(parts);
  return { overall: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0, parts };
};

// ============================================================
// IMAGE COMPRESSION (keeps Firestore doc size small)
// ============================================================
const compressImage = (file: File, maxDim = 1100, targetBytes = 180_000): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This file is not a valid image.'));
      img.onload = () => {
        let scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        let quality = 0.78;
        let out = '';
        for (let i = 0; i < 6; i++) {
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          const ctx = c.getContext('2d');
          if (!ctx) { reject(new Error('Canvas not supported.')); return; }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL('image/jpeg', quality);
          if (out.length * 0.75 <= targetBytes) break;
          quality = Math.max(0.45, quality - 0.1);
          scale *= 0.85;
        }
        resolve(out);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });

// ============================================================
// UI PRIMITIVES (defined outside the component so inputs never lose focus)
// ============================================================
const INPUT =
  'w-full px-3 py-2 rounded-xl border border-slate-200 bg-white/80 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed';

const TONES: Record<string, string> = {
  emerald: 'from-emerald-500 to-teal-500 shadow-emerald-500/30',
  sky: 'from-sky-500 to-blue-500 shadow-sky-500/30',
  amber: 'from-amber-500 to-orange-500 shadow-amber-500/30',
  rose: 'from-rose-500 to-red-500 shadow-rose-500/30',
  violet: 'from-violet-500 to-purple-500 shadow-violet-500/30',
  slate: 'from-slate-600 to-slate-800 shadow-slate-500/30',
};

const Ring: React.FC<{ pct: number }> = ({ pct }) => {
  const r = 15, c = 2 * Math.PI * r;
  return (
    <div className="relative h-[38px] w-[38px] shrink-0" title={`${pct}% complete`}>
      <svg width="38" height="38" viewBox="0 0 38 38" className="-rotate-90">
        <circle cx="19" cy="19" r={r} fill="none" strokeWidth="4" className="stroke-slate-200" />
        <circle cx="19" cy="19" r={r} fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)} className={`${pct >= 100 ? 'stroke-emerald-500' : 'stroke-emerald-400'} transition-all duration-700`} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-slate-600">{pct}</span>
    </div>
  );
};

const Card: React.FC<{
  icon: IconType; title: string; subtitle?: string; progress?: number; tone?: keyof typeof TONES;
  action?: React.ReactNode; children: React.ReactNode;
}> = ({ icon: Icon, title, subtitle, progress, tone = 'emerald', action, children }) => (
  <section className="rounded-2xl border border-white/70 bg-white/80 p-5 shadow-lg shadow-slate-900/5 ring-1 ring-slate-900/5 backdrop-blur-xl transition-all duration-300 hover:shadow-xl hover:shadow-slate-900/10 md:p-6">
    <header className="mb-5 flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg ${TONES[tone]}`}>
        <Icon size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-bold tracking-tight text-slate-800">{title}</h3>
        {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
      </div>
      {action}
      {progress !== undefined && <Ring pct={progress} />}
    </header>
    {children}
  </section>
);

const Field: React.FC<{ label?: string; hint?: string; className?: string; children: React.ReactNode }> = ({ label, hint, className = '', children }) => (
  <div className={className}>
    {label && <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>}
    {children}
    {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
  </div>
);

const TextIn: React.FC<{
  value: any; onChange: (v: string) => void; disabled?: boolean; placeholder?: string; type?: string;
  suffix?: string; list?: string; inputMode?: 'text' | 'decimal' | 'numeric' | 'email' | 'tel' | 'url';
}> = ({ value, onChange, disabled, placeholder, type = 'text', suffix, list, inputMode }) => (
  <div className="relative">
    <input type={type} list={list} inputMode={inputMode} disabled={disabled} value={value ?? ''} placeholder={placeholder}
      onChange={e => onChange(e.target.value)} className={`${INPUT} ${suffix ? 'pr-16' : ''}`} />
    {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">{suffix}</span>}
  </div>
);

const TextArea: React.FC<{ value: any; onChange: (v: string) => void; disabled?: boolean; placeholder?: string; rows?: number }> = ({ value, onChange, disabled, placeholder, rows = 2 }) => (
  <textarea rows={rows} disabled={disabled} value={value ?? ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} className={`${INPUT} resize-y`} />
);

const SelectIn: React.FC<{ value: any; onChange: (v: string) => void; options: string[]; disabled?: boolean; placeholder?: string }> = ({ value, onChange, options, disabled, placeholder = 'Select...' }) => (
  <select disabled={disabled} value={value ?? ''} onChange={e => onChange(e.target.value)} className={INPUT}>
    <option value="">{placeholder}</option>
    {options.map(o => <option key={o} value={o}>{o}</option>)}
    {hasVal(value) && !options.includes(value) && <option value={value}>{value}</option>}
  </select>
);

const YesNo: React.FC<{ value: any; onChange: (v: string) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => (
  <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs font-semibold">
    {['Yes', 'No'].map(o => {
      const on = value === o;
      return (
        <button key={o} type="button" disabled={disabled} onClick={() => onChange(on ? '' : o)}
          className={`rounded-[10px] px-3.5 py-1.5 transition-all disabled:cursor-not-allowed ${on ? (o === 'Yes' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-700 text-white shadow') : 'text-slate-500 hover:text-slate-800'}`}>
          {o}
        </button>
      );
    })}
  </div>
);

const YesNoDetail: React.FC<{
  label: string; value: any; onChange: (v: string) => void; detail: any; onDetail: (v: string) => void;
  detailPlaceholder?: string; disabled?: boolean;
}> = ({ label, value, onChange, detail, onDetail, detailPlaceholder = 'Details', disabled }) => (
  <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 transition hover:border-emerald-200">
    <div className="mb-2 flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      <YesNo value={value} onChange={onChange} disabled={disabled} />
    </div>
    <TextIn value={detail} onChange={onDetail} disabled={disabled} placeholder={detailPlaceholder} />
  </div>
);

const Stat: React.FC<{ label: string; value: string; sub?: string; tone?: string }> = ({ label, value, sub, tone = 'emerald' }) => (
  <div className={`rounded-xl border px-4 py-3 ${tone === 'emerald' ? 'border-emerald-200 bg-emerald-50/70' : tone === 'sky' ? 'border-sky-200 bg-sky-50/70' : 'border-amber-200 bg-amber-50/70'}`}>
    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
    <div className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-800">{value || '–'}</div>
    {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
  </div>
);

const AddBtn: React.FC<{ onClick: () => void; children: React.ReactNode; subtle?: boolean }> = ({ onClick, children, subtle }) => (
  <button type="button" onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${subtle ? 'text-emerald-700 hover:bg-emerald-50' : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}>
    <Plus size={14} /> {children}
  </button>
);

const DelBtn: React.FC<{ onClick: () => void; title?: string }> = ({ onClick, title = 'Remove' }) => (
  <button type="button" title={title} onClick={onClick} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600">
    <Trash2 size={15} />
  </button>
);

// ---------- dynamic rows editor ----------
interface Col {
  key: string; label: string; type?: 'text' | 'select' | 'combo' | 'date' | 'percent'; options?: string[];
  w?: string; placeholder?: string; extra?: (row: any) => React.ReactNode;
}
const RowsEditor: React.FC<{
  idPrefix: string; cols: Col[]; rows: any[]; disabled?: boolean; empty?: string;
  onChange: (id: string, patch: any) => void; onDelete: (id: string) => void;
}> = ({ idPrefix, cols, rows, disabled, empty = 'No rows yet.', onChange, onDelete }) => {
  const tpl = cols.map(c => c.w || 'minmax(130px,1fr)').join(' ') + (disabled ? '' : ' 36px');
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: cols.length * 140 }}>
        <div className="mb-2 grid gap-2 px-1" style={{ gridTemplateColumns: tpl }}>
          {cols.map(c => <div key={c.key} className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{c.label}</div>)}
          {!disabled && <div />}
        </div>
        <div className="space-y-2">
          {rows.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-400">{empty}</div>}
          {rows.map(row => (
            <div key={row.id} className="grid items-start gap-2 rounded-xl border border-slate-200/80 bg-white/60 p-2 transition hover:border-emerald-200" style={{ gridTemplateColumns: tpl }}>
              {cols.map(c => (
                <div key={c.key} className="min-w-0">
                  {c.type === 'select' ? (
                    <SelectIn value={row[c.key]} options={c.options || []} disabled={disabled} onChange={v => onChange(row.id, { [c.key]: v })} />
                  ) : c.type === 'combo' ? (
                    <>
                      <input list={`${idPrefix}-${c.key}`} disabled={disabled} value={row[c.key] ?? ''} placeholder={c.placeholder}
                        onChange={e => onChange(row.id, { [c.key]: e.target.value })} className={INPUT} />
                      <datalist id={`${idPrefix}-${c.key}`}>{(c.options || []).map(o => <option key={o} value={o} />)}</datalist>
                    </>
                  ) : c.type === 'date' ? (
                    <TextIn type="date" value={row[c.key]} disabled={disabled} onChange={v => onChange(row.id, { [c.key]: v })} />
                  ) : c.type === 'percent' ? (
                    <>
                      <TextIn value={row[c.key]} suffix="%" inputMode="decimal" disabled={disabled} placeholder="0" onChange={v => onChange(row.id, { [c.key]: v })} />
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, toNum(row[c.key])))}%` }} />
                      </div>
                    </>
                  ) : (
                    <TextIn value={row[c.key]} disabled={disabled} placeholder={c.placeholder || c.label} onChange={v => onChange(row.id, { [c.key]: v })} />
                  )}
                  {c.extra && c.extra(row)}
                </div>
              ))}
              {!disabled && <div className="pt-1"><DelBtn onClick={() => onDelete(row.id)} /></div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ---------- quantity grid (extinguishers / equipment) ----------
const QtyGrid: React.FC<{
  rows: QtyRow[]; disabled?: boolean; addLabel: string; totalLabel: string; namePlaceholder: string;
  onQty: (id: string, v: string) => void; onLabel: (id: string, v: string) => void;
  onDelete: (id: string) => void; onAdd: () => void;
}> = ({ rows, disabled, addLabel, totalLabel, namePlaceholder, onQty, onLabel, onDelete, onAdd }) => (
  <div>
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {rows.map(r => (
        <div key={r.id} className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2 transition focus-within:border-emerald-400 focus-within:ring-4 focus-within:ring-emerald-500/10">
          {r.custom ? (
            <input disabled={disabled} value={r.label} placeholder={namePlaceholder} onChange={e => onLabel(r.id, e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-slate-700 outline-none placeholder:font-normal placeholder:text-slate-400" />
          ) : (
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-600" title={r.label}>{r.label}</span>
          )}
          <input disabled={disabled} inputMode="numeric" placeholder="0" value={r.qty} onChange={e => onQty(r.id, e.target.value)}
            className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-sm font-semibold text-slate-800 outline-none focus:border-emerald-500 disabled:bg-slate-50" />
          {r.custom && !disabled && (
            <button type="button" onClick={() => onDelete(r.id)} className="text-slate-300 transition hover:text-rose-500"><X size={14} /></button>
          )}
        </div>
      ))}
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      {!disabled ? <AddBtn onClick={onAdd}>{addLabel}</AddBtn> : <span />}
      <div className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white shadow shadow-emerald-600/30">
        {totalLabel}: {fmt(sumQty(rows))}
      </div>
    </div>
  </div>
);

// ---------- photo slot ----------
const PhotoSlot: React.FC<{
  photo: Photo; disabled?: boolean; canRemove: boolean;
  onChange: (patch: Partial<Photo>) => void; onRemove: () => void; onError: (m: string) => void;
}> = ({ photo, disabled, canRemove, onChange, onRemove, onError }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [urlMode, setUrlMode] = useState(false);
  const [urlText, setUrlText] = useState('');

  const handleFile = async (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) { onError('Please choose an image file (JPG / PNG / WebP).'); return; }
    setBusy(true);
    try {
      onChange({ src: await compressImage(f) });
      onError('');
    } catch (e: any) {
      onError(e?.message || 'Image could not be processed.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="group overflow-hidden rounded-2xl border border-slate-200 bg-white/70 shadow-sm transition hover:shadow-md">
      <div className="relative aspect-[16/10] bg-gradient-to-br from-slate-100 to-slate-200">
        {photo.src ? (
          <img src={photo.src} alt={photo.label || 'Facility photo'} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-400">
            <ImageIcon size={30} />
            <span className="text-xs font-medium">{busy ? 'Processing…' : 'No photo yet'}</span>
          </div>
        )}
        {!disabled && (
          <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent p-2.5 opacity-100 transition md:opacity-0 md:group-hover:opacity-100">
            <button type="button" disabled={disabled || busy} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-white disabled:opacity-50">
              <Upload size={12} /> Upload
            </button>
            <button type="button" disabled={disabled} onClick={() => setUrlMode(v => !v)} className="inline-flex items-center gap-1 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-white disabled:opacity-50">
              <Link2 size={12} /> Link URL
            </button>
            {photo.src && (
              <button type="button" disabled={disabled} onClick={() => onChange({ src: '' })} className="inline-flex items-center gap-1 rounded-lg bg-rose-500/90 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50">
                <Trash2 size={12} /> Clear
              </button>
            )}
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*" disabled={disabled} className="hidden" onChange={e => handleFile(e.target.files?.[0])} />
      </div>
      <div className="space-y-2 p-3">
        <input disabled={disabled} value={photo.label} placeholder="Photo caption (e.g. Front Gate)" onChange={e => onChange({ label: e.target.value })}
          className="w-full bg-transparent text-xs font-semibold text-slate-700 outline-none placeholder:font-normal placeholder:text-slate-400" />
        {urlMode && !disabled && (
          <div className="flex gap-2">
            <input disabled={disabled} value={urlText} placeholder="https://…/photo.jpg" onChange={e => setUrlText(e.target.value)} className={`${INPUT} !py-1.5 text-xs`} />
            <button type="button" disabled={disabled} onClick={() => { if (urlText.trim()) { onChange({ src: urlText.trim() }); setUrlText(''); setUrlMode(false); } }}
              className="rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Use</button>
          </div>
        )}
        {canRemove && !disabled && (
          <button type="button" onClick={onRemove} className="text-[11px] font-medium text-slate-400 hover:text-rose-500">Remove this slot</button>
        )}
      </div>
    </div>
  );
};

const expiryState = (d: string) => {
  if (!d) return null;
  const t = new Date(d).getTime();
  if (isNaN(t)) return null;
  const days = Math.floor((t - Date.now()) / 86400000);
  if (days < 0) return { t: 'Expired', c: 'bg-rose-100 text-rose-700' };
  if (days <= 60) return { t: `${days} days left`, c: 'bg-amber-100 text-amber-700' };
  return { t: 'Valid', c: 'bg-emerald-100 text-emerald-700' };
};

// ============================================================
// PDF REPORT BUILDER
// ============================================================
interface PdfInput {
  unitCode: string; fullName: string; address: string; logoSrc: string;
  basic: any; premises: any; working: any; floors: any; machines: any;
}

const buildProfileHTML = (d: PdfInput, included: Record<ModuleId, boolean>): string => {
  const b = obj(d.basic.basicInfo);
  const man = calcManpower(b);
  const toi = calcToilets(b, man);
  const areas = arr(d.premises.areas);
  const areaCalc = calcAreas(areas);
  const p = obj(d.premises.premises);
  const bd: BuildingRow[] = arr(d.premises.buildingBreakdown);
  const bdCalc = calcBuildings(bd);
  const w = obj(d.working.workingHour);
  const buildings: BuildingRow[] = arr(d.floors.buildings);
  const machines: Machine[] = arr(d.machines.machines).filter((m: Machine) => hasVal(m.name));
  const machTotal = machines.reduce((s, m) => s + (Number(m.qty) || 0), 0);
  const processes: string[] = arr(b.processes);
  const photos: Photo[] = arr(d.basic.coverPhotos).filter((x: Photo) => x.src).slice(0, 3);

  const val = (x: any): string => {
    if (x && typeof x === 'object' && '__html' in x) return x.__html || '–';
    return hasVal(x) ? esc(x).replace(/\n/g, '<br>') : '–';
  };
  const H = (s: string) => ({ __html: s });
  const yn = (a: any, extra?: any) => (hasVal(a) ? (hasVal(extra) ? `${a} — ${extra}` : String(a)) : (hasVal(extra) ? String(extra) : ''));

  const kv = (pairs: [string, any][], cols = 2) => {
    let rows = '';
    for (let i = 0; i < pairs.length; i += cols) {
      const slice = pairs.slice(i, i + cols);
      rows += '<tr>' + slice.map(([l, v]) => `<th class="k">${esc(l)}</th><td class="v">${val(v)}</td>`).join('') +
        Array(cols - slice.length).fill('<th class="k"></th><td class="v"></td>').join('') + '</tr>';
    }
    return `<table class="kv">${rows}</table>`;
  };
  const table = (head: string[], rows: any[][], opts: { widths?: string[]; foot?: string } = {}) => `
    <table class="grid">
      <thead><tr>${head.map((h, i) => `<th style="${opts.widths?.[i] ? `width:${opts.widths[i]};` : ''}">${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.map(r => `<tr>${r.map(c => `<td>${val(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}" class="empty">No records added</td></tr>`}</tbody>
      ${opts.foot || ''}
    </table>`;
  const sub = (t: string) => `<div class="sub">${esc(t)}</div>`;
  const pageHead = (n: number, title: string) => `
    <div class="runhead">
      <img src="${esc(d.logoSrc)}" onerror="this.style.display='none'" alt="" />
      <div><b>${esc(d.fullName)}</b><span>Factory Profile · Unit ${esc(d.unitCode)}</span></div>
    </div>
    <div class="section-title"><span>${n}</span>${esc(title)}</div>`;
  const customRows = (list: any[]) => arr(list).filter(f => hasVal(f.label) || hasVal(f.value)).map(f => [f.label, f.value] as [string, any]);

  // ---------- cover ----------
  const photoHtml = photos.length
    ? `<div class="photos p${photos.length}">${photos.map(ph => `<figure><img src="${esc(ph.src)}" alt="" /><figcaption>${esc(ph.label)}</figcaption></figure>`).join('')}</div>`
    : `<div class="photos-empty">Facility photographs not provided</div>`;

  const cover = `
    <div class="page cover">
      <div class="cover-top">
        <img class="cover-logo" src="${esc(d.logoSrc)}" onerror="this.style.display='none'" alt="Epyllion Group Logo" />
        <div class="cover-meta">Document Ref: FP-${esc(d.unitCode)}<br/>Generated: ${esc(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }))}</div>
      </div>
      <div class="cover-title">
        <div class="kicker">Factory &amp; Compliance Profile</div>
        <h1>${esc(d.fullName)}</h1>
        ${d.address ? `<p class="addr">${esc(d.address)}</p>` : ''}
        <span class="chip">Unit Code: ${esc(d.unitCode)}</span>
      </div>
      ${photoHtml}
      <div class="facts">
        <div><b>${val(b.yearsOperation)}</b><span>Established</span></div>
        <div><b>${man.total ? fmt(man.total) : '–'}</b><span>Total Manpower</span></div>
        <div><b>${man.ratio || '–'}</b><span>Male : Female</span></div>
        <div><b>${val(b.capacity)}</b><span>Monthly Capacity</span></div>
        <div><b>${val(b.lines)}</b><span>Lines / Tables</span></div>
        <div><b>${areaCalc.total ? fmt(areaCalc.total) + ' sft' : '–'}</b><span>Total Factory Area</span></div>
      </div>
      ${processes.length ? `<div class="procs">${processes.map(x => `<i>${esc(x)}</i>`).join('')}</div>` : ''}
      <div class="contents">
        <div class="ct">Contents</div>
        <ol>
          ${included.fp_basic_info ? '<li>Basic Information, Health &amp; Fire Safety</li>' : ''}
          ${included.fp_premises ? '<li>Factory Premises</li>' : ''}
          ${included.fp_working_hour ? '<li>Working Hour &amp; Compliance</li>' : ''}
          ${included.fp_floor_glance ? '<li>Floor at a Glance</li>' : ''}
          ${included.fp_machinery_list ? '<li>Machinery List</li>' : ''}
        </ol>
      </div>
      <div class="stds">Audit index reference: ${STANDARDS.map(esc).join(' · ')}</div>
    </div>`;

  // ---------- 1 basic ----------
  const contactRows = (list: Contact[]) => arr(list).map(c => [c.name, c.designation, c.department, c.phone, c.email]);
  const s1 = `
    <div class="page">
      ${pageHead(1, 'Basic Information')}
      ${kv([
        ['Name of the Facility (As per license)', b.name],
        ['Facility Address', b.address],
        ['GPS Coordinates / Map Link', b.gps],
        ['Zip Code', b.zip],
        ['Ownership Type', b.ownershipType],
        ['Name of Owner(s)', b.owner],
        ['Year of Establishment', b.yearsOperation],
        ['Number of Line / Table', b.lines],
        ['Major Buyer(s)', b.buyer],
        ['Monthly Production Capacity', b.capacity],
        ['Annual Turnover', b.turnover],
        ['Bank / A/C Reference', b.bankRef],
        ['EPB Registration No.', b.epbNo],
        ['BGMEA Membership No.', b.bgmeaNo],
        ['BKMEA Membership No.', b.bkmeaNo],
        ['Processes', processes.join(', ')],
        ...customRows(d.basic.customFields),
      ], 1)}
      ${sub('Manpower')}
      ${table(['Male', 'Female', 'Staff', 'Total Manpower', 'Male : Female Ratio'],
        [[b.totalMale, b.totalFemale, b.totalStaff, man.total || '', man.ratio]])}
      ${sub('Factory Contact Persons')}
      ${table(['Name', 'Designation', 'Department', 'Tel / Cell', 'E-mail'], contactRows(d.basic.contacts), { widths: ['20%', '20%', '16%', '18%', '26%'] })}
      ${sub('Sustainability / Compliance Team')}
      ${table(['Name', 'Designation', 'Department', 'Tel / Cell', 'E-mail'], contactRows(d.basic.complianceTeam), { widths: ['20%', '20%', '16%', '18%', '26%'] })}
    </div>`;

  // ---------- 2 health & welfare ----------
  const committees = arr(d.basic.committees);
  const s2 = `
    <div class="page">
      ${pageHead(2, 'Health, Welfare & Sanitation')}
      ${kv([
        ['Full Time Doctor', yn(b.doctor, b.doctorDetails)],
        ['Full Time Nurse (Certified / Not)', yn(b.nurse, b.nurseDetails)],
        ['Child Care with Wash Facility', yn(b.childCare, b.childCareCapacity ? `Capacity: ${b.childCareCapacity}` : '')],
        ['Dining Area', yn(b.dining, [b.diningCapacity ? `Seating: ${b.diningCapacity}` : '', b.diningShifts ? `Shifts: ${b.diningShifts}` : ''].filter(Boolean).join(', '))],
        ['First Aid Box Quantity', b.firstAid],
        ['Total First Aiders', b.firstAider],
        ['Drinking Water Facility', yn(b.drinkingWater, b.waterCapacity)],
        ['Number of Complaint Boxes', b.complainBox],
        ['Contract Workers', yn(b.contractWorkers, b.contractCount ? `Count: ${b.contractCount}` : '')],
      ], 1)}
      ${sub('Welfare / Participation / Safety Committees')}
      ${table(['Committee', 'Formed', 'Total Members', 'Management', 'Workers'],
        committees.map((c: any) => [c.name, c.exists, c.total || (toNum(c.mgmt) + toNum(c.worker) ? toNum(c.mgmt) + toNum(c.worker) : ''), c.mgmt, c.worker]))}
      ${sub('Toilets & Sanitation')}
      ${table(['Staff Toilets', 'Male Toilets', 'Female Toilets', 'Total Toilets', 'Worker-to-Toilet Ratio'],
        [[b.staffToilets, b.maleToilets, b.femaleToilets, toi.total || '', ratioStr(toi.overall)]])}
    </div>`;

  // ---------- 3 fire safety ----------
  const ext: QtyRow[] = arr(d.basic.extinguishers);
  const eq: QtyRow[] = arr(d.basic.fireEquipment);
  const ffTotal = toNum(b.ffFighter) + toNum(b.ffRescuer) + toNum(b.ffFirstAider);
  const eqRows: any[][] = [];
  for (let i = 0; i < eq.length; i += 2) {
    eqRows.push([eq[i].label, eq[i].qty, eq[i + 1]?.label || '', eq[i + 1]?.qty ?? '']);
  }
  const s3 = `
    <div class="page">
      ${pageHead(3, 'Fire Safety & Emergency Preparedness')}
      ${kv([
        ['Building Approval Plan (RAJUK / Authority)', yn(b.buildingApproval, b.buildingApprovalRef)],
        ['Factory Layout Plan Approval (DIFE)', yn(b.layoutApproval, b.layoutApprovalRef)],
        ['Emergency Light with IPS Backup', b.emergencyLight],
      ], 1)}
      ${sub('Fire Fighting Team')}
      ${table(['Fire Fighter', 'Rescuer', 'First Aider', 'Total Team', 'Certified'],
        [[b.ffFighter, b.ffRescuer, b.ffFirstAider, ffTotal || '', b.ffCertified]])}
      ${sub('Fire Extinguishers')}
      ${table(['Type', 'Quantity'], ext.map(e => [e.label, e.qty]), {
        widths: ['70%', '30%'],
        foot: `<tfoot><tr><td class="tot">Total Fire Extinguishers</td><td class="tot">${fmt(sumQty(ext))}</td></tr></tfoot>`,
      })}
      ${sub('Fire Equipment')}
      ${table(['Equipment', 'Qty', 'Equipment', 'Qty'], eqRows, { widths: ['35%', '15%', '35%', '15%'] })}
    </div>`;

  // ---------- 4 premises ----------
  const landSft = p.landSft || p.landArea;
  const bdRows: any[][] = [];
  bd.forEach(bld => {
    bld.floors.forEach((f: any, i) => bdRows.push([i === 0 ? bld.name : '', f.name, f.sft ? fmt(toNum(f.sft)) : '', f.sft ? fmt(toNum(f.sft) * SFT_TO_SQM, 1) : '']));
    const bs = bld.floors.reduce((s, f: any) => s + toNum(f.sft), 0);
    bdRows.push([H(`<b>${esc(bld.name)} Total</b>`), H(`<b>${bld.floors.length} floor(s)</b>`), H(`<b>${fmt(bs)}</b>`), H(`<b>${fmt(bs * SFT_TO_SQM, 1)}</b>`)]);
  });
  const areaRows = areas.map((a: any) => [
    a.label, a.sft ? fmt(toNum(a.sft)) : '', a.sft ? fmt(toNum(a.sft) * SFT_TO_SQM, 1) : '',
    a.prod ? 'Production' : 'Non-production', a.inTotal === false ? 'No (overlap)' : 'Yes',
  ]);
  const s4 = `
    <div class="page">
      ${pageHead(4, 'Factory Premises')}
      ${kv([
        ['Total Land Area', H(`${val(landSft)}${p.landSqm ? ` sft / ${esc(p.landSqm)} sqm` : ''}${p.landKatha ? ` / ${esc(p.landKatha)} Katha` : ''}`)],
        ['Built-up Area (as per Fire License)', p.licensedArea],
        ['Total Number of Buildings', p.buildings || bdCalc.buildings || ''],
        ['Total Number of Floors', p.floors || bdCalc.floors || ''],
        ['Centralized Fire Detection', p.fireDetect],
        ['Fire Hydrant System', p.hydrant],
        ['Fire Water Reserve Tank Capacity', yn(p.reserveTank, [p.tankUnderground ? `${p.tankUnderground} L` : '', p.tankOverhead ? `Overhead: ${p.tankOverhead} L` : '', p.reserveTankCapacity].filter(Boolean).join(', '))],
        ['Fire Door Status', yn(p.fireDoor, p.fireDoorQty ? `Qty: ${p.fireDoorQty}` : '')],
        ['Number of Exits (Each Floor)', p.exits],
        ['Eye Wash Station', yn(p.eyeWash, p.eyeWashLocations)],
        ['Total ETP Area', p.etpArea],
        ['ETP Capacity (m³/hr)', p.etpCapacity],
        ['Generator / Substation (kVA)', p.generatorKva],
        ['Boiler Capacity (Ton/hr)', p.boilerCapacity],
        ...customRows(d.premises.customFields),
      ], 1)}
      ${bd.length ? sub('Building-wise Floor Breakdown') + table(['Building', 'Floor', 'Area (Sft)', 'Area (Sqm)'], bdRows, {
        widths: ['25%', '30%', '22%', '23%'],
        foot: `<tfoot><tr><td class="tot" colspan="2">Total Built-up Area</td><td class="tot">${fmt(bdCalc.sft)}</td><td class="tot">${fmt(bdCalc.sft * SFT_TO_SQM, 1)}</td></tr></tfoot>`,
      }) : ''}
      ${sub('Department-wise Area Breakdown')}
      ${table(['Department / Area', 'Sft', 'Sqm', 'Type', 'Counted in Total'], areaRows, {
        widths: ['34%', '16%', '16%', '20%', '14%'],
        foot: `<tfoot>
          <tr><td class="tot">Total Production Area</td><td class="tot">${fmt(areaCalc.prod)}</td><td class="tot">${fmt(areaCalc.prodSqm, 1)}</td><td class="tot" colspan="2"></td></tr>
          <tr><td class="tot">Total Factory Area</td><td class="tot">${fmt(areaCalc.total)}</td><td class="tot">${fmt(areaCalc.totalSqm, 1)}</td><td class="tot" colspan="2"></td></tr>
        </tfoot>`,
      })}
    </div>`;

  // ---------- 5 working hour ----------
  const s5 = `
    <div class="page">
      ${pageHead(5, 'Working Hour & Payment System')}
      ${kv([
        ['Working Days per Week', w.daysWeek],
        ['Normal Working Hours / Day', w.hoursDay],
        ['Overtime Hours / Day', w.overtime],
        ['Lunch / Break Schedule', w.breakHour],
        ['Operating Shifts', w.shifts],
        ['Time Keeping System', w.timeKeeping],
        ['Wage / Payment System', w.wageSystem],
        ['Pay Slip Given', w.paySlip],
        ['Payment Period', w.paymentPeriod],
        ['Monthly Salary Date', w.salaryDate],
        ['Overtime Payment Date', w.overtimeDate],
        ['Service Book / Hand Book Available', w.handbook],
        ['Minimum Wages (BDT)', w.minWage],
        ['Maternity Benefit Policy', w.maternityBenefit],
        ['Annual Leave Policy', w.annualLeave],
        ...customRows(d.working.customFields),
      ], 1)}
    </div>`;

  // ---------- 6 machinery ----------
  const catTotals = MACHINE_CATEGORIES.map(c => [c, machines.filter(m => m.category === c).reduce((s, m) => s + (Number(m.qty) || 0), 0)] as [string, number]).filter(x => x[1] > 0);
  const s6 = `
    <div class="page">
      ${pageHead(6, 'Machinery List')}
      ${catTotals.length ? `<div class="cats">${catTotals.map(([c, n]) => `<span><b>${fmt(n)}</b> ${esc(c)}</span>`).join('')}</div>` : ''}
      ${table(['S/L', 'Name of Machine', 'Category', 'Total Qty'], machines.map((m, i) => [i + 1, m.name, m.category, m.qty || 0]), {
        widths: ['9%', '56%', '19%', '16%'],
        foot: `<tfoot><tr><td class="tot" colspan="3">Grand Total</td><td class="tot">${fmt(machTotal)}</td></tr></tfoot>`,
      })}
    </div>`;

  // ---------- 7 certifications ----------
  const certRows = arr(d.working.certifications).map((c: any) => [c.name, c.status, c.auditType, c.score, fmtDate(c.validUntil)]);
  const accRows = arr(d.working.accordRows).map((c: any) => [c.org, c.category, c.auditNo, c.status, hasVal(c.cap) ? `${c.cap}%` : '', c.remarks]);
  const s7 = `
    <div class="page">
      ${pageHead(7, 'Certifications, Memberships & Audit Status')}
      ${sub('Certifications & Memberships')}
      ${table(['Certificate / Standard', 'Status', 'Audit Type', 'Score / Rating', 'Valid Until'], certRows, { widths: ['32%', '15%', '17%', '18%', '18%'] })}
      ${sub('RSC / ACCORD / Nirapon / National Safety Status')}
      ${table(['Organization', 'Audit Category', 'Follow-up / Audit No.', 'Status', 'CAP Progress', 'Remarks'], accRows, { widths: ['15%', '17%', '17%', '16%', '12%', '23%'] })}
    </div>`;

  // ---------- 8 floors ----------
  const floorRows = buildings.map(bld => {
    const fl = bld.floors.length ? bld.floors : [{ id: 'x', name: '', sections: [], remarks: '' } as FloorRow];
    return fl.map((f, i) => `
      <tr>
        ${i === 0 ? `<td class="bname" rowspan="${fl.length}">${val(bld.name)}</td>` : ''}
        <td class="fname">${val(f.name)}</td>
        <td>${f.sections.filter(s => hasVal(s.name)).map(s => esc(s.name)).join('<br>') || '–'}</td>
        <td>${val(f.remarks)}</td>
      </tr>`).join('');
  }).join('');
  const s8 = `
    <div class="page last">
      ${pageHead(8, "Factory's Floor Description")}
      <table class="grid">
        <thead><tr><th style="width:15%">Building</th><th style="width:15%">Floor</th><th>Sections / Lines / Departments</th><th style="width:22%">Remarks</th></tr></thead>
        <tbody>${floorRows || '<tr><td colspan="4" class="empty">No floors defined</td></tr>'}</tbody>
      </table>
      <div class="endnote">This is a system-generated document from the Sustainability Portal.</div>
    </div>`;

  const css = `
    @page { size: A4; margin: 13mm 12mm 15mm 12mm; @bottom-center { content: "Page " counter(page) " of " counter(pages); font-size: 8px; color: #94a3b8; } }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; margin: 0; color: #0f172a; font-size: 10.5pt; line-height: 1.4; }
    .page { break-after: page; page-break-after: always; }
    .page.last { break-after: auto; page-break-after: auto; }
    .runhead { display: flex; align-items: center; gap: 10px; padding-bottom: 7px; border-bottom: 1.5px solid #10b981; margin-bottom: 12px; }
    .runhead img { height: 34px; width: auto; object-fit: contain; }
    .runhead div { display: flex; flex-direction: column; }
    .runhead b { font-size: 11pt; color: #065f46; text-transform: uppercase; letter-spacing: .4px; }
    .runhead span { font-size: 10pt; color: #64748b; }
    .section-title { display: flex; align-items: center; gap: 8px; font-size: 14pt; font-weight: 800; color: #064e3b; background: linear-gradient(90deg,#ecfdf5,#fff); padding: 6px 10px; border-left: 4px solid #10b981; margin: 0 0 10px; text-transform: uppercase; letter-spacing: .4px; }
    .section-title span { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: #10b981; color: #fff; font-size: 10px; }
    .sub { font-weight: 800; font-size: 12pt; color: #334155; margin: 12px 0 5px; text-transform: uppercase; letter-spacing: .5px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    thead { display: table-header-group; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; font-size: 10pt; text-align: left; vertical-align: top; }
    table.grid th { background: #f1f5f9; color: #475569; font-size: 10pt; text-transform: uppercase; letter-spacing: .3px; }
    table.kv th.k { width: 36%; background: #f8fafc; color: #334155; font-weight: 700; }
    table.kv td.v { color: #1e293b; }
    td.empty { text-align: center; color: #94a3b8; padding: 9px; }
    td.tot { background: #ecfdf5; font-weight: 800; color: #064e3b; text-align: right; }
    td.bname { font-weight: 800; background: #f8fafc; color: #065f46; }
    td.fname { font-weight: 700; }
    .cats { display: flex; gap: 8px; margin-bottom: 8px; }
    .cats span { flex: 1; border: 1px solid #a7f3d0; background: #ecfdf5; border-radius: 6px; padding: 5px 8px; font-size: 9px; color: #065f46; }
    .cats b { font-size: 13px; margin-right: 3px; }
    .endnote { margin-top: 26px; text-align: center; font-size: 9px; color: #94a3b8; }
    .cover { display: flex; flex-direction: column; min-height: 0; }
    .cover-top { display: flex; justify-content: space-between; align-items: flex-start; }
    .cover-logo { height: 70px; width: auto; object-fit: contain; }
    .cover-meta { text-align: right; font-size: 8.5px; color: #64748b; }
    .cover-title { text-align: center; padding: 16px 20px 14px; }
    .kicker { display: inline-block; font-size: 9.5px; font-weight: 800; letter-spacing: 3px; text-transform: uppercase; color: #059669; border-bottom: 2px solid #10b981; padding-bottom: 3px; }
    .cover h1 { margin: 10px 0 4px; font-size: 25px; line-height: 1.15; color: #064e3b; text-transform: uppercase; letter-spacing: .5px; }
    .addr { margin: 0 0 8px; color: #475569; font-size: 10.5px; }
    .chip { display: inline-block; background: #064e3b; color: #fff; font-size: 9.5px; font-weight: 700; padding: 3px 12px; border-radius: 99px; letter-spacing: .5px; }
    .photos { display: grid; gap: 3mm; height: 82mm; margin-bottom: 10px; }
    .photos.p1 { grid-template-columns: 1fr; } .photos.p2 { grid-template-columns: 1fr 1fr; }
    .photos.p3 { grid-template-columns: 1.6fr 1fr; grid-template-rows: 1fr 1fr; }
    .photos.p3 figure:first-child { grid-row: span 2; }
    .photos figure { margin: 0; position: relative; overflow: hidden; border-radius: 2.5mm; background: #e2e8f0; min-height: 0; }
    .photos img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .photos figcaption { position: absolute; left: 0; right: 0; bottom: 0; padding: 10px 9px 5px; font-size: 8.5px; font-weight: 700; color: #fff; background: linear-gradient(transparent, rgba(0,0,0,.7)); }
    .photos-empty { min-height: 14mm; border: 1.5px dashed #cbd5e1; border-radius: 2.5mm; display: flex; align-items: center; justify-content: center; color: #94a3b8; margin-bottom: 10px; }
    .facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px; }
    .facts div { border: 1px solid #a7f3d0; background: #ecfdf5; border-radius: 6px; padding: 7px 10px; }
    .facts b { display: block; font-size: 13px; color: #064e3b; }
    .facts span { font-size: 8px; text-transform: uppercase; letter-spacing: .6px; color: #64748b; font-weight: 700; }
    .procs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
    .procs i { font-style: normal; font-size: 8.5px; font-weight: 700; padding: 2px 9px; border-radius: 99px; background: #d1fae5; color: #065f46; }
    .contents { margin-top: 12px; border-top: 1px solid #e2e8f0; padding-top: 8px; }
    .ct { font-size: 9px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; color: #334155; margin-bottom: 3px; }
    .contents ol { columns: 2; margin: 0; padding-left: 16px; font-size: 9.5px; color: #475569; }
    .stds { margin-top: 8px; text-align: center; font-size: 8.5px; color: #94a3b8; letter-spacing: .3px; }
  `;

  const reportSections = [
    included.fp_basic_info ? s1 + s2 + s3 : '',
    included.fp_premises ? s4 : '',
    included.fp_working_hour ? s5 + s7 : '',
    included.fp_machinery_list ? s6 : '',
    included.fp_floor_glance ? s8 : '',
  ].join('');
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" /><title>Factory Profile - ${esc(d.unitCode)}</title><style>${css}</style></head>
<body>${cover}${reportSections}
<script>window.addEventListener('load', function () { setTimeout(function () { window.focus(); window.print(); }, 500); });</script>
</body></html>`;
};

// ============================================================
// COMPONENT
// ============================================================
const FactoryProfile: React.FC<FactoryProfileProps> = ({
  activeSubModule, selectedUnit, unitFullName, userRole, restGet, restSet
}) => {
  const [pageEditing, setPageEditing] = useState(false);
  const isViewer = userRole === 'viewer' || !pageEditing;
  const [pdfSections, setPdfSections] = useState<Record<ModuleId, boolean>>({
    fp_basic_info: true, fp_premises: true, fp_working_hour: true, fp_floor_glance: true, fp_machinery_list: true,
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState('');
  const [loadError, setLoadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [store, setStore] = useState<{ module: string; doc: any }>({ module: '', doc: null });
  const [savedSnap, setSavedSnap] = useState('');
  const [cachedPhotos, setCachedPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState('');
  const [newProcess, setNewProcess] = useState('');
  const [machineQuery, setMachineQuery] = useState('');
  const [machineCat, setMachineCat] = useState('All');

  const doc = store.module === activeSubModule ? store.doc : null;
  const isKnown = (MODULE_IDS as string[]).includes(activeSubModule);

  useEffect(() => {
    const onEditingChange = (event: Event) => setPageEditing((event as CustomEvent<boolean>).detail === true);
    window.addEventListener('portal-page-editing-changed', onEditingChange);
    return () => window.removeEventListener('portal-page-editing-changed', onEditingChange);
  }, []);

  // ---------- load ----------
  useEffect(() => {
    let alive = true;
    if (!selectedUnit || !activeSubModule) return;
    const mod = activeSubModule as ModuleId;
    if (!isKnown) { setStore({ module: mod, doc: null }); setLoading(false); return; }
    setCachedPhotos([]);
    (async () => {
      setLoading(true);
      setLoadError('');
      try {
        const base = `units/${selectedUnit}/factory_profile`;
        const [raw, basicRaw] = await Promise.all([
          restGet(`${base}/${mod}`),
          mod !== 'fp_basic_info' ? restGet(`${base}/fp_basic_info`).catch(() => null) : Promise.resolve(null),
        ]);
        if (!alive) return;
        const d = mod === 'fp_premises'
          ? normPremises(raw, arr(obj(basicRaw).basicInfo?.processes))
          : NORMALIZERS[mod](raw);
        setStore({ module: mod, doc: d });
        setSavedSnap(JSON.stringify(toPayload(mod, d)));
        if (mod === 'fp_basic_info') setCachedPhotos(d.coverPhotos);
        else setCachedPhotos(arr(obj(basicRaw).coverPhotos));
      } catch (err: any) {
        console.error('Error fetching factory profile data:', err);
        if (!alive) return;
        // Safe mode: show the empty form but block saving so existing data can never be overwritten
        const d = NORMALIZERS[mod](null);
        setStore({ module: mod, doc: d });
        setSavedSnap(JSON.stringify(toPayload(mod, d)));
        setLoadError(err?.message || 'Could not load saved data.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUnit, activeSubModule, reloadTick]);

  const dirty = useMemo(
    () => (doc ? JSON.stringify(toPayload(activeSubModule, doc)) !== savedSnap : false),
    [doc, activeSubModule, savedSnap]
  );
  const progress = useMemo(() => computeProgress(activeSubModule, doc), [activeSubModule, doc]);

  // ---------- state helpers ----------
  const patch = (fn: (d: any) => any) =>
    setStore(s => (s.module === activeSubModule && s.doc ? { ...s, doc: fn(s.doc) } : s));
  const setSec = (sec: string, key: string, val: any) =>
    patch(d => ({ ...d, [sec]: { ...(d[sec] || {}), [key]: val } }));
  const addTo = (list: string, row: any) => patch(d => ({ ...d, [list]: [...d[list], row] }));
  const updIn = (list: string, id: string, p: any) =>
    patch(d => ({ ...d, [list]: d[list].map((x: any) => (x.id === id ? { ...x, ...p } : x)) }));
  const delFrom = (list: string, id: string) => patch(d => ({ ...d, [list]: d[list].filter((x: any) => x.id !== id) }));

  // field factories (called as functions, so inputs keep focus)
  const T = (sec: string, key: string, label: string, o: { placeholder?: string; suffix?: string; className?: string; hint?: string; mode?: any } = {}) => (
    <Field label={label} hint={o.hint} className={o.className}>
      <TextIn disabled={isViewer} value={doc[sec]?.[key]} onChange={v => setSec(sec, key, v)} placeholder={o.placeholder} suffix={o.suffix} inputMode={o.mode} />
    </Field>
  );
  const YN = (sec: string, key: string, label: string) => (
    <Field label={label}><YesNo disabled={isViewer} value={doc[sec]?.[key]} onChange={v => setSec(sec, key, v)} /></Field>
  );
  const YND = (sec: string, key: string, dKey: string, label: string, ph: string) => (
    <YesNoDetail disabled={isViewer} label={label} value={doc[sec]?.[key]} onChange={v => setSec(sec, key, v)}
      detail={doc[sec]?.[dKey]} onDetail={v => setSec(sec, dKey, v)} detailPlaceholder={ph} />
  );

  const customFieldsCard = (title: string, addLabel: string) => (
    <Card icon={Wrench} title={title} subtitle="Add any extra index required by a buyer or auditor" tone="slate"
      action={!isViewer ? <AddBtn onClick={() => addTo('customFields', { id: uid(), label: '', value: '' })}>{addLabel}</AddBtn> : undefined}>
      <div className="space-y-2.5">
        {doc.customFields.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 py-5 text-center text-xs text-slate-400">No custom fields added.</div>}
        {doc.customFields.map((f: CustomField) => (
          <div key={f.id} className="flex gap-2.5">
            <input disabled={isViewer} placeholder="Field label" value={f.label || ''} onChange={e => updIn('customFields', f.id, { label: e.target.value })} className={`${INPUT} w-1/3 font-medium`} />
            <input disabled={isViewer} placeholder="Value" value={f.value || ''} onChange={e => updIn('customFields', f.id, { value: e.target.value })} className={`${INPUT} flex-1`} />
            {!isViewer && <DelBtn onClick={() => delFrom('customFields', f.id)} />}
          </div>
        ))}
      </div>
    </Card>
  );

  // ---------- save ----------
  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!doc || isViewer || !isKnown) return false;
    setSaving(true);
    try {
      const path = `units/${selectedUnit}/factory_profile/${activeSubModule}`;
      const payload = toPayload(activeSubModule, doc);
      const separator = path.lastIndexOf('/');
      await restSet(path.slice(0, separator), path.slice(separator + 1), JSON.parse(JSON.stringify(payload)));
      setSavedSnap(JSON.stringify(payload));
      if (activeSubModule === 'fp_basic_info') setCachedPhotos(doc.coverPhotos);
      setToast('Saved successfully!');
      setTimeout(() => setToast(''), 3000);
      return true;
    } catch (err: any) {
      console.error(err);
      alert('Save failed: ' + (err.message || 'Unknown error'));
      return false;
    } finally {
      setSaving(false);
    }
  }, [doc, isViewer, isKnown, selectedUnit, activeSubModule, restSet]);

  useEffect(() => {
    const onSaveRequest = (event: Event) => {
      const request = (event as CustomEvent<{ promises: Promise<boolean>[] }>).detail;
      if (request && !isViewer && isKnown && doc && !loadError) {
        request.promises.push(handleSave());
      }
    };
    window.addEventListener('portal-save-request', onSaveRequest);
    return () => window.removeEventListener('portal-save-request', onSaveRequest);
  }, [doc, handleSave, isKnown, isViewer, loadError]);

  // ---------- PDF ----------
  const generatePDF = async () => {
    if (!Object.values(pdfSections).some(Boolean)) {
      alert('Select at least one Factory Profile section to include in the PDF.');
      return;
    }
    // open synchronously so popup blockers allow it
    const printWindow = window.open('', '_blank');
    if (!printWindow) { alert('Please allow pop-ups to download the profile PDF.'); return; }
    printWindow.document.write('<html><body style="font-family:Arial;padding:40px;color:#065f46">Preparing factory profile…</body></html>');
    setExporting(true);
    try {
      const base = `units/${selectedUnit}/factory_profile`;
      const [basicData, premisesData, workingData, floorsData, machinesData] = await Promise.all([
        restGet(`${base}/fp_basic_info`), restGet(`${base}/fp_premises`), restGet(`${base}/fp_working_hour`),
        restGet(`${base}/fp_floor_glance`), restGet(`${base}/fp_machinery_list`),
      ]);
      const pick = (m: ModuleId, raw: any) => (activeSubModule === m && doc ? doc : NORMALIZERS[m](raw));

      const dir: any = (UNIT_DIRECTORY || {})[selectedUnit] || {};
      const processes = arr(obj(basicData).basicInfo?.processes);
      const html = buildProfileHTML({
        unitCode: selectedUnit,
        fullName: dir.fullName || unitFullName || selectedUnit,
        address: dir.address || '',
        logoSrc: window.location.origin + '/epyllion-logo.png',
        basic: pick('fp_basic_info', basicData),
        premises: activeSubModule === 'fp_premises' && doc ? doc : normPremises(premisesData, processes),
        working: pick('fp_working_hour', workingData),
        floors: pick('fp_floor_glance', floorsData),
        machines: pick('fp_machinery_list', machinesData),
      }, pdfSections);
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
    } catch (err) {
      console.error(err);
      printWindow.close();
      alert('Failed to generate PDF report.');
    } finally {
      setExporting(false);
    }
  };

  // ============================================================
  // SUB-MODULE RENDERERS
  // ============================================================
  const renderBasic = () => {
    const b = doc.basicInfo;
    const pr = progress.parts;
    const man = calcManpower(b);
    const toi = calcToilets(b, man);
    const customProcs: string[] = arr(b.customProcessList);
    const procList = [
      ...PROCESS_OPTIONS,
      ...customProcs.filter(p => !PROCESS_OPTIONS.includes(p)),
      ...arr(b.processes).filter((p: string) => !PROCESS_OPTIONS.includes(p) && !customProcs.includes(p)),
    ];
    const toggleProcess = (p: string) => {
      const cur: string[] = arr(b.processes);
      setSec('basicInfo', 'processes', cur.includes(p) ? cur.filter(x => x !== p) : [...cur, p]);
    };
    const addProcess = () => {
      const name = newProcess.trim();
      if (!name) return;
      if (!procList.some(p => p.toLowerCase() === name.toLowerCase())) setSec('basicInfo', 'customProcessList', [...customProcs, name]);
      if (!arr(b.processes).includes(name)) setSec('basicInfo', 'processes', [...arr(b.processes), name]);
      setNewProcess('');
    };
    const removeCustomProcess = (p: string) => {
      patch(d => ({
        ...d,
        basicInfo: {
          ...d.basicInfo,
          customProcessList: arr(d.basicInfo.customProcessList).filter((x: string) => x !== p),
          processes: arr(d.basicInfo.processes).filter((x: string) => x !== p),
        },
      }));
    };
    const ffTotal = toNum(b.ffFighter) + toNum(b.ffRescuer) + toNum(b.ffFirstAider);

    const contactCols: Col[] = [
      { key: 'name', label: 'Name' },
      { key: 'designation', label: 'Designation' },
      { key: 'department', label: 'Department' },
      { key: 'phone', label: 'Tel / Cell' },
      { key: 'email', label: 'E-mail' },
    ];

    return (
      <>
        {/* COVER PHOTOS */}
        <Card icon={Camera} title="Factory Cover & Facility Photos" subtitle="Shown on the profile header and on Page 1 of the PDF · auto-compressed (max 3)" tone="violet" progress={pr.photos}
          action={!isViewer && doc.coverPhotos.length < 3 ? (
            <AddBtn onClick={() => addTo('coverPhotos', { id: uid(), label: 'Additional Facility Photo', src: '' })}>Add Photo Slot</AddBtn>
          ) : undefined}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {doc.coverPhotos.map((ph: Photo, i: number) => (
              <PhotoSlot key={ph.id} photo={ph} disabled={isViewer} canRemove={i >= 2}
                onChange={p => updIn('coverPhotos', ph.id, p)} onRemove={() => delFrom('coverPhotos', ph.id)} onError={setPhotoError} />
            ))}
          </div>
          {photoError && <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-rose-600"><AlertTriangle size={13} /> {photoError}</p>}
        </Card>

        {/* IDENTITY */}
        <Card icon={Building2} title="Facility Identity & Governance" subtitle="Legal name, ownership, capacity and memberships" progress={pr.identity}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {T('basicInfo', 'name', 'Facility Name (As per license)')}
            {T('basicInfo', 'address', 'Facility Address')}
            <Field label="GPS Coordinates / Google Maps Link">
              <div className="relative">
                <MapPin size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input disabled={isViewer} value={b.gps || ''} placeholder="23.8103, 90.4125 or https://maps.app.goo.gl/…" onChange={e => setSec('basicInfo', 'gps', e.target.value)} className={`${INPUT} pl-9`} />
              </div>
              {/^https?:\/\//i.test(b.gps || '') && <a href={b.gps} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[11px] font-semibold text-emerald-600 hover:underline">Open in Maps ↗</a>}
            </Field>
            {T('basicInfo', 'zip', 'Zip Code')}
            <Field label="Ownership Type"><SelectIn disabled={isViewer} value={b.ownershipType} options={OWNERSHIP_TYPES} onChange={v => setSec('basicInfo', 'ownershipType', v)} /></Field>
            <Field label="Name of Owner(s)"><TextArea disabled={isViewer} value={b.owner} placeholder="One owner per line" onChange={v => setSec('basicInfo', 'owner', v)} /></Field>
            {T('basicInfo', 'yearsOperation', 'Year of Establishment')}
            {T('basicInfo', 'lines', 'Number of Production Lines / Tables')}
            {T('basicInfo', 'buyer', 'Major Buyer(s)')}
            {T('basicInfo', 'capacity', 'Monthly Production Capacity', { suffix: 'Pcs / Kg' })}
            {T('basicInfo', 'turnover', 'Annual Turnover (Optional)')}
          </div>
          <div className="mt-6 border-t border-slate-200/70 pt-5">
            <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Bank & Trade Body Membership</div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {T('basicInfo', 'bankRef', 'Bank / A/C Reference')}
              {T('basicInfo', 'epbNo', 'EPB Registration No.')}
              {T('basicInfo', 'bgmeaNo', 'BGMEA Membership No.')}
              {T('basicInfo', 'bkmeaNo', 'BKMEA Membership No.')}
            </div>
          </div>
        </Card>

        {/* WORKFORCE */}
        <Card icon={Users} title="Total Manpower" subtitle="Ratios are calculated automatically" tone="sky" progress={pr.workforce}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {T('basicInfo', 'totalMale', 'Male Workers', { mode: 'numeric', placeholder: '0' })}
            {T('basicInfo', 'totalFemale', 'Female Workers', { mode: 'numeric', placeholder: '0' })}
            {T('basicInfo', 'totalStaff', 'Staff', { mode: 'numeric', placeholder: '0' })}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Total Manpower" value={man.total ? fmt(man.total) : ''} tone="sky" />
            <Stat label="Male : Female Ratio" value={man.ratio} sub={man.m + man.f > 0 ? `${fmt(man.m)} male · ${fmt(man.f)} female` : undefined} tone="sky" />
            <Stat label="Staff Share" value={man.total ? `${Math.round((man.s / man.total) * 100)}%` : ''} tone="sky" />
          </div>
        </Card>

        {/* PROCESSES */}
        <Card icon={Cog} title="Manufacturing Processes" subtitle="Tick everything performed in-house" tone="amber" progress={pr.processes}>
          <div className="flex flex-wrap gap-2">
            {procList.map(p => {
              const on = arr(b.processes).includes(p);
              const isCustom = customProcs.includes(p) || (!PROCESS_OPTIONS.includes(p));
              return (
                <span key={p} className={`inline-flex items-center gap-1 rounded-full border text-xs font-semibold transition-all ${on ? 'border-emerald-500 bg-emerald-600 text-white shadow shadow-emerald-600/20' : 'border-slate-200 bg-white/70 text-slate-600 hover:border-emerald-300'}`}>
                  <button type="button" disabled={isViewer} onClick={() => toggleProcess(p)} className="flex items-center gap-1.5 py-1.5 pl-3 pr-3 disabled:cursor-not-allowed">
                    {on && <CheckCircle2 size={13} />} {p}
                  </button>
                  {isCustom && !isViewer && (
                    <button type="button" title="Remove custom process" onClick={() => removeCustomProcess(p)} className={`mr-2 ${on ? 'text-white/70 hover:text-white' : 'text-slate-400 hover:text-rose-500'}`}><X size={12} /></button>
                  )}
                </span>
              );
            })}
          </div>
          {!isViewer && (
            <div className="mt-4 flex max-w-md gap-2">
              <input value={newProcess} placeholder="+ Add Custom Process (e.g. Laser Cutting)" onChange={e => setNewProcess(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') addProcess(); }} className={INPUT} />
              <button type="button" onClick={addProcess} className="rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-95">Add</button>
            </div>
          )}
        </Card>

        {/* CONTACTS */}
        <Card icon={Users} title="Factory Contact Persons" subtitle="Primary points of contact for buyers and auditors" tone="sky" progress={pr.contacts}
          action={!isViewer ? <AddBtn onClick={() => addTo('contacts', { id: uid(), name: '', designation: '', department: '', phone: '', email: '' })}>Add Contact</AddBtn> : undefined}>
          <RowsEditor idPrefix="ct" cols={contactCols} rows={doc.contacts} disabled={isViewer} empty="No contact persons added yet."
            onChange={(id, p) => updIn('contacts', id, p)} onDelete={id => delFrom('contacts', id)} />
        </Card>

        <Card icon={ShieldCheck} title="Sustainability / Compliance Team" subtitle="Team responsible for social, environmental and safety compliance" tone="emerald"
          action={!isViewer ? <AddBtn onClick={() => addTo('complianceTeam', { id: uid(), name: '', designation: '', department: '', phone: '', email: '' })}>Add Member</AddBtn> : undefined}>
          <RowsEditor idPrefix="ctm" cols={contactCols} rows={doc.complianceTeam} disabled={isViewer} empty="No team members added yet."
            onChange={(id, p) => updIn('complianceTeam', id, p)} onDelete={id => delFrom('complianceTeam', id)} />
        </Card>

        {/* MEDICAL & WELFARE */}
        <Card icon={Stethoscope} title="Medical & Welfare Facilities" subtitle="Health services and worker amenities" tone="rose" progress={pr.welfare}>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {YND('basicInfo', 'doctor', 'doctorDetails', 'Full-Time Doctor', 'Name / qualification / hours')}
            {YND('basicInfo', 'nurse', 'nurseDetails', 'Full-Time Nurse', 'Certified or not / details')}
            {YND('basicInfo', 'childCare', 'childCareCapacity', 'Child Care with Wash Facility', 'Capacity (children)')}
            <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3 transition hover:border-emerald-200">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">Dining Area</span>
                <YesNo disabled={isViewer} value={b.dining} onChange={v => setSec('basicInfo', 'dining', v)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <TextIn disabled={isViewer} value={b.diningCapacity} placeholder="Seating capacity" onChange={v => setSec('basicInfo', 'diningCapacity', v)} />
                <TextIn disabled={isViewer} value={b.diningShifts} placeholder="Shifts" onChange={v => setSec('basicInfo', 'diningShifts', v)} />
              </div>
            </div>
            {YND('basicInfo', 'drinkingWater', 'waterCapacity', 'Drinking Water Facility', 'Points / capacity / method')}
            {YND('basicInfo', 'contractWorkers', 'contractCount', 'Contract Workers', 'Headcount')}
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
            {T('basicInfo', 'firstAid', 'First Aid Box Quantity', { mode: 'numeric' })}
            {T('basicInfo', 'firstAider', 'Total First Aiders', { mode: 'numeric' })}
            {T('basicInfo', 'complainBox', 'Number of Complaint Boxes', { mode: 'numeric' })}
          </div>

          <div className="mt-6 border-t border-slate-200/70 pt-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Welfare / Participation (PC) / Safety Committees</span>
              {!isViewer && <AddBtn subtle onClick={() => addTo('committees', { id: uid(), name: '', exists: '', total: '', mgmt: '', worker: '', custom: true })}>Add Committee</AddBtn>}
            </div>
            <div className="space-y-2.5">
              {doc.committees.map((c: any) => {
                const autoTotal = toNum(c.mgmt) + toNum(c.worker);
                return (
                  <div key={c.id} className="grid grid-cols-2 items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/60 p-2.5 md:grid-cols-[1.6fr_auto_1fr_1fr_1fr_auto]">
                    {c.custom ? (
                      <input disabled={isViewer} value={c.name} placeholder="Committee name" onChange={e => updIn('committees', c.id, { name: e.target.value })} className={INPUT} />
                    ) : (
                      <span className="col-span-2 text-xs font-semibold text-slate-700 md:col-span-1">{c.name}</span>
                    )}
                    <YesNo disabled={isViewer} value={c.exists} onChange={v => updIn('committees', c.id, { exists: v })} />
                    <TextIn disabled={isViewer} value={c.total} placeholder={autoTotal ? `Total (${autoTotal})` : 'Total members'} onChange={v => updIn('committees', c.id, { total: v })} />
                    <TextIn disabled={isViewer} value={c.mgmt} placeholder="Management" onChange={v => updIn('committees', c.id, { mgmt: v })} />
                    <TextIn disabled={isViewer} value={c.worker} placeholder="Workers" onChange={v => updIn('committees', c.id, { worker: v })} />
                    {c.custom && !isViewer ? <DelBtn onClick={() => delFrom('committees', c.id)} /> : <span />}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        {/* SANITATION */}
        <Card icon={Droplets} title="Toilets & Sanitation" subtitle="Totals and worker-to-toilet ratio are calculated for you" tone="sky" progress={pr.sanitation}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {T('basicInfo', 'staffToilets', 'Staff Toilets', { mode: 'numeric', placeholder: '0' })}
            {T('basicInfo', 'maleToilets', 'Male Toilets', { mode: 'numeric', placeholder: '0' })}
            {T('basicInfo', 'femaleToilets', 'Female Toilets', { mode: 'numeric', placeholder: '0' })}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Total Toilets" value={toi.total ? fmt(toi.total) : ''} tone="sky" />
            <Stat label="Worker-to-Toilet Ratio" value={ratioStr(toi.overall)} sub="Total manpower ÷ total toilets (audits commonly expect ≈ 25 : 1 or better)" tone="sky" />
            <Stat label="Per Gender" value={toi.maleRatio || toi.femaleRatio ? `M ${ratioStr(toi.maleRatio) || '–'} · F ${ratioStr(toi.femaleRatio) || '–'}` : ''} tone="sky" />
          </div>
        </Card>

        {/* FIRE SAFETY */}
        <Card icon={Flame} title="Fire Safety & Emergency Preparedness" subtitle="Approvals, fire team, extinguishers and equipment" tone="rose" progress={pr.fire}>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {YND('basicInfo', 'buildingApproval', 'buildingApprovalRef', 'Building Approval Plan (RAJUK / Authority)', 'Reference / date')}
            {YND('basicInfo', 'layoutApproval', 'layoutApprovalRef', 'Factory Layout Plan Approval (DIFE)', 'Reference / date')}
            <div className="rounded-xl border border-slate-200/80 bg-white/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">Emergency Light with IPS Backup</span>
                <YesNo disabled={isViewer} value={b.emergencyLight} onChange={v => setSec('basicInfo', 'emergencyLight', v)} />
              </div>
            </div>
          </div>

          <div className="mt-6">
            <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Fire Fighting Team</div>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
              {T('basicInfo', 'ffFighter', 'Fire Fighter', { mode: 'numeric', placeholder: '0' })}
              {T('basicInfo', 'ffRescuer', 'Rescuer', { mode: 'numeric', placeholder: '0' })}
              {T('basicInfo', 'ffFirstAider', 'First Aider', { mode: 'numeric', placeholder: '0' })}
              <Field label="Total Team"><div className={`${INPUT} flex items-center font-bold !bg-emerald-50 !border-emerald-200 text-emerald-800`}>{ffTotal ? fmt(ffTotal) : '–'}</div></Field>
              {T('basicInfo', 'ffCertified', 'Certified Count', { mode: 'numeric', placeholder: '0' })}
            </div>
          </div>

          <div className="mt-6 border-t border-slate-200/70 pt-5">
            <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Fire Extinguishers (Auto-Totaling)</div>
            <QtyGrid rows={doc.extinguishers} disabled={isViewer} addLabel="Add Type" totalLabel="Total Extinguishers" namePlaceholder="Extinguisher type"
              onQty={(id, v) => updIn('extinguishers', id, { qty: v })} onLabel={(id, v) => updIn('extinguishers', id, { label: v })}
              onDelete={id => delFrom('extinguishers', id)} onAdd={() => addTo('extinguishers', { id: uid(), label: '', qty: '', custom: true })} />
          </div>

          <div className="mt-6 border-t border-slate-200/70 pt-5">
            <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">Fire Equipment Grid</div>
            <QtyGrid rows={doc.fireEquipment} disabled={isViewer} addLabel="Add Equipment" totalLabel="Total Equipment" namePlaceholder="Equipment name"
              onQty={(id, v) => updIn('fireEquipment', id, { qty: v })} onLabel={(id, v) => updIn('fireEquipment', id, { label: v })}
              onDelete={id => delFrom('fireEquipment', id)} onAdd={() => addTo('fireEquipment', { id: uid(), label: '', qty: '', custom: true })} />
          </div>
        </Card>

        {customFieldsCard('Additional Custom Fields', 'Add Custom Field / Row')}
      </>
    );
  };

  const renderPremises = () => {
    const p = doc.premises;
    const pr = progress.parts;
    const bd: BuildingRow[] = doc.buildingBreakdown;
    const bc = calcBuildings(bd);
    const ac = calcAreas(doc.areas);

    const onSft = (v: string) => {
      const n = toNum(v);
      patch(d => ({
        ...d,
        premises: {
          ...d.premises, landSft: v,
          landSqm: n ? (n * SFT_TO_SQM).toFixed(2) : '',
          landKatha: n ? (n / SFT_PER_KATHA).toFixed(3) : '',
        },
      }));
    };

    const updBuilding = (id: string, pch: any) => patch(d => ({ ...d, buildingBreakdown: d.buildingBreakdown.map((x: any) => (x.id === id ? { ...x, ...pch } : x)) }));
    const updBFloor = (bid: string, fid: string, pch: any) => patch(d => ({
      ...d, buildingBreakdown: d.buildingBreakdown.map((x: any) => (x.id === bid ? { ...x, floors: x.floors.map((f: any) => (f.id === fid ? { ...f, ...pch } : f)) } : x)),
    }));
    const addBFloor = (bid: string, basement = false) => patch(d => ({
      ...d, buildingBreakdown: d.buildingBreakdown.map((x: any) => (x.id === bid
        ? { ...x, floors: [...x.floors, { id: uid(), name: basement ? 'Basement' : nextFloorName(x.floors), sft: '' }] } : x)),
    }));
    const delBFloor = (bid: string, fid: string) => patch(d => ({
      ...d, buildingBreakdown: d.buildingBreakdown.map((x: any) => (x.id === bid ? { ...x, floors: x.floors.filter((f: any) => f.id !== fid) } : x)),
    }));

    return (
      <>
        <Card icon={Ruler} title="Land & Structure" subtitle="Land area converts automatically between Sft, Sqm and Katha (1 Katha = 720 sft)" tone="emerald" progress={pr.land}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Field label="Total Land Area (Sft)"><TextIn disabled={isViewer} value={p.landSft} suffix="Sft" inputMode="decimal" onChange={onSft} /></Field>
            {T('premises', 'landSqm', 'Total Land Area (Sqm)', { suffix: 'Sqm', mode: 'decimal' })}
            {T('premises', 'landKatha', 'Total Land Area (Katha)', { suffix: 'Katha', mode: 'decimal' })}
            {T('premises', 'landArea', 'Land Area — as entered / notes', { hint: 'Free-text field kept from earlier entries' })}
            {T('premises', 'licensedArea', 'Built-up Area (as per Fire License)', { suffix: 'Sft' })}
            <Field label="Total Number of Buildings" hint={bc.buildings && String(bc.buildings) !== String(p.buildings) ? `Calculated from breakdown: ${bc.buildings}` : undefined}>
              <TextIn disabled={isViewer} value={p.buildings} placeholder={bc.buildings ? String(bc.buildings) : ''} inputMode="numeric" onChange={v => setSec('premises', 'buildings', v)} />
            </Field>
            <Field label="Total Number of Floors" hint={bc.floors && String(bc.floors) !== String(p.floors) ? `Calculated from breakdown: ${bc.floors}` : undefined}>
              <TextIn disabled={isViewer} value={p.floors} placeholder={bc.floors ? String(bc.floors) : ''} inputMode="numeric" onChange={v => setSec('premises', 'floors', v)} />
            </Field>
          </div>
        </Card>

        <Card icon={Building2} title="Building-wise Floor Breakdown" subtitle="Floor-by-floor built-up area (Sft) for every building" tone="sky"
          action={!isViewer ? <AddBtn onClick={() => addTo('buildingBreakdown', { id: uid(), name: `Building-${bd.length + 1}`, floors: [] })}>Add Building</AddBtn> : undefined}>
          {bd.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400">No buildings added yet — use “Add Building” to start the breakdown.</div>}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {bd.map(bld => {
              const bs = bld.floors.reduce((s, f: any) => s + toNum(f.sft), 0);
              return (
                <div key={bld.id} className="rounded-2xl border border-slate-200 bg-white/60 p-4">
                  <div className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2">
                    <Building2 size={16} className="text-sky-500" />
                    <input disabled={isViewer} value={bld.name} placeholder="Building name" onChange={e => updBuilding(bld.id, { name: e.target.value })} className="flex-1 bg-transparent text-sm font-bold text-slate-800 outline-none placeholder:font-normal" />
                    <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-700">{fmt(bs)} Sft</span>
                    {!isViewer && <DelBtn title="Remove building" onClick={() => { if (window.confirm(`Remove ${bld.name || 'this building'}?`)) delFrom('buildingBreakdown', bld.id); }} />}
                  </div>
                  <div className="space-y-2">
                    {bld.floors.map((f: any) => (
                      <div key={f.id} className="flex items-center gap-2">
                        <input disabled={isViewer} value={f.name} placeholder="Floor" onChange={e => updBFloor(bld.id, f.id, { name: e.target.value })} className={`${INPUT} !py-1.5 flex-1`} />
                        <div className="w-36"><TextIn disabled={isViewer} value={f.sft} suffix="Sft" inputMode="decimal" onChange={v => updBFloor(bld.id, f.id, { sft: v })} /></div>
                        {!isViewer && <button type="button" onClick={() => delBFloor(bld.id, f.id)} className="text-slate-300 hover:text-rose-500"><X size={15} /></button>}
                      </div>
                    ))}
                  </div>
                  {!isViewer && (
                    <div className="mt-3 flex gap-1">
                      <AddBtn subtle onClick={() => addBFloor(bld.id)}>Add Floor</AddBtn>
                      <AddBtn subtle onClick={() => addBFloor(bld.id, true)}>Basement</AddBtn>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {bd.length > 0 && (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <Stat label="Buildings" value={String(bc.buildings)} tone="sky" />
              <Stat label="Floors" value={String(bc.floors)} tone="sky" />
              <Stat label="Built-up (Sft)" value={fmt(bc.sft)} tone="sky" />
              <Stat label="Built-up (Sqm)" value={fmt(bc.sft * SFT_TO_SQM, 1)} tone="sky" />
            </div>
          )}
        </Card>

        <Card icon={Flame} title="Fire & Safety Infrastructure" subtitle="Detection, hydrant, water reserve, exits and eye-wash" tone="rose" progress={pr.infra}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {YN('premises', 'fireDetect', 'Centralized Fire Detection')}
            {YN('premises', 'hydrant', 'Fire Hydrant System')}
            {T('premises', 'exits', 'Number of Exits (Each Floor)', { mode: 'numeric' })}
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {YN('premises', 'reserveTank', 'Water Reserve Tank')}
            {T('premises', 'tankUnderground', 'Fire Water Reserve Tank Capacity', { suffix: 'Liters', mode: 'decimal' })}
            {T('premises', 'tankOverhead', 'Overhead Capacity', { suffix: 'Liters', mode: 'decimal' })}
            {T('premises', 'reserveTankCapacity', 'Tank Capacity — total / notes')}
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {YN('premises', 'fireDoor', 'Fire Door Status')}
            {T('premises', 'fireDoorQty', 'Fire Door Quantity', { mode: 'numeric' })}
            {YN('premises', 'eyeWash', 'Eye Wash Station')}
            {T('premises', 'eyeWashLocations', 'Eye Wash Locations', { placeholder: 'e.g. Spot room, chemical store' })}
          </div>
        </Card>

        <Card icon={Zap} title="Utilities & Environmental" subtitle="ETP, power and steam capacity" tone="amber" progress={pr.utilities}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {T('premises', 'etpArea', 'Total ETP Area')}
            {T('premises', 'etpCapacity', 'ETP Capacity', { suffix: 'm³/hr' })}
            {T('premises', 'generatorKva', 'Generator / Substation Capacity', { suffix: 'kVA' })}
            {T('premises', 'boilerCapacity', 'Boiler Capacity', { suffix: 'Ton/hr' })}
          </div>
        </Card>

        <Card icon={Layers} title="Department-wise Area Breakdown" subtitle="Totals update automatically · untick “Count” for overlapping areas (e.g. Needle Free Zone)" tone="violet" progress={pr.areas}
          action={!isViewer ? <AddBtn onClick={() => addTo('areas', { id: uid(), key: '', label: '', sft: '', prod: false, inTotal: true, custom: true })}>Add Department / Area</AddBtn> : undefined}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-2 pb-2">Department / Area</th>
                  <th className="w-40 px-2 pb-2">Area (Sft)</th>
                  <th className="w-28 px-2 pb-2 text-right">Sqm</th>
                  <th className="w-24 px-2 pb-2 text-center">Production</th>
                  <th className="w-20 px-2 pb-2 text-center">Count</th>
                  {!isViewer && <th className="w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doc.areas.map((a: any) => (
                  <tr key={a.id} className="transition hover:bg-emerald-50/40">
                    <td className="px-2 py-1.5">
                      {a.custom ? (
                        <input disabled={isViewer} value={a.label} placeholder="Area name" onChange={e => updIn('areas', a.id, { label: e.target.value })} className={`${INPUT} !py-1.5`} />
                      ) : <span className="text-xs font-semibold text-slate-700">{a.label}</span>}
                    </td>
                    <td className="px-2 py-1.5"><TextIn disabled={isViewer} value={a.sft} suffix="Sft" inputMode="decimal" placeholder="0" onChange={v => updIn('areas', a.id, { sft: v })} /></td>
                    <td className="px-2 py-1.5 text-right text-xs font-medium text-slate-500">{toNum(a.sft) ? fmt(toNum(a.sft) * SFT_TO_SQM, 1) : '–'}</td>
                    <td className="px-2 py-1.5 text-center">
                      <input type="checkbox" disabled={isViewer || !a.custom} checked={!!a.prod} onChange={e => updIn('areas', a.id, { prod: e.target.checked })} className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500" />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input type="checkbox" disabled={isViewer} checked={a.inTotal !== false} onChange={e => updIn('areas', a.id, { inTotal: e.target.checked })} className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500" />
                    </td>
                    {!isViewer && <td className="px-1 text-center">{a.custom ? <DelBtn onClick={() => delFrom('areas', a.id)} /> : null}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white px-5 py-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Production Area</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-800">{fmt(ac.prod)} <span className="text-xs font-semibold text-slate-500">Sft</span></div>
              <div className="text-xs text-slate-500">{fmt(ac.prodSqm, 1)} Sqm</div>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-gradient-to-br from-emerald-100 to-white px-5 py-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Factory Area</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-900">{fmt(ac.total)} <span className="text-xs font-semibold text-slate-500">Sft</span></div>
              <div className="text-xs text-slate-500">{fmt(ac.totalSqm, 1)} Sqm</div>
            </div>
          </div>
          {(hasVal(p.prodArea) || hasVal(p.totalFactoryArea)) && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-700">
              Previously entered values (kept for reference) — Production: <b>{p.prodArea || '–'}</b> · Total Factory Area: <b>{p.totalFactoryArea || '–'}</b>
            </p>
          )}
        </Card>

        {customFieldsCard('Additional Area / Custom Fields', 'Add Custom Field / Row')}
      </>
    );
  };

  const renderWorking = () => {
    const pr = progress.parts;
    const certCols: Col[] = [
      { key: 'name', label: 'Certificate / Standard', type: 'combo', options: CERT_SUGGESTIONS, w: 'minmax(180px,1.4fr)', placeholder: 'e.g. SEDEX SMETA' },
      { key: 'status', label: 'Status', type: 'select', options: CERT_STATUS },
      { key: 'auditType', label: 'Audit Type', type: 'select', options: AUDIT_TYPES },
      { key: 'score', label: 'Score / Rating', placeholder: 'e.g. 79% / B' },
      {
        key: 'validUntil', label: 'Valid Until', type: 'date',
        extra: (row: any) => { const s = expiryState(row.validUntil); return s ? <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${s.c}`}>{s.t}</span> : null; },
      },
    ];
    const accCols: Col[] = [
      { key: 'org', label: 'Organization', type: 'combo', options: SAFETY_ORGS },
      { key: 'category', label: 'Audit Category', type: 'combo', options: SAFETY_CATEGORIES },
      { key: 'auditNo', label: 'Follow-up / Audit No.', placeholder: 'e.g. 15th Follow-up' },
      { key: 'status', label: 'Status', type: 'combo', options: SAFETY_STATUS },
      { key: 'cap', label: 'CAP Progress', type: 'percent', w: 'minmax(110px,0.8fr)' },
      { key: 'remarks', label: 'Remarks', w: 'minmax(160px,1.2fr)' },
    ];

    return (
      <>
        <Card icon={Clock} title="Working Hours" subtitle="Schedule, shifts and time keeping" tone="sky" progress={pr.hours}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {T('workingHour', 'daysWeek', 'Working Days / Week', { suffix: 'days', mode: 'numeric' })}
            {T('workingHour', 'hoursDay', 'Normal Working Hours / Day', { suffix: 'hours', mode: 'decimal' })}
            {T('workingHour', 'overtime', 'Overtime Hours / Day', { suffix: 'hours', mode: 'decimal' })}
            {T('workingHour', 'breakHour', 'Lunch / Break Schedule', { placeholder: 'e.g. 1:00 PM – 2:00 PM' })}
            {T('workingHour', 'shifts', 'Operating Shifts', { placeholder: 'Number & details' })}
            <Field label="Time Keeping System">
              <input list="tk-list" disabled={isViewer} value={doc.workingHour.timeKeeping || ''} placeholder="Proximity Card / Biometric / Manual…" onChange={e => setSec('workingHour', 'timeKeeping', e.target.value)} className={INPUT} />
              <datalist id="tk-list">{TIME_KEEPING.map(o => <option key={o} value={o} />)}</datalist>
            </Field>
          </div>
        </Card>

        <Card icon={Wallet} title="Payment System & Policies" subtitle="Wages, pay slips and statutory benefits" tone="emerald" progress={pr.payment}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {T('workingHour', 'wageSystem', 'Wage / Payment System')}
            {T('workingHour', 'paymentPeriod', 'Payment Period', { placeholder: 'e.g. Within 7th working day' })}
            {T('workingHour', 'minWage', 'Minimum Wages', { suffix: 'BDT', mode: 'decimal' })}
            {T('workingHour', 'salaryDate', 'Monthly Salary Date')}
            {T('workingHour', 'overtimeDate', 'Overtime Payment Date')}
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {YN('workingHour', 'paySlip', 'Pay Slip Given')}
            {YN('workingHour', 'handbook', 'Service Book / Hand Book Available')}
            {YN('workingHour', 'maternityBenefit', 'Maternity Benefit Policy')}
            {YN('workingHour', 'annualLeave', 'Annual Leave Policy')}
          </div>
        </Card>

        <Card icon={Award} title="Certifications & Memberships" subtitle="HIGG, SLCP, SEDEX, BSCI, WRAP, GOTS, OEKO-TEX, ISO and more" tone="violet" progress={pr.compliance}
          action={!isViewer ? <AddBtn onClick={() => addTo('certifications', { id: uid(), name: '', status: '', auditType: '', score: '', validUntil: '' })}>Add Certificate</AddBtn> : undefined}>
          {!isViewer && (
            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick add</span>
              {CERT_SUGGESTIONS.map(n => (
                <button key={n} type="button" onClick={() => addTo('certifications', { id: uid(), name: n, status: '', auditType: '', score: '', validUntil: '' })}
                  className="rounded-full border border-slate-200 bg-white/70 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700">+ {n}</button>
              ))}
            </div>
          )}
          <RowsEditor idPrefix="cert" cols={certCols} rows={doc.certifications} disabled={isViewer} empty="No certificates added yet."
            onChange={(id, p) => updIn('certifications', id, p)} onDelete={id => delFrom('certifications', id)} />
        </Card>

        <Card icon={ClipboardCheck} title="RSC / ACCORD / Nirapon / National Safety Status" subtitle="Fire, electrical and structural safety follow-ups with CAP progress" tone="rose"
          action={!isViewer ? <AddBtn onClick={() => addTo('accordRows', { id: uid(), org: '', category: '', auditNo: '', status: '', cap: '', remarks: '' })}>Add Row</AddBtn> : undefined}>
          {!isViewer && (
            <div className="mb-4 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick add</span>
              {SAFETY_CATEGORIES.map(n => (
                <button key={n} type="button" onClick={() => addTo('accordRows', { id: uid(), org: '', category: n, auditNo: '', status: '', cap: '', remarks: '' })}
                  className="rounded-full border border-slate-200 bg-white/70 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700">+ {n}</button>
              ))}
            </div>
          )}
          <RowsEditor idPrefix="acc" cols={accCols} rows={doc.accordRows} disabled={isViewer} empty="No safety audit rows added yet."
            onChange={(id, p) => updIn('accordRows', id, p)} onDelete={id => delFrom('accordRows', id)} />
        </Card>

        {customFieldsCard('Additional Custom Fields', 'Add Custom Field / Row')}
      </>
    );
  };

  const renderFloors = () => {
    const buildings: BuildingRow[] = doc.buildings;
    const setB = (fn: (b: BuildingRow[]) => BuildingRow[]) => patch(d => ({ ...d, buildings: fn(d.buildings) }));
    const updB = (bid: string, p: any) => setB(bs => bs.map(b => (b.id === bid ? { ...b, ...p } : b)));
    const updF = (bid: string, fid: string, p: any) => setB(bs => bs.map(b => (b.id === bid ? { ...b, floors: b.floors.map(f => (f.id === fid ? { ...f, ...p } : f)) } : b)));
    const addF = (bid: string, basement = false) => setB(bs => bs.map(b => (b.id === bid
      ? { ...b, floors: [...b.floors, { id: uid(), name: basement ? 'Basement' : nextFloorName(b.floors), sections: [], remarks: '' }] } : b)));
    const delF = (bid: string, fid: string) => setB(bs => bs.map(b => (b.id === bid ? { ...b, floors: b.floors.filter(f => f.id !== fid) } : b)));
    const addS = (bid: string, fid: string) => updF(bid, fid, { sections: [...(buildings.find(b => b.id === bid)?.floors.find(f => f.id === fid)?.sections || []), { id: uid(), name: '' }] });
    const updS = (bid: string, fid: string, sid: string, name: string) =>
      updF(bid, fid, { sections: (buildings.find(b => b.id === bid)?.floors.find(f => f.id === fid)?.sections || []).map(s => (s.id === sid ? { ...s, name } : s)) });
    const delS = (bid: string, fid: string, sid: string) =>
      updF(bid, fid, { sections: (buildings.find(b => b.id === bid)?.floors.find(f => f.id === fid)?.sections || []).filter(s => s.id !== sid) });
    const totalFloors = buildings.reduce((s, b) => s + b.floors.length, 0);

    return (
      <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="Buildings" value={String(buildings.length)} />
          <Stat label="Floors" value={String(totalFloors)} />
          <Stat label="Floors described" value={`${progress.parts.floors || 0}%`} />
        </div>

        {buildings.map(bld => (
          <Card key={bld.id} icon={Building2} title={bld.name || 'Unnamed Building'} subtitle={`${bld.floors.length} floor(s)`} tone="sky"
            action={!isViewer ? (
              <div className="flex items-center gap-1">
                <AddBtn subtle onClick={() => addF(bld.id)}>Floor</AddBtn>
                <AddBtn subtle onClick={() => addF(bld.id, true)}>Basement</AddBtn>
                <DelBtn title="Remove building" onClick={() => { if (window.confirm(`Remove ${bld.name || 'this building'} and all its floors?`)) setB(bs => bs.filter(b => b.id !== bld.id)); }} />
              </div>
            ) : undefined}>
            <div className="mb-4 max-w-sm">
              <Field label="Building Name"><TextIn disabled={isViewer} value={bld.name} placeholder="e.g. Building-1" onChange={v => updB(bld.id, { name: v })} /></Field>
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                <div className="mb-2 grid grid-cols-[170px_1fr_220px_36px] gap-3 px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <div>Floor</div><div>Sections / Lines / Departments</div><div>Remarks</div><div />
                </div>
                <div className="space-y-2.5">
                  {bld.floors.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-400">No floors yet — add a floor or basement.</div>}
                  {bld.floors.map(f => (
                    <div key={f.id} className="grid grid-cols-[170px_1fr_220px_36px] items-start gap-3 rounded-xl border border-slate-200/80 bg-white/60 p-2.5 transition hover:border-emerald-200">
                      <input disabled={isViewer} value={f.name} placeholder="Floor" onChange={e => updF(bld.id, f.id, { name: e.target.value })} className={`${INPUT} font-semibold`} />
                      <div className="space-y-1.5">
                        {f.sections.map(s => (
                          <div key={s.id} className="flex items-center gap-2">
                            <Layers size={13} className="shrink-0 text-slate-300" />
                            <input disabled={isViewer} value={s.name} placeholder="Section / Line / Department" onChange={e => updS(bld.id, f.id, s.id, e.target.value)} className={`${INPUT} !py-1.5 text-xs`} />
                            {!isViewer && <button type="button" onClick={() => delS(bld.id, f.id, s.id)} className="text-slate-300 hover:text-rose-500"><X size={14} /></button>}
                          </div>
                        ))}
                        {!isViewer && <AddBtn subtle onClick={() => addS(bld.id, f.id)}>Add Section</AddBtn>}
                      </div>
                      <textarea disabled={isViewer} rows={2} value={f.remarks} placeholder="Remarks" onChange={e => updF(bld.id, f.id, { remarks: e.target.value })} className={`${INPUT} resize-y text-xs`} />
                      {!isViewer ? <div className="pt-1"><DelBtn title="Remove floor" onClick={() => delF(bld.id, f.id)} /></div> : <span />}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        ))}

        {buildings.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 py-12 text-center text-sm text-slate-400">No buildings yet.</div>}

        {!isViewer && (
          <button type="button" onClick={() => setB(bs => [...bs, { id: uid(), name: `Building-${bs.length + 1}`, floors: [] }])}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 py-4 text-sm font-bold text-emerald-700 transition hover:bg-emerald-50 active:scale-[0.99]">
            <Plus size={18} /> Add Building
          </button>
        )}
      </>
    );
  };

  const renderMachinery = () => {
    const machines: Machine[] = doc.machines;
    const q = machineQuery.trim().toLowerCase();
    const visible = machines
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => (machineCat === 'All' || m.category === machineCat) && (!q || (m.name || '').toLowerCase().includes(q)));
    const grand = machines.reduce((s, m) => s + (Number(m.qty) || 0), 0);
    const filteredTotal = visible.reduce((s, { m }) => s + (Number(m.qty) || 0), 0);
    const catTotal = (c: string) => machines.filter(m => m.category === c).reduce((s, m) => s + (Number(m.qty) || 0), 0);

    return (
      <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <div className="col-span-2 rounded-xl border border-emerald-300 bg-gradient-to-br from-emerald-100 to-white px-4 py-3 md:col-span-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Grand Total</div>
            <div className="text-2xl font-extrabold text-emerald-900">{fmt(grand)}</div>
          </div>
          {MACHINE_CATEGORIES.map(c => (
            <button key={c} type="button" onClick={() => setMachineCat(machineCat === c ? 'All' : c)}
              className={`rounded-xl border px-4 py-3 text-left transition active:scale-95 ${machineCat === c ? 'border-emerald-500 ring-4 ring-emerald-500/10' : 'border-slate-200 hover:border-emerald-300'} bg-white/80`}>
              <div className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${CATEGORY_STYLE[c]}`}>{c}</div>
              <div className="mt-1 text-xl font-extrabold text-slate-800">{fmt(catTotal(c))}</div>
            </button>
          ))}
        </div>

        <Card icon={Wrench} title="Machinery Register" subtitle={`${visible.length} of ${machines.length} machines shown`} tone="slate" progress={progress.parts.machines}
          action={!isViewer ? <AddBtn onClick={() => addTo('machines', { id: uid(), name: '', qty: 0, category: machineCat !== 'All' ? machineCat : 'Sewing' })}>Add Machine Row</AddBtn> : undefined}>
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={machineQuery} placeholder="Search machines…" onChange={e => setMachineQuery(e.target.value)} className={`${INPUT} pl-9`} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['All', ...MACHINE_CATEGORIES].map(c => (
                <button key={c} type="button" onClick={() => setMachineCat(c)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${machineCat === c ? 'border-emerald-600 bg-emerald-600 text-white shadow' : 'border-slate-200 bg-white/70 text-slate-600 hover:border-emerald-300'}`}>{c}</button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="w-16 px-4 py-3">S/L</th>
                  <th className="px-4 py-3">Name of Machine</th>
                  <th className="w-40 px-4 py-3">Category</th>
                  <th className="w-32 px-4 py-3 text-right">Total Qty</th>
                  {!isViewer && <th className="w-14 px-4 py-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.length === 0 && <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-400">No machines match your filter.</td></tr>}
                {visible.map(({ m, i }) => (
                  <tr key={m.id} className="transition hover:bg-emerald-50/40">
                    <td className="px-4 py-2 font-medium text-slate-400">{i + 1}</td>
                    <td className="px-4 py-2">
                      <input disabled={isViewer} value={m.name || ''} onChange={e => updIn('machines', m.id, { name: e.target.value })}
                        className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-slate-800 outline-none transition hover:border-slate-300 focus:border-emerald-500 disabled:bg-transparent" />
                    </td>
                    <td className="px-4 py-2">
                      <select disabled={isViewer} value={m.category || 'Other'} onChange={e => updIn('machines', m.id, { category: e.target.value })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-bold outline-none ${CATEGORY_STYLE[m.category || 'Other']}`}>
                        {MACHINE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-2">
                      <input disabled={isViewer} type="number" min="0" value={m.qty || 0}
                        onChange={e => updIn('machines', m.id, { qty: parseInt(e.target.value, 10) || 0 })}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-semibold outline-none focus:border-emerald-500 disabled:bg-slate-50" />
                    </td>
                    {!isViewer && <td className="px-4 py-2 text-center"><DelBtn onClick={() => delFrom('machines', m.id)} /></td>}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-emerald-200 bg-emerald-50">
                {(machineCat !== 'All' || q) && (
                  <tr>
                    <td colSpan={3} className="px-4 py-2 text-right text-xs font-bold text-emerald-700">Filtered Total:</td>
                    <td className="px-4 py-2 text-right font-bold text-emerald-800">{fmt(filteredTotal)}</td>
                    {!isViewer && <td />}
                  </tr>
                )}
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-right font-bold text-emerald-800">Total Machinery Qty:</td>
                  <td className="px-4 py-3 text-right text-base font-extrabold text-emerald-900">{fmt(grand)}</td>
                  {!isViewer && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      </>
    );
  };

  // ============================================================
  // RENDER
  // ============================================================
  const heroPhotos: Photo[] = (activeSubModule === 'fp_basic_info' && doc ? doc.coverPhotos : cachedPhotos).filter((p: Photo) => p.src);
  const heroBg = heroPhotos[0]?.src;

  return (
    <div className="relative space-y-5 rounded-3xl bg-gradient-to-b from-slate-50 via-white to-emerald-50/40 p-3 md:p-4">
      {/* HERO HEADER */}
      <div className="relative overflow-hidden rounded-3xl border border-white/20 bg-gradient-to-br from-emerald-950 via-emerald-800 to-teal-700 text-white shadow-2xl shadow-emerald-900/20">
        {heroBg && <div className="absolute inset-0 scale-105 bg-cover bg-center opacity-30" style={{ backgroundImage: `url(${JSON.stringify(heroBg)})` }} />}
        <div className="absolute inset-0 bg-gradient-to-r from-emerald-950/80 via-emerald-900/50 to-transparent" />
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl" />

        <div className="relative flex flex-col gap-5 p-6 md:flex-row md:items-center md:justify-between md:p-7">
          <div className="min-w-0">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] backdrop-blur-md">
              <Factory size={12} /> Factory &amp; Compliance Profile
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">{MODULE_TITLES[activeSubModule] || 'Profile'}</h2>
            <p className="mt-1 text-sm font-medium text-emerald-100/90">{unitFullName} <span className="opacity-70">({selectedUnit})</span></p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {STANDARDS.map(s => (
                <span key={s} className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-50 backdrop-blur">{s}</span>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-3 md:items-end">
            {heroPhotos.length > 0 && (
              <div className="hidden gap-2 md:flex">
                {heroPhotos.slice(0, 3).map(ph => (
                  <img key={ph.id} src={ph.src} alt={ph.label} title={ph.label} className="h-14 w-20 rounded-xl border-2 border-white/40 object-cover shadow-lg" />
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button onClick={generatePDF} disabled={exporting || !isKnown}
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95 disabled:opacity-50">
                <Download size={16} /> {exporting ? 'Generating...' : 'Download Profile (PDF)'}
              </button>
              {!isViewer && (
                <button onClick={handleSave} disabled={saving || !doc || !!loadError}
                  className="relative inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-emerald-800 shadow-lg transition hover:bg-emerald-50 active:scale-95 disabled:opacity-50">
                  <Save size={16} /> {saving ? 'Saving...' : 'Save Data'}
                  {dirty && !saving && <span className="absolute -right-1 -top-1 h-3 w-3 animate-pulse rounded-full border-2 border-white bg-amber-400" />}
                </button>
              )}
            </div>
            <fieldset className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-white/20 bg-black/10 p-2 text-left text-[11px] text-emerald-50 sm:grid-cols-3">
              <legend className="px-1 font-bold">PDF sections</legend>
              {MODULE_IDS.map(id => (
                <label key={id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={pdfSections[id]}
                    onChange={event => setPdfSections(previous => ({ ...previous, [id]: event.target.checked }))}
                    className="accent-emerald-400"
                  />
                  {id === 'fp_basic_info' ? 'Basic Info' : id === 'fp_premises' ? 'Factory Premises'
                    : id === 'fp_working_hour' ? 'Working Hour & Compliance'
                      : id === 'fp_floor_glance' ? 'Floor at a Glance' : 'Machinery List'}
                </label>
              ))}
            </fieldset>
          </div>
        </div>

        {isKnown && doc && (
          <div className="relative flex items-center gap-4 border-t border-white/15 bg-black/10 px-6 py-3 backdrop-blur-md md:px-7">
            <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-100/80">Section completion</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-300 to-teal-200 transition-all duration-700" style={{ width: `${progress.overall}%` }} />
            </div>
            <span className="text-sm font-extrabold">{progress.overall}%</span>
            {isViewer ? (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">View only</span>
            ) : dirty ? (
              <span className="rounded-full bg-amber-400/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-950">Unsaved changes</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-100"><CheckCircle2 size={12} /> Saved</span>
            )}
          </div>
        )}
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-sm animate-in fade-in slide-in-from-top-2">
          <CheckCircle2 size={18} /> {toast}
        </div>
      )}

      {loadError && (
        <div className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2"><AlertTriangle size={16} /> Saved data could not be loaded ({loadError}). Saving is disabled so nothing gets overwritten.</span>
          <button onClick={() => setReloadTick(t => t + 1)} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700">
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading && (
        <div className="h-1 w-full overflow-hidden rounded-full bg-emerald-100">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-emerald-500" />
        </div>
      )}

      {/* BODY */}
      <div className="space-y-5 animate-in fade-in" key={activeSubModule}>
        {isKnown && !doc && (
          <div className="space-y-4">
            {[0, 1, 2].map(i => <div key={i} className="h-40 animate-pulse rounded-2xl bg-slate-100" />)}
          </div>
        )}

        {doc && activeSubModule === 'fp_basic_info' && renderBasic()}
        {doc && activeSubModule === 'fp_premises' && renderPremises()}
        {doc && activeSubModule === 'fp_working_hour' && renderWorking()}
        {doc && activeSubModule === 'fp_floor_glance' && renderFloors()}
        {doc && activeSubModule === 'fp_machinery_list' && renderMachinery()}

        {!isKnown && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-white/70 bg-white/80 py-20 text-slate-500 shadow-lg backdrop-blur">
            <Factory size={48} className="mb-4 text-slate-300" />
            <p className="text-sm">Select a sub-module from the sidebar to view details.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default FactoryProfile;