import { CLIP_BUDGET_BYTES, CLIP_FORMATS, CLIP_FROM, clipFormatOf, clipType } from '@sap/shared';
import { z } from 'zod';
import { IdSchema, PREVIEW_SECONDS, fail, issuesOf, type Issue, type Validation } from './entry';

/**
 * The clip manifest (step 22): `apps/web/public/catalog/clips.json`, written by the recorder
 * (`npm run catalog:clips`, `tools/catalog-form` `clips/`) beside the clips it records, read by the
 * catalog check and by step 28's upload to R2. One entry per catalog game: its files (each encoding,
 * with type, URL, size and SHA-256, so the upload and any later integrity check can verify them), the
 * still from the clip's first frame, the clip's length, the window of the take it was cut from (seconds
 * after the game's first drawn frame: never menus or loading), how lively that window scored, when it
 * was recorded and `from: "real-play"` (the game's own run, never edited, sped up or composited).
 *
 * Exact bytes differ between recordings (encoders are not byte-stable), so nothing compares a clip to
 * a fresh build: the checks are that every game has its files, each within `CLIP_BUDGET_BYTES`, and
 * that the files on disk are the ones the manifest describes.
 *
 * Moved here from `@sap/templates` `clips.ts` unchanged on 2026-12-07, when the old engine's packages were removed.
 */
export const CLIP_MANIFEST_VERSION = 1;
export const CLIP_MANIFEST_FILE = 'clips.json';
/** The still's type: a WebP picture of the clip's first frame. */
export const CLIP_STILL_TYPE = 'image/webp';
/** A still is a picture, far smaller than its clip. */
export const CLIP_STILL_BUDGET_BYTES = 100 * 1024;

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, 'a SHA-256 in lower-case hex');
/** The deck media step: a gated catalog's assets too (`/catalog/<folder>/assets/<id>/`, matched by shape: no bundle names the gated folder). */
const CatalogUrlSchema = z.string().regex(/^\/catalog\/(?:[a-z0-9]+\/)?assets\/[a-z0-9][a-z0-9-]*\/[^/?#]+$/, 'a file under /catalog/assets/<id>/');
/** Where a catalog's games keep their files by default (each game's own folder under it). */
export const CLIP_ASSETS_BASE = '/catalog/assets/';

export const ClipFileSchema = z.strictObject({
  /** The full type with codecs (`@sap/shared` `clipType`), what the card's `<source type>` says. */
  type: z.string().min(1),
  /** Root-relative on the feed origin today (`/catalog/assets/<id>/preview.mp4`); step 28 maps it to the CDN. */
  url: CatalogUrlSchema,
  bytes: z.number().int().positive(),
  sha256: Sha256Schema,
});
export type ClipFile = z.infer<typeof ClipFileSchema>;

export const ClipStillSchema = z.strictObject({
  type: z.literal(CLIP_STILL_TYPE),
  url: CatalogUrlSchema,
  bytes: z.number().int().positive(),
  sha256: Sha256Schema,
});
export type ClipStill = z.infer<typeof ClipStillSchema>;

export const ClipEntrySchema = z.strictObject({
  /** The catalog game's id. */
  id: IdSchema,
  /** One file per encoding, in the card's order (MP4 first). */
  files: z.array(ClipFileSchema).min(1).max(CLIP_FORMATS.length),
  /** The clip's first frame as a picture (the video's own poster). */
  still: ClipStillSchema,
  /** The clip's length in seconds. */
  seconds: z.number().min(PREVIEW_SECONDS.min).max(PREVIEW_SECONDS.max),
  /** Where in the take the clip was cut: seconds after the game's first drawn frame. */
  window: z.strictObject({ from: z.number().min(0), to: z.number().positive() }),
  /** How lively the window is, 0 (still) to 1 (every frame moves a lot): the mean of its capped frame differences. */
  liveliness: z.number().min(0).max(1),
  /** When it was recorded (ISO 8601, UTC). */
  recordedAt: z.iso.datetime(),
  /** Recorded from the game's own run. */
  from: z.literal(CLIP_FROM),
  /** The take: its length after the first drawn frame, its frame rate, and whether the game said first-frame (else the card's reveal fallback stood in). */
  take: z.strictObject({ seconds: z.number().positive(), fps: z.number().int().positive(), firstFrame: z.boolean() }),
});
export type ClipEntry = z.infer<typeof ClipEntrySchema>;

export const ClipManifestSchema = z.strictObject({
  version: z.literal(CLIP_MANIFEST_VERSION),
  /** The budget the clips were recorded under, per file. */
  budgetBytes: z.number().int().positive(),
  clips: z.array(ClipEntrySchema),
});
export type ClipManifest = z.infer<typeof ClipManifestSchema>;

export interface ClipManifestOptions {
  /** Each file's ceiling; `CLIP_BUDGET_BYTES` by default. */
  budgetBytes?: number;
  /** The catalog's game ids: each must have exactly one entry, and no entry may name another game. */
  ids?: ReadonlyArray<string>;
  /** The clip's frame rate, for the window check: `to - from` is `seconds` within one frame. */
  fps?: number;
  /** The deck media step: the folder the games' own folders sit in (`CLIP_ASSETS_BASE` by default; the gated catalog's for the decks). */
  assets?: string;
}

/**
 * Checks a clip manifest: its shape; each file's type is a known clip format matching its URL, one
 * per format, under the budget and in the game's own folder; the still is the game's and under its
 * budget; the window lies after the first frame, inside the take, and is `seconds` long; ids are
 * unique and, given `ids`, cover the catalog exactly.
 */
export function validateClipManifest(input: unknown, options: ClipManifestOptions = {}): Validation<ClipManifest> {
  const parsed = ClipManifestSchema.safeParse(input);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const manifest = parsed.data;
  const budget = options.budgetBytes ?? CLIP_BUDGET_BYTES;
  const frame = 1 / (options.fps ?? 25);
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  const seen = new Set<string>();
  manifest.clips.forEach((entry, i) => {
    const at = (key: string) => `clips[${i}].${key}`;
    if (seen.has(entry.id)) add(at('id'), `duplicate entry for "${entry.id}"`);
    seen.add(entry.id);
    const folder = `${options.assets ?? CLIP_ASSETS_BASE}${entry.id}/`;
    const formats = new Set<string>();
    entry.files.forEach((file, j) => {
      const fileAt = (key: string) => at(`files[${j}].${key}`);
      const format = clipFormatOf(file.url);
      if (!format) add(fileAt('url'), 'not a clip file (.mp4 or .webm)');
      else {
        if (file.type !== clipType(format)) add(fileAt('type'), `should be "${clipType(format)}" for a .${format.ext}`);
        if (formats.has(format.ext)) add(fileAt('url'), `a second .${format.ext} file`);
        formats.add(format.ext);
      }
      if (!file.url.startsWith(folder)) add(fileAt('url'), `not in the game's folder ${folder}`);
      if (file.bytes > budget) add(fileAt('bytes'), `${file.bytes} bytes is over the clip budget of ${budget}`);
    });
    const order = entry.files.map((f) => CLIP_FORMATS.findIndex((format) => format === clipFormatOf(f.url)));
    if (order.some((place, j) => j > 0 && place < (order[j - 1] ?? -1))) add(at('files'), `out of order: ${CLIP_FORMATS.map((f) => f.ext).join(' before ')}`);
    if (!entry.still.url.startsWith(folder)) add(at('still.url'), `not in the game's folder ${folder}`);
    if (entry.still.bytes > CLIP_STILL_BUDGET_BYTES) add(at('still.bytes'), `${entry.still.bytes} bytes is over the still budget of ${CLIP_STILL_BUDGET_BYTES}`);
    if (entry.window.to <= entry.window.from) add(at('window'), 'ends before it starts');
    if (Math.abs(entry.window.to - entry.window.from - entry.seconds) > frame + 1e-9) add(at('window'), `is ${(entry.window.to - entry.window.from).toFixed(2)} s long, the clip ${entry.seconds} s`);
    if (entry.window.to > entry.take.seconds + frame + 1e-9) add(at('window.to'), `past the end of the ${entry.take.seconds} s take`);
  });
  if (options.ids) {
    for (const id of options.ids) if (!seen.has(id)) add('clips', `no clip for "${id}"`);
    manifest.clips.forEach((entry, i) => {
      if (!options.ids?.includes(entry.id)) add(`clips[${i}].id`, `"${entry.id}" is not a catalog game`);
    });
  }
  return issues.length ? fail(issues) : { ok: true, value: manifest };
}
