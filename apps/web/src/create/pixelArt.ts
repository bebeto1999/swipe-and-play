import { DRAWING_LOOKS, DRAWING_PALETTE, TRANSPARENT, blankDrawing, type DrawingPixels } from '@sap/shared';

/**
 * v1.2 step 6 (`crdraw0`), the pixel tool's model: pure, so every tool is unit-tested without a canvas. A drawing
 * is `@sap/shared` `DrawingPixels` (a square of palette indexes, `TRANSPARENT` for see-through); every operation
 * returns a NEW drawing (or the same object when nothing changed), so the history keeps snapshots.
 *
 * Tools: the pencil paints a cell (a drag paints the line between two samples, so a fast finger leaves no gaps),
 * the eraser is the pencil with see-through, fill floods the 4-connected region of one colour. Mirror paints the
 * cell reflected across the vertical middle too (fill floods from the reflected cell as well). Clear, a size
 * change (nearest neighbour), and one history (`PIXEL_HISTORY_MAX` steps) with whole strokes as single steps.
 */
export const PIXEL_TOOLS = ['pencil', 'eraser', 'fill'] as const;
export type PixelTool = (typeof PIXEL_TOOLS)[number];
export const PIXEL_HISTORY_MAX = 50;

export interface Cell {
  x: number;
  y: number;
}

const inside = (d: DrawingPixels, x: number, y: number): boolean => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < d.width && y < d.height;
const copy = (d: DrawingPixels): DrawingPixels => ({ width: d.width, height: d.height, pixels: new Int16Array(d.pixels) });

/** The cell mirrored across the vertical middle line. */
export const mirrorCell = (d: Pick<DrawingPixels, 'width'>, cell: Cell): Cell => ({ x: d.width - 1 - cell.x, y: cell.y });

/** The cells a stroke from `a` to `b` crosses (Bresenham), both ends included. */
export function lineCells(a: Cell, b: Cell): Cell[] {
  const cells: Cell[] = [];
  let { x, y } = a;
  const dx = Math.abs(b.x - x);
  const dy = -Math.abs(b.y - y);
  const sx = x < b.x ? 1 : -1;
  const sy = y < b.y ? 1 : -1;
  let error = dx + dy;
  for (let guard = 0; guard < 1024; guard += 1) {
    cells.push({ x, y });
    if (x === b.x && y === b.y) break;
    const e2 = 2 * error;
    if (e2 >= dy) {
      error += dy;
      x += sx;
    }
    if (e2 <= dx) {
      error += dx;
      y += sy;
    }
  }
  return cells;
}

/** Paints `colour` (a palette index or `TRANSPARENT`) on these cells, and their mirror images when `mirror`. */
export function paintCells(d: DrawingPixels, cells: readonly Cell[], colour: number, mirror = false): DrawingPixels {
  let out: DrawingPixels | null = null;
  const put = (cell: Cell) => {
    if (!inside(d, cell.x, cell.y)) return;
    const at = cell.y * d.width + cell.x;
    if ((out ?? d).pixels[at] === colour) return;
    out ??= copy(d);
    out.pixels[at] = colour;
  };
  for (const cell of cells) {
    put(cell);
    if (mirror) put(mirrorCell(d, cell));
  }
  return out ?? d;
}

/** The pencil (or the eraser, with `TRANSPARENT`) on one cell. */
export const paint = (d: DrawingPixels, cell: Cell, colour: number, mirror = false): DrawingPixels => paintCells(d, [cell], colour, mirror);

/** The pencil along a drag from one sample to the next. */
export const paintLine = (d: DrawingPixels, from: Cell, to: Cell, colour: number, mirror = false): DrawingPixels => paintCells(d, lineCells(from, to), colour, mirror);

function floodOnce(d: DrawingPixels, start: Cell, colour: number): DrawingPixels {
  if (!inside(d, start.x, start.y)) return d;
  const target = d.pixels[start.y * d.width + start.x];
  if (target === colour) return d;
  const out = copy(d);
  const stack = [start.y * d.width + start.x];
  while (stack.length) {
    const at = stack.pop() as number;
    if (out.pixels[at] !== target) continue;
    out.pixels[at] = colour;
    const x = at % d.width;
    const y = (at - x) / d.width;
    if (x > 0) stack.push(at - 1);
    if (x < d.width - 1) stack.push(at + 1);
    if (y > 0) stack.push(at - d.width);
    if (y < d.height - 1) stack.push(at + d.width);
  }
  return out;
}

/** Fill: the 4-connected region of the cell's colour takes `colour` (from the mirrored cell too when `mirror`). */
export function floodFill(d: DrawingPixels, cell: Cell, colour: number, mirror = false): DrawingPixels {
  const once = floodOnce(d, cell, colour);
  return mirror ? floodOnce(once, mirrorCell(d, cell), colour) : once;
}

/** Every cell see-through (the same object when it already was). */
export const clearDrawing = (d: DrawingPixels): DrawingPixels => (d.pixels.every((p) => p === TRANSPARENT) ? d : blankDrawing(d.width));

export const isBlank = (d: DrawingPixels): boolean => d.pixels.every((p) => p === TRANSPARENT);

/** The drawing at another size, nearest neighbour (32 to 64 doubles each cell; 64 to 32 keeps every other one). */
export function resizeDrawing(d: DrawingPixels, size: number): DrawingPixels {
  if (d.width === size && d.height === size) return d;
  const out = blankDrawing(size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sx = Math.min(d.width - 1, Math.floor((x * d.width) / size));
      const sy = Math.min(d.height - 1, Math.floor((y * d.height) / size));
      out.pixels[y * size + x] = d.pixels[sy * d.width + sx] ?? TRANSPARENT;
    }
  }
  return out;
}

export const samePixels = (a: DrawingPixels, b: DrawingPixels): boolean => a === b || (a.width === b.width && a.height === b.height && a.pixels.every((p, i) => p === b.pixels[i]));

/** The cell under a point of the canvas's box, or null outside it. */
export function cellAt(box: { left: number; top: number; width: number; height: number }, size: number, clientX: number, clientY: number): Cell | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const x = Math.floor(((clientX - box.left) / box.width) * size);
  const y = Math.floor(((clientY - box.top) / box.height) * size);
  return x >= 0 && y >= 0 && x < size && y < size ? { x, y } : null;
}

/** The keyboard's cursor after an arrow key (Shift moves 4), kept inside the canvas; null for any other key. */
export function moveCursor(cursor: Cell, key: string, size: number, shift = false): Cell | null {
  const step = shift ? 4 : 1;
  const clamp = (v: number) => Math.max(0, Math.min(size - 1, v));
  if (key === 'ArrowLeft') return { x: clamp(cursor.x - step), y: cursor.y };
  if (key === 'ArrowRight') return { x: clamp(cursor.x + step), y: cursor.y };
  if (key === 'ArrowUp') return { x: cursor.x, y: clamp(cursor.y - step) };
  if (key === 'ArrowDown') return { x: cursor.x, y: clamp(cursor.y + step) };
  if (key === 'Home') return { x: 0, y: cursor.y };
  if (key === 'End') return { x: size - 1, y: cursor.y };
  return null;
}

// ---------------------------------------------------------------------------------------------
// The history: snapshots; a stroke (finger down to up) is one step.
// ---------------------------------------------------------------------------------------------
export interface PixelHistory {
  past: DrawingPixels[];
  present: DrawingPixels;
  future: DrawingPixels[];
  /** A stroke is under way: its changes replace the present without new steps. */
  stroking?: boolean;
}

export const pixelHistoryOf = (d: DrawingPixels): PixelHistory => ({ past: [], present: d, future: [] });

/** A finished change: one step (nothing when it changed nothing). */
export function pushPixels(h: PixelHistory, next: DrawingPixels): PixelHistory {
  if (samePixels(h.present, next)) return h;
  return { past: [...h.past, h.present].slice(-PIXEL_HISTORY_MAX), present: next, future: [] };
}

/** A stroke starts: the present is kept as the step to undo to. */
export const beginStroke = (h: PixelHistory): PixelHistory => ({ past: [...h.past, h.present].slice(-PIXEL_HISTORY_MAX), present: h.present, future: [], stroking: true });

/** The stroke so far. */
export const strokeTo = (h: PixelHistory, next: DrawingPixels): PixelHistory => (next === h.present ? h : { ...h, present: next });

/** The stroke ends: a stroke that changed nothing leaves no step. */
export function endStroke(h: PixelHistory): PixelHistory {
  if (!h.stroking) return h;
  const before = h.past[h.past.length - 1];
  const { stroking: _stroking, ...rest } = h;
  return before && samePixels(before, h.present) ? { ...rest, past: h.past.slice(0, -1) } : rest;
}

export const canUndoPixels = (h: PixelHistory): boolean => h.past.length > 0 && !h.stroking;
export const canRedoPixels = (h: PixelHistory): boolean => h.future.length > 0 && !h.stroking;

export function undoPixels(h: PixelHistory): PixelHistory {
  const before = h.past[h.past.length - 1];
  if (!before || h.stroking) return h;
  return { past: h.past.slice(0, -1), present: before, future: [h.present, ...h.future] };
}

export function redoPixels(h: PixelHistory): PixelHistory {
  const next = h.future[0];
  if (!next || h.stroking) return h;
  return { past: [...h.past, h.present], present: next, future: h.future.slice(1) };
}

// ---------------------------------------------------------------------------------------------
// The palette as the tool shows it: one look at a time.
// ---------------------------------------------------------------------------------------------
/** A look's colours as palette indexes (into `DRAWING_PALETTE`), in its order. */
export function lookIndexes(lookId: string): number[] {
  const look = DRAWING_LOOKS.find((l) => l.id === lookId);
  return look ? look.colours.map((colour) => DRAWING_PALETTE.indexOf(colour)) : [];
}

/** The look a palette index belongs to first (the tool opens on the look of the colour in hand). */
export function lookOfIndex(index: number): string {
  const colour = DRAWING_PALETTE[index];
  return DRAWING_LOOKS.find((look) => colour !== undefined && look.colours.includes(colour))?.id ?? DRAWING_LOOKS[0]?.id ?? 'neon';
}

/** The library look a picture URL names (`/library/<template>/<slot>/<look>.svg`), when it is one of the palette's. */
export function lookOfUrl(url: string | undefined): string | null {
  const look = url ? /\/library\/[^/]+\/[^/]+\/([^/.]+)(?:\.[0-9a-f]{8})?\.svg$/.exec(url)?.[1] : undefined;
  return look && DRAWING_LOOKS.some((l) => l.id === look) ? look : null;
}
