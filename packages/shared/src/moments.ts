/**
 * "Share my run" (part 6, the owner's approved design of 2026-12-09): a player's MOMENT. After a great run the player keeps
 * the last 10 seconds of their play, can add their face bubble and voice (16 and over only), and posts it to Home under
 * their handle: "@moussa beat @awa's record on Paint Grab". Under 16: no face and no voice, only the gameplay, under the
 * handle and the drawn avatar, with no counts shown.
 *
 * One contract for every side, behind its own door (`@sap/shared/moments`, never the index):
 * - the game origin's rolling recorder (`packages/mminer/src/play/keep-clip.ts`, hosted as `/assets/sap-keep-<sha8>.js`;
 *   mMiner has no `@sap/shared`: its copies of `MOMENT_KEEP` are held equal by a test);
 * - the feed (apps/web: the clip asked of the card's own frame at game over, the offer, the composer, Home, the profile);
 * - the upload function (`POST /api/moments`, apps/api/src/moments.ts) and the single delete (`DELETE /api/moments/<id>`);
 * - the database (supabase/migrations/20261210090000_moments.sql), which writes the caption from what is true;
 * - the review job (tools/review/src/moment.ts), which renders, screens and stores it.
 *
 * Plain TS. It reuses part 5b's pieces (the face bubble's shape, the sniffing, the seal, the retry rule) from `./preview`.
 */
import { t } from './i18n';
import { BUBBLE_CORNERS, PREVIEW_BUBBLE, PREVIEW_RETRY, mimeBase, sniffContainer, type BubbleCorner } from './preview';

export { BUBBLE_CORNERS as MOMENT_CORNERS, PREVIEW_BUBBLE as MOMENT_BUBBLE, PREVIEW_RETRY as MOMENT_RETRY };
export type MomentCorner = BubbleCorner;

// ---------- what a moment is ----------

/**
 * Why a run is worth sharing, strongest first. The SERVER picks the kind (`open_moment` reads `game_records`,
 * `weekly_bests` and `game_bests`); the app's own idea is only a hint for which words to show while it asks.
 * - `record`: the best ever on the game (the all-time best, `game_records`);
 * - `crown`: first place in this week's board (`weekly_bests`, the week from Monday 00:00 UTC);
 * - `top3`: second or third place this week;
 * - `best`: the player's own best on the game.
 */
export const MOMENT_KINDS = ['record', 'crown', 'top3', 'best'] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];
export const isMomentKind = (value: unknown): value is MomentKind => typeof value === 'string' && (MOMENT_KINDS as readonly string[]).includes(value);

/** A claim is true only if the best, record or weekly place was set this recently (and matches the run's score). */
export const MOMENT_CLAIM_FRESH_MINUTES = 20;
/** Moments one player may post in 24 hours (counted in SQL, `open_moment`; the 4th: 429 `limit`). */
export const MOMENTS_PER_DAY = 3;
/** The SQLSTATE 23514 constraint the daily limit raises with. */
export const MOMENT_LIMIT_CONSTRAINT = 'moments_daily_limit';
/** Likes one account may give to moments in 24 hours (`like_moment`; 23514 `moment_likes_daily_limit`). */
export const MOMENT_LIKES_PER_DAY = 300;

// ---------- the rolling recorder in the game's frame ----------

/**
 * The game origin's rolling recorder (`packages/mminer/src/play/keep-clip.ts`). MediaRecorder's chunks cannot be cut at
 * any point (only the first carries the header, and a later one need not start on a key frame), so it runs TWO
 * recorders on one captured stream, each started `segmentMs / 2` after the other and restarted when it is `segmentMs`
 * old: at any moment past the first `windowMs` one of them holds between `windowMs` and `segmentMs` of the run, a whole
 * file on its own. Memory is bounded by two segments.
 */
export const MOMENT_KEEP = {
  /** What a clip always holds at least (once the run is that long): the last 30 s (2026-12-27; it was 10), 10 on a weak phone. */
  windowMs: 30_000,
  /** Each recorder's life before it is restarted; a clip is at most this long (plus a frame or two). */
  segmentMs: 60_000,
  /**
   * Picture quality (the owner, 2026-12-15: "the best quality even if that will impact storage"): 30 fps, up to 720 px
   * wide (the screen's own pixels, no longer its CSS width) at 1.8 Mb/s on a strong phone (2.5 until the 30 s of 2026-12-27). `MOMENT_KEEP_PICTURES` has
   * the lighter pictures for the others; the worker scales every one to 720 x 1280.
   */
  fps: 30,
  maxWidth: 720,
  videoBps: 1_800_000,
  audioBps: 64_000,
} as const;
/**
 * The keep's picture by the phone (the keeper's `keepPicture`: `navigator.deviceMemory` of 8 GB, or 6 cores where the
 * browser does not say its memory: `full`; 4 GB or 4 cores: `mid`; else `light`, the keep's numbers of 2026-12-10 for
 * low-end phones: 24 fps, 360 px, 0.6 Mb/s).
 */
export const MOMENT_KEEP_PICTURES = {
  full: { fps: MOMENT_KEEP.fps, maxWidth: MOMENT_KEEP.maxWidth, videoBps: MOMENT_KEEP.videoBps, segmentMs: MOMENT_KEEP.segmentMs },
  mid: { fps: 30, maxWidth: 540, videoBps: 1_200_000, segmentMs: MOMENT_KEEP.segmentMs },
  light: { fps: 24, maxWidth: 360, videoBps: 600_000, segmentMs: 20_000 },
} as const;

/**
 * The keeper's adaptive stop: if, while it records, the game runs below `minFps` for `slowMs` in a row (over at least
 * `minWindows` windows of `windowMs`; one stall alone never counts) or the page reports `longTasks` long tasks within
 * `longTaskSpanMs`, it stops, posts `sap:event` `KEEP_SLOW_EVENT`, and the feed keeps no clips until the app starts again
 * (`apps/web/src/moments/keepClip.ts`). That run gets no "Share my run".
 */
export const KEEP_SLOW_EVENT = 'keep-slow';

/**
 * Host to game: arm or disarm the rolling recorder for the runs that follow (sent before `sap:mode play` and again
 * whenever it changes). The frame starts recording only during a run of play, and only where it can.
 */
export interface KeepMessage { type: 'sap:keep'; on: boolean }
/** Host to game, at game over: the clip of the run that just ended, answered once with the same id. */
export interface ClipRequest { type: 'sap:clip'; id: number }
/** Why there is no clip. */
export const CLIP_PROBLEMS = ['off', 'unsupported', 'no-game', 'tainted', 'short', 'failed', 'slow'] as const;
export type ClipProblem = (typeof CLIP_PROBLEMS)[number];
/** Game to host: the clip (a whole WebM or MP4 file of the last 10 to 20 s of the run) or why there is none. */
export type ClipAnswer =
  | { type: 'sap:clip'; id: number; clip: Blob; ms: number; width: number; height: number; sound: boolean }
  | { type: 'sap:clip'; id: number; problem: ClipProblem };

/** How long the feed waits for the frame's answer at game over before it lets go (no clip: no offer). */
export const CLIP_ANSWER_TIMEOUT_MS = 3_000;

// ---------- the pieces the app sends ----------

export const MOMENT_PIECE_NAMES = ['clip', 'face'] as const;
export type MomentPieceName = (typeof MOMENT_PIECE_NAMES)[number];
export const MOMENT_PIECE_NAME = /^(clip|face)$/;

/**
 * The pieces' types (base, before `;codecs=`), caps and lengths. `clip`: the game's rolling clip, untrusted (a Studio
 * game is a creator's code on the game origin: the frame can say anything), re-checked by the feed (a real video Blob
 * under the cap), the function (the bytes sniffed) and the worker (decoded to its end). `face`: the reaction, recorded
 * while the clip plays once, 16 and over only.
 */
export const MOMENT_MEDIA_RULES: Record<MomentPieceName, { types: readonly string[]; maxBytes: number; minMs: number; maxMs: number }> = {
  // Picture quality (2026-12-15): a kept clip is up to 720 px wide at 2.5 Mb/s now (21 s: under 7 MB), so 8.5 MB (it was 6).
  clip: { types: ['video/webm', 'video/mp4'], maxBytes: 18 * 1024 * 1024, minMs: 2_000, maxMs: 61_000 },
  face: { types: ['video/webm', 'video/mp4'], maxBytes: 4 * 1024 * 1024, minMs: 500, maxMs: 10_500 },
};
/** The whole request: both pieces and the form's own bytes. */
export const MOMENT_FORM_OVERHEAD_BYTES = 64 * 1024;
export const MOMENT_UPLOAD_MAX_BYTES = MOMENT_MEDIA_RULES.clip.maxBytes + MOMENT_MEDIA_RULES.face.maxBytes + MOMENT_FORM_OVERHEAD_BYTES;

/** The reaction: a 3-2-1 countdown, then the face and voice while the clip plays once (at most 10 s). */
export const MOMENT_REACTION = { countdownS: 3, maxMs: 10_000 } as const;

/** Whether a Blob the game's frame handed over looks like a clip at all: a video type we take and a size under the cap. */
export function clipBlobOk(blob: unknown): blob is Blob {
  if (typeof Blob === 'undefined' || !(blob instanceof Blob)) return false;
  if (blob.size <= 0 || blob.size > MOMENT_MEDIA_RULES.clip.maxBytes) return false;
  return MOMENT_MEDIA_RULES.clip.types.includes(mimeBase(blob.type));
}

/** The container the first bytes of a clip say (WebM or MP4), matching its declared type; null otherwise. */
export function clipContainerOk(type: string, head: Uint8Array): boolean {
  const got = sniffContainer(head);
  const base = mimeBase(type);
  return (got === 'webm' && base === 'video/webm') || (got === 'mp4' && base === 'video/mp4');
}

// ---------- the upload ----------

/** `POST /api/moments` (multipart) and `DELETE /api/moments/<id>` on the web origin, with the session as a bearer. */
export const MOMENTS_PATH = '/api/moments';
export const momentPath = (id: string): string => `${MOMENTS_PATH}/${encodeURIComponent(id)}`;

/**
 * The form's fields beside the files: `game` (the game id), `score` (the run's score as claimed), `kind` (the app's
 * hint, never trusted), `corner` (the bubble's corner, with a face), `mirror` (`yes`: the face as the player saw
 * themself, flipped by the server), `consent` (`yes` with a face), `clipMs` and `faceMs` (the device's own timers; the
 * worker decodes the real lengths).
 */
export const MOMENT_FORM_FIELDS = ['game', 'score', 'kind', 'corner', 'mirror', 'consent', 'clipMs', 'faceMs'] as const;

/**
 * Answers: 202 `{moment: {id, status: 'queued', kind, caption}}`; `{error}` 400 (`shape`, `media-type`,
 * `media-missing`, `media-length`: the device's own timer says a piece is too short or too long), 401 `session`, 403 `not-allowed` (a guest, no handle, a held account) or `age` (a face under 16 or
 * without consent), 404 `not-found` (the game), 409 `claim` (not true or not fresh) or `posted` (this run already has a
 * moment), 413 `too-big`, 429 `limit`, 503 `unavailable` or `not-configured`.
 */
export const MOMENT_UPLOAD_ERRORS = ['shape', 'media-type', 'media-missing', 'media-length', 'session', 'not-allowed', 'age', 'not-found', 'claim', 'posted', 'too-big', 'limit', 'unavailable', 'not-configured'] as const;

/** Where a raw piece waits for the worker, sealed (part 5b's seal): under `reviews/<user>/`, which DELETE /api/reviews empties. */
export const momentPieceKey = (user: string, moment: string, name: MomentPieceName | string): string => `reviews/${user}/moments/${moment}/${name}.sealed`;

/** The made files: `moments/<user id>/<moment id>.<hash8>.mp4` and `.webp` (DELETE /api/photos takes the whole prefix). */
export const MOMENTS_PREFIX = 'moments/';
export const momentVideoKey = (user: string, moment: string, hash8: string): string => `${MOMENTS_PREFIX}${user}/${moment}.${hash8}.mp4`;
export const momentPosterKey = (user: string, moment: string, hash8: string): string => `${MOMENTS_PREFIX}${user}/${moment}.${hash8}.webp`;
const UUID_TEXT = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const MOMENT_ID = new RegExp(`^${UUID_TEXT}$`);
export const MOMENT_FILE_KEY = new RegExp(`^moments/${UUID_TEXT}/${UUID_TEXT}\\.[0-9a-f]{8}\\.(mp4|webp)$`);

// ---------- the worker's video ----------

/**
 * The video the worker makes: 720x1280 (9:16; 480x854 until 2026-12-15), 30 fps, H.264 main and AAC, faststart; the LAST `playMs` of the clip (all
 * of it when shorter), full frame (cover), the face in the bubble's corner from its start when there is one, the game's
 * sound mixed with the voice, the last 400 ms faded; at most `maxMs` and `maxBytes`. A WebP poster from the gameplay.
 */
export const MOMENT_OUTPUT = { width: 720, height: 1280, fps: 30, playMs: 10_000, maxMs: 12_000, maxBytes: 4_194_304, posterMaxBytes: 300 * 1024, audioKbps: 64, videoMaxKbps: 2500 } as const;

// ---------- where a moment stands ----------

/** As the player reads it (`my_moment_status`): queued, making, waiting (a check of the moment failed), live, refused, error. */
export const MOMENT_STATUSES = ['queued', 'making', 'waiting', 'live', 'refused', 'error'] as const;
export type MomentStatus = (typeof MOMENT_STATUSES)[number];

/** Why a moment was not used (the worker's and the database's words; the app says each calmly). */
export const MOMENT_REFUSALS = ['media', 'picture', 'words', 'age', 'claim', 'game', 'check', 'time'] as const;
export type MomentRefusal = (typeof MOMENT_REFUSALS)[number];

/** The calm line Activity shows for a moment that was not used. */
export function momentRefusalText(reason: string | null | undefined): string {
  switch (reason) {
    case 'media': return t('the video could not be read.');
    case 'picture': return t('something in it did not pass the picture check.');
    case 'words': return t('something said in it did not pass the word check.');
    case 'age': return t('faces and voices are for players 16 and over.');
    case 'claim': return t('the score was no longer the best.');
    case 'game': return t('the game is no longer published.');
    case 'time': return t('we couldn\'t check it in time.');
    default: return t('it could not be checked right now.');
  }
}

/** Activity's lines (the game's title in them). */
export const momentLiveText = (title: string): string => t`Your moment on ${title} is live`;
export const momentRefusedText = (title: string, reason: string | null | undefined): string => t`Your moment on ${title} couldn't be used: ${momentRefusalText(reason)}`;

// ---------- what the reads answer (the database's JSON; apps/web parses it again, field by field) ----------

/** A player's public face, `private.home_person` (the photo and name for 16 and over only). */
export interface MomentPerson {
  handle: string;
  avatar: string | null;
  house: boolean;
  adult: boolean;
  verified: boolean;
  photo: string | null;
  name: string | null;
}

/**
 * One live moment as Home (`home_feed`'s moment posts), the profile (`player_moments`) and a single read show it.
 * `likes` and `shares` are null for a player under 16 or of unknown band (no counts); `liked` is the caller's.
 */
export interface MomentRow {
  id: string;
  game: string;
  title: string;
  kind: MomentKind;
  score: number;
  caption: string;
  video: string;
  poster: string;
  face: boolean;
  likes: number | null;
  shares: number | null;
  liked: boolean;
  mine: boolean;
  at: string;
  player: MomentPerson;
}

/** `home_feed`'s posts: a game (as part 4a) or a moment (part 6), about one in five, never two in a row. */
export const HOME_MOMENT_EVERY = 5;

/** `my_moment_status(game, score)`: the composer's caption and the day's allowance, and the player's recent moments. */
export interface MomentStatusAnswer {
  today: number;
  limit: number;
  /** The claim for that game and score as the server would write it, or null (not true or not fresh). */
  claim: { kind: MomentKind; caption: string } | null;
  /**
   * 2026-12-11 (20261211010000_stories.sql): a refused moment also says which rule fired, where in the video (ms from its
   * start) and the number (`rule`, `at_ms`, `score` in the database's JSON; `@sap/shared/teasers` `parseRefusalDetail`
   * reads them, `teaserRefusalDetailText` says them). Optional: older parsers leave them out.
   */
  recent: Array<{ id: string; game: string; title: string; status: MomentStatus; reason: string | null; at: string; rule?: string | null; atMs?: number | null; score?: number | null }>;
}

/** The report target of a moment on the device's report store (`moderation/reports.ts`), stored in `reports.moment`. */
export const MOMENT_REPORT_PREFIX = 'moment:';
export const momentReportTarget = (id: string): string => `${MOMENT_REPORT_PREFIX}${id}`;
export const reportedMoment = (target: string): string | null => (target.startsWith(MOMENT_REPORT_PREFIX) && MOMENT_ID.test(target.slice(MOMENT_REPORT_PREFIX.length)) ? target.slice(MOMENT_REPORT_PREFIX.length) : null);
