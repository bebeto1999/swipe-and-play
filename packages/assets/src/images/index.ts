import { getManifest, rng } from '@sap/templates';
import { IMAGE_LOOKS, isImageLook, type ImageLookId } from '../looks';
import { svgFile, type Size } from '../svg';
import { FLICK_IMAGES } from './flick';
import type { Draw } from './kit';
import { QUIZ_IMAGES } from './quiz';
import { RUNNER_IMAGES } from './runner';
import { STORY_IMAGES } from './story';
import { TAP_TIMING_IMAGES } from './tap-timing';

const DRAWINGS: Readonly<Record<string, Readonly<Record<string, Record<ImageLookId, Draw>>>>> = {
  'tap-timing': TAP_TIMING_IMAGES,
  runner: RUNNER_IMAGES,
  flick: FLICK_IMAGES,
  // v1.2 step 2: the text templates.
  quiz: QUIZ_IMAGES,
  story: STORY_IMAGES,
};

/** FNV-1a over a string: the stable seed of one picture. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The pixel box of an image slot (its manifest size), or null when the template or slot is unknown or not a picture. */
export function slotSize(template: string, slot: string): Size | null {
  const found = getManifest(template)?.assetSlots.find((s) => s.id === slot);
  return found?.kind === 'image' && found.size ? { w: found.size.w, h: found.size.h } : null;
}

/** True when the library can draw `look` for this slot. */
export const hasImage = (template: string, slot: string, look: string): boolean => isImageLook(look) && DRAWINGS[template]?.[slot]?.[look] !== undefined && slotSize(template, slot) !== null;

/**
 * The picture for one template's image slot in one look, as a standalone SVG file in the slot's box,
 * or null when the library has no such drawing. Pure: the same arguments give the same bytes.
 */
export function imageFor(template: string, slot: string, look: string): string | null {
  if (!isImageLook(look)) return null;
  const draw = DRAWINGS[template]?.[slot]?.[look];
  const size = slotSize(template, slot);
  if (!draw || !size) return null;
  const key = `${template}-${slot}-${look}`;
  const body = draw(IMAGE_LOOKS[look].palette, rng(seedOf(key)), (name) => `${key}-${name}`).join('');
  return svgFile(size, body);
}
