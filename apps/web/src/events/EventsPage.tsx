import { useEffect, useId, useState } from 'react';
import type { SapEvent } from '@sap/shared';
import '../styles/events.css';
import { appDevSink, appEvents } from './app';
import type { FlushResult } from './flusher';
import type { DevSink } from './sink';
import type { Tracker, TrackerStatus } from './track';

/**
 * The events page (step 16, `/?events=1`, dev builds only: App loads it behind `import.meta.env.DEV`,
 * so it never reaches the production bundle or the Hallmark render tier). It lists what this browser
 * tracked, newest first: what is still queued (IndexedDB, so it survives a reload), what the dev sink
 * took on this page, and this page's own events; with the queue length, the store, the session and
 * the last flush. Flush now sends the queue to the dev sink. Not a product screen.
 */
export const EVENTS_SHOWN = 200;

export interface EventsPageProps {
  events?: Tracker;
  /** The dev sink whose delivered events are listed too; the app's by default. */
  sink?: DevSink | null;
}

/**
 * Every event once (by id), newest first, at most `limit`. Each list is oldest first; events of the
 * same millisecond (Play: the watch, then the start) keep their tracked order, reversed.
 */
export function mergeEvents(lists: readonly (readonly SapEvent[])[], limit: number = EVENTS_SHOWN): SapEvent[] {
  const byId = new Map<string, { event: SapEvent; order: number }>();
  for (const list of lists) for (const event of list) if (!byId.has(event.id)) byId.set(event.id, { event, order: byId.size });
  return [...byId.values()]
    .sort((a, b) => b.event.at - a.event.at || b.order - a.order)
    .slice(0, limit)
    .map((entry) => entry.event);
}

/** The data in one short line: `key value`, comma-separated (`ratio 0.4, ended left`). */
export function compactData(data: object): string {
  const parts = Object.entries(data).map(([key, value]) => `${key} ${String(value)}`);
  return parts.length ? parts.join(', ') : 'no data';
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
/** Local wall-clock time to the millisecond: `14:03:07.250`. */
export const clockTime = (at: number): string => {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
};

/** The last flush in a line. */
export function describeFlush(result: FlushResult | undefined): string {
  if (!result) return 'not yet';
  const when = `${clockTime(result.at)} (${result.reason})`;
  return result.ok ? `${when}: ${result.sent} sent, ${result.remaining} left` : `${when}: failed, ${result.error ?? 'unknown error'}`;
}

export function EventsPage({ events: eventsProp, sink: sinkProp }: EventsPageProps) {
  const events = eventsProp ?? appEvents();
  const sink = sinkProp === undefined ? appDevSink() : sinkProp;
  const titleId = useId();
  const [rows, setRows] = useState<SapEvent[]>([]);
  const [status, setStatus] = useState<TrackerStatus>(() => events.status());
  const [flushing, setFlushing] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void events.queued().then((queued) => {
        if (!alive) return;
        setRows(mergeEvents([queued, sink?.delivered() ?? [], events.recent()]));
        setStatus({ ...events.status(), queued: queued.length });
      });
    };
    refresh();
    const off = events.watch(refresh);
    return () => {
      alive = false;
      off();
    };
  }, [events, sink]);

  const flush = () => {
    setFlushing(true);
    void events.flush('manual').finally(() => setFlushing(false));
  };

  return (
    <section className="events-page" aria-labelledby={titleId} data-testid="events-page">
      <h2 className="events-page__title" id={titleId}>
        Events
      </h2>
      <p className="events-page__line">What this browser tracked, newest first. Dev builds only; nothing leaves the device until the sink of step 23.</p>
      <dl className="events-page__status">
        <div>
          <dt>Queued</dt>
          <dd data-testid="events-queued">{status.queued}</dd>
        </div>
        <div>
          <dt>Store</dt>
          <dd data-testid="events-store">{status.store}</dd>
        </div>
        <div>
          <dt>Session</dt>
          <dd>{status.session}</dd>
        </div>
        <div>
          <dt>Last flush</dt>
          <dd data-testid="events-flush">{describeFlush(status.lastFlush)}</dd>
        </div>
      </dl>
      <button type="button" className="btn btn--ghost" onClick={flush} aria-disabled={flushing ? true : undefined}>
        Flush now
      </button>
      {rows.length ? (
        <ol className="events-page__list" aria-label="Events, newest first" data-testid="events-log">
          {rows.map((event) => (
            <li key={event.id} className="events-page__row" data-testid="event-row" data-name={event.name} data-game={event.game}>
              <strong className="events-page__name">{event.name}</strong>
              <span className="events-page__game">{event.game ?? 'app'}</span>
              <time className="events-page__time" dateTime={new Date(event.at).toISOString()}>
                {clockTime(event.at)}
              </time>
              <span className="events-page__data">{compactData(event.data)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="events-page__line">Nothing tracked yet: open the feed and play.</p>
      )}
    </section>
  );
}
