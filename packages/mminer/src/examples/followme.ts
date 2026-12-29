/**
 * Follow Me: lead a line of little blobs across side-view levels. Your hero runs right on its own;
 * tap to jump, hold to wait. Each blob copies your path a fraction of a second after the one in
 * front of it, so the line strings out when you move and bunches up when you wait. That matters:
 * spikes pop up on a beat, saws swing, lifts and ferries move on, crumbling crates drop away, and
 * gates only open while enough of you stand on their plate. Bring as many blobs as you can to the
 * flag: twelve levels, three to eight followers, stars for how many you save.
 *
 * Built the way a studio user would: the levels are text maps the play script turns into tiles from
 * the asset pack (grass, dirt, spikes, crates, stone, clouds, the goal flag, the forest background,
 * the animated hero, the blob runner), spawned from hidden templates and batched; saws are groups of
 * squares with the Spin built-in; menus, pause and results are screens; the level grid and saving
 * come from the shared level kit; one developer script runs the level. The movement, the followers'
 * copying and every hazard are a plain fixed-step simulation (FOLLOW_CORE) that the tests also run
 * with a search that finds a line saving every blob.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../core/schema';
import { ART, libraryArt } from './library-art';
import { MEDALS_JS, act, animSprite, el, levelGrid, levelSelectRunner, levelSelectScript, packImage, pauseScreen, progressVariables, resultsScreen, rule, saveRule, sprite, when, words } from './levelkit';

// ---------- the levels and the simulation (no engine calls; the tests run this too) ----------

export const FOLLOW_CORE = `// ---- Follow Me core: maps, movement, the followers' copying, hazards ----
// A map is rows of text, top row first; each character is a 1 m cell. Cell (c, r) spans
// x c..c+1, y r..r+1 with r = 0 the bottom row. Characters stand on the top of a cell.
//   #  ground        =  plank (solid)     ^  spikes          T  spikes that pop up on a beat
//   C  crumbling crate (drops a while after someone stands on it, comes back later)
//   M  moving platform (a run of M is one platform; see movers)   O  saw (see saws)
//   P  pressure plate (on the ground below; see plates)            D  gate (a column; opens for its plate)
//   S  start   G  goal flag
const DT = 1 / 60;
const RUN = 3.6, ACCEL = 28, G = 30, JUMP_V = 10.5, MAX_FALL = 18, COYOTE = 0.09, KILL_Y = -3;
const LW = 0.5, LH = 0.9;          // the hero's box (x is its middle, y its feet)
const FW = 0.44, FH = 0.55;        // a follower's box
const GAP = 17;                    // steps between one follower and the next (0.28 s)
const KEEP = 8 * GAP + 8;          // steps of the hero's path kept
const CRUMBLE_T = 2.6, CRUMBLE_BACK = 3.5;

const LEVELS = [
  { name: "First Steps", followers: 3, need: 1, map: [
    "................................................",
    "..............................####..............",
    ".S......^..........^.........#######.......G....",
    "#############.###########..##########..#########",
  ] },
  { name: "On the Beat", followers: 4, need: 2, timed: [{ period: 4, up: 1.3, phase: 0 }, { period: 4, up: 1.3, phase: 0.45 }], map: [
    "..................................................",
    ".S.......TTT...........^............TTT.......G...",
    "################..############..#################",
  ] },
  { name: "Gather Round", followers: 4, need: 2, plates: [3], map: [
    "..............................D..................",
    "..............................D..................",
    ".S....^................P......D.........^.....G..",
    "###########..####################..##############",
  ] },
  { name: "Lift Off", followers: 5, need: 2, movers: [{ dx: 3, dy: 0, period: 8 }], map: [
    "..............................................",
    ".S.......^...............................G....",
    "##############MMM...#######..#################",
  ] },
  { name: "Crumbly", followers: 5, need: 2, map: [
    "...................................................",
    "...................................................",
    ".S.................^...............................G...",
    "##########CC#######.######CCCC######CC..CC##########",
  ] },
  { name: "Saw Lane", followers: 5, need: 2, saws: [{ ax: 0, ay: 1.3, period: 3.2, phase: 0 }, { ax: 0, ay: 1.3, period: 3.2, phase: 0.5 }, { ax: 0, ay: 1.3, period: 3.2, phase: 0.25 }], map: [
    ".......................................................",
    ".........O..............O..............O..............",
    "......................................................",
    ".S.......................................................G..",
    "##############..###############.######################.####",
  ] },
  { name: "Two Keys", followers: 6, need: 3, plates: [3, 5], map: [
    "...................D...........................D..............",
    "...................D...........................D..............",
    ".S........P........D.......^.........P.........D.......^...G..",
    "######################..#######################################",
  ] },
  { name: "Elevator", followers: 6, need: 3, movers: [{ dx: 0, dy: 3, period: 12 }], map: [
    "..................................................",
    "...................########.......................",
    "...................########.......................",
    "...................########.......................",
    ".S..........^......########.......^..........G....",
    "###############MMM.#########..#################...",
  ] },
  { name: "Crumble Run", followers: 6, need: 3, timed: [{ period: 4.4, up: 1.3, phase: 0.2 }], map: [
    "..............................................................",
    ".S..........^.............TTT..........^.................G....",
    "#####CC##CC######.#######################..##CCC#CCC###########",
  ] },
  { name: "Clockwork", followers: 7, need: 3, plates: [4], timed: [{ period: 4.5, up: 1.2, phase: 0 }], saws: [{ ax: 0, ay: 1.5, period: 3.4, phase: 0.1 }], map: [
    "..............O.....................D...........................",
    "....................................D...........................",
    "....................................D...........................",
    ".S.....................P............D.......TTT..........G.......",
    "####################.###########################..##############",
  ] },
  { name: "Sky Ferry", followers: 7, need: 3, movers: [{ dx: 6, dy: 0, period: 13 }, { dx: 0, dy: 2, period: 12 }], map: [
    "..................................................G.....",
    ".....................................###############....",
    ".....................................###############....",
    ".S..........^........................###############....",
    "##############MMM.......##CC######MM.################...",
  ] },
  { name: "Grand Parade", followers: 8, need: 4, plates: [5], timed: [{ period: 4.6, up: 1.2, phase: 0.3 }], movers: [{ dx: 3, dy: 0, period: 14 }], saws: [{ ax: 0, ay: 0.9, period: 3.4, phase: 0 }], map: [
    "..............................................................O.................",
    "...............................................D................................",
    "...............................................D................................",
    ".S.........^.........TTT............P..........D.........................G......",
    "#####################################CC###########MMMM...#####.################",
  ] },
];

// ---- building a level from its map ----
function buildLevel(L) {
  const rows = L.map, H = rows.length, W = Math.max(...rows.map((r) => r.length));
  const at = (c, r) => (rows[H - 1 - r] || "")[c] || ".";
  const lv = { W, H, solids: [], spikes: [], timed: [], saws: [], plates: [], doors: [], movers: [], crumbles: [], start: [1.5, 1], goalX: W - 2, ids: 0 };
  const id = () => ++lv.ids;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const ch = at(c, r);
      // Runs along the row become one piece.
      const run = (k) => { let e = c; while (at(e + 1, r) === k) e++; return e; };
      if ((ch === "#" || ch === "=") && at(c - 1, r) !== ch) { const e = run(ch); lv.solids.push({ id: id(), kind: ch === "#" ? "ground" : "plank", x0: c, x1: e + 1, y0: r, y1: r + 1 }); }
      if (ch === "^" && at(c - 1, r) !== "^") { const e = run("^"); lv.spikes.push({ x0: c + 0.18, x1: e + 1 - 0.18, y0: r, y1: r + 0.42, cells: e - c + 1, c, r }); }
      if (ch === "T" && at(c - 1, r) !== "T") { const e = run("T"); const p = (L.timed || [])[lv.timed.length] || { period: 4, up: 1.3, phase: 0 }; lv.timed.push({ x0: c + 0.15, x1: e + 1 - 0.15, y0: r, y1: r + 0.45, period: p.period, up: p.up, phase: p.phase, c, r, cells: e - c + 1 }); }
      if (ch === "C") { const s = { id: id(), kind: "crumble", x0: c, x1: c + 1, y0: r, y1: r + 1, state: "solid", timer: 0 }; lv.solids.push(s); lv.crumbles.push(s); }
      if (ch === "M" && at(c - 1, r) !== "M") { const e = run("M"); const p = (L.movers || [])[lv.movers.length] || { dx: 3, dy: 0, period: 8 }; const m = { id: id(), kind: "mover", bx: c, by: r, w: e - c + 1, dx: p.dx, dy: p.dy, period: p.period, x0: c, x1: e + 1, y0: r, y1: r + 1, mx: 0, my: 0 }; lv.solids.push(m); lv.movers.push(m); }
      if (ch === "O") { const p = (L.saws || [])[lv.saws.length] || { ax: 0, ay: 1.2, period: 3, phase: 0 }; lv.saws.push({ bx: c + 0.5, by: r + 0.5, r: 0.48, ax: p.ax, ay: p.ay, period: p.period, phase: p.phase, x: c + 0.5, y: r + 0.5 }); }
      if (ch === "P") lv.plates.push({ x0: c, x1: c + 1, y: r, need: (L.plates || [])[lv.plates.length] || 2, on: 0, open: false });
      if (ch === "D" && at(c, r + 1) !== "D") { let b = r; while (at(c, b - 1) === "D") b--; const d = { id: id(), kind: "door", x0: c, x1: c + 1, y0: b, y1: r + 1, open: false }; lv.solids.push(d); lv.doors.push(d); }
      if (ch === "S") lv.start = [c + 0.5, r];
      if (ch === "G") lv.goalX = c + 0.5;
    }
  }
  lv.plates.sort((a, b) => a.x0 - b.x0);
  lv.doors.sort((a, b) => a.x0 - b.x0);
  return lv;
}

// ---- the world over time ----
function moverPos(m, t) { const k = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / m.period); return [m.bx + m.dx * k, m.by + m.dy * k]; }
function sawPos(s, t) { const k = Math.sin(2 * Math.PI * (t / s.period + s.phase)); return [s.bx + s.ax * k, s.by + s.ay * k]; }
function timedUp(z, t) { const f = ((t / z.period + z.phase) % 1 + 1) % 1; return f < z.up / z.period; }
function active(s) { return s.kind === "door" ? !s.open : s.kind === "crumble" ? s.state !== "gone" : true; }

/** Moves the world to time t: platforms and saws, and how far each platform moved this step. */
function worldAt(st, t) {
  const lv = st.lv;
  for (const m of lv.movers) { const p = moverPos(m, t); m.mx = p[0] - m.x0; m.my = p[1] - m.y0; m.x0 = p[0]; m.x1 = p[0] + m.w; m.y0 = p[1]; m.y1 = p[1] + 1; }
  for (const s of lv.saws) { const p = sawPos(s, t); s.x = p[0]; s.y = p[1]; }
}

function overlapsSolid(lv, x, y, w, h, skipMovers) {
  for (const s of lv.solids) {
    if (!active(s) || (skipMovers && s.kind === "mover")) continue;
    if (x + w / 2 > s.x0 + 1e-4 && x - w / 2 < s.x1 - 1e-4 && y + h > s.y0 + 1e-4 && y < s.y1 - 1e-4) return s;
  }
  return null;
}
/** The solid whose top the feet at (x, y) stand on (within tol), or null. */
function supportUnder(lv, x, y, w, tol) {
  let best = null, bd = tol;
  for (const s of lv.solids) {
    if (!active(s)) continue;
    if (x + w / 2 <= s.x0 + 0.02 || x - w / 2 >= s.x1 - 0.02) continue;
    const d = Math.abs(y - s.y1);
    if (d <= bd) { bd = d; best = s; }
  }
  return best;
}
function solidById(lv, id) { for (const s of lv.solids) if (s.id === id) return s; return null; }

function hazardHit(st, x, y, w, h) {
  const lv = st.lv;
  for (const z of lv.spikes) if (x + w / 2 > z.x0 && x - w / 2 < z.x1 && y < z.y1 && y + h > z.y0) return true;
  for (const z of lv.timed) if (timedUp(z, st.t) && x + w / 2 > z.x0 && x - w / 2 < z.x1 && y < z.y1 && y + h > z.y0) return true;
  for (const s of lv.saws) {
    const cx = Math.max(x - w / 2, Math.min(x + w / 2, s.x)), cy = Math.max(y, Math.min(y + h, s.y));
    if (Math.hypot(cx - s.x, cy - s.y) < s.r) return true;
  }
  return false;
}

/** Physics for a body that moves on its own (the hero, or a follower that lost the line). */
function physics(st, b, w, h) {
  const lv = st.lv;
  // Ride a moving platform.
  if (b.grounded && b.sup) { const s = solidById(lv, b.sup); if (s && s.kind === "mover" && active(s)) { b.x += s.mx; b.y = s.y1; } }
  b.x += b.vx * DT;
  let s = overlapsSolid(lv, b.x, b.y, w, h, true);
  if (s) { b.x = b.vx > 0 ? s.x0 - w / 2 - 1e-3 : s.x1 + w / 2 + 1e-3; b.vx = 0; b.blocked = true; } else b.blocked = false;
  const y0 = b.y;
  b.vy = Math.max(-MAX_FALL, b.vy - G * DT);
  if (b.grounded && b.vy < 0) b.vy = 0;
  b.y += b.vy * DT;
  b.grounded = false;
  if (b.vy <= 0) {
    // Land on anything whose top we passed (moving platforms only from above).
    for (const q of lv.solids) {
      if (!active(q) || b.x + w / 2 <= q.x0 + 0.02 || b.x - w / 2 >= q.x1 - 0.02) continue;
      if (y0 >= q.y1 - 0.05 - (q.kind === "mover" ? Math.max(0, -q.my) : 0) && b.y <= q.y1 + 0.02) { b.y = q.y1; b.vy = 0; b.grounded = true; b.sup = q.id; break; }
    }
    if (!b.grounded) { const u = supportUnder(lv, b.x, b.y, w, 0.02); if (u && b.vy === 0) { b.grounded = true; b.sup = u.id; b.y = u.y1; } }
  } else {
    s = overlapsSolid(lv, b.x, b.y, w, h, true);
    if (s) { b.y = s.y0 - h; b.vy = 0; }
  }
  if (!b.grounded) b.sup = 0;
}

// ---- a run ----
function newRun(levelNo) {
  const L = LEVELS[levelNo - 1], lv = buildLevel(L);
  const hero = { x: lv.start[0], y: lv.start[1], vx: 0, vy: 0, grounded: true, sup: 0, air: 0, jumpBuf: 0, waiting: false, home: false, dead: false };
  const fs = [];
  // Everyone starts huddled behind the hero; the line strings out as it walks.
  for (let i = 0; i < L.followers; i++) fs.push({ i, mode: "follow", x: lv.start[0] - (i + 1) * 0.07, y: lv.start[1], vx: 0, vy: 0, grounded: true, sup: 0, dx: -(i + 1) * 0.07, dy: 0 });
  const st = { L, lv, level: levelNo, t: 0, n: 0, hero, fs, rec: new Float64Array(KEEP * 7), saved: 0, lost: 0, over: false, won: false, homeT: 0, events: [] };
  const g = supportUnder(lv, hero.x, hero.y, LW, 0.05);
  if (g) { hero.sup = g.id; for (const f of fs) f.sup = g.id; }
  return st;
}

/** The hero's recorded state k steps into the run: [x, y, support, local x on a platform, grounded, vx, vy]. */
function rec(st, k) { const o = (k % KEEP) * 7, r = st.rec; return { x: r[o], y: r[o + 1], sup: r[o + 2], lx: r[o + 3], grounded: r[o + 4] > 0, vx: r[o + 5], vy: r[o + 6] }; }
function base(st, r) {
  if (r.sup) { const s = solidById(st.lv, r.sup); if (s && s.kind === "mover") return [s.x0 + r.lx, s.y1]; }
  return [r.x, r.y];
}

/** One fixed step. input: { wait, jump } (jump: the player tapped this step). */
function stepRun(st, input) {
  if (st.over) return;
  const lv = st.lv, h = st.hero;
  st.t += DT;
  worldAt(st, st.t);
  // ---- the hero ----
  if (!h.dead) {
    if (input && input.jump) h.jumpBuf = 0.12;
    h.waiting = h.home || !!(input && input.wait);
    const want = h.waiting ? 0 : RUN;
    h.vx += Math.max(-ACCEL * DT, Math.min(ACCEL * DT, want - h.vx));
    if (h.grounded) h.air = 0; else h.air += DT;
    if (h.jumpBuf > 0) {
      h.jumpBuf -= DT;
      if (!h.home && (h.grounded || h.air < COYOTE)) { h.vy = JUMP_V; h.grounded = false; h.air = COYOTE; h.jumpBuf = 0; st.events.push({ e: "jump", who: -1 }); }
    }
    const was = h.grounded;
    physics(st, h, LW, LH);
    if (!was && h.grounded) st.events.push({ e: "land", who: -1 });
    if (h.y < KILL_Y || hazardHit(st, h.x, h.y, LW * 0.8, LH * 0.85)) { h.dead = true; st.over = true; st.won = false; st.events.push({ e: "heroDown", x: h.x, y: h.y }); }
    if (!h.home && h.x >= lv.goalX && h.grounded) { h.home = true; st.events.push({ e: "heroHome", x: h.x, y: h.y }); }
  }
  // Record the hero's step.
  const o = (st.n % KEEP) * 7, R = st.rec;
  const sup = h.grounded ? h.sup : 0, ss = sup ? solidById(lv, sup) : null;
  R[o] = h.x; R[o + 1] = h.y; R[o + 2] = sup; R[o + 3] = ss && ss.kind === "mover" ? h.x - ss.x0 : 0; R[o + 4] = h.grounded ? 1 : 0; R[o + 5] = h.vx; R[o + 6] = h.vy;
  // ---- the followers ----
  for (const f of st.fs) {
    if (f.mode === "dead" || f.mode === "home") continue;
    const k = st.n - (f.i + 1) * GAP;
    if (f.mode === "follow") {
      if (k < 0) continue;   // not its turn yet: it waits behind the start
      const r = rec(st, k), rp = k > 0 ? rec(st, k - 1) : r;
      const b0 = base(st, r);
      if (k > 0 && r.sup !== rp.sup) {
        // The hero changed what it stood on: keep this follower's own motion smooth from where it is.
        let cx = 0, cy = 0;
        const fsup = f.sup ? solidById(lv, f.sup) : null;
        if (fsup && fsup.kind === "mover") { cx = fsup.mx; cy = fsup.my; }
        const px = f.x + (r.x - rp.x) + cx, py = f.y + (r.y - rp.y) + cy;
        f.dx = px - b0[0]; f.dy = py - b0[1];
      }
      let x = b0[0] + f.dx, y = b0[1] + f.dy;
      if (r.grounded) {
        const s = supportUnder(lv, x, y, FW, 0.22);
        if (!s) { f.mode = "fall"; f.x = x; f.y = y; f.vx = r.vx; f.vy = 0; f.grounded = false; f.sup = 0; st.events.push({ e: "slip", who: f.i }); }
        else {
          y = s.y1; f.dy = y - b0[1];
          // Off the hero's exact path (after a lift or a landing): walk back onto it, never off an edge.
          if (f.dx !== 0) {
            const step = 3 * DT, ndx = Math.abs(f.dx) <= step ? 0 : f.dx - Math.sign(f.dx) * step;
            if (supportUnder(lv, b0[0] + ndx, y, FW, 0.05)) { f.dx = ndx; x = b0[0] + f.dx; }
          }
          if (!f.grounded) st.events.push({ e: "land", who: f.i });
          f.x = x; f.y = y; f.grounded = true; f.sup = s.id; f.vx = r.vx;
        }
      } else {
        if (f.grounded && r.vy > 0) st.events.push({ e: "jump", who: f.i });
        if (overlapsSolid(lv, x, y, FW, FH, true)) { f.mode = "fall"; f.vx = 0; f.vy = Math.min(0, r.vy); f.grounded = false; f.sup = 0; st.events.push({ e: "bonk", who: f.i }); }
        else { f.x = x; f.y = y; f.grounded = false; f.sup = 0; f.vx = r.vx; f.vy = r.vy; }
      }
    } else if (f.mode === "fall") {
      f.vx *= 1 - DT * 0.5;
      const was = f.grounded;
      physics(st, f, FW, FH);
      if (f.grounded) {
        f.vx = 0;
        if (!was) st.events.push({ e: "land", who: f.i });
        // Back on the hero's path? Rejoin the line.
        if (k >= 0) { const r = rec(st, k); if (r.grounded && r.sup === f.sup) { const b0 = base(st, r); f.dx = f.x - b0[0]; f.dy = 0; f.mode = "follow"; } }
      }
    }
    if (f.mode !== "dead" && (f.y < KILL_Y || hazardHit(st, f.x, f.y, FW * 0.8, FH * 0.85))) { f.mode = "dead"; st.lost++; st.events.push({ e: "lost", who: f.i, x: f.x, y: f.y, fell: f.y < KILL_Y }); continue; }
    if (f.mode === "follow" && f.grounded && f.x >= lv.goalX) { f.mode = "home"; st.saved++; st.events.push({ e: "saved", who: f.i, x: f.x, y: f.y }); }
  }
  // ---- crates, plates and gates ----
  const standers = [];
  if (!h.dead && h.grounded) standers.push(h);
  for (const f of st.fs) if ((f.mode === "follow" || f.mode === "fall") && f.grounded) standers.push(f);
  for (const c of lv.crumbles) {
    if (c.state === "solid") { if (standers.some((b) => b.sup === c.id)) { c.state = "shake"; c.timer = 0; st.events.push({ e: "creak", id: c.id }); } }
    else if (c.state === "shake") { c.timer += DT; if (c.timer >= CRUMBLE_T) { c.state = "gone"; c.timer = 0; st.events.push({ e: "crumble", id: c.id, x: c.x0 + 0.5, y: c.y0 + 0.5 }); } }
    else {
      // Back after a while, unless someone is in the way.
      c.timer += DT;
      const inWay = [h, ...st.fs].some((b) => !b.dead && b.mode !== "dead" && b.x + 0.3 > c.x0 && b.x - 0.3 < c.x1 && b.y < c.y1 + 0.2 && b.y > c.y0 - 0.6);
      if (c.timer >= CRUMBLE_BACK && !inWay) { c.state = "solid"; c.timer = 0; st.events.push({ e: "crateBack", id: c.id }); }
    }
  }
  lv.plates.forEach((p, i) => {
    let on = 0;
    for (const b of standers) if (b.x > p.x0 - 0.15 && b.x < p.x1 + 0.15 && Math.abs(b.y - (p.y)) < 0.05) on++;
    if (on !== p.on) { p.on = on; st.events.push({ e: "plate", i, on }); }
    if (!p.open && on >= p.need) { p.open = true; const d = lv.doors[i]; if (d) d.open = true; st.events.push({ e: "open", i }); }
  });
  st.n++;
  // ---- the end ----
  if (h.home) {
    st.homeT += DT;
    const busy = st.fs.some((f) => f.mode === "follow" || (f.mode === "fall" && !f.grounded));
    if (!busy || st.homeT > 12) {
      for (const f of st.fs) if (f.mode === "fall" || f.mode === "follow") { f.mode = "dead"; st.lost++; st.events.push({ e: "lost", who: f.i, x: f.x, y: f.y, stranded: true }); }
      st.over = true; st.won = st.saved >= st.L.need;
      st.events.push({ e: "done" });
    }
  }
  if (st.t > 240 && !st.over) { st.over = true; st.won = false; }
}

/** Stars: everyone home 3; all but a quarter 2; enough to pass 1. */
function starsFor(saved, total, need) {
  if (saved >= total) return 3;
  if (saved >= Math.max(need, total - Math.ceil(total / 4))) return 2;
  return saved >= need ? 1 : 0;
}

/** A copy of a run (for look-ahead and the tests' search). */
function cloneRun(st) {
  const lv = st.lv;
  const solids = lv.solids.map((s) => Object.assign({}, s));
  const byId = new Map(solids.map((s) => [s.id, s]));
  const lv2 = Object.assign({}, lv, {
    solids, crumbles: lv.crumbles.map((c) => byId.get(c.id)), doors: lv.doors.map((d) => byId.get(d.id)), movers: lv.movers.map((m) => byId.get(m.id)),
    plates: lv.plates.map((p) => Object.assign({}, p)), saws: lv.saws.map((s) => Object.assign({}, s)),
  });
  return Object.assign({}, st, { lv: lv2, hero: Object.assign({}, st.hero), fs: st.fs.map((f) => Object.assign({}, f)), rec: st.rec.slice(), events: [] });
}
`;

/** Lines (r run, w wait, j jump per 9 steps) that save every blob on levels 1-6: the feed preview plays them. */
export const FOLLOW_DEMO_LINES = [
  'rrrrrrrrrrrrjrrrrrrrrrjrrrrrrrrrjrrrrrrrrrrrjrrrrrjwwwrrjrrrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrwwwwwwwwwwwwwwwwwwwjrrrrrrrrrrrrrjrrrrrrrrrrrjrrrrrrrrrrrrrjrrrrrrrrrwwwwwwwwwwwwwwwwwjrrrrrrrrrrrrrrrrrjrwrrrrrrrrrr',
  'rrrrrrrrjrrrrrrrrrjrrrrrrrrrrrrrrrrrrrrrrwwrrrrrrrrrrrrrrrrrrjrrrrrrrrrrrjrrrrrrrrrjrwrrrrrrrrrr',
  'rrrrrrrrrrrrrrjrrrrrrrrwwwwwwwjrrrrjwwrwwwrwwrwwwwwwwwwwwwwjrrrrjrrrrjrrrrrrrjrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrjrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrjrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrwwwrrrrrrrrrjrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrjrrrrrrrrrrrrrwwwrrrrrrrrrrrrrrrrrrrrrrrrrrjrrrrjrrrrrrrrrrrrr',
];

export const FOLLOW_PLAY_SOURCE = FOLLOW_CORE + MEDALS_JS + `
// ---- drawing a level ----
const HOLD = 0.16;                 // a press longer than this is "wait"
// The feed's preview card (Swipe & Play) plays one of the first levels by itself, along a found line
// (one letter per 9 steps: r run, w wait, j jump) that brings every blob home.
const DEMO_LINES = ${JSON.stringify(FOLLOW_DEMO_LINES)};
const feedMode = (game) => (game.feed ? game.feed.mode : null);
const TINTS = ["#FFD84D", "#FF8A5C", "#7FE07F", "#6EC8FF", "#C69BFF", "#FF7FBF", "#FFFFFF", "#9FF0E0"];

function cell(game, name, x, y, list) { const a = game.spawn(name, [x, y, 0]); if (a) list.push(a); return a; }

/** Turns the level map into tiles from the templates. */
function drawLevel(st, game) {
  const lv = st.run.lv, L = st.run.L, rows = L.map, H = rows.length;
  const at = (c, r) => (rows[H - 1 - r] || "")[c] || ".";
  st.tiles = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < lv.W; c++) {
    const ch = at(c, r);
    if (ch === "#") cell(game, at(c, r + 1) === "#" ? "Dirt" : "Grass", c + 0.5, r + 0.5, st.tiles);
    else if (ch === "=") cell(game, "Plank", c + 0.5, r + 0.5, st.tiles);
    else if (ch === "^") cell(game, "Spikes", c + 0.5, r + 0.42, st.tiles);
    else if (ch === "G") { cell(game, "Flag", c + 0.5, r + 0.5, st.tiles); const g = cell(game, "Flag glow", c + 0.5, r + 0.6, st.tiles); if (g) g.setPosition(c + 0.5, r + 0.6, -0.04); }
  }
  // Earth below the bottom row of ground, so pits read as pits.
  for (const s of lv.solids) if (s.kind === "ground" && s.y0 === 0) { const e = game.spawn("Earth", [(s.x0 + s.x1) / 2, -4, -0.05]); if (e) { e.setScale(s.x1 - s.x0, 8, 1); st.tiles.push(e); } }
  st.timedArt = lv.timed.map((z) => { const out = []; for (let i = 0; i < z.cells; i++) { const a = game.spawn("Pop spikes", [z.c + i + 0.5, z.r + 0.42, -0.02]); if (a) out.push(a); } return out; });
  st.crateArt = new Map(); for (const c of lv.crumbles) { const a = game.spawn("Crate", [c.x0 + 0.5, c.y0 + 0.5, 0.01]); if (a) st.crateArt.set(c.id, a); }
  st.moverArt = lv.movers.map((m) => { const out = []; for (let i = 0; i < m.w; i++) { const a = game.spawn("Cloud", [m.x0 + i + 0.5, m.y0 + 0.5, 0.01]); if (a) out.push(a); } return out; });
  st.sawArt = lv.saws.map((s) => game.spawn("Saw", [s.x, s.y, 0.02]));
  st.doorArt = lv.doors.map((d) => { const out = []; for (let y = d.y0; y < d.y1; y++) { const a = game.spawn("Gate block", [d.x0 + 0.5, y + 0.5, 0.01]); if (a) out.push(a); } return out; });
  st.plateArt = lv.plates.map((p) => {
    const pad = game.spawn("Plate", [p.x0 + 0.5, p.y + 0.08, 0.02]);
    const label = game.spawn("Plate label", [p.x0 + 0.5, p.y + 1.6, 0.3]);
    if (label) label.setText("0 / " + p.need);
    return { pad, label };
  });
}

function heroClip(st, me) {
  const h = st.run.hero;
  const want = h.dead ? "jump" : !h.grounded ? "jump" : Math.abs(h.vx) > 0.4 ? "run" : "idle";
  if (want !== st.clip) { st.clip = want; if (me.play) me.play(want); }
}

/** Puts the hero, the blobs, the camera and the backdrop where the run says. */
function placeAll(self, me, game, k) {
  const run = self.run, h = run.hero;
  me.setPosition(h.x, h.y + 0.55, 0.3);
  heroClip(self, me);
  run.fs.forEach((f, i) => {
    const a = self.blobs[i];
    if (!a || f.mode === "dead") return;
    const hop = f.grounded && Math.abs(f.vx) > 0.4 ? Math.abs(Math.sin(run.t * 14 + i)) * 0.08 : 0;
    a.setPosition(f.x - 0.11 * i, f.y + 0.3 + hop, 0.2 - i * 0.01);
    const sy = f.grounded ? 1 : 1.12;
    a.setScale(1 / sy, sy, 1);
  });
  // Camera: the hero a third in from the left, rising with it.
  const cam = game.camera;
  if (cam) {
    const lv = run.lv;
    const cx = Math.max(3.2, Math.min(lv.W - 3.2, h.x + 1.7));
    self.camY += (Math.max(4.9, h.y + 3.9) - self.camY) * Math.min(1, k * 4);
    cam.setPosition(cx, self.camY, 10);
    if (self.back) self.back.setPosition(cx, self.camY, -6);
    for (const c of self.clouds) { const base = c.home; c.setPosition(base[0] + cx * 0.6, base[1] + self.camY * 0.6 - 2.5, -5); }
  }
}

/** What happened this step, made felt: hops, poofs, cheers, gates. */
function reactTo(self, me, game, ev) {
  const run = self.run;
  const who = ev.who === -1 ? null : self.blobs[ev.who];
  if (ev.e === "jump") { if (ev.who === -1) { game.sound("jump", 0.45); game.vibrate(8); } return; }
  if (ev.e === "land") { if (who) game.tween(who, { scale: [1.25, 0.75, 1] }, 0.06, { then: () => game.tween(who, { scale: [1, 1, 1] }, 0.18, { ease: "back" }) }); return; }
  if (ev.e === "slip" || ev.e === "bonk") { if (who) game.popText("!", [who.x, who.y + 0.6, 1], { color: "#C92A2A", size: 0.5, life: 0.5 }); return; }
  if (ev.e === "lost") {
    game.burst([ev.x, ev.y + 0.3, 1], { color: TINTS[ev.who % TINTS.length], color2: "#FFFFFF", count: 18, speed: 3, shape: "dot" });
    if (who) { if (ev.fell) who.hide(); else game.tween(who, { position: [who.x, who.y + 1.6, 0.5], scale: [0.4, 0.4, 1] }, 0.6, { ease: "out", then: () => who.hide() }); }
    game.popText(ev.stranded ? "left behind" : "oh no!", [ev.x, ev.y + 1, 1], { color: "#C92A2A", size: 0.45 });
    game.sound("fail", 0.4); game.vibrate(40); game.shake(0.08, 0.15);
    game.set("lost", run.lost);
    return;
  }
  if (ev.e === "saved") {
    game.burst([ev.x, ev.y + 0.5, 1], { color: "#FFE066", color2: TINTS[ev.who % TINTS.length], count: 16, speed: 3.5, shape: "star", gravity: 4 });
    game.popText("+1", [ev.x, ev.y + 1.2, 1], { color: "#2B7A3A", size: 0.55 });
    game.sound("coin", 0.6); game.vibrate(15);
    game.set("saved", run.saved);
    return;
  }
  if (ev.e === "heroHome") { game.sound("point", 0.7); game.burst([ev.x, ev.y + 1, 1], { color: "#FFFFFF", color2: "#FFE066", count: 20, speed: 3, shape: "star" }); return; }
  if (ev.e === "heroDown") {
    me.hide();
    game.burst([ev.x, ev.y + 0.5, 1], { color: "#FF5A5A", color2: "#FFFFFF", count: 40, speed: 5, shape: "square" });
    game.shake(0.35, 0.4); game.flash("#FF3D3D", 0.3); game.vibrate(120); game.sound("hit", 0.9);
    return;
  }
  if (ev.e === "plate") {
    const art = self.plateArt[ev.i], p = run.lv.plates[ev.i];
    if (art && art.label && !p.open) art.label.setText(ev.on + " / " + p.need);
    if (ev.on > 0 && !p.open) game.sound("click", 0.5);
    return;
  }
  if (ev.e === "open") {
    const art = self.plateArt[ev.i], p = run.lv.plates[ev.i];
    if (art && art.label) { art.label.setText("OPEN!"); art.label.setColor("#7FE07F"); }
    if (art && art.pad) art.pad.setColor("#7FE07F");
    for (const a of self.doorArt[ev.i] || []) game.tween(a, { position: [a.x, a.y + 4, a.position[2]] }, 0.6, { ease: "in", then: () => a.hide() });
    game.sound("clear", 0.8); game.shake(0.15, 0.3); game.vibrate(40); game.postPulse({ bloom: 0.5 }, 0.5);
    game.burst([p.x0 + 0.5, p.y + 0.5, 1], { color: "#7FE07F", color2: "#FFFFFF", count: 24, speed: 4, shape: "star" });
    return;
  }
  if (ev.e === "crumble") { game.burst([ev.x, ev.y, 1], { color: "#C98D55", color2: "#7A4A2A", count: 14, speed: 3, shape: "square", gravity: 10 }); game.sound("smash", 0.4); return; }
}

/** The level is over: stars, saving, a cheer or a groan, then the results. */
function endRun(self, me, game) {
  self.ended = true;
  const run = self.run, L = run.L;
  const stars = run.won ? starsFor(run.saved, L.followers, L.need) : 0;
  if (run.won) recordStars(game, run.level, stars, LEVELS.length);
  game.set("stars", stars); game.set("won", run.won); game.set("canNext", run.won && run.level < LEVELS.length);
  game.set("saved", run.saved); game.set("lost", run.lost);
  const title = !run.won ? (run.hero.dead ? "Ouch! Try again" : "Too few made it") : stars === 3 ? "Everyone made it!" : "Level clear!";
  game.set("resultTitle", title);
  if (run.won) { game.sound("cheer", 0.8); game.postPulse({ bloom: 0.8 }, 1); for (let k = 0; k < 5; k++) game.wait(k * 0.15, () => game.burst([run.lv.goalX + game.random(-1.5, 1.5), 3 + game.random(0, 2), 1], { color: game.pick(TINTS), color2: "#FFFFFF", count: 24, speed: 4, shape: "star" })); }
  else game.sound("over", 0.7);
  game.wait(run.won ? 1.4 : 1.1, () => game.showScreen("Results"));
}

behaviour("Follow the leader", {
  settings: { replay: "" },
  start(me, game) {
    // The feed's preview plays a random one of the first levels along its demo line.
    if (feedMode(game) === "preview") { const k = Math.floor(game.random(0, DEMO_LINES.length)) % DEMO_LINES.length; game.set("level", k + 1); this.replay = DEMO_LINES[k]; }
    const n = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(game.get("level") || 1))));
    this.run = newRun(n);
    this.acc = 0; this.press = -1; this.tap = false; this.ended = false; this.clip = ""; this.camY = 4.9;
    drawLevel(this, game);
    // The followers: orange blobs and green slimes, taking turns in the line.
    this.blobs = this.run.fs.map((f, i) => game.spawn(i % 2 ? "Slime" : "Blob", [f.x, f.y + 0.31, 0.2 - i * 0.01]));
    this.back = game.find("Forest");
    this.clouds = game.byTag("cloud");
    const L = this.run.L;
    game.set("levelName", n + " · " + L.name);
    game.set("saved", 0); game.set("lost", 0); game.set("total", L.followers); game.set("need", L.need);
    game.set("won", false); game.set("canNext", false); game.set("stars", 0);
    // Dark words: the theme draws a white outline. Ahead of the hero, as the view runs past them.
    game.popText("Level " + n, [this.run.hero.x + 4.6, 5.6, 1], { color: "#3B2A1A", size: 0.8, life: 1.4 });
    game.popText("Bring " + L.followers + " home", [this.run.hero.x + 4.6, 4.8, 1], { color: "#C2410C", size: 0.5, life: 1.4 });
    placeAll(this, me, game, 1);
  },

  update(me, game, dt) {
    const run = this.run;
    // Fixed steps: the same moves every time, at any frame rate.
    this.acc += Math.min(dt, 0.1);
    const held = this.press >= 0 ? game.time - this.press : 0;
    while (this.acc >= DT && !run.over) {
      this.acc -= DT;
      // A recorded line (settings: replay) plays itself: one letter per 9 steps, r run, w wait, j jump.
      const a = this.replay ? this.replay[Math.floor(run.n / 9)] || "r" : "";
      const input = a ? { wait: a === "w", jump: a === "j" && run.n % 9 === 0 } : { wait: held > HOLD, jump: this.tap };
      stepRun(run, input);
      this.tap = false;
      for (const ev of run.events) reactTo(this, me, game, ev);
      run.events.length = 0;
    }
    // Moving parts.
    const lv = run.lv;
    lv.movers.forEach((m, i) => this.moverArt[i].forEach((a, j) => a.setPosition(m.x0 + j + 0.5, m.y0 + 0.5, 0.01)));
    lv.saws.forEach((s, i) => { const a = this.sawArt[i]; if (a) a.setPosition(s.x, s.y, 0.02); });
    lv.timed.forEach((z, i) => { const up = timedUp(z, run.t); for (const a of this.timedArt[i]) a.setPosition(a.x, z.r + (up ? 0.42 : -0.05), -0.02); });
    for (const c of lv.crumbles) {
      const a = this.crateArt.get(c.id);
      if (!a) continue;
      if (c.state === "gone") { if (a.visible) a.hide(); continue; }
      if (!a.visible) a.show();
      const j = c.state === "shake" ? (Math.random() - 0.5) * 0.08 * (0.4 + c.timer / CRUMBLE_T) : 0;
      a.setPosition(c.x0 + 0.5 + j, c.y0 + 0.5, 0.01);
    }
    placeAll(this, me, game, dt);
    if (run.over && !this.ended) endRun(this, me, game);
  },


  on: {
    pointerDown(me, game) { if (feedMode(game) !== "preview") this.press = game.time; },
    pointerUp(me, game, p) {
      // A short press is a tap: jump. A long one was a wait, which ends now. A release the feed took
      // (a vertical swipe to the next game) is no tap.
      if (this.press >= 0 && game.time - this.press <= HOLD + 0.06 && !(p && p.cancelled)) this.tap = true;
      this.press = -1;
    },
  },
});
`;

// ---------- scenes ----------

const SKY = '#9ED8F5';
const SOFT_POST: PostSettings = { enabled: true, bloom: 0.25, bloomThreshold: 0.85, vignette: 0.28, saturation: 1.12, contrast: 1.04, brightness: 1.03, fringing: 0, sharpen: 0.15 };
export const FOLLOW_NAMES = ['First Steps', 'On the Beat', 'Gather Round', 'Lift Off', 'Crumbly', 'Saw Lane', 'Two Keys', 'Elevator', 'Crumble Run', 'Clockwork', 'Sky Ferry', 'Grand Parade'];

function sideScene(name: string, camY = 4.25): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: SKY, horizon: SKY };
  s.gravity = 0;
  s.floorY = null;
  s.post = { ...SOFT_POST };
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [3.3, camY, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 7, near: 0.1, far: 60, clearColor: SKY, main: true };
  cam.about = 'A side view 14 m tall. The play script keeps the hero a quarter in from the left.';
  return s;
}

function hidden(o: SceneObject, about: string, tags: string[] = []): SceneObject { o.visible = false; o.about = `Template: ${about}`; o.tags = tags; o.ignoreTaps = true; return o; }

/** A flat see-through disc facing the camera (a cylinder turned to face +z), `d` across. */
function glowDisc(name: string, pos: [number, number, number], d: number, color: string, opacity: number): SceneObject {
  const o = newObject('primitive', name, pos);
  o.scale = [d, 0.04, d];
  o.rotation = [90, 0, 0];
  o.render = { primitive: 'cylinder', material: { color, gloss: 0.2, unlit: true, opacity }, castShadows: false, receiveShadows: false };
  o.physics = { ...defaultPhysics('none', 'box'), lockZ: true, lockRotation: true };
  return o;
}

/** A saw blade: three turned squares and a hub in a group that spins. */
function saw(name: string, visible: boolean): SceneObject[] {
  const g = newObject('group', name, [0, -30, 0]);
  g.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: -300, axis: 'z' })];
  g.visible = visible;
  g.ignoreTaps = true;
  const parts = [0, 30, 60].map((r, k) => { const q = sprite(`${name} tooth ${k + 1}`, [0, 0, k * 0.001], 0.7, 0.7, { color: '#B8C0CC', parent: g.id, rot: r }); q.ignoreTaps = true; return q; });
  const hub = sprite(`${name} hub`, [0, 0, 0.01], 0.34, 0.34, { color: '#59606B', parent: g.id, rot: 45 });
  return [g, ...parts, hub];
}

export function followMeProject(): Project {
  const p = newProject('Follow Me', '2d');
  p.example = 'followme';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'candy', primary: '#FF7A59', accent: '#FFD84D', text: '#3B2A1A', panel: 'rgba(255,250,240,0.94)', radius: 18 };
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('saved', 0), newVariable('lost', 0), newVariable('total', 3), newVariable('need', 1),
  ];

  const play = newScript('Follow the leader', 'developer', FOLLOW_PLAY_SOURCE);
  play.settings = [{ key: 'replay', label: 'Play a recorded line (r run, w wait, j jump per 0.15 s)', value: '' }];
  play.steps = [
    'Read the level map and lay it out in tiles: grass and dirt, spikes, beat spikes, crates that crumble, cloud lifts, saws, plates with their gates, the flag.',
    'The hero runs right by itself. Tap to jump; hold to wait. Everything moves in fixed steps so a level plays the same every time.',
    'Each blob replays the hero\'s path a quarter second after the one in front, riding what it stands on. If the world changed since the hero passed (a lift moved on, a crate fell, spikes popped up) it slips, falls or is lost.',
    'A gate opens when enough of you stand on its plate at once. The level ends when the hero reaches the flag and the line is home or lost.',
    'Stars for blobs saved: all of them 3, nearly all 2, enough to pass 1. Keep the best and show the results.',
  ];
  const picker = levelSelectScript(12, 'Play');
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Play HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Home {saved} / {total}', anchor: 'top', align: 'center', size: 'big', color: '#3B2A1A' }),
    el({ type: 'text', text: 'lost {lost} · need {need}', anchor: 'top', align: 'center', size: 'small', color: '#3B2A1A' }),
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'center', size: 'small', color: '#3B2A1A' }),
    el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Tap to jump · hold to wait', anchor: 'bottom', size: 'small', color: '#3B2A1A', showWhen: { name: 'level', op: 'lte', value: 2 } }),
  ];
  const pause = pauseScreen('rgba(255,244,228,0.9)', [el({ type: 'text', text: '{levelName} · home {saved} / {total}', anchor: 'center', color: '#7A5A3A' })]);
  const results = resultsScreen('rgba(255,244,228,0.88)', '#FFB300', '#CDB9A0', [
    el({ type: 'text', text: 'Home {saved} of {total}', anchor: 'center', size: 'big', color: '#FF7A59' }),
    el({ type: 'text', text: '{need} needed to pass', anchor: 'center', size: 'small', color: '#7A5A3A', showWhen: { name: 'won', op: 'eq', value: false } }),
  ]);
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'Follow', anchor: 'top', size: 'huge', color: '#FF7A59' }),
    el({ type: 'text', text: 'Me!', anchor: 'top', size: 'huge', color: '#FFB300' }),
    el({ type: 'text', text: 'Lead the line home. Tap to jump, hold to wait.', anchor: 'top', size: 'small', color: '#3B2A1A' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {starsTotal} / 36', anchor: 'bottom', size: 'small', color: '#3B2A1A' }),
  ];
  const levelsScreen = newScreen('Levels screen', 'hud');
  levelsScreen.elements = [
    el({ type: 'button', text: '‹ Back', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'Levels', anchor: 'top', align: 'center', size: 'big', color: '#3B2A1A' }),
    el({ type: 'text', text: '★ {starsTotal}/36', anchor: 'top', align: 'right', color: '#B07A00' }),
    el({ type: 'text', text: 'Save every blob for three stars', anchor: 'bottom', size: 'small', color: '#3B2A1A' }),
  ];
  p.screens = [hud, pause, results, titleScreen, levelsScreen];

  // ---- art ----
  const forestId = packImage(p, 'bg-forest');
  const blob = libraryArt(ART.runnerHero);
  const cloudArt = libraryArt(ART.runnerCloud);
  p.assets.push(blob, cloudArt);
  const forest = () => { const f = sprite('Forest', [3.3, 4.25, -6], 14.4 * (540 / 960), 14.4, { asset: forestId }); f.ignoreTaps = true; f.about = 'The forest picture behind everything; the play script keeps it behind the camera.'; return f; };
  const skyClouds = () => [[-2, 8.6, 2.2], [5, 9.6, 1.6], [11, 8.2, 2], [18, 9.4, 1.4], [25, 8.8, 2.1]].map(([x, y, s], i) => {
    const c = sprite(`Sky cloud ${i + 1}`, [x, y, -5], s * 1.65, s, { asset: cloudArt.id, tags: ['cloud'] });
    c.ignoreTaps = true;
    return c;
  });

  // ---- play ----
  const scene = sideScene('Play', 4.9);
  scene.about = 'One level at a time: the Hero\'s script reads the level\'s map and spawns its tiles from the hidden templates.';
  scene.hud = [hud.id];
  const hero = animSprite(p, 'Hero', [1.5, 1.55, 0.3], 1.1, [{ name: 'idle', anim: 'hero-idle' }, { name: 'run', anim: 'hero-run' }, { name: 'jump', anim: 'hero-jump' }], { tags: ['player'], about: 'The hero you lead with. Its script runs the level.' });
  hero.behaviours = [newBehaviour('script', play.id, play.name, {})];
  const tile = (name: string, id: string, h = 1, o: Parameters<typeof sprite>[4] = {}) => hidden(sprite(name, [0, -30, 0], 1.02, h, { asset: packImage(p, id), batch: true, ...o }), `a ${name.toLowerCase()} tile.`);
  const templates: SceneObject[] = [
    tile('Grass', 'tiles-grass-block'), tile('Dirt', 'tiles-dirt-block'), tile('Plank', 'tiles-plank-block'),
    tile('Spikes', 'tiles-spikes', 0.86), tile('Pop spikes', 'tiles-spikes', 0.86), tile('Crate', 'tiles-crate'),
    tile('Cloud', 'tiles-cloud-platform'), tile('Gate block', 'tiles-stone-block'),
    hidden(sprite('Flag', [0, -30, 0], 1.2, 1.2, { asset: packImage(p, 'tiles-goal-flag') }), 'the goal flag.'),
    hidden(glowDisc('Flag glow', [0, -30, -0.05], 2.2, '#FFF6C8', 0.4), 'a soft round glow behind the flag.'),
    hidden(sprite('Earth', [0, -30, -0.05], 1, 1, { color: '#6B4426', batch: true }), 'the earth under the ground (stretched).'),
    hidden(sprite('Plate', [0, -30, 0], 0.9, 0.16, { color: '#FF7A59' }), 'a pressure plate.'),
    hidden(sprite('Blob', [0, -30, 0], 0.7, 0.61, { asset: blob.id }), 'a blob follower.', ['follower']),
    hidden(animSprite(p, 'Slime', [0, -30, 0], 0.56, [{ name: 'hop', anim: 'slime-hop' }]), 'a slime follower (hops as it goes).', ['follower']),
    ...saw('Saw', false),
  ];
  const label = words('Plate label', '0 / 3', [0, -30, 0.3], 0.42, '#3B2A1A');
  label.visible = false;
  templates.push(label);
  scene.objects.push(forest(), ...skyClouds(), ...templates, hero);
  scene.rules = [saveRule()];

  // ---- title: a hero and four blobs idle on a hill ----
  const title = sideScene('Title');
  title.about = 'The title: the hero and a line of blobs on a little hill.';
  title.hud = [titleScreen.id];
  const tHero = animSprite(p, 'Title hero', [1.6, 1.55, 0.3], 1.3, [{ name: 'idle', anim: 'hero-idle' }]);
  const hill: SceneObject[] = [];
  for (let c = -1; c < 9; c++) hill.push(sprite(`Hill ${c + 2}`, [c + 0.5, 0.5, 0], 1.02, 1, { asset: packImage(p, 'tiles-grass-block'), batch: true }));
  const tBlobs = [0, 1, 2, 3].map((i) => {
    const at: [number, number, number] = [0.4 - i * 0.75 + 4.6, 1.31, 0.2];
    const b = i % 2 ? animSprite(p, `Title slime ${i + 1}`, [at[0], 1.28, 0.2], 0.56, [{ name: 'hop', anim: 'slime-hop' }]) : sprite(`Title blob ${i + 1}`, at, 0.7, 0.61, { asset: blob.id });
    b.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 1.1 + i * 0.13 })];
    return b;
  });
  const titleEarth = sprite('Title earth', [4, -3.5, -0.05], 12, 8, { color: '#6B4426' });
  const tFlag = sprite('Title flag', [7.2, 1.6, 0], 1.2, 1.2, { asset: packImage(p, 'tiles-goal-flag') });
  title.objects.push(forest(), ...skyClouds(), titleEarth, ...hill, tHero, ...tBlobs, tFlag);
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- levels ----
  const levels = sideScene('Levels');
  levels.about = 'Pick a level: twelve wooden tiles with their stars; a level opens when the one before has a star.';
  levels.hud = [levelsScreen.id];
  const star = packImage(p, 'items-star'), empty = packImage(p, 'interface-empty-star'), lock = packImage(p, 'interface-lock');
  const grid = levelGrid({ count: 12, cols: 3, cell: 2.1, tile: 1.85, top: 8.2, panel: { asset: packImage(p, 'interface-wooden-panel') }, numberColor: '#FFFFFF', star, empty, lock });
  for (const o of grid) if (o.name.startsWith('Tile ') && /^Tile \d+$/.test(o.name)) o.position = [o.position[0] + 3.3, o.position[1], 0];
  levels.objects.push(forest(), ...grid, levelSelectRunner(picker, 12, 'Play'));
  levels.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [title, levels, scene];
  p.start = title.id;
  return p;
}
