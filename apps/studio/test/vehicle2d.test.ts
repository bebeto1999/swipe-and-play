/**
 * The side-view vehicle world (src/runtime/vehicle2d.ts): a car rests on its springs, drives, brakes
 * and reverses, climbs a slope, passes up through one-sided ground but not through a box, rides a
 * moving platform and a lift, tips a seesaw, breaks a crumbling plank, goes round a loop and out,
 * spins in the air from lean and reports flips and a head hit; the ground queries and the frame-rate
 * independence hold; scripts reach it as game.world2d.
 */
import { describe, expect, it } from 'vitest';
import { World2D, createWorld2D, type Pt, type VehicleSpec } from '@sap/mminer/runtime/vehicle2d';
import { API_DOC } from '@/ai/api-doc.js';

const carSpec = (x: number, y: number, extra: Partial<VehicleSpec> = {}): VehicleSpec => ({
  x, y, mass: 220, size: [2.6, 0.9],
  circles: [[-1.2, 0.1, 0.35], [1.2, 0.1, 0.35], [-0.6, 0.55, 0.3], [0.5, 0.55, 0.3], [0, 1.05, 0.28, 'head']],
  wheels: [{ x: -0.95, y: -0.45, radius: 0.45 }, { x: 0.95, y: -0.45, radius: 0.45 }],
  motor: { speed: 18, torque: 700 },
  tilt: { air: 700, max: 320 },
  ...extra,
});

function run(w: World2D, seconds: number, each?: (i: number) => void) {
  for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(i); w.step(1 / 60); }
}

describe('World2D vehicles', () => {
  it('rests on its springs on flat ground, wheels down, chassis level', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-20, 0], [20, 0]]);
    const car = w.addVehicle(carSpec(0, 1.5));
    run(w, 2);
    expect(car.grounded).toBe(true);
    expect(car.wheels.every((q) => q.grounded)).toBe(true);
    expect(Math.abs(car.angle)).toBeLessThan(1);
    expect(Math.abs(car.x)).toBeLessThan(0.05);
    // Wheel centres one radius over the ground; the springs are a little compressed.
    for (const q of car.wheels) { expect(q.y).toBeCloseTo(0.45, 1); expect(q.travel).toBeLessThan(0); expect(q.travel).toBeGreaterThan(-0.1); }
    expect(car.y).toBeGreaterThan(0.8);
  });

  it('drives to its top speed, brakes to a stop and reverses; wheels spin as it rolls', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-50, 0], [400, 0]]);
    const car = w.addVehicle(carSpec(0, 1));
    run(w, 4, () => car.control(1));
    expect(car.speed).toBeGreaterThan(17);
    expect(car.wheels[0].angle).toBeLessThan(-360);         // rolling forward = clockwise
    let slow = 99;
    run(w, 2, () => { car.control(-1); slow = Math.min(slow, Math.abs(car.speed)); });
    expect(slow).toBeLessThan(0.5);                          // braked to a stop (then backs up)
    const x = car.x;
    run(w, 2, () => car.control(-1));
    expect(car.x).toBeLessThan(x - 2);                       // reversing
    run(w, 8, () => car.control(0));
    expect(Math.abs(car.speed)).toBeLessThan(0.2);           // no input: it rolls out and holds still
  });

  it('a launch lifts the nose (motor torque reacts on the chassis)', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-50, 0], [400, 0]]);
    const car = w.addVehicle(carSpec(0, 1, { motor: { speed: 20, torque: 1400 } }));
    run(w, 1);
    let maxUp = 0;
    run(w, 0.6, () => { car.control(1); maxUp = Math.max(maxUp, car.angle); });
    expect(maxUp).toBeGreaterThan(1);
  });

  it('climbs a 20° slope at speed', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-20, 0], [20, 0], [80, 22], [120, 22]]);
    const car = w.addVehicle(carSpec(0, 1));
    run(w, 7, () => car.control(1));
    expect(car.x).toBeGreaterThan(80);
    expect(car.y).toBeGreaterThan(22);
  });

  it('passes up through one-sided ground from below, but not through a box', () => {
    const w = new World2D({ gravity: 0 });
    const shelf = w.addGround([[-5, 3], [5, 3]]);
    const car = w.addVehicle(carSpec(0, 0));
    car.vy = 8; for (const q of car.wheels) q.vy = 8;
    run(w, 0.8);
    expect(car.y).toBeGreaterThan(5);                       // went through
    expect(shelf.touching).toBe(false);
    const w2 = new World2D({ gravity: 0 });
    w2.addBox(0, 3, 10, 0.5);
    const car2 = w2.addVehicle(carSpec(0, 0));
    car2.vy = 8; for (const q of car2.wheels) q.vy = 8;
    run(w2, 0.8);
    expect(car2.y).toBeLessThan(3);                          // stopped under the box
  });

  it('falls into a gap and is held by a cliff wall', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-20, 0], [10, 0], [10, -30]]);
    w.addGround([[14, -30], [14, 0], [40, 0]]);
    expect(w.groundAt(12)).toBeNull();
    expect(w.groundAt(0)).toBeCloseTo(0, 5);
    const car = w.addVehicle(carSpec(0, 1));
    run(w, 5, () => car.control(0.5));
    expect(car.y).toBeLessThan(-20);
    expect(car.x).toBeLessThan(14);
  });

  it('rides a moving platform and a lift', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-10, 0], [0, 0], [0, -30]]);
    const plat = w.addBox(3, -0.25, 6, 0.5, { kind: 'kinematic' });
    const car = w.addVehicle(carSpec(3, 1));
    run(w, 1);
    run(w, 2, () => plat.setVelocity(3, 0));
    expect(plat.x).toBeCloseTo(9, 1);
    expect(car.x).toBeGreaterThan(8.5);                       // carried along by friction
    expect(car.standingOn).toContain(plat);
    run(w, 2, () => plat.driveTo(plat.x, 5, 0, 1 / 60 * 60));  // lift it to y 5 in about a second
    expect(car.y).toBeGreaterThan(4);
  });

  it('tips a seesaw: the plank turns as the car passes the pivot and stops at its limits', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-20, 0], [0, 0], [0, -40]]);
    w.addGround([[12, -40], [12, 0], [40, 0]]);
    const L = 13, a = Math.asin(1.4 / (L / 2)) * 180 / Math.PI;
    const saw = w.addBox(6, 1.4, L, 0.4, { kind: 'hinge', angle: a, limit: [-a, a] });
    expect(saw.angle).toBeCloseTo(a, 5);
    const car = w.addVehicle(carSpec(-6, 1));
    let low = a;
    run(w, 9, () => { car.control(car.speed < 3.5 ? 0.7 : 0); low = Math.min(low, saw.angle); });
    expect(low).toBeCloseTo(-a, 0);
    expect(car.x).toBeGreaterThan(13);
    expect(car.y).toBeGreaterThan(0.3);
  });

  it('a crumbling plank breaks after being stood on, and falls away', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-20, 0], [0, 0], [0, -40]]);
    const plank = w.addBox(2, -0.2, 4, 0.4, { breakAfter: 0.4 });
    const car = w.addVehicle(carSpec(2, 1));
    let broke = false;
    run(w, 2, () => { if (w.events.some((e) => e.type === 'break' && e.body === plank)) broke = true; });
    expect(broke).toBe(true);
    expect(plank.broken).toBe(true);
    expect(plank.y).toBeLessThan(-3);
    expect(car.y).toBeLessThan(-2);
  });

  it('goes round a loop and drives out of it', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-10, 0], [200, 0]]);
    w.addLoop(60, 5, 5);
    const car = w.addVehicle(carSpec(0, 1));
    let top = 0, fell = false;
    run(w, 8, () => { car.control(1); if (car.x > 55 && car.x < 65) top = Math.max(top, car.y); if (car.bodyTouch) fell = true; });
    expect(top).toBeGreaterThan(8);
    expect(fell).toBe(false);
    expect(car.x).toBeGreaterThan(80);
    expect(Math.round(car.angle / 360)).toBe(1);             // turned once round
  });

  it('too slow, it falls off the top of a loop instead', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-10, 0], [200, 0]]);
    w.addLoop(12, 5, 5);
    const car = w.addVehicle(carSpec(0, 1, { motor: { speed: 7, torque: 700 } }));
    let top = 0;
    run(w, 8, () => { car.control(1); top = Math.max(top, car.y); });
    expect(top).toBeLessThan(9.5);
  });

  it('leans in the air, counts flips on landing, and reports a head hit', () => {
    const w = new World2D({ gravity: 15 });
    w.addGround([[-10, 0], [20, 0], [30, 5], [31, 5.2], [31.2, -20]]);
    w.addGround([[34, -20], [34, -8], [300, -8]]);
    const car = w.addVehicle(carSpec(0, 1));
    const lands: Array<{ flips: number; spin: number }> = [];
    run(w, 7, () => {
      const air = !car.grounded && !car.bodyTouch;
      car.control(1, air && car.airSpin < 330 ? -1 : air ? 0.4 : 0);
      for (const e of w.events) if (e.type === 'land') lands.push(e);
    });
    expect(lands.length).toBeGreaterThan(0);
    expect(lands[0].flips).toBe(1);
    expect(lands[0].spin).toBeGreaterThan(300);              // backwards: counter-clockwise
    // Upside down onto the ground: the head hits.
    const w2 = new World2D({ gravity: 15 });
    w2.addGround([[-10, 0], [10, 0]]);
    const flipped = w2.addVehicle(carSpec(0, 3, { angle: 180 }));
    let head = false;
    run(w2, 1.5, () => { if (w2.events.some((e) => e.type === 'head')) head = true; });
    expect(head).toBe(true);
    expect(flipped.upsideDown).toBe(true);
  });

  it('answers ground queries and removes bodies', () => {
    const w = new World2D();
    const g = w.addGround([[0, 0], [10, 5]]);
    expect(w.groundAt(5)).toBeCloseTo(2.5, 5);
    expect(w.groundAt(-1)).toBeNull();
    const hit = w.raycast(5, 10, 5, -10)!;
    expect(hit.body).toBe(g);
    expect(hit.ny).toBeGreaterThan(0.8);
    w.remove(g);
    expect(w.groundAt(5)).toBeNull();
  });

  it('runs the same at 30 and 60 frames a second (fixed steps underneath)', () => {
    const go = (fps: number) => {
      const w = new World2D({ gravity: 15 });
      w.addGround([[-10, 0], [10, 0], [40, 6], [200, 6]]);
      const car = w.addVehicle(carSpec(0, 1));
      for (let i = 0; i < 5 * fps; i++) { car.control(1); w.step(1 / fps); }
      return car.x;
    };
    expect(Math.abs(go(30) - go(60))).toBeLessThan(0.5);
  });

  it('is in the script API and its documentation', () => {
    expect(createWorld2D({ gravity: 3 }).gravity).toBe(3);
    expect(API_DOC).toContain('game.world2d');
    expect(API_DOC).toContain('addVehicle');
    void ([] as Pt[]);
  });
});
