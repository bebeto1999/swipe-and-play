/**
 * Number Place: sudoku in portrait. Fill the 9×9 grid so every row, column and 3×3 box holds 1 to 9.
 * Tap a cell, then a number on the pad. Notes mode pencils small candidates in; a placed number
 * clears the same note from its row, column and box. Three mistakes end the game; Undo, Erase and
 * three Hints help. Easy, medium and hard puzzles come from a generator with a unique solution
 * (a full grid is filled at random, then clues are taken away one by one while a solver still finds
 * exactly one answer). Saved: puzzles solved and the best time per difficulty.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject, Screen } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, type ScreenColors } from '../arcadekit';
import { ORTHO, RNG_JS, WORD_KIT_JS, endlessResults, label, template, tile } from './common';

/** How many clues each difficulty keeps (the generator never goes below; it may stop a little above when no clue can go). */
export const DIFFICULTY = {
  easy: { clues: 38, par: 360, label: 'Easy' },
  medium: { clues: 31, par: 600, label: 'Medium' },
  hard: { clues: 25, par: 900, label: 'Hard' },
};
export const NP_LAYOUT = { pitch: 0.82, boxGap: 0.08, cell: 0.78, gridY: 2.6, padY: -2.45, padPitch: 0.84, padW: 0.78, padH: 1.15, toolY: -4.0, toolPitch: 1.85, toolW: 1.72, toolH: 1.1 };
export const TOOLS = ['undo', 'erase', 'notes', 'hint'];
export const MAX_MISTAKES = 3, HINTS = 3;
/** In a game feed the puzzle keeps this many clues (a few minutes of play, not a full easy puzzle). */
export const FEED_CLUES = 58;

/** Centre of row/column k of the grid, relative to the grid's middle. */
export function gridOffset(k: number): number { return (k - 4) * NP_LAYOUT.pitch + (Math.floor(k / 3) - 1) * NP_LAYOUT.boxGap; }

// ---------- the script ----------

export const NUMBER_PLACE_SOURCE = `// Number place: sudoku. Tap a cell, then a number. Notes mode pencils candidates in.
// Three mistakes end the game. Tools under the pad: undo, erase, notes, hint.
const DIFF = ${JSON.stringify(DIFFICULTY)};
const LAY = ${JSON.stringify(NP_LAYOUT)};
const TOOLS = ${JSON.stringify(TOOLS)};
const MAX_MISTAKES = ${MAX_MISTAKES}, HINTS = ${HINTS}, FEED_CLUES = ${FEED_CLUES};
${RNG_JS}
${WORD_KIT_JS}
function off(k) { return (k - 4) * LAY.pitch + (Math.floor(k / 3) - 1) * LAY.boxGap; }
function cellXY(i) { return [off(i % 9), LAY.gridY - off(Math.floor(i / 9))]; }
function padX(d) { return (d - 5) * LAY.padPitch; }
function toolX(k) { return (k - 1.5) * LAY.toolPitch; }
function peers(i, j) { const r1 = Math.floor(i / 9), c1 = i % 9, r2 = Math.floor(j / 9), c2 = j % 9; return r1 === r2 || c1 === c2 || (Math.floor(r1 / 3) === Math.floor(r2 / 3) && Math.floor(c1 / 3) === Math.floor(c2 / 3)); }

// ---- the generator: bitmask backtracking with the fewest-candidates cell first ----
function solveCount(g, limit, rnd, out) {
  const rows = [0, 0, 0, 0, 0, 0, 0, 0, 0], cols = rows.slice(), boxes = rows.slice(), a = g.slice();
  for (let i = 0; i < 81; i++) if (a[i]) { const b = 1 << a[i], r = Math.floor(i / 9), c = i % 9, x = Math.floor(r / 3) * 3 + Math.floor(c / 3); if ((rows[r] | cols[c] | boxes[x]) & b) return 0; rows[r] |= b; cols[c] |= b; boxes[x] |= b; }
  let count = 0;
  function go() {
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (a[i]) continue;
      const r = Math.floor(i / 9), c = i % 9, x = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      const m = ~(rows[r] | cols[c] | boxes[x]) & 0x3FE;
      let n = 0; for (let v = m; v; v &= v - 1) n++;
      if (n < bestN) { best = i; bestMask = m; bestN = n; if (!n) return false; }
    }
    if (best < 0) { count++; if (out && !out.length) for (const v of a) out.push(v); return count >= limit; }
    const r = Math.floor(best / 9), c = best % 9, x = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    const digits = [];
    for (let d = 1; d <= 9; d++) if (bestMask & (1 << d)) digits.push(d);
    if (rnd) for (let k = digits.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); const t = digits[k]; digits[k] = digits[j]; digits[j] = t; }
    for (const d of digits) {
      const b = 1 << d;
      a[best] = d; rows[r] |= b; cols[c] |= b; boxes[x] |= b;
      if (go()) return true;
      a[best] = 0; rows[r] &= ~b; cols[c] &= ~b; boxes[x] &= ~b;
    }
    return false;
  }
  go();
  return count;
}
function makePuzzle(rnd, clues) {
  const solution = [];
  solveCount(new Array(81).fill(0), 1, rnd, solution);
  const puzzle = solution.slice();
  const order = [];
  for (let i = 0; i < 81; i++) order.push(i);
  for (let k = order.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); const t = order[k]; order[k] = order[j]; order[j] = t; }
  let left = 81;
  for (const i of order) {
    if (left <= clues) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (solveCount(puzzle, 2, null, null) !== 1) puzzle[i] = keep; else left--;
  }
  return { puzzle, solution };
}

// ---- drawing ----
function paint(st, game) {
  const sel = st.sel, selV = sel >= 0 ? st.val[sel] : 0;
  for (let i = 0; i < 81; i++) {
    const c = st.cells[i];
    if (!c || !c.a) continue;
    let col = "#FBF8F1";
    if (sel >= 0 && peers(i, sel)) col = "#E4ECF8";
    if (selV && st.val[i] === selV) col = "#C9DBFF";
    if (i === sel) col = "#9FC2FF";
    if (c.bg !== col) { c.bg = col; c.a.setColor(col); }
    const txt = st.val[i] ? String(st.val[i]) : "";
    const tc = st.given[i] ? "#1F2A44" : "#2F6FEB";
    if (c.label && (c.shownText !== txt || c.tc !== tc)) { c.shownText = txt; c.tc = tc; c.label.setText(txt); c.label.setColor(tc); }
  }
  // The pad shows how many of each number are still to place.
  for (let d = 1; d <= 9; d++) {
    let n = 9;
    for (let i = 0; i < 81; i++) if (st.val[i] === d) n--;
    if (st.left[d] === n) continue;
    st.left[d] = n;
    const k = game.find("Pad " + d), cnt = game.find("Pad " + d + " count");
    if (k) k.setColor(n > 0 ? "#3D5AFE" : "#B9C2D9");
    if (cnt) { cnt.setText(n > 0 ? String(n) : "✓"); cnt.setColor(n > 0 ? "#FFFFFF" : "#1F2A44"); }
  }
  game.set("notesOn", st.notesMode);
  if (feedMode(game)) {
    let n = 0;
    for (let i = 0; i < 81; i++) if (!st.given[i] && st.val[i] && st.val[i] === st.solution[i]) n++;
    if (n !== st.placedShown) { st.placedShown = n; game.set("placed", n); }
  }
  const nl = game.find("Tool notes label"); if (nl) nl.setText(st.notesMode ? "Notes ON" : "✎ Notes");
  const nb = game.find("Tool notes"); if (nb) nb.setColor(st.notesMode ? "#FF8A3D" : "#5C6B8A");
  const hl = game.find("Tool hint label"); if (hl) hl.setText("💡 Hint " + st.hints);
}

function setNote(st, game, i, d, on) {
  const has = !!st.notes[i][d];
  if (has === on) return;
  if (on) {
    const xy = cellXY(i);
    const a = game.spawn("Note", [xy[0] + ((d - 1) % 3 - 1) * 0.25, xy[1] + (1 - Math.floor((d - 1) / 3)) * 0.25, 0.2]);
    if (a && a.setText) a.setText(String(d));
    st.notes[i][d] = a || true;
  } else {
    const a = st.notes[i][d];
    if (a && a.destroy) a.destroy();
    delete st.notes[i][d];
  }
}
function noteList(st, i) { return Object.keys(st.notes[i]).map(Number); }
function clearNotes(st, game, i) { for (const d of noteList(st, i)) setNote(st, game, i, d, false); }

function place(st, game, d) {
  const i = st.sel;
  if (st.over || i < 0 || st.given[i]) { if (i >= 0 && st.given[i]) game.sound("pop", 0.25); return; }
  if (st.notesMode) {
    if (st.val[i]) return;
    st.undo.push({ i, v: 0, notes: noteList(st, i) });
    setNote(st, game, i, d, !st.notes[i][d]);
    game.sound("click", 0.3);
    paint(st, game);
    return;
  }
  if (st.val[i] === d) return;
  if (d !== st.solution[i]) {
    st.mistakes++;
    game.set("mistakes", st.mistakes);
    const c = st.cells[i];
    if (c && c.label) { c.label.setText(String(d)); c.label.setColor("#E5484D"); c.shownText = String(d); c.tc = "#E5484D"; }
    if (c && c.a) c.a.flash("#FF9A9A", 0.25);
    game.sound("fail", 0.5);
    game.vibrate(60);
    game.shake(0.06, 0.2);
    const xy = cellXY(i);
    game.popText(st.mistakes >= MAX_MISTAKES ? "Out of mistakes" : "Mistake " + st.mistakes + "/" + MAX_MISTAKES, [Math.max(-2.7, Math.min(2.7, xy[0])), xy[1] + (i < 9 ? -1.1 : 0.6), 3], { color: "#FF6B6B", size: 0.42 });
    game.wait(0.6, () => { if (c) { c.shownText = null; } paint(st, game); });
    if (st.mistakes >= MAX_MISTAKES) finish(st, game, false);
    return;
  }
  st.undo.push({ i, v: st.val[i], notes: noteList(st, i) });
  put(st, game, i, d);
  game.note([60, 62, 64, 65, 67, 69, 71, 72, 74][d - 1], 0.14, { wave: "triangle", volume: 0.4 });
}

function put(st, game, i, d) {
  st.val[i] = d;
  clearNotes(st, game, i);
  for (let j = 0; j < 81; j++) if (j !== i && peers(i, j) && st.notes[j][d]) setNote(st, game, j, d, false);
  const c = st.cells[i];
  if (c && c.a) { c.a.setScale(1.15, 1.15, 1); game.tween(c.a, { scale: [1, 1, 1] }, 0.16, { ease: "back" }); }
  paint(st, game);
  celebrate(st, game, i);
  if (st.val.every((v, k) => v === st.solution[k])) finish(st, game, true);
}

/** A finished row, column or box sparkles. */
function celebrate(st, game, i) {
  const r = Math.floor(i / 9), c = i % 9, b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
  const groups = [[], [], []];
  for (let j = 0; j < 81; j++) {
    const rj = Math.floor(j / 9), cj = j % 9;
    if (rj === r) groups[0].push(j);
    if (cj === c) groups[1].push(j);
    if (Math.floor(rj / 3) * 3 + Math.floor(cj / 3) === b) groups[2].push(j);
  }
  let any = false;
  for (const g of groups) if (g.every((j) => st.val[j])) {
    any = true;
    g.forEach((j, k) => { const cell = st.cells[j]; if (cell && cell.a) game.wait(k * 0.03, () => cell.a.flash("#FFE08A", 0.2)); });
  }
  if (any) { game.sound("coin", 0.5); const xy = cellXY(i); game.burst([xy[0], xy[1], 1], { color: "#FFD166", color2: "#9FC2FF", count: 16, speed: 2.5, shape: "star" }); }
}

function tool(st, game, name) {
  if (st.over) return;
  if (name === "notes") { st.notesMode = !st.notesMode; game.sound("select", 0.4); paint(st, game); return; }
  if (name === "undo") {
    const u = st.undo.pop();
    if (!u) { game.popText("Nothing to undo", [0, LAY.toolY + 0.9, 3], { color: "#FFFFFF", size: 0.4 }); return; }
    st.val[u.i] = u.v;
    clearNotes(st, game, u.i);
    for (const d of u.notes) setNote(st, game, u.i, d, true);
    st.sel = u.i;
    game.sound("whoosh", 0.4);
    paint(st, game);
    return;
  }
  if (name === "erase") {
    const i = st.sel;
    if (i < 0 || st.given[i] || (!st.val[i] && !noteList(st, i).length)) return;
    st.undo.push({ i, v: st.val[i], notes: noteList(st, i) });
    st.val[i] = 0;
    clearNotes(st, game, i);
    game.sound("pop", 0.4);
    paint(st, game);
    return;
  }
  if (name === "hint") {
    if (st.hints <= 0) { game.popText("No hints left", [0, LAY.toolY + 0.9, 3], { color: "#FFFFFF", size: 0.4 }); game.sound("fail", 0.3); return; }
    let i = st.sel;
    if (i < 0 || st.val[i] === st.solution[i]) i = st.val.findIndex((v, k) => v !== st.solution[k]);
    if (i < 0) return;
    st.hints--; st.hintsUsed++;
    game.set("hintsLeft", st.hints);
    st.sel = i;
    st.undo = st.undo.filter((u) => u.i !== i);
    const xy = cellXY(i);
    game.popText("Hint", [xy[0], xy[1] + 0.6, 3], { color: "#FFD166", size: 0.42 });
    game.sound("select", 0.6);
    put(st, game, i, st.solution[i]);
  }
}

// ---- in a game feed: a smaller puzzle; the score is the numbers placed; the preview solves by itself ----
function feedMode(game) { return (game.feed && game.feed.mode) || null; }
function demoStep(st, game, dt) {
  st.botWait -= dt;
  if (st.botWait > 0) return;
  if (st.botCell < 0) {
    // The open cell that sees the most numbers (easiest to read), with a little chance in it.
    let best = -1, bestScore = -1;
    for (let i = 0; i < 81; i++) {
      if (st.val[i]) continue;
      let seen = 0;
      for (let j = 0; j < 81; j++) if (j !== i && st.val[j] && peers(i, j)) seen++;
      const score = seen + st.rnd() * 4;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best < 0) return;
    st.botCell = best;
    st.sel = best;
    game.sound("click", 0.2);
    paint(st, game);
    st.botWait = 0.45 + st.rnd() * 0.3;
    return;
  }
  const i = st.botCell, right = st.solution[i];
  st.botCell = -1;
  if (st.sel !== i || st.val[i]) return;
  // Now and then a slip: a wrong number (three of those end the game, and the preview starts again).
  const d = st.rnd() < 0.05 ? (right % 9) + 1 : right;
  const k = game.find("Pad " + d); if (k) k.flash("#FFFFFF", 0.08);
  place(st, game, d);
  st.botWait = 0.5 + st.rnd() * 0.4;
}

function clockText(s) { s = Math.floor(s); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }

function finish(st, game, won) {
  if (st.over) return;
  st.over = true;
  const D = DIFF[st.diff], secs = Math.floor(st.t);
  let best = {};
  try { best = JSON.parse(String(game.get("best") || "{}")) || {}; } catch (e) { best = {}; }
  game.set("won", won);
  if (won) {
    const fast = secs <= D.par, clean = st.mistakes === 0;
    const stars = 1 + (fast ? 1 : 0) + (clean ? 1 : 0);
    const isBest = !best[st.diff] || secs < best[st.diff];
    if (isBest) best[st.diff] = secs;
    game.set("best", JSON.stringify(best));
    game.add("solved", 1);
    game.set("resultTitle", stars === 3 ? "Flawless!" : "Solved!");
    game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
    game.set("resultLine1", D.label + " in " + clockText(secs) + (isBest ? "  · best!" : "  · best " + clockText(best[st.diff])));
    game.set("resultLine2", (fast ? "Under " + clockText(D.par) + " ✓" : "Par " + clockText(D.par) + " ✗") + "   ·   " + (clean ? "No mistakes ✓" : st.mistakes + " mistake" + (st.mistakes > 1 ? "s" : "") + " ✗") + (st.hintsUsed ? "   ·   " + st.hintsUsed + " hint" + (st.hintsUsed > 1 ? "s" : "") : ""));
    for (let i = 0; i < 81; i++) { const c = st.cells[i]; if (c && c.a) game.wait((Math.floor(i / 9) + i % 9) * 0.04, () => c.a.flash("#FFE08A", 0.25)); }
    game.burst([0, LAY.gridY, 2], { color: "#FFD166", color2: "#9FC2FF", count: 90, speed: 6, shape: "star" });
    game.sound("clear", 0.9);
    game.wait(0.4, () => game.sound("cheer", 0.5));
  } else {
    game.set("resultTitle", "Out of mistakes");
    game.set("resultStars", "");
    game.set("resultLine1", (st.val.filter((v, k) => v && !st.given[k]).length) + " numbers placed in " + clockText(secs));
    game.set("resultLine2", "Use notes when you are not sure of a number");
    game.sound("over", 0.7);
  }
  updateBestLine(game);
  game.wait(won ? 1.5 : 1.0, () => game.showScreen("Results"));
}

function updateBestLine(game) {
  let best = {};
  try { best = JSON.parse(String(game.get("best") || "{}")) || {}; } catch (e) { best = {}; }
  game.set("bestLine", ["easy", "medium", "hard"].map((d) => DIFF[d].label + " " + (best[d] ? clockText(best[d]) : "–")).join("  ·  "));
}

behaviour("Number place", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.diff = DIFF[game.get("difficulty")] ? String(game.get("difficulty")) : "easy";
    const D = DIFF[st.diff];
    st.rnd = makeRng(st.seed);
    const made = makePuzzle(st.rnd, feedMode(game) ? FEED_CLUES : D.clues);
    st.puzzle = made.puzzle; st.solution = made.solution;
    st.given = st.puzzle.map((v) => v > 0);
    st.val = st.puzzle.slice();
    st.notes = st.val.map(() => ({}));
    st.sel = -1; st.notesMode = false; st.undo = []; st.mistakes = 0; st.hints = HINTS; st.hintsUsed = 0; st.t = 0; st.over = false; st.left = {};
    st.botCell = -1; st.botWait = 1.2; st.placedShown = -1;
    frameScene(game, 7.8, LAY.gridY + 3.84, LAY.toolY - 0.64, 58, 10);
    game.set("diffLabel", D.label); game.set("mistakes", 0); game.set("hintsLeft", HINTS); game.set("clock", "0:00"); game.set("won", false);
    updateBestLine(game);
    st.cells = [];
    for (let i = 0; i < 81; i++) {
      const xy = cellXY(i);
      const a = spawnTile(game, "Cell", [xy[0], xy[1], 0]);
      st.cells.push({ a, label: a ? a.label : null, bg: null, shownText: null });
      if (a) { a.setScale(0.01, 0.01, 1); game.wait(0.1 + (Math.floor(i / 9) + i % 9) * 0.015, () => game.tween(a, { scale: [1, 1, 1] }, 0.2, { ease: "back" })); }
    }
    paint(st, game);
    st.core = {
      cellPos: (i) => cellXY(i), padPos: (d) => [padX(d), LAY.padY], toolPos: (n) => [toolX(TOOLS.indexOf(n)), LAY.toolY],
      select: (i) => { st.sel = i; paint(st, game); }, place: (d) => place(st, game, d), tool: (n) => tool(st, game, n),
    };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    const c = clockText(st.t);
    if (c !== st.clock) { st.clock = c; game.set("clock", c); }
    if (feedMode(game) === "preview") demoStep(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.over || !p || !p.world || feedMode(game) === "preview") return;
      const w = p.world;
      for (let i = 0; i < 81; i++) {
        const xy = cellXY(i);
        if (inBox(w, xy[0], xy[1], LAY.pitch, LAY.pitch)) { st.sel = i; game.sound("click", 0.2); paint(st, game); return; }
      }
      for (let d = 1; d <= 9; d++) if (inBox(w, padX(d), LAY.padY, LAY.padPitch, LAY.padH)) { const k = game.find("Pad " + d); if (k) k.flash("#FFFFFF", 0.08); place(st, game, d); return; }
      for (let k = 0; k < TOOLS.length; k++) if (inBox(w, toolX(k), LAY.toolY, LAY.toolW, LAY.toolH)) { const b = game.find("Tool " + TOOLS[k]); if (b) b.flash("#FFFFFF", 0.08); tool(st, game, TOOLS[k]); return; }
    },
    keyDown(me, game, key) {
      const st = this;
      if (feedMode(game) === "preview") return;
      if (/^[1-9]$/.test(String(key))) place(st, game, Number(key));
      else if (key === "Backspace" || key === "Delete") tool(st, game, "erase");
      else if (key === "n") tool(st, game, "notes");
      else if (st.sel >= 0 && key.indexOf("Arrow") === 0) {
        const r = Math.floor(st.sel / 9), c = st.sel % 9;
        const nr = Math.max(0, Math.min(8, r + (key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0))), nc = Math.max(0, Math.min(8, c + (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0)));
        st.sel = nr * 9 + nc; paint(st, game);
      }
    },
  },
});
`;

// ---------- the project ----------

const C = { bg: '#EAF0F8', board: '#2B3A55', thin: '#9AA8C2', pad: '#3D5AFE', tool: '#5C6B8A' };
const POST: PostSettings = { enabled: true, bloom: 0.05, bloomThreshold: 0.9, vignette: 0.12, saturation: 1.03, contrast: 1, brightness: 1, fringing: 0, sharpen: 0.25 };
const COLORS: ScreenColors = { text: '#1F2A44', accent: '#3D5AFE', dim: '#4A5878', panel: 'rgba(240,244,252,0.95)', gold: '#C98A00' };

function menuScreen(): Screen {
  const s = newScreen('Menu screen', 'hud');
  const go = (d: keyof typeof DIFFICULTY, color: string, size?: 'big') => el({ type: 'button', text: DIFFICULTY[d].label, anchor: 'bottom', ...(size ? { size } : {}), color, actions: [act('setVar', { name: 'difficulty', value: d }), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] });
  s.elements = [
    el({ type: 'text', text: 'NUMBER PLACE', anchor: 'top', size: 'huge', color: '#1F2A44' }),
    el({ type: 'text', text: 'Nine rows, nine columns, nine boxes', anchor: 'top', color: '#3D5AFE' }),
    el({ type: 'text', text: 'Fill every row, column and 3×3 box with 1 to 9', anchor: 'bottom', size: 'small', color: '#4A5878' }),
    el({ type: 'text', text: 'Tap a cell, then a number · Notes for pencil marks', anchor: 'bottom', size: 'small', color: '#4A5878' }),
    go('easy', '#3FAF6A', 'big'), go('medium', '#3D5AFE'), go('hard', '#E5484D'),
    el({ type: 'text', text: 'Solved {solved}  ·  {bestLine}', anchor: 'bottom', size: 'small', color: '#C98A00' }),
  ];
  return s;
}

export function numberPlaceProject(): Project {
  const p = newProject('Number Place', '2d');
  p.example = 'numberplace';
  p.settings.ui = { theme: 'clean', primary: '#3D5AFE', accent: '#FF8A3D', text: '#1F2A44', panel: 'rgba(240,244,252,0.96)', radius: 14 };
  p.variables = [
    newVariable('difficulty', 'easy', true), newVariable('diffLabel', ''), newVariable('mistakes', 0), newVariable('hintsLeft', HINTS), newVariable('clock', '0:00'),
    newVariable('notesOn', false), newVariable('solved', 0, true), newVariable('best', '{}', true), newVariable('bestLine', ''),
    newVariable('won', false), newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
    newVariable('placed', 0),
  ];
  const script = newScript('Number place', 'developer', NUMBER_PLACE_SOURCE);
  script.steps = [
    'Make a puzzle: fill a whole grid at random, then take clues away while a solver still finds exactly one answer.',
    'Tap a cell to select it (its row, column, box and equal numbers light up), then tap a number on the pad.',
    'A wrong number is a mistake (three end the game). Notes mode pencils candidates in instead.',
    'Undo, Erase and three Hints under the pad. A full row, column or box sparkles.',
    'Fill the grid to win. Stars: solved, under the par time, no mistakes. Best times are saved.',
  ];
  script.settings = [{ key: 'seed', label: 'Puzzle seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Sudoku HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{diffLabel}', anchor: 'top', align: 'left', size: 'normal', color: '#1F2A44' }),
    el({ type: 'text', text: '⏱ {clock}', anchor: 'top', align: 'left', size: 'small', color: '#4A5878' }),
    el({ type: 'text', text: 'Mistakes {mistakes}/3', anchor: 'top', align: 'center', size: 'normal', color: '#E5484D' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = COLORS.panel;
  pause.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: '#1F2A44' }),
    el({ type: 'text', text: '{diffLabel} · ⏱ {clock} · mistakes {mistakes}/3', anchor: 'center', color: '#3D5AFE' }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'New puzzle', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const results = endlessResults(COLORS);
  results.elements.find((e) => e.text === 'Play again')!.text = 'New puzzle';
  const menuHud = menuScreen();
  p.screens = [hud, pause, results, menuHud];

  // ---- play ----
  const L = NP_LAYOUT;
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The sudoku board, the number pad and the tools. The Number place script makes the puzzle and runs the taps.';
  play.hud = [hud.id];
  const span = gridOffset(8) * 2 + L.cell + 0.16;
  const objs: SceneObject[] = [quad('Board', [0, L.gridY, -0.2], span, span, C.board, { ignoreTaps: true, about: 'The dark board: its gaps between cells are the grid lines (wider between boxes).' })];
  const cellTpl = tile('Cell', [0, 0, 0], L.cell, L.cell, '#FBF8F1', '', 0.72, { noLip: true, about: 'Template: one cell; the script copies it 81 times and writes its number.' });
  template(cellTpl[0]);
  const note = template(label('Note', '1', [0, 0, 0.2], 0.34, '#4A5878'), 'Template: a pencil note (small candidate number).');
  objs.push(...cellTpl, note);
  for (let d = 1; d <= 9; d++) {
    const parts = tile(`Pad ${d}`, [(d - 5) * L.padPitch, L.padY, 0], L.padW, L.padH, C.pad, String(d), 0.78, { lip: '#1C2C8A', textY: 0.14, about: `Number pad: ${d}.` });
    objs.push(...parts, label(`Pad ${d} count`, '9', [0, -0.36, 0.02], 0.38, '#FFFFFF', parts[0].id));
  }
  const toolText: Record<string, string> = { undo: '↶ Undo', erase: '⌫ Erase', notes: '✎ Notes', hint: `💡 Hint ${HINTS}` };
  TOOLS.forEach((t, k) => objs.push(...tile(`Tool ${t}`, [(k - 1.5) * L.toolPitch, L.toolY, 0], L.toolW, L.toolH, C.tool, toolText[t], 0.42, { lip: '#2E3850', about: `Tool: ${t}.` })));
  const ctrl = newObject('group', 'Sudoku', [0, 0, 0]);
  ctrl.about = 'Runs the puzzle: the Number place script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  play.objects.push(...objs, ctrl);
  play.rules = [rule('Save results', 'progress', [when('varChanged', { name: 'solved' })], [act('save')], 'Puzzles solved and best times are saved.')];

  // ---- menu: a little solved box ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: a 3×3 box being filled in.';
  menu.hud = [menuHud.id];
  const box = [5, 3, 0, 0, 7, 0, 0, 9, 8];
  const deco: SceneObject[] = [quad('Menu board', [0, 2.2, -0.2], 3 * 1.25 + 0.2, 3 * 1.25 + 0.2, C.board, { ignoreTaps: true })];
  box.forEach((v, i) => {
    const t = tile(`Menu cell ${i + 1}`, [((i % 3) - 1) * 1.25, 2.2 - (Math.floor(i / 3) - 1) * 1.25, 0], 1.17, 1.17, i === 4 ? '#9FC2FF' : '#FBF8F1', v ? String(v) : '', 0.95, { noLip: true, ignoreTaps: true });
    t[1].text!.color = v && i !== 4 ? '#1F2A44' : '#2F6FEB';
    deco.push(...t);
  });
  deco[1 + 2 * 4].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.08, speed: 1 })];
  menu.objects.push(...deco);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
