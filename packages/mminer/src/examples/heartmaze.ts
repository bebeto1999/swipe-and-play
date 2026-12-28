/**
 * Heart Maze: a 2D path-drawing puzzle in portrait. Put your finger on the glowing start and draw
 * one continuous line through the maze to the heart: the line snaps from cell to cell, cannot go
 * through walls or cross itself, and drawing back along it rubs it out. Gems on the way (some in
 * side pockets: grab and pull back), sparks that fly over the walls and burn the tip of the line,
 * one-way doors, keys that open the gate of their colour while the line runs through them, doors
 * that open and close on a beat and stone sliders that crush the tip. Twelve hand-made levels, a
 * clock per level and three stars: reach the heart, collect every gem, beat the par time.
 *
 * Built the way a studio user would: hidden templates (walls, gems, the heart, keys, gates,
 * doors, sparks, sliders, line pieces) that one developer script ("Heart maze") spawns and runs;
 * the level select is the shared Level picker (arcadekit.ts); HUD, pause and results are screens;
 * the pause button, the progress save and the hints are rules. The levels are data: corridors
 * carved as polylines through a grid of solid cells, with the features placed on cells.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../core/defaults';
import type { PostSettings, Project, SceneObject } from '../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from './arcadekit';

// ---------- levels as data ----------

export type Cell = [number, number];
export interface MazeSpec {
  name: string;
  cols: number; rows: number;
  /** Seconds on the clock, and the par time for the third star. */
  time: number; par: number;
  start: Cell; heart: Cell; gems: Cell[];
  /** Corridors: each polyline (straight runs between waypoints) is carved open. Cells no corridor touches are solid. */
  paths: Cell[][];
  /** Carved passages that only let the line through from the first cell to the second. */
  oneway?: Array<[Cell, Cell]>;
  /** Keys (a, b, c) and the gates they open while the line runs through the key. */
  keys?: Array<{ at: Cell; key: 'a' | 'b' | 'c' }>;
  gates?: Array<{ between: [Cell, Cell]; key: 'a' | 'b' | 'c' }>;
  /** Doors that open and close in a cycle: `door` = [open s, closed s], each next door shifted by `doorShift` s. */
  doors?: Array<[Cell, Cell]>;
  door?: [number, number];
  doorShift?: number;
  /** Sparks fly over the walls along a polyline (back and forth; a closed loop goes round), cells per second. */
  sparks?: Array<{ path: Cell[]; speed: number; phase?: number }>;
  /** Stone sliders move back and forth along a corridor, resting `pause` s at each end; they crush the tip. */
  blocks?: Array<{ path: Cell[]; speed: number; pause?: number; phase?: number }>;
}

/**
 * A level as the script reads it. vb[r][c] is the border between cells (c, r) and (c + 1, r), hb[r][c]
 * between (c, r) and (c, r + 1): ' ' open, '#' wall, '>' '<' 'v' '^' one-way (the direction the line
 * may cross), 'a' 'b' 'c' gate, 'T' timed door. solid lists cells no corridor reaches.
 */
export interface MazeLevel {
  name: string; cols: number; rows: number; time: number; par: number;
  start: Cell; heart: Cell; gems: Cell[];
  vb: string[]; hb: string[];
  solid: Cell[];
  keys: Array<{ at: Cell; key: string }>;
  doors: Array<{ v: boolean; c: number; r: number }>;
  door: [number, number]; doorShift: number;
  sparks: Array<{ path: Cell[]; speed: number; phase: number }>;
  blocks: Array<{ path: Cell[]; speed: number; pause: number; phase: number }>;
}

function cellsOf(path: Cell[]): Cell[] {
  const out: Cell[] = [[path[0][0], path[0][1]]];
  for (let i = 1; i < path.length; i++) {
    const [c0, r0] = path[i - 1], [c1, r1] = path[i];
    if (c0 !== c1 && r0 !== r1) throw new Error(`corridor step ${c0},${r0} → ${c1},${r1} is not straight`);
    const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
    for (let k = 1; k <= n; k++) out.push([c0 + Math.sign(c1 - c0) * k, r0 + Math.sign(r1 - r0) * k]);
  }
  return out;
}

/** Turns a spec into the script's border grids; throws on anything that does not fit. */
export function buildMaze(s: MazeSpec): MazeLevel {
  const vb = Array.from({ length: s.rows }, () => Array(s.cols - 1).fill('#'));
  const hb = Array.from({ length: s.rows - 1 }, () => Array(s.cols).fill('#'));
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < s.cols && r < s.rows;
  const carved = new Set<string>();
  const set = (a: Cell, b: Cell, ch: string) => {
    if (!inside(...a) || !inside(...b)) throw new Error(`${s.name}: ${a} or ${b} is outside the grid`);
    const dc = b[0] - a[0], dr = b[1] - a[1];
    if (Math.abs(dc) + Math.abs(dr) !== 1) throw new Error(`${s.name}: ${a} and ${b} are not neighbours`);
    if (dc) vb[a[1]][Math.min(a[0], b[0])] = ch; else hb[Math.min(a[1], b[1])][a[0]] = ch;
  };
  const get = (a: Cell, b: Cell) => (b[0] !== a[0] ? vb[a[1]][Math.min(a[0], b[0])] : hb[Math.min(a[1], b[1])][a[0]]);
  for (const p of s.paths) {
    const cells = cellsOf(p);
    cells.forEach((c) => carved.add(`${c[0]},${c[1]}`));
    for (let i = 1; i < cells.length; i++) set(cells[i - 1], cells[i], ' ');
  }
  const need = (a: Cell, b: Cell, what: string) => { if (get(a, b) !== ' ') throw new Error(`${s.name}: the ${what} between ${a} and ${b} is not on a corridor`); };
  for (const [a, b] of s.oneway ?? []) {
    need(a, b, 'one-way');
    const dc = b[0] - a[0], dr = b[1] - a[1];
    set(a, b, dc > 0 ? '>' : dc < 0 ? '<' : dr > 0 ? 'v' : '^');
  }
  for (const g of s.gates ?? []) { need(g.between[0], g.between[1], 'gate'); set(g.between[0], g.between[1], g.key); }
  const doors: MazeLevel['doors'] = [];
  for (const [a, b] of s.doors ?? []) {
    need(a, b, 'door'); set(a, b, 'T');
    doors.push(a[0] !== b[0] ? { v: true, c: Math.min(a[0], b[0]), r: a[1] } : { v: false, c: a[0], r: Math.min(a[1], b[1]) });
  }
  const check = (c: Cell, what: string) => { if (!carved.has(`${c[0]},${c[1]}`)) throw new Error(`${s.name}: the ${what} at ${c} is not on a corridor`); };
  check(s.start, 'start'); check(s.heart, 'heart');
  s.gems.forEach((g) => check(g, 'gem'));
  (s.keys ?? []).forEach((k) => check(k.at, 'key'));
  const solid: Cell[] = [];
  for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) if (!carved.has(`${c},${r}`)) solid.push([c, r]);
  return {
    name: s.name, cols: s.cols, rows: s.rows, time: s.time, par: s.par,
    start: s.start, heart: s.heart, gems: s.gems,
    vb: vb.map((row) => row.join('')), hb: hb.map((row) => row.join('')),
    solid, keys: s.keys ?? [], doors, door: s.door ?? [1.5, 1.5], doorShift: s.doorShift ?? 0,
    sparks: (s.sparks ?? []).map((x) => ({ path: x.path, speed: x.speed, phase: x.phase ?? 0 })),
    blocks: (s.blocks ?? []).map((x) => ({ path: x.path, speed: x.speed, pause: x.pause ?? 0.3, phase: x.phase ?? 0 })),
  };
}

/** The maze drawn as text (for tests and the about text): S start, H heart, * gem, a/b/c keys, # solid. */
export function mazeAscii(L: MazeLevel): string[] {
  const out: string[] = [];
  const cellCh = (c: number, r: number) => {
    if (L.start[0] === c && L.start[1] === r) return 'S';
    if (L.heart[0] === c && L.heart[1] === r) return 'H';
    if (L.gems.some((g) => g[0] === c && g[1] === r)) return '*';
    const k = L.keys.find((x) => x.at[0] === c && x.at[1] === r);
    if (k) return k.key;
    return L.solid.some((x) => x[0] === c && x[1] === r) ? '#' : ' ';
  };
  out.push('+' + '-+'.repeat(L.cols));
  for (let r = 0; r < L.rows; r++) {
    let line = '|';
    for (let c = 0; c < L.cols; c++) { line += cellCh(c, r); line += c < L.cols - 1 ? (L.vb[r][c] === '#' ? '|' : L.vb[r][c]) : '|'; }
    out.push(line);
    if (r < L.rows - 1) { let h = '+'; for (let c = 0; c < L.cols; c++) h += (L.hb[r][c] === '#' ? '-' : L.hb[r][c]) + '+'; out.push(h); }
  }
  out.push('+' + '-+'.repeat(L.cols));
  return out;
}

export const MAZE_SPECS: MazeSpec[] = [
  {
    name: 'First Steps', cols: 4, rows: 4, time: 30, par: 9,
    start: [0, 0], heart: [0, 3], gems: [[2, 1]],
    paths: [[[0, 0], [3, 0], [3, 1], [0, 1], [0, 2], [3, 2], [3, 3], [0, 3]]],
  },
  {
    name: 'Little Detour', cols: 5, rows: 5, time: 35, par: 12,
    start: [0, 0], heart: [4, 4], gems: [[4, 0], [0, 3]],
    paths: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 4], [4, 4]], [[2, 1], [4, 1], [4, 0]], [[2, 2], [4, 2], [4, 3]]],
  },
  {
    name: 'One Way Street', cols: 6, rows: 5, time: 40, par: 15,
    start: [0, 0], heart: [3, 2], gems: [[3, 1], [5, 4]],
    paths: [[[0, 0], [5, 0], [5, 4], [0, 4], [0, 0]], [[0, 2], [3, 2]], [[3, 0], [3, 1]]],
    oneway: [[[0, 1], [0, 0]], [[1, 4], [0, 4]]],
  },
  {
    name: 'Spark Alley', cols: 5, rows: 7, time: 40, par: 15,
    start: [0, 0], heart: [0, 6], gems: [[4, 1], [2, 2], [4, 5]],
    paths: [[[0, 0], [4, 0], [4, 2], [0, 2], [0, 4], [4, 4], [4, 6], [0, 6]]],
    sparks: [{ path: [[2, 0], [2, 6]], speed: 2.2 }],
  },
  {
    name: 'Key and Gate', cols: 6, rows: 7, time: 45, par: 17,
    start: [0, 0], heart: [5, 0], gems: [[0, 6], [2, 1]],
    paths: [[[0, 0], [0, 6], [5, 6], [5, 0]], [[0, 3], [3, 3], [3, 6]], [[0, 1], [2, 1]]],
    keys: [{ at: [3, 3], key: 'a' }],
    gates: [{ between: [[5, 3], [5, 2]], key: 'a' }],
  },
  {
    name: 'Tick Tock', cols: 6, rows: 7, time: 45, par: 19,
    start: [0, 0], heart: [0, 6], gems: [[3, 1], [0, 5]],
    paths: [[[0, 0], [5, 0], [5, 2], [0, 2], [0, 4], [5, 4], [5, 6], [0, 6]], [[3, 2], [3, 1]], [[0, 4], [0, 5]]],
    doors: [[[2, 0], [3, 0]], [[3, 2], [2, 2]], [[2, 4], [3, 4]], [[3, 6], [2, 6]]],
    door: [1.4, 1.4], doorShift: 0.7,
  },
  {
    name: 'Sliders', cols: 6, rows: 8, time: 50, par: 20,
    start: [0, 0], heart: [5, 7], gems: [[3, 3], [5, 1], [0, 5]],
    paths: [[[0, 0], [5, 0], [5, 2], [0, 2], [0, 4], [5, 4], [5, 6], [0, 6], [0, 7], [5, 7]], [[3, 0], [3, 6]], [[0, 4], [0, 5]]],
    blocks: [{ path: [[3, 1], [3, 5]], speed: 2.2, pause: 0.5 }],
  },
  {
    name: 'Two Keys', cols: 7, rows: 8, time: 55, par: 25,
    start: [0, 0], heart: [6, 7], gems: [[2, 2], [6, 5], [3, 7]],
    paths: [
      [[0, 0], [6, 0], [6, 2], [3, 2], [3, 4], [0, 4], [0, 6], [6, 6], [6, 7]],
      [[0, 0], [0, 2], [2, 2]], [[3, 4], [6, 4], [6, 5]], [[0, 6], [0, 7], [3, 7]],
    ],
    keys: [{ at: [6, 1], key: 'a' }, { at: [0, 5], key: 'b' }],
    gates: [{ between: [[4, 2], [3, 2]], key: 'a' }, { between: [[5, 6], [6, 6]], key: 'b' }],
  },
  {
    name: 'Spark Spiral', cols: 6, rows: 8, time: 60, par: 27,
    start: [0, 0], heart: [3, 2], gems: [[5, 3], [2, 3], [0, 7]],
    paths: [
      [[0, 0], [0, 7], [5, 7], [5, 0], [1, 0], [1, 6], [4, 6], [4, 1], [2, 1], [2, 5], [3, 5], [3, 2]],
      [[0, 3], [1, 3]],
    ],
    oneway: [[[1, 3], [0, 3]], [[0, 5], [0, 6]], [[3, 7], [4, 7]]],
    sparks: [{ path: [[0, 3], [5, 3]], speed: 2.4 }, { path: [[3, 0], [3, 7]], speed: 1.9, phase: 3 }],
  },
  {
    name: 'Clockwork', cols: 7, rows: 9, time: 60, par: 28,
    start: [3, 0], heart: [3, 8], gems: [[0, 0], [6, 1], [0, 6]],
    paths: [[[3, 0], [6, 0], [6, 2], [0, 2], [0, 4], [5, 4]], [[0, 0], [3, 0]], [[3, 4], [3, 6], [0, 6], [0, 8], [3, 8]]],
    doors: [[[3, 2], [2, 2]], [[3, 5], [3, 6]], [[2, 8], [3, 8]]],
    door: [1.6, 1.2], doorShift: 0.9,
    blocks: [{ path: [[1, 4], [5, 4]], speed: 2.4, pause: 0.6 }],
    sparks: [{ path: [[0, 7], [6, 7]], speed: 2.2 }],
  },
  {
    name: 'Gauntlet', cols: 7, rows: 10, time: 70, par: 34,
    start: [0, 0], heart: [6, 9], gems: [[6, 0], [0, 4], [3, 6], [0, 9]],
    paths: [
      [[0, 0], [6, 0], [6, 2], [1, 2], [1, 4], [5, 4], [5, 6], [1, 6], [1, 8], [6, 8], [6, 9]],
      [[1, 4], [0, 4]], [[1, 8], [1, 9], [0, 9]], [[3, 2], [3, 4]], [[5, 6], [6, 6], [6, 7]], [[3, 5], [3, 7]],
    ],
    keys: [{ at: [3, 3], key: 'a' }],
    gates: [{ between: [[3, 3], [3, 4]], key: 'a' }],
    oneway: [[[6, 1], [6, 2]], [[2, 8], [3, 8]]],
    doors: [[[2, 6], [1, 6]], [[1, 7], [1, 8]]],
    door: [1.5, 1.3], doorShift: 1.1,
    sparks: [{ path: [[0, 5], [6, 5]], speed: 2.3 }, { path: [[4, 7], [4, 9]], speed: 1.6 }],
    blocks: [{ path: [[3, 5], [3, 7]], speed: 2.0, pause: 0.7 }],
  },
  {
    name: 'Heartbreaker', cols: 7, rows: 11, time: 80, par: 40,
    start: [3, 10], heart: [3, 0], gems: [[0, 10], [6, 7], [0, 3], [6, 0]],
    paths: [
      [[3, 10], [6, 10], [6, 7], [1, 7], [1, 5], [5, 5], [5, 3], [1, 3], [1, 1], [4, 1], [4, 0], [3, 0]],
      [[0, 10], [3, 10]], [[0, 3], [1, 3]], [[4, 1], [6, 1], [6, 0]], [[3, 7], [3, 9], [1, 9]], [[4, 6], [4, 8]],
    ],
    keys: [{ at: [6, 8], key: 'a' }, { at: [1, 2], key: 'b' }],
    gates: [{ between: [[3, 7], [2, 7]], key: 'a' }, { between: [[2, 1], [3, 1]], key: 'b' }],
    oneway: [[[5, 4], [5, 3]]],
    doors: [[[3, 5], [4, 5]], [[3, 3], [2, 3]]],
    door: [1.4, 1.4], doorShift: 1.0,
    sparks: [{ path: [[0, 6], [6, 6]], speed: 2.4 }, { path: [[0, 2], [6, 2]], speed: 2.6, phase: 2 }, { path: [[2, 8], [5, 8]], speed: 1.5 }],
    blocks: [{ path: [[4, 6], [4, 8]], speed: 1.8, pause: 0.8 }],
  },
];

export const MAZE_LEVELS: MazeLevel[] = MAZE_SPECS.map(buildMaze);

/** How long the level waits before the clock and the drawing start. */
export const INTRO = 0.9;
/** A spark burns the tip when it comes this close (cells). */
export const SPARK_REACH = 0.62;
/** Cells the line loses when the tip is hit. */
export const CUT_BACK = 3;
/** The maze is centred this far below the middle of the screen (room for the HUD). */
export const MAZE_OY = -0.55;

// ---------- the script ----------

export const HEART_MAZE_SOURCE = `// Heart maze: draw one line from the glowing start to the heart. The line snaps from cell to
// cell, never through a wall or across itself; drawing back along it rubs it out. Gems, keys
// (open the gate of their colour while the line runs through them), one-way doors, doors on a
// timer, sparks and stone sliders (they hurt the tip of the line). Everything that moves is a pure
// function of the level time, so the same moment always looks the same.
const LEVELS = __LEVELS__;
const CELL = 1, OY = ${MAZE_OY}, INTRO = ${INTRO}, REACH = ${SPARK_REACH}, CUT = ${CUT_BACK};
const KEY_COLORS = { a: "#4FD1FF", b: "#FFC93C", c: "#7CFF8A" };
const KEY_WORDS = { a: "#0B6E99", b: "#8A5A00", c: "#1F7A3A" };
${PROGRESS_JS}
function X(L, c) { return (c - (L.cols - 1) / 2) * CELL; }
function Y(L, r) { return OY + ((L.rows - 1) / 2 - r) * CELL; }
function K(c, r) { return c + "," + r; }
function borderOf(L, c, r, dc, dr) {
  if (dc === 1) return L.vb[r][c];
  if (dc === -1) return L.vb[r][c - 1];
  if (dr === 1) return L.hb[r][c];
  return L.hb[r - 1][c];
}
function doorIndex(L, c, r, dc, dr) {
  if (dc) { const cc = dc > 0 ? c : c - 1; return L.doors.findIndex((d) => d.v && d.c === cc && d.r === r); }
  const rr = dr > 0 ? r : r - 1;
  return L.doors.findIndex((d) => !d.v && d.c === c && d.r === rr);
}
function doorOpen(L, i, t) {
  const per = L.door[0] + L.door[1];
  const ph = (((t + i * L.doorShift) % per) + per) % per;
  return ph < L.door[0];
}
/** A polyline walked back and forth (or round, when it closes): the point d cells along it. */
function along(path, d) {
  const lens = []; let total = 0;
  for (let i = 1; i < path.length; i++) { const l = Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]); lens.push(l); total += l; }
  if (total <= 0) return [path[0][0], path[0][1]];
  const closed = path.length > 2 && path[0][0] === path[path.length - 1][0] && path[0][1] === path[path.length - 1][1];
  let u;
  if (closed) u = ((d % total) + total) % total;
  else { u = ((d % (2 * total)) + 2 * total) % (2 * total); if (u > total) u = 2 * total - u; }
  for (let i = 0; i < lens.length; i++) {
    if (u <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? Math.min(1, u / lens[i]) : 0;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * k, path[i][1] + (path[i + 1][1] - path[i][1]) * k];
    }
    u -= lens[i];
  }
  return [path[0][0], path[0][1]];
}
function sparkAt(s, t) { return along(s.path, s.phase + t * s.speed); }
/** A slider rests at each end, then glides along its corridor: its position in cells along the path. */
function sliderParam(b, t) {
  let n = 0; for (let i = 1; i < b.path.length; i++) n += Math.abs(b.path[i][0] - b.path[i - 1][0]) + Math.abs(b.path[i][1] - b.path[i - 1][1]);
  const mv = n / b.speed, cyc = 2 * (mv + b.pause);
  const u = (((t + b.phase) % cyc) + cyc) % cyc;
  if (u < b.pause) return 0;
  if (u < b.pause + mv) return (u - b.pause) * b.speed;
  if (u < 2 * b.pause + mv) return n;
  return n - (u - 2 * b.pause - mv) * b.speed;
}
function sliderAt(b, t) { const p = sliderParam(b, t); return along(b.path.concat([]), p); }
/** Cells a slider covers at time t (it covers both while it is between two). */
function sliderCovers(b, t, c, r) { const p = sliderAt(b, t); return Math.abs(p[0] - c) < 0.8 && Math.abs(p[1] - r) < 0.8; }
/** Whether the tip at cell (c, r) is hurt at time t. */
function hurtAt(L, c, r, t) {
  for (const s of L.sparks) { const p = sparkAt(s, t); if (Math.hypot(p[0] - c, p[1] - r) < REACH) return "spark"; }
  for (const b of L.blocks) if (sliderCovers(b, t, c, r)) return "slider";
  return "";
}
function keyOn(st, k) { return st.line.some((p) => st.keyAt[K(p[0], p[1])] === k); }
/** Why the line cannot step from (c, r) by (dc, dr) at time t, or "" when it can. */
function blockedWhy(st, c, r, dc, dr, t) {
  const L = st.L, nc = c + dc, nr = r + dr;
  if (nc < 0 || nr < 0 || nc >= L.cols || nr >= L.rows) return "wall";
  const b = borderOf(L, c, r, dc, dr);
  if (b === "#") return "wall";
  if (b === ">" && dc !== 1) return "oneway";
  if (b === "<" && dc !== -1) return "oneway";
  if (b === "v" && dr !== 1) return "oneway";
  if (b === "^" && dr !== -1) return "oneway";
  if ((b === "a" || b === "b" || b === "c") && !keyOn(st, b)) return "gate";
  if (b === "T" && !doorOpen(L, doorIndex(L, c, r, dc, dr), t)) return "door";
  if (st.onLine[K(nc, nr)]) return "line";
  for (const bl of L.blocks) if (sliderCovers(bl, t, nc, nr)) return "slider";
  return "";
}
function fmt(s) { return s.toFixed(1) + " s"; }
/** x of a hint above cell column c, kept on the screen. */
function hintX(L, c) { return Math.max(X(L, 0) + 1.3, Math.min(X(L, L.cols - 1) - 1.3, X(L, c))); }
/** A short hint beside the tip of the line: above it; on the top row above the maze where the HUD (and the level's name, at the start) leaves room, else below it. Dark words: the theme draws a white outline. */
function hint(st, game, text) {
  const h = head(st), over = st.above > 0.62 && !(st.above > 0.9 && st.t < 1.6);
  game.popText(text, [hintX(st.L, h[0]), Y(st.L, h[1]) + (h[1] > 0 ? 0.6 : over ? 1.16 : -0.9), 0.6], { color: "#8E1B63", size: 0.42, rise: h[1] > 0 ? 0.3 : 0.2, life: 0.9 });
}

function head(st) { return st.line[st.line.length - 1]; }

function redrawLine(st, game) {
  let nh = 0, nv = 0;
  const L = st.L;
  for (let i = 1; i < st.line.length; i++) {
    const a = st.line[i - 1], b = st.line[i];
    const horiz = a[1] === b[1];
    const pool = horiz ? st.segH : st.segV;
    const k = horiz ? nh++ : nv++;
    let seg = pool[k];
    if (!seg) { seg = game.spawn(horiz ? "Line H" : "Line V", [0, 0, 0.2]); pool.push(seg); }
    seg.setPosition((X(L, a[0]) + X(L, b[0])) / 2, (Y(L, a[1]) + Y(L, b[1])) / 2, 0.2);
    seg.show();
  }
  for (let k = nh; k < st.segH.length; k++) st.segH[k].hide();
  for (let k = nv; k < st.segV.length; k++) st.segV[k].hide();
  game.set("lineLength", st.line.length - 1);
}

function refreshGates(st, game) {
  for (const g of st.gates) {
    const open = keyOn(st, g.key);
    if (open !== g.open) {
      g.open = open;
      g.a.setOpacity(open ? 0.15 : 1);
      if (open) { game.burst(g.a.position, { color: KEY_COLORS[g.key], color2: "#FFFFFF", count: 14, speed: 2, shape: "star" }); }
    }
  }
  for (const k of st.keys) {
    const on = !!st.onLine[K(k.c, k.r)];
    if (on !== k.on) { k.on = on; game.tween(k.a, { scale: on ? 1.25 : 1 }, 0.2, { ease: "back" }); }
  }
}

function extend(st, game, c, r) {
  st.line.push([c, r]);
  st.onLine[K(c, r)] = true;
  st.steps++;
  const L = st.L, at = [X(L, c), Y(L, r), 0.4];
  if (st.t - st.lastStepSound > 0.05) { st.lastStepSound = st.t; game.sound("click", 0.18); }
  const g = st.gemAt[K(c, r)];
  if (g && !g.got) {
    g.got = true; st.gems++;
    game.set("gems", st.gems);
    game.tween(g.a, { scale: 1.8 }, 0.18, { ease: "out", then: () => g.a.hide() });
    game.burst(at, { color: "#FF6FB5", color2: "#FFFFFF", count: 22, speed: 3, shape: "star" });
    game.popText(st.gems === st.gemTotal ? "All gems!" : "+1", at, { color: "#C2185B", size: 0.55 });
    game.sound("coin", 0.6);
    game.vibrate(15);
  }
  if (st.keyAt[K(c, r)]) { game.sound("select", 0.6); game.popText("Gate open!", at, { color: KEY_WORDS[st.keyAt[K(c, r)]], size: 0.5 }); }
  refreshGates(st, game);
  redrawLine(st, game);
  if (c === L.heart[0] && r === L.heart[1]) finish(st, game, true, "");
}

function retractTo(st, game, n) {
  let popped = 0;
  while (st.line.length > Math.max(1, n)) { const p = st.line.pop(); delete st.onLine[K(p[0], p[1])]; popped++; }
  if (!popped) return;
  if (st.t - st.lastStepSound > 0.06) { st.lastStepSound = st.t; game.sound("click", 0.1); }
  refreshGates(st, game);
  redrawLine(st, game);
}

const BUMP_TEXT = { wall: "", oneway: "One way!", gate: "Find the key", door: "Wait for it…", line: "", slider: "Careful!" };
function bump(st, game, why, c, r, dc, dr) {
  if (!BUMP_TEXT[why] || st.t - st.lastBump < 0.9) return;
  st.lastBump = st.t;
  const L = st.L;
  game.popText(BUMP_TEXT[why], [X(L, c) + dc * 0.5, Y(L, r) - dr * 0.5, 0.5], { color: "#8E1B63", size: 0.42 });
  game.sound("pop", 0.3);
  game.vibrate(10);
}

function stepToward(st, game, tc, tr) {
  for (let guard = 0; guard < 40 && !st.over; guard++) {
    const h = head(st), dx = tc - h[0], dy = tr - h[1];
    if (!dx && !dy) return;
    const prev = st.line.length > 1 ? st.line[st.line.length - 2] : null;
    const opts = [];
    if (Math.abs(dx) >= Math.abs(dy)) { if (dx) opts.push([Math.sign(dx), 0]); if (dy) opts.push([0, Math.sign(dy)]); }
    else { if (dy) opts.push([0, Math.sign(dy)]); if (dx) opts.push([Math.sign(dx), 0]); }
    let moved = false;
    for (const [dc, dr] of opts) {
      const nc = h[0] + dc, nr = h[1] + dr;
      if (prev && prev[0] === nc && prev[1] === nr) { retractTo(st, game, st.line.length - 1); moved = true; break; }
      const why = blockedWhy(st, h[0], h[1], dc, dr, st.t);
      if (!why) { extend(st, game, nc, nr); moved = true; break; }
      bump(st, game, why, h[0], h[1], dc, dr);
    }
    if (!moved) return;
  }
}

function cellAt(st, p) {
  const w = p && p.world;
  if (!w) return null;
  const L = st.L;
  const c = Math.round(w[0] / CELL + (L.cols - 1) / 2), r = Math.round((L.rows - 1) / 2 - (w[1] - OY) / CELL);
  return [Math.max(-1, Math.min(L.cols, c)), Math.max(-1, Math.min(L.rows, r))];
}

function hurt(st, game, why) {
  const L = st.L, h = head(st), at = [X(L, h[0]), Y(L, h[1]), 0.5];
  st.lives--; st.safeUntil = st.t + 1.5; st.drawing = false;
  game.set("lives", st.lives);
  game.set("livesText", "♥".repeat(Math.max(0, st.lives)) + "♡".repeat(Math.max(0, 3 - st.lives)));
  game.burst(at, { color: why === "spark" ? "#FFB03A" : "#B9A6C9", color2: "#FFFFFF", count: 40, speed: 4.5, shape: "star" });
  game.flash("#FF3D6E", 0.18); game.shake(0.22, 0.3); game.vibrate(70);
  game.sound("hit", 0.9);
  game.postPulse({ fringing: 0.6, bloom: 0.5 }, 0.4);
  retractTo(st, game, st.line.length - CUT);
  game.popText(st.lives > 0 ? (why === "spark" ? "Zap! −" + CUT : "Crunch! −" + CUT) : "Heartbroken", at, { color: "#B3123F", size: 0.6 });
  if (st.lives <= 0) finish(st, game, false, "Heartbroken");
}

function finish(st, game, won, why) {
  if (st.over) return;
  st.over = true; st.drawing = false;
  const L = st.L, levelNo = st.levelNo;
  const used = Math.max(0, st.t - INTRO);
  const allGems = st.gems >= st.gemTotal, fast = used <= L.par;
  const stars = won ? 1 + (allGems ? 1 : 0) + (fast ? 1 : 0) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const best = recordLevel(game, levelNo, stars, Math.round(used * 10) / 10, fmt(used), true);
    game.set("resultTitle", stars === 3 ? "Perfect love!" : "Lovely!");
    game.set("resultLine1", fmt(used) + (best ? "  · best!" : "") + "   ◆ " + st.gems + "/" + st.gemTotal);
    game.set("resultLine2", (allGems ? "All gems ✓" : "Gems " + st.gems + "/" + st.gemTotal + " ✗") + "   ·   " + (fast ? "Under " + L.par + " s ✓" : "Par " + L.par + " s ✗"));
    game.set("canNext", levelNo < LEVELS.length);
    // A game feed's score: the stars of the run so far.
    if (game.feed.mode) game.set("totalStars", (Number(game.get("totalStars")) || 0) + stars);
    const at = [X(L, L.heart[0]), Y(L, L.heart[1]), 0.5];
    if (st.heart) game.tween(st.heart, { scale: 2.2 }, 0.5, { ease: "elastic" });
    game.burst(at, { color: "#FF3D8B", color2: "#FFD1E8", count: 90, speed: 6, shape: "star" });
    game.flash("#FFFFFF", 0.25); game.shake(0.18, 0.3); game.vibrate(60);
    game.postPulse({ bloom: 1.2, vignette: 0.2 }, 0.9);
    game.sound("clear", 0.9);
    game.wait(0.35, () => game.sound("cheer", 0.6));
    for (let k = 0; k < 5; k++) game.wait(0.15 + k * 0.14, () => game.burst([game.random(-3, 3), game.random(-4, 4), 0.6], { color: game.pick(["#FF3D8B", "#FFC93C", "#4FD1FF", "#B07CFF"]), color2: "#FFFFFF", count: 26, speed: 4, shape: "star" }));
    game.popText(stars === 3 ? "★ ★ ★" : "Lovely!", [at[0], at[1] + 1, 0.6], { color: stars === 3 ? "#FFB400" : "#C2185B", size: 0.9, life: 1.4 });
  } else {
    game.set("resultTitle", why || "Out of time");
    game.set("resultLine1", "Reach the heart to clear it");
    game.set("resultLine2", why === "Heartbroken" ? "Sparks and sliders burn the tip of your line" : "The clock ran out: a shorter line is faster");
    game.set("canNext", false);
    game.sound("over", 0.8);
    game.shake(0.25, 0.4);
  }
  game.wait(won ? 1.5 : 1.1, () => game.showScreen("Results"));
}

// ---------- the feed's preview ----------

/**
 * A walk for the preview's bot: the shortest way to the heart, dipping into the corridors that hold
 * the other gems and back (a step back along the line rubs it out). Cells in order; gates count as walls.
 */
function demoPlan(st) {
  const L = st.L;
  const nbrs = (c, r) => {
    const out = [];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= L.cols || nr >= L.rows) continue;
      const b = borderOf(L, c, r, dc, dr);
      if (b === "#" || "abc".includes(b) || (b === ">" && dc !== 1) || (b === "<" && dc !== -1) || (b === "v" && dr !== 1) || (b === "^" && dr !== -1)) continue;
      out.push([nc, nr]);
    }
    return out;
  };
  const bfs = (from, to, avoid) => {
    const prev = {};
    prev[K(from[0], from[1])] = null;
    const q = [from];
    while (q.length) {
      const cur = q.shift();
      if (cur[0] === to[0] && cur[1] === to[1]) {
        const path = [cur];
        for (let k = prev[K(cur[0], cur[1])]; k; k = prev[K(k[0], k[1])]) path.unshift(k);
        return path;
      }
      for (const n of nbrs(cur[0], cur[1])) { const k = K(n[0], n[1]); if (k in prev || avoid[k]) continue; prev[k] = cur; q.push(n); }
    }
    return null;
  };
  const main = bfs(L.start, L.heart, {});
  if (!main) return [];
  const onMain = {};
  for (const c of main) onMain[K(c[0], c[1])] = true;
  const left = L.gems.filter((g) => !onMain[K(g[0], g[1])]);
  const walk = [];
  main.forEach((cell, i) => {
    if (i > 0) walk.push(cell);
    if (i === main.length - 1) return;
    for (let j = left.length - 1; j >= 0; j--) {
      const avoid = Object.assign({}, onMain);
      delete avoid[K(cell[0], cell[1])];
      const p = bfs(cell, left[j], avoid);
      if (!p) continue;
      left.splice(j, 1);
      for (let k = 1; k < p.length; k++) walk.push(p[k]);
      for (let k = p.length - 2; k >= 0; k--) walk.push(p[k]);
    }
  });
  return walk;
}
/** The feed's preview card plays itself: it draws the planned walk cell by cell, waiting for sparks and doors. */
function demoStep(st, game, dt) {
  if (st.over || st.t < INTRO + 0.4) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  st.botWait = 0.22;
  if (!st.plan) { st.plan = demoPlan(st); st.planAt = 0; }
  // A burnt tip cut the line back: carry on from where the walk last stood on the new tip.
  const h = head(st), was = st.planAt > 0 ? st.plan[st.planAt - 1] : st.L.start;
  if (was[0] !== h[0] || was[1] !== h[1]) {
    let j = st.planAt - 1;
    while (j >= 0 && (st.plan[j][0] !== h[0] || st.plan[j][1] !== h[1])) j--;
    st.planAt = j + 1;
  }
  const next = st.plan[st.planAt];
  if (!next) return;
  if (hurtAt(st.L, next[0], next[1], st.t) || hurtAt(st.L, next[0], next[1], st.t + 0.35)) { st.botWait = 0.08; return; }
  const before = st.line.length;
  stepToward(st, game, next[0], next[1]);
  if (st.line.length !== before) st.planAt++;
}

behaviour("Heart maze", {
  settings: { level: 0 },
  start(me, game) {
    const count = LEVELS.length;
    let levelNo = Math.max(1, Math.min(count, Math.floor(Number(this.level || game.get("level") || 1))));
    // The feed's preview draws one of the early mazes, a different one each time round.
    if (game.feed.mode === "preview") levelNo = Math.min(count, 2 + Math.floor(Math.random() * 3));
    const L = LEVELS[levelNo - 1];
    const st = this;
    st.plan = null; st.planAt = 0; st.botWait = 0;
    st.L = L; st.levelNo = levelNo; st.t0 = game.time; st.t = 0; st.over = false; st.drawing = false;
    st.line = [[L.start[0], L.start[1]]]; st.onLine = {}; st.onLine[K(L.start[0], L.start[1])] = true;
    st.segH = []; st.segV = []; st.gems = 0; st.gemTotal = L.gems.length; st.steps = 0;
    st.lives = 3; st.safeUntil = 0; st.lastBump = -9; st.lastStepSound = -9; st.lastTick = -1; st.lastHint = -9;
    st.gemAt = {}; st.keyAt = {}; st.keys = []; st.gates = []; st.doorActors = []; st.sparkActors = []; st.blockActors = [];
    game.set("level", levelNo); game.set("levelName", L.name); game.set("gems", 0); game.set("gemTotal", st.gemTotal);
    game.set("lives", 3); game.set("livesText", "♥♥♥"); game.set("timeLeft", L.time); game.set("won", false); game.set("canNext", false);
    // The camera shows the whole maze in the space between the HUD's rows and the level's name, in pixels:
    // the feed's band, two rows of chips above, one below.
    const scr = game.screen, W = scr && scr.width > 0 ? scr.width : 390, H = scr && scr.height > 0 ? scr.height : 844;
    const inFeed = !!game.feed.mode, top = (inFeed ? 64 : 0) + 88, foot = 44, room = Math.max(120, H - top - foot);
    const across = Math.max(L.cols * CELL + 1.3, (L.rows * CELL + 0.95) * W / room), px = W / across;
    game.fitWidth(across);
    const halfW = (L.cols * CELL + 0.75) / 2 * px, halfH = (L.rows * CELL + 0.75) / 2 * px;
    const lowest = Math.max(top + halfH, H - foot - halfH);
    let mid = Math.max(top + halfH, Math.min(lowest, H / 2 - OY * px)), left = 0;
    if (inFeed) {
      // The feed's Skip tab lies on the right edge (52 px wide, 60 px high, at 62 % of the height): the maze
      // steps aside where there is room, else up or down until nothing to collect is under the tab.
      left = Math.max(0, Math.min(W / 2 - halfW - 4, W / 2 + halfW - (W - 56)));
      const rows = L.gems.concat(L.keys.map((k) => k.at), [L.heart, L.start]).filter((c) => c[0] === L.cols - 1).map((c) => ((L.rows - 1) / 2 - c[1]) * CELL * px);
      const free = (m) => W / 2 + halfW - left <= W - 52 || !rows.some((y) => Math.abs(m - y - H * 0.62) < 30 + 0.35 * px);
      for (let d = 0; d < H / 2 && !free(mid); d += 4) {
        const m = [mid - d, mid + d].find((v) => v >= top + halfH && v <= lowest && free(v));
        if (m !== undefined) { mid = m; break; }
      }
    }
    if (game.camera) game.camera.setPosition(left / px, OY + (mid - H / 2) / px, 10);
    st.above = (mid - halfH - top) / px;   // the free space between the HUD's rows and the maze, in cells
    // The board, solid cells and walls.
    const board = game.find("Board");
    if (board) { board.setPosition(0, OY, -0.2); board.setScale(L.cols * CELL + 0.5, L.rows * CELL + 0.5, 1); }
    const frame = game.find("Board frame");
    if (frame) { frame.setPosition(0, OY, -0.25); frame.setScale(L.cols * CELL + 0.75, L.rows * CELL + 0.75, 1); }
    const solid = {};
    for (const s of L.solid) { solid[K(s[0], s[1])] = true; game.spawn("Solid", [X(L, s[0]), Y(L, s[1]), -0.1]); }
    for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
      if (solid[K(c, r)]) continue;
      game.spawn("Dot", [X(L, c), Y(L, r), -0.15]);
      // Walls on the right and below (and the outer frame on the left and top).
      const right = c === L.cols - 1 ? "#" : L.vb[r][c], below = r === L.rows - 1 ? "#" : L.hb[r][c];
      if (right === "#") game.spawn("Wall V", [X(L, c) + CELL / 2, Y(L, r), 0]);
      if (below === "#") game.spawn("Wall H", [X(L, c), Y(L, r) - CELL / 2, 0]);
      if (c === 0) game.spawn("Wall V", [X(L, c) - CELL / 2, Y(L, r), 0]);
      if (r === 0) game.spawn("Wall H", [X(L, c), Y(L, r) + CELL / 2, 0]);
      if (c > 0 && solid[K(c - 1, r)]) game.spawn("Wall V", [X(L, c) - CELL / 2, Y(L, r), 0]);
      if (r > 0 && solid[K(c, r - 1)]) game.spawn("Wall H", [X(L, c), Y(L, r) + CELL / 2, 0]);
      // One-way arrows sit on their border, pointing the way the line may go.
      const arrow = (ch, x, y) => {
        const rot = ch === "^" ? 0 : ch === "v" ? 180 : ch === ">" ? -90 : 90;
        const a = game.spawn("Arrow", [x, y, 0.1]); if (a) a.setRotation(0, 0, rot);
      };
      if (c < L.cols - 1 && "<>".includes(right)) arrow(right, X(L, c) + CELL / 2, Y(L, r));
      if (r < L.rows - 1 && "^v".includes(below)) arrow(below, X(L, c), Y(L, r) - CELL / 2);
      // Gates.
      const gate = (k, x, y, vertical) => {
        const g = game.spawn(vertical ? "Gate V" : "Gate H", [x, y, 0.05]);
        if (g) { g.setColor(KEY_COLORS[k]); st.gates.push({ a: g, key: k, open: false }); }
      };
      if (c < L.cols - 1 && "abc".includes(right)) gate(right, X(L, c) + CELL / 2, Y(L, r), true);
      if (r < L.rows - 1 && "abc".includes(below)) gate(below, X(L, c), Y(L, r) - CELL / 2, false);
    }
    L.doors.forEach((d, i) => {
      const a = d.v ? game.spawn("Door V", [X(L, d.c) + CELL / 2, Y(L, d.r), 0.05]) : game.spawn("Door H", [X(L, d.c), Y(L, d.r) - CELL / 2, 0.05]);
      st.doorActors.push({ a, i, open: null });
    });
    for (const g of L.gems) { const a = game.spawn("Gem", [X(L, g[0]), Y(L, g[1]), 0.1]); st.gemAt[K(g[0], g[1])] = { a, got: false }; }
    for (const k of L.keys) {
      const a = game.spawn("Key", [X(L, k.at[0]), Y(L, k.at[1]), 0.1]);
      if (a) a.setColor(KEY_COLORS[k.key]);
      st.keyAt[K(k.at[0], k.at[1])] = k.key; st.keys.push({ a, c: k.at[0], r: k.at[1], on: false });
    }
    st.heart = game.find("Heart");
    if (st.heart) st.heart.setPosition(X(L, L.heart[0]), Y(L, L.heart[1]), 0.15);
    const pad = game.find("Start pad");
    if (pad) pad.setPosition(X(L, L.start[0]), Y(L, L.start[1]), -0.05);
    for (const s of L.sparks) { const p = sparkAt(s, 0); st.sparkActors.push(game.spawn("Spark", [X(L, p[0]), Y(L, p[1]), 0.6])); }
    for (const b of L.blocks) {
      const p = sliderAt(b, 0);
      for (let i = 1; i < b.path.length; i++) {
        const a = b.path[i - 1], z = b.path[i];
        const groove = game.spawn("Groove", [(X(L, a[0]) + X(L, z[0])) / 2, (Y(L, a[1]) + Y(L, z[1])) / 2, -0.12]);
        if (groove) groove.setScale(Math.abs(z[0] - a[0]) * CELL + 0.4, Math.abs(z[1] - a[1]) * CELL + 0.4, 1);
      }
      st.blockActors.push(game.spawn("Slider", [X(L, p[0]), Y(L, p[1]), 0.3]));
    }
    st.pen = game.find("Pen");
    if (st.pen) { st.pen.setPosition(X(L, L.start[0]), Y(L, L.start[1]), 0.5); if (st.pen.clearTrail) st.pen.clearTrail(); }
    redrawLine(st, game);
    // Hooks for tests and the level designer: the rules of motion.
    st.core = {
      blockedWhy: (c, r, dc, dr, t) => blockedWhy(st, c, r, dc, dr, t),
      hurtAt: (c, r, t) => hurtAt(L, c, r, t),
      doorOpenAt: (c, r, dc, dr, t) => borderOf(L, c, r, dc, dr) !== "T" || doorOpen(L, doorIndex(L, c, r, dc, dr), t),
      sliderOn: (c, r, t) => L.blocks.some((b) => sliderCovers(b, t, c, r)),
      sparkAt, sliderAt,
    };
    // The level's name: above the maze where there is room, else over its middle, clear of the first hint.
    game.wait(0.3, () => game.popText(L.name, [0, st.above > 0.9 ? Y(L, 0) + 1.3 : OY - 0.6, 0.6], { color: "#C2185B", size: 0.7, life: 1.3, rise: 0.2 }));
    game.wait(INTRO, () => { if (!st.over) { game.sound("whoosh", 0.5); if (st.pen) game.tween(st.pen, { scale: 1.6 }, 0.15, { then: () => game.tween(st.pen, { scale: 1 }, 0.3, { ease: "back" }) }); } });
  },
  update(me, game, dt) {
    const st = this, L = st.L;
    st.t = game.time - st.t0;
    const t = st.t;
    // Things that move: sparks, sliders, doors.
    L.sparks.forEach((s, i) => { const a = st.sparkActors[i]; if (a) { const p = sparkAt(s, t); a.setPosition(X(L, p[0]), Y(L, p[1]), 0.6); } });
    L.blocks.forEach((b, i) => { const a = st.blockActors[i]; if (a) { const p = sliderAt(b, t); a.setPosition(X(L, p[0]), Y(L, p[1]), 0.3); } });
    for (const d of st.doorActors) {
      const open = doorOpen(L, d.i, t);
      const soon = !open && doorOpen(L, d.i, t + 0.35);
      if (open !== d.open) { d.open = open; if (d.a) { d.a.setOpacity(open ? 0.12 : 1); if (!open) d.a.flash("#FFFFFF", 0.1); } }
      if (soon && d.a) d.a.setOpacity(0.55 + 0.45 * Math.abs(Math.sin(t * 18)));
    }
    // The heart beats.
    if (st.heart && !st.over) { const b = 1 + 0.08 * Math.max(0, Math.sin(t * 7)); st.heart.setScale(b, b, 1); }
    // The pen (tip of the line) glides to its cell.
    const h = head(st);
    if (st.pen) {
      const p = st.pen.position, tx = X(L, h[0]), ty = Y(L, h[1]), k = Math.min(1, dt * 22);
      st.pen.setPosition(p[0] + (tx - p[0]) * k, p[1] + (ty - p[1]) * k, 0.5);
      if (t < st.safeUntil) st.pen.setOpacity(Math.sin(t * 30) > 0 ? 1 : 0.3); else if (st.pen.opacity !== 1) st.pen.setOpacity(1);
    }
    if (st.over || t < INTRO) return;
    // The clock.
    const left = Math.max(0, L.time - (t - INTRO));
    const shown = Math.ceil(left);
    if (shown !== game.get("timeLeft")) { game.set("timeLeft", shown); if (shown <= 5 && shown > 0) game.sound("click", 0.5); }
    if (left <= 0) { finish(st, game, false, "Out of time"); return; }
    // Sparks and sliders hurt the tip.
    if (t >= st.safeUntil) { const why = hurtAt(L, h[0], h[1], t); if (why) hurt(st, game, why); }
    if (game.feed.mode === "preview") { demoStep(st, game, dt); return; }
    // A nudge when nothing has been drawn for a while.
    if (st.line.length === 1 && !st.drawing && t - st.lastHint > 4) { st.lastHint = t; hint(st, game, "Drag from here"); }
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.over || st.t < INTRO || game.feed.mode === "preview") return;
      const cell = cellAt(st, p);
      if (!cell) return;
      const idx = st.line.findIndex((q) => q[0] === cell[0] && q[1] === cell[1]);
      if (idx >= 0) { retractTo(st, game, idx + 1); st.drawing = true; return; }
      const h = head(st);
      if (Math.abs(cell[0] - h[0]) + Math.abs(cell[1] - h[1]) <= 1) { st.drawing = true; stepToward(st, game, cell[0], cell[1]); return; }
      st.drawing = false;
      if (st.t - st.lastHint > 0.8) { st.lastHint = st.t; hint(st, game, "Start from the glow"); if (st.pen) st.pen.flash("#FFFFFF", 0.2); }
    },
    pointerMove(me, game, p) {
      const st = this;
      if (!st.drawing || st.over) return;
      const cell = cellAt(st, p);
      if (cell) stepToward(st, game, cell[0], cell[1]);
    },
    pointerUp() { this.drawing = false; },
  },
});
`.replace('__LEVELS__', JSON.stringify(MAZE_LEVELS));

// ---------- the project ----------

const C = { bg: '#2C0A36', board: '#4A1550', frame: '#FF7EB3', solid: '#330D3B', wall: '#FFB8D4', dot: '#6E2A75', line: '#FF3D8B', pen: '#FFFFFF', gold: '#FFC93C' };

/** Soft glow on the line, the heart and the sparks. */
export const MAZE_POST: PostSettings = { enabled: true, bloom: 0.55, bloomThreshold: 0.55, vignette: 0.45, saturation: 1.15, contrast: 1.05, brightness: 1.0, fringing: 0.04, sharpen: 0.1 };
const ORTHO = 8.2;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD1E8', dim: '#E7B6CF', panel: 'rgba(34,7,42,0.86)', gold: C.gold };

/** A flat see-through disc facing the camera (a cylinder turned to face +z), `d` across: a round glow. */
function glowDisc(name: string, pos: [number, number, number], d: number, color: string, opacity: number): SceneObject {
  const o = newObject('primitive', name, pos);
  o.scale = [d, 0.04, d];
  o.rotation = [90, 0, 0];
  o.render = { primitive: 'cylinder', material: { color, gloss: 0.2, unlit: true, opacity }, castShadows: false, receiveShadows: false };
  o.physics = { ...defaultPhysics('none', 'box'), lockZ: true, lockRotation: true };
  return o;
}

function template(o: SceneObject): SceneObject { o.visible = false; o.position = [40, 40, 0]; return o; }

export function heartMazeProject(): Project {
  const p = newProject('Heart Maze', '2d');
  p.example = 'heartmaze';
  p.settings.ui = { theme: 'candy', primary: '#FF4F8B', accent: '#FFD1E3', text: '#FFFFFF', panel: 'rgba(58,14,64,0.9)', radius: 18 };
  const heartArt = packArt('heart'), rubyArt = packArt('ruby'), lockArt = packArt('lock'), sparkArt = packArt('sparkle'), stoneArt = packArt('stone'), keyArt = packArt('key');
  p.assets = [heartArt, rubyArt, lockArt, sparkArt, stoneArt, keyArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('gems', 0), newVariable('gemTotal', 0), newVariable('lives', 3), newVariable('livesText', '♥♥♥'),
    newVariable('timeLeft', 30), newVariable('lineLength', 0),
  ];

  const script = newScript('Heart maze', 'developer', HEART_MAZE_SOURCE);
  script.steps = [
    'Build the level from the hidden templates: board, solid cells, walls, gems, keys and gates, doors, sparks and sliders, the heart.',
    'Press on the glowing start (or anywhere on your line) and drag: the line snaps cell to cell through open borders; dragging back rubs it out.',
    'One-way doors only let you through the way the arrow points; a gate opens while your line runs through the key of its colour; doors open and close on a timer.',
    'A spark or a slider touching the tip of the line costs a heart and three cells of line. Three hearts per level.',
    'Reach the heart before the clock runs out: one star, one more for every gem, one more under the par time. The best is saved per level.',
  ];
  script.settings = [{ key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: MAZE_LEVELS.length, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best time, lock.', 'Tap an open tile to play it; a locked one shakes its head.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: MAZE_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Maze HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '{livesText}', anchor: 'top', align: 'left', size: 'normal', color: '#FF5C8A' }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '◆ {gems}/{gemTotal}', anchor: 'top', align: 'center', size: 'small', color: '#FFD1E8' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{levelName}', anchor: 'bottom', align: 'center', size: 'small', color: '#E7B6CF' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#FFD1E8' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Heart Maze', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'HEART MAZE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Draw one line to the heart', anchor: 'top', color: '#FFD1E8' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: C.gold }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, MAZE_POST);
  play.about = 'One maze per level, built by the Heart maze script from the hidden templates below. Cells are 1 m; the maze is centred a little below the middle of the screen.';
  play.hud = [hud.id];
  const maze = newObject('group', 'Maze', [0, 0, 0]);
  maze.about = 'Runs the level: the Heart maze script.';
  maze.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  const board = quad('Board', [0, 0, -0.2], 1, 1, C.board, { about: 'The maze floor; the script sizes it to the level.' });
  const frame = quad('Board frame', [0, 0, -0.25], 1, 1, C.frame, { about: 'A pink rim around the board.' });
  const pen = newObject('group', 'Pen', [0, 0, 0.5]);
  pen.about = 'The tip of your line: it glides to the last cell. The Trail built-in leaves a soft glow behind it.';
  pen.behaviours = [newBehaviour('builtin', 'trail', 'Trail', { width: 0.22, seconds: 0.35, color: '#FF8FC0', glow: 1.6, taper: true, additive: true })];
  const penGlow = quad('Pen glow', [0, 0, 0], 0.62, 0.62, '#FF7EB3', { rot: 45, parent: pen.id });
  const penCore = quad('Pen core', [0, 0, 0.01], 0.34, 0.34, C.pen, { rot: 45, parent: pen.id });
  const heart = quad('Heart', [0, 0, 0.15], 0.82, 0.71, '#FFFFFF', { asset: heartArt.id, about: 'The goal: the line has to reach it.' });
  const heartGlow = glowDisc('Heart glow', [0, 0, -0.02], 0.98, '#FF3D8B', 0.45);
  heartGlow.parent = heart.id;
  const startPad = glowDisc('Start pad', [0, 0, -0.05], 0.9, '#FF7EB3', 0.6);
  startPad.about = 'Where the line starts.';
  const T = 0.16;
  const templates = [
    template(quad('Wall H', [0, 0, 0], 1 + T, T, C.wall, { batch: true, about: 'Template: a wall along the top or bottom of a cell.' })),
    template(quad('Wall V', [0, 0, 0], T, 1 + T, C.wall, { batch: true, about: 'Template: a wall along the side of a cell.' })),
    template(quad('Solid', [0, 0, 0], 1.0, 1.0, C.solid, { batch: true, about: 'Template: a cell no corridor reaches.' })),
    template(quad('Dot', [0, 0, 0], 0.1, 0.1, C.dot, { rot: 45, batch: true, about: 'Template: the faint dot in the middle of an open cell.' })),
    template(quad('Line H', [0, 0, 0], 1.0 + 0.3, 0.3, C.line, { batch: true, about: 'Template: a piece of the drawn line, left to right.' })),
    template(quad('Line V', [0, 0, 0], 0.3, 1.0 + 0.3, C.line, { batch: true, about: 'Template: a piece of the drawn line, up and down.' })),
    template(quad('Gem', [0, 0, 0], 0.5, 0.43, '#FFFFFF', { asset: rubyArt.id, about: 'Template: a gem to collect.' })),
    template(quad('Gate H', [0, 0, 0], 1 + T, T * 1.6, '#4FD1FF', { about: 'Template: a gate across a passage (top or bottom).' })),
    template(quad('Gate V', [0, 0, 0], T * 1.6, 1 + T, '#4FD1FF', { about: 'Template: a gate across a passage (side).' })),
    template(quad('Door H', [0, 0, 0], 1 + T, T * 1.4, '#FF9F43', { about: 'Template: a door that opens and closes on a timer (top or bottom).' })),
    template(quad('Door V', [0, 0, 0], T * 1.4, 1 + T, '#FF9F43', { about: 'Template: a door that opens and closes on a timer (side).' })),
    template(quad('Groove', [0, 0, 0], 1, 1, '#2A0A31', { about: 'Template: the track a slider runs in.' })),
    template(quad('Slider', [0, 0, 0], 0.86, 0.86, '#D9C9E6', { asset: stoneArt.id, about: 'Template: a stone slider; it crushes the tip of the line.' })),
  ];
  // A key: a pad in the gate's colour (the script tints it) with the key picture on top.
  const keyPad = template(quad('Key', [0, 0, 0], 0.56, 0.56, '#4FD1FF', { rot: 45, about: 'Template: a key; the script tints its pad with the colour of the gate it opens.' }));
  templates.push(keyPad, quad('Key icon', [0, 0, 0.02], 0.4, 0.43, '#FFFFFF', { asset: keyArt.id, parent: keyPad.id }));
  templates[templates.length - 1].rotation = [0, 0, -45];
  const arrow = template(words('Arrow', '▲', [0, 0, 0], 0.42, '#FFE58A'));
  arrow.about = 'Template: a one-way arrow, turned to point the way the line may go.';
  const spark = template(quad('Spark', [0, 0, 0], 0.62, 0.68, '#FFB03A', { asset: sparkArt.id, about: 'Template: a spark that flies over the walls and burns the tip of the line.' }));
  spark.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 300, axis: 'z' })];
  templates.push(arrow, spark);
  play.objects.push(frame, board, startPad, heart, heartGlow, pen, penGlow, penCore, ...templates, maze);
  play.rules = [
    saveProgressRule(),
    rule('Last seconds', 'level', [when('varCompare', { name: 'timeLeft', op: 'lte', value: 5 }), when('varCompare', { name: 'timeLeft', op: 'gt', value: 0 })], [act('popText', { text: 'Hurry!', at: 'Heart', color: '#C2185B', size: 0.6 }), act('postPulse', { vignette: 0.4, seconds: 0.6 })], 'Five seconds left: a little warning.'),
  ];

  // ---- levels ----
  const picks = MAZE_LEVELS.map((_, i) => String(i + 1));
  const tiles = levelTiles(picks, {
    w: 1.95, h: 1.95, gap: 0.32, cols: 3, center: [0, -0.6], edge: '#FFB8D4', label: '#FFFFFF', stars: '#FFE27A', info: '#FFE3EF',
    labelSize: 0.75, starsSize: 0.38, infoSize: 0.26, labelY: 0.2, starsY: -0.42, infoY: -0.72,
  }, lockArt.id);
  const levelDecor = [quad('Levels heart', [0, 5.55, -0.5], 1.6, 1.38, '#FFFFFF', { asset: heartArt.id, ignoreTaps: true })];
  levelDecor[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 0.8 })];
  const levels = levelsScene(C.bg, ORTHO, MAZE_POST, tiles, picker, { count: MAZE_LEVELS.length, playScene: 'Play', tileColor: '#C2306E', doneColor: '#E04F8B', lockedColor: '#4A2A52', perfectColor: '#F0A01E' }, levelsHudScreen.id, levelDecor);

  // ---- menu: a pen draws a looping heart-ish figure eight around a big heart ----
  const menu = flatScene('Menu', C.bg, ORTHO, MAZE_POST);
  menu.about = 'The title: a big beating heart, gems drifting and a pen drawing loops.';
  menu.hud = [menuScreen.id];
  const bigHeart = quad('Big heart', [0, 0.6, 0], 3.6, 3.12, '#FFFFFF', { asset: heartArt.id });
  bigHeart.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.2, speed: 0.9 })];
  const glow = quad('Big heart glow', [0, 0.6, -0.1], 4.2, 4.2, '#5A1460', { rot: 45 });
  glow.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 20, axis: 'z' })];
  const loopPen = newObject('group', 'Drawing pen', [0, 0.6, 0.4]);
  loopPen.behaviours = [
    newBehaviour('builtin', 'pathMove', 'Path move', { shape: 'figure8', width: 6, height: 3.2, speed: 0.22, plane: 'xy', face: false }),
    newBehaviour('builtin', 'trail', 'Trail', { width: 0.24, seconds: 1.6, color: '#FF3D8B', glow: 2, taper: true, additive: true }),
  ];
  const loopCore = quad('Drawing pen core', [0, 0, 0], 0.3, 0.3, '#FFFFFF', { rot: 45, parent: loopPen.id });
  const floaters: SceneObject[] = [];
  for (let i = 0; i < 6; i++) {
    const g = quad(`Floating gem ${i + 1}`, [((i * 37) % 7) - 3.2, -4.6 + ((i * 53) % 5) * 0.5, -0.2], 0.55, 0.47, '#FFFFFF', { asset: rubyArt.id });
    g.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: 0.6 + i * 0.1 }), newBehaviour('builtin', 'spin', 'Spin', { speed: i % 2 ? 30 : -30, axis: 'z' })];
    floaters.push(g);
  }
  const picker2 = newObject('group', 'Star counter', [0, 0, 0]);
  picker2.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  picker2.behaviours = [newBehaviour('script', picker.id, picker.name, { count: MAZE_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(glow, bigHeart, loopPen, loopCore, ...floaters, picker2);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
