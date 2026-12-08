/**
 * Engine fixes after the AI game maker test round: heading (yaw) past 90°, car driving where it faces,
 * Spawner timing and speed factor, setSpeedScale absolute, 2D contacts that ignore z, the action editor.
 */
import { describe, expect, it } from 'vitest';
import * as pc from 'playcanvas';
import type { SceneObject } from '@sap/mminer/core/schema';
import { Actor, headingOf, type GameApi, type GameHooks } from '@sap/mminer/runtime/api';
import type { Built } from '@sap/mminer/runtime/world';
import { BUILTINS, builtinDefaults } from '@sap/mminer/runtime/builtins';
import { PhysicsWorld, type Body } from '@sap/mminer/runtime/physics';
import { describeAction } from '@sap/mminer/runtime/rules';
import { ACTIONS, actionFields } from '@/studio/logic/catalog';

const hooks: GameHooks = { log: () => {}, destroyActor: (a) => { a.dead = true; }, now: () => 0 };
let nextId = 0;
function actor(name = 'Kart', kind = 'primitive'): Actor {
  const obj = { id: `e${++nextId}`, name, kind, parent: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, tags: [], behaviours: [] } as unknown as SceneObject;
  const entity = new pc.Entity(name);
  const built = { obj, entity, collider: { shape: 'box', half: [0.5, 0.5, 0.5], radius: 0.5, height: 1, offset: [0, 0, 0] }, dispose: () => entity.destroy() } as unknown as Built;
  return new Actor(built, hooks);
}

describe('heading (yaw)', () => {
  it('reads back every heading, also past ±90°', () => {
    const a = actor();
    for (const y of [0, 45, 89, 91, 120, 179, -179, -120, -91, -45]) {
      a.yaw = y;
      expect(a.yaw).toBeCloseTo(y, 3);
      const f = a.entity.getRotation().transformVector(new pc.Vec3(0, 0, 1));
      expect(Math.atan2(f.x, f.z) * 180 / Math.PI).toBeCloseTo(y, 3);
    }
  });

  it('keeps turning through 90° in small steps (no lock at 89°)', () => {
    const a = actor();
    for (let i = 0; i < 400; i++) a.yaw = a.yaw + 1;
    // 400 steps of 1° = 40° past a full turn.
    expect(a.yaw).toBeCloseTo(40, 2);
  });

  it('keeps a tilt when the heading changes', () => {
    const a = actor();
    a.setRotation(20, 0, 0);
    a.yaw = 150;
    expect(a.yaw).toBeCloseTo(150, 3);
    const up = a.entity.getRotation().transformVector(new pc.Vec3(0, 1, 0));
    expect(Math.acos(up.y) * 180 / Math.PI).toBeCloseTo(20, 2);
  });

  it('faceTowards points behind and to the side', () => {
    const a = actor();
    a.faceTowards([-1, 0, -1]);
    expect(a.yaw).toBeCloseTo(-135, 3);
    expect(headingOf(a.entity.getRotation())).toBeCloseTo(-135, 3);
  });

  it('forward() is the front the heading names (+Z at yaw 0), for any heading', () => {
    const a = actor();
    for (const y of [0, 90, 180, -90, 135]) {
      a.yaw = y;
      const f = a.forward();
      expect(f[0]).toBeCloseTo(Math.sin(y * Math.PI / 180), 4);
      expect(f[2]).toBeCloseTo(Math.cos(y * Math.PI / 180), 4);
    }
    a.faceTowards([3, 0, 4]);
    const f = a.forward();
    expect(f[0]).toBeCloseTo(0.6, 4);
    expect(f[2]).toBeCloseTo(0.8, 4);
  });

  it('a camera faces a point with its view (its -Z), pitch included, and forward() is where it looks', () => {
    const cam = actor('Camera', 'camera');
    cam.setPosition(0, 3, 6);
    cam.faceTowards([0, 0, 0]);
    const f = cam.forward();
    const l = Math.hypot(3, 6);
    expect(f[0]).toBeCloseTo(0, 4);
    expect(f[1]).toBeCloseTo(-3 / l, 4);
    expect(f[2]).toBeCloseTo(-6 / l, 4);
  });
});

function fakeGame(keys: Set<string>): GameApi {
  return { input: { pointer: { x: 0, y: 0, down: false }, keys }, screen: { width: 400, height: 800 } } as unknown as GameApi;
}

describe('car driving', () => {
  it('steers past 90° and drives where it faces', () => {
    const car = actor();
    const keys = new Set<string>(['ArrowLeft']);
    const s = { ...builtinDefaults('carDrive'), steer: 90, grip: 1 };
    const inst = BUILTINS.carDrive.create(car, s, fakeGame(keys));
    // 1.5 s of acceleration straight, then 2.2 s turning left at 90°/s ≈ 198°.
    keys.clear();
    for (let i = 0; i < 90; i++) inst.update!(1 / 60);
    keys.add('ArrowLeft');
    for (let i = 0; i < 132; i++) inst.update!(1 / 60);
    keys.clear();
    const heading = car.yaw;
    expect(Math.abs(heading)).toBeGreaterThan(150);
    const before = car.position;
    for (let i = 0; i < 30; i++) inst.update!(1 / 60);
    const after = car.position;
    const dx = after[0] - before[0], dz = after[2] - before[2];
    const moved = Math.atan2(dx, dz) * 180 / Math.PI;
    expect(Math.abs(((moved - heading + 540) % 360) - 180)).toBeLessThan(5);
  });
});

describe('spawner', () => {
  function spawnerWorld() {
    const me = actor('Spawner');
    const copies: Actor[] = [];
    const game = {
      spawn: () => { const c = actor('Hazard copy'); copies.push(c); return c; },
    } as unknown as GameApi;
    return { me, copies, game };
  }

  it('never gets a zero or negative interval, even with timing randomness above 1', () => {
    const { me, copies, game } = spawnerWorld();
    const s = { ...builtinDefaults('spawner'), every: 0.5, jitter: 5, max: 1000, template: 'Hazard' };
    const inst = BUILTINS.spawner.create(me, s, game);
    for (let i = 0; i < 600; i++) inst.update!(1 / 60); // 10 s
    // At most one wave per 0.1 s (plus the first at 0).
    expect(copies.length).toBeLessThanOrEqual(101);
    expect(copies.length).toBeGreaterThan(5);
  });

  it('moves launched copies at their speed factor', () => {
    const { me, copies, game } = spawnerWorld();
    const s = { ...builtinDefaults('spawner'), every: 100, vz: 2, template: 'Hazard' };
    const inst = BUILTINS.spawner.create(me, s, game);
    inst.update!(1 / 60);
    expect(copies.length).toBe(1);
    const c = copies[0];
    const z0 = c.z;
    for (let i = 0; i < 60; i++) inst.update!(1 / 60);
    const slow = c.z - z0;
    c.speedScale = 3;
    const z1 = c.z;
    for (let i = 0; i < 60; i++) inst.update!(1 / 60);
    expect(slow).toBeCloseTo(2, 1);
    expect(c.z - z1).toBeCloseTo(6, 1);
  });

  it('stops its waves at speed factor 0', () => {
    const { me, copies, game } = spawnerWorld();
    me.speedScale = 0;
    const s = { ...builtinDefaults('spawner'), every: 0.5, delay: 0.2, template: 'Hazard' };
    const inst = BUILTINS.spawner.create(me, s, game);
    for (let i = 0; i < 120; i++) inst.update!(1 / 60);
    expect(copies.length).toBe(0);
  });
});

describe('setSpeedScale absolute', () => {
  it('the catalogue has the absolute switch and the editor relabels the factor', () => {
    expect(ACTIONS.setSpeedScale.fields.find((f) => f.key === 'absolute')?.default).toBe(false);
    const mult = actionFields({ type: 'setSpeedScale', params: { target: 'tag:hazard', factor: 1.1 } });
    expect(mult.find((f) => f.key === 'factor')?.label).toBe('Multiply by');
    const abs = actionFields({ type: 'setSpeedScale', params: { target: 'tag:hazard', factor: 0, absolute: true } });
    expect(abs.find((f) => f.key === 'factor')?.label).toBe('Set to');
    expect(abs.find((f) => f.key === 'factor')?.min).toBe(0);
  });

  it('describes both forms', () => {
    expect(describeAction({ type: 'setSpeedScale', params: { target: 'Hazard', factor: 1.2 } })).toContain('+ 20%');
    expect(describeAction({ type: 'setSpeedScale', params: { target: 'Hazard', factor: 2, absolute: true } })).toContain('2× normal');
    expect(describeAction({ type: 'setSpeedScale', params: { target: 'Hazard', factor: 0, absolute: true } })).toContain('Stop');
  });
});

function body(id: string, partial: Partial<Body>): Body {
  return {
    id, type: 'dynamic', shape: 'box', pos: [0, 0, 0], half: [0.5, 0.5, 0.5], radius: 0.5, height: 1, vel: [0, 0, 0],
    mass: 1, bounce: 0, friction: 0.5, drag: 0, gravityScale: 1, lockZ: false, enabled: true, kinematicVel: [0, 0, 0],
    grounded: false, touching: new Set(), ...partial,
  };
}

describe('2D contacts ignore z', () => {
  for (const shape of ['box', 'capsule', 'sphere'] as const) {
    it(`a ${shape} hero on another z layer stands on the ground in a 2D scene`, () => {
      const w = new PhysicsWorld();
      w.floorY = null;
      w.flat2d = true;
      const ground = body('ground', { type: 'static', pos: [0, -0.5, 0], half: [10, 0.5, 0.05] });
      const hero = body('hero', { shape, pos: [0, 2, 1.5], half: [0.3, 0.5, 0.05], radius: 0.3, height: 1 });
      w.add(ground); w.add(hero);
      for (let i = 0; i < 180; i++) w.step(1 / 60);
      const bottom = shape === 'box' ? hero.half[1] : shape === 'capsule' ? 0.5 : 0.3;
      expect(hero.pos[1] - bottom).toBeGreaterThan(-0.05);
      expect(hero.grounded).toBe(true);
      expect(hero.pos[2]).toBeCloseTo(1.5, 5); // never pushed along z
    });
  }

  it('thin sprites side by side are pushed apart sideways, not along z', () => {
    const w = new PhysicsWorld();
    w.floorY = 0;
    w.flat2d = true;
    const wall = body('wall', { type: 'static', pos: [1, 1, -0.3], half: [0.5, 1, 0.01] });
    const hero = body('hero', { pos: [0.3, 0.5, 0.2], half: [0.4, 0.5, 0.01], vel: [2, 0, 0] });
    w.add(wall); w.add(hero);
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    expect(hero.pos[0]).toBeLessThan(0.11);
    expect(hero.pos[2]).toBeCloseTo(0.2, 5);
  });

  it('a 3D scene still separates by z', () => {
    const w = new PhysicsWorld();
    w.floorY = null;
    const ground = body('ground', { type: 'static', pos: [0, -0.5, 0], half: [10, 0.5, 0.05] });
    const hero = body('hero', { pos: [0, 2, 1.5] });
    w.add(ground); w.add(hero);
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(hero.pos[1]).toBeLessThan(0);
  });
});
