import { describe, expect, it } from 'vitest';
import { LIVELINESS_CAP, bestWindow, frameDifferences, introSpan, liveliness } from './liveliness';

/** A synthetic take: `calm` frames that barely move, then `busy` ones, then calm again. */
const take = (...runs: Array<[count: number, diff: number]>) => runs.flatMap(([count, diff]) => Array.from({ length: count }, () => diff));

describe('frame differences', () => {
  it('measures the mean absolute grey difference of each frame from the one before, the first 0', () => {
    const frames = Uint8Array.from([0, 0, 0, 0, /* f1 */ 10, 0, 10, 0, /* f2 */ 10, 0, 10, 0, /* f3 */ 255, 255, 255, 255]);
    expect(frameDifferences(frames, 4)).toEqual([0, 5, 0, (245 + 255 + 245 + 255) / 4]);
    expect(frameDifferences(new Uint8Array(0), 4)).toEqual([]);
    expect(() => frameDifferences(frames, 0)).toThrow(RangeError);
  });
});

describe('window scoring (step 22)', () => {
  it('scores a window by its capped mean difference, 0 for a still take and 1 for constant big motion', () => {
    expect(liveliness(take([10, 0]), { from: 0, to: 10 })).toBe(0);
    expect(liveliness(take([10, LIVELINESS_CAP * 3]), { from: 0, to: 10 })).toBe(1);
    expect(liveliness(take([10, LIVELINESS_CAP / 2]), { from: 0, to: 10 })).toBeCloseTo(0.5);
    // The first frame's difference is the change INTO the window: it does not count.
    expect(liveliness([99, 0, 0, 0], { from: 0, to: 4 })).toBe(0);
  });

  it('picks the liveliest window of a synthetic series', () => {
    const busy = LIVELINESS_CAP * 0.75;
    const diffs = take([30, LIVELINESS_CAP * 0.1], [20, busy], [30, LIVELINESS_CAP * 0.1]);
    const best = bestWindow(diffs, { length: 20, start: 0 });
    // Frame 29 is the last calm one: the window from it holds the 19 changes into busy frames 30 to 48.
    expect(best).toMatchObject({ from: 29, to: 49 });
    expect(best?.liveliness).toBeCloseTo(0.75);
  });

  it('never starts before the first drawn frame, however lively the frames before it', () => {
    const diffs = take([20, 50], [5, 0], [40, LIVELINESS_CAP * 0.4], [10, LIVELINESS_CAP * 0.9]);
    const best = bestWindow(diffs, { length: 15, start: 25 });
    expect(best!.from).toBeGreaterThanOrEqual(25);
    expect(best).toMatchObject({ from: 60, to: 75 });
    expect(bestWindow(diffs, { length: 15, start: 24.2 })!.from, 'a fractional start rounds up').toBeGreaterThanOrEqual(25);
  });

  it('keeps clear of blocked spans (the title card), even when they are the liveliest part', () => {
    const diffs = take([10, 0], [30, LIVELINESS_CAP * 2], [60, LIVELINESS_CAP / 2]);
    const free = bestWindow(diffs, { length: 20, start: 10 });
    expect(free).toMatchObject({ from: 10 });
    const blocked = bestWindow(diffs, { length: 20, start: 10, blocked: [introSpan(10, 1.2, 25)] });
    expect(blocked!.from, 'after the card').toBeGreaterThanOrEqual(10 + 30 + 1);
  });

  it('lets one flash count no more than one lively frame, and breaks ties by the earliest window', () => {
    const flash = take([10, 0], [1, 255], [30, 0], [10, LIVELINESS_CAP / 2]);
    expect(bestWindow(flash, { length: 10, start: 0 })).toMatchObject({ from: 40, to: 50, liveliness: 0.5 });
    expect(bestWindow(take([40, 5]), { length: 10, start: 3 })).toMatchObject({ from: 3, to: 13 });
  });

  it('gives up when no window fits, and refuses a one-frame window', () => {
    expect(bestWindow(take([10, 5]), { length: 20, start: 0 })).toBeNull();
    expect(bestWindow(take([30, 5]), { length: 20, start: 15 })).toBeNull();
    expect(bestWindow(take([30, 5]), { length: 10, start: 0, blocked: [{ from: 5, to: 25 }] })).toBeNull();
    expect(() => bestWindow(take([30, 5]), { length: 1, start: 0 })).toThrow(RangeError);
  });

  it('turns an announced title card into the frames it covers, a frame of margin either side', () => {
    expect(introSpan(0, 2.6, 25)).toEqual({ from: 0, to: 66 });
    expect(introSpan(100, 2, 25)).toEqual({ from: 99, to: 151 });
  });
});
