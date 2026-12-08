/**
 * Rotated colliders (ramps, 45° walls, rotated triggers), tumbling bodies, hinges and the
 * sort-and-sweep broadphase (same results as checking every pair).
 */
import { describe, expect, it } from 'vitest';
import { PhysicsWorld, boxCorners, rayOrientedBox, rayTriangle, setBodyRotation, worldPointToBody, bodyPointToWorld, type Body } from '../src/runtime/physics';
import { benchLevel } from './helpers/physics-level';

function body(id: string, partial: Partial<Body>): Body {
  return {
    id, type: 'dynamic', shape: 'sphere', pos: [0, 0, 0], half: [0.5, 0.5, 0.5], radius: 0.5, height: 1, vel: [0, 0, 0],
    mass: 1, bounce: 0.3, friction: 0.5, drag: 0, gravityScale: 1, lockZ: false, enabled: true, kinematicVel: [0, 0, 0],
    grounded: false, touching: new Set(), ...partial,
  };
}
const rotZ = (b: Body, deg: number) => { const a = deg * Math.PI / 360; setBodyRotation(b, 0, 0, Math.sin(a), Math.cos(a)); return b; };
const angleZ = (b: Body) => { const q = b.rot ?? [0, 0, 0, 1]; return 2 * Math.atan2(q[2], q[3]) * 180 / Math.PI; };
const run = (w: PhysicsWorld, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) w.step(1 / 60); };

describe('rotated colliders', () => {
  it('a ball rolls down a 30° ramp along its surface instead of sitting on its bounding box', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const ramp = rotZ(body('ramp', { type: 'static', shape: 'box', pos: [0, 0, 0], half: [4, 0.2, 1] }), -30);
    const ball = body('ball', { pos: [-2, 1.6, 0], radius: 0.25, bounce: 0, lockZ: true });
    w.add(ramp); w.add(ball);
    run(w, 1.2);
    // Still on the ramp surface (centre one radius above it) and well down the slope.
    const local = worldPointToBody(ramp, ball.pos);
    expect(local[1]).toBeGreaterThan(0.2 + 0.25 - 0.06);
    expect(local[1]).toBeLessThan(0.2 + 0.25 + 0.06);
    expect(ball.pos[0]).toBeGreaterThan(-1);
    expect(ball.vel[0]).toBeGreaterThan(1);
    expect(ball.vel[1]).toBeLessThan(0);
  });

  it('a 45° wall deflects a ball along its face (an axis-aligned box would bounce it straight back)', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const wall = rotZ(body('wall', { type: 'static', shape: 'box', pos: [2, 0, 0], half: [1, 1, 1] }), 45);
    const ball = body('ball', { pos: [0, -0.4, 0], radius: 0.2, vel: [5, 0, 0], gravityScale: 0, bounce: 0.8 });
    w.add(wall); w.add(ball);
    run(w, 0.6);
    expect(ball.vel[1]).toBeLessThan(-1); // the lower-left face faces down-left: the ball glances downward
  });

  it('a dynamic box lands flat on a rotated static box (oriented boxes on both sides)', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const ramp = rotZ(body('ramp', { type: 'static', shape: 'box', pos: [0, 0, 0], half: [3, 0.2, 1] }), 20);
    const crate = body('crate', { shape: 'box', pos: [0, 2, 0], half: [0.3, 0.3, 0.3], bounce: 0, friction: 1 });
    w.add(ramp); w.add(crate);
    run(w, 0.5);
    // Centre stays above the slanted top face, not inside the ramp.
    expect(worldPointToBody(ramp, crate.pos)[1]).toBeGreaterThan(0.2 + 0.25);
  });

  it('rotated triggers only fire inside the turned shape', () => {
    const events: string[] = [];
    const w = new PhysicsWorld({ enter: (b, t) => events.push(`${b.id}>${t.id}`) }); w.floorY = null;
    // A thin diagonal strip through the origin.
    w.add(rotZ(body('strip', { type: 'trigger', shape: 'box', pos: [0, 0, 0], half: [3, 0.1, 1] }), 45));
    w.add(body('corner', { type: 'kinematic', pos: [1.8, -1.8, 0], radius: 0.1 })); // inside the AABB, far from the strip
    w.add(body('onIt', { type: 'kinematic', pos: [1.5, 1.5, 0], radius: 0.1 }));
    w.step(1 / 60);
    expect(events).toEqual(['onIt>strip']);
  });

  it('90° turns keep the fast axis-aligned path with swapped extents', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const post = rotZ(body('post', { type: 'static', shape: 'box', pos: [0, 0, 0], half: [2, 0.1, 0.5] }), 90);
    expect(post._obb).toBe(false);
    const ball = body('ball', { pos: [-1, 1.5, 0], radius: 0.2, vel: [4, 0, 0], gravityScale: 0, bounce: 1 });
    w.add(post); w.add(ball);
    run(w, 0.5);
    expect(ball.vel[0]).toBeLessThan(0); // hit the standing post at y = 1.5
  });

  it('ray tests see rotated boxes and triangles', () => {
    const a = Math.PI / 8; // 45° about z
    const b = rotZ(body('b', { shape: 'box', half: [2, 0.1, 0.1] }), 45);
    expect(rayOrientedBox([1, 1, 5], [0, 0, -1], [0, 0, 0], b.half, b._m!)).toBeCloseTo(4.9, 3);
    expect(rayOrientedBox([1, -1, 5], [0, 0, -1], [0, 0, 0], b.half, b._m!)).toBeNull();
    void a;
    expect(rayTriangle([0.2, 0.2, 5], [0, 0, -1], [0, 0, 0], [1, 0, 0], [0, 1, 0])).toBeCloseTo(5, 5);
    expect(rayTriangle([0.8, 0.8, 5], [0, 0, -1], [0, 0, 0], [1, 0, 0], [0, 1, 0])).toBeNull();
  });
});

describe('tumbling', () => {
  it('a box dropped on its corner tips over and comes to rest flat', () => {
    const w = new PhysicsWorld(); w.floorY = 0;
    const box = rotZ(body('box', { shape: 'box', pos: [0, 1.5, 0], half: [0.6, 0.2, 0.3], tumble: true, angVel: [0, 0, 0], bounce: 0.1, lockZ: true }), 30);
    w.add(box);
    run(w, 4);
    const a = ((angleZ(box) % 90) + 90) % 90;
    expect(Math.min(a, 90 - a)).toBeLessThan(3);
    expect(Math.abs(box.angVel![2])).toBeLessThan(0.1);
    expect(Math.min(...boxCorners(box).map((c) => c[1]))).toBeGreaterThan(-0.02);
  });

  it('an off-centre hit sets a plate spinning and it slides off the edge it overhangs', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    w.add(body('ledge', { type: 'static', shape: 'box', pos: [0, 0, 0], half: [0.5, 0.5, 0.5] }));
    const plate = body('plate', { shape: 'box', pos: [0.9, 0.8, 0], half: [0.6, 0.05, 0.3], tumble: true, angVel: [0, 0, 0], bounce: 0, lockZ: true });
    setBodyRotation(plate, 0, 0, 0, 1);
    w.add(plate);
    run(w, 0.6);
    expect(Math.abs(angleZ(plate))).toBeGreaterThan(10); // tipped over the ledge corner
    run(w, 1.5);
    expect(plate.pos[1]).toBeLessThan(-1); // and fell off
  });

  it('a tumbled box comes fully to rest (no endless rocking) on the floor and on a static box', () => {
    for (const onBox of [false, true]) {
      const w = new PhysicsWorld(); w.floorY = onBox ? null : 0;
      if (onBox) w.add(body('table', { type: 'static', shape: 'box', pos: [0, -0.5, 0], half: [3, 0.5, 1] }));
      const crate = rotZ(body('crate', { shape: 'box', pos: [0, 1.2, 0], half: [0.4, 0.4, 0.4], tumble: true, angVel: [0, 0, 6], vel: [2, 3, 0], bounce: 0.1, lockZ: true }), 20);
      w.add(crate);
      run(w, 5);
      const moving: number[] = [];
      for (let i = 0; i < 60; i++) { w.step(1 / 60); moving.push(Math.abs(crate.angVel![2]) + Math.hypot(crate.vel[0], crate.vel[1])); }
      expect(Math.max(...moving)).toBeLessThan(0.02);
      const a = ((angleZ(crate) % 90) + 90) % 90;
      expect(Math.min(a, 90 - a)).toBeLessThan(2);
    }
  });

  it('a body without "Can tumble" stays upright (old behaviour)', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    w.add(body('ledge', { type: 'static', shape: 'box', pos: [0, 0, 0], half: [0.5, 0.5, 0.5] }));
    const plate = body('plate', { shape: 'box', pos: [0.9, 0.8, 0], half: [0.6, 0.05, 0.3], bounce: 0 });
    w.add(plate);
    run(w, 1);
    expect(plate.rot).toBeUndefined();
    expect(plate.pos[1]).toBeCloseTo(0.55, 1); // rests on the ledge
  });

  it('spin set from outside turns the body and slows down with spin damping', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const b = body('b', { shape: 'box', half: [0.5, 0.1, 0.1], gravityScale: 0, tumble: true, angVel: [0, 0, Math.PI], angDamp: 0.5, lockZ: true });
    w.add(b);
    run(w, 0.5);
    expect(angleZ(b)).toBeGreaterThan(60);
    expect(b.angVel![2]).toBeLessThan(Math.PI * 0.8);
  });
});

describe('hinges', () => {
  it('a plate pinned at one end swings down around the pin and keeps its pivot in place', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const plate = body('plate', { shape: 'box', pos: [1, 2, 0], half: [1, 0.1, 0.1], tumble: true, angVel: [0, 0, 0], angDamp: 1.5, lockZ: true });
    setBodyRotation(plate, 0, 0, 0, 1);
    plate.pin = { anchor: [0, 2, 0], local: [-1, 0, 0] };
    w.add(plate);
    let lowest = 2;
    for (let i = 0; i < 60 * 6; i++) {
      w.step(1 / 60);
      lowest = Math.min(lowest, plate.pos[1]);
      const pivot = bodyPointToWorld(plate, [-1, 0, 0]);
      expect(Math.hypot(pivot[0], pivot[1] - 2)).toBeLessThan(1e-6);
    }
    expect(lowest).toBeLessThan(1.1); // swung through the bottom
    // Damped: hangs straight below the pin.
    expect(plate.pos[0]).toBeCloseTo(0, 1);
    expect(plate.pos[1]).toBeCloseTo(1, 1);
  });

  it('unpinning lets the plate fall freely, keeping its swing', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const plate = body('plate', { shape: 'box', pos: [1, 2, 0], half: [1, 0.1, 0.1], tumble: true, angVel: [0, 0, 0], lockZ: true });
    plate.pin = { anchor: [0, 2, 0], local: [-1, 0, 0] };
    w.add(plate);
    run(w, 0.3);
    const spin = plate.angVel![2];
    expect(Math.abs(spin)).toBeGreaterThan(0.5);
    plate.pin = null;
    const y = plate.pos[1];
    run(w, 0.5);
    expect(plate.pos[1]).toBeLessThan(y - 0.8);
    expect(Math.abs(angleZ(plate))).toBeGreaterThan(5);
  });

  it('a 3D pendulum (no 2D lock) also keeps its pivot', () => {
    const w = new PhysicsWorld(); w.floorY = null;
    const bob = body('bob', { shape: 'box', pos: [0, 1, 1], half: [0.2, 0.2, 0.2], tumble: true, angVel: [0, 0, 0] });
    bob.pin = { anchor: [0, 2, 0], local: [0, 1, -1] };
    w.add(bob);
    run(w, 2);
    const pivot = bodyPointToWorld(bob, [0, 1, -1]);
    expect(Math.hypot(pivot[0], pivot[1] - 2, pivot[2])).toBeLessThan(1e-6);
    expect(Math.hypot(bob.pos[0], bob.pos[1] - 2, bob.pos[2])).toBeCloseTo(Math.SQRT2, 3);
  });
});

describe('broadphase', () => {
  const record = (broad: boolean) => {
    const ev: string[] = [];
    const w = new PhysicsWorld({ enter: (b, t) => ev.push(`e ${b.id} ${t.id}`), exit: (b, t) => ev.push(`x ${b.id} ${t.id}`), collide: (a, b) => ev.push(`c ${a.id} ${b.id}`), land: (b) => ev.push(`l ${b.id}`) });
    w.broadphase = broad;
    benchLevel(w);
    w.add(body('ramp', { type: 'static', shape: 'box', pos: [10, 4, 0], half: [3, 0.2, 1] }));
    rotZ(w.get('ramp')!, -25);
    for (let i = 0; i < 240; i++) w.step(1 / 60);
    return { ev, pos: [...w.bodies.values()].map((b) => b.pos.map((v) => v.toFixed(6)).join(',')) };
  };

  it('gives the same events and positions as checking every pair', () => {
    const a = record(true), b = record(false);
    expect(a.ev.length).toBeGreaterThan(50);
    expect(a.ev).toEqual(b.ev);
    expect(a.pos).toEqual(b.pos);
  });

  it('checks far fewer pairs on a 300-body level', () => {
    const w = new PhysicsWorld(); benchLevel(w);
    w.step(1 / 60);
    const broad = w.lastPairChecks;
    w.broadphase = false; w.step(1 / 60);
    const all = w.lastPairChecks;
    expect(all).toBeGreaterThan(10000);
    expect(broad).toBeLessThan(all / 20);
  });
});

describe('script API for spin and hinges', () => {
  it('setSpin, addSpin, pinAt, unpin and pinned work on a dynamic body', async () => {
    const { attachPhysicsApi } = await import('../src/runtime/physics-api');
    const b = body('p', { shape: 'box', pos: [1, 2, 0], half: [1, 0.1, 0.1], lockZ: true });
    const actor: Record<string, unknown> = { body: b, entity: { getRotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) } };
    attachPhysicsApi(actor as never);
    const call = (k: string, ...a: unknown[]) => (actor[k] as (...x: unknown[]) => unknown)(...a);
    call('setSpin', 90);
    expect(b.tumble).toBe(true);
    expect(b.angVel![2]).toBeCloseTo(Math.PI / 2, 6);
    call('addSpin', 10, 20, 90); // 2D body: only the view axis
    expect((actor.angularVelocity as number[])[2]).toBeCloseTo(180, 6);
    expect((actor.angularVelocity as number[])[0]).toBe(0);
    call('pinAt', [0, 2, 0]);
    expect(actor.pinned).toBe(true);
    expect(b.pin!.local).toEqual([-1, 0, 0]);
    call('unpin');
    expect(actor.pinned).toBe(false);
    // Static bodies ignore it.
    const s = body('s', { type: 'static', shape: 'box' });
    const other: Record<string, unknown> = { body: s, entity: { getRotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) } };
    attachPhysicsApi(other as never);
    (other.setSpin as (z: number) => void)(90);
    expect(s.tumble).toBeUndefined();
  });
});
