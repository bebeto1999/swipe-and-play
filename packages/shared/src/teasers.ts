/**
 * Teasers (Part 2 of docs/home-b-and-teasers.md, the owner's design of 2026-12-10): a creator's short video about one of
 * their OWN published games, up to 15 s, shown for 24 hours in Home's circles row, opening the game. Instagram's stories,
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
 * video the creator chooses from their phone (`source` `import`), re-recorded by the app at 480x854, at most the first
 * 15 s (`TEASER_IMPORT`); its own sound is kept only from 16 (`sound`), then mixed under the music and checked like a
 * voice. And a new player (a guest, or an account following fewer than 5 creators) gets suggested creators in the circles
 * row (`TeaserCreator.suggested`, 16 and over only; `TEASER_SUGGEST`).
 *
 * Plain TS. It reuses part 5b's pieces (the face bubble, the music library, the sniffing, the seal, the retry rule) from
 * `./preview` and part 6's clip checks from `./moments`.
 */
import { BUBBLE_CORNERS, PREVIEW_BUBBLE, PREVIEW_MUSIC, PREVIEW_RETRY, type BubbleCorner } from './preview';

export { BUBBLE_CORNERS as TEASER_CORNERS, PREVIEW_BUBBLE as TEASER_BUBBLE, PREVIEW_RETRY as TEASER_RETRY, PREVIEW_MUSIC as TEASER_MUSIC };
export type TeaserCorner = BubbleCorner;

// ---------- the numbers ----------

/** Teasers one creator may open in 24 hours (`open_teaser`; a deleted one still counts; the 4th: 429 `limit`). */
export const TEASERS_PER_DAY = 3;
/** The SQLSTATE 23514 constraint the daily limit raises with. */
export const TEASER_LIMIT_CONSTRAINT = 'teasers_daily_limit';
/** A teaser shows for this long, counted from when it PASSED the checks (not from when it was posted). */
export const TEASER_LIVE_HOURS = 24;
/** One not checked within this long after it was posted is dropped (Activity says so: reason `time`). */
export const TEASER_CHECK_HOURS = 48;
/** The review job's daily sweep deletes the files of teasers that ended more than this long ago. */
export const TEASER_SWEEP_AFTER_HOURS = 24;
/** At most this many expired teasers per sweep call (the job calls again while there are more). */
export const TEASER_SWEEP_BATCH = 100;

// ---------- the stickers and the music ----------

/** The fixed sticker set (no free text). `beat-my-score` shows the creator's live best on the game. */
export const TEASER_STICKERS = ['new-game', 'beat-my-score', 'update', 'coming-soon'] as const;
export type TeaserSticker = (typeof TEASER_STICKERS)[number];
export const isTeaserSticker = (value: unknown): value is TeaserSticker => typeof value === 'string' && (TEASER_STICKERS as readonly string[]).includes(value);

/** The sticker's words as the maker's chips say them. */
export const TEASER_STICKER_NAMES: Record<TeaserSticker, string> = {
  'new-game': 'New game',
  'beat-my-score': 'Beat my score',
  update: 'Update',
  'coming-soon': 'Coming soon',
};

/** A score as stickers and captions write it: a whole one as 1,535, else with one decimal (the database's moment_score_text). */
export function teaserScoreText(score: number): string {
  if (!Number.isFinite(score)) return '';
  return Number.isInteger(score) ? score.toLocaleString('en-US') : score.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** The words a sticker shows over the video: "Beat my 1,535" with the creator's best (none yet: "Beat my score"). */
export function teaserStickerText(sticker: TeaserSticker, best: number | null | undefined): string {
  if (sticker === 'beat-my-score' && typeof best === 'number' && Number.isFinite(best) && best > 0) return `Beat my ${teaserScoreText(best)}`;
  return TEASER_STICKER_NAMES[sticker];
}

/** The music: one of the preview library's 6 tracks (`PREVIEW_MUSIC` ids), or none. */
export const TEASER_MUSIC_IDS: readonly string[] = PREVIEW_MUSIC.map((track) => track.id);
export const isTeaserMusic = (value: unknown): value is string => typeof value === 'string' && TEASER_MUSIC_IDS.includes(value);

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
 * clip plays once (at most 15 s), 16 and over only. Both together stay well under the web server's body limit.
 */
export const TEASER_MEDIA_RULES: Record<TeaserPieceName, { types: readonly string[]; maxBytes: number; minMs: number; maxMs: number }> = {
  clip: { types: ['video/webm', 'video/mp4'], maxBytes: 6 * 1024 * 1024, minMs: 2_000, maxMs: 21_000 },
  face: { types: ['video/webm', 'video/mp4'], maxBytes: 6 * 1024 * 1024, minMs: 500, maxMs: 15_500 },
};
/** The whole request: both pieces and the form's own bytes. */
export const TEASER_FORM_OVERHEAD_BYTES = 64 * 1024;
export const TEASER_UPLOAD_MAX_BYTES = TEASER_MEDIA_RULES.clip.maxBytes + TEASER_MEDIA_RULES.face.maxBytes + TEASER_FORM_OVERHEAD_BYTES;

/** The face: a 3-2-1 countdown, then the face and voice while the clip plays once (at most 15 s). */
export const TEASER_REACTION = { countdownS: 3, maxMs: 15_000 } as const;

// ---------- where the clip came from (Part 3) ----------

/**
 * `run`: the creator's play of the game (the keeper's last run, as before Part 3; its game sound always kept). `import`: a
 * video the creator chose from their phone ("From my phone"), re-recorded by the app; its own sound kept only from 16.
 * The database's `public.teasers.source` (check `teasers_source_known`).
 */
export const TEASER_SOURCES = ['run', 'import'] as const;
export type TeaserSource = (typeof TEASER_SOURCES)[number];
export const isTeaserSource = (value: unknown): value is TeaserSource => typeof value === 'string' && (TEASER_SOURCES as readonly string[]).includes(value);

/**
 * The app's re-record of an imported video (apps/web/src/teasers/importVideo.ts): played once and drawn on a 480x854 canvas
 * (9:16, cover-cropped), recorded with MediaRecorder at `fps`, at most the first `maxMs`; shorter than `minMs`: refused
 * with a plain line. The bit rates keep 15 s well under the clip piece's cap (`TEASER_MEDIA_RULES.clip.maxBytes`), so a
 * phone's 40 MB original never goes over mobile data.
 */
export const TEASER_IMPORT = { width: 480, height: 854, fps: 30, minMs: 3_000, maxMs: 15_000, videoBps: 1_000_000, audioBps: 64_000 } as const;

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
 */
export const TEASER_FORM_FIELDS = ['game', 'sticker', 'music', 'corner', 'mirror', 'consent', 'clipMs', 'faceMs', 'source', 'sound'] as const;

/**
 * Answers: 202 `{teaser: {id, status: 'queued'}}`; `{error}` 400 (`shape`, `media-type`, `media-missing`,
 * `media-length`), 401 `session`, 403 `not-allowed` (a guest, no handle, a held account, no published game of theirs) or
 * `age` (a face under 16 or without consent; Part 3: an imported video's own sound under 16), 404 `not-found` (not one of the caller's published games), 413 `too-big`,
 * 429 `limit`, 503 `unavailable` or `not-configured`.
 */
export const TEASER_UPLOAD_ERRORS = ['shape', 'media-type', 'media-missing', 'media-length', 'session', 'not-allowed', 'age', 'not-found', 'too-big', 'limit', 'unavailable', 'not-configured'] as const;
export type TeaserUploadError = (typeof TEASER_UPLOAD_ERRORS)[number];

/** The form's fields read strictly (the function's step 2): every value of the right shape, or null. */
export interface TeaserFields {
  game: string;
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
 */
export function parseTeaserFields(get: (name: (typeof TEASER_FORM_FIELDS)[number]) => string | null): TeaserFields | null {
  const game = get('game');
  if (game === null || !TEASER_GAME_ID.test(game)) return null;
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
  return {
    game,
    sticker: stickerText === '' ? null : (stickerText as TeaserSticker),
    music: musicText === '' ? null : musicText,
    corner,
    mirror: yes(get('mirror')),
    consent: yes(get('consent')),
    clipMs,
    faceMs,
    source,
    sound: soundSaid ?? source === 'run',
  };
}

/** Where a raw piece waits for the worker, sealed: under `reviews/<user>/`, which DELETE /api/reviews empties. */
export const teaserPieceKey = (user: string, teaser: string, name: TeaserPieceName | string): string => `reviews/${user}/teasers/${teaser}/${name}.sealed`;

/** The made files: `teasers/<user id>/<teaser id>.<hash8>.mp4` and `.webp` (DELETE /api/photos takes the whole prefix). */
export const TEASERS_PREFIX = 'teasers/';
export const teaserVideoKey = (user: string, teaser: string, hash8: string): string => `${TEASERS_PREFIX}${user}/${teaser}.${hash8}.mp4`;
export const teaserPosterKey = (user: string, teaser: string, hash8: string): string => `${TEASERS_PREFIX}${user}/${teaser}.${hash8}.webp`;
const UUID_TEXT = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const TEASER_ID = new RegExp(`^${UUID_TEXT}$`);
export const TEASER_FILE_KEY = new RegExp(`^teasers/${UUID_TEXT}/${UUID_TEXT}\\.[0-9a-f]{8}\\.(mp4|webp)$`);

// ---------- the worker's video ----------

/**
 * The video the worker makes: 480x854 (9:16), 30 fps, H.264 main and AAC, faststart; the LAST `playMs` of the clip (all
 * of it when shorter), full frame; the face in the bubble's corner from its start when there is one; the game's sound,
 * the music under it and the voice over both; the last 400 ms faded; at most `maxMs` and `maxBytes`. A WebP poster from
 * the gameplay alone.
 */
export const TEASER_OUTPUT = { width: 480, height: 854, fps: 30, playMs: 15_000, maxMs: 15_000, maxBytes: 2_097_152, posterMaxBytes: 150 * 1024, audioKbps: 64, videoMaxKbps: 850 } as const;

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
    case 'media': return 'the video could not be read.';
    case 'picture': return 'something in it did not pass the picture check.';
    case 'words': return 'something said in it did not pass the word check.';
    case 'age': return 'faces and voices are for creators 16 and over.';
    case 'game': return 'the game is no longer published.';
    case 'time': return "we couldn't check it within 48 hours.";
    default: return 'it could not be checked right now.';
  }
}

/** Activity's lines (the game's title in them). A teaser not checked within 48 hours is DROPPED, said as such. */
export const teaserLiveText = (title: string): string => `Your teaser for ${title} is live`;
export const teaserRefusedText = (title: string, reason: string | null | undefined): string => `Your teaser for ${title} couldn't be used: ${teaserRefusalText(reason)}`;
export const teaserDroppedText = (title: string): string => `Your teaser for ${title} was dropped: ${teaserRefusalText('time')}`;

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
