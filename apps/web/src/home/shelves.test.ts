import { describe, expect, it } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { parseShelfBest, type HomeShelves } from './homeSource';
import { CROWNS_SHELF, crownCards, crownLine, dayTurn, localDayGame, localShelves, playsLine, shelfGameIds, shelvesFrom, visibleShelves, TRENDING_LOCAL } from './shelves';

const game = (id: string, extra: Partial<CatalogEntry> = {}): CatalogEntry => ({ id, template: 'html5', title: `Game ${id}`, creator: 'x', tags: [], length: 'short', url: `https://games.test/u/${id}/`, ...extra });
const house = (id: string, art = true) => game(id, { creatorHandle: HOUSE_HANDLE, ...(art ? { poster: `media/creators/${id}/poster.webp` } : {}) } as Partial<CatalogEntry>);

describe('Home B’s shelves (2026-12-10): the device’s own', () => {
  it('the turn counts days from Monday 2000-01-03 (UTC), as the server’s pick does', () => {
    expect(dayTurn('2000-01-03')).toBe(0);
    expect(dayTurn('2000-01-04')).toBe(1);
    expect(dayTurn('2026-12-10') - dayTurn('2026-12-09')).toBe(1);
    expect(dayTurn('not a day')).toBe(0);
  });

  it('the game of the day: a house game with art first, the same all day whatever the order, the next one tomorrow', () => {
    const games = [game('u-1', { poster: 'media/x.webp' } as Partial<CatalogEntry>), house('h-b'), house('h-a'), house('h-c', false)];
    const today = localDayGame(games, '2026-12-10');
    expect(['h-a', 'h-b']).toContain(today?.id);
    expect(localDayGame([...games].reverse(), '2026-12-10')?.id).toBe(today?.id);
    expect(localDayGame(games, '2026-12-11')?.id).not.toBe(today?.id);
    // No house game with art: a house game; no house game: any game.
    expect(localDayGame([game('u-1'), house('h-c', false)], '2026-12-10')?.id).toBe('h-c');
    expect(localDayGame([game('u-1'), game('u-2', { poster: 'media/y.webp' } as Partial<CatalogEntry>)], '2026-12-10')?.id).toBe('u-2');
    expect(localDayGame([], '2026-12-10')).toBeNull();
  });

  it('the device’s shelves: the session’s order trends (no plays: no counts on the device), no crowns', () => {
    const games = Array.from({ length: 40 }, (_, i) => house(`h${String(i).padStart(2, '0')}`));
    const view = localShelves(games, '2026-12-10');
    expect(view.from).toBe('device');
    expect(view.trending).toHaveLength(TRENDING_LOCAL);
    expect(view.trending[0]).toEqual({ entry: games[0], plays: null });
    expect(view.crowns).toEqual([]);
    expect(view.day?.best).toBeNull();
  });
});

describe('Home B’s shelves (2026-12-10): the server’s, over the app’s games', () => {
  const a = game('a');
  const b = game('b');
  const answer: HomeShelves = {
    day: '2026-12-10',
    dayGame: { game: 'a', why: 'played', best: parseShelfBest('a', { score: 10, handle: 'kim' }) },
    trending: [{ game: 'a', plays: 3 }, { game: 'gone', plays: 2 }, { game: 'b', plays: null }],
    crowns: [{ game: 'gone', best: parseShelfBest('gone', { score: 1 })! }, { game: 'b', best: parseShelfBest('b', { score: 66, handle: 'yacinee' })! }],
  };

  it('names each game once (to read a Studio game the catalog lacks); a game the app cannot show is left out', () => {
    expect(shelfGameIds(answer)).toEqual(['a', 'gone', 'b']);
    const view = shelvesFrom(answer, new Map([['a', a], ['b', b]]));
    expect(view.from).toBe('server');
    expect(view.day?.entry).toBe(a);
    expect(view.trending.map((t) => [t.entry.id, t.plays])).toEqual([['a', 3], ['b', null]]);
    expect(view.crowns.map((c) => c.entry.id)).toEqual(['b']);
    expect(shelvesFrom(answer, new Map()).day).toBeNull();
  });

  it('a game reported on this device leaves every shelf', () => {
    const view = visibleShelves(shelvesFrom(answer, new Map([['a', a], ['b', b]])), (entry) => entry.id === 'a');
    expect(view.day).toBeNull();
    expect(view.trending.map((t) => t.entry.id)).toEqual(['b']);
  });

  it('the words: "640 plays", "1 play", "Best 66 · @yacinee", "Best 1,300 · a player"', () => {
    expect(playsLine(640)).toBe('640 plays');
    expect(playsLine(1)).toBe('1 play');
    expect(playsLine(12000)).toBe('12,000 plays');
    expect(crownLine(answer.crowns[1]!.best)).toBe('Best 66 · @yacinee');
    expect(crownLine(parseShelfBest('c', { score: 1300 })!)).toBe('Best 1,300 · a player');
  });
});

describe('Crowns up for grabs as big cards (2026-12-25)', () => {
  const crown = (id: string) => ({ entry: { id, title: id } as CatalogEntry, best: parseShelfBest(id, { score: 5 })! });
  const day = (id: string) => ({ entry: { id, title: id } as CatalogEntry, best: null });
  const ids = (view: Parameters<typeof crownCards>[0]) => crownCards(view).map((item) => item.entry.id);

  it('leaves the game of the day out, unless it is the only crown', () => {
    expect(ids({ day: day('a'), crowns: [crown('a'), crown('b')] })).toEqual(['b']);
    expect(ids({ day: day('a'), crowns: [crown('a')] })).toEqual(['a']);
    expect(ids({ day: null, crowns: [crown('a'), crown('b')] })).toEqual(['a', 'b']);
    expect(ids({ day: day('a'), crowns: [] })).toEqual([]);
  });

  it('shows ten at most, still ten when the game of the day is among them', () => {
    const many = Array.from({ length: 14 }, (_, i) => crown(`g${i}`));
    expect(ids({ day: null, crowns: many })).toHaveLength(CROWNS_SHELF);
    expect(ids({ day: day('g0'), crowns: many })).toEqual(Array.from({ length: CROWNS_SHELF }, (_, i) => `g${i + 1}`));
  });
});
