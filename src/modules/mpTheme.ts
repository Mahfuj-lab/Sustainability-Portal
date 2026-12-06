// Midnight Pro (Dark) design tokens shared by the Human Resource and Welfare & Counselling workspaces.
// Dark: #0b1120 canvas, #131c2e / #1e293b glass cards, border-slate-700/60, slate-100 headings, slate-400 labels, emerald-500 actions.
// Light: the equivalent slate/white surfaces so the modules stay readable on every other portal theme.
export interface MpTheme {
  /** Page canvas that wraps a whole workspace (includes .mp-native so the Midnight blanket remaps are neutralised). */
  canvas: string;
  card: string;
  cardHead: string;
  heading: string;
  sub: string;
  muted: string;
  iconBox: string;
  chip: string;
  chipAccent: string;
  tabBar: string;
  tab: string;
  tabActive: string;
  tableWrap: string;
  tableHead: string;
  tableDivide: string;
  rowHover: string;
  cellLabel: string;
  cellMuted: string;
  cellStrong: string;
  cellAccent: string;
  footRow: string;
  kpiCard: string;
  kpiLabel: string;
  kpiValue: string;
  kpiSub: string;
  kpiIcon: string;
  kpiTrack: string;
  empty: string;
  emptyIcon: string;
  dashed: string;
  badgeLive: string;
}

const DARK: MpTheme = {
  canvas: 'mp-native w-full rounded-3xl border border-slate-700/60 bg-[#0b1120] p-4 text-slate-100 shadow-2xl sm:p-6',
  card: 'rounded-2xl border border-slate-700/60 bg-[#131c2e] shadow-xl',
  cardHead: 'border-b border-slate-700/60',
  heading: 'text-slate-100',
  sub: 'text-slate-400',
  muted: 'text-slate-500',
  iconBox: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30',
  chip: 'border-slate-700/60 bg-[#1e293b] text-slate-300',
  chipAccent: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  tabBar: 'border-slate-700/60 bg-[#131c2e]',
  tab: 'text-slate-300 hover:bg-[#1e293b] hover:text-slate-100',
  tabActive: 'bg-emerald-500 text-white shadow-[0_0_18px_-4px_rgba(16,185,129,.9)]',
  tableWrap: 'rounded-xl border border-slate-700/60 bg-[#131c2e]',
  tableHead: 'mp-thead bg-[#1e293b] text-slate-300',
  tableDivide: 'divide-y divide-slate-700/60',
  rowHover: 'hover:bg-[#1e293b]/60',
  cellLabel: 'text-slate-200',
  cellMuted: 'text-slate-400',
  cellStrong: 'text-slate-100',
  cellAccent: 'text-emerald-300',
  footRow: 'mp-tfoot bg-[#1e293b]',
  kpiCard: 'border-slate-700/60 bg-[#131c2e]',
  kpiLabel: 'text-slate-400',
  kpiValue: 'text-slate-100',
  kpiSub: 'text-slate-500',
  kpiIcon: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30',
  kpiTrack: 'bg-[#1e293b]',
  empty: 'text-slate-400',
  emptyIcon: 'text-slate-600',
  dashed: 'border-slate-700/60 bg-[#0f172a]/60',
  badgeLive: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
};

const LIGHT: MpTheme = {
  canvas: 'mp-native mp-light w-full rounded-3xl border border-slate-200 bg-slate-50 p-4 text-slate-800 shadow-sm sm:p-6',
  card: 'rounded-2xl border border-slate-200 bg-white shadow-sm',
  cardHead: 'border-b border-slate-200',
  heading: 'text-slate-900',
  sub: 'text-slate-500',
  muted: 'text-slate-400',
  iconBox: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  chip: 'border-slate-200 bg-white text-slate-600',
  chipAccent: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  tabBar: 'border-slate-200 bg-white',
  tab: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  tabActive: 'bg-emerald-500 text-white shadow-[0_6px_16px_-6px_rgba(16,185,129,.8)]',
  tableWrap: 'rounded-xl border border-slate-200 bg-white',
  tableHead: 'bg-slate-100 text-slate-600',
  tableDivide: 'divide-y divide-slate-200',
  rowHover: 'hover:bg-slate-50',
  cellLabel: 'text-slate-700',
  cellMuted: 'text-slate-500',
  cellStrong: 'text-slate-900',
  cellAccent: 'text-emerald-700',
  footRow: 'bg-slate-100',
  kpiCard: 'border-slate-200 bg-white',
  kpiLabel: 'text-slate-500',
  kpiValue: 'text-slate-900',
  kpiSub: 'text-slate-400',
  kpiIcon: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  kpiTrack: 'bg-slate-200',
  empty: 'text-slate-500',
  emptyIcon: 'text-slate-300',
  dashed: 'border-slate-300 bg-slate-50',
  badgeLive: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

export const mpTheme = (dark: boolean): MpTheme => (dark ? DARK : LIGHT);
