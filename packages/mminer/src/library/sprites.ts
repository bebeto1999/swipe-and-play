/**
 * Library sprites: drawn with Canvas 2D in the studio's palette, so they add bytes only when used
 * (the PNG is made the moment one is dropped into a scene).
 */

export interface LibrarySprite {
  id: string;
  name: string;
  set: string;
  /** Pixel size of the square image. */
  size: number;
  draw(ctx: CanvasRenderingContext2D, size: number): void;
}

const AMBER = '#F2B33D', AMBER_DARK = '#B8831D', ACCENT = '#FFD27A', RED = '#E05A5A', RED_DARK = '#9C3434', GREEN = '#58A77D', GREEN_DARK = '#2F5A45';
const BLUE = '#4C8DFF', BLUE_DARK = '#2F5AA8', PURPLE = '#8B6FE8', PURPLE_LIGHT = '#B7A4F5', PURPLE_DARK = '#5C45B5', WHITE = '#F2F3F5', INK = '#14161B', GREY = '#A6ACB8', GREY_DARK = '#5A6070', WOOD = '#7A5230', WOOD_DARK = '#4E3119';

type Pt = [number, number];

function shape(ctx: CanvasRenderingContext2D, u: number, fill: string | null, stroke: string | null, lw: number, path: () => void) {
  ctx.beginPath();
  path();
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw * u; ctx.stroke(); }
}
function circle(ctx: CanvasRenderingContext2D, u: number, x: number, y: number, r: number, fill: string | null, stroke: string | null = null, lw = 4) {
  shape(ctx, u, fill, stroke, lw, () => ctx.arc(x * u, y * u, r * u, 0, Math.PI * 2));
}
function ellipse(ctx: CanvasRenderingContext2D, u: number, x: number, y: number, rx: number, ry: number, rot: number, fill: string | null, stroke: string | null = null, lw = 4) {
  shape(ctx, u, fill, stroke, lw, () => ctx.ellipse(x * u, y * u, rx * u, ry * u, rot, 0, Math.PI * 2));
}
function poly(ctx: CanvasRenderingContext2D, u: number, pts: Pt[], fill: string | null, stroke: string | null = null, lw = 4) {
  shape(ctx, u, fill, stroke, lw, () => { pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * u, y * u) : ctx.moveTo(x * u, y * u))); });
}
function roundRect(ctx: CanvasRenderingContext2D, u: number, x: number, y: number, w: number, h: number, r: number, fill: string | null, stroke: string | null = null, lw = 4) {
  shape(ctx, u, fill, stroke, lw, () => ctx.roundRect(x * u, y * u, w * u, h * u, r * u));
}
function starPts(cx: number, cy: number, outer: number, inner: number, n = 5): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

/** All draw functions work in a 100 × 100 box; `u` scales to the real size. */
export const SPRITES: LibrarySprite[] = [
  {
    id: 'coin', name: 'Coin', set: 'Pickups', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      circle(ctx, u, 50, 50, 44, AMBER, AMBER_DARK, 5);
      circle(ctx, u, 50, 50, 31, null, ACCENT, 4);
      ellipse(ctx, u, 37, 37, 7, 13, -0.5, 'rgba(255,255,255,0.45)');
      poly(ctx, u, [[44, 34], [56, 34], [56, 66], [44, 66]], AMBER_DARK);
      poly(ctx, u, [[40, 40], [60, 40], [60, 46], [40, 46]], AMBER_DARK);
      poly(ctx, u, [[40, 54], [60, 54], [60, 60], [40, 60]], AMBER_DARK);
    },
  },
  {
    id: 'star', name: 'Star', set: 'Pickups', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      poly(ctx, u, starPts(50, 53, 46, 20), ACCENT, AMBER_DARK, 5);
      poly(ctx, u, starPts(50, 53, 24, 10), 'rgba(255,255,255,0.35)');
    },
  },
  {
    id: 'heart', name: 'Heart', set: 'Pickups', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      shape(ctx, u, RED, RED_DARK, 4, () => {
        ctx.moveTo(50 * u, 88 * u);
        ctx.bezierCurveTo(10 * u, 60 * u, 6 * u, 26 * u, 30 * u, 17 * u);
        ctx.bezierCurveTo(42 * u, 12 * u, 50 * u, 24 * u, 50 * u, 30 * u);
        ctx.bezierCurveTo(50 * u, 24 * u, 58 * u, 12 * u, 70 * u, 17 * u);
        ctx.bezierCurveTo(94 * u, 26 * u, 90 * u, 60 * u, 50 * u, 88 * u);
      });
      ellipse(ctx, u, 33, 33, 7, 5, -0.6, 'rgba(255,255,255,0.4)');
    },
  },
  {
    id: 'gem', name: 'Gem', set: 'Pickups', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      poly(ctx, u, [[50, 8], [86, 36], [50, 92], [14, 36]], PURPLE, PURPLE_DARK, 4);
      poly(ctx, u, [[50, 8], [86, 36], [14, 36]], PURPLE_LIGHT, PURPLE_DARK, 3);
      poly(ctx, u, [[32, 36], [68, 36], [50, 92]], 'rgba(255,255,255,0.14)');
      poly(ctx, u, [[30, 18], [44, 14], [36, 26]], 'rgba(255,255,255,0.6)');
    },
  },
  {
    id: 'ball', name: 'Ball', set: 'Things', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      circle(ctx, u, 50, 50, 44, WHITE, INK, 4);
      ctx.strokeStyle = INK; ctx.lineWidth = 4 * u;
      ctx.beginPath(); ctx.arc(50 * u, -16 * u, 76 * u, 0.95, Math.PI - 0.95); ctx.stroke();
      ctx.beginPath(); ctx.arc(50 * u, 116 * u, 76 * u, Math.PI + 0.95, -0.95); ctx.stroke();
      circle(ctx, u, 50, 50, 10, INK);
      ellipse(ctx, u, 32, 30, 8, 5, -0.7, 'rgba(0,0,0,0.08)');
    },
  },
  {
    id: 'cloud', name: 'Cloud', set: 'Scenery', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      const draw = (dy: number, color: string) => {
        circle(ctx, u, 30, 60 + dy, 18, color);
        circle(ctx, u, 48, 46 + dy, 24, color);
        circle(ctx, u, 68, 54 + dy, 20, color);
        circle(ctx, u, 80, 64 + dy, 14, color);
        roundRect(ctx, u, 24, 58 + dy, 64, 22, 10, color);
      };
      draw(4, '#C9D2DE');
      draw(0, WHITE);
    },
  },
  {
    id: 'arrow', name: 'Arrow', set: 'Things', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      poly(ctx, u, [[10, 38], [56, 38], [56, 18], [92, 50], [56, 82], [56, 62], [10, 62]], WHITE, INK, 5);
    },
  },
  {
    id: 'spike', name: 'Spike', set: 'Hazards', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      poly(ctx, u, [[8, 94], [50, 6], [92, 94]], GREY, GREY_DARK, 4);
      poly(ctx, u, [[50, 6], [92, 94], [50, 94]], 'rgba(0,0,0,0.28)');
      poly(ctx, u, [[4, 94], [96, 94], [96, 100], [4, 100]], GREY_DARK);
    },
  },
  {
    id: 'platform', name: 'Platform tile', set: 'Scenery', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      roundRect(ctx, u, 6, 30, 88, 64, 8, WOOD, WOOD_DARK, 4);
      for (const [x, y] of [[22, 58], [48, 70], [72, 56], [36, 82], [64, 84]] as Pt[]) circle(ctx, u, x, y, 3, WOOD_DARK);
      roundRect(ctx, u, 6, 20, 88, 22, 8, GREEN, GREEN_DARK, 4);
      poly(ctx, u, [[20, 22], [26, 10], [32, 22]], GREEN);
      poly(ctx, u, [[56, 22], [62, 8], [68, 22]], GREEN);
      poly(ctx, u, [[78, 22], [83, 12], [88, 22]], GREEN);
    },
  },
  {
    id: 'bird', name: 'Bird', set: 'Creatures', size: 256,
    draw(ctx, S) {
      const u = S / 100;
      poly(ctx, u, [[20, 52], [4, 40], [10, 66]], BLUE_DARK, BLUE_DARK, 3);
      ellipse(ctx, u, 50, 56, 32, 25, 0, BLUE, BLUE_DARK, 4);
      ellipse(ctx, u, 42, 58, 20, 11, -0.45, BLUE_DARK);
      circle(ctx, u, 72, 40, 16, BLUE, BLUE_DARK, 4);
      poly(ctx, u, [[86, 40], [99, 46], [86, 51]], AMBER, AMBER_DARK, 2);
      circle(ctx, u, 77, 37, 4.5, INK);
      circle(ctx, u, 78.5, 35.5, 1.6, WHITE);
      ellipse(ctx, u, 56, 70, 10, 6, 0.2, 'rgba(255,255,255,0.18)');
    },
  },
];

export function librarySprite(id: string): LibrarySprite | undefined {
  return SPRITES.find((s) => s.id === id);
}

/** Draws the sprite on a fresh canvas. */
export function renderSprite(s: LibrarySprite, size = s.size): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  s.draw(ctx, size);
  return c;
}

/** The sprite as a PNG blob (what goes into the project when it is used). */
export function spriteBlob(s: LibrarySprite, size = s.size): Promise<Blob> {
  const c = renderSprite(s, size);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the sprite'))), 'image/png'));
}
