/**
 * Merge Café: a 2D merge-and-serve game in portrait. A 7 × 9 board of café goods; generators on the
 * board (a fruit crate, an oven, later a fridge and a grill) make a first item when you tap them,
 * each tap costs one energy and energy refills over time (also while the game is closed). Drag an
 * item onto its twin to merge it into the next one of its chain (cherry → strawberry → … →
 * watermelon, cookie → donut → ice cream → cake, …). Animal customers at the counter want certain
 * items: drag a finished one onto their card to serve it and earn coins. Wooden crates open when you
 * merge next to them; unwanted items go in the bin for a coin or two; coins buy energy.
 *
 * Days are the levels: each day has a goal (customers to serve) and a closing time; stars for how
 * fast. The café itself (board, energy, coins, day) is saved on the device and carries on from day
 * to day; new chains unlock on day 3 (fridge) and day 5 (grill).
 *
 * Built like the other examples: hidden templates (items, generators, crates, customers), one
 * developer script ("Café") for the board, orders and saving, screens for the HUD and menus.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, packArt, quad, rule, when, type ScreenColors } from '../arcadekit';
import { RNG_JS, endlessPause, fitPicture, packImage, startScreen, template } from './common';

/** The merge chains: name, generator, tile colour, the items from first to last (library pictures), the day it opens. */
export const CHAINS = [
  { name: 'Fruit', gen: 'Fruit crate', color: '#FF8FA3', light: '#FFE3E8', day: 1, items: [['Cherry', 'fruit-cherries'], ['Strawberry', 'fruit-strawberry'], ['Apple', 'fruit-apple'], ['Orange', 'fruit-orange'], ['Pineapple', 'fruit-pineapple'], ['Watermelon', 'fruit-watermelon']] },
  { name: 'Bakery', gen: 'Oven', color: '#F4A259', light: '#FFEBD6', day: 1, items: [['Cookie', 'food-cookie'], ['Donut', 'food-donut'], ['Ice cream', 'food-icecream'], ['Cake', 'food-cake']] },
  { name: 'Drinks', gen: 'Fridge', color: '#5BC0EB', light: '#DDF3FC', day: 3, items: [['Soda', 'shop-can'], ['Juice', 'shop-bottle'], ['Milk', 'shop-milk'], ['Cereal', 'shop-cereal']] },
  { name: 'Kitchen', gen: 'Grill', color: '#9BC53D', light: '#EDF7D6', day: 5, items: [['Carrot', 'food-carrot'], ['Burger', 'food-burger'], ['Pizza', 'food-pizza']] },
];
export const CUSTOMERS = ['pet-cat', 'pet-dog', 'pet-rabbit', 'farm-pig', 'farm-duck', 'farm-sheep', 'pet-frog', 'farm-chicken'];
/** The board and the cards: below the row of texts at the top, a little left so that the last column stays clear of the feed's Skip tab. */
export const BOARD = { cols: 7, rows: 9, cell: 0.96, cx: -0.25, cy: -1.75 };
export const CARDS = { y: 4.2, xs: [-2.67, -0.25, 2.17], w: 2.3, h: 2.2 };
/** The bin: in the gap between the energy button and the coins. */
export const BIN = { x: 0.95, y: -7.35 };
/** What the camera shows at least (metres): the board and a strip for the Skip tab across, the whole café top to bottom. */
export const VIEW = { w: 8.6, h: 16.8 };
export const ENERGY = { max: 40, refill: 15, buyCost: 30, buyAmount: 10 };
/** Coins for serving an item of each level (1-based). */
export const ITEM_COINS = [0, 2, 4, 8, 14, 22, 34];

/** A day: how many customers to serve, the clock and the par time for three stars. */
export function dayPlan(day: number) {
  const goal = Math.min(10, 3 + day);
  return { goal, time: 60 + goal * 50, par: goal * 32 };
}

/**
 * A new café: generators of the first two chains in the middle, a few first items, crates along
 * the bottom rows. Cells: null, { k: "i", c, l } item, { k: "g", c } generator, { k: "x", c, l } crate.
 */
export function newCafe() {
  const board: Array<Array<null | { k: string; c: number; l?: number }>> = Array.from({ length: BOARD.rows }, () => Array(BOARD.cols).fill(null));
  board[4][2] = { k: 'g', c: 0 };
  board[4][4] = { k: 'g', c: 1 };
  for (const [c, r, ch] of [[1, 1, 0], [5, 1, 0], [3, 2, 1], [0, 3, 1], [6, 5, 0]] as const) board[r][c] = { k: 'i', c: ch, l: 1 };
  const crateCells: Array<[number, number]> = [[0, 6], [6, 6], [0, 0], [6, 0]];
  for (let c = 0; c < BOARD.cols; c++) crateCells.push([c, 7], [c, 8]);
  crateCells.forEach(([c, r], k) => { board[r][c] = { k: 'x', c: k % 2, l: 1 + (k % 5 === 0 ? 1 : 0) }; });
  return { board, energy: ENERGY.max, energyAt: 0, coins: 20, served: 0 };
}

export const MERGE_CAFE_SOURCE = `// Café: tap a generator for an item (one energy), drag an item onto its twin to merge it up the
// chain, drag finished items onto a customer's card to serve them. Crates open when you merge next
// to them; the bin takes items you do not need. Serve the day's customers before closing time.
const CHAINS = ${JSON.stringify(CHAINS.map((c) => ({ name: c.name, gen: c.gen, day: c.day, items: c.items.map((i) => i[0]) })))};
const B = ${JSON.stringify(BOARD)}, CARDS = ${JSON.stringify(CARDS)}, BIN = ${JSON.stringify(BIN)}, VIEW = ${JSON.stringify(VIEW)}, EN = ${JSON.stringify(ENERGY)};
const COINS = ${JSON.stringify(ITEM_COINS)};
const NEW_CAFE = ${JSON.stringify(newCafe())};
const CUSTOMER_COUNT = ${CUSTOMERS.length};
const GEN_SPOTS = [[2, 4], [4, 4], [3, 6], [5, 6]];
// Words that pop up: dark, for the theme draws a white edge around them.
const SAY = "#8A1F5C", GAIN = "#B0286A", COIN = "#7A3412";
// What the energy button answers: over the last row of the board, clear of the button and the bin.
const BY_BUTTON = [B.cx, B.cy - ((B.rows - 1) / 2) * B.cell, 2];
${RNG_JS}
function dayPlan(day) { const goal = Math.min(10, 3 + day); return { goal, time: 60 + goal * 50, par: goal * 32 }; }
function cellX(c) { return B.cx + (c - (B.cols - 1) / 2) * B.cell; }
function cellY(r) { return B.cy + ((B.rows - 1) / 2 - r) * B.cell; }
function cellAt(w) {
  const c = Math.round((w[0] - B.cx) / B.cell + (B.cols - 1) / 2), r = Math.round((B.rows - 1) / 2 - (w[1] - B.cy) / B.cell);
  return c >= 0 && r >= 0 && c < B.cols && r < B.rows && Math.abs(w[0] - cellX(c)) <= B.cell / 2 + 0.01 && Math.abs(w[1] - cellY(r)) <= B.cell / 2 + 0.01 ? [c, r] : null;
}
function cardAt(w) {
  for (let i = 0; i < 3; i++) if (Math.abs(w[0] - CARDS.xs[i]) <= CARDS.w / 2 && Math.abs(w[1] - CARDS.y) <= CARDS.h / 2) return i;
  return -1;
}
function onBin(w) { return Math.abs(w[0] - BIN.x) < 0.75 && Math.abs(w[1] - BIN.y) < 0.75; }
function maxLevel(c) { return CHAINS[c].items.length; }
function unlocked(st) { return CHAINS.map((ch, i) => i).filter((i) => CHAINS[i].day <= st.day); }
function now() { try { return Date.now(); } catch (e) { return 0; } }

// ---------- saving ----------
function save(st, game) {
  const board = st.cells.map((row) => row.map((x) => (x ? { k: x.k, c: x.c, l: x.l } : null)));
  game.set("cafe", JSON.stringify({ board, energy: st.energy, energyAt: now() - st.refillT * 1000, coins: st.coins, served: st.servedAll }));
}
function load(st, game) {
  let d = null;
  try { d = JSON.parse(String(game.get("cafe") || "")); } catch (e) { d = null; }
  if (!d || !Array.isArray(d.board) || d.board.length !== B.rows) d = JSON.parse(JSON.stringify(NEW_CAFE));
  st.cells = d.board.map((row) => row.map((x) => (x ? { k: x.k, c: x.c, l: x.l || 1, a: null } : null)));
  st.coins = Number(d.coins) || 0; st.servedAll = Number(d.served) || 0;
  st.energy = Math.max(0, Math.min(EN.max, Number(d.energy) || 0));
  // Energy that came back while the café was closed.
  const away = d.energyAt ? Math.max(0, (now() - Number(d.energyAt)) / 1000) : 0;
  if (away > 0 && st.energy < EN.max) { const gain = Math.floor(away / EN.refill); st.energy = Math.min(EN.max, st.energy + gain); st.refillT = st.energy >= EN.max ? 0 : away - gain * EN.refill; }
}

// ---------- the board ----------
function draw(st, game, c, r) {
  const x = st.cells[r][c];
  if (!x) return;
  if (x.a) x.a.destroy();
  const name = x.k === "g" ? "Gen " + (x.c + 1) : x.k === "x" ? "Crate" : "Item " + (x.c + 1) + "-" + x.l;
  x.a = game.spawn(name, [cellX(c), cellY(r), 0.1]);
}
function place(st, game, c, r, cell, pop) {
  st.cells[r][c] = cell;
  draw(st, game, c, r);
  if (pop && cell.a) { cell.a.setScale(0.3); game.tween(cell.a, { scale: 1 }, 0.25, { ease: "back" }); }
}
function clear(st, c, r, keep) { const x = st.cells[r][c]; if (x && x.a && !keep) x.a.destroy(); st.cells[r][c] = null; return x; }
/** Empty cells by distance from (c, r). */
function freeNear(st, c, r) {
  let best = null, bd = 1e9;
  for (let rr = 0; rr < B.rows; rr++) for (let cc = 0; cc < B.cols; cc++) {
    if (st.cells[rr][cc]) continue;
    const d = Math.abs(cc - c) + Math.abs(rr - r) + (rr > r ? 0.01 : 0);
    if (d < bd) { bd = d; best = [cc, rr]; }
  }
  return best;
}
function openCratesAround(st, game, c, r) {
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const cc = c + dc, rr = r + dr;
    if (cc < 0 || rr < 0 || cc >= B.cols || rr >= B.rows) continue;
    const x = st.cells[rr][cc];
    if (!x || x.k !== "x") continue;
    const ch = unlocked(st).indexOf(x.c) >= 0 ? x.c : 0;
    if (x.a) game.burst(x.a.position, { color: "#C8915A", color2: "#FFE3B3", count: 16, speed: 2.5, shape: "square" });
    clear(st, cc, rr);
    place(st, game, cc, rr, { k: "i", c: ch, l: x.l }, true);
    game.sound("smash", 0.4);
    st.cratesOpened++;
  }
}

function tapGenerator(st, game, c, r) {
  const g = st.cells[r][c];
  if (st.energy <= 0) {
    const wait = Math.ceil(EN.refill - st.refillT);
    game.popText("No energy · +1 in " + wait + " s", [cellX(c), cellY(r) + 0.7, 2], { color: SAY, size: 0.5 });
    game.sound("fail", 0.4);
    if (g.a) g.a.flash("#FF6B6B", 0.15);
    return false;
  }
  const spot = freeNear(st, c, r);
  if (!spot) { game.popText("No room! Merge or bin", [cellX(c), cellY(r) + 0.7, 2], { color: SAY, size: 0.5 }); game.sound("fail", 0.4); return false; }
  st.energy--; game.set("energy", st.energy);
  const lvl = st.rnd() < 0.12 ? 2 : 1;
  place(st, game, spot[0], spot[1], { k: "i", c: g.c, l: lvl }, false);
  const it = st.cells[spot[1]][spot[0]];
  if (it.a) { it.a.setPosition(cellX(c), cellY(r), 1.5); it.a.setScale(0.4); game.tween(it.a, { position: [cellX(spot[0]), cellY(spot[1]), 0.1], scale: 1 }, 0.25, { ease: "out" }); }
  if (g.a) { g.a.setScale(0.88); game.tween(g.a, { scale: 1 }, 0.2, { ease: "back" }); }
  game.sound("pop", 0.5); game.vibrate(8);
  if (lvl === 2) game.popText("Lucky!", [cellX(spot[0]), cellY(spot[1]) + 0.6, 2], { color: GAIN, size: 0.5 });
  st.spawns++;
  save(st, game);
  return true;
}

/** Drops the item from (fc, fr) on the cell (tc, tr): merge with its twin, move to an empty cell or swap. */
function dropOnCell(st, game, fc, fr, tc, tr) {
  const a = st.cells[fr][fc], b = st.cells[tr][tc];
  if (!a || a.k !== "i" || (fc === tc && fr === tr)) return "none";
  if (!b) {
    st.cells[fr][fc] = null; st.cells[tr][tc] = a;
    if (a.a) game.tween(a.a, { position: [cellX(tc), cellY(tr), 0.1], scale: 1 }, 0.12, { ease: "out" });
    game.sound("place", 0.35);
    save(st, game);
    return "move";
  }
  if (b.k === "i" && b.c === a.c && b.l === a.l && a.l < maxLevel(a.c)) {
    clear(st, fc, fr); clear(st, tc, tr);
    place(st, game, tc, tr, { k: "i", c: a.c, l: a.l + 1 }, true);
    const at = [cellX(tc), cellY(tr), 1];
    game.burst(at, { color: "#FFD166", color2: "#FFFFFF", count: 12 + a.l * 4, speed: 2 + a.l * 0.4, shape: "star" });
    game.sound(a.l + 1 >= 4 ? "combo" : "coin", 0.45 + a.l * 0.08);
    game.vibrate(12);
    st.merges++;
    if (a.l + 1 === maxLevel(a.c)) game.popText(CHAINS[a.c].items[a.l] + "!", [at[0], at[1] + 0.7, 2], { color: GAIN, size: 0.55 });
    openCratesAround(st, game, tc, tr);
    refreshCards(st, game);
    save(st, game);
    return "merge";
  }
  if (b.k === "i") {
    st.cells[fr][fc] = b; st.cells[tr][tc] = a;
    if (a.a) game.tween(a.a, { position: [cellX(tc), cellY(tr), 0.1], scale: 1 }, 0.12, { ease: "out" });
    if (b.a) game.tween(b.a, { position: [cellX(fc), cellY(fr), 0.1] }, 0.12, { ease: "out" });
    game.sound("place", 0.35);
    save(st, game);
    return "swap";
  }
  return "none";
}

function toBin(st, game, c, r) {
  const x = st.cells[r][c];
  if (!x || x.k !== "i") return false;
  const coins = Math.max(1, Math.floor(COINS[x.l] / 3));
  clear(st, c, r);
  st.coins += coins; game.set("coins", st.coins);
  game.burst([BIN.x, BIN.y + 0.3, 1], { color: "#B0B0B0", color2: "#FFFFFF", count: 10, speed: 2 });
  game.popText("+" + coins, [BIN.x, BIN.y + 0.8, 2], { color: COIN, size: 0.55 });
  game.sound("whoosh", 0.4);
  save(st, game);
  return true;
}

// ---------- customers ----------
function newOrder(st, game, i) {
  const U = unlocked(st), d = st.day;
  const n = d >= 2 && st.rnd() < 0.45 ? 2 : 1;
  const needs = [];
  for (let k = 0; k < n; k++) {
    const c = U[Math.floor(st.rnd() * U.length)];
    const top = Math.min(maxLevel(c), 3 + Math.floor((d - 1) / 3));
    const l = 2 + Math.floor(st.rnd() * (top - 1));
    needs.push({ c, l: Math.min(l, maxLevel(c)), done: false, a: null, tick: null });
  }
  const who = Math.floor(st.rnd() * CUSTOMER_COUNT);
  const card = { needs, who, face: null, label: null, reward: 0, gone: false };
  card.reward = 3 + needs.reduce((s, x) => s + COINS[x.l], 0);
  st.cards[i] = card;
  const x = CARDS.xs[i], y = CARDS.y;
  card.face = game.spawn("Customer " + (who + 1), [x - 0.55, y + 0.35, 0.3]);
  needs.forEach((nd, k) => {
    const px = n === 1 ? x + 0.45 : x + 0.05 + k * 0.85, py = y - 0.55;
    nd.pos = [px, py];
    nd.a = game.spawn("Item " + (nd.c + 1) + "-" + nd.l, [px, py, 0.3]);
    if (nd.a) nd.a.setScale(n === 1 ? 1 : 0.78);
  });
  card.label = game.spawn("Reward label", [x + 0.5, y + 0.55, 0.35]);
  if (card.label) card.label.setText("+" + card.reward);
  if (card.face) { card.face.setScale(0.2); game.tween(card.face, { scale: 1 }, 0.3, { ease: "back" }); }
  refreshCards(st, game);
}
/** Marks the needs you could serve right now (the item is on the board). */
function refreshCards(st, game) {
  for (const card of st.cards) {
    if (!card || card.gone) continue;
    for (const nd of card.needs) {
      if (nd.done) continue;
      const have = findItem(st, nd.c, nd.l);
      if (nd.a) nd.a.setColor(have ? "#FFFFFF" : "#C9BFB5");
    }
  }
}
function findItem(st, c, l) {
  for (let r = 0; r < B.rows; r++) for (let cc = 0; cc < B.cols; cc++) { const x = st.cells[r][cc]; if (x && x.k === "i" && x.c === c && x.l === l) return [cc, r]; }
  return null;
}
function serve(st, game, c, r, i) {
  const x = st.cells[r][c], card = st.cards[i];
  if (!x || x.k !== "i" || !card || card.gone) return false;
  const nd = card.needs.find((n) => !n.done && n.c === x.c && n.l === x.l);
  if (!nd) return false;
  clear(st, c, r);
  nd.done = true;
  if (nd.a) { nd.a.setColor("#FFFFFF"); nd.a.flash("#FFFFFF", 0.2); }
  nd.tick = game.spawn("Tick", [nd.pos[0] + 0.3, nd.pos[1] - 0.25, 0.5]);
  game.sound("select", 0.6);
  if (card.needs.every((n) => n.done)) {
    card.gone = true;
    st.coins += card.reward; st.served++; st.servedAll++;
    game.set("coins", st.coins); game.set("served", st.served);
    const at = [CARDS.xs[i], CARDS.y, 1];
    game.burst(at, { color: "#FFD166", color2: "#FF8FA3", count: 40, speed: 4, shape: "star" });
    game.popText("+" + card.reward + " coins", [at[0], at[1] + 1, 2], { color: COIN, size: 0.6 });
    game.sound("cheer", 0.6); game.vibrate(30);
    if (card.face) game.tween(card.face, { scale: 1.3 }, 0.15, { then: () => card.face && game.tween(card.face, { scale: 0.01 }, 0.25, { ease: "in" }) });
    game.wait(0.45, () => {
      for (const n of card.needs) { if (n.a) n.a.destroy(); if (n.tick) n.tick.destroy(); }
      if (card.face) card.face.destroy();
      if (card.label) card.label.destroy();
      if (st.cards[i] === card) st.cards[i] = null;
    });
    if (st.served >= st.plan.goal) finish(st, game, true);
    else game.wait(1.2, () => { if (!st.over && !st.cards[i]) newOrder(st, game, i); });
  }
  refreshCards(st, game);
  save(st, game);
  return true;
}

function unlockChains(st, game) {
  for (const c of unlocked(st)) {
    let has = false;
    for (const row of st.cells) for (const x of row) if (x && x.k === "g" && x.c === c) has = true;
    if (has) continue;
    // The new generator takes its spot (a crate or empty cell near it; an item there moves aside).
    const [gc, gr] = GEN_SPOTS[c];
    const old = st.cells[gr][gc];
    if (old && old.k === "g") continue;
    if (old && old.k === "i") { const spot = freeNear(st, gc, gr); clear(st, gc, gr); if (spot) place(st, game, spot[0], spot[1], { k: "i", c: old.c, l: old.l }, false); }
    else if (old) clear(st, gc, gr);
    place(st, game, gc, gr, { k: "g", c }, true);
    game.wait(0.6, () => game.popText("New: " + CHAINS[c].gen + "!", [cellX(gc), cellY(gr) + 0.8, 2], { color: GAIN, size: 0.65, life: 1.6 }));
    game.wait(0.6, () => game.sound("cheer", 0.6));
  }
}

function buyEnergy(st, game) {
  if (st.over) return;
  if (st.energy >= EN.max) { game.popText("Energy is full", BY_BUTTON, { color: SAY, size: 0.6 }); return; }
  if (st.coins < EN.buyCost) { game.popText("Need " + EN.buyCost + " coins", BY_BUTTON, { color: SAY, size: 0.6 }); game.sound("fail", 0.4); return; }
  st.coins -= EN.buyCost; st.energy = Math.min(EN.max, st.energy + EN.buyAmount);
  game.set("coins", st.coins); game.set("energy", st.energy);
  game.sound("coin", 0.7);
  game.popText("+" + EN.buyAmount + " energy", BY_BUTTON, { color: "#1F7A3A", size: 0.6 });
  save(st, game);
}

function finish(st, game, won) {
  if (st.over) return;
  st.over = true; st.drag = null;
  const P = st.plan, used = st.t;
  const stars = won ? (used <= P.par ? 3 : used <= P.par * 1.5 ? 2 : 1) : 0;
  game.set("won", won);
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  let d = null;
  try { d = JSON.parse(String(game.get("progress") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.s = Array.isArray(d.s) ? d.s : [];
  while (d.s.length < st.day) d.s.push(0);
  if (stars > (Number(d.s[st.day - 1]) || 0)) d.s[st.day - 1] = stars;
  game.set("progress", JSON.stringify(d));
  game.set("totalStars", d.s.reduce((a, b) => a + (Number(b) || 0), 0));
  const secs = Math.round(used);
  if (won) {
    game.set("resultTitle", "Day " + st.day + " done!");
    game.set("resultLine1", st.served + " customers · " + secs + " s");
    game.set("resultLine2", (used <= P.par ? "Under " + P.par + " s ✓" : "Par " + P.par + " s") + "   ·   " + st.coins + " coins in the till");
    game.burst([0, CARDS.y, 2], { color: "#FFD166", color2: "#FF8FA3", count: 90, speed: 6, shape: "star" });
    game.flash("#FFFFFF", 0.25);
    game.sound("clear", 0.9);
  } else {
    game.set("resultTitle", "Closing time!");
    game.set("resultLine1", st.served + " of " + P.goal + " customers served");
    game.set("resultLine2", "Your café is saved: try the day again");
    game.sound("over", 0.8);
  }
  game.set("canNext", won);
  save(st, game);
  game.wait(won ? 1.4 : 1.1, () => game.showScreen("Results"));
}

/** The game feed (game.feed.mode: 'play', 'preview' or null outside a feed). */
function feedMode(game) { return (game.feed && game.feed.mode) || null; }

// In a game feed a vertical swipe is the feed's, so besides sideways drags a tap picks an item up
// and the next tap says where it goes: its twin (merge), a free cell, a customer's card or the bin.
function pickUp(st, game, d) {
  st.sel = d;
  if (d.x.a) { d.x.a.setScale(1.2); d.x.a.flash("#FFFFFF", 0.12); }
  game.sound("pop", 0.3);
}
function setDown(st, game, s) {
  if (s.x.a) game.tween(s.x.a, { position: [cellX(s.c), cellY(s.r), 0.1], scale: 1 }, 0.12, { ease: "out" });
}
/** The tap after a pick-up: true when it was used up here (false: a generator or crate tap goes on as usual). */
function dropPicked(st, game, d, w) {
  const s = st.sel;
  st.sel = null;
  // A drag lets the picked item go (dragging the picked item itself drops it where it is let go).
  if (d && d.moved) { if (d.x !== s.x) setDown(st, game, s); return false; }
  if (st.over || st.cells[s.r][s.c] !== s.x || !w) { setDown(st, game, s); return true; }
  if (d && d.x === s.x) { setDown(st, game, s); return true; }
  if (d && d.x.k === "i" && d.x.a) d.x.a.setScale(1);
  const card = cardAt(w);
  if (card >= 0) {
    if (serve(st, game, s.c, s.r, card)) return true;
    game.popText("Not on the order", [w[0], w[1] + 0.5, 2], { color: SAY, size: 0.5 }); game.sound("fail", 0.3);
    setDown(st, game, s); return true;
  }
  if (onBin(w) && toBin(st, game, s.c, s.r)) return true;
  const cell = cellAt(w), t = cell ? st.cells[cell[1]][cell[0]] : null;
  if (cell && (!t || t.k === "i") && dropOnCell(st, game, s.c, s.r, cell[0], cell[1]) !== "none") return true;
  setDown(st, game, s);
  return !(t && t.k !== "i");
}

// The feed's preview card plays itself: serve what is on the board, merge toward what customers
// want, clear clutter when the board fills up, else tap the generator of a wanted chain.
function demoStep(st, game, dt) {
  st.botWait = (st.botWait === undefined ? 1.6 : st.botWait) - dt;
  if (st.botWait > 0 || st.over) return;
  st.botWait = 0.6 + st.rnd() * 0.35;
  const wants = [];
  st.cards.forEach((card, i) => { if (card && !card.gone) for (const n of card.needs) if (!n.done) wants.push({ card: i, c: n.c, l: n.l }); });
  for (const w of wants) { const at = findItem(st, w.c, w.l); if (at) { serve(st, game, at[0], at[1], w.card); return; } }
  const list = [];
  for (let r = 0; r < B.rows; r++) for (let c = 0; c < B.cols; c++) { const x = st.cells[r][c]; if (x && x.k === "i") list.push({ c, r, x }); }
  const goal = (ch) => { let m = 0; for (const w of wants) if (w.c === ch) m = Math.max(m, w.l); return m; };
  const pairs = list.filter((a) => a.x.l < goal(a.x.c) || (!wants.length && a.x.l < 3)).sort((a, b) => b.x.l - a.x.l);
  for (const a of pairs) {
    const b = list.find((e) => e !== a && e.x.c === a.x.c && e.x.l === a.x.l);
    if (b) { dropOnCell(st, game, a.c, a.r, b.c, b.r); return; }
  }
  let used = 0;
  for (const row of st.cells) for (const x of row) if (x) used++;
  if (B.cols * B.rows - used < 3) {
    const junk = list.find((e) => e.x.l >= goal(e.x.c) && !wants.some((w) => w.c === e.x.c && w.l === e.x.l));
    if (junk) { toBin(st, game, junk.c, junk.r); return; }
  }
  const need = wants.find((w) => !findItem(st, w.c, w.l));
  if (!need) return;
  let gen = null;
  for (let r = 0; r < B.rows; r++) for (let c = 0; c < B.cols; c++) { const x = st.cells[r][c]; if (x && x.k === "g" && x.c === need.c) gen = [c, r]; }
  if (!gen) return;
  if (st.energy <= 0 && st.coins >= EN.buyCost) buyEnergy(st, game);
  tapGenerator(st, game, gen[0], gen[1]);
}

behaviour("Café", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    const scr = game.screen, aspect = scr && scr.height > 0 ? scr.width / scr.height : 390 / 844;
    if (game.fitWidth) game.fitWidth(Math.max(VIEW.w, VIEW.h * aspect));
    st.rnd = makeRng(st.seed);
    st.day = Math.max(1, Math.floor(Number(game.get("level") || 1)));
    st.plan = dayPlan(st.day);
    st.t = 0; st.over = false; st.refillT = 0; st.drag = null; st.cards = [null, null, null];
    st.served = 0; st.merges = 0; st.spawns = 0; st.cratesOpened = 0;
    load(st, game);
    for (let r = 0; r < B.rows; r++) for (let c = 0; c < B.cols; c++) draw(st, game, c, r);
    unlockChains(st, game);
    game.set("level", st.day); game.set("goal", st.plan.goal); game.set("served", 0); game.set("timeLeft", st.plan.time);
    game.set("energy", st.energy); game.set("energyMax", EN.max); game.set("coins", st.coins); game.set("won", false); game.set("canNext", false);
    game.set("refillIn", "");
    for (let i = 0; i < 3; i++) game.wait(0.3 + i * 0.35, () => { if (!st.over && !st.cards[i]) newOrder(st, game, i); });
    game.wait(0.2, () => game.popText("Day " + st.day + ": serve " + st.plan.goal, [B.cx, BOARD_TOP, 2], { color: SAY, size: 0.75, life: 1.6 }));
    save(st, game);
    me.buyEnergy = () => { if (feedMode(game) !== "preview") buyEnergy(st, game); };
    st.core = {
      tapGen: (c, r) => tapGenerator(st, game, c, r), drop: (fc, fr, tc, tr) => dropOnCell(st, game, fc, fr, tc, tr),
      serve: (c, r, i) => serve(st, game, c, r, i), bin: (c, r) => toBin(st, game, c, r), findItem: (c, l) => findItem(st, c, l),
      cellXY: (c, r) => [cellX(c), cellY(r)],
    };
  },
  update(me, game, dt) {
    const st = this;
    if (st.over) return;
    st.t += dt;
    // Energy comes back one point at a time.
    if (st.energy < EN.max) {
      st.refillT += dt;
      if (st.refillT >= EN.refill) { st.refillT -= EN.refill; st.energy++; game.set("energy", st.energy); }
      const wait = Math.ceil(EN.refill - st.refillT);
      if (game.get("refillIn") !== "+1 in " + wait + "s") game.set("refillIn", "+1 in " + wait + "s");
    } else { st.refillT = 0; if (game.get("refillIn") !== "full") game.set("refillIn", "full"); }
    const left = Math.max(0, st.plan.time - st.t), shown = Math.ceil(left);
    if (shown !== game.get("timeLeft")) game.set("timeLeft", shown);
    if (left <= 0) finish(st, game, false);
    else if (feedMode(game) === "preview") demoStep(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.over || !p || !p.world || feedMode(game) === "preview") return;
      const cell = cellAt(p.world);
      st.drag = null;
      if (!cell) return;
      const x = st.cells[cell[1]][cell[0]];
      if (!x) return;
      st.drag = { c: cell[0], r: cell[1], x, at: p.world.slice(), moved: false };
      if (x.k === "i" && x.a) x.a.setScale(1.15);
    },
    pointerMove(me, game, p) {
      const d = this.drag;
      if (!d || !p || !p.world) return;
      if (Math.hypot(p.world[0] - d.at[0], p.world[1] - d.at[1]) > 0.25) d.moved = true;
      if (d.x.k === "i" && d.x.a && d.moved) d.x.a.setPosition(p.world[0], p.world[1] + 0.2, 2);
    },
    pointerUp(me, game, p) {
      const st = this, d = st.drag;
      st.drag = null;
      if (feedMode(game) === "preview") return;
      // A release the feed took (a vertical swipe to the next game): the item goes back.
      if (p && p.cancelled) { if (d && d.x.k === "i" && !st.over) setDown(st, game, d); return; }
      if (st.sel && dropPicked(st, game, d, p && p.world)) return;
      if (!d || st.over) return;
      const w = p && p.world ? p.world : d.at;
      if (!d.moved && Math.hypot(w[0] - d.at[0], w[1] - d.at[1]) < 0.25) {
        if (d.x.k === "g") tapGenerator(st, game, d.c, d.r);
        else if (d.x.k === "x") { game.popText("Merge next to it to open", [cellX(d.c), cellY(d.r) + 0.6, 2], { color: SAY, size: 0.5 }); if (d.x.a) d.x.a.flash("#FFFFFF", 0.1); }
        else if (feedMode(game)) pickUp(st, game, d);
        else if (d.x.a) { game.tween(d.x.a, { scale: 1 }, 0.15, { ease: "back" }); game.popText(CHAINS[d.x.c].items[d.x.l - 1] + " · " + d.x.l + "/" + maxLevel(d.x.c), [cellX(d.c), cellY(d.r) + 0.6, 2], { color: SAY, size: 0.5 }); }
        return;
      }
      if (d.x.k !== "i") return;
      const card = cardAt(w);
      if (card >= 0 && serve(st, game, d.c, d.r, card)) return;
      if (onBin(w) && toBin(st, game, d.c, d.r)) return;
      const cell = cellAt(w);
      if (cell && dropOnCell(st, game, d.c, d.r, cell[0], cell[1]) !== "none") return;
      if (card >= 0) { game.popText("Not on the order", [w[0], w[1] + 0.5, 2], { color: SAY, size: 0.5 }); game.sound("fail", 0.3); }
      if (d.x.a) game.tween(d.x.a, { position: [cellX(d.c), cellY(d.r), 0.1], scale: 1 }, 0.15, { ease: "out" });
    },
  },
});
`.replace('BOARD_TOP', String(BOARD.cy + (BOARD.rows / 2) * BOARD.cell + 0.2));

// ---------- the project ----------

const C = { bg: '#F6E7D8', floor: '#EAD2BC', stripe: '#F1DCC8', counter: '#8C5A3C', counterTop: '#B7794F', card: '#FFF8EE', cardEdge: '#D9B99B', board: '#C99B74', cellA: '#FBEEDD', cellB: '#F3E0C8', crate: '#B9844F', crateDark: '#8A5A2E', ink: '#5A3A22' };
const POST: PostSettings = { enabled: true, bloom: 0.16, bloomThreshold: 0.85, vignette: 0.22, saturation: 1.1, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE066', dim: '#F6E7D8', panel: 'rgba(90,52,30,0.9)', gold: '#FFD166' };

export function mergeCafeProject(): Project {
  const p = newProject('Merge Café', '2d');
  p.example = 'mergecafe';
  p.settings.ui = { theme: 'candy', primary: '#E76F51', accent: '#FFE066', text: '#FFFFFF', panel: 'rgba(90,52,30,0.92)', radius: 18 };
  const itemArt = CHAINS.map((ch) => ch.items.map(([, id]) => packImage(id)));
  const faces = CUSTOMERS.map((id) => packImage(id));
  const bolt = packArt('lightning');
  p.assets = [...itemArt.flat().map((a) => a.asset), ...faces.map((a) => a.asset), bolt];
  p.variables = [
    newVariable('level', 1, true), newVariable('cafe', '', true), newVariable('progress', '{}', true), newVariable('totalStars', 0),
    newVariable('goal', 4), newVariable('served', 0), newVariable('timeLeft', 0), newVariable('energy', ENERGY.max), newVariable('energyMax', ENERGY.max),
    newVariable('refillIn', ''), newVariable('coins', 0), newVariable('won', false), newVariable('canNext', false),
    newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
  ];

  const script = newScript('Café', 'developer', MERGE_CAFE_SOURCE);
  script.steps = [
    'Load the saved café (board, energy, coins) or set up a new one; energy that refilled while closed is added. New chains open on day 3 and 5.',
    'Tap a generator: one energy, a first item of its chain lands in the nearest free cell. Energy refills one point every 15 s.',
    'Drag an item onto its twin to merge it into the next one of the chain; merging next to a crate opens it. Drag onto an empty cell to move, onto another item to swap, into the bin to sell.',
    'Three customers want items: drag a matching item onto their card. A served customer pays coins and the next one comes in.',
    'Serve the day\'s goal before closing time: stars by how fast. Everything is saved after every move.',
  ];
  script.settings = [{ key: 'seed', label: 'Random seed (0 = new every day)', value: 0, min: 0, max: 99999, step: 1 }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Café HUD', 'hud');
  hud.elements = [
    // One row only at the top: the customers stand right below it on a small phone.
    el({ type: 'text', text: 'Day {level} 🙂{served}/{goal}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '⚡ {energy}/{energyMax}', anchor: 'top', align: 'center', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'right', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'button', text: `⚡+${ENERGY.buyAmount} · ${ENERGY.buyCost}🪙`, anchor: 'bottom', align: 'left', color: '#E76F51', actions: [act('callScript', { target: 'Café', method: 'buyEnergy' })] }),
    el({ type: 'text', text: '🪙 {coins}', anchor: 'bottom', align: 'right', size: 'normal', color: '#FFE066' }),
    el({ type: 'text', text: '⚡ {refillIn}', anchor: 'bottom', align: 'right', size: 'small', color: '#F6E7D8' }),
  ];
  const pause = endlessPause(COLORS, [el({ type: 'text', text: 'Day {level} · {served}/{goal} served', anchor: 'center', color: '#FFE066' })]);
  const results = newScreen('Results', 'overlay');
  results.pausesGame = false;
  results.background = COLORS.panel;
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: COLORS.gold, showWhen: { name: 'won', op: 'eq', value: true } }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: COLORS.accent }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: COLORS.dim }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Next day ▶', anchor: 'center', size: 'big', showWhen: { name: 'canNext', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('addVar', { name: 'level', value: 1 }), act('save'), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Try the day again', anchor: 'center', size: 'big', showWhen: { name: 'canNext', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const menuScreen = startScreen({
    title: 'MERGE CAFÉ', tagline: 'Merge it, serve it, smile!', c: COLORS,
    howTo: ['Tap a generator for an item (uses ⚡ energy)', 'Drag twins together to make the next item', 'Drag finished items onto a customer\'s card'],
    play: { label: 'Open the café', scene: 'Play' }, best: 'Day {level} · ★ {totalStars}',
  });
  p.screens = [hud, pause, results, menuScreen];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, POST);
  play.about = 'The café: customers at the counter on top, the 7 × 9 merge board below, the bin at the bottom right. The Café script runs everything from the hidden templates.';
  play.hud = [hud.id];
  const W = BOARD.cols * BOARD.cell, H = BOARD.rows * BOARD.cell;
  const scenery: SceneObject[] = [
    quad('Wall', [0, 7, -3], 12, 10, '#F2C6B4', { ignoreTaps: true, about: 'The café wall behind the counter.' }),
    quad('Floor', [0, -4.5, -3], 12, 16, C.floor, { ignoreTaps: true }),
    quad('Counter', [0, 2.9, -2], 12, 0.5, C.counter, { ignoreTaps: true, about: 'The counter the customers stand at.' }),
    quad('Counter top', [0, 3.2, -1.9], 12, 0.16, C.counterTop, { ignoreTaps: true }),
    quad('Board frame', [BOARD.cx, BOARD.cy, -1], W + 0.3, H + 0.3, C.board, { ignoreTaps: true, about: 'The merge board.' }),
  ];
  for (let i = 0; i < 6; i++) scenery.push(quad(`Awning ${i + 1}`, [-5 + i * 2, 8.8, -2.5], 1, 3.4, i % 2 ? '#FFFFFF' : '#E76F51', { ignoreTaps: true }));
  for (let r = 0; r < BOARD.rows; r++) for (let c = 0; c < BOARD.cols; c++) {
    scenery.push(quad(`Cell ${c + 1}-${r + 1}`, [BOARD.cx + (c - 3) * BOARD.cell, BOARD.cy + (4 - r) * BOARD.cell, -0.9], BOARD.cell - 0.05, BOARD.cell - 0.05, (r + c) % 2 ? C.cellB : C.cellA, { ignoreTaps: true, batch: true }));
  }
  CARDS.xs.forEach((x, i) => {
    scenery.push(
      quad(`Card ${i + 1}`, [x, CARDS.y, 0], CARDS.w, CARDS.h, C.card, { ignoreTaps: true, about: 'A customer\'s order card: drop the items it shows here.' }),
      quad(`Card ${i + 1} edge`, [x + 0.05, CARDS.y - 0.07, -0.05], CARDS.w + 0.08, CARDS.h + 0.08, C.cardEdge, { ignoreTaps: true }),
    );
  });
  const bin = quad('Bin', [BIN.x, BIN.y, 0], 1.2, 1.0, '#454C5E', { about: 'Drop an item here to sell it for a coin or two.' });
  const binLid = quad('Bin lid', [0, 0.52, 0.01], 1.35, 0.18, '#2F3544', { parent: bin.id });
  const binLabel = newObject('text', 'Bin label', [0, -0.05, 0.02]);
  binLabel.text = { text: 'SELL', size: 0.46, color: '#FFFFFF', align: 'center' };
  binLabel.parent = bin.id;

  const templates: SceneObject[] = [];
  CHAINS.forEach((ch, ci) => {
    ch.items.forEach(([name], li) => {
      const t = template(fitPicture(`Item ${ci + 1}-${li + 1}`, itemArt[ci][li], [0, 0, 0], 0.62 + li * 0.035), `Template: ${name.toLowerCase()} (${ch.name.toLowerCase()} chain, ${li + 1} of ${ch.items.length}).`);
      templates.push(t, quad(`Item ${ci + 1}-${li + 1} tile`, [0, 0, -0.05], BOARD.cell - 0.12, BOARD.cell - 0.12, ch.light, { parent: t.id }));
      if (li === ch.items.length - 1) templates.push(quad(`Item ${ci + 1}-${li + 1} glow`, [0, 0, -0.06], BOARD.cell - 0.06, BOARD.cell - 0.06, '#FFD166', { parent: t.id }));
    });
    const g = template(quad(`Gen ${ci + 1}`, [0, 0, 0], BOARD.cell - 0.08, BOARD.cell - 0.08, ch.color), `Template: the ${ch.gen.toLowerCase()} generator. Tap it for a ${ch.items[0][0].toLowerCase()} (one energy).`);
    templates.push(g,
      fitPicture(`Gen ${ci + 1} icon`, itemArt[ci][Math.min(2, ch.items.length - 1)], [0, 0.04, 0.02], 0.6, { parent: g.id }),
      fitPicture(`Gen ${ci + 1} bolt`, { asset: bolt, aspect: 95 / 128 }, [0.3, -0.3, 0.03], 0.3, { parent: g.id }));
  });
  const crate = template(quad('Crate', [0, 0, 0], BOARD.cell - 0.1, BOARD.cell - 0.1, C.crate), 'Template: a wooden crate; merging next to it opens it and frees what is inside.');
  templates.push(crate,
    quad('Crate plank 1', [0, 0, 0.01], BOARD.cell - 0.1, 0.12, C.crateDark, { parent: crate.id, rot: 45 }),
    quad('Crate plank 2', [0, 0, 0.01], BOARD.cell - 0.1, 0.12, C.crateDark, { parent: crate.id, rot: -45 }));
  faces.forEach((f, i) => templates.push(template(fitPicture(`Customer ${i + 1}`, f, [0, 0, 0], 1.05), 'Template: a customer at the counter.')));
  const tick = template(newObject('text', 'Tick', [0, 0, 0]), 'Template: the tick on a served item.');
  tick.text = { text: '✓', size: 0.5, color: '#2BA84A', align: 'center' };
  const reward = template(newObject('text', 'Reward label', [0, 0, 0]), 'Template: what the customer pays.');
  reward.text = { text: '+0', size: 0.52, color: C.ink, align: 'center' };
  templates.push(tick, reward);
  const ctrl = newObject('group', 'Café', [0, 0, 0]);
  ctrl.about = 'Runs the café: the Café script. The energy button calls its buyEnergy.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  play.objects.push(...scenery, bin, binLid, binLabel, ...templates, ctrl);
  play.rules = [
    rule('Save the café', 'progress', [when('varChanged', { name: 'cafe' })], [act('save')], 'The café (board, energy, coins) is saved after every move.'),
    rule('Last seconds', 'day', [when('varCompare', { name: 'timeLeft', op: 'lte', value: 15 }), when('varCompare', { name: 'timeLeft', op: 'gt', value: 0 })], [act('postPulse', { vignette: 0.35, seconds: 0.6 })], 'Fifteen seconds to closing: the edges darken.'),
  ];

  // ---- menu: a café front with a few goods bobbing ----
  const menu = flatScene('Menu', C.bg, ORTHO, POST);
  menu.about = 'The title: the café counter with goods and a customer.';
  menu.hud = [menuScreen.id];
  const mobj: SceneObject[] = [
    quad('Wall', [0, 2, -3], 12, 14, '#F2C6B4', { ignoreTaps: true }),
    quad('Counter', [0, -1.6, -2], 12, 1.4, C.counter, { ignoreTaps: true }),
    quad('Counter top', [0, -0.85, -1.9], 12, 0.2, C.counterTop, { ignoreTaps: true }),
  ];
  for (let i = 0; i < 6; i++) mobj.push(quad(`Awning ${i + 1}`, [-5 + i * 2, 7.6, -2.5], 1, 2, i % 2 ? '#FFFFFF' : '#E76F51', { ignoreTaps: true }));
  const showcase: Array<[number, number, number, number]> = [[1, 3, -2.2, 0.0], [0, 5, -0.7, 0.1], [1, 1, 0.8, -0.05], [0, 3, 2.3, 0.05], [2, 2, -1.5, 1.6], [3, 2, 1.6, 1.7]];
  showcase.forEach(([c, l, x, y], k) => {
    const pic = fitPicture(`Menu item ${k + 1}`, itemArt[c][l], [x, y + 0.2, 0], 1.0 + l * 0.06, { ignoreTaps: true });
    pic.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 0.7 + k * 0.1 })];
    mobj.push(pic);
  });
  const host = fitPicture('Menu customer', faces[0], [0, 3.4, -0.5], 1.8, { ignoreTaps: true });
  host.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.1, speed: 1.2 })];
  mobj.push(host);
  menu.objects.push(...mobj);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
