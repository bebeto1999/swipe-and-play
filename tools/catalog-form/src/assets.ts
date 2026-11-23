import { nest, svgBody } from '@sap/assets';
import { rng } from '@sap/templates';

/**
 * The catalog's own pictures: the poster of every game, drawn from its palette and, since step 19,
 * from the library sprites its slots name (`posterFor(..., sprites)`). The per-game stand-ins
 * (`svgFor`, `wavFor`) were the catalog's assets before the built-in library (`packages/assets`)
 * replaced them; they stay exported for the API but the form no longer writes them. Pure functions
 * of their inputs (the same game writes the same bytes), legally clean.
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

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

function svg(size: Size, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.w} ${size.h}" width="${size.w}" height="${size.h}">${body}</svg>\n`;
}

const f2 = (n: number) => Math.round(n * 100) / 100;

const TEXT_STAND_INS: Readonly<Record<string, string>> = {
  'quiz/backdrop': 'backdrop',
  'quiz/host': 'hero',
  'story/outside': 'backdrop',
  'story/inside': 'backdrop',
  'story/night': 'backdrop',
  'story/hero': 'hero',
  'story/friend': 'hero',
};

/** The picture for one image slot, or null when the slot is unknown (the form then fails loudly). */
export function svgFor(template: string, slot: string, size: Size, palette: Palette, seed: number): string | null {
  // v1.2 step 2: the text templates' scenes and characters borrow tap-timing's stand-ins.
  const borrowed = TEXT_STAND_INS[`${template}/${slot}`];
  if (borrowed) return svgFor('tap-timing', borrowed, size, palette, seed);
  const r = rng(seed);
  const { w, h } = size;
  const cx = w / 2;
  const cy = h / 2;
  const p = palette;
  switch (`${template}/${slot}`) {
    case 'tap-timing/hero': {
      const eye = 8 + Math.floor(r() * 8);
      const hat = r() < 0.5;
      return svg(size, [
        `<circle cx="${cx}" cy="${cy + 10}" r="${w * 0.38}" fill="${p.primary}"/>`,
        `<circle cx="${cx}" cy="${cy + 10}" r="${w * 0.38}" fill="none" stroke="${p.ink}" stroke-width="6" opacity="0.25"/>`,
        hat
          ? `<polygon points="${cx - 50},${cy - 70} ${cx + 50},${cy - 70} ${cx},${cy - 125}" fill="${p.accent}"/>`
          : `<line x1="${cx}" y1="${cy - 80}" x2="${cx + 30}" y2="${cy - 115}" stroke="${p.ink}" stroke-width="8" stroke-linecap="round"/><circle cx="${cx + 30}" cy="${cy - 115}" r="12" fill="${p.accent}"/>`,
        `<circle cx="${cx - 34}" cy="${cy - 6}" r="${eye}" fill="${p.ink}"/><circle cx="${cx + 34}" cy="${cy - 6}" r="${eye}" fill="${p.ink}"/>`,
        `<circle cx="${cx - 30}" cy="${cy - 10}" r="${eye / 3}" fill="#fff"/><circle cx="${cx + 38}" cy="${cy - 10}" r="${eye / 3}" fill="#fff"/>`,
        `<path d="M ${cx - 36} ${cy + 36} Q ${cx} ${cy + 72} ${cx + 36} ${cy + 36}" fill="none" stroke="${p.ink}" stroke-width="9" stroke-linecap="round"/>`,
        `<circle cx="${cx - 66}" cy="${cy + 26}" r="12" fill="${p.accent}" opacity="0.7"/><circle cx="${cx + 66}" cy="${cy + 26}" r="12" fill="${p.accent}" opacity="0.7"/>`,
      ].join(''));
    }
    case 'tap-timing/target':
      return svg(size, [
        `<circle cx="${cx}" cy="${cy}" r="${w * 0.46}" fill="${p.secondary}"/>`,
        `<circle cx="${cx}" cy="${cy}" r="${w * 0.33}" fill="${p.bg}"/>`,
        `<circle cx="${cx}" cy="${cy}" r="${w * 0.2}" fill="${p.secondary}"/>`,
        `<circle cx="${cx}" cy="${cy}" r="${w * 0.08}" fill="${p.accent}"/>`,
        `<circle cx="${cx - w * 0.15}" cy="${cy - w * 0.17}" r="${w * 0.07}" fill="#fff" opacity="0.55"/>`,
      ].join(''));
    case 'tap-timing/backdrop': {
      const kind = Math.floor(r() * 3);
      const marks: string[] = [];
      for (let i = 0; i < 40; i += 1) {
        const x = f2(r() * w);
        const y = f2(r() * h);
        if (kind === 0) marks.push(`<circle cx="${x}" cy="${y}" r="${f2(6 + r() * 30)}" fill="${p.primary}" opacity="${f2(0.08 + r() * 0.12)}"/>`);
        else if (kind === 1) marks.push(`<rect x="${x}" y="${y}" width="${f2(20 + r() * 60)}" height="8" rx="4" fill="${p.accent}" opacity="${f2(0.1 + r() * 0.15)}" transform="rotate(-25 ${x} ${y})"/>`);
        else marks.push(`<polygon points="${x},${y - 14} ${x + 12},${y + 8} ${x - 12},${y + 8}" fill="${p.secondary}" opacity="${f2(0.1 + r() * 0.15)}"/>`);
      }
      return svg(size, [
        `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient></defs>`,
        `<rect width="${w}" height="${h}" fill="url(#g)"/>`,
        ...marks,
        `<ellipse cx="${cx}" cy="${h * 0.62}" rx="${w * 0.7}" ry="${h * 0.05}" fill="${p.ink}" opacity="0.08"/>`,
      ].join(''));
    }
    case 'runner/runner': {
      const cap = r() < 0.5;
      return svg(size, [
        `<rect x="${cx - 36}" y="${cy - 52}" width="72" height="80" rx="18" fill="${p.primary}"/>`,
        cap ? `<path d="M ${cx - 40} ${cy - 40} h 80 a 40 40 0 0 0 -80 0 z" fill="${p.accent}"/><rect x="${cx - 48}" y="${cy - 44}" width="60" height="10" rx="5" fill="${p.accent}"/>` : `<rect x="${cx - 30}" y="${cy - 62}" width="60" height="18" rx="9" fill="${p.secondary}"/>`,
        `<circle cx="${cx + 14}" cy="${cy - 20}" r="7" fill="${p.ink}"/><circle cx="${cx + 16}" cy="${cy - 22}" r="2.5" fill="#fff"/>`,
        `<rect x="${cx + 4}" y="${cy - 2}" width="22" height="5" rx="2.5" fill="${p.ink}"/>`,
        `<rect x="${cx - 30}" y="${cy + 26}" width="20" height="30" rx="8" fill="${p.ink}"/><rect x="${cx + 10}" y="${cy + 22}" width="20" height="34" rx="8" fill="${p.ink}"/>`,
        `<rect x="${cx - 34}" y="${cy + 48}" width="28" height="10" rx="5" fill="${p.accent}"/><rect x="${cx + 8}" y="${cy + 48}" width="28" height="10" rx="5" fill="${p.accent}"/>`,
      ].join(''));
    }
    case 'runner/obstacle': {
      const spike = r() < 0.4;
      if (spike) {
        return svg(size, [
          `<polygon points="4,${h - 4} ${w / 2},6 ${w - 4},${h - 4}" fill="${p.secondary}"/>`,
          `<polygon points="${w * 0.3},${h - 4} ${w / 2},${h * 0.35} ${w * 0.7},${h - 4}" fill="${p.bg2}" opacity="0.6"/>`,
          `<rect x="0" y="${h - 10}" width="${w}" height="10" rx="3" fill="${p.ink}" opacity="0.5"/>`,
        ].join(''));
      }
      return svg(size, [
        `<rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="10" fill="${p.secondary}"/>`,
        `<rect x="14" y="14" width="${w - 28}" height="${h - 28}" rx="6" fill="none" stroke="${p.ink}" stroke-width="5" opacity="0.4"/>`,
        `<line x1="14" y1="14" x2="${w - 14}" y2="${h - 14}" stroke="${p.ink}" stroke-width="5" opacity="0.4"/><line x1="${w - 14}" y1="14" x2="14" y2="${h - 14}" stroke="${p.ink}" stroke-width="5" opacity="0.4"/>`,
      ].join(''));
    }
    case 'runner/coin':
      return svg(size, [
        `<circle cx="${cx}" cy="${cy}" r="${w * 0.46}" fill="${p.accent}"/>`,
        `<circle cx="${cx}" cy="${cy}" r="${w * 0.33}" fill="none" stroke="${p.ink}" stroke-width="3" opacity="0.35"/>`,
        `<polygon points="${cx},${cy - 14} ${cx + 4},${cy - 4} ${cx + 14},${cy - 3} ${cx + 6},${cy + 4} ${cx + 8},${cy + 14} ${cx},${cy + 9} ${cx - 8},${cy + 14} ${cx - 6},${cy + 4} ${cx - 14},${cy - 3} ${cx - 4},${cy - 4}" fill="${p.ink}" opacity="0.5"/>`,
        `<circle cx="${cx - 10}" cy="${cy - 11}" r="5" fill="#fff" opacity="0.6"/>`,
      ].join(''));
    case 'runner/ground': {
      const pebbles: string[] = [];
      for (let i = 0; i < 30; i += 1) pebbles.push(`<ellipse cx="${f2(r() * w)}" cy="${f2(40 + r() * (h - 50))}" rx="${f2(4 + r() * 8)}" ry="${f2(3 + r() * 4)}" fill="${p.ink}" opacity="0.18"/>`);
      const blades: string[] = [];
      for (let i = 0; i < 40; i += 1) {
        const x = f2(r() * w);
        blades.push(`<path d="M ${x} 22 q ${f2(r() * 8 - 4)} -14 ${f2(r() * 10 - 5)} -20" stroke="${p.accent}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
      }
      return svg(size, [`<rect width="${w}" height="${h}" fill="${p.bg2}"/>`, `<rect width="${w}" height="26" fill="${p.accent}"/>`, ...blades, ...pebbles].join(''));
    }
    case 'flick/puck': {
      const stripes = r() < 0.5;
      return svg(size, [
        `<circle cx="${cx}" cy="${cy}" r="${w * 0.46}" fill="${p.primary}"/>`,
        stripes
          ? `<path d="M ${cx - w * 0.46} ${cy} A ${w * 0.46} ${w * 0.46} 0 0 1 ${cx + w * 0.46} ${cy}" fill="none" stroke="${p.ink}" stroke-width="7" opacity="0.5"/><path d="M ${cx} ${cy - w * 0.46} A ${w * 0.46} ${w * 0.46} 0 0 0 ${cx} ${cy + w * 0.46}" fill="none" stroke="${p.ink}" stroke-width="7" opacity="0.5"/>`
          : `<circle cx="${cx}" cy="${cy}" r="${w * 0.22}" fill="${p.ink}" opacity="0.35"/>`,
        `<circle cx="${cx - w * 0.16}" cy="${cy - w * 0.18}" r="${w * 0.09}" fill="#fff" opacity="0.6"/>`,
      ].join(''));
    }
    case 'flick/goal':
      return svg(size, [
        `<rect x="${cx - 10}" y="8" width="20" height="60" rx="6" fill="${p.secondary}"/>`,
        `<rect x="${w * 0.2}" y="${h * 0.42}" width="${w * 0.6}" height="10" rx="5" fill="${p.secondary}"/>`,
        `<ellipse cx="${cx}" cy="${h * 0.55}" rx="${w * 0.42}" ry="${h * 0.1}" fill="none" stroke="${p.accent}" stroke-width="10"/>`,
        ...[0.25, 0.4, 0.5, 0.6, 0.75].map((k) => `<line x1="${w * k}" y1="${h * 0.6}" x2="${cx + (w * k - cx) * 0.6}" y2="${h * 0.92}" stroke="${p.ink}" stroke-width="3" opacity="0.5"/>`),
        `<path d="M ${w * 0.17} ${h * 0.92} Q ${cx} ${h} ${w * 0.83} ${h * 0.92}" fill="none" stroke="${p.ink}" stroke-width="3" opacity="0.5"/>`,
      ].join(''));
    case 'flick/wall': {
      const rows: string[] = [];
      const bh = 32;
      for (let y = 0; y < h; y += bh) {
        const offset = (y / bh) % 2 === 0 ? 0 : -w / 2;
        for (let x = offset; x < w; x += w) rows.push(`<rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${bh - 4}" rx="3" fill="${p.secondary}" opacity="${f2(0.8 + r() * 0.2)}"/>`);
      }
      return svg(size, [`<rect width="${w}" height="${h}" fill="${p.bg2}"/>`, ...rows].join(''));
    }
    default:
      return null;
  }
}

/** The poster's box: a phone-shaped still, the card's aspect on a Pixel-class phone. */
export const POSTER_SIZE: Size = { w: 540, h: 960 };

/** A library sprite (an SVG file) by the slot it fills; a missing slot draws the palette stand-in. */
export type Sprites = Readonly<Partial<Record<string, string>>>;

function ownSize(file: string): Size {
  const m = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(file);
  return { w: Number(m?.[1] ?? 100), h: Number(m?.[2] ?? 100) };
}

/**
 * The preview poster (step 12): a still of the game's scene, the picture the card shows from its
 * first paint until the clip or the live preview takes over. The scene's colours come from the
 * palette (they match the game's params: the sky of its time of day, its table); since step 19 the
 * characters, notes, goals, walls and ground are the game's own library sprites (`sprites`, slot to
 * SVG file, nested as they are), with the palette stand-ins for slots the game leaves empty.
 * Deterministic; step 22's recorder replaces it with the clip's first frame. Null for an unknown
 * template (the form fails loudly).
 */
export function posterFor(template: string, palette: Palette, seed: number, size: Size = POSTER_SIZE, sprites: Sprites = {}, params: Readonly<Record<string, unknown>> = {}): string | null {
  const r = rng(seed);
  const { w, h } = size;
  const cx = w / 2;
  const p = palette;
  const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>`;
  /** The slot's sprite in the box, or the stand-in when the game has none. */
  const pic = (slot: string, x: number, y: number, bw: number, bh: number, fallback: string, preserve?: string): string => {
    const file = sprites[slot];
    return file ? nest(svgBody(file), ownSize(file), x, y, bw, bh, preserve) : fallback;
  };
  switch (template) {
    case 'tap-timing': {
      const marks: string[] = [];
      for (let i = 0; i < 28; i += 1) marks.push(`<circle cx="${f2(r() * w)}" cy="${f2(r() * h)}" r="${f2(8 + r() * 34)}" fill="${p.primary}" opacity="${f2(0.06 + r() * 0.1)}"/>`);
      const zoneY = h * 0.72;
      const notes = [0.12, 0.3, 0.48].map((k) => {
        const y = h * k + (r() - 0.5) * 30;
        const fallback = `<circle cx="${cx}" cy="${f2(y)}" r="46" fill="${p.secondary}"/><circle cx="${cx}" cy="${f2(y)}" r="30" fill="${p.bg}"/><circle cx="${cx}" cy="${f2(y)}" r="16" fill="${p.secondary}"/><circle cx="${cx}" cy="${f2(y)}" r="6" fill="${p.accent}"/>`;
        return pic('target', cx - 50, y - 50, 100, 100, fallback);
      });
      const hero = [
        `<circle cx="${cx}" cy="${zoneY}" r="64" fill="${p.primary}"/>`,
        `<circle cx="${cx}" cy="${zoneY}" r="64" fill="none" stroke="${p.ink}" stroke-width="6" opacity="0.25"/>`,
        `<circle cx="${cx - 22}" cy="${zoneY - 8}" r="9" fill="${p.ink}"/><circle cx="${cx + 22}" cy="${zoneY - 8}" r="9" fill="${p.ink}"/>`,
        `<path d="M ${cx - 24} ${zoneY + 18} Q ${cx} ${zoneY + 44} ${cx + 24} ${zoneY + 18}" fill="none" stroke="${p.ink}" stroke-width="7" stroke-linecap="round"/>`,
      ].join('');
      // v1.2 step 3: the variants show on the poster (a game without them draws exactly the poster of before).
      const lanes = params.lanes === 'two' ? [cx - w * 0.17, cx + w * 0.17] : params.lanes === 'three' ? [cx - w * 0.28, cx + w * 0.28] : [];
      const laneCues = lanes.map((x, i) => `<rect x="${f2(x - 4)}" y="0" width="8" height="${h}" fill="${p.ink}" opacity="0.14"/><circle cx="${f2(x)}" cy="${f2(h * (0.22 + i * 0.16))}" r="34" fill="${p.secondary}"/><circle cx="${f2(x)}" cy="${f2(h * (0.22 + i * 0.16))}" r="12" fill="${p.accent}"/><circle cx="${f2(x)}" cy="${zoneY}" r="60" fill="none" stroke="${p.accent}" stroke-width="8" opacity="0.6"/>`);
      const holdCue = params.holds === true ? `<rect x="${f2((lanes[0] ?? cx) - 22)}" y="${f2(h * 0.38)}" width="44" height="${f2(h * 0.26)}" rx="22" fill="${p.primary}" opacity="0.85"/><circle cx="${f2(lanes[0] ?? cx)}" cy="${f2(h * 0.64)}" r="30" fill="${p.accent}"/>` : '';
      return svg(size, [
        sprites.backdrop ? pic('backdrop', 0, 0, w, h, '', 'xMidYMid slice') : gradient + marks.join(''),
        ...laneCues,
        holdCue,
        `<rect x="${cx - 4}" y="0" width="8" height="${h}" fill="${p.ink}" opacity="0.18"/>`,
        `<circle cx="${cx}" cy="${zoneY}" r="92" fill="none" stroke="${p.accent}" stroke-width="10" opacity="0.9"/>`,
        ...notes,
        pic('hero', cx - 80, zoneY - 80, 160, 160, hero),
        `<ellipse cx="${cx}" cy="${h * 0.9}" rx="${w * 0.42}" ry="${h * 0.03}" fill="${p.ink}" opacity="0.1"/>`,
      ].join(''));
    }
    case 'runner': {
      const groundY = h * 0.74;
      const hills: string[] = [];
      for (let i = 0; i < 5; i += 1) {
        const x = f2(i * (w / 4) + (r() - 0.5) * 60);
        hills.push(`<ellipse cx="${x}" cy="${groundY}" rx="${f2(120 + r() * 90)}" ry="${f2(60 + r() * 70)}" fill="${p.bg2}" opacity="0.7"/>`);
      }
      const coins = [0.46, 0.4, 0.37, 0.4, 0.46].map((k, i) => {
        const x = w * (0.52 + i * 0.09);
        const y = h * k;
        return pic('coin', x - 20, y - 20, 40, 40, `<circle cx="${f2(x)}" cy="${f2(y)}" r="16" fill="${p.accent}"/>`);
      });
      const rx = w * 0.3;
      // The ground strip at the engine's scale: 160 px tall per 720 wide, so one tile spans the poster.
      const strip = sprites.ground ? pic('ground', 0, groundY, w, (w * 160) / 720, '', 'none') : '';
      const ground = [`<rect x="0" y="${groundY}" width="${w}" height="${h - groundY}" fill="${p.bg2}"/>`, strip || `<rect x="0" y="${groundY}" width="${w}" height="22" fill="${p.accent}"/><rect x="0" y="${groundY + 22}" width="${w}" height="6" fill="${p.ink}" opacity="0.25"/>`];
      const crate = `<rect x="${f2(w * 0.68)}" y="${groundY - 88}" width="88" height="88" rx="12" fill="${p.secondary}"/><line x1="${f2(w * 0.68 + 14)}" y1="${groundY - 74}" x2="${f2(w * 0.68 + 74)}" y2="${groundY - 14}" stroke="${p.ink}" stroke-width="6" opacity="0.4"/>`;
      const runner = [
        `<rect x="${rx - 36}" y="${groundY - 136}" width="72" height="84" rx="18" fill="${p.primary}"/>`,
        `<circle cx="${rx + 14}" cy="${groundY - 104}" r="7" fill="${p.ink}"/>`,
        `<rect x="${rx - 30}" y="${groundY - 54}" width="20" height="34" rx="8" fill="${p.ink}"/><rect x="${rx + 10}" y="${groundY - 58}" width="20" height="38" rx="8" fill="${p.ink}"/>`,
      ].join('');
      // v1.2 step 3: the variants show on the poster: a bar to duck under, a wide gap and two arcs, the power-up.
      const bx = w * 0.5;
      const variantCues = [
        params.move === 'duck' ? `<rect x="${f2(bx + 10)}" y="0" width="6" height="${f2(groundY - 196)}" fill="${p.ink}" opacity="0.6"/><rect x="${f2(bx + 64)}" y="0" width="6" height="${f2(groundY - 196)}" fill="${p.ink}" opacity="0.6"/><rect x="${f2(bx)}" y="${f2(groundY - 200)}" width="80" height="48" rx="10" fill="${p.secondary}"/>` : '',
        params.move === 'double-jump' ? `<rect x="${f2(w * 0.42)}" y="${groundY}" width="${f2(w * 0.22)}" height="${h - groundY}" fill="${p.ink}" opacity="0.55"/><path d="M ${f2(w * 0.36)} ${groundY - 40} Q ${f2(w * 0.45)} ${groundY - 230} ${f2(w * 0.53)} ${groundY - 160} Q ${f2(w * 0.6)} ${groundY - 300} ${f2(w * 0.7)} ${groundY - 40}" fill="none" stroke="${p.ink}" stroke-width="6" stroke-dasharray="12 14" opacity="0.45" stroke-linecap="round"/>` : '',
        typeof params.powerup === 'string' && params.powerup !== 'none' ? `<circle cx="${f2(w * 0.86)}" cy="${f2(groundY - 70)}" r="30" fill="${p.ink}" opacity="0.5"/><circle cx="${f2(w * 0.86)}" cy="${f2(groundY - 70)}" r="24" fill="${p.accent}"/><circle cx="${f2(w * 0.86)}" cy="${f2(groundY - 70)}" r="11" fill="none" stroke="${p.ink}" stroke-width="5"/>` : '',
      ].filter(Boolean);
      return svg(size, [
        gradient,
        `<circle cx="${f2(w * 0.78)}" cy="${f2(h * 0.16)}" r="58" fill="${p.accent}" opacity="0.85"/>`,
        ...hills,
        ...ground,
        ...variantCues,
        ...coins,
        pic('obstacle', w * 0.68 - 6, groundY - 100, 100, 100, crate),
        `<ellipse cx="${rx}" cy="${groundY + 10}" rx="52" ry="8" fill="${p.ink}" opacity="0.2"/>`,
        pic('runner', rx - 80, groundY - 150, 160, 160, runner),
      ].join(''));
    }
    case 'flick': {
      const walls: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        const x = w * (0.2 + i * 0.3) + (r() - 0.5) * 40;
        const y = h * (0.34 + r() * 0.2);
        const wh = 120 + r() * 80;
        walls.push(pic('wall', x - 20, y, 40, wh, `<rect x="${f2(x) - 20}" y="${f2(y)}" width="40" height="${f2(wh)}" rx="8" fill="${p.secondary}"/>`, 'none'));
      }
      const puckY = h * 0.82;
      const goalY = h * 0.16;
      const goal = `<rect x="${cx - 10}" y="${goalY - 70}" width="20" height="60" rx="6" fill="${p.secondary}"/><ellipse cx="${cx}" cy="${goalY}" rx="78" ry="26" fill="none" stroke="${p.accent}" stroke-width="12"/>`;
      const puck = `<circle cx="${cx}" cy="${puckY}" r="48" fill="${p.primary}"/><circle cx="${cx}" cy="${puckY}" r="22" fill="${p.ink}" opacity="0.35"/><circle cx="${cx - 16}" cy="${puckY - 18}" r="9" fill="#fff" opacity="0.6"/>`;
      // v1.2 step 3: the variants show on the poster: arrows beside a sliding goal, streaks of wind.
      const flickCues = [
        params.wind === true ? [0.3, 0.42, 0.56, 0.68].map((k, i) => `<rect x="${f2(w * (0.12 + (i % 2) * 0.3))}" y="${f2(h * k)}" width="${f2(w * 0.34)}" height="6" rx="3" fill="#fff" opacity="0.45"/>`).join('') : '',
        params.moving === true ? `<path d="M ${cx - 150} ${goalY} l 34 -24 v 48 z M ${cx + 150} ${goalY} l -34 -24 v 48 z" fill="${p.ink}" opacity="0.5"/>` : '',
      ].filter(Boolean);
      return svg(size, [
        gradient,
        `<rect x="18" y="18" width="${w - 36}" height="${h - 36}" rx="28" fill="none" stroke="${p.bg2}" stroke-width="18"/>`,
        ...flickCues,
        pic('goal', cx - 100, goalY - 100, 200, 200, goal),
        ...walls,
        `<line x1="${cx}" y1="${puckY - 60}" x2="${cx}" y2="${goalY + 60}" stroke="${p.ink}" stroke-width="6" stroke-dasharray="14 18" opacity="0.4" stroke-linecap="round"/>`,
        pic('puck', cx - 52, puckY - 52, 104, 104, puck),
      ].join(''));
    }
    // v1.2 step 2, the text templates: their scene with the words as blank bars (a poster has no text).
    case 'quiz': {
      const sparks = Array.from({ length: 18 }, () => `<circle cx="${f2(r() * w)}" cy="${f2(r() * h * 0.24)}" r="${f2(3 + r() * 6)}" fill="${p.accent}" opacity="${f2(0.3 + r() * 0.5)}"/>`).join('');
      const bars = (x: number, y: number, bw: number, n: number, color: string) => Array.from({ length: n }, (_, i) => `<rect x="${f2(x)}" y="${f2(y + i * 34)}" width="${f2(i === n - 1 ? bw * 0.6 : bw)}" height="16" rx="8" fill="${color}" opacity="0.35"/>`).join('');
      const cardY = h * 0.26;
      const answers = [p.primary, p.secondary, p.accent, p.bg2].map((color, i) => {
        const y = h * 0.52 + i * 92;
        return `<rect x="46" y="${f2(y + 6)}" width="${w - 92}" height="74" rx="22" fill="${p.ink}" opacity="0.35"/><rect x="40" y="${f2(y)}" width="${w - 92}" height="74" rx="22" fill="${color}"/><circle cx="84" cy="${f2(y + 37)}" r="20" fill="#fff" opacity="0.9"/>${bars(120, y + 29, w * 0.42, 1, p.ink)}`;
      });
      return svg(size, [
        sprites.backdrop ? pic('backdrop', 0, 0, w, h, '', 'xMidYMid slice') : gradient,
        `<rect width="${w}" height="${h}" fill="${p.ink}" opacity="0.15"/>`,
        sparks,
        `<rect x="38" y="${f2(cardY + 8)}" width="${w - 72}" height="170" rx="26" fill="${p.ink}" opacity="0.35"/><rect x="32" y="${f2(cardY)}" width="${w - 72}" height="170" rx="26" fill="#fffaf0"/>`,
        bars(72, cardY + 50, w - 152, 3, p.ink),
        ...answers,
        pic('host', cx - 74, cardY - 150, 148, 148, `<circle cx="${cx}" cy="${f2(cardY - 76)}" r="62" fill="${p.accent}"/>`),
        `<rect x="${w - 150}" y="40" width="110" height="56" rx="16" fill="#fff"/><rect x="${w - 146}" y="44" width="102" height="48" rx="13" fill="#b6f542"/>`,
      ].join(''));
    }
    case 'story': {
      const stars = Array.from({ length: 16 }, () => `<circle cx="${f2(r() * w)}" cy="${f2(r() * h * 0.3)}" r="${f2(2 + r() * 4)}" fill="${p.accent}" opacity="${f2(0.3 + r() * 0.5)}"/>`).join('');
      const boxY = h * 0.56;
      const lines = Array.from({ length: 3 }, (_, i) => `<rect x="64" y="${f2(boxY + 34 + i * 34)}" width="${f2(i === 2 ? w * 0.45 : w - 128)}" height="16" rx="8" fill="${p.ink}" opacity="0.35"/>`).join('');
      const choices = [0, 1].map((i) => {
        const y = boxY + 176 + i * 84;
        return `<rect x="40" y="${f2(y)}" width="${w - 80}" height="66" rx="33" fill="${i ? p.secondary : p.primary}"/><rect x="${f2(w * 0.3)}" y="${f2(y + 25)}" width="${f2(w * 0.4)}" height="16" rx="8" fill="#fff" opacity="0.7"/>`;
      });
      return svg(size, [
        sprites.place ? pic('place', 0, 0, w, h, '', 'xMidYMid slice') : gradient,
        `<rect width="${w}" height="${h}" fill="${p.ink}" opacity="0.12"/>`,
        stars,
        sprites.who ? `<ellipse cx="${cx}" cy="${f2(boxY - 20)}" rx="90" ry="16" fill="${p.ink}" opacity="0.25"/>` + pic('who', cx - 120, boxY - 260, 240, 240, '') : '',
        `<rect x="38" y="${f2(boxY + 6)}" width="${w - 72}" height="150" rx="26" fill="${p.ink}" opacity="0.32"/><rect x="32" y="${f2(boxY)}" width="${w - 72}" height="150" rx="26" fill="#fff"/>`,
        lines,
        ...choices,
      ].join(''));
    }
    default:
      return null;
  }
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

/** The sound of one slot as a short 16 kHz 8-bit mono WAV, or null when the slot is unknown. */
export function wavFor(slot: string, seed: number): Uint8Array | null {
  const r = rng(seed);
  switch (slot) {
    case 'hit':
      return wav(0.12, (t) => Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 30));
    case 'miss':
      return wav(0.2, (t) => Math.sign(Math.sin(2 * Math.PI * 110 * t)) * 0.5 * Math.exp(-t * 12));
    case 'jump':
      return wav(0.16, (t) => Math.sin(2 * Math.PI * (300 + 1400 * t) * t) * Math.exp(-t * 14));
    case 'crash':
      return wav(0.3, (t) => (r() * 2 - 1) * Math.exp(-t * 10));
    case 'bounce':
      return wav(0.08, (t) => Math.sin(2 * Math.PI * 240 * t) * Math.exp(-t * 50));
    case 'score':
      return wav(0.3, (t) => (Math.sin(2 * Math.PI * 660 * t) + Math.sin(2 * Math.PI * (t < 0.15 ? 660 : 990) * t)) * 0.5 * Math.exp(-t * 8));
    // The 1.1.0 slots (step 19), for completeness: the catalog takes the library's versions.
    case 'pickup':
      return wav(0.12, (t) => Math.sin(2 * Math.PI * (t < 0.05 ? 1320 : 1980) * t) * Math.exp(-t * 20));
    case 'launch':
      return wav(0.16, (t) => ((r() * 2 - 1) * 0.4 + Math.sin(2 * Math.PI * (200 + 2000 * t) * t) * 0.6) * Math.exp(-t * 12));
    // v1.2 step 2, the text templates (for completeness, like the 1.1.0 slots).
    case 'right':
    case 'good':
      return wavFor('score', seed);
    case 'wrong':
      return wavFor('miss', seed);
    case 'tick':
    case 'choose':
      return wavFor('hit', seed);
    case 'over':
      return wav(0.5, (t) => Math.sign(Math.sin(2 * Math.PI * (t < 0.15 ? 392 : t < 0.3 ? 330 : 262) * t)) * 0.4 * Math.exp(-t * 4));
    default:
      return null;
  }
}

const RATE = 16000;

/** PCM 8-bit unsigned mono WAV of `seconds`, samples from `f(t)` in -1..1. */
export function wav(seconds: number, f: (t: number) => number): Uint8Array {
  const n = Math.round(seconds * RATE);
  const bytes = new Uint8Array(44 + n);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) bytes[offset + i] = s.charCodeAt(i);
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + n, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  ascii(36, 'data');
  view.setUint32(40, n, true);
  for (let i = 0; i < n; i += 1) {
    const v = Math.max(-1, Math.min(1, f(i / RATE)));
    bytes[44 + i] = Math.round(128 + v * 127);
  }
  return bytes;
}

export const escapeXml = esc;
