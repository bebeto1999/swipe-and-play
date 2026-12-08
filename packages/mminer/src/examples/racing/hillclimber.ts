/**
 * Hill Climber: an endless side-view drive over rolling hills in a little jeep. Hold the right of
 * the screen for gas and the left for brake (in the air they tilt the jeep: gas pulls the nose up,
 * brake pushes it down). The tank empties as you go, so grab the fuel cans; pick up coins, earn air
 * time and flip bonuses, and go as far as you can. If the driver's head hits the ground, or the
 * fuel runs out, the run is over. Coins buy upgrades in the garage (engine, suspension, tyres, fuel
 * tank), and going far opens new stages: Meadow, Dunes (loose sand, bigger dunes) and the Moon (low
 * gravity).
 *
 * Built the way a studio user would: the jeep (body, roll cage, driver, two wheels) and the pedals
 * are scene objects; ground strips, coins, fuel cans and distance posts are hidden templates the
 * "Hill Climber" developer script spawns chunk by chunk as the jeep goes; the physics is the engine's
 * side-view vehicle world (game.world2d); the garage is a scene with tappable cards run by the
 * "Garage" script; HUD, pause and results are screens; a rule saves.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, packArt, quad, rule, when, words, type ScreenColors } from '../arcadekit';
import { SIDE_JS, disc, group, groundTemplates, mix, pedalArt, rect, sideScene, skyArt, template, wheelArt, type SkyLook } from './side2d';
import { SAVE_JS, endlessPause, endlessResults, endlessVariables, saveTickRule } from './endless';

// ---------- the stages and the jeep ----------

export interface HillStage {
  name: string;
  /** Gravity (m/s²), tyre grip factor. */
  g: number; grip: number;
  /** Hill height: starts at amp0, grows by `ramp` per metre up to ampMax; `wave` stretches the hills. */
  amp0: number; ramp: number; ampMax: number; wave: number;
  /** Phases of the three hill waves (each stage has its own fixed road). */
  p: [number, number, number];
  /** First fuel can, gap after it and how much each later gap grows (m). */
  can0: number; canGap: number; canGrow: number;
  /** Distances for bronze, silver and gold; best distance on the previous stage that opens this one. */
  medals: [number, number, number]; unlock: number;
  sky: SkyLook; earth: string; turf: string; rocksOnly: boolean; deco: number; color: string;
}

export const HILL_STAGES: HillStage[] = [
  {
    name: 'Meadow', g: 9.81, grip: 1, amp0: 1.2, ramp: 1 / 140, ampMax: 4.2, wave: 1, p: [0.4, 2.1, 4.0],
    can0: 110, canGap: 100, canGrow: 40, medals: [250, 600, 1200], unlock: 0,
    sky: { top: '#69C3FF', bottom: '#DDF4FF', far: '#A8D8C0', near: '#7CC491', cloud: '#FFFFFF', sun: '#FFF1B0' },
    earth: '#7A4E2D', turf: '#4FBF4A', rocksOnly: false, deco: 0.25, color: '#4FBF4A',
  },
  {
    name: 'Dunes', g: 9.81, grip: 0.86, amp0: 1.8, ramp: 1 / 110, ampMax: 6, wave: 1.6, p: [1.3, 0.2, 2.9],
    can0: 115, canGap: 105, canGrow: 40, medals: [250, 600, 1200], unlock: 400,
    sky: { top: '#FFB45C', bottom: '#FFE7B8', far: '#F2C07A', near: '#E6A85C', cloud: '#FFF3DD', sun: '#FFF6C9' },
    earth: '#C98B4A', turf: '#F2CF7A', rocksOnly: true, deco: 0.12, color: '#F2B33D',
  },
  {
    name: 'Moon', g: 3.4, grip: 0.9, amp0: 1.5, ramp: 1 / 120, ampMax: 5, wave: 1.25, p: [2.6, 1.1, 0.5],
    can0: 120, canGap: 110, canGrow: 45, medals: [250, 600, 1200], unlock: 400,
    sky: { top: '#0E1430', bottom: '#2B3566', far: '#3D4670', near: '#59618A', cloud: '#2B3566', sun: '#E8EEF9' },
    earth: '#6E7385', turf: '#B9BECC', rocksOnly: true, deco: 0.3, color: '#8E95B3',
  },
];

/** The jeep: chassis circles (the driver's head is the last one) and two sprung wheels. */
export const JEEP = {
  mass: 240, size: [3.0, 1.1],
  circles: [[-1.35, 0, 0.3], [1.35, 0, 0.3], [-0.95, 0.45, 0.3], [0.7, 0.4, 0.3], [-0.3, 1.15, 0.32, 'head']],
  wheels: [{ x: -1.1, y: -0.55, radius: 0.55 }, { x: 1.15, y: -0.55, radius: 0.55 }],
  motor: { speed: 12, torque: 420, brake: 900, reverse: 5 },
  tilt: { air: 300, ground: 0, max: 200 },
};

export const UPGRADES = [
  { key: 'engine', name: 'Engine', about: 'more pull and top speed' },
  { key: 'susp', name: 'Suspension', about: 'softer, longer springs' },
  { key: 'tyres', name: 'Tyres', about: 'more grip' },
  { key: 'fuel', name: 'Fuel tank', about: 'goes further on a tank' },
];
export const UPGRADE_COSTS = [40, 100, 200, 350, 600];
export const HILL_VIEW = 14;

const GARAGE_JS = `const STAGES = ${JSON.stringify(HILL_STAGES.map((s) => ({ name: s.name, unlock: s.unlock, color: s.color, medals: s.medals })))};
const UPGRADES = ${JSON.stringify(UPGRADES)};
const COSTS = ${JSON.stringify(UPGRADE_COSTS)};
function readGarage(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("garage") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.up = Object.assign({ engine: 0, susp: 0, tyres: 0, fuel: 0 }, d.up || {});
  for (const k in d.up) d.up[k] = Math.max(0, Math.min(COSTS.length, Math.floor(Number(d.up[k]) || 0)));
  d.stage = Math.max(0, Math.min(STAGES.length - 1, Math.floor(Number(d.stage) || 0)));
  d.best = Array.isArray(d.best) ? d.best.map((v) => Number(v) || 0) : [];
  while (d.best.length < STAGES.length) d.best.push(0);
  return d;
}
function stageOpen(d, i) { return i === 0 || d.best[i - 1] >= STAGES[i].unlock; }
`;

// ---------- the drive script ----------

export const HILL_SOURCE = `// Hill Climber: lays endless hills chunk by chunk in a side-view vehicle world (game.world2d), drives
// the jeep with the two pedals, burns fuel, picks up cans and coins, pays air time and flips, and
// ends the run when the driver's head hits the ground or the tank is dry.
const STAGE_DATA = ${JSON.stringify(HILL_STAGES)};
const JEEP = ${JSON.stringify(JEEP)};
const VIEW = ${HILL_VIEW};
const CH = 40;
${GARAGE_JS}
${SIDE_JS}
${SAVE_JS}

/** Ground height at x on a stage: three waves that grow with the distance, flat at the start. */
function hillY(S, x) {
  if (x <= 0) return 0;
  const a = Math.min(S.ampMax, S.amp0 + x * S.ramp), w = S.wave;
  const e0 = Math.min(1, x / 40), e = e0 * e0 * (3 - 2 * e0);
  return e * a * (0.6 * Math.sin(x / (9 * w) + S.p[0]) + 0.3 * Math.sin(x / (4.5 * w) + S.p[1]) + 0.1 * Math.sin(x / (2.2 * w) + S.p[2]));
}

/** The jeep with the bought upgrades. */
function jeepFor(d, S) {
  const u = d.up;
  const wheel = (w) => ({ x: w.x, y: w.y, radius: w.radius, hz: 2.6 + 0.25 * u.susp, damping: 0.45 + 0.04 * u.susp, up: 0.3 + 0.03 * u.susp, down: 0.25, friction: (0.95 + 0.09 * u.tyres) * S.grip });
  return Object.assign({}, JEEP, { wheels: JEEP.wheels.map(wheel), motor: { speed: 12 + 1.6 * u.engine, torque: 420 + 70 * u.engine, brake: 900, reverse: 5 } });
}
function tankFor(d) { return 18 + 5 * d.up.fuel; }

behaviour("Hill Climber", {
  settings: { stage: -1 },
  start(me, game) {
    const st = this;
    const d = readGarage(game);
    st.stageNo = st.stage >= 0 ? Math.min(STAGE_DATA.length - 1, Math.floor(st.stage)) : d.stage;
    const S = st.S = STAGE_DATA[st.stageNo];
    st.look = { bottom: -45, turf: 0.45, deco: S.deco, rocksOnly: S.rocksOnly, earth: S.earth, turfColor: S.turf };
    st.world = game.world2d({ gravity: S.g });
    st.chunks = {}; st.taken = {};
    st.groundY = (x) => hillY(S, x);
    // Fuel cans: further and further apart.
    st.cans = []; let cx = S.can0, gap = S.canGap;
    while (cx < 30000) { st.cans.push(cx); cx += gap; gap += S.canGrow; }
    st.best = d.best[st.stageNo] || 0;
    st.startX = 3;
    keepChunks(st, game, st.startX);
    st.car = st.world.addVehicle(Object.assign(jeepFor(d, S), { x: st.startX, y: hillY(S, st.startX) + 1.2 }));
    st.tank = tankFor(d); st.fuel = st.tank;
    st.carA = game.find("Jeep"); st.wheelA = [game.find("Wheel back"), game.find("Wheel front")];
    st.V = view(game, VIEW); game.fitWidth(VIEW);
    st.t = 0; st.over = false; st.fingers = {}; st.roofT = 0; st.stallT = 0; st.dryT = 0; st.puff = 0;
    st.dist = 0; st.coins = 0; st.mark = 100; st.lowWarned = false; st.beep = 0; st.bestShown = st.best <= 0;
    tintSky(game, S);
    game.set("stageName", S.name);
    game.set("distText", "0 m"); game.set("runCoins", 0); game.set("fuelPct", 100);
    if (game.feed.mode) game.set("distance", 0);
    game.set("bestText", st.best > 0 ? "Best " + st.best + " m" : "No best yet");
    game.set("won", false); game.set("newBest", false);
    game.popText(S.name.toUpperCase(), [st.car.x + 4, st.car.y + 3.2, 1], { color: "#FFFFFF", size: 1.2, life: 1.2 });
    game.sound("whistle", 0.5);
    tick(st, game, 0);
  },
  update(me, game, dt) { tick(this, game, dt); },
  on: {
    fingerDown(me, game, p) { if (!this.over && game.feed.mode !== "preview") { pedalDown(this, game, p, false); game.sound("click", 0.12); } },
    fingerUp(me, game, p) { if (game.feed.mode !== "preview") pedalUp(this, game, p); },
  },
});

// The feed's preview card drives itself: gas, easing off when the nose rears up, and levelling the jeep
// in the air (gas lifts the nose, brake drops it).
function demoPedals(st) {
  const c = st.car;
  const ang = ((c.angle + 180) % 360 + 360) % 360 - 180;
  let want = "gas";
  if (!c.grounded && !c.bodyTouch) want = ang > 10 ? "brake" : ang < -15 ? "gas" : "";
  else if (ang > 42) want = "brake";
  else if (ang > 28) want = "";
  st.fingers = want ? { demo: want } : {};
}

/** Recolours the sky, hills and clouds for the stage. */
function tintSky(game, S) {
  const k = S.sky;
  const set = (n, c) => { const a = game.find(n); if (a) a.setColor(c); };
  set("Sky top", k.top); set("Sky band", k.bottom); set("Sky haze", k.bottom);
  if (k.sun) set("Sun", k.sun);
  for (let i = 1; i <= 10; i++) set("Far hill " + i, k.far);
  for (let i = 1; i <= 14; i++) set("Near hill " + i, k.near);
  if (S.g < 5) { const c = game.find("Clouds"); if (c) c.hide(); }
}

// ---- the endless road: 40 m chunks made ahead of the jeep and dropped behind it ----
function makeChunk(st, game, k) {
  const S = st.S, x0 = k * CH, x1 = x0 + CH;
  const pts = [];
  if (k === 0) pts.push([-14, 40]);
  for (let x = k === 0 ? -14 : x0; x <= x1 + 1e-6; x += 2) pts.push([x, Math.round(hillY(S, x) * 1000) / 1000]);
  const body = st.world.addGround(pts);
  const art = [];
  drawLine(game, pts, st.look, art, k * 31);
  if (k === 0) { const w = game.spawn("Earth", [-16, -2.5, -0.2]); if (w) { w.setScale(4, 85, 1); w.setColor(S.earth); art.push(w); } }
  // Distance posts every 100 m and the flag at the best run.
  for (let m = Math.ceil(Math.max(1, x0) / 100) * 100; m < x1; m += 100) { const a = game.spawn("Distance post", [m + st.startX, hillY(S, m + st.startX), -0.15]); if (a) art.push(a); }
  const bx = st.best + st.startX;
  if (st.best > 0 && bx >= x0 && bx < x1) { const a = game.spawn("Best flag", [bx, hillY(S, bx), -0.12]); if (a) art.push(a); }
  // Fuel cans and coin rows.
  const items = [];
  for (const c of st.cans) if (c >= x0 && c < x1) items.push({ kind: "fuel", key: "f" + c, x: c, y: hillY(S, c) + 1.1 });
  const near = (x) => st.cans.some((c) => Math.abs(c - x) < 9);
  const rows = k === 0 ? [] : [hash1(k * 7 + st.stageNo * 101) < 0.85 ? x0 + 6 + 10 * hash1(k * 3) : null, hash1(k * 11 + 5) < 0.45 ? x0 + 24 + 8 * hash1(k * 5) : null];
  rows.forEach((rx, j) => {
    if (rx === null || near(rx)) return;
    const value = rx < 300 ? 2 : rx < 800 ? 5 : 10;
    for (let i = 0; i < 5; i++) { const x = rx + i * 1.3; items.push({ kind: "coin", key: "c" + k + "_" + j + "_" + i, x, y: hillY(S, x) + 1.0, value }); }
  });
  for (const it of items) {
    if (st.taken[it.key]) continue;
    it.art = game.spawn(it.kind === "fuel" ? "Fuel can" : it.value >= 10 ? "Big coin" : "Coin", [it.x, it.y, 0.3]);
  }
  st.chunks[k] = { body, art, items: items.filter((it) => !st.taken[it.key]) };
}
function dropChunk(st, k) {
  const c = st.chunks[k];
  st.world.remove(c.body);
  for (const a of c.art) if (a) a.destroy();
  for (const it of c.items) if (it.art) it.art.destroy();
  delete st.chunks[k];
}
function keepChunks(st, game, x) {
  const lo = Math.floor((x - 30) / CH), hi = Math.floor((x + 50) / CH);
  for (let k = Math.max(0, lo); k <= hi; k++) if (!st.chunks[k]) makeChunk(st, game, k);
  for (const key in st.chunks) { const k = Number(key); if (k < lo - 1 || k > hi + 1) dropChunk(st, k); }
}

function pickUps(st, game) {
  const c = st.car;
  for (const key in st.chunks) for (const it of st.chunks[key].items) {
    if (st.taken[it.key]) continue;
    const dx = it.x - c.x, dy = it.y - c.y;
    if (dx * dx + dy * dy > 1.7 * 1.7) continue;
    st.taken[it.key] = true;
    if (it.art) { it.art.destroy(); it.art = null; }
    if (it.kind === "fuel") {
      st.fuel = st.tank; st.lowWarned = false;
      game.sound("combo", 0.8); game.vibrate(25);
      game.burst([it.x, it.y, 1], { color: "#FF5A3C", color2: "#FFE066", count: 26, speed: 4, shape: "star" });
      game.popText("FUEL!", [it.x, it.y + 1.4, 1], { color: "#FFE066", size: 1.0 });
    } else {
      st.coins += it.value;
      game.sound("coin", 0.5);
      game.burst([it.x, it.y, 1], { color: "#FFD23C", color2: "#FFFFFF", count: 6, speed: 2 });
      if (it.value >= 10) game.popText("+" + it.value, [it.x, it.y + 1, 1], { color: "#FFE066", size: 0.7 });
    }
  }
}

function endRun(st, game, why, crashed) {
  if (st.over) return;
  st.over = true;
  const c = st.car, S = st.S;
  const d = readGarage(game);
  const old = d.best[st.stageNo] || 0, dist = st.dist;
  const better = dist > old;
  if (better) d.best[st.stageNo] = dist;
  const opened = STAGE_DATA.findIndex((s, i) => i > 0 && i === st.stageNo + 1 && old < s.unlock && dist >= s.unlock);
  game.set("garage", JSON.stringify(d));
  game.set("coins", Number(game.get("coins") || 0) + st.coins);
  saveNow(game);
  const medal = dist >= S.medals[2] ? 3 : dist >= S.medals[1] ? 2 : dist >= S.medals[0] ? 1 : 0;
  game.set("won", medal > 0); game.set("newBest", better && dist > 0);
  game.set("resultTitle", why);
  game.set("resultStars", S.name + " · " + medalLine(medal));
  game.set("resultLine1", dist + " m · +" + st.coins + " coins");
  const next = S.medals.find((m) => m > dist);
  game.set("resultLine2", "Best " + Math.max(dist, old) + " m" + (next ? " · next medal at " + next + " m" : "") + (opened > 0 ? " · " + STAGE_DATA[opened].name + " is open!" : ""));
  if (crashed) {
    game.shake(0.5, 0.45); game.flash("#FF3B30", 0.18); game.vibrate(120);
    game.sound("smash", 0.9); game.wait(0.15, () => game.sound("fail", 0.7));
    game.burst([c.x, c.y + 0.8, 1], { color: "#FFB020", color2: "#FFFFFF", count: 36, speed: 6, shape: "star" });
  } else {
    game.sound("over", 0.8);
    game.burst([c.x - 1.4, c.y, 1], { color: "#5A5A5A", color2: "#9A9A9A", count: 18, speed: 1.5 });
  }
  game.popText(why, [c.x, c.y + 2.6, 1], { color: crashed ? "#FF5A4F" : "#FFE066", size: 1.1, life: 1.2 });
  if (better && dist > 0) game.wait(0.5, () => { game.sound("cheer", 0.7); game.popText("NEW BEST!", [c.x, c.y + 4, 1], { color: "#FFD23C", size: 1.2 }); });
  game.wait(1.6, () => game.showScreen("Results"));
}

/** One frame: pedals, physics, fuel, pick-ups, bonuses, the end of the run, drawing. */
function tick(st, game, dt) {
  const c = st.car, S = st.S;
  if (game.feed.mode === "preview" && !st.over) demoPedals(st);
  const h = held(st, game);
  const thr = st.over ? 0 : (h.gas && !h.brake ? 1 : h.brake && !h.gas ? -1 : 0);
  const air = !c.grounded && !c.bodyTouch;
  // No fuel: no engine (the brake and the air tilt still work).
  c.control(st.over || (st.fuel <= 0 && thr > 0) ? 0 : thr, st.over ? 0 : -thr);
  st.world.step(dt);
  st.t += dt;
  if (!st.over) {
    st.fuel = Math.max(0, st.fuel - dt * (thr > 0 ? 1 : 0.6));
    for (const e of st.world.events) {
      if (e.type !== "land") continue;
      if (e.air > 0.45) { game.burst([c.x, c.y - 0.9, 1], { color: mixDust(S), color2: "#FFFFFF", count: 12, speed: 2.4 }); game.sound("hit", 0.3); game.shake(0.06, 0.12); }
      if (e.flips > 0) {
        const b = 25 * e.flips;
        st.coins += b;
        game.popText((e.flips > 1 ? e.flips + "× " : "") + "FLIP +" + b, [c.x, c.y + 2.2, 1], { color: "#7CFF6B", size: 1.0 });
        game.sound("combo", 0.7); game.flash("#FFFFFF", 0.1); game.vibrate(30);
      } else if (e.air >= 1.2) {
        const b = 2 * Math.floor(e.air);
        st.coins += b;
        game.popText("AIR TIME +" + b, [c.x, c.y + 2.2, 1], { color: "#9BE7FF", size: 0.8 });
        game.sound("coin", 0.5);
      }
    }
    pickUps(st, game);
    st.dist = Math.max(st.dist, Math.floor(c.x - st.startX));
    if (st.dist >= st.mark) { game.popText(st.mark + " m", [c.x + 2, c.y + 2.5, 1], { color: "#FFFFFF", size: 0.9 }); game.sound("select", 0.4); st.mark += 100; }
    if (!st.bestShown && st.dist > st.best) { st.bestShown = true; game.popText("NEW BEST!", [c.x + 2, c.y + 3.2, 1], { color: "#FFD23C", size: 1.0 }); game.sound("cheer", 0.6); }
    // Low fuel: a warning and a beep every second.
    if (st.fuel < st.tank * 0.25 && st.fuel > 0) {
      if (!st.lowWarned) { st.lowWarned = true; game.popText("LOW FUEL", [c.x, c.y + 2.6, 1], { color: "#FF5A3C", size: 0.9 }); }
      st.beep -= dt; if (st.beep <= 0) { st.beep = 1; game.sound("click", 0.35); }
    }
    // The driver's head on the ground (or the jeep on its back): over.
    if (c.headHit) endRun(st, game, "Driver down!", true);
    else if (c.upsideDown && c.bodyTouch) { st.roofT += dt; if (st.roofT > 0.5) endRun(st, game, "Driver down!", true); }
    else st.roofT = 0;
    // Dry tank: over once the jeep stops (or after rolling on for a while).
    if (!st.over && st.fuel <= 0) {
      st.dryT += dt;
      if (Math.abs(c.speed) < 0.5 && c.grounded) st.stallT += dt; else st.stallT = 0;
      if (st.stallT > 1.2 || st.dryT > 12) endRun(st, game, "Out of fuel!", false);
    }
    st.puff -= dt;
    if (thr > 0 && st.fuel > 0 && st.puff <= 0 && c.grounded) { st.puff = 0.2; const p = c.toWorld(-1.55, 0.05); game.burst([p[0], p[1], 0.4], { color: "#BFBFBF", color2: "#F4F4F4", count: 3, speed: 0.8, life: 0.5, size: 0.35 }); }
    game.set("distText", st.dist + " m");
    if (game.feed.mode) game.set("distance", st.dist);
    game.set("runCoins", st.coins);
    game.set("fuelPct", Math.round(st.fuel / st.tank * 100));
  }
  keepChunks(st, game, c.x);
  // ---- drawing ----
  if (st.carA) { st.carA.setPosition(c.x, c.y, 0.5); st.carA.setRotation(0, 0, c.angle); }
  c.wheels.forEach((w, i) => { const a = st.wheelA[i]; if (a) { a.setPosition(w.x, w.y, 0.62 + i * 0.01); a.setRotation(0, 0, w.angle); } });
  const spin = Math.abs(Math.cos(st.t * 4));
  for (const key in st.chunks) for (const it of st.chunks[key].items) if (it.art && it.kind === "coin") it.art.setScale(0.25 + 0.75 * spin, 1, 1);
  followCam(st, game, c.x, c.y, c.vx, c.vy, dt || 1, st.V);
  drawSky(st, game, st.V);
  drawPedals(st, game, st.V, h, ["Brake pedal", "Gas pedal"]);
}
function mixDust(S) { return S.turf; }
`;

// ---------- the garage script ----------

export const GARAGE_SOURCE = `// Garage: shows the coins, the four upgrades (level pips and the price) and the stages; tap an
// upgrade to buy its next level, tap an open stage to drive there next.
${GARAGE_JS}
${SAVE_JS}
behaviour("Garage", {
  start(me, game) { this.busy = false; render(game); },
  on: {
    tapAnywhere(me, game, tapped) {
      if (!tapped) return;
      const u = /^Upgrade (\\d)/.exec(tapped.name), s = /^Stage (\\d)/.exec(tapped.name);
      if (u) buy(game, Number(u[1]) - 1);
      else if (s) pick(game, Number(s[1]) - 1);
    },
  },
});

function render(game) {
  const d = readGarage(game), coins = Number(game.get("coins") || 0);
  game.set("coinsText", coins);
  UPGRADES.forEach((u, i) => {
    const lv = d.up[u.key], max = lv >= COSTS.length, cost = COSTS[lv];
    for (let k = 0; k < COSTS.length; k++) { const p = game.find("Upgrade " + (i + 1) + " pip " + (k + 1)); if (p) p.setColor(k < lv ? "#FFD23C" : "#2A3550"); }
    const t = game.find("Upgrade " + (i + 1) + " price"); if (t) t.setText(max ? "MAX" : "● " + cost);
    const card = game.find("Upgrade " + (i + 1)); if (card) card.setColor(max ? "#2E8B57" : coins >= cost ? "#2B6CB0" : "#34435E");
  });
  STAGES.forEach((s, i) => {
    const open = stageOpen(d, i);
    const tile = game.find("Stage " + (i + 1)); if (tile) tile.setColor(open ? s.color : "#3A4660");
    const b = game.find("Stage " + (i + 1) + " best"); if (b) b.setText(open ? (d.best[i] > 0 ? "Best " + d.best[i] + " m" : "Drive!") : STAGES[i - 1].name + " " + s.unlock + " m");
    const lock = game.find("Stage " + (i + 1) + " lock"); if (lock) { if (open) lock.hide(); else lock.show(); }
    const ring = game.find("Stage " + (i + 1) + " ring"); if (ring) { if (d.stage === i) ring.show(); else ring.hide(); }
  });
  game.set("stageName", STAGES[d.stage].name);
}

function buy(game, i) {
  const d = readGarage(game), u = UPGRADES[i];
  if (!u) return;
  const lv = d.up[u.key], card = game.find("Upgrade " + (i + 1));
  const at = card ? card.position : [0, 0, 0];
  if (lv >= COSTS.length) { game.sound("click", 0.4); game.popText("Maxed out", at, { color: "#FFFFFF", size: 0.5 }); return; }
  const coins = Number(game.get("coins") || 0), cost = COSTS[lv];
  if (coins < cost) {
    game.sound("fail", 0.45); game.vibrate(20);
    if (card) card.flash("#FF5A4F", 0.15);
    game.popText("Need " + (cost - coins) + " more", at, { color: "#FF9A8F", size: 0.5 });
    return;
  }
  d.up[u.key] = lv + 1;
  game.set("coins", coins - cost);
  game.set("garage", JSON.stringify(d));
  saveNow(game);
  game.sound("combo", 0.8); game.vibrate(25);
  if (card) { card.flash("#FFFFFF", 0.15); const s = card.scale; game.tween(card, { scale: [s[0] * 1.08, s[1] * 1.08, 1] }, 0.1, { then: () => game.tween(card, { scale: s }, 0.25, { ease: "back" }) }); }
  game.burst(at, { color: "#FFD23C", color2: "#FFFFFF", count: 24, speed: 3, shape: "star" });
  game.popText(u.name + " " + (lv + 1), at, { color: "#FFE066", size: 0.6 });
  render(game);
}

function pick(game, i) {
  const d = readGarage(game), tile = game.find("Stage " + (i + 1));
  const at = tile ? tile.position : [0, 0, 0];
  if (!stageOpen(d, i)) {
    game.sound("fail", 0.4); game.vibrate(20);
    game.popText("Reach " + STAGES[i].unlock + " m in " + STAGES[i - 1].name, at, { color: "#FFFFFF", size: 0.45 });
    return;
  }
  d.stage = i;
  game.set("garage", JSON.stringify(d));
  saveNow(game);
  game.sound("select", 0.6);
  if (tile) tile.flash("#FFFFFF", 0.12);
  render(game);
}
`;

// ---------- art ----------

const POST: PostSettings = { enabled: true, bloom: 0.15, bloomThreshold: 0.85, vignette: 0.2, saturation: 1.1, contrast: 1.04, brightness: 1.0, fringing: 0, sharpen: 0.1 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D9ECFF', panel: 'rgba(18,30,24,0.88)', gold: '#FFD23C' };
const JEEP_GREEN = '#3FAE49';

/** The jeep: a green body with a hood, a roll cage, the driver in a helmet, bumpers and a spare wheel. */
function jeepArt(prefix = 'Jeep'): SceneObject[] {
  const g = group(prefix, [4, 1.2, 0.5], 'Your jeep. The Hill Climber script puts it where the physics chassis is.');
  const dark = mix(JEEP_GREEN, '#000000', 0.35), cage = '#2A2D35';
  return [g,
    rect(`${prefix} body`, [0, 0, 0], 3.0, 0.62, JEEP_GREEN, { parent: g.id }),
    rect(`${prefix} hood`, [0.85, 0.36, -0.01], 1.3, 0.24, JEEP_GREEN, { parent: g.id }),
    rect(`${prefix} skirt`, [0, -0.26, 0.01], 2.8, 0.14, dark, { parent: g.id }),
    rect(`${prefix} stripe`, [0.1, 0.06, 0.01], 2.8, 0.1, '#FFFFFF', { parent: g.id }),
    rect(`${prefix} seat`, [-0.55, 0.45, -0.02], 0.5, 0.7, '#5B3A29', { parent: g.id }),
    rect(`${prefix} driver body`, [-0.3, 0.62, -0.015], 0.45, 0.55, '#2F6FD6', { parent: g.id }),
    disc(`${prefix} driver head`, [-0.3, 1.12, 0.0], 0.58, '#F2C9A0', g.id),
    rect(`${prefix} helmet`, [-0.33, 1.3, 0.01], 0.6, 0.24, '#E8423A', { parent: g.id }),
    rect(`${prefix} cage back`, [-1.0, 0.8, 0.02], 0.12, 1.0, cage, { parent: g.id }),
    rect(`${prefix} cage top`, [-0.35, 1.5, 0.02], 1.4, 0.12, cage, { parent: g.id }),
    rect(`${prefix} windscreen`, [0.42, 0.95, 0.02], 0.12, 1.15, cage, { parent: g.id, rot: -22 }),
    rect(`${prefix} bumper front`, [1.55, -0.1, 0.01], 0.22, 0.36, cage, { parent: g.id }),
    rect(`${prefix} bumper back`, [-1.55, -0.1, 0.01], 0.22, 0.36, cage, { parent: g.id }),
    rect(`${prefix} light`, [1.48, 0.18, 0.02], 0.12, 0.18, '#FFF4A0', { parent: g.id }),
    disc(`${prefix} spare`, [-1.62, 0.28, -0.03], 0.62, '#202228', g.id),
  ];
}

function jeepWheels(prefix = 'Wheel'): SceneObject[] {
  const c = { tyre: '#202228', rim: '#C9CED6', hub: JEEP_GREEN };
  return [...wheelArt(`${prefix} back`, 0.55, c, [3, 0.5, 0.62]), ...wheelArt(`${prefix} front`, 0.55, c, [5, 0.5, 0.63])];
}

function itemTemplates(): SceneObject[] {
  const T = template;
  const coin = T(group('Coin', [0, 0, 0]), 'a coin (2 or 5) floating over the road.');
  const big = T(group('Big coin', [0, 0, 0]), 'a big coin (10) far down the road.');
  const can = T(group('Fuel can', [0, 0, 0]), 'a fuel can: fills the tank.');
  const post = T(group('Distance post', [0, 0, 0]), 'a post every 100 m.');
  const flag = T(group('Best flag', [0, 0, 0]), 'the flag at your best distance on this stage.');
  return [
    coin, disc('Coin face', [0, 0, 0], 0.62, '#FFC21A', coin.id), disc('Coin shine', [0, 0, 0.02], 0.38, '#FFE58A', coin.id),
    big, disc('Big coin face', [0, 0, 0], 0.9, '#FF9F1A', big.id), disc('Big coin shine', [0, 0, 0.02], 0.55, '#FFE58A', big.id),
    can, rect('Fuel can body', [0, 0, 0], 0.8, 1.0, '#E8423A', { parent: can.id }), rect('Fuel can cap', [0.22, 0.6, 0], 0.22, 0.2, '#2A2D35', { parent: can.id }),
    rect('Fuel can handle', [-0.12, 0.58, 0], 0.4, 0.12, '#2A2D35', { parent: can.id }), words('Fuel can label', 'F', [0, -0.02, 0.02], 0.5, '#FFFFFF', can.id),
    post, rect('Distance post pole', [0, 0.9, 0], 0.14, 1.8, '#F4F1E6', { parent: post.id }), rect('Distance post sign', [0, 1.8, 0.01], 0.9, 0.5, '#2A2D35', { parent: post.id }),
    flag, rect('Best flag pole', [0, 1.6, 0], 0.12, 3.2, '#F4F1E6', { parent: flag.id }), rect('Best flag cloth', [0.5, 2.85, 0.01], 0.9, 0.6, '#FFD23C', { parent: flag.id }),
    words('Best flag label', 'BEST', [0.5, 2.85, 0.02], 0.26, '#14161B', flag.id),
  ];
}

export function hillClimberProject(): Project {
  const p = newProject('Hill Climber', '2d');
  p.example = 'hillclimber';
  p.settings.ui = { theme: 'arcade', primary: JEEP_GREEN, accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(18,30,24,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...endlessVariables(),
    newVariable('coins', 0, true), newVariable('garage', '{}', true),
    newVariable('stageName', 'Meadow'), newVariable('distText', '0 m'), newVariable('runCoins', 0), newVariable('fuelPct', 100),
    // The run's distance in metres, the score a game feed shows (set in a feed only).
    newVariable('distance', 0),
    newVariable('bestText', ''), newVariable('coinsText', 0),
  ];

  const script = newScript('Hill Climber', 'developer', HILL_SOURCE);
  script.steps = [
    'Lay the hills 40 m at a time ahead of the jeep (and drop them behind): three waves that get taller the further you go, with coins, fuel cans and distance posts.',
    'Hold the right of the screen for gas, the left for brake. In the air, gas lifts the nose and brake drops it.',
    'The tank empties as you drive: fuel cans fill it. Coins, air time and flips add to the run’s coins.',
    'The driver’s head on the ground, or a dry tank, ends the run: keep the best distance and add the coins for the garage.',
  ];
  script.settings = [{ key: 'stage', label: 'Stage (-1 = the one picked in the garage)', value: -1, min: -1, max: HILL_STAGES.length - 1, step: 1 }];
  const garageScript = newScript('Garage', 'developer', GARAGE_SOURCE);
  garageScript.steps = ['Show the coins, each upgrade’s level and price, and the stages (locked ones say how to open them).', 'Tap an upgrade to buy its next level; tap an open stage to pick it.'];
  p.scripts = [script, garageScript];

  // ---- screens ----
  const hud = newScreen('Drive HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '● {runCoins}', anchor: 'top', align: 'left', size: 'normal', color: '#FFD23C' }),
    el({ type: 'text', text: '{distText}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'FUEL', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'bar', bind: 'fuelPct', max: 100, anchor: 'top', align: 'left', color: '#FF5A3C' }),
    el({ type: 'text', text: '{bestText}', anchor: 'top', align: 'right', size: 'small', color: '#FFE9A8' }),
  ];
  const pause = endlessPause(COLORS, { scene: 'Garage', label: 'Garage' }, [el({ type: 'text', text: '{stageName} · {bestText}', anchor: 'center', color: '#D9ECFF' })]);
  const results = endlessResults(COLORS, { scene: 'Garage', label: 'Garage' }, 'Menu');
  const garageHud = newScreen('Garage HUD', 'hud');
  garageHud.elements = [
    el({ type: 'button', text: '◀ Menu', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Menu' })] }),
    el({ type: 'text', text: 'Garage', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '● {coinsText}', anchor: 'top', align: 'right', size: 'big', color: '#FFD23C' }),
    el({ type: 'text', text: 'Tap an upgrade to buy it · tap a stage to pick it', anchor: 'bottom', size: 'small', color: '#D9ECFF' }),
    el({ type: 'button', text: 'Drive ▶ {stageName}', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'HILL CLIMBER', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'How far can your jeep go?', anchor: 'top', color: '#FFE9A8' }),
    el({ type: 'text', text: 'Hold ▶ right for gas · ◀ left to brake · in the air they tilt the jeep. Grab fuel cans, don’t land on your head!', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Garage' })] }),
    el({ type: 'text', text: '● {coins} coins', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, garageHud, menuScreen];

  // ---- play ----
  const meadow = HILL_STAGES[0];
  const play = sideScene('Play', meadow.sky, POST, 13);
  play.about = 'The road. The Hill Climber script lays the hills ahead of the jeep and drives it.';
  const runner = newObject('group', 'Road', [0, 0, 0]);
  runner.about = 'Runs the drive: the Hill Climber script.';
  runner.behaviours = [newBehaviour('script', script.id, script.name, { stage: -1 })];
  play.objects.push(
    ...skyArt(meadow.sky), ...groundTemplates({ earth: meadow.earth, turf: meadow.turf, bush: '#2F9E44', rock: '#9AA0A8' }), ...itemTemplates(),
    ...jeepArt(), ...jeepWheels(),
    ...pedalArt([{ name: 'Brake pedal', label: '◀', color: '#E8423A' }, { name: 'Gas pedal', label: '▶', color: '#2BB24C' }]),
    runner,
  );
  play.hud = [hud.id];
  play.rules = [saveTickRule()];

  // ---- garage: stage tiles on top, four upgrade cards, the jeep on a stand ----
  const garage = flatScene('Garage', '#1E2A22', 8.2, { ...POST });
  garage.about = 'The garage: buy upgrades with coins and pick the stage. The Garage script runs it.';
  const gctrl = newObject('group', 'Garage keeper', [0, 0, 0]);
  gctrl.about = 'Runs the garage (the Garage script).';
  gctrl.behaviours = [newBehaviour('script', garageScript.id, garageScript.name, {})];
  const gObjs: SceneObject[] = [
    rect('Garage wall', [0, 0, -1], 12, 20, '#24342A'), rect('Garage floor', [0, -7.3, -0.9], 12, 3.6, '#3B4A40'),
    rect('Garage stripe', [0, -5.55, -0.85], 12, 0.12, '#FFD23C'),
  ];
  HILL_STAGES.forEach((s, i) => {
    const x = (i - 1) * 2.45;
    const tile = quad(`Stage ${i + 1}`, [x, 4.9, 0], 2.2, 2.3, s.color, { about: `${s.name}: tap to drive here next (opens at ${s.unlock} m on the stage before).` });
    gObjs.push(tile,
      quad(`Stage ${i + 1} ring`, [0, 0, -0.02], 2.42, 2.52, '#FFFFFF', { parent: tile.id }),
      quad(`Stage ${i + 1} sky`, [0, 0.45, 0.01], 1.9, 0.9, s.sky.top, { parent: tile.id, ignoreTaps: true }),
      quad(`Stage ${i + 1} hill`, [0, 0.05, 0.015], 1.9, 0.3, s.turf, { parent: tile.id, ignoreTaps: true }),
      words(`Stage ${i + 1} name`, s.name, [0, -0.38, 0.02], 0.4, '#FFFFFF', tile.id),
      words(`Stage ${i + 1} best`, '', [0, -0.8, 0.02], 0.24, '#FFFFFF', tile.id),
      quad(`Stage ${i + 1} lock`, [0.7, 0.55, 0.03], 0.5, 0.58, '#FFFFFF', { parent: tile.id, asset: lockArt.id }),
    );
  });
  UPGRADES.forEach((u, i) => {
    const x = (i % 2 ? 1 : -1) * 1.85, y = i < 2 ? 1.55 : -1.65;
    const card = quad(`Upgrade ${i + 1}`, [x, y, 0], 3.4, 2.9, '#34435E', { about: `${u.name}: ${u.about}. Tap to buy the next level.` });
    gObjs.push(card,
      quad(`Upgrade ${i + 1} edge`, [0, 0, -0.02], 3.52, 3.02, '#FFFFFF', { parent: card.id }),
      words(`Upgrade ${i + 1} name`, u.name, [0, 0.85, 0.02], 0.45, '#FFFFFF', card.id),
      words(`Upgrade ${i + 1} about`, u.about, [0, 0.35, 0.02], 0.22, '#D9ECFF', card.id),
      words(`Upgrade ${i + 1} price`, '● 40', [0, -0.85, 0.02], 0.42, '#FFE066', card.id),
    );
    for (let k = 0; k < UPGRADE_COSTS.length; k++) gObjs.push(quad(`Upgrade ${i + 1} pip ${k + 1}`, [-1.1 + k * 0.55, -0.22, 0.02], 0.42, 0.28, '#2A3550', { parent: card.id }));
  });
  const gJeep = jeepArt('Garage jeep');
  gJeep[0].position = [0, -4.4, 0.5];
  const gWheels = jeepWheels('Garage wheel');
  gWheels[0].position = [-1.1, -4.95, 0.62];
  gWheels[6].position = [1.15, -4.95, 0.63];
  for (const w of [gWheels[0], gWheels[6]]) w.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: -60, axis: 'z' })];
  gObjs.push(...gJeep, ...gWheels, gctrl);
  garage.objects.push(...gObjs);
  garage.hud = [garageHud.id];
  garage.rules = [saveTickRule(), rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- menu: the jeep cresting a hill ----
  const menu = sideScene('Menu', meadow.sky, POST, 11);
  menu.about = 'The title: the jeep cresting a grassy hill.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 3, 10];
  const hill: SceneObject[] = [];
  for (let i = 0; i < 16; i++) {
    const x = -15 + i * 2, y = Math.cos((x / 15) * Math.PI) * 1.2 - 0.4;
    const rot = (Math.atan(-1.2 * (Math.PI / 15) * Math.sin((x / 15) * Math.PI)) * 180) / Math.PI;
    hill.push(rect(`Menu earth ${i + 1}`, [x, y - 8.1, -0.2], 2.05, 16, meadow.earth), rect(`Menu turf ${i + 1}`, [x, y, -0.1], 2.15, 0.45, meadow.turf, { rot }));
  }
  const car = jeepArt('Title jeep');
  car[0].position = [0, 2.1, 0.5];
  car[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.06, speed: 3 })];
  const wheels = jeepWheels('Title wheel');
  wheels[0].position = [-1.1, 1.55, 0.62];
  wheels[6].position = [1.15, 1.55, 0.63];
  for (const w of [wheels[0], wheels[6]]) w.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: -220, axis: 'z' })];
  const can = itemTemplates().filter((o) => o.name.startsWith('Fuel can')).map((o) => ({ ...o, name: o.name.replace('Fuel can', 'Title can') }));
  can[0].visible = true; can[0].position = [4.2, 1.9, 0.3];
  can[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.2, speed: 2 })];
  menu.objects.push(...skyArt(meadow.sky), ...hill, ...car, ...wheels, ...can);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Exhaust', 'menu', [when('every', { seconds: 0.5 })], [act('burst', { at: 'Title jeep', color: '#D9D9D9', color2: '#FFFFFF', count: 4, speed: 0.8, lift: 0 })])];

  p.scenes = [menu, garage, play];
  p.start = menu.id;
  return p;
}
