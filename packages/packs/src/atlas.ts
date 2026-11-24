import { ART_SLOTS, ATLAS_MAX_SIDE_PX, slotKindOf, type ArtSlotKind, type RgbaImage } from '@sap/deck/art';
import { blank, blit } from './pixels';

/**
 * The atlas layout (v2.0 step 7): one lossless WebP per cell size, every frame on its kind's grid, the atlas's sides
 * powers of two (the manifest's rule). Frames of one cell size are laid in reading order on the smallest square-ish
 * grid: `cols` the first power of two at or over the square root of the count, `rows` what is left.
 */
export interface PackedFrame {
  slot: string;
  pose: string;
  image: RgbaImage;
}

export interface AtlasPlan {
  file: string;
  w: number;
  h: number;
  image: RgbaImage;
  frames: Array<{ slot: string; pose: string; x: number; y: number }>;
}

/** The atlas file a kind's frames go in (prop, tile and fx share the 128 cell). */
export function atlasFileFor(kind: ArtSlotKind): string {
  const spec = ART_SLOTS[kind];
  if (kind === 'layer') return `layers-${spec.w}.webp`;
  if (kind === 'ui') return `ui-${spec.w}.webp`;
  if (kind === 'hero' || kind === 'enemy') return `things-${spec.w}.webp`;
  return `props-${spec.w}.webp`;
}

const pow2Up = (n: number): number => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

/** The grid for `n` cells of `cw` by `ch`: columns, rows and the atlas's sides. */
export function gridFor(n: number, cw: number, ch: number): { cols: number; rows: number; w: number; h: number } {
  const cols = pow2Up(Math.ceil(Math.sqrt(n)));
  const rows = Math.ceil(n / cols);
  const w = cw * cols;
  const h = pow2Up(ch * rows);
  if (w > ATLAS_MAX_SIDE_PX || h > ATLAS_MAX_SIDE_PX) throw new Error(`${n} frames of ${cw} by ${ch} do not fit one ${ATLAS_MAX_SIDE_PX} atlas`);
  return { cols, rows, w, h };
}

/** Lays every frame into its kind's atlas; the frames of a slot stay together, in the order given. */
export function planAtlases(frames: ReadonlyArray<PackedFrame>): AtlasPlan[] {
  const byFile = new Map<string, { kind: ArtSlotKind; frames: PackedFrame[] }>();
  for (const frame of frames) {
    const kind = slotKindOf(frame.slot);
    if (!kind) throw new Error(`"${frame.slot}" is not a slot id`);
    const spec = ART_SLOTS[kind];
    if (frame.image.width !== spec.w || frame.image.height !== spec.h) throw new Error(`${frame.slot}.${frame.pose} is ${frame.image.width} by ${frame.image.height}, a ${kind} frame is ${spec.w} by ${spec.h}`);
    const file = atlasFileFor(kind);
    const entry = byFile.get(file) ?? { kind, frames: [] };
    entry.frames.push(frame);
    byFile.set(file, entry);
  }
  const plans: AtlasPlan[] = [];
  for (const [file, { kind, frames: list }] of byFile) {
    const spec = ART_SLOTS[kind];
    const grid = gridFor(list.length, spec.w, spec.h);
    const image = blank(grid.w, grid.h);
    const placed = list.map((frame, i) => {
      const x = (i % grid.cols) * spec.w;
      const y = Math.floor(i / grid.cols) * spec.h;
      blit(image, frame.image, x, y);
      return { slot: frame.slot, pose: frame.pose, x, y };
    });
    plans.push({ file, w: grid.w, h: grid.h, image, frames: placed });
  }
  return plans.sort((a, b) => a.file.localeCompare(b.file));
}
