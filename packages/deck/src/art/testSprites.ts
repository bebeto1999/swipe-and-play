import type { RgbaImage } from './image';

/**
 * Synthetic sprites for the art checker's tests (v2.0 step 6): each drawn point by point with 4 by 4 samples a pixel,
 * so the edges are anti-aliased like real art. A round "creature" (a body disc with an ink outline, two eyes, a
 * mouth) in nine finishes: flat, cel (one hard-edged shade band), and the baked-light finishes the checker must
 * refuse (a smooth gradient, a lit sphere with a highlight, a gradient cut into bands, a blurred drop shadow, a glow,
 * a hard drop shadow, a translucent contact shadow). Test code: nothing at run time imports it.
 */

type Rgba = readonly [number, number, number, number];
/** A point's colour (straight alpha, 0 to 1), or null for nothing there. */
type Shader = (x: number, y: number) => Rgba | null;

const INK: Rgba = [20, 20, 19, 1];
const BODY: Rgba = [200, 240, 58, 1];
const SHADE: Rgba = [150, 186, 40, 1];
const WHITE: Rgba = [255, 253, 248, 1];

/** Draws the layers back to front, 4 by 4 samples a pixel. */
export function paint(size: number, layers: ReadonlyArray<Shader>): RgbaImage {
  const rgba = new Uint8ClampedArray(size * size * 4);
  const S = 4;
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < S; sy += 1) {
        for (let sx = 0; sx < S; sx += 1) {
          const x = (px + (sx + 0.5) / S) / size;
          const y = (py + (sy + 0.5) / S) / size;
          // Composite the layers at this sample (premultiplied, "over").
          let cr = 0;
          let cg = 0;
          let cb = 0;
          let ca = 0;
          for (const layer of layers) {
            const c = layer(x, y);
            if (!c || c[3] <= 0) continue;
            const k = c[3];
            cr = c[0] * k + cr * (1 - k);
            cg = c[1] * k + cg * (1 - k);
            cb = c[2] * k + cb * (1 - k);
            ca = k + ca * (1 - k);
          }
          r += cr;
          g += cg;
          b += cb;
          a += ca;
        }
      }
      const n = S * S;
      const i = (py * size + px) * 4;
      const alpha = a / n;
      rgba[i + 3] = Math.round(alpha * 255);
      if (alpha > 0) {
        rgba[i] = Math.round(r / n / alpha);
        rgba[i + 1] = Math.round(g / n / alpha);
        rgba[i + 2] = Math.round(b / n / alpha);
      }
    }
  }
  return { width: size, height: size, rgba };
}

const disc = (cx: number, cy: number, r: number, colour: Rgba | ((x: number, y: number) => Rgba)): Shader => (x, y) =>
  (x - cx) ** 2 + (y - cy) ** 2 <= r * r ? (typeof colour === 'function' ? colour(x, y) : colour) : null;
const ellipse = (cx: number, cy: number, rx: number, ry: number, colour: Rgba): Shader => (x, y) => (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 ? colour : null);
const mix = (p: Rgba, q: Rgba, t: number): Rgba => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, 1];
const smooth = (edge0: number, edge1: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** The creature's face over a body shader: an ink outline disc, the body, two eyes with pupils, a mouth. */
function creature(body: (x: number, y: number) => Rgba, cx = 0.5, cy = 0.5, r = 0.38): Shader[] {
  return [
    disc(cx, cy, r, INK),
    disc(cx, cy, r - 0.035, body),
    disc(cx - 0.12, cy - 0.06, 0.07, WHITE),
    disc(cx + 0.12, cy - 0.06, 0.07, WHITE),
    disc(cx - 0.11, cy - 0.05, 0.03, INK),
    disc(cx + 0.13, cy - 0.05, 0.03, INK),
    ellipse(cx, cy + 0.15, 0.1, 0.035, INK),
  ];
}

/** Flat: one body colour. */
export const flatSprite = (size: number): RgbaImage => paint(size, creature(() => BODY));

/** Cel: the body with one hard-edged shade band where the form turns away (the lower part of the disc). */
export const celSprite = (size: number): RgbaImage => paint(size, creature((x, y) => ((x - 0.43) ** 2 + (y - 0.4) ** 2 > 0.33 ** 2 ? SHADE : BODY)));

/** Gradient-lit: a smooth ramp from a light top left to a dark bottom right. */
export const gradientSprite = (size: number): RgbaImage =>
  paint(size, creature((x, y) => mix([235, 255, 150, 1], [70, 95, 10, 1], Math.max(0, Math.min(1, (x + y - 0.4) / 1.2)))));

/** A lit sphere: radial shading from a light at the top left, and a soft white highlight. */
export const sphereSprite = (size: number): RgbaImage =>
  paint(size, [
    ...creature((x, y) => {
      const d = Math.hypot(x - 0.36, y - 0.34) / 0.62;
      const lit = mix(BODY, [40, 52, 10, 1], Math.min(1, d));
      return mix(lit, [255, 255, 255, 1], 0.85 * (1 - smooth(0, 0.12, Math.hypot(x - 0.36, y - 0.3))));
    }),
  ]);

/** A stepped light: the gradient cut into ten flat bands (a posterized ramp). */
export const steppedSprite = (size: number): RgbaImage =>
  paint(size, creature((x, y) => mix([235, 255, 150, 1], [70, 95, 10, 1], Math.floor(Math.max(0, Math.min(0.999, (x + y - 0.4) / 1.2)) * 30) / 29)));

/** A blurred drop shadow down and to the right of a flat creature. */
export const softShadowSprite = (size: number): RgbaImage =>
  paint(size, [(x, y) => {
    const d = Math.hypot(x - 0.56, y - 0.56);
    const a = 0.55 * (1 - smooth(0.3, 0.44, d));
    return a > 0 ? [0, 0, 0, a] : null;
  }, ...creature(() => BODY, 0.47, 0.47, 0.34)]);

/** A glow: a soft bright halo all round a flat creature. */
export const glowSprite = (size: number): RgbaImage =>
  paint(size, [(x, y) => {
    const d = Math.hypot(x - 0.5, y - 0.5);
    const a = 0.8 * (1 - smooth(0.32, 0.48, d));
    return a > 0 ? [255, 250, 180, a] : null;
  }, ...creature(() => BODY, 0.5, 0.5, 0.34)]);

/** A hard drop shadow: an opaque dark copy of the silhouette offset down and to the right. */
export const hardShadowSprite = (size: number): RgbaImage => paint(size, [disc(0.54, 0.54, 0.36, [30, 30, 40, 1]), ...creature(() => BODY, 0.46, 0.46, 0.36)]);

/** A translucent contact shadow: a dark see-through ellipse under a flat creature's base. */
export const contactShadowSprite = (size: number): RgbaImage =>
  paint(size, [ellipse(0.5, 0.86, 0.36, 0.08, [0, 0, 0, 0.4]), ...creature(() => BODY, 0.5, 0.45, 0.34)]);

/** Every finish by name, the two the checker passes first. */
export const SPRITES = {
  flat: flatSprite,
  cel: celSprite,
  gradient: gradientSprite,
  sphere: sphereSprite,
  stepped: steppedSprite,
  'soft-shadow': softShadowSprite,
  glow: glowSprite,
  'hard-shadow': hardShadowSprite,
  'contact-shadow': contactShadowSprite,
} as const;
