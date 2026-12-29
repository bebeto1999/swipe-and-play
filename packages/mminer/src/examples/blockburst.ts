/**
 * Block Burst 3D: the block-placing puzzle on a glowing board seen from above at an angle. Drag a
 * piece from the tray; it floats under your finger with its shadow on the board and a ghost shows
 * where it lands. Full rows and columns blow up into shards with camera shake, a bloom pulse,
 * colour fringes and floating combo text. Shows post effects (bloom, vignette, grading), shadows,
 * coloured lights, drag input in 3D, spawning, tweens and particles. The game logic is one
 * developer script, so it also shows developer mode.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, PostSettings, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';
import { ART, libraryArt } from './library-art';

const rule = (name: string, group: string, when: Condition[], then: Action[]): Rule => ({ id: uid('r'), name, on: true, when, then, group });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

export const BLOCK_BURST_SOURCE = `// Block Burst 3D: the whole puzzle in one behaviour, written against the engine API.
// The board lies flat (x right, z towards the player); pieces float above it while you drag.
const COLORS = ["#FF4D6D", "#FF9F1C", "#FFD60A", "#3DDC84", "#22D3EE", "#4F7CFF", "#A66CFF", "#FF5FCB"];
const EMPTY = "#1B2160";
const EMPTY_GLOW = "#3D4BC7";
const DIM = "#4A4F66";
const SHAPES = [
  [[0,0]],
  [[0,0],[1,0]], [[0,0],[0,1]],
  [[0,0],[1,0],[2,0]], [[0,0],[0,1],[0,2]],
  [[0,0],[1,0],[2,0],[3,0]], [[0,0],[0,1],[0,2],[0,3]],
  [[0,0],[1,0],[2,0],[3,0],[4,0]], [[0,0],[0,1],[0,2],[0,3],[0,4]],
  [[0,0],[1,0],[0,1],[1,1]],
  [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]],
  [[0,0],[0,1],[1,1]], [[1,0],[0,1],[1,1]], [[0,0],[1,0],[0,1]], [[0,0],[1,0],[1,1]],
  [[0,0],[0,1],[0,2],[1,2]], [[1,0],[1,1],[1,2],[0,2]], [[0,0],[1,0],[0,1],[0,2]], [[0,0],[1,0],[1,1],[1,2]],
  [[0,0],[1,0],[2,0],[1,1]], [[1,0],[0,1],[1,1],[2,1]], [[0,0],[0,1],[1,1],[0,2]], [[1,0],[0,1],[1,1],[1,2]],
  [[0,0],[1,0],[1,1],[2,1]], [[1,0],[2,0],[0,1],[1,1]],
  [[0,0],[0,1],[0,2],[1,2],[2,2]], [[2,0],[2,1],[0,2],[1,2],[2,2]], [[0,0],[1,0],[2,0],[0,1],[0,2]], [[0,0],[1,0],[2,0],[2,1],[2,2]],
];
const N = 8, LEFT = -3.5, FAR = -5.0;          // cell (c, r) sits at x = LEFT + c, z = FAR + r
const BLOCK = [0.9, 0.55, 0.9], BLOCK_Y = 0.35;
const TRAY_Z = 4.4, TRAY_X = [-2.9, 0, 2.9], TRAY_SCALE = 0.5, TRAY_Y = 0.45;
const HOLD_Y = 1.3;                              // how high a dragged piece floats
const VIEW_HALF_WIDTH = 5.6;                     // the camera fits this much either side of the board

// ---- small helpers ----
function rgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }
function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return "#" + x.map((v, i) => Math.round((v + (y[i] - v) * t) * 255).toString(16).padStart(2, "0")).join("");
}
function mats(a) { const r = (a.built.visual || a.built.entity).render; return r ? r.meshInstances.map((mi) => mi.material) : []; }
/** Base colour plus a glow of the same colour (bloom picks the glow up). */
function paint(a, hex, glow) {
  a.setColor(hex);
  setGlow(a, hex, glow);
}
function setGlow(a, hex, k) {
  const c = rgb(hex);
  for (const m of mats(a)) {
    m.emissive.set(c[0] * k, c[1] * k, c[2] * k);
    // The bevel texture arrives a moment after a spawn: let the glow follow it once it is there.
    if (m.diffuseMap && m.emissiveMap !== m.diffuseMap) m.emissiveMap = m.diffuseMap;
    m.update();
  }
}
function cellPos(c, r) { return [LEFT + c, BLOCK_Y, FAR + r]; }
function sizeOf(shape) { let w = 0, h = 0; for (const [x, y] of shape) { w = Math.max(w, x + 1); h = Math.max(h, y + 1); } return [w, h]; }
function fits(st, shape, c0, r0) {
  for (const [x, y] of shape) { const c = c0 + x, r = r0 + y; if (c < 0 || r < 0 || c >= N || r >= N || st.grid[r][c]) return false; }
  return true;
}
function anyFit(st, shape) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (fits(st, shape, c, r)) return true; return false; }

// ---- tray ----
function trayPoint(piece, i) {
  const [x, y] = piece.shape[i];
  return [TRAY_X[piece.slot] + (x - (piece.w - 1) / 2) * TRAY_SCALE, TRAY_Y, TRAY_Z + (y - (piece.h - 1) / 2) * TRAY_SCALE];
}
function toTray(piece, game, fresh) {
  const s = BLOCK.map((v) => v * TRAY_SCALE);
  piece.blocks.forEach((b, i) => {
    const p = trayPoint(piece, i);
    if (fresh) {
      b.setPosition(p[0], -1.2, p[2]); b.setScale(0.01, 0.01, 0.01); b.setRotation(0, 90, 0);
      game.wait(i * 0.035 + piece.slot * 0.09, () => game.tween(b, { position: p, scale: s, rotation: [0, 0, 0] }, 0.45, { ease: "back" }));
    } else game.tween(b, { position: p, scale: s, rotation: [0, 0, 0] }, 0.25, { ease: "out" });
  });
}
function dim(piece, on) {
  if (piece.dim === on) return;
  piece.dim = on;
  for (const b of piece.blocks) paint(b, on ? DIM : piece.color, on ? 0 : 0.35);
}
function deal(st, game) {
  for (let s = 0; s < 3; s++) {
    let shape = game.pick(SHAPES);
    for (let tries = 0; tries < 30 && !anyFit(st, shape); tries++) shape = game.pick(SHAPES);
    const [w, h] = sizeOf(shape);
    const color = game.pick(COLORS);
    const blocks = shape.map(() => { const b = game.spawn("Block", [0, -2, TRAY_Z]); paint(b, color, 0.35); st.fresh.push(b); return b; });
    st.tray[s] = { slot: s, shape, color, blocks, w, h, dim: false };
    toTray(st.tray[s], game, true);
  }
  game.sound("pop", 0.4);
}

// ---- ghost preview ----
function setGhost(st, piece, target) {
  const key = target ? target.join(",") : "";
  if (key === st.ghostKey) return;
  for (const [c, r] of st.ghost) paint(st.cells[r][c], EMPTY, 0.25);
  st.ghost = [];
  st.ghostKey = key;
  st.ghostColor = piece ? piece.color : null;
  if (!target) return;
  for (const [x, y] of piece.shape) { const c = target[0] + x, r = target[1] + y; st.ghost.push([c, r]); }
}

// ---- dragging ----
function follow(st, game, p) {
  const piece = st.drag;
  // The piece sits a little above the finger so it is not hidden under it.
  const ax = p.world[0], az = p.world[2] - st.lift;
  const c0 = Math.round(ax - (piece.w - 1) / 2 - LEFT);
  const r0 = Math.round(az - (piece.h - 1) / 2 - FAR);
  // Held straight above where it would land: the camera's angle shows the ghost just below it.
  piece.blocks.forEach((b, i) => {
    const [x, y] = piece.shape[i];
    b.setPosition(ax + x - (piece.w - 1) / 2, HOLD_Y, az + y - (piece.h - 1) / 2);
    b.setScale(BLOCK[0] * 1.04, BLOCK[1] * 1.04, BLOCK[2] * 1.04);
  });
  st.target = fits(st, piece.shape, c0, r0) ? [c0, r0] : null;
  setGhost(st, piece, st.target);
}

// ---- clearing lines ----
function clearLines(st, game) {
  const rows = [], cols = [];
  for (let r = 0; r < N; r++) if (st.grid[r].every(Boolean)) rows.push(r);
  for (let c = 0; c < N; c++) { let full = true; for (let r = 0; r < N; r++) if (!st.grid[r][c]) { full = false; break; } if (full) cols.push(c); }
  const lines = rows.length + cols.length;
  if (!lines) { st.combo = 0; game.set("combo", 0); return; }
  st.combo += 1;
  game.set("combo", st.combo);
  const doomed = new Map();
  for (const r of rows) for (let c = 0; c < N; c++) doomed.set(r * N + c, [c, r]);
  for (const c of cols) for (let r = 0; r < N; r++) doomed.set(r * N + c, [c, r]);
  let i = 0, sx = 0, sz = 0;
  for (const [c, r] of doomed.values()) {
    const cell = st.grid[r][c];
    st.grid[r][c] = null;
    const p = cellPos(c, r);
    sx += p[0]; sz += p[2];
    game.wait(0.12 + i++ * 0.022, () => {
      setGlow(cell.block, "#FFFFFF", 2.2);
      game.tween(cell.block, { position: [p[0], 1.1, p[2]], scale: [1.15, 0.8, 1.15] }, 0.1, { ease: "out", then: () => {
        game.burst([p[0], 1.1, p[2]], { color: cell.color, color2: "#FFFFFF", count: 10, speed: 5, size: 0.16, shape: "square", gravity: 12, life: 0.8 });
        game.tween(cell.block, { position: [p[0], 2.2, p[2]], scale: 0.01, rotation: [game.random(-180, 180), game.random(-180, 180), 0] }, 0.22, { ease: "in", then: () => cell.block.destroy() });
      } });
      const glowCell = st.cells[r][c];
      paint(glowCell, mix(cell.color, EMPTY, 0.3), 1.4);
      game.wait(0.35, () => paint(glowCell, EMPTY, 0.25));
    });
  }
  const n = doomed.size;
  const points = lines * 10 * st.combo + (lines > 1 ? lines * lines * 5 : 0);
  game.add("score", points);
  game.add("lines", lines);
  const center = [sx / n, 1.8, sz / n];
  game.popText("+" + points, center, { color: "#FFFFFF", size: 0.95 });
  if (st.combo > 1) game.popText("Combo x" + st.combo, [center[0], 2.9, center[2] - 0.6], { color: "#FFD60A", size: 0.8 });
  if (lines >= 2) game.popText(lines >= 4 ? "Unbelievable!" : lines === 3 ? "Amazing!" : "Great!", [0, 3.2, FAR - 1], { color: "#FF5FCB", size: 1.1, life: 1.2 });
  game.wait(0.12, () => {
    game.shake(Math.min(0.8, 0.16 + 0.12 * lines + 0.05 * st.combo), 0.25 + 0.08 * lines);
    if (game.postPulse) game.postPulse({ bloom: 0.8 + 0.5 * lines + 0.2 * st.combo, fringing: 0.25 * lines, saturation: 0.15 }, 0.45 + 0.1 * lines);
    if (lines >= 3) game.flash("#FFFFFF", 0.3);
  });
  game.sound(lines >= 2 || st.combo > 1 ? "combo" : "clear", 0.85);
  game.vibrate(lines >= 2 ? 70 : 35);
  if (st.grid.every((row) => row.every((x) => !x))) {
    game.add("score", 300);
    game.wait(0.6, () => {
      game.popText("Board clear! +300", [0, 2.6, FAR + 3.5], { color: "#3DDC84", size: 1, life: 1.4 });
      game.flash("#3DDC84", 0.5); game.shake(0.6, 0.5); game.sound("cheer", 0.7);
      if (game.postPulse) game.postPulse({ bloom: 2.5, saturation: 0.3 }, 1);
      for (let k = 0; k < 6; k++) game.wait(k * 0.08, () => game.burst([game.random(-3, 3), 1, FAR + game.random(1, 6)], { color: game.pick(COLORS), color2: "#FFFFFF", count: 30, speed: 6, shape: "star" }));
    });
  }
}

function checkOver(st, game) {
  const left = st.tray.filter(Boolean);
  if (!left.length) return;
  let anyMove = false;
  for (const piece of left) { const ok = anyFit(st, piece.shape); dim(piece, !ok); if (ok) anyMove = true; }
  if (anyMove) return;
  st.over = true;
  const score = Number(game.get("score") ?? 0);
  if (score > Number(game.get("bestScore") ?? 0)) { game.set("bestScore", score); game.set("newBest", true); }
  game.sound("over", 0.8);
  game.shake(0.35, 0.45);
  game.popText("No more moves", [0, 2.6, FAR + 3.5], { color: "#FF4D6D", size: 0.95, life: 1.6 });
  if (game.setPost) game.setPost({ saturation: 0.35, vignette: 0.75 });
  let k = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const cell = st.grid[r][c];
    if (cell) game.wait(k++ * 0.012, () => { paint(cell.block, DIM, 0); game.tween(cell.block, { position: [LEFT + c, BLOCK_Y - 0.15, FAR + r] }, 0.3, { ease: "out" }); });
  }
  // In a game feed the run is over here (the feed shows its own end card).
  game.wait(2.1, () => { if (game.feed.mode) game.feed.over(); else game.goToScene("Game over"); });
}

// ---- in a game feed ----
// The drag up from the tray is the feed's swipe there: a piece is tapped, then the board where it goes.
function pick(st, game, piece) {
  st.drag = piece; st.target = null;
  setGhost(st, null, null);
  const s = BLOCK.map((v) => v * TRAY_SCALE * 1.25);
  piece.blocks.forEach((b, i) => { const p = trayPoint(piece, i); b.setPosition(p[0], p[1] + 0.6, p[2]); b.setScale(s[0], s[1], s[2]); });
  game.sound("select", 0.45);
}
function unpick(st, game) {
  const piece = st.drag;
  st.drag = null; st.target = null;
  setGhost(st, null, null);
  if (piece) toTray(piece, game, false);
}
function trayPieceAt(st, w) {
  for (const piece of st.tray) if (piece && !piece.dim && Math.abs(w[0] - TRAY_X[piece.slot]) < 1.45 && Math.abs(w[2] - TRAY_Z) < 1.9) return piece;
  return null;
}
/** A tap with a piece picked: another piece in the tray swaps it; on the board it lands centred there (or one cell off). */
function tapAt(st, game, w) {
  const other = trayPieceAt(st, w);
  if (other) { const was = st.drag; unpick(st, game); if (other !== was) pick(st, game, other); else game.sound("click", 0.3); return; }
  const piece = st.drag;
  const c0 = Math.round(w[0] - (piece.w - 1) / 2 - LEFT), r0 = Math.round(w[2] - (piece.h - 1) / 2 - FAR);
  for (const [dc, dr] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    if (fits(st, piece.shape, c0 + dc, r0 + dr)) { st.target = [c0 + dc, r0 + dr]; drop(st, game); return; }
  }
  game.sound("click", 0.3);
}
/** Rows and columns that would be full with the piece at (c0, r0). */
function linesWith(st, shape, c0, r0) {
  const on = (c, r) => !!st.grid[r][c] || shape.some(([x, y]) => c0 + x === c && r0 + y === r);
  let n = 0;
  for (let r = 0; r < N; r++) { let full = true; for (let c = 0; c < N && full; c++) full = on(c, r); if (full) n++; }
  for (let c = 0; c < N; c++) { let full = true; for (let r = 0; r < N && full; r++) full = on(c, r); if (full) n++; }
  return n;
}
/** The feed's preview card plays itself: the placement that clears the most lines, else one that hugs walls and blocks. */
function bestMove(st) {
  let best = null;
  for (const piece of st.tray) {
    if (!piece || piece.dim) continue;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (!fits(st, piece.shape, c, r)) continue;
      let touch = 0;
      for (const [x, y] of piece.shape) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + x + dx, rr = r + y + dy;
        if (cc < 0 || rr < 0 || cc >= N || rr >= N || st.grid[rr][cc]) touch++;
      }
      const score = linesWith(st, piece.shape, c, r) * 100 + touch - piece.shape.length * 0.5 + Math.random() * 0.8;
      if (!best || score > best.score) best = { piece, c, r, score };
    }
  }
  return best;
}
function demoStep(st, game, dt) {
  if (st.over) return;
  const b = st.bot;
  if (!b) {
    st.botWait -= dt;
    if (st.botWait > 0 || st.drag) return;
    const m = bestMove(st);
    if (!m) return;
    const from = [TRAY_X[m.piece.slot], 0, TRAY_Z];
    const to = [m.c + (m.piece.w - 1) / 2 + LEFT, 0, m.r + (m.piece.h - 1) / 2 + FAR + st.lift];
    st.bot = { from, to, t: 0 };
    st.drag = m.piece;
    game.sound("select", 0.45);
    follow(st, game, { world: from });
    return;
  }
  b.t = Math.min(1, b.t + dt / 0.45);
  const e = b.t * b.t * (3 - 2 * b.t);
  follow(st, game, { world: [b.from[0] + (b.to[0] - b.from[0]) * e, 0, b.from[2] + (b.to[2] - b.from[2]) * e] });
  if (b.t >= 1) { st.bot = null; drop(st, game); st.botWait = 0.35 + Math.random() * 0.35; }
}

function drop(st, game) {
  const piece = st.drag;
  st.drag = null;
  const target = st.target;
  st.target = null;
  setGhost(st, null, null);
  if (!target) { toTray(piece, game, false); game.sound("click", 0.3); return; }
  piece.blocks.forEach((b, i) => {
    const [x, y] = piece.shape[i];
    const c = target[0] + x, r = target[1] + y;
    st.grid[r][c] = { block: b, color: piece.color };
    const p = cellPos(c, r);
    // Fall onto the cell, squash, then settle.
    game.tween(b, { position: p, scale: BLOCK }, 0.13, { ease: "in", then: () => {
      b.setScale(BLOCK[0] * 1.14, BLOCK[1] * 0.62, BLOCK[2] * 1.14);
      game.tween(b, { scale: BLOCK }, 0.24, { ease: "back" });
      if (i === 0) { game.shake(0.07, 0.12); game.sound("place", 0.7); game.vibrate(12); }
      game.burst([p[0], 0.1, p[2]], { color: mix(piece.color, "#FFFFFF", 0.5), count: 4, speed: 1.6, size: 0.08, gravity: 3, life: 0.4 });
    } });
  });
  st.tray[piece.slot] = null;
  game.add("score", piece.blocks.length);
  game.wait(0.14, () => {
    clearLines(st, game);
    if (st.tray.every((t) => !t)) game.wait(0.25, () => { deal(st, game); game.wait(0.05, () => checkOver(st, game)); });
    else checkOver(st, game);
  });
}

behaviour("Block Burst", {
  settings: { lift: 1.8 },
  start(me, game) {
    // Fit the board to the screen width: narrow phones get a wider view.
    const cam = game.camera;
    this.camPos = cam ? cam.position : [0, 20, 12];
    if (cam && cam.entity.camera) {
      const target = [0, 0, -0.6];
      const d = Math.hypot(this.camPos[0] - target[0], this.camPos[1] - target[1], this.camPos[2] - target[2]);
      const aspect = Math.max(0.3, game.screen.width / Math.max(1, game.screen.height));
      // In a feed the Skip tab (52 px) lies on the right edge beside the board's lower corner: the board gets the
      // width left of it, so no cell is under the tab.
      const w = game.screen.width, beside = game.feed.mode === "play" && aspect < 0.8;
      const view = beside ? VIEW_HALF_WIDTH * 0.88 * w / (w - 64) : VIEW_HALF_WIDTH;
      if (beside) cam.setPosition(this.camPos[0] + 26 * 2 * 1.06 * view / w, this.camPos[1], this.camPos[2]);
      const half = Math.atan(view / d);
      const vfov = 2 * Math.atan(Math.tan(half) / aspect) * 180 / Math.PI;
      cam.entity.camera.fov = Math.max(34, Math.min(64, vfov));
    }
    this.grid = []; this.cells = [];
    for (let r = 0; r < N; r++) {
      this.grid.push(new Array(N).fill(null));
      this.cells.push([]);
      for (let c = 0; c < N; c++) {
        const p = cellPos(c, r);
        const cell = game.spawn("Cell", [p[0], -0.6, p[2]]);
        paint(cell, EMPTY, 0.25);
        cell.setScale(0.01, 0.01, 0.01);
        game.wait((r + c) * 0.025, () => game.tween(cell, { position: [p[0], 0, p[2]], scale: [0.94, 0.14, 0.94] }, 0.4, { ease: "back" }));
        this.cells[r].push(cell);
      }
    }
    this.rims = game.byTag("rim");
    this.tray = [null, null, null];
    this.ghost = []; this.ghostKey = ""; this.ghostColor = null; this.fresh = [];
    this.drag = null; this.target = null; this.combo = 0; this.over = false; this.t = 0;
    game.set("score", 0); game.set("combo", 0); game.set("lines", 0); game.set("newBest", false);
    game.wait(0.55, () => deal(this, game));
    this.bot = null; this.botWait = 0.4; this.press = null;
    if (game.feed.mode === "play") game.wait(1.1, () => game.popText("Tap a piece, then tap the board", [0, 1.2, 0], { color: "#FFFFFF", size: 0.44, life: 2.4 }));
  },
  update(me, game, dt) {
    this.t += dt;
    if (game.feed.mode === "preview") demoStep(this, game, dt);
    // Freshly spawned blocks: once their bevel texture is in, make the glow follow it.
    if (this.fresh.length) {
      const keep = [];
      for (const b of this.fresh) { const m = mats(b)[0]; if (b.dead) continue; if (m && m.diffuseMap) { if (m.emissiveMap !== m.diffuseMap) { m.emissiveMap = m.diffuseMap; m.update(); } } else keep.push(b); }
      this.fresh = keep;
    }
    // Neon rims breathe; the ghost pulses in the piece's colour.
    const breathe = 1.6 + 0.6 * Math.sin(this.t * 1.7);
    for (const rim of this.rims) setGlow(rim, rim.built.obj.render.material.color, this.over ? 0.3 : breathe);
    if (this.ghost.length && this.ghostColor) {
      const k = 0.55 + 0.3 * Math.sin(this.t * 9);
      const tint = mix(this.ghostColor, EMPTY, 0.35);
      for (const [c, r] of this.ghost) paint(this.cells[r][c], tint, k);
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (game.feed.mode === "preview") return;
      if (!p.world || this.over) return;
      // In a feed a piece can wait, picked: this touch says where it goes (or drags it there).
      if (this.drag && game.feed.mode) { this.press = { w: p.world, moved: false, picked: false }; return; }
      if (this.drag) return;
      for (const piece of this.tray) {
        if (!piece || piece.dim) continue;
        if (Math.abs(p.world[0] - TRAY_X[piece.slot]) < 1.45 && Math.abs(p.world[2] - TRAY_Z) < 1.9) {
          this.drag = piece;
          this.press = { w: p.world, moved: false, picked: true };
          game.sound("select", 0.45);
          follow(this, game, p);
          return;
        }
      }
    },
    pointerMove(me, game, p) {
      if (game.feed.mode === "preview") return;
      if (this.drag && p.world) { if (this.press) this.press.moved = true; follow(this, game, p); }
    },
    pointerUp(me, game, p) {
      if (game.feed.mode === "preview" || !this.drag) return;
      const press = this.press;
      this.press = null;
      if (game.feed.mode) {
        // A release the feed took (a vertical swipe to the next game): the piece goes back to the tray.
        if (p && p.cancelled) { unpick(this, game); return; }
        if (press && !press.moved) { if (press.picked) pick(this, game, this.drag); else tapAt(this, game, press.w); return; }
      }
      drop(this, game);
    },
  },
});
`;

// ---------- scene building ----------

interface BoxOpts { emissive?: string; gloss?: number; metalness?: number; texture?: string; opacity?: number; shadows?: boolean; receive?: boolean }

function box(name: string, pos: Vec3, scale: Vec3, color: string, o: BoxOpts = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: 'box',
    material: {
      color,
      ...(o.emissive ? { emissive: o.emissive } : {}),
      gloss: o.gloss ?? 0.6,
      ...(o.metalness !== undefined ? { metalness: o.metalness } : {}),
      ...(o.texture ? { texture: o.texture } : {}),
      ...(o.opacity !== undefined ? { opacity: o.opacity } : {}),
    },
    castShadows: o.shadows ?? true,
    receiveShadows: o.receive ?? true,
  };
  b.physics = defaultPhysics('none', 'box');
  return b;
}

const CAMERA_POS: Vec3 = [0, 19.5, 11.6];
const CAMERA_PITCH = -58;

/** Bloom, vignette and a little grading: the glowing-arcade look. */
export const BLOCK_BURST_POST: PostSettings = {
  enabled: true, bloom: 0.6, bloomThreshold: 0.55, vignette: 0.5, saturation: 1.08, contrast: 1,
  brightness: 1.02, fringing: 0.04, sharpen: 0.15, tonemap: 'aces',
};

function arcadeScene(name: string): Scene {
  const s = newScene(name, '3d');
  s.look = 'night';
  s.lookOverrides = {
    sky: '#07051C', horizon: '#3A1A78', ambient: '#424A8C', sun: '#FFF1E0', sunIntensity: 1.7,
    shadows: true, fog: false, exposure: 1.15, toneMapping: 'aces',
  };
  s.floorY = null;
  s.gravity = 9.81;
  s.post = { ...BLOCK_BURST_POST };
  const cam = newObject('camera', 'Camera', CAMERA_POS);
  cam.rotation = [CAMERA_PITCH, 0, 0];
  cam.camera = { fov: 50, ortho: false, orthoHeight: 8, near: 0.5, far: 600, main: true, clearColor: '#07051C' };
  const sun = newObject('light', 'Sun light', [0, 12, 0]);
  sun.light = { type: 'directional', color: '#FFF1E0', intensity: 1.7, shadows: true };
  sun.rotation = [-62, 28, 0];
  const pink = newObject('light', 'Pink light', [-6, 4, -4]);
  pink.light = { type: 'point', color: '#FF5FCB', intensity: 1.3, shadows: false, range: 12 };
  const cyan = newObject('light', 'Cyan light', [6, 4, 2]);
  cyan.light = { type: 'point', color: '#22D3EE', intensity: 1.3, shadows: false, range: 12 };
  s.objects = [cam, sun, pink, cyan];
  return s;
}

/** A colour scaled towards black: shade('#FF0000', 0.5) = '#800000'. */
function shade(hex: string, k: number): string {
  return '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
}

const BLOCK_COLORS = ['#FF4D6D', '#FF9F1C', '#FFD60A', '#3DDC84', '#22D3EE', '#4F7CFF', '#A66CFF', '#FF5FCB'];

/** Glowing cubes drifting around the edges of the view. */
function floaters(tileId: string, spots: Vec3[]): SceneObject[] {
  return spots.map(([x, y, z], i) => {
    const size = 0.9 + (i % 3) * 0.25;
    const color = BLOCK_COLORS[i % BLOCK_COLORS.length];
    const b = box(`Floater ${i + 1}`, [x, y, z], [size, size, size], color, { emissive: shade(color, 0.3), texture: tileId, gloss: 0.85, shadows: false, receive: false });
    b.rotation = [(i * 37) % 90, (i * 53) % 90, 0];
    b.behaviours = [
      newBehaviour('builtin', 'spin', 'Spin', { speed: (i % 2 ? 1 : -1) * (14 + i * 4), axis: i % 3 === 0 ? 'x' : 'y' }),
      newBehaviour('builtin', 'bob', 'Hover', { height: 0.35, speed: 0.35 + i * 0.05 }),
    ];
    b.tags = ['decor'];
    return b;
  });
}

/** The board: a dark base, a neon frame and the tray pad. Neon rims carry the "rim" tag. */
function boardPieces(): SceneObject[] {
  const cx = 0, cz = -1.5, half = 4.42;
  const base = box('Board', [cx, -0.32, cz], [8.7, 0.5, 8.7], '#0E1238', { gloss: 0.7, metalness: 0.2 });
  base.about = 'The board base. Its script runs the whole puzzle: cells at x -3.5..3.5, z -5..2.';
  const rims: SceneObject[] = [
    box('Rim far', [cx, -0.02, cz - half], [8.96, 0.14, 0.14], '#A66CFF', { emissive: '#A66CFF', shadows: false }),
    box('Rim near', [cx, -0.02, cz + half], [8.96, 0.14, 0.14], '#22D3EE', { emissive: '#22D3EE', shadows: false }),
    box('Rim left', [cx - half, -0.02, cz], [0.14, 0.14, 8.96], '#FF5FCB', { emissive: '#FF5FCB', shadows: false }),
    box('Rim right', [cx + half, -0.02, cz], [0.14, 0.14, 8.96], '#4F7CFF', { emissive: '#4F7CFF', shadows: false }),
  ];
  for (const r of rims) r.tags = ['rim'];
  const tray = box('Tray', [0, -0.15, 4.4], [9.2, 0.22, 3.3], '#141A4A', { gloss: 0.5, metalness: 0.1 });
  tray.about = 'The tray the three pieces wait on.';
  const trayRim = box('Tray rim', [0, -0.02, 6.07], [9.3, 0.1, 0.1], '#22D3EE', { emissive: '#22D3EE', shadows: false });
  trayRim.tags = ['rim'];
  const under = box('Under glow', [cx, -0.62, cz], [9.4, 0.1, 9.4], '#2A1460', { emissive: '#3A1C8C', shadows: false, receive: false });
  return [under, base, ...rims, tray, trayRim];
}

export function blockBurstProject(): Project {
  const p = newProject('Block Burst', '3d');
  p.settings.ui = { theme: 'arcade' }; // Arcade HUD: chunky buttons, outlined numbers.
  p.example = 'blockburst';
  p.scenes = [];
  const tile = libraryArt(ART.blockTile), logo = libraryArt(ART.blockBurstLogo);
  p.assets = [tile, logo];
  p.variables = [
    newVariable('score', 0), newVariable('bestScore', 0, true), newVariable('lines', 0),
    newVariable('combo', 0), newVariable('newBest', false),
  ];

  const script = newScript('Block Burst', 'developer', BLOCK_BURST_SOURCE);
  script.steps = [
    'Raise an 8 by 8 board of glowing cells in a wave, fitting the camera to the screen width.',
    'Deal three random pieces into the tray, preferring pieces that fit.',
    'Drag a piece: it floats above the board under your finger and a pulsing ghost shows where it lands.',
    'Drop it on free cells: the blocks fall, squash and settle; anywhere else sends it back to the tray.',
    'Full rows and columns flash white and burst into shards with shake, bloom and colour fringes; several at once or in a row is a combo.',
    'Pieces that no longer fit turn grey. When none fits, colour drains away, the game is over and the best score is saved.',
  ];
  script.settings = [{ key: 'lift', label: 'Piece above the finger', value: 1.8, min: 0, max: 4, step: 0.1, unit: 'cells' }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Score', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: '{score}', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Best {bestScore}', anchor: 'top', size: 'small', color: '#FFD60A', showWhen: { name: 'feedMode', op: 'eq', value: '' } },
    { id: uid('e'), type: 'button', text: 'Pause', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] },
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = 'rgba(10,7,38,0.78)';
  pause.elements = [
    { id: uid('e'), type: 'text', text: 'Paused', anchor: 'center', size: 'big' },
    { id: uid('e'), type: 'text', text: 'Score {score}', anchor: 'center' },
    { id: uid('e'), type: 'button', text: 'Resume', anchor: 'center', actions: [act('hideScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Main menu' })] },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'image', image: logo.id, text: 'Block Burst', anchor: 'top' },
    { id: uid('e'), type: 'text', text: 'Drag the pieces onto the board. Fill rows and columns to burst them.', anchor: 'bottom', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'text', text: 'Best {bestScore}', anchor: 'bottom', size: 'small', color: '#FFD60A' },
  ];
  const overScreen = newScreen('Game over screen', 'hud');
  overScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Game over', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: '{score}', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Best {bestScore} · {lines} lines', anchor: 'top', size: 'small', color: '#FFD60A' },
    { id: uid('e'), type: 'button', text: 'Play again', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  p.screens = [hud, pause, menuScreen, overScreen];

  // ---- play ----
  const play = arcadeScene('Play');
  play.about = 'An 8 by 8 board lying flat (cells 1 m apart at x -3.5..3.5, z -5..2) seen from above at an angle, and a tray of three pieces at z 4.4.';
  const pieces = boardPieces();
  const board = pieces.find((o) => o.name === 'Board')!;
  board.behaviours = [newBehaviour('script', script.id, script.name, { lift: 1.8 })];
  const cell = box('Cell', [9, 0, 0], [0.94, 0.14, 0.94], '#1B2160', { texture: tile.id, gloss: 0.75, emissive: '#151A55', shadows: false });
  cell.visible = false;
  cell.about = 'Template: one empty board cell. The script spawns 64 copies.';
  const block = box('Block', [9, 0.35, 2], [0.9, 0.55, 0.9], '#FFFFFF', { texture: tile.id, gloss: 0.85, metalness: 0.05 });
  block.visible = false;
  block.about = 'Template: one block of a piece. The script spawns and colours copies.';
  play.objects.push(...pieces, cell, block, ...floaters(tile.id, [
    [-6.2, -2.5, -9], [6.4, -1.5, -10.5], [-3.5, -4, -14], [5, -3.5, -15.5], [-7.4, -5.5, -16.5], [-3.4, -5, 8.6], [3.7, -4.5, 9.4],
  ]));
  play.hud = [hud.id];
  play.rules = [rule('Start sound', 'scene', [when('sceneStart')], [act('playSound', { preset: 'select', volume: 0.5 })])];

  // ---- menu ----
  const menu = arcadeScene('Main menu');
  menu.about = 'A slowly turning stack of glowing blocks under the logo.';
  const show = newObject('group', 'Showcase', [0, 0, 0.6]);
  show.scale = [1.55, 1.55, 1.55];
  show.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 16, axis: 'y' })];
  const pattern: Array<[number, number, number]> = [
    [-1, 0, -1], [0, 0, -1], [1, 0, -1], [-1, 0, 0], [1, 0, 0], [-1, 0, 1], [0, 0, 1], [1, 0, 1], [0, 1, 0], [0, 0, 0], [0, 2, 0], [-1, 1, -1], [1, 1, 1],
  ];
  const showBlocks = pattern.map(([x, y, z], i) => {
    const color = BLOCK_COLORS[i % BLOCK_COLORS.length];
    const b = box(`Show block ${i + 1}`, [x * 1.05, y * 0.62 + 0.3, z * 1.05], [0.95, 0.58, 0.95], color, { emissive: shade(color, 0.4), texture: tile.id, gloss: 0.85 });
    b.parent = show.id;
    return b;
  });
  const pad = box('Pad', [0, -0.25, 0.6], [7.4, 0.3, 7.4], '#1A2266', { gloss: 0.7, metalness: 0.2 });
  const padRim = box('Pad rim', [0, -0.42, 0.6], [7.7, 0.08, 7.7], '#A66CFF', { emissive: '#A66CFF', shadows: false });
  padRim.tags = ['rim'];
  menu.objects.push(pad, padRim, show, ...showBlocks, ...floaters(tile.id, [
    [-5.5, -1.5, -7], [5.6, -1, -8], [-3.2, -3.5, -12], [3.6, -2.5, -11.5], [0, -4.5, -15], [-5.8, -2, 3.5], [5.9, -2.5, 4.5], [-2.4, -6, -18],
  ]));
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- game over ----
  const over = arcadeScene('Game over');
  over.post = { ...BLOCK_BURST_POST, bloom: 0.7, saturation: 1.05 };
  const sparkle = newObject('marker', 'Celebrate', [0, 3.5, 0.4]);
  sparkle.marker = { tag: 'celebrate', color: '#FFD60A' };
  const tower = newObject('group', 'Tower', [0, 0, 0.4]);
  tower.scale = [1.7, 1.7, 1.7];
  tower.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: -22, axis: 'y' })];
  const towerBlocks = [0, 1, 2, 3, 4].map((k) => {
    const color = BLOCK_COLORS[(k * 3) % BLOCK_COLORS.length];
    const b = box(`Tower block ${k + 1}`, [0, 0.3 + k * 0.62, 0], [0.95, 0.58, 0.95], color, { emissive: shade(color, 0.4), texture: tile.id, gloss: 0.85 });
    b.rotation = [0, k * 18, 0];
    b.parent = tower.id;
    return b;
  });
  over.objects.push(box('Pad', [0, -0.25, 0.4], [4.6, 0.3, 4.6], '#1A2266', { gloss: 0.7, metalness: 0.2 }), box('Pad rim', [0, -0.42, 0.4], [4.9, 0.08, 4.9], '#FF5FCB', { emissive: '#FF5FCB', shadows: false }), tower, ...towerBlocks, sparkle, ...floaters(tile.id, [
    [-5.5, -1.5, -7], [5.6, -1, -8], [-3.2, -3.5, -12], [3.6, -2.5, -11.5], [0, -4.5, -15],
  ]));
  over.hud = [overScreen.id];
  over.rules = [
    rule('New best', 'scene', [when('sceneStart'), when('varCompare', { name: 'newBest', op: 'eq', value: true })], [
      act('popText', { text: 'New best!', at: 'celebrate', color: '#FFD60A', size: 1.1, lift: 2 }),
      act('burst', { at: 'celebrate', color: '#FFD60A', color2: '#FF5FCB', count: 90, speed: 6, shape: 'star' }),
      act('playSound', { preset: 'cheer', volume: 0.8 }), act('shake', { strength: 0.3, seconds: 0.4 }),
    ]),
    rule('Confetti', 'scene', [when('every', { seconds: 1.3 }), when('varCompare', { name: 'newBest', op: 'eq', value: true })], [
      act('burst', { at: 'celebrate', color: '#22D3EE', color2: '#A66CFF', count: 40, speed: 4, shape: 'square' }),
    ]),
  ];

  p.scenes = [menu, play, over];
  p.start = menu.id;
  return p;
}
