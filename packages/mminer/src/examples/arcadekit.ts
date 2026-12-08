/**
 * Shared pieces of the round-3 level games (Wheel Rush, Beat Steps, Heart Maze): the level select
 * (tappable tiles with stars, locks and a best line, all ordinary scene objects run by one small
 * "Level picker" script), the pause and results screens, the saved progress format and small
 * builders for flat scenes, sprites and world text.
 *
 * Progress is one saved string variable, `progress`, holding JSON: { s: stars per level (0..3),
 * b: best line per level ("0:41.2", "A · 96%"), v: best raw value per level }. A level is open when
 * it is the first one or the one before it has at least one star. Each play script writes it with
 * the PROGRESS_JS helpers below; a rule saves whenever it changes.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newScene, newScreen, newVariable } from '../core/defaults';
import type { Action, Asset, Condition, PostSettings, Rule, Scene, SceneObject, Screen, ScreenElement, Variable, Vec3 } from '../core/schema';
import { libraryArt } from './library-art';

export const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, ...(words ? { words } : {}) });
export const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
export const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });
export const el = (e: Omit<ScreenElement, 'id'>): ScreenElement => ({ id: uid('e'), ...e });

/** Library images from the asset pack (public/library/pack), as project assets. */
export const PACK_ART = {
  heart: { file: 'pack/items-heart.webp', kind: 'image', bytes: 5438, name: 'Heart', meta: { width: 128, height: 111 } },
  ruby: { file: 'pack/items-ruby.webp', kind: 'image', bytes: 5496, name: 'Ruby', meta: { width: 128, height: 109 } },
  emerald: { file: 'pack/items-emerald.webp', kind: 'image', bytes: 7190, name: 'Emerald', meta: { width: 123, height: 128 } },
  star: { file: 'pack/items-star.webp', kind: 'image', bytes: 6576, name: 'Star', meta: { width: 128, height: 123 } },
  lock: { file: 'pack/interface-lock.webp', kind: 'image', bytes: 5742, name: 'Lock', meta: { width: 110, height: 128 } },
  lightning: { file: 'pack/items-lightning.webp', kind: 'image', bytes: 6042, name: 'Lightning', meta: { width: 95, height: 128 } },
  clock: { file: 'pack/items-clock.webp', kind: 'image', bytes: 9196, name: 'Clock', meta: { width: 119, height: 128 } },
  sparkle: { file: 'pack/space-sparkle.webp', kind: 'image', bytes: 7854, name: 'Sparkle', meta: { width: 116, height: 128 } },
  stone: { file: 'pack/tiles-stone-block.webp', kind: 'image', bytes: 5600, name: 'Stone block', meta: { width: 128, height: 128 } },
  key: { file: 'pack/items-key.webp', kind: 'image', bytes: 7646, name: 'Key', meta: { width: 119, height: 128 } },
} as const;

export function packArt(key: keyof typeof PACK_ART): Asset {
  const f = PACK_ART[key];
  return libraryArt({ ...f, meta: { ...f.meta } });
}

// ---------- small builders ----------

export interface QuadOpts { rot?: number; tags?: string[]; parent?: string | null; about?: string; batch?: boolean; asset?: string; visible?: boolean; ignoreTaps?: boolean; trigger?: boolean }

/** A flat sprite (a coloured quad, or an image when `asset` is set). */
export function quad(name: string, pos: Vec3, w: number, h: number, color: string, o: QuadOpts = {}): SceneObject {
  const q = newObject('sprite', name, pos);
  q.sprite = { color, width: w, height: h, ...(o.asset ? { asset: o.asset } : {}), ...(o.batch ? { batch: true } : {}) };
  q.physics = { ...defaultPhysics(o.trigger ? 'trigger' : 'none', 'box'), bounce: 0, lockZ: true, lockRotation: true };
  if (o.rot) q.rotation = [0, 0, o.rot];
  if (o.tags) q.tags = o.tags;
  if (o.parent !== undefined) q.parent = o.parent;
  if (o.about) q.about = o.about;
  if (o.visible === false) q.visible = false;
  if (o.ignoreTaps) q.ignoreTaps = true;
  return q;
}

/** World text (faces +z, the camera). */
export function words(name: string, text: string, pos: Vec3, size: number, color: string, parent?: string): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  if (parent) o.parent = parent;
  return o;
}

/** A 2D scene seen straight on by an orthographic camera, over a plain clear colour, no lights or floor. */
export function flatScene(name: string, bg: string, orthoHeight: number, post?: PostSettings): Scene {
  const s = newScene(name, '2d');
  s.look = 'flat';
  s.lookOverrides = { sky: bg, horizon: bg };
  s.gravity = 0;
  s.floorY = null;
  if (post) s.post = { ...post };
  s.transition = 'fade';
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 0, 10];
  cam.camera = { fov: 50, ortho: true, orthoHeight, near: 0.1, far: 60, clearColor: bg, main: true };
  s.objects = s.objects.filter((o) => o.kind !== 'light');
  return s;
}

// ---------- saved progress ----------

/** Variables every level game here declares. */
export function progressVariables(): Variable[] {
  return [
    newVariable('level', 1, true), newVariable('progress', '{}', true),
    newVariable('totalStars', 0), newVariable('maxStars', 0),
    newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
    newVariable('canNext', false), newVariable('won', false),
  ];
}

/**
 * Helpers pasted at the top of each play script: read the progress JSON, and record a finished
 * level (stars only go up; the best line and value change when `better` says the new run is better).
 */
export const PROGRESS_JS = `function readProgress(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("progress") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.s = Array.isArray(d.s) ? d.s : []; d.b = Array.isArray(d.b) ? d.b : []; d.v = Array.isArray(d.v) ? d.v : [];
  return d;
}
function recordLevel(game, level, stars, value, line, lowerIsBetter) {
  const d = readProgress(game);
  while (d.s.length < level) { d.s.push(0); d.b.push(""); d.v.push(null); }
  const old = d.v[level - 1];
  const better = stars > 0 && (old === null || old === undefined || (lowerIsBetter ? value < old : value > old));
  if (stars > (Number(d.s[level - 1]) || 0)) d.s[level - 1] = stars;
  if (better) { d.v[level - 1] = value; d.b[level - 1] = line; }
  game.set("progress", JSON.stringify(d));
  return better;
}
function starLine(n) { return ["☆☆☆", "★☆☆", "★★☆", "★★★"][Math.max(0, Math.min(3, n))]; }
`;

// ---------- level select ----------

export const LEVEL_PICKER_SOURCE = `// Level picker: colours the level tiles from the saved progress (stars, best line, locks) and
// starts the level you tap. Tiles are ordinary objects named "Level 1", "Level 2"... with
// "Level N stars", "Level N info" and "Level N lock" attached under them.
behaviour("Level picker", {
  settings: { count: 12, playScene: "Play", tileColor: "#FF5C8A", doneColor: "#FF8FB1", lockedColor: "#4A3B57", perfectColor: "#FFC93C" },
  start(me, game) {
    let d = null;
    try { d = JSON.parse(String(game.get("progress") || "{}")); } catch (e) { d = null; }
    const stars = (d && Array.isArray(d.s)) ? d.s : [], best = (d && Array.isArray(d.b)) ? d.b : [];
    // Open: the first level, and every level after one with at least a star.
    let open = 1;
    while (open < this.count && Number(stars[open - 1] || 0) > 0) open++;
    this.open = open; this.t = 0; this.busy = false;
    let total = 0;
    for (let i = 1; i <= this.count; i++) {
      const s = Math.max(0, Math.min(3, Number(stars[i - 1] || 0)));
      total += s;
      const tile = game.find("Level " + i);
      if (!tile) continue;
      const locked = i > open;
      tile.setColor(locked ? this.lockedColor : s >= 3 ? this.perfectColor : s > 0 ? this.doneColor : this.tileColor);
      const st = game.find("Level " + i + " stars");
      if (st) st.setText(locked ? "" : ["☆☆☆", "★☆☆", "★★☆", "★★★"][s]);
      const info = game.find("Level " + i + " info");
      if (info) info.setText(locked ? "" : (best[i - 1] || (i === open ? "Play!" : "")));
      const lock = game.find("Level " + i + " lock");
      if (lock) { if (locked) lock.show(); else lock.hide(); }
      // Tiles pop in one after another.
      const s0 = tile.scale;
      tile.setScale(0.01, 0.01, 1);
      game.wait(0.04 * i, () => game.tween(tile, { scale: s0 }, 0.35, { ease: "back" }));
    }
    game.set("totalStars", total);
    game.set("maxStars", this.count * 3);
    if (this.open > 1 && game.get("level") !== undefined) game.set("level", Math.min(this.open, Math.max(1, Number(game.get("level") || 1))));
  },
  update(me, game, dt) {
    // The next level to play nods now and then.
    this.t += dt;
    if (this.t > 1.6) {
      this.t = 0;
      const tile = game.find("Level " + this.open);
      if (tile && !this.busy) { const s = tile.scale; game.tween(tile, { scale: [s[0] * 1.07, s[1] * 1.07, 1] }, 0.12, { then: () => game.tween(tile, { scale: s }, 0.3, { ease: "back" }) }); }
    }
  },
  on: {
    tapAnywhere(me, game, tapped) {
      if (!tapped || this.busy) return;
      const m = /^Level (\\d+)/.exec(tapped.name);
      if (!m) return;
      const i = Number(m[1]);
      const tile = game.find("Level " + i);
      if (!tile) return;
      if (i > this.open) {
        tile.flash("#FFFFFF", 0.12);
        game.sound("fail", 0.4);
        game.popText("Locked", tile.position, { color: "#FFFFFF", size: 0.5 });
        game.vibrate(20);
        return;
      }
      this.busy = true;
      game.set("level", i);
      game.sound("select", 0.7);
      game.vibrate(12);
      tile.flash("#FFFFFF", 0.15);
      game.burst(tile.position, { color: this.perfectColor, color2: "#FFFFFF", count: 24, speed: 3, shape: "star" });
      const s = tile.scale;
      game.tween(tile, { scale: [s[0] * 1.15, s[1] * 1.15, 1] }, 0.12, { ease: "out" });
      game.wait(0.28, () => game.goToScene(this.playScene));
    },
  },
});
`;

export interface TileLook {
  /** Tile size and gap (metres). */
  w: number; h: number; gap: number; cols: number;
  /** Centre of the grid. */
  center: [number, number];
  edge: string; label: string; stars: string; info: string;
  labelSize: number; starsSize: number; infoSize: number;
  /** Where the parts sit inside a tile (y offsets from its centre). */
  labelY: number; starsY: number; infoY: number;
  /** A small subtitle under the name (song BPM, track type), optional. */
  sub?: { color: string; size: number; y: number };
}

/**
 * The tiles of a level select: "Level N" (the tile, tinted by the picker) with an outline behind it
 * and its label, stars, info line, lock (and optional subtitle) attached under it.
 */
export function levelTiles(labels: string[], look: TileLook, lockAsset: string, subs: string[] = []): SceneObject[] {
  const out: SceneObject[] = [];
  const rows = Math.ceil(labels.length / look.cols);
  labels.forEach((label, k) => {
    const i = k + 1;
    const col = k % look.cols, row = Math.floor(k / look.cols);
    const x = look.center[0] + (col - (look.cols - 1) / 2) * (look.w + look.gap);
    const y = look.center[1] + ((rows - 1) / 2 - row) * (look.h + look.gap);
    const tile = quad(`Level ${i}`, [x, y, 0], look.w, look.h, '#888888', { about: `Level ${i}: tap to play. The Level picker colours it and fills in its stars.` });
    out.push(tile);
    out.push(quad(`Level ${i} edge`, [0, 0, -0.02], look.w + 0.14, look.h + 0.14, look.edge, { parent: tile.id }));
    out.push(words(`Level ${i} label`, label, [0, look.labelY, 0.02], look.labelSize, look.label, tile.id));
    if (look.sub && subs[k]) out.push(words(`Level ${i} sub`, subs[k], [0, look.sub.y, 0.02], look.sub.size, look.sub.color, tile.id));
    out.push(words(`Level ${i} stars`, '☆☆☆', [0, look.starsY, 0.02], look.starsSize, look.stars, tile.id));
    out.push(words(`Level ${i} info`, '', [0, look.infoY, 0.02], look.infoSize, look.info, tile.id));
    const lock = quad(`Level ${i} lock`, [look.w * 0.34, -look.h * 0.24, 0.03], 0.55, 0.64, '#FFFFFF', { parent: tile.id, asset: lockAsset });
    out.push(lock);
  });
  return out;
}

// ---------- screens ----------

export interface ScreenColors { text: string; accent: string; dim: string; panel: string; gold: string }

/** The Levels screen: back to the menu, a title and the star count. */
export function levelsHud(title: string, c: ScreenColors): Screen {
  const s = newScreen('Levels HUD', 'hud');
  s.elements = [
    el({ type: 'button', text: '◀ Menu', anchor: 'top', align: 'left', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('goToScene', { scene: 'Menu' })] }),
    el({ type: 'text', text: title, anchor: 'top', align: 'center', size: 'big', color: c.text }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'top', align: 'right', color: c.gold }),
    el({ type: 'text', text: 'Tap a level · earn ★ to open the next', anchor: 'bottom', align: 'center', size: 'small', color: c.dim }),
  ];
  return s;
}

export function pauseScreen(c: ScreenColors, extra: ScreenElement[] = []): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: c.text }),
    ...extra,
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Levels', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Levels' })] }),
  ];
  return s;
}

/**
 * One results screen for winning and losing: the play script fills resultTitle, resultStars,
 * resultLine1/2 and canNext, then shows it. Next level only shows when there is one and it is open.
 */
export function resultsScreen(c: ScreenColors): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: c.text }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: c.gold, showWhen: { name: 'won', op: 'eq', value: true } }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: c.accent }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: c.dim }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Next level ▶', anchor: 'center', size: 'big', showWhen: { name: 'canNext', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('addVar', { name: 'level', value: 1 }), act('save'), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Retry', anchor: 'center', size: 'big', showWhen: { name: 'canNext', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Retry', anchor: 'center', style: 'ghost', showWhen: { name: 'canNext', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('restartScene')] }),
    el({ type: 'button', text: 'Levels', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Levels' })] }),
  ];
  return s;
}

/** Rules every play scene shares: progress saves the moment it changes. */
export function saveProgressRule(): Rule {
  return rule('Save progress', 'progress', [when('varChanged', { name: 'progress' })], [act('save')], 'Whenever a level result is recorded, the progress is saved on the device.');
}

/** A Levels scene: the tiles and a picker controller. */
export function levelsScene(bg: string, orthoHeight: number, post: PostSettings | undefined, tiles: SceneObject[], picker: { id: string; name: string }, settings: Record<string, string | number | boolean>, hudId: string, decor: SceneObject[] = []): Scene {
  const s = flatScene('Levels', bg, orthoHeight, post);
  s.about = 'The level select: one tile per level, coloured by the Level picker from the saved progress. Tap an open tile to play it.';
  const ctrl = newObject('group', 'Level picker', [0, 0, 0]);
  ctrl.about = 'Runs the level select (the Level picker script).';
  ctrl.behaviours = [newBehaviour('script', picker.id, picker.name, settings)];
  s.objects.push(...decor, ...tiles, ctrl);
  s.hud = [hudId];
  s.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];
  return s;
}
