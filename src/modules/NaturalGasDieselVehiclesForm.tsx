import React, { useState, useEffect } from 'react';
import { Save, Plus, X, Printer, CheckCircle2, AlertCircle, FileSpreadsheet, Lock } from 'lucide-react';
import { UNIT_DIRECTORY } from '../utils/unitDirectory';
import type { InventoryRestGet, InventoryRestSet } from '../utils/inventoryDataEntry';
import {
  InventorySaveStatus,
  loadInventoryPayload,
  normalizeNumericInput,
  useHybridAutoSave,
  useInventoryGrid,
} from '../utils/inventoryDataEntry';

export interface NaturalGasDieselVehiclesFormProps {
  selectedUnit: string;
  selectedYear: string;
  userRole?: string;
  restGet?: InventoryRestGet;
  restSet?: InventoryRestSet;
  [key: string]: any;
}

interface MeterItem {
  id: string;
  name: string;
  subLabel: string;
}

interface MonthData {
  ngValues: Record<string, string>;
  totalTkNG: string;
  genDieselValues: Record<string, string>;
  boilerDieselValues: Record<string, string>;
  totalTkDiesel: string;
  vehDieselL: string;
  vehDieselTk: string;
  vehCngM3: string;
  vehCngTk: string;
  vehOctaneL: string;
  vehOctaneTk: string;
  remarks: string;
}

type FormData = Record<string, MonthData>;

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/* ------------------------------------------------------------------ */
/* Section-matched colour theme (all class names are literal strings   */
/* so Tailwind can detect them).                                       */
/* ------------------------------------------------------------------ */
interface SectionTheme {
  head: string;      // group header cell (row 1)
  sub: string;       // sub-header cell (row 2)
  tint: string;      // editable column background tint
  lock: string;      // read-only locked cell (body)
  lockFoot: string;  // read-only locked cell (footer)
  foot: string;      // editable-column footer cell
  border: string;    // box border colour
  input: string;     // focus ring for inputs
  addBtn: string;    // inline add button in header
}

const THEME: Record<'ng' | 'gen' | 'pct' | 'boiler' | 'total' | 'veh' | 'rem', SectionTheme> = {
  ng: {
    head: 'bg-emerald-200 text-emerald-950',
    sub: 'bg-emerald-100 text-emerald-900',
    tint: 'bg-emerald-50',
    lock: 'bg-emerald-100 text-emerald-900',
    lockFoot: 'bg-emerald-200 text-emerald-950',
    foot: 'bg-emerald-100 text-emerald-900',
    border: 'border-emerald-300',
    input: 'focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200',
    addBtn: 'bg-white text-emerald-800 border-emerald-400 hover:bg-emerald-50',
  },
  gen: {
    head: 'bg-sky-200 text-sky-950',
    sub: 'bg-sky-100 text-sky-900',
    tint: 'bg-sky-50',
    lock: 'bg-sky-100 text-sky-900',
    lockFoot: 'bg-sky-200 text-sky-950',
    foot: 'bg-sky-100 text-sky-900',
    border: 'border-sky-300',
    input: 'focus:border-sky-600 focus:ring-2 focus:ring-sky-200',
    addBtn: 'bg-white text-sky-800 border-sky-400 hover:bg-sky-50',
  },
  pct: {
    head: 'bg-indigo-200 text-indigo-950',
    sub: 'bg-indigo-100 text-indigo-900',
    tint: 'bg-indigo-50',
    lock: 'bg-indigo-100 text-indigo-900',
    lockFoot: 'bg-indigo-200 text-indigo-950',
    foot: 'bg-indigo-100 text-indigo-900',
    border: 'border-indigo-300',
    input: 'focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200',
    addBtn: 'bg-white text-indigo-800 border-indigo-400 hover:bg-indigo-50',
  },
  boiler: {
    head: 'bg-teal-200 text-teal-950',
    sub: 'bg-teal-100 text-teal-900',
    tint: 'bg-teal-50',
    lock: 'bg-teal-100 text-teal-900',
    lockFoot: 'bg-teal-200 text-teal-950',
    foot: 'bg-teal-100 text-teal-900',
    border: 'border-teal-300',
    input: 'focus:border-teal-600 focus:ring-2 focus:ring-teal-200',
    addBtn: 'bg-white text-teal-800 border-teal-400 hover:bg-teal-50',
  },
  total: {
    head: 'bg-green-200 text-green-950',
    sub: 'bg-green-100 text-green-900',
    tint: 'bg-green-50',
    lock: 'bg-green-100 text-green-900',
    lockFoot: 'bg-green-200 text-green-950',
    foot: 'bg-green-100 text-green-900',
    border: 'border-green-300',
    input: 'focus:border-green-600 focus:ring-2 focus:ring-green-200',
    addBtn: 'bg-white text-green-800 border-green-400 hover:bg-green-50',
  },
  veh: {
    head: 'bg-amber-200 text-amber-950',
    sub: 'bg-amber-100 text-amber-900',
    tint: 'bg-amber-50',
    lock: 'bg-amber-100 text-amber-900',
    lockFoot: 'bg-amber-200 text-amber-950',
    foot: 'bg-amber-100 text-amber-900',
    border: 'border-amber-300',
    input: 'focus:border-amber-600 focus:ring-2 focus:ring-amber-200',
    addBtn: 'bg-white text-amber-800 border-amber-400 hover:bg-amber-50',
  },
  rem: {
    head: 'bg-slate-200 text-slate-900',
    sub: 'bg-slate-100 text-slate-800',
    tint: 'bg-slate-50',
    lock: 'bg-slate-100 text-slate-800',
    lockFoot: 'bg-slate-200 text-slate-900',
    foot: 'bg-slate-100 text-slate-700',
    border: 'border-slate-300',
    input: 'focus:border-slate-500 focus:ring-2 focus:ring-slate-200',
    addBtn: 'bg-white text-slate-700 border-slate-400 hover:bg-slate-50',
  },
};

const INPUT_BASE =
  'w-full min-w-[96px] border border-slate-300 bg-white rounded px-2.5 py-1 text-right outline-none transition text-xs disabled:bg-slate-50 disabled:text-slate-600 disabled:cursor-not-allowed';

const n = (val: any): number => {
  const num = parseFloat(val);
  return isNaN(num) ? 0 : num;
};

const fmt = (val: number, decimals: number = 2): string => {
  return val.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
};

const getEmptyMonth = (): MonthData => ({
  ngValues: {},
  totalTkNG: '',
  genDieselValues: {},
  boilerDieselValues: {},
  totalTkDiesel: '',
  vehDieselL: '',
  vehDieselTk: '',
  vehCngM3: '',
  vehCngTk: '',
  vehOctaneL: '',
  vehOctaneTk: '',
  remarks: '',
});

const getUnitInfo = (code: string) => {
  const fallback = { fullName: code || 'Unknown Unit', address: 'Dhaka, Bangladesh' };
  if (!code) return fallback;

  try {
    const dir = UNIT_DIRECTORY as any;
    if (Array.isArray(dir)) {
      const found = dir.find((u: any) => u && (u.code === code || u.id === code));
      if (found) {
        return {
          fullName: found.fullName || found.name || code,
          address: found.address || 'Dhaka, Bangladesh',
        };
      }
    } else if (dir && typeof dir === 'object') {
      const found = dir[code];
      if (found) {
        return {
          fullName: found.fullName || found.name || code,
          address: found.address || 'Dhaka, Bangladesh',
        };
      }
    }
  } catch (e) {
    console.error('UNIT_DIRECTORY lookup failed', e);
  }
  return fallback;
};

/* ------------------------------------------------------------------ */
/* Small presentational helpers                                        */
/* ------------------------------------------------------------------ */

interface MeterHeaderCellProps {
  meter: MeterItem;
  theme: SectionTheme;
  canRemove: boolean;
  isViewer: boolean;
  onChange: (field: 'name' | 'subLabel', value: string) => void;
  onRemove: () => void;
}

const MeterHeaderCell: React.FC<MeterHeaderCellProps> = ({ meter, theme, canRemove, isViewer, onChange, onRemove }) => (
  <th className={`px-1.5 py-1.5 text-center whitespace-normal leading-tight min-w-[100px] border ${theme.border} ${theme.sub}`}>
    <div className="flex flex-col items-center gap-1">
      <div className="flex items-center gap-1 w-full">
        <input
          type="text"
          value={meter.name}
          onChange={(e) => onChange('name', e.target.value)}
          disabled={isViewer}
          className={`w-full ${INPUT_BASE} !text-center font-semibold ${theme.input}`}
        />
        {!isViewer && canRemove && (
          <button
            type="button"
            onClick={onRemove}
            title="Remove column"
            className="no-print shrink-0 inline-flex items-center justify-center w-5 h-5 rounded border border-red-300 bg-white text-red-600 hover:bg-red-50 hover:text-red-700 transition"
          >
            <X size={12} />
          </button>
        )}
      </div>
      <input
        type="text"
        placeholder="Sub-label"
        value={meter.subLabel}
        onChange={(e) => onChange('subLabel', e.target.value)}
        disabled={isViewer}
        className={`w-full ${INPUT_BASE} !text-center !text-[10px] text-slate-500 ${theme.input}`}
      />
    </div>
  </th>
);

interface GroupHeadProps {
  colSpan: number;
  theme: SectionTheme;
  label: string;
  addLabel?: string;
  onAdd?: () => void;
  isViewer: boolean;
}

const GroupHead: React.FC<GroupHeadProps> = ({ colSpan, theme, label, addLabel, onAdd, isViewer }) => (
  <th colSpan={colSpan} className={`px-3 py-2 border ${theme.border} ${theme.head} text-center`}>
    <div className="flex items-center justify-center gap-3 flex-wrap">
      <span className="font-bold uppercase tracking-wider text-xs">{label}</span>
      {!isViewer && addLabel && onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className={`no-print inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold normal-case tracking-normal transition ${theme.addBtn}`}
        >
          <Plus size={12} /> {addLabel}
        </button>
      )}
    </div>
  </th>
);

const LockedHead: React.FC<{ theme: SectionTheme; children: React.ReactNode }> = ({ theme, children }) => (
  <th rowSpan={1} className={`px-1.5 py-1.5 text-center whitespace-normal leading-tight border ${theme.border} ${theme.sub} font-bold text-xs`}>
    <span className="inline-flex items-center gap-1">
      <Lock size={10} className="opacity-60" /> {children}
    </span>
  </th>
);

const PlainHead: React.FC<{ theme: SectionTheme; children: React.ReactNode }> = ({ theme, children }) => (
  <th className={`px-1.5 py-1.5 text-center whitespace-normal leading-tight border ${theme.border} ${theme.sub} font-bold text-xs`}>
    {children}
  </th>
);

export default function NaturalGasDieselVehiclesForm({
  selectedUnit,
  selectedYear,
  userRole,
  restGet,
  restSet,
}: NaturalGasDieselVehiclesFormProps) {
  const isViewer = userRole === 'viewer';
  const safeUnit = selectedUnit || 'UNKNOWN';
  const safeYear = selectedYear || '2025';
  const storageKey = `ng_diesel_veh_${safeUnit}_${safeYear}`;
  const elecSolarKey = `elec_solar_${safeUnit}_${safeYear}`;
  const unitInfo = getUnitInfo(safeUnit);

  const [ngMeters, setNgMeters] = useState<MeterItem[]>([
    { id: 'ng1', name: 'Meter 1', subLabel: '' },
    { id: 'ng2', name: 'Meter 2', subLabel: '' },
  ]);

  const [generators, setGenerators] = useState<MeterItem[]>([
    { id: 'g1', name: 'Generator 1', subLabel: '' },
    { id: 'g2', name: 'Generator 2', subLabel: '' },
  ]);

  const [boilers, setBoilers] = useState<MeterItem[]>([
    { id: 'b1', name: 'Boiler 1', subLabel: '' },
    { id: 'b2', name: 'Boiler 2', subLabel: '' },
  ]);

  const [data, setData] = useState<FormData>({});
  const [elecRatio, setElecRatio] = useState<Record<string, { dom: number; prod: number }>>({});
  const [isSaved, setIsSaved] = useState(false);
  const [loadedKey, setLoadedKey] = useState('');
  const { gridHandlers, gridError, reportGridError } = useInventoryGrid();
  const { status, error, saveNow } = useHybridAutoSave({
    unit: safeUnit,
    year: safeYear,
    moduleId: 'ng_diesel_veh',
    storageKey,
    payload: { ngMeters, generators, boilers, data },
    restGet,
    restSet,
    enabled: !isViewer,
    ready: loadedKey === storageKey,
  });
  
  const [energyFactors, setEnergyFactors] = useState({ 
    ngMjPerM3: 38.30, 
    ngKwhPerM3: 10.64, 
    dieselMjPerLiter: 35.80 
  });
  
  const [ngEnergyUnit, setNgEnergyUnit] = useState<'MJ' | 'kWh'>('MJ');

  const [sections, setSections] = useState({
    ng: true,
    diesel: true,
    genPct: true,
    vehicles: true,
    includeTK: true,
    showEnergy: true,
    remarks: true,
  });

  useEffect(() => {
    let cancelled = false;
    setLoadedKey('');

    // Load factors
    try {
      const storedFactors = localStorage.getItem('sustainability_factors_by_year');
      if (storedFactors) {
        const parsed = JSON.parse(storedFactors);
        if (parsed && parsed[safeYear]) {
          setEnergyFactors({
            ngMjPerM3: parsed[safeYear].ngMjPerM3 || 38.30,
            ngKwhPerM3: parsed[safeYear].ngKwhPerM3 || 10.64,
            dieselMjPerLiter: parsed[safeYear].dieselMjPerLiter || 35.80,
          });
        }
      }
    } catch (e) {
      console.error('Failed to load energy factors', e);
    }

    const loadForm = async () => {
      const [parsed, parsedElec] = await Promise.all([
        loadInventoryPayload({
          unit: safeUnit,
          year: safeYear,
          moduleId: 'ng_diesel_veh',
          storageKey,
          restGet,
        }),
        loadInventoryPayload({
          unit: safeUnit,
          year: safeYear,
          moduleId: 'elec_solar',
          storageKey: elecSolarKey,
          restGet,
        }),
      ]);
      if (cancelled) return;

      // Load own data
      try {
        if (parsed && Array.isArray(parsed.ngMeters) && parsed.ngMeters.length > 0) setNgMeters(parsed.ngMeters);
        else setNgMeters([{ id: 'ng1', name: 'Meter 1', subLabel: '' }, { id: 'ng2', name: 'Meter 2', subLabel: '' }]);

        if (parsed && Array.isArray(parsed.generators) && parsed.generators.length > 0) setGenerators(parsed.generators);
        else setGenerators([{ id: 'g1', name: 'Generator 1', subLabel: '' }, { id: 'g2', name: 'Generator 2', subLabel: '' }]);

        if (parsed && Array.isArray(parsed.boilers) && parsed.boilers.length > 0) setBoilers(parsed.boilers);
        else setBoilers([{ id: 'b1', name: 'Boiler 1', subLabel: '' }, { id: 'b2', name: 'Boiler 2', subLabel: '' }]);

        if (parsed && parsed.data && typeof parsed.data === 'object') {
          const validatedData: FormData = {};
          MONTHS.forEach(m => {
            const rawMonth = parsed.data[m];
            validatedData[m] = rawMonth && typeof rawMonth === 'object'
              ? {
                  ngValues: rawMonth.ngValues || {},
                  totalTkNG: rawMonth.totalTkNG || '',
                  genDieselValues: rawMonth.genDieselValues || {},
                  boilerDieselValues: rawMonth.boilerDieselValues || {},
                  totalTkDiesel: rawMonth.totalTkDiesel || '',
                  vehDieselL: rawMonth.vehDieselL || '',
                  vehDieselTk: rawMonth.vehDieselTk || '',
                  vehCngM3: rawMonth.vehCngM3 || '',
                  vehCngTk: rawMonth.vehCngTk || '',
                  vehOctaneL: rawMonth.vehOctaneL || '',
                  vehOctaneTk: rawMonth.vehOctaneTk || '',
                  remarks: rawMonth.remarks || '',
                }
              : getEmptyMonth();
          });
          setData(validatedData);
        } else {
          const initialData: FormData = {};
          MONTHS.forEach(m => { initialData[m] = getEmptyMonth(); });
          setData(initialData);
        }
      } catch (e) {
        console.error('Failed to parse NG/Diesel/Vehicles data', e);
        const initialData: FormData = {};
        MONTHS.forEach(m => { initialData[m] = getEmptyMonth(); });
        setData(initialData);
        setNgMeters([{ id: 'ng1', name: 'Meter 1', subLabel: '' }, { id: 'ng2', name: 'Meter 2', subLabel: '' }]);
        setGenerators([{ id: 'g1', name: 'Generator 1', subLabel: '' }, { id: 'g2', name: 'Generator 2', subLabel: '' }]);
        setBoilers([{ id: 'b1', name: 'Boiler 1', subLabel: '' }, { id: 'b2', name: 'Boiler 2', subLabel: '' }]);
      }

      try {
        if (parsedElec && parsedElec.data) {
          const ratios: Record<string, { dom: number; prod: number }> = {};
          MONTHS.forEach(m => {
            const row = parsedElec.data[m];
            if (row) {
              const dom = n(row.purchaseDomestic);
              const prod = n(row.purchaseProduction);
              const total = dom + prod;
              ratios[m] = {
                dom: total > 0 ? dom / total : 0,
                prod: total > 0 ? prod / total : 0,
              };
            } else {
              ratios[m] = { dom: 0, prod: 0 };
            }
          });
          setElecRatio(ratios);
        } else {
          setElecRatio({});
        }
      } catch (e) {
        console.error('Failed to parse electricity ratio', e);
        setElecRatio({});
      }

      if (!cancelled) setLoadedKey(storageKey);
    };

    void loadForm();
    return () => { cancelled = true; };
  }, [storageKey, elecSolarKey, safeUnit, safeYear, restGet]);

  const handleSave = () => {
    if (isViewer) return;
    void saveNow().then((saved) => {
      if (!saved) return;
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 3000);
    });
  };

  const updateMonthField = (month: string, field: keyof MonthData, value: string) => {
    if (isViewer) return;
    if (field !== 'remarks') {
      const normalized = normalizeNumericInput(value);
      if (normalized === null) {
        reportGridError(value.trim().startsWith('-') ? 'Negative value not allowed' : 'Invalid text pasted in numeric cell');
        return;
      }
      value = normalized;
    }
    setData(prev => ({
      ...prev,
      [month]: {
        ...(prev[month] || getEmptyMonth()),
        [field]: value,
      },
    }));
  };

  const updateNestedQty = (month: string, section: 'ngValues' | 'genDieselValues' | 'boilerDieselValues', id: string, value: string) => {
    if (isViewer) return;
    const normalized = normalizeNumericInput(value);
    if (normalized === null) {
      reportGridError(value.trim().startsWith('-') ? 'Negative value not allowed' : 'Invalid text pasted in numeric cell');
      return;
    }
    value = normalized;

    setData(prev => {
      const prevMonth = prev[month] || getEmptyMonth();
      return {
        ...prev,
        [month]: {
          ...prevMonth,
          [section]: {
            ...(prevMonth[section] || {}),
            [id]: value,
          },
        },
      };
    });
  };

  const updateMeterName = (type: 'ng' | 'gen' | 'boiler', id: string, field: 'name' | 'subLabel', value: string) => {
    if (isViewer) return;
    const setter = type === 'ng' ? setNgMeters : type === 'gen' ? setGenerators : setBoilers;
    setter(prev => prev.map(m => (m.id === id ? { ...m, [field]: value } : m)));
  };

  const addMeter = (type: 'ng' | 'gen' | 'boiler') => {
    if (isViewer) return;
    const newId = `${type}${Date.now()}`;
    const setter = type === 'ng' ? setNgMeters : type === 'gen' ? setGenerators : setBoilers;
    const defaultName = type === 'ng' ? 'New Meter' : type === 'gen' ? 'New Generator' : 'New Boiler';
    setter(prev => [...prev, { id: newId, name: defaultName, subLabel: '' }]);
  };

  const removeMeter = (type: 'ng' | 'gen' | 'boiler', id: string) => {
    if (isViewer) return;
    const setter = type === 'ng' ? setNgMeters : type === 'gen' ? setGenerators : setBoilers;
    setter(prev => prev.filter(m => m.id !== id));
  };

  // Calculations
  const getTotalNG = (row: MonthData) => ngMeters.reduce((sum, m) => sum + n(row.ngValues?.[m.id]), 0);
  
  const getTotalNGEnergy = (row: MonthData) => {
    const total = getTotalNG(row);
    return ngEnergyUnit === 'MJ' ? total * energyFactors.ngMjPerM3 : total * energyFactors.ngKwhPerM3;
  };

  const getTotalGenDiesel = (row: MonthData) => generators.reduce((sum, m) => sum + n(row.genDieselValues?.[m.id]), 0);
  const getTotalBoilerDiesel = (row: MonthData) => boilers.reduce((sum, m) => sum + n(row.boilerDieselValues?.[m.id]), 0);
  
  const getDomDiesel = (month: string, row: MonthData) => {
    const total = getTotalGenDiesel(row);
    const ratio = elecRatio[month]?.dom || 0;
    return total * ratio;
  };
  
  const getProdDiesel = (month: string, row: MonthData) => {
    const total = getTotalGenDiesel(row);
    const ratio = elecRatio[month]?.prod || 0;
    return total * ratio;
  };
  
  const getTotalDiesel = (row: MonthData) => getTotalGenDiesel(row) + getTotalBoilerDiesel(row);
  const getTotalDieselMj = (row: MonthData) => getTotalDiesel(row) * energyFactors.dieselMjPerLiter;
  
  const getGenPct = (row: MonthData) => {
    const combined = getTotalDiesel(row);
    const gen = getTotalGenDiesel(row);
    return combined > 0 ? (gen / combined) * 100 : 0;
  };
  
  const getTotalDomDiesel = (month: string, row: MonthData) => getDomDiesel(month, row);
  const getTotalProdDiesel = (month: string, row: MonthData) => getProdDiesel(month, row) + getTotalBoilerDiesel(row);

  const getYearlySum = (getter: (m: string, r: MonthData) => number) => {
    return MONTHS.reduce((sum, m) => sum + getter(m, data[m] || getEmptyMonth()), 0);
  };

  const generateHTMLTemplate = (isPrint: boolean = false) => {
    const title = `Natural Gas, Diesel & Vehicles Report`;
    const logoHtml = `<img src="${window.location.origin}/epyllion-logo.png" alt="Epyllion" height="78" style="height:78px;width:auto;max-width:250px;object-fit:contain;position:absolute;left:0;top:0;" onerror="this.style.display='none'" />`;

    const letterhead = `
      <div style="position:relative;text-align: center; min-height:92px; margin-bottom: 12px;">
        ${logoHtml}
        <h1 style="color: #065f46; margin: 0; font-size: 24px;">Epyllion Group</h1>
        <h2 style="margin: 5px 0; font-size: 18px;">${unitInfo.fullName}</h2>
        <p style="margin: 0; font-size: 12px; color: #555;">${unitInfo.address}</p>
        ${isPrint ? '' : `<p style="margin: 8px 0 2px 0; font-size: 14px; font-weight: bold;">${title}</p>`}
        <p style="margin: 0; font-size: 12px; font-weight: bold; color: #065f46;">Reporting Year: ${safeYear}</p>
        <p style="margin: 4px 0 0 0; font-size: 11px; color: #555;">
          NG Factors: ${energyFactors.ngMjPerM3} MJ/m³ / ${energyFactors.ngKwhPerM3} kWh/m³ | Diesel Factor: ${energyFactors.dieselMjPerLiter} MJ/L
        </p>
      </div>
    `;

    const monthRowSpan = 2;

    let row1 = `<tr><th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #f3f4f6;">Month</th>`;
    let row2 = `<tr>`;

    if (sections.ng) {
      const ngCols = ngMeters.length + 1 + (sections.showEnergy ? 1 : 0) + (sections.includeTK ? 1 : 0);
      row1 += `<th colspan="${ngCols}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-weight: bold;">NATURAL GAS (m³)</th>`;
      ngMeters.forEach(() => { row2 += `<th style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">&nbsp;</th>`; });
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total NG (m³)</th>`;
      if (sections.showEnergy) {
        row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total NG (${ngEnergyUnit})</th>`;
      }
      if (sections.includeTK) {
        row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total Tk</th>`;
      }
    }

    if (sections.diesel) {
      const genCols = generators.length + 3;
      row1 += `<th colspan="${genCols}" style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-weight: bold;">GENERATOR DIESEL (L)</th>`;
      
      generators.forEach(() => { row2 += `<th style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-size: 11px;">&nbsp;</th>`; });
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-size: 11px;">Total Gen. Diesel</th>`;
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-size: 11px;">Domestic (L)</th>`;
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-size: 11px;">Production (L)</th>`;

      if (sections.genPct) {
        row1 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #e0e7ff; text-align: center; font-weight: bold;">GEN. DIESEL (%)</th>`;
      }

      const boilerCols = boilers.length + 1;
      row1 += `<th colspan="${boilerCols}" style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-weight: bold;">BOILER DIESEL (L)</th>`;
      
      boilers.forEach(() => { row2 += `<th style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-size: 11px;">&nbsp;</th>`; });
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #dbeafe; text-align: center; font-size: 11px;">Total Boiler Diesel</th>`;

      const combCols = 3 + (sections.showEnergy ? 1 : 0) + (sections.includeTK ? 1 : 0);
      row1 += `<th colspan="${combCols}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-weight: bold;">(BOILER + GENERATOR) TOTAL DIESEL (L)</th>`;
      
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total Diesel (L)</th>`;
      if (sections.showEnergy) {
        row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total Diesel (MJ)</th>`;
      }
      if (sections.includeTK) {
        row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total Tk</th>`;
      }
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total Domestic</th>`;
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #d1fae5; text-align: center; font-size: 11px;">Total Production</th>`;
    }

    if (sections.vehicles) {
      const vCols = 3 + (sections.includeTK ? 3 : 0);
      row1 += `<th colspan="${vCols}" style="border: 1px solid #000; padding: 5px; background-color: #fef3c7; text-align: center; font-weight: bold;">VEHICLES FUEL</th>`;
      
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #fef3c7; text-align: center; font-size: 11px;">Diesel (L)</th>`;
      if (sections.includeTK) row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #fef3c7; text-align: center; font-size: 11px;">Diesel Tk</th>`;
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #fef3c7; text-align: center; font-size: 11px;">CNG (m³)</th>`;
      if (sections.includeTK) row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #fef3c7; text-align: center; font-size: 11px;">CNG Tk</th>`;
      row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #fef3c7; text-align: center; font-size: 11px;">Octane (L)</th>`;
      if (sections.includeTK) row2 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #fef3c7; text-align: center; font-size: 11px;">Octane Tk</th>`;
    }

    if (sections.remarks) {
      row1 += `<th rowSpan="${monthRowSpan}" style="border: 1px solid #000; padding: 5px; background-color: #f3f4f6; text-align: center; font-weight: bold;">REMARKS</th>`;
    }

    row1 += `</tr>`;
    row2 += `</tr>`;
    const tableHeadersHtml = row1 + row2;

    let tbody = '';
    MONTHS.forEach(m => {
      const row = data[m] || getEmptyMonth();
      tbody += `<tr><td style="border: 1px solid #000; padding: 5px; font-weight: bold; font-size: 11px;">${m}</td>`;

      if (sections.ng) {
        ngMeters.forEach(meter => {
          tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.ngValues?.[meter.id]), 2)}</td>`;
        });
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-weight: bold; font-size: 11px;">${fmt(getTotalNG(row), 2)}</td>`;
        if (sections.showEnergy) {
          tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-weight: bold; font-size: 11px;">${fmt(getTotalNGEnergy(row), 2)}</td>`;
        }
        if (sections.includeTK) tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.totalTkNG), 2)}</td>`;
      }

      if (sections.diesel) {
        generators.forEach(meter => {
          tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.genDieselValues?.[meter.id]), 2)}</td>`;
        });
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-weight: bold; font-size: 11px;">${fmt(getTotalGenDiesel(row), 2)}</td>`;
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getDomDiesel(m, row), 3)}</td>`;
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getProdDiesel(m, row), 3)}</td>`;

        if (sections.genPct) tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getGenPct(row), 4)}</td>`;

        boilers.forEach(meter => {
          tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.boilerDieselValues?.[meter.id]), 2)}</td>`;
        });
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-weight: bold; font-size: 11px;">${fmt(getTotalBoilerDiesel(row), 2)}</td>`;

        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-weight: bold; font-size: 11px;">${fmt(getTotalDiesel(row), 2)}</td>`;
        if (sections.showEnergy) {
          tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-weight: bold; font-size: 11px;">${fmt(getTotalDieselMj(row), 2)}</td>`;
        }
        if (sections.includeTK) tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.totalTkDiesel), 2)}</td>`;
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getTotalDomDiesel(m, row), 3)}</td>`;
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getTotalProdDiesel(m, row), 3)}</td>`;
      }

      if (sections.vehicles) {
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.vehDieselL), 2)}</td>`;
        if (sections.includeTK) tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.vehDieselTk), 2)}</td>`;
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.vehCngM3), 2)}</td>`;
        if (sections.includeTK) tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.vehCngTk), 2)}</td>`;
        tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.vehOctaneL), 2)}</td>`;
        if (sections.includeTK) tbody += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(n(row.vehOctaneTk), 2)}</td>`;
      }

      if (sections.remarks) {
        tbody += `<td style="border: 1px solid #000; padding: 5px; font-size: 11px;">${row.remarks || ''}</td>`;
      }
      tbody += `</tr>`;
    });

    let tfoot = '<tr style="background-color: #f3f4f6; font-weight: bold;"><td style="border: 1px solid #000; padding: 5px; font-size: 11px;">Total</td>';

    if (sections.ng) {
      ngMeters.forEach(meter => {
        let sum = 0;
        MONTHS.forEach(m => { sum += n(data[m]?.ngValues?.[meter.id]); });
        tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(sum, 2)}</td>`;
      });
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalNG(r)), 2)}</td>`;
      if (sections.showEnergy) {
        tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalNGEnergy(r)), 2)}</td>`;
      }
      if (sections.includeTK) tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.totalTkNG)), 2)}</td>`;
    }

    if (sections.diesel) {
      generators.forEach(meter => {
        let sum = 0;
        MONTHS.forEach(m => { sum += n(data[m]?.genDieselValues?.[meter.id]); });
        tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(sum, 2)}</td>`;
      });
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalGenDiesel(r)), 2)}</td>`;
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getDomDiesel(m, r)), 3)}</td>`;
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getProdDiesel(m, r)), 3)}</td>`;
      
      if (sections.genPct) {
        const annGen = getYearlySum((m, r) => getTotalGenDiesel(r));
        const annComb = getYearlySum((m, r) => getTotalDiesel(r));
        const pct = annComb > 0 ? (annGen / annComb) * 100 : 0;
        tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(pct, 4)}</td>`;
      }
      
      boilers.forEach(meter => {
        let sum = 0;
        MONTHS.forEach(m => { sum += n(data[m]?.boilerDieselValues?.[meter.id]); });
        tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(sum, 2)}</td>`;
      });
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalBoilerDiesel(r)), 2)}</td>`;
      
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalDiesel(r)), 2)}</td>`;
      if (sections.showEnergy) {
        tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalDieselMj(r)), 2)}</td>`;
      }
      if (sections.includeTK) tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.totalTkDiesel)), 2)}</td>`;
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalDomDiesel(m, r)), 3)}</td>`;
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => getTotalProdDiesel(m, r)), 3)}</td>`;
    }

    if (sections.vehicles) {
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.vehDieselL)), 2)}</td>`;
      if (sections.includeTK) tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.vehDieselTk)), 2)}</td>`;
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.vehCngM3)), 2)}</td>`;
      if (sections.includeTK) tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.vehCngTk)), 2)}</td>`;
      tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.vehOctaneL)), 2)}</td>`;
      if (sections.includeTK) tfoot += `<td style="border: 1px solid #000; padding: 5px; text-align: right; font-size: 11px;">${fmt(getYearlySum((m, r) => n(r.vehOctaneTk)), 2)}</td>`;
    }

    if (sections.remarks) {
      tfoot += `<td style="border: 1px solid #000; padding: 5px; font-size: 11px;">-</td>`;
    }
    tfoot += '</tr>';

    const signatureBlock = isPrint ? `
      <div style="display: flex; justify-content: space-between; margin-top: 70px; page-break-inside: avoid;">
        <div style="width: 30%; text-align: center;">
          <div style="border-top: 1px solid #333; padding-top: 6px; font-size: 11px; font-weight: bold;">Prepared By</div>
        </div>
        <div style="width: 30%; text-align: center;">
          <div style="border-top: 1px solid #333; padding-top: 6px; font-size: 11px; font-weight: bold;">Checked By</div>
        </div>
        <div style="width: 30%; text-align: center;">
          <div style="border-top: 1px solid #333; padding-top: 6px; font-size: 11px; font-weight: bold;">Approved By</div>
        </div>
      </div>
    ` : '';

    return `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title></title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; }
          table { border-collapse: collapse; width: 100%; font-size: 11px; }
          th, td { border: 1px solid #000; padding: 4px; }
          ${isPrint ? `
          @media print {
            @page { size: A4 landscape; margin: 8mm; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; padding: 0; }
          }
          ` : ''}
        </style>
      </head>
      <body>
        ${letterhead}
        <table>
          <thead>${tableHeadersHtml}</thead>
          <tbody>${tbody}</tbody>
          <tfoot>${tfoot}</tfoot>
        </table>
        ${signatureBlock}
      </body>
      </html>
    `;
  };

  const handleExport = () => {
    const html = generateHTMLTemplate(false);
    const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Natural_Gas_Diesel_Vehicles_${safeUnit}_${safeYear}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    const html = generateHTMLTemplate(true);
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
      }, 500);
    } else {
      alert('Please allow pop-ups to print the report.');
    }
  };

  const isRatioSynced = Object.keys(elecRatio).length > 0;

  /* ---------------------------------------------------------------- */
  /* Rendering helpers (UI only)                                       */
  /* ---------------------------------------------------------------- */

  const renderInputCell = (
    key: string,
    theme: SectionTheme,
    value: string,
    onChange: (v: string) => void,
    extraTdClass: string = ''
  ) => (
    <td key={key} className={`px-1.5 py-1.5 border ${theme.border} ${theme.tint} ${extraTdClass}`}>
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={isViewer}
        className={`${INPUT_BASE} ${theme.input}`}
      />
    </td>
  );

  const renderLockedCell = (theme: SectionTheme, value: string, strong: boolean = true) => (
    <td className={`px-3 py-1.5 border ${theme.border} ${theme.lock} text-right text-xs tabular-nums ${strong ? 'font-bold' : 'font-semibold'}`}>
      {value}
    </td>
  );

  const renderFootCell = (theme: SectionTheme, value: string, locked: boolean = false) => (
    <td className={`px-3 py-2 border ${theme.border} text-right text-xs font-bold tabular-nums ${locked ? theme.lockFoot : theme.foot}`}>
      {value}
    </td>
  );

  const ngColSpan = ngMeters.length + 1 + (sections.showEnergy ? 1 : 0) + (sections.includeTK ? 1 : 0);
  const combColSpan = 3 + (sections.showEnergy ? 1 : 0) + (sections.includeTK ? 1 : 0);
  const vehColSpan = 3 + (sections.includeTK ? 3 : 0);

  const checkboxClass = 'flex items-center gap-1.5 cursor-pointer px-2.5 py-1 rounded-md border bg-white hover:bg-slate-50 transition text-xs font-medium text-slate-700';

  return (
    <div {...gridHandlers} className="w-full max-w-[95vw] mx-auto p-4 sm:p-6 bg-white rounded-xl shadow-md border border-slate-200">
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Natural Gas, Diesel &amp; Vehicles</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <p className="text-sm text-slate-500">{unitInfo.fullName}</p>
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
              Reporting Year: {safeYear}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-100 text-indigo-800 border border-indigo-300">
              NG: {energyFactors.ngMjPerM3} MJ/m³ ({energyFactors.ngKwhPerM3} kWh/m³) | Diesel: {energyFactors.dieselMjPerLiter} MJ/L
            </span>
            {isRatioSynced ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-100 text-sky-800 border border-sky-300">
                <CheckCircle2 size={12} /> Electricity Ratio Synced
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                <AlertCircle size={12} /> Electricity Ratio Not Found
              </span>
            )}
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-2">
          {!isViewer && (
            <button
              onClick={handleSave}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold transition-colors shadow-sm"
            >
              <Save size={16} /> Save Data ({safeYear})
            </button>
          )}
          {isSaved && (
            <span className="flex items-center gap-1 text-sm text-emerald-700 font-medium ml-2">
              <CheckCircle2 size={16} /> Saved
            </span>
          )}
          <InventorySaveStatus status={status} error={error} gridError={gridError} />

          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-sm font-semibold transition-colors shadow-sm ml-2"
          >
            <FileSpreadsheet size={16} /> Download Excel (.xls)
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-semibold shadow-sm transition-colors ml-2"
          >
            <Printer size={16} /> Print / Save PDF
          </button>
        </div>
      </div>

      <div className="mb-4 bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2 text-sm no-print">
        <span className="font-semibold text-slate-700 mr-2">Report Columns / Sections:</span>
        
        <label className={`${checkboxClass} border-emerald-300`}>
          <input type="checkbox" checked={sections.ng} onChange={() => setSections(p => ({...p, ng: !p.ng}))} className="accent-emerald-600 w-4 h-4" />
          <span>Natural Gas (m³)</span>
        </label>
        <label className={`${checkboxClass} border-sky-300`}>
          <input type="checkbox" checked={sections.diesel} onChange={() => setSections(p => ({...p, diesel: !p.diesel}))} className="accent-sky-600 w-4 h-4" />
          <span>Generator &amp; Boiler Diesel (L)</span>
        </label>
        <label className={`${checkboxClass} border-indigo-300 ${!sections.diesel ? 'opacity-60' : ''}`}>
          <input type="checkbox" checked={sections.genPct} onChange={() => setSections(p => ({...p, genPct: !p.genPct}))} disabled={!sections.diesel} className="accent-indigo-600 w-4 h-4 disabled:opacity-50" />
          <span className={!sections.diesel ? 'text-slate-400' : ''}>Show Generator Diesel (%)</span>
        </label>
        <label className={`${checkboxClass} border-amber-300`}>
          <input type="checkbox" checked={sections.vehicles} onChange={() => setSections(p => ({...p, vehicles: !p.vehicles}))} className="accent-amber-600 w-4 h-4" />
          <span>Vehicles Fuel</span>
        </label>
        <label className={`${checkboxClass} border-green-300`}>
          <input type="checkbox" checked={sections.includeTK} onChange={() => setSections(p => ({...p, includeTK: !p.includeTK}))} className="accent-green-600 w-4 h-4" />
          <span>Include All Tk (BDT) Columns</span>
        </label>
        <label className={`${checkboxClass} border-violet-300`}>
          <input type="checkbox" checked={sections.showEnergy} onChange={() => setSections(p => ({...p, showEnergy: !p.showEnergy}))} className="accent-violet-600 w-4 h-4" />
          <span>Show Energy Conversion (MJ / kWh)</span>
        </label>
        <label className={`${checkboxClass} border-slate-300`}>
          <input type="checkbox" checked={sections.remarks} onChange={() => setSections(p => ({...p, remarks: !p.remarks}))} className="accent-slate-600 w-4 h-4" />
          <span>Remarks</span>
        </label>
      </div>

      {isViewer && (
        <div className="mb-4 flex items-center gap-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 no-print">
          <AlertCircle size={16} /> You are viewing this data in read-only mode. Contact an admin for edit access.
        </div>
      )}

      <div className="overflow-x-auto border border-slate-300 rounded-lg shadow-sm">
        <table className="inventory-compact-table w-full text-sm text-left border-collapse">
          <thead>
            <tr>
              <th rowSpan={2} className="px-2 py-2 sticky left-0 z-30 bg-slate-700 text-white border border-slate-600 w-28 min-w-[112px] text-center text-xs font-bold uppercase tracking-wider shadow-[2px_0_0_0_rgba(15,23,42,0.15)]">
                Month
              </th>
              
              {sections.ng && (
                <GroupHead
                  colSpan={ngColSpan}
                  theme={THEME.ng}
                  label="Natural Gas (m³)"
                  addLabel="Add NG Meter"
                  onAdd={() => addMeter('ng')}
                  isViewer={isViewer}
                />
              )}

              {sections.diesel && (
                <GroupHead
                  colSpan={generators.length + 3}
                  theme={THEME.gen}
                  label="Generator Diesel (L)"
                  addLabel="Add Generator"
                  onAdd={() => addMeter('gen')}
                  isViewer={isViewer}
                />
              )}

              {sections.genPct && (
                <th rowSpan={2} className={`px-2 py-2 text-center border ${THEME.pct.border} ${THEME.pct.head} font-bold uppercase tracking-wider text-xs min-w-[100px]`}>
                  <span className="inline-flex items-center gap-1"><Lock size={10} className="opacity-60" /> Generator Diesel (%)</span>
                </th>
              )}

              {sections.diesel && (
                <GroupHead
                  colSpan={boilers.length + 1}
                  theme={THEME.boiler}
                  label="Boiler Diesel (L)"
                  addLabel="Add Boiler"
                  onAdd={() => addMeter('boiler')}
                  isViewer={isViewer}
                />
              )}

              {sections.diesel && (
                <GroupHead
                  colSpan={combColSpan}
                  theme={THEME.total}
                  label="(Boiler + Generator) Total Diesel (L)"
                  isViewer={isViewer}
                />
              )}

              {sections.vehicles && (
                <GroupHead
                  colSpan={vehColSpan}
                  theme={THEME.veh}
                  label="Vehicles Fuel"
                  isViewer={isViewer}
                />
              )}

              {sections.remarks && (
                <th rowSpan={2} className={`px-3 py-2 text-center border ${THEME.rem.border} ${THEME.rem.head} font-bold uppercase tracking-wider text-xs min-w-[160px]`}>
                  Remarks
                </th>
              )}
            </tr>
            
            <tr>
              {sections.ng && (
                <>
                  {ngMeters.map((m) => (
                    <MeterHeaderCell
                      key={m.id}
                      meter={m}
                      theme={THEME.ng}
                      canRemove={ngMeters.length > 1}
                      isViewer={isViewer}
                      onChange={(field, value) => updateMeterName('ng', m.id, field, value)}
                      onRemove={() => removeMeter('ng', m.id)}
                    />
                  ))}
                  <LockedHead theme={THEME.ng}>Total NG (m³)</LockedHead>
                  {sections.showEnergy && (
                    <th className={`px-1.5 py-1.5 text-center whitespace-normal leading-tight border ${THEME.ng.border} ${THEME.ng.sub}`}>
                      <span className="inline-flex items-center gap-1">
                        <Lock size={10} className="opacity-60" />
                        <select
                          value={ngEnergyUnit}
                          onChange={(e) => setNgEnergyUnit(e.target.value as 'MJ' | 'kWh')}
                          disabled={isViewer}
                          className="text-xs font-bold bg-white border border-slate-300 rounded px-1 py-0.5 outline-none cursor-pointer text-center focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200 transition disabled:cursor-not-allowed"
                        >
                          <option value="MJ">Total NG (MJ)</option>
                          <option value="kWh">Total NG (kWh)</option>
                        </select>
                      </span>
                    </th>
                  )}
                  {sections.includeTK && (
                    <PlainHead theme={THEME.ng}>Total Tk (BDT)</PlainHead>
                  )}
                </>
              )}

              {sections.diesel && (
                <>
                  {generators.map((m) => (
                    <MeterHeaderCell
                      key={m.id}
                      meter={m}
                      theme={THEME.gen}
                      canRemove={generators.length > 1}
                      isViewer={isViewer}
                      onChange={(field, value) => updateMeterName('gen', m.id, field, value)}
                      onRemove={() => removeMeter('gen', m.id)}
                    />
                  ))}
                  <LockedHead theme={THEME.gen}>Gen. Total</LockedHead>
                  <LockedHead theme={THEME.gen}>Gen. Dom.</LockedHead>
                  <LockedHead theme={THEME.gen}>Gen. Prod.</LockedHead>
                </>
              )}

              {sections.diesel && (
                <>
                  {boilers.map((m) => (
                    <MeterHeaderCell
                      key={m.id}
                      meter={m}
                      theme={THEME.boiler}
                      canRemove={boilers.length > 1}
                      isViewer={isViewer}
                      onChange={(field, value) => updateMeterName('boiler', m.id, field, value)}
                      onRemove={() => removeMeter('boiler', m.id)}
                    />
                  ))}
                  <LockedHead theme={THEME.boiler}>Boiler Total</LockedHead>
                </>
              )}

              {sections.diesel && (
                <>
                  <LockedHead theme={THEME.total}>Total Diesel (L)</LockedHead>
                  {sections.showEnergy && (
                    <LockedHead theme={THEME.total}>Total Diesel (MJ)</LockedHead>
                  )}
                  {sections.includeTK && (
                    <PlainHead theme={THEME.total}>Total Tk (BDT)</PlainHead>
                  )}
                  <LockedHead theme={THEME.total}>Total Dom.</LockedHead>
                  <LockedHead theme={THEME.total}>Total Prod.</LockedHead>
                </>
              )}

              {sections.vehicles && (
                <>
                  <PlainHead theme={THEME.veh}>Diesel (L)</PlainHead>
                  {sections.includeTK && <PlainHead theme={THEME.veh}>Diesel Tk</PlainHead>}
                  <PlainHead theme={THEME.veh}>CNG (m³)</PlainHead>
                  {sections.includeTK && <PlainHead theme={THEME.veh}>CNG Tk</PlainHead>}
                  <PlainHead theme={THEME.veh}>Octane (L)</PlainHead>
                  {sections.includeTK && <PlainHead theme={THEME.veh}>Octane Tk</PlainHead>}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {MONTHS.map((month, idx) => {
              const row = data[month] || getEmptyMonth();
              const stripe = idx % 2 === 0 ? 'bg-white' : 'bg-slate-50';
              return (
                <tr key={month} className="hover:brightness-[0.98] transition">
                  <td className={`px-3 py-1.5 font-bold text-slate-700 text-xs sticky left-0 z-20 border border-slate-300 shadow-[2px_0_0_0_rgba(100,116,139,0.15)] ${stripe}`}>
                    {month}
                  </td>
                  
                  {sections.ng && (
                    <>
                      {ngMeters.map(m =>
                        renderInputCell(`row-${month}-${m.id}`, THEME.ng, row.ngValues?.[m.id] || '', (v) => updateNestedQty(month, 'ngValues', m.id, v))
                      )}
                      {renderLockedCell(THEME.ng, fmt(getTotalNG(row), 2))}
                      {sections.showEnergy && renderLockedCell(THEME.ng, fmt(getTotalNGEnergy(row), 2))}
                      {sections.includeTK &&
                        renderInputCell(`row-${month}-tkng`, THEME.ng, row.totalTkNG, (v) => updateMonthField(month, 'totalTkNG', v))}
                    </>
                  )}

                  {sections.diesel && (
                    <>
                      {generators.map(m =>
                        renderInputCell(`row-${month}-${m.id}`, THEME.gen, row.genDieselValues?.[m.id] || '', (v) => updateNestedQty(month, 'genDieselValues', m.id, v))
                      )}
                      {renderLockedCell(THEME.gen, fmt(getTotalGenDiesel(row), 2))}
                      {renderLockedCell(THEME.gen, fmt(getDomDiesel(month, row), 3), false)}
                      {renderLockedCell(THEME.gen, fmt(getProdDiesel(month, row), 3), false)}
                    </>
                  )}

                  {sections.genPct && renderLockedCell(THEME.pct, fmt(getGenPct(row), 4))}

                  {sections.diesel && (
                    <>
                      {boilers.map(m =>
                        renderInputCell(`row-${month}-${m.id}`, THEME.boiler, row.boilerDieselValues?.[m.id] || '', (v) => updateNestedQty(month, 'boilerDieselValues', m.id, v))
                      )}
                      {renderLockedCell(THEME.boiler, fmt(getTotalBoilerDiesel(row), 2))}
                    </>
                  )}

                  {sections.diesel && (
                    <>
                      {renderLockedCell(THEME.total, fmt(getTotalDiesel(row), 2))}
                      {sections.showEnergy && renderLockedCell(THEME.total, fmt(getTotalDieselMj(row), 2))}
                      {sections.includeTK &&
                        renderInputCell(`row-${month}-tkdiesel`, THEME.total, row.totalTkDiesel, (v) => updateMonthField(month, 'totalTkDiesel', v))}
                      {renderLockedCell(THEME.total, fmt(getTotalDomDiesel(month, row), 3), false)}
                      {renderLockedCell(THEME.total, fmt(getTotalProdDiesel(month, row), 3), false)}
                    </>
                  )}

                  {sections.vehicles && (
                    <>
                      {renderInputCell(`row-${month}-vdl`, THEME.veh, row.vehDieselL, (v) => updateMonthField(month, 'vehDieselL', v))}
                      {sections.includeTK &&
                        renderInputCell(`row-${month}-vdtk`, THEME.veh, row.vehDieselTk, (v) => updateMonthField(month, 'vehDieselTk', v))}
                      {renderInputCell(`row-${month}-vcng`, THEME.veh, row.vehCngM3, (v) => updateMonthField(month, 'vehCngM3', v))}
                      {sections.includeTK &&
                        renderInputCell(`row-${month}-vcngtk`, THEME.veh, row.vehCngTk, (v) => updateMonthField(month, 'vehCngTk', v))}
                      {renderInputCell(`row-${month}-voct`, THEME.veh, row.vehOctaneL, (v) => updateMonthField(month, 'vehOctaneL', v))}
                      {sections.includeTK &&
                        renderInputCell(`row-${month}-vocttk`, THEME.veh, row.vehOctaneTk, (v) => updateMonthField(month, 'vehOctaneTk', v))}
                    </>
                  )}

                  {sections.remarks && (
                    <td className={`px-1.5 py-1.5 border ${THEME.rem.border} ${THEME.rem.tint}`}>
                      <input
                        type="text"
                        value={row.remarks}
                        onChange={(e) => updateMonthField(month, 'remarks', e.target.value)}
                        disabled={isViewer}
                        className={`w-full min-w-[150px] border border-slate-300 bg-white rounded px-2 py-1 text-left text-xs outline-none transition disabled:bg-slate-50 disabled:cursor-not-allowed ${THEME.rem.input}`}
                        placeholder="Notes..."
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="px-3 py-2 sticky left-0 z-20 bg-slate-700 text-white font-bold text-xs border border-slate-600 shadow-[2px_0_0_0_rgba(15,23,42,0.15)]">
                Total
              </td>
              
              {sections.ng && (
                <>
                  {ngMeters.map(m => {
                    let sum = 0;
                    MONTHS.forEach(month => { sum += n(data[month]?.ngValues?.[m.id]); });
                    return <React.Fragment key={`tot-${m.id}`}>{renderFootCell(THEME.ng, fmt(sum, 2))}</React.Fragment>;
                  })}
                  {renderFootCell(THEME.ng, fmt(getYearlySum((m, r) => getTotalNG(r)), 2), true)}
                  {sections.showEnergy && renderFootCell(THEME.ng, fmt(getYearlySum((m, r) => getTotalNGEnergy(r)), 2), true)}
                  {sections.includeTK && renderFootCell(THEME.ng, fmt(getYearlySum((m, r) => n(r.totalTkNG)), 2))}
                </>
              )}

              {sections.diesel && (
                <>
                  {generators.map(m => {
                    let sum = 0;
                    MONTHS.forEach(month => { sum += n(data[month]?.genDieselValues?.[m.id]); });
                    return <React.Fragment key={`tot-${m.id}`}>{renderFootCell(THEME.gen, fmt(sum, 2))}</React.Fragment>;
                  })}
                  {renderFootCell(THEME.gen, fmt(getYearlySum((m, r) => getTotalGenDiesel(r)), 2), true)}
                  {renderFootCell(THEME.gen, fmt(getYearlySum((m, r) => getDomDiesel(m, r)), 3), true)}
                  {renderFootCell(THEME.gen, fmt(getYearlySum((m, r) => getProdDiesel(m, r)), 3), true)}
                </>
              )}

              {sections.genPct && renderFootCell(
                THEME.pct,
                fmt((getYearlySum((m, r) => getTotalDiesel(r)) > 0 ? (getYearlySum((m, r) => getTotalGenDiesel(r)) / getYearlySum((m, r) => getTotalDiesel(r))) * 100 : 0), 4),
                true
              )}

              {sections.diesel && (
                <>
                  {boilers.map(m => {
                    let sum = 0;
                    MONTHS.forEach(month => { sum += n(data[month]?.boilerDieselValues?.[m.id]); });
                    return <React.Fragment key={`tot-${m.id}`}>{renderFootCell(THEME.boiler, fmt(sum, 2))}</React.Fragment>;
                  })}
                  {renderFootCell(THEME.boiler, fmt(getYearlySum((m, r) => getTotalBoilerDiesel(r)), 2), true)}
                </>
              )}

              {sections.diesel && (
                <>
                  {renderFootCell(THEME.total, fmt(getYearlySum((m, r) => getTotalDiesel(r)), 2), true)}
                  {sections.showEnergy && renderFootCell(THEME.total, fmt(getYearlySum((m, r) => getTotalDieselMj(r)), 2), true)}
                  {sections.includeTK && renderFootCell(THEME.total, fmt(getYearlySum((m, r) => n(r.totalTkDiesel)), 2))}
                  {renderFootCell(THEME.total, fmt(getYearlySum((m, r) => getTotalDomDiesel(m, r)), 3), true)}
                  {renderFootCell(THEME.total, fmt(getYearlySum((m, r) => getTotalProdDiesel(m, r)), 3), true)}
                </>
              )}

              {sections.vehicles && (
                <>
                  {renderFootCell(THEME.veh, fmt(getYearlySum((m, r) => n(r.vehDieselL)), 2))}
                  {sections.includeTK && renderFootCell(THEME.veh, fmt(getYearlySum((m, r) => n(r.vehDieselTk)), 2))}
                  {renderFootCell(THEME.veh, fmt(getYearlySum((m, r) => n(r.vehCngM3)), 2))}
                  {sections.includeTK && renderFootCell(THEME.veh, fmt(getYearlySum((m, r) => n(r.vehCngTk)), 2))}
                  {renderFootCell(THEME.veh, fmt(getYearlySum((m, r) => n(r.vehOctaneL)), 2))}
                  {sections.includeTK && renderFootCell(THEME.veh, fmt(getYearlySum((m, r) => n(r.vehOctaneTk)), 2))}
                </>
              )}

              {sections.remarks && (
                <td className={`px-3 py-2 border ${THEME.rem.border} ${THEME.rem.foot} text-center text-xs font-bold`}>-</td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
