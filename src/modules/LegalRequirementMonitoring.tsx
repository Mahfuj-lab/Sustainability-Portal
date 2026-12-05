import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Scale, Plus, Save, Printer, FileSpreadsheet, ExternalLink, Trash2,
  ShieldCheck, AlertTriangle, XCircle, ListChecks,
} from 'lucide-react';
import type { CertificateAttachment } from './registerShared';
import { CertificateUploadControl } from './registerShared';
import RegulatoryUpdatesWatcher from './RegulatoryUpdatesWatcher';

// ============================================================
// TYPES & PROPS
// ============================================================
interface LegalRequirementMonitoringProps {
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole: string;
  restGet?: (path: string) => Promise<any>;
  restSet?: (collectionId: string, documentId: string, data: any) => Promise<any>;
  UNIT_DIRECTORY?: Record<string, { name?: string; fullName?: string; address?: string; [k: string]: any }>;
  logoSrc?: string;
}

type Freq = 'Monthly' | 'Quarterly' | 'Bi-annually' | 'Annually' | 'Upon Change';
type Upd = 'No Update' | 'Updated' | 'Action Required' | 'Pending Verification';
type Status = '' | 'In-Compliance' | 'Expiring Soon' | 'Non-Compliant / Expired' | 'Not Applicable';

interface Row {
  id: string;
  selected: boolean;
  category: string;
  name: string;
  law: string;
  authority: string;
  url: string;
  frequency: Freq;
  lastVisit: string;
  nextReview: string;
  update: Upd;
  status: Status;
  evidence: string;
  preparedBy: string;
  reviewedBy: string;
  certificate?: CertificateAttachment | null;
  remarks: string;
}

interface DocMeta {
  issueDate: string;
  nextRevisionDate: string;
  lastUpdated: string;
}

const FREQS: Freq[] = ['Monthly', 'Quarterly', 'Bi-annually', 'Annually', 'Upon Change'];
const UPDATES: Upd[] = ['No Update', 'Updated', 'Action Required', 'Pending Verification'];
const STATUSES: Exclude<Status, ''>[] = ['In-Compliance', 'Expiring Soon', 'Non-Compliant / Expired', 'Not Applicable'];
const CATEGORIES = [
  'Environmental Management', 'Energy & GHG', 'Water Management', 'Waste Management',
  'Air & Noise', 'Chemical & ZDHC', 'Fire & Building Safety', 'Labor & Social Compliance',
  'Legal & Trade Registration',
];

// ============================================================
// MASTER REGISTER (27 standard items)
// [category, name, law, authority, url, frequency]
// ============================================================
const MASTER: [string, string, string, string, string, Freq][] = [
  ['Legal & Trade Registration', 'Trade License', 'Trade Organization Ordinance 1961; City Corporation Act 2009 (Sec 84)', 'DNCC / DSCC / City Corporation', 'http://www.dncc.gov.bd', 'Annually'],
  ['Labor & Social Compliance', 'Factory License', 'Bangladesh Labor Act 2006 (Sec 326) & Rules 2015 (Rule 355)', 'DIFE', 'http://www.dife.gov.bd', 'Annually'],
  ['Environmental Management', 'Environmental Clearance Certificate (ECC)', 'Bangladesh Environment Conservation Act 1995 & ECR 2023', 'DoE', 'https://www.doe.gov.bd', 'Annually'],
  ['Energy & GHG', 'Environmental Clearance Certificate (CPP - Captive Power)', 'ECA 1995 & ECR 2023', 'DoE', 'https://www.doe.gov.bd', 'Annually'],
  ['Fire & Building Safety', 'Fire License', 'Fire Prevention & Extinction Act 2003 & Rules 2014', 'FSCD', 'http://www.fireservice.gov.bd', 'Annually'],
  ['Fire & Building Safety', 'Boiler License & Registration', 'The Boilers Act 1923 (Sec 9), Boiler Rules 1961 & Explosives Act 1884', 'Office of the Chief Inspector of Boilers', 'http://www.boiler.gov.bd', 'Annually'],
  ['Chemical & ZDHC', 'Acid License', 'Acid Control Act 2002', 'Ministry of Home Affairs / DC Office', 'https://moha.gov.bd', 'Annually'],
  ['Water Management', 'Ground Water Management & Extraction Permission', 'Bangladesh Water Act 2013 & WASA Act 1996', 'WARPO / WASA', 'http://www.warpo.gov.bd', 'Annually'],
  ['Water Management', 'Drinking Water Test Report', 'Bangladesh Labor Act 2006 (Sec 58), Labor Rules 2015 & ECR 2023', 'DPHE / DIFE', 'http://www.dphe.gov.bd', 'Bi-annually'],
  ['Water Management', 'Wastewater & ETP Discharge Test Report', 'ECR 2023 & ZDHC Wastewater Guidelines', 'DoE / ZDHC', 'https://www.roadmaptozero.com', 'Quarterly'],
  ['Energy & GHG', 'BERC License / Generator Waiver', 'BERC Act 2003 (Sec 29) & Gas Act 2010', 'BERC', 'http://www.berc.org.bd', 'Annually'],
  ['Air & Noise', 'Indoor & Ambient Noise Level Test Report', 'Noise Pollution (Control) Rules 2006 & ECR 2023', 'DoE', 'https://www.doe.gov.bd', 'Bi-annually'],
  ['Air & Noise', 'Indoor Air Quality & Stack Air Emission Report', 'Air Pollution (Control) Rules 2022 & ECR 2023', 'DoE', 'https://www.doe.gov.bd', 'Bi-annually'],
  ['Air & Noise', 'Ambient Air Quality Test (Generator)', 'Air Pollution (Control) Rules 2022', 'DoE', 'https://www.doe.gov.bd', 'Bi-annually'],
  ['Waste Management', 'Medical Waste Handover Agreement', 'Medical Waste (Management & Processing) Rules 2008', 'DoE / DGHS', 'https://www.doe.gov.bd', 'Annually'],
  ['Waste Management', 'Solid Waste Management & Handover Agreement', 'Solid Waste Management Rules 2021 & National 3R Strategy 2010', 'DoE / LGD', 'https://www.doe.gov.bd', 'Annually'],
  ['Waste Management', 'E-Waste & Battery Handover Agreement', 'Hazardous Waste (E-Waste) Management Rules 2021', 'DoE', 'https://www.doe.gov.bd', 'Annually'],
  ['Environmental Management', 'Higg FEM 4.0 & FSLM Verification', 'Cascale / Worldly Higg Index Framework', 'Cascale / Worldly', 'https://worldly.io', 'Annually'],
  ['Chemical & ZDHC', 'ZDHC MRSL V3.1 & Gateway / ClearStream Compliance', 'ZDHC Manufacturing Restricted Substances List V3.1', 'ZDHC Foundation', 'https://www.roadmaptozero.com', 'Quarterly'],
  ['Chemical & ZDHC', 'Diesel & Fuel Storage Compliance', 'Bangladesh Petroleum Corporation Act 2016 & Explosives Act 1884', 'BPC / Dept. of Explosives', 'http://www.bpc.gov.bd', 'Annually'],
  ['Environmental Management', 'DoE Approved / BAB Accredited Lab Verification', 'Bangladesh Accreditation Board (BAB) Act 2006', 'BAB', 'http://www.bab.org.bd', 'Annually'],
  ['Legal & Trade Registration', 'Bond License', 'Customs Act 1969', 'Customs Bond Commissionerate', 'https://cbc.gov.bd', 'Annually'],
  ['Legal & Trade Registration', 'IRC & ERC (Import / Export Registration Certificates)', 'Importers, Exporters & Indentors (Registration) Order 1981', 'CCI&E', 'https://www.ccie.gov.bd', 'Annually'],
  ['Legal & Trade Registration', 'EPB Registration', 'Export Promotion Bureau Act 1977', 'EPB', 'http://www.epb.gov.bd', 'Annually'],
  ['Labor & Social Compliance', 'Group Insurance & Workers Welfare', 'Bangladesh Labor Act 2006 (Sec 99)', 'MoLE / DIFE', 'https://mole.gov.bd', 'Annually'],
  ['Legal & Trade Registration', 'BGMEA / BKMEA Membership Certificate', 'Trade Organization Rules', 'BGMEA / BKMEA', 'https://www.bgmea.com.bd', 'Annually'],
  ['Environmental Management', 'Incorporation Certificate & Bio-Safety / Biodiversity Compliance', 'Companies Act 1994; Bio-Safety Rules 2012; Biodiversity Act 2017', 'RJSC / DoE', 'http://bdlaws.minlaw.gov.bd', 'Upon Change'],
];

const uid = () => `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const blankRow = (): Row => ({
  id: uid(), selected: true, category: CATEGORIES[0], name: '', law: '', authority: '', url: '',
  frequency: 'Annually', lastVisit: '', nextReview: '', update: 'No Update',
  status: '', evidence: '', preparedBy: '', reviewedBy: '', certificate: null, remarks: '',
});

const buildDefaultRows = (): Row[] =>
  MASTER.map(([category, name, law, authority, url, frequency]) => ({
    ...blankRow(), category, name, law, authority, url, frequency,
  }));

const today = () => new Date().toISOString().slice(0, 10);

const dueDays = (d: string): number | null => {
  if (!d) return null;
  const t = new Date(d + 'T00:00:00').getTime();
  if (isNaN(t)) return null;
  const n = new Date(); n.setHours(0, 0, 0, 0);
  return Math.round((t - n.getTime()) / 86400000);
};

const effStatus = (r: Row): Status => {
  if (r.status) return r.status;
  const d = dueDays(r.nextReview);
  if (d === null) return '';
  if (d < 0) return 'Non-Compliant / Expired';
  if (d <= 30) return 'Expiring Soon';
  return 'In-Compliance';
};

const STATUS_CLS: Record<string, string> = {
  'In-Compliance': 'bg-green-100 text-green-800 border-green-300',
  'Expiring Soon': 'bg-amber-100 text-amber-800 border-amber-300',
  'Non-Compliant / Expired': 'bg-red-100 text-red-800 border-red-300',
  'Not Applicable': 'bg-gray-100 text-gray-600 border-gray-300',
  '': 'bg-white text-gray-500 border-gray-300',
};

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const normUrl = (u: string) => (!u ? '' : /^https?:\/\//i.test(u) ? u : `https://${u}`);

const inp = 'w-full px-2 py-1 text-xs border border-gray-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-gray-50 disabled:text-gray-600';

// ============================================================
// COMPONENT
// ============================================================
const LegalRequirementMonitoring: React.FC<LegalRequirementMonitoringProps> = ({
  selectedUnit, unitFullName, selectedYear, userRole, restGet, restSet, UNIT_DIRECTORY, logoSrc,
}) => {
  const isViewer = userRole === 'viewer';
  const storeKey = `${selectedUnit}_${selectedYear}_legal_monitoring`;
  const restPath = `inventory_data/${storeKey}`;

  const unitInfo = UNIT_DIRECTORY?.[selectedUnit];
  const unitName = unitInfo?.fullName || unitInfo?.name || unitFullName;
  const unitAddress = unitInfo?.address || '';

  const [rows, setRows] = useState<Row[]>(buildDefaultRows());
  const [meta, setMeta] = useState<DocMeta>({ issueDate: '', nextRevisionDate: '', lastUpdated: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [loaded, setLoaded] = useState(false);

  // ---------- LOAD ----------
  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    const apply = (d: any) => {
      if (cancelled) return;
      if (d && Array.isArray(d.rows) && d.rows.length) {
        setRows(d.rows.map((row: Row) => ({ ...row, selected: row.selected !== false, certificate: row.certificate || null })));
        setMeta({ issueDate: '', nextRevisionDate: '', lastUpdated: '', ...(d.meta || {}) });
      } else {
        setRows(buildDefaultRows());
        setMeta({ issueDate: '', nextRevisionDate: '', lastUpdated: '' });
      }
    };
    (async () => {
      let data: any = null;
      try { if (restGet) data = await restGet(restPath); } catch { /* fallback below */ }
      if (!data) {
        try { const raw = localStorage.getItem(storeKey); if (raw) data = JSON.parse(raw); } catch { /* ignore */ }
      }
      apply(data);
      if (!cancelled) setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [restPath, storeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- SAVE ----------
  const save = useCallback(async () => {
    setSaving(true);
    const payload = { rows, meta: { ...meta, lastUpdated: today() } };
    setMeta(payload.meta);
    try { localStorage.setItem(storeKey, JSON.stringify(payload)); }
    catch (error) { console.error('Could not save legal monitoring data locally.', error); }
    try {
      if (!restSet) throw new Error('Cloud storage is unavailable.');
      await restSet('inventory_data', storeKey, payload);
      setMsg('Saved successfully');
      return true;
    } catch (error) {
      console.error('Could not save legal monitoring data to the cloud.', error);
      setMsg(error instanceof Error ? `Cloud save failed: ${error.message}` : 'Cloud save failed.');
      return false;
    } finally {
      setSaving(false);
      setTimeout(() => setMsg(''), 3000);
    }
  }, [rows, meta, restSet, restPath, storeKey]);

  useEffect(() => {
    const onSaveRequest = (event: Event) => {
      const request = event as CustomEvent<{ promises: Promise<boolean>[] }>;
      request.detail?.promises?.push(save());
    };
    window.addEventListener('portal-save-request', onSaveRequest);
    return () => window.removeEventListener('portal-save-request', onSaveRequest);
  }, [save]);

  // ---------- ROW OPS ----------
  const upd = (id: string, patch: Partial<Row>) =>
    setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)));
  const addRow = () => setRows(rs => [...rs, blankRow()]);
  const delRow = (id: string) => {
    if (window.confirm('Delete this requirement row?')) setRows(rs => rs.filter(r => r.id !== id));
  };

  // ---------- KPIs ----------
  const kpi = useMemo(() => {
    let ok = 0, warn = 0, bad = 0;
    rows.forEach(r => {
      const s = effStatus(r);
      if (s === 'In-Compliance') ok++;
      else if (s === 'Expiring Soon' || r.update === 'Action Required') { if (s !== 'Non-Compliant / Expired') warn++; else bad++; }
      else if (s === 'Non-Compliant / Expired') bad++;
    });
    return { total: rows.length, ok, warn, bad };
  }, [rows]);
  const exportRows = useMemo(() => rows.filter(r => r.selected), [rows]);
  const exportKpi = useMemo(() => {
    let ok = 0, warn = 0, bad = 0;
    exportRows.forEach(r => {
      const s = effStatus(r);
      if (s === 'In-Compliance') ok++;
      else if (s === 'Expiring Soon' || r.update === 'Action Required') { if (s !== 'Non-Compliant / Expired') warn++; else bad++; }
      else if (s === 'Non-Compliant / Expired') bad++;
    });
    return { total: exportRows.length, ok, warn, bad };
  }, [exportRows]);
  const allRowsSelected = rows.length > 0 && rows.every(r => r.selected);

  // ---------- EXPORT ----------
  const heads = ['SL. No.', 'Area of Concern / Category', 'Legal & Other Requirement / Permit', 'Complying Law / Act / Rules',
    'Regulatory Authority', 'Official Monitoring Website URL', 'Monitoring Frequency', 'Last Visit / Verification Date',
    'Next Review / Expiry Date', 'Due Days', 'Any Regulatory Update?', 'Compliance Status',
    'Evidence / Screenshot Note or Link', 'Visited / Prepared By', 'Reviewed By', 'Certificate / Document', 'Remarks'];

  const rowCells = (r: Row, i: number) => {
    const d = dueDays(r.nextReview);
    return [i + 1, r.category, r.name, r.law, r.authority, r.url, r.frequency, r.lastVisit, r.nextReview,
      d === null ? '' : d, r.update, effStatus(r) || '', r.evidence, r.preparedBy, r.reviewedBy, r.certificate?.fileName || '', r.remarks];
  };

  const headerBlockHtml = (withLogo: boolean) => `
    <table style="width:100%;border-collapse:collapse;margin-bottom:8px">
      <tr>
        <td style="width:150px;vertical-align:top">${withLogo ? `<img src="${logoSrc || '/epyllion-logo.png'}" style="height:56px" onerror="this.outerHTML='<b style=&quot;font-size:18px;color:#047857&quot;>EPYLLION</b>'"/>` : ''}</td>
        <td style="text-align:center">
          <div style="font-size:16px;font-weight:bold">${esc(unitName)}</div>
          <div style="font-size:11px">${esc(unitAddress)}</div>
          <div style="font-size:13px;font-weight:bold;margin-top:4px">Identify, Monitor &amp; Periodically Verify All Laws, Regulations, Standards &amp; Other Legislative Requirements</div>
        </td>
        <td style="width:230px;font-size:10px;vertical-align:top">
          <div>Author: EMS / Compliance</div><div>Issue Date: ${esc(meta.issueDate)}</div>
          <div>Next Revision: ${esc(meta.nextRevisionDate)}</div>
          <div>Frequency: Every 06 Months / Upon Regulatory Change</div>
          <div>Last Updated: ${esc(meta.lastUpdated)}</div><div>Year: ${esc(selectedYear)}</div>
        </td>
      </tr>
    </table>`;

  const exportExcel = () => {
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"/></head><body>
      ${headerBlockHtml(false)}
      <table border="1"><thead><tr>${heads.map(h => `<th style="background:#047857;color:#fff">${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${exportRows.map((r, i) => `<tr>${rowCells(r, i).map(c => `<td>${esc(String(c))}</td>`).join('')}</tr>`).join('')}</tbody></table>
      </body></html>`;
    const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Legal_Requirement_Monitoring_${selectedUnit}_${selectedYear}.xls`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const printDoc = () => {
    const w = window.open('', '_blank', 'width=1200,height=800');
    if (!w) { setMsg('Allow pop-ups to print'); return; }
    const colored = (s: string) =>
      s === 'In-Compliance' ? '#dcfce7' : s === 'Expiring Soon' ? '#fef3c7' : s === 'Non-Compliant / Expired' ? '#fee2e2' : s === 'Not Applicable' ? '#f3f4f6' : '#fff';
    w.document.write(`<html><head><title>Legal Requirement Monitoring - ${esc(selectedUnit)}</title>
      <style>@page{size:A3 landscape;margin:10mm}body{font-family:Arial,sans-serif;font-size:9px}
      table.g{width:100%;border-collapse:collapse}table.g th,table.g td{border:1px solid #444;padding:3px;vertical-align:top;word-break:break-word}
      table.g th{background:#047857;color:#fff}.sig{margin-top:50px;display:flex;justify-content:space-between}
      .sig div{width:28%;text-align:center;border-top:1px solid #000;padding-top:4px;font-weight:bold;font-size:11px}
      thead{display:table-header-group}tr{page-break-inside:avoid}</style></head><body>
      ${headerBlockHtml(true)}
      <div style="font-size:10px;margin-bottom:6px"><b>Summary:</b> Total ${exportKpi.total} | In-Compliance ${exportKpi.ok} | Update Required / Expiring ${exportKpi.warn} | Overdue / Expired ${exportKpi.bad}</div>
      <table class="g"><thead><tr>${heads.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${exportRows.map((r, i) => {
        const c = rowCells(r, i);
        return `<tr>${c.map((v, j) => `<td${j === 11 ? ` style="background:${colored(String(v))}"` : ''}>${esc(String(v))}</td>`).join('')}</tr>`;
      }).join('')}</tbody></table>
      <div class="sig"><div>Prepared By</div><div>Reviewed By</div><div>Approved By</div></div>
      <script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>`);
    w.document.close();
  };

  // ============================================================
  // RENDER
  // ============================================================
  const Kpi = ({ label, value, icon, cls }: { label: string; value: number; icon: React.ReactNode; cls: string }) => (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${cls}`}>
      <div className="shrink-0">{icon}</div>
      <div>
        <div className="text-2xl font-extrabold leading-none">{value}</div>
        <div className="text-[11px] font-semibold uppercase tracking-wide mt-1">{label}</div>
      </div>
    </div>
  );

  const MetaItem = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-wide text-gray-400">{label}</div>
      <div className="text-xs font-semibold text-gray-800">{children}</div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* DOCUMENT CONTROL HEADER */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col md:flex-row justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 mb-1 uppercase tracking-wide">
              <Scale size={14} /> License &amp; Permit &bull; HIGG FEM 4.0 &bull; ISO 14001 / 45001
            </div>
            <h2 className="text-lg font-bold text-gray-800 leading-snug">
              Identify, Monitor &amp; Periodically Verify All Laws, Regulations, Standards &amp; Other Legislative Requirements
            </h2>
            <p className="text-sm text-gray-700 font-semibold mt-1">{unitName} ({selectedUnit}) &bull; {selectedYear}</p>
            {unitAddress && <p className="text-xs text-gray-500">{unitAddress}</p>}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <button onClick={printDoc} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 rounded-lg">
              <Printer size={14} /> Print / PDF
            </button>
            <button onClick={exportExcel} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 rounded-lg">
              <FileSpreadsheet size={14} /> Excel Export
            </button>
            {!isViewer && (
              <button onClick={save} disabled={saving} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm disabled:opacity-50">
                <Save size={14} /> {saving ? 'Saving…' : 'Save'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 pt-3 border-t border-gray-100">
          <MetaItem label="Author">EMS / Compliance</MetaItem>
          <MetaItem label="Issue Date">
            <input type="date" disabled={isViewer} value={meta.issueDate} onChange={e => setMeta({ ...meta, issueDate: e.target.value })} className={inp} />
          </MetaItem>
          <MetaItem label="Next Revision Date">
            <input type="date" disabled={isViewer} value={meta.nextRevisionDate} onChange={e => setMeta({ ...meta, nextRevisionDate: e.target.value })} className={inp} />
          </MetaItem>
          <MetaItem label="Update Frequency">Every 06 Months / Upon Regulatory Change</MetaItem>
          <MetaItem label="Last Updated">{meta.lastUpdated || '—'}</MetaItem>
          <MetaItem label="Status">{msg ? <span className="text-emerald-600">{msg}</span> : loaded ? 'Ready' : 'Loading…'}</MetaItem>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Total Requirements" value={kpi.total} icon={<ListChecks size={26} />} cls="bg-slate-50 border-slate-200 text-slate-700" />
          <Kpi label="In-Compliance / Valid" value={kpi.ok} icon={<ShieldCheck size={26} />} cls="bg-green-50 border-green-200 text-green-700" />
          <Kpi label="Update Required / Expiring Soon" value={kpi.warn} icon={<AlertTriangle size={26} />} cls="bg-amber-50 border-amber-200 text-amber-700" />
          <Kpi label="Overdue / Expired" value={kpi.bad} icon={<XCircle size={26} />} cls="bg-red-50 border-red-200 text-red-700" />
        </div>
      </div>

      <RegulatoryUpdatesWatcher restGet={restGet} restSet={restSet} />

      {/* REGISTER TABLE */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-emerald-700 text-white text-[11px] uppercase tracking-wide">
              <tr>
                <th className="px-2 py-3 w-16 text-center">
                  <label className="flex flex-col items-center gap-1">
                    <span>Print?</span>
                    <input
                      type="checkbox"
                      checked={allRowsSelected}
                      onChange={e => setRows(rs => rs.map(r => ({ ...r, selected: e.target.checked })))}
                      aria-label="Select or deselect all rows for export"
                    />
                  </label>
                </th>
                <th className="px-2 py-3 w-12 text-center">SL. No.</th>
                <th className="px-2 py-3 min-w-[170px]">Area of Concern / Category</th>
                <th className="px-2 py-3 min-w-[240px]">Legal &amp; Other Requirements / Permit Name</th>
                <th className="px-2 py-3 min-w-[260px]">Complying Law / Act / Rules</th>
                <th className="px-2 py-3 min-w-[150px]">Regulatory Authority</th>
                <th className="px-2 py-3 min-w-[220px]">Official Monitoring Website URL</th>
                <th className="px-2 py-3 min-w-[120px]">Monitoring Frequency</th>
                <th className="px-2 py-3 min-w-[130px]">Last Visit / Verification Date</th>
                <th className="px-2 py-3 min-w-[150px]">Next Review / Expiry Date</th>
                <th className="px-2 py-3 min-w-[140px]">Any Regulatory Update?</th>
                <th className="px-2 py-3 min-w-[160px]">Compliance Status</th>
                <th className="px-2 py-3 min-w-[200px]">Evidence / Website Screenshot Note or Link</th>
                <th className="px-2 py-3 min-w-[160px]">Visited / Prepared By &amp; Reviewed By</th>
                <th className="px-2 py-3 min-w-[220px]">Certificate / Document</th>
                <th className="px-2 py-3 min-w-[180px]">Remarks</th>
                {!isViewer && <th className="px-2 py-3 w-10" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r, i) => {
                const d = dueDays(r.nextReview);
                const dueCls = d === null ? '' : d < 0 ? 'bg-red-100 text-red-700' : d <= 30 ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700';
                const es = effStatus(r);
                return (
                  <tr key={r.id} className="hover:bg-gray-50/60 align-top">
                    <td className="px-2 py-2 text-center align-middle">
                      <input
                        type="checkbox"
                        checked={r.selected}
                        onChange={e => upd(r.id, { selected: e.target.checked })}
                        aria-label={`Include ${r.name || 'requirement row'} in exports`}
                      />
                    </td>
                    <td className="px-2 py-2 text-center text-gray-500 font-semibold">{i + 1}</td>
                    <td className="px-2 py-2">
                      <select disabled={isViewer} value={r.category} onChange={e => upd(r.id, { category: e.target.value })} className={inp}>
                        {!CATEGORIES.includes(r.category) && <option>{r.category}</option>}
                        {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2"><textarea rows={2} disabled={isViewer} value={r.name} onChange={e => upd(r.id, { name: e.target.value })} className={`${inp} font-semibold resize-none`} /></td>
                    <td className="px-2 py-2"><textarea rows={2} disabled={isViewer} value={r.law} onChange={e => upd(r.id, { law: e.target.value })} className={`${inp} resize-none`} /></td>
                    <td className="px-2 py-2"><input disabled={isViewer} value={r.authority} onChange={e => upd(r.id, { authority: e.target.value })} className={inp} /></td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1">
                        {r.url ? (
                          <a href={normUrl(r.url)} target="_blank" rel="noopener noreferrer" title="Open website" className="shrink-0 p-1 rounded text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200">
                            <ExternalLink size={13} /><span className="sr-only">↗</span>
                          </a>
                        ) : <span className="shrink-0 p-1 text-gray-300"><ExternalLink size={13} /></span>}
                        <input disabled={isViewer} value={r.url} placeholder="https://" onChange={e => upd(r.id, { url: e.target.value })} className={inp} />
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <select disabled={isViewer} value={r.frequency} onChange={e => upd(r.id, { frequency: e.target.value as Freq })} className={inp}>
                        {FREQS.map(f => <option key={f}>{f}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2"><input type="date" disabled={isViewer} value={r.lastVisit} onChange={e => upd(r.id, { lastVisit: e.target.value })} className={inp} /></td>
                    <td className="px-2 py-2">
                      <input type="date" disabled={isViewer} value={r.nextReview} onChange={e => upd(r.id, { nextReview: e.target.value })} className={inp} />
                      {d !== null && (
                        <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${dueCls}`}>
                          {d < 0 ? `Overdue ${Math.abs(d)}d` : d === 0 ? 'Due today' : `${d} days left`}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <select disabled={isViewer} value={r.update} onChange={e => upd(r.id, { update: e.target.value as Upd })}
                        className={`${inp} ${r.update === 'Action Required' ? 'border-red-300 text-red-700 font-semibold' : r.update === 'Updated' ? 'border-amber-300 text-amber-700 font-semibold' : ''}`}>
                        {UPDATES.map(u => <option key={u}>{u}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <select disabled={isViewer} value={r.status} onChange={e => upd(r.id, { status: e.target.value as Status })}
                        className={`w-full px-2 py-1 text-xs rounded border font-semibold ${STATUS_CLS[r.status]}`}>
                        <option value="">{es ? `Auto: ${es}` : 'Select…'}</option>
                        {STATUSES.map(s => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-2"><input disabled={isViewer} value={r.evidence} placeholder="Note or link" onChange={e => upd(r.id, { evidence: e.target.value })} className={inp} /></td>
                    <td className="px-2 py-2 space-y-1">
                      <input disabled={isViewer} value={r.preparedBy} placeholder="Prepared by" onChange={e => upd(r.id, { preparedBy: e.target.value })} className={inp} />
                      <input disabled={isViewer} value={r.reviewedBy} placeholder="Reviewed by" onChange={e => upd(r.id, { reviewedBy: e.target.value })} className={inp} />
                    </td>
                    <td className="px-2 py-2">
                      <CertificateUploadControl
                        attachment={r.certificate}
                        disabled={isViewer || !loaded}
                        unit={selectedUnit}
                        year={selectedYear}
                        moduleId="legal_monitoring"
                        rowId={r.id}
                        restGet={restGet}
                        restSet={restSet}
                        onUploaded={certificate => upd(r.id, { certificate })}
                      />
                    </td>
                    <td className="px-2 py-2"><textarea rows={2} disabled={isViewer} value={r.remarks} onChange={e => upd(r.id, { remarks: e.target.value })} className={`${inp} resize-none`} /></td>
                    {!isViewer && (
                      <td className="px-2 py-2">
                        <button onClick={() => delRow(r.id)} title="Delete row" className="p-1 text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!isViewer && (
          <div className="p-4 border-t border-gray-200 bg-gray-50/60 flex flex-wrap items-center gap-3">
            <button onClick={addRow} className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm">
              <Plus size={16} /> Add Legal Requirement
            </button>
            <span className="text-xs text-gray-500">Add new laws, permits or monitoring website URLs. Remember to press Save.</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default LegalRequirementMonitoring;