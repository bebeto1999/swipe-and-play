import { isReportReason, reportNote, type ReportReason } from '@sap/shared';
import { randomToken } from '../events/track';
import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';

/**
 * Reports and hidden games (step 32), local-first like the likes and saves of step 29. A report from a
 * card's rail does two things on this device at once: the game is HIDDEN (the feed, the grid, Saved
 * and the profile leave it out; Settings lists it with Unhide) and the report is QUEUED for the review
 * of step 33 (`ReportsSync`; step 23 sends the queue to Supabase's `reports` table when Supabase is
 * configured, `supabase/reportsSync.ts`, and drops what was stored). The `report` event that the
 * app tracks beside it carries the reason only; the optional note lives here, in the queue, until it
 * is stored in `reports` (readable by the reporter only), and never in an event.
 *
 * Storage: one record per owner (`sap:reports:<owner>`, the guest id today), JSON
 * `{ v: 1, hidden: { [gameId]: at }, queue: [{ id, game, reason, note?, at }] }`. Where storage
 * refuses, the record lives in memory for the page's life. "Clear everything" removes it with the rest.
 */
export const REPORTS_KEY_PREFIX = 'sap:reports:';
export const REPORTS_VERSION = 1;
/** The hidden list keeps the newest this many games. */
export const HIDDEN_MAX = 500;
/** The queue keeps the newest this many reports until step 33 sends them. */
export const REPORT_QUEUE_MAX = 100;
/** Report ids: random, for the server to dedupe a resent report on. */
export const REPORT_ID_LENGTH = 12;

export const reportsKey = (owner: string): string => `${REPORTS_KEY_PREFIX}${owner}`;

/**
 * v1.1 step 3: a report on a CREATOR (their page's Report) rides the same store under the target
 * `@<handle>` (no game id starts with "@"): it hides the creator's page and every game of theirs on this
 * device (`withoutHidden`), Settings lists it with Unhide, and the sync stores it in `reports.creator`.
 */
export const CREATOR_REPORT_PREFIX = '@';
export const creatorReportTarget = (handle: string): string => `${CREATOR_REPORT_PREFIX}${handle}`;
/** The handle a report target names, or null for a game. */
export const reportedCreator = (target: string): string | null => (target.startsWith(CREATOR_REPORT_PREFIX) && /^@[a-z0-9_]{3,20}$/.test(target) ? target.slice(1) : null);

/** A report waiting for the review queue: its id, the game, the reason and the player's optional note. */
export interface QueuedReport {
  id: string;
  game: string;
  reason: ReportReason;
  /** At most `REPORT_NOTE_MAX` characters; kept on this device until step 33 sends it. */
  note?: string;
  at: number;
}

export interface HiddenGame {
  game: string;
  /** When it was hidden (epoch ms). */
  at: number;
}

export interface ReportsSnapshot {
  hidden: Record<string, number>;
  queue: QueuedReport[];
}

/**
 * The review seam (step 33; step 23 implements it on Supabase, `supabase/reportsSync.ts`). `push(owner, reports)` gets
 * every queued report; resolve once the server stored them (an insert keyed on `id`, so a resend is
 * harmless) and they leave the device, note and all; reject to keep them queued. The server pulls a
 * game from every feed on its first report, pending review (the board's rule).
 */
export interface ReportsSync {
  push(owner: string, reports: readonly QueuedReport[]): Promise<void>;
}

export interface ReportsStoreOptions {
  storage?: KeyValueStore | null;
  /** Whose reports these are: `who()` (the guest id, the account id after step 24). */
  owner?: () => string;
  now?: () => number;
  /** Report ids; random by default. */
  id?: () => string;
  sync?: ReportsSync | null;
}

export interface ReportsStore {
  owner(): string;
  isHidden(game: string): boolean;
  /** The hidden games, newest first. */
  hidden(): HiddenGame[];
  /** The hidden game ids (the same set until the next change: cheap to filter lists with). */
  hiddenIds(): ReadonlySet<string>;
  /** Hides the game and queues a report; null when the game id or the reason is not one. */
  report(game: string, reason: ReportReason, note?: string | null): QueuedReport | null;
  /** Shows the game again on this device (the queued report stays: it is about the game). True when it was hidden. */
  unhide(game: string): boolean;
  /** The reports waiting for the review queue, oldest first. */
  queue(): QueuedReport[];
  /** Sends the queue through the sync; true when nothing is left queued (always false without a sync and a queue). */
  flush(): Promise<boolean>;
  /** Step 24, after `upgrade()`: the hidden games and queued reports of `formerOwner` move to the current owner. Returns how many games were added to the hidden list. */
  adopt(formerOwner: string): number;
  /** Every hidden game and queued report of the owner goes. */
  clear(): void;
  persisted(): boolean;
  reload(): void;
  version(): number;
  subscribe(listener: () => void): () => void;
}

const empty = (): ReportsSnapshot => ({ hidden: {}, queue: [] });
const isGameId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;

function readReport(value: unknown): QueuedReport | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || !isGameId(r.game) || !isReportReason(r.reason) || typeof r.at !== 'number' || !Number.isFinite(r.at)) return null;
  const note = typeof r.note === 'string' ? reportNote(r.note) : undefined;
  return { id: r.id, game: r.game, reason: r.reason, ...(note ? { note } : {}), at: r.at };
}

/** Parses a stored record; null when there is none or it is unreadable. */
export function parseReports(raw: string | null): ReportsSnapshot | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    const hidden: Record<string, number> = {};
    if (record.hidden && typeof record.hidden === 'object' && !Array.isArray(record.hidden)) {
      for (const [game, at] of Object.entries(record.hidden as Record<string, unknown>)) if (isGameId(game) && typeof at === 'number' && Number.isFinite(at)) hidden[game] = at;
    }
    const queue = Array.isArray(record.queue) ? record.queue.map(readReport).filter((r): r is QueuedReport => r !== null) : [];
    return { hidden, queue };
  } catch {
    return null;
  }
}

function trimHidden(hidden: Record<string, number>): Record<string, number> {
  const entries = Object.entries(hidden);
  if (entries.length <= HIDDEN_MAX) return hidden;
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, HIDDEN_MAX));
}

export function createReportsStore(options: ReportsStoreOptions = {}): ReportsStore {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  const makeId = options.id ?? (() => randomToken(REPORT_ID_LENGTH));
  const sync = options.sync ?? null;
  const memory = new Map<string, ReportsSnapshot>();
  let loaded: { owner: string; state: ReportsSnapshot; ids: ReadonlySet<string> } | null = null;
  let stored = storage !== null;
  let version = 0;
  const listeners = new Set<() => void>();
  let pushing: Promise<boolean> | null = null;

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const read = (who: string): ReportsSnapshot => {
    const kept = memory.get(who);
    if (kept) return kept;
    if (!storage) return empty();
    try {
      return parseReports(storage.getItem(reportsKey(who))) ?? empty();
    } catch {
      stored = false;
      return empty();
    }
  };

  const load = () => {
    const who = owner();
    if (loaded?.owner !== who) {
      const state = read(who);
      loaded = { owner: who, state, ids: new Set(Object.keys(state.hidden)) };
    }
    return loaded;
  };

  const write = (who: string, state: ReportsSnapshot) => {
    const next: ReportsSnapshot = { hidden: trimHidden(state.hidden), queue: state.queue.slice(-REPORT_QUEUE_MAX) };
    loaded = { owner: who, state: next, ids: new Set(Object.keys(next.hidden)) };
    if (storage && !memory.has(who)) {
      try {
        storage.setItem(reportsKey(who), JSON.stringify({ v: REPORTS_VERSION, ...next }));
        return;
      } catch {
        stored = false;
      }
    }
    memory.set(who, next);
  };

  async function pushOnce(): Promise<boolean> {
    if (!sync) return false;
    const who = owner();
    const batch = load().state.queue;
    if (batch.length === 0) return true;
    try {
      await sync.push(who, batch);
    } catch {
      return false; // kept queued: it goes again with the next report or flush
    }
    const sent = new Set(batch.map((r) => r.id));
    const { state } = load();
    write(who, { hidden: state.hidden, queue: state.queue.filter((r) => !sent.has(r.id)) });
    notify();
    return load().state.queue.length === 0;
  }

  const flush = (): Promise<boolean> => {
    pushing ??= pushOnce().finally(() => {
      pushing = null;
    });
    return pushing;
  };

  return {
    owner,
    isHidden: (game) => load().ids.has(game),
    hidden: () =>
      Object.entries(load().state.hidden)
        .map(([game, at]) => ({ game, at }))
        .sort((a, b) => b.at - a.at || (a.game < b.game ? -1 : a.game > b.game ? 1 : 0)),
    hiddenIds: () => load().ids,
    report(game, reason, note) {
      if (!isGameId(game) || !isReportReason(reason)) return null;
      const at = now();
      const kept = reportNote(note);
      const queued: QueuedReport = { id: makeId(), game, reason, ...(kept ? { note: kept } : {}), at };
      const { state } = load();
      write(owner(), { hidden: { ...state.hidden, [game]: at }, queue: [...state.queue, queued] });
      notify();
      if (sync) void flush();
      return queued;
    },
    unhide(game) {
      const { state } = load();
      if (state.hidden[game] === undefined) return false;
      const hidden = { ...state.hidden };
      delete hidden[game];
      write(owner(), { hidden, queue: state.queue });
      notify();
      return true;
    },
    queue: () => load().state.queue.slice(),
    flush,
    adopt(formerOwner) {
      const who = owner();
      if (!formerOwner || formerOwner === who) return 0;
      const former = read(formerOwner);
      const { state } = load();
      const hidden = { ...state.hidden };
      let added = 0;
      for (const [game, at] of Object.entries(former.hidden)) {
        if (hidden[game] === undefined) added += 1;
        if (hidden[game] === undefined || at > (hidden[game] ?? 0)) hidden[game] = at;
      }
      const ids = new Set(state.queue.map((r) => r.id));
      const queue = [...state.queue, ...former.queue.filter((r) => !ids.has(r.id))].sort((a, b) => a.at - b.at);
      if (added === 0 && queue.length === state.queue.length) return 0;
      write(who, { hidden, queue });
      // The former owner's record moves: nothing is counted twice.
      memory.delete(formerOwner);
      try {
        const removable = storage as (KeyValueStore & Partial<Pick<Storage, 'removeItem'>>) | null;
        if (removable?.removeItem) removable.removeItem(reportsKey(formerOwner));
        else removable?.setItem(reportsKey(formerOwner), ''); // an empty record reads as none
      } catch {
        // Left behind: Clear everything removes it.
      }
      notify();
      return added;
    },
    clear() {
      const who = owner();
      memory.delete(who);
      write(who, empty());
      notify();
    },
    persisted: () => {
      load();
      return stored && !memory.has(owner());
    },
    reload() {
      loaded = null;
      notify();
    },
    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let appStore: ReportsStore | null = null;

/** The app's reports and hidden games: the current identity's, in `localStorage`; the queue goes to Supabase when it is configured (step 23), else it waits on the device. */
export function appReports(): ReportsStore {
  if (appStore) return appStore;
  const store = createReportsStore({ sync: appCloud()?.reports ?? null });
  appStore = store;
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key.startsWith(REPORTS_KEY_PREFIX)) store.reload();
    });
  }
  return store;
}
