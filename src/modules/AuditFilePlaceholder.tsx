import React from 'react';
import { ClipboardList, Layers3 } from 'lucide-react';

const AuditFilePlaceholder: React.FC = () => (
  <section className="relative min-h-[420px] overflow-hidden rounded-3xl border border-slate-700/70 bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-6 text-white shadow-2xl sm:p-10">
    <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" />
    <div className="relative flex min-h-[350px] flex-col items-center justify-center text-center">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-300/30 bg-emerald-400/10 text-emerald-200 shadow-lg">
        <ClipboardList size={30} />
      </div>
      <p className="mb-2 inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-emerald-200">
        <Layers3 size={12} /> Executive Workspace
      </p>
      <h2 className="max-w-2xl text-2xl font-extrabold tracking-tight sm:text-3xl">Audit File &amp; CAP Command Center — Ready for Module Integration</h2>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300">The integration frame is ready for the full audit and corrective-action dashboard.</p>
    </div>
  </section>
);

export default AuditFilePlaceholder;
