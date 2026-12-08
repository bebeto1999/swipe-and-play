/**
 * Army Merge: a 3D merge-and-battle game in portrait. Your half of a sandy battlefield holds a 5 × 3
 * grid of tiles; the enemy army stands in formation on the far half. Buy soldiers (melee) and
 * archers (ranged) with coins (each purchase costs a little more), drag a unit onto an identical one
 * (same kind, same rank) to merge them into the next rank: bigger, tougher, a new helmet colour and
 * plume. Compare the power numbers, press FIGHT and both armies clash on their own: soldiers charge
 * the nearest foe, archers keep their distance and loose arrows, every fifth level a giant stomps in.
 * Win for coins (more for a quick win) and the next, stronger army; lose and you still get a share of
 * the coins and keep your whole army to try again. Coins, level, purchases and the army are saved.
 *
 * Built from the library's rigged hero (tinted blue or red, with helmet, shield, hood and quiver
 * props made of primitives and attached to it), hidden templates, rules for saving, the HUD / pause /
 * results screens, and one developer script ("Army") for the grid, merging and the battle.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Asset, PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, packModelAsset } from '../../library/pack';
import { act, el, rule, when, type ScreenColors } from '../arcadekit';
import { ART, libraryArt } from '../library-art';
import { RNG_JS, endlessPause, makeRng, packModel, shape } from '../merge/common';

// ---------- rules of the army ----------

export const COLS = 5, ROWS = 3, CELL = 1.4, ROW0 = 2.2, MAX_TIER = 8;
/** Each rank multiplies hit points and damage by this. */
export const TIER_MULT = 2.2;
export type UnitKind = 'soldier' | 'archer';
export const UNIT_BASE: Record<UnitKind, { hp: number; dmg: number; cd: number; speed: number; range: number; pow: number; price: number; step: number }> = {
  soldier: { hp: 60, dmg: 14, cd: 0.85, speed: 2.4, range: 0, pow: 30, price: 10, step: 4 },
  archer: { hp: 34, dmg: 10, cd: 1.1, speed: 2.1, range: 5.2, pow: 26, price: 14, step: 5 },
};
export const START_COINS = 40;
export const TIER_NAMES: Record<UnitKind, string[]> = {
  soldier: ['Recruit', 'Guard', 'Veteran', 'Knight', 'Champion', 'Warlord', 'Legend', 'Titan'],
  archer: ['Scout', 'Bowman', 'Ranger', 'Sharpshot', 'Hawkeye', 'Stormbow', 'Skyfall', 'Starshot'],
};
export const TIER_COLORS = ['#B8C0CC', '#4FC3F7', '#5ED17A', '#B98CFF', '#FF9F43', '#FFD23C', '#FF5C8A', '#FFFFFF'];

export function unitPower(kind: UnitKind, tier: number): number { return Math.round(UNIT_BASE[kind].pow * TIER_MULT ** (tier - 1)); }
export function priceOf(kind: UnitKind, bought: number): number { return UNIT_BASE[kind].price + UNIT_BASE[kind].step * bought; }

export interface ArmyUnit { i: number; t: UnitKind; tier: number }
export interface ArmyLevel { n: number; name: string; units: ArmyUnit[]; giant: { i: number; hp: number; dmg: number; power: number } | null; power: number; reward: number }

const REGIONS = ['Greenfield', 'Dusty Pass', 'Frost Ridge', 'Ember Keep', 'Storm Peak', 'Shadow Vale'];
const GIANTS = ['Ogg the Oaf', 'Grumble', 'Boulderbelly', 'Thunderfoot', 'Old Ironhide', 'The Mountain', 'Rumblejaw', 'Skullcrag', 'Gorm', 'King Krag', 'Stonefist', 'Mama Mog'];

/** Tile order for front-liners (front row, centre out) and for archers (back row first). */
const FRONT = [2, 1, 3, 0, 4, 7, 6, 8, 5, 9, 12, 11, 13, 10, 14];
const BACK = [12, 11, 13, 10, 14, 7, 6, 8, 5, 9, 2, 1, 3, 0, 4];
export { FRONT as FRONT_ORDER, BACK as BACK_ORDER };

/** What the enemy fields on level n: its power grows fast at first, then levels off to a steady climb; every fifth level brings a giant. */
export function enemyBudget(n: number): number { return Math.round(36 + 20 * n + 4 * n * n); }

/** Splits a power budget into at most `max` units of one kind (all one rank, a captain a rank up now and then). */
function split(budget: number, kind: UnitKind, max: number, captain: boolean): Array<{ t: UnitKind; tier: number }> {
  if (budget <= 0 || max <= 0) return [];
  let tier = 1;
  while (tier < MAX_TIER && Math.round(budget / unitPower(kind, tier)) > max) tier++;
  const count = Math.max(1, Math.round(budget / unitPower(kind, tier)));
  const out = Array.from({ length: Math.min(count, max) }, () => ({ t: kind, tier }));
  if (captain && out.length >= 3 && tier < MAX_TIER) { out.splice(0, 2); out.unshift({ t: kind, tier: tier + 1 }); }
  return out;
}

export function buildLevel(n: number): ArmyLevel {
  const rnd = makeRng(1000 + n * 37);
  const budget = enemyBudget(n);
  const boss = n % 5 === 0;
  const maxUnits = Math.min(15, 2 + Math.floor(n * 0.8));
  const share = n < 3 ? 0 : [0.3, 0.4, 0.25, 0.35][n % 4];
  const giantPow = boss ? Math.round(budget * 0.5) : 0;
  const rest = budget - giantPow;
  const slots = boss ? maxUnits - 1 : maxUnits;
  const nArch = share > 0 ? Math.max(1, Math.round(slots * share)) : 0;
  const archers = split(rest * share, 'archer', nArch, rnd() < 0.5);
  const soldiers = split(rest - rest * share, 'soldier', Math.max(1, slots - archers.length), n >= 4 && rnd() < 0.6);
  const used = new Set<number>();
  const giant = boss ? { i: 7, hp: Math.round(6 * giantPow), dmg: Math.round(0.14 * giantPow * 10) / 10, power: giantPow } : null;
  if (giant) used.add(7);
  const units: ArmyUnit[] = [];
  // Strongest soldiers in the middle of the front row.
  soldiers.sort((a, b) => b.tier - a.tier);
  for (const s of soldiers) { const i = FRONT.find((k) => !used.has(k)); if (i === undefined) break; used.add(i); units.push({ i, ...s }); }
  for (const s of archers) { const i = BACK.find((k) => !used.has(k)); if (i === undefined) break; used.add(i); units.push({ i, ...s }); }
  const power = units.reduce((a, u) => a + unitPower(u.t, u.tier), 0) + giantPow;
  const region = REGIONS[Math.floor((n - 1) / 10) % REGIONS.length];
  const name = boss ? `${GIANTS[(n / 5 - 1) % GIANTS.length]}` : `${region} ${((n - 1) % 10) + 1}`;
  const reward = Math.round(30 + 9 * n + 0.6 * n * n);
  return { n, name, units, giant, power, reward };
}

/** Designed levels; past the last one the final ten repeat, stronger each time round. */
export const ARMY_LEVELS: ArmyLevel[] = Array.from({ length: 40 }, (_, i) => buildLevel(i + 1));

// ---------- the play script ----------

export const ARMY_SOURCE = `// Army: the merge grid, the shop, the enemy formation and the battle, all in one behaviour.
// Your tiles are 5 x 3 on the near half (z > 0, the camera looks towards -z); the enemy stands on the far half.
const COLS = ${COLS}, ROWS = ${ROWS}, CELL = ${CELL}, ROW0 = ${ROW0}, MAX_TIER = ${MAX_TIER}, MULT = ${TIER_MULT};
const BASE = ${JSON.stringify(UNIT_BASE)};
const NAMES = ${JSON.stringify(TIER_NAMES)};
const TIER_COLORS = ${JSON.stringify(TIER_COLORS)};
const LEVELS = ${JSON.stringify(ARMY_LEVELS)};
const FRONT = ${JSON.stringify(FRONT)};
const BACK = ${JSON.stringify(BACK)};
const START_COINS = ${START_COINS};
const BODY = { me: { soldier: "#3D7BFF", archer: "#29B6C9" }, foe: { soldier: "#E8423F", archer: "#F0873A" } };
const GLOW = { me: "#2F6BFF", foe: "#FF3B2F" };
const TIME_LIMIT = 60;
/** A game feed's run: the first five levels (the fifth brings the giant), a lost battle ends it sooner. */
const FEED_LEVELS = 5;
${RNG_JS}
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const mult = (tier) => Math.pow(MULT, tier - 1);
function powerOf(kind, tier) { return Math.round(BASE[kind].pow * mult(tier)); }
function priceOf(kind, bought) { return BASE[kind].price + BASE[kind].step * bought; }
function scaleOf(kind, tier) { return kind === "giant" ? 2.4 : 0.7 + 0.08 * (tier - 1); }
function tileXZ(side, i) { const c = i % COLS, r = Math.floor(i / COLS); return [(c - (COLS - 1) / 2) * CELL, side === "me" ? ROW0 + r * CELL : -(ROW0 + r * CELL)]; }
/** The tile of yours under a ground point, or -1. */
function tileAt(w) {
  if (!w) return -1;
  const c = Math.round(w[0] / CELL + (COLS - 1) / 2), r = Math.round((w[2] - ROW0) / CELL);
  if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
  return r * COLS + c;
}
/** The level's enemy army (past the designed ones the last ten repeat, a good deal stronger each time round). */
function levelData(n) {
  if (n <= LEVELS.length) return { L: LEVELS[n - 1], boost: 1 };
  const k = n - LEVELS.length - 1, base = LEVELS[LEVELS.length - 10 + (k % 10)];
  const boost = Math.pow(2.2, Math.floor(k / 10) + 1);
  return { L: { ...base, n, name: base.name + " +" + (Math.floor(k / 10) + 1), power: Math.round(base.power * boost), reward: Math.round(base.reward * (1 + 0.5 * (Math.floor(k / 10) + 1))) }, boost };
}

// ---------- units ----------
function stats(kind, tier, boost, giant) {
  if (kind === "giant") return { hp: giant.hp * boost, dmg: giant.dmg * boost, cd: 1.7, speed: 1.25, range: 0, r: 0.95, pow: giant.power * boost };
  const b = BASE[kind], m = mult(tier) * boost;
  return { hp: b.hp * m, dmg: b.dmg * m, cd: b.cd, speed: b.speed, range: b.range ? b.range + 0.2 * tier : 0, r: 0.3 + 0.04 * (tier - 1), pow: Math.round(b.pow * m) };
}
function attach(game, a, name, local, color) {
  const p = game.spawn(name, [local[0], local[1], local[2]]);
  if (!p) return null;
  p.attachTo(a, false);
  if (p.setLocalPosition) p.setLocalPosition(local[0], local[1], local[2]);
  if (color) p.setColor(color);
  return p;
}
function makeUnit(st, game, side, kind, tier, x, z, giant, boost) {
  const s = stats(kind, tier, boost || 1, giant);
  const tpl = kind === "giant" ? "Giant" : (side === "me" ? "Blue " : "Red ") + kind;
  const sc = scaleOf(kind, tier);
  const a = game.spawn(tpl, [x, 0, z]);
  const u = { side, kind, tier, a, x, z, y: 0, yaw: side === "me" ? 180 : 0, h: 1.3 * sc, sc, hp: s.hp, maxHp: s.hp, dmg: s.dmg, cd0: s.cd, cd: 0, speed: s.speed,
    range: s.range, r: s.r, pow: s.pow, dead: false, props: [], ring: null, badge: null, bar: null, fill: null,
    anim: "", want: "idle", busy: 0, pending: null, target: null, retarget: 0, looked: false };
  if (!a) return u;
  a.setScale(sc, sc, sc);
  a.yaw = u.yaw;
  const col = TIER_COLORS[Math.min(tier, TIER_COLORS.length) - 1];
  if (kind === "soldier") {
    u.props.push(attach(game, a, "Helmet", [0, 1.17, 0], col));
    u.props.push(attach(game, a, "Shield", [0, 0.62, -0.2], col));
    if (tier >= 4) u.props.push(attach(game, a, "Plume", [0, 1.42, 0], tier >= 6 ? "#FFD23C" : "#FF5C5C"));
  } else if (kind === "archer") {
    u.props.push(attach(game, a, "Hood", [0, 1.36, 0], col));
    u.props.push(attach(game, a, "Quiver", [0.12, 0.7, -0.2], null));
    if (tier >= 4) u.props.push(attach(game, a, "Plume", [0, 1.62, 0], tier >= 6 ? "#FFD23C" : "#7CFF8A"));
  } else {
    u.props.push(attach(game, a, "Club", [0.42, 0.75, 0.15], null));
    u.props.push(attach(game, a, "Helmet", [0, 1.17, 0], "#5A4A3A"));
  }
  u.props = u.props.filter(Boolean);
  u.ring = game.spawn("Tier ring", [x, 0.03, z]);
  if (u.ring) { const rs = kind === "giant" ? 2.4 : 0.9 + 0.05 * tier; u.ring.setScale(rs, 0.04, rs); u.ring.setColor(kind === "giant" ? "#7B4BDB" : side === "me" ? col : "#C0392B"); }
  u.badge = game.spawn("Badge", [x, u.h + 0.35, z]);
  if (u.badge) { u.badge.setText(kind === "giant" ? "BOSS" : String(tier)); u.badge.setColor(kind === "giant" ? "#FFD23C" : col); }
  st.byActor.set(a, u);
  return u;
}
function removeUnit(st, u) {
  for (const p of u.props) p.destroy();
  for (const p of [u.ring, u.badge, u.bar, u.fill]) if (p) p.destroy();
  if (u.a) { st.byActor.delete(u.a); u.a.destroy(); }
  u.props = []; u.ring = u.badge = u.bar = u.fill = null;
}
function place(u) {
  if (!u.a) return;
  u.a.setPosition(u.x, u.y, u.z);
  u.a.yaw = u.yaw;
  if (u.ring) u.ring.setPosition(u.x, 0.03, u.z);
  if (u.badge) u.badge.setPosition(u.x, u.y + u.h + 0.35, u.z);
  if (u.bar) {
    const by = u.y + u.h + 0.28, w = u.kind === "giant" ? 1.6 : 0.8, f = Math.max(0, u.hp / u.maxHp);
    u.bar.setPosition(u.x, by, u.z);
    if (u.fill) { u.fill.setScale(Math.max(0.001, w * f), u.kind === "giant" ? 0.16 : 0.1, 0.03); u.fill.setPosition(u.x - w / 2 + w * f / 2, by, u.z + 0.02); }
  }
}
function anim(u, game) {
  const a = u.a;
  if (!a || a.ready === false) return;
  if (!u.looked) { u.looked = true; if (a.setMaterial) a.setMaterial({ glow: u.kind === "giant" ? "#7B4BDB" : GLOW[u.side], glowStrength: u.tier >= 6 ? 0.7 : 0.3, gloss: 0.5 }); }
  if (u.busy > 0 || u.dead) return;
  if (u.anim !== u.want) { a.play(u.want, { loop: true }); u.anim = u.want; }
}
function oneShot(u, clip, seconds) { if (u.a && u.a.ready !== false) { u.a.play(clip, { loop: false }); u.busy = seconds; u.anim = ""; } }

// ---------- the grid ----------
function saveArmy(st, game) {
  const list = [];
  st.grid.forEach((u, i) => { if (u) list.push([i, u.kind === "archer" ? "a" : "s", u.tier]); });
  game.set("army", JSON.stringify(list));
  updatePower(st, game);
}
function loadArmy(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("army") || "[]")); } catch (e) { d = null; }
  return Array.isArray(d) ? d.filter((x) => Array.isArray(x) && x[0] >= 0 && x[0] < COLS * ROWS && x[2] >= 1) : [];
}
function updatePower(st, game) {
  let p = 0;
  for (const u of st.grid) if (u) p += powerOf(u.kind, u.tier);
  game.set("myPower", p);
  updatePrices(st, game);
}
function updatePrices(st, game) {
  game.set("priceSoldier", priceOf("soldier", num(game.get("boughtSoldiers"), 0)));
  game.set("priceArcher", priceOf("archer", num(game.get("boughtArchers"), 0)));
}
function say(game, text, at, color, size) { game.popText(text, at, { color: color || "#FFFFFF", size: size || 0.5, life: 1.2 }); }
function addToGrid(st, game, i, kind, tier, pop) {
  const [x, z] = tileXZ("me", i);
  const u = makeUnit(st, game, "me", kind, tier, x, z, null, 1);
  st.grid[i] = u;
  place(u);
  if (pop && u.a) { const s = u.sc; u.a.setScale(0.01, 0.01, 0.01); game.tween(u.a, { scale: [s, s, s] }, 0.3, { ease: "back" }); }
  return u;
}
function buy(st, game, kind) {
  if (st.phase !== "plan") return false;
  const key = kind === "archer" ? "boughtArchers" : "boughtSoldiers";
  const price = priceOf(kind, num(game.get(key), 0)), coins = num(game.get("coins"), 0);
  const order = kind === "archer" ? BACK : FRONT;
  const i = order.find((k) => !st.grid[k]);
  if (i === undefined) { say(game, "Grid full: merge twins!", [0, 1.6, 4], "#FFD23C", 0.5); game.sound("fail", 0.4); return false; }
  if (coins < price) { say(game, "Need " + price + " coins", [0, 1.6, 4], "#FF6B5A", 0.5); game.sound("fail", 0.4); return false; }
  game.set("coins", coins - price);
  game.set(key, num(game.get(key), 0) + 1);
  const u = addToGrid(st, game, i, kind, 1, true);
  game.burst([u.x, 0.4, u.z], { color: TIER_COLORS[0], color2: "#FFFFFF", count: 12, speed: 2, shape: "star", life: 0.5 });
  game.sound("place", 0.6);
  game.vibrate(12);
  saveArmy(st, game);
  return true;
}
/** Moves the unit on tile a to tile b: onto an empty tile, merges with a twin, or swaps places. */
function moveUnit(st, game, a, b) {
  const u = st.grid[a], v = st.grid[b];
  if (!u || a === b || b < 0) return "none";
  if (!v) {
    st.grid[b] = u; st.grid[a] = null;
    [u.x, u.z] = tileXZ("me", b); u.y = 0; place(u);
    game.sound("click", 0.4);
    saveArmy(st, game);
    return "move";
  }
  if (v.kind === u.kind && v.tier === u.tier && u.tier < MAX_TIER) {
    const tier = u.tier + 1, kind = u.kind;
    removeUnit(st, u); removeUnit(st, v);
    st.grid[a] = null;
    const w = addToGrid(st, game, b, kind, tier, true);
    const col = TIER_COLORS[tier - 1];
    game.burst([w.x, 0.8, w.z], { color: col, color2: "#FFFFFF", count: 26, speed: 3.2, shape: "star", life: 0.7 });
    say(game, "Rank " + tier + "! " + NAMES[kind][tier - 1], [w.x, w.h + 0.9, w.z], col, 0.55);
    if (w.a) w.a.flash("#FFFFFF", 0.18);
    game.sound(tier >= 4 ? "combo" : "pop", 0.7);
    game.vibrate(20);
    if (tier > num(game.get("bestTier"), 1)) { game.set("bestTier", tier); game.wait(0.35, () => say(game, "New rank unlocked!", [0, 2.4, 3.6], "#FFD23C", 0.6)); }
    st.merges++;
    saveArmy(st, game);
    return "merge";
  }
  // Different units: swap places.
  st.grid[b] = u; st.grid[a] = v;
  [u.x, u.z] = tileXZ("me", b); u.y = 0; place(u);
  [v.x, v.z] = tileXZ("me", a); place(v);
  game.sound("click", 0.4);
  saveArmy(st, game);
  return "swap";
}
/** The first pair of twins on the grid (for the bot and the hint), strongest first. */
function findMerge(st) {
  let best = null;
  for (let a = 0; a < st.grid.length; a++) for (let b = a + 1; b < st.grid.length; b++) {
    const u = st.grid[a], v = st.grid[b];
    if (u && v && u.kind === v.kind && u.tier === v.tier && u.tier < MAX_TIER && (!best || u.tier > best.tier)) best = { a, b, tier: u.tier };
  }
  return best;
}

// ---------- the battle ----------
function fight(st, game) {
  if (st.phase !== "plan") return false;
  if (st.picked !== null) dropPicked(st);
  const mine = st.grid.filter(Boolean);
  if (!mine.length) { say(game, "Buy some units first!", [0, 1.6, 4], "#FFD23C", 0.55); game.sound("fail", 0.4); return false; }
  st.phase = "fight"; st.bt = 0;
  game.set("phase", "fight");
  st.army = mine.concat(st.foes);
  for (const u of st.army) {
    if (u.badge) { u.badge.destroy(); u.badge = null; }
    u.bar = game.spawn("Bar back", [u.x, u.h + 0.3, u.z]);
    u.fill = game.spawn(u.side === "me" ? "Bar fill blue" : "Bar fill red", [u.x, u.h + 0.3, u.z]);
    if (u.bar && u.kind === "giant") u.bar.setScale(1.7, 0.2, 0.02);
    u.cd = 0.2 + st.rnd() * 0.5;
    place(u);
  }
  game.sound("whistle", 0.7);
  game.vibrate(25);
  say(game, "FIGHT!", [0, 2.5, 0], "#FFFFFF", 1.1);
  if (game.camera) game.tween(game.camera, { position: [0, 9.6, 8.6], rotation: [-47, 0, 0] }, 1.2, { ease: "inOut" });
  return true;
}
function nearestFoe(st, u) {
  let best = null, bd = 1e9;
  for (const v of st.army) {
    if (v.dead || v.side === u.side) continue;
    const d = Math.hypot(v.x - u.x, v.z - u.z);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}
function hurt(st, game, v, dmg, by) {
  if (v.dead) return;
  v.hp -= dmg;
  if (v.a) v.a.flash(v.side === "me" ? "#FFB0B0" : "#FFFFFF", 0.1);
  if (v.hp <= 0) kill(st, game, v, by);
}
function kill(st, game, v, by) {
  v.dead = true; v.hp = 0;
  place(v);
  oneShot(v, "knockdown", 9);
  game.burst([v.x, 0.6, v.z], { color: v.side === "me" ? "#5B8CFF" : "#FF6B5A", color2: "#FFFFFF", count: v.kind === "giant" ? 40 : 14, speed: v.kind === "giant" ? 4 : 2.4, shape: "square", life: 0.6 });
  game.sound(v.kind === "giant" ? "smash" : "hit", v.side === "me" ? 0.35 : 0.5);
  if (v.kind === "giant") { game.shake(0.35, 0.5); say(game, "Giant down!", [v.x, 3.5, v.z], "#FFD23C", 0.9); }
  if (v.side === "foe") st.kills++;
  // A game feed's score: 10 a foe beaten (and 100 a level won).
  if (v.side === "foe" && st.feedRun) game.set("score", num(game.get("score"), 0) + 10);
  for (const p of [v.bar, v.fill]) if (p) p.destroy();
  v.bar = v.fill = null;
  const a = v.a;
  game.wait(0.9, () => { if (a && !a.dead) game.tween(a, { scale: 0.01 }, 0.35, { ease: "in", then: () => removeUnit(st, v) }); else removeUnit(st, v); });
}
function shoot(st, game, u, v) {
  const a = game.spawn("Arrow", [u.x, u.h * 0.7, u.z]);
  const d = Math.hypot(v.x - u.x, v.z - u.z);
  st.arrows.push({ a, x0: u.x, z0: u.z, y0: u.h * 0.7, v, t: 0, dur: Math.max(0.15, d / 14), dmg: u.dmg, by: u });
  game.sound("whoosh", 0.12);
}
function stepArrows(st, game, dt) {
  for (const r of st.arrows) {
    r.t += dt;
    const k = Math.min(1, r.t / r.dur), tx = r.v.x, tz = r.v.z, ty = r.v.h * 0.6;
    const x = r.x0 + (tx - r.x0) * k, z = r.z0 + (tz - r.z0) * k, y = r.y0 + (ty - r.y0) * k + Math.sin(k * Math.PI) * 0.9;
    if (r.a) { r.a.setPosition(x, y, z); r.a.setRotation(-Math.cos(k * Math.PI) * 30, Math.atan2(tx - r.x0, tz - r.z0) * 180 / Math.PI, 0); }
    if (k >= 1) { r.done = true; if (r.a) r.a.destroy(); if (!r.v.dead) hurt(st, game, r.v, r.dmg, r.by); }
  }
  st.arrows = st.arrows.filter((r) => !r.done);
}
function battleStep(st, game, dt) {
  st.bt += dt;
  const alive = st.army.filter((u) => !u.dead);
  for (const u of alive) {
    u.cd -= dt; u.retarget -= dt; if (u.busy > 0) u.busy -= dt;
    if (u.pending) {
      u.pending.t -= dt;
      if (u.pending.t <= 0) {
        const v = u.pending.v; u.pending = null;
        if (u.kind === "giant") {
          game.shake(0.18, 0.2);
          game.burst([v.x, 0.2, v.z], { color: "#C9A46B", color2: "#FFFFFF", count: 18, speed: 3, life: 0.5 });
          for (const w of st.army) if (!w.dead && w.side !== u.side && Math.hypot(w.x - v.x, w.z - v.z) < 1.5) hurt(st, game, w, u.dmg, u);
        } else if (!v.dead) hurt(st, game, v, u.dmg, u);
      }
    }
    if (!u.target || u.target.dead || u.retarget <= 0) { u.target = nearestFoe(st, u); u.retarget = 0.35; }
    const v = u.target;
    if (!v) { u.want = "idle"; continue; }
    const dx = v.x - u.x, dz = v.z - u.z, d = Math.hypot(dx, dz) || 0.001;
    u.yaw = Math.atan2(dx, dz) * 180 / Math.PI;
    const reach = u.range > 0 ? u.range : u.r + v.r + 0.35;
    if (d > reach) {
      const step = Math.min(d - reach + 0.05, u.speed * dt);
      u.x += dx / d * step; u.z += dz / d * step;
      u.want = "run";
    } else {
      u.want = "idle";
      if (u.cd <= 0 && !u.pending) {
        u.cd = u.cd0;
        if (u.range > 0) { oneShot(u, "archery", 0.55); shoot(st, game, u, v); }
        else { oneShot(u, u.kind === "giant" ? "smash" : "sword-chop", 0.5); u.pending = { t: u.kind === "giant" ? 0.45 : 0.25, v }; if (u.kind !== "giant") game.sound("hit", 0.15); }
      }
    }
  }
  // Keep units from standing inside each other.
  for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
    const a = alive[i], b = alive[j];
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = (a.r + b.r) * 0.9;
    if (d < min) {
      const push = (min - d) / 2, nx = d > 0.0001 ? dx / d : 1, nz = d > 0.0001 ? dz / d : 0;
      const wa = a.kind === "giant" ? 0.1 : 1, wb = b.kind === "giant" ? 0.1 : 1;
      a.x -= nx * push * wa; a.z -= nz * push * wa; b.x += nx * push * wb; b.z += nz * push * wb;
    }
  }
  for (const u of alive) { u.x = Math.max(-4.4, Math.min(4.4, u.x)); u.z = Math.max(-7.5, Math.min(7.5, u.z)); }
  stepArrows(st, game, dt);
  for (const u of st.army) if (!u.dead) place(u);
  const mine = st.army.some((u) => u.side === "me" && !u.dead), foes = st.army.some((u) => u.side === "foe" && !u.dead);
  if (!foes) finish(st, game, true);
  else if (!mine || st.bt >= TIME_LIMIT) finish(st, game, false);
}
function finish(st, game, won) {
  if (st.phase === "over") return;
  st.phase = "over";
  game.set("phase", "over");
  for (const r of st.arrows) if (r.a) r.a.destroy();
  st.arrows = [];
  game.slowMotion(0.35, 0.9);
  const L = st.L;
  const myMax = st.grid.reduce((a, u) => a + (u ? u.pow : 0), 0);
  const left = st.army.filter((u) => u.side === "me" && !u.dead).reduce((a, u) => a + u.pow * Math.max(0, u.hp / u.maxHp), 0);
  const quick = st.bt < 15;
  let coins = won ? Math.round(L.reward * (quick ? 1.25 : 1)) : Math.round(L.reward * 0.4);
  game.set("won", won);
  game.set("lastReward", coins);
  game.set("coins", num(game.get("coins"), 0) + coins);
  if (won) {
    const frac = myMax > 0 ? left / myMax : 0;
    const stars = frac >= 0.6 ? 3 : frac >= 0.25 ? 2 : 1;
    if (st.feedRun) {
      // In a game feed the run goes on to the next level (the feed's results raise the level), up to the fifth.
      game.set("score", num(game.get("score"), 0) + 100);
      game.set("canNext", st.levelNo < FEED_LEVELS);
    } else {
      game.set("level", st.levelNo + 1);
      if (st.levelNo + 1 > num(game.get("bestLevel"), 1)) game.set("bestLevel", st.levelNo + 1);
    }
    game.set("resultTitle", L.giant ? "Giant slain!" : "Victory!");
    game.set("resultStars", ["", "★☆☆", "★★☆", "★★★"][stars]);
    game.set("resultLine1", "+" + coins + " coins" + (quick ? "  (quick win!)" : ""));
    game.set("resultLine2", st.kills + " foes beaten in " + Math.round(st.bt) + " s");
    game.sound("cheer", 0.9);
    game.flash("#FFFFFF", 0.2);
    game.burst([0, 2, 0], { color: "#FFD23C", color2: "#5B8CFF", count: 70, speed: 6, shape: "star" });
    for (const u of st.army) if (u.side === "me" && !u.dead) oneShot(u, "victory-jump", 9);
  } else {
    if (st.feedRun) game.set("canNext", false);
    game.set("resultTitle", st.bt >= TIME_LIMIT ? "Time's up!" : "Defeat");
    game.set("resultStars", "");
    game.set("resultLine1", "+" + coins + " coins for the effort");
    game.set("resultLine2", "Merge your twins and buy more, then try again");
    game.sound("over", 0.8);
    for (const u of st.army) if (u.side === "foe" && !u.dead) oneShot(u, "victory-jump", 9);
  }
  game.wait(1.6, () => game.showScreen("Results"));
}

// ---------- in a game feed ----------
// Upward drags belong to the feed, so a tap picks a unit up and the next tap puts it down (on its twin,
// an empty tile or another unit); a drag that sets off sideways still works.
function dropPicked(st) {
  const u = st.picked !== null ? st.grid[st.picked] : null;
  st.picked = null;
  if (!u) return;
  if (u.a) u.a.setScale(u.sc, u.sc, u.sc);
  u.y = 0; place(u);
}
// The preview card: a bot merges its twins (the unit glides onto its twin), buys while it can pay
// (two soldiers to an archer), then presses FIGHT.
function demoStep(st, game, dt) {
  st.botT -= dt;
  if (st.botT > 0 || st.botBusy) return;
  st.botT = 0.55 + st.rnd() * 0.35;
  const m = findMerge(st);
  if (m) {
    const u = st.grid[m.a], to = tileXZ("me", m.b);
    if (!u.a) { moveUnit(st, game, m.a, m.b); return; }
    st.botBusy = true;
    u.y = 0.5; place(u);
    game.tween(u.a, { position: [to[0], 0.5, to[1]] }, 0.35, { ease: "inOut", then: () => {
      st.botBusy = false;
      if (st.phase === "plan" && st.grid[m.a] === u) moveUnit(st, game, m.a, m.b);
    } });
    return;
  }
  const want = st.botBuys % 3 === 2 ? "archer" : "soldier";
  for (const kind of [want, want === "archer" ? "soldier" : "archer"]) {
    const key = kind === "archer" ? "boughtArchers" : "boughtSoldiers";
    if (num(game.get("coins"), 0) >= priceOf(kind, num(game.get(key), 0)) && st.grid.some((u) => !u)) { buy(st, game, kind); st.botBuys++; return; }
  }
  fight(st, game);
}

// ---------- the level ----------
function setup(st, game) {
  st.grid = Array.from({ length: COLS * ROWS }, () => null);
  st.foes = []; st.army = []; st.arrows = []; st.byActor = new Map();
  st.phase = "plan"; st.bt = 0; st.kills = 0; st.merges = 0; st.drag = null;
  for (const [i, k, tier] of loadArmy(game)) if (!st.grid[i]) addToGrid(st, game, i, k === "a" ? "archer" : "soldier", Math.min(MAX_TIER, tier), false);
  const { L, boost } = levelData(st.levelNo);
  st.L = L;
  for (const e of L.units) {
    const [x, z] = tileXZ("foe", e.i);
    const u = makeUnit(st, game, "foe", e.t, e.tier, x, z, null, boost);
    place(u); st.foes.push(u);
  }
  if (L.giant) {
    const [x, z] = tileXZ("foe", L.giant.i);
    const u = makeUnit(st, game, "foe", "giant", 1, x, z - 0.4, L.giant, boost);
    place(u); st.foes.push(u);
  }
  game.set("enemyPower", st.foes.reduce((a, u) => a + u.pow, 0));
  game.set("levelName", L.name);
  game.set("phase", "plan");
  game.set("showHint", st.levelNo <= 2);
  const k = (st.levelNo - 1) % 5;
  game.set("levelPath", [0, 1, 2, 3, 4].map((j) => (j < k ? "●" : j === k ? "◉" : j === 4 ? "☠" : "○")).join(" "));
  saveArmy(st, game);
}

behaviour("Army", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rnd = makeRng(st.seed);
    if (game.get("coins") === undefined || game.get("coins") === null) game.set("coins", START_COINS);
    let n = Math.floor(num(game.get("level"), 1));
    if (!(n >= 1)) n = 1;
    st.levelNo = n;
    game.set("level", n);
    // In a game feed: a real run (the first five levels; score: 10 a foe beaten, 100 a level won) or
    // the preview card (a bot plays). Nothing saved carries over there: a run starts with 40 coins.
    st.feedRun = game.feed.mode === "play"; st.demo = game.feed.mode === "preview";
    st.picked = null; st.press = null; st.botT = 1.2; st.botBusy = false; st.botBuys = 0;
    setup(st, game);
    if (st.feedRun) {
      game.set("canNext", false);
      game.set("showHint", false);
      if (n <= 2) game.wait(1.6, () => say(game, "Tap a unit, then its twin, to merge", [0, 1.2, 3.6], "#FFFFFF", 0.42));
    }
    if (game.camera) { game.camera.setPosition(0, 11.5, 10.0); game.camera.setRotation(-50, 0, 0); }
    if (game.fitWidth) game.fitWidth(10.2, 15);
    game.wait(0.3, () => say(game, (st.L.giant ? "BOSS: " : "Level " + n + " · ") + st.L.name, [0, 2.6, -3], "#FFFFFF", 0.8));
    // The HUD buttons (the preview card ignores the player's touches).
    me.buySoldier = () => !st.demo && buy(st, game, "soldier");
    me.buyArcher = () => !st.demo && buy(st, game, "archer");
    me.fight = () => !st.demo && fight(st, game);
    st.core = { buy: (k) => buy(st, game, k), move: (a, b) => moveUnit(st, game, a, b), fight: () => fight(st, game), findMerge: () => findMerge(st), tileXZ, tileAt };
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 1 / 20);
    if (st.demo && st.phase === "plan") demoStep(st, game, dt);
    if (st.phase === "fight") battleStep(st, game, dt);
    else if (st.phase === "over") { for (const u of st.army) if (u.busy > 0) u.busy -= dt; }
    for (const u of st.grid) if (u) anim(u, game);
    for (const u of st.foes) anim(u, game);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.demo || st.phase !== "plan" || !p || !p.world) return;
      const i = tileAt(p.world);
      // In a feed with a unit picked up, the release puts it down (see pointerUp).
      if (st.picked !== null) { st.press = { i }; return; }
      if (i < 0 || !st.grid[i]) return;
      st.drag = { i, moved: false };
      const u = st.grid[i];
      u.y = 0.5; place(u);
      if (u.a) u.a.setScale(u.sc * 1.12, u.sc * 1.12, u.sc * 1.12);
      game.sound("pop", 0.3);
    },
    pointerMove(me, game, p) {
      const st = this, d = st.drag;
      if (!d || !p || !p.world) return;
      const u = st.grid[d.i];
      if (!u) return;
      d.moved = true;
      u.x = Math.max(-4, Math.min(4, p.world[0])); u.z = Math.max(0.6, Math.min(6.8, p.world[2]));
      place(u);
    },
    pointerUp(me, game, p) {
      const st = this, d = st.drag, press = st.press;
      st.drag = null; st.press = null;
      // A cancelled release is a vertical swipe the feed took (to the next game): everything goes back.
      if (p && p.cancelled) {
        if (d && st.grid[d.i]) { const u = st.grid[d.i]; if (u.a) u.a.setScale(u.sc, u.sc, u.sc); [u.x, u.z] = tileXZ("me", d.i); u.y = 0; place(u); }
        return;
      }
      if (press) {
        const from = st.picked;
        dropPicked(st);
        if (press.i >= 0 && press.i !== from && st.phase === "plan") moveUnit(st, game, from, press.i);
        return;
      }
      if (!d) return;
      const u = st.grid[d.i];
      if (!u) return;
      const to = p && p.world ? tileAt(p.world) : -1;
      if (game.feed.mode === "play" && !d.moved && to === d.i) {
        // A tap in a feed picks the unit up (it stays lifted); the next tap puts it down.
        st.picked = d.i;
        say(game, NAMES[u.kind][u.tier - 1] + ": tap its twin", [u.x, u.h + 0.9, u.z], TIER_COLORS[u.tier - 1], 0.4);
        return;
      }
      if (u.a) u.a.setScale(u.sc, u.sc, u.sc);
      if (to >= 0 && to !== d.i) { moveUnit(st, game, d.i, to); return; }
      // Back to its tile (a tap shows what it is).
      [u.x, u.z] = tileXZ("me", d.i); u.y = 0; place(u);
      if (to === d.i) say(game, NAMES[u.kind][u.tier - 1] + " · power " + powerOf(u.kind, u.tier), [u.x, u.h + 0.9, u.z], TIER_COLORS[u.tier - 1], 0.4);
    },
  },
});
`;

export const UNIT_LOOK_SOURCE = `// Unit look: the team glow on a library hero, and an idle pose for the menu's standing armies.
behaviour("Unit look", {
  settings: { glow: "#2F6BFF", strength: 0.3, clip: "" },
  on: {
    ready(me) {
      me.setMaterial({ glow: this.glow, glowStrength: this.strength, gloss: 0.5 });
      if (this.clip) me.play(this.clip, { loop: true });
    },
  },
});
`;

// ---------- the project ----------

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#E3ECF5', panel: 'rgba(26,30,52,0.9)', gold: '#FFD23C' };
const POST: PostSettings = { enabled: true, bloom: 0.2, bloomThreshold: 0.8, vignette: 0.3, saturation: 1.12, contrast: 1.05, brightness: 1.03, fringing: 0, sharpen: 0.2, tonemap: 'aces' };

interface Art { hero: Asset; tree: Asset; lib: (id: string) => Asset; blend: (id: string) => { asset: Asset; size: Vec3 }; all: () => Asset[] }
function makeArt(): Art {
  const assets: Asset[] = [];
  const hero = packModelAsset([], PACK_MODELS.find((m) => m.id === 'hero-rigged')!).asset;
  const tree = libraryArt(ART.tree);
  const lib = (id: string) => { const r = packModelAsset(assets, PACK_MODELS.find((m) => m.id === id)!); if (r.added) assets.push(r.asset); return r.asset; };
  const blends = new Map<string, { asset: Asset; size: Vec3 }>();
  const blend = (id: string) => { let m = blends.get(id); if (!m) { m = packModel(id); blends.set(id, m); } return m; };
  return { hero, tree, lib, blend, all: () => [hero, tree, ...assets, ...[...blends.values()].map((m) => m.asset)] };
}

function model(name: string, asset: Asset, pos: Vec3, scale: number, o: { yaw?: number; tint?: string; about?: string } = {}): SceneObject {
  const m = newObject('model', name, pos);
  m.scale = [scale, scale, scale];
  if (o.yaw) m.rotation = [0, o.yaw, 0];
  m.render = { asset: asset.id, ...(o.tint ? { material: { color: o.tint } } : {}), castShadows: true, receiveShadows: true };
  m.physics = defaultPhysics('none', 'box');
  m.ignoreTaps = true;
  if (o.about) m.about = o.about;
  return m;
}

/** The battlefield: grass, the sand field, your tiles, the enemy's tiles, fences, trees, tents and crates. */
function field(art: Art, withTiles: boolean): SceneObject[] {
  const out: SceneObject[] = [
    shape('Grass', 'box', [0, -0.12, 0], [80, 0.2, 80], '#6FBF4F', { gloss: 0.05, shadows: true, ignoreTaps: true, about: 'The meadow around the battlefield.' }),
    shape('Field', 'box', [0, -0.03, 0], [10, 0.06, 17], '#E2C48A', { gloss: 0.08, shadows: true, ignoreTaps: true, about: 'The sandy battlefield.' }),
    shape('Field edge', 'box', [0, -0.045, 0], [10.5, 0.06, 17.5], '#B8945C', { gloss: 0.05, ignoreTaps: true }),
    shape('Middle line', 'box', [0, 0.005, 0], [9.6, 0.01, 0.12], '#FFFFFF', { unlit: true, opacity: 0.6, ignoreTaps: true, about: 'The line between the two halves.' }),
  ];
  if (withTiles) {
    for (let i = 0; i < COLS * ROWS; i++) {
      const c = i % COLS, r = Math.floor(i / COLS), x = (c - (COLS - 1) / 2) * CELL;
      const light = (c + r) % 2 === 0;
      out.push(shape(`Tile ${i + 1}`, 'box', [x, 0.01, ROW0 + r * CELL], [CELL - 0.1, 0.04, CELL - 0.1], light ? '#7EA6E8' : '#6A93D8', { gloss: 0.2, batch: true, ignoreTaps: true, about: i === 0 ? 'Your merge grid: drag units between these tiles.' : undefined }));
      out.push(shape(`Enemy tile ${i + 1}`, 'box', [x, 0.008, -(ROW0 + r * CELL)], [CELL - 0.1, 0.03, CELL - 0.1], light ? '#E39A8A' : '#D9877A', { gloss: 0.1, batch: true, opacity: 0.85, ignoreTaps: true }));
    }
  }
  // Fences along both sides, trees, tents and supplies around.
  const fence = art.blend('farm-fence-3d');
  for (let k = 0; k < 8; k++) {
    const z = -7.2 + k * 2.05;
    out.push(model(`Fence left ${k + 1}`, fence.asset, [-5.6, 0, z], 1, { yaw: 90 }), model(`Fence right ${k + 1}`, fence.asset, [5.6, 0, z], 1, { yaw: 90 }));
  }
  [[-7.5, -9], [7.8, -8], [-8.5, -2], [8.6, 0.5], [-8, 6], [8.2, 7], [-3.5, -12], [4, -12.5], [0, -14]].forEach(([x, z], i) => {
    const t = model(`Tree ${i + 1}`, art.tree, [x, 0, z], 1 + (i % 3) * 0.18, { yaw: i * 53 });
    out.push(t);
  });
  const tent = (name: string, x: number, z: number, color: string) => {
    const g = shape(name, 'cone', [x, 0.9, z], [2.2, 1.8, 2.2], color, { gloss: 0.2, shadows: true, ignoreTaps: true, about: 'A camp tent. Decoration.' });
    const flag = shape(`${name} flag`, 'box', [x + 0.25, 2.05, z], [0.5, 0.3, 0.04], color, { gloss: 0.2, ignoreTaps: true });
    const pole = shape(`${name} pole`, 'cylinder', [x, 1.95, z], [0.05, 0.5, 0.05], '#6B4A2B', { ignoreTaps: true });
    return [g, flag, pole];
  };
  out.push(...tent('Blue tent', -7.2, 4.2, '#3D7BFF'), ...tent('Red tent', 7.0, -5.2, '#E8423F'), ...tent('Red tent 2', -6.8, -6.5, '#E8423F'));
  out.push(model('Crate', art.lib('crate'), [6.9, 0, 3.6], 0.9, { yaw: 20 }), model('Barrel', art.lib('barrel'), [7.4, 0, 5.0], 0.8), model('Barrel 2', art.lib('barrel'), [-6.6, 0, 1.6], 0.75));
  return out;
}

/** A library hero tinted for one side: the template the Army script copies (props are separate templates). */
function heroTemplate(art: Art, name: string, tint: string, about: string, scale = 0.7): SceneObject {
  const m = newObject('model', name, [0, -40, 0]);
  m.scale = [scale, scale, scale];
  m.render = { asset: art.hero.id, material: { color: tint }, castShadows: true, receiveShadows: false };
  m.physics = defaultPhysics('none', 'box');
  m.visible = false;
  m.about = about;
  return m;
}

function battleScene(art: Art, script: { id: string; name: string }, hudId: string): Scene {
  const s = newScene('Battle', '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#8ECFFF', horizon: '#E6F5FF', sun: '#FFF1D6', sunIntensity: 2.1, ambient: '#A6B8CC', shadows: true, fog: false, exposure: 1.05, toneMapping: 'aces' };
  s.post = { ...POST };
  s.floorY = null;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 11.5, 10];
  cam.rotation = [-50, 0, 0];
  cam.camera = { fov: 45, ortho: false, orthoHeight: 8, near: 0.5, far: 200, clearColor: '#8ECFFF', main: true };
  cam.about = 'Looks over your grid at the enemy; the Army script fits the field to the phone and pushes in when the fight starts.';
  s.objects.find((o) => o.kind === 'light')!.rotation = [-58, 25, 0];
  s.objects.push(...field(art, true));

  const tpl = (o: SceneObject, about: string) => { o.visible = false; o.position = [0, -40, 0]; o.about = about; o.ignoreTaps = true; return o; };
  s.objects.push(
    heroTemplate(art, 'Blue soldier', '#3D7BFF', 'Template: one of your soldiers (melee). The Army script copies it and sizes it by rank.'),
    heroTemplate(art, 'Blue archer', '#29B6C9', 'Template: one of your archers (ranged).'),
    heroTemplate(art, 'Red soldier', '#E8423F', 'Template: an enemy soldier.'),
    heroTemplate(art, 'Red archer', '#F0873A', 'Template: an enemy archer.'),
    heroTemplate(art, 'Giant', '#8E5BE0', 'Template: the giant of the boss levels (every fifth level).', 2.4),
    tpl(shape('Helmet', 'sphere', [0, 0, 0], [0.62, 0.42, 0.62], '#B8C0CC', { gloss: 0.7 }), 'Template: a soldier\'s helmet in its rank colour (attached to the unit).'),
    tpl(shape('Shield', 'cylinder', [0, 0, 0], [0.5, 0.06, 0.5], '#B8C0CC', { gloss: 0.6, rot: [90, 0, 0] }), 'Template: the round shield on a soldier\'s back.'),
    tpl(shape('Hood', 'cone', [0, 0, 0], [0.55, 0.42, 0.55], '#B8C0CC', { gloss: 0.3 }), 'Template: an archer\'s pointed hood in its rank colour.'),
    tpl(shape('Quiver', 'cylinder', [0, 0, 0], [0.16, 0.5, 0.16], '#8A5A33', { gloss: 0.2, rot: [15, 0, 0] }), 'Template: an archer\'s quiver.'),
    tpl(shape('Plume', 'cone', [0, 0, 0], [0.16, 0.32, 0.16], '#FF5C5C', { gloss: 0.4 }), 'Template: the plume of rank 4 and up.'),
    tpl(shape('Club', 'cylinder', [0, 0, 0], [0.22, 1.0, 0.22], '#7A4E2D', { gloss: 0.2, rot: [30, 0, 0] }), 'Template: the giant\'s club.'),
    tpl(shape('Tier ring', 'cylinder', [0, 0, 0], [1, 0.04, 1], '#B8C0CC', { unlit: true, opacity: 0.8, batch: false }), 'Template: the coloured ring under a unit (rank colour).'),
    tpl(shape('Bar back', 'box', [0, 0, 0], [0.86, 0.14, 0.02], '#1D2233', { unlit: true }), 'Template: the back of a hit-point bar.'),
    tpl(shape('Bar fill blue', 'box', [0, 0, 0], [0.8, 0.1, 0.03], '#4FA3FF', { unlit: true }), 'Template: your units\' hit points.'),
    tpl(shape('Bar fill red', 'box', [0, 0, 0], [0.8, 0.1, 0.03], '#FF5A4A', { unlit: true }), 'Template: enemy hit points.'),
    tpl(shape('Arrow', 'box', [0, 0, 0], [0.05, 0.05, 0.6], '#F5E6C8', { emissive: '#7A5A30' }), 'Template: an arrow in flight.'),
  );
  const badge = newObject('text', 'Badge', [0, -40, 0]);
  badge.text = { text: '1', size: 0.42, color: '#FFFFFF', align: 'center' };
  badge.rotation = [-35, 0, 0];
  s.objects.push(tpl(badge, 'Template: the rank number over a unit\'s head.'));

  const ctrl = newObject('group', 'Army', [0, 0, 0]);
  ctrl.about = 'Runs the game: the Army script (grid, shop, merging, battle). The HUD buttons call its buySoldier, buyArcher and fight.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  s.objects.push(ctrl);
  s.hud = [hudId];
  s.about = 'The battlefield: your merge grid near the camera, the enemy army on the far half.';
  return s;
}

function menuScene(art: Art, look: { id: string; name: string }, hudId: string): Scene {
  const s = newScene('Menu', '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#8ECFFF', horizon: '#E6F5FF', sun: '#FFF1D6', sunIntensity: 2.1, ambient: '#A6B8CC', shadows: true, fog: false, exposure: 1.05, toneMapping: 'aces' };
  s.post = { ...POST };
  s.floorY = null;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [3.2, 4.2, 9.5];
  cam.rotation = [-17, 16, 0];
  cam.camera = { fov: 50, ortho: false, orthoHeight: 8, near: 0.3, far: 200, clearColor: '#8ECFFF', main: true };
  cam.about = 'A low view across the standoff, drifting slowly.';
  cam.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 0.25 })];
  s.objects.find((o) => o.kind === 'light')!.rotation = [-50, 30, 0];
  s.objects.push(...field(art, false));
  const unit = (name: string, tint: string, glow: string, pos: Vec3, sc: number, yaw: number, clip: string) => {
    const m = model(name, art.hero, pos, sc, { yaw, tint, about: 'A standing unit. Decoration.' });
    m.behaviours = [newBehaviour('script', look.id, look.name, { glow, strength: 0.3, clip })];
    return m;
  };
  const objs: SceneObject[] = [];
  // Your army, close to the camera, and the red army with its giant across the field.
  [[-1.2, 4.2, 0.95], [0.4, 4.6, 0.8], [1.9, 4.0, 0.86], [-0.3, 3.0, 1.12], [1.2, 2.6, 0.75]].forEach(([x, z, sc], i) => objs.push(unit(`Blue unit ${i + 1}`, i % 2 ? '#29B6C9' : '#3D7BFF', '#2F6BFF', [x, 0, z], sc, 180 - 10 + i * 6, i === 3 ? 'sword-ready' : 'idle')));
  [[-1.8, -2.6, 0.8], [0.0, -2.2, 0.9], [1.8, -2.8, 0.8], [-1.0, -4.0, 0.75], [1.1, -4.1, 0.75]].forEach(([x, z, sc], i) => objs.push(unit(`Red unit ${i + 1}`, i % 2 ? '#F0873A' : '#E8423F', '#FF3B2F', [x, 0, z], sc, 8 - i * 4, 'idle')));
  objs.push(unit('Menu giant', '#8E5BE0', '#7B4BDB', [0.2, 0, -6], 2.4, 0, 'idle'));
  s.objects.push(...objs);
  s.hud = [hudId];
  s.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];
  s.about = 'The title: your little army faces the red one and its giant.';
  return s;
}

export function armyMergeProject(): Project {
  const p = newProject('Army Merge', '3d');
  p.example = 'armymerge';
  p.settings.ui = { theme: 'arcade', primary: '#E0533D', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(26,30,52,0.9)', radius: 16 };
  p.variables = [
    newVariable('level', 1, true), newVariable('coins', START_COINS, true), newVariable('army', '[]', true),
    newVariable('boughtSoldiers', 0, true), newVariable('boughtArchers', 0, true), newVariable('bestLevel', 1, true), newVariable('bestTier', 1, true),
    newVariable('priceSoldier', UNIT_BASE.soldier.price), newVariable('priceArcher', UNIT_BASE.archer.price),
    newVariable('myPower', 0), newVariable('enemyPower', 0), newVariable('phase', 'plan'), newVariable('levelName', ''), newVariable('levelPath', ''),
    newVariable('showHint', true), newVariable('lastReward', 0), newVariable('won', false),
    newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
    // A game feed's run: whether the next level follows, and the score (10 a foe beaten, 100 a level won). Set only in a feed run.
    newVariable('canNext', false), newVariable('score', 0),
  ];

  const script = newScript('Army', 'developer', ARMY_SOURCE);
  script.steps = [
    'Lay out your saved army on the 5 × 3 grid and the level\'s enemy army (a giant every fifth level) on the far half.',
    'Buy Soldier / Buy Archer: spend coins on a rank-1 unit on a free tile; each purchase of a kind costs a little more.',
    'Drag a unit to another tile: onto an empty tile it moves, onto its twin (same kind and rank) they merge into the next rank, otherwise they swap.',
    'FIGHT: soldiers charge the nearest foe, archers shoot arrows from range, the giant smashes an area; hit-point bars over every unit.',
    'Win: coins (a quarter more for a quick win) and the next level. Lose: some coins, and your army is still yours to try again.',
  ];
  script.settings = [{ key: 'seed', label: 'Random seed (0 = new every battle)', value: 0, min: 0, max: 99999, step: 1 }];
  const look = newScript('Unit look', 'developer', UNIT_LOOK_SOURCE);
  look.steps = ['When the hero model has loaded: give it its team glow and, on the menu, an idle pose.'];
  p.scripts = [script, look];

  // ---- screens ----
  const plan = { name: 'phase', op: 'eq' as const, value: 'plan' };
  const hud = newScreen('Army HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '🪙 {coins}', anchor: 'top', align: 'left', size: 'big', color: '#FFD23C' }),
    el({ type: 'text', text: 'LEVEL {level}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '{levelPath}', anchor: 'top', align: 'center', size: 'small', color: '#FFE7A0' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '🛡 {myPower}   ⚔   {enemyPower} 🛡', anchor: 'top', align: 'center', size: 'normal', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Drag twins together to merge them', anchor: 'bottom', align: 'center', size: 'small', color: '#FFFFFF', showWhen: { name: 'showHint', op: 'eq', value: true } }),
    el({ type: 'button', text: '🗡 Soldier {priceSoldier}', anchor: 'bottom', align: 'left', color: '#3D7BFF', showWhen: plan, actions: [act('callScript', { target: 'Army', method: 'buySoldier' })] }),
    el({ type: 'button', text: 'FIGHT!', anchor: 'bottom', align: 'center', size: 'big', color: '#E0533D', showWhen: plan, actions: [act('callScript', { target: 'Army', method: 'fight' })] }),
    el({ type: 'button', text: '🏹 Archer {priceArcher}', anchor: 'bottom', align: 'right', color: '#29B6C9', showWhen: plan, actions: [act('callScript', { target: 'Army', method: 'buyArcher' })] }),
  ];
  const pause = endlessPause(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: '#FFD23C' })]);
  const results = newScreen('Results', 'overlay');
  results.pausesGame = false;
  results.background = COLORS.panel;
  results.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: '#FFD23C', showWhen: { name: 'won', op: 'eq', value: true } }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: '#FFD23C' }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: '#E3ECF5' }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Next level ▶', anchor: 'center', size: 'big', showWhen: { name: 'won', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Try again', anchor: 'center', size: 'big', showWhen: { name: 'won', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'ARMY MERGE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Merge twins · build a mighty army', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'Level {level}  ·  🪙 {coins}', anchor: 'top', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Buy soldiers and archers with coins', anchor: 'bottom', size: 'small', color: '#F2F6FA' }),
    el({ type: 'text', text: 'Drag two equal units together to rank them up', anchor: 'bottom', size: 'small', color: '#F2F6FA' }),
    el({ type: 'text', text: 'Press FIGHT and beat the red army', anchor: 'bottom', size: 'small', color: '#F2F6FA' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Battle' })] }),
    el({ type: 'text', text: 'Best: level {bestLevel} · rank {bestTier}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, menuScreen];

  // ---- scenes ----
  const art = makeArt();
  const battle = battleScene(art, script, hud.id);
  battle.rules = [
    rule('Save the army', 'progress', [when('varChanged', { name: 'army' })], [act('save')], 'Whenever the army changes (bought, moved, merged) it is saved on the device.'),
    rule('Save coins', 'progress', [when('varChanged', { name: 'coins' })], [act('save')], 'Coins are saved the moment they change.'),
    rule('Save level', 'progress', [when('varChanged', { name: 'level' })], [act('save')], 'A won level is saved at once.'),
    rule('Hide the hint', 'help', [when('varCompare', { name: 'phase', op: 'ne', value: 'plan' })], [act('setVar', { name: 'showHint', value: false })], 'The merge hint goes away once the battle starts.'),
  ];
  const menu = menuScene(art, look, menuScreen.id);
  p.assets = art.all();
  p.scenes = [menu, battle];
  p.start = menu.id;
  return p;
}
