import { describe, expect, it } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { GameStats } from '../feed/thompson';
import { circlesOf, isFollowedNew, leftoverPosts, localHomeOrder, localPlayers, personOfEntry, postsOf, searchGames, timeAgo, TRIAL_EVERY } from './homeOrder';
import type { HomePost } from './homeSource';

const TODAY = '2026-12-09';
const NOW = Date.parse('2026-12-09T15:00:00Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const house = (id: string, title = id): CatalogEntry => ({ id, template: 'runner', title, creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: `/catalog/${id}.json` });
const studio = (id: string, handle: string, added: string, extra: Partial<CatalogEntry> = {}): CatalogEntry => ({
  id,
  template: 'html5',
  title: id,
  creator: handle,
  creatorHandle: handle,
  tags: [],
  length: 'short',
  url: `https://games.test/u/${id}/`,
  build: `/u/${id}/`,
  studio: true,
  added,
  ...extra,
});

// Old Studio games (past their trial), new ones (in it), house games: the session's order is the list's.
const GAMES: CatalogEntry[] = [
  house('h1'),
  studio('u-old1', 'ana', '2026-10-01'),
  house('h2'),
  studio('u-ben-new', 'ben', '2026-12-08'), // followed, new
  studio('u-trial1', 'cy', '2026-12-05'),
  house('h3'),
  studio('u-ana-new', 'ana', '2026-12-04'), // followed, new (older than ben's)
  studio('u-trial2', 'dee', '2026-12-07'),
  house('h4'),
  studio('u-ana-old', 'ana', '2026-11-20'), // followed, too old for a circle
  house('h5'),
  house('h6'),
];
const FOLLOWED = new Set(['ana', 'ben']);
const STATS: GameStats = { at: TODAY, games: { 'u-trial1': [120, 10], 'u-trial2': [20, 5] } };

describe('the device’s own Home order (part 4a)', () => {
  it('followed creators’ new games first (newest first), every 4th post a game in its trial (least shown first), the rest in the session’s order', () => {
    const order = localHomeOrder(GAMES, { followed: FOLLOWED, stats: STATS, today: TODAY });
    expect(order.map((p) => p.entry.id)).toEqual(['u-ben-new', 'u-ana-new', 'h1', 'u-trial2', 'u-old1', 'h2', 'h3', 'u-trial1', 'h4', 'u-ana-old', 'h5', 'h6']);
    expect(order.map((p) => p.post.why)).toEqual(['followed', 'followed', 'recent', 'trial', 'recent', 'recent', 'recent', 'trial', 'recent', 'recent', 'recent', 'recent']);
    expect([order[TRIAL_EVERY - 1], order[2 * TRIAL_EVERY - 1]].map((p) => p?.post.why), 'while a trial game is left').toEqual(['trial', 'trial']);
    expect(new Set(order.map((p) => p.entry.id)).size, 'each game once').toBe(GAMES.length);
  });

  it('a house game has no date and the house as its creator; a Studio game its publish day and its handle (no photo, no name: the server’s word only)', () => {
    const [ben] = localHomeOrder(GAMES, { followed: FOLLOWED, today: TODAY });
    expect(ben?.post).toMatchObject({ game: 'u-ben-new', at: Date.parse('2026-12-08T12:00:00Z'), creator: { handle: 'ben', house: false, adult: false, local: true } });
    expect(ben?.post.creator).not.toHaveProperty('photo');
    const h1 = localHomeOrder(GAMES, { followed: new Set(), today: TODAY }).find((p) => p.entry.id === 'h1');
    expect(h1?.post.at).toBeUndefined();
    expect(h1?.post.creator).toMatchObject({ handle: HOUSE_HANDLE, house: true });
    expect(personOfEntry({ creatorHandle: undefined })).toBeUndefined();
  });

  it('nobody followed, no records: the trial games every 4th all the same, nothing else moves', () => {
    const order = localHomeOrder(GAMES, { followed: new Set(), today: TODAY });
    expect(order.filter((p) => p.post.why === 'followed')).toEqual([]);
    expect(order[TRIAL_EVERY - 1]?.post.why).toBe('trial');
    expect(isFollowedNew(GAMES[3]!, FOLLOWED, TODAY)).toBe(true);
    expect(isFollowedNew(GAMES[9]!, FOLLOWED, TODAY), 'older than 7 days').toBe(false);
  });

  it('after the server’s last page, the catalog games it never named, in the session’s order (the house games’ merge rule)', () => {
    expect(leftoverPosts(GAMES, new Set(['h1', 'u-ben-new', 'h3'])).map((p) => [p.entry.id, p.post.why])).toEqual([
      ['u-old1', 'recent'],
      ['h2', 'recent'],
      ['u-trial1', 'recent'],
      ['u-ana-new', 'recent'],
      ['u-trial2', 'recent'],
      ['h4', 'recent'],
      ['u-ana-old', 'recent'],
      ['h5', 'recent'],
      ['h6', 'recent'],
    ]);
  });

  it('the server’s posts over the games the app has: an unknown game is left out, a post without a creator gets the catalog’s', () => {
    const byId = new Map(GAMES.map((g) => [g.id, g]));
    const posts: HomePost[] = [
      { game: 'u-ben-new', why: 'followed', at: NOW - 3 * HOUR, creator: { handle: 'ben', house: false, adult: true, verified: true, name: 'Ben' } },
      { game: 'u-gone', why: 'hot' },
      { game: 'h2', why: 'hot' },
    ];
    const items = postsOf(posts, byId);
    expect(items.map((i) => i.entry.id)).toEqual(['u-ben-new', 'h2']);
    expect(items[0]?.post.creator).toMatchObject({ name: 'Ben', verified: true });
    expect(items[1]?.post.creator).toMatchObject({ handle: HOUSE_HANDLE, house: true });
  });
});

describe('the circles (part 4a)', () => {
  const byId = new Map(GAMES.map((g) => [g.id, g]));
  const serverPosts = postsOf(
    [
      { game: 'u-ben-new', why: 'followed', at: NOW - 30 * HOUR, creator: { handle: 'ben', house: false, adult: true, verified: false } },
      { game: 'u-trial1', why: 'followed', at: NOW - 2 * HOUR, creator: { handle: 'cy', house: false, adult: false, verified: false } },
      { game: 'u-old1', why: 'followed', at: NOW - 9 * DAY, creator: { handle: 'ana', house: false, adult: true, verified: false } },
      { game: 'h1', why: 'followed', creator: { handle: HOUSE_HANDLE, house: true, adult: true, verified: false } },
      { game: 'h2', why: 'hot' },
    ],
    byId,
  );

  it('one per followed creator with a game newer than 7 days (their newest), the server’s and the device’s follows; never the house', () => {
    const circles = circlesOf(serverPosts, GAMES, { followed: FOLLOWED, today: TODAY, now: NOW, seen: () => false });
    expect(circles.map((c) => [c.person.handle, c.entry.id])).toEqual([
      ['cy', 'u-trial1'],
      ['ben', 'u-ben-new'],
      ['ana', 'u-ana-new'],
    ]);
  });

  it('the ones opened on this device go after the rest', () => {
    const circles = circlesOf(serverPosts, GAMES, { followed: FOLLOWED, today: TODAY, now: NOW, seen: (handle) => handle === 'cy' });
    expect(circles.map((c) => c.person.handle)).toEqual(['ben', 'ana', 'cy']);
  });

  it('nobody followed and no followed posts: no circle (Rising creators take the row)', () => {
    expect(circlesOf([], GAMES, { followed: new Set(), today: TODAY, now: NOW, seen: () => false })).toEqual([]);
  });
});

describe('time ago and search (part 4a)', () => {
  it('says how long ago Instagram’s way, and in words', () => {
    expect(timeAgo(NOW - 20_000, NOW)).toEqual({ short: 'now', long: 'just now' });
    expect(timeAgo(NOW - 5 * 60_000, NOW)).toEqual({ short: '5 min', long: '5 minutes ago' });
    expect(timeAgo(NOW - 2 * HOUR, NOW)).toEqual({ short: '2 h', long: '2 hours ago' });
    expect(timeAgo(NOW - DAY, NOW)).toEqual({ short: '1 d', long: '1 day ago' });
    expect(timeAgo(NOW - 15 * DAY, NOW)).toEqual({ short: '2 w', long: '2 weeks ago' });
    expect(timeAgo(NOW - 400 * DAY, NOW)).toEqual({ short: '1 y', long: '1 year ago' });
    expect(timeAgo(NOW + HOUR, NOW).short, 'a clock a little ahead').toBe('now');
  });

  it('finds games by title (start, then a word, then anywhere) or description, house and Studio alike', () => {
    const games = [house('a', 'Dune Dash'), studio('u-b', 'ana', '2026-12-01', { title: 'Sand Runner' }), house('c', 'Red Dune'), studio('u-d', 'ben', '2026-12-01', { title: 'Jump', description: 'Run over the dunes' }), house('e', 'Dunes Of Time')];
    expect(searchGames(games, 'dune').map((g) => g.id)).toEqual(['a', 'e', 'c', 'u-d']);
    expect(searchGames(games, '  SAND ').map((g) => g.id)).toEqual(['u-b']);
    expect(searchGames(games, '')).toEqual([]);
    expect(searchGames(games, 'dune', 2)).toHaveLength(2);
  });

  it('without the server, players are the creators of the games the app has, by handle or the house’s name', () => {
    const players = localPlayers(GAMES, '@ana');
    expect(players.map((p) => p.handle)).toEqual(['ana']);
    expect(localPlayers(GAMES, 'swipe').map((p) => p.handle)).toEqual([HOUSE_HANDLE]);
    expect(localPlayers(GAMES, 'zz')).toEqual([]);
  });
});
