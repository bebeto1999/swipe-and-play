/**
 * Unscrew: a 3D screw puzzle. A figure of wooden and steel plates is held to a pegboard by
 * coloured screws. Tap a screw: it spins up out of its plate and flies in an arc into a tray of
 * five sockets, and three of a colour in the tray pop and leave. A plate hanging on one screw
 * swings around it; a plate with none left falls and tumbles off the board towards the camera.
 * Plates stacked higher hide the screws below them: a covered screw will not turn until the plate
 * above is gone. Clear every plate to win; fill the tray without a match and you lose. Three
 * hand-made levels, each harder than the last.
 *
 * The puzzle (plates, covering, swinging, falling, tray) is one developer script; it also builds
 * the 3D figures of the menu, clear and tray-full scenes. Menus, buttons, scene changes, saving
 * and the end-of-level confetti are rules.
 *
 * Each screw is one template (a root with head, cap, slot, shaft, threads and tip attached under
 * it, one template per colour), and each plate is a root with its parts attached: the script only
 * ever moves roots, turning them with setRotation / rotateWorld / rotateLocal. Taps use game.pickAt
 * (screw parts other than the head let taps through), the camera fits with game.fitWidth, steel
 * plates are the same template with a shinier setMaterial, and a covering plate flashes when knocked.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, PostSettings, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

// The board is the x/y plane, facing the camera (+z points at it). Shared by the scenes and the script.
const TRAY_Y = 5.05, TRAY_GAP = 1.08, TRAY_Z = 0.62, LOST_TRAY_Y = 0.7;
const BOARD_Y = -0.55, BOARD_W = 6.7, BOARD_H = 10.3;
const CAM_TARGET_Y = 0.55, CAM_PITCH = -24, CAM_DIST = 17.5;
const CAM_POS: Vec3 = [0, +(CAM_TARGET_Y + CAM_DIST * Math.sin((-CAM_PITCH * Math.PI) / 180)).toFixed(2), +(CAM_DIST * Math.cos((-CAM_PITCH * Math.PI) / 180)).toFixed(2)];

export const UNSCREW_SOURCE = `// Unscrew 3D: tap screws out of a stack of plates on a pegboard.
// The board is the x/y plane facing the camera (+z points at it); a plate's layer is its height above the board.
const COLORS = { r: "#F2464E", b: "#2F7DF6", y: "#FFC424", g: "#27C26C" };
// Each colour has its own screw template: a root with head, cap, slot, shaft, threads and tip attached
// under it (only the head takes taps). game.spawn copies the whole screw; only its root ever moves.
const SCREWS = { r: "Red screw", b: "Blue screw", y: "Yellow screw", g: "Green screw" };
// Plate looks: top face, body (the bevelled rim and the sides), grain lines. Looks 2 and 4 are steel.
const LOOKS = [["#D9A56E", "#8E5A2E", "#B9844F"], ["#D9783A", "#86421A", "#B65E28"], ["#BFC8D2", "#6F7B89", "#DDE3EA"], ["#E2B878", "#99682F", "#C4955A"], ["#86A7CC", "#425E7E", "#A7C0DC"]];
const STEEL = [false, false, true, false, true];
// Each plate: centre, size, rotation (degrees), look, and screws as [local x, local y, colour].
// Later plates lie higher (nearer the camera) than earlier ones.
const LEVELS = [
  { name: "First turns", plates: [
    { at: [0, 0.4], size: [5.0, 1.0], rot: 0, look: 0, screws: [[-2.0, 0, "r"], [2.0, 0, "b"]] },
    { at: [2.0, -0.6], size: [1.0, 4.4], rot: 0, look: 1, screws: [[0, 1.7, "b"], [0, -1.7, "r"]] },
    { at: [-2.0, -0.35], size: [1.6, 1.6], rot: 10, look: 2, screws: [[-0.42, -0.42, "b"], [0.42, -0.42, "r"]] },
  ] },
  { name: "Cross brace", plates: [
    { at: [0, -0.8], size: [4.6, 3.2], rot: 0, look: 3, screws: [[-1.95, 1.25, "y"], [1.95, 1.25, "r"], [-1.95, -1.25, "b"]] },
    { at: [0, -0.8], size: [5.0, 0.9], rot: 32, look: 1, screws: [[-1.6, 0, "b"], [1.6, 0, "r"]] },
    { at: [0, -0.8], size: [5.0, 0.9], rot: -32, look: 4, screws: [[-1.6, 0, "y"], [1.6, 0, "r"]] },
    { at: [1.45, -2.15], size: [1.5, 1.2], rot: 0, look: 2, screws: [[-0.45, -0.25, "b"], [0.45, -0.25, "y"]] },
  ] },
  { name: "Little house", plates: [
    { at: [0, -2.0], size: [4.0, 3.0], rot: 0, look: 3, screws: [[-1.6, 1.15, "r"], [1.6, 1.15, "b"], [-1.6, -1.15, "y"], [1.6, -1.15, "g"]] },
    { at: [-1.1, 0.45], size: [3.2, 0.8], rot: 35, look: 1, screws: [[-1.25, 0, "y"], [1.0, 0, "g"]] },
    { at: [1.1, 0.45], size: [3.2, 0.8], rot: -35, look: 1, screws: [[-1.0, 0, "r"], [1.25, 0, "b"]] },
    { at: [0, -0.85], size: [4.6, 0.7], rot: 0, look: 2, screws: [[-2.1, 0, "g"], [2.1, 0, "y"]] },
    { at: [0, -3.15], size: [5.4, 0.7], rot: 0, look: 4, screws: [[-2.4, 0, "b"], [2.4, 0, "r"]] },
  ] },
];
const TRAY = 5, TRAY_Y = ${TRAY_Y}, TRAY_GAP = ${TRAY_GAP}, TRAY_Z = ${TRAY_Z}, LOST_TRAY_Y = ${LOST_TRAY_Y};
const LAYER = 0.44;                  // height between plate layers
const THICK = 0.3;                   // plate thickness
const TOP = THICK / 2 + 0.03;        // a plate's top face above its centre
const COVER = 0.17;                  // a screw head this close to a higher plate is covered
const TOUCH = 0.55;                  // how near a tap must be to a screw
const HEAD_H = 0.14;
const SEAT = TOP + 0.012 + HEAD_H / 2;   // a seated screw's root above its plate's centre
const RISE = 0.3, FLY = 0.44, LAND = 0.2, POP = 0.26;
const VIEW_W = 3.72, VIEW_H = 6.9, CAM_DIST = ${CAM_DIST};   // what the camera must show, and how far it is

function rad(d) { return d * Math.PI / 180; }
function deg(r) { return r * 180 / Math.PI; }
function clamp01(k) { return Math.max(0, Math.min(1, k)); }
function easeOut(k) { k = clamp01(k); return 1 - Math.pow(1 - k, 3); }
function inOut(k) { k = clamp01(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// ---------- screws ----------
function makeScrew(st, game, tpl, size) {
  const root = game.spawn(tpl, [0, -40, 0]);
  if (size !== 1) root.setScale(size, size, size);
  const s = { root, size, f: 1, pos: [0, -40, 0], spin: 0, shown: 0, lift: 0, t: 0 };
  st.byRoot.set(root, s);
  return s;
}
/** The screw at pos, its axis along the board's normal, turned spin degrees about it; then tipped about world x and y. */
function placeScrew(s, pos, spin, tipX, turnY) {
  s.pos = pos; s.shown = spin;
  s.root.setPosition(pos[0], pos[1], pos[2]);
  s.root.setRotation(0, 0, spin);
  if (tipX) s.root.rotateWorld("x", tipX);
  if (turnY) s.root.rotateWorld("y", turnY);
}
function scaleScrew(s, f) { s.f = f; const k = s.size * f; s.root.setScale(k, k, k); }

// ---------- plates ----------
function local2world(p, lx, ly, turn) {
  const a = rad(p.rot + (turn || 0)), c = Math.cos(a), s = Math.sin(a);
  return [p.x + lx * c - ly * s, p.y + lx * s + ly * c];
}
function screwPos(s) { return local2world(s.plate, s.lx, s.ly); }
/** Does plate p (a rotated rectangle on the board) overlap a screw head at (x, y)? */
function covers(p, x, y) {
  const a = -rad(p.rot), c = Math.cos(a), s = Math.sin(a);
  const dx = x - p.x, dy = y - p.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const hx = p.w / 2, hy = p.h / 2;
  const cx = Math.max(-hx, Math.min(hx, lx)), cy = Math.max(-hy, Math.min(hy, ly));
  return Math.hypot(lx - cx, ly - cy) < COVER;
}
function corners(p) {
  const a = rad(p.rot), c = Math.cos(a), s = Math.sin(a), hx = p.w / 2, hy = p.h / 2;
  return [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([u, v]) => [p.x + u * c - v * s, p.y + u * s + v * c]);
}
/** Do two plates overlap on the board? (separating axes of two rectangles) */
function overlap(a, b) {
  const A = corners(a), B = corners(b);
  for (const r of [a, b]) {
    const t = rad(r.rot);
    for (const ax of [[Math.cos(t), Math.sin(t)], [-Math.sin(t), Math.cos(t)]]) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const P of A) { const d = P[0] * ax[0] + P[1] * ax[1]; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const P of B) { const d = P[0] * ax[0] + P[1] * ax[1]; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      if (a1 < b0 + 0.02 || b1 < a0 + 0.02) return false;
    }
  }
  return true;
}
function onBoard(p) { return p.state === "fixed" || p.state === "swing"; }
function trayPos(st, i) { return [(i - (TRAY - 1) / 2) * TRAY_GAP, st.trayY, TRAY_Z + 0.01 + HEAD_H / 2]; }
function blockerOf(st, s) {
  const [x, y] = screwPos(s);
  let top = null;
  for (const p of st.plates) {
    if (p === s.plate || !onBoard(p) || p.layer <= s.plate.layer) continue;
    if (covers(p, x, y) && (!top || p.layer > top.layer)) top = p;
  }
  return top;
}

/**
 * A plate is a root with its parts attached: body, face, grain lines, washered holes and its screws.
 * It is put together flat at its place, then only the root moves (drop-in, swing, fall).
 */
function makePlate(st, game, d, i, off) {
  const L = LOOKS[d.look];
  const p = {
    layer: i + 1, x: d.at[0] + off[0], y: d.at[1] + off[1], z: (i + 1) * LAYER, rot: d.rot, w: d.size[0], h: d.size[1], look: d.look,
    state: "fixed", omega: 0, vx: 0, vy: 0, vz: 0, spinV: [0, 0, 0], pivot: null, pl: null, tilt: 0, dz: 40, bump: 0, spinIn: 0,
    settled: false, free: false, t: 0, t0: 0, dirty: true, screws: [],
  };
  p.maxTilt = deg(Math.atan(0.2 / (Math.max(p.w, p.h) / 2)));
  p.root = game.spawn("Plate", [p.x, p.y, p.z]);
  const part = (tpl, lx, ly, lz, size, color, flat) => {
    const a = game.spawn(tpl, [p.x + lx, p.y + ly, p.z + lz]);
    a.setScale(size[0], size[1], size[2]);
    if (flat) a.setRotation(90, 0, 0);       // discs lie on the plate
    if (color) a.setColor(color);
    a.attachTo(p.root);
    return a;
  };
  p.body = part("Plate body", 0, 0, 0, [p.w, p.h, THICK], L[1]);
  p.face = part("Plate face", 0, 0, THICK / 2 + 0.015, [p.w - 0.14, p.h - 0.14, 0.03], L[0]);
  if (STEEL[d.look]) for (const a of [p.body, p.face]) a.setMaterial({ gloss: 0.76, metalness: 0.22 });
  // Grain (or brushing) along the long side.
  const along = p.w >= p.h, long = along ? p.w : p.h, short = along ? p.h : p.w;
  const n = short > 1.4 ? 4 : 3;
  for (let k = 0; k < n; k++) {
    const len = long * game.random(0.3, 0.7);
    const across = ((k + 0.5) / n - 0.5) * (short - 0.3) + game.random(-0.04, 0.04);
    const shift = game.random(-0.5, 0.5) * (long - 0.3 - len);
    part("Grain", along ? shift : across, along ? across : shift, TOP + 0.003, along ? [len, 0.024, 0.006] : [0.024, len, 0.006], L[2]);
  }
  for (const [lx, ly, c] of d.screws) {
    part("Washer", lx, ly, TOP + 0.004, [0.6, 0.008, 0.6], null, true);
    part("Hole", lx, ly, TOP + 0.009, [0.4, 0.008, 0.4], null, true);
    const s = makeScrew(st, game, SCREWS[c], 1);
    Object.assign(s, { plate: p, lx, ly, c, state: "in", twist: game.random(0, 180), lift: 40, nudge: 0, wig: -1, seated: false, landed: false, clear: false, slot: -1 });
    placeScrew(s, [p.x + lx, p.y + ly, p.z + SEAT + s.lift], s.twist);
    s.root.attachTo(p.root);                 // it rides along with the plate until it is unscrewed
    p.screws.push(s);
    st.screws.push(s);
  }
  placePlate(p);
  return p;
}

/** Moves the plate's root: turned in the board's plane, rocking a little on its last screw while it swings. */
function placePlate(p) {
  p.root.setPosition(p.x, p.y, p.z + p.dz + p.bump);
  if (p.state === "fall") return;              // a falling plate keeps the turn it tumbles with
  p.root.setRotation(0, 0, p.rot + p.spinIn);
  if (p.tilt && p.pivot) {
    const dx = p.x - p.pivot[0], dy = p.y - p.pivot[1], l = Math.hypot(dx, dy);
    if (l > 0.05) p.root.rotateWorld([dx / l, dy / l, 0], p.tilt);
  }
}
/** A screw turning in or backing out of a plate lying flat on the board (the intro and the menu). */
function screwOnPlate(s) {
  const p = s.plate, [x, y] = local2world(p, s.lx, s.ly, p.spinIn);
  placeScrew(s, [x, y, p.z + p.dz + p.bump + SEAT + s.lift], p.rot + p.spinIn + s.twist + s.spin);
}

// ---------- the tray ----------
function land(st, game, s) {
  s.landed = true;
  game.sound("place", 0.45);
  if (s.clear) {
    // The third of a colour has arrived: the three pop together.
    const group = st.clearing.filter((t) => t.c === s.c);
    if (group.every((t) => t.landed)) {
      for (const t of group) {
        t.state = "pop"; t.t = 0;
        game.burst(t.pos, { color: COLORS[t.c], color2: "#FFFFFF", count: 16, speed: 3.4, size: 0.13, shape: "star", gravity: 4, life: 0.7 });
      }
      st.clearing = st.clearing.filter((t) => !group.includes(t));
      game.sound("combo", 0.6); game.vibrate(25);
      game.popText("Match!", [0, st.trayY - 1.0, TRAY_Z + 1.2], { color: COLORS[s.c], size: 0.75 });
      game.postPulse({ bloom: 0.5, saturation: 0.15 }, 0.35);
    }
  }
  if (st.lost && !st.loseShown && st.flying === 0) loseNow(st, game);
}

function loseNow(st, game) {
  st.loseShown = true;
  game.sound("fail", 0.7); game.shake(0.18, 0.4); game.flash("#E5484D", 0.25); game.vibrate(80);
  game.popText("Tray full", [0, st.trayY - 1.2, TRAY_Z + 1.4], { color: "#FFFFFF", size: 0.85, life: 1.3 });
  // In a game feed a full tray ends the run (the feed shows its own end card).
  game.wait(1.5, () => { if (game.feed.mode) game.feed.over(); else game.set("lost", 1); });
}

function winNow(st, game) {
  const cols = Object.values(COLORS);
  game.sound("cheer", 0.75); game.flash("#FFFFFF", 0.2); game.vibrate(40);
  game.postPulse({ bloom: 1.2, saturation: 0.25 }, 1.2);
  game.popText("Cleared!", [0, 0.6, 4], { color: "#FFFFFF", size: 1.3, life: 1.6 });
  for (let k = 0; k < 6; k++) {
    game.wait(k * 0.18, () => {
      const x = game.random(-2.4, 2.4);
      game.burst([x, 3.4, 4], { color: game.pick(cols), color2: game.pick(cols), count: 40, speed: 7, size: 0.16, shape: "square", gravity: 9, life: 2.2 });
      game.burst([-x, 2.4, 4.5], { color: game.pick(cols), color2: "#FFFFFF", count: 18, speed: 5, size: 0.14, shape: "star", gravity: 6, life: 1.8 });
    });
  }
  const level = st.level;
  game.set("clearTitle", level >= LEVELS.length ? "Every level cleared!" : "Level " + level + " cleared!");
  if (level > Number(game.get("bestLevel") ?? 0)) game.set("bestLevel", level);
  game.wait(2.2, () => { if (game.feed.mode) feedNext(st, game); else game.set("won", 1); });
}

// ---------- in a game feed ----------
/** A level cleared in a feed: the run goes on with the next level, or is over after the last (the preview starts again). */
function feedNext(st, game) {
  if (game.feed.mode === "play" && st.level < LEVELS.length) {
    game.feed.level(st.level);
    game.set("level", st.level + 1);
    game.restartScene();
  } else game.feed.over();
}
/** The preview bot's liking for a free screw: its colour waits in the tray, has more free screws to match it, higher plates first. */
function demoScore(s, trayColours, free) {
  const inTray = trayColours.filter((c) => c === s.c).length;
  return inTray * 10 + free.filter((t) => t.c === s.c).length * 4 + s.plate.layer + Math.random();
}
/**
 * A clearing order for the screws still in, from the board as it stands (a plate stops covering once its
 * last screw is out; a swinging plate as it hangs now), searched in the bot's liking order: its first
 * screw, or null when none turns up within a small budget. Asked again before every move.
 */
function planMove(st) {
  const screws = st.screws.filter((s) => s.state === "in" && onBoard(s.plate));
  const plates = st.plates.filter(onBoard);
  const left = new Map(plates.map((p) => [p, p.screws.filter((t) => t.state === "in").length]));
  const at = new Map(screws.map((s) => [s, screwPos(s)]));
  const out = new Set();
  const seen = new Set();
  let budget = 1500;
  const free = () => screws.filter((s) => !out.has(s) && !plates.some((p) => p !== s.plate && left.get(p) > 0 && p.layer > s.plate.layer && covers(p, at.get(s)[0], at.get(s)[1])));
  const search = (tray) => {
    if (out.size === screws.length) return [];
    if (--budget < 0) return null;
    const key = screws.map((s) => (out.has(s) ? 0 : 1)).join("") + "|" + [...tray].sort().join("");
    if (seen.has(key)) return null;
    seen.add(key);
    const can = free();
    const ranked = can.map((s) => [demoScore(s, tray, can), s]).sort((a, b) => b[0] - a[0]);
    for (const [, s] of ranked) {
      const n = tray.filter((c) => c === s.c).length + 1;
      const last = out.size + 1 === screws.length;
      if (n < 3 && tray.length + 1 >= TRAY && !last) continue; // would fill the tray unmatched
      const next = n === 3 ? tray.filter((c) => c !== s.c) : [...tray, s.c];
      out.add(s); left.set(s.plate, left.get(s.plate) - 1);
      const rest = search(next);
      out.delete(s); left.set(s.plate, left.get(s.plate) + 1);
      if (rest) return [s, ...rest];
      if (budget < 0) return null;
    }
    return null;
  };
  const plan = search(st.tray.map((t) => t.c));
  return plan && plan.length ? plan[0] : null;
}
/**
 * The feed's preview card plays itself: the first screw of a clearing order (planMove), else the screw it
 * likes best (demoScore) that does not fill the tray unmatched.
 */
function demoStep(st, game, dt) {
  if (!st.ready || st.over) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  st.botWait = 0.75 + Math.random() * 0.4;
  const planned = planMove(st);
  if (planned && !blockerOf(st, planned)) { unscrew(st, game, planned); return; }
  const free = st.screws.filter((s) => s.state === "in" && onBoard(s.plate) && !blockerOf(st, s));
  const trayColours = st.tray.map((t) => t.c);
  let best = null, bestScore = -Infinity;
  for (const s of free) {
    const inTray = trayColours.filter((c) => c === s.c).length;
    const fills = inTray < 2 && st.tray.length >= TRAY - 1;
    const score = (fills ? -100 : 0) + demoScore(s, trayColours, free);
    if (score > bestScore) { bestScore = score; best = s; }
  }
  if (best) unscrew(st, game, best);
}

function dropPlate(st, game, p) {
  p.state = "fall"; p.t = 0; p.free = false; p.tilt = 0;
  // Keep the swing's motion: the plate leaves with the speed its centre had.
  if (p.pivot) { const rx = p.x - p.pivot[0], ry = p.y - p.pivot[1]; p.vx = -p.omega * ry; p.vy = p.omega * rx; }
  else { p.vx = 0; p.vy = 0; p.omega = 0; }
  p.vx += game.random(-0.8, 0.8); p.vy += 1.6;
  p.omega += rad(game.random(-120, 120));
  p.spinV = [0, 0, p.omega];
  game.sound("whoosh", 0.5); game.shake(0.1, 0.25);
  const L = LOOKS[p.look];
  game.burst([p.x, p.y, p.z + 0.3], { color: L[0], color2: "#FFFFFF", count: 10, speed: 2, size: 0.09, shape: "square", gravity: 3, life: 0.6 });
  game.add("platesLeft", -1);
}

function unscrew(st, game, s) {
  const p = s.plate;
  s.state = "rise"; s.t = 0; s.turned = 0;
  // Off the plate: from here on the screw moves on its own, out along its own axis.
  s.root.attachTo(null);
  s.p0 = s.root.position;
  const f = s.root.forward(); // the screw's own +Z axis (its front)
  s.axis = [f[0], f[1], f[2]];
  st.moves++; game.set("moves", st.moves);
  // The tray decides at once; the animation follows.
  st.tray.push(s);
  const used = new Set([...st.tray, ...st.clearing].filter((t) => t !== s && t.state !== "pop" && t.state !== "gone").map((t) => t.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  s.slot = slot < TRAY ? slot : st.tray.length - 1;
  const same = st.tray.filter((t) => t.c === s.c);
  if (same.length === 3) {
    for (const t of same) t.clear = true;
    st.clearing.push(...same);
    st.tray = st.tray.filter((t) => t.c !== s.c);
  }
  const left = p.screws.filter((t) => t.state === "in");
  const won = st.plates.every((q) => q.screws.every((t) => t.state !== "in"));
  if (!won && same.length < 3 && st.tray.length >= TRAY) { st.lost = true; st.over = true; }
  if (won) st.over = true;

  st.flying++;
  game.sound("click", 0.6); game.vibrate(12);

  // The plate: hangs and swings on its last screw, or falls when none is left.
  if (left.length === 0) game.wait(0.12, () => dropPlate(st, game, p));
  else if (left.length === 1) {
    p.state = "swing";
    p.pivot = screwPos(left[0]);
    p.pl = [left[0].lx, left[0].ly];
    // A little push as it comes loose, so a plate standing on its screw topples instead of balancing.
    p.omega = (p.omega || 0) + (game.random(0, 1) < 0.5 ? -1 : 1) * game.random(0.5, 0.9);
  }
  if (won) { game.slowMotion(0.35, 1.1); game.wait(0.9, () => winNow(st, game)); }
}

function nudge(st, game, s, by) {
  // A covered screw only rattles; the plate in the way flashes and knocks.
  game.sound("hit", 0.3); game.vibrate(20);
  s.nudge = 0.35;
  if (by) { by.face.flash("#FFFFFF", 0.14); by.bump = 0.07; by.dirty = true; }
}

// ---------- every frame ----------
// The swing and the fall stay scripted: the swing rocks the plate out of the board as it hangs, the
// fall first slides under the plates above before it tumbles out, and the solver in the tests replays
// exactly this motion to prove every level can be cleared.
function updatePlate(st, game, p, dt) {
  if (!p.settled) {
    const k = (st.clock - p.t0) / 0.36;
    if (k >= 1) {
      p.settled = true; p.dz = 0; p.spinIn = 0;
      if (st.view === 0 || st.view === 1) {
        game.sound("place", 0.3);
        game.burst([p.x, p.y, p.z + 0.2], { color: "#D9CBB5", count: 6, speed: 1.4, size: 0.07, gravity: 2, life: 0.4 });
      }
    } else if (k < 0) p.dz = 40;
    else { const e = easeOut(k); p.dz = (1 - e) * 7; p.spinIn = (1 - e) * 28; }
    p.dirty = true;
  }
  if (p.bump > 0) { p.bump = Math.max(0, p.bump - dt * 0.5); p.dirty = true; }
  if (p.state === "swing") {
    // A pendulum around the last screw: the plate's middle wants to hang straight below it.
    const L = Math.hypot(p.pl[0], p.pl[1]);
    if (L < 0.05) return;
    const a = rad(p.rot), c = Math.cos(a), s = Math.sin(a);
    const cx = p.pivot[0] - (p.pl[0] * c - p.pl[1] * s), cy = p.pivot[1] - (p.pl[0] * s + p.pl[1] * c);
    const phi = Math.atan2(cy - p.pivot[1], cx - p.pivot[0]);
    let err = phi + Math.PI / 2;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    const alpha = -(9.8 * st.swing / L) * Math.sin(err) - st.damping * p.omega;
    p.omega += alpha * dt;
    p.rot += deg(p.omega * dt);
    const a2 = rad(p.rot), c2 = Math.cos(a2), s2 = Math.sin(a2);
    p.x = p.pivot[0] - (p.pl[0] * c2 - p.pl[1] * s2);
    p.y = p.pivot[1] - (p.pl[0] * s2 + p.pl[1] * c2);
    // Loose on its screw, it rocks out of the board's plane as it swings.
    p.tilt = Math.max(-p.maxTilt, Math.min(p.maxTilt, p.omega * 7));
    if (Math.abs(p.omega) > 1e-4 || Math.abs(err) > 1e-4) p.dirty = true;
  } else if (p.state === "fall") {
    p.t += dt;
    // It slides down under the plates above it; once nothing is above, it tumbles out towards the camera.
    if (!p.free && (p.t > 1.4 || !st.plates.some((o) => o !== p && onBoard(o) && o.layer > p.layer && overlap(o, p)))) {
      p.free = true; p.tf = 0;
      p.spinV = [game.random(-5, 5), game.random(-4, 4), p.spinV[2] + game.random(-1, 1)];
      p.vz = game.random(3.2, 4.4);
    }
    p.vy -= st.fall * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    let w = [0, 0, p.spinV[2]];
    if (p.free) {
      p.tf += dt;
      const ramp = Math.min(1, p.tf / 0.35);
      w = [p.spinV[0] * ramp, p.spinV[1] * ramp, p.spinV[2]];
      p.z += p.vz * dt;
    }
    // Spin about the world axis w (radians per second); the root keeps the turn it has.
    const wl = Math.hypot(w[0], w[1], w[2]);
    if (wl > 1e-6) p.root.rotateWorld([w[0] / wl, w[1] / wl, w[2] / wl], deg(wl * dt));
    p.rot += deg(w[2] * dt);
    p.dirty = true;
    if (p.y < -15 || p.t > 4) {
      p.state = "gone";
      p.root.destroy();                        // its parts go with it
      p.dirty = false;
    }
  }
}

function updateScrew(st, game, s, dt) {
  switch (s.state) {
    case "in": {
      let moved = false;
      if (!s.seated) {
        // Screwed in at the start of the level, one after another.
        const k = (st.clock - s.t0) / 0.3;
        if (k >= 1) { s.seated = true; s.lift = 0; s.spin = 0; if (st.view === 0) game.sound("click", 0.12); }
        else if (k < 0) s.lift = 40;
        else { const e = easeOut(k); s.lift = (1 - e) * 0.8; s.spin = (1 - e) * 540; }
        moved = true;
      }
      if (s.wig >= 0) {
        // Menu: a screw backs out a little and turns back in.
        s.wig += dt;
        const k = Math.min(1, s.wig / 0.8), b = Math.sin(k * Math.PI);
        s.lift = b * 0.32; s.spin = -b * 260;
        if (k >= 1) { s.wig = -1; s.lift = 0; s.spin = 0; }
        moved = true;
      }
      if (moved) { screwOnPlate(s); return; }
      if (s.nudge > 0) {
        // A rattle on the spot: turn about its own axis, wherever the plate hangs.
        s.nudge = Math.max(0, s.nudge - dt);
        const k = 1 - s.nudge / 0.35;
        const spin = 28 * Math.sin(k * Math.PI * 4) * (1 - k);
        s.root.rotateLocal("z", spin - s.spin);
        s.spin = spin;
      }
      return;
    }
    case "rise": {
      s.t += dt;
      const k = Math.min(1, s.t / RISE), e = inOut(k);
      const lift = e * 0.85, turn = -e * 1080;
      s.pos = [s.p0[0] + s.axis[0] * lift, s.p0[1] + s.axis[1] * lift, s.p0[2] + s.axis[2] * lift];
      s.root.setPosition(s.pos[0], s.pos[1], s.pos[2]);
      s.root.rotateLocal("z", turn - s.turned);
      s.turned = turn;
      if (k >= 1) {
        s.state = "fly"; s.t = 0; s.from = s.pos;
        s.spin = s.plate.rot + s.twist - 1080;
        game.sound("pop", 0.55);
        game.burst(s.pos, { color: "#E8EDF3", color2: COLORS[s.c], count: 8, speed: 1.8, size: 0.07, gravity: 3, life: 0.4 });
      }
      return;
    }
    case "fly": {
      s.t += dt;
      const k = Math.min(1, s.t / FLY), e = 1 - (1 - k) * (1 - k);
      const to = trayPos(st, s.slot); to[2] += 0.34;
      const a = s.from, c = [(a[0] + to[0]) / 2, Math.max(a[1], to[1]) + 1.2, Math.max(a[2], to[2]) + 2.4];
      const u = 1 - e;
      const pos = [0, 1, 2].map((i) => u * u * a[i] + 2 * u * e * c[i] + e * e * to[i]);
      s.spin += dt * 720;
      placeScrew(s, pos, s.spin, -360 * inOut(k));   // a somersault on the way
      if (k >= 1) { s.state = "seat"; s.t = 0; }
      return;
    }
    case "seat": {
      s.t += dt;
      const k = Math.min(1, s.t / LAND), e = easeOut(k);
      const to = trayPos(st, s.slot);
      s.spin += dt * 1100 * (1 - k);
      placeScrew(s, [to[0], to[1], to[2] + 0.34 * (1 - e)], s.spin);
      if (k >= 1) { s.state = "tray"; st.flying--; land(st, game, s); }
      return;
    }
    case "tray": {
      const to = trayPos(st, s.slot);
      const d = Math.hypot(to[0] - s.pos[0], to[1] - s.pos[1]);
      let spin = s.spin;
      if (st.loseShown || st.view === 3) spin += 16 * Math.sin(st.clock * 30 + s.slot) * Math.max(0, Math.sin(st.clock * 2.2 + s.slot * 0.4));
      if (d > 0.002 || spin !== s.spin || st.loseShown) {
        const pos = d > 0.002 ? lerp3(s.pos, to, Math.min(1, dt * 14)) : to;
        if (d > 0.002) s.spin += dt * 400;
        placeScrew(s, pos, spin);
      }
      return;
    }
    case "pop": {
      s.t += dt;
      const k = Math.min(1, s.t / POP);
      const f = k < 0.35 ? 1 + k : 1.35 * (1 - (k - 0.35) / 0.65);
      scaleScrew(s, Math.max(0.01, f));
      s.spin += dt * 1400;
      placeScrew(s, [s.pos[0], s.pos[1], s.pos[2] + dt * 2], s.spin);
      if (k >= 1) { s.root.destroy(); s.state = "gone"; }
      return;
    }
  }
}

// ---------- camera ----------
function fitCamera(st, game) {
  const cam = game.camera;
  if (!cam) return;
  st.cam = cam; st.camHome = cam.position;
  // Show the board's width on a narrow phone, its height on a wider screen.
  const aspect = Math.max(0.3, game.screen.width / Math.max(1, game.screen.height));
  game.fitWidth(2 * Math.max(VIEW_W, VIEW_H * aspect), CAM_DIST);
}
/** Menus: the camera drifts slowly around the board. */
function swayCamera(st) {
  if (!st.cam) return;
  const h = st.camHome, t = st.clock;
  const p = [h[0] + Math.sin(t * 0.37) * 1.1, h[1] + Math.sin(t * 0.29) * 0.4, h[2]];
  st.cam.setPosition(p[0], p[1], p[2]);
  const dx = p[0], dy = p[1] - ${CAM_TARGET_Y}, dz = p[2];
  st.cam.setRotation(-deg(Math.atan2(dy, Math.hypot(dx, dz))), deg(Math.atan2(dx, dz)), 0);
}

// ---------- the menu, clear and tray-full figures ----------
function buildFigure(st, game, plates, off, startAt) {
  plates.forEach((d, i) => {
    const p = makePlate(st, game, d, i, off);
    p.t0 = startAt + i * 0.13;
    // The screws turn in once their plate has landed.
    p.screws.forEach((s, k) => { s.t0 = p.t0 + 0.36 + k * 0.05; });
    st.plates.push(p);
  });
  const last = st.plates[st.plates.length - 1];
  return last ? last.t0 + 0.36 + (last.screws.length - 1) * 0.05 + 0.3 : startAt;
}

function startShowcase(st, game) {
  if (st.view === 1) {
    buildFigure(st, game, LEVELS[2].plates, [0, 0.7], 0.2);
    st.nextWig = 2.3;
  } else if (st.view === 2) {
    st.big = makeScrew(st, game, "Gold screw", 3.2);
    st.orbit = ["r", "b", "g", "y"].map((c) => makeScrew(st, game, SCREWS[c], 1.3));
  } else if (st.view === 3) {
    st.trayY = LOST_TRAY_Y;
    ["r", "b", "y", "g", "b"].forEach((c, i) => {
      const s = makeScrew(st, game, SCREWS[c], 1);
      Object.assign(s, { c, state: "tray", slot: i, spin: game.random(0, 180) });
      placeScrew(s, trayPos(st, i), s.spin);
      st.screws.push(s);
    });
    st.loose = makeScrew(st, game, SCREWS.r, 1.5);
  }
}

function updateShowcase(st, game, dt) {
  swayCamera(st);
  for (const p of st.plates) updatePlate(st, game, p, dt);
  placeDirty(st);
  for (const s of st.screws) updateScrew(st, game, s, dt);
  const t = st.clock;
  if (st.view === 1 && t > st.nextWig) {
    st.nextWig = t + 1.3;
    const free = st.screws.filter((s) => s.state === "in" && s.seated && s.wig < 0);
    if (free.length) { free[Math.floor(game.random(0, free.length - 0.001))].wig = 0; }
  } else if (st.view === 2) {
    const k = easeOut(t / 0.8);
    // Turned three-quarters to the camera so its head, shaft and thread all show; it rocks and spins.
    placeScrew(st.big, [0.25, 1.4 + Math.sin(t * 1.6) * 0.15 + (1 - k) * -7, 2.4], t * 160, -25, 38 + Math.sin(t * 0.8) * 22);
    st.orbit.forEach((s, i) => {
      const a = t * 0.8 + i * Math.PI / 2, r = 2.55;
      placeScrew(s, [Math.cos(a) * r, 0.9 + Math.sin(a) * r * 1.2, 1.6 + Math.sin(a) * 0.4], -t * 300 + i * 40, -30, Math.cos(a) * 35);
    });
  } else if (st.view === 3) {
    // One more screw wants in: it hovers over the full tray and shakes its head.
    placeScrew(st.loose, [0, LOST_TRAY_Y + 2.1 + Math.sin(t * 2) * 0.12, TRAY_Z + 1.0], t * 40, -25, Math.sin(t * 5) * 28 * Math.max(0, Math.sin(t * 1.3)));
  }
}
function placeDirty(st) { for (const p of st.plates) if (p.dirty) { placePlate(p); p.dirty = false; } }

behaviour("Unscrew", {
  settings: { swing: 1.0, damping: 1.5, fall: 18, view: 0 },
  start(me, game) {
    this.plates = []; this.screws = []; this.tray = []; this.clearing = []; this.byRoot = new Map();
    // In a game feed the moves (screws out) add up over the levels of the run: they are its score.
    this.moves = game.feed.mode ? Number(game.get("moves")) || 0 : 0; this.flying = 0; this.botWait = 1; this.over = false; this.lost = false; this.loseShown = false;
    this.clock = 0; this.ready = false; this.trayY = TRAY_Y; this.cam = null;
    this.view = Math.round(Number(this.view) || 0);
    fitCamera(this, game);
    if (this.view !== 0) { startShowcase(this, game); this.built = true; return; }
    let level = Math.round(Number(game.get("level") ?? 1));
    if (!(level >= 1 && level <= LEVELS.length)) level = 1;
    // The feed's preview shows the second or the third level, a different one now and then.
    if (game.feed.mode === "preview") level = 2 + Math.floor(Math.random() * 2);
    game.set("level", level);
    this.level = level;
    const L = LEVELS[level - 1];
    // Plates come down one after another; then their screws turn in.
    this.introEnd = buildFigure(this, game, L.plates, [0, 0], 0.1);
    game.set("levelName", L.name); game.set("moves", this.moves); game.set("platesLeft", L.plates.length);
    game.set("won", 0); game.set("lost", 0);
    this.built = true;
  },
  update(me, game, dt) {
    if (!this.built) return;
    dt = Math.min(dt, 1 / 20);
    this.clock += dt;
    if (this.view !== 0) { updateShowcase(this, game, dt); return; }
    if (!this.ready && this.clock >= this.introEnd) this.ready = true;
    if (game.feed.mode === "preview") demoStep(this, game, dt);
    // Plates first (their roots carry the seated screws), then the screws that move on their own.
    for (const p of this.plates) updatePlate(this, game, p, dt);
    placeDirty(this);
    // The tray closes up once nothing in it is waiting to pop.
    if (!this.clearing.length) this.tray.forEach((s, i) => { s.slot = i; });
    for (const s of this.screws) updateScrew(this, game, s, dt);
  },
  on: {
    pointerDown(me, game, ptr) {
      if (this.view !== 0 || !this.ready || this.over || !this.plates || game.feed.mode === "preview") return;
      // What is under the finger: a screw head (its other parts let taps through), or a plate / the board.
      const hit = game.pickAt(ptr.x, ptr.y);
      if (!hit) return;
      const parent = hit.actor && hit.actor.parent;
      let best = parent ? this.byRoot.get(parent) : null;
      if (!best || best.state !== "in" || !onBoard(best.plate)) {
        // Near a screw is enough: the nearest one within reach of where the finger landed, higher plates first.
        best = null;
        let bestScore = Infinity;
        for (const s of this.screws) {
          if (s.state !== "in" || !onBoard(s.plate)) continue;
          const [x, y] = screwPos(s);
          const d = Math.hypot(x - hit.point[0], y - hit.point[1]) / TOUCH;
          if (d > 1) continue;
          const score = d - s.plate.layer * 0.08;
          if (score < bestScore) { best = s; bestScore = score; }
        }
      }
      if (!best) return;
      const by = blockerOf(this, best);
      if (by) nudge(this, game, best, by);
      else unscrew(this, game, best);
    },
  },
});
`;

// ---------- scene building ----------

const WALL = '#2A3340';

interface PrimOpts { primitive?: 'box' | 'cylinder' | 'sphere' | 'torus' | 'cone'; rotation?: Vec3; gloss?: number; metalness?: number; about?: string; hidden?: boolean; cast?: boolean; receive?: boolean; batch?: boolean; ignoreTaps?: boolean }

function prim(name: string, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  if (o.rotation) b.rotation = o.rotation;
  b.render = {
    primitive: o.primitive ?? 'box',
    material: { color, gloss: o.gloss ?? 0.4, ...(o.metalness !== undefined ? { metalness: o.metalness } : {}) },
    castShadows: o.cast ?? true,
    receiveShadows: o.receive ?? true,
    ...(o.batch ? { batch: true } : {}),
  };
  b.physics = defaultPhysics('none', 'box');
  if (o.about) b.about = o.about;
  if (o.hidden) b.visible = false;
  if (o.ignoreTaps) b.ignoreTaps = true;
  return b;
}

/** Soft glow on the bright highlights and darker corners. */
export const UNSCREW_POST: PostSettings = {
  enabled: true, bloom: 0.28, bloomThreshold: 0.82, vignette: 0.42, saturation: 1.0, contrast: 1.08,
  brightness: 1.0, fringing: 0, sharpen: 0.2, tonemap: 'aces',
};

/** A pegboard in a wooden frame on a dark wall, seen from a little above, with a warm key light and a cool fill. */
function boardScene(name: string, trayY: number | null): Scene {
  const s = newScene(name, '3d');
  s.objects = [];
  s.look = 'studio';
  s.lookOverrides = {
    sky: '#141A22', horizon: '#26303C', ambient: '#4E5258', sun: '#FFEAD2', sunIntensity: 1.35,
    shadows: true, fog: false, exposure: 1.0, toneMapping: 'aces',
  };
  s.post = { ...UNSCREW_POST };
  s.gravity = 9.81;
  s.floorY = null;
  const cam = newObject('camera', 'Camera', CAM_POS);
  cam.position = [...CAM_POS];
  cam.rotation = [CAM_PITCH, 0, 0];
  cam.camera = { fov: 50, ortho: false, orthoHeight: 7, near: 0.5, far: 120, clearColor: WALL, main: true };
  cam.about = 'Looks at the pegboard from a little above; the Unscrew script widens it to fit the phone.';
  const key = newObject('light', 'Key light', [-4, 8, 8]);
  key.light = { type: 'directional', color: '#FFE4C2', intensity: 1.65, shadows: true };
  key.rotation = [62, -28, 0];
  key.about = 'Warm key light from the top left; casts the plates\' shadows on the board.';
  const fill = newObject('light', 'Fill light', [5.5, -2.5, 8]);
  fill.light = { type: 'point', color: '#B4C6F2', intensity: 0.6, shadows: false, range: 24 };
  const bounce = newObject('light', 'Bounce light', [-4, -7, 5]);
  bounce.light = { type: 'point', color: '#FFB67A', intensity: 0.45, shadows: false, range: 16 };
  const wall = prim('Wall', [0, 0, -1.2], [40, 40, 0.4], WALL, { gloss: 0.15, cast: false, about: 'The workshop wall behind the board. Decoration.' });
  const board = prim('Pegboard', [0, BOARD_Y, -0.2], [BOARD_W, BOARD_H, 0.4], '#4D5865', { gloss: 0.28, about: 'The pegboard the plates are screwed to (its face is z = 0). Decoration.' });
  const frame: SceneObject[] = [
    prim('Frame top', [0, BOARD_Y + BOARD_H / 2 + 0.17, -0.12], [BOARD_W + 0.68, 0.34, 0.56], '#6E4529', { gloss: 0.45 }),
    prim('Frame bottom', [0, BOARD_Y - BOARD_H / 2 - 0.17, -0.12], [BOARD_W + 0.68, 0.34, 0.56], '#6E4529', { gloss: 0.45 }),
    prim('Frame left', [-BOARD_W / 2 - 0.17, BOARD_Y, -0.12], [0.34, BOARD_H, 0.56], '#623D24', { gloss: 0.45 }),
    prim('Frame right', [BOARD_W / 2 + 0.17, BOARD_Y, -0.12], [0.34, BOARD_H, 0.56], '#623D24', { gloss: 0.45 }),
  ];
  const holes: SceneObject[] = [];
  for (let r = 0; r < 11; r++) for (let c = 0; c < 7; c++) {
    holes.push(prim(`Peg hole ${r * 7 + c + 1}`, [-2.85 + c * 0.95, BOARD_Y + 4.65 - r * 0.93, 0.004], [0.15, 0.01, 0.15], '#252B33', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.05, cast: false, receive: false, batch: true }));
  }
  for (const o of [wall, board, ...frame, ...holes]) o.locked = true;
  s.objects.push(cam, key, fill, bounce, wall, board, ...frame, ...holes);
  if (trayY !== null) {
    const tray = prim('Tray', [0, trayY, TRAY_Z - 0.45], [5.9, 1.04, 0.9], '#4A3427', { gloss: 0.55, about: 'The tray: five sockets for removed screws. Three of a colour pop out.' });
    const lip = prim('Tray lip', [0, trayY - 0.53, TRAY_Z - 0.04], [5.98, 0.08, 0.1], '#D6A03C', { gloss: 0.8, metalness: 0.3, cast: false });
    const sockets: SceneObject[] = [];
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * TRAY_GAP;
      sockets.push(prim(`Socket rim ${i + 1}`, [x, trayY, TRAY_Z + 0.005], [0.74, 0.02, 0.74], '#D6A03C', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.8, metalness: 0.3, cast: false, batch: true }));
      sockets.push(prim(`Socket ${i + 1}`, [x, trayY, TRAY_Z + 0.01], [0.56, 0.02, 0.56], '#140F0C', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.1, cast: false, batch: true }));
    }
    s.objects.push(tray, lip, ...sockets);
  }
  return s;
}

/** Screw colours: the template names the script spawns (one per colour, plus the golden trophy screw). */
const SCREW_FAMILIES: Array<[string, string]> = [['Red screw', '#F2464E'], ['Blue screw', '#2F7DF6'], ['Yellow screw', '#FFC424'], ['Green screw', '#27C26C'], ['Gold screw', '#F4C02F']];
/** A screw's parts under its root (the root's +z is the screw's axis): template, offset along the axis, size, turn, coloured? */
const SCREW_PARTS: Array<[string, number, Vec3, Vec3, boolean, PrimOpts['primitive']]> = [
  ['Screw head', 0, [0.5, 0.14, 0.5], [90, 0, 0], true, 'cylinder'],
  ['Screw cap', 0.07, [0.46, 0.11, 0.46], [90, 0, 0], true, 'sphere'],
  ['Slot', 0.112, [0.34, 0.07, 0.045], [0, 0, 0], false, 'box'],
  ['Shaft', -0.38, [0.15, 0.62, 0.15], [90, 0, 0], false, 'cylinder'],
  ['Thread', -0.24, [0.25, 0.3, 0.25], [90, 0, 0], false, 'torus'],
  ['Thread', -0.45, [0.25, 0.3, 0.25], [90, 0, 0], false, 'torus'],
  ['Tip', -0.76, [0.15, 0.14, 0.15], [-90, 0, 0], false, 'cone'],
];
const STEEL_PART: Record<string, string> = { Slot: '#1E2228', Shaft: '#B7BEC8', Thread: '#C6CCD4', Tip: '#B7BEC8' };

/**
 * One screw template: a root with its seven parts attached under it. game.spawn copies all of it, so
 * the script moves one object per screw. Only the head takes taps; the other parts let them through.
 * Every copy of a colour shares its materials, and the parts batch with their look-alikes.
 */
function screwFamily(name: string, color: string, at: Vec3): SceneObject[] {
  const root = newObject('group', name, at);
  root.visible = false;
  root.about = `Template: a whole ${name.toLowerCase()} (head, cap, slot, shaft, thread, tip attached under it). The script spawns copies.`;
  const parts = SCREW_PARTS.map(([part, off, size, turn, colored, primitive]) => {
    const o = prim(`${name} ${part.toLowerCase()}`, [0, 0, off], size, colored ? color : STEEL_PART[part], {
      primitive, rotation: turn, gloss: colored ? 0.85 : part === 'Slot' ? 0.3 : 0.75, metalness: colored ? 0.1 : part === 'Slot' ? undefined : 0.3,
      cast: part !== 'Slot', batch: true, ignoreTaps: part !== 'Screw head',
    });
    o.parent = root.id;
    return o;
  });
  return [root, ...parts];
}

/** The parts the script copies: a plate root with the plate's parts, and a screw per colour. */
function templates(): SceneObject[] {
  const t = (o: SceneObject) => { o.visible = false; return o; };
  const plate = newObject('group', 'Plate', [12, -2, 0]);
  plate.visible = false;
  plate.about = 'Template: the root of a plate. The script attaches the body, face, grain, holes and screws under it and then only moves the root.';
  return [
    plate,
    t(prim('Plate body', [12, 0, 0], [2, 1, 0.24], '#A06A38', { gloss: 0.35, about: 'Template: the body of a plate (its rim and sides). The script sizes and colours each copy; steel looks get a shinier material.' })),
    t(prim('Plate face', [12, 1.5, 0], [1.86, 0.86, 0.03], '#E6B57E', { gloss: 0.45, cast: false, about: 'Template: the lighter top of a plate, inset to look bevelled.' })),
    t(prim('Grain', [12, 6, 0], [1, 0.024, 0.006], '#CB955C', { gloss: 0.3, cast: false, about: 'Template: a grain line on a plate.' })),
    t(prim('Washer', [12, 7, 0], [0.6, 0.008, 0.6], '#B9C1CB', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.8, metalness: 0.25, cast: false, batch: true, about: 'Template: the steel ring around a screw hole.' })),
    t(prim('Hole', [12, 8, 0], [0.4, 0.008, 0.4], '#17120E', { primitive: 'cylinder', rotation: [90, 0, 0], gloss: 0.1, cast: false, batch: true, about: 'Template: a drilled screw hole.' })),
    ...SCREW_FAMILIES.flatMap(([name, color], i) => screwFamily(name, color, [14 + i * 1.2, 0, 0])),
  ];
}

export function unscrewProject(): Project {
  const p = newProject('Unscrew', '3d');
  p.settings.ui = { theme: 'candy', primary: '#3D8BFF' }; // Candy HUD with a blue-screw button.
  p.example = 'unscrew';
  p.scenes = [];
  p.variables = [
    newVariable('level', 1, true),
    newVariable('bestLevel', 0, true),
    newVariable('levelName', 'First turns'),
    newVariable('moves', 0),
    newVariable('platesLeft', 0),
    newVariable('won', 0),
    newVariable('lost', 0),
    newVariable('clearTitle', 'Level cleared!'),
  ];

  const script = newScript('Unscrew', 'developer', UNSCREW_SOURCE);
  script.steps = [
    'Fit the camera to the phone. Read the level (1 to 3); its plates come down onto the pegboard one after another, each a root with a thick body, a lighter bevelled top, grain lines and washered holes attached, and its coloured screws (one template each) turn in and ride on the plate.',
    'A tap picks what is under the finger: a screw head, or else the screw nearest the finger. If a higher plate overlaps it, it only rattles and that plate flashes and knocks.',
    'A free screw spins up out of its plate, pops and flies in an arc into the next tray socket, screwing itself in. Three of a colour in the tray burst and leave; the rest slide together.',
    'A plate left on one screw swings around it like a pendulum, rocking out of the board, and can cover other screws while it hangs. With no screw left it slides down under the plates above it, then tumbles off towards the camera.',
    'When every screw is out: slow motion, confetti, cheer, keep the best level and set won. When the tray fills with no match: shake, red flash and set lost.',
    'In the menu, clear and tray-full scenes (view 1, 2, 3) it builds their 3D figures instead and lets the camera drift.',
  ];
  script.settings = [
    { key: 'swing', label: 'Swing strength', value: 1, min: 0, max: 3, step: 0.1 },
    { key: 'damping', label: 'Swing damping', value: 1.5, min: 0, max: 5, step: 0.1 },
    { key: 'fall', label: 'Falling gravity', value: 18, min: 2, max: 40, step: 1, unit: 'm/s²' },
    { key: 'view', label: 'Scene (0 play, 1 menu, 2 clear, 3 tray full)', value: 0, min: 0, max: 3, step: 1 },
  ];
  p.scripts = [script];
  const runner = (name: string, view: number, about: string): SceneObject => {
    const m = newObject('marker', name, [0, -7.5, 0]);
    m.marker = { tag: name.toLowerCase(), color: '#F4C02F' };
    m.about = about;
    m.behaviours = [newBehaviour('script', script.id, script.name, { swing: 1, damping: 1.5, fall: 18, view })];
    return m;
  };

  // ---- screens ----
  const hud = newScreen('Screw HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'button', text: 'Restart', anchor: 'top', align: 'right', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'click', volume: 0.4 }), act('restartScene')] },
    // Below the board: at the top it would lie on the first holes of the tray.
    { id: uid('e'), type: 'text', text: 'Level {level} · {levelName}', anchor: 'bottom', size: 'small' },
    { id: uid('e'), type: 'text', text: 'Moves {moves}   ·   Plates left {platesLeft}', anchor: 'bottom', size: 'small', color: '#C9D3DE' },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Unscrew', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Tap screws out. Plates on top hide the screws below. Three of a colour leave the tray.', anchor: 'top', size: 'small', color: '#C9D3DE' },
    { id: uid('e'), type: 'button', text: 'Play level {level}', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select', volume: 0.5 }), act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'button', text: 'Start from level 1', anchor: 'bottom', size: 'small', style: 'ghost', actions: [act('setVar', { name: 'level', value: 1 }), act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'text', text: 'Levels cleared: {bestLevel} of 3', anchor: 'bottom', size: 'small', color: '#F4C02F' },
  ];
  const clearScreen = newScreen('Clear screen', 'hud');
  clearScreen.elements = [
    { id: uid('e'), type: 'text', text: '{clearTitle}', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: 'in {moves} moves', anchor: 'top', size: 'normal', color: '#F4C02F' },
    { id: uid('e'), type: 'button', text: 'Next level', anchor: 'bottom', size: 'big', actions: [act('addVar', { name: 'level', value: 1 }), act('playSound', { preset: 'select', volume: 0.5 }), act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'button', text: 'Play it again', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', size: 'small', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  const lostScreen = newScreen('Tray full screen', 'hud');
  lostScreen.elements = [
    { id: uid('e'), type: 'text', text: 'The tray is full', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: 'Pick screws so that three of a colour meet in the tray.', anchor: 'top', size: 'small', color: '#C9D3DE' },
    { id: uid('e'), type: 'button', text: 'Try again', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select', volume: 0.5 }), act('goToScene', { scene: 'Play' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  p.screens = [hud, menuScreen, clearScreen, lostScreen];

  // ---- play ----
  const play = boardScene('Play', TRAY_Y);
  play.about = `The puzzle: a pegboard in the x/y plane (face at z = 0), plates between x -2.7..2.7 and y -4..2.5 stacked 0.44 m apart towards the camera, the tray of five sockets at y ${TRAY_Y}. The Puzzle marker runs the Unscrew script, which spawns the level.`;
  play.objects.push(...templates(), runner('Puzzle', 0, 'Runs the Unscrew script for the whole level.'));
  play.hud = [hud.id];
  play.rules = [
    rule('Cleared', 'level', [when('varCompare', { name: 'won', op: 'eq', value: 1 })], [act('save'), act('goToScene', { scene: 'Level clear' })], 'When the script says every plate is down, save and show the clear screen.'),
    rule('Tray full', 'level', [when('varCompare', { name: 'lost', op: 'eq', value: 1 })], [act('goToScene', { scene: 'Tray full' })], 'When the tray fills with no match, show the try-again screen.'),
  ];

  // ---- menu ----
  const menu = boardScene('Main menu', null);
  menu.about = 'The title screen: the Little house figure comes down onto the pegboard and its screws back out and turn in again while the camera drifts.';
  menu.objects.push(...templates(), runner('Showcase', 1, 'Runs the Unscrew script in menu view: builds the figure, no taps.'));
  menu.hud = [menuScreen.id];

  // ---- level clear ----
  const clear = boardScene('Level clear', null);
  clear.about = 'Shown after a level is cleared: a big golden screw turns with four coloured screws circling it, confetti, moves, next level.';
  clear.post = { ...UNSCREW_POST, bloom: 0.5, bloomThreshold: 0.7 };
  const party = newObject('marker', 'Confetti', [0, 2.2, 4]);
  party.marker = { tag: 'confetti', color: '#F4C02F' };
  clear.objects.push(...templates(), runner('Trophy', 2, 'Runs the Unscrew script in clear view: the golden screw and its orbit.'), party);
  clear.hud = [clearScreen.id];
  clear.rules = [
    rule('Confetti', 'party', [when('sceneStart')], [
      act('burst', { at: 'confetti', color: '#F2464E', color2: '#2F7DF6', count: 80, speed: 7, shape: 'square' }),
      act('burst', { at: 'confetti', color: '#FFC424', color2: '#27C26C', count: 60, speed: 6, shape: 'star' }),
      act('playSound', { preset: 'cheer', volume: 0.6 }),
    ]),
    rule('More confetti', 'party', [when('every', { seconds: 1.4 })], [act('burst', { at: 'confetti', color: '#FFC424', color2: '#F2464E', count: 30, speed: 5, shape: 'square' })]),
  ];

  // ---- tray full ----
  const lost = boardScene('Tray full', LOST_TRAY_Y);
  lost.about = 'Shown when the tray fills up without a match: five unmatched screws rattle in the tray while one more hovers above with nowhere to go.';
  lost.objects.push(...templates(), runner('Full tray', 3, 'Runs the Unscrew script in tray-full view.'));
  lost.hud = [lostScreen.id];
  lost.rules = [rule('Sigh', 'scene', [when('sceneStart')], [act('playSound', { preset: 'over', volume: 0.5 })])];

  p.scenes = [menu, play, clear, lost];
  p.start = menu.id;
  return p;
}
