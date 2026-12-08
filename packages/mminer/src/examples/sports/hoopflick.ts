/**
 * Hoop Flick: flick basketballs at a hoop in a night arena. Swipe up from the bottom of the screen:
 * the direction of the swipe aims left or right, its speed sets how far the ball flies on its arc.
 * The ball bounces off the rim and the backboard for real, drops through the net, and a clean swish
 * scores more than a rattle-in. Three makes in a row light the ball on fire (double points until a
 * miss). Six timed stages: the hoop starts still, then steps back, slides side to side, rides up and
 * down and finally loops in a figure of eight; beat each stage's target for a star, more for more.
 *
 * Built the way a studio user would: the arena, the hoop (backboard, rim, net, pole) and four
 * library basketballs are scene objects; the play script runs a small fixed-step ball simulation
 * (HOOP_CORE: gravity, a torus rim, a flat backboard, the floor, the net) and moves the art. A gentle
 * aim assist pulls a near miss toward the hoop, less on later stages. The tests drive the core with a
 * bot that works out the flick a stage needs, moving hoops included.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule, saveProgressRule, when, type ScreenColors } from '../arcadekit';
import { child, group, libModel, model, prim } from './kit';

export interface HoopStage { name: string; z: number; ax: number; wx: number; ay: number; wy: number; time: number; target: number; assist: number }

export const HOOP_STAGES: HoopStage[] = [
  { name: 'Warm Up', z: -4.6, ax: 0, wx: 0, ay: 0, wy: 0, time: 40, target: 24, assist: 0.42 },
  { name: 'Long Range', z: -5.8, ax: 0, wx: 0, ay: 0, wy: 0, time: 40, target: 26, assist: 0.36 },
  { name: 'Side Step', z: -5, ax: 0.7, wx: 0.9, ay: 0, wy: 0, time: 40, target: 24, assist: 0.32 },
  { name: 'Swing Shift', z: -5, ax: 1.05, wx: 1.5, ay: 0, wy: 0, time: 40, target: 22, assist: 0.28 },
  { name: 'Elevator', z: -5.2, ax: 0.55, wx: 1.1, ay: 0.35, wy: 1.7, time: 40, target: 22, assist: 0.25 },
  { name: 'Showtime', z: -5.4, ax: 1.0, wx: 1.25, ay: 0.3, wy: 2.5, time: 45, target: 20, assist: 0.22 },
];

export const HOOP_CORE = `// ---- Hoop Flick core: the stage, the flick, the ball flight, rim, backboard, net, scoring ----
// Metres: x right, y up, z towards the camera (the hoop is at negative z). The ball waits at REST.
const DT = 1 / 240, G = 9.81;
const BALL_R = 0.12, RIM_Y = 3.05, RIM_R = 0.25, TUBE = 0.012, BOARD_GAP = 0.4;
const BOARD_W = 1.8, BOARD_BOTTOM = 2.9, BOARD_TOP = 3.95;
const REST = [0, 1.15, -0.35], ELEV = 63 * Math.PI / 180;     // a high arc: the ball drops into the rim at about 45-50 degrees
const RIM_BOUNCE = 0.55, BOARD_BOUNCE = 0.62, FLOOR_BOUNCE = 0.62;
const MAX_FLYING = 3, RELOAD = 0.35;
const STAGES = ${JSON.stringify(HOOP_STAGES)};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function newRound(stageNo) {
  const S = STAGES[clamp(Math.floor(stageNo || 1), 1, STAGES.length) - 1];
  return { S, stage: clamp(Math.floor(stageNo || 1), 1, STAGES.length), t: 0, timeLeft: S.time, balls: [], reload: 0, score: 0, makes: 0, shots: 0, swishes: 0, streak: 0, fire: false, best: 0, over: false, events: [], nextId: 1 };
}

/** Where the rim's centre is at time t. */
function hoopAt(st, t) {
  const S = st.S;
  return [S.ax * Math.sin(S.wx * t), RIM_Y + S.ay * Math.sin(S.wy * t), S.z];
}

/** Launch speed and heading for a flick: swipe = { dx, dy } (screen direction, dy < 0 is up) and speed in screen heights per second. */
function flickToLaunch(sw) {
  const l = Math.hypot(sw.dx, sw.dy) || 1;
  if (-sw.dy / l < 0.35) return null;                         // not upwards enough: not a shot
  const phi = clamp(Math.atan2(sw.dx / l, -sw.dy / l), -0.7, 0.7);
  return { v: clamp(6 + sw.speed * 1.3, 6, 11.5), yaw: phi * 0.55 };
}
/** The flick that gives a launch (the bot, and the tests). */
function launchToFlick(v, yaw) {
  const phi = yaw / 0.55;
  return { dx: Math.sin(phi), dy: -Math.cos(phi), speed: (v - 6) / 1.3 };
}

/** Speed and heading to reach point P (at rim height) from REST at the fixed elevation, or null. */
function launchTo(P) {
  const dx = P[0] - REST[0], dz = P[2] - REST[2], D = Math.hypot(dx, dz), dy = P[1] - REST[1];
  const den = 2 * Math.cos(ELEV) * Math.cos(ELEV) * (D * Math.tan(ELEV) - dy);
  if (den <= 0) return null;
  return { v: Math.sqrt(G * D * D / den), yaw: Math.atan2(dx, -dz), T: D / (Math.sqrt(G * D * D / den) * Math.cos(ELEV)) };
}
/** Where a launch comes down through rim height (on the way down), and when. */
function landing(v, yaw, y) {
  const vy = v * Math.sin(ELEV), vh = v * Math.cos(ELEV);
  const dy = y - REST[1];
  const disc = vy * vy - 2 * G * dy;
  if (disc < 0) return null;
  const T = (vy + Math.sqrt(disc)) / G;
  return { x: REST[0] + Math.sin(yaw) * vh * T, z: REST[2] - Math.cos(yaw) * vh * T, T };
}

/** Throws a ball for a flick; the aim assist pulls a near miss toward the hoop. Returns the ball or null. */
function throwBall(st, sw) {
  if (st.over || st.reload > 0 || st.balls.filter((b) => b.flying).length >= MAX_FLYING) return null;
  const L = flickToLaunch(sw);
  if (!L) return null;
  let v = L.v, yaw = L.yaw;
  const land = landing(v, yaw, RIM_Y);
  if (land) {
    const H = hoopAt(st, st.t + land.T);
    const miss = Math.hypot(land.x - H[0], land.z - H[2]);
    if (miss < st.S.assist) {
      const k = 0.7 * (1 - miss / st.S.assist) + 0.3;
      const aim = [land.x + (H[0] - land.x) * k, H[1], land.z + (H[2] - land.z) * k];
      const fix = launchTo(aim);
      if (fix) { v = fix.v; yaw = fix.yaw; }
    }
  }
  const vh = v * Math.cos(ELEV);
  const b = { id: st.nextId++, p: REST.slice(), v: [Math.sin(yaw) * vh, v * Math.sin(ELEV), -Math.cos(yaw) * vh], flying: true, touched: false, board: false, rim: 0, scored: false, above: false, life: 0, spin: v * 3, bounces: 0 };
  st.balls.push(b);
  st.shots++; st.reload = RELOAD;
  st.events.push({ e: "throw", id: b.id, v, yaw });
  return b;
}

/** One fixed step for every ball. */
function stepBall(st, b) {
  const H = hoopAt(st, st.t);
  b.v[1] -= G * DT;
  const py = b.p[1];
  for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * DT;
  b.life += DT;
  // Backboard: a flat face BOARD_GAP behind the rim's centre.
  const bz = H[2] - BOARD_GAP, top = BOARD_TOP + (H[1] - RIM_Y), bottom = BOARD_BOTTOM + (H[1] - RIM_Y);
  if (b.v[2] < 0 && b.p[2] - BALL_R < bz && b.p[2] > bz - 0.25 && Math.abs(b.p[0] - H[0]) < BOARD_W / 2 + BALL_R * 0.5 && b.p[1] > bottom - BALL_R * 0.5 && b.p[1] < top + BALL_R * 0.5) {
    b.p[2] = bz + BALL_R;
    const sp = -b.v[2];
    b.v[2] = sp * BOARD_BOUNCE; b.v[0] *= 0.85; b.v[1] *= 0.85;
    b.touched = true; b.board = true;
    st.events.push({ e: "board", id: b.id, speed: sp, x: b.p[0], y: b.p[1], z: b.p[2] });
  }
  // Rim: a torus lying flat; push the ball out of its tube and bounce.
  let hx = b.p[0] - H[0], hz = b.p[2] - H[2];
  const hl = Math.hypot(hx, hz);
  if (hl < 1e-6) { hx = 1; hz = 0; } else { hx /= hl; hz /= hl; }
  const q = [H[0] + hx * RIM_R, H[1], H[2] + hz * RIM_R];
  const d = [b.p[0] - q[0], b.p[1] - q[1], b.p[2] - q[2]], dl = Math.hypot(d[0], d[1], d[2]);
  if (dl < BALL_R + TUBE && dl > 1e-6) {
    const n = [d[0] / dl, d[1] / dl, d[2] / dl];
    for (let k = 0; k < 3; k++) b.p[k] = q[k] + n[k] * (BALL_R + TUBE);
    const vn = b.v[0] * n[0] + b.v[1] * n[1] + b.v[2] * n[2];
    if (vn < 0) {
      for (let k = 0; k < 3; k++) b.v[k] -= (1 + RIM_BOUNCE) * vn * n[k];
      for (let k = 0; k < 3; k++) b.v[k] *= 0.9;
      b.touched = true; b.rim++;
      if (-vn > 0.4) st.events.push({ e: "rim", id: b.id, speed: -vn, x: b.p[0], y: b.p[1], z: b.p[2] });
    }
  }
  // Through the hoop: the centre crosses rim height going down, inside the ring.
  const inside = Math.hypot(b.p[0] - H[0], b.p[2] - H[2]) < RIM_R - 0.02;
  if (!b.scored && py >= H[1] && b.p[1] < H[1] && b.v[1] < 0 && inside) {
    b.scored = true;
    score(st, b);
  }
  // The net slows a ball dropping through it and keeps it in.
  if (b.scored && b.p[1] < H[1] && b.p[1] > H[1] - 0.45) {
    for (let k = 0; k < 3; k++) b.v[k] *= 0.985;
    b.v[0] += (H[0] - b.p[0]) * 0.8; b.v[2] += (H[2] - b.p[2]) * 0.8;
  }
  // Floor.
  if (b.p[1] - BALL_R < 0) {
    b.p[1] = BALL_R;
    if (b.v[1] < 0) {
      const sp = -b.v[1];
      b.v[1] = sp * FLOOR_BOUNCE; b.v[0] *= 0.8; b.v[2] *= 0.8; b.bounces++;
      if (sp > 1) st.events.push({ e: "floor", id: b.id, speed: sp, x: b.p[0], y: 0, z: b.p[2] });
      if (b.flying && !b.scored) miss(st, b);
      b.flying = false;
    }
  }
  if (b.flying && !b.scored && (b.life > 4 || b.p[2] < H[2] - 3)) { miss(st, b); b.flying = false; }
  if (b.scored && b.p[1] < H[1] - 0.6) b.flying = false;
}

function score(st, b) {
  const swish = !b.touched;
  st.streak++; st.makes++;
  if (swish) st.swishes++;
  const lit = st.fire;
  let pts = swish ? 3 : 2;
  if (lit) pts *= 2;
  st.score += pts;
  if (!st.fire && st.streak >= 3) { st.fire = true; st.events.push({ e: "fire", on: true }); }
  st.best = Math.max(st.best, st.streak);
  st.events.push({ e: "score", id: b.id, pts, swish, bank: b.board && !b.rim, rim: b.rim, fire: lit, streak: st.streak, x: b.p[0], y: b.p[1], z: b.p[2] });
}
function miss(st, b) {
  if (b.missed) return;
  b.missed = true;
  st.streak = 0;
  if (st.fire) { st.fire = false; st.events.push({ e: "fire", on: false }); }
  st.events.push({ e: "miss", id: b.id });
}

/** Advances the round by one fixed step: the clock, the reload and every ball. */
function stepRound(st) {
  if (st.over) return;
  st.t += DT;
  st.reload = Math.max(0, st.reload - DT);
  if (st.timeLeft > 0) {
    st.timeLeft = Math.max(0, st.timeLeft - DT);
    if (st.timeLeft === 0) st.events.push({ e: "buzzer" });
  }
  for (const b of st.balls) if (b.flying || b.life < 6) { stepBall(st, b); if (!b.flying) b.life += DT; }
  st.balls = st.balls.filter((b) => b.life < 6);
  // The round ends when the clock is out and nothing is in the air.
  if (st.timeLeft === 0 && !st.balls.some((b) => b.flying)) { st.over = true; st.events.push({ e: "over", score: st.score }); }
}

/** The flick a steady player would make now: aims where the hoop will be when the ball gets there. */
function botFlick(st, err) {
  let P = hoopAt(st, st.t), L = null;
  for (let i = 0; i < 4; i++) { L = launchTo(P); if (!L) return null; P = hoopAt(st, st.t + L.T); }
  const f = launchToFlick(L.v * (1 + (err || 0)), L.yaw);
  return f;
}

/** Stars for a score: the target for one, 1.6 times it for two, 2.4 times for three. */
function starsFor(S, score) { return score >= S.target * 2.4 ? 3 : score >= S.target * 1.6 ? 2 : score >= S.target ? 1 : 0; }
`;

export const HOOP_PLAY_SOURCE = HOOP_CORE + PROGRESS_JS + `
// ---- the arena on screen: balls, hoop, net, juice ----
function hoopArt(self, H) {
  const S = self.st.S;
  if (self.hoop) self.hoop.setPosition(H[0], H[1] - RIM_Y, S.z);
}

function ballArt(self, game) {
  const st = self.st;
  const used = {};
  for (const b of st.balls) {
    let a = self.slots[b.id];
    if (!a) { a = self.pool.find((x) => !Object.values(self.slots).includes(x)); if (!a) continue; self.slots[b.id] = a; }
    used[b.id] = true;
    if (!a.visible) a.show();
    b.rot = (b.rot || 0) + b.spin * 0.6;
    a.setPosition(b.p[0], b.p[1] - BALL_R, b.p[2]);
    a.setRotation(-b.rot, 0, 0);
    const fade = b.life > 5 ? Math.max(0, 6 - b.life) : 1;
    a.setOpacity(fade);
    if (st.fire && b.flying && self.fireTick <= 0) game.burst([b.p[0], b.p[1], b.p[2]], { color: "#FF8A1F", color2: "#FFE066", count: 4, speed: 0.6, size: 0.09, life: 0.35, gravity: -2 });
  }
  for (const id of Object.keys(self.slots)) if (!used[id]) { const a = self.slots[id]; a.hide(); delete self.slots[id]; }
  // The ball waiting at the bottom (follows the finger a little while you swipe).
  if (self.ready) {
    const canThrow = !st.over && st.timeLeft > 0 && st.reload <= 0 && st.balls.filter((b) => b.flying).length < MAX_FLYING;
    if (canThrow) {
      if (!self.ready.visible) { self.ready.show(); self.ready.setScale(0.01, 0.01, 0.01); game.tween(self.ready, { scale: self.readyScale }, 0.18, { ease: "back" }); }
      const off = self.drag ? self.drag.off : [0, 0];
      self.ready.setPosition(REST[0] + off[0], REST[1] - BALL_R + off[1], REST[2]);
      self.ready.setRotation(0, game.time * 40, 0);
    } else if (self.ready.visible) self.ready.hide();
  }
  if (self.flame) {
    if (st.fire) { if (!self.flame.visible) self.flame.show(); const s = 1 + Math.sin(game.time * 20) * 0.08; self.flame.setScale(s, s, s); }
    else if (self.flame.visible) self.flame.hide();
  }
  self.fireTick = self.fireTick <= 0 ? 0.04 : self.fireTick - game.dt;
}

function react(self, game, ev) {
  const st = self.st;
  if (ev.e === "throw") { game.sound("whoosh", 0.45); return; }
  if (ev.e === "rim") {
    game.note(ev.speed > 2 ? "A5" : "E5", 0.07, { wave: "square", volume: Math.min(0.22, 0.05 + ev.speed * 0.04) });
    game.note("A4", 0.12, { wave: "triangle", volume: Math.min(0.18, ev.speed * 0.04), delay: 0.01 });
    if (ev.speed > 2.5) game.shake(0.02, 0.12);
    if (self.rim && ev.speed > 1) game.tween(self.rim, { scale: [1.05, 1, 1.05] }, 0.04, { then: () => game.tween(self.rim, { scale: [1, 1, 1] }, 0.25, { ease: "elastic" }) });
    return;
  }
  if (ev.e === "board") { game.sound("hit", Math.min(0.8, 0.2 + ev.speed * 0.08)); if (self.board) self.board.flash("#FFFFFF", 0.06); return; }
  if (ev.e === "floor") { game.note(ev.speed > 3 ? "C3" : "G2", 0.08, { wave: "sine", volume: Math.min(0.3, ev.speed * 0.05) }); return; }
  if (ev.e === "score") {
    const at = [ev.x, ev.y + 0.4, ev.z];
    const label = (ev.swish ? "SWISH! " : ev.bank ? "BANK! " : "") + "+" + ev.pts;
    game.popText(label, at, { color: ev.fire ? "#FF8A1F" : ev.swish ? "#5FE3FF" : "#FFFFFF", size: ev.swish ? 0.42 : 0.34, life: 0.9 });
    game.burst([ev.x, ev.y - 0.2, ev.z], { color: ev.fire ? "#FF8A1F" : "#FFFFFF", color2: ev.swish ? "#5FE3FF" : "#FFD23C", count: ev.swish ? 26 : 14, speed: 2.2, size: 0.08, shape: "star" });
    game.sound(ev.swish ? "whoosh" : "point", 0.7);
    game.note(["C5", "E5", "G5", "C6", "E6", "G6"][Math.min(5, ev.streak - 1)], 0.14, { wave: "triangle", volume: 0.22 });
    if (ev.swish || ev.fire) game.sound("crowd", 0.45);
    if (self.net) { game.tween(self.net, { scale: [1.12, 0.78, 1.12] }, 0.07, { then: () => game.tween(self.net, { scale: [1, 1, 1] }, 0.4, { ease: "elastic" }) }); }
    game.vibrate(ev.swish ? 25 : 12);
    return;
  }
  if (ev.e === "miss") { if (st.streak === 0 && self.lastStreak >= 2) game.popText("Streak over", [0, 2.2, -2.5], { color: "#C9D2DE", size: 0.25 }); return; }
  if (ev.e === "fire") {
    if (ev.on) { game.flash("#FF8A1F", 0.25); game.sound("combo", 0.7); game.popText("ON FIRE! x2", [0, 3.9, st.S.z + 0.6], { color: "#FF8A1F", size: 0.55, life: 1.3 }); game.postPulse({ bloom: 0.9 }, 0.8); game.vibrate(40); }
    else game.sound("fail", 0.35);
    return;
  }
  if (ev.e === "buzzer") { game.sound("whistle", 0.8); game.flash("#FFFFFF", 0.15); if (st.balls.some((b) => b.flying)) game.slowMotion(0.45, 1.2); return; }
  if (ev.e === "over") { finish(self, game); return; }
}

function finish(self, game) {
  const st = self.st;
  if (self.ended) return;
  self.ended = true;
  if (self.demo) { game.wait(1, () => { self.st = newRound(1); self.ended = false; }); return; }
  const stars = starsFor(st.S, st.score);
  const won = stars > 0;
  const pct = st.shots ? Math.round(st.makes / st.shots * 100) : 0;
  game.set("won", won);
  game.set("canNext", won && st.stage < STAGES.length);
  game.set("resultTitle", stars === 3 ? "Unstoppable!" : won ? "Stage cleared!" : "Time!");
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", st.score + " points" + (won ? "" : " · " + st.S.target + " to pass"));
  game.set("resultLine2", st.makes + "/" + st.shots + " (" + pct + "%) · " + st.swishes + " swish · best streak " + st.best);
  if (won) recordLevel(game, st.stage, stars, st.score, st.score + " pts", false);
  if (won) { game.sound("cheer", 0.8); game.sound("crowd", 0.6); game.postPulse({ bloom: 0.8 }, 1); }
  else game.sound("over", 0.6);
  game.wait(1.2, () => game.showScreen("Results"));
}

behaviour("Hoop flick", {
  settings: { demo: false },
  start(me, game) {
    const n = this.demo ? 1 : clamp(Math.floor(Number(game.get("level") || 1)), 1, STAGES.length);
    this.st = newRound(n);
    this.acc = 0; this.ended = false; this.drag = null; this.slots = {}; this.fireTick = 0; this.lastStreak = 0; this.demoT = 1;
    this.pool = [1, 2, 3, 4].map((k) => game.find("Ball " + k)).filter((a) => a);
    for (const a of this.pool) a.hide();
    this.ready = game.find("Ready ball"); this.readyScale = this.ready ? this.ready.scale : [1, 1, 1];
    this.hoop = game.find("Hoop"); this.rim = game.find("Rim"); this.board = game.find("Backboard"); this.net = game.find("Net"); this.flame = game.find("Fire ring");
    if (this.flame) this.flame.hide();
    const S = this.st.S;
    game.set("stageName", n + " · " + S.name); game.set("score", 0); game.set("timeLeft", S.time); game.set("target", S.target); game.set("streak", 0); game.set("fire", false);
    hoopArt(this, hoopAt(this.st, 0));
    game.fitWidth(4.4, 1 - S.z);                                    // the backboard and its sway fill the width
    if (!this.demo) {
      game.popText(S.name, [0, 3.8, S.z + 0.6], { color: "#FFFFFF", size: 0.6, life: 1.4 });
      game.popText("Score " + S.target + " in " + S.time + " s", [0, 3.3, S.z + 0.6], { color: "#FFD23C", size: 0.32, life: 1.4 });
      game.sound("whistle", 0.5);
    }
  },
  update(me, game, dt) {
    const st = this.st;
    if (this.demo && !st.over) {
      this.demoT -= dt;
      if (this.demoT <= 0) { const f = botFlick(st, (Math.random() - 0.5) * 0.04); if (f) throwBall(st, f); this.demoT = 1.1 + Math.random() * 0.6; }
      if (st.timeLeft < 5) st.timeLeft = 30;
    }
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT && !st.over) {
      this.acc -= DT;
      stepRound(st);
      for (const ev of st.events) react(this, game, ev);
      st.events.length = 0;
    }
    if (st.over && !this.ended) finish(this, game);
    hoopArt(this, hoopAt(st, st.t));
    ballArt(this, game);
    this.lastStreak = st.streak;
    if (!this.demo) {
      const tl = Math.ceil(st.timeLeft);
      if (game.get("timeLeft") !== tl) { game.set("timeLeft", tl); if (tl <= 5 && tl > 0) game.note("C6", 0.05, { wave: "square", volume: 0.12 }); }
      if (game.get("score") !== st.score) game.set("score", st.score);
      if (game.get("streak") !== st.streak) game.set("streak", st.streak);
      if (game.get("fire") !== st.fire) game.set("fire", st.fire);
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (this.demo || this.st.over) return;
      const sc = game.screen || { width: 390, height: 844 };
      if (p.y < sc.height * 0.45) return;
      this.drag = { x0: p.x, y0: p.y, samples: [[game.time, p.x, p.y]], off: [0, 0] };
    },
    pointerMove(me, game, p) {
      const d = this.drag;
      if (!d) return;
      d.samples.push([game.time, p.x, p.y]);
      if (d.samples.length > 12) d.samples.shift();
      const sc = game.screen || { width: 390, height: 844 };
      d.off = [clamp((p.x - d.x0) / sc.height * 1.2, -0.25, 0.25), clamp(-(p.y - d.y0) / sc.height * 1.2, -0.1, 0.25)];
    },
    pointerUp(me, game, p) {
      const d = this.drag;
      this.drag = null;
      if (!d || (p && p.cancelled)) return;         // a touch a game feed took back never throws
      d.samples.push([game.time, p.x, p.y]);
      const sc = game.screen || { width: 390, height: 844 };
      // Speed from the last moments of the swipe; direction from the whole swipe.
      const last = d.samples[d.samples.length - 1];
      let first = d.samples[0];
      for (const s of d.samples) if (last[0] - s[0] <= 0.12) { first = s; break; }
      const dtm = Math.max(1 / 60, last[0] - first[0]);
      const speed = Math.hypot(last[1] - first[1], last[2] - first[2]) / dtm / sc.height;
      const dx = p.x - d.x0, dy = p.y - d.y0;
      if (Math.hypot(dx, dy) < sc.height * 0.04) return;
      const b = throwBall(this.st, { dx, dy, speed });
      if (!b) { if (this.st.reload > 0 || this.st.over) return; game.popText("Swipe up!", [0, 1.6, -1], { color: "#FFFFFF", size: 0.18 }); }
    },
  },
});
`;

// ---------- the arena ----------

const FLOOR = '#C98B4E', FLOOR_DARK = '#B07640', PAINT = '#1F4FA8', LINE = '#F4F1E6';
const POST: PostSettings = { enabled: true, bloom: 0.45, bloomThreshold: 0.72, vignette: 0.38, saturation: 1.12, contrast: 1.06, brightness: 1.0, fringing: 0, sharpen: 0.15 };

function arenaScene(name: string): Scene {
  const s = newScene(name, '3d');
  s.post = { ...POST };
  s.look = 'night';
  s.lookOverrides = { sky: '#0B1020', horizon: '#1A2340', ambient: '#8C93B8', sun: '#FFF1D6', sunIntensity: 1.3, shadows: true, fog: true, fogColor: '#0E1428', fogStart: 14, fogEnd: 40, exposure: 1.05, toneMapping: 'aces' };
  s.floorY = null;
  s.gravity = 0;
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF1D6', intensity: 1.3, shadows: true };
  sun.rotation = [-62, 20, 0];
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 1.6, 1.0];
  cam.rotation = [2, 0, 0];
  cam.camera = { fov: 64, ortho: false, orthoHeight: 8, near: 0.05, far: 80, main: true, clearColor: '#0B1020' };
  cam.about = 'Behind the shooter, low: the ball at the bottom, the hoop in the upper third.';
  return s;
}

/** The court, the key, the stands with a crowd of coloured blocks, the lights. */
function arena(): SceneObject[] {
  const out: SceneObject[] = [
    prim('Court', 'box', [0, -0.05, -6], [16, 0.1, 22], FLOOR, { gloss: 0.7 }),
    prim('Court boards', 'box', [0, -0.045, -6], [0.04, 0.1, 22], FLOOR_DARK),
    prim('Key paint', 'box', [0, 0.002, -3.4], [3.6, 0.01, 5.6], PAINT, { gloss: 0.6 }),
    prim('Key line L', 'box', [-1.8, 0.008, -3.4], [0.06, 0.01, 5.6], LINE),
    prim('Key line R', 'box', [1.8, 0.008, -3.4], [0.06, 0.01, 5.6], LINE),
    prim('Free throw line', 'box', [0, 0.008, -0.6], [3.66, 0.01, 0.06], LINE),
    prim('Free throw circle', 'torus', [0, 0.008, -0.6], [3.6, 0.02, 3.6], LINE),
    prim('Baseline', 'box', [0, 0.008, -6.6], [16, 0.01, 0.06], LINE),
    prim('Back wall', 'box', [0, 3, -9.5], [22, 8, 0.4], '#141B33'),
    prim('Banner', 'box', [0, 5.2, -9.25], [7, 1.1, 0.1], '#E5383B', { emissive: '#5A0A0C' }),
  ];
  // Crowd: rows of seats with fans (blocks in team colours) on both sides and behind.
  const fans = ['#E5383B', '#FFD23C', '#2B6CFF', '#F4F1E6', '#1FA34A', '#FF7A1A'];
  for (let row = 0; row < 3; row++) {
    out.push(prim(`Stand row ${row + 1}`, 'box', [0, 0.6 + row * 0.8, -8.6 + row * 0.5], [20, 0.5, 0.9], '#232B4A', { batch: true }));
    for (let i = 0; i < 26; i++) {
      const x = -9.5 + i * 0.75 + (row % 2) * 0.35;
      out.push(prim(`Fan ${row + 1}-${i + 1}`, 'box', [x, 1.05 + row * 0.8, -8.6 + row * 0.5], [0.42, 0.5, 0.3], fans[(i * 7 + row * 3) % fans.length], { batch: true }));
    }
  }
  for (const s of [-1, 1]) {
    out.push(prim(`Side stand ${s > 0 ? 'R' : 'L'}`, 'box', [s * 7.5, 1, -4], [1.6, 2, 12], '#1B2240'));
    for (let i = 0; i < 10; i++) out.push(prim(`Side fan ${s > 0 ? 'R' : 'L'} ${i + 1}`, 'box', [s * 7.2, 2.25, -9 + i * 1.1], [0.35, 0.5, 0.45], fans[(i * 5 + (s > 0 ? 2 : 0)) % fans.length], { batch: true }));
  }
  // Arena lights.
  // Ceiling lamps sit above the top of the frame: lower, they showed as blobs behind the score and timer.
  for (let i = 0; i < 5; i++) out.push(prim(`Light ${i + 1}`, 'sphere', [-6 + i * 3, 10.5, -7.5], [0.7, 0.35, 0.7], '#FFF6D8', { emissive: '#FFE9B0', unlit: true }));
  const spot = newObject('light', 'Hoop light', [0, 7, -2]);
  spot.light = { type: 'spot', color: '#FFE9C4', intensity: 2.2, shadows: false, range: 14, angle: 40 };
  spot.rotation = [-80, 0, 0];
  out.push(spot);
  return out;
}

/** A flat ring of short boxes (a thin hoop the primitive torus cannot make): `count` bits around `r`. */
function ring(prefix: string, parent: SceneObject, r: number, y: number, count: number, thick: number, color: string, o: { emissive?: string; unlit?: boolean; opacity?: number; gloss?: number; metalness?: number } = {}): SceneObject[] {
  const out: SceneObject[] = [];
  const len = 2 * r * Math.sin(Math.PI / count) * 1.08;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const b = prim(`${prefix} ${i + 1}`, 'box', [r * Math.cos(a), y, r * Math.sin(a)], [len, thick, thick], color, o);
    out.push(child(b, parent, [0, -(a * 180) / Math.PI - 90, 0]));
  }
  return out;
}

/** Net strands from the rim down to a narrower bottom ring, leaning in. */
function strands(parent: SceneObject, top: number, bottom: number, depth: number, count: number): SceneObject[] {
  const out: SceneObject[] = [];
  const lean = Math.atan2(top - bottom, depth), len = Math.hypot(top - bottom, depth);
  for (let i = 0; i < count; i++) {
    const a = ((i + 0.5) / count) * Math.PI * 2, mid = (top + bottom) / 2;
    const b = prim(`Net strand ${i + 1}`, 'box', [mid * Math.cos(a), -depth / 2, mid * Math.sin(a)], [0.014, len, 0.014], '#F4F1E6', { opacity: 0.85 });
    out.push(child(b, parent, [0, -(a * 180) / Math.PI, -(lean * 180) / Math.PI]));
  }
  return out;
}

/** The hoop: pole, arm, backboard with its box, a thin orange rim, a white net, a ring of flames. Its origin moves with the rim's offset from 3.05 m. */
function hoop(z: number): SceneObject[] {
  const g = group('Hoop', [0, 0, z], 'The hoop: the play script slides and lifts it on later stages. The rim is 3.05 m up, the board 0.4 m behind the rim\'s centre.');
  const bz = -0.4;
  const rim = child(group('Rim', [0, 3.05, 0], 'The rim: 50 cm across, made of short bits. The ball bounces off it in the play script.'), g);
  const net = child(group('Net', [0, 3.05, 0], 'The net under the rim: it squashes when a ball drops through.'), g);
  const fire = child(group('Fire ring', [0, 3.07, 0], 'Flames around the rim while the shooter is ON FIRE (shown by the play script).'), g);
  return [g,
    child(prim('Pole', 'cylinder', [0, 1.7, bz - 0.9], [0.16, 3.4, 0.16], '#3A4258', { shadows: true }), g),
    child(prim('Pole pad', 'box', [0, 0.9, bz - 0.9], [0.32, 1.8, 0.32], '#1F4FA8'), g),
    child(prim('Arm', 'box', [0, 3.35, bz - 0.45], [0.12, 0.12, 0.9], '#3A4258'), g),
    child(prim('Backboard', 'box', [0, 3.425, bz - 0.03], [1.8, 1.05, 0.05], '#DDE6F2', { gloss: 0.9, opacity: 0.85, shadows: true }), g),
    child(prim('Board frame top', 'box', [0, 3.94, bz - 0.005], [1.8, 0.05, 0.03], '#E5383B'), g),
    child(prim('Board frame bottom', 'box', [0, 2.91, bz - 0.005], [1.8, 0.05, 0.03], '#E5383B'), g),
    child(prim('Board frame L', 'box', [-0.885, 3.425, bz - 0.005], [0.05, 1.05, 0.03], '#E5383B'), g),
    child(prim('Board frame R', 'box', [0.885, 3.425, bz - 0.005], [0.05, 1.05, 0.03], '#E5383B'), g),
    child(prim('Box line top', 'box', [0, 3.46, bz + 0.002], [0.59, 0.035, 0.01], '#E5383B'), g),
    child(prim('Box line L', 'box', [-0.28, 3.25, bz + 0.002], [0.035, 0.45, 0.01], '#E5383B'), g),
    child(prim('Box line R', 'box', [0.28, 3.25, bz + 0.002], [0.035, 0.45, 0.01], '#E5383B'), g),
    child(prim('Rim bracket', 'box', [0, 3.03, bz + 0.08], [0.16, 0.04, 0.18], '#FF6A1A'), g),
    rim, ...ring('Rim bit', rim, 0.262, 0, 24, 0.024, '#FF6A1A', { gloss: 0.6, metalness: 0.3 }),
    net, ...strands(net, 0.25, 0.15, 0.45, 12), ...ring('Net loop', net, 0.2, -0.22, 14, 0.012, '#F4F1E6', { opacity: 0.85 }), ...ring('Net bottom', net, 0.15, -0.45, 12, 0.014, '#F4F1E6', { opacity: 0.85 }),
    fire, ...ring('Flame', fire, 0.3, 0, 16, 0.07, '#FF8A1F', { emissive: '#FF6A00', unlit: true, opacity: 0.85 }),
  ];
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FF8A1F', dim: '#C9D2DE', panel: 'rgba(10,14,32,0.88)', gold: '#FFD23C' };

export function hoopFlickProject(): Project {
  const p = newProject('Hoop Flick', '3d');
  p.example = 'hoopflick';
  p.settings.ui = { theme: 'neon', primary: '#FF8A1F', accent: '#5FE3FF', text: '#FFFFFF', panel: 'rgba(10,14,32,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('stageName', ''), newVariable('score', 0), newVariable('timeLeft', 40), newVariable('target', 0), newVariable('streak', 0), newVariable('fire', false),
  ];
  const ballLib = libModel(p, 'sport-basketball-3d');

  const play = newScript('Hoop flick', 'developer', HOOP_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Shoot by itself (the title screen)', value: false }];
  play.steps = [
    'A ball waits at the bottom. Swipe up from the lower half of the screen: the direction aims left or right, the speed of the end of the swipe sets how far it flies (a fixed 55° arc).',
    'A near miss is pulled a little toward the hoop (less on later stages). Up to three balls fly at once.',
    'Each ball flies under gravity: it bounces off the rim (a ring of tube) and the backboard, drops through the net (which slows it) and bounces on the floor.',
    'A basket is 2, a swish (nothing touched) 3; three in a row light the ball ON FIRE: double points until a miss.',
    'Beat the stage target before the buzzer for a star (1.6× for two, 2.4× for three). Later stages move the hoop.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each stage tile from the saved progress: stars, best score, lock.', 'Tap an open stage to play it.'];
  picker.settings = [{ key: 'count', label: 'Stages', value: HOOP_STAGES.length, min: 1, max: 20, step: 1 }];
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Court HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{stageName}', anchor: 'top', align: 'left', size: 'small', color: '#C9D2DE' }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'left', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Target {target}', anchor: 'top', align: 'right', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: '🔥 ON FIRE · x2', anchor: 'top', align: 'center', size: 'normal', color: '#FF8A1F', showWhen: { name: 'fire', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Streak {streak}', anchor: 'top', align: 'center', size: 'small', color: '#5FE3FF', showWhen: { name: 'streak', op: 'gte', value: 2 } }),
    el({ type: 'text', text: 'Swipe up from the ball to shoot', anchor: 'bottom', align: 'center', size: 'small', color: '#FFFFFF', showWhen: { name: 'level', op: 'lte', value: 1 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{stageName} · {score} pts', anchor: 'center', color: '#C9D2DE' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Stages', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'HOOP FLICK', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Swish it. Light it up.', anchor: 'top', color: '#FF8A1F' }),
    el({ type: 'text', text: 'Swipe up to shoot · swishes score 3 · three in a row: ON FIRE', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    // In a game feed this title is the card's preview: no Play button and no saved stars there.
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  const balls = (): SceneObject[] => [1, 2, 3, 4].map((k) => {
    const b = model(`Ball ${k}`, ballLib, [0, -20, 0], 0.24, { shadows: true });
    b.about = 'A basketball in flight (the library ball, 24 cm); the play script moves and spins it.';
    return b;
  });
  const ready = (): SceneObject => { const b = model('Ready ball', ballLib, [0, 1.03, -0.35], 0.24, { shadows: true }); b.about = 'The ball waiting at the bottom: swipe up from it.'; return b; };

  // ---- play ----
  const court = arenaScene('Play');
  court.about = 'One timed stage. The Hoop flick script flies the balls, moves the hoop, counts the score and the clock.';
  const ctrl = newObject('group', 'Shooter', [0, 0, 0]);
  ctrl.about = 'Runs the stage: the Hoop flick script (your swipes, the balls, the hoop, the score).';
  ctrl.behaviours = [newBehaviour('script', play.id, play.name, { demo: false })];
  court.objects.push(...arena(), ...hoop(-5), ...balls(), ready(), ctrl);
  court.hud = [hud.id];
  court.rules = [
    saveProgressRule(),
    rule('Crowd', 'court', [when('sceneStart')], [act('playSound', { preset: 'crowd', volume: 0.3 })], 'The crowd murmurs as the stage starts.'),
    rule('Last seconds', 'court', [when('varCompare', { name: 'timeLeft', op: 'lte', value: 5 }), when('varCompare', { name: 'timeLeft', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.4, seconds: 0.8 })], 'Five seconds left: the edges darken.'),
  ];

  // ---- menu: the hoop with balls flying in by themselves ----
  const menu = arenaScene('Menu');
  menu.about = 'The title: the arena, with the shooter scoring by itself.';
  const demo = newObject('group', 'Shooter', [0, 0, 0]);
  demo.about = 'Shoots by itself behind the title (Hoop flick, demo).';
  demo.behaviours = [newBehaviour('script', play.id, play.name, { demo: true })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: HOOP_STAGES.length, playScene: 'Play' })];
  menu.objects.push(...arena(), ...hoop(-4.6), ...balls(), ready(), demo, counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- stages ----
  const tiles = levelTiles(HOOP_STAGES.map((s) => s.name), {
    w: 3.1, h: 2.5, gap: 0.3, cols: 2, center: [0, -0.7], edge: '#FF8A1F', label: '#FFFFFF', stars: '#FFD23C', info: '#E6EEF7',
    labelSize: 0.44, starsSize: 0.44, infoSize: 0.3, labelY: 0.55, starsY: -0.42, infoY: -0.9, sub: { color: '#C9D2DE', size: 0.26, y: 0.1 },
  }, lockArt.id, HOOP_STAGES.map((s) => `${s.time} s · ${s.target} to pass`));
  const decor: SceneObject[] = [
    quad('Court stripe', [0, 6.4, -0.5], 9, 1.4, FLOOR, { ignoreTaps: true }),
    quad('Court line', [0, 6.4, -0.45], 9, 0.08, LINE, { ignoreTaps: true }),
  ];
  const levels = levelsScene('#0B1020', 8.2, { ...POST, bloom: 0.3 }, tiles, picker, { count: HOOP_STAGES.length, playScene: 'Play', tileColor: '#1F4FA8', doneColor: '#6A3FB5', lockedColor: '#232B4A', perfectColor: '#E07A00' }, levelsHudScreen.id, decor);

  p.scenes = [menu, levels, court];
  p.start = menu.id;
  return p;
}

