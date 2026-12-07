import React, { useMemo } from 'react';
import TotalManpowerManager from './TotalManpowerManager';
import TotalManpowerDatabase from './TotalManpowerDatabase';
import GatePassManager from './GatePassManager';
import { mpTheme } from './mpTheme';
import type { MpTheme } from './mpTheme';
import {
  Users,
  Building2,
  Calendar,
  ClipboardList,
  ShieldCheck,
  DoorOpen,
  Briefcase,
  TrendingUp,
  AlertCircle,
} from 'lucide-react';

export interface HumanResourceProps {
  activeSubModule: string;
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole?: string;
  pageEditing?: boolean;
  /** Midnight Pro (Dark) theme active. Other themes get the light skin. */
  isDark?: boolean;
  /** Module-level edit permission (access right + year not locked). Drives the Total Manpower Lock / Unlock to Edit switch. */
  canEditModule?: boolean;
  /** Official factory address + Epyllion logo URL (corporate print header). */
  unitAddress?: string;
  epyllionLogoUrl?: string;
  userName?: string;
  userEmail?: string;
  /** Per sub-module View / Read access (false = hidden). */
  subModuleAccess?: Record<string, boolean>;
  [key: string]: any;
}

const DEPARTMENTS: string[] = [
  'Cutting',
  'Sewing',
  'Finishing',
  'Quality Control',
  'Store',
  'Maintenance',
  'Administration',
];

interface SubModuleMeta {
  id: string;
  label: string;
  description: string;
  icon: React.ReactNode;
}

function getSubModuleMeta(id: string): SubModuleMeta {
  switch (id) {
    case 'hr_summary':
      return {
        id,
        label: 'Summary',
        description: 'HR Command Center — daily manpower, attendance and line-wise status.',
        icon: <TrendingUp className="w-5 h-5" />,
      };
    case 'hr_total_manpower':
      return {
        id,
        label: 'Total Manpower',
        description: 'Enterprise HRIS — unit employee master, workforce analytics, separations and maternity leave.',
        icon: <Users className="w-5 h-5" />,
      };
    case 'hr_work_station':
      return {
        id,
        label: 'Work Station',
        description: 'Department / line-wise workstation capacity and utilization.',
        icon: <Briefcase className="w-5 h-5" />,
      };
    case 'hr_gate_pass':
      return {
        id,
        label: 'Gate Pass Report',
        description: 'Visitor and worker gate pass entry and exit log.',
        icon: <DoorOpen className="w-5 h-5" />,
      };
    default:
      return {
        id,
        label: 'Human Resource',
        description: 'Select a Human Resource sub-module from the sidebar.',
        icon: <Users className="w-5 h-5" />,
      };
  }
}

function buildHeaderTitle(activeSubModule: string): string {
  switch (activeSubModule) {
    case 'hr_summary':
      return 'Summary — Human Resource';
    case 'hr_total_manpower':
      return 'Total Manpower — Human Resource';
    case 'hr_work_station':
      return 'Work Station — Human Resource';
    case 'hr_gate_pass':
      return 'Gate pass Report';
    default:
      return 'Human Resource';
  }
}

function WorkStationPlaceholder({ t }: { t: MpTheme }): React.ReactNode {
  return (
    <div className={`overflow-x-auto ${t.tableWrap}`}>
      <table className="min-w-full text-sm">
        <thead className={t.tableHead}>
          <tr>
            <th className="text-left px-4 py-3 font-semibold">Department / Line</th>
            <th className="text-right px-4 py-3 font-semibold">Workstations</th>
            <th className="text-right px-4 py-3 font-semibold">Occupied</th>
            <th className="text-right px-4 py-3 font-semibold">Vacant</th>
            <th className="text-right px-4 py-3 font-semibold">Utilization %</th>
          </tr>
        </thead>
        <tbody className={t.tableDivide}>
          {DEPARTMENTS.map((d) => (
            <tr key={d} className={t.rowHover}>
              <td className={`px-4 py-2 font-medium ${t.cellLabel}`}>{d}</td>
              <td className={`px-4 py-2 text-right ${t.cellMuted}`}>0</td>
              <td className={`px-4 py-2 text-right ${t.cellMuted}`}>0</td>
              <td className={`px-4 py-2 text-right ${t.cellMuted}`}>0</td>
              <td className={`px-4 py-2 text-right font-semibold ${t.cellStrong}`}>0%</td>
            </tr>
          ))}
        </tbody>
        <tfoot className={t.footRow}>
          <tr>
            <td className={`px-4 py-3 font-semibold ${t.cellLabel}`}>Total</td>
            <td className={`px-4 py-3 text-right font-semibold ${t.cellStrong}`}>0</td>
            <td className={`px-4 py-3 text-right font-semibold ${t.cellStrong}`}>0</td>
            <td className={`px-4 py-3 text-right font-semibold ${t.cellStrong}`}>0</td>
            <td className={`px-4 py-3 text-right font-semibold ${t.cellAccent}`}>0%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function HumanResource({
  activeSubModule,
  selectedUnit,
  unitFullName,
  selectedYear,
  userRole,
  pageEditing,
  isDark = false,
  canEditModule,
  unitAddress,
  epyllionLogoUrl,
  userName,
  userEmail,
  subModuleAccess,
  ...rest
}: HumanResourceProps) {
  const meta = useMemo<SubModuleMeta>(() => getSubModuleMeta(activeSubModule), [activeSubModule]);
  const headerTitle = useMemo<string>(() => buildHeaderTitle(activeSubModule), [activeSubModule]);
  const t = useMemo<MpTheme>(() => mpTheme(isDark), [isDark]);

  const displayUnit = unitFullName || selectedUnit || '—';
  const displayYear = selectedYear || '—';

  // Defence in depth: App.tsx already guards the route, but a sub-module without View / Read access never renders here.
  if (subModuleAccess && subModuleAccess[activeSubModule] === false) {
    return (
      <div className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${isDark ? 'border-amber-400/40 bg-amber-500/10 text-amber-200' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
        <AlertCircle className="w-4 h-4" /> You do not have access to this Human Resource sub-module.
      </div>
    );
  }
  // Without Edit / Entry the sub-module is read-only (locked entry, save and import controls).
  const readOnly = !(canEditModule ?? userRole !== 'viewer');

  // Summary hosts the full HR Command Center (all hr_manpower_* Firestore / localStorage keys are unchanged).
  if (activeSubModule === 'hr_summary') {
    return (
      <div className="w-full">
        <TotalManpowerManager
          selectedUnit={selectedUnit}
          unitFullName={unitFullName}
          unitAddress={unitAddress}
          epyllionLogoUrl={epyllionLogoUrl}
          userRole={userRole}
          userName={userName}
          pageEditing={pageEditing}
          isDark={isDark}
          restGet={rest.restGet}
          restGetFresh={rest.restGetFresh}
          restSet={rest.restSet}
          canEdit={!readOnly}
        />
      </div>
    );
  }

  // Total Manpower hosts the unit-scoped employee master (HRIS). It owns its own lock / auto-save controls, so it renders full width without the generic workspace frame.
  if (activeSubModule === 'hr_total_manpower') {
    return (
      <div className="w-full">
        <TotalManpowerDatabase
          selectedUnit={selectedUnit}
          unitFullName={unitFullName}
          unitAddress={unitAddress}
          epyllionLogoUrl={epyllionLogoUrl}
          userRole={userRole}
          userName={userName}
          canEdit={!readOnly}
          isDark={isDark}
          restGet={rest.restGet}
          restGetFresh={rest.restGetFresh}
          restSet={rest.restSet}
        />
      </div>
    );
  }

  // Gate pass Report: unit-scoped register with its own lock / auto-save controls, so it renders full width.
  if (activeSubModule === 'hr_gate_pass') {
    return (
      <div className="w-full">
        <GatePassManager
          selectedUnit={selectedUnit}
          unitFullName={unitFullName}
          unitAddress={unitAddress}
          epyllionLogoUrl={epyllionLogoUrl}
          canEdit={!readOnly}
          userName={userName}
          userEmail={userEmail}
          isDark={isDark}
          restGet={rest.restGet}
          restSet={rest.restSet}
        />
      </div>
    );
  }

  const isKnown = activeSubModule === 'hr_work_station';

  return (
    <div className={t.canvas}>
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className={`inline-flex items-center justify-center w-10 h-10 rounded-xl ${t.iconBox}`}>
            {meta.icon}
          </div>
          <div>
            <h1 className={`text-2xl font-bold ${t.heading}`}>{headerTitle}</h1>
            <p className={`text-sm mt-0.5 ${t.sub}`}>{meta.description}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${t.chip}`}>
            <Building2 className="w-3.5 h-3.5" />
            {displayUnit}
            {selectedUnit && unitFullName && selectedUnit !== unitFullName && (
              <span className={t.muted}>({selectedUnit})</span>
            )}
          </span>
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${t.chip}`}>
            <Calendar className="w-3.5 h-3.5" />
            Year: {displayYear}
          </span>
          {userRole && (
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${t.chipAccent}`}>
              <ShieldCheck className="w-3.5 h-3.5" />
              {userRole}
            </span>
          )}
        </div>
      </div>

      <div className={`w-full ${t.card}`}>
        <div className={`flex items-center justify-between px-4 py-3 ${t.cardHead}`}>
          <h2 className={`text-sm font-semibold flex items-center gap-2 ${t.heading}`}>
            <ClipboardList className={`w-4 h-4 ${t.cellAccent}`} />
            {meta.label} Workspace
          </h2>
          <span className={`text-xs ${t.sub}`}>Data entry ready</span>
        </div>

        <div className="p-4">
          {activeSubModule === 'hr_work_station' && <WorkStationPlaceholder t={t} />}

          {!isKnown && (
            <div
              className={`flex items-center gap-2 text-sm rounded-md border px-3 py-2 ${
                isDark ? 'border-amber-400/40 bg-amber-500/10 text-amber-200' : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
            >
              <AlertCircle className="w-4 h-4" />
              No sub-module selected. Choose a Human Resource sub-module from the sidebar.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
