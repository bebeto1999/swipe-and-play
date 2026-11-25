import { describe, expect, it } from 'vitest';
import { Demo } from './demo';
import { loadDeck } from './load';
import { seedOf } from './random';
import { record, replay } from './replay';
import { Sim } from './sim';
import { BATTERY_DRAIN, BEAM_TRAIL_EVERY, BEAM_TRAIL_TICKS, DRIFT_BAND, DRIFT_STEP, FADE_SECONDS, GRAVITY, HOP_SHARE, SPEED_PACE, VERB_RULES, WEIGHT_VERB } from './stickers';
import { body, checked as checkedDeck, deck, heroOf, run, started } from './test/decks';
import { glowThumb, loop, loopJson } from './test/loops';
import type { SimEvent, SimInput } from './types';
import { CAPS } from './words';

/**
 * Glow Road (v2.0 step 19, `e2orig1`, moved up after step 10+: group 2's lighting showcase). The world is dark and only
 * what the moth's beam lights is solid: the moth hops along a road of stones on its own; a hold (or a sideways drag)
 * shines its beam at the finger, a tap flashes it; a lit stone holds and fades when the beam leaves it; the light is a
 * battery that fireflies refill; the Darkness rises with the metres; the road is the UTC day's, the same for everyone.
 * Played by `glowThumb` (`src/test/loops.ts`): the beam held ahead of and below the moth while it comes down.
 */
const DAY = '2026-11-25';
const road = () => loop('glow-road');
const begin = (sim: Sim, input: SimInput = { kind: 'tap', x: 300, y: 20 }) => {
  sim.input(input);
  sim.step();
};
/** The road's stones as they come in (the top edge of each, in order), over `ticks` ticks of `thumb`. */
function roadOf(day: string, thumb: ReturnType<typeof glowThumb>, ticks: number): number[] {
  const sim = new Sim(road(), { day });
  sim.start();
  const seen = new Set<number>();
  const tops: number[] = [];
  for (let t = 1; t <= ticks && sim.state === 'playing'; t += 1) {
    thumb(sim, t, (i) => sim.input(i));
    sim.step();
    for (const b of sim.bodies) {
      if (b.removed || b.spawner !== 'road' || seen.has(b.id)) continue;
      seen.add(b.id);
      tops.push(Math.round((b.y - b.h / 2) * 1000) / 1000);
    }
  }
  return tops;
}

describe('Glow Road', () => {
  it('validates with its names, loads for play, wears Night Road: a dark Run card that waits for the first touch, the moth on its porch, the battery full', () => {
    const d = road();
    expect(d).toMatchObject({ id: 'loop-glow-road', title: 'Glow Road', pack: 'night-road', daily: true });
    expect(loadDeck(loopJson('glow-road')).id).toBe('loop-glow-road');
    const sim = new Sim(d, { day: DAY });
    expect(sim.seed).toBe(seedOf(d, DAY));
    sim.start();
    const snap = sim.snapshot();
    expect(snap).toMatchObject({ darkness: 'dim', sky: 'night', backdrop: 'none', waiting: true });
    expect(snap.card.kind).toBe('run');
    expect(sim.inspect()).toMatchObject({ battery: 100, shining: false, hops: 0, score: 0 });
    // The moth's own small glow is lit from the start; its beam waits for a finger.
    expect(sim.litLights().map((l) => `${l.thing}:${l.kind}`)).toEqual(['moth:light-up']);
    run(sim, 60);
    expect(sim.inspect()).toMatchObject({ waiting: true, cardTime: 0, hops: 0 });
  });

  it('the daily seed: one road a day for everyone, whatever they do with the light; another day, another road; each stone a gentle step from the last', () => {
    const careful = roadOf(DAY, glowThumb(), 60 * 12);
    const other = roadOf(DAY, glowThumb(Number.POSITIVE_INFINITY, 40, 90), 60 * 12);
    const n = Math.min(careful.length, other.length);
    expect(n).toBeGreaterThan(20);
    expect(careful.slice(0, n)).toEqual(other.slice(0, n));
    const tomorrow = roadOf('2026-11-26', glowThumb(), 60 * 12);
    expect(tomorrow.slice(0, 20)).not.toEqual(careful.slice(0, 20));
    // The drift: from its `at` (450), never more than a step from the last stone, never out of the band.
    expect(careful[0]).toBe(450);
    careful.forEach((top, i) => {
      expect(Math.abs(top - 450)).toBeLessThanOrEqual(DRIFT_BAND.gentle + 1e-9);
      if (i > 0) expect(Math.abs(top - (careful[i - 1] ?? 0))).toBeLessThanOrEqual(DRIFT_STEP.gentle + 1e-9);
    });
  });

  it('the moth hops on its own on every landing: 140 high and 0.9 s in the air on the flat (the feather jump, normal gravity)', () => {
    const sim = new Sim(road(), { day: DAY });
    sim.start();
    begin(sim);
    const tops: number[] = [];
    const takeoffs: number[] = [];
    let lowest = 0;
    let rising = false;
    for (let t = 0; t < 60 * 2.5; t += 1) {
      const before = heroOf(sim).vy;
      sim.step();
      const h = heroOf(sim);
      lowest = Math.max(lowest, h.y);
      if (before >= 0 && h.vy < 0) takeoffs.push(sim.tick);
      if (rising && h.vy >= 0) tops.push(h.y);
      rising = h.vy < 0;
    }
    const v = VERB_RULES.jump.speed * WEIGHT_VERB.feather * HOP_SHARE.normal;
    const g = GRAVITY.normal;
    expect(takeoffs.length).toBeGreaterThanOrEqual(2);
    // (The fixed tick's semi-implicit step takes half a tick of rise off v² / 2g: 135 of 140.5.)
    expect(Math.abs(lowest - (tops[1] ?? 0) - (v * v) / (2 * g))).toBeLessThan(7);
    expect(((takeoffs[2] ?? 0) - (takeoffs[1] ?? 0)) / 60).toBeCloseTo((2 * v) / g, 1);
    expect(sim.inspect().landedOn).toBe('porch');
    // It runs at the Speed dial's pace: 180 a second, 9 metres a second.
    expect(heroOf(sim).vx).toBe(SPEED_PACE.normal);
  });

  it('only what is lit is solid: with the beam away the moth falls through the dark road and the run ends with its metres; a beam on the road holds it', () => {
    // A flash into the sky starts the card; nothing more: the porch ends and the moth drops through the dark stones.
    const dark = new Sim(road(), { day: DAY });
    dark.start();
    begin(dark);
    const events: SimEvent[] = [];
    for (let t = 0; t < 60 * 8 && dark.state === 'playing'; t += 1) {
      dark.step();
      events.push(...dark.drain());
    }
    expect(dark.state).toBe('over');
    expect(dark.won).toBe(false);
    expect(dark.inspect().landedOn).toBe('porch');
    expect(dark.score).toBe(dark.counts.get('metres'));
    expect(dark.score).toBeGreaterThan(15);
    expect(dark.score).toBeLessThan(40);
    expect(events.some((e) => e.kind === 'light' && e.thing === 'stone' && e.lit)).toBe(false);
    // The thumb's beam on the road: the stones light, hold the moth, and it hops on along them.
    const lit = new Sim(road(), { day: DAY });
    lit.start();
    const thumb = glowThumb();
    let litSolid = 0;
    const seen: SimEvent[] = [];
    for (let t = 1; t <= 60 * 15 && lit.state === 'playing'; t += 1) {
      thumb(lit, t, (i) => lit.input(i));
      lit.step();
      litSolid = Math.max(litSolid, Number(lit.inspect().litSolid));
      seen.push(...lit.drain());
    }
    expect(lit.state).toBe('playing');
    expect(lit.inspect().landedOn).toBe('stone');
    expect(Number(lit.inspect().hops)).toBeGreaterThan(14);
    expect(litSolid).toBeGreaterThanOrEqual(2);
    expect(seen.some((e) => e.kind === 'light' && e.thing === 'stone' && e.lit)).toBe(true);
    expect(seen.some((e) => e.kind === 'verb' && e.does === 'shine')).toBe(true);
  });

  it('a stone the beam leaves fades: solid for 0.7 s more, its light falling to nothing, then dark and open', () => {
    const sim = new Sim(road(), { day: DAY });
    sim.start();
    // A hold aimed down the road ahead lights stones; then the finger lifts.
    sim.input({ kind: 'hold', phase: 'start', x: 240, y: 470, ms: 0 });
    run(sim, 90);
    const lit = sim.bodies.filter((b) => !b.removed && b.thing === 'stone' && b.lit);
    expect(lit.length).toBeGreaterThan(0);
    const stone = lit[lit.length - 1]!;
    expect(stone.litShare).toBe(1);
    sim.input({ kind: 'hold', phase: 'end', x: 240, y: 470, ms: 1500 });
    sim.step();
    expect(sim.inspect().shining).toBe(false);
    const shares: number[] = [];
    let open = -1;
    for (let t = 1; t <= 60; t += 1) {
      sim.step();
      shares.push(stone.litShare ?? 0);
      if (open < 0 && !stone.lit) open = t;
      const drawn = sim.litLights().find((l) => l.body === stone.id);
      if (stone.lit && drawn && t > 2) expect(drawn.strength ?? 1).toBeLessThan(1);
    }
    // Still lit (and solid) through the fade, dark at its end: 0.7 s, 42 ticks (the tick the beam went out counts one).
    expect(open).toBeGreaterThanOrEqual(Math.round(FADE_SECONDS.quick * 60) - 2);
    expect(open).toBeLessThanOrEqual(Math.round(FADE_SECONDS.quick * 60) + 1);
    for (let i = 1; i < shares.length; i += 1) expect(shares[i]).toBeLessThanOrEqual(shares[i - 1] ?? 1);
    expect(shares.at(-1)).toBe(0);
    expect(stone.solidWhile).toBe('lit');
  });

  it('the battery drains 12.5 a second while the beam shines; empty, the beam goes out under a held finger; a firefly refills it by 15', () => {
    // Without the fireflies' spawner: the battery only drains.
    const json = loopJson('glow-road') as { cards: Array<{ spawners: Array<{ id: string }>; lights: Array<{ thing: string }> }> };
    const card = json.cards[0]!;
    const sim = new Sim(checkedDeck({ ...json, cards: [{ ...card, spawners: card.spawners.filter((s) => s.id === 'road'), lights: card.lights.filter((l) => l.thing !== 'firefly') }] }), { day: DAY });
    sim.start();
    sim.input({ kind: 'hold', phase: 'start', x: 240, y: 470, ms: 0 });
    run(sim, 120);
    expect(sim.inspect().shining).toBe(true);
    expect(100 - Number(sim.inspect().battery)).toBeCloseTo(BATTERY_DRAIN * 2, -1);
    // Held on: it runs dry within ten seconds (fireflies or not) and the beam goes out while the finger stays down.
    let dryAt = -1;
    for (let t = 0; t < 60 * 12 && sim.state === 'playing'; t += 1) {
      sim.step();
      if (dryAt < 0 && Number(sim.inspect().battery) === 0) {
        dryAt = sim.tick;
        expect(sim.inspect().shining).toBe(false);
      }
    }
    // A hundred at 12.5 a second: eight seconds of beam from the first.
    expect(dryAt / 60).toBeCloseTo(100 / BATTERY_DRAIN, 0);
    expect(Number(sim.inspect().refills)).toBe(0);
    // The thumb's run collects fireflies: each a refill of 15 (to the battery's ceiling, 100).
    const thumbed = new Sim(road(), { day: DAY });
    thumbed.start();
    const thumb = glowThumb();
    const ups: number[] = [];
    for (let t = 1; t <= 60 * 20 && thumbed.state === 'playing'; t += 1) {
      thumb(thumbed, t, (i) => thumbed.input(i));
      const before = Number(thumbed.inspect().battery);
      thumbed.step();
      const after = Number(thumbed.inspect().battery);
      if (after > before) ups.push(after - before);
    }
    expect(Number(thumbed.inspect().refills)).toBeGreaterThan(0);
    expect(ups.every((u) => u <= 15)).toBe(true);
    expect(ups).toContain(15);
  });

  it('a tap is a flash: the beam shines 0.3 s and goes out; a sideways drag shines and the beam follows the finger across', () => {
    const sim = new Sim(road(), { day: DAY });
    sim.start();
    begin(sim, { kind: 'tap', x: 220, y: 500 });
    expect(sim.inspect().shining).toBe(true);
    run(sim, Math.round(VERB_RULES.shine.seconds * 60) - 2);
    expect(sim.inspect().shining).toBe(true);
    run(sim, 3);
    expect(sim.inspect().shining).toBe(false);
    sim.input({ kind: 'hdrag', phase: 'start', x: 120, y: 500, dx: 0, total: 14 });
    run(sim, 10);
    expect(sim.inspect().shining).toBe(true);
    sim.input({ kind: 'hdrag', phase: 'move', x: 300, y: 500, dx: 180, total: 194 });
    run(sim, 2);
    expect(sim.snapshot().finger).toEqual({ x: 300, y: 500, down: true });
    expect(sim.inspect().shining).toBe(true);
    sim.input({ kind: 'hdrag', phase: 'end', x: 300, y: 500, dx: 0, total: 194 });
    run(sim, 2);
    expect(sim.inspect().shining).toBe(false);
  });

  it('the trail: where the beam aims, a point every other tick while it shines, kept 2.5 s (display only)', () => {
    const sim = new Sim(road(), { day: DAY });
    sim.start();
    sim.input({ kind: 'hold', phase: 'start', x: 240, y: 470, ms: 0 });
    run(sim, 60);
    const trail = sim.snapshot().beamTrail ?? [];
    expect(trail.length).toBeGreaterThanOrEqual(28);
    for (let i = 1; i < trail.length; i += 1) expect((trail[i]?.tick ?? 0) - (trail[i - 1]?.tick ?? 0)).toBe(BEAM_TRAIL_EVERY);
    // Each point along the beam toward the finger (the finger's spot plus the camera), never beyond the beam.
    const last = trail.at(-1)!;
    const cam = sim.snapshot().camera;
    expect(Math.hypot(last.x - (240 + cam.x), last.y - 470)).toBeLessThan(40);
    // Played on, it never holds a point older than its 2.5 s.
    const thumb = glowThumb();
    for (let t = 1; t <= 60 * 6 && sim.state === 'playing'; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
      expect(sim.snapshot().beamTrail?.[0]?.tick ?? sim.tick).toBeGreaterThanOrEqual(sim.tick - BEAM_TRAIL_TICKS);
    }
  });

  it('never more than sixty things or eight lights a tick; the moth’s own glow never dropped; the Darkness rises with the metres and the pace with it', () => {
    const sim = new Sim(road(), { day: DAY });
    sim.start();
    const thumb = glowThumb();
    const dark: string[] = [];
    for (let t = 1; t <= 60 * 60 && sim.state === 'playing'; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
      expect(sim.bodies.filter((b) => !b.removed).length).toBeLessThanOrEqual(CAPS.free.onScreen);
      const lights = sim.litLights();
      expect(lights.length).toBeLessThanOrEqual(CAPS.free.lights);
      expect(lights.some((l) => l.thing === 'moth' && l.kind === 'light-up')).toBe(true);
      const d = sim.snapshot().darkness;
      if (dark.at(-1) !== d) dark.push(d);
    }
    const metres = Number(sim.counts.get('metres'));
    expect(metres).toBeGreaterThan(200);
    expect(dark.slice(0, 3)).toEqual(['dim', 'dark', 'black']);
    if (metres > 360) expect(Number(sim.inspect().pace)).toBeCloseTo(1.25);
  });

  it('replays to the tick: the beam, the fades, the battery, the fireflies and the drifting road included', () => {
    const d = road();
    const first = record(d, seedOf(d, DAY), 60 * 25, glowThumb(60 * 18));
    expect(first.result.state).toBe('over');
    expect(replay(d, first.replay).hashes).toEqual(first.result.hashes);
  });

  it('the preview’s thumb shines the beam down the road and the moth lands on lit stones', () => {
    const d = road();
    const demo = new Demo(seedOf(d, DAY));
    const preview = record(d, seedOf(d, DAY), 60 * 10, (sim, tick, queue) => demo.tick(sim, tick, queue));
    expect(preview.result.events.some((e) => e.kind === 'verb' && e.does === 'shine')).toBe(true);
    expect(preview.result.events.some((e) => e.kind === 'light' && e.thing === 'stone' && e.lit)).toBe(true);
    expect(preview.result.state).toBe('playing');
  });
});

describe('the seams of step 19 on their own', () => {
  const PLATFORM = { id: 'platform', name: 'Platform', look: { art: 'pack:tile' }, body: { is: 'still' as const, shape: 'box' as const } };
  const LAMP = { id: 'lamp', name: 'Lamp', look: { art: 'pack:prop-1', size: 'small' as const }, body: { is: 'still' as const } };

  it('a solid-while-lit touch rule is a standing rule: the thing it names is open from the moment it exists, before any touch', () => {
    const sim = started(
      deck({
        hero: { touch: [{ with: 'platform', then: { do: 'solid', while: 'lit' } }] },
        things: [PLATFORM, LAMP],
        card: { put: [{ of: 'hero', x: 148, y: 300 }, { of: 'ground', x: 0, y: 600 }, { of: 'platform', x: 148, y: 400 }, { of: 'lamp', x: 20, y: 20 }], lights: [{ thing: 'platform', kind: 'light-up', lit: false }] },
      }),
    );
    expect(body(sim, 'platform')?.solidWhile).toBe('lit');
    // The hero falls straight through the dark platform: never stopped on its top, not even for a tick.
    let stopped = false;
    for (let t = 0; t < 60; t += 1) {
      sim.step();
      const h = heroOf(sim);
      if (h.vy === 0 && Math.abs(h.y + h.h / 2 - 400) < 2) stopped = true;
    }
    expect(stopped).toBe(false);
    expect(Math.abs(heroOf(sim).y + heroOf(sim).h / 2 - 600)).toBeLessThan(1.5);
  });

  it('hops: a thing jumps again every time it lands, by its pace (slow lower, fast higher); a hero with no controls still hops', () => {
    const height = (pace: 'slow' | 'normal' | 'fast') => {
      const sim = started(deck({ hero: { moves: { does: 'hops', pace }, control: [{ on: 'tap', does: 'jump' }] } }));
      let top = 600;
      let landed = false;
      let hops = 0;
      for (let t = 0; t < 150; t += 1) {
        const before = heroOf(sim).vy;
        sim.step();
        const h = heroOf(sim);
        if (h.grounded) landed = true;
        if (before >= 0 && h.vy < 0) hops += 1;
        if (landed) top = Math.min(top, h.y);
      }
      return { top, hops };
    };
    const slow = height('slow');
    const normal = height('normal');
    const fast = height('fast');
    expect(slow.top).toBeGreaterThan(normal.top);
    expect(normal.top).toBeGreaterThan(fast.top);
    expect(normal.hops).toBeGreaterThanOrEqual(2);
    // A plain jump height from its landing (568, the hero's centre on the ground): about v² / 2g.
    const v = VERB_RULES.jump.speed * HOP_SHARE.normal;
    expect(Math.abs(568 - normal.top - (v * v) / (2 * GRAVITY.normal))).toBeLessThan(7);
  });

  it('shine with no battery count shines as long as the finger is down; a hold lights only the thing’s beams', () => {
    const sim = started(
      deck({
        hero: { control: [{ on: 'hold', does: 'shine' }] },
        things: [LAMP],
        card: { put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }, { of: 'lamp', x: 20, y: 20 }], lights: [{ thing: 'hero', kind: 'beam', aim: 'finger', lit: false }, { thing: 'lamp', kind: 'glow', lit: false }] },
      }),
    );
    expect(sim.litLights()).toHaveLength(0);
    run(sim, 60 * 20, { 1: { kind: 'hold', phase: 'start', x: 300, y: 500, ms: 0 } });
    expect(sim.litLights().map((l) => `${l.thing}:${l.kind}`)).toEqual(['hero:beam']);
    run(sim, 2, { [sim.tick + 1]: { kind: 'hold', phase: 'end', x: 300, y: 500, ms: 20000 } });
    expect(sim.litLights()).toHaveLength(0);
    // Its trail fades away once the beam is off: nothing left after 2.5 s.
    expect(sim.snapshot().beamTrail?.length).toBeGreaterThan(0);
    run(sim, BEAM_TRAIL_TICKS + 2);
    expect(sim.snapshot().beamTrail).toBeUndefined();
  });
});
