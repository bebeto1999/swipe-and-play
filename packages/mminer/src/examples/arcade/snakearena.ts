/**
 * Snake Arena: a round arena full of glowing orbs and hungry snakes. Your snake follows your finger;
 * eat orbs to grow longer, hold a second finger (or the ⚡ pad) to boost, which burns a little of
 * your length. A snake whose head touches another snake's body is out and bursts into big orbs, so
 * cut in front of the rivals and feast. The arena's edge is deadly too. Each round has a target
 * length and a clock: reach the length in time to clear it. Eight rounds: more rivals, bigger and
 * cleverer ones, longer targets. Stars: the faster, the more.
 *
 * Built like the other examples: the arena floor is a sprite with the Paint grid built-in (tiles and
 * the red rim, painted by the script); body segments, eyes and orbs are hidden templates the
 * "Snake arena" developer script spawns and recycles. Every snake (yours too, when a test drives it)
 * runs the same little steering brain: look ahead along a fan of headings, keep off bodies and the
 * rim, go where the orbs are.
 */
import { newBehaviour, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen,
  rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, child, group, hidden, menuScreen, prim } from './kit';

export const SNAKE = {
  arenaR: 26, speed: 4.6, boost: 8.8, turn: 250, boostCost: 6, minBoost: 12, startMass: 10, maxSegs: 140,
  orbs: 140, calm: 8, magnet: 1.4, cell: 2, respawn: 3, dropEvery: 0.16, floorCells: 96, floorSize: 60,
};

/** Rounds: rivals, the length to reach, seconds on the clock, rivals' starting mass range, how clever they are (0..1), par time (s). */
export const SNAKE_ROUNDS = [
  { bots: 4, target: 60, time: 120, mass: [10, 22], skill: 0.15, par: 40 },
  { bots: 5, target: 80, time: 120, mass: [12, 30], skill: 0.25, par: 50 },
  { bots: 5, target: 100, time: 130, mass: [15, 40], skill: 0.35, par: 60 },
  { bots: 6, target: 120, time: 140, mass: [20, 50], skill: 0.45, par: 70 },
  { bots: 6, target: 140, time: 150, mass: [25, 60], skill: 0.55, par: 80 },
  { bots: 7, target: 160, time: 160, mass: [30, 75], skill: 0.65, par: 90 },
  { bots: 7, target: 185, time: 170, mass: [35, 90], skill: 0.75, par: 100 },
  { bots: 8, target: 210, time: 180, mass: [40, 110], skill: 0.85, par: 110 },
];

/** You first, then the rivals: name and the two stripe colours. */
export const SNAKE_LOOKS = [
  { name: 'You', a: '#7CFFB2', b: '#2FD27A' },
  { name: 'Noodle', a: '#FF7AB6', b: '#E0438F' },
  { name: 'Ziggy', a: '#FFD45C', b: '#F0A400' },
  { name: 'Slinky', a: '#7FB8FF', b: '#3D7BE6' },
  { name: 'Mamba', a: '#C08CFF', b: '#8A4BE8' },
  { name: 'Wiggles', a: '#FF9E5C', b: '#E8661E' },
  { name: 'Pretzel', a: '#5CF0E6', b: '#14B8AE' },
  { name: 'Lace', a: '#FF6B6B', b: '#D63A3A' },
  { name: 'Twix', a: '#E6F06A', b: '#B5C21E' },
];

export const ORB_COLORS = ['#FF5C8A', '#FFD23C', '#5CE1FF', '#9BFF6B', '#C08CFF', '#FF9E5C', '#FFFFFF'];

export const SNAKE_SOURCE = `// Snake arena: moves the snakes (yours by finger, the rivals by their little brains), grows them on
// orbs, burns length on boost, ends whoever runs a head into a body or the rim (they burst into orbs),
// and runs the clock, the target length and the leaderboard.
const S = ${JSON.stringify(SNAKE)};
const ROUNDS = ${JSON.stringify(SNAKE_ROUNDS)};
const LOOKS = ${JSON.stringify(SNAKE_LOOKS)};
const ORB_COLORS = ${JSON.stringify(ORB_COLORS)};
${RNG_JS}${PROGRESS_JS}
const TAU = Math.PI * 2, R = S.arenaR;
const FEED_ROUNDS = 2;   // a game feed's run: rounds 1 and 2
function wrapA(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function radiusOf(m) { return 0.3 + Math.min(0.45, m * 0.0025); }
function countOf(m) { return Math.min(S.maxSegs, 6 + Math.floor(m * 0.6)); }

// ---- orbs ----
function placeOrb(st, game, o, x, y, v, color, drop) {
  o.on = true; o.x = x; o.y = y; o.v = v; o.drop = drop; o.age = 0; o.color = color;
  if (!o.a) o.a = game.spawn("Orb", [x, y, 0.02]);
  if (o.a) { o.a.show(); o.a.setColor(color); const d = 0.2 + Math.min(0.45, v * 0.07); o.a.setScale(d, d, d); o.a.setPosition(x, y, 0.02); }
}
function randomSpot(st, margin) {
  const a = st.R() * TAU, d = Math.sqrt(st.R()) * (R - margin);
  return [Math.cos(a) * d, Math.sin(a) * d];
}
function freeOrb(st) {
  for (const o of st.orbs) if (!o.on) return o;
  if (st.orbs.length >= 420) return null;
  const o = { on: false, a: null }; st.orbs.push(o); return o;
}
function dropOrb(st, game, x, y, v, color) {
  const o = freeOrb(st);
  if (o) placeOrb(st, game, o, clamp(x, -R + 1, R - 1), clamp(y, -R + 1, R - 1), v, color, true);
}
function seedFood(st, game, o) {
  const p = randomSpot(st, 1.5);
  placeOrb(st, game, o || freeOrb(st), p[0], p[1], st.R() < 0.15 ? 2 : 1, ORB_COLORS[Math.floor(st.R() * ORB_COLORS.length)], false);
}

// ---- snakes ----
function makeSnake(st, game, i) {
  const look = LOOKS[i];
  return { id: i + 1, name: look.name, look, bot: i > 0, alive: false, x: 0, y: 0, ang: 0, want: 0, mass: S.startMass, r: radiusOf(S.startMass),
    boost: false, pts: [], segs: [], eyes: null, dropT: 0, respawn: 0, think: 0, kills: 0, me: i === 0 };
}
function spawnSnake(st, game, s, x, y, mass) {
  s.alive = true; s.x = x; s.y = y; s.mass = mass; s.r = radiusOf(mass);
  // Heading round the arena rather than at its middle (where you start).
  s.ang = s.want = Math.atan2(-y, -x) + (st.R() < 0.5 ? 1 : -1) * (Math.PI / 2 + (st.R() - 0.5) * 0.8);
  s.pts = [];
  const gap = s.r * 0.75;
  for (let i = 1; i <= countOf(mass) + 1; i++) s.pts.push([x - Math.cos(s.ang) * gap * i, y - Math.sin(s.ang) * gap * i]);
  if (!s.eyes) s.eyes = game.spawn("Eyes", [x, y, 0.4]);
  if (s.eyes) s.eyes.show();
  s.think = 0; s.boost = false; s.pulse = 1;
}
/** Segment i sits on the i-th path point behind the head (segment 0 is the head). */
function segPos(s, i) { return i === 0 ? [s.x, s.y] : s.pts[i - 1] || s.pts[s.pts.length - 1] || [s.x, s.y]; }

function kill(st, game, s, by, how) {
  if (!s.alive) return;
  s.alive = false;
  // The body bursts into big orbs in the snake's colours.
  const n = countOf(s.mass), share = Math.max(1, Math.min(6, Math.round(s.mass * 0.75 / Math.max(1, n / 2))));
  for (let i = 0; i < n; i += 2) { const p = segPos(s, i); dropOrb(st, game, p[0] + (st.R() - 0.5) * 0.5, p[1] + (st.R() - 0.5) * 0.5, share, i % 4 ? s.look.a : s.look.b); }
  for (const a of s.segs) if (a) a.hide();
  s.vis = 0;
  if (s.eyes) s.eyes.hide();
  game.burst([s.x, s.y, 0.6], { color: s.look.a, color2: "#FFFFFF", count: 30, speed: 5, shape: "dot" });
  if (by) by.kills++;
  if (by && by.me) {
    st.kills++; game.set("kills", st.kills);
    game.popText(s.name + " out!", [s.x, s.y + 1.2, 1], { color: "#FFFFFF", size: 0.8 });
    game.sound("smash", 0.7); game.shake(0.2, 0.25); game.vibrate(50);
  } else if (Math.hypot(s.x - st.me.x, s.y - st.me.y) < 12) game.sound("pop", 0.5);
  if (s.me) lose(st, game, how, by);
  else s.respawn = S.respawn + st.R() * 2;
}

/** The world's bodies in a coarse grid, rebuilt every frame: heads ask it what is near. */
function buildGrid(st) {
  const g = st.grid = {};
  for (const s of st.snakes) {
    if (!s.alive) continue;
    const n = countOf(s.mass);
    for (let i = 1; i < n; i++) {
      const p = segPos(s, i), k = Math.floor(p[0] / S.cell) + "," + Math.floor(p[1] / S.cell);
      (g[k] = g[k] || []).push(p[0], p[1], s.r, s.id);
    }
  }
}
/** Is there a body (not this snake's own) within rad of a point? Returns its owner or null. */
function bodyAt(st, x, y, rad, self) {
  const cx = Math.floor(x / S.cell), cy = Math.floor(y / S.cell);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const list = st.grid[(cx + dx) + "," + (cy + dy)];
    if (!list) continue;
    for (let i = 0; i < list.length; i += 4) {
      if (list[i + 3] === self.id) continue;
      const ex = list[i] - x, ey = list[i + 1] - y, rr = rad + list[i + 2];
      if (ex * ex + ey * ey < rr * rr) return st.byId[list[i + 3]];
    }
  }
  return null;
}

// ---- the brain every snake steers by: a fan of headings, danger ahead, orbs to the sides ----
function steer(st, s, skill) {
  const look = 2.2 + skill * 4.5, rad = s.r + 0.3;
  const food = new Float32Array(24);
  for (const o of st.orbs) {
    if (!o.on) continue;
    const dx = o.x - s.x, dy = o.y - s.y, d2 = dx * dx + dy * dy;
    if (d2 > 110) continue;
    const rel = wrapA(Math.atan2(dy, dx) - s.ang);
    const k = ((Math.round(rel / (TAU / 24)) % 24) + 24) % 24;
    food[k] += o.v / (Math.sqrt(d2) + 0.8);
  }
  // Other heads, where they will be in a moment (heads meeting: the shorter snake is out).
  const heads = [];
  for (const t of st.snakes) {
    if (t === s || !t.alive || Math.abs(t.x - s.x) + Math.abs(t.y - s.y) > look + 6) continue;
    for (const k of [0, 0.35, 0.7]) heads.push([t.x + Math.cos(t.ang) * S.speed * k, t.y + Math.sin(t.ang) * S.speed * k, t.r + s.r + 0.5]);
  }
  let best = 0, top = -1e9, bestDanger = 0;
  for (let k = -8; k <= 8; k++) {
    const a = s.ang + k * TAU / 24;
    let danger = 0;
    for (const d of [0.7, 1.5, 2.6, look]) {
      const px = s.x + Math.cos(a) * d, py = s.y + Math.sin(a) * d;
      if (px * px + py * py > (R - s.r - 0.5) ** 2) danger += 4 / d;
      if (bodyAt(st, px, py, rad, s)) danger += 6 / d;
      for (const h of heads) { const ex = h[0] - px, ey = h[1] - py; if (ex * ex + ey * ey < h[2] * h[2]) { danger += 5 / d; break; } }
    }
    const kk = ((k % 24) + 24) % 24, f = food[kk] + 0.5 * (food[(kk + 1) % 24] + food[(kk + 23) % 24]);
    const score = -danger * 10 + f * (0.5 + skill) - Math.abs(k) * 0.04;
    if (score > top) { top = score; best = a; bestDanger = danger; }
  }
  // Rivals with some cunning cut in front of you when you come close.
  let boost = false;
  if (s.bot && st.me.alive && skill > 0.3 && st.t > S.calm) {
    const m = st.me, dx = m.x - s.x, dy = m.y - s.y, d = Math.hypot(dx, dy);
    if (d < 4 + skill * 4 && s.mass > m.mass * 0.6) {
      const tx = m.x + Math.cos(m.ang) * (2 + m.r * 4), ty = m.y + Math.sin(m.ang) * (2 + m.r * 4);
      const a = Math.atan2(ty - s.y, tx - s.x);
      if (Math.abs(wrapA(a - best)) < 1.2 && bestDanger < 0.5) { best = a; boost = s.mass > S.minBoost + 6 && st.R() < skill; }
    }
  }
  // Big orbs straight ahead are worth a dash.
  const ahead = food[0] + food[1] + food[23];
  if (!boost && ahead > 3.5 && s.mass > S.minBoost + 4 && bestDanger < 0.3 && (s.me || st.R() < skill * 0.8)) boost = true;
  return { ang: best, boost };
}

function move(st, game, s, dt) {
  const rate = (S.turn - Math.min(80, s.mass * 0.3)) * Math.PI / 180 * dt;
  s.ang = wrapA(s.ang + clamp(wrapA(s.want - s.ang), -rate, rate));
  const boosting = s.boost && s.mass > S.minBoost;
  const v = boosting ? S.boost : S.speed;
  s.x += Math.cos(s.ang) * v * dt; s.y += Math.sin(s.ang) * v * dt;
  s.r = radiusOf(s.mass);
  const gap = s.r * 0.75;
  // Lay the body path: a point every gap behind the head.
  let last = s.pts[0] || [s.x, s.y];
  let d = Math.hypot(s.x - last[0], s.y - last[1]);
  while (d >= gap) {
    const t = gap / d, np = [last[0] + (s.x - last[0]) * t, last[1] + (s.y - last[1]) * t];
    s.pts.unshift(np); last = np; d = Math.hypot(s.x - last[0], s.y - last[1]);
  }
  const n = countOf(s.mass);
  if (s.pts.length > n + 1) s.pts.length = n + 1;
  // Boosting burns length, dropped as small orbs behind.
  if (boosting) {
    s.mass -= S.boostCost * dt;
    if ((s.dropT -= dt) <= 0) { s.dropT = S.dropEvery; const p = segPos(s, n - 1); dropOrb(st, game, p[0], p[1], 1, s.look.a); }
    if (s.me && Math.random() < 0.5) game.burst([s.x, s.y, 0.5], { color: s.look.a, color2: "#FFFFFF", count: 2, speed: 1.2, size: 0.12, life: 0.3 });
  }
}

function eat(st, game, s, dt) {
  const reach = s.r + 0.25, pull = s.r + S.magnet + (s.boost ? 0.6 : 0);
  for (const o of st.orbs) {
    if (!o.on) continue;
    const dx = s.x - o.x, dy = s.y - o.y, d2 = dx * dx + dy * dy;
    if (d2 > pull * pull) continue;
    if (d2 < reach * reach) {
      o.on = false; if (o.a) o.a.hide();
      s.mass += o.v; s.pulse = Math.min(1, (s.pulse || 0) + 0.25);
      if (s.me) {
        st.eaten++;
        if (o.v >= 3) { game.popText("+" + o.v, [o.x, o.y + 0.6, 1], { color: o.color, size: 0.5, life: 0.6 }); game.sound("coin", 0.4); }
        else if (st.t - st.lastPop > 0.07) { st.lastPop = st.t; game.sound("pop", 0.18); }
      }
      if (!o.drop) seedFood(st, game, o);
      continue;
    }
    // The magnet: orbs near a mouth slide in.
    const d = Math.sqrt(d2), k = Math.min(1, dt * 7 / d);
    o.x += dx * k; o.y += dy * k;
    if (o.a) o.a.setPosition(o.x, o.y, 0.02);
  }
}

// ---- rounds ----
function stars(st) { const par = st.L.par; return st.t <= par ? 3 : st.t <= par * 1.5 ? 2 : 1; }
function win(st, game) {
  if (st.over) return;
  st.over = true; st.won = true;
  const s = stars(st), secs = Math.round(st.t);
  const best = recordLevel(game, st.level, s, secs, secs + " s", true);
  game.set("won", true);
  game.set("resultTitle", s === 3 ? "Mega snake!" : "Round " + st.level + " clear!");
  game.set("resultStars", starLine(s));
  game.set("resultLine1", "Length " + Math.floor(st.me.mass) + " in " + secs + " s" + (best ? " · new best!" : ""));
  game.set("resultLine2", st.kills + " rivals out · ★★★ under " + st.L.par + " s");
  // A game feed's run is the first FEED_ROUNDS rounds (settings.feed.results goes on while canNext).
  game.set("canNext", st.level < (game.feed.mode ? FEED_ROUNDS : ROUNDS.length));
  game.sound("cheer", 0.9); game.wait(0.25, () => game.sound("clear", 0.8));
  game.flash("#FFFFFF", 0.2); game.postPulse({ bloom: 1 }, 0.8);
  for (let i = 0; i < 6; i++) game.wait(i * 0.12, () => game.burst([st.me.x + game.random(-3, 3), st.me.y + game.random(-3, 3), 1], { color: game.pick(ORB_COLORS), color2: "#FFFFFF", count: 24, speed: 6, shape: "star" }));
  game.popText("ROUND CLEAR", [st.me.x, st.me.y + 2, 1], { color: "#FFD23C", size: 1.1, life: 1.5 });
  game.wait(1.6, () => game.showScreen("Results"));
}
function lose(st, game, how, by) {
  if (st.over) return;
  st.over = true; st.won = false; st.how = how; st.by = by ? by.name : "";
  game.set("won", false);
  game.set("resultTitle", how === "time" ? "Time's up!" : how === "rim" ? "Hit the rim!" : "Bumped into " + st.by + "!");
  game.set("resultStars", starLine(0));
  game.set("resultLine1", "Length " + Math.floor(st.me.mass) + " of " + st.L.target);
  game.set("resultLine2", how === "time" ? "Eat on the move · boost to grab big orbs" : "Heads hit bodies: steer round them, cut in front of rivals");
  game.set("canNext", false);
  game.sound(how === "time" ? "whistle" : "over", 0.9);
  if (how !== "time") { game.shake(0.35, 0.4); game.flash("#FF2D4A", 0.3); game.vibrate(150); game.slowMotion(0.4, 0.8); }
  game.wait(1.3, () => game.showScreen("Results"));
}

behaviour("Snake arena", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const level = clamp(Math.floor(Number(st.level || game.get("level") || 1)), 1, ROUNDS.length);
    st.level = level; st.L = ROUNDS[level - 1];
    st.R = rng(level * 7349 + 3);
    st.t = 0; st.over = false; st.won = false; st.kills = 0; st.eaten = 0; st.lastPop = -1; st.fingers = {}; st.steerAt = null; st.boostKey = false; st.demoT = 0;
    st.cam = game.camera; st.pad = game.find("Boost pad"); st.padIcon = game.find("Boost pad icon");
    // The floor: dark tiles, the red rim, darker outside.
    const floor = game.find("Arena floor");
    if (floor && floor.setCell) {
      const n = S.floorCells, cs = S.floorSize / n;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const x = -S.floorSize / 2 + (c + 0.5) * cs, y = -S.floorSize / 2 + (r + 0.5) * cs, d = Math.hypot(x, y);
        floor.setCell(c, r, d > R + 0.9 ? 4 : d > R - 0.3 ? 3 : (Math.floor(c / 4) + Math.floor(r / 4)) % 2 ? 1 : 2);
      }
    }
    st.orbs = [];
    for (let i = 0; i < S.orbs; i++) seedFood(st, game, null);
    st.snakes = []; st.byId = {};
    for (let i = 0; i <= st.L.bots; i++) { const s = makeSnake(st, game, i); st.snakes.push(s); st.byId[s.id] = s; }
    st.me = st.snakes[0];
    spawnSnake(st, game, st.me, 0, 0, S.startMass);
    st.me.ang = st.me.want = Math.PI / 2;
    for (let i = 1; i < st.snakes.length; i++) {
      const a = i / st.L.bots * TAU + 0.3, d = 10 + st.R() * 10;
      spawnSnake(st, game, st.snakes[i], Math.cos(a) * d, Math.sin(a) * d, st.L.mass[0] + st.R() * (st.L.mass[1] - st.L.mass[0]));
    }
    st.core = { steer: (s, skill) => steer(st, s, skill), bodyAt: (x, y, rad, s) => { buildGrid(st); return bodyAt(st, x, y, rad, s); } };
    game.set("level", level); game.set("levelName", "Round " + level); game.set("target", st.L.target);
    game.set("won", false); game.set("canNext", false); game.set("kills", 0); game.set("boosting", false);
    game.popText("GROW TO " + st.L.target, [0, 2, 1], { color: "#FFFFFF", size: 0.9, life: 1.5 });
    game.sound("whoosh", 0.5);
    hud(st, game, true);
    draw(st, game, 0);
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 0.05);
    if (!st.over) {
      st.t += dt;
      // Your snake: the finger's direction from the middle of the screen, the boost finger or pad.
      const m = st.me;
      if (st.steerAt) { const sw = game.screen.width / 2, sh = game.screen.height / 2; const dx = st.steerAt[0] - sw, dy = sh - st.steerAt[1]; if (dx * dx + dy * dy > 64) m.want = Math.atan2(dy, dx); }
      let boost = st.boostKey;
      for (const k in st.fingers) if (st.fingers[k] === "boost") boost = true;
      m.boost = boost;
      buildGrid(st);
      // The feed's preview card plays itself: your snake steers by the rivals' brain at its cleverest.
      if (game.feed.mode === "preview") {
        if (m.alive && (st.demoT -= dt) <= 0) { st.demoT = 0.05; const d = steer(st, m, 1); m.want = d.ang; st.demoBoost = d.boost; }
        m.boost = !!st.demoBoost;
      }
      for (const s of st.snakes) {
        if (!s.alive) {
          if (s.bot && (s.respawn -= dt) <= 0) {
            let p = randomSpot(st, 4);
            for (let k = 0; k < 10 && Math.hypot(p[0] - m.x, p[1] - m.y) < 14; k++) p = randomSpot(st, 4);
            spawnSnake(st, game, s, p[0], p[1], st.L.mass[0] + st.R() * (st.L.mass[1] - st.L.mass[0]) * Math.min(1, 0.4 + st.t / 90));
          }
          continue;
        }
        if (s.bot && (s.think -= dt) <= 0) {
          s.think = 0.28 - st.L.skill * 0.18;
          const d = steer(st, s, st.L.skill);
          s.want = d.ang; s.boost = d.boost;
        }
        move(st, game, s, dt);
      }
      // Heads against bodies and the rim, then heads against heads.
      buildGrid(st);
      const dead = [];
      for (const s of st.snakes) {
        if (!s.alive) continue;
        if (s.x * s.x + s.y * s.y > (R - s.r * 0.6) ** 2) { dead.push([s, null, "rim"]); continue; }
        // A forgiving head for you (a little smaller than it looks), an honest one for the rivals.
        const o = bodyAt(st, s.x, s.y, s.r * (s.me ? 0.6 : 0.8), s);
        if (o) { dead.push([s, o, "body"]); continue; }
        for (const t of st.snakes) {
          if (t === s || !t.alive) continue;
          if (Math.hypot(t.x - s.x, t.y - s.y) < (t.r + s.r) * (s.me ? 0.7 : 0.85) && s.mass <= t.mass) { dead.push([s, t, "body"]); break; }
        }
      }
      for (const [s, by, how] of dead) kill(st, game, s, by, how);
      if (!st.over) {
        for (const s of st.snakes) if (s.alive) eat(st, game, s, dt);
        // Dropped orbs fade after a while.
        for (const o of st.orbs) if (o.on && o.drop && (o.age += dt) > 40) { o.on = false; if (o.a) o.a.hide(); }
        if (m.mass >= st.L.target) win(st, game);
        else if (st.t >= st.L.time) lose(st, game, "time", null);
      }
      hud(st, game, false);
    }
    draw(st, game, dt);
  },
  on: {
    fingerDown(me, game, p) {
      if (this.over || game.feed.mode === "preview") return;
      const W = game.screen.width, H = game.screen.height;
      const onPad = p.x > W * 0.68 && p.y > H * 0.78;
      const steering = Object.values(this.fingers).indexOf("steer") >= 0;
      this.fingers[p.finger] = onPad || steering ? "boost" : "steer";
      if (this.fingers[p.finger] === "steer") this.steerAt = [p.x, p.y];
    },
    fingerMove(me, game, p) { if (game.feed.mode !== "preview" && this.fingers[p.finger] === "steer") this.steerAt = [p.x, p.y]; },
    fingerUp(me, game, p) { delete this.fingers[p.finger]; },
    keyDown(me, game, key) {
      if (game.feed.mode === "preview") return;
      const a = { ArrowRight: 0, d: 0, ArrowUp: 90, w: 90, ArrowLeft: 180, a: 180, ArrowDown: -90, s: -90 }[key];
      if (a !== undefined) { this.steerAt = null; this.me.want = a * Math.PI / 180; }
      if (key === " " || key === "Shift") this.boostKey = !this.boostKey;
    },
  },
});

function hud(st, game, force) {
  st.hudT = (st.hudT || 0) - 1;
  if (!force && st.hudT > 0) return;
  st.hudT = 10;
  const m = st.me, len = Math.floor(m.mass);
  game.set("length", len);
  game.set("lenBar", Math.min(100, Math.round(m.mass / st.L.target * 100)));
  const left = Math.max(0, Math.ceil(st.L.time - st.t));
  game.set("timeText", Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0"));
  game.set("boosting", !!m.boost && m.mass > S.minBoost);
  const ranked = st.snakes.filter((s) => s.alive || s.me).sort((a, b) => b.mass - a.mass);
  for (let i = 0; i < 5; i++) { const s = ranked[i]; game.set("lb" + (i + 1), s ? (i + 1) + ". " + s.name + "  " + Math.floor(s.mass) : ""); }
  game.set("rank", ranked.indexOf(m) + 1);
}

/** Bodies, eyes, the camera (it zooms out as you grow) and the boost pad in the corner. */
function draw(st, game, dt) {
  for (const s of st.snakes) {
    if (!s.alive) continue;
    const n = countOf(s.mass), d = s.r * 2;
    s.pulse = Math.max(0, (s.pulse || 0) - dt * 4);
    while (s.segs.length < n) {
      const i = s.segs.length, a = game.spawn("Segment", [s.x, s.y, 0]);
      if (a) a.setColor(Math.floor(i / 3) % 2 ? s.look.b : s.look.a);
      s.segs.push(a);
    }
    const base = s.me ? 0.3 : 0.1;
    // Pieces past the end (after a boost burned length) hide; the rest follow the path, the tail tapering.
    for (let i = n; i < (s.vis || 0); i++) if (s.segs[i]) s.segs[i].hide();
    for (let i = s.vis || 0; i < n; i++) if (s.segs[i]) s.segs[i].show();
    s.vis = n;
    for (let i = 0; i < n; i++) {
      const a = s.segs[i];
      if (!a) continue;
      const p = segPos(s, i), k = i === 0 ? d * (1.08 + s.pulse * 0.2) : d * (1 - 0.35 * Math.max(0, (i - n * 0.7) / (n * 0.3 + 1)));
      a.setPosition(p[0], p[1], base - i * 0.0012); a.setScale(k, k, k);
    }
    if (s.eyes) { s.eyes.setPosition(s.x, s.y, base + 0.05); s.eyes.setRotation(0, 0, s.ang * 180 / Math.PI - 90); const e = s.r / 0.3; s.eyes.setScale(e, e, e); }
  }
  const m = st.me, cam = st.cam;
  const width = 11 + Math.min(12, m.mass * 0.05);
  st.zoom = st.zoom === undefined ? width : st.zoom + (width - st.zoom) * Math.min(1, dt * 1.5);
  if (Math.abs((st.fitted || 0) - st.zoom) > 0.05) { st.fitted = st.zoom; game.fitWidth(st.zoom); }
  if (cam) {
    st.cx = st.cx === undefined ? m.x : st.cx + (m.x - st.cx) * Math.min(1, dt * 8);
    st.cy = st.cy === undefined ? m.y : st.cy + (m.y - st.cy) * Math.min(1, dt * 8);
    cam.setPosition(st.cx, st.cy, 10);
    if (st.pad) {
      const vw = st.zoom, vh = vw * game.screen.height / game.screen.width, k = vw / 11;
      const px = st.cx + vw / 2 - 1.25 * k, py = st.cy - vh / 2 + 2.1 * k;
      st.pad.setPosition(px, py, 0.8); st.pad.setScale(1.7 * k, 1.7 * k, 0.1);
      st.pad.setOpacity(m.boost ? 0.45 : 0.2);
      if (st.padIcon) { st.padIcon.setPosition(px, py - 0.25 * k, 0.9); st.padIcon.setScale(k, k, k); }
    }
  }
}
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.7, bloomThreshold: 0.55, vignette: 0.4, saturation: 1.15, contrast: 1.05, brightness: 1.0, fringing: 0, sharpen: 0.1 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#7CFFB2', dim: '#C9D2F5', panel: 'rgba(10,12,32,0.88)', gold: '#FFD23C' };
const BG = '#070915';

function arenaScene(name: string): Scene {
  return flatScene(name, BG, 9, POST);
}

/** A round body piece: an unlit sphere reads as a flat disc to the overhead camera. */
function disc(name: string, pos: [number, number, number], d: number, color: string, batch = true): SceneObject {
  return prim(name, 'sphere', pos, [d, d, d], color, { unlit: true, batch });
}

/** Two eyes with pupils looking ahead (+y before turning). */
function eyes(name: string, about: string): SceneObject[] {
  const g = group(name, [0, -60, 0.4], about);
  const parts = [
    child(disc(`${name} white left`, [-0.15, 0.1, 0], 0.24, '#FFFFFF', false), g),
    child(disc(`${name} white right`, [0.15, 0.1, 0], 0.24, '#FFFFFF', false), g),
    child(disc(`${name} pupil left`, [-0.15, 0.15, 0.05], 0.12, '#10142A', false), g),
    child(disc(`${name} pupil right`, [0.15, 0.15, 0.05], 0.12, '#10142A', false), g),
  ];
  return [g, ...parts];
}

export function snakeArenaProject(): Project {
  const p = newProject('Snake Arena', '2d');
  p.example = 'snakearena';
  p.settings.ui = { theme: 'neon', primary: '#2FD27A', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(10,12,32,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('length', 10), newVariable('lenBar', 0), newVariable('target', 45), newVariable('levelName', ''), newVariable('timeText', '2:00'),
    newVariable('kills', 0), newVariable('rank', 1), newVariable('boosting', false),
    newVariable('lb1', ''), newVariable('lb2', ''), newVariable('lb3', ''), newVariable('lb4', ''), newVariable('lb5', ''),
  ];

  const script = newScript('Snake arena', 'developer', SNAKE_SOURCE);
  script.steps = [
    'Scatter orbs over the round arena and put your snake in the middle, the rivals around it.',
    'Your snake turns towards your finger (measured from the middle of the screen); a second finger or the ⚡ pad boosts, burning length into small orbs.',
    'Eating an orb adds its value to your length; orbs near a mouth slide in.',
    'A head touching another snake\'s body (or the red rim) is out: the snake bursts into big orbs. Rivals come back a few seconds later.',
    'Rivals steer by looking ahead along a fan of headings (keep off bodies and the rim, go where the orbs are); cleverer ones cut in front of you. Reach the target length before the clock runs out.',
  ];
  script.settings = [{ key: 'level', label: 'Play this round (0 = the chosen one)', value: 0, min: 0, max: SNAKE_ROUNDS.length, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each round tile from the saved progress: stars, best time, lock.', 'Tap an open round to play it.'];
  picker.settings = [{ key: 'count', label: 'Rounds', value: SNAKE_ROUNDS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Snake HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', color: '#C9D2F5' }),
    el({ type: 'text', text: '{length} / {target}', anchor: 'top', align: 'center', size: 'big', color: '#7CFFB2' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'bar', bind: 'lenBar', max: 100, anchor: 'top', align: 'center', color: '#2FD27A' }),
    el({ type: 'text', text: '⏱ {timeText}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: '{lb1}', anchor: 'top', align: 'right', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: '{lb2}', anchor: 'top', align: 'right', size: 'small', color: '#C9D2F5' }),
    el({ type: 'text', text: '{lb3}', anchor: 'top', align: 'right', size: 'small', color: '#C9D2F5' }),
    el({ type: 'text', text: '{lb4}', anchor: 'top', align: 'right', size: 'small', color: '#C9D2F5' }),
    el({ type: 'text', text: '{lb5}', anchor: 'top', align: 'right', size: 'small', color: '#C9D2F5' }),
    el({ type: 'text', text: 'Hold a finger where you want to go', anchor: 'bottom', align: 'left', color: '#FFFFFF', showWhen: { name: 'length', op: 'lt', value: 16 } }),
    el({ type: 'text', text: 'Second finger or ⚡ to boost · heads die on bodies', anchor: 'bottom', align: 'left', size: 'small', color: '#C9D2F5', showWhen: { name: 'length', op: 'lt', value: 16 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{levelName} · length {length} of {target}', anchor: 'center', color: COLORS.dim })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Rounds', COLORS);
  const menuHud = menuScreen({
    title: ['SNAKE', 'ARENA'], tagline: 'Eat, grow, cut them off.',
    how: ['Hold a finger where you want to go', 'Second finger or ⚡ to boost', '★ {totalStars} / {maxStars}'],
    play: 'Play', playScene: 'Levels',
  }, COLORS);
  p.screens = [hud, pause, results, levelsHudScreen, menuHud];

  // ---- play ----
  const play = arenaScene('Play');
  play.about = 'The arena: a round tiled floor with a red rim (a Paint grid the script paints), the boost pad in the corner, and the hidden templates for body segments, eyes and orbs. The Arena object runs the Snake arena script.';
  const floor = quad('Arena floor', [0, 0, -0.1], SNAKE.floorSize, SNAKE.floorSize, '#FFFFFF', { ignoreTaps: true, about: 'The floor: a Paint grid (dark tiles, the red rim, the dark outside), painted by the script.' });
  floor.behaviours = [newBehaviour('builtin', 'paintGrid', 'Paint grid', { cols: SNAKE.floorCells, rows: SNAKE.floorCells, colors: `none,#1A2045,#151A3A,#FF3D6E,#0B0E22`, smooth: false })];
  const pad = prim('Boost pad', 'sphere', [0, -60, 0.8], [1.7, 1.7, 1.7], '#FFFFFF', { unlit: true, opacity: 0.2 });
  pad.ignoreTaps = true;
  pad.about = 'The boost pad: hold a finger here (or anywhere with a second finger) to boost. The script keeps it in the bottom-right corner.';
  const padIcon = words('Boost pad icon', '⚡', [0, -60, 0.9], 0.8, '#FFE27A');
  const templates: SceneObject[] = [
    hidden(disc('Segment', [0, 0, 0], 0.6, '#7CFFB2'), 'one round piece of a snake\'s body (the script colours and sizes it).'),
    hidden(disc('Orb', [0, 0, 0], 0.3, '#FF5C8A'), 'a glowing orb to eat (the script colours and sizes it).'),
  ];
  const eyeParts = eyes('Eyes', 'Template: a snake\'s eyes (the script puts a pair on every head).');
  eyeParts[0].visible = false; eyeParts[0].ignoreTaps = true;
  const arena = group('Arena', [0, 0, 0], 'Runs the Snake arena script.');
  arena.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  play.objects.push(floor, pad, padIcon, ...templates, ...eyeParts, arena);
  play.hud = [hud.id];
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(SNAKE_ROUNDS.map((_, i) => `${i + 1}`), {
    w: 2.9, h: 2.3, gap: 0.4, cols: 2, center: [0, -0.6], edge: '#7CFFB2', label: '#FFFFFF', stars: '#FFD23C', info: '#E6EEF7',
    labelSize: 0.75, starsSize: 0.45, infoSize: 0.3, labelY: 0.45, starsY: -0.25, infoY: -0.75,
  }, lockArt.id);
  const goals = SNAKE_ROUNDS.map((l, i) => {
    const t = tiles.find((o) => o.name === `Level ${i + 1}`)!;
    return words(`Round ${i + 1} goal`, `length ${l.target} · ${l.bots} rivals`, [t.position[0], t.position[1] - 1.38, 0.02], 0.24, '#C9D2F5');
  });
  const levels = levelsScene(BG, 9, POST, tiles, picker, { count: SNAKE_ROUNDS.length, playScene: 'Play', tileColor: '#1F7A55', doneColor: '#2FA56B', lockedColor: '#22264A', perfectColor: '#C98A00' }, levelsHudScreen.id, goals);

  // ---- menu: a big snake curling round a pile of orbs ----
  const menu = arenaScene('Menu');
  menu.about = 'The title: your snake curled round glowing orbs, a rival sliding past.';
  const deco: SceneObject[] = [];
  const curl = group('Menu snake', [0, 1.6, 0], 'Your snake, turning slowly (Spin built-in).');
  curl.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 14, axis: 'z' })];
  for (let i = 0; i < 46; i++) {
    const t = i / 46, a = t * Math.PI * 3.2, rr = 3.6 - t * 2.2;
    const seg = child(disc(`Menu snake ${i + 1}`, [Math.cos(a) * rr, Math.sin(a) * rr, 0.2 - i * 0.002], 0.9 - t * 0.35, Math.floor(i / 3) % 2 ? SNAKE_LOOKS[0].b : SNAKE_LOOKS[0].a), curl);
    deco.push(seg);
  }
  const headEyes = eyes('Menu eyes', 'The menu snake\'s eyes.');
  // On the head (the outer end of the curl), looking the way it slides.
  headEyes[0].parent = curl.id;
  headEyes[0].position = [3.6, 0, 0.4];
  headEyes[0].scale = [1.5, 1.5, 1.5];
  headEyes[0].rotation = [0, 0, 180];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996, d = 0.4 + Math.sqrt(i) * 0.38;
    deco.push(disc(`Menu orb ${i + 1}`, [Math.cos(a) * d, 1.6 + Math.sin(a) * d, 0.1], 0.22 + (i % 3) * 0.08, ORB_COLORS[i % ORB_COLORS.length]));
  }
  for (let i = 0; i < 30; i++) {
    const a = i * 1.7, d = 5 + (i % 5) * 1.1;
    deco.push(disc(`Menu far orb ${i + 1}`, [Math.cos(a) * d, Math.sin(a) * d - 1, 0.05], 0.18 + (i % 2) * 0.1, ORB_COLORS[(i + 3) % ORB_COLORS.length]));
  }
  const rival = group('Menu rival', [-3.8, -5.2, 0], 'A rival sliding back and forth (Back and forth built-in).');
  rival.behaviours = [newBehaviour('builtin', 'shuttleMove', 'Back and forth', { dx: 7.6, dy: 0, dz: 0, seconds: 3.2, pause: 0.3, ease: 'smooth' })];
  for (let i = 0; i < 14; i++) deco.push(child(disc(`Menu rival ${i + 1}`, [-i * 0.42, Math.sin(i * 0.6) * 0.3, 0.15 - i * 0.002], 0.7, Math.floor(i / 3) % 2 ? SNAKE_LOOKS[1].b : SNAKE_LOOKS[1].a), rival));
  const counter = group('Star counter', [0, 0, 0], 'Runs the Level picker with no tiles here, so the menu can show the star total.');
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: SNAKE_ROUNDS.length, playScene: 'Play' })];
  menu.objects.push(curl, rival, ...deco, ...headEyes, counter);
  menu.hud = [menuHud.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
