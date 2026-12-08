/**
 * Brick Blitz: a bright retro brick breaker in portrait, on a pocket arcade with a colour screen.
 * Drag anywhere to slide the paddle, lift your finger to launch the ball, and break every brick on
 * the board. Silver bricks take two hits, armoured ones three, gold ones never break. Broken bricks
 * sometimes drop a capsule: W widens the paddle, M splits every ball in three, S slows the ball, L
 * fires twin lasers, + is an extra ball. Hitting bricks one after another without the ball touching
 * the paddle builds a chain bonus. 24 boards, three balls per board, one to three stars (by balls
 * lost), saved progress and a level select.
 *
 * Built like the other examples: the 13 × 12 brick grid is ordinary scene objects ("Brick r-c") the
 * "Brick blitz" developer script colours, shows and hides per board; balls, capsules and lasers are
 * small pools of objects; the ball physics (walls, paddle angles, brick sides) is in the script. The
 * level select is the shared Level picker (arcadekit.ts); HUD, pause and results are screens.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { BEEP_JS, ORTHO, RNG_JS, SEG_JS, caseParts, grille, segDigits } from './common';

// ---------- the field ----------

export const SCREEN = { cx: 0, cy: 0.6, w: 8.6, h: 14.4 };
export const FIELD = { left: -4.05, right: 4.05, top: 6.2, lost: -6.55 };
export const COLS = 13, ROWS = 12;
export const BRICK = { w: (FIELD.right - FIELD.left) / COLS, h: 0.34, top: 5.8 };
export const PADDLE = { y: -5.25, w: 1.7, h: 0.3, wide: 1.55 };
export const BALL_R = 0.13;

/** Brick kinds: hits to break (0 = never), points, colours (by hits left). */
export const KINDS: Record<string, { hits: number; points: number; colors: string[] }> = {
  '1': { hits: 1, points: 60, colors: ['#FF4D6D'] },
  '2': { hits: 1, points: 50, colors: ['#FF9F1C'] },
  '3': { hits: 1, points: 40, colors: ['#FFE14A'] },
  '4': { hits: 1, points: 30, colors: ['#3DDC84'] },
  '5': { hits: 1, points: 20, colors: ['#3AA0FF'] },
  '6': { hits: 1, points: 20, colors: ['#B66DFF'] },
  S: { hits: 2, points: 50, colors: ['#8C96A3', '#D5DCE5'] },
  T: { hits: 3, points: 80, colors: ['#4B3FB8', '#6E62E0', '#A39BFF'] },
  G: { hits: 0, points: 0, colors: ['#E0A526'] },
};

export interface Board { name: string; map: string[] }

/** The 24 boards (13 columns; '.' empty, 1-6 colours, S silver, T armoured, G gold). */
export const BOARDS: Board[] = [
  { name: 'Warm up', map: ['.............', '1111111111111', '2222222222222', '3333333333333', '4444444444444', '5555555555555'] },
  { name: 'Pyramid', map: ['......1......', '.....121.....', '....12321....', '...1234321...', '..123454321..', '.12345654321.'] },
  { name: 'Silver line', map: ['SSSSSSSSSSSSS', '.............', '3333333333333', '.............', '5555555555555', '5555555555555'] },
  { name: 'Checkers', map: ['1.2.3.4.5.6.1', '.1.2.3.4.5.6.', '2.3.4.5.6.1.2', '.2.3.4.5.6.1.', '3.4.5.6.1.2.3', '.3.4.5.6.1.2.'] },
  { name: 'Invader', map: ['...4.....4...', '....4...4....', '...4444444...', '..44.444.44..', '.44444444444.', '.4.4444444.4.', '.4.4.....4.4.', '....44.44....'] },
  { name: 'Fortress', map: ['G...........G', 'G.SSSSSSSSS.G', 'G.111111111.G', 'G.222222222.G', 'G.333333333.G', 'G...........G'] },
  { name: 'Diamond', map: ['......6......', '.....666.....', '....65556....', '...6544456...', '..654333456..', '...6544456...', '....65556....', '.....666.....', '......6......'] },
  { name: 'Armour', map: ['2222222222222', '2TTTTTTTTTTT2', '2T3333333333T', '2TTTTTTTTTTT2', '2222222222222'] },
  { name: 'Columns', map: ['1.2.3.4.5.6.1', '1.2.3.4.5.6.1', '1.2.3.4.5.6.1', 'S.S.S.S.S.S.S', '1.2.3.4.5.6.1', '1.2.3.4.5.6.1'] },
  { name: 'Gold rain', map: ['3333333333333', '4444444444444', '..G...G...G..', '5555555555555', '6666666666666', '.G...G...G...'] },
  { name: 'Heart', map: ['..11.....11..', '.1111...1111.', '1111111111111', '1111111111111', '.11111111111.', '..111111111..', '...1111111...', '....11111....', '.....111.....', '......1......'] },
  { name: 'Zigzag', map: ['SS...........', '2SS..........', '22SS.........', '222SS........', '3333SS.......', '33333SS......', '444444SS.....', '4444444SS....', '55555555SS...', '666666666SS..'] },
  { name: 'Towers', map: ['TT.........TT', '11.........11', '22....G....22', '33...343...33', '44..34543..44', '55.3456543.55', '66SSSSSSSSS66'] },
  { name: 'Smile', map: ['...5555555...', '..555555555..', '.55.55555.55.', '.55555555555.', '.555.....555.', '..555555555..', '...5555555...'] },
  { name: 'Brick wall', map: ['S1S1S1S1S1S1S', '2S2S2S2S2S2S2', 'S3S3S3S3S3S3S', '4S4S4S4S4S4S4', 'S5S5S5S5S5S5S'] },
  { name: 'Gold gates', map: ['6666666666666', '5555555555555', '4444444444444', '3333333333333', '2222222222222', '.............', 'GG..GGGGG..GG'] },
  { name: 'Arrow', map: ['......T......', '.....T1T.....', '....T121T....', '...T12321T...', '..T1234321T..', '......3......', '......3......', '......3......'] },
  { name: 'Starship', map: ['......6......', '.....666.....', '....66S66....', '...6655566...', '..665444566..', '.66S43334S66.', '666.4.3.4.666', '6...4...4...6'] },
  { name: 'Bumpers', map: ['1111111111111', '1G.........G1', '2222222222222', '.....GGG.....', '3333333333333', 'G...........G', '4444444444444'] },
  { name: 'Iron heart', map: ['..TT.....TT..', '.TTTT...TTTT.', 'TTSSTT.TTSSTT', 'TTSSSTTTSSSTT', '.TTSSSSSSSTT.', '..TTSSSSSTT..', '...TTSSSTT...', '....TTSTT....', '.....TTT.....', '......T......'] },
  { name: 'Rainbow', map: ['..111111111..', '.12222222221.', '1233333333321', '1234444444321', '1234555554321', '1234.....4321', '123.......321', '12.........21'] },
  { name: 'Bunker', map: ['G.G.G.G.G.G.G', 'TTTTTTTTTTTTT', 'SSSSSSSSSSSSS', '6666666666666', '5555555555555', '4444444444444', 'G...G...G...G'] },
  { name: 'Crossfire', map: ['T...........T', '.T....S....T.', '..T..SSS..T..', '...TSS1SST...', '..T..SSS..T..', '.T....S....T.', 'T...........T', '1234565432123'] },
  { name: 'Final blitz', map: ['TTTTTTTTTTTTT', '6666666666666', '5SSSSSSSSSSS5', '54TTTTTTTTT45', '5433333333345', '5432222222345', 'G43211111234G', 'GG.........GG'] },
];

/** Capsules: letter, colour, weight. */
export const POWERS = {
  W: { name: 'WIDE', color: '#3AA0FF', weight: 4, secs: 14 },
  M: { name: 'MULTI', color: '#FF4D6D', weight: 3, secs: 0 },
  S: { name: 'SLOW', color: '#3DDC84', weight: 3, secs: 10 },
  L: { name: 'LASER', color: '#FF9F1C', weight: 3, secs: 10 },
  E: { name: '+1 BALL', color: '#B66DFF', weight: 1, secs: 0 },
} as const;
export const TUNE = { lives: 3, maxLives: 5, drop: 0.14, capsuleSpeed: 2.6, laserEvery: 0.38, laserSpeed: 15, speedUp: 0.02, maxBoost: 1.3, chain: 5, serveAuto: 4, stuck: 10, balls: 6, capsules: 3, lasers: 8 };
export function ballSpeed(level: number) { return 6.6 + 0.11 * (level - 1); }
/** Boards in one run of the game feed (Swipe & Play): the first ones, then the run is over. */
export const FEED_BOARDS = 2;

// ---------- the script ----------

export const BRICK_BLITZ_SOURCE = `// Brick blitz: drag to move the paddle, lift to launch; break every breakable brick.
const BOARDS = ${JSON.stringify(BOARDS)};
const KINDS = ${JSON.stringify(KINDS)};
const POWERS = ${JSON.stringify(POWERS)};
const FIELD = ${JSON.stringify(FIELD)}, BRICK = ${JSON.stringify(BRICK)}, PADDLE = ${JSON.stringify(PADDLE)};
const COLS = ${COLS}, ROWS = ${ROWS}, BALL_R = ${BALL_R};
const TUNE = ${JSON.stringify(TUNE)};
const FEED_BOARDS = ${FEED_BOARDS};
${RNG_JS}${SEG_JS}${BEEP_JS}${PROGRESS_JS}
function ballSpeed(level) { return 6.6 + 0.11 * (level - 1); }
function bx(c) { return FIELD.left + (c + 0.5) * BRICK.w; }
function by(r) { return BRICK.top - r * BRICK.h; }

// ---- board ----
function buildBoard(st, game) {
  st.grid = [];
  st.left = 0;
  for (let r = 0; r < ROWS; r++) {
    const row = [];
    const line = st.board.map[r] || "";
    for (let c = 0; c < COLS; c++) {
      const ch = line[c] || ".";
      const a = game.find("Brick " + r + "-" + c);
      const k = KINDS[ch];
      if (!k) { if (a) a.hide(); row.push(null); continue; }
      const b = { r, c, ch, hp: k.hits, a, x: bx(c), y: by(r) };
      if (k.hits > 0) st.left++;
      paintBrick(b);
      if (a) { a.show(); a.setScale(0.01, 0.01, 1); const s = b; game.wait(0.015 * (r + c), () => s.a && s.hp !== -1 && game.tween(s.a, { scale: [1, 1, 1] }, 0.25, { ease: "back" })); }
      row.push(b);
    }
    st.grid.push(row);
  }
  for (let r = st.board.map.length; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const a = game.find("Brick " + r + "-" + c); if (a) a.hide(); }
}
function paintBrick(b) {
  if (!b.a) return;
  const k = KINDS[b.ch];
  const col = k.hits === 0 ? k.colors[0] : k.colors[Math.max(0, Math.min(k.colors.length - 1, b.hp - 1))];
  b.a.setColor(col);
}
function hitBrick(st, game, b, byLaser) {
  const k = KINDS[b.ch];
  if (k.hits === 0) { if (b.a) b.a.flash("#FFFFFF", 0.08); game.note("C7", 0.03, { wave: "square", volume: 0.08 }); return; }
  b.hp--;
  if (b.hp > 0) { paintBrick(b); if (b.a) b.a.flash("#FFFFFF", 0.08); game.note("A5", 0.04, { wave: "square", volume: 0.12 }); return; }
  st.grid[b.r][b.c] = null;
  b.hp = -1;
  st.left--;
  if (b.a) { const a = b.a; game.tween(a, { scale: [1.3, 0.1, 1] }, 0.12, { then: () => a.hide() }); }
  if (!byLaser) st.chain++;
  const bonus = st.chain > 1 ? (st.chain - 1) * TUNE.chain : 0;
  const pts = k.points + bonus;
  st.score += pts;
  game.set("score", st.score);
  segShow(st.seg, st.score);
  game.burst([b.x, b.y, 1], { color: k.colors[k.colors.length - 1], color2: "#FFFFFF", count: 10, speed: 2.4, shape: "square", size: 0.1 });
  const step = Math.min(14, st.chain);
  game.note(60 + [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24][step], 0.06, { wave: "square", volume: 0.13 });
  if (st.chain >= 4 && st.chain % 2 === 0) game.popText("CHAIN x" + st.chain, [b.x, b.y - 0.4, 3], { color: "#FFE14A", size: 0.42 });
  if (st.rnd() < TUNE.drop) dropCapsule(st, game, b.x, b.y);
  if (st.left <= 0) win(st, game);
}

// ---- balls ----
function newBall(st, game, x, y, vx, vy) {
  const slot = st.ballPool.find((s) => !s.used);
  if (!slot) return null;
  slot.used = true;
  const ball = { x, y, vx, vy, a: slot.a, slot };
  st.balls.push(ball);
  if (ball.a) { ball.a.show(); ball.a.setPosition(x, y, 1); }
  return ball;
}
function dropBall(st, ball) {
  const i = st.balls.indexOf(ball); if (i >= 0) st.balls.splice(i, 1);
  ball.slot.used = false;
  if (ball.a) ball.a.hide();
}
function speedNow(st) { return ballSpeed(st.levelNo) * st.boost * (st.slow > 0 ? 0.7 : 1); }
function setSpeed(ball, s) {
  const v = Math.hypot(ball.vx, ball.vy) || 1;
  ball.vx = ball.vx / v * s; ball.vy = ball.vy / v * s;
  // Never too flat: keep some climb or fall.
  if (Math.abs(ball.vy) < s * 0.3) { ball.vy = (ball.vy < 0 ? -1 : 1) * s * 0.3; ball.vx = Math.sign(ball.vx || 1) * Math.sqrt(s * s - ball.vy * ball.vy); }
}
function serve(st, game) {
  st.serving = false; st.serveT = 0;
  const b = newBall(st, game, st.px, PADDLE.y + PADDLE.h / 2 + BALL_R + 0.01, 0, 0);
  if (!b) return;
  const ang = (st.rnd() * 30 - 15) * Math.PI / 180, s = speedNow(st);
  b.vx = Math.sin(ang) * s; b.vy = Math.cos(ang) * s;
  if (st.held) st.held.hide();
  st.chain = 0;
  game.note("C5", 0.05, { wave: "square", volume: 0.14 }); game.note("G5", 0.07, { wave: "square", volume: 0.14, delay: 0.05 });
}
function stepBall(st, game, ball, h) {
  ball.x += ball.vx * h; ball.y += ball.vy * h;
  if (ball.x - BALL_R < FIELD.left) { ball.x = FIELD.left + BALL_R; ball.vx = Math.abs(ball.vx); wallBeep(game); }
  if (ball.x + BALL_R > FIELD.right) { ball.x = FIELD.right - BALL_R; ball.vx = -Math.abs(ball.vx); wallBeep(game); }
  if (ball.y + BALL_R > FIELD.top) { ball.y = FIELD.top - BALL_R; ball.vy = -Math.abs(ball.vy); wallBeep(game); }
  // The paddle: the further from its centre, the steeper the bounce.
  const pw = PADDLE.w * (st.wide > 0 ? PADDLE.wide : 1);
  const top = PADDLE.y + PADDLE.h / 2;
  if (ball.vy < 0 && ball.y - BALL_R <= top && ball.y >= PADDLE.y - PADDLE.h && Math.abs(ball.x - st.px) <= pw / 2 + BALL_R) {
    const off = Math.max(-1, Math.min(1, (ball.x - st.px) / (pw / 2)));
    const ang = off * 62 * Math.PI / 180;
    st.boost = Math.min(TUNE.maxBoost, st.boost + TUNE.speedUp);
    const s = speedNow(st);
    ball.vx = Math.sin(ang) * s; ball.vy = Math.cos(ang) * s;
    ball.y = top + BALL_R;
    st.chain = 0;
    game.note("E5", 0.04, { wave: "square", volume: 0.14 });
    if (st.paddle) { st.paddle.setScale((st.wide > 0 ? PADDLE.wide : 1) * 1.04, 0.8, 1); game.wait(0.07, () => st.paddle && st.paddle.setScale(st.wide > 0 ? PADDLE.wide : 1, 1, 1)); }
  }
  // Bricks: the most overlapped one near the ball bounces it off the side it hit.
  const c0 = Math.max(0, Math.floor((ball.x - BALL_R - FIELD.left) / BRICK.w)), c1 = Math.min(COLS - 1, Math.floor((ball.x + BALL_R - FIELD.left) / BRICK.w));
  const r0 = Math.max(0, Math.floor((BRICK.top + BRICK.h / 2 - ball.y - BALL_R) / BRICK.h)), r1 = Math.min(ROWS - 1, Math.floor((BRICK.top + BRICK.h / 2 - ball.y + BALL_R) / BRICK.h));
  let hit = null, best = 0, hx = 0, hy = 0;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const b = st.grid[r] && st.grid[r][c];
    if (!b) continue;
    const ox = BRICK.w / 2 + BALL_R - Math.abs(ball.x - b.x), oy = BRICK.h / 2 + BALL_R - Math.abs(ball.y - b.y);
    if (ox <= 0 || oy <= 0) continue;
    const o = Math.min(ox, oy);
    if (o > best) { best = o; hit = b; hx = ox; hy = oy; }
  }
  if (hit) {
    if (hx < hy) { ball.vx = ball.x < hit.x ? -Math.abs(ball.vx) : Math.abs(ball.vx); ball.x += (ball.x < hit.x ? -1 : 1) * hx; }
    else { ball.vy = ball.y < hit.y ? -Math.abs(ball.vy) : Math.abs(ball.vy); ball.y += (ball.y < hit.y ? -1 : 1) * hy; }
    st.sinceHit = 0;
    hitBrick(st, game, hit, false);
  }
}
function wallBeep(game) { game.note("C5", 0.025, { wave: "square", volume: 0.06 }); }

// ---- capsules and lasers ----
function dropCapsule(st, game, x, y) {
  const slot = st.capPool.find((s) => !s.used);
  if (!slot) return;
  const keys = Object.keys(POWERS);
  let sum = 0; for (const k of keys) sum += POWERS[k].weight;
  let u = st.rnd() * sum, kind = keys[0];
  for (const k of keys) { u -= POWERS[k].weight; if (u <= 0) { kind = k; break; } }
  if (kind === "E" && st.lives >= TUNE.maxLives) kind = "W";
  slot.used = true;
  const cap = { x, y, kind, slot, a: slot.a };
  st.caps.push(cap);
  if (cap.a) { cap.a.show(); cap.a.setColor(POWERS[kind].color); cap.a.setPosition(x, y, 1.2); }
  if (slot.label) slot.label.setText(kind === "E" ? "+" : kind);
}
function takeCapsule(st, game, cap) {
  const P = POWERS[cap.kind];
  game.popText(P.name, [cap.x, cap.y + 0.6, 3], { color: P.color, size: 0.5 });
  game.note("C6", 0.06, { wave: "square", volume: 0.14 }); game.note("E6", 0.06, { wave: "square", volume: 0.14, delay: 0.06 }); game.note("G6", 0.1, { wave: "square", volume: 0.14, delay: 0.12 });
  game.vibrate(15);
  if (cap.kind === "W") { st.wide = P.secs; if (st.paddle) st.paddle.setScale(PADDLE.wide, 1, 1); }
  if (cap.kind === "S") { st.slow = P.secs; for (const b of st.balls) setSpeed(b, speedNow(st)); }
  if (cap.kind === "L") { st.laser = P.secs; st.laserT = 0; }
  if (cap.kind === "E") { st.lives = Math.min(TUNE.maxLives, st.lives + 1); showLives(st, game); }
  if (cap.kind === "M") {
    for (const b of st.balls.slice()) {
      const s = Math.hypot(b.vx, b.vy) || speedNow(st);
      for (const d of [-25, 25]) {
        const a = Math.atan2(b.vx, b.vy) + d * Math.PI / 180;
        newBall(st, game, b.x, b.y, Math.sin(a) * s, Math.cos(a) * s);
      }
    }
  }
}
function fireLasers(st, game) {
  const pw = PADDLE.w * (st.wide > 0 ? PADDLE.wide : 1);
  for (const dx of [-pw / 2 + 0.15, pw / 2 - 0.15]) {
    const slot = st.laserPool.find((s) => !s.used);
    if (!slot) return;
    slot.used = true;
    const l = { x: st.px + dx, y: PADDLE.y + 0.3, slot, a: slot.a };
    st.lasers.push(l);
    if (l.a) { l.a.show(); l.a.setPosition(l.x, l.y, 1); }
  }
  game.note("A6", 0.03, { wave: "sawtooth", volume: 0.06, slide: "A5" });
}

// ---- the feed's preview: a demo player ----
/** Where a ball will cross the paddle's top, its walls bounced (bricks aside); null when it is going up. */
function landingX(ball) {
  const top = PADDLE.y + PADDLE.h / 2 + BALL_R;
  if (ball.vy >= 0 || ball.y < top) return null;
  const t = (ball.y - top) / -ball.vy, lo = FIELD.left + BALL_R, w = FIELD.right - BALL_R - lo;
  let x = ball.x + ball.vx * t - lo;
  x = ((x % (2 * w)) + 2 * w) % (2 * w);
  return lo + (x > w ? 2 * w - x : x);
}
// The preview card plays itself: launch after a moment, slide under the ball that lands first
// (hitting it a little off centre for an angle), fetch capsules when no ball is coming down.
function demoStep(st, game, dt) {
  if (st.serving) {
    if (st.botServe === null || st.botServe === undefined) st.botServe = 0.6 + st.rnd() * 0.5;
    st.botServe -= dt;
    if (st.botServe <= 0) { st.botServe = null; serve(st, game); }
    return;
  }
  let goal = null, soon = Infinity;
  for (const b of st.balls) {
    const x = landingX(b);
    if (x === null) continue;
    const t = (b.y - PADDLE.y) / -b.vy;
    if (t < soon) { soon = t; goal = x; }
  }
  if (goal !== null) {
    if (st.botOff === null || st.botOff === undefined) st.botOff = (st.rnd() - 0.5) * PADDLE.w * 0.7;
    goal += st.botOff;
  } else {
    st.botOff = null;
    for (const c of st.caps) if (goal === null || c.y < soon) { soon = c.y; goal = c.x; }
    if (goal === null && st.balls.length) goal = st.balls[0].x;
  }
  if (goal === null) return;
  const step = 13 * dt, d = goal - st.tx;
  st.tx += Math.abs(d) <= step ? d : Math.sign(d) * step;
}

// ---- lives, win, lose ----
function showLives(st, game) {
  let t = ""; for (let i = 0; i < st.lives; i++) t += "●";
  game.set("lives", st.lives); game.set("livesText", t);
}
function lostBall(st, game) {
  st.lives--; st.lost++;
  showLives(st, game);
  st.wide = 0; st.slow = 0; st.laser = 0; st.chain = 0;
  if (st.paddle) st.paddle.setScale(1, 1, 1);
  game.shake(0.15, 0.3); game.flash("#FF4D6D", 0.12); game.vibrate(40);
  beep(game, "miss");
  for (const c of st.caps.slice()) { c.slot.used = false; if (c.a) c.a.hide(); }
  st.caps.length = 0;
  if (st.lives <= 0) { lose(st, game); return; }
  game.popText(st.lives === 1 ? "LAST BALL!" : "BALL LOST", [0, 0, 3], { color: "#FF4D6D", size: 0.6 });
  st.serving = true; st.serveT = 0;
  if (st.held) st.held.show();
}
function win(st, game) {
  if (st.over) return;
  st.over = true;
  const stars = st.lost === 0 ? 3 : st.lost === 1 ? 2 : 1;
  const bonus = st.lives * 100;
  st.score += bonus; game.set("score", st.score); segShow(st.seg, st.score);
  const best = recordLevel(game, st.levelNo, stars, st.score, String(st.score), false);
  game.set("won", true);
  game.set("resultTitle", stars === 3 ? "PERFECT!" : "CLEARED!");
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", "Score " + st.score + (best ? "  BEST!" : ""));
  game.set("resultLine2", st.board.name + "  ·  balls left bonus +" + bonus);
  // A game feed's run is the first few boards (settings.feed.results takes the Results screen).
  game.set("canNext", st.levelNo < (game.feed.mode === "play" ? FEED_BOARDS : BOARDS.length));
  for (const b of st.balls.slice()) dropBall(st, b);
  beep(game, "bonus");
  game.wait(0.35, () => game.sound("cheer", 0.6));
  game.burst([0, 2, 2], { color: "#FFE14A", color2: "#FF4D6D", count: 70, speed: 6, shape: "star" });
  game.flash("#FFFFFF", 0.2);
  game.wait(1.3, () => game.showScreen("Results"));
}
function lose(st, game) {
  if (st.over) return;
  st.over = true;
  game.set("won", false);
  game.set("resultTitle", "GAME OVER");
  game.set("resultStars", "");
  game.set("resultLine1", "Score " + st.score + "  ·  " + st.left + " bricks left");
  game.set("resultLine2", "Aim with the paddle edge: the ball flies steeper");
  game.set("canNext", false);
  beep(game, "over");
  game.wait(1.2, () => game.showScreen("Results"));
}

behaviour("Brick blitz", {
  settings: { level: 0, seed: 0 },
  start(me, game) {
    const st = this;
    st.levelNo = Math.max(1, Math.min(BOARDS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    st.board = BOARDS[st.levelNo - 1];
    st.rnd = makeRng(st.seed);
    st.score = 0; st.lives = TUNE.lives; st.lost = 0; st.chain = 0; st.boost = 1; st.over = false;
    st.wide = 0; st.slow = 0; st.laser = 0; st.laserT = 0; st.sinceHit = 0;
    st.px = 0; st.tx = 0; st.serving = true; st.serveT = 0; st.down = false;
    st.balls = []; st.caps = []; st.lasers = [];
    st.ballPool = []; st.capPool = []; st.laserPool = [];
    for (let i = 1; i <= TUNE.balls; i++) { const a = game.find("Ball " + i); if (a) a.hide(); st.ballPool.push({ a, used: false }); }
    for (let i = 1; i <= TUNE.capsules; i++) { const a = game.find("Capsule " + i); if (a) a.hide(); st.capPool.push({ a, label: game.find("Capsule " + i + " label"), used: false }); }
    for (let i = 1; i <= TUNE.lasers; i++) { const a = game.find("Laser " + i); if (a) a.hide(); st.laserPool.push({ a, used: false }); }
    st.paddle = game.find("Paddle"); st.held = game.find("Held ball");
    st.seg = segInit(game, "Score", 5, "#FFE14A", "#2A2342");
    segShow(st.seg, 0);
    game.set("level", st.levelNo); game.set("levelName", st.board.name); game.set("score", 0); game.set("won", false); game.set("canNext", false);
    game.set("power", "");
    showLives(st, game);
    buildBoard(st, game);
    beep(game, "start");
    game.popText(st.board.name, [0, 0.2, 3], { color: "#FFFFFF", size: 0.6, life: 1.6 });
    game.wait(0.6, () => game.popText("Drag to move · lift to launch", [0, -2.2, 3], { color: "#FFE14A", size: 0.34, life: 2 }));
    st.core = { serve: () => serve(st, game), hitBrick: (r, c) => st.grid[r][c] && hitBrick(st, game, st.grid[r][c], false), take: (k) => takeCapsule(st, game, { kind: k, x: 0, y: 0 }), newBall: (x, y, vx, vy) => newBall(st, game, x, y, vx, vy) };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    // Paddle follows the finger.
    const pw = PADDLE.w * (st.wide > 0 ? PADDLE.wide : 1);
    st.px = Math.max(FIELD.left + pw / 2, Math.min(FIELD.right - pw / 2, st.tx));
    if (st.paddle) st.paddle.setPosition(st.px, PADDLE.y, 1);
    if (st.serving) {
      st.serveT += dt;
      if (st.held) st.held.setPosition(st.px, PADDLE.y + PADDLE.h / 2 + BALL_R + 0.01, 1);
      if (st.serveT > TUNE.serveAuto) serve(st, game);
    }
    // Timers.
    if (st.wide > 0) { st.wide -= dt; if (st.wide <= 0 && st.paddle) st.paddle.setScale(1, 1, 1); }
    if (st.slow > 0) { st.slow -= dt; if (st.slow <= 0) for (const b of st.balls) setSpeed(b, speedNow(st)); }
    if (st.laser > 0) { st.laser -= dt; st.laserT -= dt; if (st.laserT <= 0 && st.balls.length) { st.laserT = TUNE.laserEvery; fireLasers(st, game); } }
    const pw2 = st.wide > 0 ? "WIDE " + Math.ceil(st.wide) : "", sl = st.slow > 0 ? "SLOW " + Math.ceil(st.slow) : "", la = st.laser > 0 ? "LASER " + Math.ceil(st.laser) : "";
    game.set("power", [pw2, sl, la].filter(Boolean).join("  "));
    // Balls, in small steps so they never skip a brick.
    for (const ball of st.balls.slice()) {
      const s = Math.hypot(ball.vx, ball.vy);
      const n = Math.max(1, Math.ceil(s * dt / 0.07));
      for (let i = 0; i < n && !st.over; i++) stepBall(st, game, ball, dt / n);
      if (st.over) return;
      if (ball.a) ball.a.setPosition(ball.x, ball.y, 1);
      if (ball.y < FIELD.lost) { dropBall(st, ball); if (!st.balls.length) { lostBall(st, game); if (st.over) return; } }
    }
    // A ball looping without touching a brick gets a nudge.
    st.sinceHit += dt;
    if (st.sinceHit > TUNE.stuck && st.balls.length) {
      st.sinceHit = 0;
      for (const b of st.balls) { const s = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vx, b.vy) + (st.rnd() < 0.5 ? -1 : 1) * 0.2; b.vx = Math.sin(a) * s; b.vy = Math.cos(a) * s; setSpeed(b, s); }
    }
    // Capsules fall; the paddle catches them.
    for (const cap of st.caps.slice()) {
      cap.y -= TUNE.capsuleSpeed * dt;
      if (cap.a) cap.a.setPosition(cap.x, cap.y, 1.2);
      const caught = Math.abs(cap.y - PADDLE.y) < 0.35 && Math.abs(cap.x - st.px) < pw / 2 + 0.3;
      if (caught || cap.y < FIELD.lost) {
        st.caps.splice(st.caps.indexOf(cap), 1); cap.slot.used = false; if (cap.a) cap.a.hide();
        if (caught) takeCapsule(st, game, cap);
      }
    }
    // Lasers fly up and break the first brick they meet.
    for (const l of st.lasers.slice()) {
      l.y += TUNE.laserSpeed * dt;
      let gone = l.y > FIELD.top;
      const c = Math.floor((l.x - FIELD.left) / BRICK.w), r = Math.floor((BRICK.top + BRICK.h / 2 - l.y) / BRICK.h);
      if (!gone && c >= 0 && c < COLS && r >= 0 && r < ROWS && st.grid[r][c]) { hitBrick(st, game, st.grid[r][c], true); gone = true; }
      if (gone) { st.lasers.splice(st.lasers.indexOf(l), 1); l.slot.used = false; if (l.a) l.a.hide(); }
      else if (l.a) l.a.setPosition(l.x, l.y, 1);
      if (st.over) return;
    }
  },
  on: {
    // In the feed's preview the demo plays: touches are the feed's (a tap on the card is Play).
    pointerDown(me, game, p) { if (game.feed.mode === "preview") return; if (p && p.world) { this.tx = p.world[0]; this.down = true; } },
    pointerMove(me, game, p) { if (game.feed.mode === "preview") return; if (p && p.world) this.tx = p.world[0]; },
    // A cancelled release is a vertical swipe the feed took (to the next game): no launch.
    pointerUp(me, game, p) { this.down = false; if (game.feed.mode === "preview" || (p && p.cancelled)) return; if (this.serving && !this.over) serve(this, game); },
    keyDown(me, game, key) { if (game.feed.mode === "preview") return; if (key === "ArrowLeft") this.tx = this.px - 0.8; if (key === "ArrowRight") this.tx = this.px + 0.8; if (key === " " && this.serving) serve(this, game); },
  },
});
`;

// ---------- the project ----------

const BODY = '#5B2A86', TRIM = '#FFE14A', SCR = '#0E0B1A';
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE14A', dim: '#D9C8F0', panel: 'rgba(30,12,52,0.92)', gold: '#FFD23C' };

function caseLook() {
  return caseParts({ body: BODY, trim: TRIM, title: 'BRICK BLITZ', sub: 'COLOUR ARCADE · 24 BOARDS', lcd: { cx: SCREEN.cx, cy: SCREEN.cy, w: SCREEN.w, h: SCREEN.h }, screen: SCR, glint: [3.3, -1.0] });
}

/** Scanlines and the top strip on the dark screen. */
function screenDecor(): SceneObject[] {
  const out: SceneObject[] = [];
  const top = SCREEN.cy + SCREEN.h / 2;
  out.push(quad('Score strip', [0, top - 0.75, -2.9], SCREEN.w, 1.5, '#1A1430', { ignoreTaps: true }));
  out.push(quad('Strip line', [0, FIELD.top + 0.1, -2.85], SCREEN.w, 0.06, '#FF4D6D', { ignoreTaps: true }));
  for (let i = 0; i < 46; i++) out.push(quad(`Scanline ${i + 1}`, [0, FIELD.top - 0.15 - i * 0.28, -2.8], SCREEN.w, 0.05, '#151127', { ignoreTaps: true }));
  out.push(...segDigits('Score', 4.0, top - 0.75, 5, 0.95, '#2A2342'));
  const hi = words('Power label', '{power}', [-2.2, top - 0.75, 0.1], 0.32, '#3DDC84');
  hi.ignoreTaps = true;
  out.push(hi);
  return out;
}

/** The 13 × 12 brick grid, all hidden until the script lays a board out. */
function brickGrid(): SceneObject[] {
  const out: SceneObject[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = FIELD.left + (c + 0.5) * BRICK.w, y = BRICK.top - r * BRICK.h;
    const b = quad(`Brick ${r}-${c}`, [round(x), round(y), 0], round(BRICK.w - 0.05), BRICK.h - 0.05, '#FF4D6D', { visible: false, tags: ['brick'], about: r === 0 && c === 0 ? 'Bricks: a 13 × 12 grid the script colours, shows and hides for each board.' : undefined });
    out.push(b, quad(`Brick ${r}-${c} shine`, [0, BRICK.h * 0.27, 0.01], round(BRICK.w - 0.12), 0.05, '#FFFFFF', { parent: b.id, ignoreTaps: true }));
  }
  return out;
}
const round = (v: number) => Math.round(v * 1000) / 1000;

function paddleParts(name: string, x: number): SceneObject[] {
  const p = quad(name, [x, PADDLE.y, 1], PADDLE.w - 0.36, PADDLE.h, '#D5DCE5', { about: 'The paddle: it follows your finger.' });
  return [
    p,
    quad(`${name} cap L`, [-(PADDLE.w / 2 - 0.18), 0, 0.01], 0.36, PADDLE.h, '#FF4D6D', { parent: p.id }),
    quad(`${name} cap R`, [PADDLE.w / 2 - 0.18, 0, 0.01], 0.36, PADDLE.h, '#FF4D6D', { parent: p.id }),
    quad(`${name} shine`, [0, PADDLE.h * 0.25, 0.02], PADDLE.w - 0.4, 0.06, '#FFFFFF', { parent: p.id }),
  ];
}

export function brickBlitzProject(): Project {
  const p = newProject('Brick Blitz', '2d');
  p.example = 'brickblitz';
  p.settings.ui = { theme: 'retro', primary: '#FF4D6D', accent: '#FFE14A', text: '#FFFFFF', panel: 'rgba(30,12,52,0.92)', radius: 0 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('score', 0), newVariable('lives', TUNE.lives), newVariable('livesText', '●●●'), newVariable('levelName', ''), newVariable('power', ''),
  ];

  const script = newScript('Brick blitz', 'developer', BRICK_BLITZ_SOURCE);
  script.steps = [
    'Lay out the board of the chosen level on the 13 × 12 brick grid (colours 1-6, S silver: two hits, T armoured: three, G gold: never breaks).',
    'Drag anywhere to move the paddle; lift your finger to launch (it launches by itself after a few seconds). The further from the paddle centre the ball lands, the steeper it flies.',
    'The ball moves in small steps and bounces off walls and brick sides; it speeds up a little on every paddle hit. Bricks in a row without a paddle touch build a chain bonus.',
    'Broken bricks may drop a capsule: W wide paddle, M three balls, S slow, L twin lasers, + an extra ball. Losing the last ball costs one of three; clearing the board gives stars by balls lost and a bonus per ball left.',
  ];
  script.settings = [{ key: 'level', label: 'Play this board (0 = the chosen one)', value: 0, min: 0, max: BOARDS.length, step: 1 }, { key: 'seed', label: 'Random seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each board tile from the saved progress: stars, best score, lock.', 'Tap an open tile to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: BOARDS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  const hud = newScreen('Brick HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'LEVEL {level}', anchor: 'top', align: 'left', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{livesText}', anchor: 'top', align: 'left', size: 'small', color: '#FF4D6D' }),
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'center', size: 'small', color: '#FFE14A' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#D9C8F0' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('BRICK BLITZ', COLORS);
  const menuScr = newScreen('Menu screen', 'hud');
  menuScr.elements = [
    el({ type: 'text', text: 'BRICK BLITZ', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Break them all!', anchor: 'top', color: '#FFE14A' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drag to move the paddle, lift to launch', anchor: 'bottom', size: 'small', color: '#D9C8F0' }),
    el({ type: 'text', text: 'Hit with the paddle edge to aim steeper', anchor: 'bottom', size: 'small', color: '#D9C8F0' }),
    el({ type: 'text', text: 'Catch capsules: W M S L +', anchor: 'bottom', size: 'small', color: '#D9C8F0' }),
    el({ type: 'button', text: 'PLAY', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScr];

  // ---- play ----
  const play = flatScene('Play', BODY, ORTHO);
  play.about = 'The pocket arcade: a dark colour screen with the brick grid, the paddle, pools of balls, capsules and lasers. The Brick blitz script runs the board.';
  play.hud = [hud.id];
  const pools: SceneObject[] = [];
  for (let i = 1; i <= TUNE.balls; i++) pools.push(quad(`Ball ${i}`, [0, 0, 1], BALL_R * 2, BALL_R * 2, '#FFFFFF', { visible: false, about: i === 1 ? 'Balls: a pool the script uses (multi-ball takes more).' : undefined }));
  for (let i = 1; i <= TUNE.capsules; i++) {
    const c = quad(`Capsule ${i}`, [0, 0, 1.2], 0.62, 0.3, '#3AA0FF', { visible: false, about: i === 1 ? 'Capsules: dropped by broken bricks, the letter says the power.' : undefined });
    const t = words(`Capsule ${i} label`, 'W', [0, -0.02, 0.02], 0.24, '#FFFFFF', c.id);
    pools.push(c, quad(`Capsule ${i} rim`, [0, 0, -0.01], 0.7, 0.38, '#FFFFFF', { parent: c.id }), t);
  }
  for (let i = 1; i <= TUNE.lasers; i++) pools.push(quad(`Laser ${i}`, [0, 0, 1], 0.07, 0.45, '#FF9F1C', { visible: false }));
  const held = quad('Held ball', [0, PADDLE.y + PADDLE.h / 2 + BALL_R, 1], BALL_R * 2, BALL_R * 2, '#FFFFFF', { about: 'The ball waiting on the paddle before the launch.' });
  const ctrl = newObject('group', 'Board', [0, 0, 0]);
  ctrl.about = 'Runs the board: the Brick blitz script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0 })];
  play.objects.push(...caseLook(), ...screenDecor(), ...brickGrid(), ...paddleParts('Paddle', 0), held, ...pools, ...grille(3.3, -8.9, '#3A1A58'), ctrl);
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(BOARDS.map((_, i) => String(i + 1)), {
    w: 1.78, h: 1.5, gap: 0.22, cols: 4, center: [0, -0.55], edge: '#FFE14A', label: '#FFFFFF', stars: '#FFE14A', info: '#D9C8F0',
    labelSize: 0.55, starsSize: 0.3, infoSize: 0.22, labelY: 0.25, starsY: -0.2, infoY: -0.48,
  }, lockArt.id);
  const levelDecor: SceneObject[] = [];
  const top = ['1', '2', '3', '4', '5', '6', 'S', 'T', '1', '2', '3', '4', '5'];
  top.forEach((ch, c) => levelDecor.push(quad(`Deco brick ${c + 1}`, [round(FIELD.left + (c + 0.5) * BRICK.w), 6.55, -0.5], round(BRICK.w - 0.05), BRICK.h - 0.05, KINDS[ch].colors[KINDS[ch].colors.length - 1], { ignoreTaps: true })));
  const levels = levelsScene(SCR, ORTHO, undefined, tiles, picker, { count: BOARDS.length, playScene: 'Play', tileColor: '#3A2A6E', doneColor: '#5B3CC4', lockedColor: '#1E1838', perfectColor: '#C98A00' }, levelsHudScreen.id, levelDecor);

  // ---- menu: the pocket arcade showing a board in play ----
  const menu = flatScene('Menu', BODY, ORTHO);
  menu.about = 'The title: the pocket arcade with a board in play.';
  menu.hud = [menuScr.id];
  const demo: SceneObject[] = [];
  BOARDS[1].map.forEach((line, r) => line.split('').forEach((ch, c) => {
    if (!KINDS[ch]) return;
    const b = quad(`Demo brick ${r}-${c}`, [round(FIELD.left + (c + 0.5) * BRICK.w), round(BRICK.top - (r + 2) * BRICK.h), 0], round(BRICK.w - 0.05), BRICK.h - 0.05, KINDS[ch].colors[0], { ignoreTaps: true });
    demo.push(b, quad(`Demo brick ${r}-${c} shine`, [0, BRICK.h * 0.27, 0.01], round(BRICK.w - 0.12), 0.05, '#FFFFFF', { parent: b.id }));
  }));
  demo.push(...paddleParts('Demo paddle', -0.8), quad('Demo ball', [0.4, -1.2, 1], BALL_R * 2, BALL_R * 2, '#FFFFFF', { ignoreTaps: true }));
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: BOARDS.length, playScene: 'Play' })];
  menu.objects.push(...caseLook(), ...screenDecor().filter((o) => !o.name.startsWith('Power')), ...demo, ...grille(3.3, -8.9, '#3A1A58'), counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}

