import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOVE_BODY_PAIRS, TRAY_STICKERS, TRAY_WORDS, VERB_BODY_PAIRS, describeIssues, randomThingDeck, swapControl, validateDeck, type Deck } from '@sap/deck';
import { TRAYS } from '@sap/deck/vocabulary';
import { describe, expect, it } from 'vitest';
import { loadDeck } from './load';
import { record, replay } from './replay';
import type { Sim } from './sim';
import { STICKER_RULES, TRAY_RULES } from './stickers';
import { checked, drag, heroOf, hold, run, started, tap, tilt } from './test/decks';
import type { SimInput } from './types';

/**
 * v2.0 step 11 (`crvarnt`): things and stickers as the creator's closed vocabulary, proved on the runtime. Every word of
 * the six trays has a behaviour here and a feel word in `@sap/deck/trays`; every thing the trays allow (the harness draws
 * them, `randomThingDeck`) loads, plays three seconds under a thumb that uses every gesture, and replays to the tick; and
 * the box's promise: the Run fixture's hero with its Tap → Jump swapped for Drag sideways → Aim is a slingshot.
 */

describe('every tray word has a runtime behaviour', () => {
  it('each list of the six trays has its table in stickers.ts, a row for every word, and each word a feel word', () => {
    for (const tray of TRAYS) {
      const rules = TRAY_RULES[tray] as Readonly<Record<string, Readonly<Record<string, unknown>>>>;
      expect(Object.keys(rules).sort(), tray).toEqual(TRAY_WORDS[tray].map((p) => p.part).sort());
      for (const part of TRAY_WORDS[tray]) {
        // (A touch's effects are the moments' list but `spawner`, which only a moment on a card runs: its row is there too.)
        for (const word of part.words) {
          expect(rules[part.part]?.[word], `${tray}.${part.part}.${word} has a runtime row`).toBeDefined();
          expect(part.feel[word]?.label, `${tray}.${part.part}.${word} has a feel word`).toMatch(/^\S/);
        }
        if (part.part !== 'then') expect(Object.keys(rules[part.part] ?? {}).sort(), `${tray}.${part.part}`).toEqual([...part.words].sort());
      }
      // The switches and references (a mirrored look, segments, a lit picture, breaks, drops, a traced ground, a path, the other thing).
      expect(Object.keys(STICKER_RULES[tray]).sort(), `${tray} stickers`).toEqual(Object.keys(TRAY_STICKERS[tray]).sort());
    }
  });
});

/** A thumb that uses every gesture of the input rule in three seconds (never a vertical one: none exists to send). */
const THUMB: Readonly<Record<number, SimInput[]>> = {
  10: [tap()],
  30: [hold('start')],
  60: [{ kind: 'hold', phase: 'end', x: 180, y: 400, ms: 500 }],
  80: [drag('start', 0, 400)],
  84: [drag('move', -40, 420)],
  88: [drag('move', -80, 450)],
  92: [drag('end', -80, 450)],
  110: [tilt(0.6)],
  140: [tilt(-0.4)],
  150: [tap(100, 300)],
};
const thumb = (_sim: Sim, tick: number, queue: (input: SimInput) => void) => {
  for (const input of THUMB[tick] ?? []) queue(input);
};

describe('every thing the trays allow plays (the harness)', () => {
  // Five times the longest pairwise schedule (the (verb, body) pairs), so every allowed pair comes up five times.
  const SEEDS = VERB_BODY_PAIRS.length * 5;
  it(`${SEEDS} drawn things validate, load, play three seconds under every gesture without a throw, and replay to the tick`, () => {
    let verbs = 0;
    for (let seed = 0; seed < SEEDS; seed += 1) {
      const deck = randomThingDeck(seed);
      const v = validateDeck(deck);
      expect(v.ok, `seed ${seed}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
      const loaded = loadDeck(JSON.parse(JSON.stringify(deck)));
      const { replay: run3s, result } = record(loaded, deck.seed ?? 0, 180, thumb);
      expect(result.hashes.length, `seed ${seed}`).toBeGreaterThan(0);
      if (result.events.some((e) => e.kind === 'verb')) verbs += 1;
      // Every fourth seed replays from its log: the same hash after every tick.
      if (seed % 4 === 0) expect(replay(loaded, run3s).hashes, `seed ${seed}`).toEqual(result.hashes);
    }
    // The thumb reaches the drawn heroes: nearly every one does something it was given (304 of 320 when written, every run
    // the full three seconds; the rest are grabs with nothing to carry, jumps in the air, or a card that keeps crashing and
    // starting again under the thumb).
    expect(verbs).toBeGreaterThan(SEEDS * 0.85);
  }, 180_000);

  it('the schedule is pairwise over the trays: every (verb, body) and (move, body) pair the trays allow is drawn', () => {
    const verbBody = new Set<string>();
    const moveBody = new Set<string>();
    const SEEDS = Math.max(VERB_BODY_PAIRS.length, MOVE_BODY_PAIRS.length);
    for (let seed = 0; seed < SEEDS; seed += 1) {
      const deck = randomThingDeck(seed);
      for (const t of deck.things) {
        for (const c of t.control ?? []) verbBody.add(`${c.does}:${t.body.is}`);
        if (t.moves) moveBody.add(`${t.moves.does}:${t.body.is}`);
      }
    }
    for (const [verb, body] of VERB_BODY_PAIRS) expect(verbBody.has(`${verb}:${body}`), `${verb} on ${body}`).toBe(true);
    for (const [move, body] of MOVE_BODY_PAIRS) if (move !== 'none') expect(moveBody.has(`${move}:${body}`), `${move} on ${body}`).toBe(true);
  });
});

describe('a Control swap turns the runner into a slingshot (the box’s promise)', () => {
  const SWAP = join(__dirname, '..', '..', 'deck', 'fixtures', 'swap');
  const fixture = (name: string): Deck => checked(JSON.parse(readFileSync(join(SWAP, `${name}.json`), 'utf8')));
  const runner = fixture('frog-runner');
  const sling = fixture('frog-sling');

  it('the runner: a Run card, the frog on the meadow, a tap jumps', () => {
    const sim = started(runner);
    run(sim, 40);
    expect(sim.inspect()).toMatchObject({ cardKind: 'run', jumps: 0, launches: 0 });
    const y = heroOf(sim).y;
    run(sim, 10, { [sim.tick + 1]: tap() });
    expect(sim.inspect().jumps).toBe(1);
    expect(heroOf(sim).y).toBeLessThan(y - 20);
  });

  it('the same frog with Drag sideways → Aim: the swap’s deck is the fixture, an Aim card where the frog is the shot', () => {
    const swapped = swapControl(runner, 'frog', 'tap', { on: 'hdrag', does: 'aim' });
    expect({ ...swapped, id: sling.id }).toEqual(sling);
    expect(validateDeck(swapped).ok).toBe(true);
    const sim = started(sling);
    run(sim, 40);
    expect(sim.inspect()).toMatchObject({ cardKind: 'aim', shots: 3, launches: 0, inFlight: false });
    // A tap is no jump now (no tap control): nothing happens.
    run(sim, 10, { [sim.tick + 1]: tap() });
    expect(sim.inspect()).toMatchObject({ jumps: 0, launches: 0 });
  });

  it('a sideways pull back and down holds the frog back; letting go launches it: it flies up and away, lands, and the next shot loads', () => {
    const sim = started(sling);
    run(sim, 40);
    const rest = { x: heroOf(sim).x, y: heroOf(sim).y };
    const at = sim.tick + 1;
    run(sim, 3, { [at]: drag('start', 0, 500), [at + 1]: drag('move', -80, 590) });
    // Held back along the pull (the shot stays on the screen and above the ground strip).
    expect(heroOf(sim).x).toBeLessThan(rest.x - 40);
    run(sim, 1, { [sim.tick + 1]: drag('end', -80, 590) });
    expect(sim.inspect()).toMatchObject({ launches: 1, inFlight: true });
    let top = rest.y;
    let far = rest.x;
    for (let t = 0; t < 60; t += 1) {
      run(sim, 1);
      top = Math.min(top, heroOf(sim).y);
      far = Math.max(far, heroOf(sim).x);
    }
    expect(rest.y - top).toBeGreaterThan(40);
    expect(far - rest.x).toBeGreaterThan(100);
    // The shot ends at rest (or off the world) and the frog is loaded again: two shots left.
    run(sim, 60 * 7);
    expect(sim.inspect()).toMatchObject({ shots: 2, inFlight: false });
    expect(Math.abs(heroOf(sim).x - rest.x)).toBeLessThan(1);
  });

  it('the slingshot replays to the tick, and the swap goes back: Tap → Jump makes the Aim card a Run card again', () => {
    const pull = (_sim: Sim, tick: number, queue: (input: SimInput) => void) => {
      if (tick === 41) queue(drag('start', 0, 500));
      if (tick === 42) queue(drag('move', -80, 590));
      if (tick === 43) queue(drag('end', -80, 590));
    };
    const { replay: shot, result } = record(sling, 7, 300, pull);
    expect(result.events.filter((e) => e.kind === 'verb')).toHaveLength(1);
    expect(replay(sling, shot).hashes).toEqual(result.hashes);
    const back = swapControl(sling, 'frog', 'hdrag', { on: 'tap', does: 'jump' });
    expect(back.cards[0]?.kind).toBe('run');
    expect(validateDeck(back).ok).toBe(true);
    expect(back.things[0]?.control).toEqual(runner.things[0]?.control);
    const sim = started(back);
    run(sim, 40);
    run(sim, 10, { [sim.tick + 1]: tap() });
    expect(sim.inspect()).toMatchObject({ cardKind: 'run', jumps: 1 });
  });
});
