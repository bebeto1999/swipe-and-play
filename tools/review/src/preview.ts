/**
 * Part 5b: the review job makes and screens a creator's preview once its game is published (the owner's decisions of
 * 2026-12-09; the contract: docs/preview-editor.md and `@sap/shared/preview`). One preview at a time, after the review
 * queue is empty (worker.ts `run`).
 *
 * 1. `claim_preview` (the job's secret) hands over a preview whose review is decided: published (made), refused (its
 *    pieces cleared, nothing made).
 * 2. Checked again, never trusting the upload: the pieces at the places the upload function made; the age rule from
 *    the creator's band NOW (a face or a voice only 16 and over, with consent); each piece unsealed with the upload's
 *    key, its real container sniffed, decoded to its end (its real length); `checkPreviewEdit` with those; our own copy
 *    of the music, checked by its sha256.
 * 3. Made with ffmpeg (previewMedia.ts): 720x1280 (480x854 until 2026-12-15), 30 fps, H.264 main and AAC, faststart, at most
 *    `PREVIEW_OUTPUT.maxBytes`; a WebP poster from the game band.
 * 4. Screened: the poster and the frames of the FINAL video (one a second, two more in each face piece) through the
 *    picture check; the speech (the face clips' sound and the voice-over, never the music) through Workers AI Whisper and
 *    then the word filter. Since 2026-12-11 (storyScreen.ts, docs/stories.md) by the STORY rules, as teasers and moments:
 *    a frame's own context (cartoon game action is not violence), refused at 0.5 on one frame or at 0.25 in the same
 *    category on two; under 16 a real person shown still refuses, as in the review; an answer of the model that cannot
 *    be read waits and is tried again instead of refusing; an "@name" or a link heard by Whisper no longer refuses; the
 *    log names the rule, the frame and the number. Anything that cannot be checked in the end means no preview.
 * 5. Passed: the video and the poster go up at `creator/<game>/preview.<hash8>.mp4` and `poster.<hash8>.webp` (what
 *    DELETE /api/photos clears with the game's other creator files), then `finish_preview` puts the keys on the game.
 *    Not passed: `finish_preview` records the calm reason (`previewRefusalText`); the game stays live without it.
 * The raw pieces are deleted from the bucket in every case once the preview is finished.
 *
 * Part 5b follow-up (the owner is on free plans): a check that fails for a reason of the moment (no answer, a timeout,
 * 429, 5xx, Workers AI's daily allowance used up: a `TemporaryError`, temporary.ts) is not an end. The job tells
 * `finish_preview` 'retry': the preview waits, its sealed pieces and key kept, and is tried again later (@sap/shared
 * PREVIEW_RETRY: 10 minutes, 1 hour, then 00:05 UTC, for up to 48 hours; then it ends as error, reason time, and its
 * pieces are deleted here). A real answer (a flagged frame or transcript, a bad file) stays final. A job claimed with
 * `ending` (3 lost claims) is only cleared.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  PREVIEW_OUTPUT, checkPreviewEdit, mediaKindOf, musicGain, previewPieceKey, previewTrack, sniffedType, unsealPiece,
  type PreviewMediaInfo, type PreviewRefusal,
} from '@sap/shared/preview';
import { POSTER_QUALITY, QUALITY, frameMoments, frameTimes, framesArgs, posterArgs, posterTime, probe, renderArgs, speechArgs, type Ffmpeg, type Probe, type RenderFiles, type RenderPiece } from './previewMedia';
import { rowGone, type Bucket, type MadePreview, type PreviewJobs, type Transcribe } from './services';
import { screenStoryPictures, transcriptRefusal, type ScreenStory, type StoryPicture } from './storyScreen';
import { TemporaryError, isTemporary } from './temporary';

export interface PreviewDeps {
  jobs: PreviewJobs;
  bucket: Bucket;
  /** The frames' check by the story rules (2026-12-11; services.ts `workersAiStoryScreen`). */
  screen: ScreenStory;
  transcribe: Transcribe;
  ffmpeg: Ffmpeg;
  /** Our own six tracks (the image's copy of apps/studio/public/preview-music). */
  musicDir: string;
  /** Where a preview is worked on (a fresh folder each time, removed after); the system's temp folder by default. */
  workDir?: string;
  log: (line: string) => void;
}

/** A made preview's files never change: a new preview is new keys. */
export const PREVIEW_FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const EXT: Record<string, string> = { 'video/webm': 'webm', 'video/mp4': 'mp4', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };

class Refused extends Error {
  constructor(readonly reason: PreviewRefusal, note: string) {
    super(note);
  }
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** waiting: not an end (a check of the moment failed; tried again later). */
export type PreviewResult = { idle: true } | { idle: false; id: string; verdict: 'ready' | 'refused' | 'error' | 'waiting'; reason: string | null };

/** Claims and finishes one preview; `{idle: true}` when none is waiting. */
export async function previewOne(deps: PreviewDeps): Promise<PreviewResult> {
  const job = await deps.jobs.claim();
  if (!job) return { idle: true };
  const work = mkdtempSync(path.join(deps.workDir ?? tmpdir(), 'preview-'));
  const at = (name: string) => path.join(work, name);
  const made: string[] = [];
  const takeBack = async () => {
    if (!made.length) return;
    await deps.bucket.delete(made).catch((error: unknown) => deps.log(`preview ${job.id}: files left under creator/: ${error instanceof Error ? error.message : String(error)}`));
    made.length = 0;
  };
  /** The raw pieces go once the preview is finished, whatever became of it. */
  const clearPieces = async () => {
    const keys = job.pieces.map((p) => p.key).filter((key) => key.startsWith(`reviews/${job.user}/previews/${job.id}/`));
    if (keys.length) await deps.bucket.delete(keys).catch((error: unknown) => deps.log(`preview ${job.id}: pieces left: ${error instanceof Error ? error.message : String(error)}`));
  };
  const close = async (verdict: 'refused' | 'error', reason: PreviewRefusal, note: string): Promise<PreviewResult> => {
    await takeBack();
    await deps.jobs.finish(job.id, verdict, reason, null);
    await clearPieces();
    deps.log(`preview ${job.id}: ${verdict} (${reason}${note ? `: ${note}` : ''})`);
    return { idle: false, id: job.id, verdict, reason };
  };
  /** Not an end: the preview waits with its pieces and key; unless its next try would be too late (then an end). */
  const later = async (note: string): Promise<PreviewResult> => {
    const finished = await deps.jobs.finish(job.id, 'retry', null, null);
    // Only now (the last catch below says why): a wait the database did not take leaves the files where they are.
    await takeBack();
    if (finished.status === 'waiting') {
      deps.log(`preview ${job.id}: waiting (${note}; next try ${finished.next ?? 'later'})`);
      return { idle: false, id: job.id, verdict: 'waiting', reason: null };
    }
    await clearPieces();
    const reason = finished.reason ?? (finished.status === 'replaced' ? null : 'time');
    deps.log(`preview ${job.id}: ${finished.status}${reason ? ` (${reason}: ${note})` : ''}`);
    return { idle: false, id: job.id, verdict: 'error', reason };
  };

  try {
    // 0. Claimed 3 times and lost each time (the job stopped mid-way): it only ends, its pieces cleared.
    if (job.ending) return await close('error', 'check', 'lost 3 times');
    // 1. Only for a published game, of an account that may still publish.
    if (job.reviewStatus !== 'published' || !job.game) return await close('refused', 'game', `the review is ${job.reviewStatus}`);
    if (!job.accountOk) return await close('refused', 'game', 'the account may no longer publish');
    if (!job.seal) return await close('error', 'check', 'the seal key is gone');
    const band = job.band === 'adult' || job.band === 'teen' ? job.band : null;

    // 2. The pieces: where the upload put them, the age rule now, unsealed, sniffed, decoded to their end.
    const pieces: Record<string, RenderPiece> = {};
    const media: Record<string, PreviewMediaInfo> = {};
    for (const piece of job.pieces) {
      const kind = mediaKindOf(piece.name);
      if (!kind || piece.key !== previewPieceKey(job.user, job.id, piece.name)) throw new Refused('edit', `a piece ${piece.name} at ${piece.key}`);
      if (kind !== 'game' && (band !== 'adult' || !job.consentAt)) throw new Refused('age', `${piece.name} from ${band ?? 'no band'}`);
    }
    for (const piece of job.pieces) {
      const sealed = await deps.bucket.get(piece.key); // no answer: a TemporaryError, tried again later
      if (!sealed) throw new Refused('media', `${piece.name} is not in the bucket`);
      let bytes: Uint8Array;
      try {
        bytes = await unsealPiece(job.seal, piece.key, sealed);
      } catch {
        throw new Refused('media', `${piece.name} does not unseal`);
      }
      const type = sniffedType(piece.type, bytes);
      if (!type) throw new Refused('media', `${piece.name} is not ${piece.type}`);
      const file = at(`${piece.name}.${EXT[type] ?? 'bin'}`);
      writeFileSync(file, bytes);
      let read: Probe;
      try {
        read = await probe(deps.ffmpeg, file);
      } catch (error) {
        if (isTemporary(error)) throw error;
        throw new Refused('media', `${piece.name} does not decode`);
      }
      if (mediaKindOf(piece.name) === 'voice' ? !read.audio : !read.video) throw new Refused('media', `${piece.name} has no ${mediaKindOf(piece.name) === 'voice' ? 'sound' : 'picture'}`);
      pieces[piece.name] = { file, probe: read };
      media[piece.name] = { type, bytes: bytes.length, ms: read.ms };
    }
    const checked = checkPreviewEdit(job.edit, { band, media });
    if (!checked.ok) throw new Refused('edit', checked.problems.map((p) => `${p.code}${p.field ? ` ${p.field}` : ''}`).join(', '));
    const edit = checked.edit;
    const game = pieces[edit.game.media];
    if (!game) throw new Refused('edit', 'no game band');

    // Our own copy of the track, the one the contract lists (a missing or wrong copy is this server's fault, fixed by the
    // next deploy: the preview waits for it).
    let music: RenderFiles['music'] = null;
    if (edit.music) {
      const track = previewTrack(edit.music.id);
      if (!track) throw new Refused('edit', `music ${edit.music.id}`);
      const file = path.join(deps.musicDir, track.file);
      let bytes: Uint8Array;
      try {
        bytes = readFileSync(file);
      } catch {
        throw new TemporaryError(`the music ${track.file} is missing`);
      }
      if (sha256(bytes) !== track.sha256) throw new TemporaryError(`the music ${track.file} is not the listed one`);
      music = { file, gain: musicGain(track, edit.music.volume) };
    }
    const faces = Object.fromEntries(Object.entries(pieces).filter(([name]) => mediaKindOf(name) === 'face'));
    const files: RenderFiles = { game, faces, voice: edit.voiceOver ? (pieces[edit.voiceOver.media] ?? null) : null, music };

    // 3. Made: the video (a second pass at a lower rate when too big) and the poster.
    const out = at('preview.mp4');
    let video: Uint8Array | null = null;
    for (const quality of QUALITY) {
      await deps.ffmpeg(renderArgs(edit, files, out, quality));
      const bytes = readFileSync(out);
      if (bytes.length <= PREVIEW_OUTPUT.maxBytes) {
        video = bytes;
        break;
      }
      deps.log(`preview ${job.id}: ${bytes.length} bytes at crf ${quality.crf}: over the cap`);
    }
    if (!video) throw new Refused('media', 'the video comes out too big');
    let poster: Uint8Array | null = null;
    for (const quality of POSTER_QUALITY) {
      await deps.ffmpeg(posterArgs(out, posterTime(edit), at('poster.webp'), quality));
      const bytes = readFileSync(at('poster.webp'));
      if (bytes.length <= PREVIEW_OUTPUT.posterMaxBytes) {
        poster = bytes;
        break;
      }
    }
    if (!poster) throw new Refused('media', 'the poster comes out too big');

    // 4. Screened: the poster and the frames of the final video; then the speech.
    const times = frameTimes(edit);
    await deps.ffmpeg(framesArgs(out, times, at('frame-%03d.webp'), edit.durationMs));
    const frames = readdirSync(work).filter((name) => /^frame-\d{3}\.webp$/.test(name)).sort();
    if (frames.length === 0) return await close('error', 'check', 'no frame to screen');
    // The story rules (storyScreen.ts): the poster shows a moment the frames cover, so it is never "a second frame". As in
    // the review: under 16, no real person in what is shown (a face clip is refused before this already).
    const moments = frameMoments(times, edit.durationMs);
    const pictures: StoryPicture[] = [
      { file: 'poster.webp', bytes: poster, atMs: posterTime(edit), repeats: false },
      ...frames.map((name, i) => ({ file: name, bytes: new Uint8Array(readFileSync(at(name))), atMs: moments[i] ?? null })),
    ];
    const flagged = await screenStoryPictures(deps.screen, pictures, band === 'adult');
    if (flagged) throw new Refused('picture', flagged.note);
    const speech = speechArgs(edit, files, at('speech.wav'));
    if (speech) {
      await deps.ffmpeg(speech);
      const said = await deps.transcribe(new Uint8Array(readFileSync(at('speech.wav'))));
      const words = transcriptRefusal(said);
      if (words) throw new Refused('words', words.note);
    }

    // 5. Up, then onto the game (finish_preview checks the game is still published).
    const keys = { video: `creator/${job.game}/preview.${sha256(video).slice(0, 8)}.mp4`, poster: `creator/${job.game}/poster.${sha256(poster).slice(0, 8)}.webp` };
    made.push(keys.poster);
    await deps.bucket.put(keys.poster, poster, 'image/webp', PREVIEW_FILE_CACHE_CONTROL);
    made.push(keys.video);
    await deps.bucket.put(keys.video, video, 'video/mp4', PREVIEW_FILE_CACHE_CONTROL);
    const result: MadePreview = { video: keys.video, poster: keys.poster, videoBytes: video.length, posterBytes: poster.length, durationMs: edit.durationMs };
    const finished = await deps.jobs.finish(job.id, 'ready', null, result);
    if (finished.status !== 'ready') {
      await takeBack();
      await clearPieces();
      deps.log(`preview ${job.id}: ${finished.status} (the game left published meanwhile)`);
      return { idle: false, id: job.id, verdict: 'refused', reason: 'game' };
    }
    made.length = 0;
    // The files of the preview this one replaced on the game.
    const old = [finished.was.video, finished.was.poster].filter((key): key is string => typeof key === 'string' && key.startsWith(`creator/${job.game}/`) && key !== keys.video && key !== keys.poster);
    if (old.length) await deps.bucket.delete(old).catch(() => deps.log(`preview ${job.id}: the old preview's files are left`));
    await clearPieces();
    deps.log(`preview ${job.id}: ready (${job.game}, ${video.length} bytes)`);
    return { idle: false, id: job.id, verdict: 'ready', reason: null };
  } catch (error) {
    if (error instanceof Refused) return await close('refused', error.reason, error.message).catch(() => ({ idle: false as const, id: job.id, verdict: 'error' as const, reason: 'check' }));
    const message = error instanceof Error ? error.message : String(error);
    if (isTemporary(error)) {
      return await later(message).catch((failed: unknown) => {
        // Supabase did not take it either: the claim goes stale in 15 minutes and the preview is tried again.
        deps.log(`preview ${job.id}: waiting (${message}); the queue was not told: ${failed instanceof Error ? failed.message : String(failed)}`);
        return { idle: false as const, id: job.id, verdict: 'waiting' as const, reason: null };
      });
    }
    deps.log(`preview ${job.id}: failed: ${message}`);
    // Fail closed: no preview (the creator reads "it could not be checked right now"); the game stays live. When
    // Supabase does not answer either, the claim goes stale and the preview is tried again. 2026-12-28: the files are taken
    // back only once the database took that end (or has no such preview any more). When all that was lost is the ANSWER of
    // the last finish, the preview is on its game already: the database refuses this second end, and its files must stay.
    try {
      await deps.jobs.finish(job.id, 'error', 'check', null);
      await takeBack();
      await clearPieces();
    } catch (failed) {
      if (rowGone(failed)) {
        await takeBack();
        await clearPieces();
      } else if (made.length) deps.log(`preview ${job.id}: its files stay under creator/ (the end was not taken: ${failed instanceof Error ? failed.message : String(failed)})`);
      /* otherwise tried again after the claim goes stale */
    }
    return { idle: false, id: job.id, verdict: 'error', reason: 'check' };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
