/**
 * Stunt Bike: side-view motocross against the clock. Four buttons along the bottom: lean back, lean
 * forward, brake and gas (arrow keys too). Race over kickers, gaps, loops, crumbling bridges and
 * whoops; hit an explosive barrel or land on your head and you start again from the last checkpoint
 * (the clock keeps running). Every flip you land knocks a second off your time. Ten timed tracks,
 * stars for the time.
 *
 * Built the way a studio user would: the bike, rider and the four buttons are scene objects; the
 * ground, loops, barrels and flags are hidden templates the "Stunt Bike" developer script spawns from
 * the track data; the physics is the engine's side-view vehicle world (game.world2d) with a light,
 * rear-wheel-drive bike that leans on the ground and in the air; the level select is the shared Level
 * picker; HUD, pause and results are screens; a rule saves.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { SIDE_JS, courseTemplates, disc, group, mix, pedalArt, rect, sideScene, skyArt, template, wheelArt, type GroundLook, type SkyLook } from './side2d';
import type { Piece } from './driveover';

// ---------- the tracks ----------

export interface StuntLevel { name: string; pieces: Piece[]; gold: number; silver: number }

const B = (dx: number): Piece => ['item', 'barrel', dx, 0];

export const STUNT_LEVELS: StuntLevel[] = [
  { name: 'Warm Up', gold: 13, silver: 17, pieces: [['flat', 14], ['slope', 14, 2], ['flat', 10], ['slope', 14, -2], ['flat', 10], ['ramp', 6, 1.4], ['flat', 22], ['cp'], ['hills', 30, 1, 10], ['flat', 10], ['ramp', 8, 2], ['gap', 6, -1], ['flat', 22], ['finish']] },
  { name: 'Barrel Hop', gold: 11, silver: 15, pieces: [['flat', 22], ['ramp', 7, 1.6], B(9), ['flat', 26], ['cp'], ['flat', 16], ['ramp', 7, 1.8], B(9), B(11), ['flat', 28], ['ramp', 8, 2.2], ['gap', 8, -1.5], ['flat', 20], ['finish']] },
  { name: 'First Loop', gold: 14, silver: 18, pieces: [['flat', 40], ['loop', 4.5], ['flat', 16], ['cp'], ['flat', 16], ['ramp', 7, 1.6], B(9), ['flat', 24], ['loop', 4.5], ['flat', 18], ['finish']] },
  { name: 'Whoops', gold: 20, silver: 27, pieces: [['flat', 14], ['hills', 36, 1.2, 6], ['flat', 10], ['cp'], ['flat', 16], ['ramp', 8, 2.2], ['gap', 9, -0.5], ['flat', 10], ['hills', 30, 1.5, 7.5], ['flat', 16], ['finish']] },
  { name: 'Crumble', gold: 9, silver: 12, pieces: [['flat', 22], ['bridge', 14, 7, 0.35], ['flat', 12], ['cp'], ['flat', 16], ['ramp', 7, 1.6], B(9), ['flat', 20], ['bridge', 16, 8, 0.3], ['flat', 20], ['finish']] },
  { name: 'Canyon Jump', gold: 11, silver: 15, pieces: [['flat', 30], ['ramp', 10, 3], ['gap', 14, -2], ['flat', 16], ['cp'], ['flat', 12], ['slope', 16, 4], ['flat', 6], ['ramp', 8, 2], ['gap', 12, -6], ['flat', 24], ['finish']] },
  { name: 'Double Loop', gold: 17, silver: 23, pieces: [['flat', 40], ['loop', 4.5], ['flat', 4], ['loop', 5], ['flat', 16], ['cp'], ['flat', 16], ['ramp', 8, 2], B(10), B(12), ['flat', 30], ['loop', 5], ['flat', 16], ['finish']] },
  { name: 'Step Up', gold: 15, silver: 20, pieces: [['flat', 16], ['step', 0.2], ['flat', 3], ['step', 0.2], ['flat', 3], ['step', 0.2], ['flat', 10], ['cp'], ['flat', 12], ['slope', 14, 3], ['flat', 4], ['ramp', 8, 2.4], ['gap', 10, -4], ['flat', 14], ['ramp', 6, 1.5], B(9), ['flat', 18], ['hills', 24, 1.1, 8], ['flat', 16], ['finish']] },
  { name: 'Barrel Alley', gold: 15, silver: 20, pieces: [['flat', 18], ['ramp', 7, 1.6], B(9), ['flat', 20], ['ramp', 7, 1.8], B(9), B(11), ['flat', 20], ['cp'], ['flat', 16], ['ramp', 8, 2], B(10), B(12), B(14), ['flat', 26], ['loop', 4.5], ['flat', 10], ['ramp', 7, 1.8], ['gap', 8, -1], ['flat', 18], ['finish']] },
  { name: 'Grand Prix', gold: 23, silver: 32, pieces: [['flat', 30], ['loop', 4.5], ['flat', 10], ['ramp', 8, 2.2], ['gap', 10, -1], ['flat', 10], ['cp'], ['flat', 12], ['bridge', 14, 7, 0.35], ['flat', 14], ['hills', 30, 1.3, 7.5], ['flat', 10], ['cp'], ['flat', 16], ['ramp', 8, 2], B(10), B(12), ['flat', 30], ['loop', 5], ['flat', 10], ['ramp', 10, 3], ['gap', 14, -2], ['flat', 22], ['finish']] },
];

/** The bike: a light chassis with the rider's head on top, rear-wheel drive, leans on the ground too. */
export const BIKE = {
  mass: 150, size: [1.9, 1.3],
  circles: [[-0.6, 0.05, 0.25], [0.6, 0.1, 0.25], [-0.15, 0.7, 0.28], [0.1, 1.3, 0.27, 'head']],
  wheels: [
    { x: -0.75, y: -0.4, radius: 0.42, hz: 3.4, damping: 0.55, up: 0.26, down: 0.2, friction: 1.25 },
    { x: 0.78, y: -0.4, radius: 0.42, hz: 3.4, damping: 0.55, up: 0.26, down: 0.2, friction: 1.25, drive: false },
  ],
  motor: { speed: 21, torque: 520, brake: 800, reverse: 4 },
  tilt: { air: 650, ground: 260, max: 300 },
};
export const STUNT_G = 14;
export const STUNT_VIEW = 13;

const LOOK = { bottom: -60, turf: 0.38, deco: 0.12, rocksOnly: true };

// ---------- the script ----------

export const STUNT_SOURCE = `// Stunt Bike: builds the track, rides the bike in the side-view vehicle world (game.world2d), runs the
// clock, barrels, checkpoints, flip bonuses and crashes (back to the last checkpoint), and keeps the
// camera, sky, buttons and bike sprites where the physics says.
const LEVELS = __LEVELS__;
const BIKE = ${JSON.stringify(BIKE)};
const G = ${STUNT_G}, VIEW = ${STUNT_VIEW};
const LOOK = ${JSON.stringify(LOOK)};
${SIDE_JS}
${PROGRESS_JS}
function fmt(t) { return Math.max(0, t).toFixed(1) + " s"; }

behaviour("Stunt Bike", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const n = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    st.levelNo = n; st.L = LEVELS[n - 1];
    st.world = game.world2d({ gravity: G });
    st.C = buildCourse(st.L.pieces, 0, 0);
    makeCourse(st.world, st.C);
    drawCourse(game, st.C, LOOK);
    st.barrels = st.C.items.filter((it) => it.kind === "barrel").map((it) => {
      const y = groundY(st.C, it.x);
      return { x: it.x, y: y + 0.5, gone: false, art: game.spawn("Barrel", [it.x, y, 0.2]) };
    });
    st.spawn = { x: st.C.start[0], y: st.C.start[1] };
    st.cpNo = 0;
    st.bike = st.world.addVehicle(Object.assign({}, BIKE, { x: st.spawn.x, y: st.spawn.y + 1.05 }));
    st.bikeA = game.find("Bike"); st.wheelA = [game.find("Wheel back"), game.find("Wheel front")];
    st.V = view(game, VIEW); game.fitWidth(VIEW);
    st.t = 0; st.clock = 0; st.bonus = 0; st.flips = 0; st.crashes = 0; st.over = false; st.down = 0; st.fingers = {}; st.roofT = 0; st.puff = 0;
    st.limit = Math.max(60, st.L.silver * 3);
    game.set("level", n); game.set("levelName", n + ". " + st.L.name); game.set("clock", "0.0 s"); game.set("progressPct", 0);
    game.set("won", false); game.set("canNext", false); game.set("goldTime", fmt(st.L.gold)); game.set("flipText", "");
    game.popText("GO!", [st.bike.x + 4, st.bike.y + 3, 1], { color: "#FFD23C", size: 1.4, life: 0.9 });
    game.sound("whistle", 0.5);
    tick(st, game, 0);
  },
  update(me, game, dt) { tick(this, game, dt); },
  on: {
    fingerDown(me, game, p) { if (!this.over && game.feed.mode !== "preview") { pedalDown(this, game, p, true); game.sound("click", 0.12); } },
    fingerUp(me, game, p) { if (game.feed.mode !== "preview") pedalUp(this, game, p); },
  },
});

// The feed's preview card rides itself: full gas; in the air it leans the bike towards level, on the
// ground it leans forward when the bike wheelies too far.
function demoButtons(st) {
  const b = st.bike;
  const ang = ((b.angle + 180) % 360 + 360) % 360 - 180;
  const f = { d0: "gas" };
  if (!b.grounded && !b.bodyTouch) { if (ang > 8) f.d1 = "fwd"; else if (ang < -12) f.d1 = "back"; }
  else if (ang > 22) f.d1 = "fwd";
  st.fingers = f;
}

/** A crash (barrel, head, roof or pit): bang, then back to the last checkpoint while the clock runs on. */
function crash(st, game, why) {
  if (st.down > 0 || st.over) return;
  const b = st.bike;
  st.down = 1.0; st.crashes++;
  game.shake(0.45, 0.4); game.flash("#FF3B30", 0.15); game.vibrate(100);
  game.sound("smash", 0.8);
  game.burst([b.x, b.y + 0.4, 1], { color: "#FFB020", color2: "#FFFFFF", count: 30, speed: 5, shape: "star" });
  game.popText(why, [b.x, b.y + 2.4, 1], { color: "#FF5A4F", size: 1.0 });
  b.control(0, 0);
}
function respawn(st, game) {
  const b = st.bike;
  b.reset(st.spawn.x, st.spawn.y + 1.05, 0);
  st.roofT = 0;
  // Barrels past the checkpoint come back.
  for (const r of st.barrels) if (r.gone && r.x > st.spawn.x) { r.gone = false; if (r.art) r.art.show(); }
  game.sound("pop", 0.6);
  game.burst([b.x, b.y, 1], { color: "#FFFFFF", color2: "#7CE0FF", count: 16, speed: 2.5 });
}
function explode(st, game, r) {
  r.gone = true;
  if (r.art) r.art.hide();
  game.burst([r.x, r.y, 1], { color: "#FF6A00", color2: "#FFE066", count: 50, speed: 8, shape: "star" });
  game.burst([r.x, r.y, 1], { color: "#3A3A3A", color2: "#7A7A7A", count: 24, speed: 3 });
  game.sound("hit", 0.9); game.shake(0.6, 0.5);
  crash(st, game, "BOOM!");
}

function finish(st, game) {
  if (st.over) return;
  st.over = true;
  // The whole track ridden (a game feed adds the tracks up).
  if (game.feed.mode) game.set("progressPct", 100);
  const L = st.L, t = Math.max(0, st.clock - st.bonus);
  const stars = t <= L.gold ? 3 : t <= L.silver ? 2 : 1;
  const best = recordLevel(game, st.levelNo, stars, Math.round(t * 10) / 10, fmt(t), true);
  game.set("won", true); game.set("canNext", st.levelNo < LEVELS.length);
  game.set("resultTitle", ["", "Finished!", "Great ride!", "Perfect ride!"][stars]);
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", fmt(t) + (best ? "  · new best!" : ""));
  game.set("resultLine2", (st.flips ? st.flips + " flip" + (st.flips > 1 ? "s" : "") + " −" + st.flips + " s · " : "") + "★★★ under " + fmt(L.gold) + " · ★★ under " + fmt(L.silver));
  game.sound("cheer", 0.9); game.wait(0.2, () => game.sound("clear", 0.8));
  game.flash("#FFFFFF", 0.2); game.vibrate(40);
  for (let i = 0; i < 6; i++) game.wait(i * 0.14, () => game.burst([st.C.finish + game.random(-2, 2), st.bike.y + 4 + game.random(0, 3), 1], { color: game.pick(["#FF4D4D", "#FFD23C", "#3DB8FF", "#7CFF6B"]), color2: "#FFFFFF", count: 30, speed: 6, shape: "star" }));
  game.popText(stars === 3 ? "PERFECT!" : "FINISH!", [st.bike.x, st.bike.y + 3, 1], { color: "#FFD23C", size: 1.5, life: 1.4 });
  game.wait(1.6, () => game.showScreen("Results"));
}

function timeUp(st, game) {
  if (st.over) return;
  st.over = true;
  game.set("won", false); game.set("canNext", false);
  game.set("resultTitle", "Time's up!"); game.set("resultStars", "");
  game.set("resultLine1", Math.round(Math.max(0, Math.min(1, st.bike.x / st.C.finish)) * 100) + "% of the track");
  game.set("resultLine2", "Hold gas, lean to land on both wheels");
  game.sound("fail", 0.8); game.shake(0.3, 0.3);
  game.wait(1.0, () => game.showScreen("Results"));
}

/** One frame: buttons, physics, barrels, checkpoints, flips, crashes, finish, drawing. */
function tick(st, game, dt) {
  const b = st.bike;
  if (game.feed.mode === "preview" && !st.over) demoButtons(st);
  const h = held(st, game);
  const live = !st.over && st.down <= 0;
  const thr = live ? (h.gas && !h.brake ? 1 : h.brake && !h.gas ? -1 : 0) : 0;
  const lean = live ? (h.fwd && !h.back ? 1 : h.back && !h.fwd ? -1 : 0) : 0;
  b.control(thr, lean);
  moveParts(st.C, st.t, dt);
  st.world.step(dt);
  st.t += dt;
  if (!st.over) st.clock += dt;
  if (st.down > 0) { st.down -= dt; if (st.down <= 0) respawn(st, game); }
  for (const e of st.world.events) {
    if (e.type === "break") { game.sound("hit", 0.6); game.burst([e.body.x, e.body.y, 1], { color: "#A86B3C", color2: "#6B4426", count: 12, speed: 2.5, shape: "square" }); }
    else if (e.type === "land" && st.down <= 0 && !b.headHit && !st.over) {
      if (e.flips > 0) {
        st.flips += e.flips; st.bonus += e.flips;
        game.popText((e.flips > 1 ? e.flips + "× " : "") + "FLIP! −" + e.flips + " s", [b.x, b.y + 2.4, 1], { color: "#7CFF6B", size: 1.1 });
        game.sound("combo", 0.8); game.flash("#FFFFFF", 0.1); game.vibrate(30);
        game.burst([b.x, b.y + 1, 1], { color: "#7CFF6B", color2: "#FFFFFF", count: 24, speed: 4, shape: "star" });
        game.set("flipText", "−" + st.bonus + " s");
      } else if (e.air > 0.45) { game.burst([b.x, b.y - 0.8, 1], { color: "#F2A33A", color2: "#FFFFFF", count: 10, speed: 2.2 }); game.sound("hit", 0.3); }
    }
  }
  if (live) {
    // Head or back on the ground, a pit, a barrel: crash.
    if (b.headHit) crash(st, game, "Ouch!");
    else if (b.upsideDown && b.bodyTouch) { st.roofT += dt; if (st.roofT > 0.25) crash(st, game, "Ouch!"); }
    else st.roofT = 0;
    if (st.down <= 0 && b.y < st.C.killY) crash(st, game, "Fell!");
    if (st.down <= 0) for (const r of st.barrels) {
      if (r.gone) continue;
      const pts = [[b.x, b.y], b.toWorld(0.1, 1.0)].concat(b.wheels.map((w) => [w.x, w.y]));
      if (pts.some((p) => Math.abs(p[0] - r.x) < 0.7 && Math.abs(p[1] - r.y) < 0.8)) { explode(st, game, r); break; }
    }
    // Checkpoints.
    while (st.cpNo < st.C.cps.length && b.x >= st.C.cps[st.cpNo].x && b.grounded) {
      const cp = st.C.cps[st.cpNo++];
      st.spawn = { x: cp.x, y: cp.y };
      game.sound("point", 0.7); game.popText("CHECKPOINT", [cp.x, cp.y + 3.6, 1], { color: "#2BD46F", size: 0.9 });
      if (cp.art) game.tween(cp.art, { scale: [1.25, 1.25, 1] }, 0.15, { then: () => game.tween(cp.art, { scale: [1, 1, 1] }, 0.3, { ease: "back" }) });
    }
    if (st.down <= 0 && b.x >= st.C.finish && b.grounded) finish(st, game);
    if (!st.over && st.clock > st.limit) timeUp(st, game);
    st.puff -= dt;
    if (thr > 0 && st.puff <= 0 && b.grounded) { st.puff = 0.15; const p = b.toWorld(-1.0, -0.05); game.burst([p[0], p[1], 0.4], { color: "#BFBFBF", color2: "#F4F4F4", count: 2, speed: 0.8, life: 0.4, size: 0.3 }); }
  }
  if (!st.over) {
    game.set("clock", fmt(st.clock - st.bonus));
    game.set("progressPct", Math.round(Math.max(0, Math.min(1, b.x / st.C.finish)) * 100));
  }
  // ---- drawing ----
  drawParts(st.C);
  if (st.bikeA) { st.bikeA.setPosition(b.x, b.y, 0.5); st.bikeA.setRotation(0, 0, b.angle); }
  b.wheels.forEach((w, i) => { const a = st.wheelA[i]; if (a) { a.setPosition(w.x, w.y, 0.62 + i * 0.01); a.setRotation(0, 0, w.angle); } });
  followCam(st, game, b.x, Math.max(b.y, st.C.killY + st.V.h * 0.3), b.vx, b.vy, dt || 1, st.V);
  drawSky(st, game, st.V);
  drawPedals(st, game, st.V, h, ["Lean back", "Lean forward", "Brake pedal", "Gas pedal"]);
}
`.replace('__LEVELS__', JSON.stringify(STUNT_LEVELS));

// ---------- art ----------

const SKY: SkyLook = { top: '#2E3A87', bottom: '#F6A35C', far: '#6A4C9C', near: '#47357A', cloud: '#F7C9A8', sun: '#FFD9A0' };
const GROUND: GroundLook = { earth: '#2C2440', turf: '#F2A33A', bush: '#5B3F7A', rock: '#5A5170', plank: '#B7794A', steel: '#4E5A7A', stripe: '#FFC93C', lift: '#F2B33D' };
const ORANGE = '#FF7A1A';

/** The bike and rider: frame, tank, seat, forks, exhaust; the rider in a helmet leaning over the bars. */
function bikeArt(prefix = 'Bike'): SceneObject[] {
  const g = group(prefix, [4, 1.2, 0.5], 'Your bike. The Stunt Bike script puts it where the physics chassis is.');
  const dark = '#1D1F26';
  return [g,
    rect(`${prefix} frame`, [0, 0, 0], 1.5, 0.22, dark, { parent: g.id, rot: 8 }),
    rect(`${prefix} tank`, [0.2, 0.25, 0.01], 0.7, 0.32, ORANGE, { parent: g.id }),
    rect(`${prefix} seat`, [-0.45, 0.22, 0.01], 0.7, 0.16, dark, { parent: g.id, rot: -6 }),
    rect(`${prefix} tail`, [-0.85, 0.24, 0.0], 0.5, 0.14, ORANGE, { parent: g.id, rot: 18 }),
    rect(`${prefix} fork`, [0.68, -0.08, -0.01], 0.12, 0.8, '#C9CED6', { parent: g.id, rot: 25 }),
    rect(`${prefix} plate`, [0.72, 0.38, 0.01], 0.3, 0.3, ORANGE, { parent: g.id, rot: 25 }),
    rect(`${prefix} swingarm`, [-0.4, -0.25, -0.01], 0.75, 0.1, '#C9CED6', { parent: g.id, rot: 12 }),
    rect(`${prefix} exhaust`, [-0.6, -0.05, 0.02], 0.6, 0.12, '#8A8F99', { parent: g.id, rot: 10 }),
    rect(`${prefix} leg`, [-0.05, 0.42, 0.03], 0.62, 0.2, '#2D6CDF', { parent: g.id, rot: -35 }),
    rect(`${prefix} body`, [-0.1, 0.85, 0.03], 0.32, 0.62, '#2D6CDF', { parent: g.id, rot: -25 }),
    rect(`${prefix} arm`, [0.25, 0.85, 0.04], 0.55, 0.14, '#2D6CDF', { parent: g.id, rot: -20 }),
    rect(`${prefix} bars`, [0.52, 0.72, 0.02], 0.08, 0.36, dark, { parent: g.id, rot: 25 }),
    disc(`${prefix} helmet`, [0.1, 1.3, 0.05], 0.54, '#FFFFFF', g.id),
    rect(`${prefix} visor`, [0.25, 1.3, 0.06], 0.22, 0.14, '#14161B', { parent: g.id }),
    rect(`${prefix} helmet stripe`, [0.05, 1.42, 0.06], 0.4, 0.08, ORANGE, { parent: g.id }),
  ];
}

function bikeWheels(prefix = 'Wheel'): SceneObject[] {
  const c = { tyre: '#16171C', rim: '#9AA3B2', hub: ORANGE };
  return [...wheelArt(`${prefix} back`, 0.42, c, [3, 0.5, 0.62]), ...wheelArt(`${prefix} front`, 0.42, c, [5, 0.5, 0.63])];
}

function barrelTemplate(): SceneObject[] {
  const b = template(group('Barrel', [0, 0, 0]), 'an explosive barrel: touch it and it blows you back to the checkpoint.');
  return [b,
    rect('Barrel body', [0, 0.5, 0], 0.8, 1.0, '#D7262E', { parent: b.id }),
    rect('Barrel band top', [0, 0.82, 0.01], 0.84, 0.1, '#7A1016', { parent: b.id }),
    rect('Barrel band bottom', [0, 0.18, 0.01], 0.84, 0.1, '#7A1016', { parent: b.id }),
    rect('Barrel sign', [0, 0.5, 0.01], 0.42, 0.42, '#FFD23C', { parent: b.id, rot: 45 }),
    words('Barrel mark', '!', [0, 0.47, 0.02], 0.36, '#14161B', b.id),
  ];
}

const POST: PostSettings = { enabled: true, bloom: 0.25, bloomThreshold: 0.8, vignette: 0.25, saturation: 1.15, contrast: 1.06, brightness: 1.0, fringing: 0, sharpen: 0.1 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFB347', dim: '#E3D9FF', panel: 'rgba(28,20,52,0.88)', gold: '#FFD23C' };

export function stuntBikeProject(): Project {
  const p = newProject('Stunt Bike', '2d');
  p.example = 'stuntbike';
  p.settings.ui = { theme: 'arcade', primary: ORANGE, accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(28,20,52,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('clock', '0.0 s'), newVariable('progressPct', 0), newVariable('goldTime', ''), newVariable('flipText', ''),
  ];

  const script = newScript('Stunt Bike', 'developer', STUNT_SOURCE);
  script.steps = [
    'Lay the track from its pieces: ground, kickers, gaps, loops, crumbling bridges, barrels and checkpoint flags in a side-view vehicle world.',
    'Four buttons: lean back, lean forward, brake, gas (or the arrow keys). Leaning works on the ground and in the air.',
    'A barrel, a pit or landing on your head blows you back to the last checkpoint; the clock keeps running.',
    'Each flip you land takes a second off the clock. Reach the finish: stars for the time.',
  ];
  script.settings = [{ key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: STUNT_LEVELS.length, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each track tile from the saved progress: stars, best time, lock.', 'Tap an open track to ride it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: STUNT_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Ride HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '⏱ {clock}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'bar', bind: 'progressPct', max: 100, anchor: 'top', align: 'center', color: ORANGE }),
    el({ type: 'text', text: '{flipText}', anchor: 'top', align: 'left', size: 'small', color: '#7CFF6B' }),
    el({ type: 'text', text: '★★★ {goldTime}', anchor: 'top', align: 'right', size: 'small', color: '#FFD23C' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{levelName} · ★★★ under {goldTime}', anchor: 'center', color: '#E3D9FF' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Tracks', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'STUNT BIKE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Beat the clock. Flip for seconds.', anchor: 'top', color: '#FFD9A0' }),
    el({ type: 'text', text: '↺ ↻ lean back / forward · ◀ brake · ▶ gas. Land each flip: −1 s. Barrels go BOOM.', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = sideScene('Play', SKY, POST, 13);
  play.about = 'The track. The Stunt Bike script lays it from the level data and rides the bike.';
  const runner = newObject('group', 'Track', [0, 0, 0]);
  runner.about = 'Runs the level: the Stunt Bike script.';
  runner.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  play.objects.push(
    ...skyArt(SKY), ...courseTemplates(GROUND), ...barrelTemplate(), ...bikeArt(), ...bikeWheels(),
    ...pedalArt([
      { name: 'Lean back', label: '↺', color: '#7A5CFF' }, { name: 'Lean forward', label: '↻', color: '#7A5CFF' },
      { name: 'Brake pedal', label: '◀', color: '#E8423A' }, { name: 'Gas pedal', label: '▶', color: '#2BB24C' },
    ]),
    runner,
  );
  play.hud = [hud.id];
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(STUNT_LEVELS.map((_, i) => String(i + 1)), {
    w: 1.95, h: 1.95, gap: 0.32, cols: 3, center: [0, -0.4], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFE27A', info: '#F2E9FF',
    labelSize: 0.75, starsSize: 0.38, infoSize: 0.26, labelY: 0.2, starsY: -0.42, infoY: -0.72,
  }, lockArt.id);
  const decor = [rect('Levels ground', [0, -9.6, -0.5], 12, 2.2, GROUND.earth), rect('Levels turf', [0, -8.5, -0.45], 12, 0.4, GROUND.turf)];
  const levels = levelsScene('#3B2C6E', 8.2, { ...POST }, tiles, picker, { count: STUNT_LEVELS.length, playScene: 'Play', tileColor: ORANGE, doneColor: '#2BB24C', lockedColor: '#4A3D73', perfectColor: '#E0A100' }, levelsHudScreen.id, decor);

  // ---- menu: the rider mid-flip over a kicker at sunset ----
  const menu = sideScene('Menu', SKY, POST, 11);
  menu.about = 'The title: the rider flying off a kicker at sunset, barrels below.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 3, 10];
  const ground = [rect('Menu earth', [0, -6, -0.2], 30, 12, GROUND.earth), rect('Menu turf', [0, -0.2, -0.1], 30, 0.4, GROUND.turf)];
  const kicker = rect('Menu kicker', [-3.6, 0.5, -0.15], 4, 1.6, mix(GROUND.earth, '#FFFFFF', 0.12), { rot: 22 });
  const bike = bikeArt('Title bike');
  bike[0].position = [0.5, 3.6, 0.5];
  bike[0].rotation = [0, 0, 25];
  bike[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: 1.6 })];
  const wheels = bikeWheels('Title wheel');
  const tw = (lx: number) => { const a = (25 * Math.PI) / 180; return [0.5 + Math.cos(a) * lx - Math.sin(a) * -0.4, 3.6 + Math.sin(a) * lx + Math.cos(a) * -0.4] as const; };
  const [bx, by] = tw(-0.75), [fx, fy] = tw(0.78);
  wheels[0].position = [bx, by, 0.62]; wheels[6].position = [fx, fy, 0.63];
  for (const w of [wheels[0], wheels[6]]) w.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: 1.6 }), newBehaviour('builtin', 'spin', 'Spin', { speed: -300, axis: 'z' })];
  const barrels = barrelTemplate().map((o) => ({ ...o, name: o.name.replace('Barrel', 'Title barrel') }));
  barrels[0].visible = true; barrels[0].position = [3.6, 0, 0.2];
  menu.objects.push(...skyArt(SKY), ...ground, kicker, ...barrels, ...bike, ...wheels);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Sparks', 'menu', [when('every', { seconds: 0.7 })], [act('burst', { at: 'Title bike', color: '#FFB347', color2: '#FFFFFF', count: 5, speed: 1.2, lift: 0 })])];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: STUNT_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(counter, words('Menu sign', 'GO!', [5.6, 1.2, 0.2], 0.6, '#FFD23C'));

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
