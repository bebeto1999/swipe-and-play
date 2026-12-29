/**
 * "Share my run" (Swipe And Play part 6, 2026-12-09): the game origin's ROLLING RECORDER. It keeps the last 30 seconds
 * (10 on a weak phone) of a run of play in the feed's game frame, so that after a great run the player can post them (a "moment"). It is
 * hosted on its own as `/assets/sap-keep-<sha8>.js` (keep-entry.ts, built by vite.keep.config.ts) and added to a game's
 * page by the game origin (its build step for /builds/*, its /u/* function for Studio games); it is NOT part of the
 * runtime bundle nor the SDK, so every game's own files, the hosted runtimes and sap-sdk.js stay byte for byte as they
 * are live.
 *
 * Why two recorders: MediaRecorder's chunks cannot be cut at any point (only the first holds the file's header, and a
 * later one need not start on a key frame), so "the last 30 s" cannot be taken from one long recording. The keeper
 * runs TWO recorders on one captured stream, the second started `segmentMs / 2` after the first, and restarts each one
 * when it is `segmentMs` old (its chunks dropped). Past the first `windowMs` of a run, one of them always holds between
 * `windowMs` and `segmentMs` of the latest play as a whole file of its own: that is the clip. Memory is bounded by two
 * segments (on a strong phone 90 s at 1.9 Mb/s, about 21 MB; on a weak one 30 s at 0.66 Mb/s, under 3 MB); the cost is two encoders (VP8
 * first, the cheapest to encode in software; H.264 in Safari).
 *
 * What is recorded (as record-play.ts, the Studio's "Record my play"): a 2D copy of the game, at most 360 px wide in
 * the game's shape, painted at 24 fps from the rendered frames (mMiner: the engine's `frameend`; any other game: the
 * largest canvas, each animation frame; the copy is skipped on the frames in between and handed to the stream with
 * `requestFrame`), with the mMiner HUD (DOM over the canvas) painted over it every 250 ms with only pictures that keep
 * it origin-clean. The game's sound when its AudioContext is running (mMiner's master gain); a segment started while it
 * is not stays silent.
 *
 * The adaptive stop (2026-12-10; most players are on low-end Android phones): while it records, the keeper watches the
 * game's own frame times (`PaceWatch`). Below `KEEP_PACE.minFps` for `slowMs` in a row (over at least `minWindows`
 * windows: one stall, however long, never counts), or `longTasks` long tasks within `longTaskSpanMs`, it stops for the
 * rest of the page (the clip says `slow`) and posts `sap:event` `keep-slow`: the feed keeps no clips until the app starts
 * again, and that run gets no "Share my run".
 *
 * It runs only during a run of play (`sap:mode play`, until the game over's `sap:clip`), only when the feed armed it
 * (`sap:keep {on: true}`, sent only where the player's setting is on, Save data is off and the device can), and never
 * in the card's attract preview. Every message is read only from the window that framed the page (`window.parent`);
 * the answer goes to that origin. A Studio game is a creator's code on this same page, so the feed treats the clip as
 * untrusted and the server screens it anyway.
 */
import { ownPicture, recordSize } from './record-play';
import { paintHud } from './snapshots';

/**
 * Swipe And Play's `MOMENT_KEEP` (`@sap/shared/moments`; mMiner has no `@sap/shared`, so apps/studio/test/moment-keep.test.ts
 * holds the two equal).
 */
export const KEEP = { windowMs: 30_000, segmentMs: 60_000, fps: 30, maxWidth: 720, videoBps: 1_800_000, audioBps: 64_000 } as const;
/**
 * The picture by the phone (`MOMENT_KEEP_PICTURES`): `KEEP`'s own on a strong one; less on a middling one; the numbers the
 * keep had until 2026-12-15 on a weak one. The adaptive stop (`PaceWatch`) still ends the keeping when the game slows.
 */
export const KEEP_PICTURES = {
  full: { fps: KEEP.fps, maxWidth: KEEP.maxWidth, videoBps: KEEP.videoBps, segmentMs: KEEP.segmentMs },
  mid: { fps: 30, maxWidth: 540, videoBps: 1_200_000, segmentMs: KEEP.segmentMs },
  light: { fps: 24, maxWidth: 360, videoBps: 600_000, segmentMs: 20_000 },
} as const;
export type KeepPicture = { readonly fps: number; readonly maxWidth: number; readonly videoBps: number; readonly segmentMs: number };
/** `navigator.deviceMemory` (GB; Chromium only: 0.25 to 8) decides when it is there, else the cores (Safari, Firefox). */
export const KEEP_DEVICE = { fullMemoryGb: 8, midMemoryGb: 4, fullCores: 6, midCores: 4 } as const;
export function keepPicture(nav: { deviceMemory?: number; hardwareConcurrency?: number } | null | undefined): KeepPicture {
  const memory = nav?.deviceMemory;
  if (typeof memory === 'number' && memory > 0) return memory >= KEEP_DEVICE.fullMemoryGb ? KEEP_PICTURES.full : memory >= KEEP_DEVICE.midMemoryGb ? KEEP_PICTURES.mid : KEEP_PICTURES.light;
  const cores = nav?.hardwareConcurrency;
  if (typeof cores === 'number' && cores > 0) return cores >= KEEP_DEVICE.fullCores ? KEEP_PICTURES.full : cores >= KEEP_DEVICE.midCores ? KEEP_PICTURES.mid : KEEP_PICTURES.light;
  return KEEP_PICTURES.light;
}
/** The adaptive stop (`PaceWatch`). */
export const KEEP_PACE = { minFps: 50, slowMs: 3_000, windowMs: 500, minWindows: 3, gapMs: 5_000, graceMs: 1_000, longTasks: 6, longTaskSpanMs: 3_000 } as const;
/**
 * Safari draws a game's frame at an even 30 a second until a finger has touched inside it, and everywhere in Low Power Mode (2026-12-29):
 * a cap, not a struggle. There, a window of which `share` of the frames came `minMs` to `maxMs` apart is at pace (a real game has a late frame now and then).
 */
export const KEEP_CAP = { minMs: 28, maxMs: 40, share: 0.6 } as const;
export const capsFrames = (nav: { vendor?: string } | null | undefined): boolean => /^Apple/.test(nav?.vendor ?? '');
/** `@sap/shared/moments` `KEEP_SLOW_EVENT`: the `sap:event` the keeper posts when it stops for the game's pace. */
export const KEEP_SLOW_EVENT = 'keep-slow';
/** A clip shorter than this is no clip (`short`): `MOMENT_MEDIA_RULES.clip.minMs`. */
export const KEEP_MIN_MS = 2_000;
/**
 * A game's sound often starts at the first touch, just after the recorder: a recorder without sound and no older than this
 * starts again with it (2026-12-27: with 60 s recorders, a run under a minute was kept silent).
 */
export const KEEP_SOUND_MS = 10_000;
/** How often the keeper looks at its recorders' ages and repaints the HUD. */
export const KEEP_TICK_MS = 250;

/** `CLIP_PROBLEMS` of `@sap/shared/moments`. */
export type KeepProblem = 'off' | 'unsupported' | 'no-game' | 'tainted' | 'short' | 'failed' | 'slow';

/** With sound first; VP8 before VP9 (two encoders run at once: the cheaper one), WebM before MP4 (Safari: MP4 only). */
export const KEEP_TYPES_SOUND = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
export const KEEP_TYPES_SILENT = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4;codecs=avc1.42E01E', 'video/mp4'];

export function pickKeepType(supported: (type: string) => boolean, sound: boolean): string | null {
  for (const t of sound ? KEEP_TYPES_SOUND : KEEP_TYPES_SILENT) {
    try { if (supported(t)) return t; } catch { /* a browser that throws on a type: not that one */ }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// The game's pace while a run is kept (no DOM: tested in Node with fakes).
// ---------------------------------------------------------------------------------------------

/**
 * Whether the game runs too slowly while the keeper records. Frames are counted in windows of at least `windowMs`; a
 * window below `minFps` adds its length to a streak, a window at pace ends it; the streak trips at `slowMs` over at
 * least `minWindows` windows, so a single hiccup (one slow frame, one stall of a few seconds) never does. A gap of
 * `gapMs` or more is the page hidden or paused, not a pace: it starts again. Long tasks trip it at `longTasks` within
 * `longTaskSpanMs`. Nothing counts in the first `graceMs` of a run or after a resume (the recorders' own start).
 */
export class PaceWatch {
  private windowStart: number | null = null;
  private frames = 0;
  private last = 0;
  /** This window's frames that came `KEEP_CAP` apart. */
  private capFrames = 0;
  private slowFor = 0;
  private slowWindows = 0;
  private quietUntil = 0;
  private longs: number[] = [];

  /** `capped`: this browser may hold the frame at an even 30 a second (`capsFrames`). */
  constructor(private readonly capped = false) {}

  reset(now: number): void {
    this.windowStart = null;
    this.frames = 0;
    this.slowFor = 0;
    this.slowWindows = 0;
    this.longs = [];
    this.quietUntil = now + KEEP_PACE.graceMs;
  }

  /** One of the game's frames, at `now`; true when the pace has been slow long enough. */
  frame(now: number): boolean {
    if (now < this.quietUntil) return false;
    const gap = now - this.last;
    this.last = now;
    if (this.windowStart === null) {
      this.windowStart = now;
      this.frames = 0;
      this.capFrames = 0;
      return false;
    }
    if (gap >= KEEP_CAP.minMs && gap <= KEEP_CAP.maxMs) this.capFrames += 1;
    const span = now - this.windowStart;
    if (span >= KEEP_PACE.gapMs) {
      this.windowStart = now;
      this.frames = 0;
      this.capFrames = 0;
      this.slowFor = 0;
      this.slowWindows = 0;
      return false;
    }
    this.frames += 1;
    if (span < KEEP_PACE.windowMs) return false;
    if ((this.frames * 1000) / span < KEEP_PACE.minFps && !(this.capped && this.capFrames >= this.frames * KEEP_CAP.share)) {
      this.slowFor += span;
      this.slowWindows += 1;
    } else {
      this.slowFor = 0;
      this.slowWindows = 0;
    }
    this.windowStart = now;
    this.frames = 0;
    this.capFrames = 0;
    return this.slowFor >= KEEP_PACE.slowMs && this.slowWindows >= KEEP_PACE.minWindows;
  }

  /** A long task the page reported, at `now`; true at a streak. */
  longTask(now: number): boolean {
    if (now < this.quietUntil) return false;
    this.longs = this.longs.filter((at) => now - at < KEEP_PACE.longTaskSpanMs);
    this.longs.push(now);
    return this.longs.length >= KEEP_PACE.longTasks;
  }
}

// ---------------------------------------------------------------------------------------------
// The keeper: two staggered segments over an active-time clock (no DOM: tested in Node with fakes).
// ---------------------------------------------------------------------------------------------

/** One recorder's segment as the keeper drives it. */
export interface Segment {
  readonly sound: boolean;
  pause(): void;
  resume(): void;
  /** Stops it and hands over the whole file (null when it holds nothing). */
  finish(): Promise<Blob | null>;
  /** Stops it and drops what it holds. */
  drop(): void;
}

/** What the keeper records from: the game's copy as a stream; `segment()` starts one more recorder on it. */
export interface KeepSource {
  readonly width: number;
  readonly height: number;
  /** Each recorder's life on this phone (`KEEP_PICTURES`); `KEEP.segmentMs` when it does not say. */
  readonly segmentMs?: number;
  segment(): Segment | null;
  /** Whether the game's sound can be recorded now. */
  hasSound?(): boolean;
  /** Called on every tick while a run is recorded (the HUD's repaint). */
  tick?(): void;
  close(): void;
}

export type KeepAnswer =
  | { type: 'sap:clip'; id: number; clip: Blob; ms: number; width: number; height: number; sound: boolean }
  | { type: 'sap:clip'; id: number; problem: KeepProblem };

export interface KeeperOptions {
  /** Opens the source when a run starts (a problem when it cannot); `frame` is called on each of the game's frames. */
  open: (frame: (at: number) => void) => KeepSource | { problem: KeepProblem };
  now?: () => number;
  /** The keeper stopped for the game's pace (once per page). */
  onSlow?: () => void;
  /** The browser may cap the frame's pace (`capsFrames`). */
  capped?: boolean;
}

interface Running { segment: Segment; startedAt: number }

export class Keeper {
  private armed = false;
  private source: KeepSource | null = null;
  private problem: KeepProblem | null = null;
  private segments: Running[] = [];
  private activeBefore = 0;
  private since: number | null = null;
  private slowed = false;
  private readonly pace: PaceWatch;
  private readonly now: () => number;

  constructor(private readonly options: KeeperOptions) {
    this.now = options.now ?? (() => performance.now());
    this.pace = new PaceWatch(options.capped);
  }

  /** Active (not paused) ms of the run recorded so far. */
  active(): number {
    return this.activeBefore + (this.since === null ? 0 : this.now() - this.since);
  }

  get recording(): boolean {
    return this.source !== null;
  }

  get segmentCount(): number {
    return this.segments.length;
  }

  /** Stopped for the game's pace: it records nothing more in this page. */
  get slow(): boolean {
    return this.slowed;
  }

  /** One of the game's frames while a run is kept (the page's paint hook). */
  frame(at: number = this.now()): void {
    if (!this.source || this.since === null || this.slowed) return;
    if (this.pace.frame(at)) this.slowDown();
  }

  /** A long task the page reported while a run is kept. */
  longTask(at: number = this.now()): void {
    if (!this.source || this.since === null || this.slowed) return;
    if (this.pace.longTask(at)) this.slowDown();
  }

  private slowDown(): void {
    this.stop();
    this.slowed = true;
    this.problem = 'slow';
    try { this.options.onSlow?.(); } catch { /* the notice is a courtesy */ }
  }

  /** `sap:keep`: armed for the runs that follow; disarmed, anything recorded is dropped. */
  arm(on: boolean): void {
    this.armed = on;
    if (!on) this.stop();
  }

  /** `sap:mode play`, `sap:restart` and `sap:reward` in play: a run starts (again): recorded afresh when armed. */
  startRun(): void {
    this.stop();
    if (!this.armed || this.slowed) return;
    const opened = this.options.open((at) => this.frame(at));
    if ('problem' in opened) {
      this.problem = opened.problem;
      return;
    }
    this.source = opened;
    this.problem = null;
    this.activeBefore = 0;
    this.since = this.now();
    this.pace.reset(this.since);
    this.tick();
  }

  pause(): void {
    if (!this.source || this.since === null) return;
    this.activeBefore += this.now() - this.since;
    this.since = null;
    for (const s of this.segments) s.segment.pause();
  }

  resume(): void {
    if (!this.source || this.since !== null) return;
    this.since = this.now();
    this.pace.reset(this.since);
    for (const s of this.segments) s.segment.resume();
  }

  /** Every `KEEP_TICK_MS`: the first segment, the second one `segmentMs / 2` later, each restarted at `segmentMs`. */
  tick(): void {
    const source = this.source;
    if (!source || this.since === null) return;
    source.tick?.();
    const now = this.active();
    const segmentMs = source.segmentMs ?? KEEP.segmentMs;
    for (const running of this.segments) {
      const age = now - running.startedAt;
      if (age >= segmentMs || (!running.segment.sound && age <= KEEP_SOUND_MS && source.hasSound?.())) {
        running.segment.drop();
        const next = source.segment();
        if (!next) return this.fail();
        running.segment = next;
        running.startedAt = now;
      }
    }
    const first = this.segments[0];
    if (!first || (this.segments.length === 1 && now - first.startedAt >= segmentMs / 2)) {
      const next = source.segment();
      if (!next) return this.fail();
      this.segments.push({ segment: next, startedAt: now });
    }
  }

  private fail(): void {
    this.stop();
    this.problem = 'failed';
  }

  /** `sap:clip` at the game over: the older segment (the last 30 to 60 s, 10 to 20 on a weak phone) as a whole file, then the run stops. */
  async clip(id: number): Promise<KeepAnswer> {
    if (!this.armed) return { type: 'sap:clip', id, problem: 'off' };
    if (this.slowed) return { type: 'sap:clip', id, problem: 'slow' };
    const source = this.source;
    if (!source) {
      const problem = this.problem ?? 'failed';
      return { type: 'sap:clip', id, problem };
    }
    const now = this.active();
    const oldest = [...this.segments].sort((a, b) => a.startedAt - b.startedAt)[0];
    const ms = oldest ? Math.round(now - oldest.startedAt) : 0;
    const { width, height } = source;
    // The others go now; the source closes once the kept one is finished (its last frames are in it).
    for (const s of this.segments) if (s !== oldest) s.segment.drop();
    this.segments = oldest ? [oldest] : [];
    if (!oldest || ms < KEEP_MIN_MS) {
      this.stop();
      return { type: 'sap:clip', id, problem: 'short' };
    }
    let blob: Blob | null = null;
    try {
      blob = await oldest.segment.finish();
    } catch {
      blob = null;
    }
    // Play again may have started the next run while the file closed: that run's recorders are left alone.
    if (this.source === source) {
      this.segments = [];
      this.stop();
    }
    if (!blob || !blob.size) return { type: 'sap:clip', id, problem: 'failed' };
    return { type: 'sap:clip', id, clip: blob, ms, width, height, sound: oldest.segment.sound };
  }

  /** Stops recording and drops everything (`sap:mode preview`, a restart, disarming, after a clip). */
  stop(): void {
    for (const s of this.segments) s.segment.drop();
    this.segments = [];
    this.source?.close();
    this.source = null;
    this.since = null;
    this.activeBefore = 0;
  }
}

// ---------------------------------------------------------------------------------------------
// The page: the game's copy, its stream and its recorders.
// ---------------------------------------------------------------------------------------------

/** The page's window as the keeper reads it: the DOM's constructors (`MediaRecorder`, `MediaStream`) and mMiner's game. */
type KeeperWindow = Window & typeof globalThis & { mminer?: { game?: MminerGameLike | null } };

interface MminerGameLike {
  canvas?: HTMLCanvasElement;
  container?: HTMLElement;
  app?: { on(name: string, fn: () => void): void; off(name: string, fn: () => void): void };
  audio?: { ctx?: AudioContext | null; master?: AudioNode | null };
}

const readable = (c: HTMLCanvasElement): boolean => {
  try { c.getContext('2d')?.getImageData(0, 0, 1, 1); return true; } catch { return false; }
};

/** The largest canvas shown on the page (a game that is not mMiner's), or null. */
function largestCanvas(doc: Document): HTMLCanvasElement | null {
  let best: HTMLCanvasElement | null = null;
  let area = 0;
  for (const c of Array.from(doc.querySelectorAll('canvas'))) {
    const r = c.getBoundingClientRect();
    if (r.width * r.height > area) { area = r.width * r.height; best = c; }
  }
  return area > 0 ? best : null;
}

/** Opens the page's game as a keep source, or says why it cannot; `frame` hears each of the game's frames. */
export function openPageSource(win: KeeperWindow, frame?: (at: number) => void): KeepSource | { problem: KeepProblem } {
  const doc = win.document;
  if (typeof win.MediaRecorder === 'undefined' || typeof win.HTMLCanvasElement?.prototype.captureStream !== 'function') return { problem: 'unsupported' };
  const game = win.mminer?.game ?? null;
  const mm = game?.canvas && game.app ? game : null;
  const canvas = mm?.canvas ?? largestCanvas(doc);
  if (!canvas) return { problem: 'no-game' };
  const box = (mm?.container ?? canvas).getBoundingClientRect();
  const picture = keepPicture(win.navigator as Navigator & { deviceMemory?: number });
  const { width, height } = recordSize(box.width, box.height, picture.maxWidth, win.devicePixelRatio);
  const out = doc.createElement('canvas');
  out.width = width; out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) return { problem: 'unsupported' };
  ctx.fillStyle = '#14161B';
  ctx.fillRect(0, 0, width, height);

  // The mMiner HUD, as record-play.ts paints it (pictures only when they keep the layer origin-clean).
  let hud: HTMLCanvasElement | null = null;
  const repaintHud = () => {
    if (!mm?.container) return;
    const paintLayer = (images: boolean): HTMLCanvasElement => {
      const layer = doc.createElement('canvas');
      layer.width = width; layer.height = height;
      const hctx = layer.getContext('2d', { willReadFrequently: true });
      if (!hctx) return layer;
      const host = mm.container!.getBoundingClientRect();
      hctx.save();
      hctx.scale(width / Math.max(1, host.width), height / Math.max(1, host.height));
      try { paintHud(hctx, mm.container!, { image: (img) => images && ownPicture(img) }); } catch { /* the game alone */ }
      hctx.restore();
      return layer;
    };
    let layer = paintLayer(true);
    if (!readable(layer)) layer = paintLayer(false);
    hud = layer;
  };
  const draw = () => {
    try { ctx.drawImage(canvas, 0, 0, width, height); } catch { /* a lost context: the last picture stays */ }
    if (hud) ctx.drawImage(hud, 0, 0);
  };
  repaintHud();
  draw();
  if (!readable(out)) return { problem: 'tainted' };

  // The stream takes a frame when the keeper hands one over (`requestFrame`), so the copy is made at the picture's fps
  // only; a browser without it captures at that rate on its own.
  let stream: MediaStream;
  let video: MediaStreamTrack | undefined;
  let request: (() => void) | null = null;
  try {
    stream = out.captureStream(0);
    video = stream.getVideoTracks()[0];
    const track = video as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
    if (track && typeof track.requestFrame === 'function') request = () => track.requestFrame!();
    else {
      for (const t of stream.getTracks()) t.stop();
      stream = out.captureStream(picture.fps);
      video = stream.getVideoTracks()[0];
    }
  } catch {
    return { problem: 'tainted' };
  }
  if (!video) return { problem: 'unsupported' };

  // Painting: the engine's frames, or each animation frame for any other game; every frame is told to the keeper (its
  // pace), one in about 60 / fps is copied. `due` steps by the period, so the copies average the picture's fps exactly.
  const period = 1000 / picture.fps;
  const slack = period / 5;
  let due = 0;
  let closed = false;
  const paint = () => {
    const at = win.performance.now();
    frame?.(at);
    if (closed || at + slack < due) return;
    due = due + period < at ? at + period : due + period;
    draw();
    if (request) { try { request(); } catch { /* the stream is closing */ } }
  };
  let raf = 0;
  if (mm?.app) mm.app.on('frameend', paint);
  else {
    const loop = () => { paint(); raf = win.requestAnimationFrame(loop); };
    raf = win.requestAnimationFrame(loop);
  }

  // The game's sound (mMiner's master gain), tapped once its AudioContext runs; each new segment takes it then.
  let tap: { master: AudioNode; dest: MediaStreamAudioDestinationNode } | null = null;
  const sound = (): MediaStreamTrack[] => {
    if (!tap) {
      try {
        const a = mm?.audio;
        if (a?.ctx && a.master && a.ctx.state === 'running' && typeof a.ctx.createMediaStreamDestination === 'function') {
          const dest = a.ctx.createMediaStreamDestination();
          a.master.connect(dest);
          tap = { master: a.master, dest };
        }
      } catch { tap = null; }
    }
    return tap ? tap.dest.stream.getAudioTracks() : [];
  };

  return {
    width,
    height,
    segmentMs: picture.segmentMs,
    tick() {
      // The HUD every KEEP_TICK_MS (the tick).
      repaintHud();
    },
    hasSound: () => sound().length > 0,
    segment() {
      const audio = sound();
      const own = new win.MediaStream([video, ...audio]);
      const withSound = audio.length > 0;
      const mime = pickKeepType((t) => win.MediaRecorder.isTypeSupported(t), withSound);
      if (!mime) return null;
      let rec: MediaRecorder;
      try {
        rec = new win.MediaRecorder(own, { mimeType: mime, videoBitsPerSecond: picture.videoBps, ...(withSound ? { audioBitsPerSecond: KEEP.audioBps } : {}) });
      } catch {
        return null;
      }
      const chunks: Blob[] = [];
      let dropped = false;
      let finishing = false;
      rec.ondataavailable = (ev) => { if (!dropped && ev.data && ev.data.size) chunks.push(ev.data); };
      try { rec.start(1000); } catch { return null; }
      return {
        sound: withSound,
        pause() { try { if (rec.state === 'recording') rec.pause(); } catch { /* gone */ } },
        resume() { try { if (rec.state === 'paused') rec.resume(); } catch { /* gone */ } },
        finish() {
          finishing = true;
          return new Promise<Blob | null>((resolve) => {
            if (rec.state === 'inactive') { resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || mime }) : null); return; }
            rec.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType || mime }) : null);
            rec.onerror = () => resolve(null);
            try { rec.requestData(); } catch { /* not recording any more */ }
            try { rec.stop(); } catch { resolve(null); }
          });
        },
        drop() {
          // A run that starts while this file closes: the file is on its way to the player, and the recorder stops by itself.
          if (finishing) return;
          dropped = true;
          chunks.length = 0;
          try { if (rec.state !== 'inactive') rec.stop(); } catch { /* gone */ }
        },
      };
    },
    close() {
      closed = true;
      if (mm?.app) mm.app.off('frameend', paint);
      if (raf) win.cancelAnimationFrame(raf);
      if (tap) { try { tap.master.disconnect(tap.dest); } catch { /* already apart */ } }
      for (const t of stream.getTracks()) t.stop();
    },
  };
}

/**
 * Listens to the frame's host (`window.parent` only) and keeps the runs it asks for. Answers `sap:clip` to the host's
 * origin. Returns a function that stops it (tests).
 */
export function installKeeper(win: KeeperWindow, open: KeeperOptions['open'] = (frame) => openPageSource(win, frame)): () => void {
  // The host's origin, from its own messages: where the slow notice goes.
  let host: string | null = null;
  const onSlow = () => {
    if (!host) return;
    try { win.parent.postMessage({ type: 'sap:event', name: KEEP_SLOW_EVENT }, host); } catch { /* the host is gone */ }
  };
  const keeper = new Keeper({ open, onSlow, capped: capsFrames(win.navigator) });
  let mode: string | null = null;
  const timer = win.setInterval(() => keeper.tick(), KEEP_TICK_MS);
  // Long tasks, where the browser reports them (Chromium): a streak while recording stops the keeper.
  let observer: PerformanceObserver | null = null;
  try {
    const Observer = win.PerformanceObserver;
    if (typeof Observer === 'function' && Observer.supportedEntryTypes?.includes('longtask')) {
      observer = new Observer((list) => {
        for (const entry of list.getEntries()) keeper.longTask(entry.startTime);
      });
      observer.observe({ type: 'longtask' });
    }
  } catch {
    observer = null;
  }
  const onMessage = (ev: MessageEvent) => {
    if (ev.source !== win.parent || win.parent === win) return;
    const data = ev.data as { type?: unknown; on?: unknown; mode?: unknown; id?: unknown } | null;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
    try {
      switch (data.type) {
        case 'sap:keep':
          if (typeof data.on !== 'boolean') return;
          host = ev.origin && ev.origin !== 'null' ? ev.origin : '*';
          keeper.arm(data.on);
          break;
        case 'sap:mode':
          mode = typeof data.mode === 'string' ? data.mode : null;
          if (mode === 'play') keeper.startRun();
          else keeper.stop();
          break;
        case 'sap:restart':
        case 'sap:reward':
          if (mode === 'play') keeper.startRun();
          break;
        case 'sap:pause':
          keeper.pause();
          break;
        case 'sap:resume':
          keeper.resume();
          break;
        case 'sap:clip': {
          if (typeof data.id !== 'number' || !Number.isFinite(data.id)) return;
          const origin = ev.origin && ev.origin !== 'null' ? ev.origin : '*';
          const reply = (answer: KeepAnswer) => { try { win.parent.postMessage(answer, origin); } catch { /* the host is gone */ } };
          keeper.clip(data.id).then(reply, () => reply({ type: 'sap:clip', id: data.id as number, problem: 'failed' }));
          break;
        }
      }
    } catch {
      // The keeper never breaks the game: whatever went wrong, nothing is kept.
      try { keeper.stop(); } catch { /* nothing more */ }
    }
  };
  win.addEventListener('message', onMessage);
  return () => {
    win.removeEventListener('message', onMessage);
    win.clearInterval(timer);
    try { observer?.disconnect(); } catch { /* gone */ }
    keeper.stop();
  };
}
