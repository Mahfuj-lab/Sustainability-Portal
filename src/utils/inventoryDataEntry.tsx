import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type InventoryRestSet = (collectionId: string, documentId: string, data: any) => Promise<any>;
export type InventoryRestGet = (path: string) => Promise<any>;

const INVENTORY_DOC_META_KEYS = new Set(['id', 'unit', 'year', 'moduleId', 'updatedAt']);

export const extractInventoryPayload = (doc: any): any => {
  if (!doc || typeof doc !== 'object') return null;
  const hasDomainFieldsOutsideData = Object.keys(doc).some(
    (key) => !INVENTORY_DOC_META_KEYS.has(key) && key !== 'data',
  );
  if (doc.data !== undefined && (!hasDomainFieldsOutsideData || doc.moduleId !== undefined)) {
    return doc.data;
  }
  const stripped: Record<string, any> = {};
  Object.keys(doc).forEach((key) => {
    if (!INVENTORY_DOC_META_KEYS.has(key)) stripped[key] = doc[key];
  });
  return Object.keys(stripped).length > 0 ? stripped : (doc.data ?? null);
};

interface LoadInventoryPayloadOptions {
  unit: string;
  year: string | number;
  moduleId: string;
  storageKey: string;
  restGet?: InventoryRestGet;
}

export async function loadInventoryPayload({
  unit,
  year,
  moduleId,
  storageKey,
  restGet,
}: LoadInventoryPayloadOptions): Promise<any> {
  if (restGet && unit && year !== '' && year !== undefined && year !== null) {
    try {
      const doc = await restGet(`inventory_data/${unit}_${year}_${moduleId}`);
      const payload = extractInventoryPayload(doc);
      if (payload !== null && payload !== undefined) {
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(storageKey, JSON.stringify(payload));
          }
        } catch {
          /* storage may be full / unavailable */
        }
        return payload;
      }
    } catch (e) {
      console.error(`Failed to load Firestore inventory_data/${unit}_${year}_${moduleId}`, e);
    }
  }

  try {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem(storageKey);
      if (stored) return JSON.parse(stored);
    }
  } catch (e) {
    console.error(`Failed to load localStorage draft "${storageKey}"`, e);
  }
  return null;
}

type GridControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const GRID_EDITABLE_CONTROL_SELECTOR =
  'input:not([disabled]):not([readonly]):not([type="checkbox"]):not([type="radio"]):not([type="button"]),textarea:not([disabled]):not([readonly]),select:not([disabled])';
const isGridControl = (target: EventTarget | null): target is GridControl =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
const isNumericInput = (input: GridControl): input is HTMLInputElement =>
  input instanceof HTMLInputElement
  && (input.type === 'number' || input.inputMode === 'decimal' || input.dataset.numeric === 'true');

export const normalizeNumericInput = (raw: string, precision = 2): string | null => {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const compact = trimmed.replace(/,/g, '').replace(/\s/g, '');
  const match = compact.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
  if (!match) return null;
  const numberIndex = match.index ?? 0;
  const prefix = compact.slice(0, numberIndex);
  const suffix = compact.slice(numberIndex + match[0].length);
  const unitOrCurrency = /^[a-z$€£¥₹৳%/²³·]*$/i;
  if (!unitOrCurrency.test(prefix) || !unitOrCurrency.test(suffix)) return null;
  const cleaned = match[0];

  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  if (value < 0) return null;

  const fraction = cleaned.split('.')[1];
  if (fraction && fraction.length > precision) return value.toFixed(precision);
  return cleaned.startsWith('.') ? `0${cleaned}` : cleaned;
};

const setNativeInputValue = (input: GridControl, value: string): void => {
  const prototype = input instanceof HTMLInputElement
    ? HTMLInputElement.prototype
    : input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLSelectElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  if (input instanceof HTMLSelectElement) input.dispatchEvent(new Event('change', { bubbles: true }));
};

export function useInventoryGrid() {
  const [error, setError] = useState('');
  const [pageEditing, setPageEditing] = useState(false);
  const [bulkOperationsEnabled, setBulkOperationsEnabled] = useState(() => {
    try { return localStorage.getItem('portal_bulk_operations') === 'true'; } catch { return false; }
  });
  const errorTimer = useRef<number | undefined>(undefined);
  const selection = useRef<{ table: HTMLTableElement; inputs: GridControl[]; kind: 'row' | 'column'; rows: HTMLTableRowElement[] } | null>(null);
  const highlightedCells = useRef<HTMLElement[]>([]);
  const bulkEditingEnabled = bulkOperationsEnabled && pageEditing;

  const reportError = useCallback((message: string) => {
    setError(message);
    if (errorTimer.current !== undefined) window.clearTimeout(errorTimer.current);
    errorTimer.current = window.setTimeout(() => setError(''), 5000);
  }, []);

  useEffect(() => () => {
    if (errorTimer.current !== undefined) window.clearTimeout(errorTimer.current);
    highlightedCells.current.forEach((element) => { element.style.boxShadow = ''; });
  }, []);

  useEffect(() => {
    const updateSetting = () => {
      try { setBulkOperationsEnabled(localStorage.getItem('portal_bulk_operations') === 'true'); } catch { setBulkOperationsEnabled(false); }
    };
    const updateEditing = (event: Event) => {
      setPageEditing((event as CustomEvent<boolean>).detail === true);
      setSelection(null);
    };
    window.addEventListener('storage', updateSetting);
    window.addEventListener('portal-bulk-operations-changed', updateSetting);
    window.addEventListener('portal-page-editing-changed', updateEditing);
    return () => {
      window.removeEventListener('storage', updateSetting);
      window.removeEventListener('portal-bulk-operations-changed', updateSetting);
      window.removeEventListener('portal-page-editing-changed', updateEditing);
    };
  }, []);

  const setSelection = useCallback((next: typeof selection.current) => {
    highlightedCells.current.forEach((element) => { element.style.boxShadow = ''; });
    selection.current = next;
    highlightedCells.current = [];
    window.dispatchEvent(new CustomEvent('portal-grid-selection', {
      detail: next ? { kind: next.kind, count: next.inputs.length, rowCount: next.rows.length } : null,
    }));
    if (!next) return;
    next.inputs.forEach((input) => {
      const cell = input.closest<HTMLElement>('td, th');
      if (cell) {
        cell.style.boxShadow = 'inset 0 0 0 2px #059669';
        highlightedCells.current.push(cell);
      }
    });
  }, []);

  const onClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (!bulkEditingEnabled) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('button, input, select, textarea')) {
      if (target.closest('input, select, textarea')) setSelection(null);
      return;
    }
    const table = target.closest('table');
    const cell = target.closest('td, th');
    if (!table || !cell) return;

    if (cell instanceof HTMLTableCellElement && cell.tagName === 'TH') {
      const { left, right } = cell.getBoundingClientRect();
      const inputs = Array.from(table.querySelectorAll<GridControl>(`tbody ${GRID_EDITABLE_CONTROL_SELECTOR}`))
        .filter((input) => {
          const rect = input.getBoundingClientRect();
          const center = rect.left + rect.width / 2;
          return center >= left && center <= right;
        });
      if (inputs.length) {
        setSelection({ table, inputs, kind: 'column', rows: [] });
        cell.tabIndex = 0;
        cell.focus();
      }
      return;
    }

    if (cell.tagName === 'TD' && !target.closest('input, button, select, textarea')) {
      const row = cell.closest('tr');
      if (row && cell instanceof HTMLElement) {
        const current = selection.current;
        const rows = event.ctrlKey || event.metaKey
          ? current?.kind === 'row' && current.table === table
            ? current.rows.includes(row) ? current.rows.filter(item => item !== row) : [...current.rows, row]
            : [row]
          : [row];
        const inputs = rows.flatMap(selectedRow =>
          Array.from(selectedRow.querySelectorAll<GridControl>(GRID_EDITABLE_CONTROL_SELECTOR)),
        );
        if (inputs.length) {
          setSelection({ table, inputs, kind: 'row', rows });
        } else {
          setSelection(null);
        }
        cell.tabIndex = 0;
        cell.focus();
      }
    }
  }, [bulkEditingEnabled, setSelection]);

  const onCopy = useCallback((event: React.ClipboardEvent<HTMLElement>) => {
    const current = selection.current;
    if (!bulkEditingEnabled || !current) return;
    event.preventDefault();
    if (current.kind === 'row' && current.rows.length > 1) {
      const values = current.rows.map(row =>
        Array.from(row.querySelectorAll<GridControl>(GRID_EDITABLE_CONTROL_SELECTOR)).map(input => input.value).join('\t'),
      );
      event.clipboardData.setData('text/plain', values.join('\n'));
      return;
    }
    const values = current.inputs.map((input) => input.value);
    event.clipboardData.setData('text/plain', current.kind === 'column' ? values.join('\n') : values.join('\t'));
  }, [bulkEditingEnabled]);

  const onPaste = useCallback((event: React.ClipboardEvent<HTMLElement>) => {
    const text = event.clipboardData.getData('text/plain');
    if (!bulkEditingEnabled) {
      // Leave native paste intact so line breaks and tabs stay in the focused cell.
      return;
    }
    const target = event.target;
    const current = selection.current;
    const controlTarget = isGridControl(target) ? target : null;
    const table = current?.table ?? controlTarget?.closest('table') ?? null;
    const cell = controlTarget?.closest('td, th') ?? null;
    if (!table || (!current && (!controlTarget || !cell)) || (!current && !/[\t\r\n]/.test(text))) return;

    event.preventDefault();
    const matrix = text.replace(/\r/g, '').split('\n');
    if (matrix[matrix.length - 1] === '') matrix.pop();
    if (current?.kind === 'column') {
      const values = matrix.map((row) => row.split('\t')[0] ?? '');
      current.inputs.forEach((destination, index) => {
        const value = values[index];
        if (value === undefined) return;
        let nextValue = value;
        if (isNumericInput(destination)) {
          const normalized = normalizeNumericInput(value, Number(destination.dataset.decimals || 2));
          if (normalized === null) {
            reportError(value.trim().startsWith('-') ? 'Negative value not allowed' : 'Invalid text pasted in numeric cell');
            return;
          }
          nextValue = normalized;
        }
        setNativeInputValue(destination, nextValue);
      });
      current.inputs[0]?.focus();
      return;
    }

    if (current?.kind === 'row') {
      const values = matrix.flatMap(row => row.split('\t'));
      current.inputs.forEach((destination, index) => {
        const value = values[index];
        if (value === undefined) return;
        let nextValue = value;
        if (isNumericInput(destination)) {
          const normalized = normalizeNumericInput(value, Number(destination.dataset.decimals || 2));
          if (normalized === null) {
            reportError(value.trim().startsWith('-') ? 'Negative value not allowed' : 'Invalid text pasted in numeric cell');
            return;
          }
          nextValue = normalized;
        }
        setNativeInputValue(destination, nextValue);
      });
      current.inputs[0]?.focus();
      return;
    }

    if (!controlTarget || !cell) return;
    const startRow = (cell.parentElement as HTMLTableRowElement).rowIndex;
    const startColumn = (cell as HTMLTableCellElement).cellIndex;
    const pastedInputs: GridControl[] = [];

    matrix.forEach((rowText, rowOffset) => {
      const row = table.rows[startRow + rowOffset];
      if (!row) return;
      rowText.split('\t').forEach((value, columnOffset) => {
        const destination = row.cells[startColumn + columnOffset]?.querySelector<GridControl>(GRID_EDITABLE_CONTROL_SELECTOR);
        if (!destination || destination.disabled) return;

        let nextValue = value;
        if (isNumericInput(destination)) {
          const precision = Number(destination.dataset.decimals || 2);
          const normalized = normalizeNumericInput(value, precision);
          if (normalized === null) {
            reportError(value.trim().startsWith('-') ? 'Negative value not allowed' : 'Invalid text pasted in numeric cell');
            return;
          }
          nextValue = normalized;
        }

        setNativeInputValue(destination, nextValue);
        pastedInputs.push(destination);
      });
    });
    pastedInputs[pastedInputs.length - 1]?.focus();
  }, [bulkEditingEnabled, reportError]);

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (bulkEditingEnabled && (event.key === 'Delete' || event.key === 'Backspace') && selection.current) {
      event.preventDefault();
      selection.current.inputs.forEach((input) => setNativeInputValue(input, ''));
      return;
    }
    if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const table = target.closest('table');
    const cell = target.closest('td, th');
    if (!table || !cell) return;

    event.preventDefault();
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    const rowIndex = (cell.parentElement as HTMLTableRowElement).rowIndex;
    const columnIndex = (cell as HTMLTableCellElement).cellIndex;
    for (let nextRow = rowIndex + direction; nextRow >= 0 && nextRow < table.rows.length; nextRow += direction) {
      const next = table.rows[nextRow].cells[columnIndex]?.querySelector<HTMLInputElement>('input:not([disabled]):not([readonly])');
      if (next) {
        next.focus();
        next.scrollIntoView({ block: 'nearest' });
        return;
      }
    }
  }, [bulkEditingEnabled]);

  useEffect(() => {
    const onGridAction = (event: Event) => {
      const request = (event as CustomEvent<{ action: 'copy' | 'clear' | 'delete'; promises: Promise<boolean>[] }>).detail;
      const current = selection.current;
      if (!request || !current || !bulkEditingEnabled) return;
      if (request.action === 'clear') {
        current.inputs.forEach((input) => setNativeInputValue(input, ''));
        return;
      }
      if (request.action === 'delete') {
        const rows = current.kind === 'row' ? current.rows : [];
        if (!rows.length) {
          reportError('Select one or more table rows before deleting.');
          return;
        }
        let deleted = 0;
        rows.forEach(row => {
          const deleteButton = row.querySelector<HTMLButtonElement>(
            'button[title*="delete" i], button[aria-label*="delete" i], button[data-grid-row-delete]',
          );
          if (deleteButton && !deleteButton.disabled) {
            deleteButton.click();
            deleted += 1;
          }
        });
        if (deleted !== rows.length) reportError('One or more selected rows cannot be deleted from this table.');
        setSelection(null);
        return;
      }
      if (navigator.clipboard?.writeText) {
        const text = current.kind === 'row' && current.rows.length > 1
          ? current.rows.map(row =>
            Array.from(row.querySelectorAll<GridControl>(GRID_EDITABLE_CONTROL_SELECTOR)).map(input => input.value).join('\t'),
          ).join('\n')
          : current.inputs.map((input) => input.value).join(current.kind === 'column' ? '\n' : '\t');
        request.promises.push(navigator.clipboard.writeText(text).then(() => true));
      } else {
        reportError('Clipboard access is unavailable in this browser.');
        request.promises.push(Promise.resolve(false));
      }
    };
    window.addEventListener('portal-grid-action', onGridAction);
    return () => window.removeEventListener('portal-grid-action', onGridAction);
  }, [bulkEditingEnabled, reportError, setSelection]);

  return { gridHandlers: { onClick, onCopy, onPaste, onKeyDown }, gridError: error, reportGridError: reportError };
}

interface HybridAutoSaveOptions {
  unit: string;
  year: string | number;
  moduleId: string;
  storageKey: string;
  payload: any;
  restGet?: InventoryRestGet;
  restSet?: InventoryRestSet;
  enabled?: boolean;
  ready?: boolean;
}

export function useHybridAutoSave({
  unit,
  year,
  moduleId,
  storageKey,
  payload,
  restGet,
  restSet,
  enabled = true,
  ready = true,
}: HybridAutoSaveOptions) {
  const [status, setStatus] = useState('All changes auto-saved');
  const [error, setError] = useState('');
  const [pageEditing, setPageEditing] = useState(false);
  const pageEditingRef = useRef(false);
  const serializedPayload = useMemo(() => JSON.stringify(payload), [payload]);
  const latest = useRef({ payload, serializedPayload, storageKey, unit, year, moduleId });
  const editBaseline = useRef<{ storageKey: string; serializedPayload: string } | null>(null);
  const lastSignature = useRef({ storageKey: '', signature: '' });
  const confirmedOverwrite = useRef(new Set<string>());
  const cancelledOverwrite = useRef(new Set<string>());
  const localDraftAvailable = useRef(true);
  latest.current = { payload, serializedPayload, storageKey, unit, year, moduleId };

  const persistLocal = useCallback((snapshot: typeof latest.current, notify = false) => {
    try {
      localStorage.setItem(snapshot.storageKey, snapshot.serializedPayload);
      localDraftAvailable.current = true;
      setError((current) => current.startsWith('Local draft save failed:') ? '' : current);
      if (notify) {
        window.dispatchEvent(new CustomEvent('inventory-data-changed', {
          detail: { unit: snapshot.unit, year: snapshot.year, moduleId: snapshot.moduleId },
        }));
      }
      return true;
    } catch (e) {
      localDraftAvailable.current = false;
      setStatus('Local draft save failed');
      setError(e instanceof Error ? `Local draft save failed: ${e.message}` : 'Local draft save failed.');
      return false;
    }
  }, []);

  const syncToFirestore = useCallback(async (snapshot: typeof latest.current, manual = false): Promise<boolean> => {
    if (pageEditingRef.current && !manual) return false;
    if (!restSet) {
      setStatus('Save failed');
      setError('Firestore sync is not configured for this module.');
      return false;
    }
    setStatus('Saving...');
    try {
      const documentId = `${snapshot.unit}_${snapshot.year}_${snapshot.moduleId}`;
      if (cancelledOverwrite.current.has(documentId)) {
        if (!manual) {
          setStatus('Overwrite cancelled - draft saved locally');
          return false;
        }
        cancelledOverwrite.current.delete(documentId);
      }
      if (manual && restGet && !confirmedOverwrite.current.has(documentId)) {
        const existing = await restGet(`inventory_data/${documentId}`);
        if (existing && !window.confirm(
          `Saved inventory data already exists for ${snapshot.unit}, ${snapshot.year} (${snapshot.moduleId}). Overwrite it with these changes?`
        )) {
          cancelledOverwrite.current.add(documentId);
          setStatus('Overwrite cancelled - draft saved locally');
          setError('');
          return false;
        }
        confirmedOverwrite.current.add(documentId);
      }
      await restSet('inventory_data', documentId, {
        unit: snapshot.unit,
        year: String(snapshot.year),
        moduleId: snapshot.moduleId,
        data: snapshot.payload,
        updatedAt: new Date().toISOString(),
      });
      setStatus('All changes auto-saved');
      setError((current) => current.startsWith('Local draft save failed:') ? current : '');
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/403|permission.?denied|unauthori[sz]ed/i.test(message)) {
        setStatus('Permission denied by Admin');
        setError(message);
      } else if (!navigator.onLine || /network|fetch failed|load failed/i.test(message)) {
        if (!localDraftAvailable.current) {
          setStatus('Save failed');
          setError('Network offline and the local draft could not be saved.');
          return false;
        }
        setStatus('Offline draft saved - will sync when online');
        setError('');
      } else {
        setStatus('Save failed');
        setError(`Could not sync data: ${message}`);
      }
      return false;
    }
  }, [restGet, restSet]);

  useEffect(() => {
    if (!enabled || !ready) {
      if (!ready && lastSignature.current.storageKey === storageKey) {
        lastSignature.current = { storageKey: '', signature: '' };
      }
      return;
    }
    const snapshot = latest.current;
    if (lastSignature.current.storageKey !== storageKey) {
      lastSignature.current = { storageKey, signature: serializedPayload };
      return;
    }
    if (lastSignature.current.signature === serializedPayload) return;

    lastSignature.current.signature = serializedPayload;
    persistLocal(snapshot, true);
    if (pageEditing) {
      setStatus('Unsaved changes');
      return;
    }
    setStatus('Saving...');
    const timer = window.setTimeout(() => { void syncToFirestore(snapshot); }, 2000);
    return () => window.clearTimeout(timer);
  }, [enabled, ready, pageEditing, storageKey, serializedPayload, persistLocal, syncToFirestore]);

  useEffect(() => {
    if (!enabled || !ready) return;
    const timer = window.setInterval(() => { persistLocal(latest.current); }, 3000);
    return () => window.clearInterval(timer);
  }, [enabled, ready, persistLocal]);

  useEffect(() => {
    const retry = () => {
      if (enabled && ready && !pageEditingRef.current && status.startsWith('Offline')) void syncToFirestore(latest.current);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [enabled, ready, status, syncToFirestore]);

  const saveNow = useCallback(async () => {
    const snapshot = latest.current;
    const savedLocally = persistLocal(snapshot, true);
    const synced = await syncToFirestore(snapshot, true);
    if (savedLocally && synced) {
      editBaseline.current = { storageKey: snapshot.storageKey, serializedPayload: snapshot.serializedPayload };
    }
    return savedLocally && synced;
  }, [persistLocal, syncToFirestore]);

  useEffect(() => {
    const onEditingChange = (event: Event) => {
      const editing = (event as CustomEvent<boolean>).detail === true;
      if (editing && !pageEditingRef.current && enabled && ready) {
        editBaseline.current = {
          storageKey: latest.current.storageKey,
          serializedPayload: latest.current.serializedPayload,
        };
      }
      pageEditingRef.current = editing;
      setPageEditing(editing);
    };
    const onCancel = (event: Event) => {
      const request = (event as CustomEvent<{ restore: Array<() => void> }>).detail;
      const baseline = editBaseline.current;
      if (!request || !baseline) return;
      request.restore.push(() => {
        try { localStorage.setItem(baseline.storageKey, baseline.serializedPayload); }
        catch (storageError) { console.error(`Failed to restore local draft "${baseline.storageKey}"`, storageError); }
        pageEditingRef.current = false;
        setPageEditing(false);
      });
    };
    window.addEventListener('portal-page-editing-changed', onEditingChange);
    window.addEventListener('portal-page-cancel', onCancel);
    return () => {
      window.removeEventListener('portal-page-editing-changed', onEditingChange);
      window.removeEventListener('portal-page-cancel', onCancel);
    };
  }, [enabled, ready]);

  useEffect(() => {
    const onSaveRequest = (event: Event) => {
      const request = (event as CustomEvent<{ promises: Promise<boolean>[] }>).detail;
      if (request && enabled && ready) request.promises.push(saveNow());
    };
    window.addEventListener('portal-save-request', onSaveRequest);
    return () => window.removeEventListener('portal-save-request', onSaveRequest);
  }, [enabled, ready, saveNow]);

  return { status: enabled ? status : 'Read-only', error, saveNow };
}

export const InventorySaveStatus: React.FC<{ status: string; error?: string; gridError?: string }> = ({
  status,
  error,
  gridError,
}) => (
  <div className="flex flex-col gap-1 text-[11px]" role="status" aria-live="polite">
    <span className={
      status.includes('Permission') || status === 'Save failed' || status === 'Local draft save failed'
        ? 'text-red-700'
        : status.startsWith('Offline') || status.startsWith('Overwrite cancelled')
          ? 'text-amber-700'
          : 'text-emerald-700'
    }>
      {status}
    </span>
    {(error || gridError) && <span className="text-red-700">{gridError || error}</span>}
  </div>
);
