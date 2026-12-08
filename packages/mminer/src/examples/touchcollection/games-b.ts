/**
 * Midnight Parcel, chapters 7-12: Groove Gate (tap arrows to the beat), Heart Maze (trace a path
 * through a heart-shaped maze), Neon Tunnel (fly through a tunnel of rings), Drone Storm (a vertical
 * shooter), Duck Parade (lead a line of ducklings over gaps) and Grumble Cloud (the finale boss,
 * fought with taps, upward puffs and flicks).
 */
import { C, animated, disc, group, kiko, oval, parcel, pic, quad, seeded, skyline, words, type ChapterDef, type Art } from './common';
import type { SceneObject } from '../../core/schema';

// ====================================================================================
// 7 · Groove Gate: tap the arrows as they reach the line, on the beat.
// ====================================================================================

export const GROOVE = { lanes: [-2.1, -0.7, 0.7, 2.1], hitY: -4.5, spawnY: 6.0, speed: 7, beat: 0.5, lead: 2 };

/** The chart: [beat, lane]. 34 beats at 120 bpm, getting busier. */
export function grooveChart(): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const a = [0, 3, 1, 2, 0, 3, 2, 1];
  for (let b = 0; b < 8; b++) out.push([b * 2, a[b]]);                                      // beats 0..14: one every two beats
  const c = [2, 1, 3, 0, 1, 2, 0, 3, 2, 0, 1, 3];
  for (let i = 0; i < 12; i++) out.push([16 + i, c[i]]);                                    // beats 16..27: every beat
  const d: Array<[number, number]> = [[28, 0], [28.5, 1], [29, 2], [29.5, 3], [30, 3], [30.5, 2], [31, 1], [31.5, 0], [32, 1], [32, 2], [33, 0], [33, 3]];
  out.push(...d);                                                                            // eighths and doubles to finish
  return out;
}

const GROOVE_SOURCE = `// Groove Gate: arrows fall down four lanes to the beat (120 bpm). Tap a lane as its arrow crosses
// the line: close = PERFECT, near = GOOD, missed = MISS. Score 55% or better to get past the door.
const G = ${JSON.stringify(GROOVE)};
const CHART = ${JSON.stringify(grooveChart())};
const NAMES = ["Note left", "Note down", "Note up", "Note right"];
const COLORS = ["#FF3DA6", "#29E7FF", "#8CFF5A", "#FFC23D"];

function judge(st, game, n, kind) {
  n.done = true;
  if (n.a) { if (kind === "MISS") { n.a.setColor("#4A3D80"); game.tween(n.a, { scale: 0.6 }, 0.2); game.wait(0.25, () => n.a.destroy()); } else { game.tween(n.a, { scale: 1.6 }, 0.12, { then: () => n.a.destroy() }); } }
  const x = G.lanes[n.lane];
  if (kind === "MISS") { st.combo = 0; st.miss++; game.popText("MISS", [x, G.hitY + 1.1, 1], { color: "#7A6FB0", size: 0.45 }); }
  else {
    if (kind === "PERFECT") st.perfect++; else st.good++;
    st.combo++;
    game.add("score", kind === "PERFECT" ? 20 + st.combo : 10);
    game.popText(kind, [x, G.hitY + 1.1, 1], { color: kind === "PERFECT" ? "#8CFF5A" : "#29E7FF", size: 0.45 });
    game.burst([x, G.hitY, 0.7], { color: COLORS[n.lane], color2: "#FFFFFF", count: kind === "PERFECT" ? 18 : 9, speed: 3, shape: "star", life: 0.4 });
    game.sound(kind === "PERFECT" ? "coin" : "pop", 0.5); game.vibrate(8);
    if (st.combo > 0 && st.combo % 8 === 0) { game.popText(st.combo + " COMBO!", [0, 0.5, 1], { color: "#FFC23D", size: 0.8 }); game.postPulse({ bloom: 0.8 }, 0.3); }
  }
  const judged = st.perfect + st.good + st.miss;
  st.acc = (st.perfect + st.good * 0.6) / Math.max(1, judged);
  game.set("goal", "Combo " + st.combo + " · " + Math.round(st.acc * 100) + "%");
}

behaviour("Groove Gate", {
  settings: { pass: 0.55 },
  start(me, game) {
    this.song = 0; this.beatNo = -1; this.perfect = 0; this.good = 0; this.miss = 0; this.combo = 0; this.acc = 1; this.ended = false;
    this.notes = CHART.map(([beat, lane]) => ({ beat, lane, at: G.lead + beat * G.beat, a: null, done: false }));
    this.pads = [0, 1, 2, 3].map((i) => game.find("Pad " + (i + 1)));
    this.speakers = game.byTag("speaker");
    this.dancer = game.find("Kiko");
    game.set("goal", "Combo 0 · 100%");
  },
  update(me, game, dt) {
    if (!playing(game) || this.ended) return;
    this.song += dt;
    const travel = (G.spawnY - G.hitY) / G.speed;
    // The beat: kick, pulse the speakers and the glow.
    const b = Math.floor(this.song / G.beat);
    if (b !== this.beatNo) {
      this.beatNo = b;
      game.sound(b % 2 ? "click" : "hit", b % 2 ? 0.25 : 0.4);
      for (const s of this.speakers) { s.setScale(1.25); game.tween(s, { scale: 1 }, 0.3, { ease: "out" }); }
      if (this.dancer) { this.dancer.setScale(1.08, 0.92, 1); game.tween(this.dancer, { scale: 1 }, 0.25, { ease: "back" }); }
      if (b % 2 === 0) game.postPulse({ bloom: 0.35 }, 0.25);
    }
    let left = 0;
    for (const n of this.notes) {
      if (n.done) continue;
      left++;
      const y = G.hitY + (n.at - this.song) * G.speed;
      if (!n.a && this.song >= n.at - travel) n.a = game.spawn(NAMES[n.lane], [G.lanes[n.lane], y, 0.4]);
      if (n.a) n.a.setPosition(G.lanes[n.lane], y, 0.4);
      if (y < G.hitY - 0.9) judge(this, game, n, "MISS");
    }
    if (left === 0) {
      this.ended = true;
      if (this.acc >= this.pass) { game.popText(Math.round(this.acc * 100) + "% · YOU'RE IN!", [0, 1, 1], { color: "#8CFF5A", size: 0.7 }); win(game, this.acc >= 0.9 ? 3 : this.acc >= 0.72 ? 2 : 1); }
      else lose(game, "Out of rhythm: " + Math.round(this.acc * 100) + "% (need " + Math.round(this.pass * 100) + "%)");
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (!p.world || !playing(game) || this.ended) return;
      let lane = -1, bd = 0.75;
      for (let i = 0; i < 4; i++) { const d = Math.abs(p.world[0] - G.lanes[i]); if (d < bd) { bd = d; lane = i; } }
      if (lane < 0) return;
      const pad = this.pads[lane];
      if (pad) { pad.setScale(1.25); game.tween(pad, { scale: 1 }, 0.18, { ease: "out" }); }
      let best = null, by = 1e9;
      for (const n of this.notes) {
        if (n.done || n.lane !== lane) continue;
        const d = Math.abs(G.hitY + (n.at - this.song) * G.speed - G.hitY);
        if (d < by) { by = d; best = n; }
      }
      if (!best || by > 0.85) { game.sound("click", 0.2); return; }
      judge(this, game, best, by <= 0.42 ? "PERFECT" : "GOOD");
    },
  },
});
`;

/** An arrow made of a stem and two head bars, pointing up; the group is turned per lane. */
function arrow(name: string, pos: [number, number, number], rot: number, color: string, x: { hidden?: boolean; tags?: string[]; about?: string; scale?: number } = {}): SceneObject[] {
  const k = x.scale ?? 1;
  const g = group(name, pos, { hidden: x.hidden, tags: x.tags, about: x.about });
  g.rotation = [0, 0, rot];
  return [
    g,
    quad(`${name} glow`, [0, 0, -0.02], 1.05 * k, 1.05 * k, '#1D1250', { parent: g.id, rot: 45 }),
    quad(`${name} stem`, [0, -0.12 * k, 0], 0.2 * k, 0.62 * k, color, { parent: g.id }),
    quad(`${name} head L`, [-0.17 * k, 0.12 * k, 0.001], 0.2 * k, 0.55 * k, color, { parent: g.id, rot: -45 }),
    quad(`${name} head R`, [0.17 * k, 0.12 * k, 0.001], 0.2 * k, 0.55 * k, color, { parent: g.id, rot: 45 }),
  ];
}

function buildGroove(art: Art): SceneObject[] {
  const rots = [90, 180, 0, -90];
  const colors = [C.pink, C.cyan, C.lime, C.amber];
  const names = ['Note left', 'Note down', 'Note up', 'Note right'];
  const o: SceneObject[] = [
    quad('Dance floor', [0, -1, -1], 5.8, 16, '#120A2E', { ignoreTaps: true }),
  ];
  GROOVE.lanes.forEach((x, i) => {
    o.push(quad(`Lane ${i + 1}`, [x, 0.5, -0.9], 1.3, 13, i % 2 ? '#1B1145' : '#170E3B', { ignoreTaps: true }));
    o.push(...arrow(`Pad ${i + 1}`, [x, GROOVE.hitY, 0.2], rots[i], '#4A3D80', { about: 'Where the arrows should be tapped.' }));
    o.push(...arrow(names[i], [9 + i, 0, 0.4], rots[i], colors[i], { hidden: true, tags: ['note'], about: 'Template: a falling arrow.' }));
  });
  o.push(quad('Hit line', [0, GROOVE.hitY, 0.1], 5.8, 0.06, C.white, { ignoreTaps: true }));
  for (const [x, i] of [[-3.25, 0], [3.25, 1]] as Array<[number, number]>) {
    const sp = group(`Speaker ${i + 1}`, [x, -2.5, -0.5], { tags: ['speaker'], ignoreTaps: true });
    o.push(sp, quad(`Speaker ${i + 1} box`, [0, 0, 0], 0.8, 1.5, '#24185A', { parent: sp.id }),
      disc(`Speaker ${i + 1} cone`, [0, -0.25, 0.01], 0.3, C.purple, { parent: sp.id }),
      disc(`Speaker ${i + 1} tweeter`, [0, 0.42, 0.01], 0.14, C.cyan, { parent: sp.id }));
  }
  o.push(kiko('Kiko', art, [-3.2, -6.4, 0.3], 1.3, { ignoreTaps: true }, 'idle'));
  o.push(words('Groove hint', 'TAP THE LANE AS THE ARROW HITS THE LINE', [0, -6.9, 0.5], 0.24, '#BFF8FF', { ignoreTaps: true }));
  o.push(group('Game', [0, 0, 0], { about: 'Runs Groove Gate: the beat, the falling arrows, the judging.' }));
  return o;
}

export const CH7: ChapterDef = {
  n: 7, name: 'Groove Gate', clock: '11:54 PM', intro: 'TAP TO THE BEAT!', time: 22, survive: false,
  card: 'Parcel back in hand! The shortcut runs through Club Midnight, and the door robot only lets in people who can dance.',
  gesture: 'rhythm taps', scriptName: 'Groove Gate', source: GROOVE_SOURCE, bg: 'none',
  steps: [
    'Arrows fall down four lanes to a 120 bpm beat: a slow start, then every beat, then eighths and doubles.',
    'Tap a lane as its arrow crosses the line: close = PERFECT, near = GOOD, too late = MISS.',
    'Accuracy (PERFECT counts 1, GOOD 0.6) of 55% gets you in; 72% = 2 stars, 90% = 3 stars.',
  ],
  build: buildGroove,
};

// ====================================================================================
// 8 · Heart Maze: drag a spark along a wiggly heart-shaped path without touching the edges.
// ====================================================================================

export const MAZE_HW = 0.42;

/** The heart path: a wiggly heart outline from the left of the bottom tip round to its right. */
export function heartPath(): Array<[number, number]> {
  const sx = 0.17, sy = 0.24, oy = 0.3, t0 = 0.7;
  const raw: Array<[number, number]> = [];
  for (let i = 0; i <= 600; i++) {
    const t = -Math.PI + t0 + (i / 600) * (2 * Math.PI - 2 * t0);
    const x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    raw.push([x * sx, y * sy + oy]);
  }
  // Even spacing along the curve.
  const len: number[] = [0];
  for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const total = len[len.length - 1];
  const step = 0.22, out: Array<[number, number]> = [];
  let j = 0;
  for (let s = 0; s <= total; s += step) {
    while (j < len.length - 2 && len[j + 1] < s) j++;
    const k = (s - len[j]) / Math.max(1e-6, len[j + 1] - len[j]);
    const x = raw[j][0] + (raw[j + 1][0] - raw[j][0]) * k, y = raw[j][1] + (raw[j + 1][1] - raw[j][1]) * k;
    // Wiggle sideways, calm near the ends and the dip at the top.
    const tx = raw[j + 1][0] - raw[j][0], ty = raw[j + 1][1] - raw[j][1], tl = Math.hypot(tx, ty) || 1;
    const mid = total / 2;
    const env = Math.min(1, s / 1.2, (total - s) / 1.2, Math.abs(s - mid) / 1.4);
    const w = Math.sin((s / 1.7) * Math.PI * 2) * 0.3 * Math.max(0, env);
    out.push([Math.round((x - (ty / tl) * w) * 1000) / 1000, Math.round((y + (tx / tl) * w) * 1000) / 1000]);
  }
  return out;
}

const MAZE_SOURCE = `// Heart Maze: drag the spark from START along the glowing heart to the end without touching the
// edges. Touch an edge (or cut across) and you are zapped back to the last checkpoint; three zaps
// and you are out. The traced part lights up.
const P = ${JSON.stringify(heartPath())};
const HW = ${MAZE_HW};
const CHECK = 12;

function nearest(st, x, y) {
  let best = -1, bd = 1e9;
  const from = Math.max(0, st.idx - 4), to = Math.min(P.length - 2, st.idx + 7);
  for (let i = from; i <= to; i++) {
    const [ax, ay] = P[i], [bx, by] = P[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (d < bd) { bd = d; best = i; }
  }
  return { i: best, d: bd };
}

function zap(st, game) {
  st.strikes++; st.grab = false;
  game.set("goal", "Zaps " + st.strikes + " / 3");
  game.set("liveStars", Math.max(1, 3 - st.strikes));
  game.burst([st.x, st.y, 0.8], { color: "#FF4057", color2: "#FFFFFF", count: 30, speed: 4.5, shape: "square" });
  game.flash("#FF4057", 0.15); game.shake(0.2, 0.3); game.sound("hit", 0.8); game.vibrate(80);
  if (st.strikes >= 3) { lose(game, "Zapped by the edges!"); return; }
  game.popText("ZAP! Back to the checkpoint", [st.x, st.y + 0.8, 1], { color: "#FF3DA6", size: 0.4 });
  st.idx = st.check;
  st.x = P[st.check][0]; st.y = P[st.check][1];
}

behaviour("Heart Maze", {
  settings: {},
  start(me, game) {
    this.idx = 0; this.check = 0; this.lit = 0; this.strikes = 0; this.grab = false; this.t = 0;
    this.x = P[0][0]; this.y = P[0][1];
    this.spark = game.find("Spark");
    const first = game.find("Dot 1");
    if (first) first.setColor("#FF3DA6");
    game.set("goal", "Zaps 0 / 3");
  },
  update(me, game, dt) {
    this.t += dt;
    if (this.spark) { this.spark.setPosition(this.x, this.y, 0.6); const s = 1 + Math.sin(this.t * 9) * 0.12; this.spark.setScale(this.grab ? s * 1.15 : s); }
    // Light the traced path.
    while (this.lit < this.idx) {
      this.lit++;
      const seg = game.find("Path " + this.lit), dot = game.find("Dot " + (this.lit + 1));
      if (seg) seg.setColor("#FF3DA6");
      if (dot) dot.setColor("#FF3DA6");
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (!p.world || !playing(game)) return;
      if (Math.hypot(p.world[0] - this.x, p.world[1] - this.y) < 0.9) { this.grab = true; game.sound("select", 0.4); }
      else game.popText("Drag the spark", [this.x, this.y + 0.8, 1], { color: "#BFF8FF", size: 0.38 });
    },
    pointerMove(me, game, p) {
      if (!p.world || !this.grab || !playing(game)) return;
      const tx = p.world[0], ty = p.world[1];
      const d = Math.hypot(tx - this.x, ty - this.y);
      const n = Math.max(1, Math.ceil(d / 0.08));
      const sx = this.x, sy = this.y;
      for (let k = 1; k <= n; k++) {
        const x = sx + (tx - sx) * k / n, y = sy + (ty - sy) * k / n;
        const near = nearest(this, x, y);
        if (near.d > HW) { this.x = x; this.y = y; zap(this, game); return; }
        this.x = x; this.y = y;
        if (near.i > this.idx) {
          this.idx = near.i;
          if (this.idx >= this.check + CHECK && this.idx < P.length - 3) {
            this.check = this.idx;
            game.burst([x, y, 0.7], { color: "#8CFF5A", color2: "#FFFFFF", count: 10, speed: 2, shape: "star", life: 0.4 });
            game.sound("coin", 0.4); game.vibrate(8); game.add("score", 15);
          }
        }
        if (this.idx >= P.length - 3) {
          this.grab = false;
          game.popText("♥ HEART TRACED ♥", [0, 0.5, 1], { color: "#FF3DA6", size: 0.75 });
          game.burst([x, y, 0.8], { color: "#FF3DA6", color2: "#FFC23D", count: 60, speed: 5, shape: "star" });
          win(game, 3 - this.strikes);
          return;
        }
      }
    },
    pointerUp() { this.grab = false; },
  },
});
`;

function buildMaze(art: Art): SceneObject[] {
  const P = heartPath();
  const o: SceneObject[] = [words('Maze sign', 'GRANDMA\'S HEART HEDGE', [0, 4.9, -0.5], 0.42, C.lime, { ignoreTaps: true })];
  for (let i = 0; i + 1 < P.length; i++) {
    const [ax, ay] = P[i], [bx, by] = P[i + 1];
    const len = Math.hypot(bx - ax, by - ay) + 0.06, rot = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    o.push(quad(`Path ${i + 1}`, [mx, my, -0.2], len + 0.04, MAZE_HW * 2, '#24175A', { rot, batch: true, ignoreTaps: true }));
  }
  // Round joints: a hedge-green disc under each point makes the outline, a dark one on top the floor.
  P.forEach(([x, y], i) => {
    o.push(disc(`Hedge ${i + 1}`, [x, y, -0.3], MAZE_HW + 0.09, '#2FBF5A', { batch: true, ignoreTaps: true }));
    o.push(disc(`Dot ${i + 1}`, [x, y, -0.21], MAZE_HW, '#24175A', { batch: true, ignoreTaps: true }));
  });
  const [sx, sy] = P[0], [ex, ey] = P[P.length - 1];
  o.push(
    words('Start label', 'START', [sx - 0.3, sy - 0.85, 0.2], 0.36, C.cyan, { ignoreTaps: true }),
    pic('Goal heart', art.img('items-heart'), [ex + 0.1, ey - 0.75, 0.3], 0.7, { ignoreTaps: true }),
  );
  const spark = group('Spark', [sx, sy, 0.6], { about: 'The spark you drag through the maze.' });
  o.push(spark,
    disc('Spark glow', [0, 0, -0.01], 0.4, '#7A5A10', { parent: spark.id, opacity: 0.6 }),
    disc('Spark halo', [0, 0, 0], 0.3, C.amber, { parent: spark.id }),
    disc('Spark core', [0, 0, 0.01], 0.17, '#FFFFFF', { parent: spark.id }));
  o.push(words('Maze hint', 'DRAG THE SPARK ALONG THE PATH', [0, -6.4, 0.2], 0.3, '#BFF8FF', { ignoreTaps: true }));
  o.push(group('Game', [0, 0, 0], { about: 'Runs Heart Maze: dragging, zaps, checkpoints.' }));
  return o;
}

export const CH8: ChapterDef = {
  n: 8, name: 'Heart Maze', clock: '11:55 PM', intro: 'TRACE THE PATH!', time: 30, survive: false,
  card: 'Out the club\'s back door and into Grandma\'s garden… where the hedge maze is, of course, heart-shaped. Find the way through!',
  gesture: 'trace', scriptName: 'Heart Maze', source: MAZE_SOURCE, bg: 'space',
  steps: [
    'Touch the spark at START and drag it along the glowing heart-shaped path; the traced part lights up pink.',
    'Leaving the path (or cutting across) zaps the spark back to the last checkpoint (one every dozen steps).',
    'Reach the heart at the end. No zaps = 3 stars; three zaps and you are out.',
  ],
  build: buildMaze,
};

// ====================================================================================
// 9 · Neon Tunnel: steer round a ring and slip through the gap of every ring rushing at you.
// ====================================================================================

export const TUNNEL = { cx: 0, cy: 0.3, R: 2.7, seg: 16, rings: 5 };

const TUNNEL_SOURCE = `// Neon Tunnel: rings rush out of the middle of a neon tunnel. Your ship circles the rim: hold and
// drag around the screen and it follows your finger's angle. Be in each ring's gap as it passes.
// Three hits and you are out; last the clock.
const T = ${JSON.stringify(TUNNEL)};
const STEP = 360 / T.seg;
const HUES = ["#FF3DA6", "#29E7FF", "#8CFF5A", "#FFC23D", "#B04DFF", "#FF8A2A"];
const DIM = ["#3A0B33", "#0B2E3F", "#16300E", "#3B2A0A", "#2B0E4A", "#3B1A0A"];

function arm(st, game, ring) {
  ring.r = 0.3; ring.judged = false; ring.live = true;
  ring.len = st.t > 12 ? 3 : 4;
  // The first ring opens where the ship already is.
  const shipSeg = Math.floor((((st.phi * 180 / Math.PI) % 360) + 360) % 360 / STEP);
  ring.gap = st.count === 0 ? (shipSeg - 1 + T.seg) % T.seg : (st.lastGap + game.pick([-5, -4, -3, 3, 4, 5, 6, 8]) + T.seg) % T.seg;
  st.lastGap = ring.gap; st.count++;
  ring.color = HUES[st.count % HUES.length];
  ring.segs.forEach((s, j) => {
    const inGap = (j - ring.gap + T.seg) % T.seg < ring.len;
    s.on = !inGap;
    if (inGap) s.a.hide(); else { s.a.show(); s.a.setColor(ring.color); }
  });
}

function place(ring) {
  const thick = 0.08 + ring.r * 0.07, len = (2 * Math.PI * ring.r) / T.seg * 1.04;
  ring.segs.forEach((s, j) => {
    if (!s.on) return;
    const a = (j + 0.5) * STEP * Math.PI / 180;
    s.a.setPosition(T.cx + Math.cos(a) * ring.r, T.cy + Math.sin(a) * ring.r, 0.2 - ring.r * 0.01);
    s.a.setRotation(0, 0, (j + 0.5) * STEP + 90);
    s.a.setScale(len, thick, 1);
  });
}

behaviour("Neon Tunnel", {
  settings: { grow: 0.85 },
  start(me, game) {
    this.t = 0; this.phi = -Math.PI / 2; this.want = this.phi; this.hits = 0; this.count = 0; this.lastGap = 0; this.next = 0.2;
    this.ship = game.find("Ship");
    this.rings = [];
    for (let i = 0; i < T.rings; i++) {
      const segs = [];
      for (let j = 0; j < T.seg; j++) { const a = game.spawn("Ring piece", [0, 0, 0.2]); if (a) { a.hide(); segs.push({ a, on: false }); } }
      this.rings.push({ segs, r: 0, live: false, judged: true, gap: 0, len: 4, color: "#FFFFFF" });
    }
    this.backs = game.byTag("tunnel");
    this.spin = game.find("Tunnel spokes");
    game.set("goal", "Hits 0 / 3");
  },
  update(me, game, dt) {
    this.t += dt;
    // Ease the ship round towards the finger's angle (shortest way).
    let d = this.want - this.phi;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const max = 9.5 * dt;
    this.phi += Math.max(-max, Math.min(max, d));
    if (this.ship) {
      this.ship.setPosition(T.cx + Math.cos(this.phi) * T.R, T.cy + Math.sin(this.phi) * T.R, 0.6);
      this.ship.setRotation(0, 0, this.phi * 180 / Math.PI + 90);
    }
    // The tunnel walls spin and change colour.
    if (Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2)) this.backs.forEach((b, i) => b.setColor(DIM[(Math.floor(this.t * 2) + i) % DIM.length]));
    if (this.spin) this.spin.setRotation(0, 0, this.t * 22);
    if (!playing(game)) { for (const ring of this.rings) if (ring.live) place(ring); return; }
    this.next -= dt;
    if (this.next <= 0) {
      const free = this.rings.find((r) => !r.live);
      if (free) arm(this, game, free);
      this.next = Math.max(0.75, 1.2 - this.t * 0.02);
    }
    const k = this.grow + Math.min(0.5, this.t * 0.02);
    for (const ring of this.rings) {
      if (!ring.live) continue;
      ring.r *= Math.exp(k * dt);
      if (!ring.judged && ring.r >= T.R) {
        ring.judged = true;
        const deg = (((this.phi * 180 / Math.PI) % 360) + 360) % 360;
        const from = ring.gap * STEP, rel = ((deg - from) % 360 + 360) % 360;
        const margin = 5;
        if (rel > margin && rel < ring.len * STEP - margin) {
          game.add("score", 10);
          game.sound("whoosh", 0.4); game.vibrate(6);
          game.burst([this.ship.x, this.ship.y, 0.7], { color: ring.color, color2: "#FFFFFF", count: 8, speed: 2, life: 0.3 });
        } else {
          this.hits++;
          game.set("goal", "Hits " + this.hits + " / 3");
          game.set("liveStars", Math.max(1, 3 - this.hits));
          game.flash("#FF4057", 0.2); game.shake(0.3, 0.3); game.sound("smash", 0.8); game.vibrate(90);
          game.postPulse({ fringing: 1.2, saturation: -0.5 }, 0.5);
          game.burst([this.ship.x, this.ship.y, 0.8], { color: "#FF4057", color2: "#FFC23D", count: 30, speed: 5, shape: "square" });
          if (this.hits >= 3) lose(game, "Clipped the tunnel!");
        }
      }
      if (ring.r > 7.5) { ring.live = false; ring.segs.forEach((s) => s.a.hide()); continue; }
      place(ring);
    }
  },
  on: {
    pointerDown(me, game, p) { if (p.world) this.want = Math.atan2(p.world[1] - T.cy, p.world[0] - T.cx); },
    pointerMove(me, game, p) { if (p.world) this.want = Math.atan2(p.world[1] - T.cy, p.world[0] - T.cx); },
  },
});
`;

function buildTunnel(): SceneObject[] {
  const o: SceneObject[] = [];
  const hues = ['#24104F', '#3A0B33', '#0B2E3F', '#2B0E4A', '#102552', '#3B1A0A'];
  for (let i = 0; i < 6; i++) {
    const r = 6.2 - i * 0.95;
    o.push(disc(`Tunnel wall ${i + 1}`, [TUNNEL.cx, TUNNEL.cy, -2 + i * 0.01], r, hues[i], { tags: ['tunnel'], ignoreTaps: true }));
    o.push(disc(`Tunnel gap ${i + 1}`, [TUNNEL.cx, TUNNEL.cy, -1.995 + i * 0.01], r - 0.5, '#0B0820', { ignoreTaps: true }));
  }
  o.push(disc('Tunnel eye', [TUNNEL.cx, TUNNEL.cy, -1.9], 0.35, '#FFFFFF', { ignoreTaps: true }));
  const spokes = group('Tunnel spokes', [TUNNEL.cx, TUNNEL.cy, -1.6], { ignoreTaps: true, about: 'Light streaks that turn slowly round the tunnel.' });
  o.push(spokes);
  for (let i = 0; i < 6; i++) o.push(quad(`Spoke ${i + 1}`, [0, 0, i * 0.001], 13, 0.05, i % 2 ? C.cyan : C.pink, { parent: spokes.id, rot: i * 30, batch: true }));
  o.push(disc('Tunnel core', [TUNNEL.cx, TUNNEL.cy, -1.55], 0.9, '#0B0820', { ignoreTaps: true }));
  o.push(quad('Ring piece', [9, 0, 0.2], 1, 1, C.cyan, { hidden: true, batch: true, ignoreTaps: true, about: 'Template: one piece of a rushing ring (16 make a ring).' }));
  const ship = group('Ship', [0, TUNNEL.cy - TUNNEL.R, 0.6], { about: 'Your ship on the rim of the tunnel.' });
  o.push(ship,
    quad('Ship glow', [0, 0, -0.02], 0.75, 0.75, '#5A2A00', { parent: ship.id, rot: 45 }),
    quad('Ship body', [0, 0.05, 0], 0.32, 0.62, C.amber, { parent: ship.id }),
    quad('Ship wing L', [-0.22, -0.12, -0.005], 0.42, 0.18, C.pink, { parent: ship.id, rot: 30 }),
    quad('Ship wing R', [0.22, -0.12, -0.005], 0.42, 0.18, C.pink, { parent: ship.id, rot: -30 }),
    quad('Ship cockpit', [0, 0.12, 0.01], 0.14, 0.2, '#BFF8FF', { parent: ship.id }));
  o.push(words('Tunnel hint', 'DRAG AROUND · SLIP THROUGH THE GAPS', [0, -6.6, 0.5], 0.28, '#BFF8FF', { ignoreTaps: true }));
  o.push(group('Game', [0, 0, 0], { about: 'Runs Neon Tunnel: the rings, the ship, the hits.' }));
  return o;
}

export const CH9: ChapterDef = {
  n: 9, name: 'Neon Tunnel', clock: '11:56 PM', intro: 'SLIP THROUGH!', time: 22, survive: true,
  card: 'The hedge maze ends at the old subway. No trains at this hour, just the glowing tunnel. Kiko\'s scooter has a turbo button…',
  gesture: 'drag around', scriptName: 'Neon Tunnel', source: TUNNEL_SOURCE, bg: 'space',
  steps: [
    'Rings rush out of the middle of the tunnel, each with a gap, faster as time goes on.',
    'Touch and drag anywhere: the ship circles the rim to your finger\'s angle.',
    'Be inside the gap as each ring passes. Three hits and you are out; last the clock (no hit = 3 stars).',
  ],
  build: buildTunnel,
};

// ====================================================================================
// 10 · Drone Storm: a vertical shooter. Drag to move, the ship fires by itself.
// ====================================================================================

const SHOOTER_SOURCE = `// Drone Storm: delivery drones have gone rogue. Drag anywhere to move your ship (it follows your
// finger's movement, not your finger), it fires by itself. Saucers take three hits and shoot back.
// Down 22 drones before the clock runs out; you can take three hits.
const GOAL = 26;

function spawnWave(st, game) {
  const kind = st.wave % 4;
  const side = game.chance(0.5) ? 1 : -1;
  if (kind === 0) for (let i = 0; i < 5; i++) addEnemy(st, game, "Drone", side * (-2.8 + i * 0.6), 7.5 + i * 0.7, 1, i * 0.5);
  else if (kind === 1) for (let i = 0; i < 5; i++) addEnemy(st, game, "Drone", side * 1.6 + (i - 2) * 0.75, 7.5 + Math.abs(i - 2) * 0.7, 1, 0);
  else if (kind === 2) { addEnemy(st, game, "Saucer", -1.6, 7.6, 3, 0); addEnemy(st, game, "Saucer", 1.6, 8.4, 3, 1.5); }
  else for (let i = 0; i < 6; i++) addEnemy(st, game, "Drone", (i % 2 ? 2.4 : -2.4), 7.5 + i * 0.6, 1, i * 1.1);
  st.wave++;
}

function addEnemy(st, game, tpl, x, y, hp, phase) {
  const a = game.spawn(tpl, [x, y, 0.3]);
  if (!a) return;
  st.enemies.push({ a, x, y, x0: x, hp, phase, kind: tpl, fire: 1.2 + Math.random(), dead: false });
}

function hurt(st, game) {
  if (st.safe > 0 || st.hp <= 0) return;
  st.hp--; st.safe = 1.2;
  const h = game.find("Life " + (st.hp + 1));
  if (h) game.tween(h, { scale: 0.01 }, 0.25, { ease: "in", then: () => h.hide() });
  game.set("liveStars", Math.max(1, st.hp));
  game.flash("#FF4057", 0.2); game.shake(0.3, 0.3); game.sound("smash", 0.8); game.vibrate(100);
  if (st.hp <= 0) { game.burst([st.x, st.y, 0.8], { color: "#FFC23D", color2: "#FF4057", count: 60, speed: 6, shape: "square" }); if (st.ship) st.ship.hide(); lose(game, "Shot down!"); }
}

behaviour("Drone Storm", {
  settings: { fireEvery: 0.14, boltSpeed: 16 },
  start(me, game) {
    this.x = 0; this.y = -5.2; this.hp = 3; this.safe = 0; this.kills = 0; this.t = 0; this.cool = 0; this.wave = 0; this.nextWave = 0.3; this.drag = null;
    this.ship = game.find("Ship");
    this.enemies = []; this.shots = []; this.bolts = [];
    this.lines = game.byTag("speedline");
    for (let i = 0; i < 12; i++) { const a = game.spawn("Bolt", [0, -20, 0.4]); if (a) { a.hide(); this.bolts.push({ a, live: false, x: 0, y: 0 }); } }
    game.set("goal", "Drones 0 / " + GOAL);
  },
  update(me, game, dt) {
    this.t += dt;
    this.safe = Math.max(0, this.safe - dt);
    if (this.ship && this.hp > 0) { this.ship.setPosition(this.x, this.y, 0.5); if (this.safe > 0 && Math.floor(this.t * 12) % 2) this.ship.hide(); else this.ship.show(); this.ship.setRotation(0, 0, clamp((this.tx || 0) * -4, -20, 20)); }
    this.tx = 0;
    for (const l of this.lines) { let y = l.y - 9 * dt; if (y < -8.5) y += 17; l.setPosition(l.x, y, l.z); }
    if (!playing(game)) return;
    // Waves.
    this.nextWave -= dt;
    if (this.nextWave <= 0) { spawnWave(this, game); this.nextWave = Math.max(2.4, 4 - this.t * 0.06); }
    // Firing.
    this.cool -= dt;
    if (this.cool <= 0 && this.hp > 0) {
      this.cool = this.fireEvery;
      const b = this.bolts.find((q) => !q.live);
      if (b) { b.live = true; b.x = this.x; b.y = this.y + 0.6; b.a.show(); game.sound("click", 0.15); }
    }
    for (const b of this.bolts) {
      if (!b.live) continue;
      b.y += this.boltSpeed * dt;
      b.a.setPosition(b.x, b.y, 0.4);
      if (b.y > 8.5) { b.live = false; b.a.hide(); continue; }
      for (const e of this.enemies) {
        if (e.dead) continue;
        const r = e.kind === "Saucer" ? 0.65 : 0.45;
        if (Math.abs(e.x - b.x) < r && Math.abs(e.y - b.y) < r) {
          b.live = false; b.a.hide();
          e.hp--;
          e.a.flash("#FFFFFF", 0.08);
          if (e.hp <= 0) {
            e.dead = true; this.kills++;
            game.add("score", e.kind === "Saucer" ? 40 : 10);
            game.set("goal", "Drones " + Math.min(GOAL, this.kills) + " / " + GOAL);
            const boom = game.spawn("Boom", [e.x, e.y, 0.6]);
            if (boom) { boom.play("boom", { loop: false }); game.wait(0.5, () => boom.destroy()); }
            game.burst([e.x, e.y, 0.7], { color: "#FFC23D", color2: "#FF3DA6", count: 18, speed: 4, shape: "square", life: 0.45 });
            game.sound("smash", 0.4); game.vibrate(12); game.shake(0.08, 0.12);
            e.a.destroy();
            if (this.kills >= GOAL) { game.popText("SKY CLEAR!", [0, 1, 1], { color: "#8CFF5A", size: 0.9 }); win(game, this.hp); }
          } else game.sound("hit", 0.3);
          break;
        }
      }
    }
    // Enemies sway down; saucers fire.
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.y -= (e.kind === "Saucer" ? 0.9 : 1.5 + Math.min(1, this.t / 25)) * dt;
      e.x = clamp(e.x0 + Math.sin(this.t * 1.4 + e.phase) * (e.kind === "Saucer" ? 1.4 : 0.9), -3.2, 3.2);
      e.a.setPosition(e.x, e.y, 0.3);
      if (e.kind === "Saucer" && e.y < 6.5) {
        e.fire -= dt;
        if (e.fire <= 0) {
          e.fire = 1.4;
          const s = game.spawn("Enemy shot", [e.x, e.y - 0.5, 0.45]);
          if (s) { const dx = this.x - e.x, dy = this.y - e.y, l = Math.hypot(dx, dy) || 1; this.shots.push({ a: s, x: e.x, y: e.y - 0.5, vx: dx / l * 4.2, vy: dy / l * 4.2 }); game.sound("pop", 0.3); }
        }
      }
      if (Math.abs(e.x - this.x) < 0.6 && Math.abs(e.y - this.y) < 0.6) { e.dead = true; e.a.destroy(); hurt(this, game); }
      if (e.y < -8.5) { e.dead = true; e.a.destroy(); }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.a.setPosition(s.x, s.y, 0.45);
      if (Math.abs(s.x - this.x) < 0.35 && Math.abs(s.y - this.y) < 0.45) { s.dead = true; hurt(this, game); }
      if (s.y < -9 || Math.abs(s.x) > 5) s.dead = true;
      if (s.dead) s.a.destroy();
    }
    this.shots = this.shots.filter((s) => !s.dead);
  },
  on: {
    pointerDown(me, game, p) { if (p.world) this.drag = { fx: p.world[0], fy: p.world[1], sx: this.x, sy: this.y }; },
    pointerMove(me, game, p) {
      if (!p.world || !this.drag || this.hp <= 0) return;
      const nx = clamp(this.drag.sx + (p.world[0] - this.drag.fx) * 1.2, -3.2, 3.2);
      this.tx = nx - this.x;
      this.x = nx;
      this.y = clamp(this.drag.sy + (p.world[1] - this.drag.fy) * 1.2, -6.8, -1.5);
    },
    pointerUp() { this.drag = null; },
  },
});
`;

function buildShooter(art: Art): SceneObject[] {
  const rnd = seeded(10);
  const o: SceneObject[] = [];
  for (let i = 0; i < 24; i++) {
    o.push(quad(`Speed line ${i + 1}`, [-3.6 + rnd() * 7.2, -8 + rnd() * 16, -1], 0.04, 0.5 + rnd() * 0.8, i % 3 ? '#3B2E7A' : C.cyan, { batch: true, ignoreTaps: true, tags: ['speedline'] }));
  }
  const ship = group('Ship', [0, -5.2, 0.5], { about: 'Your ship. Drone Storm moves it with your drag and fires its bolts.' });
  o.push(ship, pic('Ship picture', art.img('space-player-ship'), [0, 0, 0], 1.1, { parent: ship.id }));
  o.push(
    pic('Drone', art.img('space-enemy-drone'), [9, 0, 0.3], 0.85, { hidden: true, tags: ['enemy'], about: 'Template: a rogue drone (one hit).' }),
    pic('Saucer', art.img('space-alien-saucer'), [9, 2, 0.3], 1.1, { hidden: true, tags: ['enemy'], about: 'Template: a saucer (three hits, shoots back).' }),
    pic('Bolt', art.img('space-blue-laser'), [9, 4, 0.4], 0.55, { hidden: true, batch: true, about: 'Template: your bolt (twelve are reused).' }),
    pic('Enemy shot', art.img('space-plasma-ball'), [9, 6, 0.45], 0.4, { hidden: true, about: 'Template: a saucer\'s plasma shot.' }),
    animated('Boom', art, [['boom', 'explosion']], [9, 8, 0.6], 1.3, { hidden: true, about: 'Template: an explosion that plays once.' }),
  );
  for (let i = 0; i < 3; i++) o.push(pic(`Life ${i + 1}`, art.img('items-heart'), [-3.1 + i * 0.6, -7.3, 0.8], 0.45, { ignoreTaps: true }));
  o.push(words('Shooter hint', 'DRAG TO MOVE · AUTO FIRE', [0.9, -7.3, 0.8], 0.3, '#BFF8FF', { ignoreTaps: true }));
  o.push(group('Game', [0, 0, 0], { about: 'Runs Drone Storm: waves, bolts, hits.' }));
  return o;
}

export const CH10: ChapterDef = {
  n: 10, name: 'Drone Storm', clock: '11:57 PM', intro: 'BLAST THE DRONES!', time: 34, survive: false,
  card: 'Out of the tunnel and up into the sky lanes. But the delivery drones have gone rogue and they want that parcel. Clear the sky!',
  gesture: 'drag + auto fire', scriptName: 'Drone Storm', source: SHOOTER_SOURCE, bg: 'space',
  steps: [
    'Waves of drones sway down the screen: lines, V shapes, and saucers that take three hits and shoot back.',
    'Drag anywhere to move the ship (it follows your finger\'s movement); it fires by itself.',
    'Down 26 drones before the clock runs out. You can take three hits; hearts left = stars.',
  ],
  build: buildShooter,
};

// ====================================================================================
// 11 · Duck Parade: lead a line of ducklings over the gaps in a broken pier.
// ====================================================================================

/** Pier planks [from, to] along x; the gaps between them are the danger. */
export function pierPlanks(): Array<[number, number]> {
  const gaps: Array<[number, number]> = [[9, 0.8], [14, 1.0], [19.5, 0.8], [24, 1.2], [29, 0.9], [33, 1.1], [38, 1.3], [42.5, 0.9], [47, 1.2], [51.5, 1.0], [56, 1.3], [60.5, 0.9], [65, 1.2], [69, 1.3], [74, 1.0], [78.5, 1.3]];
  const out: Array<[number, number]> = [];
  let x = -6;
  for (const [g, w] of gaps) { out.push([x, g]); x = g + w; }
  out.push([x, 92]);
  return out;
}
export const PIER = { ground: -2.2, speed: 3.6, flag: 86, leadJump: 8, duckJump: 6.6, gravity: 24, ducks: 5, spacing: 0.6 };

const DUCK_SOURCE = `// Duck Parade: Kiko runs along the broken pier by herself and five ducklings follow in a line.
// Tap to jump. Each duckling jumps where Kiko jumped, but their little legs jump shorter, so jump
// close to the edge or they fall in. Reach the flag with as many ducklings as you can.
const PLANKS = ${JSON.stringify(pierPlanks())};
const P = ${JSON.stringify(PIER)};

function onPlank(x) { for (const [a, b] of PLANKS) if (x >= a - 0.12 && x <= b + 0.12) return true; return false; }

function stepBody(b, dt, game) {
  if (b.lost) return;
  if (!b.air) {
    if (!onPlank(b.x)) { b.air = true; b.vy = 0; b.falling = true; }
    return;
  }
  b.vy -= P.gravity * dt;
  b.y += b.vy * dt;
  if (b.y <= P.ground && b.vy < 0 && !b.falling) {
    if (onPlank(b.x)) { b.y = P.ground; b.air = false; b.vy = 0; b.landed = true; }
    else b.falling = true;
  }
  if (b.falling && b.y < -5.5) b.lost = true;
}

behaviour("Duck Parade", {
  settings: {},
  start(me, game) {
    this.t = 0; this.jumps = []; this.lostCount = 0; this.finished = false;
    this.lead = { a: game.find("Kiko"), x: 0, y: P.ground, vy: 0, air: false, falling: false, lost: false };
    this.ducks = [];
    for (let i = 0; i < P.ducks; i++) this.ducks.push({ a: game.find("Duck " + (i + 1)), x: -(i + 1) * P.spacing - 0.3, y: P.ground, vy: 0, air: false, falling: false, lost: false, next: 0, i });
    this.cam = game.camera;
    this.city = game.find("Pier skyline");
    this.back = game.find("Backdrop");
    game.set("goal", "Ducklings " + P.ducks + " / " + P.ducks);
  },
  update(me, game, dt) {
    this.t += dt;
    const run = playing(game) && !this.finished;
    const L = this.lead;
    if (run) {
      L.x += P.speed * dt;
      stepBody(L, dt, game);
      if (L.landed) { L.landed = false; game.burst([L.x, P.ground, 0.5], { color: "#BFF8FF", color2: "#FFFFFF", count: 6, speed: 1.5, size: 0.08, life: 0.3 }); if (L.a) L.a.play("run", { loop: true }); }
      for (const d of this.ducks) {
        if (d.lost) continue;
        d.x += P.speed * dt;
        // Jump where Kiko jumped.
        while (d.next < this.jumps.length && d.x >= this.jumps[d.next]) {
          d.next++;
          if (!d.air) { d.air = true; d.vy = P.duckJump; game.sound("pop", 0.25); }
        }
        const was = d.lost;
        stepBody(d, dt, game);
        if (d.landed) d.landed = false;
        if (!was && d.lost) {
          this.lostCount++;
          const left = P.ducks - this.lostCount;
          game.set("goal", "Ducklings " + left + " / " + P.ducks);
          game.set("liveStars", left >= 5 ? 3 : left >= 3 ? 2 : 1);
          game.burst([d.x, -3.2, 0.6], { color: "#29E7FF", color2: "#FFFFFF", count: 24, speed: 4, life: 0.5 });
          game.popText("Quack!", [d.x, -1.6, 1], { color: "#FFC23D", size: 0.5 });
          game.sound("fail", 0.4); game.vibrate(40);
          if (d.a) d.a.hide();
          if (left <= 0) lose(game, "No ducklings left!");
        }
      }
      if (L.lost) { if (L.a) L.a.hide(); game.burst([L.x, -3.2, 0.6], { color: "#29E7FF", color2: "#FFFFFF", count: 40, speed: 5 }); lose(game, "Kiko fell in!"); }
      if (L.x >= P.flag && !this.finished) {
        this.finished = true;
        const left = P.ducks - this.lostCount;
        game.add("score", left * 30);
        game.popText(left + " DUCKLINGS HOME!", [L.x - 1.5, 1, 1], { color: "#8CFF5A", size: 0.65 });
        game.burst([P.flag, 0, 0.8], { color: "#FFC23D", color2: "#8CFF5A", count: 50, speed: 5, shape: "star" });
        win(game, left >= 5 ? 3 : left >= 3 ? 2 : 1);
      }
    }
    // Draw.
    if (L.a && !L.lost) L.a.setPosition(L.x, L.y + 0.62, 0.5);
    for (const d of this.ducks) if (d.a && !d.lost) { d.a.setPosition(d.x, d.y + 0.22, 0.45 - d.i * 0.01); d.a.setRotation(0, 0, d.air ? 12 : Math.sin(this.t * 14 + d.i) * 6); }
    if (this.cam) this.cam.setPosition(L.x + 0.5, 0, 10);
    if (this.city) this.city.setPosition(L.x * 0.6, 0, 0);
    if (this.back) this.back.setPosition(L.x + 0.5, 0, -5);
  },
  on: {
    pointerDown(me, game, p) {
      const L = this.lead;
      if (!playing(game) || L.air || this.finished) return;
      L.air = true; L.vy = P.leadJump;
      this.jumps.push(L.x);
      if (L.a) L.a.play("jump", { loop: false });
      game.sound("jump", 0.5); game.vibrate(10);
      game.burst([L.x, P.ground, 0.5], { color: "#FFFFFF", color2: "#BFF8FF", count: 8, speed: 2, size: 0.1, life: 0.35 });
    },
  },
});
`;

function duck(name: string, x: number): SceneObject[] {
  const g = group(name, [x, PIER.ground + 0.22, 0.45], { about: 'A duckling following Kiko.' });
  return [
    g,
    oval(`${name} body`, [0, 0, 0], 0.5, 0.36, '#FFD84A', { parent: g.id }),
    oval(`${name} wing`, [-0.06, 0, 0.01], 0.24, 0.16, '#F2B323', { parent: g.id }),
    disc(`${name} head`, [0.2, 0.2, 0.005], 0.15, '#FFD84A', { parent: g.id }),
    quad(`${name} beak`, [0.37, 0.18, 0.006], 0.14, 0.08, C.orange, { parent: g.id }),
    disc(`${name} eye`, [0.24, 0.24, 0.01], 0.03, '#1D1250', { parent: g.id }),
  ];
}

function buildDucks(art: Art): SceneObject[] {
  const o: SceneObject[] = [];
  const city = group('Pier skyline', [0, 0, 0], { ignoreTaps: true, about: 'The far city; Duck Parade slides it slower than the pier.' });
  o.push(city);
  for (const s of skyline('Pier', -2.6, -3, 21, { from: -8, to: 42, tall: 6, windows: 0.25 })) { s.parent = city.id; o.push(s); }
  o.push(quad('Water', [45, -5.4, -1.5], 120, 6, '#0A2C4A', { ignoreTaps: true }));
  const rnd = seeded(11);
  for (let i = 0; i < 50; i++) o.push(quad(`Wave ${i + 1}`, [-6 + rnd() * 100, -3.2 - rnd() * 4, -1.45], 0.4 + rnd() * 0.5, 0.05, i % 4 ? '#2A6A93' : C.cyan, { batch: true, ignoreTaps: true }));
  pierPlanks().forEach(([a, b], i) => {
    o.push(quad(`Plank ${i + 1}`, [(a + b) / 2, PIER.ground - 0.2, -0.2], b - a, 0.4, '#7A4A2A', { batch: true, ignoreTaps: true }));
    o.push(quad(`Plank ${i + 1} edge`, [(a + b) / 2, PIER.ground - 0.02, -0.19], b - a, 0.06, C.amber, { batch: true, ignoreTaps: true }));
    for (let x = a + 0.5; x < b; x += 2.2) o.push(quad(`Post ${i + 1}.${Math.round(x)}`, [x, PIER.ground - 1.6, -0.25], 0.22, 2.6, '#4A2C1A', { batch: true, ignoreTaps: true }));
    if (i > 0) o.push(quad(`Gap mark ${i}`, [a - 0.05, PIER.ground + 0.05, -0.18], 0.1, 0.12, C.pink, { batch: true, ignoreTaps: true }));
  });
  o.push(
    quad('Flag pole', [PIER.flag + 0.6, PIER.ground + 1.3, -0.1], 0.1, 2.6, '#FFFFFF', { ignoreTaps: true }),
    pic('Flag', art.img('tiles-goal-flag'), [PIER.flag + 0.9, PIER.ground + 2.1, -0.09], 1.2, { ignoreTaps: true }),
    words('Home sign', 'POND →', [PIER.flag - 2, PIER.ground + 1.4, -0.1], 0.4, C.lime, { ignoreTaps: true }),
    words('Duck hint', 'TAP TO JUMP · JUMP LATE, THEIR LEGS ARE SHORT!', [4, 3.6, -0.1], 0.3, '#BFF8FF', { ignoreTaps: true }),
    kiko('Kiko', art, [0, PIER.ground + 0.62, 0.5], 1.25, { about: 'Kiko leading the ducklings.' }),
  );
  for (let i = 0; i < PIER.ducks; i++) o.push(...duck(`Duck ${i + 1}`, -(i + 1) * PIER.spacing - 0.3));
  o.push(group('Game', [0, 0, 0], { about: 'Runs Duck Parade: the run, the jumps, the ducklings and the camera.' }));
  return o;
}

export const CH11: ChapterDef = {
  n: 11, name: 'Duck Parade', clock: '11:58 PM', intro: 'TAP TO JUMP!', time: 34, survive: false,
  card: 'Landed by Grandma\'s pond… and her five ducklings have waddled out onto the broken pier! Lead them home. Little legs, short jumps.',
  gesture: 'tap to jump, lead a line', scriptName: 'Duck Parade', source: DUCK_SOURCE, bg: 'space',
  steps: [
    'Kiko runs along the pier by herself; five ducklings follow in a line. Tap to jump.',
    'Each duckling jumps exactly where Kiko jumped, but shorter: jump close to the edge of a gap or they fall in.',
    'Reach the flag. All five home = 3 stars, three or four = 2, one or two = 1. If Kiko falls or no duckling is left, try again.',
  ],
  build: buildDucks,
};

// ====================================================================================
// 12 · Grumble Cloud: the finale boss, fought with taps, upward puffs and flicks.
// ====================================================================================

export const BOSS = { hp: 24, parcelHp: 4, cloudY: 3.0, parcelY: -5.6, eyes: [[-0.75, 0.15], [0.75, 0.15]] as Array<[number, number]> };

const BOSS_SOURCE = `// Grumble Cloud: a storm cloud sits on Grandma's door. It takes turns: (1) its eyes glow, TAP them;
// (2) it rains, SWIPE UP fast through the drops to puff them back at it; (3) it throws sparks, FLICK
// them back with a quick stroke. Drops and sparks that reach the parcel hurt it. Empty the cloud's
// bar before midnight.
const B = ${JSON.stringify(BOSS)};
// Each turn the cloud can only lose so much (its "quota"); then it switches to the next trick, so
// every gesture is needed to beat it.
const PHASES = [
  { id: "eyes", say: "TAP ITS EYES!", time: 8, quota: 8 },
  { id: "rain", say: "PUFF THE RAIN BACK!", time: 10, quota: 8 },
  { id: "sparks", say: "FLICK THE SPARKS!", time: 10, quota: 8 },
];

function damage(st, game, n, at) {
  if (st.hp <= 0) return;
  n = Math.min(n, st.quota);
  if (n <= 0) return;
  st.quota -= n;
  st.hp = Math.max(0, st.hp - n);
  game.set("bossHp", st.hp);
  game.add("score", n * 10);
  if (st.cloud) { game.tween(st.cloud, { scale: [1.12, 0.9, 1] }, 0.08, { then: () => game.tween(st.cloud, { scale: 1 }, 0.35, { ease: "elastic" }) }); }
  game.burst(at, { color: "#FFC23D", color2: "#FFFFFF", count: 16, speed: 3.5, shape: "star", life: 0.45 });
  game.sound("smash", 0.5); game.vibrate(20); game.shake(0.12, 0.15);
  if (st.hp <= 0) {
    for (const a of [...st.drops, ...st.sparks]) a.a.destroy();
    st.drops = []; st.sparks = [];
    if (st.cloud) game.tween(st.cloud, { scale: 0.01 }, 0.6, { ease: "in" });
    for (let k = 0; k < 8; k++) game.wait(k * 0.08, () => game.burst([st.cx + game.random(-2, 2), B.cloudY + game.random(-1, 1), 0.9], { color: game.pick(["#FF3DA6", "#29E7FF", "#FFC23D", "#8CFF5A"]), color2: "#FFFFFF", count: 30, speed: 5, shape: "star" }));
    game.popText("THE SKY CLEARS!", [0, 1, 1], { color: "#8CFF5A", size: 0.85 });
    game.flash("#FFFFFF", 0.35); game.sound("clear", 0.8);
    win(game, st.php >= 4 ? 3 : st.php >= 2 ? 2 : 1);
    return;
  }
  if (st.quota <= 0) { game.popText("GRRR! IT SWITCHES TRICKS", [st.cx, B.cloudY - 1.6, 1.2], { color: "#FF3DA6", size: 0.5 }); st.phaseT = Math.min(st.phaseT, 0.9); }
}

function hitParcel(st, game, what) {
  st.php--;
  game.set("parcelHp", st.php);
  const h = game.find("Parcel life " + (st.php + 1));
  if (h) game.tween(h, { scale: 0.01 }, 0.25, { ease: "in", then: () => h.hide() });
  if (st.parcel) game.tween(st.parcel, { scale: 1.25 }, 0.08, { then: () => game.tween(st.parcel, { scale: 1 }, 0.3, { ease: "elastic" }) });
  game.popText(what, [0, B.parcelY + 1.3, 1], { color: "#FF4057", size: 0.55 });
  game.shake(0.25, 0.3); game.sound("hit", 0.8); game.vibrate(70);
  if (st.php <= 0) lose(game, "The parcel got zapped!");
}

function setPhase(st, game, i) {
  st.phase = i % PHASES.length; st.phaseT = PHASES[st.phase].time;
  const ph = PHASES[st.phase];
  st.quota = ph.quota;
  for (const d of st.drops) if (!d.back) { d.dead = true; d.a.destroy(); }
  for (const s of st.sparks) if (!s.back) { s.dead = true; s.a.destroy(); }
  st.drops = st.drops.filter((d) => !d.dead); st.sparks = st.sparks.filter((s) => !s.dead);
  game.set("goal", ph.say);
  game.popText(ph.say, [0, 0.6, 1.5], { color: "#29E7FF", size: 0.8, life: 1.2 });
  game.sound("whoosh", 0.6);
  st.spawnT = 0.6;
  for (const e of st.eyes) if (e.w) e.w.setColor(ph.id === "eyes" ? "#FFC23D" : "#FFFFFF");
}

behaviour("Grumble Cloud", {
  settings: {},
  start(me, game) {
    this.hp = B.hp; this.php = B.parcelHp; this.quota = 0; this.t = 0; this.cx = 0; this.drops = []; this.sparks = []; this.last = null; this.started = false;
    this.cloud = game.find("Cloud"); this.parcel = game.find("Door parcel");
    this.eyes = B.eyes.map((e, i) => ({ a: game.find("Eye " + (i + 1)), w: game.find("Eye " + (i + 1) + " white"), ox: e[0], oy: e[1], shut: 0 }));
    game.set("bossMax", B.hp); game.set("bossHp", B.hp); game.set("parcelHp", B.parcelHp);
    game.set("goal", "Beat the Grumble Cloud!");
  },
  update(me, game, dt) {
    this.t += dt;
    this.cx = Math.sin(this.t * 0.7) * 0.8;
    if (this.cloud && this.hp > 0) this.cloud.setPosition(this.cx, B.cloudY + Math.sin(this.t * 1.9) * 0.15, 0.2);
    for (const e of this.eyes) { e.shut = Math.max(0, e.shut - dt); if (e.a) e.a.setScale(1, e.shut > 0 ? 0.15 : 1, 1); }
    if (!playing(game) || this.hp <= 0) return;
    if (!this.started) { this.started = true; setPhase(this, game, 0); }
    this.phaseT -= dt;
    if (this.phaseT <= 0) setPhase(this, game, this.phase + 1);
    const ph = PHASES[this.phase].id;
    this.spawnT -= dt;
    if (ph === "rain" && this.spawnT <= 0) {
      this.spawnT = 0.55;
      const x = clamp(this.cx + game.random(-1.6, 1.6), -2.4, 2.4);
      const a = game.spawn("Drop", [x, B.cloudY - 1, 0.5]);
      if (a) this.drops.push({ a, x, y: B.cloudY - 1, vy: -2.6, back: false });
    }
    if (ph === "sparks" && this.spawnT <= 0) {
      this.spawnT = 0.85;
      const a = game.spawn("Spark", [this.cx, B.cloudY - 0.8, 0.55]);
      if (a) this.sparks.push({ a, x: this.cx, y: B.cloudY - 0.8, vx: 0, vy: 0, back: false, ph: game.random(0, 6) });
    }
    for (const d of this.drops) {
      d.y += d.vy * dt;
      d.a.setPosition(d.x, d.y, 0.5);
      if (d.back) { if (d.y >= B.cloudY - 0.3) { d.dead = true; damage(this, game, 1, [d.x, d.y, 0.8]); } }
      else if (d.y < B.parcelY + 0.6) { d.dead = true; if (Math.abs(d.x) < 0.8) hitParcel(this, game, "Soggy!"); else game.burst([d.x, d.y, 0.5], { color: "#29E7FF", count: 6, speed: 1.5, life: 0.3 }); }
      if (d.dead) d.a.destroy();
    }
    this.drops = this.drops.filter((d) => !d.dead);
    for (const s of this.sparks) {
      if (s.back) { s.x += s.vx * dt; s.y += s.vy * dt; if (s.y >= B.cloudY - 0.4) { s.dead = true; damage(this, game, 2, [s.x, s.y, 0.8]); } }
      else {
        // Zig-zag down towards the parcel.
        const dx = 0 - s.x, dy = B.parcelY - s.y, l = Math.hypot(dx, dy) || 1;
        s.x += (dx / l * 1.7 + Math.cos(this.t * 5 + s.ph) * 1.2) * dt; s.y += dy / l * 1.7 * dt;
        if (l < 0.7) { s.dead = true; hitParcel(this, game, "Zap!"); }
      }
      s.a.setPosition(s.x, s.y, 0.55); s.a.setRotation(0, 0, Math.sin(this.t * 12 + s.ph) * 20);
      if (s.dead) s.a.destroy();
    }
    this.sparks = this.sparks.filter((s) => !s.dead);
  },
  on: {
    pointerDown(me, game, p) {
      if (!p.world) return;
      this.last = { x: p.world[0], y: p.world[1], t: game.time };
      if (!playing(game) || PHASES[this.phase || 0].id !== "eyes" || !this.started) return;
      for (const e of this.eyes) {
        const ex = this.cx + e.ox, ey = B.cloudY + e.oy;
        if (e.shut <= 0 && Math.hypot(p.world[0] - ex, p.world[1] - ey) < 0.65) { e.shut = 0.9; damage(this, game, 1, [ex, ey, 0.8]); game.popText("OW!", [ex, ey + 0.8, 1], { color: "#FFC23D", size: 0.5 }); return; }
      }
    },
    pointerMove(me, game, p) {
      if (!p.world || !this.last) return;
      const x = p.world[0], y = p.world[1];
      const dx = x - this.last.x, dy = y - this.last.y, len = Math.hypot(dx, dy);
      const dt = Math.max(1 / 120, game.time - this.last.t);
      const from = this.last;
      this.last = { x, y, t: game.time };
      if (!playing(game) || len < 0.02) return;
      const v = len / dt;
      const near = (o) => { const t = Math.max(0, Math.min(1, ((o.x - from.x) * dx + (o.y - from.y) * dy) / (len * len))); return Math.hypot(from.x + dx * t - o.x, from.y + dy * t - o.y); };
      if (dy / dt > 7) for (const d of this.drops) if (!d.back && near(d) < 0.6) { d.back = true; d.vy = 9; game.sound("whoosh", 0.3); game.burst([d.x, d.y, 0.6], { color: "#BFF8FF", color2: "#FFFFFF", count: 6, speed: 2, life: 0.3, gravity: -3 }); }
      if (v > 6) for (const s of this.sparks) if (!s.back && near(s) < 0.65) {
        s.back = true;
        const tx = this.cx - s.x, ty = B.cloudY - s.y, l = Math.hypot(tx, ty) || 1;
        s.vx = tx / l * 12; s.vy = ty / l * 12;
        game.sound("pop", 0.5); game.vibrate(10);
      }
    },
    pointerUp() { this.last = null; },
  },
});
`;

function buildBoss(art: Art): SceneObject[] {
  const o: SceneObject[] = [
    ...skyline('Boss', -7.6, -3, 12, { tall: 4, windows: 0.2 }),
    quad('Door wall', [0, -5.4, -0.6], 3.6, 4.4, '#3B2370', { ignoreTaps: true }),
    quad('Door', [0, -5.6, -0.55], 1.6, 2.8, '#7A4A2A', { ignoreTaps: true }),
    disc('Door knob', [0.55, -5.6, -0.54], 0.08, C.amber, { ignoreTaps: true }),
    quad('Door light', [0, -3.9, -0.54], 2.2, 0.12, C.amber, { ignoreTaps: true }),
    words('Door sign', 'UME · 90 TODAY', [0, -3.6, -0.5], 0.3, C.amber, { ignoreTaps: true }),
    ...parcel('Door parcel', [0, BOSS.parcelY, 0.3], 0.9),
  ];
  for (let i = 0; i < BOSS.parcelHp; i++) o.push(pic(`Parcel life ${i + 1}`, art.img('items-heart'), [-0.9 + i * 0.6, BOSS.parcelY - 1.15, 0.6], 0.42, { ignoreTaps: true }));
  const cloud = group('Cloud', [0, BOSS.cloudY, 0.2], { about: 'The Grumble Cloud. Its script drifts it, and it flinches when hit.' });
  const puffs: Array<[number, number, number]> = [[0, 0, 1.5], [-1.4, -0.2, 1.0], [1.4, -0.2, 1.0], [-0.8, 0.8, 1.0], [0.8, 0.8, 1.05], [-2.1, -0.5, 0.7], [2.1, -0.5, 0.7], [0, -0.7, 1.1]];
  o.push(cloud);
  puffs.forEach(([x, y, r], i) => o.push(disc(`Cloud puff ${i + 1}`, [x, y, -0.02 + i * 0.001], r, i % 2 ? '#4E3E8A' : '#5A4A9A', { parent: cloud.id })));
  BOSS.eyes.forEach(([x, y], i) => {
    const eye = group(`Eye ${i + 1}`, [x, y, 0.02], { parent: cloud.id, about: 'Tap it while it glows.' });
    o.push(eye, disc(`Eye ${i + 1} white`, [0, 0, 0], 0.38, '#FFFFFF', { parent: eye.id }), disc(`Pupil ${i + 1}`, [i ? -0.08 : 0.08, -0.05, 0.01], 0.15, '#1D1250', { parent: eye.id }));
    o.push(quad(`Brow ${i + 1}`, [x, y + 0.45, 0.03], 0.7, 0.14, '#1D1250', { parent: cloud.id, rot: i ? 20 : -20 }));
  });
  o.push(quad('Cloud mouth', [0, -0.55, 0.03], 0.9, 0.14, '#1D1250', { parent: cloud.id }));
  o.push(
    oval('Drop', [9, 0, 0.5], 0.26, 0.4, C.cyan, { hidden: true, tags: ['drop'], about: 'Template: a raindrop.' }),
    pic('Spark', art.img('items-lightning'), [9, 2, 0.55], 0.6, { hidden: true, tags: ['spark'], about: 'Template: a crawling lightning spark.' }),
    group('Game', [0, 0, 0], { about: 'Runs the Grumble Cloud fight.' }),
  );
  return o;
}

export const CH12: ChapterDef = {
  n: 12, name: 'Grumble Cloud', clock: '11:59 PM', intro: 'SAVE THE PARCEL!', time: 50, survive: false,
  card: 'One minute to midnight, Grandma\'s door in sight… and the grumpiest storm cloud in Lumen City is sitting right on it. Everything you\'ve learned, now!',
  gesture: 'tap, puff and flick', scriptName: 'Grumble Cloud', source: BOSS_SOURCE, bg: 'space',
  steps: [
    'The cloud takes turns: its eyes glow (tap them), it rains (swipe up fast through the drops to puff them back), it throws sparks (flick them back).',
    'Drops and sparks that reach the parcel cost a heart; four hearts.',
    'Empty the cloud\'s bar before midnight. Hearts left decide the stars.',
  ],
  build: buildBoss,
};
