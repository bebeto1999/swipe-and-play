import { useEffect, useSyncExternalStore } from 'react';
import { appSocial, type GameCounts, type SocialSource } from './creators';

/**
 * v1.1 step 3: real counts on the card's rail (likes and saves; since 2026-12-09 shares too) from the hourly
 * tables, never invented: the server answers from the first event (the owner's request of 2026-12-09; it waited
 * for `COUNTS_MIN` plays before) and never for a teen creator's game, and the rail shows a number only while it
 * is above 0. The hourly tables are written at 5 past each hour, so a new like shows within the hour. The
 * cards ask one game at a time; this cache batches what a frame's cards
 * ask into one request (at most `COUNTS_BATCH`), keeps an answer `COUNTS_TTL_MS`, and a failure as
 * "nothing to show" for `COUNTS_RETRY_MS`. Without a server, nothing is asked and nothing shown.
 */
export const COUNTS_BATCH = 50;
export const COUNTS_TTL_MS = 5 * 60_000;
export const COUNTS_RETRY_MS = 60_000;

export interface CountsCache<T = GameCounts> {
  /** The counts known for a game (null: nothing to show), undefined while unknown. */
  get(id: string): T | null | undefined;
  /** Asks for a game's counts (batched with the others asked in the same tick). */
  request(id: string): void;
  version(): number;
  subscribe(listener: () => void): () => void;
}

export interface CountsCacheOptions {
  source: SocialSource | null;
  now?: () => number;
  /** How a batch waits for the others (a microtask by default). */
  schedule?: (run: () => void) => void;
}

export function createCountsCache(options: CountsCacheOptions): CountsCache {
  const source = options.source;
  return createBatchCache<GameCounts>({ fetch: source ? (ids) => source.counts(ids) : null, ...(options.now ? { now: options.now } : {}), ...(options.schedule ? { schedule: options.schedule } : {}) });
}

/** v1.1 step 6: the same batching for any per-game answer (the comment counts of `social/comments.ts`). */
export interface BatchCacheOptions<T> {
  /** One request for a batch of ids; null: nothing is ever asked (no server). */
  fetch: ((ids: string[]) => Promise<Map<string, T>>) | null;
  now?: () => number;
  schedule?: (run: () => void) => void;
}

export function createBatchCache<T>(options: BatchCacheOptions<T>): CountsCache<T> {
  const now = options.now ?? (() => Date.now());
  const schedule = options.schedule ?? ((run: () => void) => void Promise.resolve().then(run));
  const known = new Map<string, { counts: T | null; until: number }>();
  const waiting = new Set<string>();
  const asking = new Set<string>();
  const listeners = new Set<() => void>();
  let version = 0;
  let queued = false;

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const run = () => {
    queued = false;
    const fetchBatch = options.fetch;
    const ids = [...waiting].slice(0, COUNTS_BATCH);
    for (const id of ids) {
      waiting.delete(id);
      asking.add(id);
    }
    if (waiting.size) {
      queued = true;
      schedule(run);
    }
    if (!fetchBatch || !ids.length) return;
    fetchBatch(ids)
      .then((found) => {
        const until = now() + COUNTS_TTL_MS;
        for (const id of ids) known.set(id, { counts: found.get(id) ?? null, until });
      })
      .catch(() => {
        const until = now() + COUNTS_RETRY_MS;
        for (const id of ids) known.set(id, { counts: null, until });
      })
      .finally(() => {
        for (const id of ids) asking.delete(id);
        notify();
      });
  };

  return {
    get(id) {
      const entry = known.get(id);
      return entry ? entry.counts : undefined;
    },
    request(id) {
      if (!options.fetch || asking.has(id) || waiting.has(id)) return;
      const entry = known.get(id);
      if (entry && entry.until > now()) return;
      waiting.add(id);
      if (!queued) {
        queued = true;
        schedule(run);
      }
    },
    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let appCache: CountsCache | null = null;

/** The app's counts cache (on the app's social source). */
export function appCounts(): CountsCache {
  appCache ??= createCountsCache({ source: appSocial() });
  return appCache;
}

/** Tests only: forget the app's cache. */
export function resetAppCounts(): void {
  appCache = null;
}

/** A game's real counts, or null (nothing to show): asked once the component shows. */
export function useGameCounts<T = GameCounts>(id: string, cache: CountsCache<T> = appCounts() as unknown as CountsCache<T>): T | null {
  useSyncExternalStore(cache.subscribe, cache.version, cache.version);
  useEffect(() => {
    cache.request(id);
  }, [cache, id]);
  return cache.get(id) ?? null;
}
