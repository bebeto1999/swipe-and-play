/**
 * Colour Cards: a shedding card game in portrait against three bots (Kiki, Bruno and Lola), with its
 * own deck art. 108 cards: in four colours (coral, sun, leaf, ocean) a 0, two each of 1-9, and two
 * each of Skip, Reverse and +2; plus four Wilds and four Wild +4s. Match the top card's colour or
 * symbol, or play a wild and pick the colour. Can't play? Tap the deck to draw one; if it fits you may
 * play it, otherwise the turn passes.
 *
 * "Last card!": when you get down to one card you must tap the LAST CARD button (before playing your
 * second-to-last card, or within two seconds after), or you draw 2. The bots call it too, and the
 * easier ones forget now and then. Whoever empties their hand wins the round and scores the cards left
 * in the other hands (numbers at face value, actions 20, wilds 50); the first to the table's target
 * wins the match. Five tables, from easy bots and a short match to sharp bots and a long one; stars
 * for winning, never being caught, and winning within the table's par number of rounds.
 *
 * The play script (COLOUR_CARDS_SOURCE) holds the deck, the rules, the bots and the animation; only
 * the cards on view are actors (your hand, the top of the discard pile, cards in flight), copies of
 * one "Card" template that the script paints. Tests drive it through st.core.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, disc, template } from '../merge/common';

// ---------- the deck and the tables ----------

export type CardKind = 'n' | 'skip' | 'rev' | 'd2' | 'wild' | 'w4';
export interface CCard { c: number; k: CardKind; n: number }

/** The 108 cards: colour 0-3 (4 = wild), kind and number. */
export function buildDeck(): CCard[] {
  const out: CCard[] = [];
  for (let c = 0; c < 4; c++) {
    out.push({ c, k: 'n', n: 0 });
    for (let n = 1; n <= 9; n++) out.push({ c, k: 'n', n }, { c, k: 'n', n });
    for (const k of ['skip', 'rev', 'd2'] as const) out.push({ c, k, n: -1 }, { c, k, n: -1 });
  }
  for (let i = 0; i < 4; i++) out.push({ c: 4, k: 'wild', n: -1 }, { c: 4, k: 'w4', n: -1 });
  return out;
}
export const DECK = buildDeck();

export const COLOURS = ['#F0544F', '#F7B32B', '#2EB872', '#2D7DD2'];
export const COLOUR_NAMES = ['Coral', 'Sun', 'Leaf', 'Ocean'];
export const BOTS = ['Kiki', 'Bruno', 'Lola'];

export interface CCLevel { name: string; target: number; skill: number[]; forget: number; par: number }
/** Tables: points to win the match, each bot's skill (0 easy, 1 steady, 2 sharp), how often bots forget to call. */
export const CC_LEVELS: CCLevel[] = [
  { name: 'Kitchen Table', target: 200, skill: [0, 0, 0], forget: 0.35, par: 2 },
  { name: 'Corner Café', target: 300, skill: [0, 1, 0], forget: 0.25, par: 3 },
  { name: 'Games Night', target: 400, skill: [1, 1, 1], forget: 0.15, par: 3 },
  { name: 'Card Club', target: 500, skill: [1, 2, 1], forget: 0.08, par: 4 },
  { name: 'Grand Final', target: 600, skill: [2, 2, 2], forget: 0.03, par: 5 },
];

/**
 * A run in a game feed (Swipe & Play): one round on the first table with smaller hands, against a
 * four-minute clock. The score: points for every card you play and, if you go out first, a bonus and
 * the round's points (the cards left in the others' hands).
 */
export const CC_FEED_RUN = { hand: 5, secs: 240, card: 10, out: 100 };

/** Sizes and spots on the table (metres; the camera shows 16.8 m top to bottom, 7.8 m across). */
export const CARD = { w: 1.1, h: 1.6, small: 0.6 };
export const SPOTS = {
  draw: [-0.85, 1.25] as [number, number], discard: [0.85, 1.25] as [number, number],
  handY: -4.55, raise: 0.38, handW: 6.5,
  seats: [[0, -2.95], [-3.0, 3.15], [0, 5.95], [3.0, 3.15]] as Array<[number, number]>,
  fans: [[0, 0], [-3.15, 0.9], [0, 4.55], [3.15, 0.9]] as Array<[number, number]>,
};

// ---------- the script ----------

export const COLOUR_CARDS_SOURCE = `// Colour Cards. Tap a card that matches the top card's colour or symbol to play it; tap the deck to
// draw. Wilds open the colour picker (its buttons call me.pickColour0..3). Tap LAST CARD (me.callLast)
// when you are down to your last card, or draw 2. Pass (me.pass) keeps a drawn card. Next round: me.nextRound.
const DECK = ${JSON.stringify(DECK)};
const LEVELS = ${JSON.stringify(CC_LEVELS)};
const COLOURS = ${JSON.stringify(COLOURS)}, NAMES = ${JSON.stringify(COLOUR_NAMES)}, BOTS = ${JSON.stringify(BOTS)};
const CARD = ${JSON.stringify(CARD)}, SP = ${JSON.stringify(SPOTS)};
const WILD = "#23233A";
const FEED = ${JSON.stringify(CC_FEED_RUN)};
${PROGRESS_JS}
${RNG_JS}
function mark(d) { return d.k === "n" ? String(d.n) : d.k === "skip" ? "⊘" : d.k === "rev" ? "⇄" : d.k === "d2" ? "+2" : d.k === "w4" ? "+4" : "★"; }
function points(d) { return d.k === "n" ? d.n : d.c === 4 ? 50 : 20; }
function fits(st, id) {
  const d = DECK[id], top = DECK[st.discard[st.discard.length - 1]];
  if (d.c === 4) return true;
  if (d.c === st.colour) return true;
  if (top.c === 4) return false;
  return d.k === "n" ? top.k === "n" && top.n === d.n : top.k === d.k;
}
function nextSeat(st, seat, steps) { return ((seat + st.dir * (steps || 1)) % 4 + 4) % 4; }
function who(seat) { return seat === 0 ? "You" : BOTS[seat - 1]; }
function kid(game, root, part) {
  if (!root) return null;
  const n = root.name.slice(root.name.lastIndexOf(" ") + 1);
  return game.find(root.tpl + " " + part + " " + n);
}

// ---- card actors (only the cards on view) ----
function cardActor(st, game, id, at, faceUp) {
  const a = game.spawn("Card", at);
  if (!a) return null;
  a.tpl = "Card";
  const d = DECK[id], col = d.c === 4 ? WILD : COLOURS[d.c];
  const parts = {};
  for (const p of ["face", "mark", "corner", "corner2", "back", "q0", "q1", "q2", "q3"]) parts[p] = kid(game, a, p);
  if (parts.face) parts.face.setColor(col);
  if (parts.mark) { parts.mark.setText(mark(d)); parts.mark.setColor(d.c === 4 ? (d.k === "w4" ? "#FFFFFF" : "#FFE27A") : col); }
  if (parts.corner) parts.corner.setText(mark(d));
  if (parts.corner2) parts.corner2.setText(mark(d));
  for (let q = 0; q < 4; q++) { const s = parts["q" + q]; if (s) { if (d.c === 4) s.show(); else s.hide(); } }
  if (parts.back) { if (faceUp) parts.back.hide(); else parts.back.show(); }
  return { a, id, back: parts.back };
}
function reveal(game, ca) {
  if (!ca || !ca.back) return;
  ca.back.hide();
  if (ca.a) { ca.a.setScale(0.05, 1, 1); game.tween(ca.a, { scale: [1, 1, 1] }, 0.14, { ease: "out" }); }
}
function handX(n, i) {
  if (n <= 1) return 0;
  const gap = Math.min(0.95, SP.handW / (n - 1));
  return (i - (n - 1) / 2) * gap;
}
/** Lays out your hand: playable cards stand up when it is your turn. */
function layHand(st, game) {
  const hand = st.hands[0], n = hand.length;
  const live = st.phase === "you" || st.phase === "drawn";
  hand.forEach((id, i) => {
    let ca = st.handActors[id];
    if (!ca) { ca = st.handActors[id] = cardActor(st, game, id, [SP.draw[0], SP.draw[1], 5], true); }
    const ok = live && (st.phase === "drawn" ? id === st.drawnId : fits(st, id));
    const pos = [handX(n, i), SP.handY + (ok ? SP.raise : 0), 2 + i * 0.05];
    ca.pos = pos; ca.ok = ok;
    if (ca.a) { game.tween(ca.a, { position: pos }, 0.18, { ease: "out" }); ca.a.setColor(live && !ok ? "#B9B9C6" : "#FFFFFF"); }
  });
}
function addToDiscard(st, game, id, from) {
  st.discard.push(id);
  const ca = from || cardActor(st, game, id, [SP.discard[0], SP.discard[1], 5], true);
  const k = st.pileActors.length;
  const rot = (st.rnd() - 0.5) * 26;
  const pos = [SP.discard[0] + (st.rnd() - 0.5) * 0.12, SP.discard[1] + (st.rnd() - 0.5) * 0.12, 0.6 + (st.discard.length % 40) * 0.04];
  if (ca && ca.a) { ca.a.setColor("#FFFFFF"); game.tween(ca.a, { position: pos, rotation: [0, 0, rot] }, 0.26, { ease: "out" }); reveal(game, ca); }
  st.pileActors.push(ca);
  while (st.pileActors.length > 4) { const old = st.pileActors.shift(); if (old && old.a) old.a.destroy(); }
  void k;
}
function showBacks(st, game, seat) {
  const n = st.hands[seat].length, backs = st.backs[seat], [fx, fy] = SP.fans[seat];
  const shown = Math.min(n, backs.length);
  backs.forEach((b, i) => {
    if (!b) return;
    if (i >= shown) { b.hide(); return; }
    b.show();
    const off = (i - (shown - 1) / 2) * (seat === 2 ? 0.34 : 0.3);
    if (seat === 2) b.setPosition(fx + off, fy, 0.5 + i * 0.03); else b.setPosition(fx, fy - off, 0.5 + i * 0.03);
  });
  const label = game.find("Seat " + seat + " count");
  if (label) label.setText(n + (n === 1 ? " card" : " cards"));
}
function refresh(st, game) {
  for (let s = 1; s < 4; s++) showBacks(st, game, s);
  layHand(st, game);
  for (let s = 0; s < 4; s++) {
    const sc = game.find("Seat " + s + " score");
    if (sc) sc.setText(st.scores[s] + " pts");
    const glow = game.find("Seat " + s + " glow");
    if (glow) { if (st.turn === s && !st.roundOver) glow.show(); else glow.hide(); }
  }
  const ring = game.find("Colour ring");
  if (ring) ring.setColor(COLOURS[st.colour]);
  const dirText = game.find("Direction");
  if (dirText) dirText.setText(st.dir > 0 ? "↻" : "↺");
  game.set("colourName", NAMES[st.colour]);
  game.set("handCount", st.hands[0].length);
  game.set("canPass", st.phase === "drawn");
  game.set("lastBtn", !st.roundOver && st.hands[0].length <= 2 && !st.called && (st.phase === "you" || st.phase === "drawn" || st.phase === "window"));
  game.set("turnText", st.roundOver ? "" : st.turn === 0 ? (st.phase === "window" ? "Call it!" : "Your turn") : BOTS[st.turn - 1] + "'s turn");
  for (let s = 0; s < 4; s++) game.set("score" + s, st.scores[s]);
}

// ---- dealing and drawing ----
function refill(st, game) {
  if (st.deck.length) return;
  const top = st.discard.pop();
  st.deck = st.discard;
  st.discard = [top];
  for (let i = st.deck.length - 1; i > 0; i--) { const j = Math.floor(st.rnd() * (i + 1)); const t = st.deck[i]; st.deck[i] = st.deck[j]; st.deck[j] = t; }
  if (st.deck.length) { game.popText("Reshuffle", [SP.draw[0], SP.draw[1] + 1.1, 6], { color: "#FFFFFF", size: 0.4 }); game.sound("whoosh", 0.4); }
}
function drawCards(st, game, seat, n) {
  const got = [];
  for (let i = 0; i < n; i++) {
    refill(st, game);
    if (!st.deck.length) break;
    const id = st.deck.pop();
    st.hands[seat].push(id);
    got.push(id);
    // A back flies from the deck to the hand.
    const [tx, ty] = seat === 0 ? [0, SP.handY] : SP.fans[seat];
    if (seat !== 0) {
      const fly = game.spawn("Card", [SP.draw[0], SP.draw[1], 5 + i * 0.05]);
      if (fly) { game.tween(fly, { position: [tx, ty, 5] }, 0.25, { ease: "in", then: () => fly.destroy() }); }
    }
  }
  if (seat === 0) { st.hands[0].sort((a, b) => DECK[a].c - DECK[b].c || DECK[a].n - DECK[b].n || a - b); if (st.hands[0].length > 2) st.called = false; }
  game.sound("click", 0.35);
  return got;
}

function startRound(st, game) {
  st.round++;
  st.epoch++;
  st.roundOver = false;
  for (const id in st.handActors) { const ca = st.handActors[id]; if (ca && ca.a) ca.a.destroy(); }
  for (const ca of st.pileActors) if (ca && ca.a) ca.a.destroy();
  st.handActors = {}; st.pileActors = [];
  st.deck = DECK.map((_, i) => i);
  for (let i = st.deck.length - 1; i > 0; i--) { const j = Math.floor(st.rnd() * (i + 1)); const t = st.deck[i]; st.deck[i] = st.deck[j]; st.deck[j] = t; }
  st.hands = [[], [], [], []];
  st.discard = [];
  st.dir = 1; st.called = false; st.phase = "deal"; st.drawnId = -1;
  for (let k = 0; k < (st.feedRun ? FEED.hand : 7); k++) for (let s = 0; s < 4; s++) st.hands[s].push(st.deck.pop());
  st.hands[0].sort((a, b) => DECK[a].c - DECK[b].c || DECK[a].n - DECK[b].n || a - b);
  // The first discard is a number card.
  let first = st.deck.findIndex((id) => DECK[id].k === "n");
  const id = st.deck.splice(first, 1)[0];
  st.colour = DECK[id].c;
  addToDiscard(st, game, id, null);
  // The dealer is the one after the last round's starter.
  st.turn = (st.round - 1) % 4;
  game.set("round", st.round);
  if (!st.view) game.popText("Round " + st.round, [0, 0, 6], { color: "#FFFFFF", size: 0.7, life: 1.2 });
  game.sound("whoosh", 0.5);
  refresh(st, game);
  const ep = st.epoch;
  // A game feed's preview card is lively from the first second: the bots start sooner.
  game.wait(st.view && game.feed.mode === "preview" ? 0.3 : 0.9, () => { if (st.epoch === ep) beginTurn(st, game); });
}

// ---- turns ----
function beginTurn(st, game) {
  if (st.roundOver || st.over) return;
  const seat = st.turn;
  st.drawnId = -1;
  if (seat === 0 && !st.view) {
    st.phase = "you";
    st.idle = 0;
    refresh(st, game);
    if (!st.hands[0].some((id) => fits(st, id))) game.popText("No match · tap the deck", [SP.draw[0], SP.draw[1] - 1.25, 6], { color: "#FFFFFF", size: 0.38 });
    return;
  }
  st.phase = "bot";
  refresh(st, game);
  const ep = st.epoch;
  game.wait(st.view ? 0.7 : 0.85 + st.rnd() * 0.35, () => { if (st.epoch === ep) botAct(st, game, seat); });
}
function skillOf(st, seat) { return seat === 0 ? 2 : st.L.skill[seat - 1]; }
/** A bot's choice: a card id to play (and the colour for a wild), or null to draw. */
function choose(st, seat) {
  const hand = st.hands[seat], skill = skillOf(st, seat);
  const ok = hand.filter((id) => fits(st, id));
  if (!ok.length) return null;
  // A beginner sometimes misses a card it could play and draws instead.
  if (skill === 0 && st.rnd() < 0.18) return null;
  const counts = [0, 0, 0, 0];
  for (const id of hand) if (DECK[id].c < 4) counts[DECK[id].c]++;
  const next = nextSeat(st, seat, 1), nextLeft = st.hands[next].length;
  const minOther = Math.min(...[0, 1, 2, 3].filter((s) => s !== seat).map((s) => st.hands[s].length));
  let best = null, bestScore = -1e9;
  for (const id of ok) {
    const d = DECK[id];
    let v;
    if (skill === 0) v = st.rnd() * 10 - (d.c === 4 ? 4 : 0);
    else {
      v = 10;
      if (d.c === 4) v -= hand.length > 2 ? 12 : 0;                          // keep wilds for later
      if (d.c < 4) v += counts[d.c] * 1.5;                                    // stay in the colour you hold most
      if (d.k === "n") v += d.n * (minOther <= 2 ? 0.6 : 0.15);               // dump points when someone is close
      if (d.k === "skip" || d.k === "d2" || d.k === "w4") v += nextLeft <= 3 ? 8 * skill : 1;
      if (d.k === "d2" || d.k === "w4") v += skill === 2 && nextLeft <= 2 ? 10 : 0;
      if (d.k === "rev") v += nextLeft <= 2 ? 6 : 0;
      v += st.rnd() * (skill === 1 ? 3 : 1);
    }
    if (v > bestScore) { bestScore = v; best = id; }
  }
  let colour = DECK[best].c;
  if (colour === 4) {
    if (skill === 0) colour = Math.floor(st.rnd() * 4);
    else { colour = 0; for (let c = 1; c < 4; c++) if (counts[c] > counts[colour]) colour = c; if (!counts[colour]) colour = Math.floor(st.rnd() * 4); }
  }
  return { id: best, colour };
}
function botAct(st, game, seat) {
  if (st.roundOver || st.over || st.turn !== seat) return;
  const pick = choose(st, seat);
  if (pick) { playCard(st, game, seat, pick.id, pick.colour); return; }
  const got = drawCards(st, game, seat, 1);
  refresh(st, game);
  const id = got[0];
  if (id !== undefined && fits(st, id)) {
    const ep = st.epoch;
    game.wait(0.5, () => { if (st.epoch === ep) { const c = choose(st, seat); playCard(st, game, seat, id, DECK[id].c === 4 ? (c ? c.colour : 0) : DECK[id].c); } });
  } else endTurn(st, game, seat, 1, 0.45);
}
function playCard(st, game, seat, id, colour) {
  const hand = st.hands[seat], i = hand.indexOf(id);
  if (i < 0 || !fits(st, id)) return false;
  hand.splice(i, 1);
  if (seat === 0 && st.feedRun) { st.feedPts += FEED.card; game.set("score", st.feedPts); }
  const d = DECK[id];
  let ca = null;
  if (seat === 0) { ca = st.handActors[id]; delete st.handActors[id]; }
  else { const [fx, fy] = SP.fans[seat]; ca = cardActor(st, game, id, [fx, fy, 5], false); }
  addToDiscard(st, game, id, ca);
  game.sound(d.c === 4 ? "combo" : d.k === "n" ? "place" : "whoosh", 0.55);
  if (!st.view) game.vibrate(8);
  if (d.c === 4 && seat === 0 && (colour === undefined || colour === null)) {
    st.phase = "pick";
    st.pendingId = id;
    refresh(st, game);
    game.showScreen("Colour");
    return true;
  }
  resolve(st, game, seat, id, d.c === 4 ? colour : d.c);
  return true;
}
function resolve(st, game, seat, id, colour) {
  const d = DECK[id], at = [SP.discard[0], SP.discard[1], 6];
  st.colour = colour;
  let skip = 0;
  const victim = nextSeat(st, seat, 1);
  if (d.k === "skip") { skip = 1; if (!st.view) game.popText(who(victim) + " skipped!", [SP.discard[0], SP.discard[1] + 1.2, 6], { color: "#FFFFFF", size: 0.45 }); }
  if (d.k === "rev") { st.dir = -st.dir; if (!st.view) game.popText("Reverse!", [SP.discard[0], SP.discard[1] + 1.2, 6], { color: "#FFFFFF", size: 0.45 }); }
  if (d.k === "d2" || d.k === "w4") {
    const n = d.k === "d2" ? 2 : 4;
    drawCards(st, game, victim, n);
    skip = 1;
    if (!st.view) { game.popText(who(victim) + " +" + n, [SP.discard[0], SP.discard[1] + 1.2, 6], { color: "#FFE27A", size: 0.55 }); game.shake(0.08, 0.25); }
    if (victim === 0) st.timesHit++;
  }
  if (d.c === 4) { game.burst(at, { color: COLOURS[colour], color2: "#FFFFFF", count: 30, speed: 3.5, shape: "star" }); if (!st.view) game.popText(NAMES[colour] + "!", [SP.discard[0], SP.discard[1] - 1.3, 6], { color: COLOURS[colour], size: 0.55 }); }
  else game.burst(at, { color: COLOURS[d.c], color2: "#FFFFFF", count: 10, speed: 1.8 });
  const left = st.hands[seat].length;
  if (left === 0) { refresh(st, game); endRound(st, game, seat); return; }
  if (left === 1) {
    if (seat === 0) {
      if (!st.called && !st.view) {
        st.phase = "window"; st.windowEnd = st.t + 2.2; st.windowSkip = skip;
        refresh(st, game);
        game.sound("select", 0.5);
        return;
      }
      sayLast(st, game, 0);
    } else if (st.rnd() >= st.L.forget || st.view) sayLast(st, game, seat);
    else {
      const ep = st.epoch, s = seat;
      game.wait(1.2, () => {
        if (st.epoch !== ep || st.hands[s].length !== 1 || st.roundOver) return;
        drawCards(st, game, s, 2);
        if (!st.view) { game.popText(BOTS[s - 1] + " forgot! +2", [SP.fans[s][0], SP.fans[s][1] + 1.0, 6], { color: "#FFE27A", size: 0.45 }); game.sound("coin", 0.5); }
        refresh(st, game);
      });
    }
  }
  endTurn(st, game, seat, 1 + skip, 0.35);
}
function sayLast(st, game, seat) {
  const [x, y] = seat === 0 ? [0, SP.handY + 1.6] : SP.seats[seat];
  if (!st.view) { game.popText("Last card!", [x, y - 0.6, 6], { color: "#FFE27A", size: 0.55 }); game.sound("point", 0.6); }
}
function endTurn(st, game, seat, steps, delay) {
  if (st.roundOver || st.over) return;
  st.phase = "wait";
  st.turn = nextSeat(st, seat, steps);
  refresh(st, game);
  const ep = st.epoch;
  game.wait(delay, () => { if (st.epoch === ep) beginTurn(st, game); });
}
function closeWindow(st, game, caught) {
  if (st.phase !== "window") return;
  if (caught) {
    st.caught++;
    drawCards(st, game, 0, 2);
    game.popText("Caught! +2", [0, SP.handY + 1.6, 6], { color: "#FF6B6B", size: 0.6 });
    game.sound("fail", 0.6);
    game.shake(0.12, 0.3);
    game.vibrate(40);
  } else { st.called = true; sayLast(st, game, 0); }
  endTurn(st, game, 0, 1 + st.windowSkip, 0.35);
}

// ---- rounds and the match ----
function endRound(st, game, winner) {
  st.roundOver = true; st.phase = "over"; st.roundWinner = winner;
  let pts = 0;
  for (let s = 0; s < 4; s++) if (s !== winner) for (const id of st.hands[s]) pts += points(DECK[id]);
  st.scores[winner] += pts;
  if (winner === 0) st.roundsWon++;
  refresh(st, game);
  const at = winner === 0 ? [0, SP.handY + 1.5, 6] : [SP.seats[winner][0], SP.seats[winner][1] - 0.8, 6];
  game.burst(at, { color: "#FFE27A", color2: "#FFFFFF", count: 60, speed: 5, shape: "star" });
  if (st.view) { const ep = st.epoch; game.wait(2.5, () => { if (st.epoch === ep) { if (st.scores.some((x) => x >= 500)) st.scores = [0, 0, 0, 0]; startRound(st, game); } }); return; }
  game.popText((winner === 0 ? "You win the round" : BOTS[winner - 1] + " wins the round") + " +" + pts, [0, 0, 6], { color: "#FFFFFF", size: 0.55, life: 1.6 });
  game.sound(winner === 0 ? "clear" : "over", 0.7);
  // A game feed's run is this one round: going out adds the round's points to the cards you played.
  if (st.feedRun) {
    if (winner === 0) { st.feedPts += FEED.out + pts; game.set("score", st.feedPts); }
    game.wait(1.4, () => finish(st, game));
    return;
  }
  const best = Math.max(...st.scores);
  if (best >= st.L.target) { game.wait(1.4, () => finish(st, game)); return; }
  const lines = [0, 1, 2, 3].map((s) => who(s) + " " + st.scores[s]).join("   ");
  game.set("roundTitle", winner === 0 ? "Round " + st.round + " is yours!" : BOTS[winner - 1] + " takes round " + st.round);
  game.set("roundLine1", "+" + pts + " points from the cards left");
  game.set("roundLine2", lines + "   ·   first to " + st.L.target);
  game.wait(1.3, () => game.showScreen("Round"));
}
function nextRound(st, game) {
  if (!st.roundOver || st.over) return;
  game.hideScreen("Round");
  startRound(st, game);
}
function finish(st, game) {
  if (st.over) return;
  st.over = true;
  const L = st.L, levelNo = st.levelNo;
  let top = 0;
  for (let s = 1; s < 4; s++) if (st.scores[s] > st.scores[top]) top = s;
  if (st.feedRun) top = st.roundWinner;
  const won = top === 0;
  const clean = st.caught === 0, quick = st.round <= L.par;
  const stars = won ? 1 + (clean ? 1 : 0) + (quick ? 1 : 0) : 0;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  const table = [0, 1, 2, 3].map((s) => who(s) + " " + st.scores[s]).join("   ");
  if (won) {
    const best = recordLevel(game, levelNo, stars, st.round, st.round + (st.round === 1 ? " round" : " rounds"), true);
    game.set("resultTitle", stars === 3 ? "Champion!" : "You win the match!");
    game.set("resultLine1", st.scores[0] + " points in " + st.round + (st.round === 1 ? " round" : " rounds") + (best ? "  · best!" : ""));
    game.set("resultLine2", (clean ? "Never caught ✓" : "Caught " + st.caught + "× ✗") + "   ·   " + (quick ? "Within " + L.par + " rounds ✓" : "Par " + L.par + " rounds ✗") + "   ·   " + table);
    game.set("canNext", levelNo < LEVELS.length);
    game.burst([0, 0, 6], { color: "#FFE27A", color2: COLOURS[st.colour], count: 100, speed: 6, shape: "star" });
    game.flash("#FFFFFF", 0.25);
    game.sound("cheer", 0.8);
  } else {
    game.set("resultTitle", BOTS[top - 1] + " wins the match");
    game.set("resultLine1", "You scored " + st.scores[0] + " of " + L.target);
    game.set("resultLine2", "Keep wilds for the end and tap LAST CARD in time   ·   " + table);
    game.set("canNext", false);
    game.sound("over", 0.8);
  }
  game.wait(0.8, () => game.showScreen("Results"));
}
/** A feed run's clock ran out before anyone went out: the run ends with the points so far. */
function timeUp(st, game) {
  if (st.over || st.roundOver) return;
  st.over = true; st.roundOver = true; st.phase = "over"; st.epoch++;
  game.hideScreen("Colour");
  game.set("clock", "0:00");
  refresh(st, game);
  game.set("won", false);
  game.set("canNext", false);
  game.set("resultStars", starLine(0));
  game.set("resultTitle", "Time's up");
  game.set("resultLine1", st.feedPts + " points · " + st.hands[0].length + (st.hands[0].length === 1 ? " card" : " cards") + " left in your hand");
  game.set("resultLine2", "Play your high cards early and keep a wild for the end");
  game.popText("Time's up!", [0, 0, 6], { color: "#FFFFFF", size: 0.7 });
  game.sound("over", 0.7);
  game.wait(0.8, () => game.showScreen("Results"));
}

// ---- your input ----
function tapAt(st, game, w) {
  if (!w || st.view || st.over) return;
  if (st.roundOver) return;
  if (st.phase !== "you" && st.phase !== "drawn") return;
  const hand = st.hands[0];
  for (let i = hand.length - 1; i >= 0; i--) {
    const ca = st.handActors[hand[i]];
    if (!ca || !ca.pos) continue;
    if (Math.abs(w[0] - ca.pos[0]) <= CARD.w / 2 && Math.abs(w[1] - ca.pos[1]) <= CARD.h / 2) { tapCard(st, game, hand[i]); return; }
  }
  if (Math.abs(w[0] - SP.draw[0]) <= CARD.w / 2 + 0.1 && Math.abs(w[1] - SP.draw[1]) <= CARD.h / 2 + 0.1) youDraw(st, game);
}
function tapCard(st, game, id) {
  if (st.phase === "drawn" && id !== st.drawnId) { game.popText("Play the card you drew, or Pass", [0, SP.handY + 1.6, 6], { color: "#FFFFFF", size: 0.38 }); game.sound("fail", 0.3); return; }
  if (!fits(st, id)) {
    const ca = st.handActors[id];
    if (ca && ca.a) ca.a.flash("#FF6B6B", 0.12);
    game.sound("fail", 0.3);
    return;
  }
  playCard(st, game, 0, id, null);
}
function youDraw(st, game) {
  if (st.phase !== "you") return;
  const got = drawCards(st, game, 0, 1);
  const id = got[0];
  if (id !== undefined && fits(st, id)) { st.phase = "drawn"; st.drawnId = id; refresh(st, game); game.popText("It fits! Play it or Pass", [0, SP.handY + 1.6, 6], { color: "#FFE27A", size: 0.4 }); return; }
  refresh(st, game);
  endTurn(st, game, 0, 1, 0.6);
}
function pass(st, game) { if (st.phase === "drawn") endTurn(st, game, 0, 1, 0.3); }
function callLast(st, game) {
  if (st.roundOver || st.view) return;
  if (st.phase === "window") { closeWindow(st, game, false); return; }
  if (st.hands[0].length <= 2 && !st.called) { st.called = true; sayLast(st, game, 0); refresh(st, game); }
}
function pickColour(st, game, c) {
  if (st.phase !== "pick") return;
  game.hideScreen("Colour");
  resolve(st, game, 0, st.pendingId, c);
}

behaviour("Card table", {
  settings: { level: 0, seed: 0, view: 0 },
  start(me, game) {
    const st = this;
    st.view = Number(st.view) === 1;
    const levelNo = st.view ? 3 : Math.max(1, Math.min(LEVELS.length, Math.floor(Number(st.level || game.get("level") || 1))));
    st.L = LEVELS[levelNo - 1]; st.levelNo = levelNo;
    st.rnd = makeRng(st.seed);
    st.t = 0; st.round = 0; st.epoch = 0; st.over = false; st.roundOver = false;
    // A game feed's run is one round (smaller hands) on a clock; the menu's bots are the preview card.
    st.feedRun = !st.view && game.feed.mode === "play";
    st.feedPts = 0; st.clockShown = -1;
    if (st.feedRun) { game.set("score", 0); game.set("clock", Math.floor(FEED.secs / 60) + ":" + String(FEED.secs % 60).padStart(2, "0")); }
    st.scores = [0, 0, 0, 0]; st.caught = 0; st.roundsWon = 0; st.timesHit = 0;
    st.handActors = {}; st.pileActors = [];
    st.hands = [[], [], [], []]; st.deck = []; st.discard = []; st.colour = 0; st.dir = 1; st.turn = 0; st.phase = "deal";
    // Backs that stand for the bots' hands (eight on view each).
    st.backs = [[]];
    for (let s = 1; s < 4; s++) {
      const list = [];
      for (let i = 0; i < 8; i++) { const b = game.spawn("Mini back", [SP.fans[s][0], SP.fans[s][1], 0.5]); if (b) { if (s !== 2) b.setRotation(0, 0, 90); b.hide(); } list.push(b); }
      st.backs.push(list);
    }
    if (!st.view) {
      game.set("level", levelNo); game.set("levelName", st.L.name); game.set("target", st.L.target);
      game.set("won", false); game.set("canNext", false);
    }
    me.callLast = () => callLast(st, game);
    me.pass = () => pass(st, game);
    me.nextRound = () => nextRound(st, game);
    for (let c = 0; c < 4; c++) me["pickColour" + c] = () => pickColour(st, game, c);
    st.core = {
      fits: (id) => fits(st, id),
      tapCard: (id) => { const ca = st.handActors[id]; if (ca && ca.pos) tapAt(st, game, [ca.pos[0], ca.pos[1], 0]); else tapCard(st, game, id); },
      tapDeck: () => tapAt(st, game, [SP.draw[0], SP.draw[1], 0]),
      choose: (seat) => choose(st, seat),
      deck: DECK,
    };
    startRound(st, game);
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    if (st.phase === "window" && st.t >= st.windowEnd) closeWindow(st, game, true);
    if (st.feedRun && !st.over && !st.roundOver) {
      const left = Math.max(0, Math.ceil(FEED.secs - st.t));
      if (left !== st.clockShown) { st.clockShown = left; game.set("clock", Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0")); }
      if (st.t >= FEED.secs) timeUp(st, game);
    }
  },
  on: {
    pointerDown(me, game, p) { if (p && p.world) tapAt(this, game, p.world); },
  },
});
`;

// ---------- the project ----------

const C = { felt: '#3B2A6B', feltIn: '#4A3584', rim: '#2A1D4F', white: '#FFFFFF', edge: '#C9C6DA', back: '#23233A', backRing: '#F0544F' };
const POST: PostSettings = { enabled: true, bloom: 0.16, bloomThreshold: 0.85, vignette: 0.35, saturation: 1.12, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.2 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE27A', dim: '#DCD6F2', panel: 'rgba(30,20,60,0.9)', gold: '#FFE27A' };

/** The card template: white border, coloured face, a white disc with the big symbol, corner marks, wild quarters and a back. */
function cardTemplate(): SceneObject[] {
  const t = template(quad('Card', [0, 0, 0], CARD.w, CARD.h, C.white, { about: 'Template: a Colour Cards card. The Card table script copies it and paints colour and symbol.' }));
  t.position = [0, -40, 0];
  const back = quad('Card back', [0, 0, 0.05], CARD.w, CARD.h, C.back, { parent: t.id });
  const qd = 0.2;
  return [
    t,
    quad('Card edge', [0, -0.02, -0.01], CARD.w + 0.06, CARD.h + 0.06, C.edge, { parent: t.id }),
    quad('Card face', [0, 0, 0.005], CARD.w - 0.14, CARD.h - 0.14, '#888888', { parent: t.id }),
    disc('Card disc', [0, 0, 0.01], 0.86, C.white, { parent: t.id }),
    ...COLOURS.map((col, q) => quad(`Card q${q}`, [(q % 2 ? 1 : -1) * qd / 2 * 1.05, (q < 2 ? 1 : -1) * qd / 2 * 1.05, 0.02], qd, qd, col, { parent: t.id, visible: false })),
    words('Card mark', '7', [0, -0.02, 0.03], 0.62, '#FFFFFF', t.id),
    words('Card corner', '7', [-0.32, 0.58, 0.02], 0.3, '#FFFFFF', t.id),
    words('Card corner2', '7', [0.32, -0.58, 0.02], 0.3, '#FFFFFF', t.id),
    back,
    disc('Card back ring', [0, 0, 0.01], 0.82, C.backRing, { parent: back.id }),
    disc('Card back hole', [0, 0, 0.015], 0.6, C.back, { parent: back.id }),
    words('Card back logo', 'CC', [0, 0, 0.02], 0.36, '#FFE27A', back.id),
  ];
}
/** A small back for the bots' hands. */
function miniBack(): SceneObject[] {
  const s = CARD.small;
  const t = template(quad('Mini back', [0, 0, 0], CARD.w * s, CARD.h * s, C.white, { about: 'Template: a small card back; the bots\' hands are rows of these.' }));
  t.position = [0, -40, 0];
  return [t,
    quad('Mini back face', [0, 0, 0.005], CARD.w * s - 0.08, CARD.h * s - 0.08, C.back, { parent: t.id }),
    disc('Mini back ring', [0, 0, 0.01], 0.46, C.backRing, { parent: t.id }),
    disc('Mini back hole', [0, 0, 0.012], 0.32, C.back, { parent: t.id }),
  ];
}

/** The felt table, the deck, the colour ring under the discard pile and the seats. */
function tableObjects(): SceneObject[] {
  const out: SceneObject[] = [
    quad('Felt', [0, 0, -2], 12, 20, C.felt, { ignoreTaps: true, about: 'The purple card table.' }),
    disc('Felt circle', [0, 1.25, -1.9], 6.6, C.feltIn, { ignoreTaps: true }),
  ];
  const ring = disc('Colour ring', [SPOTS.discard[0], SPOTS.discard[1], 0.2], 2.15, COLOURS[0], { about: 'Glows in the colour to play: the script tints it.', ignoreTaps: true });
  out.push(ring, disc('Colour ring hole', [0, 0, 0.01], 1.9, C.felt, { parent: ring.id, ignoreTaps: true }));
  // The deck: a few backs stacked.
  for (let i = 0; i < 4; i++) {
    const b = quad(`Deck ${i + 1}`, [SPOTS.draw[0] + i * 0.03, SPOTS.draw[1] + i * 0.03, 0.2 + i * 0.06], CARD.w, CARD.h, C.white, { about: i === 3 ? 'The deck: tap it to draw a card.' : undefined });
    out.push(b, quad(`Deck ${i + 1} face`, [0, 0, 0.005], CARD.w - 0.1, CARD.h - 0.1, C.back, { parent: b.id }));
    if (i === 3) out.push(disc('Deck ring', [0, 0, 0.01], 0.82, C.backRing, { parent: b.id }), disc('Deck hole', [0, 0, 0.015], 0.6, C.back, { parent: b.id }), words('Deck logo', 'CC', [0, 0, 0.02], 0.36, '#FFE27A', b.id));
  }
  out.push(words('Deck label', 'DRAW', [SPOTS.draw[0], SPOTS.draw[1] - 1.05, 0.3], 0.3, '#DCD6F2'));
  const dir = words('Direction', '↻', [0, -0.35, 0.3], 0.8, '#FFE27A');
  dir.about = 'Which way play goes round the table (the script flips it on a Reverse).';
  out.push(dir);
  const names = ['You', ...BOTS];
  const avatarCols = ['#FFE27A', '#FF8FAB', '#7FD1AE', '#8FB8FF'];
  SPOTS.seats.forEach(([x, y], s) => {
    if (s === 0) {
      out.push(words('Seat 0 name', 'You', [-2.7, y, 0.3], 0.42, '#FFFFFF'), words('Seat 0 score', '0 pts', [2.7, y, 0.3], 0.38, '#FFE27A'));
      const g = quad('Seat 0 glow', [0, SPOTS.handY, -0.5], 7.6, 2.4, '#5B47A0', { ignoreTaps: true, about: 'Lights up on your turn.' });
      out.push(g);
      return;
    }
    const glow = disc(`Seat ${s} glow`, [x, y, 0.1], 1.25, '#FFE27A', { ignoreTaps: true, about: `Lights up on ${names[s]}'s turn.` });
    const av = disc(`Seat ${s} avatar`, [x, y, 0.2], 1.0, avatarCols[s], { ignoreTaps: true, about: `${names[s]}, a bot.` });
    out.push(glow, av,
      words(`Seat ${s} initial`, names[s][0], [0, 0, 0.05], 0.6, '#2A1D4F', av.id),
      words(`Seat ${s} name`, names[s], [x, y - 0.75, 0.3], 0.34, '#FFFFFF'),
      words(`Seat ${s} count`, '7 cards', [x, y - 1.1, 0.3], 0.28, '#DCD6F2'),
      words(`Seat ${s} score`, '0 pts', [x, y + 0.75, 0.3], 0.3, '#FFE27A'));
  });
  return out;
}

export function colourCardsProject(): Project {
  const p = newProject('Colour Cards', '2d');
  p.example = 'colourcards';
  p.settings.ui = { theme: 'candy', primary: '#F0544F', accent: '#FFE27A', text: '#FFFFFF', panel: 'rgba(30,20,60,0.92)', radius: 18 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('target', 0), newVariable('round', 0), newVariable('turnText', ''), newVariable('colourName', ''),
    newVariable('handCount', 0), newVariable('canPass', false), newVariable('lastBtn', false),
    newVariable('score0', 0), newVariable('score1', 0), newVariable('score2', 0), newVariable('score3', 0),
    newVariable('roundTitle', ''), newVariable('roundLine1', ''), newVariable('roundLine2', ''),
    newVariable('score', 0), newVariable('clock', ''),
  ];

  const script = newScript('Card table', 'developer', COLOUR_CARDS_SOURCE);
  script.steps = [
    'Shuffle the 108 cards, deal seven to you and each bot, turn up a number card.',
    'On your turn tap a card matching the top card\'s colour or symbol (it stands up), or a wild; else tap the deck to draw one.',
    'Skip misses the next player, Reverse turns the order round, +2 and Wild +4 make the next player draw and miss a turn; a wild picks the colour.',
    'Down to one card? Tap LAST CARD in time or draw 2. The bots call it too, and sometimes forget.',
    'An empty hand wins the round and the points left in the others\' hands; first to the table\'s target wins. Stars: win, never caught, within par rounds.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this table (0 = the chosen one)', value: 0, min: 0, max: CC_LEVELS.length, step: 1 },
    { key: 'seed', label: 'Shuffle seed (0 = new every game)', value: 0, min: 0, max: 99999, step: 1 },
    { key: 'view', label: 'Menu showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each table\'s tile from the saved progress.', 'Tap an open table to play.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: CC_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Cards HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Round {round}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
    el({ type: 'text', text: '⏱ {clock}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: 'play' } }),
    el({ type: 'text', text: '{turnText}', anchor: 'top', align: 'center', size: 'big', color: '#FFE27A' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: 'First to {target} · play {colourName}', anchor: 'top', align: 'center', size: 'small', color: '#DCD6F2' }),
    el({ type: 'button', text: 'Pass ▶', anchor: 'bottom', align: 'left', style: 'ghost', showWhen: { name: 'canPass', op: 'eq', value: true }, actions: [act('playSound', { preset: 'click' }), act('callScript', { target: 'Table', method: 'pass' })] }),
    el({ type: 'button', text: 'LAST CARD!', anchor: 'bottom', align: 'center', size: 'big', color: '#F0544F', showWhen: { name: 'lastBtn', op: 'eq', value: true }, actions: [act('vibrate', { ms: 20 }), act('callScript', { target: 'Table', method: 'callLast' })] }),
    el({ type: 'text', text: '{handCount} in hand', anchor: 'bottom', align: 'right', size: 'small', color: '#DCD6F2' }),
  ];
  const colour = newScreen('Colour', 'overlay');
  colour.pausesGame = false;
  colour.background = 'rgba(20,12,40,0.6)';
  colour.elements = [
    el({ type: 'text', text: 'Pick a colour', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    ...COLOURS.map((col, c) => el({ type: 'button', text: COLOUR_NAMES[c], anchor: 'center', size: 'big', color: col, actions: [act('playSound', { preset: 'select' }), act('callScript', { target: 'Table', method: `pickColour${c}` })] })),
  ];
  const round = newScreen('Round', 'overlay');
  round.pausesGame = false;
  round.background = COLORS.panel;
  round.elements = [
    el({ type: 'text', text: '{roundTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{roundLine1}', anchor: 'center', size: 'big', color: '#FFE27A' }),
    el({ type: 'text', text: '{roundLine2}', anchor: 'center', size: 'small', color: '#DCD6F2' }),
    el({ type: 'button', text: 'Next round ▶', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'select' }), act('callScript', { target: 'Table', method: 'nextRound' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{levelName} · first to {target}', anchor: 'center', color: '#FFE27A' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Colour Cards', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'COLOUR CARDS', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Match it, skip it, wild it!', anchor: 'top', color: '#FFE27A' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFE27A' }),
    el({ type: 'text', text: 'Play a card of the same colour or symbol · wilds change colour', anchor: 'bottom', size: 'small', color: '#DCD6F2' }),
    el({ type: 'text', text: 'Down to one card? Tap LAST CARD! or draw 2', anchor: 'bottom', size: 'small', color: '#DCD6F2' }),
    el({ type: 'text', text: 'Empty your hand to score the cards left in the others', anchor: 'bottom', size: 'small', color: '#DCD6F2' }),
    // In a game feed this title is the preview card: the feed's own tap is Play, and stars are not kept.
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFE27A', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, colour, round, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.felt, ORTHO, POST);
  play.about = 'The card table: the Card table script deals from the Card template, runs the bots and the rounds.';
  play.hud = [hud.id];
  const ctrl = newObject('group', 'Table', [0, 0, 0]);
  ctrl.about = 'Runs the match: the Card table script. HUD buttons call callLast, pass, nextRound and pickColour0-3.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: 0, seed: 0, view: 0 })];
  play.objects.push(...tableObjects(), ...cardTemplate(), ...miniBack(), ctrl);
  play.rules = [
    saveProgressRule(),
    rule('Last card nudge', 'table', [when('varChanged', { name: 'lastBtn' }), when('varCompare', { name: 'lastBtn', op: 'eq', value: true })], [act('vibrate', { ms: 15 })], 'A small buzz when the LAST CARD button appears.'),
  ];

  // ---- levels ----
  const tiles = levelTiles(CC_LEVELS.map((_, i) => String(i + 1)), {
    w: 2.9, h: 2.1, gap: 0.35, cols: 2, center: [0, -0.8], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFE27A', info: '#F2EEFF',
    labelSize: 0.62, starsSize: 0.34, infoSize: 0.25, labelY: 0.55, starsY: -0.42, infoY: -0.74, sub: { color: '#F2EEFF', size: 0.28, y: 0.02 },
  }, lockArt.id, CC_LEVELS.map((l) => `${l.name} · ${l.target}`));
  const decor: SceneObject[] = COLOURS.map((col, i) => {
    const c = quad(`Levels card ${i + 1}`, [(i - 1.5) * 1.3, 5.5, -1], 1.0, 1.45, '#FFFFFF', { ignoreTaps: true, rot: (i - 1.5) * 9 });
    return c;
  });
  const decorParts: SceneObject[] = [];
  decor.forEach((c, i) => decorParts.push(
    quad(`Levels card ${i + 1} face`, [0, 0, 0.01], 0.86, 1.3, COLOURS[i], { parent: c.id, ignoreTaps: true }),
    disc(`Levels card ${i + 1} disc`, [0, 0, 0.02], 0.7, '#FFFFFF', { parent: c.id, ignoreTaps: true }),
    words(`Levels card ${i + 1} mark`, ['7', '⊘', '⇄', '+2'][i], [0, 0, 0.03], 0.5, COLOURS[i], c.id),
  ));
  const levels = levelsScene(C.felt, ORTHO, POST, tiles, picker, { count: CC_LEVELS.length, playScene: 'Play', tileColor: '#F0544F', doneColor: '#2D7DD2', lockedColor: '#2A1D4F', perfectColor: '#E0A100' }, levelsHudScreen.id, [...decor, ...decorParts]);

  // ---- menu: four bots playing ----
  const menu = flatScene('Menu', C.felt, ORTHO, POST);
  menu.about = 'The title: four bots play a match by themselves on the table.';
  menu.hud = [menuScreen.id];
  const show = newObject('group', 'Showcase', [0, 0, 0]);
  show.about = 'Runs the Card table script as a showcase: four bots play by themselves.';
  show.behaviours = [newBehaviour('script', script.id, script.name, { level: 3, seed: 0, view: 1 })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: CC_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...tableObjects().filter((o) => !o.name.startsWith('Seat 0')), ...cardTemplate(), ...miniBack(), show, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}

