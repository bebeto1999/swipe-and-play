import { describe, expect, it } from 'vitest';
import { mulberry32, orderFeed, orderScores, OPENING_SIZE, STUDIO_EVERY, isStudioSlot, type OrderEntry } from './order';
import { PRIOR_MEAN_DEFAULT, PRIOR_STRENGTH, parseGameStats, priorOf, sampleBeta, sampleScores, thompsonOrder, type GameStats } from './thompson';

const TEMPLATES = ['runner', 'stacker', 'catcher', 'merge'];
const GAMES: OrderEntry[] = Array.from({ length: 40 }, (_, i) => ({ id: `g${String(i).padStart(2, '0')}`, template: TEMPLATES[i % 4] as string }));
const stats = (games: Record<string, readonly [number, number]>): GameStats => ({ at: '2026-12-09T08:00:00Z', games });
/** Every game shown 400 times, held at a middling rate, except the ones given. */
const catalog = (overrides: Record<string, readonly [number, number]> = {}): GameStats =>
  stats({ ...Object.fromEntries(GAMES.map((game) => [game.id, [400, 120] as const])), ...overrides });

describe('Thompson sampling over the games’ records (2026-12-09)', () => {
  it('draws Beta rates around their mean, the same draws for the same stream', () => {
    const random = mulberry32(7);
    const draws = Array.from({ length: 4000 }, () => sampleBeta(30, 70, random));
    const mean = draws.reduce((a, b) => a + b, 0) / draws.length;
    expect(mean).toBeGreaterThan(0.28);
    expect(mean).toBeLessThan(0.32);
    expect(draws.every((d) => d >= 0 && d <= 1)).toBe(true);
    const again = mulberry32(7);
    expect(Array.from({ length: 5 }, () => sampleBeta(30, 70, again))).toEqual(draws.slice(0, 5));
    expect(sampleBeta(0.3, 0.4, mulberry32(1)), 'a shape under 1 too').toBeGreaterThanOrEqual(0);
  });

  it('the prior: the default mean while the catalog has few showings, else the catalog’s own', () => {
    expect(priorOf(stats({ a: [10, 9] }))).toEqual({ a: PRIOR_MEAN_DEFAULT * PRIOR_STRENGTH, b: (1 - PRIOR_MEAN_DEFAULT) * PRIOR_STRENGTH });
    const { a, b } = priorOf(stats({ a: [100, 10], b: [100, 30] }));
    expect(a / (a + b)).toBeCloseTo(0.2);
    expect(a + b).toBe(PRIOR_STRENGTH);
  });

  it('a game players hold comes early, one they leave comes late, a new one gets a fair share of chances', () => {
    const records = catalog({ g05: [800, 560], g06: [800, 16] });
    delete (records.games as Record<string, unknown>).g07; // never shown: the prior alone
    let strongTop = 0;
    let weakBottom = 0;
    let newTopHalf = 0;
    const runs = 200;
    for (let seed = 1; seed <= runs; seed += 1) {
      const order = thompsonOrder(GAMES, records, mulberry32(seed)).map((game) => game.id);
      if (order.indexOf('g05') < 3) strongTop += 1;
      if (order.indexOf('g06') >= GAMES.length - 5) weakBottom += 1;
      if (order.indexOf('g07') < GAMES.length / 2) newTopHalf += 1;
    }
    expect(strongTop / runs).toBeGreaterThan(0.95);
    expect(weakBottom / runs).toBeGreaterThan(0.95);
    expect(newTopHalf / runs, 'the new game’s wide draw puts it in the first half in many sessions').toBeGreaterThan(0.25);
    expect(newTopHalf / runs).toBeLessThan(0.9);
  });

  it('without records every game draws from the prior: a plain random order, every game once', () => {
    const order = thompsonOrder(GAMES, stats({}), mulberry32(3));
    expect(new Set(order.map((game) => game.id)).size).toBe(GAMES.length);
    expect(order.map((game) => game.id)).not.toEqual(GAMES.map((game) => game.id));
  });

  it('reads the server’s answer, dropping bad rows and keeping held at most shown', () => {
    expect(parseGameStats({ at: 'x', games: { a: [10, 4], b: [3, 7], c: [0, 0], d: 'no', e: [5, -1], f: [Number.NaN, 1] } })).toEqual({ at: 'x', games: { a: [10, 4], b: [3, 3] } });
    expect(parseGameStats(null)).toBeNull();
    expect(parseGameStats({ games: {} })).toBeNull();
    expect(parseGameStats({ at: 'x', games: [] })).toBeNull();
  });
});

describe('the feed’s order with the records (2026-12-09)', () => {
  const records = catalog({ g05: [800, 560], g09: [800, 540] });

  it('the same seed and records deal the same order; other records, another', () => {
    const one = orderFeed(GAMES, { seed: 42, isNewPlayer: false, stats: records });
    expect(orderFeed(GAMES, { seed: 42, isNewPlayer: false, stats: records })).toEqual(one);
    expect(orderFeed(GAMES, { seed: 42, isNewPlayer: false })).not.toEqual(one);
    expect(new Set(one.map((game) => game.id)).size).toBe(GAMES.length);
  });

  it('the rules still hold: the opening’s kinds differ, no two neighbours alike, the seen games last', () => {
    const seen = ['g05', 'g01', 'g02'];
    const order = orderFeed(GAMES, { seed: 9, isNewPlayer: true, stats: records, seen });
    const kinds = order.slice(0, OPENING_SIZE).map((game) => game.template);
    expect(new Set(kinds.slice(0, 4)).size).toBe(4);
    for (let i = 1; i < order.length; i += 1) expect(order[i]?.template, `card ${i}`).not.toBe(order[i - 1]?.template);
    expect(order.slice(-seen.length).map((game) => game.id).sort()).toEqual([...seen].sort());
  });

  it('the strong games come early for most seeds', () => {
    let early = 0;
    for (let seed = 1; seed <= 100; seed += 1) {
      const ids = orderFeed(GAMES, { seed, isNewPlayer: false, stats: records }).map((game) => game.id);
      if (ids.indexOf('g05') < 8 && ids.indexOf('g09') < 8) early += 1;
    }
    expect(early).toBeGreaterThan(90);
  });

  it('Studio games stay on their places, Thompson-sampled among themselves; not personalized keeps the records', () => {
    const studio: OrderEntry[] = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, template: 'html5', studio: true }));
    const all = [...GAMES, ...studio];
    const order = orderFeed(all, { seed: 5, isNewPlayer: true, stats: catalog({ s3: [500, 450] }) });
    order.forEach((game, at) => {
      if (at < OPENING_SIZE + STUDIO_EVERY * studio.length) expect(Boolean(game.studio), `card ${at}`).toBe(isStudioSlot(at));
    });
    let first = 0;
    for (let seed = 1; seed <= 50; seed += 1) {
      const ids = orderFeed(all, { seed, isNewPlayer: true, stats: catalog({ s3: [500, 450] }) }).filter((game) => game.studio).map((game) => game.id);
      if (ids[0] === 's3') first += 1;
    }
    expect(first, 'the creator game players hold leads the Studio games').toBeGreaterThan(40);
    expect(orderFeed(all, { seed: 5, isNewPlayer: false, mode: 'non-personalized', stats: records })).toEqual(orderFeed(all, { seed: 5, isNewPlayer: true, stats: records }));
  });

  it('orderScores gives exactly the draws the order dealt from', () => {
    const scores = orderScores(GAMES, 11, records);
    const direct = sampleScores(
      GAMES.map((game) => game.id),
      records,
      mulberry32(11),
    );
    expect([...scores.entries()]).toEqual([...direct.entries()]);
    expect(orderScores(GAMES, 11, null).size).toBe(0);
  });
});
