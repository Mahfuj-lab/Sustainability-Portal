// Shared engine for the License & Permit registers:
// dual save (auto + manual), row selection, Print/PDF, Excel export and common UI.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Save, Printer, FileSpreadsheet, CheckCircle2, CloudOff, Loader2, AlertTriangle, Download, Eye, Upload } from 'lucide-react';
import { documentSearchMetadata, extractIndexedFileText } from './documentTextIndex';
import { loadFileBlob, saveFileBlob } from '../utils/filePersistence';

// ============================================================
// TYPES
// ============================================================
export type RestGet = (path: string) => Promise<any>;
/** Must match restSet in App.tsx: (collectionId, docId, data) */
export type RestSet = (collectionId: string, docId: string, data: any) => Promise<any>;
export type UnitDirectory = Record<string, string | { name?: string; fullName?: string; address?: string }>;

export interface RegisterProps {
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole: string;
  restGet?: RestGet;
  restSet?: RestSet;
  UNIT_DIRECTORY?: UnitDirectory;
  logoSrc?: string;
}

export interface BaseRow { id: string; selected: boolean }
export interface BaseMeta { address: string; lastUpdated: string }
export interface CertificateAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  chunkCount: number;
  extractedText?: string;
  indexedAt?: string;
}
interface RegisterDoc<R, M> { rows: R[]; meta: M }

export type SaveStatus = 'loading' | 'ready' | 'unsaved' | 'saving' | 'saved' | 'local' | 'error' | 'conflict' | 'blocked';

// ============================================================
// HELPERS
// ============================================================
const COLLECTION = 'inventory_data';
const AUTOSAVE_DELAY_MS = 2500;

export const uid = () => `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

/** Local calendar date (YYYY-MM-DD). toISOString() would give yesterday before 6 AM in Bangladesh. */
export const today = () => {
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Whole days from today to an ISO date (negative = past). */
export const daysUntil = (iso: string): number | null => {
  const parse = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const target = parse(iso);
  return target === null ? null : Math.round((target - (parse(today()) as number)) / 86400000);
};

export const normUrl = (u: string) => {
  const v = (u || '').trim();
  if (!v) return '';
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
};

export const resolveUnit = (dir: UnitDirectory | undefined, unit: string, fallback: string) => {
  const e = dir?.[unit];
  if (typeof e === 'string') return { name: e, address: '' };
  return { name: e?.fullName || e?.name || fallback, address: e?.address || '' };
};

export const inp = 'w-full px-2 py-1 text-xs border border-gray-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-gray-50 disabled:text-gray-600';

const CERTIFICATE_MAX_BYTES = 10 * 1024 * 1024;

export const storeCertificate = async (
  file: File,
  unit: string,
  year: string,
  moduleId: string,
  rowId: string,
  restSet?: RestSet,
): Promise<CertificateAttachment> => {
  if (file.size > CERTIFICATE_MAX_BYTES) throw new Error('File exceeds 10 MB limit. Please upload a file under 10 MB.');
  if (!restSet) throw new Error('Cloud storage is unavailable. Please try again when connected.');

  const extractedText = await extractIndexedFileText(file);
  const attachmentId = `cert_${moduleId}_${unit}_${rowId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metadata = await saveFileBlob(attachmentId, file, restSet, extractedText);
  await restSet('document_search_index', attachmentId, {
    unit,
    year,
    moduleId,
    subModule: moduleId === 'license_permit_register' ? 'lp_tracking' : 'legal_main',
    name: file.name,
    fileName: file.name,
    extractedText,
    data: { name: file.name, fileName: file.name, mimeType: file.type, size: file.size },
    updatedAt: new Date().toISOString(),
  });
  await restSet('portal_document_index', attachmentId, {
    unit, year, moduleId, subModule: moduleId === 'license_permit_register' ? 'lp_tracking' : 'legal_main',
    fileId: attachmentId, fileName: file.name, mimeType: file.type || 'application/octet-stream',
    size: file.size, uploadedAt: metadata.uploadedAt, chunkCount: metadata.chunkCount, extractedText,
    updatedAt: metadata.uploadedAt,
  });

  return {
    id: attachmentId, fileName: file.name, mimeType: file.type || 'application/octet-stream', size: file.size,
    chunkCount: metadata.chunkCount,
    ...documentSearchMetadata(`${file.name} ${extractedText.slice(0, 4000)}`),
    extractedText: extractedText.slice(0, 4000),
  };
};

const loadCertificateDataUrl = async (attachment: CertificateAttachment, restGet?: RestGet): Promise<string> => {
  let blob: Blob;
  try {
    blob = await loadFileBlob({
      fileId: attachment.id, chunkCount: attachment.chunkCount, mimeType: attachment.mimeType,
    }, restGet);
  } catch (error) {
    if (!restGet) throw error;
    const legacy = await Promise.all(Array.from({ length: attachment.chunkCount }, (_, index) =>
      restGet(`inventory_data/${attachment.id}_${index}`)));
    const contents = legacy.map(item => item?.content);
    if (contents.some(content => typeof content !== 'string')) throw error;
    blob = await fileBlobFromDataUrl((contents as string[]).join(''));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The saved certificate could not be opened.'));
    reader.onerror = () => reject(reader.error || new Error('The saved certificate could not be opened.'));
    reader.readAsDataURL(blob);
  });
};

const fileBlobFromDataUrl = async (dataUrl: string): Promise<Blob> => {
  const response = await fetch(dataUrl);
  if (!response.ok) throw new Error('The saved certificate could not be opened.');
  return response.blob();
};

export const CertificateUploadControl: React.FC<{
  attachment?: CertificateAttachment | null;
  disabled: boolean;
  unit: string;
  year: string;
  moduleId: string;
  rowId: string;
  restGet?: RestGet;
  restSet?: RestSet;
  onUploaded: (attachment: CertificateAttachment) => void;
}> = ({ attachment, disabled, unit, year, moduleId, rowId, restGet, restSet, onUploaded }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const actionClass = 'inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-2 py-1 text-[10px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (file.size > CERTIFICATE_MAX_BYTES) {
      setError('File exceeds 10 MB limit. Please upload a file under 10 MB.');
      return;
    }
    const validType = file.type === 'application/pdf' || file.type.startsWith('image/')
      || /\.(pdf|png|jpe?g|gif|webp|bmp|tiff?)$/i.test(file.name);
    if (!validType) {
      setError('Please upload a PDF or image file.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const saved = await storeCertificate(file, unit, year, moduleId, rowId, restSet);
      onUploaded(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Certificate upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const openCertificate = async (download: boolean) => {
    const popup = download ? null : window.open('about:blank', '_blank');
    if (!download && !popup) {
      setError('Please allow pop-ups to view this certificate.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (!attachment) throw new Error('No certificate is attached to this row.');
      const dataUrl = await loadCertificateDataUrl(attachment, restGet);
      const blob = await fileBlobFromDataUrl(dataUrl);
      const url = URL.createObjectURL(blob);
      if (download) {
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else if (popup) {
        popup.opener = null;
        popup.location.href = url;
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      popup?.close();
      setError(e instanceof Error ? e.message : 'Certificate could not be opened.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-[155px] space-y-1">
      <input ref={inputRef} type="file" accept="application/pdf,image/*" className="hidden" disabled={disabled || busy}
        onChange={handleUpload} aria-label="Upload certificate PDF or image" />
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" disabled={disabled || busy || !restSet} onClick={() => inputRef.current?.click()} className={actionClass}>
          <Upload size={12} /> {busy ? 'Working…' : attachment ? 'Replace' : 'Upload PDF/Image'}
        </button>
        {attachment && (
          <>
            <button type="button" disabled={busy || !restGet} onClick={() => void openCertificate(false)} className={actionClass} title="View certificate">
              <Eye size={12} /> View
            </button>
            <button type="button" disabled={busy || !restGet} onClick={() => void openCertificate(true)} className={actionClass} title="Download certificate">
              <Download size={12} /> Download
            </button>
          </>
        )}
      </div>
      {attachment && <div className="max-w-[200px] truncate text-[10px] text-gray-600" title={attachment.fileName}>{attachment.fileName}</div>}
      <div className="text-[10px] text-gray-400">Maximum 10 MB</div>
      {error && <div role="alert" className="text-[10px] font-semibold text-red-600">{error}</div>}
    </div>
  );
};

// Writes are serialised per document, even across unmount/remount (e.g. fast unit switching).
const writeQueues = new Map<string, Promise<void>>();

// ============================================================
// PERSISTENCE HOOK
// ============================================================
interface Options<R extends BaseRow, M extends BaseMeta> {
  unit: string;
  year: string;
  moduleId: string;
  readOnly: boolean;
  restGet?: RestGet;
  restSet?: RestSet;
  defaultRows: () => R[];
  blankRow: () => R;
  defaultMeta: M;
}

export function useRegister<R extends BaseRow, M extends BaseMeta>(opts: Options<R, M>) {
  // The component is remounted per unit, so these values are fixed for its lifetime.
  const o = useRef(opts).current;
  const docId = `${o.unit}_${o.moduleId}`;
  const lsKey = `${o.moduleId}_${o.unit}`;

  const [doc, setDoc] = useState<RegisterDoc<R, M>>({ rows: [], meta: o.defaultMeta });
  const [status, setStatus] = useState<SaveStatus>('loading');
  const [notice, setNotice] = useState('');
  const [loadCount, setLoadCount] = useState(0);

  const docRef = useRef(doc);
  const baseRef = useRef('');          // updatedAt of the cloud version our copy is based on
  const dirtyRef = useRef(false);
  const versionRef = useRef(0);
  const conflictRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageEditingRef = useRef(false);
  const hasUnsavedEditRef = useRef(false);
  const editBaseline = useRef<string | null>(null);

  const writeLocal = useCallback((pending: boolean) => {
    try {
      localStorage.setItem(lsKey, JSON.stringify({ data: docRef.current, base: baseRef.current, pending }));
      return true;
    } catch { return false; }
  }, [lsKey]);

  const flush = useCallback((force = false, overwrite = false): Promise<boolean> => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const task = async (): Promise<boolean> => {
      if (o.readOnly) return false;
      if (!force && (pageEditingRef.current || hasUnsavedEditRef.current)) return false;
      if (!force && !dirtyRef.current) return true;
      if (conflictRef.current && !overwrite) { setStatus('conflict'); return false; }
      const localOk = writeLocal(true);
      if (!o.restSet) { setStatus('local'); return false; }
      const version = versionRef.current;
      const snapshot = docRef.current;
      setStatus('saving');
      try {
        if (o.restGet && !overwrite) {
          const remote = await o.restGet(`${COLLECTION}/${docId}`);
          if (remote?.updatedAt && remote.updatedAt !== baseRef.current) {
            conflictRef.current = true;
            setStatus('conflict');
            return false;
          }
        }
        const updatedAt = new Date().toISOString();
        await o.restSet(COLLECTION, docId, {
          unit: o.unit, year: o.year, moduleId: o.moduleId, data: snapshot, updatedAt,
        });
        baseRef.current = updatedAt;
        conflictRef.current = false;
        setNotice('');
        if (versionRef.current === version) {
          dirtyRef.current = false;
          writeLocal(false);
          setStatus('saved');
        } else {
          writeLocal(true);      // newer edits are waiting for their own timer
          setStatus('unsaved');
        }
        return true;
      } catch (e) {
        console.error(`Cloud save failed for ${docId}`, e);
        setStatus('error');
        if (!localOk) setNotice('Could not save to the cloud OR to this browser. Keep this tab open and try Save Data again.');
        return false;
      }
    };
    const next = (writeQueues.get(docId) || Promise.resolve()).then(task);
    writeQueues.set(docId, next.then(() => undefined));
    return next;
  }, [o, docId, writeLocal]);

  const schedule = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { void flush(); }, AUTOSAVE_DELAY_MS);
  }, [flush]);

  const saveNow = useCallback(async () => {
    const saved = await flush(true);
    if (saved) {
      hasUnsavedEditRef.current = false;
      editBaseline.current = JSON.stringify({ data: docRef.current, base: baseRef.current, pending: false });
    }
    return saved;
  }, [flush]);

  useEffect(() => {
    const onEditingChange = (event: Event) => {
      const editing = (event as CustomEvent<boolean>).detail === true;
      if (editing && !pageEditingRef.current) {
        editBaseline.current = JSON.stringify({ data: docRef.current, base: baseRef.current, pending: false });
      }
      pageEditingRef.current = editing;
    };
    const onCancel = (event: Event) => {
      const request = (event as CustomEvent<{ restore: Array<() => void> }>).detail;
      const baseline = editBaseline.current;
      if (!request || !baseline) return;
      request.restore.push(() => {
        try { localStorage.setItem(lsKey, baseline); }
        catch (storageError) { console.error(`Failed to restore register draft "${lsKey}"`, storageError); }
        if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
        dirtyRef.current = false;
        hasUnsavedEditRef.current = false;
        pageEditingRef.current = false;
      });
    };
    const onSaveRequest = (event: Event) => {
      const request = (event as CustomEvent<{ promises: Promise<boolean>[] }>).detail;
      if (request && !o.readOnly && status !== 'loading' && status !== 'blocked') {
        request.promises.push(saveNow());
      }
    };
    window.addEventListener('portal-page-editing-changed', onEditingChange);
    window.addEventListener('portal-page-cancel', onCancel);
    window.addEventListener('portal-save-request', onSaveRequest);
    return () => {
      window.removeEventListener('portal-page-editing-changed', onEditingChange);
      window.removeEventListener('portal-page-cancel', onCancel);
      window.removeEventListener('portal-save-request', onSaveRequest);
    };
  }, [lsKey, o.readOnly, saveNow, status]);

  // ---------- LOAD ----------
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    (async () => {
      await writeQueues.get(docId);

      let local: any = null;
      try { local = JSON.parse(localStorage.getItem(lsKey) || 'null'); } catch { /* ignore */ }
      if (!Array.isArray(local?.data?.rows)) local = null;

      let remote: any = null;
      let cloudError = false;
      if (o.restGet) {
        try { remote = await o.restGet(`${COLLECTION}/${docId}`); }
        catch (e) { console.error(`Cloud load failed for ${docId}`, e); cloudError = true; }
      }
      if (cancelled) return;
      const cloud = Array.isArray(remote?.data?.rows) ? remote : null;

      const apply = (data: any, base: string) => {
        const next: RegisterDoc<R, M> = {
          rows: data ? data.rows.map((r: any) => ({ ...o.blankRow(), ...r })) : o.defaultRows(),
          meta: { ...o.defaultMeta, ...(data?.meta || {}) },
        };
        docRef.current = next;
        baseRef.current = base;
        setDoc(next);
      };
      conflictRef.current = false;
      dirtyRef.current = false;
      setNotice('');

      // Never show blank defaults when the cloud copy could not be read: saving them would overwrite real data.
      if (cloudError && !local) { setStatus('blocked'); return; }

      const resync = (data: any, base: string) => {
        apply(data, base);
        if (o.readOnly) { setStatus('ready'); return; }
        dirtyRef.current = true;
        setStatus('unsaved');
        schedule();
      };

      if (cloudError) {
        apply(local.data, local.base || '');
        dirtyRef.current = !!local.pending && !o.readOnly;
        setNotice('Cloud is unreachable. Showing the copy saved in this browser.');
        setStatus('error');
      } else if (local?.pending && !o.readOnly) {
        if (!cloud || cloud.updatedAt === local.base) {
          resync(local.data, local.base || '');
        } else {
          try { localStorage.setItem(`${lsKey}_unsynced_backup`, JSON.stringify(local)); } catch { /* ignore */ }
          apply(cloud.data, cloud.updatedAt || '');
          writeLocal(false);
          setNotice(`A newer cloud version was loaded. Your unsynced edits are backed up in this browser under "${lsKey}_unsynced_backup".`);
          setStatus('ready');
        }
      } else if (cloud) {
        apply(cloud.data, cloud.updatedAt || '');
        if (!o.readOnly) writeLocal(false);
        setStatus('ready');
      } else if (local) {
        if (o.restSet) resync(local.data, '');
        else { apply(local.data, ''); setStatus('ready'); }
      } else {
        apply(null, '');
        setStatus('ready');
      }
    })();
    return () => { cancelled = true; };
  }, [loadCount, o, docId, lsKey, schedule, writeLocal]);

  // Push pending edits when leaving the page/module, and retry when the connection returns.
  useEffect(() => {
    const onOnline = () => { void flush(); };
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onHide);
      void flush();
    };
  }, [flush]);

  // ---------- EDIT ----------
  const change = useCallback((fn: (d: RegisterDoc<R, M>) => RegisterDoc<R, M>, contentChange = true) => {
    let next = fn(docRef.current);
    if (contentChange && !o.readOnly) next = { ...next, meta: { ...next.meta, lastUpdated: today() } };
    docRef.current = next;
    setDoc(next);
    if (o.readOnly) return;            // viewers may tick rows for printing, but nothing is saved
    if (pageEditingRef.current) hasUnsavedEditRef.current = true;
    dirtyRef.current = true;
    versionRef.current += 1;
    writeLocal(true);                  // instant local auto-save
    setStatus(conflictRef.current ? 'conflict' : 'unsaved');
    if (!conflictRef.current) schedule();   // debounced cloud auto-save
  }, [o, schedule, writeLocal]);

  return {
    rows: doc.rows,
    meta: doc.meta,
    status,
    notice,
    ready: status !== 'loading' && status !== 'blocked',
    updateRow: (id: string, patch: Partial<R>) =>
      change(d => ({ ...d, rows: d.rows.map(r => (r.id === id ? { ...r, ...patch } : r)) })),
    addRow: () => change(d => ({ ...d, rows: [...d.rows, o.blankRow()] })),
    deleteRow: (id: string) => change(d => ({ ...d, rows: d.rows.filter(r => r.id !== id) })),
    updateMeta: (patch: Partial<M>) => change(d => ({ ...d, meta: { ...d.meta, ...patch } })),
    toggleRow: (id: string, selected: boolean) =>
      change(d => ({ ...d, rows: d.rows.map(r => (r.id === id ? { ...r, selected } : r)) }), false),
    toggleAll: (selected: boolean) =>
      change(d => ({ ...d, rows: d.rows.map(r => ({ ...r, selected })) }), false),
    saveNow,
    overwriteCloud: () => flush(true, true),
    reload: () => {
      if (conflictRef.current) {
        try { localStorage.setItem(`${lsKey}_unsynced_backup`, localStorage.getItem(lsKey) || ''); localStorage.removeItem(lsKey); } catch { /* ignore */ }
        dirtyRef.current = false;
      }
      setLoadCount(c => c + 1);
    },
  };
}

// ============================================================
// EXPORT (only the rows passed in are exported)
// ============================================================
export interface ExportCell { text: string; bg?: string; href?: string; center?: boolean }
export interface ExportSpec {
  title: string;
  unitName: string;
  address: string;
  info: string[];
  summary: string;
  heads: { label: string; width: string }[];
  rows: ExportCell[][];
  fileName: string;
  pageSize: 'A4' | 'A3';
  logoSrc?: string;
}

const esc = (s: unknown) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const cellHtml = (c: ExportCell) =>
  c.href ? `<a href="${esc(c.href)}">${esc(c.text)}</a>` : esc(c.text);

export const exportExcel = (s: ExportSpec) => {
  const n = s.heads.length;
  const line = (text: string, style: string) => `<tr><td colspan="${n}" style="${style}">${esc(text)}</td></tr>`;
  const third = Math.floor(n / 3);
  const sig = ['Prepared By', 'Reviewed By', 'Approved By']
    .map((t, i) => `<td colspan="${i === 2 ? n - third * 2 : third}" style="text-align:center;font-weight:bold">_______________________<br/>${t}</td>`).join('');
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"/></head><body>
    <table style="border-collapse:collapse;font-family:Arial;font-size:10pt">
    ${line(s.unitName, 'font-size:16pt;font-weight:bold;text-align:center')}
    ${line(s.address, 'text-align:center')}
    ${line(s.title, 'font-size:12pt;font-weight:bold;text-align:center')}
    ${line(s.info.join('   |   '), 'text-align:center')}
    ${line(s.summary, 'font-weight:bold')}
    <tr>${s.heads.map(h => `<th style="border:.5pt solid #000;background:#047857;color:#fff;width:${h.width}">${esc(h.label)}</th>`).join('')}</tr>
    ${s.rows.map(r => `<tr>${r.map(c => `<td style="border:.5pt solid #000;vertical-align:top;mso-number-format:'\\@';${c.bg ? `background:${c.bg};` : ''}${c.center ? 'text-align:center;' : ''}">${cellHtml(c)}</td>`).join('')}</tr>`).join('')}
    <tr><td colspan="${n}" style="height:45pt"></td></tr><tr>${sig}</tr>
    </table></body></html>`;
  const blob = new Blob(['﻿' + html], { type: 'application/vnd.ms-excel' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${s.fileName}.xls`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/** Returns false if the browser blocked the pop-up. */
export const printRegister = (s: ExportSpec): boolean => {
  const w = window.open('', '_blank', 'width=1200,height=800');
  if (!w) return false;
  let stored = '';
  try { stored = localStorage.getItem('corporate_brand_logo') || ''; } catch { /* ignore */ }
  const logo = new URL(s.logoSrc || stored || '/epyllion-logo.png', window.location.origin).href;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${esc(s.fileName)}</title><style>
    @page{size:${s.pageSize} landscape;margin:10mm}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font-family:Arial,sans-serif;font-size:9px;color:#111;margin:0}
    .hd{display:grid;grid-template-columns:200px 1fr 200px;align-items:start;gap:8px;border-bottom:2px solid #047857;padding-bottom:6px;margin-bottom:6px}
    .hd img{max-height:54px;max-width:190px}.mid{text-align:center}.info{font-size:10px;line-height:1.5}
    table{width:100%;border-collapse:collapse;table-layout:fixed}
    th,td{border:1px solid #444;padding:2px 4px;vertical-align:top;overflow-wrap:anywhere}
    th{background:#047857;color:#fff}thead{display:table-header-group}tr{break-inside:avoid}a{color:#065f46}
    .sig{margin-top:36px;display:flex;justify-content:space-between;break-inside:avoid}
    .sig div{width:26%;text-align:center;border-top:1px solid #000;padding-top:4px;font-weight:bold;font-size:11px}
    </style></head><body>
    <div class="hd">
      <div><img id="logo" src="${esc(logo)}" alt="Epyllion"/></div>
      <div class="mid"><div style="font-size:16px;font-weight:bold">${esc(s.unitName)}</div>
        <div style="font-size:11px">${esc(s.address)}</div>
        <div style="font-size:13px;font-weight:bold;margin-top:4px">${esc(s.title)}</div></div>
      <div class="info">${s.info.map(i => `<div>${esc(i)}</div>`).join('')}</div>
    </div>
    <div style="font-size:10px;margin-bottom:6px"><b>Summary:</b> ${esc(s.summary)}</div>
    <table><colgroup>${s.heads.map(h => `<col style="width:${h.width}"/>`).join('')}</colgroup>
    <thead><tr>${s.heads.map(h => `<th>${esc(h.label)}</th>`).join('')}</tr></thead>
    <tbody>${s.rows.map(r => `<tr>${r.map(c => `<td style="${c.bg ? `background:${c.bg};` : ''}${c.center ? 'text-align:center;' : ''}">${cellHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="sig"><div>Prepared By</div><div>Reviewed By</div><div>Approved By</div></div>
    </body></html>`);
  w.document.close();

  // Print once the logo has loaded (or failed, in which case show a text wordmark).
  let printed = false;
  const go = () => { if (!printed) { printed = true; setTimeout(() => { w.focus(); w.print(); }, 250); } };
  const img = w.document.getElementById('logo') as HTMLImageElement | null;
  const fallback = () => {
    if (img?.parentElement) img.parentElement.innerHTML = '<b style="font-size:20px;color:#047857">EPYLLION</b>';
    go();
  };
  if (!img) go();
  else if (img.complete) { if (img.naturalWidth) go(); else fallback(); }
  else { img.onload = go; img.onerror = fallback; setTimeout(go, 4000); }
  return true;
};

// ============================================================
// SHARED UI
// ============================================================
export const SaveBadge: React.FC<{ status: SaveStatus; readOnly: boolean }> = ({ status, readOnly }) => {
  if (readOnly) return <span className="text-xs font-semibold text-gray-500">View only</span>;
  const map: Record<SaveStatus, [string, string, React.ReactNode]> = {
    loading: ['Loading…', 'bg-gray-50 text-gray-600 border-gray-200', <Loader2 size={13} className="animate-spin" />],
    ready: ['Auto-save on', 'bg-gray-50 text-gray-600 border-gray-200', <CheckCircle2 size={13} />],
    unsaved: ['Saved on device • syncing…', 'bg-amber-50 text-amber-700 border-amber-200', <Loader2 size={13} />],
    saving: ['Saving…', 'bg-amber-50 text-amber-700 border-amber-200', <Loader2 size={13} className="animate-spin" />],
    saved: ['Saved to Cloud!', 'bg-green-100 text-green-800 border-green-300', <CheckCircle2 size={13} />],
    local: ['Saved on this device only (cloud not connected)', 'bg-amber-50 text-amber-800 border-amber-300', <CloudOff size={13} />],
    error: ['Cloud sync failed • click Save Data to retry', 'bg-red-50 text-red-700 border-red-200', <CloudOff size={13} />],
    conflict: ['Not saved to cloud • newer version exists', 'bg-red-50 text-red-700 border-red-200', <AlertTriangle size={13} />],
    blocked: ['Cloud load failed', 'bg-red-50 text-red-700 border-red-200', <CloudOff size={13} />],
  };
  const [text, cls, icon] = map[status];
  return (
    <span role="status" className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold ${cls}`}>
      {icon} {text}
    </span>
  );
};

interface ActionBarProps {
  status: SaveStatus;
  readOnly: boolean;
  ready: boolean;
  selectedCount: number;
  totalCount: number;
  onSave: () => void;
  onPrint: () => void;
  onExcel: () => void;
}

export const ActionBar: React.FC<ActionBarProps> = p => {
  const noExport = !p.ready || p.selectedCount === 0;
  const btn = 'flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SaveBadge status={p.status} readOnly={p.readOnly} />
      <span className="text-[11px] font-semibold text-gray-500">{p.selectedCount} of {p.totalCount} ticked for export</span>
      <button type="button" onClick={p.onPrint} disabled={noExport} className={btn}><Printer size={14} /> Print / PDF</button>
      <button type="button" onClick={p.onExcel} disabled={noExport} className={btn}><FileSpreadsheet size={14} /> Excel Export</button>
      {!p.readOnly && (
        <button type="button" onClick={p.onSave} disabled={!p.ready || p.status === 'saving'}
          className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm disabled:opacity-50">
          <Save size={14} /> Save Data
        </button>
      )}
    </div>
  );
};

export const Alerts: React.FC<{
  status: SaveStatus; notice: string; extra?: string; onReload: () => void; onOverwrite: () => void;
}> = ({ status, notice, extra, onReload, onOverwrite }) => (
  <>
    {(notice || extra) && (
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800">{extra || notice}</div>
    )}
    {status === 'blocked' && (
      <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 flex flex-wrap items-center gap-3">
        The register could not be loaded from the cloud, so editing is locked to protect your saved data.
        <button type="button" onClick={onReload} className="px-3 py-1 rounded-lg bg-red-600 text-white">Retry</button>
      </div>
    )}
    {status === 'conflict' && (
      <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 flex flex-wrap items-center gap-3">
        This register was changed elsewhere (another user, tab or device) after you opened it.
        <button type="button" onClick={onReload} className="px-3 py-1 rounded-lg bg-white border border-red-300">Load latest (discard my changes)</button>
        <button type="button" onClick={() => { if (window.confirm('Replace the newer cloud version with what is on your screen?')) onOverwrite(); }}
          className="px-3 py-1 rounded-lg bg-red-600 text-white">Overwrite with mine</button>
      </div>
    )}
  </>
);

export const Kpi: React.FC<{ label: string; value: React.ReactNode; icon: React.ReactNode; cls: string }> = ({ label, value, icon, cls }) => (
  <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${cls}`}>
    <div className="shrink-0">{icon}</div>
    <div>
      <div className="text-2xl font-extrabold leading-none">{value}</div>
      <div className="text-[11px] font-semibold uppercase tracking-wide mt-1">{label}</div>
    </div>
  </div>
);

export const MetaItem: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <label className={`block ${className || ''}`}>
    <span className="block text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-0.5">{label}</span>
    <span className="block text-xs font-semibold text-gray-800">{children}</span>
  </label>
);

export const SelectAllHeader: React.FC<{ selected: number; total: number; disabled: boolean; onChange: (v: boolean) => void }> = ({ selected, total, disabled, onChange }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = selected > 0 && selected < total; }, [selected, total]);
  return (
    <th className="px-2 py-2 w-14 text-center">
      <div className="flex flex-col items-center gap-1">
        <span>Print?</span>
        <input ref={ref} type="checkbox" aria-label="Select or deselect all rows" title="Select / Deselect All"
          disabled={disabled} checked={total > 0 && selected === total} onChange={e => onChange(e.target.checked)}
          className="h-4 w-4 accent-emerald-400 cursor-pointer" />
      </div>
    </th>
  );
};