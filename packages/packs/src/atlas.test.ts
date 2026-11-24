import { describe, expect, it } from 'vitest';
import { atlasFileFor, gridFor, planAtlases } from './atlas';
import { blank } from './pixels';

// The atlas layout (v2.0 step 7): frames on their kind's grid, sides powers of two, one file per cell size.

describe('the atlas layout', () => {
  it('picks a square-ish grid with power-of-two sides', () => {
    expect(gridFor(8, 256, 256)).toEqual({ cols: 4, rows: 2, w: 1024, h: 512 });
    expect(gridFor(9, 128, 128)).toEqual({ cols: 4, rows: 3, w: 512, h: 512 });
    expect(gridFor(2, 64, 64)).toEqual({ cols: 2, rows: 1, w: 128, h: 64 });
    expect(gridFor(3, 512, 1024)).toEqual({ cols: 2, rows: 2, w: 1024, h: 2048 });
    expect(gridFor(1, 256, 256)).toEqual({ cols: 1, rows: 1, w: 256, h: 256 });
    expect(() => gridFor(9, 512, 1024)).toThrow(/do not fit/);
  });

  it('names one file per cell size (props, tiles and fx share the 128 cell)', () => {
    expect(atlasFileFor('hero')).toBe('things-256.webp');
    expect(atlasFileFor('enemy')).toBe('things-256.webp');
    expect(atlasFileFor('prop')).toBe('props-128.webp');
    expect(atlasFileFor('tile')).toBe('props-128.webp');
    expect(atlasFileFor('fx')).toBe('props-128.webp');
    expect(atlasFileFor('ui')).toBe('ui-64.webp');
    expect(atlasFileFor('layer')).toBe('layers-512.webp');
  });

  it('lays frames in reading order on their kind’s grid and keeps a slot’s frames together', () => {
    const frames = [
      ...['idle', 'move', 'jump', 'hurt'].map((pose) => ({ slot: 'hero', pose, image: blank(256, 256) })),
      { slot: 'enemy-1', pose: 'idle', image: blank(256, 256) },
      { slot: 'prop-1', pose: 'still', image: blank(128, 128) },
      { slot: 'ui-heart', pose: 'full', image: blank(64, 64) },
    ];
    const plans = planAtlases(frames);
    expect(plans.map((p) => `${p.file} ${p.w}x${p.h}`)).toEqual(['props-128.webp 128x128', 'things-256.webp 1024x512', 'ui-64.webp 64x64']);
    const things = plans.find((p) => p.file === 'things-256.webp')!;
    expect(things.frames).toEqual([
      { slot: 'hero', pose: 'idle', x: 0, y: 0 },
      { slot: 'hero', pose: 'move', x: 256, y: 0 },
      { slot: 'hero', pose: 'jump', x: 512, y: 0 },
      { slot: 'hero', pose: 'hurt', x: 768, y: 0 },
      { slot: 'enemy-1', pose: 'idle', x: 0, y: 256 },
    ]);
    expect(() => planAtlases([{ slot: 'hero', pose: 'idle', image: blank(128, 128) }])).toThrow(/a hero frame is 256 by 256/);
    expect(() => planAtlases([{ slot: 'boss', pose: 'idle', image: blank(256, 256) }])).toThrow(/not a slot id/);
  });
});
