import { PHOTO_MAX_BYTES } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { GAME_MAX_BYTES, PACK_MAX_BYTES, SIZE_UNITS } from '../vocabulary';
import { ART_CAPS, ART_SLOTS, ART_SLOT_KINDS, ATLAS_MAX_BYTES, ATLAS_SIDES, LICENSE_TAGS, LICENSE_WORDS, SOUND_MAX_BYTES, UPLOAD_SLOT_KINDS, bytesWords, isPowerOfTwo, isUploadSlotKind, slotKindOf } from './spec';

// The art spec's numbers (v2.0 step 6): one fixed size per slot kind, powers of two, the byte caps adding up.
describe('the slot table', () => {
  it('gives every kind one fixed size, each side a power of two; things are square, a layer is 1 by 2', () => {
    for (const kind of ART_SLOT_KINDS) {
      const spec = ART_SLOTS[kind];
      expect(isPowerOfTwo(spec.w) && isPowerOfTwo(spec.h), kind).toBe(true);
      if (kind === 'layer') expect(spec.h).toBe(spec.w * 2);
      else expect(spec.w, kind).toBe(spec.h);
      expect(spec.frames.min).toBeGreaterThanOrEqual(1);
      expect(spec.frames.max).toBeGreaterThanOrEqual(spec.frames.min);
    }
  });

  it('draws a thing at least as sharp as a big thing on a 3x phone needs: a hero cell covers a "big" thing at 2.5 pixels a unit', () => {
    expect(ART_SLOTS.hero.w / SIZE_UNITS.big).toBeGreaterThanOrEqual(2.5);
    expect(ART_SLOTS.prop.w / SIZE_UNITS.medium).toBeGreaterThanOrEqual(2);
    expect(ART_SLOTS.ui.w / SIZE_UNITS.tiny).toBeGreaterThanOrEqual(2.5);
  });

  it('keeps every uploaded frame under what the picture check takes, and a full pack under 1.5 MB', () => {
    for (const kind of ART_SLOT_KINDS) expect(ART_SLOTS[kind].maxBytes).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    // Step 7's fixed manifest at every cap: a hero of 4, three enemies of 2, 6 props, 4 tiles, 6 effects, 6 UI bits,
    // 3 layers, six sounds and a loop. It fits the pack cap only because atlases share cells: the caps per frame are
    // the worst case of one file each, so the pack's own cap is the binding one.
    const frames = 4 * ART_SLOTS.hero.maxBytes + 6 * ART_SLOTS.enemy.maxBytes + 6 * ART_SLOTS.prop.maxBytes + 4 * ART_SLOTS.tile.maxBytes + 6 * ART_SLOTS.fx.maxBytes + 6 * ART_SLOTS.ui.maxBytes;
    const layers = 3 * ART_SLOTS.layer.maxBytes;
    const sounds = 6 * SOUND_MAX_BYTES.sound + SOUND_MAX_BYTES.loop;
    expect(frames + layers + sounds).toBeGreaterThan(PACK_MAX_BYTES);
    expect(ATLAS_MAX_BYTES).toBeLessThan(PACK_MAX_BYTES);
    expect(PACK_MAX_BYTES * 4).toBeLessThan(GAME_MAX_BYTES * 1.01);
    expect(ART_CAPS).toEqual({ pack: PACK_MAX_BYTES, game: GAME_MAX_BYTES, atlas: ATLAS_MAX_BYTES, upload: PHOTO_MAX_BYTES });
  });

  it('atlas sides are powers of two up to 2048', () => {
    expect(ATLAS_SIDES.every(isPowerOfTwo)).toBe(true);
    expect(Math.max(...ATLAS_SIDES)).toBe(2048);
  });
});

describe('slot ids, licenses and words', () => {
  it('reads a slot’s kind from its id', () => {
    expect(slotKindOf('hero')).toBe('hero');
    expect(slotKindOf('enemy-2')).toBe('enemy');
    expect(slotKindOf('prop-coin')).toBe('prop');
    expect(slotKindOf('layer-far')).toBe('layer');
    for (const bad of ['heroes', 'Hero', 'enemy-', 'boss', 'prop-a-b', 'tile-thirteenchars']) expect(slotKindOf(bad), bad).toBeNull();
  });

  it('takes an upload into every kind but a parallax layer (pack art, checked in node)', () => {
    expect(UPLOAD_SLOT_KINDS).toEqual(['hero', 'enemy', 'prop', 'tile', 'fx', 'ui']);
    expect(isUploadSlotKind('layer')).toBe(false);
    expect(isUploadSlotKind('hero')).toBe(true);
    expect(isUploadSlotKind('boss')).toBe(false);
  });

  it('has words for every license tag', () => {
    for (const tag of LICENSE_TAGS) expect(LICENSE_WORDS[tag].length).toBeGreaterThan(5);
  });

  it('says bytes in words', () => {
    expect(bytesWords(PACK_MAX_BYTES)).toBe('1.5 MB');
    expect(bytesWords(GAME_MAX_BYTES)).toBe('6 MB');
    expect(bytesWords(48 * 1024)).toBe('48 KB');
    expect(bytesWords(312)).toBe('312 bytes');
  });
});
