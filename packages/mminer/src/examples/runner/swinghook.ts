/**
 * Swing Hook: a floppy stick hero flies right across a sky over bubbling goo. Hold anywhere and a
 * rope shoots to the nearest hook above you; you swing under it like a pendulum (a little push on
 * every forward swing); let go and you fly on with the speed you had, flipping head over heels.
 * Spring pads bounce you back up, round bumpers knock you about, walls and roofs are in the way, and
 * some hooks drift. Reach the chequered gate: twelve levels, three stars for a fast time, and a fall
 * into the goo puts you straight back at the start.
 *
 * Built the way a studio user would: the hero's head, body and limbs are scene objects the play
 * script poses (a small verlet ragdoll: arms and legs hang, trail and flail on their own; one hand
 * holds the rope), the hooks, pads, bumpers, walls and the gate are hidden templates spawned from the
 * level data, the backdrop is the pack sky picture; the level grid, pause and results come from the
 * shared level kit; screens show the HUD. The swing itself is a plain fixed-step simulation
 * (SWING_CORE): a rope is a pendulum constraint (taut at its length, slack when closer), the same
 * rule the engine's rope gives physics bodies (src/runtime/rope.ts, me.ropeTo). The tests run that
 * core with a search that finds a winning line for every level.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { ART, libraryArt } from '../library-art';
import { MEDALS_JS, act, el, levelGrid, levelSelectRunner, levelSelectScript, packImage, pauseScreen, progressVariables, resultsScreen, rule, saveRule, sprite, when, words } from '../levelkit';

// ---------- levels and the simulation (no engine calls; the tests run this too) ----------

export interface SwingLevel {
  name: string;
  /** Seconds for three stars (the tests check a line under it exists). */
  par: number;
  start: [number, number]; launch: [number, number];
  /** Fly past this x to finish. */
  finish: number;
  /** [x, y] or a drifting hook [x, y, dx, dy, period]. */
  hooks: number[][];
  /** Spring pads [x, top y, width]. */
  pads: number[][];
  /** Round bumpers [x, y, radius]. */
  bumpers: number[][];
  /** Walls and roofs [x0, y0, x1, y1]. */
  blocks: number[][];
}

/** Hooks in a row: the first at x0, then every dx, at these heights. */
const row = (x0: number, dx: number, ys: number[]) => ys.map((y, i) => [x0 + i * dx, y]);
const level = (name: string, par: number, finish: number, parts: Partial<SwingLevel>): SwingLevel => ({
  name, par, finish, start: [0, 3.6], launch: [6, 9], hooks: [], pads: [], bumpers: [], blocks: [], ...parts,
});

export const SWING_LEVELS: SwingLevel[] = [
  level('First Swing', 6.5, 57, { hooks: row(4.5, 6, [8, 8.5, 8, 8.5, 8, 8.5, 8, 8.5, 8]) }),
  level('Spring Step', 7, 63, { hooks: [...row(4.5, 6, [8, 8.5, 8]), ...row(28.5, 6, [9.5, 8.5, 9]), ...row(52.5, 6, [9.5, 8.5])], pads: [[22.5, 1.6, 3], [46.5, 1.6, 3]] }),
  level('Wide Gaps', 7, 66, { hooks: row(4.5, 7, [8.5, 9, 9.5, 9, 9.5, 9, 9.5, 9, 8.5]) }),
  level('Bumper Bay', 7, 62, { hooks: row(4.5, 6.5, [8, 8.5, 9, 8.5, 9, 8.5, 9, 8.5, 8.5]), bumpers: [[14, 3.6, 1], [27, 3.8, 1], [40, 3.6, 1], [50.5, 13.5, 0.9]] }),
  level('Low Roof', 7, 59, { hooks: row(4.5, 5.5, [8, 9.6, 9.6, 9.6, 9.6, 9.6, 9.6, 9.6, 9.6, 8.5]), blocks: [[8, 10.6, 30, 12.6], [36, 10.6, 52, 12.6]] }),
  level('Stairway', 6.5, 59, { hooks: row(4.5, 5.5, [8, 9.5, 11, 12.5, 14, 13, 11.5, 10, 9, 8.5]), pads: [[12, 1.6, 3], [40, 1.6, 3]] }),
  level('Drifting Hooks', 7.5, 62, {
    hooks: [[4.5, 8], [11, 8.5, 0, 2, 3], [17.5, 8.5, 2, 0, 2.6], [24, 9, 0, 2.5, 2.8], [30.5, 8.5], [37, 9, 0, 2, 2.5], [43.5, 9, 2.2, 0, 3], [50, 8.5, 0, 2.5, 3.2], [56.5, 9]],
  }),
  level('Bounce House', 9.5, 60, { launch: [5, 7], pads: [[4.5, 1.6, 3], [11, 1.6, 3], [17.5, 1.6, 3], [36.5, 1.6, 3], [43, 1.6, 3]], hooks: [[24, 9.5], [30, 8.5], [49, 9.5], [55, 9]] }),
  level('Wall Maze', 10, 58, {
    hooks: row(4.5, 7, [8.5, 11.5, 8, 11.5, 8, 11.5, 8.5, 9]),
    blocks: [[9, 0, 10, 6], [23, 0, 24, 6], [37, 0, 38, 6.5], [16, 10, 17, 20], [30, 10, 31, 20], [44, 10.5, 45, 20]],
  }),
  level('Long Drop', 6, 62, { start: [0, 12.6], launch: [7, 3], hooks: [[5, 14], [12, 12.5], [19, 11], [31.5, 10], [38, 9], [50.5, 10], [57, 9]], pads: [[26, 1.6, 3], [45, 1.6, 3]] }),
  level('Pinball', 7, 54, {
    hooks: row(4.5, 5.5, [8, 12, 12, 12, 9, 12, 12, 12, 9]),
    bumpers: [[8, 5, 1], [13, 8.6, 0.9], [18.5, 4.6, 1], [24, 8.4, 0.9], [33, 5, 1], [38.5, 8.6, 0.9], [44, 4.6, 1]],
  }),
  level('Grand Finale', 10.5, 101, {
    hooks: [[4.5, 8], [10.5, 9], [16.5, 8.5, 0, 2, 3], [29.5, 9.5], [35.5, 9.5, 2, 0, 3], [41.5, 8.5], [47, 9.6], [52.5, 9.6], [58, 9.6], [69, 10], [75, 9, 0, 2, 3], [81, 9], [90, 10], [96, 9]],
    pads: [[21.5, 1.6, 3], [64, 1.6, 3]], blocks: [[25, 0, 26, 6.5], [45, 10.6, 60, 12.6], [86, 0, 87, 6]], bumpers: [[27.8, 12, 0.9], [72, 4, 1]],
  }),
];

export const SWING_CORE = `// ---- Swing Hook core: levels, flight, the rope, pads, bumpers, walls ----
// Metres, +y up. The goo is at y = 0: touch it and the run is over. The hero is a ball of radius R
// for everything it touches. Hooks: [x, y] or a drifting one [x, y, dx, dy, period].
const DT = 1 / 60;
const G = 20, RANGE = 10, MIN_ROPE = 1.5, PUMP = 4.5, VMAX = 24, DRAG = 0.05, R = 0.38;
const PAD_V = 15.5, BUMP_V = 12, WALL_BOUNCE = 0.45, TIME_LIMIT = 90;

const LEVELS = ${JSON.stringify(SWING_LEVELS)};

function hookAt(h, t) {
  if (h.length < 5) return [h[0], h[1]];
  const k = Math.sin(2 * Math.PI * t / h[4]);
  return [h[0] + h[2] * k, h[1] + h[3] * k];
}

function newRun(levelNo) {
  const L = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelNo - 1))];
  return {
    L, level: levelNo, t: 0, n: 0,
    x: L.start[0], y: L.start[1], vx: L.launch[0], vy: L.launch[1],
    hook: -1, len: 0, held: false, ang: 0, spin: 0, turned: 0, flips: 0, swings: 0,
    over: false, won: false, fell: false, events: [],
  };
}

/** The hook a press would catch now: the nearest one above (and not behind) within reach, or -1. */
function pickHook(st) {
  let best = -1, bd = RANGE;
  st.L.hooks.forEach((h, i) => {
    const p = hookAt(h, st.t);
    if (p[1] < st.y + 0.3 || p[0] < st.x - 1) return;
    const d = Math.hypot(p[0] - st.x, p[1] - st.y);
    if (d <= bd) { bd = d; best = i; }
  });
  return best;
}

/** One fixed step. hold: the finger is down this step. */
function stepRun(st, hold) {
  if (st.over) return;
  st.t += DT; st.n++;
  const L = st.L;
  // ---- the rope: catch on a press (and keep trying while held), let go on release ----
  if (hold && st.hook < 0 && !st.held) {
    const i = pickHook(st);
    if (i >= 0) {
      const p = hookAt(L.hooks[i], st.t);
      st.hook = i; st.held = true; st.len = Math.max(MIN_ROPE, Math.hypot(p[0] - st.x, p[1] - st.y)); st.swings++;
      st.events.push({ e: "hook", i, x: p[0], y: p[1] });
    }
  }
  if (!hold) {
    if (st.hook >= 0) {
      // Let go: the swing's turn becomes a spin.
      const p = hookAt(L.hooks[st.hook], st.t);
      const nx = (st.x - p[0]) / st.len, ny = (st.y - p[1]) / st.len;
      const tang = st.vx * -ny + st.vy * nx;
      st.spin = Math.max(-20, Math.min(20, -tang / Math.max(1.5, st.len) * 5.5));
      st.hook = -1;
      st.events.push({ e: "release", x: st.x, y: st.y, vx: st.vx, vy: st.vy });
    }
    st.held = false;
  }
  // ---- forces ----
  st.vy -= G * DT;
  const k = Math.max(0, 1 - DRAG * DT);
  st.vx *= k; st.vy *= k;
  if (st.hook >= 0) {
    const p = hookAt(L.hooks[st.hook], st.t);
    const dx = st.x - p[0], dy = st.y - p[1], d = Math.hypot(dx, dy) || 1;
    // A push along the swing, forwards, while below the hook (pumping a swing).
    if (dy < 0) { let tx = -dy / d, ty = dx / d; if (tx < 0) { tx = -tx; ty = -ty; } st.vx += tx * PUMP * DT; st.vy += ty * PUMP * DT; }
  }
  const sp = Math.hypot(st.vx, st.vy);
  if (sp > VMAX) { st.vx *= VMAX / sp; st.vy *= VMAX / sp; }
  const px = st.x, py = st.y;
  st.x += st.vx * DT; st.y += st.vy * DT;
  // ---- the rope is a pendulum: taut at its length, slack when closer ----
  if (st.hook >= 0) ropeHold(st);
  // ---- pads, bumpers, walls ----
  for (let i = 0; i < L.pads.length; i++) {
    const pd = L.pads[i], top = pd[1] + R;
    if (st.vy < 0 && py >= top - 0.05 && st.y < top && Math.abs(st.x - pd[0]) <= pd[2] / 2 + R * 0.5) {
      st.y = top; st.vy = Math.max(PAD_V, -st.vy * 0.85);
      st.spin += st.vx > 0 ? -4 : 4;
      st.events.push({ e: "pad", i, x: pd[0], y: pd[1] });
    }
  }
  for (const b of L.bumpers) {
    const dx = st.x - b[0], dy = st.y - b[1], d = Math.hypot(dx, dy), r = b[2] + R;
    if (d < r && d > 1e-6) {
      const nx = dx / d, ny = dy / d;
      st.x = b[0] + nx * r; st.y = b[1] + ny * r;
      const vn = st.vx * nx + st.vy * ny;
      if (vn < 0) { st.vx -= 2 * vn * nx; st.vy -= 2 * vn * ny; }
      const s2 = Math.hypot(st.vx, st.vy);
      if (s2 < BUMP_V) { const a = (st.vx * nx + st.vy * ny) > 0 ? 1 : 0; st.vx = a ? st.vx * BUMP_V / s2 : nx * BUMP_V; st.vy = a ? st.vy * BUMP_V / s2 : ny * BUMP_V; }
      st.spin += (nx * st.vy - ny * st.vx) * 0.4;
      st.events.push({ e: "bump", x: b[0], y: b[1], i: L.bumpers.indexOf(b) });
      if (st.hook >= 0) ropeHold(st);
    }
  }
  for (const w of L.blocks) {
    const cx = Math.max(w[0], Math.min(w[2], st.x)), cy = Math.max(w[1], Math.min(w[3], st.y));
    let dx = st.x - cx, dy = st.y - cy, d = Math.hypot(dx, dy);
    if (d >= R) continue;
    if (d < 1e-6) {
      // Inside: out through the nearest side.
      const opts = [[st.x - w[0], -1, 0], [w[2] - st.x, 1, 0], [st.y - w[1], 0, -1], [w[3] - st.y, 0, 1]].sort((a, b) => a[0] - b[0]);
      dx = opts[0][1]; dy = opts[0][2]; d = 0;
      st.x = dx ? (dx < 0 ? w[0] - R : w[2] + R) : st.x; st.y = dy ? (dy < 0 ? w[1] - R : w[3] + R) : st.y;
    } else { dx /= d; dy /= d; st.x = cx + dx * R; st.y = cy + dy * R; }
    const vn = st.vx * dx + st.vy * dy;
    if (vn < 0) {
      st.vx -= (1 + WALL_BOUNCE) * vn * dx; st.vy -= (1 + WALL_BOUNCE) * vn * dy;
      st.vx *= 0.92; st.vy *= 0.92;
      if (-vn > 2) st.events.push({ e: "wall", x: st.x, y: st.y, speed: -vn });
      st.spin += dx ? -st.vy * 0.3 * dx : st.vx * 0.3 * dy;
    }
    if (st.hook >= 0) ropeHold(st);
  }
  // ---- the body's turn: along the rope while hanging, spinning in the air ----
  if (st.hook >= 0) {
    const p = hookAt(L.hooks[st.hook], st.t);
    const want = Math.atan2(-(p[0] - st.x), p[1] - st.y);
    let da = want - st.ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    st.ang += da * Math.min(1, DT * 12);
    st.turned = 0;
  } else {
    st.spin *= 1 - DT * 0.25;
    const dA = st.spin * DT;
    st.ang += dA; st.turned += dA;
    if (Math.abs(st.turned) >= 2 * Math.PI) { st.turned -= Math.sign(st.turned) * 2 * Math.PI; st.flips++; st.events.push({ e: "flip", n: st.flips, x: st.x, y: st.y }); }
  }
  // ---- the end ----
  if (st.y - R <= 0) { st.over = true; st.fell = true; st.won = false; st.hook = -1; st.events.push({ e: "fall", x: st.x, y: st.y }); return; }
  if (st.x >= L.finish) { st.over = true; st.won = true; st.hook = -1; st.events.push({ e: "finish", x: st.x, y: st.y }); return; }
  if (st.t >= TIME_LIMIT) { st.over = true; st.won = false; st.hook = -1; }
}

function ropeHold(st) {
  const p = hookAt(st.L.hooks[st.hook], st.t);
  const dx = st.x - p[0], dy = st.y - p[1], d = Math.hypot(dx, dy);
  if (d <= st.len || d < 1e-9) return;
  const nx = dx / d, ny = dy / d;
  st.x = p[0] + nx * st.len; st.y = p[1] + ny * st.len;
  const out = st.vx * nx + st.vy * ny;
  if (out > 0) { st.vx -= out * nx; st.vy -= out * ny; }
}

/**
 * A steady player: presses when it is past the top of a jump (or falling) with a hook ahead in
 * reach, and lets go once it has swung past the hook and is rising forwards.
 */
function autoHold(st) {
  if (st.hook >= 0) {
    const p = hookAt(st.L.hooks[st.hook], st.t);
    return !(st.vx > 0 && st.vy > 1 && st.x - p[0] > st.len * 0.5);
  }
  // Press for the hook a press would catch, when it is ahead within a comfortable reach (a long rope swings into the goo).
  const i = pickHook(st);
  if (i < 0) return false;
  const p = hookAt(st.L.hooks[i], st.t);
  return st.vy < 2 && p[0] > st.x + 0.5 && Math.hypot(p[0] - st.x, p[1] - st.y) < 7.5;
}

/** Stars for a finish time: under par 3, under par x 1.35 2, else 1. */
function starsFor(L, time) { return time <= L.par ? 3 : time <= L.par * 1.35 ? 2 : 1; }

function cloneRun(st) { return Object.assign({}, st, { events: [] }); }
`;

export const SWING_CORE_SOURCE = SWING_CORE;

export const SWING_PLAY_SOURCE = SWING_CORE_SOURCE + MEDALS_JS + `
// ---- the play scene: drawing, the ragdoll, input, juice ----
const LAUNCH_DELAY = 0.7;
const LIMB = { upper: 0.3, lower: 0.3, thigh: 0.36, shin: 0.36 };
const VIEW_LEAD = 2.3;

function fmt(t) { return t.toFixed(2) + " s"; }
function readBest(game) { let d = null; try { d = JSON.parse(String(game.get("bestTimes") || "{}")); } catch (e) { d = null; } return d && typeof d === "object" ? d : {}; }

/** Lays the level out from the templates. */
function drawLevel(self, game) {
  const L = self.run.L;
  self.hookArt = L.hooks.map((h) => game.spawn("Hook", [h[0], h[1], 0]));
  self.padArt = L.pads.map((pd) => { const a = game.spawn("Pad", [pd[0], pd[1], 0.05]); if (a) a.setScale(pd[2] / 3, 1, 1); return a; });
  self.bumperArt = L.bumpers.map((b) => { const a = game.spawn("Bumper", [b[0], b[1], 0.05]); if (a) a.setScale(b[2], b[2], b[2]); return a; });
  self.blockArt = L.blocks.map((w) => {
    const cx = (w[0] + w[2]) / 2, cy = (w[1] + w[3]) / 2, ww = w[2] - w[0], hh = w[3] - w[1];
    const edge = game.spawn("Wall edge", [cx, cy, -0.02]); if (edge) edge.setScale(ww + 0.16, hh + 0.16, 1);
    const fill = game.spawn("Wall", [cx, cy, 0]); if (fill) fill.setScale(ww, hh, 1);
    return fill;
  });
  // Pillars hold the pads up out of the goo.
  for (const pd of L.pads) { const h = Math.max(0.2, pd[1] - 0.8); const p = game.spawn("Pillar", [pd[0], h / 2, -0.05]); if (p) p.setScale(0.45, h, 1); }
  const gate = game.spawn("Gate", [L.finish + 0.6, 0, -0.1]);
  self.gate = gate;
  // The ledge you start from.
  const lh = L.start[1] - R;
  const ledge = game.spawn("Ledge", [L.start[0] - 0.3, lh / 2, 0]);
  if (ledge) ledge.setScale(1, lh / 3.35, 1);
}

// ---- the ragdoll: arms and legs are verlet points that hang, trail and flail ----
function newDoll(x, y) {
  const pt = (dx, dy) => ({ x: x + dx, y: y + dy, px: x + dx, py: y + dy });
  return { elbowL: pt(-0.2, 0.05), handL: pt(-0.3, -0.2), elbowR: pt(0.2, 0.05), handR: pt(0.3, -0.2),
    kneeL: pt(-0.12, -0.6), footL: pt(-0.15, -0.95), kneeR: pt(0.12, -0.6), footR: pt(0.15, -0.95) };
}
function keepAt(a, b, len, fixA) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, k = (d - len) / d;
  if (fixA) { b.x -= dx * k; b.y -= dy * k; }
  else { a.x += dx * k * 0.5; a.y += dy * k * 0.5; b.x -= dx * k * 0.5; b.y -= dy * k * 0.5; }
}
function poseDoll(self, dt) {
  const run = self.run, D = self.doll;
  const ux = -Math.sin(run.ang), uy = Math.cos(run.ang);           // the body's "up"
  const neck = { x: run.x + ux * 0.27, y: run.y + uy * 0.27 }, hip = { x: run.x - ux * 0.3, y: run.y - uy * 0.3 };
  const g = 14 * dt * dt;
  // Rest pose in the body's frame, pulled towards gently so the limbs never tangle.
  const rest = { elbowL: [-0.28, -0.05], handL: [-0.38, -0.35], elbowR: [0.28, -0.05], handR: [0.38, -0.35], kneeL: [-0.16, -0.6], footL: [-0.2, -0.95], kneeR: [0.16, -0.6], footR: [0.2, -0.95] };
  for (const key in D) {
    const p = D[key];
    const vx = (p.x - p.px) * 0.94, vy = (p.y - p.py) * 0.94;
    p.px = p.x; p.py = p.y;
    const r = rest[key], tx = run.x + r[0] * uy + r[1] * ux, ty = run.y - r[0] * ux + r[1] * uy;
    p.x += vx + (tx - p.x) * 0.06; p.y += vy - g + (ty - p.y) * 0.06;
  }
  // One hand holds the rope.
  if (run.hook >= 0) {
    const h = hookAt(run.L.hooks[run.hook], run.t);
    const dx = h[0] - neck.x, dy = h[1] - neck.y, d = Math.hypot(dx, dy) || 1;
    D.handR.x = neck.x + dx / d * 0.58; D.handR.y = neck.y + dy / d * 0.58;
    D.elbowR.x = neck.x + dx / d * 0.3 + uy * 0.06; D.elbowR.y = neck.y + dy / d * 0.3 - ux * 0.06;
  }
  for (let it = 0; it < 3; it++) {
    keepAt(neck, D.elbowL, LIMB.upper, true); keepAt(D.elbowL, D.handL, LIMB.lower);
    keepAt(neck, D.elbowR, LIMB.upper, true); keepAt(D.elbowR, D.handR, LIMB.lower);
    keepAt(hip, D.kneeL, LIMB.thigh, true); keepAt(D.kneeL, D.footL, LIMB.shin);
    keepAt(hip, D.kneeR, LIMB.thigh, true); keepAt(D.kneeR, D.footR, LIMB.shin);
  }
  return { neck, hip, ux, uy };
}
function bone(a, from, to) {
  if (!a) return;
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy);
  a.setPosition((from.x + to.x) / 2, (from.y + to.y) / 2, a.position[2]);
  a.setRotation(0, 0, Math.atan2(dy, dx) * 180 / Math.PI);
  a.setScale(Math.max(0.05, len + 0.06), 1, 1);
}
function drawHero(self, game, dt) {
  const run = self.run, P = self.parts;
  const f = poseDoll(self, dt);
  if (P.head) P.head.setPosition(run.x + f.ux * 0.52, run.y + f.uy * 0.52, 0.32);
  if (P.band) { P.band.setPosition(run.x + f.ux * 0.6, run.y + f.uy * 0.6, 0.34); P.band.setRotation(0, 0, run.ang * 180 / Math.PI); }
  bone(P.torso, f.hip, f.neck);
  const D = self.doll;
  bone(P.armL1, f.neck, D.elbowL); bone(P.armL2, D.elbowL, D.handL);
  bone(P.armR1, f.neck, D.elbowR); bone(P.armR2, D.elbowR, D.handR);
  bone(P.legL1, f.hip, D.kneeL); bone(P.legL2, D.kneeL, D.footL);
  bone(P.legR1, f.hip, D.kneeR); bone(P.legR2, D.kneeR, D.footR);
  // The rope, from the hand to the hook.
  if (self.rope) {
    if (run.hook >= 0) {
      const h = hookAt(run.L.hooks[run.hook], run.t);
      if (!self.rope.visible) self.rope.show();
      bone(self.rope, D.handR, { x: h[0], y: h[1] });
    } else if (self.rope.visible) self.rope.hide();
  }
}

/** Camera: the hero a quarter in from the left; the sky picture and the goo come along. */
function follow(self, game, dt) {
  const run = self.run, cam = game.camera;
  const want = run.x + VIEW_LEAD;
  self.camX += (want - self.camX) * Math.min(1, dt * 6);
  self.camY += (Math.max(6.6, run.y + 0.5) - self.camY) * Math.min(1, dt * 3);
  if (cam) cam.setPosition(self.camX, self.camY, 10);
  if (self.sky) self.sky.setPosition(self.camX, self.camY + 1, -6);
  if (self.goo) self.goo.setPosition(self.camX, -1.6, 0.4);
  if (self.gooTop) self.gooTop.setPosition(self.camX + Math.sin(run.t * 2) * 0.3, 0.02, 0.41);
  for (const c of self.clouds) { const h = c.home; c.setPosition(h[0] + self.camX * 0.7, h[1] + self.camY * 0.5 - 3, -5); }
}

/** The hook a press would catch glows. */
function aim(self, game) {
  const run = self.run, ring = self.ring;
  if (!ring) return;
  const i = run.hook >= 0 || run.over ? -1 : pickHook(run);
  if (i < 0) { if (ring.visible) ring.hide(); return; }
  const p = hookAt(run.L.hooks[i], run.t);
  if (!ring.visible) ring.show();
  const s = 1 + Math.sin(run.t * 10) * 0.12;
  ring.setPosition(p[0], p[1], 0.2); const k = 1.1 * s; ring.setScale(k, k, k); // base size 1.1 (radius 0.55)
}

function react(self, me, game, ev) {
  const run = self.run;
  if (ev.e === "hook") {
    game.sound("whoosh", 0.35); game.vibrate(10);
    const a = self.hookArt[ev.i];
    if (a) { a.flash("#FFFFFF", 0.12); game.tween(a, { scale: [1.35, 1.35, 1.35] }, 0.06, { then: () => game.tween(a, { scale: [1, 1, 1] }, 0.25, { ease: "back" }) }); }
    game.burst([ev.x, ev.y, 0.3], { color: "#FFFFFF", color2: "#FFD84D", count: 8, speed: 2, size: 0.12, gravity: 0 });
    if (!self.demo) game.note(["C5", "E5", "G5", "C6"][run.swings % 4], 0.09, { wave: "triangle", volume: 0.18 });
    return;
  }
  if (ev.e === "release") { if (Math.hypot(ev.vx, ev.vy) > 14) game.sound("jump", 0.25); return; }
  if (ev.e === "pad") {
    game.sound("jump", 0.6); game.vibrate(20); game.shake(0.08, 0.15);
    const a = self.padArt[ev.i];
    if (a) { const s = a.scale; game.tween(a, { scale: [s[0], 0.6, 1] }, 0.05, { then: () => game.tween(a, { scale: [s[0], 1, 1] }, 0.35, { ease: "elastic" }) }); }
    game.burst([ev.x, ev.y + 0.3, 0.3], { color: "#7CFFB2", color2: "#FFFFFF", count: 14, speed: 3.5, shape: "star" });
    return;
  }
  if (ev.e === "bump") {
    if (game.time - (self.lastBump || -9) < 0.15) return;
    self.lastBump = game.time;
    game.sound("pop", 0.7); game.vibrate(15); game.shake(0.1, 0.15);
    const a = self.bumperArt[ev.i];
    if (a) { a.flash("#FFFFFF", 0.15); const s = a.scale; game.tween(a, { scale: [s[0] * 1.25, s[1] * 1.25, s[2]] }, 0.06, { then: () => game.tween(a, { scale: s }, 0.3, { ease: "elastic" }) }); }
    game.burst([run.x, run.y, 0.3], { color: "#FF5FA2", color2: "#FFFFFF", count: 12, speed: 3 });
    game.popText("BOING", [ev.x, ev.y + 1.3, 1], { color: "#FF5FA2", size: 0.55, life: 0.5 });
    return;
  }
  if (ev.e === "wall") { if (game.time - (self.lastWall || -9) > 0.2) { self.lastWall = game.time; game.sound("hit", Math.min(0.8, ev.speed / 12)); game.shake(0.06, 0.12); game.vibrate(12); } return; }
  if (ev.e === "flip") {
    self.combo = ev.n;
    game.set("flips", ev.n);
    game.popText(ev.n > 1 ? "FLIP x" + ev.n : "FLIP!", [ev.x, ev.y + 1.2, 1], { color: "#FFD84D", size: 0.5 + Math.min(0.4, ev.n * 0.05), life: 0.7 });
    if (!self.demo) { game.note(["E5", "G5", "B5", "D6", "E6"][Math.min(4, ev.n - 1)], 0.1, { wave: "square", volume: 0.12 }); if (ev.n % 5 === 0) game.sound("combo", 0.5); }
    return;
  }
  if (ev.e === "fall") {
    game.burst([ev.x, 0.2, 0.5], { color: "#6CE07A", color2: "#C8FF9A", count: 30, speed: 4.5, gravity: 10 });
    game.sound("fail", 0.5); game.shake(0.2, 0.3); game.vibrate(60);
    if (!self.demo) game.popText(game.pick(["Splash!", "Glorp!", "Oops!", "Goo!"]), [ev.x, 2.2, 1], { color: "#FFFFFF", size: 0.8, life: 0.8 });
    return;
  }
  if (ev.e === "finish") {
    game.slowMotion(0.35, 0.8);
    game.flash("#FFFFFF", 0.2); game.vibrate(40);
    for (let i = 0; i < 5; i++) game.wait(i * 0.12, () => game.burst([run.L.finish + 1 + game.random(-1, 1), ev.y + game.random(-1, 2), 1], { color: game.pick(["#FFD84D", "#FF5FA2", "#5FD3FF", "#7CFFB2"]), color2: "#FFFFFF", count: 24, speed: 4.5, shape: "star" }));
    return;
  }
}

/** A finished run: stars, the best time, the results. */
function finish(self, me, game) {
  self.ended = true;
  const run = self.run, L = run.L, n = run.level;
  const t = Math.round(run.t * 100) / 100;
  const stars = starsFor(L, t);
  const best = readBest(game);
  const old = Number(best[String(n)] || 0);
  const isBest = !old || t < old;
  if (isBest) { best[String(n)] = t; game.set("bestTimes", JSON.stringify(best)); }
  recordStars(game, n, stars, LEVELS.length);
  game.set("stars", stars); game.set("won", true); game.set("canNext", n < LEVELS.length);
  game.set("resultTitle", stars === 3 ? "Perfect swing!" : stars === 2 ? "Nice flying!" : "Made it!");
  game.set("resultTime", fmt(t) + (isBest ? "  · new best!" : ""));
  game.set("resultBest", "best " + fmt(isBest ? t : old) + " · 3★ under " + fmt(L.par));
  game.set("resultFlips", run.flips + (run.flips === 1 ? " flip" : " flips") + " · " + self.attempts + (self.attempts === 1 ? " try" : " tries"));
  game.sound("cheer", 0.7); game.wait(0.15, () => game.sound("clear", 0.8));
  game.postPulse({ bloom: 0.8 }, 1);
  game.wait(1.1, () => game.showScreen("Results"));
}

// ---- in a game feed (Swipe & Play) ----
// The preview card swings through level 1 or 3 by itself (the steady auto player, like the title demo,
// over and over); in a real run a fall into the goo ends the run.
const feedMode = (game) => (game.feed ? game.feed.mode : null);
const PREVIEW_LEVELS = [1, 3];

behaviour("Swing hook", {
  settings: { demo: false },
  start(me, game) {
    this.auto = this.demo || feedMode(game) === "preview";
    if (!this.demo && this.auto) game.set("level", PREVIEW_LEVELS[Math.floor(game.random(0, PREVIEW_LEVELS.length)) % PREVIEW_LEVELS.length]);
    const n = this.demo ? 1 : Math.max(1, Math.min(LEVELS.length, Math.floor(Number(game.get("level") || 1))));
    this.levelNo = n;
    this.run = newRun(n);
    this.attempts = 1; this.acc = 0; this.wait = LAUNCH_DELAY; this.down = false; this.ended = false; this.combo = 0;
    this.camX = this.run.x + VIEW_LEAD; this.camY = 6.6;
    this.doll = newDoll(this.run.x, this.run.y);
    const part = (k) => game.find("Hero " + k);
    this.parts = { head: part("head"), band: part("band"), torso: part("body"), armL1: part("arm L1"), armL2: part("arm L2"), armR1: part("arm R1"), armR2: part("arm R2"), legL1: part("leg L1"), legL2: part("leg L2"), legR1: part("leg R1"), legR2: part("leg R2") };
    this.rope = game.find("Rope"); this.ring = game.find("Aim ring");
    this.sky = game.find("Sky"); this.goo = game.find("Goo"); this.gooTop = game.find("Goo top");
    this.clouds = game.byTag("cloud");
    drawLevel(this, game);
    if (this.rope) this.rope.hide();
    const L = this.run.L;
    game.set("levelName", n + " · " + L.name); game.set("time", "0.00"); game.set("attempts", 1); game.set("flips", 0);
    game.set("won", false); game.set("canNext", false); game.set("stars", 0);
    game.set("parLine", "3★ under " + L.par.toFixed(1) + " s");
    if (!this.demo) {
      game.popText("Level " + n, [this.run.x + 2.5, 11, 1], { color: "#FFFFFF", size: 0.9, life: 1.3 });
      game.popText(L.name, [this.run.x + 2.5, 10, 1], { color: "#FFE9A8", size: 0.55, life: 1.3 });
    }
    drawHero(this, game, 1 / 60);
    follow(this, game, 1);
  },
  update(me, game, dt) {
    const run = this.run;
    if (this.wait > 0) { this.wait -= dt; drawHero(this, game, dt); follow(this, game, dt); if (this.wait <= 0 && !this.demo) game.sound("whoosh", 0.4); return; }
    this.acc += Math.min(dt, 0.1);
    const keys = game.input && game.input.keys;
    const held = this.down || !!(keys && (keys.has(" ") || keys.has("ArrowUp") || keys.has("Space")));
    while (this.acc >= DT && !run.over) {
      this.acc -= DT;
      stepRun(run, this.auto ? autoHold(run) : held);
      for (const ev of run.events) react(this, me, game, ev);
      run.events.length = 0;
    }
    if (!this.demo && !run.over) game.set("time", run.t.toFixed(2));
    drawHero(this, game, dt);
    follow(this, game, dt);
    aim(this, game);
    if (this.hookArt) run.L.hooks.forEach((h, i) => { if (h.length >= 5 && this.hookArt[i]) { const p = hookAt(h, run.t); this.hookArt[i].setPosition(p[0], p[1], 0); } });
    if (run.over && !this.ended) {
      if (run.won && !this.auto) finish(this, me, game);
      else if (feedMode(game) === "play" && !this.demo) {
        // In a game feed a fall is the end of the run (the levels cleared before keep their stars).
        this.ended = true;
        game.wait(0.6, () => game.feed.over());
      } else {
        // A fall (or a finish in the demo): straight back to the start.
        this.ended = true;
        game.wait(this.auto ? 0.8 : 0.45, () => {
          this.run = newRun(this.levelNo); this.doll = newDoll(this.run.x, this.run.y);
          this.ended = false; this.acc = 0; this.wait = this.auto ? 0.4 : 0.35;
          if (!this.demo) { this.attempts++; game.set("attempts", this.attempts); game.set("flips", 0); game.set("time", "0.00"); }
        });
      }
    }
  },
  on: {
    pointerDown(me, game) { if (feedMode(game) !== "preview") this.down = true; },
    // Letting go (a release the feed took for its vertical swipe included) drops the rope.
    pointerUp(me, game) { this.down = false; },
  },
});
`;

// ---------- scenes ----------

const SKY = '#7EC8F2';
const POST: PostSettings = { enabled: true, bloom: 0.28, bloomThreshold: 0.8, vignette: 0.25, saturation: 1.15, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.15 };
export const SWING_NAMES = ['First Swing', 'Spring Step', 'Wide Gaps', 'Bumper Bay', 'Low Roof', 'Stairway', 'Drifting Hooks', 'Bounce House', 'Wall Maze', 'Long Drop', 'Pinball', 'Grand Finale'];
const INK = '#1D2142', SHIRT = '#FF6B35', GOO = '#4CC85A';

function sideScene(name: string, camX = 2.3, camY = 6.6): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: SKY, horizon: SKY };
  s.gravity = 0;
  s.floorY = null;
  s.post = { ...POST };
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [camX, camY, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 9, near: 0.1, far: 60, clearColor: SKY, main: true };
  cam.about = 'A side view 18 m tall. The play script keeps the hero a quarter in from the left.';
  return s;
}

/** A flat 2D primitive (unlit, so it shows its exact colour). */
function disc(name: string, pos: Vec3, r: number, color: string, o: { parent?: string; ring?: boolean; visible?: boolean } = {}): SceneObject {
  const d = newObject('primitive', name, pos);
  d.scale = o.ring ? [r * 2, r * 2, r * 2] : [r * 2, r * 2, 0.1];
  if (o.ring) d.rotation = [90, 0, 0];
  d.render = { primitive: o.ring ? 'torus' : 'sphere', material: { color, unlit: true }, castShadows: false, receiveShadows: false };
  d.physics = undefined;
  if (o.parent) d.parent = o.parent;
  if (o.visible === false) d.visible = false;
  d.ignoreTaps = true;
  return d;
}

function hidden(o: SceneObject, about: string): SceneObject { o.visible = false; o.position = [0, -40, 0]; o.about = `Template: ${about}`; o.ignoreTaps = true; return o; }

/** The stick hero: a round head with an orange band, a body and two-part arms and legs (the script poses them). */
function hero(x: number, y: number): SceneObject[] {
  const bar = (name: string, w: number, h: number, color: string, z: number) => { const q = sprite(name, [x, y, z], w, h, { color }); q.ignoreTaps = true; return q; };
  const out: SceneObject[] = [
    bar('Hero leg L2', 1, 0.13, INK, 0.2), bar('Hero leg L1', 1, 0.15, INK, 0.21),
    bar('Hero arm L2', 1, 0.11, INK, 0.22), bar('Hero arm L1', 1, 0.12, INK, 0.23),
    bar('Hero body', 1, 0.26, SHIRT, 0.25),
    bar('Hero leg R2', 1, 0.13, INK, 0.27), bar('Hero leg R1', 1, 0.15, INK, 0.28),
    bar('Hero arm R2', 1, 0.11, INK, 0.29), bar('Hero arm R1', 1, 0.12, INK, 0.3),
    disc('Hero head', [x, y + 0.5, 0.32], 0.22, INK),
    bar('Hero band', 0.46, 0.09, SHIRT, 0.34),
  ];
  for (const o of out) o.tags = ['hero'];
  return out;
}

/** The hidden templates the play script spawns a level from (fresh objects on every call). */
function levelTemplates(springId: string, flagId: string): SceneObject[] {
  const hook = hidden(newObject('group', 'Hook', [0, 0, 0]), 'a hook: hold to throw your rope at it.');
  const hookParts = [
    disc('Hook ring', [0, 0, 0], 0.42, '#FFD84D', { parent: hook.id, ring: true }),
    disc('Hook core', [0, 0, 0.01], 0.26, '#FFFFFF', { parent: hook.id }),
    disc('Hook dot', [0, 0, 0.02], 0.11, '#FF6B35', { parent: hook.id }),
  ];
  const bumper = hidden(newObject('group', 'Bumper', [0, 0, 0]), 'a round bumper (scaled to its radius): it knocks you away.');
  const bumperParts = [
    disc('Bumper rim', [0, 0, -0.01], 1.08, '#FFFFFF', { parent: bumper.id }),
    disc('Bumper body', [0, 0, 0], 1, '#FF5FA2', { parent: bumper.id }),
    disc('Bumper shine', [-0.3, 0.32, 0.01], 0.28, '#FFC1DD', { parent: bumper.id }),
  ];
  // A spring pad: a green plate (its top is the bounce line) on two springs.
  const pad = hidden(newObject('group', 'Pad', [0, 0, 0]), 'a spring pad (its top is the bounce line; scaled to its width): land on it to bounce high.');
  const padParts = [
    sprite('Pad plate edge', [0, -0.14, -0.01], 3.1, 0.34, { color: '#1D6B3A', parent: pad.id }),
    sprite('Pad plate', [0, -0.13, 0], 3, 0.24, { color: '#7CFFB2', parent: pad.id }),
    sprite('Pad spring L', [-0.85, -0.62, -0.02], 0.75, 0.75, { asset: springId, parent: pad.id }),
    sprite('Pad spring R', [0.85, -0.62, -0.02], 0.75, 0.75, { asset: springId, parent: pad.id }),
  ];
  const pillar = hidden(sprite('Pillar', [0, 0, 0], 1, 1, { color: '#9A6B45', batch: true }), 'the post holding a pad over the goo (stretched).');
  const wall = hidden(sprite('Wall', [0, 0, 0], 1, 1, { color: '#5B5F86', batch: true }), 'a wall or roof (stretched): you bounce off it.');
  const wallEdge = hidden(sprite('Wall edge', [0, 0, 0], 1, 1, { color: '#2E3159', batch: true }), 'the dark outline behind a wall.');
  const ledge = hidden(sprite('Ledge', [0, 0, 0], 1.6, 3.35, { color: '#9A6B45' }), 'the post you start from (stretched to its height).');
  const gate = hidden(newObject('group', 'Gate', [0, 0, 0]), 'the finish gate: fly past it to finish.');
  const gateParts: SceneObject[] = [];
  for (let i = 0; i < 14; i++) gateParts.push(sprite(`Gate square ${i + 1}`, [0, 0.5 + i, 0], 0.5, 1, { color: i % 2 ? INK : '#FFFFFF', parent: gate.id, batch: true }));
  gateParts.push(sprite('Gate glow', [0.8, 7, -0.02], 1.4, 14, { color: '#FFF6C8', parent: gate.id }));
  gateParts.push(sprite('Gate flag', [0.55, 14.6, 0.02], 1.5, 1.5, { asset: flagId, parent: gate.id }));
  const out = [hook, ...hookParts, bumper, ...bumperParts, pad, ...padParts, pillar, wall, wallEdge, ledge, gate, ...gateParts];
  for (const o of out) o.ignoreTaps = true;
  return out;
}

export function swingHookProject(): Project {
  const p = newProject('Swing Hook', '2d');
  p.example = 'swinghook';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'candy', primary: '#FF6B35', accent: '#FFD84D', text: '#1D2142', panel: 'rgba(255,250,240,0.94)', radius: 18 };
  p.variables = [
    ...progressVariables(),
    newVariable('bestTimes', '{}', true), newVariable('levelName', ''), newVariable('time', '0.00'), newVariable('attempts', 1), newVariable('flips', 0),
    newVariable('parLine', ''), newVariable('resultTime', ''), newVariable('resultBest', ''), newVariable('resultFlips', ''),
  ];

  const play = newScript('Swing hook', 'developer', SWING_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Play itself (the title screen)', value: false }];
  play.steps = [
    'Lay the level out from its data: hooks (some drift), spring pads on pillars, bumpers, walls and roofs, the finish gate over the goo.',
    'After a short pause the hero is flung off the ledge. Hold anywhere: a rope catches the nearest hook above within reach; let go to fly on.',
    'On the rope the hero swings like a pendulum (the rope is taut at its length) with a little push forwards on every swing; pads bounce, bumpers knock, walls stop.',
    'Letting go turns the swing into a spin: every full turn in the air is a flip. Arms and legs are a small ragdoll that hangs, trails and flails.',
    'Touch the goo and the run starts again at once (tries count up). Reach the gate: three stars under par, two a little over, one for finishing; the best time is kept.',
  ];
  const picker = levelSelectScript(12, 'Play');
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Play HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'small', color: INK }),
    el({ type: 'text', text: '{time} s', anchor: 'top', align: 'center', size: 'big', color: INK }),
    el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{parLine} · try {attempts}', anchor: 'top', align: 'center', size: 'small', color: '#4A4F7A' }),
    el({ type: 'text', text: 'Hold anywhere to hook · let go to fly', anchor: 'bottom', size: 'small', color: '#FFFFFF', showWhen: { name: 'level', op: 'lte', value: 2 } }),
  ];
  const pause = pauseScreen('rgba(255,244,228,0.9)', [el({ type: 'text', text: '{levelName} · {parLine}', anchor: 'center', color: '#4A4F7A' })]);
  const results = resultsScreen('rgba(255,244,228,0.9)', '#FFB300', '#CDB9A0', [
    el({ type: 'text', text: '{resultTime}', anchor: 'center', size: 'big', color: '#FF6B35' }),
    el({ type: 'text', text: '{resultBest}', anchor: 'center', size: 'small', color: '#4A4F7A' }),
    el({ type: 'text', text: '{resultFlips}', anchor: 'center', size: 'small', color: '#4A4F7A' }),
  ]);
  results.elements.push(el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Title' })] }));
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'Swing', anchor: 'top', size: 'huge', color: '#FF6B35' }),
    el({ type: 'text', text: 'Hook', anchor: 'top', size: 'huge', color: INK }),
    el({ type: 'text', text: 'Hold anywhere to throw your rope at the nearest hook. Let go to fly. Reach the gate, skip the goo.', anchor: 'top', size: 'small', color: INK }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {starsTotal} / 36', anchor: 'bottom', size: 'small', color: INK }),
  ];
  const levelsScreen = newScreen('Levels screen', 'hud');
  levelsScreen.elements = [
    el({ type: 'button', text: '‹ Back', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'Levels', anchor: 'top', align: 'center', size: 'big', color: INK }),
    el({ type: 'text', text: '★ {starsTotal}/36', anchor: 'top', align: 'right', color: '#B07A00' }),
    el({ type: 'text', text: 'Beat the par time for three stars', anchor: 'bottom', size: 'small', color: INK }),
  ];
  p.screens = [hud, pause, results, titleScreen, levelsScreen];

  // ---- art ----
  const skyId = packImage(p, 'bg-sky');
  const springId = packImage(p, 'tiles-spring');
  const flagId = packImage(p, 'tiles-goal-flag');
  const cloudArt = libraryArt(ART.runnerCloud);
  p.assets.push(cloudArt);
  const skyPic = (camX: number, camY: number) => { const f = sprite('Sky', [camX, camY + 1, -6], 21 * (540 / 960), 21, { asset: skyId }); f.ignoreTaps = true; f.about = 'The sky picture behind everything; the play script keeps it behind the camera.'; return f; };
  const clouds = () => [[-3, 13, 2.4], [4, 15, 1.8], [10, 12.5, 2.2], [17, 14.5, 1.6], [24, 13.5, 2.3]].map(([x, y, s], i) => {
    const c = sprite(`Sky cloud ${i + 1}`, [x, y, -5], s * 1.65, s, { asset: cloudArt.id, tags: ['cloud'] });
    c.ignoreTaps = true;
    return c;
  });
  const gooParts = (x: number): SceneObject[] => {
    const goo = sprite('Goo', [x, -1.6, 0.4], 40, 3.2, { color: GOO, about: 'The goo at the bottom: touch it and the run starts again.' });
    const top = sprite('Goo top', [x, 0.02, 0.41], 40, 0.28, { color: '#8BEF7A' });
    goo.ignoreTaps = true; top.ignoreTaps = true;
    return [goo, top];
  };

  // ---- play ----
  const scene = sideScene('Play');
  scene.about = 'One level at a time: the Swing hook script (on the Hero group) reads the level data and spawns hooks, pads, bumpers, walls and the gate from the hidden templates.';
  scene.hud = [hud.id];
  const runner = newObject('group', 'Hero', [0, 0, 0]);
  runner.about = 'Runs the level: the Swing hook script. It poses the hero\'s parts (named "Hero …") every frame.';
  runner.behaviours = [newBehaviour('script', play.id, play.name, { demo: false })];
  const rope = sprite('Rope', [0, -40, 0.18], 1, 0.07, { color: '#4A2E1A', about: 'The rope from the hero\'s hand to the hook (shown while hooked).' });
  rope.ignoreTaps = true;
  const ring = disc('Aim ring', [0, -40, 0.2], 0.55, '#FFFFFF', { ring: true, visible: false });
  ring.about = 'Glows round the hook a press would catch now.';
  const templates = levelTemplates(springId, flagId);
  scene.objects.push(skyPic(2.3, 6.6), ...clouds(), ...gooParts(2.3), ...templates, rope, ring, ...hero(0, 3.6), runner);
  scene.rules = [saveRule(), rule('Save best times', 'progress', [when('varChanged', { name: 'bestTimes' })], [act('save')], 'A new best time is saved on the device.')];

  // ---- title: the hero plays level 1 by itself ----
  const title = sideScene('Title');
  title.about = 'The title: the hero swings through the first level by itself (the Swing hook script in demo mode).';
  title.hud = [titleScreen.id];
  const tRunner = newObject('group', 'Hero', [0, 0, 0]);
  tRunner.about = 'Plays the first level by itself behind the title (Swing hook, demo).';
  tRunner.behaviours = [newBehaviour('script', play.id, play.name, { demo: true })];
  const tRope = sprite('Rope', [0, -40, 0.18], 1, 0.07, { color: '#4A2E1A' });
  tRope.ignoreTaps = true;
  const fresh = levelTemplates(springId, flagId);
  const tRing = disc('Aim ring', [0, -40, 0.2], 0.55, '#FFFFFF', { ring: true, visible: false });
  title.objects.push(skyPic(2.3, 6.6), ...clouds(), ...gooParts(2.3), ...fresh, tRope, tRing, ...hero(0, 3.6), tRunner);
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- levels ----
  const levels = sideScene('Levels', 0, 4.25);
  levels.objects.find((o) => o.kind === 'camera')!.camera!.orthoHeight = 7;
  levels.about = 'Pick a level: twelve tiles with their stars; a level opens when the one before has a star.';
  levels.hud = [levelsScreen.id];
  const star = packImage(p, 'items-star'), empty = packImage(p, 'interface-empty-star'), lock = packImage(p, 'interface-lock');
  const grid = levelGrid({ count: 12, cols: 3, cell: 2.1, tile: 1.85, top: 8.2, panel: { color: '#FF6B35' }, edge: '#FFFFFF', numberColor: '#FFFFFF', star, empty, lock });
  const lsky = sprite('Sky', [0, 4.25, -6], 15 * (540 / 960) * 1.1, 15, { asset: skyId });
  lsky.ignoreTaps = true;
  levels.objects.push(lsky, ...grid, levelSelectRunner(picker, 12, 'Play'));
  levels.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [title, levels, scene];
  p.start = title.id;
  return p;
}
