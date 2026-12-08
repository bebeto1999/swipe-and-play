/**
 * Drive Over: a little monster buggy, side view, two pedals. Hold the right side of the screen for
 * gas and the left for brake (and reverse); in the air the pedals tilt the buggy (gas pulls the nose
 * up, brake pushes it down). Cross twelve courses full of contraptions to the chequered arch:
 * seesaws that tip as you pass the pivot, ferries that shuttle across pits, lifts, rickety bridges
 * that crumble if you dawdle, loop-the-loops, kickers and stairs. Land on your roof and it is over.
 * Stars for the time.
 *
 * Built the way a studio user would: the buggy (body, cabin, driver, two wheels) and the pedals are
 * scene objects; the ground, planks, platforms, lifts and loop rails are hidden templates the
 * "Drive Over" developer script spawns from the course data; the physics is the engine's side-view
 * vehicle world (game.world2d: sprung wheels, motor, tilt, one-sided ground, hinges, lifts, loops);
 * the level select is the shared Level picker; HUD, pause and results are screens; a rule saves.
 */
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { SIDE_JS, courseTemplates, disc, group, mix, pedalArt, rect, skyArt, wheelArt, type GroundLook, type SkyLook } from './side2d';

// ---------- the courses ----------

export type Piece = Array<string | number>;
export interface DriveLevel { name: string; pieces: Piece[]; gold: number; silver: number }

export const DRIVE_LEVELS: DriveLevel[] = [
  { name: 'First Gear', gold: 8, silver: 12, pieces: [['flat', 14], ['slope', 18, 3], ['flat', 8], ['slope', 18, -3], ['flat', 10], ['ramp', 6, 1.2], ['flat', 22], ['finish']] },
  { name: 'Bumpy Hills', gold: 12, silver: 17, pieces: [['flat', 12], ['hills', 40, 1.2, 10], ['flat', 8], ['ramp', 7, 1.4], ['gap', 5, -0.5], ['flat', 14], ['slope', 14, 3.5], ['flat', 6], ['slope', 14, -3.5], ['flat', 12], ['finish']] },
  { name: 'Tip Over', gold: 9, silver: 13, pieces: [['flat', 14], ['seesaw', 11], ['flat', 12], ['slope', 12, 2], ['flat', 6], ['slope', 12, -2], ['flat', 10], ['seesaw', 12], ['flat', 14], ['finish']] },
  { name: 'Going Up', gold: 32, silver: 42, pieces: [['flat', 14], ['lift', 6, 8], ['flat', 12], ['slope', 20, -6], ['flat', 10], ['lift', 5, 8], ['flat', 16], ['finish']] },
  { name: 'The Ferry', gold: 32, silver: 42, pieces: [['flat', 14], ['mover', 10, 7], ['flat', 12], ['hills', 20, 1, 10], ['flat', 8], ['mover', 12, 8], ['flat', 14], ['finish']] },
  { name: 'Rickety Bridge', gold: 8, silver: 11, pieces: [['flat', 22], ['bridge', 12, 6, 0.45], ['flat', 10], ['slope', 10, 2], ['flat', 5], ['bridge', 14, 7, 0.4], ['flat', 16], ['finish']] },
  { name: 'Loop the Loop', gold: 14, silver: 20, pieces: [['flat', 42], ['loop', 4.5], ['flat', 16], ['slope', 14, -2], ['flat', 34], ['loop', 4.5], ['flat', 16], ['finish']] },
  { name: 'Stairway', gold: 10, silver: 14, pieces: [['flat', 12], ['step', 0.3], ['flat', 2.6], ['step', 0.3], ['flat', 2.6], ['step', 0.3], ['flat', 2.6], ['step', 0.3], ['flat', 8], ['seesaw', 11], ['flat', 8], ['slope', 14, -1.2], ['flat', 10], ['finish']] },
  { name: 'Two Ferries', gold: 41, silver: 54, pieces: [['flat', 14], ['mover', 10, 7], ['flat', 6], ['mover', 12, 8], ['flat', 10], ['ramp', 6, 1.2], ['flat', 14], ['lift', -5, 8], ['flat', 14], ['finish']] },
  { name: 'Tower Run', gold: 20, silver: 28, pieces: [['flat', 14], ['lift', 6, 8], ['flat', 10], ['bridge', 12, 6, 0.45], ['flat', 8], ['seesaw', 11], ['flat', 8], ['slope', 22, -6], ['flat', 14], ['finish']] },
  { name: 'Big Air', gold: 13, silver: 18, pieces: [['flat', 24], ['ramp', 8, 2], ['gap', 10, -1], ['flat', 30], ['loop', 4.5], ['flat', 14], ['hills', 30, 1.4, 15], ['flat', 12], ['finish']] },
  { name: 'Grand Tour', gold: 37, silver: 50, pieces: [['flat', 14], ['seesaw', 11], ['flat', 10], ['lift', 5, 8], ['flat', 10], ['mover', 10, 7], ['flat', 10], ['bridge', 12, 6, 0.45], ['flat', 36], ['loop', 4.5], ['flat', 12], ['ramp', 7, 1.4], ['gap', 6, -1], ['flat', 16], ['finish']] },
];

/** The buggy: chassis circles and wheels (metres, chassis frame: x forward, y up). */
export const BUGGY = {
  mass: 220, size: [2.7, 1.0],
  circles: [[-1.2, -0.05, 0.3], [1.2, -0.05, 0.3], [-0.85, 0.35, 0.3], [0.75, 0.35, 0.3], [-0.15, 0.85, 0.36, 'head']],
  wheels: [{ x: -0.98, y: -0.5, radius: 0.5, hz: 3.6, damping: 0.55, up: 0.28, down: 0.22, friction: 1.15 }, { x: 0.98, y: -0.5, radius: 0.5, hz: 3.6, damping: 0.55, up: 0.28, down: 0.22, friction: 1.15 }],
  motor: { speed: 18.5, torque: 650, brake: 950, reverse: 6 },
  tilt: { air: 520, ground: 0, max: 260 },
};
export const DRIVE_G = 14;
export const VIEW_W = 12;

const LOOK = { bottom: -60, turf: 0.42, deco: 0.22 };

// ---------- the script ----------

export const DRIVE_SOURCE = `// Drive Over: builds the course from its pieces, drives the buggy in the side-view vehicle world
// (game.world2d), runs the contraptions, the clock, the fail (roof down) and the finish, and keeps the
// camera, sky, pedals and buggy sprites where the physics says.
const LEVELS = __LEVELS__;
const BUGGY = ${JSON.stringify(BUGGY)};
const G = ${DRIVE_G}, VIEW = ${VIEW_W};
const LOOK = ${JSON.stringify(LOOK)};
${SIDE_JS}
${PROGRESS_JS}
function fmt(t) { return t.toFixed(1) + " s"; }

behaviour("Drive Over", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const n = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    st.levelNo = n; st.L = LEVELS[n - 1];
    st.world = game.world2d({ gravity: G });
    st.C = buildCourse(st.L.pieces, 0, 0);
    makeCourse(st.world, st.C);
    drawCourse(game, st.C, LOOK);
    st.car = st.world.addVehicle(Object.assign({}, BUGGY, { x: st.C.start[0], y: st.C.start[1] + 1.15 }));
    st.carA = game.find("Car"); st.wheelA = [game.find("Wheel back"), game.find("Wheel front")];
    st.V = view(game, VIEW); game.fitWidth(VIEW);
    st.t = 0; st.clock = 0; st.over = false; st.fingers = {}; st.roofT = 0; st.puff = 0; st.best = 0;
    game.set("level", n); game.set("levelName", n + ". " + st.L.name); game.set("clock", "0.0 s"); game.set("progressPct", 0);
    game.set("won", false); game.set("canNext", false); game.set("goldTime", fmt(st.L.gold));
    game.popText("GO!", [st.car.x + 4, st.car.y + 3, 1], { color: "#FFD23C", size: 1.4, life: 0.9 });
    game.sound("whistle", 0.5);
    tick(st, game, 0);
  },
  update(me, game, dt) { tick(this, game, dt); },
  on: {
    fingerDown(me, game, p) { if (!this.over && game.feed.mode !== "preview") { pedalDown(this, game, p, false); game.sound("click", 0.15); } },
    fingerUp(me, game, p) { if (game.feed.mode !== "preview") pedalUp(this, game, p); },
  },
});

// The feed's preview card drives itself: full gas, easing off before a seesaw, and in the air the pedals
// keep the nose near level (gas lifts it, brake drops it).
function demoPedals(st) {
  const c = st.car;
  const ang = ((c.angle + 180) % 360 + 360) % 360 - 180;
  let want = "gas";
  if (!c.grounded && !c.bodyTouch) want = ang > 12 ? "brake" : ang < -12 ? "gas" : "";
  else {
    const p = st.C.parts.find((q) => q.kind !== "loop" && q.pit0 !== undefined && c.x < q.pit1 + 1.5);
    if (p && p.kind === "seesaw" && c.x > p.pit0 - 6 && c.speed >= 3.2) want = "";
  }
  st.fingers = want ? { demo: want } : {};
}

function crash(st, game, why) {
  if (st.over) return;
  st.over = true;
  const c = st.car;
  game.shake(0.5, 0.45); game.flash("#FF3B30", 0.18); game.vibrate(120);
  game.sound("smash", 0.9); game.wait(0.15, () => game.sound("fail", 0.7));
  game.burst([c.x, c.y + 0.4, 1], { color: "#FFB020", color2: "#FFFFFF", count: 40, speed: 6, shape: "star" });
  game.burst([c.x, c.y, 1], { color: "#5A5A5A", color2: "#9A9A9A", count: 24, speed: 2.5 });
  game.popText(why, [c.x, c.y + 2.5, 1], { color: "#FF5A4F", size: 1.1 });
  game.set("won", false); game.set("canNext", false);
  game.set("resultTitle", why); game.set("resultStars", "");
  game.set("resultLine1", Math.round(Math.max(0, Math.min(1, c.x / st.C.finish)) * 100) + "% of the way");
  game.set("resultLine2", "Ease off the gas over bumps · tap brake in the air to dip the nose");
  game.wait(1.2, () => game.showScreen("Results"));
}

function finish(st, game) {
  if (st.over) return;
  st.over = true;
  // The whole course driven (a game feed adds the courses up).
  if (game.feed.mode) game.set("progressPct", 100);
  const L = st.L, t = st.clock;
  const stars = t <= L.gold ? 3 : t <= L.silver ? 2 : 1;
  const best = recordLevel(game, st.levelNo, stars, Math.round(t * 10) / 10, fmt(t), true);
  game.set("won", true); game.set("canNext", st.levelNo < LEVELS.length);
  game.set("resultTitle", ["", "Made it!", "Great drive!", "Perfect run!"][stars]);
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", fmt(t) + (best ? "  · new best!" : ""));
  game.set("resultLine2", "★★★ under " + fmt(L.gold) + " · ★★ under " + fmt(L.silver));
  game.sound("cheer", 0.9); game.wait(0.2, () => game.sound("clear", 0.8));
  game.flash("#FFFFFF", 0.2); game.vibrate(40);
  const fx = st.C.finish;
  for (let i = 0; i < 6; i++) game.wait(i * 0.14, () => game.burst([fx + game.random(-2, 2), st.car.y + 4 + game.random(0, 3), 1], { color: game.pick(["#FF4D4D", "#FFD23C", "#3DB8FF", "#7CFF6B"]), color2: "#FFFFFF", count: 30, speed: 6, shape: "star" }));
  game.popText(stars === 3 ? "PERFECT!" : "FINISH!", [st.car.x, st.car.y + 3, 1], { color: "#FFD23C", size: 1.5, life: 1.4 });
  game.wait(1.6, () => game.showScreen("Results"));
}

/** One frame: input, contraptions, physics, rules of the course, drawing. */
function tick(st, game, dt) {
  const c = st.car;
  if (game.feed.mode === "preview" && !st.over) demoPedals(st);
  const h = held(st, game);
  const thr = st.over ? 0 : (h.gas && !h.brake ? 1 : h.brake && !h.gas ? -1 : 0);
  const air = !c.grounded && !c.bodyTouch;
  // In the air the pedals tilt the buggy: gas lifts the nose, brake drops it.
  c.control(st.over && !st.won ? 0 : thr, air ? -thr : 0);
  moveParts(st.C, st.t, dt);
  st.world.step(dt);
  st.t += dt;
  if (!st.over) st.clock += dt;
  for (const e of st.world.events) {
    if (e.type === "break") { game.sound("hit", 0.7); game.burst([e.body.x, e.body.y, 1], { color: "#A86B3C", color2: "#6B4426", count: 12, speed: 2.5, shape: "square" }); game.shake(0.12, 0.2); }
    else if (e.type === "land" && e.air > 0.45) { game.burst([c.x, c.y - 0.9, 1], { color: "#C9B48A", color2: "#FFFFFF", count: 14, speed: 2.4 }); game.sound("hit", 0.35); game.shake(0.08, 0.15); game.vibrate(15); }
  }
  if (!st.over) {
    // Roof on the ground (or the driver's head): over. Falling into a pit: over.
    if (c.headHit) crash(st, game, "Flipped!");
    else if (c.upsideDown && c.bodyTouch) { st.roofT += dt; if (st.roofT > 0.35) crash(st, game, "Flipped!"); }
    else st.roofT = 0;
    if (!st.over && c.y < st.C.killY) crash(st, game, "Fell!");
    if (!st.over && c.x >= st.C.finish && c.grounded) finish(st, game);
    // Exhaust puffs while the gas is down.
    st.puff -= dt;
    if (thr > 0 && st.puff <= 0 && c.grounded) { st.puff = 0.18; const p = c.toWorld(-1.4, 0.05); game.burst([p[0], p[1], 0.4], { color: "#BFBFBF", color2: "#F4F4F4", count: 3, speed: 0.8, life: 0.5, size: 0.35 }); }
    game.set("clock", fmt(st.clock));
    game.set("progressPct", Math.round(Math.max(0, Math.min(1, c.x / st.C.finish)) * 100));
  }
  // ---- drawing ----
  drawParts(st.C);
  if (st.carA) { st.carA.setPosition(c.x, c.y, 0.5); st.carA.setRotation(0, 0, c.angle); }
  c.wheels.forEach((w, i) => { const a = st.wheelA[i]; if (a) { a.setPosition(w.x, w.y, 0.62 + i * 0.01); a.setRotation(0, 0, w.angle); } });
  followCam(st, game, c.x, Math.max(c.y, st.C.killY + st.V.h * 0.3), c.vx, c.vy, dt || 1, st.V);
  drawSky(st, game, st.V);
  drawPedals(st, game, st.V, h, ["Brake pedal", "Gas pedal"]);
}
`.replace('__LEVELS__', JSON.stringify(DRIVE_LEVELS));

// ---------- art ----------

const SKY: SkyLook = { top: '#6EC6FF', bottom: '#DDF4FF', far: '#A8D8C0', near: '#7CC491', cloud: '#FFFFFF', sun: '#FFF1B0' };
const GROUND: GroundLook = { earth: '#8A5A33', turf: '#4FBF4A', bush: '#2F9E44', rock: '#9AA0A8', plank: '#C98A4B', steel: '#5C6B80', stripe: '#FFC93C', lift: '#F2B33D' };

/** The buggy: a red body, a cabin with a window and the driver's helmet, bumpers, a light and an exhaust. */
function buggyArt(): SceneObject[] {
  const g = group('Car', [4, 1.2, 0.5], 'Your buggy. The Drive Over script puts it where the physics chassis is.');
  const red = '#E8423A', dark = mix(red, '#000000', 0.35);
  return [g,
    rect('Car body', [0, 0, 0], 2.75, 0.55, red, { parent: g.id }),
    rect('Car skirt', [0, -0.24, 0.01], 2.5, 0.14, dark, { parent: g.id }),
    rect('Car cabin', [-0.2, 0.52, -0.01], 1.4, 0.62, dark, { parent: g.id }),
    rect('Car window', [-0.12, 0.55, 0.0], 1.05, 0.42, '#BFE8FF', { parent: g.id }),
    disc('Car driver', [-0.25, 0.6, 0.02], 0.42, '#FFFFFF', g.id),
    rect('Car visor', [-0.12, 0.6, 0.03], 0.18, 0.12, '#14161B', { parent: g.id }),
    rect('Car stripe', [0, 0.05, 0.01], 2.6, 0.1, '#FFD23C', { parent: g.id }),
    rect('Car bumper front', [1.38, -0.1, 0.01], 0.22, 0.34, '#2A2D35', { parent: g.id }),
    rect('Car bumper back', [-1.38, -0.1, 0.01], 0.22, 0.34, '#2A2D35', { parent: g.id }),
    rect('Car light', [1.33, 0.14, 0.02], 0.12, 0.16, '#FFF4A0', { parent: g.id }),
    rect('Car exhaust', [-1.45, 0.08, -0.01], 0.3, 0.1, '#7C8494', { parent: g.id }),
    rect('Car bar', [0.55, 0.5, -0.02], 0.12, 0.6, dark, { parent: g.id, rot: -25 }),
  ];
}

function buggyWheels(): SceneObject[] {
  const c = { tyre: '#202228', rim: '#C9CED6', hub: '#E8423A' };
  return [...wheelArt('Wheel back', 0.5, c, [3, 0.5, 0.62]), ...wheelArt('Wheel front', 0.5, c, [5, 0.5, 0.63])];
}

const POST: PostSettings = { enabled: true, bloom: 0.15, bloomThreshold: 0.85, vignette: 0.22, saturation: 1.1, contrast: 1.04, brightness: 1.0, fringing: 0, sharpen: 0.1 };

function sideScene(name: string): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: SKY.top, horizon: SKY.bottom };
  s.gravity = 0;
  s.floorY = null;
  s.transition = 'fade';
  s.post = { ...POST };
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [6, 3, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 13, near: 0.1, far: 60, clearColor: SKY.top, main: true };
  cam.about = 'The camera: the script fits 12 m across and leads the buggy.';
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  return s;
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D9ECFF', panel: 'rgba(16,34,60,0.86)', gold: '#FFD23C' };

export function driveOverProject(): Project {
  const p = newProject('Drive Over', '2d');
  p.example = 'driveover';
  p.settings.ui = { theme: 'arcade', primary: '#E8423A', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(16,34,60,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('clock', '0.0 s'), newVariable('progressPct', 0), newVariable('goldTime', ''),
  ];

  const script = newScript('Drive Over', 'developer', DRIVE_SOURCE);
  script.steps = [
    'Lay the course from its pieces: ground lines, seesaws, ferries, lifts, crumbling bridges and loops in a side-view vehicle world; draw the ground, planks, platforms and rails.',
    'Hold the right of the screen for gas, the left for brake (and reverse). In the air, gas lifts the nose and brake drops it.',
    'Ferries and lifts shuttle on their own; bridge planks crumble when you stand on them too long; seesaws tip once you pass the pivot.',
    'Land on the roof or fall into a pit and the run is over; reach the chequered arch to finish. Stars for the time.',
  ];
  script.settings = [{ key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: DRIVE_LEVELS.length, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best time, lock.', 'Tap an open level to drive it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: DRIVE_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Drive HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '⏱ {clock}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'bar', bind: 'progressPct', max: 100, anchor: 'top', align: 'center', color: '#FFD23C' }),
    el({ type: 'text', text: '★★★ {goldTime}', anchor: 'top', align: 'right', size: 'small', color: '#FFD23C' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{levelName} · ★★★ under {goldTime}', anchor: 'center', color: '#D9ECFF' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Courses', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'DRIVE OVER', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Cross the crazy contraptions. Stay on your wheels.', anchor: 'top', color: '#FFE9A8' }),
    el({ type: 'text', text: 'Hold ▶ right for gas · ◀ left to brake and reverse · in the air they tilt the buggy', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = sideScene('Play');
  play.about = 'The course. The Drive Over script lays the ground and the contraptions from the level data and drives the buggy.';
  const runner = newObject('group', 'Course', [0, 0, 0]);
  runner.about = 'Runs the level: the Drive Over script.';
  runner.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  play.objects.push(
    ...skyArt(SKY), ...courseTemplates(GROUND), ...buggyArt(), ...buggyWheels(),
    ...pedalArt([{ name: 'Brake pedal', label: '◀', color: '#E8423A' }, { name: 'Gas pedal', label: '▶', color: '#2BB24C' }]),
    runner,
  );
  play.hud = [hud.id];
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(DRIVE_LEVELS.map((_, i) => String(i + 1)), {
    w: 1.95, h: 1.95, gap: 0.32, cols: 3, center: [0, -0.9], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFE27A', info: '#E6F3FF',
    labelSize: 0.75, starsSize: 0.38, infoSize: 0.26, labelY: 0.2, starsY: -0.42, infoY: -0.72,
  }, lockArt.id);
  const decor = [
    rect('Levels ground', [0, -9.6, -0.5], 12, 2.2, GROUND.earth), rect('Levels turf', [0, -8.5, -0.45], 12, 0.4, GROUND.turf),
  ];
  const levels = levelsScene('#2B7BC9', 8.2, { ...POST }, tiles, picker, { count: DRIVE_LEVELS.length, playScene: 'Play', tileColor: '#E8423A', doneColor: '#2BB24C', lockedColor: '#3A5677', perfectColor: '#E0A100' }, levelsHudScreen.id, decor);

  // ---- menu: the buggy parked on a hill under the title, a seesaw and a loop behind ----
  const menu = sideScene('Menu');
  menu.about = 'The title: the buggy on a grassy hill, a loop and a seesaw behind it.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 3, 10];
  mcam.camera = { ...mcam.camera!, orthoHeight: 11 };
  const hill = [
    rect('Menu earth', [0, -6, -0.2], 30, 12, GROUND.earth), rect('Menu turf', [0, -0.2, -0.1], 30, 0.45, GROUND.turf),
  ];
  const loopArt: SceneObject[] = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    loopArt.push(rect(`Menu loop ${i + 1}`, [3 + Math.cos(a) * 3.2, 3.2 + Math.sin(a) * 3.2, -0.4], 0.62, 0.35, GROUND.steel, { rot: (a * 180) / Math.PI + 90 }));
  }
  const saw = rect('Menu seesaw', [-3.2, 0.9, -0.3], 5, 0.35, GROUND.plank, { rot: 12 });
  const pivot = rect('Menu pivot', [-3.2, 0.3, -0.35], 0.4, 1.0, GROUND.steel);
  const car = buggyArt().map((o) => ({ ...o, name: o.name.replace(/^Car/, 'Title car') }));
  car[0].position = [0, 0.95, 0.5];
  car[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.05, speed: 3 })];
  const wheels = buggyWheels().map((o) => ({ ...o, name: o.name.replace(/^Wheel/, 'Title wheel') }));
  wheels[0].position = [-0.98, 0.5, 0.62];
  wheels[6].position = [0.98, 0.5, 0.63];
  for (const w of [wheels[0], wheels[6]]) w.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: -200, axis: 'z' })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: DRIVE_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...skyArt(SKY), ...hill, ...loopArt, saw, pivot, ...car, ...wheels, words('Menu sign', 'GO!', [5.6, 1.2, 0.2], 0.6, '#FFD23C'), counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Exhaust', 'menu', [when('every', { seconds: 0.6 })], [act('burst', { at: 'Title car', color: '#D9D9D9', color2: '#FFFFFF', count: 4, speed: 0.8, lift: 0 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
