/**
 * Rail Rush: a 3D endless runner through a sunny rail yard, in portrait. The runner sprints along
 * three tracks on its own; swipe left or right to hop between tracks, up to jump, down to roll.
 * Low barriers are jumped, overhead barriers rolled under, parked wagons dodged or climbed by their
 * ramps and run along on the roof, and express trains roar towards you down a track (watch for the
 * headlight). Coins line the safest way; power-ups: a magnet that pulls coins in, a jetpack that
 * flies you over the yard along a trail of coins, a hoverboard that takes one crash for you, and
 * double score. The pace rises with the distance and so does the score multiplier.
 *
 * Built the way a studio user would: the runner (the library's rigged hero), its board, jetpack and
 * magnet aura, the camera and the yard scenery are scene objects; tracks, houses, lamps, barriers,
 * ramps, wagons, express trains, coins and pickups are hidden templates the "Rail run" developer
 * script spawns and recycles; HUD, pause and results are screens; rules save the best score and the
 * coin bank. The movement, the track generation (seeded, in 40 m blocks that always leave a way
 * through) and every collision are a plain fixed-step simulation (RAIL_CORE) the tests also run.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Asset, PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, packModelAsset } from '../../library/pack';
import { act, el, rule, when, words } from '../arcadekit';

// ---------- the simulation (no engine calls; the tests run this too) ----------

export const RAIL = {
  laneW: 2.7, g: 42, jumpV: 13, rollT: 0.6, laneSpeed: 15, v0: 11, vmax: 26, rampK: 0.006,
  heroH: 1.5, rollH: 0.7, trainTop: 3.45, carLen: 7, locoLen: 6.4, rampLen: 8, block: 40, content: 22, first: 50,
  jetT: 7, jetY: 7.5, magT: 9, x2T: 10, safeT: 1.2, moverK: 0.6, moverTrig: 90, coinGap: 2.2, multEvery: 300, multMax: 8,
};

export const RAIL_CORE = `// ---- Rail Rush core: the yard, the runner, collisions, pickups, score ----
// Distances run along the tracks (d grows as the runner goes; the world's z is -d).
// Lanes 0, 1, 2 are the left, middle and right track. Heights in metres above the sleepers.
const C = ${JSON.stringify(RAIL)};
const DT = 1 / 60;
const MOVER_LEN = C.locoLen + C.carLen;

function laneX(l) { return (l - 1) * C.laneW; }
function laneOf(x) { return Math.max(0, Math.min(2, Math.round(x / C.laneW) + 1)); }
function mulberry(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function blockStart(b) { return C.first + b * C.block; }
function speedAt(d) { return Math.min(C.vmax, C.v0 + d * C.rampK); }
function moverFront(m, d) { return m.z0 - C.moverK * Math.max(0, d - m.dtrig); }

// ---- the yard, generated block by block from a seed ----
function newWorld(seed) { return { seed, next: 0, obs: [[], [], []], all: [], movers: [], coins: [], powers: [], resUntil: [0, 0, 0], kinds: [], ids: 0 }; }
function addObs(W, o) { o.id = ++W.ids; W.obs[o.lane].push(o); W.all.push(o); return o; }

/**
 * One 40 m block: each track gets nothing, a low or an overhead barrier, parked wagons (some with a
 * ramp up to their roof), or is kept clear for an express train coming the other way. At least one
 * track can always be run on foot, and everything ends 18 m before the next block, so there is time
 * to change tracks or drop off a roof.
 */
function genBlock(W, b) {
  const R = mulberry(W.seed * 7919 + b * 104729 + 13);
  const z = blockStart(b), lvl = Math.min(1, b / 55);
  const kinds = ["empty", "empty", "empty"];
  const free = [0, 1, 2].filter((l) => !(W.resUntil[l] > b));
  for (let l = 0; l < 3; l++) if (W.resUntil[l] > b) kinds[l] = "reserved";
  if (b >= 2) {
    // An express train: its track stays clear for three blocks while it comes towards you.
    if (b >= 7 && free.length === 3 && R() < 0.1 + 0.22 * lvl) {
      const L = free.splice(Math.floor(R() * 3), 1)[0];
      W.resUntil[L] = b + 3; kinds[L] = "express";
      const z0 = z + 98;
      W.movers.push({ id: ++W.ids, kind: "mover", lane: L, z0, len: MOVER_LEN, top: C.trainTop, dtrig: z0 - C.moverTrig });
    }
    const foot = free[Math.floor(R() * free.length)];
    for (const l of free) {
      const r = R();
      if (l === foot) kinds[l] = r < 0.3 + 0.35 * lvl ? (R() < 0.5 ? "low" : "high") : "empty";
      else {
        const pt = 0.2 + 0.3 * lvl, pb = 0.25 + 0.15 * lvl;
        kinds[l] = r < pt ? (R() < 0.45 ? "ramptrain" : "train") : r < pt + pb ? (R() < 0.5 ? "low" : "high") : "empty";
      }
    }
  }
  const placed = [null, null, null];
  for (let l = 0; l < 3; l++) {
    const k = kinds[l];
    if (k === "low" || k === "high") {
      const off = 1 + R() * (C.content - 3);
      placed[l] = [addObs(W, { kind: k, lane: l, z0: z + off, len: 0.6 })];
      if (lvl > 0.35 && off < 8 && R() < 0.5) placed[l].push(addObs(W, { kind: R() < 0.5 ? "low" : "high", lane: l, z0: z + off + 12, len: 0.6 }));
    } else if (k === "train" || k === "ramptrain") {
      const cars = k === "ramptrain" ? 1 + (R() < 0.6 ? 1 : 0) : 1 + Math.floor(R() * 3);
      const len = cars * C.carLen, pre = k === "ramptrain" ? C.rampLen : 0;
      const off = R() * Math.max(0, C.content - len - pre);
      placed[l] = [];
      if (pre) placed[l].push(addObs(W, { kind: "ramp", lane: l, z0: z + off, len: C.rampLen, top: C.trainTop }));
      placed[l].push(addObs(W, { kind: "train", lane: l, z0: z + off + pre, len, top: C.trainTop, cars, ramp: !!pre }));
    }
  }
  W.kinds.push(kinds);
  // Coins: a line down the easiest track, over a barrier (an arc), under one (low), up a ramp and along the roof.
  const coins = [];
  if (b >= 1) {
    const choices = [0, 1, 2].filter((l) => kinds[l] !== "express" && kinds[l] !== "reserved" && kinds[l] !== "train");
    const cl = choices[Math.floor(R() * choices.length)];
    const k = kinds[cl], ps = placed[cl];
    if (k === "low" || k === "high") {
      const o = ps[0], mid = o.z0 + 0.3;
      for (let i = 0; i < 7; i++) {
        const cd = mid - 6 + i * 2;
        const u = (cd - mid) / 5;
        coins.push({ lane: cl, d: cd, y: k === "low" ? 0.9 + 1.4 * Math.max(0, 1 - u * u) : 0.45 });
      }
    } else if (k === "ramptrain") {
      const ramp = ps[0], tr = ps[1];
      for (let cd = ramp.z0 + 1; cd < tr.z0 + tr.len - 0.5; cd += C.coinGap) coins.push({ lane: cl, d: cd, y: (cd < tr.z0 ? (cd - ramp.z0) / ramp.len * ramp.top : tr.top) + 0.9 });
    } else for (let i = 0; i < 8; i++) coins.push({ lane: cl, d: z + 2 + i * C.coinGap, y: 0.9 });
    // A prize on a roof now and then (jetpack, or hop over from another roof).
    for (let l = 0; l < 3; l++) if (kinds[l] === "train" && R() < 0.4) { const tr = placed[l][0]; for (let cd = tr.z0 + 1.5; cd < tr.z0 + tr.len - 1; cd += C.coinGap) coins.push({ lane: l, d: cd, y: tr.top + 0.9 }); }
  }
  coins.sort((p, q) => p.d - q.d);
  for (const c of coins) { c.id = ++W.ids; c.taken = false; W.coins.push(c); }
  // A power-up in the gap after the block, on a track that is not waiting for an express.
  if (b >= 3 && R() < 0.17) {
    const ls = [0, 1, 2].filter((l) => !(W.resUntil[l] > b + 1));
    if (ls.length) {
      const r = R();
      W.powers.push({ id: ++W.ids, lane: ls[Math.floor(R() * ls.length)], d: z + C.content + 8, kind: r < 0.34 ? "magnet" : r < 0.58 ? "jet" : r < 0.8 ? "board" : "x2", taken: false });
    }
  }
}
function ensureGen(W, upto) { while (blockStart(W.next) < upto) genBlock(W, W.next++); }

// ---- a run ----
function newRun(seed, opts) {
  const W = newWorld(Math.floor(Math.abs(seed)) % 2147483647 || 1);
  ensureGen(W, 220);
  return {
    W, t: -(opts && opts.ready !== undefined ? opts.ready : 1.2), d: 0, v: C.v0, lane: 1, x: 0, y: 0, vy: 0, grounded: true, roll: 0, jumpBuf: 0,
    jet: 0, mag: 0, x2: 0, board: !!(opts && opts.board), safe: 0, score: 0, coins: 0, mult: 1, tier: 0, over: false, crashed: "", dry: false,
    ptr: [0, 0, 0], mptr: 0, cptr: 0, pptr: 0, bumps: 0, events: [],
  };
}

/** What the runner meets on a track at distance d: the ground height under it, and what it would crash into. */
function probe(st, lane, d, y, h) {
  const W = st.W;
  let ground = 0, hit = null;
  const list = W.obs[lane];
  for (let i = st.ptr[lane]; i < list.length; i++) {
    const o = list[i];
    if (o.z0 > d + 1) break;
    if (o.gone) continue;
    const a = o.z0, e = o.z0 + o.len;
    if (o.kind === "low") { if (d > a - 0.45 && d < e + 0.45 && y < 0.95) hit = hit || o; }
    else if (o.kind === "high") { if (d > a - 0.4 && d < e + 0.4 && y + h > 1.15 && y < 2.4) hit = hit || o; }
    else if (o.kind === "ramp") { if (d >= a && d <= e) ground = Math.max(ground, (d - a) / o.len * o.top); }
    else if (o.kind === "train") { if (d >= a - 0.3 && d <= e) { if (y >= o.top - 0.4) ground = Math.max(ground, o.top); else hit = hit || o; } }
  }
  for (let i = st.mptr; i < W.movers.length; i++) {
    const m = W.movers[i];
    if (m.z0 > d + 60) break;
    if (m.lane !== lane || m.gone) continue;
    const f = moverFront(m, d);
    if (d >= f - 0.3 && d <= f + m.len) { if (y >= m.top - 0.4) ground = Math.max(ground, m.top); else hit = hit || m; }
  }
  return { ground, hit };
}

function tryLane(st, dir) {
  const to = st.lane + dir;
  if (to < 0 || to > 2) { st.events.push({ e: "bump", side: dir }); st.bumps++; return; }
  // Into the side of a wagon or a train: bounce back.
  const h = st.roll > 0 ? C.rollH : C.heroH;
  const ahead = st.d + st.v * 0.12;
  const p = probe(st, to, ahead, st.y, h);
  if (st.jet <= 0 && p.hit && (p.hit.kind === "train" || p.hit.kind === "mover")) { st.events.push({ e: "bump", side: dir }); st.bumps++; return; }
  st.lane = to;
  st.events.push({ e: "lane", lane: to });
}

function crash(st, o) {
  if (st.safe > 0) return;
  if (st.board && !st.dry) {
    // The hoverboard takes the hit: a barrier is knocked away, a train bounces you up onto its roof.
    st.board = false; st.safe = C.safeT;
    if (o.kind === "train" || o.kind === "mover") { st.y = o.top; st.vy = 6; st.grounded = false; }
    else o.gone = true;
    st.events.push({ e: "boardBreak", kind: o.kind, id: o.id });
    return;
  }
  st.over = true; st.crashed = o.kind;
  st.events.push({ e: "crash", kind: o.kind, id: o.id });
}

function take(st, kind) {
  if (kind === "magnet") st.mag = C.magT;
  else if (kind === "x2") st.x2 = C.x2T;
  else if (kind === "board") st.board = true;
  else if (kind === "jet") {
    st.jet = C.jetT; st.roll = 0; st.grounded = false;
    // A trail of coins along the sky, weaving between the tracks.
    const W = st.W, end = st.d + st.v * C.jetT;
    ensureGen(W, end + 40);
    let l = st.lane;
    for (let cd = st.d + 14, k = 0; cd < end - 4; cd += 2.4, k++) {
      if (k > 0 && k % 9 === 0) l = l === 1 ? (k % 18 ? 0 : 2) : 1;
      W.coins.push({ id: ++W.ids, lane: l, d: cd, y: C.jetY + 0.8, taken: false, sky: true });
    }
    W.coins.sort((p, q) => p.d - q.d);
  }
}

/** One fixed step. input: { left, right, jump, roll } (each true for the step the swipe arrives). */
function stepRun(st, input) {
  if (st.over) return;
  st.t += DT;
  if (st.t < 0) return;
  const W = st.W;
  ensureGen(W, st.d + 180);
  for (let l = 0; l < 3; l++) { const list = W.obs[l]; while (st.ptr[l] < list.length && list[st.ptr[l]].z0 + list[st.ptr[l]].len < st.d - 3) st.ptr[l]++; }
  while (st.mptr < W.movers.length && moverFront(W.movers[st.mptr], st.d) + W.movers[st.mptr].len < st.d - 5) st.mptr++;
  st.v = speedAt(st.d);
  // ---- input ----
  if (input) {
    if (input.left) tryLane(st, -1);
    if (input.right) tryLane(st, 1);
    if (input.jump && st.jet <= 0) { if (st.grounded) { st.vy = C.jumpV; st.grounded = false; st.roll = 0; st.events.push({ e: "jump" }); } else st.jumpBuf = 0.15; }
    if (input.roll && st.jet <= 0) { if (!st.grounded) st.vy = Math.min(st.vy, -24); st.roll = C.rollT; st.jumpBuf = 0; st.events.push({ e: "roll" }); }
  }
  // ---- moving ----
  st.d += st.v * DT;
  const tx = laneX(st.lane), dx = tx - st.x, sx = C.laneSpeed * DT;
  st.x = Math.abs(dx) <= sx ? tx : st.x + Math.sign(dx) * sx;
  const lane = laneOf(st.x);
  st.roll = Math.max(0, st.roll - DT);
  st.safe = Math.max(0, st.safe - DT);
  st.mag = Math.max(0, st.mag - DT);
  st.x2 = Math.max(0, st.x2 - DT);
  const h = st.roll > 0 ? C.rollH : C.heroH;
  let pr;
  if (st.jet > 0) {
    st.jet -= DT;
    st.y += (C.jetY - st.y) * Math.min(1, DT * 3);
    st.vy = 0; st.grounded = false;
    if (st.jet <= 0) { st.jet = 0; st.safe = C.safeT; st.events.push({ e: "jetEnd" }); }
    pr = probe(st, lane, st.d, st.y, h);
  } else {
    const wasGrounded = st.grounded;
    st.vy -= C.g * DT;
    st.y += st.vy * DT;
    pr = probe(st, lane, st.d, st.y, h);
    if (st.y <= pr.ground) {
      if (!wasGrounded && st.vy < -3) st.events.push({ e: "land", y: pr.ground });
      st.y = pr.ground; st.vy = 0; st.grounded = true;
    } else if (wasGrounded && st.vy <= 0 && st.y - pr.ground < 0.3) { st.y = pr.ground; st.vy = 0; st.grounded = true; }
    else st.grounded = false;
    if (st.jumpBuf > 0) { st.jumpBuf -= DT; if (st.grounded) { st.vy = C.jumpV; st.grounded = false; st.roll = 0; st.jumpBuf = 0; st.events.push({ e: "jump" }); } }
    if (pr.hit) crash(st, pr.hit);
    if (st.over) return;
  }
  // ---- pickups ----
  if (!st.dry) {
    const cy = st.y + h / 2;
    while (st.cptr < W.coins.length && W.coins[st.cptr].d < st.d - 3) st.cptr++;
    for (let i = st.cptr; i < W.coins.length; i++) {
      const c = W.coins[i];
      if (c.d > st.d + 11) break;
      if (c.taken) continue;
      const near = c.lane === lane && Math.abs(c.d - st.d) < 0.9 && Math.abs(c.y - cy) < 1.3;
      const pulled = st.mag > 0 && c.d > st.d - 1 && c.d < st.d + 10 && Math.abs(c.y - cy) < 5;
      if (near || pulled) {
        c.taken = true; st.coins++; st.score += 5 * st.mult * (st.x2 > 0 ? 2 : 1);
        st.events.push({ e: "coin", id: c.id, magnet: !near });
      }
    }
    while (st.pptr < W.powers.length && W.powers[st.pptr].d < st.d - 3) st.pptr++;
    for (let i = st.pptr; i < W.powers.length; i++) {
      const p = W.powers[i];
      if (p.d > st.d + 2) break;
      if (p.taken || p.lane !== lane || Math.abs(p.d - st.d) > 1 || st.y > 2.5) continue;
      p.taken = true; take(st, p.kind);
      st.events.push({ e: "power", kind: p.kind, id: p.id });
    }
  }
  // ---- score, multiplier, pace ----
  st.score += st.v * DT * st.mult * (st.x2 > 0 ? 2 : 1);
  const m = Math.min(C.multMax, 1 + Math.floor(st.d / C.multEvery));
  if (m > st.mult) { st.mult = m; st.events.push({ e: "mult", mult: m }); }
  const tier = Math.floor((st.v - C.v0) / 3);
  if (tier > st.tier) { st.tier = tier; st.events.push({ e: "faster", tier }); }
}

/** A copy for looking ahead: shares the generated yard, skips pickups, and any crash ends it. */
function cloneRun(st) { return Object.assign({}, st, { ptr: st.ptr.slice(), events: [], dry: true, board: false }); }
`;

// ---------- the play script ----------

/** Scores for the medals on the results screen. */
export const MEDALS = { bronze: 1500, silver: 4500, gold: 9000 };

export const RAIL_PLAY_SOURCE = RAIL_CORE + `
// ---- drawing the yard ----
const VIEW = 150;                       // metres ahead that are drawn
const TRACK_N = 24, TRACK_P = 6;        // track pieces per lane and their length
const HOUSE_N = 30, HOUSE_P = 4.6;      // houses per side
const LAMP_N = 9, LAMP_P = 16.5;
const HOUSES = ["House red", "House blue", "House yellow", "House green"];
const WAGONS = ["Wagon teal", "Wagon orange", "Wagon cream"];
const BASS = ["A2", "A2", "C3", "A2", "G2", "G2", "E2", "G2", "F2", "F2", "A2", "F2", "G2", "G2", "B2", "D3"];
const BEAT = 60 / 124;

function grab(st, game, name) {
  const p = st.pool[name] || (st.pool[name] = []);
  const a = p.length ? p.pop() : game.spawn(name, [0, -60, 0]);
  if (a) a.show();
  return a;
}
function give(st, name, a) { if (!a) return; a.hide(); (st.pool[name] || (st.pool[name] = [])).push(a); }
/** Repeats a strip of n things every p metres so the strip always covers the view ahead. */
function strip(d, k, n, p, back) { const span = n * p; return k * p + span * Math.ceil((d - back - k * p) / span); }

function showObstacle(st, game, o) {
  const x = laneX(o.lane), list = [];
  if (o.kind === "low" || o.kind === "high") {
    const name = o.kind === "low" ? "Low barrier" : "High barrier";
    const a = grab(st, game, name); if (a) { a.setPosition(x, 0, -(o.z0 + 0.3)); a.setRotation(0, 0, 0); list.push([name, a]); }
  } else if (o.kind === "ramp") {
    const a = grab(st, game, "Ramp"); if (a) { a.setPosition(x, 0, -o.z0); list.push(["Ramp", a]); }
  } else if (o.kind === "train") {
    for (let i = 0; i < o.cars; i++) {
      const name = WAGONS[(o.id + i) % WAGONS.length];
      const a = grab(st, game, name); if (a) { a.setPosition(x, 0, -(o.z0 + C.carLen * (i + 0.5))); list.push([name, a]); }
    }
  }
  st.live.push({ o, list });
}

function syncWorld(st, game) {
  const run = st.run, W = run.W, d = run.d;
  while (st.visNext < W.all.length && W.all[st.visNext].z0 < d + VIEW) showObstacle(st, game, W.all[st.visNext++]);
  for (let i = st.live.length - 1; i >= 0; i--) {
    const L = st.live[i];
    if (L.o.gone && !L.knocked) {
      // Knocked away by the hoverboard: it tumbles off the track.
      L.knocked = true;
      for (const [, a] of L.list) game.tween(a, { position: [a.x + (a.x >= 0 ? 4 : -4), 2.5, a.z - 6], rotation: [70, 140, 50] }, 0.5, { ease: "out" });
    }
    if (L.o.z0 + L.o.len < d - 12) { for (const [n, a] of L.list) give(st, n, a); st.live.splice(i, 1); }
  }
  // Express trains: a locomotive and a wagon, rolling towards you once you come near.
  while (st.movNext < W.movers.length && W.movers[st.movNext].z0 < d + VIEW) {
    const m = W.movers[st.movNext++];
    st.movLive.push({ m, loco: grab(st, game, "Express"), wagon: grab(st, game, "Express wagon"), honked: false });
  }
  for (let i = st.movLive.length - 1; i >= 0; i--) {
    const L = st.movLive[i], m = L.m, f = moverFront(m, d), x = laneX(m.lane);
    if (L.loco) L.loco.setPosition(x, 0, -(f + C.locoLen / 2));
    if (L.wagon) L.wagon.setPosition(x, 0, -(f + C.locoLen + C.carLen / 2));
    if (!L.honked && d > m.dtrig) { L.honked = true; game.sound("whistle", 0.55); game.popText("TRAIN!", [x, 5.5, -(d + 30)], { color: "#FFD23C", size: 1.2, life: 0.9 }); }
    if (f + m.len < d - 10) { give(st, "Express", L.loco); give(st, "Express wagon", L.wagon); st.movLive.splice(i, 1); }
  }
  // Coins and power-ups.
  while (st.coinNext < W.coins.length && W.coins[st.coinNext].d < d + VIEW * 0.8) {
    const c = W.coins[st.coinNext++];
    if (c.taken || st.coinLive.has(c.id)) continue;
    const a = grab(st, game, "Coin");
    if (a) { a.setPosition(laneX(c.lane), c.y, -c.d); a.setScale(1, 1, 1); st.coinLive.set(c.id, { c, a }); }
  }
  for (const [id, L] of st.coinLive) if (L.c.d < d - 8) { give(st, "Coin", L.a); st.coinLive.delete(id); }
  while (st.powNext < W.powers.length && W.powers[st.powNext].d < d + VIEW) {
    const p = W.powers[st.powNext++];
    const name = { magnet: "Magnet pickup", jet: "Jetpack pickup", board: "Board pickup", x2: "Double pickup" }[p.kind];
    const a = grab(st, game, name);
    if (a) { a.setPosition(laneX(p.lane), 0.9, -p.d); a.setScale(1, 1, 1); st.powLive.set(p.id, { p, a, name }); }
  }
  for (const [id, L] of st.powLive) if (L.p.d < d - 8 || L.p.taken) { if (!L.p.taken) give(st, L.name, L.a); st.powLive.delete(id); }
}

/** Track pieces, houses and lamps keep moving to the stretch ahead (a treadmill). */
function syncScenery(st) {
  const d = st.run.d;
  for (let l = 0; l < 3; l++) for (let k = 0; k < TRACK_N; k++) { const a = st.tracks[l * TRACK_N + k]; if (a) a.setPosition(laneX(l), -0.25, -(strip(d, k, TRACK_N, TRACK_P, 14) + TRACK_P / 2)); }
  for (let s = 0; s < 2; s++) for (let k = 0; k < HOUSE_N; k++) { const a = st.houses[s * HOUSE_N + k]; if (a) a.setPosition(s ? 9.3 : -9.3, -0.1, -strip(d, k, HOUSE_N, HOUSE_P, 12)); }
  for (let s = 0; s < 2; s++) for (let k = 0; k < LAMP_N; k++) { const a = st.lamps[s * LAMP_N + k]; if (a) a.setPosition(s ? 5.5 : -5.5, -0.05, -(strip(d, k, LAMP_N, LAMP_P, 12) + (s ? LAMP_P / 2 : 0))); }
  if (st.ground) st.ground.setPosition(0, -0.5, -(d + 110));
  if (st.ballast) st.ballast.setPosition(0, -0.3, -(d + 110));
  for (const [i, a] of st.walks.entries()) if (a) a.setPosition(i ? 5.6 : -5.6, -0.2, -(d + 110));
}

function heroClip(st) {
  const r = st.run;
  const want = r.over ? "fall" : r.jet > 0 ? "fly-hover" : r.roll > 0 ? "dodge-roll" : !r.grounded ? "jump-apex" : r.board ? "skateboard-ride" : "run";
  if (want !== st.clip) {
    st.clip = want;
    if (st.hero && st.hero.play) st.hero.play(want, { loop: want !== "dodge-roll" && want !== "fall", speed: want === "run" ? 1.2 : want === "dodge-roll" ? 1.6 : 1, fade: 0.1 });
  }
}

function place(st, me, game, dt) {
  const r = st.run;
  me.setPosition(r.x, r.y, -r.d);
  heroClip(st);
  const lean = (laneX(r.lane) - r.x) * -6;
  if (st.hero) { st.hero.setLocalPosition(0, r.board ? 0.16 : 0, 0); st.hero.setLocalRotation(0, 180, lean); st.hero.setScale(1.15, r.roll > 0 ? 0.8 : 1.15, 1.15); }
  if (st.boardA) { if (r.board) st.boardA.show(); else st.boardA.hide(); }
  if (st.jetA) { if (r.jet > 0) st.jetA.show(); else st.jetA.hide(); }
  if (st.aura) { if (r.mag > 0) { st.aura.show(); st.aura.setRotation(0, game.time * 240, 0); } else st.aura.hide(); }
  if (st.shadow) {
    const g = probe(r, laneOf(r.x), r.d, Math.max(r.y, 0) + 0.01, 1.5).ground;
    st.shadow.setPosition(r.x, Math.min(r.y, g) + 0.04, -r.d);
    const k = Math.max(0.3, 1 - (r.y - g) / 8); st.shadow.setScale(k, 1, k);
  }
  // Chase camera: behind and above, easing to the runner's track and height.
  const cam = st.cam;
  if (cam) {
    st.camX += (r.x * 0.6 - st.camX) * Math.min(1, dt * 6);
    st.camY += (5.4 + Math.max(0, r.y) * 0.6 - st.camY) * Math.min(1, dt * 4);
    const back = 7.4 + Math.min(1.6, (r.v - C.v0) / 9);
    cam.setPosition(st.camX, st.camY, -r.d + back);
    cam.setRotation(-17 - Math.min(5, Math.max(0, r.y) * 0.6), 0, 0);
  }
}

function hudVars(st, game) {
  const r = st.run;
  const s = Math.floor(r.score);
  if (s !== st.shownScore) { st.shownScore = s; game.set("score", s); }
  if (r.coins !== game.get("coins")) game.set("coins", r.coins);
  if (r.mult !== game.get("mult")) game.set("mult", r.mult);
  game.set("distance", Math.floor(r.d));
  const power = r.jet > 0 ? ["Jetpack", r.jet / C.jetT] : r.mag > 0 ? ["Magnet", r.mag / C.magT] : r.x2 > 0 ? ["2× score", r.x2 / C.x2T] : null;
  game.set("powerOn", !!power);
  game.set("powerName", power ? power[0] : "");
  game.set("powerPct", power ? Math.round(power[1] * 100) : 0);
  game.set("hasBoard", !!r.board);
  game.set("double", r.x2 > 0);
}

function react(st, me, game, ev) {
  const r = st.run, at = [r.x, r.y + 1.2, -r.d];
  if (ev.e === "coin") {
    const L = st.coinLive.get(ev.id);
    if (L) { st.coinLive.delete(ev.id); const a = L.a; game.tween(a, { position: [r.x, r.y + 1, -r.d - 0.4], scale: [0.3, 0.3, 0.3] }, ev.magnet ? 0.16 : 0.08, { ease: "in", then: () => give(st, "Coin", a) }); }
    if (game.time - st.lastCoin > 0.05) { st.lastCoin = game.time; game.sound("coin", 0.3); }
    game.burst([at[0], at[1], at[2] - 0.6], { color: "#FFD23C", color2: "#FFFFFF", count: 5, speed: 2, life: 0.3, shape: "star" });
    return;
  }
  if (ev.e === "jump") { game.sound("jump", 0.4); game.vibrate(8); return; }
  if (ev.e === "land") { game.burst([r.x, ev.y + 0.1, -r.d], { color: "#D9CBB0", color2: "#FFFFFF", count: 8, speed: 1.6, life: 0.35 }); return; }
  if (ev.e === "roll") { game.sound("whoosh", 0.35); game.vibrate(8); return; }
  if (ev.e === "lane") { game.sound("whoosh", 0.18); return; }
  if (ev.e === "bump") {
    game.sound("hit", 0.6); game.shake(0.18, 0.2); game.vibrate(35);
    game.popText("Bump!", [r.x + ev.side * 0.8, r.y + 2.2, -r.d], { color: "#FFFFFF", size: 0.6, life: 0.5 });
    return;
  }
  if (ev.e === "power") {
    const L = st.powLive.get(ev.id);
    if (L) { st.powLive.delete(ev.id); const a = L.a, n = L.name; game.tween(a, { position: [r.x, r.y + 1.4, -r.d], scale: [0.1, 0.1, 0.1] }, 0.15, { ease: "in", then: () => give(st, n, a) }); }
    const words = { magnet: ["MAGNET!", "#FF5A4F"], jet: ["JETPACK!", "#FF9A1F"], board: ["HOVERBOARD!", "#3DE0FF"], x2: ["2× SCORE!", "#B57BFF"] }[ev.kind];
    game.popText(words[0], [r.x, r.y + 3, -r.d - 3], { color: words[1], size: 1.1, life: 1 });
    game.sound("combo", 0.7); game.vibrate(25);
    game.postPulse({ bloom: 0.8, saturation: 0.2 }, 0.6);
    game.burst(at, { color: words[1], color2: "#FFFFFF", count: 30, speed: 4, shape: "star" });
    if (ev.kind === "jet") { game.flash("#FFE2B0", 0.2); game.shake(0.12, 0.4); st.coinNext = r.cptr; }
    return;
  }
  if (ev.e === "jetEnd") { game.sound("whoosh", 0.6); game.popText("Landing…", [r.x, r.y + 2, -r.d - 3], { color: "#FFFFFF", size: 0.6, life: 0.7 }); return; }
  if (ev.e === "boardBreak") {
    game.sound("smash", 0.8); game.flash("#BFF6FF", 0.2); game.shake(0.3, 0.3); game.vibrate(80);
    game.burst(at, { color: "#3DE0FF", color2: "#FFFFFF", count: 40, speed: 5, shape: "square" });
    game.popText("Board saved you!", [r.x, r.y + 3, -r.d - 2], { color: "#3DE0FF", size: 0.8, life: 1.1 });
    return;
  }
  if (ev.e === "mult") {
    game.popText("×" + ev.mult, [r.x, r.y + 3.4, -r.d - 4], { color: "#FFD23C", size: 1.4, life: 1 });
    game.sound("point", 0.7); game.postPulse({ bloom: 0.6 }, 0.5);
    return;
  }
  if (ev.e === "faster") { game.popText("FASTER!", [r.x, r.y + 4.2, -r.d - 6], { color: "#FFFFFF", size: 0.9, life: 0.8 }); game.postPulse({ fringing: 0.6, vignette: 0.2 }, 0.6); return; }
  if (ev.e === "crash") {
    game.sound("smash", 1); game.shake(0.55, 0.5); game.flash("#FF3B30", 0.25); game.vibrate(160);
    game.burst(at, { color: "#FFD23C", color2: "#FFFFFF", count: 40, speed: 6, shape: "star" });
    game.popText(ev.kind === "low" ? "Tripped!" : ev.kind === "high" ? "Bonk!" : "Crash!", [r.x, r.y + 3, -r.d - 1], { color: "#FF5A4F", size: 1.2, life: 1.2 });
    game.slowMotion(0.35, 0.8);
    return;
  }
}

// ---- the feed's preview (Swipe & Play): a runner that looks a second ahead ----
const feedMode = (game) => (game.feed ? game.feed.mode : null);
const BOT_ACTS = [null, { left: true }, { right: true }, { jump: true }, { roll: true }];
/** The first move of the line that survives the next second with the fewest moves (staying near the middle), or null. */
function botPlan(st) {
  let layer = [{ s: cloneRun(st), first: null, moves: 0 }];
  for (let depth = 0; depth < 6; depth++) {
    const next = new Map();
    for (const node of layer) {
      for (let k = 0; k < BOT_ACTS.length; k++) {
        const inp = BOT_ACTS[k], n = node.s;
        if ((k === 3 && !n.grounded) || (k === 4 && n.roll > 0.2) || (k === 1 && n.lane === 0) || (k === 2 && n.lane === 2)) continue;
        const s = cloneRun(n);
        for (let i = 0; i < 10 && !s.over; i++) stepRun(s, i === 0 ? inp : null);
        if (s.over) continue;
        const moves = node.moves + (k ? 1 : 0);
        const key = s.lane + "|" + Math.round(s.x * 2) + "|" + Math.round(s.y * 2) + "|" + (s.grounded ? 1 : 0) + "|" + (s.roll > 0 ? 1 : 0) + "|" + Math.round(s.vy / 4);
        const had = next.get(key);
        if (!had || moves < had.moves) next.set(key, { s, first: depth === 0 ? inp : node.first, moves });
      }
    }
    layer = [...next.values()];
    if (!layer.length) return null;
  }
  layer.sort((a, b) => a.moves - b.moves || Math.abs(a.s.lane - 1) - Math.abs(b.s.lane - 1));
  return layer[0].first;
}

function endRun(st, game) {
  st.ended = true;
  const r = st.run, score = Math.floor(r.score);
  const best = Math.max(Number(game.get("best") || 0), score);
  const isBest = score > Number(game.get("best") || 0) && score > 0;
  game.set("score", score); game.set("best", best); game.set("newBest", isBest);
  game.set("bank", Number(game.get("bank") || 0) + r.coins);
  const medal = score >= ${MEDALS.gold} ? 3 : score >= ${MEDALS.silver} ? 2 : score >= ${MEDALS.bronze} ? 1 : 0;
  game.set("medal", ["No medal yet", "Bronze", "Silver", "Gold"][medal]);
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][medal]);
  game.set("resultTitle", isBest ? "New best!" : ["Caught out!", "Nice run!", "Great run!", "Rail legend!"][medal]);
  game.set("resultLine", Math.floor(r.d) + " m · ● " + r.coins + " coins · ×" + r.mult);
  game.set("saveTick", Number(game.get("saveTick") || 0) + 1);
  if (isBest) game.wait(0.5, () => { game.sound("cheer", 0.7); game.burst([r.x, r.y + 3, -r.d - 3], { color: "#FFD23C", color2: "#FF5A4F", count: 50, speed: 6, shape: "star" }); });
  game.wait(1.3, () => { game.sound("over", 0.6); game.showScreen("Results"); });
}

behaviour("Rail run", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.run = newRun(Number(st.seed) || Math.floor(game.random(1, 2e9)));
    st.pool = {}; st.live = []; st.movLive = []; st.coinLive = new Map(); st.powLive = new Map();
    st.visNext = 0; st.movNext = 0; st.coinNext = 0; st.powNext = 0;
    st.acc = 0; st.input = null; st.ended = false; st.clip = ""; st.lastCoin = -1; st.shownScore = -1; st.beatT = 0; st.beatN = 0;
    st.hero = game.find("Hero"); st.boardA = game.find("Board"); st.jetA = game.find("Jetpack"); st.aura = game.find("Magnet aura");
    st.shadow = game.find("Shadow"); st.cam = game.camera; st.camX = 0; st.camY = 5.4;
    st.ground = game.find("Ground"); st.ballast = game.find("Ballast"); st.walks = [game.find("Pavement left"), game.find("Pavement right")];
    st.tracks = []; for (let i = 0; i < 3 * TRACK_N; i++) st.tracks.push(game.spawn("Track", [0, -60, 0]));
    st.houses = [];
    for (let s = 0; s < 2; s++) for (let k = 0; k < HOUSE_N; k++) { const a = game.spawn(HOUSES[(k * 3 + s) % HOUSES.length], [0, -60, 0]); if (a) a.setRotation(0, s ? -90 : 90, 0); st.houses.push(a); }
    st.lamps = []; for (let s = 0; s < 2; s++) for (let k = 0; k < LAMP_N; k++) { const a = game.spawn("Lamp", [0, -60, 0]); if (a) a.setRotation(0, s ? 180 : 0, 0); st.lamps.push(a); }
    game.set("score", 0); game.set("coins", 0); game.set("mult", 1); game.set("distance", 0); game.set("newBest", false);
    game.set("powerOn", false); game.set("powerName", ""); game.set("powerPct", 0); game.set("hasBoard", false); game.set("double", false);
    // In a game feed the vertical swipe is the feed's (next game): a tap high jumps, a tap low rolls.
    if (feedMode(game) === "play") { game.set("tips", true); game.wait(1.6, () => game.set("tips", false)); }
    else if (!feedMode(game)) game.popText("Swipe to dodge!", [0, 4.2, -9], { color: "#FFFFFF", size: 0.9, life: 1.3 });
    st.botN = 0; st.downY = null;
    game.wait(1.2, () => { game.popText("GO!", [0, 4, -12], { color: "#FFD23C", size: 1.6, life: 0.7 }); game.sound("whistle", 0.5); });
    syncScenery(st); syncWorld(st, game); place(st, me, game, 1);
  },
  update(me, game, dt) {
    const st = this, r = st.run;
    st.acc += Math.min(dt, 0.1);
    const demo = feedMode(game) === "preview";
    while (st.acc >= DT && !r.over) {
      st.acc -= DT;
      // The feed's preview plays itself: a plan every 10 steps (1/6 s), once the countdown is over.
      if (demo && r.t >= 0 && st.botN++ % 10 === 0) st.input = botPlan(r);
      stepRun(r, st.input);
      st.input = null;
      for (const ev of r.events) react(st, me, game, ev);
      r.events.length = 0;
    }
    syncScenery(st); syncWorld(st, game);
    place(st, me, game, dt);
    hudVars(st, game);
    // A bass line on the beat while you run; a higher voice joins on 2× score and the jetpack.
    if (!r.over && r.t > 0) {
      st.beatT += dt;
      if (st.beatT >= BEAT) {
        st.beatT -= BEAT;
        const n = BASS[st.beatN++ % BASS.length];
        game.note(n, BEAT * 0.9, { wave: "triangle", volume: 0.14 });
        if ((r.x2 > 0 || r.jet > 0) && st.beatN % 2 === 0) game.note(n.replace(/\\d/, (k) => String(Number(k) + 2)), BEAT * 0.45, { wave: "square", volume: 0.05 });
      }
    }
    if (r.over && !st.ended) endRun(st, game);
  },
  on: {
    swipe(me, game, swipe) {
      if (this.run.over || feedMode(game) === "preview") return;
      const i = this.input || (this.input = {});
      if (Math.abs(swipe.dirX) > Math.abs(swipe.dirY)) { if (swipe.dirX < 0) i.left = true; else i.right = true; }
      else if (swipe.dirY < 0) i.jump = true;
      else i.roll = true;
    },
    pointerDown(me, game, p) { this.downY = p && typeof p.y === "number" ? p.y : null; },
    tapAnywhere(me, game) {
      // In a game feed only (vertical swipes are the feed's): a tap in the top half jumps, in the bottom half rolls.
      if (feedMode(game) !== "play" || this.run.over || this.downY === null) return;
      const i = this.input || (this.input = {});
      if (this.downY < game.screen.height * 0.5) i.jump = true; else i.roll = true;
    },
    keyDown(me, game, key) {
      if (this.run.over || feedMode(game) === "preview") return;
      const i = this.input || (this.input = {});
      if (key === "ArrowLeft" || key === "a" || key === "A") i.left = true;
      else if (key === "ArrowRight" || key === "d" || key === "D") i.right = true;
      else if (key === "ArrowUp" || key === "w" || key === "W" || key === " ") i.jump = true;
      else if (key === "ArrowDown" || key === "s" || key === "S") i.roll = true;
    },
  },
});
`;

export const MENU_STAGE_SOURCE = `// Menu stage: the runner waits on the tracks, waves now and then, and a train rumbles past behind.
behaviour("Menu stage", {
  settings: {},
  start(me, game) {
    this.hero = game.find("Menu hero"); this.train = game.find("Menu train"); this.t = 0; this.k = 0; this.tz = -90;
    if (this.hero && this.hero.play) this.hero.play("idle", { loop: true });
  },
  update(me, game, dt) {
    this.t += dt;
    if (this.t > 4) {
      this.t = 0; this.k++;
      if (this.hero && this.hero.play) this.hero.play(this.k % 2 ? "wave" : "idle", { loop: this.k % 2 === 0 });
    }
    // The express runs past on the far track, again and again.
    this.tz += 22 * dt;
    if (this.tz > 40) { this.tz = -110; }
    if (this.train) this.train.setPosition(-2.7, 0, this.tz);
    if (this.tz > -12 && !this.passed) { this.passed = true; game.sound("whoosh", 0.5); game.shake(0.06, 0.4); }
    if (this.tz < -20) this.passed = false;
  },
});
`;

// ---------- the project ----------

interface Mat { emissive?: string; gloss?: number; unlit?: boolean; shadows?: boolean; batch?: boolean; opacity?: number; metalness?: number }
function prim(name: string, shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule', pos: Vec3, scale: Vec3, color: string, o: Mat = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: {
      color, gloss: o.gloss ?? 0.35, ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}),
      ...(o.opacity !== undefined ? { opacity: o.opacity } : {}), ...(o.metalness !== undefined ? { metalness: o.metalness } : {}),
    },
    castShadows: o.shadows ?? false, receiveShadows: true, ...(o.batch ? { batch: true } : {}),
  };
  b.physics = defaultPhysics('none', 'box');
  return b;
}
const child = (o: SceneObject, parent: SceneObject, rot?: Vec3): SceneObject => { o.parent = parent.id; if (rot) o.rotation = rot; return o; };
function hidden(o: SceneObject, about: string): SceneObject { o.visible = false; o.position = [0, -60, 0]; o.about = `Template: ${about}`; o.ignoreTaps = true; return o; }
function group(name: string, pos: Vec3 = [0, 0, 0]): SceneObject { const g = newObject('group', name, pos); g.physics = defaultPhysics('none', 'box'); return g; }

/** A library model standing on its floor point, scaled to a height (origin bottom centre, front +Z). */
function model(name: string, asset: Asset, pos: Vec3, scale: number, yaw = 0, tint?: string): SceneObject {
  const o = newObject('model', name, pos);
  o.scale = [scale, scale, scale];
  o.rotation = [0, yaw, 0];
  o.render = { asset: asset.id, material: tint ? { color: tint } : {}, castShadows: true, receiveShadows: true };
  o.physics = defaultPhysics('none', 'box');
  return o;
}

/** A parked wagon (flat roof you can run on): body, roof, a colour band, windows, a door at the front, wheels. */
function wagon(name: string, body: string, band: string): SceneObject[] {
  const g = hidden(group(name), `a parked ${name.toLowerCase()} (7 m, roof at 3.45 m), spawned along the tracks.`);
  const b = { batch: true };
  const out = [g,
    child(prim(`${name} chassis`, 'box', [0, 0.45, 0], [2.1, 0.5, 6.5], '#2B2E36', b), g),
    child(prim(`${name} body`, 'box', [0, 1.95, 0], [2.42, 2.8, 6.6], body, { ...b, gloss: 0.55, shadows: true }), g),
    child(prim(`${name} roof`, 'box', [0, 3.39, 0], [2.5, 0.12, 6.7], '#D8DDE6', { ...b, gloss: 0.5 }), g),
    child(prim(`${name} band`, 'box', [0, 1.35, 0], [2.46, 0.3, 6.62], band, b), g),
    child(prim(`${name} windows`, 'box', [0, 2.45, 0], [2.46, 0.7, 5.6], '#2A3B52', { ...b, gloss: 0.9 }), g),
    child(prim(`${name} door`, 'box', [0, 1.9, 3.31], [1.1, 2.1, 0.05], band, b), g),
    child(prim(`${name} door window`, 'box', [0, 2.45, 3.34], [0.7, 0.6, 0.03], '#9FD3FF', { ...b, emissive: '#2A5A80' }), g),
  ];
  for (const z of [-2.2, 2.2]) for (const x of [-0.95, 0.95]) out.push(child(prim(`${name} wheel ${x}${z}`, 'cylinder', [x, 0.36, z], [0.62, 0.2, 0.62], '#15171C', b), g, [0, 0, 90]));
  return out;
}

const DAY_POST: PostSettings = { enabled: true, bloom: 0.3, bloomThreshold: 0.78, vignette: 0.3, saturation: 1.14, contrast: 1.05, brightness: 1.0, fringing: 0, sharpen: 0.15 };
const SKY = { sky: '#62BDF4', horizon: '#D6F0FF', ambient: '#C5D6E6', sun: '#FFF2D6', sunIntensity: 2.3, shadows: true, fog: true, fogColor: '#C8E7FA', fogStart: 45, fogEnd: 150, exposure: 1.0, toneMapping: 'aces' as const };

function yardScene(name: string): Scene {
  const s = newScene(name, '3d');
  s.post = { ...DAY_POST };
  s.look = 'sunny';
  s.lookOverrides = { ...SKY };
  s.floorY = null;
  s.gravity = 0;
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF2D6', intensity: 2.2, shadows: true };
  sun.rotation = [-52, 35, 0];
  return s;
}

const MODEL_IDS = {
  hero: 'hero-rigged', train: 'veh-train-3d', track: 'city-rail-track-3d', low: 'city-barrier-3d', high: 'city-barrier-high-3d',
  red: 'city-building-red-3d', blue: 'city-building-blue-3d', yellow: 'city-building-yellow-3d', green: 'city-building-green-3d', lamp: 'city-lamp-post-3d', bench: 'city-bench-3d',
} as const;

export function railRushProject(): Project {
  const p = newProject('Rail Rush', '3d');
  p.example = 'railrush';
  p.settings.ui = { theme: 'arcade', primary: '#FF5A4F', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(20,28,48,0.9)' };
  const assets: Asset[] = [];
  const art = {} as Record<keyof typeof MODEL_IDS, Asset>;
  for (const [k, id] of Object.entries(MODEL_IDS) as Array<[keyof typeof MODEL_IDS, string]>) {
    const m = PACK_MODELS.find((x) => x.id === id);
    if (!m) throw new Error(`no library model ${id}`);
    const { asset, added } = packModelAsset(assets, m);
    if (added) assets.push(asset);
    art[k] = asset;
  }
  p.assets = assets;
  p.variables = [
    newVariable('best', 0, true), newVariable('bank', 0, true), newVariable('saveTick', 0),
    newVariable('score', 0), newVariable('coins', 0), newVariable('mult', 1), newVariable('distance', 0),
    newVariable('powerOn', false), newVariable('powerName', ''), newVariable('powerPct', 0), newVariable('hasBoard', false), newVariable('double', false),
    newVariable('newBest', false), newVariable('tips', false), newVariable('medal', ''), newVariable('resultStars', ''), newVariable('resultTitle', ''), newVariable('resultLine', ''),
  ];

  const play = newScript('Rail run', 'developer', RAIL_PLAY_SOURCE);
  play.steps = [
    'Generate the yard ahead in 40 m blocks from a seed: barriers, parked wagons (some with ramps), express trains, coins and power-ups, always leaving a way through.',
    'The runner speeds up with the distance. Swipe left / right to change tracks (into a wagon\'s side bounces you back), up to jump, down to roll (also a quick drop from the air).',
    'Jump low barriers, roll under overhead ones, run up ramps onto wagon roofs, keep off the track of an oncoming express.',
    'Coins add 5 × the multiplier; the multiplier grows every 300 m. Power-ups: magnet, jetpack (fly along a coin trail), hoverboard (takes one crash), 2× score.',
    'A crash ends the run: best score and the coin bank are saved, then the results show.',
  ];
  play.settings = [{ key: 'seed', label: 'Yard seed (0 = a new yard every run)', value: 0, min: 0, max: 999999, step: 1 }];
  const menuScript = newScript('Menu stage', 'developer', MENU_STAGE_SOURCE);
  menuScript.steps = ['The runner idles and waves on the tracks.', 'A train rumbles past on the far track every few seconds.'];
  p.scripts = [play, menuScript];

  // ---- screens ----
  const hud = newScreen('Run HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'left', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '×{mult}', anchor: 'top', align: 'center', size: 'big', color: '#FFD23C' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '● {coins}', anchor: 'top', align: 'left', size: 'normal', color: '#FFD23C' }),
    el({ type: 'text', text: '2× SCORE', anchor: 'top', align: 'center', size: 'small', color: '#C9A2FF', showWhen: { name: 'double', op: 'eq', value: true } }),
    el({ type: 'text', text: '🛹 Board', anchor: 'top', align: 'right', size: 'small', color: '#3DE0FF', showWhen: { name: 'hasBoard', op: 'eq', value: true } }),
    el({ type: 'text', text: '{powerName}', anchor: 'bottom', align: 'center', size: 'small', color: '#FFFFFF', showWhen: { name: 'powerOn', op: 'eq', value: true } }),
    el({ type: 'bar', bind: 'powerPct', max: 100, anchor: 'bottom', align: 'center', color: '#FF9A1F', showWhen: { name: 'powerOn', op: 'eq', value: true } }),
    el({ type: 'text', text: '{distance} m', anchor: 'bottom', align: 'right', size: 'small', color: '#E6EEF7' }),
    // The feed's two start lines (a play in a feed shows them for a moment).
    el({ type: 'text', text: 'Swipe ← → to switch', anchor: 'bottom', align: 'center', color: '#FFFFFF', showWhen: { name: 'tips', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Tap high: jump · low: roll', anchor: 'bottom', align: 'center', color: '#FFD23C', showWhen: { name: 'tips', op: 'eq', value: true } }),
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = 'rgba(14,22,40,0.86)';
  pause.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{score} points · {distance} m', anchor: 'center', color: '#D2DCE8' }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const results = newScreen('Results', 'overlay');
  results.pausesGame = false;
  results.background = 'rgba(14,22,40,0.86)';
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: '#FFD23C' }),
    el({ type: 'text', text: '{medal}', anchor: 'center', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: '{score}', anchor: 'center', size: 'huge', color: '#FFD23C' }),
    el({ type: 'text', text: 'Best {best}', anchor: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultLine}', anchor: 'center', size: 'small', color: '#D2DCE8' }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Run again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const menuHud = newScreen('Menu screen', 'hud');
  menuHud.elements = [
    el({ type: 'text', text: 'RAIL RUSH', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Dash the rail yard. Dodge the trains.', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: '← → swipe to switch tracks · ↑ jump · ↓ roll', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Ramps lead up onto the wagons · grab magnets, jetpacks and boards', anchor: 'bottom', size: 'small', color: '#E6EEF7' }),
    el({ type: 'button', text: 'Run!', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Run' })] }),
    el({ type: 'text', text: 'Best {best} · ● {bank} coins', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, menuHud];

  // ---- the run ----
  const run = yardScene('Run');
  run.about = 'The endless rail yard. The Rail run script on the Runner builds the stretch ahead from hidden templates and recycles what is behind.';
  const cam = run.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 5.4, 7.4];
  cam.rotation = [-17, 0, 0];
  cam.camera = { fov: 76, ortho: false, orthoHeight: 8, near: 0.1, far: 220, main: true, clearColor: '#9FD8F7' };
  cam.about = 'The chase camera: the Rail run script keeps it behind and above the runner.';

  const runner = group('Runner', [0, 0, 0]);
  runner.about = 'The runner: the Rail run script moves this group; the hero, board, jetpack, magnet aura sit under it.';
  runner.tags = ['player'];
  runner.behaviours = [newBehaviour('script', play.id, play.name, { seed: 0 })];
  const hero = child(model('Hero', art.hero, [0, 0, 0], 1.15, 180), runner);
  hero.about = 'The library\'s rigged hero, 1.5 m tall, facing down the tracks; the script plays run, jump, roll, hover and ride clips.';
  const board = group('Board', [0, 0, 0]); board.parent = runner.id; board.visible = false;
  const boardParts = [
    child(prim('Board deck', 'box', [0, 0.1, 0], [0.75, 0.08, 1.5], '#3DE0FF', { emissive: '#0A7A99', gloss: 0.9 }), board),
    child(prim('Board stripe', 'box', [0, 0.15, 0], [0.2, 0.02, 1.3], '#FFFFFF', { unlit: true }), board),
    child(prim('Board glow', 'cylinder', [0, 0.03, 0], [1.1, 0.02, 1.7], '#7FF3FF', { unlit: true, opacity: 0.45 }), board),
  ];
  const jet = group('Jetpack', [0, 0, 0]); jet.parent = runner.id; jet.visible = false;
  const jetParts = [
    child(prim('Jetpack tank left', 'cylinder', [-0.17, 1.05, 0.25], [0.24, 0.6, 0.24], '#E5383B', { gloss: 0.8 }), jet),
    child(prim('Jetpack tank right', 'cylinder', [0.17, 1.05, 0.25], [0.24, 0.6, 0.24], '#E5383B', { gloss: 0.8 }), jet),
    child(prim('Jetpack flame left', 'cone', [-0.17, 0.55, 0.25], [0.2, 0.45, 0.2], '#FFB020', { emissive: '#FF7A00', unlit: true }), jet, [180, 0, 0]),
    child(prim('Jetpack flame right', 'cone', [0.17, 0.55, 0.25], [0.2, 0.45, 0.2], '#FFB020', { emissive: '#FF7A00', unlit: true }), jet, [180, 0, 0]),
  ];
  const aura = child(prim('Magnet aura', 'torus', [0, 0.8, 0], [1.6, 0.4, 1.6], '#FF5A4F', { emissive: '#FF2D2D', unlit: true, opacity: 0.5 }), runner);
  aura.visible = false;
  const shadow = prim('Shadow', 'cylinder', [0, 0.04, 0], [0.9, 0.02, 0.9], '#1A1D24', { unlit: true, opacity: 0.35 });
  shadow.about = 'The runner\'s shadow on whatever is below (ground or a roof).';

  const ground = prim('Ground', 'box', [0, -0.5, -110], [70, 0.5, 300], '#B9B2A2', { gloss: 0.1 });
  ground.about = 'The ground of the yard; the script keeps it under the runner.';
  const ballast = prim('Ballast', 'box', [0, -0.3, -110], [8.8, 0.12, 300], '#8E8678', { gloss: 0.05 });
  const walkL = prim('Pavement left', 'box', [-5.6, -0.2, -110], [2.6, 0.3, 300], '#D9D4CA', { gloss: 0.15 });
  const walkR = prim('Pavement right', 'box', [5.6, -0.2, -110], [2.6, 0.3, 300], '#D9D4CA', { gloss: 0.15 });

  const templates: SceneObject[] = [
    hidden(model('Track', art.track, [0, 0, 0], 1), 'a 6 m piece of track (the script lays three lines of them ahead).'),
    hidden(model('House red', art.red, [0, 0, 0], 1), 'a town house beside the yard.'),
    hidden(model('House blue', art.blue, [0, 0, 0], 1), 'a town house beside the yard.'),
    hidden(model('House yellow', art.yellow, [0, 0, 0], 1), 'a town house beside the yard.'),
    hidden(model('House green', art.green, [0, 0, 0], 1), 'a town house beside the yard.'),
    hidden(model('Lamp', art.lamp, [0, 0, 0], 1), 'a street lamp on the pavement.'),
    hidden(model('Low barrier', art.low, [0, 0, 0], 1), 'a low barrier across one track (1 m): jump it.'),
    hidden(model('High barrier', art.high, [0, 0, 0], 0.8), 'an overhead barrier (bar at about 1.4 m): roll under it.'),
    ...wagon('Wagon teal', '#1FA39A', '#FFD23C'), ...wagon('Wagon orange', '#FF7A1A', '#FFFFFF'), ...wagon('Wagon cream', '#F1E6C8', '#E5383B'),
  ];
  // Ramp: a plank from the ground up to a wagon roof (8 m long, 3.45 m high), on two trestles.
  const ramp = hidden(group('Ramp'), 'a ramp up to a wagon roof; run up it and along the roof.');
  const rise = RAIL.trainTop, run8 = RAIL.rampLen, ang = (Math.atan2(rise, run8) * 180) / Math.PI, slope = Math.hypot(rise, run8);
  templates.push(ramp,
    child(prim('Ramp plank', 'box', [0, rise / 2 - 0.08, -run8 / 2], [2.3, 0.16, slope], '#C98D55', { gloss: 0.2, shadows: true, batch: true }), ramp, [ang, 0, 0]),
    child(prim('Ramp stripe left', 'box', [-0.95, rise / 2 + 0.01, -run8 / 2], [0.18, 0.04, slope], '#FFD23C', { batch: true, emissive: '#6E5200' }), ramp, [ang, 0, 0]),
    child(prim('Ramp stripe right', 'box', [0.95, rise / 2 + 0.01, -run8 / 2], [0.18, 0.04, slope], '#FFD23C', { batch: true, emissive: '#6E5200' }), ramp, [ang, 0, 0]),
    // Trestles under the plank: each reaches just up to its underside.
    ...[0.4, 0.8].map((k, i) => { const h = rise * k - 0.14; return child(prim(`Ramp trestle ${i + 1}`, 'box', [0, h / 2, -run8 * k], [2.0, h, 0.2], '#7A5535', { batch: true }), ramp); }),
  );
  // Express train: the library locomotive (its nose towards you) with its headlight, and a wagon behind.
  const express = hidden(group('Express'), 'an express locomotive coming down a track towards you.');
  templates.push(express,
    child(model('Express engine', art.train, [0, 0, 0], RAIL.locoLen / 6.2328), express),
    child(prim('Express headlight', 'sphere', [0, 2.2, 3.25], [0.5, 0.5, 0.2], '#FFF6C8', { emissive: '#FFE27A', unlit: true }), express),
    child(prim('Express beam', 'cone', [0, 0.05, 6.5], [2.2, 0.02, 6], '#FFF3B0', { unlit: true, opacity: 0.25 }), express),
  );
  const expressWagon = wagon('Express wagon', '#C9302C', '#FFFFFF');
  expressWagon[0].about = 'Template: the wagon behind an express locomotive.';
  templates.push(...expressWagon);
  // Coins and power-ups (they spin).
  const spin = (speed: number) => newBehaviour('builtin', 'spin', 'Spin', { speed, axis: 'y' });
  const coin = hidden(group('Coin'), 'a coin (+5 × multiplier).');
  coin.behaviours = [spin(240)];
  templates.push(coin,
    child(prim('Coin disc', 'cylinder', [0, 0, 0], [0.62, 0.1, 0.62], '#FFC21A', { emissive: '#A86A00', gloss: 0.9, metalness: 0.4, batch: true }), coin, [90, 0, 0]),
    child(prim('Coin face', 'cylinder', [0, 0, 0], [0.4, 0.12, 0.4], '#FFE27A', { emissive: '#C28A00', batch: true }), coin, [90, 0, 0]),
  );
  const pickup = (name: string, about: string, color: string, parts: (g: SceneObject) => SceneObject[]): SceneObject[] => {
    const g = hidden(group(name), about);
    g.behaviours = [spin(120)];
    return [g, child(prim(`${name} halo`, 'sphere', [0, 0.1, 0], [1.3, 1.3, 1.3], color, { unlit: true, opacity: 0.22 }), g), ...parts(g)];
  };
  templates.push(
    ...pickup('Magnet pickup', 'a magnet power-up: pulls coins in for 9 s.', '#FF5A4F', (g) => [
      child(prim('Magnet left', 'box', [-0.25, 0.05, 0], [0.18, 0.6, 0.18], '#E5383B', { gloss: 0.8 }), g),
      child(prim('Magnet right', 'box', [0.25, 0.05, 0], [0.18, 0.6, 0.18], '#E5383B', { gloss: 0.8 }), g),
      child(prim('Magnet bottom', 'box', [0, -0.22, 0], [0.68, 0.18, 0.18], '#E5383B', { gloss: 0.8 }), g),
      child(prim('Magnet tip left', 'box', [-0.25, 0.4, 0], [0.19, 0.14, 0.19], '#E8ECF2', { gloss: 0.9 }), g),
      child(prim('Magnet tip right', 'box', [0.25, 0.4, 0], [0.19, 0.14, 0.19], '#E8ECF2', { gloss: 0.9 }), g),
    ]),
    ...pickup('Jetpack pickup', 'a jetpack power-up: fly over the yard for 7 s.', '#FF9A1F', (g) => [
      child(prim('Jetpack pickup tank 1', 'cylinder', [-0.16, 0.05, 0], [0.26, 0.6, 0.26], '#FF9A1F', { gloss: 0.8 }), g),
      child(prim('Jetpack pickup tank 2', 'cylinder', [0.16, 0.05, 0], [0.26, 0.6, 0.26], '#FF9A1F', { gloss: 0.8 }), g),
      child(prim('Jetpack pickup flame', 'cone', [0, -0.42, 0], [0.3, 0.3, 0.3], '#FFE27A', { emissive: '#FF7A00', unlit: true }), g, [180, 0, 0]),
    ]),
    ...pickup('Board pickup', 'a hoverboard: takes one crash for you.', '#3DE0FF', (g) => [
      child(prim('Board pickup deck', 'box', [0, 0, 0], [0.5, 0.08, 1.0], '#3DE0FF', { emissive: '#0A7A99', gloss: 0.9 }), g, [0, 0, 25]),
    ]),
    ...pickup('Double pickup', 'a 2× score power-up for 10 s.', '#B57BFF', (g) => [
      child(prim('Double pickup star', 'sphere', [0, 0, 0], [0.55, 0.55, 0.55], '#B57BFF', { emissive: '#5A2A9A', gloss: 0.9 }), g),
      words('Double pickup label', '×2', [0, 0, 0.3], 0.38, '#FFFFFF', g.id),
    ]),
  );
  run.objects.push(ground, ballast, walkL, walkR, shadow, runner, hero, board, ...boardParts, jet, ...jetParts, aura, ...templates);
  run.hud = [hud.id];
  run.rules = [
    rule('Save best and coins', 'progress', [when('varChanged', { name: 'saveTick' })], [act('save')], 'When a run ends, the best score and the coin bank are saved on the device.'),
  ];

  // ---- the menu: the runner on the tracks, houses behind, a train passing ----
  const menu = yardScene('Menu');
  menu.about = 'The title: the runner waits on the middle track while a train goes by.';
  menu.post = { ...DAY_POST, bloom: 0.4, vignette: 0.38 };
  menu.lookOverrides = { ...SKY, sky: '#FF9F6B', horizon: '#FFE0B0', fogColor: '#FFCFA0', fogStart: 25, fogEnd: 110, sun: '#FFD8B0' };
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [1.5, 1.9, 5.2];
  mcam.rotation = [-6, 14, 0];
  mcam.camera = { fov: 60, ortho: false, orthoHeight: 8, near: 0.1, far: 200, main: true, clearColor: '#FFB27A' };
  const stage = group('Menu stage', [0, 0, 0]);
  stage.about = 'Runs the Menu stage script.';
  stage.behaviours = [newBehaviour('script', menuScript.id, menuScript.name, {})];
  const mHero = model('Menu hero', art.hero, [0, 0, 0], 1.15, 0);
  const mGround = prim('Menu ground', 'box', [0, -0.5, -40], [60, 0.5, 120], '#B9B2A2', { gloss: 0.1 });
  const mBallast = prim('Menu ballast', 'box', [0, -0.3, -40], [8.8, 0.12, 120], '#8E8678');
  const mTracks: SceneObject[] = [];
  for (let l = 0; l < 3; l++) for (let k = 0; k < 14; k++) mTracks.push(model(`Menu track ${l + 1}-${k + 1}`, art.track, [(l - 1) * RAIL.laneW, -0.25, 4 - k * 6], 1));
  const mHouses: SceneObject[] = [];
  const houseArt = [art.red, art.blue, art.yellow, art.green];
  for (let s = 0; s < 2; s++) for (let k = 0; k < 12; k++) mHouses.push(model(`Menu house ${s + 1}-${k + 1}`, houseArt[(k * 3 + s) % 4], [s ? 9.3 : -9.3, -0.1, 2 - k * 4.6], 1, s ? -90 : 90));
  const mLamps = [0, 1, 2].map((k) => model(`Menu lamp ${k + 1}`, art.lamp, [5.5, -0.05, -2 - k * 16], 1, 180));
  const mBench = model('Menu bench', art.bench, [4.4, -0.05, -0.5], 1, -90);
  const mWagon = wagon('Menu wagon', '#1FA39A', '#FFD23C');
  mWagon[0].visible = true; mWagon[0].position = [2.7, 0, -6]; mWagon[0].about = 'A parked wagon beside the runner.';
  const mTrain = group('Menu train', [-2.7, 0, -90]);
  mTrain.about = 'A train the Menu stage script runs past on the far track.';
  const mEngine = child(model('Menu train engine', art.train, [0, 0, 0], RAIL.locoLen / 6.2328), mTrain);
  const mLight = child(prim('Menu train light', 'sphere', [0, 2.2, 3.25], [0.5, 0.5, 0.2], '#FFF6C8', { emissive: '#FFE27A', unlit: true }), mTrain);
  const mCoins = [0, 1, 2, 3, 4].map((k) => {
    const c = group(`Menu coin ${k + 1}`, [0, 1.0, -3 - k * 2.2]);
    c.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 200, axis: 'y' })];
    return [c, child(prim(`Menu coin ${k + 1} disc`, 'cylinder', [0, 0, 0], [0.62, 0.1, 0.62], '#FFC21A', { emissive: '#A86A00', gloss: 0.9 }), c, [90, 0, 0])];
  }).flat();
  menu.objects.push(mGround, mBallast, ...mTracks, ...mHouses, ...mLamps, mBench, ...mWagon, mTrain, mEngine, mLight, mHero, ...mCoins, stage);
  menu.hud = [menuHud.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, run];
  p.start = menu.id;
  return p;
}
