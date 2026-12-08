/**
 * First-person controls as a built-in behaviour: put it on the player's body (a capsule with
 * physics, or any object) and the main camera becomes its eyes. A joystick on the left half moves
 * relative to where you look, dragging on the right half turns the view (yaw and pitch), an
 * optional button jumps; W A S D / arrows work on a desktop. The body turns with the view.
 *
 * Headings follow the engine's convention: lookYaw 0 = looking along +Z (like me.yaw), positive
 * pitch looks up. The math lives in plain functions so tests can check it without an engine.
 */
import type { Vec3 } from '../core/schema';
import type { BehaviourInstance } from './api';
import type { BuiltinDef } from './builtins';

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' && v ? v : d);
const RAD = Math.PI / 180;

/** Unit vector of the view for a heading (0 = +Z) and pitch (up +), both in degrees. */
export function lookDirection(yaw: number, pitch: number): Vec3 {
  const c = Math.cos(pitch * RAD);
  return [Math.sin(yaw * RAD) * c, Math.sin(pitch * RAD), Math.cos(yaw * RAD) * c];
}

/** Ground velocity for a stick read (x right, y forward) seen from a heading: [vx, vz]. */
export function moveRelative(yaw: number, x: number, y: number, speed: number): [number, number] {
  const fx = Math.sin(yaw * RAD), fz = Math.cos(yaw * RAD);
  // The view's right hand: facing +Z, right is -X.
  const rx = -fz, rz = fx;
  let vx = fx * y + rx * x, vz = fz * y + rz * x;
  const m = Math.hypot(vx, vz);
  if (m > 1) { vx /= m; vz /= m; }
  return [vx * speed, vz * speed];
}

/** A drag (pixels, dx right / dy down) turns the view: returns the new [yaw, pitch]. */
export function turnLook(yaw: number, pitch: number, dx: number, dy: number, perPixel: number, pitchLimit: number, invertY = false): [number, number] {
  let y = yaw - dx * perPixel;
  y = ((y + 540) % 360 + 360) % 360 - 180;
  const p = Math.max(-pitchLimit, Math.min(pitchLimit, pitch + (invertY ? dy : -dy) * perPixel));
  return [y, p];
}

/** Euler angles (degrees) that point a camera (which looks down its own -Z) along a heading and pitch. */
export function cameraEuler(yaw: number, pitch: number): Vec3 { return [pitch, yaw + 180, 0]; }

export const FIRST_PERSON: BuiltinDef = {
  id: 'firstPerson', label: 'First-person controls', applies: 'any',
  about: 'The camera becomes this object\'s eyes: a joystick on the left moves relative to the view, dragging on the right looks around, an optional button jumps (W A S D on a keyboard).',
  settings: [
    { key: 'speed', label: 'Walk speed', value: 5, min: 0.5, max: 20, step: 0.5, unit: 'm/s' },
    { key: 'lookSpeed', label: 'Look speed', value: 0.22, min: 0.02, max: 1, step: 0.01, unit: '°/px' },
    { key: 'eyeHeight', label: 'Eye height', value: 1.5, min: 0, max: 4, step: 0.05, unit: 'm' },
    { key: 'pitchLimit', label: 'Look up / down limit', value: 70, min: 0, max: 89, step: 1, unit: '°' },
    { key: 'jump', label: 'Jump button', value: false },
    { key: 'jumpPower', label: 'Jump power', value: 6, min: 1, max: 20, step: 0.5 },
    { key: 'invertY', label: 'Invert up / down', value: false },
    { key: 'bob', label: 'Head bob', value: 0.04, min: 0, max: 0.2, step: 0.01, unit: 'm' },
    { key: 'camera', label: 'Camera (empty = the main one)', value: '' },
  ],
  methods: ['lookYaw', 'lookPitch', 'setLook(yaw, pitch)', 'lookDir() -> [x,y,z]', 'moving', 'controlsOn(true | false)'],
  create(me, s, game) {
    let yaw = 0, pitch = 0, bobT = 0, on = true;
    const setLook = (y: number, p = pitch) => {
      yaw = ((Number(y) || 0) + 540) % 360 - 180;
      pitch = Math.max(-num(s.pitchLimit, 70), Math.min(num(s.pitchLimit, 70), Number(p) || 0));
      me['lookYaw'] = yaw; me['lookPitch'] = pitch;
    };
    const keyAxis = (): [number, number] => {
      const k = game.input.keys;
      if (!k || !k.size) return [0, 0];
      const has = (...names: string[]) => names.some((n) => k.has(n));
      return [(has('d', 'D', 'ArrowRight') ? 1 : 0) - (has('a', 'A', 'ArrowLeft') ? 1 : 0), (has('w', 'W', 'ArrowUp') ? 1 : 0) - (has('s', 'S', 'ArrowDown') ? 1 : 0)];
    };
    const inst: Partial<BehaviourInstance> = {
      api: {
        setLook: (y: number, p?: number) => setLook(y, p),
        lookDir: () => lookDirection(yaw, pitch),
        controlsOn: (v: boolean) => { on = v !== false; },
      },
      start() {
        setLook(me.kind === 'camera' ? 0 : me.yaw, 0);
        me['moving'] = false;
      },
      update(dt) {
        const cam = str(s.camera, '') ? game.find(str(s.camera, '')) : game.camera;
        let mx = 0, my = 0, jump = false;
        if (on) {
          const stick = game.joystick('fp-move', { side: 'left' });
          const pad = game.lookPad('fp-look', { side: 'right' });
          const [ky, kz] = keyAxis();
          mx = stick.x + ky; my = stick.y + kz;
          if (pad.dx || pad.dy) { const [y, p] = turnLook(yaw, pitch, pad.dx, pad.dy, num(s.lookSpeed, 0.22), num(s.pitchLimit, 70), bool(s.invertY, false)); setLook(y, p); }
          if (bool(s.jump, false)) jump = game.touchButton('fp-jump', { x: 0.87, y: 0.6, radius: 34, label: '⤒', color: '#3D8BFF' }).pressed;
          if (game.input.keys?.has(' ')) jump = true;
        }
        const [vx, vz] = moveRelative(yaw, mx, my, num(s.speed, 5) * me.speedScale);
        const moving = Math.hypot(vx, vz) > 0.05;
        me['moving'] = moving;
        const b = me.body;
        if (b && b.type === 'dynamic') {
          b.vel[0] = vx; b.vel[2] = vz;
          if (jump && me.grounded) { b.vel[1] = num(s.jumpPower, 6); b.grounded = false; game.sound('jump', 0.4); }
        } else if (moving) me.moveBy(vx * dt, 0, vz * dt);
        if (me.kind !== 'camera') me.yaw = yaw;
        // The eyes, with a small bob while walking.
        bobT = moving ? bobT + dt * 9 : bobT * 0.9;
        const bob = Math.sin(bobT) * num(s.bob, 0.04) * (moving ? 1 : 0);
        const e = cameraEuler(yaw, pitch);
        if (cam && cam !== me) {
          const p = me.position;
          cam.setPosition(p[0], p[1] + num(s.eyeHeight, 1.5) + bob, p[2]);
          cam.setRotation(e[0], e[1], e[2]);
        } else if (me.kind === 'camera') me.setRotation(e[0], e[1], e[2]);
      },
    };
    return inst;
  },
};
