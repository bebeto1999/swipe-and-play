import { afterEach, describe, expect, it, vi } from 'vitest';
import { STATS_CACHE_KEY, STATS_MAX_AGE_MS, createSessionStats, readStatsCache, writeStatsCache, type GameStats } from './stats';

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
}
const RECORDS: GameStats = { at: '2026-12-09T08:00:00Z', games: { a: [10, 4] } };
const NOW = 1_800_000_000_000;

afterEach(() => vi.useRealTimers());

describe('the games’ records on the device (2026-12-09)', () => {
  it('keeps a copy for the next visit, read back while it is under a week old', () => {
    const local = memory();
    expect(readStatsCache(local, NOW)).toBeNull();
    expect(writeStatsCache(local, RECORDS, NOW)).toBe(true);
    expect(readStatsCache(local, NOW + 1000)).toEqual(RECORDS);
    expect(readStatsCache(local, NOW + STATS_MAX_AGE_MS + 1), 'too old').toBeNull();
    local.setItem(STATS_CACHE_KEY, '{nope');
    expect(readStatsCache(local, NOW)).toBeNull();
    expect(readStatsCache(null, NOW)).toBeNull();
  });

  it('a session that decided keeps its decision; the fetch only refreshes the copy', async () => {
    const local = memory();
    const decided = vi.fn();
    const fetch = vi.fn(async () => RECORDS);
    const store = createSessionStats({ initial: null, fetch, local, decided, now: () => NOW });
    store.start();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.get()).toBeNull();
    expect(decided).not.toHaveBeenCalled();
    expect(readStatsCache(local, NOW)).toEqual(RECORDS);
  });

  it('without a fetch an undecided session decides none at once', () => {
    const decided = vi.fn();
    const store = createSessionStats({ initial: undefined, fetch: null, local: memory(), decided });
    expect(store.get()).toBeNull();
    expect(decided).toHaveBeenCalledWith(null);
  });

  it('a first visit takes the records when they come in time', async () => {
    const decided = vi.fn();
    const store = createSessionStats({ initial: undefined, fetch: async () => RECORDS, local: memory(), decided, waitMs: 1000 });
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.get()).toBeUndefined();
    store.start();
    await vi.waitFor(() => expect(store.get()).toEqual(RECORDS));
    expect(decided).toHaveBeenCalledWith(RECORDS);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('deals without them when they are late (kept for next time), or when the fetch fails', async () => {
    vi.useFakeTimers();
    const local = memory();
    let deliver: (stats: GameStats) => void = () => undefined;
    const slow = createSessionStats({ initial: undefined, fetch: () => new Promise((resolve) => (deliver = resolve)), local, waitMs: 1000, now: () => NOW });
    slow.start();
    vi.advanceTimersByTime(1000);
    expect(slow.get()).toBeNull();
    deliver(RECORDS);
    await vi.runAllTimersAsync();
    expect(slow.get(), 'the order never changes under the player').toBeNull();
    expect(readStatsCache(local, NOW)).toEqual(RECORDS);

    const failing = createSessionStats({ initial: undefined, fetch: async () => Promise.reject(new Error('offline')), local: memory(), waitMs: 1000 });
    failing.start();
    await vi.runAllTimersAsync();
    expect(failing.get()).toBeNull();
  });
});
