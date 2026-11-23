import { DRAWING_PALETTE, HOUSE_HANDLE, HOUSE_NAME, TRANSPARENT, blankDrawing, type DrawingPixels } from '@sap/shared';
import type { GameDefinition } from './definitions';

/**
 * A drawing in the pixel tool's own terms (v1.2 step 6, `crdraw0`): rows of one character a pixel, `.` see-through,
 * every other character a colour of the asset library's palette (`@sap/shared` `DRAWING_PALETTE`). The catalog form
 * turns it into the tool's PNG (`encodeDrawing`, the same code as the editor's "Use this drawing"), a game asset at
 * `/catalog/assets/<id>/<slot>.png`, and a pixel-exact SVG of rects for the poster.
 */
export interface PixelArt {
  rows: readonly string[];
  colours: Readonly<Record<string, string>>;
}

/** The art as the tool's pixels (throws on a ragged grid, a colour off the palette or a letter without a colour). */
export function pixelsOfArt(art: PixelArt): DrawingPixels {
  const size = art.rows.length;
  const drawing = blankDrawing(size);
  art.rows.forEach((row, y) => {
    if (row.length !== size) throw new Error(`pixel art: row ${y} has ${row.length} pixels, not ${size}`);
    [...row].forEach((c, x) => {
      if (c === '.') return;
      const colour = art.colours[c];
      const index = colour ? DRAWING_PALETTE.indexOf(colour) : -1;
      if (index < 0) throw new Error(`pixel art: "${c}" at ${x},${y} is not a library palette colour`);
      drawing.pixels[y * size + x] = index;
    });
  });
  return drawing;
}

/** The drawing as an SVG of rects (one per run of a colour in a row), crisp at any size: the poster's sprite. */
export function drawingSvg(drawing: DrawingPixels): string {
  const rects: string[] = [];
  for (let y = 0; y < drawing.height; y += 1) {
    let x = 0;
    while (x < drawing.width) {
      const index = drawing.pixels[y * drawing.width + x] ?? TRANSPARENT;
      let run = 1;
      while (x + run < drawing.width && drawing.pixels[y * drawing.width + x + run] === index) run += 1;
      if (index !== TRANSPARENT) rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${DRAWING_PALETTE[index]}"/>`);
      x += run;
    }
  }
  // The crisp edges ride on a group, so they survive when the poster nests the sprite's body.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${drawing.width} ${drawing.height}" width="${drawing.width}" height="${drawing.height}"><g shape-rendering="crispEdges">${rects.join('')}</g></svg>\n`;
}

/**
 * Pixel Pup: a runner whose runner is a 32 by 32 drawing made in the editor's pixel tool (the desert look's
 * colours: tan and brown fur, a cream belly and muzzle, a dark brown outline, a pink tongue and collar with a gold
 * tag), on the jungle library's crates, coins and ground at dusk. Credited to the house account like every catalog game;
 * `definitions.ts` lists it after the level painter's game, before `pop-parade` and `rope-drop`.
 */
export const PIXEL_PUP_ART: PixelArt = {
  colours: { K: '#3a200e', T: '#c98a3e', B: '#d9713a', C: '#fff3df', P: '#ff5d8f', G: '#ffd166' },
  rows: [
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
    '....................KK..........',
    '...................KBBKKKK......',
    '...................KBBBTTTKK....',
    '...................KBBBTTTTTK...',
    '..K................KBBBTKKTTK...',
    '.K.................KBBBTKCTTK...',
    '.K................KBBBTTTTTTCKK.',
    '..K......KKKKKKKKKPPBBTTTTCCCCKK',
    '..KK...KKTTTTTTTTTPPTTTTTCCCCCCK',
    '...KK.KTTTTTTTTTTTPPTTTTTTCCCKK.',
    '...KKKTTTTTTTTTTTTPPTTTTTTKPP...',
    '.....KTTTTTTTTTTTTPPTTTKKK.PK...',
    '.....KTTTTTTTTTTTTPPTTK.........',
    '.....KTTCCCCCCCCCCGGTTK.........',
    '......KCCCCCCCCCCCCCTK..........',
    '......KTKCCCCCCCCCCTKBK.........',
    '......KK.KTCKKKKKKTK.KK.........',
    '......KK..KK......KK.KK.........',
    '......KK..KK......KK.KK.........',
    '......KK..KK......KK.KK.........',
    '......KK..KK......KK.KK.........',
    '......KK.............KK.........',
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
  ],
};

export const DRAWN_DEFINITIONS: ReadonlyArray<GameDefinition> = [
  {
    id: 'pixel-pup',
    template: 'runner',
    title: 'Pixel Pup',
    creator: HOUSE_NAME,
    creatorHandle: HOUSE_HANDLE,
    tags: ['silly', 'quick-reflex'],
    length: 'short',
    params: { speed: 5.5, gravity: 1, coins: true, theme: 'dusk' },
    texts: { title: 'Pixel Pup', gameover: 'Good try, pup!' },
    levels: [
      { pattern: 'flat', seed: 1801 },
      { pattern: 'gaps', seed: 1802 },
    ],
    palette: { bg: '#c9f29b', bg2: '#4caf50', primary: '#c98a3e', secondary: '#2a7d33', accent: '#ffd166', ink: '#0f2a12' },
    look: 'jungle',
    sound: 'bubble',
    drawings: { runner: PIXEL_PUP_ART },
    preview: { clip: 'preview.webm', seconds: 7 },
  },
];
