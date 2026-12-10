/**
 * Part 2 of docs/home-b-and-teasers.md, "Teasers": the review job makes and screens a creator's TEASER (the owner's design
 * of 2026-12-10; the contract: `@sap/shared/teasers`). One teaser at a time, once the reviews' and the previews' queues are
 * empty and before the players' moments (worker.ts `run`: reviews, previews, teasers, moments).
 *
 * It is part 6's moment made again (moment.ts), with the music and a longer clip:
 * 1. `claim_teaser` (the job's secret) hands over a queued teaser, or a waiting one whose next try is due; one marked to
 *    end (`ending`: lost 3 times or never closed, `check`; not checked within 48 hours of the posting, `time`) only ends.
 * 2. Checked again, never trusting the upload: the pieces at the places the upload function made; the age rule from the
 *    creator's band NOW (a face, with its voice, only 16 and over, with consent); each piece unsealed with the upload's key,
 *    its real container sniffed, decoded to its end (its real length, within `TEASER_MEDIA_RULES`).
 * 3. Made with ffmpeg (previewMedia.ts `renderArgs`): 480x854 (9:16), 30 fps, H.264 main and AAC, faststart; the LAST 15 s
 *    of the clip (all of it when shorter), full frame; the face in the bubble in the chosen corner from its start, mirrored
 *    when the creator saw themself so; our own copy of the chosen track (checked by its sha256) mixed UNDER the voice and
 *    the game's sound (`TEASER_MIX`); the last 400 ms faded; at most `TEASER_OUTPUT.maxBytes`. A WebP poster from the
 *    gameplay alone (never the face). The sticker is NOT in the video: the viewer draws it.
 * 4. Screened, fail closed, as moments are: the poster and the frames of the FINAL video (one a second, two more inside the
 *    face part) through the photo check (under 16 a real person shown refuses too); the voice (never the music) through
 *    Workers AI Whisper and the word filter.
 * 5. Passed: the video and the poster go up at `teasers/<user>/<id>.<hash8>.mp4` and `.webp`, then `finish_teaser` makes it
 *    live for 24 hours from now; the database reads the creator and the game again (refused, the files taken back).
 * The sealed pieces are deleted in every end. A `TemporaryError` (no answer, a timeout, 429, 5xx, the daily allowance used
 * up, our track missing on this server) is not an end: `finish_teaser` 'retry' keeps the pieces and key (10 minutes, 1 hour,
 * then 00:05 UTC) until 48 hours after the posting, then the teaser is dropped (`time`). A teaser its creator deleted while
 * it was made (`finish_teaser` P0002, `TeaserGone`) leaves nothing behind.
 *
 * Part 3 (20261210120000_teasers_more.sql): the clip may be a video imported from the creator's phone (`source` `import`,
 * re-recorded by the app at 480x854, at most 15 s): its FIRST 15 s are used. Its own sound is kept only when the database
 * says so (`clip_sound`, 16 and over: refused `age` otherwise, as the upload function and open_teaser refuse it), then at a
 * voice's level with the music under it (`TEASER_MIX.import*`), and heard by Whisper and the word filter like a voice,
 * mixed with the face's when there is one (one call); otherwise stripped (the video and the music only). A teen's import
 * goes through the person rule of the frames like any teen's teaser.
 *
 * `teaserSweep`: the daily sweep. The teasers that ended more than a day ago still holding files (`expired_teasers`): their
 * video and poster leave the bucket (only keys under `teasers/<their user>/<their id>.`), then `swept_teasers` forgets them.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  TEASER_CORNERS, TEASER_MEDIA_RULES, TEASER_OUTPUT, TEASER_SWEEP_BATCH, TEASERS_PREFIX, isTeaserMusic, teaserPieceKey, teaserPosterKey, teaserVideoKey,
  type TeaserCorner, type TeaserRefusal, type TeaserSource,
} from '@sap/shared/teasers';
import { PREVIEW_CANVAS, musicGain, previewTrack, sniffedType, unsealPiece, type PreviewEdit } from '@sap/shared/preview';
import { screenWords } from '@sap/api/src/commentFilter';
import { momentPosterArgs } from './moment';
import { QUALITY, frameTimes, framesArgs, probe, renderArgs, speechArgs, type Ffmpeg, type Probe, type RenderFiles, type RenderPiece } from './previewMedia';
import type { ScreenPhoto } from './review';
import { TeaserGone, type Bucket, type MadeTeaser, type TeaserJobs, type Transcribe } from './services';
import { TemporaryError, isTemporary } from './temporary';

export interface TeaserDeps {
  jobs: TeaserJobs;
  bucket: Bucket;
  screen: ScreenPhoto;
  transcribe: Transcribe;
  ffmpeg: Ffmpeg;
  /** Our own six tracks (the image's copy of apps/studio/public/preview-music, PREVIEW_MUSIC_DIR). */
  musicDir: string;
  workDir?: string;
  log: (line: string) => void;
}

/** A made teaser's files never change: a new teaser is new keys. */
export const TEASER_FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const POSTER_QUALITY = [70, 45] as const;
/**
 * The mix: the voice at full level; the music under it (and under the game) with a face, a little higher without; the
 * game's own sound lower under a voice or a track, all of it alone. Part 3: an imported video's own sound (kept from 16)
 * is mixed like a voice: at full level, the music under it (`musicWithFace`); a little lower under the face's voice.
 */
export const TEASER_MIX = { gameWithFace: 0.45, gameWithMusic: 0.6, gameAlone: 1, musicWithFace: 0.3, musicAlone: 0.8, importAlone: 1, importWithFace: 0.6 } as const;
const EXT: Record<string, string> = { 'video/webm': 'webm', 'video/mp4': 'mp4' };

class Refused extends Error {
  constructor(readonly reason: TeaserRefusal, note: string) {
    super(note);
  }
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/**
 * A teaser as part 5b's edit list: the last `TEASER_OUTPUT.playMs` (15 s) of the clip, all of it when shorter, full
 * frame; with a face, the bubble from 0 for as long as the face lasts (it was recorded while that stretch played once);
 * with a track, from its start, under the rest. Part 3, `clip`: an imported video's FIRST 15 s (the app sends the start
 * of the chosen video); its own sound like a voice when kept, at 0 (stripped) when not. A run keeps its game's sound.
 */
export function teaserEdit(
  clipMs: number,
  face: { ms: number; mirror: boolean; corner: TeaserCorner } | null,
  music: string | null,
  clip: { source: TeaserSource; sound: boolean } = { source: 'run', sound: true },
): PreviewEdit {
  const durationMs = Math.min(Math.round(clipMs), TEASER_OUTPUT.playMs);
  const imported = clip.source === 'import';
  const inMs = imported ? 0 : Math.max(0, Math.round(clipMs) - durationMs);
  const ownSound = imported && clip.sound;
  const gameVolume = imported
    ? (ownSound ? (face ? TEASER_MIX.importWithFace : TEASER_MIX.importAlone) : 0)
    : face ? TEASER_MIX.gameWithFace : music ? TEASER_MIX.gameWithMusic : TEASER_MIX.gameAlone;
  return {
    version: 1,
    layout: face ? 'bubble' : 'before-after',
    canvas: { ...PREVIEW_CANVAS },
    durationMs,
    game: { media: 'clip', inMs, outMs: inMs + durationMs, atMs: 0, fit: 'cover', volume: gameVolume },
    face: face ? [{ media: 'face', inMs: 0, outMs: Math.min(Math.round(face.ms), durationMs), atMs: 0, volume: 1, mirror: face.mirror }] : [],
    bubble: face ? { corner: face.corner } : null,
    voiceOver: null,
    music: music ? { id: music, volume: face || ownSound ? TEASER_MIX.musicWithFace : TEASER_MIX.musicAlone, offsetMs: 0 } : null,
  };
}

export type TeaserResult = { idle: true } | { idle: false; id: string; verdict: 'live' | 'refused' | 'error' | 'waiting' | 'gone'; reason: string | null };

/** Claims and finishes one teaser; `{idle: true}` when none is waiting. */
export async function teaserOne(deps: TeaserDeps): Promise<TeaserResult> {
  const job = await deps.jobs.claim();
  if (!job) return { idle: true };
  const work = mkdtempSync(path.join(deps.workDir ?? tmpdir(), 'teaser-'));
  const at = (name: string) => path.join(work, name);
  const made: string[] = [];
  const takeBack = async () => {
    if (!made.length) return;
    await deps.bucket.delete(made).catch((error: unknown) => deps.log(`teaser ${job.id}: files left under teasers/: ${error instanceof Error ? error.message : String(error)}`));
    made.length = 0;
  };
  const clearPieces = async () => {
    const keys = job.pieces.map((p) => p.key).filter((key) => key.startsWith(`reviews/${job.user}/teasers/${job.id}/`));
    if (keys.length) await deps.bucket.delete(keys).catch((error: unknown) => deps.log(`teaser ${job.id}: pieces left: ${error instanceof Error ? error.message : String(error)}`));
  };
  const gone = async (): Promise<TeaserResult> => {
    await takeBack();
    await clearPieces();
    deps.log(`teaser ${job.id}: gone (deleted while it was made)`);
    return { idle: false, id: job.id, verdict: 'gone', reason: null };
  };
  const close = async (verdict: 'refused' | 'error', reason: TeaserRefusal, note: string): Promise<TeaserResult> => {
    await takeBack();
    try {
      await deps.jobs.finish(job.id, verdict, reason, null);
    } catch (error) {
      if (error instanceof TeaserGone) return await gone();
      throw error;
    }
    await clearPieces();
    deps.log(`teaser ${job.id}: ${verdict} (${reason}${note ? `: ${note}` : ''})`);
    return { idle: false, id: job.id, verdict, reason };
  };
  const later = async (note: string): Promise<TeaserResult> => {
    await takeBack();
    let finished;
    try {
      finished = await deps.jobs.finish(job.id, 'retry', null, null);
    } catch (error) {
      if (error instanceof TeaserGone) return await gone();
      throw error;
    }
    if (finished.status === 'waiting') {
      deps.log(`teaser ${job.id}: waiting (${note}; next try ${finished.next ?? 'later'})`);
      return { idle: false, id: job.id, verdict: 'waiting', reason: null };
    }
    await clearPieces();
    const reason = finished.reason ?? 'time';
    deps.log(`teaser ${job.id}: ${finished.status} (${reason}: ${note})`);
    return { idle: false, id: job.id, verdict: 'error', reason };
  };

  try {
    // 0. Marked to end: dropped past 48 hours (time), or lost 3 times or never closed (check).
    if (job.ending === 'time') return await close('error', 'time', 'not checked within 48 hours of the posting');
    if (job.ending) return await close('error', 'check', 'lost 3 times or never closed');
    // 1. An account that may still post (the database ends the same way at finish).
    if (!job.accountOk) return await close('refused', 'age', 'the account may no longer post');
    if (!job.seal) return await close('error', 'check', 'the seal key is gone');
    const band = job.band === 'adult' || job.band === 'teen' ? job.band : null;

    // 2. The pieces: where the upload put them, the age rule now, unsealed, sniffed, decoded to their end.
    const names = job.pieces.map((p) => p.name);
    if (!names.includes('clip') || names.some((n) => n !== 'clip' && n !== 'face') || new Set(names).size !== names.length) throw new Refused('media', `pieces ${names.join(', ')}`);
    for (const piece of job.pieces) {
      if (piece.key !== teaserPieceKey(job.user, job.id, piece.name)) throw new Refused('media', `a piece ${piece.name} at ${piece.key}`);
    }
    const withFace = names.includes('face');
    if (withFace !== job.hasFace) throw new Refused('media', 'the face is not as opened');
    if (withFace && (band !== 'adult' || !job.consentAt)) throw new Refused('age', `a face from ${band ?? 'no band'}`);
    // Part 3: an imported video's own sound only from 16 (the upload function and open_teaser refuse it before).
    const imported = job.source === 'import';
    const ownSound = imported && job.clipSound;
    if (ownSound && band !== 'adult') throw new Refused('age', `an imported video's sound from ${band ?? 'no band'}`);
    const corner = (TEASER_CORNERS as readonly string[]).includes(job.corner ?? '') ? (job.corner as TeaserCorner) : null;
    if (withFace && !corner) throw new Refused('media', 'a face without a corner');
    if (job.music !== null && !isTeaserMusic(job.music)) throw new Refused('media', `music ${job.music}`);

    // Our own copy of the track, the one the contract lists (missing or wrong: this server's fault, fixed by the next
    // deploy; the teaser waits for it).
    let music: RenderFiles['music'] = null;
    const track = job.music ? previewTrack(job.music) : undefined;
    if (track) {
      const file = path.join(deps.musicDir, track.file);
      let bytes: Uint8Array;
      try {
        bytes = readFileSync(file);
      } catch {
        throw new TemporaryError(`the music ${track.file} is missing`);
      }
      if (sha256(bytes) !== track.sha256) throw new TemporaryError(`the music ${track.file} is not the listed one`);
      music = { file, gain: 0 };
    }

    const pieces: Partial<Record<'clip' | 'face', RenderPiece>> = {};
    for (const piece of job.pieces) {
      const name = piece.name as 'clip' | 'face';
      const sealed = await deps.bucket.get(piece.key);
      if (!sealed) throw new Refused('media', `${name} is not in the bucket`);
      let bytes: Uint8Array;
      try {
        bytes = await unsealPiece(job.seal, piece.key, sealed);
      } catch {
        throw new Refused('media', `${name} does not unseal`);
      }
      const type = sniffedType(piece.type, bytes);
      if (!type || !TEASER_MEDIA_RULES[name].types.includes(type)) throw new Refused('media', `${name} is not ${piece.type}`);
      if (bytes.length > TEASER_MEDIA_RULES[name].maxBytes) throw new Refused('media', `${name} is over its cap`);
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
      const rule = TEASER_MEDIA_RULES[name];
      if (read.ms < rule.minMs || read.ms > rule.maxMs) throw new Refused('media', `${name} is ${read.ms} ms long`);
      pieces[name] = { file, probe: read };
    }
    const clip = pieces.clip;
    if (!clip) throw new Refused('media', 'no clip');
    const face = withFace ? pieces.face ?? null : null;
    const edit = teaserEdit(clip.probe.ms, face && corner ? { ms: face.probe.ms, mirror: job.mirror, corner } : null, track ? track.id : null, { source: imported ? 'import' : 'run', sound: !imported || ownSound });
    if (music && track && edit.music) music = { file: music.file, gain: musicGain(track, edit.music.volume) };
    const files: RenderFiles = { game: clip, faces: face ? { face } : {}, voice: null, music };

    // 3. Made: the video (a second pass at a lower rate when too big) and the gameplay poster.
    const out = at('teaser.mp4');
    let video: Uint8Array | null = null;
    for (const quality of QUALITY) {
      await deps.ffmpeg(renderArgs(edit, files, out, { crf: quality.crf, maxKbps: Math.min(quality.maxKbps, TEASER_OUTPUT.videoMaxKbps) }));
      const bytes = readFileSync(out);
      if (bytes.length <= TEASER_OUTPUT.maxBytes) {
        video = bytes;
        break;
      }
      deps.log(`teaser ${job.id}: ${bytes.length} bytes at crf ${quality.crf}: over the cap`);
    }
    if (!video) throw new Refused('media', 'the video comes out too big');
    let poster: Uint8Array | null = null;
    for (const quality of POSTER_QUALITY) {
      await deps.ffmpeg(momentPosterArgs(clip.file, edit.game.inMs + Math.round(edit.durationMs / 2), at('poster.webp'), quality));
      const bytes = readFileSync(at('poster.webp'));
      if (bytes.length <= TEASER_OUTPUT.posterMaxBytes) {
        poster = bytes;
        break;
      }
    }
    if (!poster) throw new Refused('media', 'the poster comes out too big');

    // 4. Screened: the poster and the frames of the final video; then the voice and an imported video's kept sound (never
    //    the music, never a run's game sound).
    await deps.ffmpeg(framesArgs(out, frameTimes(edit), at('frame-%03d.webp'), edit.durationMs));
    const frames = readdirSync(work).filter((name) => /^frame-\d{3}\.webp$/.test(name)).sort();
    if (frames.length === 0) return await close('error', 'check', 'no frame to screen');
    const pictures = [{ file: 'poster.webp', bytes: poster }, ...frames.map((name) => ({ file: name, bytes: new Uint8Array(readFileSync(at(name))) }))];
    for (const picture of pictures) {
      const verdict = await deps.screen({ file: picture.file, sha256: sha256(picture.bytes), mime: 'image/webp', bytes: picture.bytes, use: 'image' });
      if (!verdict.approved) throw new Refused('picture', picture.file);
      if (band !== 'adult' && verdict.person) throw new Refused('picture', `${picture.file} shows a person`);
    }
    const speech = speechArgs(edit, files, at('speech.wav'), ownSound ? clip : null);
    if (speech) {
      await deps.ffmpeg(speech);
      const said = await deps.transcribe(new Uint8Array(readFileSync(at('speech.wav'))));
      const flags = screenWords(said).flags;
      if (flags.length) throw new Refused('words', flags.join(', '));
    }

    // 5. Up, then live for 24 hours (finish_teaser reads the creator and the game again).
    const keys = { video: teaserVideoKey(job.user, job.id, sha256(video).slice(0, 8)), poster: teaserPosterKey(job.user, job.id, sha256(poster).slice(0, 8)) };
    made.push(keys.poster);
    await deps.bucket.put(keys.poster, poster, 'image/webp', TEASER_FILE_CACHE_CONTROL);
    made.push(keys.video);
    await deps.bucket.put(keys.video, video, 'video/mp4', TEASER_FILE_CACHE_CONTROL);
    const result: MadeTeaser = { video: keys.video, poster: keys.poster, videoBytes: video.length, posterBytes: poster.length, durationMs: edit.durationMs };
    let finished;
    try {
      finished = await deps.jobs.finish(job.id, 'live', null, result);
    } catch (error) {
      if (error instanceof TeaserGone) return await gone();
      throw error;
    }
    if (finished.status !== 'live') {
      await takeBack();
      await clearPieces();
      deps.log(`teaser ${job.id}: ${finished.status} (${finished.reason ?? ''}: read again at the end)`);
      return { idle: false, id: job.id, verdict: finished.status === 'refused' ? 'refused' : 'error', reason: finished.reason ?? null };
    }
    made.length = 0;
    await clearPieces();
    deps.log(`teaser ${job.id}: live until ${finished.until ?? 'in 24 hours'} (${job.game}, ${video.length} bytes${imported ? `, imported ${ownSound ? 'with' : 'without'} its sound` : ''}${face ? ', with a face' : ''}${track ? `, ${track.id}` : ''})`);
    return { idle: false, id: job.id, verdict: 'live', reason: null };
  } catch (error) {
    if (error instanceof Refused) return await close('refused', error.reason, error.message).catch(() => ({ idle: false as const, id: job.id, verdict: 'error' as const, reason: 'check' }));
    const message = error instanceof Error ? error.message : String(error);
    if (isTemporary(error)) {
      return await later(message).catch((failed: unknown) => {
        deps.log(`teaser ${job.id}: waiting (${message}); the queue was not told: ${failed instanceof Error ? failed.message : String(failed)}`);
        return { idle: false as const, id: job.id, verdict: 'waiting' as const, reason: null };
      });
    }
    deps.log(`teaser ${job.id}: failed: ${message}`);
    await takeBack();
    try {
      await deps.jobs.finish(job.id, 'error', 'check', null);
      await clearPieces();
    } catch (failed) {
      if (failed instanceof TeaserGone) await clearPieces();
    }
    return { idle: false, id: job.id, verdict: 'error', reason: 'check' };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** At most this many batches in one sweep (a day's teasers are far fewer). */
export const TEASER_SWEEP_MAX_BATCHES = 20;

/**
 * The daily sweep: the files of the teasers that ended more than a day ago go, then their keys are forgotten. A key that
 * is not under `teasers/<that teaser's user>/<that teaser's id>.` is never deleted. Answers how many teasers it marked.
 */
export async function teaserSweep(deps: Pick<TeaserDeps, 'jobs' | 'bucket' | 'log'>): Promise<number> {
  let marked = 0;
  for (let batch = 0; batch < TEASER_SWEEP_MAX_BATCHES; batch += 1) {
    const expired = await deps.jobs.expired(TEASER_SWEEP_BATCH);
    if (!expired.length) break;
    const keys = expired.flatMap((t) => [t.video, t.poster].filter((key): key is string => typeof key === 'string' && key.startsWith(`${TEASERS_PREFIX}${t.user}/${t.id}.`)));
    if (keys.length) await deps.bucket.delete(keys);
    const n = await deps.jobs.swept(expired.map((t) => t.id));
    marked += n;
    if (expired.length < TEASER_SWEEP_BATCH || n === 0) break;
  }
  if (marked) deps.log(`teasers: swept the files of ${marked} ended more than a day ago`);
  return marked;
}
