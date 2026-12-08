/**
 * Tunnel Glide: fly a little glider down a winding, twisting tunnel of neon rings. Drag anywhere to
 * steer inside the tube; walls, slots, spinning blades and orbiting mines come at you faster and
 * faster; fly through the gold gates for points (a run of gates builds a combo). Three shields per
 * run. Six tunnels, each with its own palette, twist and mix of obstacles, plus an endless run that
 * keeps speeding up. Stars per tunnel: finish (1), take 60% of the gates (2), take 90% without a
 * crash (3). Bloom, fog and a slow camera roll give the psychedelic depth.
 *
 * Built the way a studio user would: the tunnel rings, obstacle parts and gate bits are ordinary
 * primitives used as templates (pooled and recycled, never spawned mid-flight), the glider is a group of primitives with two Trail built-ins on its wing tips and a library Particle
 * emitter far ahead of it (space dust streaming past), the menus are screens with "Show when"
 * parts, saving and the level grid come from the shared level kit, and one developer script flies
 * the glider. The course and the hit tests are plain functions (TUNNEL_CORE) the tests also run.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../core/schema';
import { MEDALS_JS, act, el, levelGrid, levelSelectRunner, levelSelectScript, packImage, pauseScreen, resultsScreen, rule, saveRule, progressVariables, when, words } from './levelkit';

// ---------- the course and the flight rules (no engine calls; the tests run this too) ----------

export const TUNNEL_CORE = `// ---- Tunnel Glide core: the tunnel, the course and the hit tests ----
// The tunnel runs along -z; s is the distance flown (world z = -s). Positions across the tube are
// x (right) and y (up), measured from the tunnel's middle line at that distance.
const TUBE_R = 3.2;      // rings are drawn at this radius
const FLY_R = 2.45;      // the glider's centre stays inside this circle
const GLIDER_R = 0.3;    // the glider's size for hits
const GATE_R = 0.95;     // fly within this of a gate's centre to take it
const RING_GAP = 3;      // metres between rings
const SIDES = 8;         // segments per ring
const BLADE_T = 0.3;     // half thickness of a blade
const HUB_R = 0.5;       // the hub in the middle of a blade
const START_S = 80;      // the first obstacle
const LEVELS = [
  { name: "Violet Drift", length: 700, v0: 15, v1: 20, seed: 11, twist: 1.2, roll: 6, curve: [3.2, 60, 2.2, 75], gap: [1.25, 1.7], gates: 0.85, hard: [0, 0.25],
    mix: { wall: 4, slot: 2, orbs: 1 }, palette: ["#B44CFF", "#FF4FD8", "#5B8CFF", "#38E1FF"], hazard: "#FF3D6E" },
  { name: "Sunset Coil", length: 850, v0: 17, v1: 23, seed: 23, twist: 2.4, roll: 9, curve: [4, 55, 2.6, 70], gap: [1.1, 1.55], gates: 0.85, hard: [0.15, 0.4],
    mix: { wall: 3, slot: 3, blade: 2 }, palette: ["#FF8A1F", "#FF3D6E", "#FFD23C", "#FF5FA2"], hazard: "#3DF5FF" },
  { name: "Acid Bloom", length: 950, v0: 19, v1: 26, seed: 37, twist: -2.6, roll: 11, curve: [4.4, 50, 3, 62], gap: [1.0, 1.45], gates: 0.85, hard: [0.25, 0.55],
    mix: { blade: 3, orbs: 3, slot: 2, wall: 1 }, palette: ["#7CFF4F", "#2DFFB0", "#E8FF3D", "#3DDC84"], hazard: "#FF3DCB" },
  { name: "Deep Ion", length: 1050, v0: 21, v1: 29, seed: 41, twist: 3.4, roll: 13, curve: [4.8, 46, 3.4, 58], gap: [0.95, 1.35], gates: 0.85, hard: [0.35, 0.7],
    mix: { fan: 3, cross: 2, slot: 2, wall: 1 }, palette: ["#3D7BFF", "#00E5FF", "#7A5CFF", "#B3F3FF"], hazard: "#FFB020" },
  { name: "Prism Storm", length: 1150, v0: 23, v1: 32, seed: 53, twist: -4, roll: 15, curve: [5, 42, 3.6, 54], gap: [0.9, 1.25], gates: 0.85, hard: [0.45, 0.85],
    mix: { wall: 2, slot: 2, blade: 2, cross: 2, orbs: 2, fan: 2 }, palette: ["#FF3D3D", "#FFB020", "#FFF23D", "#3DFF8A", "#3DB8FF", "#A63DFF"], hazard: "#FFFFFF" },
  { name: "Event Horizon", length: 1250, v0: 25, v1: 35, seed: 67, twist: 5, roll: 18, curve: [5.4, 40, 4, 50], gap: [0.85, 1.15], gates: 0.85, hard: [0.6, 1],
    mix: { slot: 3, cross: 3, fan: 3, orbs: 2, wall: 1 }, palette: ["#FF2E88", "#9D3DFF", "#00E5FF", "#FF6BD5"], hazard: "#FFE14D" },
];
// The endless run: everything, faster and tighter the further you get (ramps over "length" metres).
const ENDLESS = { name: "Endless", length: 4000, v0: 18, v1: 40, seed: 0, twist: 3, roll: 14, curve: [4.6, 48, 3.2, 60], gap: [0.8, 1.5], gates: 0.8, hard: [0.1, 1],
  mix: { wall: 2, slot: 2, blade: 2, cross: 2, orbs: 2, fan: 2 }, palette: ["#FF3DCB", "#9D3DFF", "#3D7BFF", "#00E5FF", "#3DFF8A", "#FFD23C"], hazard: "#FFFFFF" };

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function dir(deg) { const a = deg * Math.PI / 180; return [Math.cos(a), Math.sin(a)]; }
/** Where the tunnel's middle line is at distance s ([x, y]). */
function centre(spec, s) {
  const c = spec.curve;
  return [c[0] * Math.sin(s / c[1]) + c[0] * 0.35 * Math.sin(s / (c[1] * 0.41) + 1.3),
          c[2] * Math.sin(s / c[3] + 0.7) + c[2] * 0.3 * Math.sin(s / (c[3] * 0.53) + 2.1)];
}
/** Cruising speed at distance s: it rises over the level. */
function speedAt(spec, s) { return Math.min(spec.v1, spec.v0 + (spec.v1 - spec.v0) * Math.max(0, s) / spec.length); }
function hardAt(spec, s) { return Math.min(1, spec.hard[0] + (spec.hard[1] - spec.hard[0]) * Math.max(0, s) / spec.length); }
/** An obstacle's turn at flight time t (spinning ones turn). */
function frameAngle(o, t) { return o.ang + (o.spin || 0) * t; }

/** True when a glider of radius r at (x, y) touches obstacle o at flight time t. */
function blockedAt(o, x, y, t, r) {
  const a = frameAngle(o, t);
  if (o.type === "wall" || o.type === "fan") { const n = dir(a); return x * n[0] + y * n[1] > o.d - r; }
  if (o.type === "slot") { const n = dir(a); const v = x * n[0] + y * n[1]; return Math.abs(v - o.c) > o.w / 2 - r; }
  if (o.type === "blade" || o.type === "cross") {
    if (Math.hypot(x, y) < HUB_R + r) return true;
    for (let k = 0; k < o.arms; k++) { const u = dir(a + k * 180 / o.arms); if (Math.abs(x * u[1] - y * u[0]) < BLADE_T + r) return true; }
    return false;
  }
  if (o.type === "orbs") {
    if (o.core && Math.hypot(x, y) < o.size + r) return true;
    for (let i = 0; i < o.n; i++) { const d = dir(a + i * 360 / o.n); if (Math.hypot(x - d[0] * o.rad, y - d[1] * o.rad) < o.size + r) return true; }
    return false;
  }
  return false;
}

function pickKind(mix, R) {
  let total = 0;
  for (const k in mix) total += mix[k];
  let x = R() * total;
  for (const k in mix) { x -= mix[k]; if (x <= 0) return k; }
  return Object.keys(mix)[0];
}

function makeObstacle(kind, s, R, hard) {
  const ang = Math.floor(R() * 16) * 22.5;
  const turn = R() < 0.5 ? -1 : 1;
  if (kind === "wall") return { type: "wall", s, ang, d: 0.55 - R() * 0.9 - hard * 0.45 };
  if (kind === "fan") return { type: "fan", s, ang, d: 0.35 - hard * 0.55, spin: turn * (28 + hard * 42) };
  if (kind === "slot") return { type: "slot", s, ang, c: (R() * 2 - 1) * (0.6 + hard * 0.6), w: 2.5 - hard * 0.75 };
  if (kind === "blade") return { type: "blade", s, ang, arms: 1, spin: turn * (35 + hard * 60) };
  if (kind === "cross") return { type: "cross", s, ang, arms: 2, spin: turn * (25 + hard * 45) };
  const n = 3 + Math.floor(R() * (2 + hard * 2));
  return { type: "orbs", s, ang, n, rad: 1.35 + R() * 0.8, size: 0.5 + hard * 0.12, spin: hard > 0.3 ? turn * (20 + hard * 50) : 0, core: hard > 0.55 && R() < 0.5 };
}

/** Sample points across the tube (a polar grid) that are clear of o at time t. */
function clearSpots(o, t, r) {
  const out = [];
  for (let ri = 0; ri <= 5; ri++) {
    const rad = FLY_R * ri / 5, n = ri === 0 ? 1 : ri * 8;
    for (let k = 0; k < n; k++) { const d = dir(k * 360 / n + ri * 11); const x = d[0] * rad, y = d[1] * rad; if (!blockedAt(o, x, y, t, r)) out.push([x, y]); }
  }
  return out;
}

/**
 * The course: obstacles and gates in order of distance. Built step by step (the endless run keeps
 * asking for more). Gates sit just after an obstacle, near a spot that is clear of it.
 */
function courseMaker(spec, seed) {
  const R = rng(seed);
  const st = { list: [], s: START_S, t: 0, lastS: 0 };
  st.more = (upTo) => {
    while (st.s < upTo) {
      const hard = hardAt(spec, st.s);
      const o = makeObstacle(pickKind(spec.mix, R), st.s, R, hard);
      const v = speedAt(spec, st.s);
      st.t += (st.s - st.lastS) / v; st.lastS = st.s;
      st.list.push(o);
      const k = Math.min(1, st.s / spec.length);
      const gap = v * (spec.gap[1] - (spec.gap[1] - spec.gap[0]) * k);
      if (R() < spec.gates) {
        const spots = clearSpots(o, st.t, GLIDER_R + 0.35).filter((p) => Math.hypot(p[0], p[1]) < FLY_R - 0.5);
        if (spots.length) {
          const p = spots[Math.floor(R() * spots.length)];
          st.list.push({ type: "gate", s: st.s + Math.min(gap * 0.45, 9), x: p[0] * 0.85, y: p[1] * 0.85, ang: 0, spin: 90 });
        }
      }
      st.s += gap;
    }
    return st.list;
  };
  return st;
}

/** A whole level's course. */
function makeCourse(spec) { const c = courseMaker(spec, spec.seed); c.more(spec.length - 40); return c.list.filter((o) => o.s < spec.length - 30); }

/** Stars for a finished tunnel: finish 1, 60% of the gates 2, 90% of the gates and no crash 3. */
function starsFor(gates, total, crashes) {
  const f = total ? gates / total : 1;
  return 1 + (f >= 0.6 ? 1 : 0) + (f >= 0.9 && crashes === 0 ? 1 : 0);
}
`;

export const TUNNEL_FLIGHT_SOURCE = TUNNEL_CORE + MEDALS_JS + `
// ---- the glider ----
const RING_COUNT = 28;
const CAM_BACK = 5.4, CAM_UP = 0.5, LOOK_AHEAD = 18;
const STEER = 0.018;          // metres per pixel of drag
const MAX_STEER = 13;         // m/s across the tube

function hex(c, k) {          // a colour dimmed towards black
  const v = parseInt(c.slice(1), 16);
  const f = (x) => Math.round(x * k).toString(16).padStart(2, "0");
  return "#" + f((v >> 16) & 255) + f((v >> 8) & 255) + f(v & 255);
}

function poolGet(st, game, name) {
  const list = st.pool[name] || (st.pool[name] = []);
  let a = list.pop();
  if (!a) {
    a = game.spawn(name, [0, -200, 0]);
    if (!a) return null;
    const tint = st.tints[name];
    if (tint) a.setColor(tint);
  }
  a.show();
  return a;
}
function poolPut(st, name, a) { a.hide(); (st.pool[name] || (st.pool[name] = [])).push(a); }

// The parts an obstacle is drawn with, in its own turning frame: [template, x, y, turn, sx, sy, sz].
function partsOf(o) {
  const P = [];
  const wall = (d, side) => {
    // The half of the tube beyond the line v = d (v along the obstacle's normal) as three slices.
    const R = TUBE_R + 0.15;
    for (let k = 0; k < 3; k++) {
      const v0 = d + (R - d) * k / 3, v1 = d + (R - d) * (k + 1) / 3, vm = (v0 + v1) / 2;
      const near = v0 < 0 && v1 > 0 ? 0 : Math.min(Math.abs(v0), Math.abs(v1));
      const w = 2 * Math.sqrt(Math.max(0.04, R * R - near * near));
      P.push(["Slab", 0, side * vm, 0, w, v1 - v0 + 0.02, 0.35]);
    }
    const cw = 2 * Math.sqrt(Math.max(0.04, TUBE_R * TUBE_R - d * d));
    P.push(["Edge", 0, side * (d + 0.02), 0, cw, 0.1, 0.45]);
  };
  if (o.type === "wall" || o.type === "fan") wall(o.d, 1);
  else if (o.type === "slot") { wall(o.c + o.w / 2, 1); wall(-(o.c - o.w / 2), -1); }
  else if (o.type === "blade" || o.type === "cross") {
    for (let k = 0; k < o.arms; k++) P.push(["Blade", 0, 0, k * 180 / o.arms, TUBE_R * 2 + 0.3, BLADE_T * 1.8, 0.25]);
    P.push(["Hub", 0, 0, 0, HUB_R * 1.9, HUB_R * 1.9, HUB_R * 1.9]);
  } else if (o.type === "orbs") {
    for (let i = 0; i < o.n; i++) { const d = dir(i * 360 / o.n); P.push(["Orb", d[0] * o.rad, d[1] * o.rad, 0, o.size * 1.9, o.size * 1.9, o.size * 1.9]); }
    if (o.core) P.push(["Orb", 0, 0, 0, o.size * 1.9, o.size * 1.9, o.size * 1.9]);
  } else if (o.type === "gate") {
    for (let i = 0; i < 8; i++) { const d = dir(i * 45); P.push(["Gate bit", d[0] * (GATE_R + 0.08), d[1] * (GATE_R + 0.08), i * 45 + 90, 0.78, 0.13, 0.13]); }
  }
  return P;
}

/** Puts an obstacle's parts where they belong at flight time t. */
function placeObstacle(st, o, t) {
  const c = centre(st.spec, o.s);
  const ox = o.type === "gate" ? o.x : 0, oy = o.type === "gate" ? o.y : 0;
  // Walls turn so their normal points along o.ang (their parts are laid out along +y).
  const th = frameAngle(o, t) - (o.type === "wall" || o.type === "fan" || o.type === "slot" ? 90 : 0);
  const d = dir(th);
  for (let i = 0; i < o.parts.length; i++) {
    const [, lx, ly, lr] = o.def[i];
    const a = o.parts[i];
    a.setPosition(c[0] + ox + lx * d[0] - ly * d[1], c[1] + oy + lx * d[1] + ly * d[0], -o.s);
    a.setRotation(0, 0, th + lr);
  }
}

function spawnObstacle(st, game, o) {
  o.def = partsOf(o);
  o.parts = [];
  for (const p of o.def) {
    const a = poolGet(st, game, p[0]);
    if (!a) continue;
    a.setScale(p[4], p[5], p[6]);
    o.parts.push(a);
  }
  if (o.parts.length !== o.def.length) o.def = o.def.slice(0, o.parts.length);
  o.live = true;
  placeObstacle(st, o, st.t);
}

function dropObstacle(st, o) {
  if (!o.live) return;
  o.def.forEach((p, i) => poolPut(st, p[0], o.parts[i]));
  o.parts = []; o.live = false;
}

function placeRing(st, ring) {
  const c = centre(st.spec, ring.s);
  const tw = ring.s * st.spec.twist + 22.5;
  for (let j = 0; j < ring.parts.length; j++) {
    const a = tw + j * 360 / SIDES, d = dir(a);
    ring.parts[j].setPosition(c[0] + d[0] * TUBE_R, c[1] + d[1] * TUBE_R, -ring.s);
    ring.parts[j].setRotation(0, 0, a + 90);
  }
}

/** Puts the glider and the camera where the flight says. */
function place(st, me, game, dt) {
  const c = centre(st.spec, st.s);
  me.setPosition(c[0] + st.px, c[1] + st.py, -st.s);
  // Bank into turns, pitch a little with climbs.
  const want = Math.max(-38, Math.min(38, -st.vx * 4.5));
  st.bank += (want - st.bank) * Math.min(1, dt * 8 || 1);
  me.setRotation(Math.max(-18, Math.min(18, st.vy * 2.2)), 0, st.bank);
  const cam = st.camera;
  if (!cam) return;
  const cb = centre(st.spec, st.s - CAM_BACK), ca = centre(st.spec, st.s + LOOK_AHEAD);
  cam.setPosition(cb[0] + st.px * 0.62, cb[1] + st.py * 0.62 + CAM_UP, -(st.s - CAM_BACK));
  cam.faceTowards([ca[0] + st.px * 0.3, ca[1] + st.py * 0.3, -(st.s + LOOK_AHEAD)]);
  st.roll = Math.sin(st.clock * 0.33) * st.spec.roll + st.bank * 0.25;
  if (cam.rotateLocal) cam.rotateLocal("z", st.roll);
  // Wider view at speed.
  const pc = cam.entity && cam.entity.camera;
  if (pc) pc.fov = 74 + Math.max(0, st.v - st.spec.v0) * 0.55 + (st.slow > 0 ? -4 : 0);
}

/** Everything the glider passed since last frame: gates are taken or missed, obstacles hit or dodged. */
function cross(st, me, game, s0) {
  const list = st.course.list;
  while (st.next < list.length && list[st.next].s <= st.s) {
    const o = list[st.next++];
    if (o.s <= s0 - 0.001) continue;
    const at = [me.x, me.y, -o.s];
    // Words pop a little ahead of the glider, where the eye is.
    const ahead = centre(st.spec, st.s + 8), say = [ahead[0] + st.px * 0.5, ahead[1] + st.py * 0.5 + 0.9, -(st.s + 8)];
    if (o.type === "gate") {
      if (st.endless) st.gatesTotal++;
      if (Math.hypot(st.px - o.x, st.py - o.y) < GATE_R) {
        st.gates++; st.combo++;
        const pts = 100 + 25 * Math.min(st.combo - 1, 8);
        st.score += pts;
        game.set("gates", st.gates); game.set("combo", st.combo); game.set("score", st.score + (st.endless ? Math.floor(st.s) : 0));
        o.taken = true; dropObstacle(st, o);
        game.burst(at, { color: "#FFE066", color2: "#FFFFFF", count: 22, speed: 4, shape: "star", gravity: 0, life: 0.5 });
        game.popText((st.combo >= 3 ? "x" + st.combo + "  " : "") + "+" + pts, say, { color: st.combo >= 3 ? "#FF8AF0" : "#FFE066", size: 0.5, life: 0.7 });
        game.sound("coin", 0.55); game.vibrate(8);
        game.postPulse({ bloom: 0.35 }, 0.3);
      } else if (st.combo) { st.combo = 0; game.set("combo", 0); }
      continue;
    }
    if (st.inv > 0) continue;
    if (blockedAt(o, st.px, st.py, st.t, GLIDER_R)) crash(st, me, game, at);
    else if (blockedAt(o, st.px, st.py, st.t, GLIDER_R + 0.42)) {
      st.score += 30;
      game.set("score", st.score + (st.endless ? Math.floor(st.s) : 0));
      game.popText("CLOSE! +30", say, { color: "#7FF6FF", size: 0.4, life: 0.6 });
      game.sound("whoosh", 0.35);
    }
  }
}

/** A hit: a shield goes, the screen shakes red, the glider is safe for a moment (and slower). */
function crash(st, me, game, at) {
  st.shields--; st.crashes++; st.combo = 0; st.inv = 1.3; st.slow = 0.8;
  game.set("crashes", st.crashes); game.set("combo", 0);
  game.set("shieldText", ["", "◆", "◆ ◆", "◆ ◆ ◆"][Math.max(0, st.shields)] || "—");
  game.burst(at, { color: st.spec.hazard, color2: "#FFFFFF", count: 40, speed: 6, shape: "square", gravity: 0, life: 0.6 });
  game.shake(0.45, 0.4); game.flash("#FF2E5A", 0.25); game.vibrate(90);
  game.postPulse({ fringing: 1, saturation: -0.4, bloom: 0.8 }, 0.6);
  game.sound("hit", 0.9);
  if (me.flash) me.flash("#FFFFFF", 0.25);
  // Steer the glider away from what it hit a little.
  st.tx = st.px * 0.6; st.ty = st.py * 0.6;
  if (st.shields <= 0) finish(st, me, game, false);
  else game.popText(st.shields === 1 ? "LAST SHIELD!" : "SHIELD DOWN", (() => { const c = centre(st.spec, st.s + 10); return [c[0], c[1] + 1.2, -(st.s + 10)]; })(), { color: "#FF5A7A", size: 0.6, life: 0.9 });
}

// ---- the feed's preview card flies itself ----
// Through the next gate when the obstacle after it can still be made, else to the clear spot of the
// next obstacle nearest the glider (that leaves the one after it within reach).
function polarSpots(rings) {
  const out = [];
  for (let ri = 0; ri <= rings; ri++) {
    const rad = FLY_R * ri / rings, n = ri === 0 ? 1 : ri * 8;
    for (let k = 0; k < n; k++) { const d = dir(k * 360 / n + ri * 11); out.push([d[0] * rad, d[1] * rad]); }
  }
  return out;
}
const DEMO_SPOTS = polarSpots(8), DEMO_COARSE = polarSpots(4);
function demoClear(o, t, from, margin, after) {
  const later = after ? DEMO_COARSE.filter((q) => !blockedAt(after.o, q[0], q[1], after.t, GLIDER_R + margin)) : [];
  let best = null, cost = Infinity;
  for (const p of DEMO_SPOTS) {
    if (blockedAt(o, p[0], p[1], t, GLIDER_R + margin)) continue;
    if (o.spin && (blockedAt(o, p[0], p[1], t - 0.1, GLIDER_R + margin) || blockedAt(o, p[0], p[1], t + 0.1, GLIDER_R + margin))) continue;
    let c = Math.hypot(p[0] - from[0], p[1] - from[1]);
    if (later.length) { let m = Infinity; for (const q of later) m = Math.min(m, Math.hypot(q[0] - p[0], q[1] - p[1])); c += 0.6 * m; }
    if (c < cost) { cost = c; best = p; }
  }
  return best;
}
function demoStep(st) {
  const list = st.course.list, v = Math.max(4, st.v);
  const ahead = [];
  for (let i = st.next; i < list.length && ahead.length < 4; i++) if (list[i].s > st.s) ahead.push(list[i]);
  const obs = ahead.filter((o) => o.type !== "gate");
  const tOf = (o) => st.t + (o.s - st.s) / v;
  const first = ahead[0];
  if (!first) return;
  if (first.type === "gate") {
    const o = obs[0], g = [first.x, first.y];
    const spot = o ? demoClear(o, tOf(o), g, 0.12) : g;
    if (spot && Math.hypot(spot[0] - g[0], spot[1] - g[1]) / MAX_STEER < (o ? (o.s - first.s) / v : 1) * 0.7) { st.tx = g[0]; st.ty = g[1]; return; }
  }
  const o = obs[0];
  if (!o) return;
  if (st.botFor !== o || (o.spin && ++st.botAge > 5)) {
    st.botFor = o; st.botAge = 0;
    st.botAt = demoClear(o, tOf(o), [st.px, st.py], 0.15, obs[1] ? { o: obs[1], t: tOf(obs[1]) } : null) || [st.px, st.py];
  }
  st.tx = st.botAt[0]; st.ty = st.botAt[1];
}

/** The end of a run: work out the stars (or the endless medal), keep the best, celebrate or explode, then the results. */
function finish(st, me, game, won) {
  if (st.over) return;
  st.over = true; st.won = won; st.drag = null;
  const c = centre(st.spec, st.s + 10), at = [c[0], c[1] + 1, -(st.s + 10)];
  let stars = 0, title;
  if (st.endless) {
    const d = Math.floor(st.s);
    stars = d >= 5000 ? 3 : d >= 2500 ? 2 : d >= 1000 ? 1 : 0;
    const best = Number(game.get("bestEndless") || 0);
    if (d > best) { game.set("bestEndless", d); title = "New best · " + d + " m"; }
    else title = d + " m";
    saveNow(game);
  } else if (won) {
    stars = starsFor(st.gates, st.gatesTotal, st.crashes);
    recordStars(game, st.level, stars, LEVELS.length);
    title = stars === 3 ? "Perfect glide!" : "Tunnel clear!";
  } else title = "Crashed at " + Math.floor(st.s / st.spec.length * 100) + "%";
  game.set("stars", stars); game.set("won", won); game.set("resultTitle", title);
  game.set("canNext", won && !st.endless && st.level < LEVELS.length);
  if (won) {
    game.set("progress", 100);
    game.popText("CLEAR!", at, { color: "#FFFFFF", size: 2.2, life: 1.4 });
    game.flash("#FFFFFF", 0.35); game.sound("cheer", 0.9); game.vibrate(60);
    game.postPulse({ bloom: 1.6, saturation: 0.4 }, 1.4);
    for (let k = 0; k < 6; k++) game.wait(k * 0.12, () => { const p = centre(st.spec, st.s + 12); game.burst([p[0] + game.random(-2, 2), p[1] + game.random(-2, 2), -(st.s + 12)], { color: game.pick(st.spec.palette), color2: "#FFFFFF", count: 30, speed: 6, shape: "star", gravity: 0 }); });
  } else {
    me.hide();
    game.burst(me.position, { color: st.spec.hazard, color2: "#FFD23C", count: 80, speed: 8, shape: "square", gravity: 0, life: 0.9 });
    game.burst(me.position, { color: "#FFFFFF", color2: "#FF5A7A", count: 40, speed: 4, shape: "star", gravity: 0 });
    game.shake(0.8, 0.7); game.slowMotion(0.35, 1); game.sound("fail", 0.9);
    game.postPulse({ fringing: 1.5, saturation: -0.8 }, 1.2);
  }
  game.wait(won ? 1.8 : 1.4, () => game.showScreen("Results"));
}

behaviour("Tunnel flight", {
  settings: { demo: false },
  start(me, game) {
    const level = Math.max(0, Math.floor(Number(game.get("level") ?? 1)));
    this.endless = !this.demo && (level === 0 || level > LEVELS.length);
    this.level = this.endless ? 0 : Math.max(1, level);
    this.spec = this.demo || this.endless ? ENDLESS : LEVELS[this.level - 1];
    this.pool = {}; this.tints = {};
    const hz = this.spec.hazard;
    this.tints = { Slab: hex(hz, 0.32), Edge: hz, Blade: hz, Hub: hex(hz, 0.55), Orb: hz };
    this.s = 0; this.t = 0; this.v = 0; this.px = 0; this.py = -0.6; this.tx = 0; this.ty = -0.6;
    this.vx = 0; this.vy = 0; this.bank = 0;
    this.shields = 3; this.inv = 0; this.slow = 0; this.crashes = 0;
    this.score = 0; this.combo = 0; this.gates = 0; this.gatesTotal = 0;
    this.drag = null; this.over = false; this.go = this.demo; this.next = 0; this.clock = 0;
    this.botFor = null; this.botAge = 0; this.botAt = null;
    // The course.
    if (this.demo) this.course = { list: [], more: () => [] };
    else if (this.endless) this.course = courseMaker(this.spec, 1 + Math.floor(Math.random() * 100000));
    else { this.course = { list: makeCourse(this.spec), more: () => [] }; }
    this.gatesTotal = this.endless ? 0 : this.course.list.filter((o) => o.type === "gate").length;
    // The tunnel: rings of segments from the palette's templates, recycled as you fly.
    const pal = this.spec.palette;
    const count = Math.ceil(RING_COUNT / pal.length) * pal.length;
    this.rings = [];
    for (let i = 0; i < count; i++) {
      const parts = [];
      for (let j = 0; j < SIDES; j++) { const a = game.spawn("Ring " + pal[i % pal.length], [0, -200, 0]); if (a) parts.push(a); }
      const ring = { s: (i - 2) * RING_GAP, parts };
      placeRing(this, ring);
      this.rings.push(ring);
    }
    // Warm the pools so the first obstacles do not spawn mid-flight.
    if (!this.demo) for (const [name, n] of [["Slab", 18], ["Edge", 6], ["Blade", 4], ["Hub", 2], ["Orb", 8], ["Gate bit", 24]]) {
      const got = [];
      for (let i = 0; i < n; i++) { const a = poolGet(this, game, name); if (a) got.push(a); }
      for (const a of got) poolPut(this, name, a);
    }
    this.camera = game.camera;
    place(this, me, game, 0);
    if (this.demo) {
      let total = 0;
      for (const ch of String(game.get("medals") || "")) total += Number(ch) || 0;
      game.set("starsTotal", total);
      return;
    }
    game.set("endless", this.endless);
    game.set("levelName", this.endless ? "Endless" : this.level + " · " + this.spec.name);
    game.set("score", 0); game.set("combo", 0); game.set("progress", 0); game.set("dist", 0);
    game.set("gates", 0); game.set("gatesTotal", this.gatesTotal); game.set("crashes", 0);
    game.set("shieldText", "◆ ◆ ◆"); game.set("won", false); game.set("canNext", false); game.set("stars", 0);
    // Count down, then go.
    const at = () => { const c = centre(this.spec, 14); return [c[0], c[1] + 0.6, -14]; };
    game.popText("3", at(), { color: "#FFFFFF", size: 1.6, life: 0.6 }); game.sound("click", 0.6);
    game.wait(0.6, () => { game.popText("2", at(), { color: "#FFFFFF", size: 1.6, life: 0.6 }); game.sound("click", 0.6); });
    game.wait(1.2, () => { game.popText("1", at(), { color: "#FFFFFF", size: 1.6, life: 0.6 }); game.sound("click", 0.6); });
    game.wait(1.8, () => {
      this.go = true;
      game.popText("GO!", at(), { color: this.spec.palette[0], size: 2, life: 0.8 });
      game.sound("whoosh", 0.9); game.vibrate(30);
      game.postPulse({ bloom: 0.8, fringing: 0.4 }, 0.5);
    });
  },

  update(me, game, dt) {
    this.clock += dt;
    if (this.demo) {
      // Title screen: glide by itself in lazy loops.
      this.v = 16; this.s += this.v * dt;
      const ox = this.px, oy = this.py;
      this.px = Math.cos(this.clock * 0.7) * 1.3; this.py = Math.sin(this.clock * 1.1) * 0.9 - 0.3;
      this.vx = (this.px - ox) / Math.max(dt, 1e-3); this.vy = (this.py - oy) / Math.max(dt, 1e-3);
    } else {
      // Speed: cruising speed for this distance, slower for a moment after a crash, coasting to a stop when out.
      let want = this.go ? speedAt(this.spec, this.s) : 4;
      if (this.slow > 0) { this.slow -= dt; want *= 0.55; }
      if (this.over && !this.won) want = 0;
      this.v += (want - this.v) * Math.min(1, dt * (this.over ? 1.5 : 3));
      const s0 = this.s;
      this.s += this.v * dt;
      if (this.go && !this.over) this.t += dt;
      if (this.inv > 0) this.inv -= dt;
      if (game.feed.mode === "preview" && !this.over) demoStep(this);
      // Steering: glide towards where the finger says, as fast as a glider turns.
      const ox = this.px, oy = this.py;
      const k = Math.min(1, dt * 14);
      let mx = (this.tx - this.px) * k, my = (this.ty - this.py) * k;
      const m = Math.hypot(mx, my), lim = MAX_STEER * dt;
      if (m > lim) { mx *= lim / m; my *= lim / m; }
      this.px += mx; this.py += my;
      const r = Math.hypot(this.px, this.py);
      if (r > FLY_R) { this.px *= FLY_R / r; this.py *= FLY_R / r; }
      this.vx = (this.px - ox) / Math.max(dt, 1e-3); this.vy = (this.py - oy) / Math.max(dt, 1e-3);
      if (!this.over) cross(this, me, game, s0);
      // Progress and distance.
      if (!this.over) {
        const d = Math.floor(this.s);
        if (d !== this.lastD) { this.lastD = d; game.set("dist", d); if (this.endless) game.set("score", this.score + d); }
        if (!this.endless) {
          const pct = Math.min(100, Math.floor(this.s / this.spec.length * 100));
          if (pct !== this.lastPct) { this.lastPct = pct; game.set("progress", pct); }
          if (this.s >= this.spec.length) finish(this, me, game, true);
        }
      }
      // The endless course keeps growing ahead.
      if (this.endless) this.course.more(this.s + 160);
    }
    // Recycle rings that fell behind.
    while (this.rings.length && this.rings[0].s < this.s - CAM_BACK - 3) {
      const ring = this.rings.shift();
      ring.s = this.rings[this.rings.length - 1].s + RING_GAP;
      placeRing(this, ring);
      this.rings.push(ring);
    }
    // Obstacles: show the ones in sight, turn the spinning ones, drop the ones behind.
    const list = this.course.list;
    for (let i = this.firstLive || 0; i < list.length; i++) {
      const o = list[i];
      if (o.s > this.s + 90) break;
      // Gone once the glider is past it (it would fill the camera as it flies by).
      if (o.s < this.s - 1.2) { dropObstacle(this, o); this.firstLive = i + 1; continue; }
      if (!o.live && !o.taken) spawnObstacle(this, game, o);
      else if (o.live && o.spin) placeObstacle(this, o, this.t);
    }
    place(this, me, game, dt);
  },

  on: {
    pointerDown(me, game, p) {
      if (this.demo || this.over || game.feed.mode === "preview") return;
      this.drag = { x: p.x, y: p.y, tx: this.tx, ty: this.ty };
    },
    pointerMove(me, game, p) {
      if (!this.drag || this.over) return;
      // Relative steering: the glider moves with the finger from wherever you touch, turned with the camera roll.
      const dx = (p.x - this.drag.x) * STEER, dy = -(p.y - this.drag.y) * STEER;
      const a = -(this.roll || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      let tx = this.drag.tx + dx * ca - dy * sa, ty = this.drag.ty + dx * sa + dy * ca;
      const r = Math.hypot(tx, ty);
      if (r > FLY_R) {
        tx *= FLY_R / r; ty *= FLY_R / r;
        // At the wall, start counting from here so dragging back answers at once.
        this.drag = { x: p.x, y: p.y, tx, ty };
      }
      this.tx = tx; this.ty = ty;
    },
    pointerUp() { this.drag = null; },
  },
});
`;

// ---------- scene building ----------

interface Mat { emissive?: string; unlit?: boolean; gloss?: number; batch?: boolean; opacity?: number }

function prim(name: string, shape: 'box' | 'sphere' | 'cone' | 'cylinder', pos: Vec3, scale: Vec3, color: string, o: Mat = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: { color, gloss: o.gloss ?? 0.5, ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) },
    castShadows: false, receiveShadows: false,
    ...(o.batch ? { batch: true } : {}),
  };
  return b;
}

const BG = '#05010C';
/** Strong bloom, a touch of colour fringing at the edges, deep vignette: the psychedelic glow. */
export const TUNNEL_POST: PostSettings = { enabled: true, bloom: 0.95, bloomThreshold: 0.35, vignette: 0.55, saturation: 1.3, contrast: 1.12, brightness: 1.02, fringing: 0.22, sharpen: 0.1, tonemap: 'neutral' };

/** Every colour any tunnel uses gets one ring-segment template (one shared material per colour). */
function paletteColours(): string[] {
  // Mirrors LEVELS / ENDLESS in TUNNEL_CORE (the test checks they match).
  return [...new Set(TUNNEL_PALETTES.flat())];
}
export const TUNNEL_PALETTES: string[][] = [
  ['#B44CFF', '#FF4FD8', '#5B8CFF', '#38E1FF'], ['#FF8A1F', '#FF3D6E', '#FFD23C', '#FF5FA2'], ['#7CFF4F', '#2DFFB0', '#E8FF3D', '#3DDC84'],
  ['#3D7BFF', '#00E5FF', '#7A5CFF', '#B3F3FF'], ['#FF3D3D', '#FFB020', '#FFF23D', '#3DFF8A', '#3DB8FF', '#A63DFF'], ['#FF2E88', '#9D3DFF', '#00E5FF', '#FF6BD5'],
  ['#FF3DCB', '#9D3DFF', '#3D7BFF', '#00E5FF', '#3DFF8A', '#FFD23C'],
];
export const TUNNEL_NAMES = ['Violet Drift', 'Sunset Coil', 'Acid Bloom', 'Deep Ion', 'Prism Storm', 'Event Horizon'];

function tunnelScene(name: string): Scene {
  const s = newScene(name);
  s.look = 'neon';
  s.lookOverrides = { sky: BG, horizon: BG, fog: true, fogColor: BG, fogStart: 14, fogEnd: 82, ambient: '#3A2A55', sun: '#FFFFFF', sunIntensity: 1.1, shadows: false, exposure: 1.1 };
  s.post = { ...TUNNEL_POST };
  s.gravity = 0;
  s.floorY = null;
  s.transition = 'fade';
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 0.5, 5.4];
  cam.rotation = [0, 0, 0];
  cam.camera = { fov: 74, ortho: false, orthoHeight: 8, near: 0.1, far: 120, clearColor: BG, main: true };
  cam.about = 'The flight script puts the camera behind the glider every frame, looking down the tunnel, with a slow roll.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#E9DDFF', intensity: 1.2, shadows: false };
  sun.rotation = [-30, 20, 0];
  return s;
}

/** The tunnel templates: one ring segment per colour and the obstacle parts (hidden). */
function templates(withObstacles: boolean): SceneObject[] {
  const out: SceneObject[] = [];
  for (const c of paletteColours()) {
    const r = prim(`Ring ${c}`, 'box', [0, -200, 0], [2.7, 0.12, 0.3], c, { unlit: true, batch: true });
    r.visible = false;
    r.tags = ['ring'];
    r.ignoreTaps = true;
    r.about = 'Template: one side of a tunnel ring. The flight script spawns eight per ring and recycles them.';
    out.push(r);
  }
  if (!withObstacles) return out;
  const t = (o: SceneObject, about: string) => { o.visible = false; o.tags = ['obstacle']; o.about = `Template: ${about}`; o.ignoreTaps = true; return o; };
  out.push(
    t(prim('Slab', 'box', [0, -200, 0], [1, 1, 0.35], '#2A0816', { unlit: true }), 'a slice of a wall (tinted with the tunnel\'s hazard colour).'),
    t(prim('Edge', 'box', [0, -200, 0], [1, 0.1, 0.45], '#FF3D6E', { unlit: true }), 'the bright cutting edge of a wall.'),
    t(prim('Blade', 'box', [0, -200, 0], [6.7, 0.54, 0.25], '#FF3D6E', { unlit: true }), 'a spinning blade bar.'),
    t(prim('Hub', 'sphere', [0, -200, 0], [0.95, 0.95, 0.95], '#8A1F3A', { gloss: 0.8 }), 'the hub of a blade.'),
    t(prim('Orb', 'sphere', [0, -200, 0], [1, 1, 1], '#FF3D6E', { unlit: true }), 'an orbiting mine.'),
    t(prim('Gate bit', 'box', [0, -200, 0], [0.78, 0.13, 0.13], '#FFE066', { unlit: true }), 'one side of a gold gate ring.'),
  );
  return out;
}

/** The glider: a group (the script lives here) with a hull, wings, glowing tips with trails and an engine. */
function glider(script: { id: string; name: string }, demo: boolean): SceneObject[] {
  const g = newObject('group', 'Glider', [0, 0, 0]);
  g.tags = ['player'];
  g.about = 'The glider. Its script flies it down the tunnel, steers it where you drag and runs the whole course.';
  g.behaviours = [newBehaviour('script', script.id, script.name, { demo })];
  const kid = (o: SceneObject) => { o.parent = g.id; o.ignoreTaps = true; return o; };
  const hull = kid(prim('Glider hull', 'cone', [0, 0, -0.05], [0.34, 0.95, 0.24], '#F4F0FF', { emissive: '#3A2A66', gloss: 0.9 }));
  hull.rotation = [-90, 0, 0];
  const wings = kid(prim('Glider wings', 'box', [0, -0.02, 0.18], [1.35, 0.05, 0.38], '#2B1D4F', { emissive: '#4B2D8F', gloss: 0.8 }));
  const canopy = kid(prim('Glider canopy', 'sphere', [0, 0.08, -0.08], [0.17, 0.12, 0.32], '#38E1FF', { unlit: true }));
  const engine = kid(prim('Glider engine', 'sphere', [0, 0, 0.42], [0.2, 0.2, 0.12], '#FF8AF0', { unlit: true }));
  const tipL = kid(prim('Wing tip left', 'box', [-0.68, -0.02, 0.24], [0.08, 0.07, 0.3], '#7FF6FF', { unlit: true }));
  const tipR = kid(prim('Wing tip right', 'box', [0.68, -0.02, 0.24], [0.08, 0.07, 0.3], '#7FF6FF', { unlit: true }));
  for (const tip of [tipL, tipR]) tip.behaviours = [newBehaviour('builtin', 'trail', 'Trail', { width: 0.07, seconds: 0.13, color: '#7FF6FF', glow: 2.2, taper: true, additive: true })];
  // Space dust: the library Particle emitter, far ahead of the glider, so sparks stream past.
  const dust = kid(newObject('group', 'Space dust', [0, 0, -34]));
  dust.behaviours = [newBehaviour('builtin', 'particles', 'Particle emitter', { every: 0.05, count: 3, speed: 0.4, size: 0.06, life: 1.6, gravity: 0, color: '#FFFFFF', color2: '#BFA8FF', shape: 'dot', areaX: 3, areaY: 3, areaZ: 4 })];
  return [g, hull, wings, canopy, engine, tipL, tipR, dust];
}

export function tunnelGlideProject(): Project {
  const p = newProject('Tunnel Glide', '3d');
  p.example = 'tunnelglide';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'neon', primary: '#FF3DCB', accent: '#38E1FF', text: '#F4F0FF', panel: 'rgba(12,4,28,0.82)', radius: 14 };
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('score', 0), newVariable('combo', 0), newVariable('progress', 0),
    newVariable('dist', 0), newVariable('gates', 0), newVariable('gatesTotal', 0), newVariable('crashes', 0),
    newVariable('shieldText', '◆ ◆ ◆'), newVariable('endless', false), newVariable('bestEndless', 0, true),
  ];

  const flight = newScript('Tunnel flight', 'developer', TUNNEL_FLIGHT_SOURCE);
  flight.steps = [
    'Read the level (0 = endless) and build its course: walls, slots, spinning blades, crosses and orbiting mines, with gold gates after many of them.',
    'Spawn the tunnel: rings of eight glowing segments in the level\'s colours that wind, twist and recycle ahead of the glider.',
    'Count down, then fly: the speed rises over the level. Drag anywhere to steer inside the tube (relative to where you touched).',
    'Each time the glider passes an obstacle, check it against the glider\'s spot: a hit costs a shield (three per run), a near miss scores.',
    'Gates score 100 plus a combo bonus; the HUD shows score, shields, progress and combo.',
    'Reach the end for 1 star, 60% of the gates for 2, 90% without a crash for 3; keep the best stars and show the results.',
  ];
  flight.settings = [{ key: 'demo', label: 'Fly by itself (title screen)', value: false }];
  const picker = levelSelectScript(TUNNEL_NAMES.length, 'Flight');
  p.scripts = [flight, picker];

  // ---- screens ----
  const notEndless = { name: 'endless', op: 'eq', value: false } as const;
  const isEndless = { name: 'endless', op: 'eq', value: true } as const;
  const hud = newScreen('Flight HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'small', color: '#BFA8FF' }),
    el({ type: 'text', text: '{shieldText}', anchor: 'top', align: 'left', color: '#FF5A9A' }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'big' }),
    el({ type: 'bar', bind: 'progress', max: 100, anchor: 'top', align: 'center', color: '#38E1FF', showWhen: notEndless }),
    el({ type: 'text', text: '{dist} m', anchor: 'top', align: 'center', size: 'small', color: '#38E1FF', showWhen: isEndless }),
    el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'combo ×{combo}', anchor: 'top', align: 'right', size: 'small', color: '#FF8AF0', showWhen: { name: 'combo', op: 'gte', value: 2 } }),
    el({ type: 'text', text: 'Drag anywhere to steer', anchor: 'bottom', size: 'small', color: '#BFA8FF', showWhen: { name: 'dist', op: 'lt', value: 40 } }),
  ];
  const pause = pauseScreen('rgba(8,2,20,0.84)', [el({ type: 'text', text: '{levelName} · {score} points', anchor: 'center', color: '#BFA8FF' })]);
  const results = resultsScreen('rgba(8,2,20,0.78)', '#FFE066', '#5A4A7A', [
    el({ type: 'text', text: '{score} points', anchor: 'center', size: 'big', color: '#38E1FF' }),
    el({ type: 'text', text: 'Gates {gates} / {gatesTotal} · crashes {crashes}', anchor: 'center', color: '#BFA8FF', showWhen: notEndless }),
    el({ type: 'text', text: 'Best run {bestEndless} m · 1000 m for a star', anchor: 'center', color: '#BFA8FF', showWhen: isEndless }),
  ]);
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'TUNNEL', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'GLIDE', anchor: 'top', size: 'huge', color: '#FF8AF0' }),
    el({ type: 'text', text: 'Drag to steer · fly through the gold gates', anchor: 'top', size: 'small', color: '#BFA8FF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'button', text: 'Endless run', anchor: 'bottom', style: 'ghost', actions: [act('playSound', { preset: 'select' }), act('setVar', { name: 'level', value: 0 }), act('goToScene', { scene: 'Flight' })] }),
    el({ type: 'text', text: '★ {starsTotal} / 18 · endless best {bestEndless} m', anchor: 'bottom', size: 'small', color: '#FFE066' }),
  ];
  const levelsScreen = newScreen('Levels screen', 'hud');
  levelsScreen.elements = [
    el({ type: 'button', text: '‹ Back', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'Tunnels', anchor: 'top', align: 'center', size: 'big' }),
    el({ type: 'text', text: '★ {starsTotal}/18', anchor: 'top', align: 'right', color: '#FFE066' }),
    el({ type: 'button', text: 'Endless run · best {bestEndless} m', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('setVar', { name: 'level', value: 0 }), act('goToScene', { scene: 'Flight' })] }),
  ];
  p.screens = [hud, pause, results, titleScreen, levelsScreen];

  // ---- flight ----
  const fly = tunnelScene('Flight');
  fly.about = 'The tunnel. Everything is spawned by the Glider\'s script from the hidden templates: rings in the level\'s colours, obstacle parts and gate bits.';
  fly.hud = [hud.id];
  fly.objects.push(...templates(true), ...glider(flight, false));
  fly.rules = [saveRule()];

  // ---- title ----
  const title = tunnelScene('Title');
  title.about = 'The title: the glider loops lazily down an endless rainbow tunnel.';
  title.hud = [titleScreen.id];
  title.objects.push(...templates(false), ...glider(flight, true));
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.5 })])];

  // ---- level select (a flat 2D scene) ----
  const levels = newScene('Levels', '2d');
  levels.look = 'flat';
  levels.lookOverrides = { sky: BG, horizon: BG };
  levels.gravity = 0; levels.floorY = null;
  levels.post = { ...TUNNEL_POST, fringing: 0.1, bloom: 0.8, bloomThreshold: 0.45 };
  levels.objects = levels.objects.filter((o) => o.kind !== 'light');
  const lcam = levels.objects.find((o) => o.kind === 'camera')!;
  lcam.camera = { fov: 50, ortho: true, orthoHeight: 8, near: 0.1, far: 50, clearColor: BG, main: true };
  levels.about = 'Pick a tunnel: six glowing tiles with their stars; a tunnel opens when the one before has a star.';
  levels.hud = [levelsScreen.id];
  const star = packImage(p, 'items-star'), empty = packImage(p, 'interface-empty-star'), lock = packImage(p, 'interface-lock');
  const grid = levelGrid({ count: 6, cols: 2, cell: 3.05, tile: 2.6, top: 3.6, panel: { color: '#140A2A' }, numberColor: '#FFFFFF', star, empty, lock });
  // Each tile's outline glows in its tunnel's first colour, with the tunnel's name under the number.
  for (let i = 0; i < 6; i++) {
    const tile = grid.find((o) => o.name === `Tile ${i + 1}`)!;
    const edge = newObject('sprite', `Tile ${i + 1} edge`, [0, 0, -0.01]);
    edge.sprite = { width: 2.72, height: 2.72, color: TUNNEL_PALETTES[i][0] };
    edge.parent = tile.id;
    grid.push(edge, words(`Tile ${i + 1} name`, TUNNEL_NAMES[i], [0, -0.05, 0.02], 0.26, TUNNEL_PALETTES[i][1], tile.id));
    const num = grid.find((o) => o.name === `Tile ${i + 1} number`)!;
    num.position = [0, 0.55, 0.02];
  }
  // A few slowly turning neon squares far behind.
  const deco: SceneObject[] = [];
  for (let i = 0; i < 10; i++) {
    const sq = newObject('sprite', `Glow square ${i + 1}`, [((i * 37) % 9) - 4.5, ((i * 53) % 15) - 7.5, -3]);
    sq.sprite = { width: 1.2 + (i % 3) * 0.6, height: 1.2 + (i % 3) * 0.6, color: ['#1B0B36', '#0E1440', '#2A0A33'][i % 3], batch: true };
    sq.rotation = [0, 0, (i * 23) % 90];
    sq.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: i % 2 ? 9 : -7, axis: 'z' })];
    sq.ignoreTaps = true;
    deco.push(sq);
  }
  levels.objects.push(...deco, ...grid, levelSelectRunner(picker, 6, 'Flight'));
  levels.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [title, levels, fly];
  p.start = title.id;
  return p;
}
