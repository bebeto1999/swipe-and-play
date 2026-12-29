import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';

/**
 * Play history and personal bests (step 30), local-first like the likes and saves of step 29: per
 * game the player played, when they first and last played it, how many runs, the time played
 * (pauses excluded) and their best score, kept on this device per owner (the guest id today; the
 * account id once step 24 upgrades the guest). Nothing here talks to a server: `HistorySync` is the
 * seam steps 23 and 24 implement, and `adopt` is the hook step 24 calls after `upgrade()`.
 *
 * Fed by the card (`feed/GameCard.tsx`), from the flow every run already goes through, never by a
 * listener of its own: `started` when Play (or Play again) opens the perf ring's play session, and
 * `ended` with the exit the ring returns when that session closes (`Perf.playExited`: the time played
 * without pauses, the run's last score, which is `sap:over`'s or else the last `sap:score`, and
 * whether it held past 20 s; the same exit `play-exit` carries). The ring closes a session once, so a
 * run is never counted twice, and a preview's demo opens no session, so its score is never the
 * player's.
 *
 * Storage: one record per owner under `historyKey(owner)` (`sap:history:<owner>`), JSON
 * `{ v: 1, games: { [gameId]: { first, last, plays, seconds, best?: { score, at, held? } } } }`, the
 * newest `HISTORY_MAX` games by last play. Where storage is missing or refuses, the record lives in
 * memory for the page's life; `persisted()` says which. Private by default: nothing here is shown to
 * anyone but the player, and nothing leaves the device until a sync exists.
 */
export const HISTORY_KEY_PREFIX = 'sap:history:';
export const HISTORY_VERSION = 1;
/** The record keeps the newest this many games by last play (about 20 KB at most). */
export const HISTORY_MAX = 200;

/** The storage key of an owner's history. */
export const historyKey = (owner: string): string => `${HISTORY_KEY_PREFIX}${owner}`;

/** A game's best score. */
export interface PersonalBest {
  score: number;
  /** When it was set (epoch ms: the end of the run). */
  at: number;
  /** The run that set it lasted past 20 s of play, pauses excluded (`play-exit.heldPast20s`). */
  held: boolean;
}

/** One game in the history. */
export interface PlayRecord {
  game: string;
  /** The first run's start (epoch ms). */
  first: number;
  /** The latest run's start or end, whichever came last (epoch ms). */
  last: number;
  /** Runs started (Play and Play again). */
  plays: number;
  /** Time played over every finished run, pauses excluded, in seconds to a tenth. */
  seconds: number;
  /** Absent until a run reported a score. */
  best?: PersonalBest;
  /**
   * Step 31: the game reported a live score (`sap:score`) during a run on this device, so it keeps
   * score (every engine game does; a third-party build may only send the bridge's required
   * `sap:over` score): its runs and bests can be friend challenges. Absent until then.
   */
  scored?: true;
}

/** Every game of one owner, by id. */
export type HistorySnapshot = Record<string, PlayRecord>;

/** A finished run, as the perf ring's exit has it. */
export interface RunEnd {
  /** Time played, pauses excluded (`PlayExit.secondsPlayed`). */
  seconds: number;
  /** The run's last score (`PlayExit.score`); absent when the game reported none. */
  score?: number;
  /** Play reached 20 s (`PlayExit.heldPast20s`). */
  held: boolean;
  /** Step 31: the game sent a live score (`sap:score`) during the run. */
  scored?: boolean;
}

/** What a finished run did to the game's record. */
export interface RunOutcome {
  record: PlayRecord;
  /** The run beat an earlier best (the game's first score is never a new best). */
  newBest: boolean;
  /** The best before this run; absent when the game had none. */
  prev?: number;
}

/** The profile's numbers: counted from the records, nothing else. */
export interface HistoryStats {
  /** Games played at least once. */
  games: number;
  /** Runs started. */
  plays: number;
  /** Time played, pauses excluded, in seconds. */
  seconds: number;
  /** Games with a best score. */
  bests: number;
}

/**
 * The account seam (steps 23 and 24; nothing implements it yet, no request leaves the device).
 * - `push(owner, changes)`: the records that changed since the last successful push, one per game
 *   (the latest wins), each the device's whole record for that game. Resolve once the server stored
 *   them; reject to keep them pending (they go again with the next change or `flush()`). Idempotent
 *   on the server: an upsert of `(owner, game)` that keeps the earlier `first`, the later `last`, the
 *   larger `plays` and `seconds` and the higher `best`, so a resent change is harmless.
 * - `pull(owner)` (optional): the server's records for `owner`, united with `merge()` at sign-in.
 * - `clear(owner)` (optional): "Clear my history" on this device; the server forgets the owner's
 *   records too. Rejected, it is tried again before the next push.
 */
export interface HistorySync {
  push(owner: string, changes: readonly PlayRecord[]): Promise<void>;
  pull?(owner: string): Promise<HistorySnapshot>;
  clear?(owner: string): Promise<void>;
}

export interface HistoryStoreOptions {
  /** Where the record is kept: the page's `localStorage` when omitted, null for memory only. */
  storage?: (KeyValueStore & Partial<Pick<Storage, 'removeItem'>>) | null;
  /** Whose history this is: the current identity's id (`who()`: the guest id, the account id after step 24). */
  owner?: () => string;
  now?: () => number;
  /** The server sync (steps 23 and 24); none by default. */
  sync?: HistorySync | null;
  /** Games kept. */
  max?: number;
}

export interface HistoryStore {
  /** The owner the store reads and writes now. */
  owner(): string;
  /** A run of `game` started (Play, Play again): one more play, the first and last play times. Null for an unusable id. */
  started(game: string): PlayRecord | null;
  /** A run of `game` is over for good: its time, and its score against the best. Null for an unusable id. */
  ended(game: string, run: RunEnd): RunOutcome | null;
  get(game: string): PlayRecord | undefined;
  /** Every game, the last played first. */
  list(): PlayRecord[];
  /** The games with a best score, the newest best first. */
  bests(): PlayRecord[];
  stats(): HistoryStats;
  /** A copy of every record of the owner. */
  snapshot(): HistorySnapshot;
  /** Unites a snapshot (the server's, step 24) with the owner's, field by field as the sync's upsert does. */
  merge(snapshot: HistorySnapshot): void;
  /**
   * Step 24, after `upgrade()`: the records kept for `formerOwner` (the guest id) move into the
   * current owner's (the account): plays and time added, the earlier first, the later last, the
   * higher best; the former record is removed, so a second call adds nothing. Returns how many games
   * the account did not have.
   */
  adopt(formerOwner: string): number;
  /** "Clear my history": the owner's record goes from this device (and, with a sync, from the server). */
  clear(): void;
  /** Whether the record is in storage (false: memory only, gone on reload). */
  persisted(): boolean;
  /** The changes the sync has not taken yet (empty without a sync). */
  pending(): PlayRecord[];
  /** Pushes the pending clears and changes; true when nothing is left pending. */
  flush(): Promise<boolean>;
  /**
   * Makes every record of the owner pending again, for the next `flush()` (2026-12-28, before signing out): what is pending
   * lives in memory only, so what an earlier visit could not push is in the stored record and nowhere else.
   */
  resend(): void;
  /** Reads the record again (another tab wrote it). */
  reload(): void;
  /** A number that changes with every change (for `useSyncExternalStore`). */
  version(): number;
  subscribe(listener: () => void): () => void;
}

const isGameId = (value: string): boolean => value.length > 0 && value.length <= 128;
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const tenths = (seconds: number): number => Math.round(seconds * 10) / 10;

function readBest(value: unknown): PersonalBest | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const best = value as Record<string, unknown>;
  if (typeof best.score !== 'number' || !Number.isFinite(best.score) || !isTime(best.at)) return undefined;
  return { score: best.score, at: best.at, held: best.held === true };
}

/** A stored game record, kept to what is well formed; undefined when it is not one. */
function readRecord(game: string, value: unknown): PlayRecord | undefined {
  if (!isGameId(game) || !value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const { first, last, plays, seconds } = record;
  if (!isTime(first) || !isTime(last) || !isTime(seconds) || !Number.isInteger(plays) || (plays as number) < 0) return undefined;
  const best = readBest(record.best);
  return { game, first, last: Math.max(first, last), plays: plays as number, seconds: tenths(seconds), ...(best ? { best } : {}), ...(record.scored === true ? { scored: true as const } : {}) };
}

function readGames(value: unknown): HistorySnapshot {
  const out: HistorySnapshot = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [game, raw] of Object.entries(value as Record<string, unknown>)) {
    const record = readRecord(game, raw);
    if (record) out[game] = record;
  }
  return out;
}

/** Parses a stored record; null when there is none or it is unreadable. */
export function parseHistory(raw: string | null): HistorySnapshot | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return readGames((value as Record<string, unknown>).games);
  } catch {
    return null;
  }
}

/** The stored form: the map key is the game, so the record does not repeat it; `held` only when true. */
function serialise(state: HistorySnapshot): string {
  const games: Record<string, unknown> = {};
  for (const { game, best, ...rest } of Object.values(state)) {
    games[game] = best ? { ...rest, best: best.held ? best : { score: best.score, at: best.at } } : rest;
  }
  return JSON.stringify({ v: HISTORY_VERSION, games });
}

/** The newest `max` games by last play. */
function prune(state: HistorySnapshot, max: number): HistorySnapshot {
  const records = Object.values(state);
  if (records.length <= max) return state;
  return Object.fromEntries(newestFirst(records).slice(0, max).map((r) => [r.game, r]));
}

const byId = (a: PlayRecord, b: PlayRecord): number => (a.game < b.game ? -1 : a.game > b.game ? 1 : 0);
/** Last played first (ties by id, so the order is stable). */
const newestFirst = (records: PlayRecord[]): PlayRecord[] => [...records].sort((a, b) => b.last - a.last || byId(a, b));

/** The higher of two bests (a tie keeps the earlier, the one that set it). */
function higher(a: PersonalBest | undefined, b: PersonalBest | undefined): PersonalBest | undefined {
  if (!a) return b;
  if (!b) return a;
  return b.score > a.score || (b.score === a.score && b.at < a.at) ? b : a;
}

/** Either copy saw a live score: the game keeps score (step 31). */
const scoredOf = (a: PlayRecord, b: PlayRecord): { scored?: true } => (a.scored || b.scored ? { scored: true } : {});

/** The sync's upsert rule: the earlier first, the later last, the larger counts, the higher best. */
function unite(a: PlayRecord, b: PlayRecord): PlayRecord {
  const best = higher(a.best, b.best);
  return { game: a.game, first: Math.min(a.first, b.first), last: Math.max(a.last, b.last), plays: Math.max(a.plays, b.plays), seconds: Math.max(a.seconds, b.seconds), ...(best ? { best } : {}), ...scoredOf(a, b) };
}

/** Adoption: two owners' runs on one device, so the counts add up. */
function add(a: PlayRecord, b: PlayRecord): PlayRecord {
  const best = higher(a.best, b.best);
  return { game: a.game, first: Math.min(a.first, b.first), last: Math.max(a.last, b.last), plays: a.plays + b.plays, seconds: tenths(a.seconds + b.seconds), ...(best ? { best } : {}), ...scoredOf(a, b) };
}

const same = (a: PlayRecord | undefined, b: PlayRecord | undefined): boolean => JSON.stringify(a) === JSON.stringify(b);

export function createHistoryStore(options: HistoryStoreOptions = {}): HistoryStore {
  const storage: HistoryStoreOptions['storage'] = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  const sync = options.sync ?? null;
  const max = options.max ?? HISTORY_MAX;
  // Where storage cannot be read or written, each owner's record lives here.
  const memory = new Map<string, HistorySnapshot>();
  let loaded: { owner: string; state: HistorySnapshot } | null = null;
  let stored = storage !== null;
  let version = 0;
  const listeners = new Set<() => void>();
  // Records the sync has not taken yet: the latest per owner and game; owners whose clear is pending.
  const queue = new Map<string, { owner: string; record: PlayRecord }>();
  const clears = new Set<string>();
  let pushing: Promise<boolean> | null = null;
  let again = false;

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const read = (who: string): HistorySnapshot => {
    const kept = memory.get(who);
    if (kept) return kept;
    if (!storage) return {};
    try {
      return parseHistory(storage.getItem(historyKey(who))) ?? {};
    } catch {
      stored = false;
      return {};
    }
  };

  const load = (): HistorySnapshot => {
    const who = owner();
    if (loaded?.owner !== who) loaded = { owner: who, state: read(who) };
    return loaded.state;
  };

  const write = (who: string, next: HistorySnapshot): HistorySnapshot => {
    const state = prune(next, max);
    if (storage && !memory.has(who)) {
      try {
        storage.setItem(historyKey(who), serialise(state));
        return state;
      } catch {
        stored = false; // quota, a private window: this owner's record stays in memory
      }
    }
    memory.set(who, state);
    return state;
  };

  const remove = (who: string) => {
    memory.delete(who);
    if (!storage) return;
    try {
      if (typeof storage.removeItem === 'function') storage.removeItem(historyKey(who));
      else storage.setItem(historyKey(who), serialise({}));
    } catch {
      stored = false;
    }
  };

  /** Writes the owner's new state and tells the sync and the subscribers which games changed. */
  const commit = (who: string, next: HistorySnapshot, changed: readonly string[]) => {
    const state = write(who, next);
    loaded = { owner: who, state };
    for (const game of changed) {
      const record = state[game];
      if (record) enqueue(who, record);
    }
    notify();
    return state;
  };

  const enqueue = (who: string, record: PlayRecord) => {
    if (!sync) return;
    queue.set(`${who}\n${record.game}`, { owner: who, record });
    void flush();
  };

  async function pushOnce(): Promise<boolean> {
    if (!sync) return true;
    for (const who of [...clears]) {
      try {
        await sync.clear?.(who);
        clears.delete(who);
      } catch {
        // kept: tried again before the next push
      }
    }
    const batch = [...queue.entries()];
    const byOwner = new Map<string, PlayRecord[]>();
    for (const [, item] of batch) byOwner.set(item.owner, [...(byOwner.get(item.owner) ?? []), item.record]);
    for (const [who, changes] of byOwner) {
      if (clears.has(who)) continue; // the server must forget first
      try {
        await sync.push(who, changes);
      } catch {
        continue; // kept pending: it goes again with the next change or flush
      }
      // Done, unless a newer change of the same game came in meanwhile.
      for (const [key, item] of batch) if (item.owner === who && queue.get(key) === item) queue.delete(key);
    }
    return queue.size === 0 && clears.size === 0;
  }

  function flush(): Promise<boolean> {
    if (pushing) {
      again = true;
      return pushing;
    }
    pushing = (async () => {
      let done = await pushOnce();
      while (again) {
        again = false;
        done = await pushOnce();
      }
      return done;
    })().finally(() => {
      pushing = null;
    });
    return pushing;
  }

  return {
    owner,
    started(game) {
      if (!isGameId(game)) return null;
      const state = load();
      const at = now();
      const had = state[game];
      const record: PlayRecord = had ? { ...had, plays: had.plays + 1, last: Math.max(had.last, at) } : { game, first: at, last: at, plays: 1, seconds: 0 };
      return commit(owner(), { ...state, [game]: record }, [game])[game] ?? record;
    },
    ended(game, run) {
      if (!isGameId(game)) return null;
      const state = load();
      const at = now();
      // A run whose start is not on record (cleared meanwhile, or another tab's) still counts as one.
      const had = state[game] ?? { game, first: at, last: at, plays: 1, seconds: 0 };
      const seconds = isTime(run.seconds) ? run.seconds : 0;
      const prev = had.best?.score;
      const scored = typeof run.score === 'number' && Number.isFinite(run.score);
      const beats = scored && (prev === undefined || (run.score as number) > prev);
      const record: PlayRecord = { ...had, last: Math.max(had.last, at), seconds: tenths(had.seconds + seconds) };
      if (beats) record.best = { score: run.score as number, at, held: run.held === true };
      if (run.scored === true) record.scored = true;
      const saved = commit(owner(), { ...state, [game]: record }, [game])[game] ?? record;
      return { record: saved, newBest: beats && prev !== undefined, ...(prev === undefined ? {} : { prev }) };
    },
    get: (game) => load()[game],
    list: () => newestFirst(Object.values(load())),
    bests: () =>
      Object.values(load())
        .filter((r) => r.best)
        .sort((a, b) => (b.best?.at ?? 0) - (a.best?.at ?? 0) || byId(a, b)),
    stats() {
      const records = Object.values(load());
      return {
        games: records.length,
        plays: records.reduce((sum, r) => sum + r.plays, 0),
        seconds: tenths(records.reduce((sum, r) => sum + r.seconds, 0)),
        bests: records.filter((r) => r.best).length,
      };
    },
    snapshot: () => ({ ...load() }),
    merge(snapshot) {
      const state = load();
      const next: HistorySnapshot = { ...state };
      const changed: string[] = [];
      let differs = false;
      for (const [game, raw] of Object.entries(snapshot ?? {})) {
        const theirs = readRecord(game, raw);
        if (!theirs) continue;
        const ours = state[game];
        const united = ours ? unite(ours, theirs) : theirs;
        if (!same(united, ours)) {
          next[game] = united;
          differs = true;
        }
        // The server learns of what only this device had.
        if (!same(united, theirs)) changed.push(game);
      }
      if (!differs && changed.length === 0) return;
      commit(owner(), next, changed);
    },
    adopt(formerOwner) {
      const who = owner();
      if (!formerOwner || formerOwner === who) return 0;
      const former = read(formerOwner);
      const games = Object.keys(former);
      if (games.length === 0) return 0;
      const state = load();
      const next: HistorySnapshot = { ...state };
      let added = 0;
      for (const game of games) {
        const theirs = former[game];
        if (!theirs) continue;
        const ours = state[game];
        if (!ours) added += 1;
        next[game] = ours ? add(ours, theirs) : theirs;
      }
      remove(formerOwner);
      commit(who, next, games);
      return added;
    },
    clear() {
      const who = owner();
      for (const [key, item] of queue) if (item.owner === who) queue.delete(key);
      if (sync?.clear) clears.add(who);
      remove(who);
      loaded = { owner: who, state: {} };
      if (sync?.clear) void flush();
      notify();
    },
    persisted: () => {
      load();
      return stored && !memory.has(owner());
    },
    pending: () => [...queue.values()].map((item) => item.record),
    flush,
    resend() {
      if (!sync) return;
      const who = owner();
      for (const record of Object.values(load())) queue.set(`${who}\n${record.game}`, { owner: who, record });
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

// The app's one store, made on first use (nothing touches storage at import time). Another tab's
// write (the storage event) re-reads it, so a run played there shows here too.
let appStore: HistoryStore | null = null;

/** The app's play history: the current identity's, in `localStorage` (memory where it refuses); step 24: an account's is synced with Supabase (`supabase/historySync.ts`), a guest's stays on the device. */
export function appHistory(): HistoryStore {
  if (appStore) return appStore;
  const store = createHistoryStore({ sync: appCloud()?.history ?? null });
  appStore = store;
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key.startsWith(HISTORY_KEY_PREFIX)) store.reload();
    });
  }
  return store;
}
