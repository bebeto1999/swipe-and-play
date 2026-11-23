/**
 * v1.2 step 5 (`credit0`), "the preview is the editor": what is under a finger on the editor's preview. The
 * editor (the host) asks the engine player over the bridge (`sap:hit {x, y, id}`, CSS pixels of the game's
 * canvas) and the player answers with `sap:event hit` ({@link HitAnswer}): the part of the game drawn there,
 * named by the template's MANIFEST (an asset slot, a manifest `parts` entry, a text slot, or an item of the
 * game's content), with the box it was drawn in, or nothing. Plain TS (no zod): the web bundle, the engine
 * and `@sap/templates` share it. Only the editor's preview asks; a feed card, a clip or a build never does.
 */

/** The `sap:event` name the player answers a hit test with. */
export const HIT_EVENT = 'hit';

/**
 * A tappable part of a game, in the manifest's words:
 * - `slot`: an image asset slot (`assetSlots[].id`: the runner, the backdrop, a goal...);
 * - `part`: a manifest `parts[].id`, a choice param drawn as a part of the scene (the runner's sky);
 * - `text`: a text slot (`textSlots[].id`: the title on the start card);
 * - `question`: a quiz question (`content.questions[index]`), `answer` the tapped answer's index in it;
 * - `scene`: a story scene (`content.scenes[index]`), `choice` the tapped choice's index in it.
 */
export type HitTarget =
  | { kind: 'slot'; id: string }
  | { kind: 'part'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'question'; index: number; answer?: number }
  | { kind: 'scene'; index: number; choice?: number };

export type HitKind = HitTarget['kind'];
export const HIT_KINDS: readonly HitKind[] = ['slot', 'part', 'text', 'question', 'scene'];

/** Where a part was drawn, in the canvas's CSS pixels. */
export interface HitBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The player's answer to `sap:hit {id}`: the part under the point (null: nothing to change there). */
export interface HitAnswer {
  id: number;
  target: HitTarget | null;
  box?: HitBox;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isIndex = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1000;
const isName = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(value);
const isOptionalIndex = (value: unknown): boolean => value === undefined || isIndex(value);

export function isHitTarget(value: unknown): value is HitTarget {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case 'slot':
    case 'part':
    case 'text':
      return isName(value.id);
    case 'question':
      return isIndex(value.index) && isOptionalIndex(value.answer);
    case 'scene':
      return isIndex(value.index) && isOptionalIndex(value.choice);
    default:
      return false;
  }
}

export function isHitBox(value: unknown): value is HitBox {
  return isRecord(value) && ['x', 'y', 'w', 'h'].every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]));
}

export function isHitAnswer(value: unknown): value is HitAnswer {
  if (!isRecord(value) || typeof value.id !== 'number' || !Number.isFinite(value.id)) return false;
  if (value.target !== null && !isHitTarget(value.target)) return false;
  return value.box === undefined || isHitBox(value.box);
}

/**
 * One string per tappable part, the same for a tap and for the editor's Parts row: `slot:runner`,
 * `part:sky`, `text:title`, `question:2`, `scene:0` (an answer or a choice opens its question or scene).
 */
export function hitKey(target: HitTarget): string {
  if (target.kind === 'question' || target.kind === 'scene') return `${target.kind}:${target.index}`;
  return `${target.kind}:${target.id}`;
}

/** Whether a point lies inside a box (edges included). */
export const inHitBox = (box: HitBox, x: number, y: number): boolean => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
