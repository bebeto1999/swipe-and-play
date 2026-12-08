/**
 * Bull Run: a pocket LCD game in portrait. A herd of bulls runs across the town square, row after
 * row, left and right. Most just run past; now and then one notices you (a "!" and a snort), paws the
 * ground and charges straight at you, standing in the gap of the fence at the bottom. Tap a charging
 * bull to scare it off: it spins round and bolts with a puff of dust. Big bulls with a nose ring need
 * two taps. A bull that reaches you tosses you in the air (a life); tapping a calm bull makes it angry
 * and it charges at once (a miss, three misses cost a life). Scares in a row build a combo, a late
 * scare is a CLOSE! bonus, and the herd grows faster and angrier every eight scares. Game A: three
 * rows; Game B: four rows, closer to you, and a faster herd from the start.
 *
 * Built like the other classic games: the case, LCD scenery and figures are pixel-art quads
 * (common.ts), the bulls are hidden templates kept in a pool by the "Bull run" developer script,
 * screens for the menu, HUD, pause and results, rules save the best.
 */
import { newBehaviour, newObject, newProject, newScript, newVariable } from '../../core/defaults';
import type { Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, type ScreenColors } from '../arcadekit';
import {
  BEEP_JS, FINISH_JS, LCD, MARKS_JS, ORTHO, RNG_JS, SEG_JS, caseParts, classicPause, classicResults, classicVariables, grille,
  menuScreen, mirror, pixelArt, playHud, statusRow, template,
} from './common';

// ---------- the board ----------

export const SCREEN = { cx: 0, cy: 0.6, w: 8.6, h: 14.4 };
export const EDGE = 4.3;
/** Rows the herd runs along (far to near). Game A uses the first three. */
export const ROW_Y = [5.3, 3.5, 1.7, -0.1];
/** Where you stand, and how close a bull must get to toss you. */
export const PLAYER = { x: 0, y: -4.45, reach: 1.15 };
/** Tap radius around a bull (generous: fingers are big and bulls move). */
export const TAP_R = { small: 1.45, big: 1.7, calm: 1.0 };

export const MODES = {
  A: { rows: 3, level: 1 },
  B: { rows: 4, level: 4 },
} as const;
export const TUNE = { perLevel: 8, lives: 3, missesPerLife: 3, clearAt: [300, 800], closeAt: 2.6, points: 10, bigPoints: 25, closeBonus: 10 };

/** The herd at a level: seconds between bulls, run speed, chance a bull notices you, chargers at once, charge speed, telegraph, big-bull chance. */
export function levelTune(level: number) {
  const k = Math.min(level - 1, 14);
  return {
    every: Math.max(0.55, 1.5 - 0.07 * k), run: 2.3 + 0.14 * k, notice: Math.min(0.75, 0.32 + 0.035 * k),
    chargers: Math.min(4, 1 + Math.floor((k + 1) / 3)), charge: Math.min(5.2, 2.0 + 0.23 * k), telegraph: Math.max(0.3, 0.75 - 0.035 * k),
    big: k < 1 ? 0 : Math.min(0.35, 0.05 * k),
  };
}

// ---------- pixel art ----------

const PX = 0.15, BIG_PX = 0.19;
const INK = { X: LCD.ink, w: LCD.bg, o: LCD.ghost };

/** A bull running to the right. */
const BULL_SIDE = [
  '................X..X',
  '..X.............XXXX',
  '.X...XXXXXXXXXXXXwXX',
  '.X..XXXXXXXXXXXXXXXX',
  '..XXXXXXXXXXXXXXXXX.',
  '....XXXXXXXXXXXXX...',
  '....XXXXXXXXXXXX....',
  '....XX.XX...XX.XX...',
  '...XX...XX.XX...XX..',
  '..XX.....X.X.....X..',
];
/** A bull charging at you, head on. */
const BULL_FRONT = [
  'XX..........XX',
  '.XX........XX.',
  '..XXXXXXXXXX..',
  '.XXXXXXXXXXXX.',
  '..XwXXXXXXwX..',
  '...XXXXXXXX...',
  '...XXwXXwXX...',
  '....XXXXXX....',
  '..XXXXXXXXXX..',
  '.XXXXXXXXXXXX.',
  '.XX.XX..XX.XX.',
  '.XX........XX.',
];
/** The big one: a nose ring and a hump. */
const BIG_FRONT = [
  'XX..........XX',
  '.XX..XXXX..XX.',
  '..XXXXXXXXXX..',
  '.XXXXXXXXXXXX.',
  '..XwXXXXXXwX..',
  '...XXXXXXXX...',
  '...XXwXXwXX...',
  '....XwXXwX....',
  '..XXXXwwXXXX..',
  '.XXXXXXXXXXXX.',
  '.XX.XX..XX.XX.',
  '.XX........XX.',
];
const BIG_SIDE = [
  '................X..X',
  '..X.....XXX.....XXXX',
  '.X...XXXXXXXXXXXXwXX',
  '.X..XXXXXXXXXXXXXXXX',
  '..XXXXXXXXXXXXXXXwXw',
  '....XXXXXXXXXXXXX.w.',
  '....XXXXXXXXXXXX....',
  '....XX.XX...XX.XX...',
  '...XX...XX.XX...XX..',
  '..XX.....X.X.....X..',
];
/** You: a runner in white with a sash, a rolled newspaper in hand. */
const RUNNER = [
  '....XXX.....',
  '....XwX.....',
  '.....X......',
  '..XXXXXXX...',
  '.X.XwwwX.X..',
  'X..XwwwX..X.',
  'X..XXXXX..XX',
  '...XwwwX..XX',
  '...XX.XX....',
  '...X...X....',
  '..XX...XX...',
];
/** Shooing a bull: the newspaper up high. */
const RUNNER_SHOO = [
  '..........XX',
  '....XXX..XX.',
  '....XwX.XX..',
  '.....X.X....',
  '..XXXXXX....',
  '.X.XwwwX....',
  'X..XwwwX....',
  'X..XXXXX....',
  '...XwwwX....',
  '...XX.XX....',
  '..XX...XX...',
];
const HEAD = [
  '.XXXX.',
  '.XwwX.',
  '.XwwX.',
  'XXXXXX',
  'X.XX.X',
];

export const ARTS = { BULL_SIDE, BULL_FRONT, BIG_SIDE, BIG_FRONT };

// ---------- the script ----------

export const BULL_RUN_SOURCE = `// Bull run: bulls cross the square; some notice you and charge. Tap a charging bull to scare it off
// (big ones need two taps). Tapping a calm bull makes it angry (a miss).
const ROW_Y = ${JSON.stringify(ROW_Y)}, EDGE = ${EDGE};
const PLAYER = ${JSON.stringify(PLAYER)}, TAP_R = ${JSON.stringify(TAP_R)};
const MODES = ${JSON.stringify(MODES)};
const TUNE = ${JSON.stringify(TUNE)};
${RNG_JS}${SEG_JS}${BEEP_JS}${FINISH_JS}${MARKS_JS}
function levelTune(level) {
  const k = Math.min(level - 1, 14);
  return {
    every: Math.max(0.55, 1.5 - 0.07 * k), run: 2.3 + 0.14 * k, notice: Math.min(0.75, 0.32 + 0.035 * k),
    chargers: Math.min(4, 1 + Math.floor((k + 1) / 3)), charge: Math.min(5.2, 2.0 + 0.23 * k), telegraph: Math.max(0.3, 0.75 - 0.035 * k),
    big: k < 1 ? 0 : Math.min(0.35, 0.05 * k),
  };
}
function rand(st, a, b) { return a + st.rnd() * (b - a); }

// ---- the pool of bulls ----
function takeBull(st, game, big) {
  let b = st.pool.find((x) => !x.used && x.big === big);
  if (!b) {
    const pre = big ? "Big bull" : "Bull";
    b = { big, R: game.spawn(pre + " side R", [60, 60, 0]), L: game.spawn(pre + " side L", [60, 60, 0]), F: game.spawn(pre + " front", [60, 60, 0]) };
    st.pool.push(b);
  }
  b.used = true;
  for (const a of [b.R, b.L, b.F]) if (a) a.hide();
  return b;
}
function freeBull(st, b) {
  b.used = false;
  for (const a of [b.R, b.L, b.F]) if (a) a.hide();
  const i = st.bulls.indexOf(b); if (i >= 0) st.bulls.splice(i, 1);
}
function spawnBull(st, game, row, dir) {
  const big = st.rnd() < st.lt.big;
  const b = takeBull(st, game, big);
  b.row = row; b.dir = dir; b.x = -dir * (EDGE + 1.6); b.y = ROW_Y[row];
  b.speed = st.lt.run * rand(st, 0.85, 1.15);
  b.state = "run"; b.t = 0; b.taps = 0; b.phase = st.rnd() * 6;
  b.noticeX = st.rnd() < st.lt.notice ? rand(st, -2.6, 2.6) : null;
  st.bulls.push(b);
  return b;
}
function chargers(st) { let n = 0; for (const b of st.bulls) if (b.state === "notice" || b.state === "charge" || b.state === "stun") n++; return n; }
function draw(st, b) {
  let show = null, s = 1, rot = 0, y = b.y, x = b.x;
  if (b.state === "run" || b.state === "flee") {
    show = b.dir > 0 ? b.R : b.L;
    y += Math.abs(Math.sin(st.t * 12 + b.phase)) * 0.14;
    rot = Math.sin(st.t * 12 + b.phase) * 3;
  } else {
    show = b.F;
    const far = Math.max(0, Math.min(1, (b.y - PLAYER.y) / (ROW_Y[0] - PLAYER.y)));
    s = 1.2 - 0.4 * far;
    if (b.state === "notice") x += Math.sin(st.t * 40) * 0.06;
    if (b.state === "stun") x += Math.sin(st.t * 60) * 0.12;
    if (b.state === "charge") y += Math.abs(Math.sin(st.t * 16 + b.phase)) * 0.1;
  }
  for (const a of [b.R, b.L, b.F]) if (a && a !== show) a.hide();
  if (show) { show.show(); show.setPosition(x, y, b.state === "run" ? 0.2 + b.row * -0.05 : 1); show.setScale(s); show.setRotation(0, 0, rot); }
}

// ---- you ----
function showRunner(st) {
  const shoo = st.shoo > 0 && !st.tossed;
  if (st.figStand) { if (shoo) st.figStand.hide(); else st.figStand.show(); }
  if (st.figShoo) { if (shoo) st.figShoo.show(); else st.figShoo.hide(); }
  const blink = st.safe > 0 && Math.floor(st.safe * 8) % 2 === 1;
  if (blink && st.figStand) st.figStand.hide();
}

// ---- taps ----
function tapAt(st, game, x, y) {
  if (st.over || st.freeze > 0 || st.ready > 0) return;
  let best = null, bd = Infinity;
  for (const b of st.bulls) {
    if (b.state !== "charge" && b.state !== "notice" && b.state !== "stun") continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < (b.big ? TAP_R.big : TAP_R.small) && d < bd) { bd = d; best = b; }
  }
  if (best) { scare(st, game, best); return; }
  for (const b of st.bulls) {
    if (b.state !== "run") continue;
    if (Math.hypot(b.x - x, b.y - y) < TAP_R.calm) { provoke(st, game, b); return; }
  }
  game.note("A3", 0.03, { wave: "square", volume: 0.05 });
}
function scare(st, game, b) {
  st.shoo = 0.25;
  b.taps++;
  if (b.big && b.taps < 2) {
    b.state = "stun"; b.t = 0;
    const dx = b.x - PLAYER.x, dy = b.y - PLAYER.y, d = Math.hypot(dx, dy) || 1;
    b.x += dx / d * 0.7; b.y += dy / d * 0.7;
    if (b.F) b.F.flash("#FFFFFF", 0.1);
    game.popText("AGAIN!", [b.x, b.y + 1.2, 3], { color: "#FFE066", size: 0.45 });
    game.note("D5", 0.05, { wave: "square", volume: 0.15 });
    game.vibrate(10);
    return;
  }
  const dist = Math.hypot(b.x - PLAYER.x, b.y - PLAYER.y);
  const close = dist < TUNE.closeAt;
  st.combo = Math.min(9, st.combo + 1);
  const mult = Math.min(5, st.combo);
  const pts = ((b.big ? TUNE.bigPoints : TUNE.points) + (close ? TUNE.closeBonus : 0)) * mult;
  addScore(st, game, pts);
  st.scares++;
  game.set("combo", st.combo);
  game.popText("+" + pts, [b.x, b.y + 0.9, 3], { color: "#FFFFFF", size: 0.5 });
  if (close) game.popText("CLOSE!", [b.x, b.y + 1.6, 3], { color: "#FF6B5B", size: 0.5 });
  if (st.combo >= 2) { game.popText("COMBO x" + mult, [0, PLAYER.y + 2.1, 3], { color: "#FFE066", size: 0.38 + mult * 0.04 }); beep(game, "combo", mult); }
  else beep(game, "point");
  game.burst([b.x, b.y - 0.5, 2], { color: "${LCD.ghost}", color2: "${LCD.ink}", count: 16, speed: 2.6, shape: "dot", size: 0.16 });
  game.vibrate(12);
  // It spins round and bolts for the nearest side.
  b.state = "flee"; b.t = 0;
  b.dir = b.x === 0 ? (st.rnd() < 0.5 ? -1 : 1) : Math.sign(b.x);
  b.vy = 2.2;
  b.speed = 7.5;
  const lvl = st.startLevel + Math.floor(st.scares / TUNE.perLevel);
  if (lvl > st.level) {
    st.level = lvl; game.set("level", lvl); st.lt = levelTune(lvl);
    game.wait(0.3, () => { beep(game, "faster"); game.popText("MORE BULLS!", [0, 6.0, 3], { color: "#FFFFFF", size: 0.55 }); });
  }
}
function provoke(st, game, b) {
  b.state = "charge"; b.t = 0;
  st.misses++; st.combo = 0; game.set("combo", 0);
  game.popText("ANGRY!", [b.x, b.y + 1.1, 3], { color: "#FF6B5B", size: 0.5 });
  game.note("C3", 0.15, { wave: "sawtooth", volume: 0.18 });
  beep(game, "miss");
  game.vibrate(25);
  if (st.misses >= TUNE.missesPerLife) { st.misses = 0; loseLife(st, game, "3 MISSES"); }
  showStatus(st, game);
}

// ---- score, lives ----
function addScore(st, game, pts) {
  const before = st.score;
  st.score += pts;
  game.set("score", st.score);
  segShow(st.seg, st.score);
  for (const at of TUNE.clearAt) if (before < at && st.score >= at && st.misses > 0) {
    st.misses = 0; showStatus(st, game);
    game.wait(0.3, () => { beep(game, "bonus"); game.popText("MISSES CLEARED", [0, 6.0, 3], { color: "#FFE066", size: 0.5 }); });
  }
}
function showStatus(st, game) {
  lightMarks(game, "Miss", st.misses);
  lightMarks(game, "Life", st.lives);
  game.set("lives", st.lives); game.set("misses", st.misses);
}
function toss(st, game, b) {
  st.freeze = 1.3; st.tossed = true; st.combo = 0; game.set("combo", 0);
  game.popText("OUCH!", [PLAYER.x, PLAYER.y + 2.2, 3], { color: "#FF6B5B", size: 0.7 });
  game.burst([PLAYER.x, PLAYER.y, 2], { color: "${LCD.ink}", color2: "#FFE066", count: 20, speed: 4, shape: "star" });
  game.shake(0.25, 0.4); game.flash("#FFFFFF", 0.15); game.vibrate(70);
  game.note("G4", 0.1, { wave: "square", volume: 0.2, slide: "G6" });
  const fig = st.figStand;
  if (fig) {
    fig.show();
    game.tween(fig, { position: [PLAYER.x, PLAYER.y + 2.2, 1.5], rotation: [0, 0, 200] }, 0.45, { ease: "out", then: () => game.tween(fig, { position: [PLAYER.x, PLAYER.y, 1.5], rotation: [0, 0, 360] }, 0.4, { ease: "in", then: () => fig.setRotation(0, 0, 0) }) });
  }
  // Every angry bull turns away while you get up.
  for (const o of st.bulls) if (o.state !== "run" && o.state !== "flee") { o.state = "flee"; o.dir = o.x >= 0 ? 1 : -1; o.vy = 2.2; o.speed = 6; }
  loseLife(st, game, null);
}
function loseLife(st, game, why) {
  st.lives--;
  showStatus(st, game);
  game.wait(0.25, () => beep(game, "hurt"));
  if (why) game.popText(why, [0, 6.0, 3], { color: "#FF6B5B", size: 0.5 });
  if (st.lives <= 0) gameOver(st, game);
}
// The feed's preview card plays itself: each bull that turns on you is tapped after a short
// reaction (big ones twice); now and then a slow one gets through, so the demo looks played.
function demoStep(st, game, dt) {
  for (const b of st.bulls) {
    if (b.state !== "notice" && b.state !== "charge" && b.state !== "stun") { b.botT = undefined; continue; }
    if (b.botT === undefined) b.botT = st.rnd() < 0.04 ? 4 : 0.35 + st.rnd() * 0.5;
    b.botT -= dt;
    if (b.botT <= 0) { b.botT = 0.25 + st.rnd() * 0.2; tapAt(st, game, b.x, b.y); return; }
  }
}
function gameOver(st, game) {
  if (st.over) return;
  st.over = true;
  game.wait(0.6, () => beep(game, "over"));
  const best = finishRound(game, st.score, "GAME OVER", [150, 450, 1000], st.scares + " bulls scared");
  // A feed keeps no best (no saved data): no "NEW BEST!" there.
  if (best && !game.feed.mode) game.wait(1.2, () => game.popText("NEW BEST!", [0, 1.5, 3], { color: "#FFE066", size: 0.7 }));
  // In a game feed the Results screen is the feed's end of the run (settings.feed.results).
  game.wait(1.9, () => game.showScreen("Results"));
}

behaviour("Bull run", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed);
    st.mode = String(game.get("gameMode") || "A") === "B" ? "B" : "A";
    st.rows = MODES[st.mode].rows;
    st.startLevel = MODES[st.mode].level; st.level = st.startLevel; st.lt = levelTune(st.level);
    st.t = 0; st.score = 0; st.lives = TUNE.lives; st.misses = 0; st.combo = 0; st.scares = 0;
    st.bulls = []; st.pool = []; st.queue = [];
    st.herdIn = 0.4; st.freeze = 0; st.ready = 1.2; st.safe = 0; st.shoo = 0; st.tossed = false; st.over = false;
    st.figStand = game.find("Runner"); st.figShoo = game.find("Runner shoo");
    st.seg = segInit(game, "Score", 5);
    game.set("score", 0); game.set("combo", 0); game.set("level", st.level);
    game.set("best", Number(game.get(st.mode === "B" ? "bestB" : "bestA") || 0));
    const near = game.find("Row 4 cobbles"); if (near) { if (st.rows >= 4) near.show(); else near.hide(); }
    segShow(st.seg, 0);
    showStatus(st, game);
    showRunner(st);
    beep(game, "start");
    game.wait(0.5, () => game.popText("Tap the bulls that charge!", [0, -2.4, 3], { color: "#FFFFFF", size: 0.36, life: 2.2 }));
    st.core = { spawnBull: (row, dir) => spawnBull(st, game, row, dir), tapAt: (x, y) => tapAt(st, game, x, y) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    if (st.shoo > 0) st.shoo -= dt;
    if (st.safe > 0) st.safe -= dt;
    if (st.ready > 0) { st.ready -= dt; showRunner(st); return; }
    if (st.freeze > 0) {
      st.freeze -= dt;
      if (st.freeze <= 0) { st.tossed = false; st.safe = 1.2; }
      for (const b of st.bulls.slice()) if (b.state === "flee") stepBull(st, game, b, dt);
      showRunner(st);
      return;
    }
    // The herd keeps coming: a bull, sometimes a few in a row.
    st.herdIn -= dt;
    if (st.herdIn <= 0) {
      const row = Math.floor(st.rnd() * st.rows), dir = st.rnd() < 0.5 ? -1 : 1;
      spawnBull(st, game, row, dir);
      const more = st.rnd() < 0.3 ? 1 + Math.floor(st.rnd() * 2) : 0;
      for (let i = 1; i <= more; i++) st.queue.push({ at: st.t + i * 0.55, row, dir });
      st.herdIn = st.lt.every * rand(st, 0.8, 1.25) + more * 0.4;
    }
    for (const q of st.queue.slice()) if (st.t >= q.at) { st.queue.splice(st.queue.indexOf(q), 1); spawnBull(st, game, q.row, q.dir); }
    for (const b of st.bulls.slice()) { stepBull(st, game, b, dt); if (st.over) return; }
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    showRunner(st);
  },
  on: {
    // In the feed's preview the demo plays: touches are the feed's (a tap on the card is Play).
    fingerDown(me, game, p) { if (p && p.world && game.feed.mode !== "preview") tapAt(this, game, p.world[0], p.world[1]); },
  },
});

function stepBull(st, game, b, dt) {
  b.t += dt;
  if (b.state === "run") {
    b.x += b.dir * b.speed * dt;
    if (b.noticeX !== null && b.dir * (b.x - b.noticeX) >= 0) {
      b.noticeX = null;
      if (chargers(st) < st.lt.chargers && st.safe <= 0) {
        b.state = "notice"; b.t = 0;
        game.popText("!", [b.x, b.y + 1.3, 3], { color: "#FF6B5B", size: 0.8, life: 0.7 });
        game.note("E3", 0.08, { wave: "sawtooth", volume: 0.16 }); game.note("E3", 0.12, { wave: "sawtooth", volume: 0.16, delay: 0.12 });
      }
    }
    if (b.dir * b.x > EDGE + 1.8) freeBull(st, b);
  } else if (b.state === "notice") {
    if (b.t >= st.lt.telegraph) { b.state = "charge"; b.t = 0; game.note("C4", 0.05, { wave: "square", volume: 0.12 }); }
  } else if (b.state === "stun") {
    if (b.t >= 0.4) { b.state = "charge"; b.t = 0; }
  } else if (b.state === "charge") {
    const dx = PLAYER.x - b.x, dy = PLAYER.y + 0.3 - b.y, d = Math.hypot(dx, dy) || 1;
    const sp = st.lt.charge * (b.big ? 0.85 : 1) * Math.min(1, 0.45 + b.t * 1.5);
    b.x += dx / d * sp * dt; b.y += dy / d * sp * dt;
    if (Math.floor(b.t * 6) !== Math.floor((b.t - dt) * 6)) beep(game, "tick", b.big ? "G4" : "C5");
    if (Math.hypot(b.x - PLAYER.x, b.y - PLAYER.y) < PLAYER.reach && st.safe <= 0) { toss(st, game, b); }
  } else if (b.state === "flee") {
    b.x += b.dir * b.speed * dt; b.y += b.vy * dt;
    if (Math.abs(b.x) > EDGE + 1.8 || b.y > ROW_Y[0] + 3) freeBull(st, b);
  }
  if (b.used) draw(st, b);
}
`;

// ---------- the project ----------

const BODY = '#D7263D', TRIM = '#FFE9B8';
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#FFE2D6', panel: 'rgba(92,12,24,0.92)', gold: '#FFD23C' };

/** The printed square: house fronts with balconies, cobbles, the fence with your gap. */
function scenery(): SceneObject[] {
  const P = LCD.print, top = SCREEN.cy + SCREEN.h / 2, bottom = SCREEN.cy - SCREEN.h / 2;
  const out: SceneObject[] = [];
  const s = (n: string, x: number, y: number, w: number, h: number, c: string, z = -2.6, parent?: string) => { const q = quad(n, [x, y, z], w, h, c, { ignoreTaps: true, ...(parent ? { parent } : {}) }); out.push(q); return q; };
  s('Score strip', 0, top - 0.75, SCREEN.w, 1.5, '#C3CCB5', -2.9);
  // House fronts along the top.
  for (let i = 0; i < 4; i++) {
    const x = -3.25 + i * 2.17;
    s(`House ${i + 1}`, x, 6.2 - 0.05, 2.0, 0.9, '#B9C2AB', -2.85);
    s(`House ${i + 1} door`, x - 0.45, 6.0, 0.4, 0.55, P, -2.8);
    s(`House ${i + 1} window`, x + 0.4, 6.25, 0.55, 0.35, P, -2.8);
    s(`House ${i + 1} balcony`, x + 0.4, 5.98, 0.8, 0.08, LCD.ink2, -2.75);
  }
  s('Street edge', 0, 5.7 - 0.02, SCREEN.w, 0.08, LCD.ink2, -2.7);
  // Cobbles: staggered rows of little stones, a band per herd row.
  ROW_Y.forEach((y, r) => {
    const band = quad(`Row ${r + 1} cobbles`, [0, y - 0.75, -2.85], SCREEN.w, 0.06, LCD.bg, { ignoreTaps: true, about: r === 3 ? 'The near row: Game B only.' : undefined });
    out.push(band);
    for (let i = 0; i < 9; i++) s(`Row ${r + 1} stone ${i + 1}`, -4.0 + i * 1.0 + (r % 2) * 0.5, 0, 0.5, 0.12, P, 0.01, band.id);
  });
  // The fence, with a gap where you stand.
  const fy = -2.55;
  for (const side of [-1, 1]) {
    s(`Fence rail ${side > 0 ? 'R' : 'L'}`, side * 2.6, fy + 0.25, 3.4, 0.12, LCD.ink2, -2.5);
    s(`Fence rail ${side > 0 ? 'R' : 'L'} 2`, side * 2.6, fy - 0.2, 3.4, 0.12, LCD.ink2, -2.5);
    for (let i = 0; i < 5; i++) s(`Fence post ${side > 0 ? 'R' : 'L'} ${i + 1}`, side * (1.05 + i * 0.78), fy, 0.14, 0.95, LCD.ink2, -2.5);
  }
  // Your doorway behind you.
  s('Doorway', 0, bottom + 1.7, 2.2, 3.4, P, -2.8);
  s('Doorway arch', 0, bottom + 3.45, 2.6, 0.18, LCD.ink2, -2.75);
  s('Pavement', 0, (fy + bottom) / 2, SCREEN.w, fy - bottom, '#C4CCB7', -2.95);
  return out;
}

function caseLook() {
  return caseParts({ body: BODY, trim: TRIM, title: 'BULL RUN', sub: 'GAME A · GAME B · ALARM', lcd: { cx: SCREEN.cx, cy: SCREEN.cy, w: SCREEN.w, h: SCREEN.h } });
}

export function bullRunProject(): Project {
  const p = newProject('Bull Run', '2d');
  p.example = 'bullrun';
  p.settings.ui = { theme: 'retro', primary: '#D7263D', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(92,12,24,0.92)', radius: 0 };
  p.variables = classicVariables([newVariable('lives', TUNE.lives), newVariable('misses', 0), newVariable('combo', 0), newVariable('level', 1)]);

  const script = newScript('Bull run', 'developer', BULL_RUN_SOURCE);
  script.steps = [
    'Bulls cross the square along three rows (four in Game B), left and right, sometimes a few in a line; they come from under the bezel and leave under it.',
    'Some notice you: a "!" and a snort, they paw the ground for a moment, then charge straight at you.',
    'Tap a charging bull to scare it off (big bulls with a nose ring need two taps): it spins round and bolts. Scares in a row build a combo (up to x5); a late scare is a CLOSE! bonus.',
    'A bull that reaches you tosses you (a life); tapping a calm bull makes it charge (a miss, three cost a life). Misses clear at 300 and 800 points. Every eight scares the herd is faster and angrier.',
  ];
  script.settings = [{ key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  const hud = playHud('Bull HUD', COLORS, [el({ type: 'text', text: 'COMBO x{combo}', anchor: 'top', align: 'center', size: 'small', color: '#FFD23C', showWhen: { name: 'combo', op: 'gte', value: 2 } })]);
  // A game feed keeps no saved best: the BEST line shows outside a feed only.
  for (const e of hud.elements) if (e.text === 'BEST {best}') e.showWhen = { name: 'feedMode', op: 'eq', value: '' };
  const pause = classicPause(COLORS);
  const results = classicResults(COLORS);
  const menuScr = menuScreen({
    title: 'BULL RUN', tagline: 'Stand your ground!', modeA: '3 rows', modeB: '4 rows, faster herd',
    howTo: ['Tap a bull that charges at you to scare it off', 'Big bulls need two taps', "Leave the calm ones alone: they'll get angry!"],
  }, COLORS);
  p.screens = [hud, pause, results, menuScr];

  const play = flatScene('Play', BODY, ORTHO);
  play.about = 'The pocket game: the square, you in the gap of the fence, hidden bull templates. The Bull run script runs the herd.';
  play.hud = [hud.id];
  const figs: SceneObject[] = [
    ...pixelArt('Runner', RUNNER, PX, [PLAYER.x, PLAYER.y, 1.5], INK, { about: 'You, in the gap of the fence.' }),
    ...pixelArt('Runner shoo', RUNNER_SHOO, PX, [PLAYER.x, PLAYER.y, 1.5], INK, { visible: false, about: 'You, shooing a bull with the newspaper.' }),
  ];
  const templates: SceneObject[] = [];
  const add = (name: string, art: string[], px: number, about: string) => { const t = pixelArt(name, art, px, [0, 0, 0], INK); template(t[0], about); templates.push(...t); };
  add('Bull side R', BULL_SIDE, PX, 'Template: a bull running right.');
  add('Bull side L', mirror(BULL_SIDE), PX, 'Template: a bull running left.');
  add('Bull front', BULL_FRONT, PX, 'Template: a bull charging at you.');
  add('Big bull side R', BIG_SIDE, BIG_PX, 'Template: a big bull running right (two taps).');
  add('Big bull side L', mirror(BIG_SIDE), BIG_PX, 'Template: a big bull running left.');
  add('Big bull front', BIG_FRONT, BIG_PX, 'Template: a big bull charging.');
  const ctrl = newObject('group', 'Square', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Bull run script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  const status = () => statusRow(SCREEN.cy + SCREEN.h / 2 - 0.75, HEAD);
  play.objects.push(...caseLook(), ...scenery(), ...status(), ...figs, ...templates, ...grille(3.3, -8.9), ctrl);
  play.rules = [
    rule('Save the best', 'score', [when('varChanged', { name: 'bestA' })], [act('save')], 'A new best in Game A is saved on the device.'),
    rule('Save the best B', 'score', [when('varChanged', { name: 'bestB' })], [act('save')], 'A new best in Game B is saved on the device.'),
  ];

  const menu = flatScene('Menu', BODY, ORTHO);
  menu.about = 'The title: the pocket game with a still of the herd.';
  menu.hud = [menuScr.id];
  const still: SceneObject[] = [
    ...pixelArt('Menu bull 1', BULL_SIDE, PX, [-1.8, ROW_Y[0], 0.2], INK),
    ...pixelArt('Menu bull 2', mirror(BIG_SIDE), BIG_PX, [1.9, ROW_Y[1], 0.2], INK),
    ...pixelArt('Menu bull 3', BULL_FRONT, PX * 1.1, [0.6, ROW_Y[2] - 1.2, 1], INK),
    ...pixelArt('Menu runner', RUNNER_SHOO, PX, [PLAYER.x, PLAYER.y, 1.5], INK),
  ];
  menu.objects.push(...caseLook(), ...scenery(), ...status(), ...still, ...grille(3.3, -8.9));
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
