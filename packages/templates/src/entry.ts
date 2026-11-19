import { BUILD_PATH_RULE, GAME_SOURCES, THIRD_PARTY_SOURCES, THIRD_PARTY_TEMPLATE, isBuildPath, isThirdPartySource } from '@sap/shared';
import { z } from 'zod';
import { GamePreviewSchema, GameSchema, PREVIEW_SECONDS, validateGame, type Game, type GamePreview } from './game';
import { IdSchema, type TemplateManifest } from './manifest';
import { getManifest } from './manifests/index';
import { fail, issuesOf, type Validation } from './validation';
import { CategorySchema, GameTagsSchema, LengthSchema } from './vocabulary';

/**
 * One entry format for the three ways a game enters the feed (step 21, `eng3way`): a discriminated
 * union on `source`.
 *
 * - `engine`: today's game JSON (`GameSchema`, checked against its template's manifest by
 *   `validateGame`, which stays the engine games' validator).
 * - `submitted` / `licensed`: a third-party HTML5 build (`ThirdPartyGameSchema`): the metadata the
 *   card, the grid, the order and the events read (title, creator, moods, length, category,
 *   preview, handle mode) plus `build`, the page the feed frames, a root-relative path on the game
 *   origin (`isBuildPath`). No template, assets, params or levels: the build brings its own.
 *
 * Differences that follow from having no manifest: the category is declared on the entry (validated
 * by `CategorySchema`; an engine game's is its template's), and the declared `length` cannot be
 * checked against pacing (there are no levels to sum): it is trusted as declared (the onboarding
 * checker of step 40 records how long a run without input lasts, a lower bound only). `handleMode` is the checker's verdict for a build that needs
 * vertical input (licensed games cannot be changed); the build also says so in `sap:ready`.
 *
 * Preview URLs are relative to the entry's own JSON (like an engine game's assets); `build` is not:
 * it is a path on the game origin, resolved by the feed against the origin it is deployed with.
 */
export const ThirdPartyGameSchema = z.strictObject({
  id: IdSchema,
  source: z.enum(THIRD_PARTY_SOURCES),
  title: z.string().min(1).max(60),
  creator: z.string().min(1).max(40),
  /** What kind of game it is (`CATEGORIES`): declared here, since a build has no manifest. */
  category: CategorySchema,
  tags: GameTagsSchema,
  /** Trusted as declared (no levels to pace; step 40's checker records a run without input as a lower bound). */
  length: LengthSchema,
  /** The build's page on the game origin, root-relative (`/builds/<id>/`). */
  build: z.string().refine(isBuildPath, { message: BUILD_PATH_RULE }),
  preview: GamePreviewSchema.optional(),
  /** The build needs vertical input: the feed runs it in handle mode (step 13). Missing: false. */
  handleMode: z.boolean().optional(),
});
export type ThirdPartyGame = z.infer<typeof ThirdPartyGameSchema>;

/** An engine game as an entry: `GameSchema` with the source pinned to `engine`. */
export const EngineGameSchema = GameSchema.extend({ source: z.literal('engine') });
export type EngineGame = Game & { source: 'engine' };

/** Every catalog game, whichever way it entered: discriminated on `source`. */
export const GameEntrySchema = z.discriminatedUnion('source', [EngineGameSchema, ThirdPartyGameSchema]);
export type GameEntry = EngineGame | ThirdPartyGame;

/** A submitted or licensed build (not an engine game). */
export function isThirdPartyGame(entry: GameEntry): entry is ThirdPartyGame {
  return isThirdPartySource(entry.source);
}

/** The template key an entry is grouped and stamped by: its template, or `THIRD_PARTY_TEMPLATE` for a build. */
export function entryTemplate(entry: GameEntry): string {
  return isThirdPartyGame(entry) ? THIRD_PARTY_TEMPLATE : entry.template;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** A clip's missing `seconds` filled with `PREVIEW_SECONDS.default`, as `withDefaults` does for engine games. */
function previewDefaults(preview: GamePreview | undefined): GamePreview | undefined {
  return preview?.clip && preview.seconds === undefined ? { ...preview, seconds: PREVIEW_SECONDS.default } : preview;
}

/**
 * Checks any catalog entry: the source picks the branch. An engine game goes through its template's
 * manifest (`validateGame`: assets, params, texts, levels and the length rule; defaults filled); a
 * third-party build through `ThirdPartyGameSchema` (a clip's missing seconds filled). `manifestOf`
 * finds a template's manifest (the built-in ones by default).
 */
export function validateEntry(input: unknown, manifestOf: (id: string) => TemplateManifest | undefined = getManifest): Validation<GameEntry> {
  const source = isRecord(input) ? input.source : undefined;
  if (source !== 'engine' && !isThirdPartySource(source)) {
    return fail([{ path: 'source', message: `where the game comes from: one of ${GAME_SOURCES.join(', ')}` }]);
  }
  const parsed = GameEntrySchema.safeParse(input);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const entry = parsed.data;
  if (isThirdPartySource(entry.source)) {
    const build = entry as ThirdPartyGame;
    const preview = previewDefaults(build.preview);
    return { ok: true, value: preview === undefined ? build : { ...build, preview } };
  }
  const game = entry as EngineGame;
  const manifest = manifestOf(game.template);
  if (!manifest) return fail([{ path: 'template', message: `unknown template "${game.template}"` }]);
  const checked = validateGame(manifest, game);
  return checked.ok ? { ok: true, value: checked.value as EngineGame } : checked;
}
