import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * What Home keeps on this device only (part 4a): the player's recent searches (the search screen lists them while the field
 * is empty) and the circles they opened (a circle's coral-to-cyan ring goes once its new game was seen here). Nothing of it
 * leaves the device; Clear everything takes it with every other `sap:` key.
 */
export const RECENT_SEARCHES_KEY = 'sap:home-searches';
export const SEEN_CIRCLES_KEY = 'sap:home-seen';
/** How many recent searches are kept (newest first). */
export const RECENT_MAX = 8;
/** How many opened circles are remembered (the oldest go first). */
export const SEEN_MAX = 200;

const readList = (storage: KeyValueStore | null, key: string): string[] => {
  try {
    const value: unknown = JSON.parse(storage?.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 100) : [];
  } catch {
    return [];
  }
};

const writeList = (storage: KeyValueStore | null, key: string, list: readonly string[]) => {
  try {
    storage?.setItem(key, JSON.stringify(list));
  } catch {
    // A full or closed storage: the list stays as it was.
  }
};

/** The recent searches, newest first. */
export const recentSearches = (storage: KeyValueStore | null = safeLocalStorage()): string[] => readList(storage, RECENT_SEARCHES_KEY).slice(0, RECENT_MAX);

/** Keeps a search (trimmed; a repeat moves to the front); returns the list. */
export function addRecentSearch(query: string, storage: KeyValueStore | null = safeLocalStorage()): string[] {
  const text = query.trim().slice(0, 30);
  if (!text) return recentSearches(storage);
  const next = [text, ...recentSearches(storage).filter((item) => item.toLowerCase() !== text.toLowerCase())].slice(0, RECENT_MAX);
  writeList(storage, RECENT_SEARCHES_KEY, next);
  return next;
}

/** Takes one search off the list (its x); returns the list. */
export function removeRecentSearch(query: string, storage: KeyValueStore | null = safeLocalStorage()): string[] {
  const next = recentSearches(storage).filter((item) => item !== query);
  writeList(storage, RECENT_SEARCHES_KEY, next);
  return next;
}

const seenKey = (handle: string, game: string) => `${handle} ${game}`;

/** Whether this device opened `handle`'s circle on `game`. */
export function circleSeen(handle: string, game: string, storage: KeyValueStore | null = safeLocalStorage()): boolean {
  return readList(storage, SEEN_CIRCLES_KEY).includes(seenKey(handle, game));
}

/** Marks a circle opened on this device. */
export function markCircleSeen(handle: string, game: string, storage: KeyValueStore | null = safeLocalStorage()): void {
  const key = seenKey(handle, game);
  const list = readList(storage, SEEN_CIRCLES_KEY).filter((item) => item !== key);
  writeList(storage, SEEN_CIRCLES_KEY, [...list, key].slice(-SEEN_MAX));
}
