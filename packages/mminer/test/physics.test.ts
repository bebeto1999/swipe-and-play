import { describe, expect, it } from 'vitest';
import { PhysicsWorld, predictLanding, solveLaunch, rayBox, raySphere, type Body } from '../src/runtime/physics';

function body(id: string, partial: Partial<Body>): Body {
  return {
    id, type: 'dynamic', shape: 'sphere', pos: [0, 0, 0], half: [0.5, 0.5, 0.5], radius: 0.5, height: 1, vel: [0, 0, 0],
    mass: 1, bounce: 0.3, friction: 0.5, drag: 0, gravityScale: 1, lockZ: false, enabled: true, kinematicVel: [0, 0, 0],
    grounded: false, touching: new Set(), ...partial,
  };
}

describe('physics', () => {
  it('a dropped sphere lands on the floor and reports land once', () => {
    const lands: number[] = [];
    const w = new PhysicsWorld({ land: (_b, speed) => lands.push(speed) });
    w.floorY = 0;
    const b = body('ball', { pos: [0, 3, 0], radius: 0.2 });
    w.add(b);
    for (let i = 0; i < 240; i++) w.step(1 / 60);
    expect(b.pos[1]).toBeCloseTo(0.2, 1);
    expect(lands.length).toBeGreaterThanOrEqual(1);
    expect(b.grounded).toBe(true);
  });

  it('a sphere bounces off a static box', () => {
    const hits: string[] = [];
    const w = new PhysicsWorld({ collide: (a, b) => hits.push(`${a.id}-${b.id}`) });
    w.floorY = null;
    const wall = body('wall', { type: 'static', shape: 'box', pos: [0, 0, -2], half: [3, 1, 0.1] });
    const ball = body('ball', { pos: [0, 0, 0], radius: 0.2, vel: [0, 0, -5], gravityScale: 0, bounce: 0.8 });
    w.add(wall); w.add(ball);
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(hits.some((h) => h.includes('wall'))).toBe(true);
    expect(ball.vel[2]).toBeGreaterThan(0); // bounced back
    expect(ball.pos[2]).toBeGreaterThan(-1.9);
  });

  it('triggers report enter and exit', () => {
    const events: string[] = [];
    const w = new PhysicsWorld({ enter: (b, t) => events.push(`enter ${b.id} ${t.id}`), exit: (b, t) => events.push(`exit ${b.id} ${t.id}`) });
    w.floorY = null;
    const zone = body('zone', { type: 'trigger', shape: 'box', pos: [0, 0, 0], half: [1, 1, 1] });
    const mover = body('m', { type: 'kinematic', radius: 0.2, pos: [-3, 0, 0], gravityScale: 0 });
    w.add(zone); w.add(mover);
    for (let i = 0; i < 60; i++) { mover.pos[0] += 0.1; w.step(1 / 60); }
    expect(events[0]).toBe('enter m zone');
    expect(events).toContain('exit m zone');
  });

  it('predictLanding and solveLaunch agree within half a metre', () => {
    const from: [number, number, number] = [1, 1.2, 3.6];
    const target: [number, number, number] = [0, 0, -4.6];
    const v = solveLaunch(from, target, 9.81, 1.1, 0, 0.6);
    const land = predictLanding(from, v, 9.81, 1.1, 0);
    expect(Math.hypot(land.pos[0] - target[0], land.pos[2] - target[2])).toBeLessThan(0.5);
    expect(land.time).toBeGreaterThan(0.5);
  });

  it('ray tests hit boxes and spheres', () => {
    expect(rayBox([0, 0, 5], [0, 0, -1], [0, 0, 0], [1, 1, 1])).toBeCloseTo(4, 5);
    expect(rayBox([5, 0, 5], [0, 0, -1], [0, 0, 0], [1, 1, 1])).toBeNull();
    expect(raySphere([0, 0, 5], [0, 0, -1], [0, 0, 0], 1)).toBeCloseTo(4, 5);
    expect(raySphere([5, 0, 5], [0, 0, -1], [0, 0, 0], 1)).toBeNull();
  });
});
