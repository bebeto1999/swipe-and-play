/**
 * Pour Sort: the calm liquid-sorting puzzle in portrait. Glass tubes hold four layers of coloured
 * liquid. Tap a tube to pick it up, tap another to pour: the top colour runs over (every layer of it
 * that fits) when the other tube is empty or shows the same colour on top. A tube that holds four of
 * one colour corks itself; the level is done when every colour has its own tube. The tube lifts,
 * swings over and tilts, a stream runs down and the layers drain and rise.
 *
 * Twenty levels from 3 colours in 5 tubes to 12 colours in 14 tubes. Each one is a shuffle from a
 * fixed seed (makeLevel), so the game always deals the same puzzles; the test solves every one of
 * them with a search. Undo as often as you like and one extra empty tube per level; three stars for
 * solving it without either. Progress and stars are saved (the shared level picker).
 *
 * Built like the other examples: hidden templates (glass, rim, liquid layer, stream, cork) spawned
 * and posed every frame by one developer script ("Pour sort"); the level select is the shared Level
 * picker; HUD, pause and results are screens; the Undo and +Tube buttons call the script.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { blockTileArt, packImage } from './kit';

/** Layers a tube holds. */
export const CAP = 4;
/** Height of one layer, glass width, the empty bit at the bottom and the neck above the top layer. */
export const UNIT = 0.52;
export const GLASS_W = 0.62;
export const BOTTOM_PAD = 0.1;
export const NECK = 0.3;
export const TUBE_H = BOTTOM_PAD + CAP * UNIT + NECK;
/** How high a picked-up tube rises, and the pour timings (s). */
export const LIFT = 0.45;
export const MOVE_TIME = 0.2;
export const POUR_TIME = 0.14;

export const LIQUIDS = ['#FF4D5E', '#FF9A3C', '#FFD93D', '#9BE15D', '#2EC27E', '#2CD3C7', '#4DB8FF', '#3D5BFF', '#9B5CFF', '#FF6FC8', '#A8693A', '#C9D1DC'];
export const LIQUID_NAMES = ['cherry', 'orange', 'lemon', 'lime', 'mint', 'teal', 'sky', 'ocean', 'grape', 'pink', 'cocoa', 'cloud'];

/** A level: tubes as colour indices from the bottom up (empty tubes are []). */
export interface PourLevel { name: string; tubes: number[][]; colors: number }

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deals a level: `colors` colours, four layers each, shuffled into full tubes, plus `empties` empty
 * tubes. Shuffles again (same seed, next round) while a tube starts out already sorted or nearly so.
 */
export function makeLevel(name: string, colors: number, empties: number, seed: number): PourLevel {
  const r = rng(seed);
  for (let round = 0; ; round++) {
    const units: number[] = [];
    for (let c = 0; c < colors; c++) for (let k = 0; k < CAP; k++) units.push(c);
    for (let i = units.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [units[i], units[j]] = [units[j], units[i]]; }
    const tubes: number[][] = [];
    for (let t = 0; t < colors; t++) tubes.push(units.slice(t * CAP, t * CAP + CAP));
    const tooEasy = tubes.some((t) => new Set(t).size === 1 || (t[1] === t[2] && t[2] === t[3]));
    if (!tooEasy || round > 50) {
      for (let e = 0; e < empties; e++) tubes.push([]);
      return { name, tubes, colors };
    }
  }
}

/** The twenty levels: more colours (and tubes) as you go. */
export const POUR_SPECS: Array<{ name: string; colors: number; empties: number; seed: number }> = [
  { name: 'First Pour', colors: 3, empties: 2, seed: 11 },
  { name: 'Four Flavours', colors: 4, empties: 2, seed: 23 },
  { name: 'Fruit Bar', colors: 5, empties: 2, seed: 37 },
  { name: 'Lemonade Stand', colors: 5, empties: 2, seed: 41 },
  { name: 'Six Pack', colors: 6, empties: 2, seed: 53 },
  { name: 'Tea Party', colors: 6, empties: 2, seed: 67 },
  { name: 'Rainbow Row', colors: 7, empties: 2, seed: 71 },
  { name: 'Potion Shelf', colors: 7, empties: 2, seed: 83 },
  { name: 'Lab Bench', colors: 8, empties: 2, seed: 97 },
  { name: 'Juice Bar', colors: 8, empties: 2, seed: 101 },
  { name: 'Night Market', colors: 9, empties: 2, seed: 113 },
  { name: 'Ink Wells', colors: 9, empties: 2, seed: 127 },
  { name: 'Ten Tubes', colors: 10, empties: 2, seed: 131 },
  { name: 'Smoothie Storm', colors: 10, empties: 2, seed: 149 },
  { name: 'Alchemist', colors: 11, empties: 2, seed: 151 },
  { name: 'Paint Shop', colors: 11, empties: 2, seed: 163 },
  { name: 'Grand Bar', colors: 12, empties: 2, seed: 173 },
  { name: 'Prism', colors: 12, empties: 2, seed: 181 },
  { name: 'Mad Scientist', colors: 12, empties: 2, seed: 191 },
  { name: 'Master Mixer', colors: 12, empties: 2, seed: 199 },
];

export const POUR_LEVELS: PourLevel[] = POUR_SPECS.map((s) => makeLevel(s.name, s.colors, s.empties, s.seed));
/** A run in a game feed sorts the first four levels (the whole game is far longer than a feed run). */
export const FEED_LEVELS = 4;

export const POUR_SORT_SOURCE = `// Pour sort: tap a tube, then another, to pour the top colour across. The tubes are arrays of
// colour indices from the bottom up; the look (glass, layers, stream) is posed every frame from
// each tube's pose (x, y of its bottom, tilt) so a pour can lift, swing, tilt and drain smoothly.
const LEVELS = __LEVELS__;
const LIQUIDS = ${JSON.stringify(LIQUIDS)};
const CAP = ${CAP}, UNIT = ${UNIT}, PAD = ${BOTTOM_PAD}, H = ${TUBE_H}, LIFT = ${LIFT}, MOVE = ${MOVE_TIME}, POUR = ${POUR_TIME};
/** Levels in one run of a game feed (the whole game is far longer than a feed run). */
const FEED_LEVELS = ${FEED_LEVELS};
${PROGRESS_JS}
// ---------- the rules (pure) ----------
function top(t) { return t.length ? t[t.length - 1] : -1; }
function runOf(t) { if (!t.length) return 0; const c = top(t); let n = 0; for (let i = t.length - 1; i >= 0 && t[i] === c; i--) n++; return n; }
/** How many layers would pour from a to b (0 = not allowed). */
function pourAmount(tubes, a, b) {
  if (a === b) return 0;
  const A = tubes[a], B = tubes[b];
  if (!A || !B || !A.length || B.length >= CAP) return 0;
  if (B.length && top(B) !== top(A)) return 0;
  return Math.min(runOf(A), CAP - B.length);
}
function isDone(t) { return t.length === CAP && t.every((x) => x === t[0]); }
function solved(tubes) { return tubes.every((t) => t.length === 0 || isDone(t)); }
function anyMove(tubes) { for (let a = 0; a < tubes.length; a++) for (let b = 0; b < tubes.length; b++) if (pourAmount(tubes, a, b)) return true; return false; }

// ---------- layout ----------
function layout(st) {
  const n = st.tubes.length;
  const rows = n > 7 ? 2 : 1;
  const perRow = Math.ceil(n / rows);
  const gap = Math.min(1.18, 7.3 / perRow);
  const out = [];
  for (let i = 0; i < n; i++) {
    const row = rows === 1 ? 0 : (i < perRow ? 0 : 1);
    const k = row === 0 ? i : i - perRow;
    const inRow = row === 0 ? Math.min(perRow, n) : n - perRow;
    out.push({ x: (k - (inRow - 1) / 2) * gap, y: rows === 1 ? -1.7 : (row === 0 ? 0.55 : -4.25) });
  }
  st.gap = gap;
  st.rows = rows;
  return out;
}

// ---------- drawing ----------
function spawnTube(st, game, i) {
  const home = st.homes[i];
  const T = { i, x: home.x, y: home.y - 3, a: 0, glass: game.spawn("Tube glass", [home.x, home.y, 0]), rim: game.spawn("Tube rim", [home.x, home.y, 0.1]),
    back: game.spawn("Tube back", [home.x, home.y, -0.1]), cork: null, units: [], fill: [] };
  st.T.push(T);
  // Fly in from below, one after another.
  T.tw = { from: [home.x, home.y - 3, 0], to: [home.x, home.y, 0], t: 0, d: 0.35, delay: 0.05 * i };
  syncUnits(st, game, T);
  return T;
}
/** Keeps one layer actor per layer of liquid, coloured to match. */
function syncUnits(st, game, T) {
  const t = st.tubes[T.i];
  while (T.units.length < t.length) { T.units.push(game.spawn("Liquid", [T.x, T.y, 0.02])); T.fill.push(1); }
  while (T.units.length > t.length) { const u = T.units.pop(); T.fill.pop(); if (u) u.destroy(); }
  T.units.forEach((u, k) => { if (u) u.setColor(LIQUIDS[t[k]]); });
}
function rot(a, x, y) { const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c - y * s, x * s + y * c]; }
function pose(st, T) {
  const at = (ly) => { const p = rot(T.a, 0, ly); return [T.x + p[0], T.y + p[1]]; };
  const g = at(H / 2);
  if (T.glass) { T.glass.setPosition(g[0], g[1], 0.05); T.glass.setRotation(0, 0, T.a); }
  if (T.back) { T.back.setPosition(g[0], g[1], -0.1); T.back.setRotation(0, 0, T.a); }
  const m = at(H);
  if (T.rim) { T.rim.setPosition(m[0], m[1], 0.1); T.rim.setRotation(0, 0, T.a); }
  if (T.cork) { const c = at(H + 0.05); T.cork.setPosition(c[0], c[1], 0.12); T.cork.setRotation(0, 0, T.a); }
  let level = PAD;
  T.units.forEach((u, k) => {
    const h = Math.max(0.001, T.fill[k] ?? 1);
    const p = at(level + h * UNIT / 2);
    level += h * UNIT;
    if (u) { u.setPosition(p[0], p[1], 0.02); u.setRotation(0, 0, T.a); u.setScale(1, h, 1); }
  });
}
function mouth(T) { const p = rot(T.a, 0, H); return [T.x + p[0], T.y + p[1]]; }

// ---------- a pour ----------
function select(st, game, i) {
  st.sel = i;
  const T = st.T[i];
  T.tw = { from: [T.x, T.y, T.a], to: [st.homes[i].x, st.homes[i].y + LIFT, 0], t: 0, d: 0.12, delay: 0 };
  game.sound("click", 0.5);
}
function drop(st, game, i, sound) {
  const T = st.T[i];
  T.tw = { from: [T.x, T.y, T.a], to: [st.homes[i].x, st.homes[i].y, 0], t: 0, d: 0.12, delay: 0 };
  if (sound) game.sound("click", 0.25);
}
function shake(st, game, i) {
  const T = st.T[i], h = st.homes[i];
  T.tw = { from: [T.x, T.y, 0], to: [h.x, h.y, 0], t: 0, d: 0.3, delay: 0, wobble: true };
  game.sound("fail", 0.4); game.vibrate(15);
}

function pour(st, game, a, b) {
  const n = pourAmount(st.tubes, a, b);
  if (!n) return 0;
  st.history.push(st.tubes.map((t) => t.slice()));
  const color = top(st.tubes[a]);
  const A = st.T[a], B = st.T[b];
  // The model changes now; the look catches up over the animation.
  for (let k = 0; k < n; k++) { st.tubes[a].pop(); st.tubes[b].push(color); }
  st.moves++;
  game.set("moves", st.moves);
  for (let k = 0; k < n; k++) { B.units.push(game.spawn("Liquid", [B.x, B.y, 0.02])); B.fill.push(0); }
  B.units.forEach((u, k) => { if (u && k >= B.units.length - n) u.setColor(LIQUIDS[color]); });
  // Where the pouring tube goes: its mouth just above the other's, tilted towards it.
  const side = A.x <= B.x ? -1 : 1;
  const tilt = side < 0 ? -72 : 72;
  const mo = rot(tilt, 0, H);
  const target = [B.x - mo[0] + side * 0.05, B.y + H + 0.38 - mo[1]];
  A.tw = null;
  st.anim = { a, b, n, color, t: 0, phase: 0, from: [A.x, A.y, A.a], to: [target[0], target[1], tilt] };
  st.busy = true;
  game.sound("whoosh", 0.4);
  return n;
}

function stepAnim(st, game, dt) {
  const an = st.anim;
  if (!an) return;
  const A = st.T[an.a], B = st.T[an.b];
  an.t += dt;
  const ease = (k) => 1 - Math.pow(1 - Math.min(1, k), 3);
  if (an.phase === 0) {
    const k = ease(an.t / MOVE);
    A.x = an.from[0] + (an.to[0] - an.from[0]) * k; A.y = an.from[1] + (an.to[1] - an.from[1]) * k; A.a = an.from[2] + (an.to[2] - an.from[2]) * k;
    if (an.t >= MOVE) { an.phase = 1; an.t = 0; game.sound("pop", 0.35); }
  } else if (an.phase === 1) {
    const k = Math.min(1, an.t / (POUR * an.n));
    // Source layers drain from the top, target layers rise from their surface.
    const total = A.units.length;
    for (let j = 0; j < an.n; j++) {
      const s = Math.max(0, Math.min(1, k * an.n - j));
      const ai = total - 1 - j;
      if (ai >= 0) A.fill[ai] = 1 - s;
      const bi = B.units.length - an.n + j;
      if (bi >= 0) B.fill[bi] = s;
    }
    const m = mouth(A);
    const surface = B.y + PAD + (B.units.length - an.n + k * an.n) * UNIT;
    if (st.stream) {
      st.stream.show(); st.stream.setColor(LIQUIDS[an.color]);
      st.stream.setPosition(m[0], (m[1] + surface) / 2, 0.05);
      st.stream.setScale(1, Math.max(0.05, m[1] - surface), 1);
    }
    if (game.time - st.lastGlug > 0.12) { st.lastGlug = game.time; game.sound("pop", 0.15); }
    if (k >= 1) {
      an.phase = 2; an.t = 0;
      for (let j = 0; j < an.n; j++) { const u = A.units.pop(); A.fill.pop(); if (u) u.destroy(); }
      if (st.stream) st.stream.hide();
      B.fill = B.fill.map(() => 1);
      const p = mouth(B);
      game.burst([p[0], p[1] - 0.2, 0.3], { color: LIQUIDS[an.color], color2: "#FFFFFF", count: 8, speed: 1.6, size: 0.08, gravity: 3, life: 0.5 });
      an.from = [A.x, A.y, A.a];
    }
  } else {
    const h = st.homes[an.a], k = ease(an.t / MOVE);
    A.x = an.from[0] + (h.x - an.from[0]) * k; A.y = an.from[1] + (h.y - an.from[1]) * k; A.a = an.from[2] * (1 - k);
    if (an.t >= MOVE) { A.x = h.x; A.y = h.y; A.a = 0; st.anim = null; st.busy = false; afterPour(st, game, an); }
  }
}

function cork(st, game, i) {
  const T = st.T[i];
  if (T.cork) return;
  T.cork = game.spawn("Cork", [T.x, T.y + H, 0.12]);
  if (T.cork) { T.cork.setScale(0.01, 0.01, 1); game.tween(T.cork, { scale: [1, 1, 1] }, 0.3, { ease: "back" }); }
  const m = mouth(T), col = LIQUIDS[st.tubes[i][0]];
  game.burst([m[0], m[1], 0.4], { color: col, color2: "#FFFFFF", count: 30, speed: 3.5, shape: "star" });
  game.popText("Sorted!", [m[0], m[1] + 0.6, 0.5], { color: col, size: 0.45 });
  game.sound("coin", 0.7); game.vibrate(20);
  if (T.glass) T.glass.flash("#FFFFFF", 0.2);
}

function afterPour(st, game, an) {
  if (isDone(st.tubes[an.b])) cork(st, game, an.b);
  if (solved(st.tubes)) { win(st, game); return; }
  if (!anyMove(st.tubes)) {
    game.popText(st.extraUsed ? "Stuck! Undo a few pours" : "Stuck! Undo or add a tube", [0, 3.6, 0.5], { color: "#E0267D", size: 0.58, life: 2 });
    game.sound("fail", 0.4);
  }
}

function win(st, game) {
  if (st.over) return;
  st.over = true;
  const stars = 1 + (st.extraUsed ? 0 : 1) + (st.undos ? 0 : 1);
  const levelNo = st.levelNo;
  const best = recordLevel(game, levelNo, stars, st.moves, st.moves + " pours", true);
  game.set("won", true);
  game.set("resultStars", starLine(stars));
  game.set("resultTitle", stars === 3 ? "Perfect pour!" : "Sorted!");
  game.set("resultLine1", st.moves + " pours" + (best ? "  · best!" : ""));
  game.set("resultLine2", (st.extraUsed ? "Extra tube used ✗" : "No extra tube ✓") + "   ·   " + (st.undos ? st.undos + " undo" + (st.undos > 1 ? "s" : "") + " ✗" : "No undo ✓"));
  game.set("canNext", levelNo < (game.feed.mode ? FEED_LEVELS : LEVELS.length));
  // A game feed's score: the stars of the run so far.
  if (game.feed.mode) game.set("totalStars", (Number(game.get("totalStars")) || 0) + stars);
  game.sound("clear", 0.9);
  game.wait(0.3, () => game.sound("cheer", 0.7));
  game.flash("#FFFFFF", 0.2);
  game.postPulse({ bloom: 1.1 }, 0.8);
  st.T.forEach((T, k) => game.wait(0.05 * k, () => { const m = mouth(T); game.burst([m[0], m[1], 0.5], { color: "#FFFFFF", color2: "#FFD93D", count: 14, speed: 3, shape: "star" }); }));
  game.wait(1.4, () => game.showScreen("Results"));
}

/** Shows the shelf (or the two shelves) the tubes stand on. */
function shelves(st, game) {
  const two = st.rows === 2;
  for (const [n, on] of [["Shelf top", two], ["Shelf low", two], ["Shelf single", !two]]) { const s = game.find(n); if (s) { if (on) s.show(); else s.hide(); } }
}

function relayout(st, game) {
  st.homes = layout(st);
  shelves(st, game);
  st.T.forEach((T, i) => { T.tw = { from: [T.x, T.y, T.a], to: [st.homes[i].x, st.homes[i].y, 0], t: 0, d: 0.3, delay: 0 }; });
}

function tubeAt(st, w) {
  if (!w) return -1;
  let best = -1, bd = 1e9;
  st.homes.forEach((h, i) => {
    const dx = Math.abs(w[0] - h.x);
    if (dx > st.gap / 2 + 0.05) return;
    if (w[1] < h.y - 0.5 || w[1] > h.y + H + LIFT + 0.6) return;
    if (dx < bd) { bd = dx; best = i; }
  });
  return best;
}

function tap(st, game, i) {
  if (st.over || st.busy) return;
  if (i < 0) { if (st.sel >= 0) { drop(st, game, st.sel, true); st.sel = -1; } return; }
  if (st.sel < 0) {
    if (!st.tubes[i].length || isDone(st.tubes[i])) { shake(st, game, i); return; }
    select(st, game, i);
    return;
  }
  const a = st.sel;
  st.sel = -1;
  if (a === i) { drop(st, game, a, true); return; }
  if (!pour(st, game, a, i)) { drop(st, game, a, false); shake(st, game, i); const full = st.tubes[i].length >= CAP, x = st.homes[i].x; game.popText(full ? "Full" : "Colours don't match", [full ? x : Math.max(-1.4, Math.min(1.4, x)), st.homes[i].y + H + 0.7, 0.5], { color: "#E0267D", size: 0.56 }); }
}

// ---------- the feed's preview ----------

/** A depth-first search for a way to sort the tubes: [from, to] pours, or null. Small levels only (the preview). */
function solve(tubes) {
  const seen = new Set(), path = [];
  const key = (ts) => ts.map((t) => t.join(".")).sort().join("|");
  function dfs(ts, depth) {
    if (solved(ts)) return true;
    if (depth > 60 || seen.size > 20000) return false;
    const k = key(ts);
    if (seen.has(k)) return false;
    seen.add(k);
    const moves = [];
    for (let a = 0; a < ts.length; a++) for (let b = 0; b < ts.length; b++) {
      const n = pourAmount(ts, a, b);
      if (!n || isDone(ts[a]) || (!ts[b].length && runOf(ts[a]) === ts[a].length)) continue;
      moves.push([a, b, n, (ts[b].length ? 2 : 0) + (ts[b].length + n === CAP ? 3 : 0) + (n === runOf(ts[a]) ? 1 : 0)]);
    }
    moves.sort((x, y) => y[3] - x[3]);
    for (const [a, b, n] of moves) {
      const next = ts.map((t) => t.slice());
      for (let i = 0; i < n; i++) next[b].push(next[a].pop());
      path.push([a, b]);
      if (dfs(next, depth + 1)) return true;
      path.pop();
    }
    return false;
  }
  return dfs(tubes.map((t) => t.slice()), 0) ? path : null;
}
/** The feed's preview card plays itself: it taps out a solution, one pour at a time. */
function demoStep(st, game, dt) {
  if (st.over || st.busy || st.anim) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  if (!st.plan) st.plan = solve(st.tubes) || [];
  const next = st.plan[0];
  if (!next) return;
  if (st.sel < 0) { tap(st, game, next[0]); st.botWait = 0.45; return; }
  st.plan.shift();
  tap(st, game, next[1]);
  st.botWait = 0.5 + Math.random() * 0.3;
}

behaviour("Pour sort", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const count = LEVELS.length;
    const levelNo = Math.max(1, Math.min(count, Math.floor(Number(st.level || game.get("level") || 1))));
    const L = LEVELS[levelNo - 1];
    st.levelNo = levelNo; st.L = L;
    st.tubes = L.tubes.map((t) => t.slice());
    st.T = []; st.sel = -1; st.busy = false; st.anim = null; st.over = false;
    st.moves = 0; st.undos = 0; st.extraUsed = false; st.history = []; st.lastGlug = -1;
    game.set("level", levelNo); game.set("levelName", L.name); game.set("moves", 0); game.set("won", false); game.set("canNext", false);
    game.set("extraLeft", 1);
    st.plan = null; st.botWait = 0.9;
    const scr = game.screen, aspect = scr && scr.height > 0 ? scr.width / scr.height : 390 / 844;
    game.fitWidth(Math.max(7.8, 16.4 * aspect));
    st.homes = layout(st);
    shelves(st, game);
    st.tubes.forEach((_, i) => spawnTube(st, game, i));
    st.stream = game.spawn("Stream", [0, 30, 0]);
    if (st.stream) st.stream.hide();
    st.tubes.forEach((t, i) => { if (isDone(t)) cork(st, game, i); });
    game.wait(0.4, () => game.popText(L.name, [0, 3.5, 0.5], { color: "#E0267D", size: 0.8, life: 1.4 }));
    me.undo = () => {
      if (st.over || st.busy) return;
      if (!st.history.length) { game.popText("Nothing to undo", [0, 3.6, 0.5], { color: "#E0267D", size: 0.6 }); game.sound("fail", 0.3); return; }
      if (st.sel >= 0) { drop(st, game, st.sel, false); st.sel = -1; }
      st.tubes = st.history.pop();
      st.undos++; st.moves = Math.max(0, st.moves - 1);
      game.set("moves", st.moves); game.set("undos", st.undos);
      st.T.forEach((T) => { syncUnits(st, game, T); T.fill = T.units.map(() => 1); if (T.cork && !isDone(st.tubes[T.i])) { T.cork.destroy(); T.cork = null; } });
      game.sound("whoosh", 0.5);
    };
    me.addTube = () => {
      if (st.over || st.busy) return;
      if (st.extraUsed) { game.popText("One extra tube per level", [0, 3.6, 0.5], { color: "#E0267D", size: 0.6 }); game.sound("fail", 0.3); return; }
      st.extraUsed = true;
      game.set("extraLeft", 0);
      st.tubes.push([]);
      st.history = st.history.map((h) => h.concat([[]]));
      relayout(st, game);
      const T = spawnTube(st, game, st.tubes.length - 1);
      T.tw.delay = 0.1;
      game.sound("place", 0.6);
      game.popText("+1 tube", [st.homes[T.i].x, st.homes[T.i].y + H + 0.6, 0.5], { color: "#3FA34D", size: 0.6 });
    };
    st.core = { pourAmount, solved, anyMove, isDone, tap: (i) => tap(st, game, i), homes: () => st.homes };
    game.set("undos", 0);
  },
  update(me, game, dt) {
    const st = this;
    for (const T of st.T) {
      const tw = T.tw;
      if (tw && !(st.anim && st.anim.a === T.i)) {
        if (tw.delay > 0) tw.delay -= dt;
        else {
          tw.t += dt;
          const k = Math.min(1, tw.t / tw.d), e = 1 - Math.pow(1 - k, 3);
          T.x = tw.from[0] + (tw.to[0] - tw.from[0]) * e; T.y = tw.from[1] + (tw.to[1] - tw.from[1]) * e;
          T.a = tw.from[2] + (tw.to[2] - tw.from[2]) * e;
          if (tw.wobble) T.x += Math.sin(k * Math.PI * 6) * 0.12 * (1 - k);
          if (k >= 1) T.tw = null;
        }
      }
    }
    stepAnim(st, game, dt);
    for (const T of st.T) pose(st, T);
    if (game.feed.mode === "preview") demoStep(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) { const st = this; if (game.feed.mode === "preview") return; tap(st, game, tubeAt(st, p && p.world)); },
  },
});
`.replace('__LEVELS__', JSON.stringify(POUR_LEVELS));

// ---------- the project ----------

const C = { bg: '#14203A', shelf: '#22355C', shelfEdge: '#3B5A8F', gold: '#FFD93D' };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#BFE6FF', dim: '#9FB6D6', panel: 'rgba(14,24,46,0.9)', gold: C.gold };
export const POUR_POST: PostSettings = { enabled: true, bloom: 0.45, bloomThreshold: 0.6, vignette: 0.35, saturation: 1.15, contrast: 1, brightness: 1.02, fringing: 0, sharpen: 0.1 };
const ORTHO = 8.2;

function template(o: SceneObject): SceneObject { o.visible = false; o.position = [40, 40, 0]; return o; }

export function pourSortProject(): Project {
  const p = newProject('Pour Sort', '2d');
  p.example = 'poursort';
  p.settings.ui = { theme: 'candy', primary: '#4DB8FF', accent: '#FF6FC8', text: '#FFFFFF', panel: 'rgba(22,36,66,0.92)', radius: 18 };
  const tileArt = blockTileArt(), lockArt = packImage('interface-lock');
  p.assets = [tileArt, lockArt];
  p.variables = [...progressVariables(), newVariable('levelName', ''), newVariable('moves', 0), newVariable('undos', 0), newVariable('extraLeft', 1)];

  const script = newScript('Pour sort', 'developer', POUR_SORT_SOURCE);
  script.steps = [
    'Set out the tubes of the chosen level (one or two rows) from the hidden templates.',
    'Tap a tube to pick it up; tap another to pour. The top colour pours when the other tube is empty or has the same colour on top, as many layers as fit.',
    'The picked-up tube swings over, tilts, and a stream runs down while its layers drain and the other tube fills.',
    'A tube with four layers of one colour gets a cork. When every colour has its own tube, the level is solved.',
    'Undo takes back a pour; +Tube adds one empty tube per level. Stars: solved, no extra tube, no undo.',
  ];
  script.settings = [{ key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: POUR_LEVELS.length, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best pours, lock.', 'Tap an open tile to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: POUR_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Pour HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', color: '#FFFFFF' }),
    el({ type: 'text', text: '{moves} pours', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '↶ Undo', anchor: 'bottom', align: 'left', style: 'ghost', actions: [act('callScript', { target: 'Shelf', method: 'undo' })] }),
    el({ type: 'button', text: '+ Tube ×{extraLeft}', anchor: 'bottom', align: 'right', style: 'ghost', actions: [act('callScript', { target: 'Shelf', method: 'addTube' })] }),
    el({ type: 'text', text: 'Tap a tube, then tap where to pour', anchor: 'bottom', align: 'center', size: 'small', color: COLORS.dim, showWhen: { name: 'moves', op: 'lt', value: 2 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: COLORS.accent })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Pour Sort', COLORS);
  const menuScreen = newScreen('Title screen', 'hud');
  menuScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'POUR', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'SORT', anchor: 'top', size: 'huge', color: '#4DB8FF' }),
    el({ type: 'text', text: 'One colour per tube', anchor: 'top', color: COLORS.accent }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: C.gold }),
    el({ type: 'text', text: 'Tap a tube, then another to pour', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'text', text: 'Pour only onto the same colour or into an empty tube', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'text', text: 'Fill every tube with a single colour', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'spacer', anchor: 'bottom' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: C.gold }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, POUR_POST);
  play.about = 'The tubes of one level on two glass shelves. The Pour sort script spawns the tubes and layers from the hidden templates and poses them every frame.';
  play.hud = [hud.id];
  const shelf = newObject('group', 'Shelf', [0, 0, 0]);
  shelf.about = 'Runs the level: the Pour sort script. The Undo and + Tube buttons call it.';
  shelf.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  const glow = quad('Back glow', [0, -1.2, -1], 9, 9, '#1C2C50', { rot: 45, ignoreTaps: true, about: 'A soft square of light behind the tubes.' });
  const shelfTop = quad('Shelf top', [0, 0.47, -0.5], 7.9, 0.16, C.shelfEdge, { ignoreTaps: true, about: 'The upper shelf (two-row levels stand on it).' });
  const shelfLow = quad('Shelf low', [0, -4.33, -0.5], 7.9, 0.16, C.shelfEdge, { ignoreTaps: true, about: 'The lower shelf.' });
  const shelfOne = quad('Shelf single', [0, -1.78, -0.5], 7.9, 0.16, C.shelfEdge, { ignoreTaps: true, about: 'The shelf for one-row levels.' });
  // The glass: two walls, a rounded foot and a glint, drawn over the liquid; the dark inside goes behind it.
  const glass = template(newObject('group', 'Tube glass', [0, 0, 0]));
  glass.about = 'Template: the glass of a tube (walls, foot and a glint); the script poses it with the tube.';
  const wall = 0.07, hw = GLASS_W / 2 + wall / 2;
  const glassParts = [
    quad('Tube wall left', [-hw, 0.03, 0], wall, TUBE_H + 0.06, '#CFE6FF', { parent: glass.id }),
    quad('Tube wall right', [hw, 0.03, 0], wall, TUBE_H + 0.06, '#CFE6FF', { parent: glass.id }),
    quad('Tube foot', [0, -TUBE_H / 2 - 0.0, 0], GLASS_W + 2 * wall, 0.09, '#CFE6FF', { parent: glass.id }),
    quad('Tube glint', [-GLASS_W / 2 + 0.11, 0.1, 0.01], 0.05, TUBE_H * 0.7, '#F4FAFF', { parent: glass.id }),
  ];
  const templates = [
    template(quad('Tube back', [0, 0, 0], GLASS_W, TUBE_H, '#0D1730', { about: 'Template: the dark inside of a tube.' })),
    glass, ...glassParts,
    template(quad('Tube rim', [0, 0, 0], GLASS_W + 0.3, 0.12, '#E6F3FF', { about: 'Template: the lip at the top of a tube.' })),
    template(quad('Liquid', [0, 0, 0], GLASS_W - 0.02, UNIT, '#FF4D5E', { about: 'Template: one layer of liquid; the script colours and sizes it.' })),
    template(quad('Stream', [0, 0, 0], 0.12, 1, '#FF4D5E', { about: 'Template: the stream that runs from a tilted tube into another.' })),
    template(quad('Cork', [0, 0, 0], GLASS_W - 0.02, 0.26, '#C8955C', { asset: tileArt.id, about: 'Template: the cork on a sorted tube.' })),
  ];
  play.objects.push(glow, shelfTop, shelfLow, shelfOne, ...templates, shelf);
  play.rules = [
    saveProgressRule(),
    rule('Glass look', 'look', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.3 })], 'A soft pop as the tubes come in.'),
  ];

  // ---- levels ----
  const picks = POUR_LEVELS.map((_, i) => String(i + 1));
  const subs = POUR_LEVELS.map((L) => `${L.colors} colours`);
  const tiles = levelTiles(picks, {
    w: 1.55, h: 1.55, gap: 0.26, cols: 4, center: [0, -0.9], edge: '#BFE6FF', label: '#FFFFFF', stars: '#FFE27A', info: '#DDF0FF',
    labelSize: 0.6, starsSize: 0.3, infoSize: 0.2, labelY: 0.2, starsY: -0.3, infoY: -0.56, sub: { color: '#BFE6FF', size: 0.17, y: 0.58 },
  }, lockArt.id, subs);
  const levels = levelsScene(C.bg, ORTHO, POUR_POST, tiles, picker, { count: POUR_LEVELS.length, playScene: 'Play', tileColor: '#2F6FD6', doneColor: '#3E8BEA', lockedColor: '#2A3654', perfectColor: '#E8A21E' }, levelsHudScreen.id);

  // ---- menu: a row of tubes, one of them pouring ----
  const menu = flatScene('Menu', C.bg, ORTHO, POUR_POST);
  menu.about = 'The title: a row of colourful tubes bobbing gently.';
  menu.hud = [menuScreen.id];
  const deco: SceneObject[] = [quad('Menu shelf', [0, -1.55, -0.5], 7.2, 0.16, C.shelfEdge)];
  const sets = [[0, 1, 0, 2], [3, 3, 4, 5], [6, 6, 6, 6], [8, 9, 8, 7], [2, 1, 9, 6]];
  sets.forEach((set, i) => {
    const x = (i - 2) * 1.35;
    const g = newObject('group', `Menu tube ${i + 1}`, [x, -1.45, 0]);
    g.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.08, speed: 0.5 + i * 0.1 })];
    deco.push(g, quad(`Menu tube ${i + 1} back`, [0, TUBE_H / 2, -0.1], GLASS_W, TUBE_H, '#0D1730', { parent: g.id }));
    set.forEach((c, k) => deco.push(quad(`Menu tube ${i + 1} layer ${k + 1}`, [0, BOTTOM_PAD + (k + 0.5) * UNIT, 0.02], GLASS_W - 0.08, UNIT, LIQUIDS[c], { parent: g.id })));
    for (const sx of [-1, 1]) deco.push(quad(`Menu tube ${i + 1} wall ${sx < 0 ? 'left' : 'right'}`, [sx * (GLASS_W / 2 + 0.035), TUBE_H / 2 + 0.03, 0.05], 0.07, TUBE_H + 0.06, '#CFE6FF', { parent: g.id }));
    deco.push(quad(`Menu tube ${i + 1} foot`, [0, 0, 0.05], GLASS_W + 0.14, 0.09, '#CFE6FF', { parent: g.id }), quad(`Menu tube ${i + 1} glint`, [-GLASS_W / 2 + 0.11, TUBE_H / 2 + 0.1, 0.06], 0.05, TUBE_H * 0.7, '#F4FAFF', { parent: g.id }));
    deco.push(quad(`Menu tube ${i + 1} rim`, [0, TUBE_H, 0.1], GLASS_W + 0.26, 0.12, '#E6F3FF', { parent: g.id }));
    if (i === 2) deco.push(quad(`Menu tube ${i + 1} cork`, [0, TUBE_H + 0.05, 0.12], GLASS_W - 0.02, 0.26, '#C8955C', { asset: tileArt.id, parent: g.id }));
  });
  const bubbles: SceneObject[] = [];
  for (let i = 0; i < 7; i++) {
    const b = words(`Bubble ${i + 1}`, '○', [((i * 53) % 70) / 10 - 3.5, -4.8 + ((i * 31) % 9) * 0.3, -0.2], 0.3 + (i % 3) * 0.1, '#5B8FD0');
    b.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.3, speed: 0.4 + i * 0.07 })];
    bubbles.push(b);
  }
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the title can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: POUR_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...deco, ...bubbles, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
