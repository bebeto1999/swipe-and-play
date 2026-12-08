import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THIRD_PARTY_TEMPLATE } from '@sap/shared';
import { NEW_PLAYER_SEEN, NON_PERSONALIZED, PERSONALIZED, OPENING_SIZE, STUDIO_EVERY, catalogHash, dealStudio, isStudioSlot, linkFirst, mulberry32, openingFor, orderFeed, orderKey, seenAmong, shuffle, spreadTemplates, studioOrder, tasteCost, varietyOpening, retasteOrder, variantKeyOf, type OrderEntry, type OrderOptions, type Taste } from './order';

// The feed order of step 17 (v0.1: a logged shuffle), with step 20's taste in the opening. The
// catalog as of step 20 (13 games: 4 tap-timing, 4 runner, 5 flick, their moods and lengths,
// `apps/web/public/catalog/index.json`; e2e order.spec and taste.spec read the live file) is the main
// fixture; small made-up lists cover the edges.

const entry = (id: string, template: string, tags: string[], length: 'short' | 'medium', handleMode?: true): OrderEntry => ({ id, template, tags, length, ...(handleMode ? { handleMode } : {}) });
const CATALOG: OrderEntry[] = [
  entry('neon-metronome', 'tap-timing', ['rhythm', 'chill'], 'medium'),
  entry('ring-of-fire', 'tap-timing', ['rhythm', 'quick-reflex'], 'short'),
  entry('bouncy-bongo', 'tap-timing', ['rhythm', 'silly', 'chill'], 'medium'),
  entry('disco-drops', 'tap-timing', ['rhythm', 'quick-reflex', 'silly'], 'short'),
  entry('dune-dash', 'runner', ['quick-reflex', 'silly'], 'short'),
  entry('midnight-rooftops', 'runner', ['quick-reflex'], 'short'),
  entry('dusk-dino', 'runner', ['chill', 'silly'], 'medium'),
  entry('moon-hop', 'runner', ['chill'], 'medium'),
  entry('backyard-hoops', 'flick', ['aim'], 'short'),
  entry('ice-puck-panic', 'flick', ['aim', 'quick-reflex'], 'short'),
  entry('sandcastle-siege', 'flick', ['aim', 'chill'], 'medium'),
  entry('pinball-alley', 'flick', ['aim', 'brainy'], 'medium'),
  entry('rope-drop', 'flick', ['aim', 'brainy'], 'short', true),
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

describe('order: the taste in the opening (step 20)', () => {
  const kinds = new Set(templates(CATALOG));
  const byId = new Map(CATALOG.map((g) => [g.id, g]));
  const tagsOf = (id: string) => byId.get(id)?.tags ?? [];
  const deal = (seed: number, taste?: Taste, extra: { isNewPlayer?: boolean; seen?: string[] } = {}) => orderFeed(CATALOG, { seed, isNewPlayer: extra.isNewPlayer ?? true, seen: extra.seen, taste });

  it('prices a game by the picked moods it lacks, then (a couple of minutes) by not being short; nothing without a taste that steers', () => {
    const disco = byId.get('disco-drops')!;
    expect(tasteCost(disco, undefined)).toBe(0);
    expect(tasteCost(disco, { moods: [] })).toBe(0);
    expect(tasteCost(disco, { moods: [], time: 'ten' })).toBe(0);
    expect(tasteCost(disco, { moods: ['silly'] })).toBe(0);
    expect(tasteCost(disco, { moods: ['silly', 'aim', 'chill'] })).toBe(200);
    expect(tasteCost(byId.get('bouncy-bongo')!, { moods: [], time: 'couple' })).toBe(10);
    expect(tasteCost(disco, { moods: [], time: 'couple' })).toBe(0);
    expect(tasteCost(byId.get('moon-hop')!, { moods: ['brainy'], time: 'couple' })).toBe(110);
  });

  it('without a taste, or with one that steers nothing (no mood, ten minutes or longer), the order is step 17’s exactly', () => {
    // (Checked against step 17's implementation over 2,000 seeds when this step was built.)
    for (const seed of SEEDS) {
      for (const isNewPlayer of [true, false]) {
        const plain = ids(deal(seed, undefined, { isNewPlayer, seen: seed % 3 ? [] : ['neon-metronome', 'dune-dash'] }));
        for (const taste of [{ moods: [] }, { moods: [], time: 'ten' }, { moods: [], time: 'longer' }] satisfies Taste[]) {
          expect(ids(deal(seed, taste, { isNewPlayer, seen: seed % 3 ? [] : ['neon-metronome', 'dune-dash'] })), `seed ${seed}`).toEqual(plain);
        }
      }
    }
  });

  it('keeps the variety rule (every template in the first three, no neighbour alike, no handle mode) and prefers the picked moods within it', () => {
    for (const seed of SEEDS) {
      for (const moods of [['chill'], ['quick-reflex'], ['silly'], ['aim'], ['brainy'], ['rhythm', 'aim'], ['brainy', 'silly', 'chill']] as Taste['moods'][]) {
        const order = deal(seed, { moods });
        const opening = order.slice(0, OPENING_SIZE);
        expect(new Set(templates(order.slice(0, 3))), `seed ${seed} ${moods.join()}`).toEqual(kinds);
        expect(repeats(templates(opening)), `seed ${seed}`).toBe(0);
        expect(opening.some((g) => g.handleMode), 'the handle-mode game stays out of the opening').toBe(false);
        expect([...ids(order)].sort()).toEqual([...ids(CATALOG)].sort());
        // Each of the first three cards is its template's best match: no game of that template outside
        // handle mode shares more of the picks.
        for (const card of order.slice(0, 3)) {
          const hits = (id: string) => tagsOf(id).filter((t) => moods.includes(t as never)).length;
          const best = Math.max(...CATALOG.filter((g) => g.template === card.template && !g.handleMode).map((g) => hits(g.id)));
          expect(hits(card.id), `seed ${seed}: ${card.id} for ${moods.join()}`).toBe(best);
        }
      }
    }
  });

  it('leads with a match where the catalog allows: the first card carries a picked mood', () => {
    for (const seed of SEEDS) {
      for (const mood of ['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'] as const) {
        expect(tagsOf(deal(seed, { moods: [mood] })[0]!.id), `seed ${seed} ${mood}`).toContain(mood);
      }
      expect(ids(deal(seed, { moods: ['brainy'] }))[0], 'the one brainy game outside handle mode').toBe('pinball-alley');
    }
  });

  it('with a couple of minutes, prefers short games: the whole opening is short where the catalog allows', () => {
    let mediumWithout = 0;
    for (const seed of SEEDS) {
      const quick = deal(seed, { moods: [], time: 'couple' }).slice(0, OPENING_SIZE);
      expect(quick.map((g) => g.length), `seed ${seed}`).toEqual(Array(OPENING_SIZE).fill('short'));
      expect(new Set(templates(quick.slice(0, 3)))).toEqual(kinds);
      if (deal(seed).slice(0, OPENING_SIZE).some((g) => g.length !== 'short')) mediumWithout += 1;
      // A picked mood still outranks the time: every chill game is medium, and chill comes first.
      const chill = deal(seed, { moods: ['chill'], time: 'couple' }).slice(0, 3);
      for (const card of chill) expect(card.tags, `seed ${seed}`).toContain('chill');
      // With a mood that has short games, the opening is matching and short.
      const quickReflex = deal(seed, { moods: ['quick-reflex'], time: 'couple' }).slice(0, 3);
      for (const card of quickReflex) expect([card.length, card.tags?.includes('quick-reflex')], `seed ${seed} ${card.id}`).toEqual(['short', true]);
    }
    expect(mediumWithout, 'without the time, medium games show up in the opening').toBeGreaterThan(SEEDS.length / 2);
  });

  it('is deterministic per seed with a taste, and still differs between seeds', () => {
    const taste: Taste = { moods: ['silly', 'aim'], time: 'couple' };
    expect(ids(deal(3, taste))).toEqual(ids(deal(3, taste)));
    expect(ids(orderFeed([...CATALOG].reverse(), { seed: 3, isNewPlayer: true, taste }))).toEqual(ids(deal(3, taste)));
    expect(new Set(SEEDS.map((seed) => ids(deal(seed, taste)).join(' '))).size).toBeGreaterThan(100);
    expect(ids(deal(3, taste)), 'the taste changes the deal').not.toEqual(ids(deal(3)));
  });

  it('a returning player who picked something gets the taste opening from the games not seen before; the seen ones stay last', () => {
    const seen = ['neon-metronome', 'dune-dash', 'backyard-hoops', 'moon-hop', 'ring-of-fire', 'pinball-alley'];
    for (const seed of SEEDS.slice(0, 50)) {
      const order = deal(seed, { moods: ['aim'] }, { isNewPlayer: false, seen });
      expect(ids(order).findIndex((id) => seen.includes(id)), `seed ${seed}`).toBe(CATALOG.length - seen.length);
      expect(order[0]?.tags, 'an unseen aim game first').toContain('aim');
      expect(seen).not.toContain(order[0]?.id);
      expect(repeats(templates(order.slice(0, CATALOG.length - seen.length))), `seed ${seed}`).toBe(0);
    }
  });
});

describe('order: the key of a third-party build (step 21)', () => {
  const build = (id: string, extra: Partial<OrderEntry> = {}): OrderEntry => ({ id, template: 'html5', source: 'submitted', tags: ['quick-reflex', 'silly'], length: 'short', ...extra });
  const WITH_BUILD = [...CATALOG.slice(0, -1), build('pop-parade'), CATALOG[CATALOG.length - 1]!];
  const keys = (games: readonly OrderEntry[]) => games.map(orderKey);

  it('is the template for an engine game and one shared key, html5, for every submitted or licensed build, whatever its template field says', () => {
    expect(orderKey({ template: 'runner' })).toBe('runner');
    expect(orderKey({ template: 'runner', source: 'engine' })).toBe('runner');
    expect(orderKey({ template: 'html5', source: 'submitted' })).toBe(THIRD_PARTY_TEMPLATE);
    expect(orderKey({ template: 'tap-timing', source: 'licensed' }), 'a build never joins an engine template').toBe(THIRD_PARTY_TEMPLATE);
    expect(THIRD_PARTY_TEMPLATE).toBe('html5');
  });

  it('leaves an engine-only catalog’s order exactly as before', () => {
    const tagged = CATALOG.map((g) => ({ ...g, source: 'engine' as const }));
    for (const seed of SEEDS.slice(0, 50)) expect(ids(orderFeed(tagged, { seed, isNewPlayer: true }))).toEqual(ids(orderFeed(CATALOG, { seed, isNewPlayer: true })));
  });

  it('treats the builds as one more template: a new player meets every key in the first four cards, never two alike in a row', () => {
    const all = new Set(keys(WITH_BUILD));
    expect(all).toEqual(new Set(['tap-timing', 'runner', 'flick', 'html5']));
    let early = 0;
    for (const seed of SEEDS) {
      const order = orderFeed(WITH_BUILD, { seed, isNewPlayer: true });
      expect([...ids(order)].sort(), `seed ${seed}`).toEqual([...ids(WITH_BUILD)].sort());
      expect(new Set(keys(order.slice(0, all.size))), `seed ${seed}`).toEqual(all);
      expect(new Set(keys(order.slice(0, 3))).size, `seed ${seed}: three different keys first`).toBe(3);
      expect(repeats(keys(order)), `seed ${seed}`).toBe(0);
      expect(repeats(keys(orderFeed(WITH_BUILD, { seed, isNewPlayer: false }))), `returning, seed ${seed}`).toBe(0);
      if (order.slice(0, 3).some((g) => g.id === 'pop-parade')) early += 1;
    }
    expect(early, 'the build is dealt among the first three cards for some seeds, not all').toBeGreaterThan(0);
    expect(early).toBeLessThan(SEEDS.length);
  });

  it('keeps two builds apart like two games of one template, submitted and licensed alike', () => {
    const a = build('build-a');
    const b = build('build-b', { source: 'licensed', template: 'tap-timing' });
    const spread = spreadTemplates([a, b, game('e1', 'runner'), game('e2', 'flick')]);
    expect(keys(spread)).toEqual(['html5', 'runner', 'html5', 'flick']);
    expect(ids(varietyOpening([a, b, game('e1', 'runner')], 3))).toEqual(['build-a', 'e1', 'build-b']);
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

describe('order: the non-personalized mode (step 32)', () => {
  const seen = ['dune-dash', 'moon-hop', 'backyard-hoops', 'neon-metronome', 'pinball-alley', 'ring-of-fire'];
  const taste: Taste = { moods: ['brainy'], time: 'couple' };

  it('ignores the seen games, the taste and the player’s state: every player gets a first visit’s order for the seed', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const firstVisit = ids(orderFeed(CATALOG, { seed, isNewPlayer: true }));
      expect(ids(orderFeed(CATALOG, { seed, isNewPlayer: false, seen, taste, mode: NON_PERSONALIZED })), `seed ${seed}`).toEqual(firstVisit);
      expect(ids(orderFeed(CATALOG, { seed, isNewPlayer: true, seen, mode: NON_PERSONALIZED }))).toEqual(firstVisit);
    }
  });

  it('personalized (the default, and named) keeps step 17 and 20’s rules: the seen games last, the taste in the opening', () => {
    const seed = SEEDS[3] ?? 1;
    const personal = orderFeed(CATALOG, { seed, isNewPlayer: false, seen, taste, mode: PERSONALIZED });
    expect(ids(personal)).toEqual(ids(orderFeed(CATALOG, { seed, isNewPlayer: false, seen, taste })));
    expect(ids(personal).slice(-seen.length).sort(), 'the seen games come last').toEqual([...seen].sort());
    const off = orderFeed(CATALOG, { seed, isNewPlayer: false, seen, taste, mode: NON_PERSONALIZED });
    expect(ids(off).slice(-seen.length).sort(), 'off, they are dealt like the rest').not.toEqual([...seen].sort());
  });

  it('still puts a deep link’s game first, and every game once', () => {
    const off = orderFeed(CATALOG, { seed: 9, isNewPlayer: false, seen, first: 'rope-drop', mode: NON_PERSONALIZED });
    expect(off[0]?.id).toBe('rope-drop');
    expect(new Set(ids(off)).size).toBe(CATALOG.length);
    expect(ids(off)).toEqual(ids(linkFirst(orderFeed(CATALOG, { seed: 9, isNewPlayer: true }), 'rope-drop')));
  });
});

describe('order: the mood card re-deals the rest (v1.1 step 5)', () => {
  const AIM: Taste = { moods: ['aim'] };
  const BRAINY_SHORT: Taste = { moods: ['brainy'], time: 'couple' };

  it('varietyOpening: a previous key never opens the round while another key has a game; without one nothing changes', () => {
    const pool = [game('a1', 'A'), game('b1', 'B'), game('a2', 'A'), game('c1', 'C')];
    expect(ids(varietyOpening(pool, 3))).toEqual(['a1', 'b1', 'c1']);
    expect(ids(varietyOpening(pool, 3, new Set(), undefined, 'A')), 'A goes second, as feed_next deals it').toEqual(['b1', 'a1', 'c1']);
    expect(ids(varietyOpening(pool, 3, new Set(), undefined, 'C'))).toEqual(['a1', 'b1', 'c1']);
    expect(ids(varietyOpening([game('a1', 'A'), game('a2', 'A')], 2, new Set(), undefined, 'A')), 'nothing else to deal: the key still deals').toEqual(['a1']);
  });

  it('keeps the cards before the card, steers the opening’s remaining slots, keeps every game once', () => {
    for (const seed of SEEDS) {
      const base = orderFeed(CATALOG, { seed, isNewPlayer: true });
      const re = retasteOrder(base, 3, AIM);
      expect(re.slice(0, 3), `seed ${seed}`).toEqual(base.slice(0, 3));
      expect(new Set(ids(re)).size).toBe(CATALOG.length);
      expect(new Set(ids(re))).toEqual(new Set(ids(CATALOG)));
      // Two slots left (OPENING_SIZE 5 - 3): an aim game among them whenever one is left outside handle mode.
      const left = base.slice(3).filter((g) => g.tags?.includes('aim') && !g.handleMode);
      if (left.length) expect(re.slice(3, OPENING_SIZE).some((g) => g.tags?.includes('aim')), `seed ${seed}`).toBe(true);
      expect(orderKey(re[3]!) === orderKey(re[2]!) && new Set(re.slice(3).map(orderKey)).size > 1, 'unlike the card before where the pool allows').toBe(false);
    }
  });

  it('a couple of minutes prefers a short game; nothing steers past the opening, without a taste that steers, or at the end', () => {
    const base = orderFeed(CATALOG, { seed: SEEDS[3]!, isNewPlayer: true });
    const re = retasteOrder(base, 3, BRAINY_SHORT);
    const brainy = re.slice(3, OPENING_SIZE).filter((g) => g.tags?.includes('brainy'));
    for (const g of brainy) expect(g.handleMode, 'the handle-mode game stays out of the opening').toBeUndefined();
    expect(ids(retasteOrder(base, OPENING_SIZE, AIM)), 'past the opening').toEqual(ids(base));
    expect(ids(retasteOrder(base, 3, { moods: [] })), 'a taste that does not steer').toEqual(ids(base));
    expect(ids(retasteOrder(base, 3, undefined))).toEqual(ids(base));
    expect(ids(retasteOrder(base, CATALOG.length, AIM)), 'at the end').toEqual(ids(base));
  });

  it('a returning player’s re-deal draws on the games not seen before (the seen ones stay last)', () => {
    const seen = ['backyard-hoops', 'ice-puck-panic', 'sandcastle-siege', 'pinball-alley', 'dune-dash'];
    const base = orderFeed(CATALOG, { seed: SEEDS[5]!, isNewPlayer: false, seen });
    const re = retasteOrder(base, 3, AIM, { seen, isNewPlayer: false });
    expect(re.slice(0, 3)).toEqual(base.slice(0, 3));
    const firstSeen = re.findIndex((g) => seen.includes(g.id));
    expect(re.slice(firstSeen).every((g) => seen.includes(g.id)), 'seen games last').toBe(true);
  });
});

describe('order: the live catalog (branch app-without-engine, 2026-12-07)', () => {
  // The catalog on disk: the engine games went with the engine (the owner's decision); the outside builds stay, one key.
  const live = (JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'catalog', 'index.json'), 'utf8')) as { games: OrderEntry[] }).games;

  it('holds the outside builds only: one variety key, html5', () => {
    expect(live.length).toBeGreaterThan(0);
    expect(new Set(live.map(orderKey))).toEqual(new Set([THIRD_PARTY_TEMPLATE]));
  });

  it('lists every game once, new or returning', () => {
    for (const seed of SEEDS) {
      for (const isNewPlayer of [true, false]) expect([...orderFeed(live, { seed, isNewPlayer }).map((g) => g.id)].sort(), `seed ${seed}`).toEqual(live.map((g) => g.id).sort());
    }
  });
});

describe('order: the spread counts template plus variant (v1.2 step 3)', () => {
  const vkeys = (games: readonly OrderEntry[]) => games.map(variantKeyOf);

  it('keys a game by template and variant; a game without one keeps its template alone', () => {
    expect(variantKeyOf(game('a', 'runner'))).toBe('runner');
    expect(variantKeyOf(game('a', 'runner', { variant: 'duck' }))).toBe('runner:duck');
    expect(variantKeyOf(game('a', 'x', { source: 'submitted', variant: 'v' }))).toBe(`${THIRD_PARTY_TEMPLATE}:v`);
  });

  it('when only one template is left, its neighbours differ by variant where they can', () => {
    const list = [game('t', 'tap-timing'), game('p1', 'runner'), game('p2', 'runner'), game('p3', 'runner'), game('d1', 'runner', { variant: 'duck' }), game('d2', 'runner', { variant: 'duck' }), game('d3', 'runner', { variant: 'duck' })];
    const spread = spreadTemplates(list);
    expect(repeats(vkeys(spread)), vkeys(spread).join(',')).toBe(0);
    // Template spacing still comes first: the tap game splits the runners as before.
    expect(repeats(templates(spread))).toBe(repeats(templates(spreadTemplates(list.map((g) => ({ id: g.id, template: g.template }))))));
    // From the card before: a plain runner last means a ducking one next.
    expect(spreadTemplates([game('p', 'runner'), game('d', 'runner', { variant: 'duck' })], 'runner', 'runner').map((g) => g.id)).toEqual(['d', 'p']);
  });

  it('reaches the fewest variant repeats among one template’s neighbours (every small case), keeping the template rule', () => {
    const random = mulberry32(23);
    for (let round = 0; round < 300; round += 1) {
      const size = 1 + Math.floor(random() * 7);
      const list = Array.from({ length: size }, (_, i) => game(`g${i}`, 'runner', random() < 0.5 ? { variant: `v${Math.floor(random() * 2)}` } : {}));
      const best = Math.min(...permutations(vkeys(list)).map((p) => repeats(p)));
      expect(repeats(vkeys(spreadTemplates(list))), vkeys(list).join(',')).toBe(best);
    }
    // With other templates around, the template rule is unchanged (the test above, every small case, still holds with variants).
    for (let round = 0; round < 200; round += 1) {
      const size = 1 + Math.floor(random() * 7);
      const list = Array.from({ length: size }, (_, i) => game(`g${i}`, `t${Math.floor(random() * 3)}`, random() < 0.5 ? { variant: 'v' } : {}));
      const best = Math.min(...permutations(templates(list)).map((p) => repeats(p)));
      expect(repeats(templates(spreadTemplates(list)))).toBe(best);
    }
  });

  it('orders a catalog without variants exactly as before (the variant pass keeps a one-template tail as it was)', () => {
    for (const seed of SEEDS.slice(0, 50)) {
      const plain = orderFeed(CATALOG, { seed, isNewPlayer: false });
      const tagged = orderFeed(CATALOG.map((g) => ({ ...g, variant: '' })), { seed, isNewPlayer: false });
      expect(ids(tagged)).toEqual(ids(plain));
    }
  });
});

describe('order: published Studio games, one card in five after the opening (the merge with mMiner, 2026-12-08)', () => {
  const studio = (n: number): OrderEntry => ({ id: `u-${n.toString(16).padStart(12, '0')}`, template: THIRD_PARTY_TEMPLATE, source: 'submitted', studio: true, tags: ['silly'], length: 'short' });
  const STUDIO = Array.from({ length: 6 }, (_, i) => studio(i + 1));
  const isStudio = (g: OrderEntry) => g.studio === true;
  const places = (order: readonly OrderEntry[]) => order.flatMap((g, i) => (isStudio(g) ? [i] : []));
  const HTML5 = Array.from({ length: 40 }, (_, i) => game(`h${String(i).padStart(2, '0')}`, THIRD_PARTY_TEMPLATE, { source: 'submitted' }));
  const AIM: Taste = { moods: ['aim'] };
  const SEEN = ['dune-dash', 'moon-hop', 'backyard-hoops', 'ring-of-fire', 'pinball-alley', 'rope-drop'];

  it('deals the Studio places: every fifth card from the sixth, never in the opening, the rest after the catalog', () => {
    expect(STUDIO_EVERY).toBe(5);
    expect([0, 4, 5, 6, 9, 10, 15, 20].map(isStudioSlot)).toEqual([false, false, true, false, false, true, true, true]);
    expect(dealStudio(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], ['S1', 'S2'])).toEqual(['a', 'b', 'c', 'd', 'e', 'S1', 'f', 'g', 'h', 'i', 'S2', 'j']);
    // From card 3 of an order (the mood card's re-deal): the places stay where the whole order has them.
    expect(dealStudio(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], ['S1', 'S2'], 3)).toEqual(['a', 'b', 'S1', 'c', 'd', 'e', 'f', 'S2', 'g', 'h', 'i', 'j']);
    expect(dealStudio(['a'], ['S1', 'S2'])).toEqual(['a', 'S1', 'S2']);
    expect(dealStudio([], ['S1'])).toEqual(['S1']);
    expect(dealStudio(['a', 'b'], [])).toEqual(['a', 'b']);
  });

  it('orders a feed with Studio games: each game once, the Studio ones at their places only, new or returning, any seed', () => {
    for (const seed of SEEDS.slice(0, 60)) {
      for (const isNewPlayer of [true, false]) {
        const order = orderFeed([...CATALOG, ...STUDIO], { seed, isNewPlayer, seen: SEEN });
        expect(new Set(ids(order)).size).toBe(CATALOG.length + STUDIO.length);
        // 13 catalog games: places 5, 10 and 15, then the catalog has run out and the rest follow.
        expect(places(order), `seed ${seed}`).toEqual([5, 10, 15, 16, 17, 18]);
      }
    }
    // Today's catalog shape (outside builds only, one key): one card in five while the catalog lasts, never two side by side.
    const many = Array.from({ length: 12 }, (_, i) => studio(i + 1));
    expect(places(orderFeed([...HTML5, ...many], { seed: 7, isNewPlayer: true }))).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 49, 50, 51]);
    expect(places(orderFeed([...HTML5, ...STUDIO.slice(0, 3)], { seed: 7, isNewPlayer: false }))).toEqual([5, 10, 15]);
  });

  it('leaves the catalog’s own order as it is without them, under every rule (new, returning, seen, taste, not personalized, a link)', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const rules: OrderOptions[] = [
        { seed, isNewPlayer: true },
        { seed, isNewPlayer: false, seen: SEEN },
        { seed, isNewPlayer: true, taste: AIM },
        { seed, isNewPlayer: false, seen: SEEN, taste: { moods: ['brainy'], time: 'couple' } },
        { seed, isNewPlayer: false, seen: SEEN, mode: NON_PERSONALIZED },
        { seed, isNewPlayer: true, first: 'moon-hop' },
      ];
      for (const options of rules) {
        const merged = orderFeed([...STUDIO, ...CATALOG], options);
        expect(ids(merged.filter((g) => !isStudio(g))), JSON.stringify(options)).toEqual(ids(orderFeed(CATALOG, options)));
      }
    }
  });

  it('orders the Studio games among themselves: the seed’s own stream, unseen before seen (personalized only), whatever order they came in', () => {
    const a = orderFeed([...CATALOG, ...STUDIO], { seed: 11, isNewPlayer: true }).filter(isStudio);
    const b = orderFeed([...STUDIO].reverse().concat(CATALOG), { seed: 11, isNewPlayer: true }).filter(isStudio);
    expect(ids(a)).toEqual(ids(b));
    expect(ids(a)).toEqual(ids(studioOrder(STUDIO, 11)));
    // Sessions meet different creators first (the newest is not always the first one dealt).
    expect(new Set(SEEDS.slice(0, 40).map((seed) => ids(studioOrder(STUDIO, seed))[0])).size).toBeGreaterThan(3);
    const seen = [STUDIO[0]?.id ?? '', STUDIO[1]?.id ?? ''];
    const returning = orderFeed([...CATALOG, ...STUDIO], { seed: 11, isNewPlayer: false, seen }).filter(isStudio);
    expect(ids(returning).slice(-2).sort()).toEqual([...seen].sort());
    const plain = orderFeed([...CATALOG, ...STUDIO], { seed: 11, isNewPlayer: false, seen, mode: NON_PERSONALIZED }).filter(isStudio);
    expect(ids(plain)).toEqual(ids(studioOrder(STUDIO, 11)));
  });

  it('puts a deep link’s Studio game first, the rest in the seed’s order', () => {
    const target = STUDIO[3]?.id ?? '';
    for (const seed of SEEDS.slice(0, 20)) {
      const linked = orderFeed([...CATALOG, ...STUDIO], { seed, isNewPlayer: true, first: target });
      expect(linked[0]?.id).toBe(target);
      expect(ids(linked.slice(1))).toEqual(ids(orderFeed([...CATALOG, ...STUDIO], { seed, isNewPlayer: true })).filter((id) => id !== target));
    }
  });

  it('the mood card’s re-deal keeps the cards before it, the Studio places and their order, and re-deals the catalog as without them', () => {
    for (const seed of SEEDS.slice(0, 40)) {
      for (const at of [1, 2, 3, 4]) {
        for (const isNewPlayer of [true, false]) {
          const options = { seed, isNewPlayer, seen: SEEN };
          const base = orderFeed([...CATALOG, ...STUDIO], options);
          const re = retasteOrder(base, at, AIM, { seen: SEEN, isNewPlayer });
          expect(new Set(ids(re)).size).toBe(CATALOG.length + STUDIO.length);
          expect(ids(re.slice(0, at))).toEqual(ids(base.slice(0, at)));
          expect(places(re)).toEqual(places(base));
          expect(ids(re.filter(isStudio))).toEqual(ids(base.filter(isStudio)));
          expect(ids(re.filter((g) => !isStudio(g)))).toEqual(ids(retasteOrder(orderFeed(CATALOG, options), at, AIM, { seen: SEEN, isNewPlayer })));
        }
      }
    }
  });
});
