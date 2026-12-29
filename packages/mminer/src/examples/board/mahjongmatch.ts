/**
 * Mahjong Match: a 2D tile-matching solitaire in portrait. Ivory tiles with jade backs lie in layered
 * mounds (half-tile offsets, up to five layers). A tile is free when nothing lies on it and its left
 * or its right side is open; tap two free tiles with the same picture to clear them. Any flower
 * matches any flower. Hints show a pair, Shuffle re-deals the tiles that are left (always into a
 * solvable deal), Undo puts the last pair back. When no pair is free the board shuffles itself, or
 * the round is lost when no shuffles are left. Twelve layouts (a garden, stepping stones, towers, a
 * fortress, a bridge, a pagoda, a butterfly, a lantern, a turtle mound, a wall, a crown, a mountain),
 * three stars each: clear it, beat the par time, use no hints or shuffles.
 *
 * Every layout is dealt so it can be solved: the builder takes pairs of tiles off the full mound, two
 * that are free together each time, and gives each pair one picture; playing those pairs in that
 * order clears the board. The in-game shuffle uses the same code (CORE_JS) on the tiles that are left.
 * The tile pictures are original procedural icons: pip discs, bamboo bars, seal-red numerals, compass
 * winds, gem "dragons" and flowers.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, makeRng, shape, shuffled, template } from '../merge/common';

// ---------- the shared core: free tiles and solvable pair orders (pasted into the play script too) ----------

/**
 * Tiles are { c, r, l }: column and row of the top-left corner in half-tile units, and the layer. A
 * tile spans [c, c+2) × [r, r+2). Pure JS, so the play script runs the very same code for shuffles.
 */
export const CORE_JS = `function mmCovers(b, a) { return b.l > a.l && Math.abs(b.c - a.c) < 2 && Math.abs(b.r - a.r) < 2; }
function mmIsFree(list, t) {
  let left = false, right = false;
  for (const u of list) {
    if (u === t) continue;
    if (u.l > t.l) { if (Math.abs(u.c - t.c) < 2 && Math.abs(u.r - t.r) < 2) return false; }
    else if (u.l === t.l && Math.abs(u.r - t.r) < 2) { if (u.c === t.c - 2) left = true; else if (u.c === t.c + 2) right = true; }
  }
  return !(left && right);
}
function mmPickWeighted(list, weights, rnd) {
  let sum = 0;
  for (const w of weights) sum += w;
  let x = rnd() * sum;
  for (let i = 0; i < list.length; i++) { x -= weights[i]; if (x <= 0) return i; }
  return list.length - 1;
}
// Takes pairs off the pile, two tiles free together each time, until none are left. Tall stacks go
// first (a high tile, or one lying on many) so the last tiles are never stuck on top of each other.
function mmPairOrder(tiles, rnd, tries) {
  for (let attempt = 0; attempt < (tries || 60); attempt++) {
    let left = tiles.slice();
    const pairs = [];
    let ok = true;
    while (left.length) {
      const free = left.filter((t) => mmIsFree(left, t));
      if (free.length < 2) { ok = false; break; }
      const weights = free.map((t) => {
        let under = 0;
        for (const u of left) if (mmCovers(t, u)) under++;
        return 1 + t.l * 3 + under * 2 + (attempt > 10 ? rnd() * 6 : 0);
      });
      const i = mmPickWeighted(free, weights, rnd);
      const a = free[i];
      free.splice(i, 1); weights.splice(i, 1);
      const b = free[mmPickWeighted(free, weights, rnd)];
      pairs.push([a, b]);
      left = left.filter((t) => t !== a && t !== b);
    }
    if (ok) return pairs;
  }
  return null;
}
`;

interface Spot { c: number; r: number; l: number }
interface Core {
  mmCovers(b: Spot, a: Spot): boolean;
  mmIsFree(list: Spot[], t: Spot): boolean;
  mmPairOrder<T extends Spot>(tiles: T[], rnd: () => number, tries?: number): Array<[T, T]> | null;
}
/**
 * The same rules in TypeScript, for building the levels in the studio (its page may not eval code).
 * The tests check they deal exactly as CORE_JS does (mjCoreFromSource).
 */
function mmCovers(b: Spot, a: Spot): boolean { return b.l > a.l && Math.abs(b.c - a.c) < 2 && Math.abs(b.r - a.r) < 2; }
function mmIsFree(list: Spot[], t: Spot): boolean {
  let left = false, right = false;
  for (const u of list) {
    if (u === t) continue;
    if (u.l > t.l) { if (Math.abs(u.c - t.c) < 2 && Math.abs(u.r - t.r) < 2) return false; }
    else if (u.l === t.l && Math.abs(u.r - t.r) < 2) { if (u.c === t.c - 2) left = true; else if (u.c === t.c + 2) right = true; }
  }
  return !(left && right);
}
function mmPickWeighted(list: unknown[], weights: number[], rnd: () => number): number {
  let sum = 0;
  for (const w of weights) sum += w;
  let x = rnd() * sum;
  for (let i = 0; i < list.length; i++) { x -= weights[i]; if (x <= 0) return i; }
  return list.length - 1;
}
function mmPairOrder<T extends Spot>(tiles: T[], rnd: () => number, tries?: number): Array<[T, T]> | null {
  for (let attempt = 0; attempt < (tries || 60); attempt++) {
    let left = tiles.slice();
    const pairs: Array<[T, T]> = [];
    let ok = true;
    while (left.length) {
      const free = left.filter((t) => mmIsFree(left, t));
      if (free.length < 2) { ok = false; break; }
      const weights = free.map((t) => {
        let under = 0;
        for (const u of left) if (mmCovers(t, u)) under++;
        return 1 + t.l * 3 + under * 2 + (attempt > 10 ? rnd() * 6 : 0);
      });
      const i = mmPickWeighted(free, weights, rnd);
      const a = free[i];
      free.splice(i, 1); weights.splice(i, 1);
      const b = free[mmPickWeighted(free, weights, rnd)];
      pairs.push([a, b]);
      left = left.filter((t) => t !== a && t !== b);
    }
    if (ok) return pairs;
  }
  return null;
}
export const MJ_CORE: Core = { mmCovers, mmIsFree, mmPairOrder };

/** CORE_JS itself as functions (tests and tools only: it needs eval). */
export function mjCoreFromSource(): Core {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  return new Function(`${CORE_JS}\nreturn { mmCovers, mmIsFree, mmPairOrder };`)() as Core;
}

// ---------- tile pictures ----------

/**
 * Match kinds: 0-8 pips 1-9, 9-17 bamboo 1-9, 18-26 numerals 1-9, 27-30 winds N E S W, 31-33 gems
 * (red, green, blue), 34 flowers. Pictures (templates "Tile 1".."Tile 38"): kinds 0-33 have their
 * own, the flower kind has four (34-37), any flower matches any flower.
 */
export const KINDS = 35;
export const FLOWER_KIND = 34;
export const VISUALS = 38;
const WINDS = ['N', 'E', 'S', 'W'];
const WIND_ARROWS = ['↑', '→', '↓', '←'];
const GEMS = [['#D8343A', '#FF8A80'], ['#1E9B55', '#7EE2A8'], ['#2F6FD6', '#8EC1FF']];
const FLOWERS = [['#E8559A', '#FFD34D'], ['#8A56D8', '#FFE07A'], ['#F08A24', '#FFF1B8'], ['#D93A4A', '#FFE07A']];
export function visualName(v: number): string {
  if (v < 9) return `${v + 1} pips`;
  if (v < 18) return `${v - 8} bamboo`;
  if (v < 27) return `numeral ${v - 17}`;
  if (v < 31) return `${['north', 'east', 'south', 'west'][v - 27]} wind`;
  if (v < 34) return `${['red', 'green', 'blue'][v - 31]} gem`;
  return `${['pink', 'violet', 'orange', 'red'][v - 34]} flower`;
}

// ---------- layouts ----------

/** A block of tiles on one layer: top-left corner at (c, r) in half-tile units, cols × rows tiles. */
type Rect = [number, number, number, number];
export interface MjSpec { name: string; layers: Rect[][]; kinds: number; hints: number; shuffles: number }
export interface MjTile { c: number; r: number; l: number; k: number; s: number }
export interface MjLevel { name: string; tiles: MjTile[]; cMax: number; rMax: number; par: number; hints: number; shuffles: number; order: Array<[number, number]> }

export const MJ_SPECS: MjSpec[] = [
  { name: 'Tea Garden', kinds: 8, hints: 3, shuffles: 2, layers: [[[0, 0, 6, 4]], [[2, 2, 4, 2]]] },
  { name: 'Stepping Stones', kinds: 10, hints: 3, shuffles: 2, layers: [[[0, 0, 7, 2], [0, 8, 7, 2], [3, 4, 4, 1]], [[1, 1, 6, 1], [1, 9, 6, 1], [4, 4, 3, 1]]] },
  { name: 'Twin Towers', kinds: 12, hints: 3, shuffles: 2, layers: [[[0, 0, 2, 8], [10, 0, 2, 8], [4, 4, 3, 1], [4, 10, 3, 1]], [[1, 1, 1, 7], [11, 1, 1, 7], [5, 4, 2, 1], [5, 10, 2, 1]], [[1, 6, 1, 1], [11, 6, 1, 1]]] },
  { name: 'Fortress', kinds: 14, hints: 3, shuffles: 2, layers: [[[0, 0, 8, 1], [0, 14, 8, 1], [0, 2, 1, 6], [14, 2, 1, 6], [4, 4, 4, 4]], [[0, 0, 1, 1], [14, 0, 1, 1], [0, 14, 1, 1], [14, 14, 1, 1], [5, 5, 3, 3]], [[6, 6, 2, 2]], [[7, 7, 1, 1]]] },
  { name: 'Moon Bridge', kinds: 14, hints: 3, shuffles: 2, layers: [[[0, 6, 8, 3], [0, 12, 2, 2], [10, 12, 2, 2], [0, 0, 1, 3], [14, 0, 1, 3]], [[1, 7, 7, 2], [0, 1, 1, 2], [14, 1, 1, 2]], [[2, 8, 6, 1]], [[5, 8, 2, 1]]] },
  { name: 'Pagoda', kinds: 15, hints: 4, shuffles: 2, layers: [[[0, 12, 8, 2], [2, 6, 6, 3], [4, 0, 4, 3]], [[1, 13, 7, 1], [3, 7, 5, 2], [5, 1, 3, 2]], [[6, 8, 2, 1], [6, 2, 2, 1]]] },
  { name: 'Butterfly', kinds: 16, hints: 4, shuffles: 2, layers: [[[0, 2, 3, 5], [8, 2, 3, 5], [6, 0, 1, 8], [3, 0, 1, 1], [9, 0, 1, 1], [1, 12, 2, 2], [9, 12, 2, 2]], [[1, 3, 2, 4], [9, 3, 2, 4], [6, 1, 1, 7]], [[6, 4, 1, 3]]] },
  { name: 'Lantern', kinds: 18, hints: 4, shuffles: 3, layers: [[[4, 0, 4, 1], [2, 2, 6, 1], [0, 4, 8, 4], [2, 12, 6, 1], [4, 14, 4, 1]], [[1, 5, 7, 3]], [[2, 6, 6, 2]], [[5, 7, 3, 1]]] },
  { name: 'Turtle Mound', kinds: 20, hints: 4, shuffles: 3, layers: [[[0, 2, 8, 5], [6, 0, 2, 1], [6, 12, 2, 1]], [[1, 3, 7, 4]], [[2, 4, 6, 3]], [[5, 5, 3, 2]], [[6, 6, 1, 1]]] },
  { name: 'Great Wall', kinds: 22, hints: 4, shuffles: 3, layers: [[[0, 0, 8, 2], [0, 6, 8, 2], [0, 12, 8, 2], [0, 4, 1, 1], [14, 4, 1, 1], [0, 10, 1, 1], [14, 10, 1, 1], [7, 4, 1, 1], [7, 10, 1, 1]], [[1, 1, 7, 1], [1, 7, 7, 1], [1, 13, 7, 1]], [[2, 1, 6, 1], [2, 7, 6, 1], [2, 13, 6, 1]], [[5, 1, 3, 1], [5, 7, 3, 1], [5, 13, 3, 1]]] },
  { name: 'Jade Crown', kinds: 24, hints: 5, shuffles: 3, layers: [[[0, 6, 8, 5], [0, 0, 1, 3], [6, 2, 2, 2], [14, 0, 1, 3]], [[1, 7, 7, 4], [0, 1, 1, 2], [14, 1, 1, 2], [7, 3, 1, 1]], [[2, 8, 6, 3]], [[3, 9, 5, 2]], [[6, 10, 2, 1]]] },
  { name: 'Jade Mountain', kinds: 26, hints: 5, shuffles: 3, layers: [[[0, 4, 8, 6], [2, 0, 6, 2]], [[1, 5, 7, 5], [3, 1, 5, 2]], [[3, 7, 5, 3]], [[4, 8, 4, 2]], [[6, 9, 2, 1]]] },
];

/** Builds a level: the tiles of its layers (an even count), dealt in pairs that can be taken off in order. */
export function buildMahjong(spec: MjSpec, seed: number): MjLevel {
  const rnd = makeRng(seed);
  let tiles: Spot[] = [];
  spec.layers.forEach((rects, l) => {
    for (const [c0, r0, cols, rows] of rects) for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) tiles.push({ c: c0 + i * 2, r: r0 + j * 2, l });
  });
  for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) {
    const a = tiles[i], b = tiles[j];
    if (a.l === b.l && Math.abs(a.c - b.c) < 2 && Math.abs(a.r - b.r) < 2) throw new Error(`${spec.name}: tiles overlap on layer ${a.l} at ${a.c},${a.r}`);
  }
  // An odd count: drop the lowest tile that nothing lies on, the one furthest from the middle.
  const cMax = Math.max(...tiles.map((t) => t.c)), rMax = Math.max(...tiles.map((t) => t.r));
  if (tiles.length % 2) {
    const loose = tiles.filter((t) => !tiles.some((u) => MJ_CORE.mmCovers(u, t)))
      .sort((a, b) => a.l - b.l || Math.hypot(b.c - cMax / 2, b.r - rMax / 2) - Math.hypot(a.c - cMax / 2, a.r - rMax / 2) || a.c - b.c || a.r - b.r);
    tiles = tiles.filter((t) => t !== loose[0]);
  }
  const pairs = MJ_CORE.mmPairOrder(tiles, rnd, 400);
  if (!pairs) throw new Error(`${spec.name}: no solvable deal`);
  // Pictures: the level's kinds in turn, shuffled over the pairs. Flower pairs get two different flowers.
  const kinds = shuffled(Array.from({ length: KINDS }, (_, i) => i), rnd).slice(0, spec.kinds);
  const pairKinds = shuffled(pairs.map((_, i) => kinds[i % kinds.length]), rnd);
  const out: MjTile[] = tiles.map((t) => ({ c: t.c, r: t.r, l: t.l, k: -1, s: -1 }));
  let flower = 0;
  const order: Array<[number, number]> = pairs.map(([a, b], i) => {
    const ia = tiles.indexOf(a), ib = tiles.indexOf(b), k = pairKinds[i];
    for (const idx of [ia, ib]) { out[idx].k = k; out[idx].s = k === FLOWER_KIND ? 34 + (flower++ % 4) : k; }
    return [ia, ib];
  });
  return {
    name: spec.name, tiles: out, cMax: Math.max(...out.map((t) => t.c)), rMax: Math.max(...out.map((t) => t.r)),
    par: Math.round(30 + out.length * 2), hints: spec.hints, shuffles: spec.shuffles, order,
  };
}

export const MJ_LEVELS: MjLevel[] = MJ_SPECS.map((s, i) => buildMahjong(s, 7300 + i * 53));

/**
 * A run in a game feed (Swipe & Play): the layouts in order from the first, against one three-minute
 * clock for the whole run. The score: points per pair and per cleared board; time up or a dead end ends it.
 */
export const MJ_FEED_RUN = { secs: 180, pair: 10, board: 50, botStep: 0.45 };

/** Tile size (m), the layer step (up and to the left), where the board sits, and the room a level's board may grow into (between the texts above and the buttons below on a small phone). */
export const TILE = { w: 0.86, h: 1.12 };
export const LAYOUT = { lx: 0.07, ly: 0.08, boardY: -0.7, roomW: 7.3, roomH: 9.6, growMax: 1.35 };

// ---------- the script ----------

export const MAHJONG_SOURCE = `// Mahjong board: lays out the level's mound from the tile templates (one per picture), and runs it.
// Tap a free tile (nothing on it, left or right side open) to pick it, then a free twin to clear the
// pair. Hints, shuffles and undo are the HUD buttons (me.hint(), me.shuffle(), me.undo()).
const LEVELS = __LEVELS__;
const TW = ${TILE.w}, TH = ${TILE.h}, LX = ${LAYOUT.lx}, LY = ${LAYOUT.ly}, BOARD_Y = ${LAYOUT.boardY}, ROOM_W = ${LAYOUT.roomW}, ROOM_H = ${LAYOUT.roomH}, GROW = ${LAYOUT.growMax};
const IVORY = "#FFF8E7", BLOCKED = "#CFC2A4", PICKED = "#FFD45E", HINTED = "#9FE3FF";
const NOTES = ["E5", "G5", "A5", "C6", "D6", "E6", "G6"];
const FEED = ${JSON.stringify(MJ_FEED_RUN)};
${PROGRESS_JS}
${RNG_JS}
${CORE_JS}
/** How much bigger than TILE the level's tiles are drawn: small mounds grow into the free room. */
function sizeOf(L) { return Math.max(1, Math.min(GROW, ROOM_W / ((L.cMax + 2) * TW / 2), ROOM_H / ((L.rMax + 2) * TH / 2))); }
function posOf(st, t) {
  const k = st.k;
  return [((t.c - st.L.cMax / 2) * TW / 2 - t.l * LX) * k, BOARD_Y + ((st.L.rMax / 2 - t.r) * TH / 2 + t.l * LY) * k, t.l * 0.5 + t.r * 0.02 + t.c * 0.004];
}
function present(st) { return st.board.filter((t) => !t.gone); }
function freePairs(st) {
  const list = present(st);
  const free = list.filter((t) => mmIsFree(list, t));
  const out = [];
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) if (free[i].k === free[j].k) out.push([free[i], free[j]]);
  return out;
}
function paint(st, t) {
  if (!t.a) return;
  let c = t.free ? IVORY : BLOCKED;
  if (st.hint && st.hint.indexOf(t) >= 0) c = HINTED;
  if (st.sel === t) c = PICKED;
  if (t.shown === c) return;
  t.shown = c;
  t.a.setColor(c);
}
function shade(st, game) {
  const list = present(st);
  for (const t of list) { t.free = mmIsFree(list, t); paint(st, t); }
  const pairs = freePairs(st);
  st.moves = pairs.length;
  game.set("pairsLeft", list.length / 2);
  game.set("movesLeft", pairs.length);
  game.set("movesText", pairs.length === 1 ? "1 free pair" : pairs.length ? pairs.length + " free pairs" : "No free pairs");
  if (!st.over && list.length && !pairs.length && !st.stuck) { st.stuck = true; game.wait(0.7, () => deadEnd(st, game)); }
}
function deadEnd(st, game) {
  st.stuck = false;
  if (st.over || freePairs(st).length || !present(st).length) return;
  if (st.boost.shuffle > 0) {
    game.popText("No pairs left: shuffling!", [0, BOARD_Y + 1, 6], { color: "#FFE08A", size: 0.42 });
    shuffle(st, game, true);
  } else finish(st, game, false, "No more moves");
}

function hitAt(st, w) {
  let hit = null;
  for (const t of present(st)) {
    const p = posOf(st, t);
    if (Math.abs(w[0] - p[0]) <= TW * st.k / 2 && Math.abs(w[1] - p[1]) <= TH * st.k / 2 && (!hit || t.l > hit.l)) hit = t;
  }
  return hit;
}
function select(st, game, t) {
  st.sel = t;
  const p = posOf(st, t);
  if (t.a) game.tween(t.a, { position: [p[0], p[1] + 0.1, p[2] + 0.03] }, 0.1, { ease: "out" });
  paint(st, t);
  game.sound("click", 0.5);
  game.vibrate(6);
}
function deselect(st, game) {
  const t = st.sel;
  st.sel = null;
  if (!t) return;
  if (t.a && !t.gone) game.tween(t.a, { position: posOf(st, t) }, 0.1, { ease: "out" });
  paint(st, t);
}
function clearHint(st) {
  const h = st.hint;
  st.hint = null;
  if (h) for (const t of h) paint(st, t);
}

function match(st, game, a, b) {
  st.sel = null;
  clearHint(st);
  a.gone = true; b.gone = true;
  st.history.push([a, b]);
  st.pairsDone++;
  st.combo = st.t - st.lastMatch < 4 ? st.combo + 1 : 1;
  st.lastMatch = st.t;
  const pa = posOf(st, a), pb = posOf(st, b);
  const mid = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2 + 0.3, 4];
  for (const t of [a, b]) {
    const act = t.a;
    if (!act) continue;
    const side = t === a ? -0.42 : 0.42;
    game.tween(act, { position: [mid[0] + side * st.k, mid[1], 4], scale: 1.12 * st.k }, 0.16, { ease: "out", then: () => {
      game.tween(act, { position: mid, scale: 0.2 }, 0.13, { ease: "in", then: () => { if (t.gone) act.hide(); } });
    } });
  }
  game.wait(0.28, () => game.burst(mid, { color: st.combo >= 3 ? "#FFD45E" : "#9FF0C8", color2: "#FFFFFF", count: 18 + st.combo * 4, speed: 3.2, shape: st.combo >= 3 ? "star" : "dot" }));
  game.sound(st.combo >= 3 ? "combo" : "coin", 0.6);
  game.note(NOTES[Math.min(NOTES.length - 1, st.combo - 1)], 0.16, { wave: "triangle", volume: 0.35, delay: 0.05 });
  game.vibrate(14);
  feedScore(st, game);
  if (st.combo >= 2) game.popText(st.combo >= 5 ? "On fire x" + st.combo + "!" : "Combo x" + st.combo, [mid[0], mid[1] + 0.6, 6], { color: st.combo >= 4 ? "#FFD45E" : "#FFFFFF", size: 0.45 });
  shade(st, game);
  if (!present(st).length) finish(st, game, true, "");
}

function tapAt(st, game, w) {
  if (st.over || st.t < 0.5) return;
  const hit = hitAt(st, w);
  if (!hit) { if (st.sel) deselect(st, game); return; }
  if (!mmIsFree(present(st), hit)) {
    if (hit.a) { hit.a.flash("#FFFFFF", 0.1); const p = posOf(st, hit); game.tween(hit.a, { position: [p[0] + 0.05, p[1], p[2]] }, 0.05, { then: () => { if (hit.a && st.sel !== hit) game.tween(hit.a, { position: posOf(st, hit) }, 0.08); } }); }
    game.sound("pop", 0.25);
    if (st.t - st.lastBlocked > 1.2) { st.lastBlocked = st.t; const p = posOf(st, hit); game.popText(present(st).some((u) => mmCovers(u, hit)) ? "Covered" : "Both sides blocked", [p[0], p[1] + 0.7, 6], { color: "#FFFFFF", size: 0.34 }); }
    return;
  }
  if (st.sel === hit) { deselect(st, game); return; }
  if (st.sel && st.sel.k === hit.k) { match(st, game, st.sel, hit); return; }
  if (st.sel) { const old = st.sel; deselect(st, game); if (old.a) old.a.flash("#FF8A80", 0.12); game.sound("pop", 0.3); }
  select(st, game, hit);
}

function undo(st, game) {
  if (st.over) return;
  const last = st.history.pop();
  if (!last) { game.popText("Nothing to undo", [0, -5, 6], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.3); return; }
  if (st.sel) deselect(st, game);
  clearHint(st);
  for (const t of last) {
    t.gone = false; t.shown = null;
    if (t.a) { t.a.show(); t.a.setScale(st.k, st.k, 1); game.tween(t.a, { position: posOf(st, t), scale: [st.k, st.k, 1] }, 0.2, { ease: "out" }); }
  }
  st.pairsDone--; st.undos++; st.combo = 0;
  game.sound("whoosh", 0.5);
  feedScore(st, game);
  shade(st, game);
}

function hint(st, game) {
  if (st.over) return;
  if (st.boost.hint <= 0) { game.popText("No hints left", [0, -5, 6], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.3); return; }
  const pairs = freePairs(st);
  if (!pairs.length) { game.popText("No pairs: shuffle!", [0, -5, 6], { color: "#FFFFFF", size: 0.42 }); return; }
  if (st.sel) deselect(st, game);
  clearHint(st);
  const pick = pairs[Math.floor(st.rnd() * pairs.length)];
  st.hint = pick;
  for (const t of pick) { paint(st, t); if (t.a) { t.a.flash("#FFFFFF", 0.2); const p = posOf(st, t); game.burst([p[0], p[1], 6], { color: "#9FE3FF", color2: "#FFFFFF", count: 10, speed: 1.6, shape: "star" }); } }
  st.boost.hint--; st.helpUsed++;
  game.set("hintsLeft", st.boost.hint);
  game.sound("select", 0.5);
  return pick;
}

function shuffle(st, game, auto) {
  if (st.over) return false;
  if (st.boost.shuffle <= 0) { if (!auto) { game.popText("No shuffles left", [0, -5, 6], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.3); } return false; }
  const list = present(st);
  if (list.length < 2) return false;
  if (st.sel) deselect(st, game);
  clearHint(st);
  const spots = list.map((t) => ({ c: t.c, r: t.r, l: t.l }));
  const order = mmPairOrder(spots, st.rnd, 120);
  // The tiles that are left, in twin pairs, go onto spot pairs that can be taken off in order.
  const byKind = {};
  for (const t of list) (byKind[t.k] = byKind[t.k] || []).push(t);
  let pairs = [];
  for (const k in byKind) { const a = byKind[k]; for (let i = 0; i + 1 < a.length; i += 2) pairs.push([a[i], a[i + 1]]); }
  for (let i = pairs.length - 1; i > 0; i--) { const j = Math.floor(st.rnd() * (i + 1)); const x = pairs[i]; pairs[i] = pairs[j]; pairs[j] = x; }
  if (order && pairs.length === order.length) {
    pairs.forEach((p, i) => { for (let m = 0; m < 2; m++) { p[m].c = order[i][m].c; p[m].r = order[i][m].r; p[m].l = order[i][m].l; } });
    st.solution = pairs;
  } else {
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(st.rnd() * (i + 1)); const x = spots[i]; spots[i] = spots[j]; spots[j] = x; }
    list.forEach((t, i) => { t.c = spots[i].c; t.r = spots[i].r; t.l = spots[i].l; });
    st.solution = null;
  }
  for (const t of list) { t.shown = null; if (t.a) game.tween(t.a, { position: posOf(st, t) }, 0.4, { ease: "inOut" }); }
  st.boost.shuffle--; st.helpUsed++; st.combo = 0;
  game.set("shuffleLeft", st.boost.shuffle);
  game.shake(0.08, 0.3);
  game.sound("whoosh", 0.7);
  if (!auto) game.popText("Shuffled!", [0, BOARD_Y + 1, 6], { color: "#FFFFFF", size: 0.5 });
  shade(st, game);
  return true;
}

// ---- a game feed's run (one clock over the layouts in order) and its preview card ----
/** The run's score: the levels before this one (kept in the score variable) plus this board's pairs. */
function feedScore(st, game) {
  if (!st.feedRun) return;
  game.set("score", st.base + st.pairsDone * FEED.pair + (st.cleared ? FEED.board : 0));
}
function clockText(s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
/** The preview card plays itself: a free pair now and then, one tile and then its twin. */
function demoStep(st, game, dt) {
  st.botT += dt;
  if (st.botT < FEED.botStep || st.t < 0.6 || st.stuck) return;
  st.botT = 0;
  if (st.sel && st.botNext && !st.botNext.gone) { const t = st.botNext; st.botNext = null; tapAt(st, game, posOf(st, t)); return; }
  const pairs = freePairs(st);
  if (!pairs.length) return;
  const pick = pairs[Math.floor(st.rnd() * pairs.length)];
  if (st.sel) deselect(st, game);
  tapAt(st, game, posOf(st, pick[0]));
  st.botNext = pick[1];
}

function finish(st, game, won, why) {
  if (st.over) return;
  st.over = true;
  if (st.feedRun) {
    // The clock goes on in the next level from where it stopped; a cleared board scores.
    game.set("feedTime", st.used0 + st.t);
    st.cleared = won;
    feedScore(st, game);
  }
  const L = st.L, levelNo = st.levelNo, secs = Math.round(st.t);
  const fast = st.t <= L.par, clean = st.helpUsed === 0;
  const stars = won ? 1 + (fast ? 1 : 0) + (clean ? 1 : 0) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const line = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
    const best = recordLevel(game, levelNo, stars, secs, line, true);
    game.set("resultTitle", stars === 3 ? "Flawless!" : "Board cleared!");
    game.set("resultLine1", L.tiles.length + " tiles in " + line + (best ? "  · best!" : ""));
    game.set("resultLine2", (fast ? "Under " + L.par + " s ✓" : "Par " + L.par + " s ✗") + "   ·   " + (clean ? "No help ✓" : "Hints or shuffles ✗"));
    game.set("canNext", levelNo < LEVELS.length);
    game.burst([0, BOARD_Y, 6], { color: "#FFD45E", color2: "#9FF0C8", count: 90, speed: 6, shape: "star" });
    game.flash("#FFFFFF", 0.25);
    game.sound("clear", 0.9);
    ["C5", "E5", "G5", "C6"].forEach((n, i) => game.note(n, 0.22, { wave: "triangle", volume: 0.35, delay: 0.12 * i }));
    game.wait(0.45, () => game.sound("cheer", 0.6));
  } else {
    game.set("resultTitle", why);
    game.set("resultLine1", present(st).length + " tiles were left");
    game.set("resultLine2", "Free the tiles that cover others first; hints and shuffles help");
    game.set("canNext", false);
    game.sound("over", 0.8);
    game.shake(0.2, 0.4);
  }
  game.wait(won ? 1.4 : 1.1, () => game.showScreen("Results"));
}

behaviour("Mahjong board", {
  settings: { level: 0, seed: 0 },
  start(me, game) {
    const st = this;
    const levelNo = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    const L = LEVELS[levelNo - 1];
    st.L = L; st.k = sizeOf(L); st.levelNo = levelNo; st.t = 0; st.over = false; st.rnd = makeRng(st.seed);
    st.board = L.tiles.map((t, i) => ({ i, c: t.c, r: t.r, l: t.l, k: t.k, s: t.s, gone: false, free: null, shown: null, a: null }));
    st.sel = null; st.hint = null; st.history = []; st.pairsDone = 0; st.combo = 0; st.lastMatch = -9; st.lastBlocked = -9;
    st.undos = 0; st.helpUsed = 0; st.stuck = false; st.solution = null;
    st.boost = { hint: L.hints, shuffle: L.shuffles };
    // In a game feed: a run is the layouts in order on one clock (the feed restarts this scene for the
    // next layout; the score and the time used so far stay in their variables); the preview plays itself.
    st.feedRun = game.feed.mode === "play"; st.demo = game.feed.mode === "preview";
    st.base = st.feedRun ? Number(game.get("score")) || 0 : 0; st.cleared = false;
    st.used0 = st.feedRun ? Number(game.get("feedTime")) || 0 : 0; st.leftShown = -1;
    st.botT = 0; st.botNext = null;
    if (st.feedRun) { feedScore(st, game); game.set("feedClock", clockText(Math.max(0, Math.ceil(FEED.secs - st.used0)))); }
    game.set("level", levelNo); game.set("levelName", L.name); game.set("won", false); game.set("canNext", false);
    game.set("hintsLeft", st.boost.hint); game.set("shuffleLeft", st.boost.shuffle);
    game.set("par", L.par); game.set("timeUsed", 0);
    // Tiles drop in, layer by layer.
    for (const t of st.board) {
      const p = posOf(st, t);
      t.a = game.spawn("Tile " + (t.s + 1), [p[0], p[1] + 7, p[2]]);
      if (t.a) t.a.setScale(st.k, st.k, 1);
      if (t.a) game.wait(0.08 * t.l + 0.003 * t.i, () => { if (t.a && !t.gone) game.tween(t.a, { position: posOf(st, t) }, 0.3, { ease: "out" }); });
    }
    shade(st, game);
    game.wait(0.3, () => game.popText(L.name, [0, BOARD_Y + (L.rMax / 2 + 1) * TH * st.k / 2 + 0.6, 7], { color: "#FFFFFF", size: 0.6, life: 1.3 }));
    // HUD buttons call these.
    // (The preview card's bot plays alone: the buttons wait for a real run.)
    me.undo = () => (st.demo ? undefined : undo(st, game));
    me.hint = () => (st.demo ? undefined : hint(st, game));
    me.shuffle = () => (st.demo ? false : shuffle(st, game, false));
    st.core = {
      isFree: (t) => mmIsFree(present(st), t),
      tapTile: (t) => tapAt(st, game, posOf(st, t)),
      pairs: () => freePairs(st),
      present: () => present(st),
      refresh: () => shade(st, game),
    };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    const shown = Math.floor(st.t);
    if (shown !== game.get("timeUsed")) game.set("timeUsed", shown);
    if (st.feedRun) {
      const used = st.used0 + st.t, left = Math.max(0, Math.ceil(FEED.secs - used));
      if (left !== st.leftShown) { st.leftShown = left; game.set("feedClock", clockText(left)); }
      if (used >= FEED.secs) finish(st, game, false, "Time's up");
    }
    if (st.demo) demoStep(st, game, dt);
  },
  on: {
    // The preview card ignores touches (the feed turns a tap on it into Play).
    pointerDown(me, game, p) { if (p && p.world && game.feed.mode !== "preview") tapAt(this, game, p.world); },
  },
});
`.replace('__LEVELS__', JSON.stringify(MJ_LEVELS.map((L) => ({ ...L, order: undefined }))));

// ---------- tile art ----------

const C = {
  bg: '#123B32', felt: '#185244', lattice: '#1D5E4D', ivory: '#FFF8E7', bevel: '#E6D8B8', side: '#2FA57A', sideDark: '#1F7A59',
  ink: '#1E2A44', seal: '#B8291F', pip: '#1F5FAF', pipRed: '#D2452F', pipGreen: '#1E9B55', bamboo: '#2E9B57', bambooRed: '#C8342B',
};
const POST: PostSettings = { enabled: true, bloom: 0.14, bloomThreshold: 0.88, vignette: 0.32, saturation: 1.08, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.2 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#F6D98B', dim: '#CFE8DD', panel: 'rgba(14,48,40,0.92)', gold: '#FFD45E' };

/** A small flat disc facing the camera (thin, so it stays on its tile in draw order). */
function dot(name: string, pos: [number, number], d: number, color: string, parent: string): SceneObject {
  return shape(name, 'cylinder', [pos[0], pos[1], 0.003], [d, 0.002, d], color, { unlit: true, rot: [90, 0, 0], parent });
}

const PIP_SPOTS: Array<Array<[number, number]>> = [
  [[0, 0]],
  [[0, 0.24], [0, -0.24]],
  [[-0.2, 0.3], [0, 0], [0.2, -0.3]],
  [[-0.17, 0.22], [0.17, 0.22], [-0.17, -0.22], [0.17, -0.22]],
  [[-0.2, 0.3], [0.2, 0.3], [0, 0], [-0.2, -0.3], [0.2, -0.3]],
  [[-0.17, 0.3], [0.17, 0.3], [-0.17, 0], [0.17, 0], [-0.17, -0.3], [0.17, -0.3]],
  [[-0.21, 0.38], [0, 0.27], [0.21, 0.16], [-0.17, -0.08], [0.17, -0.08], [-0.17, -0.34], [0.17, -0.34]],
  [[-0.17, 0.36], [0.17, 0.36], [-0.17, 0.12], [0.17, 0.12], [-0.17, -0.12], [0.17, -0.12], [-0.17, -0.36], [0.17, -0.36]],
  [[-0.22, 0.3], [0, 0.3], [0.22, 0.3], [-0.22, 0], [0, 0], [0.22, 0], [-0.22, -0.3], [0, -0.3], [0.22, -0.3]],
];
const BAMBOO_SPOTS: Array<Array<[number, number]>> = [
  [],
  [[0, 0.19], [0, -0.19]],
  [[0, 0.19], [-0.13, -0.19], [0.13, -0.19]],
  [[-0.13, 0.19], [0.13, 0.19], [-0.13, -0.19], [0.13, -0.19]],
  [[-0.2, 0.19], [0.2, 0.19], [0, 0], [-0.2, -0.19], [0.2, -0.19]],
  [[-0.22, 0.19], [0, 0.19], [0.22, 0.19], [-0.22, -0.19], [0, -0.19], [0.22, -0.19]],
  [[0, 0.33], [-0.22, 0], [0, 0], [0.22, 0], [-0.22, -0.33], [0, -0.33], [0.22, -0.33]],
  [[-0.25, 0.19], [-0.085, 0.19], [0.085, 0.19], [0.25, 0.19], [-0.25, -0.19], [-0.085, -0.19], [0.085, -0.19], [0.25, -0.19]],
  [[-0.22, 0.33], [0, 0.33], [0.22, 0.33], [-0.22, 0], [0, 0], [0.22, 0], [-0.22, -0.33], [0, -0.33], [0.22, -0.33]],
];

/** The picture parts of a tile face (children of the tile body). */
function iconParts(v: number, name: string, parent: string): SceneObject[] {
  const out: SceneObject[] = [];
  if (v < 9) {
    const n = v + 1;
    if (n === 1) {
      out.push(dot(`${name} ring`, [0, 0], 0.54, C.pip, parent), dot(`${name} core`, [0, 0], 0.34, C.pipRed, parent), dot(`${name} eye`, [0, 0], 0.12, C.ivory, parent));
      out[1].position[2] = 0.0035; out[2].position[2] = 0.004;
      return out;
    }
    const d = n >= 7 ? 0.17 : 0.2;
    PIP_SPOTS[v].forEach((p, i) => {
      const col = n === 9 ? [C.pip, C.pipRed, C.pipGreen][Math.floor(i / 3)] : n === 7 ? (i < 3 ? C.pipGreen : C.pipRed) : n === 5 && i === 2 ? C.pipRed : n === 6 ? (i < 2 ? C.pipGreen : C.pipRed) : (i % 2 ? C.pipGreen : C.pip);
      out.push(dot(`${name} pip ${i + 1}`, p, d, col, parent));
    });
    return out;
  }
  if (v < 18) {
    const n = v - 8;
    if (n === 1) {
      out.push(
        quad(`${name} stem`, [0, -0.08, 0.003], 0.1, 0.62, C.bamboo, { parent }),
        quad(`${name} leaf L`, [-0.14, 0.06, 0.0032], 0.28, 0.09, '#47B86F', { parent, rot: 32 }),
        quad(`${name} leaf R`, [0.14, -0.06, 0.0032], 0.28, 0.09, '#47B86F', { parent, rot: -32 }),
        dot(`${name} bud`, [0, 0.3], 0.16, C.bambooRed, parent),
      );
      return out;
    }
    const h = n === 7 || n === 9 ? 0.27 : 0.32;
    BAMBOO_SPOTS[n - 1].forEach((p, i) => {
      const red = (n === 5 && i === 2) || (n === 7 && i === 0) || (n === 9 && i % 3 === 1);
      out.push(quad(`${name} cane ${i + 1}`, [p[0], p[1], 0.003], 0.1, h, red ? C.bambooRed : C.bamboo, { parent }));
    });
    return out;
  }
  if (v < 27) {
    const n = v - 17;
    out.push(
      words(`${name} numeral`, String(n), [0, 0.17, 0.003], 0.56, C.seal, parent),
      quad(`${name} seal`, [0, -0.29, 0.003], 0.34, 0.28, C.seal, { parent }),
      quad(`${name} seal mark`, [0, -0.29, 0.0035], 0.12, 0.12, C.ivory, { parent, rot: 45 }),
    );
    return out;
  }
  if (v < 31) {
    const w = v - 27;
    out.push(
      words(`${name} letter`, WINDS[w], [0, 0.15, 0.003], 0.56, C.ink, parent),
      words(`${name} arrow`, WIND_ARROWS[w], [0, -0.28, 0.003], 0.54, C.pipGreen, parent),
    );
    return out;
  }
  if (v < 34) {
    const [main, light] = GEMS[v - 31];
    out.push(
      quad(`${name} gem`, [0, 0, 0.003], 0.42, 0.42, main, { parent, rot: 45 }),
      quad(`${name} facet`, [0, 0, 0.0035], 0.2, 0.2, light, { parent, rot: 45 }),
      quad(`${name} glint`, [-0.07, 0.1, 0.004], 0.06, 0.06, '#FFFFFF', { parent, rot: 45 }),
    );
    return out;
  }
  const [petal, heart] = FLOWERS[v - 34];
  out.push(quad(`${name} stem`, [0, -0.3, 0.003], 0.05, 0.32, C.bamboo, { parent }));
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / 5;
    out.push(dot(`${name} petal ${i + 1}`, [Math.cos(a) * 0.15, 0.08 + Math.sin(a) * 0.15], 0.2, petal, parent));
  }
  const core = dot(`${name} heart`, [0, 0.08], 0.14, heart, parent);
  core.position[2] = 0.0035;
  out.push(core);
  return out;
}

/** A whole tile: the ivory face (the object scripts tint), a cream bevel and a jade back showing as its thickness. */
function tileObjects(name: string, v: number, pos: [number, number, number], scale = 1, o: { about?: string; rot?: number } = {}): SceneObject[] {
  const body = quad(name, pos, (TILE.w - 0.08) * scale, (TILE.h - 0.08) * scale, C.ivory, { about: o.about, rot: o.rot, ignoreTaps: true });
  const parts = [
    body,
    quad(`${name} bevel`, [0.035, -0.04, -0.0015], TILE.w - 0.08, TILE.h - 0.08, C.bevel, { parent: body.id }),
    quad(`${name} back`, [0.075, -0.085, -0.003], TILE.w - 0.08, TILE.h - 0.08, C.side, { parent: body.id }),
    ...iconParts(v, name, body.id),
  ];
  if (scale !== 1) for (const p of parts.slice(1)) {
    p.position = [p.position[0] * scale, p.position[1] * scale, p.position[2]];
    if (p.sprite) { p.sprite.width *= scale; p.sprite.height *= scale; }
    else if (p.kind === 'text' && p.text) p.text.size *= scale;
    else p.scale = [p.scale[0] * scale, p.scale[1], p.scale[2] * scale];
  }
  return parts;
}

/** The felt table and a faint lattice. */
function table(): SceneObject[] {
  const out: SceneObject[] = [
    quad('Felt', [0, 0, -3], 12, 20, C.felt, { ignoreTaps: true, about: 'The jade felt under the tiles.' }),
    quad('Felt border', [0, LAYOUT.boardY, -2.9], 7.7, 11.4, '#1B5A4A', { ignoreTaps: true }),
  ];
  for (let i = -3; i <= 3; i++) out.push(quad(`Lattice V ${i + 4}`, [i * 1.25, 0, -2.95], 0.04, 20, C.lattice, { ignoreTaps: true, batch: true }));
  for (let i = -7; i <= 7; i++) out.push(quad(`Lattice H ${i + 8}`, [0, i * 1.25, -2.95], 12, 0.04, C.lattice, { ignoreTaps: true, batch: true }));
  return out;
}

// ---------- the project ----------

export function mahjongMatchProject(): Project {
  const p = newProject('Mahjong Match', '2d');
  p.example = 'mahjongmatch';
  p.settings.ui = { theme: 'storybook', primary: '#C8402F', accent: '#F6D98B', text: '#FFFFFF', panel: 'rgba(14,48,40,0.92)', radius: 16 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('pairsLeft', 0), newVariable('movesLeft', 0), newVariable('movesText', ''), newVariable('timeUsed', 0), newVariable('par', 0),
    newVariable('hintsLeft', 0), newVariable('shuffleLeft', 0),
    newVariable('score', 0), newVariable('feedTime', 0), newVariable('feedClock', ''),
  ];

  const script = newScript('Mahjong board', 'developer', MAHJONG_SOURCE);
  script.steps = [
    'Lay out the level\'s mound from the tile templates (Tile 1-38, one per picture); blocked tiles are shaded.',
    'A tile is free when nothing lies on it and its left or right side is open. Tap a free tile, then a free twin: the pair flies off. Any flower matches any flower.',
    'Quick matches in a row build a combo. Clear every tile to win.',
    'Hint shows a free pair, Shuffle re-deals the tiles that are left into a solvable deal, Undo puts the last pair back.',
    'No free pair: the board shuffles itself, or the round is lost when no shuffles are left.',
    'Stars: cleared, under the par time, no hints or shuffles. The best time is saved per level.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: MJ_LEVELS.length, step: 1 },
    { key: 'seed', label: 'Shuffle seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: MJ_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Mahjong HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '⏱ {timeUsed} / {par}', anchor: 'top', align: 'left', size: 'normal', color: '#F6D98B', showWhen: { name: 'feedMode', op: 'ne', value: 'play' } }),
    el({ type: 'text', text: '⏱ {feedClock}', anchor: 'top', align: 'left', size: 'normal', color: '#F6D98B', showWhen: { name: 'feedMode', op: 'eq', value: 'play' } }),
    el({ type: 'text', text: '{pairsLeft} pairs', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{movesText}', anchor: 'top', align: 'center', size: 'normal', color: '#9FF0C8' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '↶ Undo', anchor: 'bottom', align: 'left', size: 'small', color: '#4F8FD8', actions: [act('callScript', { target: 'Board', method: 'undo' })] }),
    el({ type: 'button', text: '💡 Hint {hintsLeft}', anchor: 'bottom', align: 'center', size: 'small', color: '#E0A13A', actions: [act('callScript', { target: 'Board', method: 'hint' })] }),
    el({ type: 'button', text: 'Shuffle\u00A0{shuffleLeft}', anchor: 'bottom', align: 'right', size: 'small', color: '#C8402F', actions: [act('callScript', { target: 'Board', method: 'shuffle' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#F6D98B' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Mahjong Match', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'MAHJONG MATCH', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Find the twins, clear the mound', anchor: 'top', color: '#F6D98B' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD45E' }),
    el({ type: 'text', text: 'Tap two free tiles with the same picture', anchor: 'bottom', size: 'small', color: '#CFE8DD' }),
    el({ type: 'text', text: 'Free: nothing on top, left or right side open', anchor: 'bottom', size: 'small', color: '#CFE8DD' }),
    el({ type: 'text', text: 'Any flower matches any flower', anchor: 'bottom', size: 'small', color: '#CFE8DD' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD45E' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The table: the Mahjong board script lays out the level from the tile templates (Tile 1-38) and runs the matching.';
  play.hud = [hud.id];
  const tpls: SceneObject[] = [];
  for (let v = 0; v < VISUALS; v++) {
    const parts = tileObjects(`Tile ${v + 1}`, v, [0, 0, 0], 1, { about: `Template: a tile showing the ${visualName(v)}.` });
    template(parts[0]);
    tpls.push(...parts);
  }
  const ctrl = newObject('group', 'Board', [0, 0, 0]);
  ctrl.about = 'Runs the level: the Mahjong board script. The Undo, Hint and Shuffle buttons call its undo, hint and shuffle.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0 })];
  play.objects.push(...table(), ...tpls, ctrl);
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(MJ_LEVELS.map((_, i) => String(i + 1)), {
    w: 1.8, h: 1.8, gap: 0.28, cols: 3, center: [0, -1.0], edge: '#F6D98B', label: '#FFFFFF', stars: '#FFE27A', info: '#E3F4EC',
    labelSize: 0.7, starsSize: 0.36, infoSize: 0.25, labelY: 0.2, starsY: -0.38, infoY: -0.66,
  }, lockArt.id);
  const decor = [
    ...tileObjects('Levels tile 1', 31, [-1.3, 5.0, -0.5], 1.15, { rot: -8 }),
    ...tileObjects('Levels tile 2', 0, [0, 5.25, -0.4], 1.15),
    ...tileObjects('Levels tile 3', 34, [1.3, 5.0, -0.5], 1.15, { rot: 8 }),
  ];
  decor[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 0.8 })];
  const levels = levelsScene(C.bg, ORTHO, POST, tiles, picker, { count: MJ_LEVELS.length, playScene: 'Play', tileColor: '#C8402F', doneColor: '#2FA57A', lockedColor: '#24493F', perfectColor: '#E0A100' }, levelsHudScreen.id, [...table(), ...decor]);

  // ---- menu: a little mound of tiles ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: a small mound of tiles on the felt.';
  menu.hud = [menuScreen.id];
  const mound: Array<[number, number, number, number]> = [
    [-1.65, 0.0, 0, 18], [-0.55, 0.0, 0, 34], [0.55, 0.0, 0, 27], [1.65, 0.0, 0, 4],
    [-1.65, -1.45, 0, 9], [-0.55, -1.45, 0, 31], [0.55, -1.45, 0, 13], [1.65, -1.45, 0, 22],
    [-1.1, -0.72, 1, 32], [0, -0.72, 1, 2], [1.1, -0.72, 1, 36], [-0.55, -0.72, 2, 33], [0.55, -0.72, 2, 0],
  ];
  const mtiles: SceneObject[] = [];
  mound.forEach(([x, y, l, v], k) => {
    const s = 1.3;
    mtiles.push(...tileObjects(`Menu tile ${k + 1}`, v, [x - l * LAYOUT.lx * s, y + l * LAYOUT.ly * s + 0.6, l * 0.5 + k * 0.004 + (y < -1 ? 0.03 : 0)], s));
  });
  const topTile = mtiles.find((o) => o.name === 'Menu tile 13')!;
  topTile.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.1, speed: 0.7 })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: MJ_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...table(), ...mtiles, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
