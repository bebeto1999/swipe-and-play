/**
 * Table physics (src/runtime/discs.ts, game.discs): balls collide at their exact time of impact
 * (equal balls swap speed head on, a cut sends the struck ball along the line of centres and the cue
 * ball off at 90°), skid and then roll at 5/7 of their speed, follow and draw act after a hit, side
 * spin bends a cushion rebound, a ball never tunnels through a thin cushion or another ball, pockets
 * swallow (golf cups only slow balls), slopes push, sand slows, moving walls push, the aim cast
 * finds the first contact, and a clone plays a shot out without touching the original.
 */
import { describe, expect, it } from 'vitest';
import { DiscWorld, createDiscWorld } from '../src/runtime/discs';

const angle = (x: number, y: number) => Math.atan2(y, x) * 180 / Math.PI;

describe('disc collisions', () => {
  it('a stun shot full on: the cue ball stops dead and the object ball takes nearly all the speed', () => {
    const w = createDiscWorld({ rolling: 0, sliding: 0 });
    const cue = w.addDisc({ x: 0, y: 0, r: 0.03 });
    const obj = w.addDisc({ x: 0.5, y: 0, r: 0.03 });
    cue.vx = cue.rx = 2;
    const ev = [];
    for (let i = 0; i < 60; i++) ev.push(...w.step(1 / 60));
    expect(ev.filter((e) => e.type === 'hit').length).toBe(1);
    expect(Math.abs(cue.vx)).toBeLessThan(0.1);
    expect(obj.vx).toBeGreaterThan(1.8);
    expect(Math.abs(obj.vy)).toBeLessThan(1e-9);
    // They touched, never overlapped.
    expect(obj.x - cue.x).toBeGreaterThanOrEqual(0.06 - 1e-6);
  });

  it('momentum is kept and energy too when the bounce is 1', () => {
    const w = createDiscWorld({ rolling: 0, sliding: 0, bounce: 1 });
    const a = w.addDisc({ x: 0, y: 0, r: 0.1, mass: 2 });
    const b = w.addDisc({ x: 1, y: 0.05, r: 0.1, mass: 1 });
    a.vx = a.rx = 3; b.vx = b.rx = -1;
    const p0 = [a.mass * a.vx + b.mass * b.vx, a.mass * a.vy + b.mass * b.vy];
    const e0 = 0.5 * a.mass * a.speed ** 2 + 0.5 * b.mass * b.speed ** 2;
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    expect(a.mass * a.vx + b.mass * b.vx).toBeCloseTo(p0[0], 6);
    expect(a.mass * a.vy + b.mass * b.vy).toBeCloseTo(p0[1], 6);
    expect(0.5 * a.mass * a.speed ** 2 + 0.5 * b.mass * b.speed ** 2).toBeCloseTo(e0, 6);
  });

  it('a cut sends the object ball along the line of centres and a stunned cue ball off at 90°', () => {
    const w = createDiscWorld({ rolling: 0, sliding: 0, bounce: 1 });
    const cue = w.addDisc({ x: 0, y: 0, r: 0.03 });
    const obj = w.addDisc({ x: 0.6, y: 0.03, r: 0.03 });   // half-ball hit
    cue.vx = cue.rx = 2;
    const g = w.cast(cue, 1, 0);
    expect(g.kind).toBe('disc');
    expect(g.other).toBe(obj);
    for (let i = 0; i < 20; i++) w.step(1 / 60);
    const a1 = angle(obj.vx, obj.vy), a2 = angle(cue.vx, cue.vy);
    expect(a1).toBeCloseTo(angle(g.objDir![0], g.objDir![1]), 3);
    expect(Math.abs(Math.abs(a1 - a2) - 90)).toBeLessThan(0.5);
    expect(a1).toBeCloseTo(30, 0);                      // half-ball: 30° cut
  });

  it('a ball skids and then rolls at 5/7 of its speed; follow runs on through a ball and draw comes back', () => {
    const w = createDiscWorld({ rolling: 0, sliding: 2.5 });
    const b = w.addDisc({ x: 0, y: 0, r: 0.03 });
    w.strike(b, 1, 0, 2);
    expect(b.slip).toBeGreaterThan(1.9);
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(b.slip).toBeLessThan(1e-6);
    expect(b.vx).toBeCloseTo(2 * 5 / 7, 2);

    const shot = (follow: number) => {
      const t = createDiscWorld({ rolling: 0.3, sliding: 2.5 });
      const c = t.addDisc({ x: 0, y: 0, r: 0.03 });
      t.addDisc({ x: 0.2, y: 0, r: 0.03 });
      t.strike(c, 1, 0, 3, { follow });
      t.settle(20);
      return c.x;
    };
    expect(shot(1)).toBeGreaterThan(0.6);       // follow: rolls on well past the object ball's spot
    expect(shot(-1)).toBeLessThan(-0.1);        // draw: screws back
    const stun = shot(0);
    expect(stun).toBeGreaterThan(0.1); expect(stun).toBeLessThan(shot(1));
  });
});

describe('walls, tunnelling, side spin', () => {
  it('bounces off a cushion at the mirrored angle (less the bounce), and never passes through even at high speed', () => {
    const w = createDiscWorld({ rolling: 0, sliding: 0, wallBounce: 1, wallFriction: 0 });
    w.addWall(1, -5, 1, 5);
    const b = w.addDisc({ x: 0, y: 0, r: 0.05 });
    b.vx = b.rx = 2; b.vy = b.ry = 1;
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(b.vx).toBeCloseTo(-2, 6); expect(b.vy).toBeCloseTo(1, 6);
    // 300 units/s at a zero-thickness wall, big steps: still stopped.
    const f = createDiscWorld({ rolling: 0, sliding: 0 });
    f.addWall(1, -5, 1, 5);
    const fast = f.addDisc({ x: 0, y: 0, r: 0.02 });
    fast.vx = fast.rx = 300;
    for (let i = 0; i < 20; i++) { f.step(1 / 30); expect(fast.x).toBeLessThan(1); }
    // And through a small ball in the way.
    const g = createDiscWorld({ rolling: 0, sliding: 0 });
    const s = g.addDisc({ x: 0, y: 0, r: 0.02 });
    const t = g.addDisc({ x: 3, y: 0, r: 0.02 });
    s.vx = s.rx = 500;
    g.step(1 / 20);
    expect(t.vx).toBeGreaterThan(400);
    expect(s.x).toBeLessThan(t.x);
  });

  it('side spin bends the rebound one way or the other', () => {
    const run = (side: number) => {
      const w = createDiscWorld({ rolling: 0, sliding: 2.5, wallFriction: 0 });
      w.addWall(-5, 1, 5, 1);
      const b = w.addDisc({ x: 0, y: 0, r: 0.03 });
      w.strike(b, 0, 1, 2, { side });
      for (let i = 0; i < 60; i++) w.step(1 / 60);
      return b.vx;
    };
    expect(Math.abs(run(0))).toBeLessThan(1e-6);
    expect(run(1)).toBeLessThan(-0.2);
    expect(run(-1)).toBeGreaterThan(0.2);
  });

  it('a moving wall sweeps a resting disc along', () => {
    const w = createDiscWorld({ rolling: 0.5, sliding: 0 });
    const wall = w.addWall(-0.5, -1, -0.5, 1);
    const b = w.addDisc({ x: 0, y: 0, r: 0.1 });
    for (let i = 1; i <= 30; i++) { const x = -0.5 + i * 0.05; w.moveWall(wall, x, -1, x, 1); w.step(1 / 60); }
    expect(b.x).toBeGreaterThan(1.05);
    expect(b.vx).toBeGreaterThan(1);
  });
});

describe('pockets, zones, guides, clones', () => {
  it('a pocket swallows a ball; a cup with a capture speed lets a fast ball run over it', () => {
    const w = createDiscWorld({ rolling: 0.3, sliding: 0 });
    const p = w.addPocket(1, 0, 0.06);
    const b = w.addDisc({ x: 0, y: 0, r: 0.03 });
    b.vx = b.rx = 2;
    const ev = w.settle(10);
    expect(b.sunk).toBe(true);
    expect(ev.find((e) => e.type === 'pocket')?.other).toBe(p);
    const g = createDiscWorld({ rolling: 0.3, sliding: 0 });
    g.addPocket(1, 0, 0.06, { capture: 1.2 });
    const fast = g.addDisc({ x: 0, y: 0, r: 0.02 }), slow = g.addDisc({ x: 0, y: 0.5, r: 0.02 });
    g.addPocket(1, 0.5, 0.06, { capture: 1.2 });
    fast.vx = fast.rx = 4; slow.vx = slow.ry = 0; slow.vx = slow.rx = 1.0;
    g.settle(10);
    expect(fast.sunk).toBe(false);
    expect(fast.x).toBeGreaterThan(1.5);
    expect(slow.sunk).toBe(true);
  });

  it('slopes push, sand slows, and zones report enter and exit', () => {
    const w = createDiscWorld({ rolling: 0.2, sliding: 0 });
    const slope = w.addZone({ x: 0, y: 0, w: 4, h: 4 }, { accel: [1.5, 0], tag: 'slope' });
    const b = w.addDisc({ x: 0, y: 0, r: 0.05 });
    const ev = [];
    for (let i = 0; i < 120 && !b.sunk; i++) ev.push(...w.step(1 / 60));
    expect(b.vx).toBeGreaterThan(1);
    expect(ev.some((e) => e.type === 'enter' && e.other === slope)).toBe(true);
    expect(ev.some((e) => e.type === 'exit' && e.other === slope)).toBe(true);
    const roll = (drag: number) => {
      const t = createDiscWorld({ rolling: 0.2, sliding: 0 });
      if (drag) t.addZone({ x: 5, y: 0, w: 10, h: 2 }, { drag });
      const d = t.addDisc({ x: 0, y: 0, r: 0.05 });
      d.vx = d.rx = 2;
      t.settle(30);
      return d.x;
    };
    expect(roll(2)).toBeLessThan(roll(0) * 0.3);
  });

  it('the aim cast finds the first ball, wall or pocket along the line', () => {
    const w = createDiscWorld();
    const cue = w.addDisc({ x: 0, y: 0, r: 0.03 });
    w.addDisc({ x: 1, y: 0, r: 0.03 });
    w.addWall(-1, -0.5, 2, -0.5);
    w.addPocket(0, 0.8, 0.05);
    const a = w.cast(cue, 1, 0);
    expect(a.kind).toBe('disc');
    expect(a.dist).toBeCloseTo(0.94, 6);
    expect(a.objDir![0]).toBeCloseTo(1, 6);
    expect(a.cueDir).toEqual([0, 0]);
    const b = w.cast(cue, 1, -1);
    expect(b.kind).toBe('wall');
    expect(b.y).toBeCloseTo(-0.47, 6);
    expect(b.bounceDir![0]).toBeCloseTo(Math.SQRT1_2, 6);
    expect(b.bounceDir![1]).toBeCloseTo(Math.SQRT1_2, 6);
    const c = w.cast(cue, 0, 1);
    expect(c.kind).toBe('pocket');
    expect(c.dist).toBeCloseTo(0.75, 6);
  });

  it('a clone plays a shot out the same way without touching the original', () => {
    const make = () => {
      const w = new DiscWorld();
      w.addBox(0, 0, 1, 2);
      for (let i = 0; i < 6; i++) w.addDisc({ x: -0.3 + i * 0.12, y: 0.4 + (i % 2) * 0.05, r: 0.03 });
      const cue = w.addDisc({ x: 0, y: -0.6, r: 0.03, tag: 'cue' });
      return { w, cue };
    };
    const { w, cue } = make();
    const copy = w.clone();
    const c2 = copy.find(cue.id)!;
    expect(c2).not.toBe(cue);
    copy.strike(c2, 0.1, 1, 4);
    copy.settle(30);
    expect(cue.x).toBe(0); expect(cue.y).toBe(-0.6);
    expect(cue.speed).toBe(0);
    w.strike(cue, 0.1, 1, 4);
    w.settle(30);
    expect(cue.x).toBeCloseTo(c2.x, 9); expect(cue.y).toBeCloseTo(c2.y, 9);
  });

  it('a full rack breaks and settles quickly with nothing overlapping and nothing leaving the box', () => {
    const w = createDiscWorld({ rolling: 0.5, sliding: 2.5, drag: 0.2 });
    w.addBox(0, 0, 0.96, 1.92);
    const r = 0.03;
    for (let row = 0; row < 5; row++) for (let k = 0; k <= row; k++) w.addDisc({ x: (k - row / 2) * 2 * r * 1.001, y: 0.48 + row * r * Math.sqrt(3) * 1.001, r });
    const cue = w.addDisc({ x: 0, y: -0.48, r });
    w.strike(cue, 0.01, 1, 7);
    const t0 = performance.now();
    w.settle(40);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(w.moving()).toBe(false);
    for (const a of w.discs) {
      expect(Math.abs(a.x)).toBeLessThanOrEqual(0.48 - r + 1e-6);
      expect(Math.abs(a.y)).toBeLessThanOrEqual(0.96 - r + 1e-6);
      for (const b of w.discs) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2 * r - 1e-6);
    }
  });
});
