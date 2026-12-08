/**
 * Shared pieces of the racing section's side-view games (Drive Over, Hill Climber, Stunt Bike).
 *
 * SIDE_JS is pasted at the top of each play script: a small course language (pieces laid left to
 * right: flats, slopes, kickers, gaps, steps, seesaws, ferries, lifts, crumbling bridges, loops, items)
 * that becomes ground lines and moving parts in a game.world2d world, the drawing of that ground with
 * stretched sprites (earth columns, a wedge under every slope and a turf strip on top), the moving
 * parts' motion, two-thumb pedal input and a leading camera. The TypeScript half builds the art the
 * scripts move: flat-coloured vehicles with spinning wheels (unlit discs), pedals, the sky and its
 * parallax hills and clouds, and the hidden templates the course drawing spawns.
 */
import { newObject, newScene } from '../../core/defaults';
import type { PostSettings, Scene, SceneObject, Vec3 } from '../../core/schema';
import { quad, words } from '../arcadekit';

// ---------- the script half ----------

export const SIDE_JS = `// ---- side-view course kit (racing section): pieces -> ground, parts, drawing, pedals, camera ----
const DEPTH = 40;
/**
 * Lays pieces left to right from (sx, sy). Pieces:
 *  ["flat", len]  ["slope", len, dy]  ["hills", len, amp, wave]  ["ramp", len, h]  (kicker: rises, then drops back)
 *  ["gap", len, dy]  ["step", dy]  ["seesaw", len]  ["mover", len, period]  ["lift", dy, period]
 *  ["bridge", len, planks, seconds]  ["loop", r]  ["coins", n, spacing]  ["item", kind, dx, lift]  ["cp"]  ["finish"]
 */
function buildCourse(pieces, sx, sy) {
  const C = { lines: [], parts: [], items: [], cps: [], start: [sx + 4, sy], finish: 0, minY: sy, maxY: sy, length: 0 };
  let x = sx, y = sy, line = [[sx - 40, sy], [sx, sy]];
  const pt = (px, py) => { const l = line[line.length - 1]; if (Math.abs(l[0] - px) > 1e-6 || Math.abs(l[1] - py) > 1e-6) line.push([Math.round(px * 1000) / 1000, Math.round(py * 1000) / 1000]); C.minY = Math.min(C.minY, py); C.maxY = Math.max(C.maxY, py); };
  const end = () => { pt(x, y - DEPTH); C.lines.push(line); line = null; };
  const begin = () => { line = [[x, y - DEPTH], [x, y]]; C.minY = Math.min(C.minY, y); C.maxY = Math.max(C.maxY, y); };
  for (const p of pieces) {
    const k = p[0];
    if (k === "flat") { x += p[1]; pt(x, y); }
    else if (k === "slope") {
      const n = Math.max(2, Math.ceil(p[1] / 1.5)), x0 = x, y0 = y;
      for (let i = 1; i <= n; i++) { const t = i / n; pt(x0 + p[1] * t, y0 + p[2] * (1 - Math.cos(Math.PI * t)) / 2); }
      x += p[1]; y += p[2];
    } else if (k === "hills") {
      const n = Math.max(2, Math.ceil(p[1] / 1.2)), x0 = x;
      for (let i = 1; i <= n; i++) { const t = i / n; pt(x0 + p[1] * t, y + p[2] * (1 - Math.cos(2 * Math.PI * t * p[1] / p[3])) / 2); }
      x += p[1]; pt(x, y);
    } else if (k === "ramp") {
      const n = 8, x0 = x, y0 = y;
      for (let i = 1; i <= n; i++) { const t = i / n; pt(x0 + p[1] * t, y0 + p[2] * (0.35 * t + 0.65 * t * t)); }
      x += p[1]; pt(x, y);
    } else if (k === "gap") { end(); x += p[1]; y += p[2] || 0; begin(); }
    else if (k === "step") { y += p[1]; pt(x, y); }
    else if (k === "seesaw") {
      end();
      const L = p[1] + 2, H = 1.3;
      C.parts.push({ kind: "seesaw", x: x + p[1] / 2, y: y + H, L, a: Math.asin(H / (L / 2)) * 180 / Math.PI, x0: x, x1: x + p[1], gy: y });
      x += p[1]; begin();
    } else if (k === "mover") {
      end();
      const w = 4.6;
      C.parts.push({ kind: "mover", w, x0: x + w / 2 + 0.15, x1: x + p[1] - w / 2 - 0.15, y: y - 0.25, period: p[2] || 7, pit0: x, pit1: x + p[1], gy: y });
      x += p[1]; begin();
    } else if (k === "lift") {
      end();
      const w = 4.7;
      C.parts.push({ kind: "lift", w, x: x + 2.5, y0: y - 0.25, y1: y + p[1] - 0.25, period: p[2] || 8, pit0: x, pit1: x + 5, gy: y, gy1: y + p[1] });
      x += 5; y += p[1]; begin();
    } else if (k === "bridge") {
      end();
      const n = p[2] || 6, pw = p[1] / n;
      const planks = [];
      for (let i = 0; i < n; i++) planks.push({ x: x + pw * (i + 0.5), y: y - 0.2, w: pw - 0.06, h: 0.4 });
      C.parts.push({ kind: "bridge", planks, seconds: p[3] || 0.5, pit0: x, pit1: x + p[1], gy: y });
      x += p[1]; begin();
    } else if (k === "loop") {
      const r = p[1];
      x += 3; pt(x, y);
      C.parts.push({ kind: "loop", cx: x + r, cy: y + r, r });
      x += 2 * r + 3; pt(x, y);
    } else if (k === "coins") { for (let i = 0; i < p[1]; i++) C.items.push({ kind: "coin", x: x + 1 + i * (p[2] || 1.6), lift: 1.2 }); }
    else if (k === "item") C.items.push({ kind: p[1], x: x + (p[2] || 0), lift: p[3] || 0 });
    else if (k === "cp") C.cps.push({ x, y });
    else if (k === "finish") { C.finish = x; }
  }
  if (!C.finish) C.finish = x;
  x += 45; pt(x, y); pt(x, y - DEPTH);
  C.lines.push(line);
  C.length = x;
  C.killY = C.minY - 14;
  return C;
}

/** Puts the course into the world: ground lines, seesaws, ferries, lifts, bridge planks and loops. */
function makeCourse(world, C) {
  for (const l of C.lines) world.addGround(l);
  for (const p of C.parts) {
    if (p.kind === "seesaw") p.body = world.addBox(p.x, p.y, p.L, 0.4, { kind: "hinge", angle: p.a, limit: [-p.a, p.a], damping: 1.2 });
    else if (p.kind === "mover") p.body = world.addBox(p.x0, p.y, p.w, 0.5, { kind: "kinematic" });
    else if (p.kind === "lift") p.body = world.addBox(p.x, p.y0, p.w, 0.5, { kind: "kinematic" });
    else if (p.kind === "bridge") p.bodies = p.planks.map((q) => world.addBox(q.x, q.y, q.w, q.h, { breakAfter: p.seconds }));
    else if (p.kind === "loop") p.body = world.addLoop(p.cx, p.cy, p.r);
  }
}

/** Back and forth with a rest at each end (a quarter of the period each): 0..1..0 over a period. */
function shuttle(t, period) {
  const ph = ((t % period) + period) % period / period;
  const u = ph < 0.5 ? ph * 2 : 2 - ph * 2;
  const v = Math.max(0, Math.min(1, (u - 0.25) / 0.5));
  return v * v * (3 - 2 * v);
}

/** Moves the ferries and lifts to where they are at time t (call before world.step). */
function moveParts(C, t, dt) {
  for (const p of C.parts) {
    if (p.kind === "mover") p.body.driveTo(p.x0 + (p.x1 - p.x0) * shuttle(t + dt, p.period), p.y, 0, dt);
    else if (p.kind === "lift") p.body.driveTo(p.x, p.y0 + (p.y1 - p.y0) * shuttle(t + dt, p.period), 0, dt);
  }
}

function hash1(i) { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }

/**
 * Draws one ground line: an earth column under each piece, a wedge under each slope and a turf strip
 * along the top (templates "Earth", "Turf"; optional "Bush" / "Rock" now and then). Returns the actors.
 * look: { bottom, turf (strip thickness), deco (chance of a bush/rock), rocksOnly, earth / turfColor (tints) }.
 */
function drawLine(game, pts, look, out, seed) {
  const bottom = look.bottom;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (dx < 0.01) continue;
    const top = Math.min(a[1], b[1]);
    const col = game.spawn("Earth", [(a[0] + b[0]) / 2, (top + bottom) / 2, -0.2]);
    if (col) { col.setScale(dx + 0.04, Math.max(0.1, top - bottom), 1); if (look.earth) col.setColor(look.earth); out.push(col); }
    const len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) * 180 / Math.PI, nx = -dy / len, ny = dx / len;
    if (Math.abs(dy) > 0.02) {
      const th = Math.abs(dy) + 0.3;
      const w = game.spawn("Earth", [(a[0] + b[0]) / 2 - nx * th / 2, (a[1] + b[1]) / 2 - ny * th / 2, -0.19]);
      if (w) { w.setScale(len + 0.1, th, 1); w.setRotation(0, 0, ang); if (look.earth) w.setColor(look.earth); out.push(w); }
    }
    const t = game.spawn("Turf", [(a[0] + b[0]) / 2 - nx * look.turf * 0.3, (a[1] + b[1]) / 2 - ny * look.turf * 0.3, -0.1]);
    if (t) { t.setScale(len + look.turf * 0.6, look.turf, 1); t.setRotation(0, 0, ang); if (look.turfColor) t.setColor(look.turfColor); out.push(t); }
    // Now and then a bush or a rock on gentle ground.
    if (look.deco && Math.abs(dy / dx) < 0.3) {
      const h = hash1(Math.round(a[0] * 7) + (seed || 0));
      if (h < look.deco) {
        const name = h < look.deco * 0.55 && !look.rocksOnly ? "Bush" : "Rock";
        const px = a[0] + dx * hash1(Math.round(a[0] * 13) + 5);
        const d = game.spawn(name, [px, a[1] + dy * ((px - a[0]) / dx), -0.3]);
        if (d) { const s = 0.7 + hash1(Math.round(a[0] * 3)) * 0.7; d.setScale(s, s, 1); out.push(d); }
      }
    }
  }
  return out;
}

/** Draws the whole course: ground, parts (planks, platforms, loop rings), the finish and checkpoints. */
function drawCourse(game, C, look) {
  const out = [];
  C.lines.forEach((l, i) => drawLine(game, l, look, out, i * 17));
  for (const p of C.parts) {
    if (p.kind === "seesaw") { p.art = game.spawn("Seesaw", [p.x, p.y, 0.05]); if (p.art) p.art.setScale(p.L, 1, 1); p.foot = game.spawn("Pivot", [p.x, p.gy - 1.2, 0.04]); if (p.foot) p.foot.setScale(1, (p.y - p.gy + 1.2) + 0.3, 1); }
    else if (p.kind === "mover") { p.art = game.spawn("Ferry", [p.x0, p.y, 0.05]); }
    else if (p.kind === "lift") { p.art = game.spawn("Lift", [p.x, p.y0, 0.05]); const rail = game.spawn("Lift rail", [p.x, (Math.min(p.y0, p.y1) + Math.max(p.y0, p.y1)) / 2 - 3, -0.3]); if (rail) rail.setScale(1, Math.abs(p.y1 - p.y0) + 8, 1); }
    else if (p.kind === "bridge") { p.art = p.planks.map((q) => { const a = game.spawn("Plank", [q.x, q.y, 0.05]); if (a) a.setScale(q.w / 1.2, 1, 1); return a; }); }
    else if (p.kind === "loop") {
      const n = 40;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
        const rr = p.r + 0.2;
        const s = game.spawn("Loop rail", [p.cx + Math.cos(am) * rr, p.cy + Math.sin(am) * rr, i % 2 ? 0.06 : 0.07]);
        if (s) { s.setScale(rr * (a1 - a0) + 0.08, 1, 1); s.setRotation(0, 0, am * 180 / Math.PI + 90); }
      }
      const post = game.spawn("Loop post", [p.cx, p.cy - p.r * 0.5, -0.25]); if (post) post.setScale(1, p.r, 1);
    }
  }
  const fy = groundY(C, C.finish);
  const flag = game.spawn("Finish", [C.finish, fy, -0.05]);
  C.flag = flag;
  for (const cp of C.cps) cp.art = game.spawn("Checkpoint", [cp.x, cp.y, -0.05]);
  return out;
}

/** The ground height of the course's lines at x (top-most), or the start height. */
function groundY(C, x) {
  let best = null;
  for (const l of C.lines) for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i], b = l[i + 1];
    if (b[0] - a[0] < 0.01 || x < a[0] || x > b[0]) continue;
    const y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
    if (best === null || y > best) best = y;
  }
  return best === null ? C.start[1] : best;
}

/** Keeps the moving parts' sprites on their bodies. */
function drawParts(C) {
  for (const p of C.parts) {
    if ((p.kind === "seesaw" || p.kind === "mover" || p.kind === "lift") && p.art && p.body) { p.art.setPosition(p.body.x, p.body.y, 0.05); p.art.setRotation(0, 0, p.body.angle); }
    else if (p.kind === "bridge" && p.art) p.bodies.forEach((b, i) => { const a = p.art[i]; if (!a) return; a.setPosition(b.x, b.y, 0.05); a.setRotation(0, 0, b.angle); if (!b.broken && b.touchTime > 0) a.setRotation(0, 0, Math.sin(b.touchTime * 60) * 3 * b.touchTime / p.seconds); });
  }
}

// ---- pedals: fingers on the left / right half of the screen (or the arrow keys) ----
/** Which pedal a screen point presses: with lean buttons the screen is split in four. */
function pedalAt(game, p, four) {
  const sc = game.screen || { width: 390, height: 844 };
  const f = p.x / sc.width;
  if (!four) return f < 0.5 ? "brake" : "gas";
  return f < 0.25 ? "back" : f < 0.5 ? "fwd" : f < 0.75 ? "brake" : "gas";
}
function pedalDown(st, game, p, four) {
  const sc = game.screen || { width: 390, height: 844 };
  if (p.y < sc.height * 0.16) return;   // the top bar (pause) is not a pedal
  st.fingers = st.fingers || {};
  st.fingers[String(p.finger === undefined ? 0 : p.finger)] = pedalAt(game, p, four);
}
function pedalUp(st, game, p) {
  st.fingers = st.fingers || {};
  if (p.fingers === 0 || p.finger === undefined) st.fingers = {};
  else delete st.fingers[String(p.finger)];
}
/** The held controls: { gas, brake, back, fwd } (fingers and arrow keys). */
function held(st, game) {
  const h = { gas: false, brake: false, back: false, fwd: false };
  for (const k in (st.fingers || {})) h[st.fingers[k]] = true;
  const keys = game.input && game.input.keys;
  if (keys && keys.has) {
    if (keys.has("ArrowRight") || keys.has("d")) h.gas = true;
    if (keys.has("ArrowLeft") || keys.has("a")) h.brake = true;
    if (keys.has("ArrowUp") || keys.has("w")) h.back = true;
    if (keys.has("ArrowDown") || keys.has("s")) h.fwd = true;
  }
  return h;
}

// ---- the camera leads the vehicle; the sky and far hills follow it ----
function view(game, width) {
  const sc = game.screen || { width: 390, height: 844 };
  return { w: width, h: width * sc.height / sc.width };
}
function followCam(st, game, x, y, vx, vy, dt, V) {
  const lead = Math.max(-1, Math.min(V.w * 0.22, V.w * 0.12 + vx * 0.12));
  const tx = x + lead, ty = y + V.h * 0.12 + Math.max(-2, Math.min(2, vy * 0.08));
  if (st.camX === undefined) { st.camX = tx; st.camY = ty; }
  const k = Math.min(1, dt * 5);
  st.camX += (tx - st.camX) * k; st.camY += (ty - st.camY) * Math.min(1, dt * 3.5);
  if (game.camera) game.camera.setPosition(st.camX, st.camY, 10);
}
/** Sky and parallax: "Sky" stays behind the camera, "Clouds" (85%), "Far hills" (70%) and "Near hills" (40%) drift, wrapping round. */
function wrapMod(v, m) { return ((v % m) + m) % m; }
function drawSky(st, game, V) {
  const cx = st.camX, cy = st.camY;
  if (!st.sky) st.sky = { sky: game.find("Sky"), far: game.find("Far hills"), near: game.find("Near hills"), clouds: game.find("Clouds") };
  const s = st.sky, lift = Math.max(-3, Math.min(3, cy * 0.04));
  if (s.sky) s.sky.setPosition(cx, cy, -9);
  if (s.clouds) s.clouds.setPosition(cx - wrapMod(cx * 0.15, 50), cy + V.h * 0.22 - lift, -8);
  if (s.far) s.far.setPosition(cx - wrapMod(cx * 0.3, 42), cy - V.h * 0.12 - lift, -7);
  if (s.near) s.near.setPosition(cx - wrapMod(cx * 0.6, 66), cy - V.h * 0.2 - lift * 1.5, -6);
}
/** Puts the pedal sprites at the bottom corners of the view and lights the pressed ones. */
function drawPedals(st, game, V, h, names) {
  if (!st.pedalA) st.pedalA = names.map((n) => game.find(n));
  const n = names.length;
  const keys = n === 2 ? ["brake", "gas"] : ["back", "fwd", "brake", "gas"];
  st.pedalA.forEach((a, i) => {
    if (!a) return;
    const slot = n === 2 ? (i === 0 ? -1 : 1) * (V.w / 2 - 1.75) : (-V.w / 2 + V.w / 8 + i * V.w / 4);
    const on = !!h[keys[i]];
    const s = on ? 0.9 : 1;
    a.setPosition(st.camX + slot, st.camY - V.h / 2 + 2.1 - (on ? 0.12 : 0), 2);
    a.setScale(s, s, 1);
  });
}
`;

// ---------- the TypeScript half: art ----------

/** Unlit disc (a flat cylinder facing the camera). */
export function disc(name: string, pos: Vec3, d: number, color: string, parent?: string): SceneObject {
  const o = newObject('primitive', name, pos);
  o.render = { primitive: 'cylinder', material: { color, unlit: true }, castShadows: false, receiveShadows: false };
  o.scale = [d, 0.02, d];
  o.rotation = [90, 0, 0];
  o.physics = undefined;
  if (parent) o.parent = parent;
  return o;
}

/** A coloured rectangle (sprite). */
export function rect(name: string, pos: Vec3, w: number, h: number, color: string, o: { parent?: string; rot?: number; hidden?: boolean; batch?: boolean; about?: string } = {}): SceneObject {
  const q = quad(name, pos, w, h, color, { parent: o.parent, rot: o.rot, batch: o.batch, about: o.about, ignoreTaps: true });
  if (o.hidden) { q.visible = false; q.position = [0, -200, 0]; }
  return q;
}

export function group(name: string, pos: Vec3, about?: string, hidden = false): SceneObject {
  const g = newObject('group', name, hidden ? [0, -200, 0] : pos);
  if (about) g.about = about;
  if (hidden) g.visible = false;
  return g;
}

/** A wheel: tyre, rim, hub and two spokes (so the spin shows). */
export function wheelArt(name: string, r: number, c: { tyre: string; rim: string; hub: string }, pos: Vec3 = [0, 0, 0.6]): SceneObject[] {
  const g = group(name, pos, `${name}: the script puts it where the physics wheel is and turns it.`);
  return [g,
    disc(`${name} tyre`, [0, 0, 0], r * 2, c.tyre, g.id),
    disc(`${name} rim`, [0, 0, 0.02], r * 1.25, c.rim, g.id),
    rect(`${name} spoke 1`, [0, 0, 0.04], r * 1.15, r * 0.22, c.hub, { parent: g.id }),
    rect(`${name} spoke 2`, [0, 0, 0.04], r * 0.22, r * 1.15, c.hub, { parent: g.id }),
    disc(`${name} hub`, [0, 0, 0.06], r * 0.42, c.hub, g.id),
  ];
}

/** The two (or four) pedals drawn at the bottom of the view. */
export function pedalArt(names: Array<{ name: string; label: string; color: string }>): SceneObject[] {
  const out: SceneObject[] = [];
  for (const p of names) {
    const g = group(p.name, [0, -60, 2], `${p.name}: drawn at the bottom of the view; it sinks while held.`);
    out.push(g,
      rect(`${p.name} shadow`, [0.1, -0.16, -0.01], 2.7, 2.7, mix(p.color, '#000000', 0.55), { parent: g.id }),
      rect(`${p.name} pad`, [0, 0, 0], 2.6, 2.6, p.color, { parent: g.id }),
      rect(`${p.name} face`, [0, 0.12, 0.01], 2.2, 2.0, '#FFFFFF', { parent: g.id }),
      words(`${p.name} label`, p.label, [0, 0.12, 0.03], 0.62, p.color, g.id),
    );
  }
  return out;
}

export interface SkyLook { top: string; bottom: string; far: string; near: string; cloud: string; sun?: string }

/** Sky (two bands), a sun, parallax far / near hills (discs) and a few clouds, all moved by the script. */
export function skyArt(look: SkyLook): SceneObject[] {
  const sky = group('Sky', [0, 0, -9], 'The sky: the script keeps it behind the camera.');
  const out: SceneObject[] = [sky,
    rect('Sky top', [0, 10, 0], 80, 40, look.top, { parent: sky.id }),
    rect('Sky band', [0, -12, 0.01], 80, 10, look.bottom, { parent: sky.id }),
    rect('Sky haze', [0, -5, 0.01], 80, 5, mix(look.top, look.bottom), { parent: sky.id }),
  ];
  if (look.sun) out.push(disc('Sun', [5, 9, 0.05], 5, look.sun, sky.id));
  // Hill sizes repeat every 3 (far, 14 m apart: 42 m) and every 6 (near, 11 m apart: 66 m), so the script can wrap them.
  const far = group('Far hills', [0, 0, -7], 'Far hills: drift at 30% of the camera speed and wrap round.');
  out.push(far);
  for (let k = -4; k <= 5; k++) { const m = ((k % 3) + 3) % 3; out.push(disc(`Far hill ${k + 5}`, [k * 14, [-4, -6, -8][m], 0], [22, 28, 34][m], look.far, far.id)); }
  const near = group('Near hills', [0, 0, -6], 'Near hills: drift at 60% of the camera speed and wrap round.');
  out.push(near);
  for (let k = -6; k <= 7; k++) { const m = ((k % 3) + 3) % 3, n2 = ((k % 2) + 2) % 2; out.push(disc(`Near hill ${k + 7}`, [k * 11, [-8, -9.5][n2], 0.01 * m], [16, 20, 24][m], look.near, near.id)); }
  const clouds = group('Clouds', [0, 0, -8], 'Clouds drifting high up (wrap round every 50 m).');
  out.push(clouds);
  for (let k = -3; k <= 4; k++) {
    const x = k * 12.5, y = [0, 3, 1.5, 4][((k % 4) + 4) % 4];
    out.push(disc(`Cloud ${k + 4} a`, [x, y, 0], 3.2, look.cloud, clouds.id), disc(`Cloud ${k + 4} b`, [x + 1.6, y + 0.6, 0.01], 2.6, look.cloud, clouds.id), disc(`Cloud ${k + 4} c`, [x - 1.5, y - 0.2, 0.01], 2.2, look.cloud, clouds.id));
  }
  return out;
}

/** Halfway between two #RRGGBB colours. */
export function mix(a: string, b: string, t = 0.5): string {
  const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export interface GroundLook { earth: string; turf: string; bush: string; rock: string; plank: string; steel: string; stripe: string; lift: string }

/** Hides a template object below the scene and says what it is. */
export function template(o: SceneObject, about: string): SceneObject { o.visible = false; o.position = [0, -200, 0]; o.about = `Template: ${about}`; return o; }

/** The ground templates drawLine spawns: earth, turf, a bush and a rock. */
export function groundTemplates(g: { earth: string; turf: string; bush: string; rock: string }): SceneObject[] {
  const T = template;
  const out: SceneObject[] = [
    T(rect('Earth', [0, 0, 0], 1, 1, g.earth, { batch: true }), 'earth under the ground (stretched to fit).'),
    T(rect('Turf', [0, 0, 0], 1, 1, g.turf, { batch: true }), 'the top strip of the ground.'),
  ];
  const bush = T(group('Bush', [0, 0, 0]), 'a bush on the ground.');
  out.push(bush, disc('Bush a', [0, 0.3, 0], 1.2, g.bush, bush.id), disc('Bush b', [0.6, 0.2, 0.01], 0.9, g.bush, bush.id), disc('Bush c', [-0.55, 0.15, 0.01], 0.8, g.bush, bush.id));
  const rock = T(group('Rock', [0, 0, 0]), 'a rock on the ground.');
  out.push(rock, disc('Rock a', [0, 0.15, 0], 1.0, g.rock, rock.id), disc('Rock b', [0.35, 0.1, 0.01], 0.6, mix(g.rock, '#FFFFFF', 0.2), rock.id));
  return out;
}

/** A side-view 2D scene: flat look, no gravity or floor (the vehicle world has its own), an ortho camera. */
export function sideScene(name: string, sky: { top: string; bottom: string }, post: PostSettings, orthoHeight = 13): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: sky.top, horizon: sky.bottom };
  s.gravity = 0;
  s.floorY = null;
  s.transition = 'fade';
  s.post = { ...post };
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [6, 3, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight, near: 0.1, far: 60, clearColor: sky.top, main: true };
  cam.about = 'The camera: the play script fits the view across and leads the vehicle.';
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  return s;
}

/** Hidden templates the course drawing spawns. */
export function courseTemplates(g: GroundLook): SceneObject[] {
  const T = template;
  const out: SceneObject[] = groundTemplates(g);
  // Seesaw plank (stretched across) and its pivot post.
  const saw = T(group('Seesaw', [0, 0, 0]), 'a seesaw plank (the script stretches and turns it).');
  out.push(saw, rect('Seesaw wood', [0, 0, 0], 1, 0.4, g.plank, { parent: saw.id }), rect('Seesaw edge', [0, 0.16, 0.01], 1, 0.08, mix(g.plank, '#FFFFFF', 0.35), { parent: saw.id }));
  const pivot = T(group('Pivot', [0, 0, 0]), 'the post a seesaw turns on.');
  out.push(pivot, rect('Pivot post', [0, 0, 0], 0.5, 1, g.steel, { parent: pivot.id }));
  // Ferry platform with hazard stripes, lift cage, bridge plank.
  const ferry = T(group('Ferry', [0, 0, 0]), 'a ferry platform that shuttles across a pit.');
  out.push(ferry, rect('Ferry deck', [0, 0, 0], 4.6, 0.5, g.steel, { parent: ferry.id }));
  for (let i = 0; i < 6; i++) out.push(rect(`Ferry stripe ${i + 1}`, [-2 + i * 0.8, -0.05, 0.01], 0.35, 0.3, g.stripe, { parent: ferry.id, rot: 35 }));
  const lift = T(group('Lift', [0, 0, 0]), 'a lift platform that goes up and down a shaft.');
  out.push(lift, rect('Lift deck', [0, 0, 0], 4.7, 0.5, g.lift, { parent: lift.id }), rect('Lift light', [0, -0.05, 0.01], 4.2, 0.12, mix(g.lift, '#FFFFFF', 0.5), { parent: lift.id }));
  out.push(T(rect('Lift rail', [0, 0, 0], 0.25, 1, g.steel), 'the lift shaft rail.'));
  const plank = T(group('Plank', [0, 0, 0]), 'a crumbling bridge plank (it shakes, then falls).');
  out.push(plank, rect('Plank wood', [0, 0, 0], 1.2, 0.4, g.plank, { parent: plank.id }), rect('Plank crack', [0.1, 0, 0.01], 0.06, 0.3, mix(g.plank, '#000000', 0.4), { parent: plank.id, rot: 20 }));
  out.push(T(rect('Loop rail', [0, 0, 0], 1, 0.4, g.steel, { batch: true }), 'one piece of the loop-the-loop track.'));
  out.push(T(rect('Loop post', [0, 0, 0], 0.5, 1, mix(g.steel, '#000000', 0.25)), 'the post under a loop.'));
  // Finish arch and checkpoint flag.
  const fin = T(group('Finish', [0, 0, 0]), 'the finish: a chequered arch.');
  out.push(fin, rect('Finish post L', [-1.8, 2.4, 0], 0.3, 4.8, '#F4F1E6', { parent: fin.id }), rect('Finish post R', [1.8, 2.4, 0], 0.3, 4.8, '#F4F1E6', { parent: fin.id }));
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) out.push(rect(`Finish check ${i}-${j}`, [-1.75 + i * 0.5, 4.55 + j * 0.5, 0.01], 0.5, 0.5, (i + j) % 2 ? '#14161B' : '#FFFFFF', { parent: fin.id }));
  out.push(words('Finish label', 'FINISH', [0, 5.6, 0.02], 0.7, '#14161B', fin.id));
  const cp = T(group('Checkpoint', [0, 0, 0]), 'a checkpoint flag.');
  out.push(cp, rect('Checkpoint pole', [0, 1.6, 0], 0.14, 3.2, '#F4F1E6', { parent: cp.id }), rect('Checkpoint flag', [0.55, 2.8, 0.01], 1.0, 0.7, '#2BD46F', { parent: cp.id }));
  return out;
}
