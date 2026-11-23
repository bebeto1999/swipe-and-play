import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRAWING_PALETTE, TRANSPARENT, drawingProblem, dataUrlBytesOf, hexRgb } from '@sap/shared';
import { DrawSheet, colourName, drawingOf, seedDrawing } from './DrawSheet';
import type { PhotoCheckResult } from './photoCheck';
import type { PhotoRecord } from './photos';
import { lookIndexes } from './pixelArt';

// v1.2 step 6 (`crdraw0`): the pixel tool in jsdom. No layout and no canvas: the canvas reports a 320 px box (10 px a
// cell at 32 by 32), its 2D context is the setup's null (nothing is painted on screen), and every check is on the
// drawing that "Use this drawing" hands over (decoded back from its PNG).

const BOX = { left: 0, top: 0, width: 320, height: 320, right: 320, bottom: 320, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;

function mount(props: Partial<Parameters<typeof DrawSheet>[0]> = {}) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX);
  const used: PhotoRecord[] = [];
  const onCancel = vi.fn();
  const view = render(<DrawSheet slot={{ id: 'runner', label: 'Runner' }} creation="c-draw" onUse={(record) => used.push(record)} onCancel={onCancel} newId={() => 'p-drawing001'} {...props} />);
  const canvas = screen.getByTestId('draw-canvas');
  return { view, used, onCancel, canvas };
}

/** A finger on the canvas: down at a cell, through more cells, up (10 px a cell, aimed at its middle). */
function drag(canvas: HTMLElement, cells: Array<[number, number]>) {
  const at = ([x, y]: [number, number]) => ({ pointerId: 3, pointerType: 'touch', isPrimary: true, button: 0, clientX: x * 10 + 5, clientY: y * 10 + 5 });
  const [first, ...rest] = cells;
  if (!first) return;
  fireEvent.pointerDown(canvas, at(first));
  for (const cell of rest) fireEvent.pointerMove(canvas, at(cell));
  fireEvent.pointerUp(canvas, at(cells.at(-1) ?? first));
}

/** What "Use this drawing" handed over, as rows (`.` see-through, `#` painted). */
async function used(list: PhotoRecord[]) {
  await act(async () => {
    fireEvent.click(screen.getByTestId('draw-use'));
  });
  const record = list.at(-1);
  if (!record) throw new Error('nothing used');
  const drawing = drawingOf(record.data);
  if (!drawing) throw new Error('not a drawing');
  return { record, drawing, row: (y: number) => Array.from({ length: drawing.width }, (_, x) => (drawing.pixels[y * drawing.width + x] === TRANSPARENT ? '.' : '#')).join('') };
}

const tool = (id: string) => fireEvent.click(screen.getAllByTestId('draw-tool').find((b) => b.getAttribute('data-tool') === id) as HTMLElement);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the pixel tool (v1.2 step 6)', () => {
  it('opens on a 32 by 32 canvas, focused, with the tools, the colours of one look and see-through', () => {
    const { canvas } = mount();
    expect(document.activeElement).toBe(canvas);
    expect(screen.getByTestId('draw-sheet').getAttribute('data-size')).toBe('32');
    expect(screen.getAllByTestId('draw-tool').map((b) => b.getAttribute('data-tool'))).toEqual(['pencil', 'eraser', 'fill']);
    // Eleven library colours of the look, and see-through first.
    const swatches = screen.getAllByTestId('draw-swatch');
    expect(swatches).toHaveLength(12);
    expect(swatches[0]?.getAttribute('data-colour')).toBe('clear');
    for (const swatch of swatches.slice(1)) expect(DRAWING_PALETTE).toContain(swatch.getAttribute('data-colour'));
    expect(swatches[3]?.getAttribute('aria-label')).toBe('Neon main');
    expect(canvas.getAttribute('aria-describedby')).toBeTruthy();
    // Nothing drawn yet: Use this drawing says so and hands nothing over.
    fireEvent.click(screen.getByTestId('draw-use'));
    expect(screen.getByTestId('draw-say').textContent).toBe('Draw something first.');
  });

  it('a finger drag paints every cell it crosses; mirror paints the other side; the PNG is palette only', async () => {
    const { canvas, used: list } = mount();
    drag(canvas, [[1, 2], [6, 2]]);
    fireEvent.click(screen.getByTestId('draw-mirror'));
    drag(canvas, [[2, 5]]);
    const { record, drawing, row } = await used(list);
    expect(row(2).slice(0, 8)).toBe('.######.');
    expect(row(5)).toBe('..############################..'.replace(/#+/, (m) => '#' + '.'.repeat(m.length - 2) + '#'));
    expect(record).toMatchObject({ id: 'p-drawing001', creation: 'c-draw', slot: 'runner', type: 'image/png', width: 32, height: 32, drawing: true });
    expect(drawingProblem(dataUrlBytesOf(record.data) as Uint8Array)).toBeNull();
    expect(drawing.pixels[2 * 32 + 1]).toBe(lookIndexes('neon')[2]);
  });

  it('fill floods a closed shape from inside; undo takes it back, redo puts it back; clear empties', async () => {
    const { canvas, used: list } = mount();
    // A square ring from (1,1) to (5,5).
    drag(canvas, [[1, 1], [5, 1], [5, 5], [1, 5], [1, 1]]);
    tool('fill');
    drag(canvas, [[3, 3]]);
    fireEvent.click(screen.getByTestId('draw-undo'));
    let { row } = await used(list);
    expect(row(3).slice(0, 7)).toBe('.#...#.');
    fireEvent.click(screen.getByTestId('draw-redo'));
    ({ row } = await used(list));
    expect(row(3).slice(0, 7)).toBe('.#####.');
    expect(row(0)).toBe('.'.repeat(32));
    fireEvent.click(screen.getByTestId('draw-clear'));
    expect((screen.getByTestId('draw-clear') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('draw-undo'));
    ({ row } = await used(list));
    expect(row(3).slice(0, 7)).toBe('.#####.');
  });

  it('a whole stroke is one undo step; the eraser clears cells', async () => {
    const { canvas, used: list } = mount();
    drag(canvas, [[0, 0], [9, 0]]);
    tool('eraser');
    drag(canvas, [[3, 0], [4, 0]]);
    let { row } = await used(list);
    expect(row(0).slice(0, 10)).toBe('###..#####');
    fireEvent.click(screen.getByTestId('draw-undo'));
    ({ row } = await used(list));
    expect(row(0).slice(0, 10)).toBe('##########');
    fireEvent.click(screen.getByTestId('draw-undo'));
    expect((screen.getByTestId('draw-undo') as HTMLButtonElement).disabled).toBe(true);
  });

  it('the keyboard: arrows move a cursor, Space paints there, and a polite line says where and what colour', async () => {
    const { canvas, used: list } = mount();
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    fireEvent.keyDown(canvas, { key: 'ArrowDown' });
    expect(screen.getByTestId('draw-cursor').textContent).toBe('Column 18, row 18: see-through');
    fireEvent.keyDown(canvas, { key: ' ' });
    expect(screen.getByTestId('draw-cursor').textContent).toBe('Column 18, row 18: Neon main');
    const { drawing } = await used(list);
    expect(drawing.pixels[17 * 32 + 17]).toBe(lookIndexes('neon')[2]);
    expect(drawing.pixels.filter((p) => p !== TRANSPARENT)).toHaveLength(1);
  });

  it('another look’s colours, see-through as a colour, and 64 by 64 (the drawing scaled, nearest neighbour)', async () => {
    const { canvas, used: list } = mount();
    fireEvent.change(screen.getByTestId('draw-look'), { target: { value: 'ember' } });
    const ember = screen.getAllByTestId('draw-swatch')[7] as HTMLElement;
    fireEvent.click(ember);
    expect(ember.getAttribute('aria-pressed')).toBe('true');
    drag(canvas, [[0, 0]]);
    fireEvent.click(screen.getAllByTestId('draw-size').find((b) => b.getAttribute('data-size') === '64') as HTMLElement);
    expect(screen.getByTestId('draw-sheet').getAttribute('data-size')).toBe('64');
    const { drawing, record } = await used(list);
    expect([record.width, drawing.width]).toEqual([64, 64]);
    const colour = DRAWING_PALETTE.indexOf(ember.getAttribute('data-colour') as string);
    expect([drawing.pixels[0], drawing.pixels[1], drawing.pixels[64], drawing.pixels[65]]).toEqual([colour, colour, colour, colour]);
  });

  it('starts from the slot’s library picture, brought onto that look’s colours; a drawing opens as itself to edit again', async () => {
    const [r, g, b] = hexRgb(DRAWING_PALETTE[lookIndexes('jungle')[2] as number] as string);
    const rasterize = vi.fn(async (_url: string, size: number) => {
      const rgba = new Uint8ClampedArray(size * size * 4);
      for (let i = 0; i < size * 4; i += 1) rgba.set([r + 2, g - 1, b, 255], i * 4);
      return rgba;
    });
    const first = mount({ current: { picture: '/library/runner/runner/jungle.svg' }, rasterize });
    await act(async () => {
      fireEvent.click(screen.getAllByTestId('draw-start').find((s) => s.getAttribute('data-start') === 'picture') as HTMLElement);
    });
    expect(rasterize).toHaveBeenCalledWith('/library/runner/runner/jungle.svg', 32);
    const { record, drawing } = await used(first.used);
    expect(drawing.pixels.slice(0, 128).every((p) => p === lookIndexes('jungle')[2])).toBe(true);
    expect(drawing.pixels[128]).toBe(TRANSPARENT);
    first.view.unmount();
    // Again from the same slot: the drawing opens as it was.
    const again = mount({ current: { drawing: record.data } });
    expect(screen.getByTestId('draw-undo').hasAttribute('disabled')).toBe(true);
    const back = await used(again.used);
    expect(Array.from(back.drawing.pixels)).toEqual(Array.from(drawing.pixels));
  });

  it('the picture check: approved carries the key; refused is one calm line and nothing is placed; out of reach places it on the device', async () => {
    let answer: PhotoCheckResult = { verdict: 'refused' };
    const check = vi.fn(async () => answer);
    const { canvas, used: list } = mount({ check });
    drag(canvas, [[4, 4]]);
    await act(async () => {
      fireEvent.click(screen.getByTestId('draw-use'));
    });
    expect(check).toHaveBeenCalledWith({ type: 'image/png', data: expect.stringMatching(/^data:image\/png;base64,/) });
    expect(screen.getByTestId('draw-check').textContent).toBe('This drawing can’t be used in shared games. Try another, or use the library art.');
    expect(screen.getByTestId('draw-check').getAttribute('role')).toBe('status');
    expect(list).toHaveLength(0);
    answer = { verdict: 'approved', key: `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'a'.repeat(64)}.png` };
    const { record } = await used(list);
    expect(record.key).toBe(answer.key);
    answer = { verdict: 'unavailable', why: 'offline' };
    const local = await used(list);
    expect(local.record.key).toBeUndefined();
  });

  it('a guest’s tool says the drawing stays on this device; Escape and Cancel close it', () => {
    const { onCancel } = mount();
    expect(screen.getByText('Your drawing stays on this device. Sign in on your profile to share games with it.')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('draw-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('names colours by look and role, and the seed is a drawing', () => {
    expect(colourName(TRANSPARENT)).toBe('see-through');
    expect(colourName(lookIndexes('ice')[7] as number)).toBe('Ice ink');
    expect(seedDrawing().pixels.some((p) => p !== TRANSPARENT)).toBe(true);
  });
});
