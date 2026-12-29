/**
 * Kingdom Guard: a 2D tower defence in portrait. Slime raiders and bats march down a winding dirt
 * road towards the castle gate at the bottom of the map. Tap an empty build spot and pick a tower
 * from the little ring of buttons around it: Archers (fast arrows, hit fliers), a Bombard (slow
 * cannon balls that splash on the ground), a Wizard tower (magic bolts that ignore armour) or a
 * Guard post (three guards who step onto the road, block raiders and fight them). Tap a tower to
 * upgrade it (three levels, each drawn bigger and grander) or sell it for part of its price.
 *
 * Raiders: bog slimes, quick dashlings, iron slimes in armour (arrows and cannon balls glance off,
 * magic does not), night bats that fly over the guards and out of the cannons' reach, and the slime
 * king on late waves. Every raider pays gold; each one that reaches the gate costs lives (20).
 * The war flag at the road's entrance counts down to the next wave: tap it to call the wave early
 * for bonus gold. Three stars with 18 lives or more, two with 10. Eight maps, each with its own road,
 * build spots and waves, a level select with saved stars, a ×2 speed button, pause and results.
 *
 * The maps are data: roads are hand drawn; build spots are picked next to the road where a tower
 * covers the most of it (kept off the road and apart from each other); trees, rocks and bushes are
 * scattered by a seeded generator; waves are generated per level and ramp up. One developer script
 * ("Kingdom") draws the map from hidden templates and runs the battle; the screens and a few rules do
 * the rest.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Asset, PostSettings, Project, Scene, SceneObject, SpriteClip, Vec3 } from '../../core/schema';
import { PACK_ANIMS, PACK_IMAGES, packAnimAsset, packImageAsset } from '../../library/pack';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, pauseScreen, progressVariables, quad, resultsScreen,
  rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { disc, makeRng, startScreen } from '../merge/common';

// ---------- the maps ----------

type P2 = [number, number];
/** The camera shows x -3.7..3.7 and y -8..8; the HUD covers the top and bottom rows. */
export const VIEW = { halfW: 3.7, top: 6.9, bottom: -6.8 };
/** Where every road ends: the castle gate. */
export const GATE: P2 = [0, -5.7];
export const ROAD_W = 0.8;
export const LIVES = 20;

export type KindId = 'grunt' | 'fast' | 'armoured' | 'flyer' | 'boss';
export type TowerId = 'archer' | 'cannon' | 'mage' | 'barracks';

export interface KgKind { name: string; tpl: string; hp: number; speed: number; armour: number; gold: number; lives: number; attack: number; fly: boolean; scale: number; tint: string; extra: string }
export const KINDS: Record<KindId, KgKind> = {
  grunt: { name: 'Bog slime', tpl: 'Slime', hp: 26, speed: 0.8, armour: 0, gold: 6, lives: 1, attack: 3, fly: false, scale: 1, tint: '#FFFFFF', extra: '' },
  fast: { name: 'Dashling', tpl: 'Slime', hp: 15, speed: 1.55, armour: 0, gold: 5, lives: 1, attack: 2, fly: false, scale: 0.78, tint: '#FFB347', extra: '' },
  armoured: { name: 'Iron slime', tpl: 'Slime', hp: 46, speed: 0.62, armour: 0.6, gold: 10, lives: 2, attack: 5, fly: false, scale: 1.12, tint: '#9FB6CC', extra: 'Shield badge' },
  flyer: { name: 'Night bat', tpl: 'Bat', hp: 22, speed: 1.05, armour: 0, gold: 7, lives: 1, attack: 0, fly: true, scale: 1, tint: '#FFFFFF', extra: '' },
  boss: { name: 'Slime king', tpl: 'Slime', hp: 520, speed: 0.42, armour: 0.3, gold: 80, lives: 5, attack: 14, fly: false, scale: 2.0, tint: '#C38BFF', extra: 'Crown star' },
};

/** cost[0] builds, cost[1] and cost[2] upgrade to level 2 and 3. */
export interface KgTower { name: string; label: string; cost: [number, number, number]; dmg: [number, number, number]; every: [number, number, number]; range: [number, number, number]; magic: boolean; air: boolean; splash: number; soldierHp?: [number, number, number] }
export const TOWERS: Record<TowerId, KgTower> = {
  archer: { name: 'Archer tower', label: 'Archers', cost: [70, 60, 90], dmg: [6, 10, 16], every: [0.8, 0.7, 0.6], range: [2.5, 2.7, 3.0], magic: false, air: true, splash: 0 },
  cannon: { name: 'Bombard', label: 'Bombard', cost: [110, 100, 150], dmg: [16, 28, 44], every: [2.4, 2.2, 2.0], range: [2.3, 2.45, 2.65], magic: false, air: false, splash: 0.85 },
  mage: { name: 'Wizard tower', label: 'Wizard', cost: [100, 90, 140], dmg: [13, 22, 36], every: [1.5, 1.4, 1.3], range: [2.4, 2.55, 2.75], magic: true, air: true, splash: 0 },
  barracks: { name: 'Guard post', label: 'Guards', cost: [80, 70, 110], dmg: [3, 5, 8], every: [0.9, 0.85, 0.8], range: [1.4, 1.5, 1.6], magic: false, air: false, splash: 0, soldierHp: [30, 50, 80] },
};
export const TOWER_IDS: TowerId[] = ['archer', 'cannon', 'mage', 'barracks'];
export const SELL_BACK = 0.6;
export const FIRST_WAIT = 25;
export const BETWEEN_WAVES = 14;
export const EARLY_RATE = 1.5;

export type WaveGroup = [KindId, number, number];
export interface KgLevel {
  name: string; path: P2[]; spots: P2[]; decor: Array<[string, number, number, number]>; tufts: P2[];
  waves: WaveGroup[][]; gold: number; hpMul: number;
}

interface MapSpec { name: string; path: P2[]; spots: number; seed: number; waves: number; gold: number }
const MAPS: MapSpec[] = [
  { name: 'Meadow Road', seed: 11, spots: 8, waves: 6, gold: 260, path: [[0, 8.8], [0, 5.2], [-2.5, 5.2], [-2.5, 1.6], [2.5, 1.6], [2.5, -2.2], [0, -2.2], [0, -5.7]] },
  { name: 'Mill Bend', seed: 23, spots: 8, waves: 7, gold: 270, path: [[-2.6, 8.8], [-2.6, 3.6], [0.6, 3.6], [0.6, 0.2], [2.6, 0.2], [2.6, -3.4], [0, -3.4], [0, -5.7]] },
  { name: 'Old Bridge', seed: 37, spots: 9, waves: 8, gold: 290, path: [[2.6, 8.8], [2.6, 4.8], [-0.4, 4.8], [-0.4, 2.2], [-2.6, 2.2], [-2.6, -1.4], [1.2, -1.4], [1.2, -3.8], [0, -3.8], [0, -5.7]] },
  { name: 'Pinewood', seed: 41, spots: 9, waves: 8, gold: 300, path: [[-2.4, 8.8], [-2.4, 5.4], [2.4, 3.4], [-2.4, 0.4], [2.4, -2.4], [0, -3.8], [0, -5.7]] },
  { name: 'Twin Hills', seed: 53, spots: 10, waves: 9, gold: 320, path: [[0, 8.8], [0, 6.0], [2.6, 6.0], [2.6, 2.6], [-2.6, 2.6], [-2.6, -0.8], [2.6, -0.8], [2.6, -3.8], [0, -3.8], [0, -5.7]] },
  { name: 'Marsh Way', seed: 67, spots: 8, waves: 9, gold: 380, path: [[2.6, 8.8], [2.6, 3.0], [-2.0, 3.0], [-2.0, -1.8], [0, -1.8], [0, -5.7]] },
  { name: 'Frost Pass', seed: 71, spots: 10, waves: 10, gold: 350, path: [[-1.2, 8.8], [-1.2, 5.6], [2.6, 5.6], [2.6, 3.0], [-2.6, 1.0], [-2.6, -1.6], [2.0, -1.6], [2.0, -3.9], [0, -3.9], [0, -5.7]] },
  { name: 'Last Gate', seed: 89, spots: 11, waves: 12, gold: 460, path: [[2.6, 8.8], [2.6, 6.0], [-2.6, 6.0], [-2.6, 3.4], [1.0, 3.4], [1.0, 0.8], [-2.6, 0.8], [-2.6, -2.4], [2.6, -2.4], [2.6, -4.0], [0, -4.0], [0, -5.7]] },
];

/** Shortest distance from a point to the road (its centre line). */
export function roadDistance(path: P2[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i], [bx, by] = path[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}

/** Points every `step` metres along the road (the visible part). */
function roadSamples(path: P2[], step = 0.1): P2[] {
  const out: P2[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i], [bx, by] = path[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n; if (y < VIEW.top) out.push([x, y]); }
  }
  return out;
}

/** Inside the castle's walls at the bottom (no towers or trees there). */
const inCastle = (x: number, y: number) => y < -4.7 && Math.abs(x) < 2.7;

/** Build spots next to the road, where a tower covers the most of it; off the road and apart. */
export function pickSpots(path: P2[], count: number): P2[] {
  const samples = roadSamples(path);
  const cands: Array<{ x: number; y: number; score: number }> = [];
  for (let x = -3.1; x <= 3.1001; x += 0.2) for (let y = -4.9; y <= 6.0001; y += 0.2) {
    const d = roadDistance(path, x, y);
    if (d < 1.0 || d > 1.5 || inCastle(x, y)) continue;
    let score = 0;
    for (const [sx, sy] of samples) if (Math.hypot(sx - x, sy - y) < 2.4) score++;
    cands.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, score });
  }
  cands.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
  const out: P2[] = [];
  for (const c of cands) {
    if (out.length >= count) break;
    if (out.every(([x, y]) => Math.hypot(x - c.x, y - c.y) >= 1.3)) out.push([c.x, c.y]);
  }
  return out;
}

/** Trees, bushes and rocks off the road and the spots, and grass tufts, from a seed. */
function scatter(path: P2[], spots: P2[], seed: number): { decor: KgLevel['decor']; tufts: P2[] } {
  const rnd = makeRng(seed);
  const decor: KgLevel['decor'] = [];
  for (let tries = 0; tries < 600 && decor.length < 16; tries++) {
    const x = -3.5 + rnd() * 7, y = -4.6 + rnd() * 11.6;
    if (inCastle(x, y) || roadDistance(path, x, y) < 0.9) continue;
    if (spots.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < 1.0 || (Math.abs(sx - x) < 0.55 && y > sy && y - sy < 1.3))) continue;
    if (decor.some(([, dx, dy]) => Math.hypot(dx - x, dy - y) < 0.8)) continue;
    const r = rnd();
    const kind = r < 0.45 ? 'Tree' : r < 0.72 ? 'Bush' : 'Rock';
    decor.push([kind, Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round((0.8 + rnd() * 0.4) * 100) / 100]);
  }
  const tufts: P2[] = [];
  for (let tries = 0; tries < 300 && tufts.length < 26; tries++) {
    const x = -3.6 + rnd() * 7.2, y = -6 + rnd() * 13.5;
    if (roadDistance(path, x, y) < 0.6 || inCastle(x, y)) continue;
    tufts.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
  }
  return { decor, tufts };
}

/** The waves of level n (1-based): more raiders, new kinds, bosses at the end of the later maps. */
export function makeWaves(n: number, count: number): WaveGroup[][] {
  const waves: WaveGroup[][] = [];
  for (let w = 1; w <= count; w++) {
    const g: WaveGroup[] = [];
    g.push(['grunt', 4 + w + Math.floor(n / 2), 0.9]);
    const fast = n >= 2 || w >= 3;
    const armoured = n >= 4 || (n >= 3 && w >= 2) || (n >= 2 && w >= 3);
    const flyer = n >= 4 || (n >= 3 && w >= 2);
    if (fast && (w % 2 === 1 || n >= 5)) g.push(['fast', 2 + Math.floor(w / 2), 0.55]);
    if (armoured && (w % 2 === 0 || n >= 5)) g.push(['armoured', 1 + Math.floor(w / 3) + Math.floor(n / 4), 1.4]);
    if (flyer && (w % 3 !== 1 || n >= 6)) g.push(['flyer', 2 + Math.floor(w / 3), 1.0]);
    if (n >= 4 && w === count) g.push(['boss', 1 + (n >= 8 ? 1 : 0), 4]);
    if (n >= 6 && w === Math.ceil(count / 2)) g.push(['boss', 1, 0]);
    waves.push(g);
  }
  return waves;
}

/** How much a wave weighs: hit points of all its raiders (with the wave's own growth). */
export function waveStrength(L: Pick<KgLevel, 'hpMul'>, waves: WaveGroup[][], w: number): number {
  return waves[w - 1].reduce((s, [k, c]) => s + c * KINDS[k].hp * L.hpMul * (1 + 0.07 * (w - 1)), 0);
}

export const KG_LEVELS: KgLevel[] = MAPS.map((m, i) => {
  const spots = pickSpots(m.path, m.spots);
  const { decor, tufts } = scatter(m.path, spots, m.seed);
  return { name: m.name, path: m.path, spots, decor, tufts, waves: makeWaves(i + 1, m.waves), gold: m.gold, hpMul: Math.round((1 + 0.12 * i) * 100) / 100 };
});

// ---------- the script ----------

export const KINGDOM_GUARD_SOURCE = `// Kingdom: draws the map of the chosen level from the templates and runs the battle: waves of
// raiders along the road, the build ring around the spots, towers, guards, gold, lives and the war flag.
const LEVELS = __LEVELS__;
const TOWERS = __TOWERS__;
const KINDS = __KINDS__;
const LIVES = ${LIVES}, SELL_BACK = ${SELL_BACK}, FIRST_WAIT = ${FIRST_WAIT}, BETWEEN = ${BETWEEN_WAVES}, EARLY_RATE = ${EARLY_RATE};
const FEED_FIRST_WAIT = 12;
const TPL = { archer: "Archer tower", cannon: "Bombard", mage: "Wizard tower", barracks: "Guard post" };
const OPT = { archer: "Opt archer", cannon: "Opt cannon", mage: "Opt mage", barracks: "Opt guards" };
${PROGRESS_JS}
const zOf = (y) => 1 - y * 0.1;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function say(game, text, at, color, size) { game.popText(text, [at[0], at[1], 4], { color: color || "#FFFFFF", size: size || 0.4, life: 1.1 }); }

// ---- the road ----
function buildPath(st, P) {
  st.segs = []; st.total = 0;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    st.segs.push({ a, b, len, start: st.total });
    st.total += len;
  }
}
function pointAt(st, d) {
  for (const s of st.segs) if (d <= s.start + s.len) { const k = (d - s.start) / s.len; return [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k]; }
  const last = st.segs[st.segs.length - 1].b;
  return [last[0], last[1]];
}
function nearestOnPath(st, x, y) {
  let best = { d: 0, dist: 1e9 };
  for (const s of st.segs) {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
    const t = clamp(((x - s.a[0]) * dx + (y - s.a[1]) * dy) / (s.len * s.len), 0, 1);
    const px = s.a[0] + dx * t, py = s.a[1] + dy * t, dist = Math.hypot(px - x, py - y);
    if (dist < best.dist) best = { d: s.start + t * s.len, dist };
  }
  return best;
}
function drawMap(st, game) {
  const P = st.L.path;
  const put = (name, x, y, z) => { const a = game.spawn(name, [x, y, z]); if (a) st.decor.push(a); return a; };
  for (const [x, y] of st.L.tufts) put("Tuft", x, y, -2.6);
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    const e = put("Road edge", mx, my, -2.2); if (e) { e.setScale(len, 1, 1); e.setRotation(0, 0, ang); }
    const f = put("Road fill", mx, my, -2.0); if (f) { f.setScale(len, 1, 1); f.setRotation(0, 0, ang); }
  }
  for (const [x, y] of P) { put("Road edge joint", x, y, -2.15); put("Road fill joint", x, y, -1.95); }
  // Pebbles along the road.
  for (let d = 0.6, k = 0; d < st.total - 0.4; d += 1.15, k++) {
    const p = pointAt(st, d);
    if (p[1] < 7.2) put("Road pebble", p[0] + (k % 2 ? 0.17 : -0.17), p[1] + (k % 3 - 1) * 0.08, -1.9);
  }
  for (const [kind, x, y, s] of st.L.decor) { const a = put(kind, x, y, zOf(y)); if (a) a.setScale(s, s, s); }
}

// ---- the war flag ----
function placeFlag(st, game) {
  let d = 0;
  while (d < st.total && pointAt(st, d)[1] > 6.2) d += 0.05;
  const p = pointAt(st, d);
  const side = p[0] > 0 ? -1 : 1;
  st.flagPos = [clamp(p[0] + side * 0.75, -3.2, 3.2), p[1] - 0.2];
  st.flag = game.spawn("Wave flag", [st.flagPos[0], st.flagPos[1], 3]);
  st.flagText = game.spawn("Flag timer", [st.flagPos[0], st.flagPos[1] - 0.45, 3.1]);
  hideFlag(st, game);
}
function showFlag(st, game, seconds) {
  st.flagUp = true; st.flagT = seconds; st.flagShown = -1;
  if (st.flag) { st.flag.show(); st.flag.setScale(0.01, 0.01, 1); game.tween(st.flag, { scale: 1 }, 0.35, { ease: "back" }); }
  if (st.flagText) st.flagText.show();
  game.set("flagUp", true);
}
function hideFlag(st, game) {
  st.flagUp = false;
  if (st.flag) st.flag.hide();
  if (st.flagText) st.flagText.hide();
  game.set("flagUp", false);
}
function earlyBonus(st) { return st.flagUp && st.waveNo > 0 ? Math.round(st.flagT * EARLY_RATE) : st.flagUp ? Math.round(st.flagT * EARLY_RATE * 0.5) : 0; }
function callWave(st, game) {
  if (st.over || st.view || !st.flagUp) return 0;
  const bonus = earlyBonus(st);
  if (bonus > 0) {
    addGold(st, game, bonus);
    say(game, "Early! +" + bonus, [st.flagPos[0], st.flagPos[1] + 0.6], "#FFD54A", 0.45);
    game.sound("coin", 0.6);
  }
  startWave(st, game);
  return bonus;
}
function startWave(st, game) {
  hideFlag(st, game);
  st.waveNo++;
  game.set("wave", st.waveNo);
  const groups = st.L.waves[st.waveNo - 1];
  let t = 0.4;
  for (const g of groups) { for (let i = 0; i < g[1]; i++) { st.queue.push({ kind: g[0], at: st.clock + t }); t += g[2]; } t += 1.0; }
  st.queue.sort((a, b) => a.at - b.at);
  game.popText("Wave " + st.waveNo + " / " + st.L.waves.length, [0, 2, 4], { color: "#FFFFFF", size: 0.85, life: 1.4 });
  if (groups.some((g) => g[0] === "boss")) game.wait(0.6, () => game.popText("The Slime King comes!", [0, 1, 4], { color: "#E9B8FF", size: 0.5, life: 1.6 }));
  game.sound("whistle", 0.5);
  game.vibrate(20);
}

// ---- gold and lives ----
function addGold(st, game, n) {
  if (st.view) return;
  st.gold += n;
  game.set("gold", st.gold);
}

// ---- raiders ----
function spawnEnemy(st, game, kind) {
  const k = KINDS[kind], w = Math.max(1, st.waveNo);
  const hp = Math.round(k.hp * st.L.hpMul * (1 + 0.07 * (w - 1)));
  const p0 = pointAt(st, 0);
  const a = game.spawn(k.tpl, [p0[0], p0[1], zOf(p0[1])]);
  if (a) { a.setScale(k.scale, k.scale, 1); if (k.tint !== "#FFFFFF") a.setColor(k.tint); }
  const e = { kind, k, a, hp, max: hp, d: 0, x: p0[0], y: p0[1], dead: false, blockedBy: null, atkT: 0.5, wob: game.random(0, 6), extra: null, back: null, fill: null };
  e.back = game.spawn("Bar back", [p0[0], p0[1], 2]);
  e.fill = game.spawn("Bar fill", [p0[0], p0[1], 2.01]);
  if (k.extra) e.extra = game.spawn(k.extra, [p0[0], p0[1], 2]);
  st.enemies.push(e);
  placeEnemy(st, e);
  return e;
}
function placeEnemy(st, e) {
  const k = e.k, lift = k.fly ? 0.45 + 0.1 * Math.sin(st.clock * 5 + e.wob) : 0;
  const y = e.y + lift, z = zOf(e.y) + (k.fly ? 0.6 : 0);
  if (e.a) e.a.setPosition(e.x, y, z);
  const by = y + 0.36 * k.scale + 0.06;
  if (e.back) e.back.setPosition(e.x, by, z + 0.05);
  if (e.fill) { const r = Math.max(0, e.hp / e.max); e.fill.setPosition(e.x - 0.28 * (1 - r), by, z + 0.06); }
  if (e.extra) e.extra.setPosition(e.x + (e.kind === "boss" ? 0 : 0.2 * k.scale), e.kind === "boss" ? y + 0.42 * k.scale : y - 0.05, z + 0.04);
}
function clearParts(e) { for (const x of [e.back, e.fill, e.extra]) if (x) x.destroy(); e.back = e.fill = e.extra = null; }
function hurt(st, game, e, dmg, magic, quiet) {
  if (e.dead) return 0;
  const real = magic ? dmg : dmg * (1 - e.k.armour);
  e.hp -= real;
  if (e.a) e.a.flash(magic ? "#E2C6FF" : "#FFFFFF", 0.08);
  if (e.fill) {
    const r = Math.max(0, e.hp / e.max);
    e.fill.setScale(Math.max(0.001, r), 1, 1);
    e.fill.setColor(r > 0.5 ? "#6BE34A" : r > 0.25 ? "#FFC93C" : "#FF5A4D");
  }
  if (!quiet) game.popText(String(Math.max(1, Math.round(real))), [e.x + game.random(-0.15, 0.15), e.y + 0.6, 4], { color: magic ? "#D9B8FF" : "#FFFFFF", size: 0.26, rise: 0.5, life: 0.5 });
  if (!magic && e.k.armour >= 0.5 && game.chance(0.12)) game.popText("clang", [e.x, e.y + 0.8, 4], { color: "#BFD3E6", size: 0.24, life: 0.5 });
  if (e.hp <= 0) kill(st, game, e);
  return real;
}
function kill(st, game, e) {
  e.dead = true;
  clearParts(e);
  if (e.blockedBy) { e.blockedBy.target = null; e.blockedBy = null; }
  st.kills++;
  // A game feed's score: 10 for every raider beaten (and 25 a life left when the map is held).
  if (st.feedRun) game.set("score", st.kills * 10);
  addGold(st, game, e.k.gold);
  if (!st.view) game.popText("+" + e.k.gold, [e.x, e.y + 0.5, 4], { color: "#FFD54A", size: 0.34, life: 0.8 });
  game.burst([e.x, e.y + 0.2, 3], { color: e.k.fly ? "#B07CFF" : e.kind === "fast" ? "#FFB347" : e.kind === "armoured" ? "#C9D6E3" : "#7DFF8A", color2: "#FFFFFF", count: e.kind === "boss" ? 50 : 12, speed: 2.6, shape: "star", life: 0.55 });
  const a = e.a, s = e.k.scale;
  if (a) {
    if (!e.k.fly) { a.play("defeat"); game.tween(a, { scale: [s * 1.3, s * 0.4, 1] }, 0.35, { ease: "out", then: () => a.destroy() }); }
    else game.tween(a, { scale: 0.01, rotation: [0, 0, 220] }, 0.28, { ease: "in", then: () => a.destroy() });
  }
  if (e.kind === "boss") { game.shake(0.35, 0.4); game.flash("#FFFFFF", 0.2); game.sound("cheer", 0.7); }
  else game.sound("pop", 0.3);
}
function leak(st, game, e) {
  e.dead = true;
  clearParts(e);
  if (e.blockedBy) { e.blockedBy.target = null; e.blockedBy = null; }
  if (e.a) { const a = e.a; game.tween(a, { position: [GATE_X, GATE_Y - 0.6, zOf(GATE_Y)], scale: 0.01 }, 0.25, { ease: "in", then: () => a.destroy() }); }
  if (st.view || st.over) return;
  st.lives = Math.max(0, st.lives - e.k.lives);
  st.leaks += e.k.lives;
  game.set("lives", st.lives);
  game.popText("-" + e.k.lives + " ❤", [GATE_X, GATE_Y + 0.9, 4], { color: "#FF5A4D", size: 0.55 });
  game.burst([GATE_X, GATE_Y, 3], { color: "#C8A27A", color2: "#FF5A4D", count: 16, speed: 3, shape: "square" });
  game.shake(e.kind === "boss" ? 0.45 : 0.18, 0.3);
  game.flash("#FF3B30", 0.18);
  game.sound("hit", 0.7);
  game.vibrate(40);
  const gate = game.find("Castle gate");
  if (gate && gate.flash) gate.flash("#FF6B5A", 0.2);
  if (st.lives <= 0) finish(st, game, false);
}
const GATE_X = ${GATE[0]}, GATE_Y = ${GATE[1]};

// ---- towers ----
function spotAt(st, x, y) {
  let best = null, bd = 1e9;
  for (const s of st.spots) {
    const dx = Math.abs(x - s.x), dy = y - s.y;
    if (dx < 0.55 && dy > -0.5 && dy < (s.tower ? 1.15 : 0.5)) { const d = dx + Math.abs(dy - 0.2); if (d < bd) { bd = d; best = s; } }
  }
  return best;
}
function drawTower(st, game, s, pop) {
  const t = s.tower;
  if (t.a) t.a.destroy();
  t.a = game.spawn(TPL[t.type] + " " + t.lvl, [s.x, s.y, zOf(s.y)]);
  if (t.a && pop) { t.a.setScale(0.6, 0.2, 1); game.tween(t.a, { scale: 1 }, 0.35, { ease: "back" }); }
  game.burst([s.x, s.y + 0.1, 3], { color: "#C8A27A", color2: "#FFFFFF", count: 16, speed: 2.2, shape: "square", life: 0.5 });
}
function build(st, game, s, type) {
  if (st.over || !s || s.tower || !TOWERS[type]) return false;
  const T = TOWERS[type], cost = T.cost[0];
  if (st.gold < cost && !st.view) { say(game, "Need " + cost + " gold", [s.x, s.y + 0.9], "#FF7A6B", 0.36); game.sound("fail", 0.4); return false; }
  addGold(st, game, -cost);
  s.tower = { type, lvl: 1, spent: cost, cd: 0.4, a: null, men: [], rallyD: 0 };
  drawTower(st, game, s, true);
  if (type === "barracks") makeGuards(st, game, s);
  if (!st.view) { say(game, T.name, [s.x, s.y + 1.3], "#FFFFFF", 0.34); game.sound("place", 0.6); game.vibrate(12); }
  return true;
}
function upgrade(st, game, s) {
  const t = s && s.tower;
  if (st.over || !t || t.lvl >= 3) return false;
  const T = TOWERS[t.type], cost = T.cost[t.lvl];
  if (st.gold < cost && !st.view) { say(game, "Need " + cost + " gold", [s.x, s.y + 1.3], "#FF7A6B", 0.36); game.sound("fail", 0.4); return false; }
  addGold(st, game, -cost);
  t.spent += cost; t.lvl++;
  drawTower(st, game, s, true);
  if (t.type === "barracks") for (const m of t.men) { m.max = T.soldierHp[t.lvl - 1]; if (!m.dead) m.hp = m.max; }
  if (!st.view) {
    game.burst([s.x, s.y + 0.6, 3], { color: "#FFD54A", color2: "#FFFFFF", count: 26, speed: 3.2, shape: "star" });
    say(game, "Level " + t.lvl + "!", [s.x, s.y + 1.45], "#FFD54A", 0.42);
    game.sound("combo", 0.7); game.vibrate(25);
  }
  return true;
}
function sell(st, game, s) {
  const t = s && s.tower;
  if (st.over || !t) return 0;
  const refund = Math.floor(t.spent * SELL_BACK);
  addGold(st, game, refund);
  if (t.a) t.a.destroy();
  for (const m of t.men) { if (m.target && m.target.blockedBy === m) m.target.blockedBy = null; for (const x of [m.a, m.back, m.fill]) if (x) x.destroy(); }
  st.guards = st.guards.filter((m) => m.t !== t);
  s.tower = null;
  game.burst([s.x, s.y + 0.2, 3], { color: "#FFD54A", color2: "#C8A27A", count: 18, speed: 2.5, shape: "square" });
  say(game, "+" + refund, [s.x, s.y + 0.8], "#FFD54A", 0.45);
  game.sound("coin", 0.6);
  return refund;
}
function firstTarget(st, x, y, range, air) {
  let best = null;
  for (const e of st.enemies) {
    if (e.dead || (e.k.fly && !air) || e.y > 7) continue;
    if (Math.hypot(e.x - x, e.y - y) > range) continue;
    if (!best || e.d > best.d) best = e;
  }
  return best;
}
function fire(st, game, s, target) {
  const t = s.tower, T = TOWERS[t.type], lv = t.lvl - 1, top = [s.x, s.y + 0.85 + 0.08 * lv];
  if (t.a) { t.a.setScale(1.06, 0.92, 1); game.tween(t.a, { scale: 1 }, 0.16, { ease: "back" }); }
  if (t.type === "cannon") {
    const lead = target.blockedBy ? 0 : target.k.speed * 0.75;
    const p = pointAt(st, Math.min(st.total, target.d + lead));
    const b = game.spawn("Cannonball", [top[0], top[1], 3]);
    st.shots.push({ kind: "ball", a: b, x0: top[0], y0: top[1], tx: p[0], ty: p[1], t: 0, dur: 0.75, dmg: T.dmg[lv], splash: T.splash + 0.1 * lv });
    game.sound("hit", 0.25);
    game.burst([top[0], top[1], 3], { color: "#D0D0D0", color2: "#FFFFFF", count: 6, speed: 1.2, life: 0.4 });
    return;
  }
  const b = game.spawn(t.type === "mage" ? "Magic bolt" : "Arrow", [top[0], top[1], 3]);
  st.shots.push({ kind: t.type, a: b, x: top[0], y: top[1], target, tx: target.x, ty: target.y, dmg: T.dmg[lv], magic: T.magic, speed: t.type === "mage" ? 7 : 10 });
  game.sound(t.type === "mage" ? "whoosh" : "click", t.type === "mage" ? 0.15 : 0.08);
}
function moveShots(st, game, dt) {
  for (const b of st.shots) {
    if (b.kind === "ball") {
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      const x = b.x0 + (b.tx - b.x0) * k, y = b.y0 + (b.ty - b.y0) * k + 1.3 * 4 * k * (1 - k);
      if (b.a) b.a.setPosition(x, y, 3);
      if (k >= 1) {
        b.done = true;
        if (b.a) b.a.destroy();
        const boom = game.spawn("Boom", [b.tx, b.ty + 0.2, 3.2]);
        if (boom) game.wait(0.45, () => boom.destroy());
        game.burst([b.tx, b.ty, 3], { color: "#FF9A3C", color2: "#5A4A3A", count: 14, speed: 2.6, life: 0.45 });
        game.shake(0.06, 0.12);
        game.sound("smash", 0.25);
        for (const e of st.enemies) if (!e.dead && !e.k.fly && Math.hypot(e.x - b.tx, e.y - b.ty) <= b.splash) hurt(st, game, e, b.dmg, false, false);
      }
      continue;
    }
    if (!b.target.dead) { b.tx = b.target.x; b.ty = b.target.y + (b.target.k.fly ? 0.45 : 0.1); }
    const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy), step = b.speed * dt;
    if (d <= step + 0.1) {
      b.done = true;
      if (b.a) b.a.destroy();
      if (!b.target.dead) hurt(st, game, b.target, b.dmg, b.magic, b.kind === "archer");
      if (b.kind === "mage") game.burst([b.tx, b.ty, 3], { color: "#B07CFF", color2: "#FFFFFF", count: 8, speed: 1.8, shape: "star", life: 0.4 });
      continue;
    }
    b.x += dx / d * step; b.y += dy / d * step;
    if (b.a) { b.a.setPosition(b.x, b.y, 3); b.a.setRotation(0, 0, Math.atan2(dy, dx) * 180 / Math.PI); }
  }
  st.shots = st.shots.filter((b) => !b.done);
}

// ---- guards ----
function guardHome(st, m) { return pointAt(st, clamp(m.t.rallyD + (m.i - 1) * 0.42, 0.2, st.total - 0.3)); }
function makeGuards(st, game, s) {
  const t = s.tower;
  t.rallyD = nearestOnPath(st, s.x, s.y).d;
  for (let i = 0; i < 3; i++) {
    const m = { t, i, s, a: game.spawn("Guard", [s.x, s.y, zOf(s.y) + 0.1]), hp: 0, max: TOWERS.barracks.soldierHp[t.lvl - 1], x: s.x + (i - 1) * 0.2, y: s.y, target: null, dead: false, respawn: 0, atkT: 0.3, moving: null, back: null, fill: null };
    m.hp = m.max;
    m.back = game.spawn("Guard bar back", [m.x, m.y, 2]);
    m.fill = game.spawn("Guard bar fill", [m.x, m.y, 2.01]);
    t.men.push(m); st.guards.push(m);
  }
}
function guardBar(m) {
  const r = Math.max(0, m.hp / m.max);
  if (m.back) m.back.setPosition(m.x, m.y + 0.38, zOf(m.y) + 0.15);
  if (m.fill) { m.fill.setPosition(m.x - 0.18 * (1 - r), m.y + 0.38, zOf(m.y) + 0.16); m.fill.setScale(Math.max(0.001, r), 1, 1); }
}
function hitGuard(st, game, m, dmg) {
  if (m.dead) return;
  m.hp -= dmg;
  if (m.a) m.a.flash("#FF6B5A", 0.1);
  if (m.hp <= 0) {
    m.dead = true; m.respawn = 7;
    if (m.target && m.target.blockedBy === m) m.target.blockedBy = null;
    m.target = null;
    for (const x of [m.a, m.back, m.fill]) if (x) x.hide();
    game.burst([m.x, m.y + 0.2, 3], { color: "#9FC4FF", color2: "#FFFFFF", count: 10, speed: 2, shape: "square", life: 0.5 });
    game.sound("fail", 0.25);
  }
  guardBar(m);
}
function pickPrey(st, m, home) {
  let best = null, bestFree = null;
  for (const e of st.enemies) {
    if (e.dead || e.k.fly || Math.hypot(e.x - home[0], e.y - home[1]) > TOWERS.barracks.range[m.t.lvl - 1]) continue;
    if (!e.blockedBy || e.blockedBy === m) { if (!bestFree || e.d > bestFree.d) bestFree = e; }
    else if (!best || e.d > best.d) best = e;
  }
  return bestFree || best;
}
function moveGuards(st, game, dt) {
  const T = TOWERS.barracks;
  for (const m of st.guards) {
    const lv = m.t.lvl - 1;
    if (m.dead) {
      m.respawn -= dt;
      if (m.respawn <= 0) {
        m.dead = false; m.hp = m.max = T.soldierHp[lv]; m.x = m.s.x; m.y = m.s.y;
        for (const x of [m.a, m.back, m.fill]) if (x) x.show();
      }
      continue;
    }
    const home = guardHome(st, m);
    if (m.target && (m.target.dead || m.target.k.fly || Math.hypot(m.target.x - home[0], m.target.y - home[1]) > T.range[lv] + 0.4)) {
      if (m.target.blockedBy === m) m.target.blockedBy = null;
      m.target = null;
    }
    if (!m.target) m.target = pickPrey(st, m, home);
    const e = m.target;
    const dest = e ? [e.x + (m.i - 1) * 0.18, e.y - 0.05] : home;
    const dx = dest[0] - m.x, dy = dest[1] - m.y, dist = Math.hypot(dx, dy);
    const close = e && Math.hypot(e.x - m.x, e.y - m.y) < 0.42;
    if (dist > 0.05 && !close) { const step = Math.min(dist, 1.9 * dt); m.x += dx / dist * step; m.y += dy / dist * step; }
    if (e && close) {
      if (!e.blockedBy) e.blockedBy = m;
      m.atkT -= dt;
      if (m.atkT <= 0) {
        m.atkT = T.every[lv];
        hurt(st, game, e, T.dmg[lv], false, true);
        game.burst([(m.x + e.x) / 2, (m.y + e.y) / 2 + 0.25, 3], { color: "#FFFFFF", color2: "#9FC4FF", count: 4, speed: 1.4, shape: "star", life: 0.25 });
      }
    } else if (!e) m.hp = Math.min(m.max, m.hp + 5 * dt);
    const moving = !close && dist > 0.08;
    if (m.a) {
      if (moving !== m.moving) { m.moving = moving; m.a.play(moving ? "run" : "idle"); }
      m.a.setPosition(m.x, m.y + 0.18, zOf(m.y) + 0.1);
    }
    guardBar(m);
  }
}

// ---- the build ring ----
function openMenu(st, game, s) {
  closeMenu(st);
  // Whoever opens a ring has understood: the hint goes, so it never lies over the buttons.
  if (!st.hinted) { st.hinted = true; const hint = game.find("Build hint"); if (hint) hint.hide(); }
  const cx = clamp(s.x, -2.75, 2.75), cy = clamp(s.y, -4.4, 5.6);
  const items = [];
  const add = (tpl, dx, dy, action, price, can) => {
    const x = cx + dx, y = cy + dy;
    const a = game.spawn(tpl, [x, y, 3.5]);
    if (a) { a.setScale(0.2, 0.2, 1); game.tween(a, { scale: 1 }, 0.22, { ease: "back" }); }
    const txt = game.spawn("Opt price", [x, y - 0.47, 3.6]);
    if (txt) { txt.setText(price); txt.setColor(can ? "#FFFFFF" : "#FF8A7A"); }
    items.push({ a, txt, x, y, action });
  };
  let ring = null;
  if (!s.tower) {
    const spots = [["archer", -0.72, 0.62], ["mage", 0.72, 0.62], ["barracks", -0.72, -0.5], ["cannon", 0.72, -0.5]];
    for (const [type, dx, dy] of spots) add(OPT[type], dx, dy, type, String(TOWERS[type].cost[0]), st.gold >= TOWERS[type].cost[0]);
  } else {
    const t = s.tower, T = TOWERS[t.type];
    if (t.lvl < 3) add("Opt upgrade", -0.85, 0.45, "upgrade", String(T.cost[t.lvl]), st.gold >= T.cost[t.lvl]);
    else add("Opt max", -0.85, 0.45, "none", "MAX", true);
    add("Opt sell", 0.85, 0.45, "sell", "+" + Math.floor(t.spent * SELL_BACK), true);
    const c = t.type === "barracks" ? pointAt(st, t.rallyD) : [s.x, s.y];
    const r = T.range[t.lvl - 1];
    ring = game.spawn("Range ring", [c[0], c[1], -1]);
    if (ring) ring.setScale(2 * r, 0.04, 2 * r);
  }
  st.menu = { s, items, ring };
  game.sound("select", 0.4);
}
function closeMenu(st) {
  if (!st.menu) return;
  for (const it of st.menu.items) { if (it.a) it.a.destroy(); if (it.txt) it.txt.destroy(); }
  if (st.menu.ring) st.menu.ring.destroy();
  st.menu = null;
}
function doAction(st, game, s, action) {
  if (action === "upgrade") return upgrade(st, game, s);
  if (action === "sell") return sell(st, game, s) > 0;
  if (TOWERS[action]) return build(st, game, s, action);
  return false;
}

// ---- the feed's preview card: a bot plays ----
// It builds four towers on the best spots, raises them, adds more and raises everything, and calls
// each wave early once the road is nearly clear.
const DEMO_PLAN = ["archer", "barracks", "mage", "cannon", "archer", "mage", "archer", "cannon", "mage", "archer", "barracks"];
function demoStep(st, game, dt) {
  st.botT -= dt;
  if (st.botT > 0) return;
  st.botT = 0.9 + game.random(0, 0.6);
  if (st.flagUp && (st.waveNo === 0 ? st.clock > 4 : st.enemies.length < 3)) { callWave(st, game); return; }
  const built = st.spots.filter((s) => s.tower), free = st.spots.find((s) => !s.tower);
  const type = DEMO_PLAN[built.length % DEMO_PLAN.length];
  const below = (lvl) => st.spots.find((s) => s.tower && s.tower.lvl < lvl);
  // It waits until it can pay (no "Need gold" on the card).
  const put = () => { if (st.gold >= TOWERS[type].cost[0]) build(st, game, free, type); };
  const raise = (s) => { if (st.gold >= TOWERS[s.tower.type].cost[s.tower.lvl]) upgrade(st, game, s); };
  if (free && built.length < 4) return put();
  const two = below(2);
  if (two) return raise(two);
  if (free && built.length < 7) return put();
  const three = below(3);
  if (three) return raise(three);
  if (free) put();
}

// ---- the end ----
function finish(st, game, won) {
  if (st.over) return;
  st.over = true;
  closeMenu(st);
  hideFlag(st, game);
  const lives = st.lives;
  const stars = won ? (lives >= 18 ? 3 : lives >= 10 ? 2 : 1) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const better = recordLevel(game, st.n, stars, lives, lives + " ❤", false);
    game.set("resultTitle", stars === 3 ? "Flawless defence!" : "Victory!");
    game.set("resultLine1", "Lives left " + lives + " / " + LIVES);
    game.set("resultLine2", st.kills + " raiders beaten" + (better ? "  ·  New best!" : ""));
    game.set("canNext", st.n < LEVELS.length);
    game.sound("clear", 0.9);
    game.flash("#FFFFFF", 0.2);
    game.burst([GATE_X, GATE_Y + 1.5, 3], { color: "#FFD54A", color2: "#6BE34A", count: 80, speed: 6, shape: "star" });
    // A game feed's score: a held map adds 25 for every life left.
    if (st.feedRun) game.set("score", st.kills * 10 + lives * 25);
  } else {
    game.set("resultTitle", "The gate has fallen");
    game.set("resultLine1", "Held " + Math.max(0, st.waveNo - 1) + " of " + st.L.waves.length + " waves");
    game.set("resultLine2", "Tip: guards stop raiders, wizards melt armour");
    game.set("canNext", false);
    game.sound("over", 0.8);
    game.shake(0.5, 0.6);
  }
  game.wait(won ? 1.2 : 1.0, () => game.showScreen("Results"));
}

behaviour("Kingdom", {
  settings: { level: 0, view: 0 },
  start(me, game) {
    const st = this;
    st.view = Math.round(Number(st.view) || 0);
    let n = Math.round(Number(st.level) || 0) || Math.round(Number(game.get("level") || 1));
    if (!(n >= 1 && n <= LEVELS.length)) n = 1;
    st.n = n; st.L = LEVELS[n - 1];
    buildPath(st, st.L.path);
    st.enemies = []; st.shots = []; st.guards = []; st.queue = []; st.decor = []; st.menu = null;
    st.clock = 0; st.over = false; st.speed = 1; st.waveNo = 0; st.flagUp = false; st.flagT = 0; st.lives = LIVES; st.leaks = 0; st.kills = 0;
    st.gold = st.L.gold; st.doneAt = -1; st.parade = 0;
    // In a game feed: a real run (the first map, scored) or the preview card (a bot plays the map).
    st.feedRun = !st.view && game.feed.mode === "play"; st.demo = !st.view && game.feed.mode === "preview"; st.botT = 1.5; st.press = null;
    if (st.feedRun) game.set("score", 0);
    drawMap(st, game);
    st.spots = st.L.spots.map((p, i) => ({ i, x: p[0], y: p[1], tower: null, a: game.spawn("Build spot", [p[0], p[1], -1.5]) }));
    placeFlag(st, game);
    if (st.view) {
      // The title map: a few towers already stand and raiders keep coming.
      [["archer", 2], ["mage", 2], ["barracks", 1], ["cannon", 2], ["archer", 3]].forEach(([type, lvl], i) => {
        const s = st.spots[i]; if (!s) return;
        build(st, game, s, type);
        while (s.tower && s.tower.lvl < lvl) upgrade(st, game, s);
      });
    } else {
      game.set("level", n); game.set("levelName", st.L.name); game.set("gold", st.gold); game.set("lives", LIVES);
      game.set("wave", 0); game.set("waves", st.L.waves.length); game.set("speed", 1); game.set("bonus", 0);
      game.set("won", false); game.set("canNext", false);
      // A feed run starts sooner (the player can still call the first wave at once).
      showFlag(st, game, st.feedRun || st.demo ? FEED_FIRST_WAIT : FIRST_WAIT);
      game.wait(0.3, () => game.popText(st.L.name, [0, 2.4, 4], { color: "#FFFFFF", size: 0.9, life: 1.5 }));
      const hint = game.find("Build hint");
      if (hint && !st.demo) {
        game.wait(1.6, () => { if (!st.over && st.waveNo === 0 && !st.hinted) hint.show(); });
        game.wait(5, () => hint.hide());
      }
    }
    // The HUD buttons; the preview card ignores the player's touches.
    me.callWave = () => (st.demo ? 0 : callWave(st, game));
    me.toggleSpeed = () => { if (st.demo) return; st.speed = st.speed === 1 ? 2 : 1; game.set("speed", st.speed); game.sound("click", 0.5); };
    st.core = {
      build: (i, type) => build(st, game, st.spots[i], type), upgrade: (i) => upgrade(st, game, st.spots[i]), sell: (i) => sell(st, game, st.spots[i]),
      callWave: () => callWave(st, game), spawn: (kind) => spawnEnemy(st, game, kind), hurt: (e, dmg, magic) => hurt(st, game, e, dmg, magic, true),
      pointAt: (d) => pointAt(st, d), tap: (x, y) => tapAt(st, game, x, y),
    };
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 1 / 20) * st.speed;
    st.clock += dt;
    if (st.view) {
      st.parade -= dt;
      if (st.parade <= 0) { st.parade = 1.3; spawnEnemy(st, game, game.pick(["grunt", "grunt", "fast", "armoured", "flyer"])); }
    } else if (!st.over) {
      if (st.demo) demoStep(st, game, dt);
      // The war flag counts down; at zero the wave comes anyway.
      if (st.flagUp) {
        st.flagT -= dt;
        const shown = Math.max(0, Math.ceil(st.flagT));
        if (shown !== st.flagShown) {
          st.flagShown = shown;
          if (st.flagText) st.flagText.setText(String(shown));
          game.set("bonus", earlyBonus(st));
          if (st.flag && shown <= 5) { st.flag.setScale(1.15, 1.15, 1); game.tween(st.flag, { scale: 1 }, 0.25, { ease: "back" }); }
        }
        if (st.flagT <= 0) startWave(st, game);
      }
      while (st.queue.length && st.queue[0].at <= st.clock) {
        spawnEnemy(st, game, st.queue.shift().kind);
        if (!st.queue.length && st.waveNo < st.L.waves.length) showFlag(st, game, BETWEEN);
      }
    }
    // Raiders walk the road (unless a guard holds them).
    for (const e of st.enemies) {
      if (e.dead) continue;
      if (e.blockedBy && (e.blockedBy.dead || e.blockedBy.target !== e)) e.blockedBy = null;
      if (e.blockedBy) {
        e.atkT -= dt;
        if (e.atkT <= 0) { e.atkT = 1; hitGuard(st, game, e.blockedBy, e.k.attack); }
      } else if (!st.over) e.d += e.k.speed * dt;
      if (e.d >= st.total) { leak(st, game, e); continue; }
      const p = pointAt(st, e.d);
      e.x = p[0]; e.y = p[1];
      placeEnemy(st, e);
    }
    st.enemies = st.enemies.filter((e) => !e.dead);
    if (st.over) return;
    // Towers shoot the raider furthest along the road in their range.
    for (const s of st.spots) {
      const t = s.tower;
      if (!t || t.type === "barracks") continue;
      t.cd -= dt;
      if (t.cd > 0) continue;
      const T = TOWERS[t.type], lv = t.lvl - 1;
      const target = firstTarget(st, s.x, s.y + 0.4, T.range[lv], T.air);
      if (!target) { t.cd = 0.1; continue; }
      t.cd = T.every[lv];
      fire(st, game, s, target);
    }
    moveShots(st, game, dt);
    moveGuards(st, game, dt);
    if (!st.view && st.waveNo >= st.L.waves.length && !st.queue.length && !st.enemies.length) {
      if (st.doneAt < 0) st.doneAt = st.clock;
      else if (st.clock - st.doneAt > 0.8) finish(st, game, true);
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (!p || !p.world || this.demo) return;
      // In a game feed a touch may be the feed's swipe: it acts on the release (see pointerUp).
      if (this.feedRun) { this.press = [p.world[0], p.world[1]]; return; }
      tapAt(this, game, p.world[0], p.world[1]);
    },
    pointerUp(me, game, p) {
      const at = this.press;
      this.press = null;
      // A cancelled release is a vertical swipe the feed took (to the next game): nothing happens.
      if (!this.feedRun || !at || !p || p.cancelled) return;
      tapAt(this, game, at[0], at[1]);
    },
  },
});

function tapAt(st, game, x, y) {
  if (st.view || st.over) return "none";
  if (st.menu) {
    const s = st.menu.s;
    const it = st.menu.items.find((i) => Math.hypot(i.x - x, i.y - y) < 0.45);
    closeMenu(st);
    if (it) { doAction(st, game, s, it.action); return "action"; }
    if (spotAt(st, x, y) === s) return "close";
  }
  if (st.flagUp && st.flagPos && Math.hypot(st.flagPos[0] - x, st.flagPos[1] + 0.3 - y) < 0.75) { callWave(st, game); return "flag"; }
  const s = spotAt(st, x, y);
  if (s) { openMenu(st, game, s); return "menu"; }
  return "none";
}
`.replace('__LEVELS__', JSON.stringify(KG_LEVELS)).replace('__TOWERS__', JSON.stringify(TOWERS)).replace('__KINDS__', JSON.stringify(KINDS));

// ---------- art ----------

interface Pic { asset: Asset; aspect: number }
interface Art { img(id: string): Pic; anim(id: string): Asset; all(): Asset[] }

function makeArt(): Art {
  const assets: Asset[] = [];
  return {
    img(id) {
      const im = PACK_IMAGES.find((i) => i.id === id);
      if (!im) throw new Error(`No pack image ${id}`);
      const { asset, added } = packImageAsset(assets, im);
      if (added) assets.push(asset);
      return { asset, aspect: im.width / im.height };
    },
    anim(id) {
      const an = PACK_ANIMS.find((a) => a.id === id);
      if (!an) throw new Error(`No pack animation ${id}`);
      const { asset, added } = packAnimAsset(assets, an);
      if (added) assets.push(asset);
      return asset;
    },
    all: () => assets,
  };
}

interface Opts { parent?: string; about?: string; rot?: number; ignoreTaps?: boolean; visible?: boolean }
function pic(name: string, p: Pic, pos: Vec3, h: number, o: Opts = {}): SceneObject {
  const s = newObject('sprite', name, pos);
  s.sprite = { asset: p.asset.id, color: '#FFFFFF', width: Math.round(p.aspect * h * 1000) / 1000, height: h };
  if (o.parent) s.parent = o.parent;
  if (o.about) s.about = o.about;
  if (o.rot) s.rotation = [0, 0, o.rot];
  if (o.ignoreTaps) s.ignoreTaps = true;
  if (o.visible === false) s.visible = false;
  return s;
}
function animated(name: string, art: Art, clips: Array<[string, string]>, pos: Vec3, h: number): SceneObject {
  const list: SpriteClip[] = clips.map(([clip, id]) => {
    const an = PACK_ANIMS.find((a) => a.id === id)!;
    return { name: clip, asset: art.anim(id).id, frames: an.frames, fps: an.fps, ...(an.loop ? {} : { loop: false }) };
  });
  const first = PACK_ANIMS.find((a) => a.id === clips[0][1])!;
  const o = newObject('sprite', name, pos);
  o.sprite = { asset: list[0].asset, color: '#FFFFFF', width: Math.round((first.frameWidth / first.frameHeight) * h * 100) / 100, height: h, frames: list[0].frames, fps: list[0].fps, clips: list };
  return o;
}
function group(name: string, pos: Vec3 = [0, 0, 0], scale = 1): SceneObject {
  const g = newObject('group', name, pos);
  g.scale = [scale, scale, scale];
  return g;
}
/** Parents a list of parts to a group. */
function under(g: SceneObject, parts: SceneObject[]): SceneObject[] { for (const p of parts) if (!p.parent) p.parent = g.id; return [g, ...parts]; }
/** Hides a template and parks it out of sight. */
function tpl(objs: SceneObject[], about: string): SceneObject[] {
  const root = objs[0];
  root.visible = false; root.position = [40, 40, 0]; root.about = `Template: ${about}`; root.ignoreTaps = true;
  return objs;
}
/** A diamond (a square turned 45°), squashed or stretched by a group around it: roofs. */
function diamond(name: string, pos: Vec3, size: number, sx: number, sy: number, color: string): SceneObject[] {
  const g = newObject('group', name, pos);
  g.scale = [sx, sy, 1];
  const q = quad(`${name} face`, [0, 0, 0], size, size, color, { rot: 45, parent: g.id });
  return [g, q];
}

const C = {
  grass: '#69B548', grassDark: '#4F9A3A', tuft: '#86CC5C', road: '#D9B67A', roadEdge: '#A9814D', pebble: '#BF9A63',
  wood: '#A0703F', woodDark: '#6E4A28', stone: '#A9B1BA', stoneDark: '#77808B', marble: '#ECE6D6', marbleDark: '#B9AE93', gold: '#FFC93C',
  archer: '#4FA84A', mage: '#7E57E0', cannon: '#4A4F5C', guards: '#D2483C', castle: '#B8BEC6', castleDark: '#8C939C', roof: '#3D6FD1',
};
const LEVEL_LOOK = [
  { body: C.wood, dark: C.woodDark, s: 1 },
  { body: C.stone, dark: C.stoneDark, s: 1.08 },
  { body: C.marble, dark: C.marbleDark, s: 1.16 },
];

/** One tower template: type and level change the drawing (wood, stone, marble with gold; banners and crystals). */
function towerTemplate(art: Art, type: TowerId, lvl: number): SceneObject[] {
  const L = LEVEL_LOOK[lvl - 1];
  const name = `${TOWERS[type].name} ${lvl}`;
  const g = group(name, [0, 0, 0], L.s);
  const parts: SceneObject[] = [];
  const P = (o: SceneObject | SceneObject[]) => { for (const x of Array.isArray(o) ? o : [o]) parts.push(x); };
  P(disc(`${name} shadow`, [0, 0.02, -0.05], 1, '#000000', { opacity: 0.22 }));
  parts[parts.length - 1].scale = [0.95, 0.04, 0.42];
  P(quad(`${name} base`, [0, 0.06, 0], 0.8, 0.16, L.dark));
  const accent = type === 'archer' ? C.archer : type === 'mage' ? C.mage : type === 'cannon' ? C.cannon : C.guards;
  if (type === 'archer' || type === 'mage') {
    const h = 0.6 + 0.1 * (lvl - 1), top = 0.12 + h;
    P(quad(`${name} body`, [0, 0.12 + h / 2, 0.01], 0.54, h, L.body));
    P(quad(`${name} window`, [0, 0.12 + h * 0.55, 0.02], 0.12, 0.18, '#2A1E1A'));
    P(quad(`${name} platform`, [0, top, 0.03], 0.74, 0.12, L.dark));
    if (lvl >= 2) for (const x of [-0.27, 0, 0.27]) P(quad(`${name} crenel ${x}`, [x, top + 0.11, 0.025], 0.14, 0.12, L.body));
    if (type === 'archer') {
      P(diamond(`${name} roof`, [0, top + 0.16, 0.0], 0.42, 1.2, 0.85, accent));
      P(quad(`${name} bow`, [0, 0.12 + h * 0.25, 0.025], 0.3, 0.05, C.woodDark, { rot: 30 }));
      P(quad(`${name} arrow`, [0, 0.12 + h * 0.25, 0.03], 0.36, 0.035, '#F2E2C0', { rot: -30 }));
    } else {
      P(diamond(`${name} roof`, [0, top + 0.3, 0.0], 0.42, 0.95, 1.7, accent));
      P(pic(`${name} crystal`, art.img('items-crystal'), [0, top + 0.72 + 0.04 * lvl, 0.04], 0.2 + 0.07 * lvl));
    }
    if (lvl >= 2) {
      P(quad(`${name} pole`, [0.36, top + 0.3, 0.035], 0.035, 0.5, C.woodDark));
      P(quad(`${name} banner`, [0.48, top + 0.45, 0.036], 0.22, 0.15, accent));
    }
    if (lvl >= 3) {
      P(quad(`${name} trim`, [0, 0.12 + h * 0.85, 0.022], 0.56, 0.05, C.gold));
      P(quad(`${name} pole 2`, [-0.36, top + 0.3, 0.035], 0.035, 0.5, C.woodDark));
      P(quad(`${name} banner 2`, [-0.48, top + 0.45, 0.036], 0.22, 0.15, C.gold));
    }
  } else if (type === 'cannon') {
    const h = 0.4 + 0.06 * (lvl - 1), top = 0.12 + h;
    P(quad(`${name} body`, [0, 0.12 + h / 2, 0.01], 0.72, h, L.body));
    P(quad(`${name} band`, [0, 0.12 + h * 0.5, 0.02], 0.72, 0.06, lvl >= 3 ? C.gold : L.dark));
    for (const x of [-0.27, 0, 0.27]) P(quad(`${name} crenel ${x}`, [x, top + 0.06, 0.012], 0.15, 0.12, L.body));
    P(quad(`${name} barrel`, [0.08, top + 0.14, 0.03], 0.5 + 0.06 * lvl, 0.17 + 0.02 * lvl, C.cannon, { rot: 28 }));
    P(disc(`${name} muzzle`, [0.3 + 0.03 * lvl, top + 0.27 + 0.02 * lvl, 0.035], 0.2 + 0.02 * lvl, '#2B2E36'));
    P(disc(`${name} wheel`, [-0.08, top + 0.04, 0.04], 0.2, C.woodDark));
    P(pic(`${name} bomb`, art.img('items-bomb'), [-0.22, 0.24, 0.04], 0.24));
    if (lvl >= 2) P(pic(`${name} bomb 2`, art.img('items-bomb'), [0.24, 0.22, 0.04], 0.2));
  } else {
    const h = 0.42 + 0.08 * (lvl - 1), top = 0.12 + h;
    P(quad(`${name} body`, [0, 0.12 + h / 2, 0.01], 0.8, h, L.body));
    P(diamond(`${name} roof`, [0, top + 0.08, 0.0], 0.5, 1.75, 0.75, accent));
    P(quad(`${name} door`, [0, 0.24, 0.02], 0.18, 0.26, '#3B2618'));
    P(pic(`${name} shield`, art.img('items-shield'), [0.24, 0.12 + h * 0.6, 0.03], 0.22 + 0.03 * lvl));
    if (lvl >= 2) { P(quad(`${name} pole`, [-0.3, top + 0.3, 0.035], 0.035, 0.55, C.woodDark)); P(quad(`${name} banner`, [-0.18, top + 0.47, 0.036], 0.22, 0.15, accent)); }
    if (lvl >= 3) { P(quad(`${name} trim`, [0, top - 0.04, 0.022], 0.82, 0.05, C.gold)); P(pic(`${name} sword`, art.img('items-sword'), [-0.22, 0.12 + h * 0.6, 0.03], 0.24)); }
  }
  P(words(`${name} stars`, '★'.repeat(lvl), [0, -0.2, 0.05], 0.2, C.gold));
  return tpl(under(g, parts), `the ${TOWERS[type].name} at level ${lvl}; the Kingdom script copies it onto a build spot.`);
}

function optionTemplate(art: Art, name: string, face: string, icon: (parent: string) => SceneObject[]): SceneObject[] {
  const g = group(name);
  const parts = [
    disc(`${name} rim`, [0, 0, 0], 0.8, '#3B2A1E'),
    disc(`${name} face`, [0, 0, 0.01], 0.68, face),
  ];
  const all = under(g, parts);
  all.push(...icon(g.id));
  return tpl(all, `a button of the build ring (${name.replace('Opt ', '')}).`);
}

/** The castle at the bottom of every map; its gate is where the road ends. */
function castle(art: Art, prefix = ''): SceneObject[] {
  const n = (s: string) => `${prefix}${s}`;
  const y = GATE[1];
  const out: SceneObject[] = [
    quad(n('Castle wall'), [0, y - 0.75, 0.2], 5.4, 1.3, C.castle, { ignoreTaps: true, about: 'The castle the raiders want to reach.' }),
    quad(n('Castle wall top'), [0, y - 0.08, 0.21], 5.4, 0.14, C.castleDark, { ignoreTaps: true }),
  ];
  for (let i = 0; i < 9; i++) out.push(quad(n(`Castle crenel ${i + 1}`), [-2.4 + i * 0.6, y + 0.06, 0.205], 0.3, 0.2, C.castle, { ignoreTaps: true }));
  for (const sx of [-1, 1]) {
    const x = sx * 1.7;
    out.push(quad(n(`Castle tower ${sx}`), [x, y - 0.25, 0.3], 1.0, 1.9, C.castle, { ignoreTaps: true }));
    out.push(quad(n(`Castle tower ${sx} band`), [x, y + 0.5, 0.31], 1.06, 0.12, C.castleDark, { ignoreTaps: true }));
    out.push(quad(n(`Castle tower ${sx} window`), [x, y + 0.05, 0.31], 0.16, 0.3, '#2A2F3A', { ignoreTaps: true }));
    out.push(...diamond(n(`Castle tower ${sx} roof`), [x, y + 0.88, 0.29], 0.62, 1.25, 1.1, C.roof).map((o) => Object.assign(o, { ignoreTaps: true })));
    out.push(quad(n(`Castle flag pole ${sx}`), [x, y + 1.55, 0.28], 0.04, 0.55, C.woodDark, { ignoreTaps: true }));
    out.push(quad(n(`Castle flag ${sx}`), [x + 0.14, y + 1.7, 0.28], 0.26, 0.17, C.gold, { ignoreTaps: true }));
  }
  const gate = pic(n('Castle gate'), art.img('tiles-door'), [0, y - 0.35, 0.35], 1.1, { ignoreTaps: true, about: 'The castle gate: every raider that reaches it costs lives.' });
  out.push(gate);
  return out;
}

function tree(name: string, pos: Vec3, s = 1): SceneObject[] {
  const g = group(name, pos, s);
  const sh = disc(`${name} shadow`, [0.05, -0.02, -0.03], 1, '#000000', { opacity: 0.2 });
  sh.scale = [0.85, 0.04, 0.32];
  return under(g, [
    sh,
    quad(`${name} trunk`, [0, 0.18, 0], 0.14, 0.38, C.woodDark),
    disc(`${name} crown`, [0, 0.58, 0.01], 0.78, '#2F7D32'),
    disc(`${name} crown 2`, [-0.12, 0.7, 0.02], 0.5, '#3F9A3C'),
    disc(`${name} light`, [-0.16, 0.78, 0.03], 0.2, '#6CC35A'),
  ]);
}
function bush(name: string, pos: Vec3, s = 1): SceneObject[] {
  const g = group(name, pos, s);
  return under(g, [
    disc(`${name} a`, [-0.14, 0.12, 0], 0.36, '#3E8E3A'),
    disc(`${name} b`, [0.12, 0.14, 0.01], 0.42, '#4CA544'),
    disc(`${name} berry`, [0.1, 0.2, 0.02], 0.08, '#E8475A'),
  ]);
}
function rock(name: string, pos: Vec3, s = 1): SceneObject[] {
  const g = group(name, pos, s);
  const r = disc(`${name} stone`, [0, 0.12, 0], 1, '#8D949C');
  r.scale = [0.5, 0.04, 0.34];
  const h = disc(`${name} light`, [-0.08, 0.17, 0.01], 1, '#B4BBC2');
  h.scale = [0.22, 0.04, 0.13];
  return under(g, [r, h]);
}

const POST: PostSettings = { enabled: true, bloom: 0.15, bloomThreshold: 0.85, vignette: 0.28, saturation: 1.12, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const ORTHO = 8;
/** The battle is seen from a little higher up, so the texts at the top stand clear of the road. */
const PLAY_VIEW = { up: 0.5, half: 8.4 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE08A', dim: '#F1E6CF', panel: 'rgba(52,36,22,0.9)', gold: '#FFC93C' };

/** The map scene: grass, castle, templates and the Kingdom controller (view 1 = the title's living map). */
function mapScene(art: Art, name: string, level: number, view: number, script: { id: string; name: string }, hudId: string): Scene {
  const s = flatScene(name, C.grass, ORTHO, POST);
  s.about = view ? 'The title: a living map where towers hold back an endless parade of raiders.' : 'The battle: the Kingdom script draws the chosen map from the templates and runs the waves, the build ring, towers and guards.';
  s.hud = [hudId];
  if (!view) {
    const cam = s.objects.find((o) => o.kind === 'camera')!;
    cam.position = [0, PLAY_VIEW.up, 10];
    cam.camera!.orthoHeight = PLAY_VIEW.half;
  }
  const objs: SceneObject[] = [
    quad('Grass', [0, 0, -3], 14, 19, C.grass, { ignoreTaps: true, about: 'The meadow.' }),
    quad('Grass shade top', [0, 7.8, -2.95], 14, 3, C.grassDark, { ignoreTaps: true }),
    quad('Grass shade edge', [0, 6.15, -2.95], 14, 0.3, '#5CA741', { ignoreTaps: true }),
    ...castle(art),
  ];
  // ---- templates ----
  objs.push(
    ...tpl([quad('Road edge', [0, 0, 0], 1, ROAD_W + 0.16, C.roadEdge)], 'the dark edge of a stretch of road (the script sizes and turns it).'),
    ...tpl([quad('Road fill', [0, 0, 0], 1, ROAD_W, C.road)], 'a stretch of the dirt road.'),
    ...tpl([disc('Road edge joint', [0, 0, 0], ROAD_W + 0.16, C.roadEdge)], 'the rounded edge where the road turns.'),
    ...tpl([disc('Road fill joint', [0, 0, 0], ROAD_W, C.road)], 'the round middle where the road turns.'),
    ...tpl([quad('Road pebble', [0, 0, 0], 0.12, 0.08, C.pebble)], 'a pebble on the road.'),
    ...tpl([quad('Tuft', [0, 0, 0], 0.22, 0.07, C.tuft)], 'a tuft of grass.'),
    ...tpl(tree('Tree', [0, 0, 0]), 'a tree (the script scatters copies).'),
    ...tpl(bush('Bush', [0, 0, 0]), 'a berry bush.'),
    ...tpl(rock('Rock', [0, 0, 0]), 'a rock.'),
  );
  const spot = group('Build spot');
  const spotRim = disc('Build spot rim', [0, 0, 0], 1, '#7A5A38'); spotRim.scale = [1.0, 0.04, 0.6];
  const spotIn = disc('Build spot dirt', [0, 0.02, 0.01], 1, '#B08A5A'); spotIn.scale = [0.84, 0.04, 0.46];
  objs.push(...tpl(under(spot, [spotRim, spotIn,
    quad('Build spot stone 1', [-0.36, 0.08, 0.02], 0.12, 0.08, '#9AA1A8'), quad('Build spot stone 2', [0.38, -0.06, 0.02], 0.1, 0.07, '#9AA1A8'),
    words('Build spot plus', '+', [0, -0.08, 0.03], 0.32, '#FFF3D6')]), 'an empty build spot: tap it to open the build ring.'));
  for (const t of TOWER_IDS) for (let l = 1; l <= 3; l++) objs.push(...towerTemplate(art, t, l));
  // The pictures stand in front of the button's disc (its face ends at 0.03).
  const arrowIcon = (p: string) => [
    quad('Opt archer shaft', [0, 0, 0.06], 0.42, 0.05, '#F2E2C0', { rot: 45, parent: p }),
    quad('Opt archer head', [0.15, 0.15, 0.07], 0.12, 0.12, '#8D949C', { rot: 45, parent: p }),
    quad('Opt archer fletch', [-0.15, -0.15, 0.07], 0.1, 0.1, '#D2483C', { rot: 45, parent: p }),
  ];
  const iconPic = (id: string, h: number) => (p: string) => [pic(`icon ${id}`, art.img(id), [0, 0, 0.06], h, { parent: p })];
  objs.push(
    ...optionTemplate(art, 'Opt archer', C.archer, arrowIcon),
    ...optionTemplate(art, 'Opt cannon', '#6B7280', iconPic('items-bomb', 0.46)),
    ...optionTemplate(art, 'Opt mage', C.mage, iconPic('items-crystal', 0.46)),
    ...optionTemplate(art, 'Opt guards', C.guards, iconPic('items-shield', 0.44)),
    ...optionTemplate(art, 'Opt upgrade', '#2E9E5B', iconPic('items-star', 0.44)),
    ...optionTemplate(art, 'Opt max', '#8A7A5A', iconPic('items-star', 0.36)),
    ...optionTemplate(art, 'Opt sell', '#C98A2B', iconPic('items-ruby', 0.38)),
  );
  const price = words('Opt price', '', [0, 0, 0], 0.46, '#FFFFFF');
  objs.push(...tpl([price, quad('Opt price plate', [0, 0, -0.02], 0.9, 0.4, '#2A1E1A', { parent: price.id })], 'the price under a build-ring button.'));
  objs.push(...tpl([disc('Range ring', [0, 0, 0], 1, '#FFFFFF', { opacity: 0.16 })], 'how far the chosen tower reaches.'));
  // Raiders, guards and shots.
  objs.push(
    ...tpl([animated('Slime', art, [['hop', 'slime-hop'], ['defeat', 'slime-defeat']], [0, 0, 0], 0.5)], 'a slime raider (tinted and sized per kind: bog slime, dashling, iron slime, the slime king).'),
    ...tpl([animated('Bat', art, [['fly', 'bat-fly']], [0, 0, 0], 0.5)], 'a night bat: flies over the guards, out of the cannons\' reach.'),
    ...tpl([animated('Guard', art, [['idle', 'hero-idle'], ['run', 'hero-run']], [0, 0, 0], 0.48)], 'a guard from a Guard post.'),
    ...tpl([pic('Shield badge', art.img('items-shield'), [0, 0, 0], 0.26)], 'the shield an iron slime carries.'),
    ...tpl([pic('Crown star', art.img('items-star'), [0, 0, 0], 0.34)], 'the slime king\'s star.'),
    ...tpl([quad('Bar back', [0, 0, 0], 0.62, 0.1, '#2A1E1A')], 'the dark back of a raider\'s life bar.'),
    ...tpl([quad('Bar fill', [0, 0, 0], 0.56, 0.06, '#6BE34A')], 'the coloured part of a raider\'s life bar.'),
    ...tpl([quad('Guard bar back', [0, 0, 0], 0.42, 0.08, '#1E2A3A')], 'the back of a guard\'s life bar.'),
    ...tpl([quad('Guard bar fill', [0, 0, 0], 0.36, 0.05, '#5CB8FF')], 'a guard\'s life bar.'),
    ...tpl(under(group('Arrow'), [quad('Arrow shaft', [0, 0, 0], 0.36, 0.04, '#F2E2C0'), quad('Arrow head', [0.18, 0, 0.01], 0.09, 0.09, '#8D949C', { rot: 45 }), quad('Arrow fletch', [-0.17, 0, 0.01], 0.08, 0.08, '#D2483C', { rot: 45 })]), 'an arrow in flight.'),
    ...tpl([disc('Cannonball', [0, 0, 0], 0.22, '#2B2E36')], 'a cannon ball (lobbed, splashes where it lands).'),
    ...tpl(under(group('Magic bolt'), [disc('Magic bolt glow', [0, 0, 0], 0.3, '#B07CFF', { opacity: 0.7 }), disc('Magic bolt core', [0, 0, 0.01], 0.14, '#FFFFFF')]), 'a wizard\'s bolt.'),
    ...tpl([animated('Boom', art, [['boom', 'explosion']], [0, 0, 0], 0.9)], 'a cannon ball bursting.'),
  );
  const flag = group('Wave flag');
  objs.push(...tpl(under(flag, [
    disc('Wave flag base', [0, -0.02, 0], 0.4, '#5A3A22'),
    quad('Wave flag pole', [0, 0.45, 0.01], 0.06, 0.95, C.woodDark),
    quad('Wave flag cloth', [0.26, 0.76, 0.02], 0.48, 0.32, '#D2483C'),
    words('Wave flag mark', '!', [0.26, 0.7, 0.03], 0.3, '#FFFFFF'),
  ]), 'the war flag at the road\'s entrance: tap it to call the next wave early for bonus gold.'));
  const timer = words('Flag timer', '', [0, 0, 0], 0.5, '#FFFFFF');
  objs.push(...tpl([timer, quad('Flag timer plate', [0, 0, -0.02], 0.62, 0.42, '#2A1E1A', { parent: timer.id })], 'the countdown under the war flag.'));

  if (!view) {
    const hint = quad('Build hint', [0, -0.95, 5], 5.6, 1.44, '#2A1E1A', { visible: false, ignoreTaps: true, about: 'How to begin: the script shows it for a few seconds before the first wave.' });
    objs.push(hint, words('Build hint line 1', 'Tap a spot to build ·', [0, 0.32, 0.02], 0.64, '#FFE9A8', hint.id), words('Build hint line 2', 'tap the flag to start', [0, -0.32, 0.02], 0.64, '#FFE9A8', hint.id));
  }

  const ctrl = newObject('group', 'Kingdom', [0, 0, 0]);
  ctrl.about = view ? 'Runs the title\'s living map.' : 'Runs the battle: the Kingdom script. The HUD buttons call its callWave and toggleSpeed.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level, view })];
  objs.push(ctrl);
  s.objects.push(...objs);
  return s;
}

export function kingdomGuardProject(): Project {
  const p = newProject('Kingdom Guard', '2d');
  p.example = 'kingdomguard';
  p.settings.ui = { theme: 'storybook', primary: '#3FA34D', accent: '#FFC93C', text: '#FFFFFF', panel: 'rgba(52,36,22,0.92)', radius: 14 };
  const art = makeArt();
  const lockArt = art.img('interface-lock');
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('gold', 0), newVariable('lives', LIVES), newVariable('wave', 0), newVariable('waves', 0),
    newVariable('speed', 1), newVariable('flagUp', false), newVariable('bonus', 0),
    // A game feed's score: 10 a raider beaten, 25 a life left when the map is held (set only in a feed run).
    newVariable('score', 0),
  ];

  const script = newScript('Kingdom', 'developer', KINGDOM_GUARD_SOURCE);
  script.steps = [
    'Draw the chosen map: grass tufts, the road (edge, fill and round joints), trees, bushes and rocks, the build spots and the war flag at the road\'s entrance.',
    'Waves: the flag counts down to the next wave; tap it to call the wave early for bonus gold. Raiders (bog slimes, dashlings, iron slimes, night bats, the slime king) walk the road with life bars.',
    'Tap an empty spot: a ring of four buttons (Archers, Bombard, Wizard, Guards) with prices; tap one to build. Tap a tower: upgrade (three levels) or sell for 60% of what it cost; the range shows as a ring.',
    'Archers and wizards shoot the raider furthest along the road (fliers too); bombards lob splashing balls at the ground; armour stops most of an arrow or ball but not magic. Guards step onto the road, hold raiders and fight; fliers pass over them.',
    'Every raider pays gold; one reaching the gate costs lives. Win when every wave is beaten: three stars with 18 lives, two with 10. The best is saved per map.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this map (0 = the chosen one)', value: 0, min: 0, max: KG_LEVELS.length, step: 1 },
    { key: 'view', label: 'Title showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
  ];
  script.notes = ['Needs code: path following, targeting, the build ring and guards blocking raiders are more than rules can express.'];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each map tile from the saved progress.', 'Tap an open map to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: KG_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Guard HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '❤ {lives}   🪙 {gold}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    // At the right: the war flag stands near the middle.
    el({ type: 'text', text: 'Wave {wave}/{waves}', anchor: 'top', align: 'right', size: 'normal', color: '#FFE08A' }),
    el({ type: 'button', text: '▶▶ ×{speed}', anchor: 'bottom', align: 'left', style: 'ghost', size: 'small', actions: [act('callScript', { target: 'Kingdom', method: 'toggleSpeed' })] }),
    el({ type: 'button', text: '⚑\u00A0Wave\u00A0now\u00A0+{bonus}', anchor: 'bottom', align: 'right', color: '#D2483C', size: 'small', showWhen: { name: 'flagUp', op: 'eq', value: true }, actions: [act('callScript', { target: 'Kingdom', method: 'callWave' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Map {level} · {levelName}', anchor: 'center', color: '#FFE08A' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Kingdom Guard', COLORS);
  const menuScreen = startScreen({
    title: 'KINGDOM GUARD', tagline: 'Hold the road, save the castle', c: COLORS,
    howTo: [
      'Tap a build spot, then pick Archers, Bombard, Wizard or Guards',
      'Tap a tower to upgrade or sell it · fliers skip guards',
      'Tap the war flag to call a wave early for gold',
    ],
    play: { label: 'Play', scene: 'Levels' }, best: '★ {totalStars} / {maxStars}',
  });
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const play = mapScene(art, 'Play', 0, 0, script, hud.id);
  play.rules = [
    saveProgressRule(),
    rule('Gate in danger', 'battle', [when('varCompare', { name: 'lives', op: 'lte', value: 5 }), when('varCompare', { name: 'lives', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.5, seconds: 0.8 })], 'Five lives or fewer: the edges of the screen darken.'),
    rule('Fanfare', 'battle', [when('sceneStart')], [act('playSound', { preset: 'select', volume: 0.5 })]),
  ];
  const menu = mapScene(art, 'Menu', 5, 1, script, menuScreen.id);
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the title can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: KG_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const tiles = levelTiles(KG_LEVELS.map((_, i) => String(i + 1)), {
    w: 2.0, h: 2.0, gap: 0.28, cols: 3, center: [0, 0.5], edge: '#F1E6CF', label: '#FFFFFF', stars: '#FFE27A', info: '#F1E6CF',
    labelSize: 0.62, starsSize: 0.34, infoSize: 0.24, labelY: 0.42, starsY: -0.36, infoY: -0.68,
    sub: { color: '#FFF3D6', size: 0.2, y: 0.02 },
  }, lockArt.asset.id, KG_LEVELS.map((L) => L.name));
  const decor: SceneObject[] = [
    quad('Levels grass', [0, 0, -3], 8.2, 17, C.grass, { ignoreTaps: true }),
    quad('Levels road', [0, -4.2, -2.5], 1.0, 2.6, C.road, { ignoreTaps: true }),
    ...castle(art, 'Levels '),
    ...tree('Levels tree 1', [-3.1, 4.9, -1], 1.1), ...tree('Levels tree 2', [3.0, 5.1, -1], 1.0), ...bush('Levels bush', [-2.9, -3.9, -1], 1.2), ...rock('Levels rock', [2.9, -3.8, -1], 1.2),
  ];
  for (const o of decor) o.ignoreTaps = true;
  const levels = levelsScene(C.grass, ORTHO, POST, tiles, picker, { count: KG_LEVELS.length, playScene: 'Play', tileColor: '#3FA34D', doneColor: '#5FA8D3', lockedColor: '#55603F', perfectColor: '#D9A21B' }, levelsHudScreen.id, decor);

  p.assets = [...art.all()];
  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
