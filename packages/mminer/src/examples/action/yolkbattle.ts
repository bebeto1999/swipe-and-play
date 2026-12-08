/**
 * Yolk Battle: a first-person arena shooter where everyone is an egg, on a giant breakfast table.
 * The left thumb walks (a joystick, relative to where you look), dragging on the right turns the
 * view, the FIRE button shoots yolk blasts, JUMP hops onto butter blocks, R reloads. Bot eggs roam
 * between cereal boxes, milk cartons and cans, duck behind cover when hurt or reloading, and shoot
 * at whoever they see (each other too). Every crack is a point; first to the target wins. Three
 * tables (levels), more and sharper bots on each; stars and best scores are saved.
 *
 * Built the studio way: the Player carries the engine's First-person controls built-in (look and
 * camera; walking speed 0 because the match script moves the egg so it can bump into cover), the
 * cover pieces are library models (cereal box, milk carton, can) and shapes placed per table from
 * hidden templates, the eggs are scene objects, the yolk shots are pooled. The match itself is a
 * plain simulation (YOLK_CORE) that the tests play with a bot through the same touch controls.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, modelNaturalHeight, packModelAsset } from '../../library/pack';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, resultsScreen, rule, saveProgressRule, when, type ScreenColors } from '../arcadekit';
import { ACTION_JS, child, group, hidden, prim } from './kit';

// ---------- the match (no engine calls; the tests play it too) ----------

export const ARENA = { hw: 14 };
export const EGG = { r: 0.42, h: 1.5, eye: 1.4, speed: 5.0, botSpeed: 4.2, hp: 100, gravity: 18, jump: 6.6, respawn: 3, inv: 1.5 };
export const GUN = { mag: 12, fire: 0.15, reload: 1.5, speed: 48, dmg: 25, assist: 4, look: 0.24 };
export const BOT_GUN = { mag: 10, fire: 0.3, reload: 1.9 };
export const NAMES = ['Sunny', 'Benny', 'Shelly', 'Scramble', 'Poach'];
export const EGG_COLORS = ['#3D8BFF', '#FF5A4F', '#7BD35A', '#B07CFF', '#FF9A3C'];

/** Cover: [x, z, look, rotated]. Looks: cereal (2 × 3 m tall), milk (1 × 2.5), can (0.93 × 1.44), toast (1.8 × 1.9 thin), butter (1.6 × 0.8 low, jump on it). */
export type CoverLook = 'cereal' | 'milk' | 'can' | 'toast' | 'butter';
export const COVER_SIZE: Record<CoverLook, { hx: number; hz: number; h: number }> = {
  cereal: { hx: 1.0, hz: 0.41, h: 3.0 }, milk: { hx: 0.51, hz: 0.54, h: 2.5 }, can: { hx: 0.47, hz: 0.47, h: 1.44 },
  toast: { hx: 0.9, hz: 0.2, h: 1.9 }, butter: { hx: 0.8, hz: 0.5, h: 0.8 },
};
export const LAYOUTS: Array<Array<[number, number, CoverLook, number?]>> = [
  [[0, 0, 'milk'], [-5, 0, 'cereal', 1], [5, 0, 'cereal', 1], [0, -5, 'toast'], [0, 5, 'toast'], [-8.5, -8.5, 'can'], [8.5, 8.5, 'can'], [-8.5, 8.5, 'butter'], [8.5, -8.5, 'butter'], [-3.5, 8.5, 'can'], [3.5, -8.5, 'can'], [-10.5, 2.5, 'toast', 1], [10.5, -2.5, 'toast', 1]],
  [[-3, -3, 'cereal'], [3, 3, 'cereal'], [3, -3, 'milk'], [-3, 3, 'milk'], [0, 0, 'butter'], [-9, 0, 'toast', 1], [9, 0, 'toast', 1], [0, -9, 'can'], [0, 9, 'can'], [-7, -9, 'butter'], [7, 9, 'butter'], [-9.5, 7, 'cereal', 1], [9.5, -7, 'cereal', 1]],
  [[0, 0, 'cereal'], [0, -1.5, 'butter'], [-6, -6, 'milk'], [6, 6, 'milk'], [-6, 6, 'can'], [6, -6, 'can'], [-10, 0, 'cereal', 1], [10, 0, 'cereal', 1], [-3, -10, 'toast'], [3, 10, 'toast'], [0, 4.8, 'butter'], [-11, -10, 'can'], [11, 10, 'can'], [4, -3.5, 'toast', 1], [-4, 3.5, 'toast', 1]],
];
export const SPAWNS: Array<[number, number]> = [[-12, -12], [12, 12], [-12, 12], [12, -12], [0, -12.5], [0, 12.5], [-12.5, 0], [12.5, 0]];
export const PICKUPS: Array<[number, number]> = [[-6.5, 0], [6.5, 0], [0, -7], [0, 7]];

export interface TableSpec { name: string; seed: number; layout: number; bots: number; target: number; time: number; aimErr: number; react: number; dmg: number; cloth: [string, string] }
export const TABLES: TableSpec[] = [
  { name: 'Breakfast Brawl', seed: 311, layout: 0, bots: 3, target: 8, time: 240, aimErr: 7, react: 0.6, dmg: 14, cloth: ['#E8464A', '#FFF4E6'] },
  { name: 'Lunch Rush', seed: 422, layout: 1, bots: 4, target: 10, time: 270, aimErr: 5.2, react: 0.45, dmg: 17, cloth: ['#3D8BFF', '#F2F6FF'] },
  { name: 'Midnight Snack', seed: 533, layout: 2, bots: 5, target: 12, time: 300, aimErr: 3.8, react: 0.35, dmg: 20, cloth: ['#7A5FE0', '#F0ECFF'] },
];

export const YOLK_CORE = `// ---- Yolk Battle core: eggs, cover, yolk shots, bots, cracks ----
const ARENA = ${JSON.stringify(ARENA)};
const EGG = ${JSON.stringify(EGG)};
const GUN = ${JSON.stringify(GUN)};
const BOT_GUN = ${JSON.stringify(BOT_GUN)};
const NAMES = ${JSON.stringify(NAMES)};
const COVER_SIZE = ${JSON.stringify(COVER_SIZE)};
const LAYOUTS = ${JSON.stringify(LAYOUTS)};
const SPAWNS = ${JSON.stringify(SPAWNS)};
const PICKUPS = ${JSON.stringify(PICKUPS)};
const TABLES = ${JSON.stringify(TABLES.map(({ name, seed, layout, bots, target, time, aimErr, react, dmg }) => ({ name, seed, layout, bots, target, time, aimErr, react, dmg })))};
const DEG = Math.PI / 180;

function lookDir(yaw, pitch) { const c = Math.cos(pitch * DEG); return [Math.sin(yaw * DEG) * c, Math.sin(pitch * DEG), Math.cos(yaw * DEG) * c]; }
function turnTo(a, b, step) { const d = wrapDeg(b - a); return Math.abs(d) <= step ? b : wrapDeg(a + Math.sign(d) * step); }
/** Where a 3D segment first enters a cover box (it stands on the table, 0..h): 0..1, or -1. */
function segBox3(x0, y0, z0, x1, y1, z1, b) {
  let t0 = 0, t1 = 1;
  const o = [x0, y0, z0], d = [x1 - x0, y1 - y0, z1 - z0], mn = [b.x - b.hx, -1, b.z - b.hz], mx = [b.x + b.hx, b.h, b.z + b.hz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return -1; continue; }
    let ta = (mn[i] - o[i]) / d[i], tb = (mx[i] - o[i]) / d[i];
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
    if (t0 > t1) return -1;
  }
  return t0;
}
function clearSight(st, x0, y0, z0, x1, y1, z1) { for (const b of st.boxes) if (segBox3(x0, y0, z0, x1, y1, z1, b) >= 0) return false; return true; }
function eyeOf(e) { return [e.x, e.y + EGG.eye, e.z]; }
function chestOf(e) { return [e.x, e.y + 0.85, e.z]; }
function sees(st, a, b) { const p = eyeOf(a), q = chestOf(b); return clearSight(st, p[0], p[1], p[2], q[0], q[1], q[2]) || clearSight(st, p[0], p[1], p[2], b.x, b.y + EGG.eye, b.z); }

function newMatch(li) {
  const L = TABLES[li];
  const st = { li, L, rnd: rng(L.seed), t: 0, over: false, won: false, winner: null, events: [], gone: [], shots: [], eggs: [], nextId: 1,
    boxes: LAYOUTS[L.layout].map(([x, z, look, rot]) => { const s = COVER_SIZE[look]; return { x, z, look, rot: !!rot, hx: rot ? s.hz : s.hx, hz: rot ? s.hx : s.hz, h: s.h }; }),
    pickups: PICKUPS.map(([x, z]) => ({ x, z, on: true, t: 0 })) };
  st.covers = [];
  for (const b of st.boxes) for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = b.x + sx * (b.hx + 0.75), z = b.z + sz * (b.hz + 0.75);
    if (Math.abs(x) < ARENA.hw - 0.6 && Math.abs(z) < ARENA.hw - 0.6 && !st.boxes.some((o) => Math.abs(x - o.x) < o.hx + 0.45 && Math.abs(z - o.z) < o.hz + 0.45)) st.covers.push({ x, z });
  }
  st.eggs.push(makeEgg(st, "You", false));
  for (let i = 0; i < L.bots; i++) st.eggs.push(makeEgg(st, NAMES[i], true));
  st.eggs.forEach((e, i) => placeEgg(st, e, SPAWNS[(i * 3) % SPAWNS.length]));
  for (const e of st.eggs) e.inv = 0;
  return st;
}
function makeEgg(st, name, bot) {
  return { id: st.nextId++, name, bot, x: 0, z: 0, y: 0, vy: 0, ground: true, yaw: 0, pitch: 0, hp: EGG.hp, ammo: bot ? BOT_GUN.mag : GUN.mag, reloadT: 0, fireCd: 0,
    alive: true, respawnT: 0, inv: 0, score: 0, deaths: 0, by: null, hurtT: 0, target: null, seeT: 0, scanT: 0, goal: null, goalT: 0, strafe: 1, strafeT: 0, stuckT: 0, act: null };
}
function placeEgg(st, e, at) {
  e.x = at[0]; e.z = at[1]; e.y = 0; e.vy = 0; e.hp = EGG.hp; e.alive = true; e.inv = EGG.inv;
  e.ammo = e.bot ? BOT_GUN.mag : GUN.mag; e.reloadT = 0; e.fireCd = 0.4; e.target = null; e.seeT = 0; e.goal = null;
  e.yaw = yawOf(-e.x, -e.z); e.pitch = 0;
}
/** Respawn where the nearest living rival is furthest away (a little luck among the best three). */
function respawn(st, e) {
  const scored = SPAWNS.map((p) => { let m = 99; for (const o of st.eggs) if (o !== e && o.alive) m = Math.min(m, Math.hypot(o.x - p[0], o.z - p[1])); return { p, m }; }).sort((a, b) => b.m - a.m);
  placeEgg(st, e, scored[Math.floor(st.rnd() * 3)].p);
  st.events.push({ e: "spawn", id: e.id, you: !e.bot });
}

function moveEgg(st, e, vx, vz, jump, dt) {
  e.x += vx * dt; e.z += vz * dt;
  if (jump && e.ground) { e.vy = EGG.jump; e.ground = false; st.events.push({ e: "jump", id: e.id, you: !e.bot }); }
  e.vy -= EGG.gravity * dt; e.y += e.vy * dt;
  let floor = 0;
  for (const b of st.boxes) {
    const cx = clamp(e.x, b.x - b.hx, b.x + b.hx), cz = clamp(e.z, b.z - b.hz, b.z + b.hz);
    if ((e.x - cx) * (e.x - cx) + (e.z - cz) * (e.z - cz) >= EGG.r * EGG.r * 0.8) continue;
    if (e.y >= b.h - 0.25) floor = Math.max(floor, b.h);
    else pushOut(e, EGG.r, b);
  }
  if (e.y <= floor) { e.y = floor; e.vy = 0; e.ground = true; } else e.ground = e.y - floor < 0.02;
  e.x = clamp(e.x, -ARENA.hw + EGG.r, ARENA.hw - EGG.r); e.z = clamp(e.z, -ARENA.hw + EGG.r, ARENA.hw - EGG.r);
}

function fire(st, e, dir) {
  const p = eyeOf(e);
  const sp = GUN.speed;
  st.shots.push({ id: st.nextId++, owner: e.id, you: !e.bot, x: p[0] + dir[0] * 0.5, y: p[1] - 0.12 + dir[1] * 0.5, z: p[2] + dir[2] * 0.5, vx: dir[0] * sp, vy: dir[1] * sp, vz: dir[2] * sp, life: 0.9, dmg: e.bot ? st.L.dmg : GUN.dmg, act: null, look: null });
  e.ammo--; e.fireCd = e.bot ? BOT_GUN.fire : GUN.fire;
  st.events.push({ e: "fire", id: e.id, you: !e.bot });
  if (e.ammo <= 0) startReload(st, e);
}
function startReload(st, e) { if (e.reloadT > 0) return; const full = e.bot ? BOT_GUN.mag : GUN.mag; if (e.ammo >= full) return; e.reloadT = e.bot ? BOT_GUN.reload : GUN.reload; st.events.push({ e: "reload", id: e.id, you: !e.bot }); }
/** The player's shot: along the view, nudged onto an egg within a few degrees that it can see. */
function playerAim(st, e) {
  const d = lookDir(e.yaw, e.pitch), p = eyeOf(e);
  let best = null, ba = GUN.assist;
  for (const o of st.eggs) {
    if (o === e || !o.alive) continue;
    const c = chestOf(o), v = [c[0] - p[0], c[1] - p[1], c[2] - p[2]], l = Math.hypot(v[0], v[1], v[2]);
    if (l > 30) continue;
    const a = Math.acos(clamp((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l, -1, 1)) / DEG;
    if (a < ba && clearSight(st, p[0], p[1], p[2], c[0], c[1], c[2])) { ba = a; best = [v[0] / l, v[1] / l, v[2] / l]; }
  }
  return best || d;
}
function hurtEgg(st, e, d, by) {
  if (!e.alive || e.inv > 0) return;
  e.hp -= d; e.by = by; e.hurtT = 2;
  st.events.push({ e: "hit", id: e.id, d, you: !e.bot, byYou: by && !by.bot, x: e.x, y: e.y + 1, z: e.z });
  if (e.hp > 0) return;
  e.alive = false; e.hp = 0; e.respawnT = EGG.respawn; e.deaths++;
  if (by && by !== e) by.score++;
  st.events.push({ e: "crack", id: e.id, name: e.name, by: by ? by.name : "", byYou: by && !by.bot, you: !e.bot, x: e.x, y: e.y, z: e.z });
  if (by && by.score >= st.L.target) endMatch(st, by);
}
function endMatch(st, w) {
  if (st.over) return;
  st.over = true; st.winner = w; st.won = !!w && !w.bot;
  st.events.push({ e: "end", won: st.won, name: w ? w.name : "" });
}
function stepShots(st, dt) {
  for (let i = st.shots.length - 1; i >= 0; i--) {
    const s = st.shots[i];
    const n = Math.max(1, Math.ceil(GUN.speed * dt / 0.3));
    let dead = false;
    s.life -= dt;
    for (let k = 0; k < n && !dead; k++) {
      s.x += s.vx * dt / n; s.y += s.vy * dt / n; s.z += s.vz * dt / n;
      if (s.y <= 0 || Math.abs(s.x) > ARENA.hw + 2 || Math.abs(s.z) > ARENA.hw + 2) { dead = true; st.events.push({ e: "splat", x: s.x, y: Math.max(0.02, s.y), z: s.z }); break; }
      for (const b of st.boxes) if (Math.abs(s.x - b.x) < b.hx && Math.abs(s.z - b.z) < b.hz && s.y < b.h) { dead = true; st.events.push({ e: "splat", x: s.x, y: s.y, z: s.z }); break; }
      if (dead) break;
      for (const e of st.eggs) {
        if (!e.alive || e.id === s.owner) continue;
        if (s.y < e.y + 0.05 || s.y > e.y + EGG.h) continue;
        const hr = EGG.r * (s.y > e.y + 1.1 ? 0.8 : 1);
        if ((s.x - e.x) * (s.x - e.x) + (s.z - e.z) * (s.z - e.z) < hr * hr) { dead = true; hurtEgg(st, e, s.dmg, st.eggs.find((o) => o.id === s.owner) || null); break; }
      }
    }
    if (dead || s.life <= 0) { st.shots.splice(i, 1); st.gone.push(s); }
  }
}

// ---- bots ----
function pickTarget(st, b) {
  let best = null, bd = 26;
  for (const o of st.eggs) {
    if (o === b || !o.alive) continue;
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (d >= bd) continue;
    const ahead = Math.abs(wrapDeg(yawOf(o.x - b.x, o.z - b.z) - b.yaw)) < 75 || (b.by === o && b.hurtT > 0) || d < 4;
    if (!ahead || !sees(st, b, o)) continue;
    best = o; bd = d;
  }
  return best;
}
function coverFrom(st, b, T) {
  let best = null, bd = 11;
  const p = eyeOf(T);
  for (const c of st.covers) {
    const d = Math.hypot(c.x - b.x, c.z - b.z);
    if (d >= bd) continue;
    if (clearSight(st, p[0], p[1], p[2], c.x, 0.9, c.z)) continue;
    best = c; bd = d;
  }
  return best;
}
function walkDir(st, b, gx, gz) {
  const dx = gx - b.x, dz = gz - b.z, d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d, d];
}
function stepBot(st, b, dt) {
  const L = st.L;
  b.scanT -= dt;
  if (b.scanT <= 0) { b.scanT = 0.2; const t = pickTarget(st, b); if (t !== b.target) { b.target = t; b.seeT = 0; } }
  const T = b.target && b.target.alive ? b.target : null;
  let mx = 0, mz = 0, jump = false;
  b.strafeT -= dt;
  if (b.strafeT <= 0) { b.strafe = st.rnd() < 0.5 ? -1 : 1; b.strafeT = 0.7 + st.rnd() * 1.1; }
  if (T) {
    const dx = T.x - b.x, dz = T.z - b.z, d = Math.hypot(dx, dz) || 1;
    b.yaw = turnTo(b.yaw, yawOf(dx, dz), 240 * dt);
    b.pitch = Math.atan2(T.y + 0.85 - (b.y + EGG.eye), d) / DEG;
    b.seeT += dt;
    const hide = b.hp < 40 || b.reloadT > 0 ? coverFrom(st, b, T) : null;
    if (hide) { const w = walkDir(st, b, hide.x, hide.z); if (w[2] > 0.3) { mx = w[0]; mz = w[1]; } }
    else {
      mx = -dz / d * b.strafe; mz = dx / d * b.strafe;
      if (d > 13) { mx += dx / d; mz += dz / d; } else if (d < 5) { mx -= dx / d * 0.8; mz -= dz / d * 0.8; }
      if (st.rnd() < dt * 0.25) jump = true;
    }
    const off = Math.abs(wrapDeg(yawOf(dx, dz) - b.yaw));
    if (b.seeT > L.react && b.reloadT <= 0 && b.fireCd <= 0 && b.ammo > 0 && off < 12) {
      // Aim error: a little wobble in heading and height, worse at range and on the move.
      const err = L.aimErr * (1 + d / 25);
      const ya = b.yaw + (st.rnd() + st.rnd() - 1) * err, pa = b.pitch + (st.rnd() + st.rnd() - 1) * err * 0.6;
      fire(st, b, lookDir(ya, pa));
    }
    if (!sees(st, b, T)) { b.target = null; b.goal = { x: T.x, z: T.z }; b.goalT = 4; }
  } else {
    b.seeT = 0;
    if (b.reloadT <= 0 && b.ammo < BOT_GUN.mag * 0.5) startReload(st, b);
    b.goalT -= dt;
    if (b.hp < 70) { const pk = st.pickups.filter((p) => p.on).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0]; if (pk) { b.goal = { x: pk.x, z: pk.z }; b.goalT = 3; } }
    if (!b.goal || b.goalT <= 0 || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 0.8) {
      const pts = st.covers.length ? st.covers : [{ x: 0, z: 0 }];
      const c = pts[Math.floor(st.rnd() * pts.length)];
      b.goal = { x: c.x, z: c.z }; b.goalT = 6;
    }
    const w = walkDir(st, b, b.goal.x, b.goal.z);
    mx = w[0]; mz = w[1];
    b.yaw = turnTo(b.yaw, yawOf(mx, mz), 200 * dt); b.pitch = 0;
  }
  const m = Math.hypot(mx, mz);
  if (m > 1) { mx /= m; mz /= m; }
  b.moving = m > 0.1;
  const x0 = b.x, z0 = b.z;
  moveEgg(st, b, mx * EGG.botSpeed, mz * EGG.botSpeed, jump, dt);
  // Stuck on cover: hop, slide the other way and pick another goal.
  if (m > 0.3 && Math.hypot(b.x - x0, b.z - z0) < EGG.botSpeed * dt * 0.25) { b.stuckT += dt; if (b.stuckT > 0.4) { b.stuckT = 0; b.strafe = -b.strafe; b.goal = null; if (b.ground) moveEgg(st, b, 0, 0, true, 0); } }
  else b.stuckT = 0;
}

/** One step. inp = { mx, my (left stick), yaw, pitch (the view), fire (held), jump, reload (pressed) } or null. */
function stepMatch(st, dt, inp) {
  if (st.over) return;
  st.t += dt;
  for (const e of st.eggs) {
    if (e.fireCd > 0) e.fireCd -= dt;
    if (e.inv > 0) e.inv -= dt;
    if (e.hurtT > 0) e.hurtT -= dt;
    if (e.reloadT > 0) { e.reloadT -= dt; if (e.reloadT <= 0) { e.reloadT = 0; e.ammo = e.bot ? BOT_GUN.mag : GUN.mag; st.events.push({ e: "reloaded", id: e.id, you: !e.bot }); } }
    if (!e.alive) { e.respawnT -= dt; if (e.respawnT <= 0) respawn(st, e); continue; }
    if (e.bot) { stepBot(st, e, dt); continue; }
    const i = inp || { mx: 0, my: 0, yaw: e.yaw, pitch: e.pitch, fire: false, jump: false, reload: false };
    e.yaw = i.yaw; e.pitch = i.pitch;
    const fx = Math.sin(e.yaw * DEG), fz = Math.cos(e.yaw * DEG);
    let vx = fx * i.my - fz * i.mx, vz = fz * i.my + fx * i.mx;
    const m = Math.hypot(vx, vz); if (m > 1) { vx /= m; vz /= m; }
    moveEgg(st, e, vx * EGG.speed, vz * EGG.speed, !!i.jump, dt);
    if (i.reload) startReload(st, e);
    if (i.fire && e.fireCd <= 0 && e.reloadT <= 0 && e.ammo > 0) fire(st, e, playerAim(st, e));
    e.moving = m > 0.05;
  }
  // Eggs don't overlap.
  for (let a = 0; a < st.eggs.length; a++) for (let b = a + 1; b < st.eggs.length; b++) {
    const p = st.eggs[a], q = st.eggs[b];
    if (!p.alive || !q.alive || Math.abs(p.y - q.y) > 1.2) continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), rr = EGG.r * 2;
    if (d < rr && d > 1e-4) { const k = (rr - d) / d * 0.5; p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k; }
  }
  // Strawberries heal.
  for (const pk of st.pickups) {
    if (!pk.on) { pk.t -= dt; if (pk.t <= 0) { pk.on = true; st.events.push({ e: "berry", x: pk.x, z: pk.z }); } continue; }
    for (const e of st.eggs) {
      if (!e.alive || e.hp >= EGG.hp || Math.hypot(e.x - pk.x, e.z - pk.z) > 0.9 || e.y > 0.5) continue;
      e.hp = Math.min(EGG.hp, e.hp + 40); pk.on = false; pk.t = 12;
      st.events.push({ e: "heal", id: e.id, you: !e.bot, x: pk.x, z: pk.z });
      break;
    }
  }
  stepShots(st, dt);
  if (!st.over && st.t >= st.L.time) {
    const top = st.eggs.slice().sort((a, b) => b.score - a.score);
    endMatch(st, top[0].score > top[1].score ? top[0] : null);
  }
}
`;

export const YOLK_MATCH_SOURCE = `// Yolk match: plays one table. Left thumb walks, drag on the right to look (the Player's
// First-person controls), FIRE shoots, JUMP hops, R reloads. First egg to the target cracks wins.
${ACTION_JS}
${YOLK_CORE}
${PROGRESS_JS}
const LOOK_SPEED = GUN.look;
const CLOTHS = ${JSON.stringify(TABLES.map((t) => t.cloth))};

function grab(self, game, name) {
  const pool = self.pool[name] || (self.pool[name] = []);
  const a = pool.pop() || game.spawn(name, [0, -60, 0]);
  if (a) a.show();
  return a;
}
function release(self, name, a) { if (!a) return; a.hide(); a.setPosition(0, -60, 0); (self.pool[name] || (self.pool[name] = [])).push(a); }
function clock(t) { const s = Math.max(0, Math.ceil(t)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function feed(self, game, text) { self.feedLines.unshift(text); self.feedLines.length = Math.min(self.feedLines.length, 3); game.set("feed", self.feedLines.join("\\n")); self.feedT = 4; }
function scoreLine(st) {
  const you = st.eggs[0];
  const best = st.eggs.slice(1).sort((a, b) => b.score - a.score)[0];
  return "You " + you.score + "  ·  " + best.name + " " + best.score + "  ·  first to " + st.L.target;
}

function react(self, game, ev) {
  const st = self.match, you = st.eggs[0];
  switch (ev.e) {
    case "fire":
      if (ev.you) { game.sound("pop", 0.35); game.shake(0.04, 0.06); if (self.muzzle) { self.muzzle.show(); self.muzzleT = 0.05; } }
      else if (self.near(ev.id) < 12) game.sound("pop", 0.12);
      break;
    case "hit":
      if (ev.you) { game.flash("#FF3B30", 0.15); game.shake(0.15, 0.15); game.vibrate(40); game.sound("hit", 0.6); game.postPulse({ vignette: 0.55, saturation: -0.3 }, 0.35); }
      else {
        const e = st.eggs.find((x) => x.id === ev.id);
        if (e && e.act) e.act.flash("#FFFFFF", 0.08);
        if (ev.byYou) { game.set("hitMark", true); self.hitT = 0.15; game.popText(String(ev.d), [ev.x, ev.y + 0.6, ev.z], { color: "#FFD23C", size: 0.4, life: 0.5 }); game.sound("hit", 0.3); }
      }
      break;
    case "crack":
      game.burst([ev.x, ev.y + 0.9, ev.z], { color: "#FFC93C", color2: "#FF9A3C", count: 30, speed: 5, size: 0.18, gravity: 9 });
      game.burst([ev.x, ev.y + 1.1, ev.z], { color: "#FFFFFF", color2: "#F2E6D0", count: 18, speed: 4, size: 0.14, shape: "square", gravity: 9 });
      game.sound("smash", ev.you || ev.byYou ? 0.9 : 0.4);
      if (ev.byYou) { game.popText("CRACKED " + ev.name.toUpperCase() + "!", [ev.x, ev.y + 2, ev.z], { color: "#FFD23C", size: 0.7, life: 1 }); game.sound("combo", 0.7); game.vibrate(60); feed(self, game, "You cracked " + ev.name); }
      else if (ev.you) { game.flash("#FF2A2A", 0.4); game.set("killer", ev.by || "a fall"); game.set("dead", true); game.slowMotion(0.4, 0.6); feed(self, game, ev.by + " cracked you"); }
      else feed(self, game, ev.by + " cracked " + ev.name);
      game.set("scoreLine", scoreLine(st)); game.set("myScore", you.score);
      break;
    case "spawn": if (ev.you) { game.set("dead", false); game.set("hp", EGG.hp); game.sound("whoosh", 0.5); if (self.fp && self.fp.setLook) self.fp.setLook(you.yaw, 0); self.yaw = you.yaw; self.pitch = 0; } break;
    case "reload": if (ev.you) { game.set("reloading", true); game.sound("click", 0.5); } break;
    case "reloaded": if (ev.you) { game.set("reloading", false); game.sound("place", 0.5); } break;
    case "jump": if (ev.you) game.sound("jump", 0.35); break;
    case "splat": if (self.splatBudget > 0) { self.splatBudget--; game.burst([ev.x, ev.y, ev.z], { color: "#FFC93C", count: 5, speed: 1.5, size: 0.1, life: 0.3 }); } break;
    case "heal": if (ev.you) { game.popText("+40", [ev.x, 1.4, ev.z], { color: "#7CFF6B", size: 0.6 }); game.sound("point", 0.6); } break;
    case "berry": break;
    case "end":
      game.set("feed", ev.won ? "You win!" : ev.name ? ev.name + " wins" : "Time!");
      if (ev.won) { game.sound("cheer", 1); game.postPulse({ bloom: 1.2 }, 1.2); } else game.sound("over", 0.8);
      break;
  }
}

function finish(self, game) {
  self.ended = true;
  const st = self.match, you = st.eggs[0], table = st.li + 1;
  game.showControls(false);
  if (self.fp && self.fp.controlsOn) self.fp.controlsOn(false);
  game.set("won", st.won); game.set("dead", false);
  if (st.won) {
    const stars = you.deaths <= 2 ? 3 : you.deaths <= 5 ? 2 : 1;
    const best = recordLevel(game, table, stars, 1000 - you.deaths * 10 + Math.max(0, Math.round(st.L.time - st.t)) / 1000, you.score + " cracks · cracked " + you.deaths + "×", false);
    game.set("resultTitle", stars === 3 ? "Hard-boiled!" : "You win!");
    game.set("resultStars", starLine(stars));
    game.set("resultLine1", you.score + " cracks · cracked " + you.deaths + "× · " + clock(st.t) + (best ? " · new best!" : ""));
    game.set("resultLine2", "Stars: cracked at most 2× ★★★ · 5× ★★");
    game.set("canNext", table < TABLES.length);
  } else {
    const d = readProgress(game);
    while (d.s.length < table) { d.s.push(0); d.b.push(""); d.v.push(null); }
    if (!(Number(d.s[table - 1]) > 0) && you.score > Number(d.v[table - 1] || 0)) { d.v[table - 1] = you.score; d.b[table - 1] = "Best: " + you.score + " cracks"; game.set("progress", JSON.stringify(d)); }
    game.set("resultTitle", st.winner ? st.winner.name + " wins" : "Time's up");
    game.set("resultStars", starLine(0));
    game.set("resultLine1", "You: " + you.score + " cracks · cracked " + you.deaths + "×");
    game.set("resultLine2", "Hide behind boxes to reload · strawberries heal");
    game.set("canNext", false);
  }
  game.wait(1.6, () => game.showScreen("Results"));
}

behaviour("Yolk match", {
  settings: {},
  start(me, game) {
    const li = Math.max(0, Math.min(TABLES.length - 1, Math.floor(Number(game.get("level") || 1)) - 1));
    const st = this.match = newMatch(li);
    this.pool = {}; this.ended = false; this.feedLines = []; this.feedT = 0; this.hitT = 0; this.muzzleT = 0; this.splatBudget = 0;
    this.player = game.find("Player"); this.cam = game.find("Camera"); this.muzzle = game.find("Muzzle flash");
    this.fp = this.player && this.player.setLook ? this.player : null;
    const you = st.eggs[0];
    this.yaw = you.yaw; this.pitch = 0;
    if (this.fp) this.fp.setLook(you.yaw, 0);
    // In a game feed's preview your egg plays as a bot (stepBot) and the view follows its eyes; no controls.
    this.feedMode = (game.feed && game.feed.mode) || null;
    if (this.feedMode === "preview") {
      you.bot = true;
      if (this.fp && this.fp.controlsOn) this.fp.controlsOn(false);
      game.showControls(false);
    }
    this.near = (id) => { const e = st.eggs.find((x) => x.id === id); return e ? Math.hypot(e.x - you.x, e.z - you.z) : 99; };
    for (const a of game.byTag("cloth-a")) a.setColor(CLOTHS[li][0]);
    for (const a of game.byTag("cloth-b")) a.setColor(CLOTHS[li][1]);
    // Cover pieces for this table, from the hidden templates.
    const LOOKS = { cereal: "Cereal box", milk: "Milk carton", can: "Can", toast: "Toast", butter: "Butter" };
    for (const b of st.boxes) { const a = game.spawn(LOOKS[b.look], [b.x, 0, b.z]); if (a) { a.show(); a.setPosition(b.x, 0, b.z); a.setRotation(0, b.rot ? 90 : 0, 0); } }
    st.eggs.forEach((e, i) => { if (i > 0) { e.act = game.find("Egg " + i); if (e.act) e.act.show(); } });
    for (let i = st.eggs.length; i <= 5; i++) { const a = game.find("Egg " + i); if (a) a.hide(); }
    this.berries = st.pickups.map((p, i) => game.find("Strawberry " + (i + 1)));
    if (this.muzzle) this.muzzle.hide();
    game.set("tableName", (li + 1) + " · " + st.L.name); game.set("target", st.L.target);
    game.set("hp", EGG.hp); game.set("ammo", GUN.mag); game.set("mag", GUN.mag); game.set("reloading", false); game.set("dead", false); game.set("hitMark", false);
    game.set("scoreLine", scoreLine(st)); game.set("myScore", 0); game.set("clock", clock(st.L.time)); game.set("feed", "First to " + st.L.target + " cracks wins!");
    game.set("won", false); game.set("canNext", false);
    this.feedT = 3;
  },
  update(me, game, dt) {
    const st = this.match;
    if (this.ended) return;
    this.splatBudget = Math.min(6, this.splatBudget + dt * 20);
    const you = st.eggs[0];
    if (this.feedMode === "preview") {
      // The preview: no touches; your bot egg moves in stepMatch and the view looks where it looks.
      stepMatch(st, dt, null);
      this.yaw = you.yaw; this.pitch = you.pitch;
      if (this.fp) this.fp.setLook(you.yaw, you.pitch);
    } else {
      const stick = game.joystick("fp-move", { side: "left", radius: 54 });
      const fireB = game.touchButton("fire", { x: 0.8, y: 0.7, radius: 44, label: "FIRE", color: "#FF5A4F" });
      const jumpB = game.touchButton("jump", { x: 0.9, y: 0.84, radius: 30, label: "⤒", color: "#3D8BFF" });
      const reloadB = game.touchButton("reload", { x: 0.66, y: 0.84, radius: 26, label: "R", color: "#FFD23C" });
      // The view: the Player's First-person controls turn it; without them (a bare play test) the drag does.
      if (this.fp && typeof this.fp.lookYaw === "number") { this.yaw = this.fp.lookYaw; this.pitch = this.fp.lookPitch; }
      else {
        const pad = game.lookPad("fp-look", { side: "right" });
        if (pad.dx || pad.dy) { this.yaw = wrapDeg(this.yaw - pad.dx * LOOK_SPEED); this.pitch = clamp(this.pitch - pad.dy * LOOK_SPEED, -60, 60); }
      }
      stepMatch(st, dt, you.alive ? { mx: stick.x, my: stick.y, yaw: this.yaw, pitch: this.pitch, fire: fireB.held, jump: jumpB.pressed, reload: reloadB.pressed } : null);
    }
    // Where everything is.
    if (this.player) this.player.setPosition(you.x, you.y, you.z);
    if (this.cam && !(this.fp && typeof this.fp.lookYaw === "number")) {
      this.cam.setPosition(you.x, you.y + EGG.eye, you.z);
      this.cam.setRotation(this.pitch, this.yaw + 180, 0);
    }
    for (const e of st.eggs) {
      if (!e.act) continue;
      if (!e.alive) { e.act.hide(); continue; }
      e.act.show();
      const bob = e.moving === false ? 0 : Math.abs(Math.sin(st.t * 10 + e.id)) * 0.06;
      e.act.setPosition(e.x, e.y + bob, e.z);
      e.act.setRotation(0, e.yaw, 0);
      e.act.setOpacity(e.inv > 0 && Math.floor(st.t * 10) % 2 ? 0.5 : 1);
    }
    for (const s of st.shots) {
      if (!s.act) { s.look = s.you ? "Yolk shot" : "Bot shot"; s.act = grab(this, game, s.look); }
      if (s.act) s.act.setPosition(s.x, s.y, s.z);
    }
    st.pickups.forEach((p, i) => { const a = this.berries[i]; if (!a) return; if (p.on) { a.show(); a.setPosition(p.x, 0.25 + Math.sin(st.t * 3 + i) * 0.1, p.z); a.setRotation(0, st.t * 90, 0); } else a.hide(); });
    for (const g of st.gone) if (g.act) { release(this, g.look, g.act); g.act = null; }
    st.gone.length = 0;
    for (const ev of st.events) react(this, game, ev);
    st.events.length = 0;
    if (this.muzzleT > 0) { this.muzzleT -= dt; if (this.muzzleT <= 0 && this.muzzle) this.muzzle.hide(); }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) game.set("hitMark", false); }
    if (this.feedT > 0) { this.feedT -= dt; if (this.feedT <= 0) { this.feedLines = []; game.set("feed", ""); } }
    if (you.ammo !== this.shownAmmo) { this.shownAmmo = you.ammo; game.set("ammo", you.ammo); }
    const hp = Math.max(0, Math.ceil(you.hp));
    if (hp !== this.shownHp) { this.shownHp = hp; game.set("hp", hp); }
    const c = you.alive ? clock(st.L.time - st.t) : "back in " + Math.ceil(you.respawnT);
    if (c !== this.shownClock) { this.shownClock = c; game.set("clock", c); }
    if (st.over) finish(this, game);
  },
});
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.3, bloomThreshold: 0.8, vignette: 0.3, saturation: 1.12, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.2 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFC93C', dim: '#FFE9C9', panel: 'rgba(60,30,10,0.86)', gold: '#FFC93C' };

/** A library model standing on `at`, `height` metres tall. */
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

/** An egg with a hat in its colour, eyes and a little yolk blaster (faces +Z). */
function egg(name: string, color: string, pos: Vec3, about: string): SceneObject[] {
  const g = newObject('group', name, pos);
  g.about = about;
  g.tags = ['egg'];
  const parts = [
    child(prim(`${name} shell`, 'sphere', [0, 0.78, 0], [0.84, 1.2, 0.84], '#FFF6E6', { gloss: 0.7, shadows: true }), g),
    child(prim(`${name} hat`, 'cylinder', [0, 1.36, 0], [0.62, 0.16, 0.62], color, { shadows: true }), g),
    child(prim(`${name} hat top`, 'sphere', [0, 1.44, 0], [0.42, 0.22, 0.42], color), g),
    child(prim(`${name} eye L`, 'sphere', [-0.13, 0.98, 0.36], [0.14, 0.18, 0.08], '#1A1A22'), g),
    child(prim(`${name} eye R`, 'sphere', [0.13, 0.98, 0.36], [0.14, 0.18, 0.08], '#1A1A22'), g),
    child(prim(`${name} cheek`, 'box', [0, 0.82, 0.39], [0.32, 0.04, 0.04], '#FF9A8A'), g),
    child(prim(`${name} blaster`, 'box', [0.36, 0.72, 0.36], [0.16, 0.18, 0.5], color, { shadows: true }), g),
    child(prim(`${name} blaster tip`, 'cylinder', [0.36, 0.74, 0.64], [0.12, 0.12, 0.12], '#FFC93C', { rot: [90, 0, 0], emissive: '#7A5A00' }), g),
  ];
  return [g, ...parts];
}

function coverTemplates(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  const t = (o: SceneObject, about: string) => { out.push(hidden(o, about, ['cover'])); o.position = [0, -60, 0]; return o; };
  t(libModel(p, 'shop-cereal-3d', 'Cereal box', [0, 0, 0], COVER_SIZE.cereal.h), 'a giant cereal box: tall cover (placed per table by the script).');
  t(libModel(p, 'shop-milk-3d', 'Milk carton', [0, 0, 0], COVER_SIZE.milk.h), 'a giant milk carton: tall cover.');
  t(libModel(p, 'shop-can-3d', 'Can', [0, 0, 0], COVER_SIZE.can.h), 'a giant can: cover about eye high.');
  const toast = newObject('group', 'Toast', [0, 0, 0]);
  out.push(hidden(toast, 'a slice of toast standing up: tall thin cover.', ['cover']));
  out.push(
    child(prim('Toast crust', 'box', [0, 0.95, 0], [1.8, 1.9, 0.4], '#9A5A22', { shadows: true, gloss: 0.1 }), toast),
    child(prim('Toast face', 'box', [0, 0.95, 0], [1.62, 1.72, 0.42], '#E8B864', { gloss: 0.1 }), toast),
    child(prim('Toast top', 'sphere', [0, 1.8, 0], [1.7, 0.5, 0.4], '#9A5A22', { shadows: true }), toast),
  );
  const butter = newObject('group', 'Butter', [0, 0, 0]);
  out.push(hidden(butter, 'a butter block: low cover you can jump on.', ['cover']));
  out.push(
    child(prim('Butter block', 'box', [0, 0.4, 0], [1.6, 0.8, 1.0], '#FFE27A', { shadows: true, gloss: 0.6 }), butter),
    child(prim('Butter dish', 'box', [0, 0.03, 0], [1.9, 0.06, 1.3], '#F2F6FF', { gloss: 0.9 }), butter),
  );
  return out;
}

function playScene(p: Project, script: { id: string; name: string }, hudId: string): Scene {
  const s = newScene('Play', '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#FFE2B8', horizon: '#FFF1DC', ambient: '#F2E0C8', sun: '#FFF3DA', sunIntensity: 2.1, shadows: true, fog: true, fogColor: '#FFE9C9', fogStart: 30, fogEnd: 90, exposure: 1.0, toneMapping: 'aces' };
  s.post = { ...POST };
  s.floorY = null; s.gravity = 0; s.transition = 'fade';
  s.about = 'The breakfast table arena. The Yolk match script places this table\'s cover, moves the eggs and the camera, and shoots pooled yolk blasts.';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, EGG.eye, -12];
  cam.camera = { fov: 70, ortho: false, orthoHeight: 8, near: 0.05, far: 140, main: true, clearColor: '#FFE2B8' };
  cam.about = 'Your eyes: the Player\'s First-person controls put it at eye height and turn it with your drag.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF3DA', intensity: 2.1, shadows: true };
  sun.rotation = [-55, 35, 0];
  const hw = ARENA.hw;
  // The tablecloth: 8 × 8 squares, two colours (tinted per table by the script).
  const cloth: SceneObject[] = [];
  const n = 8, w = hw * 2 / n;
  let k = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    k++;
    const a = (r + c) % 2 === 0;
    const t = prim(`Cloth ${k}`, 'box', [-hw + w * (c + 0.5), -0.05, -hw + w * (r + 0.5)], [w, 0.1, w], a ? TABLES[0].cloth[0] : TABLES[0].cloth[1], { gloss: 0.15, batch: true });
    t.tags = [a ? 'cloth-a' : 'cloth-b'];
    cloth.push(t);
  }
  const table = prim('Table', 'box', [0, -0.6, 0], [hw * 2 + 4, 1.0, hw * 2 + 4], '#8A5A30', { gloss: 0.3 });
  table.about = 'The wooden table under the cloth.';
  const rim: SceneObject[] = [
    prim('Rim north', 'box', [0, 0.25, -hw - 0.25], [hw * 2 + 1, 0.5, 0.5], '#C8A27A', { shadows: true }),
    prim('Rim south', 'box', [0, 0.25, hw + 0.25], [hw * 2 + 1, 0.5, 0.5], '#C8A27A', { shadows: true }),
    prim('Rim west', 'box', [-hw - 0.25, 0.25, 0], [0.5, 0.5, hw * 2], '#C8A27A', { shadows: true }),
    prim('Rim east', 'box', [hw + 0.25, 0.25, 0], [0.5, 0.5, hw * 2], '#C8A27A', { shadows: true }),
  ];
  for (const r of rim) r.about = 'The table edge: nobody falls off.';
  // The kitchen far away: a giant mug, a toaster and a fruit bowl for scale.
  const mug = group('Giant mug', [-26, 0, -30], [
    prim('Mug body', 'cylinder', [0, 7, 0], [11, 14, 11], '#3D8BFF', { gloss: 0.8 }),
    prim('Mug coffee', 'cylinder', [0, 13.9, 0], [10, 0.3, 10], '#5A3A1E'),
    prim('Mug handle', 'torus', [6.4, 7, 0], [6, 6, 6], '#3D8BFF', { rot: [90, 0, 0] }),
  ], 'A giant mug in the distance.');
  const toaster = group('Giant toaster', [30, 0, 22], [
    prim('Toaster body', 'box', [0, 7, 0], [16, 14, 9], '#D8DDE6', { gloss: 0.9, metal: 0.6 }),
    prim('Toaster slot', 'box', [0, 14, 0], [10, 0.4, 2], '#2A2A30'),
  ], 'A giant toaster in the distance.');
  const fruit = libModel(p, 'fruit-orange-3d', 'Giant orange', [28, 0, -26], 9, 20);
  fruit.about = 'A giant orange in the distance.';
  const berries: SceneObject[] = PICKUPS.map(([x, z], i) => {
    const b = libModel(p, 'fruit-strawberry-3d', `Strawberry ${i + 1}`, [x, 0.25, z], 0.6);
    b.about = 'A strawberry: walk over it to heal 40 (back after 12 s).';
    b.tags = ['pickup'];
    return b;
  });
  const eggs: SceneObject[] = [];
  for (let i = 1; i <= 5; i++) eggs.push(...egg(`Egg ${i}`, ['#3D8BFF', '#FF5A4F', '#7BD35A', '#B07CFF', '#FF9A3C'][i - 1], [SPAWNS[i][0], 0, SPAWNS[i][1]], `${NAMES[i - 1]}, a bot egg: roams, takes cover, shoots whoever it sees.`));
  // You: an invisible body with the First-person controls built-in, and a blaster held in front of the camera.
  const player = newObject('group', 'Player', [0, 0, -12]);
  player.about = 'You. First-person controls turn the view and hold the camera at your eyes; the Yolk match script walks you so you bump into cover.';
  player.tags = ['player'];
  player.behaviours = [newBehaviour('builtin', 'firstPerson', 'First-person controls', { speed: 0, lookSpeed: GUN.look, eyeHeight: EGG.eye, pitchLimit: 60, jump: false, bob: 0, invertY: false, camera: '' })];
  const blaster = [
    child(prim('Blaster', 'box', [0.24, -0.24, -0.55], [0.14, 0.16, 0.5], '#FFC93C', { gloss: 0.6 }), cam),
    child(prim('Blaster grip', 'box', [0.24, -0.34, -0.42], [0.1, 0.18, 0.1], '#9A5A22'), cam),
    child(prim('Blaster barrel', 'cylinder', [0.24, -0.21, -0.82], [0.1, 0.12, 0.1], '#FF9A3C', { rot: [90, 0, 0] }), cam),
    child(prim('Muzzle flash', 'sphere', [0.24, -0.21, -0.92], [0.2, 0.2, 0.2], '#FFE27A', { emissive: '#FFC93C', unlit: true }), cam),
  ];
  for (const b of blaster) b.about = 'Your yolk blaster, held in front of the camera.';
  const shots = [
    hidden(prim('Yolk shot', 'sphere', [0, 0, 0], [0.16, 0.16, 0.16], '#FFC93C', { emissive: '#FFB000', unlit: true, batch: true }), 'your yolk blast (pooled).', ['shot']),
    hidden(prim('Bot shot', 'sphere', [0, 0, 0], [0.16, 0.16, 0.16], '#FF6A4F', { emissive: '#FF3B30', unlit: true, batch: true }), 'a bot egg\'s blast (pooled).', ['shot']),
  ];
  const run = newObject('group', 'Match', [0, 0, 0]);
  run.about = 'Runs the match: the Yolk match script.';
  run.behaviours = [newBehaviour('script', script.id, script.name, {})];
  s.objects.push(table, ...cloth, ...rim, ...mug, ...toaster, fruit, ...berries, ...coverTemplates(p), ...eggs, player, ...blaster, ...shots, run);
  s.hud = [hudId];
  s.rules = [
    saveProgressRule(),
    rule('Low health', 'match', [when('varCompare', { name: 'hp', op: 'lte', value: 30 }), when('varCompare', { name: 'hp', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.6, saturation: -0.35, seconds: 0.8 })], 'Low on health: the screen darkens at the edges.'),
  ];
  return s;
}

export function yolkBattleProject(): Project {
  const p = newProject('Yolk Battle', '3d');
  p.example = 'yolkbattle';
  p.settings.ui = { theme: 'arcade', primary: '#FF9A3C', accent: '#FFC93C', text: '#FFFFFF', panel: 'rgba(60,30,10,0.9)', radius: 14 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('tableName', ''), newVariable('target', 8), newVariable('hp', EGG.hp), newVariable('ammo', GUN.mag), newVariable('mag', GUN.mag),
    newVariable('reloading', false), newVariable('dead', false), newVariable('killer', ''), newVariable('hitMark', false),
    newVariable('scoreLine', ''), newVariable('myScore', 0), newVariable('clock', ''), newVariable('feed', ''),
  ];
  const script = newScript('Yolk match', 'developer', YOLK_MATCH_SOURCE);
  script.steps = [
    'Place this table\'s cover (cereal boxes, milk cartons, cans, toast, butter) and put every egg on its spawn point.',
    'Left thumb: walk relative to the view. Drag on the right: look (the Player\'s First-person controls). FIRE shoots, JUMP hops, R reloads; 12 shots then a reload.',
    'Bot eggs roam, shoot whoever they see (with some wobble), hide behind cover when hurt or reloading, and grab strawberries.',
    'Five hits crack an egg; the shooter scores. Cracked eggs come back after 3 s at the spawn furthest from rivals.',
    'First to the target wins (or the top score when the clock runs out). Stars by how often you were cracked.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each table tile from the saved progress: stars, best line, lock.', 'Tap an open table to play it.'];
  picker.settings = [{ key: 'count', label: 'Tables', value: TABLES.length, min: 1, max: 12, step: 1 }];
  p.scripts = [script, picker];

  const hud = newScreen('Match HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{scoreLine}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{clock}', anchor: 'top', align: 'center', color: '#FFE9C9' }),
    el({ type: 'text', text: '{feed}', anchor: 'top', align: 'center', size: 'small', color: '#FFC93C' }),
    el({ type: 'text', text: '+', anchor: 'center', size: 'big', color: '#FFFFFF', showWhen: { name: 'hitMark', op: 'eq', value: false } }),
    el({ type: 'text', text: '✕', anchor: 'center', size: 'big', color: '#FFD23C', showWhen: { name: 'hitMark', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Cracked by {killer}!', anchor: 'center', size: 'big', color: '#FF7A6A', showWhen: { name: 'dead', op: 'eq', value: true } }),
    el({ type: 'bar', bind: 'hp', max: EGG.hp, anchor: 'bottom', align: 'left', color: '#7CFF6B' }),
    el({ type: 'text', text: '♥ {hp}    🥚 {ammo}/{mag}', anchor: 'bottom', align: 'left', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Reloading…', anchor: 'bottom', align: 'left', size: 'small', color: '#FFC93C', showWhen: { name: 'reloading', op: 'eq', value: true } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{tableName}', anchor: 'center', color: '#FFE9C9' }), el({ type: 'text', text: '{scoreLine}', anchor: 'center', size: 'small', color: '#FFC93C' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Tables', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'YOLK BATTLE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Egg vs egg on the breakfast table', anchor: 'top', color: '#FFC93C' }),
    el({ type: 'text', text: 'Left thumb walks · drag right to aim · FIRE · JUMP · R reloads', anchor: 'bottom', size: 'small', color: '#FFE9C9' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFC93C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  const play = playScene(p, script, hud.id);
  const tiles = levelTiles(TABLES.map((t) => t.name), {
    w: 5.6, h: 2.5, gap: 0.45, cols: 1, center: [0, -0.6], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFC93C', info: '#FFF1DC',
    labelSize: 0.5, starsSize: 0.5, infoSize: 0.32, labelY: 0.55, starsY: -0.3, infoY: -0.85, sub: { color: '#FFE9C9', size: 0.26, y: 0.12 },
  }, lockArt.id, TABLES.map((t) => `${t.bots} bots · first to ${t.target} cracks`));
  const levels = levelsScene('#3A1E0A', 8.2, { ...POST, bloom: 0.3 }, tiles, picker, { count: TABLES.length, playScene: 'Play', tileColor: '#E8464A', doneColor: '#B8363A', lockedColor: '#4A3020', perfectColor: '#C99A1A' }, levelsHudScreen.id);

  // ---- menu: three eggs facing off on the tablecloth ----
  const menu = newScene('Menu', '3d');
  menu.look = 'sunny';
  menu.lookOverrides = { sky: '#FFE2B8', horizon: '#FFF1DC', ambient: '#F2E0C8', sun: '#FFF3DA', sunIntensity: 2.2, shadows: true, fog: true, fogColor: '#FFE9C9', fogStart: 20, fogEnd: 60, exposure: 1.0, toneMapping: 'aces' };
  menu.post = { ...POST, bloom: 0.4, vignette: 0.4 };
  menu.floorY = null; menu.gravity = 0;
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 2.2, 6.5];
  mcam.rotation = [-10, 0, 0];
  mcam.camera = { fov: 55, ortho: false, orthoHeight: 8, near: 0.1, far: 120, main: true, clearColor: '#FFE2B8' };
  const mground = menu.objects.find((o) => o.name === 'Ground')!;
  mground.render!.material = { color: '#E8464A' };
  mground.scale = [60, 0.1, 60];
  mground.physics = undefined;
  const mEggs: SceneObject[] = [];
  [[-1.6, 0.4, 25, '#3D8BFF'], [1.7, -0.4, -30, '#FF5A4F'], [0, -2.2, 0, '#7BD35A']].forEach(([x, z, yaw, c], i) => {
    const parts = egg(`Menu egg ${i + 1}`, c as string, [x as number, 0, z as number], 'An egg on the menu.');
    parts[0].rotation = [0, yaw as number, 0];
    parts[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 1 + i * 0.3 })];
    mEggs.push(...parts);
  });
  const mCereal = libModel(p, 'shop-cereal-3d', 'Menu cereal', [-3.6, 0, -4], 3, 20);
  const mMilk = libModel(p, 'shop-milk-3d', 'Menu milk', [3.8, 0, -5], 2.5, -15);
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: TABLES.length, playScene: 'Play' })];
  menu.objects.push(...mEggs, mCereal, mMilk, counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
