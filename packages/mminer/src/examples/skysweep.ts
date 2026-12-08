/**
 * Sky Sweep: a vertical space shooter in portrait. Drag anywhere to fly your ship (it follows the
 * finger's movement, never sits under it) while it fires on its own. Waves of drones, saucers,
 * fighters, elites and asteroids come down in patterns; elites always drop a power-up (spread
 * shot, shield bubble, coin magnet) and every enemy drops coins. Each of the six sectors ends in a
 * mothership with three phases (fans, aimed bursts with escorts, a spiral) and a health bar.
 * Three lives; stars are the lives you bring home.
 *
 * Built the way a studio user would: every picture is from the asset pack's space set (ships,
 * saucer, drone, fighter, boss, lasers, asteroids, shield bubble, double shot, magnet,
 * spinning coins, the explosion strip, the space background), bullets and stars are batched
 * sprites drawn from pooled templates, the title ship fires with the pooled Shooter built-in, the
 * menus are screens with "Show when" parts and a boss bar, and one developer script runs the
 * battle. The battle itself is a plain simulation (SKY_CORE) that the script draws and the tests
 * play with a bot.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../core/schema';
import { MEDALS_JS, act, animSprite, el, levelGrid, levelSelectRunner, levelSelectScript, packAspect, packImage, pauseScreen, progressVariables, resultsScreen, rule, saveRule, sprite, when, words } from './levelkit';

// ---------- the battle (no engine calls; the tests run this too) ----------

export const SKY_CORE = `// ---- Sky Sweep core: waves, bullets, hits, pickups and the mothership ----
// The play field is x -3.6..3.6, y -7.8..7.8 (portrait), +y up. Enemies come in from the top.
const HALF_W = 3.6, TOP = 7.8, BOTTOM = -7.8;
const SHIP_R = 0.2;          // the ship's hit circle (small: bullets graze the wings)
const SHOT_SPEED = 17, FIRE_EVERY = 0.1, SHOT_R = 0.16;
const KINDS = {
  drone:   { hp: 2,  r: 0.36, value: 10,  coins: 1 },
  saucer:  { hp: 4,  r: 0.45, value: 25,  coins: 1 },
  fighter: { hp: 7,  r: 0.45, value: 40,  coins: 2 },
  elite:   { hp: 16, r: 0.55, value: 120, coins: 3 },
  rock:    { hp: 6,  r: 0.55, value: 15,  coins: 1 },
  pebble:  { hp: 2,  r: 0.3,  value: 5,   coins: 0 },
  boss:    { hp: 200, r: 1.25, value: 2000, coins: 14 },
};
const LEVELS = [
  { name: "Outer Belt",    bossAt: 50, seed: 3,  fire: 0.15, speed: 0.9,  bossHp: 170, tint: "#B8C4FF", mix: { vee: 3, row: 2, col: 2, rocks: 2, sweep: 1 } },
  { name: "Saucer Swarm",  bossAt: 55, seed: 8,  fire: 0.3,  speed: 1.0,  bossHp: 220, tint: "#D0B8FF", mix: { sweep: 3, vee: 2, row: 2, col: 1, rocks: 1 } },
  { name: "Red Fleet",     bossAt: 60, seed: 13, fire: 0.45, speed: 1.05, bossHp: 270, tint: "#FFC2C2", mix: { hover: 3, sweep: 2, vee: 2, col: 2 } },
  { name: "Asteroid Storm", bossAt: 62, seed: 21, fire: 0.55, speed: 1.1, bossHp: 320, tint: "#FFE0B8", mix: { rocks: 4, hover: 2, col: 2, sweep: 1 } },
  { name: "Nebula Gate",   bossAt: 65, seed: 34, fire: 0.7,  speed: 1.15, bossHp: 370, tint: "#B8FFE8", mix: { hover: 2, sweep: 2, vee: 2, col: 2, rocks: 2, row: 1 } },
  { name: "The Mothership", bossAt: 68, seed: 55, fire: 0.85, speed: 1.2, bossHp: 430, tint: "#FFB8E6", mix: { hover: 3, sweep: 2, col: 2, vee: 2, rocks: 1, row: 1 } },
];
const DROPS = ["spread", "shield", "magnet"];

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/** The level's waves: a timeline of spawns from its mix of patterns, with elites at fixed times. */
function makeWaves(L, n) {
  const R = rng(L.seed), out = [];
  const fe = (base) => Math.max(0.8, base * (1.4 - L.fire * 0.6));    // fire interval
  const add = (at, kind, path, x, o) => out.push(Object.assign({ at, kind, path, x }, o));
  const elites = [16, L.bossAt * 0.62];
  let t = 1.5;
  while (t < L.bossAt - 4) {
    if (elites.length && t >= elites[0]) {
      add(t, "elite", "hover", (R() - 0.5) * 3, { y1: 5.2, hold: 6, amp: 1.4, freq: 0.9, fire: "fan3", every: fe(1.9), first: 1.4 });
      elites.shift(); t += 4; continue;
    }
    let total = 0; for (const k in L.mix) total += L.mix[k];
    let pick = R() * total, kind = "vee";
    for (const k in L.mix) { pick -= L.mix[k]; if (pick <= 0) { kind = k; break; } }
    const sp = 2.4 * L.speed;
    if (kind === "vee") {
      const x = (R() - 0.5) * 3, count = 5;
      for (let i = 0; i < count; i++) { const k = i - (count - 1) / 2; add(t + Math.abs(k) * 0.28, "drone", "dive", x + k * 0.7, { speed: sp, amp: 0, freq: 0, fire: R() < L.fire ? "down" : "none", every: fe(2.6), first: 0.8 + R() }); }
      t += 3.6;
    } else if (kind === "row") {
      const kindRow = R() < 0.5 ? "drone" : "saucer";
      for (const x of [-2.6, -0.9, 0.9, 2.6]) add(t, kindRow, "dive", x, { speed: sp * 0.85, amp: 0.5, freq: 2.2, ph: x, fire: R() < L.fire ? "aim" : "none", every: fe(2.8), first: 1 + R() });
      t += 3.8;
    } else if (kind === "col") {
      const x0 = R() < 0.5 ? -2.2 : 2.2;
      for (let i = 0; i < 5; i++) add(t + i * 0.42, "drone", "swoop", x0, { speed: sp * 1.25, fire: "none" });
      t += 3.8;
    } else if (kind === "sweep") {
      const side = R() < 0.5 ? 1 : -1, y0 = 3.5 + R() * 2.5;
      for (let i = 0; i < 5; i++) add(t + i * 0.5, "saucer", "sweep", 0, { side, y0, speed: 2.2 * L.speed, amp: 0.7, freq: 2, fire: i % 2 === 0 && R() < L.fire + 0.2 ? "aim" : "none", every: fe(2.4), first: 0.9 });
      t += 4.6;
    } else if (kind === "rocks") {
      const count = 5 + Math.floor(L.fire * 5);
      for (let i = 0; i < count; i++) add(t + i * 0.6, R() < 0.6 ? "rock" : "pebble", "drift", (R() - 0.5) * 6, { speed: 1.6 + R() * 1.4 * L.speed, vx: (R() - 0.5) * 1.2, spin: (R() - 0.5) * 200, fire: "none" });
      t += count * 0.6 + 1.5;
    } else if (kind === "hover") {
      const xs = R() < 0.5 ? [-1.9, 1.9] : [-2.4, 0, 2.4];
      for (const x of xs) add(t, "fighter", "hover", x, { y1: 3.6 + R() * 1.6, hold: 4.5, amp: 0.6, freq: 1.2, fire: R() < 0.5 ? "aim" : "fan3", every: fe(2.2), first: 1.5 + R() * 0.6 });
      t += 6;
    }
  }
  return out;
}

function newBattle(levelNo) {
  const L = LEVELS[levelNo - 1];
  return {
    L, level: levelNo, time: 0, waves: makeWaves(L, levelNo), nextWave: 0, R: rng(L.seed * 7 + 1),
    ship: { x: 0, y: -5.5, lives: 3, inv: 1.5, power: 1, shield: false, magnet: 0, fire: 0, alive: true },
    shots: [], foes: [], bullets: [], drops: [], gone: [], events: [],
    boss: null, bossState: "none", bossTimer: 0, kills: 0, score: 0, coins: 0, dropTurn: 0, over: false, won: false, ids: 1,
  };
}

function spawnFoe(st, w) {
  const K = KINDS[w.kind];
  const f = { id: st.ids++, kind: w.kind, path: w.path, hp: K.hp, maxHp: K.hp, r: K.r, a: 0,
    x0: w.x, x: w.x, y: TOP + 1, speed: w.speed || 2, amp: w.amp || 0, freq: w.freq || 0, ph: w.ph || 0,
    side: w.side || 1, y0: w.y0 || 4, y1: w.y1 || 4, hold: w.hold || 4, vx: w.vx || 0, spin: w.spin || 0,
    xt: st.ship.x, fire: w.fire || "none", every: w.every || 2, fireT: w.first || 1, burst: 0 };
  st.foes.push(f);
  return f;
}

/** Where a foe is at age a on its path. */
function foePos(f, a) {
  if (f.path === "dive") return [f.x0 + f.amp * Math.sin(a * f.freq + f.ph), TOP + 1 - f.speed * a];
  if (f.path === "swoop") { const k = Math.min(1, a / 1.6), e = k * k * (3 - 2 * k); return [f.x0 + (f.xt - f.x0) * e, TOP + 1 - f.speed * a]; }
  if (f.path === "sweep") return [f.side * (-(HALF_W + 1) + f.speed * a), f.y0 + f.amp * Math.sin(a * f.freq) - a * 0.25];
  if (f.path === "drift") return [f.x0 + f.vx * a, TOP + 1 - f.speed * a];
  if (f.path === "hover" || f.path === "boss") {
    const enter = f.path === "boss" ? 2.5 : 1.3;
    if (a < enter) { const k = a / enter, e = 1 - (1 - k) * (1 - k); return [f.x0, TOP + 1 + (f.y1 - TOP - 1) * e]; }
    const b = a - enter;
    if (f.path === "boss") return [Math.sin(b * f.freq) * f.amp, f.y1 + Math.sin(b * f.freq * 1.7) * 0.4];
    if (b < f.hold) return [f.x0 + f.amp * Math.sin(b * f.freq), f.y1];
    const c = b - f.hold;
    return [f.x0 + f.amp * Math.sin(f.hold * f.freq), f.y1 - c * c * 3];
  }
  return [f.x0, TOP + 1 - f.speed * a];
}

function shoot(st, x, y, angDeg, speed, kind) {
  const a = angDeg * Math.PI / 180;
  st.bullets.push({ id: st.ids++, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r: kind === "plasma" ? 0.17 : 0.11, kind });
}
function aimAt(st, x, y) { return Math.atan2(st.ship.y - y, st.ship.x - x) * 180 / Math.PI; }

function foeFire(st, f) {
  const bs = 3.4 + st.L.fire * 1.6;
  if (f.fire === "down") shoot(st, f.x, f.y - 0.3, -90, bs * 0.85, "laser");
  else if (f.fire === "aim") shoot(st, f.x, f.y - 0.3, aimAt(st, f.x, f.y), bs, "laser");
  else if (f.fire === "fan3") { const a = aimAt(st, f.x, f.y); for (const d of [-16, 0, 16]) shoot(st, f.x, f.y - 0.3, a + d, bs * 0.9, "plasma"); }
}

/** The mothership's guns: phase 1 fans, phase 2 aimed bursts with escorts, phase 3 a spiral. */
function bossFire(st, b, dt) {
  const n = st.level, frac = b.hp / b.maxHp;
  const phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
  if (phase !== b.phase) { b.phase = phase; st.events.push({ e: "phase", n: phase, x: b.x, y: b.y }); b.t1 = 1; b.t2 = 2; b.t3 = 0.5; }
  b.t1 -= dt; b.t2 -= dt; b.t3 -= dt;
  if (phase === 1 && b.t1 <= 0) {
    b.t1 = 1.7 - n * 0.08;
    const count = 5 + Math.floor(n / 2), spread = 70;
    for (let i = 0; i < count; i++) shoot(st, b.x, b.y - 1, -90 - spread / 2 + spread * i / (count - 1), 3.1 + n * 0.18, "plasma");
  }
  if (phase === 2) {
    if (b.t1 <= 0) { b.t1 = 1.25 - n * 0.05; b.burst = 3; b.bt = 0; }
    if (b.burst > 0) { b.bt -= dt; if (b.bt <= 0) { b.bt = 0.12; b.burst--; for (const s of [-1, 1]) shoot(st, b.x + s * 0.9, b.y - 0.8, aimAt(st, b.x + s * 0.9, b.y - 0.8), 4.2 + n * 0.2, "laser"); } }
    if (b.t2 <= 0) { b.t2 = 5; for (const x of [-2.5, 2.5]) spawnFoe(st, { kind: "drone", path: "dive", x, speed: 2.6, amp: 0.8, freq: 2, fire: "none" }); }
  }
  if (phase === 3) {
    if (b.t3 <= 0) {
      b.t3 = 0.22 - n * 0.01;
      b.spin = (b.spin || 0) + 23;
      for (const k of [0, 180]) shoot(st, b.x, b.y - 0.4, -90 + b.spin + k, 2.6 + n * 0.12, "plasma");
    }
    if (b.t2 <= 0) { b.t2 = 3.2 - n * 0.1; const a = aimAt(st, b.x, b.y); for (const d of [-12, 0, 12]) shoot(st, b.x, b.y - 1, a + d, 4 + n * 0.15, "laser"); }
  }
}

function dropAt(st, kind, x, y) { st.drops.push({ id: st.ids++, kind, x, y, vx: (st.R() - 0.5) * 1.6, vy: kind === "coin" ? 1.2 + st.R() * 1.2 : 0.8 }); }

function killFoe(st, f) {
  const K = KINDS[f.kind];
  f.dead = true;
  st.kills++;
  st.score += K.value;
  st.events.push({ e: "kill", kind: f.kind, x: f.x, y: f.y, big: f.kind === "elite" || f.kind === "boss" || f.kind === "rock" });
  for (let i = 0; i < K.coins; i++) dropAt(st, "coin", f.x + (st.R() - 0.5) * 0.6, f.y);
  if (f.kind === "elite" || (st.kills % 15 === 0 && f.kind !== "boss")) { dropAt(st, DROPS[st.dropTurn % DROPS.length], f.x, f.y); st.dropTurn++; }
  if (f.kind === "rock") for (const s of [-1, 1]) { const p = spawnFoe(st, { kind: "pebble", path: "drift", x: f.x + s * 0.3, speed: 2.4, vx: s * 1.3, spin: s * 160 }); p.y = f.y; p.a = 0; p.x0 = f.x + s * 0.3; p.yStart = f.y; }
  if (f.kind === "boss") { st.won = true; st.over = true; st.score += st.ship.lives * 500; st.events.push({ e: "win" }); }
}

function hurtShip(st) {
  const s = st.ship;
  if (s.inv > 0 || !s.alive || st.over) return;
  if (s.shield) { s.shield = false; s.inv = 1; st.events.push({ e: "shieldPop", x: s.x, y: s.y }); clearNear(st, 2.6); return; }
  s.lives--; s.power = Math.max(1, s.power - 1); s.inv = 2.2;
  st.events.push({ e: "shipHit", x: s.x, y: s.y, lives: s.lives });
  clearNear(st, 3.2);
  if (s.lives <= 0) { s.alive = false; st.over = true; st.won = false; st.events.push({ e: "lose", x: s.x, y: s.y }); }
}
function clearNear(st, r) { for (const b of st.bullets) if (Math.hypot(b.x - st.ship.x, b.y - st.ship.y) < r) { b.dead = true; st.events.push({ e: "fizz", x: b.x, y: b.y }); } }

/** One step of the battle. input: { tx, ty } where the ship is heading (or null to stay). */
function stepBattle(st, dt, input) {
  st.time += dt;
  const s = st.ship;
  // The ship glides towards its target, fast but not instantly.
  if (s.alive && input) {
    const tx = Math.max(-HALF_W + 0.35, Math.min(HALF_W - 0.35, input.tx)), ty = Math.max(BOTTOM + 0.6, Math.min(3.5, input.ty));
    const k = Math.min(1, dt * 22);
    let mx = (tx - s.x) * k, my = (ty - s.y) * k;
    const m = Math.hypot(mx, my), lim = 16 * dt;
    if (m > lim) { mx *= lim / m; my *= lim / m; }
    s.x += mx; s.y += my;
  }
  if (s.inv > 0) s.inv -= dt;
  if (s.magnet > 0) s.magnet -= dt;
  // Auto fire.
  s.fire -= dt;
  if (s.alive && !st.won && s.fire <= 0) {
    s.fire = FIRE_EVERY;
    const pat = s.power === 1 ? [[0, 0]] : s.power === 2 ? [[-0.2, 0], [0.2, 0]] : [[-0.2, 0], [0.2, 0], [-0.3, -13], [0.3, 13]];
    for (const [dx, ang] of pat) { const a = ang * Math.PI / 180; st.shots.push({ id: st.ids++, x: s.x + dx, y: s.y + 0.5, vx: Math.sin(a) * SHOT_SPEED, vy: Math.cos(a) * SHOT_SPEED }); }
  }
  // Waves.
  while (st.nextWave < st.waves.length && st.waves[st.nextWave].at <= st.time) spawnFoe(st, st.waves[st.nextWave++]);
  // The mothership comes when the waves are done.
  if (st.bossState === "none" && st.time >= st.L.bossAt) { st.bossState = "warning"; st.bossTimer = 2.6; st.events.push({ e: "warning" }); }
  if (st.bossState === "warning") {
    st.bossTimer -= dt;
    if (st.bossTimer <= 0) {
      st.bossState = "fight";
      const b = spawnFoe(st, { kind: "boss", path: "boss", x: 0, y1: 4.6, amp: 2.1, freq: 0.55 + st.level * 0.04 });
      b.hp = b.maxHp = st.L.bossHp; b.phase = 0; b.t1 = 2.5; b.t2 = 3; b.t3 = 1;
      st.boss = b; st.events.push({ e: "bossIn" });
    }
  }
  // Foes move and fire.
  for (const f of st.foes) {
    f.a += dt;
    const p = foePos(f, f.a);
    if (f.yStart !== undefined) p[1] = f.yStart - f.speed * f.a;
    f.x = p[0]; f.y = p[1];
    if (f.kind === "boss") { if (f.a > 2.5 && !st.over) bossFire(st, f, dt); }
    else if (f.fire !== "none" && f.y < TOP - 0.3 && f.y > -2) { f.fireT -= dt; if (f.fireT <= 0) { f.fireT = f.every; foeFire(st, f); } }
    if (f.y < BOTTOM - 1.5 || (f.a > 2 && Math.abs(f.x) > HALF_W + 1.6)) { f.dead = true; f.escaped = true; }
    // Ramming the ship hurts both.
    if (!f.dead && s.alive && Math.hypot(f.x - s.x, f.y - s.y) < f.r * 0.8 + SHIP_R) { hurtShip(st); if (f.kind !== "boss") { f.hp = 0; killFoe(st, f); } }
  }
  // Shots.
  for (const b of st.shots) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y > TOP + 0.5 || Math.abs(b.x) > HALF_W + 0.5) { b.dead = true; continue; }
    for (const f of st.foes) {
      if (f.dead || f.y > TOP + 0.2) continue;
      if (Math.abs(f.x - b.x) < f.r + SHOT_R && Math.abs(f.y - b.y) < f.r + SHOT_R && Math.hypot(f.x - b.x, f.y - b.y) < f.r + SHOT_R) {
        b.dead = true; f.hp--; st.events.push({ e: "hit", id: f.id, x: b.x, y: b.y });
        if (f.hp <= 0) killFoe(st, f);
        break;
      }
    }
  }
  // Enemy bullets.
  for (const b of st.bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y < BOTTOM - 0.5 || b.y > TOP + 1 || Math.abs(b.x) > HALF_W + 0.5) { b.dead = true; continue; }
    if (s.alive && Math.hypot(b.x - s.x, b.y - s.y) < b.r + SHIP_R) { b.dead = true; hurtShip(st); }
  }
  // Drops: coins float up a little then fall; the magnet pulls them in.
  for (const d of st.drops) {
    const dx = s.x - d.x, dy = s.y - d.y, dist = Math.hypot(dx, dy);
    if (s.alive && d.kind === "coin" && s.magnet > 0 && dist < 5) { d.x += dx / dist * 10 * dt; d.y += dy / dist * 10 * dt; }
    else { d.vy -= 2.6 * dt; d.vy = Math.max(-2.2, d.vy); d.vx *= 1 - dt * 2; d.x += d.vx * dt; d.y += d.vy * dt; }
    if (d.y < BOTTOM - 0.5) { d.dead = true; continue; }
    if (s.alive && dist < 0.65) {
      d.dead = true;
      if (d.kind === "coin") { st.coins++; st.score += 10; }
      else if (d.kind === "spread") { if (s.power < 3) s.power++; else st.score += 500; }
      else if (d.kind === "shield") s.shield = true;
      else if (d.kind === "magnet") s.magnet = 10;
      st.events.push({ e: "pickup", kind: d.kind, x: d.x, y: d.y });
    }
  }
  // Sweep up.
  for (const list of [st.shots, st.foes, st.bullets, st.drops]) {
    let w = 0;
    for (let i = 0; i < list.length; i++) { const o = list[i]; if (o.dead) st.gone.push(o); else list[w++] = o; }
    list.length = w;
  }
}

/** Stars for a cleared sector: the lives brought home. */
function starsFor(lives) { return Math.max(1, Math.min(3, lives)); }
`;

export const SKY_BATTLE_SOURCE = SKY_CORE + MEDALS_JS + `
// ---- drawing the battle ----
const LOOK = {
  drone: "Drone", saucer: "Saucer", fighter: "Fighter", elite: "Elite", rock: "Rock", pebble: "Pebble", boss: "Boss",
  coin: "Coin", spread: "Spread pickup", shield: "Shield pickup", magnet: "Magnet pickup",
  laser: "Laser", plasma: "Plasma", shot: "Shot",
};
const DRAG = 0.0215;            // world metres per pixel of drag (a little more than 1:1)

function grab(st, game, name) {
  const pool = st.pool[name] || (st.pool[name] = []);
  const a = pool.pop() || game.spawn(name, [0, -30, 0]);
  if (a) a.show();
  return a;
}
function release(st, name, a) { if (!a) return; a.hide(); a.setPosition(0, -30, 0); (st.pool[name] || (st.pool[name] = [])).push(a); }

function hearts(n) { return ["", "♥", "♥ ♥", "♥ ♥ ♥"][Math.max(0, Math.min(3, n))]; }

// ---- a game feed ----
const FEED_SECTORS = 2;         // a feed run: the first two sectors, then it is over
const FEED_ROW = -5.5;          // in a feed the ship keeps to its row: sideways drags fly it (a vertical swipe is the feed's)
// The preview's pilot, sideways only like a feed player: every few frames it weighs spots along the
// ship's row by the danger heading there over the next 0.7 s (bullets and bodies, seen from the
// path it would fly), plus a pull under the nearest enemy or a dropped power-up, and flies to the best.
function demoStep(self, st) {
  self.demoFrame = (self.demoFrame || 0) + 1;
  if (self.demoTarget && self.demoFrame % 3) return self.demoTarget;
  const s = st.ship;
  const threats = [];
  for (const b of st.bullets) if (Math.hypot(b.x - s.x, b.y - s.y) < 7) threats.push({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: b.r });
  for (const f of st.foes) if (f.y < 8 && Math.hypot(f.x - s.x, f.y - s.y) < 7) threats.push({ x: f.x, y: f.y, vx: 0, vy: f.kind === "boss" ? 0 : -2.5, r: f.r * 0.8 });
  const prey = st.drops.find((d) => d.kind !== "coin" && d.y < 3) || null;
  let aim = prey || st.boss;
  if (!aim) for (const f of st.foes) if (f.y < 7.5 && f.y > s.y && (!aim || f.y < aim.y)) aim = f;
  let best = { tx: s.x, ty: FEED_ROW }, cost = Infinity;
  for (let x = -3.2; x <= 3.21; x += 0.4) {
    const d = Math.hypot(x - s.x, FEED_ROW - s.y);
    let danger = 0;
    for (let k = 1; k <= 7; k++) {
      const t = k * 0.1, f = d > 0 ? Math.min(1, (t * 14) / d) : 1;
      const px = s.x + (x - s.x) * f, py = s.y + (FEED_ROW - s.y) * f;
      for (const b of threats) {
        const gap = Math.hypot(b.x + b.vx * t - px, b.y + b.vy * t - py) - b.r - SHIP_R;
        if (gap < 0.35) danger += (0.35 - gap) * (1.2 - t);
      }
    }
    let c = danger * 60 + d * 0.15;
    if (aim) c += Math.abs(x - aim.x) * (prey ? 0.6 : 0.5);
    if (c < cost) { cost = c; best = { tx: x, ty: FEED_ROW }; }
  }
  self.demoTarget = best;
  return best;
}

/** What happened this frame, made felt: explosions, flashes, shakes, sounds, words. */
function reactBattle(self, me, game, ev) {
  const at = [ev.x, ev.y, 1];
  if (ev.e === "hit") {
    const f = self.b.foes.find((x) => x.id === ev.id);
    if (f && f.act && f.act.flash) f.act.flash("#FFFFFF", 0.05);
    if (f && f.kind === "boss" && Math.random() < 0.3) game.burst(at, { color: "#FFD23C", count: 4, speed: 2, size: 0.07, life: 0.2 });
    return;
  }
  if (ev.e === "kill") {
    const boom = grab(self, game, "Boom");
    if (boom) { boom.setPosition(ev.x, ev.y, 0.8); boom.setScale(ev.kind === "boss" ? 3 : ev.big ? 1.3 : 0.9); boom.play("boom"); game.wait(0.45, () => release(self, "Boom", boom)); }
    game.burst(at, { color: ev.kind === "rock" || ev.kind === "pebble" ? "#C8A27A" : "#FFB347", color2: "#FFFFFF", count: ev.big ? 26 : 12, speed: ev.big ? 5 : 3.5, size: 0.1, life: 0.45, shape: "square" });
    game.sound(ev.big ? "smash" : "pop", ev.big ? 0.7 : 0.4);
    if (ev.big) { game.shake(0.18, 0.2); game.vibrate(25); }
    if (ev.kind === "elite") game.popText("+" + KINDS.elite.value, at, { color: "#FFE066", size: 0.5 });
    return;
  }
  if (ev.e === "pickup") {
    const words = { coin: null, spread: self.b.ship.power >= 3 ? "MAX POWER +500" : "SPREAD x" + self.b.ship.power, shield: "SHIELD", magnet: "MAGNET" };
    if (ev.kind === "coin") { game.sound("coin", 0.25); return; }
    game.popText(words[ev.kind], [ev.x, ev.y + 0.6, 1], { color: "#7FF6FF", size: 0.55 });
    game.burst(at, { color: "#7FF6FF", color2: "#FFFFFF", count: 24, speed: 4, shape: "star", gravity: 0 });
    game.sound("combo", 0.7); game.vibrate(20); game.postPulse({ bloom: 0.6 }, 0.4);
    return;
  }
  if (ev.e === "shieldPop") { game.burst(at, { color: "#7FDBFF", color2: "#FFFFFF", count: 30, speed: 5, shape: "dot" }); game.sound("hit", 0.6); game.shake(0.15, 0.2); game.vibrate(30); return; }
  if (ev.e === "fizz") { if (Math.random() < 0.5) game.burst(at, { color: "#FFB3E6", count: 3, speed: 1, size: 0.06, life: 0.25 }); return; }
  if (ev.e === "shipHit") {
    game.burst(at, { color: "#FF5A5A", color2: "#FFD23C", count: 40, speed: 6, shape: "square" });
    game.flash("#FF2A4A", 0.3); game.shake(0.4, 0.35); game.vibrate(120); game.sound("hit", 0.9);
    game.postPulse({ fringing: 1, saturation: -0.5 }, 0.5);
    game.set("lives", ev.lives); game.set("livesText", hearts(ev.lives));
    if (ev.lives > 0) game.popText(ev.lives === 1 ? "LAST LIFE!" : "HIT!", [ev.x, ev.y + 1.2, 1], { color: "#FF6A6A", size: 0.6 });
    return;
  }
  if (ev.e === "warning") {
    game.popText("WARNING", [0, 1.5, 2], { color: "#FF3D5A", size: 1.1, life: 2.2 });
    game.popText("MOTHERSHIP APPROACHING", [0, 0.5, 2], { color: "#FFB3B3", size: 0.42, life: 2.2 });
    game.sound("whistle", 0.8); game.flash("#FF2A4A", 0.4); game.vibrate(60);
    return;
  }
  if (ev.e === "bossIn") { game.set("bossMax", self.b.boss.maxHp); game.set("bossHp", self.b.boss.hp); game.set("boss", true); game.shake(0.3, 0.6); game.sound("over", 0.6); return; }
  if (ev.e === "phase" && ev.n > 1) {
    const f = self.b.boss;
    if (f && f.act) f.act.setColor(ev.n === 2 ? "#FFC2C2" : "#FF8080");
    game.popText(ev.n === 3 ? "ENRAGED!" : "PHASE " + ev.n, [ev.x, ev.y - 1.8, 1], { color: "#FF6A6A", size: 0.7 });
    game.shake(0.3, 0.4); game.postPulse({ bloom: 0.8, fringing: 0.6 }, 0.6); game.sound("smash", 0.8);
    return;
  }
  if (ev.e === "lose") {
    me.hide(); if (self.bubble) self.bubble.hide();
    const boom = grab(self, game, "Boom");
    if (boom) { boom.setPosition(ev.x, ev.y, 0.8); boom.setScale(1.8); boom.play("boom"); }
    game.slowMotion(0.35, 1.2);
  }
}

/** The battle is over: stars and best score, a celebration or a crash, then the results. */
function endBattle(self, me, game) {
  self.ended = true;
  const st = self.b;
  game.set("score", st.score); game.set("coins", st.coins);
  const best = Number(game.get("bestScore") || 0);
  if (st.score > best) game.set("bestScore", st.score);
  if (st.won) {
    const stars = starsFor(st.ship.lives);
    recordStars(game, st.level, stars, LEVELS.length);
    game.set("stars", stars); game.set("won", true); game.set("canNext", st.level < LEVELS.length);
    game.set("resultTitle", stars === 3 ? "Flawless sweep!" : "Sector clear!");
    game.set("boss", false);
    const b = st.boss;
    for (let k = 0; k < 8; k++) game.wait(k * 0.12, () => game.burst([b.x + game.random(-1.5, 1.5), b.y + game.random(-1, 1), 1], { color: game.pick(["#FFB347", "#FF5A5A", "#FFE066"]), color2: "#FFFFFF", count: 30, speed: 6, shape: "star" }));
    game.flash("#FFFFFF", 0.5); game.shake(0.7, 0.9); game.vibrate(150); game.postPulse({ bloom: 1.6 }, 1.4); game.sound("cheer", 0.9);
    game.popText("SECTOR CLEAR", [0, 0.5, 2], { color: "#FFE066", size: 1, life: 1.8 });
  } else {
    saveNow(game);
    game.set("stars", 0); game.set("won", false); game.set("canNext", false);
    game.set("resultTitle", st.bossState === "fight" ? "Shot down by the mothership" : "Shot down at " + Math.floor(st.time / st.L.bossAt * 100) + "%");
    game.flash("#FF2A4A", 0.5); game.shake(0.8, 0.8); game.vibrate(200); game.sound("over", 0.9);
    game.postPulse({ fringing: 1.5, saturation: -0.8 }, 1.4);
  }
  // In a feed run the next sector follows up to the last one of the run (the Results screen never shows there).
  if (self.feedMode) game.set("canNext", self.feedMode === "play" && st.won && st.level < FEED_SECTORS);
  game.wait(st.won ? 2.2 : 1.6, () => game.showScreen("Results"));
}

behaviour("Sky battle", {
  settings: {},
  start(me, game) {
    const n = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(game.get("level") || 1))));
    this.b = newBattle(n);
    this.pool = {}; this.drag = null; this.tx = 0; this.ty = -5.5; this.ended = false; this.boom = 0;
    this.feedMode = (game.feed && game.feed.mode) || null;   // "play" | "preview" in a game feed
    if (this.feedMode === "preview") this.autopilot = true;  // the preview's pilot flies (demoStep)
    this.bubble = game.find("Bubble");
    // Stars streaming past at three depths.
    this.stars = [];
    for (let i = 0; i < 36; i++) {
      const a = game.spawn(i % 3 === 0 ? "Star big" : "Star dot", [game.random(-HALF_W, HALF_W), game.random(BOTTOM, TOP), -1]);
      if (a) this.stars.push({ a, v: 1.5 + (i % 3) * 2.2 + Math.random() });
    }
    const bg = game.find("Space");
    if (bg) bg.setColor(this.b.L.tint);
    me.setPosition(0, -9, 0.5);
    game.tween(me, { position: [0, -5.5, 0.5] }, 0.9, { ease: "out" });
    game.set("levelName", n + " · " + this.b.L.name);
    game.set("score", 0); game.set("lives", 3); game.set("livesText", hearts(3)); game.set("power", 1);
    game.set("boss", false); game.set("bossHp", 1); game.set("bossMax", 1); game.set("progress", 0);
    game.set("won", false); game.set("canNext", false); game.set("stars", 0); game.set("coins", 0);
    game.popText("SECTOR " + n, [0, 1.6, 2], { color: "#FFFFFF", size: 0.9, life: 1.3 });
    game.popText(this.b.L.name.toUpperCase(), [0, 0.6, 2], { color: "#8FD3FF", size: 0.5, life: 1.3 });
    game.sound("whoosh", 0.7);
    if (this.feedMode === "play") game.popText("DRAG SIDEWAYS TO DODGE", [0, -3.2, 2], { color: "#C9D6FF", size: 0.4, life: 2.6 });
  },

  update(me, game, dt) {
    const st = this.b;
    if (this.feedMode === "preview" && !st.over) { const t = demoStep(this, st); this.tx = t.tx; this.ty = t.ty; }
    stepBattle(st, dt, this.drag || this.autopilot ? { tx: this.tx, ty: this.ty } : null);
    const s = st.ship;
    // The ship.
    if (s.alive) {
      me.setPosition(s.x, s.y, 0.5);
      // Bank a little when moving sideways, blink while safe after a hit.
      const vx = (s.x - (this.lastX ?? s.x)) / Math.max(dt, 1e-3);
      this.lastX = s.x;
      me.setRotation(0, 0, Math.max(-16, Math.min(16, -vx * 1.6)));
      const blink = s.inv > 0 && Math.floor(st.time * 14) % 2 === 0;
      me.setOpacity(blink ? 0.35 : 1);
    }
    if (this.bubble) { if (s.shield && s.alive) this.bubble.show(); else this.bubble.hide(); }
    // Everything else: give new things a sprite, move them, recycle the gone.
    const draw = (list, nameOf, z) => {
      for (const o of list) {
        if (!o.act) { o.look = nameOf(o); o.act = grab(this, game, o.look); if (o.act && o.kind === "coin") o.act.play("spin"); }
        if (!o.act) continue;
        o.act.setPosition(o.x, o.y, z);
      }
    };
    draw(st.shots, () => "Shot", 0.3);
    draw(st.bullets, (o) => LOOK[o.kind], 0.4);
    for (const b of st.bullets) if (b.act && b.kind === "laser" && !b.turned) { b.turned = true; b.act.setRotation(0, 0, Math.atan2(b.vy, b.vx) * 180 / Math.PI - 90); }
    draw(st.drops, (o) => LOOK[o.kind], 0.1);
    draw(st.foes, (o) => LOOK[o.kind], 0.2);
    for (const f of st.foes) if (f.act && f.spin) f.act.setRotation(0, 0, f.a * f.spin);
    for (const o of st.gone) release(this, o.look, o.act);
    st.gone.length = 0;
    // Stars.
    for (const p of this.stars) { let y = p.a.y - p.v * dt * (st.bossState === "warning" ? 3 : 1); if (y < BOTTOM - 0.3) y = TOP + 0.3; p.a.setPosition(p.a.x, y, -1); }
    // What happened this frame: juice.
    for (const ev of st.events) reactBattle(this, me, game, ev);
    st.events.length = 0;
    // HUD.
    if (st.score !== this.shownScore) { this.shownScore = st.score; game.set("score", st.score); }
    if (s.power !== this.shownPower) { this.shownPower = s.power; game.set("power", s.power); }
    if (st.boss) { const hp = Math.max(0, st.boss.hp); if (hp !== this.shownHp) { this.shownHp = hp; game.set("bossHp", hp); } }
    else { const pct = Math.min(100, Math.floor(st.time / st.L.bossAt * 100)); if (pct !== this.shownPct) { this.shownPct = pct; game.set("progress", pct); } }
    if (st.over && !this.ended) endBattle(this, me, game);
  },


  on: {
    pointerDown(me, game, p) {
      if (this.b.over || this.feedMode === "preview") return;   // a touch on a preview is the feed's
      this.drag = { x: p.x, y: p.y, sx: this.b.ship.x, sy: this.b.ship.y };
      this.tx = this.b.ship.x; this.ty = this.b.ship.y;
    },
    pointerMove(me, game, p) {
      if (!this.drag) return;
      // Relative: the ship moves with the finger from wherever you touch, so it never hides under it.
      this.tx = this.drag.sx + (p.x - this.drag.x) * DRAG;
      // In a feed the ship keeps to its row (the vertical swipe belongs to the feed).
      this.ty = this.feedMode ? this.drag.sy : this.drag.sy - (p.y - this.drag.y) * DRAG;
      const cx = Math.max(-HALF_W + 0.35, Math.min(HALF_W - 0.35, this.tx)), cy = Math.max(BOTTOM + 0.6, Math.min(3.5, this.ty));
      if (cx !== this.tx || cy !== this.ty) { this.drag = { x: p.x, y: p.y, sx: cx, sy: cy }; this.tx = cx; this.ty = cy; }
    },
    pointerUp() { this.drag = null; },
  },
});
`;

// ---------- scenes ----------

const BG = '#07041A';
export const SKY_POST: PostSettings = { enabled: true, bloom: 0.55, bloomThreshold: 0.6, vignette: 0.4, saturation: 1.15, contrast: 1.08, brightness: 1.02, fringing: 0.08, sharpen: 0.15, tonemap: 'neutral' };
export const SKY_NAMES = ['Outer Belt', 'Saucer Swarm', 'Red Fleet', 'Asteroid Storm', 'Nebula Gate', 'The Mothership'];

function spaceScene(name: string): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: BG, horizon: BG };
  s.gravity = 0;
  s.floorY = null;
  s.post = { ...SKY_POST };
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 0, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 7.8, near: 0.1, far: 60, clearColor: BG, main: true };
  cam.about = 'A flat view 15.6 m tall: the play field is x -3.6..3.6, y -7.8..7.8.';
  return s;
}

/** A sprite sized from its pack picture's shape by height. */
function art(p: Project, name: string, id: string, h: number, o: Parameters<typeof sprite>[4] = {}): SceneObject {
  return sprite(name, [0, -30, 0], Math.round(packAspect(id) * h * 100) / 100, h, { asset: packImage(p, id), ...o });
}

function hidden(o: SceneObject, about: string, tags: string[] = []): SceneObject { o.visible = false; o.about = `Template: ${about}`; o.tags = tags; o.ignoreTaps = true; return o; }

export function skySweepProject(): Project {
  const p = newProject('Sky Sweep', '2d');
  p.example = 'skysweep';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'arcade', primary: '#FFB020', accent: '#3DD6FF', text: '#FFFFFF', panel: 'rgba(10,8,40,0.86)', radius: 10 };
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('score', 0), newVariable('bestScore', 0, true), newVariable('coins', 0),
    newVariable('lives', 3), newVariable('livesText', '♥ ♥ ♥'), newVariable('power', 1), newVariable('progress', 0),
    newVariable('boss', false), newVariable('bossHp', 1), newVariable('bossMax', 1),
  ];

  const battle = newScript('Sky battle', 'developer', SKY_BATTLE_SOURCE);
  battle.steps = [
    'Read the sector and lay out its waves: drones in vees and rows, swooping columns, saucer sweeps, hovering fighters, asteroid showers, and two elites that carry power-ups.',
    'Drag anywhere: the ship moves with your finger (relative), firing on its own. Spread shot adds guns, the shield bubble takes one hit, the magnet pulls coins in.',
    'Shots hit enemies; everything drops coins. Enemy lasers and plasma cost a life (three per run) and a level of spread.',
    'When the waves are done the mothership comes: fans, then aimed bursts with escorts, then a spiral, with a health bar on top.',
    'Beat it for stars equal to the lives left; keep the best stars and score and show the results.',
  ];
  const picker = levelSelectScript(6, 'Battle');
  p.scripts = [battle, picker];

  // ---- screens ----
  const notBoss = { name: 'boss', op: 'eq', value: false } as const;
  const isBoss = { name: 'boss', op: 'eq', value: true } as const;
  const hud = newScreen('Battle HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{livesText}', anchor: 'top', align: 'left', color: '#FF5A7A' }),
    el({ type: 'text', text: 'Gun ×{power}', anchor: 'top', align: 'left', size: 'small', color: '#3DD6FF' }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'big' }),
    el({ type: 'bar', bind: 'progress', max: 100, anchor: 'top', align: 'center', color: '#3DD6FF', showWhen: notBoss }),
    el({ type: 'text', text: 'MOTHERSHIP', anchor: 'top', align: 'center', size: 'small', color: '#FF6A6A', showWhen: isBoss }),
    el({ type: 'bar', bind: 'bossHp', maxVar: 'bossMax', anchor: 'top', align: 'center', color: '#FF3D5A', showWhen: isBoss }),
    el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Drag anywhere to fly · you fire on your own', anchor: 'bottom', size: 'small', color: '#C9D6FF', showWhen: { name: 'progress', op: 'lt', value: 6 } }),
  ];
  const pause = pauseScreen('rgba(7,4,26,0.86)', [el({ type: 'text', text: '{levelName} · {score}', anchor: 'center', color: '#C9D6FF' })]);
  const results = resultsScreen('rgba(7,4,26,0.8)', '#FFD23C', '#4A4A6A', [
    el({ type: 'text', text: '{score}', anchor: 'center', size: 'huge', color: '#3DD6FF' }),
    el({ type: 'text', text: '{coins} coins · best {bestScore}', anchor: 'center', color: '#C9D6FF' }),
  ]);
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'SKY', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'SWEEP', anchor: 'top', size: 'huge', color: '#FFB020' }),
    el({ type: 'text', text: 'Six sectors · six motherships', anchor: 'top', size: 'small', color: '#C9D6FF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: 'Best score {bestScore}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  const levelsScreen = newScreen('Levels screen', 'hud');
  levelsScreen.elements = [
    el({ type: 'button', text: '‹ Back', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'Sectors', anchor: 'top', align: 'center', size: 'big' }),
    el({ type: 'text', text: '★ {starsTotal}/18', anchor: 'top', align: 'right', color: '#FFD23C' }),
    el({ type: 'text', text: 'Stars = lives you bring home', anchor: 'bottom', size: 'small', color: '#C9D6FF' }),
  ];
  p.screens = [hud, pause, results, titleScreen, levelsScreen];

  // ---- shared art ----
  const bgId = packImage(p, 'bg-space');
  const backdrop = () => {
    const bg = sprite('Space', [0, 0, -5], 15.6 * (540 / 960), 15.6, { asset: bgId });
    bg.ignoreTaps = true;
    bg.about = 'The space picture; the battle script tints it per sector.';
    return bg;
  };

  // ---- battle ----
  const play = spaceScene('Battle');
  play.about = 'The battle. The Ship\'s script spawns everything else from the hidden templates and pools it.';
  play.hud = [hud.id];
  const ship = art(p, 'Ship', 'space-player-ship', 0.95);
  ship.position = [0, -5.5, 0.5];
  ship.tags = ['player'];
  ship.about = 'Your ship. Its script runs the battle: waves, bullets, pickups, the mothership.';
  ship.behaviours = [newBehaviour('script', battle.id, battle.name, {})];
  // Engine exhaust: the library Particle emitter under the ship; sparks trail behind as it moves.
  const flame = newObject('group', 'Ship flame', [0, -0.5, -0.01]);
  flame.parent = ship.id;
  flame.behaviours = [newBehaviour('builtin', 'particles', 'Particle emitter', { every: 0.03, count: 2, speed: 0.6, size: 0.08, life: 0.28, gravity: 14, color: '#7FDBFF', color2: '#FFFFFF', shape: 'dot', areaX: 0.08, areaY: 0, areaZ: 0 })];
  const bubble = art(p, 'Bubble', 'space-shield-bubble', 1.55, { parent: ship.id });
  bubble.position = [0, 0, 0.05];
  bubble.visible = false;
  bubble.about = 'The shield bubble around the ship, shown while the shield is up.';
  const tpl: SceneObject[] = [
    hidden(art(p, 'Shot', 'space-blue-laser', 0.5, { batch: true }), 'one of your shots (pooled).', ['shot']),
    hidden(art(p, 'Laser', 'space-red-laser', 0.48, { batch: true }), 'an enemy laser (turned along its flight).', ['enemyShot']),
    hidden(sprite('Plasma', [0, -30, 0], 0.3, 0.3, { color: '#FF4FD8', rot: 45, batch: true }), 'an enemy plasma shot: a hot pink diamond (never mistaken for a coin).', ['enemyShot']),
    hidden(art(p, 'Drone', 'space-enemy-drone', 0.72), 'a drone (2 hits).', ['enemy']),
    hidden(art(p, 'Saucer', 'space-alien-saucer', 0.68), 'a saucer (4 hits).', ['enemy']),
    hidden(art(p, 'Fighter', 'space-alien-fighter', 0.85, { rot: 180 }), 'a fighter that hovers and fires (7 hits).', ['enemy']),
    hidden(art(p, 'Elite', 'space-red-ship', 1.1, { rot: 180 }), 'an elite; always drops a power-up (16 hits).', ['enemy']),
    hidden(art(p, 'Rock', 'space-big-asteroid', 1.15), 'a big asteroid; splits in two.', ['enemy']),
    hidden(art(p, 'Pebble', 'space-small-asteroid', 0.6), 'a small asteroid.', ['enemy']),
    hidden(art(p, 'Boss', 'space-boss-ship', 3.1, { rot: 180 }), 'the mothership.', ['enemy', 'boss']),
    hidden(art(p, 'Spread pickup', 'space-double-shot', 0.62), 'spread shot power-up.', ['pickup']),
    hidden(art(p, 'Shield pickup', 'space-shield-bubble', 0.62), 'shield power-up.', ['pickup']),
    hidden(art(p, 'Magnet pickup', 'items-magnet', 0.6), 'coin magnet power-up.', ['pickup']),
    hidden(animSprite(p, 'Coin', [0, -30, 0], 0.32, [{ name: 'spin', anim: 'coin-spin' }]), 'a spinning coin.', ['pickup']),
    hidden(animSprite(p, 'Boom', [0, -30, 0], 1.4, [{ name: 'boom', anim: 'explosion' }]), 'an explosion (plays once).'),
    hidden(sprite('Star dot', [0, -30, -1], 0.05, 0.05, { color: '#C9D6FF', batch: true }), 'a far star.'),
    hidden(sprite('Star big', [0, -30, -1], 0.09, 0.09, { color: '#FFFFFF', batch: true }), 'a near star.'),
  ];
  play.objects.push(backdrop(), ...tpl, ship, flame, bubble);
  play.rules = [saveRule()];

  // ---- title: the ship hovers and fires with the Shooter built-in at drifting rocks ----
  const title = spaceScene('Title');
  title.about = 'The title: your ship sways and fires on its own (Shooter built-in) while saucers drift by.';
  title.hud = [titleScreen.id];
  const tShip = art(p, 'Title ship', 'space-player-ship', 1.2);
  tShip.position = [0, -3.2, 0.5];
  tShip.behaviours = [
    newBehaviour('builtin', 'shooter', 'Shooter', { bullet: 'Title shot', rate: 7, speed: 14, aim: 'up', fire: 'always', life: 1.2, sound: '', reuse: true }),
    newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: 0.6 }),
  ];
  const tShot = hidden(art(p, 'Title shot', 'space-blue-laser', 0.5, { batch: true }), 'a shot for the title ship\'s Shooter.');
  const drift = (name: string, id: string, h: number, x: number, y: number, speed: number) => {
    const o = art(p, name, id, h);
    o.position = [x, y, 0];
    o.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.35, speed }), newBehaviour('builtin', 'spin', 'Spin', { speed: name.includes('Rock') ? 25 : 0, axis: 'z' })];
    o.ignoreTaps = true;
    return o;
  };
  title.objects.push(backdrop(), tShot, tShip,
    drift('Title saucer 1', 'space-alien-saucer', 0.8, -2.2, 3.4, 0.5), drift('Title saucer 2', 'space-alien-saucer', 0.8, 2.1, 2.6, 0.7),
    drift('Title drone', 'space-enemy-drone', 0.75, 0.2, 4.2, 0.4), drift('Title Rock', 'space-big-asteroid', 1.0, -2.6, -0.6, 0.3));
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.5 })])];

  // ---- levels ----
  const levels = spaceScene('Levels');
  levels.about = 'Pick a sector: six panels with their stars; a sector opens when the one before has a star.';
  levels.hud = [levelsScreen.id];
  const star = packImage(p, 'items-star'), empty = packImage(p, 'interface-empty-star'), lock = packImage(p, 'interface-lock');
  const grid = levelGrid({ count: 6, cols: 2, cell: 3.1, tile: 2.6, top: 3.7, panel: { asset: packImage(p, 'interface-blue-panel') }, numberColor: '#FFFFFF', star, empty, lock });
  for (let i = 0; i < 6; i++) {
    const tile = grid.find((o) => o.name === `Tile ${i + 1}`)!;
    tile.sprite!.height = 2.6;
    grid.push(words(`Tile ${i + 1} name`, SKY_NAMES[i], [0, -0.02, 0.02], 0.25, '#FFE7A8', tile.id));
    grid.find((o) => o.name === `Tile ${i + 1} number`)!.position = [0, 0.55, 0.02];
  }
  levels.objects.push(backdrop(), ...grid, levelSelectRunner(picker, 6, 'Battle'));
  levels.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [title, levels, play];
  p.start = title.id;
  return p;
}
