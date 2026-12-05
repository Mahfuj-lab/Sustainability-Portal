import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react';

type RestGet = (path: string) => Promise<any>;
type RestSet = (collection: string, id: string, data: any) => Promise<any>;

interface Source {
  id: string;
  name: string;
  url: string;
}

interface SourceSummary extends Source {
  status: 'updated' | 'unchanged' | 'baseline' | 'unavailable';
  summary: string;
  fingerprint?: string;
}

interface WatchRun {
  checkedAt: string;
  summaries: SourceSummary[];
}

interface WatchHistory {
  runs: WatchRun[];
  checkedAt: string;
}

interface RegulatoryUpdatesWatcherProps {
  restGet?: RestGet;
  restSet?: RestSet;
}

const HISTORY_KEY = 'regulatory_notification_history';
const HISTORY_ID = 'bd-national-and-international';
const COLLECTION = 'regulatory_notification_history';
const DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;
const GEMINI_KEY: string | undefined = (import.meta as any)?.env?.VITE_GEMINI_API_KEY;
const GEMINI_URL = (key: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`;

const SOURCES: Source[] = [
  { id: 'doe', name: 'Bangladesh DoE', url: 'https://doe.gov.bd/site/view/notices' },
  { id: 'dife', name: 'Bangladesh DIFE', url: 'https://dife.gov.bd/site/view/notices' },
  { id: 'fireservice', name: 'Bangladesh Fire Service', url: 'https://fireservice.gov.bd/site/view/notices' },
  { id: 'rajuk', name: 'Bangladesh RAJUK', url: 'https://rajuk.gov.bd/site/view/notices' },
  { id: 'zdhc-portal', name: 'ZDHC Portal / Roadmap to Zero', url: 'https://www.roadmaptozero.com/' },
  { id: 'zdhc-mrsl', name: 'ZDHC MRSL', url: 'https://mrsl-30.roadmaptozero.com/' },
  { id: 'echa-reach', name: 'REACH / ECHA', url: 'https://echa.europa.eu/candidate-list-table' },
  { id: 'afirm-rsl', name: 'AFIRM RSL', url: 'https://afirm-group.com/' },
  { id: 'oeko-tex', name: 'Oeko-Tex', url: 'https://www.oeko-tex.com/en/our-standards/standard-100-by-oeko-tex' },
  { id: 'gots', name: 'GOTS', url: 'https://global-standard.org/' },
];

const readLocalHistory = (): WatchHistory => {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.runs)) return parsed as WatchHistory;
    }
  } catch (error) {
    console.warn('Could not read the local regulatory notification history.', error);
  }
  return { runs: [], checkedAt: '' };
};

const directSourceCheck = async (source: Source, previous?: SourceSummary): Promise<SourceSummary> => {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(source.url, { cache: 'no-store', credentials: 'omit', signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    const page = new DOMParser().parseFromString(html, 'text/html');
    const content = `${page.title} ${page.body?.textContent || ''}`.replace(/\s+/g, ' ').trim().slice(0, 60_000);
    let hash = 2166136261;
    for (let i = 0; i < content.length; i += 1) hash = Math.imul(hash ^ content.charCodeAt(i), 16777619);
    const fingerprint = (hash >>> 0).toString(16);
    if (!previous?.fingerprint) {
      return { ...source, status: 'baseline', fingerprint, summary: 'A first accessible snapshot was recorded. No change comparison is available yet; review the official notice page for current obligations.' };
    }
    if (previous.fingerprint === fingerprint) {
      return { ...source, status: 'unchanged', fingerprint, summary: 'The accessible page content matches the previous capture. No page-level change was detected; confirm effective dates and legal applicability on the source.' };
    }
    return { ...source, status: 'updated', fingerprint, summary: `The accessible page content differs from the previous capture. Review the official source for the specific notice, version, effective date and applicability.` };
  } catch (error) {
    const reason = error instanceof Error && error.name === 'AbortError' ? 'The request timed out or the browser blocked cross-origin access.' : 'The browser could not access this public source.';
    return { ...source, status: 'unavailable', summary: `${reason} Open the official page to verify current requirements; no regulatory change is inferred.` };
  } finally {
    window.clearTimeout(timeout);
  }
};

const summarizeWithGemini = async (lastCheckedAt: string, previousSummaries: SourceSummary[]): Promise<SourceSummary[]> => {
  if (!GEMINI_KEY) {
    return Promise.all(SOURCES.map(source => directSourceCheck(source, previousSummaries.find(item => item.id === source.id))));
  }
  const prompt = `Review the official public sources below for newly published or effective regulatory, restricted-substance, MRSL/RSL, or portal-guidance changes since ${lastCheckedAt || 'the previous 24 hours'}. Return one JSON array item per source with keys id, status ("updated", "unchanged", or "unavailable"), and summary. Each summary must be 2 concise sentences, cite only facts found at that source, and include the relevant update date/version when visible. If a source cannot be verified or has no dated update information, say so explicitly and use status "unavailable"; do not infer that nothing changed. Do not provide legal advice.\n${SOURCES.map(source => `${source.id} | ${source.name} | ${source.url}`).join('\n')}`;
  const response = await fetch(GEMINI_URL(GEMINI_KEY), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ url_context: {} }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    }),
  });
  if (!response.ok) throw new Error(`Gemini regulatory review failed (${response.status}).`);
  const body = await response.json();
  const content = (body.candidates?.[0]?.content?.parts || []).map((part: { text?: string }) => part.text || '').join('');
  const parsed = JSON.parse(content.replace(/```json|```/g, '').trim());
  if (!Array.isArray(parsed)) throw new Error('Gemini returned an invalid regulatory summary.');
  const byId = new Map(parsed.map(item => [String(item.id || ''), item]));
  return SOURCES.map(source => {
    const item = byId.get(source.id);
    const validStatus = item?.status === 'updated' || item?.status === 'unchanged' || item?.status === 'unavailable';
    const summary = String(item?.summary || '').replace(/\s+/g, ' ').trim();
    return {
      ...source,
      status: validStatus ? item.status : 'unavailable',
      summary: summary || 'This official source could not be verified during the current check.',
    };
  });
};

const isDue = (checkedAt: string): boolean => {
  const last = Date.parse(checkedAt);
  return !Number.isFinite(last) || Date.now() - last >= DAILY_INTERVAL_MS;
};

const RegulatoryUpdatesWatcher: React.FC<RegulatoryUpdatesWatcherProps> = ({ restGet, restSet }) => {
  const [history, setHistory] = useState<WatchHistory>(() => readLocalHistory());
  const [expanded, setExpanded] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const mounted = useRef(true);

  const runCheck = useCallback(async (force = false, previous = history) => {
    if (running.current || (!force && !isDue(previous.checkedAt))) return;
    running.current = true;
    setChecking(true);
    setMessage('');
    const checkedAt = new Date().toISOString();
    try {
      const summaries = await summarizeWithGemini(previous.checkedAt, previous.runs[0]?.summaries || []);
      const run = { checkedAt, summaries };
      const next = { checkedAt, runs: [run, ...previous.runs].slice(0, 30) };
      if (mounted.current) setHistory(next);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch (error) {
        console.error('Could not save regulatory history to local storage.', error);
        if (mounted.current) setMessage('Checked, but the browser could not save local history.');
      }
      if (restSet) {
        try {
          await restSet(COLLECTION, HISTORY_ID, next);
        } catch (error) {
          console.error('Could not save regulatory history to Firestore.', error);
          if (mounted.current) setMessage('History saved on this device; Firestore sync failed.');
        }
      }
      if (mounted.current) setExpanded(true);
    } catch (error) {
      console.error('Regulatory source review failed.', error);
      const failureMessage = error instanceof Error ? error.message : 'Regulatory source review failed.';
      const run: WatchRun = {
        checkedAt,
        summaries: SOURCES.map(source => ({
          ...source,
          status: 'unavailable',
          summary: `This source could not be reviewed during the scheduled check (${failureMessage}). Open the official source to verify current requirements.`,
        })),
      };
      const next = { checkedAt, runs: [run, ...previous.runs].slice(0, 30) };
      if (mounted.current) setHistory(next);
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); }
      catch (storageError) { console.error('Could not save failed regulatory check to local storage.', storageError); }
      if (restSet) {
        try { await restSet(COLLECTION, HISTORY_ID, next); }
        catch (storageError) { console.error('Could not save failed regulatory check to Firestore.', storageError); }
      }
      if (mounted.current) {
        setExpanded(true);
        setMessage(`${failureMessage} The failed check was recorded for review.`);
      }
    } finally {
      running.current = false;
      if (mounted.current) setChecking(false);
    }
  }, [history, restSet]);

  const runCheckRef = useRef(runCheck);
  runCheckRef.current = runCheck;
  useEffect(() => {
    mounted.current = true;
    let active = true;
    (async () => {
      let loaded = readLocalHistory();
      if (restGet) {
        try {
          const remote = await restGet(`${COLLECTION}/${HISTORY_ID}`);
          if (remote && Array.isArray(remote.runs) && (!loaded.checkedAt || remote.checkedAt > loaded.checkedAt)) {
            loaded = remote as WatchHistory;
            try { localStorage.setItem(HISTORY_KEY, JSON.stringify(loaded)); }
            catch (error) { console.warn('Could not cache Firestore regulatory history locally.', error); }
          }
        } catch (error) {
          console.warn('Could not load regulatory history from Firestore; using local history.', error);
        }
      }
      if (!active) return;
      setHistory(loaded);
      if (isDue(loaded.checkedAt)) void runCheckRef.current(false, loaded);
    })();
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [restGet]);

  const latest = history.runs[0];
  return (
    <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm" aria-label="Regulatory and ZDHC updates">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-gray-800">Regulatory &amp; ZDHC Notification History</h3>
          <p className="mt-1 text-[11px] text-gray-500">
            Daily review of Bangladesh authorities, ZDHC MRSL, REACH/ECHA, AFIRM, Oeko-Tex and GOTS.
            {latest ? ` Last check: ${new Date(latest.checkedAt).toLocaleString()}` : ' No check recorded yet.'}
          </p>
        </div>
        <button type="button" disabled={checking} onClick={() => void runCheck(true)}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
          {checking ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          {checking ? 'Checking…' : '🔄 Check Regulatory & ZDHC Updates Now'}
        </button>
      </div>
      {message && <p role="status" className="mt-2 text-[11px] text-amber-700">{message}</p>}
      {checking && <p className="mt-2 text-[11px] text-gray-500">Reviewing official public sources. Results will be saved locally and to Firestore when available.</p>}
      <button type="button" onClick={() => setExpanded(value => !value)}
        className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800">
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        {expanded ? 'Hide notification history' : `Show notification history${history.runs.length ? ` (${history.runs.length})` : ''}`}
      </button>
      {expanded && (
        <div className="mt-3 space-y-3">
          {!history.runs.length && !checking && <p className="text-xs text-gray-500">No regulatory checks have been recorded.</p>}
          {history.runs.map(run => (
            <div key={run.checkedAt} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-gray-500">
                Checked {new Date(run.checkedAt).toLocaleString()}
              </p>
              <ul className="space-y-2">
                {run.summaries.map(item => (
                  <li key={`${run.checkedAt}:${item.id}`} className="text-xs text-gray-700">
                    <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline">
                      {item.name}<ExternalLink size={11} />
                    </a>
                    <span className={`ml-2 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${item.status === 'updated' ? 'bg-amber-100 text-amber-800' : item.status === 'unchanged' ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-600'}`}>
                      {item.status}
                    </span>
                    <p className="mt-0.5 leading-relaxed">{item.summary}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default RegulatoryUpdatesWatcher;
