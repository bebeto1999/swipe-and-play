/**
 * Kart Clash: a kart battle arena in 3D. Your kart drives itself; drag left or right anywhere to
 * steer (a floating stick, sideways only). Drive through the spinning item boxes for a random
 * weapon: a homing rocket, a mine dropped behind you, a bubble shield or a boost (ram someone while
 * boosting). Tap USE to use it. Every hit on another kart is a point; after three minutes the most
 * hits wins. Ramps launch you over mines, boost pads speed you up, bot karts hunt each other and you.
 * Three arenas with sharper bots; stars and best hits are saved.
 *
 * Built the studio way: karts, item boxes, tyre walls, boost pads and barrels are library models;
 * ramps, the floor and the rockets and mines are shapes; rockets and mines are pooled hidden
 * templates; the battle is a plain simulation (KART_CORE) that the tests play with a bot.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, modelNaturalHeight, packModelAsset } from '../../library/pack';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, resultsScreen, rule, saveProgressRule, when, type ScreenColors } from '../arcadekit';
import { ACTION_JS, child, group, hidden, prim } from './kit';

// ---------- the battle (no engine calls; the tests play it too) ----------

export const ARENA = { hw: 22 };
export const KART = { r: 0.8, speed: 10, boost: 16, turn: 120, gravity: 20, spin: 1.3, inv: 2.0, boostTime: 3 };
export const ROCKET = { speed: 22, life: 2.6, home: 80, cone: 40 };
export const MATCH_TIME = 180;
export const ITEMS = ['rocket', 'mine', 'shield', 'boost'] as const;
export const KART_NAMES = ['You', 'Blaze', 'Splash', 'Zippy'];

export interface ArenaSpec {
  name: string; seed: number;
  /** Bot skill: how far off they fire (deg), how fast they drive (× your speed), how soon they use items (s), how much they pick on you (0..1). */
  aimTol: number; botSpeed: number; react: number; grudge: number;
  /** How hard bot rockets home in (°/s; yours always home at ROCKET.home). */
  botHome: number;
  /** Blocks: [x, z, half x, half z, look]; looks: tyres (a tyre wall), barrels (a barrel cluster), crates. */
  blocks: Array<[number, number, number, number, 'tyres' | 'barrels' | 'crates']>;
  /** Ramps: [x, z, yaw (rises towards the heading)]; 4 m long, 3 m wide, 1.2 m high. */
  ramps: Array<[number, number, number]>;
  items: Array<[number, number]>;
  pads: Array<[number, number, number]>;
  floor: [string, string];
}
export const RAMP = { len: 4, hw: 1.5, h: 1.2 };
export const ARENAS: ArenaSpec[] = [
  {
    name: 'Sandbox Speedway', seed: 71, aimTol: 30, botSpeed: 0.88, react: 2.6, grudge: 0.2, botHome: 25, floor: ['#E8C27A', '#DDB36A'],
    blocks: [[0, 0, 2.2, 2.2, 'barrels'], [-12, 9, 2.0, 0.55, 'tyres'], [12, -9, 2.0, 0.55, 'tyres'], [9, 12, 0.55, 2.0, 'tyres'], [-9, -12, 0.55, 2.0, 'tyres']],
    ramps: [[0, -12, 0], [0, 12, 180], [-13, 0, 90], [13, 0, -90]],
    items: [[-6, -6], [6, 6], [-6, 6], [6, -6], [-16, -16], [16, 16], [-16, 16], [16, -16]],
    pads: [[-17, 0, 0], [17, 0, 180], [0, -17, 90], [0, 17, -90]],
  },
  {
    name: 'Harbour Smash', seed: 83, aimTol: 20, botSpeed: 0.95, react: 1.6, grudge: 0.4, botHome: 50, floor: ['#8FA6B8', '#7F96A8'],
    blocks: [[-6, 0, 0.55, 3.5, 'tyres'], [6, 0, 0.55, 3.5, 'tyres'], [0, -14, 3, 1, 'crates'], [0, 14, 3, 1, 'crates'], [-15, -15, 1.5, 1.5, 'barrels'], [15, 15, 1.5, 1.5, 'barrels']],
    ramps: [[0, 0, 90], [-14, 6, 0], [14, -6, 180]],
    items: [[0, -7], [0, 7], [-11, 0], [11, 0], [-17, 12], [17, -12], [-8, -17], [8, 17]],
    pads: [[-17, -4, 0], [17, 4, 180], [10, 10, 45], [-10, -10, -135]],
  },
  {
    name: 'Volcano Ring', seed: 97, aimTol: 12, botSpeed: 1.0, react: 1.1, grudge: 0.55, botHome: 70, floor: ['#5A4A4A', '#4A3B3B'],
    blocks: [[0, 0, 3, 3, 'barrels'], [-10, -10, 1.5, 1.5, 'crates'], [10, 10, 1.5, 1.5, 'crates'], [-10, 10, 1.5, 1.5, 'crates'], [10, -10, 1.5, 1.5, 'crates'], [0, -13.5, 3.5, 0.55, 'tyres'], [0, 13.5, 3.5, 0.55, 'tyres']],
    ramps: [[-16, 0, 90], [16, 0, -90], [0, -8, 0], [0, 8, 180]],
    items: [[-5, -5], [5, 5], [-5, 5], [5, -5], [-15, -15], [15, 15], [-15, 15], [15, -15]],
    pads: [[-18, 8, 0], [18, -8, 180], [-6, 16, 90], [6, -16, -90]],
  },
];
export const STARTS: Array<[number, number, number]> = [[0, -18, 0], [18, 0, -90], [0, 18, 180], [-18, 0, 90]];

export const KART_CORE = `// ---- Kart Clash core: karts, ramps, item boxes, rockets, mines, shields, boosts ----
const ARENA = ${JSON.stringify(ARENA)};
const KART = ${JSON.stringify(KART)};
const ROCKET = ${JSON.stringify(ROCKET)};
const MATCH_TIME = ${MATCH_TIME};
const ITEMS = ${JSON.stringify(ITEMS)};
const KART_NAMES = ${JSON.stringify(KART_NAMES)};
const RAMP = ${JSON.stringify(RAMP)};
const ARENAS = ${JSON.stringify(ARENAS.map(({ floor, ...a }) => a))};
const STARTS = ${JSON.stringify(STARTS)};
const DEG = Math.PI / 180;

function fwd(yaw) { return [Math.sin(yaw * DEG), Math.cos(yaw * DEG)]; }
function newBattle(ai) {
  const A = ARENAS[ai];
  const st = { ai, A, rnd: rng(A.seed), t: 0, over: false, won: false, events: [], gone: [], rockets: [], mines: [], nextId: 1,
    boxes: A.blocks.map(([x, z, hx, hz, look]) => ({ x, z, hx, hz, look })),
    ramps: A.ramps.map(([x, z, yaw]) => ({ x, z, yaw, f: fwd(yaw) })),
    items: A.items.map(([x, z]) => ({ x, z, on: true, t: 0 })),
    pads: A.pads.map(([x, z, yaw]) => ({ x, z, yaw })),
    karts: [] };
  for (let i = 0; i < 4; i++) {
    const [x, z, yaw] = STARTS[i];
    st.karts.push({ id: i, name: KART_NAMES[i], bot: i > 0, x, z, y: 0, vy: 0, yaw, speed: 0, item: null, hits: 0, hitBy: 0, spin: 0, inv: 0, shield: 0, boost: 0, air: false,
      steer: 0, useT: 0, goal: null, stuckT: 0, bonk: 0, think: 0, target: null, mineT: 0 });
  }
  st.countdown = 3;
  return st;
}
/** The ramp under a point: { r, along (0..len) } or null. */
function rampAt(st, x, z) {
  for (const r of st.ramps) {
    const dx = x - r.x, dz = z - r.z;
    const along = dx * r.f[0] + dz * r.f[1] + RAMP.len / 2, side = dx * r.f[1] - dz * r.f[0];
    if (along >= 0 && along <= RAMP.len && Math.abs(side) <= RAMP.hw) return { r, along };
  }
  return null;
}
function groundAt(st, x, z) { const q = rampAt(st, x, z); return q ? RAMP.h * q.along / RAMP.len : 0; }

function hitKart(st, k, by, how) {
  if (k.spin > 0 || k.inv > 0) return false;
  if (k.shield > 0) { k.shield = 0; st.events.push({ e: "pop", id: k.id, x: k.x, z: k.z }); return false; }
  k.spin = KART.spin; k.inv = KART.inv; k.speed *= 0.2; k.boost = 0;
  if (by && by !== k) by.hits++;
  k.hitBy++;
  st.events.push({ e: "hit", id: k.id, by: by ? by.id : -1, how, x: k.x, y: k.y, z: k.z, you: !k.bot, byYou: !!by && !by.bot && by !== k });
  return true;
}
function useItem(st, k) {
  const it = k.item;
  if (!it || k.spin > 0) return;
  k.item = null;
  const f = fwd(k.yaw);
  if (it === "rocket") st.rockets.push({ id: st.nextId++, owner: k.id, x: k.x + f[0] * 1.4, z: k.z + f[1] * 1.4, y: k.y + 0.6, yaw: k.yaw, life: ROCKET.life, act: null, look: "Rocket" });
  else if (it === "mine") st.mines.push({ id: st.nextId++, owner: k.id, x: k.x - f[0] * 1.6, z: k.z - f[1] * 1.6, arm: 0.6, act: null, look: "Mine" });
  else if (it === "shield") k.shield = 8;
  else if (it === "boost") k.boost = KART.boostTime;
  st.events.push({ e: "use", id: k.id, item: it, you: !k.bot, x: k.x, z: k.z });
}

function driveKart(st, k, steer, dt) {
  if (k.spin > 0) { k.spin -= dt; k.speed *= Math.pow(0.05, dt); steer = 0; }
  else {
    const top = (k.boost > 0 ? KART.boost : KART.speed) * (k.bot ? st.A.botSpeed : 1);
    k.speed += (top - k.speed) * Math.min(1, dt * (k.speed < top ? 1.6 : 3));
  }
  if (k.boost > 0) k.boost -= dt;
  if (k.inv > 0) k.inv -= dt;
  if (k.shield > 0) k.shield -= dt;
  k.steer = clamp(steer, -1, 1);
  const grip = k.air ? 0.35 : 1;
  k.yaw = wrapDeg(k.yaw - k.steer * KART.turn * grip * dt * clamp(k.speed / 6, 0.3, 1));
  const f = fwd(k.yaw);
  const x0 = k.x, z0 = k.z;
  k.x += f[0] * k.speed * dt; k.z += f[1] * k.speed * dt;
  // Up ramps, off their lip, back down.
  const g = groundAt(st, k.x, k.z), g0 = groundAt(st, x0, z0);
  if (!k.air) {
    if (g < g0 - 0.15 && g0 > 0.4) { k.air = true; k.vy = 3 + k.speed * 0.32; st.events.push({ e: "jump", id: k.id, you: !k.bot }); }
    else k.y = g;
  }
  if (k.air) {
    k.vy -= KART.gravity * dt; k.y += k.vy * dt;
    if (k.y <= g) { k.y = g; k.air = false; k.vy = 0; st.events.push({ e: "land", id: k.id, you: !k.bot, x: k.x, z: k.z }); }
  }
  // Walls and blocks: slide along, a head-on bonk turns you away.
  let n = null;
  for (const b of st.boxes) { const p = pushOut(k, KART.r, b); if (p) n = p; }
  const lim = ARENA.hw - KART.r;
  if (k.x < -lim) { k.x = -lim; n = { nx: 1, nz: 0 }; } else if (k.x > lim) { k.x = lim; n = { nx: -1, nz: 0 }; }
  if (k.z < -lim) { k.z = -lim; n = { nx: 0, nz: 1 }; } else if (k.z > lim) { k.z = lim; n = { nx: 0, nz: -1 }; }
  if (n) {
    const into = f[0] * n.nx + f[1] * n.nz;
    if (into < -0.25) {
      // Turn the nose along the wall (towards the side it already leans to).
      const tx = -n.nz, tz = n.nx, s = f[0] * tx + f[1] * tz >= 0 ? 1 : -1;
      const want = yawOf(tx * s + n.nx * 0.3, tz * s + n.nz * 0.3);
      k.yaw = wrapDeg(k.yaw + clamp(wrapDeg(want - k.yaw), -200 * dt * 3, 200 * dt * 3));
      k.speed *= into < -0.8 ? 0.4 : 0.85;
      if (k.bonk <= 0) { k.bonk = 0.4; st.events.push({ e: "bonk", id: k.id, you: !k.bot, x: k.x, z: k.z }); }
    }
  }
  if (k.bonk > 0) k.bonk -= dt;
  // Boost pads.
  if (!k.air) for (const p of st.pads) if (Math.abs(k.x - p.x) < 1.3 && Math.abs(k.z - p.z) < 1.3 && k.boost < 1.2) { k.boost = 1.2; st.events.push({ e: "pad", id: k.id, you: !k.bot }); }
  // Item boxes.
  for (const it of st.items) {
    if (!it.on || Math.abs(k.x - it.x) > 1.3 || Math.abs(k.z - it.z) > 1.3 || k.y > 1.5) continue;
    it.on = false; it.t = 5;
    st.events.push({ e: "box", id: k.id, you: !k.bot, x: it.x, z: it.z });
    if (!k.item) { k.item = ITEMS[Math.floor(st.rnd() * ITEMS.length)]; k.useT = 0; st.events.push({ e: "got", id: k.id, you: !k.bot, item: k.item }); }
  }
}

function stepWeapons(st, dt) {
  for (let i = st.rockets.length - 1; i >= 0; i--) {
    const r = st.rockets[i];
    r.life -= dt;
    // Homing: the nearest kart in a cone ahead pulls the rocket round a little.
    let best = null, bd = 40;
    for (const k of st.karts) {
      if (k.id === r.owner || k.inv > 0) continue;
      const dx = k.x - r.x, dz = k.z - r.z, d = Math.hypot(dx, dz);
      if (d < bd && Math.abs(wrapDeg(yawOf(dx, dz) - r.yaw)) < ROCKET.cone) { best = k; bd = d; }
    }
    const home = st.karts[r.owner].bot ? st.A.botHome : ROCKET.home;
    if (best) r.yaw = wrapDeg(r.yaw + clamp(wrapDeg(yawOf(best.x - r.x, best.z - r.z) - r.yaw), -home * dt, home * dt));
    const f = fwd(r.yaw);
    r.x += f[0] * ROCKET.speed * dt; r.z += f[1] * ROCKET.speed * dt;
    r.y = Math.max(groundAt(st, r.x, r.z) + 0.5, r.y - dt * 2);
    let boom = r.life <= 0 || Math.abs(r.x) > ARENA.hw || Math.abs(r.z) > ARENA.hw;
    if (!boom) for (const b of st.boxes) if (Math.abs(r.x - b.x) < b.hx && Math.abs(r.z - b.z) < b.hz) { boom = true; break; }
    if (!boom) for (const k of st.karts) {
      if (k.id === r.owner) continue;
      if (Math.hypot(k.x - r.x, k.z - r.z) < KART.r + 0.3 && Math.abs(k.y + 0.5 - r.y) < 1.2) { hitKart(st, k, st.karts[r.owner], "rocket"); boom = true; break; }
    }
    if (boom) { st.rockets.splice(i, 1); st.gone.push(r); st.events.push({ e: "boom", x: r.x, y: r.y, z: r.z }); }
  }
  for (let i = st.mines.length - 1; i >= 0; i--) {
    const m = st.mines[i];
    if (m.arm > 0) { m.arm -= dt; continue; }
    for (const k of st.karts) {
      if (k.y > 0.6 || Math.hypot(k.x - m.x, k.z - m.z) > KART.r + 0.45) continue;
      hitKart(st, k, k.id === m.owner ? null : st.karts[m.owner], "mine");
      st.mines.splice(i, 1); st.gone.push(m); st.events.push({ e: "boom", x: m.x, y: 0.3, z: m.z });
      break;
    }
  }
  // Karts bump; a boosting kart that rams another scores.
  for (let a = 0; a < st.karts.length; a++) for (let b = a + 1; b < st.karts.length; b++) {
    const p = st.karts[a], q = st.karts[b];
    if (Math.abs(p.y - q.y) > 1) continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), rr = KART.r * 2;
    if (d >= rr || d < 1e-4) continue;
    const k = (rr - d) / d * 0.5;
    p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k;
    if (p.boost > 0 && q.boost <= 0) hitKart(st, q, p, "ram");
    else if (q.boost > 0 && p.boost <= 0) hitKart(st, p, q, "ram");
    else if (p.bonk <= 0) { p.bonk = 0.3; st.events.push({ e: "bump", x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, you: !p.bot || !q.bot }); }
  }
  for (const it of st.items) if (!it.on) { it.t -= dt; if (it.t <= 0) { it.on = true; st.events.push({ e: "boxBack", x: it.x, z: it.z }); } }
}

// ---- bots ----
function blockedAhead(st, k, dist) {
  const f = fwd(k.yaw);
  for (const d of [dist * 0.5, dist]) {
    const x = k.x + f[0] * d, z = k.z + f[1] * d;
    if (Math.abs(x) > ARENA.hw - 1.5 || Math.abs(z) > ARENA.hw - 1.5) return true;
    for (const b of st.boxes) if (Math.abs(x - b.x) < b.hx + 1 && Math.abs(z - b.z) < b.hz + 1) return true;
  }
  return false;
}
function steerTo(k, x, z) { return clamp(-wrapDeg(yawOf(x - k.x, z - k.z) - k.yaw) / 25, -1, 1); }
function botThink(st, k, dt) {
  const A = st.A;
  let steer = 0;
  k.useT += dt;
  // A target: the nearest kart, the player counted a little nearer by the bot's grudge.
  let T = null, td = 1e9;
  for (const o of st.karts) {
    if (o === k) continue;
    const d = Math.hypot(o.x - k.x, o.z - k.z) * (o.bot ? 1 : 1 - A.grudge * 0.5);
    if (d < td) { td = d; T = o; }
  }
  k.target = T;
  if (k.item && T) {
    const dx = T.x - k.x, dz = T.z - k.z, d = Math.hypot(dx, dz), off = Math.abs(wrapDeg(yawOf(dx, dz) - k.yaw));
    if (k.item === "rocket" || k.item === "boost") {
      steer = steerTo(k, T.x, T.z);
      if (k.useT > A.react && off < A.aimTol && d < (k.item === "rocket" ? 30 : 16)) useItem(st, k);
    } else if (k.item === "mine") {
      // Drop it when someone is right behind, or after a while anyway.
      const behind = st.karts.some((o) => o !== k && Math.hypot(o.x - k.x, o.z - k.z) < 10 && Math.abs(wrapDeg(yawOf(o.x - k.x, o.z - k.z) - k.yaw)) > 120);
      if ((behind && k.useT > A.react * 0.5) || k.useT > A.react + 4) useItem(st, k);
      steer = k.goal ? steerTo(k, k.goal.x, k.goal.z) : 0;
    } else if (k.item === "shield") {
      const danger = st.rockets.some((r) => r.owner !== k.id && Math.hypot(r.x - k.x, r.z - k.z) < 10);
      if (danger || k.useT > A.react + 2) useItem(st, k);
    }
  } else {
    // No weapon: the nearest item box that is up.
    if (!k.goal || !k.goal.on) {
      let best = null, bd = 1e9;
      for (const it of st.items) if (it.on) { const d = Math.hypot(it.x - k.x, it.z - k.z) + st.rnd() * 6; if (d < bd) { bd = d; best = it; } }
      k.goal = best;
    }
    if (k.goal) steer = steerTo(k, k.goal.x, k.goal.z);
  }
  // Mines ahead: swerve.
  for (const m of st.mines) {
    const dx = m.x - k.x, dz = m.z - k.z, d = Math.hypot(dx, dz);
    if (d < 7 && Math.abs(wrapDeg(yawOf(dx, dz) - k.yaw)) < 25) steer += wrapDeg(yawOf(dx, dz) - k.yaw) > 0 ? 1 : -1;
  }
  // Walls and blocks ahead: turn towards the middle.
  if (blockedAhead(st, k, 5)) steer = steerTo(k, 0, 0) >= 0 ? 1 : -1;
  return steer;
}

/** One step. inp = { steer (-1 left .. 1 right), use (pressed) } or null. */
function stepBattle(st, dt, inp) {
  if (st.over) return;
  if (st.countdown > 0) { const c0 = Math.ceil(st.countdown); st.countdown -= dt; const c1 = Math.ceil(Math.max(0, st.countdown)); if (c1 !== c0) st.events.push({ e: "count", n: c1 }); return; }
  st.t += dt;
  for (const k of st.karts) {
    let steer = 0;
    if (k.bot) steer = botThink(st, k, dt);
    else if (inp) { steer = inp.steer; if (inp.use) useItem(st, k); }
    driveKart(st, k, steer, dt);
  }
  stepWeapons(st, dt);
  if (st.t >= MATCH_TIME) {
    st.over = true;
    const sorted = st.karts.slice().sort((a, b) => b.hits - a.hits);
    st.won = !sorted[0].bot && sorted[0].hits > sorted[1].hits;
    st.events.push({ e: "end", won: st.won });
  }
}
`;

export const KART_BATTLE_SOURCE = `// Kart battle: plays one arena. Your kart drives itself: drag left / right anywhere to steer,
// drive through item boxes, tap USE to fire. Most hits after three minutes wins.
${ACTION_JS}
${KART_CORE}
${PROGRESS_JS}
const ITEM_TEXT = { rocket: "🚀 Rocket", mine: "💣 Mine", shield: "🫧 Shield", boost: "🔥 Boost" };
const FLOORS = ${JSON.stringify(ARENAS.map((a) => a.floor))};

function grab(self, game, name) {
  const pool = self.pool[name] || (self.pool[name] = []);
  const a = pool.pop() || game.spawn(name, [0, -50, 0]);
  if (a) a.show();
  return a;
}
function release(self, name, a) { if (!a) return; a.hide(); a.setPosition(0, -50, 0); (self.pool[name] || (self.pool[name] = [])).push(a); }
function clock(t) { const s = Math.max(0, Math.ceil(t)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function board(st) {
  return st.karts.slice().sort((a, b) => b.hits - a.hits).map((k) => k.name + " " + k.hits).join("  ·  ");
}

function react(self, game, ev) {
  const st = self.battle, you = st.karts[0];
  const near = (x, z) => Math.hypot(x - you.x, z - you.z);
  switch (ev.e) {
    case "count": game.popText(ev.n > 0 ? String(ev.n) : "GO!", [you.x + Math.sin(you.yaw * DEG) * 6, 2.5, you.z + Math.cos(you.yaw * DEG) * 6], { color: ev.n > 0 ? "#FFFFFF" : "#7CFF6B", size: 1.4, life: 0.8 }); game.sound(ev.n > 0 ? "click" : "whistle", 0.7); break;
    case "box": game.burst([ev.x, 0.8, ev.z], { color: "#5BC8FF", color2: "#FFD23C", count: ev.you ? 24 : 10, speed: 4, shape: "star" }); if (ev.you) game.sound("coin", 0.6); break;
    case "got": if (ev.you) { game.set("item", ITEM_TEXT[ev.item]); game.set("hasItem", true); game.sound("point", 0.6); } break;
    case "use":
      if (ev.you) { game.set("item", "—"); game.set("hasItem", false); }
      if (ev.item === "rocket") game.sound("whoosh", near(ev.x, ev.z) < 20 ? 0.6 : 0.2);
      if (ev.item === "boost") { game.sound("whoosh", ev.you ? 0.8 : 0.2); if (ev.you) game.postPulse({ fringing: 0.6, bloom: 0.6 }, 0.6); }
      if (ev.item === "shield") game.sound("pop", ev.you ? 0.7 : 0.2);
      if (ev.item === "mine") game.sound("place", ev.you ? 0.7 : 0.2);
      break;
    case "hit": {
      const k = st.karts[ev.id];
      if (k.act) k.act.flash("#FFFFFF", 0.2);
      game.burst([ev.x, ev.y + 0.8, ev.z], { color: "#FF6A2A", color2: "#FFD23C", count: 30, speed: 6, size: 0.2 });
      game.sound("smash", ev.you || ev.byYou ? 0.9 : 0.35);
      if (ev.byYou) { game.popText("HIT! +1", [ev.x, ev.y + 2.2, ev.z], { color: "#FFD23C", size: 1, life: 1 }); game.vibrate(50); game.sound("combo", 0.6); }
      if (ev.you) { game.shake(0.5, 0.5); game.flash("#FF3B30", 0.25); game.vibrate(120); game.popText("Spun out!", [ev.x, ev.y + 2.2, ev.z], { color: "#FF7A6A", size: 0.8 }); }
      game.set("board", board(st)); game.set("myHits", you.hits);
      break;
    }
    case "pop": game.burst([ev.x, 1, ev.z], { color: "#9FE8FF", color2: "#FFFFFF", count: 24, speed: 4 }); game.sound("pop", 0.6); if (st.karts[ev.id] === you) game.popText("Shield saved you!", [ev.x, 2.5, ev.z], { color: "#9FE8FF", size: 0.7 }); break;
    case "boom": game.burst([ev.x, ev.y, ev.z], { color: "#FF9A3C", color2: "#FFE27A", count: 26, speed: 5, size: 0.22 }); if (near(ev.x, ev.z) < 15) game.shake(0.2, 0.25); break;
    case "jump": if (ev.you) game.sound("jump", 0.5); break;
    case "land": if (ev.you) { game.shake(0.1, 0.12); game.burst([ev.x, 0.2, ev.z], { color: "#FFFFFF", count: 8, speed: 2, size: 0.12 }); } break;
    case "bonk": if (ev.you) { game.shake(0.15, 0.15); game.sound("hit", 0.4); } break;
    case "bump": if (ev.you) game.sound("hit", 0.3); break;
    case "pad": if (ev.you) { game.sound("whoosh", 0.5); game.postPulse({ fringing: 0.5 }, 0.4); } break;
    case "boxBack": break;
    case "end": game.sound(ev.won ? "cheer" : "over", 0.9); if (ev.won) game.postPulse({ bloom: 1.2 }, 1.2); break;
  }
}

function finish(self, game) {
  self.ended = true;
  const st = self.battle, you = st.karts[0], arena = st.ai + 1;
  game.showControls(false);
  game.set("won", st.won);
  const others = st.karts.slice(1).map((k) => k.hits).sort((a, b) => b - a);
  if (st.won) {
    const lead = you.hits - others[0];
    const stars = lead >= 4 ? 3 : lead >= 2 ? 2 : 1;
    const best = recordLevel(game, arena, stars, you.hits * 100 + lead, you.hits + " hits · +" + lead, false);
    game.set("resultTitle", stars === 3 ? "Total domination!" : "You win!");
    game.set("resultStars", starLine(stars));
    game.set("resultLine1", you.hits + " hits · " + lead + " ahead · spun out " + you.hitBy + "×" + (best ? " · new best!" : ""));
    game.set("resultLine2", "Stars: win by 4 ★★★ · by 2 ★★");
    game.set("canNext", arena < ARENAS.length);
  } else {
    const d = readProgress(game);
    while (d.s.length < arena) { d.s.push(0); d.b.push(""); d.v.push(null); }
    if (!(Number(d.s[arena - 1]) > 0) && you.hits > Number(d.v[arena - 1] || 0)) { d.v[arena - 1] = you.hits; d.b[arena - 1] = "Best: " + you.hits + " hits"; game.set("progress", JSON.stringify(d)); }
    const top = st.karts.slice().sort((a, b) => b.hits - a.hits)[0];
    game.set("resultTitle", top.bot ? top.name + " wins" : "A tie!");
    game.set("resultStars", starLine(0));
    game.set("resultLine1", "You: " + you.hits + " hits · best bot: " + others[0]);
    game.set("resultLine2", "Grab boxes, line up and tap USE · rockets home in a little");
    game.set("canNext", false);
  }
  game.wait(1.8, () => game.showScreen("Results"));
}

behaviour("Kart battle", {
  settings: {},
  start(me, game) {
    const ai = Math.max(0, Math.min(ARENAS.length - 1, Math.floor(Number(game.get("level") || 1)) - 1));
    const st = this.battle = newBattle(ai);
    this.pool = {}; this.ended = false;
    this.cam = game.find("Camera");
    this.camYaw = st.karts[0].yaw;
    // In a game feed's preview your kart drives itself like the others (botThink), with no countdown
    // and no controls; touches on the card are the feed's.
    this.feedMode = (game.feed && game.feed.mode) || null;
    if (this.feedMode === "preview") { st.karts[0].bot = true; st.countdown = 0; game.showControls(false); }
    const LOOKS = { tyres: "Tyre wall", barrels: "Barrel pile", crates: "Crate pile" };
    for (const b of st.boxes) {
      const a = game.spawn(LOOKS[b.look], [b.x, 0, b.z]);
      if (!a) continue;
      a.show(); a.setPosition(b.x, 0, b.z);
      if (b.look === "tyres") { const along = b.hx > b.hz; a.setRotation(0, along ? 0 : 90, 0); a.setScale(Math.max(b.hx, b.hz) / 2, 1, 1); }
      else a.setScale(b.hx / 1.5, 1, b.hz / 1.5);
    }
    for (const r of st.ramps) { const a = game.spawn("Ramp", [r.x, 0, r.z]); if (a) { a.show(); a.setPosition(r.x, 0, r.z); a.setRotation(0, r.yaw, 0); } }
    for (const p of st.pads) { const a = game.spawn("Boost pad", [p.x, 0.02, p.z]); if (a) { a.show(); a.setPosition(p.x, 0.02, p.z); a.setRotation(0, p.yaw, 0); } }
    st.items.forEach((it) => { it.act = game.spawn("Item box", [it.x, 0.3, it.z]); if (it.act) it.act.show(); });
    st.karts.forEach((k, i) => { k.act = game.find("Kart " + (i + 1)); k.shieldA = game.find("Kart " + (i + 1) + " shield"); k.flameA = game.find("Kart " + (i + 1) + " flame"); });
    for (const a of game.byTag("floor-a")) a.setColor(FLOORS[ai][0]);
    for (const a of game.byTag("floor-b")) a.setColor(FLOORS[ai][1]);
    game.set("arenaName", (ai + 1) + " · " + st.A.name);
    game.set("item", "—"); game.set("hasItem", false); game.set("board", board(st)); game.set("myHits", 0); game.set("clock", clock(MATCH_TIME));
    game.set("won", false); game.set("canNext", false);
  },
  update(me, game, dt) {
    const st = this.battle;
    if (this.ended) return;
    if (this.feedMode === "preview") stepBattle(st, dt, null);
    else {
      const stick = game.joystick("steer", { side: "full", radius: 60, color: "#FFFFFF" });
      const use = game.touchButton("use", { x: 0.82, y: 0.8, radius: 46, label: "USE", color: "#FF5A4F" });
      stepBattle(st, dt, { steer: stick.x, use: use.pressed });
    }
    const you = st.karts[0];
    for (const k of st.karts) {
      if (!k.act) continue;
      const spinYaw = k.spin > 0 ? k.yaw + (KART.spin - k.spin) * 720 : k.yaw;
      const tilt = k.air ? -Math.max(-20, Math.min(20, k.vy * 3)) : 0;
      k.act.setPosition(k.x, k.y, k.z);
      k.act.setRotation(tilt, spinYaw, -k.steer * 6);
      k.act.setOpacity(k.inv > 0 && k.spin <= 0 && Math.floor(st.t * 10) % 2 ? 0.55 : 1);
      if (k.shieldA) { if (k.shield > 0) { k.shieldA.show(); k.shieldA.setPosition(k.x, k.y + 0.6, k.z); } else k.shieldA.hide(); }
      if (k.flameA) { if (k.boost > 0) { k.flameA.show(); const f = fwd(k.yaw); k.flameA.setPosition(k.x - f[0] * 1.0, k.y + 0.4, k.z - f[1] * 1.0); k.flameA.setRotation(-90, k.yaw, 0); k.flameA.setScale(0.35, 0.6 + Math.random() * 0.4, 0.35); } else k.flameA.hide(); }
    }
    for (const it of st.items) if (it.act) { if (it.on) { it.act.show(); it.act.setRotation(15, st.t * 90, 0); it.act.setPosition(it.x, 0.3 + Math.sin(st.t * 3 + it.x) * 0.15, it.z); } else it.act.hide(); }
    for (const r of st.rockets) { if (!r.act) r.act = grab(this, game, "Rocket"); if (r.act) { r.act.setPosition(r.x, r.y, r.z); r.act.setRotation(0, r.yaw, 0); } }
    for (const m of st.mines) { if (!m.act) m.act = grab(this, game, "Mine"); if (m.act) { m.act.setPosition(m.x, 0.15, m.z); if (m.arm <= 0 && Math.floor(st.t * 4) % 2) m.act.flash("#FF3B30", 0.1); } }
    for (const g of st.gone) if (g.act) { release(this, g.look, g.act); g.act = null; }
    st.gone.length = 0;
    for (const ev of st.events) react(this, game, ev);
    st.events.length = 0;
    // The chase camera: behind and above, swinging round smoothly.
    this.camYaw = wrapDeg(this.camYaw + wrapDeg(you.yaw - this.camYaw) * Math.min(1, dt * (you.spin > 0 ? 1 : 4)));
    const f = fwd(this.camYaw);
    if (this.cam) {
      const cx = you.x - f[0] * 7.5, cz = you.z - f[1] * 7.5, cy = you.y * 0.5 + 4.6;
      const lx = you.x + f[0] * 4, lz = you.z + f[1] * 4, ly = you.y * 0.5 + 0.6;
      const pitch = Math.atan2(ly - cy, Math.hypot(lx - cx, lz - cz)) / DEG;
      this.cam.setPosition(cx, cy, cz);
      this.cam.setRotation(pitch, this.camYaw + 180, 0);
    }
    const c = st.countdown > 0 ? clock(MATCH_TIME) : clock(MATCH_TIME - st.t);
    if (c !== this.shownClock) { this.shownClock = c; game.set("clock", c); }
    if (st.over) finish(this, game);
  },
});
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.35, bloomThreshold: 0.75, vignette: 0.3, saturation: 1.15, contrast: 1.06, brightness: 1.0, fringing: 0, sharpen: 0.2 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D8E6F2', panel: 'rgba(14,24,40,0.88)', gold: '#FFD23C' };
const KART_MODELS = ['kart-red-3d', 'kart-blue-3d', 'kart-green-3d', 'kart-yellow-3d'];

function libModel(p: Project, id: string, name: string, at: Vec3, height: number, yaw = 0): SceneObject {
  const m = PACK_MODELS.find((x) => x.id === id);
  if (!m) throw new Error(`no library model ${id}`);
  const { asset, added } = packModelAsset(p.assets, m);
  if (added) p.assets.push(asset);
  const o = newObject('model', name, at);
  const s = Math.round(height / modelNaturalHeight(m) * 1000) / 1000;
  o.scale = [s, s, s];
  o.rotation = [0, yaw, 0];
  o.render = { asset: asset.id, material: {}, castShadows: true, receiveShadows: true };
  o.physics = undefined;
  return o;
}

/** A kart: the library model, a bubble shield and a boost flame (both hidden until used). */
function kart(p: Project, i: number, at: Vec3, yaw: number): SceneObject[] {
  const k = libModel(p, KART_MODELS[i], `Kart ${i + 1}`, at, 1.1, yaw);
  k.tags = i === 0 ? ['player', 'kart'] : ['kart'];
  k.about = i === 0 ? 'Your kart: drives itself, you steer.' : `${KART_NAMES[i]}, a bot kart: grabs item boxes and hunts the others.`;
  const shield = prim(`Kart ${i + 1} shield`, 'sphere', [at[0], 0.6, at[2]], [2.4, 1.8, 2.6], '#9FE8FF', { opacity: 0.35, emissive: '#3FA8D0', unlit: true });
  shield.visible = false; shield.about = 'The bubble shield (blocks one hit).';
  const flame = prim(`Kart ${i + 1} flame`, 'cone', [at[0], 0.4, at[2]], [0.35, 0.8, 0.35], '#FF9A3C', { emissive: '#FF6A00', unlit: true });
  flame.visible = false; flame.about = 'The boost flame.';
  return [k, shield, flame];
}

function templates(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  const tyres = libModel(p, 'track-tyre-wall-3d', 'Tyre wall', [0, 0, 0], 1);
  out.push(hidden(tyres, 'a tyre wall, 4 m long (placed and stretched per arena by the script).', ['block']));
  const barrels = newObject('group', 'Barrel pile', [0, 0, 0]);
  out.push(hidden(barrels, 'a pile of barrels (a 3 m block).', ['block']));
  [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]].forEach(([x, z], i) => out.push(child(libModel(p, 'barrel', `Barrel ${i + 1}`, [x, 0, z], 1.2, i * 40), barrels)));
  out.push(child(libModel(p, 'barrel', 'Barrel top', [0, 1.2, 0], 1.0, 15), barrels));
  const crates = newObject('group', 'Crate pile', [0, 0, 0]);
  out.push(hidden(crates, 'a stack of crates (a 3 m block).', ['block']));
  [[-0.75, 0, -0.75], [0.75, 0, -0.75], [-0.75, 0, 0.75], [0.75, 0, 0.75], [0, 1.4, 0]].forEach(([x, y, z], i) => out.push(child(libModel(p, 'crate', `Crate ${i + 1}`, [x, y, z], 1.4, i * 25), crates)));
  // Ramp: a wedge (a box tilted up towards its heading) with yellow-black edges.
  const ramp = newObject('group', 'Ramp', [0, 0, 0]);
  out.push(hidden(ramp, 'a ramp: rises towards its heading and launches karts off the lip.', ['ramp']));
  const ang = Math.atan2(RAMP.h, RAMP.len) * 180 / Math.PI, slope = Math.hypot(RAMP.h, RAMP.len);
  out.push(
    child(prim('Ramp deck', 'box', [0, RAMP.h / 2 - 0.05, 0], [RAMP.hw * 2, 0.12, slope], '#E85A3A', { rot: [-ang, 0, 0], shadows: true }), ramp),
    child(prim('Ramp stripe L', 'box', [-RAMP.hw + 0.12, RAMP.h / 2 + 0.02, 0], [0.24, 0.1, slope], '#FFD23C', { rot: [-ang, 0, 0] }), ramp),
    child(prim('Ramp stripe R', 'box', [RAMP.hw - 0.12, RAMP.h / 2 + 0.02, 0], [0.24, 0.1, slope], '#FFD23C', { rot: [-ang, 0, 0] }), ramp),
    child(prim('Ramp back', 'box', [0, RAMP.h / 2, RAMP.len / 2 - 0.1], [RAMP.hw * 2, RAMP.h, 0.2], '#8A3A2A'), ramp),
  );
  out.push(hidden(libModel(p, 'track-boost-pad-3d', 'Boost pad', [0, 0, 0], 0.14), 'a boost pad: drive over it for a burst of speed.', ['pad']));
  out.push(hidden(libModel(p, 'track-item-box-3d', 'Item box', [0, 0, 0], 1.1), 'an item box: a random weapon; back after 5 s.', ['item']));
  const rocket = newObject('group', 'Rocket', [0, 0, 0]);
  out.push(hidden(rocket, 'a rocket (pooled): flies ahead, homing a little.', ['shot']));
  out.push(
    child(prim('Rocket body', 'cylinder', [0, 0, 0], [0.28, 0.9, 0.28], '#E8ECF2', { rot: [90, 0, 0], gloss: 0.8 }), rocket),
    child(prim('Rocket nose', 'cone', [0, 0, 0.6], [0.28, 0.35, 0.28], '#FF3B30', { rot: [90, 0, 0] }), rocket),
    child(prim('Rocket fire', 'cone', [0, 0, -0.6], [0.22, 0.4, 0.22], '#FFB000', { rot: [-90, 0, 0], emissive: '#FF7A00', unlit: true }), rocket),
  );
  const mine = newObject('group', 'Mine', [0, 0, 0]);
  out.push(hidden(mine, 'a mine (pooled): blows up under the next kart that drives over it.', ['shot']));
  out.push(
    child(prim('Mine body', 'sphere', [0, 0, 0], [0.8, 0.35, 0.8], '#2A2A30', { gloss: 0.7 }), mine),
    child(prim('Mine light', 'sphere', [0, 0.18, 0], [0.18, 0.18, 0.18], '#FF3B30', { emissive: '#FF3B30', unlit: true }), mine),
  );
  return out;
}

function playScene(p: Project, script: { id: string; name: string }, hudId: string): Scene {
  const s = newScene('Play', '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#7CC8F2', horizon: '#D8F0FF', ambient: '#D0DCE8', sun: '#FFF3DA', sunIntensity: 2.2, shadows: true, fog: true, fogColor: '#CFE6F5', fogStart: 40, fogEnd: 110, exposure: 1.0, toneMapping: 'aces' };
  s.post = { ...POST };
  s.floorY = null; s.gravity = 0; s.transition = 'fade';
  s.about = 'The battle arena. The Kart battle script places the arena\'s blocks, ramps, pads and item boxes and drives the karts, rockets and mines.';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 4.6, -25.5];
  cam.rotation = [-20, 180, 0];
  cam.camera = { fov: 62, ortho: false, orthoHeight: 8, near: 0.1, far: 160, main: true, clearColor: '#7CC8F2' };
  cam.about = 'The chase camera: the Kart battle script keeps it behind and above your kart.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF3DA', intensity: 2.2, shadows: true };
  sun.rotation = [-58, 30, 0];
  const hw = ARENA.hw;
  const floor: SceneObject[] = [];
  const n = 8, w = hw * 2 / n;
  let k = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    k++;
    const a = (r + c) % 2 === 0;
    const t = prim(`Floor ${k}`, 'box', [-hw + w * (c + 0.5), -0.1, -hw + w * (r + 0.5)], [w, 0.2, w], a ? ARENAS[0].floor[0] : ARENAS[0].floor[1], { gloss: 0.1, batch: true });
    t.tags = [a ? 'floor-a' : 'floor-b'];
    floor.push(t);
  }
  const outside = prim('Outside', 'box', [0, -0.4, 0], [200, 0.4, 200], '#6CA65A', { gloss: 0.05 });
  outside.about = 'The grass around the arena.';
  // The fence: tyre walls all round.
  const fence: SceneObject[] = [];
  let f = 0;
  for (let i = -hw + 2; i <= hw - 2; i += 4) {
    for (const [x, z, yaw] of [[i, -hw - 0.5, 0], [i, hw + 0.5, 0], [-hw - 0.5, i, 90], [hw + 0.5, i, 90]] as Array<[number, number, number]>) {
      f++;
      const t = libModel(p, 'track-tyre-wall-3d', `Fence ${f}`, [x, 0, z], 1, yaw);
      t.about = 'The tyre fence around the arena.';
      fence.push(t);
    }
  }
  const cones: SceneObject[] = [[-hw - 2, -hw - 2], [hw + 2, -hw - 2], [-hw - 2, hw + 2], [hw + 2, hw + 2]].map(([x, z], i) => libModel(p, 'sport-cone-3d', `Corner cone ${i + 1}`, [x, 0, z], 1.4));
  const stands = group('Stands', [0, 0, hw + 9], [
    prim('Stand base', 'box', [0, 1.5, 0], [30, 3, 5], '#5A6478'),
    prim('Stand roof', 'box', [0, 5.2, 0.5], [32, 0.3, 6], '#FF5A4F'),
    ...[-12, -6, 0, 6, 12].map((x, i) => prim(`Stand crowd ${i + 1}`, 'box', [x, 3.4, -0.4], [4.5, 0.8, 1.2], ['#3D8BFF', '#FFD23C', '#5BE06A', '#FF9A3C', '#B07CFF'][i])),
  ], 'The stands with the crowd.');
  const karts = STARTS.flatMap(([x, z, yaw], i) => kart(p, i, [x, 0, z], yaw));
  const run = newObject('group', 'Battle', [0, 0, 0]);
  run.about = 'Runs the battle: the Kart battle script.';
  run.behaviours = [newBehaviour('script', script.id, script.name, {})];
  s.objects.push(outside, ...floor, ...fence, ...cones, ...stands, ...templates(p), ...karts, run);
  s.hud = [hudId];
  s.rules = [saveProgressRule()];
  return s;
}

export function kartClashProject(): Project {
  const p = newProject('Kart Clash', '3d');
  p.example = 'kartclash';
  p.settings.ui = { theme: 'arcade', primary: '#FF5A4F', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(14,24,40,0.9)', radius: 14 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('arenaName', ''), newVariable('item', '—'), newVariable('hasItem', false), newVariable('board', ''), newVariable('myHits', 0), newVariable('clock', '3:00'),
  ];
  const script = newScript('Kart battle', 'developer', KART_BATTLE_SOURCE);
  script.steps = [
    'Place this arena\'s blocks, ramps, boost pads and item boxes; line the four karts up; count down 3, 2, 1, GO.',
    'Karts drive themselves. Drag left / right anywhere to steer; hitting a wall turns you along it.',
    'Item boxes give a random weapon: rocket (homes in a little), mine (dropped behind), bubble shield (blocks one hit), boost (ram someone).',
    'Tap USE. A hit spins the kart out and scores a point for the one who caused it. Ramps launch you over mines.',
    'Bots grab boxes and hunt the nearest kart (sharper on later arenas). After three minutes the most hits wins; stars by your lead.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each arena tile from the saved progress: stars, best line, lock.', 'Tap an open arena to play it.'];
  picker.settings = [{ key: 'count', label: 'Arenas', value: ARENAS.length, min: 1, max: 12, step: 1 }];
  p.scripts = [script, picker];

  const hud = newScreen('Battle HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{board}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{clock}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Hits: {myHits}', anchor: 'top', align: 'center', color: '#FFD23C' }),
    el({ type: 'text', text: '{item}', anchor: 'bottom', align: 'left', size: 'big', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drive through a ? box for a weapon', anchor: 'bottom', align: 'left', size: 'small', color: '#D8E6F2', showWhen: { name: 'hasItem', op: 'eq', value: false } }),
    el({ type: 'text', text: 'Drag left / right to steer', anchor: 'bottom', align: 'center', size: 'small', color: '#D8E6F2', showWhen: { name: 'myHits', op: 'eq', value: 0 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{arenaName}', anchor: 'center', color: '#D8E6F2' }), el({ type: 'text', text: '{board}', anchor: 'center', size: 'small', color: '#FFD23C' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Arenas', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'KART CLASH', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Battle karts · 3 minutes · most hits wins', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drag to steer · grab boxes · tap USE: rockets, mines, shields, boosts', anchor: 'bottom', size: 'small', color: '#D8E6F2' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  const play = playScene(p, script, hud.id);
  const tiles = levelTiles(ARENAS.map((a) => a.name), {
    w: 5.6, h: 2.5, gap: 0.45, cols: 1, center: [0, -0.6], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6F0FA',
    labelSize: 0.5, starsSize: 0.5, infoSize: 0.32, labelY: 0.55, starsY: -0.3, infoY: -0.85, sub: { color: '#D8E6F2', size: 0.26, y: 0.12 },
  }, lockArt.id, ['Arena 1 · easy-going bots', 'Arena 2 · sharper aim', 'Arena 3 · they hunt you']);
  const levels = levelsScene('#14202E', 8.2, { ...POST, bloom: 0.3 }, tiles, picker, { count: ARENAS.length, playScene: 'Play', tileColor: '#E8464A', doneColor: '#B8363A', lockedColor: '#2A3440', perfectColor: '#C99A1A' }, levelsHudScreen.id);

  // ---- menu: the four karts lined up with an item box spinning in front ----
  const menu = newScene('Menu', '3d');
  menu.look = 'sunny';
  menu.lookOverrides = { sky: '#7CC8F2', horizon: '#D8F0FF', ambient: '#D0DCE8', sun: '#FFF3DA', sunIntensity: 2.2, shadows: true, fog: true, fogColor: '#CFE6F5', fogStart: 25, fogEnd: 70, exposure: 1.0, toneMapping: 'aces' };
  menu.post = { ...POST, bloom: 0.4, vignette: 0.4 };
  menu.floorY = null; menu.gravity = 0;
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 2.6, 7.5];
  mcam.rotation = [-12, 0, 0];
  mcam.camera = { fov: 55, ortho: false, orthoHeight: 8, near: 0.1, far: 120, main: true, clearColor: '#7CC8F2' };
  const mground = menu.objects.find((o) => o.name === 'Ground')!;
  mground.render!.material = { color: '#E8C27A' };
  mground.scale = [80, 0.1, 80];
  mground.physics = undefined;
  const mKarts = [[-2.4, -0.6, 25], [-0.8, 0.4, 10], [0.8, 0.4, -10], [2.4, -0.6, -25]].map(([x, z, yaw], i) => { const m = libModel(p, KART_MODELS[i], `Menu kart ${i + 1}`, [x, 0, z], 1.1, yaw); return m; });
  const mBox = libModel(p, 'track-item-box-3d', 'Menu item box', [0, 0.6, 2.6], 0.9);
  mBox.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 90 }), newBehaviour('builtin', 'bob', 'Hover', { height: 0.2, speed: 1.2 })];
  const mWalls = [-6, -2, 2, 6].map((x, i) => libModel(p, 'track-tyre-wall-3d', `Menu tyres ${i + 1}`, [x, 0, -5], 1));
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: ARENAS.length, playScene: 'Play' })];
  menu.objects.push(...mKarts, mBox, ...mWalls, counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}

