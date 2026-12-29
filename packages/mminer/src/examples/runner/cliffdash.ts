/**
 * Cliff Dash: an endless 3D run along an old stone path high above a misty abyss. The runner goes
 * by herself and keeps speeding up; you swipe left or right at a corner to turn 90° (at a fork
 * either way works), swipe up to jump the gaps and roots, swipe down to slide under low branches,
 * and swipe or drag sideways on a straight to lean to the edge of the path for the coins there and
 * away from the rocks. Trip once and the great rolling boulder that chases you comes close; trip
 * again before it falls back and it catches you. Coin magnets and shields help; a medal for the
 * score; the best score and the coins you banked are saved.
 *
 * Built the way a studio user would: the runner (the rigged hero from the library), the boulder,
 * the camera, the mist and the distant spires are scene objects; path slabs, pillars, corner stones,
 * branches, roots, rocks (the library boulder), coins, power-up orbs and the scenery ledges with
 * library trees and crystals are hidden templates the "Cliff run" developer script spawns near the
 * runner and recycles; menus, HUD, pause and results are screens; a rule saves. The path, the
 * movement and every hazard are a plain fixed-step simulation (CLIFF_CORE) that the tests run too.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Asset, PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, packModelAsset } from '../../library/pack';
import { act, el, rule, saveRule, when } from '../levelkit';

// ---------- the path and the run (no engine calls; the tests run this too) ----------

export const CLIFF_CORE = `// ---- Cliff Dash core: a seeded path of straights and 90° corners, the run, the hazards ----
// The path is made of 3 m cells on a grid. A segment starts at a corner cell (s = 0 at its centre),
// runs n cells along its heading h (0 = -Z, 1 = +X, 2 = +Z, 3 = -X) and ends at the next corner
// cell (s = n * C), where it turns left (L), right (R) or forks both ways (T). Straights along -Z
// may turn either way; side straights always turn back to -Z, so the path never comes back on itself.
const DT = 1 / 60, C = 3, HALF = 1.5;
const V0 = 9, VMAX = 19, RAMP = 2600;              // speed: 9 m/s, up to 19 m/s at 2.6 km
const G = 30, JUMP_V = 10.5, SLIDE_T = 0.75;      // a jump: 0.7 s in the air, 1.8 m high
const LEAN_MAX = 1.05, LEAN_RATE = 7;              // how far to the side a lean goes, and how fast
const TURN_EARLY = 1.4, TURN_BUFFER = 0.45;        // a turn takes from 1.4 m before the corner's centre; a swipe is kept 0.45 s
const STUMBLE_T = 6, CHASE_FAR = 18, CHASE_NEAR = 3.2, CHASE_START = 3.6;
const MAGNET_T = 9, SHIELD_T = 15;
const D = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function rngOf(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function ri(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function speedAt(dist) { return Math.min(VMAX, V0 + (VMAX - V0) * dist / RAMP); }
/** The last cell (index) a hazard or a coin may use: far enough before the corner to land and turn. */
function lastCell(n, v) { return n - Math.ceil(v * 0.8 / C) - 1; }
/** Cells between two hazards at that speed (about 1.2 s of running). */
function hazardSpace(v) { return Math.ceil(v * 1.1 / C) + 1; }
function endPoint(seg) { const d = D[seg.h]; return [seg.x0 + d[0] * seg.len, seg.z0 + d[1] * seg.len]; }
/** World point (x, z) of a spot on a segment: s along it, lat to its right. */
function worldAt(seg, s, lat) { const d = D[seg.h], r = D[(seg.h + 1) % 4]; return [seg.x0 + d[0] * s + r[0] * lat, seg.z0 + d[1] * s + r[1] * lat]; }

function makeSeg(st, x0, z0, h, distAt) {
  const r = st.rng, id = st.made++;
  const n = id === 0 ? 12 : h !== 0 ? ri(r, 6, 9) : ri(r, 9, 15);
  let end;
  if (h === 1) end = "L"; else if (h === 3) end = "R";
  else if (id >= 2 && r() < 0.28) end = "T";
  else end = x0 > 45 ? "L" : x0 < -45 ? "R" : r() < 0.5 ? "L" : "R";
  const seg = { id, x0, z0, h, n, len: n * C, end, distAt, gaps: [], obs: [], coins: [], items: [], branches: null };
  fill(st, seg);
  return seg;
}

/** Hazards, coins and power-ups along a segment. */
function fill(st, seg) {
  const r = st.rng, n = seg.n;
  const d = Math.min(1, seg.distAt / 2400);
  const v = speedAt(seg.distAt + seg.len);
  const last = lastCell(n, v);
  const busy = new Set();
  const coinLine = (k0, lat, count) => { for (let i = 0; i < count; i++) seg.coins.push({ s: k0 * C + i * 1.5, lat, y: 0.9, got: false }); };
  if (seg.id === 0) {
    // The first stretch teaches: coins down the middle, then coins on the right edge (lean for them).
    coinLine(3, 0, 5); coinLine(7, 1.0, 4);
    return;
  }
  let k = 3 + ri(r, 0, 1);
  while (k <= last) {
    if (r() < 0.6 + 0.35 * d) {
      const roll = r();
      const type = roll < 0.3 ? "gap" : roll < 0.55 ? "branch" : roll < 0.78 ? "root" : "rock";
      const s = k * C;
      if (type === "gap") {
        seg.gaps.push(k);
        seg.coins.push({ s: s - 1.6, lat: 0, y: 1.9, got: false }, { s, lat: 0, y: 2.5, got: false }, { s: s + 1.6, lat: 0, y: 1.9, got: false });
      } else if (type === "branch") seg.obs.push({ type, s, depth: 0.6, hit: false });
      else if (type === "root") seg.obs.push({ type, s, depth: 0.5, hit: false });
      else {
        const side = r() < 0.5 ? -1 : 1;
        seg.obs.push({ type, s, side, depth: 1.0, lat0: side > 0 ? 0.05 : -1.6, lat1: side > 0 ? 1.6 : -0.05, hit: false });
        // Coins on the free edge show the way round.
        for (let i = -1; i <= 1; i++) seg.coins.push({ s: s + i * 1.4, lat: -side * 1.0, y: 0.9, got: false });
      }
      for (let j = k - 1; j <= k + 1; j++) busy.add(j);
      k += hazardSpace(v) + ri(r, 0, Math.max(0, 2 - Math.round(d * 2)));
    } else k += 2;
  }
  // Coin lines and the odd power-up in the free stretches.
  for (let c = 3; c + 2 <= last; c++) {
    if (busy.has(c) || busy.has(c + 1) || busy.has(c + 2)) continue;
    if (r() < 0.32) {
      const lat = r() < 0.5 ? 0 : r() < 0.5 ? -1.0 : 1.0;
      coinLine(c, lat, 4);
      busy.add(c); busy.add(c + 1); busy.add(c + 2);
      c += 2;
    } else if (r() < 0.05 && seg.id - st.lastItemSeg >= 3) {
      seg.items.push({ type: r() < 0.5 ? "magnet" : "shield", s: c * C + 1.5, lat: 0, y: 1.0, got: false });
      st.lastItemSeg = seg.id;
      busy.add(c); busy.add(c + 1);
    }
  }
}

function nextSeg(st, seg, sg) { const e = endPoint(seg); return makeSeg(st, e[0], e[1], (seg.h + (sg > 0 ? 1 : 3)) % 4, seg.distAt + seg.len); }

/** Keeps three segments ready ahead of the runner (a fork: both ways, the rest once you pick). */
function ensureAhead(st) {
  for (;;) {
    const last = st.segs[st.segs.length - 1];
    if (st.segs.length - 1 - st.cur >= 3) return;
    if (last.end === "T") { if (!last.branches) last.branches = [nextSeg(st, last, -1), nextSeg(st, last, 1)]; return; }
    st.segs.push(nextSeg(st, last, last.end === "R" ? 1 : -1));
  }
}

function newRun(seed) {
  const st = {
    rng: rngOf(seed || 1), made: 0, lastItemSeg: 0, segs: [], cur: 0, t: 0, dist: 0,
    s: 1.5, lat: 0, leanT: 0, y: 0, vy: 0, grounded: true, air: 0, falling: false, slideT: 0, slideOnLand: false,
    v: V0, jumpQ: 0, slideQ: 0, turnQ: 0, turnQT: 0, turns: 0,
    stumbleT: 0, slowT: 0, chase: CHASE_START, magnetT: 0, shieldT: 0, coins: 0, streak: 0, lastCoinT: -9,
    over: false, why: "", events: [],
  };
  st.segs.push(makeSeg(st, 0, 0, 0, 0));
  ensureAhead(st);
  return st;
}

function seg(st) { return st.segs[st.cur]; }

/** Is there path under the runner's feet? */
function groundUnder(st) {
  const g = seg(st);
  if (st.s < -HALF || st.s > g.len + HALF - 0.3) return false;
  for (const k of g.gaps) if (Math.abs(st.s - k * C) < HALF - 0.3) return false;
  return true;
}

/** Near enough to the corner that a sideways swipe means "turn" (further back it means "lean"). */
function inTurnZone(st) { const g = seg(st); return g.len - st.s < Math.max(9, st.v * 0.8); }

function doTurn(st, sg) {
  const g = seg(st);
  let next, dropped = null;
  if (g.end === "T") { next = g.branches[sg > 0 ? 1 : 0]; dropped = g.branches[sg > 0 ? 0 : 1]; st.segs.push(next); g.chosen = next.id; }
  else next = st.segs[st.cur + 1];
  // Keep the runner exactly where it is: its sideways offset becomes the way along, and the
  // distance left to the corner's centre becomes the offset on the new straight.
  const sNew = sg * st.lat, latNew = sg * (g.len - st.s);
  st.cur++; st.s = sNew; st.lat = clamp(latNew, -1.4, 1.4);
  st.turnQ = 0; st.turnQT = 0; st.turns++;
  st.events.push({ e: "turn", dir: sg, seg: next.id, dropped: dropped ? dropped.id : -1 });
  ensureAhead(st);
}

function endRun(st, why) {
  if (st.over) return;
  st.over = true; st.why = why;
  st.events.push({ e: "over", why });
}

function hurt(st, o, kind) {
  if (o) o.hit = true;
  if (st.shieldT > 0) { st.shieldT = 0; st.events.push({ e: "shieldSave", kind }); return; }
  if (kind === "crash") { endRun(st, "crash"); return; }
  if (st.stumbleT > 0) { st.chase = 0; endRun(st, "caught"); return; }
  st.stumbleT = STUMBLE_T; st.slowT = 0.8;
  st.events.push({ e: "stumble" });
}

/** One fixed step. input: { turn: -1 | 1, jump, slide, lean: -1..1 } (all optional). */
function stepRun(st, input) {
  if (st.over) return;
  const inp = input || {};
  st.t += DT;
  if (inp.turn) { st.turnQ = inp.turn > 0 ? 1 : -1; st.turnQT = TURN_BUFFER; }
  if (typeof inp.lean === "number") st.leanT = clamp(inp.lean, -1, 1);
  if (inp.jump) st.jumpQ = 0.15;
  if (inp.slide) st.slideQ = 0.15;
  // ---- speed and the run forward ----
  st.slowT = Math.max(0, st.slowT - DT);
  st.v = speedAt(st.dist) * (st.slowT > 0 ? 0.72 : 1) * (st.falling ? 0.4 : 1);
  const before = Math.floor(st.dist / 500);
  st.s += st.v * DT; st.dist += st.v * DT;
  if (Math.floor(st.dist / 500) > before) st.events.push({ e: "milestone", m: Math.floor(st.dist / 500) * 500 });
  // ---- lean ----
  st.lat += clamp(st.leanT * LEAN_MAX - st.lat, -LEAN_RATE * DT, LEAN_RATE * DT);
  // ---- turning at the corner ----
  let g = seg(st);
  if (st.turnQT > 0) { st.turnQT -= DT; if (st.turnQT <= 0) st.turnQ = 0; }
  if (st.turnQ && !st.falling && st.s >= g.len - TURN_EARLY && st.s < g.len + HALF) {
    if (g.end === "T" || (g.end === "R") === (st.turnQ > 0)) doTurn(st, st.turnQ);
    else { st.events.push({ e: "wrongWay" }); st.turnQ = 0; }
  }
  g = seg(st);
  // ---- jump, slide, gravity ----
  if (st.jumpQ > 0) {
    st.jumpQ -= DT;
    if (!st.falling && (st.grounded || (st.air < 0.1 && st.vy <= 0))) {
      st.vy = JUMP_V; st.grounded = false; st.air = 0.1; st.slideT = 0; st.jumpQ = 0;
      st.events.push({ e: "jump" });
    }
  }
  if (st.slideQ > 0) {
    st.slideQ -= DT;
    if (!st.falling) {
      if (!st.grounded) { st.vy = Math.min(st.vy, -16); st.slideOnLand = true; st.slideQ = 0; }
      else { st.slideT = SLIDE_T; st.slideQ = 0; st.events.push({ e: "slide" }); }
    }
  }
  st.slideT = Math.max(0, st.slideT - DT);
  const ground = groundUnder(st);
  if (st.grounded && !ground) { st.grounded = false; st.air = 0; }
  if (!st.grounded) {
    st.air += DT;
    st.vy -= G * DT; st.y += st.vy * DT;
    if (st.y <= 0 && st.vy <= 0) {
      if (ground && st.y > -0.3 && !st.falling) {
        st.y = 0; st.vy = 0; st.grounded = true; st.air = 0;
        st.events.push({ e: "land" });
        if (st.slideOnLand) { st.slideOnLand = false; st.slideT = SLIDE_T; st.events.push({ e: "slide" }); }
      } else if (!st.falling && st.y <= -0.3) { st.falling = true; st.events.push({ e: "fall" }); }
    }
    if (st.falling && st.y < -6) { endRun(st, "fell"); return; }
  }
  // ---- hazards ----
  const top = st.slideT > 0 ? 0.75 : st.y + 1.55;
  for (const o of g.obs) {
    if (o.hit || Math.abs(st.s - o.s) > o.depth / 2 + 0.3) continue;
    if (o.type === "branch") { if (top > 1.05) hurt(st, o, "crash"); }
    else if (o.type === "root") { if (st.y < 0.45) hurt(st, o, "stumble"); }
    else if (o.type === "rock") {
      if (st.lat + 0.3 > o.lat0 && st.lat - 0.3 < o.lat1 && st.y < 0.8) { hurt(st, o, "stumble"); st.lat = o.side > 0 ? o.lat0 - 0.35 : o.lat1 + 0.35; }
    }
    if (st.over) return;
  }
  // ---- coins and power-ups ----
  const reachS = st.magnetT > 0 ? 4 : 0.75;
  for (let i = 0; i < g.coins.length; i++) {
    const c = g.coins[i];
    if (c.got || Math.abs(st.s - c.s) > reachS) continue;
    if (st.magnetT <= 0 && (Math.abs(st.lat - c.lat) > 0.6 || Math.abs(st.y + 0.9 - c.y) > 1.0)) continue;
    c.got = true; st.coins++;
    st.streak = st.t - st.lastCoinT < 0.6 ? st.streak + 1 : 0; st.lastCoinT = st.t;
    st.events.push({ e: "coin", seg: g.id, i, streak: st.streak, magnet: st.magnetT > 0 });
  }
  for (let i = 0; i < g.items.length; i++) {
    const it = g.items[i];
    if (it.got || Math.abs(st.s - it.s) > 0.9 || Math.abs(st.lat - it.lat) > 0.8 || st.y > 1.4) continue;
    it.got = true;
    if (it.type === "magnet") st.magnetT = MAGNET_T; else st.shieldT = SHIELD_T;
    st.events.push({ e: "item", type: it.type, seg: g.id, i });
  }
  st.magnetT = Math.max(0, st.magnetT - DT);
  st.shieldT = Math.max(0, st.shieldT - DT);
  // ---- the boulder ----
  st.stumbleT = Math.max(0, st.stumbleT - DT);
  const want = st.t < 2.5 ? CHASE_START : st.stumbleT > 0 ? CHASE_NEAR : CHASE_FAR;
  st.chase += clamp(want - st.chase, -12 * DT, 1.6 * DT);
}

/** Score: a point a metre and ten a coin. */
function scoreOf(st) { return Math.floor(st.dist) + st.coins * 10; }
/** Medal: 0 none, 1 bronze, 2 silver, 3 gold. */
function medalFor(score) { return score >= 3000 ? 3 : score >= 1500 ? 2 : score >= 600 ? 1 : 0; }
`;

export const CLIFF_PLAY_SOURCE = CLIFF_CORE + `
// ---------- the play script: drawing, input, juice ----------
const COIN_NOTES = ["E5", "G5", "A5", "B5", "D6", "E6", "G6", "A6"];
const MEDALS = ["", "Bronze", "Silver", "Gold"];

// Rotations: yaw about Y, then pitch about the object's X, then roll about its Z (degrees).
function quatYPR(yaw, pitch, roll) {
  const y = yaw * Math.PI / 360, p = pitch * Math.PI / 360, r = roll * Math.PI / 360;
  const qy = [0, Math.sin(y), 0, Math.cos(y)], qx = [Math.sin(p), 0, 0, Math.cos(p)], qz = [0, 0, Math.sin(r), Math.cos(r)];
  const mul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  return mul(mul(qy, qx), qz);
}
function orient(a, yaw, pitch, roll) { if (!a) return; const q = quatYPR(yaw, pitch, roll); a.setQuaternion(q[0], q[1], q[2], q[3]); }
/** Model yaw (0 = facing +Z) for a heading. */
function yawOf(h) { const d = D[h]; return Math.atan2(d[0], d[1]) * 180 / Math.PI; }
function wrap(a) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }

// ---- recycled pieces ----
function take(self, game, name, at) {
  const free = self.pool[name] || (self.pool[name] = []);
  let a = free.pop();
  if (a) { a.setPosition(at[0], at[1], at[2]); a.show(); a.setScale(1, 1, 1); }
  else a = game.spawn(name, at);
  if (a) a.poolName = name;
  return a;
}
function give(self, a) { if (!a) return; a.hide(); a.setPosition(0, -60, 0); (self.pool[a.poolName] || (self.pool[a.poolName] = [])).push(a); }

/** Lays out one segment: slabs, pillars, the corner stone, hazards, coins, orbs and scenery. */
function drawSeg(self, game, g, rise) {
  if (self.drawn[g.id]) return;
  const art = { all: [], coins: [], items: [] };
  self.drawn[g.id] = art;
  const yaw = yawOf(g.h);
  const put = (name, s, lat, y, turn) => {
    const p = worldAt(g, s, lat);
    const a = take(self, game, name, [p[0], y - (rise ? 7 : 0), p[1]]);
    if (!a) return null;
    a.setRotation(0, yaw + (turn || 0), 0);
    if (rise) game.tween(a, { position: [p[0], y, p[1]] }, 0.45 + Math.random() * 0.25, { ease: "out" });
    art.all.push(a);
    return a;
  };
  // The first straight starts with a few slabs behind the runner (where the boulder comes from).
  for (let k = g.id === 0 ? -4 : 1; k <= g.n; k++) {
    if (g.gaps.indexOf(k) >= 0) { put("Broken lip", k * C - HALF + 0.15, 0, 0); put("Broken lip", k * C + HALF - 0.15, 0, 0, 180); continue; }
    put(k === g.n ? "Corner stone" : (k + g.id) % 2 ? "Stone" : "Stone dark", k * C, 0, 0);
    if (k % 3 === 0 || k === g.n) put("Pillar", k * C, 0, 0);
    if (k % 5 === 2 && k < g.n - 1) put(k % 2 ? "Crystal ledge" : "Tree ledge", k * C, (((k + g.id) % 2) ? 1 : -1) * 5.6, 0);
  }
  for (const o of g.obs) {
    if (o.type === "branch") put("Branch", o.s, 0, 0);
    else if (o.type === "root") put("Root", o.s, 0, 0);
    else put("Rock", o.s, o.side * 0.8, 0);
  }
  g.coins.forEach((c, i) => { art.coins[i] = c.got ? null : put("Coin", c.s, c.lat, c.y); });
  g.items.forEach((it, i) => { art.items[i] = it.got ? null : put(it.type === "magnet" ? "Magnet orb" : "Shield orb", it.s, it.lat, it.y); });
}
function undraw(self, game, id, sink) {
  const art = self.drawn[id]; if (!art) return;
  for (const a of art.all) {
    if (sink && a.visible) { const q = a.position; game.tween(a, { position: [q[0], q[1] - 9, q[2]] }, 0.8, { ease: "in", then: () => give(self, a) }); }
    else give(self, a);
  }
  delete self.drawn[id];
}

/** Draws the segments around the runner, forks included, and recycles the ones left behind. */
function keepDrawn(self, game, rise) {
  const st = self.run;
  for (let i = st.cur; i < st.segs.length; i++) {
    drawSeg(self, game, st.segs[i], rise && i > st.cur);
    const b = st.segs[i].branches;
    if (b && !st.segs[i].chosen) for (const x of b) drawSeg(self, game, x, rise);
  }
  for (const id of Object.keys(self.drawn)) {
    const n = Number(id);
    const live = st.segs.slice(Math.max(0, st.cur - 1)).some((x) => x.id === n) || st.segs.slice(st.cur).some((x) => x.branches && !x.chosen && x.branches.some((b) => b.id === n));
    // The way you did not take at a fork crumbles into the mist; pieces behind you just go.
    const dropped = st.segs.some((x) => x.branches && x.chosen !== undefined && x.chosen !== n && x.branches.some((b) => b.id === n));
    if (!live) undraw(self, game, n, dropped);
  }
}

function setClip(self, clip, opts) { if (self.clip === clip) return; self.clip = clip; if (self.runner && self.runner.play) self.runner.play(clip, opts || {}); }

function react(self, game, ev) {
  const st = self.run, r = self.runner, at = r ? r.position : [0, 0, 0];
  if (ev.e === "jump") { game.sound("jump", 0.4); game.vibrate(8); setClip(self, "jump-running"); return; }
  if (ev.e === "land") { game.burst([at[0], 0.1, at[2]], { color: "#D8C7A4", color2: "#A8946E", count: 8, speed: 1.6, size: 0.12, gravity: 4 }); return; }
  if (ev.e === "slide") { game.sound("whoosh", 0.5); game.burst([at[0], 0.15, at[2]], { color: "#D8C7A4", color2: "#FFFFFF", count: 12, speed: 2.2, size: 0.12, gravity: 3 }); return; }
  if (ev.e === "turn") { game.sound("whoosh", 0.3); game.vibrate(6); return; }
  if (ev.e === "wrongWay") { game.popText("Other way!", [at[0], at[1] + 2.4, at[2]], { color: "#FFE2A8", size: 0.6, life: 0.6 }); game.sound("click", 0.4); return; }
  if (ev.e === "coin") {
    const art = self.drawn[ev.seg], a = art && art.coins[ev.i];
    if (a) {
      art.coins[ev.i] = null;
      game.burst(a.position, { color: "#FFD34A", color2: "#FFF6C8", count: 6, speed: 2, size: 0.1, shape: "star", gravity: 0 });
      game.tween(a, { position: [at[0], at[1] + 1.2, at[2]], scale: [0.3, 0.3, 0.3] }, ev.magnet ? 0.18 : 0.08, { ease: "in", then: () => a.hide() });
    }
    game.note(COIN_NOTES[Math.min(ev.streak, COIN_NOTES.length - 1)], 0.12, { wave: "square", volume: 0.16 });
    game.set("coins", st.coins);
    if (st.coins % 25 === 0) { game.popText("◎ " + st.coins, [at[0], at[1] + 2.2, at[2]], { color: "#FFD34A", size: 0.7 }); game.sound("coin", 0.6); }
    return;
  }
  if (ev.e === "item") {
    const art = self.drawn[ev.seg], a = art && art.items[ev.i];
    if (a) { art.items[ev.i] = null; a.hide(); }
    const magnet = ev.type === "magnet";
    game.sound("combo", 0.7); game.vibrate(25);
    game.popText(magnet ? "COIN MAGNET!" : "SHIELD!", [at[0], at[1] + 2.4, at[2]], { color: magnet ? "#FF6A5A" : "#5FE3FF", size: 0.8 });
    game.burst([at[0], at[1] + 1, at[2]], { color: magnet ? "#FF6A5A" : "#5FE3FF", color2: "#FFFFFF", count: 30, speed: 4, shape: "star" });
    game.postPulse({ bloom: 0.8 }, 0.6);
    return;
  }
  if (ev.e === "stumble") {
    game.sound("hit", 0.8); game.shake(0.25, 0.35); game.flash("#FF8A3D", 0.15); game.vibrate(70);
    game.popText("Careful!", [at[0], at[1] + 2.4, at[2]], { color: "#FF9A5A", size: 0.75 });
    game.burst([at[0], 0.4, at[2]], { color: "#C7A57A", color2: "#7A5A3A", count: 18, speed: 3, shape: "square", gravity: 8 });
    self.clip = ""; if (r && r.play) r.play("run-look-back", {});
    self.lookBack = 0.9;
    game.wait(0.5, () => game.sound("smash", 0.35));
    return;
  }
  if (ev.e === "shieldSave") {
    game.sound("smash", 0.6); game.flash("#5FE3FF", 0.2); game.shake(0.2, 0.3); game.vibrate(50);
    game.popText("Shield saved you!", [at[0], at[1] + 2.4, at[2]], { color: "#5FE3FF", size: 0.7 });
    game.burst([at[0], at[1] + 1, at[2]], { color: "#5FE3FF", color2: "#FFFFFF", count: 36, speed: 5 });
    return;
  }
  if (ev.e === "milestone") {
    game.sound("point", 0.7); game.postPulse({ bloom: 0.6, vignette: -0.1 }, 0.7);
    game.popText(ev.m + " m!", [at[0], at[1] + 3, at[2]], { color: "#FFFFFF", size: 1, life: 1.2 });
    return;
  }
  if (ev.e === "fall") { game.sound("fail", 0.7); setClip(self, "fall-flail", { loop: true }); return; }
  if (ev.e === "over") {
    if (ev.why === "crash") { game.sound("smash", 0.9); game.shake(0.45, 0.5); game.flash("#FF3B30", 0.25); game.vibrate(150); setClip(self, "hit"); game.burst([at[0], 1.2, at[2]], { color: "#7FB24A", color2: "#5A3A1E", count: 30, speed: 4, shape: "square", gravity: 6 }); }
    else if (ev.why === "caught") { game.sound("smash", 1); game.shake(0.6, 0.7); game.flash("#3A2A1E", 0.35); game.vibrate(200); game.burst([at[0], 1, at[2]], { color: "#9A8F80", color2: "#D8C7A4", count: 50, speed: 6, shape: "square", gravity: 6 }); if (r) r.hide(); }
    else game.sound("over", 0.7);
    finish(self, game);
  }
}

function finish(self, game) {
  if (self.ended) return;
  self.ended = true;
  const st = self.run, score = scoreOf(st), medal = medalFor(score);
  const best = Number(game.get("best") || 0), isBest = score > best;
  if (isBest) game.set("best", score);
  game.set("bank", Number(game.get("bank") || 0) + st.coins);
  game.set("runs", Number(game.get("runs") || 0) + 1);
  game.set("score", score); game.set("coins", st.coins); game.set("meters", Math.floor(st.dist));
  game.set("medal", MEDALS[medal]);
  game.set("newBest", isBest);
  game.set("resultTitle", st.why === "fell" ? "Over the edge!" : st.why === "caught" ? "Flattened!" : "Bonk!");
  game.set("resultStars", ["☆ ☆ ☆", "★ ☆ ☆", "★ ★ ☆", "★ ★ ★"][medal]);
  game.set("resultLine1", isBest ? "New best!" : "Best " + Math.max(best, score));
  game.set("resultLine2", Math.floor(st.dist) + " m · ◎ " + st.coins + (medal ? " · " + MEDALS[medal] + " medal" : " · 600 for bronze"));
  game.set("power", "");
  game.set("saveTick", Number(game.get("saveTick") || 0) + 1);
  if (isBest) game.wait(0.6, () => { game.sound("cheer", 0.7); game.postPulse({ bloom: 1 }, 1); });
  game.wait(1.5, () => game.showScreen("Results"));
}

// ---- the feed's preview (Swipe & Play): a careful runner plays by itself ----
const feedMode = (game) => (game.feed ? game.feed.mode : null);
/** Turns at the corners (forks: either way), jumps gaps and roots, slides under branches, leans past rocks and towards coins. */
function demoInput(st) {
  const g = seg(st), inp = {};
  if (g.len - st.s < 4) inp.turn = g.end === "T" ? (g.id % 2 ? 1 : -1) : g.end === "R" ? 1 : -1;
  let lean = null;
  for (const o of g.obs) {
    if (o.hit) continue;
    const ahead = o.s - st.s;
    if (o.type === "branch" && ahead > 0 && ahead < 2.4 && st.slideT < 0.1) inp.slide = true;
    if (o.type === "root" && ahead > 0 && ahead < st.v * 0.33) inp.jump = true;
    if (o.type === "rock" && ahead > -1.2 && ahead < 14) lean = -(o.side || 1);
  }
  for (const k of g.gaps) { const ahead = k * C - HALF - st.s; if (ahead > -0.2 && ahead < 0.6) inp.jump = true; }
  if (lean === null) {
    let best = null;
    for (const c of g.coins) if (!c.got && c.s > st.s && c.s - st.s < 10 && c.y < 1.5 && (!best || c.s < best.s)) best = c;
    if (best) lean = Math.sign(best.lat);
  }
  inp.lean = lean === null ? 0 : lean;
  return inp;
}

behaviour("Cliff run", {
  settings: { seed: 0 },
  start(me, game) {
    this.run = newRun(Number(this.seed) || Math.floor(game.random(1, 1e9)));
    this.acc = 0; this.pool = {}; this.drawn = {}; this.ended = false; this.clip = ""; this.lookBack = 0;
    this.input = {}; this.downX = null; this.lean0 = 0; this.trail = []; this.roll = 0;
    this.runner = game.find("Runner"); this.chaser = game.find("Chaser"); this.ball = game.find("Chaser stone");
    this.bubble = game.find("Shield bubble"); this.mist = game.find("Mist"); this.spires = game.find("Spires");
    const h = this.run.segs[0].h;
    this.yaw = yawOf(h); this.camYaw = this.yaw;
    keepDrawn(this, game, false);
    game.set("score", 0); game.set("coins", 0); game.set("meters", 0); game.set("power", ""); game.set("hint", !feedMode(game)); game.set("newBest", false);
    game.wait(7, () => game.set("hint", false));
    setClip(this, "run-sprint", { loop: true });
    game.popText("Run!", [0, 3.4, -15], { color: "#FFE2A8", size: 1.5, rise: 0.3, life: 1 });
    // In a feed the swipe hint stays off (vertical swipes are the feed's): taps do the jump and the slide.
    // The feed's two lines are on the screen's foot, clear of the runner and of the feed's Skip tab.
    game.set("tips", feedMode(game) === "play"); game.wait(2.6, () => game.set("tips", false));
    game.sound("whistle", 0.5);
    place(this, game, 1);
  },
  update(me, game, dt) {
    const st = this.run;
    this.acc += Math.min(dt, 0.1);
    const demo = feedMode(game) === "preview";
    while (this.acc >= DT && !st.over) {
      this.acc -= DT;
      stepRun(st, demo ? demoInput(st) : this.input);
      this.input = {};
      const turned = st.events.some((e) => e.e === "turn");
      for (const ev of st.events) react(this, game, ev);
      st.events.length = 0;
      if (turned) keepDrawn(this, game, true);
    }
    if (st.over && !this.ended) finish(this, game);
    if (!st.over) {
      const sc = scoreOf(st);
      if (sc !== game.get("score")) game.set("score", sc);
      const m = Math.floor(st.dist);
      if (m !== game.get("meters")) game.set("meters", m);
      const p = st.magnetT > 0 ? "Magnet " + Math.ceil(st.magnetT) + " s" : st.shieldT > 0 ? "Shield " + Math.ceil(st.shieldT) + " s" : "";
      if (p !== game.get("power")) game.set("power", p);
    }
    place(this, game, dt);
  },
  on: {
    swipe(me, game, sw) {
      if (!sw || this.run.over || feedMode(game) === "preview") return;
      if (Math.abs(sw.dirX) > Math.abs(sw.dirY)) {
        const sg = sw.dirX > 0 ? 1 : -1;
        if (inTurnZone(this.run)) this.input.turn = sg;
        else { this.input.lean = clamp(Math.round(this.lean0) + sg, -1, 1); }
      } else if (sw.dirY < 0) this.input.jump = true;
      else this.input.slide = true;
      this.downX = null;
    },
    pointerDown(me, game, p) { this.downX = p.x; this.downY = p.y; this.lean0 = this.run.leanT; },
    tapAnywhere(me, game) {
      // In a game feed only (vertical swipes are the feed's): a tap in the top half jumps, in the bottom half slides.
      if (feedMode(game) !== "play" || this.run.over || typeof this.downY !== "number") return;
      if (this.downY < game.screen.height * 0.5) this.input.jump = true; else this.input.slide = true;
    },
    pointerMove(me, game, p) {
      // Drag sideways on a straight: lean as far as the finger goes (like tilting).
      if (this.downX === null || this.run.over || inTurnZone(this.run) || feedMode(game) === "preview") return;
      const dx = p.x - this.downX;
      if (Math.abs(dx) < 24) return;   // a jump or slide swipe drifts a little: not a lean
      this.input.lean = clamp(this.lean0 + (dx - Math.sign(dx) * 24) / 100, -1, 1);
    },
    pointerUp(me, game) { this.downX = null; },
    keyDown(me, game, key) {
      if (feedMode(game) === "preview") return;
      if (key === "ArrowUp" || key === " " || key === "w") this.input.jump = true;
      else if (key === "ArrowDown" || key === "s") this.input.slide = true;
      else if (key === "ArrowLeft" || key === "ArrowRight" || key === "a" || key === "d") {
        const sg = key === "ArrowRight" || key === "d" ? 1 : -1;
        if (inTurnZone(this.run)) this.input.turn = sg; else this.input.lean = clamp(Math.round(this.run.leanT) + sg, -1, 1);
      }
    },
  },
});

/** Puts the runner, the boulder, the camera, the mist and the spires where the run says. */
function place(self, game, dt) {
  const st = self.run, g = seg(st);
  const p = worldAt(g, st.s, st.lat);
  const k = Math.min(1, dt * 12);
  self.yaw += wrap(yawOf(g.h) - self.yaw) * k;
  const y = st.y;
  if (self.runner) {
    self.runner.setPosition(p[0], y, p[1]);
    orient(self.runner, self.yaw, 0, -st.lat * 6 * (st.grounded ? 1 : 0.4));
  }
  // The clip follows what the runner does.
  self.lookBack = Math.max(0, self.lookBack - dt);
  if (!st.over && !st.falling && self.lookBack <= 0) {
    if (st.slideT > 0) setClip(self, "knee-slide");
    else if (st.grounded) setClip(self, "run-sprint", { loop: true, speed: Math.min(1.6, st.v / 11) });
  }
  if (self.bubble) { if (st.shieldT > 0 && !st.over) { self.bubble.show(); self.bubble.setPosition(p[0], y + 0.85, p[1]); } else self.bubble.hide(); }
  // A trail of where the runner has been: the boulder rolls along it.
  self.trail.push([st.dist, p[0], p[1], self.yaw]);
  if (self.trail.length > 600) self.trail.splice(0, self.trail.length - 600);
  if (self.chaser) {
    const want = st.dist - st.chase;
    let q = self.trail[0];
    for (let i = self.trail.length - 1; i >= 0; i--) if (self.trail[i][0] <= want) { q = self.trail[i]; break; }
    const back = Math.max(0, q[0] - want), yr = q[3] * Math.PI / 180;
    const cx = q[1] - Math.sin(yr) * back, cz = q[2] - Math.cos(yr) * back;
    self.chaser.setPosition(cx, 0, cz);
    self.roll += (st.over && st.why !== "caught" ? 0 : st.v) * dt / 1.0 * 57.3;   // rolls without sliding (radius 1 m)
    self.chaser.setRotation(0, q[3], 0);
    if (self.ball) self.ball.setLocalRotation(self.roll, 0, 0);
  }
  // Chase camera: behind and above, swinging round the corners.
  const cam = game.camera;
  if (cam) {
    self.camYaw += wrap(self.yaw - self.camYaw) * Math.min(1, dt * 5);
    const yr = self.camYaw * Math.PI / 180, fx = Math.sin(yr), fz = Math.cos(yr);
    // In a fall the camera stays high and rises a little: lower down the corner stone would fill the picture.
    const fy = st.falling ? Math.min(2.5, -y * 0.8) : Math.max(0, y) * 0.35;
    const cx = p[0] - fx * 6.4, cz = p[1] - fz * 6.4, cy = 5.2 + fy;
    const lx = p[0] + fx * 5, lz = p[1] + fz * 5, ly = 0.6 + (st.falling ? Math.max(-3, y) : 0);
    const pitch = Math.atan2(ly - cy, Math.hypot(lx - cx, lz - cz)) * 180 / Math.PI;
    cam.setPosition(cx, cy, cz);
    orient(cam, wrap(self.camYaw + 180), pitch, 0);
  }
  if (self.mist) self.mist.setPosition(p[0], -16, p[1]);
  if (self.spires) self.spires.setPosition(p[0], 0, p[1]);
}
`;

// ---------- art ----------

interface Mat { emissive?: string; gloss?: number; unlit?: boolean; shadows?: boolean; batch?: boolean; opacity?: number }
function prim(name: string, shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule', pos: Vec3, scale: Vec3, color: string, o: Mat = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: { color, gloss: o.gloss ?? 0.2, ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) },
    castShadows: o.shadows ?? false, receiveShadows: true, ...(o.batch ? { batch: true } : {}),
  };
  b.physics = undefined;
  return b;
}
function child<T extends SceneObject>(o: T, parent: SceneObject, rot?: Vec3): T { o.parent = parent.id; if (rot) o.rotation = rot; return o; }
function group(name: string, pos: Vec3, about: string): SceneObject { const g = newObject('group', name, pos); g.about = about; return g; }
function template(g: SceneObject, about: string): SceneObject { g.visible = false; g.position = [0, -60, 0]; g.about = `Template: ${about}`; g.ignoreTaps = true; return g; }

function libModel(p: Project, id: string): { asset: Asset; height: number } {
  const m = PACK_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`no library model ${id}`);
  const { asset, added } = packModelAsset(p.assets, m);
  if (added) p.assets.push(asset);
  return { asset, height: m.height };
}
/** A library model standing on its parent's origin (models: origin at the bottom centre, front +Z), `height` metres tall. */
function model(name: string, lib: { asset: Asset; height: number }, pos: Vec3, height: number, o: { yaw?: number; shadows?: boolean; tint?: string } = {}): SceneObject {
  const m = newObject('model', name, pos);
  const s = height / lib.height;
  m.scale = [s, s, s];
  if (o.yaw) m.rotation = [0, o.yaw, 0];
  m.render = { asset: lib.asset.id, material: o.tint ? { color: o.tint } : {}, castShadows: o.shadows ?? true, receiveShadows: true };
  m.physics = undefined;
  return m;
}

const STONE = '#C9AE86', STONE_DARK = '#B29873', MOSS = '#6E9A4A', ROCKFACE = '#8C7A66', WOOD = '#6B4A2E';
const SKY = '#9CCFCB', HORIZON = '#F4DDB0', FOG = '#D3E4D6';

/** Every template the play script spawns. */
function templates(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  const slab = (name: string, top: string) => {
    const g = template(group(name, [0, 0, 0], ''), `a ${name.toLowerCase()}: one 3 m cell of the path (top at y 0).`);
    out.push(g,
      child(prim(`${name} slab`, 'box', [0, -0.3, 0], [2.96, 0.6, 2.96], top, { batch: true, shadows: false }), g),
      child(prim(`${name} moss L`, 'box', [-1.36, 0.03, 0], [0.24, 0.1, 2.9], MOSS, { batch: true }), g),
      child(prim(`${name} moss R`, 'box', [1.36, 0.03, 0], [0.24, 0.1, 2.9], MOSS, { batch: true }), g),
      child(prim(`${name} underside`, 'box', [0, -0.85, 0], [2.6, 0.5, 2.6], ROCKFACE, { batch: true }), g),
    );
  };
  slab('Stone', STONE); slab('Stone dark', STONE_DARK);
  const corner = template(group('Corner stone', [0, 0, 0], ''), 'the corner cell: a carved slab with a gold inlay, where you turn.');
  out.push(corner,
    child(prim('Corner slab', 'box', [0, -0.3, 0], [2.96, 0.6, 2.96], '#D8BC8E', { batch: true }), corner),
    child(prim('Corner inlay', 'cylinder', [0, 0.01, 0], [1.9, 0.04, 1.9], '#E9B949', { emissive: '#6A4A08', batch: true }), corner),
    child(prim('Corner inlay core', 'cylinder', [0, 0.03, 0], [0.9, 0.04, 0.9], '#C98B2E', { batch: true }), corner),
    child(prim('Corner underside', 'box', [0, -0.85, 0], [2.6, 0.5, 2.6], ROCKFACE, { batch: true }), corner),
  );
  const pillar = template(group('Pillar', [0, 0, 0], ''), 'the stone column under the path, going down into the mist.');
  out.push(pillar,
    child(prim('Pillar shaft', 'box', [0, -13.1, 0], [2.1, 24, 2.1], '#9C8870', { batch: true }), pillar),
    child(prim('Pillar cap', 'box', [0, -1.25, 0], [2.5, 0.5, 2.5], '#A8927A', { batch: true }), pillar),
  );
  const lip = template(group('Broken lip', [0, 0, 0], ''), 'the crumbled edge of a gap in the path.');
  out.push(lip,
    child(prim('Lip stone', 'box', [0, -0.35, 0], [2.6, 0.5, 0.3], STONE_DARK, { batch: true }), lip),
    child(prim('Lip rubble 1', 'box', [-0.7, -0.75, 0.1], [0.6, 0.45, 0.5], ROCKFACE, { batch: true }), lip, [20, 30, 10]),
    child(prim('Lip rubble 2', 'box', [0.8, -0.9, 0.05], [0.5, 0.4, 0.4], ROCKFACE, { batch: true }), lip, [-15, 10, 25]),
  );
  // A low branch across the path from a tree growing out of the cliff: slide under it.
  const branch = template(group('Branch', [0, 0, 0], ''), 'a low branch across the path at head height: slide under it.');
  out.push(branch,
    child(prim('Branch log', 'cylinder', [0, 1.4, 0], [0.42, 4.6, 0.42], WOOD, { shadows: true }), branch, [0, 0, 90]),
    child(prim('Branch trunk', 'cylinder', [2.4, -2, 0], [0.7, 8, 0.7], '#5A3D25'), branch),
    child(prim('Branch leaves 1', 'sphere', [-1.9, 1.75, 0], [1.3, 0.8, 1.1], '#4F8A3A'), branch),
    child(prim('Branch leaves 2', 'sphere', [0.2, 1.8, 0.1], [1.1, 0.6, 1.0], '#5FA046'), branch),
    child(prim('Branch leaves 3', 'sphere', [2.5, 2.6, 0], [2.2, 1.6, 2.0], '#4F8A3A'), branch),
    child(prim('Branch vine', 'box', [-0.9, 1.0, 0], [0.06, 0.7, 0.06], '#5FA046'), branch),
  );
  // A gnarled root across the path at ankle height: jump it.
  const root = template(group('Root', [0, 0, 0], ''), 'a root across the path at ankle height: jump it or trip.');
  out.push(root,
    child(prim('Root wood', 'cylinder', [0, 0.18, 0], [0.38, 3.1, 0.38], '#7A5636', { shadows: true }), root, [0, 0, 90]),
    child(prim('Root knot L', 'sphere', [-1.2, 0.25, 0], [0.55, 0.45, 0.5], '#6B4A2E'), root),
    child(prim('Root knot R', 'sphere', [1.1, 0.22, 0.05], [0.5, 0.4, 0.5], '#6B4A2E'), root),
    child(prim('Root moss', 'sphere', [0.2, 0.36, 0], [0.5, 0.18, 0.4], MOSS), root),
  );
  const rock = template(group('Rock', [0, 0, 0], ''), 'a mossy boulder on one side of the path (the library boulder): lean past it.');
  out.push(rock, child(model('Rock model', libModel(p, 'boulder'), [0, 0, 0], 0.95, { yaw: 0 }), rock));
  const coin = template(group('Coin', [0, 0, 0], ''), 'a gold coin; it spins. The script puts it at hip height (or in an arc over a gap).');
  coin.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 220, axis: 'y' })];
  out.push(coin,
    child(prim('Coin face', 'cylinder', [0, 0, 0], [0.62, 0.1, 0.62], '#FFC93A', { emissive: '#8A5A00', gloss: 0.9, batch: true }), coin, [0, 0, 90]),
    child(prim('Coin mark', 'cylinder', [0, 0, 0], [0.34, 0.13, 0.34], '#FFE68A', { emissive: '#A07000', batch: true }), coin, [0, 0, 90]),
  );
  const orb = (name: string, color: string, glow: string, about: string) => {
    const g = template(group(name, [0, 0, 0], ''), about);
    g.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 120, axis: 'y' })];
    out.push(g,
      child(prim(`${name} core`, 'sphere', [0, 0, 0], [0.62, 0.62, 0.62], color, { emissive: glow, gloss: 0.9 }), g),
      child(prim(`${name} ring`, 'torus', [0, 0, 0], [1.0, 1.0, 1.0], '#FFFFFF', { emissive: glow }), g, [90, 0, 0]),
      child(prim(`${name} halo`, 'sphere', [0, 0, 0], [1.2, 1.2, 1.2], color, { opacity: 0.25, unlit: true }), g),
    );
  };
  orb('Magnet orb', '#FF5A4A', '#B0201A', 'a coin magnet: for a few seconds coins fly to you.');
  orb('Shield orb', '#4FD8FF', '#0A7FA8', 'a shield: it takes the next trip or crash for you.');
  // Ledges beside the path: a rock column with a library tree or crystals on top.
  const ledge = (name: string, what: SceneObject[]) => {
    const g = template(group(name, [0, 0, 0], ''), 'a rock column beside the path with something growing on it (scenery).');
    out.push(g,
      child(prim(`${name} top`, 'cylinder', [0, -0.4, 0], [3.4, 0.8, 3.4], '#A08C70', { batch: true }), g),
      child(prim(`${name} grass`, 'cylinder', [0, 0.02, 0], [3.2, 0.06, 3.2], MOSS, { batch: true }), g),
      child(prim(`${name} column`, 'cylinder', [0, -14, 0], [2.6, 26, 2.6], '#8C7A66', { batch: true }), g),
      ...what.map((w) => child(w, g)),
    );
  };
  ledge('Tree ledge', [model('Ledge tree', libModel(p, 'tree'), [0, 0, 0], 3.6, { shadows: true })]);
  ledge('Crystal ledge', [model('Ledge crystals', libModel(p, 'crystals'), [0.3, 0, 0.2], 1.4), model('Ledge crystals small', libModel(p, 'crystals'), [-0.8, 0, -0.5], 0.8, { yaw: 70 })]);
  return out;
}

/** The great rolling boulder that chases the runner. */
function chaser(): SceneObject[] {
  const g = group('Chaser', [0, 0, 8], 'The rolling boulder that chases you. The script keeps it on your trail: far away normally, right behind you after a trip.');
  const ball = child(group('Chaser stone', [0, 1.0, 0], 'The stone itself; it rolls.'), g);
  ball.scale = [0.77, 0.77, 0.77];
  return [g, ball,
    child(prim('Chaser rock', 'sphere', [0, 0, 0], [2.6, 2.6, 2.6], '#8F857A', { gloss: 0.15, shadows: true }), ball),
    child(prim('Chaser moss 1', 'sphere', [0.7, 0.8, 0.5], [1.2, 0.9, 1.1], MOSS), ball),
    child(prim('Chaser moss 2', 'sphere', [-0.9, -0.3, 0.6], [0.9, 0.8, 0.9], '#5C8A3C'), ball),
    child(prim('Chaser lump 1', 'sphere', [-0.5, 0.9, -0.7], [1.0, 0.8, 0.9], '#7C7268'), ball),
    child(prim('Chaser lump 2', 'sphere', [0.8, -0.6, -0.6], [1.0, 0.9, 0.8], '#7C7268'), ball),
    child(prim('Chaser band', 'torus', [0, 0, 0], [2.7, 2.7, 2.7], '#C9A04A', { emissive: '#3A2A08' }), ball, [0, 0, 90]),
  ];
}

/** Tall rock spires far away all round (the script keeps them centred on the runner), fading in the haze. */
function spires(): SceneObject[] {
  const g = group('Spires', [0, 0, 0], 'Far rock spires all round the horizon; they move with the runner so they always stand far away.');
  const out: SceneObject[] = [g];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2, r = 85 + (i % 3) * 12, h = 30 + ((i * 7) % 5) * 8;
    out.push(child(prim(`Spire ${i + 1}`, 'cylinder', [Math.cos(a) * r, h / 2 - 25, Math.sin(a) * r], [10 + (i % 4) * 3, h, 10 + (i % 3) * 3], '#9DA79A', { batch: true }), g));
    out.push(child(prim(`Spire ${i + 1} top`, 'sphere', [Math.cos(a) * r, h - 25, Math.sin(a) * r], [13 + (i % 4) * 3, 5, 12], '#7C9A62', { batch: true }), g));
  }
  return out;
}

const POST: PostSettings = { enabled: true, bloom: 0.3, bloomThreshold: 0.78, vignette: 0.35, saturation: 1.12, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.15 };

function cliffScene(name: string): Scene {
  const s = newScene(name, '3d');
  s.post = { ...POST };
  s.look = 'sunny';
  s.lookOverrides = { sky: SKY, horizon: HORIZON, ambient: '#C9D6C4', sun: '#FFE8C4', sunIntensity: 2.1, shadows: true, fog: true, fogColor: FOG, fogStart: 28, fogEnd: 115, exposure: 1.0, toneMapping: 'aces' };
  s.floorY = null;
  s.gravity = 0;
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFE8C4', intensity: 2.1, shadows: true };
  sun.rotation = [-50, 35, 0];
  return s;
}

function mist(): SceneObject {
  const m = prim('Mist', 'plane', [0, -16, 0], [500, 1, 500], '#E6EFE6', { unlit: true });
  m.about = 'The sea of mist in the abyss far below; it follows the runner.';
  return m;
}

/** The runner: the rigged hero from the library, 1.6 m tall. */
function runner(lib: { asset: Asset; height: number }, pos: Vec3, yaw: number): SceneObject {
  const o = newObject('model', 'Runner', pos);
  const s = 1.6 / lib.height;
  o.scale = [s, s, s];
  o.rotation = [0, yaw, 0];
  o.render = { asset: lib.asset.id, material: {}, castShadows: true, receiveShadows: true };
  o.physics = undefined;
  o.tags = ['player'];
  return o;
}

// ---------- the project ----------

export function cliffDashProject(): Project {
  const p = newProject('Cliff Dash', '3d');
  p.example = 'cliffdash';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'arcade', primary: '#E8833A', accent: '#FFD34A', text: '#FFFFFF', panel: 'rgba(40,30,20,0.86)' };
  p.variables = [
    newVariable('score', 0), newVariable('coins', 0), newVariable('meters', 0), newVariable('power', ''), newVariable('hint', true), newVariable('tips', false),
    newVariable('best', 0, true), newVariable('bank', 0, true), newVariable('runs', 0, true),
    newVariable('medal', ''), newVariable('newBest', false), newVariable('resultTitle', ''), newVariable('resultStars', ''),
    newVariable('resultLine1', ''), newVariable('resultLine2', ''), newVariable('saveTick', 0),
  ];
  const hero = PACK_MODELS.find((m) => m.id === 'hero-rigged')!;
  const heroAsset = packModelAsset(p.assets, hero).asset;
  p.assets.push(heroAsset);
  const heroLib = { asset: heroAsset, height: hero.height };

  const script = newScript('Cliff run', 'developer', CLIFF_PLAY_SOURCE);
  script.steps = [
    'Lay a seeded stone path of straights and 90° corners over the abyss (sometimes a fork), with gaps, low branches, roots, side rocks, coins and power-up orbs; draw the pieces near the runner from the hidden templates and recycle them.',
    'The runner goes by herself and speeds up from 9 to 19 m/s. Swipe left or right at a corner to turn; swipe up to jump, down to slide; on a straight, swipe or drag sideways to lean to the edge.',
    'A gap or a missed corner is a fall; a branch you do not slide under is a crash; a root or a rock trips you and the boulder rolls up close; trip again before it falls back and it catches you.',
    'Coins play a rising tune; the magnet pulls coins in, the shield takes one trip or crash. Score: a point a metre and ten a coin; medals at 600, 1500 and 3000; the best score and banked coins are saved.',
  ];
  script.settings = [{ key: 'seed', label: 'Path seed (0 = a new path every run)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Run HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'left', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '◎ {coins}', anchor: 'top', align: 'center', size: 'big', color: '#FFD34A' }),
    el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{meters} m', anchor: 'top', align: 'left', size: 'small', color: '#F4E6CC' }),
    el({ type: 'text', text: '{power}', anchor: 'top', align: 'right', size: 'small', color: '#5FE3FF', showWhen: { name: 'power', op: 'ne', value: '' } }),
    el({ type: 'text', text: 'Swipe ← → at corners · ↑ jump · ↓ slide', anchor: 'bottom', align: 'center', size: 'small', color: '#FFFFFF', showWhen: { name: 'hint', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Drag sideways to lean for edge coins', anchor: 'bottom', align: 'center', size: 'small', color: '#FFE2A8', showWhen: { name: 'hint', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Swipe ← → at corners', anchor: 'bottom', align: 'center', size: 'normal', color: '#FFFFFF', showWhen: { name: 'tips', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Tap high: jump · low: slide', anchor: 'bottom', align: 'center', size: 'normal', color: '#FFE2A8', showWhen: { name: 'tips', op: 'eq', value: true } }),
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = 'rgba(30,22,14,0.86)';
  pause.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge' }),
    el({ type: 'text', text: '{score} points · {meters} m', anchor: 'center', color: '#F4E6CC' }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const results = newScreen('Results', 'overlay');
  results.pausesGame = false;
  results.background = 'rgba(30,22,14,0.84)';
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: '#FFD34A' }),
    el({ type: 'text', text: '{score}', anchor: 'center', size: 'huge', color: '#FFE2A8' }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: '#FFD34A' }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: '#F4E6CC' }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Run again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const menuHud = newScreen('Menu screen', 'hud');
  menuHud.elements = [
    el({ type: 'text', text: 'CLIFF DASH', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Run the sky path. The boulder never stops.', anchor: 'top', size: 'small', color: '#FFE2A8' }),
    el({ type: 'text', text: 'Swipe ← → at a corner to turn · ↑ jump gaps and roots · ↓ slide under branches · drag sideways to lean for edge coins', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'Run!', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
    el({ type: 'text', text: 'Best {best} · ◎ {bank} banked', anchor: 'bottom', size: 'small', color: '#FFD34A' }),
  ];
  p.screens = [hud, pause, results, menuHud];

  // ---- play ----
  const play = cliffScene('Play');
  play.about = 'The endless run: the Cliff run script lays the stone path near the runner from the hidden templates, drives the runner and the boulder and keeps the camera behind her.';
  const cam = play.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 5.2, 4.9];
  cam.rotation = [-22, 0, 0];
  cam.camera = { fov: 68, ortho: false, orthoHeight: 8, near: 0.1, far: 200, main: true, clearColor: SKY };
  cam.about = 'The chase camera: the script keeps it behind and above the runner and swings it round the corners.';
  const run = runner(heroLib, [0, 0, -1.5], 180);
  run.about = 'You: the runner (the library hero). The Cliff run script moves her and picks her animation clips.';
  run.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  const bubble = prim('Shield bubble', 'sphere', [0, -60, 0], [2.1, 2.1, 2.1], '#5FE3FF', { opacity: 0.28, unlit: true });
  bubble.visible = false;
  bubble.about = 'The shield glow round the runner while a shield is on (the script shows it).';
  play.objects.push(mist(), ...spires(), ...chaser(), bubble, ...templates(p), run);
  play.hud = [hud.id];
  play.rules = [
    saveRule(),
    rule('Wind', 'run', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.3 })], 'A gust of wind as the run starts.'),
  ];

  // ---- menu: the runner on a ledge of path, the boulder looming behind ----
  const menu = cliffScene('Menu');
  menu.about = 'The title: the runner on the path above the mist, the great boulder waiting further up.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [1.6, 2.1, 6.2];
  mcam.rotation = [-9, 12, 0];
  mcam.camera = { fov: 60, ortho: false, orthoHeight: 8, near: 0.1, far: 200, main: true, clearColor: SKY };
  const path: SceneObject[] = [];
  for (let k = 0; k < 7; k++) {
    path.push(prim(`Path ${k + 1}`, 'box', [0, -0.3, 1.5 - k * 3], [2.96, 0.6, 2.96], k % 2 ? STONE : STONE_DARK));
    path.push(prim(`Path ${k + 1} moss`, 'box', [1.36, 0.03, 1.5 - k * 3], [0.24, 0.1, 2.9], MOSS));
    if (k % 2 === 0) path.push(prim(`Path ${k + 1} pillar`, 'box', [0, -13.1, 1.5 - k * 3], [2.1, 24, 2.1], '#9C8870'));
  }
  const mRunner = runner(heroLib, [0, 0, 1.2], 20);
  const boulder = chaser();
  boulder[0].position = [0, 0, -13];
  const mTree = group('Menu ledge', [-4.6, 0, -4], 'A rock column with a tree.');
  const ledgeParts = [mTree,
    child(prim('Menu ledge top', 'cylinder', [0, -0.4, 0], [3.4, 0.8, 3.4], '#A08C70'), mTree),
    child(prim('Menu ledge grass', 'cylinder', [0, 0.02, 0], [3.2, 0.06, 3.2], MOSS), mTree),
    child(prim('Menu ledge column', 'cylinder', [0, -14, 0], [2.6, 26, 2.6], '#8C7A66'), mTree),
    child(model('Menu tree', libModel(p, 'tree'), [0, 0, 0], 3.6), mTree),
  ];
  const crystals = model('Menu crystals', libModel(p, 'crystals'), [1.2, 0, -2.2], 0.9, { yaw: 30 });
  const coinRow = [0, 1, 2].map((i) => {
    const c = group(`Menu coin ${i + 1}`, [0, 0.9, -3 - i * 1.6], 'A spinning coin.');
    c.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 200, axis: 'y' })];
    return [c, child(prim(`Menu coin ${i + 1} face`, 'cylinder', [0, 0, 0], [0.62, 0.1, 0.62], '#FFC93A', { emissive: '#8A5A00', gloss: 0.9 }), c, [0, 0, 90])];
  }).flat();
  const counterNote = group('Menu ambience', [0, 0, 0], 'Nothing to run here: the menu is built from scene objects and rules.');
  menu.objects.push(mist(), ...spires(), ...path, ...ledgeParts, crystals, ...coinRow, ...boulder, mRunner, counterNote);
  menu.hud = [menuHud.id];
  menu.rules = [
    rule('Hello', 'menu', [when('sceneStart')], [act('playAnim', { target: 'Runner', clip: 'idle', loop: true }), act('playSound', { preset: 'pop', volume: 0.4 })]),
    rule('Wave now and then', 'menu', [when('every', { seconds: 5 })], [act('playAnim', { target: 'Runner', clip: 'wave' })]),
    rule('Rumble', 'menu', [when('every', { seconds: 3.5 })], [act('shake', { strength: 0.05, seconds: 0.4 }), act('burst', { at: 'Chaser', color: '#D8C7A4', color2: '#9A8F80', count: 10, speed: 1.5 })]),
  ];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
