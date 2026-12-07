import React, { useEffect, useMemo, useState } from 'react';
import { mpTheme } from './mpTheme';
import type { MpTheme } from './mpTheme';
import {
  Building2,
  Calendar,
  ClipboardList,
  HeartHandshake,
  MessageSquareHeart,
  Baby,
  Scale,
  Sparkles,
  ShieldCheck,
  Activity,
  CheckCircle2,
  Clock,
  Users,
  AlertCircle,
  HeartPulse,
  Gift,
} from 'lucide-react';

export interface WelfareCounsellingProps {
  /** wc_counselling | wc_maternity | wc_grievance | wc_injury_register | wc_benefit | wc_others */
  activeSubModule: string;
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole?: string;
  /** Midnight Pro (Dark) theme active. Other themes get the light skin. */
  isDark?: boolean;
  /** Sidebar navigation hook so the in-page tabs and the sidebar stay in sync. */
  onSelectSubModule?: (id: string) => void;
  /** Per sub-module visibility (same permission model as Human Resource). Missing ids are treated as visible. */
  subModuleAccess?: Record<string, boolean>;
}

interface Kpi {
  label: string;
  value: string;
  sub: string;
  icon: React.ElementType;
}

interface TabDef {
  id: string;
  label: string;
  icon: React.ElementType;
  description: string;
  kpis: Kpi[];
  setup: string[];
}

const TABS: TabDef[] = [
  {
    id: 'wc_counselling',
    label: 'Counselling',
    icon: MessageSquareHeart,
    description: 'Worker counselling sessions, follow-ups and outcomes.',
    kpis: [
      { label: 'Total Cases', value: '0', sub: 'All counselling cases', icon: ClipboardList },
      { label: 'Sessions This Month', value: '0', sub: 'Held in the current month', icon: Activity },
      { label: 'Follow-ups Due', value: '0', sub: 'Scheduled for the next 7 days', icon: Clock },
      { label: 'Resolved (YTD)', value: '0', sub: 'Closed with outcome recorded', icon: CheckCircle2 },
    ],
    setup: ['Case register (worker, section, issue category)', 'Session log with counsellor notes', 'Follow-up reminders and closure status'],
  },
  {
    id: 'wc_maternity',
    label: 'Maternity',
    icon: Baby,
    description: 'Maternity leave, benefits and return-to-work tracking.',
    kpis: [
      { label: 'On Maternity Leave', value: '0', sub: 'Currently on leave', icon: Users },
      { label: 'Expected Deliveries', value: '0', sub: 'Next 90 days', icon: Calendar },
      { label: 'Benefits Processed', value: '0', sub: 'Paid this year', icon: CheckCircle2 },
      { label: 'Returned to Work', value: '0', sub: 'Resumed after leave (YTD)', icon: Activity },
    ],
    setup: ['Maternity register (EDD, leave start / end)', 'Benefit payment schedule and status', 'Return-to-work and nursing-room tracking'],
  },
  {
    id: 'wc_grievance',
    label: 'Grievance',
    icon: Scale,
    description: 'Worker grievance intake, investigation and resolution.',
    kpis: [
      { label: 'Open Grievances', value: '0', sub: 'Awaiting resolution', icon: AlertCircle },
      { label: 'Resolved (YTD)', value: '0', sub: 'Closed this year', icon: CheckCircle2 },
      { label: 'Avg. Resolution Time', value: '0 d', sub: 'Days from intake to closure', icon: Clock },
      { label: 'Escalated', value: '0', sub: 'Moved to higher committee', icon: ShieldCheck },
    ],
    setup: ['Grievance box / hotline intake log', 'Investigation steps and committee decisions', 'Resolution timeline and worker feedback'],
  },
  {
    id: 'wc_injury_register',
    label: 'Injury Register',
    icon: HeartPulse,
    description: 'Workplace injury and first-aid incident register with follow-up tracking.',
    kpis: [
      { label: 'Injuries (YTD)', value: '0', sub: 'Recorded this year', icon: HeartPulse },
      { label: 'Lost-Time Cases', value: '0', sub: 'Resulting in lost workdays', icon: Clock },
      { label: 'First-Aid Cases', value: '0', sub: 'Treated on site', icon: ShieldCheck },
      { label: 'Under Follow-up', value: '0', sub: 'Open recovery cases', icon: Activity },
    ],
    setup: ['Injury register (worker, section, date, nature of injury)', 'Root-cause and corrective action log', 'Treatment, compensation and return-to-work status'],
  },
  {
    id: 'wc_benefit',
    label: 'Benefit',
    icon: Gift,
    description: 'Worker benefits, allowances and welfare entitlements.',
    kpis: [
      { label: 'Benefit Types', value: '0', sub: 'Active benefit schemes', icon: Gift },
      { label: 'Beneficiaries', value: '0', sub: 'Workers receiving benefits', icon: Users },
      { label: 'Disbursed (YTD)', value: '0', sub: 'Benefits paid this year', icon: CheckCircle2 },
      { label: 'Pending Claims', value: '0', sub: 'Awaiting approval', icon: Clock },
    ],
    setup: ['Benefit scheme catalogue and eligibility rules', 'Claim intake and approval workflow', 'Disbursement tracking and reporting'],
  },
  {
    id: 'wc_others',
    label: 'Others',
    icon: Sparkles,
    description: 'Other welfare programmes and employee support activities.',
    kpis: [
      { label: 'Welfare Activities', value: '0', sub: 'Programmes this year', icon: Sparkles },
      { label: 'Beneficiaries', value: '0', sub: 'Workers reached', icon: Users },
      { label: 'Budget Utilised', value: '0%', sub: 'Against annual welfare budget', icon: Activity },
      { label: 'Pending Requests', value: '0', sub: 'Awaiting approval', icon: Clock },
    ],
    setup: ['Welfare programme calendar', 'Beneficiary and budget tracking', 'Request and approval workflow'],
  },
];

function KpiCard({ kpi, t }: { kpi: Kpi; t: MpTheme }): React.ReactNode {
  const Icon = kpi.icon;
  return (
    <div className={`relative overflow-hidden rounded-2xl border p-4 ${t.kpiCard}`}>
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-emerald-500/15 blur-3xl" />
      <div className="relative flex items-start justify-between gap-2">
        <p className={`text-[10px] font-bold uppercase tracking-[0.14em] ${t.kpiLabel}`}>{kpi.label}</p>
        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${t.kpiIcon}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className={`relative mt-2 text-2xl font-extrabold tabular-nums tracking-tight ${t.kpiValue}`}>{kpi.value}</p>
      <p className={`relative mt-0.5 text-[11px] font-medium ${t.kpiSub}`}>{kpi.sub}</p>
      <div className={`relative mt-3 h-1.5 overflow-hidden rounded-full ${t.kpiTrack}`}>
        <div className="h-full w-0 rounded-full bg-emerald-500" />
      </div>
    </div>
  );
}

export default function WelfareCounselling({
  activeSubModule,
  selectedUnit,
  unitFullName,
  selectedYear,
  userRole,
  isDark = false,
  onSelectSubModule,
  subModuleAccess,
}: WelfareCounsellingProps) {
  const t = useMemo<MpTheme>(() => mpTheme(isDark), [isDark]);
  const tabs = useMemo(() => TABS.filter((tab) => subModuleAccess?.[tab.id] !== false), [subModuleAccess]);
  const [localTab, setLocalTab] = useState<string>(activeSubModule);
  useEffect(() => { setLocalTab(activeSubModule); }, [activeSubModule]);

  const active = tabs.find((tab) => tab.id === localTab) || tabs[0];
  const displayUnit = unitFullName || selectedUnit || '—';
  const displayYear = selectedYear || '—';

  const selectTab = (id: string) => {
    setLocalTab(id);
    onSelectSubModule?.(id);
  };

  if (!active) {
    return (
      <div className={t.canvas}>
        <div className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${isDark ? 'border-amber-400/40 bg-amber-500/10 text-amber-200' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
          <AlertCircle className="h-4 w-4" />
          You do not have access to any Welfare &amp; Counselling sub-module.
        </div>
      </div>
    );
  }

  const ActiveIcon = active.icon;

  return (
    <div className={t.canvas}>
      <div className="mb-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${t.iconBox}`}>
            <HeartHandshake className="h-5 w-5" />
          </div>
          <div>
            <h1 className={`text-2xl font-bold ${t.heading}`}>Welfare &amp; Counselling</h1>
            <p className={`mt-0.5 text-sm ${t.sub}`}>{active.description}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${t.chipAccent}`}>
            <Building2 className="h-3.5 w-3.5" />
            {displayUnit}
            {selectedUnit && unitFullName && selectedUnit !== unitFullName && (
              <span className={t.muted}>({selectedUnit})</span>
            )}
          </span>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${t.chip}`}>
            <Calendar className="h-3.5 w-3.5" />
            Year: {displayYear}
          </span>
          {userRole && (
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${t.chip}`}>
              <ShieldCheck className="h-3.5 w-3.5" />
              {userRole}
            </span>
          )}
        </div>
      </div>

      <div role="tablist" aria-label="Welfare & Counselling sub-modules" className={`mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-2xl border p-1 ${t.tabBar}`}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const selected = tab.id === active.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${selected ? t.tabActive : t.tab}`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {active.kpis.map((kpi) => (
          <KpiCard key={kpi.label} kpi={kpi} t={t} />
        ))}
      </div>

      <div className={`w-full ${t.card}`}>
        <div className={`flex items-center justify-between px-4 py-3 ${t.cardHead}`}>
          <h2 className={`flex items-center gap-2 text-sm font-semibold ${t.heading}`}>
            <ActiveIcon className={`h-4 w-4 ${t.cellAccent}`} />
            {active.label} Workspace
          </h2>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${t.badgeLive}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Ready to configure
          </span>
        </div>
        <div className="p-4">
          <div className={`flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center ${t.dashed}`}>
            <span className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl ${t.iconBox}`}>
              <ActiveIcon className="h-7 w-7" />
            </span>
            <h3 className={`text-base font-bold ${t.heading}`}>{active.label} — Ready to configure</h3>
            <p className={`max-w-md text-xs ${t.sub}`}>
              This workspace is set up for {displayUnit}. Define the data fields and entry forms when you are ready to start recording.
            </p>
            <ul className={`mt-1 space-y-1 text-left text-xs ${t.cellMuted}`}>
              {active.setup.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${t.cellAccent}`} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
