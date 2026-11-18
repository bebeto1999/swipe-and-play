import { describe, expect, it } from 'vitest';
import { autoMask, borderIndices, changedPixels, createMaskHistory, cutPixels, edgeColours, featherAlpha, initialMask, seedPixels, tapMask, type Pixels } from './cutout';

type Rgb = [number, number, number];

/** A test picture: `fill(x, y)` gives each pixel's colour. */
function picture(width: number, height: number, fill: (x: number, y: number) => Rgb): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fill(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const WALL: Rgb = [230, 220, 200];
const DOG: Rgb = [90, 60, 30];
const BALL: Rgb = [40, 90, 200];
const removed = (mask: Uint8Array, width: number, x: number, y: number) => mask[y * width + x] === 1;
const count = (mask: Uint8Array) => mask.reduce((n, v) => n + v, 0);

describe('Remove the background: the edge’s colour flooded inwards', () => {
  it('takes a plain wall and keeps the subject in the middle', () => {
    const px = picture(20, 20, (x, y) => (x >= 6 && x < 14 && y >= 6 && y < 14 ? DOG : WALL));
    const mask = autoMask(px, initialMask(px));
    expect(count(mask)).toBe(400 - 64);
    expect(removed(mask, 20, 10, 10)).toBe(false);
    expect(removed(mask, 20, 0, 0)).toBe(true);
  });

  it('follows a gentle shade (a gradient sky) but stops at a strong edge', () => {
    const px = picture(30, 30, (x, y) => (Math.hypot(x - 15, y - 15) < 6 ? DOG : [200 - y * 2, 210 - y * 2, 230 - y]));
    const mask = autoMask(px, initialMask(px));
    expect(removed(mask, 30, 15, 15)).toBe(false);
    expect(removed(mask, 30, 15, 0) && removed(mask, 30, 15, 29) && removed(mask, 30, 0, 15)).toBe(true);
  });

  it('keeps a subject that touches a small part of the edge (shoulders at the bottom of a selfie)', () => {
    const px = picture(40, 40, (x, y) => (Math.abs(x - 20) < 5 && y > 10 ? DOG : WALL));
    const { refs } = edgeColours(px);
    expect(refs).toHaveLength(1);
    const mask = autoMask(px, initialMask(px));
    expect(removed(mask, 40, 20, 39)).toBe(false);
    expect(removed(mask, 40, 20, 20)).toBe(false);
  });

  it('takes a second edge colour that covers a quarter of the edge (a two-tone background)', () => {
    const px = picture(40, 40, (x, y) => (Math.hypot(x - 20, y - 20) < 6 ? DOG : y < 20 ? WALL : [60, 140, 60]));
    expect(edgeColours(px).refs).toHaveLength(2);
    const mask = autoMask(px, initialMask(px));
    expect(removed(mask, 40, 0, 0) && removed(mask, 40, 0, 39)).toBe(true);
    expect(removed(mask, 40, 20, 20)).toBe(false);
  });

  it('lists every edge pixel once', () => {
    expect(new Set(borderIndices(5, 4)).size).toBe(14);
    expect(borderIndices(1, 1)).toEqual([0]);
  });
});

describe('Erase: a tap removes the colour under it', () => {
  it('removes the tapped region only, and nothing when tapped where already removed', () => {
    const px = picture(20, 20, (x, y) => (Math.hypot(x - 5, y - 5) < 3 ? BALL : Math.hypot(x - 14, y - 14) < 3 ? DOG : WALL));
    const before = autoMask(px, initialMask(px));
    const after = tapMask(px, before, 5, 5);
    expect(removed(after, 20, 5, 5)).toBe(true);
    expect(removed(after, 20, 14, 14)).toBe(false);
    expect(changedPixels(before, after)).toBeGreaterThan(10);
    expect(tapMask(px, after, 0, 0)).toBe(after);
  });
});

describe('the soft edge and the cut', () => {
  it('fades the kept part at its border only; a removed pixel stays clear', () => {
    const mask = new Uint8Array(100);
    for (let i = 0; i < 100; i += 1) if (i % 10 < 5) mask[i] = 1; // the left half removed
    const alpha = featherAlpha(mask, 10, 10);
    expect(alpha[5 * 10 + 4]).toBe(0); // removed
    expect(alpha[5 * 10 + 5]).toBeGreaterThan(0); // the kept edge: soft
    expect(alpha[5 * 10 + 5]).toBeLessThan(255);
    expect(alpha[5 * 10 + 9]).toBe(255); // well inside
    const px = picture(10, 10, () => DOG);
    const cut = cutPixels(px, alpha);
    expect(cut[(5 * 10 + 4) * 4 + 3]).toBe(0);
    expect(cut[(5 * 10 + 9) * 4 + 3]).toBe(255);
    expect(cut[(5 * 10 + 9) * 4]).toBe(DOG[0]);
  });

  it('starts from what is already transparent', () => {
    const px = picture(2, 1, () => WALL);
    px.data[3] = 0;
    expect([...initialMask(px)]).toEqual([1, 0]);
  });
});

describe('Undo', () => {
  it('steps back through the cuts, never past the first; a step that changes nothing is not kept', () => {
    const first = new Uint8Array(4);
    const history = createMaskHistory(first, 2);
    expect(history.canUndo()).toBe(false);
    expect(history.push(new Uint8Array(4))).toBe(false);
    const a = Uint8Array.from([1, 0, 0, 0]);
    const b = Uint8Array.from([1, 1, 0, 0]);
    const c = Uint8Array.from([1, 1, 1, 0]);
    history.push(a);
    history.push(b);
    history.push(c);
    expect(history.current()).toBe(c);
    expect(history.undo()).toBe(true);
    expect(history.current()).toBe(b);
    expect(history.undo()).toBe(true);
    expect(history.current()).toBe(a);
    expect(history.undo(), 'the oldest steps beyond the cap are gone').toBe(false);
    history.reset(first);
    expect(history.canUndo()).toBe(false);
  });
});

describe('the drawn test picture (dev and lint)', () => {
  it('is a wall with a round subject the background removal separates', () => {
    const px = seedPixels(160, 120);
    const mask = autoMask(px, initialMask(px));
    expect(removed(mask, 160, 0, 0)).toBe(true);
    expect(removed(mask, 160, 80, 60)).toBe(false);
  });
});
