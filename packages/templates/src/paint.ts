import { z } from 'zod';
import type { Game, GameLevel } from './game';
import type { TemplateManifest } from './manifest';
import type { Issue } from './validation';

/**
 * Painted levels (v1.2 step 4, `crlevel`): the level painter's data. A level of an action template may
 * carry `pieces`, a list of things placed on its timeline (`{at, kind, lane?}`: `at` seconds after the
 * level starts, on the template's grid); the template then plays THOSE instead of building the level
 * from its pattern and seed. A level without `pieces` is built as before (the default): a game with no
 * painted level plays exactly as it did (`golden.test.ts` in the engine). An empty list is a painted
 * level with nothing on it.
 *
 * The manifest's optional `paint` spec (`PaintSpecSchema`) says which kinds a template takes, what a kind
 * needs (a variant: bars want "Jump and duck"), the grid (`step`), where a level's first and last spot are
 * (`lead`, `tail`), the limits per level and per game, and for a lane game where its lane count comes from.
 * The kinds are a closed list (`PAINT_KINDS`, append only): no free text, no expressions.
 *
 * - runner: obstacles of the template's kinds (crate, row, tower, bar), gaps (gap, wide gap), coins and the
 *   three power-ups of v1.2 step 3, placed by the time the runner reaches them.
 * - tap-timing: notes and long notes on lanes, by the time they land.
 * - flick, quiz, story: none (a flick level is a table laid out at once, not a timeline; the text templates
 *   run on their words). Flick takes rule cards (`cards.ts`).
 *
 * Checked by `paintIssues` inside `validateGame` (shape, kinds, grid, range, one piece per spot, counts),
 * mirrored in SQL (`templateShape(m).paint`). What is legal but will not play well is a calm warning
 * (`paintWarnings` in `paintEdit.ts`), never a refusal.
 */

export const PAINT_KINDS = ['crate', 'row', 'tower', 'bar', 'gap', 'wide-gap', 'coins', 'shield', 'magnet', 'slow', 'note', 'long'] as const;
export type PaintKind = (typeof PAINT_KINDS)[number];
export const PaintKindSchema = z.enum(PAINT_KINDS, {
  error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not a thing a level can hold (${PAINT_KINDS.join(', ')})`,
});

/** What each kind is, in the editor's words; `hazard`: something the player must get past (the density warnings count those). */
export const PAINT_KIND_INFO: Readonly<Record<PaintKind, { label: string; hazard: boolean; hint: string }>> = {
  crate: { label: 'Crate', hazard: true, hint: 'One crate to jump.' },
  row: { label: 'Long row', hazard: true, hint: 'Four crates in a row: hold the jump.' },
  tower: { label: 'Tower', hazard: true, hint: 'Two crates stacked: jump early or hold.' },
  bar: { label: 'Bar', hazard: true, hint: 'A bar hanging from the sky: duck under it.' },
  gap: { label: 'Gap', hazard: true, hint: 'A hole one jump clears.' },
  'wide-gap': { label: 'Wide gap', hazard: true, hint: 'A hole that wants a double jump.' },
  coins: { label: 'Coins', hazard: false, hint: 'An arc of coins.' },
  shield: { label: 'Shield', hazard: false, hint: 'Takes one crash for the runner.' },
  magnet: { label: 'Magnet', hazard: false, hint: 'Pulls the coins in for a while.' },
  slow: { label: 'Slow-mo', hazard: false, hint: 'Slows the run down for a while.' },
  note: { label: 'Note', hazard: true, hint: 'Tap when it lands.' },
  long: { label: 'Long note', hazard: true, hint: 'Press when it lands and hold for a second.' },
};

/** A long note's length in seconds (tap-timing's painted long notes). */
export const LONG_NOTE_SECONDS = 1;
/** The most lanes a lane template may have (the lane index is 0 to this less one). */
export const PAINT_LANES_MAX = 3;
/** A painted level holds at most this many pieces, whatever a manifest says (the schema's cap). */
export const PAINT_PER_LEVEL_CAP = 64;

const VariantValue = z.union([z.string().min(1).max(40), z.boolean()]);

export const PaintSpecSchema = z.strictObject({
  /** The kinds the template takes, in the palette's order; `needs`: the variant param value without which a piece of this kind is left out. */
  kinds: z
    .array(z.strictObject({ id: PaintKindSchema, needs: z.strictObject({ param: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/), value: VariantValue }).optional() }))
    .min(1)
    .max(PAINT_KINDS.length),
  /** The grid, in seconds: every `at` is a whole number of steps. */
  step: z.number().positive().max(2),
  /** The first spot of a level, in seconds after it starts, and how far before its end the last one is. */
  lead: z.number().min(0).max(10),
  tail: z.number().min(0).max(10),
  perLevel: z.number().int().min(1).max(PAINT_PER_LEVEL_CAP),
  max: z.number().int().min(1).max(256),
  /** A lane template: the choice param that gives the lane count, and the count of each of its choices. */
  lanes: z.strictObject({ param: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/), counts: z.record(z.string(), z.number().int().min(1).max(PAINT_LANES_MAX)) }).optional(),
});
export type PaintSpec = z.infer<typeof PaintSpecSchema>;

export const PaintPieceSchema = z.strictObject({
  /** Seconds after the level starts (the runner meets it then, a note lands then), on the template's grid. */
  at: z.number().min(0).max(120),
  kind: PaintKindSchema,
  /** A lane template's lane, 0 the top one. */
  lane: z.number().int().min(0).max(PAINT_LANES_MAX - 1).optional(),
});
export type PaintPiece = z.infer<typeof PaintPieceSchema>;

const STEP_EPSILON = 1e-6;
export const onGrid = (at: number, step: number): boolean => Math.abs(at / step - Math.round(at / step)) < STEP_EPSILON;
/** A time rounded to tenths of a millisecond (grid arithmetic stays exact enough to compare). */
export const roundAt = (at: number): number => Math.round(at * 10000) / 10000;

type PaintManifest = Pick<TemplateManifest, 'levelPatterns' | 'params'> & { paint?: PaintSpec };

/** A level's length in seconds (its pattern's seconds over its speed: the engine's level clock). */
export function levelSeconds(manifest: Pick<TemplateManifest, 'levelPatterns'>, level: Pick<GameLevel, 'pattern' | 'speed'>): number {
  const pattern = manifest.levelPatterns.find((p) => p.id === level.pattern) ?? manifest.levelPatterns[0];
  return (pattern?.seconds ?? 20) / (level.speed ?? 1);
}

/** The first and last spot a piece may take in a level (seconds after it starts). */
export function paintRange(spec: PaintSpec, seconds: number): { first: number; last: number } {
  const first = roundAt(Math.ceil(spec.lead / spec.step - STEP_EPSILON) * spec.step);
  const last = roundAt(Math.floor((seconds - spec.tail) / spec.step + STEP_EPSILON) * spec.step);
  return { first, last };
}

/** Every spot of a level on the grid, in order. */
export function paintSpots(spec: PaintSpec, seconds: number): number[] {
  const { first, last } = paintRange(spec, seconds);
  const out: number[] = [];
  for (let at = first; at <= last + STEP_EPSILON; at = roundAt(at + spec.step)) out.push(at);
  return out;
}

/** How many lanes a game of a lane template has (its lanes param), 1 otherwise. */
export function laneCount(manifest: PaintManifest, params: Readonly<Record<string, unknown>>): number {
  const lanes = manifest.paint?.lanes;
  if (!lanes) return 1;
  const param = manifest.params.find((p) => p.id === lanes.param);
  const value = params[lanes.param] ?? (param ? param.default : undefined);
  return typeof value === 'string' ? (lanes.counts[value] ?? 1) : 1;
}

/** Whether a game's levels hold any painted level. */
export const hasPaintedLevels = (game: Pick<Game, 'levels'>): boolean => game.levels.some((level) => level.pieces !== undefined);

/** Why a piece of `kind` is left out of this game, or null when it plays: its kind needs a variant the game is not set to, or its lane is beyond the game's lanes. */
export function pieceLeftOut(manifest: PaintManifest, params: Readonly<Record<string, unknown>>, piece: Pick<PaintPiece, 'kind' | 'lane'>): { needs: { param: string; value: string | boolean } } | { lane: number } | null {
  const kind = manifest.paint?.kinds.find((k) => k.id === piece.kind);
  if (kind?.needs) {
    const param = manifest.params.find((p) => p.id === kind.needs?.param);
    const value = params[kind.needs.param] ?? (param ? param.default : undefined);
    if (value !== kind.needs.value) return { needs: kind.needs };
  }
  if (manifest.paint?.lanes && (piece.lane ?? 0) >= laneCount(manifest, params)) return { lane: piece.lane ?? 0 };
  return null;
}

/**
 * The pieces of level `index` the engine plays, by time (then lane): the ones whose kind the game's variants
 * allow and whose lane the game has; null for a level built from its pattern. What the engine reads, so a
 * template never filters on its own.
 */
export function playablePieces(manifest: PaintManifest, game: Pick<Game, 'levels' | 'params'>, index: number): PaintPiece[] | null {
  const pieces = game.levels[index]?.pieces;
  if (!pieces) return null;
  return pieces.filter((piece) => pieceLeftOut(manifest, game.params, piece) === null).sort((a, b) => a.at - b.at || (a.lane ?? 0) - (b.lane ?? 0));
}

/** What is wrong with a game's painted levels against its manifest (`validateGame` adds these). */
export function paintIssues(manifest: PaintManifest, game: Pick<Game, 'levels'>): Issue[] {
  const issues: Issue[] = [];
  const spec = manifest.paint;
  let total = 0;
  game.levels.forEach((level, i) => {
    const pieces = level.pieces;
    if (pieces === undefined) return;
    const path = `levels[${i}].pieces`;
    if (!spec) {
      issues.push({ path, message: 'this template has no painted levels' });
      return;
    }
    total += pieces.length;
    if (pieces.length > spec.perLevel) issues.push({ path, message: `at most ${spec.perLevel} things in a level, has ${pieces.length}` });
    const kinds = new Set(spec.kinds.map((k) => k.id));
    const { first, last } = paintRange(spec, levelSeconds(manifest, level));
    const taken = new Set<string>();
    pieces.forEach((piece, j) => {
      const at = `${path}[${j}]`;
      if (!kinds.has(piece.kind)) issues.push({ path: `${at}.kind`, message: `"${piece.kind}" is not a thing this template's levels hold` });
      if (!onGrid(piece.at, spec.step)) issues.push({ path: `${at}.at`, message: `a spot is a whole number of ${spec.step} s steps` });
      else if (piece.at < first - STEP_EPSILON || piece.at > last + STEP_EPSILON) issues.push({ path: `${at}.at`, message: `a spot is between ${first} s and ${last} s of this level` });
      if (spec.lanes === undefined && piece.lane !== undefined) issues.push({ path: `${at}.lane`, message: 'this template has no lanes' });
      const key = `${roundAt(piece.at)}:${piece.lane ?? 0}`;
      if (taken.has(key)) issues.push({ path: `${at}.at`, message: 'two things on one spot' });
      taken.add(key);
    });
  });
  if (spec && total > spec.max) issues.push({ path: 'levels.pieces', message: `at most ${spec.max} painted things in a game, has ${total}` });
  return issues;
}
