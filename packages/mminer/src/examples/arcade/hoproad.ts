/**
 * Hop Road: Mochi the blocky cat hops forward across an endless strip of meadows, busy roads,
 * rivers and railway lines. Tap to hop forward; swipe left, right or back to hop that way. Cars and
 * trucks run along the roads, logs drift down the rivers (ride them, or hop on lily pads; the water
 * is deep), trains thunder through after the signal flashes. Trees and rocks block the way, coins
 * lie about. The camera keeps creeping forward, so dawdle too long and you are caught. Score is the
 * furthest row; best and collected coins are saved; medals at 25, 60 and 120 rows.
 *
 * Built like the other examples: Mochi, the camera and the edge shades are scene objects; every
 * strip of ground, tree, car, log, train and coin is a hidden template that the "Hop road"
 * developer script spawns ahead and clears behind. Movers run on a clock (position = start + speed
 * × time, wrapped), so the script can say exactly where every car will be.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { act, el, rule, when, type ScreenColors } from '../arcadekit';
import { ENDLESS_JS, RNG_JS, child, endlessPause, endlessResults, endlessVariables, group, hidden, menuScreen, pauseButton, prim, saveBestRule } from './kit';

export const HOP = {
  cols: 4, wrap: 13, hopT: 0.14, carHalfW: 0.32,
  creep0: 0.28, creepUp: 0.5, creepDelay: 2.5, caughtBehind: 4,
  ahead: 24, behind: 9,
  marks: [25, 60, 120],
};

export const HOP_SOURCE = `// Hop road: generates the strip row by row (meadow, road, river, railway), runs the cars, logs and
// trains on a clock, hops Mochi on taps and swipes, rides the logs, collects coins, pushes the
// camera forward and ends the run on a car, the water, a train or the camera catching up.
const C = ${JSON.stringify(HOP)};
${RNG_JS}${ENDLESS_JS}
const W = C.wrap;
function diff(r) { return Math.max(0, Math.min(1, (r - 8) / 140)); }
function wrapX(x) { return ((x + W) % (2 * W) + 2 * W) % (2 * W) - W; }
function moverX(m, t) { return m.speed === 0 ? m.x0 : wrapX(m.x0 + m.dir * m.speed * t); }
/** The train's front and whether it is on the crossing, at time t. */
function trainAt(tr, t) {
  const u = ((t + tr.phase) % tr.period + tr.period) % tr.period;
  const run = (2 * W + tr.len) / tr.speed;
  if (u >= run) return { on: false, warn: tr.period - u < 1.4, front: 0 };
  return { on: true, warn: true, front: tr.dir * (-W + tr.speed * u) };
}

// ---- the strip, row by row ----
function pickType(st, r) {
  const g = st.gen, R = st.R;
  if (r < 4) return "grass";
  if (g.left > 0) { g.left--; return g.type; }
  const d = diff(r);
  const w = { grass: 0.3 - d * 0.08, road: 0.36 + d * 0.06, river: r > 10 ? 0.2 + d * 0.04 : 0, rail: r > 18 ? 0.12 + d * 0.06 : 0 };
  // After a hazard comes a meadow more often than not.
  if (g.type !== "grass" && R() < 0.55) w.road = w.river = w.rail = 0;
  let total = 0; for (const k in w) total += w[k];
  let x = R() * total, type = "grass";
  for (const k in w) { x -= w[k]; if (x <= 0) { type = k; break; } }
  const len = type === "grass" ? 1 + Math.floor(R() * 2) : type === "road" ? 1 + Math.floor(R() * (1.6 + d * 2.4)) : type === "river" ? 1 + Math.floor(R() * (1.4 + d * 1.6)) : 1 + (R() < 0.25 + d * 0.3 ? 1 : 0);
  g.type = type; g.left = Math.min(4, len) - 1;
  return type;
}

function makeRow(st, r) {
  const R = st.R, g = st.gen, d = diff(r);
  const type = r < 0 ? "grass" : pickType(st, r);
  const row = { r, type, trees: [], decor: [], movers: [], train: null, coin: null, safe: g.safe, actors: [] };
  if (type === "grass") {
    const prevSafe = g.safe;
    if (r > 3) g.safe = Math.max(-3, Math.min(3, g.safe + (R() < 0.33 ? -1 : R() < 0.5 ? 1 : 0)));
    row.safe = g.safe;
    if (r < 0) { for (let c = -C.cols; c <= C.cols; c++) if (R() < (r < -1 ? 0.75 : 0.3) && c !== 0) row.trees.push(c); }
    else if (r > 3) {
      const n = Math.floor(R() * (2 + d * 3));
      for (let i = 0; i < n; i++) {
        const c = Math.floor(R() * (2 * C.cols + 1)) - C.cols;
        if (c !== g.safe && c !== prevSafe && row.trees.indexOf(c) < 0) row.trees.push(c);
      }
      if (R() < 0.18) { const c = g.safe; row.coin = c; }
    }
    row.decor = [-C.cols - 1 - Math.floor(R() * 3), C.cols + 1 + Math.floor(R() * 3)];
  } else if (type === "road") {
    const dir = R() < 0.5 ? 1 : -1, speed = 2.0 + d * 3.2 + R() * 1.3;
    const truck = R() < 0.25 + d * 0.2;
    const count = truck ? 1 + Math.floor(R() * 2) : 1 + Math.floor(R() * (2.2 + d));
    for (let i = 0; i < count; i++) {
      const len = truck && i === 0 ? 2.6 : 1.5;
      row.movers.push({ kind: len > 2 ? "Truck" : ["Car red", "Car blue", "Car yellow", "Car green"][Math.floor(R() * 4)], x0: -W + i * (2 * W / count) + R() * 3, len, dir, speed });
    }
    if (R() < 0.08) row.coin = Math.floor(R() * 7) - 3;
  } else if (type === "river") {
    if (R() < 0.22 && g.type === "river" && g.left === 0 && r > 12) {
      // Lily pads: still stepping stones, one in the safe column.
      const pads = [g.safe];
      for (let i = 0; i < 3; i++) { const c = Math.floor(R() * (2 * C.cols + 1)) - C.cols; if (pads.indexOf(c) < 0) pads.push(c); }
      for (const c of pads) row.movers.push({ kind: "Lily pad", x0: c, len: 0.9, dir: 0, speed: 0 });
      row.pads = true;
    } else {
      const dir = (st.riverDir = -(st.riverDir || 1)), speed = 1.0 + d * 1.3 + R() * 0.6;
      const count = d < 0.5 ? 4 : 3 + (R() < 0.5 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const len = 2.2 + Math.floor(R() * 3) * 0.6;
        row.movers.push({ kind: len > 3 ? "Long log" : "Log", x0: -W + i * (2 * W / count) + R() * 1.5, len: len > 3 ? 3.4 : 2.2, dir, speed });
      }
    }
  } else if (type === "rail") {
    row.train = { dir: R() < 0.5 ? 1 : -1, speed: 24, len: 12, period: 6.5 - d * 2 + R() * 2.5, phase: R() * 6 };
  }
  return row;
}

function ensureRows(st, game) {
  const lo = Math.floor(st.f) - C.behind, hi = Math.floor(st.f) + C.ahead;
  while (st.genTo < hi + 1) { st.genTo++; st.rows[st.genTo] = makeRow(st, st.genTo); }
  for (let r = lo; r <= hi; r++) if (st.rows[r] && !st.rows[r].drawn) drawRow(st, game, st.rows[r]);
  for (const k in st.rows) {
    const row = st.rows[k];
    if (row.r < lo - 1) { for (const a of row.actors) if (a) a.destroy(); delete st.rows[k]; }
  }
}

function put(row, a) { if (a) row.actors.push(a); return a; }

function drawRow(st, game, row) {
  row.drawn = true;
  const z = -row.r;
  const next = st.rows[row.r + 1];
  if (row.type === "grass") {
    put(row, game.spawn(row.r % 2 ? "Grass dark" : "Grass light", [0, -0.2, z]));
    for (const c of row.trees) {
      const big = (c * 7 + row.r * 13) % 5 === 0;
      const a = put(row, game.spawn(big ? "Rock" : (c + row.r) % 3 === 0 ? "Tall tree" : "Tree", [c, 0, z]));
      if (a && !big) a.setRotation(0, ((c * 37 + row.r * 11) % 4) * 90, 0);
    }
    for (const c of row.decor) put(row, game.spawn((c + row.r) % 2 ? "Tall tree" : "Tree", [c, 0, z]));
    if (row.coin !== null) row.coinA = put(row, game.spawn("Coin", [row.coin, 0.45, z]));
  } else if (row.type === "road") {
    put(row, game.spawn(next && next.type === "road" ? "Road lined" : "Road", [0, -0.18, z]));
    if (row.coin !== null) row.coinA = put(row, game.spawn("Coin", [row.coin, 0.45, z]));
  } else if (row.type === "river") {
    put(row, game.spawn("Water", [0, -0.45, z]));
  } else if (row.type === "rail") {
    put(row, game.spawn("Rail bed", [0, -0.2, z]));
    row.lamp = put(row, game.spawn("Signal lamp", [C.cols + 0.9, 1.35, z + 0.35]));
    put(row, game.spawn("Signal", [C.cols + 0.9, 0, z + 0.35]));
    const tr = row.train;
    tr.a = put(row, game.spawn("Train", [0, -50, z]));
    if (tr.a && tr.dir < 0) tr.a.setRotation(0, 180, 0);
  }
  for (const m of row.movers) {
    m.a = put(row, game.spawn(m.kind, [moverX(m, st.t), row.type === "river" ? (m.speed ? -0.32 : -0.27) : 0, z]));
    if (m.a && m.dir < 0 && row.type === "road") m.a.setRotation(0, 180, 0);
  }
}

// ---- what is where ----
function carHit(row, x, t) {
  if (!row) return false;
  if (row.type === "road") for (const m of row.movers) if (Math.abs(moverX(m, t) - x) < m.len / 2 + C.carHalfW) return true;
  if (row.type === "rail") { const T = row.train, tr = trainAt(T, t); if (tr.on) { const a = tr.front, b = tr.front - T.dir * T.len; if (x > Math.min(a, b) - 0.35 && x < Math.max(a, b) + 0.35) return true; } }
  return false;
}
function floatAt(row, x, t) {
  if (!row || row.type !== "river") return null;
  for (const m of row.movers) if (Math.abs(moverX(m, t) - x) < m.len / 2 + (m.speed ? 0.1 : 0.05)) return m;
  return null;
}
function blocked(row, x) { return !row || (row.type === "grass" && row.trees.indexOf(Math.round(x)) >= 0); }

// ---- Mochi ----
const FACE = { f: 180, b: 0, l: -90, r: 90 };
function hop(st, game, dir) {
  if (st.over) return false;
  if (st.hop) { st.queued = dir; return false; }
  const dr = dir === "f" ? 1 : dir === "b" ? -1 : 0, dx = dir === "l" ? -1 : dir === "r" ? 1 : 0;
  const tr = st.r + dr, row = st.rows[tr];
  let tx = st.x + dx;
  if (!row || row.type !== "river") tx = Math.round(tx);
  st.face = FACE[dir];
  if (Math.abs(tx) > C.cols + 0.01 || blocked(row, tx) || tr < Math.floor(st.f) - C.behind + 2) {
    // A bump: Mochi turns and wobbles but stays.
    st.bump = 1; game.sound("click", 0.3);
    return false;
  }
  st.hop = { k: 0, fx: st.x, fr: st.r, tx, tr };
  st.x = tx; st.r = tr; st.onLog = null;
  st.moved = true; st.hops++;
  game.sound("jump", 0.25);
  return true;
}

function land(st, game) {
  const h = st.hop;
  st.hop = null;
  const row = st.rows[st.r];
  if (row && row.type === "river") {
    const m = floatAt(row, st.x, st.t);
    if (!m) { die(st, game, "splash"); return; }
    st.onLog = m.speed ? m : null;
    if (!m.speed) st.x = m.x0;
    game.burst([st.x, -0.2, -st.r], { color: "#BFEFFF", color2: "#FFFFFF", count: 6, speed: 1.5, size: 0.08, life: 0.3 });
  }
  st.squash = 1;
  if (st.r > st.best) {
    st.best = st.r;
    st.score = st.best;
    game.set("score", st.score);
    if (st.score % 25 === 0) { game.popText(st.score + "!", [st.x, 1.6, -st.r], { color: "#FFE27A", size: 0.8 }); game.sound("point", 0.6); }
  }
  if (row && row.coin !== null && row.coin === Math.round(st.x) && row.coinA) {
    row.coin = null;
    game.tween(row.coinA, { position: [st.x, 1.4, -st.r], scale: 0.01 }, 0.25, { ease: "in" });
    st.coins++; game.set("runCoins", st.coins); game.add("coins", 1);
    game.sound("coin", 0.6); game.burst([st.x, 0.8, -st.r], { color: "#FFD23C", color2: "#FFFFFF", count: 12, speed: 2.5, shape: "star" });
  }
  void h;
  if (st.queued) { const q = st.queued; st.queued = null; hop(st, game, q); }
}

function die(st, game, how) {
  if (st.over) return;
  st.over = true; st.how = how;
  const p = [st.x, 0.4, -st.r];
  const words = { car: "Squashed!", train: "Hit by a train!", splash: "Splash!", swept: "Swept away!", caught: "Too slow!" };
  game.popText(words[how], [p[0], 2, p[2]], { color: "#FFFFFF", size: 0.9 });
  const m = st.mochi;
  if (how === "car" || how === "train") {
    if (m) { m.setScale(1.3, 0.18, 1.3); m.setPosition(p[0], 0.02, p[2]); }
    game.sound("smash", 0.9); game.shake(how === "train" ? 0.5 : 0.3, 0.4); game.flash("#FFFFFF", 0.15); game.vibrate(how === "train" ? 160 : 90);
    game.burst(p, { color: "#FF9A3D", color2: "#FFFFFF", count: 30, speed: 4, shape: "square" });
    if (how === "train" && m) game.tween(m, { position: [p[0] + st.rows[st.r].train.dir * 10, 4, p[2]], rotation: [200, 90, 300] }, 0.6, { ease: "out" });
  } else if (how === "splash" || how === "swept") {
    if (m) game.tween(m, { position: [p[0], -1.4, p[2]] }, 0.5, { ease: "in" });
    game.sound("fail", 0.8); game.vibrate(60);
    game.burst([p[0], -0.2, p[2]], { color: "#7FD8FF", color2: "#FFFFFF", count: 34, speed: 3.5, shape: "dot", gravity: 9 });
  } else {
    if (m) game.tween(m, { position: [p[0], 9, p[2] + 3], rotation: [0, 720, 0] }, 1.0, { ease: "in" });
    game.sound("whoosh", 0.9); game.shake(0.2, 0.3); game.vibrate(60);
  }
  finishRun(game, st.score, C.marks, words[how], st.coins + " coins this run · " + st.hops + " hops");
  game.wait(1.3, () => game.showScreen("Results"));
}

// ---- the feed's preview card hops by itself ----
// A short look-ahead over waits and hops (each one hop long), using the clock-based answers for where
// the cars, trains and logs will be: it takes the first step of the plan that gets furthest and stays safe.
const DEMO_STEPS = 12;
function demoSafe(st, r, x, t0, t1) {
  for (let k = t0 - 0.03; k <= t1 + 0.05; k += 0.035) if (carHit(st.rows[r], x, k)) return false;
  return true;
}
function demoMoves(st, r, x, log, t, H) {
  const out = [];
  if (log) { const nx = x + log.dir * log.speed * H; out.push(["w", r, nx, log, Math.abs(nx) < C.cols + 0.6]); }
  else out.push(["w", r, x, null, demoSafe(st, r, x, t, t + H)]);
  for (const d of ["f", "l", "r", "b"]) {
    const nr = r + (d === "f" ? 1 : d === "b" ? -1 : 0), R = st.rows[nr];
    if (!R || nr < Math.floor(st.f) - C.behind + 2) continue;
    let nx = x + (d === "l" ? -1 : d === "r" ? 1 : 0);
    if (R.type !== "river") nx = Math.round(nx);
    if (Math.abs(nx) > C.cols + 0.01 || blocked(R, nx)) continue;
    if (R.type === "river") {
      const m = floatAt(R, nx, t + H);
      const firm = !!m && (!m.speed || [-0.04, 0, 0.05].every((e) => Math.abs(moverX(m, t + H + e) - nx) < m.len / 2 - 0.1));
      out.push([d, nr, m && !m.speed ? m.x0 : nx, m && m.speed ? m : null, firm]);
    } else out.push([d, nr, nx, null, demoSafe(st, nr, nx, t, t + H)]);
  }
  return out;
}
function demoMove(st) {
  const H = C.hopT + 0.02, memo = {};
  const best = (r, x, log, t, n) => {
    if (n === 0) return r * 10 - Math.abs(x) * 0.3;
    const key = r + "|" + Math.round(x * 10) + "|" + (log ? st.rows[r].movers.indexOf(log) : -1) + "|" + n;
    if (memo[key] !== undefined) return memo[key];
    let v = -1e9;
    for (const m of demoMoves(st, r, x, log, t, H)) if (m[4]) v = Math.max(v, best(m[1], m[2], m[3], t + H, n - 1));
    return (memo[key] = v);
  };
  let pick = "w", top = -1e9;
  for (const m of demoMoves(st, st.r, st.x, st.onLog, st.t, H)) {
    if (!m[4]) continue;
    const v = best(m[1], m[2], m[3], st.t + H, DEMO_STEPS - 1) + (m[0] === "f" ? 0.01 : 0);
    if (v > top) { top = v; pick = m[0]; }
  }
  return pick === "w" ? null : pick;
}

behaviour("Hop road", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.R = rng(st.seed ? st.seed : Math.floor(Math.random() * 1e9));
    st.gen = { type: "grass", left: 0, safe: 0 };
    st.rows = {}; st.genTo = -C.behind - 1;
    st.t = 0; st.f = 0; st.x = 0; st.r = 0; st.best = 0; st.score = 0; st.coins = 0; st.hops = 0;
    st.hop = null; st.queued = null; st.onLog = null; st.over = false; st.moved = false; st.face = 180; st.squash = 0; st.bump = 0;
    st.mochi = game.find("Mochi"); st.cam = game.camera; st.shadeL = game.find("Edge shade left"); st.shadeR = game.find("Edge shade right");
    st.press = null;
    game.set("score", 0); game.set("runCoins", 0); game.set("playing", true); game.set("newBest", false);
    // What the tests and the bot read: where things are at a time.
    st.core = { carHit: (r, x, t) => carHit(st.rows[r], x, t), floatAt: (r, x, t) => floatAt(st.rows[r], x, t), blocked: (r, x) => blocked(st.rows[r], x), moverX };
    ensureRows(st, game);
    draw(st, game, 0);
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    if (!st.over) {
      if (game.feed.mode === "preview" && !st.hop) { const d = demoMove(st); if (d) hop(st, game, d); }
      // The hop in progress.
      if (st.hop) { st.hop.k += dt / C.hopT; if (st.hop.k >= 1) land(st, game); }
      // Riding a log.
      if (!st.hop && st.onLog && !st.over) {
        st.x += st.onLog.dir * st.onLog.speed * dt;
        if (Math.abs(st.x) > C.cols + 0.7) die(st, game, "swept");
      }
      if (!st.over && carHit(st.rows[st.r], st.x, st.t)) die(st, game, st.rows[st.r].type === "rail" ? "train" : "car");
      // The camera creeps on and follows Mochi forward.
      if (st.t > C.creepDelay || st.moved) st.f += (C.creep0 + diff(st.best) * C.creepUp) * dt;
      if (st.r > st.f) st.f += (st.r - st.f) * Math.min(1, dt * 3);
      if (!st.over && st.r < st.f - C.caughtBehind) die(st, game, "caught");
    }
    ensureRows(st, game);
    draw(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode !== "preview") this.press = { x: p.x, y: p.y }; },
    pointerUp(me, game, p) {
      const s = this.press;
      this.press = null;
      // A cancelled release is a vertical swipe the feed took (to the next game): no hop.
      if (!s || this.over || (p && p.cancelled)) return;
      const dx = p.x - s.x, dy = p.y - s.y;
      if (Math.hypot(dx, dy) < 24) { hop(this, game, "f"); return; }
      if (Math.abs(dx) > Math.abs(dy)) hop(this, game, dx > 0 ? "r" : "l");
      else hop(this, game, dy < 0 ? "f" : "b");
    },
    keyDown(me, game, key) {
      if (game.feed.mode === "preview") return;
      const k = { ArrowUp: "f", ArrowDown: "b", ArrowLeft: "l", ArrowRight: "r", w: "f", s: "b", a: "l", d: "r", " ": "f" }[key];
      if (k) hop(this, game, k);
    },
  },
});

function draw(st, game, dt) {
  // Movers along their rows.
  for (const k in st.rows) {
    const row = st.rows[k];
    if (!row.drawn) continue;
    for (const m of row.movers) if (m.a && m.speed) m.a.setPosition(moverX(m, st.t), row.type === "river" ? -0.32 : 0, -row.r);
    if (row.train) {
      const tr = trainAt(row.train, st.t);
      if (row.train.a) row.train.a.setPosition(tr.on ? tr.front - row.train.dir * row.train.len / 2 : 0, tr.on ? 0 : -50, -row.r);
      if (row.lamp) {
        const lit = tr.warn && Math.floor(st.t * 6) % 2 === 0;
        if (lit !== row.lampLit) { row.lampLit = lit; row.lamp.setColor(lit ? "#FF2D2D" : "#4A1414"); }
        if (tr.warn && !row.warned && Math.abs(row.r - st.r) < 6) { row.warned = true; game.sound("whistle", 0.5); }
        if (!tr.warn) row.warned = false;
      }
    }
    if (row.coinA && row.coin !== null) row.coinA.setRotation(0, (st.t * 200 + row.r * 40) % 360, 0);
  }
  // Mochi: a hop is an arc with a squash on landing; a bump is a little wobble.
  const m = st.mochi;
  if (m && !st.over) {
    let x = st.x, z = -st.r, y = 0;
    if (st.hop) {
      const k = Math.min(1, st.hop.k);
      x = st.hop.fx + (st.hop.tx - st.hop.fx) * k; z = -(st.hop.fr + (st.hop.tr - st.hop.fr) * k);
      y = Math.sin(k * Math.PI) * 0.5;
    }
    const row = st.rows[st.r];
    if (!st.hop && row && row.type === "river") y = st.onLog ? 0 : -0.24;
    st.squash = Math.max(0, st.squash - dt * 7); st.bump = Math.max(0, st.bump - dt * 6);
    const sq = st.squash, held = st.press ? 0.18 : 0;
    m.setPosition(x, y, z);
    m.setScale(1 + sq * 0.15 + held * 0.4, 1 - sq * 0.22 - held, 1 + sq * 0.15 + held * 0.4);
    m.setRotation(0, st.face + Math.sin(st.bump * 18) * st.bump * 12, 0);
  }
  // The camera looks down the road from behind and a little to the right.
  const fz = -st.f, cx = Math.max(-2, Math.min(2, st.x * 0.45));
  st.camX = st.camX === undefined ? cx : st.camX + (cx - st.camX) * Math.min(1, dt * 3);
  if (st.cam) { st.cam.setPosition(st.camX + 1.6, 14.5, fz + 7.6); st.cam.faceTowards([st.camX, 0, fz - 2.6]); }
  if (st.shadeL) st.shadeL.setPosition(-C.cols - 4.5, 0.05, fz - 8);
  if (st.shadeR) st.shadeR.setPosition(C.cols + 4.5, 0.05, fz - 8);
}
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.85, vignette: 0.28, saturation: 1.15, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE27A', dim: '#E4F3FF', panel: 'rgba(22,48,40,0.86)', gold: '#FFD23C' };

/** Mochi, a blocky cat facing +Z (the script turns it towards where it hops). */
function mochi(name: string): SceneObject[] {
  const g = group(name, [0, 0, 0], 'Mochi the blocky cat. The Hop road script hops it from row to row.');
  const fur = '#FFA94D', light = '#FFF1DE', dark = '#2A1E1A';
  return [g,
    child(prim(`${name} body`, 'box', [0, 0.3, -0.05], [0.56, 0.42, 0.62], fur, { gloss: 0.2, shadows: true }), g),
    child(prim(`${name} belly`, 'box', [0, 0.22, 0.2], [0.42, 0.26, 0.24], light, { gloss: 0.2 }), g),
    child(prim(`${name} head`, 'box', [0, 0.68, 0.12], [0.6, 0.48, 0.5], fur, { gloss: 0.2, shadows: true }), g),
    child(prim(`${name} muzzle`, 'box', [0, 0.6, 0.38], [0.34, 0.18, 0.06], light), g),
    child(prim(`${name} nose`, 'box', [0, 0.67, 0.42], [0.1, 0.07, 0.04], '#FF6F91'), g),
    child(prim(`${name} eye L`, 'box', [-0.15, 0.78, 0.38], [0.09, 0.12, 0.04], dark, { gloss: 0.9 }), g),
    child(prim(`${name} eye R`, 'box', [0.15, 0.78, 0.38], [0.09, 0.12, 0.04], dark, { gloss: 0.9 }), g),
    child(prim(`${name} ear L`, 'box', [-0.2, 0.98, 0.08], [0.14, 0.16, 0.12], fur), g),
    child(prim(`${name} ear R`, 'box', [0.2, 0.98, 0.08], [0.14, 0.16, 0.12], fur), g),
    child(prim(`${name} ear L inside`, 'box', [-0.2, 0.97, 0.13], [0.07, 0.1, 0.04], '#FFB3C6'), g),
    child(prim(`${name} ear R inside`, 'box', [0.2, 0.97, 0.13], [0.07, 0.1, 0.04], '#FFB3C6'), g),
    child(prim(`${name} tail`, 'box', [0.08, 0.5, -0.45], [0.1, 0.1, 0.36], fur), g),
    child(prim(`${name} tail tip`, 'box', [0.08, 0.62, -0.6], [0.1, 0.22, 0.1], light), g),
    child(prim(`${name} paws`, 'box', [0, 0.05, 0.05], [0.5, 0.1, 0.5], light), g),
  ];
}

function car(name: string, color: string, truck = false): SceneObject[] {
  const g = hidden(group(name), `a ${truck ? 'truck' : 'car'} driving along a road (front towards +x; turned round for the other way).`);
  const L = truck ? 2.5 : 1.45;
  const out = [g,
    child(prim(`${name} body`, 'box', [0, 0.38, 0], [L, 0.42, 0.78], color, { gloss: 0.6, shadows: true, batch: true }), g),
    child(prim(`${name} cabin`, 'box', truck ? [L / 2 - 0.4, 0.78, 0] : [-0.08, 0.72, 0], truck ? [0.7, 0.5, 0.74] : [0.8, 0.32, 0.7], truck ? color : '#E8F4FF', { gloss: 0.8, batch: true }), g),
    child(prim(`${name} window`, 'box', truck ? [L / 2 - 0.04, 0.84, 0] : [0.33, 0.72, 0], [0.04, 0.24, 0.62], '#2B3A55', { gloss: 0.9, batch: true }), g),
    child(prim(`${name} lights`, 'box', [L / 2 + 0.01, 0.4, 0], [0.04, 0.1, 0.6], '#FFF4B0', { emissive: '#FFE27A', batch: true }), g),
  ];
  if (truck) out.push(child(prim(`${name} box`, 'box', [-0.35, 0.82, 0], [1.75, 0.66, 0.8], '#F4F1E6', { gloss: 0.3, shadows: true, batch: true }), g));
  for (const [x, z] of [[-L / 2 + 0.32, -0.4], [L / 2 - 0.32, -0.4], [-L / 2 + 0.32, 0.4], [L / 2 - 0.32, 0.4]]) {
    out.push(child(prim(`${name} wheel ${x > 0 ? 'F' : 'B'}${z > 0 ? 'R' : 'L'}`, 'box', [x, 0.16, z], [0.32, 0.32, 0.1], '#1E2026', { batch: true }), g));
  }
  return out;
}

function tree(name: string, tall: boolean): SceneObject[] {
  const g = hidden(group(name), tall ? 'a tall blocky tree (blocks the way).' : 'a blocky tree (blocks the way).');
  const out = [g,
    child(prim(`${name} trunk`, 'box', [0, 0.25, 0], [0.26, 0.5, 0.26], '#8A5A33', { batch: true, shadows: true }), g),
    child(prim(`${name} crown`, 'box', [0, tall ? 1.0 : 0.78, 0], [0.78, tall ? 1.0 : 0.62, 0.78], '#3FAE4C', { batch: true, shadows: true }), g),
  ];
  if (tall) out.push(child(prim(`${name} top`, 'box', [0, 1.65, 0], [0.5, 0.36, 0.5], '#59C45E', { batch: true, shadows: true }), g));
  else out.push(child(prim(`${name} top`, 'box', [0.05, 1.18, 0.05], [0.46, 0.22, 0.46], '#59C45E', { batch: true }), g));
  return out;
}

function strip(name: string, color: string, height: number, about: string, extra: (g: SceneObject) => SceneObject[] = () => []): SceneObject[] {
  const s = hidden(prim(name, 'box', [0, 0, 0], [2 * HOP.wrap, height, 1.002], color, { gloss: 0.15, batch: true }), about);
  return [s, ...extra(s)];
}

function hopScene(name: string): Scene {
  const s = newScene(name, '3d');
  s.post = { ...POST };
  s.look = 'sunny';
  s.lookOverrides = { sky: '#8FD3F4', horizon: '#D9F2FF', ambient: '#C7D8E6', sun: '#FFF6E0', sunIntensity: 2.1, shadows: true, fog: true, fogColor: '#BFE6F7', fogStart: 26, fogEnd: 46, exposure: 1.0, toneMapping: 'aces' };
  s.floorY = null;
  s.gravity = 0;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [1.6, 14.5, 7.6];
  cam.rotation = [-57, 9, 0];
  cam.camera = { fov: 46, ortho: false, orthoHeight: 8, near: 0.1, far: 90, main: true, clearColor: '#8FD3F4' };
  cam.about = 'Looks down the road from behind Mochi; the Hop road script moves it forward.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF6E0', intensity: 2.0, shadows: true };
  sun.rotation = [55, -30, 0];
  return s;
}

export function hopRoadProject(): Project {
  const p = newProject('Hop Road', '3d');
  p.example = 'hoproad';
  p.settings.ui = { theme: 'candy', primary: '#FF8A3D', accent: '#FFE27A', text: '#FFFFFF', panel: 'rgba(22,48,40,0.88)', font: 'rounded' };
  p.variables = [...endlessVariables(), newVariable('coins', 0, true), newVariable('runCoins', 0)];

  const script = newScript('Hop road', 'developer', HOP_SOURCE);
  script.steps = [
    'Lay the strip out row by row ahead of Mochi: meadows with trees and rocks, roads with cars and trucks, rivers with logs or lily pads, railway lines with a signal and a train.',
    'Tap to hop forward; swipe left, right or back to hop that way. Trees and rocks block a hop.',
    'Cars, trucks and trains run on a clock (start + speed × time, wrapped round); touching one ends the run. Water ends it too unless Mochi lands on a log or a lily pad; a log carries Mochi along, off the edge is the end.',
    'Coins add to the saved coin total. The camera creeps forward faster and faster: fall four rows behind and you are caught.',
    'Score is the furthest row; the best is saved, medals at 25, 60 and 120.',
  ];
  script.settings = [{ key: 'seed', label: 'Layout seed (0 = a new strip every run)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Hop HUD', 'hud');
  hud.elements = [
    // The best is saved data: a game feed has none.
    el({ type: 'text', text: 'Best {best}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '● {coins}', anchor: 'top', align: 'right', color: '#FFD23C' }),
    pauseButton(),
    el({ type: 'text', text: 'Tap to hop · swipe to turn', anchor: 'bottom', color: '#FFFFFF', showWhen: { name: 'score', op: 'lt', value: 4 } }),
  ];
  const pause = endlessPause(COLORS, [el({ type: 'text', text: 'Row {score} · best {best}', anchor: 'center', color: COLORS.dim })]);
  const results = endlessResults(COLORS, 'rows hopped');
  const menuHud = menuScreen({
    title: ['HOP', 'ROAD'], tagline: 'How far can Mochi go?',
    how: ['Tap to hop forward · swipe to hop left, right or back', 'Dodge cars and trains · ride the logs · keep moving'],
    play: 'Play', playScene: 'Play', footer: 'Best {best} · ● {coins} coins',
  }, COLORS);
  p.screens = [hud, pause, results, menuHud];

  // ---- play ----
  const play = hopScene('Play');
  play.about = 'The endless strip. The World object runs the Hop road script, which spawns the rows from the hidden templates ahead of Mochi and clears them behind.';
  const shade = (n: string, x: number) => {
    const o = prim(n, 'box', [x, 0.05, -8], [9, 0.04, 70], '#0B2A1F', { unlit: true, opacity: 0.32, receive: false });
    o.ignoreTaps = true;
    o.about = 'Darkens the ground beyond the edge Mochi can hop to; it follows the camera.';
    return o;
  };
  const road = group('World', [0, 0, 0], 'Runs the Hop road script.');
  road.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  const coin = hidden(group('Coin'), 'a spinning coin.');
  const coinFace = child(prim('Coin face', 'cylinder', [0, 0, 0], [0.42, 0.08, 0.42], '#FFD23C', { gloss: 0.9, emissive: '#7A5200', shadows: true }), coin);
  coinFace.rotation = [90, 0, 0];
  const logT = (n: string, len: number) => {
    const o = hidden(prim(n, 'cylinder', [0, 0, 0], [0.62, len, 0.62], '#8A5A33', { gloss: 0.2, shadows: true, batch: true }), `a ${len > 3 ? 'long ' : ''}log floating down the river; ride it.`);
    o.rotation = [0, 0, 90];
    return o;
  };
  const train = hidden(group('Train'), 'a train: an engine and three carriages, 12 m long, front towards +x.');
  const trainParts: SceneObject[] = [train];
  for (let i = 0; i < 4; i++) {
    const x = 6 - 1.5 - i * 3;
    trainParts.push(child(prim(`Train car ${i + 1}`, 'box', [x, 0.75, 0], [2.85, 1.2, 0.9], i === 0 ? '#E5383B' : '#2B6CFF', { gloss: 0.5, shadows: true, batch: true }), train));
    trainParts.push(child(prim(`Train stripe ${i + 1}`, 'box', [x, 0.95, 0], [2.86, 0.14, 0.92], '#FFE27A', { batch: true }), train));
  }
  trainParts.push(child(prim('Train nose', 'box', [6.05, 0.55, 0], [0.3, 0.8, 0.8], '#14161B', { batch: true }), train));
  const templates: SceneObject[] = [
    ...strip('Grass light', '#8BD86A', 0.4, 'a strip of meadow (light).'),
    ...strip('Grass dark', '#7ACB5B', 0.4, 'a strip of meadow (dark).'),
    ...strip('Road', '#4B4F5C', 0.36, 'a lane of road.'),
    ...strip('Road lined', '#4B4F5C', 0.36, 'a lane of road with dashes on its far edge (next to another lane).', (s) =>
      Array.from({ length: 9 }, (_, i) => child(prim(`Road dash ${i + 1}`, 'box', [(i - 4) * 2.6 / (2 * HOP.wrap), 0.51, -0.5], [0.7 / (2 * HOP.wrap), 0.05, 0.08 / 1.002], '#F4F1E6', { batch: true }), s))),
    ...strip('Water', '#3DB2E8', 0.3, 'a strip of river (deep: only logs and lily pads hold Mochi).'),
    ...strip('Rail bed', '#9C8B78', 0.4, 'a railway line: gravel, sleepers and two rails.', (s) => [
      child(prim('Rail near', 'box', [0, 0.58, 0.22], [1, 0.18, 0.07], '#C9D1DC', { gloss: 0.8, batch: true }), s),
      child(prim('Rail far', 'box', [0, 0.58, -0.22], [1, 0.18, 0.07], '#C9D1DC', { gloss: 0.8, batch: true }), s),
      ...Array.from({ length: 13 }, (_, i) => child(prim(`Sleeper ${i + 1}`, 'box', [(i - 6) * 2 / (2 * HOP.wrap), 0.51, 0], [0.18 / (2 * HOP.wrap), 0.04, 0.8], '#6B5240', { batch: true }), s)),
    ]),
    ...tree('Tree', false), ...tree('Tall tree', true),
    hidden(prim('Rock', 'box', [0, 0.22, 0], [0.7, 0.45, 0.62], '#A7AFBA', { gloss: 0.2, shadows: true, batch: true }), 'a grey rock (blocks the way).'),
    ...car('Car red', '#FF5A5F'), ...car('Car blue', '#3D8BFF'), ...car('Car yellow', '#FFC93C'), ...car('Car green', '#2FC27A'), ...car('Truck', '#8A63D2', true),
    logT('Log', 2.2), logT('Long log', 3.4),
    hidden(prim('Lily pad', 'cylinder', [0, 0, 0], [0.86, 0.06, 0.86], '#3FAE4C', { gloss: 0.4, batch: true }), 'a lily pad that stays put.'),
    hidden(prim('Signal', 'box', [0, 0.6, 0], [0.12, 1.2, 0.12], '#4B4F5C', { batch: true }), 'the railway signal post.'),
    hidden(prim('Signal lamp', 'sphere', [0, 0, 0], [0.26, 0.26, 0.26], '#4A1414', { emissive: '#3A0000' }), 'the signal lamp; it flashes red before a train.'),
    ...trainParts, coin, coinFace,
  ];
  play.objects.push(...mochi('Mochi'), shade('Edge shade left', -HOP.cols - 4.5), shade('Edge shade right', HOP.cols + 4.5), ...templates, road);
  play.hud = [hud.id];
  play.rules = [...saveBestRule(['coins']), rule('Hello', 'juice', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.5 })])];

  // ---- menu: Mochi on the kerb, cars going by ----
  const menu = hopScene('Menu');
  menu.about = 'The title: Mochi waiting by a road with a car driving past, a river and trees behind.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [2.2, 9.5, 7.5];
  mcam.rotation = [-48, 14, 0];
  const deco: SceneObject[] = [];
  const rowAt = (name: string, z: number, color: string, h: number) => prim(name, 'box', [0, -h / 2, z], [26, h, 1.002], color, { gloss: 0.15 });
  deco.push(rowAt('Menu grass 1', 2, '#8BD86A', 0.4), rowAt('Menu grass 2', 1, '#7ACB5B', 0.4), rowAt('Menu grass 3', 0, '#8BD86A', 0.4));
  deco.push(rowAt('Menu road 1', -1, '#4B4F5C', 0.36), rowAt('Menu road 2', -2, '#4B4F5C', 0.36));
  deco.push(rowAt('Menu grass 4', -3, '#7ACB5B', 0.4), prim('Menu water', 'box', [0, -0.45, -4], [26, 0.3, 1.002], '#3DB2E8', { gloss: 0.5 }), prim('Menu water 2', 'box', [0, -0.45, -5], [26, 0.3, 1.002], '#3DB2E8', { gloss: 0.5 }), rowAt('Menu grass 5', -6, '#8BD86A', 0.4), rowAt('Menu grass 6', -7, '#7ACB5B', 0.4));
  for (let i = 0; i < 9; i++) deco.push(prim(`Menu dash ${i + 1}`, 'box', [(i - 4) * 2.6, 0.02, -1.5], [0.7, 0.04, 0.08], '#F4F1E6'));
  const mc = mochi('Menu Mochi');
  mc[0].position = [0, 0, 0];
  mc[0].rotation = [0, 160, 0];
  mc[0].behaviours = [newBehaviour('builtin', 'idleMotion', 'Idle motion', { clip: 'hop' })];
  // A car driving up and down the road: the Patrol built-in moves a holder between two markers and
  // turns its +Z towards where it goes, so the car (front along +x) sits in it turned a quarter.
  const driver = group('Menu car driver', [-5, 0, -1.5], 'Drives the car back and forth (Patrol built-in between the car-a and car-b markers).');
  driver.behaviours = [newBehaviour('builtin', 'patrol', 'Patrol', { a: 'car-a', b: 'car-b', speed: 3.2 })];
  const movingCar = car('Menu car', '#FF5A5F');
  movingCar[0].visible = true; movingCar[0].position = [0, 0, 0]; movingCar[0].rotation = [0, -90, 0]; movingCar[0].ignoreTaps = false;
  movingCar[0].parent = driver.id;
  movingCar[0].about = 'A car driving by.';
  const markA = newObject('marker', 'Car stop A', [-6, 0, -1.5]);
  markA.marker = { tag: 'car-a', color: '#FF5A5F' };
  const markB = newObject('marker', 'Car stop B', [6, 0, -1.5]);
  markB.marker = { tag: 'car-b', color: '#FF5A5F' };
  const mlog = prim('Menu log', 'cylinder', [1.5, -0.32, -4], [0.62, 2.6, 0.62], '#8A5A33', { shadows: true });
  mlog.rotation = [0, 0, 90];
  mlog.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.05, speed: 1 })];
  const mtrees: SceneObject[] = [];
  [[-3, 1], [3, 2], [-2, -6], [2, -7], [4, -6], [-4, -7]].forEach(([x, z], i) => {
    const t = tree(`Menu tree ${i + 1}`, i % 2 === 0);
    t[0].visible = true; t[0].position = [x, 0, z]; t[0].ignoreTaps = false; t[0].about = 'A tree.';
    mtrees.push(...t);
  });
  menu.objects.push(...deco, ...mc, driver, ...movingCar, markA, markB, mlog, ...mtrees);
  menu.hud = [menuHud.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
