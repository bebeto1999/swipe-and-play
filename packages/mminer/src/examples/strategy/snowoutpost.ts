/**
 * Snow Outpost: a 2D frozen survival camp in portrait. A great iron furnace stands in the middle of
 * a snowy clearing and keeps the camp warm while it has coal (wood will do, at twice the cost). The
 * survivors work the pine woods, the coal heap and the ice-fishing hole around it: tap a place and
 * press + / − to send people there or call them back to the fire. Everyone eats every day. Build
 * huts (more beds, so more survivors walk in out of the snow), turn the woods into a sawmill, dig a
 * coal mine, open a fishing lodge, and raise the furnace a level for more heat.
 *
 * Day turns to night (colder, the camp darkens and the furnace glows) and a cold front is coming:
 * the HUD counts down to the blizzard. When it hits the outside temperature plunges; a furnace that
 * is too small or out of fuel lets the camp freeze, sick people stop working and the weakest die.
 * Survive the days of the map to win; stars for the people goal and the furnace goal. Six maps,
 * colder and leaner each time, with a level select and saved progress; x1 / x2 / x3 speed.
 *
 * Built like the other examples: static places (woods, coal, ice, furnace, hut pads) that the
 * "Camp" developer script moves into the map's layout, hidden templates it copies (workers,
 * bundles, huts, sawmill, mine, lodge, snowflakes), a world-space panel for the selected place, and
 * screens for the HUD, menus, pause and results.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule,
  saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { disc, fitPicture, packImage, shape, template } from '../merge/common';

// ---------- the rules of the camp ----------

/** Seconds of game time in one day (06:00 to 06:00). */
export const DAY = 40;
/** Food one person eats in a day. */
export const FOOD_PER_DAY = 2.5;
/** Seconds between two newcomers while there are free beds. */
export const ARRIVE_EVERY = 8;
/** Seconds the furnace may stay out before the camp is lost. */
export const OUT_LIMIT = 30;

export interface Work { names: string[]; res: 'wood' | 'coal' | 'food'; base: number; cap: number[]; mult: number[]; cost: Array<Record<string, number>> }
/** The three work places: per-worker rate (per second), workers allowed and output by level, upgrade costs. */
export const WORK: Record<'wood' | 'coal' | 'food', Work> = {
  wood: { names: ['Pine woods', 'Sawmill', 'Big sawmill'], res: 'wood', base: 0.6, cap: [4, 6, 8], mult: [1, 1.5, 2.1], cost: [{ wood: 40 }, { wood: 80, coal: 20 }] },
  coal: { names: ['Coal heap', 'Coal mine', 'Deep mine'], res: 'coal', base: 0.3, cap: [4, 6, 8], mult: [1, 1.5, 2.1], cost: [{ wood: 45 }, { wood: 90, coal: 15 }] },
  food: { names: ['Ice hole', 'Fishing lodge', 'Hunters\' lodge'], res: 'food', base: 0.3, cap: [4, 6, 8], mult: [1, 1.5, 2.1], cost: [{ wood: 40 }, { wood: 80, coal: 15 }] },
};
/** The furnace by level (1..4): degrees of heat, coal burnt per second, the cost to reach that level. */
export const FURNACE = {
  heat: [0, 20, 32, 44, 56],
  burn: [0, 0.25, 0.3, 0.36, 0.42],
  cost: [null, null, { wood: 45, coal: 15 }, { wood: 90, coal: 35 }, { wood: 150, coal: 55 }] as Array<Record<string, number> | null>,
};
/** Huts: beds each, warmth each (degrees), cost of the first and how much each next one adds. */
export const HUT = { beds: 3, warmth: 1, wood: 25, more: 10 };

export interface Front { day: number; len: number; temp: number }
export interface SnowLevel {
  name: string; days: number; people: number;
  /** Beds at the start (tents): more than people, so the first newcomers come in at once. */
  beds: number; maxPeople: number;
  res: { wood: number; food: number; coal: number };
  temp: { day: number; night: number };
  fronts: Front[];
  goals: { people: number; furnace: number };
  pads: number; flip: boolean; yield: number;
}

export const SNOW_LEVELS: SnowLevel[] = [
  { name: 'Pine Hollow', days: 4, people: 5, beds: 8, maxPeople: 12, res: { wood: 40, food: 24, coal: 30 }, temp: { day: -8, night: -16 }, fronts: [{ day: 3, len: 30, temp: -42 }], goals: { people: 10, furnace: 2 }, pads: 4, flip: false, yield: 1 },
  { name: 'Frost Creek', days: 5, people: 5, beds: 8, maxPeople: 13, res: { wood: 35, food: 22, coal: 25 }, temp: { day: -10, night: -18 }, fronts: [{ day: 4, len: 35, temp: -46 }], goals: { people: 11, furnace: 2 }, pads: 4, flip: true, yield: 1 },
  { name: 'Iron Ridge', days: 6, people: 5, beds: 7, maxPeople: 14, res: { wood: 30, food: 22, coal: 22 }, temp: { day: -12, night: -20 }, fronts: [{ day: 3, len: 25, temp: -44 }, { day: 6, len: 30, temp: -52 }], goals: { people: 12, furnace: 3 }, pads: 4, flip: false, yield: 0.95 },
  { name: 'Whiteout Pass', days: 7, people: 5, beds: 7, maxPeople: 16, res: { wood: 30, food: 20, coal: 20 }, temp: { day: -14, night: -24 }, fronts: [{ day: 4, len: 35, temp: -52 }, { day: 7, len: 30, temp: -56 }], goals: { people: 14, furnace: 3 }, pads: 5, flip: true, yield: 0.93 },
  { name: 'Glacier Gate', days: 8, people: 6, beds: 8, maxPeople: 17, res: { wood: 28, food: 20, coal: 20 }, temp: { day: -16, night: -26 }, fronts: [{ day: 3, len: 30, temp: -48 }, { day: 6, len: 35, temp: -58 }, { day: 8, len: 30, temp: -62 }], goals: { people: 15, furnace: 4 }, pads: 5, flip: false, yield: 0.9 },
  { name: 'Last Light', days: 10, people: 6, beds: 8, maxPeople: 19, res: { wood: 25, food: 18, coal: 18 }, temp: { day: -18, night: -28 }, fronts: [{ day: 4, len: 35, temp: -56 }, { day: 7, len: 40, temp: -62 }, { day: 10, len: 30, temp: -66 }], goals: { people: 17, furnace: 4 }, pads: 5, flip: true, yield: 0.88 },
];

/** When a front starts (game seconds): late morning of its day. */
export const frontStart = (f: Front) => (f.day - 1) * DAY + 10;

/** Where everything stands on a map (the second layout is the first one mirrored). */
export interface Layout { furnace: [number, number]; wood: [number, number]; coal: [number, number]; food: [number, number]; pads: Array<[number, number]> }
const BASE_LAYOUT: Layout = {
  furnace: [0, 0.7],
  wood: [-2.35, 3.75],
  coal: [2.35, 3.75],
  food: [-2.3, -2.85],
  pads: [[2.55, 1.05], [2.6, -1.25], [0.75, -3.45], [2.55, -3.5], [-2.7, 0.85]],
};
export function layoutFor(L: SnowLevel): Layout {
  const f = (p: [number, number]): [number, number] => (L.flip ? [-p[0], p[1]] : [p[0], p[1]]);
  return { furnace: f(BASE_LAYOUT.furnace), wood: f(BASE_LAYOUT.wood), coal: f(BASE_LAYOUT.coal), food: f(BASE_LAYOUT.food), pads: BASE_LAYOUT.pads.slice(0, L.pads).map(f) };
}

/** The panel for the selected place, in world units (the camera shows x -3.9..3.9, y -8.4..8.4). */
export const PANEL = { y: -5.2, w: 7.4, h: 1.9, minus: [-2.75, -0.45] as [number, number], plus: [-1.45, -0.45] as [number, number], up: [1.45, -0.45] as [number, number], btnW: 1.1, upW: 4.2, btnH: 0.62 };

export const SNOW_OUTPOST_SOURCE = `// Camp: the furnace, the work places, the people, the days and the cold fronts in one behaviour.
// Tap a place to open its panel: + and - send people to work there or back to the fire, the long
// button builds or upgrades it. Survive the days of the map.
const LEVELS = ${JSON.stringify(SNOW_LEVELS.map((L) => ({ ...L, layout: layoutFor(L) })))};
const DAY = ${DAY}, FOOD_PER_DAY = ${FOOD_PER_DAY}, ARRIVE_EVERY = ${ARRIVE_EVERY}, OUT_LIMIT = ${OUT_LIMIT};
const WORK = ${JSON.stringify(WORK)};
const FURNACE = ${JSON.stringify(FURNACE)};
const HUT = ${JSON.stringify(HUT)};
const PANEL = ${JSON.stringify(PANEL)};
const JOBS = ["wood", "coal", "food"];
const RES_COLOR = { wood: "#C68A4E", coal: "#3A3D45", food: "#7FC8F0" };
const COATS = ["#E0533D", "#3F7CC8", "#F2B33D", "#4FA36B", "#9B59B6", "#E07AA8", "#2EB3A6"];
${PROGRESS_JS}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function frontStart(f) { return (f.day - 1) * DAY + 10; }
function costText(c) { if (!c) return ""; const out = []; if (c.wood) out.push(c.wood + " wood"); if (c.coal) out.push(c.coal + " coal"); if (c.food) out.push(c.food + " food"); return out.join(" + "); }
function canPay(st, c) { return !!c && (st.res.wood >= (c.wood || 0)) && (st.res.coal >= (c.coal || 0)) && (st.res.food >= (c.food || 0)); }
function pay(st, c) { st.res.wood -= c.wood || 0; st.res.coal -= c.coal || 0; st.res.food -= c.food || 0; }
function clock(t) {
  const h = (6 + 24 * ((t % DAY) / DAY)) % 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 6) * 10;
  return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
}
function mmss(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }

// ---------- the numbers ----------
/** 0 by day, 1 at night (dusk 18-21h, dawn 4-6h). */
function nightness(t) {
  const h = (6 + 24 * ((t % DAY) / DAY)) % 24;
  if (h >= 21 || h < 4) return 1;
  if (h >= 18) return (h - 18) / 3;
  if (h >= 4 && h < 6) return 1 - (h - 4) / 2;
  return 0;
}
function frontNow(st) { for (const f of st.L.fronts) { const a = frontStart(f); if (st.t >= a && st.t < a + f.len) return f; } return null; }
function nextFront(st) { let best = null; for (const f of st.L.fronts) { const a = frontStart(f); if (a > st.t && (!best || a < frontStart(best))) best = f; } return best; }
function outside(st) {
  const f = frontNow(st);
  if (f) return f.temp;
  const n = nightness(st.t);
  return st.L.temp.day + (st.L.temp.night - st.L.temp.day) * n;
}
function hutCount(st) { return st.huts.filter((h) => h).length; }
function beds(st) { return st.L.beds + hutCount(st) * HUT.beds; }
function hutCost(st) { return { wood: HUT.wood + HUT.more * hutCount(st) }; }
function heatNow(st) { return st.lit ? FURNACE.heat[st.furnace] : 0; }
function campTemp(st) { return outside(st) + heatNow(st) + hutCount(st) * HUT.warmth; }
function burnRate(st) { return FURNACE.burn[st.furnace] * (frontNow(st) ? 1.4 : 1); }
function workers(st, job) { return st.folk.filter((p) => p.job === job).length; }
function healthy(st, job) { return st.folk.filter((p) => p.job === job && p.hp >= 50).length; }
function idleFolk(st) { return st.folk.filter((p) => p.job === "idle"); }
function workFactor(st) {
  const T = st.temp;
  let k = T >= 0 ? 1 : T >= -10 ? 0.75 : 0.45;
  if (st.res.food <= 0) k *= 0.5;
  return k;
}
function rateOf(st, job) { const W = WORK[job]; return W.base * W.mult[st.bld[job]] * healthy(st, job) * workFactor(st) * st.L.yield; }
function eatRate(st) { return st.folk.length * FOOD_PER_DAY / DAY; }

// ---------- places and panel ----------
function placeAt(st, w) {
  const Y = st.L.layout;
  let best = null, bd = 9;
  const test = (id, p, r) => { const d = Math.hypot(w[0] - p[0], w[1] - p[1]); if (d < r && d < bd) { bd = d; best = id; } };
  // Measured from what you see: the furnace drum, the trees and rocks, the lake, a hut's walls.
  test("furnace", [Y.furnace[0], Y.furnace[1] + 0.8], 1.4);
  for (const j of JOBS) test(j, [Y[j][0], Y[j][1] + (j === "food" ? 0 : 0.35)], 1.35);
  Y.pads.forEach((p, i) => test("hut" + i, [p[0], p[1] + 0.35], 0.85));
  return best;
}
function placePos(st, id) {
  const Y = st.L.layout;
  if (id === "furnace") return Y.furnace;
  if (JOBS.indexOf(id) >= 0) return Y[id];
  const i = Number(String(id).slice(3));
  return Y.pads[i];
}
function inRect(w, cx, cy, ww, hh) { return Math.abs(w[0] - cx) <= ww / 2 && Math.abs(w[1] - cy) <= hh / 2; }
function panelButtons(st) {
  const s = st.sel;
  if (!s) return { minus: false, plus: false, up: false };
  if (JOBS.indexOf(s) >= 0) return { minus: true, plus: true, up: true };
  if (s === "furnace") return { minus: false, plus: false, up: true };
  return { minus: false, plus: false, up: !st.huts[Number(s.slice(3))] };
}
function upgradeCost(st, id) {
  if (JOBS.indexOf(id) >= 0) return WORK[id].cost[st.bld[id]] || null;
  if (id === "furnace") return FURNACE.cost[st.furnace + 1] || null;
  if (String(id).indexOf("hut") === 0) return st.huts[Number(String(id).slice(3))] ? null : hutCost(st);
  return null;
}
function refreshPanel(st, game) {
  if (st.view) return;
  const panel = game.find("Panel");
  if (!st.sel) { if (panel) panel.hide(); const ring = game.find("Select ring"); if (ring) ring.hide(); return; }
  if (panel) panel.show();
  const id = st.sel, b = panelButtons(st);
  let title = "", info = "", up = "";
  const cost = upgradeCost(st, id);
  if (JOBS.indexOf(id) >= 0) {
    const W = WORK[id], lv = st.bld[id];
    title = W.names[lv] + (lv ? "  (level " + lv + ")" : "");
    info = workers(st, id) + "/" + W.cap[lv] + " working  ·  +" + (rateOf(st, id) * DAY).toFixed(0) + " " + W.res + " a day  ·  " + idleFolk(st).length + " by the fire";
    up = cost ? W.names[lv + 1] + ": " + costText(cost) : "Fully built";
  } else if (id === "furnace") {
    title = "Furnace  (level " + st.furnace + ")";
    info = "Heat +" + FURNACE.heat[st.furnace] + "°  ·  burns " + (FURNACE.burn[st.furnace] * DAY).toFixed(0) + " coal a day" + (st.lit ? "" : "  ·  OUT!");
    up = cost ? "Level " + (st.furnace + 1) + " (+" + (FURNACE.heat[st.furnace + 1] - FURNACE.heat[st.furnace]) + "°): " + costText(cost) : "Fully built";
  } else {
    const i = Number(id.slice(3));
    title = st.huts[i] ? "Hut" : "Empty plot";
    info = st.huts[i] ? HUT.beds + " beds, +" + HUT.warmth + "° for the camp  ·  " + st.folk.length + "/" + beds(st) + " beds used" : "A hut gives " + HUT.beds + " beds: survivors come in from the snow";
    up = st.huts[i] ? "" : "Build a hut: " + costText(cost);
  }
  const set = (n, t) => { const a = game.find(n); if (a) a.setText(t); };
  set("Panel title", title); set("Panel info", info); set("Upgrade label", up);
  const vis = (n, on) => { const a = game.find(n); if (a) { if (on) a.show(); else a.hide(); } };
  vis("Minus button", b.minus); vis("Plus button", b.plus); vis("Upgrade button", b.up);
  const ub = game.find("Upgrade button");
  if (ub && b.up) ub.setColor(cost && canPay(st, cost) ? "#3FA35B" : "#56657A");
  const ring = game.find("Select ring"), p = placePos(st, id);
  if (ring && p) {
    const hut = String(id).indexOf("hut") === 0, s = id === "furnace" ? 2.7 : hut ? 1.7 : 2.7;
    ring.show(); ring.setPosition(p[0], p[1] + (id === "furnace" ? 0.6 : hut ? 0.3 : -0.25), -0.45); ring.setScale(s, 0.04, s * 0.55);
  }
}
function select(st, game, id) {
  st.sel = id;
  if (id) { game.sound("click", 0.5); const p = placePos(st, id); const a = st.placeActors[id]; if (a) a.flash("#FFFFFF", 0.1); if (p) game.burst([p[0], p[1], 2], { color: "#FFFFFF", color2: "#BFE3F5", count: 8, speed: 1.2, life: 0.4 }); }
  refreshPanel(st, game);
}

// ---------- actions ----------
function assign(st, game, job, d) {
  if (st.over || JOBS.indexOf(job) < 0) return false;
  const W = WORK[job], lv = st.bld[job];
  if (d > 0) {
    if (workers(st, job) >= W.cap[lv]) { say(game, st, job, "No room: build it up", "#FFE066"); game.sound("fail", 0.3); return false; }
    const idle = idleFolk(st).sort((a, b) => b.hp - a.hp);
    if (!idle.length) { say(game, st, job, "Nobody by the fire", "#FFE066"); game.sound("fail", 0.3); return false; }
    idle[0].job = job; idle[0].phase = "go"; idle[0].wait = 0;
    game.sound("place", 0.4);
  } else {
    const list = st.folk.filter((p) => p.job === job).sort((a, b) => a.hp - b.hp);
    if (!list.length) { game.sound("fail", 0.25); return false; }
    list[0].job = "idle"; list[0].phase = "home"; if (list[0].bundle) list[0].bundle.hide();
    game.sound("click", 0.4);
  }
  game.vibrate(8);
  syncVars(st, game); refreshPanel(st, game);
  return true;
}
function say(game, st, id, text, color) { const p = placePos(st, id) || [0, 0]; game.popText(text, [p[0], p[1] + 1.1, 6], { color: color || "#FFFFFF", size: 0.36, life: 1.1 }); }
function upgrade(st, game, id) {
  if (st.over || !id) return false;
  const cost = upgradeCost(st, id);
  if (!cost) return false;
  if (!canPay(st, cost)) { say(game, st, id, "Need " + costText(cost), "#FF8A7A"); game.sound("fail", 0.35); game.vibrate(15); return false; }
  pay(st, cost);
  const p = placePos(st, id);
  if (JOBS.indexOf(id) >= 0) {
    st.bld[id]++;
    showBuilding(st, game, id);
    say(game, st, id, WORK[id].names[st.bld[id]] + "!", "#FFE066");
  } else if (id === "furnace") {
    st.furnace++;
    showFurnace(st, game, true);
    say(game, st, id, "Furnace level " + st.furnace + "!", "#FFB347");
    game.postPulse({ bloom: 0.8 }, 0.5);
  } else {
    const i = Number(id.slice(3));
    st.huts[i] = true;
    const h = game.spawn("Hut", [p[0], p[1], 0.2 - p[1] * 0.01]);
    st.hutActors[i] = h;
    if (h) { h.setScale(0.01, 0.01, 0.01); game.tween(h, { scale: 1 }, 0.4, { ease: "back" }); }
    say(game, st, id, "+" + HUT.beds + " beds", "#FFE066");
  }
  game.sound("place", 0.7); game.sound("coin", 0.4); game.vibrate(20);
  if (p) game.burst([p[0], p[1], 3], { color: "#FFE066", color2: "#FFFFFF", count: 22, speed: 2.6, shape: "star", life: 0.7 });
  syncVars(st, game); refreshPanel(st, game);
  return true;
}
function showBuilding(st, game, id) {
  const lv = st.bld[id], p = st.L.layout[id];
  const name = id === "wood" ? "Sawmill" : id === "coal" ? "Mine" : "Lodge";
  if (lv >= 1 && !st.buildings[id]) {
    // Next to its place, on the side towards the furnace.
    const off = [(p[0] < 0 ? 1 : -1) * (id === "food" ? 1.05 : 0.95), id === "food" ? 0.25 : -0.35];
    const a = game.spawn(name, [p[0] + off[0], p[1] + off[1], 0.3 - (p[1] + off[1]) * 0.01]);
    st.buildings[id] = a;
    if (a) { a.setScale(0.01, 0.01, 0.01); game.tween(a, { scale: 1 }, 0.4, { ease: "back" }); }
  } else if (lv >= 2 && st.buildings[id]) {
    game.tween(st.buildings[id], { scale: 1.22 }, 0.35, { ease: "back" });
  }
  const lab = game.find(labelName(id));
  if (lab) lab.setText(WORK[id].names[lv]);
}
function labelName(id) { return id === "wood" ? "Woods label" : id === "coal" ? "Coal label" : "Food label"; }
function crewName(id) { return id === "wood" ? "Woods crew" : id === "coal" ? "Coal crew" : "Food crew"; }
function showFurnace(st, game, pop) {
  const f = game.find("Furnace");
  const s = 0.86 + 0.1 * st.furnace;
  if (f) { if (pop) game.tween(f, { scale: [s * 1.12, s * 1.12, 1] }, 0.12, { then: () => game.tween(f, { scale: [s, s, 1] }, 0.3, { ease: "back" }) }); else f.setScale(s, s, 1); }
  const lab = game.find("Furnace label");
  if (lab) lab.setText("Furnace " + "I".repeat(st.furnace));
}

// ---------- people ----------
function homeSpot(st, i) {
  const Y = st.L.layout.furnace, a = i * 2.39996 + 0.6, r = 1.35 + (i % 3) * 0.22;
  return [Y[0] + Math.cos(a) * r, Y[1] - 0.35 + Math.sin(a) * r * 0.6];
}
function addPerson(st, game, from) {
  const i = st.folk.length + st.dead;
  const p = { hp: 100, k: 0.85 + ((i * 37) % 31) / 100, job: "idle", phase: "home", wait: 0, x: from[0], y: from[1], tx: 0, ty: 0, a: null, bundle: null };
  p.a = game.spawn("Worker", [p.x, p.y, 1]);
  if (p.a) p.a.setColor(COATS[i % COATS.length]);
  p.bundle = game.spawn("Bundle", [p.x, p.y, 1.1]);
  if (p.bundle) p.bundle.hide();
  st.folk.push(p);
  return p;
}
function loseOne(st, game) {
  // The weakest goes first.
  let w = null;
  for (const p of st.folk) if (!w || p.hp < w.hp) w = p;
  if (!w) return;
  st.folk.splice(st.folk.indexOf(w), 1);
  st.dead++;
  if (w.a) {
    w.a.setColor("#BFE3F5"); w.a.flash("#FFFFFF", 0.2);
    game.burst([w.x, w.y, 2], { color: "#BFE3F5", color2: "#FFFFFF", count: 18, speed: 1.6, shape: "star", life: 0.8 });
    const a = w.a;
    game.wait(0.7, () => a.destroy());
  }
  if (w.bundle) w.bundle.destroy();
  if (!st.view) {
    game.popText("A survivor froze", [w.x, w.y + 0.8, 6], { color: "#BFE3F5", size: 0.4, life: 1.4 });
    game.sound("fail", 0.6); game.vibrate(40);
  }
}
function movePeople(st, game, dt) {
  const Y = st.L.layout;
  st.folk.forEach((p, i) => {
    const slow = (p.hp < 50 ? 0.5 : 1) * (st.res.food <= 0 ? 0.6 : 1);
    const speed = 1.5 * slow;
    let target;
    if (p.job === "idle" || p.hp < 50) { target = homeSpot(st, i); if (p.bundle) p.bundle.hide(); }
    else {
      const spot = Y[p.job];
      if (p.phase !== "back") p.phase = p.phase === "work" ? "work" : "go";
      if (p.phase === "go") target = [spot[0] + ((i * 0.37) % 1 - 0.5) * 1.1, spot[1] - 0.45 + ((i * 0.53) % 1 - 0.5) * 0.5];
      else if (p.phase === "work") target = [p.x, p.y];
      else target = [Y.furnace[0] + (p.job === "wood" ? -0.7 : p.job === "coal" ? 0.7 : 0), Y.furnace[1] - 1.05];
    }
    const dx = target[0] - p.x, dy = target[1] - p.y, d = Math.hypot(dx, dy);
    if (d > 0.04) {
      const s = Math.min(d, speed * dt);
      p.x += dx / d * s; p.y += dy / d * s;
    } else if (p.job !== "idle" && p.hp >= 50) {
      if (p.phase === "go") { p.phase = "work"; p.wait = 1.4 + (i % 3) * 0.3; }
      else if (p.phase === "work") { p.wait -= dt; if (p.wait <= 0) { p.phase = "back"; if (p.bundle) { p.bundle.show(); p.bundle.setColor(RES_COLOR[p.job]); } } }
      else if (p.phase === "back") { p.phase = "go"; if (p.bundle) p.bundle.hide(); }
    }
    const bob = p.phase === "work" && p.job !== "idle" ? Math.abs(Math.sin(st.clock * 9 + i)) * 0.06 : (d > 0.04 ? Math.abs(Math.sin(st.clock * 12 + i)) * 0.05 : 0);
    if (p.a) p.a.setPosition(p.x, p.y + bob, 1.5 - p.y * 0.02);
    if (p.bundle) p.bundle.setPosition(p.x, p.y + 0.36 + bob, 1.52 - p.y * 0.02);
  });
}

// ---------- the simulation ----------
function step(st, game, dt) {
  st.t += dt;
  // The furnace eats coal, then wood at twice the amount.
  const need = burnRate(st) * dt;
  const wasLit = st.lit;
  if (st.res.coal >= need) { st.res.coal -= need; st.lit = true; st.onWood = false; }
  else if (st.res.wood >= need * 2) { st.res.wood -= need * 2; st.lit = true; if (!st.onWood && !st.view) { st.onWood = true; game.popText("Out of coal: burning wood!", [0, 2.7, 6], { color: "#FFB347", size: 0.42, life: 1.6 }); game.sound("fail", 0.4); } }
  else { st.lit = false; }
  if (wasLit && !st.lit && !st.view) { game.popText("The furnace went out!", [0, 2.7, 6], { color: "#FF6B5A", size: 0.5, life: 1.8 }); game.sound("over", 0.6); game.shake(0.12, 0.3); }
  if (!wasLit && st.lit && st.t > 0.5 && !st.view) { game.popText("Fire's back!", [0, 2.7, 6], { color: "#FFB347", size: 0.45 }); game.sound("whoosh", 0.5); }
  st.outFor = st.lit ? 0 : st.outFor + dt;
  st.temp = campTemp(st);
  // Work.
  for (const j of JOBS) {
    const got = rateOf(st, j) * dt;
    st.res[j] += got;
    st.made[j] += got;
    st.gain[j] += got;
    if (st.gain[j] >= 5) {
      st.gain[j] -= 5;
      const p = st.L.layout[j];
      if (!st.view) game.popText("+5 " + j, [p[0], p[1] + 0.9, 6], { color: j === "wood" ? "#FFD7A0" : j === "coal" ? "#D0D6E0" : "#BFEFFF", size: 0.34, life: 0.9 });
    }
  }
  // Everyone eats.
  st.res.food = Math.max(0, st.res.food - eatRate(st) * dt);
  // Warmth and hunger.
  const T = st.temp, fed = st.res.food > 0;
  for (const p of st.folk) {
    if (T < -10) p.hp -= (-10 - T) * 0.6 * p.k * dt;
    else if (fed) p.hp = Math.min(100, p.hp + 4 * dt);
    if (!fed) p.hp -= 0.8 * dt;
  }
  if (!fed && st.fed !== false && !st.view) { game.popText("Out of food: people go hungry!", [0, 2.7, 6], { color: "#FF8A7A", size: 0.42, life: 1.8 }); game.sound("fail", 0.5); }
  st.fed = fed;
  while (st.folk.some((p) => p.hp <= 0)) loseOne(st, game);
  // Newcomers walk in while there are beds, warmth and food.
  st.arrive += dt;
  if (st.arrive >= ARRIVE_EVERY) {
    st.arrive = 0;
    if (st.folk.length < beds(st) && st.folk.length + st.dead < st.L.maxPeople && st.lit && T >= -10 && fed) {
      const side = st.folk.length % 2 ? 1 : -1;
      const p = addPerson(st, game, [side * 4.3, -1.6 + (st.folk.length % 3)]);
      if (!st.view) { game.popText("A survivor arrived!", [p.x * 0.6, p.y + 0.8, 6], { color: "#FFE066", size: 0.4 }); game.sound("cheer", 0.35); }
    }
  }
  // The front.
  const f = frontNow(st);
  if (f && st.front !== f) {
    st.front = f; st.fronts++;
    if (!st.view) {
      game.flash("#FFFFFF", 0.5); game.shake(0.3, 0.8); game.sound("whoosh", 0.9); game.vibrate(60);
      game.popText("COLD FRONT!", [0, 2.2, 6], { color: "#BFE3F5", size: 0.9, life: 2 });
      game.postPulse({ fringing: 0.6, vignette: 0.5 }, 1.2);
    }
  } else if (!f && st.front) {
    st.front = null;
    if (!st.view) { game.popText("The front has passed", [0, 2.2, 6], { color: "#FFE066", size: 0.55, life: 1.6 }); game.sound("cheer", 0.6); }
  }
}

function syncVars(st, game) {
  if (st.view) return;
  const day = Math.min(st.L.days, Math.floor(st.t / DAY) + 1);
  const T = Math.round(st.temp);
  const put = (n, v) => { if (game.get(n) !== v) game.set(n, v); };
  put("day", day); put("clock", clock(st.t));
  put("wood", Math.floor(st.res.wood)); put("food", Math.floor(st.res.food)); put("coal", Math.floor(st.res.coal));
  put("people", st.folk.length); put("beds", beds(st)); put("temp", T);
  put("mood", !st.lit ? "Furnace out!" : T >= 0 ? "Warm" : T >= -10 ? "Chilly" : "Freezing!");
  const f = frontNow(st), nf = nextFront(st);
  put("frontLine", f ? "❄ BLIZZARD  " + Math.round(f.temp) + "°  ·  " + mmss(frontStart(f) + f.len - st.t) + " left" : nf ? "❄ Cold front in " + mmss(frontStart(nf) - st.t) + "  (" + nf.temp + "°)" : "No more fronts: hold on!");
  const g = st.L.goals;
  put("goalLine", (day >= st.L.days ? "☑" : "☐") + " Survive " + st.L.days + " days   " + (st.folk.length >= g.people ? "☑" : "☐") + " " + g.people + " people   " + (st.furnace >= g.furnace ? "☑" : "☐") + " Furnace " + "I".repeat(g.furnace));
  for (const j of JOBS) { const c = game.find(crewName(j)); if (c) c.setText(workers(st, j) + "/" + WORK[j].cap[st.bld[j]] + " working"); }
  // A game feed's score: 10 a survivor and 50 a full day survived.
  if (st.feedRun) put("score", st.folk.length * 10 + Math.min(st.L.days, Math.floor(st.t / DAY)) * 50);
}

function looks(st, game, dt) {
  // Night darkens the camp; the blizzard whitens it; the furnace glow breathes.
  const n = nightness(st.t);
  const night = game.find("Night");
  if (night) night.setOpacity(0.5 * n);
  const f = frontNow(st);
  st.bliz += ((f ? 1 : 0) - st.bliz) * Math.min(1, dt * 1.5);
  const bl = game.find("Blizzard");
  if (bl) bl.setOpacity(0.3 * st.bliz);
  const glow = game.find("Glow");
  if (glow) {
    const pulse = 1 + Math.sin(st.clock * 3) * 0.06;
    const s = (1.6 + 0.35 * st.furnace) * pulse;
    glow.setScale(s, 0.04, s);
    glow.setOpacity(st.lit ? 0.32 + 0.22 * n : 0);
  }
  const warm = game.find("Warmth");
  if (warm) { const s = st.lit ? 3.2 + 0.55 * st.furnace : 0.01; warm.setScale(s, 0.04, s * 0.62); }
  for (const n2 of ["Flame 1", "Flame 2", "Flame 3", "Smoke"]) { const a = game.find(n2); if (a) { if (st.lit) a.show(); else a.hide(); } }
  const fl = game.find("Flame 1");
  if (fl && st.lit) fl.setScale(0.55 + Math.sin(st.clock * 11) * 0.06, 0.8 + Math.sin(st.clock * 7) * 0.12, 0.55);
  // Snow falls (sideways and fast in a blizzard).
  const wind = 0.4 + 3.2 * st.bliz, fall = 0.9 + 2.2 * st.bliz;
  for (const fl2 of st.flakes) {
    fl2.y -= fall * fl2.s * dt; fl2.x += (wind * fl2.s + Math.sin(st.clock * 1.3 + fl2.ph) * 0.25) * dt;
    if (fl2.y < -7) { fl2.y = 7.5; fl2.x = -4 + ((fl2.ph * 7.13) % 8); }
    if (fl2.x > 4.2) fl2.x -= 8.4;
    if (fl2.a) fl2.a.setPosition(fl2.x, fl2.y, 4.2);
  }
}

// ---------- the feed's preview card: a bot plays ----------
// One move a second, like a player: it picks a place (its panel opens) and sends or calls back a
// worker, keeping the furnace in coal and everyone fed, the rest on wood; it raises the furnace
// before the front and builds huts when the beds run short.
function demoStep(st, game, dt) {
  st.botT -= dt;
  if (st.botT > 0) return;
  st.botT = 1;
  const pw = (j) => WORK[j].base * WORK[j].mult[st.bld[j]] * st.L.yield;
  const cap = (j) => WORK[j].cap[st.bld[j]];
  const want = { coal: 0, food: 0, wood: 0 };
  let left = st.folk.length;
  const give = (j, n) => { const k = Math.max(0, Math.min(n, cap(j) - want[j], left)); want[j] += k; left -= k; };
  give("coal", Math.ceil(burnRate(st) / pw("coal")) + 1);
  give("food", Math.ceil(eatRate(st) / pw("food")) + (st.res.food < 10 ? 1 : 0));
  give("wood", left); give("coal", left);
  const fr = frontNow(st) || nextFront(st);
  const freeHut = st.huts.findIndex((h) => !h);
  let goal = null;
  if (st.furnace < 2 || (fr && st.furnace < 3 && frontStart(fr) - st.t < 40)) goal = "furnace";
  else if (freeHut >= 0 && st.folk.length + 1 >= beds(st) && st.folk.length + st.dead < st.L.maxPeople) goal = "hut" + freeHut;
  const cost = goal ? upgradeCost(st, goal) : null;
  if (cost && canPay(st, cost)) { select(st, game, goal); upgrade(st, game, goal); return; }
  for (const j of JOBS) if (workers(st, j) > want[j]) { select(st, game, j); assign(st, game, j, -1); return; }
  for (const j of JOBS) if (workers(st, j) < want[j] && idleFolk(st).length) { select(st, game, j); assign(st, game, j, 1); return; }
}

function finish(st, game, won, why) {
  if (st.over) return;
  st.over = true;
  st.sel = null; refreshPanel(st, game);
  const n = st.levelNo, g = st.L.goals;
  const saved = st.folk.length;
  const stars = won ? 1 + (saved >= g.people ? 1 : 0) + (st.furnace >= g.furnace ? 1 : 0) : 0;
  st.stars = stars;
  game.set("won", won);
  game.set("resultStars", starLine(stars));
  if (won) {
    const better = recordLevel(game, n, stars, saved, saved + " saved", false);
    game.set("resultTitle", stars === 3 ? "The camp thrives!" : "You made it!");
    game.set("resultLine1", saved + " survivors after " + st.L.days + " days");
    game.set("resultLine2", (saved >= g.people ? "☑" : "☐") + " " + g.people + " people   " + (st.furnace >= g.furnace ? "☑" : "☐") + " Furnace " + "I".repeat(g.furnace) + (better ? "   ·  New best!" : ""));
    game.set("canNext", n < LEVELS.length);
    game.sound("clear", 0.9); game.flash("#FFF4D6", 0.3);
    const Y = st.L.layout.furnace;
    game.burst([Y[0], Y[1] + 1, 6], { color: "#FFB347", color2: "#FFE066", count: 80, speed: 6, shape: "star" });
  } else {
    game.set("resultTitle", why === "fire" ? "The fire died" : "The camp froze");
    game.set("resultLine1", "Day " + Math.min(st.L.days, Math.floor(st.t / DAY) + 1) + " of " + st.L.days + "  ·  " + saved + " left");
    game.set("resultLine2", why === "fire" ? "Tip: keep people on coal; wood burns twice as fast" : "Tip: raise the furnace before the front hits");
    game.set("canNext", false);
    game.sound("over", 0.8); game.shake(0.2, 0.5);
  }
  game.wait(won ? 1.1 : 0.9, () => game.showScreen("Results"));
}

behaviour("Camp", {
  settings: { level: 0, view: 0 },
  start(me, game) {
    const st = this;
    st.view = Math.round(Number(st.view) || 0);
    let n = Math.round(Number(st.level) || 0) || Math.round(Number(game.get("level") || 1));
    if (!(n >= 1 && n <= LEVELS.length)) n = 1;
    st.levelNo = n; st.L = LEVELS[n - 1];
    st.t = 0; st.clock = 0; st.over = false; st.sel = null; st.lit = true; st.onWood = false; st.outFor = 0;
    st.res = { wood: st.L.res.wood, food: st.L.res.food, coal: st.L.res.coal };
    st.made = { wood: 0, food: 0, coal: 0 }; st.gain = { wood: 0, food: 0, coal: 0 };
    st.bld = { wood: 0, coal: 0, food: 0 }; st.furnace = 1; st.buildings = {};
    st.huts = st.L.layout.pads.map(() => false); st.hutActors = [];
    st.folk = []; st.dead = 0; st.arrive = 0; st.front = null; st.fronts = 0; st.bliz = 0; st.speed = 1; st.stars = 0;
    // In a game feed: a real run (the first map; score: 10 a survivor and 50 a day survived) or the
    // preview card (a bot runs the camp).
    st.feedRun = !st.view && game.feed.mode === "play"; st.demo = !st.view && game.feed.mode === "preview"; st.botT = 1.2; st.press = null;
    st.temp = campTemp(st);
    // Move the places into this map's layout.
    const Y = st.L.layout;
    const place = (name, p) => { const a = game.find(name); if (a) a.setPosition(p[0], p[1], 0); return a; };
    st.placeActors = { furnace: place("Furnace", Y.furnace), wood: place("Woods", Y.wood), coal: place("Coal heap", Y.coal), food: place("Ice hole", Y.food) };
    for (let i = 0; i < 5; i++) {
      const pad = game.find("Hut pad " + (i + 1));
      if (!pad) continue;
      if (i < Y.pads.length) { pad.setPosition(Y.pads[i][0], Y.pads[i][1], 0); pad.show(); st.placeActors["hut" + i] = pad; } else pad.hide();
    }
    const warm = game.find("Warmth"); if (warm) warm.setPosition(Y.furnace[0], Y.furnace[1] - 0.4, -1.5);
    const glow = game.find("Glow"); if (glow) glow.setPosition(Y.furnace[0], Y.furnace[1] + 0.2, 4.5);
    showFurnace(st, game, false);
    for (let i = 0; i < st.L.people; i++) { const h = homeSpot(st, i); addPerson(st, game, h); }
    st.flakes = [];
    for (let i = 0; i < 34; i++) { const fl = { x: -4 + (i * 2.37) % 8, y: -7 + (i * 4.91) % 14.5, s: 0.6 + (i % 5) * 0.12, ph: i * 1.7, a: game.spawn("Flake", [0, 0, 4.2]) }; if (fl.a) { const k = 0.07 * (0.8 + (i % 4) * 0.25); fl.a.setScale(k, 0.04, k); } st.flakes.push(fl); }
    if (st.view) {
      // The title camp: a busy outpost with huts, a sawmill and a warm furnace.
      st.furnace = 2; showFurnace(st, game, false);
      st.res = { wood: 500, food: 500, coal: 500 };
      for (const i of [0, 1]) { st.huts[i] = true; const p = Y.pads[i]; st.hutActors[i] = game.spawn("Hut", [p[0], p[1], 0.2 - p[1] * 0.01]); }
      st.bld.wood = 1; showBuilding(st, game, "wood");
      st.folk.forEach((p, i) => { p.job = JOBS[i % 3]; });
    } else {
      game.set("level", n); game.set("levelName", st.L.name); game.set("days", st.L.days); game.set("speed", 1);
      game.set("won", false); game.set("canNext", false);
      game.wait(0.3, () => game.popText(st.L.name, [0, 2.6, 6], { color: "#FFFFFF", size: 0.8, life: 1.6 }));
      game.wait(1.4, () => game.popText("Tap a place to put people to work", [0, 1.8, 6], { color: "#FFE066", size: 0.38, life: 2.2 }));
    }
    for (const j of JOBS) { const lab = game.find(labelName(j)); if (lab) lab.setText(WORK[j].names[st.bld[j]]); }
    syncVars(st, game);
    refreshPanel(st, game);
    me.speedUp = () => { if (st.demo) return; st.speed = st.speed >= 3 ? 1 : st.speed + 1; game.set("speed", st.speed); game.sound("click", 0.5); };
    st.core = {
      assign: (job, d) => assign(st, game, job, d),
      upgrade: (id) => upgrade(st, game, id),
      select: (id) => select(st, game, id),
      upgradeCost: (id) => upgradeCost(st, id),
      workers: (job) => workers(st, job),
      idle: () => idleFolk(st).length,
      rate: (job) => rateOf(st, job),
      burn: () => burnRate(st),
      eat: () => eatRate(st),
      beds: () => beds(st),
      camp: () => campTemp(st),
      outside: () => outside(st),
      nextFront: () => nextFront(st),
      frontNow: () => frontNow(st),
      frontStart: (f) => frontStart(f),
      placeAt: (w) => placeAt(st, w),
    };
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 1 / 20);
    st.clock += dt;
    if (!st.over) {
      const k = st.view ? 1 : st.speed;
      // Small steps keep the numbers the same at any speed.
      for (let i = 0; i < k; i++) step(st, game, dt);
      if (st.demo) demoStep(st, game, dt);
      if (st.view) { if (st.t > DAY * 50) st.t = 0; st.res.coal = Math.max(st.res.coal, 100); st.res.food = Math.max(st.res.food, 100); }
      movePeople(st, game, dt * (st.view ? 1 : Math.min(2, st.speed)));
      syncVars(st, game);
      if (st.sel) { st.panelT = (st.panelT || 0) + dt; if (st.panelT > 0.25) { st.panelT = 0; refreshPanel(st, game); } }
      if (!st.view) {
        if (!st.folk.length) finish(st, game, false, "cold");
        else if (st.outFor >= OUT_LIMIT) finish(st, game, false, "fire");
        else if (st.t >= st.L.days * DAY) finish(st, game, true);
      }
    }
    looks(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.view || st.demo || st.over || !p || !p.world) return;
      // In a game feed a touch may be the feed's swipe: it acts on the release (see pointerUp).
      if (st.feedRun) { st.press = [p.world[0], p.world[1]]; return; }
      tapCamp(st, game, p.world);
    },
    pointerUp(me, game, p) {
      const st = this, at = st.press;
      st.press = null;
      // A cancelled release is a vertical swipe the feed took (to the next game): nothing happens.
      if (!st.feedRun || !at || st.over || !p || p.cancelled) return;
      tapCamp(st, game, at);
    },
  },
});

// A tap on the camp: a panel button, the selected place again (one more worker) or a place to select.
function tapCamp(st, game, w) {
  if (st.sel && inRect(w, 0, PANEL.y, PANEL.w, PANEL.h)) {
    const b = panelButtons(st), by = PANEL.y + PANEL.minus[1];
    if (b.minus && inRect(w, PANEL.minus[0], by, PANEL.btnW, PANEL.btnH + 0.2)) assign(st, game, st.sel, -1);
    else if (b.plus && inRect(w, PANEL.plus[0], by, PANEL.btnW, PANEL.btnH + 0.2)) assign(st, game, st.sel, 1);
    else if (b.up && inRect(w, PANEL.up[0], by, PANEL.upW, PANEL.btnH + 0.2)) upgrade(st, game, st.sel);
    return;
  }
  const id = placeAt(st, w);
  if (id && id === st.sel && JOBS.indexOf(id) >= 0) { assign(st, game, id, 1); return; }
  select(st, game, id);
}
`;

// ---------- the project ----------

const C = {
  bg: '#DCEBF5', snow: '#EAF3FA', patch: '#D3E4F0', shade: '#C4D8E8', ice: '#BFE3F5', iceDeep: '#8CC7E6', hole: '#2E4A66',
  pine: '#2F6B5A', pineDark: '#24584A', trunk: '#6B4A33', rock: '#7D8996', rockDark: '#5E6874', coal: '#2B2D33',
  iron: '#3A3F4B', ironLight: '#59606E', brick: '#9A5A44', fire: '#FF8A2B', fire2: '#FFD25A', glow: '#FF9A3C',
  wall: '#B07A4F', wallDark: '#8A5C3A', roof: '#7A4A32', window: '#FFD66B', panel: '#1F3347', panelEdge: '#9CC8E6', text: '#24384C',
};
const POST: PostSettings = { enabled: true, bloom: 0.35, bloomThreshold: 0.72, vignette: 0.3, saturation: 1.08, contrast: 1.04, brightness: 1.02, fringing: 0, sharpen: 0.15 };
const ORTHO = 8.4;
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFB347', dim: '#DCEBF5', panel: 'rgba(22,40,60,0.9)', gold: '#FFD25A' };

/** A cone seen from the front: a flat triangle (pines, roofs, flames). */
function tri(name: string, pos: Vec3, w: number, h: number, color: string, o: Parameters<typeof shape>[5] = {}): SceneObject {
  return shape(name, 'cone', pos, [w, h, w * 0.2], color, { unlit: true, ...o });
}
/** A flat oval (a disc squashed in y). */
function oval(name: string, pos: Vec3, w: number, h: number, color: string, o: Parameters<typeof shape>[5] = {}): SceneObject {
  return shape(name, 'cylinder', pos, [w, 0.04, h], color, { unlit: true, rot: [90, 0, 0], ...o });
}
const kid = <T extends SceneObject>(o: T, parent: SceneObject): T => { o.parent = parent.id; o.ignoreTaps = true; return o; };

/** A pine with a snowy top, standing on its foot (local to `parent`). */
function pine(name: string, parent: SceneObject, x: number, y: number, s: number): SceneObject[] {
  const z = 0.1 - y * 0.02;
  return [
    kid(quad(`${name} trunk`, [x, y + 0.12 * s, z], 0.14 * s, 0.3 * s, C.trunk, { batch: true }), parent),
    kid(tri(`${name} low`, [x, y + 0.55 * s, z + 0.01], 0.95 * s, 0.75 * s, C.pineDark, { batch: true }), parent),
    kid(tri(`${name} mid`, [x, y + 0.9 * s, z + 0.02], 0.75 * s, 0.65 * s, C.pine, { batch: true }), parent),
    kid(tri(`${name} top`, [x, y + 1.2 * s, z + 0.03], 0.48 * s, 0.5 * s, C.pine, { batch: true }), parent),
    kid(tri(`${name} snow`, [x, y + 1.33 * s, z + 0.04], 0.26 * s, 0.24 * s, '#FFFFFF', { batch: true }), parent),
  ];
}

/** The ground: snow with soft drifts, a few pines and rocks around the edge, footpaths to the furnace. */
function ground(prefix: string): SceneObject[] {
  const g = newObject('group', `${prefix}Scenery`, [0, 0, 0]);
  g.about = 'The snowy clearing around the camp. Decoration.';
  const out: SceneObject[] = [g, kid(quad(`${prefix}Snow`, [0, 0, -3], 12, 18, C.snow, { about: 'Snow.' }), g)];
  const drifts: Array<[number, number, number, number]> = [[-2.6, 6.2, 3.2, 1.2], [2.8, 5.6, 2.6, 1.0], [-3.2, -0.8, 1.6, 2.4], [3.3, -5.2, 2.2, 1.2], [0.4, -6.6, 4.2, 1.3], [-1.2, 2.2, 1.4, 0.6], [1.6, 2.4, 1.2, 0.5], [-0.6, -4.8, 2.0, 0.7]];
  drifts.forEach(([x, y, w, h], i) => out.push(kid(oval(`${prefix}Drift ${i + 1}`, [x, y, -2.8], w, h, i % 2 ? C.patch : C.shade, { batch: true }), g)));
  // Pines along the top and the sides frame the clearing.
  const rim: Array<[number, number, number]> = [[-3.6, 5.4, 1.0], [-1.0, 5.9, 0.8], [0.6, 5.6, 0.9], [3.5, 5.3, 1.1], [-3.7, -4.6, 1.0], [3.7, -4.3, 0.9], [-3.8, 2.4, 0.8], [3.8, 2.8, 0.85], [-0.2, 6.3, 0.7], [1.9, 6.4, 0.7]];
  rim.forEach(([x, y, s], i) => out.push(...pine(`${prefix}Rim pine ${i + 1}`, g, x, y, s)));
  return out;
}

/** The furnace: a brick base, an iron drum with a fire mouth, a chimney with smoke, flames. Its origin is its foot. */
function furnace(prefix: string, about: string): SceneObject[] {
  const f = newObject('group', `${prefix}Furnace`, [0, 0.7, 0]);
  f.about = about;
  const k = (o: SceneObject) => kid(o, f);
  const smoke = newObject('effect', `${prefix}Smoke`, [0.55, 2.35, 0.5]);
  smoke.parent = f.id;
  smoke.effect = { type: 'smoke', color: '#8E99A6', color2: '#E6EDF3', rate: 14, count: 20, size: 0.35, life: 2.2, speed: 0.9, autoplay: true };
  return [
    f,
    k(oval(`${prefix}Furnace shadow`, [0, -0.05, -0.2], 2.3, 0.7, C.shade)),
    k(quad(`${prefix}Furnace base`, [0, 0.12, 0.1], 2.1, 0.3, C.brick)),
    k(quad(`${prefix}Furnace drum`, [0, 0.85, 0.12], 1.6, 1.3, C.iron)),
    k(quad(`${prefix}Furnace band 1`, [0, 0.4, 0.13], 1.7, 0.1, C.ironLight)),
    k(quad(`${prefix}Furnace band 2`, [0, 1.35, 0.13], 1.7, 0.1, C.ironLight)),
    k(oval(`${prefix}Furnace dome`, [0, 1.5, 0.11], 1.6, 0.55, C.iron)),
    k(quad(`${prefix}Chimney`, [0.55, 1.95, 0.1], 0.3, 0.9, C.ironLight)),
    k(quad(`${prefix}Chimney cap`, [0.55, 2.4, 0.11], 0.42, 0.12, C.iron)),
    k(quad(`${prefix}Fire mouth`, [0, 0.72, 0.14], 0.9, 0.62, '#4A1E10')),
    k(tri(`${prefix}Flame 1`, [0, 0.62, 0.16], 0.55, 0.8, C.fire)),
    k(tri(`${prefix}Flame 2`, [-0.2, 0.6, 0.17], 0.3, 0.45, C.fire2)),
    k(tri(`${prefix}Flame 3`, [0.2, 0.6, 0.17], 0.28, 0.5, C.fire2)),
    k(words(`${prefix}Furnace label`, 'Furnace I', [0, -0.42, 0.3], 0.3, C.text)),
    smoke,
  ];
}

/** The woods: four pines and a chopping stump; the label and crew count sit under it. */
function woods(prefix: string): SceneObject[] {
  const g = newObject('group', `${prefix}Woods`, [-2.35, 3.75, 0]);
  g.about = 'The pine woods: workers here bring in wood. Tap it to send people or build a sawmill.';
  const out: SceneObject[] = [g, kid(oval(`${prefix}Woods ground`, [0, -0.25, -0.5], 2.3, 0.9, C.patch), g)];
  ([[-0.65, 0.05, 0.95], [0.1, 0.25, 1.15], [0.75, -0.05, 0.9], [-0.15, -0.35, 0.8]] as const).forEach(([x, y, s], i) => out.push(...pine(`${prefix}Woods pine ${i + 1}`, g, x, y, s)));
  out.push(kid(quad(`${prefix}Woods stump`, [0.55, -0.55, 0.2], 0.32, 0.18, C.trunk), g));
  out.push(kid(quad(`${prefix}Woods logs`, [-0.7, -0.6, 0.2], 0.5, 0.16, '#C68A4E'), g));
  out.push(kid(words(`${prefix}Woods label`, 'Pine woods', [0, -0.92, 0.5], 0.28, C.text), g));
  out.push(kid(words(`${prefix}Woods crew`, '0/4 working', [0, -1.22, 0.5], 0.22, '#3F6D8C'), g));
  return out;
}
function coalHeap(prefix: string): SceneObject[] {
  const g = newObject('group', `${prefix}Coal heap`, [2.35, 3.75, 0]);
  g.about = 'The coal heap: workers here dig coal for the furnace. Tap it to send people or dig a mine.';
  const out: SceneObject[] = [g, kid(oval(`${prefix}Coal ground`, [0, -0.25, -0.5], 2.3, 0.9, C.shade), g)];
  ([[-0.6, 0.1, 0.9, 0.65, C.rock], [0.45, 0.2, 1.1, 0.85, C.rockDark], [0.0, -0.15, 1.2, 0.6, C.coal], [0.75, -0.25, 0.6, 0.4, C.coal], [-0.75, -0.3, 0.5, 0.32, C.rockDark]] as const)
    .forEach(([x, y, w, h, c], i) => out.push(kid(oval(`${prefix}Coal rock ${i + 1}`, [x, y, 0.05 + i * 0.01], w, h, c), g)));
  ([[-0.5, 0.35], [0.5, 0.55], [0.05, 0.1]] as const).forEach(([x, y], i) => out.push(kid(oval(`${prefix}Coal snow ${i + 1}`, [x, y, 0.12], 0.4, 0.14, '#FFFFFF'), g)));
  out.push(kid(words(`${prefix}Coal label`, 'Coal heap', [0, -0.92, 0.5], 0.28, C.text), g));
  out.push(kid(words(`${prefix}Coal crew`, '0/4 working', [0, -1.22, 0.5], 0.22, '#3F6D8C'), g));
  return out;
}
function iceHole(prefix: string, fish: ReturnType<typeof packImage>): SceneObject[] {
  const g = newObject('group', `${prefix}Ice hole`, [-2.3, -2.85, 0]);
  g.about = 'The frozen lake: workers here fish through the ice for food. Tap it to send people or build a lodge.';
  return [
    g,
    kid(oval(`${prefix}Lake`, [0, 0, -0.5], 2.5, 1.5, C.ice), g),
    kid(oval(`${prefix}Lake shine`, [-0.4, 0.3, -0.45], 1.0, 0.35, '#E3F5FD'), g),
    kid(oval(`${prefix}Hole rim`, [0.15, -0.1, -0.4], 0.75, 0.42, C.iceDeep), g),
    kid(oval(`${prefix}Hole`, [0.15, -0.1, -0.38], 0.55, 0.3, C.hole), g),
    kid(quad(`${prefix}Rod`, [0.55, 0.25, -0.3], 0.05, 0.8, C.trunk, { rot: -30 }), g),
    kid(fitPicture(`${prefix}Fish`, fish, [-0.55, -0.25, -0.2], 0.5, { rot: 20 }), g),
    kid(words(`${prefix}Food label`, 'Ice hole', [0, -0.98, 0.5], 0.28, C.text), g),
    kid(words(`${prefix}Food crew`, '0/4 working', [0, -1.28, 0.5], 0.22, '#3F6D8C'), g),
  ];
}
/** An empty plot for a hut: a trodden circle and a little stake. */
function pad(prefix: string, i: number): SceneObject[] {
  const g = newObject('group', `${prefix}Hut pad ${i}`, [0, 0, 0]);
  g.about = 'A plot for a hut. Tap it to build one (more beds, a little more warmth).';
  return [
    g,
    kid(oval(`${prefix}Hut pad ${i} snow`, [0, -0.1, -0.6], 1.3, 0.55, C.shade, { batch: true }), g),
    kid(quad(`${prefix}Hut pad ${i} stake`, [-0.42, 0.12, -0.5], 0.07, 0.45, C.trunk, { batch: true }), g),
    kid(quad(`${prefix}Hut pad ${i} flag`, [-0.3, 0.28, -0.5], 0.2, 0.12, '#E0533D', { batch: true }), g),
  ];
}

/** Templates the Camp script copies. */
function templates(): SceneObject[] {
  const out: SceneObject[] = [];
  const t = (o: SceneObject, about: string) => { out.push(template(o, about)); o.ignoreTaps = true; return o; };
  // A little person in a coat, hood and scarf (the script tints the coat).
  const w = t(quad('Worker', [0, 0, 0], 0.3, 0.32, '#E0533D'), 'Template: a survivor (the script tints the coat and walks it between the fire and the work places).');
  out.push(
    kid(oval('Worker head', [0, 0.25, 0.01], 0.24, 0.24, '#F2C9A0'), w),
    kid(quad('Worker hood', [0, 0.36, 0.02], 0.26, 0.08, '#5A3B2A'), w),
    kid(quad('Worker scarf', [0, 0.12, 0.02], 0.3, 0.06, '#FFFFFF'), w),
    kid(quad('Worker boots', [0, -0.17, 0.01], 0.26, 0.06, '#3A2A20'), w),
  );
  t(quad('Bundle', [0, 0, 0], 0.26, 0.16, '#C68A4E'), 'Template: what a worker carries back to the fire (tinted by the resource).');
  t(oval('Flake', [0, 0, 0], 0.07, 0.07, '#FFFFFF', { batch: true }), 'Template: a snowflake.');
  // A hut: log walls, a snowy roof, a warm window and a door.
  const hut = t(newObject('group', 'Hut', [0, 0, 0]), 'Template: a hut (three beds).');
  out.push(
    kid(oval('Hut shadow', [0, -0.05, -0.05], 1.4, 0.4, C.shade), hut),
    kid(quad('Hut walls', [0, 0.32, 0], 1.1, 0.62, C.wall), hut),
    kid(quad('Hut log 1', [0, 0.2, 0.01], 1.1, 0.05, C.wallDark), hut),
    kid(quad('Hut log 2', [0, 0.42, 0.01], 1.1, 0.05, C.wallDark), hut),
    kid(tri('Hut roof', [0, 0.92, 0.02], 1.45, 0.65, C.roof), hut),
    kid(tri('Hut roof snow', [0, 1.06, 0.03], 1.0, 0.4, '#FFFFFF'), hut),
    kid(quad('Hut door', [-0.22, 0.2, 0.03], 0.24, 0.36, '#4A2F20'), hut),
    kid(quad('Hut window', [0.26, 0.36, 0.03], 0.24, 0.2, C.window), hut),
  );
  // Sawmill: a shed with a big round saw.
  const mill = t(newObject('group', 'Sawmill', [0, 0, 0]), 'Template: the sawmill (more wood per worker).');
  out.push(
    kid(quad('Sawmill shed', [0, 0.3, 0], 0.9, 0.6, C.wall), mill),
    kid(tri('Sawmill roof', [0, 0.78, 0.01], 1.15, 0.45, C.roof), mill),
    kid(tri('Sawmill roof snow', [0, 0.88, 0.02], 0.7, 0.25, '#FFFFFF'), mill),
    kid(oval('Sawmill blade', [0.45, 0.25, 0.05], 0.5, 0.5, '#C8D0DA'), mill),
    kid(oval('Sawmill hub', [0.45, 0.25, 0.06], 0.12, 0.12, C.iron), mill),
    kid(quad('Sawmill planks', [-0.25, -0.02, 0.05], 0.6, 0.1, '#E0A86A'), mill),
  );
  // Mine: a dark entrance in a rock with a cart.
  const mine = t(newObject('group', 'Mine', [0, 0, 0]), 'Template: the coal mine (more coal per worker).');
  out.push(
    kid(oval('Mine rock', [0, 0.35, 0], 1.2, 0.95, C.rockDark), mine),
    kid(quad('Mine entrance', [0, 0.22, 0.01], 0.5, 0.5, '#151619'), mine),
    kid(quad('Mine beam', [0, 0.5, 0.02], 0.66, 0.09, C.trunk), mine),
    kid(quad('Mine post L', [-0.28, 0.24, 0.02], 0.08, 0.52, C.trunk), mine),
    kid(quad('Mine post R', [0.28, 0.24, 0.02], 0.08, 0.52, C.trunk), mine),
    kid(quad('Mine cart', [0.55, -0.05, 0.03], 0.34, 0.2, '#6E4A2F'), mine),
    kid(oval('Mine cart coal', [0.55, 0.06, 0.035], 0.3, 0.12, C.coal), mine),
  );
  // Lodge: a cabin with a fish sign.
  const lodge = t(newObject('group', 'Lodge', [0, 0, 0]), 'Template: the fishing lodge (more food per worker).');
  out.push(
    kid(quad('Lodge walls', [0, 0.3, 0], 0.95, 0.58, '#9C6B45'), lodge),
    kid(tri('Lodge roof', [0, 0.8, 0.01], 1.25, 0.5, '#4F6D8A'), lodge),
    kid(tri('Lodge roof snow', [0, 0.92, 0.02], 0.8, 0.28, '#FFFFFF'), lodge),
    kid(quad('Lodge sign', [0, 0.38, 0.03], 0.46, 0.22, '#F2E3C6'), lodge),
    kid(oval('Lodge sign fish', [0, 0.38, 0.04], 0.3, 0.12, '#3F7CC8'), lodge),
    kid(quad('Lodge door', [-0.28, 0.16, 0.03], 0.2, 0.3, '#4A2F20'), lodge),
  );
  return out;
}

/** The panel for the selected place (world space, over the camp, under the HUD). */
function panel(): SceneObject[] {
  const p = newObject('group', 'Panel', [0, PANEL.y, 5.5]);
  p.about = 'The panel of the selected place: name, workers and output, - / + and the build button. The Camp script fills it in.';
  p.visible = false;
  const by = PANEL.minus[1];
  const k = (o: SceneObject) => kid(o, p);
  return [
    p,
    k(quad('Panel edge', [0, 0, -0.02], PANEL.w + 0.12, PANEL.h + 0.12, C.panelEdge)),
    k(quad('Panel back', [0, 0, 0], PANEL.w, PANEL.h, C.panel)),
    k(words('Panel title', '', [0, 0.56, 0.02], 0.34, '#FFFFFF')),
    k(words('Panel info', '', [0, 0.16, 0.02], 0.2, '#BFE3F5')),
    k(quad('Minus button', [PANEL.minus[0], by, 0.02], PANEL.btnW, PANEL.btnH, '#C0503D')),
    k(words('Minus label', '−', [PANEL.minus[0], by - 0.04, 0.04], 0.5, '#FFFFFF')),
    k(quad('Plus button', [PANEL.plus[0], by, 0.02], PANEL.btnW, PANEL.btnH, '#3F7CC8')),
    k(words('Plus label', '+', [PANEL.plus[0], by - 0.04, 0.04], 0.5, '#FFFFFF')),
    k(quad('Upgrade button', [PANEL.up[0], by, 0.02], PANEL.upW, PANEL.btnH, '#3FA35B')),
    k(words('Upgrade label', '', [PANEL.up[0], by - 0.02, 0.04], 0.19, '#FFFFFF')),
  ];
}

function campScene(name: string, view: number, script: { id: string; name: string }, hudId: string, fish: ReturnType<typeof packImage>): Scene {
  const s = flatScene(name, C.bg, ORTHO, POST);
  s.about = view
    ? 'The title: a busy outpost around a warm furnace (the Camp script in showcase mode).'
    : 'The camp: the Camp script moves the places into the map\'s layout, walks the people, burns the fuel and brings the nights and the cold fronts.';
  s.hud = [hudId];
  const warmth = oval('Warmth', [0, 0.3, -1.5], 4, 2.5, C.glow, { opacity: 0.18, about: 'The warm circle around the furnace (grows with its level).', ignoreTaps: true });
  const glow = shape('Glow', 'cylinder', [0, 0.9, 4.5], [2, 0.04, 2], C.glow, { unlit: true, rot: [90, 0, 0], opacity: 0.35, about: 'The furnace light: stronger at night, over the dark.', ignoreTaps: true });
  // Night and blizzard start clear; the script fades them in.
  const night = shape('Night', 'box', [0, 0, 4], [12, 18, 0.01], '#0D1B3A', { unlit: true, opacity: 0, ignoreTaps: true, about: 'Darkens the camp at night (the script sets its opacity).' });
  const bliz = shape('Blizzard', 'box', [0, 0, 4.3], [12, 18, 0.01], '#F4FAFF', { unlit: true, opacity: 0, ignoreTaps: true, about: 'Whitens the camp in a blizzard.' });
  const ring = oval('Select ring', [0, 0, -0.45], 2.2, 1.1, '#FFE066', { opacity: 0.55, visible: false, ignoreTaps: true, about: 'A warm halo under the selected place.' });
  const ctrl = newObject('group', 'Camp', [0, 0, 0]);
  ctrl.about = view ? 'Runs the title camp (showcase mode).' : 'Runs the level: the Camp script. The speed button calls its speedUp.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: view ? 1 : 0, view })];
  s.objects.push(
    ...ground(''), warmth, ...woods(''), ...coalHeap(''), ...iceHole('', fish),
    ...[1, 2, 3, 4, 5].flatMap((i) => pad('', i)),
    ...furnace('', 'The furnace: it burns coal (or wood) to keep the camp warm. Tap it to raise its level.'),
    ring, night, glow, bliz, ...(view ? [] : panel()), ...templates(), ctrl,
  );
  return s;
}

export function snowOutpostProject(): Project {
  const p = newProject('Snow Outpost', '2d');
  p.example = 'snowoutpost';
  p.settings.ui = { theme: 'storybook', primary: '#FF8A2B', accent: '#FFD25A', text: '#FFFFFF', panel: 'rgba(22,40,60,0.92)', radius: 16 };
  const fish = packImage('sea-fish-blue');
  const lockArt = packArt('lock');
  p.assets = [fish.asset, lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('day', 1), newVariable('days', 4), newVariable('clock', '06:00'),
    newVariable('people', 0), newVariable('beds', 0), newVariable('temp', 0), newVariable('mood', ''),
    newVariable('wood', 0), newVariable('food', 0), newVariable('coal', 0),
    newVariable('frontLine', ''), newVariable('goalLine', ''), newVariable('speed', 1),
    // A game feed's score: 10 a survivor and 50 a full day survived (set only in a feed run).
    newVariable('score', 0),
  ];

  const script = newScript('Camp', 'developer', SNOW_OUTPOST_SOURCE);
  script.steps = [
    'Lay out the map: move the woods, coal heap, ice hole, furnace and hut plots into place; the first survivors stand by the fire.',
    'Tap a place to open its panel: + sends a survivor from the fire to work there, − calls one back; the long button builds or upgrades it.',
    'Workers bring in wood, coal and food; the furnace burns coal (wood at twice the cost when the coal runs out); everyone eats every day.',
    'Day turns to night (colder); a cold front plunges the temperature: below -10° people lose health, get sick, stop working and freeze.',
    'Huts add beds so newcomers arrive; survive the map\'s days to win, stars for the people goal and the furnace goal.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this map (0 = the chosen one)', value: 0, min: 0, max: SNOW_LEVELS.length, step: 1 },
    { key: 'view', label: 'Menu showcase (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each map tile from the saved progress.', 'Tap an open map to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: SNOW_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Camp HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Day {day}/{days}', anchor: 'top', align: 'left', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: '🕒 {clock}', anchor: 'top', align: 'left', size: 'small', color: '#DCEBF5' }),
    el({ type: 'text', text: '👥 {people}/{beds}', anchor: 'top', align: 'left', size: 'small', color: '#FFD25A' }),
    el({ type: 'text', text: '🌡 {temp}°', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{mood}', anchor: 'top', align: 'center', size: 'small', color: '#FFB347' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '▶ x{speed}', anchor: 'top', align: 'right', color: '#3F7CC8', actions: [act('callScript', { target: 'Camp', method: 'speedUp' })] }),
    el({ type: 'text', text: '{frontLine}', anchor: 'top', align: 'center', size: 'small', color: '#BFE3F5' }),
    el({ type: 'text', text: '{goalLine}', anchor: 'bottom', align: 'center', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: '🪵 {wood}', anchor: 'bottom', align: 'left', size: 'normal', color: '#FFD7A0' }),
    el({ type: 'text', text: '🐟 {food}', anchor: 'bottom', align: 'center', size: 'normal', color: '#BFEFFF' }),
    el({ type: 'text', text: '⛏ {coal}', anchor: 'bottom', align: 'right', size: 'normal', color: '#E3E8EF' }),
  ];
  const pause = pauseScreen(COLORS, [
    el({ type: 'text', text: 'Map {level} · {levelName}', anchor: 'center', color: '#FFD25A' }),
    el({ type: 'text', text: '{goalLine}', anchor: 'center', size: 'small', color: '#DCEBF5' }),
  ]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Snow Outpost', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'SNOW OUTPOST', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Keep the fire alive', anchor: 'top', color: '#FFB347' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD25A' }),
    el({ type: 'text', text: 'Tap a place, then + / − to put survivors to work', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Coal feeds the furnace, fish feeds the people', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Build huts, raise the furnace before the cold front', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD25A' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const play = campScene('Play', 0, script, hud.id, fish);
  play.rules = [
    saveProgressRule(),
    rule('Freezing', 'camp', [when('varCompare', { name: 'temp', op: 'lt', value: -10 })], [act('postPulse', { vignette: 0.45, saturation: -0.3, seconds: 0.8 })], 'While the camp is below -10° the edges of the screen frost over.'),
  ];
  const menu = campScene('Menu', 1, script, menuScreen.id, fish);
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: SNOW_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const tiles = levelTiles(SNOW_LEVELS.map((L) => L.name), {
    w: 3.3, h: 1.85, gap: 0.3, cols: 2, center: [0, -0.9], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFE27A', info: '#EAF3FA',
    labelSize: 0.36, starsSize: 0.34, infoSize: 0.22, labelY: 0.48, starsY: -0.22, infoY: -0.6,
    sub: { color: '#DCEBF5', size: 0.22, y: 0.14 },
  }, lockArt.id, SNOW_LEVELS.map((L) => `${L.days} days`));
  const decorGroup = newObject('group', 'Levels scenery', [0, 0, 0]);
  const decor: SceneObject[] = [decorGroup, kid(quad('Levels snow', [0, 0, -3], 12, 18, C.snow), decorGroup)];
  ([[-3.3, 5.0, 1.1], [-2.2, 5.6, 0.8], [2.4, 5.4, 1.0], [3.4, 4.9, 0.9], [-3.5, -6.3, 0.9], [3.4, -6.4, 1.0]] as const).forEach(([x, y, s], i) => decor.push(...pine(`Levels pine ${i + 1}`, decorGroup, x, y, s)));
  decor.push(...furnace('Levels ', 'A little furnace over the map list. Decoration.').map((o) => { if (o.name === 'Levels Furnace') { o.position = [0, 4.7, 0]; o.scale = [0.7, 0.7, 1]; } return o; }));
  const levels = levelsScene(C.bg, ORTHO, POST, tiles, picker, { count: SNOW_LEVELS.length, playScene: 'Play', tileColor: '#3F7CC8', doneColor: '#5FB7E8', lockedColor: '#8DA2B6', perfectColor: '#E08A1E' }, levelsHudScreen.id, decor);

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
