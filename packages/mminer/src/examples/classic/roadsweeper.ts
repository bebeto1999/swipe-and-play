/**
 * Road Sweeper: a pocket LCD game in portrait. Cars drive left and right along two lanes (Game A) or
 * three (Game B); litter, banana peels and oil drop from them and potholes crack open. You are the
 * road sweeper on the pavement: tap (or drag to) a spot on the road and he steps out cell by cell,
 * sweeps it clean (oil and potholes take two sweeps) and hops back to the kerb. A car that hits him
 * squashes him flat (a life); a car that drives over mess skids (a miss, three misses cost a life).
 * Cleans in quick succession build a combo, a golden coin drops now and then, and the road gets
 * busier and faster the more you clean. Misses are wiped at 300 and 800 points.
 *
 * Built like the other examples: the case, the LCD scenery and the figures are plain quads (pixel
 * art, shared/classic look in common.ts), cars and mess are hidden templates, one developer script
 * ("Road sweeper") runs the game, screens for the menu, HUD, pause and results, rules save the best.
 */
import { newBehaviour, newObject, newProject, newScript, newVariable } from '../../core/defaults';
import type { Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, words, type ScreenColors } from '../arcadekit';
import {
  BEEP_JS, FINISH_JS, LCD, ORTHO, RNG_JS, SEG_JS, caseParts, classicPause, classicResults, classicVariables, grille,
  menuScreen, mirror, pixelArt, playHud, statusRow, template,
} from './common';

// ---------- the board ----------

/** Column centres (x) the sweeper and the mess snap to. */
export const COLS = [-3.4, -1.7, 0, 1.7, 3.4];
/** Lane centres (y), lane 1 nearest the pavement; row 0 is the pavement. */
export const LANE_Y = [-1.1, 1.5, 4.1];
export const HOME_Y = -4.05;
export const LANE_H = 2.6;
/** Driving direction per lane (+1 = to the right). */
export const LANE_DIR = [-1, 1, -1];
/** The LCD (centre, size) and the x where cars disappear under the bezel. */
export const SCREEN = { cx: 0, cy: 0.6, w: 8.6, h: 14.4 };
export const EDGE = 4.3;

/** Mess kinds: sweeps needed, points (before the combo), spawn weight. */
export const MESS = {
  litter: { sweeps: 1, points: 10, weight: 4 },
  banana: { sweeps: 1, points: 15, weight: 3 },
  oil: { sweeps: 2, points: 20, weight: 2 },
  pothole: { sweeps: 2, points: 25, weight: 2 },
  coin: { sweeps: 0, points: 50, weight: 0 },
} as const;

/** Difficulty per mode: lanes, first level, seconds of warning a new mess gets before a car reaches it. */
export const MODES = {
  A: { lanes: 2, level: 1, grace: 3.0 },
  B: { lanes: 3, level: 2, grace: 2.6 },
} as const;
/** Cleans per level; seconds per sweeper step; seconds per sweep; combo window; lives; misses per life. */
export const TUNE = { perLevel: 10, step: 0.12, sweep: 0.3, comboWindow: 3, lives: 3, missesPerLife: 3, maxMess: 6, clearAt: [300, 800] };

/** Speed (m/s) of the cars at a level, the gap between cars in a lane (s) and the seconds between new mess. */
export function levelTune(level: number) {
  const k = Math.min(level - 1, 12);
  return { speed: 2.5 * (1 + 0.075 * k), gapMin: Math.max(1.3, 2.4 - 0.1 * k), gapMax: Math.max(2.4, 4.2 - 0.16 * k), mess: Math.max(1.15, 2.9 - 0.13 * k), grace: Math.max(1.5, 3.0 - 0.12 * k) };
}

// ---------- pixel art ----------

const PX = 0.16;
const INK = { X: LCD.ink, w: LCD.bg, o: LCD.ghost };

const CAR_HATCH = [
  '.....XXXXXXXX.......',
  '....XwwwXwwwwX......',
  '...XwwwwXwwwwwX.....',
  '.XXXXXXXXXXXXXXXXX..',
  'XXXXXXXXXXXXXXXXXXXX',
  'XwXXXXXXXXXXXXXXXXww',
  'XXXXXXXXXXXXXXXXXXXX',
  '.XXXwwXXXXXXXXwwXXX.',
  '...XwwX......XwwX...',
  '....XX........XX....',
];
const CAR_VAN = [
  '.XXXXXXXXXXXXXX.....',
  '.XXXXXXXXXXXXXwX....',
  '.XXXXXXXXXXXXXwwX...',
  '.XXXXXXXXXXXXXwwwX..',
  'XXXXXXXXXXXXXXXXXXX.',
  'XwXXXXXXXXXXXXXXXXXX',
  'XXXXXXXXXXXXXXXXXXww',
  'XXXwwXXXXXXXXXwwXXXX',
  '..XwwX.......XwwX...',
  '...XX.........XX....',
];
const CAR_TRUCK = [
  'XXXXXXXXXXXXXXXX........',
  'XwwwwwwwwwwwwwwX.XXXX...',
  'XwwwwwwwwwwwwwwX.XwwwX..',
  'XwwwwwwwwwwwwwwX.XwwwwX.',
  'XXXXXXXXXXXXXXXX.XXXXXXX',
  'XXXXXXXXXXXXXXXXXXXXXXXX',
  'XXXXXXXXXXXXXXXXXXXXXXww',
  'XXwwXXwwXXXXXXXXXXXwwXXX',
  '.XwwXXwwX.........XwwX..',
  '..XX..XX...........XX...',
];
export const CARS = [
  { id: 'hatch', art: CAR_HATCH, weight: 5 },
  { id: 'van', art: CAR_VAN, weight: 3 },
  { id: 'truck', art: CAR_TRUCK, weight: 2 },
];
export const CAR_LEN = Object.fromEntries(CARS.map((c) => [c.id, Math.max(...c.art.map((r) => r.length)) * PX]));

const SWEEPER = [
  '....XXXX.....',
  '...XXXXXXX...',
  '....XwwX.....',
  '....XwwX.....',
  '.....XX......',
  '...XXXXXX..X.',
  '..XXXwwXXX.X.',
  '..X.XwwX.XXX.',
  '..X.XXXX..X..',
  '....XXXX..X..',
  '....X..X..X..',
  '....X..X.XXX.',
  '...XX..XXXXX.',
];
const SWEEPER_SWEEP = [
  '....XXXX.....',
  '...XXXXXXX...',
  '....XwwX.....',
  '....XwwX.....',
  '.....XX......',
  '...XXXXXX....',
  '..XXXwwXXXX..',
  '..X.XwwX..XX.',
  '..X.XXXX...X.',
  '....XXXX....X',
  '....X..X.....',
  '...X....X..XX',
  '..XX....XXXXX',
];
const SWEEPER_FLAT = [
  '.X.......X.X.',
  'X.X..X..X...X',
  '.XXXXXXXXXXX.',
  'XXXwwXXXXwwXX',
  'XXXXXXXXXXXXX',
];
const HEAD = [
  '.XXXX.',
  'XXXXXX',
  '.XwwX.',
  '.XwwX.',
  '..XX..',
];
const MESS_ART: Record<string, string[]> = {
  litter: [
    '...XX.....',
    '..XwwX..X.',
    '.XwXXwX.XX',
    'XXXXXXXXXX',
    '.XX..XX...',
  ],
  banana: [
    'X.........',
    'XX......XX',
    '.XXX..XXX.',
    '..XXXXXX..',
    '...XXXX...',
  ],
  oil: [
    '...XXXX.....',
    '.XXXXXXXX.X.',
    'XXXXwwXXXXXX',
    '.XXXXXXXXXX.',
    '..XX..XXX...',
  ],
  pothole: [
    '..XXXXXXX...',
    '.XoooooooX..',
    'XoXXXXXXXoX.',
    '.XoooooooX.X',
    '..XXXXXXX...',
  ],
  coin: [
    '..XXXX..',
    '.XwwwwX.',
    'XwwXXwwX',
    'XwXwwwwX',
    'XwwXXwwX',
    'XwwwwXwX',
    '.XwXXwX.',
    '..XXXX..',
  ],
};

// ---------- the script ----------

export const ROAD_SWEEPER_SOURCE = `// Road sweeper: tap a spot on the road; the sweeper steps out cell by cell, sweeps the mess away and
// hops back to the kerb. Cars squash him (a life) and skid on mess they drive over (a miss).
const COLS = ${JSON.stringify(COLS)}, LANE_Y = ${JSON.stringify(LANE_Y)}, LANE_DIR = ${JSON.stringify(LANE_DIR)};
const HOME_Y = ${HOME_Y}, LANE_H = ${LANE_H}, EDGE = ${EDGE};
const MESS = ${JSON.stringify(MESS)};
const MODES = ${JSON.stringify(MODES)};
const TUNE = ${JSON.stringify(TUNE)};
const CARS = ${JSON.stringify(CARS.map((c) => ({ id: c.id, weight: c.weight })))};
const CAR_LEN = ${JSON.stringify(CAR_LEN)};
${RNG_JS}${SEG_JS}${BEEP_JS}${FINISH_JS}
function levelTune(level) {
  const k = Math.min(level - 1, 12);
  return { speed: 2.5 * (1 + 0.075 * k), gapMin: Math.max(1.3, 2.4 - 0.1 * k), gapMax: Math.max(2.4, 4.2 - 0.16 * k), mess: Math.max(1.15, 2.9 - 0.13 * k), grace: Math.max(1.5, 3.0 - 0.12 * k) };
}
function cellY(row) { return row === 0 ? HOME_Y : LANE_Y[row - 1]; }
function rand(st, a, b) { return a + st.rnd() * (b - a); }
function weighted(st, list) {
  let sum = 0; for (const x of list) sum += x.weight;
  let u = st.rnd() * sum;
  for (const x of list) { u -= x.weight; if (u <= 0) return x; }
  return list[0];
}

// ---- cars ----
function spawnCar(st, game, lane) {
  const dir = LANE_DIR[lane - 1], kind = weighted(st, CARS).id, len = CAR_LEN[kind];
  const x = -dir * (EDGE + len / 2 + 0.4);
  const a = game.spawn("Car " + kind + (dir > 0 ? " R" : " L"), [x, LANE_Y[lane - 1] - 0.05, 0.5]);
  const car = { lane, dir, x, len, kind, a, skid: 0, honk: false };
  st.cars.push(car);
  return car;
}
/** Seconds until a car (or the next one to come) in that lane covers the cell; 0 when one covers it now. */
function arrival(st, col, lane) {
  const cx = COLS[col], sp = st.speed;
  let t = Infinity;
  for (const c of st.cars) {
    if (c.lane !== lane) continue;
    if (Math.abs(c.x - cx) < c.len / 2 + 0.5) return 0;
    const front = c.x + c.dir * c.len / 2;
    const d = c.dir * (cx - front);
    if (d > 0) t = Math.min(t, d / sp);
  }
  const dir = LANE_DIR[lane - 1];
  const startFront = -dir * (EDGE + 0.4);
  t = Math.min(t, Math.max(0, st.laneIn[lane - 1]) + Math.abs(cx - startFront) / sp);
  return t;
}

// ---- mess ----
function messAt(st, col, lane) { for (const m of st.mess) if (m.col === col && m.lane === lane) return m; return null; }
function addMess(st, game, kind, col, lane, from) {
  const at = [COLS[col], LANE_Y[lane - 1] - 0.45, -0.5];
  const a = game.spawn("Mess " + kind, from || at);
  const m = { kind, col, lane, left: MESS[kind].sweeps, a, born: st.t };
  st.mess.push(m);
  if (a) {
    if (from) { a.setScale(0.6); game.tween(a, { position: at, scale: 1 }, 0.32, { ease: "out" }); }
    else { a.setScale(0.2); game.tween(a, { scale: 1 }, 0.25, { ease: "back" }); }
  }
  if (kind === "coin") { beep(game, "bonus"); game.popText("COIN!", [at[0], at[1] + 0.9, 3], { color: "#FFD23C", size: 0.45 }); }
  else if (kind === "pothole") { game.note("D3", 0.08, { wave: "square", volume: 0.14 }); game.burst([at[0], at[1], 1], { color: "${LCD.ink}", count: 8, speed: 1.6, shape: "square", size: 0.1 }); }
  else beep(game, "tick", "A5");
  return m;
}
function removeMess(st, m) {
  const i = st.mess.indexOf(m); if (i >= 0) st.mess.splice(i, 1);
  if (m.a) m.a.destroy();
}
function trySpawnMess(st, game) {
  if (st.mess.length >= TUNE.maxMess) return false;
  const coin = st.t - st.lastCoin > st.coinEvery;
  const kind = coin ? "coin" : weighted(st, Object.keys(MESS).filter((k) => MESS[k].weight > 0).map((k) => ({ id: k, weight: MESS[k].weight }))).id;
  // Prefer a spot a car has just driven past: the litter flies out of its window.
  const good = [], behind = [];
  for (let lane = 1; lane <= st.lanes; lane++) for (let col = 0; col < COLS.length; col++) {
    if (messAt(st, col, lane)) continue;
    if (st.sw.row === lane && st.sw.col === col) continue;
    if (arrival(st, col, lane) < st.grace) continue;
    good.push([col, lane]);
    for (const c of st.cars) if (c.lane === lane) { const rear = c.x - c.dir * c.len / 2, past = c.dir * (rear - COLS[col]); if (past > 0 && past < 3) behind.push([col, lane, c]); }
  }
  if (!good.length) return false;
  if (kind !== "pothole" && behind.length && st.rnd() < 0.85) {
    const [col, lane, c] = behind[Math.floor(st.rnd() * behind.length)];
    addMess(st, game, kind, col, lane, [c.x, LANE_Y[lane - 1] + 0.5, -0.5]);
  } else {
    const [col, lane] = good[Math.floor(st.rnd() * good.length)];
    addMess(st, game, kind, col, lane, null);
  }
  if (coin) { st.lastCoin = st.t; st.coinEvery = rand(st, 18, 28); }
  return true;
}

// ---- the sweeper ----
function showSweeper(st) {
  const sw = st.sw, x = COLS[sw.col], y = cellY(sw.row);
  const pose = sw.flat > 0 ? st.figFlat : sw.sweepT > 0 && Math.floor(sw.sweepT / 0.15) % 2 === 0 ? st.figSweep : st.figStand;
  for (const f of [st.figStand, st.figSweep, st.figFlat]) if (f && f !== pose) f.hide();
  if (pose) {
    const blink = sw.safe > 0 && Math.floor(sw.safe * 8) % 2 === 1;
    if (blink) pose.hide(); else pose.show();
    pose.setPosition(x, sw.flat > 0 ? y - 0.75 : y, 1);
  }
}
function setTarget(st, game, col, row) {
  if (st.over || st.sw.flat > 0) return;
  col = Math.max(0, Math.min(COLS.length - 1, col));
  row = Math.max(0, Math.min(st.lanes, row));
  if (col !== st.sw.col || row !== st.sw.row) st.sw.sweepT = 0;
  st.sw.target = [col, row];
  st.sw.auto = false;
}
function cellFromWorld(st, x, y) {
  let col = 0, best = Infinity;
  COLS.forEach((cx, i) => { const d = Math.abs(cx - x); if (d < best) { best = d; col = i; } });
  let row = 0;
  if (y > LANE_Y[0] - LANE_H / 2) row = y > LANE_Y[1] - LANE_H / 2 ? (y > LANE_Y[2] - LANE_H / 2 ? 3 : 2) : 1;
  return [col, Math.min(row, st.lanes)];
}
function stepSweeper(st, game, dt) {
  const sw = st.sw;
  if (sw.safe > 0) sw.safe -= dt;
  if (sw.flat > 0) {
    sw.flat -= dt;
    if (sw.flat <= 0) { sw.col = 2; sw.row = 0; sw.target = null; sw.safe = 1.6; sw.sweepT = 0; }
    return;
  }
  // Sweeping the mess under him.
  if (sw.sweepT > 0) {
    const m = messAt(st, sw.col, sw.row);
    if (!m) { sw.sweepT = 0; }
    else {
      const before = Math.floor(sw.sweepT / 0.15);
      sw.sweepT -= dt;
      if (Math.floor(sw.sweepT / 0.15) !== before) game.note(before % 2 ? "E5" : "C5", 0.03, { wave: "square", volume: 0.07 });
      if (sw.sweepT <= 0) {
        m.left--;
        if (m.left > 0) { sw.sweepT = TUNE.sweep; if (m.a) m.a.setScale(0.7); }
        else cleaned(st, game, m);
      }
      return;
    }
  }
  sw.moveCd -= dt;
  if (sw.moveCd > 0) return;
  if (!sw.target) return;
  const [tc, tr] = sw.target;
  if (sw.col === tc && sw.row === tr) {
    const m = sw.row > 0 ? messAt(st, sw.col, sw.row) : null;
    if (m && m.kind === "coin") { cleaned(st, game, m); }
    else if (m) { sw.sweepT = TUNE.sweep; return; }
    // Nothing to sweep here: he waits (tap the kerb to bring him back).
    sw.target = null;
    return;
  }
  if (sw.row > 0 && sw.col !== tc) sw.row--;
  else if (sw.col !== tc) sw.col += tc > sw.col ? 1 : -1;
  else sw.row += tr > sw.row ? 1 : -1;
  sw.moveCd = TUNE.step;
  beep(game, "move");
  const m = sw.row > 0 ? messAt(st, sw.col, sw.row) : null;
  if (m && m.kind === "coin") cleaned(st, game, m);
}
function cleaned(st, game, m) {
  const x = COLS[m.col], y = LANE_Y[m.lane - 1];
  st.combo = st.t - st.lastClean <= TUNE.comboWindow ? Math.min(5, st.combo + 1) : 1;
  st.lastClean = st.t;
  const pts = MESS[m.kind].points * st.combo;
  addScore(st, game, pts);
  removeMess(st, m);
  if (m.kind !== "coin") st.cleaned++;
  game.set("combo", st.combo);
  game.popText("+" + pts, [x, y + 0.6, 3], { color: m.kind === "coin" ? "#FFD23C" : "#FFFFFF", size: 0.5 });
  if (st.combo >= 2) { game.popText("COMBO x" + st.combo, [x, y + 1.4, 3], { color: "#FFE066", size: 0.42 + st.combo * 0.04 }); beep(game, "combo", st.combo); }
  else if (m.kind === "coin") beep(game, "bonus"); else beep(game, "point");
  game.burst([x, y - 0.3, 2], { color: "${LCD.ink}", color2: "${LCD.ghost}", count: 10 + st.combo * 3, speed: 2.2, shape: "square", size: 0.12 });
  game.vibrate(10);
  st.sw.target = [st.sw.col, 0]; st.sw.auto = true; st.sw.sweepT = 0;
  // Faster every few cleans.
  const lvl = st.startLevel + Math.floor(st.cleaned / TUNE.perLevel);
  if (lvl > st.level) {
    st.level = lvl; game.set("level", lvl); applyLevel(st);
    game.wait(0.25, () => { beep(game, "faster"); game.popText("FASTER!", [0, 6.2, 3], { color: "#FFFFFF", size: 0.6 }); });
  }
}
function addScore(st, game, pts) {
  const before = st.score;
  st.score += pts;
  game.set("score", st.score);
  segShow(st.seg, st.score);
  for (const at of TUNE.clearAt) if (before < at && st.score >= at && st.misses > 0) {
    st.misses = 0; showMisses(st);
    game.wait(0.3, () => { beep(game, "bonus"); game.popText("MISSES CLEARED", [0, 6.2, 3], { color: "#FFE066", size: 0.5 }); });
  }
}
function applyLevel(st) { const lt = levelTune(st.level); st.speed = lt.speed; st.lt = lt; st.grace = Math.min(MODES[st.mode].grace, lt.grace); }

// ---- misses and lives ----
function showMisses(st) {
  for (let i = 0; i < 3; i++) { const a = st.missMarks[i]; if (a) a.setColor(i < st.misses ? "${LCD.ink}" : "${LCD.ghost}"); }
  for (let i = 0; i < 3; i++) { const a = st.heads[i]; if (a) a.setColor(i < st.lives ? "${LCD.ink}" : "${LCD.ghost}"); }
  game_set(st, "lives", st.lives); game_set(st, "misses", st.misses);
}
function game_set(st, k, v) { if (st.game) st.game.set(k, v); }
function skid(st, game, car, m) {
  removeMess(st, m);
  if (m.kind === "coin") { game.popText("lost!", [COLS[m.col], LANE_Y[m.lane - 1] + 0.6, 3], { color: "#FFFFFF", size: 0.4 }); game.note("C4", 0.1, { wave: "square", volume: 0.12 }); return; }
  car.skid = 0.7;
  st.misses++;
  st.combo = 0; game.set("combo", 0);
  game.popText("SKID!", [COLS[m.col], LANE_Y[m.lane - 1] + 0.9, 3], { color: "#FF6B5B", size: 0.55 });
  game.burst([COLS[m.col], LANE_Y[m.lane - 1] - 0.4, 2], { color: "${LCD.ink}", count: 12, speed: 3, shape: "dot", size: 0.1 });
  beep(game, "miss");
  game.shake(0.08, 0.2);
  game.vibrate(30);
  if (st.misses >= TUNE.missesPerLife) { st.misses = 0; loseLife(st, game, "3 MISSES"); }
  showMisses(st);
}
function squash(st, game, car) {
  const sw = st.sw;
  sw.flat = 1.4; sw.target = null; sw.sweepT = 0;
  car.honk = true;
  st.freeze = 1.1;
  st.combo = 0; game.set("combo", 0);
  game.note("A4", 0.12, { wave: "square", volume: 0.2 }); game.note("F4", 0.18, { wave: "square", volume: 0.2, delay: 0.14 });
  game.popText("SQUASH!", [COLS[sw.col], cellY(sw.row) + 1.3, 3], { color: "#FF6B5B", size: 0.7 });
  game.burst([COLS[sw.col], cellY(sw.row), 2], { color: "${LCD.ink}", color2: "#FFE066", count: 18, speed: 3.5, shape: "star" });
  game.shake(0.22, 0.35); game.flash("#FFFFFF", 0.15); game.vibrate(60);
  loseLife(st, game, null);
  showSweeper(st);
}
function loseLife(st, game, why) {
  st.lives--;
  showMisses(st);
  game.wait(0.2, () => beep(game, "hurt"));
  if (why) game.popText(why, [0, 6.2, 3], { color: "#FF6B5B", size: 0.5 });
  if (st.lives <= 0) gameOver(st, game);
}
// The feed's preview card plays itself: from the kerb the sweeper goes for the nearest mess (coins
// first) whose lanes stay clear for the whole trip there, the sweeping and the way back; on the road
// he heads back to the kerb when a car comes or the mess is gone.
function demoStep(st, game, dt) {
  const sw = st.sw;
  if (sw.flat > 0) return;
  if (sw.row > 0) {
    const home = sw.target && sw.target[1] === 0;
    if (!home && ((!sw.target && sw.sweepT <= 0) || arrival(st, sw.col, sw.row) < 0.45)) setTarget(st, game, sw.col, 0);
    return;
  }
  if (sw.target) return;
  st.botWait = (st.botWait || 0) - dt;
  if (st.botWait > 0) return;
  let pick = null, cost = Infinity, near = null, nearCost = Infinity;
  for (const m of st.mess) {
    const trip = (Math.abs(m.col - sw.col) + 2 * m.lane) * TUNE.step + Math.max(0, m.left) * TUNE.sweep + 0.6;
    const c = trip - (m.kind === "coin" ? 1 : 0);
    if (c < nearCost) { nearCost = c; near = m; }
    let safe = true;
    for (let l = 1; l <= m.lane && safe; l++) if (arrival(st, m.col, l) < trip) safe = false;
    if (safe && c < cost) { cost = c; pick = m; }
  }
  if (pick) { setTarget(st, game, pick.col, pick.lane); st.botWait = 0.15 + st.rnd() * 0.25; }
  else if (near && near.col !== sw.col) { setTarget(st, game, near.col, 0); st.botWait = 0.1; }
}
function gameOver(st, game) {
  if (st.over) return;
  st.over = true;
  game.wait(0.6, () => beep(game, "over"));
  const best = finishRound(game, st.score, "GAME OVER", [150, 400, 800], st.cleaned + " cleaned");
  // A feed keeps no best (no saved data): no "NEW BEST!" there.
  if (best && !game.feed.mode) game.wait(1.2, () => game.popText("NEW BEST!", [0, 1.5, 3], { color: "#FFE066", size: 0.7 }));
  // In a game feed the Results screen is the feed's end of the run (settings.feed.results).
  game.wait(1.8, () => game.showScreen("Results"));
}

behaviour("Road sweeper", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.game = game;
    st.rnd = makeRng(st.seed);
    st.mode = String(game.get("gameMode") || "A") === "B" ? "B" : "A";
    st.lanes = MODES[st.mode].lanes;
    st.startLevel = MODES[st.mode].level; st.level = st.startLevel;
    applyLevel(st);
    st.t = 0; st.score = 0; st.lives = TUNE.lives; st.misses = 0; st.combo = 0; st.lastClean = -9; st.cleaned = 0;
    st.cars = []; st.mess = []; st.freeze = 0; st.over = false; st.ready = 1.2;
    st.messIn = 1.6; st.lastCoin = 0; st.coinEvery = rand(st, 14, 20);
    st.laneIn = [rand(st, 0.2, 1.2), rand(st, 0.8, 2), rand(st, 0.4, 1.6)];
    st.sw = { col: 2, row: 0, target: null, moveCd: 0, sweepT: 0, flat: 0, safe: 0, auto: false };
    st.figStand = game.find("Sweeper"); st.figSweep = game.find("Sweeper sweep"); st.figFlat = game.find("Sweeper flat");
    st.seg = segInit(game, "Score", 5);
    st.heads = [1, 2, 3].map((i) => game.find("Life " + i));
    st.missMarks = [1, 2, 3].map((i) => game.find("Miss " + i));
    game.set("score", 0); game.set("combo", 0); game.set("level", st.level);
    game.set("best", Number(game.get(st.mode === "B" ? "bestB" : "bestA") || 0));
    // Game A: the far lane is a park strip.
    for (const n of ["Lane 3 road", "Lane 3 line", "Lane 3 arrow", "Lane 3 arrow tip a", "Lane 3 arrow tip b"]) { const a = game.find(n); if (a) { if (st.lanes >= 3) a.show(); else a.hide(); } }
    const park = game.find("Park strip"); if (park) { if (st.lanes >= 3) park.hide(); else park.show(); }
    segShow(st.seg, 0);
    showMisses(st);
    showSweeper(st);
    beep(game, "start");
    game.wait(0.5, () => game.popText("Tap the mess to sweep it!", [0, -5.6, 3], { color: "#FFFFFF", size: 0.36, life: 2.2 }));
    // Hooks for tests.
    st.core = { addMess: (k, c, l) => addMess(st, game, k, c, l, null), spawnCar: (l) => spawnCar(st, game, l), arrival: (c, l) => arrival(st, c, l), cellY };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    if (st.ready > 0) { st.ready -= dt; showSweeper(st); return; }
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    stepSweeper(st, game, dt);
    if (st.over) return;
    if (st.freeze > 0) { st.freeze -= dt; showSweeper(st); return; }
    // Cars.
    for (let lane = 1; lane <= st.lanes; lane++) {
      st.laneIn[lane - 1] -= dt;
      if (st.laneIn[lane - 1] <= 0) { spawnCar(st, game, lane); st.laneIn[lane - 1] = rand(st, st.lt.gapMin, st.lt.gapMax) + CAR_LEN.truck / st.speed; }
    }
    for (const c of st.cars.slice()) {
      c.x += c.dir * st.speed * dt;
      if (c.skid > 0) { c.skid -= dt; if (c.a) c.a.setRotation(0, 0, Math.sin(c.skid * 30) * 9 * Math.min(1, c.skid * 2)); }
      else if (c.a) c.a.setRotation(0, 0, 0);
      if (c.a) c.a.setPosition(c.x, LANE_Y[c.lane - 1] - 0.05, 0.5);
      // The sweeper in its way.
      const sw = st.sw;
      if (sw.flat <= 0 && sw.safe <= 0 && sw.row === c.lane && Math.abs(c.x - COLS[sw.col]) < c.len / 2 + 0.42) { squash(st, game, c); if (st.over) return; }
      // Mess under its wheels.
      for (const m of st.mess.slice()) if (m.lane === c.lane && Math.abs(c.x - COLS[m.col]) < c.len / 2 - 0.25) { if (!(sw.row === m.lane && sw.col === m.col && sw.flat <= 0)) skid(st, game, c, m); if (st.over) return; }
      if (c.dir * c.x > EDGE + c.len / 2 + 0.6) { const i = st.cars.indexOf(c); st.cars.splice(i, 1); if (c.a) c.a.destroy(); }
    }
    // New mess.
    st.messIn -= dt;
    if (st.messIn <= 0) st.messIn = trySpawnMess(st, game) ? st.lt.mess * rand(st, 0.8, 1.2) : 0.25;
    // A mess about to be hit blinks.
    for (const m of st.mess) if (m.a) { const t = arrival(st, m.col, m.lane), op = t < 0.9 && Math.floor(st.t * 10) % 2 ? 0.35 : 1; if (m.op !== op) { m.op = op; m.a.setOpacity(op); } }
    showSweeper(st);
  },
  on: {
    // In the feed's preview the demo plays: touches are the feed's (a tap on the card is Play).
    pointerDown(me, game, p) { if (p && p.world && this.sw && game.feed.mode !== "preview") { const [c, r] = cellFromWorld(this, p.world[0], p.world[1]); setTarget(this, game, c, r); } },
    pointerMove(me, game, p) { if (p && p.world && this.sw && game.feed.mode !== "preview") { const [c, r] = cellFromWorld(this, p.world[0], p.world[1]); setTarget(this, game, c, r); } },
  },
});
`;

// ---------- the project ----------

const BODY = '#F2B705', TRIM = '#1F3A93';
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE066', dim: '#DDE6FF', panel: 'rgba(20,32,84,0.9)', gold: '#FFD23C' };

/** The printed scenery inside the LCD: shops, kerbs, lanes, lane arrows, the park strip of Game A. */
function scenery(): SceneObject[] {
  const P = LCD.print, top = SCREEN.cy + SCREEN.h / 2;
  const out: SceneObject[] = [];
  const s = (n: string, x: number, y: number, w: number, h: number, c: string, z = -2.6) => { const q = quad(n, [x, y, z], w, h, c, { ignoreTaps: true }); out.push(q); return q; };
  // Score strip.
  s('Score strip', 0, top - 0.75, SCREEN.w, 1.5, '#C3CCB5', -2.9);
  // Far pavement with shop fronts.
  s('Far pavement', 0, 5.95, SCREEN.w, 1.1, P);
  for (let i = 0; i < 5; i++) {
    const x = -3.4 + i * 1.7;
    s(`Shop ${i + 1}`, x, 6.15, 1.3, 0.7, '#A9B39B', -2.55);
    s(`Shop ${i + 1} window`, x, 6.1, 0.9, 0.32, LCD.bg, -2.5);
  }
  s('Far kerb', 0, 5.37, SCREEN.w, 0.08, LCD.ink2, -2.5);
  // Lanes: road surface and dashed lines.
  const road = '#BDC6B0';
  s('Lane 1 road', 0, LANE_Y[0], SCREEN.w, LANE_H - 0.02, road, -2.8);
  s('Lane 2 road', 0, LANE_Y[1], SCREEN.w, LANE_H - 0.02, road, -2.8);
  s('Lane 3 road', 0, LANE_Y[2], SCREEN.w, LANE_H - 0.02, road, -2.8);
  for (let i = 0; i < 6; i++) {
    s(`Line 1-2 dash ${i + 1}`, -3.9 + i * 1.6, (LANE_Y[0] + LANE_Y[1]) / 2, 0.8, 0.09, LCD.line);
  }
  const l3 = s('Lane 3 line', 0, (LANE_Y[1] + LANE_Y[2]) / 2, SCREEN.w, 0.06, LCD.line);
  l3.about = 'The line to the far lane (Game B only).';
  // Lane arrows (printed) on the edges.
  LANE_DIR.forEach((d, i) => {
    const y = LANE_Y[i] + 0.95, x = d > 0 ? -3.85 : 3.85;
    s(`Lane ${i + 1} arrow`, x, y, 0.42, 0.08, P, -2.7);
    s(`Lane ${i + 1} arrow tip a`, x + d * 0.15, y + 0.07, 0.2, 0.06, P, -2.7).rotation = [0, 0, d * -35];
    s(`Lane ${i + 1} arrow tip b`, x + d * 0.15, y - 0.07, 0.2, 0.06, P, -2.7).rotation = [0, 0, d * 35];
  });
  // Game A: the far lane is a park strip with bushes.
  const park = quad('Park strip', [0, LANE_Y[2], -2.75], SCREEN.w, LANE_H, '#B9C6A6', { ignoreTaps: true, about: 'Game A: the far lane is a park strip (hidden in Game B).' });
  out.push(park);
  for (let i = 0; i < 5; i++) {
    out.push(quad(`Bush ${i + 1}`, [-3.4 + i * 1.7, 0.1, 0.01], 1.0, 0.7, '#A5B391', { parent: park.id, ignoreTaps: true }));
    out.push(quad(`Bush ${i + 1} top`, [-3.4 + i * 1.7, 0.55, 0.01], 0.6, 0.4, '#A5B391', { parent: park.id, ignoreTaps: true }));
    out.push(quad(`Trunk ${i + 1}`, [-3.4 + i * 1.7, -0.45, 0.01], 0.14, 0.5, '#A5B391', { parent: park.id, ignoreTaps: true }));
  }
  // Near kerb and pavement slabs, a bin and a cone by the sweeper's spot.
  s('Near kerb', 0, LANE_Y[0] - LANE_H / 2 - 0.04, SCREEN.w, 0.12, LCD.ink2, -2.5);
  s('Pavement', 0, (LANE_Y[0] - LANE_H / 2 + SCREEN.cy - SCREEN.h / 2) / 2, SCREEN.w, LANE_Y[0] - LANE_H / 2 - (SCREEN.cy - SCREEN.h / 2), P, -2.85);
  for (let i = 0; i < 6; i++) s(`Slab joint ${i + 1}`, -4.3 + i * 1.72, -4.3, 0.05, 3.6, '#A9B39B', -2.8);
  s('Bin', -3.95, -5.6, 0.5, 0.75, '#A9B39B', -2.6);
  s('Bin lid', -3.95, -5.17, 0.62, 0.12, '#A9B39B', -2.6);
  // Faint cell marks where mess can land (ghost segments).
  return out;
}

function caseLook() {
  return caseParts({ body: BODY, trim: TRIM, title: 'ROAD SWEEPER', sub: 'WIDE SCREEN · GAME A / GAME B', lcd: { cx: SCREEN.cx, cy: SCREEN.cy, w: SCREEN.w, h: SCREEN.h } });
}

export function roadSweeperProject(): Project {
  const p = newProject('Road Sweeper', '2d');
  p.example = 'roadsweeper';
  p.settings.ui = { theme: 'retro', primary: '#1F3A93', accent: '#FFE066', text: '#FFFFFF', panel: 'rgba(20,32,84,0.92)', radius: 0 };
  p.variables = classicVariables([newVariable('lives', TUNE.lives), newVariable('misses', 0), newVariable('combo', 0), newVariable('level', 1)]);

  const script = newScript('Road sweeper', 'developer', ROAD_SWEEPER_SOURCE);
  script.steps = [
    'Cars drive along the lanes (two in Game A, three in Game B) and disappear under the bezel; litter, banana peels and oil fly out of their windows and potholes crack open.',
    'Tap or drag to a spot: the sweeper steps out cell by cell (back to the kerb first when he changes column), sweeps the mess (oil and potholes take two sweeps) and hops back.',
    'A car that reaches him squashes him (a life, the road freezes for a moment); a car over mess skids (a miss, three misses cost a life). Misses are cleared at 300 and 800 points.',
    'Quick cleans in a row build a combo up to x5; a golden coin drops now and then; every eight cleans the road speeds up. The best score of each mode is saved.',
  ];
  script.settings = [{ key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  const hud = playHud('Road HUD', COLORS, [el({ type: 'text', text: 'COMBO x{combo}', anchor: 'top', align: 'center', size: 'small', color: '#FFE066', showWhen: { name: 'combo', op: 'gte', value: 2 } })]);
  // A game feed keeps no saved best: the BEST line shows outside a feed only.
  for (const e of hud.elements) if (e.text === 'BEST {best}') e.showWhen = { name: 'feedMode', op: 'eq', value: '' };
  const pause = classicPause(COLORS);
  const results = classicResults(COLORS);
  const menuScr = menuScreen({
    title: 'ROAD SWEEPER', tagline: 'Keep the road clean!', modeA: '2 lanes', modeB: '3 lanes, faster',
    howTo: ['Tap mess on the road: he sweeps it and hops back', "Don't get squashed by the cars!", 'A car over mess skids: 3 skids cost a life'],
  }, COLORS);
  p.screens = [hud, pause, results, menuScr];

  // ---- play ----
  const play = flatScene('Play', BODY, ORTHO);
  play.about = 'The pocket game: the LCD with the road, the sweeper on the pavement, hidden car and mess templates. The Road sweeper script runs it.';
  play.hud = [hud.id];
  const figs: SceneObject[] = [
    ...pixelArt('Sweeper', SWEEPER, PX, [COLS[2], HOME_Y, 1], INK, { about: 'The road sweeper (standing). The script moves him from cell to cell.' }),
    ...pixelArt('Sweeper sweep', SWEEPER_SWEEP, PX, [COLS[2], HOME_Y, 1], INK, { visible: false, about: 'The sweeper mid-sweep (second pose).' }),
    ...pixelArt('Sweeper flat', SWEEPER_FLAT, PX, [COLS[2], HOME_Y - 0.75, 1], INK, { visible: false, about: 'Squashed flat by a car.' }),
  ];
  const templates: SceneObject[] = [];
  for (const c of CARS) {
    const r = pixelArt(`Car ${c.id} R`, c.art, PX, [0, 0, 0.5], INK);
    const l = pixelArt(`Car ${c.id} L`, mirror(c.art), PX, [0, 0, 0.5], INK);
    template(r[0], `Template: a ${c.id} driving right. The script copies it.`); template(l[0], `Template: a ${c.id} driving left.`);
    templates.push(...r, ...l);
  }
  for (const k of Object.keys(MESS_ART)) {
    const m = pixelArt(`Mess ${k}`, MESS_ART[k], PX, [0, 0, -0.5], INK);
    template(m[0], `Template: ${k} on the road.`);
    templates.push(...m);
  }
  const ctrl = newObject('group', 'Road', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Road sweeper script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  play.objects.push(...caseLook(), ...scenery(), ...statusRow(SCREEN.cy + SCREEN.h / 2 - 0.75, HEAD), ...figs, ...templates, ...grille(3.3, -8.9), ctrl);
  play.rules = [
    rule('Save the best', 'score', [when('varChanged', { name: 'bestA' })], [act('save')], 'A new best in Game A is saved on the device.'),
    rule('Save the best B', 'score', [when('varChanged', { name: 'bestB' })], [act('save')], 'A new best in Game B is saved on the device.'),
  ];

  // ---- menu: the same pocket game showing a still of the road ----
  const menu = flatScene('Menu', BODY, ORTHO);
  menu.about = 'The title: the pocket game with a still of the road.';
  menu.hud = [menuScr.id];
  const still: SceneObject[] = [
    ...pixelArt('Menu car 1', CAR_HATCH, PX, [-1.6, LANE_Y[1] - 0.05, 0.5], INK),
    ...pixelArt('Menu car 2', mirror(CAR_TRUCK), PX, [2.2, LANE_Y[0] - 0.05, 0.5], INK),
    ...pixelArt('Menu mess 1', MESS_ART.banana, PX, [COLS[3], LANE_Y[1] - 0.45, -0.5], INK),
    ...pixelArt('Menu mess 2', MESS_ART.oil, PX, [COLS[0], LANE_Y[0] - 0.45, -0.5], INK),
    ...pixelArt('Menu sweeper', SWEEPER_SWEEP, PX, [COLS[0], LANE_Y[0], 1], INK),
  ];
  const menuSc = scenery().filter((o) => !o.name.startsWith('Park') && !o.name.startsWith('Bush') && !o.name.startsWith('Trunk'));
  menu.objects.push(...caseLook(), ...menuSc, ...statusRow(SCREEN.cy + SCREEN.h / 2 - 0.75, HEAD), ...still, ...grille(3.3, -8.9));
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
