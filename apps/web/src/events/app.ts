import { perf } from '../perf/perf';
import { appCloud } from '../supabase/cloud';
import { archivingSink, createSentArchive } from './archive';
import { liftPerf } from './fromPerf';
import { createDevSink, logBatch, type DevSink, type EventSink } from './sink';
import { createQueueStore } from './store';
import { createTracker, type Tracker } from './track';

/**
 * The app's one event pipeline (step 16), made on first use: the IndexedDB queue (memory where it
 * cannot open), the app's perf ring lifted into it, and the sink of the build. Step 23: when
 * Supabase is configured (`supabase/client.ts`; any build, dev included) the Supabase sink, wrapped
 * so the device keeps a copy of what the results page reads (`archive.ts`); otherwise the dev sink
 * in dev (it logs each batch to the console, except under Vitest) and none in production (events
 * wait in the capped queue). It flushes on its own: a full batch, a timer, the page going hidden or
 * away; data saver (`navigator.connection.saveData`) flushes less often.
 *
 * Dev and `?debug=1` put it on `window.__sapEvents` (`exposeEvents`, the e2e's hook and the
 * console's). A dev page that sets `window.__sapEventsHold = true` before the app loads (an e2e init
 * script) gets a pipeline that never flushes on its own, so the queue can be read across a reload.
 */
declare global {
  interface Window {
    /** The event pipeline, in dev or with `?debug=1` (see `apps/web/src/events/app.ts`). */
    __sapEvents?: Tracker;
    /** Dev only: set before the app loads to keep every event queued (no automatic flush). */
    __sapEventsHold?: boolean;
  }
}

/** The data-saver hint: flush less often, never drop. */
export function saveDataOn(win: Window | undefined = typeof window === 'undefined' ? undefined : window): boolean {
  const connection = (win?.navigator as (Navigator & { connection?: { saveData?: boolean } }) | undefined)?.connection;
  return connection?.saveData === true;
}

let app: { tracker: Tracker; sink: DevSink | null } | null = null;

/** The sink of the build: Supabase (archived) when configured, else the dev sink in dev, else none. */
export function chooseSink({ cloudSink, dev, log }: { cloudSink: EventSink | null; dev: boolean; log: boolean }): DevSink | null {
  if (cloudSink) return archivingSink(cloudSink, createSentArchive());
  return dev ? createDevSink({ log: log ? logBatch : null }) : null;
}

function create() {
  const dev = import.meta.env.DEV;
  const browser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const sink = chooseSink({ cloudSink: appCloud()?.sink ?? null, dev, log: import.meta.env.MODE !== 'test' });
  const hold = dev && browser && window.__sapEventsHold === true;
  const tracker = createTracker({
    store: createQueueStore(),
    sink,
    flusher: { auto: !hold, saveData: () => saveDataOn(), page: browser ? { doc: document, win: window } : null },
  });
  liftPerf(perf, tracker);
  return { tracker, sink };
}

/** The app's tracker. */
export function appEvents(): Tracker {
  app ??= create();
  return app.tracker;
}

/**
 * The sink whose `delivered()` the dev and results pages read: the dev sink in dev, the Supabase
 * sink's local copy (`archive.ts`) when Supabase is configured, null in a production build without
 * Supabase.
 */
export function appDevSink(): DevSink | null {
  app ??= create();
  return app.sink;
}

/** Puts the tracker on `window.__sapEvents` for the e2e and the console. Idempotent. */
export function exposeEvents(target: Window = window, tracker: Tracker = appEvents()): void {
  target.__sapEvents = tracker;
}
