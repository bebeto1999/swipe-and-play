import { safeLocalStorage, who as currentWho, type KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';

/**
 * Likes and saves (step 29), local-first: what the player liked and saved, kept on this device per
 * owner (the guest id today; the account id once step 24 upgrades the guest), so the side rail's
 * toggles are instant and the Saved screen lists them without a network. Nothing here talks to a
 * server: `ReactionsSync` is the seam step 23/24 implements against Supabase (the `likes` and `saves`
 * tables), and `adopt` is the hook step 24 calls after `upgrade()` to carry the guest's reactions over
 * to the account.
 *
 * Storage: one record per owner under `reactionsKey(owner)` (`sap:reactions:<owner>`), JSON
 * `{ v: 1, like: { [gameId]: at }, save: { [gameId]: at } }` with `at` the epoch ms the reaction was
 * set (the Saved list is newest first by it). Nothing about the visitor is kept beside the owner id
 * already in `sap:guest`. Where storage is missing or refuses (a private window, blocked site data, a
 * full quota) the record lives in memory for the page's life; `persisted()` says which.
 *
 * Counts are not kept or shown: there is no shared data yet (step 23), and a count of one's own taps
 * would be an invented number on the card (the Floor).
 */
export const REACTION_KINDS = ['like', 'save'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const REACTIONS_KEY_PREFIX = 'sap:reactions:';
export const REACTIONS_VERSION = 1;
/** Each kind keeps the newest this many games (a record stays a few KB). */
export const REACTIONS_MAX = 500;

/** The storage key of an owner's reactions. */
export const reactionsKey = (owner: string): string => `${REACTIONS_KEY_PREFIX}${owner}`;

/** One kind's reactions: game id to when it was set (epoch ms). */
export type ReactionSet = Record<string, number>;
/** Every reaction of one owner. */
export interface ReactionSnapshot {
  like: ReactionSet;
  save: ReactionSet;
}
/** One toggle, as the sync sends it: the game's `kind` turned `on` or off at `at`. */
export interface ReactionChange {
  kind: ReactionKind;
  game: string;
  on: boolean;
  at: number;
}
/** A listed reaction. */
export interface ReactionEntry {
  game: string;
  at: number;
}

/**
 * The account seam (steps 23 and 24; step 23 implements it on Supabase: `supabase/reactionsSync.ts`).
 * - `push(owner, changes)`: the diff since the last successful push, coalesced per game and kind (the
 *   last toggle wins), for `owner`. Resolve once the server stored it; reject to keep the changes
 *   pending (they go again with the next change or `flush()`). Idempotent on the server: an `on` is an
 *   upsert of `(owner, game)`, an off a delete, so a resent diff is harmless.
 * - `pull(owner)` (optional): the server's reactions for `owner`, merged with `merge()` at sign-in.
 */
export interface ReactionsSync {
  push(owner: string, changes: readonly ReactionChange[]): Promise<void>;
  pull?(owner: string): Promise<ReactionSnapshot>;
}

export interface ReactionsStoreOptions {
  /** Where the record is kept: the page's `localStorage` when omitted, null for memory only. */
  storage?: KeyValueStore | null;
  /** Whose reactions these are: the current identity's id (`who()`: the guest id, the account id after step 24). */
  owner?: () => string;
  now?: () => number;
  /** The server sync (steps 23 and 24); none by default. */
  sync?: ReactionsSync | null;
  /** Per kind. */
  max?: number;
}

export interface ReactionsStore {
  /** The owner the store reads and writes now. */
  owner(): string;
  has(kind: ReactionKind, game: string): boolean;
  /** Both reactions of a game. */
  of(game: string): Record<ReactionKind, boolean>;
  /** Sets one reaction; the change, or null when it already was so. */
  set(kind: ReactionKind, game: string, on: boolean): ReactionChange | null;
  /** Flips one reaction; the change (its `on` is the new state). */
  toggle(kind: ReactionKind, game: string): ReactionChange;
  /** One kind's games, newest first. */
  list(kind: ReactionKind): ReactionEntry[];
  /** A copy of every reaction of the owner. */
  snapshot(): ReactionSnapshot;
  /** Unites a snapshot (the server's, step 24) with the owner's: a game in either is kept, the newer time wins. */
  merge(snapshot: ReactionSnapshot): void;
  /** Step 24, after `upgrade()`: the reactions kept for `formerOwner` (the guest id) are merged into the current owner's (the account). Returns how many games were added. */
  adopt(formerOwner: string): number;
  /**
   * Step 30, the profile's "Clear my history": every like and save of the owner goes from this
   * device; with a sync each one is pushed as turned off (a delete on the server, like an un-like).
   * Returns how many reactions were removed.
   */
  clear(): number;
  /** Whether the record is in storage (false: memory only, gone on reload). */
  persisted(): boolean;
  /** The changes the sync has not taken yet (empty without a sync). */
  pending(): ReactionChange[];
  /** Pushes the pending changes; true when nothing is left pending. */
  flush(): Promise<boolean>;
  /** Reads the record again (another tab wrote it). */
  reload(): void;
  /** A number that changes with every change (for `useSyncExternalStore`). */
  version(): number;
  subscribe(listener: () => void): () => void;
}

const empty = (): ReactionSnapshot => ({ like: {}, save: {} });

const isGameId = (value: string): boolean => value.length > 0 && value.length <= 128;

/** A stored set, kept to what is well formed. */
function readSet(value: unknown): ReactionSet {
  const out: ReactionSet = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [game, at] of Object.entries(value as Record<string, unknown>)) {
    if (isGameId(game) && typeof at === 'number' && Number.isFinite(at)) out[game] = at;
  }
  return out;
}

/** Parses a stored record; null when there is none or it is unreadable. */
export function parseReactions(raw: string | null): ReactionSnapshot | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    return { like: readSet(record.like), save: readSet(record.save) };
  } catch {
    return null;
  }
}

/** The newest `max` of a set. */
function trim(set: ReactionSet, max: number): ReactionSet {
  const entries = Object.entries(set);
  if (entries.length <= max) return set;
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, max));
}

/** A set's games, newest first (ties by id, so the order is stable). */
function newestFirst(set: ReactionSet): ReactionEntry[] {
  return Object.entries(set)
    .map(([game, at]) => ({ game, at }))
    .sort((a, b) => b.at - a.at || (a.game < b.game ? -1 : a.game > b.game ? 1 : 0));
}

function unite(into: ReactionSet, from: ReactionSet): number {
  let added = 0;
  for (const [game, at] of Object.entries(from)) {
    const had = into[game];
    if (had === undefined) added += 1;
    if (had === undefined || at > had) into[game] = at;
  }
  return added;
}

export function createReactionsStore(options: ReactionsStoreOptions = {}): ReactionsStore {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? currentWho;
  const now = options.now ?? (() => Date.now());
  const sync = options.sync ?? null;
  const max = options.max ?? REACTIONS_MAX;
  // Where storage cannot be read or written, each owner's record lives here.
  const memory = new Map<string, ReactionSnapshot>();
  let loaded: { owner: string; state: ReactionSnapshot } | null = null;
  let stored = storage !== null;
  let version = 0;
  const listeners = new Set<() => void>();
  // Changes the sync has not taken yet: the last per owner, kind and game.
  const queue = new Map<string, { owner: string; change: ReactionChange }>();
  let pushing: Promise<boolean> | null = null;
  let again = false;

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const read = (who: string): ReactionSnapshot => {
    const kept = memory.get(who);
    if (kept) return kept;
    if (!storage) return empty();
    try {
      return parseReactions(storage.getItem(reactionsKey(who))) ?? empty();
    } catch {
      stored = false;
      return empty();
    }
  };

  const load = (): ReactionSnapshot => {
    const who = owner();
    if (loaded?.owner !== who) loaded = { owner: who, state: read(who) };
    return loaded.state;
  };

  const write = (who: string, state: ReactionSnapshot) => {
    state.like = trim(state.like, max);
    state.save = trim(state.save, max);
    if (storage && !memory.has(who)) {
      try {
        storage.setItem(
          reactionsKey(who),
          JSON.stringify({ v: REACTIONS_VERSION, like: state.like, save: state.save }),
        );
        return;
      } catch {
        stored = false; // quota, a private window: this owner's record stays in memory
      }
    }
    memory.set(who, state);
  };

  const enqueue = (who: string, change: ReactionChange) => {
    if (!sync) return;
    queue.set(`${who}\n${change.kind}\n${change.game}`, { owner: who, change });
    void flush();
  };

  async function pushOnce(): Promise<boolean> {
    if (!sync) return true;
    const batch = [...queue.entries()];
    const byOwner = new Map<string, ReactionChange[]>();
    for (const [, { owner: who, change }] of batch)
      byOwner.set(who, [...(byOwner.get(who) ?? []), change]);
    for (const [who, changes] of byOwner) {
      try {
        await sync.push(who, changes);
      } catch {
        continue; // kept pending: it goes again with the next change or flush
      }
      // Done, unless a newer toggle of the same game came in meanwhile.
      for (const [key, item] of batch)
        if (item.owner === who && queue.get(key) === item) queue.delete(key);
    }
    return queue.size === 0;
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

  const set = (kind: ReactionKind, game: string, on: boolean): ReactionChange | null => {
    if (!isGameId(game)) return null;
    const state = load();
    const was = state[kind][game] !== undefined;
    if (was === on) return null;
    const at = now();
    const next: ReactionSnapshot = { like: { ...state.like }, save: { ...state.save } };
    if (on) next[kind][game] = at;
    else delete next[kind][game];
    const who = owner();
    write(who, next);
    loaded = { owner: who, state: next };
    const change: ReactionChange = { kind, game, on, at };
    enqueue(who, change);
    notify();
    return change;
  };

  return {
    owner,
    has: (kind, game) => load()[kind][game] !== undefined,
    of: (game) => {
      const state = load();
      return { like: state.like[game] !== undefined, save: state.save[game] !== undefined };
    },
    set,
    toggle(kind, game) {
      const on = load()[kind][game] === undefined;
      return set(kind, game, on) ?? { kind, game, on, at: now() };
    },
    list: (kind) => newestFirst(load()[kind]),
    snapshot: () => {
      const state = load();
      return { like: { ...state.like }, save: { ...state.save } };
    },
    merge(snapshot) {
      const state = load();
      const next: ReactionSnapshot = { like: { ...state.like }, save: { ...state.save } };
      const added =
        unite(next.like, readSet(snapshot.like)) + unite(next.save, readSet(snapshot.save));
      const changed = added > 0 || JSON.stringify(next) !== JSON.stringify(state);
      if (!changed) return;
      const who = owner();
      write(who, next);
      loaded = { owner: who, state: next };
      notify();
    },
    adopt(formerOwner) {
      const who = owner();
      if (!formerOwner || formerOwner === who) return 0;
      const former = read(formerOwner);
      const state = load();
      const next: ReactionSnapshot = { like: { ...state.like }, save: { ...state.save } };
      const added = unite(next.like, former.like) + unite(next.save, former.save);
      if (added === 0) return 0;
      write(who, next);
      loaded = { owner: who, state: next };
      // The account's server copy learns of them through the sync (step 24 pushes them as changes).
      for (const kind of REACTION_KINDS)
        for (const [game, at] of Object.entries(former[kind]))
          if (next[kind][game] === at) enqueue(who, { kind, game, on: true, at });
      notify();
      return added;
    },
    clear() {
      const state = load();
      const who = owner();
      const at = now();
      let removed = 0;
      for (const kind of REACTION_KINDS)
        for (const game of Object.keys(state[kind])) {
          removed += 1;
          enqueue(who, { kind, game, on: false, at });
        }
      if (removed === 0) return 0;
      memory.delete(who);
      write(who, empty());
      loaded = { owner: who, state: empty() };
      notify();
      return removed;
    },
    persisted: () => {
      load();
      return stored && !memory.has(owner());
    },
    pending: () => [...queue.values()].map((item) => item.change),
    flush,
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
// write (the storage event) re-reads it, so a game saved there shows here too.
let appStore: ReactionsStore | null = null;

/**
 * The app's reactions: the current identity's, in `localStorage` (memory where it refuses). Step 23:
 * synced with Supabase's `likes` and `saves` when Supabase is configured (`supabase/reactionsSync.ts`;
 * `main.tsx` runs the two-way merge at start), none otherwise.
 */
export function appReactions(): ReactionsStore {
  if (appStore) return appStore;
  const store = createReactionsStore({ sync: appCloud()?.reactions ?? null });
  appStore = store;
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key.startsWith(REACTIONS_KEY_PREFIX)) store.reload();
    });
  }
  return store;
}
