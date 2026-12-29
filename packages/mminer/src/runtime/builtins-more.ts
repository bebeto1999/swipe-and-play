/**
 * Generic library kinds: the engine side of the behaviour library (src/runtime/behaviour-presets.ts
 * names 500 ready-made settings of these). Every kind works on its own with plain settings, uses
 * only the Actor / GameApi surface, and combines with others (motion is applied as a change from the
 * previous frame, so "Hover" plus "Back and forth" both show).
 */
import * as pc from 'playcanvas';
import type { Vec3 } from '../core/schema';
import { Actor, BEAT, toVec3, type BehaviourInstance, type GameApi, type PosLike } from './api';
import type { BuiltinDef, BuiltinSetting } from './builtins';
import type { SwipeEvent } from './input';
import { aroundBeat } from './music';

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
type S = Record<string, number | string | boolean>;
type Inst = Partial<BehaviourInstance>;
type Plane = 'xz' | 'xy';

// ---------- helpers ----------

function is2d(game: GameApi): boolean {
  const cam = game.camera?.entity?.camera;
  return !!cam && cam.projection === pc.PROJECTION_ORTHOGRAPHIC;
}
/** 'auto' picks x/y in a 2D (orthographic) scene and x/z on the ground in 3D. */
function planeOf(game: GameApi, v: unknown): Plane {
  const p = str(v, 'auto');
  if (p === 'xz' || p === 'xy') return p;
  return is2d(game) ? 'xy' : 'xz';
}
const onPlane = (pl: Plane, a: number, b: number): Vec3 => (pl === 'xz' ? [a, 0, b] : [a, b, 0]);
const planar = (pl: Plane, p: Vec3): [number, number] => (pl === 'xz' ? [p[0], p[2]] : [p[0], p[1]]);

/** Does `other` answer to `ref` (a name or a tag; '' or 'any' matches everything)? */
function matches(other: Actor | null | undefined, ref: string): boolean {
  if (!other) return false;
  const r = ref.trim();
  if (!r || r === 'any') return true;
  return other.name === r || other.hasTag(r);
}
/** One actor by name, else the nearest with that tag. */
function findTarget(game: GameApi, me: Actor, ref: string): Actor | null {
  const r = ref.trim();
  if (!r) return null;
  const byName = game.find(r);
  if (byName && byName !== me && !byName.dead) return byName;
  let best: Actor | null = null, bestD = Infinity;
  for (const a of game.byTag(r)) {
    if (a === me || a.dead) continue;
    const d = me.distanceTo(a);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}
function allTargets(game: GameApi, me: Actor, ref: string): Actor[] {
  return game.actors.filter((a) => a !== me && !a.dead && a.kind !== 'camera' && a.kind !== 'light' && matches(a, ref));
}

/** Applies an offset as a change from the last one, so several motions add up. */
function offsetter(me: Actor) {
  let prev: Vec3 = [0, 0, 0];
  return (off: Vec3, dt: number) => {
    const d: Vec3 = [off[0] - prev[0], off[1] - prev[1], off[2] - prev[2]];
    prev = [off[0], off[1], off[2]];
    me.moveBy(d[0], d[1], d[2]);
    if (me.body && me.body.type === 'kinematic' && dt > 0) me.body.kinematicVel = [d[0] / dt, d[1] / dt, d[2] / dt];
  };
}

/** Steps toward a point on the plane; returns the distance left. */
function stepToward(me: Actor, pl: Plane, target: Vec3, speed: number, dt: number, face: boolean): number {
  const p = me.position;
  const [px, py] = planar(pl, p), [tx, ty] = planar(pl, target);
  const dx = tx - px, dy = ty - py, d = Math.hypot(dx, dy);
  if (d < 1e-4) { me['moveSpeed'] = 0; return 0; }
  const step = Math.min(d, speed * me.speedScale * dt);
  const o = onPlane(pl, (dx / d) * step, (dy / d) * step);
  me.moveBy(o[0], o[1], o[2]);
  if (face) faceDir(me, pl, dx, dy);
  me['moveSpeed'] = speed;
  return d - step;
}
/** Turns toward a direction: yaw on the ground in 3D, a mirror flip for 2D sprites. */
function faceDir(me: Actor, pl: Plane, dx: number, dy: number) {
  if (pl === 'xz') { if (Math.abs(dx) + Math.abs(dy) > 1e-5) me.yaw = Math.atan2(dx, dy) * 180 / Math.PI; return; }
  if (Math.abs(dx) < 1e-4) return;
  const s = me.entity.getLocalScale();
  const want = Math.abs(s.x) * (dx < 0 ? -1 : 1);
  if (want !== s.x) me.entity.setLocalScale(want, s.y, s.z);
}
/** Is `other` inside this object's box (its scale as the size), with some padding? */
function insideBox(me: Actor, other: Actor, pad = 0.3): boolean {
  const c = me.position, s = me.scale, p = other.position;
  return Math.abs(p[0] - c[0]) <= Math.abs(s[0]) / 2 + pad && Math.abs(p[1] - c[1]) <= Math.abs(s[1]) / 2 + pad + 0.6 && Math.abs(p[2] - c[2]) <= Math.abs(s[2]) / 2 + pad;
}
function lerpHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.replace('#', '').padEnd(6, '0').slice(0, 6), 16), pb = parseInt(b.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const ch = (v: number, sh: number) => (v >> sh) & 255;
  const mix = (sh: number) => Math.round(ch(pa, sh) + (ch(pb, sh) - ch(pa, sh)) * t);
  return '#' + ((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, '0');
}
function baseColor(me: Actor): string {
  const o = me.built.obj;
  return o.render?.material?.color ?? o.sprite?.color ?? '#FFFFFF';
}
/** A short scale punch: grows (or squashes) and settles back. */
function punch(game: GameApi, me: Actor, sx: number, sy: number, sz: number, seconds: number) {
  const base = me.scale;
  game.tween(me, { scale: [base[0] * sx, base[1] * sy, base[2] * sz] }, seconds * 0.4, { ease: 'out', then: () => game.tween(me, { scale: base }, seconds * 0.6, { ease: 'back' }) });
}
function jumpIfGrounded(me: Actor, game: GameApi, power: number): boolean {
  if (!me.body || !me.grounded || power <= 0) return false;
  me.body.vel[1] = power; me.body.grounded = false;
  me.play('jump'); game.sound('jump', 0.4);
  return true;
}
/** Runs a scene-level "then": restart, go to a scene, show a screen. */
function sceneAction(game: GameApi, what: string, name: string) {
  if (what === 'restart') game.restartScene();
  else if (what === 'scene' && name) game.goToScene(name);
  else if (what === 'screen' && name) game.showScreen(name);
}
function compare(a: number, op: string, b: number): boolean {
  switch (op) {
    case '>': return a > b;
    case '<': return a < b;
    case '>=': return a >= b;
    case '<=': return a <= b;
    case '!=': return a !== b;
    default: return a === b;
  }
}
const PLANE: BuiltinSetting = { key: 'plane', label: 'Plane', value: 'auto', options: ['auto', 'xz', 'xy'] };
const FACE: BuiltinSetting = { key: 'face', label: 'Face where it goes', value: true };

// ---------- idle motion clips ----------

export const IDLE_CLIPS = ['float', 'breathe', 'sway', 'hop', 'bounce', 'wobble', 'pulse', 'heartbeat', 'spin', 'tilt', 'swing', 'jelly', 'shiver', 'nod', 'rock', 'drift', 'flap', 'lookAround', 'bobbing', 'twinkle', 'wag', 'idle'] as const;

/** Offsets (position m, rotation °, scale ×) of a clip at time t, for amount a. */
function clipPose(clip: string, t: number, a: number): { p: Vec3; r: Vec3; s: Vec3 } {
  const w = Math.PI * 2 * t;
  let p: Vec3 = [0, 0, 0], r: Vec3 = [0, 0, 0], s: Vec3 = [1, 1, 1];
  switch (clip) {
    case 'float': p = [0, 0.15 * a * Math.sin(w * 0.5), 0]; break;
    case 'breathe': { const k = 0.04 * a * Math.sin(w * 0.4); s = [1 - k * 0.5, 1 + k, 1 - k * 0.5]; break; }
    case 'sway': r = [0, 0, 6 * a * Math.sin(w * 0.35)]; break;
    case 'hop': {
      const ph = (t * 0.8) % 1;
      const h = ph < 0.4 ? Math.sin((ph / 0.4) * Math.PI) : 0;
      const sq = ph >= 0.4 && ph < 0.55 ? Math.sin(((ph - 0.4) / 0.15) * Math.PI) * 0.12 * a : 0;
      p = [0, 0.3 * a * h, 0]; s = [1 + sq * 0.6, 1 - sq, 1 + sq * 0.6]; break;
    }
    case 'bounce': {
      const h = Math.abs(Math.sin(w * 0.5));
      const sq = Math.max(0, 0.25 - h) * 0.6 * a;
      p = [0, 0.5 * a * h, 0]; s = [1 + sq * 0.5, 1 - sq, 1 + sq * 0.5]; break;
    }
    case 'wobble': r = [5 * a * Math.sin(w * 0.7), 0, 5 * a * Math.sin(w * 0.7 + 1.7)]; break;
    case 'pulse': { const k = 1 + 0.08 * a * Math.sin(w); s = [k, k, k]; break; }
    case 'heartbeat': {
      const ph = t % 1;
      const k = 1 + 0.12 * a * (Math.exp(-(((ph - 0.1) / 0.05) ** 2)) + 0.7 * Math.exp(-(((ph - 0.3) / 0.05) ** 2)));
      s = [k, k, k]; break;
    }
    case 'spin': r = [0, (45 * a * t) % 360, 0]; break;
    case 'tilt': r = [8 * a * Math.sin(w * 0.4), 0, 0]; break;
    case 'swing': r = [0, 0, 25 * a * Math.sin(w * 0.6)]; break;
    case 'jelly': { const k = 0.08 * a * Math.sin(w * 1.5); s = [1 + k, 1 - k, 1 + k]; break; }
    case 'shiver': p = [(Math.random() * 2 - 1) * 0.02 * a, 0, (Math.random() * 2 - 1) * 0.02 * a]; break;
    case 'nod': r = [10 * a * (1 - Math.cos(w * 0.5)) / 2, 0, 0]; break;
    case 'rock': r = [0, 0, 4 * a * Math.sin(w * 0.25)]; p = [0, 0.02 * a * Math.abs(Math.sin(w * 0.25)), 0]; break;
    case 'drift': p = [0.3 * a * Math.sin(w * 0.13), 0.05 * a * Math.sin(w * 0.3), 0.3 * a * Math.sin(w * 0.17 + 1)]; break;
    case 'flap': s = [1 + 0.25 * a * Math.sin(w * 3), 1, 1]; break;
    case 'lookAround': r = [0, 35 * a * Math.sin(w * 0.2) + 10 * a * Math.sin(w * 0.53), 0]; break;
    case 'bobbing': p = [0, 0.1 * a * Math.sin(w * 0.6), 0]; r = [2 * a * Math.sin(w * 0.45), 0, 3 * a * Math.sin(w * 0.6 + 0.8)]; break;
    case 'twinkle': { const k = 1 + 0.15 * a * Math.pow(Math.max(0, Math.sin(w * 0.8)), 8); s = [k, k, k]; break; }
    case 'wag': r = [0, 15 * a * Math.sin(w * 1.2), 0]; break;
    case 'idle': { const k = 0.03 * a * Math.sin(w * 0.4); s = [1 - k * 0.3, 1 + k, 1 - k * 0.3]; r = [0, 0, 2 * a * Math.sin(w * 0.2)]; break; }
    default: break;
  }
  return { p, r, s };
}

// ---------- the kinds ----------

export const MORE_BUILTINS: Record<string, BuiltinDef> = {
  idleMotion: {
    id: 'idleMotion', label: 'Idle motion', applies: 'any',
    about: 'Plays a looping motion clip on any object, also a still 3D model or sprite: float, breathe, sway, hop, bounce, wobble, pulse, heartbeat, spin, swing, jelly, nod, rock, drift, flap, look around, bobbing, twinkle, wag.',
    settings: [
      { key: 'clip', label: 'Clip', value: 'float', options: [...IDLE_CLIPS] },
      { key: 'amount', label: 'Amount', value: 1, min: 0.1, max: 3, step: 0.05 },
      { key: 'speed', label: 'Speed', value: 1, min: 0.1, max: 5, step: 0.05 },
      { key: 'desync', label: 'Start at a random moment', value: true },
    ],
    methods: [],
    create(me, s) {
      let t = bool(s.desync, true) ? Math.random() * 10 : 0;
      let prevP: Vec3 = [0, 0, 0], prevR: Vec3 = [0, 0, 0], prevS: Vec3 = [1, 1, 1];
      return {
        update(dt) {
          t += dt * num(s.speed, 1);
          const { p, r, s: sc } = clipPose(str(s.clip, 'float'), t, num(s.amount, 1));
          me.moveBy(p[0] - prevP[0], p[1] - prevP[1], p[2] - prevP[2]);
          const e = me.entity;
          const lr = e.getLocalEulerAngles();
          e.setLocalEulerAngles(lr.x + r[0] - prevR[0], lr.y + r[1] - prevR[1], lr.z + r[2] - prevR[2]);
          const ls = e.getLocalScale();
          e.setLocalScale(ls.x / prevS[0] * sc[0], ls.y / prevS[1] * sc[1], ls.z / prevS[2] * sc[2]);
          prevP = p; prevR = r; prevS = sc;
        },
      };
    },
  },

  beatPulse: {
    id: 'beatPulse', label: 'Bounce to the beat', applies: 'any',
    about: 'Swells on the beat of the music and settles again. Without music it keeps 120 beats a minute.',
    settings: [
      { key: 'amount', label: 'How much', value: 0.15, min: 0.01, max: 1, step: 0.01 },
      { key: 'every', label: 'How often', value: 'Every beat', options: ['Twice a beat', 'Every beat', 'Every 2 beats', 'Every 4 beats', 'Every 16 beats'] },
    ],
    methods: [],
    create(me, s, game) {
      let own = 0, prev = 1;
      return {
        update(dt) {
          const often = str(s.every, 'Every beat'), every = /twice/i.test(often) ? 0.5 : Number(/\d+/.exec(often)?.[0] ?? 1);
          const music = game[BEAT];
          own += dt * 2;
          const { since, until } = aroundBeat(music?.beat ?? own, every, music?.swing);
          // It grows into the beat, so that it is largest right on it, and settles within half a beat or so.
          const swell = Math.max(0, 1 - until / 0.1, (1 - Math.min(1, since / 0.6)) ** 2);
          const k = 1 + num(s.amount, 0.15) * swell;
          const e = me.entity, ls = e.getLocalScale();
          e.setLocalScale(ls.x / prev * k, ls.y / prev * k, ls.z / prev * k);
          prev = k;
        },
      };
    },
  },

  orbit: {
    id: 'orbit', label: 'Orbit', applies: 'any',
    about: 'Circles around another object (or around where it started).',
    settings: [
      { key: 'target', label: 'Around (name or tag, empty = start)', value: '' },
      { key: 'radius', label: 'Radius', value: 2, min: 0.1, max: 30, step: 0.1, unit: 'm' },
      { key: 'speed', label: 'Speed', value: 60, min: -720, max: 720, step: 5, unit: '°/s' },
      { key: 'height', label: 'Height', value: 0, min: -10, max: 10, step: 0.1, unit: 'm' },
      PLANE, FACE,
    ],
    methods: [],
    create(me, s, game) {
      let ang = Math.random() * 360;
      return {
        update(dt) {
          ang += num(s.speed, 60) * dt;
          const tgt = findTarget(game, me, str(s.target, ''));
          const c = tgt ? tgt.position : me.home;
          const pl = planeOf(game, s.plane);
          const r = num(s.radius, 2), a = ang * Math.PI / 180, h = num(s.height, 0);
          const o = onPlane(pl, Math.cos(a) * r, Math.sin(a) * r);
          me.setPosition(c[0] + o[0], c[1] + o[1] + (pl === 'xz' ? h : 0), c[2] + o[2] + (pl === 'xy' ? h : 0));
          if (bool(s.face, true)) { const sg = Math.sign(num(s.speed, 60)) || 1; faceDir(me, pl, -Math.sin(a) * sg, Math.cos(a) * sg); }
        },
      };
    },
  },

  pathMove: {
    id: 'pathMove', label: 'Path move', applies: 'any',
    about: 'Moves along a shape around where it started: line, circle, ellipse, figure 8, zigzag, wave or square.',
    settings: [
      { key: 'shape', label: 'Shape', value: 'circle', options: ['line', 'circle', 'ellipse', 'figure8', 'zigzag', 'wave', 'square'] },
      { key: 'width', label: 'Width', value: 4, min: 0.1, max: 50, step: 0.1, unit: 'm' },
      { key: 'height', label: 'Height', value: 2, min: 0, max: 50, step: 0.1, unit: 'm' },
      { key: 'speed', label: 'Laps per second', value: 0.25, min: 0.02, max: 3, step: 0.01 },
      PLANE, { key: 'face', label: 'Face where it goes', value: false },
    ],
    methods: [],
    create(me, s, game) {
      let u = 0;
      const apply = offsetter(me);
      const tri = (x: number) => { const f = ((x % 1) + 1) % 1; return f < 0.5 ? f * 4 - 1 : 3 - f * 4; };
      const at = (shape: string, uu: number, W: number, H: number): [number, number] => {
        const a = uu * Math.PI * 2;
        switch (shape) {
          case 'line': return [W / 2 * Math.sin(a), 0];
          case 'circle': return [W / 2 * Math.cos(a) - W / 2, W / 2 * Math.sin(a)];
          case 'ellipse': return [W / 2 * Math.cos(a) - W / 2, H / 2 * Math.sin(a)];
          case 'figure8': return [W / 2 * Math.sin(a), H / 2 * Math.sin(a * 2)];
          case 'zigzag': return [W / 2 * tri(uu * 4), H / 2 * tri(uu)];
          case 'wave': return [W / 2 * tri(uu), H / 2 * Math.sin(a * 3)];
          case 'square': {
            const f = ((uu % 1) + 1) % 1, k = (f * 4) % 1, side = Math.floor(f * 4);
            const pts: Array<[number, number]> = [[0, 0], [W, 0], [W, H], [0, H], [0, 0]];
            const A = pts[side], B = pts[side + 1];
            return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k];
          }
          default: return [0, 0];
        }
      };
      return {
        update(dt) {
          u += num(s.speed, 0.25) * dt;
          const pl = planeOf(game, s.plane);
          const shape = str(s.shape, 'circle'), W = num(s.width, 4), H = num(s.height, 2);
          const [a, b] = at(shape, u, W, H);
          const before = me.position;
          apply(onPlane(pl, a, b), dt);
          if (bool(s.face, false)) { const after = me.position; const [x0, y0] = planar(pl, before), [x1, y1] = planar(pl, after); faceDir(me, pl, x1 - x0, y1 - y0); }
        },
      };
    },
  },

  wander: {
    id: 'wander', label: 'Wander', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Walks to random spots near where it started, resting a moment at each.',
    settings: [
      { key: 'radius', label: 'Radius', value: 3, min: 0.5, max: 50, step: 0.5, unit: 'm' },
      { key: 'speed', label: 'Speed', value: 1.5, min: 0.1, max: 15, step: 0.1, unit: 'm/s' },
      { key: 'pause', label: 'Rest', value: 1, min: 0, max: 10, step: 0.1, unit: 's' },
      PLANE, FACE,
    ],
    methods: [],
    create(me, s, game) {
      let goal: Vec3 | null = null, rest = Math.random();
      return {
        update(dt) {
          const pl = planeOf(game, s.plane);
          if (rest > 0) { rest -= dt; me['moveSpeed'] = 0; return; }
          if (!goal) {
            const r = num(s.radius, 3) * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
            const o = onPlane(pl, Math.cos(a) * r, Math.sin(a) * r);
            goal = pl === 'xz' ? [me.home[0] + o[0], me.position[1], me.home[2] + o[2]] : [me.home[0] + o[0], me.home[1] + o[1], me.position[2]];
          }
          if (stepToward(me, pl, goal, num(s.speed, 1.5), dt, bool(s.face, true)) < 0.05) { goal = null; rest = num(s.pause, 1) * (0.5 + Math.random()); me['moveSpeed'] = 0; }
        },
      };
    },
  },

  chase: {
    id: 'chase', label: 'Chase', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Goes after a target (a name or a tag) when it is close enough, and walks home when it loses it.',
    settings: [
      { key: 'target', label: 'Target (name or tag)', value: 'Player' },
      { key: 'speed', label: 'Speed', value: 3, min: 0.1, max: 30, step: 0.1, unit: 'm/s' },
      { key: 'range', label: 'Notices within (0 = always)', value: 8, min: 0, max: 200, step: 0.5, unit: 'm' },
      { key: 'stop', label: 'Stops at', value: 0.6, min: 0, max: 20, step: 0.1, unit: 'm' },
      { key: 'returnHome', label: 'Walk home when lost', value: true },
      PLANE, FACE,
    ],
    methods: ['chasing'],
    create(me, s, game) {
      me['chasing'] = false;
      return {
        update(dt) {
          const pl = planeOf(game, s.plane);
          const t = findTarget(game, me, str(s.target, 'Player'));
          const range = num(s.range, 8);
          const sees = !!t && t.visible && (range <= 0 || me.distanceTo(t) <= range);
          me['chasing'] = sees;
          if (sees && t) {
            const [mx, my] = planar(pl, me.position), [tx, ty] = planar(pl, t.position);
            if (Math.hypot(tx - mx, ty - my) > num(s.stop, 0.6)) stepToward(me, pl, t.position, num(s.speed, 3), dt, bool(s.face, true));
            else { me['moveSpeed'] = 0; if (bool(s.face, true)) faceDir(me, pl, tx - mx, ty - my); }
          } else if (bool(s.returnHome, true) && me.flatDistanceTo(me.home) > 0.1) {
            stepToward(me, pl, me.home, num(s.speed, 3) * 0.6, dt, bool(s.face, true));
          } else me['moveSpeed'] = 0;
        },
      };
    },
  },

  flee: {
    id: 'flee', label: 'Run away', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Runs away from a target that comes too close, but never strays too far from home.',
    settings: [
      { key: 'target', label: 'From (name or tag)', value: 'Player' },
      { key: 'speed', label: 'Speed', value: 4, min: 0.1, max: 30, step: 0.1, unit: 'm/s' },
      { key: 'range', label: 'Scared within', value: 4, min: 0.5, max: 100, step: 0.5, unit: 'm' },
      { key: 'leash', label: 'Stays within of home', value: 10, min: 1, max: 200, step: 1, unit: 'm' },
      PLANE, FACE,
    ],
    methods: [],
    create(me, s, game) {
      return {
        update(dt) {
          const pl = planeOf(game, s.plane);
          const t = findTarget(game, me, str(s.target, 'Player'));
          if (!t || me.distanceTo(t) > num(s.range, 4)) { me['moveSpeed'] = 0; return; }
          const [mx, my] = planar(pl, me.position), [tx, ty] = planar(pl, t.position);
          let dx = mx - tx, dy = my - ty;
          const [hx, hy] = planar(pl, me.home);
          if (Math.hypot(mx - hx, my - hy) > num(s.leash, 10)) { dx = hx - mx; dy = hy - my; }
          const d = Math.hypot(dx, dy) || 1;
          const o = onPlane(pl, mx + dx / d * 5, my + dy / d * 5);
          const goal: Vec3 = pl === 'xz' ? [o[0], me.y, o[2]] : [o[0], o[1], me.z];
          stepToward(me, pl, goal, num(s.speed, 4), dt, bool(s.face, true));
        },
      };
    },
  },

  lookAt: {
    id: 'lookAt', label: 'Look at', applies: 'any',
    about: 'Turns toward a target, toward the finger, or toward where it is moving.',
    settings: [
      { key: 'mode', label: 'Look at', value: 'target', options: ['target', 'pointer', 'move'] },
      { key: 'target', label: 'Target (name or tag)', value: 'Player' },
      { key: 'turn', label: 'Turn speed', value: 360, min: 30, max: 1440, step: 30, unit: '°/s' },
      PLANE,
    ],
    methods: [],
    create(me, s, game) {
      let last = me.position;
      const turnTo = (pl: Plane, dx: number, dy: number, dt: number) => {
        if (Math.abs(dx) + Math.abs(dy) < 1e-4) return;
        const maxTurn = num(s.turn, 360) * dt;
        if (pl === 'xz') {
          const want = Math.atan2(dx, dy) * 180 / Math.PI;
          const diff = Math.max(-maxTurn, Math.min(maxTurn, ((want - me.yaw + 540) % 360) - 180));
          me.yaw = me.yaw + diff;
        } else {
          const r = me.rotation; const want = Math.atan2(dy, dx) * 180 / Math.PI;
          const diff = Math.max(-maxTurn, Math.min(maxTurn, ((want - r[2] + 540) % 360) - 180));
          me.setRotation(r[0], r[1], r[2] + diff);
        }
      };
      return {
        update(dt) {
          const pl = planeOf(game, s.plane);
          const mode = str(s.mode, 'target');
          const p = me.position;
          const [mx, my] = planar(pl, p);
          if (mode === 'move') {
            const [lx, ly] = planar(pl, last); last = p;
            if (pl === 'xy') faceDir(me, pl, mx - lx, my - ly); else turnTo(pl, mx - lx, my - ly, dt);
            return;
          }
          let tp: Vec3 | null = null;
          if (mode === 'pointer') tp = game.toWorld(game.input.pointer.x, game.input.pointer.y, me.y);
          else tp = findTarget(game, me, str(s.target, 'Player'))?.position ?? null;
          if (!tp) return;
          const [tx, ty] = planar(pl, tp);
          turnTo(pl, tx - mx, ty - my, dt);
        },
      };
    },
  },

  spawner: {
    id: 'spawner', label: 'Spawner', applies: 'any',
    about: 'Makes copies of another object (the template) every few seconds around itself, optionally launched with a speed.',
    settings: [
      { key: 'template', label: 'Template object', value: 'Coin' },
      { key: 'every', label: 'Every', value: 2, min: 0.1, max: 60, step: 0.1, unit: 's' },
      { key: 'jitter', label: 'Timing randomness', value: 0.3, min: 0, max: 1, step: 0.05 },
      { key: 'count', label: 'Per wave', value: 1, min: 1, max: 20, step: 1 },
      { key: 'max', label: 'Most alive at once', value: 10, min: 1, max: 200, step: 1 },
      { key: 'spreadX', label: 'Spread X', value: 0, min: 0, max: 50, step: 0.1, unit: 'm' },
      { key: 'spreadY', label: 'Spread Y', value: 0, min: 0, max: 50, step: 0.1, unit: 'm' },
      { key: 'spreadZ', label: 'Spread Z', value: 0, min: 0, max: 50, step: 0.1, unit: 'm' },
      { key: 'vx', label: 'Launch X', value: 0, min: -50, max: 50, step: 0.5, unit: 'm/s' },
      { key: 'vy', label: 'Launch Y', value: 0, min: -50, max: 50, step: 0.5, unit: 'm/s' },
      { key: 'vz', label: 'Launch Z', value: 0, min: -50, max: 50, step: 0.5, unit: 'm/s' },
      { key: 'speedSpread', label: 'Launch randomness', value: 0, min: 0, max: 20, step: 0.5, unit: 'm/s' },
      { key: 'life', label: 'Copies vanish after (0 = never)', value: 0, min: 0, max: 120, step: 0.5, unit: 's' },
      { key: 'delay', label: 'First after', value: 0, min: 0, max: 60, step: 0.5, unit: 's' },
    ],
    methods: ['spawnNow()'],
    create(me, s, game) {
      const alive: Array<{ a: Actor; v: Vec3; age: number }> = [];
      let next = num(s.delay, 0);
      const rnd = (k: string) => (Math.random() * 2 - 1) * num(s[k], 0);
      const spawnNow = () => {
        const tpl = str(s.template, 'Coin');
        if (!tpl || tpl === me.name) return;
        for (let i = 0; i < num(s.count, 1); i++) {
          if (alive.length >= num(s.max, 10)) return;
          const p = me.position;
          const a = game.spawn(tpl, [p[0] + rnd('spreadX'), p[1] + rnd('spreadY'), p[2] + rnd('spreadZ')]);
          if (!a) return;
          a.show();
          const sp = num(s.speedSpread, 0);
          const v: Vec3 = [num(s.vx, 0) + (Math.random() * 2 - 1) * sp, num(s.vy, 0) + (Math.random() * 2 - 1) * sp, num(s.vz, 0) + (Math.random() * 2 - 1) * sp];
          if (a.body && a.body.type === 'dynamic') { a.setVelocity(v[0], v[1], v[2]); alive.push({ a, v: [0, 0, 0], age: 0 }); }
          else alive.push({ a, v, age: 0 });
        }
      };
      return {
        api: { spawnNow },
        update(dt) {
          // The spawner's own speedScale speeds up (or, at 0, stops) the waves.
          next -= dt * Math.max(0, me.speedScale);
          if (next <= 0) {
            spawnNow();
            const jitter = Math.max(0, Math.min(1, num(s.jitter, 0.3)));
            next = Math.max(0.1, Math.max(0.1, num(s.every, 2)) * (1 + (Math.random() * 2 - 1) * jitter));
          }
          const life = num(s.life, 0);
          for (let i = alive.length - 1; i >= 0; i--) {
            const it = alive[i];
            if (it.a.dead) { alive.splice(i, 1); continue; }
            it.age += dt;
            // Launched copies move at their own speedScale (setSpeedScale on their tag speeds them up).
            const k = it.a.speedScale * dt;
            if (it.v[0] || it.v[1] || it.v[2]) it.a.moveBy(it.v[0] * k, it.v[1] * k, it.v[2] * k);
            if (life > 0 && it.age >= life) { it.a.destroy(); alive.splice(i, 1); }
          }
        },
      };
    },
  },

  lifetime: {
    id: 'lifetime', label: 'Lifetime', applies: 'any',
    about: 'Removes the object after some seconds: it can vanish, shrink away, fade out or pop.',
    settings: [
      { key: 'seconds', label: 'After', value: 3, min: 0.1, max: 120, step: 0.1, unit: 's' },
      { key: 'ending', label: 'Ending', value: 'shrink', options: ['vanish', 'shrink', 'fade', 'pop'] },
      { key: 'color', label: 'Pop colour', value: '#FFFFFF' },
    ],
    methods: [],
    create(me, s, game) {
      let t = 0, base: Vec3 | null = null;
      return {
        update(dt) {
          t += dt;
          const total = num(s.seconds, 3), end = str(s.ending, 'shrink');
          const left = total - t;
          if (end === 'shrink' && left < 0.3 && left > 0) { base ??= me.scale; const k = Math.max(0.01, left / 0.3); me.setScale(base[0] * k, base[1] * k, base[2] * k); }
          if (end === 'fade' && left < 0.5 && left > 0) me.setOpacity(left / 0.5);
          if (left <= 0) {
            if (end === 'pop') { game.burst(me.position, { color: str(s.color, '#FFFFFF'), count: 14, speed: 3 }); game.sound('pop', 0.4); }
            me.destroy();
          }
        },
      };
    },
  },

  health: {
    id: 'health', label: 'Health', applies: 'any',
    about: 'Gives the object hit points. Damage comes from "Hurts on touch" objects or from touching anything with a tag; at zero it is removed, reset or the scene restarts.',
    settings: [
      { key: 'hp', label: 'Hit points', value: 3, min: 1, max: 1000, step: 1 },
      { key: 'hurtBy', label: 'Hurt by touching (tag, empty = none)', value: '' },
      { key: 'invuln', label: 'Safe after a hit', value: 1, min: 0, max: 10, step: 0.1, unit: 's' },
      { key: 'regen', label: 'Heals per second', value: 0, min: 0, max: 50, step: 0.1 },
      { key: 'onZero', label: 'At zero', value: 'destroy', options: ['destroy', 'reset', 'hide', 'restart', 'scene', 'screen'] },
      { key: 'name', label: 'Scene or screen for "At zero"', value: '' },
      { key: 'variable', label: 'Show it in variable', value: '' },
      { key: 'flash', label: 'Flash when hit', value: true },
      { key: 'shake', label: 'Camera shake when hit', value: 0.15, min: 0, max: 2, step: 0.05 },
    ],
    methods: ['damage(amount)', 'heal(amount)', 'hp', 'maxHp'],
    create(me, s, game) {
      let hp = num(s.hp, 3), safe = 0;
      const max = () => num(s.hp, 3);
      const sync = () => { const v = str(s.variable, ''); if (v) game.set(v, Math.ceil(hp)); };
      const color = baseColor(me);
      const damage = (amount = 1) => {
        if (safe > 0 || hp <= 0 || amount <= 0) return false;
        hp = Math.max(0, hp - amount); safe = num(s.invuln, 1);
        me.emit('hurt', amount); sync();
        game.sound('hit', 0.5);
        if (num(s.shake, 0.15) > 0) game.shake(num(s.shake, 0.15), 0.25);
        if (bool(s.flash, true)) { me.setColor('#FF5A5A'); game.wait(0.12, () => { if (!me.dead) me.setColor(color); }); }
        if (hp <= 0) {
          me.emit('dead');
          const z = str(s.onZero, 'destroy');
          if (z === 'reset') { me.setPosition(me.home[0], me.home[1], me.home[2]); me.setVelocity(0, 0, 0); hp = max(); sync(); }
          else if (z === 'hide') me.hide();
          else if (z === 'destroy') { game.burst(me.position, { color, count: 16, speed: 3, shape: 'square' }); me.destroy(); }
          else sceneAction(game, z, str(s.name, ''));
        }
        return true;
      };
      const heal = (amount = 1) => { hp = Math.min(max(), hp + amount); sync(); };
      const touched = (other: unknown) => {
        const o = other as Actor;
        const by = str(s.hurtBy, '');
        if (!by || !(o instanceof Actor) || !matches(o, by)) return;
        if (o.getBehaviour('damager')) return; // that one deals its own damage
        damage(1);
      };
      return {
        api: { damage, heal },
        start() {
          Object.defineProperty(me, 'hp', { get: () => hp, configurable: true });
          Object.defineProperty(me, 'maxHp', { get: () => max(), configurable: true });
          sync();
        },
        update(dt) {
          if (safe > 0) { safe -= dt; if (bool(s.flash, true)) me.setOpacity(safe > 0 ? (Math.floor(safe * 12) % 2 ? 0.35 : 1) : 1); }
          const r = num(s.regen, 0);
          if (r > 0 && hp > 0 && hp < max()) { hp = Math.min(max(), hp + r * dt); sync(); }
        },
        on(event, a) { if (event === 'collide' || event === 'enter') touched(a); },
      };
    },
  },

  damager: {
    id: 'damager', label: 'Hurts on touch', applies: 'any',
    about: 'Hurts what touches it (objects with Health lose hit points), or sends it back to its start, or restarts the scene.',
    settings: [
      { key: 'targets', label: 'Hurts (name or tag)', value: 'player' },
      { key: 'amount', label: 'Damage', value: 1, min: 0, max: 1000, step: 1 },
      { key: 'do', label: 'Without Health', value: 'reset', options: ['reset', 'restart', 'destroy', 'nothing'] },
      { key: 'knock', label: 'Knock back', value: 4, min: 0, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'selfDestroy', label: 'Is used up', value: false },
      { key: 'cooldown', label: 'Cooldown', value: 0.5, min: 0, max: 10, step: 0.1, unit: 's' },
    ],
    methods: [],
    create(me, s, game) {
      let cool = 0;
      const hit = (other: unknown) => {
        const o = other as Actor;
        if (cool > 0 || !(o instanceof Actor) || o.dead || !matches(o, str(s.targets, 'player'))) return;
        cool = num(s.cooldown, 0.5);
        const dmg = o['damage'] as ((n: number) => boolean) | undefined;
        if (typeof dmg === 'function') dmg(num(s.amount, 1));
        else {
          const what = str(s.do, 'reset');
          if (what === 'reset') { o.setPosition(o.home[0], o.home[1], o.home[2]); o.setVelocity(0, 0, 0); game.sound('fail', 0.5); game.shake(0.15, 0.2); }
          else if (what === 'restart') game.restartScene();
          else if (what === 'destroy') { game.burst(o.position, { count: 12, speed: 3 }); o.destroy(); }
        }
        const k = num(s.knock, 4);
        if (k > 0 && o.body && !o.dead) {
          const a = o.position, b = me.position;
          const dx = a[0] - b[0], dz = a[2] - b[2], d = Math.hypot(dx, dz) || 1;
          o.setVelocity(dx / d * k, k * 0.6, dz / d * k);
        }
        if (bool(s.selfDestroy, false)) me.destroy();
      };
      return {
        update(dt) { if (cool > 0) cool -= dt; },
        on(event, a) { if (event === 'collide' || event === 'enter') hit(a); },
      };
    },
  },

  collectible: {
    id: 'collectible', label: 'Collectible', applies: 'any',
    about: 'Picked up on touch: adds to a variable, plays a sound, pops "+1" and sparkles, then disappears (or comes back later).',
    settings: [
      { key: 'by', label: 'Collected by (name or tag)', value: 'player' },
      { key: 'variable', label: 'Adds to variable', value: 'score' },
      { key: 'amount', label: 'Amount', value: 1, min: -1000, max: 1000, step: 1 },
      { key: 'sound', label: 'Sound', value: 'coin' },
      { key: 'popText', label: 'Pop the amount', value: true },
      { key: 'color', label: 'Sparkle colour', value: '#F2B33D' },
      { key: 'respawn', label: 'Comes back after (0 = never)', value: 0, min: 0, max: 120, step: 0.5, unit: 's' },
    ],
    methods: ['collect(by)'],
    create(me, s, game) {
      let taken = false;
      const collect = (by?: Actor) => {
        if (taken || !me.visible) return;
        taken = true;
        const v = str(s.variable, 'score'), amt = num(s.amount, 1);
        if (v) game.add(v, amt);
        const snd = str(s.sound, 'coin'); if (snd) game.sound(snd, 0.6);
        const p = me.position;
        if (bool(s.popText, true)) game.popText(amt >= 0 ? `+${amt}` : `${amt}`, [p[0], p[1] + 0.4, p[2]], { color: str(s.color, '#F2B33D') });
        game.burst(p, { color: str(s.color, '#F2B33D'), color2: '#FFFFFF', count: 12, speed: 2.5, shape: 'star' });
        me.emit('collected', by ?? null);
        const back = num(s.respawn, 0);
        if (back > 0) { me.hide(); game.wait(back, () => { if (!me.dead) { me.show(); taken = false; } }); }
        else me.destroy();
      };
      return {
        api: { collect },
        on(event, a) { if ((event === 'collide' || event === 'enter') && a instanceof Actor && matches(a, str(s.by, 'player'))) collect(a); },
      };
    },
  },

  bouncePad: {
    id: 'bouncePad', label: 'Bounce pad', applies: 'any',
    about: 'Throws whatever lands on it up into the air (and optionally forward), with a squash.',
    settings: [
      { key: 'power', label: 'Power', value: 12, min: 1, max: 50, step: 0.5, unit: 'm/s' },
      { key: 'tag', label: 'Only for (name or tag)', value: '' },
      { key: 'dirX', label: 'Push X', value: 0, min: -20, max: 20, step: 0.5, unit: 'm/s' },
      { key: 'dirZ', label: 'Push Z', value: 0, min: -20, max: 20, step: 0.5, unit: 'm/s' },
      { key: 'squash', label: 'Squash', value: true },
      { key: 'sound', label: 'Sound', value: 'jump' },
    ],
    methods: [],
    create(me, s, game) {
      let cool = 0;
      const launch = (o: Actor) => {
        if (cool > 0 || !o.body || !matches(o, str(s.tag, ''))) return;
        cool = 0.15;
        const v = o.velocity;
        o.setVelocity(v[0] + num(s.dirX, 0), num(s.power, 12), v[2] + num(s.dirZ, 0));
        o.body.grounded = false;
        const snd = str(s.sound, 'jump'); if (snd) game.sound(snd, 0.5);
        if (bool(s.squash, true)) punch(game, me, 1.2, 0.6, 1.2, 0.25);
        me.emit('bounced', o);
      };
      return {
        update(dt) { if (cool > 0) cool -= dt; },
        on(event, a) { if ((event === 'collide' || event === 'enter') && a instanceof Actor) launch(a); },
      };
    },
  },

  magnet: {
    id: 'magnet', label: 'Magnet', applies: 'any',
    about: 'Pulls objects with a tag toward itself when they are within range.',
    settings: [
      { key: 'tag', label: 'Pulls (name or tag)', value: 'coin' },
      { key: 'radius', label: 'Range', value: 4, min: 0.5, max: 50, step: 0.5, unit: 'm' },
      { key: 'strength', label: 'Pull speed', value: 8, min: 0.5, max: 50, step: 0.5, unit: 'm/s' },
      { key: 'repel', label: 'Push away instead', value: false },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update(dt) {
          const R = num(s.radius, 4), k = num(s.strength, 8) * (bool(s.repel, false) ? -1 : 1);
          const c = me.position;
          for (const a of allTargets(game, me, str(s.tag, 'coin'))) {
            const p = a.position;
            const dx = c[0] - p[0], dy = c[1] - p[1], dz = c[2] - p[2], d = Math.hypot(dx, dy, dz);
            if (d > R || d < 0.05) continue;
            const f = k * (1 - d / R * 0.5) * dt;
            a.moveBy(dx / d * Math.min(f, d), dy / d * Math.min(f, d), dz / d * Math.min(f, d));
          }
        },
      };
    },
  },

  wrapEdges: {
    id: 'wrapEdges', label: 'Wrap around', applies: 'any',
    about: 'Leaving one side of an area brings the object back on the other side, like old arcade games.',
    settings: [
      { key: 'width', label: 'Area width', value: 12, min: 1, max: 200, step: 0.5, unit: 'm' },
      { key: 'depth', label: 'Area height / depth', value: 20, min: 1, max: 200, step: 0.5, unit: 'm' },
      { key: 'around', label: 'Centred on', value: 'origin', options: ['origin', 'start'] },
      { key: 'axes', label: 'Wrap', value: 'both', options: ['both', 'across', 'along'] },
      PLANE,
    ],
    methods: [],
    create(me, s, game) {
      return {
        update() {
          const pl = planeOf(game, s.plane);
          const c = str(s.around, 'origin') === 'start' ? planar(pl, me.home) : [0, 0];
          const W = num(s.width, 12), H = num(s.depth, 20), ax = str(s.axes, 'both');
          let [a, b] = planar(pl, me.position);
          let moved = false;
          if (ax !== 'along') { if (a > c[0] + W / 2) { a -= W; moved = true; } else if (a < c[0] - W / 2) { a += W; moved = true; } }
          if (ax !== 'across') { if (b > c[1] + H / 2) { b -= H; moved = true; } else if (b < c[1] - H / 2) { b += H; moved = true; } }
          if (!moved) return;
          const p = me.position;
          if (pl === 'xz') me.setPosition(a, p[1], b); else me.setPosition(a, b, p[2]);
        },
      };
    },
  },

  dragMove: {
    id: 'dragMove', label: 'Drag with finger', applies: ['character', 'model', 'primitive', 'sprite', 'text'],
    about: 'Put a finger on the object and drag it; it can snap to a grid, fly back home, or be thrown.',
    settings: [
      { key: 'axis', label: 'Moves along', value: 'both', options: ['both', 'across', 'along'] },
      { key: 'grab', label: 'Grab distance', value: 0.8, min: 0.1, max: 5, step: 0.1, unit: 'm' },
      { key: 'snap', label: 'Snap to grid (0 = off)', value: 0, min: 0, max: 5, step: 0.1, unit: 'm' },
      { key: 'returnHome', label: 'Fly home when let go', value: false },
      { key: 'throw', label: 'Throw when let go', value: false },
      { key: 'lift', label: 'Lift while held', value: 0, min: 0, max: 3, step: 0.05, unit: 'm' },
      PLANE,
    ],
    methods: ['dragging'],
    create(me, s, game) {
      let held = false, off: [number, number] = [0, 0], last: [number, number] = [0, 0], vel: [number, number] = [0, 0], baseH = 0;
      me['dragging'] = false;
      const worldAt = (info: unknown): Vec3 | null => {
        const i = info as { x: number; y: number } | undefined;
        if (!i) return null;
        return game.toWorld(i.x, i.y, held ? baseH : me.y);
      };
      return {
        on(event, info) {
          const pl = planeOf(game, s.plane);
          if (event === 'pointerDown') {
            const w = worldAt(info); if (!w) return;
            const [px, py] = planar(pl, me.position), [wx, wy] = planar(pl, w);
            if (Math.hypot(wx - px, wy - py) > num(s.grab, 0.8)) return;
            held = true; me['dragging'] = true; off = [px - wx, py - wy]; last = [px, py]; vel = [0, 0];
            baseH = me.y;
            const lift = num(s.lift, 0); if (lift > 0 && pl === 'xz') me.moveBy(0, lift, 0);
            if (me.body) me.setVelocity(0, 0, 0);
            me.emit('grabbed');
          } else if (event === 'pointerMove' && held) {
            const w = worldAt(info); if (!w) return;
            const [wx, wy] = planar(pl, w);
            const [px, py] = planar(pl, me.position);
            const ax = str(s.axis, 'both');
            const nx = ax === 'along' ? px : wx + off[0], ny = ax === 'across' ? py : wy + off[1];
            vel = [(nx - last[0]) / Math.max(game.dt, 1 / 120), (ny - last[1]) / Math.max(game.dt, 1 / 120)]; last = [nx, ny];
            const p = me.position;
            if (pl === 'xz') me.setPosition(nx, p[1], ny); else me.setPosition(nx, ny, p[2]);
            if (me.body) me.setVelocity(0, 0, 0);
          } else if (event === 'pointerUp' && held) {
            held = false; me['dragging'] = false;
            const lift = num(s.lift, 0); if (lift > 0 && pl === 'xz') me.moveBy(0, -lift, 0);
            const g = num(s.snap, 0);
            const p = me.position;
            if (bool(s.returnHome, false)) game.tween(me, { position: me.home }, 0.25, { ease: 'back' });
            else if (g > 0) {
              const [a, b] = planar(pl, p);
              const sa = Math.round(a / g) * g, sb = Math.round(b / g) * g;
              game.tween(me, { position: pl === 'xz' ? [sa, p[1], sb] : [sa, sb, p[2]] }, 0.1, { ease: 'out' });
            } else if (bool(s.throw, false) && me.body) {
              const v = onPlane(pl, vel[0], vel[1]); me.setVelocity(v[0], v[1] + (pl === 'xz' ? 2 : 0), v[2]);
            }
            me.emit('dropped');
          }
        },
      };
    },
  },

  laneSwipe: {
    id: 'laneSwipe', label: 'Swipe between lanes', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Swipe left or right to hop between lanes; swipe up to jump.',
    settings: [
      { key: 'lanes', label: 'Lanes', value: 3, min: 2, max: 7, step: 1 },
      { key: 'width', label: 'Lane width', value: 1.5, min: 0.3, max: 10, step: 0.1, unit: 'm' },
      { key: 'time', label: 'Hop time', value: 0.12, min: 0.03, max: 1, step: 0.01, unit: 's' },
      { key: 'jump', label: 'Swipe-up jump (0 = off)', value: 7, min: 0, max: 30, step: 0.5 },
    ],
    methods: ['lane'],
    create(me, s, game) {
      let lane = 0;
      return {
        start() { me['lane'] = 0; },
        on(event, e) {
          if (event === 'keyDown') {
            if (e === 'ArrowLeft' || e === 'a') e = { dirX: -1, dirY: 0 }; else if (e === 'ArrowRight' || e === 'd') e = { dirX: 1, dirY: 0 }; else if (e === 'ArrowUp' || e === 'w') e = { dirX: 0, dirY: -1 }; else return;
          } else if (event !== 'swipe') return;
          const sw = e as SwipeEvent;
          if (Math.abs(sw.dirX) > Math.abs(sw.dirY)) {
            const n = Math.round(num(s.lanes, 3));
            const half = (n - 1) / 2;
            const next = Math.max(-Math.floor(half), Math.min(Math.ceil(half), lane + (sw.dirX > 0 ? 1 : -1)));
            if (next === lane) { punch(game, me, 1.1, 0.95, 1.1, 0.15); return; }
            lane = next; me['lane'] = lane;
            const p = me.position;
            game.tween(me, { position: [me.home[0] + lane * num(s.width, 1.5), p[1], p[2]] }, num(s.time, 0.12), { ease: 'out' });
            game.sound('whoosh', 0.3);
          } else if (sw.dirY < 0) jumpIfGrounded(me, game, num(s.jump, 7));
        },
      };
    },
  },

  keyMove: {
    id: 'keyMove', label: 'Arrow keys move', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Arrow keys or WASD move the object (space jumps). Good for testing on a computer and for keyboard games.',
    settings: [
      { key: 'speed', label: 'Speed', value: 5, min: 0.5, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'accel', label: 'Acceleration', value: 30, min: 1, max: 200, step: 1 },
      { key: 'axes', label: 'Moves', value: 'both', options: ['both', 'across'] },
      { key: 'jump', label: 'Space jump (0 = off)', value: 0, min: 0, max: 30, step: 0.5 },
      PLANE, FACE,
    ],
    methods: [],
    create(me, s, game) {
      let v: [number, number] = [0, 0];
      const k = (...names: string[]) => names.some((n) => game.input.keys.has(n));
      return {
        update(dt) {
          const pl = planeOf(game, s.plane);
          let ix = (k('ArrowRight', 'd', 'D') ? 1 : 0) - (k('ArrowLeft', 'a', 'A') ? 1 : 0);
          let iy = str(s.axes, 'both') === 'both' ? (pl === 'xz' ? (k('ArrowDown', 's', 'S') ? 1 : 0) - (k('ArrowUp', 'w', 'W') ? 1 : 0) : (k('ArrowUp', 'w', 'W') ? 1 : 0) - (k('ArrowDown', 's', 'S') ? 1 : 0)) : 0;
          if (pl === 'xy' && me.body && me.body.type === 'dynamic') iy = 0;
          const len = Math.hypot(ix, iy) || 1; ix /= len; iy /= len;
          const sp = num(s.speed, 5) * me.speedScale, a = Math.min(1, num(s.accel, 30) * dt / Math.max(sp, 0.1));
          v = [v[0] + (ix * sp - v[0]) * a, v[1] + (iy * sp - v[1]) * a];
          const o = onPlane(pl, v[0] * dt, v[1] * dt);
          me.moveBy(o[0], o[1], o[2]);
          me['moveSpeed'] = Math.hypot(v[0], v[1]);
          if (bool(s.face, true) && (ix || iy)) faceDir(me, pl, ix, iy);
        },
        on(event, key) { if (event === 'keyDown' && key === ' ') jumpIfGrounded(me, game, num(s.jump, 0)); },
      };
    },
  },

  holdSides: {
    id: 'holdSides', label: 'Hold left / right', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Hold the left half of the screen to move left, the right half to move right.',
    settings: [
      { key: 'speed', label: 'Speed', value: 5, min: 0.5, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'accel', label: 'Acceleration', value: 25, min: 1, max: 200, step: 1 },
      { key: 'limit', label: 'Stay within (0 = no limit)', value: 0, min: 0, max: 100, step: 0.5, unit: 'm' },
      FACE,
    ],
    methods: [],
    create(me, s, game) {
      let v = 0;
      return {
        update(dt) {
          const ptr = game.input.pointer;
          const dir = ptr.down ? (ptr.x < game.screen.width / 2 ? -1 : 1) : 0;
          const sp = num(s.speed, 5) * me.speedScale;
          v += (dir * sp - v) * Math.min(1, num(s.accel, 25) * dt / Math.max(sp, 0.1));
          let nx = me.x + v * dt;
          const lim = num(s.limit, 0);
          if (lim > 0) nx = Math.max(me.home[0] - lim, Math.min(me.home[0] + lim, nx));
          me.setPosition(nx, me.y, me.z);
          me['moveSpeed'] = Math.abs(v);
          if (bool(s.face, true) && dir) faceDir(me, planeOf(game, 'auto'), dir, 0);
        },
      };
    },
  },

  tiltMove: {
    id: 'tiltMove', label: 'Tilt the phone', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Tilting the phone moves the object (arrow keys do the same on a computer).',
    settings: [
      { key: 'speed', label: 'Top speed', value: 6, min: 0.5, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'sensitivity', label: 'Sensitivity', value: 1, min: 0.1, max: 5, step: 0.1 },
      { key: 'deadzone', label: 'Dead zone', value: 3, min: 0, max: 20, step: 1, unit: '°' },
      { key: 'axes', label: 'Moves', value: 'across', options: ['across', 'both'] },
      PLANE,
    ],
    methods: [],
    create(me, s, game) {
      let gx = 0, gy = 0;
      const onTilt = (e: DeviceOrientationEvent) => { gx = e.gamma ?? 0; gy = (e.beta ?? 0) - 35; };
      return {
        start() { if (typeof window !== 'undefined') window.addEventListener('deviceorientation', onTilt); },
        destroy() { if (typeof window !== 'undefined') window.removeEventListener('deviceorientation', onTilt); },
        update(dt) {
          const pl = planeOf(game, s.plane);
          const dz = num(s.deadzone, 3), sens = num(s.sensitivity, 1);
          const keys = game.input.keys;
          let ax = Math.abs(gx) > dz ? (gx - Math.sign(gx) * dz) / 30 * sens : 0;
          let ay = str(s.axes, 'across') === 'both' && Math.abs(gy) > dz ? (gy - Math.sign(gy) * dz) / 30 * sens : 0;
          if (keys.has('ArrowLeft')) ax = -1; if (keys.has('ArrowRight')) ax = 1;
          ax = Math.max(-1, Math.min(1, ax)); ay = Math.max(-1, Math.min(1, ay));
          const sp = num(s.speed, 6) * me.speedScale;
          const o = onPlane(pl, ax * sp * dt, (pl === 'xy' ? -ay : ay) * sp * dt);
          me.moveBy(o[0], o[1], o[2]);
          me['moveSpeed'] = Math.hypot(ax, ay) * sp;
        },
      };
    },
  },

  swipeDash: {
    id: 'swipeDash', label: 'Swipe to dash', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'A swipe dashes the object a short way in that direction.',
    settings: [
      { key: 'distance', label: 'Distance', value: 3, min: 0.5, max: 20, step: 0.5, unit: 'm' },
      { key: 'time', label: 'Dash time', value: 0.18, min: 0.05, max: 1, step: 0.01, unit: 's' },
      { key: 'cooldown', label: 'Cooldown', value: 0.4, min: 0, max: 5, step: 0.05, unit: 's' },
      { key: 'trail', label: 'Trail sparks', value: true },
      PLANE, FACE,
    ],
    methods: [],
    create(me, s, game) {
      let cool = 0;
      return {
        update(dt) { if (cool > 0) cool -= dt; },
        on(event, e) {
          if (event !== 'swipe' || cool > 0) return;
          const sw = e as SwipeEvent;
          const pl = planeOf(game, s.plane);
          const dx = sw.dirX, dy = pl === 'xz' ? sw.dirY : -sw.dirY;
          const len = Math.hypot(dx, dy) || 1, D = num(s.distance, 3);
          const o = onPlane(pl, dx / len * D, dy / len * D);
          const p = me.position;
          cool = num(s.cooldown, 0.4);
          if (bool(s.face, true)) faceDir(me, pl, dx, dy);
          if (bool(s.trail, true)) game.burst(p, { count: 10, speed: 1.5, color: '#FFFFFF' });
          game.tween(me, { position: [p[0] + o[0], p[1] + o[1], p[2] + o[2]] }, num(s.time, 0.18), { ease: 'out' });
          game.sound('whoosh', 0.4);
        },
      };
    },
  },

  tapToMove: {
    id: 'tapToMove', label: 'Tap to walk there', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Tap the ground and the object walks to that spot.',
    settings: [
      { key: 'speed', label: 'Speed', value: 4, min: 0.5, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'marker', label: 'Show a ring where tapped', value: true },
      PLANE, FACE,
    ],
    methods: [],
    create(me, s, game) {
      let goal: Vec3 | null = null;
      return {
        update(dt) {
          if (!goal) return;
          const pl = planeOf(game, s.plane);
          if (stepToward(me, pl, goal, num(s.speed, 4), dt, bool(s.face, true)) < 0.05) { goal = null; me['moveSpeed'] = 0; }
        },
        on(event, tapped) {
          if (event !== 'tapAnywhere' || tapped === me) return;
          const ptr = game.input.pointer;
          const w = game.toWorld(ptr.x, ptr.y, planeOf(game, s.plane) === 'xz' ? me.y : 0);
          if (!w) return;
          const runTo = me['runTo'] as ((p: PosLike) => void) | undefined;
          if (runTo) runTo(w); else goal = planeOf(game, s.plane) === 'xz' ? [w[0], me.y, w[2]] : [w[0], w[1], me.z];
          if (bool(s.marker, true)) game.burst(w, { count: 8, speed: 1, life: 0.4, color: '#FFFFFF', gravity: 0 });
        },
      };
    },
  },

  gravityFeel: {
    id: 'gravityFeel', label: 'Gravity feel', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Tunes how a falling object feels: lighter or heavier, faster falls, a floaty top of the jump, a speed limit.',
    settings: [
      { key: 'gravity', label: 'Gravity', value: 1, min: 0, max: 4, step: 0.05, unit: '×' },
      { key: 'fallBoost', label: 'Falls faster', value: 1.5, min: 1, max: 4, step: 0.05, unit: '×' },
      { key: 'hang', label: 'Float at the top', value: 0, min: 0, max: 0.9, step: 0.05 },
      { key: 'maxFall', label: 'Top fall speed', value: 20, min: 1, max: 100, step: 1, unit: 'm/s' },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update(dt) {
          const b = me.body; if (!b || b.type !== 'dynamic') return;
          const g = num(s.gravity, 1);
          const vy = b.vel[1];
          let scale = g;
          if (Math.abs(vy) < 1.5) scale = g * (1 - num(s.hang, 0));
          b.gravityScale = scale;
          if (vy < 0) b.vel[1] -= game.gravity * g * (num(s.fallBoost, 1.5) - 1) * dt;
          b.vel[1] = Math.max(-num(s.maxFall, 20), b.vel[1]);
        },
      };
    },
  },

  blink: {
    id: 'blink', label: 'Blink', applies: 'any',
    about: 'Shows and hides the object in a rhythm (lights, warnings, platforms that come and go).',
    settings: [
      { key: 'on', label: 'Shown for', value: 0.5, min: 0.05, max: 30, step: 0.05, unit: 's' },
      { key: 'off', label: 'Hidden for', value: 0.5, min: 0.05, max: 30, step: 0.05, unit: 's' },
      { key: 'startHidden', label: 'Starts hidden', value: false },
      { key: 'times', label: 'Blinks (0 = forever)', value: 0, min: 0, max: 100, step: 1 },
    ],
    methods: [],
    create(me, s) {
      let t = 0, shown = !bool(s.startHidden, false), count = 0, done = false;
      return {
        start() { if (!shown) me.hide(); },
        update(dt) {
          if (done) return;
          t += dt;
          const len = shown ? num(s.on, 0.5) : num(s.off, 0.5);
          if (t < len) return;
          t = 0; shown = !shown;
          if (shown) { me.show(); count++; const n = num(s.times, 0); if (n > 0 && count >= n) done = true; } else me.hide();
        },
      };
    },
  },

  timedAction: {
    id: 'timedAction', label: 'After a while', applies: 'any',
    about: 'After some seconds (once or again and again) it shows, hides, toggles or removes itself, or changes the scene, shows a screen or plays a sound.',
    settings: [
      { key: 'delay', label: 'After', value: 3, min: 0, max: 600, step: 0.5, unit: 's' },
      { key: 'do', label: 'Then', value: 'show', options: ['show', 'hide', 'toggle', 'destroy', 'scene', 'screen', 'restart', 'sound'] },
      { key: 'name', label: 'Scene, screen or sound', value: '' },
      { key: 'repeat', label: 'Repeat', value: false },
    ],
    methods: [],
    create(me, s, game) {
      let t = 0, fired = false;
      return {
        start() { if (str(s.do, 'show') === 'show') me.hide(); },
        update(dt) {
          if (fired) return;
          t += dt;
          if (t < num(s.delay, 3)) return;
          t = 0; if (!bool(s.repeat, false)) fired = true;
          const what = str(s.do, 'show');
          if (what === 'show') { me.show(); punch(game, me, 1.15, 1.15, 1.15, 0.25); }
          else if (what === 'hide') me.hide();
          else if (what === 'toggle') { if (me.visible) me.hide(); else me.show(); }
          else if (what === 'destroy') me.destroy();
          else if (what === 'sound') game.sound(str(s.name, 'click') || 'click', 0.6);
          else sceneAction(game, what, str(s.name, ''));
        },
      };
    },
  },

  fade: {
    id: 'fade', label: 'Fade', applies: 'any',
    about: 'Fades the object in, out, or in and out like a slow pulse.',
    settings: [
      { key: 'mode', label: 'Fade', value: 'in', options: ['in', 'out', 'pulse', 'inOut'] },
      { key: 'seconds', label: 'Time', value: 1, min: 0.05, max: 20, step: 0.05, unit: 's' },
      { key: 'delay', label: 'Start after', value: 0, min: 0, max: 60, step: 0.1, unit: 's' },
      { key: 'low', label: 'Lowest opacity', value: 0, min: 0, max: 1, step: 0.05 },
      { key: 'destroyAfter', label: 'Remove when faded out', value: false },
    ],
    methods: [],
    create(me, s) {
      let t = 0, ended = false;
      return {
        start() { if (['in', 'inOut'].includes(str(s.mode, 'in'))) me.setOpacity(num(s.low, 0)); },
        update(dt) {
          if (ended) return;
          t += dt;
          const d = t - num(s.delay, 0); if (d < 0) return;
          const T = num(s.seconds, 1), lo = num(s.low, 0), mode = str(s.mode, 'in');
          let a = 1;
          if (mode === 'in') a = lo + (1 - lo) * Math.min(1, d / T);
          else if (mode === 'out') a = 1 - (1 - lo) * Math.min(1, d / T);
          else if (mode === 'pulse') a = lo + (1 - lo) * (0.5 + 0.5 * Math.cos(d / T * Math.PI * 2));
          else { const k = Math.min(1, d / (T * 2)); a = lo + (1 - lo) * Math.sin(k * Math.PI); }
          me.setOpacity(a);
          const finished = (mode === 'in' || mode === 'out') ? d >= T : mode === 'inOut' ? d >= T * 2 : false;
          if (finished) { ended = true; if (bool(s.destroyAfter, false) && mode !== 'in') me.destroy(); }
        },
      };
    },
  },

  colorCycle: {
    id: 'colorCycle', label: 'Colour cycle', applies: ['primitive', 'model', 'sprite', 'text', 'character'],
    about: 'Changes colour through a list, smoothly or in steps.',
    settings: [
      { key: 'colors', label: 'Colours (comma list)', value: '#FF5A5A,#F2B33D,#58A77D,#4C8DFF' },
      { key: 'seconds', label: 'Each colour for', value: 0.5, min: 0.05, max: 10, step: 0.05, unit: 's' },
      { key: 'smooth', label: 'Blend', value: true },
    ],
    methods: [],
    create(me, s) {
      let t = 0;
      return {
        update(dt) {
          const list = str(s.colors, '').split(',').map((c) => c.trim()).filter((c) => /^#?[0-9a-fA-F]{6}$/.test(c)).map((c) => (c.startsWith('#') ? c : `#${c}`));
          if (list.length < 2) return;
          t += dt / num(s.seconds, 0.5);
          const i = Math.floor(t) % list.length, f = t - Math.floor(t);
          me.setColor(bool(s.smooth, true) ? lerpHex(list[i], list[(i + 1) % list.length], f) : list[i]);
        },
      };
    },
  },

  hitReact: {
    id: 'hitReact', label: 'React when hit', applies: 'any',
    about: 'When something bumps it or it is tapped, it jiggles, squashes, flashes, spins, grows or pops sparks.',
    settings: [
      { key: 'on', label: 'When', value: 'both', options: ['collide', 'tap', 'both'] },
      { key: 'react', label: 'Reaction', value: 'squash', options: ['jiggle', 'squash', 'flash', 'spin', 'grow', 'pop'] },
      { key: 'strength', label: 'Strength', value: 1, min: 0.1, max: 3, step: 0.05 },
      { key: 'color', label: 'Colour', value: '#FFFFFF' },
      { key: 'sound', label: 'Sound', value: '' },
    ],
    methods: [],
    create(me, s, game) {
      let jig = 0, cool = 0;
      const base = baseColor(me);
      const react = () => {
        if (cool > 0) return; cool = 0.12;
        const k = num(s.strength, 1);
        switch (str(s.react, 'squash')) {
          case 'jiggle': jig = 0.35; break;
          case 'squash': punch(game, me, 1 + 0.25 * k, 1 - 0.3 * Math.min(k, 2.5), 1 + 0.25 * k, 0.3); break;
          case 'flash': me.setColor(str(s.color, '#FFFFFF')); game.wait(0.1, () => { if (!me.dead) me.setColor(base); }); break;
          case 'spin': game.tween(me, { yaw: me.yaw + 360 }, 0.4 / Math.max(0.3, k), { ease: 'out' }); break;
          case 'grow': punch(game, me, 1 + 0.3 * k, 1 + 0.3 * k, 1 + 0.3 * k, 0.3); break;
          case 'pop': game.burst(me.position, { color: str(s.color, '#FFFFFF'), count: Math.round(10 * k), speed: 2.5 * k, shape: 'star' }); break;
          default: break;
        }
        const snd = str(s.sound, ''); if (snd) game.sound(snd, 0.5);
      };
      let prev = 0;
      return {
        update(dt) {
          if (cool > 0) cool -= dt;
          const r = me.entity.getLocalEulerAngles();
          const off = jig > 0 ? Math.sin(jig * 60) * 12 * num(s.strength, 1) * (jig / 0.35) : 0;
          if (off !== prev) { me.entity.setLocalEulerAngles(r.x, r.y, r.z + off - prev); prev = off; }
          if (jig > 0) jig = Math.max(0, jig - dt);
        },
        on(event) {
          const when = str(s.on, 'both');
          if ((event === 'collide' && when !== 'tap') || (event === 'tap' && when !== 'collide')) react();
        },
      };
    },
  },

  squashLand: {
    id: 'squashLand', label: 'Squash and stretch', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Squashes when it lands and stretches while it jumps, so jumps feel springy.',
    settings: [
      { key: 'amount', label: 'Squash', value: 0.3, min: 0, max: 0.8, step: 0.05 },
      { key: 'stretch', label: 'Stretch in the air', value: 0.15, min: 0, max: 0.6, step: 0.05 },
      { key: 'time', label: 'Recover time', value: 0.18, min: 0.05, max: 1, step: 0.01, unit: 's' },
      { key: 'minSpeed', label: 'Only from falls faster than', value: 2, min: 0, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'dust', label: 'Dust puff', value: true },
    ],
    methods: [],
    create(me, s, game) {
      let wasGrounded = true, lastVy = 0, squash = 0, prev: Vec3 = [1, 1, 1];
      return {
        update(dt) {
          const g = me.grounded, vy = me.velocity[1];
          if (g && !wasGrounded && -lastVy > num(s.minSpeed, 2)) {
            squash = 1;
            if (bool(s.dust, true)) game.burst(me.position, { count: 8, speed: 1.2, color: '#D8D2C4', life: 0.4, gravity: 0 });
          }
          wasGrounded = g; lastVy = vy;
          squash = Math.max(0, squash - dt / num(s.time, 0.18));
          const sq = num(s.amount, 0.3) * Math.sin(squash * Math.PI / 2);
          const st = !g ? Math.min(1, Math.abs(vy) / 10) * num(s.stretch, 0.15) : 0;
          const want: Vec3 = [1 + sq * 0.6 - st * 0.4, 1 - sq + st, 1 + sq * 0.6 - st * 0.4];
          const e = me.entity, ls = e.getLocalScale();
          e.setLocalScale(ls.x / prev[0] * want[0], ls.y / prev[1] * want[1], ls.z / prev[2] * want[2]);
          prev = want;
        },
      };
    },
  },

  countdown: {
    id: 'countdown', label: 'Timer', applies: 'any',
    about: 'Counts seconds down (or up) into a variable, ticks in the last seconds, and at the end restarts, changes scene or shows a screen.',
    settings: [
      { key: 'variable', label: 'Variable', value: 'time' },
      { key: 'seconds', label: 'Seconds', value: 60, min: 1, max: 3600, step: 1, unit: 's' },
      { key: 'direction', label: 'Counts', value: 'down', options: ['down', 'up'] },
      { key: 'then', label: 'At the end', value: 'none', options: ['none', 'restart', 'scene', 'screen'] },
      { key: 'name', label: 'Scene or screen', value: '' },
      { key: 'warnAt', label: 'Tick in the last', value: 5, min: 0, max: 60, step: 1, unit: 's' },
    ],
    methods: ['timeLeft'],
    create(me, s, game) {
      let t = 0, done = false, lastShown = -1;
      return {
        start() { game.set(str(s.variable, 'time'), str(s.direction, 'down') === 'down' ? Math.round(num(s.seconds, 60)) : 0); },
        update(dt) {
          if (done) return;
          t += dt;
          const total = num(s.seconds, 60), left = Math.max(0, total - t);
          me['timeLeft'] = left;
          const shown = str(s.direction, 'down') === 'down' ? Math.ceil(left) : Math.floor(Math.min(t, total));
          if (shown !== lastShown) {
            lastShown = shown; game.set(str(s.variable, 'time'), shown);
            if (left > 0 && left <= num(s.warnAt, 5)) game.sound('click', 0.4);
          }
          if (left <= 0) { done = true; me.emit('timeUp'); game.sound('whistle', 0.6); sceneAction(game, str(s.then, 'none'), str(s.name, '')); }
        },
      };
    },
  },

  varTicker: {
    id: 'varTicker', label: 'Add over time', applies: 'any',
    about: 'Adds an amount to a variable every few seconds, up to an optional limit (points for surviving, energy that refills).',
    settings: [
      { key: 'variable', label: 'Variable', value: 'score' },
      { key: 'amount', label: 'Adds', value: 1, min: -1000, max: 1000, step: 1 },
      { key: 'every', label: 'Every', value: 1, min: 0.05, max: 600, step: 0.05, unit: 's' },
      { key: 'limit', label: 'Stops at (0 = never)', value: 0, min: -100000, max: 100000, step: 1 },
    ],
    methods: [],
    create(_me, s, game) {
      let t = 0;
      return {
        update(dt) {
          t += dt;
          const every = num(s.every, 1); if (t < every) return;
          t -= every;
          const v = str(s.variable, 'score'), amt = num(s.amount, 1), lim = num(s.limit, 0);
          const cur = Number(game.get(v) ?? 0) || 0;
          if (lim !== 0 && ((amt > 0 && cur >= lim) || (amt < 0 && cur <= lim))) return;
          let next = cur + amt;
          if (lim !== 0) next = amt > 0 ? Math.min(lim, next) : Math.max(lim, next);
          game.set(v, next);
        },
      };
    },
  },

  shooter: {
    id: 'shooter', label: 'Shooter', applies: 'any',
    about: 'Fires copies of a bullet object forward, up, at a target or at the finger: all the time, on tap, while held, or when a target is in range.',
    settings: [
      { key: 'bullet', label: 'Bullet object', value: 'Bullet' },
      { key: 'rate', label: 'Shots per second', value: 2, min: 0.1, max: 30, step: 0.1 },
      { key: 'speed', label: 'Bullet speed', value: 12, min: 1, max: 100, step: 0.5, unit: 'm/s' },
      { key: 'aim', label: 'Aim', value: 'forward', options: ['forward', 'up', 'down', 'left', 'right', 'target', 'pointer'] },
      { key: 'fire', label: 'Fires', value: 'always', options: ['always', 'tap', 'hold', 'inRange'] },
      { key: 'target', label: 'Target (name or tag)', value: 'enemy' },
      { key: 'range', label: 'Range', value: 10, min: 0.5, max: 200, step: 0.5, unit: 'm' },
      { key: 'shots', label: 'Bullets per shot', value: 1, min: 1, max: 12, step: 1 },
      { key: 'spread', label: 'Spread', value: 0, min: 0, max: 90, step: 1, unit: '°' },
      { key: 'life', label: 'Bullets last', value: 2, min: 0.1, max: 20, step: 0.1, unit: 's' },
      { key: 'sound', label: 'Sound', value: 'whoosh' },
      { key: 'reuse', label: 'Reuse bullets (faster)', value: true },
    ],
    methods: ['fire()'],
    create(me, s, game) {
      const flying: Array<{ a: Actor; v: Vec3; age: number }> = [];
      // Spent bullets wait here hidden and are fired again: no new object per shot.
      const parked: Actor[] = [];
      const POOL_MAX = 64;
      const take = (name: string, at: Vec3): Actor | null => {
        while (bool(s.reuse, true) && parked.length) {
          const b = parked.pop()!;
          if (b.dead) continue;
          b.setPosition(at[0], at[1], at[2]);
          b.setVelocity(0, 0, 0);
          b.setRotation(...(b.built.obj.rotation as Vec3));
          b.emit('reset');
          return b;
        }
        return game.spawn(name, at);
      };
      const retire = (b: Actor) => {
        if (b.dead) return;
        if (bool(s.reuse, true) && parked.length < POOL_MAX) { b.hide(); b.setVelocity(0, 0, 0); parked.push(b); }
        else b.destroy();
      };
      let cool = 0;
      const dirOf = (): Vec3 | null => {
        const aim = str(s.aim, 'forward'); const p = me.position;
        switch (aim) {
          case 'up': return [0, 1, 0];
          case 'down': return [0, -1, 0];
          case 'left': return [-1, 0, 0];
          case 'right': return [1, 0, 0];
          case 'target': { const t = findTarget(game, me, str(s.target, 'enemy')); if (!t) return null; const q = t.position; return [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; }
          case 'pointer': { const ptr = game.input.pointer; const w = game.toWorld(ptr.x, ptr.y, is2d(game) ? 0 : p[1]); if (!w) return null; return [w[0] - p[0], is2d(game) ? w[1] - p[1] : 0, w[2] - p[2]]; }
          default: { if (is2d(game)) return [me.entity.getLocalScale().x < 0 ? -1 : 1, 0, 0]; const f = me.forward(); return [f[0], f[1], f[2]]; }
        }
      };
      const fire = () => {
        const name = str(s.bullet, 'Bullet');
        if (!name || name === me.name) return false;
        const d = dirOf(); if (!d) return false;
        const len = Math.hypot(d[0], d[1], d[2]) || 1;
        const n = Math.round(num(s.shots, 1)), spread = num(s.spread, 0) * Math.PI / 180;
        const twoD = is2d(game);
        for (let i = 0; i < n; i++) {
          const ang = n > 1 ? (i / (n - 1) - 0.5) * spread : (Math.random() - 0.5) * spread * 0.3;
          let v: Vec3 = [d[0] / len, d[1] / len, d[2] / len];
          const c = Math.cos(ang), sn = Math.sin(ang);
          v = twoD ? [v[0] * c - v[1] * sn, v[0] * sn + v[1] * c, 0] : [v[0] * c + v[2] * sn, v[1], -v[0] * sn + v[2] * c];
          const p = me.position;
          const b = take(name, [p[0] + v[0] * 0.5, p[1] + v[1] * 0.5, p[2] + v[2] * 0.5]);
          if (!b) return false;
          b.show();
          const sp = num(s.speed, 12);
          flying.push({ a: b, v: [v[0] * sp, v[1] * sp, v[2] * sp], age: 0 });
          if (b.body) b.body.gravityScale = 0;
        }
        const snd = str(s.sound, 'whoosh'); if (snd) game.sound(snd, 0.25);
        me.emit('fired');
        return true;
      };
      return {
        api: { fire },
        update(dt) {
          if (cool > 0) cool -= dt;
          const mode = str(s.fire, 'always');
          let want = mode === 'always' || (mode === 'hold' && game.input.pointer.down);
          if (mode === 'inRange') { const t = findTarget(game, me, str(s.target, 'enemy')); want = !!t && me.distanceTo(t) <= num(s.range, 10); }
          if (want && cool <= 0 && fire()) cool = 1 / num(s.rate, 2);
          const life = num(s.life, 2);
          for (let i = flying.length - 1; i >= 0; i--) {
            const f = flying[i];
            // A bullet a rule or another behaviour removed or hid (it hit something) leaves the flight.
            if (f.a.dead) { flying.splice(i, 1); continue; }
            if (!f.a.visible) { retire(f.a); flying.splice(i, 1); continue; }
            f.age += dt;
            f.a.moveBy(f.v[0] * dt, f.v[1] * dt, f.v[2] * dt);
            if (f.a.body) f.a.setVelocity(0, 0, 0);
            if (f.age >= life) { retire(f.a); flying.splice(i, 1); }
          }
        },
        // When the shooter itself is removed mid-game, its waiting bullets go too (a scene change clears everything anyway).
        destroy() { if (me.dead) for (const b of parked) if (!b.dead) b.destroy(); parked.length = 0; },
        on(event) { if (event === 'tapAnywhere' && str(s.fire, 'always') === 'tap' && cool <= 0 && fire()) cool = 1 / num(s.rate, 2); },
      };
    },
  },

  waypoints: {
    id: 'waypoints', label: 'Follow waypoints', applies: ['character', 'model', 'primitive', 'sprite', 'camera'],
    about: 'Moves through markers named prefix-1, prefix-2, … in order: looping, back and forth, or once.',
    settings: [
      { key: 'prefix', label: 'Marker names start with', value: 'wp' },
      { key: 'speed', label: 'Speed', value: 3, min: 0.1, max: 50, step: 0.1, unit: 'm/s' },
      { key: 'loop', label: 'At the end', value: 'loop', options: ['loop', 'pingpong', 'once'] },
      { key: 'pause', label: 'Wait at each', value: 0, min: 0, max: 10, step: 0.1, unit: 's' },
      FACE,
    ],
    methods: [],
    create(me, s, game) {
      let i = 0, dir = 1, wait = 0, done = false;
      const points = (): Vec3[] => {
        const out: Vec3[] = []; const pre = str(s.prefix, 'wp');
        for (let k = 1; k <= 50; k++) { const m = game.marker(`${pre}-${k}`) ?? game.marker(`${pre}${k}`); if (!m) break; out.push(m); }
        return out;
      };
      return {
        update(dt) {
          if (done) return;
          if (wait > 0) { wait -= dt; me['moveSpeed'] = 0; return; }
          const pts = points(); if (!pts.length) return;
          i = Math.max(0, Math.min(pts.length - 1, i));
          const t = pts[i], p = me.position;
          const dx = t[0] - p[0], dy = t[1] - p[1], dz = t[2] - p[2], d = Math.hypot(dx, dy, dz);
          if (d < 0.05) {
            wait = num(s.pause, 0);
            const mode = str(s.loop, 'loop');
            if (mode === 'pingpong') { if (i + dir >= pts.length || i + dir < 0) dir = -dir; i += dir; }
            else if (i + 1 >= pts.length) { if (mode === 'once') { done = true; me.emit('pathDone'); } else i = 0; }
            else i++;
            return;
          }
          const step = Math.min(d, num(s.speed, 3) * me.speedScale * dt);
          me.moveBy(dx / d * step, dy / d * step, dz / d * step);
          if (bool(s.face, true)) faceDir(me, planeOf(game, 'auto'), dx, planeOf(game, 'auto') === 'xz' ? dz : dy);
          me['moveSpeed'] = num(s.speed, 3);
        },
      };
    },
  },

  trackAxis: {
    id: 'trackAxis', label: 'Track along a line', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Slides along one axis to stay in line with a target, like a goalkeeper or a paddle, at a top speed and with some error.',
    settings: [
      { key: 'target', label: 'Target (name or tag)', value: 'Ball' },
      { key: 'axis', label: 'Axis', value: 'x', options: ['x', 'y', 'z'] },
      { key: 'speed', label: 'Top speed', value: 5, min: 0.1, max: 50, step: 0.1, unit: 'm/s' },
      { key: 'limit', label: 'Stay within (0 = no limit)', value: 4, min: 0, max: 100, step: 0.5, unit: 'm' },
      { key: 'error', label: 'Aim error', value: 0.3, min: 0, max: 3, step: 0.05, unit: 'm' },
    ],
    methods: [],
    create(me, s, game) {
      let err = 0, t = 0;
      return {
        update(dt) {
          t -= dt; if (t <= 0) { t = 1; err = (Math.random() * 2 - 1) * num(s.error, 0.3); }
          const tgt = findTarget(game, me, str(s.target, 'Ball')); if (!tgt) return;
          const ax = { x: 0, y: 1, z: 2 }[str(s.axis, 'x')] ?? 0;
          const p = me.position;
          let want = tgt.position[ax] + err;
          const lim = num(s.limit, 4); if (lim > 0) want = Math.max(me.home[ax] - lim, Math.min(me.home[ax] + lim, want));
          const d = want - p[ax], step = Math.sign(d) * Math.min(Math.abs(d), num(s.speed, 5) * me.speedScale * dt);
          const np: Vec3 = [p[0], p[1], p[2]]; np[ax] += step;
          me.setPosition(np[0], np[1], np[2]);
          me['moveSpeed'] = Math.abs(step) / Math.max(dt, 1e-4);
        },
      };
    },
  },

  kickable: {
    id: 'kickable', label: 'Kickable', applies: ['primitive', 'model', 'sprite'],
    about: 'A ball that gets kicked away from whatever touches it, with a little lift.',
    settings: [
      { key: 'by', label: 'Kicked by (name or tag, empty = any)', value: '' },
      { key: 'power', label: 'Kick power', value: 8, min: 0.5, max: 50, step: 0.5, unit: 'm/s' },
      { key: 'lift', label: 'Lift', value: 3, min: 0, max: 30, step: 0.5, unit: 'm/s' },
      { key: 'sound', label: 'Sound', value: 'hit' },
    ],
    methods: [],
    create(me, s, game) {
      let cool = 0;
      return {
        update(dt) { if (cool > 0) cool -= dt; },
        on(event, other) {
          if (event !== 'collide' || cool > 0 || !(other instanceof Actor) || !me.body || !matches(other, str(s.by, ''))) return;
          cool = 0.2;
          const a = me.position, b = other.position;
          const twoD = is2d(game);
          const dx = a[0] - b[0], dz = twoD ? 0 : a[2] - b[2], d = Math.hypot(dx, dz) || 1;
          const P = num(s.power, 8);
          me.setVelocity(dx / d * P, num(s.lift, 3), dz / d * P);
          const snd = str(s.sound, 'hit'); if (snd) game.sound(snd, 0.5);
          me.emit('kicked', other);
        },
      };
    },
  },

  shuttleMove: {
    id: 'shuttleMove', label: 'Back and forth', applies: 'any',
    about: 'Moves by an offset and back again with an easy start and stop, resting at each end: moving platforms, doors, sliding traps.',
    settings: [
      { key: 'dx', label: 'Move X', value: 3, min: -50, max: 50, step: 0.1, unit: 'm' },
      { key: 'dy', label: 'Move Y', value: 0, min: -50, max: 50, step: 0.1, unit: 'm' },
      { key: 'dz', label: 'Move Z', value: 0, min: -50, max: 50, step: 0.1, unit: 'm' },
      { key: 'seconds', label: 'One way takes', value: 2, min: 0.1, max: 60, step: 0.1, unit: 's' },
      { key: 'pause', label: 'Rest at each end', value: 0.5, min: 0, max: 10, step: 0.1, unit: 's' },
      { key: 'ease', label: 'Motion', value: 'smooth', options: ['smooth', 'linear'] },
    ],
    methods: [],
    create(me, s) {
      let t = 0;
      const apply = offsetter(me);
      return {
        update(dt) {
          t += dt;
          const T = num(s.seconds, 2), P = num(s.pause, 0.5), cyc = 2 * (T + P);
          const f = t % cyc;
          let k: number;
          if (f < T) k = f / T; else if (f < T + P) k = 1; else if (f < 2 * T + P) k = 1 - (f - T - P) / T; else k = 0;
          if (str(s.ease, 'smooth') === 'smooth') k = k * k * (3 - 2 * k);
          apply([num(s.dx, 3) * k, num(s.dy, 0) * k, num(s.dz, 0) * k], dt);
        },
      };
    },
  },

  fallingPlatform: {
    id: 'fallingPlatform', label: 'Falls when stepped on', applies: ['primitive', 'model', 'sprite'],
    about: 'Shakes when someone stands on it, then drops away, and comes back after a while.',
    settings: [
      { key: 'by', label: 'Triggered by (name or tag)', value: 'player' },
      { key: 'delay', label: 'Shakes for', value: 0.5, min: 0, max: 5, step: 0.05, unit: 's' },
      { key: 'fall', label: 'Fall speed', value: 9, min: 1, max: 40, step: 0.5 },
      { key: 'respawn', label: 'Comes back after (0 = never)', value: 3, min: 0, max: 60, step: 0.5, unit: 's' },
    ],
    methods: [],
    create(me, s, game) {
      let state: 'idle' | 'shake' | 'fall' | 'gone' = 'idle', t = 0, v = 0, jig = 0;
      return {
        update(dt) {
          if (state === 'shake') {
            t -= dt; const j = (Math.random() * 2 - 1) * 0.03; me.moveBy(j - jig, 0, 0); jig = j;
            if (t <= 0) { me.moveBy(-jig, 0, 0); jig = 0; state = 'fall'; v = 0; }
          } else if (state === 'fall') {
            v += num(s.fall, 9) * dt; me.moveBy(0, -v * dt, 0);
            if (me.y < me.home[1] - 15) {
              state = 'gone'; me.hide();
              const back = num(s.respawn, 3);
              if (back > 0) game.wait(back, () => { if (me.dead) return; me.setPosition(me.home[0], me.home[1], me.home[2]); me.show(); punch(game, me, 1.15, 1.15, 1.15, 0.25); state = 'idle'; });
            }
          }
        },
        on(event, other) {
          if (state !== 'idle' || (event !== 'collide' && event !== 'enter') || !(other instanceof Actor) || !matches(other, str(s.by, 'player'))) return;
          state = 'shake'; t = num(s.delay, 0.5);
        },
      };
    },
  },

  breakable: {
    id: 'breakable', label: 'Breakable', applies: 'any',
    about: 'Breaks after a number of hits (taps or touches): shards fly, the camera nudges and points are added.',
    settings: [
      { key: 'hits', label: 'Hits to break', value: 1, min: 1, max: 50, step: 1 },
      { key: 'by', label: 'Hit by (tap, or a name or tag)', value: 'tap' },
      { key: 'variable', label: 'Adds to variable', value: 'score' },
      { key: 'amount', label: 'Amount', value: 10, min: -1000, max: 1000, step: 1 },
      { key: 'color', label: 'Shard colour', value: '#B8BEC9' },
      { key: 'shake', label: 'Camera shake', value: 0.1, min: 0, max: 1, step: 0.05 },
      { key: 'sound', label: 'Sound', value: 'smash' },
    ],
    methods: ['hitsLeft'],
    create(me, s, game) {
      let left = num(s.hits, 1), cool = 0;
      const hit = () => {
        if (cool > 0 || left <= 0) return; cool = 0.1;
        left--; me['hitsLeft'] = left;
        if (left > 0) { punch(game, me, 0.9, 0.9, 0.9, 0.15); game.sound('hit', 0.4); return; }
        const v = str(s.variable, 'score'); if (v) game.add(v, num(s.amount, 10));
        game.burst(me.position, { color: str(s.color, '#B8BEC9'), color2: '#FFFFFF', count: 18, speed: 3.5, shape: 'square', gravity: 6 });
        if (num(s.shake, 0.1) > 0) game.shake(num(s.shake, 0.1), 0.2);
        const snd = str(s.sound, 'smash'); if (snd) game.sound(snd, 0.6);
        me.emit('broken'); me.destroy();
      };
      return {
        start() { me['hitsLeft'] = left; },
        update(dt) { if (cool > 0) cool -= dt; },
        on(event, other) {
          const by = str(s.by, 'tap');
          if (by === 'tap') { if (event === 'tap') hit(); return; }
          if ((event === 'collide' || event === 'enter') && other instanceof Actor && matches(other, by)) hit();
        },
      };
    },
  },

  tapAction: {
    id: 'tapAction', label: 'When tapped', applies: 'any',
    about: 'Does one thing when the object is tapped: add to a variable, rotate, grow, spin, flip, jump, vanish, change scene, show a screen or play a sound.',
    settings: [
      { key: 'do', label: 'Does', value: 'addVar', options: ['addVar', 'rotate', 'grow', 'spin', 'flip', 'jump', 'destroy', 'scene', 'screen', 'sound'] },
      { key: 'name', label: 'Variable, scene, screen or sound', value: 'score' },
      { key: 'amount', label: 'Amount (or degrees)', value: 1, min: -1000, max: 1000, step: 1 },
      { key: 'time', label: 'Animation time', value: 0.2, min: 0.03, max: 2, step: 0.01, unit: 's' },
    ],
    methods: [],
    create(me, s, game) {
      let busy = 0;
      return {
        update(dt) { if (busy > 0) busy -= dt; },
        on(event) {
          if (event !== 'tap' || busy > 0) return;
          const what = str(s.do, 'addVar'), name = str(s.name, ''), amt = num(s.amount, 1), T = num(s.time, 0.2);
          busy = Math.min(T, 0.5);
          switch (what) {
            case 'addVar': if (name) { game.add(name, amt); game.popText(amt >= 0 ? `+${amt}` : `${amt}`, me.position); } punch(game, me, 1.1, 0.9, 1.1, 0.2); game.sound('click', 0.4); break;
            case 'rotate': { const r = me.rotation; game.tween(me, { rotation: is2d(game) ? [r[0], r[1], r[2] + amt] : [r[0], r[1] + amt, r[2]] }, T, { ease: 'back' }); game.sound('click', 0.4); break; }
            case 'grow': { const sc = me.scale; const k = 1 + amt / 100; game.tween(me, { scale: [sc[0] * k, sc[1] * k, sc[2] * k] }, T, { ease: 'back' }); break; }
            case 'spin': game.tween(me, { yaw: me.yaw + 360 }, T * 2, { ease: 'out' }); break;
            case 'flip': { const r = me.rotation; game.tween(me, { rotation: [r[0] + 180, r[1], r[2]] }, T, { ease: 'inOut' }); break; }
            case 'jump': jumpIfGrounded(me, game, Math.abs(amt) || 6) || game.tween(me, { position: [me.x, me.y + 0.5, me.z] }, T / 2, { ease: 'out', then: () => game.tween(me, { position: [me.x, me.y - 0.5, me.z] }, T / 2, { ease: 'in' }) }); break;
            case 'destroy': game.burst(me.position, { count: 12, speed: 3 }); game.sound('pop', 0.5); me.destroy(); break;
            case 'sound': game.sound(name || 'click', 0.6); break;
            default: sceneAction(game, what, name);
          }
          me.emit('tapped');
        },
      };
    },
  },

  snapGrid: {
    id: 'snapGrid', label: 'Snap to grid', applies: 'any',
    about: 'Keeps the object lined up on a grid (it slides into the nearest cell when it is let go).',
    settings: [
      { key: 'size', label: 'Cell size', value: 1, min: 0.1, max: 10, step: 0.05, unit: 'm' },
      { key: 'smooth', label: 'Slide speed', value: 12, min: 1, max: 60, step: 1 },
      PLANE,
    ],
    methods: [],
    create(me, s, game) {
      return {
        update(dt) {
          if (me['dragging']) return;
          const pl = planeOf(game, s.plane), g = num(s.size, 1);
          const p = me.position; const [a, b] = planar(pl, p);
          const ta = Math.round(a / g) * g, tb = Math.round(b / g) * g;
          const k = Math.min(1, num(s.smooth, 12) * dt);
          const na = a + (ta - a) * k, nb = b + (tb - b) * k;
          if (Math.abs(na - a) + Math.abs(nb - b) < 1e-5) return;
          if (pl === 'xz') me.setPosition(na, p[1], nb); else me.setPosition(na, nb, p[2]);
        },
      };
    },
  },

  buoyancy: {
    id: 'buoyancy', label: 'Floats in water', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Below the water line it is pushed up and slowed down, so it bobs on the surface.',
    settings: [
      { key: 'waterY', label: 'Water line', value: 0, min: -50, max: 50, step: 0.1, unit: 'm' },
      { key: 'strength', label: 'Lift', value: 15, min: 1, max: 60, step: 0.5 },
      { key: 'drag', label: 'Water drag', value: 2, min: 0, max: 10, step: 0.1 },
      { key: 'splash', label: 'Splash', value: true },
    ],
    methods: [],
    create(me, s, game) {
      let wasIn = false;
      return {
        update(dt) {
          const b = me.body; if (!b) return;
          const depth = num(s.waterY, 0) - me.y;
          const inside = depth > 0;
          if (inside && !wasIn && bool(s.splash, true) && b.vel[1] < -2) game.burst([me.x, num(s.waterY, 0), me.z], { color: '#8CC8FF', color2: '#FFFFFF', count: 12, speed: 2.5, gravity: 6 });
          wasIn = inside;
          if (!inside) return;
          b.vel[1] += num(s.strength, 15) * Math.min(depth, 1.5) * dt;
          const k = Math.max(0, 1 - num(s.drag, 2) * dt);
          b.vel[0] *= k; b.vel[1] *= k; b.vel[2] *= k;
        },
      };
    },
  },

  conveyor: {
    id: 'conveyor', label: 'Conveyor', applies: ['primitive', 'model', 'sprite'],
    about: 'Carries along whatever stands on it (its size is the belt).',
    settings: [
      { key: 'speed', label: 'Speed', value: 2, min: -20, max: 20, step: 0.1, unit: 'm/s' },
      { key: 'axis', label: 'Direction', value: 'x', options: ['x', 'z', 'y'] },
      { key: 'tag', label: 'Only carries (name or tag)', value: '' },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update(dt) {
          const ax = str(s.axis, 'x'), v = num(s.speed, 2) * dt;
          for (const a of allTargets(game, me, str(s.tag, ''))) {
            if (!a.body || a.body.type === 'static' || !insideBox(me, a, 0.1)) continue;
            if (a.y < me.y) continue;
            a.moveBy(ax === 'x' ? v : 0, ax === 'y' ? v : 0, ax === 'z' ? v : 0);
          }
        },
      };
    },
  },

  windZone: {
    id: 'windZone', label: 'Wind zone', applies: ['primitive', 'model', 'sprite', 'effect'],
    about: 'Pushes everything inside its box in one direction: fans, currents, updrafts.',
    settings: [
      { key: 'fx', label: 'Push X', value: 0, min: -50, max: 50, step: 0.5 },
      { key: 'fy', label: 'Push Y', value: 12, min: -50, max: 50, step: 0.5 },
      { key: 'fz', label: 'Push Z', value: 0, min: -50, max: 50, step: 0.5 },
      { key: 'tag', label: 'Only pushes (name or tag)', value: '' },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update(dt) {
          for (const a of allTargets(game, me, str(s.tag, ''))) {
            if (!a.body || a.body.type !== 'dynamic' || !insideBox(me, a, 0)) continue;
            a.push(num(s.fx, 0) * dt, num(s.fy, 12) * dt, num(s.fz, 0) * dt);
          }
        },
      };
    },
  },

  teleporter: {
    id: 'teleporter', label: 'Teleporter', applies: 'any',
    about: 'Sends whatever enters it to another object or marker, with a flash of sparks.',
    settings: [
      { key: 'to', label: 'Sends to (object or marker)', value: 'Exit' },
      { key: 'by', label: 'Works for (name or tag)', value: 'player' },
      { key: 'cooldown', label: 'Cooldown', value: 1, min: 0, max: 10, step: 0.1, unit: 's' },
      { key: 'keepSpeed', label: 'Keep speed', value: true },
    ],
    methods: [],
    create(me, s, game) {
      let cool = 0;
      const send = (o: Actor) => {
        if (cool > 0 || !matches(o, str(s.by, 'player'))) return;
        const name = str(s.to, 'Exit');
        const dest = game.find(name)?.position ?? game.marker(name);
        if (!dest) return;
        cool = num(s.cooldown, 1);
        const other = game.find(name);
        if (other) { const t = other.getBehaviour('teleporter'); if (t) other['teleportCool'] = num(s.cooldown, 1); }
        game.burst(o.position, { color: '#B7A4F5', count: 14, speed: 3, shape: 'star' });
        o.setPosition(dest[0], dest[1] + 0.2, dest[2]);
        if (!bool(s.keepSpeed, true)) o.setVelocity(0, 0, 0);
        game.burst(dest, { color: '#B7A4F5', count: 14, speed: 3, shape: 'star' });
        game.sound('whoosh', 0.5);
      };
      return {
        update(dt) {
          if (typeof me['teleportCool'] === 'number') { cool = Math.max(cool, me['teleportCool'] as number); me['teleportCool'] = undefined; }
          if (cool > 0) cool -= dt;
        },
        on(event, o) { if ((event === 'enter' || event === 'collide') && o instanceof Actor) send(o); },
      };
    },
  },

  checkpoint: {
    id: 'checkpoint', label: 'Checkpoint', applies: 'any',
    about: 'Touching it makes this the new start spot for the player (objects sent "back to start" come here).',
    settings: [
      { key: 'by', label: 'For (name or tag)', value: 'player' },
      { key: 'color', label: 'Colour when reached', value: '#58A77D' },
      { key: 'message', label: 'Pop text', value: 'Checkpoint!' },
    ],
    methods: [],
    create(me, s, game) {
      let reached = false;
      return {
        on(event, o) {
          if (reached || (event !== 'enter' && event !== 'collide') || !(o instanceof Actor) || !matches(o, str(s.by, 'player'))) return;
          reached = true;
          const p = me.position;
          o.home = [p[0], p[1] + 0.5, p[2]];
          me.setColor(str(s.color, '#58A77D'));
          const msg = str(s.message, 'Checkpoint!'); if (msg) game.popText(msg, [p[0], p[1] + 1, p[2]], { color: str(s.color, '#58A77D') });
          game.burst(p, { color: str(s.color, '#58A77D'), count: 16, speed: 3, shape: 'star' });
          game.sound('point', 0.5);
        },
      };
    },
  },

  goal: {
    id: 'goal', label: 'Goal', applies: 'any',
    about: 'When the player reaches it: confetti, a cheer, then a screen, the next scene, a restart or points.',
    settings: [
      { key: 'by', label: 'Reached by (name or tag)', value: 'player' },
      { key: 'then', label: 'Then', value: 'screen', options: ['screen', 'scene', 'restart', 'addVar', 'nothing'] },
      { key: 'name', label: 'Screen, scene or variable', value: 'Win' },
      { key: 'amount', label: 'Amount', value: 1, min: -1000, max: 1000, step: 1 },
      { key: 'delay', label: 'Wait first', value: 0.6, min: 0, max: 10, step: 0.1, unit: 's' },
      { key: 'once', label: 'Only once', value: true },
    ],
    methods: [],
    create(me, s, game) {
      let done = false;
      return {
        on(event, o) {
          if ((event !== 'enter' && event !== 'collide') || !(o instanceof Actor) || !matches(o, str(s.by, 'player'))) return;
          if (done && bool(s.once, true)) return;
          done = true;
          const p = me.position;
          game.burst(p, { color: '#F2B33D', color2: '#4C8DFF', count: 30, speed: 4, shape: 'square', gravity: 5 });
          game.sound('cheer', 0.7);
          me.emit('reached', o);
          const what = str(s.then, 'screen'), name = str(s.name, 'Win');
          game.wait(num(s.delay, 0.6), () => {
            if (what === 'addVar') { if (name) game.add(name, num(s.amount, 1)); }
            else if (what !== 'nothing') sceneAction(game, what, name);
          });
        },
      };
    },
  },

  clampArea: {
    id: 'clampArea', label: 'Stay in an area', applies: 'any',
    about: 'Keeps the object inside a box around where it started, stopping (or bouncing) at the edges.',
    settings: [
      { key: 'halfX', label: 'Half width', value: 5, min: 0.1, max: 200, step: 0.1, unit: 'm' },
      { key: 'halfY', label: 'Half depth / height', value: 5, min: 0.1, max: 200, step: 0.1, unit: 'm' },
      { key: 'bounce', label: 'Bounce off the edges', value: false },
      PLANE,
    ],
    methods: [],
    create(me, s, game) {
      return {
        update() {
          const pl = planeOf(game, s.plane);
          const [hx, hy] = planar(pl, me.home), [a, b] = planar(pl, me.position);
          const X = num(s.halfX, 5), Y = num(s.halfY, 5);
          const na = Math.max(hx - X, Math.min(hx + X, a)), nb = Math.max(hy - Y, Math.min(hy + Y, b));
          if (na === a && nb === b) return;
          const p = me.position;
          if (pl === 'xz') me.setPosition(na, p[1], nb); else me.setPosition(na, nb, p[2]);
          if (me.body) {
            const v = me.velocity; const ai = 0, bi = pl === 'xz' ? 2 : 1;
            const k = bool(s.bounce, false) ? -0.8 : 0;
            if (na !== a) v[ai] *= k; if (nb !== b) v[bi] *= k;
            me.setVelocity(v[0], v[1], v[2]);
          }
        },
      };
    },
  },

  showWhen: {
    id: 'showWhen', label: 'Show when', applies: 'any',
    about: 'Only shows the object while a variable passes a test (a heart while lives > 2, a key icon once found).',
    settings: [
      { key: 'variable', label: 'Variable', value: 'lives' },
      { key: 'op', label: 'Test', value: '>', options: ['>', '<', '>=', '<=', '=', '!='] },
      { key: 'value', label: 'Value', value: 0, min: -100000, max: 100000, step: 1 },
    ],
    methods: [],
    create(me, s, game) {
      return {
        update() {
          const v = Number(game.get(str(s.variable, 'lives')) ?? 0) || 0;
          const on = compare(v, str(s.op, '>'), num(s.value, 0));
          if (on !== me.visible) { if (on) me.show(); else me.hide(); }
        },
      };
    },
  },

  popUp: {
    id: 'popUp', label: 'Pop up somewhere', applies: 'any',
    about: 'Every few seconds it hides and pops up at a random spot in an area (whack-a-mole, moving targets).',
    settings: [
      { key: 'every', label: 'Every', value: 2, min: 0.2, max: 60, step: 0.1, unit: 's' },
      { key: 'halfX', label: 'Area half width', value: 4, min: 0, max: 100, step: 0.1, unit: 'm' },
      { key: 'halfY', label: 'Area half depth / height', value: 3, min: 0, max: 100, step: 0.1, unit: 'm' },
      { key: 'hidden', label: 'Hidden between', value: 0.3, min: 0, max: 10, step: 0.05, unit: 's' },
      PLANE,
    ],
    methods: [],
    create(me, s, game) {
      let t = 0, phase: 'up' | 'down' = 'up';
      return {
        update(dt) {
          t += dt;
          if (phase === 'up' && t >= num(s.every, 2)) { t = 0; phase = 'down'; me.hide(); }
          else if (phase === 'down' && t >= num(s.hidden, 0.3)) {
            t = 0; phase = 'up';
            const pl = planeOf(game, s.plane);
            const o = onPlane(pl, (Math.random() * 2 - 1) * num(s.halfX, 4), (Math.random() * 2 - 1) * num(s.halfY, 3));
            const h = me.home;
            me.setPosition(h[0] + o[0], h[1] + o[1], h[2] + o[2]);
            me.show(); punch(game, me, 1.2, 1.2, 1.2, 0.2);
          }
        },
      };
    },
  },

  carDrive: {
    id: 'carDrive', label: 'Car driving', applies: ['model', 'primitive', 'character', 'sprite'],
    about: 'Drives forward, speeding up to a top speed; hold the left or right side of the screen (or arrows) to steer. Lower grip drifts.',
    settings: [
      { key: 'maxSpeed', label: 'Top speed', value: 14, min: 1, max: 80, step: 0.5, unit: 'm/s' },
      { key: 'accel', label: 'Acceleration', value: 8, min: 0.5, max: 60, step: 0.5 },
      { key: 'steer', label: 'Steering', value: 120, min: 10, max: 400, step: 5, unit: '°/s' },
      { key: 'grip', label: 'Grip', value: 0.9, min: 0.05, max: 1, step: 0.05 },
      { key: 'control', label: 'Steered by', value: 'touch', options: ['touch', 'keys', 'none'] },
    ],
    methods: ['carSpeed'],
    create(me, s, game) {
      let speed = 0, vel: [number, number] = [0, 0];
      return {
        update(dt) {
          speed = Math.min(num(s.maxSpeed, 14) * me.speedScale, speed + num(s.accel, 8) * dt);
          let steer = 0;
          const c = str(s.control, 'touch');
          if (c !== 'none') {
            const ptr = game.input.pointer, keys = game.input.keys;
            if (c === 'touch' && ptr.down) steer = ptr.x < game.screen.width / 2 ? 1 : -1;
            if (keys.has('ArrowLeft') || keys.has('a')) steer = 1;
            if (keys.has('ArrowRight') || keys.has('d')) steer = -1;
          }
          me.yaw = me.yaw + steer * num(s.steer, 120) * dt * Math.min(1, speed / 4);
          const y = me.yaw * Math.PI / 180;
          const fx = Math.sin(y), fz = Math.cos(y);
          const g = Math.min(1, num(s.grip, 0.9) * 10 * dt);
          vel = [vel[0] + (fx * speed - vel[0]) * g, vel[1] + (fz * speed - vel[1]) * g];
          me.moveBy(vel[0] * dt, 0, vel[1] * dt);
          me['carSpeed'] = speed; me['moveSpeed'] = speed;
        },
        on(event, other) { if (event === 'collide' && other instanceof Actor && other.body?.type === 'static') speed *= 0.4; },
      };
    },
  },

  camRig: {
    id: 'camRig', label: 'Camera rig', applies: ['camera'],
    about: 'A ready camera move around a target: chase from behind, side view, top-down, slow orbit or a look-ahead follow.',
    settings: [
      { key: 'target', label: 'Target', value: 'Player' },
      { key: 'mode', label: 'Style', value: 'chase', options: ['chase', 'side', 'top', 'orbit', 'lead'] },
      { key: 'distance', label: 'Distance', value: 8, min: 1, max: 100, step: 0.5, unit: 'm' },
      { key: 'height', label: 'Height', value: 4, min: -20, max: 100, step: 0.5, unit: 'm' },
      { key: 'lag', label: 'Lag', value: 0.15, min: 0, max: 2, step: 0.05, unit: 's' },
      { key: 'lead', label: 'Look ahead', value: 0, min: 0, max: 10, step: 0.25, unit: 'm' },
      { key: 'orbitSpeed', label: 'Orbit speed', value: 10, min: -180, max: 180, step: 1, unit: '°/s' },
    ],
    methods: [],
    create(me, s, game) {
      let ang = 0, lastT: Vec3 | null = null, look: Vec3 | null = null;
      return {
        update(dt) {
          const t = findTarget(game, me, str(s.target, 'Player')); if (!t) return;
          const tp = t.position;
          const vel: Vec3 = lastT && dt > 0 ? [(tp[0] - lastT[0]) / dt, (tp[1] - lastT[1]) / dt, (tp[2] - lastT[2]) / dt] : [0, 0, 0];
          lastT = tp;
          const D = num(s.distance, 8), H = num(s.height, 4), L = num(s.lead, 0);
          const vl = Math.hypot(vel[0], vel[2]);
          const ahead: Vec3 = vl > 0.2 ? [vel[0] / vl * L, 0, vel[2] / vl * L] : [0, 0, 0];
          let want: Vec3;
          const p = me.position;
          if (is2d(game)) want = [tp[0] + ahead[0], tp[1] + H * 0.25, p[2]];
          else switch (str(s.mode, 'chase')) {
            case 'side': want = [tp[0] + ahead[0], tp[1] + H, tp[2] + D]; break;
            case 'top': want = [tp[0] + ahead[0], tp[1] + D, tp[2] + 0.01 + H * 0.25 + ahead[2]]; break;
            case 'orbit': { ang += num(s.orbitSpeed, 10) * dt; const a = ang * Math.PI / 180; want = [tp[0] + Math.sin(a) * D, tp[1] + H, tp[2] + Math.cos(a) * D]; break; }
            case 'lead': want = [tp[0] + ahead[0], tp[1] + H, tp[2] + D + ahead[2]]; break;
            default: { const y = t.yaw * Math.PI / 180; want = [tp[0] - Math.sin(y) * D, tp[1] + H, tp[2] - Math.cos(y) * D]; }
          }
          const lag = num(s.lag, 0.15), k = lag <= 0.001 ? 1 : Math.min(1, dt / lag);
          me.setPosition(p[0] + (want[0] - p[0]) * k, p[1] + (want[1] - p[1]) * k, p[2] + (want[2] - p[2]) * k);
          const lt: Vec3 = [tp[0] + ahead[0], tp[1] + 0.8, tp[2] + ahead[2]];
          look = look ? [look[0] + (lt[0] - look[0]) * k, look[1] + (lt[1] - look[1]) * k, look[2] + (lt[2] - look[2]) * k] : lt;
          if (!is2d(game)) me.entity.lookAt(look[0], look[1], look[2]);
        },
      };
    },
  },

  juice: {
    id: 'juice', label: 'Game feel on event', applies: 'any',
    about: 'When this object is hit, tapped, lands, is hurt or collected: shakes the camera, flashes the screen, slows time, vibrates or bursts sparks.',
    settings: [
      { key: 'when', label: 'When', value: 'collide', options: ['collide', 'tap', 'land', 'hurt', 'collected', 'broken', 'fired', 'reached'] },
      { key: 'shake', label: 'Camera shake', value: 0.2, min: 0, max: 2, step: 0.05 },
      { key: 'flash', label: 'Screen flash colour (empty = none)', value: '' },
      { key: 'slowmo', label: 'Slow motion (0 = off)', value: 0, min: 0, max: 0.9, step: 0.05 },
      { key: 'vibrate', label: 'Vibrate', value: 0, min: 0, max: 200, step: 5, unit: 'ms' },
      { key: 'burst', label: 'Spark colour (empty = none)', value: '' },
      { key: 'minSpeed', label: 'Only above impact speed', value: 0, min: 0, max: 30, step: 0.5, unit: 'm/s' },
    ],
    methods: [],
    create(me, s, game) {
      let cool = 0;
      return {
        update(dt) { if (cool > 0) cool -= dt; },
        on(event, a, b) {
          if (event !== str(s.when, 'collide') || cool > 0) return;
          if (event === 'collide' && typeof b === 'number' && b < num(s.minSpeed, 0)) return;
          if (event === 'land' && typeof a === 'number' && a < num(s.minSpeed, 0)) return;
          cool = 0.1;
          if (num(s.shake, 0.2) > 0) game.shake(num(s.shake, 0.2), 0.25);
          const fl = str(s.flash, ''); if (fl) game.flash(fl, 0.15);
          const sm = num(s.slowmo, 0); if (sm > 0) game.slowMotion(1 - sm, 0.4);
          const vb = num(s.vibrate, 0); if (vb > 0) game.vibrate(vb);
          const bc = str(s.burst, ''); if (bc) game.burst(me.position, { color: bc, count: 14, speed: 3 });
        },
      };
    },
  },

  particles: {
    id: 'particles', label: 'Particle emitter', applies: 'any',
    about: 'Keeps sending out particles from an area around the object: snow, rain, fireflies, embers, bubbles, sparkles, smoke, leaves, fountains, trails.',
    settings: [
      { key: 'every', label: 'Every', value: 0.2, min: 0.02, max: 10, step: 0.01, unit: 's' },
      { key: 'count', label: 'Particles each time', value: 3, min: 1, max: 60, step: 1 },
      { key: 'speed', label: 'Speed', value: 1, min: 0, max: 20, step: 0.1 },
      { key: 'size', label: 'Size', value: 0.08, min: 0.01, max: 1, step: 0.01 },
      { key: 'life', label: 'Life', value: 1, min: 0.1, max: 10, step: 0.1, unit: 's' },
      { key: 'gravity', label: 'Gravity', value: 0, min: -20, max: 30, step: 0.5 },
      { key: 'color', label: 'Colour', value: '#FFFFFF' },
      { key: 'color2', label: 'Second colour', value: '#FFFFFF' },
      { key: 'shape', label: 'Shape', value: 'dot', options: ['dot', 'square', 'star'] },
      { key: 'areaX', label: 'Area X', value: 0, min: 0, max: 50, step: 0.1, unit: 'm' },
      { key: 'areaY', label: 'Area Y', value: 0, min: 0, max: 50, step: 0.1, unit: 'm' },
      { key: 'areaZ', label: 'Area Z', value: 0, min: 0, max: 50, step: 0.1, unit: 'm' },
    ],
    methods: [],
    create(me, s, game) {
      let t = Math.random() * 0.2;
      return {
        update(dt) {
          t += dt;
          const every = num(s.every, 0.2);
          if (t < every) return;
          t = 0;
          if (!me.visible) return;
          const p = me.position;
          const at: Vec3 = [p[0] + (Math.random() * 2 - 1) * num(s.areaX, 0), p[1] + (Math.random() * 2 - 1) * num(s.areaY, 0), p[2] + (Math.random() * 2 - 1) * num(s.areaZ, 0)];
          const shape = str(s.shape, 'dot');
          game.burst(at, { count: num(s.count, 3), speed: num(s.speed, 1), size: num(s.size, 0.08), life: num(s.life, 1), gravity: num(s.gravity, 0), color: str(s.color, '#FFFFFF'), color2: str(s.color2, '#FFFFFF'), shape: shape === 'square' || shape === 'star' ? shape : 'dot' });
        },
      };
    },
  },

  varReact: {
    id: 'varReact', label: 'React to a variable', applies: 'any',
    about: 'When a variable changes (score, lives, coins) the object pulses, spins, jumps, flashes or pops the change.',
    settings: [
      { key: 'variable', label: 'Variable', value: 'score' },
      { key: 'react', label: 'Reaction', value: 'pulse', options: ['pulse', 'spin', 'jump', 'flash', 'popText', 'shake'] },
      { key: 'only', label: 'Only when it', value: 'changes', options: ['changes', 'goesUp', 'goesDown'] },
      { key: 'strength', label: 'Strength', value: 1, min: 0.1, max: 3, step: 0.05 },
    ],
    methods: [],
    create(me, s, game) {
      let last: number | null = null, jig = 0, prev = 0;
      const base = baseColor(me);
      return {
        update(dt) {
          const v = Number(game.get(str(s.variable, 'score')) ?? 0) || 0;
          if (last === null) { last = v; return; }
          if (jig > 0) {
            jig = Math.max(0, jig - dt);
            const off = Math.sin(jig * 70) * 8 * num(s.strength, 1) * (jig / 0.3);
            const r = me.entity.getLocalEulerAngles(); me.entity.setLocalEulerAngles(r.x, r.y, r.z + off - prev); prev = off;
          }
          if (v === last) return;
          const d = v - last; last = v;
          const only = str(s.only, 'changes');
          if ((only === 'goesUp' && d <= 0) || (only === 'goesDown' && d >= 0)) return;
          const k = num(s.strength, 1);
          switch (str(s.react, 'pulse')) {
            case 'pulse': punch(game, me, 1 + 0.25 * k, 1 + 0.25 * k, 1 + 0.25 * k, 0.25); break;
            case 'spin': game.tween(me, { yaw: me.yaw + 360 }, 0.5, { ease: 'out' }); break;
            case 'jump': { const p = me.position; game.tween(me, { position: [p[0], p[1] + 0.3 * k, p[2]] }, 0.12, { ease: 'out', then: () => game.tween(me, { position: p }, 0.18, { ease: 'in' }) }); break; }
            case 'flash': me.setColor(d > 0 ? '#FFE08A' : '#FF5A5A'); game.wait(0.15, () => { if (!me.dead) me.setColor(base); }); break;
            case 'popText': { const p = me.position; game.popText(d > 0 ? `+${d}` : `${d}`, [p[0], p[1] + 0.5, p[2]], { color: d > 0 ? '#F2B33D' : '#FF5A5A' }); break; }
            case 'shake': jig = 0.3; break;
            default: break;
          }
        },
      };
    },
  },

  autoJump: {
    id: 'autoJump', label: 'Jumps by itself', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Jumps every few seconds, or when something with a tag is just ahead (an obstacle, a gap marker).',
    settings: [
      { key: 'every', label: 'Every (0 = only for obstacles)', value: 0, min: 0, max: 30, step: 0.1, unit: 's' },
      { key: 'sense', label: 'Jumps over (tag)', value: 'obstacle' },
      { key: 'distance', label: 'Looks ahead', value: 1.5, min: 0.2, max: 10, step: 0.1, unit: 'm' },
      { key: 'power', label: 'Jump power', value: 7, min: 1, max: 30, step: 0.5 },
    ],
    methods: [],
    create(me, s, game) {
      let t = 0;
      return {
        update(dt) {
          t += dt;
          const ev = num(s.every, 0);
          if (ev > 0 && t >= ev) { t = 0; jumpIfGrounded(me, game, num(s.power, 7)); return; }
          const tag = str(s.sense, 'obstacle'); if (!tag) return;
          const p = me.position, D = num(s.distance, 1.5);
          for (const a of game.byTag(tag)) {
            if (a === me || a.dead) continue;
            const q = a.position;
            const ahead = Math.abs(q[0] - p[0]) <= D && Math.abs(q[1] - p[1]) < 1.5 && (is2d(game) || Math.abs(q[2] - p[2]) <= D);
            if (ahead) { jumpIfGrounded(me, game, num(s.power, 7)); break; }
          }
        },
      };
    },
  },

  gridStep: {
    id: 'gridStep', label: 'Step on a grid', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Each swipe or arrow key moves exactly one cell, for puzzle and board games.',
    settings: [
      { key: 'size', label: 'Cell size', value: 1, min: 0.1, max: 10, step: 0.05, unit: 'm' },
      { key: 'time', label: 'Step time', value: 0.15, min: 0.03, max: 1, step: 0.01, unit: 's' },
      { key: 'input', label: 'Moved by', value: 'both', options: ['swipe', 'keys', 'both'] },
      { key: 'blockedBy', label: 'Walls (tag)', value: 'wall' },
      PLANE, FACE,
    ],
    methods: ['steps'],
    create(me, s, game) {
      let busy = 0, steps = 0;
      const step = (dx: number, dy: number) => {
        if (busy > 0) return;
        const pl = planeOf(game, s.plane), g = num(s.size, 1);
        const o = onPlane(pl, dx * g, dy * g);
        const p = me.position; const to: Vec3 = [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
        const wallTag = str(s.blockedBy, 'wall');
        if (bool(s.face, true)) faceDir(me, pl, dx, dy);
        if (wallTag && game.byTag(wallTag).some((w) => w !== me && Math.hypot(w.x - to[0], (pl === 'xz' ? w.z - to[2] : w.y - to[1])) < g * 0.45)) { punch(game, me, 0.92, 1.05, 0.92, 0.15); return; }
        busy = num(s.time, 0.15); steps++; me['steps'] = steps;
        game.tween(me, { position: to }, busy, { ease: 'out' });
        game.sound('click', 0.3);
        me.emit('stepped', steps);
      };
      return {
        start() { me['steps'] = 0; },
        update(dt) { if (busy > 0) busy -= dt; },
        on(event, e) {
          const inp = str(s.input, 'both');
          const pl = planeOf(game, s.plane);
          if (event === 'swipe' && inp !== 'keys') {
            const sw = e as SwipeEvent;
            if (Math.abs(sw.dirX) > Math.abs(sw.dirY)) step(Math.sign(sw.dirX), 0);
            else step(0, pl === 'xz' ? Math.sign(sw.dirY) : -Math.sign(sw.dirY));
          } else if (event === 'keyDown' && inp !== 'swipe') {
            const up = pl === 'xz' ? -1 : 1;
            if (e === 'ArrowLeft' || e === 'a') step(-1, 0); else if (e === 'ArrowRight' || e === 'd') step(1, 0);
            else if (e === 'ArrowUp' || e === 'w') step(0, up); else if (e === 'ArrowDown' || e === 's') step(0, -up);
          }
        },
      };
    },
  },

  growOverTime: {
    id: 'growOverTime', label: 'Grow over time', applies: 'any',
    about: 'Grows or shrinks to a size over some seconds, once, back and forth, or again and again (plants, balloons, rising lava).',
    settings: [
      { key: 'to', label: 'To size', value: 2, min: 0.05, max: 10, step: 0.05, unit: '×' },
      { key: 'seconds', label: 'Over', value: 3, min: 0.1, max: 120, step: 0.1, unit: 's' },
      { key: 'loop', label: 'Repeat', value: 'once', options: ['once', 'pingpong', 'loop'] },
      { key: 'delay', label: 'Start after', value: 0, min: 0, max: 60, step: 0.1, unit: 's' },
    ],
    methods: [],
    create(me, s) {
      let t = 0, base: Vec3 | null = null;
      return {
        update(dt) {
          t += dt;
          const d = t - num(s.delay, 0); if (d < 0) return;
          base ??= me.scale;
          const T = num(s.seconds, 3), mode = str(s.loop, 'once');
          let k = d / T;
          if (mode === 'once') k = Math.min(1, k); else if (mode === 'loop') k = k % 1; else { const f = k % 2; k = f < 1 ? f : 2 - f; }
          const e = k * k * (3 - 2 * k);
          const f = 1 + (num(s.to, 2) - 1) * e;
          me.setScale(base[0] * f, base[1] * f, base[2] * f);
        },
      };
    },
  },

  gravityFlip: {
    id: 'gravityFlip', label: 'Flip gravity', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'A tap flips gravity for this object, so it falls up to the ceiling and back down.',
    settings: [
      { key: 'input', label: 'Flipped by', value: 'tap', options: ['tap', 'swipe'] },
      { key: 'onlyGrounded', label: 'Only when standing', value: true },
      { key: 'turn', label: 'Turn upside down', value: true },
    ],
    methods: ['flipped'],
    create(me, s, game) {
      let flipped = false;
      const flip = () => {
        const b = me.body; if (!b) return;
        if (bool(s.onlyGrounded, true) && !b.grounded && Math.abs(b.vel[1]) > 0.5) return;
        flipped = !flipped; me['flipped'] = flipped;
        b.gravityScale = Math.abs(b.gravityScale || 1) * (flipped ? -1 : 1);
        b.grounded = false;
        if (bool(s.turn, true)) { const r = me.rotation; game.tween(me, { rotation: [r[0], r[1], flipped ? 180 : 0] }, 0.2, { ease: 'out' }); }
        game.sound('whoosh', 0.4);
      };
      return {
        start() { me['flipped'] = false; },
        on(event) { if ((event === 'tapAnywhere' && str(s.input, 'tap') === 'tap') || (event === 'swipe' && str(s.input, 'tap') === 'swipe')) flip(); },
      };
    },
  },

  flapFly: {
    id: 'flapFly', label: 'Tap to flap', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'Each tap gives an upward flap; it tips up when rising and nose-dives when falling.',
    settings: [
      { key: 'power', label: 'Flap power', value: 6, min: 1, max: 30, step: 0.5 },
      { key: 'tilt', label: 'Tilt with speed', value: true },
      { key: 'maxTilt', label: 'Most tilt', value: 30, min: 0, max: 90, step: 5, unit: '°' },
    ],
    methods: ['flap()'],
    create(me, s, game) {
      const flap = () => { if (!me.body) return; me.body.vel[1] = num(s.power, 6); me.body.grounded = false; game.sound('jump', 0.35); me.emit('flap'); };
      return {
        api: { flap },
        update() {
          if (!bool(s.tilt, true)) return;
          const vy = me.velocity[1], m = num(s.maxTilt, 30);
          const r = me.rotation;
          const want = Math.max(-m * 2, Math.min(m, vy * 5));
          me.setRotation(r[0], r[1], r[2] + (want - r[2]) * 0.2);
        },
        on(event, key) { if (event === 'tapAnywhere' || (event === 'keyDown' && key === ' ')) flap(); },
      };
    },
  },

  jetpack: {
    id: 'jetpack', label: 'Hold to fly up', applies: ['character', 'model', 'primitive', 'sprite'],
    about: 'While a finger is down it is pushed upward (with a puff of exhaust), falling again when let go.',
    settings: [
      { key: 'thrust', label: 'Thrust', value: 22, min: 1, max: 80, step: 0.5 },
      { key: 'maxUp', label: 'Top climb speed', value: 6, min: 0.5, max: 40, step: 0.5, unit: 'm/s' },
      { key: 'exhaust', label: 'Exhaust colour (empty = none)', value: '#F2B33D' },
    ],
    methods: [],
    create(me, s, game) {
      let puff = 0;
      return {
        update(dt) {
          const b = me.body; if (!b || !game.input.pointer.down) return;
          b.vel[1] = Math.min(num(s.maxUp, 6), b.vel[1] + num(s.thrust, 22) * dt);
          b.grounded = false;
          puff -= dt;
          const c = str(s.exhaust, '#F2B33D');
          if (c && puff <= 0) { puff = 0.06; const p = me.position; game.burst([p[0], p[1] - 0.3, p[2]], { color: c, color2: '#FF5A5A', count: 2, speed: 1, life: 0.35, gravity: -2 }); }
        },
      };
    },
  },
};

// ---------- visual effects: trail ----------

/** Most points a trail keeps (one ribbon mesh of twice as many vertices, updated in place). */
export const TRAIL_POINTS = 48;

export interface TrailPoint { x: number; y: number; z: number; t: number }

/**
 * Fills a ribbon (two vertices per point, oldest first) facing the view direction: positions xyz,
 * colours as RGBA bytes (white, alpha fading with age). Unused vertices collapse onto the last one
 * with alpha 0. Returns how many points were drawn.
 */
export function fillRibbon(pts: TrailPoint[], count: number, now: number, life: number, width: number, taper: boolean, view: Vec3, positions: Float32Array, colors: Uint8ClampedArray): number {
  const max = positions.length / 6;
  const n = Math.min(count, max);
  if (n <= 0) { positions.fill(0); colors.fill(0); return 0; }
  let sx = 1, sy = 0, sz = 0;
  for (let i = 0; i < max; i++) {
    const k = Math.min(i, n - 1);
    const p = pts[k];
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    // side = direction × view, so the ribbon shows its face to the camera
    const cx = dy * view[2] - dz * view[1], cy = dz * view[0] - dx * view[2], cz = dx * view[1] - dy * view[0];
    const cl = Math.hypot(cx, cy, cz);
    if (cl > 1e-6) { sx = cx / cl; sy = cy / cl; sz = cz / cl; }
    const age = Math.max(0, Math.min(1, (now - p.t) / Math.max(0.001, life)));
    const used = i < n;
    const w = (taper ? width * (1 - age) : width) * 0.5 * (used ? 1 : 0);
    const o = i * 6;
    positions[o] = p.x + sx * w; positions[o + 1] = p.y + sy * w; positions[o + 2] = p.z + sz * w;
    positions[o + 3] = p.x - sx * w; positions[o + 4] = p.y - sy * w; positions[o + 5] = p.z - sz * w;
    const alpha = used ? Math.round(255 * (1 - age)) : 0;
    const c = i * 8;
    colors[c] = colors[c + 1] = colors[c + 2] = 255; colors[c + 3] = alpha;
    colors[c + 4] = colors[c + 5] = colors[c + 6] = 255; colors[c + 7] = alpha;
  }
  return n;
}

const TRAIL: BuiltinDef = {
  id: 'trail', label: 'Trail', applies: 'any',
  about: 'Leaves a fading ribbon behind the object as it moves: a sword swipe, a comet tail, a racing line.',
  settings: [
    { key: 'width', label: 'Width', value: 0.25, min: 0.01, max: 5, step: 0.01, unit: 'm' },
    { key: 'seconds', label: 'Length (how long it lasts)', value: 0.4, min: 0.05, max: 5, step: 0.05, unit: 's' },
    { key: 'color', label: 'Colour', value: '#7FDBFF' },
    { key: 'glow', label: 'Glow (above 1 shines with bloom)', value: 1, min: 0, max: 6, step: 0.1 },
    { key: 'taper', label: 'Thins out to the end', value: true },
    { key: 'additive', label: 'Brightens what is behind it', value: false },
  ],
  methods: ['clearTrail()'],
  create(me, s, game) {
    const app = (me.entity as unknown as { _app?: pc.AppBase })._app;
    const device = app?.graphicsDevice;
    if (!device) return { api: { clearTrail: () => {} } };
    const max = TRAIL_POINTS;
    // Pooled: one mesh, fixed arrays and point objects, reused every frame.
    const positions = new Float32Array(max * 6);
    const colors = new Uint8ClampedArray(max * 8);
    const indices = new Uint16Array((max - 1) * 6);
    for (let i = 0; i < max - 1; i++) { const a = i * 2; indices.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
    const pts: TrailPoint[] = Array.from({ length: max }, () => ({ x: 0, y: 0, z: 0, t: 0 }));
    let count = 0; // fixed points (oldest first); the live tip is drawn after them
    const mesh = new pc.Mesh(device);
    mesh.setPositions(positions); mesh.setColors32(colors); mesh.setIndices(indices);
    mesh.update(pc.PRIMITIVE_TRIANGLES, false);
    const mat = new pc.StandardMaterial();
    mat.useLighting = false; mat.diffuse.set(0, 0, 0);
    mat.opacityVertexColor = true; mat.opacityVertexColorChannel = 'a';
    mat.cull = pc.CULLFACE_NONE; mat.depthWrite = false;
    let look = '';
    const restyle = () => {
      const key = `${str(s.color, '#7FDBFF')}|${num(s.glow, 1)}|${bool(s.additive, false)}`;
      if (key === look) return;
      look = key;
      const hex = str(s.color, '#7FDBFF').replace('#', '');
      const v = parseInt(hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex.slice(0, 6), 16) || 0;
      mat.emissive.set(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
      mat.emissiveIntensity = Math.max(0, num(s.glow, 1));
      mat.blendType = bool(s.additive, false) ? pc.BLEND_ADDITIVEALPHA : pc.BLEND_NORMAL;
      mat.update();
    };
    restyle();
    const mi = new pc.MeshInstance(mesh, mat);
    mi.cull = false;
    const holder = new pc.Entity('trail');
    holder.addComponent('render', { castShadows: false, receiveShadows: false });
    holder.render!.meshInstances = [mi];
    let attached = false;
    let last: Vec3 | null = null;
    const clear = () => { count = 0; last = null; };
    const push = (x: number, y: number, z: number, t: number) => {
      if (count === max - 1) { const first = pts.shift()!; pts.push(first); count--; }
      const p = pts[count]; p.x = x; p.y = y; p.z = z; p.t = t; count++;
    };
    const view: Vec3 = [0, 0, -1];
    return {
      api: { clearTrail: clear },
      update() {
        if (!attached) {
          const root = me.entity.root;
          if (!root || root === me.entity) return;
          root.addChild(holder); attached = true;
        }
        restyle();
        const now = game.time, life = Math.max(0.05, num(s.seconds, 0.4)), width = Math.max(0.001, num(s.width, 0.25));
        while (count > 0 && now - pts[0].t > life) { pts.push(pts.shift()!); count--; }
        const p = me.position;
        const emitting = me.visible && !me.dead;
        // A jump (teleport, a pooled bullet fired again) starts a new trail instead of a streak across the screen.
        if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) > Math.max(3, width * 20)) clear();
        if (emitting) {
          const step = Math.max(0.02, width * 0.3);
          const prev = count ? pts[count - 1] : null;
          // Points are spaced in time as well as distance, so the trail lasts its full length at any frame rate.
          const minGap = life / (max - 2);
          if (!prev || (Math.hypot(p[0] - prev.x, p[1] - prev.y, p[2] - prev.z) >= step && now - prev.t >= minGap)) push(p[0], p[1], p[2], now);
          last = p;
        }
        // The live tip rides on the object; it is not stored.
        const tip = pts[count];
        let drawn = count;
        if (emitting && count > 0 && count < max) { tip.x = p[0]; tip.y = p[1]; tip.z = p[2]; tip.t = now; drawn = count + 1; }
        const cam = game.camera?.entity;
        if (cam) { const f = cam.forward; view[0] = f.x; view[1] = f.y; view[2] = f.z; }
        fillRibbon(pts, drawn, now, life, width, bool(s.taper, true), view, positions, colors);
        mesh.setPositions(positions); mesh.setColors32(colors);
        mesh.update(pc.PRIMITIVE_TRIANGLES, false);
        holder.enabled = drawn > 1;
      },
      destroy() {
        try { holder.destroy(); mesh.destroy(); mat.destroy(); } catch { /* app already gone */ }
      },
    };
  },
};

MORE_BUILTINS.trail = TRAIL;
