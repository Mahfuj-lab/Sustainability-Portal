import React from 'react';
import { FlaskConical, Plus, Trash2, ShieldCheck, AlertTriangle, ListChecks, Globe, ExternalLink } from 'lucide-react';
import type { RegisterProps, BaseRow, BaseMeta, ExportSpec } from './registerShared';
import {
  useRegister, uid, today, daysUntil, normUrl, resolveUnit, inp,
  exportExcel, printRegister, ActionBar, Alerts, Kpi, MetaItem, SelectAllHeader,
} from './registerShared';
import RegulatoryUpdatesWatcher from './RegulatoryUpdatesWatcher';

// ============================================================
// TYPES & CONSTANTS
// ============================================================
type Interval = 'Monthly' | 'Quarterly' | 'Bi-annually' | 'Annually' | 'Upon Release';
type StandardType = 'Buyer Standard' | 'International Regulation';

interface Row extends BaseRow {
  type: StandardType;
  buyer: string;
  name: string;
  published: string;
  version: string;
  authority: string;
  url: string;
  interval: Interval;
  lastReviewed: string;
  responsible: string;
  remarks: string;
}

interface Meta extends BaseMeta {
  responsiblePerson: string;
  lastReviewDate: string;
}

const TITLE = 'Buyer & International RSL / MRSL Monitoring Log';
const INTERVALS: Interval[] = ['Monthly', 'Quarterly', 'Bi-annually', 'Annually', 'Upon Release'];
const INTERVAL_MONTHS: Record<Interval, number> = {
  'Monthly': 1, 'Quarterly': 3, 'Bi-annually': 6, 'Annually': 12, 'Upon Release': 0,
};
const TYPES: StandardType[] = ['Buyer Standard', 'International Regulation'];
const B: StandardType = 'Buyer Standard';
const I: StandardType = 'International Regulation';   // includes global industry standards

// [type, buyer, name, published, version, authority, url, interval]
const MASTER: [StandardType, string, string, string, string, string, string, Interval][] = [
  [I, 'Global / Multi-Brand', 'ZDHC MRSL', '2024-01-01', 'V3.1', 'ZDHC', 'https://mrsl-30.roadmaptozero.com/', 'Quarterly'],
  [I, 'Multi-Brand', 'AFIRM Restricted Substances List', '2025-06-01', 'Version 10.1', 'AFIRM Group', 'https://afirm-group.com/wp-content/uploads/2025/02/2025_AFIRM_RSL_2025_0205b.pdf', 'Annually'],
  [B, 'C&A', 'Chemical Requirements (RSL & MRSL)', '2019-03-01', 'V 03', 'C&A', 'https://www.c-and-a.com/image/upload/v1687181495/corporate/pdf/CandA_RSL_and_MRSL_March_2019_interim_update_29_10_2019.pdf', 'Annually'],
  [B, 'M&S', 'Environmental & Chemical Policy (RSL/MRSL)', '2020-03-01', 'Latest', 'Marks & Spencer', 'https://corporate.marksandspencer.com/sustainability/our-products/responsible-chemicals-management', 'Annually'],
  [B, 'H&M Group', 'H&M Group Chemical Restrictions (Product & Chemical RSL)', '2023-02-01', 'V-5', 'H&M Group', 'https://hmgroup.com/wp-content/uploads/2023/02/HM-Group-chemical-restrictions-textile-products-accessories-footwear-bags-and-belts-2023.pdf', 'Annually'],
  [B, 'NEXT', 'NEXT Restricted Substances List (RSL)', '2025-04-01', 'V5', 'NEXT PLC', 'https://www.nextplc.co.uk/~/media/Files/N/next-plc-v4/documents/2025/rss-master-table-v5-2025-04-22-rsl.pdf', 'Annually'],
  [B, 'Kontoor Brands', 'Kontoor Brands Restricted Substance List', '2023-03-01', '2023', 'Kontoor Brands, Inc.', 'https://www.kontoorbrands.com/sustainability/policies-standards', 'Annually'],
  [B, 'S. Oliver', 'S. Oliver Restricted Substances List', '2025-06-02', '4.7', 'S. Oliver', 'https://assets.ctfassets.net/i3pgqz40redc/pU0iGNV8p9NQxq7KrW94e/2bf4c34738d384220438fc6425a11af6/2.2_Restricted_Substances_List_Website_June_2025.pdf', 'Annually'],
  [B, 'PVH', 'PVH Restricted Substance List', 'Latest', 'Latest', 'PVH Corp.', 'https://www.pvh.com/-/media/Files/pvh/responsibility/PVH-Restricted-Substance-List.pdf', 'Annually'],
  [B, 'Puma', 'Puma Chemical & RSL Standards', '2022', 'Latest', 'Puma', 'https://annual-report.puma.com/2022/en/sustainability/chemicals/index.html', 'Annually'],
  [B, 'Varner', 'Varner Chemical Requirements & RSL', 'Latest', 'Latest', 'Varner', 'https://varner.com/globalassets/sustainability/policies-and-statements/varner-restricted-substances-list.pdf', 'Annually'],
  [I, 'Multi-Brand', 'AAFA Restricted Substance List', '2025-02-06', 'V25', 'AAFA', 'https://www.aafaglobal.org/AAFA/Solutions_Pages/Restricted_Substance_List.aspx', 'Bi-annually'],
  [I, 'Global Standard', 'OEKO-TEX Standard 100 RSL', '2025-09-12', 'V4', 'OEKO-TEX', 'https://www.oeko-tex.com/en/our-standards/oeko-tex-standard-100', 'Annually'],
  [I, 'EU Regulation', 'EU REACH Candidate List (SVHC)', '2025-09-01', 'Latest', 'ECHA / EU REACH', 'https://echa.europa.eu/candidate-list-table', 'Bi-annually'],
  [I, 'Global Standard', 'Global Recycled Standard (GRS)', '2019-11-21', '4.2', 'Textile Exchange', 'https://textileexchange.org/app/uploads/2021/02/GRS-v4.2-Implementation-Manual.pdf', 'Upon Release'],
  [I, 'Global Standard', 'bluesign Restricted Substances List (RSL)', '2025-07-01', 'V16.0', 'bluesign', 'https://cms.bluesign.com/wp-content/uploads/2025/10/RSL-v16.0.pdf', 'Annually'],
];

const blankRow = (): Row => ({
  id: uid(), selected: true, type: B, buyer: '', name: '', published: '', version: '', authority: '', url: '',
  interval: 'Annually', lastReviewed: '', responsible: '', remarks: '',
});
const defaultRows = (): Row[] =>
  MASTER.map(([type, buyer, name, published, version, authority, url, interval], i) => ({
    ...blankRow(), id: `rsl_${i + 1}`, type, buyer, name, published, version, authority, url, interval,
  }));
const DEFAULT_META: Meta = { address: '', lastUpdated: '', responsiblePerson: '', lastReviewDate: '' };

// ---------- Review status ----------
/** Adds calendar months, clamping to month end (31 Jan + 1 month = 28/29 Feb). */
const addMonths = (iso: string, months: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
};

const review = (r: Row): { due: boolean; nextDue: string; text: string } => {
  const since = daysUntil(r.lastReviewed);
  // Blank or future-dated reviews do not count as reviewed.
  if (since === null || since > 0) return { due: true, nextDue: '', text: since === null ? 'Review Due (not reviewed)' : 'Review Due (future date)' };
  const months = INTERVAL_MONTHS[r.interval] ?? 12;
  if (!months) return { due: false, nextDue: '', text: 'Up-to-Date (check on release)' };
  const nextDue = addMonths(r.lastReviewed, months);
  const due = (daysUntil(nextDue) as number) <= 0;
  return { due, nextDue, text: `${due ? 'Review Due' : 'Up-to-Date'} (${due ? 'since' : 'next'} ${nextDue})` };
};

const countRows = (rows: Row[]) => {
  const due = rows.filter(r => review(r).due).length;
  const buyer = rows.filter(r => r.type === B).length;
  return { total: rows.length, due, ok: rows.length - due, buyer, intl: rows.length - buyer };
};

// ============================================================
// COMPONENT
// ============================================================
const MrslRegister: React.FC<RegisterProps> = ({
  selectedUnit, unitFullName, selectedYear, userRole, restGet, restSet, UNIT_DIRECTORY, logoSrc,
}) => {
  const isViewer = userRole === 'viewer';
  const reg = useRegister<Row, Meta>({
    unit: selectedUnit, year: selectedYear, moduleId: 'mrsl_rsl_register', readOnly: isViewer,
    restGet, restSet, defaultRows, blankRow, defaultMeta: DEFAULT_META,
  });
  const { rows, meta, ready } = reg;
  const locked = isViewer || !ready;
  const [popupMsg, setPopupMsg] = React.useState('');

  const unit = resolveUnit(UNIT_DIRECTORY, selectedUnit, unitFullName);
  const address = meta.address || unit.address;
  const picked = rows.filter(r => r.selected);
  const kpi = countRows(rows);

  const buildExport = (): ExportSpec => {
    const c = countRows(picked);
    return {
      title: TITLE,
      unitName: unit.name,
      address,
      info: [
        `Unit: ${selectedUnit}`, `Responsible Person: ${meta.responsiblePerson || '—'}`,
        `Last Review Date: ${meta.lastReviewDate || '—'}`, `Status as on: ${today()}`,
      ],
      summary: `Total ${c.total} | Up-to-Date ${c.ok} | Review Due ${c.due} | Buyer Standards ${c.buyer} | International Regulations ${c.intl}`,
      heads: [
        { label: 'SL No.', width: '3%' }, { label: 'Buyer / Brand Name & Onboard Year', width: '9%' },
        { label: 'Name of the RSL / MRSL', width: '13%' }, { label: 'Published / Effective Date', width: '7%' },
        { label: 'Version', width: '6%' }, { label: 'Authority / Brand', width: '8%' },
        { label: 'Monitoring Tool / Official Link', width: '18%' }, { label: 'Monitoring Interval', width: '7%' },
        { label: 'Last Updated / Reviewed', width: '7%' }, { label: 'Review Status', width: '8%' },
        { label: 'Responsible Person', width: '7%' }, { label: 'Reference / Remarks', width: '7%' },
      ],
      rows: picked.map((r, i) => {
        const v = review(r);
        return [
          { text: String(i + 1), center: true }, { text: r.buyer }, { text: r.name }, { text: r.published },
          { text: r.version }, { text: r.authority }, { text: r.url, href: normUrl(r.url) || undefined },
          { text: r.interval }, { text: r.lastReviewed },
          { text: v.text, bg: v.due ? '#fef3c7' : '#dcfce7' },
          { text: r.responsible }, { text: r.remarks },
        ];
      }),
      fileName: `MRSL_RSL_Monitoring_${selectedUnit}_${today()}`,
      pageSize: 'A3',
      logoSrc,
    };
  };

  const onPrint = () => setPopupMsg(printRegister(buildExport()) ? '' : 'Please allow pop-ups for this site, then click Print / PDF again.');

  const actions = (
    <ActionBar status={reg.status} readOnly={isViewer} ready={ready} selectedCount={picked.length} totalCount={rows.length}
      onSave={reg.saveNow} onPrint={onPrint} onExcel={() => exportExcel(buildExport())} />
  );

  const text = (r: Row, field: 'buyer' | 'name' | 'published' | 'version' | 'authority' | 'responsible' | 'remarks', placeholder = '', extra = '') => (
    <input disabled={locked} value={r[field]} placeholder={placeholder} title={r[field]}
      onChange={e => reg.updateRow(r.id, { [field]: e.target.value } as Partial<Row>)} className={`${inp} ${extra}`} />
  );

  return (
    <div className="space-y-4">
      {/* HEADER & CONTROL BAR */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 mb-1 uppercase tracking-wide">
              <FlaskConical size={14} /> License &amp; Permit &bull; Chemical Compliance
            </div>
            <h2 className="text-lg font-bold text-gray-800 leading-snug">{TITLE}</h2>
            <p className="text-sm text-gray-700 font-semibold mt-1">{unit.name} ({selectedUnit})</p>
            {unit.address && !meta.address && <p className="text-xs text-gray-500">{unit.address}</p>}
          </div>
          <div className="lg:self-start">{actions}</div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-gray-100">
          <MetaItem label="Unit Address (shown on Print / Excel)" className="md:col-span-2">
            <input disabled={locked} value={address} placeholder="Type the factory address"
              onChange={e => reg.updateMeta({ address: e.target.value })} className={inp} />
          </MetaItem>
          <MetaItem label="Responsible Person">
            <input disabled={locked} value={meta.responsiblePerson} placeholder="Name / designation"
              onChange={e => reg.updateMeta({ responsiblePerson: e.target.value })} className={inp} />
          </MetaItem>
          <MetaItem label="Last Review Date">
            <input type="date" disabled={locked} value={meta.lastReviewDate}
              onChange={e => reg.updateMeta({ lastReviewDate: e.target.value })} className={inp} />
          </MetaItem>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Total Standards Monitored" value={kpi.total} icon={<ListChecks size={26} />} cls="bg-slate-50 border-slate-200 text-slate-700" />
          <Kpi label="Up-to-Date" value={kpi.ok} icon={<ShieldCheck size={26} />} cls="bg-green-50 border-green-200 text-green-700" />
          <Kpi label="Review Due" value={kpi.due} icon={<AlertTriangle size={26} />} cls="bg-amber-50 border-amber-200 text-amber-700" />
          <Kpi label="Buyer vs. International" value={<>{kpi.buyer} <span className="text-sm font-bold opacity-60">vs</span> {kpi.intl}</>}
            icon={<Globe size={26} />} cls="bg-sky-50 border-sky-200 text-sky-700" />
        </div>
      </div>

      <Alerts status={reg.status} notice={reg.notice} extra={popupMsg} onReload={reg.reload} onOverwrite={reg.overwriteCloud} />
      <RegulatoryUpdatesWatcher restGet={restGet} restSet={restSet} />

      {/* LOG TABLE */}
      {ready && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-emerald-700 text-white text-[11px] uppercase tracking-wide">
                <tr>
                  <SelectAllHeader selected={picked.length} total={rows.length} disabled={!ready} onChange={reg.toggleAll} />
                  <th className="px-2 py-3 w-10 text-center">SL No.</th>
                  <th className="px-2 py-3 min-w-[190px]">Buyer / Brand Name &amp; Onboard Year</th>
                  <th className="px-2 py-3 min-w-[250px]">Name of the RSL / MRSL</th>
                  <th className="px-2 py-3 min-w-[130px]">Published / Effective Date</th>
                  <th className="px-2 py-3 min-w-[110px]">Version</th>
                  <th className="px-2 py-3 min-w-[150px]">Authority / Brand</th>
                  <th className="px-2 py-3 min-w-[260px]">Monitoring Tool / Official Link</th>
                  <th className="px-2 py-3 min-w-[130px]">Monitoring Interval</th>
                  <th className="px-2 py-3 min-w-[150px]">Last Updated / Reviewed Date</th>
                  <th className="px-2 py-3 min-w-[150px]">Responsible Person</th>
                  <th className="px-2 py-3 min-w-[170px]">Reference / Remarks</th>
                  {!isViewer && <th className="px-2 py-3 w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r, i) => {
                  const v = review(r);
                  return (
                    <tr key={r.id} className={`align-top ${r.selected ? 'hover:bg-gray-50/60' : 'bg-gray-50'}`}>
                      <td className="px-2 py-2.5 text-center">
                        <input type="checkbox" aria-label={`Include row ${i + 1} in print and export`} checked={r.selected}
                          onChange={e => reg.toggleRow(r.id, e.target.checked)} className="h-4 w-4 accent-emerald-600 cursor-pointer" />
                      </td>
                      <td className="px-2 py-2.5 text-center text-gray-500 font-semibold text-xs">{i + 1}</td>
                      <td className="px-2 py-2 space-y-1">
                        {text(r, 'buyer', 'e.g. NEXT (2020)', 'font-semibold')}
                        <select aria-label="Standard type" disabled={locked} value={r.type}
                          onChange={e => reg.updateRow(r.id, { type: e.target.value as StandardType })} className={`${inp} !text-[10px] text-gray-500`}>
                          {TYPES.map(t => <option key={t}>{t}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-2">{text(r, 'name', 'RSL / MRSL name')}</td>
                      <td className="px-2 py-2">{text(r, 'published', 'YYYY-MM-DD / Latest')}</td>
                      <td className="px-2 py-2">{text(r, 'version', 'e.g. V3.1')}</td>
                      <td className="px-2 py-2">{text(r, 'authority')}</td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1">
                          {r.url.trim() ? (
                            <a href={normUrl(r.url)} target="_blank" rel="noopener noreferrer" title="Open official link" aria-label="Open official link"
                              className="shrink-0 p-1 rounded text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200">
                              <ExternalLink size={13} />
                            </a>
                          ) : <span className="shrink-0 p-1 text-gray-300"><ExternalLink size={13} /></span>}
                          <input disabled={locked} value={r.url} placeholder="https://" title={r.url}
                            onChange={e => reg.updateRow(r.id, { url: e.target.value })} className={inp} />
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <select aria-label="Monitoring interval" disabled={locked} value={r.interval}
                          onChange={e => reg.updateRow(r.id, { interval: e.target.value as Interval })} className={inp}>
                          {INTERVALS.map(x => <option key={x}>{x}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input type="date" disabled={locked} value={r.lastReviewed} max={today()}
                          onChange={e => reg.updateRow(r.id, { lastReviewed: e.target.value })} className={inp} />
                        <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${v.due ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}>{v.text}</span>
                      </td>
                      <td className="px-2 py-2">{text(r, 'responsible', meta.responsiblePerson)}</td>
                      <td className="px-2 py-2">{text(r, 'remarks')}</td>
                      {!isViewer && (
                        <td className="px-2 py-2">
                          <button type="button" title="Delete row" aria-label={`Delete row ${i + 1}`}
                            onClick={() => { if (window.confirm(`Delete "${r.name || 'this row'}"?`)) reg.deleteRow(r.id); }}
                            className="p-1 text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-4 border-t border-gray-200 bg-gray-50/60 flex flex-wrap items-center justify-between gap-3">
            {!isViewer ? (
              <button type="button" onClick={reg.addRow} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-emerald-700 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg">
                <Plus size={16} /> Add New RSL / MRSL Standard
              </button>
            ) : <span />}
            {actions}
          </div>
        </div>
      )}
    </div>
  );
};

/** Remounts per unit so one unit's data can never be saved under another. */
const MrslRslMonitoring: React.FC<RegisterProps> = props => <MrslRegister key={props.selectedUnit} {...props} />;

export default MrslRslMonitoring;