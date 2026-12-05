import React from 'react';
import { FileCheck, Plus, Trash2, ShieldCheck, AlertTriangle, XCircle, ListChecks } from 'lucide-react';
import type { RegisterProps, BaseRow, BaseMeta, ExportSpec, CertificateAttachment } from './registerShared';
import {
  CertificateUploadControl, useRegister, uid, today, daysUntil, resolveUnit, inp,
  exportExcel, printRegister, ActionBar, Alerts, Kpi, MetaItem, SelectAllHeader,
} from './registerShared';
import RegulatoryUpdatesWatcher from './RegulatoryUpdatesWatcher';

// ============================================================
// TYPES & CONSTANTS
// ============================================================
type Status = 'Compliant' | 'Expiring Soon' | 'Non-Compliant / Expired' | 'N/A';

interface Row extends BaseRow {
  name: string;
  authority: string;
  issueDate: string;
  validUpTo: string;
  permanent: boolean;
  statusOverride: '' | Status;
  refNo: string;
  certificate?: CertificateAttachment | null;
  remarks: string;
}

const TITLE = 'Factory License & Statutory Permit Tracking Register';
const EXPIRY_WARNING_DAYS = 45;
const STATUSES: Status[] = ['Compliant', 'Expiring Soon', 'Non-Compliant / Expired', 'N/A'];

const AUTHORITIES = [
  'RJSC', 'DNCC', 'DSCC', 'City Corporation / Union Parishad', 'DIFE', 'FSCD', 'DoE', 'Boiler Office',
  'Customs Bond Commissionerate', 'EPB', 'CCI&E', 'NBR', 'Chief Electrical Inspector', 'BERC', 'WASA / WARPO',
  'BGMEA / BKMEA', 'Electrical Licensing Board', 'RSC', 'DPHE / Accredited Lab', 'Cascale / Worldly', 'OEKO-TEX',
];

// [license name, default issuing authority]. Please confirm authorities for each unit.
const MASTER: [string, string][] = [
  ['Incorporation Certificate', 'RJSC'],
  ['Trade License', 'City Corporation / Union Parishad'],
  ['Factory License', 'DIFE'],
  ['Fire License', 'FSCD'],
  ['Environmental Clearance Certificate (ECC)', 'DoE'],
  ['ECC for Captive Power / Generator', 'DoE'],
  ['EPB (Export Promotion Bureau)', 'EPB'],
  ['ERC (Export Registration Certificate)', 'CCI&E'],
  ['IRC (Import Registration Certificate)', 'CCI&E'],
  ['Customs Bond License', 'Customs Bond Commissionerate'],
  ['Sub-Station Permission', 'Chief Electrical Inspector'],
  ['BERC License / Waiver for Generator', 'BERC'],
  ['Income Tax Certificate (TIN)', 'NBR'],
  ['VAT / BIN Certificate', 'NBR'],
  ['BGMEA / BKMEA Membership Certificate', 'BGMEA / BKMEA'],
  ['BGMEA Group Insurance Certificate', 'BGMEA / BKMEA'],
  ['Boiler Certificate', 'Boiler Office'],
  ['Boiler Operator Certificate', 'Boiler Office'],
  ['Canteen Hygiene Certificate', 'Health Authority'],
  ['Working Hour Approval (DIFE)', 'DIFE'],
  ['Festival Holiday List Approval', 'DIFE'],
  ['Drinking Water Test Report', 'DPHE / Accredited Lab'],
  ['Medical Agreement (Hospital / Clinic)', 'Hospital / Clinic'],
  ['Hazardous / Chemical & Machine Oil Wastage Agreement', 'DoE Approved Vendor'],
  ['Solid Wastage Handover Agreement', 'Approved Vendor'],
  ['PC (Participation Committee) Approval from DIFE', 'DIFE'],
  ['WASA / Ground Water Extraction Permit', 'WASA / WARPO'],
  ['Pest Control Certificate', 'Pest Control Vendor'],
  ['RSC / ACCORD Structural, Fire & Electrical Letter', 'RSC'],
  ['Electrician License (ABC)', 'Electrical Licensing Board'],
  ['Machine Layout Plan Approval', 'DIFE'],
  ['Higg FEM Verification Certificate', 'Cascale / Worldly'],
  ['OEKO-TEX Standard 100 Certificate', 'OEKO-TEX'],
];

const blankRow = (): Row => ({
  id: uid(), selected: true, name: '', authority: '', issueDate: '', validUpTo: '',
  permanent: false, statusOverride: '', refNo: '', certificate: null, remarks: '',
});
const defaultRows = (): Row[] =>
  MASTER.map(([name, authority], i) => ({ ...blankRow(), id: `lic_${i + 1}`, name, authority }));
const DEFAULT_META: BaseMeta = { address: '', lastUpdated: '' };

// ---------- Auto calculations ----------
/** '' = no validity date entered yet. */
const autoStatus = (r: Row): '' | Status => {
  if (r.permanent) return 'Compliant';
  const d = daysUntil(r.validUpTo);
  if (d === null) return '';
  if (d < 0) return 'Non-Compliant / Expired';
  return d <= EXPIRY_WARNING_DAYS ? 'Expiring Soon' : 'Compliant';
};
const effStatus = (r: Row) => r.statusOverride || autoStatus(r);

const daysText = (r: Row) => {
  if (r.permanent) return 'N/A (Permanent)';
  const d = daysUntil(r.validUpTo);
  if (d === null) return '';
  if (d < 0) return `Expired ${-d} day${d === -1 ? '' : 's'} ago`;
  if (d === 0) return 'Expires today';
  return `${d} day${d === 1 ? '' : 's'} remaining`;
};

const STATUS_CLS: Record<string, string> = {
  'Compliant': 'bg-green-100 text-green-800 border-green-300',
  'Expiring Soon': 'bg-yellow-100 text-yellow-800 border-yellow-300',
  'Non-Compliant / Expired': 'bg-red-100 text-red-800 border-red-300',
  'N/A': 'bg-gray-100 text-gray-600 border-gray-300',
  '': 'bg-white text-gray-500 border-gray-300',
};
const STATUS_BG: Record<string, string> = {
  'Compliant': '#dcfce7', 'Expiring Soon': '#fef08a', 'Non-Compliant / Expired': '#fee2e2', 'N/A': '#f3f4f6',
};

const fmtDate = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso || '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${m[3]}-${months[+m[2] - 1]}-${m[1]}`;
};

const countStatuses = (rows: Row[]) => {
  const c = { total: rows.length, ok: 0, warn: 0, bad: 0, na: 0, pending: 0 };
  rows.forEach(r => {
    const s = effStatus(r);
    if (s === 'Compliant') c.ok++;
    else if (s === 'Expiring Soon') c.warn++;
    else if (s === 'Non-Compliant / Expired') c.bad++;
    else if (s === 'N/A') c.na++;
    else c.pending++;
  });
  return c;
};

// ============================================================
// COMPONENT
// ============================================================
const LicenseRegister: React.FC<RegisterProps> = ({
  selectedUnit, unitFullName, selectedYear, userRole, restGet, restSet, UNIT_DIRECTORY, logoSrc,
}) => {
  const isViewer = userRole === 'viewer';
  const reg = useRegister<Row, BaseMeta>({
    unit: selectedUnit, year: selectedYear, moduleId: 'license_permit_register', readOnly: isViewer,
    restGet, restSet, defaultRows, blankRow, defaultMeta: DEFAULT_META,
  });
  const { rows, meta, ready } = reg;
  const locked = isViewer || !ready;
  const [popupMsg, setPopupMsg] = React.useState('');

  const unit = resolveUnit(UNIT_DIRECTORY, selectedUnit, unitFullName);
  const address = meta.address || unit.address;
  const picked = rows.filter(r => r.selected);
  const kpi = countStatuses(rows);

  const buildExport = (): ExportSpec => {
    const c = countStatuses(picked);
    return {
      title: TITLE,
      unitName: unit.name,
      address,
      info: [`Unit: ${selectedUnit}`, `Last Updated: ${fmtDate(meta.lastUpdated) || '—'}`, `Status as on: ${fmtDate(today())}`],
      summary: `Total ${c.total} | Compliant ${c.ok} | Expiring Soon ${c.warn} | Non-Compliant / Expired ${c.bad} | N/A ${c.na} | Date Not Entered ${c.pending}`,
      heads: [
        { label: 'SL No.', width: '4%' }, { label: 'License / Permit Name', width: '18%' },
        { label: 'Issuing Authority / Category', width: '11%' }, { label: 'Date of Issue', width: '7%' },
        { label: 'Valid Up To', width: '7%' }, { label: 'Days Remaining', width: '9%' },
        { label: 'Compliance Status', width: '10%' }, { label: 'Reference / Certificate No.', width: '11%' },
        { label: 'Certificate / Document', width: '11%' }, { label: 'Remarks', width: '12%' },
      ],
      rows: picked.map((r, i) => {
        const s = effStatus(r);
        return [
          { text: String(i + 1), center: true }, { text: r.name }, { text: r.authority },
          { text: fmtDate(r.issueDate) }, { text: r.permanent ? 'Permanent' : fmtDate(r.validUpTo) },
          { text: daysText(r) },
          { text: s ? `${s}${r.statusOverride ? ' (Manual)' : ''}` : '—', bg: STATUS_BG[s] },
          { text: r.refNo }, { text: r.certificate?.fileName || '' }, { text: r.remarks },
        ];
      }),
      fileName: `License_Permit_Register_${selectedUnit}_${today()}`,
      pageSize: 'A4',
      logoSrc,
    };
  };

  const onPrint = () => setPopupMsg(printRegister(buildExport()) ? '' : 'Please allow pop-ups for this site, then click Print / PDF again.');

  const actions = (
    <ActionBar status={reg.status} readOnly={isViewer} ready={ready} selectedCount={picked.length} totalCount={rows.length}
      onSave={reg.saveNow} onPrint={onPrint} onExcel={() => exportExcel(buildExport())} />
  );

  return (
    <div className="space-y-4">
      {/* HEADER */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 mb-1 uppercase tracking-wide">
              <FileCheck size={14} /> License &amp; Permit &bull; Renewal Tracking
            </div>
            <h2 className="text-lg font-bold text-gray-800 leading-snug">{TITLE}</h2>
            <p className="text-sm text-gray-700 font-semibold mt-1">{unit.name} ({selectedUnit})</p>
            {unit.address && !meta.address && <p className="text-xs text-gray-500">{unit.address}</p>}
          </div>
          <div className="lg:self-start">{actions}</div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-gray-100">
          <MetaItem label="Unit Address (shown on Print / Excel)" className="md:col-span-3">
            <input disabled={locked} value={address} placeholder="Type the factory address"
              onChange={e => reg.updateMeta({ address: e.target.value })} className={inp} />
          </MetaItem>
          <MetaItem label="Last Updated">{fmtDate(meta.lastUpdated) || '—'}</MetaItem>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Total Licenses" value={kpi.total} icon={<ListChecks size={26} />} cls="bg-slate-50 border-slate-200 text-slate-700" />
          <Kpi label="Compliant (Valid)" value={kpi.ok} icon={<ShieldCheck size={26} />} cls="bg-green-50 border-green-200 text-green-700" />
          <Kpi label={`Expiring Soon (≤ ${EXPIRY_WARNING_DAYS} days)`} value={kpi.warn} icon={<AlertTriangle size={26} />} cls="bg-yellow-50 border-yellow-300 text-yellow-700" />
          <Kpi label="Non-Compliant / Expired" value={kpi.bad} icon={<XCircle size={26} />} cls="bg-red-50 border-red-200 text-red-700" />
        </div>
        {(kpi.pending > 0 || kpi.na > 0) && (
          <p className="text-[11px] text-gray-500">Not counted above: {kpi.pending} awaiting a validity date, {kpi.na} marked N/A.</p>
        )}
      </div>

      <Alerts status={reg.status} notice={reg.notice} extra={popupMsg} onReload={reg.reload} onOverwrite={reg.overwriteCloud} />
      <RegulatoryUpdatesWatcher restGet={restGet} restSet={restSet} />

      {/* REGISTER TABLE */}
      {ready && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-emerald-700 text-white text-[11px] uppercase tracking-wide">
                <tr>
                  <SelectAllHeader selected={picked.length} total={rows.length} disabled={!ready} onChange={reg.toggleAll} />
                  <th className="px-2 py-3 w-10 text-center">SL No.</th>
                  <th className="px-2 py-3 min-w-[240px]">License / Permit Name</th>
                  <th className="px-2 py-3 min-w-[160px]">Issuing Authority / Category</th>
                  <th className="px-2 py-3 min-w-[130px]">Date of Issue</th>
                  <th className="px-2 py-3 min-w-[140px]">Valid Up To Date</th>
                  <th className="px-2 py-3 min-w-[130px]">Days Remaining</th>
                  <th className="px-2 py-3 min-w-[180px]">Compliance Status</th>
                  <th className="px-2 py-3 min-w-[150px]">Reference / Certificate No.</th>
                  <th className="px-2 py-3 min-w-[220px]">Certificate / Document</th>
                  <th className="px-2 py-3 min-w-[170px]">Remarks</th>
                  {!isViewer && <th className="px-2 py-3 w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r, i) => {
                  const auto = autoStatus(r);
                  const s = effStatus(r);
                  const badDates = !r.permanent && r.issueDate && r.validUpTo && r.validUpTo < r.issueDate;
                  return (
                    <tr key={r.id} className={`align-top ${r.selected ? 'hover:bg-gray-50/60' : 'bg-gray-50'}`}>
                      <td className="px-2 py-2.5 text-center">
                        <input type="checkbox" aria-label={`Include row ${i + 1} in print and export`} checked={r.selected}
                          onChange={e => reg.toggleRow(r.id, e.target.checked)} className="h-4 w-4 accent-emerald-600 cursor-pointer" />
                      </td>
                      <td className="px-2 py-2.5 text-center text-gray-500 font-semibold text-xs">{i + 1}</td>
                      <td className="px-2 py-2"><input disabled={locked} value={r.name} placeholder="License / permit name" onChange={e => reg.updateRow(r.id, { name: e.target.value })} className={`${inp} font-semibold`} /></td>
                      <td className="px-2 py-2"><input disabled={locked} list="lp-authorities" value={r.authority} placeholder="Select or type" onChange={e => reg.updateRow(r.id, { authority: e.target.value })} className={inp} /></td>
                      <td className="px-2 py-2"><input type="date" disabled={locked} value={r.issueDate} onChange={e => reg.updateRow(r.id, { issueDate: e.target.value })} className={inp} /></td>
                      <td className="px-2 py-2">
                        <input type="date" disabled={locked || r.permanent} value={r.permanent ? '' : r.validUpTo}
                          onChange={e => reg.updateRow(r.id, { validUpTo: e.target.value })} className={`${inp} ${badDates ? 'border-red-400' : ''}`} />
                        <label className="flex items-center gap-1 mt-1 text-[10px] font-semibold text-gray-500">
                          <input type="checkbox" disabled={locked} checked={r.permanent} onChange={e => reg.updateRow(r.id, { permanent: e.target.checked })} className="accent-emerald-600" /> Permanent
                        </label>
                        {badDates && <div className="text-[10px] font-semibold text-red-600">Before issue date</div>}
                      </td>
                      <td className="px-2 py-2.5">
                        <span title="Auto-calculated" className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-bold ${r.permanent ? STATUS_CLS['N/A'] : STATUS_CLS[auto]}`}>
                          {daysText(r) || '—'}
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        <select aria-label="Compliance status" disabled={locked} value={r.statusOverride}
                          onChange={e => reg.updateRow(r.id, { statusOverride: e.target.value as Row['statusOverride'] })}
                          className={`w-full px-2 py-1 text-xs rounded border font-semibold ${STATUS_CLS[s]}`}>
                          <option value="">{auto ? `Auto: ${auto}` : 'Auto: Date not entered'}</option>
                          {STATUSES.map(x => <option key={x} value={x}>{x}</option>)}
                        </select>
                        {r.statusOverride && (
                          <div className="mt-1 text-[10px] font-semibold text-gray-500">Manual override{auto && auto !== r.statusOverride ? ` • auto: ${auto}` : ''}</div>
                        )}
                      </td>
                      <td className="px-2 py-2"><input disabled={locked} value={r.refNo} onChange={e => reg.updateRow(r.id, { refNo: e.target.value })} className={inp} /></td>
                      <td className="px-2 py-2">
                        <CertificateUploadControl
                          attachment={r.certificate}
                          disabled={locked}
                          unit={selectedUnit}
                          year={selectedYear}
                          moduleId="license_permit_register"
                          rowId={r.id}
                          restGet={restGet}
                          restSet={restSet}
                          onUploaded={certificate => reg.updateRow(r.id, { certificate })}
                        />
                      </td>
                      <td className="px-2 py-2"><input disabled={locked} value={r.remarks} onChange={e => reg.updateRow(r.id, { remarks: e.target.value })} className={inp} /></td>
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
            <datalist id="lp-authorities">{AUTHORITIES.map(a => <option key={a} value={a} />)}</datalist>
          </div>

          <div className="p-4 border-t border-gray-200 bg-gray-50/60 flex flex-wrap items-center justify-between gap-3">
            {!isViewer ? (
              <button type="button" onClick={reg.addRow} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-emerald-700 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg">
                <Plus size={16} /> Add New License / Permit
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
const LicensePermitTracking: React.FC<RegisterProps> = props => <LicenseRegister key={props.selectedUnit} {...props} />;

export default LicensePermitTracking;