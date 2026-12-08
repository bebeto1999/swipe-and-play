/**
 * Sneaky Level: a precise little platformer where every level is out to get you. Hold ◀ ▶ to run and
 * JUMP to jump (a short tap hops, a hold jumps high); reach the door. But the floor drops away when
 * you come near, spikes pop out of plain ground, blocks fall from the ceiling, a bridge sinks, the
 * door runs off when you reach for it, a solid-looking floor is not there at all and halfway through a
 * level your controls swap sides. You die a lot: respawn is instant, the level resets, the skull
 * counter goes up, and stars are for how few deaths it took. Twelve short levels.
 *
 * Built the way a studio user would: the levels are text maps plus a list of traps (what they do,
 * which cells, what sets them off); one developer script lays a level out from hidden templates
 * (stone and brick tiles, spikes and the door from the asset pack, the animated hero), drives the
 * three thumb pads at the bottom of the view (two thumbs at once), animates the traps and makes every
 * death felt. The movement and every trap are a plain fixed-step simulation (SNEAKY_CORE) that the
 * tests also run: a recorded line of inputs beats each level without dying. Level select, saving,
 * pause and results come from the shared level kit.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { MEDALS_JS, act, animSprite, el, levelGrid, levelSelectRunner, levelSelectScript, packImage, pauseScreen, progressVariables, resultsScreen, rule, saveRule, sprite, when, words } from '../levelkit';

// ---------- levels as data ----------

/**
 * A trap. `cells` is the map letter of its cells; it goes off when the hero is inside `zone`
 * ([x from, x to), optional ymin / ymax on its feet), stands on one of its cells (`step`), or comes
 * within `near` metres of the door (door traps); `delay` seconds later it acts.
 *   fall    the cells (they look like ground) drop away
 *   vanish  each cell crumbles `delay` seconds after the hero first stands on it
 *   shift   the cells slide by (dx, dy) at `speed`, and come back `back` seconds later (if given)
 *   drop    ceiling blocks fall, crushing what is under them, and land on the ground below
 *   pop     hidden spikes jump out of the floor
 *   slide   spikes slide along by `vx` m/s for `dist` metres
 *   appear  a block appears out of nowhere
 *   fake    looks like ground, is not (no trigger)
 *   door    the exit runs to the next cell in `to` (one move per trigger)
 *   flip    ◀ and ▶ swap
 */
export interface TrapSpec {
  kind: 'fall' | 'vanish' | 'shift' | 'drop' | 'pop' | 'slide' | 'appear' | 'fake' | 'door' | 'flip';
  cells?: string; zone?: [number, number]; ymin?: number; ymax?: number; step?: boolean; near?: number; delay?: number;
  dx?: number; dy?: number; speed?: number; back?: number; vx?: number; dist?: number; to?: Array<[number, number]>;
}
/** Rows of text, top row first; each character is a 1 m cell: # ground, ^ spikes, S start, E door, a-z trap cells. */
export interface LevelSpec { name: string; hint: string; map: string[]; traps: TrapSpec[] }

export const SNEAKY_LEVELS: LevelSpec[] = [
  { name: 'Easy Does It', hint: 'Floors are not your friends.', map: [
    '......................',
    '......................',
    '......................',
    '......................',
    '......................',
    '.S........^.........E.',
    '#######..#####aa######',
  ], traps: [{ kind: 'fall', cells: 'a', zone: [11.5, 13], delay: 0.1 }] },
  { name: 'Pop Quiz', hint: 'The ground is hiding something.', map: [
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '.S.......cc....d......E.',
    '########################',
  ], traps: [{ kind: 'pop', cells: 'c', zone: [6.5, 7.5] }, { kind: 'pop', cells: 'd', zone: [11.8, 12.8], delay: 0.05 }] },
  { name: 'Shy Door', hint: 'It does not want to be opened.', map: [
    '........................',
    '........................',
    '........................',
    '..###...................',
    '......##................',
    '.S.......#.......E.c....',
    '########################',
  ], traps: [{ kind: 'door', near: 2.2, to: [[3, 4], [21, 1]] }, { kind: 'pop', cells: 'c', zone: [15.5, 16.5] }] },
  { name: 'Heads Up', hint: 'Look up once in a while.', map: [
    '........................',
    '........................',
    '......###########.......',
    '........dd....hh........',
    '........................',
    '.S....................E.',
    '########################',
  ], traps: [{ kind: 'drop', cells: 'd', zone: [6.8, 7.6] }, { kind: 'drop', cells: 'h', zone: [11.6, 12.4] }] },
  { name: 'Bridge Out', hint: 'Patience is a bridge.', map: [
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '.S..............c.....E.',
    '########ggggg###########',
  ], traps: [{ kind: 'shift', cells: 'g', zone: [6.2, 7.2], dx: 0, dy: -4, speed: 9, back: 1.2 }, { kind: 'pop', cells: 'c', zone: [13.5, 14.5] }] },
  { name: 'Trust Issues', hint: 'Not everything that looks solid is.', map: [
    '........................',
    '........................',
    '........................',
    '........................',
    '............bbbb........',
    '.S.........^^^^^^.....E.',
    '#######ff###############',
  ], traps: [{ kind: 'fake', cells: 'f' }, { kind: 'vanish', cells: 'b', delay: 0.28 }] },
  { name: 'Slider', hint: 'Spikes have legs here.', map: [
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    '.Sk...............e.....E.',
    '##########################',
  ], traps: [{ kind: 'slide', cells: 'e', zone: [5, 6], vx: -4, dist: 13 }, { kind: 'door', near: 1.5, to: [[13, 1]] }, { kind: 'slide', cells: 'k', zone: [20, 21], vx: 5, dist: 20 }] },
  { name: 'Mirror Mode', hint: 'Left is right. Right is wrong.', map: [
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '.S......^..........^..E.',
    '###############..#######',
  ], traps: [{ kind: 'flip', zone: [9.5, 10.5] }] },
  { name: 'Decoy', hint: 'That door? Up there now.', map: [
    '......................',
    '......................',
    '................###...',
    '................###...',
    '.............aa.###...',
    '.S........##.E..###...',
    '######################',
  ], traps: [{ kind: 'door', near: 1.4, to: [[17, 5]] }, { kind: 'fall', cells: 'a', step: true, delay: 0.5 }] },
  { name: 'Rising Walls', hint: 'Walls grow when you are not looking.', map: [
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    '.S..........w.cc.......E..',
    '###################aa#####',
  ], traps: [{ kind: 'appear', cells: 'w', zone: [9.4, 10.4] }, { kind: 'pop', cells: 'c', zone: [12, 13] }, { kind: 'fall', cells: 'a', zone: [16.5, 17.5], delay: 0.1 }] },
  { name: 'Crumble Run', hint: 'Do not stop. Unless you have to.', map: [
    '............................',
    '............................',
    '............................',
    '............dd.....hh.......',
    '............................',
    '.S........................E.',
    '#####bbbbbbbbbbbbbbbbbb#####',
  ], traps: [{ kind: 'vanish', cells: 'b', delay: 0.3 }, { kind: 'drop', cells: 'd', zone: [10.4, 11.2] }, { kind: 'drop', cells: 'h', zone: [17.2, 18] }] },
  { name: 'Devil\'s Dance', hint: 'Everything at once. Good luck.', map: [
    '..............................',
    '..............................',
    '..............................',
    '..........hh..................',
    '......................###.....',
    '.S.....cc.............###..E..',
    '################aa############',
  ], traps: [
    { kind: 'pop', cells: 'c', zone: [4.5, 5.5] }, { kind: 'drop', cells: 'h', zone: [8.7, 9.5] }, { kind: 'fall', cells: 'a', zone: [13.5, 14.5], delay: 0.05 },
    { kind: 'door', near: 1.6, to: [[23, 3], [28, 1]] }, { kind: 'flip', zone: [22, 25], ymin: 2.9 },
  ] },
];

export const SNEAKY_NAMES = SNEAKY_LEVELS.map((l) => l.name);

// ---------- the simulation (no engine calls; the tests run this too) ----------

export const SNEAKY_CORE = `// ---- Sneaky Level core: maps, the hero's movement, traps, death and the door ----
// A map is rows of text, top row first; cell (c, r) spans x c..c+1, y r..r+1 with r = 0 the bottom row.
// The hero is a box: x is its middle, y its feet.
const DT = 1 / 60;
const RUN = 5, ACCEL = 70, AIR_ACCEL = 45, G = 34, JUMP_V = 12.2, MAX_FALL = 20, COYOTE = 0.08, BUFFER = 0.12, CUT = 0.45;
const HW = 0.28, HH = 0.9, KILL_Y = -2.5, DEATH_PAUSE = 0.55, DROP_G = 60, DOOR_SPEED = 18;
const SOLID = { fall: 1, vanish: 1, shift: 1, drop: 1, fake: 1, appear: 1 };
const LEVELS = ${JSON.stringify(SNEAKY_LEVELS)};

function buildLevel(L) {
  const rows = L.map, H = rows.length, W = rows[0].length;
  const at = (c, r) => (rows[H - 1 - r] || "")[c] || ".";
  const lv = { W, H, ground: [], spikes: [], traps: [], start: [1.5, 1], door: null, doorTrap: null };
  const owner = {};
  (L.traps || []).forEach((t, i) => {
    const tr = Object.assign({}, t, { i, parts: [], state: "idle", timer: 0, ox: 0, oy: 0, vy: 0, idx: 0, lost: false, land: Infinity });
    lv.traps.push(tr);
    if (t.cells) owner[t.cells] = tr;
    if (t.kind === "door") lv.doorTrap = tr;
  });
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const ch = at(c, r);
      if (ch === "#") { if (at(c - 1, r) !== "#") { let e = c; while (at(e + 1, r) === "#") e++; lv.ground.push({ x0: c, x1: e + 1, y0: r, y1: r + 1 }); } }
      else if (ch === "^") lv.spikes.push({ x0: c + 0.18, x1: c + 0.82, y0: r, y1: r + 0.5, c, r });
      else if (ch === "S") lv.start = [c + 0.5, r];
      else if (ch === "E") lv.door = { x: c, y: r, tx: c, ty: r, moving: false };
      else if (owner[ch]) owner[ch].parts.push({ c, r, x0: c, x1: c + 1, y0: r, y1: r + 1, gone: false, t: -1 });
    }
  }
  // Ceiling blocks land on the first ground below them.
  for (const tr of lv.traps) if (tr.kind === "drop") {
    for (const p of tr.parts) { let rr = p.r - 1; while (rr >= 0 && at(p.c, rr) !== "#") rr--; if (rr >= 0) tr.land = Math.min(tr.land, p.r - (rr + 1)); }
  }
  return lv;
}

function solidOn(t, p) {
  if (t.kind === "fake") return false;
  if (t.kind === "vanish") return !p.gone;
  if (t.kind === "fall") return t.state === "idle" || t.state === "armed";
  if (t.kind === "drop") return t.state !== "go" && !t.lost;
  if (t.kind === "appear") return t.state === "done";
  return true;
}

/** Calls fn(x0, x1, y0, y1, trapIndex, partIndex) for every solid now; stops when fn returns true. */
function eachSolid(lv, fn) {
  for (const s of lv.ground) if (fn(s.x0, s.x1, s.y0, s.y1, -1, -1)) return true;
  for (const t of lv.traps) {
    if (!SOLID[t.kind]) continue;
    for (let k = 0; k < t.parts.length; k++) {
      const p = t.parts[k];
      if (solidOn(t, p) && fn(p.x0 + t.ox, p.x1 + t.ox, p.y0 + t.oy, p.y1 + t.oy, t.i, k)) return true;
    }
  }
  return false;
}

function overlapsSolid(lv, x, y, m) {
  return eachSolid(lv, (x0, x1, y0, y1) => x + HW - m > x0 && x - HW + m < x1 && y + HH - m > y0 && y + m < y1);
}

/** Hazard rectangles now: [x0, x1, y0, y1, cause]. */
function hazards(st) {
  const out = [];
  for (const s of st.lv.spikes) out.push([s.x0, s.x1, s.y0, s.y1, "spikes"]);
  for (const t of st.lv.traps) {
    if (t.kind === "pop" && t.state === "done") for (const p of t.parts) out.push([p.c + 0.18, p.c + 0.82, p.r, p.r + 0.5, "spikes"]);
    if (t.kind === "slide") for (const p of t.parts) out.push([p.c + 0.18 + t.ox, p.c + 0.82 + t.ox, p.r, p.r + 0.5, "spikes"]);
    if (t.kind === "drop" && t.state === "go") for (const p of t.parts) out.push([p.x0 + 0.04, p.x1 - 0.04, p.y0 + t.oy, p.y1 + t.oy, "crush"]);
  }
  return out;
}

function newHero(lv) { return { x: lv.start[0], y: lv.start[1], vx: 0, vy: 0, grounded: true, air: 0, buf: 0, rising: false, face: 1, supT: -1, supP: -1 }; }

function newRun(levelNo) {
  const L = LEVELS[levelNo - 1], lv = buildLevel(L);
  return { L, level: levelNo, lv, hero: newHero(lv), t: 0, lifeT: 0, deaths: 0, dead: false, deadT: 0, over: false, won: false, flipped: false, prevJump: false, events: [] };
}

function die(st, cause) {
  if (st.dead || st.over) return;
  st.dead = true; st.deadT = DEATH_PAUSE; st.deaths++;
  st.events.push({ e: "die", cause, x: st.hero.x, y: st.hero.y });
}

/** Back to the start with the level as it was. */
function respawn(st) {
  st.lv = buildLevel(st.L);
  st.hero = newHero(st.lv);
  st.dead = false; st.lifeT = 0; st.flipped = false;
  st.events.push({ e: "respawn" });
}

function triggered(st, t) {
  const h = st.hero;
  if (t.zone && h.x >= t.zone[0] && h.x < t.zone[1] && (t.ymin === undefined || h.y >= t.ymin) && (t.ymax === undefined || h.y <= t.ymax)) return true;
  if (t.step && h.grounded && h.supT === t.i) return true;
  if (t.kind === "door" && st.lv.door && !st.lv.door.moving && t.idx < (t.to || []).length) {
    const d = st.lv.door;
    if (Math.hypot(h.x - (d.x + 0.5), h.y + HH / 2 - (d.y + 0.5)) < (t.near || 2)) return true;
  }
  return false;
}

function updateTraps(st) {
  const lv = st.lv, h = st.hero;
  for (const t of lv.traps) {
    if (t.kind === "vanish") {
      for (let k = 0; k < t.parts.length; k++) {
        const p = t.parts[k];
        if (p.gone) continue;
        if (p.t < 0 && h.grounded && h.supT === t.i && h.supP === k) { p.t = t.delay === undefined ? 0.3 : t.delay; st.events.push({ e: "creak", i: t.i, k }); }
        if (p.t >= 0) { p.t -= DT; if (p.t <= 0) { p.gone = true; st.events.push({ e: "crumble", i: t.i, k, x: p.c + 0.5, y: p.r + 0.5 }); } }
      }
      continue;
    }
    if (t.kind === "fake") continue;
    if (t.state === "idle" && triggered(st, t)) { t.state = "armed"; t.timer = t.delay || 0; }
    if (t.state === "armed") {
      t.timer -= DT;
      if (t.timer > 0) continue;
      t.state = "go";
      st.events.push({ e: "trap", kind: t.kind, i: t.i });
      if (t.kind === "door") {
        const d = lv.door, to = t.to[t.idx];
        st.events.push({ e: "door", from: [d.x, d.y], to: [to[0], to[1]] });
        d.tx = to[0]; d.ty = to[1]; d.moving = true;
      }
    }
    if (t.state !== "go") continue;
    if (t.kind === "fall") { t.vy -= G * DT; t.oy += t.vy * DT; if (t.oy < -14) t.state = "done"; }
    else if (t.kind === "drop") {
      t.vy -= DROP_G * DT; t.oy += t.vy * DT;
      if (isFinite(t.land) && -t.oy >= t.land) { t.oy = -t.land; t.state = "done"; st.events.push({ e: "thud", i: t.i }); }
      else if (t.oy < -14) { t.state = "done"; t.lost = true; }
    } else if (t.kind === "shift") {
      // Out to (dx, dy), wait, back home; whoever stands on it rides along.
      const sp = (t.speed || 6) * DT;
      t.phase = t.phase || "out";
      let gx = t.phase === "back" ? 0 : (t.dx || 0), gy = t.phase === "back" ? 0 : (t.dy || 0);
      if (t.phase === "wait") { t.timer -= DT; if (t.timer <= 0) t.phase = "back"; continue; }
      const ex = gx - t.ox, ey = gy - t.oy, d = Math.hypot(ex, ey);
      const k = d <= sp ? 1 : sp / d, mx = ex * k, my = ey * k;
      t.ox += mx; t.oy += my;
      if (h.grounded && h.supT === t.i) { h.x += mx; h.y += my; }
      if (d <= sp) {
        if (t.phase === "out" && t.back !== undefined) { t.phase = "wait"; t.timer = t.back; }
        else { t.state = "done"; if (t.phase === "back") st.events.push({ e: "shiftBack", i: t.i }); }
      }
    } else if (t.kind === "slide") {
      t.ox += (t.vx || -4) * DT;
      if (Math.abs(t.ox) >= (t.dist || 10)) { t.ox = Math.sign(t.ox) * (t.dist || 10); t.state = "done"; }
    } else if (t.kind === "door") {
      const d = lv.door, ex = d.tx - d.x, ey = d.ty - d.y, dist = Math.hypot(ex, ey), sp = DOOR_SPEED * DT;
      if (dist <= sp) { d.x = d.tx; d.y = d.ty; d.moving = false; t.idx++; t.state = t.idx < t.to.length ? "idle" : "done"; st.events.push({ e: "doorStop", x: d.x, y: d.y }); }
      else { d.x += ex / dist * sp; d.y += ey / dist * sp; }
    } else if (t.kind === "flip") { st.flipped = !st.flipped; t.state = "done"; st.events.push({ e: "flip", on: st.flipped }); }
    else t.state = "done";   // pop, appear: they act at once
  }
}

/** One fixed step. input: { left, right, jump } (buttons held this step). */
function stepRun(st, input) {
  if (st.over) return;
  st.t += DT;
  if (st.dead) { st.deadT -= DT; if (st.deadT <= 0) respawn(st); return; }
  st.lifeT += DT;
  const lv = st.lv, h = st.hero;
  let dir = (input && input.right ? 1 : 0) - (input && input.left ? 1 : 0);
  if (st.flipped) dir = -dir;
  const jumpHeld = !!(input && input.jump);
  if (jumpHeld && !st.prevJump) h.buf = BUFFER;
  st.prevJump = jumpHeld;
  updateTraps(st);
  // Something solid moved into the hero: squashed.
  if (overlapsSolid(lv, h.x, h.y, 0.08)) { die(st, "squash"); return; }
  // ---- run and jump ----
  const want = dir * RUN, a = (h.grounded ? ACCEL : AIR_ACCEL) * DT;
  h.vx += Math.max(-a, Math.min(a, want - h.vx));
  if (dir) h.face = dir;
  h.air = h.grounded ? 0 : h.air + DT;
  if (h.buf > 0) {
    h.buf -= DT;
    if (h.grounded || h.air < COYOTE) { h.vy = JUMP_V; h.grounded = false; h.air = COYOTE; h.buf = 0; h.rising = true; st.events.push({ e: "jump", x: h.x, y: h.y }); }
  }
  if (h.rising && (!jumpHeld || h.vy <= 0)) { if (h.vy > 0) h.vy *= CUT; h.rising = false; }
  // ---- across ----
  h.x += h.vx * DT;
  eachSolid(lv, (x0, x1, y0, y1) => {
    if (!(h.x + HW > x0 && h.x - HW < x1 && h.y + HH > y0 + 1e-4 && h.y < y1 - 1e-4)) return false;
    if (h.x < (x0 + x1) / 2) h.x = x0 - HW - 1e-4; else h.x = x1 + HW + 1e-4;
    h.vx = 0;
    return false;
  });
  if (h.x < HW) { h.x = HW; h.vx = 0; }
  if (h.x > lv.W - HW) { h.x = lv.W - HW; h.vx = 0; }
  // ---- up and down ----
  const wasGrounded = h.grounded, fallV = h.vy;
  h.vy = Math.max(-MAX_FALL, h.vy - G * DT);
  h.y += h.vy * DT;
  h.grounded = false; h.supT = -1; h.supP = -1;
  eachSolid(lv, (x0, x1, y0, y1, ti, pk) => {
    if (!(h.x + HW > x0 + 1e-4 && h.x - HW < x1 - 1e-4 && h.y + HH > y0 && h.y < y1)) return false;
    if (h.vy <= 0) { h.y = y1; h.vy = 0; h.grounded = true; h.supT = ti; h.supP = pk; }
    else { h.y = y0 - HH; h.vy = 0; h.rising = false; st.events.push({ e: "bonk" }); }
    return false;
  });
  if (h.grounded && !wasGrounded) st.events.push({ e: "land", v: -fallV, x: h.x, y: h.y });
  // ---- dangers ----
  if (h.y < KILL_Y) { die(st, "fall"); return; }
  for (const z of hazards(st)) {
    if (h.x + HW - 0.06 > z[0] && h.x - HW + 0.06 < z[1] && h.y + HH - 0.1 > z[2] && h.y + 0.04 < z[3]) { die(st, z[4]); return; }
  }
  // ---- the door ----
  const d = lv.door;
  if (d && !d.moving && h.x + HW > d.x + 0.2 && h.x - HW < d.x + 0.8 && h.y < d.y + 1.0 && h.y + HH > d.y + 0.1) {
    st.over = true; st.won = true;
    st.events.push({ e: "win", x: d.x + 0.5, y: d.y });
  }
}

/** Stars for deaths: up to 2 three, up to 6 two, any more one. */
function starsFor(deaths) { return deaths <= 2 ? 3 : deaths <= 6 ? 2 : 1; }

/** A copy of a run (for look-ahead and the tests' search). */
function cloneRun(st) {
  const lv = st.lv;
  const traps = lv.traps.map((t) => Object.assign({}, t, { parts: t.parts.map((p) => Object.assign({}, p)) }));
  const lv2 = Object.assign({}, lv, { traps, door: lv.door ? Object.assign({}, lv.door) : null, doorTrap: lv.doorTrap ? traps[lv.doorTrap.i] : null });
  return Object.assign({}, st, { lv: lv2, hero: Object.assign({}, st.hero), events: [] });
}

/** Buttons held for a recorded line: one letter per 6 steps; r/l run, R/L run and jump, n nothing, N jump. */
function inputOf(ch) { return { right: ch === "r" || ch === "R", left: ch === "l" || ch === "L", jump: ch === "R" || ch === "L" || ch === "N" }; }
`;

/** Recorded lines that beat levels 1-6 without a death (one letter per 6 steps): the feed preview plays them. */
export const SNEAKY_DEMO_LINES = [
  'rrRRRRrrrRRRRrrrRrrrrrrrRrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrRRRRrrRrrrRRrrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrRRrrrRrrRrrrRRrnlllLLLlRlRLlLllLLLLllrLrlrlRrrrRrnrRrrnrnrrRNRRrRRrrrrrrrRrrrrr',
  'rRRRRrrrRRRRrrRRrrrrrrrRrrRRrrrrrrrrrrrrrr',
  'rRRRRrrRrrrlRlRlrlrlRLrnrrrrrrRRRrrRrrrRrrrrrrrrrrrrr',
  'rrrRRRRrrrRrrrrrrRRRrRRrrrRrrrrrrrrrrrrrrr',
];
/** Deaths a run in a game feed may take before it is over (the plain game has no limit). */
export const SNEAKY_FEED_LIVES = 10;

export const SNEAKY_PLAY_SOURCE = SNEAKY_CORE + MEDALS_JS + `
// ---- in a game feed (Swipe & Play) ----
// The preview plays one of the first levels by itself: first it runs straight into the trick (where
// that dies), then it follows a recorded line to the door. A real run has SNEAKY_FEED_LIVES deaths.
const DEMO_LINES = ${JSON.stringify(SNEAKY_DEMO_LINES)};
const feedMode = (game) => (game.feed ? game.feed.mode : null);
/** Whether holding right runs into a trap within a few seconds (the demo shows that first). */
function rightDies(run) { const c = cloneRun(run); for (let i = 0; i < 300 && !c.dead && !c.over; i++) stepRun(c, { right: true }); return c.dead; }
// ---- the play script: drawing, thumbs, juice ----
const TAUNTS = ["Gotcha!", "Ha!", "Didn't see that?", "Again!", "Sneaky, huh?", "Nope.", "So close!", "Oops.", "Classic.", "Not today!"];
const PADS = { band: 0.79, left: 0.13, right: 0.37, jump: 0.79 };

function viewSize(game) {
  const sc = game.screen || { width: 390, height: 844 };
  const h = 14;
  return { w: h * sc.width / sc.height, h, sc };
}

/** Which pad a screen point is on: "L", "R", "J" or "". */
function padAt(game, x, y) {
  const sc = game.screen || { width: 390, height: 844 };
  if (y < sc.height * PADS.band) return "";
  if (x < sc.width * 0.25) return "L";
  if (x < sc.width * 0.5) return "R";
  if (x >= sc.width * 0.55) return "J";
  return "";
}

/** The tile a ground-looking cell gets: brick on top, stone under it. */
function tileName(map, c, r) {
  const H = map.length, up = (map[H - 1 - (r + 1)] || "")[c] || ".";
  return up === "#" ? "Stone" : "Brick";
}

function put(game, name, x, y, z, list) { const a = game.spawn(name, [x, y, z]); if (a && list) list.push(a); return a; }

/** Lays the level out from the templates: the ground once, the traps and the door again after each death. */
function drawLevel(st, game) {
  const run = st.run, lv = run.lv, map = run.L.map;
  if (st.tiles) { drawTraps(st, game); return; }
  st.tiles = [];
  for (const g of lv.ground) for (let c = g.x0; c < g.x1; c++) put(game, tileName(map, c, g.y0), c + 0.5, g.y0 + 0.5, 0, st.tiles);
  for (const s of lv.spikes) put(game, "Spikes", s.c + 0.5, s.r + 0.43, 0, st.tiles);
  // Earth under the bottom row, and walls at both ends.
  for (const g of lv.ground) if (g.y0 === 0) { const e = put(game, "Earth", (g.x0 + g.x1) / 2, -3, -0.05, st.tiles); if (e) e.setScale(g.x1 - g.x0, 6, 1); }
  for (let r = 0; r < lv.H + 3; r++) { put(game, "Stone", -0.5, r + 0.5, 0, st.tiles); put(game, "Stone", lv.W + 0.5, r + 0.5, 0, st.tiles); }
  drawTraps(st, game);
}

/** Trap cells (each looks like what it pretends to be) and the door. */
function drawTraps(st, game) {
  const run = st.run, lv = run.lv, map = run.L.map;
  for (const a of st.trapTiles || []) a.destroy();
  st.trapTiles = [];
  st.trapArt = lv.traps.map((t) => t.parts.map((p) => {
    let a = null;
    if (t.kind === "pop") a = put(game, "Spikes", p.c + 0.5, p.r - 0.1, -0.02, st.trapTiles);
    else if (t.kind === "slide") a = put(game, "Spikes", p.c + 0.5, p.r + 0.43, 0.01, st.trapTiles);
    else if (t.kind === "appear") { a = put(game, "Brick", p.c + 0.5, p.r + 0.5, 0.01, st.trapTiles); if (a) a.hide(); }
    else a = put(game, t.kind === "drop" ? "Brick" : tileName(map, p.c, p.r), p.c + 0.5, p.r + 0.5, 0.01, st.trapTiles);
    return a;
  }));
  const d = lv.door;
  st.doorGlow = put(game, "Door glow", d.x + 0.5, d.y + 0.6, -0.04, st.trapTiles);
  st.door = put(game, "Door", d.x + 0.5, d.y + 0.6, -0.03, st.trapTiles);
}

/** Puts the trap art, the door, the hero, the camera and the pads where the run says. */
function placeAll(st, me, game, dt) {
  const run = st.run, lv = run.lv, h = run.hero;
  lv.traps.forEach((t, i) => {
    const art = st.trapArt[i] || [];
    t.parts.forEach((p, k) => {
      const a = art[k];
      if (!a) return;
      if (t.kind === "pop") { a.setPosition(p.c + 0.5, t.state === "done" ? p.r + 0.43 : p.r - 0.1, -0.02); return; }
      if (t.kind === "slide") { a.setPosition(p.c + 0.5 + t.ox, p.r + 0.43, 0.01); return; }
      if (t.kind === "vanish") {
        if (p.gone) { if (a.visible) a.hide(); return; }
        const j = p.t >= 0 ? (Math.random() - 0.5) * 0.08 : 0;
        a.setPosition(p.c + 0.5 + j, p.r + 0.5, 0.01);
        return;
      }
      a.setPosition(p.c + 0.5 + t.ox, p.r + 0.5 + t.oy, 0.01);
    });
  });
  const d = lv.door;
  if (st.door) st.door.setPosition(d.x + 0.5, d.y + 0.6, -0.03);
  if (st.doorGlow) { const s = 1 + Math.sin(run.t * 4) * 0.06; st.doorGlow.setPosition(d.x + 0.5, d.y + 0.6, -0.04); st.doorGlow.setScale(s, s, 1); }
  // The hero, facing the way it runs.
  if (!run.dead && !st.winning) {
    me.setPosition(h.x, h.y + 0.55, 0.3);
    if (!st.squash) me.setScale(h.face < 0 ? -1 : 1, 1, 1);
    const want = !h.grounded ? "jump" : Math.abs(h.vx) > 0.5 ? "run" : "idle";
    if (want !== st.clip) { st.clip = want; if (me.play) me.play(want); }
  }
  // Camera: follows the hero sideways (or peeks at the door when it runs), the ground above the pads.
  const v = viewSize(game), cam = game.camera;
  const focus = st.peek > 0 ? d.x + 0.5 : h.x + h.face * 0.8;
  const lo = v.w / 2 - 1, hi = lv.W - v.w / 2 + 1;
  const want = lo > hi ? lv.W / 2 : Math.max(lo, Math.min(hi, focus));
  st.camX += (want - st.camX) * Math.min(1, dt * (st.peek > 0 ? 6 : 5));
  st.peek = Math.max(0, st.peek - dt);
  const cy = 4.36;
  if (cam) cam.setPosition(st.camX, cy, 10);
  if (st.back) st.back.setPosition(st.camX, cy + 0.6, -6);
  // The pads sit in the bottom band of the view.
  const wy = (fy) => cy + (0.5 - fy) * v.h, wx = (fx) => st.camX + (fx - 0.5) * v.w;
  const padY = wy(0.895);
  if (st.band) st.band.setPosition(st.camX, wy(0.895), 1.5);
  const held = st.held;
  const pads = [[st.padL, PADS.left, held.L], [st.padR, PADS.right, held.R], [st.padJ, PADS.jump, held.J]];
  for (const [a, fx, on] of pads) {
    if (!a) continue;
    a.setPosition(wx(fx), padY, 1.6);
    const s = on ? 0.92 : 1;
    a.setScale(s, s, 1);
    a.setColor(on ? "#F7C548" : "#3B2D5C");
  }
}

/** What is held now: thumbs on the pads, or the keyboard. */
function heldNow(st, game) {
  const k = game.input && game.input.keys;
  const key = (n) => !!(k && k.has && k.has(n));
  const f = Object.values(st.fingers);
  return {
    L: f.includes("L") || key("ArrowLeft") || key("a"),
    R: f.includes("R") || key("ArrowRight") || key("d"),
    J: f.includes("J") || key("ArrowUp") || key(" ") || key("w"),
  };
}

function reactTo(st, me, game, ev) {
  const run = st.run;
  if (ev.e === "jump") { game.sound("jump", 0.35); game.burst([ev.x, ev.y + 0.05, 0.5], { color: "#E9DCC9", color2: "#B9A88F", count: 6, speed: 1.5, size: 0.1, gravity: 4 }); return; }
  if (ev.e === "land") {
    if (ev.v > 6) { game.burst([ev.x, ev.y + 0.05, 0.5], { color: "#E9DCC9", color2: "#B9A88F", count: 8, speed: 1.8, size: 0.1, gravity: 5 }); game.sound("place", 0.25); }
    const f = run.hero.face < 0 ? -1 : 1;
    st.squash = true;
    game.tween(me, { scale: [f * 1.18, 0.82, 1] }, 0.05, { then: () => game.tween(me, { scale: [f, 1, 1] }, 0.14, { ease: "back", then: () => { st.squash = false; } }) });
    return;
  }
  if (ev.e === "bonk") { game.sound("click", 0.4); return; }
  if (ev.e === "trap") {
    const t = run.lv.traps[ev.i];
    const where = t.parts.length ? [t.parts[0].c + 0.5, t.parts[0].r + 0.5, 1] : [run.hero.x, run.hero.y + 1.5, 1];
    if (t.kind === "fall") { game.sound("whoosh", 0.6); game.shake(0.12, 0.25); game.burst(where, { color: "#8B7A6B", color2: "#5A4B40", count: 14, speed: 2.5, shape: "square", gravity: 10 }); }
    else if (t.kind === "pop") { game.sound("smash", 0.5); game.shake(0.1, 0.15); game.vibrate(20); }
    else if (t.kind === "drop") { game.sound("whoosh", 0.7); }
    else if (t.kind === "slide") { game.sound("whoosh", 0.5); game.popText("!", [where[0], where[1] + 1, 1], { color: "#FF5A5A", size: 0.7, life: 0.5 }); }
    else if (t.kind === "shift") { game.sound("whoosh", 0.6); game.shake(0.08, 0.2); }
    else if (t.kind === "appear") { game.sound("place", 0.8); game.shake(0.15, 0.2); game.vibrate(25); for (const a of st.trapArt[ev.i] || []) if (a) { a.show(); a.setScale(0.2, 0.2, 1); game.tween(a, { scale: [1, 1, 1] }, 0.18, { ease: "back" }); } }
    return;
  }
  if (ev.e === "door") {
    st.peek = 1.1;
    game.sound("pop", 0.7); game.vibrate(15);
    game.popText(game.pick(["Nope!", "Not yet!", "Catch me!", "Too slow!"]), [ev.from[0] + 0.5, ev.from[1] + 1.8, 1], { color: "#F7C548", size: 0.5, life: 0.9 });
    game.burst([ev.from[0] + 0.5, ev.from[1] + 0.6, 1], { color: "#F7C548", color2: "#FFFFFF", count: 14, speed: 3, shape: "star" });
    return;
  }
  if (ev.e === "doorStop") { game.burst([ev.x + 0.5, ev.y + 0.6, 1], { color: "#F7C548", color2: "#FFFFFF", count: 10, speed: 2, shape: "star" }); game.sound("place", 0.4); return; }
  if (ev.e === "thud") { game.sound("smash", 0.7); game.shake(0.25, 0.3); game.vibrate(40); const t = run.lv.traps[ev.i]; const p = t.parts[0]; game.burst([p.c + 1, p.r + t.oy, 1], { color: "#8B7A6B", color2: "#E9DCC9", count: 16, speed: 3, shape: "square", gravity: 8 }); return; }
  if (ev.e === "creak") { game.sound("click", 0.3); return; }
  if (ev.e === "crumble") { game.burst([ev.x, ev.y, 1], { color: "#8B7A6B", color2: "#5A4B40", count: 10, speed: 2.5, shape: "square", gravity: 10 }); game.sound("pop", 0.35); return; }
  if (ev.e === "shiftBack") { game.sound("select", 0.5); return; }
  if (ev.e === "flip") {
    game.set("swapped", ev.on);
    game.flash("#9B5CFF", 0.25); game.sound("fail", 0.6); game.shake(0.12, 0.3); game.vibrate(30);
    game.popText("◀ ▶ swapped!", [run.hero.x, run.hero.y + 2, 1], { color: "#C9A2FF", size: 0.6, life: 1.4 });
    return;
  }
  if (ev.e === "die") {
    me.hide();
    game.set("deaths", run.deaths);
    game.burst([ev.x, ev.y + 0.5, 1], { color: "#FF4D4D", color2: "#FFFFFF", count: 34, speed: 5, shape: "square", gravity: 9 });
    game.shake(0.3, 0.35); game.flash("#FF3030", 0.2); game.vibrate(90);
    game.sound(ev.cause === "fall" ? "fail" : "hit", 0.8);
    game.popText(TAUNTS[(run.deaths - 1) % TAUNTS.length], [Math.max(1.5, ev.x), Math.max(1.5, ev.y + 1.6), 1], { color: "#FFE3A3", size: 0.6, life: 1.1 });
    game.popText("☠ " + run.deaths, [Math.max(1.5, ev.x), Math.max(1, ev.y + 0.8), 1], { color: "#FF6B6B", size: 0.42, life: 0.8 });
    return;
  }
  if (ev.e === "respawn") {
    drawLevel(st, game);
    game.set("swapped", false);
    st.clip = ""; st.squash = false;
    const h = run.hero;
    me.setPosition(h.x, h.y + 0.55, 0.3);
    me.show(); me.setScale(0.2, 0.2, 1);
    game.tween(me, { scale: [1, 1, 1] }, 0.16, { ease: "back" });
    game.burst([h.x, h.y + 0.5, 1], { color: "#F7C548", color2: "#FFFFFF", count: 12, speed: 2.5, shape: "star", gravity: 0 });
    game.sound("pop", 0.5);
    return;
  }
  if (ev.e === "win") {
    st.winning = true;
    game.sound("clear", 0.8); game.vibrate(30);
    game.tween(me, { position: [ev.x, ev.y + 0.55, -0.02], scale: [0.4, 0.4, 1] }, 0.35, { ease: "in", then: () => me.hide() });
    game.burst([ev.x, ev.y + 0.7, 1], { color: "#F7C548", color2: "#FFFFFF", count: 30, speed: 4, shape: "star" });
    return;
  }
}

/** The level is over: stars by deaths, the best saved, the results. */
function endRun(st, me, game) {
  st.ended = true;
  const run = st.run, stars = starsFor(run.deaths);
  recordStars(game, run.level, stars, LEVELS.length);
  let best = [];
  try { best = JSON.parse(String(game.get("bestDeaths") || "[]")); } catch (e) { best = []; }
  if (!Array.isArray(best)) best = [];
  while (best.length < LEVELS.length) best.push(null);
  const old = best[run.level - 1], isBest = old === null || old === undefined || run.deaths < old;
  if (isBest) best[run.level - 1] = run.deaths;
  game.set("bestDeaths", JSON.stringify(best));
  saveNow(game);
  game.set("stars", stars); game.set("won", true); game.set("canNext", run.level < LEVELS.length);
  game.set("deaths", run.deaths);
  game.set("resultTitle", run.deaths === 0 ? "Flawless!" : stars === 3 ? "Escaped!" : stars === 2 ? "Made it!" : "Finally out!");
  game.set("bestLine", isBest && old !== null && old !== undefined ? "New best! (was " + old + ")" : "Best: " + best[run.level - 1] + (best[run.level - 1] === 1 ? " death" : " deaths"));
  game.sound("cheer", 0.7); game.postPulse({ bloom: 0.8 }, 0.8);
  const d = run.lv.door;
  for (let k = 0; k < 5; k++) game.wait(k * 0.14, () => game.burst([d.x + 0.5 + game.random(-1.5, 1.5), d.y + 1.5 + game.random(0, 2), 1], { color: game.pick(["#F7C548", "#FF6B6B", "#9B5CFF", "#FFFFFF"]), color2: "#FFFFFF", count: 22, speed: 4, shape: "star" }));
  game.wait(1.2, () => game.showScreen("Results"));
}

behaviour("Sneaky level", {
  settings: { replay: "" },
  start(me, game) {
    this.demo = null; this.feedOut = false;
    if (feedMode(game) === "preview") { const k = Math.floor(game.random(0, DEMO_LINES.length)) % DEMO_LINES.length; game.set("level", k + 1); this.demo = { line: DEMO_LINES[k], k: 0, fail: false }; }
    const n = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(game.get("level") || 1))));
    this.run = newRun(n);
    if (this.demo) this.demo.fail = rightDies(this.run);
    this.acc = 0; this.fingers = {}; this.held = { L: false, R: false, J: false }; this.ended = false; this.winning = false;
    this.clip = ""; this.squash = false; this.peek = 0; this.camX = 3; this.steps = 0;
    this.back = game.find("Backdrop"); this.band = game.find("Pad band");
    this.padL = game.find("Pad left"); this.padR = game.find("Pad right"); this.padJ = game.find("Pad jump");
    drawLevel(this, game);
    const L = this.run.L;
    game.set("levelName", n + " · " + L.name);
    game.set("deaths", 0); game.set("swapped", false); game.set("won", false); game.set("canNext", false); game.set("stars", 0);
    game.popText(L.name, [this.run.hero.x + 2.2, 5.8, 1], { color: "#FFFFFF", size: 0.7, life: 1.6 });
    game.popText(L.hint, [this.run.hero.x + 2.2, 5.0, 1], { color: "#F7C548", size: 0.38, life: 1.8 });
    // A little devilish jingle.
    ["E4", "G4", "A#4", "A4"].forEach((p, i) => game.note(p, 0.16, { wave: "square", volume: 0.12, delay: i * 0.12 }));
    this.camX = this.run.hero.x;
    placeAll(this, me, game, 1);
  },
  update(me, game, dt) {
    const run = this.run;
    this.held = heldNow(this, game);
    this.acc += Math.min(dt, 0.1);
    const demo = this.demo;
    while (this.acc >= DT - 1e-9 && !run.over && !this.feedOut) {
      this.acc -= DT;
      // A recorded line (settings: replay) plays itself; otherwise the pads and keys. The feed's preview:
      // straight into the trick first (once), then its line from the start.
      const input = demo ? (demo.fail && run.deaths === 0 ? { right: true } : inputOf(demo.line[Math.floor(demo.k++ / 6)] || "n"))
        : this.replay ? inputOf(this.replay[Math.floor(this.steps / 6)] || "n") : { left: this.held.L, right: this.held.R, jump: this.held.J };
      stepRun(run, input);
      this.steps++;
      for (const ev of run.events) {
        reactTo(this, me, game, ev);
        if (ev.e === "respawn" && demo) demo.k = 0;
        // A run in a game feed has so many lives; the last death ends it.
        if (ev.e === "die" && feedMode(game) === "play") {
          const left = Math.max(0, Number(game.get("lives") || 0) - 1);
          game.set("lives", left);
          if (left <= 0) { this.feedOut = true; game.wait(0.6, () => game.feed.over()); }
        }
      }
      run.events.length = 0;
    }
    placeAll(this, me, game, dt);
    if (run.over && !this.ended) endRun(this, me, game);
  },
  on: {
    fingerDown(me, game, p) {
      if (feedMode(game) === "preview") return;
      const pad = padAt(game, p.x, p.y);
      if (!pad) return;
      this.fingers[String(p.finger === undefined ? 0 : p.finger)] = pad;
      if (pad === "J") game.vibrate(6);
    },
    fingerUp(me, game, p) {
      delete this.fingers[String(p.finger === undefined ? 0 : p.finger)];
      if (p.fingers === 0) this.fingers = {};
    },
  },
});
`;

// ---------- scenes ----------

const BG = '#1E1630';
const POST: PostSettings = { enabled: true, bloom: 0.3, bloomThreshold: 0.75, vignette: 0.35, saturation: 1.08, contrast: 1.06, brightness: 1.0, fringing: 0, sharpen: 0.15 };

function sideScene(name: string, camX: number, camY: number): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: BG, horizon: BG };
  s.gravity = 0;
  s.floorY = null;
  s.post = { ...POST };
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [camX, camY, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 7, near: 0.1, far: 60, clearColor: BG, main: true };
  return s;
}

function hidden(o: SceneObject, about: string): SceneObject { o.visible = false; o.about = `Template: ${about}`; o.ignoreTaps = true; o.position = [0, -40, 0]; return o; }

/** A thumb pad: a rounded-looking square (an outline behind it) with its label. */
function pad(name: string, label: string, w: number, h: number, labelSize: number): SceneObject[] {
  const p = sprite(name, [0, -20, 1.6], w, h, { color: '#3B2D5C', about: `${name}: the play script keeps it in the bottom band of the view and lights it while a thumb holds it.` });
  p.ignoreTaps = true;
  const edge = sprite(`${name} edge`, [0, 0, -0.01], w + 0.12, h + 0.12, { color: '#F7C548', parent: p.id });
  edge.ignoreTaps = true;
  const t = words(`${name} label`, label, [0, -0.02, 0.02], labelSize, '#FFFFFF', p.id);
  return [p, edge, t];
}

export function sneakyLevelProject(): Project {
  const p = newProject('Sneaky Level', '2d');
  p.example = 'sneakylevel';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'retro', primary: '#F7C548', accent: '#FF6B6B', text: '#FFF6E6', panel: 'rgba(30,22,48,0.94)' };
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('deaths', 0), newVariable('bestDeaths', '[]', true), newVariable('bestLine', ''), newVariable('swapped', false),
    // Lives left in a game feed's run (unused outside a feed).
    newVariable('lives', SNEAKY_FEED_LIVES),
  ];

  const play = newScript('Sneaky level', 'developer', SNEAKY_PLAY_SOURCE);
  play.settings = [{ key: 'replay', label: 'Play a recorded line (r/l run, R/L run + jump, n wait, N jump; one letter per 0.1 s)', value: '' }];
  play.steps = [
    'Read the level map and its traps; lay the level out in brick and stone tiles, spikes and the door. Trap cells look exactly like what they pretend to be.',
    'Hold ◀ or ▶ to run, JUMP to jump (a tap hops, a hold jumps high); thumbs on two pads at once work; arrow keys and space on a computer. Everything moves in fixed steps, so a level plays the same every time.',
    'Traps wake up when the hero walks into their zone, stands on them or reaches for the door: floors drop, spikes pop or slide, blocks fall from the ceiling, a bridge sinks and comes back, walls appear, the door runs off, ◀ ▶ swap.',
    'Touch a spike, get squashed or fall: a taunt, the skull counter goes up and the level starts again at once, traps reset.',
    'Reach the door: stars by deaths (0-2 three, up to 6 two, else one), the best saved, then the results.',
  ];
  const picker = levelSelectScript(SNEAKY_LEVELS.length, 'Play');
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Play HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'small', color: '#FFF6E6' }),
    el({ type: 'text', text: '☠ {deaths}', anchor: 'top', align: 'center', size: 'big', color: '#FF6B6B' }),
    el({ type: 'text', text: '♥ {lives}', anchor: 'top', align: 'center', size: 'small', color: '#FFF6E6', showWhen: { name: 'feedMode', op: 'eq', value: 'play' } }),
    el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '◀ ▶ swapped!', anchor: 'top', align: 'center', size: 'small', color: '#C9A2FF', showWhen: { name: 'swapped', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Hold ◀ ▶ to run · JUMP to jump', anchor: 'top', align: 'center', size: 'small', color: '#F7C548', showWhen: { name: 'level', op: 'lte', value: 1 } }),
  ];
  const pause = pauseScreen('rgba(24,16,40,0.92)', [el({ type: 'text', text: '{levelName} · ☠ {deaths}', anchor: 'center', color: '#D8C8F0' })]);
  const results = resultsScreen('rgba(24,16,40,0.9)', '#F7C548', '#5A4A78', [
    el({ type: 'text', text: '☠ {deaths} deaths', anchor: 'center', size: 'big', color: '#FF6B6B' }),
    el({ type: 'text', text: '{bestLine}', anchor: 'center', size: 'small', color: '#D8C8F0' }),
  ]);
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'SNEAKY', anchor: 'top', size: 'huge', color: '#F7C548' }),
    el({ type: 'text', text: 'LEVEL', anchor: 'top', size: 'huge', color: '#FF6B6B' }),
    el({ type: 'text', text: 'Every level is out to get you.', anchor: 'top', size: 'small', color: '#FFF6E6' }),
    el({ type: 'text', text: 'Hold ◀ ▶ to run · JUMP to jump · reach the door', anchor: 'bottom', size: 'small', color: '#D8C8F0' }),
    el({ type: 'text', text: 'Floors fall, spikes pop, doors run away. Fewer deaths, more stars.', anchor: 'bottom', size: 'small', color: '#D8C8F0' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {starsTotal} / 36', anchor: 'bottom', size: 'small', color: '#F7C548' }),
  ];
  const levelsScreen = newScreen('Levels screen', 'hud');
  levelsScreen.elements = [
    el({ type: 'button', text: '‹ Menu', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'Levels', anchor: 'top', align: 'center', size: 'big', color: '#FFF6E6' }),
    el({ type: 'text', text: '★ {starsTotal}/36', anchor: 'top', align: 'right', color: '#F7C548' }),
    el({ type: 'text', text: 'Two deaths or fewer for three stars', anchor: 'bottom', size: 'small', color: '#D8C8F0' }),
  ];
  p.screens = [hud, pause, results, titleScreen, levelsScreen];

  // ---- art ----
  const brick = packImage(p, 'tiles-brick-block'), stone = packImage(p, 'tiles-stone-block'), spikes = packImage(p, 'tiles-spikes');
  const doorArt = packImage(p, 'tiles-door'), bgArt = packImage(p, 'bg-night-blocks');
  const backdrop = (x: number, y: number) => {
    const b = sprite('Backdrop', [x, y, -6], 15.2 * (537 / 960), 15.2, { asset: bgArt, color: '#8C7AA8' });
    b.ignoreTaps = true;
    b.about = 'The night picture behind everything (tinted dim); the play script keeps it behind the camera.';
    return b;
  };

  // ---- play ----
  const scene = sideScene('Play', 3, 4.36);
  scene.about = 'One level at a time: the Hero\'s script reads the level map and its traps and spawns the tiles from the hidden templates.';
  scene.hud = [hud.id];
  const hero = animSprite(p, 'Hero', [1.5, 1.55, 0.3], 1.1, [{ name: 'idle', anim: 'hero-idle' }, { name: 'run', anim: 'hero-run' }, { name: 'jump', anim: 'hero-jump' }], { tags: ['player'], about: 'The hero. Its script runs the level: movement, traps, deaths and the door.' });
  hero.behaviours = [newBehaviour('script', play.id, play.name, {})];
  const tile = (name: string, asset: string, h = 1, about = `a ${name.toLowerCase()} tile.`) => hidden(sprite(name, [0, 0, 0], 1.02, h, { asset, batch: true }), about);
  const templates: SceneObject[] = [
    tile('Brick', brick, 1.02, 'a brick tile (ground with nothing on top, and every trap block).'),
    tile('Stone', stone, 1.02, 'a stone tile (ground under ground, and the end walls).'),
    tile('Spikes', spikes, 0.86, 'spikes (also the ones that pop up or slide).'),
    hidden(sprite('Door', [0, 0, 0], 1.2, 1.2, { asset: doorArt }), 'the exit door.'),
    hidden(sprite('Door glow', [0, 0, 0], 1.9, 2.1, { color: '#5B3F8C' }), 'a soft glow behind the door.'),
    hidden(sprite('Earth', [0, 0, 0], 1, 1, { color: '#2A1F3A', batch: true }), 'the earth under the ground (stretched).'),
  ];
  const band = sprite('Pad band', [3, -1.2, 1.5], 7.2, 3.2, { color: '#120C1E', about: 'The dark band at the bottom of the view that holds the thumb pads.' });
  band.ignoreTaps = true;
  scene.objects.push(backdrop(3, 4.9), ...templates, band, ...pad('Pad left', '◀', 1.25, 1.25, 0.7), ...pad('Pad right', '▶', 1.25, 1.25, 0.7), ...pad('Pad jump', 'JUMP', 2.05, 1.25, 0.46), hero);
  scene.rules = [saveRule()];

  // ---- title: the hero on a ledge, a door just out of reach, a spike ----
  const title = sideScene('Title', 3, 2.6);
  title.about = 'The title: the hero on a brick ledge, spikes, and a door that looks easy to reach.';
  title.hud = [titleScreen.id];
  const tObjs: SceneObject[] = [];
  for (let c = -1; c < 8; c++) {
    tObjs.push(sprite(`Title ground ${c + 2}`, [c + 0.5, 0.5, 0], 1.02, 1.02, { asset: brick, batch: true }));
    tObjs.push(sprite(`Title earth ${c + 2}`, [c + 0.5, -0.5, 0], 1.02, 1.02, { asset: stone, batch: true }));
  }
  tObjs.push(sprite('Title spikes 1', [3.5, 1.43, 0], 1.02, 0.86, { asset: spikes }), sprite('Title spikes 2', [4.5, 1.43, 0], 1.02, 0.86, { asset: spikes }));
  const tDoor = sprite('Title door', [6.5, 1.6, 0], 1.2, 1.2, { asset: doorArt });
  tDoor.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 1.6 })];
  const tHero = animSprite(p, 'Title hero', [1.3, 1.55, 0.3], 1.3, [{ name: 'idle', anim: 'hero-idle' }]);
  const tEarth = sprite('Title deep earth', [3, -4, -0.05], 12, 6, { color: '#2A1F3A' });
  title.objects.push(backdrop(3, 3), tEarth, ...tObjs, tDoor, tHero);
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- levels ----
  const levels = sideScene('Levels', 0, 0);
  levels.about = 'Pick a level: twelve tiles with their stars; a level opens when the one before has a star.';
  levels.hud = [levelsScreen.id];
  const grid = levelGrid({ count: SNEAKY_LEVELS.length, cols: 3, cell: 1.85, tile: 1.6, top: 3.7, panel: { color: '#3B2D5C' }, edge: '#F7C548', numberColor: '#FFF6E6', star: packImage(p, 'items-star'), empty: packImage(p, 'interface-empty-star'), lock: packImage(p, 'interface-lock') });
  levels.objects.push(backdrop(0, 0.5), ...grid, levelSelectRunner(picker, SNEAKY_LEVELS.length, 'Play'));
  levels.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [title, levels, scene];
  p.start = title.id;
  return p;
}
