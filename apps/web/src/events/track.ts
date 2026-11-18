import { EVENT_ID_LENGTH, EVENT_VERSION, SESSION_ID_LENGTH, validateEvent, type EventContext, type EventDataMap, type EventName, type SapEvent, type SapEventOf } from '@sap/shared';
import { who as currentWho } from '../identity/guest';
import { createFlusher, type FlushReason, type FlushResult, type FlusherOptions } from './flusher';
import type { EventSink } from './sink';
import { EVENT_QUEUE_MAX, type EventStore, type StoreKind } from './store';

/**
 * `track` (step 16): the one way a signal enters the analytics pipeline. It stamps the envelope of
 * `@sap/shared`'s schema (`v`, a random `id`, `at` in epoch ms, `who` from `identity/guest.ts`, the
 * `session` of this app open, the game and its template), validates it (an invalid or oversized
 * event is refused and reported, never queued), keeps it in a small in-memory list for the dev page,
 * tells the listeners (the feed's visit signals), and appends it to the queue (`store.ts`) in order.
 * The flusher (`flusher.ts`) takes it from there to the sink.
 */
export interface TrackerOptions {
  /** The queue: `createQueueStore()` in the app, a memory store in tests. */
  store: EventStore;
  /** Where the flusher sends; null keeps everything queued. */
  sink: EventSink | null;
  who?: () => string;
  /** Epoch ms. */
  now?: () => number;
  /** A random token of `length` base64url characters (ids). */
  token?: (length: number) => string;
  /** The session id; a fresh token by default (one per tracker, one tracker per app open). */
  session?: string;
  /** How many tracked events the dev page can list. */
  recentSize?: number;
  /** Told about a refused event; the console in dev by default. */
  onReject?: (name: string, issues: string[]) => void;
  /** Passed to the flusher (`auto`, `page`, `saveData`, the tuning). */
  flusher?: Omit<FlusherOptions, 'store' | 'sink' | 'now' | 'onResult'>;
}

export interface TrackerStatus {
  session: string;
  store: StoreKind;
  /** The queue length after the last write (or the last flush). */
  queued: number;
  /** Events dropped by the queue's cap on this page. */
  dropped: number;
  /** Events refused by the validator on this page. */
  rejected: number;
  lastFlush?: FlushResult;
  failures: number;
  retryAt?: number;
  /** Whether events go anywhere: a sink exists and the flusher runs on its own. */
  auto: boolean;
  sink: boolean;
}

export interface Tracker {
  readonly session: string;
  /** When this app open began, epoch ms. */
  readonly startedAt: number;
  /** Stamps, validates and queues one event. Returns it, or null when it was refused. */
  track<N extends EventName>(name: N, data: EventDataMap[N], context?: EventContext): SapEventOf<N> | null;
  /** The games of the catalog: an event about one gets its template without being told. */
  knowGames(games: Iterable<{ id: string; template: string }>): void;
  /** The events tracked on this page, oldest first (the newest `recentSize`). */
  recent(): SapEvent[];
  /** What the queue holds now, oldest first (after the writes in flight). */
  queued(): Promise<SapEvent[]>;
  status(): TrackerStatus;
  /** Flushes now (after the writes in flight). */
  flush(reason?: FlushReason): Promise<FlushResult>;
  /** Resolves once every event tracked so far is in the queue. */
  settled(): Promise<void>;
  /** Each event as it is tracked. */
  subscribe(listener: (event: SapEvent) => void): () => void;
  /** Any change worth a re-render: an event, a write, a flush. */
  watch(listener: () => void): () => void;
  stop(): void;
  /**
   * Step 32, Settings' "Clear everything on this device": every queued event (after the writes in
   * flight) and the page's recent list go. Resolves with how many queued events were removed.
   */
  clear(): Promise<number>;
}

export const RECENT_EVENTS = 200;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** `length` random base64url characters (6 bits each) from `crypto.getRandomValues`, else `Math.random`. */
export function randomToken(length: number, cryptoImpl: Pick<Crypto, 'getRandomValues'> | undefined = globalThis.crypto): string {
  const bytes = new Uint8Array(length);
  if (typeof cryptoImpl?.getRandomValues === 'function') cryptoImpl.getRandomValues(bytes);
  else for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => ALPHABET[b & 63]).join('');
}

/** The data without its absent fields (a flag that is off is undefined: it is not stored). */
function compact<T extends object>(data: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) if (value !== undefined) out[key] = value;
  return out as T;
}

const devReject = (name: string, issues: string[]) => {
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') console.warn(`[sap:events] ${name} refused: ${issues.join('; ')}`);
};

export function createTracker(options: TrackerOptions): Tracker {
  const { store, sink } = options;
  const now = options.now ?? (() => Date.now());
  const who = options.who ?? currentWho;
  const token = options.token ?? ((length: number) => randomToken(length));
  const session = options.session ?? token(SESSION_ID_LENGTH);
  const startedAt = now();
  const recentSize = options.recentSize ?? RECENT_EVENTS;
  const onReject = options.onReject ?? devReject;
  const templates = new Map<string, string>();
  const recent: SapEvent[] = [];
  const listeners = new Set<(event: SapEvent) => void>();
  const watchers = new Set<() => void>();
  let queued = 0;
  let dropped = 0;
  let rejected = 0;
  let writes: Promise<void> = Promise.resolve();

  const changed = () => {
    for (const watcher of watchers) watcher();
  };
  const flusher = createFlusher({
    ...options.flusher,
    store,
    sink,
    now,
    onResult: (result) => {
      queued = result.remaining;
      changed();
    },
  });

  // Events a previous page left in the queue go out on this page's schedule.
  writes = writes
    .then(() => store.count())
    .then((count) => {
      queued = count;
      flusher.queued(count);
      changed();
    })
    .catch(() => {});

  function track<N extends EventName>(name: N, data: EventDataMap[N], context: EventContext = {}): SapEventOf<N> | null {
    const game = context.game;
    const template = context.template ?? (game ? templates.get(game) : undefined);
    // The envelope in the schema's order: v, id, at, who, session, game?, template?, name, data.
    const candidate: Record<string, unknown> = { v: EVENT_VERSION, id: token(EVENT_ID_LENGTH), at: Math.round(now()), who: who(), session };
    if (game) candidate.game = game;
    if (template) candidate.template = template;
    candidate.name = name;
    candidate.data = compact(data);
    const check = validateEvent(candidate);
    if (!check.ok) {
      rejected += 1;
      onReject(name, check.issues);
      changed();
      return null;
    }
    const event = check.event;
    recent.push(event);
    if (recent.length > recentSize) recent.splice(0, recent.length - recentSize);
    for (const listener of listeners) listener(event);
    writes = writes
      .then(() => store.append([event]))
      .then((result) => {
        queued = result.count;
        dropped += result.dropped;
        flusher.queued(result.count);
        changed();
      })
      .catch(() => {
        // The queue store already fell back to memory and retried there: nothing else to do.
      });
    changed();
    return event as SapEventOf<N>;
  }

  return {
    session,
    startedAt,
    track,
    knowGames(games) {
      for (const game of games) templates.set(game.id, game.template);
    },
    recent: () => recent.slice(),
    async queued() {
      await writes;
      const rows = await store.read(EVENT_QUEUE_MAX);
      return rows.map((row) => row.event);
    },
    status() {
      const flushing = flusher.status();
      return { session, store: store.kind, queued, dropped, rejected, lastFlush: flushing.lastFlush, failures: flushing.failures, retryAt: flushing.retryAt, auto: flushing.auto, sink: sink !== null };
    },
    async flush(reason = 'manual') {
      await writes;
      return flusher.flush(reason);
    },
    settled: () => writes,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    watch(listener) {
      watchers.add(listener);
      return () => void watchers.delete(listener);
    },
    stop() {
      flusher.stop();
      listeners.clear();
      watchers.clear();
    },
    async clear() {
      await writes;
      let removed = 0;
      for (;;) {
        const rows = await store.read(EVENT_QUEUE_MAX);
        if (rows.length === 0) break;
        await store.remove(rows.map((row) => row.key));
        removed += rows.length;
      }
      recent.length = 0;
      queued = 0;
      flusher.queued(0);
      changed();
      return removed;
    },
  };
}
