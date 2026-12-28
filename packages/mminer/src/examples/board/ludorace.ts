/**
 * Ludo Race: classic cross-and-circle racing (public-domain Ludo rules) in 3D, you against three
 * bots on a wooden table. Roll the big die, leave the yard on a 6, race your pawns once round the
 * 52-square track and up your own coloured lane to the centre. Landing on a rival sends it back to
 * its yard, unless it stands on a safe square (the coloured start squares and the star squares).
 * A 6, a capture or a pawn reaching home earn another roll; three 6s in a row lose the turn. You
 * need the exact count to get home. The first player with every pawn home wins.
 *
 * Six levels (tables) grow from two pawns each against easy bots to four pawns against sharp ones.
 * Stars: win, win within the par number of rolls, and never have a pawn captured.
 *
 * The board is a 15 × 15 grid of cells (col, row; row 0 is the far side). Colour k's squares are
 * colour 0's turned k quarter turns clockwise about the centre, so the data below builds one arm and
 * turns it. The play script (LUDO_SOURCE) holds the rules, the bots and the animation; tests drive it
 * through st.core.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, shape, template } from '../merge/common';

// ---------- the board ----------

export type Sq = [number, number];
/** A quarter turn clockwise (as seen from above, far side up) about the centre cell (7, 7). */
export function turn(c: Sq, n = 1): Sq {
  let p: Sq = [c[0], c[1]];
  for (let i = 0; i < ((n % 4) + 4) % 4; i++) p = [14 - p[1], p[0]];
  return p;
}

/** The 52 track squares in the order pawns move, starting from the left arm's far row. */
export const TRACK: Sq[] = (() => {
  const t: Sq[] = [];
  for (let x = 0; x <= 5; x++) t.push([x, 6]);
  for (let y = 5; y >= 0; y--) t.push([6, y]);
  t.push([7, 0]);
  for (let y = 0; y <= 5; y++) t.push([8, y]);
  for (let x = 9; x <= 14; x++) t.push([x, 6]);
  t.push([14, 7]);
  for (let x = 14; x >= 9; x--) t.push([x, 8]);
  for (let y = 9; y <= 14; y++) t.push([8, y]);
  t.push([7, 14]);
  for (let y = 14; y >= 9; y--) t.push([6, y]);
  for (let x = 5; x >= 0; x--) t.push([x, 8]);
  t.push([0, 7]);
  return t;
})();

/** Track index of each colour's start square (colour 0 = far left yard, then clockwise). */
export const STARTS = [1, 14, 27, 40];
/** Safe squares: the four starts and the four stars eight squares after them. */
export const SAFE = [...STARTS, ...STARTS.map((s) => (s + 8) % 52)];
/** Each colour's home lane (5 squares from its last track square towards the centre). */
export const STRETCH: Sq[][] = [0, 1, 2, 3].map((k) => [1, 2, 3, 4, 5].map((x) => turn([x, 7], k)));
/** Centre of each colour's yard and the spot in the middle where its pawns end up. */
export const YARD: Sq[] = [0, 1, 2, 3].map((k) => turn([2.5, 2.5], k));
export const HOME: Sq[] = [0, 1, 2, 3].map((k) => turn([6.25, 7], k));
/** Seats in turn order (0 = you, then clockwise) and the board colour each one plays. */
export const SEAT_COLOR = [3, 0, 1, 2];
export const SEAT_NAMES = ['You', 'Mint', 'Sunny', 'Sky'];
/** Colours by board colour index. */
export const PALETTE = ['#22B8A6', '#FFB21E', '#3C82F6', '#FF5A5F'];
/** Positions: -1 in the yard, 0..50 on the track (0 = start square), 51..55 the home lane, 56 home. */
export const HOME_POS = 56;

export const CELL = 0.64;
export const TOP = 0.26;
export const DIE_SPOT: Vec3 = [0, 0.72, 6.9];
export const DIE_SIZE = 1.4;

/** A table: pawns each, how sharp the bots are (hunt: they go after your pawns first), your pawns already out on the start square (head start) and the par number of rolls for ★★★. */
export interface LudoLevel { name: string; tokens: number; bot: 'easy' | 'normal' | 'hard'; hunt?: boolean; head?: number; par: number; blurb: string }
export const LUDO_LEVELS: LudoLevel[] = [
  { name: 'Garden Party', tokens: 2, bot: 'easy', head: 1, par: 44, blurb: '2 pawns · easy bots · head start' },
  { name: 'Picnic Race', tokens: 2, bot: 'normal', head: 1, par: 44, blurb: '2 pawns · normal bots · head start' },
  { name: 'Village Fair', tokens: 3, bot: 'normal', par: 76, blurb: '3 pawns · normal bots' },
  { name: 'Classic Table', tokens: 4, bot: 'normal', par: 105, blurb: '4 pawns · normal bots' },
  { name: 'Grand Tour', tokens: 4, bot: 'hard', par: 105, blurb: '4 pawns · sharp bots' },
  { name: 'Champions’ Cup', tokens: 4, bot: 'hard', hunt: true, par: 100, blurb: '4 pawns · bots hunt you' },
];

/**
 * A run in a game feed (Swipe & Play): the first table at fast speed, and the first player with one
 * pawn home wins the race. The score: how far your pawns got, captures, and the win.
 */
export const LUDO_FEED_RUN = { goal: 1, capture: 20, win: 100 };

// ---------- the script ----------

const BOARD ={ track: TRACK, stretch: STRETCH, start: STARTS, safe: SAFE, yard: YARD, home: HOME, cell: CELL, top: TOP };

export const LUDO_SOURCE = `// Ludo Race: the turn loop, the rules, the bots and the animation. Seat 0 is the player (tap the die,
// then a glowing pawn); seats 1-3 are bots. view = 1 lets four bots play on the title screen.
const LEVELS = __LEVELS__;
const B = __BOARD__;
const SEAT_COLOR = ${JSON.stringify(SEAT_COLOR)}, NAMES = ${JSON.stringify(SEAT_NAMES)}, PALETTE = ${JSON.stringify(PALETTE)};
const HOME_POS = ${HOME_POS}, DIE = ${JSON.stringify(DIE_SPOT)};
const FACE = { 1: [0, 0, 0], 6: [180, 0, 0], 2: [-90, 0, 0], 5: [90, 0, 0], 3: [0, 0, 90], 4: [0, 0, -90] };
const NOTES = ["C5", "D5", "E5", "F5", "G5", "A5", "B5"];
const SLOTS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const STACK = [[0, 0], [-0.13, -0.09], [0.13, 0.09], [0.13, -0.09], [-0.13, 0.09]];
const ROLL_WAIT = 15, PICK_WAIT = 15;
const FEED = ${JSON.stringify(LUDO_FEED_RUN)};
${PROGRESS_JS}
${RNG_JS}
function W(c, r, y) { return [(c - 7) * B.cell, y === undefined ? B.top : y, (r - 7) * B.cell]; }
function colourOf(seat) { return SEAT_COLOR[seat]; }
function absSq(seat, pos) { return (B.start[colourOf(seat)] + pos) % 52; }
function isSafe(sq) { return B.safe.indexOf(sq) >= 0; }
function ord(n) { return n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"); }
function kid(game, root, part) {
  if (!root || !root.name) return null;
  const n = root.name.slice(root.name.lastIndexOf(" ") + 1);
  return game.find(root.tpl + " " + part + " " + n);
}

// ---- rules ----
function homeCount(st, seat) { return st.tok[seat].filter((t) => t.pos === HOME_POS).length; }
function progressOf(st, seat) { return st.tok[seat].reduce((a, t) => a + t.pos + 1, 0); }
function legalMoves(st, seat, v) {
  const out = [];
  for (const t of st.tok[seat]) {
    if (t.pos === HOME_POS) continue;
    if (t.pos < 0) { if (v === 6) out.push({ seat, t, from: -1, to: 0 }); continue; }
    if (t.pos + v <= HOME_POS) out.push({ seat, t, from: t.pos, to: t.pos + v });
  }
  return out;
}
/** Moves that differ (two pawns in the yard leaving on a 6 are the same move). */
function distinct(moves) {
  const seen = {}, out = [];
  for (const m of moves) { const k = m.from + ">" + m.to; if (!seen[k]) { seen[k] = 1; out.push(m); } }
  return out;
}
function victimsAt(st, seat, to) {
  if (to < 0 || to > 50) return [];
  const sq = absSq(seat, to);
  if (isSafe(sq)) return [];
  const out = [];
  for (let s = 0; s < 4; s++) {
    if (s === seat || !st.tok[s]) continue;
    for (const t of st.tok[s]) if (t.pos >= 0 && t.pos <= 50 && absSq(s, t.pos) === sq) out.push(t);
  }
  return out;
}
/** How many rival pawns could land on track square sq with one roll. */
function danger(st, seat, sq) {
  let n = 0;
  for (let s = 0; s < 4; s++) {
    if (s === seat || !st.tok[s]) continue;
    for (const t of st.tok[s]) {
      if (t.pos < 0 || t.pos > 50) continue;
      const d = (sq - absSq(s, t.pos) + 52) % 52;
      if (d >= 1 && d <= 6 && t.pos + d <= 50) n++;
    }
  }
  return n;
}
function scoreMove(st, m, hard, hunt) {
  let s = 0;
  const v = victimsAt(st, m.seat, m.to);
  if (v.length) s += 120 + v.reduce((a, t) => a + t.pos, 0) * 0.6;
  if (m.to === HOME_POS) s += 100;
  if (m.from === -1) s += 80;
  if (m.from <= 50 && m.to > 50) s += 55;
  const risk = hard ? 52 : 36;
  if (hunt && v.some((t) => t.seat === 0)) s += 70;
  if (m.to <= 50) { const sq = absSq(m.seat, m.to); if (isSafe(sq)) s += 22; else s -= risk * danger(st, m.seat, sq); }
  if (m.from >= 0 && m.from <= 50) { const sq0 = absSq(m.seat, m.from); if (!isSafe(sq0)) s += (hard ? 34 : 26) * danger(st, m.seat, sq0); }
  s += m.to * 0.25;
  return s;
}
function bestMove(st, seat, v, hard, hunt) {
  const moves = legalMoves(st, seat, v);
  let best = null, bs = -1e9;
  for (const m of moves) { const s = scoreMove(st, m, hard, hunt); if (s > bs) { bs = s; best = m; } }
  return best;
}
function botMove(st, seat, v) {
  const moves = legalMoves(st, seat, v);
  if (!moves.length) return null;
  const skill = st.view ? "normal" : st.L.bot;
  const wild = skill === "easy" ? 0.6 : skill === "normal" ? 0.12 : 0;
  if (st.rnd() < wild) return moves[Math.floor(st.rnd() * moves.length)];
  return bestMove(st, seat, v, skill === "hard", !st.view && !!st.L.hunt);
}

// ---- where things stand ----
function cellOf(st, seat, t) {
  const k = colourOf(seat);
  if (t.pos < 0) { const y = B.yard[k], o = SLOTS[t.i]; return { c: y[0] + o[0], r: y[1] + o[1], key: "y" + seat + t.i }; }
  if (t.pos <= 50) { const q = B.track[absSq(seat, t.pos)]; return { c: q[0], r: q[1], key: "t" + absSq(seat, t.pos) }; }
  if (t.pos < HOME_POS) { const q = B.stretch[k][t.pos - 51]; return { c: q[0], r: q[1], key: "s" + seat + t.pos }; }
  const h = B.home[k]; return { c: h[0], r: h[1], key: "h" + seat };
}
function spotOf(st, seat, pos) {
  return cellOf(st, seat, { pos, i: 0 });
}
/** Every pawn's resting point, pawns sharing a square spread a little. */
function layout(st, game, skip) {
  const groups = {};
  for (let s = 0; s < 4; s++) if (st.tok[s]) for (const t of st.tok[s]) {
    const c = cellOf(st, s, t);
    (groups[c.key] = groups[c.key] || []).push({ t, c });
  }
  for (const key in groups) {
    const g = groups[key];
    g.forEach((e, j) => {
      const o = g.length === 1 ? STACK[0] : STACK[1 + (j % 4)];
      const p = W(e.c.c, e.c.r);
      e.t.rest = [p[0] + o[0], p[1], p[2] + o[1]];
      if (skip && skip.indexOf(e.t) >= 0) return;
      if (!e.t.a) return;
      const now = e.t.a.position;
      if (Math.abs(now[0] - e.t.rest[0]) + Math.abs(now[2] - e.t.rest[2]) + Math.abs(now[1] - e.t.rest[1]) > 0.01) game.tween(e.t.a, { position: e.t.rest }, 0.18 / st.speed, { ease: "out" });
    });
  }
}

// ---- turn flow ----
function isBot(st, seat) { return st.view || seat !== 0; }
function setVars(st, game) {
  game.set("turnSeat", st.turn);
  const you = st.turn === 0 && !st.view;
  game.set("canRoll", you && st.phase === "roll");
  let hint = "";
  if (st.phase === "over") hint = "";
  else if (!you) hint = NAMES[st.turn] + (st.phase === "roll" || st.phase === "rolling" ? " is rolling…" : " is moving…");
  else if (st.phase === "roll") hint = "Tap the die to roll";
  else if (st.phase === "rolling") hint = "Rolling…";
  else if (st.phase === "choose") hint = "Tap a glowing pawn to move " + st.die;
  else hint = "Moving " + st.die + "…";
  game.set("hint", hint);
  for (let s = 0; s < 4; s++) game.set(s === 0 ? "homeYou" : "home" + s, st.tok[s] ? homeCount(st, s) : 0);
  if (st.feedRun) game.set("score", feedScore(st));
}
/** A feed run's score: the squares your pawns have come along, captures, and the win. */
function feedScore(st) {
  let s = 0;
  for (const t of st.tok[0]) if (t.pos >= 0) s += t.pos + 1;
  return s + FEED.capture * st.caps[0] + (st.over && st.winner === 0 ? FEED.win : 0);
}
function marker(st, game) {
  const k = colourOf(st.turn), y = B.yard[k], p = W(y[0], y[1], 1.7);
  st.markAt = p;
  if (st.mark) st.mark.setColor(PALETTE[k]);
  if (!st.markCur) st.markCur = p.slice();
  if (st.ring) st.ring.setColor(PALETTE[k]);
  if (st.dieBody) st.dieBody.setColor(st.turn === 0 && !st.view ? "#FFFFFF" : "#F4EEE4");
}
function beginTurn(st, game, seat, again) {
  if (st.over) return;
  if (!again) st.sixes = 0;
  st.turn = seat; st.phase = "roll"; st.phaseT = 0; st.die = 0;
  marker(st, game);
  setVars(st, game);
  if (seat === 0 && !st.view && !again) game.sound("pop", 0.35);
}
function nextSeat(st, seat) { return (seat + 1) % 4; }
function roll(st, game) {
  if (st.over || st.phase !== "roll") return false;
  st.phase = "rolling"; st.phaseT = 0;
  const v = st.forced.length ? st.forced.shift() : 1 + Math.floor(st.rnd() * 6);
  if (st.turn === 0 && !st.view) st.rolls++;
  st.rollCount[st.turn]++;
  setVars(st, game);
  const d = st.die3d, T = 0.45 / st.speed;
  game.sound("whoosh", 0.45);
  if (d) {
    const f = FACE[v], spin = [f[0] + 720, f[1] + 360, f[2] + 360];
    game.tween(d, { position: [DIE[0], DIE[1] + 1.4, DIE[2]], rotation: [f[0] + 360, f[1] + 180, f[2] + 180] }, T * 0.45, { ease: "out" });
    game.wait(T * 0.45, () => game.tween(d, { position: DIE, rotation: spin }, T * 0.55, { ease: "in" }));
  }
  game.wait(T, () => rolled(st, game, v));
  return true;
}
function rolled(st, game, v) {
  if (st.over) return;
  st.die = v; st.lastRoll = v;
  game.set("dieValue", v);
  game.sound("hit", 0.5);
  game.shake(0.04, 0.12);
  const seat = st.turn;
  if (v === 6) {
    st.sixes++;
    if (st.sixes >= 3) {
      game.popText("Three 6s: turn lost", W(7, 11, 1.4), { color: "#FFFFFF", size: 0.55 });
      game.sound("fail", 0.5);
      st.phase = "wait";
      game.wait(0.7 / st.speed, () => beginTurn(st, game, nextSeat(st, seat), false));
      return;
    }
    game.popText("Six!", [DIE[0], DIE[1] + 1.4, DIE[2]], { color: "#FFD23C", size: 0.8 });
    game.note("C5", 0.08, { wave: "triangle", volume: 0.3 }); game.note("G5", 0.12, { wave: "triangle", volume: 0.3, delay: 0.08 });
  }
  const moves = legalMoves(st, seat, v);
  if (!moves.length) {
    st.phase = "wait";
    setVars(st, game);
    if (!isBot(st, seat)) game.popText("No move", W(7, 11, 1.4), { color: "#FFFFFF", size: 0.5 });
    game.wait(0.65 / st.speed, () => beginTurn(st, game, v === 6 ? seat : nextSeat(st, seat), v === 6));
    return;
  }
  st.phase = "choose"; st.phaseT = 0; st.moves = moves;
  setVars(st, game);
  if (!isBot(st, seat)) {
    for (const m of moves) { const r = kid(game, m.t.a, "ring"); if (r) r.show(); }
    if (distinct(moves).length === 1) st.autoAt = 0.45; else st.autoAt = -1;
  }
}
function clearGlow(st, game) {
  for (const t of st.tok[0] || []) { const r = kid(game, t.a, "ring"); if (r) r.hide(); if (t.a && t.rest) t.a.setPosition(t.rest[0], t.rest[1], t.rest[2]); }
}
function pick(st, game, t) {
  if (st.over || st.phase !== "choose") return false;
  const m = st.moves.find((x) => x.t === t);
  if (!m) return false;
  doMove(st, game, m);
  return true;
}
function doMove(st, game, m) {
  clearGlow(st, game);
  st.phase = "move"; st.phaseT = 0;
  const seat = m.seat, t = m.t;
  // The path, square by square.
  const steps = [];
  if (m.from < 0) steps.push(0); else for (let p = m.from + 1; p <= m.to; p++) steps.push(p);
  t.pos = m.to;
  st.history.push({ seat, i: t.i, from: m.from, to: m.to });
  const victims = victimsAt(st, seat, m.to);
  for (const v of victims) { v.pos = -1; st.lost[v.seat]++; st.caps[seat]++; }
  setVars(st, game);
  const h = 0.14 / st.speed;
  steps.forEach((p, k) => {
    game.wait(h * k, () => {
      if (!t.a) return;
      const c = spotOf(st, seat, p), q = W(c.c, c.r), now = t.a.position;
      game.tween(t.a, { position: [(now[0] + q[0]) / 2, B.top + 0.45, (now[2] + q[2]) / 2] }, h * 0.5, { ease: "out" });
      game.wait(h * 0.5, () => { if (t.a) game.tween(t.a, { position: q }, h * 0.5, { ease: "in" }); });
    });
    game.wait(h * (k + 1), () => game.note(NOTES[Math.min(k, 6)], 0.07, { wave: "triangle", volume: 0.22 }));
  });
  game.wait(h * steps.length + 0.02, () => landed(st, game, m, victims));
}
function landed(st, game, m, victims) {
  if (st.over && !st.view) return;
  const seat = m.seat, at = m.t.rest || W(7, 7);
  layout(st, game, []);
  if (victims.length) {
    const p = m.t.a ? m.t.a.position : at;
    game.burst(p, { color: PALETTE[colourOf(seat)], color2: "#FFFFFF", count: 30, speed: 4, shape: "star" });
    game.popText(seat === 0 && !st.view ? "Captured!" : victims.some((v) => v.seat === 0) && !st.view ? "Sent home!" : "Capture!", [p[0], p[1] + 1.2, p[2]], { color: "#FFFFFF", size: 0.6 });
    game.sound("smash", 0.7);
    game.shake(0.16, 0.3);
    game.vibrate(30);
    for (const v of victims) if (v.a) v.a.flash("#FFFFFF", 0.2);
  }
  if (m.to === HOME_POS) {
    const p = m.t.a ? m.t.a.position : at;
    game.burst(p, { color: "#FFD23C", color2: PALETTE[colourOf(seat)], count: 36, speed: 4.5, shape: "star" });
    game.popText("Home!", [p[0], p[1] + 1.2, p[2]], { color: "#FFD23C", size: 0.65 });
    game.sound("coin", 0.7);
    ["E5", "G5", "C6"].forEach((n, i) => game.note(n, 0.1, { wave: "square", volume: 0.16, delay: i * 0.08 }));
  } else if (m.from < 0) {
    game.sound("pop", 0.5);
  }
  setVars(st, game);
  if (homeCount(st, seat) >= st.goal) { finish(st, game, seat); return; }
  const extra = st.die === 6 || victims.length > 0 || m.to === HOME_POS;
  st.phase = "wait";
  game.wait(0.18 / st.speed, () => beginTurn(st, game, extra ? seat : nextSeat(st, seat), extra));
}

function finish(st, game, winner) {
  if (st.over) return;
  st.over = true; st.phase = "over"; st.winner = winner;
  if (st.view) {
    // Title screen: start again after a moment.
    game.burst(W(7, 7, 1), { color: PALETTE[colourOf(winner)], color2: "#FFFFFF", count: 60, speed: 5, shape: "star" });
    game.wait(2.5, () => { st.over = false; for (let s = 0; s < 4; s++) for (const t of st.tok[s]) t.pos = -1; layout(st, game); beginTurn(st, game, 0, false); });
    return;
  }
  const order = [0, 1, 2, 3].sort((a, b) => (a === winner ? -1 : b === winner ? 1 : 0) || homeCount(st, b) - homeCount(st, a) || progressOf(st, b) - progressOf(st, a) || a - b);
  st.place = order.indexOf(0) + 1;
  const won = winner === 0, L = st.L, levelNo = st.levelNo;
  // Stars: ★ finish in the top two, ★ win, ★ win within the par number of rolls.
  const fast = won && st.rolls <= L.par;
  const stars = (st.place <= 2 ? 1 : 0) + (won ? 1 : 0) + (fast ? 1 : 0);
  game.set("won", stars > 0);
  setVars(st, game);
  game.set("hint", "");
  game.set("canRoll", false);
  game.set("resultStars", starLine(stars));
  game.set("canNext", stars > 0 && levelNo < LEVELS.length);
  if (stars > 0) {
    const best = recordLevel(game, levelNo, stars, won ? st.rolls : 1000 - progressOf(st, 0), won ? st.rolls + " rolls" : "2nd place", true);
    if (won) {
      game.set("resultTitle", stars === 3 ? "Flawless win!" : "You win!");
      game.set("resultLine1", "1st in " + st.rolls + " rolls · " + st.caps[0] + " captures" + (best ? " · best!" : ""));
      game.set("resultLine2", (fast ? "Par " + L.par + " rolls ✓" : "Par " + L.par + " rolls ✗") + "   ·   " + (st.lost[0] === 0 ? "Never captured" : st.lost[0] + " of your pawns captured"));
    } else {
      game.set("resultTitle", "So close! 2nd place");
      game.set("resultLine1", NAMES[winner] + " got home first · " + homeCount(st, 0) + "/" + L.tokens + " of yours home");
      game.set("resultLine2", "Win the table for ★★, within " + L.par + " rolls for ★★★");
    }
  } else {
    game.set("resultTitle", NAMES[winner] + " won the race");
    game.set("resultLine1", "You came " + ord(st.place) + " · " + homeCount(st, 0) + "/" + L.tokens + " pawns home");
    game.set("resultLine2", "Finish in the top two to open the next table · capture when you can, park on ★ squares");
  }
  if (won) {
    game.burst(W(7, 7, 1.2), { color: "#FFD23C", color2: PALETTE[colourOf(0)], count: 90, speed: 6, shape: "star" });
    game.flash("#FFFFFF", 0.25);
    game.sound("clear", 0.9);
    ["C5", "E5", "G5", "C6", "G5", "C6"].forEach((n, i) => game.note(n, 0.14, { wave: "triangle", volume: 0.25, delay: 0.1 + i * 0.11 }));
    game.wait(0.5, () => game.sound("cheer", 0.6));
  } else if (stars > 0) {
    game.sound("point", 0.7);
    ["G4", "C5", "E5"].forEach((n, i) => game.note(n, 0.14, { wave: "triangle", volume: 0.22, delay: 0.1 + i * 0.12 }));
  } else {
    game.sound("over", 0.8);
    game.shake(0.2, 0.35);
  }
  game.wait(won ? 1.6 : 1.3, () => game.showScreen("Results"));
}

function tapAt(st, game, p) {
  if (st.over || st.view) return;
  if (st.turn !== 0) { if (st.t - st.lastNag > 1.2) { st.lastNag = st.t; game.popText("Wait for your turn", W(7, 11, 1.4), { color: "#FFFFFF", size: 0.42 }); } return; }
  const hit = game.pickAt ? game.pickAt(p.x, p.y) : null;
  const a = hit && hit.actor ? hit.actor : null;
  const par = a && a.parent ? a.parent : null;
  if (st.phase === "roll") {
    const onDie = (a && (a === st.die3d || par === st.die3d)) || false;
    const w = (game.toPlane && game.toPlane(p.x, p.y, [0, 0.4, 0], [0, 1, 0])) || p.world;
    const near = w && Math.hypot(w[0] - DIE[0], w[2] - DIE[2]) < 1.8;
    if (onDie || near) roll(st, game);
    return;
  }
  if (st.phase !== "choose") return;
  let t = a ? (st.byActor.get(a) || (par && st.byActor.get(par))) : null;
  if (!t || t.seat !== 0 || !st.moves.some((m) => m.t === t)) {
    // Fingers are fat: the nearest movable pawn on the board plane.
    const w = (game.toPlane && game.toPlane(p.x, p.y, [0, B.top, 0], [0, 1, 0])) || p.world;
    let bd = B.cell * 1.1, best = null;
    if (w) for (const m of st.moves) { const r = m.t.rest || [0, 0, 0], d = Math.hypot(r[0] - w[0], r[2] - w[2]); if (d < bd) { bd = d; best = m.t; } }
    if (best) t = best;
    else if (t && t.seat === 0) { if (t.a) t.a.flash("#FFFFFF", 0.1); game.sound("fail", 0.3); game.popText("That pawn can't move", t.a ? t.a.position : W(7, 11), { color: "#FFFFFF", size: 0.4 }); return; }
    else return;
  }
  pick(st, game, t);
}

behaviour("Ludo table", {
  settings: { level: 0, seed: 0, view: 0 },
  start(me, game) {
    const st = this;
    st.view = Number(st.view) === 1;
    const levelNo = st.view ? 4 : Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    const L = LEVELS[levelNo - 1];
    st.L = L; st.levelNo = levelNo; st.t = 0; st.phaseT = 0; st.over = false; st.manual = false;
    // A game feed's run is a shorter race: the first pawn home wins (the rest of the table as usual).
    st.feedRun = !st.view && game.feed.mode === "play";
    st.goal = st.feedRun ? Math.min(FEED.goal, L.tokens) : L.tokens;
    st.rnd = makeRng(st.seed); st.forced = [];
    st.speed = st.view ? 1.6 : (game.get("fast") ? 2 : 1);
    st.rolls = 0; st.rollCount = [0, 0, 0, 0]; st.lost = [0, 0, 0, 0]; st.caps = [0, 0, 0, 0]; st.history = []; st.lastNag = -9; st.autoAt = -1;
    st.moves = []; st.sixes = 0; st.die = 0; st.byActor = new Map();
    st.tok = [];
    for (let s = 0; s < 4; s++) {
      st.tok.push([]);
      for (let i = 0; i < L.tokens; i++) {
        const t = { seat: s, i, pos: s === 0 && !st.view && i < (L.head || 0) ? 0 : -1, rest: null, a: null };
        const name = "Pawn " + (colourOf(s) + 1);
        const c = cellOf(st, s, t), p = W(c.c, c.r);
        const a = game.spawn(name, [p[0], p[1] + 3, p[2]]);
        if (a) { a.tpl = name; t.a = a; st.byActor.set(a, t); game.wait(0.15 + 0.06 * (s * 4 + i), () => game.tween(a, { position: p }, 0.35, { ease: "out" })); }
        t.rest = p;
        st.tok[s].push(t);
      }
    }
    st.die3d = game.find("Die"); st.dieBody = game.find("Die body");
    st.mark = game.find("Turn marker"); st.ring = game.find("Turn ring");
    if (!st.view) {
      game.set("level", levelNo);
      game.set("levelName", L.name); game.set("tokensEach", st.goal); game.set("won", false); game.set("canNext", false);
      game.set("dieValue", 0); game.set("speedLabel", st.speed > 1 ? "⏩\u00A0Fast" : "▶\u00A0Normal");
      game.wait(0.4, () => game.popText(L.name, W(7, 7, 2.4), { color: "#FFFFFF", size: 0.7, life: 1.4 }));
      game.wait(0.7, () => game.popText(st.feedRun ? "First pawn home wins!" : L.blurb, W(7, 8.2, 2.0), { color: "#FFD9A0", size: 0.45, life: 1.2 }));
      if (st.feedRun) game.set("score", feedScore(st));
    }
    st.phase = "wait";
    game.wait(st.view ? 0.6 : 1.1, () => beginTurn(st, game, 0, false));
    me.roll = () => { if (!st.view && st.turn === 0) roll(st, game); };
    me.toggleSpeed = () => {
      st.speed = st.speed > 1 ? 1 : 2;
      game.set("fast", st.speed > 1);
      game.set("speedLabel", st.speed > 1 ? "⏩\u00A0Fast" : "▶\u00A0Normal");
      game.sound("click", 0.5);
    };
    st.core = {
      roll: () => roll(st, game),
      force: (vals) => { for (const v of vals) st.forced.push(v); },
      legal: (seat, v) => legalMoves(st, seat, v),
      best: (seat, v) => bestMove(st, seat, v, true),
      pickToken: (i) => pick(st, game, st.tok[st.turn][i]),
      pickMove: (m) => m ? pick(st, game, m.t) : false,
      setPos: (seat, i, pos) => { st.tok[seat][i].pos = pos; layout(st, game); setVars(st, game); },
      absSq: (seat, pos) => absSq(seat, pos),
      danger: (seat, sq) => danger(st, seat, sq),
      victims: (seat, to) => victimsAt(st, seat, to),
      homeCount: (seat) => homeCount(st, seat),
    };
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt; st.phaseT += dt;
    if (st.mark && st.markAt && st.markCur) {
      const k = Math.min(1, dt * 7);
      for (let i = 0; i < 3; i++) st.markCur[i] += (st.markAt[i] - st.markCur[i]) * k;
      st.mark.setPosition(st.markCur[0], st.markCur[1] + 0.18 * Math.sin(st.t * 4), st.markCur[2]);
    }
    if (st.ring) st.ring.setRotation(0, st.t * 40, 0);
    if (st.over || st.manual) return;
    const seat = st.turn;
    if (isBot(st, seat)) {
      if (st.phase === "roll" && st.phaseT > 0.32 / st.speed) roll(st, game);
      else if (st.phase === "choose" && st.phaseT > 0.28 / st.speed) { const m = botMove(st, seat, st.die); if (m) doMove(st, game, m); }
      return;
    }
    if (st.phase === "roll") {
      const left = Math.ceil(ROLL_WAIT - st.phaseT);
      if (left <= 5) { const h = "Roll! Turn passes in " + left; if (game.get("hint") !== h) game.set("hint", h); }
      if (st.phaseT > ROLL_WAIT) { game.popText("Turn skipped", W(7, 11, 1.4), { color: "#FFFFFF", size: 0.5 }); game.sound("fail", 0.4); st.phase = "wait"; beginTurn(st, game, nextSeat(st, 0), false); }
    } else if (st.phase === "choose") {
      if (st.autoAt >= 0 && st.phaseT > st.autoAt) { st.autoAt = -1; doMove(st, game, st.moves[0]); return; }
      // Movable pawns bob.
      for (const m of st.moves) if (m.t.a && m.t.rest) m.t.a.setPosition(m.t.rest[0], m.t.rest[1] + 0.14 * Math.abs(Math.sin(st.t * 6 + m.t.i)), m.t.rest[2]);
      if (st.phaseT > PICK_WAIT) doMove(st, game, bestMove(st, 0, st.die, false) || st.moves[0]);
    }
  },
  on: {
    pointerDown(me, game, p) { if (p) tapAt(this, game, p); },
  },
});
`.replace('__LEVELS__', JSON.stringify(LUDO_LEVELS)).replace('__BOARD__', JSON.stringify(BOARD));

// ---------- the project ----------

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD9A0', dim: '#F3E6D6', panel: 'rgba(58,34,20,0.9)', gold: '#FFD23C' };
const POST: PostSettings = { enabled: true, bloom: 0.14, bloomThreshold: 0.85, vignette: 0.35, saturation: 1.1, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.2, tonemap: 'aces' };
const WOOD = '#8A5A36', FRAME = '#5A3620', CREAM = '#FBF3E4', LINE = '#6B4A33';

function at(c: number, r: number, y: number): Vec3 { return [(c - 7) * CELL, y, (r - 7) * CELL]; }
function lighter(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function flatText(name: string, text: string, pos: Vec3, size: number, color: string, tilt = -90): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  o.rotation = [tilt, 0, 0];
  o.ignoreTaps = true;
  return o;
}

/** The board: table, frame, yards, the track, lanes, safe stars and the centre. */
function boardObjects(): SceneObject[] {
  const out: SceneObject[] = [];
  const W15 = 15 * CELL;
  const deco = { ignoreTaps: true };
  out.push(shape('Table', 'box', [0, -0.35, 2], [44, 0.7, 40], WOOD, { gloss: 0.35, shadows: true, about: 'The wooden table under the board.', ...deco }));
  out.push(shape('Table cloth', 'box', [0, 0.005, 1.2], [W15 + 2.6, 0.02, W15 + 5.6], '#2F5D50', { gloss: 0.05, shadows: true, ...deco }));
  out.push(shape('Board frame', 'box', [0, 0.1, 0], [W15 + 0.5, 0.2, W15 + 0.5], FRAME, { gloss: 0.5, shadows: true, about: 'The board: a 15 × 15 grid with four yards, the track, four home lanes and the centre.', ...deco }));
  out.push(shape('Board', 'box', [0, 0.2, 0], [W15, 0.04, W15], LINE, { gloss: 0.2, shadows: true, ...deco }));
  const y = TOP - 0.02;
  // Yards.
  for (let k = 0; k < 4; k++) {
    const c = YARD[k];
    out.push(shape(`Yard ${k + 1}`, 'box', at(c[0], c[1], y), [6 * CELL - 0.04, 0.03, 6 * CELL - 0.04], PALETTE[k], { gloss: 0.3, batch: true, ...deco }));
    out.push(shape(`Yard ${k + 1} inside`, 'box', at(c[0], c[1], y + 0.012), [4 * CELL, 0.03, 4 * CELL], CREAM, { gloss: 0.3, batch: true, ...deco }));
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      out.push(shape(`Yard ${k + 1} nest ${dx}${dy}`, 'cylinder', at(c[0] + dx, c[1] + dy, y + 0.03), [CELL * 1.05, 0.02, CELL * 1.05], lighter(PALETTE[k], 0.35), { gloss: 0.3, batch: true, ...deco }));
    }
  }
  // Track cells (start squares in their colour, stars on the safe squares).
  TRACK.forEach((q, i) => {
    const k = STARTS.indexOf(i);
    const color = k >= 0 ? PALETTE[k] : CREAM;
    out.push(shape(`Square ${i + 1}`, 'box', at(q[0], q[1], y), [CELL - 0.05, 0.03, CELL - 0.05], color, { gloss: 0.25, batch: true, ...deco }));
    if (SAFE.includes(i)) out.push(flatText(`Safe star ${i + 1}`, '★', at(q[0], q[1], y + 0.025), 0.5, k >= 0 ? '#FFFFFF' : '#C99A2E'));
  });
  // Home lanes.
  STRETCH.forEach((lane, k) => lane.forEach((q, j) => out.push(shape(`Lane ${k + 1}.${j + 1}`, 'box', at(q[0], q[1], y), [CELL - 0.05, 0.03, CELL - 0.05], lighter(PALETTE[k], 0.15), { gloss: 0.25, batch: true, ...deco }))));
  // Centre: a dark square, a coloured arrowhead per colour pointing in, a golden spire.
  out.push(shape('Centre', 'box', at(7, 7, y), [3 * CELL - 0.05, 0.03, 3 * CELL - 0.05], '#3A2A20', { gloss: 0.4, ...deco }));
  HOME.forEach((h, k) => out.push(shape(`Home ${k + 1}`, 'box', at(h[0], h[1], y + 0.015), [CELL * 1.06, 0.03, CELL * 1.06], PALETTE[k], { rot: [0, 45, 0], gloss: 0.35, ...deco })));
  out.push(shape('Home spire base', 'cylinder', at(7, 7, TOP + 0.05), [0.5, 0.1, 0.5], '#E0A100', { gloss: 0.8, shadows: true, ...deco }));
  out.push(shape('Home spire', 'cone', at(7, 7, TOP + 0.35), [0.32, 0.5, 0.32], '#FFC93C', { gloss: 0.85, shadows: true, emissive: '#3A2A00', ...deco }));
  // Yard name plates (lying on the yards' near strip, tilted to the camera).
  const plates: Array<[string, string]> = [['MINT  {home1}/{tokensEach}', 'k0'], ['SUNNY  {home2}/{tokensEach}', 'k1'], ['SKY  {home3}/{tokensEach}', 'k2'], ['YOU  {homeYou}/{tokensEach}', 'k3']];
  plates.forEach(([text], k) => {
    const c = YARD[k];
    const near = c[1] < 7 ? 5 : 14;
    out.push(flatText(`Yard ${k + 1} name`, text, at(c[0], near, TOP + 0.04), 0.66, '#3A2212', -70));
  });
  return out;
}

/** The die (a white cube with pips on each face) on the table in front of the board, and its turn ring. */
function dieObjects(): SceneObject[] {
  const die = newObject('group', 'Die', DIE_SPOT);
  die.about = 'The die: tap it to roll on your turn. It tumbles and lands showing the roll on top.';
  die.physics = defaultPhysics('none', 'box');
  const out: SceneObject[] = [die];
  const body = shape('Die body', 'box', [0, 0, 0], [DIE_SIZE, DIE_SIZE, DIE_SIZE], '#FFFFFF', { gloss: 0.6, shadows: true, parent: die.id, about: 'The die\'s cube.' });
  out.push(body);
  const s = DIE_SIZE * 0.27, h = DIE_SIZE / 2 + 0.005, pip = DIE_SIZE * 0.18;
  const layouts: Record<number, Array<[number, number]>> = {
    1: [[0, 0]], 2: [[-s, -s], [s, s]], 3: [[-s, -s], [0, 0], [s, s]], 4: [[-s, -s], [s, -s], [-s, s], [s, s]],
    5: [[-s, -s], [s, -s], [0, 0], [-s, s], [s, s]], 6: [[-s, -s], [s, -s], [-s, 0], [s, 0], [-s, s], [s, s]],
  };
  // Face normal, the two in-face axes and the disc's turn, per value (1 up, 6 down, 2 front, 5 back, 3 right, 4 left).
  const faces: Record<number, { n: Vec3; u: Vec3; v: Vec3; rot: Vec3 }> = {
    1: { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], rot: [0, 0, 0] },
    6: { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], rot: [0, 0, 0] },
    2: { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], rot: [90, 0, 0] },
    5: { n: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0], rot: [90, 0, 0] },
    3: { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], rot: [0, 0, 90] },
    4: { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], rot: [0, 0, 90] },
  };
  for (let val = 1; val <= 6; val++) {
    const f = faces[val];
    layouts[val].forEach(([a, b], j) => {
      const pos: Vec3 = [0, 1, 2].map((i) => f.n[i] * h + f.u[i] * a + f.v[i] * b) as Vec3;
      out.push(shape(`Die pip ${val}.${j + 1}`, 'cylinder', pos, [pip, 0.02, pip], val === 1 ? '#E63946' : '#1E2230', { rot: f.rot, gloss: 0.4, parent: die.id, batch: true }));
    });
  }
  out.push(shape('Turn ring', 'torus', [DIE_SPOT[0], 0.06, DIE_SPOT[2]], [3.2, 0.5, 3.2], PALETTE[3], { gloss: 0.6, emissive: '#222222', ignoreTaps: true, about: 'Glows in the colour of the player whose turn it is.' }));
  out.push(shape('Turn marker', 'cone', [0, 1.7, 0], [0.5, 0.7, 0.5], PALETTE[3], { rot: [180, 0, 0], gloss: 0.6, emissive: '#333333', shadows: true, ignoreTaps: true, about: 'Hovers over the yard of the player whose turn it is.' }));
  return out;
}

/** Pawn templates, one per colour: a base, a body, a head and a glow ring shown when it can move. */
function pawnTemplates(): SceneObject[] {
  const out: SceneObject[] = [];
  PALETTE.forEach((col, k) => {
    const root = template(newObject('group', `Pawn ${k + 1}`, [0, 0, 0]), `Template: a ${['mint', 'sunny', 'sky', 'coral'][k]} pawn. The Ludo table script places four copies per player.`);
    root.physics = defaultPhysics('none', 'box');
    out.push(root,
      shape(`Pawn ${k + 1} base`, 'cylinder', [0, 0.06, 0], [0.46, 0.12, 0.46], lighter(col, 0.1), { gloss: 0.55, shadows: true, parent: root.id }),
      shape(`Pawn ${k + 1} body`, 'cone', [0, 0.3, 0], [0.34, 0.42, 0.34], col, { gloss: 0.6, shadows: true, parent: root.id }),
      shape(`Pawn ${k + 1} head`, 'sphere', [0, 0.56, 0], [0.27, 0.27, 0.27], lighter(col, 0.08), { gloss: 0.7, shadows: true, parent: root.id }),
      shape(`Pawn ${k + 1} ring`, 'torus', [0, 0.03, 0], [0.7, 0.3, 0.7], '#FFFFFF', { emissive: '#FFF2B0', gloss: 0.8, parent: root.id, visible: false }),
    );
  });
  return out;
}

function tableScene(name: string, view: number, script: { id: string; name: string }, hudId: string): Scene {
  const s = newScene(name, '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#3B2618', horizon: '#6E4A30', sun: '#FFF0D8', sunIntensity: 2.0, ambient: '#B89C84', shadows: true, fog: false, exposure: 1.05, toneMapping: 'aces' };
  s.post = { ...POST };
  s.gravity = 9.81;
  s.floorY = null;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  const dist = 32, pitch = 70, look: Vec3 = [0, 0, 0.9];
  cam.position = [look[0], Math.round(dist * Math.sin(pitch * Math.PI / 180) * 100) / 100, Math.round((look[2] + dist * Math.cos(pitch * Math.PI / 180)) * 100) / 100];
  cam.rotation = [-pitch, 0, 0];
  cam.camera = { fov: 42, ortho: false, orthoHeight: 8, near: 0.5, far: 120, clearColor: '#3B2618', main: true };
  cam.about = 'Looks down at the board at a steep angle so the whole board fits a portrait phone, with the die below it.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.rotation = [-62, 28, 0];
  sun.light = { ...sun.light!, intensity: 1.9, shadows: true };
  const lamp = newObject('light', 'Lamp glow', [0, 9, 1]);
  lamp.light = { type: 'point', color: '#FFD9A8', intensity: 0.9, shadows: false, range: 26 };
  const ctrl = newObject('group', 'Ludo', [0, 0, 0]);
  ctrl.about = view ? 'Runs a game of four bots on the title screen (the Ludo table script).' : 'Runs the game: the Ludo table script. The Roll and speed buttons call its roll and toggleSpeed.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0, view })];
  s.objects.push(lamp, ...boardObjects(), ...dieObjects(), ...pawnTemplates(), ctrl);
  s.hud = [hudId];
  s.about = view ? 'The title: four bots race on the table.' : 'The table: the Ludo table script places the pawns, rolls the die and runs the turns.';
  return s;
}

export function ludoRaceProject(): Project {
  const p = newProject('Ludo Race', '3d');
  p.example = 'ludorace';
  p.settings.ui = { theme: 'storybook', primary: '#FF5A5F', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(58,34,20,0.92)', radius: 16 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('turnSeat', 0), newVariable('hint', ''), newVariable('dieValue', 0), newVariable('canRoll', false),
    newVariable('fast', false, true), newVariable('speedLabel', '▶\u00A0Normal'), newVariable('tokensEach', 4),
    newVariable('homeYou', 0), newVariable('home1', 0), newVariable('home2', 0), newVariable('home3', 0),
    newVariable('score', 0),
  ];

  const script = newScript('Ludo table', 'developer', LUDO_SOURCE);
  script.steps = [
    'Place each player\'s pawns in their yard (copies of the Pawn templates); the turn goes clockwise from you.',
    'Roll: tap the die (or Roll). A 6 lets a pawn leave the yard and gives another roll; three 6s in a row lose the turn.',
    'Move: tap a glowing pawn; it hops square by square. Landing on a rival off the safe squares sends it home and gives another roll.',
    'The exact roll takes a pawn home along its coloured lane; first with every pawn home wins.',
    'Bots pick moves by capture, getting home, leaving the yard, escaping danger and safe squares; harder levels think more.',
    'Stars: win, within the par number of rolls, without losing a pawn.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: LUDO_LEVELS.length, step: 1 },
    { key: 'seed', label: 'Dice seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
    { key: 'view', label: 'Title showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: LUDO_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Ludo HUD', 'hud');
  const turnText = (i: number, text: string) => el({ type: 'text', text, anchor: 'top', align: 'center', size: 'big', color: lighter(PALETTE[SEAT_COLOR[i]], 0.2), showWhen: { name: 'turnSeat', op: 'eq', value: i } });
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    el({ type: 'text', text: 'First home wins', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: 'play' } }),
    turnText(0, '● Your turn'), turnText(1, '● Mint’s turn'), turnText(2, '● Sunny’s turn'), turnText(3, '● Sky’s turn'),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Turns: You ▸ Mint ▸ Sunny ▸ Sky', anchor: 'top', align: 'center', size: 'small', color: '#F3E6D6' }),
    // The blanks make it a long text, which gets a line of its own above the buttons (runtime/overlays.ts).
    el({ type: 'text', text: `{hint}${' '.repeat(18)}`, anchor: 'bottom', align: 'center', size: 'normal', color: '#FFE8B0' }),
    el({ type: 'button', text: '{speedLabel}', anchor: 'bottom', align: 'left', size: 'small', style: 'ghost', actions: [act('callScript', { target: 'Ludo', method: 'toggleSpeed' })] }),
    el({ type: 'button', text: '🎲 Roll', anchor: 'bottom', align: 'center', size: 'big', showWhen: { name: 'canRoll', op: 'eq', value: true }, actions: [act('callScript', { target: 'Ludo', method: 'roll' })] }),
    el({ type: 'text', text: '\u00A0\u00A0\u00A0🎲\u00A0{dieValue}\u00A0\u00A0\u00A0', anchor: 'bottom', align: 'center', size: 'big', color: '#FFFFFF', showWhen: { name: 'canRoll', op: 'eq', value: false } }),
    el({ type: 'text', text: 'Home {homeYou}/{tokensEach}', anchor: 'bottom', align: 'right', size: 'normal', color: '#FFD23C' }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#FFD9A0' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Ludo Race', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'LUDO RACE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Four pawns, one die, three rivals', anchor: 'top', color: '#FFD9A0' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Tap the die, then a glowing pawn · a 6 leaves the yard', anchor: 'bottom', size: 'small', color: '#F3E6D6' }),
    el({ type: 'text', text: 'Land on a rival to send it home · ★ squares are safe', anchor: 'bottom', size: 'small', color: '#F3E6D6' }),
    el({ type: 'text', text: 'Get every pawn round and up your lane first', anchor: 'bottom', size: 'small', color: '#F3E6D6', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    el({ type: 'text', text: 'The first pawn round and up its lane wins', anchor: 'bottom', size: 'small', color: '#F3E6D6', showWhen: { name: 'feedMode', op: 'ne', value: '' } }),
    // In a game feed this title is the preview card: the feed's own tap is Play, and stars are not kept.
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const play = tableScene('Play', 0, script, hud.id);
  play.rules = [
    saveProgressRule(),
    rule('Save speed', 'settings', [when('varChanged', { name: 'fast' })], [act('save')], 'The fast / normal choice is kept on the device.'),
  ];
  const menu = tableScene('Menu', 1, script, menuScreen.id);
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: LUDO_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const tiles = levelTiles(LUDO_LEVELS.map((_, i) => String(i + 1)), {
    w: 2.9, h: 2.1, gap: 0.35, cols: 2, center: [0, -0.7], edge: '#FBF3E4', label: '#FFFFFF', stars: '#FFE27A', info: '#FFF1DC',
    labelSize: 0.62, starsSize: 0.34, infoSize: 0.25, labelY: 0.55, starsY: -0.42, infoY: -0.74, sub: { color: '#FFF1DC', size: 0.3, y: 0.02 },
  }, lockArt.id, LUDO_LEVELS.map((l) => l.name));
  const decor: SceneObject[] = [
    quad('Levels table', [0, 0, -1.2], 12, 20, WOOD, { ignoreTaps: true }),
    ...[3, 0, 1, 2].map((k, j) => quad(`Levels colour ${j + 1}`, [(j - 1.5) * 1.55, 5.5, -1], 0.95, 0.95, PALETTE[k], { ignoreTaps: true, rot: 45 })),
  ];
  const levels = levelsScene('#3B2618', 8.4, undefined, tiles, picker, { count: LUDO_LEVELS.length, playScene: 'Play', tileColor: '#C8553D', doneColor: '#2E9E8C', lockedColor: '#5A4232', perfectColor: '#E0A100' }, levelsHudScreen.id, decor);

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
