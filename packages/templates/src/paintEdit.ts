import { cardIssues, RULE_TRIGGER_RANGES, type RuleCard, type RuleSpec, type RuleTrigger } from './cards';
import type { Game, GameLevel } from './game';
import type { TemplateManifest } from './manifest';
import {
  LONG_NOTE_SECONDS,
  PAINT_KIND_INFO,
  laneCount,
  levelSeconds,
  onGrid,
  paintRange,
  paintSpots,
  pieceLeftOut,
  roundAt,
  type PaintKind,
  type PaintPiece,
  type PaintSpec,
} from './paint';
import { expectedRunSeconds } from './vocabulary';

/**
 * The level painter's and the rule cards' editing model (v1.2 step 4, `crlevel`): pure functions the web
 * editor calls, each returning the new list or null when refused, so a draft stays valid by construction
 * (the same way `addLevel`/`removeLevel` keep the level list in bounds). Plus the calm warnings shown before
 * publish (`paintWarnings`, `ruleWarnings`: legal, but a spot no player can clear or a card that never fires)
 * and a small undo/redo history (`historyOf`, `historyPush`, `historyUndo`, `historyRedo`).
 */

type PaintManifest = Pick<TemplateManifest, 'levelPatterns' | 'params' | 'levels'> & { paint?: PaintSpec };
type PaintGame = Pick<Game, 'levels' | 'params'>;

/** A level's timeline as the painter draws it: its seconds, the grid's spots, its lanes, its pieces. */
export interface PaintTimeline {
  index: number;
  seconds: number;
  step: number;
  spots: number[];
  lanes: number;
  /** Painted (it has `pieces`, even none) or built from its pattern. */
  painted: boolean;
  pieces: PaintPiece[];
}

export function paintTimeline(manifest: PaintManifest, game: PaintGame, index: number): PaintTimeline | null {
  const spec = manifest.paint;
  const level = game.levels[index];
  if (!spec || !level) return null;
  const seconds = levelSeconds(manifest, level);
  return { index, seconds, step: spec.step, spots: paintSpots(spec, seconds), lanes: laneCount(manifest, game.params), painted: level.pieces !== undefined, pieces: [...(level.pieces ?? [])] };
}

/** The piece on a spot, if any. */
export const pieceAt = (level: Pick<GameLevel, 'pieces'> | undefined, at: number, lane = 0): PaintPiece | undefined =>
  level?.pieces?.find((piece) => Math.abs(piece.at - at) < 1e-6 && (piece.lane ?? 0) === lane);

export interface PaintRules {
  perLevel: number;
  max: number;
  /** Pieces in this level, and in the whole game. */
  count: number;
  total: number;
  canPlace: boolean;
}

export function paintRules(manifest: PaintManifest, game: PaintGame, index: number): PaintRules | null {
  const spec = manifest.paint;
  if (!spec) return null;
  const count = game.levels[index]?.pieces?.length ?? 0;
  const total = game.levels.reduce((sum, level) => sum + (level.pieces?.length ?? 0), 0);
  return { perLevel: spec.perLevel, max: spec.max, count, total, canPlace: count < spec.perLevel && total < spec.max };
}

const withPieces = (levels: readonly GameLevel[], index: number, pieces: PaintPiece[] | undefined): GameLevel[] =>
  levels.map((level, i) => {
    if (i !== index) return level;
    if (pieces === undefined) {
      const { pieces: _gone, ...rest } = level;
      return rest;
    }
    return { ...level, pieces };
  });

const sortPieces = (pieces: PaintPiece[]): PaintPiece[] => [...pieces].sort((a, b) => a.at - b.at || (a.lane ?? 0) - (b.lane ?? 0));

/** The levels with `piece` placed in level `index`; null when refused (no painter, a kind it lacks, off the grid or the level, a lane it lacks, a spot taken, a limit reached). */
export function placePiece(manifest: PaintManifest, game: PaintGame, index: number, piece: PaintPiece): GameLevel[] | null {
  const spec = manifest.paint;
  const level = game.levels[index];
  const rules = paintRules(manifest, game, index);
  if (!spec || !level || !rules?.canPlace) return null;
  if (!spec.kinds.some((k) => k.id === piece.kind)) return null;
  const { first, last } = paintRange(spec, levelSeconds(manifest, level));
  if (!onGrid(piece.at, spec.step) || piece.at < first - 1e-6 || piece.at > last + 1e-6) return null;
  const lane = piece.lane ?? 0;
  if (lane < 0 || lane >= (spec.lanes ? laneCount(manifest, game.params) : 1)) return null;
  if (pieceAt(level, piece.at, lane)) return null;
  const placed: PaintPiece = spec.lanes ? { at: roundAt(piece.at), kind: piece.kind, lane } : { at: roundAt(piece.at), kind: piece.kind };
  return withPieces(game.levels, index, sortPieces([...(level.pieces ?? []), placed]));
}

/** The levels without the piece on that spot; null when there is none. The level stays painted (an empty list). */
export function removePiece(game: PaintGame, index: number, at: number, lane = 0): GameLevel[] | null {
  const level = game.levels[index];
  if (!pieceAt(level, at, lane) || !level?.pieces) return null;
  return withPieces(game.levels, index, level.pieces.filter((piece) => !(Math.abs(piece.at - at) < 1e-6 && (piece.lane ?? 0) === lane)));
}

/** The levels with the piece on that spot turned into `kind`; null when there is none, it is that already, or the template lacks the kind. */
export function changePiece(manifest: PaintManifest, game: PaintGame, index: number, at: number, lane: number, kind: PaintKind): GameLevel[] | null {
  const level = game.levels[index];
  const found = pieceAt(level, at, lane);
  if (!found || found.kind === kind || !level?.pieces || !manifest.paint?.kinds.some((k) => k.id === kind)) return null;
  return withPieces(game.levels, index, level.pieces.map((piece) => (piece === found ? { ...piece, kind } : piece)));
}

/** The levels with level `index` built from its pattern again (its painting gone); null when it was not painted. */
export function clearPainting(game: PaintGame, index: number): GameLevel[] | null {
  if (game.levels[index]?.pieces === undefined) return null;
  return withPieces(game.levels, index, undefined);
}

/** Where a level starts in the run, in seconds (the levels before it, each its own clock). */
export function levelStart(manifest: Pick<TemplateManifest, 'levelPatterns'>, game: Pick<Game, 'levels'>, index: number): number {
  let start = 0;
  for (let i = 0; i < index && i < game.levels.length; i += 1) start += levelSeconds(manifest, game.levels[i] as GameLevel);
  return roundAt(start);
}

export interface PaintWarning {
  level: number;
  at: number;
  lane?: number;
  /** `needs`: left out until a variant is picked; `lane`: a lane the game lacks; `close`: too close to the one before to get past both. */
  kind: 'needs' | 'lane' | 'close';
  message: string;
}

/** The runner's jump, as the engine plays it (templates/runner.ts `JUMP_HEIGHT`, gravity 1500 px/s² times the param). */
export const RUNNER_JUMP_HEIGHT = 105;
export const RUNNER_GRAVITY = 1500;
/** Time to land and react between two hazards. */
const LANDING_SECONDS = 0.2;

const fmt = (at: number) => `${roundAt(at)} s`;

function paramLabel(manifest: PaintManifest, id: string, value: string | boolean): string {
  const param = manifest.params.find((p) => p.id === id);
  if (param?.type === 'choice') return `“${param.choices.find((c) => c.id === value)?.label ?? String(value)}”`;
  return `“${param?.label ?? id}” on`;
}

/** Seconds a runner needs after a hazard of `kind` starts before it can take the next one. */
function runnerClear(kind: PaintKind, air: number, pxPerSecond: number): number {
  if (kind === 'bar') return 0.75;
  if (kind === 'row') return air + 126 / pxPerSecond;
  if (kind === 'tower') return air * 1.2;
  if (kind === 'wide-gap') return air * 1.6;
  return air;
}

/**
 * The calm warnings of a game's painted levels (legal, but not as the creator likely meant): a piece left out
 * because its kind needs a variant the game is not set to (a bar without "Jump and duck", a wide gap without
 * "Double jump", a long note without "Hold notes") or a lane the game lacks; and spots too close to the one
 * before to get past both (two hazards the runner cannot land between; two notes too close to tap both, or a
 * note while a long note is held). Never a refusal: the editor shows them before publish.
 */
export function paintWarnings(manifest: PaintManifest, game: PaintGame): PaintWarning[] {
  const spec = manifest.paint;
  if (!spec) return [];
  const out: PaintWarning[] = [];
  const num = (id: string, fallback: number) => {
    const v = game.params[id] ?? manifest.params.find((p) => p.id === id)?.default;
    return typeof v === 'number' ? v : fallback;
  };
  game.levels.forEach((level, index) => {
    if (!level.pieces) return;
    const playable: PaintPiece[] = [];
    for (const piece of sortPieces(level.pieces)) {
      const left = pieceLeftOut(manifest, game.params, piece);
      const lane = spec.lanes ? { lane: piece.lane ?? 0 } : {};
      if (left && 'needs' in left) {
        const what = PAINT_KIND_INFO[piece.kind].label;
        out.push({ level: index, at: piece.at, ...lane, kind: 'needs', message: `At ${fmt(piece.at)}: ${what.toLowerCase()} needs ${paramLabel(manifest, left.needs.param, left.needs.value)} in How it plays. Left out until then.` });
      } else if (left && 'lane' in left) {
        out.push({ level: index, at: piece.at, ...lane, kind: 'lane', message: `At ${fmt(piece.at)}: lane ${left.lane + 1}, but the game has ${laneCount(manifest, game.params)}. Left out.` });
      } else playable.push(piece);
    }
    const hazards = playable.filter((piece) => PAINT_KIND_INFO[piece.kind].hazard);
    if (spec.lanes) {
      // Notes: too close to tap both, or landing while a long note is held.
      const window = Math.max(0.2, num('hit-window', 120) / 1000);
      for (let i = 1; i < hazards.length; i += 1) {
        const a = hazards[i - 1] as PaintPiece;
        const b = hazards[i] as PaintPiece;
        const lane = { lane: b.lane ?? 0 };
        if (a.kind === 'long' && b.at < a.at + LONG_NOTE_SECONDS + 0.1 - 1e-6) out.push({ level: index, at: b.at, ...lane, kind: 'close', message: `At ${fmt(b.at)}: lands while the long note of ${fmt(a.at)} is held.` });
        else if (b.at - a.at < window - 1e-6) out.push({ level: index, at: b.at, ...lane, kind: 'close', message: `At ${fmt(b.at)}: too close to the note at ${fmt(a.at)} to tap both.` });
      }
    } else {
      // The runner: it must land between two hazards.
      const air = 2 * Math.sqrt((2 * RUNNER_JUMP_HEIGHT) / (RUNNER_GRAVITY * num('gravity', 1)));
      const pxPerSecond = num('speed', 6) * 62 * (level.speed ?? 1);
      for (let i = 1; i < hazards.length; i += 1) {
        const a = hazards[i - 1] as PaintPiece;
        const b = hazards[i] as PaintPiece;
        if (b.at - a.at < runnerClear(a.kind, air, pxPerSecond) + LANDING_SECONDS - 1e-6)
          out.push({ level: index, at: b.at, kind: 'close', message: `At ${fmt(b.at)}: too close to the ${PAINT_KIND_INFO[a.kind].label.toLowerCase()} at ${fmt(a.at)} to land in between.` });
      }
    }
  });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Rule cards.
// ---------------------------------------------------------------------------------------------

/** The value a trigger starts at in the composer. */
export const RULE_VALUE_DEFAULTS: Readonly<Record<RuleTrigger, number>> = { time: 30, score: 100, coins: 10, level: 2 };

export interface RuleCardRules {
  max: number;
  count: number;
  canAdd: boolean;
}

export function ruleCardRules(manifest: Pick<TemplateManifest, 'rules'>, game: Pick<Game, 'rules'>): RuleCardRules | null {
  const spec = manifest.rules;
  if (!spec) return null;
  const count = game.rules?.length ?? 0;
  return { max: spec.max, count, canAdd: count < spec.max };
}

/** The cards with `card` added at the end; null when the template takes none, the list is full, or the card is not whole. */
export function addRuleCard(manifest: Pick<TemplateManifest, 'rules'>, game: Pick<Game, 'rules' | 'levels'>, card: Partial<RuleCard>): RuleCard[] | null {
  const rules = ruleCardRules(manifest, game);
  if (!rules?.canAdd || cardIssues(manifest.rules, card, game.levels.length).length) return null;
  const whole = card as RuleCard;
  const clean: RuleCard = { when: whole.when, value: whole.value, effect: whole.effect, ...(whole.to !== undefined ? { to: whole.to } : {}), ...(whole.cooldown !== undefined ? { cooldown: whole.cooldown } : {}) };
  return [...(game.rules ?? []), clean];
}

/** The cards without card `index` (undefined when none is left: the game then has no `rules`); null out of range. */
export function removeRuleCard(game: Pick<Game, 'rules'>, index: number): RuleCard[] | undefined | null {
  const cards = game.rules ?? [];
  if (index < 0 || index >= cards.length) return null;
  const next = cards.filter((_, i) => i !== index);
  return next.length ? next : undefined;
}

/** A trigger's slider: its range for this game (a level card up to the game's levels). */
export function triggerRange(trigger: RuleTrigger, levels: number): { min: number; max: number; step: number } {
  const range = RULE_TRIGGER_RANGES[trigger];
  return trigger === 'level' ? { ...range, max: Math.max(range.min, Math.min(range.max, levels)) } : range;
}

/** The calm warnings of a game's cards: a time card that waits past the end of the run never fires. */
export function ruleWarnings(manifest: Pick<TemplateManifest, 'levelPatterns' | 'rules'> & Partial<Pick<TemplateManifest, 'content' | 'params'>>, game: Pick<Game, 'rules' | 'levels'>): Array<{ index: number; message: string }> {
  const run = expectedRunSeconds(manifest, game.levels);
  return (game.rules ?? []).flatMap((card, index) => (card.when === 'time' && card.value >= run ? [{ index, message: `Card ${index + 1} waits for ${card.value} s; your levels run ${run} s.` }] : []));
}

/** The spec a game's cards are checked against (re-exported for the editor). */
export type { RuleSpec };

// ---------------------------------------------------------------------------------------------
// Undo and redo.
// ---------------------------------------------------------------------------------------------

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}
/** How many steps back the painter keeps. */
export const HISTORY_MAX = 50;

export const historyOf = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** A new present; the old one goes on the undo stack (capped), the redo stack empties. */
export function historyPush<T>(history: History<T>, next: T): History<T> {
  return { past: [...history.past, history.present].slice(-HISTORY_MAX), present: next, future: [] };
}

export function historyUndo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function historyRedo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest };
}
