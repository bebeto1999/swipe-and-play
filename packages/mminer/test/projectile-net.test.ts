/**
 * A shot that comes to rest on top of the net (a thin static object above the floor) drops off to
 * the side it came from instead of hanging there forever.
 */
import { describe, expect, it } from 'vitest';
import { BUILTINS, builtinDefaults } from '../src/runtime/builtins';
import { PhysicsWorld, type Body } from '../src/runtime/physics';
import type { Actor, GameApi } from '../src/runtime/api';
import type { Vec3 } from '../src/core/schema';

function body(id: string, partial: Partial<Body>): Body {
  return {
    id, type: 'dynamic', shape: 'sphere', pos: [0, 0, 0], half: [0.5, 0.5, 0.5], radius: 0.5, height: 1, vel: [0, 0, 0],
    mass: 1, bounce: 0.3, friction: 0.5, drag: 0, gravityScale: 1, lockZ: false, enabled: true, kinematicVel: [0, 0, 0],
    grounded: false, touching: new Set(), ...partial,
  };
}

function fakeActor(b: Body): Actor {
  const handlers: Record<string, Array<(...a: unknown[]) => void>> = {};
  const a = {
    id: b.id, name: b.id, body: b, speedScale: 1,
    get position(): Vec3 { return [...b.pos] as Vec3; },
    setPosition(x: number, y: number, z: number) { b.pos = [x, y, z]; },
    on(e: string, fn: (...a: unknown[]) => void) { (handlers[e] ??= []).push(fn); },
    emit(e: string, ...args: unknown[]) { for (const fn of handlers[e] ?? []) fn(...args); },
  };
  return a as unknown as Actor;
}

describe('projectile on the net', () => {
  it('drops back to the side it came from and lands', () => {
    const lands: Vec3[] = [];
    const w = new PhysicsWorld({ land: (b) => { lands.push([...b.pos] as Vec3); (b.userData as Actor).emit('land'); } });
    w.floorY = 0;
    const net = body('net', { type: 'static', shape: 'box', pos: [0, 1.5, 0], half: [3, 0.02, 0.05], bounce: 0 });
    const shuttle = body('shuttle', { pos: [0, 2.2, 0.3], radius: 0.06, bounce: 0, friction: 1 });
    const actors = [fakeActor(net), fakeActor(shuttle)];
    shuttle.userData = actors[1];
    w.add(net); w.add(shuttle);
    let time = 0;
    const game = { actors, get time() { return time; }, floorY: 0, gravity: 9.81, sound() {}, find: () => null, marker: () => null } as unknown as GameApi;
    const def = BUILTINS.projectile;
    const inst = def.create(actors[1], builtinDefaults('projectile'), game);
    for (const [k, fn] of Object.entries(inst.api ?? {})) (actors[1] as unknown as Record<string, unknown>)[k] = fn;
    inst.start?.();
    // Launched toward -z, it falls straight onto the net tape and stops on it.
    (actors[1]['launch'] as (d: Vec3, s: number) => void)([0, 0, -1], 0.9);
    let rested = 0;
    for (let i = 0; i < 60 * 4 && !lands.length; i++) {
      w.step(1 / 60); time += 1 / 60;
      inst.update?.(1 / 60);
      if (shuttle.touching.has('net')) rested++;
    }
    expect(rested).toBeGreaterThan(5); // it did sit on the net for a while
    expect(lands.length).toBe(1);
    expect(lands[0][2]).toBeGreaterThan(0); // came from +z, drops back on the +z side
    expect(actors[1]['inFlight']).toBe(false);
  });
});
