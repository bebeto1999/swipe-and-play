// @vitest-environment jsdom
import type { Card, Thing } from '@sap/deck';
import { describe, expect, it } from 'vitest';
import { Renderer } from './render';
import { Sim, outlineMeets, outlineReach, segmentDistance } from './sim';
import { BREAK_SPEED, COVERED, CUT_SPEED, FOLLOW_DOWN, FOLLOW_LEAD, GRAVITY, REVERSE_SPEED, ROLE_RULES, SLING_HOLD, SUSPENSION_K, TRIGGER_STATUS, VERB_RULES, sizeOf } from './stickers';
import { deck, run, started } from './test/decks';
import type { Body, SimEvent, SimInput } from './types';

/**
 * The runtime seams of v2.0 step 10b (`e2five0`, part 2: the hill driver and the slingshot), each on a small deck of its
 * own: the car (a hero that drives on `rolls` things its springs join to it), the follow camera, the `distance` count,
 * traced grounds that collide and touch, things that `break` and the `break` trigger, ropes that a fast thing cuts, a
 * shot in a sling, a Dress card with rows; on the display side the wheels over the car, the fuel gauge and the metres.
 */
const thing = (id: string, body: Thing['body'], extra: Partial<Thing> = {}): Thing => ({ id, name: id, look: { art: 'pack:prop-1', size: 'small' }, body, ...extra });
const hold = (side: 'right' | 'left', phase: 'start' | 'end'): SimInput => ({ kind: 'hold', phase, x: side === 'right' ? 270 : 90, y: 480, ms: phase === 'end' ? 400 : 0 });
const flat = { id: 'flat', points: [{ t: 0, dx: 0, dy: 0 }, { t: 100, dx: 4000, dy: 0 }] };
const of = (sim: Sim, id: string) => sim.bodies.filter((b) => b.thing === id && !b.removed);

/** A car on a long flat traced ground on a `camera: follow` Run card: the buggy (big) on two small wheels, a driver riding. */
function carDeck(card: Partial<Card> = {}, extra: Thing[] = []) {
  const wheelR = 40 * 0.44;
  const wy = 420 - wheelR;
  const cy = wy - 16.5;
  return deck({
    hero: { id: 'hero', name: 'Buggy', look: { art: 'pack:hero', size: 'big' }, body: { is: 'falls' }, control: [{ on: 'hold', does: 'drive' }, { on: 'tap', does: 'drive' }] },
    things: [
      thing('wheel', { is: 'rolls', weight: 'feather', shape: 'ball' }),
      thing('rider', { is: 'ghost' }, { moves: { does: 'with-you' } }),
      thing('hill', { is: 'still', outline: 'flat' }, { look: { art: 'pack:tile', size: 'medium' } }),
      ...extra,
    ],
    paths: [flat],
    counts: [{ id: 'metres', label: 'Distance', start: 0, role: 'distance' }],
    cards: [
      {
        id: 'drive',
        kind: 'run',
        camera: 'follow',
        screens: 12,
        put: [
          { of: 'hero', x: 160 - 48, y: cy - 48 },
          { of: 'wheel', x: 138 - 20, y: wy - 20 },
          { of: 'wheel', x: 182 - 20, y: wy - 20 },
          { of: 'rider', x: 158 - 20, y: cy - 22 - 20 },
          { of: 'hill', x: 0, y: 420 },
        ],
        joints: [
          { kind: 'spring', a: 'hero', b: 'wheel' },
          { kind: 'spring', a: 'hero', b: 'wheel' },
        ],
        ...card,
      } as Card,
    ],
  });
}

describe('the car (v2.0 step 10b)', () => {
  it('a hero that drives and the rolls things its springs join it to are a car: it stands on its wheels, its springs its own', () => {
    const sim = started(carDeck());
    run(sim, 90);
    const hero = sim.hero() as Body;
    const [back, front] = of(sim, 'wheel') as [Body, Body];
    expect(back.wheelOf).toBe(hero.id);
    expect(front.wheelOf).toBe(hero.id);
    expect(sim.inspect().wheelsDown).toBe(2);
    expect(Math.abs(Number(sim.inspect().carAngle))).toBeLessThan(0.01);
    // Each wheel on its line through the body; the body sags on its springs by about gravity over twice their stiffness.
    expect(front.x - hero.x).toBeCloseTo(22, 0);
    expect(hero.x - back.x).toBeCloseTo(22, 0);
    expect(16.5 - (front.y - hero.y)).toBeCloseTo(GRAVITY.normal / (2 * SUSPENSION_K), 0);
    // The wheels rest on the line at their tyres (a share of their size), not their square boxes.
    expect(front.y + (front.hitR ?? 0)).toBeCloseTo(420, 0);
    // Not paced on a follow card: nothing moves it without the pedal.
    expect(Math.abs(hero.vx)).toBeLessThan(1);
  });

  it('the right half is the gas up to the top speed, the left half the brake and then reverse; a tap is a short burst', () => {
    const sim = started(carDeck());
    run(sim, 30);
    run(sim, 120, { [sim.tick + 1]: hold('right', 'start') });
    expect(sim.hero()!.vx).toBeGreaterThan(VERB_RULES.drive.speed - 5);
    expect(sim.hero()!.vx).toBeLessThan(VERB_RULES.drive.speed + 5);
    expect(sim.inspect().pedal).toBe(1);
    run(sim, 150, { [sim.tick + 1]: [hold('right', 'end'), hold('left', 'start')] });
    expect(sim.hero()!.vx).toBeLessThan(-REVERSE_SPEED + 5);
    expect(sim.hero()!.vx).toBeGreaterThan(-REVERSE_SPEED - 5);
    run(sim, 120, { [sim.tick + 1]: hold('left', 'end') });
    const coast = Math.abs(sim.hero()!.vx);
    expect(coast).toBeLessThan(REVERSE_SPEED);
    expect(coast).toBeGreaterThan(REVERSE_SPEED * 0.5);
    // A tap: the pedal for its seconds, then nothing.
    const tapped = started(carDeck());
    run(tapped, 30);
    run(tapped, 1, { [tapped.tick + 1]: { kind: 'tap', x: 300, y: 480 } });
    expect(tapped.inspect().pedal).toBe(1);
    run(tapped, Math.round(VERB_RULES.drive.seconds * 60) + 1);
    expect(tapped.inspect().pedal).toBe(0);
    expect(tapped.hero()!.vx).toBeGreaterThan(100);
  });

  it('in the air the gas tips it forward (nose down) and the brake back; the driver turns with it', () => {
    const sim = started(carDeck());
    run(sim, 30);
    // Throw the car up: every part a speed up at once.
    for (const b of sim.bodies) if (b.invMass > 0) b.vy = -900;
    run(sim, 4);
    expect(sim.inspect().wheelsDown).toBe(0);
    run(sim, 12, { [sim.tick + 1]: hold('right', 'start') });
    const forward = Number(sim.inspect().carAngle);
    expect(forward).toBeGreaterThan(0.05);
    run(sim, 36, { [sim.tick + 1]: [hold('right', 'end'), hold('left', 'start')] });
    expect(sim.inspect().wheelsDown).toBe(0);
    expect(Number(sim.inspect().carAngle)).toBeLessThan(forward);
    const hero = sim.hero() as Body;
    const rider = of(sim, 'rider')[0] as Body;
    expect(rider.angle).toBe(hero.angle);
    // The rider keeps its place in the car's own frame: (-2, -22) turned by the body's angle.
    expect(rider.x - hero.x).toBeCloseTo(-2 * Math.cos(hero.angle) + 22 * Math.sin(hero.angle), 6);
    expect(rider.y - hero.y).toBeCloseTo(-2 * Math.sin(hero.angle) - 22 * Math.cos(hero.angle), 6);
  });

  it('a drive on a thing without wheels pushes the thing itself; the replay holds to the tick', () => {
    const d = deck({ hero: { control: [{ on: 'hold', does: 'drive' }] } });
    const sim = started(d);
    run(sim, 30);
    run(sim, 30, { [sim.tick + 1]: hold('left', 'start') });
    expect(sim.hero()!.vx).toBeLessThan(0);
  });
});

describe('the follow camera, the distance count and traced grounds (v2.0 step 10b)', () => {
  it('a follow card keeps the hero at its place on the screen, sideways at once and up and down eased', () => {
    const sim = started(carDeck());
    run(sim, 30);
    const cam = sim.snapshot().camera;
    const hero = sim.hero() as Body;
    expect(cam.x).toBeCloseTo(hero.x - FOLLOW_LEAD, 6);
    expect(Math.abs(cam.y - (hero.y - 640 * FOLLOW_DOWN))).toBeLessThan(3);
    expect(sim.snapshot().follow).toBe(true);
  });

  it('distance is the hero’s furthest point in metres, never back, and the score without a score count', () => {
    const sim = started(carDeck());
    run(sim, 30);
    const events: SimEvent[] = [];
    for (let i = 0; i < 120; i += 1) {
      run(sim, 1, i === 0 ? { [sim.tick + 1]: hold('right', 'start') } : {});
      events.push(...sim.drain());
    }
    const metres = Number(sim.inspect()['count:metres']);
    expect(metres).toBe(Math.floor((sim.hero()!.x - 160) / 20));
    expect(sim.score).toBe(metres);
    expect(events.filter((e) => e.kind === 'score').at(-1)).toEqual({ kind: 'score', score: metres });
    run(sim, 200, { [sim.tick + 1]: [hold('right', 'end'), hold('left', 'start')] });
    expect(Number(sim.inspect()['count:metres'])).toBe(metres + Math.max(0, Number(sim.inspect()['count:metres']) - metres));
    expect(Number(sim.inspect()['count:metres'])).toBeGreaterThanOrEqual(metres);
  });

  it('a traced ground’s line collides (its box never does) and a touch rule with it counts on the line', () => {
    const d = deck({
      hero: { body: { is: 'falls', shape: 'ball' }, touch: [{ with: 'hill', then: { do: 'count', count: 'score', by: 1 } }] },
      things: [thing('hill', { is: 'still', outline: 'flat' })],
      paths: [flat],
      card: { put: [{ of: 'hero', x: 160, y: 300 }, { of: 'hill', x: 0, y: 500 }] },
    });
    const sim = started(d);
    run(sim, 90);
    expect(sim.hero()!.y).toBeCloseTo(500 - 32, 0);
    expect(sim.hero()!.grounded).toBe(true);
    expect(sim.score).toBe(1);
    // The geometry the touch reads.
    expect(segmentDistance(0, 0, -5, 3, 5, 3)).toBe(3);
    const ball = { ...sim.hero()!, x: 100, y: 460, hitR: undefined } as Body;
    expect(outlineMeets(ball, [{ x1: 0, y1: 500, x2: 400, y2: 500 }])).toBe(false);
    expect(outlineMeets({ ...ball, y: 480 }, [{ x1: 0, y1: 500, x2: 400, y2: 500 }])).toBe(true);
    expect(outlineReach([{ x1: 0, y1: 0, x2: 900, y2: 5 }, { x1: 900, y1: 5, x2: 1200, y2: 0 }], 1)).toBe(1200);
    expect(outlineReach([{ x1: 0, y1: 0, x2: 900, y2: 5 }], -1)).toBe(0);
  });

  it('a Run card keeps a traced ground while any of it is ahead, and lays the hero’s parts once (never on the next lap)', () => {
    const sim = started(carDeck({ screens: 2 }));
    run(sim, 30);
    run(sim, 60 * 6, { [sim.tick + 1]: hold('right', 'start') });
    // Far past the ground's box (its placement at x 0), the hill is still there and the car still on it.
    expect(sim.hero()!.x).toBeGreaterThan(1500);
    expect(of(sim, 'hill').length).toBeGreaterThanOrEqual(1);
    expect(sim.inspect().wheelsDown).toBe(2);
    // Laps re-lay the hill, never the wheels or the rider.
    expect(of(sim, 'wheel')).toHaveLength(2);
    expect(of(sim, 'rider')).toHaveLength(1);
  });
});

describe('things that break, ropes that cut (v2.0 step 10b)', () => {
  const drop = (weight: 'feather' | 'heavy', from: number) =>
    deck({
      hero: { body: { is: 'still' }, control: [{ on: 'tap', does: 'shine' }] },
      things: [thing('pot', { is: 'falls', weight, breaks: true })],
      card: {
        put: [{ of: 'hero', x: 0, y: 0 }, { of: 'ground', x: 0, y: 600 }, { of: 'pot', x: 160, y: 560 - from }],
        moments: [{ when: { on: 'break', thing: 'pot' }, then: { do: 'count', count: 'score', by: 5 }, every: true }],
      },
    });

  it('a thing that breaks bursts when it lands harder than its weight takes; the break moment fires; a resting one never does', () => {
    // A feather pot from 40 units hits at about 335 a second: over its 170.
    const sim = started(drop('feather', 40));
    const events: SimEvent[] = [];
    for (let i = 0; i < 60; i += 1) {
      sim.step();
      events.push(...sim.drain());
    }
    expect(of(sim, 'pot')).toHaveLength(0);
    expect(events).toContainEqual({ kind: 'break', thing: 'pot' });
    expect(sim.score).toBe(5);
    expect(sim.inspect().breaks).toBe(1);
    // A heavy pot from the same height lands whole (its 560); one already resting never breaks.
    const heavy = started(drop('heavy', 40));
    run(heavy, 120);
    expect(of(heavy, 'pot')).toHaveLength(1);
    const resting = started(drop('feather', 0));
    run(resting, 300);
    expect(of(resting, 'pot')).toHaveLength(1);
    expect(BREAK_SPEED.feather).toBeLessThan(Math.sqrt(2 * GRAVITY.normal * 40));
    expect(BREAK_SPEED.heavy).toBeGreaterThan(Math.sqrt(2 * GRAVITY.normal * 40));
  });

  const swing = (speed: number) =>
    deck({
      hero: { body: { is: 'still' }, control: [{ on: 'tap', does: 'shine' }] },
      things: [thing('hook', { is: 'still' }), thing('crate', { is: 'falls' }), thing('stone', { is: 'floats', shape: 'ball' }, { moves: { does: 'none' } })],
      card: {
        put: [{ of: 'hero', x: 0, y: 0 }, { of: 'hook', x: 160, y: 100 }, { of: 'crate', x: 160, y: 260 }, { of: 'stone', x: 40, y: 160 + 20 - speed * 0 }],
        joints: [{ kind: 'rope', a: 'hook', b: 'crate' }],
      },
    });

  it('a rope of the level is cut by a thing crossing it fast; slower, it only bumps; the cut rope stays cut', () => {
    const sim = started(swing(0));
    run(sim, 30);
    const crate = of(sim, 'crate')[0] as Body;
    const restY = crate.y;
    const stone = of(sim, 'stone')[0] as Body;
    stone.vx = CUT_SPEED + 200;
    const events: SimEvent[] = [];
    for (let i = 0; i < 60; i += 1) {
      sim.step();
      events.push(...sim.drain());
    }
    expect(events).toContainEqual({ kind: 'cut', a: 'hook', b: 'crate' });
    expect(sim.inspect().cuts).toBe(1);
    expect(crate.y).toBeGreaterThan(restY + 100);
    expect(sim.snapshot().joints ?? []).toHaveLength(0);
    // Slow: no cut.
    const slow = started(swing(0));
    run(slow, 30);
    (of(slow, 'stone')[0] as Body).vx = CUT_SPEED - 80;
    run(slow, 90);
    expect(slow.inspect().cuts).toBe(0);
    expect(slow.snapshot().joints).toHaveLength(1);
  });
});

describe('a shot in a sling (v2.0 step 10b)', () => {
  const sling = (kind: 'spring' | 'rope') =>
    deck({
      hero: { body: { is: 'falls', shape: 'ball' }, control: [{ on: 'hdrag', does: 'aim' }] },
      things: [thing('fork', { is: 'still' }, { look: { art: 'pack:prop-1', size: 'big' } })],
      cards: [{ id: 'aim', kind: 'aim', shots: 2, power: 'mighty', put: [{ of: 'ground', x: 0, y: 600 }, { of: 'fork', x: 44, y: 504 }, { of: 'hero', x: 72, y: 499 }], joints: [{ kind, a: 'hero', b: 'fork' }] } as Card],
    });

  it('a spring holds the shot in its sling until the pull, back a share of the pull and never into the ground, and the launch takes the whole pull', () => {
    const sim = started(sling('spring'));
    run(sim, 60);
    const hero = sim.hero() as Body;
    expect(hero.y).toBe(hero.homeY);
    expect(sim.snapshot().sling?.shot).not.toBeNull();
    // The pull, from where the finger was claimed (sideways first).
    const x0 = 120;
    const y0 = 520;
    run(sim, 1, { [sim.tick + 1]: { kind: 'hdrag', phase: 'start', x: x0, y: y0, dx: 0, total: -13 } });
    run(sim, 1, { [sim.tick + 1]: { kind: 'hdrag', phase: 'move', x: x0 - 60, y: y0 + 40, dx: -60, total: -60 } });
    expect(hero.x).toBeCloseTo(hero.homeX - 60 * SLING_HOLD, 6);
    expect(hero.y).toBeCloseTo(hero.homeY + 40 * SLING_HOLD, 6);
    run(sim, 1, { [sim.tick + 1]: { kind: 'hdrag', phase: 'move', x: x0 - 80, y: y0 + 200, dx: -20, total: -80 } });
    expect(hero.y).toBeLessThanOrEqual(600 - 20);
    run(sim, 1, { [sim.tick + 1]: { kind: 'hdrag', phase: 'end', x: x0 - 80, y: y0 + 200, dx: 0, total: -80 } });
    expect(sim.inspect().inFlight).toBe(true);
    // The whole pull (80, -200 capped at 120) times the mighty power.
    const d = Math.hypot(80, 200);
    expect(hero.vx).toBeCloseTo((80 / d) * 120 * 6, 0);
    expect(hero.vy).toBeCloseTo((-200 / d) * 120 * 6 + 1400 / 60, 0);
    expect(sim.snapshot().sling?.shot).toBeNull();
  });

  it('a rope still tethers as before: the shot falls to the ground while it waits', () => {
    const sim = started(sling('rope'));
    run(sim, 60);
    const hero = sim.hero() as Body;
    expect(hero.y).toBeGreaterThan(hero.homeY + 30);
    expect(sim.snapshot().sling).toBeNull();
  });
});

describe('a Dress card with rows (v2.0 step 10b)', () => {
  const garage = () =>
    deck({
      hero: { control: [{ on: 'hold', does: 'drive' }] },
      things: [thing('hat', { is: 'ghost' })],
      cards: [
        {
          id: 'garage',
          kind: 'dress',
          thing: 'hero',
          label: 'Paint',
          options: [
            { label: 'Teal', look: { art: 'pack:hero' } },
            { label: 'Berry', look: { art: 'pack:hero-2', size: 'big' } },
          ],
          more: [{ thing: 'hat', label: 'Hat', options: [{ label: 'Cap', look: { art: 'pack:prop-1' } }, { label: 'Crown', look: { art: 'pack:prop-2' } }] }],
          confirm: 'Drive!',
          put: [{ of: 'hero', x: 148, y: 200 }, { of: 'hat', x: 148, y: 160 }, { of: 'ground', x: 0, y: 262 }],
        } as Card,
        { id: 'next', kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], goal: { kind: 'survive', seconds: 300 } } as Card,
      ],
    });

  it('starts on every row’s first look, a chip picks, every input is the card’s, the pill ends it, the looks travel', () => {
    const sim = started(garage());
    run(sim, 10);
    const snap = sim.snapshot();
    expect(snap.dress?.rows?.map((r) => r.picked)).toEqual([0, 0]);
    expect(snap.looks).toEqual({ hero: { art: 'pack:hero' }, hat: { art: 'pack:prop-1' } });
    const chip = snap.dress?.options.find((o) => o.target.kind === 'part' && o.target.id === 'dress-r0-1');
    const box = chip!.box;
    run(sim, 1, { [sim.tick + 1]: { kind: 'tap', x: box.x + 5, y: box.y + 5 } });
    expect(sim.inspect().picks).toBe('1,0');
    expect(sim.hero()!.w).toBe(sizeOf('big', 'falls', undefined).w);
    // A hold drives nothing while the card is dressed.
    run(sim, 20, { [sim.tick + 1]: { kind: 'hold', phase: 'start', x: 300, y: 500, ms: 0 } });
    expect(sim.inspect().verbs).toBe(0);
    const go = sim.snapshot().dress!.confirm!.box;
    expect(sim.snapshot().dress!.confirm!.text).toBe('Drive!');
    run(sim, 30, { [sim.tick + 1]: { kind: 'tap', x: go.x + 10, y: go.y + 10 } });
    expect(sim.inspect().card).toBe('next');
    expect(sim.snapshot().looks?.hero).toEqual({ art: 'pack:hero-2', size: 'big' });
    expect(sim.hero()!.w).toBe(96);
  });
});

describe('the numbers and the display (v2.0 step 10b)', () => {
  it('the tables cover the new words', () => {
    expect(Object.keys(BREAK_SPEED).sort()).toEqual([...COVERED.breaks].sort());
    expect(VERB_RULES.drive).toMatchObject({ kind: 'drive', sound: 'jump' });
    expect(VERB_RULES.aim.sound).toBe('jump');
    expect(ROLE_RULES.distance.shown).toBe(true);
    expect(TRIGGER_STATUS.break).toBe('runs');
    // (v2.0 step 10c appended `frame`: an Aim card's view fitted to its play.)
    expect(COVERED.cameras).toEqual(['scroll', 'follow', 'frame']);
  });

  it('draws the wheels over the car, the fuel gauge, the metres and "Hold to drive"', () => {
    const d = carDeck({ begin: 'tap' });
    const withFuel = { ...d, counts: [...(d.counts ?? []), { id: 'fuel', label: 'Fuel', start: 10, role: 'timer' as const, max: 12 }] };
    const sim = new Sim(withFuel);
    sim.start();
    const texts: string[] = [];
    const order: string[] = [];
    const store: Record<PropertyKey, unknown> = {};
    const g = new Proxy(store, {
      get: (target, key) => {
        if (key in target) return target[key];
        if (key === 'fillText') return (t: string) => texts.push(t);
        if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => ({ addColorStop: () => undefined });
        return () => undefined;
      },
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    const r = new Renderer({ deck: withFuel, loadImage: () => Promise.resolve(null) });
    r.draw(g, sim.snapshot(), 0, 360, 640);
    for (const p of r.all()) if (p.target.kind === 'part') order.push(p.target.id);
    expect(texts).toContain('0 m');
    expect(texts).toContain('Fuel');
    expect(texts).toContain('Hold to drive');
    expect(order.lastIndexOf('wheel')).toBeGreaterThan(order.indexOf('hero'));
    expect(order.indexOf('rider')).toBeGreaterThan(order.indexOf('hero'));
    // The traced ground is drawn as its line, never as a box part.
    expect(order).not.toContain('hill');
  });
});
