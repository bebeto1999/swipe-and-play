/**
 * v1.2 step 1 (`crpub01`, "Close the make-to-feed loop"): a creator game is published for everyone by the
 * web origin's function `POST /api/games/publish` once its checks pass (the template schema, the pictures'
 * screening verdicts, the text filter on the title and the words, the daily limit), poster first; its clip
 * is recorded afterwards by the owner's recorder (`npm run clips:watch`). Plain TS with no imports: the web
 * bundle, the function, the recorder and `media.ts` (which the Vite configs load by relative path) share it.
 */

/** The function's route on the web origin. */
export const PUBLISH_PATH = '/api/games/publish';
/** Games one account may publish in 24 hours (each costs the text filter's model calls); the SQL knob `publishes_per_day`. */
export const PUBLISHES_PER_DAY = 10;
/** The SQLSTATE 23514 constraint the daily limit raises with. */
export const PUBLISH_LIMIT_CONSTRAINT = 'games_publish_daily_limit';

/**
 * Why a game was not published, as a calm category the creator reads (never the filter's flags):
 * `title` and `words` (the text filter), `picture` (a picture not approved, or a picture for a creator who
 * may not use one), `game` (the template's rules: the editor never sends such a game), `limit` (the daily
 * limit), `paused` (a report on the game or its creator waits for the review), `removed` (taken down by the
 * review), `owner` (the id is another player's), `account` (guests cannot publish for everyone); v2.0 step 22: `remix` (a
 * remix whose parent is not up any more, says no remix, or whose credit is not the parent's as it reads today).
 */
export const PUBLISH_REASONS = ['title', 'words', 'picture', 'game', 'limit', 'paused', 'removed', 'owner', 'account', 'remix'] as const;
export type PublishReason = (typeof PUBLISH_REASONS)[number];
export const isPublishReason = (value: unknown): value is PublishReason => typeof value === 'string' && (PUBLISH_REASONS as readonly string[]).includes(value);
/** The reasons the SQL records on a refused attempt (the text filter's and the checks'). */
export const PUBLISH_ATTEMPT_REASONS = ['title', 'words', 'picture', 'game'] as const;

/** Where a creator game's media live in the media bucket: `creator/<game id>/<name>.<sha256 first 8>.<ext>` (immutable). */
export const CREATOR_MEDIA_PREFIX = 'creator/';
/** The files a creator game gets: the poster (made on the device at publish), the clips and the still (the recorder's). */
export const CREATOR_MEDIA_NAMES = ['poster', 'preview', 'still'] as const;
export type CreatorMediaName = (typeof CREATOR_MEDIA_NAMES)[number];
export const CREATOR_MEDIA_EXTENSIONS: Readonly<Record<CreatorMediaName, readonly string[]>> = { poster: ['webp', 'png'], preview: ['mp4', 'webm'], still: ['webp'] };
/** A game id (the games table's rule). */
const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const CREATOR_MEDIA_PATTERN = /^creator\/([A-Za-z0-9][A-Za-z0-9_.:-]{0,63})\/(poster|preview|still)\.([0-9a-f]{8})\.(webp|png|mp4|webm)$/;

/** The key of one of a creator game's media files. */
export function creatorMediaKey(game: string, name: CreatorMediaName, sha256: string, ext: string): string {
  if (!GAME_ID.test(game)) throw new Error(`creatorMediaKey: ${game} is not a game id`);
  if (!/^[0-9a-f]{8,64}$/.test(sha256)) throw new Error('creatorMediaKey: a SHA-256 (hex) is needed');
  if (!CREATOR_MEDIA_EXTENSIONS[name].includes(ext)) throw new Error(`creatorMediaKey: .${ext} is not a ${name}`);
  return `${CREATOR_MEDIA_PREFIX}${game}/${name}.${sha256.slice(0, 8)}.${ext}`;
}

/** The parts of a creator media key, or null when it is not one (for `game`, when given, only that game's). */
export function creatorMediaParts(path: unknown, game?: string): { game: string; name: CreatorMediaName; hash: string; ext: string } | null {
  if (typeof path !== 'string') return null;
  const match = CREATOR_MEDIA_PATTERN.exec(path);
  if (!match) return null;
  const [, id = '', name = '', hash = '', ext = ''] = match;
  if (game !== undefined && id !== game) return null;
  if (!CREATOR_MEDIA_EXTENSIONS[name as CreatorMediaName].includes(ext)) return null;
  return { game: id, name: name as CreatorMediaName, hash, ext };
}

export const isCreatorMediaPath = (path: unknown, game?: string): path is string => creatorMediaParts(path, game) !== null;

/** The poster the device makes at publish (a still of the game's own pictures on its scene): phone-shaped. */
export const POSTER_SIZE = { width: 360, height: 640 } as const;
/** The poster's ceiling in bytes (a WebP of the library art is a few tens of KB). */
export const POSTER_MAX_BYTES = 100 * 1024;

/** A creator game's media as the server keeps them (`games.preview`) and hands them out (`creator_games`, `my_games`): bucket keys. */
export interface CreatorMedia {
  poster?: string;
  /** Every encoding of the clip, MP4 first (the card's `<source>` order). */
  clips?: string[];
  /** The WebM (the catalog's `clip` field). */
  clip?: string;
  still?: string;
  seconds?: number;
}

/** A server answer's media, checked: only this game's keys of the right kind; null when there is nothing. */
export function readCreatorMedia(value: unknown, game: string): CreatorMedia | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const media: CreatorMedia = {};
  if (creatorMediaParts(raw.poster, game)?.name === 'poster') media.poster = raw.poster as string;
  const clips = Array.isArray(raw.clips) ? raw.clips.filter((key): key is string => creatorMediaParts(key, game)?.name === 'preview') : [];
  const still = creatorMediaParts(raw.still, game)?.name === 'still' ? (raw.still as string) : undefined;
  if (clips.length && still) {
    media.clips = [...clips].sort((a, b) => (a.endsWith('.mp4') ? 0 : 1) - (b.endsWith('.mp4') ? 0 : 1));
    media.clip = clips.find((key) => key.endsWith('.webm')) ?? clips[0];
    media.still = still;
    if (typeof raw.seconds === 'number' && Number.isFinite(raw.seconds) && raw.seconds >= 1 && raw.seconds <= 30) media.seconds = raw.seconds;
  }
  return media.poster || media.clips ? media : null;
}

/** Whether a game's media include a recorded clip (the creator's "Clip ready"). */
export const hasCreatorClip = (media: CreatorMedia | null | undefined): boolean => Boolean(media?.clips?.length && media.still);
