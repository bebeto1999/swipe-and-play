import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import { addRecentSearch, circleSeen, markCircleSeen, recentSearches, removeRecentSearch, RECENT_MAX, RECENT_SEARCHES_KEY } from './homeStore';
import { HOME_FEED_RPC, HOME_SHELVES_RPC, PLAYER_OF_WEEK_RPC, RISING_CREATORS_RPC, SEARCH_PLAYERS_RPC, homeSourceOf, parseHomePage, parsePerson, parseRising, parseShelves, parseWeekPlayer, seedHome, tidyQuery } from './homeSource';

vi.mock('../catalog/catalog', async (original) => ({
  ...(await original<typeof import('../catalog/catalog')>()),
  // The seeded stand-in's catalog: twelve games.
  loadCatalogIndex: vi.fn(async () => ({ games: Array.from({ length: 12 }, (_, i) => ({ id: `g${i + 1}` })) })),
}));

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

describe('Home B’s shelves (2026-12-10): home_shelves’ answer', () => {
  const holder = { handle: 'ana', avatar: 'star-pink', photo: PHOTO, verified: true };

  it('reads the day, the game of the day with its best (the record pill’s faces), the trending plays and the crowns', () => {
    const shelves = parseShelves({
      v: 1,
      day: '2026-12-10',
      game_of_day: { game: 'u-abc', why: 'house', best: { score: 1110, ...holder, mine: false } },
      trending: [{ game: 'g1', plays: 640 }, { game: 'g2', plays: null }, { game: 'g1', plays: 3 }, { game: 'bad id', plays: 9 }, { game: 'g3', plays: -4 }, 'nope'],
      crowns: [
        { game: 'g4', score: 66, handle: 'tia', avatar: 'leaf-lime' },
        { game: 'g5', score: 23, ...holder },
        { game: 'g6', score: null, ...holder },
        { game: 'g7', score: 5, handle: 'me', mine: true },
        { game: 'g8', score: 9, handle: 'Bad Handle!' },
      ],
    });
    expect(shelves?.day).toBe('2026-12-10');
    expect(shelves?.dayGame).toEqual({ game: 'u-abc', why: 'house', best: { game: 'u-abc', score: 1110, holder: { handle: 'ana', avatar: 'star-pink', photo: PHOTO, verified: true, page: true, house: false }, mine: false } });
    // A repeat and a bad id are dropped; plays that are not a count are not shown.
    expect(shelves?.trending).toEqual([{ game: 'g1', plays: 640 }, { game: 'g2', plays: null }, { game: 'g3', plays: null }]);
    // No score: no crown; the caller's own: never; no handle: "a player".
    expect(shelves?.crowns.map((c) => [c.game, c.best.score, c.best.holder?.handle ?? null, c.best.holder?.photo ?? null])).toEqual([
      ['g4', 66, 'tia', null],
      ['g5', 23, 'ana', PHOTO],
      ['g8', 9, null, null],
    ]);
  });

  it('a game of the day without a best, an unknown reason, none at all; anything that does not read is null', () => {
    expect(parseShelves({ day: '2026-12-10', game_of_day: { game: 'g1', why: 'weird', best: null }, trending: [], crowns: [] })?.dayGame).toEqual({ game: 'g1', why: 'played', best: null });
    expect(parseShelves({ day: '2026-12-10', game_of_day: null, trending: [], crowns: [] })).toEqual({ day: '2026-12-10', dayGame: null, trending: [], crowns: [] });
    expect(parseShelves({ day: '10/12/2026', trending: [], crowns: [] })).toBeNull();
    expect(parseShelves({ day: '2026-12-10', trending: {}, crowns: [] })).toBeNull();
    expect(parseShelves(null)).toBeNull();
  });

  it('the call by its name, no arguments; a failure is null', async () => {
    const rpc = vi.fn(async () => ({ day: '2026-12-10', game_of_day: null, trending: [{ game: 'g1', plays: 2 }], crowns: [] }));
    expect(await homeSourceOf(rpc).shelves?.()).toEqual({ day: '2026-12-10', dayGame: null, trending: [{ game: 'g1', plays: 2 }], crowns: [] });
    expect(rpc).toHaveBeenLastCalledWith(HOME_SHELVES_RPC, {});
    expect(await homeSourceOf(vi.fn(async () => Promise.reject(new Error('offline')))).shelves?.()).toBeNull();
  });

  it('the seeded stand-in: one game of the day per UTC day with Kofi’s best, twelve trending (no plays on the teen’s), five crowns (the teen’s: no photo)', async () => {
    const at = Date.parse('2026-12-10T09:00:00Z');
    const one = await seedHome(() => at).shelves?.();
    const later = await seedHome(() => at + 12 * 60 * 60 * 1000).shelves?.();
    const tomorrow = await seedHome(() => at + 24 * 60 * 60 * 1000).shelves?.();
    expect(one?.day).toBe('2026-12-10');
    expect(later?.dayGame?.game).toBe(one?.dayGame?.game);
    expect(tomorrow?.dayGame?.game).not.toBe(one?.dayGame?.game);
    expect(one?.dayGame?.best?.holder?.handle).toBe('kofi_makes');
    expect(one?.trending).toHaveLength(12);
    expect(one?.trending[3]?.plays).toBeNull();
    expect(one?.crowns).toHaveLength(5);
    const teen = one?.crowns.find((c) => c.best.holder?.handle === 'awa_games');
    expect(teen?.best.holder?.photo).toBeUndefined();
    expect(one?.crowns.every((c) => !c.best.mine)).toBe(true);
  });
});
