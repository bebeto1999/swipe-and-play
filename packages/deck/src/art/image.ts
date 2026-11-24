/**
 * The art spec's pixel rules (v2.0 step 6, `e2artsp`): what a machine can measure on one frame of art, with no
 * model. Plain TS on raw RGBA, so the same code runs on the server (a Pages Function), in node scripts (the pack
 * pipeline of step 8) and on the device (Studio). The thresholds and their measured margins are in
 * `docs/engine-v2/art-spec.md` "What the checker measures"; change a number there and here together.
 *
 * Why: the lights of step 5 are the only light. A sprite that carries its own shading, glow or drop shadow fights
 * the light map (a lamp on its left lights a side already painted dark). The checker refuses what it can see
 * reliably:
 * - soft shading: much of the inside changes by small steps from pixel to pixel (a gradient, an airbrush, a
 *   rendered 3D look, a photo, a noisy texture), where flat and cel art is patches of one exact colour with hard
 *   edges between them;
 * - a stepped light: many separate flat tones (a gradient cut into bands);
 * - a soft halo: see-through pixels whose alpha fades step by step away from the art (a glow, a blurred drop
 *   shadow, a soft contact shadow), where flat art is opaque, clear, or one flat see-through layer with a
 *   one-pixel anti-aliased rim;
 * - a hard drop shadow: a dark band along one diagonal side of the silhouette that the opposite side lacks.
 * What it cannot see (the prompt rules and the contact sheet do): a flat highlight placed by a light, a cel band
 * on one side, a shadow painted inside the body in the body's own tones, a flat see-through aura.
 */

/** One frame of art: row by row, four bytes a pixel (red, green, blue, alpha), not premultiplied. */
export interface RgbaImage {
  width: number;
  height: number;
  rgba: Uint8Array | Uint8ClampedArray;
}

/** At most this alpha is see-through; at least `ALPHA_SOLID` is opaque; between is partial (an edge, a glow). */
export const ALPHA_CLEAR = 8;
export const ALPHA_SOLID = 248;

/**
 * The heuristic's thresholds (tuned on the 136 library pictures, the drawings and synthetic sprites; the measured
 * margins are in the art spec). A frame is refused when:
 * - `softMax`: more than this share of the neighbouring pixel pairs inside it differ by a small step (1 to `softStep`
 *   on the most changed channel): soft shading;
 * - `tonesMax`: it has more flat tones than this (colours of 3 by 3 patches of one exact colour, each covering at least
 *   `toneShare` of the inside): a stepped light;
 * - `glowMax`: it has more see-through pixels that fade step by step than this per pixel of its silhouette's edge: a
 *   glow (bright) or a blurred shadow (dark);
 * - `shadeMax`: it has more dark see-through pixels off its rim than this per edge pixel: a translucent shadow;
 * - `shadowMax`: the dark share of its rim on one diagonal side exceeds the opposite side's by more than this: a drop
 *   shadow (dark: brightness at most `darkLuma`).
 * The inside of a frame of fewer than `insideMin` pixels is too small to judge: the shading rules pass it.
 */
export const LIGHT_RULES = {
  softMax: 0.25,
  softStep: 16,
  tonesMax: 16,
  toneShare: 0.0025,
  glowMax: 0.5,
  fadeRun: 3,
  shadeMax: 0.5,
  shadowMax: 0.5,
  darkLuma: 64,
  insideMin: 64,
} as const;

type Side = 'up-left' | 'up-right' | 'down-left' | 'down-right';
const DIAGONALS: ReadonlyArray<readonly [number, number, Side]> = [
  [-1, -1, 'up-left'],
  [1, -1, 'up-right'],
  [-1, 1, 'down-left'],
  [1, 1, 'down-right'],
];

/** What the heuristic measured on one frame (every number goes in the report, so a refusal can be explained and tuned). */
export interface ArtMeasures {
  width: number;
  height: number;
  /** Opaque pixels (alpha at least `ALPHA_SOLID`). */
  opaque: number;
  /** Partial pixels (between `ALPHA_CLEAR` and `ALPHA_SOLID`). */
  partial: number;
  /** Whether the outermost ring of pixels is wholly see-through (a sprite never touches its cell's edge). */
  edgeClear: boolean;
  /** Opaque pixels beside a non-opaque pixel of the frame (the silhouette's edge). */
  edge: number;
  /** Opaque pixels whose eight neighbours are opaque. */
  inside: number;
  /** Share of the neighbouring pairs inside that differ by a small step (0: flat and cel; near 1: a smooth gradient). */
  soft: number;
  /** Flat tones: colours of 3 by 3 patches of one exact colour, each covering at least `toneShare` of the inside. */
  tones: number;
  /** See-through pixels off the rim whose alpha fades step by step, per edge pixel (a glow or a blurred shadow). */
  glow: number;
  /** Their mean brightness (0 to 255, weighted by alpha): dark reads as a blurred shadow, bright as a glow. */
  glowLuma: number;
  /** Dark see-through pixels off the rim (a translucent or blurred shadow), per edge pixel. */
  shade: number;
  /** The largest excess of one diagonal rim's dark share over the opposite rim's (0 to 1). */
  shadow: number;
  /** Which way that rim faces. */
  shadowSide: Side | null;
  /**
   * The light direction as a number (reported, never refused on its own): how much of the inside's brightness one
   * straight ramp across the frame explains (R², 0 to 1), and how far that ramp runs (0 to 255).
   */
  trend: number;
  trendSpan: number;
}

export const LIGHT_PROBLEMS = ['soft-shading', 'stepped-light', 'glow', 'soft-shadow', 'drop-shadow'] as const;
export type LightProblem = (typeof LIGHT_PROBLEMS)[number];

/** The words of each problem, for a creator (the art spec's own words). */
export const LIGHT_PROBLEM_WORDS: Readonly<Record<LightProblem, string>> = {
  'soft-shading': 'soft shading: the inside fades from tone to tone (a gradient, an airbrush or a texture); art is flat colour or cel bands',
  'stepped-light': 'too many tones: a gradient cut into bands; use a base colour and at most one shade per material',
  glow: 'a glow around the edge: the lights draw glows, the art keeps a clean edge',
  'soft-shadow': 'a soft or see-through shadow: the lights cast shadows, the art has none',
  'drop-shadow': 'a drop shadow on one side: the lights cast shadows, the art has none',
};

/** Brightness of a colour (Rec. 709 weights on the stored values). */
export const lumaOf = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Measures one frame (never throws; an empty frame measures zeros). */
export function measureArt(image: RgbaImage): ArtMeasures {
  const { width: w, height: h, rgba } = image;
  const n = w * h;
  const alpha = (i: number) => rgba[i * 4 + 3] ?? 0;
  const solid = new Uint8Array(n);
  let opaque = 0;
  let partial = 0;
  for (let i = 0; i < n; i += 1) {
    const a = alpha(i);
    if (a >= ALPHA_SOLID) {
      solid[i] = 1;
      opaque += 1;
    } else if (a > ALPHA_CLEAR) partial += 1;
  }
  const inFrame = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  /** Opaque, or beyond the frame (a tile's art runs on past its edge: the frame's edge is not the silhouette's). */
  const solidOrOut = (x: number, y: number) => !inFrame(x, y) || solid[y * w + x] === 1;
  // Packed once: the colour as one integer, its brightness, and whether it is dark (the loops below read these only).
  const rgb = new Int32Array(n);
  const lum = new Float32Array(n);
  const dark = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const r = rgba[i * 4] ?? 0;
    const g = rgba[i * 4 + 1] ?? 0;
    const b = rgba[i * 4 + 2] ?? 0;
    rgb[i] = (r << 16) | (g << 8) | b;
    const l = lumaOf(r, g, b);
    lum[i] = l;
    dark[i] = l <= LIGHT_RULES.darkLuma ? 1 : 0;
  }
  const lumaAt = (i: number) => lum[i] ?? 0;
  const step = (i: number, j: number) => {
    const p = rgb[i] ?? 0;
    const q = rgb[j] ?? 0;
    if (p === q) return 0;
    return Math.max(Math.abs((p >> 16) - (q >> 16)), Math.abs(((p >> 8) & 255) - ((q >> 8) & 255)), Math.abs((p & 255) - (q & 255)));
  };

  // The outermost ring.
  let edgeClear = w > 0 && h > 0;
  for (let x = 0; x < w && edgeClear; x += 1) if (alpha(x) > ALPHA_CLEAR || alpha((h - 1) * w + x) > ALPHA_CLEAR) edgeClear = false;
  for (let y = 0; y < h && edgeClear; y += 1) if (alpha(y * w) > ALPHA_CLEAR || alpha(y * w + w - 1) > ALPHA_CLEAR) edgeClear = false;

  // The edge and the inside; soft pairs; flat patches and their tones; the light trend over the inside.
  let edge = 0;
  let inside = 0;
  let pairs = 0;
  let softPairs = 0;
  const toneCounts = new Map<number, number>();
  let sx = 0;
  let sy = 0;
  let sl = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sxl = 0;
  let syl = 0;
  let sll = 0;
  const half = Math.max(w, h) / 2;
  const insideAt = new Uint8Array(n);
  let runColour = -1;
  let runLength = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!solid[i]) continue;
      if (!solidOrOut(x - 1, y) || !solidOrOut(x + 1, y) || !solidOrOut(x, y - 1) || !solidOrOut(x, y + 1)) {
        edge += 1;
        continue;
      }
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
      const up = i - w;
      const down = i + w;
      if (!solid[up - 1] || !solid[up + 1] || !solid[down - 1] || !solid[down + 1]) continue;
      insideAt[i] = 1;
      inside += 1;
      const c = rgb[i] ?? 0;
      if (rgb[up - 1] === c && rgb[up] === c && rgb[up + 1] === c && rgb[i - 1] === c && rgb[i + 1] === c && rgb[down - 1] === c && rgb[down] === c && rgb[down + 1] === c) {
        // Counted in runs: a flat patch is the same colour pixel after pixel.
        if (c === runColour) runLength += 1;
        else {
          if (runLength) toneCounts.set(runColour, (toneCounts.get(runColour) ?? 0) + runLength);
          runColour = c;
          runLength = 1;
        }
      }
      // Positions from the frame's middle, in half-sides (-1 to 1).
      const px = (x + 0.5 - w / 2) / half;
      const py = (y + 0.5 - h / 2) / half;
      const l = lumaAt(i);
      sx += px;
      sy += py;
      sl += l;
      sxx += px * px;
      syy += py * py;
      sxy += px * py;
      sxl += px * l;
      syl += py * l;
      sll += l * l;
    }
  }
  // Pairs inside: each inside pixel with its right and lower neighbour when that one is inside too.
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!insideAt[i]) continue;
      if (x + 1 < w && insideAt[i + 1]) {
        pairs += 1;
        const d = step(i, i + 1);
        if (d >= 1 && d <= LIGHT_RULES.softStep) softPairs += 1;
      }
      if (y + 1 < h && insideAt[i + w]) {
        pairs += 1;
        const d = step(i, i + w);
        if (d >= 1 && d <= LIGHT_RULES.softStep) softPairs += 1;
      }
    }
  }
  if (runLength) toneCounts.set(runColour, (toneCounts.get(runColour) ?? 0) + runLength);
  const toneMin = Math.max(4, inside * LIGHT_RULES.toneShare);
  let tones = 0;
  for (const count of toneCounts.values()) if (count >= toneMin) tones += 1;

  // A least-squares plane l = a + b·x + c·y over the inside: R² and the span across the frame (2·|(b, c)|).
  let trend = 0;
  let trendSpan = 0;
  if (inside >= 3) {
    const m = inside;
    const cxx = sxx - (sx * sx) / m;
    const cyy = syy - (sy * sy) / m;
    const cxy = sxy - (sx * sy) / m;
    const cxl = sxl - (sx * sl) / m;
    const cyl = syl - (sy * sl) / m;
    const cll = sll - (sl * sl) / m;
    const det = cxx * cyy - cxy * cxy;
    if (det > 1e-9 && cll > 1e-9) {
      const b = (cxl * cyy - cyl * cxy) / det;
      const c = (cyl * cxx - cxl * cxy) / det;
      trend = Math.max(0, Math.min(1, (b * cxl + c * cyl) / cll));
      trendSpan = Math.min(255, 2 * Math.hypot(b, c));
    }
  }

  // Off the rim: see-through pixels with no opaque pixel among their eight neighbours (not the silhouette's own
  // anti-aliasing). The glow: those that FADE, the middle of seven see-through pixels in a row (across, down or
  // diagonal) whose alpha strictly rises or falls (a flat see-through layer is one alpha; its rim is one pixel).
  // The shade: those that are dark and not on a see-through layer's own outer rim (no clear neighbour).
  const partialAt = (x: number, y: number) => {
    if (!inFrame(x, y)) return -1;
    const a = alpha(y * w + x);
    return a > ALPHA_CLEAR && a < ALPHA_SOLID ? a : -1;
  };
  const RUN = LIGHT_RULES.fadeRun;
  /** Whether the alpha strictly rises or falls along (ux, uy) through (x, y), RUN pixels each way, all see-through. */
  const fadesAlong = (x: number, y: number, ux: number, uy: number) => {
    let previous = partialAt(x - ux * RUN, y - uy * RUN);
    if (previous < 0) return false;
    let direction = 0;
    for (let k = -RUN + 1; k <= RUN; k += 1) {
      const next = partialAt(x + ux * k, y + uy * k);
      if (next < 0 || next === previous) return false;
      const sign = next > previous ? 1 : -1;
      if (direction !== 0 && sign !== direction) return false;
      direction = sign;
      previous = next;
    }
    // The fade runs down the slope, not along it: across the run the alpha changes no faster (a shallow edge between
    // two see-through layers changes slowly along itself and jumps across).
    const a1 = partialAt(x - uy, y + ux);
    const a2 = partialAt(x + uy, y - ux);
    if (a1 < 0 || a2 < 0) return false;
    return Math.abs(partialAt(x + ux, y + uy) - partialAt(x - ux, y - uy)) >= Math.abs(a1 - a2);
  };
  let glowCount = 0;
  let glowLumaSum = 0;
  let glowWeight = 0;
  let shadeCount = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const a = alpha(i);
      if (a <= ALPHA_CLEAR || a >= ALPHA_SOLID) continue;
      let nearSolid = false;
      let nearClear = false;
      for (let dy = -1; dy <= 1 && !nearSolid; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          if (!inFrame(x + dx, y + dy)) {
            nearClear = true;
            continue;
          }
          const b = alpha(i + dy * w + dx);
          if (b >= ALPHA_SOLID) nearSolid = true;
          else if (b <= ALPHA_CLEAR) nearClear = true;
        }
      }
      if (nearSolid || nearClear) continue;
      if (dark[i]) shadeCount += 1;
      if (!fadesAlong(x, y, 1, 0) && !fadesAlong(x, y, 0, 1) && !fadesAlong(x, y, 1, 1) && !fadesAlong(x, y, 1, -1)) continue;
      glowCount += 1;
      glowLumaSum += lumaAt(i) * a;
      glowWeight += a;
    }
  }

  // The drop shadow: for each diagonal and a few rim depths k, the rim facing that way (opaque pixels whose point k
  // steps out that way is inside the frame and not opaque), its dark share against the opposite rim's.
  const longer = Math.max(1, w, h);
  const depths = [...new Set([Math.round(longer / 32), Math.round(longer / 16), Math.round(longer / 10)].map((k) => Math.max(2, k)))];
  let shadow = 0;
  let shadowSide: Side | null = null;
  for (const k of depths) {
    const share = new Map<Side, number>();
    for (const [ux, uy, side] of DIAGONALS) {
      let count = 0;
      let darkCount = 0;
      // Only the rows and columns whose point k steps out stays inside the frame.
      const [x0, x1] = ux > 0 ? [0, w - k] : [k, w];
      const [y0, y1] = uy > 0 ? [0, h - k] : [k, h];
      const shift = uy * k * w + ux * k;
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const i = y * w + x;
          if (!solid[i] || solid[i + shift]) continue;
          count += 1;
          if (dark[i]) darkCount += 1;
        }
      }
      share.set(side, count >= Math.max(8, k * 4) ? darkCount / count : 0);
    }
    for (const [ux, uy, side] of DIAGONALS) {
      const opposite = DIAGONALS.find(([vx, vy]) => vx === -ux && vy === -uy)?.[2];
      const excess = (share.get(side) ?? 0) - (opposite ? (share.get(opposite) ?? 0) : 0);
      if (excess > shadow) {
        shadow = excess;
        shadowSide = side;
      }
    }
  }

  return {
    width: w,
    height: h,
    opaque,
    partial,
    edgeClear,
    edge,
    inside,
    soft: pairs ? softPairs / pairs : 0,
    tones,
    glow: glowCount / Math.max(1, edge),
    glowLuma: glowWeight ? glowLumaSum / glowWeight : 0,
    shade: shadeCount / Math.max(1, edge),
    shadow,
    shadowSide,
    trend,
    trendSpan,
  };
}

/** The baked-light verdict of one frame: the problems the heuristic sees (none: lighting-ready) and what it measured. */
export interface LightVerdict {
  problems: LightProblem[];
  measures: ArtMeasures;
}

/**
 * The heuristic: is this frame lighting-ready (flat or cel, no glow, no soft or drop shadow)? `shading: false` skips
 * the two shading rules (a parallax layer may carry a sky gradient; the art spec says why).
 */
export function bakedLight(image: RgbaImage, options: { shading?: boolean } = {}): LightVerdict {
  const m = measureArt(image);
  const problems: LightProblem[] = [];
  if (options.shading !== false && m.inside >= LIGHT_RULES.insideMin) {
    if (m.soft > LIGHT_RULES.softMax) problems.push('soft-shading');
    else if (m.tones > LIGHT_RULES.tonesMax) problems.push('stepped-light');
  }
  // A fade that is dark is a blurred shadow; any other fade a glow.
  if (m.glow > LIGHT_RULES.glowMax && m.glowLuma > LIGHT_RULES.darkLuma) problems.push('glow');
  if (m.shade > LIGHT_RULES.shadeMax || (m.glow > LIGHT_RULES.glowMax && m.glowLuma <= LIGHT_RULES.darkLuma)) problems.push('soft-shadow');
  if (m.shadow > LIGHT_RULES.shadowMax) problems.push('drop-shadow');
  return { problems, measures: m };
}
