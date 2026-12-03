import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';

type CalendarTag = 'Company Holiday / Off-Day' | 'Audit Date' | 'Submission Deadline' | 'Buyer Mail' | 'Note';

interface CalendarEntry {
  id: string;
  unit: string;
  date: string;
  note: string;
  tag: CalendarTag;
  notify: boolean;
}

interface CalendarDraft {
  date: string;
  note: string;
  tag: CalendarTag;
  notify: boolean;
  existingId?: string;
}

interface CorporateCalendarProps {
  selectedUnit: string;
  unitFullName: string;
  selectedYear: string;
  userRole: string;
  pageEditing: boolean;
  restList: (collectionId: string) => Promise<any[]>;
  restSet: (collectionId: string, docId: string, data: any) => Promise<any>;
}

const TAGS: CalendarTag[] = ['Company Holiday / Off-Day', 'Audit Date', 'Submission Deadline', 'Buyer Mail', 'Note'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const localDateKey = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const normalizeEntry = (raw: any): CalendarEntry | null => {
  const date = String(raw?.date || raw?.start || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const rawTag = String(raw?.tag || raw?.kind || '').toLowerCase();
  const tag: CalendarTag = /holiday|off/.test(rawTag) ? 'Company Holiday / Off-Day'
    : /audit/.test(rawTag) ? 'Audit Date'
      : /submission|deadline/.test(rawTag) ? 'Submission Deadline'
        : /buyer|mail/.test(rawTag) ? 'Buyer Mail'
          : 'Note';
  return {
    id: String(raw?.id || ''),
    unit: String(raw?.unit || 'All Units'),
    date,
    note: String(raw?.note || raw?.title || raw?.description || ''),
    tag,
    notify: raw?.notify === true || raw?.notify === 'Yes',
  };
};

const CorporateCalendar: React.FC<CorporateCalendarProps> = ({
  selectedUnit, unitFullName, selectedYear, userRole, pageEditing, restList, restSet,
}) => {
  const now = new Date();
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [entries, setEntries] = useState<CalendarEntry[]>([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<CalendarDraft | null>(null);
  const entriesRef = useRef(entries);
  const baselineRef = useRef<CalendarEntry[]>([]);
  const dirtyRef = useRef(false);
  const previousEditingRef = useRef(false);
  const savePendingChangesRef = useRef<() => Promise<boolean>>(async () => true);
  const activeUnit = selectedUnit === 'Epyllion Group' ? 'All Units' : selectedUnit;
  const isGroup = selectedUnit === 'Epyllion Group';
  const canEdit = userRole === 'admin' || userRole === 'super_admin' || userRole === 'editor';

  entriesRef.current = entries;

  useEffect(() => {
    if (pageEditing && !previousEditingRef.current) baselineRef.current = entriesRef.current;
    previousEditingRef.current = pageEditing;
  }, [pageEditing]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void restList('portal_calendar_events').then(raw => {
      if (!active) return;
      const loaded = raw.map(normalizeEntry).filter((entry): entry is CalendarEntry => entry !== null);
      setEntries(loaded);
      entriesRef.current = loaded;
      baselineRef.current = loaded;
      dirtyRef.current = false;
      setDirty(false);
    }).catch(loadError => {
      if (!active) return;
      console.error('Could not load corporate calendar events.', loadError);
      setError(loadError instanceof Error ? loadError.message : 'Could not load calendar events.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [restList]);

  useEffect(() => {
    const onCancel = (event: Event) => {
      const request = event as CustomEvent<{ restore: Array<() => void> }>;
      request.detail.restore.push(() => {
        setEntries(baselineRef.current);
        entriesRef.current = baselineRef.current;
        dirtyRef.current = false;
        setDirty(false);
        setDraft(null);
      });
    };
    const onSaveRequest = (event: Event) => {
      const request = event as CustomEvent<{ promises: Promise<boolean>[] }>;
      request.detail.promises.push(savePendingChangesRef.current());
    };
    window.addEventListener('portal-page-cancel', onCancel);
    window.addEventListener('portal-save-request', onSaveRequest);
    return () => {
      window.removeEventListener('portal-page-cancel', onCancel);
      window.removeEventListener('portal-save-request', onSaveRequest);
    };
  }, []);

  const savePendingChanges = useCallback(async (): Promise<boolean> => {
    if (!dirtyRef.current) return true;
    setSaving(true);
    setError('');
    try {
      const scopedEntries = entriesRef.current.filter(entry => entry.unit === activeUnit || entry.unit === 'All Units');
      await Promise.all(scopedEntries.map(entry => restSet('portal_calendar_events', entry.id, {
        ...entry,
        title: entry.note || entry.tag,
        type: entry.tag,
        kind: entry.tag === 'Company Holiday / Off-Day' ? 'off' : entry.tag === 'Audit Date' ? 'audit' : 'other',
        notify: entry.notify,
        updatedAt: new Date().toISOString(),
      })));
      baselineRef.current = entriesRef.current;
      dirtyRef.current = false;
      setDirty(false);
      window.dispatchEvent(new CustomEvent('portal-calendar-events-changed'));
      window.dispatchEvent(new CustomEvent('inventory-data-changed'));
      return true;
    } catch (saveError) {
      console.error('Could not save corporate calendar events.', saveError);
      setError(saveError instanceof Error ? saveError.message : 'Could not save calendar events.');
      return false;
    } finally {
      setSaving(false);
    }
  }, [activeUnit, restSet]);
  savePendingChangesRef.current = savePendingChanges;

  const monthEntries = useMemo(() => entries
    .filter(entry => (isGroup || entry.unit === activeUnit || entry.unit === 'All Units')
      && entry.date.startsWith(`${visibleMonth.getFullYear()}-${String(visibleMonth.getMonth() + 1).padStart(2, '0')}-`))
    .sort((a, b) => a.date.localeCompare(b.date)), [entries, activeUnit, isGroup, visibleMonth]);
  const entriesByDate = useMemo(() => {
    const grouped = new Map<string, CalendarEntry[]>();
    monthEntries.forEach(entry => grouped.set(entry.date, [...(grouped.get(entry.date) || []), entry]));
    return grouped;
  }, [monthEntries]);
  const firstDay = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay();
  const dayCount = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstDay }, () => null),
    ...Array.from({ length: dayCount }, (_, index) => index + 1),
  ];

  const openDate = (day: number) => {
    if (!pageEditing || !canEdit) return;
    const date = localDateKey(visibleMonth.getFullYear(), visibleMonth.getMonth(), day);
    const existing = (entriesByDate.get(date) || []).find(entry => entry.unit === activeUnit)
      || (entriesByDate.get(date) || []).find(entry => entry.unit === 'All Units');
    setDraft(existing
      ? { date, note: existing.note, tag: existing.tag, notify: existing.notify, existingId: existing.id }
      : { date, note: '', tag: 'Note', notify: false });
  };

  const saveDraft = () => {
    if (!draft) return;
    const id = draft.existingId || `calendar_${activeUnit.replace(/\s+/g, '_')}_${draft.date}`;
    const nextEntry: CalendarEntry = {
      id,
      unit: activeUnit,
      date: draft.date,
      note: draft.note.trim(),
      tag: draft.tag,
      notify: draft.notify,
    };
    const next = [...entriesRef.current.filter(entry => entry.id !== id), nextEntry];
    entriesRef.current = next;
    dirtyRef.current = true;
    setEntries(next);
    setDirty(true);
    setDraft(null);
    setError('');
  };

  const changeMonth = (delta: number) => setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  const title = visibleMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
              <CalendarDays size={15} /> Corporate Calendar
            </div>
            <h2 className="mt-1 text-xl font-extrabold text-slate-800">Company Events &amp; Compliance Dates</h2>
            <p className="mt-1 text-xs text-slate-500">{unitFullName} ({selectedUnit}) • Calendar year {visibleMonth.getFullYear()} • Portal year {selectedYear}</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => changeMonth(-1)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">◀ Previous Month</button>
            <button type="button" onClick={() => changeMonth(1)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Next Month ▶</button>
          </div>
        </div>
        {error && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        {dirty && <p className="mt-3 text-[11px] font-semibold text-amber-700">{saving ? 'Saving calendar…' : 'Unsaved date notes — use Save Data above to publish changes.'}</p>}
        {loading ? <p className="py-12 text-center text-sm text-slate-500">Loading calendar events…</p> : (
          <div className="mt-5">
            <h3 className="mb-3 text-center text-lg font-extrabold text-slate-800">{title}</h3>
            <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-slate-200">
              {WEEKDAYS.map((day, index) => (
                <div key={day} className={`border-b border-slate-200 px-1 py-2 text-center text-[10px] font-extrabold uppercase ${index === 5 ? 'bg-yellow-200 text-yellow-950' : 'bg-slate-50 text-slate-500'}`}>
                  <span className="hidden sm:inline">{day}</span><span className="sm:hidden">{day[0]}</span>
                </div>
              ))}
              {cells.map((day, index) => {
                const date = day ? localDateKey(visibleMonth.getFullYear(), visibleMonth.getMonth(), day) : '';
                const dayEntries = date ? entriesByDate.get(date) || [] : [];
                const isHoliday = dayEntries.some(entry => entry.tag === 'Company Holiday / Off-Day');
                return (
                  <div key={date || `blank-${index}`} onDoubleClick={() => day && openDate(day)}
                    title={day && pageEditing ? 'Double-click to add or edit a date note' : undefined}
                    className={`min-h-[82px] border-b border-r border-slate-200 p-1.5 sm:min-h-[108px] ${index % 7 === 5 ? 'bg-yellow-50' : 'bg-white'} ${day ? 'cursor-default' : 'bg-slate-50'} ${pageEditing && day ? 'cursor-pointer hover:bg-emerald-50' : ''}`}>
                    {day && (
                      <>
                        <div className="flex justify-center">
                          <span className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${isHoliday ? 'rounded-full border-2 border-rose-500 bg-rose-500/20 text-rose-300' : index % 7 === 5 ? 'text-yellow-900' : 'text-slate-700'}`}>
                            {day}
                          </span>
                        </div>
                        <div className="mt-1 space-y-1">
                          {dayEntries.slice(0, 2).map(entry => (
                            <p key={entry.id} className={`truncate rounded px-1 py-0.5 text-[8px] font-semibold sm:text-[9px] ${entry.tag === 'Company Holiday / Off-Day' ? 'bg-rose-50 text-rose-700' : entry.tag === 'Audit Date' ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600'}`} title={`${entry.tag}: ${entry.note}`}>
                              {entry.note || entry.tag}
                            </p>
                          ))}
                          {dayEntries.length > 2 && <p className="text-center text-[8px] text-slate-400">+{dayEntries.length - 2} more</p>}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            {pageEditing && <p className="mt-2 text-[10px] text-slate-500">Double-click any date to add or edit a note.</p>}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-extrabold text-slate-800">Monthly Holidays &amp; Notes</h3>
        {monthEntries.length ? (
          <ul className="mt-3 divide-y divide-slate-100">
            {monthEntries.map(entry => (
              <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
                <span className="font-bold text-slate-700">{entry.date} · {entry.tag}</span>
                <span className="flex-1 text-slate-600">{entry.note || '—'}</span>
                <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${entry.notify ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>Notify: {entry.notify ? 'Yes' : 'No'}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-xs text-slate-500">No holidays or notes saved for this month.</p>}
      </section>

      {draft && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setDraft(null);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="calendar-note-title" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 id="calendar-note-title" className="text-base font-extrabold text-slate-800">Date Note</h2>
                <p className="mt-1 text-xs text-slate-500">{draft.date}</p>
              </div>
              <button type="button" onClick={() => setDraft(null)} aria-label="Close date note" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </div>
            <label className="block text-xs font-semibold text-slate-600">Note
              <textarea value={draft.note} onChange={event => setDraft(current => current ? { ...current, note: event.target.value } : current)}
                rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
            </label>
            <label className="mt-3 block text-xs font-semibold text-slate-600">Tag
              <select value={draft.tag} onChange={event => setDraft(current => current ? { ...current, tag: event.target.value as CalendarTag } : current)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800">
                {TAGS.map(tag => <option key={tag} value={tag}>{tag}</option>)}
              </select>
            </label>
            <fieldset className="mt-4">
              <legend className="text-xs font-semibold text-slate-600">Notify?</legend>
              <div className="mt-2 flex gap-4 text-xs text-slate-700">
                {([true, false] as const).map(value => (
                  <label key={String(value)} className="flex items-center gap-2">
                    <input type="radio" name="calendar-notify" checked={draft.notify === value}
                      onChange={() => setDraft(current => current ? { ...current, notify: value } : current)} />
                    {value ? 'Yes' : 'No'}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
              <button type="button" onClick={saveDraft} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">Save Note</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default CorporateCalendar;
