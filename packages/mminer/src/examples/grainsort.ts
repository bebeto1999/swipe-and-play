/**
 * Grain Sort: a calm 2D sorting game seen from above. A mixed heap of rice, lentils and mung beans
 * sits on a dark table; drag a finger to steer a pair of chopsticks and push the grains into the
 * bowl of their kind. Grains that reach their own bowl settle towards its middle, brighten and
 * sparkle; grains in the wrong bowl turn rosy and count against you. The level ends when every
 * grain is home, when the clock runs out or when you tap Done; stars come from the accuracy.
 *
 * A few hundred grains are spawned and moved by one developer script (pushing, grain-on-grain
 * spacing, settling, counting); the menus, buttons, results, saving and the level-up are rules.
 * Every grain is a copy of a template set to "Batch with look-alikes" (one template per kind and
 * state, so a grain changing state swaps template instead of taking its own material), which keeps
 * the heap at a few draw calls. A soft bloom makes the sorted grains glow; the results screen
 * picks its row of stars and its buttons with "Show when".
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, PostSettings, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

export const GRAIN_SORT_SOURCE = `// Grain Sort: push a mixed heap of grains into the bowls of their kind.
// The table is the x/y plane (the camera looks straight down at it); grains are spawned copies.
// Each kind has three templates of the same shape: loose, home (brighter, with a soft glow) and wrong
// (rosy). A grain that changes state is swapped for a copy of the other template, so every grain keeps
// sharing its template's batched look (a few draw calls for the whole heap).
const STATES = { loose: 0, home: 1, wrong: 2 };
const KINDS = [
  { name: "Rice",       looks: ["Rice grain", "Rice grain home", "Rice grain wrong"], spark: "#FFF6D8", floor: "#4B463E", r: 0.078 },
  { name: "Lentils",    looks: ["Lentil", "Lentil home", "Lentil wrong"],             spark: "#FFC27A", floor: "#4A3022", r: 0.08 },
  { name: "Mung beans", looks: ["Mung bean", "Mung bean home", "Mung bean wrong"],    spark: "#C8F08A", floor: "#2F3D26", r: 0.075 },
];
const BOWL_TEMPLATES = ["Rice bowl", "Lentil bowl", "Mung bowl"];
const LABEL_TEMPLATES = ["Rice label", "Lentil label", "Mung label"];
// Each level: grains per kind, the heap, the bowls (x, y, radius; one per kind, same order) and the clock.
const LEVELS = [
  { name: "Rice and lentils", counts: [60, 50],      heap: [0, 1.0], heapR: 0.95, time: 90,
    bowls: [[-1.75, -4.15, 1.3], [1.75, -4.15, 1.3]] },
  { name: "Across the table", counts: [95, 85],      heap: [0, 0.4], heapR: 1.2,  time: 110,
    bowls: [[-1.8, 3.75, 1.2], [1.8, -4.55, 1.2]] },
  { name: "Three kinds",      counts: [90, 80, 70],  heap: [0, 0.1], heapR: 1.35, time: 140,
    bowls: [[-1.85, -4.5, 1.15], [1.85, -4.5, 1.15], [0, 3.7, 1.15]] },
];
const TOP = 5.25, BOTTOM = -6.55;          // the HUD covers the table above TOP
const CHOP_LEN = 6.2;

function lerp(a, b, k) { return a + (b - a) * k; }

/** Distance from point (px, py) to the segment a-b, and the closest point on it. */
function toSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  const cx = ax + dx * t, cy = ay + dy * t;
  return [Math.hypot(px - cx, py - cy), cx, cy];
}

function bowlOf(st, x, y) {
  for (let b = 0; b < st.bowls.length; b++) {
    const [bx, by, br] = st.bowls[b];
    if ((x - bx) * (x - bx) + (y - by) * (y - by) < (br - 0.06) * (br - 0.06)) return b;
  }
  return -1;
}

/** The two tips sit side by side across the way they move, like a little scoop. */
function tips(st, tx, ty) {
  const half = st.tipGap / 2, px = -st.dir[1], py = st.dir[0];
  return [tx - px * half, ty - py * half, tx + px * half, ty + py * half];
}

/** Pushes every grain out of the chopstick tips (a short capsule between the two tips). */
function pushAt(st, tx, ty, sdx, sdy, mvx, mvy) {
  const half = st.tipGap / 2, R = st.tipRadius;
  const [ax, ay, bx, by] = tips(st, tx, ty);
  const reach = R + half + 0.12;
  for (const g of st.grains) {
    if (Math.abs(g.x - tx) > reach || Math.abs(g.y - ty) > reach) continue;
    let [d, cx, cy] = toSegment(g.x, g.y, ax, ay, bx, by);
    const min = R + g.r;
    if (d >= min + 0.02) continue;
    // Touching grains are carried a little with the tips (friction), then pushed clear of them.
    // Grains already settled in their bowl are only nudged, so a sorted pile stays put.
    if (g.state !== "home") { g.x += sdx * st.grip; g.y += sdy * st.grip; }
    [d, cx, cy] = toSegment(g.x, g.y, ax, ay, bx, by);
    if (d >= min) { g.moved = true; continue; }
    let nx, ny;
    if (d > 1e-4) { nx = (g.x - cx) / d; ny = (g.y - cy) / d; }
    else { const m = Math.hypot(mvx, mvy) || 1; nx = mvx / m; ny = mvy / m; }
    g.x = cx + nx * min; g.y = cy + ny * min;
    // A little of the chopsticks' speed carries over, so grains slide a touch and stop.
    g.vx = lerp(g.vx, mvx * st.carry, 0.5); g.vy = lerp(g.vy, mvy * st.carry, 0.5);
    g.moved = true;
    if (g.spin) g.rot += (Math.random() - 0.5) * 24;
  }
}

/** Grains never sit on top of each other: a spatial grid finds neighbours, overlaps are split. */
function separate(st, strength) {
  const cell = 0.17, grid = new Map();
  for (const g of st.grains) {
    const k = Math.floor(g.x / cell) * 4096 + Math.floor(g.y / cell);
    let list = grid.get(k); if (!list) { list = []; grid.set(k, list); } list.push(g);
  }
  for (const g of st.grains) {
    const cx = Math.floor(g.x / cell), cy = Math.floor(g.y / cell);
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) {
      const list = grid.get(ix * 4096 + iy);
      if (!list) continue;
      for (const h of list) {
        if (h.i <= g.i) continue;
        const dx = h.x - g.x, dy = h.y - g.y;
        const min = (g.r + h.r) * st.spacing;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const push = (min - d) * 0.5 * strength;
        const nx = d2 > 1e-8 ? dx / d : Math.random() - 0.5, ny = d2 > 1e-8 ? dy / d : Math.random() - 0.5;
        g.x -= nx * push; g.y -= ny * push; h.x += nx * push; h.y += ny * push;
        g.moved = h.moved = true;
      }
    }
  }
}

function clampToTable(st, g) {
  const lim = st.halfW - g.r;
  if (g.x < -lim) { g.x = -lim; g.vx = 0; }
  if (g.x > lim) { g.x = lim; g.vx = 0; }
  if (g.y < BOTTOM) { g.y = BOTTOM; g.vy = 0; }
  if (g.y > TOP) { g.y = TOP; g.vy = 0; }
}

function placeChopsticks(st, tx, ty, lifted) {
  const [ax, ay, bx, by] = tips(st, tx, ty);
  // The left-hand tip gets the steeper stick so the two never cross.
  const left = ax <= bx ? [ax, ay, bx, by] : [bx, by, ax, ay];
  const sticks = [[st.chopA, 64, left[0], left[1]], [st.chopB, 54, left[2], left[3]]];
  for (const [stick, deg, x, y] of sticks) {
    if (!stick) continue;
    const a = deg * Math.PI / 180;
    stick.setPosition(x + Math.cos(a) * CHOP_LEN / 2, y + Math.sin(a) * CHOP_LEN / 2, lifted ? 0.9 : 0.55);
    stick.setRotation(0, 0, deg - 90);
  }
}

/** Puts the grain's copy of the template for its state in place of the old one. */
function setLook(game, g, state) {
  const old = g.a;
  g.a = game.spawn(KINDS[g.k].looks[STATES[state]], [g.x, g.y, g.z]);
  if (g.a) g.a.setRotation(0, 0, g.rot);
  if (old) old.destroy();
}

function finish(st, game, why) {
  st.over = true;
  const total = st.grains.length;
  const acc = Math.max(0, Math.round(100 * (st.correct - st.wrong) / total));
  const stars = acc >= 95 ? 3 : acc >= 80 ? 2 : acc >= 50 ? 1 : 0;
  game.set("accuracy", acc);
  game.set("stars", stars);   // the results screen shows the matching row of stars
  game.set("resultTitle", why === "sorted" ? "All sorted!" : why === "time" ? "Time's up" : "Done");
  const bestKey = "best" + st.level;
  if (stars > Number(game.get(bestKey) ?? 0)) game.set(bestKey, stars);
  // Calm celebration: every bowl sparkles in its grain's colour.
  st.bowls.forEach((b, i) => {
    game.wait(0.15 * i, () => {
      game.burst([b[0], b[1], 0.4], { color: KINDS[i].spark, color2: "#FFFFFF", count: 18 + stars * 8, speed: 1.6, size: 0.09, shape: "star", gravity: 0, life: 1.1 });
      game.sound("pop", 0.25);
    });
  });
  game.popText(why === "sorted" ? "Sorted" : why === "time" ? "Time" : "Done", [0, 0.8, 1], { color: "#FFF6D8", size: 0.9, life: 1.4 });
  game.postPulse({ bloom: 0.4 + stars * 0.25 }, 1.2);
  if (stars === 3) game.wait(0.5, () => game.sound("cheer", 0.45));
  else game.wait(0.5, () => game.sound("point", 0.4));
  game.wait(2, () => game.set("levelDone", 1));
}

/** The game feed (game.feed.mode: 'play', 'preview' or null outside a feed). */
function feedMode(game) { return (game.feed && game.feed.mode) || null; }

// The feed's preview card sorts by itself: a stroke from just behind the loose grain nearest its
// bowl into that bowl, the tips lifted between strokes.
function demoStep(st, game, dt) {
  st.botWait = (st.botWait || 0) - dt;
  if (!st.stroke) {
    if (st.botWait > 0) return;
    let best = null, bestD = Infinity;
    for (const g of st.grains) {
      if (g.state !== "loose") continue;
      const b = st.bowls[g.k];
      const d = Math.hypot(b[0] - g.x, b[1] - g.y) + Math.random() * 0.6;
      if (d < bestD) { best = g; bestD = d; }
    }
    if (!best) return;
    const b = st.bowls[best.k];
    const len = Math.hypot(b[0] - best.x, b[1] - best.y) || 1;
    const dx = (b[0] - best.x) / len, dy = (b[1] - best.y) / len, back = st.tipRadius + 0.3;
    const from = [best.x - dx * back, best.y - dy * back];
    st.stroke = { to: [b[0] - dx * b[2] * 0.45, b[1] - dy * b[2] * 0.45] };
    st.down = true; st.tip = from; st.target = from;
    placeChopsticks(st, from[0], from[1], true);
    return;
  }
  if (st.stroke.done) {
    st.stroke = null; st.down = false; st.botWait = 0.25 + Math.random() * 0.2;
    placeChopsticks(st, st.tip[0], st.tip[1], false);
    return;
  }
  const [x, y] = st.target, [tx, ty] = st.stroke.to;
  const d = Math.hypot(tx - x, ty - y), step = 3.2 * dt;
  if (d <= step) { st.target = [tx, ty]; st.stroke.done = true; }
  else st.target = [x + (tx - x) / d * step, y + (ty - y) / d * step];
}

behaviour("Grain Sort", {
  settings: { tipRadius: 0.13, tipGap: 0.34, lift: 0.8, carry: 0.12, grip: 0.3, spacing: 0.92, settle: 0.22, reject: 0.3 },
  start(me, game) {
    let level = Math.round(Number(game.get("level") ?? 1));
    if (!(level >= 1 && level <= LEVELS.length)) level = 1;
    game.set("level", level);
    const L = LEVELS[level - 1];
    this.level = level;
    // Keep the table inside the visible width (the camera shows 7 m either side of the middle vertically).
    const aspect = Math.max(0.3, game.screen.width / Math.max(1, game.screen.height));
    this.halfW = Math.min(3.45, 7 * aspect - 0.12);
    this.bowls = L.bowls.map((b) => [Math.max(-this.halfW + b[2] - 0.1, Math.min(this.halfW - b[2] + 0.1, b[0])), b[1], b[2]]);
    this.bowls.forEach((b, i) => {
      const bowl = game.spawn(BOWL_TEMPLATES[i], [b[0], b[1], -0.12]);
      if (bowl) bowl.setScale(b[2] * 2 + 0.22, 0.1, b[2] * 2 + 0.22);
      const floor = game.spawn("Bowl floor", [b[0], b[1], -0.06]);
      if (floor) { floor.setScale(b[2] * 2, 0.1, b[2] * 2); floor.setColor(KINDS[i].floor); }
      game.spawn(LABEL_TEMPLATES[i], [b[0], b[1] - b[2] - 0.38, 0.05]);
    });
    // The heap: grains of every kind dropped into one disc, then relaxed so none overlap.
    this.grains = [];
    let i = 0;
    L.counts.forEach((n, k) => {
      for (let j = 0; j < n; j++) {
        const a = game.random(0, Math.PI * 2), d = L.heapR * Math.sqrt(game.random(0, 1));
        const x = L.heap[0] + Math.cos(a) * d, y = L.heap[1] + Math.sin(a) * d * 0.9;
        const g = { i: i++, k, x, y, vx: 0, vy: 0, r: KINDS[k].r, rot: game.random(0, 180), spin: k !== 1, state: "loose", moved: true, a: null };
        this.grains.push(g);
      }
    });
    // Shuffle the order so no kind is always drawn on top.
    for (let s = this.grains.length - 1; s > 0; s--) { const t = Math.floor(game.random(0, s + 1)); const tmp = this.grains[s]; this.grains[s] = this.grains[t]; this.grains[t] = tmp; }
    this.grains.forEach((g, n) => { g.i = n; });
    for (let it = 0; it < 40; it++) separate(this, 1);
    for (const g of this.grains) {
      clampToTable(this, g);
      g.z = 0.02 + (g.i % 7) * 0.004;
      setLook(game, g, "loose");
    }
    this.chopA = game.find("Chopstick A");
    this.chopB = game.find("Chopstick B");
    this.tip = [1.6, -1.2]; this.target = null; this.down = false; this.dir = [0, 1];
    placeChopsticks(this, this.tip[0], this.tip[1], false);
    this.timeLeft = L.time; this.correct = 0; this.wrong = 0; this.over = false;
    this.sparks = []; this.sparkT = 0; this.soundT = 0; this.rustleT = 0; this.lastTick = Math.ceil(L.time);
    game.set("levelName", L.name); game.set("timeLeft", Math.ceil(L.time)); game.set("sorted", 0); game.set("wrong", 0);
    game.set("finish", false); game.set("levelDone", 0);
    // In a game feed the run's score is every grain sorted so far, over the levels of the run.
    this.runBase = feedMode(game) && level > 1 ? Number(game.get("grainsSorted")) || 0 : 0;
    if (feedMode(game)) game.set("grainsSorted", this.runBase);
    this.stroke = null; this.botWait = 0.6;
  },
  update(me, game, dt) {
    if (!this.grains) return;
    dt = Math.min(dt, 1 / 20);
    if (feedMode(game) === "preview" && !this.over) demoStep(this, game, dt);
    // ---- the chopsticks follow the finger, sweeping in small steps so nothing tunnels through ----
    if (this.down && this.target && !this.over) {
      const [x0, y0] = this.tip, [x1, y1] = this.target;
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist / 0.05));
      const mvx = (x1 - x0) / Math.max(dt, 1e-3), mvy = (y1 - y0) / Math.max(dt, 1e-3);
      if (dist > 0.01) {
        // Turn the scoop towards where the finger is going (smoothed, so it does not flicker).
        const dx = lerp(this.dir[0], (x1 - x0) / dist, 0.45), dy = lerp(this.dir[1], (y1 - y0) / dist, 0.45);
        const m = Math.hypot(dx, dy) || 1;
        this.dir = [dx / m, dy / m];
      }
      for (let s = 1; s <= steps; s++) {
        const tx = lerp(x0, x1, s / steps), ty = lerp(y0, y1, s / steps);
        pushAt(this, tx, ty, (x1 - x0) / steps, (y1 - y0) / steps, mvx, mvy);
        if (s % 3 === 0 || s === steps) separate(this, 0.8);
      }
      this.tip = [x1, y1];
      placeChopsticks(this, x1, y1, true);
      this.rustleT -= dt;
      if (dist > 0.12 && this.rustleT <= 0) { game.sound("whoosh", 0.05); this.rustleT = 0.35; }
    }
    // ---- grains slide a little, keep apart, and settle towards the middle of their own bowl ----
    const damp = Math.exp(-9 * dt);
    for (const g of this.grains) {
      if (g.vx || g.vy) {
        g.x += g.vx * dt; g.y += g.vy * dt; g.vx *= damp; g.vy *= damp;
        if (Math.abs(g.vx) + Math.abs(g.vy) < 0.01) { g.vx = 0; g.vy = 0; }
        g.moved = true;
      }
      if (g.state === "home") {
        const b = this.bowls[g.k];
        const dx = b[0] - g.x, dy = b[1] - g.y, d = Math.hypot(dx, dy);
        if (d > 0.25) { const k = Math.min(d - 0.25, this.settle * dt); g.x += dx / d * k; g.y += dy / d * k; g.moved = true; }
      } else if (g.state === "wrong" && this.reject > 0) {
        // A bowl slowly nudges out a grain that does not belong (it counts as wrong until it is out).
        const b = this.bowls[g.bowl];
        const dx = g.x - b[0], dy = g.y - b[1], d = Math.hypot(dx, dy) || 1e-3;
        const k = this.reject * dt;
        g.x += dx / d * k; g.y += dy / d * k; g.moved = true;
      }
    }
    separate(this, 0.6);
    // ---- count, recolour what changed, draw ----
    let correct = 0, wrong = 0;
    for (const g of this.grains) {
      clampToTable(this, g);
      const b = bowlOf(this, g.x, g.y);
      const state = b < 0 ? "loose" : b === g.k ? "home" : "wrong";
      g.bowl = b;
      if (state !== g.state) {
        g.state = state;
        setLook(game, g, state);
        if (state === "home") {
          this.sparks.push([g.x, g.y, g.k]);
          if (g.a) { const s = g.a.scale; g.a.setScale(s[0] * 1.5, s[1] * 1.5, s[2]); game.tween(g.a, { scale: s }, 0.35, { ease: "back" }); }
        }
        if (state === "wrong") game.burst([g.x, g.y, 0.3], { color: "#E0736A", count: 3, speed: 0.6, size: 0.05, life: 0.4, gravity: 0 });
        g.moved = false;
      }
      if (state === "home") correct++; else if (state === "wrong") wrong++;
      if (g.moved && g.a) { g.a.setPosition(g.x, g.y, g.z); if (g.spin) g.a.setRotation(0, 0, g.rot); g.moved = false; }
    }
    // Sparkles for newly sorted grains, gathered so a big push makes one soft burst, not fifty.
    this.sparkT -= dt; this.soundT -= dt;
    if (this.sparks.length && this.sparkT <= 0) {
      let sx = 0, sy = 0; for (const s of this.sparks) { sx += s[0]; sy += s[1]; }
      const n = this.sparks.length, k = this.sparks[0][2];
      game.burst([sx / n, sy / n, 0.4], { color: KINDS[k].spark, color2: "#FFFFFF", count: Math.min(14, 3 + n), speed: 0.9, size: 0.07, shape: "star", gravity: 0, life: 0.7 });
      if (this.soundT <= 0) { game.sound("pop", Math.min(0.3, 0.1 + n * 0.02)); this.soundT = 0.16; }
      if (n >= 8) game.popText("+" + n, [sx / n, sy / n + 0.4, 1], { color: KINDS[k].spark, size: 0.55, life: 0.8 });
      this.sparks = []; this.sparkT = 0.12;
    }
    if (correct !== this.correct || wrong !== this.wrong) {
      this.correct = correct; this.wrong = wrong;
      game.set("sorted", Math.floor(100 * correct / this.grains.length));
      game.set("wrong", wrong);
      if (feedMode(game)) game.set("grainsSorted", this.runBase + correct);
    }
    if (this.over) return;
    // ---- the clock and the end of the level ----
    this.timeLeft -= dt;
    const secs = Math.max(0, Math.ceil(this.timeLeft));
    if (secs !== this.lastTick) { this.lastTick = secs; game.set("timeLeft", secs); if (secs <= 10 && secs > 0) game.sound("click", 0.12); }
    if (correct === this.grains.length) finish(this, game, "sorted");
    else if (this.timeLeft <= 0) finish(this, game, "time");
    else if (game.get("finish") === true) finish(this, game, "done");
  },
  on: {
    // In the feed's preview the chopsticks are the demo's (a tap on the card is the feed's Play).
    pointerDown(me, game, p) {
      if (!p.world || this.over || feedMode(game) === "preview") return;
      this.down = true;
      const t = [p.world[0], p.world[1] + this.lift];
      this.tip = t; this.target = t;
      placeChopsticks(this, t[0], t[1], true);
      game.sound("click", 0.08);
    },
    pointerMove(me, game, p) { if (this.down && p.world && feedMode(game) !== "preview") this.target = [p.world[0], p.world[1] + this.lift]; },
    pointerUp(me, game) {
      if (!this.down || feedMode(game) === "preview") return;
      this.down = false;
      placeChopsticks(this, this.tip[0], this.tip[1], false);
    },
  },
});
`;

// ---------- scene building ----------

/** A run in a game feed: this many levels (about three and a half minutes at most). */
const FEED_LEVELS = 2;

const TABLE = '#201915';
const TABLE_GRAIN = '#33281F';

interface PrimOpts { primitive?: 'box' | 'sphere' | 'cylinder'; rotation?: Vec3; gloss?: number; metalness?: number; emissive?: string; batch?: boolean; about?: string; tags?: string[]; hidden?: boolean }

function prim(name: string, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  if (o.rotation) b.rotation = o.rotation;
  b.render = {
    primitive: o.primitive ?? 'box',
    material: { color, gloss: o.gloss ?? 0.35, ...(o.metalness !== undefined ? { metalness: o.metalness } : {}), ...(o.emissive ? { emissive: o.emissive } : {}) },
    castShadows: false, receiveShadows: false,
    ...(o.batch ? { batch: true } : {}),
  };
  b.physics = defaultPhysics('none', 'box');
  if (o.about) b.about = o.about;
  if (o.tags) b.tags = o.tags;
  if (o.hidden) b.visible = false;
  return b;
}

function label(name: string, text: string, color: string): SceneObject {
  const t = newObject('text', name, [9, -9, 0.05]);
  t.text = { text, size: 0.36, color, align: 'center' };
  t.visible = false;
  t.physics = defaultPhysics('none', 'box');
  t.about = 'Template: the name under a bowl. The script places one copy per bowl.';
  return t;
}

/** A soft bloom (sorted grains glow a little) and a lamp-lit vignette around the table. */
const TABLE_POST: PostSettings = { enabled: true, bloom: 0.32, bloomThreshold: 0.72, vignette: 0.42, saturation: 1.05, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.1 };

/** A dark wooden table under a camera looking straight down, lit softly from the top left. */
function tableScene(name: string): Scene {
  const s = newScene(name, '2d');
  s.post = { ...TABLE_POST };
  s.objects = [];
  s.look = 'studio';
  s.lookOverrides = { sky: '#17110E', horizon: '#17110E', ambient: '#6E625A', sun: '#FFF1DC', sunIntensity: 1.25, shadows: false, fog: false, exposure: 1, toneMapping: 'linear' };
  s.gravity = 9.81;
  s.floorY = null;
  const cam = newObject('camera', 'Camera', [0, 0, 10]);
  cam.position = [0, 0, 10];   // newObject('camera') resets the position; set it after
  cam.rotation = [0, 0, 0];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 7, near: 0.1, far: 100, clearColor: '#17110E', main: true };
  cam.about = 'Looks straight down at the table: x right, y up the screen, 7 m from the middle to the top edge.';
  const light = newObject('light', 'Lamp', [0, 0, 6]);
  light.light = { type: 'directional', color: '#FFF1DC', intensity: 1.25, shadows: false };
  light.rotation = [55, -25, 0];
  light.about = 'A warm lamp from the top left that gives the grains their roundness.';
  const table = prim('Table', [0, 0, -0.5], [12, 18, 0.4], TABLE, { gloss: 0.25, about: 'The dark wooden table top.' });
  table.locked = true;
  const planks = [-2.6, -0.85, 0.9, 2.65].map((x, i) => {
    const p = prim(`Plank line ${i + 1}`, [x, 0, -0.29], [0.03, 18, 0.02], TABLE_GRAIN, { gloss: 0.1, about: 'A seam between table planks. Decoration.' });
    p.locked = true;
    return p;
  });
  s.objects.push(cam, light, table, ...planks);
  return s;
}

const RICE = '#EFE9DA', LENTIL = '#E27D34', MUNG = '#6A963C';

/** The three grain shapes, and their looks: loose, home (brighter with a soft glow that the bloom picks up) and wrong (rosy). */
const GRAINS = [
  { name: 'Rice grain', what: 'one grain of rice', scale: [0.21, 0.085, 0.07] as Vec3, gloss: 0.55, looks: [[RICE], ['#FFFDF2', '#6E6550'], ['#E6A79C']] },
  { name: 'Lentil', what: 'one orange lentil', scale: [0.17, 0.165, 0.06] as Vec3, gloss: 0.5, looks: [[LENTIL], ['#FFA04A', '#7A3A0C'], ['#C8615B']] },
  { name: 'Mung bean', what: 'one green mung bean', scale: [0.17, 0.125, 0.1] as Vec3, gloss: 0.6, looks: [[MUNG], ['#93CC55', '#2E5212'], ['#A0706A']] },
];
const STATE_WORDS = ['', ' home', ' wrong'];
const STATE_ABOUT = ['loose on the table', 'sorted into its own bowl (brighter, glowing)', 'in the wrong bowl (rosy)'];

function grainTemplates(): SceneObject[] {
  // Every grain is a copy of one of these; "Batch with look-alikes" draws all copies of a look together.
  const grains = GRAINS.flatMap((g, k) => g.looks.map(([color, glow], st) => prim(`${g.name}${STATE_WORDS[st]}`, [9 + st, k * 0.5, 0.02], g.scale, color, {
    primitive: 'sphere', gloss: g.gloss, emissive: glow, batch: true, hidden: true,
    about: `Template: ${g.what}, ${STATE_ABOUT[st]}. The script spawns the heap from these.`,
  })));
  const bowls = [
    prim('Rice bowl', [9, 2, -0.12], [2, 0.1, 2], '#D8D2C4', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.6, hidden: true, about: 'Template: the ceramic rim of the rice bowl.' }),
    prim('Lentil bowl', [9, 3, -0.12], [2, 0.1, 2], '#C9784A', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.6, hidden: true, about: 'Template: the rim of the lentil bowl.' }),
    prim('Mung bowl', [9, 4, -0.12], [2, 0.1, 2], '#6F8F59', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.6, hidden: true, about: 'Template: the rim of the mung bean bowl.' }),
  ];
  const floor = prim('Bowl floor', [9, 5, -0.06], [2, 0.1, 2], '#3A2F28', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.3, hidden: true, about: 'Template: the inside of a bowl.' });
  return [...grains, ...bowls, floor, label('Rice label', 'rice', '#EFE9DA'), label('Lentil label', 'lentils', '#F0A15E'), label('Mung label', 'mung beans', '#9CC86A')];
}

function chopsticks(): SceneObject[] {
  return ['Chopstick A', 'Chopstick B'].map((n, i) => {
    const c = prim(n, [2 + i * 0.3, 1.5, 0.55], [0.11, 6.2, 0.11], i ? '#B9824E' : '#C48C57', { primitive: 'cylinder', rotation: [0, 0, -30], gloss: 0.5, about: 'One of the two chopsticks the finger steers. The script moves it.' });
    return c;
  });
}

/** A loose decorative scatter of grains (fixed positions, no script). */
function scatter(prefix: string, kind: 'rice' | 'lentil' | 'mung', n: number, cx: number, cy: number, r: number, seed: number): SceneObject[] {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out: SceneObject[] = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = r * Math.sqrt(rnd());
    const pos: Vec3 = [cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.02 + rnd() * 0.03];
    const g = kind === 'rice'
      ? prim(`${prefix} ${i + 1}`, pos, [0.21, 0.085, 0.07], RICE, { primitive: 'sphere', gloss: 0.55, rotation: [0, 0, rnd() * 180], batch: true })
      : kind === 'lentil'
        ? prim(`${prefix} ${i + 1}`, pos, [0.17, 0.165, 0.06], LENTIL, { primitive: 'sphere', gloss: 0.5, batch: true })
        : prim(`${prefix} ${i + 1}`, pos, [0.17, 0.125, 0.1], MUNG, { primitive: 'sphere', gloss: 0.6, rotation: [0, 0, rnd() * 180], batch: true });
    g.tags = ['decor'];
    out.push(g);
  }
  return out;
}

function decoBowl(name: string, x: number, y: number, r: number, rim: string, floor: string): SceneObject[] {
  return [
    prim(`${name} rim`, [x, y, -0.12], [r * 2 + 0.22, 0.1, r * 2 + 0.22], rim, { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.6 }),
    prim(`${name} inside`, [x, y, -0.06], [r * 2, 0.1, r * 2], floor, { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.3 }),
  ];
}

export function grainSortProject(): Project {
  const p = newProject('Grain Sort', '2d');
  p.settings.ui = { theme: 'storybook' }; // Storybook HUD: paper, ink and a serif, calm like the game.
  p.example = 'grainsort';
  p.scenes = [];
  p.variables = [
    newVariable('level', 1, true),
    newVariable('levelName', 'Rice and lentils'),
    newVariable('sorted', 0),
    newVariable('wrong', 0),
    newVariable('timeLeft', 0),
    newVariable('finish', false),
    newVariable('levelDone', 0),
    newVariable('accuracy', 0),
    newVariable('stars', 0),
    newVariable('resultTitle', ''),
    newVariable('best1', 0, true),
    newVariable('best2', 0, true),
    newVariable('best3', 0, true),
    // The game feed's score: grains sorted over the run's levels (only kept in a feed).
    newVariable('grainsSorted', 0),
  ];

  const script = newScript('Grain Sort', 'developer', GRAIN_SORT_SOURCE);
  script.steps = [
    'Read the level (1 to 3): how many grains of each kind, where the heap and the bowls are, and how long the clock runs.',
    'Spawn the bowls and a heap of mixed grains, spread so none overlap.',
    'Dragging a finger moves the two chopstick tips a little above it; grains in their way are pushed aside, and grains push each other.',
    'A grain inside the bowl of its kind brightens, sparkles and slowly settles towards the middle; one in the wrong bowl turns rosy.',
    'Keep sorted (percent) and wrong up to date for the HUD, and count the clock down.',
    'When every grain is home, the clock ends or Done is tapped: work out the accuracy and stars, keep the best, sparkle the bowls and set levelDone.',
  ];
  script.settings = [
    { key: 'tipRadius', label: 'Chopstick tip size', value: 0.13, min: 0.05, max: 0.4, step: 0.01, unit: 'm' },
    { key: 'tipGap', label: 'Gap between the tips', value: 0.34, min: 0, max: 0.8, step: 0.02, unit: 'm' },
    { key: 'lift', label: 'Tips above the finger', value: 0.8, min: 0, max: 2, step: 0.1, unit: 'm' },
    { key: 'carry', label: 'How far grains slide', value: 0.12, min: 0, max: 0.5, step: 0.01 },
    { key: 'grip', label: 'How much the tips carry grains', value: 0.3, min: 0, max: 1, step: 0.05 },
    { key: 'spacing', label: 'Grain spacing', value: 0.92, min: 0.6, max: 1.2, step: 0.02 },
    { key: 'settle', label: 'Settling speed in a bowl', value: 0.22, min: 0, max: 1, step: 0.02, unit: 'm/s' },
    { key: 'reject', label: 'How fast a bowl nudges out wrong grains', value: 0.3, min: 0, max: 1, step: 0.05, unit: 'm/s' },
  ];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Sort HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'Level {level} · {levelName}', anchor: 'top', size: 'small', color: '#E9DCCB' },
    { id: uid('e'), type: 'bar', bind: 'sorted', max: 100, anchor: 'top', color: '#F2B33D' },
    { id: uid('e'), type: 'text', text: 'Sorted {sorted}%   ·   Wrong {wrong}   ·   {timeLeft}s', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Done', anchor: 'top', align: 'right', style: 'ghost', actions: [act('setVar', { name: 'finish', value: true })] },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Grain Sort', anchor: 'top', size: 'huge', color: '#FFF6E6' },
    { id: uid('e'), type: 'text', text: 'Push each grain into its own bowl. Slowly is fine.', anchor: 'top', size: 'small', color: '#E9DCCB' },
    { id: uid('e'), type: 'button', text: 'Play level {level}', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select', volume: 0.4 }), act('goToScene', { scene: 'Sort' })] },
    { id: uid('e'), type: 'button', text: 'Start from level 1', anchor: 'bottom', size: 'small', style: 'ghost', actions: [act('setVar', { name: 'level', value: 1 }), act('goToScene', { scene: 'Sort' })] },
    { id: uid('e'), type: 'text', text: 'Best stars  1: {best1}   2: {best2}   3: {best3}', anchor: 'bottom', size: 'small', color: '#F2B33D' },
  ];
  const resultsScreen = newScreen('Results screen', 'hud');
  resultsScreen.elements = [
    { id: uid('e'), type: 'text', text: '{resultTitle}', anchor: 'top', size: 'big', color: '#FFF6E6' },
    // One row of stars per result, picked by "Show when" on the stars variable.
    ...['☆ ☆ ☆', '★ ☆ ☆', '★ ★ ☆', '★ ★ ★'].map((row, n) => ({ id: uid('e'), type: 'text' as const, text: row, anchor: 'top' as const, size: 'huge' as const, color: n ? '#F2B33D' : '#8A7A6A', showWhen: { name: 'stars', op: 'eq' as const, value: n } })),
    { id: uid('e'), type: 'text', text: 'Accuracy {accuracy}%   ·   {wrong} in the wrong bowl', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'text', text: 'Half right earns a star', anchor: 'top', size: 'small', color: '#E9DCCB', showWhen: { name: 'stars', op: 'eq', value: 0 } },
    // With a star: Next level leads, Try again is the quiet choice; with none, Try again leads.
    { id: uid('e'), type: 'button', text: 'Next level', anchor: 'bottom', size: 'big', showWhen: { name: 'stars', op: 'gte', value: 1 }, actions: [act('addVar', { name: 'level', value: 1 }), act('playSound', { preset: 'select', volume: 0.4 }), act('goToScene', { scene: 'Sort' })] },
    { id: uid('e'), type: 'button', text: 'Try again', anchor: 'bottom', style: 'ghost', showWhen: { name: 'stars', op: 'gte', value: 1 }, actions: [act('goToScene', { scene: 'Sort' })] },
    { id: uid('e'), type: 'button', text: 'Try again', anchor: 'bottom', size: 'big', showWhen: { name: 'stars', op: 'eq', value: 0 }, actions: [act('playSound', { preset: 'select', volume: 0.4 }), act('goToScene', { scene: 'Sort' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', size: 'small', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  p.screens = [hud, menuScreen, resultsScreen];

  // ---- the sorting table ----
  const sort = tableScene('Sort');
  sort.about = 'Top-down table: x -3.4..3.4, y -6.5..5.2 (the HUD covers the top). The Sorter runs the level: it spawns bowls and a heap of grains and moves the grains when the chopsticks push them.';
  const sorter = newObject('marker', 'Sorter', [0, 0, 0]);
  sorter.marker = { tag: 'sorter', color: '#F2B33D' };
  sorter.about = 'Runs the Grain Sort script for the whole level.';
  sorter.behaviours = [newBehaviour('script', script.id, script.name, { tipRadius: 0.13, tipGap: 0.34, lift: 0.8, carry: 0.12, grip: 0.3, spacing: 0.92, settle: 0.22, reject: 0.3 })];
  sort.objects.push(...grainTemplates(), ...chopsticks(), sorter);
  sort.hud = [hud.id];
  const outsideFeed = when('varCompare', { name: 'feedMode', op: 'eq', value: '' });
  const inFeed = when('varCompare', { name: 'feedMode', op: 'ne', value: '' });
  const levelOver = when('varCompare', { name: 'levelDone', op: 'eq', value: 1 });
  sort.rules = [
    rule('Settle in', 'level', [when('sceneStart')], [act('playSound', { preset: 'select', volume: 0.3 })]),
    rule('Level over', 'level', [levelOver, outsideFeed], [act('save'), act('goToScene', { scene: 'Results' })], 'When the script says the level is over, save the best stars and show the results.'),
    // A run in a game feed: levels 1 and 2 back to back, no results scene; no stars or the last level ends it.
    rule('Feed run over', 'feed', [levelOver, inFeed, when('varCompare', { name: 'stars', op: 'eq', value: 0 })], [act('endRun')], 'In a game feed, a level without a star ends the run.'),
    rule('Feed last level', 'feed', [levelOver, inFeed, when('varCompare', { name: 'level', op: 'gte', value: FEED_LEVELS })], [act('endRun')], 'In a game feed, the run ends after its last level.'),
    rule('Feed next level', 'feed', [levelOver, inFeed, when('varCompare', { name: 'stars', op: 'gte', value: 1 }), when('varCompare', { name: 'level', op: 'lt', value: FEED_LEVELS })], [
      act('levelDone', { level: 'level', score: 'grainsSorted' }), act('setVar', { name: 'levelDone', value: 0 }), act('addVar', { name: 'level', value: 1 }), act('restartScene'),
    ], 'In a game feed, a level with stars goes straight on to the next one.'),
  ];

  // ---- menu: three bowls already sorted and a little mixed heap ----
  const menu = tableScene('Main menu');
  menu.about = 'The title screen: three filled bowls and a small mixed heap with the chopsticks resting beside it.';
  menu.objects.push(
    ...decoBowl('Rice bowl', -1.7, -3.1, 1.0, '#D8D2C4', '#4B463E'), ...scatter('Rice', 'rice', 34, -1.7, -3.1, 0.75, 11),
    ...decoBowl('Lentil bowl', 1.7, -3.1, 1.0, '#C9784A', '#4A3022'), ...scatter('Lentil', 'lentil', 30, 1.7, -3.1, 0.75, 23),
    ...decoBowl('Mung bowl', 0, -0.4, 0.85, '#6F8F59', '#2F3D26'), ...scatter('Mung', 'mung', 22, 0, -0.4, 0.6, 37),
    ...scatter('Heap rice', 'rice', 14, 0.4, 2.3, 0.55, 51), ...scatter('Heap lentil', 'lentil', 12, 0.4, 2.3, 0.55, 67), ...scatter('Heap mung', 'mung', 8, 0.4, 2.3, 0.5, 83),
  );
  const rest = chopsticks();
  rest[0].position = [-1.2, 2.6, 0.55]; rest[0].rotation = [0, 0, -72];
  rest[1].position = [-1.0, 2.35, 0.55]; rest[1].rotation = [0, 0, -76];
  rest.forEach((c) => { c.about = 'A chopstick resting on the table. Decoration.'; c.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.04, speed: 0.4 })]; });
  menu.objects.push(...rest);
  menu.hud = [menuScreen.id];

  // ---- results ----
  const results = tableScene('Results');
  results.about = 'After a level: the stars, the accuracy, next level or try again.';
  const glow = newObject('marker', 'Celebrate', [0, -1.6, 0.5]);
  glow.marker = { tag: 'celebrate', color: '#F2B33D' };
  results.objects.push(
    ...decoBowl('Rice bowl', -1.7, -2.6, 0.9, '#D8D2C4', '#4B463E'), ...scatter('Rice', 'rice', 28, -1.7, -2.6, 0.65, 101),
    ...decoBowl('Lentil bowl', 1.7, -2.6, 0.9, '#C9784A', '#4A3022'), ...scatter('Lentil', 'lentil', 26, 1.7, -2.6, 0.65, 131),
    glow,
  );
  results.hud = [resultsScreen.id];
  results.rules = [
    rule('Three stars', 'results', [when('sceneStart'), when('varCompare', { name: 'stars', op: 'eq', value: 3 })], [
      act('burst', { at: 'celebrate', color: '#FFF6D8', color2: '#F2B33D', count: 70, speed: 3, shape: 'star' }),
      act('playSound', { preset: 'cheer', volume: 0.4 }),
    ], 'A shower of soft stars for a perfect sort.'),
    rule('Some stars', 'results', [when('sceneStart'), when('varCompare', { name: 'stars', op: 'gte', value: 1 }), when('varCompare', { name: 'stars', op: 'lt', value: 3 })], [
      act('burst', { at: 'celebrate', color: '#F2B33D', count: 24, speed: 2, shape: 'star' }),
      act('playSound', { preset: 'point', volume: 0.35 }),
    ]),
  ];

  p.scenes = [menu, sort, results];
  p.start = menu.id;
  return p;
}
