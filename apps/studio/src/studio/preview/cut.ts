/**
 * Part 5b: the game take cut down to the band before it is sent (a take may run 60 s; the preview uses at most 20). The
 * browser plays the take from half a second before the band to half a second after it into a canvas and the take's own
 * sound into a WebAudio stream, and records both with MediaRecorder, in real time (so it takes as long as the band). The
 * edit list's band is moved by where the cut really started. Anything that does not work (no MediaRecorder, a take that
 * will not play, a cut no smaller than the take) keeps the original take and its edit as they were: the server takes
 * the whole take too (`PREVIEW_MEDIA_RULES`).
 *
 * Tried in real Chromium (Playwright, fake camera and microphone, 2026-12-09; the record is HANDOFF.md, part 5b): a 20 s
 * take and a 6 s band give a 7.0 s cut that plays, keeps the take's sound and shows what the take showed within 0.1 s.
 * What that run taught: a MediaRecorder WebM has no length in its header (`video.duration` is Infinity), so the bitrate
 * comes from the take's known length; the take's sound reaches the recording only while the page's AudioContext runs, and
 * a tab put in the background stops the canvas, so either one keeps the original instead.
 */
import { t as tr } from '@sap/shared/i18n';
import type { PreviewGame } from '@sap/shared/preview';

/** How much of the take is kept on each side of the band (the server's trim lands inside it). */
export const CUT_PAD_MS = 500;
/** A cut is worth making only when it saves at least this much of the take. */
const CUT_MIN_SAVED_MS = 2_000;

export interface CutPlan {
  /** Where in the take the cut starts and ends (ms). */
  fromMs: number;
  toMs: number;
  /** The whole take's length (ms; a recorder's WebM does not say it). */
  takeMs: number;
}

/** The part of a `takeMs` take to keep for this band, or null when the cut would save too little. */
export function cutPlan(game: Pick<PreviewGame, 'inMs' | 'outMs'>, takeMs: number): CutPlan | null {
  const fromMs = Math.max(0, game.inMs - CUT_PAD_MS);
  const toMs = Math.min(takeMs, game.outMs + CUT_PAD_MS);
  if (!(toMs > fromMs) || takeMs - (toMs - fromMs) < CUT_MIN_SAVED_MS) return null;
  return { fromMs, toMs, takeMs };
}

/** A made cut: the recording and where in the take it really started and ended (ms). */
export interface Cut {
  blob: Blob;
  startMs: number;
  endMs: number;
}

/**
 * The band moved into the cut, or null when the cut does not hold the whole band (it started late or ended early):
 * the original is then sent.
 */
export function bandInCut(game: PreviewGame, cut: Pick<Cut, 'startMs' | 'endMs'>): PreviewGame | null {
  const start = Math.round(cut.startMs);
  if (start > game.inMs || cut.endMs < game.outMs) return null;
  return { ...game, inMs: game.inMs - start, outMs: game.outMs - start };
}

export type Cutter = (take: Blob, plan: CutPlan) => Promise<Cut | null>;

const RECORD_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
/** The cut keeps about the take's own rate (record-play's 1.2 Mb/s; the server encodes it again), within these. */
const CUT_MIN_BPS = 600_000;
const CUT_MAX_BPS = 4_000_000;

/** The take's average video rate, for the cut. */
export const cutBitrate = (takeBytes: number, takeMs: number): number =>
  Math.max(CUT_MIN_BPS, Math.min(CUT_MAX_BPS, Math.round((takeBytes * 8) / Math.max(1, takeMs / 1000))));

/** The browser's cutter: a canvas and the take's sound recorded in real time. Null when it cannot cut here. */
export const browserCutter: Cutter = async (take, plan) => {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) return null;
  const type = RECORD_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) return null;
  const url = URL.createObjectURL(take);
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  let audio: AudioContext | null = null;
  let frame = 0;
  // A tab in the background stops the canvas's frames: the cut is then not used.
  let hidden = document.hidden;
  const onVisibility = () => { if (document.hidden) hidden = true; };
  document.addEventListener('visibilitychange', onVisibility);
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error(tr('the take does not load')));
    });
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) return null;
    video.currentTime = plan.fromMs / 1000;
    await new Promise<void>((resolve) => { video.onseeked = () => resolve(); });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const draw = canvas.getContext('2d');
    if (!draw) return null;
    draw.drawImage(video, 0, 0, width, height);
    const stream = canvas.captureStream(30);
    // The take's own sound, into the recording only (never out of the speakers). It flows only while the context runs
    // (Publish's tap allows it); a context that will not run would cut the sound out, so the original goes instead.
    try {
      audio = new AudioContext();
      const source = audio.createMediaElementSource(video);
      const out = audio.createMediaStreamDestination();
      source.connect(out);
      for (const track of out.stream.getAudioTracks()) stream.addTrack(track);
    } catch {
      return null;
    }
    if (audio.state !== 'running') await Promise.race([audio.resume().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 1_000))]);
    if (audio.state !== 'running') return null;
    const bits = cutBitrate(take.size, plan.takeMs);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bits, audioBitsPerSecond: 64_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
    const paint = () => {
      draw.drawImage(video, 0, 0, width, height);
      frame = requestAnimationFrame(paint);
    };
    await video.play();
    const startMs = video.currentTime * 1000;
    recorder.start(250);
    paint();
    const endMs = await new Promise<number>((resolve) => {
      const limit = setTimeout(() => resolve(video.currentTime * 1000), plan.toMs - plan.fromMs + 5_000);
      const check = () => {
        if (video.currentTime * 1000 >= plan.toMs || video.ended) {
          clearTimeout(limit);
          resolve(video.currentTime * 1000);
        } else setTimeout(check, 30);
      };
      check();
    });
    recorder.stop();
    video.pause();
    await stopped;
    const blob = new Blob(chunks, { type: recorder.mimeType || type });
    return blob.size && !hidden ? { blob, startMs, endMs } : null;
  } catch {
    return null;
  } finally {
    document.removeEventListener('visibilitychange', onVisibility);
    cancelAnimationFrame(frame);
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
    void audio?.close().catch(() => undefined);
  }
};
