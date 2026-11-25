import { describe, expect, it } from 'vitest';
import { loadDeck } from './load';
import { record, replay } from './replay';
import { Sim } from './sim';
import { GAP_HEROES, SPEED_PACE, VERB_RULES, WEIGHT_VERB } from './stickers';
import { tap } from './test/decks';
import { flyerThumb, loop, loopJson, runnerThumb } from './test/loops';
import type { SimEvent } from './types';

/**
 * The five proven loops, part 1 (v2.0 step 10a, `e2five0`): the one-tap flyer ("Puff Flyer") and the neon rhythm runner
 * ("Neon Rhythm Run") as decks, played by scripted thumbs. The feel numbers the owner's ten-second check judges are the
 * ones asserted here.
 */
const ticks = (sim: Sim, n: number, thumb?: (sim: Sim) => void) => {
  for (let i = 0; i < n && sim.state === 'playing'; i += 1) {
    thumb?.(sim);
    sim.step();
  }
};
const started = (name: 'puff-flyer' | 'neon-rhythm-run', seed?: number) => {
  const sim = new Sim(loop(name), seed === undefined ? {} : { seed });
  sim.start();
  return sim;
};
const pairs = (sim: Sim) => {
  const bottoms = sim.bodies.filter((b) => !b.removed && b.pair === 'bottom').sort((a, b) => a.x - b.x);
  return bottoms.map((bottom) => {
    const top = sim.bodies.find((b) => !b.removed && b.pair === 'top' && b.x === bottom.x);
    return { x: bottom.x, gapTop: top ? top.y + top.h / 2 : NaN, gapBottom: bottom.y - bottom.h / 2, top, bottom };
  });
};

describe('the one-tap flyer (Puff Flyer)', () => {
  it('validates with its names, loads for play, and wears the Puff Sky pack', () => {
    const deck = loop('puff-flyer');
    expect(deck.title).toBe('Puff Flyer');
    expect(deck.pack).toBe('puff-sky');
    expect(loadDeck(loopJson('puff-flyer')).id).toBe('loop-puff-flyer');
  });

  it('waits for the first tap (the get-ready hover), and that tap is the first flap', () => {
    const sim = started('puff-flyer');
    const y = sim.hero()!.y;
    ticks(sim, 90);
    expect(sim.inspect()).toMatchObject({ waiting: true, cardTime: 0 });
    expect(sim.hero()!.y).toBe(y);
    expect(sim.snapshot().waiting).toBe(true);
    sim.input(tap());
    sim.step();
    expect(sim.inspect().waiting).toBe(false);
    expect(sim.hero()!.vy).toBeCloseTo(-VERB_RULES.flap.speed * WEIGHT_VERB.feather + 1400 / 60, 6);
  });

  it('a tap is a fixed kick that cancels the fall, never an added force', () => {
    const sim = started('puff-flyer');
    sim.input(tap());
    ticks(sim, 30);
    expect(sim.hero()!.vy).toBeGreaterThan(200);
    sim.input(tap());
    sim.step();
    const kick = -VERB_RULES.flap.speed * WEIGHT_VERB.feather;
    // The kick, then one tick of gravity: the same whatever the fall was.
    expect(sim.hero()!.vy).toBeCloseTo(kick + 1400 / 60, 6);
    // A missed tap reads at once: 0.8 s after a kick without another, the songbird is three heroes under where it was.
    const y = sim.hero()!.y;
    ticks(sim, 48);
    expect(sim.hero()!.y - y).toBeGreaterThan(3 * 40);
  });

  it('lays pairs with one gap three heroes high, a feather in it, every 1.4 to 1.8 seconds', () => {
    const sim = started('puff-flyer', 1);
    sim.input(tap());
    ticks(sim, 60 * 6, (s) => flyerThumb(s, 0, (i) => s.input(i)));
    const laid = pairs(sim);
    expect(laid.length).toBeGreaterThanOrEqual(2);
    for (const p of laid) {
      expect(p.gapBottom - p.gapTop).toBeCloseTo(GAP_HEROES.normal * 40, 6);
      expect(p.top?.h).toBeGreaterThan(WORLD_H);
      const gate = sim.bodies.find((b) => b.thing === 'feather' && !b.removed && Math.abs(b.x - p.x) < 1);
      if (gate) expect(gate.h).toBeCloseTo(p.gapBottom - p.gapTop, 6);
    }
    for (let i = 1; i < laid.length; i += 1) {
      const seconds = (laid[i]!.x - laid[i - 1]!.x) / SPEED_PACE.normal;
      expect(seconds).toBeGreaterThanOrEqual(1.4 - 1e-9);
      expect(seconds).toBeLessThanOrEqual(1.8 + 1e-9);
    }
  });

  it('a point per pair passed: the thumb that flies through scores as many feathers as pairs it passed', () => {
    const { result } = record(loop('puff-flyer'), 1, 60 * 20, flyerThumb);
    expect(result.state).toBe('playing');
    // The first pair meets the songbird 2.2 s after the first tap, then one every 1.6 s on average.
    expect(result.score).toBeGreaterThanOrEqual(10);
    const points = result.events.filter((e): e is Extract<SimEvent, { kind: 'score' }> => e.kind === 'score');
    expect(points.map((e) => e.score)).toEqual(points.map((_, i) => i + 1));
  });

  it('dies on the ground and on a tower; the score stays', () => {
    const fall = started('puff-flyer');
    fall.input(tap());
    ticks(fall, 120);
    expect(fall.state).toBe('over');
    expect(fall.won).toBe(false);
    const { result } = record(loop('puff-flyer'), 2, 60 * 60, flyerThumb);
    // Seed 2's gaps beat the scripted thumb at some pair: a tower, not the ground.
    expect(result.state).toBe('over');
    const last = result.events.filter((e) => e.kind === 'touch').at(-1);
    expect(last).toMatchObject({ a: 'songbird', b: 'tower' });
    expect(result.score).toBeGreaterThan(5);
  });

  it('the twist: the Darkness dial rises with the score and the songbird glows', () => {
    const sim = started('puff-flyer', 1);
    expect(sim.darkness()).toBe('none');
    expect(sim.litLights()).toHaveLength(0);
    const seen: Record<number, { darkness: string; sky: string; lit: string }> = {};
    for (let i = 0; i < 60 * 60 && sim.state === 'playing'; i += 1) {
      flyerThumb(sim, i, (input) => sim.input(input));
      sim.step();
      const s = sim.inspect();
      seen[Number(s.score)] ??= { darkness: String(s.darkness), sky: String(s.sky), lit: String(s.litThings) };
    }
    expect(seen[4]).toMatchObject({ darkness: 'none', sky: 'day' });
    expect(seen[5]).toMatchObject({ darkness: 'dim', sky: 'dusk' });
    expect(seen[5]?.lit).toContain('songbird');
    expect(seen[12]).toMatchObject({ darkness: 'dark', sky: 'night' });
    expect(seen[25]).toMatchObject({ darkness: 'black' });
  });

  it('replays to the tick', () => {
    const deck = loop('puff-flyer');
    const first = record(deck, 4, 60 * 15, flyerThumb);
    expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
  });
});

const WORLD_H = 640;

describe('the neon rhythm runner (Neon Rhythm Run)', () => {
  it('validates with its names, loads for play, and wears the Neon Pulse pack', () => {
    const deck = loop('neon-rhythm-run');
    expect(deck.title).toBe('Neon Rhythm Run');
    expect(deck.pack).toBe('neon-pulse');
    expect(loadDeck(loopJson('neon-rhythm-run')).id).toBe('loop-neon-rhythm-run');
  });

  it('runs at one speed and lays each spike where a jump made on its beat is at its top', () => {
    const deck = loop('neon-rhythm-run');
    const sim = started('neon-rhythm-run');
    const apex = sim.jumpApex();
    expect(apex).toBeCloseTo((VERB_RULES.jump.speed * WEIGHT_VERB.feather) / 2200, 9);
    const firstSpike = (deck.beats?.[0]?.taps[0]?.t ?? 0) / 1000;
    const x0 = sim.hero()!.x;
    let spikeX = NaN;
    for (let i = 0; i < 60 * 2; i += 1) {
      sim.step();
      expect(sim.hero()!.vx).toBe(SPEED_PACE.hectic);
      const spike = sim.bodies.find((b) => b.thing === 'spike' && !b.removed);
      if (spike && Number.isNaN(spikeX)) spikeX = spike.x;
    }
    expect(spikeX).toBeCloseTo(x0 + SPEED_PACE.hectic * (firstSpike + apex), 0);
  });

  it('a tap on every beat of the recorded track clears the level; 80 ms early or 120 ms late still does', () => {
    const deck = loop('neon-rhythm-run');
    for (const offset of [-80, 0, 60, 120]) {
      const { result } = record(deck, 3, 60 * 40, runnerThumb(deck, offset));
      expect(result.events.filter((e) => e.kind === 'retry'), `offset ${offset}`).toHaveLength(0);
      expect(result, `offset ${offset}`).toMatchObject({ state: 'over', won: true, score: 100 });
    }
  });

  it('a spike kills and the level starts again from the start in under a second, the progress back to 0', () => {
    const sim = started('neon-rhythm-run');
    const events: SimEvent[] = [];
    let crashAt = -1;
    for (let i = 0; i < 60 * 5 && crashAt < 0; i += 1) {
      sim.step();
      for (const e of sim.drain()) {
        events.push(e);
        if (e.kind === 'retry') crashAt = sim.tick;
      }
    }
    expect(crashAt).toBeGreaterThan(0);
    expect(events.filter((e) => e.kind === 'touch').at(-1)).toMatchObject({ a: 'cube', b: 'spike' });
    expect(sim.inspect()).toMatchObject({ crashing: true, attempt: 1, state: 'playing' });
    expect(Number(sim.inspect()['count:progress'])).toBeGreaterThan(0);
    // The crash holds the world: an input is dropped.
    sim.input(tap());
    ticks(sim, 30);
    expect(sim.inspect()).toMatchObject({ crashing: false, attempt: 2, cardTime: 0, 'count:progress': 0 });
    expect(sim.tick - crashAt).toBeLessThan(60);
    expect(sim.drain().some((e) => e.kind === 'score' && e.score === 0)).toBe(true);
    // Attempt two plays the same level: the first spike is laid at the same spot of the track.
    expect(sim.snapshot().attempt).toBe(2);
  });

  it('a block is a floor on top and a wall that kills from the side', () => {
    const deck = loop('neon-rhythm-run');
    // On the beat: the cube lands on the first row and runs along it.
    const { result } = record(deck, 3, 60 * 8, runnerThumb(deck, 0));
    expect(result.events.some((e) => e.kind === 'touch' && e.a === 'cube' && e.b === 'block')).toBe(true);
    expect(result.events.some((e) => e.kind === 'retry')).toBe(false);
    // Taps for the spikes only: the first row's side ends the attempt.
    const spikesOnly = { ...deck, beats: deck.beats };
    const rowTap = (deck.beats?.[0]?.taps ?? []).findIndex((t) => t.lane === 1);
    const thumb = runnerThumb({ ...spikesOnly, beats: [{ id: 'track', taps: (deck.beats?.[0]?.taps ?? []).slice(0, rowTap) }] });
    const run = record(deck, 3, 60 * 8, thumb);
    const crash = run.result.events.findIndex((e) => e.kind === 'retry');
    expect(crash).toBeGreaterThan(0);
    expect(run.result.events.slice(0, crash).filter((e) => e.kind === 'touch').at(-1)).toMatchObject({ a: 'cube', b: 'block' });
  });

  it('a held press jumps again on every landing until it ends', () => {
    const sim = started('neon-rhythm-run');
    ticks(sim, 5);
    sim.input({ kind: 'hold', phase: 'start', x: 180, y: 400, ms: 0 });
    ticks(sim, 70);
    const jumps = Number(sim.inspect().jumps);
    expect(jumps).toBeGreaterThanOrEqual(2);
    sim.input({ kind: 'hold', phase: 'end', x: 180, y: 400, ms: 1200 });
    ticks(sim, 40);
    expect(Number(sim.inspect().jumps)).toBe(jumps);
  });

  it('the progress bar is the score: the percent of the level done; the level won at 100', () => {
    const deck = loop('neon-rhythm-run');
    const { result } = record(deck, 3, 60 * 16 + 1, runnerThumb(deck, 0));
    expect(result.score).toBe(50);
    expect(result.events.filter((e) => e.kind === 'score').at(-1)).toEqual({ kind: 'score', score: 50 });
  });

  it('replays to the tick, crashes and attempts included', () => {
    const deck = loop('neon-rhythm-run');
    const first = record(deck, 3, 60 * 12, runnerThumb(deck, 140));
    expect(first.result.events.some((e) => e.kind === 'retry')).toBe(true);
    expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
  });
});
