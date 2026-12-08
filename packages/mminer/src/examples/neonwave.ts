/**
 * Neon Wave: a 2D one-touch obstacle run in portrait. A small dart flies up the screen on its own;
 * hold anywhere and it cuts diagonally up-right, let go and it cuts up-left, drawing a glowing
 * zig-zag trail. One hand-built level of about 50 seconds: gates, saw blades, a narrow corridor
 * of 45-degree slopes and a spike alley. Touch anything and it bursts; the run restarts from the start with
 * the attempt counter up by one. Progress bar and best % at the top, neon on black with bloom.
 *
 * Built the way a studio user would: the level is ordinary sprites and groups (blocks, diamond
 * spikes, spinning saws, turned slope bars that collide as drawn) with trigger colliders and a
 * "hazard" tag, batched so they draw in a few calls. Crashing, the glow pulse, the new-best cheer and
 * finishing are rules; the saws use the Spin and Hover built-ins, the glowing zig-zag is the Trail
 * built-in, the camera follows the dart (up / down only), and one small script ("Wave flight") steers
 * the dart and works out the progress.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, PostSettings, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

// ---------- the flight script ----------

export const WAVE_FLIGHT_SOURCE = `// Wave flight: the dart always climbs; hold to cut up-right, let go to cut up-left (45 degrees).
// "progress" counts to 100 %. The glowing zig-zag is the Trail built-in, the camera follows the dart
// up and down only, and the rules crash it, pulse the glow and cheer a new best.

behaviour("Wave flight", {
  settings: { speed: 5.5, finishY: 280, demo: false, loopAt: 0 },
  start(me, game) {
    this.dir = 0;
    this.startY = me.y;
    this.flip = 0;
    this.back = game.find("Backdrop");
    if (!this.demo) { game.set("crashed", false); game.set("won", false); game.set("progress", 0); }
  },
  update(me, game, dt) {
    if (game.get("crashed")) return;
    let dir;
    if (this.demo) {
      // Title screen: fly by itself, switching now and then and never touching the walls.
      this.flip -= dt;
      dir = this.dir;
      if (this.flip <= 0) { this.flip = 0.3 + Math.random() * 0.45; dir = this.dir === 1 ? -1 : 1; }
      if (me.x > 1.3) dir = -1;
      if (me.x < -1.3) dir = 1;
    } else if (game.get("won")) dir = 0;
    else dir = game.input.pointer.down || game.input.keys.has(" ") ? 1 : -1;
    if (dir !== this.dir) { this.dir = dir; me.setRotation(0, 0, -45 * dir); }
    const p = me.position;
    me.setPosition(p[0] + dir * this.speed * dt, p[1] + this.speed * dt, p[2]);
    // The title-screen flight loops back to the start (the trail starts again by itself after a jump).
    if (this.demo && this.loopAt && me.y > this.loopAt) me.setPosition(me.x, this.startY, p[2]);
    // The backdrop scrolls at about half the camera's speed, for depth.
    if (this.back && game.camera) this.back.setPosition(0, game.camera.y * 0.55, -2);
    if (!this.demo && !game.get("won")) {
      const pct = Math.max(0, Math.min(99, Math.floor((me.y - this.startY) / (this.finishY - this.startY) * 100)));
      if (pct !== game.get("progress")) game.set("progress", pct);
    }
  },
});
`;

// ---------- the level as data ----------

export type NeonPiece =
  | { kind: 'block'; x: number; y: number; w: number; h: number; color: string; rot?: number; edge?: boolean }
  | { kind: 'spike'; x: number; y: number; s: number; color: string }
  | { kind: 'saw'; x: number; y: number; r: number; color: string; bob?: number; bobSpeed?: number };

/** The dart's collision radius. */
export const DART_RADIUS = 0.13;
/**
 * A spike is a square turned 45 degrees (tips `s` from its centre). It collides on the same turned
 * square shrunk to this fraction, so the tips are a little forgiving.
 */
export const SPIKE_CORE = 0.7;
/** Saws collide on a circle this fraction of their drawn radius. */
export const SAW_CORE = 0.8;
export const WAVE_SPEED = 5.5;
export const FINISH_Y = 280;
const OUTER = 7;   // walls reach this far out, past the edge of the screen

const C = { cyan: '#00E5FF', pink: '#FF2E88', magenta: '#FF3DCB', yellow: '#FFE14D', orange: '#FF8A1F', lime: '#7CFF4F', purple: '#A64DFF', red: '#FF3D5A', white: '#FFFFFF', green: '#39FF88' };

/** A wall block between x0 and x1, y0 and y1. */
const block = (x0: number, x1: number, y0: number, y1: number, color: string, edge = true): NeonPiece => ({ kind: 'block', x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, color, ...(edge ? {} : { edge: false }) });
/** Left and right walls whose inner edges are at x = left and x = right. */
const walls = (y0: number, y1: number, left: number, right: number, color: string): NeonPiece[] => [block(-OUTER, left, y0, y1, color), block(right, OUTER, y0, y1, color)];
/** A horizontal bar across the corridor with a gap. */
const gate = (y: number, gapX: number, gapW: number, color: string, h = 0.5): NeonPiece[] => [block(-OUTER, gapX - gapW / 2, y - h / 2, y + h / 2, color), block(gapX + gapW / 2, OUTER, y - h / 2, y + h / 2, color)];
const spike = (x: number, y: number, s: number, color = C.pink): NeonPiece => ({ kind: 'spike', x, y, s, color });
const saw = (x: number, y: number, r: number, color = C.orange, bob = 0, bobSpeed = 0.5): NeonPiece => ({ kind: 'saw', x, y, r, color, ...(bob ? { bob, bobSpeed } : {}) });

/**
 * A corridor that runs along a path of points, each step straight up or at 45 degrees (the angle the
 * dart flies). Straight steps are plain wall blocks; slanted steps are turned bars (real slopes the
 * dart can slide along) with a plain fill behind them out to the edge of the screen.
 */
function corridor(path: Array<[number, number]>, half: number, color: string): NeonPiece[] {
  const out: NeonPiece[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [x0, y0] = path[i], [x1, y1] = path[i + 1];
    const dx = x1 - x0, dy = y1 - y0;
    if (Math.abs(dx) < 1e-6) { out.push(...walls(y0, y1, x0 - half, x0 + half, color)); continue; }
    if (Math.abs(Math.abs(dx) - dy) > 1e-6) throw new Error(`corridor step ${i} is not straight up or at 45 degrees`);
    const len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const thick = (Math.abs(dx) + 0.1) / Math.SQRT2;   // deep enough to meet the fill behind it
    const rot = Math.atan2(dy, dx) * 180 / Math.PI;
    for (const side of [-1, 1]) {
      // The bar's inner face lies on the wall line; it grows outwards (away from the corridor).
      const nx = side < 0 ? -uy : uy, ny = side < 0 ? ux : -ux;
      const mx = (x0 + x1) / 2 + side * half, my = (y0 + y1) / 2;
      out.push({ kind: 'block', x: mx + nx * thick / 2, y: my + ny * thick / 2, w: len, h: thick, color, rot });
      // Fill from the bar to the edge of the screen, tucked just inside the wall line.
      const inner = side < 0 ? Math.min(x0, x1) - half - 0.05 : Math.max(x0, x1) + half + 0.05;
      out.push(side < 0 ? block(-OUTER, inner, y0, y1, color, false) : block(inner, OUTER, y0, y1, color, false));
    }
  }
  return out;
}

/** The hand-built level, bottom (start, y = 0) to top (finish line at y = 280). */
export function neonLevel(): NeonPiece[] {
  const L: NeonPiece[] = [];
  // 1 · Warm up (y -12..24): open lane, a few spikes on the walls.
  L.push(...walls(-12, 24, -3, 3, C.cyan));
  L.push(spike(-3, 8, 0.55), spike(3, 11.5, 0.55), spike(-3, 15, 0.6), spike(3, 15, 0.6), spike(-3, 19, 0.55), spike(3, 21.5, 0.6), spike(0, 23.4, 0.45));

  // 2 · Gates (y 24..72): bars with a gap that jumps from side to side and narrows.
  L.push(...walls(24, 72, -3, 3, C.cyan));
  const gates: Array<[number, number, number]> = [[28, 0, 2.0], [33, -1.6, 1.8], [38, 1.2, 1.6], [43, -1.4, 1.5], [48, 1.6, 1.4], [53, -0.2, 1.4], [58, -1.8, 1.3], [63, 0.8, 1.3], [68, -0.8, 1.2]];
  for (const [y, x, w] of gates) L.push(...gate(y, x, w, C.magenta));
  // Spikes standing on some bars, well away from the gaps.
  L.push(spike(2.0, 33.25, 0.4), spike(-2.3, 38.25, 0.4), spike(1.4, 43.25, 0.4), spike(-1.6, 48.25, 0.4), spike(2.2, 58.25, 0.4), spike(-2.4, 63.25, 0.4));

  // 3 · Saws (y 72..122): spinning blades to weave between; the big one hovers up and down.
  L.push(...walls(72, 122, -3, 3, C.yellow));
  L.push(saw(-1.4, 80, 0.8), saw(1.5, 86, 0.8), saw(-0.2, 92, 0.9), saw(-2.3, 98, 0.8), saw(2.3, 98, 0.8),
    saw(0, 104.5, 1.0, C.orange, 0.8, 0.45), saw(-1.7, 110.5, 0.7), saw(1.1, 114, 0.7), saw(-0.9, 118, 0.75), spike(-3, 121, 0.55), spike(3, 121, 0.55));

  // 4 · Squeeze (y 122..170): a narrow corridor that bends left and right in real 45-degree slopes.
  L.push(...corridor([
    [0, 122], [0, 125], [1.4, 126.4], [1.4, 129], [-1.4, 131.8], [-1.4, 134.5], [0.6, 136.5], [-1.0, 138.1], [-1.0, 140.5],
    [1.4, 142.9], [1.4, 145], [0, 146.4], [1.2, 147.6], [-1.2, 150], [-1.2, 152.5], [0.8, 154.5], [0.8, 157], [-1.4, 159.2],
    [0.4, 161], [0.4, 163.5], [0, 163.9], [0, 170],
  ], 0.88, C.lime));

  // 5 · Spike alley (y 170..222): spikes line both walls, saws and loose spikes in the middle.
  L.push(...walls(170, 222, -2.3, 2.3, C.purple));
  for (let y = 173, k = 0; y < 221; y += 2.5, k++) L.push(spike(k % 2 ? 2.3 : -2.3, y, k % 3 === 0 ? 0.6 : 0.5));
  L.push(saw(0, 178, 0.7, C.orange), saw(-1.0, 186, 0.6, C.orange), saw(1.0, 194, 0.6, C.orange), spike(0, 190, 0.5, C.white), spike(-0.4, 200, 0.5, C.white),
    saw(0.9, 206, 0.7, C.orange), saw(-0.9, 212, 0.7, C.orange), saw(0, 218, 0.6, C.orange, 0.5, 0.6));

  // 6 · Finale (y 222..300): tight gates, saw pairs, then the finish line and open sky.
  L.push(...walls(222, 300, -3, 3, C.red));
  const tight: Array<[number, number, number]> = [[228, -1.2, 1.2], [232.5, 0.6, 1.15], [237, -0.6, 1.1], [241.5, 1.4, 1.1], [246, -1.0, 1.05]];
  for (const [y, x, w] of tight) L.push(...gate(y, x, w, C.red));
  L.push(saw(-1.7, 252, 0.7), saw(1.7, 252, 0.7), saw(0, 257, 0.9));
  for (const [y, x, w] of [[262, 1.2, 1.0], [266.5, -1.0, 1.0], [271, 0.4, 0.95]] as Array<[number, number, number]>) L.push(...gate(y, x, w, C.red));
  return L;
}

// ---------- building scene objects ----------

type QuadOpts = { rot?: number; tags?: string[]; trigger?: boolean; size?: Vec3; parent?: string | null; about?: string; batch?: boolean };

function quad(name: string, pos: Vec3, w: number, h: number, color: string, o: QuadOpts = {}): SceneObject {
  const q = newObject('sprite', name, pos);
  q.sprite = { color, width: w, height: h, ...(o.batch ? { batch: true } : {}) };
  q.physics = { ...defaultPhysics(o.trigger ? 'trigger' : 'none', 'box'), bounce: 0, lockZ: true, lockRotation: true };
  if (o.size) q.physics.size = o.size;
  if (o.rot) q.rotation = [0, 0, o.rot];
  if (o.tags) q.tags = o.tags;
  if (o.parent !== undefined) q.parent = o.parent;
  if (o.about) q.about = o.about;
  return q;
}

/** Dims a neon colour towards the dark background for block fills. */
function fill(hex: string): string {
  const k = 0.16, base = [10, 6, 32];
  return '#' + [1, 3, 5].map((i, j) => Math.round(base[j] + (parseInt(hex.slice(i, i + 2), 16) - base[j]) * k).toString(16).padStart(2, '0')).join('');
}

/**
 * Scene objects for the level: blocks get a bright outline (a slightly bigger quad behind the fill).
 * Every level sprite is set to "Batch with look-alikes", so the hundreds of identical neon quads
 * draw in a handful of calls. Turned blocks and spikes collide as drawn (rotated boxes).
 */
export function levelObjects(level: NeonPiece[]): SceneObject[] {
  const out: SceneObject[] = [];
  let nb = 0, ns = 0, nw = 0;
  for (const p of level) {
    if (p.kind === 'block') {
      nb++;
      if (p.edge !== false) out.push(quad(`Edge ${nb}`, [p.x, p.y, -0.02], p.w + 0.12, p.h + 0.12, p.color, { rot: p.rot, batch: true }));
      out.push(quad(`Block ${nb}`, [p.x, p.y, 0], p.w, p.h, fill(p.color), { rot: p.rot, trigger: true, tags: ['hazard', 'block'], batch: true }));
    } else if (p.kind === 'spike') {
      ns++;
      const side = p.s * Math.SQRT2;   // a square turned 45 degrees: its tips are p.s from the centre
      const core = (side / 2) * SPIKE_CORE;
      out.push(quad(`Spike ${ns}`, [p.x, p.y, -0.01], side, side, p.color, { rot: 45, trigger: true, tags: ['hazard', 'spike'], size: [core, core, 0.2], batch: true }));
    } else {
      nw++;
      const g = newObject('group', `Saw ${nw}`, [p.x, p.y, 0]);
      g.physics = { ...defaultPhysics('trigger', 'sphere'), radius: p.r * SAW_CORE, lockZ: true };
      g.tags = ['hazard', 'saw'];
      g.about = 'A spinning saw blade. Touching it crashes the dart.';
      g.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: nw % 2 ? 260 : -260, axis: 'z' })];
      if (p.bob) g.behaviours.push(newBehaviour('builtin', 'bob', 'Hover', { height: p.bob, speed: p.bobSpeed ?? 0.5 }));
      out.push(g);
      // Three squares at 0, 30 and 60 degrees make a twelve-tooth blade; a dark hub and a bright pin on top.
      const side = p.r * 1.42;
      for (let k = 0; k < 3; k++) out.push(quad(`Saw ${nw} tooth ${k + 1}`, [0, 0, -0.03 + k * 0.001], side, side, p.color, { rot: k * 30, parent: g.id, batch: true }));
      out.push(quad(`Saw ${nw} hub`, [0, 0, -0.02], p.r * 1.05, p.r * 1.05, fill(p.color), { rot: 45, parent: g.id, batch: true }));
      out.push(quad(`Saw ${nw} pin`, [0, 0, -0.015], p.r * 0.3, p.r * 0.3, C.white, { rot: 45, parent: g.id, batch: true }));
    }
  }
  return out;
}

/** The player's dart: a group (the collider and the script) holding two diamonds and a spark trail. */
function dart(script: { id: string; name: string }, settings: Record<string, number | string | boolean>): SceneObject[] {
  const g = newObject('group', 'Player', [0, 0, 0]);
  g.scale = [0.7, 1.25, 1];
  g.tags = ['player'];
  g.about = 'The dart. It climbs on its own; hold to cut up-right, let go to cut up-left. Its script moves it; the Trail built-in draws the glowing zig-zag behind it.';
  g.physics = { ...defaultPhysics('kinematic', 'sphere'), radius: DART_RADIUS, lockZ: true };
  g.behaviours = [
    newBehaviour('script', script.id, script.name, settings),
    newBehaviour('builtin', 'trail', 'Trail', { width: 0.13, seconds: 0.75, color: C.cyan, glow: 1.8, taper: true, additive: true }),
  ];
  const glow = quad('Dart glow', [0, 0, 0.3], 0.5, 0.5, C.cyan, { rot: 45, parent: g.id });
  const core = quad('Dart core', [0, 0.02, 0.31], 0.3, 0.3, C.white, { rot: 45, parent: g.id });
  const sparks = newObject('effect', 'Dart sparks', [0, -0.25, 0.2]);
  sparks.parent = g.id;
  sparks.effect = { type: 'trail', color: '#7FF6FF', color2: '#FF3DCB', rate: 50, count: 20, size: 0.07, life: 0.45, speed: 0.25, autoplay: true };
  return [g, glow, core, sparks];
}

/** Faint turning squares behind the level; the flight script moves the group at half speed for depth. */
function backdrop(height: number): SceneObject[] {
  const g = newObject('group', 'Backdrop', [0, 0, -2]);
  g.about = 'Decoration far behind the level. The flight script scrolls it slower than the level.';
  const out: SceneObject[] = [g];
  const tints = ['#130B36', '#190A40', '#0C1536', '#1C0A33'];
  for (let i = 0, y = -8; y < height; i++, y += 3.1 + (i % 3)) {
    const size = 1.2 + ((i * 7) % 5) * 0.45;
    const x = ((i * 53) % 9) - 4.2;
    const sq = quad(`Backdrop square ${i + 1}`, [x, y, -(i % 3) * 0.01], size, size, tints[i % tints.length], { rot: (i * 23) % 90, parent: g.id, batch: true });
    sq.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: i % 2 ? 8 : -6, axis: 'z' })];
    out.push(sq);
  }
  return out;
}

function words(name: string, text: string, pos: Vec3, size: number, color: string): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  return o;
}

/** Bloom, a little fringing and a strong vignette: the neon look. */
export const NEON_POST: PostSettings = {
  enabled: true, bloom: 1.1, bloomThreshold: 0.42, vignette: 0.55, saturation: 1.25, contrast: 1.12,
  brightness: 1.0, fringing: 0.12, sharpen: 0.1, tonemap: 'neutral',
};

const BG = '#090420';
export const ORTHO_HEIGHT = 7.4;

function neonScene(name: string): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: BG, horizon: BG };
  s.gravity = 0;
  s.floorY = null;
  s.post = { ...NEON_POST };
  s.transition = 'cut';
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 3.6, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight: ORTHO_HEIGHT, near: 0.1, far: 60, clearColor: BG, main: true };
  cam.about = 'A flat view, 14.8 m tall.';
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  return s;
}

/** The camera follows the dart up and down only (left / right and depth stay put), 3.6 m above it. */
function followDart(s: Scene, player: SceneObject) {
  const cam = s.objects.find((o) => o.camera?.main)!;
  cam.camera = { ...cam.camera!, follow: player.id, followX: false, followZ: false, followLerp: 60 };
  cam.about = 'A flat view, 14.8 m tall. It follows the dart up the level (up / down only), 3.6 m above it.';
}

export function neonWaveProject(): Project {
  const p = newProject('Neon Wave', '2d');
  p.settings.ui = { theme: 'neon', primary: '#FF3DCB', accent: '#7FF6FF' }; // Neon HUD in the game's pink and cyan.
  p.example = 'neonwave';
  p.scenes = [];
  p.assets = [];
  p.variables = [
    newVariable('progress', 0), newVariable('best', 0, true), newVariable('attempts', 0),
    newVariable('crashed', false), newVariable('won', false), newVariable('clears', 0, true),
  ];

  const flight = newScript('Wave flight', 'developer', WAVE_FLIGHT_SOURCE);
  flight.steps = [
    'The dart climbs at Speed all the time.',
    'While a finger is down it also slides right at the same speed (45 degrees up-right); otherwise it slides left.',
    'The dart turns to face the way it flies; the Trail built-in leaves the glowing zig-zag behind it.',
    'The camera follows the dart by itself (up and down only); the backdrop scrolls at about half its speed.',
    'Progress is how far up the dart is between the start and Finish Y, in percent.',
    'Touching a hazard is all rules: the crash, the glow pulse and the "New best" message.',
  ];
  flight.settings = [
    { key: 'speed', label: 'Speed', value: WAVE_SPEED, min: 2, max: 12, step: 0.1, unit: 'm/s' },
    { key: 'finishY', label: 'Finish Y', value: FINISH_Y, min: 10, max: 2000, step: 1, unit: 'm' },
    { key: 'demo', label: 'Fly by itself (title screen)', value: false },
    { key: 'loopAt', label: 'Demo loops at Y', value: 0, min: 0, max: 200, step: 1, unit: 'm' },
  ];
  p.scripts = [flight];

  // ---- screens ----
  const hud = newScreen('Wave HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'Attempt {attempts}', anchor: 'top', align: 'left', size: 'small', color: '#9FEFFF' },
    { id: uid('e'), type: 'bar', bind: 'progress', max: 100, anchor: 'top', align: 'center', color: C.cyan },
    { id: uid('e'), type: 'text', text: '{progress}%', anchor: 'top', align: 'center', size: 'normal' },
    { id: uid('e'), type: 'button', text: 'Pause', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'text', text: 'Best {best}%', anchor: 'top', align: 'right', size: 'small', color: C.yellow },
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = 'rgba(9,4,32,0.82)';
  pause.elements = [
    { id: uid('e'), type: 'text', text: 'Paused', anchor: 'center', size: 'big' },
    { id: uid('e'), type: 'text', text: '{progress}% · best {best}%', anchor: 'center' },
    { id: uid('e'), type: 'button', text: 'Resume', anchor: 'center', actions: [act('hideScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Title' })] },
  ];
  const outsideFeed = { name: 'feedMode', op: 'eq', value: '' } as const;
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    { id: uid('e'), type: 'text', text: 'NEON WAVE', anchor: 'top', size: 'huge', color: '#BFF8FF' },
    { id: uid('e'), type: 'text', text: 'Hold to cut right · let go to cut left', anchor: 'top', size: 'small' },
    // In a game feed the title is the preview card: the feed's own tap is Play, and nothing is saved.
    { id: uid('e'), type: 'button', text: 'Play', anchor: 'bottom', size: 'big', showWhen: outsideFeed, actions: [act('playSound', { preset: 'select' }), act('setVar', { name: 'attempts', value: 0 }), act('goToScene', { scene: 'Level' })] },
    { id: uid('e'), type: 'text', text: 'Best {best}% · cleared {clears}×', anchor: 'bottom', size: 'small', color: C.yellow, showWhen: outsideFeed },
  ];
  const doneScreen = newScreen('Complete screen', 'hud');
  doneScreen.elements = [
    { id: uid('e'), type: 'text', text: 'LEVEL COMPLETE', anchor: 'top', size: 'big', color: C.green },
    { id: uid('e'), type: 'text', text: '{attempts}', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'attempts · cleared {clears}×', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Play again', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('setVar', { name: 'attempts', value: 0 }), act('goToScene', { scene: 'Level' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Title' })] },
  ];
  p.screens = [hud, pause, titleScreen, doneScreen];

  // ---- the level ----
  const level = neonScene('Level');
  level.about = 'One vertical level, 280 m tall. The dart starts at y = 0 and flies up at 5.5 m/s; the finish line is at y = 280. Walls fill |x| > 3 (narrower in places). Everything tagged "hazard" crashes the dart.';
  level.hud = [hud.id];
  const finish = quad('Finish', [0, FINISH_Y + 0.4, 0], 12, 0.8, C.green, { trigger: true, tags: ['finish'], about: 'The finish line. Reaching it clears the level.' });
  const finishGlow = quad('Finish glow', [0, FINISH_Y + 0.4, -0.04], 12, 1.6, '#0E5A34');
  const attemptSpot = newObject('marker', 'Attempt text', [0, 2.2, 0.5]);
  attemptSpot.marker = { tag: 'attempt-text', color: C.cyan };
  const finishText = newObject('marker', 'Finish text', [0, FINISH_Y + 4.5, 0.5]);
  finishText.marker = { tag: 'finish-text', color: C.green };
  level.objects.push(
    ...backdrop(FINISH_Y * 0.55 + 20),
    ...levelObjects(neonLevel()),
    words('Hint hold', 'HOLD  ▶  RIGHT', [0, 5.2, 0.2], 0.5, '#BFF8FF'),
    words('Hint release', 'LET GO  ◀  LEFT', [0, 4.5, 0.2], 0.5, '#FFB3E6'),
    words('Finish label', 'FINISH', [0, FINISH_Y + 2.2, 0.2], 0.9, C.green),
    finishGlow, finish, attemptSpot, finishText,
  );
  const player = dart(flight, { speed: WAVE_SPEED, finishY: FINISH_Y, demo: false, loopAt: 0 });
  level.objects.push(...player);
  followDart(level, player[0]);
  // Outside a game feed a crash starts the next attempt; in a feed one attempt is the run (its score: progress %).
  const outside = when('varCompare', { name: 'feedMode', op: 'eq', value: '' });
  const inFeed = when('varCompare', { name: 'feedMode', op: 'ne', value: '' });
  const stillFlying = [when('varCompare', { name: 'crashed', op: 'eq', value: false }), when('varCompare', { name: 'won', op: 'eq', value: false })];
  level.rules = [
    rule('New attempt', 'run', [when('sceneStart')], [
      act('addVar', { name: 'attempts', value: 1 }), act('setVar', { name: 'crashed', value: false }), act('setVar', { name: 'won', value: false }), act('setVar', { name: 'progress', value: 0 }),
      act('popText', { text: 'Attempt {attempts}', at: 'attempt-text', color: '#BFF8FF', size: 0.8, lift: 0 }),
    ], 'Each start counts as an attempt and shows its number.'),
    // Checked before the crash rule (which keeps the best %), so it still sees the old best.
    rule('New best', 'run', [when('enter', { a: 'Player', b: 'tag:hazard' }), ...stillFlying, when('varVsVar', { name: 'progress', op: 'gt', other: 'best' }), when('varCompare', { name: 'progress', op: 'gte', value: 3 })], [
      act('popText', { text: 'New best {progress}%', at: 'Player', color: C.yellow, size: 0.75, lift: 2.4 }),
    ], 'Crashing further up than ever before cheers the new best.'),
    rule('Crash', 'run', [when('enter', { a: 'Player', b: 'tag:hazard' }), ...stillFlying], [
      act('setVar', { name: 'crashed', value: true }),
      act('postPulse', { bloom: 2.2, fringing: 0.8, saturation: 0.3, seconds: 0.6 }),
      act('burst', { at: 'Player', color: C.cyan, color2: C.pink, count: 70, speed: 7, shape: 'square' }),
      act('burst', { at: 'Player', color: '#FFFFFF', color2: C.yellow, count: 30, speed: 3.5, shape: 'star' }),
      act('hide', { target: 'Player' }), act('shake', { strength: 0.35, seconds: 0.35 }), act('flash', { color: C.pink, seconds: 0.18 }),
      act('playSound', { preset: 'fail', volume: 0.8 }), act('vibrate', { ms: 60 }),
      act('maxVar', { name: 'best', from: 'progress' }), act('save'),
      act('startTimer', { name: 'retry', seconds: 0.9 }),
    ], 'When the dart touches anything tagged hazard it bursts, the screen shakes, the best % is kept and the run restarts.'),
    rule('Try again', 'run', [when('timerDone', { name: 'retry' }), outside], [act('restartScene')]),
    rule('Run over', 'run', [when('timerDone', { name: 'retry' }), inFeed], [act('endRun')], 'In a game feed a crash ends the run with the progress reached.'),
    rule('Finish line', 'run', [when('enter', { a: 'Player', b: 'Finish' }), ...stillFlying], [
      act('setVar', { name: 'won', value: true }), act('setVar', { name: 'progress', value: 100 }), act('maxVar', { name: 'best', from: 'progress' }), act('addVar', { name: 'clears', value: 1 }), act('save'),
      act('burst', { at: 'Player', color: C.green, color2: '#FFFFFF', count: 90, speed: 6, shape: 'star' }),
      act('flash', { color: '#FFFFFF', seconds: 0.3 }), act('playSound', { preset: 'cheer', volume: 0.9 }), act('popText', { text: 'COMPLETE!', at: 'finish-text', color: C.green, size: 1, lift: 0 }),
      act('startTimer', { name: 'done', seconds: 1.8 }),
    ], 'Reaching the finish line clears the level.'),
    rule('Level cleared', 'run', [when('timerDone', { name: 'done' }), outside], [act('goToScene', { scene: 'Complete' })]),
    rule('Run complete', 'run', [when('timerDone', { name: 'done' }), inFeed], [act('endRun')], 'In a game feed the finish line ends the run at 100 %.'),
    rule('Halfway', 'run', [when('varCompare', { name: 'progress', op: 'gte', value: 50 }), ...stillFlying], [act('popText', { text: '50%', at: 'Player', color: C.yellow, size: 0.7, lift: 1.6 }), act('playSound', { preset: 'coin', volume: 0.5 })]),
  ];

  // ---- title: the dart flies by itself between two glowing walls ----
  const title = neonScene('Title');
  title.about = 'The title screen: the dart flies on its own up an endless lane.';
  title.hud = [titleScreen.id];
  const lane: NeonPiece[] = [...walls(-12, 60, -2.4, 2.4, C.cyan)];
  for (let y = 2, k = 0; y < 58; y += 4.5, k++) lane.push(spike(k % 2 ? 2.4 : -2.4, y, 0.5, k % 3 ? C.pink : C.yellow));
  const demoDart = dart(flight, { speed: WAVE_SPEED, finishY: 1000, demo: true, loopAt: 40 });
  title.objects.push(...backdrop(60), ...levelObjects(lane), ...demoDart);
  followDart(title, demoDart[0]);
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- complete ----
  const done = neonScene('Complete');
  done.about = 'Level cleared: fireworks behind the result.';
  done.hud = [doneScreen.id];
  const sky = newObject('marker', 'Fireworks', [0, 5, 0.5]);
  sky.marker = { tag: 'fireworks', color: C.green };
  const ring = newObject('group', 'Medal', [0, 3.2, 0]);
  ring.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 40, axis: 'z' }), newBehaviour('builtin', 'bob', 'Hover', { height: 0.2, speed: 0.4 })];
  const medal = [
    quad('Medal outer', [0, 0, 0], 2.2, 2.2, C.green, { rot: 45, parent: ring.id }),
    quad('Medal inner', [0, 0, 0.01], 1.7, 1.7, fill(C.green), { rot: 45, parent: ring.id }),
    quad('Medal core', [0, 0, 0.02], 0.7, 0.7, '#FFFFFF', { rot: 45, parent: ring.id }),
  ];
  done.objects.push(...backdrop(20), sky, ring, ...medal);
  done.rules = [
    rule('Cheer', 'scene', [when('sceneStart')], [act('playSound', { preset: 'cheer', volume: 0.8 }), act('burst', { at: 'fireworks', color: C.green, color2: C.cyan, count: 90, speed: 6, shape: 'star' })]),
    rule('Fireworks', 'scene', [when('every', { seconds: 0.9 })], [act('burst', { at: 'fireworks', color: C.pink, color2: C.yellow, count: 50, speed: 5, shape: 'square' })]),
  ];

  p.scenes = [title, level, done];
  p.start = title.id;
  return p;
}
