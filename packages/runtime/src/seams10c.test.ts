// @vitest-environment jsdom
import type { Card, Moment, Thing } from '@sap/deck';
import { describe, expect, it, vi } from 'vitest';
import { HOLD_MS, attachInput, type PointerInput } from './input';
import { holdMsOf } from './player';
import { Renderer } from './render';
import { Sim, wrapAngle } from './sim';
import { BOOST, COVERED, FORAGE_TURN, HOLD_START_MS, MOVE_RULES, BODY_RULES, SEGMENT_SPACING, SHED_SECONDS, SLITHER_SPEED_SHARE, SLITHER_TURN, SPAWN_CLEAR, SPEED_PACE, TRAIL_FADE, TRAIL_GLOWS, TRAIL_POINTS } from './stickers';
import { checked, deck, run, started } from './test/decks';
import { loop, loopJson } from './test/loops';
import type { SimEvent, SimInput } from './types';
import { WORLD } from './words';

/**
 * The runtime seams of v2.0 step 10c (`e2five0`, part 3: the snake arena), each on a small deck of its own: the
 * `slithers` body (a head that never stops and turns, its body laid along its path, as long as its count; a held boost
 * that sheds), the `forages` move, a snake's head on another snake's body or the arena's wall, an Arena card that
 * follows its hero over `screens` screens, `anywhere` on it, the light trails within the eight, `drops`; then the two
 * fixes to 10b's games: the pedal's own hold start (the input layer asks per press) and the slingshot's frame and haze.
 */
const SPEED = SPEED_PACE.normal * SLITHER_SPEED_SHARE;
const BERRY: Thing = { id: 'berry', name: 'Berry', look: { art: 'pack:prop-pellet', size: 'tiny' }, body: { is: 'ghost' } };
const eats = { with: 'berry', then: { do: 'count' as const, count: 'length', by: 1 }, other: 'vanishes' as const };
const SNAKE: Partial<Thing> = {
  id: 'hero',
  name: 'Snake',
  look: { art: 'pack:hero', size: 'small' },
  body: { is: 'slithers', breaks: true, drops: 'berry' },
  control: [
    { on: 'hdrag', does: 'steer' },
    { on: 'hold', does: 'dash' },
  ],
  touch: [eats],
  counts: ['length'],
};
const rival = (extra: Partial<Thing> = {}): Thing => ({ id: 'rival', name: 'Rival', look: { art: 'pack:enemy-1', size: 'small' }, body: { is: 'slithers', breaks: true, drops: 'berry' }, touch: [eats], counts: ['length'], ...extra });
const LOSE: Moment = { when: { on: 'break', thing: 'hero' }, then: { do: 'lose' } };

/** A snake hero on a followed arena two screens across and down (720 by 1280), its head's centre at (360, 640), heading right. */
function arena(card: Partial<Card> = {}, things: Thing[] = [], start = 10, hero: Partial<Thing> = SNAKE) {
  return deck({
    hero,
    things: [BERRY, ...things],
    dials: { gravity: 'none' },
    counts: [{ id: 'length', label: 'Length', start, role: 'score' }],
    card: { kind: 'arena', camera: 'follow', screens: 2, put: [{ of: 'hero', x: 340, y: 620 }], ...card } as Partial<Card>,
  });
}
const drag = (phase: 'start' | 'move' | 'end', total: number): SimInput => ({ kind: 'hdrag', phase, x: 180 + total, y: 500, dx: 0, total });
const live = (sim: Sim, id: string) => sim.bodies.filter((b) => b.thing === id && !b.removed);
const hero = (sim: Sim) => {
  const h = sim.hero();
  if (!h) throw new Error('no hero');
  return h;
};

describe('a snake (`slithers`)', () => {
  it('never stops: it moves at its speed along its heading, its body laid along its path a segment every 0.3 of its size', () => {
    const sim = started(arena());
    const h = hero(sim);
    expect(h.segs).toBe(10);
    run(sim, 60);
    expect(h.x).toBeCloseTo(360 + SPEED, 3);
    expect(h.y).toBeCloseTo(640, 6);
    const c = h.chain ?? [];
    expect(c.length).toBe((10 + TRAIL_POINTS) * 2);
    // The first segment one spacing behind the head, each the next one spacing on.
    expect(Math.hypot((c[0] ?? 0) - h.x, (c[1] ?? 0) - h.y)).toBeCloseTo(40 * SEGMENT_SPACING, 6);
    for (let i = 1; i < c.length / 2; i += 1) expect(Math.hypot((c[i * 2] ?? 0) - (c[i * 2 - 2] ?? 0), (c[i * 2 + 1] ?? 0) - (c[i * 2 - 1] ?? 0))).toBeCloseTo(12, 6);
    expect(BODY_RULES.slithers).toMatchObject({ dynamic: false, gravity: false, collides: false });
    expect(COVERED.bodies).toContain('slithers');
  });

  it('a sideways drag turns it: its distance sideways over 80 units is the share of a full turn (4.2 a second); lifting goes straight', () => {
    const sim = started(arena());
    run(sim, 30, { 1: [drag('start', 20), drag('move', 80)] });
    expect(hero(sim).angle).toBeCloseTo(wrapAngle(SLITHER_TURN * 30 * (1 / 60)), 6);
    run(sim, 1, { [sim.tick + 1]: drag('move', 40) });
    const half = hero(sim).angle;
    run(sim, 30, { [sim.tick + 1]: drag('end', 40) });
    // A half drag turns at half the rate for its tick; lifted, it holds its heading.
    expect(half).toBeCloseTo(wrapAngle(SLITHER_TURN * 0.5 + SLITHER_TURN * 0.5 / 60), 6);
    expect(hero(sim).angle).toBeCloseTo(half, 9);
  });

  it('eating grows it: the count it carries is its length (the hero’s is the score), the body grows from its tail', () => {
    const sim = started(arena({ put: [{ of: 'hero', x: 340, y: 620 }, { of: 'berry', x: 420, y: 628 }, { of: 'berry', x: 480, y: 628 }] }));
    run(sim, 60);
    expect(sim.counts.get('length')).toBe(12);
    expect(sim.score).toBe(12);
    expect(hero(sim).segs).toBe(12);
    expect((hero(sim).chain ?? []).length).toBe((12 + TRAIL_POINTS) * 2);
  });

  it('a held boost: 1.8 times as fast, a length shed every quarter second with a berry left at its tail, never below the count’s start', () => {
    const grow: Moment = { when: { on: 'start' }, then: { do: 'count', count: 'length', by: 4 } };
    // Eight berries far out of view: a shed moves the farthest to the tail (the arena keeps its berries).
    const far = Array.from({ length: 8 }, (_, i) => ({ of: 'berry', x: 40 + i * 80, y: 1200 }));
    const sim = started(arena({ moments: [grow], put: [{ of: 'hero', x: 340, y: 620 }, ...far] }));
    expect(sim.counts.get('length')).toBe(14);
    run(sim, 1, { 1: { kind: 'hold', phase: 'start', x: 180, y: 500, ms: 0 } });
    expect(hero(sim).vx).toBeCloseTo(SPEED * BOOST, 6);
    expect(sim.inspect().boosting).toBe(true);
    run(sim, Math.round(SHED_SECONDS * 60 * 4) - 1);
    expect(sim.counts.get('length')).toBe(10);
    expect(live(sim, 'berry')).toHaveLength(8);
    expect(live(sim, 'berry').filter((b) => Math.abs(b.y - 640) < 2)).toHaveLength(4);
    // At its start it cannot boost: the hold goes on, the speed is back.
    run(sim, 30);
    expect(sim.counts.get('length')).toBe(10);
    expect(hero(sim).vx).toBeCloseTo(SPEED, 6);
    expect(sim.inspect().boosting).toBe(false);
  });

  it('a snake that is not the hero keeps its own length: its count rules change its own copy, never the count', () => {
    const sim = started(arena({ put: [{ of: 'hero', x: 340, y: 1000 }, { of: 'rival', x: 340, y: 300 }, { of: 'berry', x: 430, y: 308 }] }, [rival()]));
    run(sim, 60);
    const r = live(sim, 'rival')[0];
    expect(r?.segs).toBe(11);
    expect(sim.counts.get('length')).toBe(10);
  });
});

describe('snakes meet', () => {
  it('a head on another snake’s body breaks that snake: it bursts, its length left as berries along it, its break moments fire', () => {
    const sim = started(arena({ put: [{ of: 'hero', x: 340, y: 620 }, { of: 'rival', x: 500, y: 520 }], moments: [LOSE] }, [rival()]));
    // The rival heads down: its body comes to lie across the hero's way.
    const r = live(sim, 'rival')[0];
    if (!r) throw new Error('no rival');
    r.angle = Math.PI / 2;
    const events: SimEvent[] = [];
    for (let t = 0; t < 120 && sim.state === 'playing'; t += 1) {
      sim.step();
      events.push(...sim.drain());
    }
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(false);
    expect(events).toContainEqual({ kind: 'break', thing: 'hero' });
    expect(events.some((e) => e.kind === 'break' && e.thing === 'rival')).toBe(false);
    // Its ten segments gave five berries back, along its body.
    expect(live(sim, 'berry')).toHaveLength(5);
    expect(sim.score).toBe(10);
  });

  it('two that meet head on both break; a snake never breaks on its own body', () => {
    const sim = started(arena({ put: [{ of: 'hero', x: 340, y: 620 }, { of: 'rival', x: 520, y: 620, flip: true }] }, [rival()]));
    const events: SimEvent[] = [];
    run(sim, 60);
    events.push(...sim.drain());
    expect(events.filter((e) => e.kind === 'break').map((e) => (e as { thing: string }).thing).sort()).toEqual(['hero', 'rival']);
    // A full circle tighter than its length: it crosses its own body and goes on.
    const solo = started(arena());
    run(solo, 120, { 1: [drag('start', 20), drag('move', 80)] });
    expect(solo.hero()).not.toBeNull();
  });

  it('the arena’s wall breaks a snake that breaks; one that does not turns back from it', () => {
    const sim = started(arena({ moments: [LOSE] }));
    run(sim, 60 * 4);
    expect(sim.state).toBe('over');
    const soft = started(arena({}, [], 10, { ...SNAKE, body: { is: 'slithers' } }));
    run(soft, 60 * 4);
    const h = hero(soft);
    expect(h.x).toBeLessThanOrEqual(720 - 20);
    expect(Math.cos(h.angle)).toBeLessThan(0);
  });
});

describe('a forager (`forages`)', () => {
  it('turns toward the nearest thing it eats, and away from a body ahead (a dodge it keeps a moment)', () => {
    expect(MOVE_RULES.forages).toEqual({ kinematic: false, needsHero: false, needsPath: false });
    const sim = started(arena({ put: [{ of: 'hero', x: 340, y: 1100 }, { of: 'rival', x: 340, y: 620 }, { of: 'berry', x: 380, y: 420 }] }, [rival({ moves: { does: 'forages' } })]));
    const r = live(sim, 'rival')[0];
    if (!r) throw new Error('no rival');
    expect(sim.forageSteer(r)).toBe(-1);
    run(sim, 20);
    expect(r.angle).toBeCloseTo(-FORAGE_TURN * 20 * (1 / 60), 6);
    // A body across its way ahead: it turns away whatever the berry says.
    const block = started(arena({ put: [{ of: 'hero', x: 480, y: 620, flip: true }, { of: 'rival', x: 340, y: 620 }] }, [rival({ moves: { does: 'forages' } })]));
    const b = live(block, 'rival')[0];
    if (!b) throw new Error('no rival');
    expect(block.forageSteer(b, true)).not.toBe(0);
    expect(b.move?.dodge).toBeGreaterThan(0);
  });
});

describe('a followed arena', () => {
  it('is `screens` screens across and down; the camera keeps the hero in the middle; walls of its size', () => {
    const sim = started(arena());
    const snap = sim.snapshot();
    expect(snap.arena).toEqual({ w: WORLD.w * 2, h: WORLD.h * 2 });
    expect(snap.camera).toEqual({ x: 360 - WORLD.w / 2, y: 640 - WORLD.h / 2 });
    run(sim, 30);
    expect(sim.snapshot().camera.x).toBeCloseTo(hero(sim).x - WORLD.w / 2, 6);
  });

  it('anywhere on it is out of view; a snake that comes is clear of every head and heads for the middle', () => {
    const sim = started(arena({ spawners: [{ id: 'rivals', thing: 'rival', from: 'anywhere', rhythm: 'nonstop', cap: 4 }] }, [rival({ moves: { does: 'forages' } })]));
    let seen = 0;
    for (let t = 0; t < 120; t += 1) {
      const before = new Set(sim.bodies.map((b) => b.id));
      const cam = { ...sim.snapshot().camera };
      const heads = sim.bodies.filter((b) => b.kind === 'slithers' && !b.removed).map((b) => ({ x: b.x, y: b.y }));
      sim.step();
      for (const b of sim.bodies) {
        if (before.has(b.id) || b.thing !== 'rival') continue;
        seen += 1;
        const inView = b.x > cam.x && b.x < cam.x + WORLD.w && b.y > cam.y && b.y < cam.y + WORLD.h;
        expect(inView).toBe(false);
        for (const h of heads) expect(Math.hypot(h.x - b.x, h.y - b.y)).toBeGreaterThanOrEqual(SPAWN_CLEAR - SPEED / 30);
        expect(Math.cos(b.angle - Math.atan2(640 - b.y, 360 - b.x))).toBeGreaterThan(0.99);
      }
    }
    expect(seen).toBe(4);
  });
});

describe('the light trails (the snake arena’s twist)', () => {
  it('a glow on a snake is three glows (its head, its body’s middle, its trail), the hero’s first, the nearest next: never more than eight', () => {
    const put = [{ of: 'hero', x: 340, y: 620 }, ...[0, 1, 2, 3].map((i) => ({ of: 'rival', x: 120 + i * 60, y: 480 + i * 40 })), { of: 'rival', x: 340, y: 40 }];
    const lights = [{ thing: 'hero', kind: 'glow' as const, colour: 'lime' as const, reach: 'far' as const }, { thing: 'rival', kind: 'glow' as const, colour: 'cool' as const }];
    const sim = started(arena({ put, lights }, [rival()]));
    run(sim, 2);
    const lit = sim.litLights();
    expect(lit).toHaveLength(8);
    const h = hero(sim);
    expect(lit.slice(0, TRAIL_GLOWS).map((l) => [l.body, l.seg, l.reach])).toEqual([
      [h.id, undefined, 220],
      [h.id, 5, 220 * TRAIL_FADE],
      [h.id, 10 + TRAIL_POINTS / 2, 220 * TRAIL_FADE ** 2],
    ]);
    // The rival far up (out of reach of the screen) lights nothing; the nearest rival comes next.
    const far = sim.bodies.find((b) => b.thing === 'rival' && b.homeY < 100);
    expect(lit.some((l) => l.body === far?.id)).toBe(false);
    expect(sim.inspect().lights).toBe(8);
  });
});

describe('drops', () => {
  it('a thing that breaks leaves its drop where it broke (a crate, a coin)', () => {
    const crate: Thing = { id: 'crate', name: 'Crate', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'falls', breaks: true, drops: 'coin' } };
    const coin: Thing = { id: 'coin', name: 'Coin', look: { art: 'pack:prop-2', size: 'tiny' }, body: { is: 'ghost' } };
    const sim = started(deck({ things: [crate, coin], card: { put: [{ of: 'hero', x: 20, y: 540 }, { of: 'ground', x: 0, y: 600 }, { of: 'crate', x: 200, y: 60 }] } }));
    run(sim, 60);
    expect(live(sim, 'crate')).toHaveLength(0);
    const c = live(sim, 'coin')[0];
    expect(c?.x).toBeCloseTo(220, 0);
  });

  it('a snake’s drops move the farthest berries out of view first (the arena keeps the same berries, gathered where it broke)', () => {
    const far = Array.from({ length: 12 }, (_, i) => ({ of: 'berry', x: 40 + i * 50, y: 1200 }));
    const sim = started(arena({ put: [{ of: 'hero', x: 340, y: 620 }, ...far], moments: [LOSE] }));
    run(sim, 60 * 4);
    expect(sim.state).toBe('over');
    const berries = live(sim, 'berry');
    expect(berries).toHaveLength(12);
    expect(berries.filter((b) => b.y < 700)).toHaveLength(5);
    // Each keeps its home (eaten, it comes back where it was laid).
    for (const b of berries) expect(b.homeY).toBeCloseTo(1212, 6);
  });
});

describe('the pedal’s own hold start (v2.0 step 10c, a fix to 10b’s hill driver)', () => {
  it('a held drive starts at 130 ms; every other deck keeps the input rule’s 350', () => {
    expect(HOLD_START_MS.drive).toBe(130);
    expect(holdMsOf(loop('hilltop-buggy'))).toBe(130);
    for (const name of ['puff-flyer', 'neon-rhythm-run', 'owlet-sling'] as const) expect(holdMsOf(loop(name))).toBe(HOLD_MS);
    expect(holdMsOf(checked(loopJson('glow-snake-arena')))).toBe(HOLD_MS);
  });

  it('the input layer asks the hold time per press: nothing fires on the press, a quick press is still a tap, a vertical move in the window is the feed’s', () => {
    vi.useFakeTimers();
    const element = document.createElement('div');
    document.body.appendChild(element);
    element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 640, right: 360, bottom: 640, x: 0, y: 0, toJSON: () => ({}) });
    let wait = 130;
    const seen: PointerInput[] = [];
    const detach = attachInput({ element, kinds: ['tap', 'hold'], holdMs: () => wait, onInput: (e) => seen.push(e) });
    const fire = (type: string, x: number, y: number, t: number) => {
      const event = new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x, clientY: y });
      Object.defineProperty(event, 'timeStamp', { value: t });
      element.dispatchEvent(event);
    };
    // The press itself: nothing. Lifted at 100 ms: a tap (on release).
    fire('pointerdown', 270, 480, 0);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(100);
    fire('pointerup', 270, 480, 100);
    expect(seen).toEqual([{ kind: 'tap', x: 270, y: 480 }]);
    // Held: the pedal at 130 ms, not 350.
    fire('pointerdown', 270, 480, 1000);
    vi.advanceTimersByTime(129);
    expect(seen).toHaveLength(1);
    vi.advanceTimersByTime(2);
    expect(seen[1]).toEqual({ kind: 'hold', phase: 'start', x: 270, y: 480, ms: 0 });
    fire('pointerup', 270, 480, 1400);
    expect(seen[2]).toMatchObject({ kind: 'hold', phase: 'end' });
    // A vertical move inside the window: the browser's (the feed's) gesture, nothing at all.
    fire('pointerdown', 270, 480, 2000);
    fire('pointermove', 270, 500, 2060);
    vi.advanceTimersByTime(400);
    fire('pointerup', 270, 520, 2400);
    expect(seen).toHaveLength(3);
    // Asked per press: an overlay card's 350 keeps a slow tap a tap.
    wait = HOLD_MS;
    fire('pointerdown', 100, 100, 3000);
    vi.advanceTimersByTime(200);
    fire('pointerup', 100, 100, 3200);
    expect(seen[3]).toEqual({ kind: 'tap', x: 100, y: 100 });
    detach();
    vi.useRealTimers();
  });

  it('a hold that slides sideways is also a drag (the snake boosts and steers with one finger); a vertical slide still claims nothing', () => {
    vi.useFakeTimers();
    const element = document.createElement('div');
    document.body.appendChild(element);
    element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 640, right: 360, bottom: 640, x: 0, y: 0, toJSON: () => ({}) });
    const seen: PointerInput[] = [];
    const detach = attachInput({ element, kinds: ['tap', 'hold', 'hdrag'], onInput: (e) => seen.push(e) });
    const fire = (type: string, x: number, y: number, t: number) => {
      const event = new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x, clientY: y });
      Object.defineProperty(event, 'timeStamp', { value: t });
      element.dispatchEvent(event);
    };
    fire('pointerdown', 180, 500, 0);
    vi.advanceTimersByTime(HOLD_MS + 1);
    fire('pointermove', 180, 530, 400);
    expect(seen.map((e) => e.kind)).toEqual(['hold']);
    fire('pointermove', 230, 530, 420);
    fire('pointermove', 260, 530, 440);
    fire('pointerup', 260, 530, 600);
    expect(seen.map((e) => (e.kind === 'tap' || e.kind === 'tilt' ? e.kind : `${e.kind}:${e.phase}`))).toEqual(['hold:start', 'hdrag:start', 'hdrag:move', 'hdrag:end', 'hold:end']);
    expect(seen[1]).toMatchObject({ kind: 'hdrag', total: 50 });
    detach();
    vi.useRealTimers();
  });
});

describe('the slingshot’s frame and haze (v2.0 step 10c, a fix to 10b’s Owlet Sling)', () => {
  const canvas = () => {
    const g = document.createElement('canvas').getContext('2d');
    if (!g) throw new Error('no context');
    return g;
  };
  it('an Aim card with `camera: frame` zooms the world to fit its things and the shot’s pull, the ground at the foot; a finger goes through the same view', () => {
    const sling = loop('owlet-sling');
    const sim = new Sim(sling, { seed: 5 });
    sim.start();
    const snap = sim.snapshot();
    expect(snap.backdrop).toBe('hazy');
    const r = new Renderer({ deck: sling, loadImage: () => Promise.resolve(null) });
    r.draw(canvas(), snap, 0, 390, 844);
    const z = r.input.scale / r.stage.scale;
    expect(z).toBeGreaterThan(1.25);
    expect(z).toBeLessThanOrEqual(1.4);
    // The owlet's box is drawn that much bigger, and a finger on it lands on it in world units.
    const owlet = r.all().find((p) => p.target.kind === 'part' && p.target.id === 'owlet');
    expect(owlet?.box.w).toBeCloseTo(40 * r.input.scale, 6);
    const h = sim.hero();
    if (!owlet || !h) throw new Error('no owlet');
    expect((owlet.box.x + owlet.box.w / 2 - r.input.ox) / r.input.scale).toBeCloseTo(h.x, 6);
    // The ground strip's foot is the stage's foot.
    expect(r.input.oy + WORLD.h * r.input.scale).toBeCloseTo(r.stage.oy + WORLD.h * r.stage.scale, 6);
    // Any other card: the stage itself.
    const runner = new Sim(loop('neon-rhythm-run'), { seed: 1 });
    runner.start();
    const plain = new Renderer({ deck: runner.deck, loadImage: () => Promise.resolve(null) });
    plain.draw(canvas(), runner.snapshot(), 0, 390, 844);
    expect(plain.input).toEqual(plain.stage);
  });
});
