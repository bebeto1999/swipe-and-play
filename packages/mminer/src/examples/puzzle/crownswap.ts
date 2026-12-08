/**
 * Crown Swap: a royal match-3 in portrait. Swipe a gem into its neighbour (or tap one, then the
 * other) to swap them; three or more of a colour in a line clear. Four in a line leave a rocket
 * that clears its row or column, an L or T shape leaves a bomb (3×3), five in a line leave a prism
 * that clears every gem of one colour. Tap a special to fire it, or swap two specials together for
 * a bigger blast (rocket + rocket = a cross, rocket + bomb = three rows and columns, bomb + bomb =
 * 5×5, prism + anything = that colour turned into specials, prism + prism = the whole board).
 * Gems fall, new ones pour in, and cascades score more.
 *
 * Fifteen levels with goals (collect gems of a colour, smash crates, crack ice), a limited number
 * of moves and stars for the moves you have left. Crates sit in the board and block falling gems;
 * a match next to a crate (or a blast on it) knocks it, iron crates take two knocks. Ice lies under
 * gems and cracks when the gem on it clears (thick ice twice). Left-over moves turn into a royal
 * bonus at the end. Progress and stars are saved (the shared level picker).
 *
 * Built like the other examples: hidden templates (the five gems, rocket, bomb, prism, crate, iron
 * crate, ice, thick ice, board cells, goal counters) spawned by one developer script ("Crown swap");
 * the rules of the board are pure functions on a model the tests and the bot share; HUD, pause and
 * results are screens; saving progress is a rule.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, packImage } from './kit';

/** Cell pitch and the board's centre height. */
export const CS = 0.84;
export const BOARD_Y = -0.45;
export const GOAL_Y = 4.5;

export const GEM_NAMES = ['Ruby', 'Emerald', 'Amethyst', 'Topaz', 'Sapphire'];
export const GEM_COLORS = ['#FF4D5E', '#3DDC84', '#B06CFF', '#FFD23F', '#4DA6FF'];

export type Goal = { t: 'gem'; c: number; n: number } | { t: 'crate'; n: number } | { t: 'ice'; n: number };
/**
 * A level. cells: one string per row, top first: '.' a cell, ' ' no cell, '#' crate, '%' iron crate
 * (two knocks), 'i' ice under the gem, 'I' thick ice (two cracks). colors: how many gem colours.
 */
export interface MatchLevel { name: string; cells: string[]; colors: number; moves: number; goals: Goal[] }

/** A run in a game feed plays the first three levels (the whole game is far longer than a feed run). */
export const FEED_LEVELS = 3;

const full = (cols: number, rows: number) => Array.from({ length: rows }, () => '.'.repeat(cols));

export const MATCH_LEVELS: MatchLevel[] = [
  { name: 'Royal Welcome', cells: full(7, 8), colors: 4, moves: 20, goals: [{ t: 'gem', c: 0, n: 30 }] },
  { name: 'Market Day', cells: full(7, 8), colors: 5, moves: 22, goals: [{ t: 'gem', c: 1, n: 25 }, { t: 'gem', c: 3, n: 25 }] },
  { name: 'Sparks Fly', cells: full(8, 8), colors: 5, moves: 22, goals: [{ t: 'gem', c: 2, n: 30 }, { t: 'gem', c: 4, n: 30 }] },
  {
    name: 'Crate Courtyard', colors: 5, moves: 22, goals: [{ t: 'crate', n: 10 }, { t: 'gem', c: 0, n: 20 }],
    cells: ['.......', '.......', '.......', '.#####.', '.#####.', '.......', '.......', '.......'],
  },
  {
    name: 'Frozen Fountain', colors: 5, moves: 22, goals: [{ t: 'ice', n: 16 }, { t: 'gem', c: 1, n: 20 }],
    cells: ['........', '........', '..iiii..', '..iiii..', '..iiii..', '..iiii..', '........', '........'],
  },
  {
    name: 'Castle Gate', colors: 5, moves: 22, goals: [{ t: 'crate', n: 6 }, { t: 'gem', c: 4, n: 30 }],
    cells: ['..    ..', '........', '........', '........', '...##...', '..####..', '........', '........', '........'],
  },
  {
    name: 'Iron Vault', colors: 5, moves: 26, goals: [{ t: 'crate', n: 8 }, { t: 'gem', c: 0, n: 30 }],
    cells: ['........', '........', '........', '%%....%%', '%%....%%', '........', '........', '........'],
  },
  {
    name: 'Ice Rink', colors: 5, moves: 24, goals: [{ t: 'ice', n: 24 }],
    cells: ['........', '........', '........', '........', '........', 'iiiiiiii', 'iiIIIIii', 'iiiiiiii'],
  },
  {
    name: 'Tall Tower', colors: 5, moves: 22, goals: [{ t: 'crate', n: 6 }, { t: 'gem', c: 1, n: 30 }],
    cells: ['......', '......', '.#..#.', '......', '.#..#.', '......', '.#..#.', '......', '......'],
  },
  {
    name: 'Throne Room', colors: 5, moves: 24, goals: [{ t: 'ice', n: 12 }, { t: 'crate', n: 4 }, { t: 'gem', c: 3, n: 25 }],
    cells: [' ...... ', '........', '..iiii..', '..i##i..', '..i##i..', '..iiii..', '........', ' ...... '],
  },
  {
    name: 'Treasure Vault', colors: 5, moves: 26, goals: [{ t: 'crate', n: 16 }],
    cells: ['........', '.%%..%%.', '.%%..%%.', '........', '........', '.%%..%%.', '.%%..%%.', '........'],
  },
  {
    name: 'Crown Jewels', colors: 5, moves: 26, goals: [{ t: 'ice', n: 16 }, { t: 'crate', n: 4 }, { t: 'gem', c: 2, n: 30 }],
    cells: ['.  ..  .', '........', '.iiiiii.', '.i#..#i.', '.i#..#i.', '.iiiiii.', '........', '........', '........'],
  },
  {
    name: 'Hall of Mirrors', colors: 5, moves: 28, goals: [{ t: 'ice', n: 20 }, { t: 'gem', c: 3, n: 25 }],
    cells: ['........', '.I.I.I.I', 'I.I.I.I.', '.I.I.I.I', 'I.I.I.I.', '........', '........', '........'],
  },
  {
    name: 'The Moat', colors: 5, moves: 26, goals: [{ t: 'crate', n: 12 }, { t: 'ice', n: 4 }, { t: 'gem', c: 4, n: 25 }],
    cells: ['........', '.######.', '.#....#.', '.#.ii.#.', '.#.ii.#.', '.#....#.', '........', '........', '........'],
  },
  {
    name: 'Coronation', colors: 5, moves: 28, goals: [{ t: 'crate', n: 8 }, { t: 'ice', n: 16 }, { t: 'gem', c: 0, n: 30 }],
    cells: ['  ....  ', ' ...... ', '%..%%..%', '.iiiiii.', '.iIIIIi.', '.iiiiii.', '%......%', '........', '........'],
  },
];

/** A level as the script reads it: the goals' counts fill in from the layout. */
export function levelData(L: MatchLevel) {
  const crates = L.cells.join('').split('').filter((ch) => ch === '#' || ch === '%').length;
  const ice = L.cells.join('').split('').filter((ch) => ch === 'i' || ch === 'I').length;
  return { ...L, cols: Math.max(...L.cells.map((r) => r.length)), rows: L.cells.length, crates, ice };
}

export const CROWN_SWAP_SOURCE = `// Crown swap: the board is a model (rows of cells: on, p = piece, crate = knocks left, ice = cracks
// left; a piece is { c: colour 0..4 or -1, s: "" | "h" | "v" (rockets) | "b" (bomb) | "p" (prism) }),
// changed by pure functions (step, gravity, applySwap) the tests and the bot share. The look follows:
// one actor per piece, crate and ice, moved by tweens after each step.
const LEVELS = __LEVELS__;
const GEMS = ${JSON.stringify(GEM_NAMES)};
const GEM_COLORS = ${JSON.stringify(GEM_COLORS)};
const CS = ${CS}, BY = ${BOARD_Y}, GOAL_Y = ${GOAL_Y};
const STEP_T = 0.2, FALL_T = 0.24;
/** Levels in one run of a game feed (the whole game is far longer than a feed run). */
const FEED_LEVELS = ${FEED_LEVELS};
${RNG_JS}
${PROGRESS_JS}
// ---------- the model ----------
function K(r, c) { return r * 100 + c; }
function cellOf(M, r, c) { return r >= 0 && c >= 0 && r < M.length && c < M[0].length ? M[r][c] : null; }
function open(x) { return !!x && x.on && !x.crate; }
function colorAt(M, r, c) { const x = cellOf(M, r, c); return open(x) && x.p && !x.p.s ? x.p.c : -1; }
function newPiece(rng, n) { return { c: Math.floor(rng() * n), s: "" }; }

function makeModel(L, rng) {
  const M = [];
  for (let r = 0; r < L.rows; r++) {
    const row = [];
    for (let c = 0; c < L.cols; c++) {
      const ch = (L.cells[r] || "")[c] || " ";
      row.push({ on: ch !== " ", p: null, crate: ch === "#" ? 1 : ch === "%" ? 2 : 0, ice: ch === "i" ? 1 : ch === "I" ? 2 : 0 });
    }
    M.push(row);
  }
  fillFresh(M, rng, L.colors);
  return M;
}
/** Fills every open cell with gems that make no line yet, and makes sure a move exists. */
function fillFresh(M, rng, n) {
  for (let tries = 0; tries < 200; tries++) {
    for (let r = 0; r < M.length; r++) for (let c = 0; c < M[0].length; c++) {
      const x = M[r][c];
      if (!open(x)) { if (x) x.p = null; continue; }
      if (x.p && x.p.s) continue;
      let col = 0;
      for (let k = 0; k < 20; k++) {
        col = Math.floor(rng() * n);
        const h = colorAt(M, r, c - 1) === col && colorAt(M, r, c - 2) === col;
        const v = colorAt(M, r - 1, c) === col && colorAt(M, r - 2, c) === col;
        if (!h && !v) break;
      }
      x.p = { c: col, s: "" };
    }
    if (!findRuns(M).length && hasMove(M)) return;
  }
}

/** Every line of three or more of one colour. */
function findRuns(M) {
  const runs = [], R = M.length, C = M[0].length;
  for (let r = 0; r < R; r++) {
    let c = 0;
    while (c < C) {
      const col = colorAt(M, r, c);
      let e = c + 1;
      while (col >= 0 && e < C && colorAt(M, r, e) === col) e++;
      if (col >= 0 && e - c >= 3) { const cells = []; for (let k = c; k < e; k++) cells.push([r, k]); runs.push({ cells, dir: "h", color: col }); }
      c = e;
    }
  }
  for (let c = 0; c < C; c++) {
    let r = 0;
    while (r < R) {
      const col = colorAt(M, r, c);
      let e = r + 1;
      while (col >= 0 && e < R && colorAt(M, e, c) === col) e++;
      if (col >= 0 && e - r >= 3) { const cells = []; for (let k = r; k < e; k++) cells.push([k, c]); runs.push({ cells, dir: "v", color: col }); }
      r = e;
    }
  }
  return runs;
}
/** Runs that share a cell (and colour) form one group: an L, a T, a plus. */
function groupsOf(runs) {
  const groups = [];
  for (const run of runs) {
    const keys = run.cells.map(([r, c]) => K(r, c));
    const hit = groups.filter((g) => g.color === run.color && keys.some((k) => g.keys.has(k)));
    let g;
    if (!hit.length) { g = { keys: new Set(), runs: [], color: run.color }; groups.push(g); }
    else {
      g = hit[0];
      for (const o of hit.slice(1)) { o.keys.forEach((k) => g.keys.add(k)); g.runs.push(...o.runs); groups.splice(groups.indexOf(o), 1); }
    }
    keys.forEach((k) => g.keys.add(k));
    g.runs.push(run);
  }
  return groups;
}
function specialFor(g) {
  const longest = g.runs.reduce((m, r) => Math.max(m, r.cells.length), 0);
  const h = g.runs.some((r) => r.dir === "h"), v = g.runs.some((r) => r.dir === "v");
  if (longest >= 5) return "p";
  if (h && v) return "b";
  if (longest === 4) return g.runs.find((r) => r.cells.length === 4).dir;
  return "";
}
function mostCommon(M) {
  const n = {};
  let best = -1, bn = 0;
  for (const row of M) for (const x of row) if (open(x) && x.p && !x.p.s) { n[x.p.c] = (n[x.p.c] || 0) + 1; if (n[x.p.c] > bn) { bn = n[x.p.c]; best = x.p.c; } }
  return best;
}
/** Cells a blast covers (it always covers its own cell). */
function blastCells(M, b) {
  const R = M.length, C = M[0].length, out = [[b.r, b.c]];
  const rows = (r0, r1) => { for (let r = Math.max(0, r0); r <= Math.min(R - 1, r1); r++) for (let c = 0; c < C; c++) out.push([r, c]); };
  const cols = (c0, c1) => { for (let c = Math.max(0, c0); c <= Math.min(C - 1, c1); c++) for (let r = 0; r < R; r++) out.push([r, c]); };
  const box = (k) => { for (let r = b.r - k; r <= b.r + k; r++) for (let c = b.c - k; c <= b.c + k; c++) if (r >= 0 && c >= 0 && r < R && c < C) out.push([r, c]); };
  if (b.kind === "h") rows(b.r, b.r);
  else if (b.kind === "v") cols(b.c, b.c);
  else if (b.kind === "b") box(1);
  else if (b.kind === "B") box(2);
  else if (b.kind === "x") { rows(b.r, b.r); cols(b.c, b.c); }
  else if (b.kind === "X") { rows(b.r - 1, b.r + 1); cols(b.c - 1, b.c + 1); }
  else if (b.kind === "P") rows(0, R - 1);
  else if (b.kind === "p" || b.kind === "c") {
    const col = b.kind === "c" ? b.color : mostCommon(M);
    b.color = col;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (colorAt(M, r, c) === col) out.push([r, c]);
  }
  return out;
}

/**
 * One step: clears the lines on the board and fires the given blasts (and every special they catch).
 * Returns what happened, or null when nothing did. opts: { swap: [[r, c], [r, c]], blasts: [{ r, c, kind }] }.
 */
function step(M, opts) {
  const runs = findRuns(M), groups = groupsOf(runs);
  const queue = (opts && opts.blasts ? opts.blasts : []).slice();
  if (!groups.length && !queue.length) return null;
  const ev = { removed: [], created: [], crates: [], ice: [], fired: [], matched: groups.length };
  const clear = new Map();
  const swapKeys = opts && opts.swap ? opts.swap.map(([r, c]) => K(r, c)) : [];
  const createdAt = new Set();
  for (const g of groups) {
    for (const k of g.keys) clear.set(k, "match");
    const s = specialFor(g);
    if (!s) continue;
    let spot = [...g.keys].find((k) => swapKeys.includes(k));
    if (spot === undefined) { const run = g.runs.reduce((a, b) => (b.cells.length > a.cells.length ? b : a)); const m = run.cells[Math.floor(run.cells.length / 2)]; spot = K(m[0], m[1]); }
    if (createdAt.has(spot)) continue;
    createdAt.add(spot);
    ev.created.push({ r: Math.floor(spot / 100), c: spot % 100, p: { c: -1, s }, color: g.color });
  }
  const queued = new Set(queue.map((b) => K(b.r, b.c)));
  while (queue.length) {
    const b = queue.shift();
    const cells = blastCells(M, b);
    ev.fired.push({ r: b.r, c: b.c, kind: b.kind, color: b.color });
    for (const [r, c] of cells) {
      const k = K(r, c);
      if (clear.get(k) !== "blast") clear.set(k, "blast");
      const x = M[r][c];
      if (open(x) && x.p && x.p.s && !queued.has(k)) { queued.add(k); queue.push({ r, c, kind: x.p.s }); }
    }
  }
  const knocked = new Set();
  const knock = (r, c) => {
    const x = cellOf(M, r, c), k = K(r, c);
    if (!x || !x.on || !x.crate || knocked.has(k)) return;
    knocked.add(k);
    x.crate--;
    ev.crates.push({ r, c, left: x.crate });
  };
  for (const [k, how] of clear) {
    const r = Math.floor(k / 100), c = k % 100, x = M[r][c];
    if (!x || !x.on) continue;
    if (x.crate) { knock(r, c); continue; }
    if (x.p) {
      ev.removed.push({ r, c, p: x.p, how });
      x.p = null;
      if (x.ice) { x.ice--; ev.ice.push({ r, c, left: x.ice }); }
    }
    if (how === "match") { knock(r - 1, c); knock(r + 1, c); knock(r, c - 1); knock(r, c + 1); }
  }
  for (const cr of ev.created) M[cr.r][cr.c].p = cr.p;
  return ev;
}

/** Gems fall down each column (crates and gaps split it into parts); new gems fill the top of each part. */
function gravity(M, rng, n) {
  const moves = [], spawns = [];
  const R = M.length, C = M[0].length;
  for (let c = 0; c < C; c++) {
    let r = R - 1;
    while (r >= 0) {
      if (!open(M[r][c])) { r--; continue; }
      const bottom = r;
      while (r >= 0 && open(M[r][c])) r--;
      const topRow = r + 1;
      let write = bottom;
      for (let rr = bottom; rr >= topRow; rr--) {
        if (!M[rr][c].p) continue;
        if (rr !== write) { M[write][c].p = M[rr][c].p; M[rr][c].p = null; moves.push({ c, from: rr, to: write }); }
        write--;
      }
      let k = 0;
      for (let rr = write; rr >= topRow; rr--) { M[rr][c].p = newPiece(rng, n); spawns.push({ r: rr, c, above: ++k, top: topRow }); }
    }
  }
  return { moves, spawns };
}

function hasMove(M) {
  const R = M.length, C = M[0].length;
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const a = M[r][c];
    if (!open(a) || !a.p) continue;
    if (a.p.s) return true;
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const b = cellOf(M, r + dr, c + dc);
      if (!open(b) || !b.p) continue;
      if (b.p.s) return true;
      const t = a.p; a.p = b.p; b.p = t;
      const ok = findRuns(M).length > 0;
      b.p = a.p; a.p = t;
      if (ok) return true;
    }
  }
  return false;
}
/** Every swap that would do something: [[r, c], [r2, c2]]. */
function allMoves(M) {
  const out = [], R = M.length, C = M[0].length;
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const a = M[r][c];
    if (!open(a) || !a.p) continue;
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const b = cellOf(M, r + dr, c + dc);
      if (!open(b) || !b.p) continue;
      if (a.p.s || b.p.s) { out.push([[r, c], [r + dr, c + dc]]); continue; }
      const t = a.p; a.p = b.p; b.p = t;
      const ok = findRuns(M).length > 0;
      b.p = a.p; a.p = t;
      if (ok) out.push([[r, c], [r + dr, c + dc]]);
    }
  }
  return out;
}
function shuffle(M, rng, n) {
  const cells = [];
  for (let r = 0; r < M.length; r++) for (let c = 0; c < M[0].length; c++) { const x = M[r][c]; if (open(x) && x.p && !x.p.s) cells.push(x); }
  for (let tries = 0; tries < 100; tries++) {
    const cols = cells.map((x) => x.p.c);
    for (let i = cols.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = cols[i]; cols[i] = cols[j]; cols[j] = t; }
    cells.forEach((x, i) => { x.p = { c: cols[i], s: "" }; });
    if (!findRuns(M).length && hasMove(M)) return;
  }
  for (const x of cells) x.p = null;
  fillFresh(M, rng, n);
}

/**
 * Swaps two neighbours in the model. Returns null when the swap does nothing (it is swapped back),
 * else the blasts it sets off (two specials together make one bigger blast).
 */
function applySwap(M, a, b, rng) {
  const A = M[a[0]][a[1]], B = M[b[0]][b[1]];
  if (!open(A) || !open(B) || !A.p || !B.p) return null;
  if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return null;
  const pa = A.p, pb = B.p;
  A.p = pb; B.p = pa;
  const sa = pa.s, sb = pb.s;
  if (sa && sb) {
    A.p = null; B.p = null;
    const at = { r: b[0], c: b[1] };
    if (sa === "p" && sb === "p") return [{ ...at, kind: "P" }];
    if (sa === "p" || sb === "p") {
      const other = sa === "p" ? sb : sa;
      const col = mostCommon(M);
      const blasts = [{ ...at, kind: "b0" }];
      for (let r = 0; r < M.length; r++) for (let c = 0; c < M[0].length; c++) {
        if (colorAt(M, r, c) !== col) continue;
        const kind = other === "b" ? "b" : (rng() < 0.5 ? "h" : "v");
        M[r][c].p = { c: -1, s: kind };
        blasts.push({ r, c, kind });
      }
      return blasts;
    }
    const rockets = (sa === "h" || sa === "v") + (sb === "h" || sb === "v");
    return [{ ...at, kind: rockets === 2 ? "x" : rockets === 1 ? "X" : "B" }];
  }
  if (sa || sb) {
    const blasts = [];
    if (sa) blasts.push(sa === "p" ? { r: b[0], c: b[1], kind: "c", color: pb.c } : { r: b[0], c: b[1], kind: sa });
    if (sb) blasts.push(sb === "p" ? { r: a[0], c: a[1], kind: "c", color: pa.c } : { r: a[0], c: a[1], kind: sb });
    return blasts;
  }
  if (!findRuns(M).length) { A.p = pa; B.p = pb; return null; }
  return [];
}

/** Plays out a whole move on a model (no looks): what it cleared. For the bot and the tests. */
function settle(M, rng, n, first) {
  const out = { gems: {}, crates: 0, ice: 0, steps: 0, specials: 0, score: 0 };
  let opts = first;
  for (let i = 0; i < 60; i++) {
    const ev = step(M, opts);
    if (!ev) break;
    out.steps++;
    tally(out, ev, out.steps);
    gravity(M, rng, n);
    opts = null;
  }
  return out;
}
function tally(out, ev, depth) {
  for (const x of ev.removed) if (x.p.c >= 0) out.gems[x.p.c] = (out.gems[x.p.c] || 0) + 1;
  for (const x of ev.crates) if (!x.left) out.crates++;
  for (const x of ev.ice) if (!x.left) out.ice++;
  out.specials += ev.created.length;
  out.score += (ev.removed.length * 10 + ev.crates.length * 20 + ev.ice.length * 20 + ev.created.length * 30) * depth;
}
function cloneModel(M) { return M.map((row) => row.map((x) => ({ on: x.on, crate: x.crate, ice: x.ice, p: x.p ? { c: x.p.c, s: x.p.s } : null }))); }

// ---------- the look ----------
function X(st, c) { return (c - (st.L.cols - 1) / 2) * CS; }
function Y(st, r) { return BY + ((st.L.rows - 1) / 2 - r) * CS; }
function templateOf(p) { return p.s === "h" || p.s === "v" ? "Rocket" : p.s === "b" ? "Bomb" : p.s === "p" ? "Prism" : GEMS[p.c]; }
function spawnPiece(st, game, r, c, p, from) {
  const a = game.spawn(templateOf(p), from || [X(st, c), Y(st, r), 0.1]);
  if (a && p.s === "h") a.setRotation(0, 0, 90);
  return a;
}
function goalIndex(st, kind, color) { return st.goals.findIndex((g) => g.t === kind && (kind !== "gem" || g.c === color)); }
function goalPos(st, i) { const n = st.goals.length; return [(i - (n - 1) / 2) * 1.9 - 0.3, GOAL_Y, 0.4]; }

function refreshGoals(st, game) {
  let done = true;
  st.goals.forEach((g, i) => {
    const left = Math.max(0, g.n - g.got);
    if (left > 0) done = false;
    const t = st.goalText[i];
    if (t) t.setText(left > 0 ? String(left) : "✓");
    if (t && left === 0 && !g.shown) { g.shown = true; t.setColor("#7CFF9A"); game.burst(goalPos(st, i), { color: "#7CFF9A", color2: "#FFFFFF", count: 20, speed: 3, shape: "star" }); game.sound("coin", 0.6); }
  });
  game.set("goalsLeft", st.goals.reduce((s, g) => s + Math.max(0, g.n - g.got), 0));
  return done;
}

function count(st, kind, color) {
  const i = goalIndex(st, kind, color);
  if (i < 0) return -1;
  st.goals[i].got++;
  return i;
}

const BLAST_LOOK = {
  h: { color: "#FFE066", text: "" }, v: { color: "#FFE066", text: "" }, b: { color: "#FF8A3D", text: "" }, B: { color: "#FF5A3D", text: "MEGA BLAST!" },
  x: { color: "#FFE066", text: "CROSS FIRE!" }, X: { color: "#FFB03D", text: "ROCKET BOMB!" }, P: { color: "#FFFFFF", text: "ROYAL FLUSH!" },
  c: { color: "#E0B3FF", text: "" }, p: { color: "#E0B3FF", text: "" }, b0: { color: "#E0B3FF", text: "PRISM POWER!" },
};

/** Plays one step's events, then the fall, then the next step. */
function playStep(st, game, ev, depth) {
  const scoreGain = (ev.removed.length * 10 + ev.crates.length * 20 + ev.ice.length * 20 + ev.created.length * 30) * depth;
  st.score += scoreGain;
  game.set("score", st.score);
  // Blasts.
  for (const f of ev.fired) {
    const look = BLAST_LOOK[f.kind] || BLAST_LOOK.b, at = [X(st, f.c), Y(st, f.r), 0.6];
    if (f.kind === "h" || f.kind === "x" || f.kind === "X") for (let c = 0; c < st.L.cols; c++) game.burst([X(st, c), at[1], 0.6], { color: look.color, color2: "#FFFFFF", count: 5, speed: 2.5, size: 0.1, shape: "star", life: 0.4 });
    if (f.kind === "v" || f.kind === "x" || f.kind === "X") for (let r = 0; r < st.L.rows; r++) game.burst([at[0], Y(st, r), 0.6], { color: look.color, color2: "#FFFFFF", count: 5, speed: 2.5, size: 0.1, shape: "star", life: 0.4 });
    game.burst(at, { color: look.color, color2: "#FFFFFF", count: f.kind === "b" || f.kind === "B" ? 40 : 24, speed: f.kind === "B" || f.kind === "P" ? 7 : 4.5, shape: "star" });
    if (look.text) game.popText(look.text, [0, BY + 1, 0.8], { color: look.color, size: 0.75, life: 1.2 });
  }
  if (ev.fired.length) {
    const big = ev.fired.some((f) => "BXxPb0".includes(f.kind) && f.kind !== "b") || ev.fired.length > 2;
    game.shake(big ? 0.45 : 0.2, big ? 0.4 : 0.25);
    game.flash(big ? "#FFFFFF" : "#FFF3C4", big ? 0.25 : 0.12);
    game.postPulse({ bloom: big ? 1.4 : 0.8, fringing: big ? 0.5 : 0.2 }, 0.5);
    game.sound(big ? "smash" : "hit", 0.8);
    game.vibrate(big ? 70 : 35);
  }
  // Cleared pieces: the ones a goal wants fly up to it, the others pop.
  for (const x of ev.removed) {
    const k = K(x.r, x.c), a = st.A[k];
    st.A[k] = null;
    if (!a) continue;
    const gi = x.p.c >= 0 ? count(st, "gem", x.p.c) : -1;
    const at = [X(st, x.c), Y(st, x.r), 0.3];
    if (gi >= 0) game.tween(a, { position: goalPos(st, gi), scale: [0.5, 0.5, 1] }, 0.38, { ease: "in", then: () => { a.destroy(); refreshGoals(st, game); } });
    else game.tween(a, { scale: [1.3, 1.3, 1] }, 0.07, { then: () => game.tween(a, { scale: [0.01, 0.01, 1] }, 0.12, { ease: "in", then: () => a.destroy() }) });
    game.burst(at, { color: x.p.c >= 0 ? GEM_COLORS[x.p.c] : "#FFFFFF", color2: "#FFFFFF", count: 7, speed: 2.6, size: 0.1, shape: "dot", life: 0.45 });
  }
  if (ev.removed.length) {
    const n = ev.removed.length;
    if (depth >= 2) game.popText(depth >= 4 ? "Majestic!" : depth === 3 ? "Splendid!" : "Cascade!", [0, BY + 0.4, 0.8], { color: "#FFD23F", size: 0.55 + 0.08 * depth });
    game.sound(depth >= 2 ? "combo" : "pop", 0.55 + Math.min(0.3, n * 0.02));
    const mid = ev.removed[Math.floor(n / 2)];
    game.popText("+" + scoreGain, [X(st, mid.c), Y(st, mid.r) + 0.3, 0.8], { color: "#FFFFFF", size: 0.42 });
  }
  // Crates and ice.
  for (const x of ev.crates) {
    const k = K(x.r, x.c), a = st.CA[k], at = [X(st, x.c), Y(st, x.r), 0.4];
    game.burst(at, { color: "#C98D55", color2: "#7A4A2A", count: 14, speed: 3.5, shape: "square", gravity: 8, size: 0.12 });
    game.sound("smash", 0.45);
    if (a) a.destroy();
    st.CA[k] = null;
    if (x.left > 0) { st.CA[k] = game.spawn("Crate", at); }
    else { const gi = count(st, "crate"); if (gi >= 0) { const fly = game.spawn("Crate", at); if (fly) game.tween(fly, { position: goalPos(st, gi), scale: [0.45, 0.45, 1] }, 0.4, { ease: "in", then: () => { fly.destroy(); refreshGoals(st, game); } }); } }
  }
  for (const x of ev.ice) {
    const k = K(x.r, x.c), a = st.IA[k], at = [X(st, x.c), Y(st, x.r), 0.2];
    game.burst(at, { color: "#BDEBFF", color2: "#FFFFFF", count: 10, speed: 2.5, shape: "square", size: 0.1, gravity: 4 });
    if (a) a.destroy();
    st.IA[k] = null;
    if (x.left > 0) st.IA[k] = game.spawn("Ice", [at[0], at[1], 0.02]);
    else { const gi = count(st, "ice"); if (gi >= 0) game.wait(0.3, () => refreshGoals(st, game)); }
  }
  if (ev.ice.length) game.sound("click", 0.5);
  // New specials pop up where the line was made.
  for (const cr of ev.created) {
    const k = K(cr.r, cr.c);
    const a = spawnPiece(st, game, cr.r, cr.c, cr.p);
    st.A[k] = a;
    if (a) { const s0 = a.scale; a.setScale(0.01, 0.01, 1); game.wait(0.12, () => game.tween(a, { scale: s0 }, 0.3, { ease: "back" })); }
    game.burst([X(st, cr.c), Y(st, cr.r), 0.5], { color: GEM_COLORS[cr.color] || "#FFFFFF", color2: "#FFFFFF", count: 26, speed: 3.5, shape: "star" });
    game.popText(cr.p.s === "p" ? "Prism!" : cr.p.s === "b" ? "Bomb!" : "Rocket!", [X(st, cr.c), Y(st, cr.r) + 0.55, 0.8], { color: "#FFFFFF", size: 0.45 });
    game.sound("select", 0.6);
  }
  refreshGoals(st, game);
}

function playFall(st, game, fall) {
  const A = st.A;
  // Moves go bottom-up within a column, so reading the old map before writing is safe.
  const moved = fall.moves.map((m) => ({ m, a: A[K(m.from, m.c)] }));
  for (const { m } of moved) A[K(m.from, m.c)] = null;
  for (const { m, a } of moved) {
    A[K(m.to, m.c)] = a;
    if (a) game.tween(a, { position: [X(st, m.c), Y(st, m.to), 0.1] }, FALL_T, { ease: "in" });
  }
  for (const s of fall.spawns) {
    const p = st.M[s.r][s.c].p;
    const startY = Y(st, s.top) + CS * (0.35 + 0.6 * (s.above - 1));
    const a = spawnPiece(st, game, s.r, s.c, p, [X(st, s.c), Math.min(startY, Y(st, 0) + CS * 0.6), 0.1]);
    A[K(s.r, s.c)] = a;
    if (a) { const s0 = a.scale; a.setScale(s0[0] * 0.3, s0[1] * 0.3, 1); game.tween(a, { position: [X(st, s.c), Y(st, s.r), 0.1], scale: s0 }, FALL_T + 0.04 * s.above, { ease: "in" }); }
  }
  if (fall.moves.length || fall.spawns.length) game.wait(FALL_T * 0.8, () => game.sound("place", 0.25));
}

/** Runs the cascade of a move, one step at a time, then checks the goals and the moves left. */
function resolve(st, game, opts, depth) {
  const ev = step(st.M, opts);
  if (!ev) { finishMove(st, game); return; }
  playStep(st, game, ev, depth);
  const fall = gravity(st.M, st.rng, st.L.colors);
  game.wait(STEP_T, () => {
    playFall(st, game, fall);
    game.wait(FALL_T + 0.08, () => resolve(st, game, null, depth + 1));
  });
}

function finishMove(st, game) {
  st.busy = false;
  const done = st.goals.every((g) => g.got >= g.n);
  if (done) { win(st, game); return; }
  if (st.movesLeft <= 0) { lose(st, game); return; }
  if (!hasMove(st.M)) {
    st.busy = true;
    game.popText("No moves: shuffle!", [0, BY, 0.8], { color: "#FFFFFF", size: 0.6 });
    game.sound("whoosh", 0.6);
    game.wait(0.6, () => {
      shuffle(st.M, st.rng, st.L.colors);
      redrawPieces(st, game);
      st.busy = false;
    });
  }
}

function redrawPieces(st, game) {
  for (const k in st.A) { const a = st.A[k]; if (a) a.destroy(); }
  st.A = {};
  for (let r = 0; r < st.L.rows; r++) for (let c = 0; c < st.L.cols; c++) {
    const x = st.M[r][c];
    if (open(x) && x.p) {
      const a = spawnPiece(st, game, r, c, x.p);
      st.A[K(r, c)] = a;
      if (a) { const s0 = a.scale; a.setScale(0.01, 0.01, 1); game.wait(0.02 * (r + c), () => game.tween(a, { scale: s0 }, 0.25, { ease: "back" })); }
    }
  }
}

function win(st, game) {
  if (st.over) return;
  st.over = true;
  const levelNo = st.levelNo, left = st.movesLeft, total = st.L.moves;
  const stars = left >= Math.ceil(total * 0.3) ? 3 : left >= Math.ceil(total * 0.15) ? 2 : 1;
  game.popText("Goals done!", [0, BY + 1, 0.8], { color: "#FFD23F", size: 0.9, life: 1.4 });
  game.sound("cheer", 0.8);
  game.postPulse({ bloom: 1.2 }, 0.8);
  // Royal bonus: every move left fires a sparkle and scores.
  const bonus = Math.min(left, 15);
  for (let i = 0; i < bonus; i++) game.wait(0.6 + i * 0.12, () => {
    st.score += 100; game.set("score", st.score);
    st.movesLeft = Math.max(0, st.movesLeft - 1); game.set("movesLeft", st.movesLeft);
    const r = Math.floor(st.rng() * st.L.rows), c = Math.floor(st.rng() * st.L.cols);
    game.burst([X(st, c), Y(st, r), 0.6], { color: "#FFD23F", color2: "#FFFFFF", count: 18, speed: 4, shape: "star" });
    game.sound("coin", 0.35);
  });
  st.score += (left - bonus) * 100;
  game.wait(0.7 + bonus * 0.12, () => {
    const best = recordLevel(game, levelNo, stars, st.score, st.score + " pts", false);
    game.set("won", true);
    game.set("resultStars", starLine(stars));
    game.set("resultTitle", stars === 3 ? "Long live the king!" : "Level complete!");
    game.set("resultLine1", st.score + " points" + (best ? "  · best!" : ""));
    game.set("resultLine2", left + " moves to spare · ★★★ with " + Math.ceil(total * 0.3) + "+");
    game.set("canNext", levelNo < (game.feed.mode ? FEED_LEVELS : LEVELS.length));
    game.sound("clear", 0.8);
    game.showScreen("Results");
  });
}

function lose(st, game) {
  if (st.over) return;
  st.over = true;
  const left = st.goals.filter((g) => g.got < g.n).map((g) => (g.n - g.got) + " " + (g.t === "gem" ? GEMS[g.c].toLowerCase() + "s" : g.t === "crate" ? "crates" : "ice")).join(", ");
  game.set("won", false);
  game.set("resultTitle", "Out of moves");
  game.set("resultLine1", "Still to go: " + left);
  game.set("resultLine2", "Four in a row makes a rocket, an L makes a bomb");
  game.set("canNext", false);
  game.sound("over", 0.8);
  game.shake(0.25, 0.4);
  game.wait(1.0, () => game.showScreen("Results"));
}

// ---------- input ----------
function cellAt(st, w) {
  if (!w) return null;
  const c = Math.round(w[0] / CS + (st.L.cols - 1) / 2), r = Math.round((st.L.rows - 1) / 2 - (w[1] - BY) / CS);
  const x = cellOf(st.M, r, c);
  return x && x.on ? [r, c] : null;
}
function setSelected(st, game, cell) {
  if (st.selA) { st.selA.destroy(); st.selA = null; }
  st.sel = cell;
  if (cell) st.selA = game.spawn("Selection", [X(st, cell[1]), Y(st, cell[0]), 0.05]);
}

/** Tries a swap: plays it, or plays it there and back when it does nothing. */
function trySwap(st, game, a, b) {
  if (st.busy || st.over) return false;
  setSelected(st, game, null);
  const A = cellOf(st.M, a[0], a[1]), B = cellOf(st.M, b[0], b[1]);
  if (!open(A) || !open(B) || !A.p || !B.p) { game.sound("click", 0.2); return false; }
  const ka = K(a[0], a[1]), kb = K(b[0], b[1]);
  const aa = st.A[ka], ab = st.A[kb];
  const pa = [X(st, a[1]), Y(st, a[0]), 0.1], pb = [X(st, b[1]), Y(st, b[0]), 0.1];
  const blasts = applySwap(st.M, a, b, st.rng);
  st.busy = true;
  if (blasts === null) {
    if (aa) game.tween(aa, { position: pb }, 0.12, { then: () => game.tween(aa, { position: pa }, 0.12) });
    if (ab) game.tween(ab, { position: pa }, 0.12, { then: () => game.tween(ab, { position: pb }, 0.12) });
    game.sound("fail", 0.35);
    game.wait(0.26, () => { st.busy = false; });
    return false;
  }
  st.A[ka] = ab; st.A[kb] = aa;
  if (aa) game.tween(aa, { position: pb }, 0.14, { ease: "out" });
  if (ab) game.tween(ab, { position: pa }, 0.14, { ease: "out" });
  // Specials turned by a prism change their look now.
  for (const bl of blasts) {
    const k = K(bl.r, bl.c), x = st.M[bl.r][bl.c];
    if (x.p && x.p.s && st.A[k] && st.A[k] !== aa && st.A[k] !== ab) { st.A[k].destroy(); st.A[k] = spawnPiece(st, game, bl.r, bl.c, x.p); }
  }
  if (blasts.length && !st.M[a[0]][a[1]].p && !st.M[b[0]][b[1]].p) { st.A[ka] = null; st.A[kb] = null; if (aa) game.wait(0.14, () => aa.destroy()); if (ab) game.wait(0.14, () => ab.destroy()); }
  useMove(st, game);
  game.sound("whoosh", 0.35);
  game.wait(0.15, () => resolve(st, game, { swap: [a, b], blasts }, 1));
  return true;
}
function fireAt(st, game, cell) {
  const x = cellOf(st.M, cell[0], cell[1]);
  if (st.busy || st.over || !open(x) || !x.p || !x.p.s) return false;
  st.busy = true;
  useMove(st, game);
  resolve(st, game, { blasts: [{ r: cell[0], c: cell[1], kind: x.p.s }] }, 1);
  return true;
}
/** The feed's preview card plays itself: a swap that fires a special, else one low on the board (more cascades), a little at random. */
function demoStep(st, game, dt) {
  if (st.busy || st.over) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  st.botWait = 0.8 + Math.random() * 0.5;
  let best = null, bestScore = -1;
  for (const [a, b] of allMoves(st.M)) {
    const A = st.M[a[0]][a[1]], B = st.M[b[0]][b[1]];
    const score = (A.p.s || B.p.s ? 4 : 0) + Math.max(a[0], b[0]) * 0.4 + Math.random() * 3;
    if (score > bestScore) { bestScore = score; best = [a, b]; }
  }
  if (best) trySwap(st, game, best[0], best[1]);
}
function useMove(st, game) {
  st.movesLeft--;
  st.movesUsed++;
  game.set("movesLeft", st.movesLeft);
  if (st.movesLeft === 5) { game.popText("5 moves left!", [0, BY + 1.2, 0.8], { color: "#FF8A8A", size: 0.6 }); game.sound("click", 0.6); }
}

behaviour("Crown swap", {
  settings: { level: 0, seed: 0 },
  start(me, game) {
    const st = this;
    const count = LEVELS.length;
    const levelNo = Math.max(1, Math.min(count, Math.floor(Number(st.level || game.get("level") || 1))));
    const L = LEVELS[levelNo - 1];
    st.levelNo = levelNo; st.L = L; st.rng = makeRng(st.seed);
    st.M = makeModel(L, st.rng);
    st.A = {}; st.CA = {}; st.IA = {};
    st.goals = L.goals.map((g) => ({ ...g, n: g.t === "crate" ? L.crates : g.t === "ice" ? L.ice : g.n, got: 0, shown: false }));
    st.busy = true; st.over = false; st.sel = null; st.selA = null; st.press = null;
    st.movesLeft = L.moves; st.movesUsed = 0; st.score = 0;
    game.set("level", levelNo); game.set("levelName", L.name); game.set("movesLeft", L.moves); game.set("score", 0);
    game.set("won", false); game.set("canNext", false);
    st.botWait = 1.2;
    if (game.feed.mode === "play") game.set("tip", "Tap a gem, then its neighbour · lines of 3");
    const scr = game.screen, aspect = scr && scr.height > 0 ? scr.width / scr.height : 390 / 844;
    game.fitWidth(Math.max(7.6, 16.4 * aspect));
    // The board: cells, ice, crates, gems.
    const frame = game.find("Board frame");
    if (frame) { frame.setPosition(0, BY, -0.3); frame.setScale(L.cols * CS + 0.36, L.rows * CS + 0.36, 1); }
    for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
      const x = st.M[r][c];
      if (!x.on) continue;
      game.spawn((r + c) % 2 ? "Cell dark" : "Cell light", [X(st, c), Y(st, r), -0.1]);
      if (x.ice) st.IA[K(r, c)] = game.spawn(x.ice > 1 ? "Thick ice" : "Ice", [X(st, c), Y(st, r), 0.02]);
      if (x.crate) st.CA[K(r, c)] = game.spawn(x.crate > 1 ? "Iron crate" : "Crate", [X(st, c), Y(st, r), 0.15]);
    }
    redrawPieces(st, game);
    // The goals across the top: an icon and how many are left.
    st.goalText = [];
    st.goals.forEach((g, i) => {
      const at = goalPos(st, i);
      const icon = game.spawn(g.t === "gem" ? GEMS[g.c] : g.t === "crate" ? "Crate" : "Ice", at);
      if (icon) icon.setScale(0.75, 0.75, 1);
      const t = game.spawn("Goal count", [at[0] + 0.72, at[1] - 0.02, 0.45]);
      if (t) t.setText(String(g.n));
      st.goalText.push(t);
    });
    refreshGoals(st, game);
    game.wait(0.6, () => { st.busy = false; game.popText(L.name, [0, BY + 0.6, 0.8], { color: "#FFFFFF", size: 0.7, life: 1.3 }); });
    st.core = {
      step, gravity, applySwap, findRuns, groupsOf, specialFor, hasMove, allMoves, settle, cloneModel, blastCells, makeModel,
      trySwap: (a, b) => trySwap(st, game, a, b), fireAt: (c) => fireAt(st, game, c),
    };
  },
  update(me, game, dt) {
    const st = this;
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    if (st.selA) { const k = 1 + 0.06 * Math.sin(game.time * 8); st.selA.setScale(k, k, 1); }
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.busy || st.over || game.feed.mode === "preview") return;
      const cell = cellAt(st, p && p.world);
      st.press = cell ? { cell, w: p.world, moved: false } : null;
    },
    pointerMove(me, game, p) {
      const st = this;
      if (!st.press || st.press.moved || !p || !p.world) return;
      const dx = p.world[0] - st.press.w[0], dy = p.world[1] - st.press.w[1];
      if (Math.hypot(dx, dy) < CS * 0.38) return;
      st.press.moved = true;
      const [r, c] = st.press.cell;
      const to = Math.abs(dx) > Math.abs(dy) ? [r, c + (dx > 0 ? 1 : -1)] : [r + (dy > 0 ? -1 : 1), c];
      trySwap(st, game, [r, c], to);
    },
    pointerUp(me, game, p) {
      const st = this;
      const press = st.press;
      st.press = null;
      // A release the feed took (a vertical swipe to the next game) is not a tap.
      if (p && p.cancelled) return;
      if (!press || press.moved || st.busy || st.over) return;
      const cell = press.cell, x = cellOf(st.M, cell[0], cell[1]);
      if (st.sel && Math.abs(st.sel[0] - cell[0]) + Math.abs(st.sel[1] - cell[1]) === 1) { trySwap(st, game, st.sel, cell); return; }
      if (st.sel && st.sel[0] === cell[0] && st.sel[1] === cell[1] && x.p && x.p.s) { setSelected(st, game, null); fireAt(st, game, cell); return; }
      if (open(x) && x.p) { setSelected(st, game, cell); game.sound("click", 0.3); if (x.p.s) game.popText("Tap again to fire", [X(st, cell[1]), Y(st, cell[0]) + 0.6, 0.8], { color: "#FFFFFF", size: 0.36 }); }
      else setSelected(st, game, null);
    },
  },
});
`.replace('__LEVELS__', JSON.stringify(MATCH_LEVELS.map(levelData)));

// ---------- the project ----------

const C = { bg: '#1A1446', frame: '#F5B82E', light: '#2E2678', dark: '#251E62', gold: '#FFD23F' };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE3A0', dim: '#C8C0F0', panel: 'rgba(26,20,70,0.9)', gold: C.gold };
export const CROWN_POST: PostSettings = { enabled: true, bloom: 0.5, bloomThreshold: 0.6, vignette: 0.4, saturation: 1.15, contrast: 1.05, brightness: 1.02, fringing: 0.02, sharpen: 0.15 };
const ORTHO = 8.2;

function template(o: SceneObject): SceneObject { o.visible = false; o.position = [40, 40, 0]; return o; }

export function crownSwapProject(): Project {
  const p = newProject('Crown Swap', '2d');
  p.example = 'crownswap';
  p.settings.ui = { theme: 'arcade', primary: '#F5B82E', accent: '#FFE3A0', text: '#FFFFFF', panel: 'rgba(36,28,96,0.92)', radius: 16 };
  const gemArt = [packImage('items-ruby'), packImage('items-emerald'), packImage('items-crystal'), packImage('items-star'), packImage('items-potion')];
  const rocketArt = packImage('items-lightning'), bombArt = packImage('items-bomb'), prismArt = packImage('space-plasma-ball');
  const crateArt = packImage('tiles-crate'), iceArt = packImage('tiles-ice-block'), lockArt = packImage('interface-lock'), chestArt = packImage('items-small-chest');
  p.assets = [...gemArt, rocketArt, bombArt, prismArt, crateArt, iceArt, lockArt, chestArt];
  p.variables = [...progressVariables(), newVariable('levelName', ''), newVariable('movesLeft', 0), newVariable('score', 0), newVariable('goalsLeft', 0),
    // The how-to line under the board (a game feed says tap instead of swipe).
    newVariable('tip', 'Swipe a gem to swap it · make lines of 3')];

  const script = newScript('Crown swap', 'developer', CROWN_SWAP_SOURCE);
  script.steps = [
    'Lay out the level: board cells, ice, crates and gems with no line made yet (and at least one move).',
    'Swipe a gem into a neighbour, or tap one and then the other, to swap them; a swap that makes no line swaps back and costs nothing.',
    'Three or more in a line clear. Four leave a rocket, an L or T a bomb, five a prism. Tap a special twice, or swap it, to fire it; two specials swapped together make a bigger blast.',
    'Gems fall and new ones pour in; every cascade step scores more. A match next to a crate knocks it; a gem clearing on ice cracks the ice.',
    'Finish every goal before the moves run out. Moves left become a royal bonus; stars for the moves you have to spare.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: MATCH_LEVELS.length, step: 1 },
    { key: 'seed', label: 'Deal (0 = a new one each time)', value: 0, min: 0, max: 9999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best score, lock.', 'Tap an open tile to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: MATCH_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Crown HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', color: '#FFFFFF' }),
    el({ type: 'text', text: '{movesLeft} moves', anchor: 'top', align: 'center', size: 'big', color: C.gold }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Score {score}', anchor: 'bottom', align: 'center', color: '#FFFFFF' }),
    el({ type: 'text', text: '{tip}', anchor: 'bottom', size: 'small', color: COLORS.dim, showWhen: { name: 'score', op: 'eq', value: 0 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: COLORS.accent })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Crown Swap', COLORS);
  const title = newScreen('Title screen', 'hud');
  title.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'CROWN', anchor: 'top', size: 'huge', color: C.gold }),
    el({ type: 'text', text: 'SWAP', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Match the royal jewels', anchor: 'top', color: COLORS.accent }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: C.gold }),
    el({ type: 'text', text: 'Swipe a gem to swap it with a neighbour', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'text', text: '3 in a line clear · 4 = rocket · L = bomb · 5 = prism', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'text', text: 'Finish the goals before the moves run out', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'spacer', anchor: 'bottom' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: C.gold }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, title];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, CROWN_POST);
  play.about = 'One level: the Crown swap script lays out the board from the hidden templates and runs the swaps, matches, blasts and cascades.';
  play.hud = [hud.id];
  const board = newObject('group', 'Board', [0, 0, 0]);
  board.about = 'Runs the level: the Crown swap script.';
  board.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0 })];
  const frame = quad('Board frame', [0, BOARD_Y, -0.3], 1, 1, C.frame, { about: 'The gold rim; the script sizes it to the level.' });
  const goalBar = quad('Goal bar', [0, GOAL_Y, -0.2], 7.3, 1.25, '#2B2276', { about: 'The goals of the level: an icon and how many are left.' });
  const goalEdge = quad('Goal bar edge', [0, GOAL_Y, -0.25], 7.45, 1.4, C.frame);
  const goalLabel = words('Goal label', 'GOALS', [-3.25, GOAL_Y + 0.42, -0.1], 0.2, '#FFE3A0');
  const size = CS * 0.86;
  const gemTemplates = GEM_NAMES.map((n, i) => {
    const a = gemArt[i];
    const w = Number(a.meta.width), h = Number(a.meta.height), k = size / Math.max(w, h);
    return template(quad(n, [0, 0, 0], w * k, h * k, '#FFFFFF', { asset: a.id, batch: true, about: `Template: a ${n.toLowerCase()} gem.` }));
  });
  const templates = [
    ...gemTemplates,
    template(quad('Rocket', [0, 0, 0], size * 0.62, size * 0.86, '#FFFFFF', { asset: rocketArt.id, about: 'Template: a rocket (made by four in a line); the script turns it for a row rocket.' })),
    template(quad('Bomb', [0, 0, 0], size * 0.76, size * 0.9, '#FFFFFF', { asset: bombArt.id, about: 'Template: a bomb (made by an L or T shape).' })),
    template(quad('Prism', [0, 0, 0], size * 0.95, size * 0.95, '#FFFFFF', { asset: prismArt.id, about: 'Template: a prism (made by five in a line); clears a whole colour.' })),
    template(quad('Crate', [0, 0, 0], CS * 0.96, CS * 0.96, '#FFFFFF', { asset: crateArt.id, about: 'Template: a crate; a match next to it knocks it out.' })),
    template(quad('Iron crate', [0, 0, 0], CS * 0.96, CS * 0.96, '#9FB0C8', { asset: crateArt.id, about: 'Template: an iron-banded crate that takes two knocks.' })),
    template(quad('Ice', [0, 0, 0], CS * 0.98, CS * 0.98, '#FFFFFF', { asset: iceArt.id, about: 'Template: ice under a gem; cracks when the gem clears.' })),
    template(quad('Thick ice', [0, 0, 0], CS * 0.98, CS * 0.98, '#8FC8FF', { asset: iceArt.id, about: 'Template: thick ice; cracks twice.' })),
    template(quad('Cell light', [0, 0, 0], CS, CS, C.light, { batch: true, about: 'Template: a board cell (light).' })),
    template(quad('Cell dark', [0, 0, 0], CS, CS, C.dark, { batch: true, about: 'Template: a board cell (dark).' })),
    template(quad('Selection', [0, 0, 0], CS * 0.98, CS * 0.98, '#FFF3C4', { about: 'Template: the glow under a tapped gem.' })),
  ];
  // The gem prism spins slowly; the selection is a soft gold square.
  templates.find((t) => t.name === 'Prism')!.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 90, axis: 'z' })];
  const count = template(words('Goal count', '10', [0, 0, 0], 0.42, '#FFFFFF'));
  count.about = 'Template: how many of a goal are left.';
  play.objects.push(goalEdge, goalBar, goalLabel, frame, ...templates, count, board);
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const picks = MATCH_LEVELS.map((_, i) => String(i + 1));
  const tiles = levelTiles(picks, {
    w: 1.95, h: 1.55, gap: 0.3, cols: 3, center: [0, -0.9], edge: C.frame, label: '#FFFFFF', stars: '#FFE27A', info: '#FFE3A0',
    labelSize: 0.62, starsSize: 0.32, infoSize: 0.2, labelY: 0.2, starsY: -0.3, infoY: -0.56,
  }, lockArt.id);
  const levels = levelsScene(C.bg, ORTHO, CROWN_POST, tiles, picker, { count: MATCH_LEVELS.length, playScene: 'Play', tileColor: '#4A3BB0', doneColor: '#5E4CD0', lockedColor: '#2A2456', perfectColor: '#E8A21E' }, levelsHudScreen.id);

  // ---- menu: a crown made of gems over a treasure chest ----
  const menu = flatScene('Menu', C.bg, ORTHO, CROWN_POST);
  menu.about = 'The title: a crown of gems bobbing over a treasure chest.';
  menu.hud = [title.id];
  const crown = newObject('group', 'Gem crown', [0, 1.4, 0]);
  crown.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.18, speed: 0.6 })];
  const deco: SceneObject[] = [crown];
  const spots: Array<[number, number, number]> = [
    [-2.4, -0.7, 0], [-1.2, -0.7, 4], [0, -0.7, 1], [1.2, -0.7, 4], [2.4, -0.7, 0],
    [-2.4, 0.4, 3], [-1.8, 1.4, 3], [-1.2, 0.5, 2], [0, 0.6, 2], [0, 1.8, 3], [1.2, 0.5, 2], [1.8, 1.4, 3], [2.4, 0.4, 3],
  ];
  spots.forEach(([x, y, g], i) => {
    const a = gemArt[g];
    const w = Number(a.meta.width), h = Number(a.meta.height), k = 1.0 / Math.max(w, h);
    deco.push(quad(`Crown gem ${i + 1}`, [x, y, 0.05], w * k, h * k, '#FFFFFF', { asset: a.id, parent: crown.id }));
  });
  deco.push(quad('Crown band', [0, -0.7, -0.05], 5.6, 0.7, C.frame, { parent: crown.id }));
  const chest = quad('Treasure chest', [0, -2.2, 0], 2.3, 2.0, '#FFFFFF', { asset: chestArt.id });
  const halo = quad('Crown halo', [0, 1.6, -0.3], 4.6, 4.6, '#2E2678', { rot: 45 });
  halo.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 15, axis: 'z' })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the title can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: MATCH_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(halo, ...deco, chest, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
