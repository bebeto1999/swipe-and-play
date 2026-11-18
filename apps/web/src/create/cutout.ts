/**
 * Background removal on the device (step 36): an honest, small fallback written here (no library, no
 * model, nothing downloaded), chosen over a person-segmentation model because the ready-made browser
 * libraries are AGPL (`@imgly/background-removal`) and the permissive ones need a 5 to 10 MB WebAssembly
 * runtime plus a model (MediaPipe's selfie segmenter, ONNX runtime with U2-Netp): too heavy for a phone
 * tool, and a person model finds people only, not the pets and things the board's examples are about.
 * It loads with the photo tool only (its own chunk), works offline and is a few kilobytes.
 *
 * - "Remove the background" (`autoMask`): the colours that fill most of the picture's edge (the most
 *   common one, plus any other covering a quarter of the edge) are flooded inwards from the edge, pixel by
 *   pixel, while each step stays close to its neighbour (`EDGE_TOLERANCE`: a strong edge stops it) and to
 *   the region's colour (`REGION_TOLERANCE`): good for a plain or gently shaded background, a wall, the
 *   sky, a table.
 * - A tap in Erase mode (`tapMask`): the same flood from the tapped point, for what the first pass missed.
 * - The edge is softened (`featherAlpha`: a small blur of what is kept, inside the kept part only, so no
 *   background colour fringes it) and every step can be undone (`createMaskHistory`).
 * What it cannot do: a busy background, or one the same colour as the subject. Undo, tap or keep the
 * background; the slot takes the picture as it is.
 */

/** A picture's pixels: RGBA, row by row (an `ImageData`, or a plain one in tests). */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Neighbour to neighbour: a larger colour step is an edge the flood stops at. */
export const EDGE_TOLERANCE = 20;
/** How far from the region's own colour the flood may drift (gentle shading, a gradient sky). */
export const REGION_TOLERANCE = 90;
/** A second or third edge colour counts when it covers this share of the edge. */
export const BORDER_SHARE_MIN = 0.25;
export const BORDER_COLOURS_MAX = 3;
/** The soft edge: how far (in working pixels) the kept part fades out at its border. */
export const FEATHER_RADIUS = 1;
/** Undo keeps this many steps. */
export const HISTORY_MAX = 20;

type Rgb = readonly [number, number, number];

const colourAt = (data: Uint8ClampedArray, i: number): Rgb => [data[i * 4] ?? 0, data[i * 4 + 1] ?? 0, data[i * 4 + 2] ?? 0];
const d2 = (data: Uint8ClampedArray, i: number, c: Rgb): number => {
  const r = (data[i * 4] ?? 0) - c[0];
  const g = (data[i * 4 + 1] ?? 0) - c[1];
  const b = (data[i * 4 + 2] ?? 0) - c[2];
  return r * r + g * g + b * b;
};
const between = (data: Uint8ClampedArray, i: number, j: number): number => d2(data, j, colourAt(data, i));

/** The starting mask (1 = removed): what is already transparent in the picture. */
export function initialMask(px: Pixels): Uint8Array {
  const mask = new Uint8Array(px.width * px.height);
  for (let i = 0; i < mask.length; i += 1) if ((px.data[i * 4 + 3] ?? 255) < 16) mask[i] = 1;
  return mask;
}

interface Seed {
  index: number;
  ref: number;
}

/** Floods from `seeds`, each tied to a reference colour, adding what it reaches to a copy of `mask`. */
function flood(px: Pixels, mask: Uint8Array, seeds: readonly Seed[], refs: readonly Rgb[]): Uint8Array {
  const { width: w, height: h, data } = px;
  const out = mask.slice();
  const queued = new Uint8Array(w * h);
  const refOf = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const edge2 = EDGE_TOLERANCE * EDGE_TOLERANCE;
  const region2 = REGION_TOLERANCE * REGION_TOLERANCE;
  let head = 0;
  let tail = 0;
  for (const seed of seeds) {
    const ref = refs[seed.ref];
    if (!ref || queued[seed.index] || d2(data, seed.index, ref) > region2) continue;
    queued[seed.index] = 1;
    refOf[seed.index] = seed.ref;
    queue[tail++] = seed.index;
  }
  while (head < tail) {
    const i = queue[head++] ?? 0;
    out[i] = 1;
    const x = i % w;
    const ref = refs[refOf[i] ?? 0] ?? [0, 0, 0];
    const visit = (n: number) => {
      if (queued[n] || between(data, i, n) > edge2 || d2(data, n, ref) > region2) return;
      queued[n] = 1;
      refOf[n] = refOf[i] ?? 0;
      queue[tail++] = n;
    };
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i + w < w * h) visit(i + w);
  }
  return out;
}

/** The pixel indices around the picture's edge, each once. */
export function borderIndices(width: number, height: number): number[] {
  const out: number[] = [];
  for (let x = 0; x < width; x += 1) out.push(x);
  if (height > 1) for (let x = 0; x < width; x += 1) out.push((height - 1) * width + x);
  for (let y = 1; y < height - 1; y += 1) {
    out.push(y * width);
    if (width > 1) out.push(y * width + width - 1);
  }
  return out;
}

/** The colours that fill the picture's edge: the most common one, and any other covering `BORDER_SHARE_MIN` of it. */
export function edgeColours(px: Pixels): { refs: Rgb[]; seeds: Seed[] } {
  const border = borderIndices(px.width, px.height);
  const bins = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (const i of border) {
    const [r, g, b] = colourAt(px.data, i);
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bin = bins.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bin.count += 1;
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bins.set(key, bin);
  }
  const ranked = [...bins.values()].sort((a, b) => b.count - a.count);
  const covered = new Uint8Array(border.length);
  const region2 = REGION_TOLERANCE * REGION_TOLERANCE;
  const refs: Rgb[] = [];
  const seeds: Seed[] = [];
  for (const bin of ranked) {
    if (refs.length >= BORDER_COLOURS_MAX) break;
    if (refs.length > 0 && bin.count / border.length < BORDER_SHARE_MIN / 4) break;
    const mean: Rgb = [bin.r / bin.count, bin.g / bin.count, bin.b / bin.count];
    const members: number[] = [];
    border.forEach((index, k) => {
      if (!covered[k] && d2(px.data, index, mean) <= region2) members.push(k);
    });
    if (refs.length > 0 && members.length / border.length < BORDER_SHARE_MIN) continue;
    const ref = refs.push(mean) - 1;
    for (const k of members) {
      covered[k] = 1;
      seeds.push({ index: border[k] ?? 0, ref });
    }
  }
  return { refs, seeds };
}

/** "Remove the background": the edge's colours flooded inwards, added to `mask`. */
export function autoMask(px: Pixels, mask: Uint8Array): Uint8Array {
  const { refs, seeds } = edgeColours(px);
  return flood(px, mask, seeds, refs);
}

/** A tap at (`x`, `y`): the colour there flooded outwards, added to `mask` (unchanged when already removed). */
export function tapMask(px: Pixels, mask: Uint8Array, x: number, y: number): Uint8Array {
  const cx = Math.min(px.width - 1, Math.max(0, Math.floor(x)));
  const cy = Math.min(px.height - 1, Math.max(0, Math.floor(y)));
  const index = cy * px.width + cx;
  if (mask[index]) return mask;
  // The tapped colour: the mean of its 3×3 neighbourhood (a single noisy pixel would steer it).
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const xx = cx + dx;
      const yy = cy + dy;
      if (xx < 0 || yy < 0 || xx >= px.width || yy >= px.height) continue;
      const [cr, cg, cb] = colourAt(px.data, yy * px.width + xx);
      r += cr;
      g += cg;
      b += cb;
      n += 1;
    }
  }
  return flood(px, mask, [{ index, ref: 0 }], [[r / n, g / n, b / n]]);
}

/** How many pixels differ between two masks. */
export function changedPixels(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) n += 1;
  return n;
}

/** One box-blur pass of `radius` along rows (`horizontal`) or columns. */
function blurPass(src: Float32Array, w: number, h: number, radius: number, horizontal: boolean): Float32Array<ArrayBuffer> {
  const out = new Float32Array(src.length);
  const lines = horizontal ? h : w;
  const length = horizontal ? w : h;
  const at = (line: number, k: number) => (horizontal ? line * w + k : k * w + line);
  for (let line = 0; line < lines; line += 1) {
    for (let k = 0; k < length; k += 1) {
      let sum = 0;
      let n = 0;
      for (let d = -radius; d <= radius; d += 1) {
        const kk = k + d;
        if (kk < 0 || kk >= length) continue;
        sum += src[at(line, kk)] ?? 0;
        n += 1;
      }
      out[at(line, k)] = sum / n;
    }
  }
  return out;
}

/**
 * The soft edge: each kept pixel's alpha is the share of kept pixels around it (a box blur of `radius`,
 * twice); a removed pixel stays fully transparent, so no background colour fringes the cut.
 */
export function featherAlpha(mask: Uint8Array, width: number, height: number, radius: number = FEATHER_RADIUS): Uint8ClampedArray {
  let kept = new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i += 1) kept[i] = mask[i] ? 0 : 1;
  if (radius > 0) {
    for (let pass = 0; pass < 2; pass += 1) {
      kept = blurPass(kept, width, height, radius, true);
      kept = blurPass(kept, width, height, radius, false);
    }
  }
  const alpha = new Uint8ClampedArray(mask.length);
  for (let i = 0; i < mask.length; i += 1) alpha[i] = mask[i] ? 0 : Math.round((kept[i] ?? 0) * 255);
  return alpha;
}

/** The picture with the cut applied: each pixel's alpha at most the feathered alpha. */
export function cutPixels(px: Pixels, alpha: Uint8ClampedArray): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(px.data);
  for (let i = 0; i < alpha.length; i += 1) out[i * 4 + 3] = Math.min(out[i * 4 + 3] ?? 255, alpha[i] ?? 0);
  return out;
}

export interface MaskHistory {
  current(): Uint8Array;
  /** A new step; false (nothing kept) when it changes nothing. */
  push(next: Uint8Array): boolean;
  /** Back one step; false when there is none. */
  undo(): boolean;
  canUndo(): boolean;
  /** Back to the first mask, history forgotten (a new picture or a new framing). */
  reset(first: Uint8Array): void;
}

/** Undo for the cut: up to `HISTORY_MAX` steps back. */
export function createMaskHistory(first: Uint8Array, max: number = HISTORY_MAX): MaskHistory {
  let steps: Uint8Array[] = [first];
  return {
    current: () => steps[steps.length - 1] ?? first,
    push(next) {
      const now = steps[steps.length - 1];
      if (now && changedPixels(now, next) === 0) return false;
      steps.push(next);
      if (steps.length > max + 1) steps = steps.slice(steps.length - max - 1);
      return true;
    },
    undo() {
      if (steps.length <= 1) return false;
      steps.pop();
      return true;
    },
    canUndo: () => steps.length > 1,
    reset(next) {
      steps = [next];
    },
  };
}

/**
 * A drawn test picture (dev and design-lint builds, `&photo=seed`): a plain warm wall with a round,
 * two-tone subject in the middle, so the tool has something to frame and cut without a camera.
 */
export function seedPixels(width = 640, height = 480): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  const outer = Math.min(width, height) * 0.32;
  const inner = outer * 0.62;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const d = Math.hypot(x - cx, y - cy);
      // A gentle shade across the wall, a dark ring, a light middle.
      const wall = 226 - Math.round((y / height) * 18);
      const [r, g, b] = d < inner ? [244, 196, 160] : d < outer ? [58, 44, 74] : [wall, wall - 8, wall - 22];
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}
