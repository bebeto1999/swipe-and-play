import { ART_SLOTS, type ArtSlotKind } from './spec';

/**
 * The prompt rules of the art spec (v2.0 step 6, written for step 8's Higgsfield sheets; no model is called here). A
 * sheet is a 4 by 4 grid of sixteen sprites of one pack on one flat key colour; every sheet prompt carries the FIXED
 * style string, the pack's palette and the negative terms, so every sheet comes out lighting-ready (flat or cel, no
 * baked light) and the checker (`checkFrame`) has nothing to refuse. `docs/engine-v2/art-spec.md` "Prompt rules for
 * step 8" says how a sheet is cut and keyed into an atlas.
 */

/** A sheet's grid: 4 by 4 cells. */
export const SHEET_GRID = 4;

/** The fixed style string: word for word in every sheet prompt of every pack (only the palette and the subjects change). */
export const SHEET_STYLE =
  'flat 2D game sprites, cel-shaded vector illustration, bold even dark outline of the same thickness all round, ' +
  'solid flat fills, at most one hard-edged shade tone per material, no gradients, no highlights, no shadows, ' +
  'evenly lit from the front with no light direction, crisp clean edges, each sprite centred in its cell with a clear margin, ' +
  'nothing touching or crossing the grid lines, a 4 by 4 grid of 16 separate sprites';

/** The negative terms: what a sheet must not have (the baked light the checker refuses, and what a cut cannot use). */
export const SHEET_NEGATIVE = [
  'gradient',
  'soft shading',
  'airbrush',
  '3D render',
  'realistic lighting',
  'light direction',
  'specular highlight',
  'shine',
  'glossy',
  'reflection',
  'rim light',
  'glow',
  'bloom',
  'lens flare',
  'drop shadow',
  'cast shadow',
  'contact shadow',
  'ground shadow',
  'ambient occlusion',
  'vignette',
  'texture',
  'noise',
  'grain',
  'painterly',
  'watercolor',
  'background scenery',
  'text',
  'letters',
  'watermark',
  'logo',
  'signature',
  'border',
  'frame',
] as const;

/** The key colours a sheet's background may be, in order of preference (the first far enough from every palette colour wins). */
export const KEY_COLOURS = ['#ff00ff', '#00ff00', '#00ffff'] as const;
/** How far (the largest channel difference) the key must stay from every palette colour, so keying never eats the art. */
export const KEY_DISTANCE_MIN = 96;

const channels = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const distance = (a: string, b: string) => {
  const [p, q] = [channels(a), channels(b)];
  return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]));
};

/** The sheet's background for a palette: the first key colour at least `KEY_DISTANCE_MIN` from all of it, or null (choose another palette). */
export function keyColourFor(palette: ReadonlyArray<string>): string | null {
  return KEY_COLOURS.find((key) => palette.every((colour) => distance(colour, key) >= KEY_DISTANCE_MIN)) ?? null;
}

export interface SheetRequest {
  /** The pack's theme in a few words ("a sunny meadow"). */
  theme: string;
  /** The pack's palette (`#rrggbb`). */
  palette: ReadonlyArray<string>;
  /** What the sixteen cells hold, in reading order (fewer leave the rest of the grid empty on the key colour). */
  subjects: ReadonlyArray<string>;
  /**
   * The kind of slot the sheet fills: it sets the view ("side view" for the things, "front view" for UI bits).
   * `mixed` (v2.0 step 8): a pack's anchor sheet holds the hero's poses, the enemies, props, tiles and scenery at once.
   */
  kind: ArtSlotKind | 'mixed';
  /** The pack's style-anchor sheet goes with the prompt as the reference image (step 8: every sheet after the anchor). */
  reference?: boolean;
}

/** The view words of a mixed sheet (step 8's anchor: every kind of thing on one sheet). */
export const MIXED_VIEW = 'characters and things in side view facing right, tiles as square blocks that join edge to edge, scenery pieces standing on a flat base';
/** Said of a sheet made with the pack's anchor as its reference image (v2.0 step 8). */
export const SHEET_REFERENCE_WORDS = 'Draw in exactly the style of the reference sheet: the same outline weight, the same flat colours, the same proportions and faces';
/** Said of every sheet after the key colour (v2.0 step 8): a model asked for "a 4 by 4 grid" may draw the grid. */
export const SHEET_GRID_WORDS = 'The grid is invisible: no lines, borders or frames between the cells';

/** The whole prompt of one sheet, and its negative terms: the style string word for word, the palette, the key colour. */
export function sheetPrompt(request: SheetRequest): { prompt: string; negative: string; key: string } {
  const key = keyColourFor(request.palette);
  if (!key) throw new Error('every key colour is too near the palette: choose a palette without magenta, green and cyan');
  if (request.subjects.length < 1 || request.subjects.length > SHEET_GRID * SHEET_GRID) throw new Error(`a sheet holds 1 to ${SHEET_GRID * SHEET_GRID} subjects`);
  const view = request.kind === 'mixed' ? MIXED_VIEW : request.kind === 'ui' ? 'front view, simple icon shapes' : request.kind === 'tile' ? 'side view, square blocks that join edge to edge' : 'side view, facing right';
  const cells = request.subjects.map((subject, i) => `${i + 1}. ${subject}`).join('; ');
  const cut = request.kind === 'mixed' ? 'Each cell is cut out on its own as one sprite.' : `Each cell is cut out as one ${ART_SLOTS[request.kind].label.toLowerCase()} of ${ART_SLOTS[request.kind].w} by ${ART_SLOTS[request.kind].h} pixels.`;
  const prompt =
    `${SHEET_STYLE}. Theme: ${request.theme}. ${view}. ${request.reference ? `${SHEET_REFERENCE_WORDS}. ` : ''}Use only these colours: ${request.palette.join(', ')}. ` +
    `Solid flat ${key} background everywhere around the sprites (no other use of that colour). ${SHEET_GRID_WORDS}. ` +
    `Cells in reading order: ${cells}. ${cut}`;
  return { prompt, negative: SHEET_NEGATIVE.join(', '), key };
}

/**
 * One text for a model without a negative field (v2.0 step 8: Higgsfield's `gpt_image_2_6` takes a prompt only): the
 * sheet's prompt, then "Do not draw:" and the negative terms, word for word.
 */
export function sheetPromptText(request: SheetRequest): { text: string; key: string } {
  const { prompt, negative, key } = sheetPrompt(request);
  return { text: `${prompt} Do not draw: ${negative}.`, key };
}
