import * as pc from 'playcanvas';

/** '#RRGGBB' or '#RRGGBBAA' to a PlayCanvas colour (linear-ish sRGB values as PlayCanvas expects). */
export function hexToColor(hex: string | undefined, fallback = '#FFFFFF'): pc.Color {
  const [r, g, b, a] = hexToRgba(hex ?? fallback);
  return new pc.Color(r, g, b, a);
}

export function hexToRgba(hex: string): [number, number, number, number] {
  let h = (hex || '#FFFFFF').trim();
  if (h.startsWith('rgba') || h.startsWith('rgb')) {
    const m = h.match(/[\d.]+/g) ?? [];
    const r = Number(m[0] ?? 255) / 255, g = Number(m[1] ?? 255) / 255, b = Number(m[2] ?? 255) / 255;
    const a = m[3] !== undefined ? Number(m[3]) : 1;
    return [r, g, b, a];
  }
  if (h.startsWith('#')) h = h.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [1, 1, 1, 1];
  const a = h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a];
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgba(a), cb = hexToRgba(b);
  const c = ca.map((v, i) => v + (cb[i] - v) * t);
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return `#${to(c[0])}${to(c[1])}${to(c[2])}`;
}
