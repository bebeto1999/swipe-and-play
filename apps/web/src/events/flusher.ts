import type { EventSink } from './sink';
import type { EventStore } from './store';

/**
 * The flusher (step 16): moves queued events to the sink in batches. When:
 * - `size`: the queue holds a full batch (`FLUSH_BATCH_SIZE`; `SAVE_DATA_FLUSH_AT` under data saver);
 * - `timer`: `FLUSH_INTERVAL_MS` after an event is queued (`SAVE_DATA_INTERVAL_MS` under data saver),
 *   so a quiet page sends what it has within seconds and an idle one does not wake up at all;
 * - `hidden` / `pagehide`: the page goes to the background or away (the last good moment on a phone);
 * - `retry`: after a failure, with exponential backoff (`retryDelay`), until the sink takes it;
 * - `manual`: asked (the dev page, tests).
 * One flush at a time: a flush asked while one runs joins it, so no batch is read twice. A batch
 * leaves the queue only once the sink resolved it; a failure keeps it for the retry. Data saver
 * flushes less often and never drops anything. While a retry is pending, the size, timer and page
 * triggers wait for it (a failing sink is not hammered); `manual` always tries.
 */
export const FLUSH_BATCH_SIZE = 50;
export const FLUSH_INTERVAL_MS = 10_000;
export const SAVE_DATA_FLUSH_AT = 200;
export const SAVE_DATA_INTERVAL_MS = 60_000;
export const RETRY_BASE_MS = 2_000;
export const RETRY_MAX_MS = 5 * 60_000;
/** One flush sends at most this many batches (the whole capped queue at 50 a batch). */
export const FLUSH_MAX_BATCHES = 40;

export type FlushReason = 'size' | 'timer' | 'hidden' | 'pagehide' | 'retry' | 'manual';

export interface FlushResult {
  /** When the flush finished, epoch ms. */
  at: number;
  reason: FlushReason;
  ok: boolean;
  /** Events the sink took in this flush. */
  sent: number;
  /** Events still queued after it. */
  remaining: number;
  error?: string;
}

export interface FlusherStatus {
  lastFlush?: FlushResult;
  /** Failures in a row (0 after a success). */
  failures: number;
  /** When the pending retry fires, epoch ms. */
  retryAt?: number;
  /** Whether the flusher runs on its own (timers and the page's lifecycle). */
  auto: boolean;
}

export interface Flusher {
  /** An event was queued and the queue now holds `count`: a full batch flushes, else the timer starts. */
  queued(count: number): void;
  flush(reason?: FlushReason): Promise<FlushResult>;
  status(): FlusherStatus;
  /** Detaches the page listeners and clears the timers. */
  stop(): void;
}

export interface FlusherOptions {
  store: EventStore;
  /** Null: no sink yet (production before step 23): everything stays queued. */
  sink: EventSink | null;
  /** Timers and the page lifecycle; true by default. False: only `flush()` sends (the dev hold, tests). */
  auto?: boolean;
  /** The data-saver hint, read at every decision. */
  saveData?: () => boolean;
  /** The page whose lifecycle flushes (`visibilitychange` hidden, `pagehide`); none by default. */
  page?: { doc: Document; win: Window } | null;
  now?: () => number;
  batchSize?: number;
  intervalMs?: number;
  saveDataFlushAt?: number;
  saveDataIntervalMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  /** Told after every flush. */
  onResult?: (result: FlushResult) => void;
}

/** The wait before retry number `failures` (1, 2, ...): `base`, doubling, capped at `max`. */
export function retryDelay(failures: number, base: number = RETRY_BASE_MS, max: number = RETRY_MAX_MS): number {
  return Math.min(max, base * 2 ** Math.max(0, failures - 1));
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createFlusher(options: FlusherOptions): Flusher {
  const { store, sink } = options;
  const auto = options.auto !== false && sink !== null;
  const now = options.now ?? (() => Date.now());
  const saveData = options.saveData ?? (() => false);
  const batchSize = options.batchSize ?? FLUSH_BATCH_SIZE;
  const flushAt = () => (saveData() ? (options.saveDataFlushAt ?? SAVE_DATA_FLUSH_AT) : batchSize);
  const interval = () => (saveData() ? (options.saveDataIntervalMs ?? SAVE_DATA_INTERVAL_MS) : (options.intervalMs ?? FLUSH_INTERVAL_MS));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let retryAt: number | undefined;
  let failures = 0;
  let lastFlush: FlushResult | undefined;
  let running: Promise<FlushResult> | null = null;
  let stopped = false;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const schedule = () => {
    if (!auto || stopped || timer !== null || retry !== null) return;
    timer = setTimeout(() => {
      timer = null;
      void flush('timer');
    }, interval());
  };
  const scheduleRetry = () => {
    if (!auto || stopped) return;
    const wait = retryDelay(failures, options.retryBaseMs ?? RETRY_BASE_MS, options.retryMaxMs ?? RETRY_MAX_MS);
    retryAt = now() + wait;
    retry = setTimeout(() => {
      retry = null;
      retryAt = undefined;
      void flush('retry');
    }, wait);
  };

  const run = async (reason: FlushReason): Promise<FlushResult> => {
    clearTimer();
    let sent = 0;
    if (!sink) {
      return { at: now(), reason, ok: false, sent, remaining: await store.count(), error: 'no sink yet: the events stay queued' };
    }
    try {
      for (let i = 0; i < FLUSH_MAX_BATCHES; i += 1) {
        const rows = await store.read(batchSize);
        if (!rows.length) break;
        await sink.send(rows.map((row) => row.event));
        await store.remove(rows.map((row) => row.key));
        sent += rows.length;
        if (rows.length < batchSize) break;
      }
      failures = 0;
      const remaining = await store.count();
      if (remaining > 0) schedule();
      return { at: now(), reason, ok: true, sent, remaining };
    } catch (error) {
      failures += 1;
      if (retry === null) scheduleRetry();
      const remaining = await store.count().catch(() => 0);
      return { at: now(), reason, ok: false, sent, remaining, error: message(error) };
    }
  };

  const flush = (reason: FlushReason = 'manual'): Promise<FlushResult> => {
    if (running) return running;
    if (reason === 'retry' || reason === 'manual') {
      if (retry !== null) clearTimeout(retry);
      retry = null;
      retryAt = undefined;
    }
    running = run(reason).then((result) => {
      running = null;
      lastFlush = result;
      options.onResult?.(result);
      return result;
    });
    return running;
  };

  const waiting = () => retry !== null || stopped;
  const onVisibility = () => {
    if (options.page?.doc.visibilityState === 'hidden' && !waiting()) void flush('hidden');
  };
  const onPageHide = () => {
    if (!waiting()) void flush('pagehide');
  };
  if (auto && options.page) {
    options.page.doc.addEventListener('visibilitychange', onVisibility);
    options.page.win.addEventListener('pagehide', onPageHide);
  }

  return {
    queued(count) {
      if (!auto || waiting()) return;
      if (count >= flushAt()) void flush('size');
      else if (count > 0) schedule();
    },
    flush,
    status: () => ({ lastFlush, failures, retryAt, auto }),
    stop() {
      stopped = true;
      clearTimer();
      if (retry !== null) clearTimeout(retry);
      retry = null;
      retryAt = undefined;
      if (options.page) {
        options.page.doc.removeEventListener('visibilitychange', onVisibility);
        options.page.win.removeEventListener('pagehide', onPageHide);
      }
    },
  };
}
