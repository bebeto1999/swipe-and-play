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

  it('2026-12-09: the Instagram-style page’s fields; a photo and a name only with the adult counts, a bad bio reads as none', () => {
    const key = `photos/7d1f0c4e-1111-4222-8333-944455556666/${'e'.repeat(64)}.webp`;
    const base = { handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'c-1', title: 'Run' }], plays: null, followers: null, following: false };
    const adult = parseCreatorPage({ ...base, photo: key, display_name: 'Mia', bio: 'Tiny games.', verified: true, games_count: 1, follower_count: 0, following_count: 4, records: [{ game: 'c-1', title: 'Run', score: 300 }, { game: 2 }], trophies: { handle: 'mia_plays', crowns: 1, bests: 0, podiums: 0, streak: 2 } });
    expect(adult).toMatchObject({ photo: key, displayName: 'Mia', bio: 'Tiny games.', verified: true, gamesCount: 1, followerCount: 0, followingCount: 4, records: [{ game: 'c-1', title: 'Run', score: 300 }] });
    expect(adult?.trophies).toMatchObject({ crowns: 1, streak: 2 });
    const teen = parseCreatorPage({ ...base, photo: key, display_name: 'Tia', bio: 'call me 555 123 4567', verified: false, games_count: 1, follower_count: null, following_count: null, records: [], trophies: null });
    expect(teen).toMatchObject({ photo: null, displayName: null, bio: null, followerCount: null, followingCount: null });
    expect(parseCreatorPage(base), 'an older server: none of the new fields').not.toHaveProperty('bio');
  });

  it('builds the house account’s page from the catalog without a server (no counts), and a player’s from the games this device has', () => {
    const catalog = [game('neon', HOUSE_HANDLE), game('dune', HOUSE_HANDLE), game('mine', 'mia_plays'), game('guest')];
    expect(houseCreatorPage(catalog)).toMatchObject({ handle: HOUSE_HANDLE, name: HOUSE_NAME, avatar: HOUSE_AVATAR, house: true, plays: null, followers: null, games: [{ id: 'neon' }, { id: 'dune' }] });
    expect(localCreatorPage('mia_plays', catalog)?.games.map((g) => g.id)).toEqual(['mine']);
    expect(localCreatorPage('nobody_here', catalog)).toBeNull();
  });

  it('reads the creator’s activity: best scores newest first; a remix row (Remix, rethought, 2026-12-16) with them; any unknown kind is left out quietly', () => {
    const rows = [
      { kind: 'record', game: 'u-aaaaaaaaaaaa', title: 'Old', by_handle: null, score: 12, at: '2026-12-01T10:00:00Z' },
      { kind: 'remix', game: 'c-1', title: 'Run', remix: 'c-2', remix_title: 'Run Again', by_handle: 'kofi', by_name: 'kofi', at: '2026-12-03T10:00:00Z' },
      { kind: 'record', game: 'u-bbbbbbbbbbbb', title: 'New', by_handle: 'mia_plays', score: 40, at: '2026-12-02T10:00:00Z' },
      { kind: 'something-new', game: 'u-cccccccccccc', title: 'Later', at: '2026-12-04T10:00:00Z' },
      { kind: 'record', game: 'u-dddddddddddd', title: 'No time', score: 1 },
      { kind: 'remix', game: 'c-1', title: 'Run', remix_title: 'No remix id', at: '2026-12-03T10:00:00Z' },
    ];
    expect(parseCreatorActivity(rows)).toEqual([
      { kind: 'remix', game: 'c-1', title: 'Run', remix: 'c-2', remixTitle: 'Run Again', byHandle: 'kofi', at: Date.parse('2026-12-03T10:00:00Z') },
      { kind: 'record', game: 'u-bbbbbbbbbbbb', title: 'New', byHandle: 'mia_plays', score: 40, at: Date.parse('2026-12-02T10:00:00Z') },
      { kind: 'record', game: 'u-aaaaaaaaaaaa', title: 'Old', byHandle: null, score: 12, at: Date.parse('2026-12-01T10:00:00Z') },
    ]);
    expect(parseCreatorActivity(null)).toEqual([]);
  });

  it('part 4b: reads the taker’s face (photo, badge) with a handle only, and the milestone rows', () => {
    const PHOTO = `photos/2f1c9a2e-1111-4222-8333-944455556666/${'1'.repeat(64)}.webp`;
    const rows = [
      { kind: 'crown', game: 'hop', title: 'Hop', crown: 'week', by_handle: 'kim', by_avatar: 'wave-pink', by_photo: PHOTO, by_verified: true, at: '2026-12-05T10:00:00Z' },
      { kind: 'record', game: 'run', title: 'Run', by_handle: null, by_avatar: 'wave-pink', by_photo: PHOTO, by_verified: true, score: 9, at: '2026-12-04T10:00:00Z' },
      { kind: 'milestone', milestone: 'plays', step: 1000, game: 'hoop', title: 'Hoop Hero', at: '2026-12-06T10:00:00Z' },
      { kind: 'milestone', milestone: 'followers', step: 100, game: null, title: null, at: '2026-12-03T10:00:00Z' },
      { kind: 'milestone', milestone: 'plays', step: 7, game: 'hoop', title: 'Hoop Hero', at: '2026-12-06T10:00:00Z' },
    ];
    expect(parseCreatorActivity(rows)).toEqual([
      { kind: 'milestone', milestone: { kind: 'plays', step: 1000, game: 'hoop', title: 'Hoop Hero', at: Date.parse('2026-12-06T10:00:00Z') }, at: Date.parse('2026-12-06T10:00:00Z') },
      { kind: 'crown', game: 'hop', title: 'Hop', crown: 'week', byHandle: 'kim', byAvatar: 'wave-pink', byPhoto: PHOTO, byVerified: true, at: Date.parse('2026-12-05T10:00:00Z') },
      { kind: 'record', game: 'run', title: 'Run', byHandle: null, score: 9, at: Date.parse('2026-12-04T10:00:00Z') },
      { kind: 'milestone', milestone: { kind: 'followers', step: 100, game: null, title: null, at: Date.parse('2026-12-03T10:00:00Z') }, at: Date.parse('2026-12-03T10:00:00Z') },
    ]);
  });

  it('reads a crown alert (weekly crowns, 2026-12-10): what changed hands, the taker’s handle and avatar (the avatar only with a handle)', () => {
    const rows = [
      { kind: 'crown', game: 'u-aaaaaaaaaaaa', title: 'Hop', crown: 'week', by_handle: 'mia_plays', by_avatar: 'star-pink', at: '2026-12-08T10:00:00Z' },
      { kind: 'crown', game: 'u-bbbbbbbbbbbb', title: 'Dune', crown: 'both', by_handle: null, by_avatar: 'star-pink', at: '2026-12-09T10:00:00Z' },
      { kind: 'crown', game: 'u-cccccccccccc', title: 'Odd', crown: 'gold', by_handle: 'mia_plays', at: '2026-12-09T11:00:00Z' },
      { kind: 'crown', game: 'u-dddddddddddd', title: 'Late', crown: 'best', by_handle: 'mia_plays', by_avatar: 'not-an-avatar', at: 'when' },
    ];
    expect(parseCreatorActivity(rows)).toEqual([
      { kind: 'crown', game: 'u-bbbbbbbbbbbb', title: 'Dune', crown: 'both', byHandle: null, at: Date.parse('2026-12-09T10:00:00Z') },
      { kind: 'crown', game: 'u-aaaaaaaaaaaa', title: 'Hop', crown: 'week', byHandle: 'mia_plays', byAvatar: 'star-pink', at: Date.parse('2026-12-08T10:00:00Z') },
    ]);
  });
});

describe('real counts (the no-invented-counts rule)', () => {
  it('keeps every game the server counts, from the first event (2026-12-09: no plays floor), never below 0', () => {
    const counts = parseCounts([
      { game: 'a', plays: COUNTS_MIN, likes: 7, saves: -1, shares: 4 },
      { game: 'b', plays: 1, likes: 5, saves: 2, shares: 0 },
      { game: 'c' },
      { plays: 3 },
      'nope',
    ]);
    expect([...counts.entries()]).toEqual([
      ['a', { plays: COUNTS_MIN, likes: 7, saves: 0, shares: 4 }],
      ['b', { plays: 1, likes: 5, saves: 2, shares: 0 }],
      // A server before 2026-12-09 sends no shares: none read.
      ['c', { plays: 0, likes: 0, saves: 0 }],
    ]);
  });

  it('reads how many players beat a score only from 20 players', () => {
    expect(parseScoreRank({ players: 25, beaten: 3 })).toEqual({ players: 25, beaten: 3 });
    expect(parseScoreRank({ players: 19, beaten: 3 })).toBeNull();
    expect(parseScoreRank({ players: 25, beaten: 30 })).toBeNull();
    expect(parseScoreRank(null)).toBeNull();
  });

  it('formats a count short enough for the rail, Instagram’s way (2026-12-09: the shared helper)', () => {
    expect(formatCount(20)).toBe('20');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1240)).toBe('1.2K');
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
