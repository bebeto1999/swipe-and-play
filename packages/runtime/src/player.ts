import { isProgressive, type Deck } from '@sap/deck';
import { OVER_WORDS_EVENT, RECORD_RUN_EVENT, RECORD_RUN_MAX_BYTES, type InputKind, type OverWords } from '@sap/shared';
import { Demo } from './demo';
import { HOLD_MS, attachInput, type PointerInput } from './input';
import type { LightPathChoice } from './lightpass';
import { Renderer, overNews, toStage, type PackArt } from './render';
import { Recorder, type Replay } from './replay';
import { Sim } from './sim';
import { Sounds, type SoundsOptions } from './sounds';
import { HOLD_START_MS } from './stickers';
import type { SimInput } from './types';
import { TICK_HZ, TICK_MS, type HitBox, type HitTarget } from './words';
import { seedOf, utcDay } from './random';
import { parseProgress, progressAfter, runProgressOf, type ProgressStore, type RunProgress, type StoredProgress } from './progress';
import { recordable } from './verify';

/**
 * The canvas player of a deck (v2.0 step 4): the v2 twin of `@sap/engine`'s `Player`, behind the SAME bridge
 * messages (`sap:ready`, `sap:score`, `sap:over`, `sap:event first-frame`) and the same page. It owns one
 * `Sim`, runs it at fixed ticks from an accumulator (a frame of any length runs the ticks it covers, at most
 * `MAX_FRAME_MS` of them; the display interpolates by what is left), attaches the input layer (the input rule),
 * converts its CSS pixels to stage units, records the input log (`replay()`), plays the sound slots and draws
 * through the `Renderer`. Preview mode plays itself with the `Demo` thumb and loops; play mode is the thumb's.
 */
export type RuntimePlayerState = 'ready' | 'playing' | 'paused' | 'over';
export type Mode = 'preview' | 'play';

/** The messages the player sends: the same shapes as `@sap/engine`'s `GameMessage` (structural, so `bridge.send` takes them). */
export type RuntimeMessage =
  | { type: 'sap:ready'; needsVerticalInput?: boolean; rewards?: string[] }
  | { type: 'sap:score'; score: number }
  | { type: 'sap:over'; score: number; seconds: number; rewards?: string[] }
  | { type: 'sap:event'; name: string; data?: unknown };

export interface RuntimePlayerOptions {
  canvas: HTMLCanvasElement;
  deck: Deck;
  send?: (message: RuntimeMessage) => void;
  /** Sees every input the input layer produces (CSS pixels), before the playing-state gate: the page's `?debug=1` log. */
  onInput?: (event: PointerInput) => void;
  /** Sees every frame the loop runs. */
  onFrame?: (t: number) => void;
  raf?: (callback: (t: number) => void) => number;
  caf?: (handle: number) => void;
  devicePixelRatio?: number;
  loadImage?: (url: string) => Promise<HTMLImageElement | null>;
  /** An art ref to a URL (the page resolves relative URLs and screened keys); absent: relative URLs as they are. */
  resolveArt?: (ref: string) => string | null;
  muted?: boolean;
  audio?: Pick<SoundsOptions, 'createContext' | 'onPlay' | 'fetchBytes'>;
  /** Step 7: the deck's pack (its manifest and folder URL), loaded by the page; absent: stand-ins and synth blips. */
  pack?: PackArt | null;
  /** The seed to play with (absent: the deck's, or the day's for a `daily` deck: `day` read once, `new Date()` by default). */
  seed?: number;
  day?: string;
  /** Step 5: the light pass's path (`auto` by default: WebGL, else the 2D fallback; chosen once here) and its canvases' maker (tests). */
  lightPath?: LightPathChoice;
  createCanvas?: () => HTMLCanvasElement | null;
  /**
   * v2.0 step 10: a tap on a lost game's result plays it again (after `RETRY_GUARD_MS`, so a tap at the crash does not
   * skip it): the page sets it when no host is there to offer Play again (a dev URL opened on its own; the feed has its
   * end card).
   */
  retryOnTap?: boolean;
  /**
   * v2.0 step 21: where the player's progress in this game is kept (the page's: the game origin's storage, an exported game's
   * own page). A run of play of a deck that wears a progression sticker starts from it and writes it at its game over; a
   * preview never reads or writes it. Absent: no progress (the run plays as before step 21).
   */
  progress?: ProgressStore | null;
  /**
   * The fix after v2.0 step 25: the host shows the result (the feed card's result sticker; the page's `?host=card`). At game
   * over the canvas draws only its dim, not the over paper, and in a run of play the paper's words (the deck's win, step 21's
   * progress news) go to the host as `sap:event over-words` (`OverWords`) just before the record's run and `sap:over`. Absent
   * or false (Studio, Lite, the clip recorder, the dev play page, an exported game): the paper, as before.
   */
  hostResult?: boolean;
}

/** v2.0 step 10: a tap this soon after a game over is not yet a "play again". */
export const RETRY_GUARD_MS = 300;

/** A frame longer than this runs only this much simulation (a tab that was hidden does not fast-forward for ever). */
export const MAX_FRAME_MS = 100;
/** A preview pauses this long on its end before it loops. */
const PREVIEW_LOOP_MS = 1500;
const FALLBACK_SIZE = { w: 360, h: 640 };

function defaultLoadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
function defaultRaf(callback: (t: number) => void): number {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
  return setTimeout(() => callback(performance.now()), 16) as unknown as number;
}
/** The player's own clock (never the simulation's): the play-again guard. */
const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function defaultCaf(handle: number): void {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
  else clearTimeout(handle);
}

/** The gestures a deck's Control trays and card kinds need: tap and hold always (the overlays), a drag or a tilt when something uses it. */
export function inputKindsOf(deck: Deck): InputKind[] {
  const kinds = new Set<InputKind>(['tap', 'hold']);
  for (const t of deck.things) for (const c of t.control ?? []) kinds.add(c.on);
  if (deck.cards.some((c) => c.kind === 'aim')) kinds.add('hdrag');
  return [...kinds];
}

/**
 * v2.0 step 10c: how long a press waits before it is a hold: the input rule's `HOLD_MS` (350), or the shortest hold start of
 * the deck's held verbs (`HOLD_START_MS`: a held `drive` is the pedal at 130). Taps still count on release, and a touch
 * that moves vertically before the hold starts is still the feed's.
 */
export function holdMsOf(deck: Deck): number {
  let ms = HOLD_MS;
  for (const t of deck.things) for (const c of t.control ?? []) if (c.on === 'hold') ms = Math.min(ms, HOLD_START_MS[c.does] ?? HOLD_MS);
  return ms;
}

export class RuntimePlayer {
  readonly deck: Deck;
  readonly seed: number;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly send: (message: RuntimeMessage) => void;
  private readonly observe: ((event: PointerInput) => void) | null;
  private readonly observeFrame: ((t: number) => void) | null;
  private readonly raf: (callback: (t: number) => void) => number;
  private readonly caf: (handle: number) => void;
  private readonly dpr: number;
  private readonly renderer: Renderer;
  private readonly sounds: Sounds;
  private readonly detachInput: () => void;
  private readonly listeners = new Set<(state: RuntimePlayerState, player: RuntimePlayer) => void>();
  private readonly resizeObserver: ResizeObserver | null = null;
  private sim: Sim;
  private recorder: Recorder;
  /** v2.0 step 23: a run of this deck can be a record (it keeps score, not a new game every day): its replay goes to the host at its over. */
  private readonly recordable: boolean;
  private demo: Demo | null = null;
  private frame: number | null = null;
  private lastFrameAt: number | null = null;
  private acc = 0;
  private _state: RuntimePlayerState = 'ready';
  private _mode: Mode | null = null;
  private _score = 0;
  private firstFramePending = false;
  private loopWait = 0;
  private pace = 1;
  /** Ticks the player has run across restarts (the page's debug counter reads the run's own through `inspect`). */
  private ticks = 0;
  /** v2.0 step 10: a tap on the result plays again (`retryOnTap`), from this time (`performance.now`, the player's own clock). */
  private readonly retryOnTap: boolean;
  private overAt = 0;
  /** v2.0 step 10: how many times a tap on the result played again (the e2e reads it). */
  private retries = 0;
  /** v2.0 step 10c: the deck's hold start on its play cards (`holdMsOf`: 130 for a pedal, else the rule's 350). */
  private holdMs = HOLD_MS;
  /** v2.0 step 19: a `daily` deck's UTC day (read once here: its seed, and the date on its start), else an empty string. */
  readonly day: string;
  /** v2.0 step 21: the progress store (null without one, or for a deck with no progression sticker) and what this run started from. */
  private readonly progressStore: ProgressStore | null;
  private storedProgress: StoredProgress | null = null;
  /** The fix after step 25: the host shows the result (no over paper; the paper's words go to it). */
  readonly hostResult: boolean;
  private runProgress: RunProgress | undefined;

  constructor(options: RuntimePlayerOptions) {
    this.canvas = options.canvas;
    this.deck = options.deck;
    this.send = options.send ?? (() => undefined);
    this.observe = options.onInput ?? null;
    this.observeFrame = options.onFrame ?? null;
    this.raf = options.raf ?? defaultRaf;
    this.caf = options.caf ?? defaultCaf;
    this.dpr = options.devicePixelRatio ?? (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
    const day = options.day ?? utcDay(new Date());
    this.day = options.deck.daily ? day : '';
    this.seed = options.seed ?? seedOf(options.deck, day);
    const g = this.canvas.getContext('2d');
    if (!g) throw new Error('The canvas has no 2D context');
    this.g = g;
    this.resize();
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    }
    this.renderer = new Renderer({ deck: options.deck, loadImage: options.loadImage ?? defaultLoadImage, resolveArt: options.resolveArt, lightPath: options.lightPath, createCanvas: options.createCanvas, pack: options.pack ?? null, day: this.day });
    this.retryOnTap = options.retryOnTap === true;
    this.progressStore = options.progress && isProgressive(options.deck) ? options.progress : null;
    this.recordable = recordable(options.deck);
    this.renderer.overHint = this.retryOnTap ? 'Tap to play again' : null;
    this.hostResult = options.hostResult === true;
    this.renderer.overPaper = !this.hostResult;
    // v2.0 step 10: the loop follows the card's clock (a late start joins it in step; a new card or attempt starts it again).
    this.sounds = new Sounds({ muted: options.muted, ...options.audio, bank: options.pack ? { base: options.pack.base, sounds: options.pack.manifest.sounds ?? [] } : null, musicClock: () => this.sim.cardTime });
    this.sim = new Sim(options.deck, { seed: this.seed });
    this.recorder = new Recorder(this.seed);
    this.holdMs = holdMsOf(options.deck);
    this.detachInput = attachInput({ element: this.canvas, kinds: inputKindsOf(options.deck), holdMs: () => this.holdMsNow(), onInput: (event) => this.onInput(event) });
    // A deck cannot name a vertical gesture (the Control tray is the input rule's list), so never handle mode.
    this.send({ type: 'sap:ready', needsVerticalInput: false });
    this.drawFrame(0);
  }

  get state(): RuntimePlayerState {
    return this._state;
  }
  get mode(): Mode | null {
    return this._mode;
  }
  get score(): number {
    return this._score;
  }
  get sound(): Sounds {
    return this.sounds;
  }
  /** Seconds of play since the last start (the run's ticks over the tick rate). */
  get seconds(): number {
    return this.sim.tick / TICK_HZ;
  }
  get currentPace(): number {
    return this.pace;
  }

  onChange(listener: (state: RuntimePlayerState, player: RuntimePlayer) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(mode: Mode): void {
    this.stopLoop();
    if (mode === 'play') {
      this.sounds.unlock();
      this.sounds.resume();
      this.sounds.music(true);
    } else {
      this.sounds.music(false);
      this.sounds.suspend();
    }
    this._mode = mode;
    this._score = 0;
    this.acc = 0;
    this.loopWait = 0;
    this.firstFramePending = true;
    // v2.0 step 21: a run of play starts from the player's progress (read again each time: the last game over wrote it).
    this.storedProgress = mode === 'play' && this.progressStore ? parseProgress(this.progressStore.read()) : null;
    this.runProgress = mode === 'play' && this.progressStore ? runProgressOf(this.deck, this.storedProgress, this.day) : undefined;
    this.sim = new Sim(this.deck, { seed: this.seed, ...(this.runProgress ? { progress: this.runProgress } : {}) });
    this.recorder = new Recorder(this.seed, this.runProgress);
    this.demo = mode === 'preview' ? new Demo(this.seed) : null;
    this.sim.start();
    this.sim.drain();
    this.setState('playing');
    this.runLoop();
  }

  pause(): void {
    if (this._state !== 'playing') return;
    this.stopLoop();
    this.sounds.suspend();
    this.setState('paused');
  }

  resume(): void {
    if (this._state !== 'paused') return;
    if (this._mode === 'play') this.sounds.resume();
    this.setState('playing');
    this.runLoop();
  }

  restart(): void {
    this.start(this._mode ?? 'play');
  }

  setMuted(muted: boolean): void {
    this.sounds.setMuted(muted);
  }

  /** The editor's Edit mode (`sap:pace`): the run's clock at `rate` times real time (0.05 to 1). */
  setPace(rate: number): void {
    this.pace = Number.isFinite(rate) ? Math.min(1, Math.max(0.05, rate)) : 1;
  }

  /** The thing drawn at (x, y), CSS pixels of the canvas (`sap:hit`). */
  hitTest(x: number, y: number): { target: HitTarget; box: HitBox } | null {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return this.renderer.hitAt(x, y);
  }

  /** Every part the last frame drew (`sap:parts`). */
  parts(): Array<{ target: HitTarget; box: HitBox }> {
    return this.renderer.all();
  }

  /** The simulation's snapshot plus the player's own (the page's `?debug=1` hook and tests). */
  inspect(): Record<string, number | boolean | string> {
    const lights = this.renderer.lights;
    return {
      ...this.sim.inspect(),
      mode: this._mode ?? '',
      playerState: this._state,
      seed: this.seed,
      frames: this.ticks,
      logged: this.recorder.log.length,
      // Step 5: the light pass chosen at boot, its average cost a frame (ms) and the frames it drew, and whether the tier casts shadows.
      lightPath: lights.path,
      lightMs: Math.round(lights.ms * 1000) / 1000,
      lightFrames: lights.drawn,
      shadows: lights.shadows,
      // Step 7: the pack worn (its id, whether its atlases drew: none | loading | ready | failed), the sounds decoded and the loop.
      pack: this.renderer.packId,
      packArt: this.renderer.packState,
      packSounds: this.sounds.decoded,
      music: this.sounds.loopPlaying,
      // v2.0 step 10: the plays a tap on the result started (`retryOnTap`).
      retries: this.retries,
      // v2.0 step 19: a daily deck's day (its start shows the date).
      day: this.day,
      // v2.0 step 16: the things' own pictures loaded (a drawing, a library picture), ready to draw.
      pictures: this.renderer.picturesLoaded,
      // v2.0 step 21: the player keeps progress for this game (a store, a progression sticker), and the runs it kept.
      progress: this.progressStore !== null,
      progressRuns: this.storedProgress?.runs ?? 0,
      // The fix after step 25: the host shows the result (the feed card), and the frames that drew the over paper (none there).
      hostResult: this.hostResult,
      overPapers: this.renderer.overPapers,
    };
  }

  /** The run so far as a replay: its seed, its ticks and its input log. */
  replay(): Replay {
    return this.recorder.replay(this.sim.tick);
  }

  /** The run's simulation (tests). */
  get simulation(): Sim {
    return this.sim;
  }

  destroy(): void {
    this.stopLoop();
    this.detachInput();
    this.resizeObserver?.disconnect();
    this.sounds.destroy();
    this.renderer.destroy();
    this.listeners.clear();
  }

  size(): { w: number; h: number } {
    return { w: this.canvas.clientWidth || FALLBACK_SIZE.w, h: this.canvas.clientHeight || FALLBACK_SIZE.h };
  }

  private resize(): void {
    const { w, h } = this.size();
    const pw = Math.round(w * this.dpr);
    const ph = Math.round(h * this.dpr);
    if (this.canvas.width !== pw) this.canvas.width = pw;
    if (this.canvas.height !== ph) this.canvas.height = ph;
    this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private setState(state: RuntimePlayerState): void {
    if (this._state === state) return;
    this._state = state;
    for (const listener of this.listeners) listener(state, this);
  }

  private onInput(event: PointerInput): void {
    this.observe?.(event);
    if (this._state === 'over' && this._mode === 'play' && this.retryOnTap && event.kind === 'tap' && nowMs() - this.overAt >= RETRY_GUARD_MS) {
      this.retries += 1;
      this.restart();
      return;
    }
    if (this._state !== 'playing' || this._mode !== 'play') return;
    this.queue(this.toSim(event));
  }

  /**
   * v2.0 step 10c: the hold time of the press going down now: the deck's own start (`holdMs`) while a card of play runs (a
   * Run, Arena or Aim card); the input rule's 350 on a card whose overlay reads taps (Dress, Ask, Tell, Beat: the garage's
   * chips) and on the result, so a slow tap there is still a tap.
   */
  private holdMsNow(): number {
    if (this._state !== 'playing') return HOLD_MS;
    const kind = this.sim.card.kind;
    return kind === 'run' || kind === 'arena' || kind === 'aim' ? this.holdMs : HOLD_MS;
  }

  /** CSS pixels to stage units through the letterbox (v2.0 step 10c: and an Aim card's frame, the view it is drawn at). */
  private toSim(event: PointerInput): SimInput {
    const t = this.renderer.input;
    const p = toStage(t, event.x, event.y);
    switch (event.kind) {
      case 'tap':
        return { kind: 'tap', x: p.x, y: p.y };
      case 'hold':
        return { kind: 'hold', phase: event.phase, x: p.x, y: p.y, ms: event.ms };
      case 'hdrag':
        return { kind: 'hdrag', phase: event.phase, x: p.x, y: p.y, dx: event.dx / t.scale, total: event.total / t.scale };
      case 'tilt':
        return { kind: 'tilt', x: event.x, y: event.y };
      default:
        return event;
    }
  }

  private queue(input: SimInput): void {
    this.recorder.add(this.sim.tick + 1, input);
    this.sim.input(input);
  }

  private runLoop(): void {
    if (this.frame !== null) return;
    this.lastFrameAt = null;
    this.frame = this.raf(this.tick);
  }

  private stopLoop(): void {
    if (this.frame !== null) this.caf(this.frame);
    this.frame = null;
    this.lastFrameAt = null;
  }

  private readonly tick = (t: number): void => {
    this.frame = null;
    if (this._state !== 'playing') return;
    const real = this.lastFrameAt === null ? 0 : Math.min(MAX_FRAME_MS, Math.max(0, t - this.lastFrameAt));
    this.lastFrameAt = t;
    if (this.loopWait > 0) {
      this.loopWait -= real;
      if (this.loopWait <= 0) this.start('preview');
      else this.frame = this.raf(this.tick);
      return;
    }
    this.acc += this.pace === 1 ? real : real * this.pace;
    let stepped = false;
    // A hair of slack: 150 ms is nine ticks, not 8.9999 of them.
    while (this.acc + 1e-6 >= TICK_MS && this.sim.state === 'playing') {
      this.acc -= TICK_MS;
      if (this.demo) this.demo.tick(this.sim, this.sim.tick + 1, (input) => this.queue(input));
      this.sim.step();
      this.ticks += 1;
      stepped = true;
      this.handleEvents();
      if (this._state !== 'playing') break;
    }
    if (this.sim.state !== 'playing') this.acc = 0;
    this.drawFrame(stepped ? this.acc / TICK_MS : 0);
    this.observeFrame?.(t);
    if (this.firstFramePending) {
      this.firstFramePending = false;
      this.send({ type: 'sap:event', name: 'first-frame', data: { mode: this._mode } });
    }
    if (this._state === 'playing') this.frame = this.raf(this.tick);
  };

  private drawFrame(alpha: number): void {
    const { w, h } = this.size();
    this.renderer.draw(this.g, this.sim.snapshot(), alpha, w, h);
  }

  private handleEvents(): void {
    for (const e of this.sim.drain()) {
      switch (e.kind) {
        case 'sound':
          if (this._mode === 'play') this.sounds.play(e.slot);
          break;
        case 'score':
          this._score = e.score;
          if (this._mode === 'play') this.send({ type: 'sap:score', score: e.score });
          break;
        case 'over':
          this.onOver(e.score);
          break;
        case 'card':
          if (this._mode === 'play') {
            this.send({ type: 'sap:event', name: 'card', data: { id: e.id, index: e.index, kind: e.cardKind } });
            // v2.0 step 10: a new card (a retried attempt too) starts the loop again, in step with its clock.
            this.sounds.restartMusic();
          }
          break;
        case 'retry':
          if (this._mode === 'play') this.send({ type: 'sap:event', name: 'retry', data: { attempt: e.attempt } });
          break;
        case 'music':
          if (this._mode === 'play') this.send({ type: 'sap:event', name: 'music', data: { to: e.to } });
          break;
        default:
          break;
      }
    }
  }

  private onOver(score: number): void {
    this._score = score;
    if (this._mode === 'preview') {
      // A preview loops: a short pause on the end card, then again from the start, without telling the host.
      this.loopWait = PREVIEW_LOOP_MS;
      return;
    }
    this.stopLoop();
    this.sounds.music(false);
    this.sounds.play('over');
    // v2.0 step 21: the run's progress kept (the bests, the level reached, the furthest card) before the host hears the end.
    if (this.progressStore && this.runProgress) {
      try {
        this.progressStore.write(progressAfter(this.deck, this.storedProgress, this.sim.runEnd(), this.day));
      } catch (error) {
        console.warn(`The progress of "${this.deck.id}" could not be kept (${error instanceof Error ? error.message : String(error)}).`);
      }
    }
    this.overAt = nowMs();
    this.setState('over');
    // The fix after step 25: a card host shows the result, so the paper's words (the deck's verdict, the progress news) go to it.
    if (this.hostResult) {
      const snap = this.sim.snapshot();
      const words: OverWords = { won: snap.over?.won === true, lines: overNews(snap) };
      this.send({ type: 'sap:event', name: OVER_WORDS_EVENT, data: words });
    }
    // v2.0 step 23: a finished run of a game that can keep a record goes to the host BEFORE its over (the record's claim
    // carries it; the server replays it): the seed, the ticks and the input log, at most `RECORD_RUN_MAX_BYTES` of JSON.
    if (this.recordable) {
      const run = this.replay();
      if (JSON.stringify(run).length <= RECORD_RUN_MAX_BYTES) this.send({ type: 'sap:event', name: RECORD_RUN_EVENT, data: run });
    }
    this.send({ type: 'sap:over', score, seconds: Math.round((this.sim.tick / TICK_HZ) * 10) / 10 });
  }
}
