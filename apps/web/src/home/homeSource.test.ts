import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import { addRecentSearch, circleSeen, markCircleSeen, recentSearches, removeRecentSearch, RECENT_MAX, RECENT_SEARCHES_KEY } from './homeStore';
import { HOME_FEED_RPC, PLAYER_OF_WEEK_RPC, RISING_CREATORS_RPC, SEARCH_PLAYERS_RPC, homeSourceOf, parseHomePage, parsePerson, parseRising, parseWeekPlayer, tidyQuery } from './homeSource';

const PHOTO = `photos/11111111-2222-3333-4444-555555555555/${'a'.repeat(64)}.webp`;

describe('Home’s server answers (part 4a)', () => {
  it('a person: the handle and the drawing for everyone; the photo and the name only for 16 and over; the house always its own name', () => {
    expect(parsePerson({ handle: 'ana', avatar: 'star-pink', adult: true, verified: true, photo: PHOTO, name: 'Ana' })).toEqual({ handle: 'ana', avatar: 'star-pink', house: false, adult: true, verified: true, photo: PHOTO, name: 'Ana' });
    // A teen: whatever the answer carries, never a photo nor a name.
    expect(parsePerson({ handle: 'tia', avatar: 'leaf-lime', adult: false, photo: PHOTO, name: 'Tia' })).toEqual({ handle: 'tia', avatar: 'leaf-lime', house: false, adult: false, verified: false });
    expect(parsePerson({ handle: HOUSE_HANDLE, house: true })).toEqual({ handle: HOUSE_HANDLE, avatar: HOUSE_AVATAR, house: true, adult: false, verified: false, name: HOUSE_NAME });
    expect(parsePerson({ handle: 'Bad Handle!' })).toBeNull();
    expect(parsePerson({ handle: 'ana', avatar: 'not-an-avatar', adult: true, photo: 'https://elsewhere.test/x.png' })).toEqual({ handle: 'ana', house: false, adult: true, verified: false });
  });

  it('a page: the posts that read (an unknown reason is the rest; the time in ms), the cursor and done; anything else is null', () => {
    const page = parseHomePage({
      v: 1,
      posts: [
        { game: 'u-abc', why: 'trial', at: '2026-12-09T10:00:00Z', creator: { handle: 'ana', adult: true } },
        { game: 'dune-dash', why: 'weird' },
        { game: 'bad id with spaces', why: 'hot' },
        'nope',
      ],
      cursor: 'h1:u-abc,dune-dash',
      done: false,
    });
    expect(page).toEqual({
      posts: [
        { game: 'u-abc', why: 'trial', at: Date.parse('2026-12-09T10:00:00Z'), creator: { handle: 'ana', house: false, adult: true, verified: false } },
        { game: 'dune-dash', why: 'recent' },
      ],
      cursor: 'h1:u-abc,dune-dash',
      done: false,
    });
    expect(parseHomePage({ posts: [] })).toBeNull();
    expect(parseHomePage(null)).toBeNull();
  });

  it('Rising creators: real counts for 16 and over, none for a teen, never the house; the Player of the week needs a crown', () => {
    expect(
      parseRising([
        { handle: 'ana', adult: true, followers: 12, plays: 300 },
        { handle: 'tia', adult: false, followers: 40, plays: 900 },
        { handle: HOUSE_HANDLE, house: true, followers: 1, plays: 1 },
        { handle: 'cyrus', adult: true, followers: -1, plays: 1.5 },
      ])?.map((p) => [p.handle, p.followers, p.plays]),
    ).toEqual([
      ['ana', 12, 300],
      ['tia', null, null],
      ['cyrus', null, null],
    ]);
    expect(parseRising('nope')).toBeNull();
    expect(parseWeekPlayer({ handle: 'ben', adult: true, crowns: 3, improved: 2 })).toMatchObject({ handle: 'ben', crowns: 3, improved: 2 });
    expect(parseWeekPlayer({ handle: 'ben', crowns: 0 })).toBeNull();
    expect(parseWeekPlayer(null)).toBeNull();
  });

  it('the four calls by their names and arguments; a failure is null, never a throw; an empty search asks nothing', async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === HOME_FEED_RPC) return { posts: [{ game: 'g1', why: 'hot' }], cursor: 'h1:g1', done: true };
      if (fn === RISING_CREATORS_RPC) return [{ handle: 'ana', adult: true, followers: 2, plays: 9 }];
      if (fn === PLAYER_OF_WEEK_RPC) throw new Error('offline');
      return [{ handle: 'ana', adult: true, following: true }];
    });
    const source = homeSourceOf(rpc);
    expect(await source.page(null, 10)).toEqual({ posts: [{ game: 'g1', why: 'hot' }], cursor: 'h1:g1', done: true });
    expect(rpc).toHaveBeenLastCalledWith(HOME_FEED_RPC, { p_cursor: null, p_limit: 10 });
    expect((await source.rising())?.[0]).toMatchObject({ handle: 'ana', followers: 2, plays: 9 });
    expect(await source.playerOfWeek()).toBeNull();
    expect(await source.searchPlayers('  @Ana ')).toEqual([{ handle: 'ana', house: false, adult: true, verified: false, following: true }]);
    expect(rpc).toHaveBeenLastCalledWith(SEARCH_PLAYERS_RPC, { p_query: 'ana' });
    const calls = rpc.mock.calls.length;
    expect(await source.searchPlayers(' @ ')).toEqual([]);
    expect(rpc.mock.calls.length).toBe(calls);
    expect(tidyQuery('@@'.concat('x'.repeat(40)))).toHaveLength(30);
  });
});

describe('Home’s device lists (part 4a)', () => {
  afterEach(() => window.localStorage.clear());

  it('recent searches: newest first, a repeat moves up, at most eight, each with its x; this device only', () => {
    expect(recentSearches()).toEqual([]);
    addRecentSearch(' dune ');
    addRecentSearch('ana');
    expect(addRecentSearch('DUNE')).toEqual(['DUNE', 'ana']);
    for (let i = 0; i < 10; i += 1) addRecentSearch(`q${i}`);
    expect(recentSearches()).toHaveLength(RECENT_MAX);
    expect(recentSearches()[0]).toBe('q9');
    expect(removeRecentSearch('q9')[0]).toBe('q8');
    expect(addRecentSearch('   ')).toEqual(recentSearches());
    window.localStorage.setItem(RECENT_SEARCHES_KEY, '{broken');
    expect(recentSearches()).toEqual([]);
  });

  it('a circle opened on this device is seen for that game only (a newer game rings again)', () => {
    expect(circleSeen('ana', 'u-1')).toBe(false);
    markCircleSeen('ana', 'u-1');
    expect(circleSeen('ana', 'u-1')).toBe(true);
    expect(circleSeen('ana', 'u-2')).toBe(false);
    expect(circleSeen('ben', 'u-1')).toBe(false);
  });
});
