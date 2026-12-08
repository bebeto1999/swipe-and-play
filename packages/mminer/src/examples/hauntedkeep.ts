/**
 * Haunted Keep: a dark 2D top-down survival game in portrait. You hide in a small room of a castle
 * at night. Each night a fiend (a level-N bat or slime with an HP bar) comes down the corridor and
 * batters the room's door. Coins trickle in over time: tap a floor tile to build a crossbow turret,
 * tap a turret to upgrade it, tap the door to repair it (or reinforce it when it is whole). Survive
 * ten nights and dawn breaks; if the door's HP reaches 0 the fiend gets in.
 *
 * The room is lit for real: floor and walls are textured primitives, and the door, crossbows, fiends
 * and hero are sprites lit by the scene lights, all under flickering torch point lights (setLight)
 * over a dim ambient, with vignette, grading and bloom as scene post effects. Repairing and
 * reinforcing the door (calcVar / clampVar / varVsVar), warnings, the coin trickle, winning and
 * losing are rules; the fiend (with its HP bar and level riding on it), its attacks and the turrets
 * are one developer script.
 */
import { uid } from '../core/ids';
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Asset, Condition, PostSettings, Project, Rule, Scene, SceneObject, SpriteClip, Vec3 } from '../core/schema';
import { PACK_ANIMS, PACK_IMAGES, packAnimAsset, packImageAsset } from '../library/pack';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

/** Nights to survive. */
export const HAUNTED_NIGHTS = 10;
/** Nights a run lasts in a game feed (Swipe & Play): the fifth fiend is the Night Lord. */
export const HAUNTED_FEED_NIGHTS = 5;
/** Room floor tiles (x columns, y rows); the bottom middle one is the hiding spot. */
export const HAUNTED_COLS = [-2.2, -1.1, 0, 1.1, 2.2];
export const HAUNTED_ROWS = [2.0, 0.9, -0.2, -1.3, -2.4, -3.5];
export const HAUNTED_DOOR: [number, number] = [0, 3.1];

export const HAUNTED_KEEP_SOURCE = `// Haunted Keep: the fiend, its attacks on the door, the crossbows and the torch flicker.
// Rules in the Night scene do the rest: coins over time, repairing and reinforcing the door (tap it),
// door warnings, winning and losing.
const NIGHTS = ${HAUNTED_NIGHTS};
const FEED_NIGHTS = ${HAUNTED_FEED_NIGHTS};   // a run in a game feed (game.feed.mode) is shorter
const DOOR = ${JSON.stringify(HAUNTED_DOOR)};
const ENTRY_Y = 9.4;
const TURRET_MAX = 5;
const BAR_W = 0.68;   // the "Bar fill" template's width
const BAR_Y = 0.6;    // HP bar height over the fiend's centre, in its own size

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const coins = (game) => num(game.get("coins"), 0);
function say(game, text, at, color, size) { game.popText(text, at, { color: color || "#FFFFFF", size: size || 0.42, life: 1.2 }); }
function coinTarget(game) {
  const w = game.toWorld ? game.toWorld(46, 22) : null;
  return w ? [w[0], w[1], 1] : [-3.1, 7.6, 1];
}

// ---- the door (its HP lives in the doorHp / doorMax variables; repairs are rules) ----
function punchDoor(st, game, k) {
  const d = st.door; if (!d) return;
  d.setScale(1 + 0.12 * k, 1 - 0.1 * k, 1);
  d.setRotation(0, 0, game.random(-6, 6) * k);
  game.tween(d, { scale: 1, rotation: [0, 0, 0] }, 0.3, { ease: "back" });
}

// ---- turrets ----
const turretDamage = (lvl) => 10 * Math.pow(1.6, lvl - 1);
function placeStars(t) {
  const n = t.stars.length, w = 0.17;
  t.stars.forEach((s, i) => s.setPosition(t.x + (i - (n - 1) / 2) * w, t.y - 0.42, 0.5));
}
function makeStars(game, t) {
  for (const s of t.stars) s.destroy();
  t.stars = [];
  for (let i = 0; i < t.lvl; i++) { const s = game.spawn("Star", [t.x, t.y, 0.5]); if (s) t.stars.push(s); }
  placeStars(t);
}
function build(st, game, tile) {
  const cost = num(game.get("turretCost"), 30);
  const p = tile.position;
  if (coins(game) < cost) { say(game, "A crossbow costs " + cost, [p[0], p[1] + 0.6, 2], "#FF6B5A"); game.sound("fail", 0.4); return; }
  const a = game.spawn("Crossbow", [p[0], p[1], 0.3]);
  if (!a) return;
  game.add("coins", -cost);
  game.set("turretCost", cost + 12);
  const t = { a, tile, x: p[0], y: p[1], lvl: 1, cd: 0.6, stars: [] };
  st.used[tile.id] = t;
  st.turrets.push(t);
  makeStars(game, t);
  a.setScale(0.01, 0.01, 0.01);
  game.tween(a, { scale: 1 }, 0.35, { ease: "back" });
  game.burst([p[0], p[1], 0.6], { color: "#FFB347", color2: "#FFFFFF", count: 16, speed: 2.2, shape: "star" });
  say(game, "Crossbow!", [p[0], p[1] + 0.6, 2], "#FFD54A", 0.4);
  game.sound("place", 0.7);
  game.vibrate(15);
}
function upgrade(st, game, t) {
  const at = [t.x, t.y + 0.6, 2];
  if (t.lvl >= TURRET_MAX) { say(game, "Fully upgraded", at, "#FFD54A", 0.38); return; }
  const cost = 35 * t.lvl;
  if (coins(game) < cost) { say(game, "Upgrade needs " + cost, at, "#FF6B5A", 0.38); game.sound("fail", 0.4); return; }
  game.add("coins", -cost);
  t.lvl += 1;
  makeStars(game, t);
  t.a.setScale(1.4, 1.4, 1);
  game.tween(t.a, { scale: 1 + 0.06 * (t.lvl - 1) }, 0.4, { ease: "elastic" });
  game.burst([t.x, t.y, 0.6], { color: "#FFD54A", color2: "#FFFFFF", count: 24, speed: 3, shape: "star" });
  say(game, "Crossbow Lv " + t.lvl, at, "#FFD54A", 0.42);
  game.sound("combo", 0.6);
}

// ---- the fiend ----
// Things that ride on the fiend (attached; the numbers are offsets in the fiend's own size).
function rider(game, a, name, at) {
  const r = game.spawn(name, at);
  if (r) r.attachTo(a, false);
  return r;
}
function spawnFiend(st, game) {
  const w = st.night, boss = w === st.nights;
  const kind = boss || w % 2 === 0 ? "Slime ghoul" : "Bat fiend";
  const scale = boss ? 2.3 : 1.35 + 0.05 * w;
  const a = game.spawn(kind, [0, ENTRY_Y, 0.4]);
  if (!a) return;
  a.setScale(scale, scale, scale);
  const hp = Math.round(60 * Math.pow(1.33, w - 1) * (boss ? 1.5 : 1));
  st.mon = {
    a, kind, boss, scale, hp, max: hp, lvl: w, y: ENTRY_Y, x: 0, state: "walk",
    dmg: Math.round((4 + 2 * w) * (boss ? 1.3 : 1)), every: Math.max(0.95, 1.5 - w * 0.05), atkT: 0.6,
    speed: 1.5, half: (kind === "Bat fiend" ? 0.4 : 0.42) * scale,
    back: rider(game, a, "Bar back", [0, BAR_Y, 0.3]), fill: rider(game, a, "Bar fill", [0, BAR_Y, 0.32]),
    label: rider(game, a, "Fiend level", [0, BAR_Y + 0.17, 0.3]),
  };
  if (st.mon.label) st.mon.label.setText(boss ? "Night Lord · Lv " + w : "Lv " + w);
  game.set("monsterLevel", w);
  game.set("monsterPct", 100);
  say(game, (boss ? "The Night Lord" : kind) + " · Lv " + w, [0, 6.4, 2], boss ? "#FF4D6D" : "#C9A7FF", boss ? 0.7 : 0.55);
  game.sound(boss ? "over" : "whoosh", 0.6);
  game.shake(boss ? 0.3 : 0.12, 0.4);
  if (game.postPulse) game.postPulse({ vignette: 0.25, saturation: -0.3 }, 1.2);
}
function hurtFiend(st, game, dmg) {
  const m = st.mon;
  if (!m || m.state === "dead") return;
  m.hp -= dmg;
  game.set("monsterPct", Math.max(0, Math.ceil(m.hp / m.max * 100)));
  game.popText(String(Math.round(dmg)), [m.x + game.random(-0.4, 0.4), m.y + m.half, 1.5], { color: "#FFE08A", size: 0.38, rise: 0.7, life: 0.6 });
  m.a.flash("#FFFFFF", 0.1);
  if (m.fill) {
    // Shrink the red part from the right: scale it and keep its left end in place.
    const r = Math.max(0, m.hp / m.max), p = m.a.position;
    m.fill.setScale(Math.max(0.001, r), 1, 1);
    m.fill.setPosition(p[0] - (BAR_W / 2) * (1 - r) * m.scale, m.fill.y, m.fill.z);
  }
  if (m.hp <= 0) killFiend(st, game);
}
function killFiend(st, game) {
  const m = st.mon;
  m.state = "dead";
  for (const r of [m.back, m.fill, m.label]) if (r) r.destroy();
  const p = [m.x, m.y, 0.6];
  game.burst(p, { color: "#C9A7FF", color2: "#FFFFFF", count: 50, speed: 4.5, shape: "star" });
  const puff = game.spawn("Puff", [m.x, m.y, 0.7]);
  if (puff) { puff.setScale(m.scale, m.scale, 1); game.wait(0.5, () => puff.destroy()); }
  if (m.kind === "Slime ghoul") m.a.play("defeat");
  game.tween(m.a, { scale: 0.01, rotation: [0, 0, 160] }, 0.5, { ease: "in", then: () => m.a.destroy() });
  game.shake(0.25, 0.35);
  game.flash("#FFFFFF", 0.2);
  if (game.postPulse) game.postPulse({ bloom: 1.2, saturation: 0.2 }, 0.6);
  game.sound("cheer", 0.6);
  const reward = 30 + 15 * st.night;
  game.popText("+" + reward + " coins", [m.x, m.y + 1, 2], { color: "#FFD54A", size: 0.6, life: 1.3 });
  for (let i = 0; i < 5; i++) {
    const c = game.spawn("Coin", [m.x + game.random(-0.5, 0.5), m.y, 0.9]);
    if (!c) continue;
    game.wait(0.1 * i, () => game.tween(c, { position: coinTarget(game), scale: 0.6 }, 0.6, { ease: "in", then: () => { c.destroy(); game.sound("coin", 0.25); } }));
  }
  game.add("coins", reward);
  game.add("wavesCleared", 1);
  if (st.night >= st.nights) { st.over = true; st.won = true; game.set("playing", false); return; }
  st.breakT = 5;
  game.wait(1.2, () => say(game, "Night " + st.night + " survived", [0, 0.6, 2], "#FFFFFF", 0.6));
}
function hitDoor(st, game) {
  const m = st.mon;
  const hp = Math.max(0, num(game.get("doorHp"), 0) - m.dmg), max = num(game.get("doorMax"), 100);
  game.set("doorHp", hp);
  punchDoor(st, game, 1);
  game.popText("-" + m.dmg, [DOOR[0] + game.random(-0.5, 0.5), DOOR[1] + 0.2, 1.6], { color: "#FF4D4D", size: 0.5 });
  game.burst([DOOR[0], DOOR[1] + 0.4, 0.8], { color: "#8B5A2B", color2: "#D9A066", count: 12, speed: 3, shape: "square", gravity: 6 });
  game.shake(0.12 + 0.02 * m.lvl, 0.25);
  if (game.postPulse) game.postPulse({ fringing: 0.5, vignette: 0.15 }, 0.35);
  game.sound("hit", 0.7);
  game.vibrate(25);
  if (st.hero && hp / max < 0.5 && st.hero.currentClip !== "run") st.hero.play("run");
  if (hp <= 0) breakIn(st, game);
}
function breakIn(st, game) {
  st.over = true;
  game.set("playing", false);
  const m = st.mon;
  m.state = "in";
  for (const r of [m.back, m.fill, m.label]) if (r) r.destroy();
  if (st.door) game.tween(st.door, { scale: 0.01, rotation: [0, 0, 90] }, 0.3, { ease: "in", then: () => st.door.hide() });
  game.burst([DOOR[0], DOOR[1], 0.9], { color: "#8B5A2B", color2: "#D9A066", count: 60, speed: 6, shape: "square", gravity: 5 });
  game.wait(0.35, () => game.tween(m.a, { position: [0, -2.6, 0.9] }, 0.9, { ease: "in" }));
  if (st.hero) game.wait(1.0, () => { st.hero.play("jump"); game.tween(st.hero, { scale: 0.01 }, 0.4, { ease: "in" }); });
}

// ---- the preview of a game feed: a keeper that builds, upgrades and mends by itself ----
function botMove(st, game) {
  if (st.over) return;
  const c = coins(game);
  const hp = num(game.get("doorHp"), 100), max = num(game.get("doorMax"), 100), fix = num(game.get("repairCost"), 20);
  if (hp < max * 0.45 && c >= fix) {
    // The same repair the door rules make on a tap.
    const heal = Math.min(max - hp, Math.round(max * 0.4));
    game.add("coins", -fix); game.add("repairCost", 5); game.set("doorHp", hp + heal);
    game.popText("+" + heal + " door HP", [DOOR[0], DOOR[1] + 0.9, 2], { color: "#7DFF8A", size: 0.5 });
    punchDoor(st, game, 0.6);
    return;
  }
  // The free tile nearest the door (the middle first); a new crossbow while there are few, else upgrade the weakest.
  const free = st.tiles.filter((t) => !st.used[t.id]).sort((a, b) => (b.position[1] - a.position[1]) || (Math.abs(a.position[0]) - Math.abs(b.position[0])));
  const low = st.turrets.slice().sort((a, b) => a.lvl - b.lvl)[0];
  const cost = num(game.get("turretCost"), 30);
  if (free.length && c >= cost && (st.turrets.length < 3 || !low || low.lvl >= TURRET_MAX || cost <= 35 * low.lvl)) build(st, game, free[0]);
  else if (low && low.lvl < TURRET_MAX && c >= 35 * low.lvl) upgrade(st, game, low);
}

// ---- torches ----
function flicker(st, game, dt) {
  for (const t of st.torches) {
    t.k += dt;
    const f = 0.8 + 0.12 * Math.sin(t.k * 9 + t.ph) + 0.08 * Math.sin(t.k * 23.7 + t.ph * 2) + game.random(-0.04, 0.04);
    t.light.setLight({ intensity: t.base * f });
    if (t.flame) t.flame.setScale(t.s * (0.88 + 0.15 * f), t.s * (0.9 + 0.25 * f), 1);
  }
}

behaviour("Haunted Keep", {
  settings: { coinsAtStart: 60 },
  start(me, game) {
    const st = this;
    st.door = game.find("Door");
    st.hero = game.find("Hero");
    st.tiles = game.byTag("floor");
    st.used = {};
    st.turrets = []; st.bolts = [];
    st.mon = null; st.night = 0; st.breakT = 3.5; st.over = false; st.won = false; st.t = 0;
    st.nights = game.feed.mode ? FEED_NIGHTS : NIGHTS; st.botT = 1.2;
    const lights = game.byTag("torch"), flames = game.byTag("flame");
    st.torches = lights.map((l, i) => {
      const fl = flames.find((f) => Math.hypot(f.position[0] - l.position[0], f.position[1] - l.position[1]) < 0.3) || null;
      return { light: l, flame: fl, base: l.light ? l.light.intensity : 2, s: fl ? fl.scale[0] : 1, k: 0, ph: i * 1.7 };
    });
    game.set("coins", num(st.coinsAtStart, 60)); game.set("turretCost", 30);
    game.set("night", 0); game.set("wavesCleared", 0); game.set("monsterLevel", 1); game.set("monsterPct", 100);
    game.set("playing", true);
    // The door rules call this to make the door jump when it is repaired or reinforced.
    me.punchDoor = () => { punchDoor(st, game, 0.6); game.vibrate(15); };
    game.wait(0.8, () => say(game, "Tap the floor to build crossbows", [0, -0.4, 2], "#FFE9B0", 0.42));
    game.wait(2.2, () => say(game, "Something is coming...", [0, 5.6, 2], "#C9A7FF", 0.5));
  },
  update(me, game, dt) {
    const st = this;
    st.t += dt;
    flicker(st, game, dt);
    if (game.feed.mode === "preview") { st.botT -= dt; if (st.botT <= 0) { st.botT = 0.9; botMove(st, game); } }
    const m = st.mon;
    // between nights
    if (!st.over && (!m || m.state === "dead")) {
      st.breakT -= dt;
      if (st.breakT <= 0) { st.night += 1; game.set("night", st.night); spawnFiend(st, game); }
    }
    // the fiend walks to the door, then batters it
    if (m && (m.state === "walk" || m.state === "attack")) {
      const stopY = DOOR[1] + 0.5 + m.half;
      if (m.state === "walk") {
        m.y = Math.max(stopY, m.y - m.speed * dt);
        m.x = 0.25 * Math.sin(st.t * 2.2);
        if (m.y <= stopY) { m.state = "attack"; m.atkT = 0.4; }
        m.a.setPosition(m.x, m.y, 0.4);
      } else {
        m.atkT -= dt;
        m.x *= 0.9;
        if (m.atkT <= 0 && !st.over) {
          m.atkT = m.every;
          m.y = stopY;
          game.tween(m.a, { position: [m.x, stopY - 0.4, 0.4] }, 0.09, { ease: "in", then: () => {
            if (m.state === "attack" && !st.over) hitDoor(st, game);
            if (m.state === "attack") game.tween(m.a, { position: [m.x, stopY, 0.4] }, 0.2, { ease: "out" });
          } });
        }
      }
    }
    // crossbows aim and shoot
    const live = m && (m.state === "walk" || m.state === "attack") && m.y < 7.6 && !st.over;
    for (const t of st.turrets) {
      if (!live) continue;
      const dx = m.x - t.x, dy = m.y - t.y;
      t.a.setRotation(0, 0, Math.atan2(dy, dx) * 180 / Math.PI + 90);
      t.cd -= dt;
      if (t.cd > 0) continue;
      t.cd = Math.max(0.45, 1.0 - 0.08 * (t.lvl - 1));
      const b = game.spawn("Bolt", [t.x, t.y, 0.7]);
      if (!b) { hurtFiend(st, game, turretDamage(t.lvl)); continue; }
      st.bolts.push({ a: b, x: t.x, y: t.y, dmg: turretDamage(t.lvl) });
      game.sound("click", 0.12);
    }
    for (const b of st.bolts) {
      const tx = m ? m.x : b.x, ty = m ? m.y : b.y + 1;
      const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy), step = 13 * dt;
      if (!m || m.state === "dead" || m.state === "in") { b.done = true; b.a.destroy(); continue; }
      if (d <= step + 0.3) {
        b.done = true; b.a.destroy();
        game.burst([tx, ty - 0.2, 0.9], { color: "#FFB347", color2: "#FFFFFF", count: 6, speed: 2, life: 0.3 });
        hurtFiend(st, game, b.dmg);
        continue;
      }
      b.x += dx / d * step; b.y += dy / d * step;
      b.a.setPosition(b.x, b.y, 0.7);
      b.a.setRotation(0, 0, Math.atan2(dy, dx) * 180 / Math.PI - 90);
    }
    st.bolts = st.bolts.filter((b) => !b.done);
  },
  on: {
    tapAnywhere(me, game, tapped) {
      // The preview plays itself (the feed turns a tap on the card into Play).
      if (this.over || !tapped || game.feed.mode === "preview") return;
      const t = this.turrets.find((x) => x.a === tapped || x.stars.includes(tapped));
      if (t) { upgrade(this, game, t); return; }
      if (tapped.hasTag && tapped.hasTag("floor")) {
        const have = this.used[tapped.id];
        if (have) upgrade(this, game, have); else build(this, game, tapped);
      }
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

type Opts = { tags?: string[]; about?: string; hidden?: boolean; behaviours?: SceneObject['behaviours']; lit?: boolean };
function finish(o: SceneObject, opts: Opts): SceneObject {
  // "Lit by scene lights": the sprite sits in the dark room and catches the torchlight.
  if (opts.lit && o.sprite) o.sprite.lit = true;
  if (opts.tags) o.tags = opts.tags;
  if (opts.about) o.about = opts.about;
  if (opts.hidden) o.visible = false;
  if (opts.behaviours) o.behaviours = opts.behaviours;
  return o;
}
function pic(name: string, asset: Asset, pos: Vec3, height: number, opts: Opts = {}): SceneObject {
  const o = newObject('sprite', name, pos);
  const ratio = Number(asset.meta.width ?? 1) / Number(asset.meta.height ?? 1);
  o.sprite = { asset: asset.id, color: '#FFFFFF', width: Math.round(ratio * height * 100) / 100, height };
  return finish(o, opts);
}
function quad(name: string, pos: Vec3, width: number, height: number, color: string, opts: Opts = {}): SceneObject {
  const o = newObject('sprite', name, pos);
  o.sprite = { color, width, height };
  return finish(o, opts);
}
function animated(name: string, art: Art, clips: Array<[string, string]>, pos: Vec3, height: number, opts: Opts = {}): SceneObject {
  const list: SpriteClip[] = clips.map(([clip, id]) => {
    const an = PACK_ANIMS.find((a) => a.id === id)!;
    return { name: clip, asset: art.anim(id).id, frames: an.frames, fps: an.fps, ...(an.loop ? {} : { loop: false }) };
  });
  const first = PACK_ANIMS.find((a) => a.id === clips[0][1])!;
  const o = newObject('sprite', name, pos);
  o.sprite = { asset: list[0].asset, color: '#FFFFFF', width: Math.round((first.frameWidth / first.frameHeight) * height * 100) / 100, height, frames: list[0].frames, fps: list[0].fps, clips: list };
  return finish(o, opts);
}
/** World text (unlit, so it stays readable in the dark). */
function words(name: string, text: string, pos: Vec3, size: number, color: string): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  return o;
}
/** A lit, textured block (floor or wall). */
function block(name: string, texture: Asset, pos: Vec3, size: number, color: string, opts: Opts = {}): SceneObject {
  const o = newObject('primitive', name, pos);
  o.scale = [size, size, 0.3];
  o.render = { primitive: 'box', material: { color, texture: texture.id, gloss: 0.25 }, castShadows: false, receiveShadows: false };
  o.physics = { body: 'none', shape: 'box', mass: 1, bounce: 0, friction: 0.5, drag: 0, gravityScale: 1 };
  o.locked = true;
  return finish(o, opts);
}

// ---------- the room ----------

const DARK = '#05040A';

/** Dim and cold, so the torches do the lighting; vignette, a little bloom on the flames. */
export const HAUNTED_POST: PostSettings = {
  enabled: true, bloom: 0.55, bloomThreshold: 0.6, vignette: 0.8, saturation: 0.82, contrast: 1.18,
  brightness: 1.0, fringing: 0.03, sharpen: 0.1, tonemap: 'aces',
};

interface RoomOpts { torches?: boolean; ambient?: string; post?: Partial<PostSettings> }

function roomScene(name: string, art: Art, o: RoomOpts = {}): Scene {
  const s = newScene(name, '2d');
  s.look = 'night';
  s.lookOverrides = { sky: DARK, horizon: DARK, ambient: o.ambient ?? '#3A3A5E', sunIntensity: 0, shadows: false, fog: false, exposure: 1.1, toneMapping: 'linear' };
  s.gravity = 0;
  s.floorY = null;
  s.post = { ...HAUNTED_POST, ...(o.post ?? {}) };
  const cam = newObject('camera', 'Camera', [0, 0, 10]);
  cam.position = [0, 0, 10];
  cam.rotation = [0, 0, 0];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 8, near: 0.1, far: 100, clearColor: DARK, main: true };
  cam.about = 'Top-down portrait view of the room (bottom) and the corridor (top).';
  s.objects = [cam];

  const stone = art.img('tiles-stone-block'), brick = art.img('tiles-brick-block'), plank = art.img('tiles-plank-block');
  // Room floor: 5 x 6 stone tiles. The bottom middle one is where the hero hides.
  HAUNTED_ROWS.forEach((y, r) => HAUNTED_COLS.forEach((x, c) => {
    const hide = r === HAUNTED_ROWS.length - 1 && c === 2;
    s.objects.push(block(hide ? 'Hiding spot' : `Floor ${r + 1}-${c + 1}`, hide ? plank : stone, [x, y, -0.3], 1.1, hide ? '#B8A890' : '#A8ACC8', { tags: hide ? [] : ['floor'] }));
  }));
  // Walls around the room, the door gap at the top.
  const wall = (n: string, x: number, y: number) => s.objects.push(block(n, brick, [x, y, -0.2], 1.1, '#6E6070', { tags: ['wall'] }));
  [-3.3, -2.2, -1.1, 1.1, 2.2, 3.3].forEach((x, i) => wall(`Top wall ${i + 1}`, x, HAUNTED_DOOR[1]));
  [-3.3, -2.2, -1.1, 0, 1.1, 2.2, 3.3].forEach((x, i) => wall(`Bottom wall ${i + 1}`, x, -4.6));
  HAUNTED_ROWS.forEach((y, i) => { wall(`Left wall ${i + 1}`, -3.3, y); wall(`Right wall ${i + 1}`, 3.3, y); });
  // The corridor the fiend comes down: two tiles wide, walled both sides.
  [4.2, 5.3, 6.4, 7.5, 8.6].forEach((y, i) => {
    s.objects.push(block(`Corridor ${i + 1}a`, stone, [-0.55, y, -0.3], 1.1, '#7A7894'));
    s.objects.push(block(`Corridor ${i + 1}b`, stone, [0.55, y, -0.3], 1.1, '#7A7894'));
    wall(`Corridor wall ${i + 1}a`, -1.65, y);
    wall(`Corridor wall ${i + 1}b`, 1.65, y);
  });

  const door = pic('Door', art.img('tiles-door'), [HAUNTED_DOOR[0], HAUNTED_DOOR[1], 0.2], 1.15, { tags: ['door'], lit: true, about: 'The room\'s door. Tap it to repair it, or to reinforce it when it is whole (rules).' });
  s.objects.push(door);

  if (o.torches !== false) {
    const spots: Array<[number, number]> = [[-3.3, 1.45], [3.3, 1.45], [-3.3, -2.95], [3.3, -2.95], [-1.65, 5.85], [1.65, 5.85]];
    spots.forEach(([x, y], i) => {
      const flame = pic(`Torch ${i + 1}`, art.img('space-plasma-ball'), [x, y, 0.5], 0.5, {
        tags: ['flame'], about: 'A torch flame on the wall. Embers come from the Particle emitter library behaviour.',
        behaviours: [newBehaviour('builtin', 'particles', 'Particle emitter', { every: 0.22, count: 1, speed: 0.5, size: 0.06, life: 0.9, gravity: -1.5, color: '#FFB347', color2: '#FF4A1C', shape: 'dot', areaX: 0.12, areaY: 0.05, areaZ: 0 })],
      });
      const light = newObject('light', `Torch light ${i + 1}`, [x, y, 1.1]);
      light.position = [x * 0.9, y, 1.1];
      light.light = { type: 'point', color: '#FFB873', intensity: 2.4, shadows: false, range: 5.2 };
      light.tags = ['torch'];
      light.about = 'The warm light of a torch; the script makes it flicker.';
      s.objects.push(flame, light);
    });
  }
  return s;
}

export function hauntedKeepProject(): Project {
  const p = newProject('Haunted Keep', '2d');
  p.settings.ui = { theme: 'retro' }; // Retro HUD: pixel font and stepped corners to match the pixel art.
  p.example = 'hauntedkeep';
  p.scenes = [];
  p.assets = [];
  p.settings.orientation = 'portrait';
  p.settings.developer = true;
  const art = packArt(p);
  p.variables = [
    newVariable('coins', 60), newVariable('turretCost', 30), newVariable('repairCost', 20), newVariable('doorUpCost', 60),
    newVariable('doorHp', 100), newVariable('doorMax', 100), newVariable('doorPct', 100), newVariable('heal', 0),
    newVariable('night', 0), newVariable('wavesCleared', 0), newVariable('monsterLevel', 1), newVariable('monsterPct', 100),
    newVariable('playing', false), newVariable('bestNight', 0, true),
  ];

  const script = newScript('Haunted Keep', 'developer', HAUNTED_KEEP_SOURCE);
  script.steps = [
    'Each night a fiend one level stronger (a bat or a slime; the tenth is the Night Lord) walks down the corridor to the door. Its HP bar and its level ride over it; hits flash it white.',
    'At the door it lunges and hits it again and again: doorHp goes down, the door shakes, splinters fly, the camera shakes, damage pops up. (Tapping the door to repair or reinforce it is rules.)',
    'Tap a floor tile to build a crossbow (the price goes up each time); tap a crossbow to upgrade it (up to 5 stars). Crossbows turn to the fiend and shoot bolts.',
    'When the fiend falls it drops coins and the next night starts a few seconds later. The torches flicker the whole time (setLight).',
  ];
  script.settings = [{ key: 'coinsAtStart', label: 'Coins at the start', value: 60, min: 0, max: 500, step: 5 }];
  script.notes = [
    'Needs code: the fiend\'s walk-then-attack loop, aiming and bolts. Repairing and reinforcing the door are rules (calcVar, clampVar, varVsVar).',
  ];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Night HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'Coins {coins}', anchor: 'top', align: 'left', color: '#FFD54A' },
    { id: uid('e'), type: 'text', text: 'Night {night}/10', anchor: 'top', align: 'center', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' } },
    { id: uid('e'), type: 'text', text: `Night {night}/${HAUNTED_FEED_NIGHTS}`, anchor: 'top', align: 'center', size: 'big', showWhen: { name: 'feedMode', op: 'ne', value: '' } },
    { id: uid('e'), type: 'text', text: 'Fiend Lv {monsterLevel} · {monsterPct}%', anchor: 'top', align: 'center', size: 'small', color: '#C9A7FF' },
    { id: uid('e'), type: 'text', text: 'Door {doorHp}/{doorMax}', anchor: 'top', align: 'right' },
    { id: uid('e'), type: 'bar', bind: 'doorHp', maxVar: 'doorMax', anchor: 'top', align: 'right', color: '#E0A050' },
    { id: uid('e'), type: 'text', text: 'Floor tile: crossbow {turretCost} · Crossbow: upgrade', anchor: 'bottom', size: 'small', color: '#FFE9B0' },
    { id: uid('e'), type: 'text', text: 'Door: repair {repairCost} · reinforce {doorUpCost}', anchor: 'bottom', size: 'small', color: '#FFE9B0' },
  ];
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Haunted Keep', anchor: 'top', size: 'huge', color: '#E8D9FF' },
    { id: uid('e'), type: 'text', text: 'Hide in the room. Build crossbows. Hold the door until dawn.', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Hide', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Night' })] },
    { id: uid('e'), type: 'text', text: 'Best: night {bestNight}', anchor: 'bottom', size: 'small', color: '#C9A7FF' },
  ];
  const lostScreen = newScreen('Lost screen', 'hud');
  lostScreen.elements = [
    { id: uid('e'), type: 'text', text: 'The door gave way', anchor: 'top', size: 'big', color: '#FF8A8A' },
    { id: uid('e'), type: 'text', text: 'Night {night}', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Best: night {bestNight}', anchor: 'top', size: 'small', color: '#C9A7FF' },
    { id: uid('e'), type: 'button', text: 'Hide again', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Night' })] },
    { id: uid('e'), type: 'button', text: 'Title', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Title' })] },
  ];
  const dawnScreen = newScreen('Dawn screen', 'hud');
  dawnScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Dawn!', anchor: 'top', size: 'huge', color: '#FFE08A' },
    { id: uid('e'), type: 'text', text: 'You held the door for all 10 nights.', anchor: 'top' },
    { id: uid('e'), type: 'button', text: 'Play again', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Night' })] },
    { id: uid('e'), type: 'button', text: 'Title', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Title' })] },
  ];
  p.screens = [hud, titleScreen, lostScreen, dawnScreen];

  // ---- the night ----
  const night = roomScene('Night', art);
  night.about = 'A dark castle room seen from above: 5 x 6 floor tiles (x -2.2..2.2, y 2..-3.5), the door at (0, 3.1) and a corridor above it where the fiend comes down. Torches on the walls light it.';
  const keeper = newObject('group', 'Keeper', [0, 0, 0]);
  keeper.about = 'Runs the night: the fiend, the door and the crossbows (developer script).';
  keeper.behaviours = [newBehaviour('script', script.id, script.name, { coinsAtStart: 60 })];
  const hero = animated('Hero', art, [['idle', 'hero-idle'], ['run', 'hero-run'], ['jump', 'hero-jump']], [0, HAUNTED_ROWS[HAUNTED_ROWS.length - 1], 0.3], 0.95, { lit: true, about: 'You, hiding in the corner of the room.' });
  const tpl = (o: SceneObject, about: string) => { o.visible = false; o.about = `Template: ${about}`; o.position = [0, 14, 0]; return o; };
  night.objects.push(keeper, hero,
    tpl(pic('Crossbow', art.img('space-enemy-drone'), [0, 0, 0.3], 0.8, { tags: ['turret'], lit: true }), 'a crossbow turret, built on a floor tile.'),
    tpl(pic('Bolt', art.img('space-red-laser'), [0, 0, 0.7], 0.5), 'a crossbow bolt.'),
    tpl(pic('Star', art.img('items-star'), [0, 0, 0.5], 0.19), 'one upgrade star under a crossbow.'),
    tpl(animated('Bat fiend', art, [['fly', 'bat-fly']], [0, 0, 0.4], 0.8, { tags: ['fiend'], lit: true }), 'the bat fiend (odd nights).'),
    tpl(animated('Slime ghoul', art, [['hop', 'slime-hop'], ['defeat', 'slime-defeat']], [0, 0, 0.4], 0.84, { tags: ['fiend'], lit: true }), 'the slime ghoul (even nights, and the Night Lord).'),
    tpl(quad('Bar back', [0, 0, 0.8], 0.74, 0.11, '#120E18'), 'the back of the fiend HP bar (the script attaches one to each fiend).'),
    tpl(quad('Bar fill', [0, 0, 0.82], 0.68, 0.06, '#E0303A'), 'the red part of the fiend HP bar.'),
    tpl(words('Fiend level', 'Lv 1', [0, 0, 0.8], 0.2, '#C9A7FF'), 'the level over a fiend (the script sets its text).'),
    tpl(animated('Puff', art, [['boom', 'explosion']], [0, 0, 0.7], 1.2), 'the burst when a fiend is defeated.'),
    tpl(animated('Coin', art, [['spin', 'coin-spin']], [0, 0, 0.9], 0.42), 'a coin flying to the counter.'),
  );
  night.hud = [hud.id];
  // The door answers the player's taps; in a feed's preview the keeper plays alone.
  const doorTap = [when('varCompare', { name: 'playing', op: 'eq', value: true }), when('varCompare', { name: 'feedMode', op: 'ne', value: 'preview' })];
  const plain = when('varCompare', { name: 'feedMode', op: 'eq', value: '' }), inFeed = when('varCompare', { name: 'feedMode', op: 'ne', value: '' });
  night.rules = [
    rule('Creak', 'night', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })]),
    rule('Coins over time', 'coins', [when('every', { seconds: 1 }), when('varCompare', { name: 'playing', op: 'eq', value: true })], [act('addVar', { name: 'coins', value: 3 })], 'Every second you earn 3 coins while the night lasts.'),
    rule('A new door', 'door', [when('sceneStart')], [
      act('setVar', { name: 'doorHp', value: 100 }), act('setVar', { name: 'doorMax', value: 100 }), act('setVar', { name: 'doorPct', value: 100 }),
      act('setVar', { name: 'repairCost', value: 20 }), act('setVar', { name: 'doorUpCost', value: 60 }),
    ], 'Each night starts with a whole door of 100 HP.'),
    // Tapping the door. The "not enough coins" rules come first and reinforcing before repairing,
    // so one tap only ever does one of them (a repair that fills the door must not also reinforce it).
    rule('Reinforcing needs coins', 'door', [when('tap', { target: 'Door' }), ...doorTap, when('varVsVar', { name: 'doorHp', op: 'gte', other: 'doorMax' }), when('varVsVar', { name: 'coins', op: 'lt', other: 'doorUpCost' })], [
      act('popText', { text: 'Reinforcing needs {doorUpCost} coins', at: 'Door', color: '#FF6B5A', size: 0.42, lift: 0.9 }), act('playSound', { preset: 'fail', volume: 0.4 }),
    ]),
    rule('Repair needs coins', 'door', [when('tap', { target: 'Door' }), ...doorTap, when('varVsVar', { name: 'doorHp', op: 'lt', other: 'doorMax' }), when('varVsVar', { name: 'coins', op: 'lt', other: 'repairCost' })], [
      act('popText', { text: 'Repair needs {repairCost} coins', at: 'Door', color: '#FF6B5A', size: 0.42, lift: 0.9 }), act('playSound', { preset: 'fail', volume: 0.4 }),
    ]),
    rule('Reinforce the door', 'door', [when('tap', { target: 'Door' }), ...doorTap, when('varVsVar', { name: 'doorHp', op: 'gte', other: 'doorMax' }), when('varVsVar', { name: 'coins', op: 'gte', other: 'doorUpCost' })], [
      act('calcVar', { name: 'coins', expr: 'coins - doorUpCost' }), act('calcVar', { name: 'doorUpCost', expr: 'round(doorUpCost * 1.6)' }),
      act('addVar', { name: 'doorMax', value: 60 }), act('calcVar', { name: 'doorHp', expr: 'doorMax' }),
      act('popText', { text: 'Door reinforced: {doorMax} HP', at: 'Door', color: '#FFD54A', size: 0.5, lift: 0.9 }),
      act('burst', { at: 'Door', color: '#FFD54A', color2: '#FFFFFF', count: 30, speed: 3, shape: 'star' }), act('playSound', { preset: 'combo', volume: 0.6 }),
      act('callScript', { target: 'Keeper', method: 'punchDoor' }),
    ], 'A whole door can be reinforced: +60 max HP and fully repaired. Each time costs 1.6 times more.'),
    rule('Repair the door', 'door', [when('tap', { target: 'Door' }), ...doorTap, when('varVsVar', { name: 'doorHp', op: 'lt', other: 'doorMax' }), when('varVsVar', { name: 'coins', op: 'gte', other: 'repairCost' })], [
      act('calcVar', { name: 'heal', expr: 'min(doorMax - doorHp, round(doorMax * 0.4))' }),
      act('calcVar', { name: 'coins', expr: 'coins - repairCost' }), act('addVar', { name: 'repairCost', value: 5 }),
      act('calcVar', { name: 'doorHp', expr: 'doorHp + heal' }), act('clampVar', { name: 'doorHp', min: 0, max: 'doorMax' }),
      act('popText', { text: '+{heal} door HP', at: 'Door', color: '#7DFF8A', size: 0.5, lift: 0.9 }),
      act('burst', { at: 'Door', color: '#C8915A', color2: '#FFE08A', count: 18, speed: 2.5, shape: 'square' }), act('playSound', { preset: 'place', volume: 0.7 }),
      act('callScript', { target: 'Keeper', method: 'punchDoor' }),
    ], 'A damaged door: pay to mend 40% of its max HP (never past full). Each repair costs 5 more.'),
    rule('Door percent', 'door', [when('every', { seconds: 0.2 })], [act('calcVar', { name: 'doorPct', expr: 'floor(doorHp * 100 / doorMax)' })], 'Keeps doorPct (for the warnings below) in step with the door.'),
    rule('Door below 80%', 'door', [when('varCompare', { name: 'doorPct', op: 'lt', value: 80 })], [
      act('popText', { text: 'The door\'s HP is less than 80%!', at: 'Door', color: '#FFB347', size: 0.42, lift: 1.1 }), act('playSound', { preset: 'fail', volume: 0.3 }),
    ], 'Warn when the door drops under 80%.'),
    rule('Door below 50%', 'door', [when('varCompare', { name: 'doorPct', op: 'lt', value: 50 })], [
      act('popText', { text: 'The door\'s HP is less than 50%!', at: 'Door', color: '#FF6B5A', size: 0.46, lift: 1.1 }), act('flash', { color: '#8B0000', seconds: 0.35 }), act('playSound', { preset: 'fail', volume: 0.5 }),
    ], 'A stronger warning under 50%.'),
    rule('Door about to break', 'door', [when('varCompare', { name: 'doorPct', op: 'lt', value: 25 })], [
      act('popText', { text: 'The door is about to break! Tap it!', at: 'Door', color: '#FF3B3B', size: 0.5, lift: 1.1 }), act('shake', { strength: 0.25, seconds: 0.4 }), act('vibrate', { ms: 80 }),
    ], 'Under 25%: shake and tell the player to repair.'),
    rule('Door breaks', 'door', [when('varCompare', { name: 'doorHp', op: 'lte', value: 0 })], [
      act('flash', { color: '#B00020', seconds: 0.8 }), act('shake', { strength: 0.6, seconds: 0.9 }), act('playSound', { preset: 'over', volume: 0.8 }),
      act('slowMotion', { factor: 0.5, seconds: 1.2 }), act('startTimer', { name: 'lost', seconds: 2.4 }),
    ], 'When the door has no HP left the fiend gets in, and the night is lost.'),
    rule('Lost', 'door', [when('timerDone', { name: 'lost' }), plain], [act('maxVar', { name: 'bestNight', from: 'night' }), act('save'), act('goToScene', { scene: 'Lost' })]),
    rule('Lost in a feed', 'door', [when('timerDone', { name: 'lost' }), inFeed], [act('endRun')], 'In a game feed the run ends here (the feed shows the nights survived).'),
    rule('All nights survived', 'nights', [when('varCompare', { name: 'wavesCleared', op: 'gte', value: HAUNTED_NIGHTS })], [
      act('playSound', { preset: 'cheer', volume: 0.8 }), act('burst', { at: 'Hero', color: '#FFE08A', color2: '#FFFFFF', count: 80, speed: 5, shape: 'star' }),
      act('popText', { text: 'Dawn is breaking!', at: 'Hero', color: '#FFE08A', size: 0.7, lift: 2.5 }), act('startTimer', { name: 'won', seconds: 2.5 }),
    ], 'After the tenth night, dawn.'),
    rule('Dawn in a feed', 'nights', [when('varCompare', { name: 'wavesCleared', op: 'gte', value: HAUNTED_FEED_NIGHTS }), inFeed], [
      act('playSound', { preset: 'cheer', volume: 0.8 }), act('burst', { at: 'Hero', color: '#FFE08A', color2: '#FFFFFF', count: 80, speed: 5, shape: 'star' }),
      act('popText', { text: 'Dawn is breaking!', at: 'Hero', color: '#FFE08A', size: 0.7, lift: 2.5 }), act('startTimer', { name: 'won', seconds: 2.5 }),
    ], `A game feed's run is ${HAUNTED_FEED_NIGHTS} nights: dawn comes after the last.`),
    rule('Won', 'nights', [when('timerDone', { name: 'won' }), plain], [act('maxVar', { name: 'bestNight', from: 'night' }), act('save'), act('goToScene', { scene: 'Dawn' })]),
    rule('Won in a feed', 'nights', [when('timerDone', { name: 'won' }), inFeed], [act('endRun')], 'In a game feed the run ends at dawn.'),
  ];

  // ---- title: the room, a bat circling in the corridor ----
  const title = roomScene('Title', art);
  title.about = 'The title: the empty room, torches, a bat hovering in the corridor.';
  title.objects.push(
    animated('Hero', art, [['idle', 'hero-idle']], [0, -3.5, 0.3], 0.95, { lit: true }),
    animated('Title bat', art, [['fly', 'bat-fly']], [0, 6.2, 0.4], 0.8, { lit: true, behaviours: [newBehaviour('builtin', 'bob', 'Hover', { height: 0.35, speed: 1.4 })] }),
  );
  title.objects.find((o) => o.name === 'Title bat')!.scale = [1.6, 1.6, 1];
  title.hud = [titleScreen.id];
  title.rules = [rule('Creak', 'title', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })])];

  // ---- lost: the slime ghoul in the room, the door gone ----
  const lost = roomScene('Lost', art, { post: { saturation: 0.5, vignette: 0.95 } });
  lost.about = 'The door is gone and the fiend sits in the room.';
  lost.objects = lost.objects.filter((o) => o.name !== 'Door');
  lost.objects.push(animated('Ghoul', art, [['hop', 'slime-hop']], [0, -1.3, 0.4], 0.84, { lit: true, behaviours: [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 1.5 })] }));
  lost.objects.find((o) => o.name === 'Ghoul')!.scale = [2, 2, 1];
  lost.hud = [lostScreen.id];
  lost.rules = [rule('Doom', 'lost', [when('sceneStart')], [act('playSound', { preset: 'fail', volume: 0.6 })])];

  // ---- dawn: warm light, the hero cheering ----
  const dawn = roomScene('Dawn', art, { ambient: '#B49A8A', post: { saturation: 1.1, vignette: 0.45, brightness: 1.05, bloom: 0.7 } });
  dawn.about = 'Morning light floods the room; the hero bounces.';
  const sunHero = animated('Hero', art, [['run', 'hero-run']], [0, -1.3, 0.4], 1.2, { lit: true, behaviours: [newBehaviour('builtin', 'bob', 'Hover', { height: 0.3, speed: 2.2 })] });
  const sparkle = newObject('marker', 'Sparkle', [0, 0.5, 0.6]);
  sparkle.marker = { tag: 'sparkle', color: '#FFE08A' };
  dawn.objects.push(sunHero, sparkle);
  dawn.hud = [dawnScreen.id];
  dawn.rules = [
    rule('Cheer', 'dawn', [when('sceneStart')], [act('playSound', { preset: 'cheer', volume: 0.8 }), act('burst', { at: 'sparkle', color: '#FFE08A', color2: '#FFFFFF', count: 80, speed: 5, shape: 'star' })]),
    rule('Sparkles', 'dawn', [when('every', { seconds: 1.2 })], [act('burst', { at: 'sparkle', color: '#FFE08A', color2: '#FFB347', count: 24, speed: 3, shape: 'star' })]),
  ];

  p.scenes = [title, night, lost, dawn];
  p.start = title.id;
  return p;
}
