/**
 * Sunny Farm: a little farm that grows in real time. Pick a seed and swipe across the field to sow
 * it; crops (wheat, corn, carrots, tomatoes, strawberries) grow by the wall clock, even while the
 * game is closed, and a swipe over ripe plots harvests them (two for one). Feed the hens wheat for
 * eggs and the cows corn for milk, bake bread, cookies, pizza and cake in the bakery, and fill the
 * orders on the board: the truck drives them away and comes back with coins and XP. Levels open new
 * crops, the cow pen, recipes and more field; everything is saved.
 *
 * Engine feature: the wall clock (src/runtime/clock.ts): game.now() times the crops, ovens and the
 * truck, game.savedAt (when the farm was last saved) greets the player with what grew while they
 * were away, game.save() keeps the farm. Built like the other examples: soil plots, the coop, the barn, the bakery, the order
 * board and the truck are scene objects, item icons and plants are hidden templates the play
 * script spawns, screens show the HUD and the level-up card. The farm rules are a plain simulation
 * (FARM_CORE) the tests run with a bot farmer.
 */
import { newBehaviour, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { animSprite } from '../levelkit';
import { act, el, flat2d, group, hidden, label, oval, packImage, pauseOverlay, pauseButton, rect, rule, when } from './simkit';

// ---------- the farm rules (no engine calls; the tests run this too) ----------

export const FARM_DATA = {
  crops: [
    { id: 'wheat', name: 'Wheat', grow: 45, lvl: 1, seed: 1, xp: 1 },
    { id: 'corn', name: 'Corn', grow: 90, lvl: 2, seed: 2, xp: 2 },
    { id: 'carrot', name: 'Carrot', grow: 150, lvl: 3, seed: 3, xp: 3 },
    { id: 'tomato', name: 'Tomato', grow: 210, lvl: 4, seed: 4, xp: 4 },
    { id: 'strawberry', name: 'Strawberry', grow: 300, lvl: 5, seed: 5, xp: 5 },
  ],
  animals: [
    { id: 'coop', name: 'Hens', feed: 'wheat', feedN: 1, gives: 'egg', n: 3, time: 40, lvl: 1, xp: 2 },
    { id: 'pen', name: 'Cows', feed: 'corn', feedN: 1, gives: 'milk', n: 2, time: 70, lvl: 3, xp: 3 },
  ],
  recipes: [
    { id: 'bread', name: 'Bread', needs: { wheat: 3 }, time: 40, lvl: 2, xp: 4 },
    { id: 'cookies', name: 'Cookies', needs: { wheat: 2, egg: 2 }, time: 60, lvl: 3, xp: 6 },
    { id: 'pizza', name: 'Pizza', needs: { wheat: 2, tomato: 2, milk: 1 }, time: 90, lvl: 4, xp: 9 },
    { id: 'cake', name: 'Cake', needs: { wheat: 2, egg: 2, milk: 1, strawberry: 2 }, time: 120, lvl: 5, xp: 14 },
  ],
  values: { wheat: 2, corn: 4, carrot: 6, tomato: 8, strawberry: 10, egg: 5, milk: 8, bread: 14, cookies: 18, pizza: 36, cake: 60 } as Record<string, number>,
  /** XP needed for each farm level (level 1 at 0). */
  levels: [0, 15, 60, 180, 450, 1000, 1900, 3200, 5000, 7500],
  truck: 12,
};

export const FARM_CORE = `// ---- Sunny Farm core: plots, animals, bakery, orders, levels (times are wall-clock seconds) ----
const DATA = ${JSON.stringify(FARM_DATA)};
const CROPS = DATA.crops, ANIMALS = DATA.animals, RECIPES = DATA.recipes, VALUES = DATA.values, LEVELS = DATA.levels;
const PLOTS = 12, ORDER_WAIT = 600;
const NAME = { egg: "Eggs", milk: "Milk" };
for (const c of CROPS) NAME[c.id] = c.name;
for (const r of RECIPES) NAME[r.id] = r.name;

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function crop(id) { return CROPS.find((c) => c.id === id) || null; }
function recipe(id) { return RECIPES.find((r) => r.id === id) || null; }
function animal(id) { return ANIMALS.find((a) => a.id === id) || null; }
function levelOf(xp) { let l = 1; while (l < LEVELS.length && xp >= LEVELS[l]) l++; return l; }
function openPlots(level) { return level >= 3 ? 12 : 8; }
function have(f, k) { return Number(f.inv[k] || 0); }
function give(f, k, n) { f.inv[k] = have(f, k) + n; }

function newFarm(now) {
  const f = {
    v: 1, coins: 20, xp: 0, inv: { wheat: 6 }, plots: [], fed: { coop: 0, pen: 0 }, bakery: { r: null, at: 0 },
    orders: [null, null, null], due: [now, now + 2, now + 4], orderN: 0, truck: { away: false, at: 0, coins: 0, xp: 0 },
    sel: "wheat", lastLevel: 1, events: [],
  };
  for (let i = 0; i < PLOTS; i++) f.plots.push({ c: null, at: 0 });
  return f;
}
/** A saved farm (JSON) or a new one; broken saves start fresh. */
function loadFarm(text, now) {
  let d = null;
  try { d = JSON.parse(String(text || "")); } catch (e) { d = null; }
  if (!d || typeof d !== "object" || !Array.isArray(d.plots)) return newFarm(now);
  const f = newFarm(now);
  f.coins = Math.max(0, Number(d.coins) || 0); f.xp = Math.max(0, Number(d.xp) || 0);
  f.inv = d.inv && typeof d.inv === "object" ? d.inv : f.inv;
  for (let i = 0; i < PLOTS; i++) { const p = d.plots[i]; if (p && crop(p.c)) f.plots[i] = { c: p.c, at: Number(p.at) || 0 }; }
  if (d.fed) { f.fed.coop = Number(d.fed.coop) || 0; f.fed.pen = Number(d.fed.pen) || 0; }
  if (d.bakery && recipe(d.bakery.r)) f.bakery = { r: d.bakery.r, at: Number(d.bakery.at) || 0 };
  if (Array.isArray(d.orders)) f.orders = [0, 1, 2].map((k) => d.orders[k] || null);
  if (Array.isArray(d.due)) f.due = [0, 1, 2].map((k) => Number(d.due[k]) || now);
  f.orderN = Number(d.orderN) || 0;
  if (d.truck) f.truck = { away: !!d.truck.away, at: Number(d.truck.at) || 0, coins: Number(d.truck.coins) || 0, xp: Number(d.truck.xp) || 0 };
  if (crop(d.sel)) f.sel = d.sel;
  f.lastLevel = Math.max(1, Number(d.lastLevel) || levelOf(f.xp));
  return f;
}
function saveText(f) { const c = Object.assign({}, f); delete c.events; return JSON.stringify(c); }

// ---- plots ----
function plotInfo(f, i, now) {
  const level = levelOf(f.xp);
  if (i >= openPlots(level)) return { state: "locked", opens: 3 };
  const p = f.plots[i];
  if (!p.c) return { state: "empty" };
  const c = crop(p.c), t = now - p.at;
  if (t >= c.grow) return { state: "ripe", crop: p.c, frac: 1 };
  return { state: "growing", crop: p.c, frac: Math.max(0, t / c.grow), left: Math.ceil(c.grow - t) };
}
function plant(f, i, id, now) {
  const c = crop(id), info = plotInfo(f, i, now);
  if (!c || info.state !== "empty") return false;
  if (c.lvl > levelOf(f.xp)) { f.events.push({ e: "locked", what: id, lvl: c.lvl }); return false; }
  if (have(f, id) > 0) give(f, id, -1);
  else if (f.coins >= c.seed) { f.coins -= c.seed; f.events.push({ e: "buySeed", crop: id, cost: c.seed }); }
  else { f.events.push({ e: "noSeed", crop: id }); return false; }
  f.plots[i] = { c: id, at: now };
  f.events.push({ e: "plant", plot: i, crop: id });
  return true;
}
function harvest(f, i, now) {
  const info = plotInfo(f, i, now);
  if (info.state !== "ripe") return false;
  const c = crop(info.crop);
  give(f, c.id, 2); f.xp += c.xp;
  f.plots[i] = { c: null, at: 0 };
  f.events.push({ e: "harvest", plot: i, crop: c.id, n: 2, xp: c.xp });
  return true;
}
/** What a finger swiping over a plot does: harvest it when ripe, sow the chosen seed when empty. */
function touchPlot(f, i, now) {
  const s = plotInfo(f, i, now).state;
  if (s === "ripe") return harvest(f, i, now);
  if (s === "empty") return plant(f, i, f.sel, now);
  return false;
}

// ---- animals ----
function animalInfo(f, id, now) {
  const a = animal(id);
  if (a.lvl > levelOf(f.xp)) return { state: "locked", opens: a.lvl };
  const at = f.fed[id];
  if (!at) return { state: "hungry" };
  const t = now - at;
  if (t >= a.time) return { state: "ready" };
  return { state: "busy", left: Math.ceil(a.time - t), frac: t / a.time };
}
function tapAnimal(f, id, now) {
  const a = animal(id), info = animalInfo(f, id, now);
  if (info.state === "hungry") {
    if (have(f, a.feed) < a.feedN) { f.events.push({ e: "noFeed", animal: id, feed: a.feed }); return false; }
    give(f, a.feed, -a.feedN); f.fed[id] = now;
    f.events.push({ e: "feed", animal: id });
    return true;
  }
  if (info.state === "ready") {
    give(f, a.gives, a.n); f.xp += a.xp; f.fed[id] = 0;
    f.events.push({ e: "collect", animal: id, item: a.gives, n: a.n, xp: a.xp });
    return true;
  }
  if (info.state === "locked") f.events.push({ e: "locked", what: id, lvl: a.lvl });
  return false;
}

// ---- bakery ----
function bakeryInfo(f, now) {
  if (levelOf(f.xp) < 2) return { state: "locked", opens: 2 };
  const b = f.bakery;
  if (!b.r) return { state: "idle" };
  const r = recipe(b.r), t = now - b.at;
  if (t >= r.time) return { state: "ready", r: b.r };
  return { state: "busy", r: b.r, left: Math.ceil(r.time - t), frac: t / r.time };
}
function canBake(f, id) {
  const r = recipe(id);
  if (!r || r.lvl > levelOf(f.xp)) return false;
  for (const k in r.needs) if (have(f, k) < r.needs[k]) return false;
  return true;
}
function bake(f, id, now) {
  const r = recipe(id);
  if (!r || bakeryInfo(f, now).state !== "idle") return false;
  if (r.lvl > levelOf(f.xp)) { f.events.push({ e: "locked", what: id, lvl: r.lvl }); return false; }
  if (!canBake(f, id)) { f.events.push({ e: "missing", what: id }); return false; }
  for (const k in r.needs) give(f, k, -r.needs[k]);
  f.bakery = { r: id, at: now };
  f.events.push({ e: "bake", r: id });
  return true;
}
function collectBakery(f, now) {
  const info = bakeryInfo(f, now);
  if (info.state !== "ready") return false;
  const r = recipe(info.r);
  give(f, r.id, 1); f.xp += r.xp; f.bakery = { r: null, at: 0 };
  f.events.push({ e: "baked", r: r.id, xp: r.xp });
  return true;
}

// ---- orders and the truck ----
/** Things the farm can make at a level (what orders may ask for). */
function makeable(level) {
  const out = [];
  for (const c of CROPS) if (c.lvl <= level) out.push(c.id);
  for (const a of ANIMALS) if (a.lvl <= level) out.push(a.gives);
  for (const r of RECIPES) if (r.lvl <= level) out.push(r.id);
  return out;
}
function makeOrder(n, level) {
  const r = rng(n * 977 + 13);
  const pool = makeable(level);
  const kinds = Math.min(pool.length, 1 + Math.floor(r() * Math.min(3, 1 + Math.floor(level / 2))));
  const items = {};
  // The newest things are asked for a bit more often.
  while (Object.keys(items).length < kinds) {
    const k = pool[Math.min(pool.length - 1, Math.floor(Math.pow(r(), 0.7) * pool.length))];
    if (items[k]) continue;
    const big = VALUES[k] >= 14;
    items[k] = big ? 1 + Math.floor(r() * (level >= 6 ? 2 : 1)) : 1 + Math.floor(r() * (2 + Math.floor(level / 2)));
  }
  let worth = 0;
  for (const k in items) worth += VALUES[k] * items[k];
  return { items, coins: Math.round(worth * 1.5), xp: Math.max(2, Math.round(worth / 4)) };
}
function canFill(f, k) {
  const o = f.orders[k];
  if (!o || f.truck.away) return false;
  for (const it in o.items) if (have(f, it) < o.items[it]) return false;
  return true;
}
function fill(f, k, now) {
  const o = f.orders[k];
  if (!o) return false;
  if (f.truck.away) { f.events.push({ e: "truckAway" }); return false; }
  if (!canFill(f, k)) { f.events.push({ e: "missing", order: k }); return false; }
  for (const it in o.items) give(f, it, -o.items[it]);
  f.truck = { away: true, at: now, coins: o.coins, xp: o.xp };
  f.orders[k] = null; f.due[k] = now + 4;
  f.events.push({ e: "ship", order: k, coins: o.coins, xp: o.xp });
  return true;
}
/** Time passing: the truck comes back and pays, new orders arrive, levels go up. */
function tick(f, now) {
  if (f.truck.away && now - f.truck.at >= DATA.truck) {
    f.coins += f.truck.coins; f.xp += f.truck.xp;
    f.events.push({ e: "paid", coins: f.truck.coins, xp: f.truck.xp });
    f.truck = { away: false, at: 0, coins: 0, xp: 0 };
  }
  const level = levelOf(f.xp);
  for (let k = 0; k < 3; k++) {
    const o = f.orders[k];
    if (!o && now >= f.due[k]) { f.orders[k] = Object.assign(makeOrder(++f.orderN, level), { at: now }); f.events.push({ e: "order", order: k }); }
    // Nobody waits forever: an order left for ten minutes goes to another customer.
    else if (o && now - (Number(o.at) || now) >= ORDER_WAIT) { f.orders[k] = Object.assign(makeOrder(++f.orderN, level), { at: now }); f.events.push({ e: "order", order: k, swapped: true }); }
  }
  if (level > f.lastLevel) {
    const opened = [];
    for (let l = f.lastLevel + 1; l <= level; l++) {
      for (const c of CROPS) if (c.lvl === l) { give(f, c.id, 3); opened.push(c.name); }
      for (const a of ANIMALS) if (a.lvl === l) opened.push(a.name);
      for (const r of RECIPES) if (r.lvl === l) opened.push(r.name);
      if (l === 2) opened.push("Bakery");
      if (l === 3) opened.push("4 more plots");
    }
    f.lastLevel = level;
    f.events.push({ e: "levelUp", level, opened });
  }
}

/** A busy farmer (the tests' bot and the title demo): one useful thing to do now, or null. */
function autoFarm(f, now) {
  const level = levelOf(f.xp);
  for (let k = 0; k < 3; k++) if (canFill(f, k)) return { a: "fill", k };
  for (let i = 0; i < PLOTS; i++) if (plotInfo(f, i, now).state === "ripe") return { a: "plot", i };
  for (const a of ANIMALS) { const s = animalInfo(f, a.id, now).state; if (s === "ready" || (s === "hungry" && have(f, a.feed) >= a.feedN + 1)) return { a: "animal", id: a.id }; }
  const b = bakeryInfo(f, now).state;
  if (b === "ready") return { a: "collect" };
  // What the orders still need, to pick seeds and recipes.
  const need = {};
  for (const o of f.orders) if (o) for (const it in o.items) need[it] = (need[it] || 0) + o.items[it];
  if (b === "idle") {
    const wanted = RECIPES.filter((r) => r.lvl <= level && need[r.id] && have(f, r.id) < need[r.id] && canBake(f, r.id));
    if (wanted.length) return { a: "bake", id: wanted[wanted.length - 1].id };
  }
  for (let i = 0; i < PLOTS; i++) {
    if (plotInfo(f, i, now).state !== "empty") continue;
    // Seeds: whatever is short (orders and recipes), wheat when in doubt.
    let best = "wheat", gap = 0;
    for (const c of CROPS) {
      if (c.lvl > level) continue;
      let want = (need[c.id] || 0) + (c.id === "wheat" ? 6 : c.id === "corn" && level >= 3 ? 2 : 0);
      for (const r of RECIPES) if (r.lvl <= level && need[r.id]) want += (r.needs[c.id] || 0) * need[r.id];
      let growing = 0;
      for (const p of f.plots) if (p.c === c.id) growing += 2;
      const g = want - have(f, c.id) - growing;
      if (g > gap) { gap = g; best = c.id; }
    }
    if (have(f, best) > 0 || f.coins >= crop(best).seed + 2) return { a: "plant", i, crop: best };
  }
  return null;
}
function doFarm(f, a, now) {
  if (!a) return false;
  if (a.a === "fill") return fill(f, a.k, now);
  if (a.a === "plot") return touchPlot(f, a.i, now);
  if (a.a === "plant") return plant(f, a.i, a.crop, now);
  if (a.a === "animal") return tapAnimal(f, a.id, now);
  if (a.a === "collect") return collectBakery(f, now);
  if (a.a === "bake") return bake(f, a.id, now);
  return false;
}
`;

/// ---------- the play scene ----------

export const FARM_LAYOUT = {
  plots: { xs: [-3.15, -1.05, 1.05, 3.15], ys: [6.2, 4.8, 3.4], w: 1.9, h: 1.25 },
  chips: { xs: [-3.44, -1.72, 0, 1.72, 3.44], y: 1.95, w: 1.6, h: 1.05 },
  coop: [-2.25, -0.4] as [number, number], pen: [2.25, -0.4] as [number, number], yard: { w: 4.1, h: 2.5 },
  bakery: [-2.25, -3.55] as [number, number], board: [2.25, -3.55] as [number, number], cards: { ys: [-2.62, -3.55, -4.48], w: 4.0, h: 0.85 },
  truck: [-1.1, -5.95] as [number, number],
  goods: { xs: [-3.75, -2.25, -0.75, 0.75, 2.25, 3.75], y: -7.65 },
  panel: { y: -1.2, ys: [0.75, -0.55, -1.85, -3.15], w: 8.2, rowH: 1.15 },
};

export const FARM_PLAY_SOURCE = FARM_CORE + `
// ---- the play scene: drawing, swipes and taps, juice ----
const LAY = ${JSON.stringify(FARM_LAYOUT)};
const GOODS = ["egg", "milk", "bread", "cookies", "pizza", "cake"];
const ICON_H = { wheat: 0.8, corn: 0.8, carrot: 0.85, tomato: 0.7, strawberry: 0.7, egg: 0.6, milk: 0.85, bread: 0.6, cookies: 0.5, pizza: 0.5, cake: 0.75 };
// In a game feed a run is one farm day: two minutes with the clock four times as fast, scored by the XP earned.
const FEED_DAY = 120, FEED_SPEED = 4;
const RIBBON = ["", "", "Bronze ribbon", "Bronze ribbon", "Silver ribbon", "Silver ribbon", "Silver ribbon", "Gold ribbon", "Gold ribbon", "Gold ribbon", "Blue ribbon"];

function icon(game, k, at, h) {
  const a = game.spawn("Icon " + k, at);
  if (a) { const s = (h || 0.7) / ICON_H[k]; a.setScale(s, s, 1); }
  return a;
}
function spawnScaled(game, name, at, s) { const a = game.spawn(name, at); if (a) a.setScale(s, s, 1); return a; }
/** Seconds since the farm was last saved (this session or an earlier one); 0 for a new farm. */
function awaySince(game) { const at = Number(game.savedAt) || 0; return at > 0 ? Math.max(0, game.now() - at) : 0; }
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return s >= 60 ? Math.floor(s / 60) + "m" + (s % 60 < 10 ? "0" : "") + (s % 60) : s + "s"; }
/** The demo farm on the title never touches the player's saved farm. */
function persist(self, game) { if (self.demo) return; game.set("farm", saveText(self.f)); game.save(); }
function hudVars(self, game) {
  // The title demo leaves the HUD alone; the feed's preview card shows the demo farm's numbers.
  if (self.demo && game.feed.mode !== "preview") return;
  const f = self.f, lv = levelOf(f.xp);
  game.set("coins", f.coins); game.set("farmLevel", lv); game.set("xp", f.xp);
  const lo = LEVELS[lv - 1], hi = LEVELS[Math.min(LEVELS.length - 1, lv)];
  game.set("xpPct", lv >= LEVELS.length ? 100 : Math.round(((f.xp - lo) / (hi - lo)) * 100));
  game.set("xpLine", lv >= LEVELS.length ? "Top farm!" : (f.xp - lo) + " / " + (hi - lo) + " XP to level " + (lv + 1));
}
function plotAt(p) {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) if (Math.abs(p[0] - LAY.plots.xs[c]) <= LAY.plots.w / 2 + 0.05 && Math.abs(p[1] - LAY.plots.ys[r]) <= LAY.plots.h / 2 + 0.07) return r * 4 + c;
  return -1;
}
function inBox(p, c, w, h) { return Math.abs(p[0] - c[0]) <= w / 2 && Math.abs(p[1] - c[1]) <= h / 2; }
/** What a press lands on. */
function hitTest(self, p) {
  if (self.panel) {
    for (let k = 0; k < RECIPES.length; k++) if (inBox(p, [0, LAY.panel.ys[k]], LAY.panel.w, LAY.panel.rowH)) return { a: "recipe", id: RECIPES[k].id };
    return { a: "closePanel" };
  }
  const i = plotAt(p);
  if (i >= 0) return { a: "plot", i };
  for (let k = 0; k < 5; k++) if (inBox(p, [LAY.chips.xs[k], LAY.chips.y], LAY.chips.w, LAY.chips.h)) return { a: "chip", k };
  if (inBox(p, LAY.coop, LAY.yard.w, LAY.yard.h)) return { a: "animal", id: "coop" };
  if (inBox(p, LAY.pen, LAY.yard.w, LAY.yard.h)) return { a: "animal", id: "pen" };
  for (let k = 0; k < 3; k++) if (inBox(p, [LAY.board[0], LAY.cards.ys[k]], LAY.cards.w, LAY.cards.h)) return { a: "fill", k };
  if (inBox(p, LAY.bakery, 4.1, 2.9)) return { a: "bakery" };
  if (inBox(p, LAY.truck, 3.6, 1.6)) return { a: "truck" };
  return null;
}
/** Where to press for an action (the tests use it). */
function spotOf(a) {
  if (a.a === "plot" || a.a === "plant") return [LAY.plots.xs[a.i % 4], LAY.plots.ys[Math.floor(a.i / 4)], 0];
  if (a.a === "chip") return [LAY.chips.xs[a.k], LAY.chips.y, 0];
  if (a.a === "animal") return [LAY[a.id][0], LAY[a.id][1], 0];
  if (a.a === "fill") return [LAY.board[0], LAY.cards.ys[a.k], 0];
  if (a.a === "collect" || a.a === "bakery" || a.a === "bake") return [LAY.bakery[0], LAY.bakery[1], 0];
  if (a.a === "recipe") return [0, LAY.panel.ys[RECIPES.findIndex((r) => r.id === a.id)], 0];
  return [0, 0, 0];
}

// ---- drawing ----
function drawPlots(self, game, now) {
  for (let i = 0; i < PLOTS; i++) {
    const info = plotInfo(self.f, i, now);
    const stage = info.state === "growing" ? (info.frac < 0.45 ? "sprout" : "young") : info.state;
    const key = stage + ":" + (info.crop || "");
    const x = LAY.plots.xs[i % 4], y = LAY.plots.ys[Math.floor(i / 4)];
    const timer = game.find("Plot " + (i + 1) + " timer");
    if (timer) timer.setText(info.state === "growing" ? fmtTime(info.left) : info.state === "locked" ? "Level 3" : "");
    if (self.plotKey[i] === key) continue;
    self.plotKey[i] = key;
    for (const a of self.plotArt[i]) a.destroy();
    const art = [];
    const soil = game.find("Plot " + (i + 1));
    if (soil) soil.setColor(info.state === "locked" ? "#A89880" : info.state === "empty" ? "#8B5A33" : "#6E4424");
    if (stage === "sprout") art.push(spawnScaled(game, "Sprout", [x, y + 0.15, 1], 0.55));
    if (stage === "young") art.push(spawnScaled(game, "Young plant", [x, y + 0.2, 1], 0.85));
    if (stage === "ripe") {
      art.push(spawnScaled(game, "Young plant", [x - 0.45, y + 0.2, 1], 0.8));
      const ic = icon(game, info.crop, [x + 0.3, y + 0.2, 1.2], 0.75);
      if (ic) { art.push(ic); const s = ic.scale; ic.setScale(0.01, 0.01, 1); game.tween(ic, { scale: s }, 0.35, { ease: "back" }); }
    }
    self.plotArt[i] = art.filter(Boolean);
  }
}
function drawChips(self, game) {
  const lv = levelOf(self.f.xp);
  CROPS.forEach((c, k) => {
    const chip = game.find("Chip " + (k + 1)), count = game.find("Chip " + (k + 1) + " count");
    const open = c.lvl <= lv;
    if (chip) chip.setColor(!open ? "#B9A98F" : self.f.sel === c.id ? "#FFE08A" : "#FFF8E8");
    if (count) count.setText(open ? String(have(self.f, c.id)) : "Lv" + c.lvl);
    if (self.chipIcons[k]) self.chipIcons[k].setOpacity(open ? 1 : 0.35);
  });
}
function drawGoods(self, game) {
  GOODS.forEach((k, i) => { const t = game.find("Goods " + (i + 1) + " count"); if (t) t.setText(String(have(self.f, k))); });
}
function drawAnimals(self, game, now) {
  for (const a of ANIMALS) {
    const info = animalInfo(self.f, a.id, now), at = LAY[a.id];
    const status = game.find(a.name + " status"), lock = game.find(a.name + " lock");
    if (status) status.setText(info.state === "busy" ? "Busy · " + fmtTime(info.left) : info.state === "hungry" ? "Tap to feed " + NAME[a.feed].toLowerCase() : info.state === "ready" ? "Tap to collect!" : "");
    if (lock) { if (info.state === "locked") { lock.show(); lock.setText("Opens at level " + a.lvl); } else lock.hide(); }
    if (self.animalKey[a.id] === info.state) continue;
    self.animalKey[a.id] = info.state;
    if (self.animalArt[a.id]) { self.animalArt[a.id].destroy(); self.animalArt[a.id] = null; }
    if (info.state === "ready") self.animalArt[a.id] = icon(game, a.gives, [at[0] + 1.35, at[1] + 0.85, 2], 0.7);
    if (info.state === "hungry") { self.animalArt[a.id] = icon(game, a.feed, [at[0] + 1.35, at[1] + 0.85, 2], 0.6); if (self.animalArt[a.id]) self.animalArt[a.id].setOpacity(0.55); }
    for (const b of self.critters[a.id]) b.setOpacity(info.state === "locked" ? 0.25 : 1);
  }
}
function drawBakery(self, game, now) {
  const info = bakeryInfo(self.f, now), st = game.find("Bakery status"), smoke = game.find("Bakery smoke");
  if (st) st.setText(info.state === "locked" ? "Opens at level 2" : info.state === "idle" ? "Tap to bake" : info.state === "busy" ? NAME[info.r] + " · " + fmtTime(info.left) : NAME[info.r] + " ready! Tap");
  if (smoke) { if (info.state === "busy") smoke.show(); else smoke.hide(); }
  const key = info.state + ":" + (info.r || "");
  if (self.bakeKey === key) return;
  self.bakeKey = key;
  if (self.bakeArt) { self.bakeArt.destroy(); self.bakeArt = null; }
  if (info.state === "ready" || info.state === "busy") { self.bakeArt = icon(game, info.r, [LAY.bakery[0] + 1.35, LAY.bakery[1] + 0.85, 2], 0.7); if (self.bakeArt && info.state === "busy") self.bakeArt.setOpacity(0.4); }
}
function drawOrders(self, game) {
  for (const a of self.orderArt) a.destroy();
  self.orderArt = [];
  for (let k = 0; k < 3; k++) {
    const o = self.f.orders[k], y = LAY.cards.ys[k];
    const card = game.find("Card " + (k + 1)), pay = game.find("Card " + (k + 1) + " pay"), xp = game.find("Card " + (k + 1) + " xp");
    let j = 0;
    if (!o) { if (card) card.setColor("#D9C6A5"); if (pay) pay.setText("…"); if (xp) xp.setText(""); }
    else {
      const ok = canFill(self.f, k);
      if (card) card.setColor(self.f.truck.away ? "#E8DCC6" : ok ? "#C9F2B5" : "#FFF8E8");
      if (pay) pay.setText("$" + o.coins);
      if (xp) xp.setText(o.xp + " xp");
      let x = LAY.board[0] - 1.6;
      for (const it in o.items) {
        const ic = icon(game, it, [x, y + 0.02, 1.5], 0.55);
        if (ic) self.orderArt.push(ic);
        const t = game.find("Card " + (k + 1) + " need " + (j + 1));
        if (t) { t.setText(Math.min(have(self.f, it), o.items[it]) + "/" + o.items[it]); t.setPosition(x + 0.4, y - 0.05, 1.6); t.show(); }
        x += 0.95; j++;
      }
    }
    for (; j < 3; j++) { const t = game.find("Card " + (k + 1) + " need " + (j + 1)); if (t) t.hide(); }
  }
}
function redraw(self, game, now) {
  drawPlots(self, game, now); drawChips(self, game); drawGoods(self, game); drawAnimals(self, game, now); drawBakery(self, game, now); drawOrders(self, game); hudVars(self, game);
}

function openPanel(self, game) {
  self.panel = true;
  const p = game.find("Recipe panel");
  if (p) { p.show(); p.setScale(0.9, 0.9, 1); game.tween(p, { scale: [1, 1, 1] }, 0.2, { ease: "back" }); }
  const lv = levelOf(self.f.xp);
  RECIPES.forEach((r, k) => {
    const row = game.find("Recipe " + (k + 1)), text = game.find("Recipe " + (k + 1) + " text");
    const ok = canBake(self.f, r.id);
    if (row) row.setColor(r.lvl > lv ? "#C9BBA3" : ok ? "#C9F2B5" : "#FFF8E8");
    const needs = Object.keys(r.needs).map((it) => NAME[it].toLowerCase() + " " + Math.min(have(self.f, it), r.needs[it]) + "/" + r.needs[it]).join(", ");
    if (text) text.setText(r.lvl > lv ? r.name + " · opens at level " + r.lvl : r.name + " · " + needs + " · " + fmtTime(r.time));
    const ic = icon(game, r.id, [-3.55, LAY.panel.ys[k], 9], 0.75);
    if (ic) self.panelArt.push(ic);
  });
  if (!self.demo) game.sound("pop", 0.5);
}
function closePanel(self, game) {
  self.panel = false;
  const p = game.find("Recipe panel");
  if (p) p.hide();
  for (const a of self.panelArt) a.destroy();
  self.panelArt = [];
}

function plotPoint(i, dz) { return [LAY.plots.xs[i % 4], LAY.plots.ys[Math.floor(i / 4)] + 0.4, dz]; }
function react(self, game, ev) {
  const loud = !self.demo;
  if (ev.e === "harvest") {
    const at = plotPoint(ev.plot, 5);
    game.popText("+2 " + NAME[ev.crop].toLowerCase(), at, { color: "#FFFFFF", size: 0.42 });
    game.burst(at, { color: "#FFE066", color2: "#7ED957", count: 10, speed: 2.5, shape: "star" });
    if (loud) { game.sound("pop", 0.5); game.note(["C5", "D5", "E5", "G5", "A5", "C6"][Math.min(5, self.chain++)], 0.1, { wave: "triangle", volume: 0.3 }); }
  } else if (ev.e === "plant") {
    game.burst(plotPoint(ev.plot, 5), { color: "#8B5A33", color2: "#C9A27A", count: 6, speed: 1.6, gravity: 5 });
    if (loud) game.note(["G4", "A4", "C5", "D5", "E5", "G5"][Math.min(5, self.chain++)], 0.08, { wave: "sine", volume: 0.25 });
  } else if (ev.e === "noSeed") {
    if (loud) { game.popText("No " + NAME[ev.crop].toLowerCase() + " seeds · need coins", [0, 2.8, 6], { color: "#FFFFFF", size: 0.42 }); game.sound("fail", 0.4); }
  } else if (ev.e === "buySeed") {
    if (loud) game.popText("-$" + ev.cost + " seed", [0, 2.8, 6], { color: "#FFE9B0", size: 0.36 });
  } else if (ev.e === "feed") {
    game.popText("Yum!", [LAY[ev.animal][0], LAY[ev.animal][1] + 0.6, 5], { color: "#FFFFFF", size: 0.5 });
    for (const b of self.critters[ev.animal]) { const s = b.scale; game.tween(b, { scale: [s[0] * 1.2, s[1] * 1.2, 1] }, 0.12, { then: () => game.tween(b, { scale: s }, 0.25, { ease: "back" }) }); }
    if (loud) game.sound(ev.animal === "coop" ? "pop" : "hit", 0.45);
  } else if (ev.e === "noFeed") {
    if (loud) { game.popText("Need " + NAME[ev.feed].toLowerCase() + " to feed them", [LAY[ev.animal][0], LAY[ev.animal][1] + 1.5, 6], { color: "#FFFFFF", size: 0.4 }); game.sound("fail", 0.4); }
  } else if (ev.e === "collect" || ev.e === "baked") {
    const at = ev.e === "collect" ? [LAY[ev.animal][0], LAY[ev.animal][1] + 1, 5] : [LAY.bakery[0], LAY.bakery[1] + 1, 5];
    game.popText(ev.e === "collect" ? "+" + ev.n + " " + NAME[ev.item].toLowerCase() : "+1 " + NAME[ev.r].toLowerCase(), at, { color: "#FFFFFF", size: 0.5 });
    game.popText("+" + ev.xp + " xp", [at[0], at[1] - 0.6, 5], { color: "#9CFF9C", size: 0.38 });
    game.burst(at, { color: "#FFFFFF", color2: "#FFE066", count: 14, speed: 3, shape: "star" });
    if (loud) game.sound("coin", 0.5);
  } else if (ev.e === "bake") {
    game.burst([LAY.bakery[0] + 1.35, LAY.bakery[1] + 2.0, 5], { color: "#FFFFFF", color2: "#DDDDDD", count: 8, speed: 1.2, gravity: -1 });
    if (loud) game.sound("select", 0.5);
  } else if (ev.e === "missing") {
    if (loud) { game.sound("fail", 0.4); game.popText(ev.order !== undefined ? "Not enough yet" : "Missing ingredients", ev.order !== undefined ? [LAY.board[0], LAY.cards.ys[ev.order] + 0.7, 6] : [0, 1.6, 9.5], { color: "#FFFFFF", size: 0.42 }); }
  } else if (ev.e === "ship") {
    const truck = game.find("Truck");
    if (truck) game.tween(truck, { position: [8, truck.y, truck.z] }, 1.6, { ease: "in" });
    game.popText("On its way! $" + ev.coins, [LAY.board[0], LAY.cards.ys[ev.order] + 0.6, 6], { color: "#FFE066", size: 0.5 });
    if (loud) game.sound("whoosh", 0.6);
  } else if (ev.e === "paid") {
    const truck = game.find("Truck");
    if (truck) { truck.setPosition(-8, truck.y, truck.z); game.tween(truck, { position: [LAY.truck[0], truck.y, truck.z] }, 1.4, { ease: "out" }); }
    game.popText("+$" + ev.coins + "  +" + ev.xp + " xp", [LAY.truck[0], LAY.truck[1] + 1.4, 6], { color: "#FFE066", size: 0.6 });
    game.burst([LAY.truck[0], LAY.truck[1] + 1, 6], { color: "#FFD23F", color2: "#FFFFFF", count: 22, speed: 4, shape: "star" });
    if (loud) { game.sound("coin", 0.8); game.wait(0.15, () => game.sound("cheer", 0.4)); }
  } else if (ev.e === "order") {
    if (loud && ev.swapped) game.popText("A new order came in", [LAY.board[0], LAY.board[1] + 2.1, 6], { color: "#FFFFFF", size: 0.36 });
  } else if (ev.e === "truckAway") {
    if (loud) game.popText("The truck is out · back soon", [LAY.board[0], LAY.board[1] + 2.1, 6], { color: "#FFFFFF", size: 0.4 });
  } else if (ev.e === "locked") {
    if (loud) { game.popText("Opens at level " + ev.lvl, [0, 2.8, 6], { color: "#FFFFFF", size: 0.45 }); game.sound("fail", 0.35); }
  } else if (ev.e === "levelUp") {
    if (self.demo) return;
    game.set("resultTitle", "Farm level " + ev.level + "!");
    game.set("medal", RIBBON[Math.min(RIBBON.length - 1, ev.level)] || "New level");
    game.set("resultLine", ev.opened.length ? "New: " + ev.opened.join(", ") : "Keep it growing");
    game.set("bestLine", "$" + self.f.coins + " in the bank · " + self.f.xp + " xp");
    game.sound("cheer", 0.8); game.flash("#FFF3B0", 0.3);
    game.burst([0, 2, 8], { color: "#FFD23F", color2: "#7ED957", count: 60, speed: 6, shape: "star" });
    // A feed day is short: the level-up card would stop it, so it is a pop instead.
    if (game.feed.mode) { game.popText("Farm level " + ev.level + "!", [0, 2.6, 8], { color: "#FFFFFF", size: 0.8, life: 1.6 }); if (ev.opened.length) game.wait(0.5, () => game.popText("New: " + ev.opened.join(", "), [0, 1.6, 8], { color: "#FFE066", size: 0.45, life: 1.8 })); }
    else game.wait(0.6, () => game.showScreen("Results"));
  }
}

function act(self, game, a, now) {
  if (!a) return;
  if (a.a === "chip") {
    const c = CROPS[a.k];
    if (c.lvl > levelOf(self.f.xp)) self.f.events.push({ e: "locked", what: c.id, lvl: c.lvl });
    else { self.f.sel = c.id; drawChips(self, game); if (!self.demo) game.sound("click", 0.5); }
  } else if (a.a === "plot") touchPlot(self.f, a.i, now);
  else if (a.a === "plant") { self.f.sel = a.crop; plant(self.f, a.i, a.crop, now); }
  else if (a.a === "animal") tapAnimal(self.f, a.id, now);
  else if (a.a === "fill") fill(self.f, a.k, now);
  else if (a.a === "collect") collectBakery(self.f, now);
  else if (a.a === "bake") bake(self.f, a.id, now);
  else if (a.a === "bakery") {
    const s = bakeryInfo(self.f, now).state;
    if (s === "ready") collectBakery(self.f, now);
    else if (s === "idle") openPanel(self, game);
    else if (s === "locked") self.f.events.push({ e: "locked", what: "bakery", lvl: 2 });
    else if (!self.demo) game.popText("Still baking", [LAY.bakery[0], LAY.bakery[1] + 1.6, 6], { color: "#FFFFFF", size: 0.4 });
  } else if (a.a === "recipe") { if (bake(self.f, a.id, now)) closePanel(self, game); }
  else if (a.a === "closePanel") closePanel(self, game);
  else if (a.a === "truck" && !self.demo) game.popText(self.f.truck.away ? "Out delivering" : "Fill an order to send me", [LAY.truck[0], LAY.truck[1] + 1.3, 6], { color: "#FFFFFF", size: 0.4 });
  flush(self, game, now);
}
function flush(self, game, now) {
  const evs = self.f.events; self.f.events = [];
  for (const ev of evs) react(self, game, ev);
  if (evs.length) { persist(self, game); redraw(self, game, now); }
}

/** Feed mode: the day's clock; when it runs out the run is over with the XP earned. */
function feedDay(self, game, dt) {
  self.dayT += dt;
  const left = Math.max(0, Math.ceil(FEED_DAY - self.dayT));
  if (left !== game.get("dayLeft")) { game.set("dayLeft", left); if (left <= 5 && left > 0) game.sound("click", 0.4); }
  if (self.dayT < FEED_DAY) return;
  self.dayOver = true; self.drag = false;
  if (self.hand) { self.hand.destroy(); self.hand = null; }
  closePanel(self, game);
  hudVars(self, game);
  game.popText("Sunset! " + self.f.xp + " xp", [0, 2.6, 9], { color: "#FFFFFF", size: 0.9, life: 2 });
  game.sound("cheer", 0.7);
  game.feed.over(self.f.xp);
}

/** Hens and cows potter about their yards. */
function wander(self, dt) {
  for (const id of ["coop", "pen"]) {
    const box = LAY[id];
    self.critters[id].forEach((b, i) => {
      const w = self.walk[id][i];
      w.t -= dt;
      if (w.t <= 0) { w.t = 1.5 + Math.random() * 2.5; w.tx = box[0] + 0.3 + (Math.random() - 0.5) * 2.2; }
      const dx = w.tx - b.x;
      if (Math.abs(dx) > 0.05) {
        b.setPosition(b.x + Math.sign(dx) * Math.min(Math.abs(dx), dt * (id === "coop" ? 0.9 : 0.5)), b.y, b.z);
        const s = b.scale;
        if ((dx > 0) !== (s[0] < 0)) b.setScale(-s[0], s[1], s[2]);
      }
    });
  }
}

behaviour("Farm", {
  settings: { demo: false, speed: 1 },
  start(me, game) {
    // The feed's preview card is the title demo (8x) on the play screen; a feed run is one fast day.
    const feed = game.feed.mode;
    if (feed === "preview") { this.demo = true; this.speed = 8; }
    else if (feed === "play") { this.speed = FEED_SPEED; this.dayT = 0; this.dayOver = false; game.set("dayLeft", FEED_DAY); }
    // Farm time is the wall clock; the title demo runs it faster.
    const t0 = game.now();
    this.now = () => t0 + (game.now() - t0) * Math.max(1, Number(this.speed) || 1);
    this.f = this.demo ? newFarm(t0) : loadFarm(game.get("farm"), t0);
    if (this.demo) { this.f.xp = 95; this.f.lastLevel = 4; this.f.inv = { wheat: 8, corn: 4, carrot: 2, tomato: 3, egg: 4, milk: 1 }; this.f.coins = 60; }
    this.plotKey = []; this.plotArt = []; for (let i = 0; i < PLOTS; i++) this.plotArt.push([]);
    this.animalKey = {}; this.animalArt = {}; this.bakeKey = ""; this.bakeArt = null; this.orderArt = []; this.panelArt = []; this.panel = false; this.chain = 0;
    this.critters = { coop: game.byTag("hen"), pen: game.byTag("cow") };
    this.walk = { coop: this.critters.coop.map(() => ({ t: 0, tx: 0 })), pen: this.critters.pen.map(() => ({ t: 0, tx: 0 })) };
    this.chipIcons = CROPS.map((c, k) => icon(game, c.id, [LAY.chips.xs[k] - 0.38, LAY.chips.y + 0.02, 1.3], 0.7));
    GOODS.forEach((k, i) => icon(game, k, [LAY.goods.xs[i] - 0.3, LAY.goods.y, 1.3], 0.62));
    this.drag = false; this.touched = {}; this.hand = null; this.think = 0.5; this.redrawT = 0;
    const rp = game.find("Recipe panel"); if (rp) rp.hide();
    const now = this.now();
    tick(this.f, now);
    // Back after a while: crops kept growing by the clock; sum up what happened meanwhile.
    const evs = this.f.events; this.f.events = [];
    for (const ev of evs) if (ev.e === "levelUp" || ev.e === "paid") react(this, game, ev);
    let ripe = 0;
    for (let i = 0; i < PLOTS; i++) if (plotInfo(this.f, i, now).state === "ripe") ripe++;
    const away = this.demo ? 0 : awaySince(game);
    if (away > 30) {
      game.set("awayLine", "Welcome back! You were away " + fmtTime(away) + (ripe ? " · " + ripe + " plots are ripe" : ""));
      game.popText(ripe ? ripe + " plots ready to harvest!" : "Welcome back!", [0, 5, 8], { color: "#FFFFFF", size: 0.6, life: 2 });
      if (ripe) game.sound("cheer", 0.4);
    } else if (!this.demo) game.set("awayLine", this.f.xp === 0 && this.f.plots.every((p) => !p.c) ? "Pick a seed, then swipe over the brown plots" : "");
    persist(this, game);
    redraw(this, game, now);
  },
  update(me, game, dt) {
    if (this.dayOver) return;
    const now = this.now();
    wander(this, dt);
    if (game.feed.mode === "play") feedDay(this, game, dt);
    if (this.demo) {
      this.think -= dt;
      if (this.think <= 0) { this.think = 0.6; act(this, game, autoFarm(this.f, now), now); }
    }
    tick(this.f, now);
    flush(this, game, now);
    this.redrawT += dt;
    if (this.redrawT > 0.5) { this.redrawT = 0; drawPlots(this, game, now); drawAnimals(this, game, now); drawBakery(this, game, now); }
  },
  on: {
    pointerDown(me, game, p) {
      if (this.demo || this.dayOver || !p || !p.world) return;
      const a = hitTest(this, p.world);
      if (a && a.a === "plot") {
        this.drag = true; this.touched = {}; this.touched[a.i] = true; this.chain = 0;
        if (this.hand) this.hand.destroy();
        this.hand = icon(game, this.f.sel, [p.world[0] + 0.3, p.world[1] + 0.5, 7], 0.8);
        if (game.get("awayLine") && this.f.xp === 0) game.set("awayLine", "");
      }
      act(this, game, a, this.now());
    },
    pointerMove(me, game, p) {
      if (!this.drag || !p || !p.world) return;
      if (this.hand) this.hand.setPosition(p.world[0] + 0.3, p.world[1] + 0.5, 7);
      const i = plotAt(p.world);
      if (i < 0 || this.touched[i]) return;
      this.touched[i] = true;
      act(this, game, { a: "plot", i }, this.now());
    },
    pointerUp() { this.drag = false; if (this.hand) { this.hand.destroy(); this.hand = null; } },
  },
});
`;

// ---------- the scene ----------

const GRASS = '#8CD066', INK = '#4A3420';
const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.85, vignette: 0.18, saturation: 1.12, contrast: 1.03, brightness: 1.03, fringing: 0, sharpen: 0.1 };
const IMAGE_ASPECT: Record<string, number> = { 'food-carrot': 78 / 256, 'shop-milk': 137 / 256, 'fruit-strawberry': 201 / 256, 'food-cookie': 256 / 148, 'food-pizza': 256 / 130, 'food-cake': 256 / 254 };

/** One template per item: library pictures where there is one, otherwise a few shapes. */
function iconTemplates(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  const about = (k: string) => `the ${k} icon (spawned on plots, chips, cards and the shelf).`;
  const pic = (k: string, id: string, h: number) => {
    out.push(hidden(rect(`Icon ${k}`, [0, 0, 0], Math.round(h * IMAGE_ASPECT[id] * 100) / 100, h, '#FFFFFF', { asset: packImage(p, id) }), about(k)));
  };
  pic('carrot', 'food-carrot', 0.85); pic('strawberry', 'fruit-strawberry', 0.7); pic('milk', 'shop-milk', 0.85);
  pic('cookies', 'food-cookie', 0.5); pic('pizza', 'food-pizza', 0.5); pic('cake', 'food-cake', 0.75);
  const grp = (k: string) => { const g = hidden(group(`Icon ${k}`), about(k)); out.push(g); return g.id; };
  const w = grp('wheat');
  for (const [x, r] of [[-0.16, 14], [0, 0], [0.16, -14]] as Array<[number, number]>) {
    out.push(rect('Icon wheat stalk', [x, -0.12, 0], 0.06, 0.55, '#C9962E', { parent: w, rot: r }), oval('Icon wheat ear', [x * 1.7, 0.22, 0.01], 0.17, 0.4, '#F2C14E', { parent: w, rot: r }));
  }
  out.push(rect('Icon wheat band', [0, -0.14, 0.02], 0.34, 0.08, '#D9572B', { parent: w }));
  const c = grp('corn');
  out.push(oval('Icon corn leaf L', [-0.14, -0.1, 0], 0.22, 0.6, '#5DBB3F', { parent: c, rot: 20 }), oval('Icon corn leaf R', [0.14, -0.1, 0], 0.22, 0.6, '#5DBB3F', { parent: c, rot: -20 }),
    oval('Icon corn cob', [0, 0.08, 0.01], 0.3, 0.7, '#F6D04D', { parent: c }), oval('Icon corn shine', [-0.05, 0.15, 0.02], 0.08, 0.4, '#FFF0A8', { parent: c }));
  const t = grp('tomato');
  out.push(oval('Icon tomato fruit', [0, 0, 0], 0.66, 0.6, '#E8473B', { parent: t }), oval('Icon tomato shine', [-0.14, 0.1, 0.01], 0.16, 0.1, '#FF9A8F', { parent: t }), oval('Icon tomato top', [0, 0.27, 0.02], 0.3, 0.1, '#3E9E35', { parent: t }));
  const e = grp('egg');
  out.push(oval('Icon egg shell', [0, 0, 0], 0.46, 0.6, '#FFF6E6', { parent: e }), oval('Icon egg shine', [-0.08, 0.1, 0.01], 0.1, 0.16, '#FFFFFF', { parent: e }));
  const b = grp('bread');
  out.push(oval('Icon bread loaf', [0, 0, 0], 0.9, 0.55, '#C98535', { parent: b }), oval('Icon bread top', [0, 0.08, 0.01], 0.75, 0.32, '#E0A050', { parent: b }));
  for (const x of [-0.2, 0, 0.2]) out.push(rect('Icon bread cut', [x, 0.1, 0.02], 0.05, 0.22, '#F3CB86', { parent: b, rot: 25 }));
  // Growing plants.
  out.push(hidden(rect('Sprout', [0, 0, 0], 1, 217 / 256, '#FFFFFF', { asset: packImage(p, 'farm-crop-sprout') }), 'a sprout on a plot (just sown).'));
  out.push(hidden(rect('Young plant', [0, 0, 0], 222 / 256, 1, '#FFFFFF', { asset: packImage(p, 'farm-crop-young') }), 'a growing plant on a plot.'));
  return out;
}

function farmObjects(p: Project): SceneObject[] {
  const L = FARM_LAYOUT;
  const out: SceneObject[] = [];
  out.push(rect('Grass', [0, 0, -6], 12, 24, GRASS, { about: 'The farm meadow.' }));
  for (const [x, y, s] of [[-4.1, 7.4, 0.5], [3.9, 0.95, 0.35], [0, -1.7, 0.35], [4.0, -8.9, 0.45], [-4.1, -5.3, 0.4], [0.1, -0.4, 0.3]] as Array<[number, number, number]>) {
    out.push(oval('Flower', [x, y, -5.5], s, s, '#FFF07A'), oval('Flower middle', [x, y, -5.4], s * 0.4, s * 0.4, '#FF9F43'));
  }
  // Field: twelve plots (four open at level 3).
  out.push(rect('Field', [0, 4.8, -5], 9.1, 4.5, '#6FB04E', { about: 'The field: swipe over the plots to sow and harvest.' }));
  for (let i = 0; i < 12; i++) {
    const x = L.plots.xs[i % 4], y = L.plots.ys[Math.floor(i / 4)];
    out.push(rect(`Plot ${i + 1}`, [x, y, 0], L.plots.w, L.plots.h, '#8B5A33', { about: `Plot ${i + 1}: swipe over it to sow or harvest.` }));
    for (const dy of [-0.35, 0, 0.35]) out.push(rect('Plot furrow', [x, y + dy, 0.01], L.plots.w - 0.2, 0.06, '#6E4424', { batch: true }));
    out.push(label(`Plot ${i + 1} timer`, '', [x, y - 0.45, 2], 0.24, '#FFFFFF'));
  }
  // Seed chips.
  out.push(rect('Seed bar', [0, L.chips.y, -0.5], 9.1, 1.3, '#5E9E40'));
  ['Wheat', 'Corn', 'Carrot', 'Tomato', 'Berry'].forEach((n, k) => {
    out.push(rect(`Chip ${k + 1}`, [L.chips.xs[k], L.chips.y, 0], L.chips.w, L.chips.h, '#FFF8E8', { about: `${n} seeds: tap to choose what to sow.` }),
      label(`Chip ${k + 1} count`, '0', [L.chips.xs[k] + 0.35, L.chips.y + 0.12, 0.5], 0.32, INK), label(`Chip ${k + 1} name`, n, [L.chips.xs[k] + 0.35, L.chips.y - 0.27, 0.5], 0.2, INK));
  });
  // Coop and cow pen: a yard with a fence and a little house.
  const yard = (name: string, at: [number, number], house: SceneObject[]) => {
    out.push(rect(`${name} yard`, [at[0], at[1], -0.5], L.yard.w, L.yard.h, '#C9B27A', { about: `${name}: tap to feed them, tap again to collect.` }),
      rect(`${name} fence top`, [at[0], at[1] + L.yard.h / 2, -0.4], L.yard.w, 0.12, '#FFFFFF'), rect(`${name} fence bottom`, [at[0], at[1] - L.yard.h / 2, 1.5], L.yard.w, 0.12, '#FFFFFF'));
    for (let i = 0; i < 7; i++) out.push(rect(`${name} post`, [at[0] - L.yard.w / 2 + 0.1 + i * ((L.yard.w - 0.2) / 6), at[1] - L.yard.h / 2 + 0.1, 1.5], 0.12, 0.4, '#FFFFFF', { batch: true }));
    out.push(...house, label(`${name} status`, '', [at[0], at[1] - 0.9, 1.7], 0.25, INK), label(`${name} lock`, '', [at[0], at[1], 3], 0.36, '#FFFFFF'));
  };
  const [cx, cy] = L.coop;
  yard('Hens', L.coop, [rect('Coop wall', [cx - 1.35, cy + 0.25, -0.3], 1.2, 1.0, '#D9572B'), rect('Coop roof', [cx - 1.35, cy + 0.8, -0.25], 0.95, 0.95, '#8A3420', { rot: 45 }), rect('Coop door', [cx - 1.35, cy + 0.05, -0.2], 0.4, 0.55, '#5A2414')]);
  const [px, py] = L.pen;
  yard('Cows', L.pen, [rect('Barn', [px - 1.3, py + 0.35, -0.3], 1.45, 1.45, '#FFFFFF', { asset: packImage(p, 'farm-barn') })]);
  for (let i = 0; i < 3; i++) { const h = animSprite(p, `Hen ${i + 1}`, [cx - 0.2 + i * 0.6, cy - 0.3, 0.2 + i * 0.01], 0.6, [{ name: 'walk', anim: 'farm-chicken-anim' }], { tags: ['hen'], about: 'A hen: fed wheat, she lays eggs.' }); h.ignoreTaps = true; out.push(h); }
  for (let i = 0; i < 2; i++) { const c = animSprite(p, `Cow ${i + 1}`, [px + i * 0.9, py - 0.25, 0.2 + i * 0.01], 0.95, [{ name: 'walk', anim: 'farm-cow-anim' }], { tags: ['cow'], about: 'A cow: fed corn, she gives milk.' }); c.ignoreTaps = true; out.push(c); }
  // Bakery.
  const [bx, by] = L.bakery;
  out.push(rect('Bakery wall', [bx, by - 0.2, -0.3], 3.6, 2.0, '#F3D9B1', { about: 'The bakery: tap to bake, tap again to collect.' }), rect('Bakery roof', [bx, by + 1.0, -0.2], 4.0, 0.5, '#C8553D'),
    rect('Bakery door', [bx - 0.9, by - 0.55, -0.1], 0.7, 1.3, '#8A5A3A'), rect('Bakery window', [bx + 0.55, by - 0.1, -0.1], 1.2, 0.8, '#FFE9A8'),
    rect('Bakery chimney', [bx + 1.3, by + 1.4, -0.25], 0.35, 0.5, '#8A3420'), oval('Bakery smoke', [bx + 1.35, by + 1.85, -0.2], 0.5, 0.3, '#FFFFFF'),
    label('Bakery sign', 'BAKERY', [bx, by + 1.0, 0], 0.3, '#FFFFFF'), label('Bakery status', '', [bx, by - 1.45, 1.7], 0.25, INK));
  // Order board.
  const [ox, oy] = L.board;
  out.push(rect('Board', [ox, oy, -0.4], 4.3, 3.5, '#8A5A3A', { about: 'Orders: tap a green card to send it with the truck.' }), label('Board title', 'ORDERS', [ox, oy + 1.52, -0.3], 0.24, '#FFE9B0'));
  for (let k = 0; k < 3; k++) {
    const y = L.cards.ys[k];
    out.push(rect(`Card ${k + 1}`, [ox, y, -0.2], L.cards.w, L.cards.h, '#FFF8E8'),
      label(`Card ${k + 1} pay`, '', [ox + 1.45, y + 0.15, 1.6], 0.26, '#3E7A28'), label(`Card ${k + 1} xp`, '', [ox + 1.45, y - 0.2, 1.6], 0.2, '#6A7F2A'));
    for (let j = 0; j < 3; j++) out.push(label(`Card ${k + 1} need ${j + 1}`, '', [ox - 1.2 + j * 0.95, y - 0.05, 1.6], 0.22, INK));
  }
  // Road and truck.
  const [tx, ty] = L.truck;
  out.push(rect('Road', [0, ty - 0.25, -1], 12, 1.4, '#9C8B74'), rect('Road line', [0, ty - 0.25, -0.9], 12, 0.08, '#FFF3D6'));
  out.push(rect('Truck', [tx, ty + 0.2, 0.5], 3.4, Math.round(3.4 * 111 / 256 * 100) / 100, '#FFFFFF', { asset: packImage(p, 'veh-truck'), about: 'The delivery truck: it drives filled orders away and comes back with the pay.' }));
  // Shelf of goods.
  out.push(rect('Shelf', [0, L.goods.y, -0.5], 9.1, 1.25, '#C99A62'), rect('Shelf edge', [0, L.goods.y - 0.62, -0.45], 9.1, 0.12, '#8A5A3A'));
  for (let i = 0; i < 6; i++) out.push(label(`Goods ${i + 1} count`, '0', [L.goods.xs[i] + 0.35, L.goods.y, 0.5], 0.3, INK));
  // Recipe panel (over everything while choosing what to bake).
  const panel = group('Recipe panel', [0, 0, 8]);
  panel.about = 'The bakery\'s recipes: tap one to bake it, anywhere else to close.';
  out.push(panel, rect('Recipe panel back', [0, L.panel.y, 0], 8.8, 6.2, '#FFF3DC', { parent: panel.id }), label('Recipe panel title', 'What shall we bake?', [0, L.panel.y + 2.65, 0.1], 0.38, INK, panel.id));
  L.panel.ys.forEach((y, k) => out.push(rect(`Recipe ${k + 1}`, [0, y, 0.05], L.panel.w, L.panel.rowH - 0.12, '#FFF8E8', { parent: panel.id }), label(`Recipe ${k + 1} text`, '', [0.5, y, 0.1], 0.23, INK, panel.id)));
  out.push(...iconTemplates(p));
  return out;
}

export function sunnyFarmProject(): Project {
  const p = newProject('Sunny Farm', '2d');
  p.example = 'sunnyfarm';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'storybook', primary: '#5DBB3F', accent: '#FFD23F', text: '#4A3420', panel: 'rgba(255,248,232,0.95)', radius: 16 };
  p.variables = [
    newVariable('farm', '', true), newVariable('coins', 0), newVariable('xp', 0), newVariable('dayLeft', 0), newVariable('farmLevel', 1), newVariable('xpPct', 0), newVariable('xpLine', ''), newVariable('awayLine', ''),
    newVariable('resultTitle', ''), newVariable('resultLine', ''), newVariable('medal', ''), newVariable('bestLine', ''),
  ];
  const play = newScript('Farm', 'developer', FARM_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Farm by itself (title screen)', value: false }, { key: 'speed', label: 'Time speed (1 = real time)', value: 1, min: 1, max: 20, step: 1 }];
  play.steps = [
    'Load the farm from the saved "farm" text; time is the wall clock (game.now()), so crops, hens, cows, the oven and the truck kept going while the game was closed.',
    'Pick a seed chip, then swipe across the field: empty plots are sown (one seed each, bought for coins when you have none), ripe plots are harvested (two for one, XP).',
    'Tap the coop to feed the hens wheat (eggs later), the cow pen to feed corn (milk); tap again to collect.',
    'Tap the bakery to choose a recipe (bread, cookies, pizza, cake); it bakes in real time, tap to collect.',
    'Tap a green order card: the truck drives the goods away and comes back with coins and XP. XP raises the farm level: new crops, cows, recipes, more plots.',
  ];
  p.scripts = [play];

  const hud = newScreen('Farm HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {farmLevel}', anchor: 'top', align: 'left', size: 'big', color: '#3E7A28' }),
    el({ type: 'text', text: '$ {coins}', anchor: 'top', align: 'center', size: 'big', color: '#B07A00' }),
    pauseButton(),
    el({ type: 'bar', bind: 'xpPct', max: 100, anchor: 'top', color: '#5DBB3F' }),
    el({ type: 'text', text: '{xpLine}', anchor: 'top', align: 'center', size: 'small', color: '#FFFFFF' }),
    // A feed run is one day: its clock (only set in a feed), where the pause button is outside a feed.
    el({ type: 'text', text: '☀ {dayLeft}', anchor: 'top', align: 'right', size: 'big', color: '#B07A00', showWhen: { name: 'dayLeft', op: 'gt', value: 0 } }),
    el({ type: 'text', text: '{awayLine}', anchor: 'bottom', size: 'small', color: '#FFFFFF', showWhen: { name: 'awayLine', op: 'ne', value: '' } }),
  ];
  const pause = pauseOverlay('rgba(255,248,232,0.92)', 'Title', [el({ type: 'text', text: 'Your farm keeps growing while you are away.', anchor: 'center', size: 'small', color: INK })], false);
  const results = newScreen('Results', 'overlay');
  results.pausesGame = false;
  results.background = 'rgba(255,248,232,0.94)';
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#3E7A28' }),
    el({ type: 'text', text: '{medal}', anchor: 'center', size: 'big', color: '#B07A00' }),
    el({ type: 'text', text: '{resultLine}', anchor: 'center', size: 'normal', color: INK }),
    el({ type: 'text', text: '{bestLine}', anchor: 'center', size: 'small', color: INK }),
    el({ type: 'button', text: 'Keep farming', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' })] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('save'), act('goToScene', { scene: 'Title' })] }),
  ];
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'Sunny', anchor: 'top', size: 'huge', color: '#FF9F1C' }),
    el({ type: 'text', text: 'Farm', anchor: 'top', size: 'huge', color: '#3E7A28' }),
    el({ type: 'text', text: 'Pick a seed and swipe over the field, harvest when ripe, feed the hens and cows, bake, and send orders off in the truck. Crops grow in real time, even while you are away.', anchor: 'bottom', size: 'small', color: INK }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })] }),
  ];
  p.screens = [hud, pause, results, titleScreen];

  const scene = flat2d('Play', GRASS, 9.6, [0, 0], POST);
  scene.about = 'The farm: the Farm script (on the Farmer group) runs the field, animals, bakery, orders and truck by the wall clock and saves it all.';
  scene.hud = [hud.id];
  const farmer = group('Farmer');
  farmer.about = 'Runs the farm: the Farm script.';
  farmer.behaviours = [newBehaviour('script', play.id, play.name, { demo: false, speed: 1 })];
  scene.objects.push(...farmObjects(p), farmer);
  scene.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })], 'A friendly pop when the farm opens.')];

  const title = flat2d('Title', GRASS, 9.6, [0, 0], POST);
  title.about = 'The title: a demo farm plays itself at 8x speed behind the logo (it never touches the saved farm).';
  title.hud = [titleScreen.id];
  const tf = group('Farmer');
  tf.about = 'Plays the demo farm.';
  tf.behaviours = [newBehaviour('script', play.id, play.name, { demo: true, speed: 8 })];
  title.objects.push(...farmObjects(p), tf);
  title.rules = [];
  p.scenes = [title, scene];
  p.start = title.id;
  return p;
}
