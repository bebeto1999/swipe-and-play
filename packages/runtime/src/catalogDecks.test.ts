import { describe, expect, it } from 'vitest';
import { loadDeck } from './load';
import { record, replay } from './replay';
import { Sim } from './sim';
import { beatThumb, cardsThumb, catalogDeck, catalogDeckJson, catchThumb, chaseThumb, CATALOG_DECK_NAMES, hopThumb, huntThumb, onBeatThumb, type CatalogDeckName } from './test/cards';
import type { SimEvent, SimInput } from './types';

/**
 * v2.0 step 20c (`e2catlg`): the mixed decks made for the catalog (`packages/deck/fixtures/catalog/`), proved as step 18
 * proved its decks: each loads as the player loads it and replays to the tick, a scripted good player wins, an idle one
 * loses, and the twist that makes its kinds one game fires (a count, a mode, a beat or a choice carried from one card into
 * the next).
 */
type Thumb = (sim: Sim, tick: number, queue: (input: SimInput) => void) => void;
const events = <K extends SimEvent['kind']>(list: readonly SimEvent[], kind: K) => list.filter((e): e is Extract<SimEvent, { kind: K }> => e.kind === kind);
const cardsOf = (list: readonly SimEvent[]) => events(list, 'card').map((e) => e.id);
const countsOf = (list: readonly SimEvent[], id: string) => events(list, 'count').filter((e) => e.id === id).map((e) => e.value);

/** Two Pots Trail's throws (stage units back and down from the stone), found by a search over a pull's angle and length. */
export const POT_PULLS = { near: { x: -58, y: 16 }, far: { x: -64, y: 64 } } as const;

/** The good players, a thumb a deck (a fresh one each run: thumbs keep state). */
const GOOD: Readonly<Record<CatalogDeckName, () => Thumb>> = {
  'driving-test': () => cardsThumb({ answer: 'right', run: hopThumb(false) }),
  'pearl-dive': () => cardsThumb({ answer: 'right', run: chaseThumb('pearl') }),
  'snack-shack': () => cardsThumb({ answer: 'right', arena: catchThumb(['berry', 'cookie'], ['fly']) }),
  'candy-parade': () => cardsThumb({ beat: beatThumb(), run: onBeatThumb('march') }),
  'moon-base': () => cardsThumb({ arena: catchThumb(['battery'], ['blob'], true), choices: ['Blink the beacons back', 'Wave goodbye'] }),
  'ogre-gate': () => cardsThumb({ choices: ['Dodge his barrels'], arena: catchThumb(['gem'], ['barrel'], true) }),
  'hatchling-hike': () => cardsThumb({ run: hopThumb(false), arena: huntThumb('egg', 'raptor') }),
  'two-pots': () => cardsThumb({ pulls: { fork: [POT_PULLS.far] }, answer: 'right' }),
};

describe('the catalog’s mixed decks load for play and replay to the tick (step 20c)', () => {
  for (const name of CATALOG_DECK_NAMES) {
    it(`${name} loads as the player loads it and a run of it replays to the tick`, () => {
      expect(loadDeck(catalogDeckJson(name)).id).toBe(`catalog-${name}`);
      const deck = catalogDeck(name);
      const first = record(deck, 2, 60 * 25, GOOD[name]());
      expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
    });
  }
});

describe('the catalog’s mixed decks: a good player wins every card it meets; an idle one loses', () => {
  for (const name of CATALOG_DECK_NAMES) {
    it(`${name}: the good player wins; the idle player loses`, () => {
      const deck = catalogDeck(name);
      const good = record(deck, 1, 60 * 150, GOOD[name]());
      expect(good.result).toMatchObject({ state: 'over', won: true });
      // It plays more than one kind of card on the way.
      const kinds = new Set(cardsOf(good.result.events).map((id) => deck.cards.find((c) => c.id === id)?.kind));
      expect(kinds.size, [...kinds].join()).toBeGreaterThan(1);
      const idle = record(deck, 1, 60 * 150, () => {});
      expect(idle.result).toMatchObject({ state: 'over', won: false });
    });
  }
});

describe('the twists: what one card does carries into the next', () => {
  it('Driving Test: the engine runs through the quiz; each right answer is fuel, so a wrong-answer driver runs dry on the road', () => {
    const deck = catalogDeck('driving-test');
    const fuelAtRoad = (answer: 'right' | 'wrong') => {
      const sim = new Sim(deck);
      sim.start();
      const thumb = cardsThumb({ answer, run: hopThumb(false) });
      for (let t = 1; t <= 60 * 30 && sim.inspect().card === 'theory'; t += 1) {
        thumb(sim, t, (i) => sim.input(i));
        sim.step();
      }
      expect(sim.inspect().card).toBe('road-test');
      return Number(sim.inspect()['count:fuel']);
    };
    const right = fuelAtRoad('right');
    const wrong = fuelAtRoad('wrong');
    expect(right - wrong).toBeGreaterThanOrEqual(25);
    // The fuel drains on both cards (a `timer` count), and the wrong-answer driver loses on the road, not in the quiz.
    const dry = record(deck, 1, 60 * 120, cardsThumb({ answer: 'wrong', run: hopThumb(false) }));
    expect(cardsOf(dry.result.events)).toEqual(['theory', 'road-test']);
    expect(dry.result.won).toBe(false);
    expect(countsOf(dry.result.events, 'fuel').at(-1)).toBe(0);
  });

  it('Pearl Dive: the pearls swum for are the lives the riddles take, so the same answers win with pearls and lose without', () => {
    const deck = catalogDeck('pearl-dive');
    const answers = ['wrong', 'right', 'right', 'right', 'right'] as const;
    const rich = record(deck, 1, 60 * 120, cardsThumb({ answer: answers, run: chaseThumb('pearl') }));
    const poor = record(deck, 1, 60 * 120, cardsThumb({ answer: answers }));
    expect(Math.max(...countsOf(rich.result.events, 'pearls'))).toBeGreaterThanOrEqual(4);
    expect(rich.result).toMatchObject({ state: 'over', won: true });
    expect(cardsOf(poor.result.events)).toEqual(['dive', 'riddles']);
    expect(poor.result.won).toBe(false);
    // The deeper, the darker: dim, then dark, on the dive.
    const sim = new Sim(deck);
    sim.start();
    const seen = new Set<string>();
    for (let t = 0; t < 60 * 12; t += 1) {
      sim.step();
      seen.add(String(sim.darkness()));
    }
    expect([...seen]).toEqual(expect.arrayContaining(['none', 'dim', 'dark']));
  });

  it('Snack Shack: four right orders grow the chef giant for the rush, where the big chef wins and the small one runs out of time', () => {
    const deck = catalogDeck('snack-shack');
    const rush = (answer: readonly ('right' | 'wrong')[]) => {
      const sim = new Sim(deck);
      sim.start();
      const thumb = cardsThumb({ answer, arena: catchThumb(['berry', 'cookie'], ['fly']) });
      for (let t = 1; t <= 60 * 30 && sim.inspect().card !== 'rush'; t += 1) {
        thumb(sim, t, (i) => sim.input(i));
        sim.step();
      }
      return sim.hero()!.w;
    };
    expect(rush(['right', 'right', 'right', 'right', 'right'])).toBe(96);
    expect(rush(['right', 'wrong', 'right', 'wrong', 'right'])).toBe(40);
    const big = record(deck, 1, 60 * 120, GOOD['snack-shack']());
    const small = record(deck, 1, 60 * 120, cardsThumb({ answer: ['right', 'wrong', 'right', 'wrong', 'right'], arena: catchThumb(['berry', 'cookie'], ['fly']) }));
    expect(big.result.won).toBe(true);
    expect(cardsOf(small.result.events)).toEqual(['orders', 'rush']);
    expect(small.result.won).toBe(false);
  });

  it('Candy Parade: the parade’s cupcakes are laid on the march the drum taught: hops on that beat clear them, the same hops late do not', () => {
    const deck = catalogDeck('candy-parade');
    expect(deck.cards.map((c) => (c.kind === 'beat' ? c.beat : c.spawners?.[0]?.beat))).toEqual(['march', 'march']);
    const late = record(deck, 1, 60 * 120, cardsThumb({ beat: beatThumb(), run: onBeatThumb('march', 300) }));
    expect(cardsOf(late.result.events)).toEqual(['drum', 'parade']);
    expect(late.result.won).toBe(false);
    // A missed note on the drum costs a life the parade needs.
    const sloppy = record(deck, 1, 60 * 120, cardsThumb({ beat: beatThumb(0, 4), run: onBeatThumb('march') }));
    expect(countsOf(sloppy.result.events, 'lives')[0]).toBe(2);
    expect(sloppy.result.won).toBe(false);
  });

  it('Moon Base Lights: every three batteries light a beacon and lift the dark; the choice at the saucer is the ending', () => {
    const deck = catalogDeck('moon-base');
    const good = record(deck, 1, 60 * 120, GOOD['moon-base']());
    const lights = events(good.result.events, 'light').filter((e) => e.lit).map((e) => e.thing);
    expect(lights).toEqual(expect.arrayContaining(['beacon-a', 'beacon-b', 'beacon-c']));
    const sim = new Sim(deck);
    sim.start();
    sim.step();
    expect(sim.darkness()).toBe('black');
    expect(sim.litLights().map((l) => l.thing)).not.toContain('beacon-a');
    const hide = record(deck, 1, 60 * 120, cardsThumb({ arena: catchThumb(['battery'], ['blob'], true), choices: ['Hide in the dome'] }));
    expect(cardsOf(hide.result.events)).toEqual(['dark-base', 'visitor']);
    expect(hide.result.won).toBe(false);
  });

  it('The Ogre’s Gate: the story picks the game: the barrels (Arena), the riddles (Ask) or the wall (Run), each to the throne room', () => {
    const deck = catalogDeck('ogre-gate');
    const ways = {
      barrels: GOOD['ogre-gate'](),
      riddles: cardsThumb({ choices: ['Answer his riddles'], answer: 'right' }),
      'wall-top': cardsThumb({ choices: ['Sneak along the wall'], run: hopThumb(false) }),
    };
    for (const [card, thumb] of Object.entries(ways)) {
      const { result } = record(deck, 1, 60 * 120, thumb);
      expect(cardsOf(result.events)).toEqual(['gate', card, 'throne']);
      expect(result.won).toBe(true);
    }
    // The barrels smash on the cobbles.
    const { result } = record(deck, 1, 60 * 30, GOOD['ogre-gate']());
    expect(events(result.events, 'moment').length).toBeGreaterThan(0);
    const wrong = record(deck, 1, 60 * 60, cardsThumb({ choices: ['Answer his riddles'], answer: 'wrong' }));
    expect(cardsOf(wrong.result.events)).toEqual(['gate', 'riddles']);
    expect(wrong.result.won).toBe(false);
  });

  it('Hatchling Hike: out of the rumble into the valley, and every egg found follows the baby dino', () => {
    const deck = catalogDeck('hatchling-hike');
    const sim = new Sim(deck);
    sim.start();
    const thumb = GOOD['hatchling-hike']();
    for (let t = 1; t <= 60 * 60 && Number(sim.inspect()['count:eggs'] ?? 0) < 2 && sim.state === 'playing'; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
    }
    expect(sim.inspect().card).toBe('valley');
    const following = sim.bodies.filter((b) => !b.removed && b.thing === 'egg' && b.move?.does === 'with-you');
    expect(following.length).toBe(2);
    const dino = sim.hero()!;
    const gaps = following.map((e) => Math.round(e.x - dino.x));
    for (let t = 0; t < 30; t += 1) {
      thumb(sim, sim.tick + 1, (i) => sim.input(i));
      sim.step();
    }
    expect(following.map((e) => Math.round(e.x - dino.x))).toEqual(gaps);
  });

  it('Two Pots Trail: the throw picks the path: the near pot the long dunes (Run), the far pot the cactus shortcut (Ask)', () => {
    const deck = catalogDeck('two-pots');
    const dunes = record(deck, 1, 60 * 120, cardsThumb({ pulls: { fork: [POT_PULLS.near] }, run: hopThumb(false) }));
    expect(cardsOf(dunes.result.events)).toEqual(['fork', 'dunes', 'oasis']);
    expect(dunes.result.won).toBe(true);
    const shortcut = record(deck, 1, 60 * 120, GOOD['two-pots']());
    expect(cardsOf(shortcut.result.events)).toEqual(['fork', 'shortcut', 'oasis']);
    expect(shortcut.result.won).toBe(true);
    // Three throws into neither pot lose the fork.
    const short = { x: -20, y: 35 };
    const miss = record(deck, 1, 60 * 60, cardsThumb({ pulls: { fork: [short, short, short] } }));
    expect(cardsOf(miss.result.events)).toEqual(['fork']);
    expect(miss.result.won).toBe(false);
  });
});
