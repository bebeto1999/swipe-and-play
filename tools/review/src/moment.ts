/**
 * Part 6, "Share my run": the review job makes and screens a player's MOMENT (the owner's design of 2026-12-09; the
 * contract: `@sap/shared/moments`). One moment at a time, only once the review queue AND the previews' queue are empty
 * (worker.ts `run`: game reviews first, then previews, then moments).
 *
 * It is part 5b's preview made again, with a fixed edit list (`momentEdit`):
 * 1. `claim_moment` (the job's secret) hands over a queued moment, or a waiting one whose next try is due.
 * 2. Checked again, never trusting the upload: the pieces at the places the upload function made; the age rule from the
 *    player's band NOW (a face, with its voice, only 16 and over, with consent); each piece unsealed with the upload's
 *    key, its real container sniffed, decoded to its end (its real length, within `MOMENT_MEDIA_RULES`). The clip came
 *    from a game's frame, which may be a creator's code: nothing in it is believed until it decodes and is screened.
 * 3. Made with ffmpeg (previewMedia.ts `renderArgs`): 720x1280 (480x854 until 2026-12-15), 30 fps, H.264 main and AAC, faststart; the LAST 10 s of the
 *    clip (all of it when shorter), full frame (cover); the face in the bubble in the chosen corner from its start,
 *    mirrored when the player saw themself so; the game's sound mixed with the voice; the last 400 ms faded; at most
 *    `MOMENT_OUTPUT.maxBytes` (a second pass at a lower rate). A WebP poster from the gameplay alone (never the face).
 * 4. Screened, as previews are: the poster and the frames of the FINAL video (`frameTimes`: one a second, every 2 s over 20 s; two more inside the face
 *    part) through the picture check; the voice through Workers AI Whisper and the word filter. Since 2026-12-11
 *    (storyScreen.ts, docs/stories.md) by the STORY rules: a frame's own context (cartoon game action is not violence),
 *    refused at 0.5 on one frame or at 0.25 in the same category on two; under 16 any real person still refuses; an
 *    answer of the model that cannot be read waits and is tried again instead of refusing; an "@name" or a link heard
 *    by Whisper no longer refuses; a refusal names its rule, its frame and the number, in the log and on the row.
 * 5. Passed: the video and the poster go up at `moments/<user>/<id>.<hash8>.mp4` and `.webp` (what DELETE /api/photos
 *    clears), then `finish_moment` makes it live; the database reads the player and the game again (a face whose player is
 *    no longer 16 and over, a held account, a game no longer published: refused, and the files are taken back).
 *    Not passed: `finish_moment` records the calm reason (`momentRefusalText`).
 * The sealed pieces are deleted in every end. A check that fails for a reason of the moment (a `TemporaryError`: no
 * answer, a timeout, 429, 5xx, the daily allowance used up) is not an end: `finish_moment` 'retry', the pieces and key
 * kept (MOMENT_RETRY: 10 minutes, 1 hour, then 00:05 UTC, for up to 48 hours). A moment its player deleted while it was
 * made (`finish_moment` P0002, `MomentGone`) leaves nothing behind.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  MOMENT_CORNERS, MOMENT_MEDIA_RULES, MOMENT_OUTPUT, momentPieceKey, momentPosterKey, momentVideoKey, type MomentCorner, type MomentRefusal,
} from '@sap/shared/moments';
import { PREVIEW_CANVAS, sniffedType, unsealPiece, type PreviewEdit } from '@sap/shared/preview';
import { POSTER_QUALITY, QUALITY, frameMoments, frameTimes, framesArgs, probe, renderArgs, speechArgs, type Ffmpeg, type Probe, type RenderFiles, type RenderPiece } from './previewMedia';
import { MomentGone, type Bucket, type MadeMoment, type MomentJobs, type Transcribe } from './services';
import { screenStoryPictures, transcriptRefusal, type RefusalDetail, type ScreenStory, type StoryPicture } from './storyScreen';
import { isTemporary } from './temporary';

export interface MomentDeps {
  jobs: MomentJobs;
  bucket: Bucket;
  /** The frames' check by the story rules (2026-12-11; services.ts `workersAiStoryScreen`). */
  screen: ScreenStory;
  transcribe: Transcribe;
  ffmpeg: Ffmpeg;
  /** Where a moment is worked on (a fresh folder each time, removed after); the system's temp folder by default. */
  workDir?: string;
  log: (line: string) => void;
}

/** A made moment's files never change: a new moment is new keys. */
export const MOMENT_FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** The game's own sound under the voice when there is a face; all of it without one. */
export const MOMENT_GAME_VOLUME = { withFace: 0.6, alone: 1 } as const;
const EXT: Record<string, string> = { 'video/webm': 'webm', 'video/mp4': 'mp4' };

class Refused extends Error {
  /** `detail`: which rule fired, where in the video and the number (a picture or a word refusal), kept on the row. */
  constructor(readonly reason: MomentRefusal, note: string, readonly detail: RefusalDetail | null = null) {
    super(note);
  }
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const sec = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(3);

/**
 * A moment as part 5b's edit list: the last `MOMENT_OUTPUT.playMs` of the clip (all of it when shorter) full frame, and
 * with a face, the bubble from 0 for as long as the face lasts (it was recorded while that stretch played once).
 */
export function momentEdit(clipMs: number, face: { ms: number; mirror: boolean; corner: MomentCorner } | null): PreviewEdit {
  const durationMs = Math.min(Math.round(clipMs), MOMENT_OUTPUT.playMs);
  const inMs = Math.max(0, Math.round(clipMs) - durationMs);
  return {
    version: 1,
    layout: face ? 'bubble' : 'before-after',
    canvas: { ...PREVIEW_CANVAS },
    durationMs,
    game: { media: 'clip', inMs, outMs: inMs + durationMs, atMs: 0, fit: 'cover', volume: face ? MOMENT_GAME_VOLUME.withFace : MOMENT_GAME_VOLUME.alone },
    face: face ? [{ media: 'face', inMs: 0, outMs: Math.min(Math.round(face.ms), durationMs), atMs: 0, volume: 1, mirror: face.mirror }] : [],
    bubble: face ? { corner: face.corner } : null,
    voiceOver: null,
    music: null,
  };
}

/** The poster: a WebP frame of the gameplay alone (the clip itself, never the face), cover 720x1280, at `atMs` of the clip. */
export function momentPosterArgs(clip: string, atMs: number, out: string, quality = 70): string[] {
  const { width: w, height: h } = MOMENT_OUTPUT;
  return [
    '-hide_banner', '-nostdin', '-y', '-i', clip, '-ss', sec(atMs), '-frames:v', '1', '-an',
    '-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1`,
    '-c:v', 'libwebp', '-quality', String(quality), '-f', 'image2', out,
  ];
}

/** waiting: not an end; gone: deleted by its player while it was made. */
export type MomentResult = { idle: true } | { idle: false; id: string; verdict: 'live' | 'refused' | 'error' | 'waiting' | 'gone'; reason: string | null };

/** Claims and finishes one moment; `{idle: true}` when none is waiting. */
export async function momentOne(deps: MomentDeps): Promise<MomentResult> {
  const job = await deps.jobs.claim();
  if (!job) return { idle: true };
  const work = mkdtempSync(path.join(deps.workDir ?? tmpdir(), 'moment-'));
  const at = (name: string) => path.join(work, name);
  const made: string[] = [];
  const takeBack = async () => {
    if (!made.length) return;
    await deps.bucket.delete(made).catch((error: unknown) => deps.log(`moment ${job.id}: files left under moments/: ${error instanceof Error ? error.message : String(error)}`));
    made.length = 0;
  };
  /** The sealed pieces go once the moment is finished, whatever became of it. */
  const clearPieces = async () => {
    const keys = job.pieces.map((p) => p.key).filter((key) => key.startsWith(`reviews/${job.user}/moments/${job.id}/`));
    if (keys.length) await deps.bucket.delete(keys).catch((error: unknown) => deps.log(`moment ${job.id}: pieces left: ${error instanceof Error ? error.message : String(error)}`));
  };
  const gone = async (): Promise<MomentResult> => {
    await takeBack();
    await clearPieces();
    deps.log(`moment ${job.id}: gone (deleted while it was made)`);
    return { idle: false, id: job.id, verdict: 'gone', reason: null };
  };
  const close = async (verdict: 'refused' | 'error', reason: MomentRefusal, note: string, detail: RefusalDetail | null = null): Promise<MomentResult> => {
    await takeBack();
    try {
      await deps.jobs.finish(job.id, verdict, reason, null, detail);
    } catch (error) {
      if (error instanceof MomentGone) return await gone();
      throw error;
    }
    await clearPieces();
    deps.log(`moment ${job.id}: ${verdict} (${reason}${note ? `: ${note}` : ''})`);
    return { idle: false, id: job.id, verdict, reason };
  };
  const later = async (note: string): Promise<MomentResult> => {
    let finished;
    try {
      finished = await deps.jobs.finish(job.id, 'retry', null, null);
    } catch (error) {
      if (error instanceof MomentGone) return await gone();
      throw error;
    }
    // Only now (the last catch below says why): a wait the database did not take leaves the files where they are.
    await takeBack();
    if (finished.status === 'waiting') {
      deps.log(`moment ${job.id}: waiting (${note}; next try ${finished.next ?? 'later'})`);
      return { idle: false, id: job.id, verdict: 'waiting', reason: null };
    }
    await clearPieces();
    const reason = finished.reason ?? 'time';
    deps.log(`moment ${job.id}: ${finished.status} (${reason}: ${note})`);
    return { idle: false, id: job.id, verdict: 'error', reason };
  };

  try {
    // 0. Claimed 3 times and lost each time, or left uploading: it only ends, its pieces cleared.
    if (job.ending) return await close('error', 'check', 'lost 3 times or never closed');
    // 1. An account that may still post (the database ends the same way at finish).
    if (!job.accountOk) return await close('refused', 'age', 'the account may no longer post');
    if (!job.seal) return await close('error', 'check', 'the seal key is gone');
    const band = job.band === 'adult' || job.band === 'teen' ? job.band : null;

    // 2. The pieces: where the upload put them, the age rule now, unsealed, sniffed, decoded to their end.
    const names = job.pieces.map((p) => p.name);
    if (!names.includes('clip') || names.some((n) => n !== 'clip' && n !== 'face') || new Set(names).size !== names.length) throw new Refused('media', `pieces ${names.join(', ')}`);
    for (const piece of job.pieces) {
      if (piece.key !== momentPieceKey(job.user, job.id, piece.name)) throw new Refused('media', `a piece ${piece.name} at ${piece.key}`);
    }
    const withFace = names.includes('face');
    if (withFace !== job.hasFace) throw new Refused('media', 'the face is not as opened');
    if (withFace && (band !== 'adult' || !job.consentAt)) throw new Refused('age', `a face from ${band ?? 'no band'}`);
    const corner = (MOMENT_CORNERS as readonly string[]).includes(job.corner ?? '') ? (job.corner as MomentCorner) : null;
    if (withFace && !corner) throw new Refused('media', 'a face without a corner');

    const pieces: Partial<Record<'clip' | 'face', RenderPiece>> = {};
    for (const piece of job.pieces) {
      const name = piece.name as 'clip' | 'face';
      const sealed = await deps.bucket.get(piece.key); // no answer: a TemporaryError, tried again later
      if (!sealed) throw new Refused('media', `${name} is not in the bucket`);
      let bytes: Uint8Array;
      try {
        bytes = await unsealPiece(job.seal, piece.key, sealed);
      } catch {
        throw new Refused('media', `${name} does not unseal`);
      }
      const type = sniffedType(piece.type, bytes);
      if (!type || !MOMENT_MEDIA_RULES[name].types.includes(type)) throw new Refused('media', `${name} is not ${piece.type}`);
      if (bytes.length > MOMENT_MEDIA_RULES[name].maxBytes) throw new Refused('media', `${name} is over its cap`);
      const file = at(`${name}.${EXT[type] ?? 'bin'}`);
      writeFileSync(file, bytes);
      let read: Probe;
      try {
        read = await probe(deps.ffmpeg, file);
      } catch (error) {
        if (isTemporary(error)) throw error;
        throw new Refused('media', `${name} does not decode`);
      }
      if (!read.video) throw new Refused('media', `${name} has no picture`);
      const rule = MOMENT_MEDIA_RULES[name];
      if (read.ms < rule.minMs || read.ms > rule.maxMs) throw new Refused('media', `${name} is ${read.ms} ms long`);
      pieces[name] = { file, probe: read };
    }
    const clip = pieces.clip;
    if (!clip) throw new Refused('media', 'no clip');
    const face = withFace ? pieces.face ?? null : null;
    const edit = momentEdit(clip.probe.ms, face && corner ? { ms: face.probe.ms, mirror: job.mirror, corner } : null);
    const files: RenderFiles = { game: clip, faces: face ? { face } : {}, voice: null, music: null };

    // 3. Made: the video (a second pass at a lower rate when too big) and the gameplay poster.
    const out = at('moment.mp4');
    let video: Uint8Array | null = null;
    for (const quality of QUALITY) {
      await deps.ffmpeg(renderArgs(edit, files, out, { crf: quality.crf, maxKbps: Math.min(quality.maxKbps, MOMENT_OUTPUT.videoMaxKbps) }));
      const bytes = readFileSync(out);
      if (bytes.length <= MOMENT_OUTPUT.maxBytes) {
        video = bytes;
        break;
      }
      deps.log(`moment ${job.id}: ${bytes.length} bytes at crf ${quality.crf}: over the cap`);
    }
    if (!video) throw new Refused('media', 'the video comes out too big');
    let poster: Uint8Array | null = null;
    for (const quality of POSTER_QUALITY) {
      await deps.ffmpeg(momentPosterArgs(clip.file, edit.game.inMs + Math.round(edit.durationMs / 2), at('poster.webp'), quality));
      const bytes = readFileSync(at('poster.webp'));
      if (bytes.length <= MOMENT_OUTPUT.posterMaxBytes) {
        poster = bytes;
        break;
      }
    }
    if (!poster) throw new Refused('media', 'the poster comes out too big');

    // 4. Screened: the poster and the frames of the final video; then the voice.
    await deps.ffmpeg(framesArgs(out, frameTimes(edit), at('frame-%03d.webp'), edit.durationMs));
    const frames = readdirSync(work).filter((name) => /^frame-\d{3}\.webp$/.test(name)).sort();
    if (frames.length === 0) return await close('error', 'check', 'no frame to screen');
    // The story rules (storyScreen.ts): the poster shows a moment the frames cover, so it is never "a second frame".
    const moments = frameMoments(frameTimes(edit), edit.durationMs);
    const pictures: StoryPicture[] = [
      { file: 'poster.webp', bytes: poster, atMs: Math.round(edit.durationMs / 2), repeats: false },
      ...frames.map((name, i) => ({ file: name, bytes: new Uint8Array(readFileSync(at(name))), atMs: moments[i] ?? null })),
    ];
    const flagged = await screenStoryPictures(deps.screen, pictures, band === 'adult');
    if (flagged) throw new Refused('picture', flagged.note, flagged.detail);
    const speech = speechArgs(edit, files, at('speech.wav'));
    if (speech) {
      await deps.ffmpeg(speech);
      const said = await deps.transcribe(new Uint8Array(readFileSync(at('speech.wav'))));
      const words = transcriptRefusal(said);
      if (words) throw new Refused('words', words.note, words.detail);
    }

    // 5. Up, then live (finish_moment reads the player and the game again).
    const keys = { video: momentVideoKey(job.user, job.id, sha256(video).slice(0, 8)), poster: momentPosterKey(job.user, job.id, sha256(poster).slice(0, 8)) };
    made.push(keys.poster);
    await deps.bucket.put(keys.poster, poster, 'image/webp', MOMENT_FILE_CACHE_CONTROL);
    made.push(keys.video);
    await deps.bucket.put(keys.video, video, 'video/mp4', MOMENT_FILE_CACHE_CONTROL);
    const result: MadeMoment = { video: keys.video, poster: keys.poster, videoBytes: video.length, posterBytes: poster.length, durationMs: edit.durationMs };
    let finished;
    try {
      finished = await deps.jobs.finish(job.id, 'live', null, result);
    } catch (error) {
      if (error instanceof MomentGone) return await gone();
      throw error;
    }
    if (finished.status !== 'live') {
      await takeBack();
      await clearPieces();
      deps.log(`moment ${job.id}: ${finished.status} (${finished.reason ?? ''}: read again at the end)`);
      return { idle: false, id: job.id, verdict: finished.status === 'refused' ? 'refused' : 'error', reason: finished.reason ?? null };
    }
    made.length = 0;
    await clearPieces();
    deps.log(`moment ${job.id}: live (${job.game}, ${video.length} bytes${face ? ', with a face' : ''})`);
    return { idle: false, id: job.id, verdict: 'live', reason: null };
  } catch (error) {
    if (error instanceof Refused) return await close('refused', error.reason, error.message, error.detail).catch(() => ({ idle: false as const, id: job.id, verdict: 'error' as const, reason: 'check' }));
    const message = error instanceof Error ? error.message : String(error);
    if (isTemporary(error)) {
      return await later(message).catch((failed: unknown) => {
        deps.log(`moment ${job.id}: waiting (${message}); the queue was not told: ${failed instanceof Error ? failed.message : String(failed)}`);
        return { idle: false as const, id: job.id, verdict: 'waiting' as const, reason: null };
      });
    }
    deps.log(`moment ${job.id}: failed: ${message}`);
    // Fail closed: no moment (Activity says "it could not be checked right now"). 2026-12-28: the files are taken back only
    // once the database took that end (or the moment is gone). When all that was lost is the ANSWER of the last finish, the
    // moment is live already: the database refuses this second end, and its files must stay.
    try {
      await deps.jobs.finish(job.id, 'error', 'check', null);
      await takeBack();
      await clearPieces();
    } catch (failed) {
      if (failed instanceof MomentGone) {
        await takeBack();
        await clearPieces();
      } else if (made.length) deps.log(`moment ${job.id}: its files stay under moments/ (the end was not taken: ${failed instanceof Error ? failed.message : String(failed)})`);
      /* otherwise tried again after the claim goes stale */
    }
    return { idle: false, id: job.id, verdict: 'error', reason: 'check' };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
