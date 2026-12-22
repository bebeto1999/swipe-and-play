/**
 * The preview editor's contract (part 5a, the owner's decisions of 2026-12-09; docs/preview-editor.md). When a creator
 * is about to publish, mMiner Studio's small editor makes the game's PREVIEW, the short video players see on its card:
 * a stretch of the creator's own play (the game band, always shown), optional face clips and a voice-over (16 and over
 * only), and one track from the library below. The Studio sends an EDIT LIST and the media it names; the server (part
 * 5b) re-checks everything here, assembles the video with ffmpeg, screens frames and speech, and stores it.
 *
 * Plain TS with no imports, behind its own door (`@sap/shared/preview`, never the index, so the feed's bundle does not
 * carry it): the Studio, the upload function and the assembler share it.
 */

import { t as tr } from './i18n';

/** The edit list's version; a server refuses any other. */
export const PREVIEW_EDIT_VERSION = 1;

/**
 * The output video: 720x1280 (9:16) at 30 frames a second. Picture quality (the owner, 2026-12-15: "the best quality even
 * if that will impact storage"): it was 480x854, which a phone's 1080 px wide screen stretched more than twice.
 */
export const PREVIEW_CANVAS = { width: 720, height: 1280, fps: 30 } as const;
/** The canvas a Studio page loaded before 2026-12-15 still writes in its edit list: read as today's (every place on it is a fraction). */
export const PREVIEW_CANVAS_BEFORE = { width: 480, height: 854, fps: 30 } as const;
export type PreviewCanvas = { width: number; height: number; fps: number };

/** The owner's limits, in milliseconds. */
export const PREVIEW_LIMITS = {
  /** The whole preview. */
  totalMaxMs: 20_000,
  /** The game band: at least this long ... */
  gameMinMs: 5_000,
  /** ... and at least this share of the whole preview (`band * 2 >= total`). */
  gameMinShare: 0.5,
  /** One recorded take of play. */
  takeMaxMs: 60_000,
  /** One face clip, as recorded. */
  faceClipMaxMs: 10_000,
  /** A face piece on the timeline is at least this long (shorter is a flash). */
  facePieceMinMs: 500,
  /** Face pieces on the timeline. */
  facePiecesMax: 4,
  /** The voice-over, as recorded (it never outlasts the preview). */
  voiceMaxMs: 20_000,
} as const;

export const PREVIEW_LAYOUTS = ['before-after', 'bubble'] as const;
/** `before-after`: face clips fill the screen before or after the game band. `bubble`: the face in a circle over the game. */
export type PreviewLayout = (typeof PREVIEW_LAYOUTS)[number];

export const BUBBLE_CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type BubbleCorner = (typeof BUBBLE_CORNERS)[number];

/**
 * The face bubble, fixed (the creator picks only the corner): a circle `diameter` x the canvas width, `margin` x the
 * canvas width from the two edges of its corner. The face is cropped to the circle (cover, centred) and never larger.
 */
export const PREVIEW_BUBBLE = { diameter: 0.36, margin: 0.05 } as const;

/** The game take inside the canvas: `cover` fills it (centred, the edges cropped), `contain` shows all of it (bars). */
export const GAME_FITS = ['cover', 'contain'] as const;
export type GameFit = (typeof GAME_FITS)[number];

/** The stretch of the play take that is shown. `atMs` is where it starts in the preview. */
export interface PreviewGame {
  /** The media's name: `game` in an upload. */
  media: string;
  inMs: number;
  outMs: number;
  atMs: number;
  fit: GameFit;
  /** The game's own sound, 0 to 1 (0 when the take has none). */
  volume: number;
}

/** A face clip's piece. Before and after: fills the screen; bubble: in the bubble, inside the band. */
export interface PreviewFace {
  /** `face-0` .. `face-3` in an upload. */
  media: string;
  inMs: number;
  outMs: number;
  atMs: number;
  /** The creator's voice in this clip, 0 to 1. */
  volume: number;
  /** Shown mirrored, as the creator saw themself while recording (the server flips it). */
  mirror: boolean;
}

export interface PreviewVoiceOver {
  /** `voice` in an upload. */
  media: string;
  inMs: number;
  outMs: number;
  atMs: number;
  volume: number;
}

export interface PreviewMusic {
  /** A `PREVIEW_MUSIC` id. */
  id: string;
  /** 0 to 1, after the track's own loudness is evened out (`musicGain`). */
  volume: number;
  /** Where in the track the preview starts; the track never runs out before the preview ends. */
  offsetMs: number;
}

/** The edit list (JSON). Every time is a whole number of milliseconds. */
export interface PreviewEdit {
  version: 1;
  layout: PreviewLayout;
  canvas: PreviewCanvas;
  /** The whole preview: the end of the last piece (before and after) or the band's length (bubble). */
  durationMs: number;
  game: PreviewGame;
  /** The face lane, in time order. Always empty under 16. */
  face: PreviewFace[];
  /** Only with the bubble layout. */
  bubble: { corner: BubbleCorner } | null;
  /** Always null under 16. */
  voiceOver: PreviewVoiceOver | null;
  music: PreviewMusic | null;
}

// ---------- the music library ----------

export interface PreviewTrack {
  id: string;
  name: string;
  /** The file, served by the Studio at `/studio/preview-music/<file>` (apps/studio/public/preview-music/). */
  file: string;
  durationMs: number;
  bpm: number;
  /** Integrated loudness (EBU R128) of the file. */
  loudnessLufs: number;
  bytes: number;
  sha256: string;
}

/**
 * Six tracks made in code by apps/studio/scripts/make-preview-music.mjs (synthesised waves and seeded noise: no sample
 * from anywhere), ours and free to use; mono MP3, 64 kb/s. No uploaded songs, ever (the owner's rule).
 */
export const PREVIEW_MUSIC: readonly PreviewTrack[] = [
  { id: 'upbeat', name: tr('Upbeat'), file: 'upbeat.mp3', durationMs: 30968, bpm: 124, loudnessLufs: -17.9, bytes: 248266, sha256: '2be0961b0c6726f1e56b4460c824370d6339e60e23d9d3c8a8c36d4f80c155a4' },
  { id: 'chill', name: tr('Chill'), file: 'chill.mp3', durationMs: 22857, bpm: 84, loudnessLufs: -18.7, bytes: 183483, sha256: '894870c13153f83dd24a50adb7e4fcb00a15709215b621671ce7a0d55858a86f' },
  { id: 'epic', name: tr('Epic'), file: 'epic.mp3', durationMs: 28800, bpm: 100, loudnessLufs: -18.6, bytes: 230921, sha256: '79bb400dff65a396eee13cc37577e49a5d6eeec436d30e563a043202db2a0ef5' },
  { id: 'funky', name: tr('Funky'), file: 'funky.mp3', durationMs: 26667, bpm: 108, loudnessLufs: -16.5, bytes: 213994, sha256: '54dd0039f081b1d5646e7494c28dfb999a425ca14e0da7bb2af86f21c47a883c' },
  { id: 'retro', name: tr('Retro'), file: 'retro.mp3', durationMs: 27429, bpm: 140, loudnessLufs: -16.4, bytes: 220054, sha256: 'acc695b209e1a14eb01df672ce13621e1a33240d6d35bbb9c36f5c0b6e5c332b' },
  { id: 'calm', name: tr('Calm'), file: 'calm.mp3', durationMs: 26667, bpm: 72, loudnessLufs: -16.5, bytes: 213994, sha256: '9ab05b8c1a3ae123517ed1917a61eac6c0a0e98b88c87f08c1ba81b01dfb9151' },
];

export const previewTrack = (id: string | null | undefined): PreviewTrack | undefined => PREVIEW_MUSIC.find((t) => t.id === id);

/** Every track is evened out to this loudness before its volume applies. */
export const PREVIEW_MUSIC_REF_LUFS = -18;

/** The music's linear gain: its volume times the step that brings the track to `PREVIEW_MUSIC_REF_LUFS`. */
export function musicGain(track: Pick<PreviewTrack, 'loudnessLufs'>, volume: number): number {
  return Math.max(0, Math.min(1, volume)) * 10 ** ((PREVIEW_MUSIC_REF_LUFS - track.loudnessLufs) / 20);
}

/** The last this many milliseconds of the preview fade out (music, voice and game sound alike). */
export const PREVIEW_FADE_OUT_MS = 400;

// ---------- the media pieces ----------

export const PREVIEW_MEDIA_KINDS = ['game', 'face', 'voice'] as const;
export type PreviewMediaKind = (typeof PREVIEW_MEDIA_KINDS)[number];

/**
 * What each piece may be (the type's base, before any `;codecs=`) and its size cap. MediaRecorder gives WebM (VP8 or
 * VP9, Opus) in Chrome, Firefox and Android, MP4 (H.264, AAC) in Safari; audio alone is WebM Opus or MP4 AAC (Ogg Opus
 * from older Firefox).
 */
export const PREVIEW_MEDIA_RULES: Record<PreviewMediaKind, { types: readonly string[]; maxBytes: number; maxMs: number }> = {
  // Picture quality (2026-12-15): a take is up to 720 px wide at 3 Mb/s now (60 s: about 23 MB), so 24 MB (it was 12 MB).
  game: { types: ['video/webm', 'video/mp4'], maxBytes: 24 * 1024 * 1024, maxMs: PREVIEW_LIMITS.takeMaxMs },
  face: { types: ['video/webm', 'video/mp4'], maxBytes: 4 * 1024 * 1024, maxMs: PREVIEW_LIMITS.faceClipMaxMs },
  voice: { types: ['audio/webm', 'audio/mp4', 'audio/ogg'], maxBytes: 1024 * 1024, maxMs: PREVIEW_LIMITS.voiceMaxMs },
};
/** Everything one preview may send, the edit list included. */
export const PREVIEW_UPLOAD_MAX_BYTES = 24 * 1024 * 1024 + 4 * 4 * 1024 * 1024 + 1024 * 1024 + 64 * 1024;

/** A media name in an upload: `game`, `face-0` .. `face-3`, `voice`. */
export const PREVIEW_MEDIA_NAME = /^(game|face-[0-3]|voice)$/;
export const mediaKindOf = (name: string): PreviewMediaKind | null => (!PREVIEW_MEDIA_NAME.test(name) ? null : name === 'game' ? 'game' : name === 'voice' ? 'voice' : 'face');
/** A MIME type's base: `video/webm;codecs=vp9,opus` is `video/webm`. */
export const mimeBase = (type: string): string => type.split(';')[0]?.trim().toLowerCase() ?? '';

/** How a piece is described to the check: its type and bytes, and its length when known (a server probes it). */
export interface PreviewMediaInfo { type: string; bytes: number; ms?: number }

// ---------- the check ----------

/** The age band of the account that made the preview: only `adult` (16 and over) may have a face or a voice in it. */
export type PreviewBand = 'adult' | 'teen' | null;

export type PreviewProblemCode =
  | 'shape' | 'version' | 'layout' | 'canvas' | 'times'
  | 'total-long' | 'game-short' | 'game-half' | 'game-range'
  | 'face-age' | 'voice-age' | 'face-many' | 'face-short' | 'face-long' | 'face-range' | 'face-order' | 'face-outside'
  | 'bubble' | 'voice-range' | 'volume' | 'music-unknown' | 'music-offset'
  | 'media-missing' | 'media-kind' | 'media-type' | 'media-size' | 'media-long' | 'media-unused';

export interface PreviewProblem { code: PreviewProblemCode; field?: string }

export interface PreviewCheckOptions {
  band: PreviewBand;
  /** The pieces sent, by media name. Without it, only the edit list is checked (the Studio, as the creator edits). */
  media?: Record<string, PreviewMediaInfo>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isMs = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 3_600_000;
const isVolume = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const span = (p: { inMs: number; outMs: number }) => p.outMs - p.inMs;

/** The preview's length as its pieces say: the end of the last piece (before and after) or the band (bubble). */
export function derivedDuration(edit: Pick<PreviewEdit, 'layout' | 'game' | 'face'>): number {
  const band = span(edit.game);
  if (edit.layout === 'bubble') return band;
  return Math.max(edit.game.atMs + band, ...edit.face.map((f) => f.atMs + span(f)));
}

/**
 * Checks an edit list against every rule of the contract; `ok` only with no problem. The Studio runs it before it
 * keeps or sends an edit; the server runs it again on what arrives, with the account's band from the database (never
 * the client's word) and `media` from the files themselves.
 */
export function checkPreviewEdit(raw: unknown, opts: PreviewCheckOptions): { ok: true; edit: PreviewEdit } | { ok: false; problems: PreviewProblem[] } {
  const problems: PreviewProblem[] = [];
  const add = (code: PreviewProblemCode, field?: string) => { if (!problems.some((p) => p.code === code && p.field === field)) problems.push(field ? { code, field } : { code }); };
  if (!isObj(raw)) return { ok: false, problems: [{ code: 'shape' }] };
  const e = raw;
  if (e.version !== PREVIEW_EDIT_VERSION) add('version');
  if (!(PREVIEW_LAYOUTS as readonly unknown[]).includes(e.layout)) add('layout');
  const c = e.canvas;
  const isCanvas = (k: PreviewCanvas) => isObj(c) && c.width === k.width && c.height === k.height && c.fps === k.fps;
  if (!isCanvas(PREVIEW_CANVAS) && !isCanvas(PREVIEW_CANVAS_BEFORE)) add('canvas');
  const g = e.game;
  const pieceOk = (p: unknown): p is { media: string; inMs: number; outMs: number; atMs: number } =>
    isObj(p) && typeof p.media === 'string' && p.media.length > 0 && p.media.length <= 64 && isMs(p.inMs) && isMs(p.outMs) && isMs(p.atMs) && p.outMs > p.inMs;
  if (!pieceOk(g) || !(GAME_FITS as readonly unknown[]).includes((g as Record<string, unknown>).fit) || !isVolume((g as Record<string, unknown>).volume)) add('shape', 'game');
  if (!Array.isArray(e.face) || !e.face.every((f) => pieceOk(f) && isVolume((f as Record<string, unknown>).volume) && typeof (f as Record<string, unknown>).mirror === 'boolean')) add('shape', 'face');
  if (e.voiceOver !== null && !(pieceOk(e.voiceOver) && isVolume((e.voiceOver as Record<string, unknown>).volume))) add('shape', 'voiceOver');
  if (e.music !== null && !(isObj(e.music) && typeof e.music.id === 'string' && isVolume(e.music.volume) && isMs(e.music.offsetMs))) add('shape', 'music');
  if (e.bubble !== null && !(isObj(e.bubble) && (BUBBLE_CORNERS as readonly unknown[]).includes(e.bubble.corner))) add('bubble');
  if (!isMs(e.durationMs)) add('times', 'durationMs');
  if (problems.length) return { ok: false, problems };

  const edit = raw as unknown as PreviewEdit;
  const L = PREVIEW_LIMITS;
  const band = span(edit.game);
  const total = derivedDuration(edit);
  const adult = opts.band === 'adult';

  // The age rule first: under 16 (or a band not known) there is no face and no voice at all.
  if (!adult && edit.face.length) add('face-age');
  if (!adult && edit.voiceOver) add('voice-age');

  if (edit.durationMs !== total) add('times', 'durationMs');
  if (total > L.totalMaxMs) add('total-long');
  if (band < L.gameMinMs) add('game-short');
  if (band < total * L.gameMinShare) add('game-half');
  if (edit.face.length > L.facePiecesMax) add('face-many');
  for (const f of edit.face) {
    if (span(f) < L.facePieceMinMs) add('face-short');
    if (span(f) > L.faceClipMaxMs) add('face-long');
  }

  if (edit.layout === 'bubble') {
    if (!edit.bubble) add('bubble');
    if (edit.game.atMs !== 0) add('times', 'game');
    let end = 0;
    for (const f of edit.face) {
      if (f.atMs < end) add('face-order');
      if (f.atMs + span(f) > band) add('face-outside');
      end = f.atMs + span(f);
    }
  } else {
    if (edit.bubble) add('bubble');
    // Before and after: the pieces follow each other from 0, no gap, no overlap, the band among them.
    const pieces = [...edit.face.map((f) => ({ at: f.atMs, len: span(f) })), { at: edit.game.atMs, len: band }];
    const sorted = [...pieces].sort((a, b) => a.at - b.at);
    let at = 0;
    for (const p of sorted) { if (p.at !== at) add('face-order'); at = p.at + p.len; }
    for (let i = 1; i < edit.face.length; i++) if ((edit.face[i]?.atMs ?? 0) < (edit.face[i - 1]?.atMs ?? 0)) add('face-order');
  }

  const v = edit.voiceOver;
  if (v) {
    if (span(v) > L.voiceMaxMs || v.atMs + span(v) > total) add('voice-range');
  }
  if (edit.music) {
    const track = previewTrack(edit.music.id);
    if (!track) add('music-unknown');
    else if (edit.music.offsetMs + total > track.durationMs) add('music-offset');
  }

  // The pieces themselves, when they are known: each named one sent, of its kind, type, size and length; nothing else.
  if (opts.media) {
    const named = new Map<string, PreviewMediaKind>([[edit.game.media, 'game']]);
    edit.face.forEach((f) => named.set(f.media, 'face'));
    if (v) named.set(v.media, 'voice');
    for (const [name, kind] of named) {
      const info = opts.media[name];
      if (!info) { add('media-missing', name); continue; }
      if (mediaKindOf(name) !== kind) add('media-kind', name);
      const rule = PREVIEW_MEDIA_RULES[kind];
      if (!rule.types.includes(mimeBase(info.type))) add('media-type', name);
      if (!(info.bytes > 0) || info.bytes > rule.maxBytes) add('media-size', name);
      if (info.ms !== undefined && info.ms > rule.maxMs + 500) add('media-long', name);
    }
    for (const name of Object.keys(opts.media)) if (!named.has(name)) add('media-unused', name);
    const within = (p: { inMs: number; outMs: number; media: string }, code: PreviewProblemCode) => {
      const ms = opts.media?.[p.media]?.ms;
      if (ms !== undefined && p.outMs > ms + 100) add(code, p.media);
    };
    within(edit.game, 'game-range');
    edit.face.forEach((f) => within(f, 'face-range'));
    if (v) within(v, 'voice-range');
  }

  return problems.length ? { ok: false, problems } : { ok: true, edit };
}

/** What the creator reads for a problem (the Studio keeps edits inside the limits, so these are rare). */
export function previewProblemText(code: PreviewProblemCode): string {
  switch (code) {
    case 'total-long': return 'A preview is at most 20 seconds.';
    case 'game-short': return 'Show at least 5 seconds of your game.';
    case 'game-half': return 'Your game needs at least half of the preview.';
    case 'face-age': case 'voice-age': return 'Faces and voices are for creators 16 and over.';
    case 'face-many': return 'Use at most 4 face clips.';
    case 'face-short': return 'A face clip is at least half a second.';
    case 'face-long': return 'A face clip is at most 10 seconds.';
    case 'face-order': case 'face-outside': return 'Your face clips overlap. Move one.';
    case 'music-unknown': return 'Pick a song from the list.';
    case 'music-offset': return 'The song ends too soon. Start it earlier.';
    case 'voice-range': return 'The voice-over runs past the end. Record it again.';
    case 'media-missing': case 'media-unused': case 'media-kind': return 'A recording is missing. Record it again.';
    case 'media-type': return 'This browser recorded a kind of video we can\'t use. Try another browser.';
    case 'media-size': case 'media-long': return 'A recording is too big. Record a shorter one.';
    default: return 'Something in this preview is off. Make it again.';
  }
}

// ---------- the upload (proposed; part 5b builds the server side) ----------

/**
 * `POST /api/reviews/<review id>/preview` on the web origin, AFTER `POST /api/reviews` answered 202 with that review:
 * the caller's session as a bearer, multipart/form-data with `edit` (the edit list as JSON text, media named `game`,
 * `face-<n>`, `voice`), one file field per named piece, and `consent=yes` when there is a face or a voice. The same
 * review again replaces its preview. docs/preview-editor.md has the answers and what the server re-checks.
 */
export const previewUploadPath = (reviewId: string): string => `/api/reviews/${encodeURIComponent(reviewId)}/preview`;
/**
 * Where a sent preview stands: queued (its game's review not done yet), making, waiting (a check of the moment failed:
 * the network, Workers AI's daily allowance; tried again later, `PREVIEW_RETRY`), ready (on the card), refused (with a
 * reason), error (with a reason).
 */
export const PREVIEW_STATUSES = ['queued', 'making', 'waiting', 'ready', 'refused', 'error'] as const;
export type PreviewStatus = (typeof PREVIEW_STATUSES)[number];

// ---------- part 5b: the server side (apps/api previews.ts, tools/review preview*.ts, 20261210070000_previews.sql) ----------

/** Preview uploads one creator may send in 24 hours (the owner, 2026-12-09: "about 3"); `open_preview` enforces it. */
export const PREVIEW_UPLOADS_PER_DAY = 3;
/** The SQLSTATE 23514 constraint the daily limit raises with (the function answers 429 `limit`). */
export const PREVIEW_LIMIT_CONSTRAINT = 'previews_daily_limit';
/** A preview may still arrive this long after its game was published ("just finished"); later, 409 `decided`. */
export const PREVIEW_LATE_MINUTES = 60;
/**
 * A preview whose checks fail for a reason of the moment (no network, a timeout, 429, 5xx, Workers AI's daily free
 * allowance used up) waits and is tried again: 10 minutes after the 1st failure, 1 hour after the 2nd, then at 00:05 UTC
 * (the allowance starts again at 00:00 UTC), its sealed pieces and key kept. A try that would fall later than 48 hours
 * after the 1st failure is not made: the preview ends as error, reason `time` ("we couldn't check it in time").
 * `finish_preview` (verdict `retry`) applies it.
 */
export const PREVIEW_RETRY = { firstMinutes: 10, secondMinutes: 60, dailyAtUtc: '00:05', windowHours: 48 } as const;

/** A multipart body's own bytes beside its files (boundaries, part headers, the edit list's field). */
export const PREVIEW_FORM_OVERHEAD_BYTES = 64 * 1024;

/**
 * The video the worker makes (720x1280, 30 fps, H.264 main and AAC, faststart). Until 2026-12-15 players' data came
 * first (the owner then: about 1 MB for 20 s; 480x854 at 0.5 to 0.9 Mb/s); the owner's word since: "the best quality even
 * if that will impact storage", so it aims at up to 2.5 Mb/s (20 s: at most about 6.4 MB) and is never kept over
 * `maxBytes`. The poster is one WebP frame of the game band.
 */
export const PREVIEW_OUTPUT = { maxBytes: 7 * 1024 * 1024, posterMaxBytes: 300 * 1024, audioKbps: 64, videoMaxKbps: 2500 } as const;

/**
 * Where a raw piece waits for the worker: beside the review's zip under `reviews/<user>/` (the same path the zips take
 * from the upload function to the worker, which Delete my data empties through DELETE /api/reviews), SEALED. The media
 * bucket's public address serves any key it holds, so a raw piece is never stored as it came: it is AES-256-GCM
 * ciphertext under a key made for that one upload and kept only in the database (`private.preview_jobs.seal`), which
 * the worker reads through its secret and the database forgets once the job ends.
 */
export const previewPieceKey = (user: string, job: string, name: string): string => `reviews/${user}/previews/${job}/${name}.sealed`;

/** What the worker records when a preview is not used (the Studio words each one with `previewRefusalText`). */
export const PREVIEW_REFUSALS = ['edit', 'media', 'picture', 'words', 'age', 'game', 'check', 'time'] as const;
export type PreviewRefusal = (typeof PREVIEW_REFUSALS)[number];

/** The calm line the creator reads for a preview that was not used; the game is live without it. */
export function previewRefusalText(reason: string | null | undefined): string {
  const why = (() => {
    switch (reason) {
      case 'edit': return tr('something in it was outside the limits.');
      case 'media': return tr('a recording could not be read, or the video came out too big.');
      case 'picture': return tr('something in it did not pass the picture check.');
      case 'words': return tr('something said in it did not pass the word check.');
      case 'age': return tr('faces and voices are for creators 16 and over.');
      case 'game': return tr('the game itself was not published.');
      case 'time': return tr('we couldn\'t check it in time.');
      default: return tr('it could not be checked right now.');
    }
  })();
  return reason === 'game' ? tr`Your preview couldn't be used: ${why}` : tr`Your preview couldn't be used: ${why} Your game is live without it.`;
}

/** A piece's container, read from its first bytes: WebM (EBML with the `webm` doc type), MP4 (`ftyp`), Ogg; else null. */
export type PreviewContainer = 'webm' | 'mp4' | 'ogg';
export function sniffContainer(bytes: Uint8Array): PreviewContainer | null {
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'mp4';
  if (bytes.length >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'ogg';
  if (bytes.length >= 8 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    // The EBML header's DocType (0x4282) says webm; a Matroska file (`matroska`) is not what a recorder makes.
    const head = bytes.subarray(0, Math.min(bytes.length, 64));
    for (let i = 4; i + 6 < head.length; i += 1) {
      if (head[i] === 0x42 && head[i + 1] === 0x82) {
        const size = (head[i + 2] ?? 0) & 0x7f;
        const text = String.fromCharCode(...head.subarray(i + 3, i + 3 + Math.min(size, 8)));
        return text === 'webm' ? 'webm' : null;
      }
    }
  }
  return null;
}

/** The container a type's base must have: `video/webm` and `audio/webm` WebM, `*\/mp4` MP4, `audio/ogg` Ogg. */
export function containerOfType(type: string): PreviewContainer | null {
  const base = mimeBase(type);
  if (base === 'video/webm' || base === 'audio/webm') return 'webm';
  if (base === 'video/mp4' || base === 'audio/mp4') return 'mp4';
  if (base === 'audio/ogg') return 'ogg';
  return null;
}

/** A piece's type as its bytes say it, in the family of the declared one (`audio/webm` stays audio), or null when they disagree. */
export function sniffedType(declared: string, bytes: Uint8Array): string | null {
  const want = containerOfType(declared);
  const got = sniffContainer(bytes);
  return want && got === want ? mimeBase(declared) : null;
}

// ---------- sealing a raw piece (Web Crypto: the Workers runtime, Node 20+ and browsers alike) ----------

/** The sealed form's first byte. */
const SEAL_VERSION = 1;
const SEAL_IV_BYTES = 12;
const hexBytes = (hex: string): Uint8Array<ArrayBuffer> => {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('a seal key is 64 lower-case hex digits');
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};
const aesKey = (hex: string, use: 'encrypt' | 'decrypt'): Promise<CryptoKey> => crypto.subtle.importKey('raw', hexBytes(hex), { name: 'AES-GCM' }, false, [use]);

/** A new seal key: 32 random bytes as hex (one per upload). */
export function newSealKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** `bytes` sealed for `where` (its bucket key, bound in as additional data): version, IV, AES-256-GCM ciphertext and tag. */
export async function sealPiece(keyHex: string, where: string, bytes: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(SEAL_IV_BYTES));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(where) }, await aesKey(keyHex, 'encrypt'), bytes as Uint8Array<ArrayBuffer>));
  const out = new Uint8Array(1 + SEAL_IV_BYTES + sealed.length);
  out[0] = SEAL_VERSION;
  out.set(iv, 1);
  out.set(sealed, 1 + SEAL_IV_BYTES);
  return out;
}

/** The bytes `sealPiece` sealed for `where`; throws when the key, the place or a byte is not the one sealed. */
export async function unsealPiece(keyHex: string, where: string, sealed: Uint8Array): Promise<Uint8Array> {
  if (sealed.length < 1 + SEAL_IV_BYTES + 16 || sealed[0] !== SEAL_VERSION) throw new Error('not a sealed preview piece');
  const iv = sealed.subarray(1, 1 + SEAL_IV_BYTES);
  const body = sealed.subarray(1 + SEAL_IV_BYTES);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer>, additionalData: new TextEncoder().encode(where) }, await aesKey(keyHex, 'decrypt'), body as Uint8Array<ArrayBuffer>));
}
