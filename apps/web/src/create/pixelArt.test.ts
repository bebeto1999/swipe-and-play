import { describe, expect, it } from 'vitest';
import { DRAWING_LOOKS, DRAWING_PALETTE, TRANSPARENT, blankDrawing, drawingProblem, encodeDrawing, type DrawingPixels } from '@sap/shared';
import {
  beginStroke,
  canRedoPixels,
  canUndoPixels,
  cellAt,
  clearDrawing,
  endStroke,
  floodFill,
  isBlank,
  lineCells,
  lookIndexes,
  lookOfIndex,
  lookOfUrl,
  mirrorCell,
  moveCursor,
  paint,
  paintLine,
  pixelHistoryOf,
  pushPixels,
  redoPixels,
  resizeDrawing,
  samePixels,
  strokeTo,
  undoPixels,
  PIXEL_HISTORY_MAX,
} from './pixelArt';

const at = (d: DrawingPixels, x: number, y: number) => d.pixels[y * d.width + x];
/** The drawing as rows of characters: `.` see-through, else the palette index in base 36. */
const rows = (d: DrawingPixels) => Array.from({ length: d.height }, (_, y) => Array.from({ length: d.width }, (_, x) => (at(d, x, y) === TRANSPARENT ? '.' : (at(d, x, y) ?? 0).toString(36))).join(''));
const from = (lines: string[]): DrawingPixels => {
  const d = blankDrawing(lines.length);
  lines.forEach((line, y) => [...line].forEach((c, x) => (d.pixels[y * d.width + x] = c === '.' ? TRANSPARENT : Number.parseInt(c, 36))));
  return d;
};

describe('the pencil and the eraser', () => {
  it('paint one cell, and leave the drawing untouched (the same object) when nothing changes', () => {
    const d = blankDrawing(8);
    const once = paint(d, { x: 2, y: 3 }, 5);
    expect(at(once, 2, 3)).toBe(5);
    expect(at(d, 2, 3)).toBe(TRANSPARENT);
    expect(paint(once, { x: 2, y: 3 }, 5)).toBe(once);
    expect(paint(once, { x: 9, y: 0 }, 5)).toBe(once);
    const erased = paint(once, { x: 2, y: 3 }, TRANSPARENT);
    expect(isBlank(erased)).toBe(true);
  });

  it('a drag paints every cell between two samples (no gaps for a fast finger)', () => {
    const cells = lineCells({ x: 0, y: 0 }, { x: 4, y: 2 });
    expect(cells).toHaveLength(5);
    expect(cells[0]).toEqual({ x: 0, y: 0 });
    expect(cells.at(-1)).toEqual({ x: 4, y: 2 });
    // Each cell touches the one before (no gap), one column at a time.
    cells.slice(1).forEach((cell, i) => {
      expect(cell.x - (cells[i]?.x ?? 0)).toBe(1);
      expect(Math.abs(cell.y - (cells[i]?.y ?? 0))).toBeLessThanOrEqual(1);
    });
    const d = paintLine(blankDrawing(8), { x: 1, y: 6 }, { x: 6, y: 6 }, 3);
    expect(rows(d)[6]).toBe('.333333.');
  });
});

describe('mirror', () => {
  it('paints the cell reflected across the vertical middle as well', () => {
    expect(mirrorCell({ width: 8 }, { x: 1, y: 2 })).toEqual({ x: 6, y: 2 });
    const d = paint(blankDrawing(8), { x: 1, y: 2 }, 4, true);
    expect(rows(d)[2]).toBe('.4....4.');
    const line = paintLine(blankDrawing(8), { x: 0, y: 0 }, { x: 2, y: 0 }, 1, true);
    expect(rows(line)[0]).toBe('111..111');
  });

  it('fills from the mirrored cell too', () => {
    const d = from(['..1..1..', '..1..1..', '..1..1..', '..1..1..', '..1..1..', '..1..1..', '..1..1..', '..1..1..']);
    const filled = floodFill(d, { x: 0, y: 0 }, 7, true);
    expect(rows(filled)[0]).toBe('771..177');
    // The middle region is its own: untouched.
    expect(at(filled, 3, 3)).toBe(TRANSPARENT);
  });
});

describe('fill', () => {
  it('floods the 4-connected region of one colour, stopping at its edges', () => {
    const d = from(['........', '.2222...', '.2..2...', '.2..2...', '.2222...', '........', '........', '........']);
    const inner = floodFill(d, { x: 2, y: 2 }, 9);
    expect(rows(inner).slice(1, 5)).toEqual(['.2222...', '.2992...', '.2992...', '.2222...']);
    // From the outside: everything see-through and connected, never through the closed ring.
    const outer = floodFill(d, { x: 0, y: 0 }, 6);
    expect(rows(outer)[0]).toBe('66666666');
    expect(at(outer, 2, 2)).toBe(TRANSPARENT);
  });

  it('does not leak through a diagonal gap (4-connected), and filling a cell with its own colour changes nothing', () => {
    const d = from(['1.......', '.1......', '..1.....', '...1....', '....1...', '.....1..', '......1.', '.......1']);
    const filled = floodFill(d, { x: 7, y: 0 }, 5);
    expect(at(filled, 0, 7)).toBe(TRANSPARENT);
    expect(at(filled, 6, 0)).toBe(5);
    expect(floodFill(d, { x: 0, y: 0 }, 1)).toBe(d);
  });

  it('fills an edge region right up to the canvas edge, and nothing off the canvas', () => {
    const d = from(['....', '.33.', '.33.', '....']);
    const filled = floodFill(d, { x: 3, y: 3 }, 2);
    expect(rows(filled)).toEqual(['2222', '2332', '2332', '2222']);
    expect(floodFill(d, { x: 4, y: 0 }, 2)).toBe(d);
  });
});

describe('clear and size', () => {
  it('clears to see-through', () => {
    const d = paint(blankDrawing(32), { x: 1, y: 1 }, 2);
    expect(isBlank(clearDrawing(d))).toBe(true);
    const blank = blankDrawing(32);
    expect(clearDrawing(blank)).toBe(blank);
  });

  it('resizes nearest neighbour: 32 to 64 doubles each cell, 64 back to 32 gives it back', () => {
    const d = paint(blankDrawing(32), { x: 3, y: 5 }, 8);
    const big = resizeDrawing(d, 64);
    expect(big.width).toBe(64);
    expect([at(big, 6, 10), at(big, 7, 10), at(big, 6, 11), at(big, 7, 11)]).toEqual([8, 8, 8, 8]);
    expect(at(big, 8, 10)).toBe(TRANSPARENT);
    expect(samePixels(resizeDrawing(big, 32), d)).toBe(true);
    expect(resizeDrawing(d, 32)).toBe(d);
  });
});

describe('the history', () => {
  it('undo and redo step through changes; a new change drops the redo', () => {
    let h = pixelHistoryOf(blankDrawing(8));
    h = pushPixels(h, paint(h.present, { x: 0, y: 0 }, 1));
    h = pushPixels(h, paint(h.present, { x: 1, y: 0 }, 2));
    expect(canUndoPixels(h)).toBe(true);
    h = undoPixels(h);
    expect(rows(h.present)[0]).toBe('1.......');
    expect(canRedoPixels(h)).toBe(true);
    h = redoPixels(h);
    expect(rows(h.present)[0]).toBe('12......');
    h = undoPixels(undoPixels(h));
    expect(isBlank(h.present)).toBe(true);
    expect(canUndoPixels(h)).toBe(false);
    h = pushPixels(h, paint(h.present, { x: 5, y: 5 }, 3));
    expect(canRedoPixels(h)).toBe(false);
    // An unchanged push is no step.
    expect(pushPixels(h, h.present)).toBe(h);
  });

  it('a whole stroke is one step; a stroke that changed nothing leaves none', () => {
    let h = pixelHistoryOf(blankDrawing(8));
    h = beginStroke(h);
    expect(canUndoPixels(h)).toBe(false);
    h = strokeTo(h, paint(h.present, { x: 0, y: 0 }, 1));
    h = strokeTo(h, paintLine(h.present, { x: 0, y: 0 }, { x: 3, y: 0 }, 1));
    h = endStroke(h);
    expect(h.past).toHaveLength(1);
    expect(rows(h.present)[0]).toBe('1111....');
    expect(isBlank(undoPixels(h).present)).toBe(true);
    const still = endStroke(beginStroke(h));
    expect(still.past).toHaveLength(1);
  });

  it('keeps at most PIXEL_HISTORY_MAX steps', () => {
    let h = pixelHistoryOf(blankDrawing(16));
    for (let i = 0; i < PIXEL_HISTORY_MAX + 10; i += 1) h = pushPixels(h, paint(h.present, { x: i % 16, y: Math.floor(i / 16) }, 1));
    expect(h.past).toHaveLength(PIXEL_HISTORY_MAX);
  });
});

describe('pointer and keyboard', () => {
  it('maps a point of the canvas box to its cell', () => {
    const box = { left: 10, top: 20, width: 320, height: 320 };
    expect(cellAt(box, 32, 10, 20)).toEqual({ x: 0, y: 0 });
    expect(cellAt(box, 32, 329.9, 339.9)).toEqual({ x: 31, y: 31 });
    expect(cellAt(box, 64, 170, 180)).toEqual({ x: 32, y: 32 });
    expect(cellAt(box, 32, 9, 30)).toBeNull();
    expect(cellAt(box, 32, 331, 30)).toBeNull();
  });

  it('moves the cursor with the arrow keys (Shift by 4), kept inside', () => {
    expect(moveCursor({ x: 0, y: 0 }, 'ArrowLeft', 32)).toEqual({ x: 0, y: 0 });
    expect(moveCursor({ x: 0, y: 0 }, 'ArrowRight', 32)).toEqual({ x: 1, y: 0 });
    expect(moveCursor({ x: 30, y: 2 }, 'ArrowRight', 32, true)).toEqual({ x: 31, y: 2 });
    expect(moveCursor({ x: 3, y: 3 }, 'ArrowDown', 32, true)).toEqual({ x: 3, y: 7 });
    expect(moveCursor({ x: 3, y: 3 }, 'End', 32)).toEqual({ x: 31, y: 3 });
    expect(moveCursor({ x: 3, y: 3 }, 'a', 32)).toBeNull();
  });
});

describe('the palette in the tool', () => {
  it('shows one look at a time, every colour a palette index', () => {
    for (const look of DRAWING_LOOKS) {
      const indexes = lookIndexes(look.id);
      expect(indexes).toHaveLength(11);
      for (const index of indexes) expect(DRAWING_PALETTE[index]).toBeDefined();
    }
    expect(lookOfIndex(lookIndexes('ember')[2] as number)).toBe('ember');
    expect(lookOfUrl('/library/runner/runner/jungle.svg')).toBe('jungle');
    expect(lookOfUrl('https://media.example/library/runner/runner/ice.1a2b3c4d.svg')).toBe('ice');
    expect(lookOfUrl('photo:p-abcdefghij')).toBeNull();
  });

  it('exports only palette colours or see-through: the drawing passes the server’s check', () => {
    let d = blankDrawing(32);
    for (const [i, index] of lookIndexes('candy').entries()) d = paint(d, { x: i, y: i }, index, true);
    d = floodFill(d, { x: 20, y: 5 }, lookIndexes('neon')[4] as number);
    expect(drawingProblem(encodeDrawing(d))).toBeNull();
  });
});
