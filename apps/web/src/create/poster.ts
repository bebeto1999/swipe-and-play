import { POSTER_MAX_BYTES, POSTER_SIZE, isPhotoPath, isScreenedPhotoPath } from '@sap/shared';
import type { Game, TemplateManifest } from '@sap/templates';

/**
 * The poster a creator game goes live with (v1.2 step 1, `crpub01`: poster first, the clip later). Drawn on
 * the device at Publish, a template-specific stand-in of the game's scene: its own pictures (library art,
 * or the creator's checked picture) on the colours its params pick (the runner's time of day, the flick
 * table, the tap-timing beat style), laid out like the catalog's drawn posters (`tools/catalog-form`
 * `posterFor`), phone-shaped (`POSTER_SIZE`). Not the engine's first frame: that is the title card, and the
 * engine runs in a cross-origin sandboxed frame the editor cannot read. The live engine preview plays over
 * it on the card; the recorder's clip replaces both later.
 *
 * `posterPlan` is pure (the layout); `renderPoster` draws a plan on a canvas and encodes it (WebP, PNG where
 * the browser has no WebP encoder) under `POSTER_MAX_BYTES`, or answers null (no canvas, a picture that did
 * not load, too big): the game then goes live without a poster and the live preview shows from the start.
 * Pictures load from this origin (`/library/...`, never tainting the canvas) or from the device's own copy
 * of a creator's picture (a data URL).
 */
export interface PosterSprite {
  /** The slot the picture fills (its path in the game's assets). */
  slot: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** contain: the whole picture in the box; cover: the box filled; stretch: the box exactly (a ground strip). */
  fit: 'contain' | 'cover' | 'stretch';
}

export interface PosterPlan {
  width: number;
  height: number;
  /** The scene's sky or table, top to bottom. */
  top: string;
  bottom: string;
  /** A band at the foot (the runner's ground), or none. */
  ground?: { y: number; color: string };
  sprites: PosterSprite[];
}

const W = POSTER_SIZE.width;
const H = POSTER_SIZE.height;
/** The catalog's posters are drawn at 540 × 960; these boxes are theirs at this size. */
const S = W / 540;

const RUNNER_THEMES: Readonly<Record<string, { top: string; bottom: string; ground: string }>> = {
  day: { top: '#5cc1ff', bottom: '#bfe9ff', ground: '#8a5a2b' },
  dusk: { top: '#3a2850', bottom: '#ff8c5a', ground: '#4a2a3a' },
  night: { top: '#0b1020', bottom: '#1b2a4a', ground: '#1e2a1a' },
};
const FLICK_TABLES: Readonly<Record<string, { top: string; bottom: string }>> = {
  felt: { top: '#2f8a52', bottom: '#1f5e38' },
  ice: { top: '#7fc4e8', bottom: '#3f86b8' },
  sand: { top: '#e3b878', bottom: '#b98646' },
};
const BEAT_STYLES: Readonly<Record<string, string>> = { pulse: '#1b1033', ring: '#0f2a2a', bounce: '#2a1a0f' };
const QUIZ_STYLES: Readonly<Record<string, string>> = { show: '#2a1f4f', paper: '#3a3530', neon: '#120a2e' };

const choice = (game: Pick<Game, 'params'>, id: string): string => {
  const value = game.params[id];
  return typeof value === 'string' ? value : '';
};

const box = (slot: string, x: number, y: number, w: number, h: number, fit: PosterSprite['fit'] = 'contain'): PosterSprite => ({ slot, x: Math.round(x * S), y: Math.round(y * S), w: Math.round(w * S), h: Math.round(h * S), fit });

/** The layout of a game's poster: its scene's colours and where each of its pictures goes. */
export function posterPlan(manifest: Pick<TemplateManifest, 'id' | 'assetSlots'>, game: Pick<Game, 'params' | 'assets'> & Partial<Pick<Game, 'content'>>): PosterPlan {
  const has = (slot: string) => typeof game.assets[slot] === 'string' && game.assets[slot] !== '';
  const keep = (sprites: PosterSprite[]) => sprites.filter((sprite) => has(sprite.slot));
  const w = 540;
  const h = 960;
  const cx = w / 2;
  switch (manifest.id) {
    case 'runner': {
      const theme = RUNNER_THEMES[choice(game, 'theme')] ?? RUNNER_THEMES.day!;
      const groundY = h * 0.74;
      const coins = [0.46, 0.4, 0.37, 0.4, 0.46].map((k, i) => box('coin', w * (0.52 + i * 0.09) - 20, h * k - 20, 40, 40));
      return {
        width: W,
        height: H,
        top: theme.top,
        bottom: theme.bottom,
        ground: { y: Math.round(groundY * S), color: theme.ground },
        sprites: keep([box('ground', 0, groundY, w, (w * 160) / 720, 'stretch'), ...coins, box('obstacle', w * 0.68 - 6, groundY - 100, 100, 100), box('runner', w * 0.3 - 80, groundY - 150, 160, 160)]),
      };
    }
    case 'flick': {
      const table = FLICK_TABLES[choice(game, 'table')] ?? FLICK_TABLES.felt!;
      const puckY = h * 0.82;
      const goalY = h * 0.16;
      const walls = [0.2, 0.5, 0.8].map((k, i) => box('wall', w * k - 20, h * (0.36 + i * 0.06), 40, 150, 'stretch'));
      return { width: W, height: H, top: table.top, bottom: table.bottom, sprites: keep([box('goal', cx - 100, goalY - 100, 200, 200), ...walls, box('puck', cx - 52, puckY - 52, 104, 104)]) };
    }
    case 'tap-timing': {
      const bg = BEAT_STYLES[choice(game, 'beat')] ?? BEAT_STYLES.pulse!;
      const zoneY = h * 0.72;
      const notes = [0.12, 0.3, 0.48].map((k) => box('target', cx - 50, h * k - 50, 100, 100));
      return { width: W, height: H, top: bg, bottom: bg, sprites: keep([box('backdrop', 0, 0, w, h, 'cover'), ...notes, box('hero', cx - 80, zoneY - 80, 160, 160)]) };
    }
    // v1.2 step 2, the text templates: the scene behind, the host or the first scene's character over it.
    case 'quiz': {
      const style = QUIZ_STYLES[choice(game, 'style')] ?? QUIZ_STYLES.show!;
      return { width: W, height: H, top: style, bottom: style, sprites: keep([box('backdrop', 0, 0, w, h, 'cover'), box('host', cx - 110, h * 0.3 - 110, 220, 220)]) };
    }
    case 'story': {
      const first = game.content?.kind === 'story' ? game.content.scenes[0] : undefined;
      const place = first?.place ?? 'outside';
      const sprites = [box(place, 0, 0, w, h, 'cover'), ...(first?.who ? [box(first.who, cx - 130, h * 0.36 - 130, 260, 260)] : [])];
      return { width: W, height: H, top: '#2b2140', bottom: '#14110f', sprites: keep(sprites) };
    }
    default: {
      // A template without its own layout (a new one): its first picture, large, on the paper's warm dark.
      const first = manifest.assetSlots.find((slot) => slot.kind === 'image' && has(slot.id));
      return { width: W, height: H, top: '#2b2622', bottom: '#14110f', sprites: first ? [box(first.id, cx - 160, h * 0.5 - 160, 320, 320)] : [] };
    }
  }
}

/** The part of a 2D context the poster draws with. */
export interface PosterContext {
  fillStyle: unknown;
  fillRect(x: number, y: number, w: number, h: number): void;
  drawImage(image: never, dx: number, dy: number, dw: number, dh: number): void;
  drawImage(image: never, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(offset: number, color: string): void };
}

export interface PosterCanvas {
  width: number;
  height: number;
  getContext(kind: '2d'): PosterContext | null;
  toDataURL(type: string, quality?: number): string;
}

/** A loaded picture: something the context draws, with its own size. */
export interface PosterImage {
  image: unknown;
  width: number;
  height: number;
}

export interface PosterDeps {
  canvas: () => PosterCanvas | null;
  /** The picture at `src` (a same-origin path or a data URL), or a rejection. */
  load: (src: string) => Promise<PosterImage>;
}

/** The poster's encoded size in bytes, from its data URL. */
export const dataUrlBytes = (url: string): number => {
  const base64 = url.slice(url.indexOf(',') + 1);
  return Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
};

/** Qualities tried in turn until the poster fits its budget. */
export const POSTER_QUALITIES = [0.86, 0.72, 0.58] as const;

/**
 * Draws a plan with the game's pictures (`sources`: slot → where to load it) and encodes it. Null when there
 * is no canvas, a picture fails to load, or nothing fits the budget.
 */
export async function renderPoster(plan: PosterPlan, sources: Readonly<Record<string, string>>, deps: PosterDeps): Promise<string | null> {
  const canvas = deps.canvas();
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return null;
  canvas.width = plan.width;
  canvas.height = plan.height;
  const gradient = context.createLinearGradient(0, 0, 0, plan.height);
  gradient.addColorStop(0, plan.top);
  gradient.addColorStop(1, plan.bottom);
  context.fillStyle = gradient;
  context.fillRect(0, 0, plan.width, plan.height);
  if (plan.ground) {
    context.fillStyle = plan.ground.color;
    context.fillRect(0, plan.ground.y, plan.width, plan.height - plan.ground.y);
  }
  const wanted = [...new Set(plan.sprites.map((sprite) => sources[sprite.slot]).filter((src): src is string => typeof src === 'string'))];
  let loaded: Map<string, PosterImage>;
  try {
    loaded = new Map(await Promise.all(wanted.map(async (src) => [src, await deps.load(src)] as const)));
  } catch {
    return null;
  }
  for (const sprite of plan.sprites) {
    const src = sources[sprite.slot];
    const picture = src ? loaded.get(src) : undefined;
    if (!picture || picture.width <= 0 || picture.height <= 0) continue;
    const image = picture.image as never;
    if (sprite.fit === 'stretch') {
      context.drawImage(image, sprite.x, sprite.y, sprite.w, sprite.h);
    } else if (sprite.fit === 'cover') {
      const scale = Math.max(sprite.w / picture.width, sprite.h / picture.height);
      const sw = sprite.w / scale;
      const sh = sprite.h / scale;
      context.drawImage(image, (picture.width - sw) / 2, (picture.height - sh) / 2, sw, sh, sprite.x, sprite.y, sprite.w, sprite.h);
    } else {
      const scale = Math.min(sprite.w / picture.width, sprite.h / picture.height);
      const dw = picture.width * scale;
      const dh = picture.height * scale;
      context.drawImage(image, sprite.x + (sprite.w - dw) / 2, sprite.y + (sprite.h - dh) / 2, dw, dh);
    }
  }
  for (const quality of POSTER_QUALITIES) {
    const webp = canvas.toDataURL('image/webp', quality);
    const url = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
    if (dataUrlBytes(url) <= POSTER_MAX_BYTES) return url;
    if (!webp.startsWith('data:image/webp')) return null;
  }
  return null;
}

/** Where each of the game's pictures loads from for the poster: library paths on this origin, the creator's pictures from the device's copy. */
export function posterSources(manifest: Pick<TemplateManifest, 'assetSlots'>, game: Pick<Game, 'assets'>, photos: Readonly<Record<string, string>> = {}): Record<string, string> {
  const sources: Record<string, string> = {};
  for (const slot of manifest.assetSlots) {
    if (slot.kind !== 'image') continue;
    const path = game.assets[slot.id];
    if (typeof path !== 'string' || !path) continue;
    const own: boolean = isPhotoPath(path) || isScreenedPhotoPath(path);
    if (own) {
      const data = photos[path];
      if (data) sources[slot.id] = data;
    } else if (path.startsWith('/library/')) sources[slot.id] = path;
  }
  return sources;
}

/** The browser's canvas and image loading. */
export const browserPosterDeps: PosterDeps = {
  canvas: () => (typeof document === 'undefined' ? null : (document.createElement('canvas') as unknown as PosterCanvas)),
  load: (src) =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve({ image, width: image.naturalWidth || 256, height: image.naturalHeight || 256 });
      image.onerror = () => reject(new Error(`the picture ${src.slice(0, 40)} did not load`));
      image.src = src;
    }),
};

/** The poster of a game about to be published (a data URL), or null. Never rejects. */
export async function makePoster(manifest: TemplateManifest, game: Game, photos: Readonly<Record<string, string>> = {}, deps: PosterDeps = browserPosterDeps): Promise<string | null> {
  try {
    return await renderPoster(posterPlan(manifest, game), posterSources(manifest, game, photos), deps);
  } catch {
    return null;
  }
}
