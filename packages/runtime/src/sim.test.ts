import { describe, expect, it } from 'vitest';
import { GRAVITY, VERB_RULES } from './stickers';
import { Sim, TICK_S } from './sim';
import { body, deck, drag, fixture, heroOf, hold, run, started, tap, tilt } from './test/decks';
import { WORLD } from './words';

describe('the tick is deterministic', () => {
  it('the same deck and seed give the same hash every tick, with the same inputs', () => {
    const d = fixture('run-hop');
    const inputs = { 30: tap(), 90: hold('start'), 120: hold('end'), 200: tap() };
    const a = started(d);
    const b = started(d);
    for (let i = 0; i < 400; i += 1) {
      run(a, 1, inputs);
      run(b, 1, inputs);
      expect(a.hash()).toBe(b.hash());
    }
    expect(a.tick).toBe(b.tick);
    expect(a.tick).toBeGreaterThan(200);
  });
  it('another seed or another input gives another run', () => {
    const d = fixture('arena-swarm');
    const a = started(d, 1);
    const b = started(d, 2);
    run(a, 300);
    run(b, 300);
    expect(a.hash()).not.toBe(b.hash());
    const c = started(fixture('run-hop'));
    const e = started(fixture('run-hop'));
    run(c, 60, { 30: tap() });
    run(e, 60);
    expect(c.hash()).not.toBe(e.hash());
  });
  it('ticks are fixed: no input or clock reaches the simulation', () => {
    const sim = started(deck());
    run(sim, 60);
    expect(sim.inspect().cardTime).toBeCloseTo(1, 5);
    expect(TICK_S).toBeCloseTo(1 / 60);
  });
});

describe('bodies', () => {
  it('a falls body lands on a still ground and stays; the ground never moves', () => {
    const sim = started(deck());
    const hero = heroOf(sim);
    const ground = body(sim, 'ground');
    const groundY = ground?.y;
    run(sim, 120);
    expect(hero.grounded).toBe(true);
    // Feet on the ground's top (600): the centre is half a height above.
    expect(Math.abs(hero.y - (600 - hero.h / 2))).toBeLessThan(1);
    expect(Math.abs(hero.vy)).toBeLessThan(1);
    expect(ground?.y).toBe(groundY);
  });
  it('floats never falls; bounces springs back; slides goes further than falls; ghost passes through the ground', () => {
    const floats = started(deck({ hero: { body: { is: 'floats' } } }));
    const y0 = heroOf(floats).y;
    run(floats, 120);
    expect(heroOf(floats).y).toBeCloseTo(y0, 3);

    const bounces = started(deck({ hero: { body: { is: 'bounces' } } }));
    let highest = Number.POSITIVE_INFINITY;
    let landed = false;
    for (let i = 0; i < 180; i += 1) {
      run(bounces, 1);
      const h = heroOf(bounces);
      if (h.grounded) landed = true;
      if (landed && h.vy < -50) highest = Math.min(highest, h.y);
    }
    expect(landed).toBe(true);
    expect(highest).toBeLessThan(600 - 32 - 20);

    const slide = started(deck({ hero: { body: { is: 'slides' }, control: [{ on: 'tap', does: 'dash' }] } }));
    const fall = started(deck({ hero: { body: { is: 'falls' }, control: [{ on: 'tap', does: 'dash' }] } }));
    run(slide, 100, { 60: tap() });
    run(fall, 100, { 60: tap() });
    run(slide, 60);
    run(fall, 60);
    expect(heroOf(slide).x).toBeGreaterThan(heroOf(fall).x + 20);

    const ghost = started(deck({ hero: { body: { is: 'ghost' }, control: [{ on: 'tap', does: 'shine' }] }, things: [{ id: 'rock', name: 'Rock', look: { art: 'pack:prop-1' }, body: { is: 'falls' } }], card: { put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }, { of: 'rock', x: 148, y: 300 }] } }));
    run(ghost, 120);
    const rock = body(ghost, 'rock');
    // The rock fell through the ghost hero onto the ground.
    expect(rock?.grounded).toBe(true);
    expect(Math.abs((rock?.y ?? 0) - (600 - 32))).toBeLessThan(1);
  });
  it('rolls turns as it travels; spins turns in place; still and ghost do not move', () => {
    const wheel = started(deck({ hero: { body: { is: 'rolls', shape: 'ball' }, control: [{ on: 'hdrag', does: 'steer' }] } }));
    run(wheel, 60);
    run(wheel, 60, { 61: drag('start', 80) });
    expect(heroOf(wheel).angle).not.toBe(0);
    const top = started(deck({ things: [{ id: 'top', name: 'Top', look: { art: 'pack:prop-1' }, body: { is: 'spins' } }], card: { put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }, { of: 'top', x: 40, y: 300 }] } }));
    const t0 = body(top, 'top');
    const x0 = t0?.x;
    run(top, 60);
    expect(t0?.angle).toBeGreaterThan(1);
    expect(t0?.x).toBe(x0);
  });
  it('the gravity dial is a vector: none floats, heavy lands sooner; flip turns it upwards', () => {
    const none = started(deck({ dials: { gravity: 'none' } }));
    const y = heroOf(none).y;
    run(none, 60);
    expect(heroOf(none).y).toBe(y);
    const landAt = (gravity: 'floaty' | 'normal' | 'heavy') => {
      const sim = started(deck({ dials: { gravity } }));
      let t = 0;
      while (!heroOf(sim).grounded && t < 600) {
        run(sim, 1);
        t += 1;
      }
      return t;
    };
    expect(landAt('heavy')).toBeLessThan(landAt('normal'));
    expect(landAt('normal')).toBeLessThan(landAt('floaty'));
    expect(GRAVITY.heavy).toBeGreaterThan(GRAVITY.normal);

    const flip = started(deck({ hero: { control: [{ on: 'tap', does: 'flip' }] } }));
    run(flip, 120);
    const before = heroOf(flip).y;
    run(flip, 30, { 121: tap() });
    expect(heroOf(flip).y).toBeLessThan(before);
  });
  it('weight shares a push: a heavy thing moves a feather more than it is moved', () => {
    const d = deck({
      hero: { body: { is: 'falls', weight: 'heavy' }, control: [{ on: 'tap', does: 'dash' }] },
      things: [{ id: 'leaf', name: 'Leaf', look: { art: 'pack:prop-1' }, body: { is: 'falls', weight: 'feather' } }],
      card: { put: [{ of: 'hero', x: 100, y: 536 }, { of: 'ground', x: 0, y: 600 }, { of: 'leaf', x: 180, y: 536 }] },
    });
    const sim = started(d);
    run(sim, 30);
    run(sim, 20, { 31: tap() });
    const leaf = body(sim, 'leaf');
    expect(leaf && leaf.x).toBeGreaterThan(212);
  });
});

describe('joints', () => {
  const two = (kind: 'rope' | 'pin' | 'spring', length?: 'short' | 'normal' | 'long') =>
    deck({
      hero: { body: { is: 'still' }, control: [{ on: 'tap', does: 'shine' }] },
      things: [{ id: 'weight', name: 'Weight', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'falls' } }],
      card: { put: [{ of: 'hero', x: 148, y: 100 }, { of: 'ground', x: 0, y: 600 }, { of: 'weight', x: 240, y: 120 }], joints: [{ kind, a: 'weight', b: 'hero', ...(length ? { length } : {}) }] },
    });
  const dist = (sim: Sim) => {
    const a = body(sim, 'weight');
    const b = body(sim, 'hero');
    if (!a || !b) throw new Error('bodies');
    return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
  };
  it('a rope never stretches past its length (the weight swings under the anchor)', () => {
    const sim = started(two('rope', 'short'));
    let max = 0;
    for (let i = 0; i < 240; i += 1) {
      run(sim, 1);
      max = Math.max(max, dist(sim));
    }
    expect(max).toBeLessThan(80 + 3);
    const w = body(sim, 'weight');
    expect(w && w.y).toBeGreaterThan(130);
  });
  it('a pin keeps the distance it was placed at', () => {
    const sim = started(two('pin'));
    const placed = dist(sim);
    run(sim, 240);
    expect(dist(sim)).toBeCloseTo(placed, 0);
  });
  it('a spring stretches under the weight and pulls back', () => {
    const sim = started(two('spring', 'short'));
    let max = 0;
    let min = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 300; i += 1) {
      run(sim, 1);
      const d = dist(sim);
      max = Math.max(max, d);
      if (i > 60) min = Math.min(min, d);
    }
    expect(max).toBeGreaterThan(80 + 10);
    expect(min).toBeLessThan(max - 5);
  });
});

describe('verbs', () => {
  it('tap → jump leaves the ground once per landing; a tap in the air does nothing', () => {
    const sim = started(deck());
    run(sim, 120);
    expect(heroOf(sim).grounded).toBe(true);
    run(sim, 1, { 121: tap() });
    expect(heroOf(sim).vy).toBeLessThan(-400);
    expect(sim.inspect().jumps).toBe(1);
    run(sim, 10, { 125: tap() });
    expect(sim.inspect().jumps).toBe(1);
    expect(sim.drain().some((e) => e.kind === 'verb' && e.does === 'jump')).toBe(true);
  });
  it('hold → float slows the fall; the fall is capped at the float speed', () => {
    const d = deck({ hero: { control: [{ on: 'tap', does: 'jump' }, { on: 'hold', does: 'float' }] }, card: { put: [{ of: 'hero', x: 148, y: 0 }, { of: 'ground', x: 0, y: 600 }] } });
    const plain = started(d);
    const floaty = started(d);
    run(plain, 40);
    run(floaty, 40, { 1: hold('start') });
    expect(heroOf(floaty).y).toBeLessThan(heroOf(plain).y);
    expect(heroOf(floaty).vy).toBeLessThanOrEqual(VERB_RULES.float.speed + 0.01);
  });
  it('dash, duck, flap, steer (drag and tilt), grab and shoot each change the hero', () => {
    const dash = started(deck({ hero: { control: [{ on: 'tap', does: 'dash' }] } }));
    run(dash, 61, { 61: tap() });
    expect(heroOf(dash).vx).toBeGreaterThan(300);

    const duck = started(deck({ hero: { control: [{ on: 'tap', does: 'duck' }] } }));
    run(duck, 61, { 61: tap() });
    expect(heroOf(duck).h).toBeLessThan(heroOf(duck).baseH);
    run(duck, 40);
    expect(heroOf(duck).h).toBe(heroOf(duck).baseH);

    const flap = started(deck({ hero: { body: { is: 'falls' }, control: [{ on: 'tap', does: 'flap' }] }, card: { put: [{ of: 'hero', x: 148, y: 100 }, { of: 'ground', x: 0, y: 600 }] } }));
    run(flap, 10, { 10: tap() });
    expect(heroOf(flap).vy).toBeLessThan(-200);

    const steer = started(deck({ hero: { body: { is: 'floats' }, control: [{ on: 'hdrag', does: 'steer' }, { on: 'tilt', does: 'steer' }] } }));
    run(steer, 2, { 1: [drag('start', 0), drag('move', -80)] });
    expect(heroOf(steer).vx).toBeLessThan(-200);
    run(steer, 2, { 3: [drag('end', -80), tilt(1)] });
    expect(heroOf(steer).vx).toBeGreaterThan(200);

    const grab = started(
      deck({
        hero: { control: [{ on: 'tap', does: 'grab' }] },
        things: [{ id: 'box', name: 'Box', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'falls' } }],
        card: { put: [{ of: 'hero', x: 148, y: 536 }, { of: 'ground', x: 0, y: 600 }, { of: 'box', x: 200, y: 560 }] },
      }),
    );
    run(grab, 60);
    run(grab, 2, { 61: tap() });
    const box = body(grab, 'box');
    expect(box?.carriedBy).toBe(heroOf(grab).id);
    run(grab, 2, { 63: tap() });
    expect(box?.carriedBy).toBeNull();

    const shoot = started(deck({ hero: { control: [{ on: 'tap', does: 'shoot' }] } }));
    run(shoot, 61, { 61: tap() });
    expect(heroOf(shoot).vx).toBeGreaterThan(300);
    expect(shoot.inspect().verbs).toBe(1);
  });
  it('a verb only answers its own gesture (a hold does not jump)', () => {
    const sim = started(deck());
    run(sim, 120);
    run(sim, 2, { 121: hold('start') });
    expect(sim.inspect().jumps).toBe(0);
  });
});

describe('the camera and the Run card', () => {
  it('the hero runs along the scroll at the Speed pace and the camera follows; the world laps', () => {
    const sim = started(fixture('run-hop'));
    run(sim, 60);
    const hero = heroOf(sim);
    expect(hero.vx).toBeCloseTo(180, 0);
    const snap = sim.snapshot();
    expect(snap.camera.x).toBeCloseTo(hero.x - 80, 3);
    expect(snap.worldW).toBe(6 * WORLD.w);
    // Past the lap the placements come again ahead, so a survive goal can run for ever.
    const open = started(deck({ card: { id: 'r', kind: 'run', screens: 2, put: [{ of: 'hero', x: 80, y: 520 }, { of: 'ground', x: 0, y: 600 }] } as never }));
    run(open, 60 * 8);
    expect(open.state).toBe('playing');
    expect(open.bodies.some((b) => b.lap === 1 && !b.removed)).toBe(true);
    expect(heroOf(open).grounded).toBe(true);
  });
  it('a hero that hits a block on a Run card is hurt once, passes through while safe, and runs on', () => {
    const sim = started(fixture('run-hop'));
    run(sim, 60 * 4);
    const s = sim.inspect();
    expect(s.ouches).toBe(1);
    expect(s['count:lives']).toBe(2);
    expect(heroOf(sim).x).toBeGreaterThan(452 + 32);
  });
  it('`speed faster` lifts the pace; `chill` and `hectic` are slower and faster', () => {
    const chill = started(deck({ dials: { speed: 'chill' }, card: { id: 'r', kind: 'run', screens: 4 } as never }));
    const hectic = started(deck({ dials: { speed: 'hectic' }, card: { id: 'r', kind: 'run', screens: 4 } as never }));
    run(chill, 60);
    run(hectic, 60);
    expect(heroOf(hectic).x).toBeGreaterThan(heroOf(chill).x);
    const sim = started(deck({ card: { id: 'r', kind: 'run', screens: 2, moments: [{ when: { on: 'time', seconds: 2 }, then: { do: 'speed', to: 'faster' } }] } as never }));
    run(sim, 60 * 3);
    expect(sim.inspect().pace).toBeCloseTo(1.25);
    expect(heroOf(sim).vx).toBeCloseTo(180 * 1.25, 0);
  });
});
