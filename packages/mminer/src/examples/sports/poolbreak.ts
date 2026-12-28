/**
 * Pool Break: top-down 8-ball pool against a computer opponent, in portrait. Drag on the table to
 * aim (the guide shows where the cue ball meets the first ball or cushion, where that ball goes and
 * the first bounce), pull the power handle back and let go to shoot; touch the little cue ball to
 * put top, back or side spin on the shot. Real 8-ball rules: open table after the break, the first
 * ball you pot picks solids or stripes, you keep shooting while you pot your own, fouls (scratch, no
 * ball hit, wrong ball first, no cushion after contact) give the other player ball in hand, and the
 * 8 wins only after your group is cleared. Six opponents from a rookie to a shark: they choose
 * their shots by trying them out on a copy of the table, and miss by less the better they are.
 *
 * Built the way a studio user would: the table, sixteen balls (number, stripe band, shine and
 * shadow), the cue, the aim guide and the controls are scene objects the play script moves; the
 * physics is the engine's table world (game.discs: exact ball-ball and cushion hits, sliding then
 * rolling with spin, pockets; src/runtime/discs.ts). The rules and the computer player are a plain
 * core (POOL_CORE) the tests run against the same physics.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule, saveProgressRule, when, words,
  type ScreenColors,
} from '../arcadekit';
import { FRAME_JS } from '../word/common';

// ---------- the opponents ----------

export interface PoolOpponent { name: string; title: string; noise: number; tries: number; powerErr: number; spin: boolean }

/** Aim error (degrees, one standard deviation), how many shots it tries out, power error, whether it uses spin. */
export const POOL_OPPONENTS: PoolOpponent[] = [
  { name: 'Pip', title: 'The Rookie', noise: 3.2, tries: 1, powerErr: 0.22, spin: false },
  { name: 'Moss', title: 'Corner Kid', noise: 2.2, tries: 2, powerErr: 0.16, spin: false },
  { name: 'Lulu', title: 'Side Pocket', noise: 1.5, tries: 3, powerErr: 0.12, spin: false },
  { name: 'Vera', title: 'Velvet Touch', noise: 1.0, tries: 5, powerErr: 0.08, spin: true },
  { name: 'Rex', title: 'The Hustler', noise: 0.6, tries: 8, powerErr: 0.05, spin: true },
  { name: 'Nova', title: 'The Shark', noise: 0.3, tries: 12, powerErr: 0.03, spin: true },
];

// ---------- the core: table, rack, shot, rules, computer player (no drawing; the tests run it) ----------

export const POOL_CORE = `// ---- Pool Break core: the table, the rack, the shot, the 8-ball rules, the computer player ----
// Metres on the cloth: x across (-W/2..W/2), y up the table (-L/2..L/2). The break is from the bottom.
const W = 0.96, L = 1.92, R = 0.03, RAIL = 0.072;
const CORNER_GAP = 0.085, SIDE_GAP = 0.06;
const POCKETS = [
  [-(W / 2 + 0.012), -(L / 2 + 0.012), 0.058], [W / 2 + 0.012, -(L / 2 + 0.012), 0.058],
  [-(W / 2 + 0.03), 0, 0.055], [W / 2 + 0.03, 0, 0.055],
  [-(W / 2 + 0.012), L / 2 + 0.012, 0.058], [W / 2 + 0.012, L / 2 + 0.012, 0.058],
];
const HEAD_Y = -L / 4, FOOT_Y = L / 4;
const MIN_SPEED = 0.3, MAX_SPEED = 5.6;
const CLOTH = { rolling: 0.3, sliding: 2.0, drag: 0.16, bounce: 0.95, wallBounce: 0.78, wallFriction: 0.1 };
const OPPONENTS = ${JSON.stringify(POOL_OPPONENTS)};
const SOLIDS = [1, 2, 3, 4, 5, 6, 7], STRIPES = [9, 10, 11, 12, 13, 14, 15];

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function groupOf(n) { return n === 8 ? "eight" : n < 8 ? "solids" : "stripes"; }
function otherGroup(g) { return g === "solids" ? "stripes" : "solids"; }
function opp(who) { return who === "p" ? "c" : "p"; }
function rngOf(seed) {
  let a = (Math.floor(seed) >>> 0) || 1;
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gauss(rng) { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function speedOf(power) { return MIN_SPEED + (MAX_SPEED - MIN_SPEED) * clamp(power, 0, 1); }

/** The cushions (with angled jaws at the pockets), the outer rail and the six pockets. */
function buildTable(make) {
  const w = make(CLOTH);
  const hw = W / 2, hl = L / 2, c = CORNER_GAP, s = SIDE_GAP, o = { tag: "cushion" };
  for (const sy of [-1, 1]) {
    // Short rails (bottom and top).
    w.addPolyline([[-hw + c - 0.035, sy * (hl + 0.06)], [-hw + c, sy * hl], [hw - c, sy * hl], [hw - c + 0.035, sy * (hl + 0.06)]], o);
  }
  for (const sx of [-1, 1]) {
    // Long rails, each in two halves round the side pocket.
    w.addPolyline([[sx * (hw + 0.06), -hl + c - 0.035], [sx * hw, -hl + c], [sx * hw, -s], [sx * (hw + 0.06), -s + 0.015]], o);
    w.addPolyline([[sx * (hw + 0.06), s - 0.015], [sx * hw, s], [sx * hw, hl - c], [sx * (hw + 0.06), hl - c + 0.035]], o);
  }
  w.addBox(0, 0, W + 2 * RAIL, L + 2 * RAIL, 0, { tag: "rail", bounce: 0.5 });
  POCKETS.forEach((p, i) => w.addPocket(p[0], p[1], p[2], { tag: "pocket", data: i }));
  return w;
}

/** The fifteen balls in a triangle on the foot spot: the 1 at the front, the 8 in the middle, a solid and a stripe in the back corners. */
function rackOrder(rng) {
  const rest = [2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
  // Back corners: the first solid and the first stripe found.
  const s = rest.findIndex((n) => n < 8), st = rest.findIndex((n) => n > 8);
  const cornerA = rest[s], cornerB = rest[st];
  const middle = rest.filter((n, i) => i !== s && i !== st);
  const flip = rng() < 0.5;
  const slots = [];
  let k = 0;
  for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
    if (row === 0) slots.push(1);
    else if (row === 2 && i === 1) slots.push(8);
    else if (row === 4 && i === 0) slots.push(flip ? cornerA : cornerB);
    else if (row === 4 && i === 4) slots.push(flip ? cornerB : cornerA);
    else slots.push(middle[k++]);
  }
  return slots;
}
/** A rack is never perfect: tiny gaps and offsets, so the break spreads out like a real one. */
function rackSpot(row, i, g, rng) {
  const j = () => (rng() - 0.5) * 0.0004;
  return [(i - row / 2) * 2 * R * g + j(), FOOT_Y + row * R * Math.sqrt(3) * g + j()];
}

function newMatch(make, o) {
  o = o || {};
  const level = clamp(Math.floor(o.level || 1), 1, OPPONENTS.length);
  const rng = rngOf(o.seed || 1);
  const world = buildTable(make);
  const balls = {};
  const order = rackOrder(rng);
  const gap = 1.01 + rng() * 0.006;
  let k = 0;
  for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
    const n = order[k++], p = rackSpot(row, i, gap, rng);
    balls[n] = world.addDisc({ x: p[0], y: p[1], r: R, tag: "ball", data: { n } });
  }
  const cue = world.addDisc({ x: 0, y: HEAD_Y, r: R, tag: "cue", data: { n: 0 } });
  return {
    level, opp: OPPONENTS[level - 1], rng, world, balls, cue,
    turn: o.breaker || "p", groups: { p: null, c: null }, phase: "aim", inHand: true, kitchen: true, brk: true,
    shot: null, fouls: { p: 0, c: 0 }, shots: { p: 0, c: 0 }, potted: { p: [], c: [] },
    winner: null, why: "", events: [], lastFoul: "",
  };
}

function sunk(m, n) { return n === 0 ? m.cue.sunk : m.balls[n].sunk; }
function ballsOf(g) { return g === "solids" ? SOLIDS : g === "stripes" ? STRIPES : [8]; }
function leftOf(m, g) { return ballsOf(g).filter((n) => !m.balls[n].sunk).length; }
function onEight(m, who) { const g = m.groups[who]; return g !== null && leftOf(m, g) === 0; }
/** The balls this player may hit first. */
function targetsFor(m, who) {
  if (onEight(m, who)) return [8];
  const g = m.groups[who];
  const all = [];
  for (let n = 1; n <= 15; n++) if (!m.balls[n].sunk && n !== 8 && (g === null || groupOf(n) === g)) all.push(n);
  return all;
}

/** Puts the cue ball in hand somewhere free on the cloth (behind the head string on the break). */
function canPlace(m, x, y) {
  if (Math.abs(x) > W / 2 - R || Math.abs(y) > L / 2 - R) return false;
  if (m.kitchen && y > HEAD_Y) return false;
  return !m.world.overlaps(x, y, R + 0.001, m.cue);
}
function placeCue(m, x, y) {
  if (!m.inHand || m.phase !== "aim" || !canPlace(m, x, y)) return false;
  m.world.place(m.cue, x, y);
  return true;
}

/** Shoots: angle in radians (0 = +x, 90° = up the table), power 0..1, spin { follow, side } in -1..1. */
function shoot(m, angle, power, spin) {
  if (m.phase !== "aim" || m.winner) return false;
  spin = spin || {};
  const who = m.turn;
  m.world.strike(m.cue, Math.cos(angle), Math.sin(angle), speedOf(power), { follow: spin.follow || 0, side: spin.side || 0 });
  m.shot = { who, first: null, pocketed: [], cueSunk: false, railAfter: false, rails: 0, brk: m.brk, onEight: onEight(m, who), power };
  m.inHand = false; m.kitchen = false; m.phase = "roll"; m.shots[who]++;
  return true;
}

/** Advances the balls; returns what happened (ball numbers instead of discs). The rules run when everything stops. */
function stepMatch(m, dt) {
  const out = [];
  if (m.phase !== "roll") return out;
  const s = m.shot;
  for (const e of m.world.step(dt)) {
    const n = e.disc.data ? e.disc.data.n : -1;
    if (e.type === "hit") {
      const o = e.other.data ? e.other.data.n : -1;
      if (s.first === null && (n === 0 || o === 0)) s.first = n === 0 ? o : n;
      out.push({ e: "hit", n, o, speed: e.speed, x: e.x, y: e.y });
    } else if (e.type === "wall") {
      if (s.first !== null) { s.railAfter = true; s.rails++; }
      out.push({ e: "wall", n, speed: e.speed, x: e.x, y: e.y });
    } else if (e.type === "pocket") {
      if (n === 0) s.cueSunk = true; else s.pocketed.push(n);
      out.push({ e: "pocket", n, pocket: e.other.data, speed: e.speed, x: e.x, y: e.y });
    }
  }
  if (!m.world.moving()) judge(m);
  return out;
}

/** The 8-ball rules for the shot that just finished. */
function judge(m) {
  const s = m.shot, who = s.who, other = opp(who);
  const g = m.groups[who];
  let foul = "";
  if (s.cueSunk) foul = "Scratch";
  else if (s.first === null) foul = "No ball hit";
  else if (!s.brk) {
    if (s.onEight) { if (s.first !== 8) foul = "Hit the 8 first"; }
    else if (g === null) { if (s.first === 8) foul = "Hit the 8 too soon"; }
    else if (groupOf(s.first) !== g) foul = "Wrong ball first";
    if (!foul && !s.pocketed.length && !s.railAfter) foul = "No cushion after contact";
  }
  for (const n of s.pocketed) if (n !== 8) m.potted[who].push(n);
  m.brk = false;
  if (s.pocketed.includes(8)) {
    if (s.brk) {
      // The 8 on the break comes back to the foot spot.
      respot(m, 8);
      m.events.push({ e: "respot", n: 8 });
    } else {
      m.winner = !foul && s.onEight ? who : other;
      m.why = m.winner === who ? "Potted the 8" : foul ? "Potted the 8 on a foul" : "Potted the 8 too soon";
      m.phase = "over";
      if (foul) { m.fouls[who]++; m.lastFoul = foul; m.events.push({ e: "foul", who, why: foul }); }
      m.events.push({ e: "win", who: m.winner, why: m.why });
      return;
    }
  }
  if (!s.brk && g === null && !foul) {
    const first = s.pocketed.find((n) => n !== 8);
    if (first) {
      m.groups[who] = groupOf(first); m.groups[other] = otherGroup(m.groups[who]);
      m.events.push({ e: "groups", who, group: m.groups[who] });
    }
  }
  const mine = m.groups[who];
  // On the break any ball down (the 8 too, respotted) keeps the table.
  const pottedOwn = s.pocketed.some((n) => (n !== 8 || s.brk) && (mine === null || groupOf(n) === mine));
  if (s.cueSunk) {
    m.world.place(m.cue, 0, HEAD_Y);
    if (m.world.overlaps(0, HEAD_Y, R, m.cue)) placeFree(m, 0, HEAD_Y);
  }
  if (foul) {
    m.fouls[who]++; m.lastFoul = foul;
    m.turn = other; m.inHand = true;
    m.events.push({ e: "foul", who, why: foul });
    m.events.push({ e: "turn", who: other, inHand: true });
  } else if (pottedOwn) {
    m.events.push({ e: "again", who, n: s.pocketed.length });
  } else {
    m.turn = other;
    m.events.push({ e: "turn", who: other, inHand: false });
  }
  m.phase = "aim";
}

function respot(m, n) {
  const b = m.balls[n];
  let y = FOOT_Y;
  while (m.world.overlaps(0, y, R + 0.001, b) && y < L / 2 - R) y += R * 0.5;
  m.world.place(b, 0, y);
}
function placeFree(m, x, y) {
  for (let k = 0; k < 200; k++) {
    const a = k * 2.4, d = 0.02 * Math.sqrt(k);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    if (canPlace(m, px, py)) { m.world.place(m.cue, px, py); return; }
  }
}

// ---------- the computer player ----------

/** Where to aim into a pocket: a little inside its mouth. */
function pocketAim(i) { const p = POCKETS[i]; return i === 2 || i === 3 ? [Math.sign(p[0]) * (W / 2 + 0.005), 0] : [Math.sign(p[0]) * (W / 2 - 0.012), Math.sign(p[1]) * (L / 2 - 0.012)]; }

/** Is the straight path from a to b clear of balls (other than the ones listed) for a ball of radius R? */
function pathClear(world, ax, ay, bx, by, skip) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  for (const d of world.discs) {
    if (d.sunk || skip.indexOf(d) >= 0) continue;
    const u = l2 > 0 ? clamp(((d.x - ax) * dx + (d.y - ay) * dy) / l2, 0, 1) : 0;
    if (Math.hypot(d.x - (ax + dx * u), d.y - (ay + dy * u)) < 2 * R - 0.002) return false;
  }
  return true;
}

/** A pot from the cue position (cx, cy): ball n into pocket i, or null when it cannot be seen. */
function potShot(m, world, n, i, cx, cy) {
  const b = world.find(m.balls[n].id);
  if (!b || b.sunk) return null;
  const P = pocketAim(i);
  let ux = P[0] - b.x, uy = P[1] - b.y;
  const dTP = Math.hypot(ux, uy); ux /= dTP; uy /= dTP;
  if (i === 2 || i === 3) { if (Math.abs(ux) < 0.42) return null; }   // too thin an angle into a side pocket
  const gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
  let ax = gx - cx, ay = gy - cy;
  const d1 = Math.hypot(ax, ay);
  if (d1 < 1e-4) return null;
  ax /= d1; ay /= d1;
  const cos = ax * ux + ay * uy;
  if (cos < 0.2) return null;                                            // a cut thinner than about 78°
  const cue = world.find(m.cue.id);
  if (!pathClear(world, cx, cy, gx, gy, [cue, b])) return null;
  if (!pathClear(world, b.x, b.y, P[0], P[1], [cue, b])) return null;
  // Power: enough for the object ball to reach the pocket with a little pace to spare.
  const power = powerFor(d1, cos, dTP, 0.35);
  const score = cos * cos * 2 - d1 * 0.35 - dTP * 0.45 - (i === 2 || i === 3 ? 0.2 : 0);
  return { n, pocket: i, angle: Math.atan2(ay, ax), power, cut: Math.acos(clamp(cos, -1, 1)), score, ghost: [gx, gy] };
}

/** The speed a ball still has after rolling d on open cloth from v0 (it starts skidding with roll speed w0), or 0 if it stops short. */
function runOut(v0, d, w0) {
  const dt = 1 / 240;
  let v = v0, w = w0 || 0, x = 0;
  for (let i = 0; i < 20000 && x < d; i++) {
    const u = v - w;
    if (Math.abs(u) > 1e-6) {
      const dv = CLOTH.sliding * dt;
      if (Math.abs(u) <= 3.5 * dv) { v = w = (5 * v + 2 * w) / 7; }
      else { const sg = u > 0 ? 1 : -1; v -= sg * dv; w += sg * 2.5 * dv; }
    }
    const dec = (CLOTH.rolling + CLOTH.drag * Math.abs(v)) * dt;
    if (Math.abs(v - w) < 1e-6) { const k = Math.max(0, Math.abs(v) - dec) / (Math.abs(v) || 1); v *= k; w *= k; }
    else v = Math.max(0, v - dec);
    if (v <= 1e-4) return 0;
    x += v * dt;
  }
  return v;
}
/** The cue speed (as power 0..1) that sends the cue ball d1 to the contact and the object ball dTP on, arriving at \`arrive\`. */
function powerFor(d1, cos, dTP, arrive) {
  const solve = (fn) => { let lo = 0.05, hi = 9; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fn(mid)) hi = mid; else lo = mid; } return hi; };
  const vObj = solve((v) => runOut(v, dTP, 0) >= arrive);
  const vContact = vObj / (0.975 * Math.max(0.2, cos));
  const v0 = solve((v) => runOut(v, d1, 0) >= vContact);
  return clamp((v0 - MIN_SPEED) / (MAX_SPEED - MIN_SPEED), 0.04, 1);
}

/** Somewhere free behind the ghost ball for a straight-in shot (ball in hand). */
function placeFor(m, n, i) {
  const b = m.balls[n], P = pocketAim(i);
  let ux = P[0] - b.x, uy = P[1] - b.y; const l = Math.hypot(ux, uy); ux /= l; uy /= l;
  for (const back of [0.22, 0.3, 0.15, 0.4]) {
    const x = b.x - ux * (2 * R + back), y = b.y - uy * (2 * R + back);
    if (canPlace(m, x, y)) return [x, y];
  }
  return null;
}

/** How good a finished try-out is for who (a played-out copy of the table). */
function outcomeValue(m, who, w, shot) {
  const g = m.groups[who];
  let first = null, cueSunk = false, rail = false;
  const pocketed = [];
  for (const e of shot.events) {
    const n = e.disc.data ? e.disc.data.n : -1;
    if (e.type === "hit" && first === null) { const o = e.other.data ? e.other.data.n : -1; if (n === 0 || o === 0) first = n === 0 ? o : n; }
    else if (e.type === "wall" && first !== null) rail = true;
    else if (e.type === "pocket") { if (n === 0) cueSunk = true; else pocketed.push(n); }
  }
  const eight = onEight(m, who);
  let foul = cueSunk || first === null;
  if (!foul && !m.brk) {
    if (eight) foul = first !== 8;
    else if (g === null) foul = first === 8;
    else foul = groupOf(first) !== g;
    if (!foul && !pocketed.length && !rail) foul = true;
  }
  if (pocketed.includes(8) && !m.brk) return !foul && eight ? 1000 : -1000;
  if (foul) return -100 - pocketed.length;
  let v = 0;
  for (const n of pocketed) v += n === 8 ? 0 : g === null || groupOf(n) === g ? 60 : -12;
  if (v > 0) {
    // Position: an easy next shot from where the cue ball stopped.
    const c = w.find(m.cue.id);
    let bestNext = -1;
    const mineNext = [];
    for (let n = 1; n <= 15; n++) { const b = w.find(m.balls[n].id); if (b && !b.sunk && n !== 8 && (g === null || groupOf(n) === g || (g === null && !pocketed.length))) mineNext.push(n); }
    for (const n of mineNext) for (let i = 0; i < 6; i++) { const s2 = potShot(m, w, n, i, c.x, c.y); if (s2) bestNext = Math.max(bestNext, s2.score); }
    v += bestNext > -1 ? 8 + bestNext * 4 : 0;
  } else {
    // A miss: leave the cue ball far from the other player's easy shots (a rough safety).
    v -= 5;
  }
  return v;
}

/** Plays a shot out on a copy of the table and scores it. */
function tryShot(m, who, shot) {
  const w = m.world.clone();
  const c = w.find(m.cue.id);
  if (shot.place) w.place(c, shot.place[0], shot.place[1]);
  w.strike(c, Math.cos(shot.angle), Math.sin(shot.angle), speedOf(shot.power), shot.spin || {});
  const events = w.settle(25);
  return outcomeValue(m, who, w, { events });
}

/** Starts choosing a shot: the geometric candidates, best first. Try them out with planStep, then planFinish. */
function planStart(m, who, skill) {
  const plan = { who, skill, cands: [], i: 0, best: null, bestVal: -Infinity };
  if (m.brk) {
    const apex = m.balls[1];
    const cx = m.cue.x, cy = m.cue.y;
    plan.cands.push({ angle: Math.atan2(apex.y - cy, apex.x - cx), power: 1, spin: { follow: 0.2, side: 0 }, score: 1, brk: true });
    plan.best = plan.cands[0]; plan.bestVal = 0;
    plan.i = 1;
    return plan;
  }
  const targets = targetsFor(m, who);
  for (const n of targets) for (let i = 0; i < 6; i++) {
    let cx = m.cue.x, cy = m.cue.y, place = null;
    if (m.inHand) { place = placeFor(m, n, i); if (!place) continue; cx = place[0]; cy = place[1]; }
    const s = potShot(m, m.world, n, i, cx, cy);
    if (s) { s.place = place; plan.cands.push(s); }
  }
  plan.cands.sort((a, b) => b.score - a.score);
  plan.cands = plan.cands.slice(0, Math.max(1, skill.tries));
  // Nothing to pot: hit the nearest of your balls firmly enough to reach a cushion.
  if (!plan.cands.length) {
    const c = m.cue;
    const order = targets.map((n) => m.balls[n]).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
    for (const b of order.slice(0, 4)) {
      const base = Math.atan2(b.y - c.y, b.x - c.x);
      for (const off of [0, 0.03, -0.03, 0.06, -0.06]) plan.cands.push({ n: b.data.n, angle: base + off, power: 0.38, score: -1, safety: true, place: null });
    }
  }
  return plan;
}

/** Tries the next candidate (one or two powers); true when there is nothing left to try. */
function planStep(m, plan) {
  if (plan.i >= plan.cands.length) return true;
  const c = plan.cands[plan.i++];
  const powers = c.safety ? [c.power] : [c.power, Math.min(1, c.power * 1.3 + 0.04)];
  for (const pw of powers) {
    const shot = { angle: c.angle, power: pw, place: c.place, spin: c.spin || { follow: 0, side: 0 } };
    const v = tryShot(m, plan.who, shot) + c.score;
    if (v > plan.bestVal) { plan.bestVal = v; plan.best = shot; }
  }
  return plan.i >= plan.cands.length;
}

/** The chosen shot, with the player's own aim and power errors. */
function planFinish(m, plan, rng) {
  const s = plan.best || plan.cands[0] || { angle: Math.PI / 2, power: 0.5 };
  const k = plan.skill;
  return {
    angle: s.angle + gauss(rng) * (k.noise || 0) * Math.PI / 180,
    power: clamp(s.power * (1 + (rng() * 2 - 1) * (k.powerErr || 0)), 0.05, 1),
    spin: s.spin || { follow: 0, side: 0 },
    place: s.place || null,
  };
}

/** Chooses and returns a whole shot at once (tests, and the planner run to the end). */
function planShot(m, who, skill, rng) {
  const plan = planStart(m, who, skill);
  while (!planStep(m, plan)) { /* try them all */ }
  return planFinish(m, plan, rng);
}

/** Stars for a win: one, one more without a foul, one more with three or more of their balls still on the table. */
function starsFor(m) {
  if (m.winner !== "p") return 0;
  const g = m.groups.c;
  const theirs = g ? leftOf(m, g) : 7;
  return 1 + (m.fouls.p === 0 ? 1 : 0) + (theirs >= 3 ? 1 : 0);
}
`;

// ---------- the play script: drawing, touch, juice ----------

export const POOL_PLAY_SOURCE = POOL_CORE + PROGRESS_JS + FRAME_JS + `
// ---- the table on screen: balls, cue, guide, controls ----
const COLORS = ["#F7F3E8", "#F2C12E", "#2B59C3", "#D7263D", "#6A3FB5", "#F26B1D", "#1E8C4E", "#7A1F2B", "#111317"];
function colorOf(n) { return n === 0 ? COLORS[0] : COLORS[n > 8 ? n - 8 : n]; }
const BAR = { x0: -0.22, x1: 0.56, y: -1.2 };            // the power track (pull the handle left)
const SPIN = { x: -0.45, y: -1.2, r: 0.1 };              // the spin ball

function deg(a) { return a * 180 / Math.PI; }
function onTable(x, y) { return Math.abs(x) <= W / 2 + 0.05 && Math.abs(y) <= L / 2 + 0.05; }
function names(self) { return { p: "You", c: self.demo ? "Ace" : self.match.opp.name }; }

/** A thin bar from a to b (stretched sprite). */
function bar(a, x0, y0, x1, y1, z) {
  if (!a) return;
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
  if (len < 1e-4) { if (a.visible) a.hide(); return; }
  if (!a.visible) a.show();
  a.setPosition((x0 + x1) / 2, (y0 + y1) / 2, z);
  a.setRotation(0, 0, deg(Math.atan2(dy, dx)));
  a.setScale(len, 1, 1);
}

function drawBalls(self) {
  const m = self.match;
  for (let n = 0; n <= 15; n++) {
    const a = self.ballArt[n], d = n === 0 ? m.cue : m.balls[n];
    if (!a) continue;
    if (d.sunk) { if (a.visible && !self.sinking[n]) a.hide(); continue; }
    if (!a.visible) a.show();
    a.setPosition(d.x, d.y, 0.1 + n * 0.002);
  }
}

/** The top band: your group's seven balls on the left, theirs on the right, bright once potted. */
function drawIcons(self, game) {
  const m = self.match;
  for (const who of ["p", "c"]) {
    const g = m.groups[who];
    for (let k = 0; k < 7; k++) {
      const a = self.icons[who][k];
      if (!a) continue;
      if (!g) { a.setOpacity(0.25); a.setColor("#55606E"); continue; }
      const n = ballsOf(g)[k];
      a.setColor(colorOf(n));
      a.setOpacity(m.balls[n].sunk ? 0.22 : 1);
    }
  }
  const eight = self.icon8;
  if (eight) eight.setOpacity(m.balls[8].sunk ? 0.2 : (onEight(m, "p") || onEight(m, "c") ? 1 : 0.55));
  const nm = names(self);
  const label = (who) => (m.groups[who] ? (m.groups[who] === "solids" ? "Solids" : "Stripes") + " · " + leftOf(m, m.groups[who]) + " left" : "Open table");
  game.set("youLine", nm.p + " · " + label("p"));
  game.set("cpuLine", nm.c + " · " + label("c"));
}

/** Cue stick, guide line, ghost ball and the first bounce. */
function drawAim(self, game) {
  const m = self.match, A = self.art;
  const aiming = m.phase === "aim" && !m.winner && !self.striking;
  const show = aiming && (m.turn === "p" && !self.demo ? true : !!self.aiShow);
  const c = m.cue;
  const ux = Math.cos(self.angle), uy = Math.sin(self.angle);
  if (A.cue) {
    if (show || self.striking) {
      const pull = self.striking ? self.strikePull : 0.035 + self.power * 0.22;
      if (!A.cue.visible) A.cue.show();
      A.cue.setPosition(c.x - ux * (R + pull), c.y - uy * (R + pull), 0.24); // under the control strip, so its words stay free
      A.cue.setRotation(0, 0, deg(self.angle));
    } else if (A.cue.visible) A.cue.hide();
  }
  // The guide is yours: the computer's cue shows, its line does not.
  const guide = show && m.turn === "p" && !self.demo;
  if (!guide) { for (const k of ["line1", "line2", "line3", "ghost"]) if (A[k] && A[k].visible) A[k].hide(); return; }
  const hit = m.world.cast(c, ux, uy, 3);
  bar(A.line1, c.x, c.y, hit.x, hit.y, 0.06);
  if (A.ghost) { if (!A.ghost.visible) A.ghost.show(); A.ghost.setPosition(hit.x, hit.y, 0.07); }
  if (hit.kind === "disc" && hit.other) {
    const o = hit.other, ok = isLegalFirst(m, m.turn, o.data.n);
    if (A.ghost) A.ghost.setColor(ok ? "#FFFFFF" : "#FF4D5E");
    const len = 0.32;
    bar(A.line2, o.x, o.y, o.x + hit.objDir[0] * len, o.y + hit.objDir[1] * len, 0.06);
    const cd = hit.cueDir;
    if (cd && (cd[0] || cd[1])) bar(A.line3, hit.x, hit.y, hit.x + cd[0] * 0.18, hit.y + cd[1] * 0.18, 0.06);
    else if (A.line3 && A.line3.visible) A.line3.hide();
  } else if (hit.kind === "wall" && hit.bounceDir) {
    if (A.ghost) A.ghost.setColor("#FFFFFF");
    // The first bounce: where the cue ball goes on to after the cushion.
    const save = [c.x, c.y];
    c.x = hit.x; c.y = hit.y;
    const nxt = m.world.cast(c, hit.bounceDir[0], hit.bounceDir[1], 0.6);
    c.x = save[0]; c.y = save[1];
    bar(A.line2, hit.x, hit.y, nxt.x, nxt.y, 0.06);
    if (A.line3 && A.line3.visible) A.line3.hide();
  } else {
    if (A.ghost) A.ghost.setColor("#FFFFFF");
    for (const k of ["line2", "line3"]) if (A[k] && A[k].visible) A[k].hide();
  }
}
function isLegalFirst(m, who, n) {
  if (m.brk) return true;
  if (onEight(m, who)) return n === 8;
  const g = m.groups[who];
  return g === null ? n !== 8 : groupOf(n) === g;
}

function drawControls(self, game) {
  const A = self.art, m = self.match;
  const mine = m.turn === "p" && m.phase === "aim" && !m.winner && !self.demo;
  const hx = BAR.x1 - self.power * (BAR.x1 - BAR.x0);
  if (A.handle) A.handle.setPosition(hx, BAR.y, 0.34);
  if (A.fill) {
    const w = Math.max(0.001, BAR.x1 - hx);
    A.fill.setPosition((hx + BAR.x1) / 2, BAR.y, 0.32); A.fill.setScale(w, 1, 1);
    const p = self.power;
    A.fill.setColor(p < 0.45 ? "#4BD37B" : p < 0.8 ? "#FFC93C" : "#FF5A4F");
  }
  for (const k of ["track", "handle", "fill", "spinBall", "spinDot"]) if (A[k]) A[k].setOpacity(mine ? 1 : 0.35);
  if (A.spinDot) A.spinDot.setPosition(SPIN.x + self.spin.side * SPIN.r * 0.72, SPIN.y + self.spin.follow * SPIN.r * 0.72, 0.34);
  if (A.hand) {
    if (m.inHand && m.phase === "aim" && !m.winner && (m.turn === "p" || self.demo)) {
      if (!A.hand.visible) A.hand.show();
      const s = 1 + Math.sin(game.time * 6) * 0.08;
      A.hand.setPosition(m.cue.x, m.cue.y, 0.09); const k = R * 3.4 * s; A.hand.setScale(k, k, k); // the ring is sized by its scale (R * 1.7 radius)
      A.hand.setColor(self.badPlace ? "#FF4D5E" : "#7CFFB2");
    } else if (A.hand.visible) A.hand.hide();
  }
}

function hud(self, game) {
  const m = self.match, nm = names(self);
  let line;
  if (m.winner) line = (m.winner === "p" ? nm.p : nm.c) + " win" + (m.winner === "p" ? "!" : "s");
  else if (m.phase === "roll") line = "…";
  else if (m.turn === "p" && !self.demo) line = m.inHand ? (m.kitchen ? "Your break · move the ball" : "Ball in hand") : onEight(m, "p") ? "Your shot · the 8!" : "Your shot";
  else line = (m.turn === "p" ? nm.p : nm.c) + (self.thinking ? " is thinking…" : "'s shot");
  if (game.get("turnLine") !== line) game.set("turnLine", line);
  game.set("myTurn", m.turn === "p" && !self.demo);
  if (game.feed.mode === "play") {
    // In a game feed the live score is your group's balls down, and one more for the 8 when you win.
    const g = m.groups.p, n = (g ? 7 - leftOf(m, g) : 0) + (m.winner === "p" ? 1 : 0);
    if (game.get("potted") !== n) game.set("potted", n);
  }
}

// ---- sounds and fireworks ----
function react(self, me, game, ev) {
  const m = self.match;
  if (ev.e === "hit") {
    const v = Math.min(1, ev.speed / 4);
    if (v > 0.03) { game.sound("hit", 0.15 + v * 0.65); if (ev.speed > 3.5) game.shake(0.006, 0.08); }
    if (ev.n === 0 || ev.o === 0) { const a = self.ballArt[ev.n === 0 ? ev.o : ev.n]; if (a && ev.speed > 1) a.flash("#FFFFFF", 0.06); }
    return;
  }
  if (ev.e === "wall") { if (ev.speed > 0.4) game.note(ev.speed > 2 ? "D2" : "A2", 0.06, { wave: "sine", volume: Math.min(0.35, ev.speed * 0.1) }); return; }
  if (ev.e === "pocket") {
    const p = POCKETS[ev.pocket];
    self.sinking[ev.n] = true;
    const a = self.ballArt[ev.n];
    if (a) game.tween(a, { position: [p[0], p[1], 0.05], scale: [0.4, 0.4, 0.4] }, 0.18, { then: () => { a.hide(); a.setScale(1, 1, 1); self.sinking[ev.n] = false; } });
    game.sound("pop", 0.7); game.vibrate(15);
    if (ev.n === 0) { game.popText("Scratch!", [p[0] * 0.75, p[1] * 0.85, 1], { color: "#FF5A4F", size: 0.09, rise: 0.14, life: 0.9 }); return; }
    self.shotPots++;
    game.burst([p[0], p[1], 0.5], { color: colorOf(ev.n), color2: "#FFFFFF", count: 14, speed: 0.6, size: 0.02, gravity: 0 });
    const mineNow = m.groups[m.shot.who] === null || groupOf(ev.n) === m.groups[m.shot.who] || ev.n === 8;
    if (!self.demo) game.note(["C5", "E5", "G5", "C6", "E6"][Math.min(4, self.shotPots - 1)], 0.12, { wave: "triangle", volume: 0.2 });
    game.popText(self.shotPots > 1 ? self.shotPots + " in!" : ev.n === 8 ? "The 8!" : "In!", [p[0] * 0.7, p[1] * 0.82, 1], { color: mineNow ? "#FFE066" : "#C9D2DE", size: 0.09 + Math.min(0.05, self.shotPots * 0.01), rise: 0.14, life: 0.8 });
    return;
  }
}

function rulesSaid(self, me, game) {
  const m = self.match, nm = names(self);
  for (const ev of m.events) {
    if (ev.e === "foul") {
      game.sound("fail", 0.55); game.flash("#FF3B30", 0.15); game.vibrate(40);
      game.popText("Foul: " + ev.why, [0, 0.25, 1], { color: "#FF6B5E", size: 0.085, rise: 0.14, life: 1.4 });
    } else if (ev.e === "groups") {
      const g = m.groups.p;
      game.popText("You: " + (g === "solids" ? "Solids" : "Stripes"), [0, -0.1, 1], { color: "#FFFFFF", size: 0.1, rise: 0.14, life: 1.4 });
      game.sound("select", 0.6);
    } else if (ev.e === "turn") {
      const who = ev.who === "p" && !self.demo ? "Your shot" : (ev.who === "p" ? nm.p : nm.c) + "'s shot";
      game.wait(ev.inHand ? 0.55 : 0.15, () => game.popText(who + (ev.inHand ? " · ball in hand" : ""), [0, -0.05, 1], { color: "#E6EEF7", size: 0.08, rise: 0.14, life: 1.1 }));
    } else if (ev.e === "again") {
      if (ev.n > 1 && !self.demo) game.sound("combo", 0.5);
    } else if (ev.e === "respot") {
      game.popText("8 back on the spot", [0, FOOT_Y - 0.12, 1], { color: "#FFFFFF", size: 0.08, rise: 0.14 });
    } else if (ev.e === "win") {
      finish(self, me, game);
    }
  }
  m.events.length = 0;
}

function finish(self, me, game) {
  const m = self.match;
  self.ended = true;
  if (self.demo) { game.wait(2.5, () => newRack(self, game)); return; }
  const won = m.winner === "p";
  const stars = starsFor(m);
  const theirs = m.groups.c ? leftOf(m, m.groups.c) : 7;
  game.set("won", won);
  game.set("canNext", won && m.level < OPPONENTS.length);
  game.set("resultTitle", won ? (stars === 3 ? "Table run!" : "You win!") : m.opp.name + " wins");
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", won ? m.why : (m.why === "Potted the 8" ? m.opp.name + " cleared the table" : "You " + m.why.toLowerCase()));
  game.set("resultLine2", won ? theirs + " of " + m.opp.name + "'s balls left · " + m.fouls.p + (m.fouls.p === 1 ? " foul" : " fouls") : "Beat " + m.opp.name + " to open the next table");
  if (won) {
    recordLevel(game, m.level, stars, -m.shots.p, m.shots.p + " shots · " + starLine(stars), false);
    game.sound("cheer", 0.8); game.wait(0.2, () => game.sound("clear", 0.7)); game.postPulse({ bloom: 0.8 }, 1);
    for (let i = 0; i < 6; i++) game.wait(i * 0.15, () => game.burst([game.random(-0.4, 0.4), game.random(-0.6, 0.6), 1], { color: game.pick(["#FFD23C", "#4BD37B", "#5FB8FF", "#FF7AA8"]), color2: "#FFFFFF", count: 26, speed: 1.1, size: 0.03, shape: "star", gravity: 0.6 }));
  } else { game.sound("over", 0.7); game.flash("#000000", 0.3); }
  game.wait(1.6, () => game.showScreen("Results"));
}

function newRack(self, game) {
  self.match = newMatch((o) => game.discs(o), { level: self.levelNo, seed: self.seed++, breaker: self.demo ? (self.seed % 2 ? "p" : "c") : "p" });
  self.ended = false; self.plan = null; self.thinking = false; self.striking = false; self.power = 0; self.spin = { follow: 0, side: 0 };
  self.angle = Math.PI / 2; self.sinking = {}; self.shotPots = 0; self.acc = 0;
  self.aiDelay = 1.2;
  for (let n = 0; n <= 15; n++) { const a = self.ballArt[n]; if (a) { a.show(); a.setScale(1, 1, 1); } }
  drawBalls(self); drawIcons(self, game);
}

/** The computer (or, in the title demo, both players): think a little, try shots out, turn the cue, strike. */
function aiTurn(self, game, dt) {
  const m = self.match;
  const skill = self.demo ? { noise: 0.7, tries: 4, powerErr: 0.05 } : m.opp;
  if (self.aiDelay > 0) { self.aiDelay -= dt; return; }
  if (!self.plan) { self.plan = planStart(m, m.turn, skill); self.thinking = true; self.aiShow = false; return; }
  if (self.thinking) {
    // One or two try-outs a frame so the game never stalls.
    if (planStep(m, self.plan) || planStep(m, self.plan)) {
      self.thinking = false;
      self.aiShot = planFinish(m, self.plan, m.rng);
      if (self.aiShot.place) placeCue(m, self.aiShot.place[0], self.aiShot.place[1]);
      self.aiT = 0; self.aiFrom = self.angle; self.aiShow = true;
    }
    return;
  }
  const s = self.aiShot;
  self.aiT += dt;
  // Turn the cue onto the line (with a little wobble), pull back, strike.
  let da = s.angle - self.aiFrom; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  const k = Math.min(1, self.aiT / 0.7), e = 1 - Math.pow(1 - k, 3);
  self.angle = self.aiFrom + da * e + (k < 1 ? Math.sin(self.aiT * 9) * 0.01 * (1 - k) : 0);
  self.power = self.aiT < 0.85 ? 0 : Math.min(s.power, (self.aiT - 0.85) / 0.45 * s.power);
  self.spin = s.spin || { follow: 0, side: 0 };
  if (self.aiT >= 1.45) { self.plan = null; strike(self, game, s.angle, s.power, self.spin); }
}

function strike(self, game, angle, power, spin) {
  const m = self.match;
  if (power < 0.02 || m.phase !== "aim") { self.power = 0; return; }
  self.angle = angle;
  self.striking = true; self.strikePull = 0.035 + power * 0.22;
  // The cue slides forward to the ball, then the ball goes.
  const steps = 4;
  for (let i = 1; i <= steps; i++) game.wait(i * 0.016, () => { self.strikePull = Math.max(0, (0.035 + power * 0.22) * (1 - i / steps)); });
  game.wait(0.07, () => {
    self.striking = false; self.power = 0;
    self.shotPots = 0;
    shoot(m, angle, power, spin);
    game.sound("hit", 0.3 + power * 0.6);
    if (power > 0.85) { game.shake(0.01, 0.15); game.vibrate(25); }
    if (m.shot && m.shot.brk) game.popText("Break!", [m.cue.x, m.cue.y + 0.18, 1], { color: "#FFFFFF", size: 0.09, rise: 0.14, life: 0.7 });
  });
}

behaviour("Pool table", {
  settings: { demo: false },
  start(me, game) {
    this.levelNo = this.demo ? 3 : clamp(Math.floor(Number(game.get("level") || 1)), 1, OPPONENTS.length);
    this.seed = Math.floor(game.random(1, 1e9));
    const f = (n) => game.find(n);
    this.ballArt = []; for (let n = 0; n <= 15; n++) this.ballArt[n] = f(n === 0 ? "Cue ball" : "Ball " + n);
    this.art = { cue: f("Cue"), line1: f("Aim line"), line2: f("Aim line 2"), line3: f("Aim line 3"), ghost: f("Ghost ball"), hand: f("Hand ring"),
      track: f("Power track"), fill: f("Power fill"), handle: f("Power handle"), spinBall: f("Spin ball"), spinDot: f("Spin dot") };
    this.icons = { p: [], c: [] };
    for (let k = 1; k <= 7; k++) { this.icons.p.push(f("Icon you " + k)); this.icons.c.push(f("Icon them " + k)); }
    this.icon8 = f("Icon 8");
    this.drag = null; this.badPlace = false;
    newRack(this, game);
    if (!this.demo) {
      // Under the names at the top: the turn line, the potted balls, the table and the controls.
      frameScene(game, 1.2, 1.275, -1.365, game.feed && game.feed.mode ? 34 : 78, 4);
      const o = this.match.opp;
      game.set("oppName", o.name + " · " + o.title);
      game.popText("vs " + o.name, [0, 0.2, 1], { color: "#FFFFFF", size: 0.13, rise: 0.1, life: 1.4 });
      game.popText(o.title, [0, 0.05, 1], { color: "#FFE066", size: 0.08, rise: 0.1, life: 1.4 });
      game.sound("whistle", 0.4);
    }
  },
  update(me, game, dt) {
    const m = this.match;
    if (m.phase === "roll") {
      this.acc += Math.min(dt, 0.1);
      while (this.acc >= 1 / 120 && m.phase === "roll") {
        this.acc -= 1 / 120;
        for (const ev of stepMatch(m, 1 / 120)) react(this, me, game, ev);
      }
      if (m.phase !== "roll") rulesSaid(this, me, game);
    } else if (m.phase === "aim" && !m.winner && !this.striking && (m.turn === "c" || this.demo)) aiTurn(this, game, dt);
    drawBalls(this); drawIcons(this, game); drawAim(this, game); drawControls(this, game); hud(this, game);
  },
  on: {
    pointerDown(me, game, p) {
      const m = this.match, w = p.world;
      if (!w || this.demo || m.turn !== "p" || m.phase !== "aim" || m.winner || this.striking) return;
      const x = w[0], y = w[1];
      if (Math.abs(y - BAR.y) < 0.09 && x > BAR.x0 - 0.08 && x < BAR.x1 + 0.08) { this.drag = { kind: "power", x0: x }; game.vibrate(5); return; }
      if (Math.hypot(x - SPIN.x, y - SPIN.y) < SPIN.r * 1.3) { this.drag = { kind: "spin" }; setSpin(this, x, y); return; }
      if (m.inHand && Math.hypot(x - m.cue.x, y - m.cue.y) < 0.09) { this.drag = { kind: "place", dx: m.cue.x - x, dy: m.cue.y - y }; return; }
      if (onTable(x, y)) { this.drag = { kind: "aim" }; aimAt(this, x, y); }
    },
    pointerMove(me, game, p) {
      const d = this.drag, w = p.world, m = this.match;
      if (!d || !w) return;
      if (d.kind === "aim") aimAt(this, w[0], w[1]);
      else if (d.kind === "spin") setSpin(this, w[0], w[1]);
      else if (d.kind === "power") this.power = clamp((d.x0 - w[0]) / (BAR.x1 - BAR.x0), 0, 1);
      else if (d.kind === "place") {
        const x = w[0] + d.dx, y = w[1] + d.dy;
        this.badPlace = !placeCue(m, x, y);
      }
    },
    pointerUp(me, game, p) {
      const d = this.drag;
      this.drag = null; this.badPlace = false;
      if (!d) return;
      // A touch the game feed took (its first move was up or down) never shoots.
      if (d.kind === "power" && !(p && p.cancelled)) strike(this, game, this.angle, this.power, this.spin);
    },
    keyDown(me, game, key) {
      const m = this.match;
      if (this.demo || m.turn !== "p" || m.phase !== "aim") return;
      if (key === "ArrowLeft") this.angle += 0.6 * Math.PI / 180;
      else if (key === "ArrowRight") this.angle -= 0.6 * Math.PI / 180;
      else if (key === "ArrowUp") this.power = clamp(this.power + 0.05, 0, 1);
      else if (key === "ArrowDown") this.power = clamp(this.power - 0.05, 0, 1);
      else if (key === " " || key === "Enter") strike(this, game, this.angle, this.power || 0.5, this.spin);
    },
  },
});

function aimAt(self, x, y) {
  const c = self.match.cue;
  if (Math.hypot(x - c.x, y - c.y) < 0.02) return;
  self.angle = Math.atan2(y - c.y, x - c.x);
}
function setSpin(self, x, y) {
  let sx = (x - SPIN.x) / (SPIN.r * 0.72), sy = (y - SPIN.y) / (SPIN.r * 0.72);
  const l = Math.hypot(sx, sy);
  if (l > 1) { sx /= l; sy /= l; }
  if (l < 0.18) { sx = 0; sy = 0; }
  self.spin = { side: sx, follow: sy };
}
`;

// ---------- art ----------

const BG = '#0C1A26';
const CLOTH = '#1F7A4D', CUSHION = '#16603B', WOOD = '#5A3420', WOOD_DARK = '#3C2214';
const POST: PostSettings = { enabled: true, bloom: 0.22, bloomThreshold: 0.82, vignette: 0.3, saturation: 1.08, contrast: 1, brightness: 1.0, fringing: 0, sharpen: 0.2 };
const BALL_COLORS = ['#F7F3E8', '#F2C12E', '#2B59C3', '#D7263D', '#6A3FB5', '#F26B1D', '#1E8C4E', '#7A1F2B', '#111317'];
const W = 0.96, L = 1.92, R = 0.03;

/** A flat disc (an unlit sphere squashed flat), or a ring (a torus seen from above). */
function disc(name: string, pos: Vec3, r: number, color: string, o: { parent?: string; ring?: boolean; visible?: boolean; sy?: number; opacity?: number } = {}): SceneObject {
  const d = newObject('primitive', name, pos);
  d.scale = o.ring ? [r * 2, r * 2, r * 2] : [r * 2, r * 2 * (o.sy ?? 1), 0.01];
  if (o.ring) d.rotation = [90, 0, 0];
  d.render = { primitive: o.ring ? 'torus' : 'sphere', material: { color, unlit: true, ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) }, castShadows: false, receiveShadows: false };
  d.physics = undefined;
  if (o.parent) d.parent = o.parent;
  if (o.visible === false) d.visible = false;
  d.ignoreTaps = true;
  return d;
}
function q(name: string, pos: Vec3, w: number, h: number, color: string, o: { parent?: string; rot?: number; about?: string; visible?: boolean } = {}): SceneObject {
  const s = quad(name, pos, w, h, color, { ignoreTaps: true, ...(o.parent ? { parent: o.parent } : {}), ...(o.rot ? { rot: o.rot } : {}), ...(o.about ? { about: o.about } : {}), ...(o.visible === false ? { visible: false } : {}) });
  s.physics = undefined;
  return s;
}

/** One ball: shadow, body (a stripe is a white ball with a wide coloured band), number spot, number, shine. */
function ball(n: number, pos: Vec3): SceneObject[] {
  const name = n === 0 ? 'Cue ball' : `Ball ${n}`;
  const g = newObject('group', name, pos);
  g.about = n === 0 ? 'The cue ball: the play script moves it where the table physics says.' : `Ball ${n} (${n === 8 ? 'the 8' : n < 8 ? 'a solid' : 'a stripe'}); the play script moves it.`;
  g.ignoreTaps = true;
  const col = BALL_COLORS[n > 8 ? n - 8 : n];
  const out: SceneObject[] = [g, disc(`${name} shadow`, [0.006, -0.007, -0.02], R * 1.02, '#000000', { parent: g.id, opacity: 0.35 })];
  if (n > 8) {
    out.push(disc(`${name} body`, [0, 0, 0], R, '#F7F3E8', { parent: g.id }));
    out.push(disc(`${name} band`, [0, 0, 0.002], R * 0.97, col, { parent: g.id, sy: 0.56 }));
  } else out.push(disc(`${name} body`, [0, 0, 0], R, col, { parent: g.id }));
  if (n > 0) {
    out.push(disc(`${name} spot`, [0, 0, 0.004], R * 0.46, '#FFFFFF', { parent: g.id }));
    out.push(words(`${name} number`, String(n), [0, -0.0005, 0.006], R * 0.75, '#14161B', g.id));
  } else out.push(disc(`${name} dot`, [0, 0, 0.004], R * 0.14, '#D7263D', { parent: g.id }));
  out.push(disc(`${name} shine`, [-R * 0.38, R * 0.42, 0.008], R * 0.22, '#FFFFFF', { parent: g.id, opacity: 0.55 }));
  return out;
}

/** The table: rails, cushions, cloth, markings, pockets and the ball rack. */
function table(): SceneObject[] {
  const out: SceneObject[] = [];
  const fw = W + 0.21, fl = L + 0.21;
  out.push(q('Table shadow', [0.03, -0.04, -0.06], fw + 0.04, fl + 0.04, '#050B11'));
  out.push(q('Rail', [0, 0, -0.05], fw, fl, WOOD, { about: 'The wooden rail round the table.' }));
  out.push(q('Rail inner', [0, 0, -0.045], fw - 0.05, fl - 0.05, WOOD_DARK));
  out.push(q('Cushions', [0, 0, -0.04], W + 0.06, L + 0.06, CUSHION));
  out.push(q('Cloth', [0, 0, -0.03], W, L, CLOTH, { about: 'The cloth: drag on it to aim.' }));
  out.push(q('Cloth light', [0, 0.1, -0.028], W * 0.8, L * 0.7, '#23875A'));
  out.push(q('Head string', [0, -L / 4, -0.025], W, 0.004, '#2E9466'));
  out.push(disc('Foot spot', [0, L / 4, -0.024], 0.007, '#9BD8B6'));
  out.push(disc('Head spot', [0, -L / 4, -0.024], 0.007, '#9BD8B6'));
  // Diamonds on the rails.
  for (let i = 1; i <= 3; i++) for (const s of [-1, 1]) out.push(disc(`Diamond short ${i}${s > 0 ? 'T' : 'B'}`, [(i - 2) * W / 4, s * (L / 2 + 0.07), -0.02], 0.009, '#E8D8B0'));
  for (const i of [1, 2, 3, 5, 6, 7]) for (const s of [-1, 1]) out.push(disc(`Diamond long ${i}${s > 0 ? 'R' : 'L'}`, [s * (W / 2 + 0.07), (i - 4) * L / 8, -0.02], 0.009, '#E8D8B0'));
  const pockets: Array<[number, number, number]> = [[-(W / 2 + 0.012), -(L / 2 + 0.012), 0.062], [W / 2 + 0.012, -(L / 2 + 0.012), 0.062], [-(W / 2 + 0.03), 0, 0.058], [W / 2 + 0.03, 0, 0.058], [-(W / 2 + 0.012), L / 2 + 0.012, 0.062], [W / 2 + 0.012, L / 2 + 0.012, 0.062]];
  pockets.forEach(([x, y, r], i) => {
    out.push(disc(`Pocket ${i + 1} rim`, [x, y, -0.015], r + 0.012, '#9A7A4A'));
    out.push(disc(`Pocket ${i + 1}`, [x, y, -0.01], r, '#06080B'));
  });
  return out;
}

/** Cue stick (its tip at the group origin, pointing +x), guide lines, ghost ball, ball-in-hand ring. */
function cueAndGuide(): SceneObject[] {
  const cue = newObject('group', 'Cue', [0, -3, 0.3]);
  cue.about = 'The cue stick: the play script puts its tip behind the cue ball, pulled back with the power.';
  cue.ignoreTaps = true;
  const len = 1.15;
  const out: SceneObject[] = [cue,
    q('Cue shadow', [-len / 2 + 0.01, -0.012, -0.01], len, 0.022, '#000000', { parent: cue.id }),
    q('Cue butt', [-len * 0.78, 0, 0], len * 0.44, 0.026, '#2A1A10', { parent: cue.id }),
    q('Cue wrap', [-len * 0.58, 0, 0.001], 0.14, 0.024, '#C9A227', { parent: cue.id }),
    q('Cue shaft', [-len * 0.27, 0, 0], len * 0.54, 0.018, '#E2C48E', { parent: cue.id }),
    q('Cue ferrule', [-0.012, 0, 0.001], 0.018, 0.017, '#F4F1E6', { parent: cue.id }),
    q('Cue tip', [-0.002, 0, 0.002], 0.006, 0.016, '#3B6FB6', { parent: cue.id }),
  ];
  const line = (name: string, h: number) => { const l = q(name, [0, -3, 0.06], 1, h, '#FFFFFF', { visible: false }); l.sprite!.color = '#FFFFFF'; return l; };
  out.push(line('Aim line', 0.006), line('Aim line 2', 0.005), line('Aim line 3', 0.004));
  const ghost = disc('Ghost ball', [0, -3, 0.07], R, '#FFFFFF', { ring: true, visible: false });
  ghost.about = 'Where the cue ball will touch the first ball or cushion (red: not a ball you may hit first).';
  const hand = disc('Hand ring', [0, -3, 0.09], R * 1.7, '#7CFFB2', { ring: true, visible: false });
  hand.about = 'Ball in hand: drag the cue ball anywhere free (green) on the table.';
  out.push(ghost, hand);
  return out;
}

/** The power track (pull the handle left), the spin ball, and the group icons in the top band. */
function controls(): SceneObject[] {
  const y = -1.2;
  const out: SceneObject[] = [
    q('Control band', [0, y - 0.115, 0.25], 2.8, 0.5, '#0A141E', { about: 'The control strip under the table.' }),
    q('Power track edge', [(-0.22 + 0.56) / 2, y, 0.29], 0.78 + 0.066, 0.091, '#7F95AB'),
    q('Power track', [(-0.22 + 0.56) / 2, y, 0.3], 0.78 + 0.05, 0.075, '#33475A', { about: 'Power: drag the handle to the left to pull the cue back, let go to shoot.' }),
    q('Power fill', [0.56, y, 0.32], 0.001, 0.055, '#4BD37B'),
    q('Power handle', [0.56, y, 0.34], 0.05, 0.11, '#F4F1E6'),
    words('Power label', 'PULL ◀ TO SHOOT', [0.17, y - 0.103, 0.33], 0.07, '#E6EEF7'),
    disc('Spin ball', [-0.45, y, 0.3], 0.1, '#F4F1E6'),
    disc('Spin cross h', [-0.45, y, 0.31], 0.1, '#D9D2C2', { sy: 0.03 }),
    disc('Spin cross v', [-0.45, y, 0.31], 0.003, '#D9D2C2', { sy: 33 }),
    disc('Spin dot', [-0.45, y, 0.34], 0.018, '#D7263D'),
    words('Spin label', 'SPIN', [-0.45, y - 0.133, 0.33], 0.06, '#E6EEF7'),
  ];
  out.find((o) => o.name === 'Spin ball')!.about = 'Spin: touch where the cue hits the ball (top: follow, bottom: draw back, sides: english).';
  // Group icons: yours left, theirs right, the 8 in the middle.
  for (let k = 1; k <= 7; k++) {
    out.push(disc(`Icon you ${k}`, [-0.5 + (k - 1) * 0.058, 1.135, 0.3], 0.022, '#55606E', { opacity: 0.25 }));
    out.push(disc(`Icon them ${k}`, [0.5 - (k - 1) * 0.058, 1.135, 0.3], 0.022, '#55606E', { opacity: 0.25 }));
  }
  out.push(disc('Icon 8', [0, 1.135, 0.3], 0.026, '#111317', { opacity: 0.55 }), words('Icon 8 number', '8', [0, 1.134, 0.31], 0.024, '#FFFFFF'));
  return out;
}

function tableScene(name: string, demo: boolean, scriptId: string, scriptName: string): Scene {
  const s = flatScene(name, BG, 1.35, POST);
  s.objects.find((o) => o.kind === 'camera')!.position = [0, -0.01, 10];
  const ctrl = newObject('group', 'Table', [0, 0, 0]);
  ctrl.about = demo ? 'Runs the table by itself behind the title (Pool table script, demo).' : 'Runs the match: the Pool table script (physics, rules, the computer player, your touches).';
  ctrl.behaviours = [newBehaviour('script', scriptId, scriptName, { demo })];
  const balls: SceneObject[] = [];
  for (let n = 0; n <= 15; n++) balls.push(...ball(n, [0, -3 - n * 0.1, 0.1]));
  s.objects.push(
    q('Backdrop glow', [0, 0, -0.2], 2.8, 4, '#12283A'),
    ...table(), ...balls, ...cueAndGuide(), ...controls(), ctrl,
  );
  return s;
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#B8C6D6', panel: 'rgba(8,18,30,0.88)', gold: '#FFD23C' };

export function poolBreakProject(): Project {
  const p = newProject('Pool Break', '2d');
  p.example = 'poolbreak';
  p.settings.ui = { theme: 'sport', primary: '#FFC93C', accent: '#2FB36E', text: '#FFFFFF', panel: 'rgba(10,22,36,0.92)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('turnLine', ''), newVariable('youLine', 'You'), newVariable('cpuLine', ''), newVariable('oppName', ''), newVariable('myTurn', false),
    // The live score in a game feed (your balls down, +1 for the 8 on a win); the plain game leaves it at 0.
    newVariable('potted', 0),
  ];
  const play = newScript('Pool table', 'developer', POOL_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Play itself (the title screen)', value: false }];
  play.steps = [
    'Build the table in the engine\'s table physics (game.discs): cushions with angled jaws, six pockets, fifteen balls racked with the 8 in the middle, the cue ball behind the head string.',
    'Your turn: drag on the cloth to aim (the guide shows the first ball or cushion, where that ball goes and the first bounce); touch the spin ball for follow, draw or side; pull the power handle left and let go to shoot.',
    'The balls roll with real collisions, spin and cushions; potted balls drop with a pop. When everything stops, the 8-ball rules decide: groups, fouls and ball in hand, another turn after a pot, the 8 last.',
    'The computer tries its best candidate shots out on a copy of the table, turns its cue onto the line and strikes, missing by more or less with its skill.',
    'Win to earn stars (one, one more for no fouls, one more with three of their balls still up) and open the next opponent.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each opponent tile from the saved progress: stars, fewest shots, lock.', 'Tap an open opponent to play them.'];
  picker.settings = [{ key: 'count', label: 'Opponents', value: POOL_OPPONENTS.length, min: 1, max: 12, step: 1 }];
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Table HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{youLine}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{cpuLine}', anchor: 'top', align: 'right', size: 'small', color: '#C9D6E4' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'vs {oppName}', anchor: 'center', color: '#B8C6D6' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Opponents', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'POOL BREAK', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '8-ball against six table sharks', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drag to aim · pull the handle back and let go · touch the little ball for spin', anchor: 'bottom', size: 'small', color: '#E6EEF7' }),
    // In a game feed this title is the card's preview: no Play button and no saved stars there.
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const game = tableScene('Play', false, play.id, play.name);
  game.about = 'One match of 8-ball against the chosen opponent. The Pool table script runs the physics, the rules and the opponent and moves the balls, the cue and the guide.';
  game.hud = [hud.id];
  const turn = words('Turn line', '{turnLine}', [0, 1.215, 0.33], 0.085, '#FFD23C');
  turn.about = 'Whose turn it is, in a row of its own between the names and the potted balls.';
  game.objects.push(turn);
  game.rules = [saveProgressRule()];

  const menu = tableScene('Menu', true, play.id, play.name);
  menu.about = 'The title: two players play a match by themselves on the table behind the title.';
  menu.hud = [menuScreen.id];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: POOL_OPPONENTS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const tiles = levelTiles(POOL_OPPONENTS.map((o) => o.name), {
    w: 3.1, h: 2.5, gap: 0.3, cols: 2, center: [0, -0.7], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6EEF7',
    labelSize: 0.5, starsSize: 0.44, infoSize: 0.3, labelY: 0.55, starsY: -0.42, infoY: -0.9, sub: { color: '#CFE3D6', size: 0.28, y: 0.08 },
  }, lockArt.id, POOL_OPPONENTS.map((o) => o.title));
  const decor = [
    quad('Felt strip', [0, 6.4, -0.5], 9, 1.4, CLOTH, { ignoreTaps: true }),
    ...[1, 2, 3, 4, 5].map((n, i) => { const d = disc(`Decor ball ${n}`, [-1.6 + i * 0.8, 6.4, -0.4], 0.26, BALL_COLORS[n]); return d; }),
  ];
  const levels = levelsScene(BG, 8.2, POST, tiles, picker, { count: POOL_OPPONENTS.length, playScene: 'Play', tileColor: '#1F7A4D', doneColor: '#2B59C3', lockedColor: '#26323F', perfectColor: '#C9A227' }, levelsHudScreen.id, decor);

  p.scenes = [menu, levels, game];
  p.start = menu.id;
  return p;
}
