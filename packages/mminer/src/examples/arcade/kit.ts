/**
 * Shared pieces of the arcade section (Helix Fall, Stack Tower, Hop Road, Paint Grab, Snake Arena):
 * primitive and sprite builders, the start / pause / results screens of an endless game (score, best,
 * medal stars, Play again, Menu) and the script helpers that record a finished run.
 *
 * Level games here use the level select, progress format and screens of ../arcadekit.ts.
 */
import { newObject, newScreen, newVariable } from '../../core/defaults';
import type { PrimitiveShape, Rule, Screen, ScreenElement, SceneObject, Variable, Vec3 } from '../../core/schema';
import { act, el, rule, when, type ScreenColors } from '../arcadekit';

export interface PrimOpts { emissive?: string; gloss?: number; unlit?: boolean; shadows?: boolean; receive?: boolean; batch?: boolean; opacity?: number }

/** A primitive shape with no physics (the play scripts move everything themselves). */
export function prim(name: string, shape: PrimitiveShape, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  b.render = {
    primitive: shape,
    material: {
      color, gloss: o.gloss ?? 0.35,
      ...(o.emissive ? { emissive: o.emissive } : {}), ...(o.unlit ? { unlit: true } : {}), ...(o.opacity !== undefined ? { opacity: o.opacity } : {}),
    },
    castShadows: o.shadows ?? false, receiveShadows: o.receive ?? true, ...(o.batch ? { batch: true } : {}),
  };
  b.physics = undefined;
  return b;
}

export function group(name: string, pos: Vec3 = [0, 0, 0], about?: string): SceneObject {
  const g = newObject('group', name, pos);
  if (about) g.about = about;
  return g;
}

/** Puts an object under a parent (its position becomes local). */
export function child<T extends SceneObject>(o: T, parent: SceneObject): T { o.parent = parent.id; return o; }

/** A hidden template far below the scene, spawned by a script. */
export function hidden<T extends SceneObject>(o: T, about: string): T {
  o.visible = false;
  o.position = [0, -60, 0];
  o.about = `Template: ${about}`;
  o.ignoreTaps = true;
  return o;
}

/** Text in the world (faces the camera's default direction, +z). */
export function label(name: string, text: string, pos: Vec3, size: number, color: string, parent?: SceneObject): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  if (parent) o.parent = parent.id;
  return o;
}

// ---------- endless games: variables, screens, rules ----------

/** Variables every endless game here declares (plus its own). */
export function endlessVariables(): Variable[] {
  return [
    newVariable('score', 0), newVariable('best', 0, true), newVariable('newBest', false),
    newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('medal', ''), newVariable('resultLine', ''),
    newVariable('playing', false),
  ];
}

/**
 * Pasted into an endless game's script: records a finished run (best score, medal stars from three
 * score marks) and fills the results screen's variables.
 */
export const ENDLESS_JS = `function finishRun(game, score, marks, title, line) {
  const best = Number(game.get("best") || 0);
  const isBest = score > best;
  if (isBest) game.set("best", score);
  const stars = score >= marks[2] ? 3 : score >= marks[1] ? 2 : score >= marks[0] ? 1 : 0;
  game.set("score", score);
  game.set("newBest", isBest);
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  game.set("medal", ["No medal yet · bronze at " + marks[0], "Bronze medal", "Silver medal", "Gold medal"][stars]);
  game.set("resultTitle", isBest && score > 0 ? "New best!" : title);
  game.set("resultLine", line || "");
  game.set("playing", false);
  return { stars, isBest };
}
`;

/** The rule that saves the best score the moment it changes. */
export function saveBestRule(extra: string[] = []): Rule[] {
  return [
    rule('Save the best', 'progress', [when('varChanged', { name: 'best' })], [act('save')], 'A new best score is saved on the device.'),
    ...extra.map((name) => rule(`Save ${name}`, 'progress', [when('varChanged', { name })], [act('save')], `${name} is saved on the device.`)),
  ];
}

export interface MenuText {
  title: string[];
  tagline: string;
  how: string[];
  play: string;
  playScene: string;
  footer?: string;
}

/** A start screen: title, tagline, how to play, a big Play button and a footer line (best score). */
export function menuScreen(m: MenuText, c: ScreenColors): Screen {
  const s = newScreen('Menu screen', 'hud');
  s.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    ...m.title.map((t, i) => el({ type: 'text', text: t, anchor: 'top', size: 'huge', color: i % 2 ? c.accent : c.text })),
    el({ type: 'text', text: m.tagline, anchor: 'top', color: c.dim }),
    ...m.how.map((t) => el({ type: 'text', text: t, anchor: 'bottom', size: 'small', color: c.dim })),
    el({ type: 'spacer', anchor: 'bottom' }),
    el({ type: 'button', text: m.play, anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: m.playScene })] }),
    ...(m.footer ? [el({ type: 'text', text: m.footer, anchor: 'bottom', size: 'small', color: c.gold })] : []),
  ];
  return s;
}

/** Pause for an endless game: Resume, Restart, Menu. */
export function endlessPause(c: ScreenColors, extra: ScreenElement[] = [], menuScene = 'Menu'): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: 'Paused', anchor: 'center', size: 'huge', color: c.text }),
    ...extra,
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: menuScene })] }),
  ];
  return s;
}

/** Results of an endless run: title, the score, best, medal stars, Play again and Menu. */
export function endlessResults(c: ScreenColors, scoreWord: string, extra: ScreenElement[] = [], menuScene = 'Menu'): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'big', color: c.text }),
    el({ type: 'text', text: '{score}', anchor: 'center', size: 'huge', color: c.accent }),
    el({ type: 'text', text: scoreWord, anchor: 'center', size: 'small', color: c.dim }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: c.gold }),
    el({ type: 'text', text: '{medal}', anchor: 'center', size: 'small', color: c.gold }),
    el({ type: 'text', text: 'Best {best}', anchor: 'center', color: c.text }),
    el({ type: 'text', text: '{resultLine}', anchor: 'center', size: 'small', color: c.dim }),
    ...extra,
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Play again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: menuScene })] }),
  ];
  return s;
}

/** A pause button for the top-right of a HUD. */
export function pauseButton(): ScreenElement {
  return el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] });
}

/** HSL (degrees, 0..1, 0..1) to "#RRGGBB" (the same formula the scripts use, see HSL_JS). */
export function hsl(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`.toUpperCase();
}

export const HSL_JS = `function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
  return ("#" + to(f(0)) + to(f(8)) + to(f(4))).toUpperCase();
}
`;

/** A seeded random number generator for level layouts (same numbers every time). */
export const RNG_JS = `function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
`;
