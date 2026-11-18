import { useEffect, useId, useRef, useState } from 'react';
import type { SapEvent, VariantArm } from '@sap/shared';
import '../styles/results.css';
import { appDevSink, appEvents } from '../events/app';
import type { DevSink } from '../events/sink';
import type { Tracker } from '../events/track';
import { exportResults, mergeResults, parseResults, sessionResults, summarize, type ArmSummary, type SessionResult } from './results';

/**
 * The results page of the swipe-versus-grid test (step 18, `/?results=1`, in every build: the owner
 * opens it on each tester's phone). It reads this device's own event queue (plus, in dev, what the
 * dev sink took on this page; with Supabase, the device's copy of what was sent, `events/archive.ts`)
 * and shows, per arm, the sessions, the time from the home showing to the
 * first play, games per session, and the shares of plays held past 20 s and left under 5 s
 * (`results.ts`). Export copies (or downloads) this phone's summary as a small JSON with nothing
 * personal in it; the Combine area takes the summaries of every phone pasted together and shows the
 * table over all of them. A tool page: plain, tokens only, outside the design lint's render tier.
 */
export const ARM_LABEL: Record<VariantArm, string> = { swipe: 'Swipe', grid: 'Grid' };
export const COPIED = 'Copied. Paste it into a message to yourself, or use Download.';
export const COPY_BY_HAND = 'Select the summary below and copy it, or use Download.';
/** Step 27: where the numbers of every player live (the owner reads them in the Supabase SQL editor; no admin page yet). */
export const SERVER_METRICS_NOTE = 'Every player’s numbers, retention included, are on the server: docs/metrics.md in the project says how to read them.';

export interface ResultsPageProps {
  /** The pipeline whose queue is read; the app's by default (tests pass theirs). */
  events?: Tracker;
  /** The sink whose delivered events count too; the app's by default: the dev sink in dev, the device's copy of what the Supabase sink sent (step 23), null in a production build without Supabase. */
  sink?: DevSink | null;
  /** The clock of the export's `exportedAt` (tests). */
  now?: () => Date;
}

const seconds = (value: number | null) => (value === null ? 'none' : `${value.toFixed(1)} s`);
const average = (value: number | null) => (value === null ? 'none' : value.toFixed(1));
const share = (count: number, ratio: number | null) => (ratio === null ? 'none' : `${count} (${Math.round(ratio * 100)}%)`);

/** The table of one set of sessions: a row per arm. */
export function ResultsTable({ arms, caption, testId }: { arms: readonly ArmSummary[]; caption: string; testId: string }) {
  return (
    <div className="results__table-wrap">
      <table className="results__table" data-testid={testId}>
        <caption className="results__caption">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Arm</th>
            <th scope="col">Sessions</th>
            <th scope="col">With a play</th>
            <th scope="col">First play, median</th>
            <th scope="col">First play, mean</th>
            <th scope="col">Games per session</th>
            <th scope="col">Plays</th>
            <th scope="col">Held past 20 s</th>
            <th scope="col">Quick exits under 5 s</th>
          </tr>
        </thead>
        <tbody>
          {arms.map((arm) => (
            <tr key={arm.arm} data-arm={arm.arm} data-sessions={arm.sessions}>
              <th scope="row">{ARM_LABEL[arm.arm]}</th>
              <td>{arm.sessions}</td>
              <td>{arm.played}</td>
              <td>{seconds(arm.firstPlay.median)}</td>
              <td>{seconds(arm.firstPlay.mean)}</td>
              <td>{average(arm.games.mean)}</td>
              <td>{arm.plays}</td>
              <td>{share(arm.held, arm.heldShare)}</td>
              <td>{share(arm.quick, arm.quickShare)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Copies `text`: the Clipboard API where the page may use it (https, localhost), else the selected field and `execCommand` (plain http on the LAN). */
async function copyText(text: string, field: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused (no permission, not a secure context): the field below.
  }
  if (!field) return false;
  field.focus();
  field.select();
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const fileName = (at: Date) => `swipe-vs-grid-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}.json`;

export function ResultsPage({ events: eventsProp, sink: sinkProp, now = () => new Date() }: ResultsPageProps) {
  const events = eventsProp ?? appEvents();
  const sink = sinkProp === undefined ? appDevSink() : sinkProp;
  const titleId = useId();
  const importId = useId();
  const exportField = useRef<HTMLTextAreaElement>(null);
  const [sessions, setSessions] = useState<SessionResult[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [exported, setExported] = useState<{ json: string; name: string } | null>(null);
  const [status, setStatus] = useState('');
  const [pasted, setPasted] = useState('');
  const [combined, setCombined] = useState<{ sessions: SessionResult[]; summaries: number } | null>(null);
  const [issues, setIssues] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    events
      .queued()
      .then((queued) => {
        if (!alive) return;
        const all: SapEvent[] = [...queued, ...(sink?.delivered() ?? []), ...events.recent()];
        setSessions(sessionResults(all));
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [events, sink]);

  const doExport = async () => {
    if (!sessions) return;
    const at = now();
    const json = JSON.stringify(exportResults(sessions, at));
    setExported({ json, name: fileName(at) });
    // The field renders with the text first, so the fallback copy can select it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    setStatus((await copyText(json, exportField.current)) ? COPIED : COPY_BY_HAND);
  };

  const combine = () => {
    const parsed = parseResults(pasted);
    setIssues(parsed.issues);
    setCombined(parsed.exports.length ? { sessions: mergeResults(parsed.exports), summaries: parsed.exports.length } : null);
  };

  const count = sessions?.length ?? 0;
  return (
    <section className="results" aria-labelledby={titleId} data-testid="results">
      <h2 className="results__title" id={titleId}>
        Swipe or grid: results
      </h2>
      <p className="results__line">
        This phone’s own sessions, read from its event queue. A session is one app open that reached the feed or the grid; times run from the moment it showed to the first Play. Nothing personal is shown or exported.
      </p>
      <p className="results__line" data-testid="results-server">
        {SERVER_METRICS_NOTE}
      </p>
      {failed ? (
        <p className="results__line" role="alert">
          This phone’s events could not be read.
        </p>
      ) : sessions === null ? (
        <p className="results__line">Reading this phone’s events</p>
      ) : (
        <ResultsTable arms={summarize(sessions)} caption={count === 1 ? 'This phone: 1 session' : `This phone: ${count} sessions`} testId="results-device" />
      )}

      <div className="results__actions">
        <button type="button" className="btn btn--primary" onClick={() => void doExport()} disabled={sessions === null}>
          Export summary
        </button>
        {exported ? (
          <a className="btn btn--ghost" href={`data:application/json;charset=utf-8,${encodeURIComponent(exported.json)}`} download={exported.name} data-testid="results-download">
            Download
          </a>
        ) : null}
      </div>
      <p className="results__note" role="status">
        {status}
      </p>
      {exported ? <textarea ref={exportField} className="results__field" readOnly rows={4} value={exported.json} aria-label="This phone’s summary (JSON)" data-testid="results-export" /> : null}

      <h3 className="results__subtitle">Combine the phones</h3>
      <p className="results__line">Paste every phone’s summary here, one after another, then Combine. A summary pasted twice counts once.</p>
      <label className="results__label" htmlFor={importId}>
        Summaries
      </label>
      <textarea id={importId} className="results__field" rows={6} value={pasted} onChange={(event) => setPasted(event.target.value)} data-testid="results-import" />
      <div className="results__actions">
        <button type="button" className="btn btn--ghost" onClick={combine}>
          Combine
        </button>
      </div>
      {issues.length ? (
        <ul className="results__issues" role="alert">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}
      {combined ? <ResultsTable arms={summarize(combined.sessions)} caption={`All phones: ${combined.summaries} ${combined.summaries === 1 ? 'summary' : 'summaries'}, ${combined.sessions.length} ${combined.sessions.length === 1 ? 'session' : 'sessions'}`} testId="results-combined" /> : null}
    </section>
  );
}
