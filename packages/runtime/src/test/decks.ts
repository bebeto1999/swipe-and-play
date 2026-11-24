import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeIssues, validateDeck, type Card, type Deck, type Thing } from '@sap/deck';
import { Sim } from '../sim';
import type { SimInput } from '../types';

/** The deck fixtures as JSON (`packages/deck/fixtures/<name>.json`); a path, not a URL, so the jsdom files read them too. */
const FIXTURES = `${join(__dirname, '..', '..', '..', 'deck', 'fixtures')}/`;
export const FIXTURE_NAMES = ['run-hop', 'arena-swarm', 'aim-knock', 'beat-tap', 'ask-jump', 'tell-fork', 'dress-frog', 'mixed-frog'] as const;
/** Step 5's lit fixture: not in the v2 golden (golden.json keeps step 4's eight), proved by its own tests. */
export const LIT_FIXTURES = ['glow-night'] as const;
export function fixture(name: (typeof FIXTURE_NAMES)[number] | (typeof LIT_FIXTURES)[number]): Deck {
  return checked(JSON.parse(readFileSync(`${FIXTURES}${name}.json`, 'utf8')));
}

/** A value through `validateDeck`: the tests only ever play decks the checker accepts. */
export function checked(json: unknown): Deck {
  const v = validateDeck(json);
  if (!v.ok) throw new Error(describeIssues(v.issues));
  return v.deck;
}

export const GROUND: Thing = { id: 'ground', name: 'Ground', look: { art: 'pack:tile', size: 'huge' }, body: { is: 'still', shape: 'box' } };

/** A small valid deck: a hero on a ground, one card; `things` and `card` extend it. */
export function deck(options: { hero?: Partial<Thing>; things?: Thing[]; card?: Partial<Card>; cards?: Card[]; counts?: Deck['counts']; dials?: Deck['dials']; seed?: number; paths?: Deck['paths']; beats?: Deck['beats'] } = {}): Deck {
  const hero: Thing = { id: 'hero', name: 'Hero', look: { art: 'pack:hero' }, body: { is: 'falls' }, control: [{ on: 'tap', does: 'jump' }], ...options.hero };
  const base = { id: 'arena', kind: 'arena' as const, put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], goal: { kind: 'survive' as const, seconds: 300 } };
  const cards = options.cards ?? [{ ...base, ...options.card } as Card];
  return checked({
    v: 2,
    id: 'test-deck',
    title: 'Test',
    creator: 'test',
    tags: ['chill'],
    length: 'short',
    seed: options.seed ?? 1,
    pack: 'test',
    dials: options.dials,
    counts: options.counts ?? [{ id: 'score', label: 'Score', start: 0, role: 'score' }],
    things: [hero, GROUND, ...(options.things ?? [])],
    paths: options.paths,
    beats: options.beats,
    cards,
  });
}

/** A started simulation. */
export function started(d: Deck, seed?: number): Sim {
  const sim = new Sim(d, seed === undefined ? {} : { seed });
  sim.start();
  return sim;
}

/** Runs `n` ticks, queueing `inputs[tick]` when given. */
export function run(sim: Sim, n: number, inputs: Record<number, SimInput | SimInput[]> = {}): void {
  for (let i = 1; i <= n; i += 1) {
    const at = inputs[sim.tick + 1];
    if (at) for (const e of Array.isArray(at) ? at : [at]) sim.input(e);
    sim.step();
  }
}

export const tap = (x = 180, y = 400): SimInput => ({ kind: 'tap', x, y });
export const hold = (phase: 'start' | 'end'): SimInput => ({ kind: 'hold', phase, x: 180, y: 400, ms: phase === 'end' ? 500 : 0 });
export const drag = (phase: 'start' | 'move' | 'end', total: number, y = 400): SimInput => ({ kind: 'hdrag', phase, x: 180 + total, y, dx: 0, total });
export const tilt = (x: number): SimInput => ({ kind: 'tilt', x, y: 0 });

export const body = (sim: Sim, thing: string) => sim.bodies.find((b) => b.thing === thing && !b.removed) ?? null;
export const heroOf = (sim: Sim) => {
  const h = sim.hero();
  if (!h) throw new Error('no hero');
  return h;
};
