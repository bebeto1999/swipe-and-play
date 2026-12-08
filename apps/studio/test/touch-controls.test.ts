/**
 * Touch controls (src/runtime/touch-controls.ts) and the first-person built-in
 * (src/runtime/first-person.ts): sticks read x right / y up from a floating or fixed base, two
 * thumbs work at once, buttons win over sticks, pads report the drag of one frame, and the
 * first-person math moves relative to the view and points the camera where it says it looks.
 */
import { describe, expect, it } from 'vitest';
import * as pc from 'playcanvas';
import { TouchControls } from '@sap/mminer/runtime/touch-controls';
import { FIRST_PERSON, cameraEuler, lookDirection, moveRelative, turnLook } from '@sap/mminer/runtime/first-person';
import { BUILTINS } from '@sap/mminer/runtime/builtins';
import { API_DOC } from '@/ai/api-doc.js';
import { capabilitySheet } from '@/ai/capabilities';

const SIZE = { width: 390, height: 844 };
function controls() {
  let t = 0;
  const c = new TouchControls(() => SIZE, null, () => t);
  return { c, tick: (ms: number) => { t += ms; } };
}

describe('touch controls', () => {
  it('a floating stick starts where the thumb lands and reads x right, y up', () => {
    const { c } = controls();
    const s = c.stick('move', { side: 'left', radius: 50 });
    expect(c.down(1, 100, 600)).toBe(true);
    expect(s.held).toBe(true);
    expect(s.power).toBe(0);
    c.move(1, 150, 600);
    expect(s.x).toBeCloseTo(1, 5); expect(s.y).toBeCloseTo(0, 5); expect(s.angle).toBeCloseTo(0, 5);
    c.move(1, 100, 550);
    expect(s.x).toBeCloseTo(0, 5); expect(s.y).toBeCloseTo(1, 5); expect(s.angle).toBeCloseTo(90, 5);
    // Past the ring the base follows the thumb: coming back a little turns at once.
    c.move(1, 100, 400);
    expect(s.y).toBeCloseTo(1, 5);
    c.move(1, 100, 430);
    expect(s.y).toBeLessThan(0.5);
    c.up(1);
    expect(s).toMatchObject({ x: 0, y: 0, power: 0, held: false });
  });

  it('keeps a small dead zone in the middle and scales the rest to 0..1', () => {
    const { c } = controls();
    const s = c.stick('move', { radius: 50, deadZone: 0.2 });
    c.down(1, 100, 600);
    c.move(1, 108, 600);
    expect(s.power).toBe(0);
    c.move(1, 130, 600);
    expect(s.power).toBeCloseTo((0.6 - 0.2) / 0.8, 5);
  });

  it('takes a finger only inside its zone; a fixed stick only near its home spot', () => {
    const { c } = controls();
    c.stick('move', { side: 'left' });
    expect(c.down(1, 300, 600)).toBe(false);          // right half
    expect(c.down(2, 100, 50)).toBe(false);           // the HUD row
    const f = c.stick('fixed', { side: 'right', float: false, x: 0.75, y: 0.8, radius: 40 });
    expect(c.down(3, 0.75 * 390 + 10, 0.8 * 844)).toBe(true);
    expect(f.held).toBe(true);
    expect(f.x).toBeCloseTo((10 / 40 - 0.12) / 0.88, 5);
  });

  it('runs two thumbs at once: a stick on the left, a look pad on the right', () => {
    const { c } = controls();
    const s = c.stick('move', { side: 'left' });
    const p = c.pad('look', { side: 'right', sensitivity: 2 });
    c.down(1, 80, 700); c.down(2, 300, 500);
    c.move(1, 80, 650); c.move(2, 310, 495); c.move(2, 320, 490);
    expect(s.y).toBeGreaterThan(0.5);
    expect(p).toMatchObject({ dx: 40, dy: -20, held: true });
    c.endFrame();
    expect(p.dx).toBe(0);
    expect(s.y).toBeGreaterThan(0.5);                 // a stick keeps its value across frames
    c.up(2);
    expect(p.held).toBe(false);
    expect(s.held).toBe(true);
  });

  it('buttons win over a stick under them and are pressed for one frame only', () => {
    const { c } = controls();
    const s = c.stick('move', { side: 'full' });
    const b = c.button('fire', { x: 0.8, y: 0.8, radius: 40 });
    c.down(1, 0.8 * 390, 0.8 * 844);
    expect(b).toMatchObject({ held: true, pressed: true });
    expect(s.held).toBe(false);
    c.endFrame();
    expect(b).toMatchObject({ held: true, pressed: false });
    c.up(1);
    expect(b).toMatchObject({ held: false, released: true });
    c.endFrame();
    expect(b.released).toBe(false);
    c.down(2, 100, 500);
    expect(s.held).toBe(true);
  });

  it('reports a quick touch without movement as a tap', () => {
    const { c, tick } = controls();
    const p = c.pad('look');
    c.down(1, 300, 500); tick(120); c.up(1);
    expect(p.tapped).toBe(true);
    c.endFrame();
    expect(p.tapped).toBe(false);
    c.down(1, 300, 500); tick(600); c.up(1);
    expect(p.tapped).toBe(false);
  });

  it('a touch the game feed took (a vertical swipe) is no tap and no button release', () => {
    const { c, tick } = controls();
    const s = c.stick('move', { side: 'left' });
    const b = c.button('fire', { x: 0.84, y: 0.78 });
    c.down(1, 80, 600); tick(80); c.up(1, 80, 560, true);
    expect(s.tapped).toBe(false);
    expect(s.held).toBe(false);
    c.down(2, 0.84 * SIZE.width, 0.78 * SIZE.height); c.up(2, 0.84 * SIZE.width, 0.78 * SIZE.height - 30, true);
    expect(b.held).toBe(false);
    expect(b.released).toBe(false);
  });

  it('lets go of everything on releaseAll, takes nothing while hidden and forgets all on clear', () => {
    const { c } = controls();
    const s = c.stick('move', { side: 'full' });
    c.down(1, 100, 500); c.move(1, 150, 500);
    c.releaseAll();
    expect(s.held).toBe(false);
    c.visible = false;
    expect(c.down(2, 100, 500)).toBe(false);
    c.visible = true;
    c.clear();
    expect(c.count).toBe(0);
    expect(c.down(3, 100, 500)).toBe(false);
  });
});

describe('first-person controls', () => {
  it('moves relative to the view: forward is where it looks, right is its right hand', () => {
    const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5));
    near(moveRelative(0, 0, 1, 5), [0, 5]);           // facing +Z
    near(moveRelative(0, 1, 0, 1), [-1, 0]);          // its right hand is -X
    near(moveRelative(90, 0, 1, 2), [2, 0]);          // facing +X
    near(moveRelative(90, 1, 0, 1), [0, 1]);
    const d = moveRelative(30, 1, 1, 4);
    expect(Math.hypot(d[0], d[1])).toBeCloseTo(4, 5); // diagonals are not faster
  });

  it('turns right when dragged right, looks up when dragged up, and stops at the limit', () => {
    const [y, p] = turnLook(0, 0, 100, -50, 0.2, 60);
    expect(y).toBeCloseTo(-20, 5);
    expect(p).toBeCloseTo(10, 5);
    expect(turnLook(0, 0, 0, -1000, 0.2, 60)[1]).toBe(60);
    expect(turnLook(175, 0, -50, 0, 0.2, 60)[0]).toBeCloseTo(-175, 5);   // wraps round
    // Dragging right turns towards the right hand.
    const right = moveRelative(0, 1, 0, 1), turned = lookDirection(y, 0);
    expect(right[0] * turned[0] + right[1] * turned[2]).toBeGreaterThan(0);
  });

  it('points the camera (which looks down its -Z) exactly along lookDirection', () => {
    for (const [yaw, pitch] of [[0, 0], [90, 0], [-135, 20], [40, -35]]) {
      const e = cameraEuler(yaw, pitch);
      const q = new pc.Quat().setFromEulerAngles(e[0], e[1], e[2]);
      const v = q.transformVector(new pc.Vec3(0, 0, -1), new pc.Vec3());
      const want = lookDirection(yaw, pitch);
      expect(v.x).toBeCloseTo(want[0], 4); expect(v.y).toBeCloseTo(want[1], 4); expect(v.z).toBeCloseTo(want[2], 4);
    }
  });

  it('is a built-in that walks a body with the stick and carries the camera at eye height', () => {
    expect(BUILTINS.firstPerson).toBe(FIRST_PERSON);
    const stick = { x: 0, y: 1, power: 1, angle: 90, held: true, tapped: false };
    const pad = { dx: 0, dy: 0, held: false, tapped: false };
    const cam = { pos: [0, 0, 0], rot: [0, 0, 0], setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }, setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; } };
    const body = { type: 'dynamic', vel: [0, 0, 0], grounded: true };
    const me: Record<string, unknown> = { kind: 'primitive', yaw: 90, speedScale: 1, body, grounded: true, position: [1, 0, 2], moveBy() { /* body moves it */ } };
    const game = { joystick: () => stick, lookPad: () => pad, touchButton: () => ({ held: false, pressed: false, released: false }), input: { keys: new Set() }, camera: cam, find: () => null, sound: () => undefined };
    const inst = FIRST_PERSON.create(me as never, { speed: 4, eyeHeight: 1.6, lookSpeed: 0.2, pitchLimit: 70, bob: 0 }, game as never);
    Object.assign(me, inst.api);
    inst.start!();
    inst.update!(1 / 60);
    expect(body.vel[0]).toBeCloseTo(4, 5);             // started facing +X (its yaw), walks that way
    expect(body.vel[2]).toBeCloseTo(0, 5);
    expect(cam.pos).toEqual([1, 1.6, 2]);
    expect(cam.rot).toEqual(cameraEuler(90, 0));
    pad.dx = 450;                                      // drag right: a quarter turn to the right, from +X to +Z
    inst.update!(1 / 60);
    expect(me.lookYaw).toBeCloseTo(0, 5);
    expect(body.vel[2]).toBeCloseTo(4, 5);
    expect((me.lookDir as () => number[])()[2]).toBeCloseTo(1, 5);
  });

  it('is documented for scripts and listed for the AI game maker', () => {
    for (const w of ['game.joystick(', 'game.lookPad(', 'game.touchButton(', 'game.showControls(', 'fingerMove', 'me.lookYaw']) expect(API_DOC).toContain(w);
    expect(capabilitySheet()).toContain('firstPerson');
    expect(capabilitySheet()).toContain('game.joystick');
  });
});
