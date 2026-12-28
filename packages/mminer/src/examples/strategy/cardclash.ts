/**
 * Card Clash: a 3D card battler in portrait. A walled arena seen from behind your own towers: two
 * lanes, a river with two bridges, and on each side a Keep (the king tower) flanked by two
 * Watchtowers. You hold four cards out of an eight-card deck (a played card goes to the back of the
 * queue, the next one comes in; the next card waits small at the left) and spend elixir that refills
 * over time, twice as fast in the last minute and in overtime. Drag a card onto your half (or tap a
 * card, then tap the field) to deploy: Shield Knight, Twin Archers, Stone Giant (hits buildings only),
 * Imp Pack (four quick imps), Boom Gnome (splash bombs), Ram Rider (a fast building-buster), Bolt
 * Cannon (a building that decays) or a Fireball (area damage anywhere). Troops walk their lane to
 * the nearest enemy building, pick fights with troops in sight, and towers shoot back. A fallen
 * Watchtower opens the ground in front of it for deploying and wakes the Keep.
 *
 * Three minutes, then sudden-death overtime; a crown for each tower, three for the Keep (an instant
 * win). Six arenas, each with its own colours and scenery and a red bot that plays by the same rules
 * but gets more elixir, stronger troops and more sense: it defends lanes under attack with fitting
 * counters, fireballs clumps and weak towers, and saves up for a tank push with support behind it.
 * Stars per arena = crowns of a win; one star opens the next arena.
 *
 * Built from the library's rigged hero (tinted per team, with primitive shields, bows, clubs, horns,
 * bombs and a ram), primitive towers, library trees / cacti / boulders / crystals, the hand of cards
 * and the elixir bar as world objects riding on the camera, a level select, the HUD / pause /
 * results screens and one developer script ("Arena") that runs the match.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { Asset, PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { PACK_MODELS, packModelAsset } from '../../library/pack';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule,
  saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, shape, type PrimOpts } from '../merge/common';

// ---------- the rules of the game ----------

export interface CardDef {
  name: string; icon: string; cost: number; kind: string; color: string;
  model?: string; count?: number; hp?: number; dmg?: number; every?: number; range?: number; speed?: number; r?: number; scale?: number;
  sight?: number; bldOnly?: boolean; building?: boolean; life?: number; proj?: string; splash?: number;
  spell?: boolean; bdmg?: number; radius?: number; tint?: [string, string];
}

/** The eight cards of the deck. Speeds in m/s, ranges edge to edge in metres, damage per hit. */
export const CARDS: Record<string, CardDef> = {
  knight: { name: 'Shield Knight', icon: '🛡', cost: 3, kind: 'knight', color: '#4F7BE8', model: 'Knight', hp: 720, dmg: 85, every: 1.1, range: 0.45, speed: 1.2, r: 0.38, scale: 0.9, tint: ['#3D7BFF', '#FF4B4B'] },
  archers: { name: 'Twin Archers', icon: '🏹', cost: 3, kind: 'archers', color: '#4F7BE8', model: 'Archer', count: 2, hp: 230, dmg: 50, every: 1.0, range: 4.8, speed: 1.25, r: 0.3, scale: 0.75, proj: 'Arrow', tint: ['#5AA2FF', '#FF7070'] },
  giant: { name: 'Stone Giant', icon: '🗿', cost: 5, kind: 'giant', color: '#E08A2E', model: 'Giant', hp: 2100, dmg: 130, every: 1.5, range: 0.6, speed: 0.85, r: 0.6, scale: 1.6, bldOnly: true, tint: ['#2C55C8', '#C8302C'] },
  imps: { name: 'Imp Pack', icon: '👺', cost: 2, kind: 'imps', color: '#4F7BE8', model: 'Imp', count: 4, hp: 90, dmg: 42, every: 0.85, range: 0.35, speed: 2.1, r: 0.24, scale: 0.5, tint: ['#47C6FF', '#FF6FA8'] },
  fireball: { name: 'Fireball', icon: '🔥', cost: 4, kind: 'fireball', color: '#E8573D', spell: true, dmg: 330, bdmg: 115, radius: 2.3 },
  bomber: { name: 'Boom Gnome', icon: '💣', cost: 3, kind: 'bomber', color: '#E08A2E', model: 'Bomber', hp: 280, dmg: 120, splash: 1.3, every: 1.8, range: 4.3, speed: 1.15, r: 0.32, scale: 0.7, proj: 'Bomb', tint: ['#3A6BE0', '#E04A3A'] },
  ram: { name: 'Ram Rider', icon: '🐏', cost: 4, kind: 'ram', color: '#A45CF0', model: 'Ram rider', hp: 950, dmg: 160, every: 1.6, range: 0.5, speed: 2.0, r: 0.5, scale: 0.85, bldOnly: true, tint: ['#3D7BFF', '#FF4B4B'] },
  cannon: { name: 'Bolt Cannon', icon: '🎯', cost: 3, kind: 'cannon', color: '#E08A2E', model: 'Cannon', building: true, hp: 700, dmg: 85, every: 0.9, range: 5.5, life: 30, r: 0.6, scale: 1, proj: 'Cannonball' },
};
export const DECK = ['knight', 'archers', 'giant', 'imps', 'fireball', 'bomber', 'ram', 'cannon'];

/** Tower layout for blue (z > 0, near the camera); red mirrors z. */
export const TOWERS = [
  { name: 'watchtower L', x: -2.8, z: 5.2, r: 0.85, hp: 1500, dmg: 55, every: 0.8, range: 6.5, king: false, height: 2.9 },
  { name: 'watchtower R', x: 2.8, z: 5.2, r: 0.85, hp: 1500, dmg: 55, every: 0.8, range: 6.5, king: false, height: 2.9 },
  { name: 'keep', x: 0, z: 7.4, r: 1.1, hp: 2500, dmg: 70, every: 1.0, range: 6.5, king: true, height: 3.6 },
];

export interface ArenaDef {
  name: string;
  /** The red bot: elixir rate multiplier, troop/tower level multiplier, seconds between thoughts, smartness 0..2, elixir it saves up before a push. */
  bot: { rate: number; lvl: number; think: number; smart: number; push: number };
  grass: string; grass2: string; path: string; outer: string; river: string; wall: string;
  decor: string[];
}

export const ARENAS: ArenaDef[] = [
  { name: 'Meadow Fort', bot: { rate: 0.7, lvl: 0.8, think: 2.2, smart: 0, push: 0 }, grass: '#6CC24A', grass2: '#61B442', path: '#D9BC7E', outer: '#4E9A3A', river: '#3FA9E8', wall: '#B9B2A4', decor: ['Tree', 'Tree', 'Boulder'] },
  { name: 'Mill Ford', bot: { rate: 0.85, lvl: 0.9, think: 1.7, smart: 1, push: 7 }, grass: '#7CC85A', grass2: '#70BB50', path: '#CFAE7A', outer: '#5A9E45', river: '#38A0DE', wall: '#A9A193', decor: ['Tree', 'Boulder', 'Tree'] },
  { name: 'Dune Gate', bot: { rate: 0.9, lvl: 0.95, think: 1.4, smart: 1, push: 8 }, grass: '#E3C27A', grass2: '#D9B66C', path: '#C79A5B', outer: '#D1A866', river: '#3BB4D8', wall: '#C9A777', decor: ['Cactus', 'Boulder', 'Cactus'] },
  { name: 'Frost Peak', bot: { rate: 0.95, lvl: 1.0, think: 1.1, smart: 2, push: 8 }, grass: '#DDEBF5', grass2: '#CFE0EE', path: '#AFC3D6', outer: '#BFD4E6', river: '#8FD0F0', wall: '#9FB2C4', decor: ['Crystals', 'Boulder', 'Crystals'] },
  { name: 'Ember Keep', bot: { rate: 1.0, lvl: 1.05, think: 0.9, smart: 2, push: 9 }, grass: '#8A6450', grass2: '#7E5A47', path: '#B9763F', outer: '#4A3530', river: '#FF6A2A', wall: '#6B5A52', decor: ['Boulder', 'Crystals', 'Boulder'] },
  { name: 'Sky Citadel', bot: { rate: 1.05, lvl: 1.1, think: 0.7, smart: 2, push: 9 }, grass: '#9BD7C9', grass2: '#8ECCBD', path: '#E9E2C8', outer: '#7FBFB0', river: '#6FC3FF', wall: '#E6EEF2', decor: ['Crystals', 'Tree', 'Crystals'] },
];

export const HALF_W = 5.0, HALF_L = 8.5, BX = 2.8, RIVER = 0.7;
export const MATCH = 180, OVERTIME = 60, ELIXIR_EVERY = 2.8, MAX_UNITS = 14, TILT = 66;
/** The hand on screen: centres of the four cards across (0..1), the next card, the card row's height (0..1). */
export const HAND_U = [0.31, 0.505, 0.7, 0.895], NEXT_U = 0.1, HAND_TOP = 0.79;

// ---------- the play script ----------

export const CARD_CLASH_SOURCE = `// Card Clash: the whole match in one behaviour on the Arena object.
// Blue (you) holds the near half (z > 0), red (the bot) the far half (z < 0); x runs across.
// Lanes at x = -BX and +BX cross the river (|z| < RIVER) on two bridges.
const ARENAS = ${JSON.stringify(ARENAS)};
const CARDS = ${JSON.stringify(CARDS)};
const DECK = ${JSON.stringify(DECK)};
const TOWERS = ${JSON.stringify(TOWERS)};
const HALF_W = ${HALF_W}, HALF_L = ${HALF_L}, BX = ${BX}, RIVER = ${RIVER};
const MATCH = ${MATCH}, OVERTIME = ${OVERTIME}, ELIXIR_EVERY = ${ELIXIR_EVERY}, MAX_UNITS = ${MAX_UNITS}, TILT = ${TILT};
const HAND_U = ${JSON.stringify(HAND_U)}, NEXT_U = ${NEXT_U}, HAND_TOP = ${HAND_TOP};
const CARD_V = 0.872, CARD_H = 0.108, HAND_D = 3, COST_DU = 0.07;
${PROGRESS_JS}
${RNG_JS}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const gap = (a, b) => dist(a, b) - a.r - b.r;
const teamName = (t) => (t > 0 ? "Blue" : "Red");
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function sideOf(z) { return z > RIVER ? 1 : z < -RIVER ? -1 : 0; }

// ---------- decks and elixir ----------
function newSide(st, team) {
  const deck = DECK.slice();
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(st.rnd() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
  return { team, elixir: 5, hand: deck.slice(0, 4), queue: deck.slice(4), crowns: 0, kingAwake: false, tank: null, tankAt: -99, wait: 1.5 + st.rnd() };
}
function cycle(side, i) { const c = side.hand[i]; side.hand[i] = side.queue.shift(); side.queue.push(c); return c; }
function doubleElixir(st) { return st.overtime || MATCH - st.clock <= 60; }
function elixirRate(st, team) { return (doubleElixir(st) ? 2 : 1) / ELIXIR_EVERY * (team < 0 && !st.view ? st.A.bot.rate : 1); }
function lvlOf(st, team) { return team < 0 && !st.view ? st.A.bot.lvl : 1; }
function unitCount(st, team) { let n = 0; for (const e of st.ents) if (!e.dead && e.team === team && !e.tower) n++; return n; }

// ---------- where a card may go ----------
function canPlace(st, team, card, x, z) {
  const C = CARDS[card];
  if (Math.abs(x) > HALF_W - 0.2 || Math.abs(z) > HALF_L - 0.2) return false;
  if (C.spell) return true;
  const f = z * team;                       // > 0 on your own half
  if (f >= RIVER + 0.3) return true;
  // A fallen enemy watchtower opens the ground in front of it.
  if (f <= -(RIVER + 0.3) && f >= -4.2) for (const t of st.towers) if (t.team === -team && !t.king && t.dead && Math.sign(x) === Math.sign(t.x)) return true;
  return false;
}
function snapPlace(st, team, card, x, z) {
  if (canPlace(st, team, card, x, z)) return [x, z];
  // A drop just over the line slides back onto your ground (fat fingers).
  const cx = clamp(x, -HALF_W + 0.3, HALF_W - 0.3);
  for (let k = 0; k <= 6; k++) { const zz = z + team * k * 0.2; if (canPlace(st, team, card, cx, zz)) return [cx, zz]; }
  return null;
}

// ---------- towers ----------
function makeTowers(st, game) {
  st.towers = [];
  for (const team of [1, -1]) for (const T of TOWERS) {
    const lvl = lvlOf(st, team);
    const a = game.find(teamName(team) + " " + T.name);
    const e = { team, card: T.king ? "keep" : "tower", tower: true, building: true, king: T.king, x: T.x, z: T.z * team, r: T.r,
      hp: T.hp * lvl, max: T.hp * lvl, dmg: T.dmg * lvl, every: T.every, range: T.range, proj: "Bolt", splash: 0, cd: 0.5, retarget: 0,
      target: null, a, dead: false, deploy: 0, speed: 0, height: T.height, scale: 1, shownHp: -1 };
    if (a) { a.show(); a.setScale(1, 1, 1); }
    const w = T.king ? 1.9 : 1.5;
    e.barW = w;
    e.bar = game.spawn("Bar back", [e.x, T.height + 0.55, e.z]);
    e.fill = game.spawn(team > 0 ? "Bar fill blue" : "Bar fill red", [e.x, T.height + 0.55, e.z]);
    // Right under the bar on the screen, and nearer to the camera than the roof and the flag.
    e.label = game.spawn("Tower hp", [e.x * 0.95, T.height + 1.83, e.z + 1.06]);
    if (e.bar) e.bar.setScale(w + 0.08, 0.2, 0.03);
    st.towers.push(e); st.ents.push(e);
  }
}
function wakeKing(st, game, team) {
  const s = st.side[team];
  if (s.kingAwake) return;
  s.kingAwake = true;
  const k = st.towers.find((t) => t.team === team && t.king);
  if (k && !k.dead && !st.view) game.popText("Keep awake!", [k.x, k.height + 1.6, k.z], { color: team > 0 ? "#9CC4FF" : "#FFB0A8", size: 0.5 });
}
function towerDown(st, game, e) {
  const foe = st.side[-e.team];
  foe.crowns = e.king ? 3 : Math.min(3, foe.crowns + 1);
  if (!e.king) wakeKing(st, game, e.team);
  if (e.a) { const a = e.a; game.tween(a, { scale: [1, 0.05, 1] }, 0.35, { ease: "in", then: () => a.hide() }); }
  for (const k of ["bar", "fill", "label"]) if (e[k]) e[k].hide();
  const rub = game.spawn("Rubble", [e.x, 0, e.z]);
  if (rub) { st.rubble.push(rub); rub.setScale(e.king ? 1.5 : 1.15); }
  game.shake(0.35, 0.5); game.flash("#FFFFFF", 0.25); game.sound("smash", 0.9); game.vibrate(60);
  game.burst([e.x, 1.5, e.z], { color: "#C9C2B5", color2: "#FFD23C", count: 60, speed: 6, shape: "square", gravity: 8 });
  game.popText("👑", [e.x, e.height + 1.2, e.z], { color: "#FFD23C", size: 1.1, life: 1.4 });
  if (!st.view) {
    game.set("myCrowns", st.side[1].crowns); game.set("foeCrowns", st.side[-1].crowns);
    game.sound(e.team < 0 ? "cheer" : "fail", 0.7);
  }
  if (e.king || st.overtime) finish(st, game, -e.team);
}

// ---------- troops ----------
const FORM = { 2: [[-0.45, 0], [0.45, 0]], 4: [[-0.4, -0.35], [0.4, -0.35], [-0.4, 0.35], [0.4, 0.35]] };
function makeUnit(st, game, team, card, x, z) {
  const C = CARDS[card], lvl = lvlOf(st, team);
  const u = { team, card, tower: false, building: !!C.building, king: false, x, z, r: C.r, hp: C.hp * lvl, max: C.hp * lvl, dmg: C.dmg * lvl,
    every: C.every, range: C.range, sight: 5.5, speed: C.speed || 0, bldOnly: !!C.bldOnly, proj: C.proj || "", splash: C.splash || 0,
    life: C.life || 0, cd: 0.3, retarget: 0, target: null, deploy: 1.0, dead: false, yaw: team > 0 ? 180 : 0, anim: "", scale: C.scale || 1,
    height: 1.3 * (C.scale || 1), hero: !C.building, a: null, ring: null, bar: null, fill: null, barW: C.r > 0.5 ? 1.0 : 0.7 };
  u.a = game.spawn(C.model, [x, 0, z]);
  if (u.a) {
    u.a.setScale(u.scale);
    u.a.yaw = u.yaw;
    if (C.tint) { const t = C.tint[team > 0 ? 0 : 1]; u.a.setColor(t); u.a.setMaterial({ glow: t, glowStrength: 0.35, gloss: 0.5 }); }
    u.a.setPosition(x, 2.4, z);
    game.tween(u.a, { position: [x, 0, z] }, 0.3, { ease: "in" });
  }
  u.ring = game.spawn(team > 0 ? "Ring blue" : "Ring red", [x, 0.03, z]);
  if (u.ring) u.ring.setScale(u.r * 2.4, 0.02, u.r * 2.4);
  st.ents.push(u);
  return u;
}
function deployCard(st, game, team, card, x, z) {
  const C = CARDS[card];
  if (C.spell) return castFireball(st, game, team, card, x, z);
  const n = C.count || 1, out = [];
  for (let k = 0; k < n; k++) {
    if (unitCount(st, team) >= MAX_UNITS) break;
    const off = n === 1 ? [0, 0] : FORM[n][k];
    out.push(makeUnit(st, game, team, card, clamp(x + off[0], -HALF_W + 0.3, HALF_W - 0.3), z + off[1] * team));
  }
  game.burst([x, 0.3, z], { color: team > 0 ? "#7FB2FF" : "#FF9A8F", color2: "#FFFFFF", count: 16, speed: 2.5, life: 0.5 });
  game.sound("place", 0.5);
  return out;
}

/** Plays card i of a side's hand at (x, z): needs the elixir and the right ground. */
function playCard(st, game, team, i, x, z) {
  if (st.over) return false;
  const s = st.side[team], card = s.hand[i];
  if (!card) return false;
  const C = CARDS[card];
  if (s.elixir < C.cost) return false;
  const at = snapPlace(st, team, card, x, z);
  if (!at) return false;
  if (!C.spell && unitCount(st, team) >= MAX_UNITS) return false;
  s.elixir -= C.cost;
  cycle(s, i);
  const made = deployCard(st, game, team, card, at[0], at[1]);
  if (C.bldOnly && made && made.length) { s.tank = made[0]; s.tankAt = st.clock; }
  if (team > 0 && !st.view) { st.sel = -1; refreshHand(st, game, true); }
  return true;
}

// ---------- fighting ----------
function pickTarget(st, u) {
  let best = null, bd = 1e9;
  const fixed = u.tower || u.building;
  for (const e of st.ents) {
    if (e.dead || e.team === u.team) continue;
    if (u.bldOnly && !e.building) continue;
    if (fixed && e.building) continue;               // towers and cannons shoot troops
    const d = gap(u, e);
    if (fixed && d > u.range) continue;
    if (!fixed && !u.bldOnly && !e.building && d > u.sight) continue;   // troops only notice troops in sight
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
function dealDamage(st, game, e, dmg) {
  if (e.dead) return;
  // A game feed's score: the damage done to the red towers (a fallen tower counts all of its health).
  if (st.feedRun && e.tower && e.team < 0) { st.dealt += Math.min(dmg, Math.max(0, e.hp)); game.set("score", Math.round(st.dealt)); }
  e.hp -= dmg;
  if (e.a && (!e.flashT || st.clock - e.flashT > 0.2)) { e.a.flash("#FFFFFF", 0.08); e.flashT = st.clock; }
  if (e.king) wakeKing(st, game, e.team);
  if (e.hp <= 0) kill(st, game, e);
}
function kill(st, game, e) {
  if (e.dead) return;
  e.dead = true; e.hp = 0;
  if (e.tower) return towerDown(st, game, e);
  game.burst([e.x, 0.6 * e.scale, e.z], { color: e.team > 0 ? "#7FB2FF" : "#FF8A80", color2: "#FFFFFF", count: e.r > 0.5 ? 30 : 12, speed: 3, shape: "star", life: 0.6 });
  game.sound(e.r > 0.5 ? "smash" : "pop", e.r > 0.5 ? 0.6 : 0.35);
  if (e.r > 0.5) game.shake(0.12, 0.2);
  if (e.a) { const a = e.a; game.tween(a, { scale: 0.01 }, 0.18, { ease: "in", then: () => a.destroy() }); }
  for (const k of ["ring", "bar", "fill"]) if (e[k]) { e[k].destroy(); e[k] = null; }
}
function attack(st, game, u, t) {
  if (u.proj) {
    const y = u.tower ? u.height : u.building ? 0.7 : 0.9 * u.scale;
    const a = game.spawn(u.proj, [u.x, y, u.z]);
    const d0 = Math.max(0.1, dist(u, t));
    st.shots.push({ a, x: u.x, y0: y, z: u.z, t, lx: t.x, lz: t.z, team: u.team, dmg: u.dmg, splash: u.splash, speed: u.proj === "Bomb" ? 8 : 14, arc: u.proj === "Bomb" ? 1.4 : 0.25, d0, spell: false });
    if (u.tower && st.clock - (st.lastTowerSound || 0) > 0.5) { st.lastTowerSound = st.clock; game.sound("whoosh", 0.15); }
  } else {
    dealDamage(st, game, t, u.dmg);
    if (u.hero && u.a && u.a.ready !== false && u.a.play) { u.a.play("swing", { speed: 1.4 }); u.anim = "swing"; }
    if (st.clock - (st.lastHitSound || 0) > 0.25) { st.lastHitSound = st.clock; game.sound("hit", u.r > 0.5 ? 0.45 : 0.2); }
    if (u.r > 0.45) game.burst([t.x, 0.6, t.z], { color: "#FFE08A", color2: "#FFFFFF", count: 6, speed: 2, life: 0.3 });
  }
}
function castFireball(st, game, team, card, x, z) {
  const C = CARDS[card], lvl = lvlOf(st, team);
  const from = [0, 4, 7.4 * team];
  const a = game.spawn("Fireball", from);
  const d0 = Math.hypot(x - from[0], z - from[2]);
  st.shots.push({ a, x: from[0], y0: from[1], z: from[2], t: null, lx: x, lz: z, team, dmg: C.dmg * lvl, bdmg: C.bdmg * lvl, radius: C.radius, speed: 15, arc: 2.5, d0, spell: true });
  game.sound("whoosh", 0.6);
  return [];
}
function explode(st, game, s) {
  game.burst([s.lx, 0.5, s.lz], { color: "#FF7A1A", color2: "#FFE066", count: 50, speed: 6, shape: "star", life: 0.7 });
  game.shake(0.25, 0.3); game.sound("smash", 0.7); game.vibrate(30);
  let hits = 0;
  for (const e of st.ents) {
    if (e.dead || e.team === s.team) continue;
    if (Math.hypot(e.x - s.lx, e.z - s.lz) > s.radius + e.r) continue;
    const d = e.building ? s.bdmg : s.dmg;
    hits++;
    if (!e.building) { const dx = e.x - s.lx, dz = e.z - s.lz, l = Math.hypot(dx, dz) || 1; e.x = clamp(e.x + dx / l * 0.5, -HALF_W + 0.3, HALF_W - 0.3); e.z = clamp(e.z + dz / l * 0.5, -HALF_L + 0.3, HALF_L - 0.3); }
    dealDamage(st, game, e, d);
    if (!st.view) game.popText("-" + Math.round(d), [e.x, (e.tower ? e.height : 1.4) + 0.4, e.z], { color: "#FFB347", size: 0.45 });
  }
  return hits;
}
function moveShots(st, game, dt) {
  for (const s of st.shots) {
    if (s.done) continue;
    if (s.t && !s.t.dead) { s.lx = s.t.x; s.lz = s.t.z; }
    const ty = s.spell ? 0.2 : (s.t && s.t.tower ? s.t.height * 0.6 : 0.7);
    const dx = s.lx - s.x, dz = s.lz - s.z, d = Math.hypot(dx, dz), step = s.speed * dt;
    if (d <= step + 0.05) {
      s.done = true;
      if (s.a) s.a.destroy();
      if (s.spell) { explode(st, game, s); continue; }
      if (s.t && !s.t.dead) dealDamage(st, game, s.t, s.dmg);
      if (s.splash) {
        game.burst([s.lx, 0.4, s.lz], { color: "#FFB347", color2: "#5A4A3A", count: 14, speed: 3, life: 0.4 });
        for (const e of st.ents) if (!e.dead && e !== s.t && e.team !== s.team && !e.tower && Math.hypot(e.x - s.lx, e.z - s.lz) <= s.splash + e.r) dealDamage(st, game, e, s.dmg);
      }
      continue;
    }
    s.x += dx / d * step; s.z += dz / d * step;
    const p = clamp(1 - (d - step) / s.d0, 0, 1);
    if (s.a) s.a.setPosition(s.x, s.y0 + (ty - s.y0) * p + Math.sin(p * Math.PI) * s.arc, s.z);
  }
  st.shots = st.shots.filter((s) => !s.done);
}

/** Where a unit heads next on the way to (tx, tz): across the river only over a bridge. */
function waypoint(u, tx, tz) {
  const su = sideOf(u.z), sg = sideOf(tz);
  if (su === sg) return [tx, tz];
  const bx = Math.abs(u.x + BX) < Math.abs(u.x - BX) ? -BX : BX;
  if (su !== 0) {
    if (Math.abs(u.x - bx) > 0.4 || Math.abs(u.z) > RIVER + 0.5) return [bx, su * (RIVER + 0.1)];
    return [bx, -su * (RIVER + 0.8)];
  }
  return [bx, (sg !== 0 ? sg : (tz > u.z ? 1 : -1)) * (RIVER + 0.8)];
}
function setAnim(u, clip) {
  if (!u.hero || u.anim === clip || !u.a || u.a.ready === false || !u.a.play) return;
  if (u.a.isPlaying && u.a.isPlaying("swing") && clip === "idle") return;
  u.anim = clip; u.a.play(clip, { loop: true });
}
function stepUnits(st, game, dt) {
  for (const u of st.ents) {
    if (u.dead) continue;
    if (u.deploy > 0) { u.deploy -= dt; continue; }
    if (u.life) { u.hp -= u.max / u.life * dt; if (u.hp <= 0) { kill(st, game, u); continue; } }
    if (u.king && !st.side[u.team].kingAwake) continue;
    u.cd -= dt; u.retarget -= dt;
    let t = u.target;
    if (t && t.dead) t = u.target = null;
    const inRange = t && gap(u, t) <= u.range;
    if (!inRange && u.retarget <= 0) { t = u.target = pickTarget(st, u); u.retarget = 0.25; }
    if (!t) { setAnim(u, "idle"); continue; }
    if (gap(u, t) <= u.range) {
      if (!u.tower) u.yaw = Math.atan2(t.x - u.x, t.z - u.z) * 180 / Math.PI;
      if (u.cd <= 0) { u.cd = u.every; attack(st, game, u, t); }
      setAnim(u, "idle");
    } else if (u.speed > 0) {
      const w = waypoint(u, t.x, t.z), dx = w[0] - u.x, dz = w[1] - u.z, d = Math.hypot(dx, dz) || 1;
      const step = Math.min(d, u.speed * dt);
      u.x += dx / d * step; u.z += dz / d * step;
      u.yaw = Math.atan2(dx, dz) * 180 / Math.PI;
      setAnim(u, "run");
    }
  }
}
/** Troops push each other apart and keep out of towers and the river. */
function separate(st) {
  const live = st.ents.filter((e) => !e.dead && e.deploy <= 0);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j];
    if (a.building && b.building) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = a.r + b.r - d;
    if (m <= 0 || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d;
    if (a.building) { b.x += nx * m; b.z += nz * m; }
    else if (b.building) { a.x -= nx * m; a.z -= nz * m; }
    else { a.x -= nx * m / 2; a.z -= nz * m / 2; b.x += nx * m / 2; b.z += nz * m / 2; }
  }
  for (const u of live) {
    if (u.building) continue;
    u.x = clamp(u.x, -HALF_W + 0.25, HALF_W - 0.25); u.z = clamp(u.z, -HALF_L + 0.25, HALF_L - 0.25);
    if (Math.abs(u.z) < RIVER) { const bx = u.x < 0 ? -BX : BX; u.x = clamp(u.x, bx - 0.65, bx + 0.65); }
  }
}
function setBar(u, frac, y) {
  if (!u.bar || !u.fill) return;
  u.bar.setPosition(u.x, y, u.z);
  const w = u.barW * Math.max(0.001, frac);
  u.fill.setScale(w, 0.14, 0.04);
  u.fill.setPosition(u.x - (u.barW - w) / 2, y, u.z + 0.01);
}
function sync(st, game) {
  for (const u of st.ents) {
    if (u.dead) continue;
    if (u.tower) {
      setBar(u, u.hp / u.max, u.height + 0.55);
      const shown = Math.ceil(u.hp);
      if (u.label && shown !== u.shownHp) { u.shownHp = shown; u.label.setText(String(shown)); }
      continue;
    }
    if (u.deploy <= 0 && u.a) { u.a.setPosition(u.x, 0, u.z); u.a.yaw = u.yaw; }
    if (u.ring) u.ring.setPosition(u.x, 0.03, u.z);
    if (u.hp < u.max && !u.bar) {
      u.bar = game.spawn("Bar back", [u.x, 0, u.z]); u.fill = game.spawn(u.team > 0 ? "Bar fill blue" : "Bar fill red", [u.x, 0, u.z]);
      if (u.bar) u.bar.setScale(u.barW + 0.06, 0.18, 0.03);
    }
    if (u.bar) setBar(u, u.hp / u.max, u.height + 0.35);
  }
  st.ents = st.ents.filter((e) => !e.dead || e.tower);
}

// ---------- the bot ----------
function botThink(st, game, team, cfg) {
  const s = st.side[team];
  if (unitCount(st, team) >= MAX_UNITS) return;
  const T = (i, x, z) => playCard(st, game, team, i, x, z);
  const find = (pred) => { for (let i = 0; i < 4; i++) { const C = CARDS[s.hand[i]]; if (C.cost <= s.elixir && pred(C)) return i; } return -1; };
  const own = (f) => team * f;              // own-half z from a forward distance
  const foes = st.ents.filter((e) => !e.dead && e.team === -team && !e.building);
  if (cfg.smart === 0) {
    // A beginner: plays a random card once it has a little spare elixir, at the bridge or at the back.
    if (s.elixir < 4 + st.rnd() * 4) return;
    const opts = [0, 1, 2, 3].filter((i) => CARDS[s.hand[i]].cost <= s.elixir);
    if (!opts.length) return;
    const i = opts[Math.floor(st.rnd() * opts.length)], C = CARDS[s.hand[i]];
    if (C.spell) {
      const tg = foes.length ? foes[Math.floor(st.rnd() * foes.length)] : st.towers.find((t) => t.team === -team && !t.dead && !t.king);
      if (tg) T(i, tg.x, tg.z);
      return;
    }
    const lane = st.rnd() < 0.5 ? -1 : 1;
    T(i, lane * BX * (0.8 + st.rnd() * 0.3), own(C.building ? 3 : st.rnd() < 0.5 ? RIVER + 1.2 : 6.6));
    return;
  }
  // Danger: enemy troops over the river or about to cross.
  const threats = foes.filter((e) => e.z * team > -2.2).sort((a, b) => b.z * team - a.z * team);
  if (threats.length) {
    const th = threats[0];
    const near = threats.filter((e) => Math.hypot(e.x - th.x, e.z - th.z) < 2.4);
    const hp = near.reduce((a, e) => a + e.hp, 0);
    let i = -1;
    if (cfg.smart >= 2 && near.length >= 3 && hp >= 250) i = find((C) => C.spell);
    if (i >= 0) return T(i, th.x, th.z + team * th.speed * 0.8);
    if (th.bldOnly) { i = find((C) => C.kind === "imps"); if (i < 0) i = find((C) => C.kind === "knight" || C.kind === "cannon"); }
    else if (near.length >= 3) i = find((C) => C.kind === "bomber" || C.kind === "knight" || C.kind === "archers");
    if (i < 0 && hp > 120) i = find((C) => !C.spell && !C.bldOnly && C.cost <= 4);
    if (i >= 0) {
      const C = CARDS[s.hand[i]];
      if (C.building) return T(i, th.x * 0.35, own(2.8));
      if (C.proj) return T(i, clamp(th.x, -BX, BX), own(5.9));
      return T(i, th.x, clamp(th.z + team * 1.6, team > 0 ? RIVER + 0.4 : -HALF_L + 0.5, team > 0 ? HALF_L - 0.5 : -(RIVER + 0.4)));
    }
    if (cfg.smart >= 2) return;                // save the elixir for the defence
  }
  // Finish a weak tower with a fireball.
  const weak = st.towers.find((t) => !t.dead && t.team === -team && t.hp <= CARDS.fireball.bdmg * lvlOf(st, team) && (!t.king || st.side[-team].crowns > 0));
  if (weak) { const i = find((C) => C.spell); if (i >= 0) return T(i, weak.x, weak.z); }
  // Support a tank that is on its way.
  if (s.tank && !s.tank.dead && st.clock - s.tankAt < 8) {
    const i = find((C) => !C.spell && !C.bldOnly && !C.building);
    if (i >= 0) return T(i, s.tank.x, clamp(s.tank.z + team * 1.4, team > 0 ? RIVER + 0.4 : -HALF_L + 0.4, team > 0 ? HALF_L - 0.4 : -(RIVER + 0.4)));
  }
  if (s.elixir < cfg.push && s.elixir < 9.6) return;
  // Push the lane whose tower is weaker (or a random one).
  const enemyTowers = st.towers.filter((t) => t.team === -team && !t.king);
  const lw = enemyTowers.find((t) => t.x < 0), rw = enemyTowers.find((t) => t.x > 0);
  const lane = lw.dead && !rw.dead ? -1 : rw.dead && !lw.dead ? 1 : (lw.hp < rw.hp ? -1 : lw.hp > rw.hp ? 1 : (st.rnd() < 0.5 ? -1 : 1));
  let i = find((C) => C.bldOnly);
  if (i < 0) i = find((C) => !C.spell && !C.building);
  if (i < 0) return;
  const C = CARDS[s.hand[i]];
  T(i, lane * BX, own(C.bldOnly && cfg.smart >= 2 && C.speed < 1.5 ? 7.6 : RIVER + 1.0 + st.rnd() * 1.2));
}
function brains(st, game, dt) {
  // The menu's showcase and a game feed's preview card: bots play both sides.
  const players = st.view || st.demo ? [1, -1] : [-1];
  for (const team of players) {
    const s = st.side[team];
    s.wait -= dt;
    if (s.wait > 0) continue;
    const cfg = st.view || (st.demo && team > 0) ? { smart: 2, push: 8, think: 1.0 } : st.A.bot;
    s.wait = cfg.think * (0.7 + st.rnd() * 0.6);
    botThink(st, game, team, cfg);
  }
}

// ---------- the hand of cards (objects riding on the camera) ----------
function handAt(st, u, v, d) {
  return [(u - 0.5) * 2 * d * st.tanH, (0.5 - v) * 2 * d * st.tanV, -d];
}
function onCam(st, game, name, u, v, d) {
  const a = game.spawn(name, [0, -50, 0]);
  if (!a) return null;
  if (game.camera) a.attachTo(game.camera, false);
  const p = handAt(st, u, v, d);
  a.setLocalPosition(p[0], p[1], p[2]);
  st.handParts.push(a);
  return a;
}
function buildHand(st, game) {
  st.handParts = [];
  const H = 2 * HAND_D * st.tanV, Wd = 2 * HAND_D * st.tanH;   // screen height / width in metres at the hand's distance
  const tray = onCam(st, game, "Tray", 0.5, 0.9, HAND_D + 0.06);
  if (tray) tray.setScale(Wd * 1.2, H * 0.24, 0.01);
  st.slots = [];
  const make = (u, small) => {
    const k = small ? 0.85 : 1, ch = CARD_H * H * k, cw = ch * 0.78, v = small ? CARD_V + 0.012 : CARD_V;
    const slot = { u, v, small, ch, cw, frame: onCam(st, game, "Card", u, v, HAND_D), icon: onCam(st, game, "Card icon", u, v - CARD_H * 0.17 * k, HAND_D - 0.02),
      foot: onCam(st, game, "Card foot", u, v + CARD_H * 0.32 * k, HAND_D - 0.01), name: onCam(st, game, "Card name", u, v + CARD_H * 0.24 * k, HAND_D - 0.02),
      name2: onCam(st, game, "Card name", u, v + CARD_H * 0.41 * k, HAND_D - 0.02), drop: onCam(st, game, "Card cost", u - COST_DU * k, v - CARD_H * 0.42 * k, HAND_D - 0.03),
      cost: onCam(st, game, "Card cost label", u - COST_DU * k, v - CARD_H * 0.42 * k, HAND_D - 0.04), card: "" };
    if (slot.frame) slot.frame.setScale(cw, ch, 0.01);
    if (slot.icon) slot.icon.setScale(k, k, k);
    if (slot.foot) slot.foot.setScale(cw, ch * 0.36, 0.01);
    if (slot.name) slot.name.setScale(k, k, k);
    if (slot.name2) slot.name2.setScale(k, k, k);
    if (slot.drop) slot.drop.setScale(0.034 * H * k, 0.01, 0.034 * H * k);
    if (slot.cost) slot.cost.setScale(k, k, k);
    return slot;
  };
  for (const u of HAND_U) st.slots.push(make(u, false));
  st.nextSlot = make(NEXT_U, true);
  const nl = onCam(st, game, "Card name", NEXT_U, CARD_V - CARD_H * 0.52, HAND_D - 0.02);
  if (nl) { nl.setText("Next"); nl.setColor("#C9D3E6"); }
  // The elixir bar: a dark track, the pink fill (scaled by the script) and ten ticks.
  st.barL = 0.2; st.barR = 0.965; st.barV = 0.962;
  const track = onCam(st, game, "Elixir back", (st.barL + st.barR) / 2, st.barV, HAND_D + 0.01);
  if (track) track.setScale((st.barR - st.barL) * Wd + 0.02, 0.026 * H, 0.01);
  st.elixFill = onCam(st, game, "Elixir fill", st.barL, st.barV, HAND_D);
  for (let k = 1; k < 10; k++) { const t = onCam(st, game, "Elixir tick", st.barL + (st.barR - st.barL) * k / 10, st.barV, HAND_D - 0.01); if (t) t.setScale(0.004 * Wd, 0.026 * H, 0.01); }
  onCam(st, game, "Elixir drop", 0.1, st.barV, HAND_D - 0.01);
  st.elixLabel = onCam(st, game, "Elixir label", 0.1, st.barV, HAND_D - 0.03);
  st.H = H; st.Wd = Wd;
  refreshHand(st, game, true);
}
function paintSlot(st, game, slot, card, selected, pop) {
  const C = CARDS[card], s = st.side[1], ok = C.cost <= s.elixir;
  if (slot.card !== card) {
    slot.card = card;
    if (slot.icon) slot.icon.setText(C.icon);
    // The name on two lines: big enough to read on a small phone.
    const w = C.name.split(" ");
    slot.lines = w.length > 1 ? 2 : 1;
    if (slot.name) slot.name.setText(w[0]);
    if (slot.name2) slot.name2.setText(w.slice(1).join(" "));
    if (slot.cost) slot.cost.setText(String(C.cost));
    if (pop && slot.frame) { for (const a of [slot.frame, slot.icon, slot.foot, slot.name, slot.name2, slot.drop, slot.cost]) if (a) { const sc = a.scale; a.setScale(sc[0] * 0.2, sc[1] * 0.2, sc[2]); game.tween(a, { scale: sc }, 0.25, { ease: "back" }); } }
  }
  if (slot.frame) slot.frame.setColor(slot.small ? "#4A5268" : ok ? C.color : "#5B6172");
  if (slot.icon) slot.icon.setOpacity(ok || slot.small ? 1 : 0.5);
  const lift = selected ? 0.016 : 0;
  const parts = [[slot.frame, 0, HAND_D], [slot.icon, -CARD_H * 0.17, HAND_D - 0.02], [slot.name, CARD_H * (slot.lines > 1 ? 0.24 : 0.32), HAND_D - 0.02], [slot.drop, -CARD_H * 0.42, HAND_D - 0.03], [slot.cost, -CARD_H * 0.42, HAND_D - 0.04],
    [slot.foot, CARD_H * 0.32, HAND_D - 0.01], [slot.name2, CARD_H * 0.41, HAND_D - 0.02]];
  const k = slot.small ? 0.85 : 1;
  parts.forEach(([a, dv, d], n) => { if (!a) return; const p = handAt(st, slot.u - (n === 3 || n === 4 ? COST_DU * k : 0), slot.v + dv * k - lift, d); a.setLocalPosition(p[0], p[1], p[2]); });
}
function refreshHand(st, game, pop) {
  if (!st.slots) return;
  const s = st.side[1];
  st.slots.forEach((slot, i) => paintSlot(st, game, slot, s.hand[i], st.sel === i || (st.drag && st.drag.i === i), pop));
  paintSlot(st, game, st.nextSlot, s.queue[0], false, pop);
  st.shownElixir = Math.floor(s.elixir);
  if (st.elixLabel) st.elixLabel.setText(String(st.shownElixir));
}
function updateHud(st, game) {
  const s = st.side[1], e = Math.floor(s.elixir);
  if (e !== game.get("elixir")) game.set("elixir", e);
  if (st.slots && e !== st.shownElixir) refreshHand(st, game, false);
  if (st.elixFill) {
    const w = Math.max(0.0005, (st.barR - st.barL) * s.elixir / 10) * st.Wd;
    st.elixFill.setScale(w, 0.02 * st.H, 0.01);
    const p = handAt(st, st.barL, st.barV, HAND_D);
    st.elixFill.setLocalPosition(p[0] + w / 2, p[1], p[2]);
  }
  const left = st.overtime ? OVERTIME - (st.clock - st.otStart) : MATCH - st.clock;
  const t = fmtTime(left);
  if (t !== game.get("timeText")) game.set("timeText", t);
  const phase = st.overtime ? "Overtime! Next crown wins" : doubleElixir(st) ? "x2 Elixir" : "";
  if (phase !== game.get("phase")) {
    game.set("phase", phase);
    if (phase) { game.popText(st.overtime ? "OVERTIME!" : "x2 ELIXIR!", [0, 2.5, 0], { color: st.overtime ? "#FF5C5C" : "#E879F9", size: 1.0, life: 1.5 }); game.sound("whistle", 0.7); }
  }
}

// ---------- drag and drop ----------
function handIndex(st, game, p) {
  const sw = (game.screen && game.screen.width) || 390, sh = (game.screen && game.screen.height) || 844;
  if (p.y / sh < HAND_TOP) return -2;          // not on the hand
  const u = p.x / sw;
  for (let i = 0; i < 4; i++) if (Math.abs(u - HAND_U[i]) < 0.098) return i;
  return -1;
}
function showGhost(st, game, i, w) {
  const card = st.side[1].hand[i], C = CARDS[card];
  const at = w ? snapPlace(st, 1, card, w[0], w[2]) : null;
  const x = at ? at[0] : w ? w[0] : 0, z = at ? at[1] : w ? w[2] : 0;
  const ok = !!at && st.side[1].elixir >= C.cost;
  if (st.ghost) {
    st.ghost.show(); st.ghost.setPosition(x, 0.06, z);
    const r = C.spell ? C.radius : 0.7;
    st.ghost.setScale(r * 2, 0.02, r * 2);
    st.ghost.setColor(ok ? "#FFFFFF" : "#FF4B4B");
  }
  if (st.ghostLabel) { st.ghostLabel.show(); st.ghostLabel.setText(C.icon); st.ghostLabel.setPosition(x, 1.0, z); }
  const pockets = st.towers.filter((t) => t.team < 0 && !t.king && t.dead);
  if (!C.spell) {
    if (st.zone) st.zone.show();
    if (st.zoneL) { if (pockets.some((t) => t.x < 0)) st.zoneL.show(); else st.zoneL.hide(); }
    if (st.zoneR) { if (pockets.some((t) => t.x > 0)) st.zoneR.show(); else st.zoneR.hide(); }
  }
}
function hideGhost(st) { for (const a of [st.ghost, st.ghostLabel, st.zone, st.zoneL, st.zoneR]) if (a) a.hide(); }
function tryPlay(st, game, i, w) {
  const s = st.side[1], card = s.hand[i], C = CARDS[card];
  if (!w) return false;
  if (s.elixir < C.cost) { game.popText("Need " + C.cost + " elixir", [w[0], 1.2, w[2]], { color: "#E879F9", size: 0.45 }); game.sound("fail", 0.4); return false; }
  if (!snapPlace(st, 1, card, w[0], w[2])) { game.popText("Your side only", [w[0], 1.2, w[2]], { color: "#FFFFFF", size: 0.45 }); game.sound("fail", 0.4); return false; }
  return playCard(st, game, 1, i, w[0], w[2]);
}

// ---------- the arena ----------
function paintArena(st, game) {
  const A = st.A;
  const paint = (name, c) => { const a = game.find(name); if (a) a.setColor(c); };
  paint("Field", A.grass); paint("Outer ground", A.outer); paint("River", A.river);
  for (let k = 1; k <= 9; k++) paint("Field stripe " + k, A.grass2);
  for (const n of ["Lane L", "Lane R", "Path blue", "Path red"]) paint(n, A.path);
  for (let k = 1; k <= 4; k++) paint("Wall " + k, A.wall);
  const spots = [[-7.6, -12], [-4.2, -13.5], [0.5, -14], [4.6, -13], [7.8, -11.5], [-7, -4], [7.2, -5], [-7.4, 3], [7.3, 2.5], [-2.2, -11.2], [2.6, -11.4]];
  spots.forEach((p, k) => {
    const d = game.spawn(A.decor[k % A.decor.length], [p[0], 0, p[1]]);
    if (d) { d.yaw = (k * 67) % 360; const sc = 0.9 + (k % 3) * 0.2; d.setScale(sc); st.decor.push(d); }
  });
}
function setupCamera(st, game) {
  const cam = game.camera;
  const p = TILT * Math.PI / 180, D = 40, zc = st.view ? 0.6 : 1.75;
  const h = D * Math.sin(p), cz = zc + D * Math.cos(p);
  const ex = HALF_W + 0.55, ez = HALF_L + 0.4;
  const fwd = h * Math.sin(p) - (ez - cz) * Math.cos(p);
  const sw = (game.screen && game.screen.width) || 390, sh = (game.screen && game.screen.height) || 844;
  st.aspect = sw / sh;
  st.tanH = ex / fwd; st.tanV = st.tanH / st.aspect;
  if (cam) { cam.setPosition(0, h, cz); cam.setRotation(-TILT, 0, 0); }
  if (game.fitWidth) game.fitWidth(2 * ex, fwd);
}

function resetMatch(st, game) {
  for (const e of st.ents || []) if (!e.tower) for (const k of ["a", "ring", "bar", "fill"]) if (e[k]) e[k].destroy();
  for (const t of st.towers || []) for (const k of ["bar", "fill", "label"]) if (t[k]) t[k].destroy();
  for (const s of st.shots || []) if (s.a) s.a.destroy();
  for (const d of st.rubble || []) d.destroy();
  st.ents = []; st.shots = []; st.rubble = [];
  st.clock = 0; st.over = false; st.overtime = false; st.otStart = 0; st.winner = null;
  st.side = { 1: newSide(st, 1), "-1": newSide(st, -1) };

  makeTowers(st, game);

}

function finish(st, game, winner) {
  if (st.over) return;
  st.over = true; st.winner = winner;
  for (const u of st.ents) if (!u.dead && !u.tower) setAnim(u, u.team === winner ? "cheer" : "idle");
  if (st.view) { game.wait(4, () => resetMatch(st, game)); return; }
  hideGhost(st); st.drag = null; st.sel = -1;
  const me = st.side[1].crowns, foe = st.side[-1].crowns, n = st.levelNo;
  const won = winner === 1, stars = won ? Math.max(1, Math.min(3, me)) : 0;
  game.set("won", won); game.set("resultStars", starLine(stars));
  game.set("myCrowns", me); game.set("foeCrowns", foe);
  if (won) {
    const better = recordLevel(game, n, stars, me * 10 - foe, "👑 " + me + " – " + foe, false);
    game.set("resultTitle", me >= 3 ? "Three-crown win!" : "Victory!");
    game.set("resultLine1", "👑 " + me + " – " + foe + "  ·  " + st.A.name);
    game.set("resultLine2", (st.tiebreak ? "Won on tower health" : n < ARENAS.length ? "Next arena: " + ARENAS[n].name : "Every arena conquered!") + (better ? "  ·  New best!" : ""));
    game.set("canNext", n < ARENAS.length);
    game.sound("clear", 0.9); game.flash("#FFFFFF", 0.2);
    game.burst([0, 3, -4], { color: "#FFD23C", color2: "#7FB2FF", count: 90, speed: 7, shape: "star" });
  } else {
    game.set("resultTitle", winner === 0 ? "Draw" : "Defeat");
    game.set("resultLine1", "👑 " + me + " – " + foe + "  ·  " + st.A.name);
    game.set("resultLine2", winner === 0 ? "Take a tower to win" : "Tip: defend first, then push with a tank");
    game.set("canNext", false);
    game.sound("over", 0.8);
  }
  game.wait(won ? 1.8 : 1.4, () => game.showScreen("Results"));
}
function checkClock(st, game) {
  const me = st.side[1].crowns, foe = st.side[-1].crowns;
  if (!st.overtime) {
    if (st.clock < MATCH) return;
    if (me !== foe) return finish(st, game, me > foe ? 1 : -1);
    st.overtime = true; st.otStart = st.clock;
    return;
  }
  if (st.clock - st.otStart < OVERTIME) return;
  // Tiebreak: the side whose weakest standing tower has more health left.
  const weakest = (team) => Math.min(...st.towers.filter((t) => t.team === team && !t.dead).map((t) => t.hp / t.max));
  const a = weakest(1), b = weakest(-1);
  st.tiebreak = true;
  finish(st, game, Math.abs(a - b) < 0.001 ? 0 : a > b ? 1 : -1);
}

behaviour("Arena", {
  settings: { level: 0, view: 0, seed: 0 },
  start(me, game) {
    const st = this;
    st.view = Math.round(Number(st.view) || 0);
    let n = Math.round(Number(st.level) || 0) || Math.round(Number(game.get("level") || 1));
    if (!(n >= 1 && n <= ARENAS.length)) n = 1;
    st.levelNo = n; st.A = ARENAS[n - 1];
    st.rnd = makeRng(Number(st.seed) || 0);
    st.decor = []; st.sel = -1; st.drag = null;
    // In a game feed: a real run (one match, scored by the damage done to the red towers) or the preview (bots on both sides).
    st.feedRun = !st.view && game.feed.mode === "play"; st.demo = !st.view && game.feed.mode === "preview"; st.dealt = 0;
    if (st.feedRun) game.set("score", 0);
    setupCamera(st, game);
    paintArena(st, game);
    resetMatch(st, game);
    st.ghost = game.spawn("Ghost", [0, -20, 0]); st.ghostLabel = game.spawn("Ghost label", [0, -20, 0]);
    st.zone = game.spawn("Zone", [0, 0.04, (RIVER + 0.3 + HALF_L) / 2]);
    st.zoneL = game.spawn("Zone", [-HALF_W / 2, 0.04, -(RIVER + 0.3 + 4.2) / 2]); st.zoneR = game.spawn("Zone", [HALF_W / 2, 0.04, -(RIVER + 0.3 + 4.2) / 2]);
    if (st.zone) st.zone.setScale(2 * HALF_W - 0.4, 0.02, HALF_L - RIVER - 0.5);
    for (const zn of [st.zoneL, st.zoneR]) if (zn) zn.setScale(HALF_W - 0.2, 0.02, 4.2 - RIVER - 0.3);
    hideGhost(st);
    if (!st.view) {
      game.set("level", n); game.set("arenaName", st.A.name); game.set("myCrowns", 0); game.set("foeCrowns", 0);
      game.set("won", false); game.set("canNext", false); game.set("phase", ""); game.set("timeText", fmtTime(MATCH)); game.set("elixir", 5);
      buildHand(st, game);
      game.wait(0.3, () => game.popText(st.A.name, [0, 3, -1], { color: "#FFFFFF", size: 1.0, life: 1.6 }));
      game.wait(1.1, () => game.popText("Fight!", [0, 2.4, 1], { color: "#FFD23C", size: 1.2, life: 1.0 }));
      // In a feed an upward drag is the feed's swipe: tapping a card, then the field, deploys it.
      if (st.feedRun) game.wait(2.3, () => game.popText("Tap a card, then your half", [0, 1.6, 2], { color: "#FFFFFF", size: 0.55, life: 2.2 }));
    }
    st.core = {
      play: (i, x, z) => playCard(st, game, 1, i, x, z),
      playAs: (team, i, x, z) => playCard(st, game, team, i, x, z),
      think: (team, cfg) => botThink(st, game, team, cfg),
      canPlace: (team, card, x, z) => canPlace(st, team, card, x, z),
      pickTarget: (u) => pickTarget(st, u),
      damage: (e, d) => dealDamage(st, game, e, d),
      tower: (team, name) => st.towers.find((t) => t.team === team && (name === "keep" ? t.king : !t.king && Math.sign(t.x) === (name === "L" ? -1 : 1))),
      units: (team) => st.ents.filter((e) => !e.dead && !e.tower && (team === undefined || e.team === team)),
    };
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 1 / 20);
    if (!st.over) {
      st.clock += dt;
      for (const team of [1, -1]) { const s = st.side[team]; s.elixir = Math.min(10, s.elixir + elixirRate(st, team) * dt); }
      brains(st, game, dt);
    }
    stepUnits(st, game, st.over ? 0 : dt);
    moveShots(st, game, dt);
    separate(st);
    sync(st, game);
    if (!st.over) {
      if (!st.view) updateHud(st, game);
      checkClock(st, game);
    }
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.view || st.demo || st.over || !p) return;
      const i = handIndex(st, game, p);
      if (i >= 0) { st.drag = { i, out: false }; game.sound("click", 0.3); refreshHand(st, game, false); return; }
      if (i === -2 && st.sel >= 0 && p.world) { if (tryPlay(st, game, st.sel, p.world)) { st.sel = -1; } refreshHand(st, game, false); }
    },
    pointerMove(me, game, p) {
      const st = this, d = st.drag;
      if (st.demo || !d || !p || st.over) return;
      if (handIndex(st, game, p) === -2 && p.world) { d.out = true; showGhost(st, game, d.i, p.world); }
      else hideGhost(st);
    },
    pointerUp(me, game, p) {
      const st = this, d = st.drag;
      if (st.demo) return;
      st.drag = null;
      hideGhost(st);
      // A cancelled release is a vertical swipe the feed took (to the next game): no card is played.
      if (!d || st.over || !p || p.cancelled) { refreshHand(st, game, false); return; }
      const over = handIndex(st, game, p);
      if (over === -2 && p.world) tryPlay(st, game, d.i, p.world);
      else if (!d.out) st.sel = st.sel === d.i ? -1 : d.i;   // a tap: pick the card, then tap the field
      refreshHand(st, game, false);
    },
  },
});
`;

// ---------- the project ----------

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#DCE4F5', panel: 'rgba(22,28,52,0.9)', gold: '#FFD23C' };
const POST: PostSettings = { enabled: true, bloom: 0.18, bloomThreshold: 0.85, vignette: 0.28, saturation: 1.12, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.2, tonemap: 'aces' };
const BLUE = '#3D7BFF', RED = '#FF4B4B';
const STONE = '#C8C2B6', STONE_DARK = '#9C968A';

function prim(name: string, kind: Parameters<typeof shape>[1], pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  return shape(name, kind, pos, scale, color, { gloss: 0.25, ...o });
}
const child = (o: SceneObject, parent: SceneObject): SceneObject => { o.parent = parent.id; return o; };

/** A tower: stone body, a crenellated top, a roof in the team colour and a flag. */
function tower(name: string, x: number, z: number, team: 1 | -1, king: boolean): SceneObject[] {
  const g = newObject('group', name, [x, 0, z]);
  g.about = `${team > 0 ? 'Your' : 'The enemy\'s'} ${king ? 'Keep (king tower: three crowns, wakes up when hit or when a Watchtower falls)' : 'Watchtower (one crown)'}. The Arena script reads its place from the name.`;
  const c = team > 0 ? BLUE : RED, k = king ? 1.3 : 1;
  const out: SceneObject[] = [g,
    child(prim(`${name} base`, 'box', [0, 0.35 * k, 0], [2.0 * k, 0.7 * k, 2.0 * k], STONE_DARK, { shadows: true }), g),
    child(prim(`${name} body`, 'cylinder', [0, 1.3 * k, 0], [1.5 * k, 1.9 * k, 1.5 * k], STONE, { shadows: true }), g),
    child(prim(`${name} top`, 'cylinder', [0, 2.35 * k, 0], [1.85 * k, 0.3 * k, 1.85 * k], STONE_DARK, { shadows: true }), g),
    child(prim(`${name} band`, 'cylinder', [0, 1.6 * k, 0], [1.54 * k, 0.22 * k, 1.54 * k], c, { shadows: true }), g),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    out.push(child(prim(`${name} merlon ${i + 1}`, 'box', [Math.cos(a) * 0.78 * k, 2.65 * k, Math.sin(a) * 0.78 * k], [0.32 * k, 0.32 * k, 0.32 * k], STONE, { shadows: true, batch: true }), g));
  }
  out.push(child(prim(`${name} roof`, 'cone', [0, 3.05 * k, 0], [1.2 * k, 0.9 * k, 1.2 * k], c, { shadows: true, gloss: 0.45 }), g));
  out.push(child(prim(`${name} pole`, 'cylinder', [0, 3.7 * k, 0], [0.06, 0.8 * k, 0.06], '#6B4A2B'), g));
  out.push(child(prim(`${name} flag`, 'box', [0.24, 3.95 * k, 0], [0.45, 0.28, 0.03], c, { emissive: team > 0 ? '#16306B' : '#6B1616' }), g));
  if (king) {
    out.push(child(prim(`${name} crown`, 'cylinder', [0, 2.15 * k, 0.78 * k], [0.55, 0.32, 0.12], '#FFD23C', { rot: [90, 0, 0], emissive: '#6B5200', gloss: 0.8 }), g));
  }
  return out;
}

/** The arena: outer ground, the field with stripes and lanes, the river and bridges, low walls. */
function arena(): SceneObject[] {
  const A = ARENAS[0];
  const ig = { ignoreTaps: true };
  const out: SceneObject[] = [
    prim('Outer ground', 'box', [0, -0.25, -6], [70, 0.3, 70], A.outer, { gloss: 0.05, shadows: true, ...ig, about: 'Ground around the arena (coloured per arena).' }),
    prim('Field', 'box', [0, -0.06, 0], [2 * HALF_W + 0.4, 0.12, 2 * HALF_L + 0.4], A.grass, { gloss: 0.08, shadows: true, ...ig, about: 'The battlefield (coloured per arena).' }),
  ];
  for (let k = 0; k < 9; k++) out.push(prim(`Field stripe ${k + 1}`, 'box', [0, 0.002, -HALF_L + 0.95 + k * 1.9], [2 * HALF_W + 0.4, 0.01, 0.95], A.grass2, { gloss: 0.05, batch: true, ...ig }));
  out.push(
    prim('Lane L', 'box', [-BX, 0.008, 0], [1.1, 0.01, 2 * 5.2], A.path, { gloss: 0.05, ...ig, about: 'The left lane.' }),
    prim('Lane R', 'box', [BX, 0.008, 0], [1.1, 0.01, 2 * 5.2], A.path, { gloss: 0.05, ...ig, about: 'The right lane.' }),
    prim('Path blue', 'box', [0, 0.009, 5.6], [2 * BX + 1.1, 0.01, 0.9], A.path, { gloss: 0.05, ...ig }),
    prim('Path red', 'box', [0, 0.009, -5.6], [2 * BX + 1.1, 0.01, 0.9], A.path, { gloss: 0.05, ...ig }),
    prim('River', 'box', [0, 0.0, 0], [2 * HALF_W + 0.4, 0.06, 2 * RIVER], A.river, { gloss: 0.9, emissive: '#0B3550', ...ig, about: 'The river: troops cross only on the bridges.' }),
  );
  for (const x of [-BX, BX]) {
    const s = x < 0 ? 'L' : 'R';
    out.push(prim(`Bridge ${s}`, 'box', [x, 0.06, 0], [1.5, 0.12, 2 * RIVER + 0.6], '#A8743F', { shadows: true, ...ig, about: 'A wooden bridge over the river.' }));
    out.push(prim(`Bridge ${s} rail 1`, 'box', [x - 0.72, 0.22, 0], [0.1, 0.2, 2 * RIVER + 0.6], '#7A5230', { shadows: true, ...ig }));
    out.push(prim(`Bridge ${s} rail 2`, 'box', [x + 0.72, 0.22, 0], [0.1, 0.2, 2 * RIVER + 0.6], '#7A5230', { shadows: true, ...ig }));
  }
  out.push(
    prim('Wall 1', 'box', [-HALF_W - 0.45, 0.25, 0], [0.5, 0.6, 2 * HALF_L + 1.4], A.wall, { shadows: true, ...ig }),
    prim('Wall 2', 'box', [HALF_W + 0.45, 0.25, 0], [0.5, 0.6, 2 * HALF_L + 1.4], A.wall, { shadows: true, ...ig }),
    prim('Wall 3', 'box', [0, 0.25, -HALF_L - 0.45], [2 * HALF_W + 1.4, 0.6, 0.5], A.wall, { shadows: true, ...ig }),
    prim('Wall 4', 'box', [0, 0.25, HALF_L + 0.45], [2 * HALF_W + 1.4, 0.6, 0.5], A.wall, { shadows: true, ...ig }),
  );
  for (const t of [1, -1] as const) for (const T of TOWERS) out.push(...tower(`${t > 0 ? 'Blue' : 'Red'} ${T.name}`, T.x, T.z * t, t, T.king));
  return out;
}

interface Art { hero: Asset; tree: Asset; cactus: Asset; boulder: Asset; crystals: Asset }
function makeArt(): Art {
  const m = (id: string) => packModelAsset([], PACK_MODELS.find((x) => x.id === id)!).asset;
  return { hero: m('hero-rigged'), tree: m('tree'), cactus: m('cactus'), boulder: m('boulder'), crystals: m('crystals') };
}

function modelObj(name: string, asset: Asset, pos: Vec3, scale: number): SceneObject {
  const o = newObject('model', name, pos);
  o.scale = [scale, scale, scale];
  o.render = { asset: asset.id, castShadows: true, receiveShadows: true };
  o.physics = defaultPhysics('none', 'box');
  return o;
}

/** Hidden templates the Arena script copies: troops, projectiles, bars, the hand and the ghost. */
function templates(art: Art): SceneObject[] {
  const out: SceneObject[] = [];
  const tpl = <T extends SceneObject>(o: T, about: string): T => { o.visible = false; o.position = [0, -40, 0]; o.about = about; o.ignoreTaps = true; return o; };
  const troop = (name: string, about: string, parts: Array<[string, Parameters<typeof shape>[1], Vec3, Vec3, string, Vec3?]>) => {
    const t = tpl(modelObj(name, art.hero, [0, 0, 0], 1), `Template: ${about} (the library hero, tinted by team when spawned).`);
    out.push(t);
    for (const [n, k, p, s, c, rot] of parts) out.push(child(prim(`${name} ${n}`, k, p, s, c, { shadows: true, ...(rot ? { rot } : {}) }), t));
  };
  troop('Knight', 'Shield Knight', [['shield', 'box', [-0.34, 0.62, 0.12], [0.08, 0.55, 0.45], '#D9DEE6'], ['sword', 'box', [0.34, 0.72, 0.22], [0.06, 0.08, 0.7], '#EEF2F7']]);
  troop('Archer', 'one of the Twin Archers', [['bow', 'box', [0.33, 0.72, 0.15], [0.05, 0.85, 0.05], '#8B5A2B'], ['quiver', 'cylinder', [0, 0.78, -0.22], [0.16, 0.45, 0.16], '#6B4A2B', [20, 0, 0]]]);
  troop('Giant', 'Stone Giant (hits buildings only)', [['club', 'cylinder', [0.45, 0.62, 0.15], [0.18, 1.0, 0.18], '#7A5230', [0, 0, -25]], ['belt', 'cylinder', [0, 0.62, 0], [0.62, 0.1, 0.4], '#5A4636']]);
  troop('Imp', 'one imp of the Imp Pack', [['horn L', 'cone', [-0.13, 1.33, 0.02], [0.09, 0.22, 0.09], '#FFE9C2'], ['horn R', 'cone', [0.13, 1.33, 0.02], [0.09, 0.22, 0.09], '#FFE9C2']]);
  troop('Bomber', 'Boom Gnome (throws splash bombs)', [['bomb', 'sphere', [0.32, 0.78, 0.2], [0.32, 0.32, 0.32], '#2A2A30'], ['fuse', 'cylinder', [0.32, 0.98, 0.2], [0.04, 0.12, 0.04], '#FFB347'], ['hat', 'cone', [0, 1.42, 0], [0.42, 0.42, 0.42], '#C0392B']]);
  troop('Ram rider', 'Ram Rider (a fast building-buster)', [['ram', 'box', [0, 0.32, 0.05], [0.7, 0.55, 1.2], '#F2EDE2'], ['ram head', 'sphere', [0, 0.6, 0.66], [0.42, 0.42, 0.46], '#E2D8C6'], ['horn L', 'sphere', [-0.22, 0.72, 0.6], [0.2, 0.2, 0.2], '#8C8276'], ['horn R', 'sphere', [0.22, 0.72, 0.6], [0.2, 0.2, 0.2], '#8C8276']]);
  const cannon = tpl(newObject('group', 'Cannon', [0, 0, 0]), 'Template: the Bolt Cannon, a building that shoots troops and slowly decays.');
  out.push(cannon,
    child(prim('Cannon base', 'box', [0, 0.22, 0], [1.0, 0.44, 1.0], STONE_DARK, { shadows: true }), cannon),
    child(prim('Cannon wheel L', 'cylinder', [-0.42, 0.45, 0], [0.5, 0.12, 0.5], '#6B4A2B', { rot: [0, 0, 90], shadows: true }), cannon),
    child(prim('Cannon wheel R', 'cylinder', [0.42, 0.45, 0], [0.5, 0.12, 0.5], '#6B4A2B', { rot: [0, 0, 90], shadows: true }), cannon),
    child(prim('Cannon barrel', 'cylinder', [0, 0.62, 0.2], [0.34, 0.95, 0.34], '#3A3F4A', { rot: [72, 0, 0], shadows: true, gloss: 0.6 }), cannon),
  );
  out.push(
    tpl(prim('Ring blue', 'cylinder', [0, 0, 0], [1, 0.02, 1], BLUE, { unlit: true, opacity: 0.55 }), 'Template: the blue ring under your troops.'),
    tpl(prim('Ring red', 'cylinder', [0, 0, 0], [1, 0.02, 1], RED, { unlit: true, opacity: 0.55 }), 'Template: the red ring under enemy troops.'),
    tpl(prim('Bar back', 'box', [0, 0, 0], [1, 0.18, 0.03], '#1B1F2A', { unlit: true, rot: [-TILT, 0, 0] }), 'Template: the dark back of a health bar (tilted to face the camera).'),
    tpl(prim('Bar fill blue', 'box', [0, 0, 0], [1, 0.14, 0.04], '#4FA3FF', { unlit: true, rot: [-TILT, 0, 0] }), 'Template: a blue health bar fill.'),
    tpl(prim('Bar fill red', 'box', [0, 0, 0], [1, 0.14, 0.04], '#FF5C5C', { unlit: true, rot: [-TILT, 0, 0] }), 'Template: a red health bar fill.'),
    tpl(prim('Arrow', 'box', [0, 0, 0], [0.07, 0.07, 0.5], '#FFE08A', { emissive: '#6B5200' }), 'Template: an arrow.'),
    tpl(prim('Bomb', 'sphere', [0, 0, 0], [0.3, 0.3, 0.3], '#2A2A30', { emissive: '#3A1A00' }), 'Template: a Boom Gnome bomb.'),
    tpl(prim('Cannonball', 'sphere', [0, 0, 0], [0.26, 0.26, 0.26], '#3A3F4A'), 'Template: a cannonball.'),
    tpl(prim('Bolt', 'sphere', [0, 0, 0], [0.24, 0.24, 0.24], '#FFF3B0', { emissive: '#FFC83C' }), 'Template: a tower bolt.'),
    tpl(prim('Fireball', 'sphere', [0, 0, 0], [0.9, 0.9, 0.9], '#FF7A1A', { emissive: '#FF5A00' }), 'Template: the Fireball spell in flight.'),
    tpl(prim('Ghost', 'cylinder', [0, 0, 0], [1, 0.02, 1], '#FFFFFF', { unlit: true, opacity: 0.4 }), 'Template: where a dragged card will land (red where it cannot).'),
    tpl(prim('Zone', 'box', [0, 0, 0], [1, 0.02, 1], '#7CFF8A', { unlit: true, opacity: 0.16 }), 'Template: the ground you may deploy on, shown while dragging.'),
    tpl(modelObj('Rubble', art.boulder, [0, 0, 0], 1), 'Template: what is left of a fallen tower.'),
    tpl(modelObj('Tree', art.tree, [0, 0, 0], 1), 'Template: scenery around the arena.'),
    tpl(modelObj('Cactus', art.cactus, [0, 0, 0], 1.2), 'Template: desert scenery.'),
    tpl(modelObj('Boulder', art.boulder, [0, 0, 0], 1.2), 'Template: rocky scenery.'),
    tpl(modelObj('Crystals', art.crystals, [0, 0, 0], 1.5), 'Template: crystal scenery.'),
  );
  const txt = (name: string, size: number, color: string, rot: Vec3 | null, about: string) => {
    const t = newObject('text', name, [0, 0, 0]);
    t.text = { text: '', size, color, align: 'center' };
    if (rot) t.rotation = rot;
    return tpl(t, about);
  };
  const hpLabel = (t: SceneObject) => [t, child(prim('Tower hp plate', 'box', [0, 0, -0.03], [1.3, 0.46, 0.02], '#1B1F2A', { unlit: true }), t)];
  out.push(
    ...hpLabel(txt('Tower hp', 0.5, '#FFFFFF', [-TILT, 0, 0], 'Template: a tower\'s hit points on a dark plate.')),
    txt('Ghost label', 0.7, '#FFFFFF', [-TILT, 0, 0], 'Template: the dragged card\'s icon over the ghost.'),
    // The hand: parts ride on the camera (the script attaches and lays them out for the screen).
    tpl(prim('Tray', 'box', [0, 0, 0], [1, 1, 0.01], '#1A2140', { unlit: true }), 'Template: the dark tray behind the cards.'),
    tpl(prim('Card', 'box', [0, 0, 0], [1, 1, 0.01], '#4F7BE8', { unlit: true }), 'Template: a card in your hand (tinted by rarity, grey while you cannot afford it).'),
    txt('Card icon', 0.09, '#FFFFFF', null, 'Template: a card\'s picture.'),
    txt('Card name', 0.032, '#FFFFFF', null, 'Template: a line of a card\'s name.'),
    tpl(prim('Card foot', 'box', [0, 0, 0], [1, 1, 0.01], '#141A33', { unlit: true }), 'Template: the dark foot of a card, behind its name.'),
    tpl(prim('Card cost', 'cylinder', [0, 0, 0], [1, 0.01, 1], '#C03BE0', { unlit: true, rot: [90, 0, 0] }), 'Template: the elixir drop with a card\'s cost.'),
    txt('Card cost label', 0.034, '#FFFFFF', null, 'Template: a card\'s cost.'),
    tpl(prim('Elixir back', 'box', [0, 0, 0], [1, 1, 0.01], '#2A1638', { unlit: true }), 'Template: the elixir bar\'s track.'),
    tpl(prim('Elixir fill', 'box', [0, 0, 0], [1, 1, 0.01], '#E04BD8', { unlit: true }), 'Template: the elixir bar\'s fill.'),
    tpl(prim('Elixir tick', 'box', [0, 0, 0], [1, 1, 0.01], '#1A0E24', { unlit: true }), 'Template: a tick between elixir points.'),
    tpl(prim('Elixir drop', 'sphere', [0, 0, 0], [0.06, 0.075, 0.02], '#E04BD8', { unlit: true }), 'Template: the elixir drop next to the bar.'),
    txt('Elixir label', 0.04, '#FFFFFF', null, 'Template: how much elixir you have.'),
  );
  return out;
}

function arenaScene(art: Art, name: string, view: number, script: { id: string; name: string }, hudId: string | null): Scene {
  const s = newScene(name, '3d');
  s.look = 'sunny';
  s.lookOverrides = { sky: '#8FD3FF', horizon: '#E4F4FF', sun: '#FFF1D6', sunIntensity: 2.0, ambient: '#9DB3C8', shadows: true, fog: false, exposure: 1.05, toneMapping: 'aces' };
  s.post = { ...POST };
  s.gravity = 9.81;
  s.floorY = null;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  const p = (TILT * Math.PI) / 180;
  cam.position = [0, Math.round(40 * Math.sin(p) * 100) / 100, Math.round((1.75 + 40 * Math.cos(p)) * 100) / 100];
  cam.rotation = [-TILT, 0, 0];
  cam.camera = { fov: 36, ortho: false, orthoHeight: 8, near: 0.3, far: 200, clearColor: '#8FD3FF', main: true };
  cam.about = 'Looks down the arena from behind your towers; the Arena script fits it to the phone and hangs the hand of cards on it.';
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.rotation = [-58, 25, 0];
  const ctrl = newObject('group', 'Arena', [0, 0, 0]);
  ctrl.about = view ? 'Runs the menu\'s showcase match: two bots play each other.' : 'Runs the match: the Arena script.';
  ctrl.behaviours = [newBehaviour('script', script.id, script.name, { level: view ? 3 : 0, view, seed: 0 })];
  s.objects.push(...arena(), ...templates(art), ctrl);
  if (hudId) s.hud = [hudId];
  s.about = view ? 'The title: a match between two bots in the arena.' : 'The arena: the Arena script runs the match from the towers and templates.';
  return s;
}

export function cardClashProject(): Project {
  const p = newProject('Card Clash', '3d');
  p.example = 'cardclash';
  p.settings.ui = { theme: 'arcade', primary: '#4C6FFF', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(22,28,52,0.92)', radius: 16 };
  const lockArt = packArt('lock');
  const art = makeArt();
  p.variables = [
    ...progressVariables(),
    newVariable('arenaName', ''), newVariable('myCrowns', 0), newVariable('foeCrowns', 0), newVariable('timeText', '3:00'),
    newVariable('phase', ''), newVariable('elixir', 5),
    // A game feed's score: the damage done to the red towers (set only in a feed run).
    newVariable('score', 0),
  ];

  const script = newScript('Arena', 'developer', CARD_CLASH_SOURCE);
  script.steps = [
    'Build the match: towers for both sides, decks of eight shuffled cards (four in hand), five elixir each; paint the arena and its scenery.',
    'Elixir refills by one every 2.8 s (twice as fast in the last minute and in overtime), up to ten.',
    'Drag a card from the hand onto your half (or tap a card, then the field): it costs its elixir, goes to the back of the deck and the next card comes in. Spells go anywhere; a fallen enemy Watchtower opens the ground in front of it.',
    'Troops walk to the nearest enemy building over a bridge, fight troops they see (giants and rams hit buildings only); towers shoot troops in range; the Keep wakes when hit or when a Watchtower falls.',
    'The red bot plays by the same rules: it defends lanes under attack, fireballs clumps and weak towers, and saves up for a tank push with support.',
    'A crown per tower, three for the Keep (an instant win). After three minutes the side with more crowns wins, else overtime: the next crown wins, then tower health decides.',
  ];
  script.settings = [
    { key: 'level', label: 'Play this arena (0 = the chosen one)', value: 0, min: 0, max: ARENAS.length, step: 1 },
    { key: 'view', label: 'Menu showcase, bots on both sides (1) or play (0)', value: 0, min: 0, max: 1, step: 1 },
    { key: 'seed', label: 'Shuffle seed (0 = new every match)', value: 0, min: 0, max: 99999, step: 1 },
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each arena tile from the saved progress.', 'Tap an open arena to play it.'];
  picker.settings = [{ key: 'count', label: 'Arenas', value: ARENAS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Clash HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '🔴\u2009{foeCrowns}\u2009👑', anchor: 'top', align: 'left', color: '#FF8A80' }),
    el({ type: 'text', text: '⏱\u2009{timeText}', anchor: 'top', align: 'right', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '🔵\u2009{myCrowns}\u2009👑', anchor: 'top', align: 'left', color: '#9CC4FF' }),
    el({ type: 'text', text: '{phase}', anchor: 'top', align: 'right', size: 'small', color: '#F0A6FF', showWhen: { name: 'phase', op: 'ne', value: '' } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Arena {level} · {arenaName}', anchor: 'center', color: '#FFD23C' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Arenas', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'CARD CLASH', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Cards, towers, three minutes', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Drag a card onto your half to deploy it', anchor: 'bottom', size: 'small', color: '#EAF0FA' }),
    el({ type: 'text', text: 'Cards cost elixir, which refills over time', anchor: 'bottom', size: 'small', color: '#EAF0FA' }),
    el({ type: 'text', text: 'Take towers for crowns · the Keep wins it all', anchor: 'bottom', size: 'small', color: '#EAF0FA' }),
    el({ type: 'button', text: 'Battle!', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const play = arenaScene(art, 'Play', 0, script, hud.id);
  play.rules = [
    saveProgressRule(),
    rule('Pulse in the last minute', 'match', [when('varChanged', { name: 'timeText' }), when('varCompare', { name: 'phase', op: 'ne', value: '' })], [act('postPulse', { vignette: 0.15, seconds: 0.3 })], 'In the last minute and in overtime the edges of the screen pulse with every second.'),
  ];
  const menu = arenaScene(art, 'Menu', 1, script, menuScreen.id);
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: ARENAS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'cheer', volume: 0.3 })])];

  const tiles = levelTiles(ARENAS.map((_, i) => String(i + 1)), {
    w: 2.9, h: 2.0, gap: 0.3, cols: 2, center: [0, -1.0], edge: '#FFD23C', label: '#FFFFFF', stars: '#FFE27A', info: '#E3ECF5',
    labelSize: 0.6, starsSize: 0.38, infoSize: 0.24, labelY: 0.52, starsY: -0.36, infoY: -0.74,
    sub: { color: '#FFFFFF', size: 0.3, y: 0.05 },
  }, lockArt.id, ARENAS.map((a) => a.name));
  const decor = [
    quad('Banner blue', [-1.6, 5.4, -1], 2.6, 1.4, BLUE, { ignoreTaps: true }),
    quad('Banner red', [1.6, 5.4, -1], 2.6, 1.4, RED, { ignoreTaps: true }),
    quad('Banner vs', [0, 5.4, -0.9], 1.0, 1.0, '#FFD23C', { ignoreTaps: true, rot: 45 }),
  ];
  const levels = levelsScene('#1E2747', 8.4, undefined, tiles, picker, { count: ARENAS.length, playScene: 'Play', tileColor: '#4C6FFF', doneColor: '#2FA36B', lockedColor: '#333C5C', perfectColor: '#E0A100' }, levelsHudScreen.id, decor);

  p.assets = [lockArt, art.hero, art.tree, art.cactus, art.boulder, art.crystals];
  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
