/**
 * Word Wheel: a 2D word-connect game in portrait (plays like the popular letter-wheel crossword
 * games). A wheel of letters sits at the bottom; swipe across the letters to spell a word, lift to
 * send it. Words of the crossword above fill in; other real words the letters make are bonus words
 * (coins). Shuffle turns the wheel's letters around; a hint (25 coins) reveals a letter. Twenty-four
 * levels from four-letter wheels to seven, three stars each: solved, no hints, under the par time.
 *
 * Levels are built here, not by hand: each starts from a base word (the wheel), takes the list words
 * its letters can spell (src/examples/word/words.ts) and lays a crossword out of them, so every grid
 * word can be made from the wheel. The test lays every level out again, checks the crossings and plays
 * each one through the script by swiping.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { ORTHO, RNG_JS, WORD_KIT_JS, disc, label, makeRng, shuffled, startScreen, template, tile } from './common';
import { canMake, wordsFrom } from './words';

// ---------- levels ----------

export interface WheelWord { w: string; r: number; c: number; d: 'h' | 'v' }
export interface WheelLevel { base: string; words: WheelWord[]; rows: number; cols: number; bonus: string[]; par: number }

/** The wheel of each level (its letters), shortest first. */
export const WHEEL_BASES = [
  'care', 'east', 'part', 'pale',
  'stone', 'heart', 'plane', 'bread', 'trace', 'smile',
  'garden', 'forest', 'winter', 'dancer', 'orange', 'travel', 'planet',
  'rainbow', 'picture', 'captain', 'stories', 'teacher', 'painter', 'harvest',
];

/** How many words the crossword of a level holds. */
export function gridTarget(level: number, base: string): number {
  if (base.length === 4) return level === 1 ? 3 : 4;
  if (base.length === 5) return level < 8 ? 5 : 6;
  if (base.length === 6) return 7;
  return level < 22 ? 8 : 9;
}

export const GRID_MAX = { cols: 9, rows: 8 };

interface Cell { ch: string; h: boolean; v: boolean }

/** Tries to put `w` on the grid at (r, c) going d: returns the number of crossings, or -1 when it does not fit. */
function fits(grid: Map<string, Cell>, w: string, r: number, c: number, d: 'h' | 'v'): number {
  const dr = d === 'v' ? 1 : 0, dc = d === 'h' ? 1 : 0;
  const at = (rr: number, cc: number) => grid.get(`${rr},${cc}`);
  if (at(r - dr, c - dc) || at(r + dr * w.length, c + dc * w.length)) return -1;
  let cross = 0;
  for (let i = 0; i < w.length; i++) {
    const rr = r + dr * i, cc = c + dc * i;
    const cell = at(rr, cc);
    if (cell) {
      if (cell.ch !== w[i] || (d === 'h' ? cell.h : cell.v)) return -1;
      cross++;
    } else if (at(rr + dc, cc + dr) || at(rr - dc, cc - dr)) return -1;   // nothing alongside a new letter
  }
  return cross;
}

function bounds(grid: Map<string, Cell>) {
  let r0 = Infinity, r1 = -Infinity, c0 = Infinity, c1 = -Infinity;
  for (const k of grid.keys()) { const [r, c] = k.split(',').map(Number); r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
  return { r0, r1, c0, c1 };
}

function put(grid: Map<string, Cell>, w: string, r: number, c: number, d: 'h' | 'v') {
  for (let i = 0; i < w.length; i++) {
    const k = `${r + (d === 'v' ? i : 0)},${c + (d === 'h' ? i : 0)}`;
    const cell = grid.get(k) ?? { ch: w[i], h: false, v: false };
    if (d === 'h') cell.h = true; else cell.v = true;
    grid.set(k, cell);
  }
}

/** One greedy crossword from an ordering of words: the first word across, then each word where it crosses best. */
function lay(order: string[], target: number, rnd: () => number): { placed: WheelWord[]; cross: number; area: number } {
  const grid = new Map<string, Cell>();
  const placed: WheelWord[] = [];
  let crossings = 0;
  for (const w of order) {
    if (placed.length >= target) break;
    if (!placed.length) { put(grid, w, 0, 0, 'h'); placed.push({ w, r: 0, c: 0, d: 'h' }); continue; }
    let best: { r: number; c: number; d: 'h' | 'v'; score: number; cross: number } | null = null;
    for (const [k, cell] of grid) {
      const [r, c] = k.split(',').map(Number);
      for (let i = 0; i < w.length; i++) {
        if (w[i] !== cell.ch) continue;
        for (const d of ['h', 'v'] as const) {
          const sr = d === 'v' ? r - i : r, sc = d === 'h' ? c - i : c;
          const cross = fits(grid, w, sr, sc, d);
          if (cross < 1) continue;
          const b = bounds(grid);
          const r0 = Math.min(b.r0, sr), c0 = Math.min(b.c0, sc);
          const r1 = Math.max(b.r1, sr + (d === 'v' ? w.length - 1 : 0)), c1 = Math.max(b.c1, sc + (d === 'h' ? w.length - 1 : 0));
          const rows = r1 - r0 + 1, cols = c1 - c0 + 1;
          if (rows > GRID_MAX.rows || cols > GRID_MAX.cols) continue;
          // Crossings first, then a compact, squarish grid, then a little randomness.
          const score = cross * 10 - rows * cols * 0.3 - Math.abs(rows - cols * 0.9) + rnd() * 2;
          if (!best || score > best.score) best = { r: sr, c: sc, d, score, cross };
        }
      }
    }
    if (best) { put(grid, w, best.r, best.c, best.d); placed.push({ w, r: best.r, c: best.c, d: best.d }); crossings += best.cross; }
  }
  const b = bounds(grid);
  for (const p of placed) { p.r -= b.r0; p.c -= b.c0; }
  return { placed, cross: crossings, area: (b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1) };
}

/** Builds level n (1-based): the crossword and the bonus words of its wheel. */
export function buildWheelLevel(n: number): WheelLevel {
  const base = WHEEL_BASES[n - 1];
  const target = gridTarget(n, base);
  const all = wordsFrom(base);
  const others = all.filter((w) => w !== base);
  let best: { placed: WheelWord[]; cross: number; area: number } | null = null;
  for (let tryNo = 0; tryNo < 60; tryNo++) {
    const rnd = makeRng(9001 + n * 131 + tryNo * 7);
    // The base word first; then a mix leaning to longer words (a few three-letter words keep it friendly).
    const pool = shuffled(others, rnd).sort((a, b) => (b.length - a.length) + (rnd() - 0.5) * 2.2);
    const res = lay([base, ...pool], target, rnd);
    const better = !best || res.placed.length > best.placed.length
      || (res.placed.length === best.placed.length && (res.cross * 4 - res.area * 0.15 > best.cross * 4 - best.area * 0.15));
    if (better) best = res;
  }
  const placed = best!.placed;
  const inGrid = new Set(placed.map((p) => p.w));
  const rows = Math.max(...placed.map((p) => p.r + (p.d === 'v' ? p.w.length : 1)));
  const cols = Math.max(...placed.map((p) => p.c + (p.d === 'h' ? p.w.length : 1)));
  return { base, words: placed, rows, cols, bonus: all.filter((w) => !inGrid.has(w)), par: 15 + placed.length * 7 };
}

export const WHEEL_LEVELS: WheelLevel[] = WHEEL_BASES.map((_, i) => buildWheelLevel(i + 1));

/** The letters of every cell of a level ("r,c" → letter); throws when two words disagree on a crossing. */
export function gridCells(L: WheelLevel): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of L.words) for (let i = 0; i < p.w.length; i++) {
    const k = `${p.r + (p.d === 'v' ? i : 0)},${p.c + (p.d === 'h' ? i : 0)}`;
    if (m.has(k) && m.get(k) !== p.w[i]) throw new Error(`${L.base}: ${p.w} disagrees at ${k}`);
    m.set(k, p.w[i]);
  }
  return m;
}

export { canMake };

/** Where things sit on the screen (world units, ortho half-height 8.44). */
export const WHEEL_LAYOUT = { gridTop: 6.45, gridBottom: 0.95, gridW: 7.4, maxCell: 0.95, previewY: 0.2, wheelY: -3.05, wheelR: 2.15, letterD: 1.08, hintCost: 25 };

// ---------- the script ----------

export const WORD_WHEEL_SOURCE = `// Word wheel: swipe across the letters to spell a word; lift to send it. Grid words fill the
// crossword, other real words are bonus words (+2 coins). The HUD buttons call me.shuffle() and me.hint().
const LEVELS = __LEVELS__;
const LAY = ${JSON.stringify(WHEEL_LAYOUT)};
${PROGRESS_JS}
${WORD_KIT_JS}
function cellSize(L) { return Math.min(LAY.maxCell, LAY.gridW / L.cols, (LAY.gridTop - LAY.gridBottom) / L.rows); }
function cellX(st, c) { return (c - (st.L.cols - 1) / 2) * st.cs; }
function cellY(st, r) { return (LAY.gridTop + LAY.gridBottom) / 2 + ((st.L.rows - 1) / 2 - r) * st.cs; }
function ringR(n) { return n <= 4 ? 1.12 : n <= 5 ? 1.28 : n <= 6 ? 1.4 : 1.5; }
function letterPos(st, slot) {
  const n = st.letters.length, a = Math.PI / 2 - slot * 2 * Math.PI / n;
  return [Math.cos(a) * ringR(n), LAY.wheelY + Math.sin(a) * ringR(n), 0.3];
}

function setPreview(st, game, text, color) {
  const p = game.find("Preview"), pill = game.find("Preview pill");
  if (p) { p.setText(text); p.setColor(color || "#FFFFFF"); }
  if (pill) { if (text) { pill.show(); pill.setScale(0.5 + 0.42 * text.length, 1, 1); } else pill.hide(); }
}

function letterAt(st, w, reach) {
  if (!w) return -1;
  let best = -1, bd = reach;
  st.letters.forEach((l, i) => { const p = letterPos(st, l.slot); const d = Math.hypot(w[0] - p[0], w[1] - p[1]); if (d < bd) { bd = d; best = i; } });
  return best;
}

function paintPath(st, game, finger) {
  st.letters.forEach((l, i) => {
    const on = st.path.indexOf(i) >= 0;
    if (l.disc) l.disc.setColor(on ? "#FF8A3D" : "#FDF6E3");
    if (l.label) l.label.setColor(on ? "#FFFFFF" : "#2B2F4A");
  });
  // One link per step of the path, plus one to the finger.
  const pts = st.path.map((i) => letterPos(st, st.letters[i].slot));
  if (finger && st.path.length) pts.push([finger[0], finger[1], 0.2]);
  while (st.links.length < pts.length - 1) { const a = game.spawn("Link", [0, 0, 0.2]); st.links.push(a); }
  st.links.forEach((a, k) => {
    if (!a) return;
    if (k >= pts.length - 1) { a.hide(); return; }
    const p = pts[k], q = pts[k + 1], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    a.show();
    a.setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.2);
    a.setScale(Math.max(0.01, len), 1, 1);
    a.setRotation(0, 0, Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI);
  });
  setPreview(st, game, st.path.map((i) => st.letters[i].ch.toUpperCase()).join(""), "#FFFFFF");
}

function reveal(st, game, key, delay, hinted) {
  const cell = st.cells[key];
  if (!cell || cell.shown) return false;
  cell.shown = true;
  cell.hinted = !!hinted;
  game.wait(delay, () => {
    if (cell.a) { cell.a.setColor(hinted ? "#FFE3A3" : "#FF9F43"); const s = cell.a.scale; cell.a.setScale(s[0] * 1.25, s[1] * 1.25, 1); game.tween(cell.a, { scale: s }, 0.22, { ease: "back" }); }
    if (cell.label) { cell.label.setText(cell.ch.toUpperCase()); cell.label.setColor(hinted ? "#8A4B00" : "#FFFFFF"); }
  });
  return true;
}

function checkWords(st, game) {
  // A word is found once all its cells show (hints can finish a word).
  for (const w of st.words) {
    if (w.found) continue;
    if (w.keys.every((k) => st.cells[k].shown)) { w.found = true; }
  }
  game.set("wordsLeft", st.words.filter((w) => !w.found).length);
  feedScore(st, game);
  if (st.words.every((w) => w.found)) finish(st, game);
}

function submit(st, game) {
  const word = st.path.map((i) => st.letters[i].ch).join("");
  st.path = [];
  paintPath(st, game, null);
  if (word.length < 3) { setPreview(st, game, "", ""); return; }
  st.tries++;
  const W = st.words.find((x) => x.w === word);
  if (W && !W.found) {
    W.found = true;
    st.foundOrder.push(word);
    W.keys.forEach((k, i) => reveal(st, game, k, i * 0.06, false));
    const mid = W.keys[Math.floor(W.keys.length / 2)], c = st.cells[mid];
    [0, 4, 7, 12].slice(0, Math.min(4, word.length - 1)).forEach((s, i) => game.note(60 + s + st.found * 2, 0.16, { wave: "triangle", delay: i * 0.07, volume: 0.5 }));
    st.found++;
    game.wait(0.1, () => { if (c) game.burst([cellX(st, c.c), cellY(st, c.r), 1], { color: "#FFD166", color2: "#FFFFFF", count: 18, speed: 3, shape: "star" }); });
    game.popText(word.toUpperCase(), [0, LAY.previewY + 0.3, 2], { color: "#FFD166", size: 0.55 });
    game.vibrate(15);
    setPreview(st, game, "", "");
    checkWords(st, game);
    return;
  }
  if (W || st.bonusFound[word]) {
    game.popText("Already found", [0, LAY.previewY + 0.5, 2], { color: "#E0267D", size: 0.6 });
    game.sound("pop", 0.4);
    if (W) for (const k of W.keys) { const cell = st.cells[k]; if (cell.a) cell.a.flash("#FFFFFF", 0.15); }
    setPreview(st, game, "", "");
    return;
  }
  if (st.bonus.indexOf(word) >= 0) {
    st.bonusFound[word] = true;
    st.bonusCount++;
    game.set("bonusCount", st.bonusCount);
    feedScore(st, game);
    game.add("coins", 2);
    game.sound("coin", 0.6);
    game.popText("Bonus word! +2", [0, LAY.previewY + 0.5, 2], { color: "#7FE3FF", size: 0.5 });
    game.burst([0, LAY.previewY, 1], { color: "#7FE3FF", color2: "#FFFFFF", count: 14, speed: 2.5, shape: "dot" });
    setPreview(st, game, "", "");
    return;
  }
  // Not a word: the preview shakes red.
  setPreview(st, game, word.toUpperCase(), "#FF6B6B");
  game.sound("fail", 0.3);
  game.vibrate(30);
  const p = game.find("Preview");
  if (p) { [0.18, -0.18, 0.12, -0.12, 0].forEach((dx, i) => game.wait(i * 0.05, () => p.setPosition(dx, LAY.previewY, 0.6))); }
  game.wait(0.5, () => { if (!st.path.length) setPreview(st, game, "", ""); });
}

function finish(st, game) {
  if (st.over) return;
  st.over = true;
  const L = st.L, used = st.t, fast = used <= L.par, clean = st.hints === 0;
  const stars = 1 + (fast ? 1 : 0) + (clean ? 1 : 0);
  const secs = Math.round(used);
  const reward = 10 + (clean ? 5 : 0);
  game.add("coins", reward);
  recordLevel(game, st.levelNo, stars, secs, Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0"), true);
  game.set("won", true);
  game.set("resultStars", starLine(stars));
  game.set("resultTitle", stars === 3 ? "Brilliant!" : stars === 2 ? "Great!" : "Solved!");
  game.set("resultLine1", st.words.length + " words · " + st.bonusCount + " bonus · +" + (reward + st.bonusCount * 2) + " coins");
  game.set("resultLine2", (fast ? "Under " + L.par + " s ✓" : "Par " + L.par + " s ✗") + "   ·   " + (clean ? "No hints ✓" : "Hints used ✗"));
  game.set("canNext", st.levelNo < (feedMode(game) ? FEED_LEVELS : LEVELS.length));
  game.burst([0, (LAY.gridTop + LAY.gridBottom) / 2, 2], { color: "#FFD166", color2: "#FF8FAB", count: 90, speed: 6, shape: "star" });
  game.flash("#FFFFFF", 0.2);
  game.sound("clear", 0.9);
  game.wait(0.35, () => game.sound("cheer", 0.5));
  game.wait(1.3, () => game.showScreen("Results"));
}

// In a game feed: a run is the first FEED_LEVELS wheels; the score is the words found (grid and bonus).
const FEED_LEVELS = 3;
function feedMode(game) { return (game.feed && game.feed.mode) || null; }
function feedScore(st, game) {
  if (feedMode(game)) game.set("wordsFound", st.words.filter((w) => w.found).length + st.bonusCount);
}

/** The wheel letters (indexes) that spell word, each letter used once; null when the wheel cannot. */
function spell(st, word) {
  const used = {}, out = [];
  for (const ch of word) {
    const i = st.letters.findIndex((l, k) => l.ch === ch && !used[k]);
    if (i < 0) return null;
    used[i] = true;
    out.push(i);
  }
  return out;
}

/** The preview's player: swipes the grid words one by one (a bonus word now and then), letter by letter. */
function demoStep(st, game, dt) {
  if (!st.bot) {
    st.botWait -= dt;
    if (st.botWait > 0) return;
    const open = st.words.filter((w) => !w.found);
    if (!open.length) return;
    const extra = st.bonus.filter((w) => !st.bonusFound[w]);
    if (st.botWords > 0 && st.botWords % 4 === 0 && !st.botShuffled) { st.botShuffled = true; me_shuffle(st, game); st.botWait = 0.6; return; }
    st.botShuffled = false;
    const word = extra.length && st.rnd() < 0.3 ? extra[Math.floor(st.rnd() * extra.length)] : open[Math.floor(st.rnd() * open.length)].w;
    const idx = spell(st, word);
    if (!idx) { st.botWait = 0.3; return; }
    st.bot = { idx, k: 1, t: 0 };
    st.path = [idx[0]];
    game.sound("click", 0.4);
    paintPath(st, game, letterPos(st, st.letters[idx[0]].slot));
    return;
  }
  const b = st.bot, STEP = 0.17;
  b.t += dt;
  const from = letterPos(st, st.letters[st.path[st.path.length - 1]].slot);
  if (b.k >= b.idx.length) {
    paintPath(st, game, from);
    if (b.t < 0.25) return;
    st.bot = null;
    st.botWords++;
    st.botWait = 0.8 + st.rnd() * 0.5;
    submit(st, game);
    return;
  }
  const to = letterPos(st, st.letters[b.idx[b.k]].slot), u = Math.min(1, b.t / STEP);
  if (u >= 1) {
    st.path.push(b.idx[b.k]);
    game.note(64 + st.path.length * 2, 0.08, { wave: "sine", volume: 0.3 });
    b.k++;
    b.t = 0;
    paintPath(st, game, to);
    return;
  }
  paintPath(st, game, [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, 0.2]);
}

function me_shuffle(st, game) {
  const slots = shuffleList(st.letters.map((l) => l.slot), st.rnd);
  st.letters.forEach((l, i) => { l.slot = slots[i]; });
  layLetters(st, game, 0.3);
  game.sound("whoosh", 0.5);
}

function layLetters(st, game, time) {
  st.letters.forEach((l) => { if (l.a) game.tween(l.a, { position: letterPos(st, l.slot) }, time, { ease: "inOut" }); });
}

behaviour("Word wheel", {
  settings: { level: 0, seed: 0 },
  start(me, game) {
    const st = this;
    const levelNo = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    const L = LEVELS[levelNo - 1];
    st.L = L; st.levelNo = levelNo; st.t = 0; st.over = false; st.rnd = makeRng(st.seed);
    st.cs = cellSize(L);
    st.path = []; st.links = []; st.dragging = false; st.found = 0; st.foundOrder = []; st.tries = 0; st.hints = 0;
    st.bonus = L.bonus.split(" ").filter((w) => w); st.bonusFound = {}; st.bonusCount = 0;
    game.set("level", levelNo); game.set("won", false); game.set("canNext", false); game.set("bonusCount", 0);
    game.set("wheelSize", L.base.length); game.set("timeUsed", 0);
    st.bot = null; st.botWait = 1.4; st.botWords = 0; st.botShuffled = false; st.tapPath = false; st.press = null; st.moved = false;
    if (feedMode(game)) game.set("wordsFound", 0);
    // The crossword: one cell per letter, letters hidden until found.
    st.cells = {};
    st.words = L.words.map((p) => {
      const keys = [];
      for (let i = 0; i < p.w.length; i++) {
        const r = p.r + (p.d === "v" ? i : 0), c = p.c + (p.d === "h" ? i : 0), k = r + "," + c;
        keys.push(k);
        if (!st.cells[k]) st.cells[k] = { r, c, ch: p.w[i], shown: false };
      }
      return { w: p.w, keys, found: false };
    });
    let k = 0;
    for (const key in st.cells) {
      const cell = st.cells[key];
      const a = spawnTile(game, "Cell", [cellX(st, cell.c), cellY(st, cell.r), 0]);
      cell.a = a; cell.label = a ? a.label : null;
      if (a) {
        const s = st.cs * 0.9;
        a.setScale(0.01, 0.01, 1);
        game.wait(0.02 * k++, () => game.tween(a, { scale: [s, s, 1] }, 0.25, { ease: "back" }));
        if (cell.label) cell.label.setText("");
      }
    }
    game.set("wordsLeft", st.words.length);
    frameScene(game, 7.8, LAY.gridTop, LAY.wheelY - LAY.wheelR - 0.2, 46, 80);
    // The wheel: the base word's letters, shuffled so the answer is not spelled out.
    let chars = L.base.split("");
    for (let tries = 0; tries < 8; tries++) { chars = shuffleList(chars, st.rnd); if (chars.join("") !== L.base) break; }
    st.letters = chars.map((ch, slot) => {
      const a = spawnTile(game, "Letter", letterPos({ letters: chars }, slot));
      if (a && a.label) a.label.setText(ch.toUpperCase());
      return { ch, slot, a, label: a ? a.label : null, disc: kid(game, a, "disc") };
    });
    paintPath(st, game, null);
    setPreview(st, game, "", "");
    game.wait(0.3, () => game.popText("Level " + levelNo, [0, LAY.previewY + 0.4, 3], { color: "#E0267D", size: 0.8, life: 1.2 }));
    me.shuffle = () => {
      if (st.over || feedMode(game) === "preview") return;
      me_shuffle(st, game);
    };
    me.hint = () => {
      if (st.over || feedMode(game) === "preview") return;
      if (Number(game.get("coins") || 0) < LAY.hintCost) { game.popText("Need " + LAY.hintCost + " coins", [0, LAY.previewY + 0.5, 2], { color: "#E0267D", size: 0.6 }); game.sound("fail", 0.3); return; }
      // The first hidden letter of a word not found yet.
      const open = st.words.filter((w) => !w.found);
      if (!open.length) return;
      const W = open[Math.floor(st.rnd() * open.length)];
      const key = W.keys.find((x) => !st.cells[x].shown);
      if (!key) return;
      game.add("coins", -LAY.hintCost);
      st.hints++;
      reveal(st, game, key, 0, true);
      game.sound("select", 0.6);
      checkWords(st, game);
    };
    st.core = { letterPos: (i) => letterPos(st, st.letters[i].slot), letters: () => st.letters.map((l) => l.ch) };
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
    pointerDown(me, game, p) {
      const st = this;
      if (st.over || !p || !p.world || feedMode(game) === "preview") return;
      const i = letterAt(st, p.world, LAY.letterD * 0.6);
      // In a feed a word can be spelled by taps too: a tap on a letter starts it, taps add letters
      // (the last one again takes it off), a tap off the letters sends it. Decided on release.
      if (st.tapPath) { st.press = { i }; return; }
      if (i < 0) return;
      st.dragging = true;
      st.moved = false;
      st.downAt = p.world.slice();
      st.path = [i];
      game.sound("click", 0.4);
      paintPath(st, game, p.world);
    },
    pointerMove(me, game, p) {
      const st = this;
      if (st.over || !st.dragging || !p || !p.world) return;
      if (st.downAt && Math.hypot(p.world[0] - st.downAt[0], p.world[1] - st.downAt[1]) > 0.3) st.moved = true;
      const i = letterAt(st, p.world, LAY.letterD * 0.45);
      if (i >= 0 && st.path.indexOf(i) < 0) { st.path.push(i); game.note(64 + st.path.length * 2, 0.08, { wave: "sine", volume: 0.3 }); }
      else if (i >= 0 && st.path.length > 1 && st.path[st.path.length - 2] === i) st.path.pop();
      paintPath(st, game, p.world);
    },
    pointerUp(me, game, p) {
      const st = this;
      if (feedMode(game) === "preview") return;
      const cancelled = !!(p && p.cancelled);
      if (st.press) {
        const i = st.press.i;
        st.press = null;
        if (cancelled || st.over) return;
        if (i < 0) { st.tapPath = false; submit(st, game); return; }
        const k = st.path.indexOf(i);
        if (k < 0) { st.path.push(i); game.note(64 + st.path.length * 2, 0.08, { wave: "sine", volume: 0.3 }); }
        else if (k === st.path.length - 1) { st.path.pop(); if (!st.path.length) st.tapPath = false; }
        paintPath(st, game, null);
        if (!st.path.length) setPreview(st, game, "", "");
        return;
      }
      if (!st.dragging) return;
      st.dragging = false;
      if (st.over) return;
      // A vertical swipe handed to the feed: the word is dropped, nothing is sent.
      if (cancelled) { st.path = []; paintPath(st, game, null); setPreview(st, game, "", ""); return; }
      if (feedMode(game) && st.path.length === 1 && !st.moved) {
        st.tapPath = true;
        paintPath(st, game, null);
        if (!st.tapTold) { st.tapTold = true; game.popText("Tap letters · tap off to send", [0, LAY.previewY + 0.6, 2], { color: "#E0267D", size: 0.58, life: 1.8 }); }
        return;
      }
      submit(st, game);
    },
  },
});

function shuffleList(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
${RNG_JS}
`.replace('__LEVELS__', JSON.stringify(WHEEL_LEVELS.map((L) => ({ base: L.base, words: L.words, rows: L.rows, cols: L.cols, bonus: L.bonus.join(' '), par: L.par }))));

// ---------- the project ----------

const C = { sky: '#283466', skyLow: '#3B4A86', hill1: '#2E6B5E', hill2: '#3F8A6E', wheel: '#FDF6E3', cell: '#E9E4F5', link: '#FF8A3D', star: '#FFE9A8' };
const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.8, vignette: 0.32, saturation: 1.08, contrast: 1, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE1A8', dim: '#D9DDF5', panel: 'rgba(30,36,80,0.9)', gold: '#FFD166' };

/** The evening sky: a lighter band low down, stars, a moon and two hills under the wheel. */
function sky(prefix: string, moon: [number, number] = [2.75, 7.35]): SceneObject[] {
  const out: SceneObject[] = [
    quad(`${prefix} sky low`, [0, -4, -3], 12, 10, C.skyLow, { ignoreTaps: true }),
    disc(`${prefix} moon`, [moon[0], moon[1], -2.8], 0.9, '#FFF3C4', { ignoreTaps: true }),
    disc(`${prefix} hill back`, [-2.6, -10.6, -2.5], 9, C.hill1, { ignoreTaps: true }),
    disc(`${prefix} hill front`, [3, -11.2, -2.4], 9.5, C.hill2, { ignoreTaps: true }),
  ];
  const rnd = makeRng(77);
  for (let i = 0; i < 16; i++) out.push(quad(`${prefix} star ${i + 1}`, [-3.7 + rnd() * 7.4, -1 + rnd() * 9, -2.9], 0.07, 0.07, C.star, { ignoreTaps: true, batch: true, rot: 45 }));
  return out;
}

export function wordWheelProject(): Project {
  const p = newProject('Word Wheel', '2d');
  p.example = 'wordwheel';
  p.settings.ui = { theme: 'candy', primary: '#FF8A3D', accent: '#FFE1A8', text: '#FFFFFF', panel: 'rgba(30,36,80,0.92)', radius: 18 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('coins', 100, true), newVariable('bonusCount', 0), newVariable('wordsLeft', 0), newVariable('timeUsed', 0), newVariable('wheelSize', 0),
    newVariable('wordsFound', 0),
  ];
  const script = newScript('Word wheel', 'developer', WORD_WHEEL_SOURCE);
  script.steps = [
    'Lay out the level\'s crossword (hidden letters) and the wheel of its letters, shuffled.',
    'Swipe across letters to spell a word; lifting the finger sends it. A crossword word fills its cells.',
    'Another real word from the letters is a bonus word: +2 coins. Not a word: the preview shakes.',
    'Shuffle turns the letters around; Hint (25 coins) reveals a letter of a word not found yet.',
    'Every grid word found wins: +10 coins (+5 with no hints). Stars: solved, under par time, no hints.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: WHEEL_LEVELS.length, step: 1 },
    { key: 'seed', label: 'Shuffle seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: WHEEL_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Wheel HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '★ Bonus {bonusCount}', anchor: 'top', align: 'left', size: 'small', color: '#7FE3FF' }),
    el({ type: 'text', text: '{wordsLeft} to find', anchor: 'top', align: 'center', size: 'normal', color: '#FFE1A8' }),
    el({ type: 'text', text: '🪙 {coins}', anchor: 'top', align: 'right', size: 'normal', color: '#FFD166' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '⤨ Shuffle', anchor: 'bottom', align: 'left', color: '#7C6CFF', actions: [act('callScript', { target: 'Wheel', method: 'shuffle' })] }),
    el({ type: 'button', text: '💡 Hint 25', anchor: 'bottom', align: 'right', color: '#FF8A3D', actions: [act('callScript', { target: 'Wheel', method: 'hint' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · 🪙 {coins}', anchor: 'center', color: '#FFE1A8' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Word Wheel', COLORS);
  const menuScreen = startScreen({
    title: 'WORD WHEEL', tagline: 'Spin the letters, fill the crossword',
    howTo: ['Swipe across the letters to spell a word', 'Words in the crossword fill in; other words are bonus coins', 'Stuck? Shuffle the wheel or buy a hint'],
    play: { label: 'Play', scene: 'Levels' }, best: '★ {totalStars} / {maxStars}   ·   🪙 {coins}', c: COLORS,
  });
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.sky, ORTHO, POST);
  play.about = 'The crossword and the letter wheel: the Word wheel script builds both from the level data and runs the swipes.';
  play.hud = [hud.id];
  const L = WHEEL_LAYOUT;
  const wheelBg = disc('Wheel disc',[0, L.wheelY, 0], L.wheelR * 2, C.wheel, { ignoreTaps: true, opacity: 0.92, about: 'The wheel the letters sit on.' });
  const wheelRim = disc('Wheel rim', [0, L.wheelY - 0.08, -0.05], L.wheelR * 2 + 0.16, '#C9B98F', { ignoreTaps: true });
  const pill = quad('Preview pill', [0, L.previewY, 0.5], 1, 0.82, '#FF8A3D', { ignoreTaps: true, about: 'Behind the word being spelled; it grows with the word.' });
  const preview = label('Preview', '', [0, L.previewY, 0.6], 0.8, '#FFFFFF');
  preview.about = 'The word being spelled.';
  // Templates: a crossword cell, a wheel letter, a link of the swipe line.
  const cellTpl = tile('Cell', [0, 0, 0], 1, 1, C.cell, '', 0.95, { lip: '#9C93C7', lipDrop: 0.06, about: 'Template: a crossword cell; the script scales it to the grid and fills in its letter.' });
  template(cellTpl[0]);
  const letterTpl = template(newObject('group', 'Letter', [0, 0, 0.3]), 'Template: a letter on the wheel (its disc turns orange while it is part of the swipe).');
  const letterDisc = disc('Letter disc', [0, 0, 0], L.letterD, C.wheel, { parent: letterTpl.id });
  const letterLabel = label('Letter label', 'A', [0, 0, 0.05], 0.95, '#FFFFFF', letterTpl.id);
  const link = template(quad('Link', [0, 0, 0.2], 1, 0.17, C.link, { ignoreTaps: true, about: 'Template: one stretch of the swipe line between letters.' }));
  const ctrl = newObject('group', 'Wheel', [0, 0, 0]);
  ctrl.about = 'Runs the level: the Word wheel script. The Shuffle and Hint buttons call its shuffle and hint.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0 })];
  play.objects.push(...sky('Play', [-3.05, 0.15]), wheelRim, wheelBg, pill, preview, ...cellTpl, letterTpl, letterDisc, letterLabel, link, ctrl);
  play.rules = [saveProgressRule(), rule('Save coins', 'progress', [when('varChanged', { name: 'coins' })], [act('save')], 'Coins are saved the moment they change.')];

  // ---- levels ----
  const tiles = levelTiles(WHEEL_LEVELS.map((_, i) => String(i + 1)), {
    w: 1.55, h: 1.55, gap: 0.22, cols: 4, center: [0, -0.55], edge: '#FDF6E3', label: '#FFFFFF', stars: '#FFE27A', info: '#E8ECFF',
    labelSize: 0.62, starsSize: 0.3, infoSize: 0.22, labelY: 0.17, starsY: -0.33, infoY: -0.58,
  }, lockArt.id, WHEEL_LEVELS.map((x) => `${x.base.length} letters`));
  const levels = levelsScene(C.sky, ORTHO, POST, tiles, picker, { count: WHEEL_LEVELS.length, playScene: 'Play', tileColor: '#7C6CFF', doneColor: '#9C8CFF', lockedColor: '#3A3F6E', perfectColor: '#E0A100' }, levelsHudScreen.id, sky('Levels'));

  // ---- menu: a little wheel and crossword ----
  const menu = flatScene('Menu', C.sky, ORTHO, POST);
  menu.about = 'The title: a small crossword and a wheel spelling WORD.';
  menu.hud = [menuScreen.id];
  const demo: SceneObject[] = [];
  const demoWords: Array<[string, number, number, 'h' | 'v']> = [['WORD', 0, 0, 'h'], ['ROW', 0, 2, 'v']];
  const shown = new Set<string>();
  for (const [w, r, c, d] of demoWords) for (let i = 0; i < w.length; i++) {
    const rr = r + (d === 'v' ? i : 0), cc = c + (d === 'h' ? i : 0), k = `${rr},${cc}`;
    if (shown.has(k)) continue;
    shown.add(k);
    demo.push(...tile(`Menu cell ${k}`, [(cc - 1.5) * 1.05, 4.6 - rr * 1.05, 0], 0.95, 0.95, '#FF9F43', w[i], 0.9, { lip: '#B9672A', ignoreTaps: true }));
  }
  const mWheel = newObject('group', 'Menu wheel', [0, 0.3, 0]);
  mWheel.about = 'A little wheel spelling WORD that floats gently.';
  mWheel.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.1, speed: 0.6 })];
  demo.push(mWheel, disc('Menu wheel disc', [0, 0, 0], 3.2, C.wheel, { ignoreTaps: true, opacity: 0.92, parent: mWheel.id }));
  'WORD'.split('').forEach((ch, i) => {
    const a = Math.PI / 2 - i * Math.PI / 2;
    demo.push(label(`Menu letter ${ch}`, ch, [Math.cos(a) * 1.0, Math.sin(a) * 1.0, 0.3], 0.95, '#2B2F4A', mWheel.id));
  });
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: WHEEL_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...sky('Menu'), ...demo, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
