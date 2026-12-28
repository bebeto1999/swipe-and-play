/**
 * Hole Muncher: a black hole on a wooden floor that you drag around with one finger. Heaps,
 * towers and rows of small balls tip into it when they are over it, the hole grows in steps as it
 * eats, and a level ends when everything is gone or the minute runs out (stars for how much you
 * ate). Built with what a user has in the studio today: primitives for the floor, hole and balls,
 * screens with a fill bar (eaten out of total) and one results screen whose parts show by star
 * count, rules for the hint and the menu, a soft bloom, and one developer script for the gameplay
 * (drag, eat test, tumbling stacks, growth, timer, stars). The rim is attached under the hole.
 *
 * Performance: balls have no physics bodies (a few hundred dynamic bodies would be too heavy on a
 * phone); stacks are simulated by the script (a ball falls when a ball under it is eaten). The
 * ball templates are set to "Batch with look-alikes", so a level's few hundred balls draw in a
 * handful of calls.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, PostSettings, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';

const rule = (name: string, group: string, when: Condition[], then: Action[]): Rule => ({ id: uid('r'), name, on: true, when, then, group });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

export const HOLE_MUNCHER_SOURCE = `// Hole Muncher: drag the hole around the floor; balls over it tip in, and it grows as it eats.
// The floor is flat at y = 0 (x right, z towards the player). Balls are plain spheres without
// physics: the script knows which ball rests on which, so stacks tumble when their base is eaten.
const TEMPLATES = ["Ball red", "Ball yellow", "Ball blue", "Ball green", "Ball pink"];
const HEX = { "Ball red": "#FF4D5E", "Ball yellow": "#FFC93C", "Ball blue": "#3D8BFF", "Ball green": "#3DDC84", "Ball pink": "#FF6FD8", "Big ball": "#FF8A3D" };
const R = 0.22, GAP = 0.46, LAYER = 0.33;                // ball radius, spacing, height of a heap layer
const ARENA = { minX: -4.45, maxX: 4.45, minZ: -7.45, maxZ: 5.25 };
const START = [0, 3.8];                                   // where the hole starts (x, z)
const FIT = 0.75;                                         // a ball fits when its radius is below this share of the hole's
const FEED_LEVELS = 3;                                    // a game feed's run: levels 1-3, then over
const DEMO_SPEED = 4.5, TAP_SPEED = 7;                    // m/s: the preview's hole, and a feed tap's glide

// Each level is a list of shapes: heap (square pyramid), tower, row, ring, block, big (a ball
// that needs a bigger hole).
const LEVELS = [
  { time: 60, grow: 12, shapes: [
    ["ring", 0, 1.6, 1.3, 14], ["heap", -2.5, -1.6, 4], ["heap", 2.5, -1.6, 4], ["row", -3.9, -4.4, 3.9, -4.4, 18],
    ["tower", -3.6, 3.4, 5], ["tower", 3.6, 3.4, 5], ["tower", -1.2, -6.6, 5], ["tower", 1.2, -6.6, 5], ["block", 0, -6.6, 3, 3],
  ] },
  { time: 60, grow: 16, shapes: [
    ["ring", 0, 1.6, 1.4, 16], ["heap", -2.4, -2.0, 5], ["heap", 2.4, -2.0, 5], ["block", 0, -5.9, 7, 3],
    ["tower", -3.8, 3.6, 6], ["tower", 3.8, 3.6, 6], ["tower", -3.8, -0.2, 6], ["tower", 3.8, -0.2, 6],
    ["big", 0, -2.2], ["big", -3.6, -6.8], ["big", 3.6, -6.8],
  ] },
  { time: 60, grow: 20, shapes: [
    ["ring", 0, 1.7, 1.4, 16], ["heap", -2.6, -1.2, 5], ["heap", 2.6, -1.2, 5], ["heap", 0, -5.2, 5],
    ["row", -4.0, -7.1, 4.0, -7.1, 18], ["row", -4.0, 4.9, -1.6, 4.9, 6], ["row", 1.6, 4.9, 4.0, 4.9, 6],
    ["tower", -3.9, 2.6, 6], ["tower", 3.9, 2.6, 6], ["tower", -3.9, -4.0, 6], ["tower", 3.9, -4.0, 6],
    ["big", 0, -1.4], ["big", -3.5, -6.0], ["big", 3.5, -6.0], ["big", 0, -3.2],
  ] },
];

// ---- building the level ----
function addBall(st, game, tpl, x, y, z, sup, big) {
  const a = game.spawn(tpl, [x, y, z]);
  if (!a) return -1;
  const s = a.scale;
  const ball = { a, x, y, z, r: big ? 0.55 : R, sup: sup || [], above: [], alive: true, busy: false, color: HEX[tpl], s: s[0] };
  const i = st.balls.length;
  st.balls.push(ball);
  for (const j of ball.sup) st.balls[j].above.push(i);
  // Pop in with a little wave from the middle.
  a.setScale(0.01, 0.01, 0.01);
  game.wait(0.05 + Math.hypot(x, z) * 0.035 + y * 0.12, () => game.tween(a, { scale: ball.s }, 0.35, { ease: "back" }));
  return i;
}
function build(st, game, shapes) {
  let k = 0;
  const tpl = () => TEMPLATES[k++ % TEMPLATES.length];
  for (const sh of shapes) {
    const kind = sh[0];
    if (kind === "heap") {
      const [, cx, cz, layers] = sh;
      let below = null;
      for (let L = 0; L < layers; L++) {
        const n = layers - L, t = TEMPLATES[((L + Math.round(cx)) % TEMPLATES.length + TEMPLATES.length) % TEMPLATES.length];
        const idx = [];
        for (let i = 0; i < n; i++) { idx.push([]); for (let j = 0; j < n; j++) {
          const sup = below ? [below[i][j], below[i + 1][j], below[i][j + 1], below[i + 1][j + 1]].filter((v) => v >= 0) : [];
          idx[i].push(addBall(st, game, t, cx + (i - (n - 1) / 2) * GAP, R + L * LAYER, cz + (j - (n - 1) / 2) * GAP, sup));
        } }
        below = idx;
      }
    } else if (kind === "tower") {
      const [, x, z, h] = sh;
      let prev = -1;
      for (let i = 0; i < h; i++) prev = addBall(st, game, TEMPLATES[i % TEMPLATES.length], x, R + i * (GAP - 0.02), z, prev >= 0 ? [prev] : []);
    } else if (kind === "row") {
      const [, x0, z0, x1, z1, n] = sh;
      for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0; addBall(st, game, tpl(), x0 + (x1 - x0) * t, R, z0 + (z1 - z0) * t); }
    } else if (kind === "ring") {
      const [, cx, cz, rad, n] = sh;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; addBall(st, game, tpl(), cx + Math.cos(a) * rad, R, cz + Math.sin(a) * rad); }
    } else if (kind === "block") {
      const [, cx, cz, cols, rows] = sh;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) addBall(st, game, TEMPLATES[(i + j) % TEMPLATES.length], cx + (i - (cols - 1) / 2) * GAP, R, cz + (j - (rows - 1) / 2) * GAP);
    } else if (kind === "big") {
      addBall(st, game, "Big ball", sh[1], 0.55, sh[2], [], true);
    }
  }
}

// ---- eating ----
function starLine(n) { return ["☆ ☆ ☆", "★ ☆ ☆", "★ ★ ☆", "★ ★ ★"][n]; }

function eat(st, game, i, delay) {
  const b = st.balls[i];
  if (!b.alive) return;
  b.alive = false; b.busy = true;
  st.eaten++; st.batch++; st.batchT = 0;
  game.set("eaten", st.eaten);
  const hx = st.hx, hz = st.hz;
  const dx = b.x - hx, dz = b.z - hz;
  const go = () => {
    // Slide towards the middle while dropping through the floor: it reads as tipping in.
    const sink = -(b.r * 2.4 + 0.4);
    game.tween(b.a, { position: [hx + dx * 0.25, sink, hz + dz * 0.25], scale: b.s * 0.55 }, 0.26 + b.y * 0.11, { ease: "in", then: () => b.a.destroy() });
    if (st.t - st.lastSound > 0.045) { st.lastSound = st.t; game.sound("pop", 0.22 + Math.min(0.4, st.batch * 0.02)); game.vibrate(6); }
    if (st.t - st.lastBurst > 0.12) { st.lastBurst = st.t; game.burst([hx, 0.15, hz], { color: b.color, color2: "#FFFFFF", count: 6, speed: 1.6, size: 0.09, life: 0.35, gravity: 2 }); }
  };
  if (delay > 0) game.wait(delay, go); else go();
  for (const j of b.above) release(st, game, j, delay + 0.05);
  if (st.eaten >= st.nextGrow) grow(st, game);
  if (st.eaten >= st.total) finish(st, game, true);
}

/** A ball lost something under it: it tips into the hole if it is close, else falls to the floor. */
function release(st, game, i, delay) {
  const b = st.balls[i];
  if (!b.alive || b.busy) return;
  const d = Math.hypot(b.x - st.hx, b.z - st.hz);
  if (d < st.radius + b.r * 0.6 && b.r < st.radius * FIT) { eat(st, game, i, delay + b.y * 0.04); return; }
  b.busy = true;
  // Roll a little away from the hole and land on the floor.
  const k = d > 0.01 ? 0.32 / d : 0;
  const nx = Math.max(ARENA.minX, Math.min(ARENA.maxX, b.x + (b.x - st.hx) * k + game.random(-0.08, 0.08)));
  const nz = Math.max(ARENA.minZ, Math.min(ARENA.maxZ, b.z + (b.z - st.hz) * k + game.random(-0.08, 0.08)));
  const fall = b.y - b.r;
  for (const j of b.above) release(st, game, j, delay + 0.04);
  b.above = []; b.sup = [];
  game.wait(delay, () => game.tween(b.a, { position: [nx, b.r, nz] }, 0.18 + fall * 0.12, { ease: "in", then: () => {
    b.x = nx; b.y = b.r; b.z = nz; b.busy = false;
    if (fall > 0.3) game.tween(b.a, { scale: [b.s * 1.15, b.s * 0.8, b.s * 1.15] }, 0.06, { then: () => game.tween(b.a, { scale: b.s }, 0.2, { ease: "back" }) });
  } }));
}

function grow(st, game) {
  st.size++;
  st.nextGrow = Math.min(st.total, st.nextGrow + st.growEvery + st.size * 2);
  st.radius = st.r0 + st.size * st.step;
  const d = st.radius * 2;
  game.tween(st.hole, { scale: [d, 0.02, d] }, 0.5, { ease: "elastic" });   // the rim is attached under the hole and grows with it
  game.set("size", st.size + 1);
  game.popText("Size " + (st.size + 1) + "!", [st.hx, 1.6, st.hz - 0.4], { color: "#FFE066", size: 0.75 });
  game.burst([st.hx, 0.2, st.hz], { color: "#FFE066", color2: "#FFFFFF", count: 26, speed: 3.5, shape: "star", life: 0.6 });
  game.shake(0.12, 0.25);
  game.postPulse({ bloom: 0.6, vignette: 0.15 }, 0.5);
  game.sound("coin", 0.7);
  game.vibrate(25);
}

// The feed's preview card plays itself: the hole glides to the nearest ball it can swallow.
function demoStep(st, game, dt) {
  st.botT -= dt;
  let b = st.botBall >= 0 ? st.balls[st.botBall] : null;
  if (!b || !b.alive || b.busy || st.botT <= 0) {
    st.botT = 0.7;
    st.botBall = -1;
    let bd = Infinity;
    for (let i = 0; i < st.balls.length; i++) {
      const c = st.balls[i];
      if (!c.alive || c.busy || c.r >= st.radius * FIT) continue;
      const d = Math.hypot(c.x - st.hx, c.z - st.hz);
      if (d < bd) { bd = d; st.botBall = i; }
    }
    b = st.botBall >= 0 ? st.balls[st.botBall] : null;
  }
  if (b) glideTo(st, b.x, b.z, DEMO_SPEED * dt);
}

/** Moves the hole's target towards (x, z) by at most \`step\`, on the floor. True when it is there. */
function glideTo(st, x, z, step) {
  const m = st.radius * 0.4;
  x = Math.max(ARENA.minX + m, Math.min(ARENA.maxX - m, x));
  z = Math.max(ARENA.minZ + m, Math.min(ARENA.maxZ - m, z));
  const dx = x - st.tx, dz = z - st.tz, d = Math.hypot(dx, dz);
  if (d <= step) { st.tx = x; st.tz = z; return true; }
  st.tx += dx / d * step; st.tz += dz / d * step;
  return false;
}

function finish(st, game, cleared) {
  if (st.over) return;
  st.over = true; st.drag = null; st.goal = null;
  const pct = st.eaten / st.total;
  const n = pct >= 0.999 ? 3 : pct >= 0.8 ? 2 : pct >= 0.5 ? 1 : 0;
  game.set("stars", starLine(n));
  game.set("starCount", n);
  // In a game feed the Results screen is the feed's: a pass goes on to the next level, up to FEED_LEVELS (settings.feed.results).
  game.set("canNext", n > 0 && st.levelNo < FEED_LEVELS);
  game.set("result", cleared ? "Floor cleared!" : n > 0 ? "Time's up!" : "Out of time");
  if (n > Number(game.get("bestStars") ?? 0)) game.set("bestStars", n);
  if (cleared) {
    const bonus = Math.ceil(st.timeLeft);
    game.set("bonus", bonus);
    game.popText("Cleared! +" + bonus + " s", [st.hx, 2.2, st.hz - 1], { color: "#3DDC84", size: 1.1, life: 1.4 });
    game.flash("#FFFFFF", 0.3); game.shake(0.35, 0.5); game.postPulse({ bloom: 1.2 }, 1); game.sound("cheer", 0.8); game.vibrate(60);
    for (let k = 0; k < 6; k++) game.wait(k * 0.1, () => game.burst([game.random(-3.5, 3.5), 0.6, game.random(-6, 3)], { color: game.pick(Object.values(HEX)), color2: "#FFFFFF", count: 30, speed: 5, shape: "star" }));
  } else {
    game.set("bonus", 0);
    game.popText(n > 0 ? "Time's up!" : "Too slow!", [0, 2.4, -1], { color: n > 0 ? "#FFE066" : "#FF4D5E", size: 1.1, life: 1.4 });
    game.sound(n > 0 ? "point" : "fail", 0.8);
    game.shake(0.2, 0.3);
  }
  // One results screen: its parts show or hide by starCount (Next level when passed, Try again when not).
  game.wait(1.5, () => game.showScreen("Results"));
}

behaviour("Hole Muncher", {
  settings: { startRadius: 0.55, growStep: 0.17, dragSpeed: 1.25 },
  start(me, game) {
    // Portrait screens: fit the floor's width (10.6 m, seen from the camera's distance) to the screen.
    if (game.camera && game.screen.width < game.screen.height) game.fitWidth(10.6, game.camera.distanceTo([0, 0, -1.1]));
    // A short phone (up to 375 x 667): the picture slides down a little, as far as the front row stays clear of the hint.
    if (game.camera && game.screen.height < 680 && game.screen.width < game.screen.height) { const c = game.camera.position; game.camera.setPosition(c[0], c[1], c[2] - 0.4); }
    game.set("narrow", game.screen.width < 380);   // the HUD's count is a size smaller there, clear of the clock
    const levelNo = Math.max(1, Math.floor(Number(game.get("level") ?? 1)));
    const lap = Math.floor((levelNo - 1) / LEVELS.length);
    const L = LEVELS[(levelNo - 1) % LEVELS.length];
    this.hole = me;
    this.levelNo = levelNo; this.goal = null; this.botBall = -1; this.botT = 0;
    this.balls = []; this.eaten = 0; this.batch = 0; this.batchT = 0; this.size = 0;
    this.t = 0; this.lastSound = -1; this.lastBurst = -1; this.lastWarn = -9;
    this.r0 = this.startRadius; this.step = this.growStep; this.radius = this.r0;
    this.hx = START[0]; this.hz = START[1]; this.tx = this.hx; this.tz = this.hz;
    this.drag = null; this.over = false; this.started = false;
    this.timeLeft = Math.max(35, L.time - lap * 8);
    build(this, game, L.shapes);
    this.total = this.balls.length;
    this.growEvery = L.grow;
    this.nextGrow = L.grow;
    const d = this.radius * 2;
    me.setPosition(this.hx, 0.012, this.hz); me.setScale(0.01, 0.02, 0.01);
    game.tween(me, { scale: [d, 0.02, d] }, 0.5, { ease: "back" });
    game.set("level", levelNo); game.set("eaten", 0); game.set("total", this.total);
    game.set("size", 1); game.set("timeLeft", Math.ceil(this.timeLeft)); game.set("stars", starLine(0)); game.set("starCount", 0);
    game.wait(0.9, () => { this.started = true; game.popText("Go!", [this.hx, 1.4, this.hz - 0.5], { color: "#FFFFFF", size: 1 }); game.sound("whoosh", 0.6); });
  },
  update(me, game, dt) {
    this.t += dt;
    // Glide to where the finger put it (feels smooth on a phone, and never jumps).
    const k = Math.min(1, dt * 18);
    this.hx += (this.tx - this.hx) * k; this.hz += (this.tz - this.hz) * k;
    me.setPosition(this.hx, 0.012, this.hz);
    if (!this.started || this.over) return;
    if (game.feed.mode === "preview") demoStep(this, game, dt);
    else if (this.goal && glideTo(this, this.goal[0], this.goal[1], TAP_SPEED * dt)) this.goal = null;
    // The clock.
    const before = Math.ceil(this.timeLeft);
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    const now = Math.ceil(this.timeLeft);
    if (now !== before) { game.set("timeLeft", now); if (now <= 5 && now > 0) game.sound("click", 0.6); }
    if (this.timeLeft <= 0) { finish(this, game, false); return; }
    // Eat every ball whose centre is over the hole (and that is not still held up by another).
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      if (!b.alive || b.busy) continue;
      const d = Math.hypot(b.x - this.hx, b.z - this.hz);
      if (d > this.radius + b.r) continue;
      if (b.r >= this.radius * FIT) {
        if (d < this.radius && this.t - this.lastWarn > 1.6) { this.lastWarn = this.t; game.popText("Too big!", [b.x, b.y + 1, b.z], { color: "#FF8A3D", size: 0.6 }); game.sound("click", 0.4); }
        continue;
      }
      if (b.sup.some((j) => this.balls[j].alive)) continue;
      if (d < this.radius - b.r * 0.15) eat(this, game, i, 0);
    }
    // A run of balls in a row gets a cheer.
    this.batchT += dt;
    if (this.batch > 0 && this.batchT > 0.4) {
      if (this.batch >= 5) {
        const word = this.batch >= 30 ? "MUNCH! " : this.batch >= 15 ? "Great! " : "";
        game.popText(word + "+" + this.batch, [this.hx, 1.3, this.hz - 0.3], { color: this.batch >= 15 ? "#FF6FD8" : "#FFFFFF", size: this.batch >= 15 ? 0.9 : 0.65 });
        if (this.batch >= 15) { game.shake(0.1, 0.2); game.sound("combo", 0.6); }
      }
      this.batch = 0;
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (!p.world || this.over || game.feed.mode === "preview") return;
      this.drag = { sx: p.world[0], sz: p.world[2], hx: this.tx, hz: this.tz, moved: false };
    },
    pointerMove(me, game, p) {
      if (!this.drag || !p.world || this.over) return;
      this.drag.moved = true; this.goal = null;
      // Relative drag: the hole moves with the finger from wherever you touch, never under it.
      const m = this.radius * 0.4;
      const wx = this.drag.hx + (p.world[0] - this.drag.sx) * this.dragSpeed;
      const wz = this.drag.hz + (p.world[2] - this.drag.sz) * this.dragSpeed;
      this.tx = Math.max(ARENA.minX + m, Math.min(ARENA.maxX - m, wx));
      this.tz = Math.max(ARENA.minZ + m, Math.min(ARENA.maxZ - m, wz));
      // At the frame, start counting from here so dragging back answers at once.
      if (this.tx !== wx) { this.drag.sx = p.world[0]; this.drag.hx = this.tx; }
      if (this.tz !== wz) { this.drag.sz = p.world[2]; this.drag.hz = this.tz; }
    },
    pointerUp(me, game, p) {
      const d = this.drag;
      this.drag = null;
      // In a game feed an upward drag is the feed's swipe (a cancelled release), so a tap sends the hole gliding there.
      if (game.feed.mode === "play" && d && !d.moved && p && !p.cancelled && p.world && !this.over) this.goal = [p.world[0], p.world[2]];
    },
  },
});
`;

// ---------- scene building ----------

interface Mat { emissive?: string; gloss?: number; unlit?: boolean; shadows?: boolean; receive?: boolean; batch?: boolean }

function prim(name: string, shape: 'box' | 'sphere' | 'cylinder', pos: Vec3, scale: Vec3, color: string, o: Mat = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: { color, gloss: o.gloss ?? 0.45, ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}) },
    castShadows: o.shadows ?? true,
    receiveShadows: o.receive ?? true,
    ...(o.batch ? { batch: true } : {}),
  };
  b.physics = defaultPhysics('none', shape === 'sphere' ? 'sphere' : 'box');
  return b;
}

const WOOD = ['#C98D55', '#B97C47', '#D49B62', '#BF8650'];
const BALLS: Array<[string, string]> = [['Ball red', '#FF4D5E'], ['Ball yellow', '#FFC93C'], ['Ball blue', '#3D8BFF'], ['Ball green', '#3DDC84'], ['Ball pink', '#FF6FD8']];

/** A wooden floor of planks inside a low frame. Planks run away from the player. */
function floor(halfX: number, minZ: number, maxZ: number): SceneObject[] {
  const out: SceneObject[] = [];
  const len = maxZ - minZ, cz = (minZ + maxZ) / 2;
  const n = Math.round(halfX * 2);
  out.push(prim('Floor base', 'box', [0, -0.3, cz], [halfX * 2 + 0.1, 0.3, len + 0.1], '#5A3A22', { gloss: 0.2 }));
  for (let i = 0; i < n; i++) {
    const p = prim(`Plank ${i + 1}`, 'box', [-halfX + 0.5 + i, -0.1, cz], [0.96, 0.2, len], WOOD[i % WOOD.length], { gloss: 0.55, shadows: false });
    out.push(p);
  }
  const frame = '#7A4A2A';
  out.push(
    prim('Frame far', 'box', [0, 0.1, minZ - 0.2], [halfX * 2 + 0.8, 0.6, 0.4], frame, { gloss: 0.4 }),
    prim('Frame near', 'box', [0, 0.1, maxZ + 0.2], [halfX * 2 + 0.8, 0.6, 0.4], frame, { gloss: 0.4 }),
    prim('Frame left', 'box', [-halfX - 0.2, 0.1, cz], [0.4, 0.6, len + 0.8], frame, { gloss: 0.4 }),
    prim('Frame right', 'box', [halfX + 0.2, 0.1, cz], [0.4, 0.6, len + 0.8], frame, { gloss: 0.4 }),
  );
  out.push(prim('Rug', 'box', [0, -0.45, cz], [40, 0.1, 50], '#F3D9B1', { gloss: 0.1, shadows: false }));
  return out;
}

/** A soft glow on the glossy balls and darker corners; growth and a clear floor pulse it. */
const WARM_POST: PostSettings = { enabled: true, bloom: 0.22, bloomThreshold: 0.82, vignette: 0.28, saturation: 1.08, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.1 };

function warmScene(name: string, camPos: Vec3, pitch: number): Scene {
  const s = newScene(name, '3d');
  s.post = { ...WARM_POST };
  s.look = 'sunny';
  s.lookOverrides = { sky: '#FFD9A8', horizon: '#FFF1DC', ambient: '#E6CFB4', sun: '#FFF2DE', sunIntensity: 2.1, shadows: true, fog: false, exposure: 1.05, toneMapping: 'aces' };
  s.floorY = null;
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = camPos;
  cam.rotation = [pitch, 0, 0];
  cam.camera = { fov: 52, ortho: false, orthoHeight: 8, near: 0.3, far: 400, main: true, clearColor: '#FFE7C7' };
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFF2DE', intensity: 2.1, shadows: true };
  sun.rotation = [-60, 25, 0];
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  return s;
}

/** The rim's size relative to the hole. */
const RIM = 1.16;

function holeObjects(at: Vec3, radius: number): { hole: SceneObject; rim: SceneObject } {
  const hole = prim('Hole', 'cylinder', [at[0], 0.012, at[2]], [radius * 2, 0.02, radius * 2], '#050508', { unlit: true, shadows: false, receive: false });
  hole.about = 'The hole: a flat black disc. Its script runs the level: drag, eating, growth, timer, stars.';
  hole.tags = ['hole'];
  // The rim is attached under the hole (local units): it moves and grows with it, no script needed.
  const rim = prim('Hole rim', 'cylinder', [0, -0.3, 0], [RIM, 1, RIM], '#3B2414', { gloss: 0.1, shadows: false });
  rim.parent = hole.id;
  rim.about = 'A dark ring around the hole that makes it look deep. It sits under the hole, so it moves and grows with it.';
  return { hole, rim };
}

export function holeMuncherProject(): Project {
  const p = newProject('Hole Muncher', '3d');
  p.settings.ui = { theme: 'arcade', panel: '#C0612C' }; // Arcade HUD with wood-coloured menus.
  p.example = 'holemuncher';
  p.scenes = [];
  p.variables = [
    newVariable('level', 1, true), newVariable('eaten', 0), newVariable('total', 1), // total starts at 1: a 0 of 0 bar reads full
    newVariable('timeLeft', 60), newVariable('size', 1), newVariable('stars', '☆ ☆ ☆'), newVariable('starCount', 0),
    newVariable('bestStars', 0, true), newVariable('result', ''), newVariable('bonus', 0), newVariable('narrow', false),
    newVariable('canNext', false), // a game feed's run goes on to the next level (settings.feed.results)
  ];

  const script = newScript('Hole Muncher', 'developer', HOLE_MUNCHER_SOURCE);
  script.steps = [
    'Lay out the level: heaps, towers, rows, a ring and big balls pop in, and the camera fits the floor to the screen.',
    'Drag anywhere: the hole follows the finger from where you touched, staying on the floor.',
    'A ball whose centre is over the hole tips in and sinks; a ball standing on it falls in too, or tumbles to the floor.',
    'Every few balls the hole grows a size, with stars, a shake and a sound. Big balls need a bigger hole.',
    'The clock runs down from 60 s. Eat everything for three stars, 80% for two, half for one.',
  ];
  script.settings = [
    { key: 'startRadius', label: 'Hole size at the start', value: 0.55, min: 0.3, max: 1.5, step: 0.05, unit: 'm' },
    { key: 'growStep', label: 'Growth per size', value: 0.17, min: 0.05, max: 0.5, step: 0.01, unit: 'm' },
    { key: 'dragSpeed', label: 'Drag speed', value: 1.25, min: 0.5, max: 3, step: 0.05, unit: 'x' },
  ];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Hole HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', color: '#3B2414' },
    { id: uid('e'), type: 'text', text: 'Size {size}', anchor: 'top', align: 'left', size: 'small', color: '#7A4A2A' },
    // A big count beside the big clock needs 380 px across: a narrower phone gets it in the size and colour of the level.
    { id: uid('e'), type: 'text', text: '{eaten} / {total}', anchor: 'top', size: 'big', showWhen: { name: 'narrow', op: 'eq', value: false } },
    { id: uid('e'), type: 'text', text: '{eaten} / {total}', anchor: 'top', color: '#3B2414', showWhen: { name: 'narrow', op: 'eq', value: true } },
    { id: uid('e'), type: 'bar', bind: 'eaten', maxVar: 'total', anchor: 'top', color: '#3DDC84' },
    { id: uid('e'), type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'right', size: 'big' },
    { id: uid('e'), type: 'button', text: 'Pause', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] },
  ];
  const hint = newScreen('Hint', 'hud');
  hint.elements = [
    { id: uid('e'), type: 'text', text: 'Drag anywhere to move the hole', anchor: 'bottom', color: '#3B2414', showWhen: { name: 'feedMode', op: 'eq', value: '' } },
    // In a game feed an upward drag moves on to the next game: a tap sends the hole there.
    { id: uid('e'), type: 'text', text: 'Tap a spot or drag sideways to move the hole', anchor: 'bottom', color: '#3B2414', showWhen: { name: 'feedMode', op: 'ne', value: '' } },
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.background = 'rgba(40,22,10,0.72)';
  pause.elements = [
    { id: uid('e'), type: 'text', text: 'Paused', anchor: 'center', size: 'big' },
    { id: uid('e'), type: 'text', text: '{eaten} of {total} eaten', anchor: 'center' },
    { id: uid('e'), type: 'button', text: 'Resume', anchor: 'center', actions: [act('hideScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Main menu' })] },
  ];
  // One results screen for both endings: "Show when" on starCount picks the parts (passed: gold stars,
  // Next level, Replay; not passed: grey stars, the pass hint, Try again).
  const passed = { name: 'starCount', op: 'gt', value: 0 } as const;
  const notPassed = { name: 'starCount', op: 'eq', value: 0 } as const;
  const results = newScreen('Results', 'overlay');
  results.background = 'rgba(40,22,10,0.64)';
  results.elements = [
    { id: uid('e'), type: 'text', text: '{result}', anchor: 'center', size: 'big' },
    { id: uid('e'), type: 'text', text: '{stars}', anchor: 'center', size: 'huge', color: '#FFD23C', showWhen: passed },
    { id: uid('e'), type: 'text', text: '{stars}', anchor: 'center', size: 'huge', color: '#8C7A6A', showWhen: notPassed },
    { id: uid('e'), type: 'text', text: '{eaten} of {total} balls · level {level}', anchor: 'center', showWhen: passed },
    { id: uid('e'), type: 'text', text: 'Eat half the balls to pass · {eaten} of {total}', anchor: 'center', showWhen: notPassed },
    { id: uid('e'), type: 'button', text: 'Next level', anchor: 'center', size: 'big', showWhen: passed, actions: [act('hideScreen', { screen: 'Results' }), act('addVar', { name: 'level', value: 1 }), act('save'), act('playSound', { preset: 'select' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Try again', anchor: 'center', size: 'big', showWhen: notPassed, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Replay', anchor: 'center', style: 'ghost', showWhen: passed, actions: [act('hideScreen', { screen: 'Results' }), act('restartScene')] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Main menu' })] },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Hole Muncher', anchor: 'top', size: 'huge', color: '#2A160A' },
    { id: uid('e'), type: 'text', text: 'Drag the hole. Swallow every ball.', anchor: 'top', color: '#5A3A22' },
    { id: uid('e'), type: 'button', text: 'Play level {level}', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'text', text: 'Best: {bestStars} stars', anchor: 'bottom', size: 'small', color: '#5A3A22' },
  ];
  p.screens = [hud, hint, pause, results, menuScreen];

  // ---- play ----
  const play = warmScene('Play', [0, 17, 6.6], -64);
  play.about = 'A wooden floor (x -4.5..4.5, z -7.5..5.3) seen from above at an angle. The Hole script spawns the balls from the hidden ball templates.';
  const { hole, rim } = holeObjects([0, 0, 3.8], 0.55);
  hole.behaviours = [newBehaviour('script', script.id, script.name, { startRadius: 0.55, growStep: 0.17, dragSpeed: 1.25 })];
  const templates = BALLS.map(([name, color], i) => {
    // "Batch with look-alikes": a level's 150-240 copies draw in a handful of calls instead of one each.
    const b = prim(name, 'sphere', [9 + i, 0.22, 0], [0.44, 0.44, 0.44], color, { gloss: 0.8, receive: false, batch: true });
    b.visible = false;
    b.tags = ['ball'];
    b.about = 'Template: one small ball. The hole script spawns the copies.';
    return b;
  });
  const big = prim('Big ball', 'sphere', [9, 0.55, 2], [1.1, 1.1, 1.1], '#FF8A3D', { gloss: 0.85, receive: false, batch: true });
  big.visible = false; big.tags = ['ball'];
  big.about = 'Template: a big ball that only falls into a grown hole.';
  play.objects.push(...floor(5, -7.5, 5.3), rim, hole, ...templates, big);
  play.hud = [hud.id, hint.id];
  play.rules = [
    rule('Start', 'scene', [when('sceneStart')], [act('playSound', { preset: 'select', volume: 0.5 }), act('startTimer', { name: 'hint', seconds: 4 })]),
    rule('Hide the hint', 'scene', [when('timerDone', { name: 'hint' })], [act('hideScreen', { screen: 'Hint' })]),
  ];

  // ---- menu ----
  const menu = warmScene('Main menu', [0, 11, 9], -45);
  menu.about = 'The title: a hole in a small floor with a heap of balls waiting next to it.';
  const m = holeObjects([0, 0, 0.6], 1.05);
  m.hole.tags = [];
  const show: SceneObject[] = [];
  let k = 0;
  for (let L = 0; L < 4; L++) {
    const n = 4 - L;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const [, color] = BALLS[(L + i + j) % BALLS.length];
      show.push(prim(`Heap ball ${++k}`, 'sphere', [1.9 + (i - (n - 1) / 2) * 0.46, 0.22 + L * 0.33, -1.3 + (j - (n - 1) / 2) * 0.46], [0.44, 0.44, 0.44], color, { gloss: 0.8, receive: false, batch: true }));
    }
  }
  for (let t = 0; t < 4; t++) {
    const [, color] = BALLS[t % BALLS.length];
    show.push(prim(`Tower ball ${t + 1}`, 'sphere', [-2.2, 0.22 + t * 0.44, -1.6], [0.44, 0.44, 0.44], color, { gloss: 0.8, receive: false, batch: true }));
  }
  const bouncer = prim('Bouncing ball', 'sphere', [0, 1.4, 0.6], [0.44, 0.44, 0.44], '#FFC93C', { gloss: 0.8 });
  bouncer.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.55, speed: 0.9 })];
  const sparkle = newObject('marker', 'Sparkle', [0, 0.3, 0.6]);
  sparkle.marker = { tag: 'sparkle', color: '#FFD23C' };
  menu.objects.push(...floor(4, -4, 3.5), m.rim, m.hole, ...show, bouncer, sparkle);
  menu.hud = [menuScreen.id];
  menu.rules = [
    rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })]),
    rule('Sparkle', 'scene', [when('every', { seconds: 1.4 })], [act('burst', { at: 'sparkle', color: '#FFD23C', color2: '#FFFFFF', count: 16, speed: 2, shape: 'star' })]),
  ];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
