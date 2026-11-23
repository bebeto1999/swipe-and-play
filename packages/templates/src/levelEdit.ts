import type { RuleCard } from './cards';
import { addLevel, levelRules, moveLevel, removeLevel } from './editor';
import type { Game, GameLevel } from './game';
import type { TemplateManifest } from './manifest';

/**
 * v1.2 step 5 (`credit0`): the level list's moves on a whole DRAFT, so what belongs to a level follows it. A
 * level's painted pieces live on the level itself (they travel with it by construction); a rule card that names
 * a level by its NUMBER (`{when: 'level', value: n}`, 1 the first) is renumbered to where that level went:
 *
 * - moved: the card follows its level to the new place;
 * - duplicated: the copy goes right after the original, with the same pattern, seed and pieces (the same level
 *   again); the cards of the levels after it shift on by one, the original keeps its own (the copy gets none);
 * - deleted: the cards of the deleted level go with it, those of the levels after it shift back by one;
 * - added: at the end, nothing to renumber.
 *
 * Each returns the new draft, or null when the manifest's bounds refuse the move (`levelRules`), an index is out
 * of range, or (duplicate) the copy's pieces would pass the game's painted maximum. The editor's form, its level
 * chips and the painter all edit levels through these, so the two views never disagree.
 */

type LevelGame = Pick<Game, 'levels'> & Partial<Pick<Game, 'rules'>>;
type LevelManifest = Pick<TemplateManifest, 'levels' | 'levelPatterns'> & Partial<Pick<TemplateManifest, 'paint'>>;

/**
 * The cards renumbered by `place` (the old 0-based level index to its new one, or null: the level is gone and its
 * cards with it); every other card is kept as it is.
 */
export function remapLevelCards(rules: readonly RuleCard[] | undefined, place: (index: number) => number | null): RuleCard[] | undefined {
  if (!rules) return undefined;
  const out: RuleCard[] = [];
  for (const card of rules) {
    if (card.when !== 'level') {
      out.push(card);
      continue;
    }
    const to = place(card.value - 1);
    if (to !== null) out.push({ ...card, value: to + 1 });
  }
  return out;
}

/** The draft with these levels and cards (no `rules` key once the last card went). */
function withLevels<G extends LevelGame>(game: G, levels: GameLevel[], rules: RuleCard[] | undefined): G {
  const next = { ...game, levels };
  if (rules && rules.length) next.rules = rules;
  else delete next.rules;
  return next;
}

/** Level `from` moved to `to`; its pieces with it and the level cards after it. */
export function moveGameLevel<G extends LevelGame>(game: G, from: number, to: number): G | null {
  const levels = moveLevel(game.levels, from, to);
  if (!levels) return null;
  const place = (i: number): number => {
    if (i === from) return to;
    if (from < to && i > from && i <= to) return i - 1;
    if (to < from && i >= to && i < from) return i + 1;
    return i;
  };
  return withLevels(game, levels, remapLevelCards(game.rules, place));
}

/** A copy of level `index` right after it (pattern, seed and pieces); the cards of the later levels shift on. */
export function duplicateGameLevel<G extends LevelGame>(manifest: LevelManifest, game: G, index: number): G | null {
  const source = game.levels[index];
  if (!source || !levelRules(manifest, game.levels).canAdd) return null;
  const copy: GameLevel = { ...source, ...(source.pieces ? { pieces: source.pieces.map((piece) => ({ ...piece })) } : {}) };
  const painted = game.levels.reduce((sum, level) => sum + (level.pieces?.length ?? 0), 0) + (copy.pieces?.length ?? 0);
  if (manifest.paint && painted > manifest.paint.max) return null;
  const levels = [...game.levels.slice(0, index + 1), copy, ...game.levels.slice(index + 1)];
  return withLevels(game, levels, remapLevelCards(game.rules, (i) => (i > index ? i + 1 : i)));
}

/** Level `index` deleted; its level cards go with it, the later ones shift back. */
export function removeGameLevel<G extends LevelGame>(manifest: LevelManifest, game: G, index: number): G | null {
  const levels = removeLevel(manifest, game.levels, index);
  if (!levels) return null;
  return withLevels(game, levels, remapLevelCards(game.rules, (i) => (i === index ? null : i > index ? i - 1 : i)));
}

/** A level on `pattern` added at the end (nothing to renumber). */
export function addGameLevel<G extends LevelGame>(manifest: LevelManifest, game: G, pattern: string, seed?: number): G | null {
  const levels = addLevel(manifest, game.levels, pattern, seed);
  return levels ? { ...game, levels } : null;
}

/** The seed a new level takes: one past the draft's highest (every level plays differently). */
export const nextLevelSeed = (levels: readonly GameLevel[]): number => levels.reduce((max, level) => Math.max(max, level.seed ?? 0), 0) + 1;
