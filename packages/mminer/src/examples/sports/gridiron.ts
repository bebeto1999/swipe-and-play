/**
 * Gridiron Drive: retro 7-on-7 American football seen from above, the field running up the portrait
 * screen. Pick one of four plays (or kick on 4th down), the QB drops back while the receivers run
 * their routes and the defence covers them; touch the open receiver and let go to throw (the pass
 * leads him to where he will be), then steer the catcher left and right and tap to juke past the
 * tacklers. Downs, first downs, sacks, interceptions, field goals and punts; the other team's drives
 * are simulated between yours. A six-week season against original teams that get faster and smarter.
 *
 * Built the way a studio user would: the field, the fourteen players (body, helmet, stripe, shadow),
 * the ball, the lines, the play cards and the kick arrow are scene objects; the play script runs the
 * game (GRID_CORE: routes as exact paths, man and deep coverage with a reaction lag, blocks with a
 * hold time, rushers, catches contested by the nearest defender, tackles) and moves the art.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule, saveProgressRule, when, words, type ScreenColors } from '../arcadekit';
import { disc, flat, group } from './kit';

export interface GridTeam { name: string; short: string; color: string; color2: string; spd: number; react: number; hold: number; rush: number; tackle: number; hands: number; td: number; fg: number }

/** The season: each week a team that covers tighter, rushes faster, tackles surer and scores more. */
export const GRID_TEAMS: GridTeam[] = [
  { name: 'Maple Moose', short: 'MOO', color: '#B23A2E', color2: '#F2E3C6', spd: 0.8, react: 0.55, hold: 4.0, rush: 4.6, tackle: 0.6, hands: 0.08, td: 0.14, fg: 0.14 },
  { name: 'Harbor Hawks', short: 'HAW', color: '#1D7874', color2: '#F4F1E6', spd: 0.86, react: 0.48, hold: 3.6, rush: 5.0, tackle: 0.66, hands: 0.12, td: 0.2, fg: 0.16 },
  { name: 'Canyon Coyotes', short: 'COY', color: '#D9822B', color2: '#3B2A1E', spd: 0.9, react: 0.42, hold: 3.3, rush: 5.3, tackle: 0.72, hands: 0.16, td: 0.26, fg: 0.18 },
  { name: 'Iron Valley Miners', short: 'MIN', color: '#4A4E57', color2: '#F2C12E', spd: 0.94, react: 0.36, hold: 3.0, rush: 5.6, tackle: 0.78, hands: 0.2, td: 0.32, fg: 0.2 },
  { name: 'Bayou Gators', short: 'GAT', color: '#2E7D32', color2: '#F7D24A', spd: 0.98, react: 0.3, hold: 2.7, rush: 5.9, tackle: 0.84, hands: 0.24, td: 0.38, fg: 0.22 },
  { name: 'Metro Comets', short: 'COM', color: '#5B2A86', color2: '#FFB400', spd: 1.03, react: 0.24, hold: 2.4, rush: 6.3, tackle: 0.9, hands: 0.28, td: 0.45, fg: 0.24 },
];

export interface GridPlay { name: string; sub: string; kind: 'pass' | 'run'; routes: Record<string, { pts: number[][]; sit?: boolean } | null> }

/** Routes: waypoints [toward the middle, up the field] from where the player lines up. */
export const GRID_PLAYS: GridPlay[] = [
  { name: 'Slants', sub: 'Quick, short, safe', kind: 'pass', routes: { WR1: { pts: [[0, 2], [5, 7]] }, WR2: { pts: [[0, 2], [5, 7]] }, TE: { pts: [[0, 4], [-6, 5]] }, RB: null } },
  { name: 'Deep Shot', sub: 'Go route and a post', kind: 'pass', routes: { WR1: { pts: [[0, 30]] }, WR2: { pts: [[0, 10], [6, 24]] }, TE: { pts: [[0, 8], [1, 6.5]], sit: true }, RB: { pts: [[-5, 1.5]] } } },
  { name: 'Curl & Flat', sub: 'Sit down, swing out', kind: 'pass', routes: { WR1: { pts: [[0, 10], [1, 8.5]], sit: true }, WR2: { pts: [[0, 10], [1, 8.5]], sit: true }, TE: { pts: [[0, 3], [-7, 4]] }, RB: { pts: [[3, 1], [8, 4]] } } },
  { name: 'HB Dive', sub: 'Hand off up the middle', kind: 'run', routes: { RB: { pts: [[1.3, 3.5], [2.3, 7], [2.3, 40]] } } },
];

export const GRID_CORE = `// ---- Gridiron Drive core: the field, the plays, the players, the ball, downs and the game ----
// Yards: x across the field (sidelines at -HALF and HALF), y up the field: 0 is your goal line,
// 100 theirs, the end zones run 10 more. You always drive up the screen.
const HALF = 12, DT = 1 / 60, PLAY_CLOCK = 25, QUARTERS = 4, BALL_SPEED = 21;
const TEAMS = ${JSON.stringify(GRID_TEAMS)};
const PLAYS = ${JSON.stringify(GRID_PLAYS)};
const OFF = ["QB", "C", "G", "RB", "WR1", "WR2", "TE"];
const DEF = ["DL1", "DL2", "LB", "CB1", "CB2", "NB", "S"];
const SPEED = { QB: 4.6, C: 4, G: 4, RB: 6.8, WR1: 7.4, WR2: 7.4, TE: 6.4 };
const FORM = { QB: [0, -2.5], C: [0, -0.9], G: [-1.7, -0.9], RB: [-1.5, -5.5], WR1: [-10, -0.9], WR2: [10, -0.9], TE: [5, -1.4] };
const DFORM = { DL1: [0.8, 1.1], DL2: [-2.4, 1.1], LB: [-1, 5], CB1: [-10, 6], CB2: [10, 6], NB: [5, 5], S: [0, 13] };
const COVER = { CB1: "WR1", CB2: "WR2", NB: "TE", LB: "RB" };

function rngOf(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

function newGame(level, seed) {
  const n = clamp(Math.floor(level || 1), 1, TEAMS.length);
  return { level: n, T: TEAMS[n - 1], rng: rngOf(seed || 1), quarter: 1, you: 0, them: 0, los: 25, fd: 35, down: 1, phase: "huddle", clock: PLAY_CLOCK, P: null, timer: 0, events: [], stats: { att: 0, comp: 0, passYds: 0, rushYds: 0, tds: 0, ints: 0, sacks: 0, fgs: 0 }, over: false, kick: null, punt: null, theirs: null, plays: 0 };
}

function fgRange(g) { return 100 - g.los <= 35; }
function hasRoute(P, k) { return !!(P.play.routes && P.play.routes[k]); }
function inSign(k) { const x = FORM[k][0]; return x > 0.01 ? -1 : 1; }

/** Where a player running his route is t seconds after the snap: [x, y, vx, vy]. Exact, so a pass can lead him. */
function routePos(P, k, t, los) {
  const r = P.play.routes && P.play.routes[k];
  const sx = FORM[k][0], sy = los + FORM[k][1];
  if (!r || t <= 0) return [sx, sy, 0, 0];
  const s = inSign(k), sp = SPEED[k];
  let x = sx, y = sy, left = t * sp, ux = 0, uy = 1;
  for (const p of r.pts) {
    const tx = sx + p[0] * s, ty = sy + p[1];
    const L = Math.hypot(tx - x, ty - y);
    if (L < 1e-6) continue;
    ux = (tx - x) / L; uy = (ty - y) / L;
    if (left <= L) { x += ux * left; y += uy * left; left = 0; break; }
    left -= L; x = tx; y = ty;
  }
  let vx = ux * sp, vy = uy * sp;
  if (left > 0) { if (r.sit) { vx = 0; vy = 0; } else { x += ux * left; y += uy * left; } }
  if (Math.abs(x) > HALF - 0.6) { x = Math.sign(x) * (HALF - 0.6); vx = 0; }
  if (y > 109) { y = 109; vy = 0; }
  return [x, y, vx, vy];
}

function setupPlay(g, play) {
  const los = g.los;
  const P = { play, t: 0, o: {}, d: {}, ball: { state: "held", by: "QB", x: 0, y: los - 2.5, h: 0 }, carrier: null, carrierT: 0, steer: null, jukeT: 0, jukeDir: 1, immune: 0, cool: 0, engaged: {}, pressured: false, result: null, catchY: 0 };
  for (const k of OFF) P.o[k] = { k, x: FORM[k][0], y: los + FORM[k][1], vx: 0, vy: 0, auto: hasRoute(P, k) };
  for (const k of DEF) P.d[k] = { k, x: DFORM[k][0], y: los + DFORM[k][1], vx: 0, vy: 0, stun: 0 };
  return P;
}

/** Picks a card in the huddle: 0-3 the plays, 4 the kick (a field goal in range, a punt otherwise). */
function pickPlay(g, i) {
  if (g.phase !== "huddle") return false;
  if (i === 4) {
    if (g.down !== 4) return false;
    if (fgRange(g)) { g.phase = "kick"; g.kick = { dist: Math.round(100 - g.los + 17), t: 0, a: 0, done: false, good: false, fly: 0 }; g.events.push({ e: "set", name: "Field goal" }); }
    else { g.phase = "punt"; g.punt = { from: g.los - 12, land: Math.min(g.los + 36 + g.rng() * 10, 112), t: 0 }; g.events.push({ e: "punt" }); }
    return true;
  }
  if (!(i >= 0 && i < PLAYS.length)) return false;
  g.P = setupPlay(g, PLAYS[i]);
  g.phase = "pre"; g.timer = 0.7;
  g.events.push({ e: "set", name: PLAYS[i].name });
  return true;
}

function snap(g) {
  const P = g.P, T = g.T, r = g.rng;
  g.phase = "live"; P.t = 0; g.plays++;
  const blocksRB = P.play.kind === "pass" && !hasRoute(P, "RB");
  if (P.play.kind === "pass") {
    P.engaged.DL1 = { by: "C", until: T.hold * (0.9 + 0.2 * r()) };
    P.engaged.DL2 = { by: "G", until: T.hold * 0.85 * (0.9 + 0.2 * r()) + (blocksRB ? 0.9 : 0) };
  } else {
    P.engaged.DL1 = { by: "C", until: 1.3 + 0.4 * r() };
    P.engaged.DL2 = { by: "G", until: 0.9 + 0.4 * r() };
    P.engaged.CB1 = { by: "WR1", until: 2.0 };
    P.engaged.CB2 = { by: "WR2", until: 2.0 };
    P.engaged.NB = { by: "TE", until: 1.6 };
  }
  g.events.push({ e: "snap" });
}

function engagedNow(P, k) { const e = P.engaged[k]; return !!(e && P.t < e.until); }

function moveTo(p, tx, ty, sp) {
  const dx = tx - p.x, dy = ty - p.y, l = Math.hypot(dx, dy);
  if (l < 1e-6 || sp <= 0) { p.vx = 0; p.vy = 0; return; }
  const s = Math.min(sp, l / DT);
  p.vx = dx / l * s; p.vy = dy / l * s;
  p.x += p.vx * DT; p.y += p.vy * DT;
}

/** The receivers you can throw to on this play. */
function receivers(P) { return ["WR1", "WR2", "TE", "RB"].filter((k) => hasRoute(P, k) && P.play.kind === "pass"); }

/** Where a throw to receiver k now would meet him, and how long it flies. */
function leadFor(g, P, k) {
  const q = P.o.QB;
  let tau = 0.4, r = null;
  for (let i = 0; i < 8; i++) { r = routePos(P, k, P.t + tau, g.los); tau = Math.hypot(r[0] - q.x, r[1] - q.y) / BALL_SPEED + 0.15; }
  r = routePos(P, k, P.t + tau, g.los);
  return { k, x: r[0], y: r[1], T: tau, d: Math.hypot(r[0] - q.x, r[1] - q.y) };
}

function canThrow(g) { const P = g.P; return !!(P && g.phase === "live" && P.play.kind === "pass" && P.ball.state === "held" && P.ball.by === "QB"); }

/** The receiver a touch at (x, y) means: the nearest one within 6 yards, or null. */
function pickTarget(g, x, y) {
  if (!canThrow(g)) return null;
  const P = g.P;
  let best = null, bd = 6;
  for (const k of receivers(P)) { const o = P.o[k]; const d = Math.hypot(o.x - x, o.y - y); if (d < bd) { bd = d; best = k; } }
  return best;
}

/** Throws: to the receiver near (x, y), led to where he will be; or, with nobody near, to that spot. */
function throwAt(g, x, y) {
  if (!canThrow(g)) return false;
  const P = g.P, q = P.o.QB;
  if (Math.hypot(x - q.x, y - q.y) < 2) return false;
  const k = pickTarget(g, x, y);
  let tx = x, ty = y, T;
  if (k) { const L = leadFor(g, P, k); tx = L.x; ty = L.y; T = L.T; }
  else T = Math.hypot(x - q.x, y - q.y) / BALL_SPEED + 0.15;
  const d = Math.hypot(tx - q.x, ty - q.y);
  P.ball = { state: "air", to: k, fx: q.x, fy: q.y, tx, ty, t0: P.t, T, peak: Math.min(4.5, 0.8 + d * 0.09), x: q.x, y: q.y, h: 0 };
  g.stats.att++;
  g.events.push({ e: "throw", to: k, x: tx, y: ty });
  return true;
}

function steer(g, x) { if (g.P) { g.P.steer = x === null || x === undefined ? null : clamp(x, -HALF - 2, HALF + 2); if (g.P.steer !== null && g.P.carrier) g.P.o[g.P.carrier].auto = false; } }

/** A quick sideways hop away from the nearest tackler: tackles miss for a moment. */
function juke(g) {
  const P = g.P;
  if (!P || g.phase !== "live" || !P.carrier || P.cool > 0) return false;
  const c = P.o[P.carrier];
  let near = null, nd = 99;
  for (const k of DEF) { const d = P.d[k]; const x = dist(d, c); if (x < nd) { nd = x; near = d; } }
  P.jukeDir = near ? (c.x >= near.x ? 1 : -1) : 1;
  if (Math.abs(c.x + P.jukeDir * 2.5) > HALF - 0.5) P.jukeDir = -P.jukeDir;
  P.jukeT = 0.28; P.immune = 0.45; P.cool = 1.1; c.auto = false;
  g.events.push({ e: "juke", x: c.x, y: c.y });
  return true;
}

function kickWindow(k) { return Math.max(3.5, 14 - (k.dist - 20) * 0.32); }
function kickSwing(k) { return Math.sin(k.t * (2.2 + k.dist * 0.03)) * 30; }
function kickTap(g) {
  if (g.phase !== "kick" || !g.kick || g.kick.done) return false;
  const k = g.kick;
  k.done = true; k.good = Math.abs(k.a) <= kickWindow(k);
  g.events.push({ e: "kick", a: k.a });
  return true;
}

/** Ends the play: what happened and where the ball is. */
function endPlay(g, what, y, extra) {
  const P = g.P;
  if (P.result) return;
  P.result = Object.assign({ what, y }, extra || {});
  g.phase = "dead"; g.timer = what === "td" ? 2.2 : 1.5;
  P.ball.h = 0;
  g.events.push(Object.assign({ e: what, y, x: P.ball.x }, extra || {}));
}

/** One fixed step of a live play. */
function stepPlay(g) {
  const P = g.P, T = g.T, los = g.los;
  P.t += DT;
  P.jukeT = Math.max(0, P.jukeT - DT); P.immune = Math.max(0, P.immune - DT); P.cool = Math.max(0, P.cool - DT);
  const q = P.o.QB;
  // ---- offence ----
  if (P.play.kind === "pass" && P.ball.state === "held" && P.ball.by === "QB") moveTo(q, 0, los - 6, SPEED.QB);
  else if (P.play.kind === "run" && !P.carrier) moveTo(q, -0.6, los - 2.8, 2);
  for (const k of OFF) {
    if (k === "QB" || k === P.carrier) continue;
    const o = P.o[k];
    if (P.carrier && P.play.kind === "pass") { o.vx *= 0.9; o.vy *= 0.9; o.x += o.vx * DT; o.y += o.vy * DT; continue; }
    let blocking = null;
    for (const dk of DEF) { const e = P.engaged[dk]; if (e && e.by === k && P.t < e.until) blocking = P.d[dk]; }
    if (blocking) { moveTo(o, blocking.x, blocking.y - 1.0, SPEED[k]); continue; }
    if (hasRoute(P, k) && o.auto) { const r = routePos(P, k, P.t, los); o.x = r[0]; o.y = r[1]; o.vx = r[2]; o.vy = r[3]; continue; }
    if (k === "RB" && P.play.kind === "pass") { moveTo(o, q.x - 1.3, q.y + 1.0, 4); continue; }
    if (k === "C" || k === "G") { moveTo(o, FORM[k][0], los - 0.9 - Math.min(1.5, P.t * 0.8), 2); continue; }
    o.vx = 0; o.vy = 0;
  }
  // The hand-off on a run.
  if (P.play.kind === "run" && !P.carrier) {
    const rb = P.o.RB;
    if (P.t >= 0.55 || dist(rb, q) < 0.9) { P.carrier = "RB"; P.carrierT = P.t; P.ball = { state: "held", by: "RB", x: rb.x, y: rb.y, h: 0 }; g.events.push({ e: "handoff" }); if (P.steer !== null) rb.auto = false; }
  }
  // The ball carrier: his path (a run before you steer), straight on, or toward your finger.
  if (P.carrier) {
    const c = P.o[P.carrier];
    if (c.auto && hasRoute(P, P.carrier) && P.play.kind === "run") { const r = routePos(P, P.carrier, P.t, los); c.vx = (r[0] - c.x) / DT; c.vy = (r[1] - c.y) / DT; c.x = r[0]; c.y = r[1]; }
    else {
      const sp = (SPEED[P.carrier] || 6) * (P.play.kind === "pass" ? 0.92 : 1);
      let dx = 0, dy = 1;
      if (P.steer !== null) dx = clamp((P.steer - c.x) / 2.5, -1, 1) * 0.9;
      if (P.jukeT > 0) { dx = P.jukeDir * 1.7; dy = 0.5; }
      const l = Math.hypot(dx, dy), boost = P.jukeT > 0 ? 1.3 : 1;
      c.vx = dx / l * sp * boost; c.vy = dy / l * sp * boost;
      c.x += c.vx * DT; c.y += c.vy * DT;
    }
  }
  // ---- defence ----
  const cov = 7.2 * T.spd, pur = 7.0 * T.spd;
  for (const k of DEF) {
    const d = P.d[k];
    if (d.stun > 0) { d.stun -= DT; d.vx *= 0.9; d.vy *= 0.9; d.x += d.vx * DT; d.y += d.vy * DT; continue; }
    if (engagedNow(P, k)) { moveTo(d, d.x, d.y - 0.6, 0.4); continue; }
    if (P.carrier) {
      if (k !== "DL1" && k !== "DL2" && P.t - P.carrierT < T.react * 0.6) { d.vx = 0; d.vy = 0; continue; }
      const c = P.o[P.carrier], dd = dist(d, c), lead = Math.min(0.7, dd / pur);
      moveTo(d, c.x + c.vx * lead, c.y + c.vy * lead, pur * (k === "DL1" || k === "DL2" ? 0.85 : 1));
      continue;
    }
    if (P.ball.state === "air") {
      // Defenders read the throw a moment late, then break on the ball if they can get there.
      const b = P.ball, rem = Math.max(0, b.T - (P.t - b.t0));
      if (P.t - b.t0 > T.react * 0.8 && Math.hypot(d.x - b.tx, d.y - b.ty) < (rem + 0.2) * cov + 1.5) { moveTo(d, b.tx, b.ty, cov); continue; }
    }
    if (k === "DL1" || k === "DL2") {
      if (P.play.kind === "pass" && P.ball.state === "held" && P.ball.by === "QB") moveTo(d, q.x, q.y, T.rush);
      else moveTo(d, d.x, d.y - 0.5, 1.5);
      continue;
    }
    if (k === "S") {
      let deep = null;
      for (const rk of receivers(P)) { const o = P.o[rk]; if (!deep || o.y > deep.y) deep = o; }
      if (deep) moveTo(d, deep.x * 0.5, Math.max(los + 12, deep.y + 4), 6.5 * T.spd); else moveTo(d, 0, los + 9, 3);
      continue;
    }
    const man = COVER[k];
    if (man && hasRoute(P, man) && P.play.kind === "pass") {
      const r = routePos(P, man, P.t - T.react, los);
      const cushion = clamp(2.5 - P.t * 0.8, 0.8, 2.5);
      moveTo(d, r[0], r[1] + cushion, cov);
      continue;
    }
    // Zone: drop to a spot under the middle and watch the QB.
    moveTo(d, clamp(q.x * 0.5 + (k === "LB" ? -2 : 2), -HALF, HALF), los + 5, 4);
  }
  // ---- the ball ----
  const b = P.ball;
  if (b.state === "held") { const h = P.o[b.by]; b.x = h.x; b.y = h.y; b.h = 0; }
  else if (b.state === "air") {
    const s = (P.t - b.t0) / b.T;
    if (s >= 1) { arrive(g, P); if (P.result) return; }
    else { b.x = b.fx + (b.tx - b.fx) * s; b.y = b.fy + (b.ty - b.fy) * s; b.h = 4 * b.peak * s * (1 - s); }
  }
  // ---- checks ----
  if (b.state === "held" && b.by === "QB" && P.play.kind === "pass") {
    for (const k of ["DL1", "DL2"]) {
      const d = P.d[k];
      if (engagedNow(P, k) || d.stun > 0) continue;
      const x = dist(d, q);
      if (!P.pressured && x < 3.5) { P.pressured = true; g.events.push({ e: "pressure", x: q.x, y: q.y }); }
      if (x < 1.0) { g.stats.sacks++; endPlay(g, q.y <= 0 ? "safety" : "sack", q.y, { by: k }); return; }
    }
  }
  if (P.carrier) {
    const c = P.o[P.carrier];
    if (c.y >= 100) { endPlay(g, "td", 100, { by: P.carrier }); return; }
    if (Math.abs(c.x) > HALF) { endPlay(g, c.y <= 0 ? "safety" : "out", c.y, { by: P.carrier }); return; }
    for (const k of DEF) {
      const d = P.d[k];
      if (d.stun > 0 || engagedNow(P, k) || P.immune > 0) continue;
      if (dist(d, c) < 0.95) {
        if (g.rng() < T.tackle) { const y = c.y + Math.max(0, c.vy) * 0.08; endPlay(g, y <= 0 ? "safety" : "tackle", y, { by: k }); return; }
        d.stun = 1.1; d.vx = -d.vx * 0.3; d.vy = -d.vy * 0.3;
        g.events.push({ e: "broken", x: c.x, y: c.y });
      }
    }
  }
}

/** The ball comes down: caught, broken up, intercepted or on the grass. */
function arrive(g, P) {
  const b = P.ball, T = g.T;
  let nd = 99, nk = null;
  for (const k of DEF) { const d = P.d[k]; if (d.stun > 0 || engagedNow(P, k)) continue; const x = Math.hypot(d.x - b.tx, d.y - b.ty); if (x < nd) { nd = x; nk = k; } }
  const R = b.to ? P.o[b.to] : null;
  const inPlay = Math.abs(b.tx) <= HALF && b.ty <= 110;
  const there = !!(R && inPlay && Math.hypot(R.x - b.tx, R.y - b.ty) < 1.3);
  b.x = b.tx; b.y = b.ty; b.h = 0;
  if (inPlay && nd < 0.8 && g.rng() < 0.12 + T.hands) {
    g.stats.ints++;
    P.ball = { state: "held", by: null, x: b.tx, y: b.ty, h: 0 };
    endPlay(g, "int", b.ty, { by: nk });
    return;
  }
  if (there) {
    const pb = nd < 0.8 ? 0.5 : nd < 1.8 ? (1.8 - nd) * 0.35 * (0.6 + T.hands * 2) : 0.03;
    if (g.rng() >= pb) {
      g.stats.comp++;
      P.carrier = b.to; P.carrierT = P.t; P.catchY = b.ty;
      R.auto = false; R.x = b.tx; R.y = b.ty;
      P.ball = { state: "held", by: b.to, x: b.tx, y: b.ty, h: 0 };
      g.events.push({ e: "catch", by: b.to, x: b.tx, y: b.ty, open: nd });
      if (b.ty >= 100) endPlay(g, "td", 100, { by: b.to });
      return;
    }
    P.ball = { state: "dead", x: b.tx, y: b.ty, h: 0 };
    endPlay(g, "incomplete", g.los, { how: nd < 2 ? "breakup" : "drop", by: nk });
    return;
  }
  P.ball = { state: "dead", x: b.tx, y: b.ty, h: 0 };
  endPlay(g, "incomplete", g.los, { how: "miss" });
}

/** The other team's drive, simulated: the closer they start to your goal, the likelier they score. */
function theirDrive(g, ytg) {
  const T = g.T, r = g.rng();
  const f = clamp(0.55 + 0.45 * 75 / Math.max(8, ytg), 0.7, 2.4);
  const pTD = Math.min(0.92, T.td * f), pFG = Math.min(1 - pTD, T.fg * Math.min(1.5, f));
  const plays = 3 + Math.floor(g.rng() * 9);
  if (r < pTD) return { pts: 7, text: "TOUCHDOWN", line: plays + " plays, " + Math.round(ytg) + " yards" };
  if (r < pTD + pFG) return { pts: 3, text: "FIELD GOAL", line: plays + " plays, then a kick" };
  const stops = ["PUNT", "STOPPED ON 4TH DOWN", "INTERCEPTED BY YOUR D!", "FUMBLE! YOUR BALL"];
  return { pts: 0, text: stops[Math.floor(g.rng() * stops.length)], line: "Your defence holds" };
}

/** Your drive is over: they get the ball (ytg = yards they need for a touchdown). */
function endDrive(g, why, ytg) {
  const d = theirDrive(g, ytg);
  g.them += d.pts;
  g.theirs = Object.assign({ why }, d);
  g.phase = "theirs"; g.timer = 3.2; g.P = null;
  g.events.push({ e: "theirs", why, pts: d.pts, text: d.text });
}

function nextQuarter(g) {
  g.quarter++;
  if (g.quarter > QUARTERS && (g.you !== g.them || g.quarter > QUARTERS + 1)) { g.over = true; g.phase = "over"; g.events.push({ e: "over", you: g.you, them: g.them }); return; }
  g.los = 25; g.fd = 35; g.down = 1; g.phase = "huddle"; g.clock = PLAY_CLOCK;
  g.events.push({ e: "quarter", q: g.quarter });
}

/** After the whistle: the score, the downs and the line to gain. */
function afterPlay(g) {
  const P = g.P, r = P.result;
  if (r.what === "td") { g.you += 7; g.stats.tds++; trackYards(g, P, 100); endDrive(g, "td", 75); return; }
  if (r.what === "safety") { g.them += 2; endDrive(g, "safety", 60); return; }
  if (r.what === "int") { endDrive(g, "int", r.y >= 100 ? 80 : clamp(r.y, 1, 99)); return; }
  const spot = clamp(r.what === "incomplete" ? g.los : r.y, 0.5, 99.5);
  trackYards(g, P, spot);
  if (spot >= g.fd) { g.los = spot; g.down = 1; g.fd = Math.min(100, spot + 10); g.events.push({ e: "first", y: spot }); }
  else {
    g.los = spot; g.down++;
    if (g.down > 4) { g.events.push({ e: "downs" }); endDrive(g, "downs", spot); return; }
  }
  g.phase = "huddle"; g.clock = PLAY_CLOCK; g.P = null;
}
function trackYards(g, P, spot) {
  const gain = spot - g.los;
  if (!P.carrier) return;
  if (P.play.kind === "run") g.stats.rushYds += gain; else g.stats.passYds += gain;
}

/** Advances the game by one fixed step. */
function stepGame(g) {
  if (g.over) return;
  if (g.phase === "huddle") {
    g.clock -= DT;
    if (g.clock <= 0) { g.events.push({ e: "clock" }); pickPlay(g, g.down === 4 ? 4 : 0); }
    return;
  }
  if (g.phase === "pre") { g.timer -= DT; if (g.timer <= 0) snap(g); return; }
  if (g.phase === "live") { stepPlay(g); return; }
  if (g.phase === "dead") { g.timer -= DT; if (g.timer <= 0) afterPlay(g); return; }
  if (g.phase === "kick") {
    const k = g.kick;
    if (!k.done) { k.t += DT; k.a = kickSwing(k); if (k.t > 9) kickTap(g); return; }
    k.fly += DT;
    if (k.fly >= 1.3 && !k.said) {
      k.said = true;
      g.events.push({ e: "fg", good: k.good, dist: k.dist });
      if (k.good) { g.you += 3; g.stats.fgs++; }
      g.timer = 1.1;
    }
    if (k.said) { g.timer -= DT; if (g.timer <= 0) endDrive(g, k.good ? "fg" : "fgmiss", k.good ? 75 : Math.max(20, g.los - 7)); }
    return;
  }
  if (g.phase === "punt") {
    const p = g.punt;
    p.t += DT;
    if (p.t >= 2) endDrive(g, "punt", p.land >= 100 ? 80 : p.land);
    return;
  }
  if (g.phase === "theirs") { g.timer -= DT; if (g.timer <= 0) nextQuarter(g); return; }
}

/** Stars for a finished game: a win, by 10 or more, by 21 or more. */
function starsFor(g) {
  const m = g.you - g.them;
  return m <= 0 ? 0 : m >= 21 ? 3 : m >= 10 ? 2 : 1;
}

// ---- a steady player, for the title screen and the tests ----
function botChoose(g, rng) {
  const togo = g.fd - g.los;
  if (g.down === 4 && (fgRange(g) || togo > 2 || g.los < 45)) return 4;
  if (togo <= 2) return 3;
  return [0, 2, 1, 0, 2, 3][Math.floor(rng() * 6)];
}
function botStep(g, rng, think) {
  if (g.phase === "huddle") { if (g.clock < PLAY_CLOCK - (think || 1)) pickPlay(g, botChoose(g, rng)); return; }
  if (g.phase === "kick") { const k = g.kick; if (!k.done && k.t > 1 && Math.abs(k.a) < kickWindow(k) * 0.35) kickTap(g); return; }
  if (g.phase !== "live") return;
  const P = g.P, q = P.o.QB;
  if (canThrow(g) && P.t > 0.8) {
    let best = null, bs = -99;
    for (const k of receivers(P)) {
      const L = leadFor(g, P, k);
      if (Math.abs(L.x) > HALF - 0.5) continue;
      let open = 99;
      for (const dk of DEF) { if (engagedNow(P, dk)) continue; const d = P.d[dk]; open = Math.min(open, Math.hypot(d.x - L.x, d.y - L.y) - 7.2 * g.T.spd * Math.max(0, L.T - g.T.react * 0.8)); }
      const s = open + (L.y - g.los) * 0.05;
      if (open > 1.4 && s > bs) { bs = s; best = k; }
    }
    let danger = false;
    for (const k of ["DL1", "DL2"]) if (!engagedNow(P, k) && dist(P.d[k], q) < 2.4) danger = true;
    if (best && (bs > 2.2 || danger || P.t > 2.6)) { const o = P.o[best]; throwAt(g, o.x, o.y); return; }
    if (danger) { throwAt(g, HALF + 4, q.y + 12); return; }
    return;
  }
  if (P.carrier) {
    const c = P.o[P.carrier];
    let near = null, nd = 99;
    for (const k of DEF) { const d = P.d[k]; if (d.stun > 0 || engagedNow(P, k) || d.y < c.y - 1.5) continue; const x = dist(d, c); if (x < nd) { nd = x; near = d; } }
    if (near && nd < 7) {
      let side = c.x >= near.x ? 1 : -1;
      if (Math.abs(c.x + side * 4) > HALF - 1.5) side = -side;
      steer(g, c.x + side * 4);
      if (nd < 1.7 && P.cool <= 0) juke(g);
    } else if (!c.auto) steer(g, clamp(c.x, -HALF + 2, HALF - 2));
  }
}
`;

export const GRID_PLAY_SOURCE = GRID_CORE + PROGRESS_JS + `
// ---- the field on screen: players, ball, lines, cards, the kick, juice ----
const CARD = { w: 11.4, h: 4.6, x: 6.1, rows: [-17.6, -22.8], kickRow: -12.4 };
function deg(a) { return a * 180 / Math.PI; }
function ordinal(n) { return ["1st", "2nd", "3rd", "4th"][n - 1] || (n + "th"); }
function spotName(y) { y = Math.round(y); return y === 50 ? "the 50" : y < 50 ? "own " + y : "their " + (100 - y); }
function downText(g) {
  const togo = g.fd >= 100 ? "Goal" : String(Math.max(1, Math.round(g.fd - g.los)));
  return ordinal(g.down) + " & " + togo + " · " + spotName(g.los);
}
function quarterText(g) { return g.quarter > QUARTERS ? "OT" : "Q" + g.quarter; }

/** The five card rectangles in world space for the camera height cy (index 4 is the kick card). */
function cardRects(cy) {
  return [
    { i: 0, x: -CARD.x, y: cy + CARD.rows[0] }, { i: 1, x: CARD.x, y: cy + CARD.rows[0] },
    { i: 2, x: -CARD.x, y: cy + CARD.rows[1] }, { i: 3, x: CARD.x, y: cy + CARD.rows[1] },
    { i: 4, x: 0, y: cy + CARD.kickRow, wide: true },
  ];
}
function cardAt(self, x, y) {
  const g = self.g;
  for (const r of cardRects(self.camY)) {
    if (r.i === 4 && g.down !== 4) continue;
    const w = r.wide ? CARD.w * 2 + 0.8 : CARD.w;
    if (Math.abs(x - r.x) <= w / 2 && Math.abs(y - r.y) <= CARD.h / 2) return r.i;
  }
  return -1;
}

function place(a, x, y, z) { if (a) a.setPosition(x, y, z); }
function showIf(a, on) { if (!a) return; if (on && !a.visible) a.show(); else if (!on && a.visible) a.hide(); }

function draw(self, game, dt) {
  const g = self.g, P = g.P;
  if (P !== self.lastP) { self.face = {}; self.lastP = P; }
  // Camera: the line of scrimmage low on the screen in the huddle, then the ball.
  let want = g.los + 9;
  if (P && g.phase !== "huddle" && g.phase !== "pre") want = P.ball.y + 8;
  if (g.phase === "kick") want = (g.los - 7 + 110) / 2 - 4;
  if (g.phase === "punt") want = Math.min(g.punt.from + (g.punt.land - g.punt.from) * Math.min(1, g.punt.t / 1.6), 104) + 6;
  if (g.phase === "theirs" || g.phase === "over") want = self.camY;
  self.camY += (want - self.camY) * Math.min(1, dt * 3.5);
  if (game.camera) game.camera.setPosition(0, self.camY, 10);
  // Players.
  for (const k of OFF.concat(DEF)) {
    const a = self.pl[k];
    if (!a) continue;
    const p = P ? (P.o[k] || P.d[k]) : null;
    const off = OFF.includes(k);
    const x = p ? p.x : (off ? FORM[k][0] : DFORM[k][0]), y = p ? p.y : g.los + (off ? FORM[k][1] : DFORM[k][1]);
    const sp = p ? Math.hypot(p.vx, p.vy) : 0;
    if (sp > 0.5) self.face[k] = Math.atan2(p.vy, p.vx);
    else if (self.face[k] === undefined || !P) self.face[k] = off ? Math.PI / 2 : -Math.PI / 2;
    const bob = sp > 0.5 ? Math.sin(game.time * 18 + x) * 0.05 : 0;
    a.setPosition(x, y + bob, 0.5);
    a.setRotation(0, 0, deg(self.face[k]) - 90);
  }
  // The ball: on the ground, carried, or in the air (bigger and higher, its shadow on the grass).
  const b = P ? P.ball : { x: 0, y: g.los - 0.9, h: 0, state: "held", by: "C" };
  let bx = b.x, by = b.y, bh = b.h || 0;
  if (g.phase === "kick" && g.kick) { const k = g.kick, s = Math.min(1, k.fly / 1.3), a = (k.done ? k.a : 0) * Math.PI / 180; const d = (110 - (g.los - 7)) * s; bx = Math.sin(a) * d; by = g.los - 7 + Math.cos(a) * d; bh = 4 * 5 * s * (1 - s); }
  if (g.phase === "punt" && g.punt) { const p = g.punt, s = Math.min(1, p.t / 1.6); bx = 0; by = p.from + (p.land - p.from) * s; bh = 4 * 9 * s * (1 - s); }
  if (g.phase === "pre") { bx = 0; by = g.los - 0.5; }
  else if (b.state === "held" && b.by && P) { const f = self.face[b.by] || Math.PI / 2; bx += Math.cos(f) * 0.55; by += Math.sin(f) * 0.55; }
  place(self.ballShadow, bx + 0.15, by - 0.2, 0.45);
  place(self.ball, bx, by + bh * 0.55, 1.2);
  if (self.ball) {
    const s = 1 + bh * 0.07, B = self.ballScale;
    self.ball.setScale(B[0] * s, B[1] * s, B[2]);
    let r = 0;
    if (b.state === "air") r = deg(Math.atan2(b.ty - b.fy, b.tx - b.fx));
    else if (g.phase === "kick" || g.phase === "punt") r = game.time * 720;
    else if (b.state === "held" && b.by && self.face[b.by] !== undefined) r = deg(self.face[b.by]);
    self.ball.setRotation(0, 0, r);
  }
  // Lines.
  place(self.losLine, 0, g.los, 0.05);
  showIf(self.fdLine, g.fd < 100 && (g.phase === "huddle" || g.phase === "pre" || g.phase === "live" || g.phase === "dead"));
  place(self.fdLine, 0, g.fd, 0.05);
  // Aim: the line from the QB to your finger, the receiver it means and where the ball will meet him.
  const aiming = !!(self.aim && canThrow(g));
  showIf(self.aimLine, aiming); showIf(self.targetRing, false); showIf(self.leadRing, false);
  if (aiming) {
    const q = P.o.QB, ax = self.aim[0], ay = self.aim[1];
    const k = pickTarget(g, ax, ay);
    let tx = ax, ty = ay;
    if (k) { const L = leadFor(g, P, k); tx = L.x; ty = L.y; showIf(self.targetRing, true); place(self.targetRing, P.o[k].x, P.o[k].y, 0.4); showIf(self.leadRing, true); place(self.leadRing, tx, ty, 0.4); }
    const len = Math.hypot(tx - q.x, ty - q.y);
    place(self.aimLine, (q.x + tx) / 2, (q.y + ty) / 2, 0.42);
    self.aimLine.setScale(1, Math.max(0.1, len), 1);
    self.aimLine.setRotation(0, 0, deg(Math.atan2(ty - q.y, tx - q.x)) - 90);
  }
  // The ball carrier's ring.
  const carrier = P && P.carrier ? P.o[P.carrier] : null;
  showIf(self.carrierRing, !!carrier && g.phase === "live");
  if (carrier) { place(self.carrierRing, carrier.x, carrier.y, 0.4); const s = 1 + Math.sin(game.time * 10) * 0.08, C = self.ringScale; self.carrierRing.setScale(C[0] * s, C[1] * s, C[2] * s); }
  // Play cards in the huddle.
  const rects = cardRects(self.camY);
  for (let i = 0; i < 5; i++) {
    const on = g.phase === "huddle" && (i < 4 || g.down === 4) && !self.demo;
    showIf(self.cards[i], on);
    if (on) place(self.cards[i], rects[i].x, rects[i].y, 3);
  }
  if (g.phase === "huddle" && g.down === 4) {
    if (self.card5Title) self.card5Title.setText(fgRange(g) ? "FIELD GOAL" : "PUNT");
    if (self.card5Sub) self.card5Sub.setText(fgRange(g) ? Math.round(100 - g.los + 17) + " yd kick · tap when it points between the posts" : "Kick it deep and let your defence work");
  }
  // The kick arrow and the window between the posts.
  const kicking = g.phase === "kick" && g.kick && !g.kick.done;
  showIf(self.kickArrow, kicking); showIf(self.kickL, kicking); showIf(self.kickR, kicking);
  if (kicking) {
    const k = g.kick, x0 = 0, y0 = g.los - 7;
    const put = (a, ang, len) => { const r = ang * Math.PI / 180; place(a, x0 + Math.sin(r) * len / 2, y0 + Math.cos(r) * len / 2, 2.2); a.setRotation(0, 0, -ang); };
    put(self.kickArrow, k.a, 12); put(self.kickL, -kickWindow(k), 18); put(self.kickR, kickWindow(k), 18);
  }
  // Their drive banner.
  showIf(self.banner, g.phase === "theirs" && !!g.theirs);
  if (g.phase === "theirs" && g.theirs) place(self.banner, 0, self.camY + 4, 4);
}

function hud(self, game) {
  const g = self.g;
  const set = (k, v) => { if (game.get(k) !== v) game.set(k, v); };
  set("youScore", g.you); set("themScore", g.them); set("quarterLine", quarterText(g));
  set("downLine", g.phase === "kick" ? "Field goal · " + g.kick.dist + " yd" : g.phase === "punt" ? "Punt" : g.phase === "theirs" ? g.T.name + " have the ball" : g.phase === "over" ? "Final" : downText(g));
  set("huddle", g.phase === "huddle");
  set("playClock", Math.max(0, Math.ceil(g.clock)));
  const P = g.P;
  set("hint", g.phase === "huddle" ? "Pick a play" : g.phase === "kick" ? "Tap when the arrow points between the posts" : P && P.carrier ? "Hold left or right to steer · tap to juke" : P && P.play.kind === "pass" && canThrow(g) ? "Touch a receiver and let go to throw" : "");
}

function say(game, text, x, y, color, size) { game.popText(text, [x, y, 3.5], { color: color || "#FFFFFF", size: size || 1.6, life: 1.1 }); }

function react(self, game, ev) {
  const g = self.g;
  if (ev.e === "set") { game.sound("select", 0.5); say(game, ev.name, 0, g.los + 4, "#FFD23C", 1.4); return; }
  if (ev.e === "snap") { game.note("C3", 0.09, { wave: "square", volume: 0.2 }); game.note("C3", 0.09, { wave: "square", volume: 0.2, delay: 0.16 }); game.sound("click", 0.4); return; }
  if (ev.e === "throw") { game.sound("whoosh", 0.6); return; }
  if (ev.e === "handoff") { game.sound("place", 0.4); return; }
  if (ev.e === "pressure") { say(game, "Pressure!", ev.x, ev.y + 2, "#FF8A80", 1.1); return; }
  if (ev.e === "catch") { game.sound("pop", 0.7); game.burst([ev.x, ev.y, 1], { color: "#FFFFFF", color2: "#FFD23C", count: 10, speed: 5, size: 0.35 }); say(game, ev.open > 3 ? "Wide open!" : "Caught!", ev.x, ev.y + 2, "#FFFFFF", 1.2); game.vibrate(12); return; }
  if (ev.e === "juke") { game.sound("jump", 0.5); game.burst([ev.x, ev.y, 0.4], { color: "#C8E6C9", color2: "#8BC34A", count: 8, speed: 4, size: 0.3 }); return; }
  if (ev.e === "broken") { game.sound("hit", 0.5); say(game, "Broken tackle!", ev.x, ev.y + 2, "#FFD23C", 1.2); game.shake(0.15, 0.12); return; }
  if (ev.e === "tackle") { game.sound("hit", 0.8); game.shake(0.25, 0.18); game.sound("whistle", 0.5); const P = g.P; const gain = Math.round(ev.y - g.los); say(game, (gain >= 0 ? "+" : "") + gain + " yd", ev.x, ev.y + 2, gain > 0 ? "#FFFFFF" : "#FF8A80", 1.4); game.burst([ev.x, ev.y, 0.6], { color: "#8BC34A", color2: "#FFFFFF", count: 12, speed: 4, size: 0.3 }); if (P) game.vibrate(20); return; }
  if (ev.e === "out") { game.sound("whistle", 0.5); const gain = Math.round(ev.y - g.los); say(game, "Out of bounds · " + (gain >= 0 ? "+" : "") + gain, 0, ev.y + 2, "#FFFFFF", 1.2); return; }
  if (ev.e === "incomplete") { game.sound("whistle", 0.5); game.sound(ev.how === "breakup" ? "hit" : "fail", 0.4); say(game, ev.how === "breakup" ? "Broken up!" : ev.how === "drop" ? "Dropped!" : "Incomplete", ev.x || 0, g.los + 5, "#FFFFFF", 1.3); return; }
  if (ev.e === "int") { game.sound("fail", 0.8); game.shake(0.3, 0.3); game.flash("#E53935", 0.2); say(game, "INTERCEPTED!", 0, ev.y + 3, "#FF5252", 2); game.vibrate(60); return; }
  if (ev.e === "sack") { game.sound("smash", 0.8); game.shake(0.35, 0.25); say(game, "SACKED!", 0, ev.y + 3, "#FF5252", 1.8); game.vibrate(40); return; }
  if (ev.e === "safety") { game.sound("fail", 0.8); say(game, "SAFETY · +2 " + g.T.short, 0, ev.y + 3, "#FF5252", 1.6); return; }
  if (ev.e === "td") {
    game.sound("cheer", 0.9); game.sound("crowd", 0.8); game.flash("#FFFFFF", 0.25); game.postPulse({ bloom: 0.9 }, 1.2); game.vibrate(60);
    say(game, "TOUCHDOWN!", 0, 104, "#FFD23C", 3);
    for (let i = 0; i < 3; i++) game.burst([-8 + i * 8, 104, 1], { color: "#FFD23C", color2: "#1F4FA8", count: 24, speed: 9, size: 0.45, shape: "star" });
    return;
  }
  if (ev.e === "first") { game.sound("coin", 0.6); say(game, "FIRST DOWN!", 0, ev.y + 3, "#FFD23C", 1.6); return; }
  if (ev.e === "downs") { game.sound("fail", 0.6); say(game, "Turnover on downs", 0, g.los + 3, "#FF8A80", 1.4); return; }
  if (ev.e === "kick") { game.sound("whoosh", 0.7); game.sound("hit", 0.4); return; }
  if (ev.e === "fg") { if (ev.good) { game.sound("cheer", 0.8); game.flash("#FFFFFF", 0.15); say(game, "IT'S GOOD! +3", 0, 106, "#FFD23C", 2.2); game.burst([0, 110, 1], { color: "#FFD23C", color2: "#FFFFFF", count: 30, speed: 8, size: 0.4, shape: "star" }); } else { game.sound("fail", 0.7); say(game, "No good", 0, 106, "#FF8A80", 2); } return; }
  if (ev.e === "punt") { game.sound("whoosh", 0.7); game.sound("hit", 0.3); return; }
  if (ev.e === "clock") { if (!self.demo) say(game, "Play clock! Auto play", 0, g.los + 6, "#FF8A80", 1.2); return; }
  if (ev.e === "theirs") {
    if (self.bannerTitle) self.bannerTitle.setText(g.T.name.toUpperCase() + " · " + ev.text);
    if (self.bannerSub) self.bannerSub.setText(g.theirs.line + (ev.pts ? " · +" + ev.pts : ""));
    game.sound(ev.pts ? "fail" : "crowd", ev.pts ? 0.5 : 0.6);
    return;
  }
  if (ev.e === "quarter") { game.sound("whistle", 0.6); say(game, quarterText(g) + " · your ball", 0, g.los + 6, "#FFFFFF", 1.8); return; }
  if (ev.e === "over") { finish(self, game); return; }
}

function finish(self, game) {
  const g = self.g;
  if (self.ended) return;
  self.ended = true;
  if (self.demo) { game.wait(2, () => { self.g = newGame(1, Math.floor(Math.random() * 1e9)); self.ended = false; }); return; }
  const stars = starsFor(g), won = stars > 0, last = g.level >= TEAMS.length;
  game.set("won", won);
  game.set("canNext", won && !last);
  game.set("resultTitle", won ? (last ? "Champions!" : stars === 3 ? "Blowout!" : "Victory!") : g.you === g.them ? "A tie" : "Defeat");
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", (won ? "W " : g.you === g.them ? "T " : "L ") + g.you + "-" + g.them + " vs " + g.T.name);
  game.set("resultLine2", g.stats.comp + "/" + g.stats.att + " passing · " + g.stats.tds + " TD · " + g.stats.ints + " INT · " + g.stats.sacks + " sacked");
  if (won) recordLevel(game, g.level, stars, g.you - g.them, "W " + g.you + "-" + g.them, false);
  if (won) { game.sound("cheer", 0.9); game.sound("crowd", 0.7); game.postPulse({ bloom: 0.8 }, 1.2); } else game.sound("over", 0.6);
  game.wait(1.4, () => game.showScreen("Results"));
}

behaviour("Gridiron", {
  settings: { demo: false },
  start(me, game) {
    const lv = this.demo ? 1 : clamp(Math.floor(Number(game.get("level") || 1)), 1, TEAMS.length);
    this.g = newGame(lv, this.demo ? 11 : Math.floor(Math.random() * 1e9));
    this.botRng = rngOf(this.demo ? 5 : 77);
    this.acc = 0; this.ended = false; this.aim = null; this.touch = null; this.face = {}; this.camY = this.g.los + 9;
    const f = (n) => game.find(n);
    this.pl = {};
    for (const k of OFF) this.pl[k] = f("Off " + k);
    for (const k of DEF) this.pl[k] = f("Def " + k);
    this.ball = f("Ball"); this.ballShadow = f("Ball shadow");
    this.ballScale = this.ball ? this.ball.scale : [1, 1, 1];
    this.losLine = f("Scrimmage line"); this.fdLine = f("First down line");
    this.aimLine = f("Aim line"); this.leadRing = f("Lead ring"); this.targetRing = f("Target ring"); this.carrierRing = f("Carrier ring");
    this.ringScale = this.carrierRing ? this.carrierRing.scale : [1, 1, 1];
    this.cards = [1, 2, 3, 4, 5].map((i) => f("Card " + i));
    this.card5Title = f("Card 5 title"); this.card5Sub = f("Card 5 sub");
    this.kickArrow = f("Kick arrow"); this.kickL = f("Kick edge L"); this.kickR = f("Kick edge R");
    this.banner = f("Banner"); this.bannerTitle = f("Banner title"); this.bannerSub = f("Banner sub");
    const T = this.g.T;
    for (const k of DEF) { const b = f("Def " + k + " body"); if (b) b.setColor(T.color); const h = f("Def " + k + " helmet"); if (h) h.setColor(T.color2); const s = f("Def " + k + " stripe"); if (s) s.setColor(T.color); }
    const ez = f("End zone top"); if (ez) ez.setColor(T.color);
    const et = f("End zone top text"); if (et) et.setText(T.name.toUpperCase());
    game.fitWidth(27);
    game.set("oppName", T.name); game.set("oppShort", T.short);
    hud(this, game);
    draw(this, game, 1);
    if (!this.demo) { game.sound("whistle", 0.5); say(game, "Week " + lv + " · vs " + T.name, 0, this.g.los + 14, "#FFFFFF", 1.6); }
  },
  update(me, game, dt) {
    const g = this.g;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT && !g.over) {
      this.acc -= DT;
      const was = g.phase;
      stepGame(g);
      if (this.demo) botStep(g, this.botRng, 1.2);
      if (was === "live" && g.phase !== "live") { this.aim = null; }
      for (const ev of g.events) react(this, game, ev);
      g.events.length = 0;
    }
    for (const ev of g.events) react(this, game, ev);
    g.events.length = 0;
    if (g.over && !this.ended) finish(this, game);
    if (!this.demo && g.phase === "huddle" && g.clock < 5.5 && Math.ceil(g.clock) !== this.tick) { this.tick = Math.ceil(g.clock); game.note("A5", 0.05, { wave: "square", volume: 0.1 }); }
    draw(this, game, dt);
    hud(this, game);
  },
  on: {
    pointerDown(me, game, p) {
      if (this.demo || !p.world) return;
      const g = this.g, x = p.world[0], y = p.world[1];
      if (g.phase === "huddle") { const i = cardAt(this, x, y); if (i >= 0) { pickPlay(g, i); game.vibrate(8); } return; }
      if (g.phase === "kick") { kickTap(g); return; }
      if (g.phase !== "live") return;
      if (canThrow(g)) { this.aim = [x, y]; this.touch = { mode: "aim" }; return; }
      this.touch = { mode: "steer", t0: game.time, x0: p.x, y0: p.y };
      steer(g, x);
    },
    pointerMove(me, game, p) {
      if (!this.touch || !p.world) return;
      if (this.touch.mode === "aim") this.aim = [p.world[0], p.world[1]];
      else steer(this.g, p.world[0]);
    },
    pointerUp(me, game, p) {
      const t = this.touch;
      this.touch = null;
      if (!t) return;
      const g = this.g;
      if (p && p.cancelled) { this.aim = null; if (t.mode !== "aim") steer(g, null); return; }   // a touch a game feed took back: no throw, no juke
      if (t.mode === "aim") {
        const a = p.world ? [p.world[0], p.world[1]] : this.aim;
        this.aim = null;
        if (a && !throwAt(g, a[0], a[1]) && canThrow(g)) say(game, "Drag further from the QB", g.P.o.QB.x, g.P.o.QB.y + 2, "#FFFFFF", 1);
        return;
      }
      steer(g, null);
      if (game.time - t.t0 < 0.22 && Math.hypot(p.x - t.x0, p.y - t.y0) < 24) juke(g);
    },
  },
});
`;

// ---------- the field ----------

const BG = '#16301C';
const GRASS = ['#3E8E47', '#378240'], LINE = '#F4F7F1', YOU = '#1F4FA8', YOU_HELMET = '#E8EEF8';
const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.85, vignette: 0.28, saturation: 1.1, contrast: 1.05, brightness: 1.0, fringing: 0, sharpen: 0.2 };

function field(): SceneObject[] {
  const out: SceneObject[] = [
    flat('Stands left', [-17, 50, -0.4], 10, 170, '#1E2A22', { batch: true }),
    flat('Stands right', [17, 50, -0.4], 10, 170, '#1E2A22', { batch: true }),
    flat('Sideline grass', [0, 50, -0.35], 27.5, 170, '#2E6B35', { batch: true }),
    flat('Sideline left', [-12.2, 50, -0.1], 0.4, 120, LINE, { batch: true }),
    flat('Sideline right', [12.2, 50, -0.1], 0.4, 120, LINE, { batch: true }),
  ];
  for (let i = 0; i < 20; i++) out.push(flat(`Grass ${i + 1}`, [0, 2.5 + i * 5, -0.3], 24, 5, GRASS[i % 2], { batch: true }));
  out.push(flat('End zone bottom', [0, -5, -0.3], 24, 10, YOU, { about: 'Your end zone (the bottom).' }));
  out.push(flat('End zone top', [0, 105, -0.3], 24, 10, '#B23A2E', { about: 'Their end zone, painted in their colour by the play script. Reach it for a touchdown.' }));
  out.push(words('End zone bottom text', 'ROCKETS', [0, -5, -0.2], 3.2, '#E8EEF8'));
  out.push(words('End zone top text', 'THEM', [0, 105, -0.2], 3.2, '#FFFFFF'));
  for (let y = 0; y <= 100; y += 5) out.push(flat(`Yard line ${y}`, [0, y, -0.2], 24, y % 50 === 0 ? 0.45 : 0.25, LINE, { batch: true }));
  for (let y = 10; y <= 90; y += 10) {
    const n = String(y <= 50 ? y : 100 - y);
    out.push(words(`Yard number ${y} L`, n, [-9.4, y - 1.6, -0.15], 2.2, '#E3F2E5'));
    out.push(words(`Yard number ${y} R`, n, [9.4, y - 1.6, -0.15], 2.2, '#E3F2E5'));
  }
  for (const [name, y] of [['Goal post top', 110], ['Goal post bottom', -10]] as Array<[string, number]>) {
    out.push(flat(`${name} bar`, [0, y, 0.6], 6.2, 0.35, '#FFD23C'), flat(`${name} neck`, [0, y + (y > 0 ? 0.9 : -0.9), 0.55], 0.3, 1.8, '#FFD23C'));
    out.push(disc(`${name} upright L`, [-3.1, y, 0.65], 0.32, '#FFE07A'), disc(`${name} upright R`, [3.1, y, 0.65], 0.32, '#FFE07A'));
  }
  return out;
}

/** A player seen from above: shadow, shoulders (jersey), helmet with a stripe. The play script moves and turns the group. */
function player(side: 'Off' | 'Def', key: string, jersey: string, helmet: string, stripe: string): SceneObject[] {
  const name = `${side} ${key}`;
  const g = group(name, [0, -40, 0.5], side === 'Off' ? `Your ${key}: the play script moves him on the field.` : `Their ${key}: the play script runs him (rush, coverage, pursuit) and paints him in their colours.`);
  const sh = disc(`${name} shadow`, [0.18, -0.22, -0.05], 0.86, '#0E2412', { parent: g.id, opacity: 0.35 });
  const body = disc(`${name} body`, [0, 0, 0], 0.8, jersey, { parent: g.id, sy: 0.62 });
  const hand = disc(`${name} pads`, [0, -0.05, 0.01], 0.62, jersey, { parent: g.id, sy: 0.5 });
  const hm = disc(`${name} helmet`, [0, 0.06, 0.03], 0.42, helmet, { parent: g.id });
  const st = flat(`${name} stripe`, [0, 0.06, 0.04], 0.14, 0.82, stripe, { parent: g.id });
  const mask = flat(`${name} mask`, [0, 0.42, 0.04], 0.5, 0.08, '#2A2F36', { parent: g.id });
  return [g, sh, body, hand, hm, st, mask];
}

function cards(): SceneObject[] {
  const out: SceneObject[] = [];
  const plays = [...GRID_PLAYS.map((p) => [p.name, p.sub]), ['PUNT', 'Kick it away']];
  plays.forEach(([title, sub], i) => {
    const wide = i === 4;
    const w = wide ? 23.6 : 11.4;
    const g = group(`Card ${i + 1}`, [0, -60, 3], wide ? 'The kick card on 4th down: a field goal in range, a punt otherwise (the play script sets its words).' : `Play card ${i + 1}: tap it in the huddle to run "${title}".`);
    g.visible = false;
    out.push(g,
      flat(`Card ${i + 1} edge`, [0, 0, -0.02], w + 0.35, 4.95, wide ? '#FFD23C' : '#9FC3E6', { parent: g.id }),
      flat(`Card ${i + 1} bg`, [0, 0, -0.01], w, 4.6, wide ? '#3A2A0A' : '#0F2A44', { parent: g.id }),
      words(`Card ${i + 1} title`, title, [0, 0.7, 0.02], 1.35, '#FFFFFF', g.id),
      words(`Card ${i + 1} sub`, sub, [0, -1.0, 0.02], 0.78, wide ? '#FFE08A' : '#9FC3E6', g.id),
    );
  });
  return out;
}

function fieldScene(name: string, demo: boolean, scriptId: string, scriptName: string): Scene {
  const s = flatScene(name, BG, 29.2, POST);
  s.objects.find((o) => o.kind === 'camera')!.position = [0, 34, 10];
  const ctrl = newObject('group', 'Coach', [0, 0, 0]);
  ctrl.about = demo ? 'Plays a game by itself behind the title (Gridiron script, demo).' : 'Runs the game: the Gridiron script (the plays, the players, downs and score, your touches).';
  ctrl.behaviours = [newBehaviour('script', scriptId, scriptName, { demo })];
  const players: SceneObject[] = [];
  for (const k of ['QB', 'C', 'G', 'RB', 'WR1', 'WR2', 'TE']) players.push(...player('Off', k, YOU, YOU_HELMET, YOU));
  for (const k of ['DL1', 'DL2', 'LB', 'CB1', 'CB2', 'NB', 'S']) players.push(...player('Def', k, '#B23A2E', '#F2E3C6', '#B23A2E'));
  s.objects.push(
    ...field(),
    flat('Scrimmage line', [0, 25, 0.05], 24, 0.3, '#4FC3F7', { about: 'The line of scrimmage (moved by the play script).' }),
    flat('First down line', [0, 35, 0.05], 24, 0.3, '#FFD23C', { about: 'The line to gain for a first down.' }),
    disc('Carrier ring', [0, -50, 0.4], 1.25, '#FFFFFF', { ring: true, visible: false }),
    disc('Target ring', [0, -50, 0.4], 1.3, '#FFD23C', { ring: true, visible: false }),
    disc('Lead ring', [0, -50, 0.4], 0.7, '#FFD23C', { ring: true, visible: false }),
    flat('Aim line', [0, -50, 0.42], 0.22, 1, '#FFD23C', { visible: false, about: 'The throw line from the QB to your finger.' }),
    ...players,
    disc('Ball shadow', [0, 24, 0.45], 0.42, '#0E2412', { opacity: 0.4, sy: 0.6 }),
    disc('Ball', [0, 24, 1.2], 0.46, '#7B4A26', { sy: 0.62 }),
    flat('Kick arrow', [0, -50, 2.2], 0.35, 12, '#FFD23C', { visible: false }),
    flat('Kick edge L', [0, -50, 2.1], 0.15, 18, '#FFFFFF', { visible: false }),
    flat('Kick edge R', [0, -50, 2.1], 0.15, 18, '#FFFFFF', { visible: false }),
    ...cards(),
    ctrl,
  );
  const ball = s.objects.find((o) => o.name === 'Ball')!;
  s.objects.push(flat('Ball laces', [0, 0, 0.02], 0.42, 0.1, '#F4F1E6', { parent: ball.id }));
  const banner = group('Banner', [0, -60, 4], 'Shows how their drive went between yours.');
  banner.visible = false;
  s.objects.push(banner,
    flat('Banner edge', [0, 0, -0.02], 25, 7.4, '#FFD23C', { parent: banner.id }),
    flat('Banner bg', [0, 0, -0.01], 24.4, 6.8, '#0B1B2E', { parent: banner.id }),
    words('Banner title', 'THEIR DRIVE', [0, 1.0, 0.02], 1.5, '#FFFFFF', banner.id),
    words('Banner sub', 'Their drive', [0, -1.3, 0.02], 1.0, '#9FC3E6', banner.id),
  );
  return s;
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#B8C6D6', panel: 'rgba(8,20,14,0.9)', gold: '#FFD23C' };

export function gridironProject(): Project {
  const p = newProject('Gridiron Drive', '2d');
  p.example = 'gridiron';
  p.settings.ui = { theme: 'retro', primary: '#FFD23C', accent: '#4FC3F7', text: '#FFFFFF', panel: 'rgba(10,24,16,0.92)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('youScore', 0), newVariable('themScore', 0), newVariable('oppName', ''), newVariable('oppShort', ''),
    newVariable('quarterLine', 'Q1'), newVariable('downLine', ''), newVariable('huddle', true), newVariable('playClock', 25), newVariable('hint', ''),
  ];
  const play = newScript('Gridiron', 'developer', GRID_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Play by itself (the title screen)', value: false }];
  play.steps = [
    'In the huddle, tap one of four play cards (on 4th down also a field goal or a punt). The players line up; after a moment the ball is snapped.',
    'Pass plays: the QB drops back, the receivers run their routes, the defenders cover them a moment late and the rushers come once their blocks break. Touch a receiver and let go: the ball flies to where he will be.',
    'At the catch the nearest defender may break the pass up or intercept it. A catcher, or the runner on a hand-off, runs up the field: hold left or right to steer, tap to juke a tackler.',
    'Tackles, sacks, incompletions and the sideline end a play. Ten yards for a first down in four tries; a touchdown is 7, a field goal 3. Their drives are simulated between yours.',
    'Four quarters (one more if tied). Win the week for a star, by 10 for two, by 21 for three, and play the next team.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each week\'s tile from the saved progress: stars, best margin, lock.', 'Tap an open week to play it.'];
  picker.settings = [{ key: 'count', label: 'Weeks', value: GRID_TEAMS.length, min: 1, max: 12, step: 1 }];
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Field HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'ROCKETS {youScore}', anchor: 'top', align: 'left', size: 'normal', color: '#4FC3F7' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{themScore} {oppShort}', anchor: 'top', align: 'right', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '{quarterLine} · {downLine}', anchor: 'top', align: 'center', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Play clock {playClock}', anchor: 'top', align: 'center', size: 'small', color: '#FFFFFF', showWhen: { name: 'huddle', op: 'eq', value: true } }),
    el({ type: 'text', text: '{hint}', anchor: 'bottom', align: 'center', size: 'small', color: '#FFFFFF', showWhen: { name: 'level', op: 'lte', value: 2 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'vs {oppName} · {youScore}-{themScore}', anchor: 'center', color: '#B8C6D6' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Season', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'GRIDIRON DRIVE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Pick the play. Hit the open man. Score.', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'Tap a play · touch a receiver and let go to throw · steer the runner, tap to juke', anchor: 'bottom', size: 'small', color: '#E6EEF7' }),
    // In a game feed this title is the card's preview: no season button and no saved stars there.
    el({ type: 'button', text: 'Play season', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const game = fieldScene('Play', false, play.id, play.name);
  game.about = 'One game of the season against this week\'s team. The Gridiron script runs the plays, the defence and the score and moves every player.';
  game.hud = [hud.id];
  game.rules = [
    saveProgressRule(),
    rule('Crowd', 'field', [when('sceneStart')], [act('playSound', { preset: 'crowd', volume: 0.35 })], 'The crowd roars as the game starts.'),
  ];

  const menu = fieldScene('Menu', true, play.id, play.name);
  menu.about = 'The title: the Rockets play a game by themselves on the field behind the title.';
  menu.hud = [menuScreen.id];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: GRID_TEAMS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'whistle', volume: 0.4 })])];

  const tiles = levelTiles(GRID_TEAMS.map((t) => t.name), {
    w: 3.1, h: 2.5, gap: 0.3, cols: 2, center: [0, -0.7], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6EEF7',
    labelSize: 0.36, starsSize: 0.44, infoSize: 0.3, labelY: 0.55, starsY: -0.42, infoY: -0.9, sub: { color: '#CFE3D6', size: 0.28, y: 0.08 },
  }, lockArt.id, GRID_TEAMS.map((_, i) => `Week ${i + 1}`));
  const decor = [
    quad('Turf strip', [0, 6.4, -0.5], 9, 1.4, GRASS[0], { ignoreTaps: true }),
    ...[-3, -1.5, 0, 1.5, 3].map((x, i) => quad(`Turf line ${i + 1}`, [x, 6.4, -0.45], 0.08, 1.4, LINE, { ignoreTaps: true })),
  ];
  const levels = levelsScene(BG, 8.2, POST, tiles, picker, { count: GRID_TEAMS.length, playScene: 'Play', tileColor: '#2E6B35', doneColor: '#1F4FA8', lockedColor: '#26332B', perfectColor: '#C9A227' }, levelsHudScreen.id, decor);

  p.scenes = [menu, levels, game];
  p.start = menu.id;
  return p;
}
