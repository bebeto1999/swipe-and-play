import { bakedLight, ALPHA_CLEAR, ALPHA_SOLID, LIGHT_PROBLEM_WORDS, type LightProblem, type LightVerdict, type RgbaImage } from './image';
import { ART_SLOTS, PALETTE_SLACK, overWords, type ArtSlotKind } from './spec';

/**
 * Every rule of the art spec on ONE frame (v2.0 step 6): the slot's fixed size, its byte cap (when the frame is its
 * own file), a clear edge for a sprite, some art at all, the pack's palette (when there is one), and the baked-light
 * heuristic. What the upload check (`apps/api` `photoCheck.ts` with a `slot`) and the atlas check (`atlas.ts`
 * `checkAtlasFiles`) both run.
 */

export type ArtIssueCode = 'size' | 'bytes' | 'empty' | 'edge' | 'palette' | LightProblem;

export interface ArtIssue {
  code: ArtIssueCode;
  message: string;
}

export interface FrameOptions {
  /** The frame's file size, when it is its own file (an upload). */
  bytes?: number;
  /** The pack's palette (`#rrggbb`), when the frame belongs to a pack. */
  palette?: ReadonlyArray<string>;
}

export interface FrameCheck {
  issues: ArtIssue[];
  /** The heuristic's verdict (absent when the frame was the wrong size: nothing else is measured). */
  light?: LightVerdict;
  /** Share of the flat patches off the palette (with a palette). */
  offPalette?: number;
}

/** The share of a frame's flat patches (3 by 3 of one opaque colour) whose colour is not in the palette. */
export function offPaletteShare(image: RgbaImage, palette: ReadonlyArray<string>): number {
  const { width: w, height: h, rgba } = image;
  const allowed = new Set(palette.map((hex) => Number.parseInt(hex.slice(1), 16)));
  const colour = (i: number) => ((rgba[i * 4] ?? 0) << 16) | ((rgba[i * 4 + 1] ?? 0) << 8) | (rgba[i * 4 + 2] ?? 0);
  let core = 0;
  let off = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if ((rgba[i * 4 + 3] ?? 0) < ALPHA_SOLID) continue;
      const c = colour(i);
      let flat = true;
      for (let dy = -1; dy <= 1 && flat; dy += 1) {
        for (let dx = -1; dx <= 1 && flat; dx += 1) {
          const j = (y + dy) * w + x + dx;
          if ((rgba[j * 4 + 3] ?? 0) < ALPHA_SOLID || colour(j) !== c) flat = false;
        }
      }
      if (!flat) continue;
      core += 1;
      if (!allowed.has(c)) off += 1;
    }
  }
  return core ? off / core : 0;
}

/** Checks one frame of a slot kind. */
export function checkFrame(image: RgbaImage, kind: ArtSlotKind, options: FrameOptions = {}): FrameCheck {
  const spec = ART_SLOTS[kind];
  const issues: ArtIssue[] = [];
  const name = spec.label.toLowerCase();
  if (options.bytes !== undefined && options.bytes > spec.maxBytes) {
    const [cap, have] = overWords(spec.maxBytes, options.bytes);
    issues.push({ code: 'bytes', message: `a ${name} frame weighs at most ${cap}, this one weighs ${have}` });
  }
  if (image.width !== spec.w || image.height !== spec.h) {
    issues.push({ code: 'size', message: `a ${name} frame is ${spec.w} by ${spec.h} pixels, this one is ${image.width} by ${image.height}` });
    return { issues };
  }
  const light = bakedLight(image, { shading: spec.shading });
  const m = light.measures;
  if (m.opaque === 0) issues.push({ code: 'empty', message: 'nothing opaque in the frame: the art is see-through or missing' });
  if (spec.edge === 'clear' && !m.edgeClear) issues.push({ code: 'edge', message: `the art touches the frame’s edge: a ${name} keeps a clear pixel all round` });
  let offPalette: number | undefined;
  if (options.palette) {
    offPalette = offPaletteShare(image, options.palette);
    if (offPalette > PALETTE_SLACK) issues.push({ code: 'palette', message: `${Math.round(offPalette * 100)}% of the flat colour is off the pack’s palette` });
  }
  for (const problem of light.problems) issues.push({ code: problem, message: LIGHT_PROBLEM_WORDS[problem] });
  return { issues, light, ...(offPalette !== undefined ? { offPalette } : {}) };
}

/** A frame cut from an atlas (a copy of its pixels). */
export function cutFrame(atlas: RgbaImage, x: number, y: number, w: number, h: number): RgbaImage {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row += 1) {
    const from = ((y + row) * atlas.width + x) * 4;
    rgba.set(atlas.rgba.subarray(from, from + w * 4), row * w * 4);
  }
  return { width: w, height: h, rgba };
}

/** Whether every pixel is see-through (an atlas's unused cell). */
export const isClear = (image: RgbaImage): boolean => {
  for (let i = 3; i < image.rgba.length; i += 4) if ((image.rgba[i] ?? 0) > ALPHA_CLEAR) return false;
  return true;
};
