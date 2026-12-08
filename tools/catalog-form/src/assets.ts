/**
 * The catalog's own pictures: the stand-in poster of an outside build (`buildPosterFor`), drawn from its palette. A pure
 * function of its inputs (the same build writes the same bytes), legally clean. 2026-12-07: the engine games' posters,
 * drawn from their templates and the built-in library, left with the old engine.
 */
export interface Palette {
  /** Scene background and a second tone for gradients. */
  bg: string;
  bg2: string;
  /** The hero / puck / runner colour. */
  primary: string;
  /** Targets, crates, walls. */
  secondary: string;
  /** Highlights: coins, hoops, grass. */
  accent: string;
  ink: string;
}

export interface Size {
  w: number;
  h: number;
}

function svg(size: Size, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.w} ${size.h}" width="${size.w}" height="${size.h}">${body}</svg>\n`;
}

const f2 = (n: number) => Math.round(n * 100) / 100;

/** The poster's box: a phone-shaped still, the card's aspect on a Pixel-class phone. */
export const POSTER_SIZE: Size = { w: 540, h: 960 };

/** A small deterministic PRNG (mulberry32) over a 32-bit seed: the same poster for the same game. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The stand-in poster of a third-party build (step 21): the form cannot draw a build's scene from a
 * template, so it draws one generic scene from the definition's palette, balloons rising through a
 * gradient sky with one popping, which fits the dev fixture (`pop-parade`). A real submission brings
 * its own poster through the onboarding tool (step 40), and step 22's recorder cuts one from the
 * build's clip. Deterministic; no text, no links.
 */
export function buildPosterFor(palette: Palette, seed: number, size: Size = POSTER_SIZE): string {
  const r = rng(seed);
  const { w, h } = size;
  const p = palette;
  const parts: string[] = [`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>`];
  for (let i = 0; i < 24; i += 1) parts.push(`<circle cx="${f2(r() * w)}" cy="${f2(r() * h)}" r="${f2(3 + r() * 7)}" fill="${p.primary}" opacity="${f2(0.15 + r() * 0.25)}"/>`);
  const colours = [p.accent, p.secondary, p.primary];
  const balloon = (x: number, y: number, rx: number, fill: string) =>
    [
      `<path d="M ${f2(x)} ${f2(y + rx * 1.2)} q ${f2(-rx * 0.4)} ${f2(rx * 0.9)} 0 ${f2(rx * 1.8)} t 0 ${f2(rx * 1.8)}" fill="none" stroke="${p.ink}" stroke-width="4" opacity="0.45" stroke-linecap="round"/>`,
      `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="${f2(rx)}" ry="${f2(rx * 1.2)}" fill="${fill}"/>`,
      `<path d="M ${f2(x - 9)} ${f2(y + rx * 1.2 + 10)} L ${f2(x)} ${f2(y + rx * 1.2 - 2)} L ${f2(x + 9)} ${f2(y + rx * 1.2 + 10)} Z" fill="${fill}"/>`,
      `<ellipse cx="${f2(x - rx * 0.35)}" cy="${f2(y - rx * 0.45)}" rx="${f2(rx * 0.22)}" ry="${f2(rx * 0.32)}" fill="#fff" opacity="0.55"/>`,
    ].join('');
  const lanes = [0.18, 0.4, 0.62, 0.84];
  for (let i = 0; i < 7; i += 1) {
    const x = w * (lanes[i % lanes.length] ?? 0.5) + (r() - 0.5) * 40;
    const y = h * (0.2 + (i / 7) * 0.65) + (r() - 0.5) * 60;
    parts.push(balloon(x, y, 48 + r() * 22, colours[i % colours.length] ?? p.accent));
  }
  // One balloon caught mid-pop: a burst of rays around the tap.
  const bx = w * 0.5;
  const by = h * 0.47;
  const rays: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    rays.push(`<line x1="${f2(bx + Math.cos(a) * 40)}" y1="${f2(by + Math.sin(a) * 40)}" x2="${f2(bx + Math.cos(a) * 86)}" y2="${f2(by + Math.sin(a) * 86)}" stroke="${p.primary}" stroke-width="10" stroke-linecap="round"/>`);
  }
  parts.push(`<circle cx="${f2(bx)}" cy="${f2(by)}" r="30" fill="${p.primary}"/>`, ...rays);
  parts.push(`<ellipse cx="${f2(w / 2)}" cy="${f2(h * 0.94)}" rx="${f2(w * 0.4)}" ry="${f2(h * 0.025)}" fill="${p.ink}" opacity="0.15"/>`);
  return svg(size, parts.join(''));
}
