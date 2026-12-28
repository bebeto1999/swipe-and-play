/**
 * Clean & Shine: a satisfying cleaning game. Each level is a new dirty thing (a muddy car, a greasy
 * plate, a grimy shop window, muddy sneakers, a rusty medal, a mossy boat...). Pick the right tool
 * from the tool bar and rub it over the object with your finger: the hose washes mud, the sponge
 * takes grease, grime and algae, the wire brush scrubs rust, the cloth polishes the dull film away.
 * The dirt really comes off where you rub (a paintable mask over the picture) and a % meter fills;
 * at the end the object sparkles. Twelve levels, a timer, three stars for a quick clean, coins.
 *
 * Engine feature: paintable masks (src/runtime/mask.ts): me.setMask lays each dirt layer over the
 * object (blotchy, only where the object is), me.rubMask erases it in a soft circle under the finger
 * and me.maskLeft is the meter. Built like the other examples: the object pictures are hidden
 * templates (library vehicle pictures, or plates, windows and sneakers drawn from shapes), the tools
 * are scene objects, the level grid / stars / results come from the shared level kit.
 */
import { newBehaviour, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject, Vec3 } from '../../core/schema';
import { PACK_IMAGES } from '../../library/pack';
import { MEDALS_JS, levelGrid, levelSelectRunner, levelSelectScript, progressVariables, resultsScreen, saveRule } from '../levelkit';
import { act, el, flat2d, group, hidden, label, oval, packImage, pauseOverlay, pauseButton, rect, rule, when } from './simkit';

type Area = [number, number, number, number, 'rect' | 'ellipse'];
export interface CleanLevel { name: string; art: string; w: number; h: number; areas: Area[]; stages: string[]; par: number; time: number }

const img = (id: string, h: number): { w: number; h: number } => {
  const im = PACK_IMAGES.find((x) => x.id === id);
  const a = im ? im.width / im.height : 1;
  return a >= 1 ? { w: 7.4, h: Math.round((7.4 / a) * 100) / 100 } : { w: Math.round(h * a * 100) / 100, h };
};

/** The twelve things to clean (areas: where dirt can sit, in fractions of the picture from its bottom-left). */
export const CLEAN_LEVELS: CleanLevel[] = [
  { name: 'Family Car', art: 'veh-car-red', ...img('veh-car-red', 4), areas: [[0.02, 0.2, 0.95, 0.42, 'rect'], [0.14, 0.58, 0.58, 0.38, 'rect'], [0.1, 0.02, 0.24, 0.42, 'ellipse'], [0.62, 0.02, 0.24, 0.42, 'ellipse']], stages: ['mud'], par: 14, time: 60 },
  { name: 'Dinner Plate', art: 'plate', w: 5.6, h: 5.6, areas: [[0.02, 0.02, 0.96, 0.96, 'ellipse']], stages: ['grease'], par: 14, time: 60 },
  { name: 'Shop Window', art: 'window', w: 6.4, h: 5.4, areas: [[0.06, 0.07, 0.88, 0.86, 'rect']], stages: ['grime', 'dull'], par: 26, time: 80 },
  { name: 'Muddy Sneaker', art: 'sneaker', w: 6.8, h: 3.6, areas: [[0.02, 0.0, 0.96, 0.27, 'rect'], [0.08, 0.12, 0.8, 0.85, 'ellipse']], stages: ['mud', 'dull'], par: 20, time: 80 },
  { name: 'Gold Medal', art: 'sport-medal', ...img('sport-medal', 6.4), areas: [[0.03, 0.0, 0.94, 0.52, 'ellipse']], stages: ['rust', 'dull'], par: 13, time: 80 },
  { name: 'Farm Tractor', art: 'farm-tractor', ...img('farm-tractor', 6), areas: [[0.13, 0.4, 0.37, 0.58, 'rect'], [0.45, 0.3, 0.52, 0.38, 'rect'], [0.0, 0.0, 0.53, 0.6, 'ellipse'], [0.66, 0.0, 0.3, 0.35, 'ellipse']], stages: ['mud', 'dull'], par: 32, time: 90 },
  { name: 'School Bus', art: 'veh-bus', ...img('veh-bus', 4), areas: [[0.01, 0.22, 0.98, 0.76, 'rect'], [0.1, 0.0, 0.18, 0.38, 'ellipse'], [0.72, 0.0, 0.18, 0.38, 'ellipse']], stages: ['mud', 'grime'], par: 25, time: 90 },
  { name: 'Fishing Boat', art: 'sea-boat', ...img('sea-boat', 4), areas: [[0.02, 0.12, 0.96, 0.8, 'ellipse']], stages: ['algae', 'rust'], par: 24, time: 90 },
  { name: 'City Taxi', art: 'veh-taxi', ...img('veh-taxi', 4), areas: [[0.02, 0.22, 0.96, 0.38, 'rect'], [0.12, 0.58, 0.6, 0.32, 'rect'], [0.1, 0.02, 0.22, 0.38, 'ellipse'], [0.66, 0.02, 0.22, 0.38, 'ellipse']], stages: ['mud', 'rust', 'dull'], par: 38, time: 110 },
  { name: 'Big Truck', art: 'veh-truck', ...img('veh-truck', 4), areas: [[0.0, 0.25, 0.62, 0.45, 'rect'], [0.62, 0.25, 0.33, 0.72, 'rect'], [0.06, 0.0, 0.16, 0.38, 'ellipse'], [0.27, 0.0, 0.16, 0.38, 'ellipse'], [0.7, 0.0, 0.16, 0.38, 'ellipse']], stages: ['mud', 'rust', 'dull'], par: 32, time: 110 },
  { name: 'Shopping Cart', art: 'shop-cart', ...img('shop-cart', 6), areas: [[0.12, 0.3, 0.78, 0.55, 'rect'], [0.0, 0.72, 0.42, 0.18, 'rect']], stages: ['rust', 'dull'], par: 28, time: 90 },
  { name: 'Race Car', art: 'veh-race-car', ...img('veh-race-car', 4), areas: [[0.02, 0.18, 0.96, 0.42, 'rect'], [0.32, 0.45, 0.42, 0.4, 'ellipse'], [0.12, 0.0, 0.2, 0.45, 'ellipse'], [0.75, 0.0, 0.2, 0.45, 'ellipse']], stages: ['mud', 'rust', 'dull'], par: 26, time: 110 },
];

/** How each kind of dirt looks (mask settings). */
export const DIRT = {
  mud: { color: '#6B4A2B', color2: '#3E2A1A', cover: 0.97, noise: 0.75, opacity: 1, label: 'Wash off the mud' },
  grease: { color: '#D2B56A', color2: '#9C7F36', cover: 0.85, noise: 0.6, opacity: 0.9, label: 'Scrub the grease' },
  grime: { color: '#8C8D78', color2: '#5E5D4A', cover: 1, noise: 0.55, opacity: 0.82, label: 'Sponge off the grime' },
  algae: { color: '#4E8B3A', color2: '#2A5A20', cover: 0.92, noise: 0.8, opacity: 0.96, label: 'Sponge off the algae' },
  rust: { color: '#B5541C', color2: '#6E2E0C', cover: 0.8, noise: 0.9, opacity: 1, label: 'Brush off the rust' },
  dull: { color: '#A3A9AF', color2: '#D3D8DC', cover: 1, noise: 0.3, opacity: 0.5, label: 'Polish it shiny' },
} as const;

/** The tools: radius (m), strength per 12 cm of rubbing, which dirt they take, the level they open. */
export const TOOLS = [
  { id: 'hose', name: 'Hose', r: 0.85, s: 0.5, for: ['mud'], unlock: 1, color: '#2F80ED' },
  { id: 'sponge', name: 'Sponge', r: 0.75, s: 0.42, for: ['grease', 'grime', 'algae'], unlock: 2, color: '#FFD23F' },
  { id: 'cloth', name: 'Cloth', r: 0.95, s: 0.45, for: ['dull'], unlock: 3, color: '#7FC8F8' },
  { id: 'brush', name: 'Brush', r: 0.6, s: 0.3, for: ['rust'], unlock: 5, color: '#9A6B45' },
];

export const CLEAN_LAYOUT = { obj: [0, 1.35] as [number, number], bar: { y: -6.55, xs: [-3.18, -1.06, 1.06, 3.18], w: 2, h: 2.9 } };

export const CLEAN_PLAY_SOURCE = MEDALS_JS + `
// ---- Clean & Shine: pick a tool, rub the dirt off, polish ----
const LEVELS = ${JSON.stringify(CLEAN_LEVELS)};
const DIRT = ${JSON.stringify(DIRT)};
const TOOLS = ${JSON.stringify(TOOLS)};
const LAY = ${JSON.stringify(CLEAN_LAYOUT)};
const STEP = 0.12, DONE_AT = 0.04, WRONG = 0.03;
// In a game feed a run is the first four jobs (up to about four and a half minutes).
const FEED_JOBS = 4;
const SCALE = ["C5", "D5", "E5", "G5", "A5", "C6", "D6", "E6", "G6", "A6"];
const CHEERS = ["Squeaky clean!", "Spotless!", "Shiny!", "Like new!", "Sparkling!"];

function toolOf(id) { return TOOLS.find((t) => t.id === id) || null; }
function toolFor(kind) { return TOOLS.find((t) => t.for.indexOf(kind) >= 0); }
function starsFor(L, t) { return t <= L.par ? 3 : t <= L.par * 1.6 ? 2 : 1; }
function layerName(i) { return "stage" + (i + 1); }
/** Keeps a pop text's middle far enough from the sides that all of it is on the screen. */
function inside(x, max) { return Math.max(-max, Math.min(max, x)); }
function inBar(p) {
  for (let i = 0; i < 4; i++) if (Math.abs(p[0] - LAY.bar.xs[i]) <= LAY.bar.w / 2 && Math.abs(p[1] - LAY.bar.y) <= LAY.bar.h / 2) return i;
  return -1;
}

function setupDirt(self, game) {
  const L = self.L, d = self.dirt;
  d.removeMask();
  d.setPosition(LAY.obj[0], LAY.obj[1], 1);
  // The first stage goes on top: add them from the last one.
  for (let i = L.stages.length - 1; i >= 0; i--) {
    const k = L.stages[i], D = DIRT[k];
    d.setMask({ layer: layerName(i), color: D.color, color2: D.color2, cover: D.cover, noise: D.noise, opacity: D.opacity, areas: L.areas, width: L.w, height: L.h, cols: 96, seed: self.level * 10 + i + 1 });
  }
}
function stageVars(self, game) {
  const L = self.L, k = L.stages[self.stage];
  if (!k) return;
  const t = toolFor(k);
  game.set("stageLine", "Step " + (self.stage + 1) + "/" + L.stages.length + " · " + DIRT[k].label);
  game.set("toolHint", self.tool === t.id ? "Rub it with the " + t.name.toLowerCase() : "Pick the " + t.name.toLowerCase() + " below");
}
function pickTool(self, game, i) {
  const t = TOOLS[i];
  if (!t) return;
  if (t.unlock > self.level && !self.demo) {
    game.popText(t.name + " opens on level " + t.unlock, [inside(LAY.bar.xs[i], 2.2), LAY.bar.y + 2, 6], { color: "#FFFFFF", size: 0.55 });
    game.sound("fail", 0.4);
    return;
  }
  self.tool = t.id;
  for (let k = 0; k < 4; k++) { const tile = game.find("Tool tile " + (k + 1)); if (tile) tile.setColor(k === i ? "#FFE08A" : TOOLS[k].unlock > self.level && !self.demo ? "#A9B9C6" : "#FFFFFF"); }
  const tile = game.find("Tool tile " + (i + 1));
  if (tile) { const s = tile.scale; game.tween(tile, { scale: [s[0] * 1.12, s[1] * 1.12, 1] }, 0.08, { then: () => game.tween(tile, { scale: [1, 1, 1] }, 0.2, { ease: "back" }) }); }
  if (!self.demo) { game.sound("click", 0.6); game.vibrate(8); }
  stageVars(self, game);
}
function showTool(self, game, at) {
  for (const t of TOOLS) {
    const a = game.find("Tool " + t.id);
    if (!a) continue;
    if (at && t.id === self.tool) { a.show(); a.setPosition(at[0], at[1], 3); } else a.hide();
  }
}

function fx(self, game, at, kind, tool) {
  self.fxT = (self.fxT || 0);
  if (game.time - self.fxT < 0.05) return;
  self.fxT = game.time;
  const D = DIRT[kind];
  if (tool === "hose") { game.burst(at, { color: "#BDE7FF", color2: "#FFFFFF", count: 6, speed: 3, size: 0.12, gravity: 6 }); game.burst(at, { color: D.color, count: 3, speed: 2, size: 0.1, gravity: 8 }); }
  else if (tool === "sponge") game.burst(at, { color: "#FFFFFF", color2: "#DFF3FF", count: 5, speed: 1.2, size: 0.18, gravity: -1 });
  else if (tool === "brush") game.burst(at, { color: D.color, color2: D.color2, count: 5, speed: 2.4, size: 0.09, shape: "square", gravity: 6 });
  else game.burst(at, { color: "#FFFFFF", color2: "#FFF3B0", count: 3, speed: 1.5, size: 0.14, shape: "star", gravity: 0 });
}

/** Rubs from a to b in small steps with the tool in hand. */
function rub(self, game, a, b) {
  const L = self.L, kind = L.stages[self.stage];
  if (!kind || !self.tool) return 0;
  const t = toolOf(self.tool), right = t.for.indexOf(kind) >= 0;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(d / STEP));
  let took = 0;
  for (let i = 1; i <= n; i++) {
    const k = i / n, p = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, 1];
    took += self.dirt.rubMask(p, t.r, t.s * Math.min(1, d / n / STEP) * (right ? 1 : WRONG), layerName(self.stage));
  }
  if (took > 0.0005) fx(self, game, [b[0], b[1], 2], kind, self.tool);
  if (!right && d > 0.05 && game.time - (self.hintT || -9) > 2.5 && !self.demo) {
    self.hintT = game.time;
    const need = toolFor(kind);
    game.popText("Try the " + need.name.toLowerCase() + "!", [inside(b[0], 2.8), Math.min(3.4, b[1] + 1), 6], { color: "#FFFFFF", size: 0.6 });
    const i = TOOLS.indexOf(need), tile = game.find("Tool tile " + (i + 1));
    if (tile) tile.flash("#FFFFFF", 0.3);
  }
  checkStage(self, game);
  return took;
}

function checkStage(self, game) {
  const L = self.L, name = layerName(self.stage);
  const left = self.dirt.maskLeft(name);
  const pct = Math.max(0, Math.min(100, Math.floor((1 - left) / (1 - DONE_AT) * 100)));
  if (pct !== self.pct) {
    const step = Math.floor(pct / 10);
    if (step > Math.floor(self.pct / 10) && !self.demo) game.note(SCALE[Math.min(9, step - 1)], 0.12, { wave: "triangle", volume: 0.35 });
    self.pct = pct;
    game.set("pct", pct);
  }
  if (left <= DONE_AT) stageDone(self, game);
}

function stageDone(self, game) {
  const L = self.L;
  self.dirt.clearMask(layerName(self.stage));
  const c = [LAY.obj[0], LAY.obj[1], 4];
  game.burst(c, { color: "#FFFFFF", color2: "#BDE7FF", count: 30, speed: 4, shape: "star", gravity: 0 });
  game.popText(self.demo ? "Clean!" : CHEERS[(self.level + self.stage) % CHEERS.length], [c[0], c[1] + 2.4, 6], { color: "#FFFFFF", size: 0.8 });
  if (!self.demo) { game.sound("clear", 0.6); game.vibrate(25); }
  self.stage++;
  self.pct = 0; game.set("pct", 0);
  if (self.stage >= L.stages.length) { win(self, game); return; }
  stageVars(self, game);
  const need = toolFor(L.stages[self.stage]), tile = game.find("Tool tile " + (TOOLS.indexOf(need) + 1));
  if (tile) game.wait(0.3, () => tile.flash("#FFFFFF", 0.4));
}

function sparkle(self, game) {
  const bar = game.find("Shine bar");
  if (bar) { bar.show(); bar.setPosition(-7, LAY.obj[1], 5); game.tween(bar, { position: [7, LAY.obj[1], 5] }, 0.7, { ease: "inOut", then: () => bar.hide() }); }
  const L = self.L;
  for (let i = 0; i < 7; i++) game.wait(0.08 * i, () => game.burst([LAY.obj[0] + (Math.random() - 0.5) * L.w, LAY.obj[1] + (Math.random() - 0.5) * L.h, 5], { color: "#FFFFFF", color2: "#FFF3B0", count: 10, speed: 2.5, shape: "star", gravity: 0 }));
  game.postPulse({ bloom: 0.9 }, 0.8);
}

function win(self, game) {
  self.over = true;
  showTool(self, game, null);
  sparkle(self, game);
  if (self.demo) { game.wait(1.6, () => restart(self, game)); return; }
  const L = self.L, t = Math.round(self.t * 10) / 10, stars = starsFor(L, t);
  const coins = 10 * L.stages.length + Math.max(0, Math.round(L.time - t)) + stars * 5;
  game.set("coins", Number(game.get("coins") || 0) + coins);
  let best = {};
  try { best = JSON.parse(String(game.get("bestTimes") || "{}")) || {}; } catch (e) { best = {}; }
  const old = Number(best[String(self.level)] || 0), isBest = !old || t < old;
  if (isBest) { best[String(self.level)] = t; game.set("bestTimes", JSON.stringify(best)); }
  recordStars(game, self.level, stars, LEVELS.length);
  game.set("stars", stars); game.set("won", true); game.set("canNext", self.level < (game.feed.mode ? FEED_JOBS : LEVELS.length));
  game.set("resultTitle", stars === 3 ? "Sparkling clean!" : stars === 2 ? "Shiny!" : "Clean!");
  game.set("resultTime", t.toFixed(1) + " s" + (isBest ? " · new best!" : " · best " + old.toFixed(1) + " s"));
  game.set("resultCoins", "+" + coins + " coins · 3★ under " + L.par + " s");
  game.sound("cheer", 0.8); game.wait(0.2, () => game.sound("coin", 0.7));
  // In a game feed the Results screen never shows: the next job starts, or the run ends (settings.feed.results).
  game.wait(1.5, () => game.showScreen("Results"));
}
function lose(self, game) {
  self.over = true;
  showTool(self, game, null);
  game.set("stars", 0); game.set("won", false); game.set("canNext", false);
  game.set("resultTitle", "Out of time!");
  game.set("resultTime", "Cleaned " + self.stage + " of " + self.L.stages.length + " steps · " + self.pct + "% of this one");
  game.set("resultCoins", "Rub harder, and pick the right tool");
  game.sound("over", 0.7);
  game.wait(0.8, () => game.showScreen("Results"));
}

function restart(self, game) {
  if (self.art) self.art.destroy();
  self.art = game.spawn("Art " + self.L.art, [LAY.obj[0], LAY.obj[1], 0]);
  if (self.art) { self.art.setScale(0.01, 0.01, 1); game.tween(self.art, { scale: [1, 1, 1] }, 0.45, { ease: "back" }); }
  setupDirt(self, game);
  self.stage = 0; self.pct = 0; self.t = 0; self.over = false; self.down = false; self.last = null; self.demoT = 0;
  if (self.demo) self.tool = toolFor(self.L.stages[0]).id;
  game.set("pct", 0);
  stageVars(self, game);
}

/** The title demo's finger: zig-zags over the object. */
function demoFinger(self, t) {
  const L = self.L, rows = Math.max(2, Math.round(L.h / 0.9));
  const row = Math.floor(t / 0.9) % rows, k = (t % 0.9) / 0.9, dir = row % 2 ? -1 : 1;
  const x = LAY.obj[0] + dir * (k - 0.5) * (L.w * 0.95), y = LAY.obj[1] - L.h / 2 + (row + 0.5) * (L.h / rows);
  return [x, y, 1];
}

behaviour("Cleaning", {
  settings: { demo: false },
  start(me, game) {
    // The feed's preview card is the title demo on the play screen: the hose washes the car by itself.
    if (game.feed.mode === "preview") this.demo = true;
    this.level = this.demo ? 1 : Math.max(1, Math.min(LEVELS.length, Math.floor(Number(game.get("level") || 1))));
    this.L = LEVELS[this.level - 1];
    this.dirt = game.find("Dirt");
    this.tool = null;
    game.set("levelName", this.level + " · " + this.L.name);
    game.set("won", false); game.set("canNext", false); game.set("stars", 0);
    game.set("timeLeft", this.L.time);
    for (let k = 0; k < 4; k++) {
      const locked = TOOLS[k].unlock > this.level && !this.demo;
      const tile = game.find("Tool tile " + (k + 1)), lock = game.find("Tool tile " + (k + 1) + " lock");
      if (tile) tile.setColor(locked ? "#A9B9C6" : "#FFFFFF");
      if (lock) { if (locked) { lock.show(); lock.setText("Lv " + TOOLS[k].unlock); } else lock.hide(); }
    }
    // The strip ends right under the texts, also on a tall phone.
    const strip = game.find("Top strip"), end = strip && game.toWorld ? game.toWorld(0, 166) : null;
    if (end) strip.setPosition(0, Math.max(4.75, end[1]) + 10, -3.9);
    restart(this, game);
    showTool(this, game, null);
    if (!this.demo) game.popText(this.L.name, [0, Math.min(4.1, LAY.obj[1] + this.L.h / 2 + 1.1), 6], { color: "#FFFFFF", size: 0.8, life: 1.4 });
  },
  update(me, game, dt) {
    if (this.over) return;
    this.t += dt;
    if (this.demo) {
      this.demoT += dt;
      const p = demoFinger(this, this.demoT);
      if (this.last) rub(this, game, this.last, p);
      this.last = p;
      showTool(this, game, p);
      return;
    }
    const left = Math.max(0, Math.ceil(this.L.time - this.t));
    if (left !== game.get("timeLeft")) { game.set("timeLeft", left); if (left <= 5 && left > 0) game.sound("click", 0.5); }
    if (this.t >= this.L.time) lose(this, game);
    // Nudge towards the right tool every few seconds when nothing happens.
    const need = toolFor(this.L.stages[this.stage]);
    if (this.tool !== need.id) {
      this.nudge = (this.nudge || 0) + dt;
      if (this.nudge > 1.6) { this.nudge = 0; const tile = game.find("Tool tile " + (TOOLS.indexOf(need) + 1)); if (tile) { const s = tile.scale; game.tween(tile, { scale: [1.1, 1.1, 1] }, 0.12, { then: () => game.tween(tile, { scale: [1, 1, 1] }, 0.25, { ease: "back" }) }); void s; } }
    }
  },
  on: {
    pointerDown(me, game, p) {
      if (this.over || this.demo || !p || !p.world) return;
      const i = inBar(p.world);
      if (i >= 0) { pickTool(this, game, i); return; }
      if (!this.tool) { game.popText("Pick a tool first", [inside(p.world[0], 2.6), Math.min(3.4, p.world[1] + 0.8), 6], { color: "#FFFFFF", size: 0.6 }); return; }
      this.down = true;
      this.last = [p.world[0], p.world[1], 1];
      showTool(this, game, this.last);
      rub(this, game, this.last, this.last);
    },
    pointerMove(me, game, p) {
      if (!this.down || this.over || !p || !p.world) return;
      const at = [p.world[0], p.world[1], 1];
      rub(this, game, this.last, at);
      this.last = at;
      showTool(this, game, at);
      this.sfx = (this.sfx || 0) + 1;
      if (this.sfx % 9 === 0) game.sound(this.tool === "hose" ? "whoosh" : "pop", 0.18);
    },
    pointerUp(me, game) { this.down = false; showTool(this, game, null); },
  },
});
`;

// ---------- art ----------

const BG = '#BFE6F5', INK = '#18435A';
const POST: PostSettings = { enabled: true, bloom: 0.3, bloomThreshold: 0.75, vignette: 0.2, saturation: 1.1, contrast: 1.04, brightness: 1.03, fringing: 0, sharpen: 0.15 };

/** The procedural objects (plate, window, sneaker) and one template per library picture. */
function artTemplates(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  const tpl = (key: string, about: string) => { const g = hidden(group(`Art ${key}`), about); out.push(g); return g; };
  for (const L of CLEAN_LEVELS) {
    if (['plate', 'window', 'sneaker'].includes(L.art)) continue;
    const id = packImage(p, L.art);
    const s = rect(`Art ${L.art}`, [0, 0, 0], L.w, L.h, '#FFFFFF', { asset: id });
    out.push(hidden(s, `the ${L.name.toLowerCase()} (a library picture).`));
  }
  const plate = tpl('plate', 'a dinner plate drawn from shapes.');
  out.push(oval('Plate rim', [0, 0, 0], 5.6, 5.6, '#DCE6F0', { parent: plate.id }), oval('Plate ring', [0, 0, 0.01], 4.6, 4.6, '#C3D2E2', { parent: plate.id }),
    oval('Plate well', [0, 0, 0.02], 4.3, 4.3, '#FFFFFF', { parent: plate.id }), oval('Plate shine', [-1.1, 1.3, 0.03], 1.2, 0.45, '#F2F8FF', { parent: plate.id, rot: 35 }));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; out.push(oval('Plate dot', [Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0.015], 0.22, 0.22, '#4C8BD9', { parent: plate.id })); }
  const win = tpl('window', 'a shop window drawn from shapes.');
  out.push(rect('Window frame', [0, 0, 0], 6.4, 5.4, '#8A5A3A', { parent: win.id }), rect('Window glass', [0, 0, 0.01], 5.6, 4.6, '#9FD8F5', { parent: win.id }),
    rect('Window sky', [0, -0.8, 0.012], 5.6, 1.4, '#C8ECFF', { parent: win.id }), rect('Window glare 1', [-1.4, 0.6, 0.02], 0.5, 4.2, '#E4F6FF', { parent: win.id, rot: 30 }),
    rect('Window glare 2', [-0.7, 0.6, 0.02], 0.2, 4.2, '#E4F6FF', { parent: win.id, rot: 30 }), rect('Window bar V', [0, 0, 0.03], 0.18, 4.6, '#8A5A3A', { parent: win.id }),
    rect('Window bar H', [0, 0.4, 0.03], 5.6, 0.18, '#8A5A3A', { parent: win.id }), label('Window sign', 'OPEN', [1.4, -1.2, 0.04], 0.42, '#E8473B', win.id));
  const shoe = tpl('sneaker', 'a sneaker drawn from shapes.');
  out.push(oval('Sneaker upper', [-0.25, 0.35, 0], 5.6, 3.0, '#E8473B', { parent: shoe.id }), oval('Sneaker toe', [2.1, -0.35, 0.01], 2.6, 1.5, '#E8473B', { parent: shoe.id }),
    rect('Sneaker sole', [0, -1.42, 0.02], 6.7, 0.75, '#F4F4F4', { parent: shoe.id }), rect('Sneaker tread', [0, -1.75, 0.03], 6.7, 0.16, '#3B3B44', { parent: shoe.id }),
    oval('Sneaker collar', [-1.8, 1.55, 0.02], 1.8, 0.7, '#3B3B44', { parent: shoe.id }), oval('Sneaker stripe', [0.0, 0.1, 0.03], 3.4, 0.6, '#FFFFFF', { parent: shoe.id, rot: 12 }));
  for (let i = 0; i < 4; i++) out.push(rect('Sneaker lace', [0.1 + i * 0.45, 1.0 - i * 0.28, 0.04], 0.55, 0.12, '#FFFFFF', { parent: shoe.id, rot: -25 }));
  return out;
}

/** A tool, drawn with its working tip at its origin (the finger). */
function toolArt(id: string, name: string, at: Vec3, scale = 1): SceneObject[] {
  const g = group(name, at);
  g.scale = [scale, scale, 1];
  g.ignoreTaps = true;
  const out: SceneObject[] = [g];
  const P = g.id;
  if (id === 'hose') out.push(rect(`${name} pipe`, [0.55, 0.95, 0], 0.42, 1.5, '#2F80ED', { parent: P, rot: 35 }), rect(`${name} nozzle`, [0.12, 0.25, 0.01], 0.3, 0.5, '#F2C94C', { parent: P, rot: 35 }), oval(`${name} spray`, [-0.05, -0.05, 0.02], 0.5, 0.5, '#E3F5FF', { parent: P }));
  if (id === 'sponge') out.push(rect(`${name} body`, [0, 0.15, 0], 1.3, 0.85, '#FFD23F', { parent: P, rot: -8 }), rect(`${name} scrub`, [0, 0.62, 0.01], 1.3, 0.28, '#3CC86A', { parent: P, rot: -8 }),
    oval(`${name} hole 1`, [-0.35, 0.1, 0.02], 0.18, 0.14, '#E2AE18', { parent: P }), oval(`${name} hole 2`, [0.3, 0.25, 0.02], 0.14, 0.12, '#E2AE18', { parent: P }));
  if (id === 'brush') out.push(rect(`${name} handle`, [0.65, 0.9, 0], 0.3, 1.5, '#9A6B45', { parent: P, rot: 40 }), rect(`${name} head`, [0.05, 0.15, 0.01], 1.1, 0.45, '#6E7480', { parent: P, rot: 40 }),
    rect(`${name} bristles`, [-0.12, -0.05, 0.02], 1.1, 0.18, '#2B2B31', { parent: P, rot: 40 }));
  if (id === 'cloth') out.push(oval(`${name} fold 1`, [0, 0.1, 0], 1.3, 1.0, '#7FC8F8', { parent: P }), oval(`${name} fold 2`, [0.35, 0.4, 0.01], 0.9, 0.6, '#A8DBFB', { parent: P }), oval(`${name} fold 3`, [-0.3, 0.3, 0.02], 0.5, 0.35, '#5FB2EA', { parent: P }));
  return out;
}

function stage(p: Project): SceneObject[] {
  const out: SceneObject[] = [];
  // A wash bay: tiled wall, a floor with a drain, bubbles.
  out.push(rect('Wall', [0, 2, -5], 12, 24, BG, { about: 'The tiled wall of the wash bay.' }));
  for (let i = 0; i < 9; i++) out.push(rect('Wall tile line', [0, -2.6 + i * 1.3, -4.9], 12, 0.05, '#A9D8EA', { batch: true }));
  for (let i = 0; i < 7; i++) out.push(rect('Wall tile column', [-4.2 + i * 1.4, 2.6, -4.9], 0.05, 12, '#A9D8EA', { batch: true }));
  out.push(rect('Floor', [0, -6.9, -4.5], 12, 6, '#7FB3C8'), rect('Floor edge', [0, -3.95, -4.4], 12, 0.2, '#6A9DB2'));
  for (const [x, y, r] of [[-3.6, 6.4, 0.5], [3.4, 7.1, 0.35], [3.9, -2.9, 0.42], [-3.9, -3.2, 0.3], [2.9, 5.9, 0.22]] as Array<[number, number, number]>) out.push(oval('Bubble', [x, y, -4], r * 2, r * 2, '#E8F7FF'));
  // The dirt layers sit on this (the play script lays them over the object).
  const dirt = group('Dirt', [CLEAN_LAYOUT.obj[0], CLEAN_LAYOUT.obj[1], 1]);
  dirt.about = 'Holds the dirt layers (paintable masks) over the object; the Cleaning script rubs them away.';
  dirt.ignoreTaps = true;
  out.push(dirt);
  out.push(...artTemplates(p));
  // The tool bar.
  const bar = CLEAN_LAYOUT.bar;
  out.push(rect('Tool bar', [0, bar.y, 0.5], 8.7, 3.3, '#18435A'));
  TOOLS.forEach((t, i) => {
    const x = bar.xs[i];
    out.push(rect(`Tool tile ${i + 1}`, [x, bar.y, 0.6], bar.w, bar.h, '#FFFFFF', { about: `${t.name}: tap to pick it.` }), label(`Tool tile ${i + 1} name`, t.name, [x, bar.y - 1.02, 0.8], 0.5, INK));
    // 'Lv 2' on a dark plate in the corner, clear of the tool's picture.
    const lock = label(`Tool tile ${i + 1} lock`, '', [x - 0.42, bar.y + 1.14, 1.2], 0.54, '#FFFFFF');
    out.push(lock, rect(`Tool tile ${i + 1} lock plate`, [0, 0, -0.02], 1.12, 0.56, INK, { parent: lock.id }));
    out.push(...toolArt(t.id, `Tool icon ${t.id}`, [x - 0.15, bar.y - 0.3, 0.7], 0.78));
  });
  // The tool in the hand (shown at the finger while rubbing).
  for (const t of TOOLS) { const parts = toolArt(t.id, `Tool ${t.id}`, [0, -40, 3]); parts[0].visible = false; parts[0].about = `The ${t.name.toLowerCase()} at your finger.`; out.push(...parts); }
  const shine = rect('Shine bar', [-7, 1.35, 5], 0.9, 14, '#FFFFFF', { rot: -25, visible: false, about: 'The glint that sweeps over a finished object.' });
  out.push(shine);
  return out;
}

export function cleanShineProject(): Project {
  const p = newProject('Clean & Shine', '2d');
  p.example = 'cleanshine';
  p.scenes = [];
  p.assets = [];
  p.settings.ui = { theme: 'clean', primary: '#2F80ED', accent: '#FFD23F', text: '#18435A', panel: 'rgba(240,250,255,0.95)', radius: 16 };
  p.variables = [
    ...progressVariables(),
    newVariable('coins', 0, true), newVariable('bestTimes', '{}', true), newVariable('levelName', ''), newVariable('pct', 0), newVariable('timeLeft', 0),
    newVariable('stageLine', ''), newVariable('toolHint', ''), newVariable('resultTime', ''), newVariable('resultCoins', ''),
  ];
  const play = newScript('Cleaning', 'developer', CLEAN_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Clean by itself (title screen)', value: false }];
  play.steps = [
    'Spawn the level\'s object and lay its dirt over it as paintable masks, one layer per step (mud, grease, grime, algae, rust, dull film), the first step on top.',
    'Tap a tool in the bar (hose for mud, sponge for grease, grime and algae, brush for rust, cloth to polish). The tool shows at your finger.',
    'Rub: the dirt comes off in a soft circle where the tool passes (the wrong tool barely works and the right one is pointed out). The meter counts up with rising notes.',
    'At 96% a step is done: the rest wipes off with a sparkle and the next step starts. After the last one the object shines.',
    'Stars for the time (three under par), coins for the job; the clock running out ends the level.',
  ];
  const picker = levelSelectScript(CLEAN_LEVELS.length, 'Play');
  p.scripts = [play, picker];

  const hud = newScreen('Clean HUD', 'hud');
  hud.elements = [
    // One row on the dark strip, the meter and the step below it: the object keeps its room.
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', color: '#FFFFFF' }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'center', color: '#FFFFFF' }),
    pauseButton(),
    el({ type: 'text', text: '{pct}% clean', anchor: 'top', align: 'right', color: '#FFE08A' }),
    el({ type: 'bar', bind: 'pct', max: 100, anchor: 'top', color: '#4FB4FF' }),
    el({ type: 'text', text: `{stageLine}${' '.repeat(18)}`, anchor: 'top', align: 'center', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: '{toolHint}', anchor: 'bottom', color: '#FFFFFF' }),
  ];
  const pause = pauseOverlay('rgba(225,243,252,0.92)', 'Title', [el({ type: 'text', text: '{levelName}', anchor: 'center', color: INK })]);
  pause.elements.splice(pause.elements.length - 1, 0, el({ type: 'button', text: 'Levels', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Levels' })] }));
  const results = resultsScreen('rgba(225,243,252,0.94)', '#FFB300', '#B9CCD8', [
    el({ type: 'text', text: '{resultTime}', anchor: 'center', size: 'big', color: '#2F80ED' }),
    el({ type: 'text', text: '{resultCoins}', anchor: 'center', size: 'small', color: INK }),
  ]);
  results.elements.push(el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Title' })] }));
  const titleScreen = newScreen('Title screen', 'hud');
  titleScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'Clean', anchor: 'top', size: 'huge', color: '#2F80ED' }),
    el({ type: 'text', text: '& Shine', anchor: 'top', size: 'huge', color: INK }),
    el({ type: 'text', text: 'Pick the right tool and rub the dirt away: hose the mud, sponge the grease, brush the rust, polish till it sparkles.', anchor: 'bottom', size: 'small', color: INK }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {starsTotal} / 36 · {coins} coins', anchor: 'bottom', size: 'small', color: INK }),
  ];
  const levelsScreen = newScreen('Levels screen', 'hud');
  levelsScreen.elements = [
    el({ type: 'button', text: '‹ Back', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Title' })] }),
    el({ type: 'text', text: 'Jobs', anchor: 'top', align: 'center', size: 'big', color: INK }),
    el({ type: 'text', text: '★ {starsTotal}/36', anchor: 'top', align: 'right', color: '#B07A00' }),
    el({ type: 'text', text: 'Clean fast for three stars', anchor: 'bottom', size: 'small', color: INK }),
  ];
  p.screens = [hud, pause, results, titleScreen, levelsScreen];

  const scene = flat2d('Play', BG, 9.6, [0, 0], POST);
  scene.about = 'The wash bay: the Cleaning script spawns the level\'s object, lays the dirt masks on the Dirt group and rubs them where your finger goes.';
  scene.hud = [hud.id];
  const runner = group('Washer');
  runner.about = 'Runs the level: the Cleaning script.';
  runner.behaviours = [newBehaviour('script', play.id, play.name, { demo: false })];
  // A dark strip behind the texts at the top, so they and the empty meter can be read.
  const strip = rect('Top strip', [0, 14.75, -3.9], 40, 20, INK, { about: 'The dark strip behind the texts at the top.' });
  scene.objects.push(...stage(p), strip, runner);
  scene.rules = [saveRule(), rule('Save coins', 'progress', [when('varChanged', { name: 'coins' })], [act('save')], 'Coins are kept on the device.'), rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const title = flat2d('Title', BG, 9.6, [0, 0], POST);
  title.about = 'The title: the hose washes the family car by itself, over and over (Cleaning, demo).';
  title.hud = [titleScreen.id];
  const tRunner = group('Washer');
  tRunner.behaviours = [newBehaviour('script', play.id, play.name, { demo: true })];
  title.objects.push(...stage(p), tRunner);
  title.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  const levels = flat2d('Levels', BG, 8, [0, 0.4]);
  levels.about = 'Pick a job: twelve tiles with their stars; a job opens when the one before has a star.';
  levels.hud = [levelsScreen.id];
  const star = packImage(p, 'items-star'), empty = packImage(p, 'interface-empty-star'), lock = packImage(p, 'interface-lock');
  const grid = levelGrid({ count: CLEAN_LEVELS.length, cols: 3, cell: 2.05, tile: 1.8, top: 5.3, panel: { color: '#2F80ED' }, edge: '#FFFFFF', numberColor: '#FFFFFF', star, empty, lock });
  levels.objects.push(rect('Levels floor', [0, -7.4, -2], 12, 3, '#7FB3C8'), ...grid, levelSelectRunner(picker, CLEAN_LEVELS.length, 'Play'));
  levels.rules = [rule('Hello', 'scene', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [title, levels, scene];
  p.start = title.id;
  return p;
}
