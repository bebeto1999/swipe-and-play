import { z } from 'zod';
import { RuleCardSchema, RULE_CARDS_MAX, ruleIssues } from './cards';
import { contentIssues, GameContentSchema } from './content';
import { IdSchema, VersionSchema, onStep, type TemplateManifest } from './manifest';
import { PaintPieceSchema, PAINT_PER_LEVEL_CAP, paintIssues } from './paint';
import { fail, issuesOf, type Issue, type Validation } from './validation';
import { GameTagsSchema, LengthSchema, checkLength } from './vocabulary';

export const GameLevelSchema = z.strictObject({
  pattern: IdSchema,
  seed: z.number().int().min(0).optional(),
  /** Speed multiplier for the level; 1 is the pattern's own pace. */
  speed: z.number().min(0.5).max(2).optional(),
  /**
   * v1.2 step 4 (`crlevel`): the level as painted on its timeline (`paint.ts`): the template plays these
   * pieces instead of building the level from its pattern and seed. Absent: built as before.
   */
  pieces: z.array(PaintPieceSchema).max(PAINT_PER_LEVEL_CAP).optional(),
});
export const ParamValueSchema = z.union([z.number(), z.boolean(), z.string()]);
export type ParamValue = z.infer<typeof ParamValueSchema>;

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

/**
 * The card's preview slot (step 12): what the feed shows before the game runs. URLs are relative
 * to the game JSON like `assets`. Every field is optional: without a clip the feed plays the live
 * engine preview; the poster covers the first paint either way.
 */
const ClipUrlSchema = z
  .string()
  .min(1)
  .refine(isClipUrl, { message: `a clip is a ${CLIP_EXTENSIONS.map((e) => `.${e}`).join(' or ')} file` });

export const GamePreviewSchema = z
  .strictObject({
    /** A short muted gameplay clip, `.mp4` or `.webm`, looped as the card's background (step 22: the WebM, every reader of step 12 knows it). */
    clip: ClipUrlSchema.optional(),
    /**
     * Every encoding of the clip (step 22): at most one per extension, `clip` among them. The card
     * offers them as `<source>` elements, MP4 first (`@sap/shared` `CLIP_FORMATS`); a reader that
     * knows only `clip` keeps working.
     */
    clips: z.array(ClipUrlSchema).min(1).max(CLIP_EXTENSIONS.length).optional(),
    /** A still of the game shown from the first paint, under the clip or the live preview. */
    poster: z.string().min(1).optional(),
    /**
     * The clip's first frame as a picture (step 22, recorded with the clip): the video's own poster,
     * so the clip starts on the picture it was showing. `poster` stays the card's first paint.
     */
    still: z.string().min(1).optional(),
    /** The clip's length; the watch ratio divides by it (`PREVIEW_SECONDS.default` when a clip names none). */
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

/** A game JSON: one template plus the values that make this game. Every loader shares this shape. */
export const GameSchema = z.strictObject({
  id: IdSchema,
  template: IdSchema,
  /** The template version the game was made for; its major must match the manifest's. */
  version: VersionSchema,
  title: z.string().min(1).max(60),
  creator: z.string().min(1).max(40),
  source: z.enum(['engine', 'submitted', 'licensed']),
  /** Moods from the vocabulary (step 20, `@sap/shared` `MOODS`): at most three, each once; anything else is an issue. */
  tags: GameTagsSchema,
  /** The session length, checked against the levels' pacing by `validateGame` (`checkLength`). */
  length: LengthSchema,
  assets: z.record(IdSchema, z.string().min(1)),
  params: z.record(IdSchema, ParamValueSchema),
  texts: z.record(IdSchema, z.string()),
  levels: z.array(GameLevelSchema).max(32),
  preview: GamePreviewSchema.optional(),
  /**
   * Handle mode (step 13): the game needs a vertical swipe or drag of its own, so the feed must not
   * take that gesture while it plays and offers an edge handle to leave instead. The onboarding
   * checker (step 40) sets it for licensed games that were not built under the input rule; the
   * player forwards it as `sap:ready { needsVerticalInput }`. No template offers vertical input, so
   * an engine game carries it only as a stand-in (the catalog's handle-mode demo). Missing: false.
   */
  handleMode: z.boolean().optional(),
  /**
   * v1.2 step 2: the list-shaped words of a text-driven template (a quiz's questions, a story's scenes;
   * `content.ts`), checked against the manifest's `content` spec. Absent for the action templates.
   */
  content: GameContentSchema.optional(),
  /** v1.2 step 4 (`crlevel`): the game's rule cards (`cards.ts`), checked against the manifest's `rules`. Absent: none. */
  rules: z.array(RuleCardSchema).max(RULE_CARDS_MAX).optional(),
});
export type Game = z.infer<typeof GameSchema>;
export type GameLevel = z.infer<typeof GameLevelSchema>;

const major = (version: string) => version.split('.')[0];

/**
 * Checks a game JSON against its template's manifest. On success the value has every
 * missing param and defaulted text filled in, ready for the runtime.
 */
export function validateGame(manifest: TemplateManifest, input: unknown): Validation<Game> {
  const parsed = GameSchema.safeParse(input);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const game = parsed.data;
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  if (game.template !== manifest.id) add('template', `made for template "${game.template}", the manifest is "${manifest.id}"`);
  else if (major(game.version) !== major(manifest.version))
    add('version', `made for template ${game.version}, the manifest is ${manifest.version} (the major must match)`);

  const slotIds = new Set(manifest.assetSlots.map((s) => s.id));
  for (const slot of manifest.assetSlots) {
    if (!(slot.id in game.assets) && !slot.optional) add(`assets.${slot.id}`, `missing ${slot.kind} for slot "${slot.label}"`);
  }
  for (const key of Object.keys(game.assets)) if (!slotIds.has(key)) add(`assets.${key}`, 'not an asset slot of this template');

  const textIds = new Set(manifest.textSlots.map((t) => t.id));
  for (const slot of manifest.textSlots) {
    const value = game.texts[slot.id];
    if (value === undefined) {
      if (slot.default === undefined) add(`texts.${slot.id}`, `missing text for "${slot.label}"`);
    } else if (value.length > slot.max) add(`texts.${slot.id}`, `"${slot.label}" is ${value.length} characters, max ${slot.max}`);
  }
  for (const key of Object.keys(game.texts)) if (!textIds.has(key)) add(`texts.${key}`, 'not a text slot of this template');

  const paramIds = new Set(manifest.params.map((p) => p.id));
  for (const p of manifest.params) {
    const value = game.params[p.id];
    if (value === undefined) continue;
    const path = `params.${p.id}`;
    if (p.type === 'number') {
      if (typeof value !== 'number') add(path, `"${p.label}" expects a number`);
      else if (value < p.min || value > p.max) add(path, `"${p.label}" must be between ${p.min} and ${p.max}`);
      else if (!onStep(value, p.min, p.step)) add(path, `"${p.label}" moves in steps of ${p.step}`);
    } else if (p.type === 'boolean') {
      if (typeof value !== 'boolean') add(path, `"${p.label}" expects true or false`);
    } else if (typeof value !== 'string' || !p.choices.some((c) => c.id === value)) {
      add(path, `"${p.label}" must be one of ${p.choices.map((c) => c.id).join(', ')}`);
    }
  }
  for (const key of Object.keys(game.params)) if (!paramIds.has(key)) add(`params.${key}`, 'not a parameter of this template');

  const { min, max } = manifest.levels;
  if (game.levels.length < min || game.levels.length > max) add('levels', `needs between ${min} and ${max} levels, has ${game.levels.length}`);
  const patternIds = new Set(manifest.levelPatterns.map((l) => l.id));
  game.levels.forEach((level, i) => {
    if (!patternIds.has(level.pattern)) add(`levels[${i}].pattern`, `unknown level pattern "${level.pattern}"`);
  });

  // v1.2 step 2: a text template's content against its spec (a quiz's questions, a story's graph).
  issues.push(...contentIssues(manifest, game));
  // v1.2 step 4: painted levels and rule cards against the manifest's `paint` and `rules`.
  issues.push(...paintIssues(manifest, game), ...ruleIssues(manifest, game));

  // The declared length against the pacing (step 20), once the levels (and the content) themselves are sound.
  const levelsSound = !issues.some((issue) => issue.path === 'levels' || issue.path.startsWith('levels[') || issue.path === 'content' || issue.path.startsWith('content.'));
  if (levelsSound) {
    const length = checkLength(manifest, game);
    if (length.verdict === 'reject' && length.message) add('length', length.message);
  }

  return issues.length > 0 ? fail(issues) : { ok: true, value: withDefaults(manifest, game) };
}

/**
 * The game with every missing param and defaulted text filled from the manifest, and a clip's
 * missing `seconds` filled with `PREVIEW_SECONDS.default`. Does not validate.
 */
export function withDefaults(manifest: TemplateManifest, game: Game): Game {
  const params: Record<string, ParamValue> = { ...game.params };
  for (const p of manifest.params) if (params[p.id] === undefined) params[p.id] = p.default;
  const texts: Record<string, string> = { ...game.texts };
  for (const t of manifest.textSlots) if (texts[t.id] === undefined && t.default !== undefined) texts[t.id] = t.default;
  const preview = game.preview?.clip && game.preview.seconds === undefined ? { ...game.preview, seconds: PREVIEW_SECONDS.default } : game.preview;
  return preview === undefined ? { ...game, params, texts } : { ...game, params, texts, preview };
}
