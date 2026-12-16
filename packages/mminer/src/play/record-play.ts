/**
 * "Record my play" (the preview editor, part 5a, 2026-12-09): records the play test while the creator plays, so the
 * preview editor has gameplay to show. It runs in the play frame's page (play-frame/play.ts), the one place where a
 * studio game runs; it is NOT part of the runtime bundle (src/runtime/standalone.ts never imports it), so exported
 * games and hosted engines stay byte for byte as they were.
 *
 * What is recorded: a 2D canvas the size of the frame (at most RECORD_MAX_WIDTH wide, the frame's own portrait
 * shape), painted on every rendered frame with the game's WebGL canvas, and with the HUD (texts, buttons, bars: DOM
 * over the canvas) painted over it RECORD_HUD_MS apart (snapshots.ts paintHud). captureStream at RECORD_FPS and
 * MediaRecorder: WebM VP9 or VP8 where the browser has it, MP4 (H.264) in Safari, RECORD_VIDEO_BPS, at most
 * RECORD_MAX_MS and RECORD_MAX_BYTES.
 *
 * Origin-clean: the WebGL canvas cannot be tainted (WebGL refuses a picture it may not read). HUD pictures are drawn
 * only when they come from this page (data: and blob: URLs, which is how the studio hands a game its own files) or
 * were loaded with CORS; any other one is left out of the recording (it still shows in the game). Before the first
 * frame and after each HUD paint the canvas is read back (getImageData): a HUD layer that would taint is dropped.
 *
 * Sound: the engine sends every sound through one AudioContext's master gain (runtime/audio.ts); when that context is
 * running as the recording starts, a MediaStreamAudioDestinationNode taps it and the take has the game's sound.
 * Otherwise (no sound played yet, or the browser kept the context asleep) the take is silent: a silent track is never
 * added, as some recorders hold the video back while an audio track gives nothing.
 */
import type { Game } from '../runtime/game';
import type { RecordProblem } from '../runtime/bridge';
import { paintHud } from './snapshots';

export const RECORD_MAX_MS = 60_000;
export const RECORD_FPS = 30;
/** Picture quality (2026-12-15): 3 Mb/s at up to 720 px wide (it was 1.2 Mb/s at up to 480). */
export const RECORD_VIDEO_BPS = 3_000_000;
export const RECORD_AUDIO_BPS = 64_000;
/** Swipe & Play's PREVIEW_MEDIA_RULES.game.maxBytes (@sap/shared/preview; apps/studio/test/preview-record.test.ts holds them equal). */
export const RECORD_MAX_BYTES = 24 * 1024 * 1024;
export const RECORD_MAX_WIDTH = 720;
export const RECORD_HUD_MS = 200;

/** With sound first, VP9 before VP8, WebM before MP4 (Safari records MP4 only). */
export const RECORD_TYPES_SOUND = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
export const RECORD_TYPES_SILENT = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1.42E01E', 'video/mp4'];

/** The recorder's type: the first the browser takes, or null when it records none of them. */
export function pickRecordType(supported: (type: string) => boolean, sound: boolean): string | null {
  for (const t of sound ? RECORD_TYPES_SOUND : RECORD_TYPES_SILENT) {
    try { if (supported(t)) return t; } catch { /* a browser that throws on a type: not that one */ }
  }
  return null;
}

/**
 * The recording's size: the frame's shape, at most `maxWidth` wide, both sides even (video encoders want that). `dpr`:
 * the screen's device pixels per CSS pixel. The game draws at device pixels, so the recording takes them too, up to
 * `maxWidth` (until 2026-12-15 it stopped at the CSS width: a 390 px wide phone recorded 390 px however sharp its screen).
 */
export function recordSize(cssWidth: number, cssHeight: number, maxWidth = RECORD_MAX_WIDTH, dpr = 1): { width: number; height: number } {
  const w = Math.max(2, cssWidth || 390), h = Math.max(2, cssHeight || 844);
  const width = Math.min(maxWidth, Math.round(w * (Number.isFinite(dpr) && dpr > 1 ? dpr : 1)));
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(width), height: even((width * h) / w) };
}

/** A HUD picture that keeps the canvas origin-clean: from this page (data:, blob:) or loaded with CORS. */
export function ownPicture(img: Pick<HTMLImageElement, 'currentSrc' | 'src' | 'crossOrigin'>): boolean {
  const src = img.currentSrc || img.src || '';
  return /^(data|blob):/i.test(src) || img.crossOrigin === 'anonymous' || img.crossOrigin === 'use-credentials';
}

/** Whether a canvas can still be read (an origin-clean one). */
function readable(c: HTMLCanvasElement): boolean {
  try { c.getContext('2d')?.getImageData(0, 0, 1, 1); return true; } catch { return false; }
}

export interface Take { blob: Blob; mime: string; ms: number; width: number; height: number; sound: boolean }

export interface RecordOptions {
  maxMs?: number;
  /** The take (null when it failed, with why). */
  onDone: (take: Take | null, problem?: RecordProblem) => void;
  /** Stops when this says the game is gone (a new load or a stop). */
  stillPlaying?: () => boolean;
}

/** Starts recording the game; `stop()` ends the take early. A problem comes back at once when it cannot start. */
export function startRecording(game: Game, opts: RecordOptions): { stop: () => void } | { problem: RecordProblem } {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return { problem: 'unsupported' };
  if (!game?.canvas || !game.app) return { problem: 'no-game' };
  const box = game.canvas.getBoundingClientRect();
  const { width, height } = recordSize(box.width, box.height, RECORD_MAX_WIDTH, typeof window === 'undefined' ? 1 : window.devicePixelRatio);
  const out = document.createElement('canvas');
  out.width = width; out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) return { problem: 'unsupported' };
  ctx.fillStyle = '#14161B';
  ctx.fillRect(0, 0, width, height);

  let hud = document.createElement('canvas');
  hud.width = width; hud.height = height;
  const paintLayer = (images: boolean) => {
    // Read back after each paint (the taint guard): kept on the CPU so the reads do not stall the game's GPU.
    const hctx = hud.getContext('2d', { willReadFrequently: true });
    if (!hctx) return;
    hctx.clearRect(0, 0, width, height);
    const host = game.container.getBoundingClientRect();
    hctx.save();
    hctx.scale(width / Math.max(1, host.width), height / Math.max(1, host.height));
    try { paintHud(hctx, game.container, { image: (img) => images && ownPicture(img) }); } catch { /* a HUD that cannot be painted: the game alone */ }
    hctx.restore();
  };
  const repaintHud = () => {
    paintLayer(true);
    if (!readable(hud)) {
      // A picture tainted the layer after all: a fresh layer without pictures.
      hud = document.createElement('canvas');
      hud.width = width; hud.height = height;
      paintLayer(false);
    }
  };
  const paint = () => {
    try { ctx.drawImage(game.canvas, 0, 0, width, height); } catch { /* a lost context: the last picture stays */ }
    ctx.drawImage(hud, 0, 0);
  };
  repaintHud();
  paint();
  if (!readable(out)) return { problem: 'tainted' };

  // The game's sound, when its AudioContext is running.
  let tap: { master: AudioNode; dest: MediaStreamAudioDestinationNode } | null = null;
  try {
    const a = game.audio;
    if (a.ctx && a.master && a.ctx.state === 'running' && typeof a.ctx.createMediaStreamDestination === 'function') {
      const dest = a.ctx.createMediaStreamDestination();
      a.master.connect(dest);
      tap = { master: a.master, dest };
    }
  } catch { tap = null; }

  let stream: MediaStream;
  try { stream = out.captureStream(RECORD_FPS); } catch { return { problem: 'tainted' }; }
  const audioTracks = tap ? tap.dest.stream.getAudioTracks() : [];
  for (const t of audioTracks) stream.addTrack(t);
  const sound = audioTracks.length > 0;
  const mime = pickRecordType((t) => MediaRecorder.isTypeSupported(t), sound);
  if (!mime) { for (const t of stream.getTracks()) t.stop(); return { problem: 'unsupported' }; }

  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: RECORD_VIDEO_BPS, ...(sound ? { audioBitsPerSecond: RECORD_AUDIO_BPS } : {}) });
  } catch {
    for (const t of stream.getTracks()) t.stop();
    return { problem: 'unsupported' };
  }

  const chunks: Blob[] = [];
  let bytes = 0;
  let started = 0;
  let ended = 0;
  let done = false;
  const maxMs = Math.min(RECORD_MAX_MS, Math.max(1000, opts.maxMs ?? RECORD_MAX_MS));
  const cleanUp = () => {
    game.app.off('frameend', paint);
    clearInterval(hudTimer);
    clearTimeout(limit);
    if (tap) { try { tap.master.disconnect(tap.dest); } catch { /* already apart */ } }
    for (const t of stream.getTracks()) t.stop();
  };
  const stop = () => {
    if (rec.state === 'inactive') return;
    ended = performance.now();
    try { rec.requestData(); } catch { /* not recording any more */ }
    rec.stop();
  };
  rec.ondataavailable = (ev) => {
    if (!ev.data || !ev.data.size) return;
    chunks.push(ev.data);
    bytes += ev.data.size;
    if (bytes >= RECORD_MAX_BYTES * 0.97) stop();
  };
  rec.onstop = () => {
    if (done) return;
    done = true;
    cleanUp();
    const ms = Math.round((ended || performance.now()) - started);
    const blob = new Blob(chunks, { type: rec.mimeType || mime });
    if (!blob.size || ms < 300) { opts.onDone(null, 'failed'); return; }
    opts.onDone({ blob, mime: blob.type || mime, ms: Math.min(ms, RECORD_MAX_MS), width, height, sound });
  };
  rec.onerror = () => {
    if (done) return;
    done = true;
    cleanUp();
    opts.onDone(null, 'failed');
  };

  game.app.on('frameend', paint);
  const hudTimer = setInterval(() => {
    if (opts.stillPlaying && !opts.stillPlaying()) { stop(); return; }
    repaintHud();
  }, RECORD_HUD_MS);
  const limit = setTimeout(stop, maxMs);
  started = performance.now();
  rec.start(1000);
  return { stop };
}
