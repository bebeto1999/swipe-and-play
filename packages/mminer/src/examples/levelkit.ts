/**
 * Shared pieces for the level-based example games (Tunnel Glide, Sky Sweep, Follow Me): rule
 * helpers, a level-select grid built from ordinary sprites and world text, the "Level select"
 * script that fills it from the saved stars, and the pause / results overlays.
 *
 * Progress is one saved text variable, `medals`: one digit per level, the best stars earned there
 * ("3210" = three stars on level 1, two on 2, one on 3, none yet on 4). A level is open when the one
 * before it has at least one star. Scripts save by bumping `saveTick` (a rule saves when it changes).
 */
import { uid } from '../core/ids';
import { newBehaviour, newObject, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, Project, Rule, Screen, ScreenElement, SceneObject, Script, Vec3 } from '../core/schema';
import { PACK_ANIMS, PACK_IMAGES, packAnimAsset, packImageAsset } from '../library/pack';

export const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, ...(words ? { words } : {}) });
export const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
export const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });
export const el = (e: Omit<ScreenElement, 'id'>): ScreenElement => ({ id: uid('e'), ...e });

/** The project asset id of a pack image (added to the project the first time). */
export function packImage(p: Project, id: string): string {
  const im = PACK_IMAGES.find((x) => x.id === id);
  if (!im) throw new Error(`no pack image ${id}`);
  const { asset, added } = packImageAsset(p.assets, im);
  if (added) p.assets.push(asset);
  return asset.id;
}

/** The project asset id of a pack animation strip (added the first time). */
export function packAnim(p: Project, id: string): { asset: string; frames: number; fps: number; loop: boolean; w: number; h: number } {
  const an = PACK_ANIMS.find((x) => x.id === id);
  if (!an) throw new Error(`no pack animation ${id}`);
  const { asset, added } = packAnimAsset(p.assets, an);
  if (added) p.assets.push(asset);
  return { asset: asset.id, frames: an.frames, fps: an.fps, loop: an.loop, w: an.frameWidth, h: an.frameHeight };
}

/** Pack image aspect (width / height). */
export function packAspect(id: string): number {
  const im = PACK_IMAGES.find((x) => x.id === id);
  return im ? im.width / im.height : 1;
}

export function sprite(name: string, pos: Vec3, w: number, h: number, o: { color?: string; asset?: string; batch?: boolean; parent?: string; rot?: number; visible?: boolean; tags?: string[]; about?: string } = {}): SceneObject {
  const q = newObject('sprite', name, pos);
  q.sprite = { width: w, height: h, ...(o.color ? { color: o.color } : {}), ...(o.asset ? { asset: o.asset } : {}), ...(o.batch ? { batch: true } : {}) };
  if (o.parent) q.parent = o.parent;
  if (o.rot) q.rotation = [0, 0, o.rot];
  if (o.visible === false) q.visible = false;
  if (o.tags) q.tags = o.tags;
  if (o.about) q.about = o.about;
  return q;
}

export function words(name: string, text: string, pos: Vec3, size: number, color: string, parent?: string): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  if (parent) o.parent = parent;
  return o;
}

// ---------- progress ----------

/** Variables every level game here keeps (game-specific ones are added by each game). */
export function progressVariables(): ReturnType<typeof newVariable>[] {
  return [
    newVariable('level', 1, true), newVariable('medals', '', true), newVariable('starsTotal', 0),
    newVariable('stars', 0), newVariable('won', false), newVariable('canNext', false),
    newVariable('resultTitle', ''), newVariable('saveTick', 0),
  ];
}

/** JavaScript shared by the game scripts: write the stars of a level into `medals` and save. */
export const MEDALS_JS = `// ---- progress: one digit per level in the saved "medals" text ----
function starsOf(game, level) { return Number(String(game.get("medals") || "")[level - 1] || 0); }
function recordStars(game, level, stars, count) {
  let m = String(game.get("medals") || "");
  while (m.length < count) m += "0";
  const old = Number(m[level - 1] || 0);
  if (stars > old) m = m.slice(0, level - 1) + stars + m.slice(level);
  game.set("medals", m);
  saveNow(game);
  return old;
}
function saveNow(game) { game.set("saveTick", Number(game.get("saveTick") || 0) + 1); }
`;

/** The rule that saves progress whenever a script bumps saveTick. */
export const saveRule = (): Rule => rule('Save progress', 'progress', [when('varChanged', { name: 'saveTick' })], [act('save')], 'Whenever the game script says so, save the stars and best scores on the device.');

// ---------- the level-select grid ----------

export const LEVEL_SELECT_SOURCE = `// Level select: fills the grid of level tiles from the saved stars. A level is open when the level
// before it has at least one star. Tap an open tile to play it; a locked one wobbles.
behaviour("Level select", {
  settings: { count: 6, playScene: "Play" },
  start(me, game) {
    const m = String(game.get("medals") || "");
    let total = 0;
    this.open = [];
    for (let i = 1; i <= this.count; i++) {
      const stars = Number(m[i - 1] || 0);
      total += stars;
      const open = i === 1 || Number(m[i - 2] || 0) > 0;
      this.open[i] = open;
      const tile = game.find("Tile " + i);
      if (!tile) continue;
      for (let k = 1; k <= 3; k++) {
        const s = game.find("Tile " + i + " star " + k), e = game.find("Tile " + i + " slot " + k);
        if (s) { if (open && stars >= k) s.show(); else s.hide(); }
        if (e) { if (open) e.show(); else e.hide(); }
      }
      const lock = game.find("Tile " + i + " lock"), num = game.find("Tile " + i + " number");
      if (lock) { if (open) lock.hide(); else lock.show(); }
      if (num) { if (open) num.show(); else num.hide(); }
      // A locked tile keeps only its lock; its name hides and its outline dims.
      const label = game.find("Tile " + i + " name"), edge = game.find("Tile " + i + " edge");
      if (label && !open) label.hide();
      if (edge && !open) edge.setOpacity(0.3);
      // Pop in one after another.
      const s0 = tile.scale;
      tile.setScale(0.01, 0.01, 1);
      game.wait(0.05 + i * 0.045, () => game.tween(tile, { scale: s0 }, 0.35, { ease: "back" }));
    }
    game.set("starsTotal", total);
  },
  on: {
    tapAnywhere(me, game, tapped) {
      const hit = tapped && /^Tile (\\d+)/.exec(tapped.name);
      if (!hit || this.going) return;
      const n = Number(hit[1]);
      const tile = game.find("Tile " + n);
      if (!tile) return;
      if (!this.open[n]) {
        game.sound("fail", 0.4); game.vibrate(20);
        const p = tile.position;
        game.tween(tile, { position: [p[0] + 0.12, p[1], p[2]] }, 0.05, { then: () => game.tween(tile, { position: p }, 0.25, { ease: "elastic" }) });
        game.popText("Earn a star on level " + (n - 1), [p[0], p[1] + 1.1, 1], { color: "#FFFFFF", size: 0.42 });
        return;
      }
      this.going = true;
      game.set("level", n);
      game.sound("select", 0.7); game.vibrate(12);
      const s0 = tile.scale;
      game.tween(tile, { scale: [s0[0] * 1.15, s0[1] * 1.15, 1] }, 0.12, { ease: "out", then: () => game.goToScene(this.playScene) });
      game.burst([tile.x, tile.y, 1], { color: "#FFFFFF", color2: "#FFE066", count: 18, speed: 3, shape: "star", gravity: 0 });
    },
  },
});
`;

export function levelSelectScript(count: number, playScene: string): Script {
  const s = newScript('Level select', 'developer', LEVEL_SELECT_SOURCE);
  s.steps = [
    'Read the saved stars (one digit per level) and show each tile\'s stars; levels after one without a star are locked.',
    'Tiles pop in one after another.',
    'Tap an open tile: remember the level and start the play scene. A locked tile wobbles and says what to do.',
  ];
  s.settings = [
    { key: 'count', label: 'Levels', value: count, min: 1, max: 30, step: 1 },
    { key: 'playScene', label: 'Play scene', value: playScene },
  ];
  return s;
}

export interface LevelGridOpts {
  count: number;
  cols: number;
  /** Distance between tile centres (m). */
  cell: number;
  /** Tile width / height (m). */
  tile: number;
  /** y of the top row's centre. */
  top: number;
  panel: { color?: string; asset?: string };
  /** A slightly larger coloured quad behind each tile (an outline); none when missing. */
  edge?: string;
  numberColor: string;
  star: string; empty: string; lock: string;
}

/** The tiles: "Tile n" with "Tile n number", three "Tile n star k" over "Tile n slot k", and "Tile n lock" attached. */
export function levelGrid(o: LevelGridOpts): SceneObject[] {
  const out: SceneObject[] = [];
  const rows = Math.ceil(o.count / o.cols);
  for (let i = 0; i < o.count; i++) {
    const r = Math.floor(i / o.cols), c = i % o.cols;
    const inRow = r === rows - 1 ? o.count - r * o.cols : o.cols;
    const x = (c - (inRow - 1) / 2) * o.cell, y = o.top - r * o.cell * 1.05;
    const n = i + 1;
    const tile = sprite(`Tile ${n}`, [x, y, 0], o.tile, o.tile, { ...o.panel, about: `Level ${n}: tap to play.` });
    out.push(tile);
    if (o.edge) out.push(sprite(`Tile ${n} edge`, [0, 0, -0.01], o.tile + 0.1, o.tile + 0.1, { color: o.edge, parent: tile.id }));
    out.push(words(`Tile ${n} number`, String(n), [0, o.tile * 0.12, 0.02], o.tile * 0.36, o.numberColor, tile.id));
    const ss = o.tile * 0.24;
    for (let k = 1; k <= 3; k++) {
      const sx = (k - 2) * ss * 1.1, sy = -o.tile * 0.27 + (k === 2 ? ss * 0.12 : 0);
      out.push(sprite(`Tile ${n} slot ${k}`, [sx, sy, 0.02], ss, ss, { asset: o.empty, parent: tile.id, batch: true }));
      out.push(sprite(`Tile ${n} star ${k}`, [sx, sy, 0.03], ss * 1.05, ss * 1.05, { asset: o.star, parent: tile.id, batch: true }));
    }
    out.push(sprite(`Tile ${n} lock`, [0, 0, 0.04], o.tile * 0.42, o.tile * 0.42 * 1.16, { asset: o.lock, parent: tile.id, visible: false }));
  }
  return out;
}

/** The object that runs the level-select script (an empty group). */
export function levelSelectRunner(script: Script, count: number, playScene: string): SceneObject {
  const g = newObject('group', 'Level picker', [0, 0, 0]);
  g.about = 'Runs the Level select script: fills the tiles from the saved stars and starts a level on tap.';
  g.behaviours = [newBehaviour('script', script.id, script.name, { count, playScene })];
  return g;
}

// ---------- overlays ----------

/** Rows of stars picked by "Show when" on the stars variable. */
export function starRows(color: string, off: string, size: ScreenElement['size'] = 'huge'): ScreenElement[] {
  return ['☆ ☆ ☆', '★ ☆ ☆', '★ ★ ☆', '★ ★ ★'].map((row, n) => el({ type: 'text', text: row, anchor: 'center', size, color: n ? color : off, showWhen: { name: 'stars', op: 'eq', value: n } }));
}

export function pauseScreen(bg: string, lines: ScreenElement[] = []): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = bg;
  s.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge' }),
    ...lines,
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Levels', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Levels' })] }),
  ];
  return s;
}

/**
 * One results overlay for winning and losing: "Show when" picks the parts. The game script sets
 * resultTitle, won, stars and canNext (won and not the last level), then shows it.
 */
export function resultsScreen(bg: string, starOn: string, starOff: string, lines: ScreenElement[]): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = bg;
  const won = { name: 'won', op: 'eq', value: true } as const;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'big' }),
    ...starRows(starOn, starOff),
    ...lines,
    el({ type: 'button', text: 'Next level', anchor: 'center', size: 'big', showWhen: { name: 'canNext', op: 'eq', value: true }, actions: [act('hideScreen', { screen: 'Results' }), act('addVar', { name: 'level', value: 1 }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Try again', anchor: 'center', size: 'big', showWhen: { name: 'won', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Replay', anchor: 'center', style: 'ghost', showWhen: won, actions: [act('hideScreen', { screen: 'Results' }), act('restartScene')] }),
    el({ type: 'button', text: 'Levels', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Levels' })] }),
  ];
  return s;
}

/** An animated pack sprite: clips from pack animation strips, the first one plays at the start. */
export function animSprite(p: Project, name: string, pos: Vec3, height: number, clips: Array<{ name: string; anim: string }>, o: { batch?: boolean; visible?: boolean; tags?: string[]; about?: string; parent?: string } = {}): SceneObject {
  const made = clips.map((c) => ({ c, a: packAnim(p, c.anim) }));
  const first = made[0].a;
  const q = newObject('sprite', name, pos);
  q.sprite = {
    asset: first.asset, color: '#FFFFFF', width: Math.round((first.w / first.h) * height * 100) / 100, height, frames: first.frames, fps: first.fps,
    clips: made.map(({ c, a }) => ({ name: c.name, asset: a.asset, frames: a.frames, fps: a.fps, ...(a.loop ? {} : { loop: false }) })),
  };
  if (o.visible === false) q.visible = false;
  if (o.tags) q.tags = o.tags;
  if (o.about) q.about = o.about;
  if (o.parent) q.parent = o.parent;
  return q;
}
