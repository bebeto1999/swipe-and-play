/**
 * Block Drop: the 8×8 block puzzle in portrait. Three pieces wait in the tray; drag one onto the
 * board (it floats above your finger and a ghost shows where it lands, with the lines it would
 * finish lit up). Full rows and columns clear; clearing several at once scores more, and clearing
 * on placement after placement builds a streak that multiplies the points. A fresh set of three
 * arrives when the tray is empty. The game ends when no piece in the tray fits anywhere. Endless:
 * the pieces get bigger and wilder as the score climbs. Best score saved; a medal on game over.
 *
 * Built like the other examples: hidden templates (an empty cell and a block, both the bevelled
 * tile tinted by the script) spawned and moved by one developer script ("Block drop"); HUD, pause
 * and game over are screens; saving the best score is a rule.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, words, type ScreenColors } from '../arcadekit';
import { RNG_JS, blockTileArt, endlessPause, endlessResults, saveBestRule, titleScreen } from './kit';

export const N = 8;
/** Cell pitch, the board's centre height, the tray height and slots, and how far above the finger a dragged piece floats. */
export const CELL = 0.84;
export const BOARD_Y = 1.2;
export const TRAY_Y = -4.75;
export const TRAY_X = [-2.45, 0, 2.45];
export const TRAY_SCALE = 0.5;
export const LIFT = 1.9;

/** Every piece, as [column, row] blocks (row 0 on top), with how early it may appear (score it unlocks at, weight). */
export const PIECES: Array<{ cells: Array<[number, number]>; from: number; w: number }> = [
  { cells: [[0, 0]], from: 0, w: 3 },
  { cells: [[0, 0], [1, 0]], from: 0, w: 4 }, { cells: [[0, 0], [0, 1]], from: 0, w: 4 },
  { cells: [[0, 0], [1, 0], [2, 0]], from: 0, w: 4 }, { cells: [[0, 0], [0, 1], [0, 2]], from: 0, w: 4 },
  { cells: [[0, 0], [1, 0], [0, 1], [1, 1]], from: 0, w: 4 },
  { cells: [[0, 0], [0, 1], [1, 1]], from: 0, w: 3 }, { cells: [[1, 0], [0, 1], [1, 1]], from: 0, w: 3 },
  { cells: [[0, 0], [1, 0], [0, 1]], from: 0, w: 3 }, { cells: [[0, 0], [1, 0], [1, 1]], from: 0, w: 3 },
  { cells: [[0, 0], [1, 0], [2, 0], [3, 0]], from: 60, w: 3 }, { cells: [[0, 0], [0, 1], [0, 2], [0, 3]], from: 60, w: 3 },
  { cells: [[0, 0], [1, 0], [2, 0], [1, 1]], from: 60, w: 2 }, { cells: [[1, 0], [0, 1], [1, 1], [2, 1]], from: 60, w: 2 },
  { cells: [[0, 0], [0, 1], [1, 1], [0, 2]], from: 60, w: 2 }, { cells: [[1, 0], [0, 1], [1, 1], [1, 2]], from: 60, w: 2 },
  { cells: [[0, 0], [0, 1], [0, 2], [1, 2]], from: 120, w: 2 }, { cells: [[1, 0], [1, 1], [1, 2], [0, 2]], from: 120, w: 2 },
  { cells: [[0, 0], [1, 0], [0, 1], [0, 2]], from: 120, w: 2 }, { cells: [[0, 0], [1, 0], [1, 1], [1, 2]], from: 120, w: 2 },
  { cells: [[0, 0], [1, 0], [1, 1], [2, 1]], from: 200, w: 2 }, { cells: [[1, 0], [2, 0], [0, 1], [1, 1]], from: 200, w: 2 },
  { cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], from: 250, w: 2 }, { cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]], from: 250, w: 2 },
  { cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], from: 400, w: 2 }, { cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], from: 400, w: 2 },
  { cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], from: 500, w: 1 }, { cells: [[2, 0], [2, 1], [0, 2], [1, 2], [2, 2]], from: 500, w: 1 },
  { cells: [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]], from: 500, w: 1 }, { cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], from: 500, w: 1 },
  { cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]], from: 700, w: 1 },
];

/** Points for clearing 1, 2, 3... lines with one piece (before the streak multiplier). */
export const LINE_POINTS = [0, 10, 30, 60, 100, 150, 210, 280, 360];
/** A streak survives this many placements in a row that clear nothing. */
export const STREAK_GRACE = 3;
/** Medal thresholds for the game-over card. */
export const MEDALS = { bronze: 400, silver: 1200, gold: 2500 };

export const BLOCK_DROP_SOURCE = `// Block drop: drag pieces from the tray onto the 8×8 board; full rows and columns clear. The grid
// is rows of cells (row 0 on top), each null or { a: block actor, color }.
const N = ${N}, CELL = ${CELL}, BY = ${BOARD_Y}, TRAY_Y = ${TRAY_Y}, TRAY_X = ${JSON.stringify(TRAY_X)}, TRAY_SCALE = ${TRAY_SCALE}, LIFT = ${LIFT};
const PIECES = ${JSON.stringify(PIECES)};
const LINE_POINTS = ${JSON.stringify(LINE_POINTS)};
const GRACE = ${STREAK_GRACE};
const MEDALS = ${JSON.stringify(MEDALS)};
const COLORS = ["#FF5D73", "#FFA53D", "#FFD93D", "#4CD97B", "#3DC7FF", "#5B7CFF", "#B36BFF"];
const EMPTY = "#303C84", DIM = "#555A78";
${RNG_JS}
function X(c) { return (c - (N - 1) / 2) * CELL; }
function Y(r) { return BY + ((N - 1) / 2 - r) * CELL; }
function rgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function mix(a, b, t) { const x = rgb(a), y = rgb(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); }
function sizeOf(cells) { let w = 0, h = 0; for (const [x, y] of cells) { w = Math.max(w, x + 1); h = Math.max(h, y + 1); } return [w, h]; }

// ---------- the rules (pure: grids of true/false or cells) ----------

function fits(grid, cells, c0, r0) {
  for (const [x, y] of cells) { const c = c0 + x, r = r0 + y; if (c < 0 || r < 0 || c >= N || r >= N || grid[r][c]) return false; }
  return true;
}
function anyFit(grid, cells) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (fits(grid, cells, c, r)) return true; return false; }
/** Rows and columns that would be full with the piece at (c0, r0). */
function linesWith(grid, cells, c0, r0) {
  const filled = (c, r) => !!grid[r][c] || cells.some(([x, y]) => c0 + x === c && r0 + y === r);
  const rows = [], cols = [];
  for (let r = 0; r < N; r++) { let full = true; for (let c = 0; c < N; c++) if (!filled(c, r)) { full = false; break; } if (full) rows.push(r); }
  for (let c = 0; c < N; c++) { let full = true; for (let r = 0; r < N; r++) if (!filled(c, r)) { full = false; break; } if (full) cols.push(c); }
  return { rows, cols };
}
function linePoints(lines, streak) { return (LINE_POINTS[Math.min(lines, LINE_POINTS.length - 1)] || 0) * Math.max(1, streak); }

// ---------- the tray ----------

function pickPiece(st) {
  const score = st.score;
  const pool = PIECES.filter((p) => p.from <= score);
  // Bigger pieces come more often as the score climbs.
  const bias = Math.min(1, score / 1500);
  let total = 0;
  const weights = pool.map((p) => { const w = p.w * (1 + bias * (p.cells.length - 2) * 0.5); total += w; return w; });
  let u = st.rng() * total;
  for (let i = 0; i < pool.length; i++) { u -= weights[i]; if (u <= 0) return pool[i].cells; }
  return pool[pool.length - 1].cells;
}

function trayPoint(piece, i, scale) {
  const [x, y] = piece.cells[i];
  return [TRAY_X[piece.slot] + (x - (piece.w - 1) / 2) * CELL * scale, TRAY_Y - (y - (piece.h - 1) / 2) * CELL * scale, 0.2];
}

function toTray(st, game, piece, fresh) {
  piece.blocks.forEach((b, i) => {
    const p = trayPoint(piece, i, TRAY_SCALE);
    if (fresh) {
      b.setPosition(p[0] + 4, p[1], p[2]); b.setScale(0.01, 0.01, 1);
      game.wait(i * 0.025 + piece.slot * 0.08, () => game.tween(b, { position: p, scale: [TRAY_SCALE, TRAY_SCALE, 1] }, 0.35, { ease: "back" }));
    } else game.tween(b, { position: p, scale: [TRAY_SCALE, TRAY_SCALE, 1] }, 0.2, { ease: "out" });
  });
}

function deal(st, game) {
  const grid = st.grid;
  for (let s = 0; s < 3; s++) {
    let cells = pickPiece(st);
    // Fair deal: the first piece always fits somewhere.
    for (let tries = 0; s === 0 && tries < 40 && !anyFit(grid, cells); tries++) cells = pickPiece(st);
    const [w, h] = sizeOf(cells);
    const color = COLORS[Math.floor(st.rng() * COLORS.length)];
    const blocks = cells.map(() => { const b = game.spawn("Block", [0, TRAY_Y, 0.2]); if (b) b.setColor(color); return b; });
    st.tray[s] = { slot: s, cells, color, blocks, w, h, dim: false };
    toTray(st, game, st.tray[s], true);
  }
  game.sound("pop", 0.45);
  checkOver(st, game);
}

function dim(piece, on) {
  if (piece.dim === on) return;
  piece.dim = on;
  for (const b of piece.blocks) if (b) { b.setColor(on ? DIM : piece.color); b.setOpacity(on ? 0.6 : 1); }
}

// ---------- the ghost ----------

function paintCell(st, c, r, color) { const a = st.cells[r][c]; if (a) a.setColor(color); }

function setGhost(st, piece, target) {
  const key = target ? target.join(",") + piece.slot : "";
  if (key === st.ghostKey) return;
  for (const [c, r] of st.ghost) paintCell(st, c, r, EMPTY);
  for (const b of st.glowing) if (b.a) b.a.setColor(b.color);
  st.ghost = []; st.glowing = []; st.ghostKey = key;
  if (!target) return;
  for (const [x, y] of piece.cells) { const c = target[0] + x, r = target[1] + y; st.ghost.push([c, r]); paintCell(st, c, r, mix(piece.color, EMPTY, 0.55)); }
  // Lines this drop would finish light up in the piece's colour.
  const { rows, cols } = linesWith(st.grid, piece.cells, target[0], target[1]);
  const lit = mix(piece.color, "#FFFFFF", 0.35);
  for (const r of rows) for (let c = 0; c < N; c++) { const g = st.grid[r][c]; if (g && !st.glowing.includes(g)) { st.glowing.push(g); g.a.setColor(lit); } }
  for (const c of cols) for (let r = 0; r < N; r++) { const g = st.grid[r][c]; if (g && !st.glowing.includes(g)) { st.glowing.push(g); g.a.setColor(lit); } }
}

// ---------- dragging ----------

/** Where the piece's top-left block lands when the finger is at (fx, fy). */
function targetFor(piece, fx, fy) {
  const cx = fx, cy = fy + LIFT;
  const left = cx - (piece.w - 1) / 2 * CELL, top = cy + (piece.h - 1) / 2 * CELL;
  return [Math.round(left / CELL + (N - 1) / 2), Math.round((N - 1) / 2 - (top - BY) / CELL)];
}
/** The finger point that drops a piece with its top-left block on (c0, r0) (for the bot and tests). */
function fingerFor(piece, c0, r0) {
  const left = X(c0), top = Y(r0);
  return [left + (piece.w - 1) / 2 * CELL, top - (piece.h - 1) / 2 * CELL - LIFT, 0];
}

function follow(st, game, w) {
  const piece = st.drag;
  const cx = w[0], cy = w[1] + LIFT;
  piece.blocks.forEach((b, i) => {
    const [x, y] = piece.cells[i];
    if (b) { b.setPosition(cx + (x - (piece.w - 1) / 2) * CELL, cy - (y - (piece.h - 1) / 2) * CELL, 0.6); b.setScale(1.02, 1.02, 1); }
  });
  const t = targetFor(piece, w[0], w[1]);
  st.target = fits(st.grid, piece.cells, t[0], t[1]) ? t : null;
  setGhost(st, piece, st.target);
}

// ---------- in a game feed ----------

/** A feed's vertical swipe belongs to the feed, so there a piece is tapped, then the board where it goes. */
function pick(st, game, piece) {
  st.drag = piece; st.target = null;
  setGhost(st, null, null);
  const k = TRAY_SCALE * 1.25;
  piece.blocks.forEach((b, i) => { const p = trayPoint(piece, i, k); if (b) { b.setPosition(p[0], p[1] + 0.3, 0.6); b.setScale(k, k, 1); } });
  game.sound("select", 0.4);
}
function unpick(st, game) {
  const piece = st.drag;
  st.drag = null; st.target = null;
  setGhost(st, null, null);
  if (piece) toTray(st, game, piece, false);
}
function trayPieceAt(st, w) {
  for (const piece of st.tray) if (piece && !piece.dim && Math.abs(w[0] - TRAY_X[piece.slot]) < 1.22 && Math.abs(w[1] - TRAY_Y) < 1.5) return piece;
  return null;
}
/** A tap with a piece picked: another piece in the tray swaps it; on the board it lands centred there (or one cell off). */
function tapAt(st, game, w) {
  const other = trayPieceAt(st, w);
  if (other) { const was = st.drag; unpick(st, game); if (other !== was) pick(st, game, other); else game.sound("click", 0.3); return; }
  const piece = st.drag, t0 = targetFor(piece, w[0], w[1] - LIFT);
  for (const [dc, dr] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    if (fits(st.grid, piece.cells, t0[0] + dc, t0[1] + dr)) { st.target = [t0[0] + dc, t0[1] + dr]; drop(st, game); return; }
  }
  game.sound("click", 0.3);
}

/** The feed's preview card plays itself: the placement that clears the most lines, else one that hugs walls and blocks. */
function bestMove(st) {
  let best = null;
  for (const piece of st.tray) {
    if (!piece || piece.dim) continue;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!fits(st.grid, piece.cells, c, r)) continue;
      const { rows, cols } = linesWith(st.grid, piece.cells, c, r);
      let touch = 0;
      for (const [x, y] of piece.cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + x + dx, rr = r + y + dy;
        if (cc < 0 || rr < 0 || cc >= N || rr >= N || st.grid[rr][cc]) touch++;
      }
      const score = (rows.length + cols.length) * 100 + touch - piece.cells.length * 0.5 + Math.random() * 0.8;
      if (!best || score > best.score) best = { piece, c, r, score };
    }
  }
  return best;
}
function demoStep(st, game, dt) {
  if (st.over) return;
  const b = st.bot;
  if (!b) {
    st.botWait = (st.botWait || 0) - dt;
    if (st.botWait > 0 || st.drag) return;
    const m = bestMove(st);
    if (!m) return;
    const from = [TRAY_X[m.piece.slot], TRAY_Y, 0];
    st.bot = { from, to: fingerFor(m.piece, m.c, m.r), t: 0 };
    st.drag = m.piece;
    game.sound("select", 0.4);
    follow(st, game, from);
    return;
  }
  b.t = Math.min(1, b.t + dt / 0.45);
  const e = b.t * b.t * (3 - 2 * b.t);
  follow(st, game, [b.from[0] + (b.to[0] - b.from[0]) * e, b.from[1] + (b.to[1] - b.from[1]) * e, 0]);
  if (b.t >= 1) { st.bot = null; drop(st, game); st.botWait = 0.35 + Math.random() * 0.35; }
}

function drop(st, game) {
  const piece = st.drag;
  st.drag = null;
  const target = st.target;
  st.target = null;
  setGhost(st, null, null);
  if (!target) { toTray(st, game, piece, false); game.sound("click", 0.3); return false; }
  place(st, game, piece, target);
  return true;
}

function place(st, game, piece, target) {
  const { rows, cols } = linesWith(st.grid, piece.cells, target[0], target[1]);
  piece.blocks.forEach((b, i) => {
    const [x, y] = piece.cells[i];
    const c = target[0] + x, r = target[1] + y;
    st.grid[r][c] = { a: b, color: piece.color };
    const p = [X(c), Y(r), 0.2];
    if (b) game.tween(b, { position: p, scale: [1.12, 1.12, 1] }, 0.07, { ease: "in", then: () => game.tween(b, { scale: [1, 1, 1] }, 0.18, { ease: "back" }) });
  });
  st.tray[piece.slot] = null;
  st.placed++;
  st.score += piece.cells.length;
  game.sound("place", 0.7);
  game.vibrate(10);
  clearLines(st, game, rows, cols, target, piece);
  game.set("score", st.score);
  if (st.score > Number(game.get("bestScore") || 0)) { game.set("bestScore", st.score); st.newBest = true; }
  if (st.tray.every((t) => !t)) game.wait(0.3, () => { if (!st.over) deal(st, game); });
  else checkOver(st, game);
}

function clearLines(st, game, rows, cols, target, piece) {
  const lines = rows.length + cols.length;
  if (!lines) {
    st.dry++;
    if (st.dry >= GRACE && st.streak) { st.streak = 0; game.set("streak", 0); }
    return;
  }
  st.dry = 0;
  st.streak++;
  st.lines += lines;
  st.bestStreak = Math.max(st.bestStreak, st.streak);
  game.set("streak", st.streak); game.set("lines", st.lines);
  const doomed = new Map();
  for (const r of rows) for (let c = 0; c < N; c++) doomed.set(r * N + c, [c, r]);
  for (const c of cols) for (let r = 0; r < N; r++) doomed.set(r * N + c, [c, r]);
  let i = 0, sx = 0, sy = 0;
  for (const [c, r] of doomed.values()) {
    const cell = st.grid[r][c];
    st.grid[r][c] = null;
    sx += X(c); sy += Y(r);
    if (!cell) continue;
    const a = cell.a, col = cell.color, p = [X(c), Y(r), 0.3];
    game.wait(0.08 + i++ * 0.018, () => {
      if (a) { a.setColor("#FFFFFF"); game.tween(a, { scale: [1.25, 1.25, 1] }, 0.08, { then: () => game.tween(a, { scale: [0.01, 0.01, 1] }, 0.16, { ease: "in", then: () => a.destroy() }) }); }
      game.burst(p, { color: col, color2: "#FFFFFF", count: 6, speed: 3, size: 0.12, shape: "square", gravity: 6, life: 0.6 });
      paintCell(st, c, r, mix(col, EMPTY, 0.4));
      game.wait(0.3, () => paintCell(st, c, r, EMPTY));
    });
  }
  const pts = linePoints(lines, st.streak);
  st.score += pts;
  const n = doomed.size, at = [sx / n, sy / n, 0.8];
  game.popText("+" + pts, at, { color: "#FFFFFF", size: 0.75 });
  if (st.streak > 1) game.popText("Streak ×" + st.streak, [at[0], at[1] + 0.8, 0.8], { color: "#FFD93D", size: 0.6 });
  if (lines >= 2) game.popText(lines >= 4 ? "Unbelievable!" : lines === 3 ? "Amazing!" : "Great!", [0, BY + N * CELL / 2 + 0.2, 0.8], { color: "#FF8BD0", size: 0.8, life: 1.2 });
  game.shake(Math.min(0.5, 0.1 + 0.08 * lines + 0.03 * st.streak), 0.25);
  game.postPulse({ bloom: 0.6 + 0.3 * lines, fringing: 0.15 * lines }, 0.45);
  if (lines >= 3) game.flash("#FFFFFF", 0.2);
  game.sound(lines >= 2 || st.streak > 1 ? "combo" : "clear", 0.85);
  game.vibrate(lines >= 2 ? 50 : 25);
  if (st.grid.every((row) => row.every((x) => !x))) {
    st.score += 300;
    game.wait(0.5, () => {
      game.popText("Board clear! +300", [0, BY, 0.8], { color: "#4CD97B", size: 0.8, life: 1.4 });
      game.flash("#4CD97B", 0.3); game.sound("cheer", 0.7);
      for (let k = 0; k < 5; k++) game.wait(k * 0.1, () => game.burst([game.random(-3, 3), BY + game.random(-3, 3), 0.8], { color: COLORS[k % COLORS.length], color2: "#FFFFFF", count: 24, speed: 5, shape: "star" }));
    });
  }
}

function checkOver(st, game) {
  const left = st.tray.filter(Boolean);
  if (!left.length || st.over) return;
  let any = false;
  for (const piece of left) { const ok = anyFit(st.grid, piece.cells); dim(piece, !ok); if (ok) any = true; }
  if (any) return;
  st.over = true;
  const score = st.score;
  game.set("newBest", !!st.newBest);
  game.set("resultTitle", "No room left");
  game.set("resultMedal", score >= MEDALS.gold ? "🥇 Gold medal" : score >= MEDALS.silver ? "🥈 Silver medal" : score >= MEDALS.bronze ? "🥉 Bronze medal" : "Score " + MEDALS.bronze + " for a medal");
  game.set("resultLine", st.lines + " lines · best streak ×" + st.bestStreak);
  game.sound("over", 0.8);
  game.shake(0.3, 0.4);
  game.popText("No room!", [0, BY, 0.8], { color: "#FF5D73", size: 0.9, life: 1.5 });
  if (game.setPost) game.setPost({ saturation: 0.35 });
  let k = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const g = st.grid[r][c]; if (g && g.a) { const a = g.a; game.wait(k++ * 0.01, () => a.setColor(DIM)); } }
  game.wait(1.8, () => game.showScreen("Results"));
}

// The camera. In a feed the score stands 64 px lower and the feed's own Skip tab (52 by 60 px) sits on the right edge
// with its middle at 62% of the height: the board goes under the score, and its cells stay clear of the tab.
function frame(game) {
  const s = game.screen, w = s && s.width > 0 ? s.width : 390, h = s && s.height > 0 ? s.height : 844;
  if (!game.feed.mode) { game.fitWidth(Math.max(7.6, 16.4 * w / h)); return; }
  const half = N * CELL / 2, top = BY + half + 0.17, bottom = TRAY_Y - 1.45, over = 112, under = 38, tab = h * 0.62 - 30;
  const beside = (w / 2 - 52) / half, above = (tab - over) / (2 * half + 0.17);
  const px = Math.max(8, Math.min(w / 7.4, (h - over - under) / (top - bottom), Math.max(beside, above)));
  let y = (h - over - under - (top - bottom) * px) * 0.25;
  if (px > beside) y = Math.max(0, Math.min(y, tab - over - (2 * half + 0.17) * px));
  game.fitWidth(w / px);
  if (game.camera) game.camera.setPosition(0, top + (over + y - h / 2) / px, 10);
}

behaviour("Block drop", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rng = makeRng(st.seed);
    st.grid = []; st.cells = [];
    for (let r = 0; r < N; r++) {
      st.grid.push(new Array(N).fill(null));
      st.cells.push([]);
      for (let c = 0; c < N; c++) {
        const a = game.spawn("Cell", [X(c), Y(r), 0]);
        if (a) { a.setColor(EMPTY); a.setScale(0.01, 0.01, 1); game.wait((r + c) * 0.02, () => game.tween(a, { scale: [1, 1, 1] }, 0.3, { ease: "back" })); }
        st.cells[r].push(a);
      }
    }
    st.tray = [null, null, null];
    st.ghost = []; st.glowing = []; st.ghostKey = "";
    st.drag = null; st.target = null; st.over = false;
    st.score = 0; st.streak = 0; st.bestStreak = 0; st.dry = 0; st.lines = 0; st.placed = 0; st.newBest = false;
    game.set("score", 0); game.set("streak", 0); game.set("lines", 0); game.set("newBest", false);
    frame(game);
    game.wait(0.5, () => deal(st, game));
    // In a game feed the drag up is the feed's swipe: there a piece is tapped, then where it goes.
    st.bot = null; st.botWait = 0.4; st.press = null;
    if (game.feed.mode === "play") game.set("tip", "Tap a piece, then tap where it goes");
    // Hooks for the tests and the bot.
    st.core = { fits, anyFit, linesWith, linePoints, fingerFor, targetFor, trayPoint: (piece, i) => trayPoint(piece, i, TRAY_SCALE) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.streak > st.bestStreak) st.bestStreak = st.streak;
    if (game.feed.mode === "preview") demoStep(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (game.feed.mode === "preview") return;
      if (!p || !p.world || st.over) return;
      // In a feed a piece can wait, picked: this touch says where it goes (or drags it there).
      if (st.drag && game.feed.mode) { st.press = { w: p.world, moved: false, picked: false }; return; }
      if (st.drag) return;
      for (const piece of st.tray) {
        if (!piece || piece.dim) continue;
        if (Math.abs(p.world[0] - TRAY_X[piece.slot]) < 1.22 && Math.abs(p.world[1] - TRAY_Y) < 1.5) {
          st.drag = piece;
          st.press = { w: p.world, moved: false, picked: true };
          game.sound("select", 0.4);
          follow(st, game, p.world);
          return;
        }
      }
    },
    pointerMove(me, game, p) {
      if (game.feed.mode === "preview") return;
      if (this.drag && p && p.world) { if (this.press) this.press.moved = true; follow(this, game, p.world); }
    },
    pointerUp(me, game, p) {
      const st = this;
      if (game.feed.mode === "preview" || !st.drag) return;
      const press = st.press;
      st.press = null;
      if (game.feed.mode) {
        // A release the feed took (a vertical swipe to the next game): the piece goes back to the tray.
        if (p && p.cancelled) { unpick(st, game); return; }
        if (press && !press.moved) {
          if (press.picked) pick(st, game, st.drag);
          else tapAt(st, game, press.w);
          return;
        }
      }
      if (p && p.world) follow(st, game, p.world);
      drop(st, game);
    },
  },
});
`;

// ---------- the project ----------

const C = { bg: '#12183A', frame: '#3B4AA8', board: '#18205A', gold: '#FFD93D' };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#8FD8FF', dim: '#B9C2F0', panel: 'rgba(14,18,48,0.9)', gold: C.gold };
export const BLOCK_DROP_POST: PostSettings = { enabled: true, bloom: 0.45, bloomThreshold: 0.62, vignette: 0.4, saturation: 1.15, contrast: 1, brightness: 1.0, fringing: 0.02, sharpen: 0.15 };
const ORTHO = 8.2;
const PALETTE = ['#FF5D73', '#FFA53D', '#FFD93D', '#4CD97B', '#3DC7FF', '#5B7CFF', '#B36BFF'];

function template(o: SceneObject): SceneObject { o.visible = false; o.position = [40, 40, 0]; return o; }

export function blockDropProject(): Project {
  const p = newProject('Block Drop', '2d');
  p.example = 'blockdrop';
  p.settings.ui = { theme: 'arcade', primary: '#FFD93D', accent: '#8FD8FF', text: '#FFFFFF', panel: 'rgba(20,26,70,0.92)', radius: 14 };
  const tileArt = blockTileArt();
  p.assets = [tileArt];
  p.variables = [
    newVariable('score', 0), newVariable('bestScore', 0, true), newVariable('streak', 0), newVariable('lines', 0), newVariable('newBest', false),
    newVariable('resultTitle', ''), newVariable('resultMedal', ''), newVariable('resultLine', ''),
    // The how-to line under the board (a game feed says tap instead of drag).
    newVariable('tip', 'Drag a piece onto the board'),
  ];

  const script = newScript('Block drop', 'developer', BLOCK_DROP_SOURCE);
  script.steps = [
    'Build the 8×8 board from the Cell template and deal three pieces into the tray.',
    'Press a piece and drag: it floats above your finger; a ghost shows where it lands and the lines it would finish glow.',
    'Let go on a free spot to place it (one point per block). Full rows and columns clear: more lines at once score more.',
    'Clearing again within three placements keeps the streak going and multiplies the line points. An empty board is +300.',
    'When the tray is empty three new pieces arrive (bigger ones as the score climbs). No piece fits: game over.',
  ];
  script.settings = [{ key: 'seed', label: 'Deal (0 = a new one each game)', value: 0, min: 0, max: 9999, step: 1 }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Block HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Best {bestScore}', anchor: 'top', align: 'left', size: 'small', color: C.gold, showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Streak ×{streak}', anchor: 'top', align: 'right', size: 'normal', color: '#FF8BD0', showWhen: { name: 'streak', op: 'gte', value: 2 } }),
    el({ type: 'text', text: '{tip}', anchor: 'bottom', size: 'small', color: COLORS.dim, showWhen: { name: 'score', op: 'lt', value: 8 } }),
  ];
  const pause = endlessPause(COLORS, [el({ type: 'text', text: 'Score {score} · {lines} lines', anchor: 'center', color: COLORS.accent })]);
  const results = endlessResults(COLORS);
  const title = titleScreen({
    title: ['BLOCK', 'DROP'], titleColors: ['#FFFFFF', C.gold], tagline: 'Fill the lines, keep the streak',
    howTo: ['Drag the three pieces onto the 8×8 board', 'Full rows and columns clear', 'Clear again and again for a streak bonus'],
    playScene: 'Play', footer: 'Best {bestScore}', colors: COLORS,
  });
  p.screens = [hud, pause, results, title];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, BLOCK_DROP_POST);
  play.about = 'The 8×8 board and the tray below it. The Block drop script spawns the cells and pieces from the hidden templates.';
  play.hud = [hud.id];
  const span = N * CELL;
  const frame = quad('Board frame', [0, BOARD_Y, -0.3], span + 0.34, span + 0.34, C.frame, { asset: tileArt.id, about: 'The glowing rim around the board.' });
  const board = quad('Board', [0, BOARD_Y, -0.25], span + 0.12, span + 0.12, C.board, { about: 'The board. The Block drop script runs on it.' });
  board.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  const tray = quad('Tray', [0, TRAY_Y, -0.25], 7.2, 2.9, '#1B2252', { asset: tileArt.id, about: 'Where the three pieces wait.' });
  const slots = TRAY_X.map((x, i) => quad(`Tray slot ${i + 1}`, [x, TRAY_Y, -0.2], 2.2, 2.4, '#2C3778', { asset: tileArt.id, ignoreTaps: true }));
  const cell = template(quad('Cell', [0, 0, 0], CELL * 0.94, CELL * 0.94, '#303C84', { asset: tileArt.id, batch: true, about: 'Template: an empty cell of the board (the ghost tints it).' }));
  const block = template(quad('Block', [0, 0, 0], CELL * 0.96, CELL * 0.96, '#FF5D73', { asset: tileArt.id, batch: true, about: 'Template: one block of a piece; the script tints it.' }));
  play.objects.push(frame, board, tray, ...slots, cell, block);
  play.rules = [saveBestRule()];

  // ---- menu: pieces tumbling around the title ----
  const menu = flatScene('Menu', C.bg, ORTHO, BLOCK_DROP_POST);
  menu.about = 'The title: a few pieces bobbing over a half-filled board.';
  menu.hud = [title.id];
  const deco: SceneObject[] = [];
  const shapes: Array<{ cells: Array<[number, number]>; at: [number, number]; color: string; spin: number }> = [
    { cells: [[0, 0], [1, 0], [2, 0], [1, 1]], at: [-2.2, 2.6], color: PALETTE[0], spin: 8 },
    { cells: [[0, 0], [0, 1], [1, 1]], at: [2.0, 2.9], color: PALETTE[4], spin: -10 },
    { cells: [[0, 0], [1, 0], [0, 1], [1, 1]], at: [-0.2, 0.9], color: PALETTE[2], spin: 6 },
    { cells: [[0, 0], [1, 0], [2, 0], [3, 0]], at: [1.6, -0.8], color: PALETTE[6], spin: -6 },
    { cells: [[0, 0], [0, 1], [0, 2], [1, 2]], at: [-2.6, -0.6], color: PALETTE[3], spin: 9 },
  ];
  shapes.forEach((s, i) => {
    const g = newObject('group', `Menu piece ${i + 1}`, [s.at[0], s.at[1], 0]);
    g.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.18, speed: 0.6 + i * 0.13 }), newBehaviour('builtin', 'spin', 'Spin', { speed: s.spin, axis: 'z' })];
    deco.push(g);
    const [w, h] = s.cells.reduce(([a, b], [x, y]) => [Math.max(a, x + 1), Math.max(b, y + 1)], [0, 0]);
    s.cells.forEach(([x, y], k) => deco.push(quad(`Menu piece ${i + 1} block ${k + 1}`, [(x - (w - 1) / 2) * 0.8, -(y - (h - 1) / 2) * 0.8, 0], 0.77, 0.77, s.color, { asset: tileArt.id, parent: g.id })));
  });
  const shine = words('Menu sparkle', '✦', [2.7, 0.6, 0], 0.6, '#FFFFFF');
  shine.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 90, axis: 'z' })];
  menu.objects.push(...deco, shine);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
