import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, ChevronDown, Droplets, FlaskConical, Recycle, Save, Target, Trash2, Wind, Zap } from 'lucide-react';
import type { InventoryRestGet, InventoryRestSet } from '../utils/inventoryDataEntry';
import { InventorySaveStatus, loadInventoryPayload, useHybridAutoSave } from '../utils/inventoryDataEntry';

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
  topic?: string;
}

interface KpiValue {
  target: string;
  actual: string;
}

type KpiValues = Record<string, KpiValue>;

const KPI_TOPICS = [
  { id: 'energy', label: 'Energy', icon: Zap },
  { id: 'ghg', label: 'GHG', icon: Wind },
  { id: 'water', label: 'Water', icon: Droplets },
  { id: 'wastewater', label: 'Wastewater', icon: Droplets },
  { id: 'waste', label: 'Waste', icon: Trash2 },
  { id: 'waste_disposal', label: 'Waste Disposal Method', icon: Recycle },
  { id: 'chemical', label: 'Chemical Compliance & Usage', icon: FlaskConical },
];

const DEFINITIONS: Record<string, KpiDefinition[]> = {
  kpi_environmental: [
    { id: 'electricity', label: 'Electricity Consumption', unit: 'kWh', topic: 'energy' },
    { id: 'renewable', label: 'Renewable Energy Share', unit: '%', topic: 'energy' },
    { id: 'energy_intensity', label: 'Energy Intensity', unit: 'kWh/unit', topic: 'energy' },
    { id: 'scope1', label: 'Scope 1 Emissions', unit: 'tCO₂e', topic: 'ghg' },
    { id: 'scope2', label: 'Scope 2 Emissions', unit: 'tCO₂e', topic: 'ghg' },
    { id: 'ghg_intensity', label: 'GHG Intensity', unit: 'tCO₂e/unit', topic: 'ghg' },
    { id: 'water', label: 'Water Withdrawal', unit: 'm³', topic: 'water' },
    { id: 'water_intensity', label: 'Water Intensity', unit: 'm³/unit', topic: 'water' },
    { id: 'wastewater', label: 'Wastewater Discharged', unit: 'm³', topic: 'wastewater' },
    { id: 'wastewater_reuse', label: 'Wastewater Reuse Rate', unit: '%', topic: 'wastewater' },
    { id: 'waste_generated', label: 'Waste Generated', unit: 'kg', topic: 'waste' },
    { id: 'waste_recycled', label: 'Waste Recycled / Reused', unit: '%', topic: 'waste' },
    { id: 'landfill', label: 'Waste Sent to Landfill', unit: 'kg', topic: 'waste_disposal' },
    { id: 'chemical_usage', label: 'Monthly Chemical Usage', unit: 'kg', topic: 'chemical' },
    { id: 'chemical_zdhc_compliance', label: 'ZDHC MRSL Compliance', unit: '%', topic: 'chemical' },
    { id: 'chemical_expiring', label: 'Expired / Expiring Chemicals', unit: 'count', topic: 'chemical' },
  ],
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

const KpiManagement: React.FC<KpiManagementProps> = ({
  activeSubModule,
  selectedUnit,
  unitFullName,
  selectedYear,
  userRole,
  restGet,
  restSet,
}) => {
  const moduleId = activeSubModule === 'kpi_absolute' || activeSubModule === 'kpi_normalized'
    ? 'kpi_environmental'
    : activeSubModule;
  const definitions = DEFINITIONS[moduleId] || DEFINITIONS.kpi_environmental;
  const storageKey = `kpi_${selectedUnit}_${selectedYear}_${moduleId}`;
  const isViewer = userRole === 'viewer';
  const [values, setValues] = useState<KpiValues>(() => emptyValues(definitions));
  const [loadedKey, setLoadedKey] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('energy');
  const [methodology, setMethodology] = useState<'absolute' | 'normalized'>(
    activeSubModule === 'kpi_normalized' ? 'normalized' : 'absolute',
  );
  const { status, error, saveNow } = useHybridAutoSave({
    unit: selectedUnit,
    year: selectedYear,
    moduleId,
    storageKey,
    payload: { values, methodology },
    restGet,
    restSet,
    enabled: !isViewer,
    ready: loadedKey === storageKey,
  });

  useEffect(() => {
    let cancelled = false;
    setLoadedKey('');
    void loadInventoryPayload({
      unit: selectedUnit,
      year: selectedYear,
      moduleId,
      storageKey,
      restGet,
    }).then((payload) => {
      if (cancelled) return;
      setValues(asValues(payload?.values, definitions));
      if (payload?.methodology === 'normalized' || payload?.methodology === 'absolute') {
        setMethodology(payload.methodology);
      } else {
        setMethodology(activeSubModule === 'kpi_normalized' ? 'normalized' : 'absolute');
      }
      setLoadedKey(storageKey);
    });
    return () => { cancelled = true; };
  }, [activeSubModule, definitions, moduleId, restGet, selectedUnit, selectedYear, storageKey]);

  const visibleDefinitions = useMemo(
    () => moduleId === 'kpi_environmental'
      ? definitions.filter((definition) => definition.topic === selectedTopic)
      : definitions,
    [definitions, moduleId, selectedTopic],
  );
  const currentTopic = KPI_TOPICS.find((topic) => topic.id === selectedTopic) || KPI_TOPICS[0];
  const TopicIcon = currentTopic.icon;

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
          <h2 className="text-xl font-bold text-gray-800">{MODULE_TITLES[moduleId] || 'Environmental KPI'}</h2>
          <p className="mt-1 text-sm font-medium text-gray-500">{unitFullName} ({selectedUnit}) &bull; {selectedYear}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {moduleId === 'kpi_environmental' && (
            <>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-gray-700">Methodology</span>
                <button type="button" onClick={() => setMethodology('absolute')} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${methodology === 'absolute' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>Absolute</button>
                <button type="button" onClick={() => setMethodology('normalized')} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${methodology === 'normalized' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>Normalized</button>
              </div>
              <label className="sr-only" htmlFor="environmental-kpi-topic">Select KPI topic</label>
              <div className="relative w-full sm:w-56">
                <select
                  id="environmental-kpi-topic"
                  value={selectedTopic}
                  onChange={(event) => setSelectedTopic(event.target.value)}
                  className="w-full appearance-none rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 pr-9 text-sm font-medium text-gray-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {KPI_TOPICS.map((topic) => <option key={topic.id} value={topic.id}>{topic.label}</option>)}
                </select>
                <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
              </div>
            </>
          )}
          {!isViewer && (
            <button type="button" onClick={() => { void saveNow(); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              <Save size={15} /> Save KPI Data
            </button>
          )}
          <InventorySaveStatus status={status} error={error} />
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-100/80 px-4 py-2 text-sm text-gray-700">
        {moduleId === 'kpi_environmental' ? <TopicIcon size={16} className="text-emerald-600" /> : <Target size={16} className="text-emerald-600" />}
        <span className="font-semibold">{moduleId === 'kpi_environmental' ? currentTopic.label : MODULE_TITLES[moduleId]}</span>
        <span className="text-gray-400">&mdash;</span>
        <span>{moduleId === 'kpi_environmental' ? `${methodology === 'absolute' ? 'Absolute' : 'Normalized'} KPI` : 'Target vs. Actual'}</span>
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
            {visibleDefinitions.map((definition) => {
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

export default KpiManagement;
