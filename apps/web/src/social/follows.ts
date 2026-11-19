import { isHandle } from '@sap/shared';
import { safeLocalStorage, who as appWho, type KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';

/**
 * v1.1 step 3: the creators an ACCOUNT follows (a guest is asked to sign in first), local-first like the
 * likes and saves of step 29: the device keeps the list per owner (`sap:follows:<account id>`), a toggle
 * answers at once, and the cloud's sync stores it in `public.follows` (the feed's ranking reads it there)
 * and fills a fresh device at start. A push that fails stays pending until the next toggle or start.
 */
export const FOLLOWS_KEY_PREFIX = 'sap:follows:';
export const FOLLOWS_VERSION = 1;
export const FOLLOWS_MAX = 500;

export const followsKey = (owner: string): string => `${FOLLOWS_KEY_PREFIX}${owner}`;

export interface FollowChange {
  creator: string;
  on: boolean;
  at: number;
}

/** The server seam (`supabase/followsSync.ts`). */
export interface FollowsSync {
  push(owner: string, changes: readonly FollowChange[]): Promise<void>;
  pull?(owner: string): Promise<string[]>;
}

export interface FollowsStore {
  owner(): string;
  has(handle: string): boolean;
  /** The handles followed, newest first. */
  list(): string[];
  /** Follows or unfollows; returns whether the handle is followed now. */
  toggle(handle: string): boolean;
  set(handle: string, on: boolean): boolean;
  /** The server's list united with the device's (a change still pending on the device wins). */
  merge(handles: readonly string[]): void;
  pending(): FollowChange[];
  flush(): Promise<boolean>;
  reload(): void;
  clear(): void;
  version(): number;
  subscribe(listener: () => void): () => void;
}

export interface FollowsStoreOptions {
  storage?: KeyValueStore | null;
  owner?: () => string;
  now?: () => number;
  sync?: FollowsSync | null;
  max?: number;
}

interface Snapshot {
  v: number;
  follows: Record<string, number>;
  pending: FollowChange[];
}

const empty = (): Snapshot => ({ v: FOLLOWS_VERSION, follows: {}, pending: [] });

export function parseFollows(raw: string | null): Snapshot {
  if (!raw) return empty();
  try {
    const value = JSON.parse(raw) as Partial<Snapshot>;
    if (!value || value.v !== FOLLOWS_VERSION || typeof value.follows !== 'object' || value.follows === null) return empty();
    const follows: Record<string, number> = {};
    for (const [handle, at] of Object.entries(value.follows)) if (isHandle(handle) && typeof at === 'number') follows[handle] = at;
    const pending = Array.isArray(value.pending) ? value.pending.filter((c): c is FollowChange => !!c && isHandle(c.creator) && typeof c.on === 'boolean' && typeof c.at === 'number') : [];
    return { v: FOLLOWS_VERSION, follows, pending };
  } catch {
    return empty();
  }
}

export function createFollowsStore(options: FollowsStoreOptions = {}): FollowsStore {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const owner = options.owner ?? appWho;
  const now = options.now ?? (() => Date.now());
  const max = options.max ?? FOLLOWS_MAX;
  const listeners = new Set<() => void>();
  let version = 0;
  let readFor: string | null = null;
  let state: Snapshot = empty();
  let flushing: Promise<boolean> | null = null;

  const load = () => {
    const who = owner();
    if (readFor === who) return;
    readFor = who;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(followsKey(who)) ?? null;
    } catch {
      raw = null;
    }
    state = parseFollows(raw);
  };
  const save = () => {
    try {
      storage?.setItem(followsKey(owner()), JSON.stringify(state));
    } catch {
      // Memory only for this page.
    }
  };
  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const store: FollowsStore = {
    owner,
    has(handle) {
      load();
      return handle in state.follows;
    },
    list() {
      load();
      return Object.entries(state.follows)
        .sort((a, b) => b[1] - a[1])
        .map(([handle]) => handle);
    },
    set(handle, on) {
      load();
      if (!isHandle(handle)) return false;
      if ((handle in state.follows) === on) return on;
      const at = now();
      const follows = { ...state.follows };
      if (on) follows[handle] = at;
      else delete follows[handle];
      const kept = Object.entries(follows).sort((a, b) => b[1] - a[1]).slice(0, max);
      state = { v: FOLLOWS_VERSION, follows: Object.fromEntries(kept), pending: [...state.pending.filter((c) => c.creator !== handle), { creator: handle, on, at }] };
      save();
      notify();
      void store.flush();
      return on;
    },
    toggle(handle) {
      return store.set(handle, !store.has(handle));
    },
    merge(handles) {
      load();
      const waiting = new Map(state.pending.map((c) => [c.creator, c]));
      const follows = { ...state.follows };
      let changed = false;
      for (const handle of handles) {
        if (!isHandle(handle) || handle in follows || waiting.get(handle)?.on === false) continue;
        follows[handle] = 0;
        changed = true;
      }
      if (!changed) return;
      state = { ...state, follows };
      save();
      notify();
    },
    pending() {
      load();
      return [...state.pending];
    },
    async flush() {
      load();
      const sync = options.sync;
      if (!sync || !state.pending.length) return state.pending.length === 0;
      // A push on its way: this flush goes after it (what it did not send goes then).
      if (flushing) return flushing.then(() => store.flush());
      const who = owner();
      const sent = [...state.pending];
      flushing = sync
        .push(who, sent)
        .then(() => {
          if (owner() === who) {
            state = { ...state, pending: state.pending.filter((c) => !sent.some((s) => s.creator === c.creator && s.at === c.at)) };
            save();
          }
          return true;
        })
        .catch(() => false)
        .finally(() => {
          flushing = null;
        });
      return flushing;
    },
    reload() {
      readFor = null;
      load();
      notify();
    },
    clear() {
      load();
      state = empty();
      save();
      notify();
    },
    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return store;
}

let appStore: FollowsStore | null = null;

/** The app's follows (the current account's), synced with the server when Supabase is configured. */
export function appFollows(): FollowsStore {
  if (appStore) return appStore;
  appStore = createFollowsStore({ sync: appCloud()?.follows ?? null });
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key.startsWith(FOLLOWS_KEY_PREFIX)) appStore?.reload();
    });
  }
  return appStore;
}

/** Tests only: forget the app's store. */
export function resetAppFollows(): void {
  appStore = null;
}
