/**
 * The circle pile (src/runtime/circle-pile.ts): circles of very different sizes dropped into a jar
 * settle into a calm heap (no sinking into each other, nothing outside the jar, everything still),
 * a circle that grows inside the heap pushes its neighbours aside without launching them, sleepers
 * fall again when what held them goes away, and contacts are reported once per pair.
 */
import { describe, expect, it } from 'vitest';
import { CirclePile } from '../src/runtime/circle-pile';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function worstOverlap(p: CirclePile) {
  let worst = 0;
  for (let i = 0; i < p.bodies.length; i++) for (let j = i + 1; j < p.bodies.length; j++) {
    const a = p.bodies[i], b = p.bodies[j];
    const pen = a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y);
    worst = Math.max(worst, pen / Math.min(a.r, b.r));
  }
  return worst;
}

describe('circle pile', () => {
  it('stacks forty circles of mixed sizes into a still, tidy heap', () => {
    const p = new CirclePile({ left: -3.5, right: 3.5, floor: -5, gravity: 22 });
    const r = rng(7);
    const radii = [0.26, 0.36, 0.48, 0.58, 0.72, 0.86];
    let t = 0;
    for (let k = 0; k < 40; k++) {
      p.add(-3 + r() * 6, 6, radii[Math.floor(r() * radii.length)]);
      for (let i = 0; i < 30; i++) { p.step(1 / 60); t += 1 / 60; }
    }
    for (let i = 0; i < 60 * 6; i++) p.step(1 / 60);
    expect(worstOverlap(p)).toBeLessThan(0.04);
    for (const b of p.bodies) {
      expect(b.x - b.r).toBeGreaterThanOrEqual(-3.5 - 1e-6);
      expect(b.x + b.r).toBeLessThanOrEqual(3.5 + 1e-6);
      expect(b.y - b.r).toBeGreaterThanOrEqual(-5 - 1e-6);
    }
    expect(p.settled(0.05)).toBe(true);
    expect(p.bodies.filter((b) => b.asleep).length).toBeGreaterThan(30);
    // A still heap stays exactly where it is.
    const before = p.bodies.map((b) => [b.x, b.y]);
    for (let i = 0; i < 120; i++) p.step(1 / 60);
    p.bodies.forEach((b, i) => { expect(Math.abs(b.x - before[i][0])).toBeLessThan(0.02); expect(Math.abs(b.y - before[i][1])).toBeLessThan(0.02); });
  });

  it('a circle growing inside the heap pushes neighbours aside gently', () => {
    const p = new CirclePile({ left: -3, right: 3, floor: 0, gravity: 22 });
    for (let k = 0; k < 12; k++) { p.add(-2.5 + (k % 6), 0.5 + Math.floor(k / 6) * 1.1, 0.45); for (let i = 0; i < 20; i++) p.step(1 / 60); }
    for (let i = 0; i < 180; i++) p.step(1 / 60);
    const mid = p.bodies[2];
    let fastest = 0;
    for (let i = 0; i < 12; i++) { mid.r = 0.45 + (0.9 - 0.45) * Math.min(1, (i + 1) / 9); p.step(1 / 60); for (const b of p.bodies) fastest = Math.max(fastest, Math.hypot(b.vx, b.vy)); }
    expect(fastest).toBeLessThan(15);   // a fruit growing under another lifts it, it never shoots off
    for (let i = 0; i < 240; i++) p.step(1 / 60);
    expect(worstOverlap(p)).toBeLessThan(0.04);
    for (const b of p.bodies) expect(b.y + b.r).toBeLessThan(4);
  });

  it('wakes sleepers when what held them is removed, and reports each touching pair once', () => {
    const p = new CirclePile({ left: -1, right: 1, floor: 0, gravity: 20 });
    const low = p.add(0, 0.5, 0.5), high = p.add(0, 1.6, 0.5);
    for (let i = 0; i < 120; i++) p.step(1 / 60);
    expect(high.asleep).toBe(true);
    expect(high.y).toBeCloseTo(1.5, 1);
    const pairs = p.step(1 / 60);
    expect(pairs.length).toBe(1);
    expect(p.touching(low, high)).toBe(true);
    p.remove(low);
    for (let i = 0; i < 90; i++) p.step(1 / 60);
    expect(high.y).toBeCloseTo(0.5, 1);
    expect(p.top()).toBeCloseTo(1, 1);
  });

  it('rolls: a circle moving along the floor turns its angle', () => {
    const p = new CirclePile({ left: -10, right: 10, floor: 0, sleepSpeed: 0 });
    const b = p.add(0, 0.5, 0.5, { vx: 3 });
    for (let i = 0; i < 20; i++) p.step(1 / 60);
    expect(b.angle).toBeLessThan(-20);
  });
});
