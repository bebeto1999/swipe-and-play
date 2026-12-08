/**
 * Egg Basket: a pocket LCD game in portrait, in the spirit of the classic egg-catching handhelds. Four
 * hens sit at the top of four chutes, two on each side, one above the other. Their eggs roll down the
 * chutes one notch per beat; the farmer in the middle holds the basket at one of the four chute ends:
 * tap the quarter of the screen (top left, bottom left, top right, bottom right) to move it there. An
 * egg that drops where the basket is not breaks on the floor and the chick runs off: a miss, three
 * misses end the game (wiped at 200 and 500 points). The beat speeds up and more eggs roll at once
 * every ten catches. Game A starts slow; Game B starts fast with busier hens.
 *
 * Built like the other classic games: ghosts for every egg notch and basket position printed on the
 * LCD, a pool of lit eggs moved by the "Egg basket" developer script, screens and rules as usual.
 */
import { newBehaviour, newObject, newProject, newScript, newVariable } from '../../core/defaults';
import type { Project, SceneObject } from '../../core/schema';
import { act, flatScene, quad, rule, when, type ScreenColors } from '../arcadekit';
import {
  BEEP_JS, FINISH_JS, LCD, MARKS_JS, ORTHO, RNG_JS, SEG_JS, caseParts, classicPause, classicResults, classicVariables, grille,
  menuScreen, mirror, pixelArt, playHud, statusRow,
} from './common';

export const SCREEN = { cx: 0, cy: 0.6, w: 8.6, h: 14.4 };
/** Chutes: 0 top left, 1 bottom left, 2 top right, 3 bottom right. Start (outer, high) and end (inner, low) of the egg path. */
export const CHUTES = [
  { name: 'top left', from: [-3.75, 4.1], to: [-1.95, 2.7], side: -1, top: true },
  { name: 'bottom left', from: [-3.75, 0.5], to: [-1.95, -0.9], side: -1, top: false },
  { name: 'top right', from: [3.75, 4.1], to: [1.95, 2.7], side: 1, top: true },
  { name: 'bottom right', from: [3.75, 0.5], to: [1.95, -0.9], side: 1, top: false },
] as const;
/** Notches an egg rolls through (the last one is the drop, where the basket must be). */
export const NOTCHES = 5;
/** Where the basket catches at each chute end. */
export const CATCH = CHUTES.map((c) => [c.to[0] + c.side * -0.4, c.to[1] - 0.7] as [number, number]);
export const FLOOR_Y = -5.6;
export const FARMER: [number, number] = [0, 0];

/** Egg positions: per chute, NOTCHES points from the hen down to the end of the chute. */
export const EGG_AT = CHUTES.map((c) => Array.from({ length: NOTCHES }, (_, i) => {
  const t = i / (NOTCHES - 1);
  return [Math.round((c.from[0] + (c.to[0] - c.from[0]) * t) * 100) / 100, Math.round((c.from[1] + (c.to[1] - c.from[1]) * t + 0.32) * 100) / 100] as [number, number];
}));

export const MODES = { A: { level: 1 }, B: { level: 6 } } as const;
export const TUNE = { perLevel: 10, catchPoints: 1, missesToEnd: 3, clearAt: [200, 500], pool: 10 };

/** Seconds per beat, chance a hen lays on a beat, eggs rolling at once. */
export function levelTune(level: number) {
  const k = Math.min(level - 1, 16);
  return { beat: Math.max(0.24, 0.6 - 0.024 * k), chance: Math.min(0.9, 0.42 + 0.045 * k), max: Math.min(8, 2 + Math.floor(k * 0.6)) };
}

// ---------- pixel art ----------

const INK = { X: LCD.ink, w: LCD.bg, o: LCD.ghost };
const GHOST = { X: LCD.ghost, w: LCD.ghost, o: LCD.ghost };

const HEN = [
  '...XX.......',
  '..XwXX......',
  'XXXXXX......',
  '..XXXXXXXX.X',
  '.XXXXXXXXXXX',
  '..XXwXwXXXX.',
  '...XXXXXXX..',
  '....X..X....',
  '...XX.XX....',
];
const EGG = [
  '.XXX.',
  'XwwXX',
  'XwwwX',
  'XwwwX',
  '.XXX.',
];
const BROKEN = [
  '.X.X...X.X.',
  'XX.XX.XX.XX',
  'XXXXXXXXXXX',
  '.XXXXXXXXX.',
];
const CHICK = [
  '..XX.',
  '.XwXX',
  'XXXX.',
  '.XXX.',
  '.X.X.',
];
const FARMER_ART = [
  '...XXXXXX...',
  '.XXXXXXXXXX.',
  '...XwwwwX...',
  '...XwXXwX...',
  '...XwwwwX...',
  '....XXXX....',
  '..XXXXXXXX..',
  '.XXXXXXXXXX.',
  '.XXXwwwwXXX.',
  '.XXXwwwwXXX.',
  '..XXXXXXXX..',
  '..XXX..XXX..',
  '..XX....XX..',
  '.XXX....XXX.',
];
const BASKET = [
  'X..........X',
  '.X........X.',
  'XXXXXXXXXXXX',
  'XwXwXwXwXwXX',
  '.XXXXXXXXXX.',
  '..XXXXXXXX..',
];

// ---------- the script ----------

export const EGG_BASKET_SOURCE = `// Egg basket: tap a quarter of the screen to hold the basket at that chute; eggs roll one notch per
// beat and drop at the end. Three broken eggs end the game.
const EGG_AT = ${JSON.stringify(EGG_AT)};
const CATCH = ${JSON.stringify(CATCH)}, FLOOR_Y = ${FLOOR_Y}, NOTCHES = ${NOTCHES};
const SPLIT_Y = ${(CATCH[0][1] + CATCH[1][1]) / 2};
const MODES = ${JSON.stringify(MODES)};
const TUNE = ${JSON.stringify(TUNE)};
${RNG_JS}${SEG_JS}${BEEP_JS}${FINISH_JS}${MARKS_JS}
function levelTune(level) {
  const k = Math.min(level - 1, 16);
  return { beat: Math.max(0.24, 0.6 - 0.024 * k), chance: Math.min(0.9, 0.42 + 0.045 * k), max: Math.min(8, 2 + Math.floor(k * 0.6)) };
}
function holdAt(st, game, c) {
  if (st.over) return;
  c = Math.max(0, Math.min(3, c));
  if (c === st.at) return;
  st.at = c;
  for (let i = 0; i < 4; i++) { const b = st.baskets[i]; if (b) { if (i === c) b.show(); else b.hide(); } }
  beep(game, "move");
}
function placeEgg(e) {
  if (!e.a) return;
  const p = EGG_AT[e.chute][e.notch];
  e.a.setPosition(p[0], p[1], 1); e.a.setRotation(0, 0, -e.notch * 90 * (e.chute < 2 ? 1 : -1)); e.a.show();
}
function lay(st, game) {
  if (st.eggs.length >= st.lt.max) return;
  const free = [0, 1, 2, 3].filter((c) => !st.eggs.some((e) => e.chute === c && e.notch < 2));
  if (!free.length) return;
  const chute = free[Math.floor(st.rnd() * free.length)];
  const slot = st.pool.find((x) => !x.used);
  if (!slot) return;
  slot.used = true;
  const e = { chute, notch: 0, a: slot.actor, slot };
  st.eggs.push(e);
  placeEgg(e);
  const hen = st.hens[chute];
  if (hen) { hen.setScale(1.12, 0.9, 1); game.wait(0.12, () => hen.setScale(1)); }
  game.note(["G5", "E5", "A5", "F5"][chute], 0.04, { wave: "square", volume: 0.08 });
}
function release(st, e) {
  const i = st.eggs.indexOf(e); if (i >= 0) st.eggs.splice(i, 1);
  e.slot.used = false;
  if (e.a) e.a.hide();
}
function beat(st, game) {
  st.beats++;
  beep(game, "tick", st.beats % 2 ? "C6" : "G5");
  // Every egg rolls on a notch; the ones past the end drop.
  const list = st.eggs.slice();
  let missed = false;
  for (const e of list) {
    e.notch++;
    if (e.notch < NOTCHES) { placeEgg(e); continue; }
    release(st, e);
    if (e.chute === st.at) caught(st, game, e); else { broke(st, game, e); missed = true; }
  }
  if (missed || st.over) return;
  if (st.rnd() < st.lt.chance) lay(st, game);
}
function caught(st, game, e) {
  const before = st.score;
  st.score += TUNE.catchPoints; st.caught++;
  game.set("score", st.score);
  segShow(st.seg, st.score);
  beep(game, "catch", ["E6", "C6", "G6", "D6"][e.chute]);
  const b = st.baskets[e.chute];
  if (b) { b.setScale(1.1, 0.85, 1); game.wait(0.1, () => b.setScale(1)); }
  if (st.caught % 10 === 0) game.popText(String(st.caught) + " EGGS!", [CATCH[e.chute][0], CATCH[e.chute][1] + 1.2, 3], { color: "#FFFFFF", size: 0.45 });
  for (const at of TUNE.clearAt) if (before < at && st.score >= at && st.misses > 0) {
    st.misses = 0; lightMarks(game, "Miss", 0); game.set("misses", 0);
    game.wait(0.2, () => { beep(game, "bonus"); game.popText("MISSES CLEARED", [0, 6.1, 3], { color: "#FFE066", size: 0.5 }); });
  }
  const lvl = st.startLevel + Math.floor(st.caught / TUNE.perLevel);
  if (lvl > st.level) {
    st.level = lvl; st.lt = levelTune(lvl); game.set("level", lvl);
    game.wait(0.2, () => { beep(game, "faster"); game.popText("FASTER!", [0, 6.1, 3], { color: "#FFFFFF", size: 0.55 }); });
  }
}
// The feed's preview card plays itself: the basket goes to the chute of the egg nearest its drop,
// after a short reaction (now and then a slow one, so an egg breaks and the demo looks played).
function demoStep(st, game, dt) {
  let lead = null;
  for (const e of st.eggs) if (!lead || e.notch > lead.notch) lead = e;
  if (!lead || lead.chute === st.at) { st.botWait = null; return; }
  if (st.botWait === null || st.botWait === undefined) st.botWait = st.rnd() < 0.03 ? 0.8 : 0.05 + st.rnd() * 0.1;
  st.botWait -= dt;
  if (st.botWait <= 0) { st.botWait = null; holdAt(st, game, lead.chute); }
}
function broke(st, game, e) {
  st.misses++;
  lightMarks(game, "Miss", st.misses);
  game.set("misses", st.misses);
  const x = CATCH[e.chute][0] * 1.15, side = e.chute < 2 ? -1 : 1;
  if (st.broken) { st.broken.setPosition(x, FLOOR_Y, 1); st.broken.show(); }
  if (st.chick) {
    st.chick.setPosition(x, FLOOR_Y + 0.15, 1.1); st.chick.show();
    game.tween(st.chick, { position: [side * 4.8, FLOOR_Y + 0.15, 1.1] }, 1.3, { ease: "linear" });
  }
  game.popText("CRACK!", [x, FLOOR_Y + 1.3, 3], { color: "#FF6B5B", size: 0.55 });
  game.burst([x, FLOOR_Y + 0.2, 2], { color: "${LCD.ink}", color2: "#FFE066", count: 12, speed: 2.6, shape: "dot" });
  beep(game, "miss");
  game.shake(0.12, 0.25); game.vibrate(45);
  st.freeze = 1.4;
  if (st.misses >= TUNE.missesToEnd) {
    st.over = true;
    game.wait(0.6, () => beep(game, "over"));
    const best = finishRound(game, st.score, "GAME OVER", [60, 150, 300], st.caught + " eggs caught");
    // A feed keeps no best (no saved data): no "NEW BEST!" there.
    if (best && !game.feed.mode) game.wait(1.2, () => game.popText("NEW BEST!", [0, 1.5, 3], { color: "#FFE066", size: 0.7 }));
    // In a game feed the Results screen is the feed's end of the run (settings.feed.results).
    game.wait(1.9, () => game.showScreen("Results"));
  }
}

behaviour("Egg basket", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed);
    st.mode = String(game.get("gameMode") || "A") === "B" ? "B" : "A";
    st.startLevel = MODES[st.mode].level; st.level = st.startLevel; st.lt = levelTune(st.level);
    st.clock = 0; st.beats = 0; st.score = 0; st.misses = 0; st.caught = 0; st.at = -1;
    st.eggs = []; st.freeze = 0; st.ready = 1.2; st.over = false;
    st.pool = [];
    for (let i = 1; i <= TUNE.pool; i++) { const a = game.find("Egg " + i); if (a) { a.hide(); st.pool.push({ actor: a, used: false }); } }
    st.baskets = [1, 2, 3, 4].map((i) => game.find("Basket " + i));
    st.hens = [1, 2, 3, 4].map((i) => game.find("Hen " + i));
    st.broken = game.find("Broken egg"); st.chick = game.find("Chick");
    if (st.broken) st.broken.hide(); if (st.chick) st.chick.hide();
    holdAt(st, game, 0);
    st.seg = segInit(game, "Score", 5);
    segShow(st.seg, 0);
    lightMarks(game, "Miss", 0);
    game.set("score", 0); game.set("misses", 0); game.set("level", st.level);
    game.set("best", Number(game.get(st.mode === "B" ? "bestB" : "bestA") || 0));
    beep(game, "start");
    game.wait(0.4, () => game.popText("Tap a corner to move the basket", [0, -4.3, 3], { color: "#FFFFFF", size: 0.34, life: 2.2 }));
    st.core = { beat: () => beat(st, game), lay: () => lay(st, game), holdAt: (c) => holdAt(st, game, c) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    if (st.ready > 0) { st.ready -= dt; return; }
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    if (st.freeze > 0) {
      st.freeze -= dt;
      if (st.broken) { if (st.freeze <= 0) st.broken.hide(); else if (Math.floor(st.freeze * 6) % 2) st.broken.show(); else st.broken.hide(); }
      if (st.freeze <= 0 && st.chick) st.chick.hide();
      return;
    }
    st.clock += dt;
    if (st.clock >= st.lt.beat) { st.clock -= st.lt.beat; beat(st, game); }
  },
  on: {
    pointerDown(me, game, p) {
      // In the feed's preview the demo plays: touches are the feed's (a tap on the card is Play).
      if (!p || !p.world || game.feed.mode === "preview") return;
      const left = p.world[0] < 0, top = p.world[1] > SPLIT_Y;
      holdAt(this, game, left ? (top ? 0 : 1) : (top ? 2 : 3));
    },
    keyDown(me, game, key) {
      if (game.feed.mode === "preview") return;
      const k = String(key).toLowerCase();
      const map = { q: 0, a: 1, p: 2, l: 3, "7": 0, "1": 1, "9": 2, "3": 3 };
      if (map[k] !== undefined) holdAt(this, game, map[k]);
    },
  },
});
`;

// ---------- the project ----------

const BODY = '#2A9D8F', TRIM = '#FFF3C4';
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE066', dim: '#D8F3EF', panel: 'rgba(12,60,54,0.92)', gold: '#FFD23C' };
const EGG_PX = 0.1, HEN_PX = 0.13, BASKET_PX = 0.11;

/** The basket at a chute end, with the farmer's arm reaching to it. */
function basketPose(name: string, i: number, colors: Record<string, string>, z: number, visible = true): SceneObject[] {
  const [cx, cy] = CATCH[i];
  const parts = pixelArt(name, BASKET, BASKET_PX, [cx, cy, z], colors, { visible });
  // Arm: from the shoulder to the basket handle.
  const sx = FARMER[0] + Math.sign(cx) * 0.6, sy = FARMER[1] + 0.25;
  const hx = cx - Math.sign(cx) * 0.45, hy = cy + 0.1;
  const len = Math.hypot(hx - sx, hy - sy), ang = Math.atan2(hy - sy, hx - sx) * 180 / Math.PI;
  parts.push(quad(`${name} arm`, [Math.round(((sx + hx) / 2 - cx) * 1000) / 1000, Math.round(((sy + hy) / 2 - cy) * 1000) / 1000, 0], Math.round(len * 1000) / 1000, 0.18, colors.X, { parent: parts[0].id, rot: Math.round(ang * 10) / 10, ignoreTaps: true }));
  return parts;
}

function scenery(): SceneObject[] {
  const P = LCD.print, top = SCREEN.cy + SCREEN.h / 2;
  const out: SceneObject[] = [];
  const s = (n: string, x: number, y: number, w: number, h: number, c: string, z = -2.6, rot = 0) => { const q = quad(n, [x, y, z], w, h, c, { ignoreTaps: true, ...(rot ? { rot } : {}) }); out.push(q); return q; };
  s('Score strip', 0, top - 0.75, SCREEN.w, 1.5, '#C3CCB5', -2.9);
  // The barn wall: planks.
  for (let i = 0; i < 6; i++) s(`Plank ${i + 1}`, -3.6 + i * 1.44, 0.4, 0.04, 10.2, '#C1C9B3', -2.85);
  // The chutes: sloped boards under the egg paths, a hen box at the top of each.
  CHUTES.forEach((c, i) => {
    const [x0, y0] = c.from, [x1, y1] = c.to;
    const len = Math.hypot(x1 - x0, y1 - y0) + 0.7, ang = Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI;
    s(`Chute ${i + 1}`, (x0 + x1) / 2, (y0 + y1) / 2 - 0.08, len, 0.14, LCD.ink2, -2.4, ang > 90 ? ang - 180 : ang < -90 ? ang + 180 : ang);
    s(`Hen box ${i + 1}`, c.side * 3.85, y0 + 0.75, 1.1, 0.12, LCD.ink2, -2.4);
    s(`Hen straw ${i + 1}`, c.side * 3.85, y0 + 0.86, 0.95, 0.1, P, -2.45);
  });
  // The floor.
  s('Floor', 0, FLOOR_Y - 0.55, SCREEN.w, 1.0, '#C2CAB5', -2.9);
  s('Floor line', 0, FLOOR_Y - 0.05, SCREEN.w, 0.07, LCD.ink2, -2.7);
  // Straw bales by the wall.
  s('Bale left', -3.5, FLOOR_Y + 0.5, 1.2, 0.9, P, -2.7); s('Bale right', 3.5, FLOOR_Y + 0.5, 1.2, 0.9, P, -2.7);
  // The crates the farmer stands on.
  const feet = FARMER[1] - 1.05;
  for (let i = 0; i < 3; i++) {
    const h = (feet - FLOOR_Y) / 3, y = FLOOR_Y + h * (i + 0.5);
    s(`Crate ${i + 1}`, 0, y, 1.9 - i * 0.2, h - 0.08, P, -2.7);
    s(`Crate ${i + 1} slat`, 0, y, 1.9 - i * 0.2, 0.07, '#A9B39B', -2.65);
  }
  return out;
}

function ghosts(): SceneObject[] {
  const out: SceneObject[] = [];
  EGG_AT.forEach((list, c) => list.forEach(([x, y], n) => {
    const g = pixelArt(`Egg ghost ${c + 1}-${n + 1}`, EGG, EGG_PX, [x, y, -1], GHOST);
    g[0].rotation = [0, 0, -n * 90 * (c < 2 ? 1 : -1)];
    out.push(...g);
  }));
  for (let i = 0; i < 4; i++) out.push(...basketPose(`Basket ghost ${i + 1}`, i, GHOST, -1));
  out.push(...pixelArt('Broken ghost', BROKEN, 0.12, [CATCH[0][0] * 1.15, FLOOR_Y, -1], GHOST), ...pixelArt('Broken ghost 2', BROKEN, 0.12, [CATCH[2][0] * 1.15, FLOOR_Y, -1], GHOST));
  return out;
}

function hens(prefix: string): SceneObject[] {
  const out: SceneObject[] = [];
  CHUTES.forEach((c, i) => out.push(...pixelArt(`${prefix} ${i + 1}`, c.side < 0 ? HEN : mirror(HEN), HEN_PX, [c.side * 3.55, c.from[1] + 0.9, 0.5], INK, { anchor: 'bottom', about: i === 0 ? 'A hen: it ruffles when it lays an egg.' : undefined })));
  return out;
}

function caseLook() {
  return caseParts({ body: BODY, trim: TRIM, title: 'EGG BASKET', sub: 'GAME A · GAME B · TIME', lcd: { cx: SCREEN.cx, cy: SCREEN.cy, w: SCREEN.w, h: SCREEN.h }, glint: [0.4, -4.4] });
}

export function eggBasketProject(): Project {
  const p = newProject('Egg Basket', '2d');
  p.example = 'eggbasket';
  p.settings.ui = { theme: 'retro', primary: '#2A9D8F', accent: '#FFE066', text: '#FFFFFF', panel: 'rgba(12,60,54,0.92)', radius: 0 };
  p.variables = classicVariables([newVariable('misses', 0), newVariable('level', 1)]);

  const script = newScript('Egg basket', 'developer', EGG_BASKET_SOURCE);
  script.steps = [
    'Four hens sit over four chutes (two each side, one above the other). On each beat a hen may lay; every egg rolls one notch down its chute.',
    'Tap a quarter of the screen (top left, bottom left, top right, bottom right) to hold the basket at that chute end. An egg past the last notch drops: into the basket (a point) or onto the floor.',
    'A broken egg is a miss (a chick runs off, the game waits a moment); three misses end the game. Misses are wiped at 200 and 500 points.',
    'Every ten eggs the beat is faster and more eggs roll at once. Eggs all roll at one speed, so two never drop on the same beat.',
  ];
  script.settings = [{ key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  const hud = playHud('Egg HUD', COLORS);
  // A game feed keeps no saved best: the BEST line shows outside a feed only.
  for (const e of hud.elements) if (e.text === 'BEST {best}') e.showWhen = { name: 'feedMode', op: 'eq', value: '' };
  const pause = classicPause(COLORS);
  const results = classicResults(COLORS);
  const menuScr = menuScreen({
    title: 'EGG BASKET', tagline: "Don't let them crack!", modeA: 'Slow beat', modeB: 'Fast beat, busy hens',
    howTo: ['Tap a corner: the basket goes to that chute', 'Catch every egg as it rolls off the end', 'Three broken eggs and the game is over'],
  }, COLORS);
  p.screens = [hud, pause, results, menuScr];

  const play = flatScene('Play', BODY, ORTHO);
  play.about = 'The pocket game: the hen house, four chutes with ghost notches, the farmer with the basket. The Egg basket script runs the beat.';
  play.hud = [hud.id];
  const status = () => statusRow(SCREEN.cy + SCREEN.h / 2 - 0.75, null);
  const lit: SceneObject[] = [
    ...pixelArt('Farmer', FARMER_ART, 0.15, [FARMER[0], FARMER[1], 0.6], INK, { about: 'The farmer in the middle.' }),
    ...hens('Hen'),
    ...pixelArt('Broken egg', BROKEN, 0.12, [CATCH[0][0] * 1.15, FLOOR_Y, 1], INK, { visible: false, about: 'A broken egg on the floor (blinks while the game waits).' }),
    ...pixelArt('Chick', CHICK, 0.12, [CATCH[0][0], FLOOR_Y + 0.15, 1.1], INK, { visible: false, about: 'The chick that runs off after a broken egg.' }),
  ];
  for (let i = 0; i < 4; i++) lit.push(...basketPose(`Basket ${i + 1}`, i, INK, 0.7, i === 0));
  for (let i = 1; i <= TUNE.pool; i++) lit.push(...pixelArt(`Egg ${i}`, EGG, EGG_PX, [EGG_AT[0][0][0], EGG_AT[0][0][1], 1], INK, { visible: false, about: i === 1 ? 'Eggs: a pool of lit eggs the script rolls notch by notch.' : undefined }));
  const ctrl = newObject('group', 'Hen house', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Egg basket script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  play.objects.push(...caseLook(), ...scenery(), ...status(), ...ghosts(), ...lit, ...grille(3.3, -8.9), ctrl);
  play.rules = [
    rule('Save the best', 'score', [when('varChanged', { name: 'bestA' })], [act('save')], 'A new best in Game A is saved on the device.'),
    rule('Save the best B', 'score', [when('varChanged', { name: 'bestB' })], [act('save')], 'A new best in Game B is saved on the device.'),
  ];

  const menu = flatScene('Menu', BODY, ORTHO);
  menu.about = 'The title: the hen house with eggs on their way.';
  menu.hud = [menuScr.id];
  const still: SceneObject[] = [
    ...pixelArt('Menu farmer', FARMER_ART, 0.15, [FARMER[0], FARMER[1], 0.6], INK),
    ...hens('Menu hen'),
    ...basketPose('Menu basket', 2, INK, 0.7),
  ];
  for (const [c, n] of [[0, 1], [2, 3], [3, 0], [1, 4]]) { const e = pixelArt(`Menu egg ${c}-${n}`, EGG, EGG_PX, [EGG_AT[c][n][0], EGG_AT[c][n][1], 1], INK); e[0].rotation = [0, 0, -n * 90 * (c < 2 ? 1 : -1)]; still.push(...e); }
  menu.objects.push(...caseLook(), ...scenery(), ...status(), ...ghosts(), ...still, ...grille(3.3, -8.9));
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
