/**
 * Mini Golf: 18 holes of mini golf on floating islands in the sky, in two courses (Meadow Isles and
 * Windmill Bay). Drag back anywhere on the screen to aim and set the power (the dotted guide shows
 * the line and its first bounce, the pull line goes from green to red), let go to putt. Rails bounce
 * the ball, sand slows it, slopes push it, bumper posts kick it, water costs a stroke and puts the
 * ball back where it was hit from, and windmill sails and sliding gates turn and move across the
 * lanes. Every hole has a par; a hole in one or under par is three stars, par is two, holing out is
 * one, and ten strokes without holing out ends the hole. Each hole holed opens the next.
 *
 * Built the way a studio user would: the ball, the cup and flag, the aim guide and the camera are
 * scene objects the play script moves; the green is spawned from hidden templates (turf and soil
 * slabs, rails, hedges, sand, water, slopes, posts, mills) for each hole's map. The rolling is the
 * engine's table physics (game.discs: exact rail and post hits, slopes, sand, the cup;
 * src/runtime/discs.ts). The holes and the rules are a plain core (GOLF_CORE) that the tests run
 * against the same physics, with a computer golfer that tries its shots out on a copy of the hole
 * (it plays the title screen by itself).
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, resultsScreen, rule, saveProgressRule, when,
  type ScreenColors,
} from '../arcadekit';
import { child, group, libModel, model, prim, template } from './kit';

// ---------- the holes ----------

/**
 * A hole map: one character per cell, row 0 at the far end.
 *   ' ' outside the island   '.' green   'T' tee   'H' cup   '#' hedge (a block)
 *   's' sand   '~' water   '^' 'v' '<' '>' a slope rolling that way   'o' bumper post
 *   'W' windmill with two sails   'X' windmill with four sails   'M' a gate sliding across its row
 * spin: sail speed (radians/s), blade: sail half-length, slide/amp/gate: the gate's speed, travel and half-width.
 */
export interface GolfHole { name: string; par: number; map: string[]; spin?: number; blade?: number; slide?: number; amp?: number; gate?: number }

export const GOLF_COURSES = ['Meadow Isles', 'Windmill Bay'];

export const GOLF_HOLES: GolfHole[] = [
  // ---- Meadow Isles ----
  { name: 'First Tee', par: 2, map: [
    '...',
    '.H.',
    '...',
    '...',
    '...',
    '...',
    '...',
    '.T.',
    '...',
  ] },
  { name: 'Dogleg', par: 2, map: [
    '.....',
    '...H.',
    '.....',
    '...  ',
    '...  ',
    '...  ',
    '...  ',
    '.T.  ',
    '...  ',
  ] },
  { name: 'Bumper Lane', par: 3, map: [
    '.....',
    '..H..',
    '.....',
    '.o.o.',
    '.....',
    '..o..',
    '.....',
    '.o.o.',
    '.....',
    '..T..',
    '.....',
  ] },
  { name: 'Sand Trap', par: 3, map: [
    ' ... ',
    ' .H. ',
    '.....',
    '.sss.',
    '.sss.',
    '.sss.',
    '.....',
    ' .T. ',
    ' ... ',
  ] },
  { name: 'The Ramp', par: 2, map: [
    '...',
    '.H.',
    '...',
    'vvv',
    'vvv',
    'vvv',
    '...',
    '.T.',
    '...',
  ] },
  { name: 'Switchback', par: 3, map: [
    '.....',
    '.H...',
    '.....',
    '##...',
    '.....',
    '.....',
    '...##',
    '.....',
    '...T.',
    '.....',
  ] },
  { name: 'The Bowl', par: 2, map: [
    '.....',
    '.>v<.',
    '.>H<.',
    '.>^<.',
    '.....',
    '..o..',
    '.....',
    '..T..',
    '.....',
  ] },
  { name: 'Pinball', par: 3, map: [
    '.....',
    '..H..',
    '.o.o.',
    '.....',
    'o.o.o',
    '.....',
    '.o.o.',
    '.....',
    '#.T.#',
    '#...#',
  ] },
  { name: 'Island Loop', par: 3, map: [
    '.....',
    '.....',
    '..#..',
    '..#..',
    '..#..',
    '..#..',
    '..#..',
    '.T#H.',
    '..#..',
  ] },
  // ---- Windmill Bay ----
  { name: 'Little Mill', par: 2, spin: 1.3, map: [
    '...',
    '.H.',
    '...',
    '...',
    '.W.',
    '...',
    '...',
    '.T.',
    '...',
  ] },
  { name: 'Lily Pond', par: 3, map: [
    '.....',
    '..H..',
    '.....',
    '.~~~.',
    '.~~~.',
    '.~~~.',
    '.....',
    '..T..',
    '.....',
  ] },
  { name: 'Mill Run', par: 3, spin: 1.1, map: [
    '...',
    '.H.',
    '...',
    '.X.',
    '...',
    '...',
    '.W.',
    '...',
    '.T.',
    '...',
  ] },
  { name: 'Ferry Gate', par: 3, slide: 1.4, amp: 1.3, gate: 0.7, map: [
    '.....',
    '..H..',
    '.....',
    '..M..',
    '.....',
    '~...~',
    '~~.~~',
    '~...~',
    '.....',
    '..T..',
    '.....',
  ] },
  { name: 'Windy Ridge', par: 2, spin: 1.5, map: [
    '...',
    '.H.',
    '...',
    '.W.',
    '^^^',
    '^^^',
    '...',
    '.T.',
    '...',
  ] },
  { name: 'Lagoon Bend', par: 4, map: [
    '......',
    '...~H.',
    '..~~..',
    '......',
    '...~~~',
    '...~~~',
    '......',
    '.T....',
    '......',
  ] },
  { name: 'Mill Gate', par: 3, spin: 1.2, slide: 1.2, amp: 1.4, gate: 0.8, map: [
    '.....',
    '..H..',
    '.....',
    '#.W.#',
    '#...#',
    '.....',
    '..M..',
    '.....',
    '.....',
    '..T..',
    '.....',
  ] },
  { name: 'Causeway', par: 4, map: [
    '.....',
    '...H.',
    '.....',
    '..~~~',
    '..~~~',
    '.....',
    '~~~..',
    '~~~..',
    '.....',
    '.T...',
    '.....',
  ] },
  { name: 'Grand Finale', par: 5, spin: 1.2, map: [
    '......',
    '....H.',
    '......',
    '~~~.X.',
    '~~~...',
    '......',
    '.o..o.',
    '......',
    '..X~~~',
    '......',
    'T.....',
  ] },
];

// ---------- the core: maps, the green in the table physics, the putt, the rules, the computer golfer ----------

export const GOLF_CORE = `// ---- Mini Golf core: hole maps, the green in the engine's table physics, the putt, the rules, a computer golfer ----
// A hole is a map of cells one unit wide, row 0 at the far end. The physics plane: x right, y away
// from the tee (up the map), the map centred on 0. On screen x stays x, z = -y, and the turf's top is at height 0.
const HOLES = ${JSON.stringify(GOLF_HOLES)};
const COURSES = ${JSON.stringify(GOLF_COURSES)};
const BALL_R = 0.14, CUP_R = 0.24, CAPTURE = 2.8, POST_R = 0.24, HUB_R = 0.17;
const MIN_SPEED = 0.35, MAX_SPEED = 9;
const TURF = { rolling: 1.25, sliding: 0, drag: 0.3, bounce: 0.9, wallBounce: 0.72, wallFriction: 0.05, stopSpeed: 0.02 };
const SLOPE = 2.4, SAND = 14, STILL = 0.08, MAX_STROKES = 10, STEP = 1 / 120;
const DIRS = { "^": [0, 1], "v": [0, -1], "<": [-1, 0], ">": [1, 0] };
const CELL_CHARS = " .THs~^v<>oWXM#";

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rngOf(seed) {
  let a = (Math.floor(seed) >>> 0) || 1;
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gauss(rng) { let u = 0; while (u === 0) u = rng(); const v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function speedOf(power) { return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * clamp(power, 0, 1); }
function isFloor(ch) { return ch !== undefined && ch !== " " && ch !== "#"; }
function courseOf(n) { return n <= 9 ? 0 : 1; }

/** A hole's map read into cells: size, cell centres, the tee, the cup. */
function readHole(n) {
  n = clamp(Math.floor(n) || 1, 1, HOLES.length);
  const def = HOLES[n - 1];
  const rows = def.map.length, cols = Math.max.apply(null, def.map.map((r) => r.length));
  const at = (c, r) => (r >= 0 && r < rows && c >= 0 && c < cols ? (def.map[r][c] || " ") : " ");
  const cx = (c) => c - (cols - 1) / 2, cy = (r) => (rows - 1) / 2 - r;
  const cells = [];
  let tee = null, cup = null;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = at(c, r);
    if (ch === " ") continue;
    cells.push({ c, r, ch, x: cx(c), y: cy(r) });
    if (ch === "T") tee = [cx(c), cy(r)];
    if (ch === "H") cup = [cx(c), cy(r)];
  }
  return { n, def, rows, cols, at, cx, cy, cells, tee, cup };
}
function cellAt(info, x, y) { return [Math.round(x + (info.cols - 1) / 2), Math.round((info.rows - 1) / 2 - y)]; }
function onGreen(info, x, y) { const c = cellAt(info, x, y); return isFloor(info.at(c[0], c[1])); }
function passable(info, c, r) { const ch = info.at(c, r); return isFloor(ch) && ch !== "~"; }

/**
 * The rails: every edge between the green and a hedge or the outside, merged into straight runs.
 * n: the way out (off the green). ext1/ext2: the run ends at an outside corner (the rail goes on by its thickness).
 */
function railsOf(info) {
  const out = [], fl = (c, r) => isFloor(info.at(c, r));
  for (const dr of [-1, 1]) for (let r = 0; r < info.rows; r++) {
    let c = 0;
    while (c < info.cols) {
      if (!(fl(c, r) && !fl(c, r + dr))) { c++; continue; }
      const c0 = c;
      while (c < info.cols && fl(c, r) && !fl(c, r + dr)) c++;
      const y = info.cy(r) - dr * 0.5;
      out.push({ x1: info.cx(c0) - 0.5, y1: y, x2: info.cx(c - 1) + 0.5, y2: y, nx: 0, ny: -dr, ext1: !fl(c0 - 1, r), ext2: !fl(c, r) });
    }
  }
  for (const dc of [-1, 1]) for (let c = 0; c < info.cols; c++) {
    let r = 0;
    while (r < info.rows) {
      if (!(fl(c, r) && !fl(c + dc, r))) { r++; continue; }
      const r0 = r;
      while (r < info.rows && fl(c, r) && !fl(c + dc, r)) r++;
      const x = info.cx(c) + dc * 0.5;
      out.push({ x1: x, y1: info.cy(r0) + 0.5, x2: x, y2: info.cy(r - 1) - 0.5, nx: dc, ny: 0, ext1: !fl(c, r0 - 1), ext2: !fl(c, r) });
    }
  }
  return out;
}

/** Where a windmill's sails or a gate are at time t: one segment per sail (or the gate). */
function moverSegs(mv, t) {
  if (mv.kind === "M") {
    const x = mv.x + mv.amp * Math.sin(t * mv.speed + mv.phase);
    return [[x - mv.half, mv.y, x + mv.half, mv.y]];
  }
  const a = mv.phase + t * mv.speed, out = [];
  for (let i = 0; i < (mv.kind === "X" ? 2 : 1); i++) {
    const b = a + i * Math.PI / 2, dx = Math.cos(b) * mv.half, dy = Math.sin(b) * mv.half;
    out.push([mv.x - dx, mv.y - dy, mv.x + dx, mv.y + dy]);
  }
  return out;
}

/** A hole ready to play: rails, cup, hazards, posts and mills in a table world, the ball on the tee. */
function newHole(make, n) {
  const info = readHole(n), def = info.def;
  const world = make(TURF);
  const rails = railsOf(info);
  for (const e of rails) world.addWall(e.x1, e.y1, e.x2, e.y2, { tag: "rail" });
  const movers = [];
  for (const k of info.cells) {
    const ch = k.ch, x = k.x, y = k.y;
    if (ch === "H") world.addPocket(x, y, CUP_R, { capture: CAPTURE, pull: 3, tag: "cup" });
    else if (ch === "~") world.addZone({ x, y, w: 1, h: 1 }, { tag: "water" });
    else if (ch === "s") world.addZone({ x, y, w: 1, h: 1 }, { drag: SAND, tag: "sand" });
    else if (DIRS[ch]) world.addZone({ x, y, w: 1, h: 1 }, { accel: [DIRS[ch][0] * SLOPE, DIRS[ch][1] * SLOPE], tag: "slope" });
    else if (ch === "o") world.addDisc({ x, y, r: POST_R, fixed: true, tag: "post" });
    else if (ch === "W" || ch === "X" || ch === "M") {
      const i = movers.length;
      const mv = ch === "M"
        ? { kind: "M", x, y, half: def.gate || 0.6, speed: def.slide || 1.6, amp: def.amp || 1, phase: i * 1.7, walls: [] }
        : { kind: ch, x, y, half: def.blade || 1.1, speed: (def.spin || 1.3) * (i % 2 ? -1 : 1), phase: i * 0.9, walls: [] };
      if (ch !== "M") world.addDisc({ x, y, r: HUB_R, fixed: true, tag: "hub" });
      for (const s of moverSegs(mv, 0)) { world.addWall(s[0], s[1], s[2], s[3], { tag: "blade", bounce: 0.8 }); mv.walls.push(world.walls.length - 1); }
      movers.push(mv);
    }
  }
  const ball = world.addDisc({ x: info.tee[0], y: info.tee[1], r: BALL_R, tag: "ball" });
  return {
    n: info.n, info, par: def.par, world, ball, movers, rails, t: 0,
    phase: "aim", strokes: 0, from: [ball.x, ball.y], still: 0, rollT: 0,
    holed: false, maxed: false, splashes: 0, events: [], field: null,
  };
}

/** A copy of the hole to try a shot on (the computer golfer). */
function cloneHole(h) {
  const world = h.world.clone();
  return Object.assign({}, h, { world, ball: world.find(h.ball.id), events: [], from: h.from.slice() });
}

function halt(b) { b.vx = 0; b.vy = 0; b.rx = 0; b.ry = 0; }
function rest(h) {
  halt(h.ball);
  h.phase = h.strokes >= MAX_STROKES ? "done" : "aim";
  if (h.phase === "done") h.maxed = true;
  h.events.push({ e: "rest" });
}
/** Back to where the shot was played from (water, or a ball that somehow left the green). */
function backToSpot(h) {
  halt(h.ball);
  h.world.place(h.ball, h.from[0], h.from[1]);
  if (h.phase === "roll") rest(h);
}

/** A putt: the angle (radians, 0 = right, 90° = up the hole) and the power 0..1. */
function shoot(h, angle, power) {
  if (h.phase !== "aim" || h.ball.speed > STILL) return false;
  h.from = [h.ball.x, h.ball.y];
  h.strokes++;
  h.world.strike(h.ball, Math.cos(angle), Math.sin(angle), speedOf(power));
  h.phase = "roll"; h.still = 0; h.rollT = 0;
  h.events.push({ e: "putt", power });
  return true;
}

/** One step: the mills turn and the gates slide, the ball rolls, and the cup, the water and the rest have their say. */
function stepHole(h, dt) {
  h.t += dt;
  for (const mv of h.movers) {
    const segs = moverSegs(mv, h.t);
    mv.walls.forEach((wi, i) => { const s = segs[i]; h.world.moveWall(h.world.walls[wi], s[0], s[1], s[2], s[3]); });
  }
  const b = h.ball;
  for (const ev of h.world.step(dt)) {
    if (ev.disc !== b && ev.other !== b) continue;
    const o = ev.disc === b ? ev.other : ev.disc;
    if (ev.type === "pocket") { h.holed = true; h.events.push({ e: "cup", speed: ev.speed, x: ev.x, y: ev.y }); }
    else if (ev.type === "wall") h.events.push({ e: o && o.tag === "blade" ? "blade" : "wall", speed: ev.speed, x: ev.x, y: ev.y });
    else if (ev.type === "hit") h.events.push({ e: o && o.tag === "hub" ? "blade" : "post", speed: ev.speed, x: o ? o.x : ev.x, y: o ? o.y : ev.y });
    else if (ev.type === "enter" && o && o.tag === "water") {
      h.events.push({ e: "water", x: b.x, y: b.y, from: h.from.slice() });
      if (h.phase === "roll") { h.strokes++; h.splashes++; }
      backToSpot(h);
      return;
    } else if (ev.type === "enter" && o && o.tag === "sand" && b.speed > 0.6) h.events.push({ e: "sand", x: b.x, y: b.y });
  }
  if (h.holed) { h.phase = "done"; return; }
  if (!onGreen(h.info, b.x, b.y)) { backToSpot(h); return; }
  if (h.phase === "roll") {
    h.rollT += dt;
    h.still = b.speed < STILL ? h.still + dt : 0;
    if (h.still > 0.3 || h.rollT > 15) rest(h);
  } else if (h.phase === "aim" && b.speed < STILL) halt(b);
}

function scoreName(strokes, par) {
  if (strokes === 1) return "Hole in one!";
  const d = strokes - par;
  return d <= -3 ? "Albatross!" : d === -2 ? "Eagle!" : d === -1 ? "Birdie!" : d === 0 ? "Par" : d === 1 ? "Bogey" : d === 2 ? "Double bogey" : d === 3 ? "Triple bogey" : "+" + d;
}
function starsFor(h) {
  if (!h.holed) return 0;
  if (h.strokes === 1 || h.strokes < h.par) return 3;
  return h.strokes === h.par ? 2 : 1;
}

// ---------- the computer golfer ----------
// It tries putts out on a copy of the hole and keeps the one that ends nearest the cup by the way
// round (the path length over the green from each cell, not through hedges or water).

/** Path length to the cup from every cell. */
function cupField(info) {
  const D = new Array(info.cols * info.rows).fill(Infinity);
  const ok = (c, r) => passable(info, c, r);
  const cc = cellAt(info, info.cup[0], info.cup[1]);
  D[cc[1] * info.cols + cc[0]] = 0;
  const open = [cc];
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (D[open[i][1] * info.cols + open[i][0]] < D[open[bi][1] * info.cols + open[bi][0]]) bi = i;
    const cur = open.splice(bi, 1)[0], c = cur[0], r = cur[1], d0 = D[r * info.cols + c];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if ((!dc && !dr) || !ok(c + dc, r + dr)) continue;
      if (dc && dr && !(ok(c + dc, r) && ok(c, r + dr))) continue;
      const k = (r + dr) * info.cols + c + dc, nd = d0 + (dc && dr ? Math.SQRT2 : 1);
      if (nd < D[k]) { D[k] = nd; open.push([c + dc, r + dr]); }
    }
  }
  return D;
}
/** How far a ball at (x, y) is from the cup the way round. */
function lieValue(info, D, x, y) {
  const c0 = cellAt(info, x, y), ok = (c, r) => passable(info, c, r);
  let best = Infinity;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const c = c0[0] + dc, r = c0[1] + dr;
    if (!ok(c, r)) continue;
    if ((dc || dr) && !ok(c0[0], c0[1])) continue;
    if (dc && dr && !(ok(c0[0] + dc, c0[1]) && ok(c0[0], c0[1] + dr))) continue;
    best = Math.min(best, D[r * info.cols + c] + Math.hypot(x - info.cx(c), y - info.cy(r)));
  }
  return best === Infinity ? 99 : best;
}

const PLAN_ANGLES = 40, PLAN_POWERS = [0.12, 0.2, 0.3, 0.42, 0.56, 0.72, 0.88, 1];

/** Starts choosing a putt to play \`lead\` seconds from now (the mills keep turning meanwhile). */
function planStart(h, lead) {
  const D = h.field || (h.field = cupField(h.info));
  const base = cloneHole(h);
  const at = h.t + (lead || 0);
  while (base.t < at - 1e-9) stepHole(base, STEP);
  base.events = [];
  const a0 = Math.atan2(h.info.cup[1] - base.ball.y, h.info.cup[0] - base.ball.x);
  const list = [];
  for (const p of PLAN_POWERS) list.push([a0, p]);
  for (let i = 1; i < PLAN_ANGLES; i++) for (const p of PLAN_POWERS) list.push([a0 + i * 2 * Math.PI / PLAN_ANGLES, p]);
  return { at, base, list, i: 0, best: null, refined: 0, D };
}
function tryShot(plan, a, p) {
  const s = cloneHole(plan.base);
  if (!shoot(s, a, p)) return 1e6;
  for (let i = 0; i < 15 / STEP && s.phase === "roll"; i++) stepHole(s, STEP);
  if (s.holed) return -100 + s.rollT * 0.01;
  return lieValue(s.info, plan.D, s.ball.x, s.ball.y) + (s.strokes - plan.base.strokes - 1) * 2.5;
}
/** Tries up to \`count\` putts; true when the choice is made. */
function planStep(plan, count) {
  for (let k = 0; k < count && plan.i < plan.list.length; k++) {
    const sh = plan.list[plan.i++];
    const v = tryShot(plan, sh[0], sh[1]);
    if (!plan.best || v < plan.best.v) plan.best = { a: sh[0], p: sh[1], v };
    if (plan.best.v < -50) return true;          // it drops: no need to look further
  }
  if (plan.i < plan.list.length) return false;
  if (plan.refined < 2 && plan.best && plan.best.v < 1e5) {
    // Look closer round the best so far, twice, each time finer.
    const b = plan.best, da = (plan.refined ? 1.2 : 3) * Math.PI / 180, dp = plan.refined ? 0.025 : 0.06;
    for (const i of [-2, -1, 0, 1, 2]) for (const j of [-1, 0, 1]) if (i || j) plan.list.push([b.a + i * da, clamp(b.p + j * dp, 0.05, 1)]);
    plan.refined++;
    return false;
  }
  return true;
}
/** The chosen putt with the golfer's own wobble; null if there is none (the ball is being pushed). */
function planFinish(plan, skill, rng) {
  const b = plan.best;
  if (!b || b.v >= 1e5) return null;
  const noise = skill ? skill.noise || 0 : 0, perr = skill ? skill.powerErr || 0 : 0;
  return { angle: b.a + gauss(rng) * noise * Math.PI / 180, power: clamp(b.p * (1 + gauss(rng) * perr), 0.05, 1), at: plan.at, value: b.v };
}
function planShot(h, skill, rng, lead) {
  const plan = planStart(h, lead || 0);
  while (!planStep(plan, 1e9)) { /* keep trying */ }
  return planFinish(plan, skill, rng);
}
`;

// ---------- the play script: the hole on screen, touch, juice ----------

export const GOLF_PLAY_SOURCE = GOLF_CORE + PROGRESS_JS + `
// ---- on screen ----
const PITCH = 54, FOV = 46, PULL_FULL = 0.3;            // camera tilt and lens (degrees); a full-power pull (part of the screen height)
const POWER_COLORS = ["#4BD37B", "#A6E04B", "#FFD23C", "#FF9F1C", "#FF5A4F"];
const DEMO_HOLES = [1, 10, 7, 13, 3, 16, 5, 18];
const DEMO_SKILL = { noise: 0.6, powerErr: 0.03 };
function powerColor(p) { return POWER_COLORS[Math.min(4, Math.floor(clamp(p, 0, 0.999) * 5))]; }
function deg(a) { return a * 180 / Math.PI; }

/** The camera that shows the whole hole: tilted, far enough back that it fits across and up the screen. */
function frameHole(self, game) {
  const info = self.hole.info;
  const hw = info.cols / 2, hd = info.rows / 2;
  const p = PITCH * Math.PI / 180, vf = FOV * Math.PI / 360;
  const aspect = (game.screen && game.screen.width / game.screen.height) || 0.46;
  const hf = Math.atan(Math.tan(vf) * aspect);
  const dW = (hw + 0.45) / Math.tan(hf) + hd * Math.cos(p) * 0.55;
  const dH = (hd * Math.sin(p) + 0.5) / (Math.tan(vf) * (self.demo ? 0.52 : 0.62));
  const d = Math.max(dW, dH);
  const tz = self.demo ? -hd * 0.12 : hd * 0.12;      // the HUD (or the title) leaves room at the top
  self.camTo = [0, d * Math.sin(p), tz + d * Math.cos(p)];
}

/** Spawns the hole from the templates: turf and soil slabs, water, hedges, sand, slopes, rails, posts, mills, rock. */
function buildArt(self, game) {
  for (const a of self.art) a.destroy();
  self.art = []; self.blades = []; self.chevrons = []; self.posts = []; self.waters = [];
  const h = self.hole, info = h.info;
  const put = (tpl, x, y, z, sx, sy, sz, yaw) => {
    const a = game.spawn(tpl, [x, y, z]);
    if (!a) return null;
    if (sx !== null) a.setScale(sx, sy, sz);
    if (yaw) a.setRotation(0, yaw, 0);
    self.art.push(a);
    return a;
  };
  // One slab per run of like cells along a row.
  const runs = (test, fn) => {
    for (let r = 0; r < info.rows; r++) {
      let c = 0;
      while (c < info.cols) {
        if (!test(info.at(c, r))) { c++; continue; }
        const c0 = c;
        while (c < info.cols && test(info.at(c, r))) c++;
        fn((info.cx(c0) + info.cx(c - 1)) / 2, info.cy(r), c - c0);
      }
    }
  };
  // Mown stripes: every other row a shade lighter.
  runs((ch) => isFloor(ch) && ch !== "~", (x, y, n) => { put(Math.round(y + info.rows) % 2 ? "Turf" : "Turf light", x, -0.11, -y, n, 0.22, 1); put("Soil", x, -0.5, -y, n, 0.56, 1); });
  runs((ch) => ch === "~", (x, y, n) => { const w = put("Water", x, -0.15, -y, n, 0.14, 1); if (w) self.waters.push({ a: w, x, z: -y }); put("Soil", x, -0.5, -y, n, 0.56, 1); });
  runs((ch) => ch === "#", (x, y, n) => { put("Hedge", x, 0.115, -y, n, 0.67, 1); put("Soil", x, -0.5, -y, n, 0.56, 1); });
  runs((ch) => ch === "s", (x, y, n) => put("Sand", x, 0.008, -y, n, 0.016, 1));
  for (const k of info.cells) {
    const ch = k.ch;
    if (DIRS[ch]) {
      put("Slope", k.x, 0.005, -k.y, 1, 0.01, 1);
      const d = DIRS[ch];
      const a = put("Chevron", k.x, 0.02, -k.y, 1, 1, 1, deg(Math.atan2(-d[0], d[1])));
      if (a) self.chevrons.push({ a, x: k.x, y: k.y, d });
    } else if (ch === "o") {
      const a = put("Post", k.x, 0, -k.y, 1, 1, 1);
      if (a) self.posts.push({ a, x: k.x, y: k.y });
    } else if (ch === "W" || ch === "X") put("Mill", k.x, 0, -k.y, 1, 1, 1);
    else if (ch === "#" && (k.c * 7 + k.r * 3) % 4 === 0) put("Shroom", k.x, 0.45, -k.y, null);
  }
  for (const mv of h.movers) {
    const segs = moverSegs(mv, h.t);
    segs.forEach((s, i) => {
      const a = mv.kind === "M" ? put("Gate", mv.x, 0.15, -mv.y, mv.half * 2, 0.3, 0.24) : put("Sail", mv.x, 0.15, -mv.y, mv.half * 2, 0.26, 0.12);
      if (a) self.blades.push({ a, mv, i });
    });
  }
  // Rails: a wooden board along each edge, just outside the green.
  const T = 0.14;
  for (const e of h.rails) {
    const raw = Math.hypot(e.x2 - e.x1, e.y2 - e.y1), ux = (e.x2 - e.x1) / raw, uy = (e.y2 - e.y1) / raw;
    const a1 = e.ext1 ? T : 0, a2 = e.ext2 ? T : 0, len = raw + a1 + a2;
    const mx = (e.x1 + e.x2) / 2 + e.nx * T / 2 + ux * (a2 - a1) / 2, my = (e.y1 + e.y2) / 2 + e.ny * T / 2 + uy * (a2 - a1) / 2;
    const across = e.ny !== 0;
    put("Rail", mx, 0.02, -my, across ? len : T, 0.46, across ? T : len);
  }
  // The rock the island floats on: a hanging cone under each stretch of rows.
  for (let r0 = 0; r0 < info.rows; r0 += 4) {
    let x0 = Infinity, x1 = -Infinity, n = 0;
    for (const k of info.cells) if (k.r >= r0 && k.r < r0 + 4) { x0 = Math.min(x0, k.x - 0.5); x1 = Math.max(x1, k.x + 0.5); n++; }
    if (!n) continue;
    const rows = Math.min(4, info.rows - r0), y = info.cy(r0) - (rows - 1) / 2, w = x1 - x0, hgt = 1.4 + w * 0.5;
    put("Rock", (x0 + x1) / 2, -0.78 - hgt / 2, -y, w * 0.95, hgt, rows * 0.95);
  }
  // The cup, its flag and the tee mat.
  const cup = info.cup, tee = info.tee;
  self.cupArt.setPosition(cup[0], 0, -cup[1]);
  self.flagY = 0; self.flagTo = 0;
  self.flag.setLocalPosition(0, 0, 0);
  self.teeArt.setPosition(tee[0], 0.006, -tee[1]);
}

function setupHole(self, game, n) {
  self.hole = newHole((o) => game.discs(o), n);
  self.ended = false; self.plan = null; self.aiShot = null; self.drag = null; self.sinking = false; self.acc = 0; self.aimT = 0;
  if (game.feed.mode === "play") game.set("holeStars", 0);
  self.ballArt.show(); self.ballArt.setScale(BALL_R * 2, BALL_R * 2, BALL_R * 2);
  buildArt(self, game);
  frameHole(self, game);
  const c = self.camTo, cam = game.camera;
  if (cam) {
    // Fly in from high above the far end.
    cam.setPosition(c[0], c[1] * 1.5 + 4, c[2] - 2);
    cam.setRotation(-PITCH - 12, 0, 0);
    self.camPitch = -PITCH - 12;
  }
  const h = self.hole;
  if (!self.demo) {
    game.set("holeLine", "Hole " + h.n + " · Par " + h.par);
    game.set("courseLine", COURSES[courseOf(h.n)] + " · " + h.info.def.name);
    game.set("hintLine", "Drag back anywhere, let go to putt");
    game.wait(0.3, () => {
      game.popText("Hole " + h.n, [0, 1.6, 0], { color: "#FFFFFF", size: 0.7, life: 1.4 });
      game.popText(h.info.def.name + " · par " + h.par, [0, 0.9, 0], { color: "#FFE066", size: 0.42, life: 1.4 });
    });
    game.sound("whistle", 0.3);
  }
  hud(self, game);
}

function hud(self, game) {
  if (self.demo) return;
  const h = self.hole;
  const line = h.strokes === 0 ? "Stroke 1" : h.phase === "roll" ? "Stroke " + h.strokes : "Stroke " + (h.strokes + 1);
  if (game.get("strokeLine") !== line) game.set("strokeLine", line);
}

// ---- drawing ----
function draw(self, game, dt) {
  const h = self.hole, b = h.ball, t = h.t;
  if (!self.sinking) self.ballArt.setPosition(b.x, BALL_R, -b.y);
  // The halo under a ball that waits for you.
  const waiting = h.phase === "aim" && !self.ended && b.speed < STILL;
  if (waiting && !self.sinking) {
    const k = 0.6 * (1 + 0.12 * Math.sin(game.time * 5));
    self.halo.show(); self.halo.setPosition(b.x, 0.012, -b.y); self.halo.setScale(k, 0.004, k);
  } else self.halo.hide();
  for (const bl of self.blades) {
    const s = moverSegs(bl.mv, t)[bl.i];
    bl.a.setPosition((s[0] + s[2]) / 2, 0.15, -(s[1] + s[3]) / 2);
    bl.a.setRotation(0, deg(Math.atan2(s[3] - s[1], s[2] - s[0])), 0);
  }
  for (const ch of self.chevrons) {
    const k = ((game.time * 0.9 + (ch.x + ch.y) * 0.13) % 1) - 0.5;
    ch.a.setPosition(ch.x + ch.d[0] * k * 0.5, 0.02, -(ch.y + ch.d[1] * k * 0.5));
  }
  for (const w of self.waters) w.a.setPosition(w.x, -0.15 + Math.sin(game.time * 2 + w.z) * 0.006, w.z);
  self.flagY += (self.flagTo - self.flagY) * Math.min(1, dt * 8);
  self.flag.setLocalPosition(0, self.flagY, 0);
  self.flag.setLocalRotation(0, Math.sin(game.time * 2.2) * 14, 0);
  drawAim(self, game);
  // The camera eases to its place over the hole.
  const cam = game.camera;
  if (cam && self.camTo) {
    const p = cam.position, c = self.camTo, k = Math.min(1, dt * 2.6);
    cam.setPosition(p[0] + (c[0] - p[0]) * k, p[1] + (c[1] - p[1]) * k, p[2] + (c[2] - p[2]) * k);
    self.camPitch += (-PITCH - self.camPitch) * k;
    cam.setRotation(self.camPitch, 0, 0);
  }
}

/** The dotted line the putt will take (to its first bounce and a little after) and the pull line behind the ball. */
function drawAim(self, game) {
  const h = self.hole, b = h.ball;
  let aim = null;
  if (self.drag && self.drag.power > 0.04) aim = { a: self.drag.angle, p: self.drag.power };
  else if (self.aiShot && self.aimT > 0) aim = { a: self.aiShot.angle, p: self.aiShot.power * Math.min(1, self.aimT / 0.9) };
  if (!aim || h.phase !== "aim") { for (const d of self.dots) d.hide(); self.pull.hide(); return; }
  const dx = Math.cos(aim.a), dy = Math.sin(aim.a);
  let left = 0.8 + aim.p * 5.2, x = b.x, y = b.y, ux = dx, uy = dy, used = 0;
  const pts = [];
  const hit = h.world.cast(b, ux, uy, left);
  const seg1 = hit && hit.kind ? hit.dist : left;
  for (let s = 0.42; s < left && pts.length < self.dots.length; s += 0.42) {
    if (s <= seg1) pts.push([x + ux * s, y + uy * s]);
    else if (hit && hit.bounceDir) { const q = s - seg1; pts.push([hit.x + hit.bounceDir[0] * q, hit.y + hit.bounceDir[1] * q]); }
    else break;
  }
  self.dots.forEach((d, i) => {
    if (i >= pts.length) { d.hide(); return; }
    d.show(); d.setPosition(pts[i][0], 0.09, -pts[i][1]);
    const s = 0.17 * (1 - i / (self.dots.length + 6));
    d.setScale(s, s, s);
  });
  const len = 0.25 + aim.p * 1.5;
  self.pull.show();
  self.pull.setPosition(b.x - dx * (len / 2 + BALL_R * 1.2), 0.05, -(b.y - dy * (len / 2 + BALL_R * 1.2)));
  self.pull.setRotation(0, deg(aim.a), 0);
  self.pull.setScale(len, 0.05, 0.09 + aim.p * 0.05);
  self.pull.setColor(powerColor(aim.p));
}

// ---- sounds and fireworks ----
function react(self, game, ev) {
  const h = self.hole, b = h.ball;
  if (ev.e === "putt") {
    game.sound("hit", 0.25 + ev.power * 0.6);
    game.note(ev.power > 0.7 ? "G4" : "D5", 0.06, { wave: "triangle", volume: 0.18 });
    if (ev.power > 0.85) { game.shake(0.04, 0.12); game.vibrate(20); }
    game.burst([b.x, 0.06, -b.y], { color: "#7DDB6A", color2: "#FFFFFF", count: 6 + Math.round(ev.power * 8), speed: 1 + ev.power * 2, size: 0.05, gravity: 4, life: 0.4 });
    hud(self, game);
  } else if (ev.e === "wall") {
    if (ev.speed > 0.5) game.note(ev.speed > 4 ? "C4" : ev.speed > 2 ? "E3" : "G2", 0.05, { wave: "sine", volume: Math.min(0.32, ev.speed * 0.06) });
  } else if (ev.e === "blade") {
    if (ev.speed > 0.3) {
      game.sound("hit", 0.5); game.shake(0.05, 0.12);
      game.burst([ev.x, 0.3, -ev.y], { color: "#F5EBDD", color2: "#FFD23C", count: 10, speed: 2, size: 0.06, gravity: 3 });
      if (!self.demo && h.phase === "roll" && ev.speed > 1.2) game.popText("Whack!", [ev.x, 0.9, -ev.y], { color: "#FFD23C", size: 0.32, life: 0.7 });
    }
  } else if (ev.e === "post") {
    if (ev.speed > 0.3) {
      game.sound("pop", 0.35 + Math.min(0.5, ev.speed * 0.08));
      const p = self.posts.find((q) => Math.abs(q.x - ev.x) < 0.01 && Math.abs(q.y - ev.y) < 0.01);
      if (p) game.tween(p.a, { scale: [1.2, 1.25, 1.2] }, 0.06, { then: () => game.tween(p.a, { scale: [1, 1, 1] }, 0.14) });
      game.burst([ev.x, 0.35, -ev.y], { color: "#FF5A5F", color2: "#FFFFFF", count: 8, speed: 1.6, size: 0.05, gravity: 2 });
    }
  } else if (ev.e === "sand") {
    game.sound("whoosh", 0.3);
    game.burst([ev.x, 0.05, -ev.y], { color: "#E8CC7A", color2: "#F7E3A6", count: 12, speed: 1.4, size: 0.06, gravity: 4, life: 0.5 });
  } else if (ev.e === "water") {
    game.sound("fail", 0.5); game.vibrate(30);
    game.burst([ev.x, 0, -ev.y], { color: "#5FC3FF", color2: "#FFFFFF", count: 26, speed: 2.4, size: 0.07, gravity: 6, life: 0.7 });
    if (!self.demo) game.popText("Splash! +1", [ev.x, 0.9, -ev.y], { color: "#9FDBFF", size: 0.36, life: 1 });
    self.ballArt.hide();
    game.wait(0.45, () => {
      if (self.sinking) return;
      self.ballArt.show();
      game.burst([h.ball.x, 0.1, -h.ball.y], { color: "#FFFFFF", count: 8, speed: 0.8, size: 0.04, gravity: 0 });
      game.sound("pop", 0.3);
    });
    hud(self, game);
  } else if (ev.e === "cup") {
    sink(self, game);
  } else if (ev.e === "rest") {
    hud(self, game);
    if (!self.demo && h.phase === "aim" && h.strokes === MAX_STROKES - 1) game.popText("Last stroke!", [b.x, 0.9, -b.y], { color: "#FF9F1C", size: 0.32, life: 1.2 });
  }
}

/** The ball drops: it slides into the cup, the flag lifts, the score is called out. */
function sink(self, game) {
  const h = self.hole, cup = h.info.cup;
  self.sinking = true;
  game.tween(self.ballArt, { position: [cup[0], -0.12, -cup[1]], scale: [BALL_R * 1.4, BALL_R * 1.4, BALL_R * 1.4] }, 0.22, { then: () => self.ballArt.hide() });
  self.flagTo = 0.6;
  const name = scoreName(h.strokes, h.par), good = h.strokes <= h.par;
  game.sound(h.strokes === 1 ? "cheer" : good ? "coin" : "point", 0.8);
  game.wait(0.15, () => game.sound(good ? "clear" : "pop", 0.6));
  game.vibrate(h.strokes === 1 ? 60 : 25);
  game.popText(name, [cup[0], 1.4, -cup[1]], { color: good ? "#FFE066" : "#FFFFFF", size: h.strokes === 1 ? 0.62 : 0.46, life: 1.5 });
  for (let i = 0; i < (good ? 5 : 2); i++) game.wait(i * 0.12, () => game.burst([cup[0] + game.random(-0.3, 0.3), 0.4, -cup[1] + game.random(-0.3, 0.3)], { color: game.pick(["#FFD23C", "#4BD37B", "#5FB8FF", "#FF7AA8"]), color2: "#FFFFFF", count: 18, speed: 2.4, size: 0.07, shape: "star", gravity: 3 }));
  if (h.strokes === 1) { game.flash("#FFFFFF", 0.3); game.shake(0.08, 0.3); game.postPulse({ bloom: 0.8 }, 1); }
}

function finish(self, game) {
  const h = self.hole;
  self.ended = true;
  if (self.demo) {
    game.wait(2.4, () => { self.demoK = (self.demoK + 1) % DEMO_HOLES.length; setupHole(self, game, DEMO_HOLES[self.demoK]); });
    return;
  }
  const won = h.holed, stars = starsFor(h);
  const name = scoreName(h.strokes, h.par);
  game.set("won", won);
  // In a game feed the run is the front nine (Meadow Isles), and each hole's stars are its score.
  if (game.feed.mode) game.set("holeStars", stars);
  game.set("canNext", won && h.n < (game.feed.mode ? FEED_HOLES : HOLES.length));
  game.set("resultTitle", won ? name : "Out of strokes");
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", won ? h.strokes + (h.strokes === 1 ? " stroke" : " strokes") + " · par " + h.par : MAX_STROKES + " strokes and still out");
  let line2 = "Try a softer putt and bank it off the rails";
  if (won) {
    const better = recordLevel(game, h.n, stars, h.strokes, h.strokes + " · " + (h.strokes === 1 ? "Ace" : name.replace("!", "")), true);
    line2 = (better ? "New best" : "Your best stays") + (h.n < HOLES.length ? " · hole " + (h.n + 1) + " is open" : " · you played all 18!");
    game.wait(0.6, () => game.sound("cheer", 0.6));
  } else { game.sound("over", 0.7); }
  game.set("resultLine2", line2);
  game.wait(won ? 1.7 : 1.1, () => game.showScreen("Results"));
}

// ---- the title screen golfer ----
function aiTurn(self, game, dt) {
  const h = self.hole;
  if (self.aiShot) { self.aimT += dt; return; }
  if (!self.plan) {
    if (h.ball.speed > 0 || h.phase !== "aim") return;
    self.plan = planStart(h, 2.4);
    return;
  }
  if (planStep(self.plan, 14)) {
    self.aiShot = planFinish(self.plan, DEMO_SKILL, self.rng);
    self.plan = null; self.aimT = 0;
  }
}

function putt(self, game, angle, power) {
  const h = self.hole;
  if (!shoot(h, angle, power)) {
    if (h.phase === "aim" && !self.demo) game.popText("Wait for the ball", [h.ball.x, 0.8, -h.ball.y], { color: "#FFFFFF", size: 0.28, life: 0.8 });
    return false;
  }
  self.drag = null;
  return true;
}

const FEED_HOLES = 9;

behaviour("Mini golf", {
  settings: { demo: false },
  start(me, game) {
    const f = (n) => game.find(n);
    this.ballArt = f("Ball"); this.halo = f("Ball halo"); this.cupArt = f("Cup"); this.flag = f("Flag"); this.teeArt = f("Tee mat"); this.pull = f("Pull line");
    this.dots = []; for (let i = 1; i <= 12; i++) { const d = f("Aim dot " + i); if (d) this.dots.push(d); }
    this.art = []; this.blades = []; this.chevrons = []; this.posts = []; this.waters = [];
    this.rng = rngOf(Math.floor(game.random(1, 1e9)));
    this.demoK = Math.floor(game.random(0, DEMO_HOLES.length)) % DEMO_HOLES.length;
    setupHole(this, game, this.demo ? DEMO_HOLES[this.demoK] : clamp(Math.floor(Number(game.get("level") || 1)), 1, HOLES.length));
  },
  update(me, game, dt) {
    const h = this.hole;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP - 1e-9) {
      this.acc -= STEP;
      if (this.aiShot && h.t >= this.aiShot.at - 1e-9) { const s = this.aiShot; this.aiShot = null; putt(this, game, s.angle, s.power); }
      stepHole(h, STEP);
    }
    if (h.events.length) { const evs = h.events.slice(); h.events.length = 0; for (const ev of evs) react(this, game, ev); }
    if (h.phase === "done" && !this.ended) finish(this, game);
    if (this.demo && !this.ended && h.phase === "aim") aiTurn(this, game, dt);
    draw(this, game, dt);
  },
  on: {
    pointerDown(me, game, p) {
      const h = this.hole;
      if (this.demo || this.ended || h.phase !== "aim" || !p.world) return;
      this.drag = { sx: p.x, sy: p.y, wx: p.world[0], wy: -p.world[2], angle: Math.PI / 2, power: 0, step: 0 };
    },
    pointerMove(me, game, p) {
      const d = this.drag;
      if (!d || !p.world) return;
      const dx = p.world[0] - d.wx, dy = -p.world[2] - d.wy;
      if (Math.hypot(dx, dy) > 0.05) d.angle = Math.atan2(-dy, -dx);
      const px = Math.hypot(p.x - d.sx, p.y - d.sy), full = ((game.screen && game.screen.height) || 844) * PULL_FULL;
      d.power = clamp(px / full, 0, 1);
      const step = Math.floor(d.power * 5);
      if (step !== d.step) { d.step = step; if (step > 0) game.note(["C5", "D5", "E5", "G5", "A5"][Math.min(4, step - 1)], 0.03, { wave: "sine", volume: 0.08 }); }
    },
    pointerUp(me, game, p) {
      const d = this.drag;
      this.drag = null;
      if (!d || d.power < 0.05 || (p && p.cancelled)) return;   // a touch a game feed took back never putts
      putt(this, game, d.angle, d.power);
    },
    keyDown(me, game, key) {
      if (this.demo || this.ended) return;
      const d = this.drag || (this.drag = { sx: 0, sy: 0, wx: 0, wy: 0, angle: Math.PI / 2, power: 0.4, step: 0, keys: true });
      if (key === "ArrowLeft") d.angle += 2 * Math.PI / 180;
      else if (key === "ArrowRight") d.angle -= 2 * Math.PI / 180;
      else if (key === "ArrowUp") d.power = clamp(d.power + 0.05, 0.05, 1);
      else if (key === "ArrowDown") d.power = clamp(d.power - 0.05, 0.05, 1);
      else if (key === " " || key === "Enter") putt(this, game, d.angle, d.power);
    },
  },
});
`;

// ---------- art ----------

const SKY = '#5BB3EC';
const TURF = '#4FB84E', TURF_LIGHT = '#62C95D', SOIL = '#7A4E2D', ROCK = '#6E625A', WOOD = '#B5733A', HEDGE = '#2E8B47', SAND = '#F0D58C', WATER = '#2384D6', SLOPE = '#7FD86E';
const BALL_R = 0.14, CUP_R = 0.24, POST_R = 0.24;
const POST: PostSettings = { enabled: true, bloom: 0.14, bloomThreshold: 0.86, vignette: 0.2, saturation: 1.1, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.15 };

/** A cloud: a few white balls. */
function cloud(name: string, pos: Vec3, s: number): SceneObject[] {
  const g = group(name, pos, 'A cloud drifting under the islands.');
  const bits: Array<[number, number, number, number]> = [[0, 0, 0, 1], [0.9, -0.15, 0.1, 0.75], [-0.85, -0.2, -0.1, 0.7], [0.3, 0.35, -0.2, 0.65]];
  return [g, ...bits.map(([x, y, z, r], i) => child(prim(`${name} puff ${i + 1}`, 'sphere', [x * s, y * s, z * s], [r * 2 * s, r * 1.5 * s, r * 2 * s], '#FFFFFF', { gloss: 0.05 }), g))];
}

/** A small island far off: a green top on a rock cone. */
function farIsland(name: string, pos: Vec3, s: number): SceneObject[] {
  const g = group(name, pos, 'An island far away in the sky (scenery).');
  return [g,
    child(prim(`${name} top`, 'cylinder', [0, 0, 0], [2.4 * s, 0.3 * s, 2.4 * s], TURF), g),
    child(prim(`${name} soil`, 'cylinder', [0, -0.35 * s, 0], [2.3 * s, 0.4 * s, 2.3 * s], SOIL), g),
    child(prim(`${name} rock`, 'cone', [0, -1.6 * s, 0], [2.2 * s, 2.2 * s, 2.2 * s], ROCK), g, [180, 0, 0]),
  ];
}

/** The hidden pieces the play script copies to build each hole. */
function templates(p: Project): SceneObject[] {
  const box = (name: string, color: string, about: string, o: Parameters<typeof prim>[5] = {}) => template(prim(name, 'box', [0, 0, 0], [1, 1, 1], color, o), about);
  const out: SceneObject[] = [
    box('Turf', TURF, 'A slab of green (one per run of cells along a row).', { gloss: 0.12 }),
    box('Turf light', TURF_LIGHT, 'A lighter slab of green: every other row, like mown stripes.', { gloss: 0.12 }),
    box('Soil', SOIL, 'The earth under the green.', { gloss: 0.05 }),
    box('Water', WATER, 'A pond: rolling into it costs a stroke.', { gloss: 0.9, opacity: 0.9, emissive: '#0B3A66' }),
    box('Hedge', HEDGE, 'A hedge block inside the green.', { gloss: 0.1, shadows: true }),
    box('Sand', SAND, 'A bunker: sand slows the ball right down.', { gloss: 0.02 }),
    box('Slope', SLOPE, 'A slope: the ball rolls the way the arrows point.', { gloss: 0.12 }),
    box('Rail', WOOD, 'A wooden rail round the green: the ball bounces off it.', { gloss: 0.3, shadows: true }),
    box('Sail', '#F2E7D3', 'A windmill sail: it turns and knocks the ball.', { gloss: 0.3, shadows: true }),
    box('Gate', '#FF9F1C', 'A gate that slides across its row.', { gloss: 0.4, shadows: true }),
  ];
  const rock = prim('Rock', 'cone', [0, 0, 0], [1, 1, 1], ROCK, { gloss: 0.08 });
  rock.rotation = [180, 0, 0];
  out.push(template(rock, 'The rock the island floats on.'));
  // A chevron pointing up the hole (yaw turns it to the slope's way).
  const chev = template(group('Chevron', [0, 0, 0], ''), 'An arrow on a slope, sliding downhill.');
  out.push(chev,
    child(prim('Chevron left', 'box', [-0.11, 0, -0.02], [0.34, 0.012, 0.07], '#EFFFE6', { unlit: true }), chev, [0, 45, 0]),
    child(prim('Chevron right', 'box', [0.11, 0, -0.02], [0.34, 0.012, 0.07], '#EFFFE6', { unlit: true }), chev, [0, -45, 0]),
  );
  const post = template(group('Post', [0, 0, 0], ''), 'A bumper post: the ball bounces off it.');
  out.push(post,
    child(prim('Post body', 'cylinder', [0, 0.17, 0], [POST_R * 2, 0.34, POST_R * 2], '#FF5A5F', { gloss: 0.5, shadows: true }), post),
    child(prim('Post cap', 'cylinder', [0, 0.35, 0], [POST_R * 1.4, 0.04, POST_R * 1.4], '#FFFFFF', { gloss: 0.5 }), post),
  );
  const mill = template(group('Mill', [0, 0, 0], ''), 'The hub of a windmill: its sails turn round it.');
  out.push(mill,
    child(prim('Mill tower', 'cylinder', [0, 0.22, 0], [0.36, 0.44, 0.36], '#F4EBDD', { gloss: 0.2, shadows: true }), mill),
    child(prim('Mill roof', 'cone', [0, 0.58, 0], [0.5, 0.3, 0.5], '#D9503F', { gloss: 0.3, shadows: true }), mill),
  );
  const shroom = model('Shroom', libModel(p, 'mushroom'), [0, 0, 0], 0.42, { shadows: true });
  out.push(template(shroom, 'A mushroom growing on a hedge (scenery).'));
  return out;
}

/** The ball, its halo, the cup and flag, the tee mat and the aim guide: one each, moved by the play script. */
function pieces(): SceneObject[] {
  const ball = prim('Ball', 'sphere', [0, BALL_R, 0], [BALL_R * 2, BALL_R * 2, BALL_R * 2], '#FFFFFF', { gloss: 0.7, shadows: true });
  ball.about = 'The golf ball: the play script puts it where the table physics says.';
  const halo = prim('Ball halo', 'cylinder', [0, 0.012, 0], [0.6, 0.004, 0.6], '#FFFFFF', { opacity: 0.35, unlit: true });
  halo.about = 'A soft ring under the ball when it waits for your putt.';
  const cup = group('Cup', [0, 0, 0], 'The cup and its flag; the play script puts it on the hole map\'s H.');
  const flag = group('Flag', [0, 0, 0], 'The flag: it waves, and lifts when the ball drops.');
  flag.parent = cup.id;
  const tee = prim('Tee mat', 'box', [0, 0.006, 0], [0.8, 0.012, 0.8], '#3E9E45', { gloss: 0.1 });
  tee.about = 'The tee: where each hole starts.';
  const pull = prim('Pull line', 'box', [0, -5, 0], [1, 0.05, 0.1], '#4BD37B', { unlit: true });
  pull.about = 'The pull line behind the ball: longer and redder the harder the putt.';
  pull.visible = false;
  const out: SceneObject[] = [ball, halo, cup,
    child(prim('Cup rim', 'cylinder', [0, 0.004, 0], [(CUP_R + 0.05) * 2, 0.008, (CUP_R + 0.05) * 2], '#FFFFFF', { gloss: 0.3 }), cup),
    child(prim('Cup hole', 'cylinder', [0, 0.007, 0], [CUP_R * 2, 0.012, CUP_R * 2], '#151515', { gloss: 0 }), cup),
    flag,
    child(prim('Flag pole', 'cylinder', [0, 0.7, 0], [0.04, 1.4, 0.04], '#F4F4F4', { gloss: 0.5, shadows: true }), flag),
    child(prim('Flag cloth', 'box', [0.24, 1.22, 0], [0.46, 0.3, 0.025], '#FF3B30', { gloss: 0.2, shadows: true }), flag),
    tee, pull,
  ];
  for (let i = 1; i <= 12; i++) {
    const d = prim(`Aim dot ${i}`, 'sphere', [0, -5, 0], [0.1, 0.1, 0.1], '#FFFFFF', { unlit: true });
    d.visible = false;
    if (i === 1) d.about = 'The aim guide: dots along the putt\'s line and its first bounce.';
    out.push(d);
  }
  return out;
}

function courseScene(name: string, demo: boolean, scriptId: string, scriptName: string, p: Project): Scene {
  const s = newScene(name, '3d');
  s.post = { ...POST };
  s.look = 'sunny';
  s.lookOverrides = { sky: SKY, horizon: '#A8DBF7', ambient: '#BFD6E8', sun: '#FFF4DE', sunIntensity: 2.0, shadows: true, fog: true, fogColor: '#9ED2F2', fogStart: 34, fogEnd: 110, exposure: 1.0, toneMapping: 'aces' };
  s.floorY = null;
  s.gravity = 0;
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF4DE', intensity: 2.0, shadows: true };
  sun.rotation = [-58, 28, 0];
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 12, 9];
  cam.rotation = [-54, 0, 0];
  cam.camera = { fov: 46, ortho: false, orthoHeight: 8, near: 0.1, far: 140, main: true, clearColor: SKY };
  cam.about = 'Tilted down over the hole; the play script fits it to each hole.';
  const ctrl = newObject('group', 'Course', [0, 0, 0]);
  ctrl.about = demo ? 'Plays holes by itself behind the title (Mini golf script, demo).' : 'Runs the hole: the Mini golf script (the map, the physics, your putts, the score).';
  ctrl.behaviours = [newBehaviour('script', scriptId, scriptName, { demo })];
  ctrl.ignoreTaps = true;
  s.objects.push(
    ...cloud('Cloud 1', [-9, -5, -6], 1.6), ...cloud('Cloud 2', [8.5, -7, -2], 2), ...cloud('Cloud 3', [-6, -9, 7], 1.8),
    ...cloud('Cloud 4', [10, -3.5, -16], 2.2), ...cloud('Cloud 5', [-12, -2.5, -22], 2.4), ...cloud('Cloud 6', [2, -11, -10], 2.6),
    ...farIsland('Far island 1', [-13, -1.5, -24], 1.4), ...farIsland('Far island 2', [12, -3, -28], 1.1), ...farIsland('Far island 3', [-9, -6, -38], 1.8),
    ...templates(p), ...pieces(), ctrl,
  );
  return s;
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D3E9F5', panel: 'rgba(14,52,44,0.9)', gold: '#FFD23C' };

export function miniGolfProject(): Project {
  const p = newProject('Mini Golf', '3d');
  p.example = 'minigolf';
  p.settings.ui = { theme: 'sport', primary: '#FFD23C', accent: '#2FB36E', text: '#FFFFFF', panel: 'rgba(16,56,46,0.92)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('holeLine', ''), newVariable('courseLine', ''), newVariable('strokeLine', ''), newVariable('hintLine', ''),
    // The score in a game feed: the stars of the hole just played (the feed adds the holes up); the plain game leaves it at 0.
    newVariable('holeStars', 0),
  ];
  const play = newScript('Mini golf', 'developer', GOLF_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Play itself (the title screen)', value: false }];
  play.steps = [
    'Read the hole map and build the green in the engine\'s table physics (game.discs): rails round every edge, the cup, sand, water, slopes, bumper posts, windmill sails and sliding gates; spawn the turf, rails and the rest from the templates.',
    'Drag back anywhere: the dotted guide shows where the putt goes and its first bounce, the pull line shows the power. Let go to putt.',
    'The ball rolls with real bounces off rails, posts and sails; sand slows it, slopes push it, water costs a stroke and puts it back where it was hit from.',
    'In the cup the score is called out (hole in one, birdie, par, bogey...) and saved: under par or a hole in one is three stars, par two, holing out one. Ten strokes ends the hole.',
    'On the title screen a computer golfer plays: it tries putts out on a copy of the hole and plays the one that ends nearest the cup.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each hole tile from the saved progress: stars, best score, lock.', 'Tap an open hole to play it.'];
  picker.settings = [{ key: 'count', label: 'Holes', value: GOLF_HOLES.length, min: 1, max: 30, step: 1 }];
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Golf HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{holeLine}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    // At the right: next to the hole's sign there is no room for it on a small phone.
    el({ type: 'text', text: '{strokeLine}', anchor: 'top', align: 'right', size: 'big', color: '#FFE066' }),
    el({ type: 'text', text: '{hintLine}', anchor: 'bottom', align: 'center', size: 'small', color: '#FFFFFF' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{courseLine}', anchor: 'center', color: '#D3E9F5' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Holes', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'MINI GOLF', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '18 holes on islands in the sky', anchor: 'top', color: '#FFE066' }),
    el({ type: 'text', text: 'Drag back to aim and set the power · let go to putt', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    // In a game feed this title is the card's preview: no Play button and no saved stars there.
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const game = courseScene('Play', false, play.id, play.name, p);
  game.about = 'One hole: the Mini golf script builds it from its map, runs the physics and your putts, and keeps the score.';
  game.hud = [hud.id];
  game.rules = [saveProgressRule()];

  const menu = courseScene('Menu', true, play.id, play.name, p);
  menu.about = 'The title: a computer golfer plays holes by itself behind the title.';
  menu.hud = [menuScreen.id];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: GOLF_HOLES.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const tiles = levelTiles(GOLF_HOLES.map((_, i) => `${i + 1}`), {
    w: 2.1, h: 1.6, gap: 0.24, cols: 3, center: [0, -1.0], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6F4EC',
    labelSize: 0.5, starsSize: 0.34, infoSize: 0.22, labelY: 0.42, starsY: -0.24, infoY: -0.58, sub: { color: '#D9F2E2', size: 0.24, y: 0.1 },
  }, lockArt.id, GOLF_HOLES.map((h, i) => `${i < 9 ? 'Meadow' : 'Bay'} · par ${h.par}`));
  const levels = levelsScene('#16405A', 8.4, POST, tiles, picker, { count: GOLF_HOLES.length, playScene: 'Play', tileColor: '#2F9E5A', doneColor: '#2B7BD9', lockedColor: '#2A3E4E', perfectColor: '#D99A00' }, levelsHudScreen.id);

  p.scenes = [menu, levels, game];
  p.start = menu.id;
  return p;
}
