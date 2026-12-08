/**
 * Fire Catch: a pocket LCD game in portrait, in the spirit of the first pocket fire-rescue games. A
 * house is burning on the left; people jump from the top window. Two firefighters hold a jumping
 * sheet at one of three spots: tap the left, middle or right of the screen to run there. Each jumper
 * bounces three times, left to right, into the ambulance on the right. Everything moves on one beat
 * (the tick you hear), faster as you go; a jumper who lands where the sheet is not is a miss, three
 * misses end the game. Misses are wiped at 200 and 500 points. Game A: few jumpers, a slow beat;
 * Game B: more jumpers at once and a fast beat from the start.
 *
 * Built like the other classic games: every spot a jumper can be in is printed on the LCD as a
 * faint ghost figure; the lit jumpers are a small pool of figures the "Fire catch" developer script
 * moves from spot to spot on the beat. Menu, HUD, pause and results are screens; rules save the best.
 */
import { newBehaviour, newObject, newProject, newScript, newVariable } from '../../core/defaults';
import type { Project, SceneObject } from '../../core/schema';
import { act, flatScene, quad, rule, when, type ScreenColors } from '../arcadekit';
import {
  BEEP_JS, FINISH_JS, LCD, MARKS_JS, ORTHO, RNG_JS, SEG_JS, caseParts, classicPause, classicResults, classicVariables, grille,
  menuScreen, pixelArt, playHud, statusRow,
} from './common';

export const SCREEN = { cx: 0, cy: 0.6, w: 8.6, h: 14.4 };
/** The three spots of the sheet (x), where a jumper meets it (y) and where the firefighters stand (y). */
export const SPOTS = [-2.75, -0.85, 1.05];
export const CATCH_Y = -3.0;
export const CREW_Y = -4.15;
export const WINDOW: [number, number] = [-3.45, 4.5];
export const AMBULANCE: [number, number] = [3.1, -3.4];
export const GROUND_Y = -5.55;

/** Every spot a jumper passes on the beat: falling from the window, three bounces, into the ambulance. */
export interface PathStep { x: number; y: number; rot: number; spot: number | null }
export const PATH: PathStep[] = (() => {
  const out: PathStep[] = [];
  const r2 = (v: number) => Math.round(v * 100) / 100;
  // Falling: the window, three steps down, the first spot.
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    out.push({ x: r2(WINDOW[0] + (SPOTS[0] - WINDOW[0]) * t), y: r2(WINDOW[1] + (CATCH_Y - WINDOW[1]) * t * t * 0.6 + (CATCH_Y - WINDOW[1]) * t * 0.4), rot: 0, spot: i === 4 ? 0 : null });
  }
  // Two arcs between the spots, three steps each.
  for (let s = 0; s < 2; s++) {
    for (let i = 1; i <= 4; i++) {
      const t = i / 4, x = SPOTS[s] + (SPOTS[s + 1] - SPOTS[s]) * t, y = CATCH_Y + 4 * 5 * t * (1 - t);
      out.push({ x: r2(x), y: r2(y), rot: 0, spot: i === 4 ? s + 1 : null });
    }
  }
  // The last hop into the ambulance.
  for (let i = 1; i <= 2; i++) {
    const t = i / 3, x = SPOTS[2] + (AMBULANCE[0] - SPOTS[2]) * t, y = CATCH_Y + 4 * 3 * t * (1 - t);
    out.push({ x: r2(x), y: r2(y), rot: 0, spot: null });
  }
  out.forEach((p, i) => { p.rot = i === 0 ? 0 : (i * 60) % 360; if (p.spot !== null) p.rot = 180; });
  return out;
})();
/** The step after the last one: safe inside the ambulance. */
export const SAFE_STEP = PATH.length;

export const MODES = { A: { level: 1 }, B: { level: 5 } } as const;
export const TUNE = { perLevel: 6, bounce: 1, saved: 2, missesToEnd: 3, clearAt: [200, 500], pool: 7 };

/** Seconds per beat, the most jumpers at once, chance of a new jumper per beat, and the gap (beats) between new jumpers. */
export function levelTune(level: number) {
  const k = Math.min(level - 1, 16);
  return { beat: Math.max(0.26, 0.62 - 0.026 * k), max: Math.min(6, 2 + Math.floor(k / 2)), chance: Math.min(0.85, 0.4 + 0.05 * k), gap: k < 3 ? 3 : k < 8 ? 2 : 1 };
}

// ---------- pixel art ----------

const INK = { X: LCD.ink, w: LCD.bg, o: LCD.ghost };
const GHOST = { X: LCD.ghost, w: LCD.ghost, o: LCD.ghost };

const CREW = [
  '.XX..............XX.',
  'XXXX............XXXX',
  '.XwX............XwX.',
  '.XXXX..........XXXX.',
  'XXXXXXXXXXXXXXXXXXXX',
  'X.XX.XwXwXwXwXwX.XX.',
  '..XX..XXXXXXXXX..XX.',
  '..XX.............XX.',
  '.X..X...........X..X',
  'XX..XX.........XX..XX',
];
const JUMPER = [
  '...XX...',
  '...XX...',
  'X.XXXX.X',
  '.XXXXXX.',
  '...XX...',
  '..XXXX..',
  '.XX..XX.',
  'XX....XX',
];
const HURT = [
  '..........XX..',
  'X..XXXXXXXXXX.',
  'XXXXXXXXXXwwXX',
  'X..X.X....XX..',
];
const AMB = [
  '....XXXXXXXXXXX..',
  '....XwwwwwwwwwXX.',
  '....XwwwwXwwwwXXX',
  '....XwwwXXXwwwXwX',
  '....XwwwwXwwwwXXX',
  '....XwwwwwwwwwXXX',
  '....XXXXXXXXXXXXX',
  '.....XXX....XXX..',
  '.....XwX....XwX..',
];
const FLAME_A = [
  '..X....X..',
  '.XX...XX..',
  '.XXX..XXX.',
  'XXXXXXXXX.',
  'XXXwXXwXXX',
  '.XXXXXXXX.',
];
const FLAME_B = [
  '....X.....',
  '...XX..X..',
  '..XXX.XX..',
  '.XXXXXXXX.',
  'XXwXXXwXXX',
  '.XXXXXXXX.',
];

// ---------- the script ----------

export const FIRE_CATCH_SOURCE = `// Fire catch: tap left, middle or right to move the sheet; jumpers move one spot per beat and must
// land on the sheet at each of the three spots. Three misses end the game.
const PATH = ${JSON.stringify(PATH)};
const SAFE_STEP = ${SAFE_STEP};
const SPOTS = ${JSON.stringify(SPOTS)}, CREW_Y = ${CREW_Y}, GROUND_Y = ${GROUND_Y}, AMBULANCE = ${JSON.stringify(AMBULANCE)};
const MODES = ${JSON.stringify(MODES)};
const TUNE = ${JSON.stringify(TUNE)};
${RNG_JS}${SEG_JS}${BEEP_JS}${FINISH_JS}${MARKS_JS}
function levelTune(level) {
  const k = Math.min(level - 1, 16);
  return { beat: Math.max(0.26, 0.62 - 0.026 * k), max: Math.min(6, 2 + Math.floor(k / 2)), chance: Math.min(0.85, 0.4 + 0.05 * k), gap: k < 3 ? 3 : k < 8 ? 2 : 1 };
}
function placeJumper(j) {
  if (!j.a) return;
  const p = PATH[j.step];
  j.a.setPosition(p.x, p.y, 1); j.a.setRotation(0, 0, p.rot); j.a.show();
}
function moveTo(st, game, spot) {
  if (st.over) return;
  spot = Math.max(0, Math.min(2, spot));
  if (spot === st.spot) return;
  st.spot = spot;
  if (st.crew) st.crew.setPosition(SPOTS[spot], CREW_Y, 0.8);
  beep(game, "move");
}
/** A new jumper may leap when there is room, a gap behind the last one, and it never reaches a spot on the same beat as another jumper. */
function canSpawn(st) {
  if (st.jumpers.length >= st.lt.max) return false;
  for (const j of st.jumpers) {
    if (j.step < st.lt.gap) return false;
    // It would reach a spot on the same beat as this one reaches another.
    if (j.step === 4 || j.step === 8 || j.step === 12) return false;
  }
  return true;
}
function spawn(st, game) {
  const a = st.pool.find((x) => !x.used);
  if (!a) return;
  a.used = true;
  const j = { step: 0, a: a.actor, slot: a };
  st.jumpers.push(j);
  placeJumper(j);
  game.note("E6", 0.04, { wave: "square", volume: 0.09 });
}
function release(st, j) {
  const i = st.jumpers.indexOf(j); if (i >= 0) st.jumpers.splice(i, 1);
  j.slot.used = false;
  if (j.a) j.a.hide();
}
function beat(st, game) {
  st.beats++;
  beep(game, "tick", st.beats % 2 ? "C6" : "G5");
  // Flames flicker on the beat.
  if (st.flameA && st.flameB) { if (st.beats % 2) { st.flameA.show(); st.flameB.hide(); } else { st.flameA.hide(); st.flameB.show(); } }
  // Everyone moves on together, then the spots are checked (at most one jumper is at a spot).
  const list = st.jumpers.slice();
  for (const j of list) { j.step++; if (j.step < SAFE_STEP) placeJumper(j); }
  let missed = false;
  for (const j of list) {
    if (j.step >= SAFE_STEP) { saved(st, game, j); continue; }
    const p = PATH[j.step];
    if (p.spot === null) continue;
    if (p.spot === st.spot) bounce(st, game, j, p);
    else { miss(st, game, j, p); missed = true; }
  }
  if (missed) return;
  if (st.rnd() < st.lt.chance && canSpawn(st)) spawn(st, game);
}
function bounce(st, game, j, p) {
  addScore(st, game, TUNE.bounce);
  beep(game, "catch", ["C6", "E6", "G6"][p.spot]);
  if (st.crew) { st.crew.setScale(1, 0.85, 1); game.wait(0.08, () => st.crew && st.crew.setScale(1)); }
  game.burst([p.x, p.y - 0.6, 2], { color: "${LCD.ink}", count: 5, speed: 1.4, shape: "square", size: 0.08 });
}
function saved(st, game, j) {
  release(st, j);
  st.saved++;
  addScore(st, game, TUNE.saved);
  beep(game, "point");
  game.popText("SAVED +" + (TUNE.saved + 3 * TUNE.bounce), [AMBULANCE[0] - 0.3, -1.4, 3], { color: "#FFFFFF", size: 0.45 });
  if (st.siren) st.siren.flash("#FFFFFF", 0.2);
  const lvl = st.startLevel + Math.floor(st.saved / TUNE.perLevel);
  if (lvl > st.level) {
    st.level = lvl; st.lt = levelTune(lvl); game.set("level", lvl);
    game.wait(0.2, () => { beep(game, "faster"); game.popText("FASTER!", [0, 6.1, 3], { color: "#FFFFFF", size: 0.55 }); });
  }
}
function miss(st, game, j, p) {
  release(st, j);
  st.misses++;
  lightMarks(game, "Miss", st.misses);
  game.set("misses", st.misses);
  if (st.hurt) { st.hurt.setPosition(p.x, GROUND_Y, 1); st.hurt.show(); }
  game.popText("OUCH!", [p.x, GROUND_Y + 1.4, 3], { color: "#FF6B5B", size: 0.6 });
  game.burst([p.x, GROUND_Y + 0.2, 2], { color: "${LCD.ink}", color2: "#FFE066", count: 14, speed: 3, shape: "star" });
  beep(game, "miss");
  game.shake(0.15, 0.3); game.vibrate(50);
  st.freeze = 1.4;
  if (st.misses >= TUNE.missesToEnd) {
    st.over = true;
    game.wait(0.6, () => beep(game, "over"));
    const best = finishRound(game, st.score, "GAME OVER", [60, 150, 300], st.saved + " saved");
    // A feed keeps no best (no saved data): no "NEW BEST!" there.
    if (best && !game.feed.mode) game.wait(1.2, () => game.popText("NEW BEST!", [0, 1.5, 3], { color: "#FFE066", size: 0.7 }));
    // In a game feed the Results screen is the feed's end of the run (settings.feed.results).
    game.wait(1.9, () => game.showScreen("Results"));
  }
}
// The feed's preview card plays itself: the sheet runs to the spot the next jumper lands on, after a
// short reaction (now and then a slow one, so someone falls and the demo looks played).
function demoStep(st, game, dt) {
  let target = null, soonest = Infinity;
  for (const j of st.jumpers) for (let s = j.step + 1; s < PATH.length; s++) {
    if (PATH[s].spot === null) continue;
    if (s - j.step < soonest) { soonest = s - j.step; target = PATH[s].spot; }
    break;
  }
  if (target === null || target === st.spot) { st.botWait = null; return; }
  if (st.botWait === null || st.botWait === undefined) st.botWait = st.rnd() < 0.03 ? 0.8 : 0.05 + st.rnd() * 0.1;
  st.botWait -= dt;
  if (st.botWait <= 0) { st.botWait = null; moveTo(st, game, target); }
}
function addScore(st, game, pts) {
  const before = st.score;
  st.score += pts;
  game.set("score", st.score);
  segShow(st.seg, st.score);
  for (const at of TUNE.clearAt) if (before < at && st.score >= at && st.misses > 0) {
    st.misses = 0; lightMarks(game, "Miss", 0); game.set("misses", 0);
    game.wait(0.2, () => { beep(game, "bonus"); game.popText("MISSES CLEARED", [0, 6.1, 3], { color: "#FFE066", size: 0.5 }); });
  }
}

behaviour("Fire catch", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed);
    st.mode = String(game.get("gameMode") || "A") === "B" ? "B" : "A";
    st.startLevel = MODES[st.mode].level; st.level = st.startLevel; st.lt = levelTune(st.level);
    st.t = 0; st.clock = 0; st.beats = 0; st.score = 0; st.misses = 0; st.saved = 0; st.spot = 1;
    st.jumpers = []; st.freeze = 0; st.ready = 1.2; st.over = false;
    st.pool = [];
    for (let i = 1; i <= TUNE.pool; i++) { const a = game.find("Jumper " + i); if (a) { a.hide(); st.pool.push({ actor: a, used: false }); } }
    st.crew = game.find("Crew"); st.hurt = game.find("Hurt"); st.siren = game.find("Ambulance");
    st.flameA = game.find("Flame a"); st.flameB = game.find("Flame b");
    if (st.crew) st.crew.setPosition(SPOTS[1], CREW_Y, 0.8);
    if (st.hurt) st.hurt.hide();
    st.seg = segInit(game, "Score", 5);
    segShow(st.seg, 0);
    lightMarks(game, "Miss", 0);
    game.set("score", 0); game.set("misses", 0); game.set("level", st.level);
    game.set("best", Number(game.get(st.mode === "B" ? "bestB" : "bestA") || 0));
    beep(game, "start");
    game.wait(0.4, () => game.popText("Tap left, middle or right", [0, -1.0, 3], { color: "#FFFFFF", size: 0.38, life: 2.2 }));
    st.core = { beat: () => beat(st, game), spawn: () => spawn(st, game), moveTo: (s) => moveTo(st, game, s) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    if (st.ready > 0) { st.ready -= dt; return; }
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    if (st.freeze > 0) { st.freeze -= dt; if (st.freeze <= 0 && st.hurt) st.hurt.hide(); else if (st.hurt) { if (Math.floor(st.freeze * 6) % 2) st.hurt.show(); else st.hurt.hide(); } return; }
    st.clock += dt;
    if (st.clock >= st.lt.beat) { st.clock -= st.lt.beat; beat(st, game); }
  },
  on: {
    pointerDown(me, game, p) {
      // In the feed's preview the demo plays: touches are the feed's (a tap on the card is Play).
      if (!p || !p.world || game.feed.mode === "preview") return;
      const x = p.world[0];
      moveTo(this, game, x < (SPOTS[0] + SPOTS[1]) / 2 ? 0 : x > (SPOTS[1] + SPOTS[2]) / 2 ? 2 : 1);
    },
    swipe(me, game, sw) { if (game.feed.mode !== "preview" && sw && Math.abs(sw.dirX) > Math.abs(sw.dirY)) moveTo(this, game, this.spot + (sw.dirX > 0 ? 1 : -1)); },
    keyDown(me, game, key) { if (game.feed.mode === "preview") return; if (key === "ArrowLeft") moveTo(this, game, this.spot - 1); if (key === "ArrowRight") moveTo(this, game, this.spot + 1); },
  },
});
`;

// ---------- the project ----------

const BODY = '#E4572E', TRIM = '#FFF1D0';
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#FFE6D8', panel: 'rgba(96,26,10,0.92)', gold: '#FFD23C' };
const PX = 0.12;

function scenery(): SceneObject[] {
  const P = LCD.print, top = SCREEN.cy + SCREEN.h / 2;
  const out: SceneObject[] = [];
  const s = (n: string, x: number, y: number, w: number, h: number, c: string, z = -2.6) => { const q = quad(n, [x, y, z], w, h, c, { ignoreTaps: true }); out.push(q); return q; };
  s('Score strip', 0, top - 0.75, SCREEN.w, 1.5, '#C3CCB5', -2.9);
  // Sky smoke clouds.
  s('Smoke 1', -2.4, 5.9, 1.6, 0.5, '#C2CAB5', -2.85); s('Smoke 2', -1.4, 6.3, 1.2, 0.4, '#C2CAB5', -2.85); s('Smoke 3', -0.3, 5.7, 0.9, 0.3, '#C2CAB5', -2.85);
  // The burning house on the left, its windows and the open top window.
  s('House', -3.65, -0.6, 1.5, 10.6, '#AEB7A0', -2.8);
  s('House roof', -3.65, 4.85, 1.8, 0.2, LCD.ink2, -2.7);
  for (let i = 0; i < 5; i++) s(`House window ${i + 1}`, -3.65, 2.8 - i * 1.6, 0.7, 0.8, P, -2.75);
  s('Top window', WINDOW[0] + 0.05, WINDOW[1] - 0.15, 0.9, 1.0, '#9AA38D', -2.75);
  // The street and the kerb.
  s('Street', 0, GROUND_Y - 0.3, SCREEN.w, 1.6, '#C2CAB5', -2.9);
  s('Kerb', 0, GROUND_Y + 0.45, SCREEN.w, 0.08, LCD.ink2, -2.7);
  // A hydrant, printed.
  s('Hydrant', -1.5, GROUND_Y + 0.85, 0.3, 0.6, P, -2.7); s('Hydrant cap', -1.5, GROUND_Y + 1.2, 0.42, 0.12, P, -2.7);
  return out;
}

function caseLook() {
  return caseParts({ body: BODY, trim: TRIM, title: 'FIRE CATCH', sub: 'GAME A · GAME B · TIME', lcd: { cx: SCREEN.cx, cy: SCREEN.cy, w: SCREEN.w, h: SCREEN.h }, glint: [3.0, 4.6] });
}

/** Ghosts of every spot a jumper and the crew can be in, printed faintly on the LCD. */
function ghosts(): SceneObject[] {
  const out: SceneObject[] = [];
  PATH.forEach((p, i) => { const g = pixelArt(`Jumper ghost ${i + 1}`, JUMPER, PX, [p.x, p.y, -1], GHOST); g[0].rotation = [0, 0, p.rot]; out.push(...g); });
  SPOTS.forEach((x, i) => out.push(...pixelArt(`Crew ghost ${i + 1}`, CREW, 0.095, [x, CREW_Y, -1], GHOST)));
  out.push(...pixelArt('Hurt ghost', HURT, PX, [SPOTS[1], GROUND_Y, -1], GHOST));
  return out;
}

export function fireCatchProject(): Project {
  const p = newProject('Fire Catch', '2d');
  p.example = 'firecatch';
  p.settings.ui = { theme: 'retro', primary: '#E4572E', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(96,26,10,0.92)', radius: 0 };
  p.variables = classicVariables([newVariable('misses', 0), newVariable('level', 1)]);

  const script = newScript('Fire catch', 'developer', FIRE_CATCH_SOURCE);
  script.steps = [
    'Everything moves on one beat (the tick): jumpers leave the top window, fall, bounce three times left to right and drop into the ambulance.',
    'Tap the left, middle or right of the screen (or swipe, or the arrow keys) to run the jumping sheet to that spot.',
    'A jumper reaching a spot where the sheet is not is a miss (the game stops for a moment); three misses end the game. Misses are wiped at 200 and 500 points.',
    'A bounce is a point, a jumper in the ambulance two more. Every six saved the beat gets faster and more people jump; new jumpers never reach two spots on the same beat.',
  ];
  script.settings = [{ key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  const hud = playHud('Fire HUD', COLORS);
  // A game feed keeps no saved best: the BEST line shows outside a feed only.
  for (const e of hud.elements) if (e.text === 'BEST {best}') e.showWhen = { name: 'feedMode', op: 'eq', value: '' };
  const pause = classicPause(COLORS);
  const results = classicResults(COLORS);
  const menuScr = menuScreen({
    title: 'FIRE CATCH', tagline: 'Bounce them to safety!', modeA: 'Slow beat', modeB: 'Fast beat, more jumpers',
    howTo: ['Tap left, middle or right to move the sheet', 'Bounce every jumper three times to the ambulance', 'Three misses and the game is over'],
  }, COLORS);
  p.screens = [hud, pause, results, menuScr];

  const play = flatScene('Play', BODY, ORTHO);
  play.about = 'The pocket game: the burning house, ghost spots for every jumper position, the crew with the sheet, the ambulance. The Fire catch script runs the beat.';
  play.hud = [hud.id];
  const status = () => statusRow(SCREEN.cy + SCREEN.h / 2 - 0.75, null);
  const lit: SceneObject[] = [
    ...pixelArt('Crew', CREW, 0.095, [SPOTS[1], CREW_Y, 0.8], INK, { about: 'The firefighters with the jumping sheet. The script moves them between the three spots.' }),
    ...pixelArt('Ambulance', AMB, 0.14, [AMBULANCE[0] + 0.05, AMBULANCE[1] - 0.75, 0.5], INK, { about: 'The ambulance: jumpers end up inside.' }),
    ...pixelArt('Flame a', FLAME_A, 0.13, [WINDOW[0] + 0.1, WINDOW[1] + 1.0, 0.5], INK),
    ...pixelArt('Flame b', FLAME_B, 0.13, [WINDOW[0] + 0.1, WINDOW[1] + 1.0, 0.5], INK, { visible: false }),
    ...pixelArt('Flame low', FLAME_B, 0.1, [-3.65, 1.25, 0.5], INK),
    ...pixelArt('Hurt', HURT, PX, [SPOTS[1], GROUND_Y, 1], INK, { visible: false, about: 'A jumper who missed the sheet (blinks while the game waits).' }),
  ];
  for (let i = 1; i <= TUNE.pool; i++) lit.push(...pixelArt(`Jumper ${i}`, JUMPER, PX, [PATH[0].x, PATH[0].y, 1], INK, { visible: false, about: i === 1 ? 'Jumpers: a pool of lit figures the script moves from spot to spot.' : undefined }));
  const ctrl = newObject('group', 'Fire', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Fire catch script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  play.objects.push(...caseLook(), ...scenery(), ...status(), ...ghosts(), ...lit, ...grille(3.3, -8.9), ctrl);
  play.rules = [
    rule('Save the best', 'score', [when('varChanged', { name: 'bestA' })], [act('save')], 'A new best in Game A is saved on the device.'),
    rule('Save the best B', 'score', [when('varChanged', { name: 'bestB' })], [act('save')], 'A new best in Game B is saved on the device.'),
  ];

  const menu = flatScene('Menu', BODY, ORTHO);
  menu.about = 'The title: the pocket game with jumpers in the air.';
  menu.hud = [menuScr.id];
  const still: SceneObject[] = [
    ...pixelArt('Menu crew', CREW, 0.095, [SPOTS[0], CREW_Y, 0.8], INK),
    ...pixelArt('Menu ambulance', AMB, 0.14, [AMBULANCE[0] + 0.05, AMBULANCE[1] - 0.75, 0.5], INK),
    ...pixelArt('Menu flame', FLAME_A, 0.13, [WINDOW[0] + 0.1, WINDOW[1] + 1.0, 0.5], INK),
  ];
  for (const k of [2, 6, 10]) { const j = pixelArt(`Menu jumper ${k}`, JUMPER, PX, [PATH[k].x, PATH[k].y, 1], INK); j[0].rotation = [0, 0, PATH[k].rot]; still.push(...j); }
  menu.objects.push(...caseLook(), ...scenery(), ...status(), ...ghosts(), ...still, ...grille(3.3, -8.9));
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}

