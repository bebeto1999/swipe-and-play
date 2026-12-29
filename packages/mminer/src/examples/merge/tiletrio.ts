/**
 * Tile Trio: a 2D triple-tile game in portrait. A layered pile of picnic tiles; only tiles with
 * nothing on top of them can be tapped. A tapped tile flies down into a tray of seven slots, next to
 * its twins; three of a kind in the tray clear. Clear the whole pile to win; a full tray loses.
 * Boosters: Undo (the last tile goes back to the pile), Shuffle (the pile's tiles swap places) and
 * Back 3 (the first three tray tiles move up to a waiting row). Ten levels of growing piles (pyramids,
 * towers, a cross, deep stacks), three stars each: clear it, beat the par time, use no boosters.
 *
 * Every level is generated so it can be solved: the builder takes tiles off the pile one at a time
 * (always a tile that is uncovered at that moment) and gives each three in a row the same picture,
 * so playing that order back never holds more than two tiles in the tray. The test plays it back.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { FRAME_JS } from '../word/common';
import { RNG_JS, fitPicture, makeRng, packImage, shuffled, template } from './common';

// ---------- levels ----------

/** A rectangle of tiles on one layer: first tile at (c, r) in half-tile units, cols × rows tiles. */
type Rect = [number, number, number, number];
export interface TrioSpec { name: string; layers: Rect[][]; symbols: number; boosters: { undo: number; shuffle: number; back: number } }
export interface TrioTile { c: number; r: number; l: number; s: number }
export interface TrioLevel { name: string; tiles: TrioTile[]; symbols: number; par: number; cols: number; rows: number; boosters: TrioSpec['boosters']; order: number[] }

/** The pictures on the tiles (Blender pack, picnic food). */
export const SYMBOLS = [
  'fruit-cherries', 'fruit-strawberry', 'fruit-lemon', 'fruit-grapes', 'fruit-kiwi', 'fruit-orange',
  'food-donut', 'food-cookie', 'fruit-pear', 'food-icecream', 'fruit-watermelon-half', 'food-cake',
];
export const TRAY = 7;

export const TRIO_SPECS: TrioSpec[] = [
  { name: 'Picnic Blanket', layers: [[[0, 0, 4, 3]], [[1, 1, 3, 2]]], symbols: 4, boosters: { undo: 2, shuffle: 1, back: 1 } },
  { name: 'Lunch Box', layers: [[[0, 0, 5, 4]], [[1, 1, 4, 3]]], symbols: 5, boosters: { undo: 2, shuffle: 1, back: 1 } },
  { name: 'Little Pyramid', layers: [[[0, 0, 5, 5]], [[1, 1, 4, 4]], [[2, 2, 3, 3]]], symbols: 6, boosters: { undo: 2, shuffle: 1, back: 1 } },
  { name: 'Twin Baskets', layers: [[[0, 0, 3, 6], [8, 0, 3, 6]], [[1, 1, 2, 5], [9, 1, 2, 5]], [[2, 2, 1, 4], [10, 2, 1, 4]]], symbols: 7, boosters: { undo: 2, shuffle: 1, back: 1 } },
  { name: 'Big Pyramid', layers: [[[0, 0, 6, 6]], [[1, 1, 5, 5]], [[2, 2, 4, 4]]], symbols: 8, boosters: { undo: 2, shuffle: 1, back: 1 } },
  { name: 'Crossroads', layers: [[[4, 0, 3, 2], [0, 4, 7, 3], [4, 10, 3, 2]], [[5, 1, 2, 2], [1, 5, 6, 2], [5, 9, 2, 2]], [[4, 4, 3, 3]], [[5, 5, 2, 2]]], symbols: 8, boosters: { undo: 2, shuffle: 1, back: 1 } },
  { name: 'Layer Cake', layers: [[[0, 0, 7, 6]], [[1, 1, 6, 5]], [[2, 2, 5, 4]], [[3, 3, 4, 3]]], symbols: 9, boosters: { undo: 3, shuffle: 2, back: 1 } },
  { name: 'Watchtowers', layers: [[[0, 0, 3, 7], [6, 0, 1, 7], [8, 0, 3, 7]], [[1, 1, 2, 6], [9, 1, 2, 6]], [[0, 2, 3, 4], [8, 2, 3, 4]], [[1, 3, 2, 3], [9, 3, 2, 3]]], symbols: 10, boosters: { undo: 3, shuffle: 2, back: 1 } },
  { name: 'Grand Feast', layers: [[[0, 0, 7, 7]], [[1, 1, 6, 6]], [[2, 2, 5, 5]], [[3, 3, 4, 4]], [[4, 4, 3, 3]]], symbols: 11, boosters: { undo: 3, shuffle: 2, back: 2 } },
  { name: 'Tower of Treats', layers: [[[0, 0, 7, 7]], [[1, 1, 6, 6]], [[2, 2, 5, 5]], [[1, 1, 6, 6]]], symbols: 12, boosters: { undo: 3, shuffle: 2, back: 2 } },
];

/** Whether tile b lies (partly) over tile a. */
export function covers(b: { c: number; r: number; l: number }, a: { c: number; r: number; l: number }): boolean {
  return b.l > a.l && Math.abs(b.c - a.c) < 2 && Math.abs(b.r - a.r) < 2;
}

/** Builds a level: the tiles of its layers (trimmed to a multiple of three), pictures given in a solvable order. */
export function buildTrio(spec: TrioSpec, seed: number): TrioLevel {
  const rnd = makeRng(seed);
  let tiles: TrioTile[] = [];
  spec.layers.forEach((rects, l) => {
    for (const [c0, r0, cols, rows] of rects) for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) tiles.push({ c: c0 + i * 2, r: r0 + j * 2, l, s: -1 });
  });
  for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) {
    const a = tiles[i], b = tiles[j];
    if (a.l === b.l && Math.abs(a.c - b.c) < 2 && Math.abs(a.r - b.r) < 2) throw new Error(`${spec.name}: tiles overlap on layer ${a.l}`);
  }
  // Trim: drop bottom-layer tiles furthest from the middle until the count divides by three.
  const cMax = Math.max(...tiles.map((t) => t.c)), rMax = Math.max(...tiles.map((t) => t.r));
  while (tiles.length % 3) {
    const bottom = tiles.filter((t) => t.l === 0).sort((a, b) => Math.hypot(b.c - cMax / 2, b.r - rMax / 2) - Math.hypot(a.c - cMax / 2, a.r - rMax / 2) || a.c - b.c || a.r - b.r);
    tiles = tiles.filter((t) => t !== bottom[0]);
  }
  // Take tiles off one at a time, always an uncovered one; each three in a row share a picture.
  const left = new Set(tiles.map((_, i) => i));
  const order: number[] = [];
  const triples = tiles.length / 3;
  const pics = shuffled(Array.from({ length: spec.symbols }, (_, i) => i), rnd);
  const symbolOf: number[] = [];
  for (let k = 0; k < triples; k++) symbolOf.push(pics[k % spec.symbols]);
  const shuffledSymbols = shuffled(symbolOf, rnd);
  for (let k = 0; k < triples; k++) {
    for (let m = 0; m < 3; m++) {
      const free = [...left].filter((i) => ![...left].some((j) => covers(tiles[j], tiles[i])));
      // Prefer tiles low in the pile now and then, so pictures are spread through the layers.
      const pick = free[Math.floor(rnd() * free.length)];
      left.delete(pick);
      order.push(pick);
      tiles[pick].s = shuffledSymbols[k];
    }
  }
  return {
    name: spec.name, tiles, symbols: spec.symbols, par: Math.round(12 + tiles.length * 1.25),
    cols: cMax / 2 + 1, rows: rMax / 2 + 1, boosters: { ...spec.boosters }, order,
  };
}

export const TRIO_LEVELS: TrioLevel[] = TRIO_SPECS.map((s, i) => buildTrio(s, 4100 + i * 37));

/** Tile size (m) and where things sit on the screen. */
export const TILE = { w: 0.9, h: 1.0 };
export const LAYOUT = { boardY: 1.35, holdY: -3.9, trayY: -5.35, slot: 0.98 };

// ---------- the script ----------

export const TILE_TRIO_SOURCE = `// Tile pile: tap an uncovered tile and it flies into the tray next to its twins; three of a kind
// clear. Clear the pile to win; seven different tiles in the tray lose. Boosters: undo, shuffle,
// back 3 (the HUD buttons call me.undo(), me.shuffle(), me.backThree()).
const LEVELS = __LEVELS__;
const TILE = ${JSON.stringify(TILE)}, LAY = ${JSON.stringify(LAYOUT)}, TRAY = ${TRAY};
${PROGRESS_JS}
${RNG_JS}
${FRAME_JS}
function X(L, c) { return (c - (L.cols - 1)) * TILE.w / 2; }
function Y(L, r) { return LAY.boardY + ((L.rows - 1) - r) * TILE.h / 2; }
function Z(t) { return t.l * 0.12 + t.r * 0.002; }
function covers(b, a) { return b.l > a.l && Math.abs(b.c - a.c) < 2 && Math.abs(b.r - a.r) < 2; }
function isFree(st, t) { return st.board.every((u) => u === t || !covers(u, t)); }
function slotX(i) { return (i - (TRAY - 1) / 2) * LAY.slot; }
function kid(game, root, part) {
  if (!root) return null;
  const n = root.name.slice(root.name.lastIndexOf(" ") + 1);
  return game.find(root.tpl + " " + part + " " + n);
}

function spawnTile(st, game, t) {
  const L = st.L, name = "Tile " + (t.s + 1);
  const a = game.spawn(name, [X(L, t.c), Y(L, t.r), Z(t)]);
  if (a) { a.tpl = name; t.icon = kid(game, a, "icon"); }
  t.a = a;
  return t;
}
function shade(st, game) {
  for (const t of st.board) {
    const free = isFree(st, t);
    if (free === t.free) continue;
    t.free = free;
    if (t.a) t.a.setColor(free ? "#FFF7E8" : "#9C8F80");
    if (t.icon) t.icon.setColor(free ? "#FFFFFF" : "#77706A");
  }
  game.set("tilesLeft", st.board.length + st.tray.length + st.hold.length);
  // The waiting row shows only while it holds tiles.
  const row = game.find("Waiting row");
  if (row) { if (st.hold.length) row.show(); else row.hide(); }
}
function layTray(st, game) {
  st.tray.forEach((t, i) => { if (t.a) game.tween(t.a, { position: [slotX(i), LAY.trayY, 1 + i * 0.01] }, 0.16, { ease: "out" }); });
  st.hold.forEach((t, i) => { if (t.a) game.tween(t.a, { position: [slotX(i + 2), LAY.holdY, 1] }, 0.16, { ease: "out" }); });
}

function toTray(st, game, t, fromHold) {
  // Next to its twins, or at the end.
  let at = st.tray.length;
  for (let i = st.tray.length - 1; i >= 0; i--) if (st.tray[i].s === t.s) { at = i + 1; break; }
  st.tray.splice(at, 0, t);
  if (!fromHold) st.history.push(t);
  st.taps++;
  if (t.a) { t.a.setColor("#FFF7E8"); if (t.icon) t.icon.setColor("#FFFFFF"); }
  game.sound("click", 0.5);
  game.vibrate(8);
  const same = st.tray.filter((u) => u.s === t.s);
  if (same.length >= 3) {
    const trio = same.slice(0, 3);
    st.tray = st.tray.filter((u) => trio.indexOf(u) < 0);
    st.history = st.history.filter((u) => trio.indexOf(u) < 0);
    st.cleared += 3;
    if (feedMode(game)) game.set("tilesCleared", st.cleared);
    st.combo = st.t - st.lastClear < 3 ? st.combo + 1 : 1;
    st.lastClear = st.t;
    const mid = slotX(at - 1);
    trio.forEach((u, k) => {
      if (!u.a) return;
      game.tween(u.a, { position: [mid, LAY.trayY + 0.1, 1.2], scale: 1.15 }, 0.14, { ease: "in", then: () => { if (u.a) u.a.destroy(); } });
    });
    game.burst([mid, LAY.trayY, 1.5], { color: "#FFD166", color2: "#FFFFFF", count: 26, speed: 3.5, shape: "star" });
    game.sound(st.combo >= 2 ? "combo" : "coin", 0.7);
    game.popText(st.combo >= 3 ? "Combo x" + st.combo + "!" : st.combo === 2 ? "Double!" : "Trio!", [Math.max(-2.6, Math.min(2.6, mid)), LAY.trayY + 1, 2], { color: "#E0267D", size: 0.72 });
    game.vibrate(25);
  }
  layTray(st, game);
  shade(st, game);
  if (!st.board.length && !st.tray.length && !st.hold.length) finish(st, game, true, "");
  else if (st.tray.length >= TRAY) finish(st, game, false, "Tray full!");
  else if (st.tray.length === TRAY - 1 && !st.warned) { st.warned = true; game.popText("One slot left!", [0, LAY.trayY + 1, 2], { color: "#D6283F", size: 0.66 }); game.sound("fail", 0.4); }
  if (st.tray.length < TRAY - 1) st.warned = false;
}

function tapAt(st, game, w) {
  if (st.over || st.t < 0.5) return;
  // The waiting row first (it lies over the board's bottom).
  for (let i = 0; i < st.hold.length; i++) {
    const x = slotX(i + 2);
    if (Math.abs(w[0] - x) <= TILE.w / 2 && Math.abs(w[1] - LAY.holdY) <= TILE.h / 2) { const t = st.hold.splice(i, 1)[0]; toTray(st, game, t, true); return; }
  }
  // The top-most tile under the finger.
  let hit = null;
  for (const t of st.board) {
    if (Math.abs(w[0] - X(st.L, t.c)) <= TILE.w / 2 && Math.abs(w[1] - Y(st.L, t.r)) <= TILE.h / 2 && (!hit || t.l > hit.l)) hit = t;
  }
  if (!hit) return;
  if (!isFree(st, hit)) {
    if (hit.a) hit.a.flash("#FFFFFF", 0.1);
    game.sound("pop", 0.25);
    if (st.t - st.lastHint > 1.5) { st.lastHint = st.t; game.popText("Covered", [X(st.L, hit.c), Y(st.L, hit.r) + 0.6, 2], { color: "#7A2E6B", size: 0.58 }); }
    return;
  }
  st.board.splice(st.board.indexOf(hit), 1);
  toTray(st, game, hit, false);
}

function useBooster(st, game, key) {
  if (st.over) return false;
  if (st.boost[key] <= 0) { game.popText("None left", [0, LAY.trayY + 1.1, 2], { color: "#7A2E6B", size: 0.62 }); game.sound("fail", 0.3); return false; }
  return true;
}
function spent(st, game, key, varName) { st.boost[key]--; st.boostersUsed++; game.set(varName, st.boost[key]); game.sound("whoosh", 0.6); }

function undo(st, game) {
  if (!useBooster(st, game, "undo")) return;
  const t = st.history.pop();
  if (!t || st.tray.indexOf(t) < 0) { game.popText("Nothing to undo", [0, LAY.trayY + 1.1, 2], { color: "#7A2E6B", size: 0.62 }); return; }
  st.tray.splice(st.tray.indexOf(t), 1);
  st.board.push(t);
  t.free = null;
  if (t.a) game.tween(t.a, { position: [X(st.L, t.c), Y(st.L, t.r), Z(t)] }, 0.2, { ease: "out" });
  spent(st, game, "undo", "undoLeft");
  layTray(st, game); shade(st, game);
}
function shuffle(st, game) {
  if (!useBooster(st, game, "shuffle")) return;
  if (st.board.length < 2) return;
  const spots = st.board.map((t) => ({ c: t.c, r: t.r, l: t.l }));
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(st.rnd() * (i + 1)); const k = spots[i]; spots[i] = spots[j]; spots[j] = k; }
  st.board.forEach((t, i) => { t.c = spots[i].c; t.r = spots[i].r; t.l = spots[i].l; t.free = null; if (t.a) game.tween(t.a, { position: [X(st.L, t.c), Y(st.L, t.r), Z(t)] }, 0.35, { ease: "inOut" }); });
  spent(st, game, "shuffle", "shuffleLeft");
  game.shake(0.08, 0.3);
  shade(st, game);
}
function backThree(st, game) {
  if (!useBooster(st, game, "back")) return;
  if (st.hold.length || !st.tray.length) { game.popText(st.hold.length ? "Use the waiting tiles first" : "The tray is empty", [0, LAY.trayY + 1.1, 2], { color: "#7A2E6B", size: 0.62 }); return; }
  st.hold = st.tray.splice(0, Math.min(3, st.tray.length));
  st.history = st.history.filter((u) => st.hold.indexOf(u) < 0);
  spent(st, game, "back", "backLeft");
  layTray(st, game); shade(st, game);
}

function finish(st, game, won, why) {
  if (st.over) return;
  st.over = true;
  const L = st.L, levelNo = st.levelNo, used = st.t;
  const fast = used <= L.par, clean = st.boostersUsed === 0;
  const stars = won ? 1 + (fast ? 1 : 0) + (clean ? 1 : 0) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const secs = Math.round(used);
    const best = recordLevel(game, levelNo, stars, secs, Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0"), true);
    game.set("resultTitle", stars === 3 ? "Perfect picnic!" : "Cleared!");
    game.set("resultLine1", L.tiles.length + " tiles in " + secs + " s" + (best ? "  · best!" : ""));
    game.set("resultLine2", (fast ? "Under " + L.par + " s ✓" : "Par " + L.par + " s ✗") + "   ·   " + (clean ? "No boosters ✓" : "Boosters used ✗"));
    // A run in a game feed is the first FEED_LEVELS levels (the Results screen chains them there).
    game.set("canNext", levelNo < (feedMode(game) ? FEED_LEVELS : LEVELS.length));
    game.burst([0, LAY.boardY, 2], { color: "#FFD166", color2: "#FF8FAB", count: 90, speed: 6, shape: "star" });
    game.flash("#FFFFFF", 0.25);
    game.sound("clear", 0.9);
    game.wait(0.35, () => game.sound("cheer", 0.6));
  } else {
    game.set("resultTitle", why);
    game.set("resultLine1", (st.board.length + st.tray.length + st.hold.length) + " tiles were left");
    game.set("resultLine2", "Pick tiles whose twins you can reach; Undo and Back 3 save a full tray");
    game.set("canNext", false);
    for (const t of st.tray) if (t.a) t.a.flash("#FF6B6B", 0.3);
    game.sound("over", 0.8);
    game.shake(0.25, 0.4);
  }
  game.wait(won ? 1.4 : 1.1, () => game.showScreen("Results"));
}

/** The game feed (game.feed.mode: 'play', 'preview' or null outside a feed). */
function feedMode(game) { return (game.feed && game.feed.mode) || null; }
const FEED_LEVELS = 4;

// The feed's preview card plays itself: a free tile whose twins are already in the tray, else the
// picture with the most free tiles, one tap every so often.
function demoStep(st, game, dt) {
  st.botWait = (st.botWait === undefined ? 1.2 : st.botWait) - dt;
  if (st.botWait > 0 || st.over) return;
  st.botWait = 0.55 + st.rnd() * 0.35;
  if (st.hold.length) { st.core.tapHold(0); return; }
  const free = st.board.filter((t) => isFree(st, t));
  if (!free.length) return;
  const inTray = (s) => st.tray.filter((u) => u.s === s).length;
  const freeOf = (s) => free.filter((u) => u.s === s).length;
  let best = null, bestV = -1;
  for (const t of free) {
    const v = inTray(t.s) * 10 + Math.min(3, freeOf(t.s)) * 2 + st.rnd();
    if (v > bestV) { bestV = v; best = t; }
  }
  st.core.tapTile(best);
}

behaviour("Tile pile", {
  settings: { level: 0, seed: 0 },
  start(me, game) {
    const st = this;
    const levelNo = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    const L = LEVELS[levelNo - 1];
    st.L = L; st.levelNo = levelNo; st.t = 0; st.over = false; st.rnd = makeRng(st.seed);
    st.board = L.tiles.map((t, i) => ({ i, c: t.c, r: t.r, l: t.l, s: t.s, free: null }));
    st.tray = []; st.hold = []; st.history = []; st.taps = 0; st.cleared = 0; st.combo = 0; st.lastClear = -9; st.lastHint = -9; st.warned = false;
    st.boost = { undo: L.boosters.undo, shuffle: L.boosters.shuffle, back: L.boosters.back }; st.boostersUsed = 0;
    game.set("level", levelNo); game.set("levelName", L.name); game.set("won", false); game.set("canNext", false);
    game.set("undoLeft", st.boost.undo); game.set("shuffleLeft", st.boost.shuffle); game.set("backLeft", st.boost.back);
    game.set("par", L.par); game.set("timeUsed", 0);
    // Tiles drop in layer by layer.
    for (const t of st.board) {
      spawnTile(st, game, t);
      if (t.a) { const y = t.a.position; t.a.setPosition(y[0], y[1] + 6, y[2]); game.wait(0.05 * t.l + 0.004 * t.i, () => { if (t.a) game.tween(t.a, { position: y }, 0.3, { ease: "out" }); }); }
    }
    shade(st, game);
    frameScene(game, 7.6, 4.95, LAY.trayY - 0.8, 46, 62);
    game.wait(0.3, () => game.popText(L.name, [0, LAY.holdY + 0.5, 3], { color: "#7A2E6B", size: 0.8, rise: 0.4, life: 1.3 }));
    if (feedMode(game)) game.set("tilesCleared", 0);
    // HUD buttons call these (not in the feed's self-playing preview).
    const mine = () => feedMode(game) !== "preview";
    me.undo = () => { if (mine()) undo(st, game); };
    me.shuffle = () => { if (mine()) shuffle(st, game); };
    me.backThree = () => { if (mine()) backThree(st, game); };
    st.core = { isFree: (t) => isFree(st, t), tapTile: (t) => tapAt(st, game, [X(L, t.c), Y(L, t.r), 0]), tapHold: (i) => tapAt(st, game, [slotX(i + 2), LAY.holdY, 0]) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    const shown = Math.floor(st.t);
    if (shown !== game.get("timeUsed")) game.set("timeUsed", shown);
    if (feedMode(game) === "preview") demoStep(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) { if (p && p.world && feedMode(game) !== "preview") tapAt(this, game, p.world); },
  },
});
`.replace('__LEVELS__', JSON.stringify(TRIO_LEVELS.map((L) => ({ ...L, order: undefined }))));

// ---------- the project ----------

const C = { bg: '#2E8B57', cloth: '#3DA06A', check: '#7FCB95', tray: '#6B3F1F', trayIn: '#8A5631', slot: '#A56C3F', tile: '#FFF7E8', edge: '#C9A27A', hold: '#245E3C' };
const POST: PostSettings = { enabled: true, bloom: 0.18, bloomThreshold: 0.85, vignette: 0.3, saturation: 1.1, contrast: 1, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE8A3', dim: '#D8F0DF', panel: 'rgba(26,70,44,0.88)', gold: '#FFD166' };

/** A gingham picnic cloth: a base and soft checks. */
function cloth(): SceneObject[] {
  const out: SceneObject[] = [quad('Cloth', [0, 0, -2], 12, 25, C.cloth, { ignoreTaps: true, about: 'The picnic cloth under the pile.' })];
  for (let i = -4; i <= 4; i++) out.push(quad(`Cloth stripe V ${i + 5}`, [i * 1.6, 0, -1.9], 0.8, 25, C.check, { ignoreTaps: true, batch: true }));
  for (let i = -6; i <= 6; i++) {
    out.push(quad(`Cloth stripe H ${i + 7}`, [0, i * 1.9, -1.89], 12, 0.8, C.check, { ignoreTaps: true, batch: true }));
  }
  return out;
}

export function tileTrioProject(): Project {
  const p = newProject('Tile Trio', '2d');
  p.example = 'tiletrio';
  p.settings.ui = { theme: 'candy', primary: '#FF8A3D', accent: '#FFE8A3', text: '#FFFFFF', panel: 'rgba(26,70,44,0.92)', radius: 18 };
  const arts = SYMBOLS.map((id) => packImage(id));
  const lockArt = packArt('lock');
  p.assets = [...arts.map((a) => a.asset), lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('tilesLeft', 0), newVariable('timeUsed', 0), newVariable('par', 0),
    newVariable('undoLeft', 0), newVariable('shuffleLeft', 0), newVariable('backLeft', 0),
    // The game feed's score: tiles cleared this level (the feed adds the levels of a run up).
    newVariable('tilesCleared', 0),
  ];

  const script = newScript('Tile pile', 'developer', TILE_TRIO_SOURCE);
  script.steps = [
    'Lay out the level\'s pile from the tile templates (one per picture); tiles with something on top are shaded.',
    'Tap an uncovered tile: it flies into the tray next to its twins. Three of a kind in the tray clear.',
    'Clear every tile to win; the seventh different tile in the tray loses.',
    'Boosters (HUD buttons): Undo puts the last tile back, Shuffle swaps the pile\'s tiles around, Back 3 moves three tray tiles to a waiting row.',
    'Stars: cleared, under the par time, no boosters. The best time is saved per level.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: TRIO_LEVELS.length, step: 1 },
    { key: 'seed', label: 'Shuffle seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: TRIO_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Trio HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '⏱ {timeUsed} / {par}', anchor: 'top', align: 'left', size: 'small', color: '#FFE8A3' }),
    el({ type: 'text', text: '{tilesLeft} tiles', anchor: 'top', align: 'center', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Undo ×{undoLeft}', anchor: 'bottom', align: 'left', size: 'small', color: '#4FA3FF', actions: [act('callScript', { target: 'Pile', method: 'undo' })] }),
    el({ type: 'button', text: 'Shuffle ×{shuffleLeft}', anchor: 'bottom', align: 'center', size: 'small', color: '#B57CFF', actions: [act('callScript', { target: 'Pile', method: 'shuffle' })] }),
    el({ type: 'button', text: 'Back 3 ×{backLeft}', anchor: 'bottom', align: 'right', size: 'small', color: '#FF8A3D', actions: [act('callScript', { target: 'Pile', method: 'backThree' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#FFE8A3' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Tile Trio', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'TILE TRIO', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Match three, clear the picnic', anchor: 'top', color: '#FFE8A3' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD166' }),
    el({ type: 'text', text: 'Tap tiles with nothing on top of them', anchor: 'bottom', size: 'small', color: '#D8F0DF' }),
    el({ type: 'text', text: 'Three of a kind in the tray clear', anchor: 'bottom', size: 'small', color: '#D8F0DF' }),
    el({ type: 'text', text: 'Seven different tiles fill the tray: careful!', anchor: 'bottom', size: 'small', color: '#D8F0DF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD166' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The picnic pile: the Tile pile script lays out the level from the tile templates (Tile 1-12) and runs the tray.';
  play.hud = [hud.id];
  const trayW = TRAY * LAYOUT.slot + 0.3;
  const trayParts: SceneObject[] = [
    quad('Tray', [0, LAYOUT.trayY, 0.2], trayW + 0.2, 1.42, C.tray, { ignoreTaps: true, about: 'The tray: seven slots. Three of a kind clear; full means game over.' }),
    quad('Tray inside', [0, LAYOUT.trayY, 0.25], trayW - 0.1, 1.18, C.trayIn, { ignoreTaps: true }),
    quad('Waiting row', [0, LAYOUT.holdY, 0.15], 3 * LAYOUT.slot + 0.25, 1.2, C.hold, { ignoreTaps: true, about: 'Where Back 3 puts tray tiles; tap them to send them back.' }),
  ];
  for (let i = 0; i < TRAY; i++) trayParts.push(quad(`Slot ${i + 1}`, [(i - (TRAY - 1) / 2) * LAYOUT.slot, LAYOUT.trayY, 0.3], LAYOUT.slot - 0.1, 1.08, C.slot, { ignoreTaps: true, batch: true }));
  const tpls: SceneObject[] = [];
  arts.forEach((art, i) => {
    const t = template(quad(`Tile ${i + 1}`, [0, 0, 0], TILE.w - 0.04, TILE.h - 0.04, C.tile, { about: `Template: a tile with ${SYMBOLS[i].replace(/^(fruit|food)-/, '').replace('-', ' ')} on it.` }));
    tpls.push(t,
      quad(`Tile ${i + 1} edge`, [0.05, -0.07, -0.02], TILE.w, TILE.h, C.edge, { parent: t.id }),
      fitPicture(`Tile ${i + 1} icon`, art, [0, 0.02, 0.02], 0.72, { parent: t.id }));
  });
  const ctrl = newObject('group', 'Pile', [0, 0, 0]);
  ctrl.about = 'Runs the level: the Tile pile script. The booster buttons call its undo, shuffle and backThree.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0 })];
  play.objects.push(...cloth(), ...trayParts, ...tpls, ctrl);
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(TRIO_LEVELS.map((_, i) => String(i + 1)), {
    w: 1.95, h: 1.95, gap: 0.3, cols: 3, center: [0, -0.9], edge: '#FFF7E8', label: '#FFFFFF', stars: '#FFE27A', info: '#E8F7EC',
    labelSize: 0.75, starsSize: 0.38, infoSize: 0.26, labelY: 0.2, starsY: -0.42, infoY: -0.72,
  }, lockArt.id);
  const levelDecor = [fitPicture('Levels cherry', arts[0], [-1.2, 5.4, -0.5], 1.3, { ignoreTaps: true }), fitPicture('Levels donut', arts[6], [0.2, 5.6, -0.5], 1.3, { ignoreTaps: true }), fitPicture('Levels kiwi', arts[4], [1.5, 5.35, -0.5], 1.2, { ignoreTaps: true })];
  levelDecor.forEach((d, i) => { d.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 0.7 + i * 0.15 })]; });
  const levels = levelsScene(C.bg, ORTHO, POST, tiles, picker, { count: TRIO_LEVELS.length, playScene: 'Play', tileColor: '#E8743B', doneColor: '#F29E4C', lockedColor: '#2F5E43', perfectColor: '#E0A100' }, levelsHudScreen.id, [...cloth(), ...levelDecor]);

  // ---- menu: a small pile of tiles ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: a little pile of picnic tiles on the cloth.';
  menu.hud = [menuScreen.id];
  const mtiles: SceneObject[] = [];
  const pile: Array<[number, number, number, number]> = [[-1.4, 1.2, 0, 0], [0, 1.2, 0, 1], [1.4, 1.2, 0, 2], [-0.7, 1.9, 1, 3], [0.7, 1.9, 1, 6], [0, 2.6, 2, 0], [-1.4, -0.2, 0, 4], [0, -0.2, 0, 7], [1.4, -0.2, 0, 5], [-0.7, 0.5, 1, 1], [0.7, 0.5, 1, 9]];
  pile.forEach(([x, y, l, s], k) => {
    const t = quad(`Menu tile ${k + 1}`, [x, y, l * 0.2], TILE.w * 1.3, TILE.h * 1.3, C.tile, { ignoreTaps: true, rot: (k % 3 - 1) * 4 });
    mtiles.push(t, quad(`Menu tile ${k + 1} edge`, [0.06, -0.09, -0.02], TILE.w * 1.3 + 0.04, TILE.h * 1.3 + 0.04, C.edge, { parent: t.id }), fitPicture(`Menu tile ${k + 1} icon`, arts[s], [0, 0.03, 0.02], 0.95, { parent: t.id }));
  });
  mtiles[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 0.8 })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: TRIO_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...cloth(), ...mtiles, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
