import { describe, expect, it } from 'vitest';
import { NEW_PLAYER_SEEN, OPENING_SIZE, catalogHash, linkFirst, mulberry32, openingFor, orderFeed, seenAmong, shuffle, spreadTemplates, varietyOpening, type OrderEntry } from './order';

// The feed order of step 17 (v0.1: a logged shuffle). The catalog as of this step (13 games:
// 4 tap-timing, 4 runner, 5 flick, `apps/web/public/catalog/index.json`; e2e order.spec reads the live
// file) is the main fixture; small made-up lists cover the edges.

const entry = (id: string, template: string, tags: string[], handleMode?: true): OrderEntry => ({ id, template, tags, ...(handleMode ? { handleMode } : {}) });
const CATALOG: OrderEntry[] = [
  entry('neon-metronome', 'tap-timing', ['timing', 'rhythm', 'neon']),
  entry('ring-of-fire', 'tap-timing', ['timing', 'hard', 'rhythm']),
  entry('bouncy-bongo', 'tap-timing', ['timing', 'cute', 'chill']),
  entry('disco-drops', 'tap-timing', ['timing', 'hard', 'disco']),
  entry('dune-dash', 'runner', ['runner', 'arcade', 'desert']),
  entry('midnight-rooftops', 'runner', ['runner', 'hard', 'night']),
  entry('dusk-dino', 'runner', ['runner', 'cute', 'chill']),
  entry('moon-hop', 'runner', ['runner', 'space', 'floaty']),
  entry('backyard-hoops', 'flick', ['physics', 'sport', 'hoops']),
  entry('ice-puck-panic', 'flick', ['physics', 'hard', 'tilt']),
  entry('sandcastle-siege', 'flick', ['physics', 'chill', 'beach']),
  entry('pinball-alley', 'flick', ['physics', 'retro', 'hard']),
  entry('rope-drop', 'flick', ['licensed', 'physics', 'demo'], true),
];
const SEEDS = Array.from({ length: 200 }, (_, i) => (i * 2_654_435_761) >>> 0);
const ids = (games: readonly OrderEntry[]) => games.map((game) => game.id);
const templates = (games: readonly OrderEntry[]) => games.map((game) => game.template);
/** How many neighbours share a template (and the first with `previous`). */
const repeats = (list: readonly string[], previous?: string) => list.reduce((n, t, i) => n + (t === (i ? list[i - 1] : previous) ? 1 : 0), 0);
const game = (id: string, template: string, extra: Partial<OrderEntry> = {}): OrderEntry => ({ id, template, ...extra });

/** Every arrangement of `list` (small lists only). */
function permutations<T>(list: readonly T[]): T[][] {
  if (list.length <= 1) return [list.slice()];
  const out: T[][] = [];
  list.forEach((item, i) => {
    for (const rest of permutations([...list.slice(0, i), ...list.slice(i + 1)])) out.push([item, ...rest]);
  });
  return out;
}

describe('order: the seeded PRNG (mulberry32)', () => {
  it('repeats the same sequence for the same seed, in [0, 1)', () => {
    const a = mulberry32(1);
    expect([a(), a(), a()].map((x) => x.toFixed(10))).toEqual(['0.6270739406', '0.0027357212', '0.5274470400']);
    const b = mulberry32(42);
    const c = mulberry32(42);
    for (let i = 0; i < 1000; i += 1) {
      const x = b();
      expect(c()).toBe(x);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('differs between seeds and treats the seed as an unsigned 32-bit integer', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
    expect(mulberry32(2 ** 32 + 5)()).toBe(mulberry32(5)());
    expect(mulberry32(-1)()).toBe(mulberry32(0xffff_ffff)());
  });

  it('spreads its draws evenly enough for a shuffle', () => {
    const random = mulberry32(7);
    const buckets = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 10_000; i += 1) buckets[Math.floor(random() * 10)]! += 1;
    for (const count of buckets) expect(count).toBeGreaterThan(900);
  });

  it('shuffles a copy: the same items, the input untouched, the same result for the same seed', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const once = shuffle(items, mulberry32(3));
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...once].sort((a, b) => a - b)).toEqual(items);
    expect(shuffle(items, mulberry32(3))).toEqual(once);
    expect(shuffle(items, mulberry32(4))).not.toEqual(once);
  });
});

describe('order: never two of the same template in a row (spreadTemplates)', () => {
  it('keeps the given order when it already alternates, and moves as little as it must', () => {
    const list = [game('a', 'x'), game('b', 'y'), game('c', 'x'), game('d', 'z')];
    expect(ids(spreadTemplates(list))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(spreadTemplates([game('a', 'x'), game('b', 'x'), game('c', 'y')]))).toEqual(['a', 'c', 'b']);
    expect(ids(spreadTemplates([game('a', 'x'), game('b', 'y')], 'x')), 'the first differs from the previous card').toEqual(['b', 'a']);
  });

  it('reaches the fewest repeats possible: none whenever an arrangement without one exists (every small case)', () => {
    const random = mulberry32(11);
    for (let round = 0; round < 400; round += 1) {
      const size = 1 + Math.floor(random() * 7);
      const kinds = 1 + Math.floor(random() * 3);
      const list = Array.from({ length: size }, (_, i) => game(`g${i}`, `t${Math.floor(random() * kinds)}`));
      const previous = random() < 0.5 ? `t${Math.floor(random() * kinds)}` : undefined;
      const best = Math.min(...permutations(templates(list)).map((p) => repeats(p, previous)));
      const spread = spreadTemplates(list, previous);
      expect([...ids(spread)].sort(), 'every item once').toEqual([...ids(list)].sort());
      expect(repeats(templates(spread), previous), `${templates(list).join(',')} after ${previous}`).toBe(best);
    }
  });
});

describe('order: the variety opening for a new player', () => {
  it('deals one game per template per round: all the templates first, no neighbour alike', () => {
    const pool = [game('t1', 'tap'), game('t2', 'tap'), game('t3', 'tap'), game('r1', 'run'), game('f1', 'flick'), game('r2', 'run')];
    expect(ids(varietyOpening(pool))).toEqual(['t1', 'r1', 'f1', 't2', 'r2']);
    expect(ids(varietyOpening(pool, 2))).toEqual(['t1', 'r1']);
  });

  it('prefers, within a template, an unseen game, then one without handle mode, then the fewest tags already shown', () => {
    const pool = [game('t1', 'tap', { tags: ['hard'] }), game('t2', 'tap', { tags: ['cute'] }), game('f1', 'flick', { handleMode: true, tags: ['hard'] }), game('f2', 'flick', { tags: ['hard'] }), game('f3', 'flick', { tags: ['cute'] })];
    expect(ids(varietyOpening(pool, 2))).toEqual(['t1', 'f3']);
    expect(ids(varietyOpening(pool, 2, new Set(['t1'])))).toEqual(['t2', 'f2']);
  });

  it('stops short rather than repeat a template when only one is left', () => {
    expect(ids(varietyOpening([game('a', 'x'), game('b', 'x'), game('c', 'x')]))).toEqual(['a']);
    expect(ids(varietyOpening([game('a', 'x'), game('b', 'x'), game('c', 'y')]))).toEqual(['a', 'c', 'b']);
  });
});

describe('order: orderFeed over the real catalog', () => {
  const kinds = new Set(templates(CATALOG));

  it('the catalog this step was built against: three templates, 13 games', () => {
    expect(kinds).toEqual(new Set(['tap-timing', 'runner', 'flick']));
    expect(CATALOG).toHaveLength(13);
  });

  it('is deterministic per seed and differs between seeds', () => {
    const first = ids(orderFeed(CATALOG, { seed: 1, isNewPlayer: true }));
    expect(ids(orderFeed(CATALOG, { seed: 1, isNewPlayer: true }))).toEqual(first);
    const distinct = new Set(SEEDS.map((seed) => ids(orderFeed(CATALOG, { seed, isNewPlayer: true })).join(' ')));
    expect(distinct.size, 'different seeds, different orders').toBeGreaterThan(150);
  });

  it('depends on the set of games, not the order they arrive in (applying it twice changes nothing)', () => {
    const order = orderFeed(CATALOG, { seed: 9, isNewPlayer: false });
    expect(ids(orderFeed([...CATALOG].reverse(), { seed: 9, isNewPlayer: false }))).toEqual(ids(order));
    expect(ids(orderFeed(order, { seed: 9, isNewPlayer: false }))).toEqual(ids(order));
  });

  it('lists every game exactly once, for new and returning players (duplicates in the input collapse)', () => {
    for (const seed of SEEDS) {
      for (const isNewPlayer of [true, false]) {
        const order = orderFeed(CATALOG, { seed, isNewPlayer, seen: seed % 2 ? ['neon-metronome', 'rope-drop'] : [] });
        expect([...ids(order)].sort()).toEqual([...ids(CATALOG)].sort());
      }
    }
    expect(orderFeed([...CATALOG, ...CATALOG], { seed: 1, isNewPlayer: true })).toHaveLength(13);
  });

  it('a new player: all three templates in the first three cards, five cards without a neighbour alike', () => {
    for (const seed of SEEDS) {
      const order = orderFeed(CATALOG, { seed, isNewPlayer: true });
      expect(new Set(templates(order.slice(0, 3))), `seed ${seed}`).toEqual(kinds);
      expect(repeats(templates(order.slice(0, OPENING_SIZE))), `seed ${seed}`).toBe(0);
      expect(order.slice(0, OPENING_SIZE).some((g) => g.handleMode), 'the handle-mode game stays out of the opening').toBe(false);
    }
  });

  it('never two of the same template in a row anywhere, new or returning (the catalog allows it)', () => {
    for (const seed of SEEDS) {
      expect(repeats(templates(orderFeed(CATALOG, { seed, isNewPlayer: true }))), `new, seed ${seed}`).toBe(0);
      expect(repeats(templates(orderFeed(CATALOG, { seed, isNewPlayer: false }))), `returning, seed ${seed}`).toBe(0);
    }
  });

  it('a returning player: the games seen in earlier sessions come after the unseen ones, never removed', () => {
    const seen = ['neon-metronome', 'dune-dash', 'backyard-hoops', 'moon-hop', 'ring-of-fire', 'pinball-alley'];
    for (const seed of SEEDS.slice(0, 50)) {
      const order = ids(orderFeed(CATALOG, { seed, isNewPlayer: false, seen }));
      const firstSeen = order.findIndex((id) => seen.includes(id));
      expect(firstSeen, `seed ${seed}`).toBe(CATALOG.length - seen.length);
      expect(order).toHaveLength(13);
    }
    // A new player with a game or two behind them gets the opening from the unseen games.
    const opening = ids(orderFeed(CATALOG, { seed: 5, isNewPlayer: true, seen: ['neon-metronome', 'dune-dash'] }).slice(0, OPENING_SIZE));
    expect(opening).not.toContain('neon-metronome');
    expect(opening).not.toContain('dune-dash');
  });

  it('a deep link puts its game first and keeps the rest in the session’s order', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const plain = ids(orderFeed(CATALOG, { seed, isNewPlayer: true }));
      const linked = ids(orderFeed(CATALOG, { seed, isNewPlayer: true, first: 'pinball-alley' }));
      expect(linked[0]).toBe('pinball-alley');
      expect(linked.slice(1)).toEqual(plain.filter((id) => id !== 'pinball-alley'));
    }
    expect(ids(orderFeed(CATALOG, { seed: 1, isNewPlayer: true, first: 'no-such-game' }))).toEqual(ids(orderFeed(CATALOG, { seed: 1, isNewPlayer: true })));
    expect(ids(linkFirst([game('a', 'x'), game('b', 'y')], 'a'))).toEqual(['a', 'b']);
  });

  it('copes with an empty catalog and a single template', () => {
    expect(orderFeed([], { seed: 1, isNewPlayer: true })).toEqual([]);
    const one = [game('a', 'x'), game('b', 'x'), game('c', 'x')];
    expect([...ids(orderFeed(one, { seed: 1, isNewPlayer: true }))].sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('order: the opening rule and the catalog fingerprint', () => {
  it('a player is new until they have seen NEW_PLAYER_SEEN catalog games (games gone from the catalog do not count)', () => {
    const some = ids(CATALOG).slice(0, NEW_PLAYER_SEEN - 1);
    expect(openingFor(CATALOG, [])).toBe('variety');
    expect(openingFor(CATALOG, [...some, 'retired-game'])).toBe('variety');
    expect(openingFor(CATALOG, ids(CATALOG).slice(0, NEW_PLAYER_SEEN))).toBe('returning');
    expect(seenAmong(CATALOG, [...some, 'retired-game', some[0]!])).toBe(NEW_PLAYER_SEEN - 1);
  });

  it('hashes the catalog as published: 8 hex characters, stable, changed by any id or its place', () => {
    const hash = catalogHash(CATALOG);
    expect(hash).toMatch(/^[0-9a-f]{8}$/);
    expect(catalogHash(CATALOG)).toBe(hash);
    expect(catalogHash([...CATALOG].reverse())).not.toBe(hash);
    expect(catalogHash(CATALOG.slice(1))).not.toBe(hash);
    expect(catalogHash([])).toBe('811c9dc5');
  });
});
