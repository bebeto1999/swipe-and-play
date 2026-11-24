import { randomDeck, type Thing } from '@sap/deck';
import { CAPS } from '@sap/deck/vocabulary';
import { describe, expect, it } from 'vitest';
import { DeckLoadError, loadDeck } from './load';
import { Sim } from './sim';
import { FIXTURE_NAMES, body, deck, fixture, run, started } from './test/decks';

const BEE: Thing = { id: 'bee', name: 'Bee', look: { art: 'pack:enemy-1', size: 'small' }, body: { is: 'floats' } };
const LAMP: Thing = { id: 'lamp', name: 'Lamp', look: { art: 'pack:prop-2', size: 'small' }, body: { is: 'ghost' } };

describe('the caps at load', () => {
  const raw = (over: Record<string, unknown>) => ({ ...JSON.parse(JSON.stringify(fixture('run-hop'))), ...over });
  it('loads every fixture and refuses a value that is not a deck', () => {
    for (const name of FIXTURE_NAMES) expect(loadDeck(JSON.parse(JSON.stringify(fixture(name)))).id).toBe(`fixture-${name}`);
    expect(() => loadDeck({ template: 'runner' })).toThrow(DeckLoadError);
    expect(() => loadDeck('not json')).toThrow(DeckLoadError);
  });
  it('refuses more than 60 things on a card, 8 cards, 12 moments, 8 lights, with the cap in the message', () => {
    const base = fixture('run-hop');
    const card = base.cards[0] as (typeof base.cards)[0];
    const many = raw({ cards: [{ ...card, put: Array.from({ length: 61 }, () => ({ of: 'coin', x: 10, y: 10 })) }] });
    expect(() => loadDeck(many)).toThrow(/60/);
    const cards = raw({ cards: Array.from({ length: 9 }, (_, i) => ({ ...card, id: `c${i}` })) });
    expect(() => loadDeck(cards)).toThrow(/8 cards/);
    const moments = raw({ cards: [{ ...card, moments: Array.from({ length: 13 }, () => ({ when: { on: 'start' }, then: { do: 'win' } })) }] });
    expect(() => loadDeck(moments)).toThrow(/12/);
    const lights = raw({ cards: [{ ...card, lights: [{ thing: 'coin', kind: 'glow' }, { thing: 'block', kind: 'glow' }, { thing: 'ground', kind: 'glow' }, { thing: 'frog', kind: 'glow' }] }] });
    // 4 coins + 3 blocks + 3 grounds + 1 frog = 11 lit copies.
    expect(() => loadDeck(lights)).toThrow(/8/);
    const tier = raw({ tier: 'studio' });
    expect(() => loadDeck(tier, { tier: 'free' })).toThrow(DeckLoadError);
    expect(CAPS.free.onScreen).toBe(60);
  });
  it('the error carries the issues by path', () => {
    try {
      loadDeck(raw({ cards: [] }), { url: '/dev/decks/x.json' });
      throw new Error('loaded');
    } catch (error) {
      expect(error).toBeInstanceOf(DeckLoadError);
      const e = error as DeckLoadError;
      expect(e.url).toBe('/dev/decks/x.json');
      expect(e.issues[0]?.path).toBe('cards');
    }
  });
});

describe('the caps at run time', () => {
  it('a spawner stops at its cap, and at 60 things on the card it waits', () => {
    const capped = started(deck({ things: [BEE], card: { spawners: [{ id: 'bees', thing: 'bee', from: 'top', rhythm: 'nonstop', cap: 5 }] } }));
    run(capped, 60 * 6);
    expect(capped.bodies.filter((b) => b.thing === 'bee' && !b.removed)).toHaveLength(5);
    const full = started(deck({ things: [BEE], dials: { gravity: 'none' }, card: { spawners: [{ id: 'bees', thing: 'bee', from: 'top', rhythm: 'nonstop', cap: 60 }, { id: 'more', thing: 'bee', from: 'bottom', rhythm: 'nonstop', cap: 60 }] } }));
    run(full, 60 * 30);
    expect(full.bodies.filter((b) => !b.removed)).toHaveLength(CAPS.free.onScreen);
    // A spawn effect past the cap waits too.
    const made = full.spawnAt('bee', 'top', null);
    expect(made).toBeNull();
  });
  it('a recorded beat spawns on its taps; a rhythm word keeps its period', () => {
    const beat = started(deck({ things: [BEE], dials: { gravity: 'none' }, beats: [{ id: 'b', taps: [{ t: 500 }, { t: 1000 }, { t: 1500 }] }], card: { spawners: [{ id: 'bees', thing: 'bee', from: 'top', beat: 'b', cap: 10 }] } }));
    run(beat, 29);
    expect(beat.inspect().spawned).toBe(0);
    run(beat, 2);
    expect(beat.inspect().spawned).toBe(1);
    run(beat, 60);
    expect(beat.inspect().spawned).toBe(3);
    const often = started(deck({ things: [BEE], dials: { gravity: 'none' }, card: { spawners: [{ id: 'bees', thing: 'bee', from: 'right', rhythm: 'often', cap: 10 }] } }));
    run(often, 60 * 3 + 2);
    expect(often.inspect().spawned).toBe(3);
  });
  it('spawned copies come from the named side, within the screen', () => {
    const sim = started(deck({ things: [BEE], dials: { gravity: 'none' }, card: { spawners: [{ id: 'bees', thing: 'bee', from: 'anywhere', rhythm: 'nonstop', cap: 8 }] } }));
    run(sim, 60 * 4);
    for (const b of sim.bodies.filter((x) => x.thing === 'bee')) {
      expect(b.x).toBeGreaterThan(0);
      expect(b.x).toBeLessThan(360);
    }
  });
  it('the dimmest lights beyond eight are dropped from the lit count, kept in the model', () => {
    const put = [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }, ...Array.from({ length: 7 }, (_, i) => ({ of: 'lamp', x: 20 + i * 40, y: 100 }))];
    const d = deck({ things: [LAMP], card: { put, lights: [{ thing: 'lamp', kind: 'glow', reach: 'near' }, { thing: 'hero', kind: 'glow', reach: 'far' }] } });
    const sim = started(d);
    expect(sim.litLights()).toHaveLength(8);
    expect(sim.litLights().find((l) => l.thing === 'hero')).toBeDefined();
    // Nine copies carried one; one near lamp is the dropped one.
    expect(sim.litLights().filter((l) => l.thing === 'lamp')).toHaveLength(7);
    expect(body(sim, 'lamp')?.lit).toBe(true);
  });
});

describe('random decks', () => {
  it('500 randomDeck seeds load and play 60 ticks without a throw', () => {
    let over = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const d = randomDeck(seed);
      const sim = new Sim(loadDeck(d), { seed });
      sim.start();
      for (let i = 0; i < 60; i += 1) sim.step();
      sim.hash();
      sim.snapshot();
      sim.inspect();
      if (sim.state === 'over') over += 1;
    }
    expect(over).toBeLessThan(500);
  }, 120_000);
  it('the mixed fixture loads and plays through its first card', () => {
    const sim = started(fixture('mixed-frog'));
    run(sim, 60 * 5);
    expect(['playing', 'over']).toContain(sim.state);
    expect(sim.inspect().cards).toBeGreaterThanOrEqual(1);
  });
});
