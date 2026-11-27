import { describe, expect, it } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { DISCOVER_MOOD_KEY, NEW_DAYS, SHELF_MAX, discoverShelves, isNewThisWeek, moodsWithGames, readDiscoverMood, remixesLiked, saveDiscoverMood, startMood } from './shelves';

// v2.0 step 26 (`jcj28me`): Discover's shelves from what the app reads: New this week (a deck's `entered`, a creator game's
// publish day), By mood, Made in Studio (a published Studio game), Remixes of games you liked (a remix whose chain holds a
// liked game), then Classic (step 20b, behind the gate). An empty shelf is not drawn.

const game = (id: string, extra: Partial<CatalogEntry> = {}): CatalogEntry => ({ id, template: 'runner', title: id, creator: 'Studio SAP', tags: ['chill'], length: 'short', url: `/catalog/${id}.json`, ...extra });
const TODAY = '2026-11-27';

describe('Discover’s shelves (v2.0 step 26)', () => {
  it('New this week: a game in on one of the last seven days, newest first; an older, a future or an undated game is not', () => {
    expect(isNewThisWeek({ added: TODAY }, TODAY)).toBe(true);
    expect(isNewThisWeek({ added: '2026-11-21' }, TODAY)).toBe(true);
    expect(isNewThisWeek({ added: '2026-11-20' }, TODAY), `${NEW_DAYS} days ago is last week`).toBe(false);
    expect(isNewThisWeek({ added: '2026-11-28' }, TODAY)).toBe(false);
    expect(isNewThisWeek({}, TODAY)).toBe(false);
    expect(isNewThisWeek({ added: 'yesterday' }, TODAY)).toBe(false);
    const shelves = discoverShelves({ games: [game('a', { added: '2026-11-22' }), game('b', { added: TODAY }), game('c'), game('d', { added: '2026-11-01' })], today: TODAY, liked: new Set(), mood: null });
    expect(shelves.find((s) => s.id === 'new')?.games.map((g) => g.id)).toEqual(['b', 'a']);
  });

  it('By mood: the mood’s games in the order given, under "By mood: <label>"; the moods with games for Change', () => {
    const games = [game('a', { tags: ['silly'] }), game('b', { tags: ['chill'] }), game('c', { tags: ['chill', 'silly'] }), game('d', { tags: ['aim'], retired: true })];
    const mood = discoverShelves({ games, today: TODAY, liked: new Set(), mood: 'silly' }).find((s) => s.id === 'mood');
    expect(mood?.title).toBe('By mood: Silly');
    expect(mood?.games.map((g) => g.id)).toEqual(['a', 'c']);
    expect(moodsWithGames(games), 'a retired game’s mood is not offered').toEqual(['chill', 'silly']);
  });

  it('the mood it opens on: the one picked here, else the mood card’s first that has games, else the mood with the most games', () => {
    const games = [game('a', { tags: ['silly'] }), game('b', { tags: ['chill'] }), game('c', { tags: ['chill'] })];
    expect(startMood(games, 'silly', ['chill'])).toBe('silly');
    expect(startMood(games, 'aim', ['rhythm', 'silly'])).toBe('silly');
    expect(startMood(games, null, [])).toBe('chill');
    expect(startMood([], null, ['chill'])).toBeNull();
  });

  it('Made in Studio: published Studio games, newest first', () => {
    const shelves = discoverShelves({ games: [game('s1', { studio: true, added: '2026-11-25' }), game('v1'), game('s2', { studio: true, added: '2026-11-26' })], today: TODAY, liked: new Set(), mood: null });
    expect(shelves.find((s) => s.id === 'studio')?.games.map((g) => g.id)).toEqual(['s2', 's1']);
  });

  it('Remixes of games you liked: a remix whose parent or any credit in its chain was liked here; never a liked game itself', () => {
    const remix = (id: string, of: string, chain: string[]) => game(id, { studio: true, remix: { of, chain: chain.map((c) => ({ id: c, creator: 'kofi' })) } });
    const games = [remix('r1', 'glow-road', ['glow-road']), remix('r2', 'r1', ['glow-road', 'r1']), remix('r3', 'puff-flyer', ['puff-flyer']), game('glow-road')];
    expect(remixesLiked(games[0] as CatalogEntry, new Set(['glow-road']))).toBe(true);
    const shelves = discoverShelves({ games, today: TODAY, liked: new Set(['glow-road', 'r2']), mood: null });
    expect(shelves.find((s) => s.id === 'remixes')?.games.map((g) => g.id)).toEqual(['r1']);
    expect(discoverShelves({ games, today: TODAY, liked: new Set(), mood: null }).some((s) => s.id === 'remixes'), 'nothing liked: no shelf').toBe(false);
  });

  it('an empty shelf is not there; the order is the box’s, Classic last; a shelf holds at most twelve', () => {
    const many = Array.from({ length: 20 }, (_, i) => game(`m${i}`, { tags: ['silly'], added: TODAY }));
    const shelves = discoverShelves({ games: many, today: TODAY, liked: new Set(), mood: 'silly', classic: [game('dune-dash')] });
    expect(shelves.map((s) => s.id)).toEqual(['new', 'mood', 'classic']);
    expect(shelves[0]?.games).toHaveLength(SHELF_MAX);
    const classic = many.map((g) => ({ ...g, classic: true }));
    expect(discoverShelves({ games: [], today: TODAY, liked: new Set(), mood: null, classic }).find((s) => s.id === 'classic')?.games, 'Classic keeps all its games').toHaveLength(20);
    expect(discoverShelves({ games: [], today: TODAY, liked: new Set(), mood: null, classic: null })).toEqual([]);
  });

  it('the catalog gate off: only what has games (By mood over the published catalog)', () => {
    const v1 = [game('dune-dash', { tags: ['quick-reflex'] }), game('candy-limbo', { tags: ['silly'] })];
    const shelves = discoverShelves({ games: v1, today: TODAY, liked: new Set(['dune-dash']), mood: startMood(v1, null, []), classic: null });
    expect(shelves.map((s) => s.id)).toEqual(['mood']);
  });

  it('a retired game is put forward on no shelf but Classic', () => {
    const old = game('old', { retired: true, added: TODAY, studio: true, tags: ['silly'] });
    const shelves = discoverShelves({ games: [old], today: TODAY, liked: new Set(), mood: 'silly', classic: [old] });
    expect(shelves.map((s) => s.id)).toEqual(['classic']);
  });

  it('By mood’s pick is kept on the device, read in a try', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    expect(readDiscoverMood(storage)).toBeNull();
    saveDiscoverMood('rhythm', storage);
    expect(kept.get(DISCOVER_MOOD_KEY)).toBe('rhythm');
    expect(readDiscoverMood(storage)).toBe('rhythm');
    kept.set(DISCOVER_MOOD_KEY, 'grumpy');
    expect(readDiscoverMood(storage)).toBeNull();
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => undefined };
    expect(readDiscoverMood(broken)).toBeNull();
    expect(() => saveDiscoverMood('chill', broken)).not.toThrow();
  });
});
