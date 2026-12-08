import { describe, expect, it, vi } from 'vitest';
import { COUNTS_MIN, HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { COUNTS_BATCH, createCountsCache } from './counts';
import { formatCount, houseCreatorPage, localCreatorPage, parseCounts, parseCreatorActivity, parseCreatorGames, parseCreatorPage, parseScoreRank, type SocialSource } from './creators';
import { createFollowsStore, followsKey, type FollowChange } from './follows';
import { memoryKeyValue } from '../test/supabase';

// v1.1 step 3: what the app reads about creators, real counts (never under 20) and follows.

const game = (id: string, creatorHandle?: string): CatalogEntry => ({ id, template: 'runner', title: id, creator: creatorHandle ?? 'a guest', ...(creatorHandle ? { creatorHandle } : {}), tags: [], length: 'short', url: `/catalog/${id}.json` });

describe('creator pages', () => {
  it('reads the server’s page; a count under the threshold reads as none', () => {
    const page = parseCreatorPage({ handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'c-1', title: 'Run', source: 'engine', template: 'runner' }, { nope: 1 }], plays: 120, followers: COUNTS_MIN - 1, following: true });
    expect(page).toEqual({ handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'c-1', title: 'Run', source: 'engine', template: 'runner' }], plays: 120, followers: null, following: true });
    // The merge's step 9: v2.0 step 30's third figure (remixes), which the server may still send, is not read.
    expect(parseCreatorPage({ handle: 'mia_plays', avatar: 'star-pink', games: [], plays: 120, followers: 40, remixes: 3 })).not.toHaveProperty('remixes');
    expect(parseCreatorPage(null)).toBeNull();
    expect(parseCreatorPage({ handle: 'Not A Handle', avatar: 'x', games: [] })).toBeNull();
  });

  it('builds the house account’s page from the catalog without a server (no counts), and a player’s from the games this device has', () => {
    const catalog = [game('neon', HOUSE_HANDLE), game('dune', HOUSE_HANDLE), game('mine', 'mia_plays'), game('guest')];
    expect(houseCreatorPage(catalog)).toMatchObject({ handle: HOUSE_HANDLE, name: HOUSE_NAME, avatar: HOUSE_AVATAR, house: true, plays: null, followers: null, games: [{ id: 'neon' }, { id: 'dune' }] });
    expect(localCreatorPage('mia_plays', catalog)?.games.map((g) => g.id)).toEqual(['mine']);
    expect(localCreatorPage('nobody_here', catalog)).toBeNull();
  });

  it('reads the creator’s activity: best scores newest first; a remix row (the old engine’s) or any unknown kind is left out quietly', () => {
    const rows = [
      { kind: 'record', game: 'u-aaaaaaaaaaaa', title: 'Old', by_handle: null, score: 12, at: '2026-12-01T10:00:00Z' },
      { kind: 'remix', game: 'c-1', title: 'Run', remix: 'c-2', remix_title: 'Run Again', by_handle: 'kofi', by_name: 'kofi', at: '2026-12-03T10:00:00Z' },
      { kind: 'record', game: 'u-bbbbbbbbbbbb', title: 'New', by_handle: 'mia_plays', score: 40, at: '2026-12-02T10:00:00Z' },
      { kind: 'something-new', game: 'u-cccccccccccc', title: 'Later', at: '2026-12-04T10:00:00Z' },
      { kind: 'record', game: 'u-dddddddddddd', title: 'No time', score: 1 },
    ];
    expect(parseCreatorActivity(rows)).toEqual([
      { kind: 'record', game: 'u-bbbbbbbbbbbb', title: 'New', byHandle: 'mia_plays', score: 40, at: Date.parse('2026-12-02T10:00:00Z') },
      { kind: 'record', game: 'u-aaaaaaaaaaaa', title: 'Old', byHandle: null, score: 12, at: Date.parse('2026-12-01T10:00:00Z') },
    ]);
    expect(parseCreatorActivity(null)).toEqual([]);
  });
});

describe('real counts (the no-invented-counts rule)', () => {
  it('keeps a game’s counts only from 20 plays, never below', () => {
    const counts = parseCounts([
      { game: 'a', plays: COUNTS_MIN, likes: 7, saves: -1 },
      { game: 'b', plays: COUNTS_MIN - 1, likes: 5, saves: 2 },
      { game: 'c' },
    ]);
    expect([...counts.entries()]).toEqual([['a', { plays: COUNTS_MIN, likes: 7, saves: 0 }]]);
  });

  it('reads how many players beat a score only from 20 players', () => {
    expect(parseScoreRank({ players: 25, beaten: 3 })).toEqual({ players: 25, beaten: 3 });
    expect(parseScoreRank({ players: 19, beaten: 3 })).toBeNull();
    expect(parseScoreRank({ players: 25, beaten: 30 })).toBeNull();
    expect(parseScoreRank(null)).toBeNull();
  });

  it('formats a count short enough for the rail', () => {
    expect(formatCount(20)).toBe('20');
    expect(formatCount(1240)).toBe('1,240');
    expect(formatCount(12_480)).toBe('12.4K');
    expect(formatCount(3_456_789)).toBe('3.4M');
  });

  it('batches the cards’ requests into one call, keeps the answers, asks nothing without a server', async () => {
    const counts = vi.fn(async (ids: readonly string[]) => new Map(ids.filter((id) => id !== 'b').map((id) => [id, { plays: 30, likes: 1, saves: 2 }])));
    const cache = createCountsCache({ source: { counts } as unknown as SocialSource });
    const seen = vi.fn();
    cache.subscribe(seen);
    cache.request('a');
    cache.request('b');
    cache.request('a');
    expect(cache.get('a')).toBeUndefined();
    await vi.waitFor(() => expect(seen).toHaveBeenCalled());
    expect(counts).toHaveBeenCalledTimes(1);
    expect(counts).toHaveBeenCalledWith(['a', 'b']);
    expect(cache.get('a')).toEqual({ plays: 30, likes: 1, saves: 2 });
    expect(cache.get('b')).toBeNull();
    cache.request('a');
    await Promise.resolve();
    expect(counts).toHaveBeenCalledTimes(1);
    expect(COUNTS_BATCH).toBe(50);
    const none = createCountsCache({ source: null });
    none.request('a');
    expect(none.get('a')).toBeUndefined();
  });
});

describe('published creator games as the server sends them', () => {
  it('keeps rows that read; the definition is checked later', () => {
    const rows = parseCreatorGames([
      { id: 'c-1', template: 'runner', title: 'Run', creator: 'mia_plays', creator_handle: 'mia_plays', avatar: 'star-pink', moods: ['silly', 7], length: 'short', definition: { id: 'c-1' } },
      { id: 'c-2', template: 'runner', title: 'No definition' },
    ]);
    expect(rows).toEqual([{ id: 'c-1', template: 'runner', category: null, title: 'Run', creator: 'mia_plays', creator_handle: 'mia_plays', avatar: 'star-pink', moods: ['silly'], length: 'short', definition: { id: 'c-1' } }]);
    // v2.0 step 26: when it went live, kept only when it reads as a time.
    const timed = parseCreatorGames([
      { id: 'c-3', template: 'runner', title: 'Run', definition: {}, published_at: '2026-11-26T09:00:00Z' },
      { id: 'c-4', template: 'runner', title: 'Run', definition: {}, published_at: 'soon' },
    ]);
    expect(timed.map((r) => r.published_at)).toEqual(['2026-11-26T09:00:00Z', undefined]);
  });
});

describe('follows (an account’s, local-first)', () => {
  it('toggles, keeps per owner, pushes the changes and keeps a failed push pending', async () => {
    const storage = memoryKeyValue();
    let owner = 'acct-1';
    const pushed: FollowChange[][] = [];
    let fail = true;
    const store = createFollowsStore({
      storage,
      owner: () => owner,
      now: () => 1000,
      sync: {
        push: async (_who, changes) => {
          pushed.push([...changes]);
          if (fail) throw new Error('offline');
        },
      },
    });
    expect(store.toggle(HOUSE_HANDLE)).toBe(true);
    expect(store.has(HOUSE_HANDLE)).toBe(true);
    expect(store.set('Not A Handle', true)).toBe(false);
    await vi.waitFor(() => expect(pushed).toHaveLength(1));
    await Promise.resolve();
    expect(store.pending()).toEqual([{ creator: HOUSE_HANDLE, on: true, at: 1000 }]);
    fail = false;
    expect(await store.flush()).toBe(true);
    expect(store.pending()).toEqual([]);
    expect(JSON.parse(storage.getItem(followsKey('acct-1')) ?? '{}').follows).toEqual({ [HOUSE_HANDLE]: 1000 });
    expect(store.toggle(HOUSE_HANDLE)).toBe(false);
    owner = 'acct-2';
    expect(store.has(HOUSE_HANDLE)).toBe(false);
  });

  it('merges the server’s list, an unfollow still pending on the device winning', () => {
    const store = createFollowsStore({ storage: null, owner: () => 'acct-1', now: () => 5 });
    store.set('mia_plays', true);
    store.set('mia_plays', false);
    store.merge(['mia_plays', 'ben_b', HOUSE_HANDLE]);
    expect(store.list().sort()).toEqual(['ben_b', HOUSE_HANDLE].sort());
  });
});
