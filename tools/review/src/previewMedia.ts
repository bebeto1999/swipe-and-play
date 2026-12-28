/**
 * Part 5b: the preview's media work, with ffmpeg (the owner's decision of 2026-12-09: the final video is made on the
 * owner's server). The review job's image installs Debian's ffmpeg (tools/review/Dockerfile, no network at run time);
 * the tests run the same commands with the repo's ffmpeg-static. Only filters and options both have are used (Debian
 * bookworm's ffmpeg 5.1, ffmpeg-static's 6.1).
 *
 * - `probe`: a piece decoded to the end (MediaRecorder's WebM carries no length): its real length, video, sound.
 * - `renderArgs`: the 720x1280, 30 fps H.264 main + AAC video with faststart, as the edit list says: the game band cut
 *   and fitted (cover or contain); before-and-after (the pieces one after another, in time order) or the bubble (each
 *   face piece in a circle with a white ring in the chosen corner, over the game); the face mirrored when the piece
 *   says so; the game's sound, the face clips' and the voice-over at their volumes and places, our music from its
 *   offset at the edit's level evened out by its loudness (`musicGain`), mixed without normalising, a 400 ms fade at
 *   the end. About 0.5 to 0.9 Mb/s; one more pass at a lower rate when it comes out over `PREVIEW_OUTPUT.maxBytes`.
 * - `frameTimes` / `framesArgs`: the frames the picture check sees, from the FINAL video: one a second (every 2 seconds in a
 *   video over 20 s), and two more inside each face piece.
 * - `posterTime` / `posterArgs`: the poster, a WebP frame of the game band (in the bubble layout, where no face shows
 *   when the band has such a stretch).
 * - `speechArgs`: the words the word check hears: the face clips' sound and the voice-over, never the music or the
 *   game, as 16 kHz mono WAV for Whisper.
 */
import { spawn } from 'node:child_process';
import { TemporaryError } from './temporary';
import { PREVIEW_BUBBLE, PREVIEW_CANVAS, PREVIEW_FADE_OUT_MS, type PreviewEdit, type PreviewFace } from '@sap/shared/preview';

/** Runs ffmpeg with these arguments; resolves with its log (stderr), rejects when it fails or runs too long. */
export type Ffmpeg = (args: readonly string[], options?: { timeoutMs?: number }) => Promise<string>;

/** The longest one ffmpeg run may take (a 60 s take decoded on one core, the render of 20 s). */
export const FFMPEG_TIMEOUT_MS = 180_000;
const LOG_MAX = 256 * 1024;

export function ffmpegAt(path: string): Ffmpeg {
  return (args, options = {}) =>
    new Promise((resolve, reject) => {
      // Its log is stderr; stdout carries only what a listing prints (`-encoders`): both are kept, the end of them.
      const child = spawn(path, [...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      let log = '';
      const keep = (chunk: string) => {
        log = (log + chunk).slice(-LOG_MAX);
      };
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', keep);
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', keep);
      // Part 5b follow-up: ffmpeg that does not start or runs past its time is this machine's moment, not the file's
      // fault (a TemporaryError: the preview waits and is tried again); a non-zero exit is the file's answer.
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        child.kill('SIGKILL');
      }, options.timeoutMs ?? FFMPEG_TIMEOUT_MS);
      child.on('error', (error) => {
        clearTimeout(timer);
        reject(new TemporaryError(`ffmpeg did not run: ${error.message}`));
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        const tail = log.split(/\r?\n/).filter(Boolean).slice(-3).join(' | ');
        if (code === 0) resolve(log);
        else if (late) reject(new TemporaryError(`ffmpeg ran past ${Math.round((options.timeoutMs ?? FFMPEG_TIMEOUT_MS) / 1000)} s: ${tail}`));
        else reject(new Error(`ffmpeg ${signal ? `stopped (${signal})` : `failed (${code})`}: ${tail}`));
      });
    });
}

// ---------------------------------------------------------------------------------------------
// Reading a piece.
// ---------------------------------------------------------------------------------------------

export interface Probe {
  /** Its real length, decoded to the end. */
  ms: number;
  video: boolean;
  audio: boolean;
}

/** What ffmpeg's log says of input 0 and of the decode: its streams and the last time it reached. */
export function readProbe(log: string): Probe {
  const input = log.split(/\nOutput #0|\nStream mapping:/)[0] ?? '';
  const video = /Stream #0:\d+[^\n]*: Video: /.test(input);
  const audio = /Stream #0:\d+[^\n]*: Audio: /.test(input);
  const times = [...log.matchAll(/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/g)];
  const last = times.at(-1);
  if (!last) throw new Error('ffmpeg read no length');
  const ms = Math.round((Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3])) * 1000);
  return { ms, video, audio };
}

export async function probe(ffmpeg: Ffmpeg, file: string): Promise<Probe> {
  return readProbe(await ffmpeg(['-hide_banner', '-nostdin', '-i', file, '-f', 'null', '-']));
}

// ---------------------------------------------------------------------------------------------
// The video.
// ---------------------------------------------------------------------------------------------

const W = PREVIEW_CANVAS.width;
const H = PREVIEW_CANVAS.height;
const FPS = PREVIEW_CANVAS.fps;
/** The bubble's size and place, in pixels (even, for 4:2:0). */
export const BUBBLE_PX = Math.round((PREVIEW_BUBBLE.diameter * W) / 2) * 2;
export const BUBBLE_MARGIN_PX = Math.round(PREVIEW_BUBBLE.margin * W);
/** The ring around the face, as the Studio's player draws it (3 px of white). */
const RING_PX = Math.max(3, Math.round(W / 160));

const sec = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(3);
const span = (p: { inMs: number; outMs: number }): number => p.outMs - p.inMs;
const fitTo = (fit: 'cover' | 'contain', w: number, h: number): string =>
  fit === 'contain'
    ? `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black`
    : `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
/** A piece's video from `inMs` to `outMs`, its clock from 0. */
const cutVideo = (input: number, p: { inMs: number; outMs: number }): string =>
  `[${input}:v]setpts=PTS-STARTPTS,trim=start=${sec(p.inMs)}:end=${sec(p.outMs)},setpts=PTS-STARTPTS`;
/** Exactly `ms` long: the last frame held when the piece ends a little early. */
const exactly = (ms: number): string => `tpad=stop_mode=clone:stop_duration=${sec(ms)},trim=duration=${sec(ms)},setpts=PTS-STARTPTS`;
const MONO = 'aresample=48000,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=mono';
const cutAudio = (input: number, p: { inMs: number; outMs: number }): string =>
  `[${input}:a]asetpts=PTS-STARTPTS,atrim=start=${sec(p.inMs)}:end=${sec(p.outMs)},asetpts=PTS-STARTPTS,${MONO}`;
const delay = (ms: number): string => (ms > 0 ? `,adelay=${Math.round(ms)}` : '');

/** The corner's top-left pixel for the bubble. */
export function bubbleAt(corner: NonNullable<PreviewEdit['bubble']>['corner']): { x: number; y: number } {
  return {
    x: corner.endsWith('left') ? BUBBLE_MARGIN_PX : W - BUBBLE_MARGIN_PX - BUBBLE_PX,
    y: corner.startsWith('top') ? BUBBLE_MARGIN_PX : H - BUBBLE_MARGIN_PX - BUBBLE_PX,
  };
}

/** The circle: the face inside, a white ring at its edge, transparent outside (smoothed over one pixel). */
function circle(): string {
  const d = 'hypot(X/SW-W/2,Y/SH-H/2)';
  const ring = `gt(${d},W/2-${RING_PX})`;
  return `format=yuva420p,geq=lum='if(${ring},235,p(X,Y))':cb='if(${ring},128,p(X,Y))':cr='if(${ring},128,p(X,Y))':a='255*clip(W/2-${d},0,1)'`;
}

export interface RenderPiece {
  file: string;
  probe: Probe;
}

export interface RenderFiles {
  game: RenderPiece;
  /** By media name (`face-0` ..). */
  faces: Record<string, RenderPiece>;
  voice: RenderPiece | null;
  /** Our own copy of the track and its gain (`musicGain(track, edit.music.volume)`). */
  music: { file: string; gain: number } | null;
}

/** One pass's rate: the constant quality and the most it may spend. */
export interface Quality {
  crf: number;
  maxKbps: number;
}
/**
 * Picture quality (the owner, 2026-12-15: "the best quality even if that will impact storage"): 720x1280 at crf 21 and at
 * most 2.5 Mb/s, then crf 26 at 1.5 Mb/s when the first comes out over the cap (it was 480x854 at crf 27 / 0.9 Mb/s and
 * crf 32 / 0.55 Mb/s).
 */
export const QUALITY: readonly Quality[] = [{ crf: 21, maxKbps: 2500 }, { crf: 26, maxKbps: 1500 }];
/** A poster's WebP quality, and the lower ones tried while it comes out over its cap (it was 70, then 45). */
export const POSTER_QUALITY = [82, 65, 45] as const;

/** ffmpeg's arguments for the final video. */
export function renderArgs(edit: PreviewEdit, files: RenderFiles, out: string, quality: Quality = QUALITY[0]!): string[] {
  const inputs: string[] = [];
  const add = (file: string): number => inputs.push(file) - 1;
  const graph: string[] = [];
  const total = edit.durationMs;
  const norm = `fps=${FPS},setsar=1,format=yuv420p`;
  const sounds: string[] = [];
  const sound = (chain: string) => {
    const label = `a${sounds.length}`;
    graph.push(`${chain}[${label}]`);
    sounds.push(`[${label}]`);
  };

  // The game band.
  const game = add(files.game.file);
  graph.push(`${cutVideo(game, edit.game)},${fitTo(edit.game.fit, W, H)},${norm},${exactly(span(edit.game))}[game]`);
  if (files.game.probe.audio && edit.game.volume > 0) sound(`${cutAudio(game, edit.game)},volume=${edit.game.volume.toFixed(3)}${delay(edit.game.atMs)}`);

  // The face pieces: one input each (a clip may be used twice).
  const faceInput = (f: PreviewFace): { input: number; piece: RenderPiece } => {
    const piece = files.faces[f.media];
    if (!piece) throw new Error(`no file for ${f.media}`);
    return { input: add(piece.file), piece };
  };
  let video: string;
  if (edit.layout === 'bubble' && edit.bubble) {
    const at = bubbleAt(edit.bubble.corner);
    let base = 'game';
    edit.face.forEach((f, k) => {
      const { input, piece } = faceInput(f);
      graph.push(`${cutVideo(input, f)}${f.mirror ? ',hflip' : ''},${fitTo('cover', BUBBLE_PX, BUBBLE_PX)},fps=${FPS},setsar=1,${exactly(span(f))},${circle()},setpts=PTS+${sec(f.atMs)}/TB[b${k}]`);
      graph.push(`[${base}][b${k}]overlay=x=${at.x}:y=${at.y}:eof_action=pass:enable='between(t,${sec(f.atMs)},${sec(f.atMs + span(f))})'[o${k}]`);
      base = `o${k}`;
      if (piece.probe.audio && f.volume > 0) sound(`${cutAudio(input, f)},volume=${f.volume.toFixed(3)}${delay(f.atMs)}`);
    });
    video = base;
  } else {
    const parts: Array<{ atMs: number; label: string }> = [{ atMs: edit.game.atMs, label: 'game' }];
    edit.face.forEach((f, k) => {
      const { input, piece } = faceInput(f);
      graph.push(`${cutVideo(input, f)}${f.mirror ? ',hflip' : ''},${fitTo('cover', W, H)},${norm},${exactly(span(f))}[f${k}]`);
      parts.push({ atMs: f.atMs, label: `f${k}` });
      if (piece.probe.audio && f.volume > 0) sound(`${cutAudio(input, f)},volume=${f.volume.toFixed(3)}${delay(f.atMs)}`);
    });
    parts.sort((a, b) => a.atMs - b.atMs);
    if (parts.length > 1) {
      graph.push(`${parts.map((p) => `[${p.label}]`).join('')}concat=n=${parts.length}:v=1:a=0[cat]`);
      video = 'cat';
    } else video = 'game';
  }
  graph.push(`[${video}]format=yuv420p,${exactly(total)}[vout]`);

  // The voice-over and the music.
  if (files.voice && edit.voiceOver && files.voice.probe.audio && edit.voiceOver.volume > 0) {
    const input = add(files.voice.file);
    sound(`${cutAudio(input, edit.voiceOver)},volume=${edit.voiceOver.volume.toFixed(3)}${delay(edit.voiceOver.atMs)}`);
  }
  if (files.music && edit.music && files.music.gain > 0) {
    const input = add(files.music.file);
    sound(`[${input}:a]aloop=loop=-1:size=2147483647,atrim=start=${sec(edit.music.offsetMs)}:duration=${sec(total)},asetpts=PTS-STARTPTS,${MONO},volume=${files.music.gain.toFixed(4)},afade=t=in:d=0.25`);
  }
  // amix's own timestamps are not to be trusted after one input ends: they are made again from the samples counted.
  const end = `asetpts=N/SR/TB,apad=whole_dur=${sec(total)},atrim=duration=${sec(total)},afade=t=out:st=${sec(total - PREVIEW_FADE_OUT_MS)}:d=${sec(PREVIEW_FADE_OUT_MS)},alimiter=limit=0.9,${MONO}[aout]`;
  if (sounds.length === 0) graph.push(`anullsrc=r=48000:cl=mono,atrim=duration=${sec(total)},${MONO}[aout]`);
  else if (sounds.length === 1) graph.push(`${sounds[0]}${end}`);
  else graph.push(`${sounds.join('')}amix=inputs=${sounds.length}:normalize=0:duration=longest:dropout_transition=0,${end}`);

  return [
    '-hide_banner', '-nostdin', '-y',
    ...inputs.flatMap((file) => ['-i', file]),
    '-filter_complex', graph.join(';'),
    '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', String(FPS * 2),
    '-crf', String(quality.crf), '-maxrate', `${quality.maxKbps}k`, '-bufsize', `${quality.maxKbps * 2}k`,
    '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-ar', '48000',
    '-t', sec(total), '-movflags', '+faststart', '-map_metadata', '-1', '-map_chapters', '-1',
    out,
  ];
}

// ---------------------------------------------------------------------------------------------
// What the checks see.
// ---------------------------------------------------------------------------------------------

/** A video longer than this is looked at every 2 seconds instead of every second. */
export const FRAMES_EVERY_SECOND_MS = 20_000;

/**
 * The moments (ms) of the final video the picture check sees: one a second (from 0.5 s), two more inside each face piece.
 * A video over 20 s (the 30-second stories): one every 2 seconds, since the owner's word of 2026-12-28. About nine of them
 * checked every second used up the day's free picture checks, and then no comment, photo or story could be checked until
 * midnight UTC. What it costs: something shown for less than 2 seconds of a long story can be missed.
 */
export function frameTimes(edit: PreviewEdit): number[] {
  const times = new Set<number>();
  const step = edit.durationMs > FRAMES_EVERY_SECOND_MS ? 2000 : 1000;
  for (let t = 500; t < edit.durationMs; t += step) times.add(t);
  for (const f of edit.face) {
    times.add(Math.round(f.atMs + span(f) / 3));
    times.add(Math.round(f.atMs + (2 * span(f)) / 3));
  }
  return [...times].filter((t) => t >= 0 && t < edit.durationMs).sort((a, b) => a - b);
}

/** ffmpeg's arguments for those frames, as WebP at 360x640, named by `pattern` (image2: `frame-%03d.webp`). */
export function framesArgs(video: string, timesMs: readonly number[], pattern: string, totalMs: number): string[] {
  const last = Math.max(0, Math.floor((totalMs * FPS) / 1000) - 1);
  const indexes = [...new Set(timesMs.map((t) => Math.min(last, Math.round((t * FPS) / 1000))))].sort((a, b) => a - b);
  return [
    '-hide_banner', '-nostdin', '-y', '-i', video,
    '-vf', `select='${indexes.map((n) => `eq(n,${n})`).join('+')}',scale=360:640`,
    '-fps_mode', 'vfr', '-an', '-c:v', 'libwebp', '-quality', '80', '-f', 'image2', pattern,
  ];
}

/**
 * Where each of those frame files is in the final video (ms), in the files' order (`frame-001`, `frame-002`...): the same
 * frame numbers `framesArgs` selects, so a refusal can say "the frame at 0:04" (stories, 2026-12-11).
 */
export function frameMoments(timesMs: readonly number[], totalMs: number): number[] {
  const last = Math.max(0, Math.floor((totalMs * FPS) / 1000) - 1);
  const indexes = [...new Set(timesMs.map((t) => Math.min(last, Math.round((t * FPS) / 1000))))].sort((a, b) => a - b);
  return indexes.map((n) => Math.round((n * 1000) / FPS));
}

/** ffmpeg's decoder for each type a story photo may be (the type is the one read from the bytes, never the declared one). */
export const PHOTO_DECODERS: Readonly<Record<string, string>> = { 'image/jpeg': 'mjpeg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Stories (2026-12-11): a photo story's picture, made from the photo the app sent. Read as ONE still picture by the
 * decoder of its sniffed type only (`-f image2 -c:v <decoder>`: ffmpeg never guesses another format from the bytes),
 * re-encoded as WebP at `width` x `height` (the caller's fit inside 720x1280: the aspect kept, no crop, never bigger),
 * with EVERY metadata field left behind (`-map_metadata -1`: the place it was taken, the phone, the time; a re-encode
 * carries no EXIF or XMP block over), one frame only (an animated picture's first), no sound. The pixels are taken as
 * stored (`-noautorotate`): the app draws the photo upright on a canvas before sending it.
 */
export function photoArgs(input: string, type: string, out: string, size: { width: number; height: number }, quality = 80): string[] {
  const decoder = PHOTO_DECODERS[type];
  if (!decoder) throw new Error(`no decoder for a photo of type ${type}`);
  return [
    '-hide_banner', '-nostdin', '-y', '-noautorotate', '-f', 'image2', '-pattern_type', 'none', '-c:v', decoder, '-i', input,
    '-frames:v', '1', '-an', '-sn', '-dn',
    '-vf', `scale=${size.width}:${size.height}:flags=lanczos,setsar=1,format=yuv420p`,
    '-map_metadata', '-1', '-map_chapters', '-1', '-bitexact',
    '-c:v', 'libwebp', '-quality', String(quality), '-f', 'image2', out,
  ];
}

/** Where the poster is taken (ms of the final video): the middle of the game band's longest stretch without a face on it. */
export function posterTime(edit: PreviewEdit): number {
  const start = edit.game.atMs;
  const end = edit.game.atMs + span(edit.game);
  let stretches: Array<[number, number]> = [[start, end]];
  if (edit.layout === 'bubble') {
    for (const f of edit.face) {
      const [a, b] = [f.atMs, f.atMs + span(f)];
      stretches = stretches.flatMap(([s, e]): Array<[number, number]> => (b <= s || a >= e ? [[s, e]] : ([[s, a], [b, e]] as Array<[number, number]>).filter(([x, y]) => y - x > 0)));
    }
  }
  const best = stretches.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0] ?? [start, end];
  return Math.round((best[0] + best[1]) / 2);
}

export function posterArgs(video: string, atMs: number, out: string, quality = 70): string[] {
  return ['-hide_banner', '-nostdin', '-y', '-ss', sec(atMs), '-i', video, '-frames:v', '1', '-an', '-c:v', 'libwebp', '-quality', String(quality), '-f', 'image2', out];
}

/**
 * ffmpeg's arguments for the speech the word check hears (16 kHz mono WAV): each face piece's sound and the voice-over at
 * full level and in place, never the music or the game's sound; null when the preview has none. `game`: the game band's
 * own sound too, at full level and in place (Part 3 of the teasers: a video imported from the phone whose sound is kept
 * from 16 is heard like a voice, mixed with the face's when there is one: one call).
 */
export function speechArgs(edit: PreviewEdit, files: Pick<RenderFiles, 'faces' | 'voice'>, out: string, game: RenderPiece | null = null): string[] | null {
  const inputs: string[] = [];
  const graph: string[] = [];
  const labels: string[] = [];
  const take = (file: string, p: { inMs: number; outMs: number; atMs: number }) => {
    const input = inputs.push(file) - 1;
    graph.push(`${cutAudio(input, p)}${delay(p.atMs)}[s${labels.length}]`);
    labels.push(`[s${labels.length}]`);
  };
  for (const f of edit.face) {
    const piece = files.faces[f.media];
    if (piece?.probe.audio) take(piece.file, f);
  }
  if (edit.voiceOver && files.voice?.probe.audio) take(files.voice.file, edit.voiceOver);
  if (game?.probe.audio) take(game.file, edit.game);
  if (!labels.length) return null;
  const tail = `asetpts=N/SR/TB,apad=whole_dur=${sec(edit.durationMs)},atrim=duration=${sec(edit.durationMs)},aresample=16000,aformat=sample_fmts=s16:sample_rates=16000:channel_layouts=mono[speech]`;
  graph.push(labels.length === 1 ? `${labels[0]}${tail}` : `${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest:dropout_transition=0,${tail}`);
  return ['-hide_banner', '-nostdin', '-y', ...inputs.flatMap((file) => ['-i', file]), '-filter_complex', graph.join(';'), '-map', '[speech]', '-c:a', 'pcm_s16le', '-f', 'wav', out];
}
