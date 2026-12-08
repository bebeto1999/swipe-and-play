/**
 * Pop Defence: a 2D balloon tower defence in portrait. Layered balloons drift along a sandy track
 * over a meadow; popping the outer skin shows the next colour (red ← blue ← green ← yellow ← pink),
 * then come the specials: ink balloons that shrug off seed bombs, snow balloons that cannot be
 * frozen, iron balloons only bombs can crack, clay balloons that take ten hits and, late on, big
 * airships that split into four clay balloons.
 *
 * Garden defenders hold the track: the Quill Hog throws quills that pierce, the Needle Cactus fires
 * a ring of needles, the Seed Frog lobs exploding seeds (the only thing that pops iron), the Frosty
 * snowman freezes everything around it and the Sunflower earns coins during a round. Drag one from
 * the shop bar onto the grass (or tap it, then tap the grass); tap a defender for its two upgrade
 * paths of three steps and Sell. Every pop pays, every cleared round pays a bonus; balloons that
 * get through cost lives (one per layer still on them).
 *
 * Five gardens are the levels (12 to 26 rounds, shorter tracks later); stars by lives left, saved
 * progress, a level select. Built from scene objects (meadow, shop bar, hidden templates for
 * defenders, balloons, quills and seeds that the script copies), one developer script ("Garden")
 * for the whole defence and the HUD / pause / results screens.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen,
  rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { disc, fitPicture, packImage, template } from '../merge/common';

// ---------- the field ----------

/** Where defenders may stand (world units; the camera shows x ±3.88, y ±8.4; the HUD covers the top and the very bottom). */
export const MAP_BOX = { x0: -3.55, x1: 3.55, y0: -4.55, y1: 6.0 };
export const TRACK_HALF = 0.44;
export const TOWER_R = 0.36;
/** The shop bar under the field. */
export const SHOP = { y: -5.8, top: -4.98, bottom: -6.72, cardW: 1.4, cardH: 1.6 };
export const SHOP_ORDER = ['hedgehog', 'cactus', 'frog', 'snowman', 'sunflower'];
/** Balloon speed in metres per second for speed 1 (a red balloon). */
export const BASE_SPEED = 1.5;

export interface PopMap { name: string; goal: number; lives: number; cash: number; ctrl: Array<[number, number]>; pts: Array<[number, number]>; len: number }

/** A smooth track through control points (Catmull-Rom), resampled every `step` metres. */
export function smoothTrack(ctrl: Array<[number, number]>, step = 0.3): Array<[number, number]> {
  const P = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]];
  const dense: Array<[number, number]> = [];
  for (let i = 1; i + 2 < P.length; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  dense.push(ctrl[ctrl.length - 1]);
  const out: Array<[number, number]> = [dense[0]];
  let carry = 0;
  for (let i = 1; i < dense.length; i++) {
    let [ax, ay] = dense[i - 1];
    const [bx, by] = dense[i];
    let seg = Math.hypot(bx - ax, by - ay);
    while (carry + seg >= step) {
      const k = (step - carry) / seg;
      ax += (bx - ax) * k; ay += (by - ay) * k;
      out.push([Math.round(ax * 1000) / 1000, Math.round(ay * 1000) / 1000]);
      seg = Math.hypot(bx - ax, by - ay); carry = 0;
    }
    carry += seg;
  }
  const last = ctrl[ctrl.length - 1];
  if (Math.hypot(out[out.length - 1][0] - last[0], out[out.length - 1][1] - last[1]) > 0.05) out.push(last);
  return out;
}

function trackLength(pts: Array<[number, number]>): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return n;
}

const MAP_SPECS: Array<Omit<PopMap, 'pts' | 'len'>> = [
  {
    name: 'Daisy Meadow', goal: 12, lives: 150, cash: 650,
    ctrl: [[-2.2, 7.9], [-2.2, 4.9], [-0.6, 4.0], [2.3, 4.0], [2.6, 2.2], [0.6, 1.4], [-2.3, 1.2], [-2.6, -0.8], [-0.6, -1.4], [2.3, -1.4], [2.6, -3.3], [0.8, -3.9], [-1.8, -3.9], [-4.5, -4.0]],
  },
  {
    name: 'Orchard Rows', goal: 15, lives: 120, cash: 650,
    ctrl: [[-4.5, 5.0], [2.2, 5.0], [2.9, 3.9], [2.2, 2.8], [-2.2, 2.8], [-2.9, 1.7], [-2.2, 0.6], [2.2, 0.6], [2.9, -0.5], [2.2, -1.6], [-2.2, -1.6], [-2.9, -2.7], [-2.2, -3.8], [4.5, -3.8]],
  },
  {
    name: 'Pond Loop', goal: 18, lives: 100, cash: 620,
    ctrl: [[-4.5, 4.6], [-1.2, 4.6], [1.6, 3.9], [2.6, 1.6], [1.5, -0.5], [-1.1, -0.5], [-2.4, 1.0], [-1.4, 2.8], [0.6, 2.7], [1.2, 0.9], [0.4, -1.9], [2.1, -3.2], [4.5, -3.4]],
  },
  {
    name: 'Windy Hook', goal: 22, lives: 100, cash: 620,
    ctrl: [[2.8, 7.9], [2.8, 1.0], [2.3, -1.4], [0.2, -2.0], [-2.4, -1.4], [-2.8, 1.4], [-2.2, 4.0], [-0.2, 4.4], [0.4, 2.2], [-0.4, 0.4], [-0.3, -3.0], [1.2, -4.1], [4.5, -4.1]],
  },
  {
    name: 'Short Cut', goal: 26, lives: 100, cash: 850,
    ctrl: [[-1.0, 7.9], [-1.0, 4.6], [1.4, 3.5], [1.4, 1.0], [-1.4, 0.3], [-1.6, -2.2], [0.6, -3.3], [2.4, -2.5], [4.5, -2.8]],
  },
];

export const POP_MAPS: PopMap[] = MAP_SPECS.map((m) => { const pts = smoothTrack(m.ctrl); return { ...m, pts, len: Math.round(trackLength(pts) * 100) / 100 }; });

// ---------- balloons ----------

export interface BalloonType { name: string; hp: number; speed: number; color: string; kids: string[]; size: number; noSharp?: boolean; noBomb?: boolean; noFreeze?: boolean; cash: number; note: string; rbe: number }

const TYPE_LIST: Array<Omit<BalloonType, 'rbe'> & { key: string }> = [
  { key: 'red', name: 'Red', hp: 1, speed: 1, color: '#FF4B5C', kids: [], size: 1, cash: 1, note: 'C5' },
  { key: 'blue', name: 'Blue', hp: 1, speed: 1.3, color: '#3D8BFF', kids: ['red'], size: 1, cash: 1, note: 'D5' },
  { key: 'green', name: 'Green', hp: 1, speed: 1.6, color: '#3FCF6E', kids: ['blue'], size: 1, cash: 1, note: 'E5' },
  { key: 'yellow', name: 'Yellow', hp: 1, speed: 2.1, color: '#FFD23C', kids: ['green'], size: 1, cash: 1, note: 'G5' },
  { key: 'pink', name: 'Pink', hp: 1, speed: 2.35, color: '#FF7AC8', kids: ['yellow'], size: 1, cash: 1, note: 'A5' },
  { key: 'ink', name: 'Ink', hp: 1, speed: 1.6, color: '#2D2A3E', kids: ['pink', 'pink'], size: 0.82, noBomb: true, cash: 1, note: 'C6' },
  { key: 'snow', name: 'Snow', hp: 1, speed: 1.8, color: '#F4F8FF', kids: ['pink', 'pink'], size: 0.82, noFreeze: true, cash: 1, note: 'D6' },
  { key: 'iron', name: 'Iron', hp: 1, speed: 0.9, color: '#8F9AAE', kids: ['ink', 'ink'], size: 1.05, noSharp: true, cash: 2, note: 'G4' },
  { key: 'clay', name: 'Clay', hp: 10, speed: 1.1, color: '#C27A45', kids: ['ink', 'snow'], size: 1.15, cash: 3, note: 'E4' },
  { key: 'blimp', name: 'Airship', hp: 160, speed: 0.42, color: '#5DD6E8', kids: ['clay', 'clay', 'clay', 'clay'], size: 1, noFreeze: true, cash: 25, note: 'C4' },
];

/** Every balloon type with its "red balloon equivalent": the layers you must pop (and the lives it costs if it gets through). */
export const BALLOON_TYPES: Record<string, BalloonType> = {};
for (const t of TYPE_LIST) {
  const { key, ...rest } = t;
  const rbe = rest.hp + rest.kids.reduce((n, k) => n + BALLOON_TYPES[k].rbe, 0);
  BALLOON_TYPES[key] = { ...rest, rbe };
}

export interface RoundGroup { t: string; n: number; at: number; gap: number }

const ORDER = ['red', 'blue', 'green', 'yellow', 'pink', 'ink', 'snow', 'iron', 'clay'];
const UNLOCK: Record<string, number> = { red: 1, blue: 3, green: 5, yellow: 8, pink: 10, ink: 13, snow: 14, iron: 16, clay: 19 };

/** The balloons of round r: a budget of layers that grows, spent mostly on the newest kinds; airships on even rounds from 22. */
export function roundPlan(r: number): RoundGroup[] {
  const budget = Math.round(18 + 7 * r + 1.1 * r * r);
  const open = ORDER.filter((t) => UNLOCK[t] <= r);
  const dur = 14 + 0.6 * r;
  const parts: Array<[string, number]> = open.length === 1 ? [[open[0], 1]]
    : open.length === 2 ? [[open[1], 0.55], [open[0], 0.45]]
    : [[open[open.length - 1], 0.45], [open[open.length - 2], 0.35], [open[Math.max(0, open.length - 4)], 0.2]];
  const groups = parts.map(([t, share], i) => {
    const n = Math.max(1, Math.floor((budget * share) / BALLOON_TYPES[t].rbe));
    return { t, n, at: i * 1.2, gap: Math.round(Math.max(0.12, Math.min(1.3, dur / n)) * 100) / 100 };
  });
  if (r >= 22 && r % 2 === 0) groups.push({ t: 'blimp', n: r >= 26 ? 2 : 1, at: Math.round(dur * 0.5), gap: 5 });
  return groups;
}

export const POP_ROUNDS: RoundGroup[][] = Array.from({ length: 30 }, (_, i) => roundPlan(i + 1));
/** Layers in a round (what the bonus and the tests measure). */
export const roundRbe = (r: number) => POP_ROUNDS[r - 1].reduce((n, g) => n + g.n * BALLOON_TYPES[g.t].rbe, 0);

// ---------- defenders ----------

export interface Tier { name: string; short: string; about: string; cost: number; set?: Record<string, number | string>; add?: Record<string, number>; mul?: Record<string, number> }
export interface TowerDef {
  name: string; template: string; cost: number; fire: 'shot' | 'ring' | 'bomb' | 'freeze' | 'sun';
  stats: Record<string, number | string>;
  paths: [Tier[], Tier[]];
}

export const POP_TOWERS: Record<string, TowerDef> = {
  hedgehog: {
    name: 'Quill Hog', template: 'Hedgehog', cost: 180, fire: 'shot',
    stats: { range: 1.9, every: 0.85, dmg: 1, pierce: 2, speed: 13, shots: 1, kind: 'sharp' },
    paths: [[
      { name: 'Sharp quills', short: 'Sharp', about: '+1 pierce', cost: 110, set: { pierce: 3 } },
      { name: 'Long quills', short: 'Long', about: '5 pierce, more range', cost: 240, set: { pierce: 5 }, add: { range: 0.3 } },
      { name: 'Quill storm', short: 'Storm', about: 'three quills at once', cost: 950, set: { shots: 3, pierce: 6 } },
    ], [
      { name: 'Quick paws', short: 'Quick', about: '25% faster', cost: 120, mul: { every: 0.75 } },
      { name: 'Keen eyes', short: 'Keen', about: 'more range, faster', cost: 200, add: { range: 0.5 }, mul: { every: 0.85 } },
      { name: 'Iron quills', short: 'Iron', about: '2 damage, pops iron', cost: 1000, set: { dmg: 2, kind: 'heavy' } },
    ]],
  },
  cactus: {
    name: 'Needle Cactus', template: 'Cactus', cost: 300, fire: 'ring',
    stats: { range: 1.6, every: 1.1, dmg: 1, pierce: 1, speed: 9, shots: 8, kind: 'sharp' },
    paths: [[
      { name: 'More needles', short: 'More', about: '12 needles', cost: 150, set: { shots: 12 } },
      { name: 'Needle crown', short: 'Crown', about: '16 needles', cost: 300, set: { shots: 16 } },
      { name: 'Thorn burst', short: 'Thorns', about: '2 damage, 3 pierce', cost: 1200, set: { dmg: 2, pierce: 3 } },
    ], [
      { name: 'Long spines', short: 'Long', about: 'more range', cost: 120, add: { range: 0.4 } },
      { name: 'Prickly', short: 'Prickly', about: '30% faster', cost: 260, mul: { every: 0.7 } },
      { name: 'Spine storm', short: 'Spines', about: 'twice as fast', cost: 900, mul: { every: 0.55 } },
    ]],
  },
  frog: {
    name: 'Seed Frog', template: 'Frog', cost: 450, fire: 'bomb',
    stats: { range: 2.1, every: 1.4, dmg: 1, radius: 0.85, hits: 14, kind: 'bomb' },
    paths: [[
      { name: 'Big seeds', short: 'Big', about: 'bigger blast', cost: 250, set: { radius: 1.1, hits: 22 } },
      { name: 'Hot seeds', short: 'Hot', about: '2 damage', cost: 450, set: { dmg: 2 } },
      { name: 'Melon bomb', short: 'Melon', about: '4 damage, huge blast', cost: 1500, set: { dmg: 4, radius: 1.3, hits: 40 } },
    ], [
      { name: 'Long tongue', short: 'Tongue', about: 'more range', cost: 180, add: { range: 0.6 } },
      { name: 'Quick croak', short: 'Quick', about: '30% faster', cost: 350, mul: { every: 0.7 } },
      { name: 'Seed rain', short: 'Rain', about: 'much faster', cost: 1100, mul: { every: 0.6 } },
    ]],
  },
  snowman: {
    name: 'Frosty', template: 'Snowman', cost: 320, fire: 'freeze',
    stats: { range: 1.4, every: 2.4, freeze: 1.1, dmg: 0, hits: 24, chill: 0, kind: 'freeze' },
    paths: [[
      { name: 'Deep freeze', short: 'Deep', about: 'freezes longer', cost: 150, set: { freeze: 1.6 } },
      { name: 'Ice shards', short: 'Shards', about: 'freezing pops a layer', cost: 320, set: { dmg: 1 } },
      { name: 'Blizzard', short: 'Blizzard', about: '2 damage, long freeze', cost: 1200, set: { dmg: 2, freeze: 2.2, hits: 40 } },
    ], [
      { name: 'Cold snap', short: 'Cold', about: 'more range', cost: 160, add: { range: 0.45 } },
      { name: 'Frost bite', short: 'Bite', about: '30% faster', cost: 280, mul: { every: 0.7 } },
      { name: 'Permafrost', short: 'Perma', about: 'thawed balloons stay slow', cost: 900, set: { chill: 2.5 } },
    ]],
  },
  sunflower: {
    name: 'Sunflower', template: 'Sunflower', cost: 550, fire: 'sun',
    stats: { range: 0.9, every: 4, cash: 12, bonus: 0 },
    paths: [[
      { name: 'Warm petals', short: 'Warm', about: '20 coins a bloom', cost: 300, set: { cash: 20 } },
      { name: 'Golden seeds', short: 'Golden', about: '35 coins a bloom', cost: 600, set: { cash: 35 } },
      { name: 'Sun crown', short: 'Crown', about: '70 coins a bloom', cost: 1800, set: { cash: 70 } },
    ], [
      { name: 'Early riser', short: 'Early', about: '+60 per round', cost: 250, set: { bonus: 60 } },
      { name: 'Long days', short: 'Days', about: 'blooms faster', cost: 500, set: { every: 3 } },
      { name: 'Midsummer', short: 'Summer', about: 'blooms twice as fast', cost: 1400, set: { every: 2 } },
    ]],
  },
};

// ---------- the script ----------

export const POP_DEFENCE_SOURCE = `// Garden: the whole balloon defence. Rounds of layered balloons follow the track; defenders bought
// from the shop bar pop them; every pop pays; escaping balloons cost lives. Buttons on the HUD call
// startRound, toggleSpeed, toggleAuto, upA, upB and sell on this object.
const MAPS = ${JSON.stringify(POP_MAPS.map(({ name, goal, lives, cash, pts }) => ({ name, goal, lives, cash, pts })))};
const TYPES = ${JSON.stringify(BALLOON_TYPES)};
const ROUNDS = ${JSON.stringify(POP_ROUNDS)};
const TOWERS = ${JSON.stringify(POP_TOWERS)};
const SHOP_ORDER = ${JSON.stringify(SHOP_ORDER)};
const BOX = ${JSON.stringify(MAP_BOX)};
const SHOP = ${JSON.stringify(SHOP)};
const TRACK_HALF = ${TRACK_HALF}, TOWER_R = ${TOWER_R}, BASE_SPEED = ${BASE_SPEED};
const STEP = 1 / 30;
/** A game feed's run: the first rounds of the garden, at most this many (about four minutes). */
const FEED_ROUNDS = 10;
${PROGRESS_JS}
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

// ---------- the track ----------
function buildTrack(st) {
  const pts = st.M.pts;
  st.cum = [0];
  for (let i = 1; i < pts.length; i++) st.cum.push(st.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  st.total = st.cum[st.cum.length - 1];
}
function pointAt(st, d) {
  const pts = st.M.pts, cum = st.cum;
  if (d <= 0) return [pts[0][0], pts[0][1]];
  if (d >= st.total) { const p = pts[pts.length - 1]; return [p[0], p[1]]; }
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
  const k = (d - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
  return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * k, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * k];
}
function distToTrack(st, x, y) {
  const pts = st.M.pts;
  let best = 1e9;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0], ay = pts[i - 1][1], bx = pts[i][0], by = pts[i][1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (d < best) best = d;
  }
  return best;
}
function drawTrack(st, game) {
  const pts = st.M.pts;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.12;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    const e = game.spawn("Track edge", [mx, my, -2]);
    if (e) { e.setScale(len, 1, 1); e.setRotation(0, 0, ang); }
    const f = game.spawn("Track fill", [mx, my, -1.9]);
    if (f) { f.setScale(len, 1, 1); f.setRotation(0, 0, ang); }
    if (i % 2 === 0) { game.spawn("Track edge round", [a[0], a[1], -1.99]); game.spawn("Track fill round", [a[0], a[1], -1.89]); }
  }
}

/** Track metres within reach of a point: how good a spot is. */
function coverage(st, x, y, range) {
  const pts = st.M.pts;
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p[0] < -3.9 || p[0] > 3.9 || p[1] > 7 || p[1] < -5.2) continue;
    if (Math.hypot(p[0] - x, p[1] - y) <= range) n++;
  }
  return n * 0.3;
}
function canPlace(st, x, y, ignore) {
  if (!(x >= BOX.x0 && x <= BOX.x1 && y >= BOX.y0 && y <= BOX.y1)) return false;
  if (distToTrack(st, x, y) < TRACK_HALF + TOWER_R) return false;
  for (const t of st.towers) if (t !== ignore && Math.hypot(t.x - x, t.y - y) < TOWER_R * 1.9) return false;
  return true;
}

// ---------- pools ----------
function take(st, game, tpl, at) {
  const pool = st.pools[tpl] || (st.pools[tpl] = []);
  const a = pool.pop();
  if (a) { a.setPosition(at[0], at[1], at[2]); a.show(); return a; }
  return game.spawn(tpl, at);
}
function give(st, tpl, a) {
  if (!a) return;
  a.hide();
  a.setPosition(0, 40, 0);
  (st.pools[tpl] || (st.pools[tpl] = [])).push(a);
}

// ---------- balloons ----------
function spawnBalloon(st, game, t, d) {
  const T = TYPES[t];
  const tpl = t === "blimp" ? "Airship" : "Balloon";
  const p = pointAt(st, d);
  const b = { id: ++st.ids, t, hp: T.hp, d, x: p[0], y: p[1], frozen: 0, slow: 0, chill: 0, alive: true, tpl, a: null, tint: "", wob: Math.random() * 6 };
  b.a = take(st, game, tpl, [p[0], p[1], 0.5]);
  if (b.a) { if (tpl === "Balloon") { b.a.setScale(0.5 * T.size, 0.04, 0.6 * T.size); b.a.setColor(T.color); b.tint = T.color; } else b.a.setScale(1, 1, 1); }
  st.balloons.push(b);
  return b;
}
function radiusOf(b) { return b.t === "blimp" ? 0.62 : 0.27 * TYPES[b.t].size; }
function retint(b) {
  if (!b.a || b.tpl !== "Balloon") return;
  const c = b.frozen > 0 ? "#BFEFFF" : TYPES[b.t].color;
  if (c !== b.tint) { b.tint = c; b.a.setColor(c); }
}
function noteFor(st, game, T) {
  if (st.view || st.clock - st.lastNote < 0.045) return;
  st.lastNote = st.clock;
  game.note(T.note, 0.07, { wave: "sine", volume: 0.22 });
}
function immune(st, game, b, why) {
  if (st.clock - st.lastImmune < 0.5) return;
  st.lastImmune = st.clock;
  game.popText(why, [b.x, b.y + 0.45, 3], { color: "#FFFFFF", size: 0.26, life: 0.6 });
}
/** One layer pops: money, sound, burst, and its children appear where it was. */
function pop(st, game, b) {
  const T = TYPES[b.t];
  b.alive = false;
  st.pops++;
  if (!st.view) { st.money += T.cash; st.moneyDirty = true; game.set("pops", st.pops); }
  noteFor(st, game, T);
  game.burst([b.x, b.y, 1], { color: T.color, color2: "#FFFFFF", count: b.t === "blimp" ? 50 : 7, speed: b.t === "blimp" ? 5 : 2.2, life: 0.35, size: 0.07 });
  if (b.t === "blimp") { game.shake(0.3, 0.4); game.flash("#FFFFFF", 0.15); game.sound("smash", 0.8); game.popText("Airship down!", [b.x, b.y + 0.8, 3], { color: "#FFE066", size: 0.5 }); }
  else if (b.t === "clay") { game.sound("hit", 0.4); }
  give(st, b.tpl, b.a); b.a = null;
  const kids = [];
  T.kids.forEach((k, i) => {
    const c = spawnBalloon(st, game, k, Math.max(0, b.d - i * 0.16));
    c.chill = b.chill; c.slow = b.slow;
    kids.push(c);
  });
  return kids;
}
/** Damage from one hit. Returns every balloon it touched (so a quill does not hit the children again) or null when immune. */
function damage(st, game, b, dmg, kind) {
  if (!b.alive || dmg <= 0) return [];
  const T = TYPES[b.t];
  if (kind === "sharp" && T.noSharp) { immune(st, game, b, "Clink!"); return null; }
  if (kind === "bomb" && T.noBomb) { immune(st, game, b, "Immune"); return null; }
  if (kind === "freeze" && T.noFreeze) return null;
  b.hp -= dmg;
  if (b.hp > 0) { if (b.a) b.a.flash("#FFFFFF", 0.06); return [b]; }
  const left = -b.hp;
  const kids = pop(st, game, b);
  const out = [b, ...kids];
  if (left > 0 && kids.length) { const more = damage(st, game, kids[0], left, kind); if (more) out.push(...more); }
  return out;
}
function livesIn(b) {
  let n = Math.max(0, b.hp);
  for (const k of TYPES[b.t].kids) n += TYPES[k].rbe;
  return n;
}
function escape(st, game, b) {
  b.alive = false;
  give(st, b.tpl, b.a); b.a = null;
  if (st.view || st.over) return;
  const n = livesIn(b);
  st.lives = Math.max(0, st.lives - n);
  game.set("lives", st.lives);
  game.popText("-" + n, [b.x, b.y + 0.4, 3], { color: "#FF4D4D", size: 0.45 });
  game.flash("#FF3B30", 0.15); game.sound("fail", 0.4); game.vibrate(25);
  if (n >= 10) game.shake(0.2, 0.3);
  if (st.lives <= 0) finish(st, game, false);
}
function moveBalloons(st, game, dt) {
  for (const b of st.balloons) {
    if (!b.alive) continue;
    const T = TYPES[b.t];
    let k = 1;
    if (b.frozen > 0) { b.frozen -= dt; k = b.t === "blimp" ? 0.5 : 0; if (b.frozen <= 0) { b.frozen = 0; b.slow = Math.max(b.slow, b.chill); retint(b); } }
    else if (b.slow > 0) { b.slow -= dt; k = 0.5; }
    b.d += BASE_SPEED * T.speed * k * dt;
    if (b.d >= st.total) { escape(st, game, b); continue; }
    const p = pointAt(st, b.d);
    b.wob += dt * 3;
    b.x = p[0]; b.y = p[1];
    if (b.a) {
      b.a.setPosition(p[0], p[1] + (b.frozen > 0 ? 0 : Math.sin(b.wob) * 0.05), 0.5 + b.d * 0.002);
      if (b.tpl === "Airship") { const q = pointAt(st, b.d + 0.3); b.a.setRotation(0, 0, Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI); }
    }
  }
  st.balloons = st.balloons.filter((b) => b.alive);
}

// ---------- defenders ----------
function statsOf(t) {
  const D = TOWERS[t.type], s = Object.assign({}, D.stats);
  const apply = (tier) => {
    if (tier.set) for (const k in tier.set) s[k] = tier.set[k];
    if (tier.add) for (const k in tier.add) s[k] = s[k] + tier.add[k];
    if (tier.mul) for (const k in tier.mul) s[k] = s[k] * tier.mul[k];
  };
  for (let i = 0; i < t.pa; i++) apply(D.paths[0][i]);
  for (let i = 0; i < t.pb; i++) apply(D.paths[1][i]);
  return s;
}
function place(st, game, type, x, y, free) {
  const D = TOWERS[type];
  if (!D || st.over) return null;
  if (!free && st.money < D.cost) { say(st, game, "Need $" + D.cost, x, y); game.sound("fail", 0.4); return null; }
  if (!canPlace(st, x, y)) { say(st, game, "Not there", x, y); game.sound("fail", 0.4); return null; }
  if (!free) { st.money -= D.cost; st.moneyDirty = true; }
  const t = { type, x, y, pa: 0, pb: 0, cd: 0.25, spent: free ? 0 : D.cost, a: game.spawn(D.template, [x, y, 0.3 - y * 0.01]), s: null, pops: 0 };
  t.s = statsOf(t);
  st.towers.push(t);
  if (t.a) { t.a.setScale(0.01, 0.01, 1); game.tween(t.a, { scale: 1 }, 0.3, { ease: "back" }); }
  if (!st.view) {
    game.burst([x, y, 1], { color: "#FFFFFF", color2: "#FFE066", count: 16, speed: 2.4, shape: "star", life: 0.5 });
    game.sound("place", 0.6); game.vibrate(12);
  }
  return t;
}
function say(st, game, text, x, y) { if (!st.view) game.popText(text, [x, y + 0.6, 3], { color: "#FFFFFF", size: 0.34, life: 0.9 }); }
function upgrade(st, game, t, path) {
  if (!t || st.over) return false;
  const D = TOWERS[t.type], tiers = D.paths[path], have = path ? t.pb : t.pa;
  if (have >= tiers.length) { game.sound("fail", 0.3); return false; }
  const tier = tiers[have];
  if (st.money < tier.cost) { say(st, game, "Need $" + tier.cost, t.x, t.y); game.sound("fail", 0.4); return false; }
  st.money -= tier.cost; st.moneyDirty = true; t.spent += tier.cost;
  if (path) t.pb++; else t.pa++;
  t.s = statsOf(t);
  if (t.a) { t.a.setScale(1.35, 1.35, 1); game.tween(t.a, { scale: 1 + 0.06 * (t.pa + t.pb) }, 0.35, { ease: "elastic" }); t.a.flash("#FFFFFF", 0.15); }
  game.burst([t.x, t.y, 1], { color: "#FFE066", color2: "#FFFFFF", count: 26, speed: 3, shape: "star", life: 0.6 });
  game.popText(tier.name + "!", [t.x, t.y + 0.7, 3], { color: "#FFE066", size: 0.38 });
  game.sound("combo", 0.6); game.vibrate(20);
  if (st.sel === t) selectVars(st, game);
  return true;
}
function sell(st, game, t) {
  if (!t || st.over) return 0;
  const back = Math.floor(t.spent * 0.7);
  st.money += back; st.moneyDirty = true;
  st.towers = st.towers.filter((o) => o !== t);
  if (t.a) game.tween(t.a, { scale: 0.01 }, 0.2, { ease: "in", then: () => t.a.destroy() });
  game.popText("+$" + back, [t.x, t.y + 0.5, 3], { color: "#FFE066", size: 0.42 });
  game.sound("coin", 0.6);
  if (st.sel === t) select(st, game, null);
  return back;
}

// ---------- firing ----------
function first(st, x, y, range, skip) {
  let best = null;
  for (const b of st.balloons) {
    if (!b.alive || b.y > 6.9 || b.x < -4 || b.x > 4) continue;
    if (skip && skip(b)) continue;
    if (Math.hypot(b.x - x, b.y - y) > range + radiusOf(b) * 0.5) continue;
    if (!best || b.d > best.d) best = b;
  }
  return best;
}
function shoot(st, game, t, tpl, ang, s) {
  const a = take(st, game, tpl, [t.x, t.y + 0.1, 1]);
  const rad = ang * Math.PI / 180;
  const p = { tpl, a, x: t.x, y: t.y + 0.1, vx: Math.cos(rad) * s.speed, vy: Math.sin(rad) * s.speed, life: (s.range * 1.35 + 0.4) / s.speed, dmg: s.dmg, pierce: s.pierce, kind: s.kind, hit: new Set(), pops: 0, tower: t };
  if (a) a.setRotation(0, 0, ang - 90);
  st.shots.push(p);
}
function fire(st, game, t) {
  const s = t.s, D = TOWERS[t.type];
  if (D.fire === "sun") {
    if (!st.active) { t.cd = 0.5; return; }
    t.cd = s.every;
    if (!st.view) { st.money += s.cash; st.moneyDirty = true; }
    game.popText("+$" + s.cash, [t.x, t.y + 0.55, 3], { color: "#FFE066", size: 0.34, life: 0.8 });
    game.burst([t.x, t.y + 0.1, 1], { color: "#FFD23C", color2: "#FFFFFF", count: 10, speed: 1.4, shape: "star", life: 0.5 });
    if (!st.view) game.sound("coin", 0.25);
    if (t.a) { t.a.setScale(1.15, 1.15, 1); game.tween(t.a, { scale: 1 + 0.06 * (t.pa + t.pb) }, 0.3, { ease: "back" }); }
    return;
  }
  if (D.fire === "ring") {
    const any = first(st, t.x, t.y, s.range);
    if (!any) { t.cd = 0.1; return; }
    t.cd = s.every;
    for (let i = 0; i < s.shots; i++) shoot(st, game, t, "Needle", (360 / s.shots) * i + st.spin, s);
    st.spin = (st.spin + 11) % 360;
    squash(game, t);
    return;
  }
  if (D.fire === "freeze") {
    const inRange = st.balloons.filter((b) => b.alive && b.frozen <= 0 && !TYPES[b.t].noFreeze && Math.hypot(b.x - t.x, b.y - t.y) <= s.range + radiusOf(b) * 0.5);
    const blimps = st.balloons.filter((b) => b.alive && b.t === "blimp" && b.frozen <= 0 && Math.hypot(b.x - t.x, b.y - t.y) <= s.range + 0.4);
    if (!inRange.length && !blimps.length) { t.cd = 0.1; return; }
    t.cd = s.every;
    inRange.sort((a, b) => b.d - a.d);
    for (const b of inRange.slice(0, s.hits)) {
      b.frozen = s.freeze; b.chill = s.chill; retint(b);
      if (s.dmg > 0) { const r = damage(st, game, b, s.dmg, "freeze"); if (r) { for (const k of r) if (k.alive && k !== b) { k.frozen = s.freeze; k.chill = s.chill; retint(k); } } }
    }
    for (const b of blimps) b.frozen = s.freeze;
    const ring = take(st, game, "Frost ring", [t.x, t.y, 0.25]);
    if (ring) { ring.setScale(0.3, 0.04, 0.3); game.tween(ring, { scale: [s.range * 2, 0.04, s.range * 2] }, 0.25, { ease: "out", then: () => give(st, "Frost ring", ring) }); }
    game.burst([t.x, t.y, 1], { color: "#BFEFFF", color2: "#FFFFFF", count: 20, speed: s.range * 3, shape: "square", size: 0.06, life: 0.35 });
    if (!st.view) game.sound("whoosh", 0.35);
    squash(game, t);
    return;
  }
  const target = first(st, t.x, t.y, s.range, D.fire === "bomb" ? (b) => TYPES[b.t].noBomb && st.balloons.some((o) => o.alive && !TYPES[o.t].noBomb && Math.hypot(o.x - t.x, o.y - t.y) <= s.range) : null);
  if (!target) { t.cd = 0.1; return; }
  t.cd = s.every;
  squash(game, t);
  if (D.fire === "bomb") {
    // Lob a seed where the balloon will be.
    const flight = 0.32;
    const k = target.frozen > 0 ? 0 : (target.slow > 0 ? 0.5 : 1);
    const aim = pointAt(st, Math.min(st.total, target.d + BASE_SPEED * TYPES[target.t].speed * k * flight));
    const a = take(st, game, "Seed", [t.x, t.y, 1]);
    st.bombs.push({ a, x0: t.x, y0: t.y, x: aim[0], y: aim[1], t: 0, flight, s, tower: t });
    if (!st.view) game.sound("jump", 0.25);
    return;
  }
  const ang = Math.atan2(target.y - t.y - 0.1, target.x - t.x) * 180 / Math.PI;
  for (let i = 0; i < s.shots; i++) shoot(st, game, t, "Quill", ang + (i - (s.shots - 1) / 2) * 14, s);
  if (!st.view) game.sound("click", 0.08);
}
function squash(game, t) {
  if (!t.a) return;
  const k = 1 + 0.06 * (t.pa + t.pb);
  t.a.setScale(k * 1.12, k * 0.88, 1);
  game.tween(t.a, { scale: k }, 0.18, { ease: "back" });
}
function explode(st, game, bomb) {
  const s = bomb.s;
  give(st, "Seed", bomb.a);
  const hits = st.balloons.filter((b) => b.alive && Math.hypot(b.x - bomb.x, b.y - bomb.y) <= s.radius + radiusOf(b) * 0.5).sort((a, b) => b.d - a.d).slice(0, s.hits);
  let popped = 0;
  for (const b of hits) { const r = damage(st, game, b, s.dmg, "bomb"); if (r) popped += r.filter((x) => !x.alive).length; }
  if (bomb.tower) bomb.tower.pops += popped;
  game.burst([bomb.x, bomb.y, 1], { color: "#FF9F1C", color2: "#7BD957", count: 24, speed: s.radius * 4, life: 0.4 });
  const boom = take(st, game, "Boom", [bomb.x, bomb.y, 0.9]);
  if (boom) { boom.setScale(0.3, 0.04, 0.3); game.tween(boom, { scale: [s.radius * 2, 0.04, s.radius * 2] }, 0.18, { ease: "out", then: () => give(st, "Boom", boom) }); }
  if (!st.view) { game.sound("smash", 0.35); game.shake(0.05, 0.12); }
  combo(st, game, popped, bomb.x, bomb.y);
}
function combo(st, game, n, x, y) {
  if (n < 4 || st.view) return;
  game.popText("Pop x" + n + "!", [x, y + 0.6, 3], { color: n >= 10 ? "#FFE066" : "#FFFFFF", size: Math.min(0.7, 0.3 + n * 0.03), life: 0.8 });
  if (n >= 8) game.sound("combo", 0.4);
}
function moveShots(st, game, dt) {
  for (const p of st.shots) {
    const steps = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy) * dt / 0.18));
    const h = dt / steps;
    for (let k = 0; k < steps && p.pierce > 0 && p.life > 0; k++) {
      p.x += p.vx * h; p.y += p.vy * h; p.life -= h;
      for (const b of st.balloons) {
        if (!b.alive || p.hit.has(b.id)) continue;
        if (Math.hypot(b.x - p.x, b.y - p.y) > radiusOf(b) + 0.08) continue;
        const r = damage(st, game, b, p.dmg, p.kind === "heavy" ? "heavy" : "sharp");
        p.hit.add(b.id);
        if (r) { for (const x of r) p.hit.add(x.id); const n = r.filter((x) => !x.alive).length; p.pops += n; if (p.tower) p.tower.pops += n; }
        p.pierce--;
        if (p.pierce <= 0) break;
      }
    }
    if (p.a) p.a.setPosition(p.x, p.y, 1);
    if (p.pierce <= 0 || p.life <= 0 || Math.abs(p.x) > 4.6 || p.y > 8.5 || p.y < -6) { p.done = true; give(st, p.tpl, p.a); combo(st, game, p.pops, p.x, p.y); }
  }
  st.shots = st.shots.filter((p) => !p.done);
  for (const b of st.bombs) {
    b.t += dt;
    const k = Math.min(1, b.t / b.flight);
    if (b.a) b.a.setPosition(b.x0 + (b.x - b.x0) * k, b.y0 + (b.y - b.y0) * k + Math.sin(k * Math.PI) * 0.6, 1.1);
    if (k >= 1) { b.done = true; explode(st, game, b); }
  }
  st.bombs = st.bombs.filter((b) => !b.done);
}

// ---------- rounds ----------
function startRound(st, game) {
  if (st.over || st.active) return false;
  const plan = ROUNDS[(st.round) % ROUNDS.length];
  st.round++;
  st.active = true;
  st.streams = plan.map((g) => ({ t: g.t, left: g.n, gap: g.gap, next: g.at }));
  st.roundT = 0;
  if (!st.view) {
    game.set("round", st.round);
    const has = (t) => plan.some((g) => g.t === t);
    const fresh = plan.find((g) => !st.seen[g.t]);
    for (const g of plan) st.seen[g.t] = true;
    game.popText("Round " + st.round, [0, 2, 3], { color: "#FFFFFF", size: 0.9, life: 1.2 });
    if (fresh && st.round > 1) game.wait(0.6, () => game.popText("New: " + TYPES[fresh.t].name + " balloons" + (TYPES[fresh.t].noSharp ? " (only seeds pop them)" : TYPES[fresh.t].noBomb ? " (seeds bounce off)" : TYPES[fresh.t].noFreeze ? " (frost-proof)" : ""), [0, 1.2, 3], { color: "#FFE066", size: 0.34, life: 2.2 }));
    if (has("blimp")) game.wait(1.2, () => game.popText("An airship is coming!", [0, 0.4, 3], { color: "#FF7AC8", size: 0.5, life: 2 }));
    game.sound("whistle", 0.5);
  }
  syncVars(st, game);
  return true;
}
function runStreams(st, game, dt) {
  if (!st.active) return;
  st.roundT += dt;
  for (const s of st.streams) {
    while (s.left > 0 && st.roundT >= s.next) { spawnBalloon(st, game, s.t, 0); s.left--; s.next += s.gap; }
  }
  if (st.streams.every((s) => s.left <= 0) && !st.balloons.length && !st.over) endRound(st, game);
}
function endRound(st, game) {
  st.active = false;
  if (st.view) { st.autoT = 1.5; return; }
  let bonus = 100 + 6 * st.round;
  for (const t of st.towers) if (t.type === "sunflower") bonus += t.s.bonus || 0;
  st.money += bonus; st.moneyDirty = true;
  game.popText("Round " + st.round + " clear! +$" + bonus, [0, 1.6, 3], { color: "#FFE066", size: 0.48, life: 1.4 });
  game.sound("coin", 0.6);
  if (st.round >= st.goal) { finish(st, game, true); return; }
  if (st.auto) st.autoT = 1.2;
  syncVars(st, game);
}

// ---------- selection and HUD ----------
const dots = (n) => "●".repeat(n) + "○".repeat(3 - n);
function select(st, game, t) {
  st.sel = t;
  if (st.range) {
    if (t) { st.range.setPosition(t.x, t.y, 0.2); st.range.setScale(t.s.range * 2, 0.04, t.s.range * 2); st.range.setColor("#FFFFFF"); st.range.show(); }
    else st.range.hide();
  }
  for (const c of st.cards) { if (t) c.hide(); else c.show(); }
  for (const w of [st.selTitle, st.selLine, st.selNext]) if (w) { if (t) w.show(); else w.hide(); }
  if (t) { selectVars(st, game); game.sound("select", 0.3); }
  syncVars(st, game);
}
function selectVars(st, game) {
  const t = st.sel;
  if (!t) return;
  const D = TOWERS[t.type];
  const label = (path, have) => { const tier = D.paths[path][have]; return tier ? "⬆ " + tier.short + " $" + tier.cost : (path ? "B" : "A") + " ✓ max"; };
  game.set("upA", label(0, t.pa)); game.set("upB", label(1, t.pb));
  game.set("sellLabel", "Sell $" + Math.floor(t.spent * 0.7));
  if (st.selTitle) st.selTitle.setText(D.name + "  ·  " + t.pops + " pops");
  if (st.selLine) st.selLine.setText("A " + D.paths[0][0].name.split(" ")[0] + " " + dots(t.pa) + "    B " + D.paths[1][0].name.split(" ")[0] + " " + dots(t.pb));
  const nx = (path, have) => { const tier = D.paths[path][have]; return tier ? tier.name + ": " + tier.about : "done"; };
  if (st.selNext) st.selNext.setText("Next A: " + nx(0, t.pa) + "   ·   Next B: " + nx(1, t.pb));
  if (st.range) st.range.setScale(t.s.range * 2, 0.04, t.s.range * 2);
}
function syncVars(st, game) {
  if (st.view) return;
  game.set("money", st.money); game.set("lives", st.lives);
  game.set("sel", !!st.sel);
  game.set("canStart", !st.sel && !st.active && !st.over);
  game.set("speedLabel", st.speed > 1 ? "⏩ x2" : "▶ x1");
  game.set("autoLabel", st.auto ? "Auto ✓" : "Auto ✗");
  st.moneyDirty = false;
}
function refreshCards(st) {
  st.cards.forEach((c, i) => {
    const ok = st.money >= TOWERS[SHOP_ORDER[i]].cost;
    if (c.ok !== ok) { c.ok = ok; c.setColor(ok ? "#8E5BD6" : "#4A3A62"); }
  });
}

function finish(st, game, won) {
  if (st.over) return;
  st.over = true;
  st.active = false;
  select(st, game, null);
  const n = st.levelNo, M = st.M;
  const share = st.lives / M.lives;
  const stars = won ? (share >= 0.8 ? 3 : share >= 0.4 ? 2 : 1) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const better = recordLevel(game, n, stars, st.lives, st.lives + " lives", false);
    game.set("resultTitle", stars === 3 ? "Perfect garden!" : "Garden saved!");
    game.set("resultLine1", st.lives + " of " + M.lives + " lives left");
    game.set("resultLine2", st.pops + " balloons popped" + (better ? "  ·  New best!" : ""));
    game.set("canNext", n < MAPS.length);
    game.sound("clear", 0.9); game.flash("#FFFFFF", 0.2);
    game.burst([0, 1, 2], { color: "#FF7AC8", color2: "#FFE066", count: 90, speed: 7, shape: "star" });
  } else {
    game.set("resultTitle", "Balloons got through!");
    game.set("resultLine1", "Fell on round " + st.round + " of " + st.goal);
    game.set("resultLine2", st.round >= 16 ? "Tip: only Seed Frogs pop iron balloons" : "Tip: upgrade early, spread defenders along the track");
    game.set("canNext", false);
    game.sound("over", 0.8); game.shake(0.3, 0.5);
  }
  syncVars(st, game);
  game.set("canStart", false);
  game.wait(won ? 1.0 : 0.8, () => game.showScreen("Results"));
}

// ---------- the feed's preview card: a bot plays ----------
// It places defenders where they cover the most track, then follows a plan of upgrades, then buys the
// cheapest upgrade it can pay for; rounds start by themselves (Auto).
const DEMO_PLAN = [["place", "hedgehog"], ["place", "hedgehog"], ["up", 0, 0], ["up", 1, 1], ["place", "cactus"], ["up", 0, 1], ["up", 1, 0],
  ["place", "frog"], ["up", 2, 1], ["up", 3, 0], ["place", "hedgehog"], ["up", 4, 0], ["place", "snowman"], ["up", 0, 0], ["up", 1, 1]];
function bestSpot(st, range) {
  let best = null, bestC = -1;
  for (let x = BOX.x0; x <= BOX.x1 + 1e-6; x += 0.3) for (let y = BOX.y0; y <= BOX.y1 + 1e-6; y += 0.3) {
    if (!canPlace(st, x, y)) continue;
    const c = coverage(st, x, y, range) - y * 0.01;
    if (c > bestC) { bestC = c; best = [x, y]; }
  }
  return best;
}
function demoStep(st, game, dt) {
  st.botT -= dt;
  if (st.botT > 0 || st.over) return;
  st.botT = 0.7 + game.random(0, 0.5);
  const step = DEMO_PLAN[st.botStep];
  if (step && step[0] === "place") {
    const D = TOWERS[step[1]];
    if (st.money < D.cost) return;
    const at = bestSpot(st, D.stats.range);
    if (at) place(st, game, step[1], at[0], at[1], false);
    st.botStep++;
    return;
  }
  if (step) {
    const t = st.towers[step[1]], tiers = t ? TOWERS[t.type].paths[step[2]] : [], have = t ? (step[2] ? t.pb : t.pa) : 0;
    if (t && have < tiers.length && st.money < tiers[have].cost) return;
    if (t && have < tiers.length) upgrade(st, game, t, step[2]);
    st.botStep++;
    return;
  }
  let cheap = null;
  for (const t of st.towers) for (const path of [0, 1]) {
    const tier = TOWERS[t.type].paths[path][path ? t.pb : t.pa];
    if (tier && (!cheap || tier.cost < cheap.cost)) cheap = { t, path, cost: tier.cost };
  }
  if (cheap && st.money >= cheap.cost) upgrade(st, game, cheap.t, cheap.path);
}

// ---------- input helpers ----------
function towerAt(st, w) {
  let best = null, bd = 0.5;
  for (const t of st.towers) { const d = Math.hypot(t.x - w[0], t.y - w[1]); if (d < bd) { bd = d; best = t; } }
  return best;
}
function cardAt(w) {
  if (!w || w[1] > SHOP.top || w[1] < SHOP.bottom) return -1;
  const i = Math.round(w[0] / SHOP.cardW + (SHOP_ORDER.length - 1) / 2);
  return i >= 0 && i < SHOP_ORDER.length && Math.abs(w[0] - (i - (SHOP_ORDER.length - 1) / 2) * SHOP.cardW) < SHOP.cardW / 2 ? i : -1;
}
function ghostAt(st, game, x, y) {
  const g = st.ghost;
  if (!g) return;
  const ok = canPlace(st, x, y) && st.money >= TOWERS[g.type].cost;
  g.x = x; g.y = y; g.ok = ok;
  if (g.a) { g.a.setPosition(x, y + 0.15, 1.5); g.a.show(); }
  if (st.range) { st.range.setPosition(x, y, 1.4); st.range.setScale(g.r * 2, 0.04, g.r * 2); st.range.setColor(ok ? "#9BFF9B" : "#FF6B6B"); st.range.show(); }
}
function dropGhost(st) {
  if (st.ghost && st.ghost.a) st.ghost.a.destroy();
  st.ghost = null;
  if (st.range && !st.sel) st.range.hide();
}

behaviour("Garden", {
  settings: { level: 0, view: 0 },
  start(me, game) {
    const st = this;
    st.view = Math.round(num(st.view, 0));
    let n = Math.round(num(st.level, 0)) || Math.round(num(game.get("level"), 1));
    if (!(n >= 1 && n <= MAPS.length)) n = 1;
    st.levelNo = n; st.M = MAPS[n - 1];
    st.pools = {}; st.balloons = []; st.towers = []; st.shots = []; st.bombs = []; st.streams = [];
    st.ids = 0; st.round = 0; st.active = false; st.over = false; st.money = st.view ? 99999 : st.M.cash; st.lives = st.M.lives;
    st.speed = 1; st.auto = false; st.autoT = -1; st.clock = 0; st.acc = 0; st.spin = 0; st.pops = 0; st.lastNote = -1; st.lastImmune = -1;
    st.sel = null; st.ghost = null; st.armed = null; st.press = null; st.seen = {};
    // In a game feed: a real run (the first rounds of the garden; the score is the balloons popped) or
    // the preview card (a bot plays). Rounds start by themselves there (Auto); the first one after a moment.
    st.feedRun = !st.view && game.feed.mode === "play"; st.demo = !st.view && game.feed.mode === "preview"; st.botT = 1; st.botStep = 0;
    st.goal = st.feedRun || st.demo ? Math.min(FEED_ROUNDS, st.M.goal) : st.M.goal;
    if (st.feedRun || st.demo) { st.auto = true; st.autoT = st.demo ? 3 : 8; }
    buildTrack(st);
    drawTrack(st, game);
    st.range = game.spawn("Range", [0, 40, 0.2]);
    if (st.range) { st.range.hide(); st.range.setOpacity(0.25); }
    st.cards = [];
    st.selTitle = st.view ? null : game.find("Selected name");
    st.selLine = st.view ? null : game.find("Selected paths");
    st.selNext = st.view ? null : game.find("Selected next");
    if (!st.view) {
      SHOP_ORDER.forEach((_, i) => { const c = game.find("Card " + (i + 1)); if (c) { c.ok = null; st.cards.push(c); } });
      for (const w of [st.selTitle, st.selLine, st.selNext]) if (w) w.hide();
      game.set("level", n); game.set("levelName", st.M.name); game.set("round", 0); game.set("roundsGoal", st.goal); game.set("pops", 0);
      game.set("won", false); game.set("canNext", false);
      syncVars(st, game);
      refreshCards(st);
      game.wait(0.3, () => game.popText(st.M.name, [0, 2.4, 3], { color: "#FFFFFF", size: 0.8, life: 1.4 }));
      // In a feed an upward drag is the feed's swipe: tapping a card, then the grass, places a defender.
      const hint = st.feedRun ? "Tap a defender in the shop, then the grass" : "Drag a defender from the shop onto the grass";
      if (n === 1) game.wait(1.4, () => game.popText(hint, [0, 1.2, 3], { color: "#FFE066", size: 0.3, life: 2.6 }));
    } else {
      // The title's garden defends itself, round after round.
      const spots = [[-0.6, 2.4, "hedgehog"], [0.4, -0.2, "cactus"], [0.4, -2.6, "frog"], [-1.2, 5.3, "snowman"]];
      for (const [x, y, type] of spots) { const t = place(st, game, type, x, y, true); if (t && type === "hedgehog") { t.pa = 2; t.s = statsOf(t); } }
      st.auto = true; st.autoT = 0.5;
    }
    // The HUD buttons (the preview card ignores the player's touches).
    me.startRound = () => { if (st.demo) return; if (st.sel) select(st, game, null); startRound(st, game); };
    me.toggleSpeed = () => { if (st.demo) return; st.speed = st.speed > 1 ? 1 : 2; game.sound("click", 0.4); syncVars(st, game); };
    me.toggleAuto = () => { if (st.demo) return; st.auto = !st.auto; game.sound("click", 0.4); if (st.auto && !st.active && st.round > 0) st.autoT = 0.8; syncVars(st, game); };
    me.upA = () => !st.demo && upgrade(st, game, st.sel, 0);
    me.upB = () => !st.demo && upgrade(st, game, st.sel, 1);
    me.sell = () => (st.demo ? 0 : sell(st, game, st.sel));
    me.deselect = () => { if (!st.demo) select(st, game, null); };
    st.core = {
      place: (type, x, y) => place(st, game, type, x, y, false), canPlace: (x, y) => canPlace(st, x, y), upgrade: (t, path) => upgrade(st, game, t, path),
      sell: (t) => sell(st, game, t), startRound: () => startRound(st, game), select: (t) => select(st, game, t), spawn: (t, d) => spawnBalloon(st, game, t, d || 0),
      damage: (b, dmg, kind) => damage(st, game, b, dmg, kind), coverage: (x, y, r) => coverage(st, x, y, r), pointAt: (d) => pointAt(st, d), statsOf: (t) => statsOf(t),
    };
  },
  update(me, game, dt) {
    const st = this;
    // Fixed steps (x2 speed runs twice as many) so quills never skip a balloon.
    st.acc += Math.min(dt, 0.1) * st.speed;
    while (st.acc >= STEP) {
      st.acc -= STEP;
      const h = STEP;
      st.clock += h;
      if (st.autoT > 0) { st.autoT -= h; if (st.autoT <= 0) { st.autoT = -1; if (st.auto && !st.over) startRound(st, game); } }
      if (st.demo) demoStep(st, game, h);
      runStreams(st, game, h);
      moveBalloons(st, game, h);
      if (!st.over) for (const t of st.towers) { t.cd -= h; if (t.cd <= 0) { const before = st.pops; fire(st, game, t); if (TOWERS[t.type].fire !== "bomb") t.pops += st.pops - before; } }
      moveShots(st, game, h);
      if (st.view && st.round >= 8 && !st.active) st.round = 0;
    }
    if (st.view) return;
    if (st.moneyDirty) { syncVars(st, game); if (st.sel) selectVars(st, game); }
    refreshCards(st);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.view || st.demo || st.over || !p || !p.world) return;
      const w = p.world, ci = cardAt(w);
      if (ci >= 0 && !st.sel) {
        const type = SHOP_ORDER[ci];
        dropGhost(st);
        st.ghost = { type, a: game.spawn(TOWERS[type].template, [w[0], w[1], 1.5]), r: TOWERS[type].stats.range, fromShop: true, moved: false, x: w[0], y: w[1], ok: false };
        if (st.ghost.a) { st.ghost.a.setOpacity(0.8); st.ghost.a.hide(); }
        st.armed = null;
        game.sound("pop", 0.3);
        return;
      }
      if (w[1] < SHOP.top) { if (st.sel) select(st, game, null); return; }
      if (st.armed) {
        const type = st.armed;
        st.ghost = { type, a: game.spawn(TOWERS[type].template, [w[0], w[1], 1.5]), r: TOWERS[type].stats.range, fromShop: false, moved: true, x: w[0], y: w[1], ok: false };
        if (st.ghost.a) st.ghost.a.setOpacity(0.8);
        ghostAt(st, game, w[0], w[1]);
        return;
      }
      const t = towerAt(st, w);
      if (t) { select(st, game, st.sel === t ? null : t); return; }
      if (st.sel) select(st, game, null);
    },
    pointerMove(me, game, p) {
      const st = this, g = st.ghost;
      if (!g || !p || !p.world) return;
      if (g.fromShop && cardAt(p.world) >= 0 && !g.moved) return;
      g.moved = true;
      ghostAt(st, game, p.world[0], p.world[1] + (g.fromShop ? 0.5 : 0));
    },
    pointerUp(me, game, p) {
      const st = this, g = st.ghost;
      if (!g) return;
      // A cancelled release is a vertical swipe the feed took (to the next game): nothing is placed.
      if (p && p.cancelled) { dropGhost(st); st.armed = null; return; }
      if (g.fromShop && !g.moved) {
        // A tap on a card: arm it, the next tap on the grass places it.
        dropGhost(st);
        st.armed = g.type;
        const D = TOWERS[g.type];
        game.popText(D.name + " $" + D.cost + ": tap the grass", [0, SHOP.top + 0.6, 3], { color: "#FFFFFF", size: 0.32, life: 1.4 });
        return;
      }
      const type = g.type, x = g.x, y = g.y;
      dropGhost(st);
      st.armed = null;
      place(st, game, type, x, y, false);
      syncVars(st, game);
    },
  },
});
`;

// ---------- art ----------

const C = { grass: '#8BD36B', grassDark: '#78C25A', edge: '#D7B26E', fill: '#F5DEA3', panel: '#5B3A86', card: '#8E5BD6', cardEdge: '#FFD23C', bg: '#8BD36B' };
const POST: PostSettings = { enabled: true, bloom: 0.15, bloomThreshold: 0.85, vignette: 0.25, saturation: 1.12, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE066', dim: '#F2E8FF', panel: 'rgba(52,30,82,0.9)', gold: '#FFD23C' };

type Frog = ReturnType<typeof packImage>;

/** A defender drawn from shapes, centred on its feet area (about 0.8 m tall); `root` is a group the parts hang under. */
function towerArt(kind: string, name: string, pos: Vec3, frog: Frog, parent?: string, scale = 1): SceneObject[] {
  const root = newObject('group', name, pos);
  root.scale = [scale, scale, scale];
  if (parent) root.parent = parent;
  const P = { parent: root.id };
  const d = (n: string, at: Vec3, size: number, color: string) => disc(`${name} ${n}`, at, size, color, P);
  const q = (n: string, at: Vec3, w: number, h: number, color: string, rot = 0) => quad(`${name} ${n}`, at, w, h, color, { parent: root.id, rot });
  const out: SceneObject[] = [root];
  if (kind === 'hedgehog') {
    for (let i = 0; i < 7; i++) {
      const a = -75 + i * 25, r = (a * Math.PI) / 180;
      out.push(q(`spike ${i + 1}`, [Math.sin(r) * 0.34, 0.04 + Math.cos(r) * 0.34, -0.02], 0.13, 0.3, '#4A2E14', -a));
    }
    out.push(d('back', [0, 0.04, 0], 0.74, '#6B4423'), d('face', [0, -0.1, 0.03], 0.5, '#EBCB9E'),
      d('eye L', [-0.1, -0.03, 0.06], 0.08, '#241A12'), d('eye R', [0.1, -0.03, 0.06], 0.08, '#241A12'),
      d('nose', [0, -0.17, 0.06], 0.1, '#241A12'), d('cheek L', [-0.17, -0.15, 0.05], 0.08, '#FF9AA2'), d('cheek R', [0.17, -0.15, 0.05], 0.08, '#FF9AA2'),
      d('paw L', [-0.2, -0.33, 0.04], 0.14, '#6B4423'), d('paw R', [0.2, -0.33, 0.04], 0.14, '#6B4423'));
  } else if (kind === 'cactus') {
    out.push(q('body', [0, 0.08, 0], 0.3, 0.6, '#3FA34D'), d('top', [0, 0.38, 0], 0.3, '#3FA34D'),
      q('arm L', [-0.24, 0.16, 0], 0.13, 0.3, '#3FA34D'), d('arm L top', [-0.24, 0.31, 0], 0.13, '#3FA34D'), q('arm L joint', [-0.16, 0.03, 0], 0.18, 0.12, '#3FA34D'),
      q('arm R', [0.24, 0.24, 0], 0.13, 0.26, '#3FA34D'), d('arm R top', [0.24, 0.37, 0], 0.13, '#3FA34D'), q('arm R joint', [0.16, 0.12, 0], 0.18, 0.12, '#3FA34D'),
      q('stripe', [0, 0.1, 0.01], 0.05, 0.55, '#2E8A3C'), d('flower', [0, 0.53, 0.02], 0.17, '#FF6FAE'), d('flower heart', [0, 0.53, 0.03], 0.07, '#FFE066'),
      q('pot', [0, -0.3, 0.02], 0.48, 0.26, '#C8643B'), q('pot rim', [0, -0.17, 0.03], 0.56, 0.09, '#A94F2C'));
    for (let i = 0; i < 4; i++) out.push(d(`spine ${i + 1}`, [i % 2 ? 0.08 : -0.08, -0.05 + i * 0.12, 0.02], 0.04, '#E8F5D0'));
  } else if (kind === 'frog') {
    out.push(d('pad', [0, -0.22, -0.02], 0.72, '#4FAE5A'));
    out.push(fitPicture(`${name} body`, frog, [0, 0.02, 0.02], 0.74, P));
  } else if (kind === 'snowman') {
    out.push(d('base', [0, -0.18, 0], 0.58, '#F4F8FF'), d('head', [0, 0.22, 0.01], 0.4, '#FFFFFF'),
      q('scarf', [0, 0.03, 0.03], 0.42, 0.09, '#E8414F'), q('scarf end', [0.13, -0.06, 0.03], 0.09, 0.16, '#E8414F'),
      q('hat brim', [0, 0.41, 0.03], 0.42, 0.06, '#2D2A3E'), q('hat', [0, 0.53, 0.03], 0.26, 0.22, '#2D2A3E'), q('hat band', [0, 0.46, 0.04], 0.26, 0.05, '#5DD6E8'),
      d('eye L', [-0.07, 0.25, 0.04], 0.05, '#2D2A3E'), d('eye R', [0.07, 0.25, 0.04], 0.05, '#2D2A3E'), q('nose', [0.09, 0.19, 0.04], 0.16, 0.05, '#FF8A2A'),
      d('button 1', [0, -0.1, 0.03], 0.06, '#2D2A3E'), d('button 2', [0, -0.25, 0.03], 0.06, '#2D2A3E'));
  } else {
    out.push(q('stem', [0, -0.2, -0.02], 0.08, 0.46, '#3A9A3A'), q('leaf L', [-0.12, -0.25, -0.01], 0.2, 0.09, '#4FBF4F', 25), q('leaf R', [0.12, -0.32, -0.01], 0.2, 0.09, '#4FBF4F', -25));
    for (let i = 0; i < 10; i++) { const a = (i * 36 * Math.PI) / 180; out.push(d(`petal ${i + 1}`, [Math.cos(a) * 0.24, 0.14 + Math.sin(a) * 0.24, 0], 0.2, '#FFD23C')); }
    out.push(d('centre', [0, 0.14, 0.02], 0.32, '#7A4A1E'), d('eye L', [-0.06, 0.17, 0.04], 0.05, '#2A1A0A'), d('eye R', [0.06, 0.17, 0.04], 0.05, '#2A1A0A'),
      q('smile', [0, 0.08, 0.04], 0.1, 0.025, '#2A1A0A'));
  }
  return out;
}

/**
 * A balloon: an oval body the script tints (the root: a disc turned to face the camera), a shine, a
 * knot and a string. The children live in the body's turned and squashed frame, so a world offset
 * (x, y, z) is written as (x / 0.5, z / 0.04, -y / 0.6) and their sizes are divided the same way.
 */
const BW = 0.5, BH = 0.6, BT = 0.04;
function balloonArt(name: string, pos: Vec3, color: string, scale = 1): SceneObject[] {
  const body = disc(name, pos, 1, color);
  body.scale = [BW * scale, BT, BH * scale];
  const local = (x: number, y: number, z: number): Vec3 => [x / BW, z / BT, -y / BH];
  const part = (n: string, at: Vec3, w: number, h: number, c: string, opacity?: number) => {
    const o = disc(`${name} ${n}`, local(at[0], at[1], at[2]), 1, c, { parent: body.id, ...(opacity !== undefined ? { opacity } : {}) });
    o.rotation = [0, 0, 0];
    o.scale = [w / BW, 1, h / BH];
    return o;
  };
  const shine = part('shine', [-0.1, 0.12, 0.03], 0.11, 0.17, '#FFFFFF', 0.7);
  const knot = part('knot', [0, -0.31, 0.01], 0.09, 0.07, '#3A2A4A');
  const string = quad(`${name} string`, local(0, -0.5, -0.01), 0.025, 0.34, '#5A4A6A');
  string.parent = body.id;
  // A quad stands in the screen plane: turn it back out of the body's frame and undo its squash.
  string.rotation = [-90, 0, 0];
  string.scale = [1 / BW, 1 / BH, 1];
  return [body, shine, knot, string];
}

function airshipArt(name: string, pos: Vec3): SceneObject[] {
  const root = newObject('group', name, pos);
  const P = { parent: root.id };
  const body = disc(`${name} body`, [0, 0, 0], 1, '#5DD6E8', P);
  body.scale = [1.5, 0.04, 0.74];
  const stripe = quad(`${name} stripe`, [0, 0, 0.04], 1.1, 0.16, '#FF7AC8', P);
  const shine = disc(`${name} shine`, [-0.3, 0.18, 0.05], 1, '#FFFFFF', { ...P, opacity: 0.6 });
  shine.scale = [0.6, 0.04, 0.12];
  const fin1 = quad(`${name} fin top`, [-0.68, 0.3, -0.02], 0.3, 0.26, '#3AA9C0', { parent: root.id, rot: -20 });
  const fin2 = quad(`${name} fin bottom`, [-0.68, -0.3, -0.02], 0.3, 0.26, '#3AA9C0', { parent: root.id, rot: 20 });
  const cabin = quad(`${name} cabin`, [0.05, -0.42, -0.01], 0.4, 0.14, '#2D2A3E', P);
  return [root, body, stripe, shine, fin1, fin2, cabin];
}

/** The meadow: grass, darker patches and flowers (decoration). */
function meadow(seed: number): SceneObject[] {
  const out: SceneObject[] = [quad('Grass', [0, 0, -3], 9, 18, C.grass, { ignoreTaps: true, about: 'The meadow under everything.' })];
  let s = seed;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 14; i++) {
    const p = disc(`Grass patch ${i + 1}`, [-3.6 + rnd() * 7.2, -5 + rnd() * 12.4, -2.95], 0.9 + rnd() * 1.1, C.grassDark, { batch: true, ignoreTaps: true });
    p.scale = [p.scale[0] * 1.4, p.scale[1], p.scale[2]];
    out.push(p);
  }
  const petals = ['#FFFFFF', '#FFE066', '#FF9AC8'];
  for (let i = 0; i < 26; i++) out.push(disc(`Flower ${i + 1}`, [-3.7 + rnd() * 7.4, -4.8 + rnd() * 12, -2.9], 0.1 + rnd() * 0.06, petals[i % 3], { batch: true, ignoreTaps: true }));
  return out;
}

function gardenController(script: { id: string; name: string }, view: number): SceneObject {
  const ctrl = newObject('group', 'Garden', [0, 0, 0]);
  ctrl.about = view ? 'Runs the title\'s garden, which defends itself.' : 'Runs the defence: the Garden script. The HUD buttons call its startRound, toggleSpeed, toggleAuto, upA, upB and sell.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: view ? 1 : 0, view })];
  return ctrl;
}

/** Templates the script copies: track pieces, defenders, balloons, shots, effects. */
function templates(frog: Frog): SceneObject[] {
  const tpl = <T extends SceneObject>(o: T, about: string) => { const t = template(o, about); t.ignoreTaps = true; return t; };
  const out: SceneObject[] = [
    tpl(quad('Track edge', [0, 0, 0], 1, TRACK_HALF * 2 + 0.16, C.edge, { batch: true }), 'Template: the darker rim of a stretch of track.'),
    tpl(quad('Track fill', [0, 0, 0], 1, TRACK_HALF * 2, C.fill, { batch: true }), 'Template: the sand of a stretch of track.'),
    tpl(disc('Track edge round', [0, 0, 0], TRACK_HALF * 2 + 0.16, C.edge, { batch: true }), 'Template: a round piece of track rim at the bends.'),
    tpl(disc('Track fill round', [0, 0, 0], TRACK_HALF * 2, C.fill, { batch: true }), 'Template: a round piece of track sand at the bends.'),
    tpl(disc('Range', [0, 0, 0], 1, '#FFFFFF', { opacity: 0.25 }), 'Template: the reach circle of the chosen or dragged defender.'),
    tpl(disc('Frost ring', [0, 0, 0], 1, '#BFEFFF', { opacity: 0.35 }), 'Template: the cold wave of a Frosty.'),
    tpl(disc('Boom', [0, 0, 0], 1, '#FFB347', { opacity: 0.45 }), 'Template: the blast of a seed bomb.'),
    tpl(quad('Quill', [0, 0, 0], 0.07, 0.34, '#5A3A1E'), 'Template: a quill thrown by a Quill Hog.'),
    tpl(quad('Needle', [0, 0, 0], 0.05, 0.26, '#2E8A3C'), 'Template: a needle from a Needle Cactus.'),
  ];
  const seed = tpl(disc('Seed', [0, 0, 0], 0.24, '#3B2A1A'), 'Template: a seed bomb lobbed by a Seed Frog.');
  out.push(seed, disc('Seed leaf', [0.08, 0.1, 0.02], 0.1, '#7BD957', { parent: seed.id }));
  for (const kind of SHOP_ORDER) {
    const parts = towerArt(kind, POP_TOWERS[kind].template, [0, 0, 0], frog);
    tpl(parts[0], `Template: a ${POP_TOWERS[kind].name} defender (the shop and the script copy it).`);
    out.push(...parts);
  }
  const balloon = balloonArt('Balloon', [0, 0, 0], '#FF4B5C');
  tpl(balloon[0], 'Template: a balloon; the script tints it by its layer (red, blue, green, yellow, pink, ink, snow, iron, clay).');
  out.push(...balloon);
  const ship = airshipArt('Airship', [0, 0, 0]);
  tpl(ship[0], 'Template: the airship boss (160 hits, splits into four clay balloons).');
  out.push(...ship);
  return out;
}

/** The shop bar under the field: a card per defender with its picture and price. */
function shopBar(frog: Frog): SceneObject[] {
  const out: SceneObject[] = [
    quad('Shop panel', [0, SHOP.y, 1.8], 8.2, SHOP.top - SHOP.bottom + 0.2, C.panel, { about: 'The shop bar: drag a defender from it onto the grass.' }),
    quad('Shop rim', [0, SHOP.top + 0.08, 1.82], 8.2, 0.08, C.cardEdge, { ignoreTaps: true }),
  ];
  SHOP_ORDER.forEach((kind, i) => {
    const x = (i - (SHOP_ORDER.length - 1) / 2) * SHOP.cardW;
    const D = POP_TOWERS[kind];
    const card = quad(`Card ${i + 1}`, [x, SHOP.y, 1.9], SHOP.cardW - 0.14, SHOP.cardH - 0.12, C.card, { about: `Shop card: ${D.name}, $${D.cost}. Drag it onto the grass (or tap it, then tap the grass).` });
    out.push(card, quad(`Card ${i + 1} rim`, [0, 0, -0.02], SHOP.cardW - 0.04, SHOP.cardH - 0.02, C.cardEdge, { parent: card.id, ignoreTaps: true }));
    out.push(...towerArt(kind, `Card ${i + 1} icon`, [0, 0.12, 0.05], frog, card.id, 0.85));
    out.push(words(`Card ${i + 1} price`, `$${D.cost}`, [0, -0.6, 0.1], 0.26, '#FFE066', card.id));
  });
  const name = words('Selected name', '', [0, SHOP.y + 0.45, 2.1], 0.36, '#FFFFFF');
  const paths = words('Selected paths', '', [0, SHOP.y - 0.05, 2.1], 0.24, '#FFE066');
  const next = words('Selected next', '', [0, SHOP.y - 0.5, 2.1], 0.17, '#F2E8FF');
  name.about = 'The chosen defender\'s name (shown instead of the shop cards while one is chosen).';
  out.push(name, paths, next);
  return out;
}

export function popDefenceProject(): Project {
  const p = newProject('Pop Defence', '2d');
  p.example = 'popdefence';
  p.settings.ui = { theme: 'candy', primary: '#FF5C8A', accent: '#FFE066', text: '#FFFFFF', panel: 'rgba(52,30,82,0.92)', radius: 18 };
  const frog = packImage('pet-frog');
  const lockArt = packArt('lock');
  p.assets = [frog.asset, lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('money', 0), newVariable('lives', 0), newVariable('round', 0), newVariable('roundsGoal', 0), newVariable('pops', 0),
    newVariable('sel', false), newVariable('canStart', true), newVariable('speedLabel', '▶ x1'), newVariable('autoLabel', 'Auto ✗'),
    newVariable('upA', ''), newVariable('upB', ''), newVariable('sellLabel', ''),
  ];

  const script = newScript('Garden', 'developer', POP_DEFENCE_SOURCE);
  script.steps = [
    'Draw the level\'s track from the Track templates; balloons follow it from one edge of the screen to the other.',
    'Start round sends the round\'s balloons in streams; popping a layer pays $1 and shows the next colour (red ← blue ← green ← yellow ← pink; ink and snow hold two pinks, iron two inks, clay takes 10 hits, an airship 160 and holds four clays).',
    'Drag a defender from the shop bar onto the grass (not on the track or another defender): Quill Hog quills pierce, Needle Cactus fires a ring, Seed Frog bombs splash and are the only thing that pops iron (ink shrugs them off), Frosty freezes balloons around it (snow cannot freeze), Sunflower earns coins in a round.',
    'Tap a defender: upgrade path A or B (three steps each) or sell it for 70% back. x2 speeds the game up; Auto starts the next round by itself.',
    'A balloon that gets through costs a life per layer left on it. Survive every round of the garden to win: stars by lives left, saved per level.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: POP_MAPS.length, step: 1 },
    { key: 'view', label: 'Title showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
  ];
  script.notes = ['Needs code: layered balloons, pierce, splash, freezing, the shop drag and two upgrade paths are beyond rules.'];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: POP_MAPS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const call = (method: string) => [act('playSound', { preset: 'click', volume: 0.4 }), act('callScript', { target: 'Garden', method })];
  const hud = newScreen('Garden HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '❤ {lives}', anchor: 'top', align: 'left', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '💰 {money}', anchor: 'top', align: 'left', size: 'normal', color: '#FFE066' }),
    el({ type: 'text', text: 'Round {round}/{roundsGoal}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'center', size: 'small', color: '#F2E8FF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '{speedLabel}', anchor: 'bottom', align: 'left', style: 'ghost', showWhen: { name: 'sel', op: 'eq', value: false }, actions: call('toggleSpeed') }),
    el({ type: 'button', text: '{upA}', anchor: 'bottom', align: 'left', color: '#3FC380', showWhen: { name: 'sel', op: 'eq', value: true }, actions: call('upA') }),
    el({ type: 'button', text: '▶ Start', anchor: 'bottom', align: 'center', size: 'big', showWhen: { name: 'canStart', op: 'eq', value: true }, actions: call('startRound') }),
    el({ type: 'button', text: '{sellLabel}', anchor: 'bottom', align: 'center', color: '#FF7A59', showWhen: { name: 'sel', op: 'eq', value: true }, actions: call('sell') }),
    el({ type: 'button', text: '{autoLabel}', anchor: 'bottom', align: 'right', style: 'ghost', showWhen: { name: 'sel', op: 'eq', value: false }, actions: call('toggleAuto') }),
    el({ type: 'button', text: '{upB}', anchor: 'bottom', align: 'right', color: '#3D8BFF', showWhen: { name: 'sel', op: 'eq', value: true }, actions: call('upB') }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName} · round {round}', anchor: 'center', color: '#FFE066' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Pop Defence', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'POP DEFENCE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Guard the garden from a balloon flood', anchor: 'top', color: '#FFE066' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFE066' }),
    el({ type: 'text', text: 'Drag hedgehogs, cacti, frogs and snowmen onto the grass', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Every pop pays: tap a defender to upgrade it', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Iron balloons only fall to Seed Frog bombs', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The garden: the Garden script draws the track of the chosen level, sends the balloons and runs the defenders. The shop bar sits under the field.';
  play.hud = [hud.id];
  play.objects.push(...meadow(7), ...shopBar(frog), ...templates(frog), gardenController(script, 0));
  play.rules = [
    saveProgressRule(),
    rule('Low on lives', 'level', [when('varCompare', { name: 'lives', op: 'lte', value: 20 }), when('varCompare', { name: 'lives', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.45, seconds: 0.8 })], 'Twenty lives or fewer: the edges of the screen darken.'),
  ];

  // ---- levels ----
  const tiles = levelTiles(POP_MAPS.map((_, i) => String(i + 1)), {
    w: 1.95, h: 2.1, gap: 0.3, cols: 3, center: [0, -0.4], edge: '#FFE066', label: '#FFFFFF', stars: '#FFE27A', info: '#F2E8FF',
    labelSize: 0.72, starsSize: 0.36, infoSize: 0.24, labelY: 0.42, starsY: -0.5, infoY: -0.8,
    sub: { color: '#FFF4C2', size: 0.2, y: -0.08 },
  }, lockArt.id, POP_MAPS.map((m) => m.name));
  const decor: SceneObject[] = [];
  const colors = ['#FF4B5C', '#3D8BFF', '#3FCF6E', '#FFD23C', '#FF7AC8'];
  colors.forEach((c, i) => {
    const b = balloonArt(`Levels balloon ${i + 1}`, [-2.6 + i * 1.3, 5.2 + (i % 2) * 0.4, -0.5], c, 1.4);
    b[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.18, speed: 0.6 + i * 0.13 })];
    b.forEach((o) => { o.ignoreTaps = true; });
    decor.push(...b);
  });
  const levels = levelsScene(C.bg, ORTHO, POST, tiles, picker, { count: POP_MAPS.length, playScene: 'Play', tileColor: '#FF5C8A', doneColor: '#8E5BD6', lockedColor: '#5E7F52', perfectColor: '#E0A100' }, levelsHudScreen.id, [...meadow(3), ...decor]);

  // ---- menu: a garden that defends itself ----
  const menu: Scene = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: the first garden plays itself behind the title.';
  menu.hud = [menuScreen.id];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: POP_MAPS.length, playScene: 'Play' })];
  menu.objects.push(...meadow(7), ...templates(frog), gardenController(script, 1), counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
