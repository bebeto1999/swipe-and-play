import { GAME_MOODS_MAX, MOODS } from '@sap/shared';
import { RULE_COOLDOWN_CHOICES, RULE_EFFECT_VALUES, type RuleCard } from './cards';
import type { GameContent, QuizSpec, StoryScene, StorySpec } from './content';
import type { Game, ParamValue } from './game';
import type { TemplateManifest } from './manifest';
import { laneCount, levelSeconds, paintSpots, type PaintPiece } from './paint';
import { triggerRange } from './paintEdit';
import { isVariantParam, variantParams } from './variant';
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
  /**
   * v1.2 step 4: also paint some levels and draw rule cards (`paint.ts`, `cards.ts`) for a template that takes
   * them, after every other draw (so the same seed draws the same game as before, plus these). Off by default:
   * the games of every older seed stay exactly as they were.
   */
  advanced?: boolean;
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
    // v1.2 step 3: the variant params are drawn last (below), so the draws of every seed before them stay the same.
    if (isVariantParam(manifest, p.id)) continue;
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
  // v1.2 step 3: the variants, drawn after the rest (left out a fifth of the time: the defaults path), unless the params are given.
  if (options.overrides?.params === undefined) {
    for (const p of variantParams(manifest)) {
      if (r() < 0.2) continue;
      game.params[p.id] = p.type === 'boolean' ? r() < 0.5 : pick(r, p.choices).id;
    }
  }
  // v1.2 step 2: a text template's content, drawn after everything else (the draws above stay the same per seed).
  if (manifest.content && options.overrides?.content === undefined) game.content = randomContent(manifest.content, r);
  if (options.overrides?.length === undefined) game.length = lengthFor(expectedRunSeconds(manifest, game.levels, game)) ?? 'medium';
  // v1.2 step 4: painted levels and rule cards, drawn after everything else and only when asked for.
  if (options.advanced) {
    if (manifest.paint && options.overrides?.levels === undefined) game.levels = randomPainting(manifest, game, r);
    if (manifest.rules && options.overrides?.rules === undefined) {
      const cards = randomCards(manifest, game, r);
      if (cards.length) game.rules = cards;
    }
  }
  return game;
}

/** Random valid content for a spec: questions with distinct answers, or a story graph every scene of which is reached and reaches an ending. */
export function randomContent(spec: QuizSpec | StorySpec, r: () => number): GameContent {
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  if (spec.kind === 'quiz') {
    const questions = Array.from({ length: int(spec.questions.min, spec.questions.max) }, () => {
      const count = int(spec.answers.min, spec.answers.max);
      const answers = Array.from({ length: count }, (_, j) => `${words(r, spec.answerMax - 3)} ${j + 1}`);
      return { text: `${words(r, spec.questionMax - 1)}?`, answers, correct: int(0, count - 1) };
    });
    return { kind: 'quiz', questions };
  }
  const n = int(spec.scenes.min, Math.min(spec.scenes.max, 8));
  const id = (i: number) => `s${i + 1}`;
  // Endings last; the chain 0 → 1 → … → the first ending reaches every scene before the endings.
  const wantEndings = int(spec.endings.min, Math.min(spec.endings.max, n - 1));
  const counts = Array.from({ length: n }, () => int(spec.choices.min, spec.choices.max));
  const nonEnd = n - wantEndings;
  const spare: Array<[number, number]> = [];
  for (let i = 0; i < nonEnd; i += 1) for (let c = 1; c < (counts[i] ?? 0); c += 1) spare.push([i, c]);
  const endings = Math.min(wantEndings, spare.length + 1);
  const firstEnding = n - endings;
  const scenes: StoryScene[] = Array.from({ length: n }, (_, i) => {
    const scene: StoryScene = { id: id(i), place: pick(r, spec.places), text: words(r, spec.textMax) };
    if (spec.characters.length && r() < 0.6) scene.who = pick(r, spec.characters);
    if (i >= firstEnding) scene.ending = i === firstEnding || r() < 0.5 ? 'good' : 'other';
    else scene.choices = Array.from({ length: counts[i] ?? spec.choices.min }, (_, c) => ({ text: words(r, spec.choiceMax), to: id(c === 0 ? i + 1 : int(i + 1, n - 1)) }));
    return scene;
  });
  // Every ending after the first gets a way in from a spare choice; a spare left over may loop back.
  spare.forEach(([i, c], k) => {
    const choice = scenes[i]?.choices?.[c];
    if (!choice) return;
    if (k < endings - 1) choice.to = id(firstEnding + 1 + k);
    else if (r() < 0.2) choice.to = id(int(0, i));
  });
  return { kind: 'story', scenes };
}

/** v1.2 step 4: some of the game's levels painted (a few pieces on free spots of the grid, within the limits); the others stay built. */
export function randomPainting(manifest: TemplateManifest, game: Pick<Game, 'levels' | 'params'>, r: () => number): Game['levels'] {
  const spec = manifest.paint;
  if (!spec) return game.levels;
  const lanes = laneCount(manifest, game.params);
  let total = 0;
  return game.levels.map((level) => {
    if (r() < 0.4) return level;
    const spots = paintSpots(spec, levelSeconds(manifest, level));
    const want = Math.min(spec.perLevel, spec.max - total, Math.floor(r() * 13));
    const taken = new Set<string>();
    const pieces: PaintPiece[] = [];
    for (let k = 0; k < want * 3 && pieces.length < want; k += 1) {
      const at = pick(r, spots);
      const lane = spec.lanes ? Math.floor(r() * lanes) : 0;
      const key = `${at}:${lane}`;
      const kind = pick(r, spec.kinds).id;
      if (taken.has(key)) continue;
      taken.add(key);
      pieces.push(spec.lanes ? { at, kind, lane } : { at, kind });
    }
    total += pieces.length;
    pieces.sort((a, b) => a.at - b.at || (a.lane ?? 0) - (b.lane ?? 0));
    return { ...level, pieces };
  });
}

/** v1.2 step 4: up to the template's maximum of whole rule cards from its own triggers and effects. */
export function randomCards(manifest: TemplateManifest, game: Pick<Game, 'levels'>, r: () => number): RuleCard[] {
  const spec = manifest.rules;
  if (!spec) return [];
  const count = Math.floor(r() * (spec.max + 1));
  return Array.from({ length: count }, () => {
    const when = pick(r, spec.triggers);
    const range = triggerRange(when, game.levels.length);
    const steps = Math.floor((range.max - range.min) / range.step + 1e-9);
    const value = round6(range.min + Math.floor(r() * (steps + 1)) * range.step);
    const effect = pick(r, spec.effects);
    const values = RULE_EFFECT_VALUES[effect];
    const card: RuleCard = { when, value, effect };
    if (values.length) card.to = pick(r, values);
    if (when !== 'level' && r() < 0.3) card.cooldown = pick(r, RULE_COOLDOWN_CHOICES);
    return card;
  });
}
