/**
 * Ropes (src/runtime/rope.ts, hooked into the physics world and the script API) and pitched notes
 * (src/runtime/notes.ts, game.note): a body on a rope swings like a pendulum at the rope's length,
 * goes slack when closer, flies off on its speed when the rope is cut, and stays on its rope after a
 * hit; note names, MIDI numbers and Hz turn into the right frequencies.
 */
import { describe, expect, it } from 'vitest';
import { PhysicsWorld, type Body } from '../src/runtime/physics';
import { solveRope } from '../src/runtime/rope';
import { noteFreq } from '../src/runtime/notes';
import { attachPhysicsApi } from '../src/runtime/physics-api';
import type { Actor } from '../src/runtime/api';

function body(id: string, partial: Partial<Body>): Body {
  return {
    id, type: 'dynamic', shape: 'sphere', pos: [0, 0, 0], half: [0.5, 0.5, 0.5], radius: 0.25, height: 1, vel: [0, 0, 0],
    mass: 1, bounce: 0, friction: 0.5, drag: 0, gravityScale: 1, lockZ: true, enabled: true, kinematicVel: [0, 0, 0],
    grounded: false, touching: new Set(), ...partial,
  };
}
const dist = (b: Body, p: number[]) => Math.hypot(b.pos[0] - p[0], b.pos[1] - p[1], b.pos[2] - p[2]);

describe('ropes', () => {
  it('a body on a taut rope swings like a pendulum: same length, about the period 2π√(L/g), and up to the same height on the other side', () => {
    const w = new PhysicsWorld(); w.floorY = null; w.gravity = 9.81;
    const anchor = [0, 5, 0];
    const L = 2;
    const b = body('bob', { pos: [-2, 5, 0] });   // rope held out level to the left
    b.rope = { anchor: [0, 5, 0], length: L };
    w.add(b);
    let maxDev = 0, minY = Infinity, rightMaxY = -Infinity, firstReturn = -1;
    let prevVx = 0;
    for (let i = 0; i < 60 * 6; i++) {
      w.step(1 / 240); w.step(1 / 240); w.step(1 / 240); w.step(1 / 240);
      maxDev = Math.max(maxDev, Math.abs(dist(b, anchor) - L));
      minY = Math.min(minY, b.pos[1]);
      if (b.pos[0] > 0) rightMaxY = Math.max(rightMaxY, b.pos[1]);
      // Back at the left end: the swing turns round (vx from <= 0 to > 0 on the left side) the first time.
      if (firstReturn < 0 && i > 30 && b.pos[0] < 0 && prevVx < 0 && b.vel[0] >= 0) firstReturn = (i + 1) / 60;
      prevVx = b.vel[0];
    }
    expect(maxDev).toBeLessThan(0.01);
    expect(minY).toBeCloseTo(3, 1);                          // straight down, one rope length below
    expect(rightMaxY).toBeGreaterThan(4.6);                    // swings up the other side (little loss)
    // A 90° swing is about 18% slower than the small-angle period 2π√(L/g) ≈ 2.84 s.
    expect(firstReturn).toBeGreaterThan(2.84 * 1.05);
    expect(firstReturn).toBeLessThan(2.84 * 1.3);
  });

  it('a rope is slack when the body is closer than its length, and cutting it lets the body fly on', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const b = body('b', { pos: [0, 4, 0], vel: [3, 0, 0] });
    b.rope = { anchor: [0, 5, 0], length: 3 };
    w.add(b);
    for (let i = 0; i < 10; i++) w.step(1 / 60);
    // Still falling freely (1 m from the anchor, the rope is 3 m): x moved at 3 m/s.
    expect(b.pos[0]).toBeCloseTo(0.5, 2);
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(dist(b, [0, 5, 0])).toBeLessThanOrEqual(3 + 1e-6);
    const v = [...b.vel];
    b.rope = null;
    w.step(1 / 60);
    expect(b.vel[0]).toBeCloseTo(v[0], 5);                       // flies on with the speed it had
  });

  it('solveRope takes away only the outward speed and keeps the swing', () => {
    const b = { pos: [0, -3, 0] as [number, number, number], vel: [4, -2, 0] as [number, number, number], lockZ: true, rope: { anchor: [0, 0, 0] as [number, number, number], length: 2 } };
    expect(solveRope(b)).toBe(true);
    expect(b.pos).toEqual([0, -2, 0]);
    expect(b.vel[0]).toBe(4);
    expect(b.vel[1]).toBeCloseTo(0, 9);
    // Moving inwards: nothing taken.
    const c = { pos: [0, -2.5, 0] as [number, number, number], vel: [0, 3, 0] as [number, number, number], lockZ: true, rope: { anchor: [0, 0, 0] as [number, number, number], length: 2 } };
    solveRope(c);
    expect(c.vel[1]).toBe(3);
  });

  it('a swing that hits a wall stays on its rope', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const wall = body('wall', { type: 'static', shape: 'box', pos: [1.6, 3, 0], half: [0.2, 3, 1] });
    const b = body('b', { pos: [-2, 5, 0] });
    b.rope = { anchor: [0, 5, 0], length: 2 };
    w.add(wall); w.add(b);
    for (let i = 0; i < 120; i++) { w.step(1 / 60); expect(dist(b, [0, 5, 0])).toBeLessThan(2 + 0.02); }
    expect(b.pos[0]).toBeLessThan(1.4 + 1e-6);
  });

  it('the script API: ropeTo (length from the distance or given), roped, ropeLength (reel in), cutRope', () => {
    const b = body('b', { pos: [3, 0, 0] });
    const actor = { body: b, entity: { getRotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) } } as unknown as Actor & Record<string, unknown>;
    attachPhysicsApi(actor);
    const a = actor as unknown as { ropeTo(p: number[], l?: number): void; cutRope(): void; roped: boolean; ropeLength: number };
    expect(a.roped).toBe(false);
    a.ropeTo([0, 4, 0]);
    expect(a.roped).toBe(true);
    expect(a.ropeLength).toBeCloseTo(5, 6);
    a.ropeLength = 2.5;
    expect(b.rope!.length).toBe(2.5);
    a.ropeTo([0, 4, 9], 3);                      // 2D body: the anchor stays on its plane
    expect(b.rope!.anchor).toEqual([0, 4, 0]);
    expect(a.ropeLength).toBe(3);
    a.cutRope();
    expect(a.roped).toBe(false);
    expect(a.ropeLength).toBe(0);
  });
});

describe('pitched notes', () => {
  it('reads note names, MIDI numbers and Hz', () => {
    expect(noteFreq('A4')).toBeCloseTo(440, 6);
    expect(noteFreq('C4')).toBeCloseTo(261.626, 2);
    expect(noteFreq('C#4')).toBeCloseTo(277.183, 2);
    expect(noteFreq('Db4')).toBeCloseTo(277.183, 2);
    expect(noteFreq('a3')).toBeCloseTo(220, 6);
    expect(noteFreq('B-1')).toBeCloseTo(15.434, 2);
    expect(noteFreq(69)).toBeCloseTo(440, 6);
    expect(noteFreq(60)).toBeCloseTo(261.626, 2);
    expect(noteFreq(330)).toBe(330);
    expect(noteFreq('69')).toBeCloseTo(440, 6);
    expect(noteFreq('H2')).toBeNull();
    expect(noteFreq('')).toBeNull();
    expect(noteFreq(-3)).toBeNull();
  });
});
