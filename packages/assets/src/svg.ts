/**
 * Tiny SVG writers: shapes only (no text, no fonts, no external references), numbers rounded to two
 * decimals so the output is short and the same bytes every run.
 */
export interface Size {
  w: number;
  h: number;
}

/** A number as SVG writes it: at most two decimals, no trailing zeros. */
export const num = (v: number): string => String(Math.round(v * 100) / 100);

export type Attrs = Record<string, string | number | undefined>;

function attrs(extra: Attrs | undefined): string {
  if (!extra) return '';
  return Object.entries(extra)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => ` ${k}="${typeof v === 'number' ? num(v) : v}"`)
    .join('');
}

export const circle = (cx: number, cy: number, r: number, fill: string, extra?: Attrs) => `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" fill="${fill}"${attrs(extra)}/>`;
export const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, extra?: Attrs) =>
  `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="${fill}"${attrs(extra)}/>`;
export const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra?: Attrs) =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"${rx > 0 ? ` rx="${num(rx)}"` : ''} fill="${fill}"${attrs(extra)}/>`;
export const poly = (points: ReadonlyArray<readonly [number, number]>, fill: string, extra?: Attrs) =>
  `<polygon points="${points.map(([x, y]) => `${num(x)},${num(y)}`).join(' ')}" fill="${fill}"${attrs(extra)}/>`;
export const path = (d: string, fill: string, extra?: Attrs) => `<path d="${d}" fill="${fill}"${attrs(extra)}/>`;
export const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, width: number, extra?: Attrs) =>
  `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${stroke}" stroke-width="${num(width)}" stroke-linecap="round"${attrs(extra)}/>`;
/** A stroked outline, no fill: `{ fill: 'none' }` shapes take these. */
export const stroke = (color: string, width: number, opacity?: number): Attrs => ({ stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity });
export const fade = (opacity: number): Attrs => ({ opacity });
/** A group with a transform (rotation about a point, a translation). */
export const group = (transform: string, body: string, extra?: Attrs) => `<g transform="${transform}"${attrs(extra)}>${body}</g>`;
export const rotate = (deg: number, cx: number, cy: number) => `rotate(${num(deg)} ${num(cx)} ${num(cy)})`;

/** A vertical gradient definition; refer to it as `url(#id)`. */
export const vgrad = (id: string, top: string, bottom: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;
export const rgrad = (id: string, inner: string, outer: string) =>
  `<radialGradient id="${id}"><stop offset="0" stop-color="${inner}"/><stop offset="1" stop-color="${outer}"/></radialGradient>`;
export const defs = (...items: string[]) => `<defs>${items.join('')}</defs>`;

/** A standalone SVG file of `size`. */
export function svgFile(size: Size, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.w} ${size.h}" width="${size.w}" height="${size.h}">${body}</svg>\n`;
}

/** The body of an SVG file (what sits between its root tags), to nest it in another picture. */
export function svgBody(file: string): string {
  const open = file.indexOf('>');
  const close = file.lastIndexOf('</svg>');
  return open < 0 || close < 0 ? '' : file.slice(open + 1, close);
}

/** A picture nested at (x, y) in a `w` by `h` box, keeping its own coordinates. */
export function nest(body: string, own: Size, x: number, y: number, w: number, h: number, preserve = 'xMidYMid meet'): string {
  return `<svg x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" viewBox="0 0 ${own.w} ${own.h}" preserveAspectRatio="${preserve}">${body}</svg>`;
}

/** Points of a regular star or polygon around (cx, cy): `points` tips, alternating radii when `inner` is given. */
export function starPoints(cx: number, cy: number, outer: number, points: number, inner?: number, turn = -90): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const steps = inner === undefined ? points : points * 2;
  for (let i = 0; i < steps; i += 1) {
    const r = inner === undefined || i % 2 === 0 ? outer : inner;
    const a = ((turn + (360 / steps) * i) * Math.PI) / 180;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}
