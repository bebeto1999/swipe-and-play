import type { Tracker } from '../events/track';
import type { GuestStore } from '../identity/guest';

/**
 * Settings' "Clear everything on this device" (step 32). Everything the app keeps about the player
 * lives under keys that start with `sap:` (`localStorage`: the guest id, the welcome flag, the visit
 * and seen-games memory, the test arm, the moods, likes and saves, the play history, challenges,
 * settings, hidden games and queued reports; `sessionStorage`: the feed's tab session and the handle
 * hint) plus the event queue in IndexedDB and (step 36) the creator's own pictures (their IndexedDB
 * database, `databases`). All of it goes; the guest is forgotten (`forget()`: the
 * next page load makes a new random guest, unlinked to the old one) and the app's stores re-read the
 * now empty storage. The caller then reloads the app (`/`), which opens on the welcome as for a first
 * visit. The service worker's copy of the public catalog is not the player's and stays.
 */
export const APP_KEY_PREFIX = 'sap:';

/** The storage the clear walks: read its keys, remove them. */
export type ClearableStorage = Pick<Storage, 'removeItem' | 'key' | 'length'>;

export interface ClearOptions {
  /** The page's `localStorage` (null: none to clear). */
  local: ClearableStorage | null;
  /** The page's `sessionStorage` (null: none to clear). */
  session: ClearableStorage | null;
  /** The event pipeline: its queue and recent list are emptied. */
  events?: Pick<Tracker, 'clear'> | null;
  /** The identity: the guest is forgotten. */
  guest?: Pick<GuestStore, 'forget'> | null;
  /**
   * The app's stores (history, reactions, challenges, reports, settings): each one's `clear()` first
   * (a store kept in memory where storage refused has nothing in storage to remove), then `reload()`
   * once the storage is empty.
   */
  stores?: ReadonlyArray<{ reload(): void; clear?(): unknown }>;
  /** Step 36: IndexedDB databases deleted whole (the creator's own pictures, `sap-photos`). */
  databases?: readonly string[];
  /** The IndexedDB they live in (the page's by default; tests pass a fake). */
  indexedDB?: IDBFactory | null;
}

/** How long a database deletion may take before the clear goes on (a blocked one finishes when the page reloads). */
export const DELETE_DATABASE_MS = 2000;

/** Deletes one IndexedDB database; true when it went (false: missing IndexedDB, an error or too slow). */
export function deleteDatabase(factory: IDBFactory | null | undefined, name: string, timeoutMs: number = DELETE_DATABASE_MS): Promise<boolean> {
  if (!factory) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    const end = (ok: boolean) => {
      clearTimeout(timer);
      resolve(ok);
    };
    try {
      const request = factory.deleteDatabase(name);
      request.onsuccess = () => end(true);
      request.onerror = () => end(false);
    } catch {
      end(false);
    }
  });
}

export interface ClearResult {
  /** How many storage keys were removed. */
  keys: number;
  /** How many queued events were removed. */
  events: number;
}

/** The keys of a storage that start with `prefix`. */
export function appKeys(storage: ClearableStorage | null, prefix: string = APP_KEY_PREFIX): string[] {
  if (!storage) return [];
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(prefix)) keys.push(key);
    }
  } catch {
    // Unreadable storage: nothing to list.
  }
  return keys;
}

function removeKeys(storage: ClearableStorage | null): number {
  let removed = 0;
  for (const key of appKeys(storage)) {
    try {
      storage?.removeItem(key);
      removed += 1;
    } catch {
      // A key that cannot be removed stays; the rest still go.
    }
  }
  return removed;
}

export async function clearEverything(options: ClearOptions): Promise<ClearResult> {
  for (const store of options.stores ?? []) store.clear?.();
  const keys = removeKeys(options.local) + removeKeys(options.session);
  options.guest?.forget();
  let events = 0;
  try {
    events = (await options.events?.clear()) ?? 0;
  } catch {
    // The queue could not be read: what is left of it goes with the browser's own site data.
  }
  const factory = options.indexedDB === undefined ? (typeof indexedDB === 'undefined' ? null : indexedDB) : options.indexedDB;
  for (const name of options.databases ?? []) await deleteDatabase(factory, name);
  for (const store of options.stores ?? []) store.reload();
  return { keys, events };
}

/** The page's storages, or null where they are missing or reading them throws. */
export function pageStorages(): { local: ClearableStorage | null; session: ClearableStorage | null } {
  const get = (pick: () => Storage): ClearableStorage | null => {
    try {
      return pick();
    } catch {
      return null;
    }
  };
  return { local: get(() => window.localStorage), session: get(() => window.sessionStorage) };
}
