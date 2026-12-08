/**
 * Shelf Sort: a 2D goods-sorting game in portrait. A wall of little shop shelves, three spaces each,
 * with more goods stacked behind the front row. Drag a product to a free space on any shelf; three
 * of the same on a shelf are packed away, and when a shelf's front row is empty the row behind it
 * moves forward. Clear every product before the clock runs out. Boosters: Shuffle (deal the goods
 * again) and Hint (shows a good move). Eight levels from a corner shop to a big supermarket; stars
 * for the time left; quick clears in a row build a combo.
 *
 * Built like the other examples: hidden product templates (library pictures), one developer script
 * ("Shelves") that lays out the level and runs the drag and drop, screens for the HUD and menus, the
 * shared level picker. The levels are generated from a seed; the test plays every one with a bot.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, fitPicture, makeRng, packImage, shuffled, template } from './common';

/** The products, as library pictures. */
export const GOODS = [
  'shop-milk', 'shop-can', 'shop-cereal', 'shop-bottle', 'food-donut', 'fruit-apple',
  'food-cake', 'fruit-banana', 'food-icecream', 'fruit-pineapple', 'food-burger', 'food-carrot',
];

export interface ShelfSpec { name: string; rows: number; cols: number; depth: number; types: number; empty: number; time: number }
/** A level: shelves[i] = layers, front first; each layer = 3 slots holding a product index or -1. */
export interface ShelfLevel { name: string; rows: number; cols: number; time: number; types: number; shelves: number[][][] }

export const SHELF_SPECS: ShelfSpec[] = [
  { name: 'Corner Shop', rows: 2, cols: 2, depth: 2, types: 3, empty: 3, time: 90 },
  { name: 'Bakery Shelf', rows: 2, cols: 3, depth: 2, types: 4, empty: 3, time: 100 },
  { name: 'Snack Aisle', rows: 3, cols: 3, depth: 2, types: 6, empty: 4, time: 120 },
  { name: 'Back Room', rows: 3, cols: 3, depth: 3, types: 7, empty: 4, time: 160 },
  { name: 'Fresh Market', rows: 4, cols: 3, depth: 2, types: 8, empty: 5, time: 150 },
  { name: 'Late Night', rows: 4, cols: 3, depth: 3, types: 9, empty: 5, time: 200 },
  { name: 'Sale Day', rows: 4, cols: 3, depth: 3, types: 10, empty: 4, time: 200 },
  { name: 'Superstore', rows: 4, cols: 3, depth: 4, types: 12, empty: 5, time: 260 },
];

/** Deals a level: products in threes, a few holes in the front rows, no shelf row starting as a finished three. */
export function buildShelves(spec: ShelfSpec, seed: number): ShelfLevel {
  const rnd = makeRng(seed);
  const n = spec.rows * spec.cols, total = n * 3 * spec.depth;
  const items = Math.floor((total - spec.empty) / 3) * 3;
  const extraHoles = total - spec.empty - items;
  for (let attempt = 0; attempt < 200; attempt++) {
    const goods: number[] = [];
    for (let k = 0; k < items / 3; k++) { const g = k % spec.types; goods.push(g, g, g); }
    const deck = shuffled(goods, rnd);
    const shelves: number[][][] = Array.from({ length: n }, () => Array.from({ length: spec.depth }, () => [-1, -1, -1]));
    // Holes: spread over the front rows (never a whole empty front row), then the deepest rows.
    const front = shuffled(Array.from({ length: n * 3 }, (_, i) => i), rnd).filter((i, k, arr) => arr.slice(0, k).filter((j) => Math.floor(j / 3) === Math.floor(i / 3)).length < 2).slice(0, spec.empty);
    const deep = shuffled(Array.from({ length: n * 3 }, (_, i) => i), rnd).slice(0, extraHoles);
    const holes = new Set<string>([...front.map((i) => `${Math.floor(i / 3)}:0:${i % 3}`), ...deep.map((i) => `${Math.floor(i / 3)}:${spec.depth - 1}:${i % 3}`)]);
    let k = 0;
    for (let s = 0; s < n; s++) for (let l = 0; l < spec.depth; l++) for (let j = 0; j < 3; j++) if (!holes.has(`${s}:${l}:${j}`)) shelves[s][l][j] = deck[k++];
    const triple = shelves.some((sh) => sh.some((row) => row[0] >= 0 && row[0] === row[1] && row[1] === row[2]));
    const emptyRow = shelves.some((sh) => sh.some((row) => row.every((x) => x < 0)));
    if (!triple && !emptyRow && k === items) return { name: spec.name, rows: spec.rows, cols: spec.cols, time: spec.time, types: spec.types, shelves };
  }
  throw new Error(`${spec.name}: could not deal the shelves`);
}

export const SHELF_LEVELS: ShelfLevel[] = SHELF_SPECS.map((s, i) => buildShelves(s, 7300 + i * 53));

/** Shelf geometry (m). */
export const SHELF = { pitchX: 2.42, pitchY: 2.3, slot: 0.74, boardY: -0.35, item: 0.66 };

export const SHELF_SORT_SOURCE = `// Shelves: drag a product from the front row of a shelf to a free space on any shelf. Three of a
// kind on a shelf are packed away; an empty front row lets the row behind move up. Clear all goods
// before the clock runs out. The HUD's Shuffle and Hint buttons call me.shuffle() and me.hint().
const LEVELS = __LEVELS__;
const SH = ${JSON.stringify(SHELF)};
${PROGRESS_JS}
${RNG_JS}
function shelfPos(st, i) {
  const L = st.L, col = i % L.cols, row = Math.floor(i / L.cols);
  return [(col - (L.cols - 1) / 2) * SH.pitchX, SH.boardY + ((L.rows - 1) / 2 - row) * SH.pitchY];
}
function slotPos(st, i, j, back) {
  const p = shelfPos(st, i);
  return [p[0] + (j - 1) * SH.slot, p[1] + (back ? 0.62 : 0.4), back ? -0.2 : 0.1 + j * 0.01];
}
function front(st, i) { return st.shelves[i].layers[0]; }
function itemsLeft(st) { let n = 0; for (const s of st.shelves) for (const row of s.layers) for (const it of row) if (it) n++; return n; }

function spawnItem(st, game, g, i, j, back) {
  const p = slotPos(st, i, j, back);
  const a = game.spawn("Goods " + (g + 1), p);
  const it = { g, a };
  if (a) { if (back) { a.setScale(0.78); a.setColor("#7C7068"); } }
  return it;
}
/** Shows the row behind the front one (smaller, in the shade); deeper rows stay hidden. */
function showBack(st, game, i) {
  const layers = st.shelves[i].layers;
  if (layers.length < 2) return;
  layers[1].forEach((it, j) => { if (it && !it.a) { const n = spawnItem(st, game, it.g, i, j, true); it.a = n.a; } });
  const badge = st.shelves[i].badge;
  if (badge) badge.setText(layers.length > 2 ? "+" + (layers.length - 1) : layers.length > 1 ? "+1" : "");
}
function refreshBadge(st, i) {
  const s = st.shelves[i];
  if (s.badge) s.badge.setText(s.layers.length > 1 ? "+" + (s.layers.length - 1) : "");
}

function advance(st, game, i) {
  const s = st.shelves[i];
  if (s.layers.length < 2 || s.layers[0].some((x) => x)) return false;
  s.layers.shift();
  s.layers[0].forEach((it, j) => {
    if (!it) return;
    if (!it.a) { const n = spawnItem(st, game, it.g, i, j, false); it.a = n.a; }
    else { it.a.setColor("#FFFFFF"); game.tween(it.a, { position: slotPos(st, i, j, false), scale: 1 }, 0.22, { ease: "back" }); }
  });
  showBack(st, game, i);
  refreshBadge(st, i);
  game.sound("whoosh", 0.4);
  // The row that moved up may already be a three.
  checkThree(st, game, i);
  return true;
}

function checkThree(st, game, i) {
  const row = front(st, i);
  if (!row[0] || !row[1] || !row[2] || row[0].g !== row[1].g || row[1].g !== row[2].g) return false;
  const p = shelfPos(st, i);
  st.combo = st.t - st.lastClear < 4 ? st.combo + 1 : 1;
  st.lastClear = st.t;
  const pts = 30 * st.combo;
  st.score += pts; st.cleared += 3;
  game.set("score", st.score);
  row.forEach((it, j) => { if (it.a) { const a = it.a; game.tween(a, { position: [p[0], p[1] + 0.6, 0.5], scale: 0.2 }, 0.2, { ease: "in", then: () => a.destroy() }); } row[j] = null; });
  game.burst([p[0], p[1] + 0.5, 1], { color: "#FFD166", color2: "#FFFFFF", count: 22 + st.combo * 4, speed: 3 + st.combo * 0.4, shape: "star" });
  game.popText(st.combo >= 2 ? "Combo x" + st.combo + "  +" + pts : "+" + pts, [p[0], p[1] + 1.2, 2], { color: st.combo >= 2 ? "#FFE066" : "#FFFFFF", size: 0.45 + Math.min(0.3, st.combo * 0.05) });
  game.sound(st.combo >= 2 ? "combo" : "coin", 0.7);
  game.vibrate(20);
  if (st.combo >= 3) game.shake(0.08, 0.25);
  game.wait(0.22, () => { advance(st, game, i); checkWin(st, game); });
  return true;
}

function checkWin(st, game) {
  game.set("goodsLeft", itemsLeft(st));
  if (!st.over && itemsLeft(st) === 0) finish(st, game, true);
}

/** Moves the product at (from shelf, slot) to (to shelf, slot); false if it cannot go there. */
function move(st, game, fi, fj, ti, tj) {
  const src = front(st, fi), dst = front(st, ti);
  const it = src[fj];
  if (!it || dst[tj] || (fi === ti && fj === tj)) return false;
  src[fj] = null; dst[tj] = it;
  st.moves++;
  if (it.a) game.tween(it.a, { position: slotPos(st, ti, tj, false), scale: 1 }, 0.12, { ease: "out" });
  game.sound("place", 0.5);
  st.hintAt = null;
  checkThree(st, game, ti);
  if (fi !== ti) advance(st, game, fi);
  remember(st);
  checkWin(st, game);
  return true;
}

function shelfAt(st, w) {
  for (let i = 0; i < st.shelves.length; i++) {
    const p = shelfPos(st, i);
    if (Math.abs(w[0] - p[0]) <= SH.pitchX / 2 && w[1] >= p[1] - 0.45 && w[1] <= p[1] + SH.pitchY - 0.45) return i;
  }
  return -1;
}
function slotAt(st, i, w) { const p = shelfPos(st, i); return Math.max(0, Math.min(2, Math.round((w[0] - p[0]) / SH.slot + 1))); }

/** The nearest free front space of a shelf to a point. */
function freeSlotNear(st, i, x) {
  const row = front(st, i), p = shelfPos(st, i);
  let best = -1, bd = 1e9;
  for (let j = 0; j < 3; j++) if (!row[j]) { const d = Math.abs(p[0] + (j - 1) * SH.slot - x); if (d < bd) { bd = d; best = j; } }
  return best;
}

/** The shelves as plain numbers (product or -1), rows front first. */
function grid(st) { return st.shelves.map((s) => s.layers.map((row) => row.map((it) => (it ? it.g : -1)))); }
function settleGrid(S, i) {
  for (;;) {
    const f = S[i][0];
    if (f[0] >= 0 && f[0] === f[1] && f[1] === f[2]) S[i][0] = [-1, -1, -1];
    if (S[i].length > 1 && S[i][0].every((x) => x < 0)) { S[i].shift(); continue; }
    return;
  }
}
function moveGrid(S, fi, fj, ti, tj) {
  const N = S.map((sh) => sh.map((r) => r.slice()));
  N[ti][0][tj] = N[fi][0][fj]; N[fi][0][fj] = -1;
  settleGrid(N, ti); if (fi !== ti) settleGrid(N, fi);
  return N;
}
/** How good a position looks (lower is better): goods left, then tidy front rows (one kind per shelf, pairs). */
function rateGrid(S) {
  let v = 0;
  for (const sh of S) {
    for (const r of sh) for (const x of r) if (x >= 0) v += 100;
    const f = sh[0].filter((x) => x >= 0), kinds = new Set(f).size;
    if (kinds === 1) v -= f.length * f.length * 8; else if (kinds > 1) v += (kinds - 1) * 14;
    if (!f.length && sh.length === 1) v -= 4;
  }
  return v;
}
function gridKey(S) { return S.map((sh) => sh.map((r) => r.join(",")).join(".")).join("|"); }
/** A good move (the Hint): the one that leaves the tidiest shelves, never back to a position seen just before. */
function findMove(st) {
  const S = grid(st), n = S.length;
  let best = null, bestV = Infinity;
  for (let fi = 0; fi < n; fi++) for (let fj = 0; fj < 3; fj++) {
    if (S[fi][0][fj] < 0) continue;
    for (let ti = 0; ti < n; ti++) {
      const tj = ti === fi ? -1 : S[ti][0].indexOf(-1);
      if (tj < 0) continue;
      const N = moveGrid(S, fi, fj, ti, tj);
      if (st.recent.indexOf(gridKey(N)) >= 0) continue;
      const v = rateGrid(N) + (fi * 7 + ti * 3 + fj) * 0.001;
      if (v < bestV) { bestV = v; best = { fi, fj, ti, tj }; }
    }
  }
  return best;
}
function remember(st) { st.recent.push(gridKey(grid(st))); if (st.recent.length > 12) st.recent.shift(); }

function shuffle(st, game) {
  if (st.over) return;
  if (st.boost.shuffle <= 0) { game.popText("No shuffles left", [0, -6.2, 3], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.3); return; }
  st.boost.shuffle--; st.boostersUsed++;
  game.set("shuffleLeft", st.boost.shuffle);
  // Every product (front and behind) is dealt again into the same spaces.
  const spots = [], goods = [];
  st.shelves.forEach((s, i) => s.layers.forEach((row, l) => row.forEach((it, j) => { if (it) { spots.push([i, l, j]); goods.push(it.g); } })));
  for (let tries = 0; tries < 30; tries++) {
    for (let k = goods.length - 1; k > 0; k--) { const m = Math.floor(st.rnd() * (k + 1)); const t = goods[k]; goods[k] = goods[m]; goods[m] = t; }
    const rows = {};
    spots.forEach((sp, k) => { const key = sp[0] + ":" + sp[1]; (rows[key] = rows[key] || []).push(goods[k]); });
    if (!Object.values(rows).some((r) => r.length === 3 && r[0] === r[1] && r[1] === r[2])) break;
  }
  st.shelves.forEach((s) => s.layers.forEach((row) => row.forEach((it) => { if (it && it.a) { it.a.destroy(); it.a = null; } })));
  spots.forEach(([i, l, j], k) => { st.shelves[i].layers[l][j] = { g: goods[k], a: null }; });
  st.shelves.forEach((s, i) => { s.layers[0].forEach((it, j) => { if (it) it.a = spawnItem(st, game, it.g, i, j, false).a; }); showBack(st, game, i); });
  game.sound("whoosh", 0.7); game.shake(0.08, 0.3);
  game.popText("Shuffled!", [0, SH.boardY, 3], { color: "#FFFFFF", size: 0.55 });
}
function hint(st, game) {
  if (st.over) return;
  if (st.boost.hint <= 0) { game.popText("No hints left", [0, -6.2, 3], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.3); return; }
  const m = findMove(st);
  if (!m) { game.popText("Try a shuffle", [0, SH.boardY, 3], { color: "#FFFFFF", size: 0.5 }); return; }
  st.boost.hint--; st.boostersUsed++;
  game.set("hintLeft", st.boost.hint);
  st.hintAt = m;
  const it = front(st, m.fi)[m.fj];
  if (it && it.a) { it.a.flash("#FFFFFF", 0.3); game.tween(it.a, { scale: 1.3 }, 0.15, { then: () => it.a && game.tween(it.a, { scale: 1 }, 0.3, { ease: "back" }) }); }
  const to = slotPos(st, m.ti, m.tj, false);
  game.burst(to, { color: "#7CFF8A", color2: "#FFFFFF", count: 16, speed: 2, shape: "star" });
  game.popText("Here!", [to[0], to[1] + 0.6, 3], { color: "#7CFF8A", size: 0.45 });
  game.sound("select", 0.6);
}

function finish(st, game, won) {
  if (st.over) return;
  st.over = true; st.drag = null;
  const L = st.L, levelNo = st.levelNo;
  const left = Math.max(0, L.time - st.t), share = left / L.time;
  const stars = won ? (share >= 0.5 ? 3 : share >= 0.25 ? 2 : 1) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const secs = Math.round(st.t);
    const best = recordLevel(game, levelNo, stars, st.score, st.score + " pts", false);
    game.set("resultTitle", stars === 3 ? "Spotless!" : "All sorted!");
    game.set("resultLine1", st.score + " points" + (best ? "  · best!" : ""));
    game.set("resultLine2", secs + " s · " + st.moves + " moves · " + Math.round(left) + " s to spare");
    // A run in a game feed is the first FEED_LEVELS shops (the Results screen chains them there).
    game.set("canNext", levelNo < (feedMode(game) ? FEED_LEVELS : LEVELS.length));
    game.burst([0, SH.boardY, 2], { color: "#FFD166", color2: "#7CC6FF", count: 90, speed: 6, shape: "star" });
    game.flash("#FFFFFF", 0.25);
    game.sound("clear", 0.9);
    game.wait(0.35, () => game.sound("cheer", 0.6));
  } else {
    game.set("resultTitle", "Closing time!");
    game.set("resultLine1", itemsLeft(st) + " goods still on the shelves");
    game.set("resultLine2", "Fill shelves that already hold two of a kind first");
    game.set("canNext", false);
    game.sound("over", 0.8);
    game.shake(0.25, 0.4);
  }
  game.wait(won ? 1.4 : 1.1, () => game.showScreen("Results"));
}

/** The game feed (game.feed.mode: 'play', 'preview' or null outside a feed). */
function feedMode(game) { return (game.feed && game.feed.mode) || null; }
const FEED_LEVELS = 3;

// In a game feed a vertical swipe is the feed's, so besides sideways drags a tap picks a product
// up (it lifts) and a tap on another shelf puts it there.
function liftUp(st, game, d) {
  st.sel = d;
  if (d.it.a) { const p = slotPos(st, d.i, d.j, false); game.tween(d.it.a, { position: [p[0], p[1] + 0.3, 2], scale: 1.18 }, 0.1, { ease: "out" }); d.it.a.flash("#FFFFFF", 0.12); }
  game.sound("pop", 0.3);
}
function putBack(st, game, d) {
  if (d.it.a) game.tween(d.it.a, { position: slotPos(st, d.i, d.j, false), scale: 1 }, 0.15, { ease: "out" });
}
function putLifted(st, game, w) {
  const s = st.sel;
  st.sel = null;
  if (st.over || front(st, s.i)[s.j] !== s.it) return;
  const ti = w ? shelfAt(st, w) : -1;
  const tj = ti >= 0 && ti !== s.i ? freeSlotNear(st, ti, w[0]) : -1;
  if (tj >= 0 && move(st, game, s.i, s.j, ti, tj)) return;
  putBack(st, game, s);
  if (ti >= 0 && ti !== s.i) { game.popText("Full", [w[0], w[1] + 0.5, 3], { color: "#FFFFFF", size: 0.4 }); game.sound("fail", 0.3); }
}

// The feed's preview card plays itself: the hint's move every so often (a shuffle when stuck).
function demoStep(st, game, dt) {
  st.botWait = (st.botWait === undefined ? 1.2 : st.botWait) - dt;
  if (st.botWait > 0 || st.over) return;
  st.botWait = 0.7 + st.rnd() * 0.4;
  const m = findMove(st);
  if (!m) { shuffle(st, game); return; }
  const it = front(st, m.fi)[m.fj];
  if (it && it.a) it.a.flash("#FFFFFF", 0.12);
  move(st, game, m.fi, m.fj, m.ti, m.tj);
}

behaviour("Shelves", {
  settings: { level: 0, seed: 0 },
  start(me, game) {
    const st = this;
    const levelNo = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    const L = LEVELS[levelNo - 1];
    st.L = L; st.levelNo = levelNo; st.t = 0; st.over = false; st.rnd = makeRng(st.seed);
    st.score = 0; st.moves = 0; st.cleared = 0; st.combo = 0; st.lastClear = -9; st.drag = null; st.hintAt = null; st.lastTick = -1; st.recent = [];
    st.boost = { shuffle: 1 + (levelNo > 4 ? 1 : 0), hint: 3 }; st.boostersUsed = 0;
    game.set("level", levelNo); game.set("levelName", L.name); game.set("won", false); game.set("canNext", false);
    game.set("score", 0); game.set("timeLeft", L.time); game.set("shuffleLeft", st.boost.shuffle); game.set("hintLeft", st.boost.hint);
    st.shelves = L.shelves.map((layers, i) => ({ layers: layers.map((row) => row.map((g) => (g >= 0 ? { g, a: null } : null))), badge: null }));
    st.shelves.forEach((s, i) => {
      const p = shelfPos(st, i);
      game.spawn("Shelf", [p[0], p[1], -0.5]);
      s.badge = game.spawn("Shelf badge", [p[0] + SH.pitchX / 2 - 0.3, p[1] + 1.12, 0.6]);
      s.layers[0].forEach((it, j) => { if (it) it.a = spawnItem(st, game, it.g, i, j, false).a; });
      showBack(st, game, i);
      refreshBadge(st, i);
    });
    game.set("goodsLeft", itemsLeft(st));
    game.wait(0.3, () => game.popText(L.name, [0, SH.boardY + L.rows * SH.pitchY / 2 + 0.4, 3], { color: "#FFFFFF", size: 0.6, life: 1.3 }));
    // HUD buttons (not in the feed's self-playing preview); a lifted product goes back first.
    const mine = () => feedMode(game) !== "preview";
    me.shuffle = () => { if (!mine()) return; if (st.sel) { putBack(st, game, st.sel); st.sel = null; } shuffle(st, game); };
    me.hint = () => { if (mine()) hint(st, game); };
    st.core = { move: (fi, fj, ti, tj) => move(st, game, fi, fj, ti, tj), findMove: () => findMove(st), slotPos: (i, j) => slotPos(st, i, j, false), front: (i) => front(st, i), itemsLeft: () => itemsLeft(st) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    const left = Math.max(0, st.L.time - st.t), shown = Math.ceil(left);
    if (shown !== game.get("timeLeft")) { game.set("timeLeft", shown); if (shown <= 10 && shown > 0) game.sound("click", 0.4); }
    if (left <= 0) finish(st, game, false);
    else if (feedMode(game) === "preview") demoStep(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.over || !p || !p.world || feedMode(game) === "preview") return;
      if (st.sel) return;   // a lifted product: this tap says where it goes (on the release)
      const i = shelfAt(st, p.world);
      if (i < 0) return;
      const j = slotAt(st, i, p.world), it = front(st, i)[j];
      if (!it) return;
      st.drag = { i, j, it, at: p.world.slice() };
      if (it.a) { it.a.setScale(1.18); it.a.setPosition(p.world[0], p.world[1], 2); }
      game.sound("pop", 0.3);
    },
    pointerMove(me, game, p) {
      const d = this.drag;
      if (!d || !p || !p.world || !d.it.a) return;
      d.it.a.setPosition(p.world[0], p.world[1] + 0.25, 2);
    },
    pointerUp(me, game, p) {
      const st = this, d = st.drag;
      st.drag = null;
      if (feedMode(game) === "preview") return;
      // A release the feed took (a vertical swipe to the next game): the product goes back.
      if (p && p.cancelled) { if (d && !st.over) putBack(st, game, d); return; }
      if (st.sel) { putLifted(st, game, p && p.world); return; }
      if (!d || st.over) return;
      // In a game feed a tap (no drag) lifts the product; the next tap puts it down.
      if (feedMode(game) && p && p.world && Math.hypot(p.world[0] - d.at[0], p.world[1] - d.at[1]) < 0.35) { liftUp(st, game, d); return; }
      const ti = p && p.world ? shelfAt(st, p.world) : -1;
      const tj = ti >= 0 ? freeSlotNear(st, ti, p.world[0]) : -1;
      if (ti >= 0 && tj >= 0 && !(ti === d.i && tj === d.j) && move(st, game, d.i, d.j, ti, tj)) return;
      // Back where it came from.
      if (d.it.a) game.tween(d.it.a, { position: slotPos(st, d.i, d.j, false), scale: 1 }, 0.15, { ease: "out" });
      if (ti >= 0 && tj < 0) { game.popText("Full", [p.world[0], p.world[1] + 0.5, 3], { color: "#FFFFFF", size: 0.4 }); game.sound("fail", 0.3); }
    },
  },
});
`.replace('__LEVELS__', JSON.stringify(SHELF_LEVELS));

// ---------- the project ----------

const C = { bg: '#3B2A4A', wall: '#4A3560', tileA: '#523C6B', panel: '#7A4E2D', panelIn: '#5C3820', plank: '#D9A066', plankEdge: '#A8713D', price: '#FFE066' };
const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.8, vignette: 0.35, saturation: 1.1, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE066', dim: '#E3D5F2', panel: 'rgba(40,24,56,0.9)', gold: '#FFD166' };

/** The shop wall: a soft tile pattern. */
function wall(): SceneObject[] {
  const out: SceneObject[] = [quad('Wall', [0, 0, -3], 12, 18, C.wall, { ignoreTaps: true, about: 'The shop wall.' })];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) if ((i + j) % 2 === 0) out.push(quad(`Wall tile ${i + 1}-${j + 1}`, [-5 + i * 2, -8 + j * 2, -2.95], 1.9, 1.9, C.tileA, { ignoreTaps: true, batch: true }));
  return out;
}

export function shelfSortProject(): Project {
  const p = newProject('Shelf Sort', '2d');
  p.example = 'shelfsort';
  p.settings.ui = { theme: 'candy', primary: '#FF7A59', accent: '#FFE066', text: '#FFFFFF', panel: 'rgba(40,24,56,0.92)', radius: 18 };
  const arts = GOODS.map((id) => packImage(id));
  const lockArt = packArt('lock');
  p.assets = [...arts.map((a) => a.asset), lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('score', 0), newVariable('timeLeft', 90), newVariable('goodsLeft', 0),
    newVariable('shuffleLeft', 1), newVariable('hintLeft', 3),
  ];

  const script = newScript('Shelves', 'developer', SHELF_SORT_SOURCE);
  script.steps = [
    'Lay out the shelves of the level: products in the front rows, the next row behind them in the shade, a +N badge for rows further back.',
    'Drag a product from a front row and drop it on a shelf with a free space (it snaps to the nearest one); a full shelf sends it back.',
    'Three of the same on a shelf are packed away (+30, more in a combo); an empty front row lets the row behind move up.',
    'Clear every product before the clock runs out. Stars by the time left; the best score is saved per level.',
    'Boosters: Shuffle deals all products again, Hint shows a good move.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: SHELF_LEVELS.length, step: 1 },
    { key: 'seed', label: 'Shuffle seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: SHELF_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Shelf HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '{score} pts', anchor: 'top', align: 'left', size: 'small', color: '#FFE066' }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{goodsLeft} goods left', anchor: 'top', align: 'center', size: 'small', color: '#E3D5F2' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '⤨ Shuffle {shuffleLeft}', anchor: 'bottom', align: 'left', color: '#B57CFF', actions: [act('callScript', { target: 'Store', method: 'shuffle' })] }),
    el({ type: 'button', text: '💡 Hint {hintLeft}', anchor: 'bottom', align: 'right', color: '#3FC380', actions: [act('callScript', { target: 'Store', method: 'hint' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#FFE066' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Shelf Sort', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'SHELF SORT', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Stock up, three in a row', anchor: 'top', color: '#FFE066' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD166' }),
    el({ type: 'text', text: 'Drag goods to a free space on any shelf', anchor: 'bottom', size: 'small', color: '#E3D5F2' }),
    el({ type: 'text', text: 'Three of a kind on a shelf are packed away', anchor: 'bottom', size: 'small', color: '#E3D5F2' }),
    el({ type: 'text', text: 'Clear every shelf before closing time', anchor: 'bottom', size: 'small', color: '#E3D5F2' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD166' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The shop: the Shelves script lays out the level from the Shelf and Goods templates and runs the drag and drop.';
  play.hud = [hud.id];
  // One shelf: its origin is the top of the plank; the back board rises above it.
  const shelf = template(newObject('group', 'Shelf', [0, 0, 0]), 'Template: one shelf with three spaces (back board, plank and price strip).');
  const shelfParts = [
    shelf,
    quad('Shelf back', [0, 0.6, 0], SHELF.pitchX - 0.14, 1.32, C.panel, { parent: shelf.id }),
    quad('Shelf inside', [0, 0.64, 0.01], SHELF.pitchX - 0.34, 1.0, C.panelIn, { parent: shelf.id }),
    quad('Shelf plank', [0, 0.04, 0.4], SHELF.pitchX - 0.1, 0.16, C.plank, { parent: shelf.id }),
    quad('Shelf plank edge', [0, -0.08, 0.39], SHELF.pitchX - 0.1, 0.1, C.plankEdge, { parent: shelf.id }),
    quad('Shelf price 1', [-SHELF.slot, -0.08, 0.41], 0.36, 0.08, C.price, { parent: shelf.id }),
    quad('Shelf price 2', [0, -0.08, 0.41], 0.36, 0.08, C.price, { parent: shelf.id }),
    quad('Shelf price 3', [SHELF.slot, -0.08, 0.41], 0.36, 0.08, C.price, { parent: shelf.id }),
  ];
  const badge = template(newObject('text', 'Shelf badge', [0, 0, 0]), 'Template: how many rows wait behind the front one.');
  badge.text = { text: '', size: 0.3, color: '#FFE066', align: 'center' };
  const goods = arts.map((art, i) => template(fitPicture(`Goods ${i + 1}`, art, [0, 0, 0], SHELF.item), `Template: ${GOODS[i].replace(/^(shop|food|fruit)-/, '')}.`));
  const ctrl = newObject('group', 'Store', [0, 0, 0]);
  ctrl.about = 'Runs the level: the Shelves script. The Shuffle and Hint buttons call its shuffle and hint.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0 })];
  play.objects.push(...wall(), ...shelfParts, badge, ...goods, ctrl);
  play.rules = [
    saveProgressRule(),
    rule('Last seconds', 'level', [when('varCompare', { name: 'timeLeft', op: 'lte', value: 10 }), when('varCompare', { name: 'timeLeft', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.4, seconds: 0.6 })], 'Ten seconds left: the edges darken.'),
  ];

  // ---- levels ----
  const tiles = levelTiles(SHELF_LEVELS.map((_, i) => String(i + 1)), {
    w: 1.95, h: 1.95, gap: 0.32, cols: 3, center: [0, -0.6], edge: '#FFE066', label: '#FFFFFF', stars: '#FFE27A', info: '#F2E8FF',
    labelSize: 0.75, starsSize: 0.38, infoSize: 0.26, labelY: 0.2, starsY: -0.42, infoY: -0.72,
  }, lockArt.id);
  const decor = [fitPicture('Levels milk', arts[0], [-1.3, 5.3, -0.5], 1.2, { ignoreTaps: true }), fitPicture('Levels donut', arts[4], [0, 5.5, -0.5], 1.1, { ignoreTaps: true }), fitPicture('Levels can', arts[1], [1.3, 5.3, -0.5], 1.1, { ignoreTaps: true })];
  decor.forEach((d, i) => { d.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.14, speed: 0.7 + i * 0.12 })]; });
  const levels = levelsScene(C.bg, ORTHO, POST, tiles, picker, { count: SHELF_LEVELS.length, playScene: 'Play', tileColor: '#C24E7A', doneColor: '#E0709B', lockedColor: '#3A2A4E', perfectColor: '#E0A100' }, levelsHudScreen.id, [...wall(), ...decor]);

  // ---- menu: a stocked shelf ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: two stocked shelves.';
  menu.hud = [menuScreen.id];
  const mshelves: SceneObject[] = [];
  [[0, 2.6, [0, 0, 0]], [0, 0.0, [4, 5, 4]]].forEach(([x, y, row], k) => {
    const yy = y as number;
    mshelves.push(
      quad(`Menu shelf ${k + 1}`, [x as number, yy + 0.62, -0.5], 3 * 0.95 + 0.4, 1.4, C.panel, { ignoreTaps: true }),
      quad(`Menu shelf ${k + 1} inside`, [x as number, yy + 0.66, -0.45], 3 * 0.95 + 0.1, 1.15, C.panelIn, { ignoreTaps: true }),
      quad(`Menu shelf ${k + 1} plank`, [x as number, yy, 0.4], 3 * 0.95 + 0.5, 0.2, C.plank, { ignoreTaps: true }),
    );
    (row as number[]).forEach((g, j) => {
      const pic = fitPicture(`Menu goods ${k + 1}-${j + 1}`, arts[g], [(j - 1) * 0.95, yy + 0.52, 0.1], 0.88, { ignoreTaps: true });
      if (k === 0) pic.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.08, speed: 1 + j * 0.3 })];
      mshelves.push(pic);
    });
  });
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: SHELF_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...wall(), ...mshelves, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
