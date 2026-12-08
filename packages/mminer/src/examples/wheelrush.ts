/**
 * Wheel Rush: a 3D coastal kart race in portrait, steered with an on-screen steering wheel. Put a
 * thumb on the wheel (anywhere in the lower part of the screen) and turn it in a circle: the wheel
 * turns with your thumb, the kart steers by how far it is turned, and when you let go the wheel
 * spins back to the middle on its own (flick it and it keeps a little momentum). The kart drives
 * itself; you steer past traffic and cones, hit the boost pads, pass checkpoints for more time and
 * reach the finish before the clock runs out. Six tracks from a sunny bay to a night run along the
 * lit coast road, gold / silver / bronze medals by time, and the ghost of your best run races you.
 *
 * Built the way a studio user would: the kart, the wheel and the camera are scene objects, the
 * road, shore, kerbs, palms, lamps, cones, boost pads, gates and traffic are hidden templates the
 * "Wheel race" developer script spawns along a centreline made from the track data; the level select
 * is the shared Level picker (arcadekit.ts); HUD, pause and results are screens; rules save the
 * progress and the ghost.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from './arcadekit';

// ---------- tracks as data ----------

export interface TrackSpec {
  name: string; night?: boolean;
  /** The road as runs: [metres, turn in degrees over that run (+ = right)]. */
  segs: Array<[number, number]>;
  /** Seconds on the clock at the start, checkpoints (evenly spaced) and the seconds each adds. */
  time: number; checkpoints: number; bonus: number;
  /** [metres along the road, metres to the right of the centre line]. */
  cones: Array<[number, number]>;
  boosts: Array<[number, number]>;
  /** Traffic: [start metres, lane offset, speed m/s]. */
  traffic: Array<[number, number, number]>;
  /** Medal times (seconds). */
  gold: number; silver: number;
}

export interface Track extends TrackSpec {
  step: number; len: number; width: number;
  pts: Array<[number, number]>;   // centre line every `step` metres (x, z)
  hd: number[];                    // heading of each step (radians, 0 = towards -z, + = right)
  cps: number[];                   // checkpoint positions (metres)
}

export const ROAD_WIDTH = 9;
export const STEP = 4;

export function buildTrack(s: TrackSpec): Track {
  const pts: Array<[number, number]> = [[0, 0]];
  const hd: number[] = [];
  let x = 0, z = 0, h = 0;
  for (const [len, turn] of s.segs) {
    const n = Math.max(1, Math.round(len / STEP));
    const dh = (turn * Math.PI / 180) / n;
    for (let k = 0; k < n; k++) {
      h += dh / 2;
      hd.push(Math.round(h * 10000) / 10000);
      x += Math.sin(h) * STEP; z -= Math.cos(h) * STEP;
      h += dh / 2;
      pts.push([Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
    }
  }
  const len = hd.length * STEP;
  const cps = Array.from({ length: s.checkpoints }, (_, i) => Math.round(len * (i + 1) / (s.checkpoints + 1)));
  return { ...s, step: STEP, len, width: ROAD_WIDTH, pts, hd, cps };
}

export const TRACK_SPECS: TrackSpec[] = [
  {
    name: 'Sunny Bay', time: 22, checkpoints: 2, bonus: 7, gold: 24.5, silver: 28.5,
    segs: [[90, 0], [60, 35], [50, 0], [70, -50], [50, 0], [60, 45], [70, 0], [50, -30], [80, 0]],
    cones: [[150, -2.5], [158, 2.5], [330, 0], [470, -2.5]],
    boosts: [[120, 0], [420, 1.5]],
    traffic: [],
  },
  {
    name: 'Cliff Road', time: 18, checkpoints: 3, bonus: 6, gold: 25.5, silver: 29.5,
    segs: [[70, 0], [50, 60], [40, 0], [50, -70], [40, 0], [60, 80], [40, 0], [50, -60], [60, 0], [40, 40], [60, -30], [70, 0]],
    cones: [[100, -2], [110, 2], [205, 0], [215, -3], [300, 2.5], [310, -1], [420, 0], [520, 2], [528, -2], [600, 0]],
    boosts: [[60, 0], [350, -2], [560, 2]],
    traffic: [],
  },
  {
    name: 'Harbour Rush', time: 18, checkpoints: 3, bonus: 7, gold: 29.5, silver: 33.5,
    segs: [[80, 0], [60, -40], [60, 0], [70, 60], [50, 0], [60, -50], [80, 0], [60, 45], [60, 0], [50, -35], [90, 0]],
    cones: [[180, 0], [400, -2.5], [560, 2.5]],
    boosts: [[130, 0], [470, 0]],
    traffic: [[60, -2.4, 14], [130, 2.4, 13], [220, -2.4, 15], [300, 2.4, 13], [380, -2.4, 14], [470, 2.4, 15], [560, -2.4, 13], [640, 2.4, 14]],
  },
  {
    name: 'Palm Esses', time: 16, checkpoints: 3, bonus: 7, gold: 28.5, silver: 32.5,
    segs: [[70, 0], [40, 50], [45, -100], [45, 100], [40, -50], [60, 0], [40, -45], [45, 90], [45, -90], [40, 45], [70, 0], [50, 40], [50, -40], [80, 0]],
    cones: [[90, 0], [180, 2], [260, -2], [350, 0], [460, 2.5], [470, -2.5], [600, 0], [660, 2]],
    boosts: [[30, 0], [300, 0], [560, 0], [700, 0]],
    traffic: [[110, 2.4, 13], [230, -2.4, 14], [330, 2.4, 13], [450, -2.4, 15], [540, 2.4, 13], [650, -2.4, 14]],
  },
  {
    name: 'Night Coast', night: true, time: 19, checkpoints: 3, bonus: 7, gold: 32.5, silver: 36.5,
    segs: [[80, 0], [60, 40], [60, 0], [60, -60], [60, 0], [50, 50], [70, 0], [60, -40], [50, 0], [60, 55], [60, 0], [50, -30], [80, 0]],
    cones: [[150, 0], [260, 2.5], [420, -2.5], [560, 0], [700, 2]],
    boosts: [[110, 0], [380, 0], [640, 0]],
    traffic: [[70, -2.4, 13], [150, 2.4, 14], [240, -2.4, 13], [330, 2.4, 15], [420, -2.4, 13], [510, 2.4, 14], [600, -2.4, 13], [690, 2.4, 15], [780, -2.4, 14]],
  },
  {
    name: 'Midnight Sprint', night: true, time: 16, checkpoints: 4, bonus: 7, gold: 33.5, silver: 38,
    segs: [[70, 0], [45, 60], [45, -60], [60, 0], [50, -70], [50, 0], [45, 80], [40, -40], [70, 0], [50, 50], [45, -90], [45, 40], [60, 0], [50, -40], [50, 40], [90, 0]],
    cones: [[100, 0], [215, -2.5], [270, 2.5], [355, 2.5], [440, -2.5], [520, 2.5], [610, 0], [700, -2], [770, -2.5]],
    boosts: [[50, 0], [165, 0], [410, 0], [620, 0], [790, 0]],
    traffic: [[90, 2.4, 13], [170, -2.4, 14], [250, 2.4, 13], [340, -2.4, 15], [420, 2.4, 13], [500, -2.4, 14], [590, 2.4, 13], [680, -2.4, 15], [760, 2.4, 13], [840, -2.4, 14]],
  },
];

export const TRACKS: Track[] = TRACK_SPECS.map(buildTrack);

export const CAR = { vmax: 26, accel: 9, offVmax: 11, yawMax: 78, boost: 1.4, wheelMax: 220, rail: 4.2, halfW: 0.75, halfL: 1.2, carHalfW: 0.85, carHalfL: 1.9 };
/** Where the steering wheel sits on screen (fractions of width / height) and its size. */
export const WHEEL_SCREEN = { x: 0.5, y: 0.79, diameter: 0.48 };
export const COUNTDOWN = 2.4;

// ---------- the script ----------

export const WHEEL_RACE_SOURCE = `// Wheel race: builds the track along its centre line, drives the kart (it speeds up by itself;
// you steer with the wheel), runs traffic, cones, boosts, checkpoints, the clock and the medal,
// keeps the chase camera behind the kart and the steering wheel at the bottom of the view, and
// records the ghost of your best run.
const TRACKS = __TRACKS__;
const CAR = ${JSON.stringify(CAR)};
const WHEEL = ${JSON.stringify(WHEEL_SCREEN)};
const COUNTDOWN = ${COUNTDOWN};
${PROGRESS_JS}
// ---- the centre line ----
function at(T, s) {
  const n = T.hd.length, c = Math.max(0, Math.min(T.len - 1e-6, s));
  const i = Math.min(n - 1, Math.floor(c / T.step)), k = (c - i * T.step) / T.step;
  const p0 = T.pts[i], p1 = T.pts[i + 1];
  const h0 = T.hd[Math.max(0, i - (k < 0.5 ? 1 : 0))], h1 = T.hd[Math.min(n - 1, i + (k < 0.5 ? 0 : 1))];
  const kk = k < 0.5 ? k + 0.5 : k - 0.5;
  return { x: p0[0] + (p1[0] - p0[0]) * k, z: p0[1] + (p1[1] - p0[1]) * k, h: h0 + (h1 - h0) * kk };
}
function place(T, s, lat) { const a = at(T, s); return { x: a.x + Math.cos(a.h) * lat, z: a.z + Math.sin(a.h) * lat, h: a.h }; }
/** Nearest point of the centre line to (x, z), searching around step \`hint\`: { i, s, lat }. */
function nearest(T, x, z, hint) {
  let best = null;
  const n = T.hd.length;
  for (let i = Math.max(0, hint - 4); i <= Math.min(n - 1, hint + 14); i++) {
    const p0 = T.pts[i], p1 = T.pts[i + 1];
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], l2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - p0[0]) * dx + (z - p0[1]) * dz) / l2));
    const px = p0[0] + dx * t, pz = p0[1] + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) {
      const h = T.hd[i];
      best = { i, d, s: (i + t) * T.step, lat: (x - px) * Math.cos(h) + (z - pz) * Math.sin(h) };
    }
  }
  return best;
}
// ---- rotations (yaw about Y, then the object's own pitch and roll) ----
function quatYPR(yaw, pitch, roll) {
  const y = yaw * Math.PI / 360, p = pitch * Math.PI / 360, r = roll * Math.PI / 360;
  const qy = [0, Math.sin(y), 0, Math.cos(y)], qx = [Math.sin(p), 0, 0, Math.cos(p)], qz = [0, 0, Math.sin(r), Math.cos(r)];
  const mul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  return mul(mul(qy, qx), qz);
}
function orient(actor, yaw, pitch, roll) { if (!actor) return; const q = quatYPR(yaw, pitch, roll); actor.setQuaternion(q[0], q[1], q[2], q[3]); }
function deg(h) { return -h * 180 / Math.PI; }
function hash(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1); }

// ---- building the track ----
function build(st, game, T) {
  const W = T.width;
  for (let i = 0; i < T.hd.length; i += 2) {
    const j = Math.min(T.hd.length, i + 2);
    const a = T.pts[i], b = T.pts[j];
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, h = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
    const road = game.spawn("Road", [mx, 0, mz]); if (road) road.setRotation(0, deg(h), 0);
    if (i % 4 === 0) { const land = game.spawn("Shore", [mx, -0.32, mz]); if (land) land.setRotation(0, deg(h), 0); }
    const dash = game.spawn("Lane dash", [mx, 0.11, mz]); if (dash) dash.setRotation(0, deg(h), 0);
    // Kerbs on the bends (red / white), plain edge lines on the straights.
    const bend = Math.abs(T.hd[Math.min(T.hd.length - 1, i + 1)] - T.hd[i]) > 0.002;
    for (const side of [-1, 1]) {
      const e = place(T, (i + 1) * T.step, side * (W / 2 + 0.35));
      const k = game.spawn(bend ? ((i / 2) % 2 ? "Kerb red" : "Kerb white") : "Edge line", [e.x, 0.1, e.z]);
      if (k) k.setRotation(0, deg(e.h), 0);
    }
    // Palms (by day) or lamps (at night) beside the road.
    if (T.night ? i % 4 === 0 && i > 2 : i % 6 === 0 && i > 2) {
      const side = T.night ? ((i / 4) % 2 ? 1 : -1) : hash(i) > 0.5 ? 1 : -1;
      if (T.night) {
        const l = place(T, i * T.step, side * (W / 2 + 1.6));
        const lamp = game.spawn("Lamp", [l.x, 0, l.z]); if (lamp) lamp.setRotation(0, deg(l.h) + (side > 0 ? 180 : 0), 0);
      } else {
        const p = place(T, i * T.step + hash(i + 7) * 8, side * (W / 2 + 4 + hash(i + 3) * 9));
        const palm = game.spawn("Palm", [p.x, 0, p.z]); if (palm) { palm.setRotation(0, hash(i) * 360, 0); const sc = 0.8 + hash(i + 11) * 0.5; palm.setScale(sc, sc, sc); }
      }
    }
  }
  // Start, checkpoints and the finish.
  const gate = (s, name) => { const g = place(T, s, 0); const a = game.spawn(name, [g.x, 0, g.z]); if (a) a.setRotation(0, deg(g.h), 0); return a; };
  gate(6, "Start line");
  st.gates = T.cps.map((s) => gate(s, "Checkpoint"));
  st.finishGate = gate(T.len - 2, "Finish line");
  st.cones = T.cones.map(([s, lat]) => { const p = place(T, s, lat); return { s, lat, a: game.spawn("Cone", [p.x, 0, p.z]), hit: false }; });
  st.boosts = T.boosts.map(([s, lat]) => { const p = place(T, s, lat); const a = game.spawn("Boost pad", [p.x, 0.12, p.z]); if (a) a.setRotation(0, deg(p.h), 0); return { s, lat }; });
  const cars = ["Car red", "Car blue", "Car white", "Car yellow"];
  st.traffic = T.traffic.map(([s, lat, u], i) => ({ s, lat, u, a: game.spawn(cars[i % cars.length], [0, 0, 0]), bump: 0 }));
}

// ---- steering wheel ----
function wheelCentre(game) { const sc = game.screen || { width: 390, height: 844 }; return { x: sc.width * WHEEL.x, y: sc.height * WHEEL.y, r: sc.width * WHEEL.diameter / 2 }; }
function angleAt(game, p) { const c = wheelCentre(game); return Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI; }

function crash(st, game, what, at) {
  if (st.t < st.safeUntil) return;
  st.safeUntil = st.t + 1.0;
  st.wobble = 1;
  if (what === "car") {
    st.v *= 0.45; st.crashes++; st.crashAt.push(Math.round(st.s));
    game.shake(0.35, 0.35); game.flash("#FF3B30", 0.12); game.vibrate(90);
    game.sound("smash", 0.8);
    game.burst(at, { color: "#FFD23C", color2: "#FFFFFF", count: 30, speed: 5, shape: "star" });
    game.popText("Crash!", [at[0], at[1] + 2, at[2]], { color: "#FF5A4F", size: 1 });
  } else if (what === "rail") {
    st.v *= 0.6;
    game.shake(0.22, 0.25); game.vibrate(50); game.sound("hit", 0.7);
    game.burst(at, { color: "#FFFFFF", color2: "#C9C2B0", count: 16, speed: 3 });
  }
}

function finish(st, game, won) {
  if (st.over) return;
  st.over = true;
  const T = st.T, time = st.t;
  const medal = !won ? 0 : time <= T.gold ? 3 : time <= T.silver ? 2 : 1;
  if (won && game.feed.mode) st.full = true;
  game.set("won", won);
  game.set("medal", ["", "Bronze", "Silver", "Gold"][medal]);
  game.set("resultStars", starLine(medal));
  if (won) {
    const best = recordLevel(game, st.levelNo, medal, Math.round(time * 10) / 10, fmt(time), true);
    if (best) {
      let g = {};
      try { g = JSON.parse(String(game.get("ghosts") || "{}")) || {}; } catch (e) { g = {}; }
      g[String(st.levelNo)] = st.rec.join(",");
      game.set("ghosts", JSON.stringify(g));
    }
    game.set("resultTitle", ["", "Bronze!", "Silver!", "Gold!"][medal]);
    game.set("resultLine1", fmt(time) + (best ? "  · new best!" : ""));
    game.set("resultLine2", "Gold " + fmt(T.gold) + " · Silver " + fmt(T.silver) + (st.crashes ? " · crashes " + st.crashes : " · no crashes"));
    game.set("canNext", st.levelNo < TRACKS.length);
    game.sound("cheer", 0.8); game.wait(0.2, () => game.sound("clear", 0.8));
    game.flash("#FFFFFF", 0.25);
    game.postPulse({ bloom: 1, vignette: 0.2 }, 1);
    const k = st.kart.position;
    for (let i = 0; i < 6; i++) game.wait(i * 0.12, () => game.burst([k[0] + game.random(-4, 4), 2 + game.random(0, 3), k[2] + game.random(-6, 2)], { color: game.pick(["#FF7A1A", "#FFD23C", "#3DB8FF", "#FFFFFF"]), color2: "#FFFFFF", count: 30, speed: 6, shape: "star" }));
    game.popText(["", "BRONZE", "SILVER", "GOLD"][medal], [k[0], k[1] + 3, k[2]], { color: ["", "#E08A4A", "#D9E2EC", "#FFD23C"][medal], size: 1.4, life: 1.5 });
  } else {
    game.set("resultTitle", "Time up!");
    game.set("resultLine1", Math.round(st.s / T.len * 100) + "% of the track");
    game.set("resultLine2", "Checkpoints add time · boost pads help · the rails slow you down");
    game.set("canNext", false);
    game.sound("over", 0.8); game.shake(0.2, 0.4);
  }
  game.wait(won ? 1.6 : 1.0, () => game.showScreen("Results"));
}

behaviour("Wheel race", {
  settings: { level: 0, night: false },
  start(me, game) {
    const st = this;
    const levelNo = Math.max(1, Math.min(TRACKS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    const T = TRACKS[levelNo - 1];
    // A night track plays in the night scene (and the other way round).
    if (!!T.night !== !!st.night) { st.redirect = true; game.goToScene(T.night ? "Night race" : "Race"); return; }
    st.T = T; st.levelNo = levelNo; st.over = false; st.t0 = game.time; st.t = -COUNTDOWN;
    st.s = 8; st.i = 2; st.lat = 0; st.v = 0; st.boostT = 0; st.cp = 0; st.crashes = 0; st.crashAt = []; st.safeUntil = -9; st.wobble = 0; st.lastRumble = 0;
    const p = place(T, st.s, 0);
    st.x = p.x; st.z = p.z; st.h = p.h; st.camH = p.h;
    st.wheel = { angle: 0, vel: 0, held: false, grab: 0, last: 0, lastT: 0, spin: 0 };
    st.kart = game.find("Kart"); st.wheelA = game.find("Wheel"); st.cam = game.camera;
    st.ghostA = game.find("Ghost");
    st.rec = []; st.recT = 0;
    build(st, game, T);
    // The ghost of the best run on this track, if there is one.
    st.ghost = null;
    try { const g = JSON.parse(String(game.get("ghosts") || "{}")); if (g && g[String(levelNo)]) st.ghost = String(g[String(levelNo)]).split(",").map(Number); } catch (e) { st.ghost = null; }
    if (st.ghostA) { if (st.ghost && st.ghost.length >= 6) st.ghostA.show(); else st.ghostA.hide(); }
    game.set("level", levelNo); game.set("trackName", T.name); game.set("speed", 0); game.set("timeLeft", T.time); st.timeLeft = T.time;
    game.set("cp", 0); game.set("cpTotal", T.cps.length); game.set("progressPct", 0); game.set("won", false); game.set("canNext", false); game.set("medal", "");
    game.set("goldTime", fmt(T.gold));
    // Countdown.
    ["3", "2", "1"].forEach((n, i) => game.wait(i * 0.8, () => { game.popText(n, [st.x, 3.2, st.z - 7], { color: "#FFFFFF", size: 1.6, life: 0.7 }); game.sound("click", 0.7); }));
    game.wait(COUNTDOWN, () => { game.popText("GO!", [st.x, 3.4, st.z - 8], { color: "#FFD23C", size: 2, life: 0.8 }); game.sound("whistle", 0.6); game.vibrate(30); });
    st.core = { at: (s) => at(T, s), place: (s, lat) => place(T, s, lat) };
    tick(st, game, 0);
  },
  update(me, game, dt) { if (!this.redirect) tick(this, game, dt); },
  on: {
    pointerDown(me, game, p) {
      const w = this.wheel;
      if (!w || this.over || game.feed.mode === "preview") return;
      const sc = game.screen || { width: 390, height: 844 };
      if (p.y < sc.height * 0.45) return;          // the wheel takes touches in the lower part of the screen
      w.held = true; w.vel = 0; w.last = angleAt(game, p); w.lastX = p.x; w.lastT = game.time;
      game.sound("click", 0.2);
    },
    pointerMove(me, game, p) {
      const w = this.wheel;
      if (!w || !w.held || game.feed.mode === "preview") return;
      const a = angleAt(game, p);
      let d = a - w.last; while (d > 180) d -= 360; while (d < -180) d += 360;
      // In a game feed a vertical swipe is the feed's, so the thumb drags sideways: the wheel turns as if
      // pushed at its top, full lock at 40% of the screen's width.
      if (game.feed.mode) { const sc = game.screen || { width: 390, height: 844 }; d = (p.x - w.lastX) * 160 / (sc.width * 0.4); }
      w.last = a; w.lastX = p.x;
      w.angle = Math.max(-CAR.wheelMax, Math.min(CAR.wheelMax, w.angle + d));
      const dt = Math.max(1 / 120, game.time - w.lastT); w.lastT = game.time;
      w.spin = d / dt;
    },
    pointerUp(me, game, p) {
      const w = this.wheel;
      if (!w || !w.held || game.feed.mode === "preview") return;
      w.held = false;
      // A flick keeps a little momentum before the wheel springs back (not a touch the feed took for its swipe).
      w.vel = p && p.cancelled ? 0 : Math.max(-500, Math.min(500, (w.spin || 0) * 0.35));
      w.spin = 0;
    },
  },
});

// The feed's preview card drives itself: it looks ahead, picks the lane away from the next car or cone
// (or onto a boost pad) and turns the wheel to point the kart there, following the road's own bends.
function demoStep(st, game, dt) {
  const T = st.T, w = st.wheel;
  w.held = true;
  if (st.t < 0 || st.over) return;
  const lanes = [0, 1.3, -1.3, 2.6, -2.6, 3.4, -3.4];
  const ahead = st.traffic.map((c) => [c.s, c.lat]).concat(st.cones.filter((c) => !c.hit).map((c) => [c.s, c.lat]))
    .filter((a) => a[0] > st.s - 2 && a[0] < st.s + 45);
  let want = 0;
  if (ahead.length) {
    const clear = (lane) => Math.min.apply(null, ahead.map((a) => Math.abs(a[1] - lane)));
    want = lanes.slice().sort((a, b) => (clear(b) >= 3 ? 1 : 0) - (clear(a) >= 3 ? 1 : 0) || Math.abs(a) - Math.abs(b))[0];
    if (clear(want) < 3) want = lanes.slice().sort((a, b) => clear(b) - clear(a))[0];
  }
  const boost = st.boosts.find((b) => !b.used && b.s > st.s && b.s < st.s + 25);
  if (boost && !ahead.some((a) => Math.abs(a[1] - boost.lat) < 3 && a[0] < boost.s + 8)) want = boost.lat;
  const k = Math.min(T.hd.length - 2, Math.floor((st.s + st.v * 0.25) / T.step));
  const curve = (T.hd[k + 1] - T.hd[k]) / T.step;
  const yawRate = CAR.yawMax * Math.PI / 180 * Math.max(0.35, Math.min(1, st.v / 12));
  const roadH = T.hd[Math.min(T.hd.length - 1, Math.floor(st.s / T.step))];
  let err = roadH + Math.atan((want - st.lat) / 9) - st.h;
  while (err > Math.PI) err -= 2 * Math.PI; while (err < -Math.PI) err += 2 * Math.PI;
  const target = Math.max(-200, Math.min(200, ((curve * st.v) / yawRate + err * 2.2) * 160));
  const step = 1500 * dt;
  w.angle += Math.max(-step, Math.min(step, target - w.angle));
}

/** One frame of the race. */
function tick(st, game, dt) {
    const T = st.T;
    st.t = game.time - st.t0 - COUNTDOWN;
    const racing = st.t >= 0 && !st.over;
    // ---- the wheel: follows the thumb while held, springs back to the middle when let go ----
    const w = st.wheel;
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    if (!w.held) {
      w.vel += (-55 * w.angle - 9 * w.vel) * dt;
      w.angle += w.vel * dt;
      if (Math.abs(w.angle) < 0.3 && Math.abs(w.vel) < 3) { w.angle = 0; w.vel = 0; }
    }
    w.angle = Math.max(-CAR.wheelMax, Math.min(CAR.wheelMax, w.angle));
    const steer = Math.max(-1, Math.min(1, w.angle / 160));
    // ---- the kart ----
    if (racing) {
      const offroad = Math.abs(st.lat) > T.width / 2 + 0.3;
      const top = (offroad ? CAR.offVmax : CAR.vmax) * (st.boostT > 0 ? CAR.boost : 1);
      if (st.v < top) st.v = Math.min(top, st.v + (st.boostT > 0 ? CAR.accel * 2.2 : CAR.accel) * dt);
      else st.v = Math.max(top, st.v - 14 * dt);
      st.boostT = Math.max(0, st.boostT - dt);
      const grip = Math.max(0.35, Math.min(1, st.v / 12));
      st.h += steer * CAR.yawMax * Math.PI / 180 * grip * dt;
      st.x += Math.sin(st.h) * st.v * dt;
      st.z -= Math.cos(st.h) * st.v * dt;
      const n = nearest(T, st.x, st.z, st.i);
      st.i = n.i; st.s = n.s; st.lat = n.lat;
      // The rail along the shore: slide along it, slower.
      const rail = T.width / 2 + CAR.rail;
      if (Math.abs(st.lat) > rail) {
        const back = Math.abs(st.lat) - rail, sign = Math.sign(st.lat), hh = T.hd[st.i];
        st.x -= Math.cos(hh) * back * sign; st.z -= Math.sin(hh) * back * sign; st.lat = sign * rail;
        // Turn the kart along the road.
        let dh = hh - st.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
        st.h += dh * 0.5;
        crash(st, game, "rail", [st.x, 0.6, st.z]);
      }
      if (offroad && st.t - st.lastRumble > 0.25) { st.lastRumble = st.t; game.shake(0.05, 0.15); game.vibrate(8); }
      // Traffic.
      for (const c of st.traffic) {
        if (Math.abs(c.s - st.s) < CAR.halfL + CAR.carHalfL && Math.abs(c.lat - st.lat) < CAR.halfW + CAR.carHalfW && st.t >= st.safeUntil) {
          const p = place(T, c.s, c.lat);
          crash(st, game, "car", [p.x, 0.8, p.z]);
          const away = st.lat >= c.lat ? 1 : -1;
          st.lat += away * 0.9; const q = place(T, st.s, st.lat); st.x = q.x; st.z = q.z;
          c.bump = 0.6; c.lat -= away * 0.5;
        }
      }
      // Cones.
      for (const c of st.cones) {
        if (c.hit || Math.abs(c.s - st.s) > CAR.halfL + 0.3 || Math.abs(c.lat - st.lat) > CAR.halfW + 0.3) continue;
        c.hit = true; st.v *= 0.82;
        const p = place(T, c.s + 12, c.lat + (c.lat >= st.lat ? 4 : -4));
        if (c.a) { game.tween(c.a, { position: [p.x, 0, p.z], rotation: [80, 200, 40] }, 0.6, { ease: "out" }); }
        game.sound("hit", 0.6); game.shake(0.1, 0.15); game.vibrate(25);
        game.burst([st.x, 0.6, st.z], { color: "#FF7A1A", color2: "#FFFFFF", count: 14, speed: 3 });
      }
      // Boost pads.
      for (const b of st.boosts) {
        if (b.used || Math.abs(b.s - st.s) > 2.2 || Math.abs(b.lat - st.lat) > 1.9) continue;
        b.used = true; st.boostT = 1.6;
        game.sound("whoosh", 0.9); game.postPulse({ bloom: 0.9, fringing: 0.7 }, 0.8); game.vibrate(30);
        game.popText("BOOST!", [st.x, 2.6, st.z - 4], { color: "#3DB8FF", size: 1.1 });
      }
      // Checkpoints.
      while (st.cp < T.cps.length && st.s >= T.cps[st.cp]) {
        const g = st.gates[st.cp];
        st.cp++; st.timeLeft += T.bonus;
        game.set("cp", st.cp);
        game.sound("point", 0.9); game.vibrate(20);
        game.popText("+" + T.bonus + " s", [st.x, 3, st.z - 6], { color: "#7CFF6B", size: 1.3 });
        if (g) game.burst([g.x, 4, g.z], { color: "#7CFF6B", color2: "#FFFFFF", count: 40, speed: 5, shape: "star" });
      }
      // The clock and the finish.
      st.timeLeft -= dt;
      const show = Math.max(0, Math.ceil(st.timeLeft));
      if (show !== game.get("timeLeft")) { game.set("timeLeft", show); if (show <= 5 && show > 0) game.sound("click", 0.6); }
      if (st.s >= T.len - 3) finish(st, game, true);
      else if (st.timeLeft <= 0) finish(st, game, false);
      // Ghost recording, ten times a second.
      st.recT += dt;
      if (st.recT >= 0.1) { st.recT -= 0.1; st.rec.push(Math.round(st.x * 10) / 10, Math.round(st.z * 10) / 10, Math.round(st.h * 100) / 100); }
    } else if (st.over) {
      st.v = Math.max(0, st.v - 10 * dt);
      st.x += Math.sin(st.h) * st.v * dt; st.z -= Math.cos(st.h) * st.v * dt;
    }
    game.set("speed", Math.round(st.v * 3.6));
    // A finished track counts in full (a game feed adds the tracks up).
    game.set("progressPct", st.full ? 100 : Math.round(Math.min(1, st.s / T.len) * 100));
    // Traffic drives along its lane.
    for (const c of st.traffic) {
      if (racing) c.s = Math.min(T.len - 4, c.s + c.u * dt);
      c.bump = Math.max(0, c.bump - dt);
      const p = place(T, c.s, c.lat);
      if (c.a) { c.a.setPosition(p.x, 0, p.z); orient(c.a, deg(p.h) + Math.sin(c.bump * 20) * c.bump * 30, 0, 0); }
    }
    // ---- the kart on screen ----
    st.wobble = Math.max(0, st.wobble - dt * 1.5);
    const lean = -steer * 9 * Math.min(1, st.v / 15);
    if (st.kart) { st.kart.setPosition(st.x, 0.05, st.z); orient(st.kart, deg(st.h) + Math.sin(st.wobble * 25) * st.wobble * 25, 0, lean); }
    // ---- the ghost ----
    if (st.ghost && st.ghostA && st.ghost.length >= 6) {
      const k = Math.max(0, st.t) / 0.1, i = Math.min(Math.floor(k), st.ghost.length / 3 - 2), f = Math.min(1, k - i);
      const g = st.ghost, a = i * 3, b = a + 3;
      st.ghostA.setPosition(g[a] + (g[b] - g[a]) * f, 0.05, g[a + 1] + (g[b + 1] - g[a + 1]) * f);
      orient(st.ghostA, deg(g[a + 2] + (g[b + 2] - g[a + 2]) * f), 0, 0);
    }
    // ---- the chase camera ----
    let dh = st.h - st.camH; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    st.camH += dh * Math.min(1, dt * 4);
    const boostK = st.boostT > 0 ? 1 : 0;
    st.camBack = (st.camBack || 9) + ((9 + boostK * 1.6) - (st.camBack || 9)) * Math.min(1, dt * 3);
    const cx = st.x - Math.sin(st.camH) * st.camBack, cz = st.z + Math.cos(st.camH) * st.camBack, cy = 5.6;
    const lx = st.x + Math.sin(st.camH) * 2.5, lz = st.z - Math.cos(st.camH) * 2.5, ly = 0.6;
    const pitch = Math.atan2(ly - cy, Math.hypot(lx - cx, lz - cz)) * 180 / Math.PI;
    if (st.cam) { st.cam.setPosition(cx, cy, cz); orient(st.cam, deg(st.camH), pitch, 0); }
    // ---- the wheel sits at the bottom of the view and turns with the steering ----
    if (st.wheelA && st.cam) {
      const fov = (st.cam.entity && st.cam.entity.camera) ? st.cam.entity.camera.fov : 70;
      const sc = game.screen || { width: 390, height: 844 };
      const aspect = sc.width / sc.height, D = 1.2, halfH = D * Math.tan(fov * Math.PI / 360);
      const up = -(WHEEL.y - 0.5) * 2 * halfH, size = WHEEL.diameter * 2 * halfH * aspect;
      const pr = pitch * Math.PI / 180, yr = st.camH;
      const f = [Math.sin(yr) * Math.cos(pr), Math.sin(pr), -Math.cos(yr) * Math.cos(pr)];
      const u = [-Math.sin(yr) * Math.sin(pr), Math.cos(pr), Math.cos(yr) * Math.sin(pr)];
      st.wheelA.setPosition(cx + f[0] * D + u[0] * up, cy + f[1] * D + u[1] * up, cz + f[2] * D + u[2] * up);
      st.wheelA.setScale(size, size, size);
      orient(st.wheelA, deg(st.camH), pitch, -w.angle);
    }
}
`.replace('__TRACKS__', JSON.stringify(TRACKS));

// ---------- the project ----------

interface Mat { emissive?: string; gloss?: number; unlit?: boolean; shadows?: boolean; batch?: boolean }
function prim(name: string, shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule', pos: Vec3, scale: Vec3, color: string, o: Mat = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: { color, gloss: o.gloss ?? 0.35, ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}) },
    castShadows: o.shadows ?? false, receiveShadows: true, ...(o.batch ? { batch: true } : {}),
  };
  b.physics = undefined;
  return b;
}
function child(o: SceneObject, parent: SceneObject): SceneObject { o.parent = parent.id; return o; }
function hidden(o: SceneObject): SceneObject { o.visible = false; o.position = [0, -50, 0]; return o; }

/** The player's kart: a low body, a nose, four fat wheels, a seat and a driver in a helmet. */
function kart(name: string, color: string, ghost = false): SceneObject[] {
  const g = newObject('group', name, [0, 0.05, 0]);
  const b = ghost ? '#BFE6FF' : color;
  const out = [g,
    child(prim(`${name} body`, 'box', [0, 0.38, 0], [1.3, 0.35, 2.2], b, { gloss: 0.7, shadows: !ghost }), g),
    child(prim(`${name} nose`, 'box', [0, 0.36, -1.25], [1.0, 0.25, 0.5], b, { gloss: 0.7 }), g),
    child(prim(`${name} bumper`, 'box', [0, 0.3, -1.55], [1.45, 0.16, 0.18], ghost ? '#DDF2FF' : '#1C1F26'), g),
    child(prim(`${name} wing`, 'box', [0, 0.85, 1.1], [1.5, 0.08, 0.35], ghost ? '#DDF2FF' : '#1C1F26'), g),
    child(prim(`${name} seat`, 'box', [0, 0.65, 0.35], [0.7, 0.4, 0.6], ghost ? '#DDF2FF' : '#1C1F26'), g),
    child(prim(`${name} driver`, 'capsule', [0, 1.0, 0.15], [0.55, 0.7, 0.5], ghost ? '#FFFFFF' : '#2B6CFF', { gloss: 0.4 }), g),
    child(prim(`${name} helmet`, 'sphere', [0, 1.45, 0.1], [0.55, 0.55, 0.55], ghost ? '#FFFFFF' : '#FFFFFF', { gloss: 0.9 }), g),
    child(prim(`${name} visor`, 'box', [0, 1.45, -0.15], [0.42, 0.18, 0.12], ghost ? '#BFE6FF' : '#14161B', { gloss: 1 }), g),
  ];
  for (const [x, z] of [[-0.75, -0.85], [0.75, -0.85], [-0.75, 0.8], [0.75, 0.8]]) {
    const w = child(prim(`${name} wheel ${x < 0 ? 'L' : 'R'}${z < 0 ? 'F' : 'B'}`, 'cylinder', [x, 0.32, z], [0.62, 0.32, 0.62], ghost ? '#DDF2FF' : '#202228'), g);
    w.rotation = [0, 0, 90];
    out.push(w);
  }
  if (ghost) g.about = 'The ghost of your best run on this track (shown when there is one).';
  else g.about = 'Your kart. The Wheel race script drives it; you steer with the wheel.';
  return out;
}

function trafficCar(name: string, color: string): SceneObject[] {
  const g = hidden(newObject('group', name, [0, 0, 0]));
  g.about = 'Template: a car in the traffic.';
  const out = [g,
    child(prim(`${name} body`, 'box', [0, 0.55, 0], [1.8, 0.6, 3.8], color, { gloss: 0.75, batch: true }), g),
    child(prim(`${name} cabin`, 'box', [0, 1.1, 0.25], [1.55, 0.55, 2.0], '#2A3442', { gloss: 0.9, batch: true }), g),
    child(prim(`${name} lights`, 'box', [0, 0.6, 1.92], [1.5, 0.14, 0.06], '#FF2D2D', { emissive: '#FF2D2D', batch: true }), g),
  ];
  for (const [x, z] of [[-0.85, -1.2], [0.85, -1.2], [-0.85, 1.2], [0.85, 1.2]]) {
    const w = child(prim(`${name} wheel ${x}${z}`, 'cylinder', [x, 0.32, z], [0.6, 0.25, 0.6], '#1A1C20', { batch: true }), g);
    w.rotation = [0, 0, 90];
    out.push(w);
  }
  return out;
}

/** The steering wheel: a rim (torus turned to face the camera), three spokes, a hub and a grip mark at the top. */
function steeringWheel(): SceneObject[] {
  const g = newObject('group', 'Wheel', [0, 0, 0]);
  g.about = 'The steering wheel. The Wheel race script keeps it at the bottom of the view and turns it with the steering; touch the lower part of the screen and turn it with your thumb.';
  const out: SceneObject[] = [g];
  // The rim: 24 short bars round a circle; the four at the top are the orange grip.
  const N = 24, R = 0.43;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const top = Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.3;
    const seg = child(prim(`Wheel rim ${i + 1}`, 'box', [Math.cos(a) * R, Math.sin(a) * R, 0], [0.13, 0.085, 0.07], top ? '#FF7A1A' : '#23262F', { gloss: 0.6, emissive: top ? '#A84300' : '#14161C' }), g);
    seg.rotation = [0, 0, (a * 180) / Math.PI + 90];
    out.push(seg);
  }
  const hub = child(prim('Wheel hub', 'cylinder', [0, 0, 0.04], [0.2, 0.05, 0.2], '#FF7A1A', { emissive: '#7A2E00', gloss: 0.8 }), g);
  hub.rotation = [90, 0, 0];
  out.push(
    child(prim('Wheel spoke left', 'box', [-0.22, -0.02, 0.02], [0.4, 0.07, 0.04], '#2C303B'), g),
    child(prim('Wheel spoke right', 'box', [0.22, -0.02, 0.02], [0.4, 0.07, 0.04], '#2C303B'), g),
    child(prim('Wheel spoke down', 'box', [0, -0.22, 0.02], [0.07, 0.4, 0.04], '#2C303B'), g),
    hub,
  );
  return out;
}

const DAY_POST: PostSettings = { enabled: true, bloom: 0.25, bloomThreshold: 0.8, vignette: 0.3, saturation: 1.12, contrast: 1.05, brightness: 1.0, fringing: 0, sharpen: 0.15 };
const NIGHT_POST: PostSettings = { enabled: true, bloom: 0.75, bloomThreshold: 0.5, vignette: 0.45, saturation: 1.15, contrast: 1.08, brightness: 1.05, fringing: 0.05, sharpen: 0.1 };

function raceScene(name: string, night: boolean, script: { id: string; name: string }, hudId: string): Scene {
  const s = newScene(name, '3d');
  s.post = { ...(night ? NIGHT_POST : DAY_POST) };
  s.look = night ? 'night' : 'sunny';
  s.lookOverrides = night
    ? { sky: '#0A1030', horizon: '#2A3270', ambient: '#6670A8', sun: '#9FB4FF', sunIntensity: 0.9, shadows: false, fog: true, fogColor: '#0B1030', fogStart: 30, fogEnd: 120, exposure: 1.1, toneMapping: 'aces' }
    : { sky: '#5EB8F2', horizon: '#CFEFFF', ambient: '#BFD6E6', sun: '#FFF3DA', sunIntensity: 2.3, shadows: true, fog: true, fogColor: '#BFE3F7', fogStart: 50, fogEnd: 170, exposure: 1.0, toneMapping: 'aces' };
  s.floorY = null;
  s.gravity = 0;
  s.transition = 'fade';
  s.about = night
    ? 'The night coast road: lamps along the road, the kart\'s headlight. The Wheel race script builds the track from its data.'
    : 'The coast road by day: sea all around, a strip of sand with palms. The Wheel race script builds the track from its data.';
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 5.2, 9];
  cam.rotation = [-18, 0, 0];
  cam.camera = { fov: 72, ortho: false, orthoHeight: 8, near: 0.1, far: 260, main: true, clearColor: night ? '#070B22' : '#9ED6F7' };
  cam.about = 'The chase camera: the script keeps it behind and above the kart.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: night ? '#9FB4FF' : '#FFF3DA', intensity: night ? 0.9 : 2.2, shadows: !night };
  sun.rotation = [-55, 30, 0];
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const sea = prim('Sea', 'plane', [0, -0.55, -300], [1400, 1, 1400], night ? '#0B1A3C' : '#1F8FD6', { gloss: 0.85 });
  sea.about = 'The sea under everything.';
  const race = newObject('group', 'Race', [0, 0, 0]);
  race.about = 'Runs the race: the Wheel race script.';
  race.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, night })];
  const k = kart('Kart', '#FF7A1A');
  if (night) {
    const head = newObject('light', 'Headlight', [0, 1.2, -1.6]);
    head.light = { type: 'spot', color: '#FFF1C9', intensity: 3.5, shadows: false, range: 40, angle: 55 };
    head.rotation = [80, 0, 0];
    head.parent = k[0].id;
    k.push(head);
    const glow = newObject('light', 'Kart glow', [0, 2.5, 0.5]);
    glow.light = { type: 'point', color: '#FFE2C4', intensity: 1.2, shadows: false, range: 9 };
    glow.parent = k[0].id;
    k.push(glow);
  }
  const ghost = kart('Ghost', '#BFE6FF', true);
  const W = ROAD_WIDTH;
  const templates: SceneObject[] = [
    hidden(prim('Road', 'box', [0, 0, 0], [W, 0.2, 8.5], night ? '#40465C' : '#4A4F5C', { gloss: 0.25, batch: true })),
    hidden(prim('Shore', 'box', [0, 0, 0], [W + 24, 0.4, 16.5], night ? '#3A3550' : '#E9D6A3', { gloss: 0.1, batch: true })),
    hidden(prim('Lane dash', 'box', [0, 0, 0], [0.22, 0.02, 3.2], '#F4F1E6', { batch: true, unlit: night })),
    hidden(prim('Kerb red', 'box', [0, 0, 0], [0.7, 0.22, 8.2], '#E5383B', { batch: true })),
    hidden(prim('Kerb white', 'box', [0, 0, 0], [0.7, 0.22, 8.2], '#F4F1E6', { batch: true })),
    hidden(prim('Edge line', 'box', [0, 0, 0], [0.25, 0.22, 8.2], '#F4F1E6', { batch: true, unlit: night })),
    hidden(prim('Cone', 'cone', [0, 0, 0], [0.55, 0.8, 0.55], '#FF6B1A', { gloss: 0.5, emissive: night ? '#8A2E00' : undefined })),
  ];
  for (const t of templates) t.about = `Template: ${t.name.toLowerCase()}, spawned along the track.`;
  // Boost pad: a glowing plate with two chevrons.
  const boost = hidden(newObject('group', 'Boost pad', [0, 0, 0]));
  boost.about = 'Template: a boost pad. Drive over it for a burst of speed.';
  templates.push(boost,
    child(prim('Boost plate', 'box', [0, 0, 0], [3.2, 0.04, 4], '#0E5E9E', { emissive: '#0B4C86', batch: true }), boost),
    child(prim('Boost chevron 1', 'box', [0, 0.03, -0.6], [2.2, 0.03, 0.5], '#3DE0FF', { emissive: '#3DE0FF', batch: true }), boost),
    child(prim('Boost chevron 2', 'box', [0, 0.03, 0.6], [2.2, 0.03, 0.5], '#3DE0FF', { emissive: '#3DE0FF', batch: true }), boost),
  );
  // Gates: start, checkpoint (green), finish (chequered).
  const arch = (name: string, color: string, bannerColor: string, label: string): SceneObject[] => {
    const g = hidden(newObject('group', name, [0, 0, 0]));
    g.about = `Template: the ${name.toLowerCase()} across the road.`;
    const out = [g,
      child(prim(`${name} post L`, 'box', [-(W / 2 + 0.8), 3.4, 0], [0.4, 6.8, 0.4], '#E8ECF2', { batch: true }), g),
      child(prim(`${name} post R`, 'box', [W / 2 + 0.8, 3.4, 0], [0.4, 6.8, 0.4], '#E8ECF2', { batch: true }), g),
      child(prim(`${name} banner`, 'box', [0, 6.6, 0], [W + 2, 0.9, 0.2], bannerColor, { emissive: night ? bannerColor : undefined }), g),
    ];
    const t = words(`${name} label`, label, [0, 6.6, 0.12], 0.7, '#FFFFFF', g.id);
    out.push(t);
    if (color) out.push(child(prim(`${name} stripe`, 'box', [0, 0.115, 0], [W, 0.02, 0.8], color, { unlit: true }), g));
    return out;
  };
  templates.push(...arch('Start line', '#F4F1E6', '#2B6CFF', 'START'), ...arch('Checkpoint', '#7CFF6B', '#1FA34A', 'CHECKPOINT +TIME'), ...arch('Finish line', '#14161B', '#14161B', 'FINISH'));
  // Palms by day, lamps by night.
  const palm = hidden(newObject('group', 'Palm', [0, 0, 0]));
  palm.about = 'Template: a palm tree beside the road.';
  templates.push(palm,
    child(prim('Palm trunk', 'cylinder', [0, 2.2, 0], [0.38, 4.4, 0.38], '#8A5A33', { batch: true, shadows: true }), palm),
    child(prim('Palm crown', 'sphere', [0, 4.6, 0], [3.2, 0.9, 3.2], '#2F9E44', { batch: true, shadows: true }), palm),
    child(prim('Palm top', 'sphere', [0.2, 5.0, 0.1], [1.8, 0.8, 1.8], '#3CB95A', { batch: true }), palm),
    child(prim('Palm coconut', 'sphere', [0.3, 4.15, 0.2], [0.35, 0.35, 0.35], '#5C3A1E', { batch: true }), palm),
  );
  const lamp = hidden(newObject('group', 'Lamp', [0, 0, 0]));
  lamp.about = 'Template: a street lamp; its bulb glows (bloom).';
  templates.push(lamp,
    child(prim('Lamp pole', 'cylinder', [0, 2.6, 0], [0.16, 5.2, 0.16], '#7C8494', { batch: true }), lamp),
    child(prim('Lamp arm', 'box', [-0.9, 5.15, 0], [1.8, 0.12, 0.12], '#7C8494', { batch: true }), lamp),
    child(prim('Lamp bulb', 'sphere', [-1.7, 5.0, 0], [0.7, 0.4, 0.7], '#FFE6A8', { emissive: '#FFD27A', unlit: true, batch: true }), lamp),
    child(prim('Lamp pool', 'cylinder', [-1.7, 0.115, 0], [6, 0.01, 6], '#6E6544', { unlit: true, batch: true }), lamp),
  );
  for (const [n, c] of [['Car red', '#E5383B'], ['Car blue', '#2B6CFF'], ['Car white', '#E8ECF2'], ['Car yellow', '#FFC93C']] as Array<[string, string]>) templates.push(...trafficCar(n, c));
  s.objects.push(sea, ...k, ...ghost, ...steeringWheel(), ...templates, race);
  s.hud = [hudId];
  s.rules = [
    saveProgressRule(),
    rule('Save the ghost', 'progress', [when('varChanged', { name: 'ghosts' })], [act('save')], 'The best run\'s ghost is saved on the device.'),
    rule('Last seconds', 'race', [when('varCompare', { name: 'timeLeft', op: 'lte', value: 5 }), when('varCompare', { name: 'timeLeft', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.45, saturation: -0.2, seconds: 0.8 }), act('vibrate', { ms: 30 })], 'Five seconds left: the screen darkens at the edges.'),
  ];
  return s;
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D2DCE8', panel: 'rgba(12,22,40,0.84)', gold: '#FFD23C' };

export function wheelRushProject(): Project {
  const p = newProject('Wheel Rush', '3d');
  p.example = 'wheelrush';
  p.settings.ui = { theme: 'sport', primary: '#FF7A1A', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(14,24,44,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('ghosts', '{}', true), newVariable('trackName', ''), newVariable('speed', 0), newVariable('timeLeft', 20),
    newVariable('cp', 0), newVariable('cpTotal', 0), newVariable('progressPct', 0), newVariable('medal', ''), newVariable('goldTime', ''),
  ];

  const script = newScript('Wheel race', 'developer', WHEEL_RACE_SOURCE);
  script.steps = [
    'Build the track along its centre line: road, sand, kerbs on the bends, palms (or lamps at night), cones, boost pads, gates and traffic.',
    'Count down 3, 2, 1, GO; the kart then speeds up by itself.',
    'Touch the lower part of the screen and turn your thumb around the wheel: the wheel turns with it and the kart steers by how far it is turned; let go and it springs back to the middle (a flick keeps some momentum).',
    'Off the road the kart slows down; the rail along the shore slows it more; traffic and cones knock speed off; boost pads give a burst.',
    'Checkpoints add seconds to the clock; reach the finish before it runs out. Medals: gold, silver, bronze by time. The best run is saved as a ghost.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this track (0 = the chosen one)', value: 0, min: 0, max: TRACKS.length, step: 1 },
    { key: 'night', label: 'This is the night scene', value: false },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each track tile from the saved progress: medal stars, best time, lock.', 'Tap an open track to race it.'];
  picker.settings = [{ key: 'count', label: 'Tracks', value: TRACKS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Race HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{trackName}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: 'CP {cp}/{cpTotal}', anchor: 'top', align: 'left', size: 'small', color: '#7CFF6B' }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'bar', bind: 'progressPct', max: 100, anchor: 'top', align: 'center', color: '#FFD23C' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Gold {goldTime}', anchor: 'top', align: 'right', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: '{speed} km/h', anchor: 'bottom', align: 'left', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Turn the wheel ↻', anchor: 'bottom', align: 'right', size: 'small', color: '#D2DCE8' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{trackName} · gold {goldTime}', anchor: 'center', color: '#D2DCE8' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Tracks', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'WHEEL RUSH', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Spin the wheel. Beat the clock.', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'button', text: 'Race', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars} medals', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  const day = raceScene('Race', false, script, hud.id);
  const night = raceScene('Night race', true, script, hud.id);

  // ---- tracks: a 2D level select ----
  const tiles = levelTiles(TRACKS.map((t) => t.name), {
    w: 3.25, h: 2.6, gap: 0.3, cols: 2, center: [0, -0.9], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6EEF7',
    labelSize: 0.42, starsSize: 0.46, infoSize: 0.32, labelY: 0.55, starsY: -0.45, infoY: -0.95, sub: { color: '#D2DCE8', size: 0.26, y: 0.12 },
  }, lockArt.id, TRACKS.map((t) => `${t.night ? 'Night · ' : ''}${Math.round(t.len)} m${t.traffic.length ? ' · traffic' : ''}`));
  const levelDecor = [
    quad('Road stripe', [0, 6.2, -0.5], 9, 1.2, '#2B2F3D', { ignoreTaps: true }),
    quad('Road dash 1', [-2.4, 6.2, -0.45], 1.2, 0.16, '#F4F1E6', { ignoreTaps: true }),
    quad('Road dash 2', [0, 6.2, -0.45], 1.2, 0.16, '#F4F1E6', { ignoreTaps: true }),
    quad('Road dash 3', [2.4, 6.2, -0.45], 1.2, 0.16, '#F4F1E6', { ignoreTaps: true }),
  ];
  const levels = levelsScene('#0E1830', 8.2, { ...DAY_POST, bloom: 0.3 }, tiles, picker, { count: TRACKS.length, playScene: 'Race', tileColor: '#2B6CFF', doneColor: '#1FA34A', lockedColor: '#2A3346', perfectColor: '#E0A100' }, levelsHudScreen.id, levelDecor);

  // ---- menu: the kart parked on the coast road at sunset, the wheel turning ----
  const menu = newScene('Menu', '3d');
  menu.post = { ...DAY_POST, bloom: 0.45, bloomThreshold: 0.7, vignette: 0.4 };
  menu.look = 'sunny';
  menu.lookOverrides = { sky: '#FF9A5A', horizon: '#FFD9A0', ambient: '#E8B9A0', sun: '#FFD0A0', sunIntensity: 1.8, shadows: true, fog: true, fogColor: '#FFC48A', fogStart: 25, fogEnd: 90, exposure: 1.05, toneMapping: 'aces' };
  menu.floorY = null;
  menu.gravity = 0;
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 3.4, 9.5];
  mcam.rotation = [-15, 0, 0];
  mcam.camera = { fov: 62, ortho: false, orthoHeight: 8, near: 0.1, far: 200, main: true, clearColor: '#FFB27A' };
  menu.objects = menu.objects.filter((o) => o.name !== 'Ground');
  const msea = prim('Sea', 'plane', [0, -0.55, -60], [400, 1, 400], '#2A7FC0', { gloss: 0.9 });
  const mroad = prim('Road', 'box', [0, 0, -20], [9, 0.2, 70], '#4A4F5C');
  const mshore = prim('Shore', 'box', [0, -0.3, -20], [32, 0.4, 72], '#E9D6A3');
  const mk = kart('Kart', '#FF7A1A');
  mk[0].rotation = [0, 145, 0];
  mk[0].position = [0, 0.05, 0.5];
  mk[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.04, speed: 2.2 })];
  const dashes = [0, 1, 2, 3, 4].map((i) => prim(`Dash ${i + 1}`, 'box', [0, 0.11, -4 - i * 8], [0.22, 0.02, 3.2], '#F4F1E6'));
  const palms: SceneObject[] = [];
  [[-7, -6], [6.5, -14], [-8, -22], [7, -30], [-6.5, -38]].forEach(([x, z], i) => {
    const pg = newObject('group', `Palm ${i + 1}`, [x, 0, z]);
    palms.push(pg,
      child(prim(`Palm ${i + 1} trunk`, 'cylinder', [0, 2.2, 0], [0.38, 4.4, 0.38], '#8A5A33', { shadows: true }), pg),
      child(prim(`Palm ${i + 1} crown`, 'sphere', [0, 4.6, 0], [3.2, 0.9, 3.2], '#2F9E44', { shadows: true }), pg));
  });
  const sunDisc = prim('Sunset', 'sphere', [-30, 9, -120], [26, 26, 26], '#FFE3A0', { emissive: '#FFB45A', unlit: true });
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the medal total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: TRACKS.length, playScene: 'Race' })];
  menu.objects.push(msea, mshore, mroad, ...dashes, ...palms, sunDisc, ...mk, counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Engine', 'menu', [when('every', { seconds: 2.5 })], [act('burst', { at: 'Kart', color: '#D9D9D9', color2: '#FFFFFF', count: 8, speed: 1, lift: 0.4 })])];

  p.scenes = [menu, levels, day, night];
  p.start = menu.id;
  return p;
}
