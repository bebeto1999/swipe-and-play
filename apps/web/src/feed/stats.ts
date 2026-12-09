import { useEffect, useState, useSyncExternalStore } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { KeyValueStore } from '../identity/guest';
import { appCloud } from '../supabase/cloud';
import { parseGameStats, type GameStats } from './thompson';

/**
 * The games' records for the feed's Thompson sampling (`thompson.ts`): fetched once per page load from the server's
 * `game_stats()` (supabase/migrations/20261209010000_game_stats.sql), kept on the device (`STATS_CACHE_KEY`) for the next
 * visit, and frozen for the tab session in its plan (`session.ts`), so a reload deals the same order.
 *
 * Which records a session uses, decided once:
 * - a reload or Back: the session's own (or none, as the session decided);
 * - a new session: the device's copy from an earlier visit, at once (no wait), while a fresh copy is fetched for next time;
 * - a first visit (no copy): the fetch, for at most `STATS_WAIT_MS` (the feed shows its finding note meanwhile; a new
 *   player is usually on the welcome then); when it does not come in time, none: the plain shuffle, as before.
 * Without Supabase (the tests, the e2e, the lint) nothing is fetched and the session has none: the plain shuffle.
 */
export const STATS_RPC = 'game_stats';
/** The device's copy: `{fetchedAt, stats}` JSON. The `sap:` prefix: "Clear everything" removes it. */
export const STATS_CACHE_KEY = 'sap:game-stats';
/** How long a first visit waits for the records before it deals without them. */
export const STATS_WAIT_MS = 1500;
/** A copy older than this is not used (a device back after a long time waits for fresh records instead). */
export const STATS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type { GameStats };

/** The device's copy, or null when there is none, it is too old or it cannot be read. */
export function readStatsCache(storage: KeyValueStore | null, now: number = Date.now()): GameStats | null {
  try {
    const raw = storage?.getItem(STATS_CACHE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { fetchedAt?: unknown; stats?: unknown } | null;
    const fetchedAt = value?.fetchedAt;
    if (typeof fetchedAt !== 'number' || !Number.isFinite(fetchedAt) || now - fetchedAt > STATS_MAX_AGE_MS || fetchedAt > now + 60_000) return null;
    return parseGameStats(value?.stats);
  } catch {
    return null;
  }
}

/** Keeps the records on the device for the next visit. False when the storage refuses. */
export function writeStatsCache(storage: KeyValueStore | null, stats: GameStats, now: number = Date.now()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(STATS_CACHE_KEY, JSON.stringify({ fetchedAt: now, stats }));
    return true;
  } catch {
    return false;
  }
}

/** Fetches the records; rejects on any failure. */
export type FetchStats = () => Promise<GameStats>;

/** `game_stats()` through the app's Supabase client. It needs no session (granted to anon too): the first visit does not wait for one. */
export function supabaseGameStats(source: { client: () => Promise<SupabaseClient> }): FetchStats {
  return async () => {
    const client = await source.client();
    const { data, error } = await client.rpc(STATS_RPC);
    if (error) throw new Error(`game_stats: ${error.message}`);
    const stats = parseGameStats(data);
    if (!stats) throw new Error('game_stats: not {at, games}');
    return stats;
  };
}

let appFetch: FetchStats | null | undefined;

/** The app's fetch, or null without Supabase (tests, the e2e, the lint, `VITE_SUPABASE_OFF`). */
export function appGameStats(): FetchStats | null {
  if (appFetch === undefined) {
    const cloud = appCloud();
    appFetch = cloud ? supabaseGameStats(cloud) : null;
  }
  return appFetch;
}

/** Tests only: forget the app's fetch. */
export function resetGameStatsForTests(): void {
  appFetch = undefined;
}

/** The session's records: undefined while undecided, null for none, else the records. */
export type SessionStats = GameStats | null | undefined;

export interface SessionStatsOptions {
  /** What the plan already decided (a reload, a device copy, none), or undefined to wait for the fetch. */
  initial: SessionStats;
  /** The fetch, or null for none (then an undecided session decides none at once). */
  fetch: FetchStats | null;
  /** The device's storage for the copy. */
  local: KeyValueStore | null;
  /** Called once with the decision of an undecided session (to keep it in the tab session). */
  decided?: (stats: GameStats | null) => void;
  waitMs?: number;
  now?: () => number;
}

export interface SessionStatsStore {
  get(): SessionStats;
  subscribe(listener: () => void): () => void;
  /** Starts the fetch (and the wait); returns the stop. Call it from an effect. */
  start(): () => void;
}

/** The session's decision as a store: see the module comment. */
export function createSessionStats(options: SessionStatsOptions): SessionStatsStore {
  let value: SessionStats = options.initial === undefined && !options.fetch ? null : options.initial;
  const listeners = new Set<() => void>();
  const decide = (stats: GameStats | null) => {
    if (value !== undefined) return;
    value = stats;
    options.decided?.(stats);
    for (const listener of listeners) listener();
  };
  if (options.initial === undefined && !options.fetch) options.decided?.(null);
  return {
    get: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start() {
      const fetch = options.fetch;
      if (!fetch) return () => undefined;
      let stopped = false;
      const timer = value === undefined ? setTimeout(() => decide(null), options.waitMs ?? STATS_WAIT_MS) : undefined;
      fetch().then(
        (stats) => {
          writeStatsCache(options.local, stats, (options.now ?? Date.now)());
          if (!stopped) decide(stats);
        },
        () => {
          if (!stopped) decide(null);
        },
      );
      return () => {
        stopped = true;
        if (timer !== undefined) clearTimeout(timer);
      };
    },
  };
}

const noListener = () => () => undefined;

/** The session's records for the app: `createSessionStats` once per page load, started on mount. */
export function useSessionStats(options: SessionStatsOptions | null): SessionStats {
  const [store] = useState(() => (options ? createSessionStats(options) : null));
  useEffect(() => store?.start(), [store]);
  return useSyncExternalStore(store ? store.subscribe : noListener, () => (store ? store.get() : null), () => (store ? store.get() : null));
}
