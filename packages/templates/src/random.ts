import { GAME_MOODS_MAX, MOODS } from '@sap/shared';
import type { Game, ParamValue } from './game';
import type { TemplateManifest } from './manifest';
import { expectedRunSeconds, lengthFor } from './vocabulary';

/** mulberry32: tiny, seedable, plenty for test data. Returns numbers in [0, 1). */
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

const WORDS = ['dash', 'pop', 'zoom', 'nap', 'moon', 'taco', 'wobble', 'pixel', 'comet', 'mango', 'robot', 'bubble', 'disco', 'snack'];
const CREATORS = ['harness', 'ada', 'kofi', 'mina'];

function pick<T>(r: () => number, list: ReadonlyArray<T>): T {
  const item = list[Math.floor(r() * list.length)];
  if (item === undefined) throw new Error('pick() needs a non-empty list');
  return item;
}

/** Random words that fit in `max` characters (at least one, cut if it must be). */
function words(r: () => number, max: number): string {
  let out = pick(r, WORDS);
  while (r() < 0.6) {
    const next = `${out} ${pick(r, WORDS)}`;
    if (next.length > max) break;
    out = next;
  }
  return out.slice(0, max);
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export interface RandomGameOptions {
  /** Fields to force, applied last. */
  overrides?: Partial<Game>;
}

/**
 * A valid game for `manifest`: the same one for the same seed. Some params and defaulted
 * texts are left out so the defaults path gets exercised too. Asset URLs point into the
 * catalog folder that step 7 fills; nothing is fetched here. Tags are moods from the vocabulary;
 * the length is the one the final levels' pacing gives (step 20), unless an override names one.
 */
export function randomGame(manifest: TemplateManifest, seed: number, options: RandomGameOptions = {}): Game {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

  const assets: Record<string, string> = {};
  for (const slot of manifest.assetSlots) {
    if (slot.optional && r() < 0.3) continue;
    assets[slot.id] = `/catalog/assets/${manifest.id}/${slot.id}-${int(1, 9)}.${slot.kind === 'image' ? 'svg' : 'wav'}`;
  }
  const texts: Record<string, string> = {};
  for (const slot of manifest.textSlots) {
    if (slot.default !== undefined && r() < 0.3) continue;
    texts[slot.id] = words(r, slot.max);
  }
  const params: Record<string, ParamValue> = {};
  for (const p of manifest.params) {
    if (r() < 0.2) continue;
    if (p.type === 'number') params[p.id] = round6(p.min + int(0, Math.floor((p.max - p.min) / p.step + 1e-9)) * p.step);
    else if (p.type === 'boolean') params[p.id] = r() < 0.5;
    else params[p.id] = pick(r, p.choices).id;
  }
  const levels = Array.from({ length: int(manifest.levels.min, manifest.levels.max) }, () => ({
    pattern: pick(r, manifest.levelPatterns).id,
    seed: int(0, 9999),
  }));
  const tags = [...new Set(Array.from({ length: int(1, GAME_MOODS_MAX) }, () => pick(r, MOODS)))];
  const title = words(r, 24).replace(/\b\w/g, (c) => c.toUpperCase());
  const creator = pick(r, CREATORS);
  r(); // the draw that picked the length before step 20: kept so the draws after it stay the same per seed

  const game: Game = {
    id: `${manifest.id}-${seed}`,
    template: manifest.id,
    version: manifest.version,
    title,
    creator,
    source: 'engine',
    tags,
    length: 'short',
    assets,
    params,
    texts,
    levels,
    ...options.overrides,
  };
  if (options.overrides?.length === undefined) game.length = lengthFor(expectedRunSeconds(manifest, game.levels)) ?? 'medium';
  return game;
}
