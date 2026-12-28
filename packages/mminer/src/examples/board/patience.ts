/**
 * Patience: Klondike solitaire in portrait on green baize. Seven columns, a stock, a waste and four
 * foundations (one per suit, ace to king). Drag a card or a run of cards, or just tap it and it jumps
 * to the best place (a foundation first, then a column). Draw 1 (relaxed) or Draw 3 (classic) from
 * the menu; undo, hints, moves, a clock and a score (+10 to a foundation, +5 from the waste to a
 * column, +5 for turning a card, -15 back off a foundation, -20 per pass through the stock in draw 1,
 * a time bonus on a win). When every card is face up the game finishes itself, and a win ends with a
 * bouncing card cascade.
 *
 * Every deal in the game is winnable: DEALS lists shuffles (seeds) a steady, rule-of-thumb player
 * (pBot below) wins, sorted from the quickest to the longest, and the game walks through them deal by
 * deal (saved per mode). The test plays each one back through the play script.
 *
 * The rules live in PATIENCE_CORE_JS, plain JavaScript pasted into the script and also loaded by
 * the tests (PCORE). Cards are copies of one "Card" template whose corner, centre and back parts the
 * script fills in; the deck art is drawn from shapes and text, large corner indices for phones.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, words, type ScreenColors } from '../arcadekit';
import { RNG_JS, makeRng, shape, template } from '../merge/common';

// ---------- rules ----------

export const PATIENCE_CORE_JS = `function cSuit(c) { return Math.floor(c / 13); }
function cRank(c) { return (c % 13) + 1; }
function cRed(c) { const s = cSuit(c); return s === 1 || s === 2; }
function pDeal(seed, draw) {
  const rnd = makeRng(seed);
  const deck = [];
  for (let i = 0; i < 52; i++) deck.push(i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
  const s = { draw: draw === 3 ? 3 : 1, stock: [], waste: [], found: [[], [], [], []], tab: [[], [], [], [], [], [], []], up: [], score: 0, moves: 0, recycles: 0, idle: 0 };
  for (let i = 0; i < 52; i++) s.up.push(false);
  let k = 0;
  for (let r = 0; r < 7; r++) for (let c = r; c < 7; c++) s.tab[c].push(deck[k++]);
  for (let c = 0; c < 7; c++) s.up[s.tab[c][s.tab[c].length - 1]] = true;
  while (k < 52) s.stock.push(deck[k++]);
  return s;
}
function pPile(s, p) {
  if (p === "s") return s.stock;
  if (p === "w") return s.waste;
  if (p[0] === "f") return s.found[Number(p[1])];
  return s.tab[Number(p[1])];
}
function pFits(s, cards, to) {
  const c = cards[0], pile = pPile(s, to);
  if (to[0] === "f") return cards.length === 1 && cSuit(c) === Number(to[1]) && cRank(c) === pile.length + 1;
  if (to[0] === "t") {
    if (!pile.length) return cRank(c) === 13;
    const top = pile[pile.length - 1];
    return s.up[top] && cRed(top) !== cRed(c) && cRank(top) === cRank(c) + 1;
  }
  return false;
}
function pRun(s, from, idx) {
  if (from === "s") return null;
  const pile = pPile(s, from);
  if (idx < 0 || idx >= pile.length) return null;
  if ((from === "w" || from[0] === "f") && idx !== pile.length - 1) return null;
  for (let i = idx; i < pile.length; i++) {
    if (!s.up[pile[i]]) return null;
    if (i > idx) { const a = pile[i - 1], b = pile[i]; if (cRed(a) === cRed(b) || cRank(a) !== cRank(b) + 1) return null; }
  }
  return pile.slice(idx);
}
function pMove(s, from, idx, to) {
  if (from === to) return null;
  const run = pRun(s, from, idx);
  if (!run || !pFits(s, run, to)) return null;
  const src = pPile(s, from), dst = pPile(s, to);
  src.splice(idx);
  for (const c of run) dst.push(c);
  let pts = 0, flipped = -1;
  if (to[0] === "f") pts += 10;
  if (from === "w" && to[0] === "t") pts += 5;
  if (from[0] === "f") pts -= 15;
  if (from[0] === "t" && src.length && !s.up[src[src.length - 1]]) { flipped = src[src.length - 1]; s.up[flipped] = true; pts += 5; }
  s.score = Math.max(0, s.score + pts);
  s.moves++;
  s.idle = 0;
  return { run, flipped, pts, from, to };
}
function pDraw(s) {
  if (!s.stock.length) {
    if (!s.waste.length) return null;
    while (s.waste.length) { const c = s.waste.pop(); s.up[c] = false; s.stock.push(c); }
    s.recycles++;
    if (s.draw === 1) s.score = Math.max(0, s.score - 20);
    s.moves++;
    s.idle++;
    return { recycled: true, cards: [] };
  }
  const n = Math.min(s.draw, s.stock.length), cards = [];
  for (let i = 0; i < n; i++) { const c = s.stock.pop(); s.up[c] = true; s.waste.push(c); cards.push(c); }
  s.moves++;
  s.idle++;
  return { recycled: false, cards };
}
function pWon(s) { return s.found.every((f) => f.length === 13); }
function pCanFinish(s) { return !s.stock.length && !s.waste.length && s.tab.every((col) => col.every((c) => s.up[c])) && !pWon(s); }
/** Where a tapped card (and the cards on it) should go: a foundation first, then a column. */
function pTapTarget(s, from, idx) {
  const run = pRun(s, from, idx);
  if (!run) return null;
  if (run.length === 1 && from[0] !== "f") { const f = "f" + cSuit(run[0]); if (pFits(s, run, f)) return f; }
  let empty = null;
  for (let i = 0; i < 7; i++) {
    const t = "t" + i;
    if (t === from || !pFits(s, run, t)) continue;
    if (s.tab[i].length) return t;
    if (empty === null && !(from[0] === "t" && idx === 0)) empty = t;
  }
  return empty;
}
/** Useful moves, best first: [{ from, idx, to, why }]. Pointless shuffles (a king from one empty spot to
 * another, a run onto an equal spot that turns nothing over) are left out. */
function pMoves(s) {
  const out = [];
  const tops = [];
  if (s.waste.length) tops.push(["w", s.waste.length - 1]);
  for (let i = 0; i < 7; i++) if (s.tab[i].length) tops.push(["t" + i, s.tab[i].length - 1]);
  for (const [from, idx] of tops) {
    const c = pPile(s, from)[idx], f = "f" + cSuit(c);
    if (pFits(s, [c], f)) out.push({ from, idx, to: f, why: from === "w" ? 2 : 1 });
  }
  const kingWaiting = (s.waste.length && cRank(s.waste[s.waste.length - 1]) === 13) || s.tab.some((col) => { for (let j = 1; j < col.length; j++) if (s.up[col[j]] && !s.up[col[j - 1]] && cRank(col[j]) === 13) return true; return false; });
  for (let i = 0; i < 7; i++) {
    const col = s.tab[i];
    for (let j = 0; j < col.length; j++) {
      if (!s.up[col[j]]) continue;
      const run = pRun(s, "t" + i, j);
      if (!run) continue;
      const reveals = j > 0 && !s.up[col[j - 1]];
      const empties = j === 0;
      for (let k = 0; k < 7; k++) {
        if (k === i || !pFits(s, run, "t" + k)) continue;
        const toEmpty = !s.tab[k].length;
        if (reveals) out.push({ from: "t" + i, idx: j, to: "t" + k, why: 0, depth: j });
        else if (empties && !toEmpty && kingWaiting) out.push({ from: "t" + i, idx: j, to: "t" + k, why: 4 });
        else if (!reveals && !empties && !toEmpty && j > 0) {
          // Moving part of a face-up run opens a card that could go to a foundation.
          const under = col[j - 1];
          if (pFits(s, [under], "f" + cSuit(under))) out.push({ from: "t" + i, idx: j, to: "t" + k, why: 3 });
        }
      }
    }
  }
  if (s.waste.length) {
    const w = s.waste.length - 1;
    for (let k = 0; k < 7; k++) if (pFits(s, [s.waste[w]], "t" + k)) { out.push({ from: "w", idx: w, to: "t" + k, why: s.tab[k].length ? 5 : 6 }); break; }
  }
  out.sort((a, b) => a.why - b.why || (b.depth || 0) - (a.depth || 0));
  return out;
}
/** The cards that can come up on the waste by drawing alone (draw 3 skips some until a later pass). */
function pReachable(s) {
  if (s.draw === 1) return s.stock.concat(s.waste);
  const stock = s.stock.slice(), waste = s.waste.slice(), seen = [];
  if (waste.length) seen.push(waste[waste.length - 1]);
  const n = stock.length + waste.length, limit = 2 * (Math.ceil(n / 3) + 2);
  for (let i = 0; i < limit; i++) {
    if (!stock.length) { while (waste.length) stock.push(waste.pop()); continue; }
    for (let k = 0; k < 3 && stock.length; k++) waste.push(stock.pop());
    const top = waste[waste.length - 1];
    if (seen.indexOf(top) < 0) seen.push(top);
  }
  return seen;
}
/** Can a card waiting in the stock or the waste be played where things stand? */
function pStockHelps(s) {
  for (const c of pReachable(s)) {
    if (pFits(s, [c], "f" + cSuit(c))) return true;
    for (let k = 0; k < 7; k++) if (pFits(s, [c], "t" + k)) return true;
  }
  return false;
}
/** A steady player's next step: a move, "draw", or null when nothing is left to try. */
function pBot(s) {
  const m = pMoves(s);
  if (m.length) return m[0];
  if (!pStockHelps(s)) return null;
  if (s.idle > 2 * (Math.ceil((s.stock.length + s.waste.length) / s.draw) + 2)) return null;
  return "draw";
}
/** Nothing useful can happen: no move on the table and no card in the stock fits anywhere. */
function pStuck(s) { return !pWon(s) && !pMoves(s).length && !pStockHelps(s); }
`;

export interface PState { draw: number; stock: number[]; waste: number[]; found: number[][]; tab: number[][]; up: boolean[]; score: number; moves: number; recycles: number; idle: number }
export interface PMove { from: string; idx: number; to: string; why: number }
export interface PCore {
  cSuit(c: number): number; cRank(c: number): number; cRed(c: number): boolean;
  pDeal(seed: number, draw: number): PState; pPile(s: PState, p: string): number[];
  pFits(s: PState, cards: number[], to: string): boolean; pRun(s: PState, from: string, idx: number): number[] | null;
  pMove(s: PState, from: string, idx: number, to: string): { run: number[]; flipped: number; pts: number } | null;
  pDraw(s: PState): { recycled: boolean; cards: number[] } | null;
  pWon(s: PState): boolean; pCanFinish(s: PState): boolean; pTapTarget(s: PState, from: string, idx: number): string | null;
  pMoves(s: PState): PMove[]; pStockHelps(s: PState): boolean; pBot(s: PState): PMove | 'draw' | null; pStuck(s: PState): boolean;
}

let pcore: PCore | null = null;
/**
 * The rules for TypeScript (tests, the deal list check): the same code the play script runs, made on
 * first use (it needs eval, which the studio's page may not do; nothing there calls it).
 */
export function patienceCore(): PCore {
  pcore ??= new Function('makeRng', `${PATIENCE_CORE_JS}\nreturn { cSuit, cRank, cRed, pDeal, pPile, pFits, pRun, pMove, pDraw, pWon, pCanFinish, pTapTarget, pMoves, pStockHelps, pBot, pStuck };`)(
    (seed: number) => makeRng(seed),
  ) as PCore;
  return pcore;
}

/**
 * Winnable deals (shuffle seeds), quickest first: the steady player pBot wins each of them. Found by
 * scanning seeds 7919·n + draw; the Patience test plays every one back through the play script.
 */
export const DEALS: Record<1 | 3, number[]> = {
  1: [918605, 871091, 7920, 348437, 467222, 625602, 712711, 791901, 839415, 47515, 79191, 744387, 958200, 989876, 997795, 617683, 253409, 15839, 190057, 649359, 1076985, 372194, 395951, 506817, 807739, 831496, 110867, 316761, 1092823, 1172013, 1187851, 285085, 166300, 213814, 720630, 1069066, 586007, 142543, 538493, 657278, 1053228, 261328, 380113, 522655, 673116, 847334, 1084904, 823577, 546412, 768144, 87110, 1045309, 1179932, 63353, 1021552, 1164094, 443465, 332599, 95029, 942362],
  3: [3769447, 1029473, 633523, 4497995, 3500201, 1892644, 1512532, 3642743, 4466319, 95031, 4070369, 150464, 1124501, 1734264, 4395048, 1338314, 2589516, 2035186, 2082700, 3793204, 1773859, 2256918, 3318064, 332601, 427629, 593928, 1797616, 3777366, 665199, 1955996, 79193, 1053230, 1116582, 2597435, 3690257, 2367784, 2906276, 4141640, 1417504, 2930033, 4094126, 4260425, 4434643, 1148258, 2945871, 1354152, 950283, 1156177, 3650662, 285087, 776065, 3991179, 681037, 831498, 1164096, 4323777, 1480856, 1647155, 799822, 2043105],
};

/** Card size and where the piles sit (metres; the camera shows 16.8 m top to bottom, 7.8 m across). */
export const CARD = { w: 1.0, h: 1.4 };
export const LAY = { dx: 1.08, topY: 4.75, tabY: 2.9, minY: -5.7, fanDown: 0.22, fanMin: 0.3, fanMax: 0.5, wasteFan: 0.27, floorY: -7.3 };
/** Par time (s) for the time star, per draw mode. */
export const PAR: Record<1 | 3, number> = { 1: 300, 3: 420 };
/**
 * A run in a game feed (Swipe & Play): one of the quickest draw-1 deals against a four-minute clock.
 * Clearing it, getting stuck or the clock running out ends the run; the score is the deal's score.
 */
export const FEED_RUN = { secs: 240, deals: 12 };

// ---------- the script ----------

export const PATIENCE_SOURCE = `// Patience (Klondike). Drag cards or runs between piles, or tap a card to send it to the best place.
// Tap the stock to draw (1 or 3 cards); an empty stock turns the waste over. HUD buttons call
// me.undo(), me.hint() and me.newDeal().
const DEALS = ${JSON.stringify(DEALS)};
const CARD = ${JSON.stringify(CARD)}, LAY = ${JSON.stringify(LAY)}, PAR = ${JSON.stringify(PAR)}, FEED = ${JSON.stringify(FEED_RUN)};
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["♠", "♥", "♦", "♣"];
const RED = "#D42F45", BLACK = "#1D2433";
${RNG_JS}
${PATIENCE_CORE_JS}
function colX(i) { return (i - 3) * LAY.dx; }
function slotPos(p) {
  if (p === "s") return [colX(0), LAY.topY];
  if (p === "w") return [colX(1), LAY.topY];
  if (p[0] === "f") return [colX(3 + Number(p[1])), LAY.topY];
  return [colX(Number(p[1])), LAY.tabY];
}
function fanOf(s, i) {
  const col = s.tab[i];
  let downs = 0;
  for (const c of col) if (!s.up[c]) downs++;
  const ups = col.length - downs;
  if (ups <= 1) return LAY.fanMax;
  return Math.max(LAY.fanMin, Math.min(LAY.fanMax, (LAY.tabY - LAY.minY - downs * LAY.fanDown) / (ups - 1)));
}
/** Where every card belongs now: card -> [x, y, z]. */
function targets(st) {
  const s = st.s, out = [];
  s.stock.forEach((c, j) => { out[c] = [colX(0) - Math.floor(j / 8) * 0.02, LAY.topY + Math.floor(j / 8) * 0.02, 0.2 + j * 0.05]; });
  const wl = s.waste.length;
  s.waste.forEach((c, j) => { const k = s.draw === 3 ? Math.max(0, j - Math.max(0, wl - 3)) : 0; out[c] = [colX(1) + k * LAY.wasteFan, LAY.topY, 0.2 + j * 0.05]; });
  s.found.forEach((f, i) => f.forEach((c, j) => { out[c] = [colX(3 + i), LAY.topY, 0.2 + j * 0.05]; }));
  s.tab.forEach((col, i) => {
    const fan = fanOf(s, i);
    let y = LAY.tabY;
    col.forEach((c, j) => { out[c] = [colX(i), y, 0.2 + j * 0.05]; y -= s.up[c] ? fan : LAY.fanDown; });
  });
  return out;
}
/** Where the next card dropped on a pile would sit. */
function nextPos(st, p) {
  if (p[0] === "t") {
    const i = Number(p[1]), col = st.s.tab[i];
    if (!col.length) return slotPos(p);
    const t = st.tgt[col[col.length - 1]];
    return [t[0], t[1] - fanOf(st.s, i)];
  }
  return slotPos(p);
}
function kid(game, root, part) {
  if (!root) return null;
  const n = root.name.slice(root.name.lastIndexOf(" ") + 1);
  return game.find("Card " + part + " " + n);
}
function paintCard(game, card, c) {
  const red = cRed(c), r = cRank(c), col = red ? RED : BLACK;
  if (card.rank) { card.rank.setText(RANKS[r - 1]); card.rank.setColor(col); }
  if (card.suit) { card.suit.setText(SUITS[cSuit(c)]); card.suit.setColor(col); }
  if (card.pip) { card.pip.setText(r > 10 ? RANKS[r - 1] : SUITS[cSuit(c)]); card.pip.setColor(r > 10 ? (red ? "#A3122A" : "#14213D") : col); }
  if (card.court) { if (r > 10) { card.court.show(); card.court.setColor(red ? "#FFD8DC" : "#D9E4FF"); } else card.court.hide(); }
}
function spawnCards(st, game) {
  st.cards = [];
  for (let c = 0; c < 52; c++) {
    const a = game.spawn("Card", [colX(0), LAY.topY, 0.2]);
    const card = { a, rank: kid(game, a, "rank"), suit: kid(game, a, "suit"), pip: kid(game, a, "pip"), court: kid(game, a, "court"), back: kid(game, a, "back"), up: null, at: "" };
    paintCard(game, card, c);
    st.cards.push(card);
  }
}
function setFace(st, game, c, up, animate) {
  const card = st.cards[c];
  if (card.up === up) return;
  card.up = up;
  if (card.back) { if (up) card.back.hide(); else card.back.show(); }
  if (animate && up && card.a) { card.a.setScale(0.05, 1, 1); game.tween(card.a, { scale: [1, 1, 1] }, 0.14, { ease: "out" }); }
}
/** Moves every card to where it belongs (tweened), turning faces as needed. */
function layout(st, game, speed) {
  st.tgt = targets(st);
  const dragged = st.drag && st.drag.moved ? st.drag.run : [];
  for (let c = 0; c < 52; c++) {
    const card = st.cards[c], t = st.tgt[c];
    if (!t) continue;
    setFace(st, game, c, !!st.s.up[c], speed !== 0);
    if (dragged.indexOf(c) >= 0 || !card.a) continue;
    const key = t[0].toFixed(3) + "," + t[1].toFixed(3) + "," + t[2].toFixed(3);
    if (key === card.at) continue;
    card.at = key;
    if (!speed) { card.a.setPosition(t[0], t[1], t[2]); continue; }
    const p = card.a.position;
    card.a.setPosition(p[0], p[1], Math.max(p[2], 3 + t[2]));
    // The scale too: one tween per card, so this one replaces the turning one (setFace) and has to finish it.
    game.tween(card.a, { position: [t[0], t[1], 3 + t[2]], scale: [1, 1, 1] }, speed, { ease: "out", then: () => { if (card.at === key) card.a.setPosition(t[0], t[1], t[2]); } });
  }
  const slot = game.find("Stock again");
  if (slot) { if (!st.s.stock.length && st.s.waste.length) slot.show(); else slot.hide(); }
}
function clock(t) { const s = Math.floor(t); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function showVars(st, game) {
  game.set("score", st.s.score);
  game.set("moves", st.s.moves);
  game.set("cardsHome", st.s.found.reduce((n, f) => n + f.length, 0));
}

/** The card (and pile) under a point: the top-most face-up card, a face-down one, or the stock. */
function pickCard(st, w) {
  const s = st.s;
  let best = null, bz = -1;
  const consider = (from, idx, c) => {
    const t = st.tgt[c];
    if (!t || Math.abs(w[0] - t[0]) > CARD.w / 2 + 0.04 || Math.abs(w[1] - t[1]) > CARD.h / 2 + 0.04) return;
    if (t[2] > bz) { bz = t[2]; best = { from, idx, c }; }
  };
  if (s.waste.length) consider("w", s.waste.length - 1, s.waste[s.waste.length - 1]);
  s.found.forEach((f, i) => { if (f.length) consider("f" + i, f.length - 1, f[f.length - 1]); });
  s.tab.forEach((col, i) => col.forEach((c, j) => consider("t" + i, j, c)));
  if (best) return best;
  const sp = slotPos("s");
  if (Math.abs(w[0] - sp[0]) <= CARD.w / 2 + 0.06 && Math.abs(w[1] - sp[1]) <= CARD.h / 2 + 0.06) return { from: "s", idx: -1, c: -1 };
  return null;
}

function remember(st) { st.history.push(JSON.stringify(st.s)); if (st.history.length > 400) st.history.shift(); }

function startClock(st) { if (!st.running && !st.view) st.running = true; }

function drawStock(st, game) {
  if (st.over || st.auto) return;
  remember(st);
  const r = pDraw(st.s);
  if (!r) { st.history.pop(); if (!st.view) { game.sound("fail", 0.3); game.popText("Stock is empty", [colX(0), LAY.topY - 1, 6], { color: "#FFFFFF", size: 0.4 }); } return; }
  startClock(st);
  if (r.recycled) { game.sound("whoosh", 0.5); if (!st.view && st.s.draw === 1) game.popText("-20", [colX(0), LAY.topY - 0.9, 6], { color: "#FFB3B3", size: 0.45 }); }
  else game.sound("click", 0.45);
  layout(st, game, 0.16);
  afterMove(st, game);
}

function doMove(st, game, from, idx, to) {
  if (st.over) return false;
  remember(st);
  const r = pMove(st.s, from, idx, to);
  if (!r) { st.history.pop(); return false; }
  startClock(st);
  layout(st, game, 0.16);
  const d = st.tgt[r.run[0]];
  if (!st.view) {
    if (to[0] === "f") {
      const rank = cRank(r.run[0]);
      game.note(["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6", "E6", "F6", "G6", "A6"][rank - 1], 0.18, { wave: "triangle", volume: 0.35 });
      game.burst([d[0], d[1], 6], { color: "#FFD166", color2: "#FFFFFF", count: rank === 13 ? 40 : 14, speed: rank === 13 ? 4 : 2.2, shape: "star" });
      if (rank === 13) { game.popText(SUITS[cSuit(r.run[0])] + " done!", [d[0], d[1] - 1.1, 6], { color: "#FFE08A", size: 0.5 }); game.sound("combo", 0.6); }
      else if (r.pts > 0) game.popText("+" + r.pts, [d[0], d[1] - 0.9, 6], { color: "#FFFFFF", size: 0.4 });
    } else {
      game.sound("place", 0.5);
      if (r.pts > 0) game.popText("+" + r.pts, [d[0], d[1] + 0.5, 6], { color: "#FFFFFF", size: 0.4 });
    }
    if (r.flipped >= 0) game.wait(0.12, () => game.sound("pop", 0.35));
    game.vibrate(6);
  } else game.sound("click", 0.15);
  afterMove(st, game);
  return true;
}

function afterMove(st, game) {
  showVars(st, game);
  if (pWon(st.s)) { win(st, game); return; }
  if (pCanFinish(st.s) && !st.auto) {
    st.auto = true; st.autoT = 0;
    if (!st.view) { game.popText("Finishing…", [0, 0, 6], { color: "#FFE08A", size: 0.6 }); game.sound("whoosh", 0.5); }
    return;
  }
  if (!st.view && pStuck(st.s)) { st.stuckAt = st.t; game.wait(0.7, () => { if (st.stuckAt >= 0 && pStuck(st.s)) lose(st, game); }); }
}

function tapCard(st, game, hit) {
  if (hit.from === "s") { drawStock(st, game); return; }
  const to = pTapTarget(st.s, hit.from, hit.idx);
  if (to && doMove(st, game, hit.from, hit.idx, to)) return;
  const card = st.cards[hit.c];
  if (card && card.a) card.a.flash("#FFB3B3", 0.12);
  game.sound("fail", 0.25);
}

function press(st, game, w) {
  if (st.view) return;
  if (st.over) { if (st.cascade && !st.cascade.shown) showResults(st, game); return; }
  if (st.auto || !w) return;
  const hit = pickCard(st, w);
  if (!hit) return;
  if (hit.from === "s") { st.drag = { stock: true }; return; }
  const run = pRun(st.s, hit.from, hit.idx);
  if (!run) { const card = st.cards[hit.c]; if (card && card.a) card.a.flash("#FFFFFF", 0.1); return; }
  const b = st.tgt[run[0]];
  st.drag = { from: hit.from, idx: hit.idx, c: hit.c, run, sx: w[0], sy: w[1], bx: b[0], by: b[1], moved: false, x: b[0], y: b[1] };
}
function dragTo(st, game, w) {
  const d = st.drag;
  if (!d || d.stock || !w) return;
  const dx = w[0] - d.sx, dy = w[1] - d.sy;
  if (!d.moved && Math.hypot(dx, dy) < 0.15) return;
  if (!d.moved) { d.moved = true; game.sound("click", 0.25); }
  d.x = d.bx + dx; d.y = d.by + dy;
  d.run.forEach((c, k) => { const a = st.cards[c].a; if (a) a.setPosition(d.x, d.y - k * 0.42, 4 + k * 0.05); st.cards[c].at = ""; });
}
function release(st, game, w) {
  const d = st.drag;
  st.drag = null;
  if (!d) return;
  if (d.stock) { const hit = w ? pickCard(st, w) : null; if (hit && hit.from === "s") drawStock(st, game); return; }
  if (!d.moved) { tapCard(st, game, { from: d.from, idx: d.idx, c: d.c }); return; }
  // Dropped: the nearest pile within reach that takes the run.
  let best = null, bd = 1.25;
  for (const p of ["f0", "f1", "f2", "f3", "t0", "t1", "t2", "t3", "t4", "t5", "t6"]) {
    if (p === d.from || !pFits(st.s, d.run, p)) continue;
    const n = nextPos(st, p), dd = Math.hypot((n[0] - d.x) * 1.2, n[1] - d.y);
    if (dd < bd) { bd = dd; best = p; }
  }
  if (best && doMove(st, game, d.from, d.idx, best)) return;
  game.sound("pop", 0.3);
  layout(st, game, 0.18);
}
/** A touch taken away (in a game feed: a vertical swipe to the next game): no tap, no drop. */
function letGo(st, game) {
  const d = st.drag;
  st.drag = null;
  if (d && d.moved) layout(st, game, 0.18);
}

function undo(st, game) {
  if (st.over || st.auto || st.view) return;
  if (!st.history.length) { game.popText("Nothing to undo", [0, LAY.minY, 6], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.3); return; }
  st.s = JSON.parse(st.history.pop());
  st.undos++; st.stuckAt = -1;
  game.sound("whoosh", 0.4);
  layout(st, game, 0.16);
  showVars(st, game);
}
function hint(st, game) {
  if (st.over || st.auto || st.view) return;
  st.hints++;
  const m = pMoves(st.s)[0];
  if (m) {
    const run = pRun(st.s, m.from, m.idx), n = nextPos(st, m.to);
    run.forEach((c) => { const a = st.cards[c].a; if (a) a.flash("#FFE08A", 0.35); });
    const dest = pPile(st.s, m.to);
    if (dest.length) { const a = st.cards[dest[dest.length - 1]].a; if (a) game.wait(0.3, () => a.flash("#9BF6B0", 0.35)); }
    game.burst([n[0], n[1], 6], { color: "#9BF6B0", color2: "#FFFFFF", count: 12, speed: 1.6 });
    game.sound("select", 0.4);
    return m;
  }
  if (pStockHelps(st.s)) {
    const sp = slotPos("s");
    game.popText(st.s.stock.length ? "Draw a card" : "Turn the stock over", [sp[0] + 1.2, sp[1] - 1.1, 6], { color: "#FFE08A", size: 0.42 });
    const top = st.s.stock[st.s.stock.length - 1];
    if (top !== undefined && st.cards[top].a) st.cards[top].a.flash("#FFE08A", 0.35);
    game.sound("select", 0.4);
    return "draw";
  }
  game.popText("No moves left · try Undo", [0, 0, 6], { color: "#FFB3B3", size: 0.45 });
  game.sound("fail", 0.4);
  return null;
}

function dealKey(st) { return "deal" + st.s.draw; }
function nextDeal(st, game) {
  const k = dealKey(st), list = DEALS[st.s.draw];
  game.set(k, (Math.floor(Number(game.get(k) || 0)) + 1) % list.length);
  game.add("saveTick", 1);
}

function win(st, game) {
  if (st.over) return;
  st.over = true; st.auto = false; st.running = false;
  if (st.view) { startCascade(st, game); return; }
  const secs = Math.max(1, Math.round(st.t)), draw = st.s.draw, par = PAR[draw];
  const bonus = Math.max(0, Math.round((par * 2 - secs) * 2));
  const total = st.s.score + bonus;
  const fast = secs <= par, clean = st.undos === 0 && st.hints === 0;
  const stars = 1 + (fast ? 1 : 0) + (clean ? 1 : 0);
  const bestKey = "bestScore" + draw, best = Number(game.get(bestKey) || 0);
  const isBest = total > best;
  if (isBest) game.set(bestKey, total);
  game.add("wins" + draw, 1);
  nextDeal(st, game);
  game.set("score", total);
  game.set("won", true);
  game.set("resultTitle", stars === 3 ? "Flawless!" : "You won!");
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  game.set("resultLine1", "Score " + total + (isBest ? "  · new best!" : "  · best " + Math.max(best, total)));
  game.set("resultLine2", clock(secs) + " (" + (fast ? "under " + clock(par) + " ✓" : "par " + clock(par) + " ✗") + ")  ·  " + st.s.moves + " moves  ·  " + (clean ? "no undo or hints ✓" : "undo/hints used ✗") + "  ·  time bonus " + bonus);
  game.sound("clear", 0.9);
  game.wait(0.4, () => game.sound("cheer", 0.6));
  game.flash("#FFFFFF", 0.2);
  startCascade(st, game);
}
function lose(st, game) {
  if (st.over) return;
  st.over = true; st.running = false;
  const home = st.s.found.reduce((n, f) => n + f.length, 0);
  game.set("won", false);
  game.set("resultTitle", "No moves left");
  game.set("resultStars", "");
  game.set("resultLine1", home + " of 52 cards home");
  game.set("resultLine2", "Every deal here can be won: try it again, and turn face-down cards over early");
  game.sound("over", 0.7);
  game.shake(0.12, 0.3);
  game.wait(1.0, () => game.showScreen("Results"));
}
/** A feed run's clock ran out: the run ends with the score so far (the Results screen is the feed's end). */
function timeUp(st, game) {
  if (st.over) return;
  st.over = true; st.running = false; st.auto = false;
  letGo(st, game);
  const home = st.s.found.reduce((n, f) => n + f.length, 0);
  game.set("clock", "0:00");
  game.set("won", false);
  game.set("resultTitle", "Time's up");
  game.set("resultStars", "");
  game.set("resultLine1", "Score " + st.s.score + "  ·  " + home + " of 52 cards home");
  game.set("resultLine2", "Turn face-down cards over early and send cards home as soon as they fit");
  game.sound("over", 0.7);
  game.wait(0.8, () => game.showScreen("Results"));
}
function showResults(st, game) {
  if (!st.cascade || st.cascade.shown) return;
  st.cascade.shown = true;
  if (!st.view) game.showScreen("Results");
}
/** The win: cards leap off the foundations one by one and bounce down the table. */
function startCascade(st, game) {
  const order = [];
  for (let r = 12; r >= 0; r--) for (let i = 0; i < 4; i++) { const c = st.s.found[i][r]; if (c !== undefined) order.push(c); }
  st.cascade = { order, next: 0, t: 0, flying: [], shown: false, end: -1 };
}
function stepCascade(st, game, dt) {
  const k = st.cascade;
  k.t += dt;
  while (k.next < k.order.length && k.t >= k.next * 0.09) {
    const c = k.order[k.next++], card = st.cards[c];
    if (!card.a) continue;
    const p = card.a.position;
    card.at = "";
    k.flying.push({ c, x: p[0], y: p[1], z: 6 + k.next * 0.02, vx: (st.rnd() < 0.5 ? -1 : 1) * (1.4 + st.rnd() * 2.6), vy: 1 + st.rnd() * 4 });
    if (!st.view && k.next % 4 === 1) game.note(["C5", "E5", "G5", "C6"][Math.floor(k.next / 4) % 4], 0.12, { wave: "triangle", volume: 0.15 });
  }
  for (const f of k.flying) {
    if (f.done) continue;
    f.vy -= 20 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
    if (f.y < LAY.floorY) { f.y = LAY.floorY; f.vy = Math.abs(f.vy) * 0.72; }
    if (Math.abs(f.x) > 5) f.done = true;
    const a = st.cards[f.c].a;
    if (a) a.setPosition(f.x, f.y, f.z);
  }
  if (k.next >= k.order.length && k.flying.every((f) => f.done)) {
    if (k.end < 0) k.end = k.t;
    if (k.t - k.end > (st.view ? 1.5 : 0.4)) {
      if (st.view) newShowcaseDeal(st, game); else showResults(st, game);
    }
  } else if (k.t > 12) showResults(st, game);
}

function deal(st, game, seed, draw) {
  st.s = pDeal(seed, draw);
  st.history = []; st.undos = 0; st.hints = 0; st.t = 0; st.running = false; st.over = false; st.auto = false; st.autoT = 0; st.cascade = null; st.stuckAt = -1; st.drag = null;
  for (const card of st.cards) card.at = "";
  // Deal animation: every card flies from the stock to its place, column by column.
  st.tgt = targets(st);
  const sp = slotPos("s");
  for (let c = 0; c < 52; c++) {
    const card = st.cards[c];
    card.up = null;
    setFace(st, game, c, false, false);
    if (card.a) card.a.setPosition(sp[0], sp[1], 0.2 + c * 0.01);
  }
  let k = 0;
  st.s.tab.forEach((col) => col.forEach((c) => {
    const card = st.cards[c], t = st.tgt[c], up = st.s.up[c];
    card.at = t[0].toFixed(3) + "," + t[1].toFixed(3) + "," + t[2].toFixed(3);
    const delay = 0.15 + k++ * 0.035;
    game.wait(delay, () => {
      if (card.a) game.tween(card.a, { position: [t[0], t[1], t[2]] }, 0.22, { ease: "out" });
      if (!st.view && k % 3 === 0) game.sound("click", 0.15);
      if (up) game.wait(0.22, () => setFace(st, game, c, true, true));
    });
  }));
  st.s.stock.forEach((c) => { const t = st.tgt[c]; st.cards[c].at = t[0].toFixed(3) + "," + t[1].toFixed(3) + "," + t[2].toFixed(3); if (st.cards[c].a) st.cards[c].a.setPosition(t[0], t[1], t[2]); });
  st.dealtAt = 0.2 + k * 0.035 + 0.3;
  showVars(st, game);
}
function newShowcaseDeal(st, game) {
  const list = DEALS[1];
  st.showIdx = (st.showIdx + 1) % list.length;
  deal(st, game, list[st.showIdx], 1);
}

behaviour("Patience", {
  settings: { seed: 0, draw: 0, view: 0 },
  start(me, game) {
    const st = this;
    // In a game feed the preview card is the showcase (the steady player plays it); a run is one quick deal on the clock.
    st.view = Number(st.view) === 1 || game.feed.mode === "preview";
    st.feed = !st.view && game.feed.mode === "play";
    st.rnd = makeRng(st.seed || 0);
    st.t = 0; st.clock = -1;
    spawnCards(st, game);
    const draw = Number(st.draw) === 3 || (!Number(st.draw) && !st.feed && Number(game.get("drawMode")) === 3) ? 3 : 1;
    let seed;
    if (st.view) { st.showIdx = Math.floor(st.rnd() * 10); seed = DEALS[1][st.showIdx]; }
    else if (Number(st.seed)) seed = Number(st.seed);
    else if (st.feed) seed = DEALS[draw][Math.floor(game.random(0, FEED.deals)) % FEED.deals];
    else {
      const list = DEALS[draw];
      const idx = Math.max(0, Math.floor(Number(game.get("deal" + draw) || 0))) % list.length;
      seed = list[idx];
    }
    deal(st, game, seed, st.view ? 1 : draw);
    if (!st.view) {
      const idx = Math.max(0, Math.floor(Number(game.get("deal" + draw) || 0))) % DEALS[draw].length;
      game.set("dealLabel", "Deal " + (idx + 1) + " · Draw " + draw);
      game.set("won", false);
      game.set("clock", "0:00");
    }
    // A feed run's clock counts down from the first second.
    if (st.feed) { st.running = true; game.set("clock", clock(FEED.secs)); }
    me.undo = () => undo(st, game);
    me.hint = () => hint(st, game);
    me.newDeal = () => { if (!st.view) { nextDeal(st, game); game.restartScene(); } };
    st.core = {
      state: () => st.s,
      setState: (s) => { st.s = s; layout(st, game, 0); afterMove(st, game); },
      pos: (c) => st.tgt[c],
      // A finger on a card's top strip (the part a fanned column shows).
      tap: (from, idx) => { const pile = from === "s" ? null : pPile(st.s, from); const c = pile ? pile[idx] : -1; const w = c >= 0 ? st.tgt[c] : slotPos("s"); press(st, game, [w[0], w[1] + 0.5, 0]); release(st, game, [w[0], w[1] + 0.5, 0]); },
      drag: (from, idx, to) => {
        const c = pPile(st.s, from)[idx], b = [st.tgt[c][0], st.tgt[c][1] + 0.5], n = nextPos(st, to);
        press(st, game, [b[0], b[1], 0]);
        dragTo(st, game, [b[0] + 0.3, b[1] - 0.3, 0]);
        dragTo(st, game, [n[0], n[1], 0]);
        release(st, game, [n[0], n[1], 0]);
      },
      botStep: () => {
        const b = pBot(st.s);
        if (!b) return null;
        if (b === "draw") st.core.tap("s", -1); else st.core.drag(b.from, b.idx, b.to);
        return b;
      },
    };
  },
  update(me, game, dt) {
    const st = this;
    if (st.running) {
      st.t += dt;
      const shown = Math.floor(st.t);
      if (shown !== st.clock) { st.clock = shown; game.set("clock", st.feed ? clock(Math.max(0, FEED.secs - shown)) : clock(st.t)); }
      if (st.feed && st.t >= FEED.secs && !st.over && !st.auto) timeUp(st, game);
    }
    if (st.cascade) { stepCascade(st, game, dt); return; }
    if (st.auto && !st.over) {
      st.autoT += dt;
      if (st.autoT >= 0.09) {
        st.autoT = 0;
        let best = null;
        st.s.tab.forEach((col, i) => { if (!col.length) return; const c = col[col.length - 1]; if (pFits(st.s, [c], "f" + cSuit(c)) && (!best || cRank(c) < cRank(best.c))) best = { from: "t" + i, idx: col.length - 1, c }; });
        if (best) doMove(st, game, best.from, best.idx, "f" + cSuit(best.c));
        else st.auto = false;
      }
      return;
    }
    if (st.view && !st.over && st.t >= 0) {
      st.botT = (st.botT || 0) + dt;
      st.showT = (st.showT || 0) + dt;
      if (st.showT > st.dealtAt && st.botT > 0.45) {
        st.botT = 0;
        const b = pBot(st.s);
        if (b === "draw") drawStock(st, game);
        else if (b) doMove(st, game, b.from, b.idx, b.to);
        else newShowcaseDeal(st, game);
        if (st.over) st.showT = 0;
      }
    }
  },
  on: {
    pointerDown(me, game, p) { press(this, game, p && p.world); },
    pointerMove(me, game, p) { dragTo(this, game, p && p.world); },
    pointerUp(me, game, p) { if (p && p.cancelled) letGo(this, game); else release(this, game, p && p.world); },
  },
});
`;

// ---------- the project ----------

const C = { felt: '#17714A', feltDark: '#0F5A39', slot: '#0E5034', slotEdge: '#8FD9B2', slotMark: '#8FD9B2', kingMark: '#5DB88A', face: '#FFFDF7', edge: '#B8AE9C', back: '#7A1F3D', backIn: '#A8324F', backGem: '#F6C453', court: '#F4D35E' };
const POST: PostSettings = { enabled: true, bloom: 0.1, bloomThreshold: 0.9, vignette: 0.38, saturation: 1.05, contrast: 1.04, brightness: 1.0, fringing: 0, sharpen: 0.25 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#F6C453', dim: '#D6F0E2', panel: 'rgba(8,46,30,0.9)', gold: '#F6C453' };
const SUIT_GLYPHS = ['♠', '♥', '♦', '♣'];

/** The card template: a face with a thin edge, big corner rank and suit, a centre pip, a court panel and a back. */
function cardTemplate(): SceneObject[] {
  const t = template(quad('Card', [0, 0, 0], CARD.w, CARD.h, C.face, { about: 'Template: a playing card. The Patience script makes 52 copies and paints rank and suit on them.' }));
  t.position = [0, -40, 0];
  const back = quad('Card back', [0, 0, 0.03], CARD.w, CARD.h, C.back, { parent: t.id });
  return [
    t,
    quad('Card edge', [0, -0.015, -0.01], CARD.w + 0.06, CARD.h + 0.06, C.edge, { parent: t.id }),
    quad('Card court', [0, -0.2, 0.004], CARD.w - 0.2, CARD.h * 0.56, C.court, { parent: t.id, visible: false }),
    words('Card rank', 'A', [-0.22, 0.42, 0.01], 0.5, '#FFFFFF', t.id),
    words('Card suit', '♠', [0.27, 0.42, 0.01], 0.44, '#FFFFFF', t.id),
    words('Card pip', '♠', [0, -0.2, 0.012], 0.86, '#FFFFFF', t.id),
    back,
    quad('Card back inner', [0, 0, 0.005], CARD.w - 0.14, CARD.h - 0.14, C.backIn, { parent: back.id }),
    quad('Card back band', [0, 0, 0.007], CARD.w - 0.14, 0.12, '#C44A66', { parent: back.id }),
    words('Card back gem', '✦', [0, 0, 0.01], 0.62, C.backGem, back.id),
  ];
}

/** The baize, the empty-pile outlines and the foundation suit marks. */
function table(withSlots: boolean): SceneObject[] {
  const out: SceneObject[] = [
    quad('Baize', [0, 0, -2], 12, 20, C.felt, { ignoreTaps: true, about: 'The green baize table.' }),
    quad('Baize band top', [0, LAY.topY, -1.9], 12, CARD.h + 0.5, C.feltDark, { ignoreTaps: true }),
  ];
  if (!withSlots) return out;
  const slot = (name: string, x: number, y: number, label: string, about: string) => {
    const s = quad(name, [x, y, -0.5], CARD.w, CARD.h, C.slot, { ignoreTaps: true, about });
    out.push(s, quad(`${name} rim`, [0, 0, -0.01], CARD.w + 0.06, CARD.h + 0.06, C.slotEdge, { parent: s.id, ignoreTaps: true }));
    if (label) out.push(Object.assign(words(`${name} mark`, label, [0, 0, 0.01], 0.7, C.slotMark, s.id), { ignoreTaps: true }));
  };
  const cx = (i: number) => (i - 3) * LAY.dx;
  slot('Stock slot', cx(0), LAY.topY, '', 'The stock: tap it to draw.');
  const again = words('Stock again', '↻', [cx(0), LAY.topY, -0.3], 0.9, '#9BE3BC');
  again.about = 'Shown on an empty stock: tap to turn the waste over.';
  again.visible = false;
  out.push(again);
  slot('Waste slot', cx(1), LAY.topY, '', 'The waste: drawn cards land here.');
  for (let i = 0; i < 4; i++) slot(`Foundation ${i + 1}`, cx(3 + i), LAY.topY, SUIT_GLYPHS[i], `Foundation for ${SUIT_GLYPHS[i]}: build it from the ace up to the king.`);
  for (let i = 0; i < 7; i++) slot(`Column ${i + 1}`, cx(i), LAY.tabY, i === 0 ? 'K' : '', 'A column: build down in alternating colours; only a king goes into an empty column.');
  for (let i = 1; i < 7; i++) {
    const m = out.find((o) => o.name === `Column ${i + 1}`)!;
    out.push(Object.assign(words(`Column ${i + 1} mark`, 'K', [0, 0, 0.01], 0.6, C.kingMark, m.id), { ignoreTaps: true }));
  }
  return out;
}

export function patienceProject(): Project {
  const p = newProject('Patience', '2d');
  p.example = 'patience';
  p.settings.ui = { theme: 'storybook', primary: '#C4314B', accent: '#F6C453', text: '#FFFFFF', panel: 'rgba(8,46,30,0.92)', radius: 16 };
  p.variables = [
    newVariable('drawMode', 1, true), newVariable('deal1', 0, true), newVariable('deal3', 0, true),
    newVariable('wins1', 0, true), newVariable('wins3', 0, true), newVariable('bestScore1', 0, true), newVariable('bestScore3', 0, true),
    newVariable('saveTick', 0),
    newVariable('score', 0), newVariable('moves', 0), newVariable('clock', '0:00'), newVariable('cardsHome', 0), newVariable('dealLabel', ''),
    newVariable('won', false), newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
  ];

  const script = newScript('Patience', 'developer', PATIENCE_SOURCE);
  script.steps = [
    'Deal a winnable shuffle: seven columns (one to seven cards, the top one face up), the rest in the stock.',
    'Tap the stock to draw 1 or 3 cards onto the waste; an empty stock turns the waste back over.',
    'Drag a face-up card (and the cards on it) onto a column one higher in the other colour, or onto its foundation; a king goes into an empty column. A tap sends it to the best place.',
    'Turning a column\'s last face-down card scores; foundations score most. Undo and hints are always there.',
    'With every card face up the game finishes itself; four full foundations win. Stars: win, beat the par time, no undo or hints.',
  ];
  script.settings = [
    { key: 'seed', label: 'Deal this shuffle (0 = the next winnable deal)', value: 0, min: 0, max: 9999999, step: 1 },
    { key: 'draw', label: 'Draw (0 = the menu choice, 1 or 3)', value: 0, min: 0, max: 3, step: 1 },
    { key: 'view', label: 'Menu showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
  ];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Patience HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Score {score}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '⏱ {clock}', anchor: 'top', align: 'center', size: 'normal', color: '#F6C453' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'Moves {moves}', anchor: 'top', align: 'right', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'button', text: '↶ Undo', anchor: 'bottom', align: 'left', color: '#2F7FB8', actions: [act('callScript', { target: 'Table', method: 'undo' })] }),
    el({ type: 'button', text: '💡 Hint', anchor: 'bottom', align: 'right', color: '#C4314B', actions: [act('callScript', { target: 'Table', method: 'hint' })] }),
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.background = COLORS.panel;
  pause.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{dealLabel}', anchor: 'center', color: '#F6C453' }),
    el({ type: 'text', text: '{cardsHome} / 52 cards home', anchor: 'center', size: 'small', color: '#D6F0E2' }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart this deal', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'New deal', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('callScript', { target: 'Table', method: 'newDeal' })] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const results = newScreen('Results', 'overlay');
  results.pausesGame = false;
  results.background = COLORS.panel;
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: '#F6C453', showWhen: { name: 'won', op: 'eq', value: true } }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: '#F6C453' }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: '#D6F0E2' }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Next deal ▶', anchor: 'center', size: 'big', showWhen: { name: 'won', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Try again', anchor: 'center', size: 'big', showWhen: { name: 'won', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'New deal', anchor: 'center', style: 'ghost', showWhen: { name: 'won', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('callScript', { target: 'Table', method: 'newDeal' })] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  const startWith = (draw: number, label: string) => el({ type: 'button', text: label, anchor: 'bottom', size: 'big', actions: [act('setVar', { name: 'drawMode', value: draw }), act('save'), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] });
  menuScreen.elements = [
    el({ type: 'text', text: 'PATIENCE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Klondike on the baize · every deal can be won', anchor: 'top', color: '#F6C453' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#F6C453' }),
    el({ type: 'text', text: 'Build columns down, red on black · kings fill gaps', anchor: 'bottom', size: 'small', color: '#D6F0E2' }),
    el({ type: 'text', text: 'Drag cards, or tap one to send it home · tap the stock to draw', anchor: 'bottom', size: 'small', color: '#D6F0E2' }),
    startWith(1, 'Draw 1 · relaxed'),
    startWith(3, 'Draw 3 · classic'),
    el({ type: 'text', text: 'Wins {wins1} / {wins3} · best {bestScore1} / {bestScore3}', anchor: 'bottom', size: 'small', color: '#F6C453' }),
  ];
  p.screens = [hud, pause, results, menuScreen];

  const saveRule = () => rule('Save', 'progress', [when('varChanged', { name: 'saveTick' })], [act('save')], 'Wins, best scores and the next deal are kept on the device.');

  // ---- play ----
  const play = flatScene('Play', C.felt, ORTHO, POST);
  play.about = 'The table: the Patience script deals 52 copies of the Card template and runs the game.';
  play.hud = [hud.id];
  const ctrl = newObject('group', 'Table', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Patience script. The Undo, Hint and New deal buttons call it.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0, draw: 0, view: 0 })];
  play.objects.push(...table(true), ...cardTemplate(), ctrl);
  play.rules = [saveRule(), rule('Welcome', 'table', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })])];

  // ---- menu: a deal that plays itself ----
  const menu = flatScene('Menu', C.felt, ORTHO, POST);
  menu.about = 'The title: a winnable deal plays itself on the baize behind the menu.';
  menu.hud = [menuScreen.id];
  const show = newObject('group', 'Showcase', [0, 0, 0]);
  show.about = 'Runs the Patience script as a showcase: it plays winnable deals by itself.';
  show.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0, draw: 1, view: 1 })];
  const veil = shape('Veil', 'box', [0, 0, 7.5], [12, 20, 0.02], '#0A3B26', { unlit: true, opacity: 0.42, ignoreTaps: true, about: 'A soft veil over the showcase so the menu reads clearly.' });
  menu.objects.push(...table(true), ...cardTemplate(), show, veil);
  menu.rules = [saveRule(), rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
