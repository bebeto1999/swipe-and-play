/**
 * Burger Stack: a burger counter in ten days. A customer walks up with an order bubble (bun, patty,
 * cheese, lettuce, tomato... from the bottom up); tap the ingredient bins to stack the burger on the
 * plate, put patties on the grill and take them off when they are browned (raw is pink, too long
 * turns them dark, then black), and tap SERVE before the customer's patience runs out. The pay is
 * the burger's price, plus a tip for speed and for perfectly grilled patties; a burger that is a bit
 * off is accepted without a tip, a wrong one (or a long wait) loses a heart. Three hearts a day.
 * Every day brings more customers, bigger burgers and new ingredients; coins buy kitchen upgrades
 * between days (a hotter grill, comfier chairs for more patience, a tip jar).
 *
 * Built like the other examples: the customer, counter, grill, bins and buttons are scene objects,
 * the ingredient layers are hidden templates the play script spawns, the level grid / stars / results
 * come from the shared level kit, the kitchen (upgrades) and HUD are screens. The rules of a day are a
 * plain simulation (BURGER_CORE) that the tests also run with a bot.
 */
import { newBehaviour, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { MEDALS_JS, levelGrid, levelSelectRunner, levelSelectScript, progressVariables, resultsScreen, saveRule } from '../levelkit';
import { act, el, flat2d, group, hidden, label, oval, packImage, pauseOverlay, pauseButton, rect, rule, when } from './simkit';

// ---------- the rules of a day (no engine calls; the tests run this too) ----------

export interface BurgerDay { customers: number; extras: number; patties: [number, number]; items: string[]; patience: number }

export const BURGER_DAYS: BurgerDay[] = [
  { customers: 4, extras: 1, patties: [1, 1], items: ['cheese', 'lettuce'], patience: 45 },
  { customers: 5, extras: 2, patties: [1, 1], items: ['cheese', 'lettuce'], patience: 42 },
  { customers: 5, extras: 2, patties: [1, 2], items: ['cheese', 'lettuce', 'tomato'], patience: 40 },
  { customers: 6, extras: 3, patties: [1, 2], items: ['cheese', 'lettuce', 'tomato'], patience: 40 },
  { customers: 6, extras: 3, patties: [2, 2], items: ['cheese', 'lettuce', 'tomato', 'onion'], patience: 38 },
  { customers: 7, extras: 3, patties: [1, 2], items: ['cheese', 'lettuce', 'tomato', 'onion'], patience: 36 },
  { customers: 7, extras: 4, patties: [1, 2], items: ['cheese', 'lettuce', 'tomato', 'onion', 'sauce'], patience: 36 },
  { customers: 8, extras: 4, patties: [2, 2], items: ['cheese', 'lettuce', 'tomato', 'onion', 'sauce'], patience: 34 },
  { customers: 8, extras: 5, patties: [1, 3], items: ['cheese', 'lettuce', 'tomato', 'onion', 'sauce'], patience: 33 },
  { customers: 9, extras: 5, patties: [2, 3], items: ['cheese', 'lettuce', 'tomato', 'onion', 'sauce'], patience: 32 },
];
export const BURGER_NAMES = ['Opening Day', 'Lunch Line', 'Tomato Tuesday', 'Busy Bees', 'Double Trouble', 'Onion Rings', 'Saucy', 'Rush Hour', 'Towering', 'Grand Grill'];

export const BURGER_CORE = `// ---- Burger Stack core: orders, the grill, serving and pay ----
const DAYS = ${JSON.stringify(BURGER_DAYS)};
const PRICE = { bun: 1, top: 1, patty: 3, cheese: 1, lettuce: 1, tomato: 1, onion: 1, sauce: 1 };
const BINS = ["bun", "top", "patty", "cheese", "lettuce", "tomato", "onion", "sauce"];
const SLOTS = 3, COOK = 1 / 6, MAX_STACK = 12;
const UP_COST = [30, 70, 140];

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
/** The day an ingredient first shows up in orders (bun, top and patty from day 1). */
function unlockDay(k) { if (k === "bun" || k === "top" || k === "patty") return 1; for (let i = 0; i < DAYS.length; i++) if (DAYS[i].items.indexOf(k) >= 0) return i + 1; return 99; }
function makeOrder(level, k) {
  const D = DAYS[level - 1], r = rng(level * 7919 + k * 104729 + 17);
  const nP = D.patties[0] + Math.floor(r() * (D.patties[1] - D.patties[0] + 1));
  const nE = 1 + Math.floor(r() * D.extras);
  const mid = [];
  for (let i = 0; i < nP; i++) mid.push("patty");
  for (let i = 0; i < nE; i++) {
    let it = D.items[Math.floor(r() * D.items.length)];
    if (mid.length && mid[mid.length - 1] === it) it = D.items[(D.items.indexOf(it) + 1) % D.items.length];
    mid.push(it);
  }
  // Shuffle the middle, but a patty always sits on the bottom bun.
  for (let i = mid.length - 1; i > 1; i--) { const j = 1 + Math.floor(r() * i); const t = mid[i]; mid[i] = mid[j]; mid[j] = t; }
  return ["bun"].concat(mid, ["top"]);
}
function priceOf(order) { let p = 0; for (const k of order) p += PRICE[k] || 0; return p; }
function quality(c) { return c < 0.5 ? "raw" : c < 0.9 ? "good" : c < 1.25 ? "over" : "burnt"; }
function upgrades(u) { u = u || {}; return { grill: Math.max(0, Math.min(3, u.grill | 0)), patience: Math.max(0, Math.min(3, u.patience | 0)), tips: Math.max(0, Math.min(3, u.tips | 0)) }; }
function maxTip(order, tipMult) { let n = 0; for (const k of order) if (k === "patty") n++; return Math.round(priceOf(order) * 0.8 * tipMult) + n; }

function newDay(level, up) {
  level = Math.max(1, Math.min(DAYS.length, level | 0));
  up = upgrades(up);
  const D = DAYS[level - 1];
  const orders = [];
  for (let k = 0; k < D.customers; k++) orders.push(makeOrder(level, k));
  const tipMult = 1 + 0.25 * up.tips;
  let max = 0;
  for (const o of orders) max += priceOf(o) + maxTip(o, tipMult);
  return {
    level, D, up, cook: COOK * (1 + 0.25 * up.grill), patienceMax: D.patience * (1 + 0.15 * up.patience), tipMult,
    orders, idx: -1, cust: null, wait: 1.2, stack: [], grill: [null, null, null], earned: 0, tips: 0, hearts: 3,
    served: 0, perfect: 0, angry: 0, t: 0, over: false, won: false, max, events: [],
  };
}

function isOpen(st, k) { return unlockDay(k) <= st.level; }

function stepDay(st, dt) {
  if (st.over) return;
  st.t += dt;
  for (let i = 0; i < SLOTS; i++) {
    const g = st.grill[i];
    if (!g) continue;
    const before = quality(g.c);
    g.c += st.cook * dt;
    const now = quality(g.c);
    if (now !== before) st.events.push({ e: "patty", slot: i, q: now });
  }
  if (!st.cust) {
    st.wait -= dt;
    if (st.wait > 0) return;
    st.idx++;
    if (st.idx >= st.orders.length) { st.over = true; st.won = st.hearts > 0; st.events.push({ e: "done" }); return; }
    st.cust = { k: st.idx, order: st.orders[st.idx], patience: st.patienceMax, max: st.patienceMax };
    st.events.push({ e: "arrive", k: st.idx });
    return;
  }
  st.cust.patience -= dt;
  if (st.cust.patience <= 0) {
    st.hearts--; st.angry++;
    st.events.push({ e: "angry", k: st.cust.k, timeout: true });
    st.cust = null; st.wait = 1.4; st.stack = [];
    if (st.hearts <= 0) { st.over = true; st.won = false; st.events.push({ e: "closed" }); }
  }
}

/** Tap on a bin: an ingredient on the stack (a patty goes on the grill). */
function addItem(st, k) {
  if (st.over || BINS.indexOf(k) < 0) return false;
  if (!isOpen(st, k)) { st.events.push({ e: "locked", k }); return false; }
  if (k === "patty") {
    const i = st.grill.indexOf(null);
    if (i < 0) { st.events.push({ e: "grillFull" }); return false; }
    st.grill[i] = { c: 0 };
    st.events.push({ e: "grill", slot: i });
    return true;
  }
  if (st.stack.length >= MAX_STACK) { st.events.push({ e: "full" }); return false; }
  st.stack.push({ k });
  st.events.push({ e: "add", k });
  return true;
}
/** Tap on a patty on the grill: onto the burger, done or not. */
function takePatty(st, slot) {
  const g = st.grill[slot];
  if (st.over || !g || st.stack.length >= MAX_STACK) return false;
  st.grill[slot] = null;
  const q = quality(g.c);
  st.stack.push({ k: "patty", q });
  st.events.push({ e: "add", k: "patty", q });
  return true;
}
function trash(st) { if (!st.stack.length) return false; st.stack = []; st.events.push({ e: "trash" }); return true; }

/** How close the stack is to the order: 1 = exactly right (raw or burnt patties never count). */
function accuracy(stack, order) {
  const L = Math.max(stack.length, order.length);
  let m = 0;
  for (let i = 0; i < Math.min(stack.length, order.length); i++) {
    const s = stack[i];
    if (s.k === order[i] && (s.k !== "patty" || (s.q !== "raw" && s.q !== "burnt"))) m++;
  }
  return L ? m / L : 0;
}

function serve(st) {
  if (st.over || !st.cust || !st.stack.length) return null;
  const c = st.cust, acc = accuracy(st.stack, c.order), base = priceOf(c.order);
  let pay = 0, tip = 0, mood;
  if (acc >= 0.999) {
    let good = 0;
    for (const s of st.stack) if (s.k === "patty" && s.q === "good") good++;
    pay = base;
    tip = Math.round(base * 0.8 * Math.max(0, c.patience / c.max) * st.tipMult) + good;
    mood = "happy";
    if (good === st.stack.filter((s) => s.k === "patty").length) st.perfect++;
  } else if (acc >= 0.7) { pay = Math.max(1, Math.round(base * acc)); mood = "meh"; }
  else { mood = "angry"; st.hearts--; st.angry++; }
  st.earned += pay + tip; st.tips += tip;
  if (mood !== "angry") st.served++;
  const ev = { e: "serve", k: c.k, pay, tip, acc, mood };
  st.events.push(ev);
  st.stack = []; st.cust = null; st.wait = 1.1;
  if (st.hearts <= 0) { st.over = true; st.won = false; st.events.push({ e: "closed" }); }
  return ev;
}

/** Stars: 1 for getting through the day, 2 for 60% of the best possible pay, 3 for 80% with nobody angry. */
function starsFor(st) {
  if (!st.won) return 0;
  const f = st.max ? st.earned / st.max : 0;
  return f >= 0.8 && st.angry === 0 ? 3 : f >= 0.6 ? 2 : 1;
}

/** A tidy cook (the tests' bot and the title-screen demo): what to tap next, or null to wait. */
function autoAct(st) {
  if (st.over || !st.cust) return null;
  const order = st.cust.order, stack = st.stack;
  for (let i = 0; i < stack.length; i++) {
    const s = stack[i];
    if (i >= order.length || s.k !== order[i] || (s.k === "patty" && (s.q === "raw" || s.q === "burnt"))) return { a: "trash" };
  }
  if (stack.length === order.length) return { a: "serve" };
  let need = 0;
  for (let i = stack.length; i < order.length; i++) if (order[i] === "patty") need++;
  let onGrill = 0;
  for (const g of st.grill) if (g && quality(g.c) !== "burnt") onGrill++;
  const next = order[stack.length];
  if (next === "patty") {
    let best = -1;
    for (let i = 0; i < SLOTS; i++) { const g = st.grill[i]; if (g && quality(g.c) === "good" && (best < 0 || g.c > st.grill[best].c)) best = i; }
    if (best >= 0) return { a: "take", slot: best };
    if (onGrill < need && st.grill.indexOf(null) >= 0) return { a: "add", k: "patty" };
    // A burnt one blocks a slot: throw it on (and in the bin) only if the grill is full.
    for (let i = 0; i < SLOTS; i++) { const g = st.grill[i]; if (g && quality(g.c) === "burnt" && st.grill.indexOf(null) < 0) return { a: "take", slot: i }; }
    return null;
  }
  if (onGrill < need && st.grill.indexOf(null) >= 0) return { a: "add", k: "patty" };
  return { a: "add", k: next };
}
function doAct(st, a) {
  if (!a) return false;
  if (a.a === "add") return addItem(st, a.k);
  if (a.a === "take") return takePatty(st, a.slot);
  if (a.a === "serve") return !!serve(st);
  if (a.a === "trash") return trash(st);
  return false;
}
`;

// ---------- the play scene ----------

/** Where things are in the kitchen (world metres; the 2D camera shows y -9.6..9.6). */
export const BURGER_LAYOUT = {
  plate: [-1.5, -1.25] as [number, number],
  grill: { x: 2.55, ys: [0.75, -0.55, -1.85], w: 1.9, h: 0.9 },
  serve: { x: -1.5, y: -2.85, w: 3.0, h: 1.0 },
  bin: { x: 0.95, y: -2.85, w: 1.5, h: 1.0 },
  bins: { xs: [-3.25, -1.08, 1.08, 3.25], ys: [-4.75, -6.85], w: 2.0, h: 1.85 },
  customer: [-2.35, 4.1] as [number, number],
  bubble: [1.75, 4.55] as [number, number],
};

export const BURGER_PLAY_SOURCE = BURGER_CORE + MEDALS_JS + `
// ---- the play scene: drawing, taps, juice ----
const L = ${JSON.stringify(BURGER_LAYOUT)};
const H = { bun: 0.45, top: 0.9, patty: 0.42, cheese: 0.16, lettuce: 0.24, tomato: 0.22, onion: 0.2, sauce: 0.12 };
const LAYER = { bun: "Layer bun", top: "Layer top", patty: "Layer patty", cheese: "Layer cheese", lettuce: "Layer lettuce", tomato: "Layer tomato", onion: "Layer onion", sauce: "Layer sauce" };
const PATTY = { raw: "#E58C8A", good: "#7A4523", over: "#4A2A16", burnt: "#1B1512" };
const SHIRTS = ["#3D8BFF", "#FF6B6B", "#7ED957", "#B97CFF", "#FFB23F", "#2EC4B6", "#FF7EB6"];
const HAIR = ["#3B2A1E", "#E8B04A", "#1E1E1E", "#B5562C", "#7A7A7A", "#5B3A8E"];
const SKIN = ["#F1C7A5", "#D9A27B", "#A8704B", "#7A4E33", "#F6D2B8"];
const DAY_NAMES = ${JSON.stringify(BURGER_NAMES)};
const NAMES = { bun: "Bun", top: "Top bun", patty: "Patty", cheese: "Cheese", lettuce: "Lettuce", tomato: "Tomato", onion: "Onion", sauce: "Sauce" };
// In a game feed a run is the first three days, straight into the shop (no kitchen upgrades between days).
const FEED_DAYS = 3;

function readKitchen(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("kitchen") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  return { coins: Math.max(0, Number(d.coins) || 0), grill: d.grill | 0, patience: d.patience | 0, tips: d.tips | 0, best: Array.isArray(d.best) ? d.best : [] };
}
function writeKitchen(game, k) { game.set("kitchen", JSON.stringify(k)); saveNow(game); }
function costLine(lv) { return lv >= 3 ? "MAX" : "$" + UP_COST[lv]; }
function kitchenVars(self, game) {
  const k = self.kitchen;
  game.set("coins", k.coins);
  game.set("upGrill", "Hotter grill · Lv " + k.grill + " · " + costLine(k.grill));
  game.set("upPatience", "Comfy chairs · Lv " + k.patience + " · " + costLine(k.patience));
  game.set("upTips", "Tip jar · Lv " + k.tips + " · " + costLine(k.tips));
}

/** Where a tap lands (world point): a bin, a grill slot, serve or the trash. */
function hitTest(p) {
  const x = p[0], y = p[1];
  const inBox = (cx, cy, w, h) => Math.abs(x - cx) <= w / 2 && Math.abs(y - cy) <= h / 2;
  if (inBox(L.serve.x, L.serve.y, L.serve.w, L.serve.h)) return { a: "serve" };
  if (inBox(L.bin.x, L.bin.y, L.bin.w, L.bin.h)) return { a: "trash" };
  for (let i = 0; i < 3; i++) if (inBox(L.grill.x, L.grill.ys[i], L.grill.w + 0.3, L.grill.h + 0.25)) return { a: "take", slot: i };
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) if (inBox(L.bins.xs[c], L.bins.ys[r], L.bins.w, L.bins.h)) return { a: "add", k: BINS[r * 4 + c] };
  // The plate and the burger on it: serve.
  if (inBox(L.plate[0], L.plate[1] + 1.4, 3.2, 3.6)) return { a: "serve" };
  return null;
}
/** The centre of what a tap would hit (the tests and the demo press there). */
function spotOf(a) {
  if (a.a === "serve") return [L.serve.x, L.serve.y, 0];
  if (a.a === "trash") return [L.bin.x, L.bin.y, 0];
  if (a.a === "take") return [L.grill.x, L.grill.ys[a.slot], 0];
  const i = BINS.indexOf(a.k);
  return [L.bins.xs[i % 4], L.bins.ys[Math.floor(i / 4)], 0];
}

function drawStack(self, game) {
  for (const a of self.stackArt) a.destroy();
  self.stackArt = [];
  let y = L.plate[1] + 0.18;
  self.st.stack.forEach((s, i) => {
    const h = H[s.k];
    const a = game.spawn(LAYER[s.k], [L.plate[0], y + (s.k === "top" ? 0.35 : h / 2), 1 + i * 0.02]);
    if (a) { if (s.k === "patty") a.setColor(PATTY[s.q] || PATTY.good); self.stackArt.push(a); }
    y += h;
  });
  self.stackTop = y;
}
function dropNewest(self, game) {
  const a = self.stackArt[self.stackArt.length - 1];
  if (!a) return;
  const p = a.position;
  a.setPosition(p[0], p[1] + 1.2, p[2]);
  game.tween(a, { position: p }, 0.16, { ease: "in", then: () => { const s = a.scale; game.tween(a, { scale: [s[0] * 1.08, s[1] * 0.8, s[2]] }, 0.06, { then: () => game.tween(a, { scale: s }, 0.18, { ease: "back" }) }); } });
}
function drawOrder(self, game) {
  for (const a of self.orderArt) a.destroy();
  self.orderArt = [];
  const c = self.st.cust;
  if (!c) { if (self.bubble) self.bubble.hide(); if (self.bubbleTitle) self.bubbleTitle.hide(); if (self.next) self.next.hide(); return; }
  if (self.bubble) self.bubble.show();
  if (self.bubbleTitle) self.bubbleTitle.show();
  const s = 0.55;
  let y = L.bubble[1] - 1.75;
  self.orderYs = [];
  c.order.forEach((k, i) => {
    const h = H[k] * s;
    const a = game.spawn(LAYER[k], [L.bubble[0], y + (k === "top" ? 0.35 * s : h / 2), 3 + i * 0.02]);
    if (a) { a.setScale(s, s, 1); if (k === "patty") a.setColor(PATTY.good); self.orderArt.push(a); }
    self.orderYs.push(y + h / 2);
    y += h + 0.06;
  });
}
function pointNext(self, game) {
  const c = self.st.cust;
  if (!self.next) return;
  if (!c || self.st.stack.length >= c.order.length) { self.next.hide(); return; }
  self.next.show();
  const y = self.orderYs[self.st.stack.length] || L.bubble[1];
  self.next.setPosition(L.bubble[0] - 1.25, y, 3.5);
  self.next.setText("▶ " + NAMES[c.order[self.st.stack.length]]);
}
function dressCustomer(self, game, k) {
  const r = rng(self.st.level * 31 + k * 7 + 3);
  const set = (n, col) => { const a = game.find("Customer " + n); if (a) a.setColor(col); };
  set("body", SHIRTS[Math.floor(r() * SHIRTS.length)]);
  set("hair", HAIR[Math.floor(r() * HAIR.length)]);
  const skin = SKIN[Math.floor(r() * SKIN.length)];
  set("head", skin); set("ear L", skin); set("ear R", skin);
  mood(self, game, "wait");
}
function mood(self, game, m) {
  const mouth = game.find("Customer mouth");
  if (mouth) { mouth.setColor(m === "happy" ? "#C2384B" : m === "angry" ? "#3A1F1F" : "#7A3B3B"); mouth.setScale(m === "happy" ? 0.55 : 0.4, m === "happy" ? 0.22 : m === "angry" ? 0.08 : 0.1, 0.05); }
}
function moveCustomer(self, game, x, seconds, then) {
  self.custParts.forEach((a, i) => { const h = self.custHome[i]; game.tween(a, { position: [h[0] + x, h[1], h[2]] }, seconds, { ease: x === 0 ? "out" : "in", then: then && i === 0 ? then : undefined }); });
}
function drawGrill(self, game) {
  for (let i = 0; i < 3; i++) {
    const g = self.st.grill[i], a = self.grillArt[i];
    if (!a) continue;
    if (!g) { a.hide(); continue; }
    a.show();
    const q = quality(g.c);
    a.setColor(PATTY[q]);
  }
}
function dayInfo(self, game) {
  const lv = self.st.level, fresh = DAYS[lv - 1].items.filter((k) => lv > 1 && unlockDay(k) === lv);
  game.set("dayInfo", self.st.orders.length + " customers · " + Math.round(self.st.patienceMax) + " s patience" + (fresh.length ? " · new: " + NAMES[fresh[0]] : ""));
}
function heartsText(n) { return ["♡♡♡", "♥♡♡", "♥♥♡", "♥♥♥"][Math.max(0, Math.min(3, n))]; }

function react(self, game, ev) {
  const st = self.st;
  if (ev.e === "arrive") {
    dressCustomer(self, game, ev.k);
    self.custParts.forEach((a, i) => { const h = self.custHome[i]; a.setPosition(h[0] - 6, h[1], h[2]); });
    moveCustomer(self, game, 0, 0.55);
    drawOrder(self, game);
    game.set("custLine", "Customer " + (ev.k + 1) + " / " + st.orders.length);
    if (!self.demo) game.sound("pop", 0.5);
  } else if (ev.e === "add") {
    drawStack(self, game); dropNewest(self, game);
    if (!self.demo) game.sound(ev.k === "patty" ? "place" : "pop", 0.5);
    if (ev.k === "patty" && ev.q === "raw") game.popText("Still raw!", [L.plate[0], self.stackTop + 0.4, 5], { color: "#FFB3B3", size: 0.5 });
    if (ev.k === "patty" && ev.q === "burnt") game.popText("Burnt!", [L.plate[0], self.stackTop + 0.4, 5], { color: "#BBBBBB", size: 0.5 });
    const c = st.cust;
    if (c) {
      const i = st.stack.length - 1, s = st.stack[i];
      const ok = c.order[i] === s.k && !(s.k === "patty" && (s.q === "raw" || s.q === "burnt"));
      if (!ok && !self.demo) { game.sound("fail", 0.35); game.vibrate(20); }
    }
  } else if (ev.e === "grill") {
    if (!self.demo) game.sound("hit", 0.35);
    game.burst([L.grill.x, L.grill.ys[ev.slot], 2], { color: "#FFFFFF", color2: "#DDDDDD", count: 8, speed: 1.2, size: 0.12, gravity: -1 });
  } else if (ev.e === "patty") {
    const p = [L.grill.x, L.grill.ys[ev.slot] + 0.5, 4];
    if (ev.q === "good") { game.popText("Ready!", p, { color: "#FFE08A", size: 0.45 }); if (!self.demo) game.sound("coin", 0.25); }
    if (ev.q === "over") game.popText("Hurry!", p, { color: "#FFB067", size: 0.42 });
    if (ev.q === "burnt") { game.popText("Burnt!", p, { color: "#CCCCCC", size: 0.45 }); game.burst(p, { color: "#555555", color2: "#222222", count: 14, speed: 1.4, gravity: -1.5 }); }
  } else if (ev.e === "trash") {
    for (const a of self.stackArt) game.burst(a.position, { color: "#C9A27A", count: 4, speed: 2 });
    drawStack(self, game);
    if (!self.demo) game.sound("whoosh", 0.4);
  } else if (ev.e === "serve") {
    const at = [L.plate[0], 2.4, 5];
    if (ev.mood === "happy") {
      game.popText("+$" + (ev.pay + ev.tip), at, { color: "#FFE066", size: 0.8 });
      if (ev.tip > 0) game.wait(0.2, () => game.popText("tip $" + ev.tip, [at[0] + 1.6, at[1] - 0.5, 5], { color: "#9CFF9C", size: 0.5 }));
      game.burst(at, { color: "#FFD23F", color2: "#FFFFFF", count: 26, speed: 4, shape: "star" });
      if (!self.demo) { game.sound("coin", 0.7); game.wait(0.1, () => game.sound("cheer", 0.4)); }
      self.combo++;
      if (self.combo >= 2 && !self.demo) game.popText(self.combo + " happy in a row!", [0, 6.8, 5], { color: "#FFFFFF", size: 0.45 });
    } else if (ev.mood === "meh") {
      game.popText("Close enough · +$" + ev.pay, at, { color: "#FFE9B0", size: 0.55 });
      if (!self.demo) game.sound("point", 0.5);
      self.combo = 0;
    } else {
      game.popText("That's not my order!", at, { color: "#FF8A8A", size: 0.55 });
      if (!self.demo) { game.sound("fail", 0.7); game.shake(0.12, 0.3); game.vibrate(60); }
      self.combo = 0;
    }
    mood(self, game, ev.mood);
    for (const a of self.stackArt) game.tween(a, { position: [a.x - 7, a.y + 1.5, a.z] }, 0.45, { ease: "in" });
    const old = self.stackArt; self.stackArt = [];
    game.wait(0.5, () => { for (const a of old) a.destroy(); });
    game.wait(0.35, () => moveCustomer(self, game, -7, 0.5));
    drawOrder(self, game);
    game.set("cash", st.earned);
  } else if (ev.e === "angry") {
    mood(self, game, "angry");
    game.popText("Too slow!", [L.customer[0], L.customer[1] + 2.2, 5], { color: "#FF8A8A", size: 0.6 });
    if (!self.demo) { game.sound("fail", 0.6); game.shake(0.1, 0.25); }
    game.wait(0.3, () => moveCustomer(self, game, -7, 0.5));
    drawStack(self, game); drawOrder(self, game);
    self.combo = 0;
  } else if (ev.e === "locked") {
    if (!self.demo) { game.popText(NAMES[ev.k] + " opens on day " + unlockDay(ev.k), [0, -3.8, 6], { color: "#FFFFFF", size: 0.45 }); game.sound("fail", 0.3); }
  } else if (ev.e === "grillFull") {
    game.popText("Grill is full", [L.grill.x, 2, 6], { color: "#FFFFFF", size: 0.45 });
  }
  if (ev.e === "serve" || ev.e === "angry") game.set("hearts", heartsText(st.hearts));
}

function finish(self, game) {
  const st = self.st;
  self.ended = true;
  const stars = starsFor(st);
  const k = self.kitchen;
  k.coins += st.earned;
  if (st.won) { const old = Number(k.best[st.level - 1] || 0); if (st.earned > old) k.best[st.level - 1] = st.earned; }
  writeKitchen(game, k);
  if (st.won) recordStars(game, st.level, stars, DAYS.length);
  game.set("stars", stars); game.set("won", st.won); game.set("canNext", st.won && st.level < (game.feed.mode ? FEED_DAYS : DAYS.length));
  game.set("resultTitle", st.won ? (stars === 3 ? "Five-star kitchen!" : stars === 2 ? "Great day!" : "Day done!") : "Kitchen closed!");
  game.set("resultLine", "Earned $" + st.earned + " · tips $" + st.tips);
  game.set("resultLine2", st.served + " served · " + st.perfect + " perfect · " + st.angry + " upset · best $" + (k.best[st.level - 1] || 0));
  game.set("coins", k.coins);
  if (st.won) { game.sound("cheer", 0.8); game.burst([0, 2, 6], { color: "#FFD23F", color2: "#FF6B6B", count: 50, speed: 6, shape: "star" }); }
  else game.sound("over", 0.7);
  // In a game feed the Results screen never shows: the next day starts, or the run ends (settings.feed.results).
  game.wait(1.0, () => game.showScreen("Results"));
}

behaviour("Burger shop", {
  settings: { demo: false },
  start(me, game) {
    // The feed's preview card is the title demo on the play screen; a feed run opens the shop at once.
    const feed = game.feed.mode;
    if (feed === "preview") this.demo = true;
    const level = this.demo ? 3 : Math.max(1, Math.min(DAYS.length, Math.floor(Number(game.get("level") || 1))));
    this.kitchen = readKitchen(game);
    this.level = level;
    this.stackArt = []; this.orderArt = []; this.orderYs = []; this.combo = 0; this.acc = 0; this.ended = false; this.think = 0;
    this.custParts = ["body", "head", "hair", "ear L", "ear R", "eye L", "eye R", "mouth", "cheek L", "cheek R"].map((n) => game.find("Customer " + n)).filter(Boolean);
    this.grillArt = [0, 1, 2].map((i) => game.find("Grill patty " + (i + 1)));
    this.bubble = game.find("Order bubble"); this.bubbleTitle = game.find("Order title"); this.next = game.find("Next marker");
    this.fill = game.find("Patience fill");
    this.custHome = this.custParts.map((a) => a.position);
    for (const a of this.custParts) a.setPosition(a.x - 7, a.y, a.z);
    // Bins of ingredients not open yet are greyed out with the day they open.
    for (let i = 0; i < BINS.length; i++) {
      const k = BINS[i], open = unlockDay(k) <= level;
      const tile = game.find("Bin " + (i + 1)), lock = game.find("Bin " + (i + 1) + " lock");
      if (tile) tile.setColor(open ? "#FFF4DE" : "#9C8E7A");
      if (lock) { if (open) lock.hide(); else { lock.show(); lock.setText("Day " + unlockDay(k)); } }
      const icon = game.spawn(LAYER[k], [L.bins.xs[i % 4], L.bins.ys[Math.floor(i / 4)] + 0.25, 1]);
      if (icon) { icon.setScale(0.62, 0.62, 1); if (k === "patty") icon.setColor(PATTY.raw); if (!open) icon.setOpacity(0.35); }
    }
    this.st = newDay(level, this.kitchen);
    game.set("dayLine", "Day " + level + " · " + DAY_NAMES[level - 1]);
    game.set("hearts", heartsText(3)); game.set("cash", 0); game.set("custLine", "Customer 0 / " + this.st.orders.length);
    game.set("won", false); game.set("canNext", false); game.set("stars", 0); game.set("buy", ""); game.set("startDay", false);
    dayInfo(this, game);
    kitchenVars(this, game);
    this.phase = this.demo || feed ? "play" : "kitchen";
    if (!this.demo && !feed) game.showScreen("Kitchen");
    if (this.bubble) this.bubble.hide(); if (this.bubbleTitle) this.bubbleTitle.hide(); if (this.next) this.next.hide();
    drawGrill(this, game);
  },
  update(me, game, dt) {
    if (this.phase === "kitchen") {
      const buy = String(game.get("buy") || "");
      if (buy) {
        game.set("buy", "");
        const k = this.kitchen, lv = k[buy];
        if (["grill", "patience", "tips"].indexOf(buy) < 0) return;
        if (lv >= 3) game.sound("fail", 0.4);
        else if (k.coins < UP_COST[lv]) { game.sound("fail", 0.5); game.popText("Need $" + UP_COST[lv], [0, 0, 8], { color: "#FFFFFF", size: 0.6 }); }
        else {
          k.coins -= UP_COST[lv]; k[buy] = lv + 1;
          writeKitchen(game, k);
          this.st = newDay(this.level, k);
          dayInfo(this, game);
          kitchenVars(this, game);
          game.sound("coin", 0.7); game.burst([0, 0, 8], { color: "#FFD23F", count: 20, speed: 3, shape: "star" });
        }
      }
      if (game.get("startDay") === true) { game.set("startDay", false); game.hideScreen("Kitchen"); this.phase = "play"; game.sound("select", 0.6); }
      return;
    }
    if (this.ended) return;
    const st = this.st;
    if (this.demo) {
      this.think -= dt;
      if (this.think <= 0) { this.think = 0.55; doAct(st, autoAct(st)); }
      if (st.over) { this.st = newDay(this.level, this.kitchen); return; }
    }
    stepDay(st, Math.min(dt, 0.1));
    const evs = st.events; st.events = [];
    for (const ev of evs) react(this, game, ev);
    drawGrill(this, game);
    pointNext(this, game);
    if (this.fill) {
      const f = st.cust ? Math.max(0, st.cust.patience / st.cust.max) : 0;
      this.fill.setScale(Math.max(0.001, f), 1, 1);
      this.fill.setPosition(L.customer[0] - 1.2 + 1.2 * f, this.fill.y, this.fill.z);
      this.fill.setColor(f > 0.5 ? "#55D66B" : f > 0.25 ? "#FFB23F" : "#FF5A5A");
      if (st.cust && f < 0.25) mood(this, game, "angry");
    }
    if (st.over && !this.demo) finish(this, game);
  },
  on: {
    pointerDown(me, game, p) {
      if (this.phase !== "play" || this.ended || this.demo || !p || !p.world) return;
      const a = hitTest(p.world);
      if (!a) return;
      const ok = doAct(this.st, a);
      const evs = this.st.events; this.st.events = [];
      for (const ev of evs) react(this, game, ev);
      if (ok && a.a !== "serve") game.vibrate(8);
      if (!ok && a.a === "serve") game.popText(this.st.cust ? "Build the burger first" : "Wait for a customer", [L.serve.x, L.serve.y + 1, 6], { color: "#FFFFFF", size: 0.42 });
    },
  },
});
`;

// ---------- the scene ----------

const WALL = '#FFE3B8', INK = '#4A2B1A', WOOD = '#B8733E', WOOD_DARK = '#8A5229';
const POST: PostSettings = { enabled: true, bloom: 0.18, bloomThreshold: 0.85, vignette: 0.22, saturation: 1.1, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.1 };

/** The ingredient layer templates (their own origin is the layer's middle). */
function layerTemplates(): SceneObject[] {
  const out: SceneObject[] = [];
  const tpl = (name: string, about: string) => { const g = hidden(group(name), about); out.push(g); return g; };
  const bun = tpl('Layer bun', 'the bottom bun (0.45 m tall).');
  out.push(oval('Layer bun crust', [0, 0.04, 0], 2.3, 0.5, '#E9A54C', { parent: bun.id }), rect('Layer bun cut', [0, 0.12, 0.01], 2.15, 0.12, '#F6D49A', { parent: bun.id }));
  const top = tpl('Layer top', 'the top bun, a dome with sesame seeds.');
  out.push(oval('Layer top dome', [0, 0, 0], 2.45, 1.3, '#EDAA50', { parent: top.id }), rect('Layer top base', [0, -0.3, 0.01], 2.3, 0.2, '#D98E3A', { parent: top.id }),
    oval('Layer top shine', [-0.45, 0.32, 0.02], 0.9, 0.26, '#F7CB85', { parent: top.id }));
  for (const [x, y] of [[-0.6, 0.15], [0.1, 0.38], [0.6, 0.18], [-0.1, 0.05], [0.35, -0.05], [-0.85, -0.05]]) out.push(oval('Layer top seed', [x, y, 0.03], 0.16, 0.08, '#FFF3D6', { parent: top.id }));
  out.push(hidden(oval('Layer patty', [0, 0, 0], 2.25, 0.46, '#7A4523'), 'a patty on the burger (tinted by how well it is grilled).'));
  const cheese = tpl('Layer cheese', 'a cheese slice with two drips.');
  out.push(rect('Layer cheese slice', [0, 0, 0], 2.35, 0.14, '#FFC83D', { parent: cheese.id }), rect('Layer cheese drip 1', [-0.6, -0.1, 0], 0.26, 0.26, '#FFC83D', { parent: cheese.id, rot: 45 }), rect('Layer cheese drip 2', [0.55, -0.08, 0], 0.22, 0.22, '#FFC83D', { parent: cheese.id, rot: 45 }));
  const lettuce = tpl('Layer lettuce', 'a frilly lettuce leaf.');
  for (let i = 0; i < 5; i++) out.push(oval('Layer lettuce leaf', [-0.92 + i * 0.46, i % 2 ? 0.03 : -0.03, i * 0.001], 0.72, 0.3, i % 2 ? '#7ED957' : '#5DBB3F', { parent: lettuce.id }));
  const tomato = tpl('Layer tomato', 'two tomato slices.');
  for (const x of [-0.55, 0.55]) out.push(oval('Layer tomato slice', [x, 0, 0], 1.08, 0.24, '#E8473B', { parent: tomato.id }), oval('Layer tomato seeds', [x, 0.01, 0.01], 0.7, 0.1, '#F58B7E', { parent: tomato.id }));
  const onion = tpl('Layer onion', 'two onion rings.');
  for (const x of [-0.5, 0.5]) out.push(oval('Layer onion ring', [x, 0, 0], 1.0, 0.2, '#E9D7F0', { parent: onion.id }), oval('Layer onion hole', [x, 0, 0.01], 0.55, 0.07, '#B98ACB', { parent: onion.id }));
  out.push(hidden(oval('Layer sauce', [0, 0, 0], 2.2, 0.13, '#D9322B'), 'a squiggle of sauce.'));
  return out;
}

function kitchenObjects(): SceneObject[] {
  const L = BURGER_LAYOUT;
  const out: SceneObject[] = [];
  // Wall, tiles, a window with sky, a menu board.
  out.push(rect('Wall', [0, 2, -5], 12, 24, WALL, { about: 'The back wall of the burger shop.' }));
  for (let i = 0; i < 6; i++) out.push(rect('Wall stripe', [0, 9.3 - i * 0.18 - (i > 2 ? 0.5 : 0), -4.9], 12, 0.08, '#FFD08A', { batch: true }));
  out.push(rect('Window', [2.6, 7.0, -4.8], 2.6, 1.7, '#9BD8FF'), rect('Window frame', [2.6, 7.0, -4.85], 2.85, 1.95, WOOD_DARK), rect('Window bar', [2.6, 7.0, -4.75], 0.08, 1.7, WOOD_DARK));
  out.push(rect('Menu board', [-2.3, 7.05, -4.8], 2.6, 1.6, '#2E2A27'), label('Menu board text', 'BURGERS', [-2.3, 7.3, -4.7], 0.42, '#FFE9B0'), label('Menu board prices', 'from $5', [-2.3, 6.7, -4.7], 0.32, '#FFFFFF'));
  // The counter in front of the customer.
  out.push(rect('Counter top', [0, 2.55, 0.3], 9.2, 0.3, '#E7C9A0', { about: 'The counter the customer stands behind.' }), rect('Counter front', [0, 1.45, 0.25], 9.2, 1.95, WOOD), rect('Counter panel', [0, 1.45, 0.27], 8.4, 1.4, WOOD_DARK));
  // The kitchen floor and work top.
  out.push(rect('Work top', [0, -3.2, -1], 9.2, 9.0, '#F4E6D0'), rect('Work top edge', [0, 1.25, -0.9], 9.2, 0.12, '#D9C2A0'));
  out.push(rect('Floor', [0, -8.6, -0.8], 9.2, 2.6, '#C9B08E'));
  // Customer: body, head, hair, ears, eyes, cheeks, mouth (the play script colours and moves them).
  const [cx, cy] = L.customer;
  out.push(oval('Customer body', [cx, cy - 1.15, 0.05], 2.3, 2.6, '#3D8BFF'), oval('Customer ear L', [cx - 0.78, cy + 0.85, 0.06], 0.32, 0.4, '#F1C7A5'), oval('Customer ear R', [cx + 0.78, cy + 0.85, 0.06], 0.32, 0.4, '#F1C7A5'),
    oval('Customer head', [cx, cy + 0.85, 0.07], 1.6, 1.75, '#F1C7A5'), oval('Customer hair', [cx, cy + 1.55, 0.08], 1.65, 0.75, '#3B2A1E'),
    oval('Customer eye L', [cx - 0.32, cy + 0.95, 0.09], 0.17, 0.24, '#2A1E18'), oval('Customer eye R', [cx + 0.32, cy + 0.95, 0.09], 0.17, 0.24, '#2A1E18'),
    oval('Customer cheek L', [cx - 0.5, cy + 0.6, 0.085], 0.3, 0.16, '#FF9F9F'), oval('Customer cheek R', [cx + 0.5, cy + 0.6, 0.085], 0.3, 0.16, '#FF9F9F'),
    oval('Customer mouth', [cx, cy + 0.42, 0.09], 0.4, 0.1, '#7A3B3B'));
  // Patience bar on the counter.
  out.push(rect('Patience back', [cx, 1.95, 0.4], 2.5, 0.32, '#5A3420'), rect('Patience fill', [cx, 1.95, 0.45], 2.4, 0.22, '#55D66B', { about: 'How patient the customer still is (the play script shrinks it).' }));
  // The order bubble.
  const [bx, by] = L.bubble;
  out.push(rect('Order bubble', [bx, by, 2.5], 3.3, 4.6, '#FFFFFF', { about: 'The order: the burger the customer wants, from the bottom up.' }), rect('Order bubble tail', [bx - 1.6, by - 1.2, 2.45], 0.5, 0.5, '#FFFFFF', { rot: 45 }),
    label('Order title', 'ORDER', [bx, by + 1.95, 2.6], 0.36, INK), label('Next marker', '▶', [bx - 1.25, by, 3.5], 0.3, '#E8473B'));
  // The plate.
  const [px, py] = L.plate;
  out.push(oval('Plate rim', [px, py, 0.6], 3.2, 0.62, '#D9D9E3'), oval('Plate', [px, py + 0.03, 0.62], 2.8, 0.45, '#FFFFFF'));
  // The grill with three slots and a patty on each (shown while one is cooking).
  const g = L.grill;
  out.push(rect('Grill', [g.x, -0.55, 0.5], 2.45, 4.0, '#3B3B44', { about: 'The grill: tap a patty on it to put it on the burger.' }), rect('Grill rim', [g.x, -0.55, 0.45], 2.65, 4.2, '#24242A'), label('Grill label', 'GRILL', [g.x, 1.68, 0.6], 0.34, '#FFB067'));
  g.ys.forEach((y, i) => {
    out.push(rect(`Grill slot ${i + 1}`, [g.x, y, 0.55], g.w + 0.2, g.h, '#55555F'));
    for (let k = 0; k < 4; k++) out.push(rect('Grill bar', [g.x - 0.75 + k * 0.5, y, 0.56], 0.06, g.h - 0.1, '#2B2B31', { batch: true }));
    const pt = oval(`Grill patty ${i + 1}`, [g.x, y, 0.7], g.w, 0.62, '#E58C8A');
    pt.about = 'A patty cooking (coloured by the play script).';
    out.push(pt);
  });
  // Serve and bin buttons.
  out.push(rect('Serve button', [L.serve.x, L.serve.y, 0.6], L.serve.w, L.serve.h, '#3CC86A', { about: 'Tap to serve the burger.' }), rect('Serve button lip', [L.serve.x, L.serve.y - 0.1, 0.55], L.serve.w, L.serve.h, '#24924A'), label('Serve label', 'SERVE', [L.serve.x, L.serve.y, 0.7], 0.42, '#FFFFFF'));
  out.push(rect('Bin button', [L.bin.x, L.bin.y, 0.6], L.bin.w, L.bin.h, '#FF7A6B', { about: 'Tap to throw the burger away and start over.' }), rect('Bin button lip', [L.bin.x, L.bin.y - 0.1, 0.55], L.bin.w, L.bin.h, '#C84E42'), label('Bin label', 'BIN', [L.bin.x, L.bin.y, 0.7], 0.36, '#FFFFFF'));
  // Ingredient bins.
  const names = ['Bun', 'Top bun', 'Patty', 'Cheese', 'Lettuce', 'Tomato', 'Onion', 'Sauce'];
  names.forEach((n, i) => {
    const x = L.bins.xs[i % 4], y = L.bins.ys[Math.floor(i / 4)];
    out.push(rect(`Bin ${i + 1} edge`, [x, y - 0.08, 0.3], L.bins.w + 0.1, L.bins.h + 0.1, '#D9B98E'), rect(`Bin ${i + 1}`, [x, y, 0.35], L.bins.w, L.bins.h, '#FFF4DE', { about: `${n}: tap to add it (patties go on the grill).` }),
      label(`Bin ${i + 1} name`, n, [x, y - 0.62, 0.5], 0.3, INK), label(`Bin ${i + 1} lock`, '', [x, y + 0.2, 2], 0.36, '#FFFFFF'));
  });
  return out;
}

export function burgerStackProject(): Project {
  const p = newProject('Burger Stack', '2d');
  p.example = 'burgerstack';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'candy', primary: '#FF7A3D', accent: '#FFD23F', text: '#4A2B1A', panel: 'rgba(255,246,232,0.95)', radius: 18 };
  p.variables = [
    ...progressVariables(),
    newVariable('kitchen', '{}', true), newVariable('coins', 0), newVariable('cash', 0), newVariable('hearts', '♥♥♥'), newVariable('dayLine', ''), newVariable('custLine', ''),
    newVariable('dayInfo', ''), newVariable('upGrill', ''), newVariable('upPatience', ''), newVariable('upTips', ''), newVariable('buy', ''), newVariable('startDay', false),
    newVariable('resultLine', ''), newVariable('resultLine2', ''),
  ];

  const play = newScript('Burger shop', 'developer', BURGER_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Cook by itself (title screen)', value: false }];
  play.steps = [
    'Before the day: the kitchen screen shows the day, coins and three upgrades (hotter grill, comfy chairs for patience, tip jar).',
    'Customers come one at a time with an order bubble (from the bottom bun up); a patience bar shrinks.',
    'Tap a bin to stack that ingredient on the plate; a patty goes on the grill first: pink, then browned (ready), then dark, then burnt. Tap it to put it on the burger.',
    'SERVE: exactly right pays the price plus a tip for speed and perfect patties; nearly right pays without a tip; wrong, or too slow, loses a heart.',
    'After the last customer (or three hearts lost) the day ends: stars for the pay, coins kept for upgrades, the next day opens.',
  ];
  const picker = levelSelectScript(BURGER_DAYS.length, 'Play');
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Shop HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{dayLine}', anchor: 'top', align: 'left', size: 'small', color: INK }),
    el({ type: 'text', text: '$ {cash}', anchor: 'top', align: 'center', size: 'big', color: '#E06A1B' }),
    pauseButton(),
    el({ type: 'text', text: '{hearts}   ·   {custLine}', anchor: 'top', align: 'center', size: 'small', color: '#C8323F' }),
    el({ type: 'text', text: 'Tap bins to stack · grill patties till brown · SERVE', anchor: 'bottom', size: 'small', color: INK, showWhen: { name: 'level', op: 'lte', value: 2 } }),
  ];
  const kitchen = newScreen('Kitchen', 'overlay');
  kitchen.pausesGame = false;
  kitchen.background = 'rgba(74,43,26,0.55)';
  kitchen.elements = [
    el({ type: 'text', text: '{dayLine}', anchor: 'center', size: 'huge', color: '#4A2B1A' }),
    el({ type: 'text', text: '{dayInfo}', anchor: 'center', size: 'small', color: '#8A5A3C' }),
    el({ type: 'text', text: 'Coins: $ {coins}', anchor: 'center', size: 'big', color: '#E06A1B' }),
    el({ type: 'button', text: '{upGrill}', anchor: 'center', style: 'ghost', actions: [act('setVar', { name: 'buy', value: 'grill' })] }),
    el({ type: 'button', text: '{upPatience}', anchor: 'center', style: 'ghost', actions: [act('setVar', { name: 'buy', value: 'patience' })] }),
    el({ type: 'button', text: '{upTips}', anchor: 'center', style: 'ghost', actions: [act('setVar', { name: 'buy', value: 'tips' })] }),
    el({ type: 'button', text: 'Open the shop!', anchor: 'center', size: 'big', actions: [act('setVar', { name: 'startDay', value: true })] }),
  ];
  const pause = pauseOverlay('rgba(255,240,220,0.92)', 'Title', [el({ type: 'text', text: '{dayLine}', anchor: 'center', color: INK })]);
  pause.elements.splice(pause.elements.length - 1, 0, el({ type: 'button', text: 'Days', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Levels' })] }));
  const results = resultsScreen('rgba(255,240,220,0.94)', '#FFB300', '#D9C3A5', [
    el({ type: 'text', text: '{resultLine}', anchor: 'center', size: 'big', color: '#E06A1B' }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: INK }),
    el({ type: 'text', text: 'Coins: $ {coins}', anchor: 'center', size: 'small', color: '#B07A00' }),
  ]);
  results.elements.push(el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Title' })] }));
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'Burger', anchor: 'top', size: 'huge', color: '#FF7A3D' }),
    el({ type: 'text', text: 'Stack', anchor: 'top', size: 'huge', color: INK }),
    el({ type: 'text', text: 'Read the order, tap the bins to stack it, grill patties till they are brown and serve before the customer gets grumpy. Fast and perfect burgers earn tips.', anchor: 'bottom', size: 'small', color: INK }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {starsTotal} / 30', anchor: 'bottom', size: 'small', color: INK }),
  ];
  const levelsScreen = newScreen('Days screen', 'hud');
  levelsScreen.elements = [
    el({ type: 'button', text: '‹ Back', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'Days', anchor: 'top', align: 'center', size: 'big', color: INK }),
    el({ type: 'text', text: '★ {starsTotal}/30', anchor: 'top', align: 'right', color: '#B07A00' }),
    el({ type: 'text', text: 'Earn a star to open the next day', anchor: 'bottom', size: 'small', color: INK }),
  ];
  p.screens = [hud, kitchen, pause, results, titleScreen, levelsScreen];

  // ---- play ----
  const scene = flat2d('Play', WALL, 9.6, [0, 0], POST);
  scene.about = 'The burger counter: the Burger shop script (on the Shop group) runs the day, spawns the ingredient layers from the hidden templates and reads the taps.';
  scene.hud = [hud.id];
  const shop = group('Shop');
  shop.about = 'Runs the day: the Burger shop script.';
  shop.behaviours = [newBehaviour('script', play.id, play.name, { demo: false })];
  scene.objects.push(...kitchenObjects(), ...layerTemplates(), shop);
  scene.rules = [saveRule(), rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- title: the shop cooks by itself behind the title ----
  const title = flat2d('Title', WALL, 9.6, [0, 0], POST);
  title.about = 'The title: the kitchen cooks day 3 by itself (Burger shop, demo) behind the logo.';
  title.hud = [titleScreen.id];
  const tshop = group('Shop');
  tshop.behaviours = [newBehaviour('script', play.id, play.name, { demo: true })];
  title.objects.push(...kitchenObjects(), ...layerTemplates(), tshop);
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- days ----
  const levels = flat2d('Levels', '#FFE3B8', 8, [0, 0.4]);
  levels.about = 'Pick a day: ten tiles with their stars; a day opens when the one before has a star.';
  levels.hud = [levelsScreen.id];
  const star = packImage(p, 'items-star'), empty = packImage(p, 'interface-empty-star'), lock = packImage(p, 'interface-lock');
  const burgerArt = packImage(p, 'food-burger');
  const grid = levelGrid({ count: BURGER_DAYS.length, cols: 3, cell: 2.15, tile: 1.9, top: 4.6, panel: { color: '#FF7A3D' }, edge: '#FFFFFF', numberColor: '#FFFFFF', star, empty, lock });
  const deco = [rect('Days burger', [3.2, -6.6, -1], 1.6, 1.64, '#FFFFFF', { asset: burgerArt }), rect('Days floor', [0, -7.6, -2], 12, 3, '#E8C79A')];
  levels.objects.push(...deco, ...grid, levelSelectRunner(picker, BURGER_DAYS.length, 'Play'));
  levels.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];
  p.scenes = [title, levels, scene];
  p.start = title.id;
  return p;
}

