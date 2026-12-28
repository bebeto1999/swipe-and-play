/**
 * Merge Keep: a 2D merge tower defence in portrait. Slimes, bats and bees march down a winding dirt
 * path towards the keep at the bottom. Tap "Summon tower" (or an empty stone pad) to spend coins on
 * a random element tower; drag a tower onto an identical one (same element, same level) to merge it
 * into a stronger one. Towers shoot the nearest monster in range by themselves; monsters drop coins;
 * every wave is bigger and tougher, every fifth brings a boss. The keep has 20 HP.
 *
 * Built from the asset pack (animated slime / bat / bee / coin / explosion strips, item and space
 * icons, dirt and stone tiles, the forest background), screens, variables, a few rules (losing,
 * saving the best wave, warnings) and one developer script for the defence itself. HP bars and
 * tower level stars ride on their owners (attachTo), monsters flash on hits and are tinted while
 * slowed or poisoned, and the Summon button shows its live price.
 */
import { uid } from '../core/ids';
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Asset, Condition, Project, Rule, Scene, SceneObject, SpriteClip, Vec3 } from '../core/schema';
import { PACK_ANIMS, PACK_IMAGES, packAnimAsset, packImageAsset } from '../library/pack';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });
/** In a game feed (feedMode is '' outside one) the feed ends the run: no game over scene, nothing saved. */
const notInFeed = when('varCompare', { name: 'feedMode', op: 'eq', value: '' });
const inFeed = when('varCompare', { name: 'feedMode', op: 'ne', value: '' });

/** The path the monsters walk, top to bottom (world units, the camera shows x -3.7..3.7, y -8..8). */
export const MERGE_KEEP_PATH: Array<[number, number]> = [[-2.9, 8.8], [-2.9, 3.4], [2.9, 3.4], [2.9, -0.6], [-2.9, -0.6], [-2.9, -3.6], [0, -3.6], [0, -5.0]];
/** Tower pads: four columns, four rows between the bends of the path. */
export const MERGE_KEEP_COLS = [-1.65, -0.55, 0.55, 1.65];
export const MERGE_KEEP_ROWS = [5.3, 2.2, 0.6, -2.1];

export const MERGE_KEEP_SOURCE = `// Merge Keep: the defence in one behaviour (waves, monsters, towers, merging, coins).
// Everything else (losing, saving the best wave, warnings) is done by rules in the Battle scene.
const PATH = ${JSON.stringify(MERGE_KEEP_PATH)};
const COLS = ${JSON.stringify(MERGE_KEEP_COLS)};
const ROWS = ${JSON.stringify(MERGE_KEEP_ROWS)};
const MAX_LEVEL = 6;
const ELEMENTS = {
  fire:  { tower: "Fire tower",  bolt: "Fire bolt",  color: "#FF7A2F", glow: "#FFE08A", dmg: 6,   every: 0.95, range: 2.5, label: "Fire" },
  frost: { tower: "Frost tower", bolt: "Frost bolt", color: "#5CC8FF", glow: "#E6F7FF", dmg: 3.5, every: 0.8,  range: 2.5, label: "Frost" },
  storm: { tower: "Storm tower", bolt: "",           color: "#FFE14D", glow: "#FFFFFF", dmg: 4,   every: 1.15, range: 2.8, label: "Storm" },
  venom: { tower: "Venom tower", bolt: "Venom bolt", color: "#5BE36B", glow: "#D7FFB0", dmg: 2,   every: 1.0,  range: 2.4, label: "Venom" },
};
const ELEMENT_NAMES = Object.keys(ELEMENTS);
const KINDS = {
  slime: { template: "Slime", hp: 1,   speed: 1.0,  reward: 2,  hurt: 1, scale: 1,   flying: false },
  bat:   { template: "Bat",   hp: 0.8, speed: 1.35, reward: 2,  hurt: 1, scale: 1,   flying: true },
  bee:   { template: "Bee",   hp: 0.5, speed: 1.8,  reward: 1,  hurt: 1, scale: 1,   flying: true },
  boss:  { template: "Slime", hp: 9,   speed: 0.7,  reward: 20, hurt: 5, scale: 1.8, flying: false },
};
const BAR_W = 0.66;   // the "Bar fill" template's width
const BAR_Y = 0.48;   // HP bars sit this far above a monster's centre (in its own size)
const FEED_WAVES = 8; // in a game feed a run is eight waves (or the keep falling), not endless

// ---- helpers ----
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
function buildPath(st) {
  st.segs = []; st.total = 0;
  for (let i = 0; i + 1 < PATH.length; i++) {
    const a = PATH[i], b = PATH[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    st.segs.push({ a, b, len, start: st.total });
    st.total += len;
  }
}
function pointAt(st, d) {
  for (const s of st.segs) if (d <= s.start + s.len) { const k = (d - s.start) / s.len; return [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k]; }
  const last = PATH[PATH.length - 1];
  return [last[0], last[1]];
}
function slotAt(st, w) {
  if (!w) return null;
  let best = null, bestD = 0.62;
  for (const s of st.slots) { const d = Math.max(Math.abs(w[0] - s.x), Math.abs(w[1] - s.y)); if (d < bestD) { bestD = d; best = s; } }
  return best;
}
const towerScale = (lvl) => 0.8 + 0.08 * (lvl - 1);
function coinTarget(game) {
  const w = game.toWorld && game.screen ? game.toWorld(46, game.screen.height - 56) : null;
  return w ? [w[0], w[1], 1] : [-3.1, -6.6, 1];
}
function say(game, text, at, color, size) { game.popText(text, at, { color: color || "#FFFFFF", size: size || 0.45, life: 1.1 }); }

// ---- towers ----
const stars = (lvl) => "★".repeat(lvl);
function placeTower(st, game, slot, el, lvl) {
  const E = ELEMENTS[el];
  const a = game.spawn(E.tower, [slot.x, slot.y + 0.08, 0.3]);
  if (!a) return null;
  const t = { el, lvl, a, label: null, slot, cd: 0.4 + game.random(0, 0.4) };
  slot.tower = t;
  // The level stars are one world text riding on the tower: it moves, drags and goes with it.
  t.label = game.spawn("Level", [0, -0.6, 0.2]);
  if (t.label) { t.label.attachTo(a, false); t.label.setText(stars(lvl)); }
  a.setScale(0.01, 0.01, 0.01);
  game.tween(a, { scale: towerScale(lvl) }, 0.35, { ease: "back" });
  game.burst([slot.x, slot.y, 0.6], { color: E.color, color2: E.glow, count: 16, speed: 2.4, shape: "star", life: 0.6 });
  return t;
}
function seat(t, slot) {
  t.slot = slot; slot.tower = t;
  t.a.setPosition(slot.x, slot.y + 0.08, 0.3);
  t.a.setScale(towerScale(t.lvl), towerScale(t.lvl), towerScale(t.lvl));
}
function buy(st, game, slot) {
  if (st.over) return false;
  const cost = num(game.get("towerCost"), 10), coins = num(game.get("coins"), 0);
  const free = st.slots.filter((s) => !s.tower);
  if (!free.length) { say(game, "No free pad: merge towers!", [0, -4.3, 2], "#FFD54A", 0.42); game.sound("fail", 0.4); return false; }
  if (coins < cost) { say(game, "Need " + cost + " coins", [0, -4.3, 2], "#FF6B5A", 0.45); game.sound("fail", 0.4); return false; }
  const target = slot && !slot.tower ? slot : game.pick(free);
  game.add("coins", -cost);
  game.set("towerCost", cost + 3);
  const el = game.pick(ELEMENT_NAMES);
  placeTower(st, game, target, el, 1);
  say(game, ELEMENTS[el].label + " tower", [target.x, target.y + 0.7, 2], ELEMENTS[el].color, 0.36);
  game.sound("place", 0.6);
  game.vibrate(15);
  return true;
}
function merge(st, game, moving, into) {
  moving.a.destroy();   // its level label goes with it
  moving.slot.tower = null;
  const t = into;
  t.lvl += 1;
  if (t.label) t.label.setText(stars(t.lvl));
  const s = towerScale(t.lvl), E = ELEMENTS[t.el];
  t.a.setScale(s * 1.5, s * 1.5, s);
  game.tween(t.a, { scale: s }, 0.4, { ease: "elastic" });
  game.burst([t.slot.x, t.slot.y, 0.7], { color: E.color, color2: "#FFFFFF", count: 30, speed: 3.5, shape: "star" });
  say(game, "Level " + t.lvl + "!", [t.slot.x, t.slot.y + 0.8, 2], E.glow, 0.5);
  game.shake(0.08 + 0.02 * t.lvl, 0.2);
  game.sound("combo", 0.7);
  game.vibrate(30);
  game.add("merges", 1);
}
// Where a dragged (or, in a game feed, picked) tower ends up: merge, move, swap or back to its pad.
function place(st, game, d, target) {
  highlight(st, null);
  if (!d.moved || !target || target === d.from) { seat(d.t, d.from); return; }
  if (!target.tower) { d.from.tower = null; seat(d.t, target); game.sound("place", 0.4); return; }
  const o = target.tower;
  if (o.el === d.t.el && o.lvl === d.t.lvl && o.lvl < MAX_LEVEL) { merge(st, game, d.t, o); return; }
  // Different towers swap places.
  seat(o, d.from); seat(d.t, target);
  game.sound("whoosh", 0.3);
}
// In a game feed a tap picks a tower up and the next tap puts it down (on its twin, a free pad or
// another tower): drags that set off upwards belong to the feed, so rows are reached by taps.
function pickUp(st, game, t) {
  st.picked = t;
  highlight(st, t);
  const s = towerScale(t.lvl) * 1.2;
  t.a.setScale(s, s, s);
  game.sound("select", 0.35);
}
function dropPicked(st) {
  const t = st.picked;
  st.picked = null;
  if (t && !t.a.dead) seat(t, t.slot);
  highlight(st, null);
}
function highlight(st, t) {
  for (const s of st.slots) {
    const match = t && s.tower && s.tower !== t && s.tower.el === t.el && s.tower.lvl === t.lvl && t.lvl < MAX_LEVEL;
    const o = !t ? 0.6 : match ? 1 : s.tower ? 0.35 : 0.55;
    if (s.glow !== o) { s.glow = o; s.pad.setOpacity(o); }
  }
}

// ---- monsters ----
// The HP bar rides on the monster (attached, numbers as offsets from it), so only a hit changes it.
function bar(game, a, name, z) {
  const b = game.spawn(name, [0, BAR_Y, z]);
  if (b) b.attachTo(a, false);
  return b;
}
function spawnEnemy(st, game, kindName) {
  const k = KINDS[kindName];
  const a = game.spawn(k.template, [PATH[0][0], PATH[0][1], 0.2]);
  if (!a) return;
  a.setScale(k.scale, k.scale, k.scale);
  const hp = Math.round(14 * Math.pow(1.28, st.wave - 1) * k.hp);
  st.enemies.push({ a, kind: kindName, k, hp, max: hp, d: 0, speed: k.speed * (1 + st.wave * 0.02), slow: 0, poison: 0, poisonDps: 0, poisonAcc: 0,
    back: bar(game, a, "Bar back", 0.4), fill: bar(game, a, "Bar fill", 0.42), dead: false, x: PATH[0][0], y: PATH[0][1], tint: "" });
}
/** Slowed monsters turn icy blue, poisoned ones green (setColor tints the animated sprite). */
function retint(e) {
  const tint = e.slow > 0 ? "#8FDCFF" : e.poison > 0 ? "#9CFF7A" : "#FFFFFF";
  if (tint !== e.tint) { e.tint = tint; e.a.setColor(tint); }
}
function hurt(st, game, e, dmg, color) {
  if (e.dead) return;
  e.hp -= dmg;
  game.popText(String(Math.max(1, Math.round(dmg))), [e.x + game.random(-0.2, 0.2), e.y + 0.35, 1.2], { color, size: 0.32, rise: 0.6, life: 0.55 });
  e.a.flash("#FFFFFF", 0.09);
  if (e.fill) {
    // Shrink the fill from the right: scale it and keep its left end where it was.
    const r = Math.max(0, e.hp / e.max), p = e.a.position, s = e.k.scale;
    e.fill.setScale(Math.max(0.001, r), 1, 1);
    e.fill.setPosition(p[0] - (BAR_W / 2) * (1 - r) * s, e.fill.y, e.fill.z);
    e.fill.setColor(r > 0.5 ? "#4CD964" : "#FF4D4D");
  }
  if (e.hp <= 0) kill(st, game, e);
}
function dropCoins(st, game, p, n) {
  game.popText("+" + n, [p[0], p[1] + 0.5, 1.2], { color: "#FFD54A", size: 0.4 });
  const c = game.spawn("Coin", [p[0], p[1], 0.8]);
  if (!c) { game.add("coins", n); return; }
  game.tween(c, { position: [p[0] + game.random(-0.3, 0.3), p[1] + 0.6, 0.8] }, 0.25, { ease: "out", then: () => {
    game.tween(c, { position: coinTarget(game), scale: 0.6 }, 0.55, { ease: "in", then: () => { c.destroy(); game.add("coins", n); game.sound("coin", 0.3); } });
  } });
}
function clearBars(e) { if (e.back) e.back.destroy(); if (e.fill) e.fill.destroy(); e.back = e.fill = null; }
function kill(st, game, e) {
  e.dead = true;
  clearBars(e);
  const p = [e.x, e.y, 0.5], s = e.k.scale;
  game.burst(p, { color: "#FFFFFF", color2: e.kind === "bee" ? "#FFD54A" : e.kind === "bat" ? "#B07CFF" : "#7DFF8A", count: e.kind === "boss" ? 40 : 14, speed: 3, shape: "star", life: 0.6 });
  if (e.kind === "slime" || e.kind === "boss") {
    e.a.play("defeat");
    game.tween(e.a, { scale: [s * 1.25, s * 0.5, s] }, 0.4, { ease: "out", then: () => e.a.destroy() });
  } else {
    const puff = game.spawn("Puff", p);
    if (puff) game.wait(0.45, () => puff.destroy());
    game.tween(e.a, { scale: 0.01, rotation: [0, 0, 200] }, 0.25, { ease: "in", then: () => e.a.destroy() });
  }
  if (e.kind === "boss") { game.shake(0.35, 0.4); game.flash("#FFFFFF", 0.2); game.sound("cheer", 0.7); }
  else game.sound("pop", 0.35);
  dropCoins(st, game, p, e.k.reward + Math.floor(st.wave / 4));
  game.add("kills", 1);
}
function reachBase(st, game, e) {
  e.dead = true;
  clearBars(e);
  game.tween(e.a, { position: [0, -5.6, 0.2], scale: 0.01 }, 0.25, { ease: "in", then: () => e.a.destroy() });
  if (st.over) return;
  const hp = Math.max(0, num(game.get("baseHp"), 0) - e.k.hurt);
  game.set("baseHp", hp);
  game.popText("-" + e.k.hurt, [0, -4.6, 1.5], { color: "#FF4D4D", size: 0.6 });
  game.burst([0, -5.2, 0.6], { color: "#C8A27A", color2: "#FF4D4D", count: 18, speed: 3, shape: "square" });
  game.shake(e.kind === "boss" ? 0.5 : 0.22, 0.3);
  game.flash("#FF3B30", 0.22);
  game.sound("hit", 0.7);
  game.vibrate(40);
  if (st.keep) { const k = st.keep; k.setScale(1.15, 0.85, 1); game.tween(k, { scale: 1 }, 0.3, { ease: "back" }); }
  if (hp <= 0) {
    st.over = true;
    for (const x of st.enemies) if (!x.dead) x.speed = 0;
    for (const s of st.slots) if (s.tower) game.tween(s.tower.a, { rotation: [0, 0, game.random(-30, 30)] }, 0.4, { ease: "out" });
  }
}

// ---- shooting ----
function nearest(st, x, y, range, skip) {
  let best = null, bestD = range;
  for (const e of st.enemies) {
    if (e.dead || e.y > 7.9 || (skip && skip.includes(e))) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d <= bestD) { bestD = d; best = e; }
  }
  return best;
}
function fire(st, game, t, target) {
  const E = ELEMENTS[t.el], dmg = E.dmg * Math.pow(2.5, t.lvl - 1), s = towerScale(t.lvl);
  t.a.setScale(s * 1.15, s * 0.88, s);
  game.tween(t.a, { scale: s }, 0.18, { ease: "back" });
  if (t.el === "storm") {
    const hit = [target];
    let from = target;
    for (let i = 0; i < 2; i++) { const n = nearest(st, from.x, from.y, 1.8, hit); if (!n) break; hit.push(n); from = n; }
    hit.forEach((e, i) => {
      const z = game.spawn("Zap", [e.x, e.y + 0.1, 0.9]);
      if (z) { z.setScale(0.6, 0.6, 1); game.tween(z, { scale: 1.1 }, 0.12, { ease: "out", then: () => z.destroy() }); }
      game.burst([e.x, e.y, 0.9], { color: "#FFE14D", color2: "#FFFFFF", count: 6, speed: 2.2, shape: "star", life: 0.35 });
      hurt(st, game, e, dmg * (i ? 0.6 : 1), E.glow);
    });
    game.sound("hit", 0.12);
    return;
  }
  const b = game.spawn(E.bolt, [t.slot.x, t.slot.y + 0.2, 0.7]);
  if (!b) { hurt(st, game, target, dmg, E.color); return; }
  st.shots.push({ a: b, target, dmg, el: t.el, x: t.slot.x, y: t.slot.y + 0.2, tx: target.x, ty: target.y });
  game.sound("click", 0.1);
}
function land(st, game, shot) {
  const E = ELEMENTS[shot.el], e = shot.target;
  shot.a.destroy();
  const at = [shot.tx, shot.ty, 0.9];
  if (shot.el === "fire") {
    game.burst(at, { color: "#FF7A2F", color2: "#FFE08A", count: 10, speed: 2.5, life: 0.4 });
    if (!e.dead) hurt(st, game, e, shot.dmg, E.color);
    for (const o of st.enemies) if (o !== e && !o.dead && Math.hypot(o.x - shot.tx, o.y - shot.ty) < 0.8) hurt(st, game, o, shot.dmg * 0.35, E.color);
  } else if (shot.el === "frost") {
    game.burst(at, { color: "#5CC8FF", color2: "#FFFFFF", count: 8, speed: 1.8, shape: "square", size: 0.07, life: 0.45 });
    if (!e.dead) { e.slow = 1.6; retint(e); hurt(st, game, e, shot.dmg, E.color); }
  } else {
    game.burst(at, { color: "#5BE36B", color2: "#B6FF6B", count: 8, speed: 1.5, life: 0.5 });
    if (!e.dead) { e.poison = 3; e.poisonDps = Math.max(e.poisonDps, shot.dmg * 0.8); retint(e); hurt(st, game, e, shot.dmg, E.color); }
  }
}

// ---- the feed's preview: a bot plays ----
// Merge the lowest twins it has (the tower glides onto its twin), else summon when it can afford it.
function demoStep(st, game, dt) {
  st.botT -= dt;
  if (st.botT > 0 || st.botBusy) return;
  st.botT = 0.8 + game.random(0, 0.7);
  let pair = null;
  for (const a of st.slots) for (const b of st.slots) {
    const x = a.tower, y = b.tower;
    if (!x || !y || x === y || x.el !== y.el || x.lvl !== y.lvl || x.lvl >= MAX_LEVEL) continue;
    if (!pair || x.lvl < pair[0].lvl) pair = [x, y];
  }
  if (pair) {
    const [moving, into] = pair;
    st.botBusy = true;
    highlight(st, moving);
    moving.a.setPosition(moving.slot.x, moving.slot.y + 0.25, 1.2);
    game.tween(moving.a, { position: [into.slot.x, into.slot.y + 0.25, 1.2] }, 0.4, { ease: "inOut", then: () => {
      st.botBusy = false;
      highlight(st, null);
      if (moving.a.dead || into.a.dead || st.over) return;
      merge(st, game, moving, into);
    } });
    return;
  }
  const cost = num(game.get("towerCost"), 10), coins = num(game.get("coins"), 0);
  if (coins >= cost && st.slots.some((s) => !s.tower)) buy(st, game, null);
}

// ---- waves ----
function startWave(st, game) {
  st.wave += 1;
  game.set("wave", st.wave);
  const w = st.wave, n = Math.min(30, 5 + 2 * w);
  st.queue = [];
  for (let i = 0; i < n; i++) {
    let k = "slime";
    const r = game.random(0, 1);
    if (w >= 3 && r < 0.25) k = "bee"; else if (w >= 2 && r < 0.55) k = "bat";
    st.queue.push(k);
  }
  if (w % 5 === 0) st.queue.push("boss");
  st.gap = Math.max(0.45, 1.15 - w * 0.05);
  st.spawnT = 0.6;
  st.inWave = true;
  game.popText("Wave " + w, [0, 1.4, 2], { color: "#FFFFFF", size: 1.1, life: 1.4 });
  if (w % 5 === 0) game.popText("Boss!", [0, 0.2, 2], { color: "#FF5A4D", size: 0.8, life: 1.4 });
  game.sound("whistle", 0.5);
}

behaviour("Merge Keep", {
  settings: { coinsAtStart: 40 },
  start(me, game) {
    const st = this;
    buildPath(st);
    st.slots = [];
    const pads = game.byTag("pad");
    for (const y of ROWS) for (const x of COLS) {
      let pad = null, bd = 0.3;
      for (const p of pads) { const d = Math.hypot(p.position[0] - x, p.position[1] - y); if (d < bd) { bd = d; pad = p; } }
      if (!pad) pad = { setOpacity() {} };
      st.slots.push({ x, y, tower: null, pad, glow: -1 });
    }
    st.enemies = []; st.shots = []; st.queue = [];
    st.wave = 0; st.inWave = false; st.breakT = 2.5; st.spawnT = 0; st.gap = 1;
    st.drag = null; st.press = null; st.over = false; st.t = 0;
    st.picked = null; st.botT = 2; st.botBusy = false;
    st.keep = me;
    game.set("coins", num(st.coinsAtStart, 40)); game.set("towerCost", 10); game.set("wave", 0);
    game.set("baseHp", 20); game.set("kills", 0); game.set("merges", 0);
    highlight(st, null);
    // A button on the HUD calls this ("Call a script method" Keep · buy).
    me.buy = () => (game.feed.mode === "preview" ? false : buy(st, game, null));
    // Two free towers to start with: the same element, so the first merge is right there.
    const el = game.pick(ELEMENT_NAMES);
    game.wait(0.4, () => { placeTower(st, game, st.slots[5], el, 1); });
    game.wait(0.6, () => { placeTower(st, game, st.slots[6], el, 1); });
    const hint = game.feed.mode === "play" ? "Tap a tower, then its twin, to merge!" : "Drag a tower onto its twin to merge!";
    // On its own dark plate over the lower bend: nothing walks there yet.
    const plate = game.find("Merge hint");
    if (plate && game.feed.mode !== "preview") {
      const at = hint.indexOf("twin") + 5, l1 = game.find("Merge hint line 1"), l2 = game.find("Merge hint line 2");
      if (l1) l1.setText(hint.slice(0, at).trim());
      if (l2) l2.setText(hint.slice(at).trim());
      game.wait(1.2, () => plate.show());
      game.wait(5.7, () => plate.hide());
    }
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    // waves
    if (!st.over) {
      if (st.queue.length) {
        st.spawnT -= dt;
        if (st.spawnT <= 0) { spawnEnemy(st, game, st.queue.shift()); st.spawnT = st.gap; }
      } else if (st.inWave && !st.enemies.some((e) => !e.dead)) {
        st.inWave = false; st.breakT = 3.5;
        const bonus = 4 + st.wave;
        game.popText("Wave cleared! +" + bonus, [0, 1.4, 2], { color: "#FFD54A", size: 0.6, life: 1.4 });
        game.add("coins", bonus);
        game.sound("coin", 0.6);
        // A game feed's run is eight waves: the keep held, the run is over (the score: monsters defeated).
        if (game.feed.mode === "play" && st.wave >= FEED_WAVES) {
          st.over = true;
          dropPicked(st);
          game.popText("The keep held!", [0, 0.2, 2], { color: "#FFFFFF", size: 0.8, life: 1.6 });
          game.sound("cheer", 0.7);
          game.wait(1.6, () => game.feed.over());
        }
      } else if (!st.inWave) {
        st.breakT -= dt;
        if (st.breakT <= 0) startWave(st, game);
      }
    }
    // monsters walk the path
    for (const e of st.enemies) {
      if (e.dead) continue;
      if (e.poison > 0) {
        e.poison -= dt; e.poisonAcc += e.poisonDps * dt;
        if (e.poisonAcc >= 2) { const n = Math.floor(e.poisonAcc); e.poisonAcc -= n; hurt(st, game, e, n, "#5BE36B"); if (e.dead) continue; }
      }
      const slowK = e.slow > 0 ? 0.5 : 1;
      e.slow = Math.max(0, e.slow - dt);
      e.d += e.speed * slowK * dt;
      if (e.d >= st.total) { reachBase(st, game, e); continue; }
      const p = pointAt(st, e.d);
      const lift = e.k.flying ? 0.12 * Math.sin(st.t * 6 + e.d * 2) : 0;
      e.x = p[0]; e.y = p[1] + lift;
      e.a.setPosition(e.x, e.y, 0.2 + e.d * 0.001);
      if (e.slow <= 0 && e.poison <= 0 && e.tint !== "#FFFFFF") retint(e);
    }
    st.enemies = st.enemies.filter((e) => !e.dead);
    if (st.over) return;
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    // towers fire
    for (const s of st.slots) {
      const t = s.tower;
      if (!t || (st.drag && st.drag.t === t)) continue;
      t.cd -= dt;
      if (t.cd > 0) continue;
      const E = ELEMENTS[t.el];
      const target = nearest(st, s.x, s.y, E.range + 0.12 * (t.lvl - 1));
      if (!target) { t.cd = 0.1; continue; }
      t.cd = E.every * (1 - 0.04 * (t.lvl - 1));
      fire(st, game, t, target);
    }
    // bolts fly to their monster
    for (const b of st.shots) {
      if (!b.target.dead) { b.tx = b.target.x; b.ty = b.target.y; }
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy), step = 10 * dt;
      if (d <= step + 0.12) { b.done = true; land(st, game, b); continue; }
      b.x += dx / d * step; b.y += dy / d * step;
      b.a.setPosition(b.x, b.y, 0.7);
      b.a.setRotation(0, 0, Math.atan2(dy, dx) * 180 / Math.PI - 90);
    }
    st.shots = st.shots.filter((b) => !b.done);
  },
  on: {
    pointerDown(me, game, p) {
      if (game.feed.mode === "preview" || this.over || !p.world) return;
      const slot = slotAt(this, p.world);
      if (!slot) return;
      if (slot.tower) {
        this.drag = { t: slot.tower, from: slot, sx: p.world[0], sy: p.world[1], moved: false };
        highlight(this, slot.tower);
        game.sound("select", 0.35);
      } else this.press = slot;
    },
    pointerMove(me, game, p) {
      const d = this.drag;
      if (game.feed.mode === "preview" || !d || !p.world) return;
      if (!d.moved && Math.hypot(p.world[0] - d.sx, p.world[1] - d.sy) < 0.12) return;
      d.moved = true;
      const s = towerScale(d.t.lvl) * 1.15;
      d.t.a.setScale(s, s, s);
      d.t.a.setPosition(p.world[0], p.world[1] + 0.25, 1.2);   // its level stars ride along
    },
    pointerUp(me, game, p) {
      if (game.feed.mode === "preview") return;
      const d = this.drag;
      this.drag = null;
      // A cancelled release is a vertical swipe the feed took (to the next game): the tower goes back.
      if (p && p.cancelled) { this.press = null; if (d) { highlight(this, this.picked); seat(d.t, d.from); } return; }
      const feed = !!game.feed.mode;
      if (!d) {
        const press = this.press; this.press = null;
        if (!press || !p.world || slotAt(this, p.world) !== press) return;
        // In a feed, a tap on a free pad puts the picked tower there.
        if (feed && this.picked) { const t = this.picked; this.picked = null; if (!t.a.dead) place(this, game, { t, from: t.slot, moved: true }, press); return; }
        buy(this, game, press);
        return;
      }
      if (feed && !d.moved) {
        const t = this.picked;
        if (!t) { pickUp(this, game, d.t); return; }
        this.picked = null;
        if (t === d.t || t.a.dead) { dropPicked(this); return; }
        place(this, game, { t, from: t.slot, moved: true }, d.from);
        return;
      }
      if (this.picked) dropPicked(this);
      place(this, game, d, slotAt(this, p.world));
    },
  },
});
`;

// ---------- the asset pack ----------

interface Art { img(id: string): Asset; anim(id: string): Asset }

function packArt(p: Project): Art {
  return {
    img(id) {
      const im = PACK_IMAGES.find((i) => i.id === id);
      if (!im) throw new Error(`No pack image ${id}`);
      const { asset, added } = packImageAsset(p.assets, im);
      if (added) p.assets.push(asset);
      return asset;
    },
    anim(id) {
      const an = PACK_ANIMS.find((a) => a.id === id);
      if (!an) throw new Error(`No pack animation ${id}`);
      const { asset, added } = packAnimAsset(p.assets, an);
      if (added) p.assets.push(asset);
      return asset;
    },
  };
}

function imageRatio(asset: Asset): number {
  const w = Number(asset.meta.width ?? 1), h = Number(asset.meta.height ?? 1);
  return w / h;
}

type SpriteOpts = { tags?: string[]; about?: string; hidden?: boolean; behaviours?: SceneObject['behaviours'] };

function finish(o: SceneObject, opts: SpriteOpts): SceneObject {
  if (opts.tags) o.tags = opts.tags;
  if (opts.about) o.about = opts.about;
  if (opts.hidden) o.visible = false;
  if (opts.behaviours) o.behaviours = opts.behaviours;
  return o;
}

/** A picture sprite `height` tall, keeping the picture's proportions. */
function pic(name: string, asset: Asset, pos: Vec3, height: number, opts: SpriteOpts = {}): SceneObject {
  const o = newObject('sprite', name, pos);
  o.sprite = { asset: asset.id, color: '#FFFFFF', width: Math.round(imageRatio(asset) * height * 100) / 100, height };
  return finish(o, opts);
}

/** World text for a tower's level: gold stars the script changes with setText. */
function levelText(): SceneObject {
  const o = newObject('text', 'Level', [0, 0, 0.45]);
  o.text = { text: '★', size: 0.34, color: '#FFD54A', align: 'center' };
  return o;
}

/** A plain coloured rectangle (used for HP bars). */
function quad(name: string, pos: Vec3, width: number, height: number, color: string, opts: SpriteOpts = {}): SceneObject {
  const o = newObject('sprite', name, pos);
  o.sprite = { color, width, height };
  return finish(o, opts);
}

/** An animated pack sprite with named clips (the first one plays at start). */
function animated(name: string, art: Art, clips: Array<[string, string]>, pos: Vec3, height: number, opts: SpriteOpts = {}): SceneObject {
  const list: SpriteClip[] = clips.map(([clip, id]) => {
    const an = PACK_ANIMS.find((a) => a.id === id)!;
    return { name: clip, asset: art.anim(id).id, frames: an.frames, fps: an.fps, ...(an.loop ? {} : { loop: false }) };
  });
  const first = PACK_ANIMS.find((a) => a.id === clips[0][1])!;
  const o = newObject('sprite', name, pos);
  o.sprite = { asset: list[0].asset, color: '#FFFFFF', width: Math.round((first.frameWidth / first.frameHeight) * height * 100) / 100, height, frames: list[0].frames, fps: list[0].fps, clips: list };
  return finish(o, opts);
}

// ---------- scenes ----------

const SKY = '#2E5A3A';

/** `view`: half the height the camera shows; `up`: how far above the middle it looks. */
function forestScene(name: string, art: Art, view = 8, up = 0): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: SKY, horizon: SKY };
  s.gravity = 0;
  s.floorY = null;
  const cam = newObject('camera', 'Camera', [0, up, 10]);
  cam.position = [0, up, 10];
  cam.rotation = [0, 0, 0];
  cam.camera = { fov: 50, ortho: true, orthoHeight: view, near: 0.1, far: 100, clearColor: SKY, main: true };
  cam.about = 'A flat portrait view: x -3.7..3.7, y -8..8 on a phone.';
  const bg = pic('Background', art.img('bg-forest'), [0, up, -6], 2 * view + 1, { about: 'The forest picture behind everything.' });
  bg.locked = true;
  s.objects = [cam, bg];
  return s;
}

/** Dirt tiles every ~0.9 m along the path, corners included. */
function pathTiles(art: Art): SceneObject[] {
  const dirt = art.img('tiles-dirt-block');
  const out: SceneObject[] = [];
  const seen = new Set<string>();
  const put = (x: number, y: number) => {
    const key = `${x.toFixed(2)},${y.toFixed(2)}`;
    if (seen.has(key) || y > 9) return;
    seen.add(key);
    const t = pic(`Path ${out.length + 1}`, dirt, [x, y, -1], 0.98, { tags: ['path'] });
    t.locked = true;
    out.push(t);
  };
  for (let i = 0; i + 1 < MERGE_KEEP_PATH.length; i++) {
    const [ax, ay] = MERGE_KEEP_PATH[i], [bx, by] = MERGE_KEEP_PATH[i + 1];
    const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / 0.92));
    for (let k = 0; k <= n; k++) put(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
  }
  out[0].about = 'The dirt path the monsters walk, from the top of the screen down to the keep.';
  return out;
}

function keepPieces(art: Art): SceneObject[] {
  const brick = art.img('tiles-brick-block');
  const keep = pic('Keep', art.img('tiles-door'), [0, -5.45, 0.1], 1.25, { tags: ['keep'], about: 'The keep gate at the end of the path. Its script runs the whole defence. 20 HP.' });
  const walls = [-2.4, -1.2, 1.2, 2.4].map((x, i) => pic(`Keep wall ${i + 1}`, brick, [x, -5.5, 0], 1.15, { tags: ['keep'] }));
  const flagL = pic('Keep flag 1', art.img('tiles-goal-flag'), [-2.4, -4.5, 0.05], 0.9);
  const flagR = pic('Keep flag 2', art.img('tiles-goal-flag'), [2.4, -4.5, 0.05], 0.9);
  return [keep, ...walls, flagL, flagR];
}

export function mergeKeepProject(): Project {
  const p = newProject('Merge Keep', '2d');
  p.settings.ui = { theme: 'storybook' }; // Storybook HUD for the fairy-tale keep.
  p.example = 'mergekeep';
  p.scenes = [];
  p.assets = [];
  p.settings.orientation = 'portrait';
  p.settings.developer = true;
  const art = packArt(p);
  p.variables = [
    newVariable('coins', 40), newVariable('towerCost', 10), newVariable('wave', 0), newVariable('baseHp', 20),
    newVariable('kills', 0), newVariable('merges', 0), newVariable('bestWave', 0, true),
  ];

  const script = newScript('Merge Keep', 'developer', MERGE_KEEP_SOURCE);
  script.steps = [
    'Monsters (slimes, then bats, then bees, a boss every fifth wave) walk the dirt path from the top towards the keep; each carries an HP bar attached to it.',
    'Summon (or tap an empty pad): pay coins for a random Fire, Frost, Storm or Venom tower on a free pad; each summon costs 3 more. Its level shows as gold stars riding on it.',
    'Drag a tower onto an identical one (same element and level) to merge it one level up; onto an empty pad to move it; onto another tower to swap.',
    'Towers shoot the nearest monster in range: Fire splashes, Frost slows (the monster turns icy blue), Storm chains to two more, Venom poisons (it turns green). Hits flash white. Each level deals 2.5 times the damage, so a merge beats two towers.',
    'Defeated monsters drop coins that fly to the counter. A monster reaching the keep costs it HP; at 0 the rules end the game.',
  ];
  script.settings = [{ key: 'coinsAtStart', label: 'Coins at the start', value: 40, min: 0, max: 500, step: 5 }];
  script.notes = ['Needs code: path following, targeting, merging and drag-and-drop between pads are not something rules or library behaviours can express.'];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Battle HUD', 'hud');
  hud.elements = [
    // One row at the top: the first pads stand right below it on a small phone.
    { id: uid('e'), type: 'text', text: 'Wave {wave}', anchor: 'top', align: 'center', showWhen: { name: 'feedMode', op: 'eq', value: '' } },
    // A feed run is eight waves.
    { id: uid('e'), type: 'text', text: 'Wave {wave}/8', anchor: 'top', align: 'center', showWhen: { name: 'feedMode', op: 'ne', value: '' } },
    { id: uid('e'), type: 'text', text: 'Keep {baseHp}/20', anchor: 'top', align: 'right' },
    { id: uid('e'), type: 'bar', bind: 'baseHp', max: 20, anchor: 'top', align: 'right', color: '#FF5A4D', showWhen: { name: 'feedMode', op: 'eq', value: '' } },
    // The coins next to what they buy.
    { id: uid('e'), type: 'text', text: 'Coins {coins}', anchor: 'bottom', align: 'left', color: '#FFD54A' },
    // The price is part of the button and updates by itself.
    { id: uid('e'), type: 'button', text: 'Summon ({towerCost})', anchor: 'bottom', size: 'big', actions: [act('callScript', { target: 'Keep', method: 'buy' })] },
  ];
  const menuScreen = newScreen('Title screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Merge Keep', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Summon element towers, merge twins into stronger ones, hold the path.', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Defend', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Battle' })] },
    { id: uid('e'), type: 'text', text: 'Best wave {bestWave}', anchor: 'bottom', size: 'small', color: '#FFD54A' },
  ];
  const overScreen = newScreen('Fallen screen', 'hud');
  overScreen.elements = [
    { id: uid('e'), type: 'text', text: 'The keep has fallen', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: 'Wave {wave}', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Best wave {bestWave} · {kills} monsters · {merges} merges', anchor: 'top', size: 'small', color: '#FFD54A' },
    { id: uid('e'), type: 'button', text: 'Defend again', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Battle' })] },
    { id: uid('e'), type: 'button', text: 'Title', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Title' })] },
  ];
  p.screens = [hud, menuScreen, overScreen];

  // ---- battle ----
  const battle = forestScene('Battle', art, 8.3, 0.3);
  battle.about = 'A winding dirt path from the top (x -2.9) down to the keep at the bottom (0, -5.4), with 16 stone pads for towers between its bends. HUD: coins, wave, keep HP, a Summon button.';
  const stone = art.img('tiles-stone-block');
  const pads: SceneObject[] = [];
  for (const y of MERGE_KEEP_ROWS) for (const x of MERGE_KEEP_COLS) {
    const pad = pic(`Pad ${pads.length + 1}`, stone, [x, y, -0.5], 0.96, { tags: ['pad'] });
    pad.locked = true;
    pads.push(pad);
  }
  pads[0].about = 'A stone pad a tower can stand on. Tap an empty one to summon a tower there.';
  const keep = keepPieces(art);
  keep[0].behaviours = [newBehaviour('script', script.id, script.name, { coinsAtStart: 40 })];

  const tpl = (o: SceneObject, about: string) => { o.visible = false; o.about = `Template: ${about}`; o.position = [0, 12, 0]; return o; };
  const templates = [
    tpl(pic('Fire tower', art.img('space-plasma-ball'), [0, 0, 0.3], 0.74, { tags: ['tower'] }), 'a Fire tower (splash damage).'),
    tpl(pic('Frost tower', art.img('space-shield-bubble'), [0, 0, 0.3], 0.74, { tags: ['tower'] }), 'a Frost tower (slows).'),
    tpl(pic('Storm tower', art.img('items-lightning'), [0, 0, 0.3], 0.74, { tags: ['tower'] }), 'a Storm tower (chain lightning).'),
    tpl(pic('Venom tower', art.img('items-emerald'), [0, 0, 0.3], 0.7, { tags: ['tower'] }), 'a Venom tower (poison).'),
    tpl(levelText(), 'the level stars under a tower (the script attaches one to each tower and sets its text).'),
    tpl(pic('Fire bolt', art.img('space-red-laser'), [0, 0, 0.7], 0.42), 'a Fire tower shot.'),
    tpl(pic('Frost bolt', art.img('space-blue-laser'), [0, 0, 0.7], 0.42), 'a Frost tower shot.'),
    tpl(quad('Venom bolt', [0, 0, 0.7], 0.16, 0.16, '#6BFF5A'), 'a Venom tower glob.'),
    tpl(pic('Zap', art.img('items-lightning'), [0, 0, 0.9], 0.55), 'the flash of a Storm hit.'),
    tpl(animated('Slime', art, [['hop', 'slime-hop'], ['defeat', 'slime-defeat']], [0, 0, 0.2], 0.62, { tags: ['enemy'] }), 'a slime (also the boss, scaled up).'),
    tpl(animated('Bat', art, [['fly', 'bat-fly']], [0, 0, 0.2], 0.55, { tags: ['enemy'] }), 'a bat (faster).'),
    tpl(animated('Bee', art, [['fly', 'bee-fly']], [0, 0, 0.2], 0.48, { tags: ['enemy'] }), 'a bee (fastest, fragile).'),
    tpl(animated('Coin', art, [['spin', 'coin-spin']], [0, 0, 0.8], 0.42), 'a dropped coin that flies to the counter.'),
    tpl(animated('Puff', art, [['boom', 'explosion']], [0, 0, 0.5], 0.9), 'the puff when a flier is defeated.'),
    tpl(quad('Bar back', [0, 0, 0.6], 0.72, 0.12, '#1B1B22'), 'the dark back of a monster HP bar.'),
    tpl(quad('Bar fill', [0, 0, 0.62], 0.66, 0.07, '#4CD964'), 'the coloured part of a monster HP bar.'),
  ];
  // How to merge, in words, on a dark plate for the first seconds (the script writes and shows it).
  const plate = quad('Merge hint', [0, -0.75, 1.5], 5.8, 1.36, '#2B1A10', { hidden: true, about: 'How to merge: shown for the first seconds of a battle.' });
  const line = (n: number, y: number) => { const o = newObject('text', `Merge hint line ${n}`, [0, y, 0.02]); o.text = { text: '', size: 0.6, color: '#FFFFFF', align: 'center' }; o.parent = plate.id; return o; };
  battle.objects.push(...pathTiles(art), ...pads, ...keep, plate, line(1, 0.3), line(2, -0.3), ...templates);
  battle.hud = [hud.id];
  battle.rules = [
    rule('Fanfare', 'battle', [when('sceneStart')], [act('playSound', { preset: 'select', volume: 0.5 })]),
    rule('Keep in danger', 'battle', [when('varCompare', { name: 'baseHp', op: 'lte', value: 5 })], [
      act('popText', { text: 'The keep is crumbling!', at: 'Keep', color: '#FF5A4D', size: 0.5, lift: 1.4 }), act('playSound', { preset: 'fail', volume: 0.5 }),
    ], 'When the keep drops to 5 HP, warn the player.'),
    rule('Keep falls', 'battle', [when('varCompare', { name: 'baseHp', op: 'lte', value: 0 })], [
      act('shake', { strength: 0.6, seconds: 0.8 }), act('flash', { color: '#FF3B30', seconds: 0.6 }), act('burst', { at: 'Keep', color: '#C8A27A', color2: '#5A3A2A', count: 60, speed: 5, shape: 'square' }),
      act('playSound', { preset: 'over', volume: 0.8 }), act('slowMotion', { factor: 0.4, seconds: 1.2 }), act('startTimer', { name: 'fallen', seconds: 1.8 }),
    ], 'When the keep has no HP left, it collapses and the game ends shortly after.'),
    rule('Game over', 'battle', [when('timerDone', { name: 'fallen' }), notInFeed], [
      act('maxVar', { name: 'bestWave', from: 'wave' }), act('save'), act('goToScene', { scene: 'Game over' }),
    ], 'Save the best wave and show the game over scene.'),
    rule('Fallen in a feed', 'battle', [when('timerDone', { name: 'fallen' }), inFeed], [act('endRun')],
      'In a game feed the fallen keep ends the run (the feed shows the monsters defeated).'),
  ];

  // ---- title ----
  const title = forestScene('Title', art);
  title.about = 'The title: the four tower elements bobbing on their pads, a slime and a bat on the path.';
  const showTowers = [['space-plasma-ball', -1.65], ['space-shield-bubble', -0.55], ['items-lightning', 0.55], ['items-emerald', 1.65]] as const;
  for (const [id, x] of showTowers) {
    title.objects.push(pic(`Pad ${x}`, stone, [x, 0.4, -0.5], 0.96));
    title.objects.push(pic(`Show ${id}`, art.img(id), [x, 0.5, 0.3], 0.72, { behaviours: [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 1.2 + x * 0.1 })] }));
  }
  title.objects.push(
    ...pathTiles(art).filter((t) => t.position[1] < -0.4 || t.position[1] > 3.3),
    ...keepPieces(art).map((o) => { o.behaviours = []; return o; }),
    animated('Title slime', art, [['hop', 'slime-hop']], [-2.9, -2.4, 0.2], 0.7),
    animated('Title bat', art, [['fly', 'bat-fly']], [2.9, 1.6, 0.2], 0.6, { behaviours: [newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: 1.6 })] }),
  );
  title.hud = [menuScreen.id];
  title.rules = [rule('Hello', 'title', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  // ---- game over ----
  const over = forestScene('Game over', art);
  over.about = 'The fallen keep: rubble and a cheering slime.';
  over.objects.push(
    ...keepPieces(art).map((o, i) => { o.behaviours = []; o.rotation = [0, 0, (i % 2 ? 1 : -1) * (8 + i * 5)]; o.position = [o.position[0], o.position[1] + 3, o.position[2]]; return o; }),
    animated('Winner slime', art, [['hop', 'slime-hop']], [0, -0.6, 0.3], 1.1, { behaviours: [newBehaviour('builtin', 'bob', 'Hover', { height: 0.2, speed: 2 })] }),
  );
  const dust = newObject('marker', 'Dust', [0, -2.4, 0.5]);
  dust.marker = { tag: 'dust', color: '#C8A27A' };
  over.objects.push(dust);
  over.hud = [overScreen.id];
  over.rules = [
    rule('Rubble', 'over', [when('sceneStart')], [act('burst', { at: 'dust', color: '#C8A27A', color2: '#6B4A35', count: 50, speed: 4, shape: 'square' }), act('playSound', { preset: 'fail', volume: 0.5 })]),
    rule('Dust', 'over', [when('every', { seconds: 1.6 })], [act('burst', { at: 'dust', color: '#C8A27A', color2: '#6B4A35', count: 12, speed: 1.5, shape: 'square' })]),
  ];

  p.scenes = [title, battle, over];
  p.start = title.id;
  return p;
}
