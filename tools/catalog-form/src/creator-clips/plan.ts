import { creatorMediaKey, hasCreatorClip, readCreatorMedia, screenedPhotoPathsOf, type CreatorMedia } from '@sap/shared';
import { CLIP_SECONDS } from '../definitions';

/**
 * The owner's clip recorder for creator games (v1.2 step 1, `crpub01`; `npm run clips:watch`): a published
 * creator game goes live poster first, and this recorder, polling every few minutes on the owner's PC,
 * records its clip afterwards with the catalog's recorder (`clips/record.ts`: real play, the liveliest
 * window, MP4 + WebM within the budget, the still), puts the files in R2 under `creator/<game id>/` and marks
 * the clip ready (`public.set_creator_clip`, the owner's review secret). This module is the pure part: what
 * the server lists, which games are due, the files' keys. Idempotent by construction: a game with a clip is
 * never due; a game published again (a new `published_at`) is due again; content-addressed keys are never
 * overwritten; a failure backs off.
 */
export interface CreatorClipRow {
  id: string;
  template: string;
  title: string;
  definition: Record<string, unknown>;
  /** The version the clip is recorded from (`set_creator_clip` refuses another). */
  publishedAt: string;
  media: CreatorMedia | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `public.creator_games` rows (published, with definitions and media), checked; anything else dropped. */
export function parseCreatorClipRows(json: unknown): CreatorClipRow[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((row): CreatorClipRow[] => {
    if (!isRecord(row) || typeof row.id !== 'string' || typeof row.template !== 'string' || !isRecord(row.definition) || typeof row.published_at !== 'string') return [];
    return [{ id: row.id, template: row.template, title: typeof row.title === 'string' ? row.title : row.id, definition: row.definition, publishedAt: row.published_at, media: readCreatorMedia(row.preview, row.id) }];
  });
}

/** One failed attempt at a game's version, for the back-off. */
export interface ClipFailure {
  publishedAt: string;
  count: number;
  /** When it last failed (ms). */
  at: number;
}

/** The back-off after the n-th failure of one version: 10 minutes, doubling, at most 6 hours; given up after `CLIP_TRIES`. */
export const CLIP_BACKOFF_MS = 10 * 60_000;
export const CLIP_BACKOFF_MAX_MS = 6 * 60 * 60_000;
export const CLIP_TRIES = 5;
/** Games recorded in one pass at most (about 40 s each with the encodes). */
export const CLIPS_PER_PASS = 3;

export function backoffMs(count: number): number {
  return Math.min(CLIP_BACKOFF_MAX_MS, CLIP_BACKOFF_MS * 2 ** Math.max(0, count - 1));
}

/**
 * The games to record now: published without a clip, not failing (a failure of the SAME version waits out
 * its back-off; after `CLIP_TRIES` that version is left alone until it is published again), the longest
 * waiting first (oldest `published_at`), at most `limit`.
 */
export function clipsDue(rows: readonly CreatorClipRow[], failures: ReadonlyMap<string, ClipFailure>, now: number, limit = CLIPS_PER_PASS): CreatorClipRow[] {
  return rows
    .filter((row) => !hasCreatorClip(row.media))
    .filter((row) => {
      const failed = failures.get(row.id);
      if (!failed || failed.publishedAt !== row.publishedAt) return true;
      return failed.count < CLIP_TRIES && now - failed.at >= backoffMs(failed.count);
    })
    .sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt) || (a.id < b.id ? -1 : 1))
    .slice(0, Math.max(0, limit));
}

/** The failures after one game's attempt: a success forgets it, a failure counts (a new version starts again at one). */
export function afterAttempt(failures: ReadonlyMap<string, ClipFailure>, row: Pick<CreatorClipRow, 'id' | 'publishedAt'>, ok: boolean, now: number): Map<string, ClipFailure> {
  const next = new Map(failures);
  if (ok) {
    next.delete(row.id);
    return next;
  }
  const was = failures.get(row.id);
  next.set(row.id, { publishedAt: row.publishedAt, count: was && was.publishedAt === row.publishedAt ? was.count + 1 : 1, at: now });
  return next;
}

/** Where the recorder writes a game's take (relative to its scratch folder): the catalog recorder's file names. */
export const takePaths = (id: string) => ({ mp4: `creator/${id}/preview.mp4`, webm: `creator/${id}/preview.webm`, still: `creator/${id}/still.webp` });

/** The bucket keys of a recorded take, by each file's SHA-256, and the clip `set_creator_clip` stores. */
export function clipOf(id: string, sha: { mp4: string; webm: string; still: string }, seconds = CLIP_SECONDS): { clips: [string, string]; still: string; seconds: number } {
  return { clips: [creatorMediaKey(id, 'preview', sha.mp4, 'mp4'), creatorMediaKey(id, 'preview', sha.webm, 'webm')], still: creatorMediaKey(id, 'still', sha.still, 'webp'), seconds };
}

/** The game's checked pictures (bucket keys) the record page needs as device copies (the dev server reads no bucket). */
export const picturesOf = (definition: Record<string, unknown>): string[] => screenedPhotoPathsOf(definition.assets);
