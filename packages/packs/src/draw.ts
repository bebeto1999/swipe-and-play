import { IMAGE_LOOKS, circle, ellipse, group, line, path, poly, rect, rotate, starPoints, stroke, svgFile, type ImageLookId, type Palette } from '@sap/assets';
import { ART_SLOTS } from '@sap/deck/art';
import { rng } from '@sap/deck';

/**
 * What the library never drew and a pack needs (v2.0 step 7): the puff (FX, four frames), the two UI bits (a heart,
 * a star) and the three parallax layers, drawn here from the look's palette with the same shape writers as the
 * library (`@sap/assets` svg.ts): flat fills, at most one shade tone, an even ink outline where a sprite wants one,
 * no gradient, no translucency, every colour a palette colour. A layer is 512 by 1024, see-through where there is no
 * scenery (the runtime keeps its own sky by time of day under it) and repeats sideways: nothing crosses its left or
 * right edge, and a hill line is periodic in 512. The ground line of the world (y 600 of 640) is layer y 960.
 */
const FX = ART_SLOTS.fx.w;
const UI = ART_SLOTS.ui.w;
const LW = ART_SLOTS.layer.w;
const LH = ART_SLOTS.layer.h;
/** Where the world's ground top lands on a layer (600 of 640, times 1024 / 640). */
export const LAYER_GROUND_Y = 960;

/** The puff's frame `k` of 4: a cluster of flat discs growing and thinning, a few sparks from the third frame. */
export function puffFrame(p: Palette, k: number): string {
  const c = FX / 2;
  const spread = 6 + k * 7;
  const r = 10 + k * 6;
  const out: string[] = [];
  const angles = [-90, -18, 54, 126, 198];
  for (const deg of angles) {
    const a = (deg * Math.PI) / 180;
    out.push(circle(c + Math.cos(a) * spread, c + Math.sin(a) * spread, r, p.light, stroke(p.ink, 4)));
  }
  for (const deg of angles) {
    const a = (deg * Math.PI) / 180;
    out.push(circle(c + Math.cos(a) * spread, c + Math.sin(a) * spread, r, p.light));
  }
  if (k >= 2) for (const deg of [-54, 90, 162]) {
    const a = (deg * Math.PI) / 180;
    const d = spread + r - 2;
    out.push(circle(c + Math.cos(a) * d, c + Math.sin(a) * d, 4, p.accent));
  }
  return svgFile({ w: FX, h: FX }, out.join(''));
}

export function heartFrame(p: Palette): string {
  const d = 'M32 56 C 12 42 5 30 8 19 C 11 9 25 8 32 18 C 39 8 53 9 56 19 C 59 30 52 42 32 56 Z';
  return svgFile({ w: UI, h: UI }, [path(d, p.pop, stroke(p.ink, 4)), path(d, p.pop)].join(''));
}

/**
 * v2.0 step 10: a spike (a prop frame, 128): one flat triangle standing on its base, the ink outline even all round, its
 * right half one hard shade darker (the cel tone), every colour a palette colour. The rhythm runner's hazard: drawn here,
 * our own, since no saved sheet holds one.
 */
export function spikeFrame(p: Palette): string {
  const P = ART_SLOTS.prop.w;
  const left: Array<[number, number]> = [
    [16, 114],
    [64, 14],
    [112, 114],
  ];
  const shade: Array<[number, number]> = [
    [64, 14],
    [112, 114],
    [64, 114],
  ];
  return svgFile({ w: P, h: P }, [poly(left, p.pop, stroke(p.ink, 8)), poly(left, p.pop), poly(shade, p.body2), poly(left, 'none', stroke(p.ink, 8))].join(''));
}

/**
 * v2.0 step 10b: the nearest colour of the pack's palette to a wanted one (a drawn shape asks for "a red", "a yellow" and
 * gets the base pack's own, so every pixel stays on the palette).
 */
export type Nearest = (hex: string) => string;
export function nearestOf(palette: ReadonlyArray<string>): Nearest {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return (hex) => {
    const [r, g, b] = rgb(hex);
    let best = palette[0] ?? hex;
    let bestD = Number.POSITIVE_INFINITY;
    for (const c of palette) {
      const [r2, g2, b2] = rgb(c);
      const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  };
}

const PROP = ART_SLOTS.prop.w;
/** v2.0 step 10b: a tyre (prop, 128): a dark tread ring with notches, the ink outline; the hub is the caller's. */
function tyre(p: Palette, near: Nearest, hub: string): string {
  const c = PROP / 2;
  const notches = Array.from({ length: 12 }, (_, i) => {
    const a = (i * 30 * Math.PI) / 180;
    return circle(c + Math.cos(a) * 52, c + Math.sin(a) * 52, 5, p.ink);
  }).join('');
  return svgFile({ w: PROP, h: PROP }, [circle(c, c, 56, near('#2d2a26'), stroke(p.ink, 8)), notches, circle(c, c, 38, near('#7c7c80'), stroke(p.ink, 6)), hub].join(''));
}
/** v2.0 step 10b: the Star wheel: a yellow hub with a red star. */
export function starWheelFrame(p: Palette, near: Nearest): string {
  const c = PROP / 2;
  const star = starPoints(c, c + 1, 22, 5, 10);
  return tyre(p, near, [circle(c, c, 30, near('#fccc54'), stroke(p.ink, 5)), poly(star, near('#df3948'), stroke(p.ink, 4)), poly(star, near('#df3948'))].join(''));
}
/** v2.0 step 10b: the Spokes wheel: a red rim, five cream spokes, an ink hub. */
export function spokeWheelFrame(p: Palette, near: Nearest): string {
  const c = PROP / 2;
  const spokes = Array.from({ length: 5 }, (_, i) => {
    const a = ((i * 72 - 90) * Math.PI) / 180;
    return line(c, c, c + Math.cos(a) * 28, c + Math.sin(a) * 28, p.light, 8);
  }).join('');
  return tyre(p, near, [circle(c, c, 32, near('#df3948'), stroke(p.ink, 5)), circle(c, c, 24, near('#4c7ea4')), spokes, circle(c, c, 9, p.ink)].join(''));
}

/** v2.0 step 10b: the driver's head (prop, 128): round, cream, one eye and a smile, facing right; the hat is the caller's. */
function driver(p: Palette, near: Nearest, hat: string): string {
  const skin = near('#fcf4e4');
  return svgFile(
    { w: PROP, h: PROP },
    [
      circle(60, 78, 32, skin, stroke(p.ink, 7)),
      circle(60, 78, 32, skin),
      circle(76, 74, 5, p.ink),
      path('M 66 92 Q 76 100 86 90', 'none', stroke(p.ink, 5)),
      hat,
    ].join(''),
  );
}
/** v2.0 step 10b: a red cap, its brim to the front. */
export function capDriverFrame(p: Palette, near: Nearest): string {
  const red = near('#df3948');
  const dome = 'M 26 70 C 26 34 94 34 94 70 Z';
  const brim = 'M 86 62 L 116 64 Q 118 72 110 72 L 86 72 Z';
  return driver(p, near, [path(dome, red, stroke(p.ink, 7)), path(brim, red, stroke(p.ink, 7)), path(dome, red), path(brim, red), circle(60, 40, 5, p.light, stroke(p.ink, 3))].join(''));
}
/** v2.0 step 10b: a yellow crown with three red gems. */
export function crownDriverFrame(p: Palette, near: Nearest): string {
  const gold = near('#fccc54');
  const red = near('#df3948');
  const crown: Array<[number, number]> = [
    [32, 54],
    [30, 20],
    [46, 38],
    [60, 14],
    [74, 38],
    [90, 20],
    [88, 54],
  ];
  return driver(p, near, [poly(crown, gold, stroke(p.ink, 7)), poly(crown, gold), circle(46, 46, 4, red), circle(60, 44, 4, red), circle(74, 46, 4, red)].join(''));
}
/** v2.0 step 10b: a blue racing helmet with a cream stripe and a visor. */
export function helmetDriverFrame(p: Palette, near: Nearest): string {
  const blue = near('#4c7ea4');
  const dome = 'M 24 82 C 18 30 102 26 98 74 L 98 82 Z';
  return driver(
    p,
    near,
    [path(dome, blue, stroke(p.ink, 7)), path(dome, blue), path('M 56 34 C 58 50 58 66 56 82', 'none', stroke(p.light, 9)), path('M 70 62 L 98 62 L 98 76 L 74 76 Z', near('#acd4e4'), stroke(p.ink, 5))].join(''),
  );
}

/** v2.0 step 10b: a slingshot's fork (prop, 128): a wooden Y, its prong tips at (31, 18) and (97, 18) (the runtime ties its band there). */
export function forkFrame(p: Palette, near: Nearest): string {
  const wood = near('#9b6c43');
  const dark = near('#5b4c33');
  const y = 'M 64 108 L 64 78 M 64 80 L 31 18 M 64 80 L 97 18';
  return svgFile(
    { w: PROP, h: PROP },
    [path(y, 'none', stroke(p.ink, 26)), path(y, 'none', stroke(wood, 15)), path('M 58 92 L 70 92 M 58 100 L 70 100', 'none', stroke(dark, 5))].join(''),
  );
}

/**
 * v2.0 step 10c: a pellet (a prop frame, 128): a round glow berry, flat yellow with one hard orange shade along its lower
 * right and the ink outline, the snake arena's food (no saved sheet holds one). Drawn small in play, so it stays bold.
 */
export function pelletFrame(p: Palette, near: Nearest): string {
  const fill = near('#f8d039');
  const shade = near('#ec9348');
  const leaf = near('#7c993f');
  const shadePath = 'M 100 58 A 38 38 0 0 1 46 98 A 44 44 0 0 0 100 58 Z';
  return svgFile(
    { w: PROP, h: PROP },
    [
      circle(64, 66, 40, fill, stroke(p.ink, 9)),
      circle(64, 66, 40, fill),
      path(shadePath, shade),
      path('M 64 30 C 70 14 86 12 92 18 C 86 26 74 30 64 30 Z', leaf, stroke(p.ink, 5)),
      circle(64, 66, 40, 'none', stroke(p.ink, 9)),
    ].join(''),
  );
}

/** The shapes a derived pack (`derive.ts`) may draw for itself, by name (v2.0 step 10b: with the palette's nearest colours). */
export const DRAWN_SHAPES: Readonly<Record<'spike' | 'wheel-star' | 'wheel-spokes' | 'driver-cap' | 'driver-crown' | 'driver-helmet' | 'fork' | 'pellet', { kind: 'prop'; svg: (p: Palette, near: Nearest) => string }>> = {
  pellet: { kind: 'prop', svg: pelletFrame },
  spike: { kind: 'prop', svg: spikeFrame },
  'wheel-star': { kind: 'prop', svg: starWheelFrame },
  'wheel-spokes': { kind: 'prop', svg: spokeWheelFrame },
  'driver-cap': { kind: 'prop', svg: capDriverFrame },
  'driver-crown': { kind: 'prop', svg: crownDriverFrame },
  'driver-helmet': { kind: 'prop', svg: helmetDriverFrame },
  fork: { kind: 'prop', svg: forkFrame },
};
export type DrawnShape = keyof typeof DRAWN_SHAPES;

export function starFrame(p: Palette): string {
  const pts = starPoints(32, 34, 26, 5, 12);
  return svgFile({ w: UI, h: UI }, [poly(pts, p.accent, stroke(p.ink, 4)), poly(pts, p.accent)].join(''));
}

// ---------------------------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------------------------
type Random = () => number;
const n2 = (v: number) => Math.round(v * 100) / 100;

/** A periodic hill line (period 512) from `base` up to `amp`, closed under the ground. */
function hills(base: number, amp: number, colour: string, phase: number, shade?: string): string[] {
  const y = (x: number) => base - amp * (0.5 + 0.5 * Math.sin((2 * Math.PI * x) / LW + phase)) - amp * 0.35 * (0.5 + 0.5 * Math.sin((4 * Math.PI * x) / LW + phase * 1.7));
  const pts: string[] = [];
  for (let x = 0; x <= LW; x += 16) pts.push(`${x} ${n2(y(x))}`);
  const out = [path(`M0 ${LH} L${pts.join(' L')} L${LW} ${LH} Z`, colour)];
  if (shade) out.push(path(`M0 ${LH} L${pts.map((pt) => pt.replace(/ (\S+)$/, (_, v: string) => ` ${n2(Number(v) + 26)}`)).join(' L')} L${LW} ${LH} Z`, shade));
  return out;
}

/** Buildings abutting across the width (the last one ends on the edge), windows lit by the seed. */
function skyline(base: number, lo: number, hi: number, colour: string, window: string | null, r: Random): string[] {
  const out: string[] = [];
  let x = 0;
  while (x < LW) {
    const w = Math.min(LW - x, 36 + Math.floor(r() * 56));
    const h = lo + Math.floor(r() * (hi - lo));
    if (LW - (x + w) < 30) {
      out.push(rect(x, base - h, LW - x, h + 80, colour));
      x = LW;
    } else {
      out.push(rect(x, base - h, w, h + 80, colour));
      x += w;
    }
    if (window) {
      const right = Math.min(x, LW);
      for (let wy = base - h + 14; wy < base - 20; wy += 24) for (let wx = right - w + 8; wx + 8 < right - 4; wx += 16) if (r() < 0.45) out.push(rect(wx, wy, 8, 12, window));
    }
  }
  return out;
}

/** Peaks abutting across the width, a flat snow cap on each when `snow` is given. */
function mountains(base: number, lo: number, hi: number, colour: string, snow: string | null, r: Random): string[] {
  const out: string[] = [];
  let x = 0;
  const peaks: Array<[number, number, number]> = [];
  while (x < LW) {
    const w = Math.min(LW - x, 120 + Math.floor(r() * 110));
    const h = lo + Math.floor(r() * (hi - lo));
    peaks.push([x, w, h]);
    x += w;
  }
  const last = peaks[peaks.length - 1];
  if (last && last[1] < 60) last[1] = LW - last[0];
  for (const [px, w, h] of peaks) {
    out.push(poly([[px - 30, base + 40], [px + w / 2, base - h], [px + w + 30, base + 40]], colour));
    if (snow) out.push(poly([[px + w / 2 - w * 0.12, base - h + h * 0.22], [px + w / 2, base - h], [px + w / 2 + w * 0.12, base - h + h * 0.22], [px + w / 2 + w * 0.04, base - h + h * 0.3], [px + w / 2 - w * 0.05, base - h + h * 0.27]], snow));
  }
  return out;
}

/** Spots across the width, clear of the edges, `gap` apart at least. */
function spots(count: number, margin: number, gap: number, r: Random): number[] {
  const xs: number[] = [];
  for (let tries = 0; tries < 200 && xs.length < count; tries += 1) {
    const x = margin + r() * (LW - 2 * margin);
    if (xs.every((o) => Math.abs(o - x) >= gap)) xs.push(x);
  }
  return xs.sort((a, b) => a - b);
}

function pines(base: number, colour: string, shade: string, trunk: string, r: Random): string[] {
  return spots(6, 40, 70, r).flatMap((x) => {
    const h = 150 + r() * 90;
    const w = 56 + r() * 20;
    return [rect(x - 7, base - 40, 14, 52, trunk), ...[0, 1, 2].map((i) => poly([[x - w * (1 - i * 0.22), base - 30 - i * h * 0.28], [x, base - h - i * h * 0.1], [x + w * (1 - i * 0.22), base - 30 - i * h * 0.28]], i === 1 ? shade : colour))];
  });
}

function trees(base: number, canopy: string, shade: string, trunk: string, r: Random): string[] {
  return spots(5, 56, 90, r).flatMap((x) => {
    const h = 150 + r() * 80;
    const rr = 44 + r() * 18;
    return [rect(x - 9, base - h + 40, 18, h - 30, trunk), circle(x - rr * 0.7, base - h + 30, rr * 0.8, shade), circle(x + rr * 0.7, base - h + 36, rr * 0.8, shade), circle(x, base - h, rr, canopy), circle(x - rr * 0.6, base - h + 18, rr * 0.7, canopy), circle(x + rr * 0.6, base - h + 22, rr * 0.7, canopy)];
  });
}

function palms(base: number, trunk: string, leaf: string, r: Random): string[] {
  return spots(4, 60, 110, r).flatMap((x) => {
    const h = 200 + r() * 90;
    const lean = r() < 0.5 ? -1 : 1;
    const top: [number, number] = [x + lean * 30, base - h];
    return [path(`M${n2(x - 9)} ${base + 20} Q${n2(x + lean * 6)} ${n2(base - h / 2)} ${n2(top[0] - 7)} ${n2(top[1])} L${n2(top[0] + 7)} ${n2(top[1])} Q${n2(x + lean * 20)} ${n2(base - h / 2)} ${n2(x + 9)} ${base + 20} Z`, trunk), ...[-70, -30, 10, 50, 90, 130].map((deg) => ellipse(top[0] + Math.cos((deg * Math.PI) / 180) * 38, top[1] + Math.sin((deg * Math.PI) / 180) * 20, 46, 13, leaf, { transform: rotate(deg * 0.7 - 20, top[0] + Math.cos((deg * Math.PI) / 180) * 38, top[1] + Math.sin((deg * Math.PI) / 180) * 20) }))];
  });
}

function cacti(base: number, colour: string, shade: string, r: Random): string[] {
  return spots(5, 40, 70, r).flatMap((x) => {
    const h = 110 + r() * 90;
    return [rect(x - 14, base - h, 28, h + 20, colour, 14), rect(x - 44, base - h * 0.55, 18, 40, colour, 9), rect(x - 44, base - h * 0.55 + 28, 40, 16, colour, 8), rect(x + 26, base - h * 0.7, 18, 44, colour, 9), rect(x + 4, base - h * 0.7 + 30, 40, 16, colour, 8), rect(x - 3, base - h + 10, 6, h, shade, 3)];
  });
}

function posts(base: number, pole: string, lamp: string, r: Random): string[] {
  return spots(4, 40, 100, r).flatMap((x) => {
    const h = 200 + r() * 60;
    return [rect(x - 5, base - h, 10, h + 20, pole), rect(x - 30, base - h - 8, 60, 12, pole, 6), circle(x - 20, base - h + 12, 9, lamp), circle(x + 20, base - h + 12, 9, lamp)];
  });
}

function bushes(base: number, colour: string, shade: string, r: Random): string[] {
  return spots(7, 36, 56, r).flatMap((x) => {
    const rr = 26 + r() * 16;
    return [circle(x - rr * 0.8, base - rr * 0.6, rr * 0.9, shade), circle(x + rr * 0.8, base - rr * 0.6, rr * 0.9, shade), circle(x, base - rr, rr, colour), circle(x - rr * 0.6, base - rr * 0.5, rr * 0.75, colour), circle(x + rr * 0.6, base - rr * 0.5, rr * 0.75, colour)];
  });
}

function lollipops(base: number, stick: string, candy: string, swirl: string, r: Random): string[] {
  return spots(5, 50, 80, r).flatMap((x) => {
    const h = 150 + r() * 90;
    const rr = 34 + r() * 14;
    return [rect(x - 5, base - h + rr, 10, h - rr + 20, stick), circle(x, base - h, rr + 4, swirl), circle(x, base - h, rr, candy), circle(x, base - h, rr * 0.5, swirl), circle(x, base - h, rr * 0.22, candy)];
  });
}

function flames(base: number, colour: string, core: string, r: Random): string[] {
  return spots(6, 36, 60, r).flatMap((x) => {
    const h = 80 + r() * 90;
    const w = 26 + r() * 14;
    return [path(`M${n2(x - w)} ${base + 10} Q${n2(x - w)} ${n2(base - h * 0.5)} ${x} ${n2(base - h)} Q${n2(x + w)} ${n2(base - h * 0.5)} ${n2(x + w)} ${base + 10} Z`, colour), path(`M${n2(x - w * 0.45)} ${base + 10} Q${n2(x - w * 0.45)} ${n2(base - h * 0.3)} ${x} ${n2(base - h * 0.55)} Q${n2(x + w * 0.45)} ${n2(base - h * 0.3)} ${n2(x + w * 0.45)} ${base + 10} Z`, core)];
  });
}

function waves(base: number, colour: string, foam: string): string[] {
  const crest = (y: number, amp: number) => `M0 ${y} ${Array.from({ length: 8 }, () => `q32 -${amp} 64 0`).join(' ')} L${LW} ${LH} L0 ${LH} Z`;
  return [path(crest(base, 18), foam), path(crest(base + 10, 14), colour)];
}

function umbrellas(base: number, colour: string, alt: string, pole: string, r: Random): string[] {
  return spots(4, 60, 100, r).flatMap((x) => {
    const h = 150 + r() * 40;
    const rr = 60 + r() * 20;
    const top = base - h;
    return [rect(x - 4, top, 8, h + 20, pole), path(`M${n2(x - rr)} ${top + 10} A${rr} ${rr} 0 0 1 ${n2(x + rr)} ${top + 10} Z`, colour), ...[-0.6, 0.2].map((k) => path(`M${n2(x + rr * k)} ${top + 10} A${n2(rr * 0.4)} ${rr} 0 0 1 ${n2(x + rr * (k + 0.4))} ${top + 10} Z`, alt))];
  });
}

function mounds(base: number, colour: string, shade: string, r: Random): string[] {
  return spots(6, 40, 70, r).flatMap((x) => {
    const rx = 50 + r() * 40;
    const ry = 30 + r() * 24;
    return [ellipse(x, base + 6, rx, ry, colour), ellipse(x + rx * 0.3, base + 14, rx * 0.5, ry * 0.4, shade)];
  });
}

function spires(base: number, colour: string, shade: string, r: Random): string[] {
  return spots(6, 36, 60, r).flatMap((x) => {
    const h = 180 + r() * 160;
    const w = 24 + r() * 16;
    return [poly([[x - w, base + 30], [x - w * 0.2, base - h], [x + w * 0.3, base - h * 0.9], [x + w, base + 30]], colour), poly([[x + w * 0.3, base - h * 0.9], [x + w, base + 30], [x + w * 0.2, base + 30]], shade)];
  });
}

export type LayerName = 'far' | 'mid' | 'near';

/** The scenery of one look's three layers, far to near. */
export function layerBody(look: ImageLookId, layer: LayerName): string {
  const p = IMAGE_LOOKS[look].palette;
  const r = rng(hashOf(`${look}:${layer}`));
  const far = LAYER_GROUND_Y - 60;
  const mid = LAYER_GROUND_Y - 30;
  const near = LAYER_GROUND_Y + 15;
  const by: Record<ImageLookId, Record<LayerName, () => string[]>> = {
    neon: { far: () => skyline(far, 160, 420, p.ground2, p.trim, r), mid: () => skyline(mid, 100, 260, p.ground, p.pop, r), near: () => posts(near, p.ink, p.accent, r) },
    desert: { far: () => hills(far, 180, p.ground2, 0.6), mid: () => hills(mid, 90, p.ground, 2.4, p.ground2), near: () => cacti(near, p.body, p.body2, r) },
    'night-city': { far: () => skyline(far, 180, 460, p.ground2, p.trim, r), mid: () => skyline(mid, 90, 240, p.ground, p.accent, r), near: () => posts(near, p.ink, p.trim, r) },
    beach: { far: () => waves(far, p.trim, p.light), mid: () => palms(mid, p.ground2, p.trim, r), near: () => umbrellas(near, p.pop, p.light, p.ink, r) },
    ice: { far: () => mountains(far, 220, 420, p.trim, p.light, r), mid: () => pines(mid, p.body2, p.body, p.ink, r), near: () => mounds(near, p.light, p.ground2, r) },
    candy: { far: () => hills(far, 170, p.sky2, 1.2, p.body), mid: () => lollipops(mid, p.light, p.body, p.trim, r), near: () => bushes(near, p.trim, p.accent, r) },
    ember: { far: () => mountains(far, 200, 440, p.ground2, null, r), mid: () => spires(mid, p.ground, p.ground2, r), near: () => flames(near, p.accent, p.trim, r) },
    jungle: { far: () => hills(far, 200, p.body2, 0.2), mid: () => trees(mid, p.body, p.body2, p.ground, r), near: () => bushes(near, p.body2, p.body, r) },
  };
  return by[look][layer]().join('');
}

export function layerFrame(look: ImageLookId, layer: LayerName): string {
  return svgFile({ w: LW, h: LH }, group('', layerBody(look, layer)));
}

/** FNV-1a over a string (the seed of one layer). */
export function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
