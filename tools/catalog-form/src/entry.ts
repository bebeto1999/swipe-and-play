import { BUILD_PATH_RULE, CATEGORIES, DESCRIPTION_MAX, DESCRIPTION_PROBLEM_TEXT, GAME_LENGTHS, GAME_MOODS_MAX, MOODS, THIRD_PARTY_SOURCES, descriptionProblems, isBuildPath, isThirdPartySource, tidyDescription } from '@sap/shared';
import { PREVIEW_MUSIC } from '@sap/shared/preview';
import { z } from 'zod';

/**
 * The catalog entry of an outside (third-party) HTML5 game, and the checks the form, the clip recorder and the developer
 * checker (`tools/sap-check`) run on it. Moved here from `@sap/templates` (`entry.ts`, `game.ts`, `vocabulary.ts`,
 * `validation.ts`) on 2026-12-07, when the old engine and its packages were removed (the owner's decision): only the
 * third-party branch of the entry union remains. The new engine's games join `GameEntry` again when it is merged back.
 */

/** One thing wrong, with a readable path such as `preview.clips[1]` or `build`. */
export interface Issue {
  path: string;
  message: string;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; issues: Issue[] };

export function formatPath(path: ReadonlyArray<PropertyKey>): string {
  return path.reduce<string>((acc, part) => {
    if (typeof part === 'number') return `${acc}[${part}]`;
    const key = String(part);
    return acc ? `${acc}.${key}` : key;
  }, '');
}

export function issuesOf(error: z.ZodError): Issue[] {
  return error.issues.map((issue) => ({ path: formatPath(issue.path), message: issue.message }));
}

export function fail<T>(issues: Issue[]): Validation<T> {
  return { ok: false, issues };
}

/** One line per issue, for CLIs and test failures. */
export function describeIssues(issues: ReadonlyArray<Issue>): string {
  return issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('\n');
}

export const IdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'an id is lower-case letters, digits and dashes, starting with a letter');

/** The file types a preview clip may be: one small MP4 (or WebM) per game, no HLS. */
export const CLIP_EXTENSIONS = ['mp4', 'webm'] as const;
/** A clip's length in seconds: the recorder (step 22) aims at 6 to 8; `default` stands in when a clip names none. */
export const PREVIEW_SECONDS = { min: 1, max: 30, default: 8 } as const;

/** The lower-case extension of a URL's path (`clip.mp4?v=2` → `mp4`), or null when it has none. */
export function clipExtension(url: string): string | null {
  const path = url.split(/[?#]/, 1)[0] ?? '';
  const dot = path.lastIndexOf('.');
  if (dot < 0 || dot < path.lastIndexOf('/')) return null;
  return path.slice(dot + 1).toLowerCase() || null;
}

export const isClipUrl = (url: string): boolean => (CLIP_EXTENSIONS as ReadonlyArray<string>).includes(clipExtension(url) ?? '');

const ClipUrlSchema = z
  .string()
  .min(1)
  .refine(isClipUrl, { message: `a clip is a ${CLIP_EXTENSIONS.map((e) => `.${e}`).join(' or ')} file` });

/**
 * The card's preview slot (step 12): what the feed shows before the game runs, URLs relative to the entry JSON. Step 22:
 * `clips` lists every encoding of the clip (MP4 and WebM), `clip` is one of them, `still` is the clip's first frame.
 */
export const GamePreviewSchema = z
  .strictObject({
    clip: ClipUrlSchema.optional(),
    clips: z.array(ClipUrlSchema).min(1).max(CLIP_EXTENSIONS.length).optional(),
    poster: z.string().min(1).optional(),
    still: z.string().min(1).optional(),
    seconds: z.number().min(PREVIEW_SECONDS.min).max(PREVIEW_SECONDS.max).optional(),
  })
  .superRefine((preview, ctx) => {
    // An empty list already fails its own `min`.
    if (!preview.clips?.length) return;
    const seen = new Set<string>();
    preview.clips.forEach((url, i) => {
      const ext = clipExtension(url) ?? '';
      if (seen.has(ext)) ctx.addIssue({ code: 'custom', path: ['clips', i], message: `a second .${ext} encoding: one file per format` });
      seen.add(ext);
    });
    if (!preview.clip) ctx.addIssue({ code: 'custom', path: ['clip'], message: 'a preview with `clips` names one of them as `clip` too' });
    else if (!preview.clips.includes(preview.clip)) ctx.addIssue({ code: 'custom', path: ['clip'], message: 'is not one of `clips`' });
  });
export type GamePreview = z.infer<typeof GamePreviewSchema>;

/** Every clip URL a preview names: its `clips`, else its one `clip`, else none. */
export function previewClips(preview: GamePreview | undefined): string[] {
  if (preview?.clips) return [...preview.clips];
  return preview?.clip ? [preview.clip] : [];
}

/** A mood of the vocabulary (step 20, `@sap/shared` `MOODS`). */
export const MoodSchema = z.enum(MOODS, {
  error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not a mood of the vocabulary (${MOODS.join(', ')})`,
});

/** A game's tags: moods only, at most three, each once. */
export const GameTagsSchema = z
  .array(MoodSchema)
  .max(GAME_MOODS_MAX, { message: `at most ${GAME_MOODS_MAX} moods` })
  .refine((tags) => new Set(tags).size === tags.length, { message: 'a mood is listed twice' });

export const CategorySchema = z.enum(CATEGORIES, {
  error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not a category (${CATEGORIES.join(', ')})`,
});

export const LengthSchema = z.enum(GAME_LENGTHS);

/**
 * Game descriptions (2026-12-09): one or two lines under the title on the card, like an Instagram caption; `@sap/shared`'s
 * rule (at most `DESCRIPTION_MAX` characters, two lines, no link, email or phone number), written tidy.
 */
export const DescriptionSchema = z
  .string()
  .min(1)
  .superRefine((text, ctx) => {
    if (text !== tidyDescription(text)) ctx.addIssue({ code: 'custom', message: 'a description is written tidy: no space at either end of a line, no blank line, no run of spaces' });
    for (const problem of descriptionProblems(text)) ctx.addIssue({ code: 'custom', message: problem === 'long' ? `at most ${DESCRIPTION_MAX} characters` : DESCRIPTION_PROBLEM_TEXT[problem] });
  });

/**
 * A third-party HTML5 build (step 21): the metadata the card, the grid, the order and the events read (title, creator,
 * moods, length, category, preview, handle mode) plus `build`, the page the feed frames, a root-relative path on the game
 * origin (`isBuildPath`). The category is declared (a build has no manifest) and the length is trusted as declared.
 */
export const ThirdPartyGameSchema = z.strictObject({
  id: IdSchema,
  source: z.enum(THIRD_PARTY_SOURCES),
  title: z.string().min(1).max(60),
  description: DescriptionSchema.optional(),
  creator: z.string().min(1).max(40),
  category: CategorySchema,
  tags: GameTagsSchema,
  length: LengthSchema,
  build: z.string().refine(isBuildPath, { message: BUILD_PATH_RULE }),
  preview: GamePreviewSchema.optional(),
  handleMode: z.boolean().optional(),
  // 2026-12-22: the day it went live (a new house game leads the feed), and the song under its silent preview.
  added: z.iso.date().optional(),
  song: z.enum(PREVIEW_MUSIC.map((track) => track.id) as [string, ...string[]]).optional(),
  // 2026-12-25: its clip carries the game's own sound, which plays in place of a song.
  clipSound: z.boolean().optional(),
});
export type ThirdPartyGame = z.infer<typeof ThirdPartyGameSchema>;

/**
 * Every catalog game. Until the new engine is merged back, only outside builds: the entry union's engine branch went with
 * the old engine (2026-12-07).
 */
export type GameEntry = ThirdPartyGame;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * Checks a catalog entry: a third-party build through `ThirdPartyGameSchema` (a clip's missing seconds filled with
 * `PREVIEW_SECONDS.default`). Any other source (an engine game) is refused: no engine is in this build.
 */
export function validateEntry(input: unknown): Validation<GameEntry> {
  const source = isRecord(input) ? input.source : undefined;
  if (!isThirdPartySource(source)) return fail([{ path: 'source', message: `where the game comes from: one of ${THIRD_PARTY_SOURCES.join(', ')} (engine games left with the old engine)` }]);
  const parsed = ThirdPartyGameSchema.safeParse(input);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const build = parsed.data;
  const preview = build.preview?.clip && build.preview.seconds === undefined ? { ...build.preview, seconds: PREVIEW_SECONDS.default } : build.preview;
  return { ok: true, value: preview === undefined ? build : { ...build, preview } };
}
