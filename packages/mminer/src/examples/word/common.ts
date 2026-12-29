/**
 * Shared pieces of the "Word & brain" section games (Word Wheel, Five Letters, Quiz Duel, Number
 * Place, Brain Bits): flat tiles with a lip and a label (letter cells, keys, answer buttons), small
 * script helpers pasted into the play scripts (children of spawned copies, the day number, text
 * wrapping, pointer hit tests) and the camera framing all five share.
 *
 * Every play scene is a portrait 2D scene seen by an orthographic camera of half-height ORTHO: one
 * world unit is 50 px on a 390×844 screen, x runs from about -3.9 to 3.9 and y from -8.44 to 8.44.
 */
import type { SceneObject, Vec3 } from '../../core/schema';
import { quad, words } from '../arcadekit';

export { RNG_JS, disc, endlessPause, endlessResults, makeRng, shape, shuffled, startScreen, template } from '../merge/common';

/** Half the visible height in world units (portrait 390×844 → 7.8 × 16.88 units). */
export const ORTHO = 8.44;
/** Half the visible width on a 390×844 phone. */
export const HALF_W = 3.9;

export interface TileOpts { parent?: string; about?: string; lip?: string; noLip?: boolean; lipDrop?: number; textColor?: string; textY?: number; ignoreTaps?: boolean; visible?: boolean; tags?: string[] }

/**
 * A flat tile: a coloured quad with a darker lip under it and a centred label (world text, white so
 * setColor gives it any colour). Returns [tile, lip, label] ([tile, label] with noLip); both hang under the tile
 * as "<name> lip" and "<name> label", so a spawned copy of the tile brings both along.
 */
export function tile(name: string, pos: Vec3, w: number, h: number, color: string, label: string, labelSize: number, o: TileOpts = {}): SceneObject[] {
  const t = quad(name, pos, w, h, color, { parent: o.parent, about: o.about, ignoreTaps: o.ignoreTaps, visible: o.visible, tags: o.tags });
  const text = words(`${name} label`, label, [0, o.textY ?? 0, 0.02], labelSize, '#FFFFFF', t.id);
  if (o.noLip) return [t, text];
  const lip = quad(`${name} lip`, [0, -(o.lipDrop ?? 0.08), -0.01], w, h, o.lip ?? '#1B1F2E', { parent: t.id, ignoreTaps: true });
  return [t, lip, text];
}

/** World text that taps pass through (draw it white when a script recolours it with setColor). */
export function label(name: string, text: string, pos: Vec3, size: number, color: string, parent?: string): SceneObject {
  const o = words(name, text, pos, size, color, parent);
  o.ignoreTaps = true;
  return o;
}

/**
 * Pasted into play scripts: frameScene(game, width, top, bottom, above, below) frames the play scene below the HUD
 * texts. A feed moves the texts 64 px down (SAP.safeArea) but not the scene, so on a small phone they lay on the
 * board (2026-12-28).
 */
export const FRAME_JS = `// Puts the play scene under the texts over it, at any screen size: at least width across, and the world from
// y = top down to y = bottom, with above pixels left free at the top (a feed adds its own 64) and below at the bottom.
function frameScene(game, width, top, bottom, above, below) {
  const s = game.screen, cam = game.camera;
  if (!cam || !s || !(s.width > 0) || !(s.height > 0)) return;
  const over = above + (game.feed && game.feed.mode ? 64 : 0), room = s.height - over - below;
  const px = Math.max(8, Math.min(s.width / width, room / (top - bottom))), spare = room - (top - bottom) * px;
  game.fitWidth(s.width / px);
  cam.setPosition(0, top + (over + spare * 0.25 - s.height / 2) / px, 10);
}
`;

/**
 * Helpers pasted into play scripts:
 * - kid(game, root, part): the copy of a template's child ("Cell label 12" under "Cell 12"), or null
 *   (a headless test has no children);
 * - dayNumber(): days since 1 Jan 1970 in the player's own time zone (the daily word and session);
 * - wrapLines(text, perLine, maxLines): splits a sentence into lines of at most perLine characters;
 * - inBox(p, x, y, w, h): whether a world point lies in a box centred on (x, y);
 * - frameScene (FRAME_JS above).
 */
export const WORD_KIT_JS = `function kid(game, root, part) {
  if (!root || !root.name) return null;
  const n = root.name.slice(root.name.lastIndexOf(" ") + 1);
  return game.find(root.tpl + " " + part + " " + n);
}
function spawnTile(game, tpl, at) {
  const a = game.spawn(tpl, at);
  if (a) { a.tpl = tpl; a.label = kid(game, a, "label"); }
  return a;
}
function dayNumber() {
  const now = new Date();
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
}
function wrapLines(text, perLine, maxLines) {
  const out = [];
  let line = "";
  for (const w of String(text).split(" ")) {
    if (!line) line = w;
    else if ((line + " " + w).length <= perLine) line += " " + w;
    else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  while (out.length > maxLines) { const last = out.pop(); out[out.length - 1] += " " + last; }
  return out;
}
function inBox(p, x, y, w, h) { return !!p && Math.abs(p[0] - x) <= w / 2 && Math.abs(p[1] - y) <= h / 2; }
${FRAME_JS}`;

/** The same wrapping in TypeScript (tests check every question fits its card). */
export function wrapLines(text: string, perLine: number, maxLines: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (!line) line = w;
    else if ((line + ' ' + w).length <= perLine) line += ' ' + w;
    else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  while (out.length > maxLines) { const last = out.pop()!; out[out.length - 1] += ' ' + last; }
  return out;
}
