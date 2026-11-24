import { describe, expect, it } from 'vitest';
import type { Thing } from '@sap/deck';
import { Demo } from './demo';
import {
  AHEAD_TILT,
  BEAM_LENGTH,
  DARKNESS_AMBIENT,
  FLICKER,
  MAP_TINT,
  SHADOW_DISCS,
  aimPoint,
  bump,
  discsOf,
  falloff,
  flicker,
  lightAt,
  shade,
  shapeOf,
  shinesOn,
  type LightSource,
  type Spot,
} from './light';
import { solidNow } from './physics';
import { record, replay } from './replay';
import { REACH_UNITS } from './stickers';
import { deck, fixture, run, started } from './test/decks';
import type { SimInput } from './types';

/**
 * The light model (v2.0 step 5, `e2light`): the geometry the light pass draws and the simulation reads, and the
 * runtime's light state: copies made after the card began carry their lights, a rule's switch outlives a copy,
 * the finger comes from the input log, and a light-up lit by a beam is Glow Road's seam (`solid while lit`).
 */
const spot = (x: number, y: number, extra: Partial<Spot> = {}): Spot => ({ id: 1, x, y, w: 64, h: 64, facing: 1, gravitySign: 1, ...extra });
const source = (kind: LightSource['kind'], extra: Partial<LightSource> = {}): LightSource => ({ thing: 'lamp', body: 1, kind, colour: 'white', reach: REACH_UNITS.mid, aim: 'ahead', ...extra });

describe('the light model', () => {
  it('a glow falls off smoothly from its thing to its reach (plus half the thing), and a light-up is a small bright disc on it', () => {
    const glow = shapeOf(source('glow'), spot(100, 100), null, 0);
    expect(glow.radius).toBe(REACH_UNITS.mid + 32);
    expect(falloff(glow, 100, 100)).toBe(1);
    expect(falloff(glow, 100 + glow.radius, 100)).toBe(0);
    let last = 1;
    for (let d = 10; d <= glow.radius; d += 10) {
      const f = falloff(glow, 100 + d, 100);
      expect(f).toBeLessThanOrEqual(last);
      last = f;
    }
    expect(bump(0.5)).toBeCloseTo(0.5625);
    const up = shapeOf(source('light-up'), spot(0, 0), null, 0);
    expect(up.radius).toBeLessThan(glow.radius);
    expect(up.intensity).toBeGreaterThan(glow.intensity);
  });

  it('a beam is a cone toward its aim: the finger (with the camera), the hero, or ahead and a little down', () => {
    const lamp = spot(40, 40);
    const finger = { x: 100, y: 300 };
    expect(aimPoint(source('beam', { aim: 'finger' }), lamp, null, finger, { x: 500, y: 0 })).toEqual({ x: 600, y: 300 });
    expect(aimPoint(source('beam', { aim: 'finger' }), lamp, null, null, { x: 0, y: 0 })).toBeNull();
    expect(aimPoint(source('beam', { aim: 'hero' }), lamp, spot(200, 200, { id: 9 }), null, { x: 0, y: 0 })).toEqual({ x: 200, y: 200 });
    // A glow has no aim; a beam on the hero itself points ahead.
    expect(aimPoint(source('glow', { aim: 'finger' }), lamp, null, finger, { x: 0, y: 0 })).toBeNull();
    expect(aimPoint(source('beam', { aim: 'hero' }), lamp, spot(0, 0, { id: 1 }), null, { x: 0, y: 0 })).toBeNull();

    const at = shapeOf(source('beam', { aim: 'finger' }), lamp, { x: 40, y: 400 }, 0);
    expect(at.dx).toBeCloseTo(0);
    expect(at.dy).toBeCloseTo(1);
    expect(at.radius).toBeCloseTo(REACH_UNITS.mid * BEAM_LENGTH + 32);
    expect(falloff(at, 40, 200)).toBeGreaterThan(0.5);
    // Outside the cone only the holder's own small glow is left; behind the lamp, the same.
    expect(falloff(at, 200, 200)).toBe(0);
    expect(falloff(at, 40, 10)).toBeGreaterThan(0);
    expect(falloff(at, 40, -100)).toBe(0);
    const ahead = shapeOf(source('beam'), spot(0, 0, { facing: -1 }), null, 0);
    expect(ahead.dx).toBeLessThan(0);
    expect(Math.atan2(ahead.dy, -ahead.dx)).toBeCloseTo(AHEAD_TILT);
    const flipped = shapeOf(source('beam'), spot(0, 0, { gravitySign: -1 }), null, 0);
    expect(flipped.dy).toBeLessThan(0);
  });

  it('only a warm light flickers, by at most FLICKER, and the same tick gives the same light', () => {
    for (let tick = 0; tick < 600; tick += 7) {
      const f = flicker('warm', tick, 3);
      expect(Math.abs(f - 1)).toBeLessThanOrEqual(FLICKER);
      expect(flicker('warm', tick, 3)).toBe(f);
      expect(flicker('cool', tick, 3)).toBe(1);
    }
    expect(new Set([0, 10, 20, 30].map((t) => flicker('warm', t, 3))).size).toBeGreaterThan(1);
  });

  it('the light map: the Darkness floor where no light falls, the light added toward 1 (a coloured light mixed toward white)', () => {
    expect(DARKNESS_AMBIENT).toEqual({ none: 1, dim: 0.55, dark: 0.28, black: 0.07 });
    const pink = shapeOf(source('glow', { colour: 'pink' }), spot(100, 100), null, 0);
    expect(lightAt([pink], 0.28, 400, 400)).toEqual([0.28, 0.28, 0.28]);
    const core = lightAt([pink], 0.07, 100, 100);
    for (const c of core) expect(c).toBeLessThanOrEqual(1);
    // Pink's green is 0.06, but the map mixes it halfway to white: the scene under a pink lamp is still seen.
    expect(core[1]).toBeGreaterThanOrEqual(0.07 + MAP_TINT * pink.intensity - 1e-9);
    expect(core[0]).toBe(1);
  });

  it('soft shadows: a disc between a light and a point shades it, a point in front or beside does not, the light’s own thing never does', () => {
    const glow = shapeOf(source('glow', { reach: REACH_UNITS.far }), spot(0, 0), null, 0);
    const crate = { x: 100, y: 0, r: 32, body: 2 };
    expect(shade(glow, crate, 200, 0)).toBeGreaterThan(0.9);
    expect(shade(glow, crate, 50, 0)).toBe(0);
    expect(shade(glow, crate, 200, 150)).toBe(0);
    expect(shade(glow, { x: 0, y: 0, r: 32, body: 1 }, 100, 0)).toBe(0);
    // The penumbra widens behind the blocker: the edge is softer far away than near.
    const near = shade(glow, crate, 140, 30);
    const far = shade(glow, crate, 230, 70);
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(0);
    expect(lightAt([glow], 0.07, 200, 0, [crate])[0]).toBeLessThan(lightAt([glow], 0.07, 200, 0)[0]);
    // Blockers: solid things near a light, never the ground strip or a ghost, at most SHADOW_DISCS.
    const bodies = [
      { ...spot(0, 0), id: 1 },
      { ...spot(100, 0), id: 2 },
      { ...spot(0, 600, { w: 720, h: 40 }), id: 3 },
      { ...spot(60, 60), id: 4, kind: 'ghost' },
      ...Array.from({ length: 12 }, (_, i) => ({ ...spot(40 + i * 10, 40), id: 10 + i })),
    ];
    const discs = discsOf(bodies, [glow]);
    expect(discs.length).toBe(SHADOW_DISCS);
    expect(discs.some((d) => d.body === 3 || d.body === 4)).toBe(false);
  });
});

const LAMP: Thing = { id: 'lamp', name: 'Lamp', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'still' } };
const FLY: Thing = { id: 'fly', name: 'Fly', look: { art: 'pack:prop-2', size: 'tiny' }, body: { is: 'floats' } };
const PLATFORM: Thing = { id: 'platform', name: 'Platform', look: { art: 'pack:tile' }, body: { is: 'still', shape: 'box' } };
const lit = (sim: ReturnType<typeof started>, thing: string) => sim.litLights().filter((l) => l.thing === thing);

describe('the runtime’s lights', () => {
  it('spawned copies carry their thing’s light, the eight brightest count (glows and beams before light-ups)', () => {
    const d = deck({
      things: [FLY],
      dials: { gravity: 'none' },
      card: {
        spawners: [{ id: 'flies', thing: 'fly', from: 'anywhere', rhythm: 'nonstop', cap: 12 }],
        lights: [
          { thing: 'fly', kind: 'light-up', colour: 'lime', reach: 'far' },
          { thing: 'hero', kind: 'glow', colour: 'warm', reach: 'near' },
        ],
      },
    });
    const sim = started(d);
    expect(sim.litLights().map((l) => l.thing)).toEqual(['hero']);
    run(sim, 60 * 6);
    expect(sim.inspect().spawned).toBeGreaterThanOrEqual(10);
    expect(sim.litLights()).toHaveLength(8);
    expect(lit(sim, 'hero')).toHaveLength(1);
    expect(lit(sim, 'fly')).toHaveLength(7);
    expect(lit(sim, 'fly')[0]).toMatchObject({ kind: 'light-up', colour: 'lime', reach: REACH_UNITS.far, aim: 'ahead' });
    expect(sim.bodies.filter((b) => b.thing === 'fly' && !b.removed).every((b) => b.lit)).toBe(true);
  });

  it('a rule’s switch outlives the copies: lights off, and the copies spawned after come dark', () => {
    const d = deck({
      things: [FLY],
      dials: { gravity: 'none' },
      card: {
        spawners: [{ id: 'flies', thing: 'fly', from: 'anywhere', rhythm: 'often', cap: 6 }],
        lights: [{ thing: 'fly', kind: 'glow' }],
        moments: [{ when: { on: 'time', seconds: 2 }, then: { do: 'light', thing: 'fly', set: 'off' } }],
      },
    });
    const sim = started(d);
    run(sim, 60 * 1.5);
    expect(lit(sim, 'fly').length).toBeGreaterThan(0);
    run(sim, 60 * 4);
    const flies = sim.bodies.filter((b) => b.thing === 'fly' && !b.removed);
    expect(flies.length).toBeGreaterThan(2);
    expect(lit(sim, 'fly')).toHaveLength(0);
    expect(flies.every((b) => !b.lit)).toBe(true);
  });

  it('a Run card’s next lap lays its placements with their lights', () => {
    const d = deck({ things: [LAMP], cards: [{ id: 'run', kind: 'run', screens: 1, put: [{ of: 'hero', x: 40, y: 500 }, { of: 'ground', x: 0, y: 600 }, { of: 'lamp', x: 200, y: 200 }], lights: [{ thing: 'lamp', kind: 'glow' }], goal: { kind: 'survive', seconds: 60 } }] });
    const sim = started(d);
    run(sim, 2);
    const lamps = sim.bodies.filter((b) => b.thing === 'lamp' && !b.removed);
    expect(lamps.length).toBeGreaterThanOrEqual(2);
    expect(lit(sim, 'lamp').map((l) => l.body).sort()).toEqual(lamps.map((b) => b.id).sort());
  });

  it('the finger comes from the input log in stage units: a tap leaves it up, a hold and a drag hold it down', () => {
    const sim = started(deck());
    expect(sim.snapshot().finger).toBeNull();
    run(sim, 2, { 1: { kind: 'tap', x: 100, y: 200 } });
    expect(sim.snapshot().finger).toEqual({ x: 100, y: 200, down: false });
    run(sim, 2, { [sim.tick + 1]: { kind: 'hold', phase: 'start', x: 50, y: 60, ms: 0 } });
    expect(sim.snapshot().finger).toEqual({ x: 50, y: 60, down: true });
    run(sim, 2, { [sim.tick + 1]: { kind: 'hdrag', phase: 'move', x: 90, y: 60, dx: 40, total: 40 } });
    expect(sim.snapshot().finger).toEqual({ x: 90, y: 60, down: true });
    run(sim, 2, { [sim.tick + 1]: { kind: 'hdrag', phase: 'end', x: 95, y: 60, dx: 5, total: 45 } });
    expect(sim.snapshot().finger).toEqual({ x: 95, y: 60, down: false });
    expect(sim.snapshot().darkness).toBe('none');
  });

  it('Glow Road’s seam: a beam that follows the finger lights a light-up platform, which holds the hero while lit and fires the light trigger', () => {
    const glowRoad = (inputs: Record<number, SimInput>) => {
      const sim = started(
        deck({
          hero: { touch: [{ with: 'platform', then: { do: 'solid', while: 'lit' } }] },
          things: [LAMP, PLATFORM],
          card: {
            put: [{ of: 'hero', x: 148, y: 300 }, { of: 'ground', x: 0, y: 600 }, { of: 'lamp', x: 20, y: 20 }, { of: 'platform', x: 148, y: 400 }],
            dials: { darkness: 'black' },
            lights: [
              { thing: 'lamp', kind: 'beam', aim: 'finger', reach: 'far', colour: 'cool' },
              { thing: 'platform', kind: 'light-up', lit: false },
            ],
            moments: [{ when: { on: 'light', thing: 'platform', is: 'lit' }, then: { do: 'count', count: 'score', by: 1 } }],
          },
        }),
      );
      run(sim, 90, inputs);
      return sim;
    };
    // The finger held on the platform: the beam lights it, the hero stands on it, the trigger counted once.
    const held = glowRoad({ 1: { kind: 'hold', phase: 'start', x: 180, y: 432, ms: 0 } });
    const platform = held.bodies.find((b) => b.thing === 'platform');
    expect(platform?.lit).toBe(true);
    expect(platform?.solidWhile).toBe('lit');
    expect(platform && solidNow(platform)).toBe(true);
    expect(Math.abs((held.hero()?.y ?? 0) - (400 - 32))).toBeLessThan(2);
    expect(held.counts.get('score')).toBe(1);
    expect(lit(held, 'platform')).toHaveLength(1);
    // No finger: the beam points ahead, the platform stays dark and lets the hero through to the ground.
    const dark = glowRoad({});
    expect(dark.bodies.find((b) => b.thing === 'platform')?.lit).toBe(false);
    expect(Math.abs((dark.hero()?.y ?? 0) - (600 - 32))).toBeLessThan(2);
    expect(dark.counts.get('score')).toBe(0);
    // Looking away puts it out: the finger moves off and the platform goes dark again.
    const away = glowRoad({ 1: { kind: 'hold', phase: 'start', x: 180, y: 432, ms: 0 }, 60: { kind: 'hdrag', phase: 'move', x: 340, y: 100, dx: 160, total: 160 } });
    expect(away.bodies.find((b) => b.thing === 'platform')?.lit).toBe(false);
  });

  it('the lit fixture plays and replays to the tick: a glowing hero, a beam on the finger, fireflies that light up', () => {
    const night = fixture('glow-night');
    const sim = started(night);
    expect(sim.snapshot().darkness).toBe('dark');
    expect(sim.litLights().map((l) => `${l.thing}:${l.kind}`)).toEqual(['kid:glow', 'lamp:beam']);
    run(sim, 60 * 8);
    expect(lit(sim, 'firefly').length).toBeGreaterThan(0);
    expect(sim.inspect().lights).toBeGreaterThanOrEqual(3);
    // A recorded run (the preview's thumb) replays to the same hash every tick.
    const demo = new Demo(11);
    const recorded = record(night, 11, 600, (s, tick, queue) => demo.tick(s, tick, queue));
    const a = replay(night, recorded.replay);
    const b = replay(night, recorded.replay);
    expect(a.hashes).toHaveLength(600);
    expect(a.hashes).toEqual(recorded.result.hashes);
    expect(b.hashes).toEqual(a.hashes);
    expect(a.events.some((e) => e.kind === 'light')).toBe(recorded.result.events.some((e) => e.kind === 'light'));
  });

  it('a light on a thing beside the beam’s path is not lit by it: shinesOn reads the same falloff the pass draws', () => {
    const beam = shapeOf(source('beam', { aim: 'finger', reach: REACH_UNITS.far }), spot(40, 40), { x: 40, y: 500 }, 0);
    expect(shinesOn(beam, spot(40, 300, { id: 2 }))).toBe(true);
    expect(shinesOn(beam, spot(300, 300, { id: 2 }))).toBe(false);
    expect(shinesOn(beam, spot(40, 40, { id: 1 }))).toBe(false);
  });
});
