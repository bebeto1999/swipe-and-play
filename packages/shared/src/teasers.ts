/**
 * Teasers (Part 2 of docs/home-b-and-teasers.md, the owner's design of 2026-12-10): a creator's short video about one of
 * their OWN published games, up to 30 s (a video from the phone: 15), shown for 24 hours in Home's circles row, opening the game. Instagram's stories,
 * for creators only.
 *
 * One contract for every side, behind its own door (`@sap/shared/teasers`, never the index):
 * - the web app (apps/web/src/teasers: the maker sheet, the viewer, the circles' read, "Use for my teaser" on a run's
 *   result);
 * - the upload function (`POST /api/teasers`, apps/api/src/teasers.ts) and the single delete (`DELETE /api/teasers/<id>`);
 * - the database (supabase/migrations/20261210110000_teasers.sql);
 * - the review job (tools/review/src/teaser.ts), which renders, screens and stores it, and sweeps the expired files.
 *
 * What a teaser is made of: the creator's play of that game (the keeper's last run, `apps/web/src/game/clip.ts`: the last
 * 10 s, or up to 15 s when the keeper holds more), for 16 and over with a yes their face in a bubble and their voice (as
 * moments), one of the 6 tracks of the preview library or none, and one sticker from a fixed set. No free text anywhere.
 * A sticker is DATA the viewer draws over the video, never burned in; "Beat my score" reads the creator's live best.
 *
 * Part 3 (the owner's last add of 2026-12-10, supabase/migrations/20261210120000_teasers_more.sql): the clip may also be a
 * video the creator chooses from their phone (`source` `import`), re-recorded by the app at 720x1280, at most the first
 * 15 s (`TEASER_IMPORT`); its own sound is kept only from 16 (`sound`), then mixed under the music and checked like a
 * voice. And a new player (a guest, or an account following fewer than 5 creators) gets suggested creators in the circles
 * row (`TeaserCreator.suggested`, 16 and over only; `TEASER_SUGGEST`).
 *
 * STORIES (the owner's feedback of 2026-12-11, docs/stories.md, supabase/migrations/20261211010000_stories.sql): a teaser
 * becomes a story as Instagram has them. The table and every name here stay "teaser"; only the words players see change.
 * - Anyone with an account and a handle may post (no published game needed), 13 to 15 too with the teen rules.
 * - Three sources: `run` (a play of ANY published game, its game required), `import` (a video from the camera or the
 *   gallery) and `photo` (one picture). For a video or a photo the game is optional: with none, the viewer shows no Play.
 * - An optional caption (`TEASER_CAPTION_MAX`, 16 and over only, checked like a comment before anything is stored), kept
 *   as text and drawn by the viewer.
 * - Two more stickers (`devlog`, `behind-the-scenes`); `beat-my-score` needs a tagged game.
 * - 5 stories a day count (refused and failed ones do not; deleted ones do), and at most 15 uploads a day whatever their
 *   outcome (`TEASERS_PER_DAY`, `TEASER_OPENS_PER_DAY`).
 * - A refused story says which rule fired and where in the video (`TeaserRefusalDetail`).
 * What the app builds from: `StoryRow`, `HomeStories`, `StoryStatusAnswer` and their parsers at the end of this file. The
 * older `TeaserRow`, `HomeTeasers`, `TeaserStatusAnswer` and their parsers stay as they were (the app before stories keeps
 * working: it drops a story with no video or no game).
 *
 * Plain TS. It reuses part 5b's pieces (the face bubble, the music library, the sniffing, the seal, the retry rule) from
 * `./preview`, part 6's clip checks from `./moments`, and the comments' normalizing from `./comments`.
 */
import { num, t as tr } from './i18n';
import { commentLength, normalizeComment } from './comments';
import { BUBBLE_CORNERS, PREVIEW_BUBBLE, PREVIEW_MUSIC, PREVIEW_RETRY, type BubbleCorner } from './preview';

export { BUBBLE_CORNERS as TEASER_CORNERS, PREVIEW_BUBBLE as TEASER_BUBBLE, PREVIEW_RETRY as TEASER_RETRY, PREVIEW_MUSIC as TEASER_MUSIC };
export type TeaserCorner = BubbleCorner;

// ---------- the numbers ----------

/**
 * Stories that COUNT per account in 24 hours (`open_teaser`; the 6th: 429 `limit`). Since stories (2026-12-11, was 3): one
 * that was refused or failed does not count; one its author deleted still does.
 */
export const TEASERS_PER_DAY = 5;
/** The SQLSTATE 23514 constraint the daily limit raises with. */
export const TEASER_LIMIT_CONSTRAINT = 'teasers_daily_limit';
/**
 * Uploads one account may OPEN in 24 hours whatever their outcome (refused, failed and deleted ones included; the 16th:
 * 429 `tries`), so nobody can burn the checking allowance. Its own 23514 constraint, and the hint `tries`.
 */
export const TEASER_OPENS_PER_DAY = 15;
export const TEASER_OPENS_CONSTRAINT = 'teasers_daily_opens';
/** A teaser shows for this long, counted from when it PASSED the checks (not from when it was posted). */
export const TEASER_LIVE_HOURS = 24;
/** One not checked within this long after it was posted is dropped (Activity says so: reason `time`). */
export const TEASER_CHECK_HOURS = 48;
/** The review job's daily sweep deletes the files of teasers that ended more than this long ago. */
export const TEASER_SWEEP_AFTER_HOURS = 24;
/** At most this many expired teasers per sweep call (the job calls again while there are more). */
export const TEASER_SWEEP_BATCH = 100;

// ---------- the stickers and the music ----------

/**
 * The fixed sticker set (no free text). `beat-my-score` shows the author's live best on the tagged game. Stories
 * (2026-12-11): + `devlog` and `behind-the-scenes` (append only: the database's check lists them in this order).
 */
export const TEASER_STICKERS = ['new-game', 'beat-my-score', 'update', 'coming-soon', 'devlog', 'behind-the-scenes'] as const;
export type TeaserSticker = (typeof TEASER_STICKERS)[number];
export const isTeaserSticker = (value: unknown): value is TeaserSticker => typeof value === 'string' && (TEASER_STICKERS as readonly string[]).includes(value);
/** Stickers that only make sense with a tagged game (a story with none cannot carry them: 400 `shape`). */
export const TEASER_GAME_STICKERS: readonly TeaserSticker[] = ['beat-my-score'];
export const teaserStickerNeedsGame = (sticker: TeaserSticker | null | undefined): boolean => sticker != null && TEASER_GAME_STICKERS.includes(sticker);

/** The sticker's words as the maker's chips say them. */
export const TEASER_STICKER_NAMES: Record<TeaserSticker, string> = {
  'new-game': tr('New game'),
  'beat-my-score': tr('Beat my score'),
  update: tr('Update'),
  'coming-soon': tr('Coming soon'),
  devlog: tr('Devlog'),
  'behind-the-scenes': tr('Behind the scenes'),
};

/** A score as stickers and captions write it: a whole one as 1,535, else with one decimal (the database's moment_score_text). */
export function teaserScoreText(score: number): string {
  if (!Number.isFinite(score)) return '';
  return Number.isInteger(score) ? num(score) : num(score, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** The words a sticker shows over the video: "Beat my 1,535" with the creator's best (none yet: "Beat my score"). */
export function teaserStickerText(sticker: TeaserSticker, best: number | null | undefined): string {
  if (sticker === 'beat-my-score' && typeof best === 'number' && Number.isFinite(best) && best > 0) return tr`Beat my ${teaserScoreText(best)}`;
  return TEASER_STICKER_NAMES[sticker];
}

/** The music: one of the preview library's 6 tracks (`PREVIEW_MUSIC` ids), or none. */
export const TEASER_MUSIC_IDS: readonly string[] = PREVIEW_MUSIC.map((track) => track.id);
export const isTeaserMusic = (value: unknown): value is string => typeof value === 'string' && TEASER_MUSIC_IDS.includes(value);

/** The same song at the level it has under a preview in the feed (`preview-music/quiet/`): an iPhone ignores a page's volume, so the file itself is quieter (2026-12-29). */
export const previewSongUrl = (id: string): string | null => {
  const track = PREVIEW_MUSIC.find((t) => t.id === id);
  return track ? `/studio/preview-music/quiet/${track.file}` : null;
};

/** A track's file as the app serves it (the Studio's public folder: `/studio/preview-music/<file>`). */
export const teaserMusicUrl = (id: string): string | null => {
  const track = PREVIEW_MUSIC.find((t) => t.id === id);
  return track ? `/studio/preview-music/${track.file}` : null;
};

// ---------- the pieces the app sends ----------

export const TEASER_PIECE_NAMES = ['clip', 'face'] as const;
export type TeaserPieceName = (typeof TEASER_PIECE_NAMES)[number];
export const TEASER_PIECE_NAME = /^(clip|face)$/;

/**
 * The pieces' types (base, before `;codecs=`), caps and lengths. `clip`: the game's rolling clip (10 to 20 s from the
 * keeper, untrusted: re-checked by the app, the function and the worker). `face`: the face and voice, recorded while the
 * clip plays once (at most 30 s), 16 and over only. Both together stay well under the web server's body limit.
 */
export const TEASER_MEDIA_RULES: Record<TeaserPieceName, { types: readonly string[]; maxBytes: number; minMs: number; maxMs: number }> = {
  // Picture quality (2026-12-15): the clip is up to 720 px wide now (the keeper's 2.5 Mb/s for at most 21 s, the import's
  // 2.8 Mb/s for 15 s: under 7 MB), so 8.5 MB (it was 6 MB) as a moment's; with the face, under the web server's 15 MB.
  clip: { types: ['video/webm', 'video/mp4'], maxBytes: 18 * 1024 * 1024, minMs: 2_000, maxMs: 61_000 },
  face: { types: ['video/webm', 'video/mp4'], maxBytes: 10 * 1024 * 1024, minMs: 500, maxMs: 30_500 },
};
/** The whole request: both pieces and the form's own bytes. */
export const TEASER_FORM_OVERHEAD_BYTES = 64 * 1024;
export const TEASER_UPLOAD_MAX_BYTES = TEASER_MEDIA_RULES.clip.maxBytes + TEASER_MEDIA_RULES.face.maxBytes + TEASER_FORM_OVERHEAD_BYTES;

/** The face: a 3-2-1 countdown, then the face and voice while the clip plays once (at most 30 s, a run's story). */
export const TEASER_REACTION = { countdownS: 3, maxMs: 30_000 } as const;

// ---------- a photo story (2026-12-11) ----------

/** A photo story's one piece: the form's file field, and its name in the sealed store (`teaserPieceKey(user, id, 'photo')`). */
export const TEASER_PHOTO_PIECE = 'photo';
export const TEASER_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type TeaserPhotoType = (typeof TEASER_PHOTO_TYPES)[number];
/**
 * What the app sends for a photo story: a JPEG, PNG or WebP it ALREADY downsized (longest side at most `maxSide`), at
 * most `maxBytes` (1.5 MB). The function and the review job read the type and the size from the bytes themselves.
 */
export const TEASER_PHOTO_RULES = { types: TEASER_PHOTO_TYPES as readonly string[], maxBytes: 1_572_864, maxSide: 1920, minSide: 64 } as const;
/**
 * What the review job stores for a photo story: a WebP that fits inside `maxWidth` x `maxHeight` (the aspect kept, never
 * cropped, never made bigger), every metadata field stripped (the place it was taken above all), at most `maxBytes`.
 * Picture quality (2026-12-15): inside 1080x1920 and at most 700 KB (it was 720x1280 and 300 KB). The picture CHECK
 * still sees a copy inside `TEASER_PHOTO_CHECK` (the size it always saw), so a photo costs the same to check.
 */
export const TEASER_PHOTO_OUTPUT = { maxWidth: 1080, maxHeight: 1920, maxBytes: 700 * 1024 } as const;
export const TEASER_PHOTO_CHECK = { maxWidth: 720, maxHeight: 1280 } as const;

const u16be = (b: Uint8Array, at: number): number => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const u32be = (b: Uint8Array, at: number): number => (((b[at] ?? 0) << 24) | ((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0)) >>> 0;
const u16le = (b: Uint8Array, at: number): number => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, at: number): number => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) | ((b[at + 2] ?? 0) << 16);
const asciiAt = (b: Uint8Array, at: number, length: number): string => String.fromCharCode(...b.subarray(at, at + length));

/**
 * A photo's real type and size, read from its own first bytes (never the declared type): a JPEG (its first frame header),
 * a PNG (IHDR) or a WebP (lossy, lossless or extended); null for anything else. Only the headers are read: nothing is
 * decoded, so a picture that claims an enormous size is turned away before any decoder sees it.
 */
export function teaserPhotoInfo(bytes: Uint8Array): { type: TeaserPhotoType; width: number; height: number } | null {
  const b = bytes;
  if (b.length >= 24 && b[0] === 0x89 && asciiAt(b, 1, 3) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a && u32be(b, 8) === 13 && asciiAt(b, 12, 4) === 'IHDR') {
    return { type: 'image/png', width: u32be(b, 16), height: u32be(b, 20) };
  }
  if (b.length >= 30 && asciiAt(b, 0, 4) === 'RIFF' && asciiAt(b, 8, 4) === 'WEBP') {
    const chunk = asciiAt(b, 12, 4);
    if (chunk === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return { type: 'image/webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    if (chunk === 'VP8L' && b[20] === 0x2f) {
      const [b1 = 0, b2 = 0, b3 = 0, b4 = 0] = b.subarray(21, 25);
      return { type: 'image/webp', width: 1 + (((b2 & 0x3f) << 8) | b1), height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)) };
    }
    if (chunk === 'VP8X') return { type: 'image/webp', width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
    return null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    // The segments after SOI, up to the first frame header (SOF0 to SOF15, but not DHT, JPG or DAC): its height and width.
    let at = 2;
    while (at + 9 < b.length) {
      if (b[at] !== 0xff) return null;
      const marker = b[at + 1] ?? 0;
      if (marker === 0xff) { at += 1; continue; }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { at += 2; continue; }
      if (marker === 0xd9 || marker === 0xda) return null;
      const length = u16be(b, at + 2);
      if (length < 2) return null;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { type: 'image/jpeg', width: u16be(b, at + 7), height: u16be(b, at + 5) };
      }
      at += 2 + length;
    }
  }
  return null;
}

/** Why a photo cannot be a story's picture, read from its bytes: null when it can. */
export function teaserPhotoProblem(bytes: Uint8Array): 'empty' | 'too-big' | 'type' | 'size' | null {
  if (bytes.length === 0) return 'empty';
  if (bytes.length > TEASER_PHOTO_RULES.maxBytes) return 'too-big';
  const info = teaserPhotoInfo(bytes);
  if (!info) return 'type';
  const { width, height } = info;
  if (Math.min(width, height) < TEASER_PHOTO_RULES.minSide || Math.max(width, height) > TEASER_PHOTO_RULES.maxSide) return 'size';
  return null;
}

/** The size a photo is stored at: inside `TEASER_PHOTO_OUTPUT`, the aspect kept, never bigger than it was (whole pixels). */
export function teaserPhotoFit(width: number, height: number, inside: { maxWidth: number; maxHeight: number } = TEASER_PHOTO_OUTPUT): { width: number; height: number } {
  const scale = Math.min(1, inside.maxWidth / width, inside.maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// ---------- the caption (2026-12-11) ----------

/** A story's caption: optional, at most this many characters after trimming, 16 and over only. */
export const TEASER_CAPTION_MAX = 80;
/** A caption as it is checked and kept: the comments' normalizing (hidden characters out, one space, trimmed). */
export const normalizeTeaserCaption = (text: string): string => normalizeComment(text);
/** Why a caption cannot be sent at all (before any filter): too long. An empty one is no caption, not a problem. */
export function teaserCaptionProblem(text: string): 'long' | null {
  return commentLength(normalizeTeaserCaption(text)) > TEASER_CAPTION_MAX ? 'long' : null;
}

// ---------- where the clip came from (Part 3) ----------

/**
 * `run`: the creator's play of the game (the keeper's last run, as before Part 3; its game sound always kept). `import`: a
 * video the creator chose from their phone ("From my phone"), re-recorded by the app; its own sound kept only from 16.
 * The database's `public.teasers.source` (check `teasers_source_known`).
 * Stories (2026-12-11): a `run` may be of ANY published game (its game is required); an `import` is a video from the
 * camera or the gallery; + `photo`: one picture from the camera or the gallery (no video, no music, no face bubble).
 */
export const TEASER_SOURCES = ['run', 'import', 'photo'] as const;
export type TeaserSource = (typeof TEASER_SOURCES)[number];
export const isTeaserSource = (value: unknown): value is TeaserSource => typeof value === 'string' && (TEASER_SOURCES as readonly string[]).includes(value);

/** What the viewer plays: a `video` (a run or an import) or a `photo`. */
export const TEASER_KINDS = ['video', 'photo'] as const;
export type TeaserKind = (typeof TEASER_KINDS)[number];
export const teaserKindOf = (source: TeaserSource): TeaserKind => (source === 'photo' ? 'photo' : 'video');
/** How long the viewer shows a photo story before the next one (a video plays its own length). */
export const TEASER_PHOTO_SHOW_MS = 5_000;

/**
 * The app's re-record of an imported video (apps/web/src/teasers/importVideo.ts): played once and drawn on a 720x1280 canvas
 * (9:16, cover-cropped), recorded with MediaRecorder at `fps`, at most the first `maxMs`; shorter than `minMs`: refused
 * with a plain line. The bit rates keep 15 s well under the clip piece's cap (`TEASER_MEDIA_RULES.clip.maxBytes`), so a
 * phone's 40 MB original never goes over mobile data. Picture quality (2026-12-15): 720x1280 at 2.8 Mb/s (it was
 * 480x854 at 1 Mb/s): 15 s is about 5.4 MB; the worker makes it again at up to 2.5 Mb/s.
 */
export const TEASER_IMPORT = { width: 720, height: 1280, fps: 30, minMs: 3_000, maxMs: 15_000, videoBps: 2_800_000, audioBps: 64_000 } as const;

// ---------- suggested creators (Part 3) ----------

/**
 * `home_teasers()`'s suggestions, for a NEW player only (no session, a guest, or an account following fewer than
 * `untilFollows` creators): after the followed and Rising creators, at most `max` other creators with a live teaser, 16 and
 * over only, ranked by their games' plays in the last `days`, then the newest teaser. The live numbers are rows of
 * `private.rank_config` (teaser_suggest_until_follows, teaser_suggest_max, teaser_suggest_days); these are their first
 * values.
 */
export const TEASER_SUGGEST = { untilFollows: 5, max: 10, days: 7 } as const;

// ---------- the upload ----------

/** `POST /api/teasers` (multipart) and `DELETE /api/teasers/<id>` on the web origin, with the session as a bearer. */
export const TEASERS_PATH = '/api/teasers';
export const teaserPath = (id: string): string => `${TEASERS_PATH}/${encodeURIComponent(id)}`;

/**
 * The form's fields beside the files: `game` (one of the creator's own published games), `sticker` (a `TEASER_STICKERS`
 * id or empty), `music` (a track id or empty), `corner` (the bubble's corner, with a face), `mirror` (`yes`: the face as
 * the creator saw themself), `consent` (`yes` with a face), `clipMs` and `faceMs` (the device's timers). Part 3: `source`
 * (`run` or `import`; empty: a run, as the app before Part 3 sends it) and `sound` (`yes` or `no`: whether the clip's own
 * sound is kept; empty: kept for a run, taken out of an import; a run never says `no`).
 * Stories (2026-12-11): `source` may be `photo` (the file field is then `photo`, never `clip`); `game` may be empty for an
 * import or a photo (any published game otherwise); `caption` (optional free text, `TEASER_CAPTION_MAX`, 16 and over).
 */
export const TEASER_FORM_FIELDS = ['game', 'sticker', 'music', 'corner', 'mirror', 'consent', 'clipMs', 'faceMs', 'source', 'sound', 'caption'] as const;

/**
 * Answers: 202 `{teaser: {id, status: 'queued'}}`; `{error}` 400 (`shape`, `media-type`, `media-missing`,
 * `media-length`), 401 `session`, 403 `not-allowed` (a guest, no handle, a held account, no published game of theirs) or
 * `age` (a face under 16 or without consent; Part 3: an imported video's own sound under 16), 404 `not-found` (not one of the caller's published games), 413 `too-big`,
 * 429 `limit`, 503 `unavailable` or `not-configured`.
 * Stories (2026-12-11): 400 `caption-long` (over `TEASER_CAPTION_MAX`), 422 `caption` (the caption did not pass the word
 * check: nothing was stored, the story can be sent again with other words), 403 `age` also for a caption under 16, 404
 * `not-found` for a tagged game that is not published, 429 `tries` (`TEASER_OPENS_PER_DAY` uploads in 24 hours).
 */
export const TEASER_UPLOAD_ERRORS = ['shape', 'media-type', 'media-missing', 'media-length', 'session', 'not-allowed', 'age', 'not-found', 'too-big', 'limit', 'unavailable', 'not-configured', 'caption', 'caption-long', 'tries'] as const;
export type TeaserUploadError = (typeof TEASER_UPLOAD_ERRORS)[number];

/** The form's fields read strictly (the function's step 2): every value of the right shape, or null. */
export interface TeaserFields {
  /** The tagged game: required for a run; optional for an import or a photo (null: none). */
  game: string | null;
  sticker: TeaserSticker | null;
  music: string | null;
  corner: TeaserCorner | null;
  mirror: boolean;
  consent: boolean;
  clipMs: number | null;
  faceMs: number | null;
  /** Part 3: where the clip came from, and whether its own sound is kept (always for a run). */
  source: TeaserSource;
  sound: boolean;
  /** Stories: the caption, normalized (null: none). Its length is NOT checked here (`teaserCaptionProblem`). */
  caption: string | null;
}

/** A game id as the catalog and the database write it. */
export const TEASER_GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const yes = (value: string | null): boolean => value === 'yes' || value === 'true' || value === 'on';
/** A number field as the device sent it: null when absent, NaN when it does not read. */
function msField(value: string | null): number | null {
  if (value === null || value === '') return null;
  if (!/^\d+(\.\d+)?$/.test(value.trim())) return Number.NaN;
  return Number(value.trim());
}

/** A yes-or-no field: true, false, null when absent or empty, undefined when it does not read. */
function yesNo(value: string | null): boolean | null | undefined {
  if (value === null || value === '') return null;
  if (value === 'yes' || value === 'true' || value === 'on') return true;
  if (value === 'no' || value === 'false' || value === 'off') return false;
  return undefined;
}

/**
 * Reads the upload's text fields (each name at most once, checked by the caller): null when the game is not an id, the
 * sticker or the music is not one of ours, or a length does not read. An empty `sticker` or `music` is none. Part 3: null
 * when the source is not ours, the sound does not read, or a run says its sound is not kept.
 * Stories: the game may be absent or empty for an import or a photo (a run needs one; so does a `TEASER_GAME_STICKERS`
 * sticker); a photo has no music, no face fields, no lengths and no sound.
 */
export function parseTeaserFields(get: (name: (typeof TEASER_FORM_FIELDS)[number]) => string | null): TeaserFields | null {
  const gameText = get('game') ?? '';
  if (gameText !== '' && !TEASER_GAME_ID.test(gameText)) return null;
  const game = gameText === '' ? null : gameText;
  const stickerText = get('sticker') ?? '';
  const musicText = get('music') ?? '';
  if (stickerText !== '' && !isTeaserSticker(stickerText)) return null;
  if (musicText !== '' && !isTeaserMusic(musicText)) return null;
  const cornerText = get('corner') ?? '';
  const corner = (BUBBLE_CORNERS as readonly string[]).includes(cornerText) ? (cornerText as TeaserCorner) : null;
  if (cornerText !== '' && !corner) return null;
  const clipMs = msField(get('clipMs'));
  const faceMs = msField(get('faceMs'));
  if (Number.isNaN(clipMs) || Number.isNaN(faceMs)) return null;
  const sourceText = get('source') ?? '';
  if (sourceText !== '' && !isTeaserSource(sourceText)) return null;
  const source: TeaserSource = sourceText === '' ? 'run' : (sourceText as TeaserSource);
  const soundSaid = yesNo(get('sound'));
  if (soundSaid === undefined || (source === 'run' && soundSaid === false)) return null;
  const sticker = stickerText === '' ? null : (stickerText as TeaserSticker);
  // Stories: a run is of a game; a sticker about a score needs the game it is on.
  if (game === null && (source === 'run' || teaserStickerNeedsGame(sticker))) return null;
  // A photo is one picture: no track, no face, no lengths, no sound of its own.
  if (source === 'photo' && (musicText !== '' || cornerText !== '' || clipMs !== null || faceMs !== null || soundSaid === true || yes(get('consent')) || yes(get('mirror')))) return null;
  const caption = normalizeTeaserCaption(get('caption') ?? '');
  return {
    game,
    sticker,
    music: musicText === '' ? null : musicText,
    corner,
    mirror: yes(get('mirror')),
    consent: yes(get('consent')),
    clipMs,
    faceMs,
    source,
    sound: source === 'photo' ? false : (soundSaid ?? source === 'run'),
    caption: caption === '' ? null : caption,
  };
}

/** Where a raw piece waits for the worker, sealed: under `reviews/<user>/`, which DELETE /api/reviews empties. */
export const teaserPieceKey = (user: string, teaser: string, name: TeaserPieceName | string): string => `reviews/${user}/teasers/${teaser}/${name}.sealed`;

/**
 * The made files: `teasers/<user id>/<teaser id>.<hash8>.mp4` and `.webp` (DELETE /api/photos takes the whole prefix).
 * A photo story has no video: its picture is stored at the poster's key (`teaserPosterKey`).
 */
export const TEASERS_PREFIX = 'teasers/';
export const teaserVideoKey = (user: string, teaser: string, hash8: string): string => `${TEASERS_PREFIX}${user}/${teaser}.${hash8}.mp4`;
export const teaserPosterKey = (user: string, teaser: string, hash8: string): string => `${TEASERS_PREFIX}${user}/${teaser}.${hash8}.webp`;
const UUID_TEXT = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const TEASER_ID = new RegExp(`^${UUID_TEXT}$`);
export const TEASER_FILE_KEY = new RegExp(`^teasers/${UUID_TEXT}/${UUID_TEXT}\\.[0-9a-f]{8}\\.(mp4|webp)$`);

// ---------- the worker's video ----------

/**
 * The video the worker makes: 720x1280 (9:16; 480x854 until 2026-12-15), 30 fps, H.264 main and AAC, faststart; the LAST
 * `playMs` of the clip (all of it when shorter), full frame; the face in the bubble's corner from its start when there is one; the game's sound,
 * the music under it and the voice over both; the last 400 ms faded; at most `maxMs` and `maxBytes`. A WebP poster from
 * the gameplay alone.
 */
export const TEASER_OUTPUT = { width: 720, height: 1280, fps: 30, playMs: 30_000, maxMs: 30_000, maxBytes: 10_485_760, posterMaxBytes: 300 * 1024, audioKbps: 64, videoMaxKbps: 2500 } as const;

// ---------- where a teaser stands ----------

/**
 * As the creator reads it (`my_teaser_status`): queued, making, waiting (a check failed for a reason of the teaser; it is
 * tried again), live (in the circles until `until`), ended (its 24 hours are over), refused, error (`time`: dropped).
 */
export const TEASER_STATUSES = ['queued', 'making', 'waiting', 'live', 'ended', 'refused', 'error'] as const;
export type TeaserStatus = (typeof TEASER_STATUSES)[number];

/** Why a teaser was not used. */
export const TEASER_REFUSALS = ['media', 'picture', 'words', 'age', 'game', 'check', 'time'] as const;
export type TeaserRefusal = (typeof TEASER_REFUSALS)[number];

/** The calm reason Activity gives for a teaser that was not used. */
export function teaserRefusalText(reason: string | null | undefined): string {
  switch (reason) {
    case 'media': return tr('the video could not be read.');
    case 'picture': return tr('something in it did not pass the picture check.');
    case 'words': return tr('something said in it did not pass the word check.');
    case 'age': return tr('faces and voices are for creators 16 and over.');
    case 'game': return tr('the game is no longer published.');
    case 'time': return tr('we couldn\'t check it within 48 hours.');
    default: return tr('it could not be checked right now.');
  }
}

/** Activity's lines (the game's title in them). A teaser not checked within 48 hours is DROPPED, said as such. */
export const teaserLiveText = (title: string): string => tr`Your teaser for ${title} is live`;
export const teaserRefusedText = (title: string, reason: string | null | undefined): string => tr`Your teaser for ${title} couldn't be used: ${teaserRefusalText(reason)}`;
export const teaserDroppedText = (title: string): string => tr`Your teaser for ${title} was dropped: ${teaserRefusalText('time')}`;

// ---------- why a story was refused, and where (2026-12-11) ----------

/**
 * Which rule refused a story (`my_teaser_status().recent[].rule`, and the moments' read): for reason `picture` one of the
 * picture check's (`sexual`, `violence`, `hate`, `child`, or `person`: a real person in a story of someone under 16); for
 * reason `words` the word check's (`word`, `email`, `phone`). Null when the reason needs no rule, or for older rows.
 */
export const TEASER_REFUSAL_RULES = ['sexual', 'violence', 'hate', 'child', 'person', 'word', 'email', 'phone'] as const;
export type TeaserRefusalRule = (typeof TEASER_REFUSAL_RULES)[number];

/** A refusal's detail as the reads give it: the rule, where in the video (ms from its start; null: a photo, or words), the number. */
export interface TeaserRefusalDetail {
  rule: string | null;
  atMs: number | null;
  score: number | null;
}

/** The detail's three fields read from a status row (`rule`, `at_ms`, `score`), each null when absent or malformed. */
export function parseRefusalDetail(value: unknown): TeaserRefusalDetail {
  const row = typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const rule = typeof row.rule === 'string' && /^[a-z][a-z, -]{0,59}$/.test(row.rule) ? row.rule : null;
  const atMs = typeof row.at_ms === 'number' && Number.isFinite(row.at_ms) && row.at_ms >= 0 ? Math.round(row.at_ms) : null;
  const score = typeof row.score === 'number' && Number.isFinite(row.score) && row.score >= 0 && row.score <= 1 ? row.score : null;
  return { rule, atMs, score };
}

/** A moment of a video as a clock reads it: 4,200 ms is "0:04". */
export function teaserClockText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The plain line for a refused story or moment, with where when it is known: "The picture check flagged the frame at
 * 0:04." Null when the reason is neither `picture` nor `words` (the calm reason of `teaserRefusalText` is all there is).
 * The rule `person` (a real person in a story of someone under 16) is said as what it is, so its author knows what to change.
 */
export function teaserRefusalDetailText(reason: string | null | undefined, detail: Partial<TeaserRefusalDetail> | null | undefined, kind: TeaserKind = 'video'): string | null {
  if (reason === 'picture' && detail?.rule === 'person') {
    const where = kind === 'photo' ? tr('in the photo') : typeof detail.atMs === 'number' ? tr`at ${teaserClockText(detail.atMs)}` : tr('in it');
    return tr`The picture check saw a real person ${where}. Under 16, a story can't show one.`;
  }
  if (reason === 'picture') {
    if (kind === 'photo') return tr('The picture check flagged the photo.');
    return typeof detail?.atMs === 'number' ? tr`The picture check flagged the frame at ${teaserClockText(detail.atMs)}.` : tr('The picture check flagged a frame.');
  }
  if (reason === 'words') return tr('The word check flagged something said in it.');
  return null;
}

/** The report target of a teaser on the device's report store (`moderation/reports.ts`), stored in `reports.teaser`. */
export const TEASER_REPORT_PREFIX = 'teaser:';
export const teaserReportTarget = (id: string): string => `${TEASER_REPORT_PREFIX}${id}`;
export const reportedTeaser = (target: string): string | null => (target.startsWith(TEASER_REPORT_PREFIX) && TEASER_ID.test(target.slice(TEASER_REPORT_PREFIX.length)) ? target.slice(TEASER_REPORT_PREFIX.length) : null);

// ---------- what the reads answer (the database's JSON, parsed field by field) ----------

/** A creator's public face, `private.home_person` (the photo and name for 16 and over only). */
export interface TeaserPerson {
  handle: string;
  avatar: string | null;
  house: boolean;
  adult: boolean;
  verified: boolean;
  photo: string | null;
  name: string | null;
}

/** One live teaser as the circles' read gives it. `best` only with the "Beat my score" sticker (the creator's best now). */
export interface TeaserRow {
  id: string;
  game: string;
  title: string;
  sticker: TeaserSticker | null;
  best: number | null;
  video: string;
  poster: string;
  face: boolean;
  /** When it went live, and when it leaves the circles (ISO). */
  at: string;
  until: string;
  mine: boolean;
}

/** A creator in the circles row with their live teasers, oldest first (the viewer plays them in that order). */
export interface TeaserCreator {
  person: TeaserPerson;
  followed: boolean;
  rising: boolean;
  /** Part 3: suggested to a new player (16 and over only; the viewer's header says "Suggested"). */
  suggested: boolean;
  teasers: TeaserRow[];
}

/**
 * `home_teasers()`: the caller's own live teasers, then the creators with one: followed ones first, then Rising ones, then
 * (a new player only, Part 3) the suggested ones.
 */
export interface HomeTeasers {
  mine: TeaserRow[];
  creators: TeaserCreator[];
}

/** `my_teaser_status()`: whether the caller may post (and on which games), the day's count, the recent teasers. */
export interface TeaserStatusAnswer {
  can: boolean;
  adult: boolean;
  today: number;
  limit: number;
  games: Array<{ id: string; title: string }>;
  recent: Array<{ id: string; game: string; title: string; status: TeaserStatus; reason: string | null; at: string }>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);
const isoText = (value: unknown): string | null => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null);

export function parseTeaserPerson(value: unknown): TeaserPerson | null {
  if (!isRecord(value)) return null;
  const handle = text(value.handle);
  if (!handle) return null;
  const adult = value.adult === true;
  return {
    handle,
    avatar: text(value.avatar),
    house: value.house === true,
    adult,
    verified: value.verified === true,
    // The teen rule again on this side: never a photo or a name for 13 to 15.
    photo: adult ? text(value.photo) : null,
    name: adult ? text(value.name) : null,
  };
}

const TEASER_MEDIA_KEY = /^teasers\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[0-9a-f]{8}\.(mp4|webp)$/;

export function parseTeaserRow(value: unknown): TeaserRow | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const game = text(value.game);
  const video = text(value.video);
  const poster = text(value.poster);
  const at = isoText(value.at);
  const until = isoText(value.until);
  if (!id || !TEASER_ID.test(id) || !game || !video || !poster || !TEASER_MEDIA_KEY.test(video) || !TEASER_MEDIA_KEY.test(poster) || !at || !until) return null;
  const sticker = isTeaserSticker(value.sticker) ? value.sticker : null;
  const best = sticker === 'beat-my-score' && typeof value.best === 'number' && Number.isFinite(value.best) ? value.best : null;
  return { id, game, title: text(value.title) ?? game, sticker, best, video, poster, face: value.face === true, at, until, mine: value.mine === true };
}

const rows = (value: unknown): TeaserRow[] => (Array.isArray(value) ? value.map(parseTeaserRow).filter((row): row is TeaserRow => row !== null) : []);

export function parseHomeTeasers(value: unknown): HomeTeasers {
  if (!isRecord(value)) return { mine: [], creators: [] };
  const seen = new Set<string>();
  const creators: TeaserCreator[] = [];
  for (const entry of Array.isArray(value.creators) ? value.creators : []) {
    if (!isRecord(entry)) continue;
    const person = parseTeaserPerson(entry.person);
    const teasers = rows(entry.teasers);
    if (!person || teasers.length === 0 || seen.has(person.handle)) continue;
    const suggested = entry.suggested === true;
    // The teen rule again on this side: a creator under 16 (or of an unknown age) is never suggested to strangers.
    if (suggested && !person.adult) continue;
    seen.add(person.handle);
    creators.push({ person, followed: entry.followed === true, rising: entry.rising === true, suggested, teasers });
  }
  return { mine: rows(value.mine), creators };
}

const isTeaserStatus = (value: unknown): value is TeaserStatus => typeof value === 'string' && (TEASER_STATUSES as readonly string[]).includes(value);

export function parseTeaserStatus(value: unknown): TeaserStatusAnswer | null {
  if (!isRecord(value)) return null;
  const count = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : fallback);
  const games = (Array.isArray(value.games) ? value.games : [])
    .map((g) => (isRecord(g) && text(g.id) && TEASER_GAME_ID.test(String(g.id)) ? { id: String(g.id), title: text(g.title) ?? String(g.id) } : null))
    .filter((g): g is { id: string; title: string } => g !== null);
  const recent = (Array.isArray(value.recent) ? value.recent : [])
    .map((r) => {
      if (!isRecord(r)) return null;
      const id = text(r.id);
      const game = text(r.game);
      const at = isoText(r.at);
      if (!id || !game || !at || !isTeaserStatus(r.status)) return null;
      return { id, game, title: text(r.title) ?? game, status: r.status, reason: text(r.reason), at };
    })
    .filter((r): r is TeaserStatusAnswer['recent'][number] => r !== null);
  return { can: value.can === true && games.length > 0, adult: value.adult === true, today: count(value.today, 0), limit: count(value.limit, TEASERS_PER_DAY), games, recent };
}

// ---------- stories: what the reads answer since 2026-12-11 (the same JSON, read with the new fields) ----------

/**
 * One live story as the circles' read gives it (`home_teasers()`, the same rows `TeaserRow` reads, with the story fields):
 * - `kind`: `video` (play `video`, show `poster` first) or `photo` (show `picture`, which is also `poster`, for
 *   `TEASER_PHOTO_SHOW_MS`);
 * - `game` and `title`: the tagged game, or null (then no Play button);
 * - `caption`: plain text the viewer draws (never markup), or null; never set for an author under 16;
 * - `best`: only with the "Beat my score" sticker and a game.
 */
export interface StoryRow {
  id: string;
  kind: TeaserKind;
  source: TeaserSource;
  game: string | null;
  title: string | null;
  sticker: TeaserSticker | null;
  best: number | null;
  caption: string | null;
  /** The video's key (null for a photo). */
  video: string | null;
  /** The video's poster; for a photo, the photo itself. */
  poster: string;
  /** A photo story's picture key (null for a video). */
  picture: string | null;
  face: boolean;
  at: string;
  until: string;
  mine: boolean;
}

/** A person in the circles row with their live stories, oldest first. */
export interface StoryCreator {
  person: TeaserPerson;
  followed: boolean;
  rising: boolean;
  suggested: boolean;
  stories: StoryRow[];
}

export interface HomeStories {
  mine: StoryRow[];
  creators: StoryCreator[];
}

/** One of the caller's recent stories (`my_teaser_status().recent`), with why and where when it was refused. */
export interface StoryRecent extends TeaserRefusalDetail {
  id: string;
  kind: TeaserKind;
  game: string | null;
  title: string | null;
  caption: string | null;
  status: TeaserStatus;
  reason: string | null;
  at: string;
}

/**
 * `my_teaser_status()` as stories read it: `can` is whether the account may post at all (a handle, 13 and over, not held;
 * NO game needed); `today` of `limit` stories count (refused and failed ones do not); `opens` of `opensLimit` uploads were
 * opened whatever their outcome; `games` are the caller's own published games (and the house games for an account on the
 * owner's house list): a shortlist of handy tags, not a limit (any published game may be tagged).
 */
export interface StoryStatusAnswer {
  can: boolean;
  adult: boolean;
  today: number;
  limit: number;
  opens: number;
  opensLimit: number;
  games: Array<{ id: string; title: string }>;
  recent: StoryRecent[];
}

const TEASER_PICTURE_KEY = /^teasers\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[0-9a-f]{8}\.webp$/;
const TEASER_VIDEO_KEY = /^teasers\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[0-9a-f]{8}\.mp4$/;
const captionOf = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const caption = normalizeTeaserCaption(value);
  return caption !== '' && commentLength(caption) <= TEASER_CAPTION_MAX ? caption : null;
};
const kindOf = (value: Record<string, unknown>): TeaserKind => (value.kind === 'photo' ? 'photo' : 'video');

/** A story row read field by field; null when it cannot be shown (no picture; a video without its video). */
export function parseStoryRow(value: unknown): StoryRow | null {
  if (!isRecord(value)) return null;
  const id = text(value.id);
  const kind = kindOf(value);
  const video = text(value.video);
  const poster = text(value.poster) ?? text(value.picture);
  const at = isoText(value.at);
  const until = isoText(value.until);
  if (!id || !TEASER_ID.test(id) || !poster || !TEASER_PICTURE_KEY.test(poster) || !at || !until) return null;
  if (kind === 'video' && (!video || !TEASER_VIDEO_KEY.test(video))) return null;
  const game = text(value.game);
  const tagged = game && TEASER_GAME_ID.test(game) ? game : null;
  const sticker = isTeaserSticker(value.sticker) ? value.sticker : null;
  const best = tagged && sticker === 'beat-my-score' && typeof value.best === 'number' && Number.isFinite(value.best) ? value.best : null;
  const source: TeaserSource = kind === 'photo' ? 'photo' : isTeaserSource(value.source) && value.source !== 'photo' ? value.source : 'run';
  return {
    id, kind, source,
    game: tagged,
    title: tagged ? (text(value.title) ?? tagged) : null,
    // A score sticker with no game left to play is not drawn.
    sticker: sticker && teaserStickerNeedsGame(sticker) && !tagged ? null : sticker,
    best,
    caption: captionOf(value.caption),
    video: kind === 'video' ? video : null,
    poster,
    picture: kind === 'photo' ? poster : null,
    face: kind === 'video' && value.face === true,
    at, until,
    mine: value.mine === true,
  };
}

const storyRows = (value: unknown): StoryRow[] => (Array.isArray(value) ? value.map(parseStoryRow).filter((row): row is StoryRow => row !== null) : []);

/** `home_teasers()` read as stories (the same rules as `parseHomeTeasers`: the teen rule, one entry per handle). */
export function parseHomeStories(value: unknown): HomeStories {
  if (!isRecord(value)) return { mine: [], creators: [] };
  const seen = new Set<string>();
  const creators: StoryCreator[] = [];
  for (const entry of Array.isArray(value.creators) ? value.creators : []) {
    if (!isRecord(entry)) continue;
    const person = parseTeaserPerson(entry.person);
    let stories = storyRows(entry.teasers);
    // The teen rule again on this side: never a caption from an author under 16 (or of an unknown age).
    if (person && !person.adult) stories = stories.map((story) => ({ ...story, caption: null }));
    if (!person || stories.length === 0 || seen.has(person.handle)) continue;
    const suggested = entry.suggested === true;
    if (suggested && !person.adult) continue;
    seen.add(person.handle);
    creators.push({ person, followed: entry.followed === true, rising: entry.rising === true, suggested, stories });
  }
  return { mine: storyRows(value.mine), creators };
}

/** `my_teaser_status()` read as stories. */
export function parseStoryStatus(value: unknown): StoryStatusAnswer | null {
  if (!isRecord(value)) return null;
  const count = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : fallback);
  const games = (Array.isArray(value.games) ? value.games : [])
    .map((g) => (isRecord(g) && text(g.id) && TEASER_GAME_ID.test(String(g.id)) ? { id: String(g.id), title: text(g.title) ?? String(g.id) } : null))
    .filter((g): g is { id: string; title: string } => g !== null);
  const recent = (Array.isArray(value.recent) ? value.recent : [])
    .map((r): StoryRecent | null => {
      if (!isRecord(r)) return null;
      const id = text(r.id);
      const at = isoText(r.at);
      if (!id || !at || !isTeaserStatus(r.status)) return null;
      const game = text(r.game);
      return { id, kind: kindOf(r), game, title: game ? (text(r.title) ?? game) : null, caption: captionOf(r.caption), status: r.status, reason: text(r.reason), at, ...parseRefusalDetail(r) };
    })
    .filter((r): r is StoryRecent => r !== null);
  const today = count(value.today, 0);
  return {
    can: value.can === true,
    adult: value.adult === true,
    today,
    limit: count(value.limit, TEASERS_PER_DAY),
    opens: count(value.opens, today),
    opensLimit: count(value.opens_limit, TEASER_OPENS_PER_DAY),
    games,
    recent,
  };
}
