/**
 * Midnight Parcel, chapters 1-6: Jar Jam (tap marbles out of a jar), Cat Nap (flick bugs off a
 * sleeping cat), Candle Rush (puff candles out with fast upward swipes), Glow Street (steer a
 * scooter by spinning a wheel), Wobble Wire (hold left / right to balance on a wire) and Canal Sail
 * (swipe wind into a sail around buoys).
 */
import { C, animated, disc, group, kiko, oval, parcel, pic, quad, seeded, shape, skyline, words, type ChapterDef, type Art } from './common';
import type { SceneObject } from '../../core/schema';

// ====================================================================================
// 1 · Jar Jam: tap marbles up and out of a sweet jar until the parcel key can be flicked out.
// ====================================================================================

export const JAR = { left: -2.0, right: 2.0, bottom: -6.0, rim: 0.4 };

const JAR_SOURCE = `// Jar Jam: the parcel key lies at the bottom of a sweet jar under a pile of marbles. Tap a marble
// that has nothing on top of it and it hops up and out over the rim; dig down and flick the key out.
// The marbles are simulated here (gravity, walls, stacking), not by the physics engine.
const R = 0.3, G = -20;
const JAR = ${JSON.stringify(JAR)};
const COLORS = { "Marble pink": "#FF3DA6", "Marble cyan": "#29E7FF", "Marble amber": "#FFC23D", "Marble lime": "#8CFF5A", "Marble violet": "#B04DFF" };
const NAMES = Object.keys(COLORS);

function blocked(st, b) {
  for (const o of st.bodies) {
    if (o === b || o.gone || o.flying) continue;
    if (o.y > b.y + 0.2 && Math.abs(o.x - b.x) < (o.r + b.r) * 0.85) return true;
  }
  return false;
}

function step(st, dt) {
  const list = st.bodies;
  for (const b of list) {
    if (b.gone) continue;
    b.vy += G * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.vx *= 1 - Math.min(1, 0.8 * dt);
    if (!b.flying) {
      if (b.x - b.r < JAR.left) { b.x = JAR.left + b.r; b.vx = Math.abs(b.vx) * 0.3; }
      if (b.x + b.r > JAR.right) { b.x = JAR.right - b.r; b.vx = -Math.abs(b.vx) * 0.3; }
      if (b.y - b.r < JAR.bottom) { b.y = JAR.bottom + b.r; b.vy = Math.abs(b.vy) < 1.5 ? 0 : -b.vy * 0.25; b.vx *= 0.9; }
    } else if (b.vy < 0 && Math.abs(b.x) < JAR.right - b.r * 0.5 && b.y < JAR.rim) {
      b.flying = false;   // fell back into the jar
    } else if (b.vy < 0 && Math.abs(b.x) < JAR.right + b.r && b.y - b.r < JAR.rim && b.y > JAR.rim - 0.4) {
      // Landed on the rim: tip it to whichever side it is on.
      b.vy = Math.abs(b.vy) * 0.4; b.vx += (Math.abs(b.x) >= JAR.right ? 1 : -1) * Math.sign(b.x || 1) * 1.5;
    }
  }
  for (let it = 0; it < 3; it++) for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.gone || a.flying) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.gone || b.flying) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
      if (d >= min || d < 1e-5) continue;
      const nx = dx / d, ny = dy / d, push = (min - d) / 2;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) { const k = -rel * 0.55; a.vx -= nx * k; a.vy -= ny * k; b.vx += nx * k; b.vy += ny * k; }
    }
  }
}

function launch(st, game, b) {
  const h = JAR.rim + 1.9 - b.y;
  b.vy = Math.sqrt(2 * -G * h);
  const side = Math.abs(b.x) < 0.15 ? (game.chance(0.5) ? 1 : -1) : Math.sign(b.x);
  const T = b.vy / -G + Math.sqrt(2 * 1.9 / -G);
  b.vx = side * (JAR.right + 0.8 - b.x * side) / T;
  b.flying = true;
  b.spin = -side * 720;
  game.burst([b.x, b.y, 0.6], { color: b.color || "#FFC23D", color2: "#FFFFFF", count: 12, speed: 2.5, size: 0.1, life: 0.4 });
  game.sound(b.key ? "jump" : "pop", 0.7);
  game.vibrate(b.key ? 30 : 8);
  if (b.a) game.tween(b.a, { scale: b.s0 * (b.key ? 1.25 : 0.85) }, 0.12, { ease: "out" });
}

/** A tap on a marble (or the key): it hops out if nothing is on top of it, else it only wobbles. */
function tapBody(st, game, best) {
  if (blocked(st, best)) {
    best.vx += game.random(-1.5, 1.5); best.vy += 2;
    if (best.a) game.tween(best.a, { scale: best.s0 * 1.15 }, 0.06, { then: () => game.tween(best.a, { scale: best.s0 }, 0.2, { ease: "elastic" }) });
    game.sound("click", 0.4);
    if (best.key) game.popText("Stuck!", [best.x, best.y + 0.7, 1], { color: "#FF3DA6", size: 0.45 });
    return;
  }
  launch(st, game, best);
}

// The feed's preview card (Swipe & Play) digs by itself: the key when it is free, else the free marble nearest above it.
const feedMode = (game) => (game.feed ? game.feed.mode : null);
function demoTap(st, game) {
  const free = st.bodies.filter((b) => !b.gone && !b.flying && !blocked(st, b));
  if (!free.length) return;
  const k = st.key;
  let pick = free.includes(k) ? k : null;
  if (!pick) for (const b of free) if (!pick || Math.abs(b.x - k.x) < Math.abs(pick.x - k.x)) pick = b;
  tapBody(st, game, pick);
}

behaviour("Jar Jam", {
  settings: { marbles: 32 },
  start(me, game) {
    this.bodies = []; this.out = 0; this.t = 0; this.won = false;
    const keyA = game.find("Key");
    this.key = { a: keyA, s0: 1, x: 0.35, y: JAR.bottom + 0.36, vx: 0, vy: 0, r: 0.36, key: true, flying: false, gone: false, spin: 0, rot: 0, color: "#FFC23D" };
    this.bodies.push(this.key);
    let k = 0;
    for (let row = 0; k < this.marbles; row++) {
      const per = row % 2 ? 5 : 6;
      for (let c = 0; c < per && k < this.marbles; c++, k++) {
        const x = JAR.left + R + 0.02 + c * 0.66 + (row % 2) * 0.33;
        const y = JAR.bottom + 1.0 + row * 0.58;
        const name = NAMES[k % NAMES.length];
        const a = game.spawn(name, [x, y, 0.1]);
        this.bodies.push({ a, s0: a ? a.scale[0] : 1, x, y, vx: 0, vy: 0, r: R, key: false, flying: false, gone: false, spin: 0, rot: 0, color: COLORS[name] });
      }
    }
    game.set("goal", "Dig out the key!");
  },
  update(me, game, dt) {
    this.t += dt;
    if (feedMode(game) === "preview" && playing(game)) { this.demoT = (this.demoT || 0) + dt; if (this.demoT >= 0.3) { this.demoT = 0; demoTap(this, game); } }
    step(this, dt / 2); step(this, dt / 2);
    for (const b of this.bodies) {
      if (b.gone) continue;
      if (b.flying) b.rot += b.spin * dt;
      if (b.a) { b.a.setPosition(b.x, b.y, b.key ? 0.12 : 0.1); if (b.key || b.flying) b.a.setRotation(0, 0, b.rot + (b.key && !b.flying ? -30 : 0)); }
      // Out over the side: it counts, falls off the screen and is gone.
      if (b.flying && !b.counted && Math.abs(b.x) > JAR.right + 0.35) {
        b.counted = true;
        if (b.key) {
          if (!this.won) {
            this.won = true;
            game.popText("GOT THE KEY!", [0, 2.6, 1], { color: "#FFC23D", size: 0.8 });
            game.burst([b.x, b.y, 0.6], { color: "#FFC23D", color2: "#FFFFFF", count: 40, speed: 5, shape: "star" });
            game.flash("#FFC23D", 0.2);
            win(game, timeStars(game));
          }
        } else {
          this.out++;
          game.add("score", 10);
          game.popText("+1", [b.x, b.y + 0.3, 1], { color: b.color, size: 0.5 });
        }
      }
      if (b.y < -9.5 && b.flying) { b.gone = true; if (b.a) b.a.destroy(); }
    }
    // The key glints now and then so you know where to dig.
    if (!this.key.flying && Math.floor(this.t / 0.9) !== Math.floor((this.t - dt) / 0.9))
      game.burst([this.key.x, this.key.y + 0.1, 0.7], { color: "#FFC23D", color2: "#FFFFFF", count: 5, speed: 1.2, size: 0.08, shape: "star", life: 0.5 });
  },
  on: {
    pointerDown(me, game, p) {
      if (!playing(game) || !p.world || feedMode(game) === "preview") return;
      const [wx, wy] = p.world;
      let best = null, bd = 1e9;
      for (const b of this.bodies) {
        if (b.gone || b.flying) continue;
        const d = Math.hypot(b.x - wx, b.y - wy);
        if (d < b.r + 0.4 && d < bd) { bd = d; best = b; }
      }
      if (!best) return;
      tapBody(this, game, best);
    },
  },
});
`;

function buildJar(art: Art): SceneObject[] {
  const o: SceneObject[] = [];
  const h = JAR.rim - JAR.bottom, cy = (JAR.rim + JAR.bottom) / 2;
  o.push(
    words('Shop sign', 'SWEETS · OPEN LATE', [0, 4.9, -1], 0.5, C.pink, { ignoreTaps: true }),
    quad('Shop sign frame', [0, 4.9, -1.05], 5.6, 0.9, C.ink, { ignoreTaps: true }),
    quad('Counter', [0, JAR.bottom - 0.55, -0.5], 9, 0.9, '#2A1B5E', { ignoreTaps: true }),
    quad('Counter edge', [0, JAR.bottom - 0.12, -0.45], 9, 0.08, C.cyan, { ignoreTaps: true }),
    shape('Jar glass', 'box', [0, cy, -0.3], [JAR.right - JAR.left, h, 0.05], '#7FE9FF', { opacity: 0.12, ignoreTaps: true }),
    quad('Jar wall left', [JAR.left - 0.07, cy, 0.3], 0.14, h, C.cyan, { ignoreTaps: true }),
    quad('Jar wall right', [JAR.right + 0.07, cy, 0.3], 0.14, h, C.cyan, { ignoreTaps: true }),
    quad('Jar base', [0, JAR.bottom - 0.07, 0.3], JAR.right - JAR.left + 0.28, 0.14, C.cyan, { ignoreTaps: true }),
    quad('Jar lip left', [JAR.left - 0.12, JAR.rim + 0.05, 0.31], 0.3, 0.12, '#BFF8FF', { ignoreTaps: true }),
    quad('Jar lip right', [JAR.right + 0.12, JAR.rim + 0.05, 0.31], 0.3, 0.12, '#BFF8FF', { ignoreTaps: true }),
    quad('Jar shine', [JAR.left + 0.35, cy + 0.6, 0.32], 0.1, h * 0.6, '#FFFFFF', { ignoreTaps: true }),
    words('Jar label', 'MARBLE MIX', [0, JAR.bottom + 1.9 + 3.9, -0.2], 0.32, '#BFF8FF', { ignoreTaps: true }),
    pic('Key', art.img('items-key'), [0.35, JAR.bottom + 0.36, 0.12], 0.78, { tags: ['key'], about: 'The parcel key at the bottom of the jar. Flick it out to win.' }),
    group('Game', [0, 0, 0], { about: 'Runs Jar Jam: the marbles, the taps and the key.' }),
  );
  const colours: Array<[string, string]> = [['Marble pink', C.pink], ['Marble cyan', C.cyan], ['Marble amber', C.amber], ['Marble lime', C.lime], ['Marble violet', C.purple]];
  colours.forEach(([name, color], i) => {
    const m = shape(name, 'ball', [9 + i, 0, 0.1], [0.6, 0.6, 0.6], color, { hidden: true, batch: true, tags: ['marble'], about: 'Template: one marble. Jar Jam spawns the pile.' });
    o.push(m, disc(`${name} shine`, [0.16, 0.18, 0.7], 0.1, '#FFFFFF', { parent: m.id, batch: true }));
  });
  return o;
}

export const CH1: ChapterDef = {
  n: 1, name: 'Jar Jam', clock: '11:48 PM', intro: 'TAP THEM OUT!', time: 30, survive: false,
  card: 'Lumen City, twelve minutes to midnight. Kiko has one parcel left: Grandma Ume turns 90 at twelve! But the parcel key just fell into the sweet shop\'s marble jar…',
  gesture: 'tap', scriptName: 'Jar Jam', source: JAR_SOURCE, bg: 'blocks',
  steps: [
    'About 32 marbles pile on top of the key at the bottom of a glass jar (simulated by the script: gravity, walls, stacking).',
    'Tap a marble with nothing on top of it: it hops up over the rim and out. A buried one only wiggles.',
    'When the key is free, tap it to flick it out and win. More time left = more stars.',
  ],
  build: buildJar,
};

// ====================================================================================
// 2 · Cat Nap: flick crawling bugs off before they reach the sleeping cat's nose.
// ====================================================================================

export const CAT_NOSE: [number, number] = [-1.45, -2.45];

const CAT_SOURCE = `// Cat Nap: Puff the cat sleeps on the parcel. Buzz-bugs crawl in from the edges towards her nose.
// Swipe fast across a bug to flick it off the screen (a tap only knocks it back). Three bugs on the
// nose and she sneezes herself awake. Survive the clock.
const NOSE = ${JSON.stringify(CAT_NOSE)};

function spawnBug(st, game) {
  const side = game.pick(["left", "right", "top"]);
  const x = side === "left" ? -4.2 : side === "right" ? 4.2 : game.random(-3, 3);
  const y = side === "top" ? 7.2 : game.random(-0.5, 5.5);
  const a = game.spawn("Bug", [x, y, 0.5]);
  if (!a) return;
  const speed = 0.8 + Math.min(1, st.t / 18) * 0.9 + game.random(0, 0.25);
  st.bugs.push({ a, x, y, speed, phase: game.random(0, 6), vx: 0, vy: 0, flicked: false, stun: 0 });
}

function flick(st, game, b, dx, dy, v) {
  b.flicked = true;
  const s = Math.max(9, Math.min(22, v * 0.8));
  b.vx = dx * s; b.vy = dy * s;
  game.add("score", 10);
  st.flicked++;
  game.popText(game.pick(["Shoo!", "Bye!", "Flick!", "Out!"]), [b.x, b.y + 0.5, 1], { color: "#8CFF5A", size: 0.5 });
  game.burst([b.x, b.y, 0.8], { color: "#FFC23D", color2: "#FFFFFF", count: 14, speed: 3, shape: "star", life: 0.4 });
  game.sound("smash", 0.35); game.vibrate(12);
}

behaviour("Cat Nap", {
  settings: { maxBugs: 6 },
  start(me, game) {
    this.bugs = []; this.t = 0; this.next = 0.6; this.sneezes = 0; this.flicked = 0; this.last = null;
    this.head = game.find("Cat head");
    this.zzz = game.find("Snore");
    game.set("goal", "Sneezes 0 / 3");
  },
  update(me, game, dt) {
    this.t += dt;
    if (this.zzz) { const k = (this.t * 0.5) % 1; this.zzz.setPosition(NOSE[0] - 0.4 + k * 0.6, NOSE[1] + 1.6 + k * 1.2, 0.6); this.zzz.setScale(0.6 + k * 0.6); }
    if (this.head) this.head.setScale(1 + Math.sin(this.t * 2.2) * 0.02);
    const alive = this.bugs.filter((b) => !b.flicked).length;
    if (playing(game)) {
      this.next -= dt;
      if (this.next <= 0 && alive < this.maxBugs) { spawnBug(this, game); this.next = Math.max(0.55, 1.5 - this.t * 0.05); }
    }
    for (const b of this.bugs) {
      if (b.gone) continue;
      if (b.flicked) {
        b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 6 * dt;
        b.a.setRotation(0, 0, (this.t * 900) % 360);
        if (Math.abs(b.x) > 6 || b.y > 10 || b.y < -10) { b.gone = true; b.a.destroy(); }
      } else {
        if (b.stun > 0) { b.stun -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.9; b.vy *= 0.9; }
        else if (playing(game)) {
          const dx = NOSE[0] - b.x, dy = NOSE[1] - b.y, d = Math.hypot(dx, dy) || 1;
          const wig = Math.sin(this.t * 6 + b.phase) * 0.6;
          b.x += (dx / d * b.speed - dy / d * wig) * dt;
          b.y += (dy / d * b.speed + dx / d * wig) * dt;
          if (d < 0.5) {
            b.gone = true; b.a.destroy();
            this.sneezes++;
            game.set("goal", "Sneezes " + this.sneezes + " / 3");
            game.set("liveStars", Math.max(1, 3 - this.sneezes));
            game.popText(this.sneezes >= 3 ? "ACHOOO!!" : "a-a-ah…", [NOSE[0], NOSE[1] + 1.2, 1], { color: "#FF3DA6", size: 0.7 });
            game.shake(0.15 + this.sneezes * 0.08, 0.3); game.sound("hit", 0.6); game.vibrate(50);
            if (this.head) game.tween(this.head, { scale: 1.15 }, 0.1, { then: () => game.tween(this.head, { scale: 1 }, 0.3, { ease: "elastic" }) });
            if (this.sneezes >= 3) lose(game, "Puff woke up!");
            continue;
          }
        }
        b.a.setPosition(b.x, b.y, 0.5);
        b.a.setRotation(0, 0, Math.sin(this.t * 10 + b.phase) * 10);
      }
      b.a.setPosition(b.x, b.y, 0.5);
    }
    this.bugs = this.bugs.filter((b) => !b.gone);
  },
  on: {
    pointerDown(me, game, p) {
      if (!p.world) return;
      this.last = { x: p.world[0], y: p.world[1], t: game.time };
      this.down = { x: p.world[0], y: p.world[1], t: game.time, moved: false };
    },
    pointerMove(me, game, p) {
      if (!p.world || !this.last || !playing(game)) return;
      const x = p.world[0], y = p.world[1];
      const dx = x - this.last.x, dy = y - this.last.y, len = Math.hypot(dx, dy);
      const v = len / Math.max(1 / 120, game.time - this.last.t);
      if (len > 0.05 && this.down) this.down.moved = true;
      if (len > 0.02 && v > 5) {
        for (const b of this.bugs) {
          if (b.flicked || b.gone) continue;
          // Distance from the bug to the finger's last stroke.
          const t = Math.max(0, Math.min(1, ((b.x - this.last.x) * dx + (b.y - this.last.y) * dy) / (len * len)));
          const d = Math.hypot(this.last.x + dx * t - b.x, this.last.y + dy * t - b.y);
          if (d < 0.65) flick(this, game, b, dx / len, dy / len, v);
        }
      }
      this.last = { x, y, t: game.time };
    },
    pointerUp(me, game, p) {
      // A tap (no stroke) knocks the nearest bug back a little.
      if (this.down && !this.down.moved && playing(game)) {
        for (const b of this.bugs) {
          if (b.flicked || b.gone) continue;
          const d = Math.hypot(b.x - this.down.x, b.y - this.down.y);
          if (d < 0.7) { const ax = b.x - NOSE[0], ay = b.y - NOSE[1], l = Math.hypot(ax, ay) || 1; b.vx = ax / l * 4; b.vy = ay / l * 4; b.stun = 0.5; game.sound("pop", 0.4); game.popText("Flick it!", [b.x, b.y + 0.5, 1], { color: "#29E7FF", size: 0.4 }); break; }
        }
      }
      this.last = null; this.down = null;
    },
  },
});
`;

function buildCat(art: Art): SceneObject[] {
  const fur = '#B9A6FF', dark = '#7B63D9';
  const [nx, ny] = CAT_NOSE;
  return [
    quad('Rug', [0, -4.4, -1], 8.5, 3.6, '#2B1A5A', { ignoreTaps: true }),
    quad('Rug stripe', [0, -3.4, -0.98], 8.5, 0.12, C.pink, { ignoreTaps: true }),
    quad('Rug stripe 2', [0, -5.4, -0.98], 8.5, 0.12, C.cyan, { ignoreTaps: true }),
    ...parcel('Pillow parcel', [-1.2, -3.55, -0.4], 1.6, { ignoreTaps: true }),
    oval('Cat tail', [2.9, -3.1, -0.2], 0.5, 1.8, dark, { rot: -35, ignoreTaps: true }),
    oval('Cat body', [0.9, -3.3, -0.1], 4.2, 2.0, fur, { ignoreTaps: true }),
    oval('Cat belly', [0.7, -3.7, -0.08], 2.8, 0.9, '#D9CEFF', { ignoreTaps: true }),
    quad('Cat stripe 1', [1.4, -2.55, -0.07], 0.18, 0.55, dark, { ignoreTaps: true }),
    quad('Cat stripe 2', [2.0, -2.65, -0.07], 0.18, 0.5, dark, { ignoreTaps: true }),
    oval('Cat paw', [-0.4, -4.15, 0.0], 0.9, 0.45, '#D9CEFF', { ignoreTaps: true }),
    ...catHead(nx, ny, fur, dark),
    words('Snore', 'z Z', [nx - 0.4, ny + 1.6, 0.6], 0.5, '#BFF8FF', { ignoreTaps: true }),
    animated('Bug', art, [['fly', 'bee-fly']], [9, 0, 0.5], 0.85, { hidden: true, tags: ['bug'], about: 'Template: a buzz-bug that crawls towards the nose.' }),
    group('Game', [0, 0, 0], { about: 'Runs Cat Nap: bugs crawl in, strokes flick them away.' }),
  ];
}

function catHead(nx: number, ny: number, fur: string, dark: string): SceneObject[] {
  const head = group('Cat head', [nx, ny + 0.25, 0.05], { ignoreTaps: true, about: 'The sleeping cat\'s head; it bounces when she nearly sneezes.' });
  return [
    head,
    quad('Cat ear L', [-0.6, 0.75, -0.01], 0.6, 0.6, dark, { rot: 45, parent: head.id }),
    quad('Cat ear R', [0.6, 0.75, -0.01], 0.6, 0.6, dark, { rot: 45, parent: head.id }),
    oval('Cat face', [0, 0, 0], 2.1, 1.75, fur, { parent: head.id }),
    quad('Cat eye L', [-0.42, 0.12, 0.02], 0.42, 0.08, '#2B1A5A', { rot: -8, parent: head.id }),
    quad('Cat eye R', [0.42, 0.12, 0.02], 0.42, 0.08, '#2B1A5A', { rot: 8, parent: head.id }),
    oval('Cat cheek L', [-0.6, -0.25, 0.015], 0.35, 0.2, '#FF8FD0', { parent: head.id }),
    oval('Cat cheek R', [0.6, -0.25, 0.015], 0.35, 0.2, '#FF8FD0', { parent: head.id }),
    quad('Cat nose', [0, -0.25, 0.03], 0.2, 0.2, C.pink, { rot: 45, parent: head.id }),
    quad('Cat whisker L', [-0.85, -0.38, 0.02], 0.6, 0.04, '#FFFFFF', { rot: 8, parent: head.id }),
    quad('Cat whisker R', [0.85, -0.38, 0.02], 0.6, 0.04, '#FFFFFF', { rot: -8, parent: head.id }),
  ];
}

export const CH2: ChapterDef = {
  n: 2, name: 'Cat Nap', clock: '11:49 PM', intro: 'FLICK THEM OFF!', time: 20, survive: true,
  card: 'Key found! But Puff, Grandma\'s cat, has fallen asleep on the parcel. Buzz-bugs are crawling in. Keep her dreaming!',
  gesture: 'flick', scriptName: 'Cat Nap', source: CAT_SOURCE, bg: 'space',
  steps: [
    'Buzz-bugs crawl in from the edges towards the sleeping cat\'s nose, faster and more often as time goes on.',
    'A fast stroke across a bug flicks it off the screen. A tap only knocks it back.',
    'Each bug that reaches the nose is a sneeze; three sneezes wake her. Last the clock: no sneeze = 3 stars.',
  ],
  build: buildCat,
};

// ====================================================================================
// 3 · Candle Rush: puff candles out with fast upward swipes.
// ====================================================================================

export const CANDLE_X = [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4];
export const FLAME_Y = -1.35;

const CANDLE_SOURCE = `// Candle Rush: seven candles on the rooftop bakery's cake. Swipe up fast from below a flame to
// puff it out (a slow swipe is not enough breath). Two trick candles relight; all out at once wins.
const XS = ${JSON.stringify(CANDLE_X)};
const FY = ${FLAME_Y};

function setFlame(c, game, on) {
  c.lit = on;
  const a = c.flame;
  if (!a) return;
  if (on) { a.show(); a.setScale(0.1); game.tween(a, { scale: 1 }, 0.25, { ease: "back" }); }
  else game.tween(a, { scale: [0.05, 0.05, 1] }, 0.15, { ease: "in", then: () => { if (!c.lit) a.hide(); } });
}

behaviour("Candle Rush", {
  settings: { minSpeed: 7, relights: 2 },
  start(me, game) {
    this.t = 0; this.last = null; this.lastPuff = -1;
    this.candles = XS.map((x, i) => ({ i, x, lit: true, trick: i === 1 || i === 5, relit: 0, relightAt: 0,
      flame: game.find("Flame " + (i + 1)), core: game.find("Flame core " + (i + 1)) }));
    game.set("goal", "Lit: 7");
  },
  update(me, game, dt) {
    this.t += dt;
    let lit = 0, pending = 0;
    for (const c of this.candles) {
      if (!c.lit && c.relightAt) pending++;
      if (c.lit) {
        lit++;
        const f = 1 + Math.sin(this.t * 17 + c.i * 2) * 0.08 + Math.sin(this.t * 31 + c.i) * 0.05;
        if (c.flame) c.flame.setScale(1 + (f - 1) * 0.4, f, 1);
      } else if (c.relightAt && this.t >= c.relightAt && playing(game)) {
        c.relightAt = 0; c.relit++;
        setFlame(c, game, true);
        game.burst([c.x, FY, 0.6], { color: "#FFC23D", color2: "#FF3DA6", count: 16, speed: 2.5, shape: "star", life: 0.5 });
        game.popText("Trick candle!", [c.x, FY + 1, 1], { color: "#FFC23D", size: 0.45 });
        game.sound("jump", 0.5);
      }
    }
    game.set("goal", "Lit: " + lit);
    if (lit === 0 && pending === 0 && playing(game)) {
      game.popText("ALL OUT!", [0, 1.2, 1], { color: "#8CFF5A", size: 0.9 });
      win(game, timeStars(game));
    }
  },
  on: {
    pointerDown(me, game, p) { if (p.world) this.last = { x: p.world[0], y: p.world[1], t: game.time }; },
    pointerUp() { this.last = null; },
    pointerMove(me, game, p) {
      if (!p.world || !this.last) return;
      const x = p.world[0], y = p.world[1];
      const dt = Math.max(1 / 120, game.time - this.last.t);
      const vy = (y - this.last.y) / dt;
      const from = this.last;
      this.last = { x, y, t: game.time };
      if (!playing(game) || vy < this.minSpeed) return;
      // A puff: a little cloud of breath rushes up from the finger.
      if (game.time - this.lastPuff > 0.08) {
        this.lastPuff = game.time;
        game.burst([x, y + 0.4, 0.7], { color: "#BFF8FF", color2: "#FFFFFF", count: 8, speed: 2.5, size: 0.14, life: 0.45, gravity: -3 });
        game.sound("whoosh", 0.35);
      }
      // It reaches flames just above the stroke.
      if (from.y > FY + 0.6 || y < FY - 2.6) return;
      for (const c of this.candles) {
        if (!c.lit) continue;
        const mx = (from.x + x) / 2;
        if (Math.abs(c.x - mx) > 0.6) continue;
        setFlame(c, game, false);
        game.burst([c.x, FY + 0.3, 0.6], { color: "#9A93B8", color2: "#DDD8F0", count: 12, speed: 1.4, size: 0.16, life: 0.9, gravity: -2 });
        game.add("score", 10);
        game.sound("pop", 0.6); game.vibrate(10);
        if (c.trick && c.relit < this.relights) c.relightAt = this.t + 1.2 + c.relit * 0.4;
      }
    },
  },
});
`;

function buildCandles(): SceneObject[] {
  const o: SceneObject[] = [
    words('Bakery sign', 'ROOFTOP BAKERY', [0, 4.9, -1], 0.55, C.amber, { ignoreTaps: true }),
    quad('Plate', [0, -5.55, -0.3], 7.4, 0.25, '#E8E2FF', { ignoreTaps: true }),
    quad('Cake bottom', [0, -4.65, -0.25], 6.6, 1.6, C.pink, { ignoreTaps: true }),
    quad('Cake middle stripe', [0, -4.5, -0.24], 6.6, 0.18, C.cream, { ignoreTaps: true }),
    quad('Cake top', [0, -3.3, -0.22], 5.9, 1.2, C.cream, { ignoreTaps: true }),
    words('Cake text', 'HAPPY 90', [0, -3.35, -0.2], 0.42, C.pink, { ignoreTaps: true }),
  ];
  for (let i = 0; i < 9; i++) o.push(oval(`Icing drip ${i + 1}`, [-2.8 + i * 0.7, -3.95, -0.21], 0.38, 0.5 + (i % 3) * 0.12, C.cream, { ignoreTaps: true, batch: true }));
  CANDLE_X.forEach((x, i) => {
    const trick = i === 1 || i === 5;
    o.push(quad(`Candle ${i + 1}`, [x, -2.2, -0.15], 0.24, 1.05, trick ? C.lime : [C.cyan, C.amber, C.purple][i % 3], { ignoreTaps: true }));
    for (let s = 0; s < 3; s++) o.push(quad(`Candle ${i + 1} stripe ${s + 1}`, [x, -2.55 + s * 0.32, -0.14], 0.24, 0.07, trick ? C.pink : '#FFFFFF', { rot: 20, ignoreTaps: true, batch: true }));
    o.push(quad(`Wick ${i + 1}`, [x, -1.62, -0.14], 0.04, 0.14, '#3A2A2A', { ignoreTaps: true }));
    const fl = group(`Flame ${i + 1}`, [x, FLAME_Y, -0.1], { ignoreTaps: true, about: 'A candle flame; Candle Rush flickers it and puffs it out.' });
    o.push(fl,
      disc(`Flame glow ${i + 1}`, [0, 0.02, -0.05], 0.4, C.orange, { parent: fl.id, opacity: 0.28 }),
      oval(`Flame outer ${i + 1}`, [0, 0, 0], 0.34, 0.62, C.orange, { parent: fl.id }),
      oval(`Flame core ${i + 1}`, [0, -0.08, 0.01], 0.16, 0.32, '#FFF2A8', { parent: fl.id }));
  });
  o.push(words('Puff hint', 'SWIPE UP FAST UNDER A FLAME', [0, -6.6, 0.2], 0.3, '#BFF8FF', { ignoreTaps: true }));
  o.push(group('Game', [0, 0, 0], { about: 'Runs Candle Rush: fast upward strokes puff out the flames above them.' }));
  return o;
}

export const CH3: ChapterDef = {
  n: 3, name: 'Candle Rush', clock: '11:50 PM', intro: 'PUFF THEM OUT!', time: 16, survive: false,
  card: 'Puff purrs on. Next stop, the rooftop bakery, where the birthday cake waits. The baker lit the candles far too early. Blow them out before the wax drips!',
  gesture: 'swipe up', scriptName: 'Candle Rush', source: CANDLE_SOURCE, bg: 'space',
  steps: [
    'Seven candles flicker on the cake.',
    'Swipe up fast from below a flame to puff it out; a slow stroke has no breath in it.',
    'Two trick candles light again (twice). All flames out at once wins; quicker = more stars.',
  ],
  build: buildCandles,
};

// ====================================================================================
// 4 · Glow Street: steer a scooter by spinning an on-screen wheel.
// ====================================================================================

export const WHEEL = { x: 0, y: -5.7, r: 1.4 };
export const LANES = [-1.6, 0, 1.6];
export const SCOOTER_Y = -2.6;

const SCOOTER_SOURCE = `// Glow Street: the scooter rides up a busy street. Grab the wheel at the bottom and turn it like
// a real one: turned right, the scooter drifts right (further = faster); let go and it springs
// back to straight. Dodge cones, bins and cars, grab coins. Three crashes and you are out.
const WHEEL = ${JSON.stringify(WHEEL)};
const LANES = ${JSON.stringify(LANES)};
const SY = ${SCOOTER_Y};
const KINDS = ["Cone", "Bin", "Car"];

function spawnRow(st, game) {
  const gap = game.random(0, 3) | 0;
  const row = { y: 9, gap, items: [] };
  for (let l = 0; l < 3; l++) {
    if (l === gap) {
      const coin = game.spawn("Coin", [LANES[l], 9, 0.3]);
      if (coin) row.items.push({ a: coin, x: LANES[l], kind: "coin", hit: false });
      continue;
    }
    if (st.rows.length < 2 && l !== (gap + 1) % 3) continue;   // the first rows are kinder
    const kind = game.pick(KINDS);
    const a = game.spawn(kind, [LANES[l], 9, 0.3]);
    if (a) row.items.push({ a, x: LANES[l] + game.random(-0.15, 0.15), kind, hit: false });
  }
  st.rows.push(row);
}

behaviour("Glow Street", {
  settings: { speed: 8, steer: 7 },
  start(me, game) {
    this.w = 0; this.grab = null; this.x = 0; this.t = 0; this.crashes = 0; this.safe = 0; this.rows = []; this.next = 0.2; this.coins = 0;
    this.scooter = game.find("Scooter");
    this.wheel = game.find("Wheel");
    this.dashes = game.byTag("dash");
    game.set("goal", "Crashes 0 / 3");
  },
  update(me, game, dt) {
    this.t += dt;
    const run = playing(game);
    const sp = run ? this.speed : this.speed * 0.3;
    // Road markings stream past.
    for (const d of this.dashes) { let y = d.y - sp * dt; if (y < -4.4) y += 14; d.setPosition(d.x, y, d.z); }
    // The wheel springs back to straight when nobody holds it.
    if (!this.grab) this.w -= Math.sign(this.w) * Math.min(Math.abs(this.w), 240 * dt);
    if (this.wheel) this.wheel.setRotation(0, 0, -this.w);
    if (run) this.x = clamp(this.x + (this.w / 180) * this.steer * dt, -2.15, 2.15);
    this.safe = Math.max(0, this.safe - dt);
    if (this.scooter) {
      this.scooter.setPosition(this.x, SY, 0.4);
      this.scooter.setRotation(0, 0, -this.w / 7);
      if (this.safe > 0 && Math.floor(this.t * 12) % 2) this.scooter.hide(); else this.scooter.show();
    }
    if (!run) return;
    this.next -= dt;
    if (this.next <= 0) { spawnRow(this, game); this.next = Math.max(0.75, 1.25 - this.t * 0.02); }
    for (const row of this.rows) {
      row.y -= sp * dt;
      for (const it of row.items) {
        if (it.hit) continue;
        it.a.setPosition(it.x, row.y, 0.3);
        const dx = Math.abs(it.x - this.x), dy = Math.abs(row.y - SY);
        if (it.kind === "coin") {
          if (dx < 0.7 && dy < 0.7) {
            it.hit = true; it.a.destroy(); this.coins++;
            game.add("score", 15); game.sound("coin", 0.5); game.popText("+15", [it.x, SY + 0.8, 1], { color: "#FFC23D", size: 0.45 });
          }
          continue;
        }
        const hy = it.kind === "Car" ? 1.25 : 0.75;
        if (this.safe <= 0 && dx < 0.72 && dy < hy) {
          it.hit = true;
          this.crashes++; this.safe = 1.1;
          game.set("goal", "Crashes " + this.crashes + " / 3");
          game.set("liveStars", Math.max(1, 3 - this.crashes));
          game.tween(it.a, { position: [it.x + (it.x > this.x ? 3 : -3), row.y + 2, 0.3], rotation: [0, 0, 540] }, 0.6, { ease: "out", then: () => it.a.destroy() });
          game.burst([this.x, SY + 0.5, 0.8], { color: "#FF4057", color2: "#FFC23D", count: 30, speed: 5, shape: "square" });
          game.flash("#FF4057", 0.18); game.shake(0.3, 0.35); game.sound("smash", 0.8); game.vibrate(90);
          game.popText(this.crashes >= 3 ? "WRECKED" : "BONK!", [this.x, SY + 1.3, 1], { color: "#FF4057", size: 0.6 });
          if (this.crashes >= 3) lose(game, "Wrecked the scooter!");
        }
      }
      if (row.y < -5) for (const it of row.items) if (!it.hit) { it.hit = true; it.a.destroy(); }
    }
    this.rows = this.rows.filter((r) => r.y >= -5);
  },
  on: {
    pointerDown(me, game, p) {
      if (!p.world) return;
      const dx = p.world[0] - WHEEL.x, dy = p.world[1] - WHEEL.y;
      if (Math.hypot(dx, dy) < WHEEL.r + 0.9) { this.grab = { a: Math.atan2(dy, dx) }; game.sound("click", 0.3); }
    },
    pointerMove(me, game, p) {
      if (!p.world || !this.grab) return;
      const a = Math.atan2(p.world[1] - WHEEL.y, p.world[0] - WHEEL.x);
      let d = a - this.grab.a;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      this.grab.a = a;
      // Clockwise (a falling angle) turns right.
      this.w = clamp(this.w - d * 180 / Math.PI, -180, 180);
    },
    pointerUp() { this.grab = null; },
  },
});
`;

function buildScooter(art: Art): SceneObject[] {
  const o: SceneObject[] = [
    quad('Road', [0, 2, -0.6], 5.4, 16, '#191236', { ignoreTaps: true }),
    quad('Kerb left', [-2.75, 2, -0.55], 0.12, 16, C.pink, { ignoreTaps: true }),
    quad('Kerb right', [2.75, 2, -0.55], 0.12, 16, C.pink, { ignoreTaps: true }),
    quad('Pavement left', [-3.6, 2, -0.62], 1.6, 16, '#2A1B5E', { ignoreTaps: true }),
    quad('Pavement right', [3.6, 2, -0.62], 1.6, 16, '#2A1B5E', { ignoreTaps: true }),
  ];
  for (let lane = 0; lane < 2; lane++) for (let i = 0; i < 7; i++) {
    o.push(quad(`Dash ${lane + 1}.${i + 1}`, [lane ? 0.8 : -0.8, -4.2 + i * 2, -0.5], 0.1, 0.9, '#5B4FA0', { tags: ['dash'], ignoreTaps: true, batch: true }));
  }
  for (let i = 0; i < 8; i++) {
    o.push(disc(`Street lamp L${i + 1}`, [-3.2, -4 + i * 2, -0.5], 0.13, i % 2 ? C.cyan : C.amber, { ignoreTaps: true, batch: true }));
    o.push(disc(`Street lamp R${i + 1}`, [3.2, -3 + i * 2, -0.5], 0.13, i % 2 ? C.amber : C.cyan, { ignoreTaps: true, batch: true }));
  }
  // The scooter from above: Kiko's red cap over a glowing deck.
  const sc = group('Scooter', [0, SCOOTER_Y, 0.4], { about: 'The scooter seen from above. Glow Street moves and tilts it.' });
  o.push(sc,
    disc('Headlight', [0, 0.74, 0.01], 0.09, '#FFF2A8', { parent: sc.id }),
    oval('Scooter deck', [0, 0, 0], 0.6, 1.4, C.amber, { parent: sc.id }),
    quad('Scooter bar', [0, 0.55, 0.02], 1.0, 0.12, '#FFFFFF', { parent: sc.id }),
    disc('Kiko shoulders', [0, -0.05, 0.03], 0.36, '#4A8A3A', { parent: sc.id }),
    disc('Kiko cap', [0, 0.02, 0.05], 0.27, '#E03A3A', { parent: sc.id }),
    disc('Kiko cap button', [0, 0.02, 0.06], 0.07, C.amber, { parent: sc.id }),
    quad('Kiko scarf', [0.12, -0.38, 0.04], 0.16, 0.5, C.blue, { parent: sc.id, rot: 12 }),
  );
  // Obstacle templates.
  const cone = group('Cone', [9, 0, 0.3], { hidden: true, tags: ['obstacle'], about: 'Template: a traffic cone.' });
  o.push(cone,
    quad('Cone base', [0, -0.25, 0], 0.8, 0.18, '#FF6A1A', { parent: cone.id }),
    quad('Cone body', [0, 0.05, 0.01], 0.5, 0.5, C.orange, { parent: cone.id, rot: 45 }),
    quad('Cone stripe', [0, 0.02, 0.02], 0.36, 0.1, '#FFFFFF', { parent: cone.id }));
  const bin = group('Bin', [9, 2, 0.3], { hidden: true, tags: ['obstacle'], about: 'Template: a glowing recycling bin.' });
  o.push(bin,
    quad('Bin body', [0, 0, 0], 0.8, 0.9, C.teal, { parent: bin.id }),
    quad('Bin lid', [0, 0.48, 0.01], 0.9, 0.14, '#7FFFE8', { parent: bin.id }));
  const car = group('Car', [9, 4, 0.3], { hidden: true, tags: ['obstacle'], about: 'Template: a parked car seen from above.' });
  o.push(car,
    quad('Car body', [0, 0, 0], 1.1, 2.2, C.purple, { parent: car.id }),
    quad('Car windscreen', [0, -0.45, 0.01], 0.9, 0.45, '#BFF8FF', { parent: car.id }),
    quad('Car roof', [0, 0.2, 0.01], 0.85, 0.7, '#8A2FD6', { parent: car.id }),
    quad('Car light L', [-0.35, -1.05, 0.02], 0.2, 0.1, C.amber, { parent: car.id }),
    quad('Car light R', [0.35, -1.05, 0.02], 0.2, 0.1, C.amber, { parent: car.id }));
  o.push(animated('Coin', art, [['spin', 'coin-spin']], [9, 6, 0.3], 0.6, { hidden: true, tags: ['coin'], about: 'Template: a spinning coin in the free lane.' }));
  // The steering wheel.
  o.push(quad('Dash panel', [0, -5.8, 0.6], 8.5, 3.6, '#120B2C', { ignoreTaps: true }), quad('Dash panel edge', [0, -4.03, 0.61], 8.5, 0.06, C.cyan, { ignoreTaps: true }));
  const wheel = group('Wheel', [WHEEL.x, WHEEL.y, 0.7], { about: 'The steering wheel. Drag around it to turn; Glow Street spins it.' });
  o.push(wheel,
    disc('Wheel rim', [0, 0, 0], WHEEL.r, C.pink, { parent: wheel.id }),
    disc('Wheel inner', [0, 0, 0.01], WHEEL.r - 0.24, '#1D1250', { parent: wheel.id }),
    quad('Wheel spoke 1', [0, 0, 0.02], WHEEL.r * 2 - 0.3, 0.2, C.pink, { parent: wheel.id }),
    quad('Wheel spoke 2', [0, -0.55, 0.02], 0.2, 1.1, C.pink, { parent: wheel.id }),
    disc('Wheel hub', [0, 0, 0.03], 0.36, C.cyan, { parent: wheel.id }),
    quad('Wheel top mark', [0, WHEEL.r - 0.12, 0.03], 0.22, 0.24, C.amber, { parent: wheel.id }));
  o.push(words('Wheel hint L', '↺', [-2.6, -5.7, 0.7], 0.7, '#BFF8FF', { ignoreTaps: true }), words('Wheel hint R', '↻', [2.6, -5.7, 0.7], 0.7, '#BFF8FF', { ignoreTaps: true }));
  o.push(group('Game', [0, 0, 0], { about: 'Runs Glow Street: the wheel, the scooter, the traffic.' }));
  return o;
}

export const CH4: ChapterDef = {
  n: 4, name: 'Glow Street', clock: '11:51 PM', intro: 'SPIN THE WHEEL!', time: 22, survive: true,
  card: 'Candles out, cake boxed, parcel strapped on. Kiko kicks the scooter into gear: Glow Street is jammed with cones, bins and parked cars!',
  gesture: 'spin a wheel', scriptName: 'Glow Street', source: SCOOTER_SOURCE, bg: 'none',
  steps: [
    'The street streams down past the scooter; rows of cones, bins and cars leave one lane free (with a coin in it).',
    'Drag around the wheel at the bottom to turn it: the more it is turned, the faster the scooter slides that way. Let go and it springs back.',
    'Crashing blinks the scooter for a moment; three crashes end the ride. Last the clock: no crash = 3 stars.',
  ],
  build: buildScooter,
};

// ====================================================================================
// 5 · Wobble Wire: hold left or right to keep balance while walking a wire.
// ====================================================================================

export const WIRE_Y = 1.6;

const WIRE_SOURCE = `// Wobble Wire: Kiko walks a wire between two rooftops by herself. She tips over more and more
// unless you lean her back: hold the left half of the screen to lean left, the right half to lean
// right. Gusts of wind push her. Past 50 degrees she falls.
const WIRE_Y = ${WIRE_Y};

behaviour("Wobble Wire", {
  settings: { walk: 16, instability: 1.8, push: 140, fallAt: 50 },
  start(me, game) {
    this.th = game.chance(0.5) ? 3 : -3; this.om = 0; this.hold = 0; this.t = 0;
    this.gust = 0; this.gustLeft = 0; this.nextGust = 2.2; this.wobbles = 0; this.inWobble = false; this.fell = false;
    this.walker = game.find("Walker");
    this.padL = game.find("Hold pad left"); this.padR = game.find("Hold pad right");
    this.tilt = game.find("Tilt marker");
    game.set("goal", "Wobbles 0");
  },
  update(me, game, dt) {
    const run = playing(game) && !this.fell;
    if (run) this.t += dt;
    const k = Math.min(1, this.t / this.walk);
    const x = -2.7 + 5.4 * k;
    if (run) {
      this.nextGust -= dt;
      if (this.nextGust <= 0) {
        this.gust = (game.chance(0.5) ? 1 : -1) * game.random(35, 50 + k * 25);
        this.gustLeft = 0.9; this.nextGust = game.random(1.5, 2.7);
        game.popText(this.gust > 0 ? "GUST →" : "← GUST", [0, 3.2, 1], { color: "#BFF8FF", size: 0.6 });
        game.sound("whoosh", 0.6);
        for (let i = 0; i < 4; i++) game.burst([this.gust > 0 ? -3.5 : 3.5, game.random(-1, 3), 0.5], { color: "#BFF8FF", color2: "#FFFFFF", count: 6, speed: 6, size: 0.06, life: 0.6 });
      }
      let g = 0;
      if (this.gustLeft > 0) { this.gustLeft -= dt; g = this.gust; }
      const acc = this.instability * this.th + g + this.hold * this.push - 1.6 * this.om;
      this.om += acc * dt;
      this.th += this.om * dt;
      if (Math.abs(this.th) > 30 && !this.inWobble) {
        this.inWobble = true; this.wobbles++;
        game.set("goal", "Wobbles " + this.wobbles);
        game.set("liveStars", this.wobbles === 0 ? 3 : this.wobbles <= 2 ? 2 : 1);
        game.popText("Whoa!", [x, WIRE_Y + 2.6, 1], { color: "#FFC23D", size: 0.55 }); game.vibrate(25); game.sound("click", 0.5);
      }
      if (Math.abs(this.th) < 18) this.inWobble = false;
      if (Math.abs(this.th) > this.fallAt) {
        this.fell = true;
        const side = Math.sign(this.th);
        if (this.walker) game.tween(this.walker, { position: [x + side * 1.5, -8.5, 0.5], rotation: [0, 0, -side * 160] }, 1.0, { ease: "in" });
        game.wait(0.8, () => { game.burst([x + side * 1.5, -5.2, 0.6], { color: "#29E7FF", color2: "#FFFFFF", count: 40, speed: 6 }); game.sound("smash", 0.6); });
        game.shake(0.25, 0.4);
        lose(game, "Splash! Into the canal.");
      }
      if (k >= 1) { game.popText("MADE IT!", [x, WIRE_Y + 2.8, 1], { color: "#8CFF5A", size: 0.8 }); win(game, Number(game.get("liveStars")) || 3); }
    }
    if (this.walker && !this.fell) {
      this.walker.setPosition(x, WIRE_Y + Math.abs(Math.sin(this.t * 5)) * 0.03, 0.5);
      this.walker.setRotation(0, 0, -this.th);
    }
    if (this.tilt) this.tilt.setPosition(clamp(this.th / this.fallAt, -1, 1) * 2.2, -6.15, 0.82);
    if (this.padL) this.padL.setOpacity(this.hold < 0 ? 0.9 : 0.35);
    if (this.padR) this.padR.setOpacity(this.hold > 0 ? 0.9 : 0.35);
  },
  on: {
    pointerDown(me, game, p) { if (p.world) this.hold = p.world[0] < 0 ? -1 : 1; },
    pointerMove(me, game, p) { if (p.world) this.hold = p.world[0] < 0 ? -1 : 1; },
    pointerUp() { this.hold = 0; },
  },
});
`;

function buildWire(art: Art): SceneObject[] {
  const o: SceneObject[] = [
    quad('Canal', [0, -6.2, -2], 9, 3.6, '#0A2C4A', { ignoreTaps: true }),
    quad('Canal shine', [0, -4.5, -1.95], 9, 0.06, C.cyan, { ignoreTaps: true }),
    ...skyline('Far', -4.6, -3, 11, { tall: 4, tint: '#140C38', windows: 0.25 }),
    quad('Roof left', [-4.2, WIRE_Y - 4.5, -0.5], 3.2, 9, '#24185A', { ignoreTaps: true }),
    quad('Roof left edge', [-4.2, WIRE_Y - 0.02, -0.45], 3.2, 0.08, C.pink, { ignoreTaps: true }),
    quad('Roof right', [4.2, WIRE_Y - 4.5, -0.5], 3.2, 9, '#24185A', { ignoreTaps: true }),
    quad('Roof right edge', [4.2, WIRE_Y - 0.02, -0.45], 3.2, 0.08, C.pink, { ignoreTaps: true }),
    quad('Wire', [0, WIRE_Y - 0.02, -0.2], 6, 0.05, C.cyan, { ignoreTaps: true }),
    words('Wire sign', 'GRANDMA\'S STREET →', [2.4, WIRE_Y + 2.6, -0.4], 0.28, C.amber, { ignoreTaps: true }),
  ];
  const walker = group('Walker', [-2.7, WIRE_Y, 0.5], { about: 'Kiko on the wire, pivoting at her feet. Wobble Wire tilts it.' });
  o.push(walker,
    kiko('Kiko', art, [0, 0.72, 0], 1.45, { parent: walker.id }, 'idle'),
    quad('Pole', [0, 0.95, 0.05], 3.0, 0.07, C.amber, { parent: walker.id }),
    disc('Pole end L', [-1.5, 0.95, 0.06], 0.13, C.pink, { parent: walker.id }),
    disc('Pole end R', [1.5, 0.95, 0.06], 0.13, C.pink, { parent: walker.id }),
  );
  // Hold pads and the tilt gauge at the bottom.
  o.push(
    quad('Hold pad left', [-1.85, -6.9, 0.8], 3.5, 1.3, C.violet, { ignoreTaps: true }),
    quad('Hold pad right', [1.85, -6.9, 0.8], 3.5, 1.3, C.violet, { ignoreTaps: true }),
    words('Hold left', '◀ HOLD', [-1.85, -6.9, 0.85], 0.45, C.white, { ignoreTaps: true }),
    words('Hold right', 'HOLD ▶', [1.85, -6.9, 0.85], 0.45, C.white, { ignoreTaps: true }),
    quad('Tilt gauge', [0, -6.15, 0.8], 4.8, 0.16, '#3B2E7A', { ignoreTaps: true }),
    quad('Tilt danger L', [-2.25, -6.15, 0.81], 0.5, 0.16, C.red, { ignoreTaps: true }),
    quad('Tilt danger R', [2.25, -6.15, 0.81], 0.5, 0.16, C.red, { ignoreTaps: true }),
    quad('Tilt marker', [0, -6.15, 0.82], 0.14, 0.42, C.white, { ignoreTaps: true }),
    group('Game', [0, 0, 0], { about: 'Runs Wobble Wire: the walk, the lean, the gusts.' }),
  );
  return o;
}

export const CH5: ChapterDef = {
  n: 5, name: 'Wobble Wire', clock: '11:52 PM', intro: 'HOLD TO BALANCE!', time: 22, survive: false,
  card: 'The canal bridge is up! The only way across is the old festival wire between two rooftops. Deep breath, Kiko.',
  gesture: 'hold left / right', scriptName: 'Wobble Wire', source: WIRE_SOURCE, bg: 'space',
  steps: [
    'Kiko walks the wire by herself; it takes 16 seconds to cross.',
    'She tips over more and more unless you lean her back: hold the left half of the screen to lean left, the right half to lean right. Gusts push her too.',
    'Past 50 degrees she falls into the canal. Crossing with no big wobble (past 30 degrees) = 3 stars.',
  ],
  build: buildWire,
};

// ====================================================================================
// 6 · Canal Sail: swipe wind into the sail to steer round the buoys to the dock.
// ====================================================================================

export const SAIL = {
  start: [0, -6.4] as [number, number],
  gates: [{ x: -1.4, y: -3.2, w: 1.9 }, { x: 1.4, y: 0.4, w: 1.8 }, { x: -1.1, y: 3.4, w: 1.8 }],
  rocks: [[1.8, -3.9, 0.5], [-2.0, 0.7, 0.55], [2.0, 3.1, 0.5], [-2.3, -5.6, 0.45]] as Array<[number, number, number]>,
  dock: { x: 1.4, y: 5.6, w: 1.8 },
};

const SAIL_SOURCE = `// Canal Sail: a toy sailboat on the canal. Every swipe is a gust of wind blowing the way you
// swipe (longer and faster = stronger). Sail between each pair of buoys in order, then to the dock.
// The water slows the boat; rocks, buoys and banks bounce it.
const S = ${JSON.stringify(SAIL)};

behaviour("Canal Sail", {
  settings: { drag: 0.55, maxSpeed: 5, gustPower: 0.18 },
  start(me, game) {
    this.x = S.start[0]; this.y = S.start[1]; this.vx = 0; this.vy = 0; this.gate = 0; this.t = 0; this.down = null; this.angle = 0;
    this.boat = game.find("Boat"); this.sail = game.find("Sail"); this.arrow = game.find("Next arrow");
    game.set("goal", "Buoys 0 / " + S.gates.length);
  },
  update(me, game, dt) {
    this.t += dt;
    const k = Math.exp(-this.drag * dt);
    this.vx *= k; this.vy *= k;
    const py = this.y;
    this.x += this.vx * dt; this.y += this.vy * dt;
    // Banks.
    if (Math.abs(this.x) > 3.0) { this.x = Math.sign(this.x) * 3.0; this.vx = -this.vx * 0.5; game.sound("hit", 0.3); }
    if (this.y < -7.3) { this.y = -7.3; this.vy = Math.abs(this.vy) * 0.5; }
    if (this.y > 6.3) { this.y = 6.3; this.vy = -Math.abs(this.vy) * 0.5; }
    // Rocks and buoys bounce.
    const solids = S.rocks.map((r) => [r[0], r[1], r[2]]);
    for (const g of S.gates) { solids.push([g.x - g.w / 2, g.y, 0.22]); solids.push([g.x + g.w / 2, g.y, 0.22]); }
    for (const [cx, cy, r] of solids) {
      const dx = this.x - cx, dy = this.y - cy, d = Math.hypot(dx, dy), min = r + 0.32;
      if (d < min && d > 1e-4) {
        const nx = dx / d, ny = dy / d;
        this.x = cx + nx * min; this.y = cy + ny * min;
        const dot = this.vx * nx + this.vy * ny;
        if (dot < 0) { this.vx -= 1.6 * dot * nx; this.vy -= 1.6 * dot * ny; game.sound("hit", 0.35); game.vibrate(15); }
      }
    }
    // Gates: cross the line between the next pair of buoys, going up.
    if (playing(game) && this.gate < S.gates.length) {
      const g = S.gates[this.gate];
      if (py < g.y && this.y >= g.y) {
        if (Math.abs(this.x - g.x) < g.w / 2) {
          this.gate++;
          game.set("goal", "Buoys " + this.gate + " / " + S.gates.length);
          game.add("score", 20);
          for (const side of ["L", "R"]) { const b = game.find("Buoy " + this.gate + side); if (b) b.setColor("#8CFF5A"); }
          game.burst([g.x, g.y, 0.6], { color: "#8CFF5A", color2: "#FFFFFF", count: 26, speed: 3.5, shape: "star" });
          game.popText(this.gate < S.gates.length ? "Nice!" : "Now the dock!", [g.x, g.y + 0.8, 1], { color: "#8CFF5A", size: 0.55 });
          game.sound("coin", 0.7); game.vibrate(20);
        } else game.popText("Between the buoys!", [this.x, this.y + 0.8, 1], { color: "#FF3DA6", size: 0.4 });
      }
    }
    // The dock.
    const D = S.dock;
    if (playing(game) && this.y > D.y - 0.7 && Math.abs(this.x - D.x) < D.w / 2) {
      if (this.gate >= S.gates.length) { game.popText("DOCKED!", [D.x, D.y - 1.2, 1], { color: "#8CFF5A", size: 0.8 }); win(game, timeStars(game)); }
      else if (Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2)) game.popText("Buoys first!", [this.x, this.y - 0.9, 1], { color: "#FF3DA6", size: 0.4 });
    }
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > 0.3) { const want = Math.atan2(this.vx, this.vy) * 180 / Math.PI; let d = want - this.angle; while (d > 180) d -= 360; while (d < -180) d += 360; this.angle += d * Math.min(1, dt * 5); }
    if (this.boat) { this.boat.setPosition(this.x, this.y, 0.4); this.boat.setRotation(0, 0, -this.angle + Math.sin(this.t * 3) * 3); }
    if (this.arrow) {
      const tgt = this.gate < S.gates.length ? S.gates[this.gate] : D;
      this.arrow.setPosition(tgt.x, tgt.y + 0.75 + Math.sin(this.t * 5) * 0.15, 0.6);
    }
    if (sp > 1.5 && Math.floor(this.t * 8) !== Math.floor((this.t - dt) * 8)) game.burst([this.x - this.vx * 0.12, this.y - this.vy * 0.12, 0.3], { color: "#BFF8FF", color2: "#FFFFFF", count: 3, speed: 0.5, size: 0.08, life: 0.6 });
  },
  on: {
    pointerDown(me, game, p) { if (p.world) this.down = { x: p.world[0], y: p.world[1], t: game.time }; },
    pointerUp(me, game, p) {
      const d = this.down; this.down = null;
      if (!d || !p.world || !playing(game)) return;
      const dx = p.world[0] - d.x, dy = p.world[1] - d.y, len = Math.hypot(dx, dy);
      if (len < 0.4) return;
      const dt = Math.max(0.05, game.time - d.t);
      const power = clamp(len / dt * this.gustPower, 2.5, 6);
      this.vx += dx / len * power; this.vy += dy / len * power;
      const sp = Math.hypot(this.vx, this.vy);
      if (sp > this.maxSpeed) { this.vx *= this.maxSpeed / sp; this.vy *= this.maxSpeed / sp; }
      if (this.sail) { this.sail.setScale(1.5, 1, 1); game.tween(this.sail, { scale: 1 }, 0.4, { ease: "elastic" }); }
      for (let i = 0; i < 5; i++) game.burst([d.x + dx * i / 4, d.y + dy * i / 4, 0.8], { color: "#BFF8FF", color2: "#FFFFFF", count: 4, speed: 1.5, size: 0.08, life: 0.5 });
      game.sound("whoosh", 0.55); game.vibrate(10);
    },
  },
});
`;

function buildSail(): SceneObject[] {
  const rnd = seeded(66);
  const o: SceneObject[] = [
    quad('Water', [0, 0, -1], 7, 16, '#0E3A5C', { ignoreTaps: true }),
    quad('Bank left', [-4.2, 0, -0.9], 2.2, 16, '#1D1250', { ignoreTaps: true }),
    quad('Bank right', [4.2, 0, -0.9], 2.2, 16, '#1D1250', { ignoreTaps: true }),
    quad('Bank left edge', [-3.13, 0, -0.85], 0.08, 16, C.cyan, { ignoreTaps: true }),
    quad('Bank right edge', [3.13, 0, -0.85], 0.08, 16, C.cyan, { ignoreTaps: true }),
  ];
  for (let i = 0; i < 26; i++) o.push(quad(`Ripple ${i + 1}`, [-2.8 + rnd() * 5.6, -7.5 + rnd() * 15, -0.95], 0.3 + rnd() * 0.5, 0.04, '#2A6A93', { ignoreTaps: true, batch: true }));
  for (let i = 0; i < 8; i++) o.push(disc(`Lantern ${i + 1}`, [i % 2 ? 3.6 : -3.6, -6.5 + i * 1.8, -0.8], 0.14, [C.amber, C.pink, C.cyan][i % 3], { ignoreTaps: true, batch: true }));
  SAIL.rocks.forEach(([x, y, r], i) => {
    o.push(disc(`Rock ${i + 1}`, [x, y, -0.3], r, '#4A4370', { ignoreTaps: true }), disc(`Rock ${i + 1} top`, [x - r * 0.2, y + r * 0.2, -0.29], r * 0.55, '#6A6394', { ignoreTaps: true }));
  });
  SAIL.gates.forEach((g, i) => {
    for (const [side, dx] of [['L', -g.w / 2], ['R', g.w / 2]] as Array<[string, number]>) {
      o.push(disc(`Buoy ${i + 1}${side}`, [g.x + dx, g.y, -0.2], 0.22, C.red, { ignoreTaps: true }));
      o.push(disc(`Buoy ${i + 1}${side} band`, [g.x + dx, g.y, -0.19], 0.1, '#FFFFFF', { ignoreTaps: true }));
    }
    for (let k = 1; k < 6; k++) o.push(quad(`Gate ${i + 1} dot ${k}`, [g.x - g.w / 2 + (g.w * k) / 6, g.y, -0.5], 0.08, 0.08, '#5FA8D0', { ignoreTaps: true, batch: true }));
  });
  const D = SAIL.dock;
  o.push(
    quad('Dock', [D.x, D.y + 0.6, -0.3], D.w + 0.6, 1.0, '#7A4A2A', { ignoreTaps: true }),
    quad('Dock edge', [D.x, D.y + 0.08, -0.29], D.w + 0.6, 0.08, C.amber, { ignoreTaps: true }),
    words('Dock sign', 'DOCK', [D.x, D.y + 0.65, -0.25], 0.38, C.amber, { ignoreTaps: true }),
    quad('Next arrow', [0, 0, 0.6], 0.36, 0.36, C.amber, { rot: 45, ignoreTaps: true, about: 'Points at the next buoys (or the dock).' }),
  );
  const boat = group('Boat', [SAIL.start[0], SAIL.start[1], 0.4], { about: 'The toy sailboat (from above). Canal Sail moves and turns it.' });
  o.push(boat,
    oval('Hull', [0, 0, 0], 0.62, 1.1, C.amber, { parent: boat.id }),
    oval('Deck', [0, -0.05, 0.01], 0.4, 0.8, '#FFE3A0', { parent: boat.id }),
    quad('Sail', [0, 0.05, 0.03], 0.9, 0.18, '#FFFFFF', { parent: boat.id }),
    disc('Mast', [0, 0.05, 0.04], 0.07, C.pink, { parent: boat.id }),
    group('Game', [0, 0, 0], { about: 'Runs Canal Sail: swipes are gusts, the buoys and the dock.' }));
  return o;
}

export const CH6: ChapterDef = {
  n: 6, name: 'Canal Sail', clock: '11:53 PM', intro: 'SWIPE THE WIND!', time: 32, survive: false,
  card: 'Over the wire, onto the far bank… but the parcel slipped onto a toy sailboat drifting off! Blow it round the buoys to the dock.',
  gesture: 'swipe wind', scriptName: 'Canal Sail', source: SAIL_SOURCE, bg: 'none',
  steps: [
    'Each swipe is a gust that pushes the boat the way you swipe; longer, faster swipes push harder. The water slows it down.',
    'Sail between each pair of red buoys in order (they turn green), then reach the dock at the top.',
    'Rocks, buoys and banks bounce the boat. Quicker = more stars.',
  ],
  build: buildSail,
};
