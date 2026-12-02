import React from 'react';
import { fmt } from './engine';

type N = number | null;
const W = 640, H = 260, PL = 56, PR = 16, PT = 16, PB = 30;

const niceMax = (vals: N[]) => {
  const m = Math.max(0, ...vals.filter((v): v is number => v !== null && Number.isFinite(v)));
  return m > 0 ? m * 1.15 : 1;
};
const Defs: React.FC = () => (
  <defs>
    <linearGradient id="bteGood" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34d399" /><stop offset="100%" stopColor="#06b6d4" stopOpacity="0.55" /></linearGradient>
    <linearGradient id="bteBad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fb7185" /><stop offset="100%" stopColor="#dc143c" stopOpacity="0.6" /></linearGradient>
    <linearGradient id="bteArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#22d3ee" stopOpacity="0.45" /><stop offset="100%" stopColor="#22d3ee" stopOpacity="0" /></linearGradient>
    <filter id="bteGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
  </defs>
);
const Grid: React.FC<{ max: number }> = ({ max }) => (
  <g className="text-slate-400" fontSize="10">
    {[0, 1, 2, 3, 4].map(i => {
      const y = PT + ((H - PT - PB) * i) / 4;
      return (<g key={i}><line x1={PL} x2={W - PR} y1={y} y2={y} stroke="currentColor" strokeOpacity="0.18" />
        <text x={PL - 6} y={y + 3} textAnchor="end" fill="currentColor">{fmt(max * (1 - i / 4))}</text></g>);
    })}
  </g>
);
const pathOf = (pts: ({ x: number; y: number } | null)[]) => {
  let d = ''; let pen = false;
  pts.forEach(p => { if (!p) { pen = false; return; } d += `${pen ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)} `; pen = true; });
  return d;
};

export const MonthlyChart: React.FC<{ labels: string[]; actual: N[]; baseline: N[] }> = ({ labels, actual, baseline }) => {
  const max = niceMax([...actual, ...baseline]);
  const iw = W - PL - PR, ih = H - PT - PB, slot = iw / labels.length;
  const y = (v: number) => PT + ih - (v / max) * ih;
  const line = baseline.map((v, i) => (v === null ? null : { x: PL + slot * i + slot / 2, y: y(v) }));
  return (
    <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full h-auto" role="img" aria-label="Monthly actual versus baseline">
      <Defs /><Grid max={max} />
      {actual.map((v, i) => {
        if (v === null) return null;
        const bw = slot * 0.55, x = PL + slot * i + (slot - bw) / 2;
        const bad = baseline[i] !== null && v > (baseline[i] as number);
        return (
          <g key={i}>
            <rect x={x} y={y(v)} width={bw} height={Math.max(H - PB - y(v), 0)} rx="3" fill={bad ? 'url(#bteBad)' : 'url(#bteGood)'} filter="url(#bteGlow)" />
            <text x={x + bw / 2} y={Math.max(PT + 9, y(v) - 5)} textAnchor="middle" fontSize="8" fill="#e2e8f0">{fmt(v)}</text>
          </g>
        );
      })}
      <path d={pathOf(line)} fill="none" stroke="#22d3ee" strokeWidth="2" strokeDasharray="5 4" filter="url(#bteGlow)" />
      {line.map((p, i) => p && (
        <g key={`benchmark-${i}`}>
          <circle cx={p.x} cy={p.y} r="2.5" fill="#22d3ee" />
          <text x={p.x} y={Math.max(PT + 9, p.y - 6)} textAnchor="middle" fontSize="8" fill="#a5f3fc">{fmt(baseline[i])}</text>
        </g>
      ))}
      {labels.map((l, i) => <text key={l} x={PL + slot * i + slot / 2} y={H - 10} textAnchor="middle" fontSize="10" className="text-slate-400" fill="currentColor">{l}</text>)}
      <g fontSize="9" fill="#cbd5e1">
        <rect x={PL} y={H - 2} width="8" height="8" rx="2" fill="url(#bteGood)" /><text x={PL + 12} y={H + 5}>Actual</text>
        <line x1={PL + 75} x2={PL + 93} y1={H + 2} y2={H + 2} stroke="#22d3ee" strokeWidth="2" strokeDasharray="4 3" /><text x={PL + 98} y={H + 5}>Baseline benchmark</text>
      </g>
    </svg>
  );
};

export const TrajectoryChart: React.FC<{ years: number[]; target: N[]; actual: N[] }> = ({ years, target, actual }) => {
  const max = niceMax([...target, ...actual]);
  const iw = W - PL - PR, ih = H - PT - PB, slot = iw / Math.max(years.length - 1, 1);
  const px = (i: number) => PL + slot * i;
  const y = (v: number) => PT + ih - (v / max) * ih;
  const tp = target.map((v, i) => (v === null ? null : { x: px(i), y: y(v) }));
  const ap = actual.map((v, i) => (v === null ? null : { x: px(i), y: y(v) }));
  const tPts = tp.filter(Boolean) as { x: number; y: number }[];
  const area = tPts.length > 1 ? `${pathOf(tp)} L${tPts[tPts.length - 1].x},${H - PB} L${tPts[0].x},${H - PB} Z` : '';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Multi-year reduction trajectory">
      <Defs /><Grid max={max} />
      {area && <path d={area} fill="url(#bteArea)" />}
      <path d={pathOf(tp)} fill="none" stroke="#22d3ee" strokeWidth="2" filter="url(#bteGlow)" />
      <path d={pathOf(ap)} fill="none" stroke="#34d399" strokeWidth="2.5" filter="url(#bteGlow)" />
      {ap.map((p, i) => p && <circle key={i} cx={p.x} cy={p.y} r="4" fill="#34d399" filter="url(#bteGlow)" />)}
      {tp.map((p, i) => p && (
        <text key={`target-label-${i}`} x={p.x} y={p.y - 8} textAnchor="middle" fontSize="8" fill="#a5f3fc">{fmt(target[i])}</text>
      ))}
      {ap.map((p, i) => p && (
        <text key={`actual-label-${i}`} x={p.x} y={p.y + 13} textAnchor="middle" fontSize="8" fill="#a7f3d0">{fmt(actual[i])}</text>
      ))}
      {years.map((yr, i) => <text key={yr} x={px(i)} y={H - 10} textAnchor="middle" fontSize="10" className="text-slate-400" fill="currentColor">{yr}</text>)}
      <g fontSize="10" className="text-slate-300" fill="currentColor">
        <circle cx={PL + 8} cy={8} r="4" fill="#22d3ee" /><text x={PL + 16} y={11}>Target path</text>
        <circle cx={PL + 100} cy={8} r="4" fill="#34d399" /><text x={PL + 108} y={11}>Actual</text>
      </g>
    </svg>
  );
};

export const DonutChart: React.FC<{ slices: { label: string; value: number; color: string }[] }> = ({ slices }) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="flex items-center gap-6 flex-wrap justify-center">
      <svg viewBox="0 0 140 140" className="w-40 h-40" role="img" aria-label="Improvement plan status">
        <Defs />
        <circle cx="70" cy="70" r={R} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="16" className="text-slate-400" />
        {total > 0 && slices.filter(s => s.value > 0).map(s => {
          const len = (s.value / total) * C;
          const el = <circle key={s.label} cx="70" cy="70" r={R} fill="none" stroke={s.color} strokeWidth="16" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" filter="url(#bteGlow)" />;
          acc += len; return el;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="22" fontWeight="700" fill="currentColor">{total}</text>
        <text x="70" y="84" textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.7">actions</text>
      </svg>
      <ul className="text-xs space-y-1">
        {slices.map(s => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />
            {s.label} <b>{s.value}</b><span className="text-slate-500">{total ? `${((s.value / total) * 100).toFixed(1)}%` : '0%'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};