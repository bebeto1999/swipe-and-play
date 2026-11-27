import type { Game, TemplateManifest } from '@sap/templates';
import { SoundBank, type SoundBankOptions } from './audio';
import { PACE_MIN, type GameMessage, type HitBox, type HitTarget, type Mode, type RewardKind } from './bridge';
import { OVER_WORDS_EVENT, type OverWords } from '@sap/shared';
import { crispImage } from './crisp';
import { attachInput } from './input';
import type { GameInput, Template, TemplateContext, TemplateInstance } from './template';
import { TITLE_CARD_SECONDS } from './templates/shared';

export type PlayerState = 'ready' | 'playing' | 'paused' | 'over';

export interface PlayerOptions {
  canvas: HTMLCanvasElement;
  game: Game;
  manifest: TemplateManifest;
  template: Template;
  /** Where game messages go, normally `bridge.send`. */
  send?: (message: GameMessage) => void;
  /**
   * Sees every input the input layer produces for this game, before the playing-state gate
   * (the game itself only hears inputs while playing in play mode). For the editor's input
   * display and the player page's `?debug=1` hook; never needed to run a game.
   */
  onInput?: (event: GameInput) => void;
  /**
   * Sees every frame the loop runs (the frame's timestamp). For the player page's `?debug=1`
   * tick counter, which the feed's e2e reads to prove a held frame never runs; never needed to
   * run a game.
   */
  onFrame?: (t: number) => void;
  /** Frame scheduling, injectable for tests. */
  raf?: (callback: (t: number) => void) => number;
  caf?: (handle: number) => void;
  devicePixelRatio?: number;
  /** Image loading, injectable for tests; the default uses an <img>. */
  loadImage?: (url: string) => Promise<HTMLImageElement | null>;
  /** Starts with sound off (the player page's `?sound=off`); `setMuted` changes it later. */
  muted?: boolean;
  /** Audio, injectable for tests: the context maker, the file loader, the gesture target and a debug hook. */
  audio?: Pick<SoundBankOptions, 'createContext' | 'load' | 'gestureTarget' | 'onPlay' | 'volume'>;
  /**
   * The fix after v2.0 step 25: the host shows the result (the feed card; the page's `?host=card`): the template draws no
   * game-over toast (`TemplateContext.hostResult`), and a run of play's end sends `sap:event over-words` (`OverWords`: the
   * template's win, no progress lines) just before `sap:over`. Absent: the toast, as before.
   */
  hostResult?: boolean;
}

/** Seconds between the last effect and the game-over sting, so a crash and the sting do not pile up. */
export const OVER_STING_DELAY = 0.25;
/** The sound slot every template may fill with its game-over sting; the Player plays it. */
export const OVER_SOUND_SLOT = 'over';

const MAX_DT = 0.05;
/** v1.2 step 4: a seek fast-forwards the run in steps of this many seconds (no frame drawn), up to `SEEK_MAX_SECONDS`. */
export const SEEK_DT = 1 / 30;
export const SEEK_MAX_SECONDS = 600;
/** v1.2 step 4: how a sound slot's other look is keyed (`loader.ts` `RULE_SOUND_JOIN`). */
const LOOK_JOIN = '@';
const FALLBACK_SIZE = { w: 360, h: 640 };

function defaultLoadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // v1.2 step 6: a drawing (pixel art) is scaled up nearest-neighbour once, so it stays crisp at any size.
    img.onload = () => resolve(crispImage(img, url));
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function defaultRaf(callback: (t: number) => void): number {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
  return setTimeout(() => callback(performance.now()), 16) as unknown as number;
}

function defaultCaf(handle: number): void {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
  else clearTimeout(handle);
}

/**
 * One canvas player for every engine game. It validates nothing (the loader did), builds the
 * template's context, forwards only the manifest's inputs, runs the frame loop and reports
 * ready, score and over through `send`. Preview mode plays itself and restarts when it ends.
 */
export class Player {
  readonly game: Game;
  readonly manifest: TemplateManifest;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly send: (message: GameMessage) => void;
  private readonly observe: ((event: GameInput) => void) | null;
  private readonly observeFrame: ((t: number) => void) | null;
  private readonly raf: (callback: (t: number) => void) => number;
  private readonly caf: (handle: number) => void;
  private readonly dpr: number;
  private readonly instance: TemplateInstance;
  private readonly detachInput: () => void;
  private readonly listeners = new Set<(state: PlayerState, player: Player) => void>();
  private readonly images = new Map<string, Promise<HTMLImageElement | null>>();
  private readonly sounds: SoundBank;
  /** v1.2 step 4: the bank key a slot plays under now (its sound style's look when a card chose one). */
  private readonly soundKey: (slot: string) => string;
  private readonly resizeObserver: ResizeObserver | null = null;
  private frame: number | null = null;
  private lastFrameAt: number | null = null;
  private elapsed = 0;
  private _state: PlayerState = 'ready';
  private _mode: Mode | null = null;
  private _score = 0;
  /** True from `start()` until the first frame of that run has been drawn and announced. */
  private firstFramePending = false;
  /** The run opens on the title card: a run the host started, not a preview's silent loop (step 22). */
  private introOn = true;
  /** The fix after v2.0 step 25: the host shows the result (no end toast; the win goes to it as `over-words`). */
  readonly hostResult: boolean;
  /** What the template can grant for a rewarded ad (step 34), declared in `sap:ready`. */
  private readonly declaredRewards: RewardKind[];
  /** v1.2 step 4: a seek is fast-forwarding (nothing is sent or heard), where a preview loops back to, the sound look a card chose. */
  private seeking = false;
  private loopFrom = 0;
  private soundLook = '';
  /** v1.2 step 5: the run's clock against real time (the editor's Edit mode slows it; 1 everywhere else). */
  private pace = 1;

  constructor(options: PlayerOptions) {
    this.canvas = options.canvas;
    this.game = options.game;
    this.manifest = options.manifest;
    this.send = options.send ?? (() => undefined);
    this.hostResult = options.hostResult === true;
    this.observe = options.onInput ?? null;
    this.observeFrame = options.onFrame ?? null;
    this.raf = options.raf ?? defaultRaf;
    this.caf = options.caf ?? defaultCaf;
    this.dpr = options.devicePixelRatio ?? (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
    const loadImage = options.loadImage ?? defaultLoadImage;

    const g = this.canvas.getContext('2d');
    if (!g) throw new Error('The canvas has no 2D context');
    this.g = g;
    this.resize();
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    }

    const { game, manifest } = this;
    const soundUrls: Record<string, string> = {};
    for (const slot of manifest.assetSlots) {
      const url = game.assets[slot.id];
      if (slot.kind === 'sound' && url) soundUrls[slot.id] = url;
    }
    // v1.2 step 4: a sound style card's other looks (`<slot>@<look>`, added by the loader).
    for (const [key, url] of Object.entries(game.assets)) {
      const [slot] = key.split(LOOK_JOIN);
      if (key.includes(LOOK_JOIN) && url && slot && soundUrls[slot] !== undefined) soundUrls[key] = url;
    }
    this.soundKey = (slot: string) => (this.soundLook && soundUrls[`${slot}${LOOK_JOIN}${this.soundLook}`] !== undefined ? `${slot}${LOOK_JOIN}${this.soundLook}` : slot);
    this.sounds = new SoundBank({ urls: soundUrls, muted: options.muted, ...options.audio });
    const ctx: TemplateContext = {
      canvas: this.canvas,
      g,
      size: () => this.size(),
      game,
      manifest,
      num: (id) => {
        const v = game.params[id];
        return typeof v === 'number' ? v : 0;
      },
      bool: (id) => game.params[id] === true,
      choice: (id) => {
        const v = game.params[id];
        return typeof v === 'string' ? v : '';
      },
      text: (id) => game.texts[id] ?? '',
      emit: {
        score: (score) => this.onScore(score),
        over: (score, how) => this.onOver(score, how?.won === true),
        event: (name, data) => {
          if (!this.seeking) this.send({ type: 'sap:event', name, data });
        },
      },
      assets: {
        image: (slot) => {
          const url = game.assets[slot];
          if (!url) return Promise.resolve(null);
          let pending = this.images.get(slot);
          if (!pending) {
            pending = loadImage(url);
            this.images.set(slot, pending);
          }
          return pending;
        },
      },
      sound: {
        play: (slot, opts) => this.playSound(slot, opts?.delay ?? 0),
        style: (look) => {
          this.soundLook = look;
        },
      },
      intro: () => this.introOn,
      hostResult: this.hostResult,
    };
    this.instance = options.template.create(ctx);
    this.declaredRewards = [...new Set(options.template.rewards ?? [])];
    this.detachInput = attachInput({ element: this.canvas, kinds: manifest.inputs, onInput: (event) => this.onInput(event) });
    // Engine games never need vertical input: the manifest cannot even ask for it. The game JSON's
    // `handleMode` (step 13) is forwarded all the same, so a stand-in for a licensed game can put
    // the feed into handle mode end to end; it changes nothing in the input layer. Step 34: a template
    // that can grant a reward for a rewarded ad says so (`rewards`), so the host may offer it at game over.
    const rewards = this.declaredRewards.length ? { rewards: [...this.declaredRewards] } : {};
    this.send({ type: 'sap:ready', needsVerticalInput: game.handleMode === true, ...rewards });
  }

  get state(): PlayerState {
    return this._state;
  }
  get mode(): Mode | null {
    return this._mode;
  }
  get score(): number {
    return this._score;
  }
  /** The game's sound: `locked` until the first play start, then `on` or `muted` (`unsupported` without Web Audio). */
  get sound(): SoundBank {
    return this.sounds;
  }
  /** Seconds of play since the last start, pauses excluded. */
  get seconds(): number {
    return this.elapsed;
  }

  onChange(listener: (state: PlayerState, player: Player) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(mode: Mode): void {
    this.stopLoop();
    // Sound starts with the first play start (the host sends it on the Play tap); a preview is silent
    // and cuts whatever a run left ringing.
    if (mode === 'play') this.sounds.unlock();
    else this.sounds.suspend();
    this._mode = mode;
    this._score = 0;
    this.elapsed = 0;
    this.firstFramePending = true;
    this.introOn = true;
    this.loopFrom = 0;
    this.soundLook = '';
    this.instance.start(mode);
    this.setState('playing');
    this.runLoop();
  }

  /**
   * v1.2 step 4, the editor's scrubbing preview and "play from here" (`sap:seek`): the run from its start to
   * `seconds`, fast-forwarded in fixed steps of `SEEK_DT` with the demo player at the controls and nothing
   * ending it (`TemplateInstance.ghost`), no frame drawn, nothing sent or heard; then it goes on from there in
   * `mode`: a preview keeps playing itself (and loops back to `seconds`, not to the start), a play run is the
   * player's from that point (`handOver`). Deterministic: the same game and seconds reach the same state.
   */
  seek(seconds: number, mode: Mode): void {
    const target = Math.min(SEEK_MAX_SECONDS, Math.max(0, Number.isFinite(seconds) ? seconds : 0));
    this.stopLoop();
    if (mode === 'play') this.sounds.unlock();
    else this.sounds.suspend();
    this._mode = mode;
    this.loopFrom = mode === 'preview' ? target : 0;
    this.fastForward(target, mode);
    this.setState('playing');
    this.runLoop();
  }

  private fastForward(target: number, mode: Mode): void {
    this._score = 0;
    this.elapsed = 0;
    this.soundLook = '';
    this.firstFramePending = true;
    // Past the start there is no title card (it belongs to a run's first seconds).
    this.introOn = target <= 0;
    this.instance.start(target > 0 ? 'preview' : mode);
    if (target <= 0) return;
    this.seeking = true;
    const instance = this.instance;
    instance.ghost?.(true);
    while (this.elapsed < target - 1e-9) {
      const dt = Math.min(SEEK_DT, target - this.elapsed);
      this.elapsed += dt;
      if (instance.step) instance.step(dt, this.elapsed);
      else instance.tick(dt, this.elapsed);
    }
    instance.ghost?.(false);
    this.seeking = false;
    if (mode === 'play') instance.handOver?.();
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

  /** Sound off or on again (a mute toggle's hook); kept across restarts. */
  setMuted(muted: boolean): void {
    this.sounds.setMuted(muted);
  }

  restart(): void {
    this.start(this._mode ?? 'play');
  }

  /**
   * Step 34, the ad hook (`sap:reward`): grants a reward the player watched a rewarded ad for. Only at a
   * game over in play mode, only one the template declared and its instance takes (`continue`: the run
   * goes on where it ended, score and clock kept, no title card). The run is playing again and says so
   * with `sap:event reward {reward}`; its next end is a new `sap:over`. Returns whether it was granted.
   */
  reward(kind: RewardKind): boolean {
    if (this._state !== 'over' || this._mode !== 'play' || !this.declaredRewards.includes(kind)) return false;
    if (this.instance.reward?.(kind) !== true) return false;
    this.sounds.resume();
    this.setState('playing');
    this.runLoop();
    this.send({ type: 'sap:event', name: 'reward', data: { reward: kind } });
    return true;
  }

  /**
   * v1.2 step 5, the editor's Edit mode (`sap:pace`): the run's clock goes at `rate` times real time (`PACE_MIN` to
   * 1), so a creator can tap what moves. 1, the default, is every game as always (the frame's time is not even
   * multiplied then). Kept across restarts.
   */
  setPace(rate: number): void {
    this.pace = Number.isFinite(rate) ? Math.min(1, Math.max(PACE_MIN, rate)) : 1;
  }

  get currentPace(): number {
    return this.pace;
  }

  /**
   * v1.2 step 5, the editor's tap to edit (`sap:hit`): the manifest's part the last frame drew at (`x`, `y`),
   * with its box, or null (nothing there, or a template without a hit test). Changes nothing in the run.
   */
  hitTest(x: number, y: number): { target: HitTarget; box: HitBox } | null {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return this.instance.hitTest?.(x, y) ?? null;
  }

  /**
   * v2.0 step 2 (`credit0`), the editor's callouts (`sap:parts`): every part the last frame drew, with its box (a
   * template without the record answers none). Reads the frame's state only: nothing in the run changes.
   */
  parts(): Array<{ target: HitTarget; box: HitBox }> {
    return this.instance.parts?.() ?? [];
  }

  /** The template's own snapshot (`TemplateInstance.inspect`), for tests and the player page's debug hook. */
  inspect(): Record<string, number | boolean | string> {
    return this.instance.inspect?.() ?? {};
  }

  destroy(): void {
    this.stopLoop();
    this.detachInput();
    this.resizeObserver?.disconnect();
    this.sounds.destroy();
    this.instance.destroy?.();
    this.listeners.clear();
  }

  size(): { w: number; h: number } {
    const w = this.canvas.clientWidth || FALLBACK_SIZE.w;
    const h = this.canvas.clientHeight || FALLBACK_SIZE.h;
    return { w, h };
  }

  private resize(): void {
    const { w, h } = this.size();
    const pw = Math.round(w * this.dpr);
    const ph = Math.round(h * this.dpr);
    if (this.canvas.width !== pw) this.canvas.width = pw;
    if (this.canvas.height !== ph) this.canvas.height = ph;
    this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private setState(state: PlayerState): void {
    if (this._state === state) return;
    this._state = state;
    for (const listener of this.listeners) listener(state, this);
  }

  private onInput(event: GameInput): void {
    this.observe?.(event);
    if (this._state !== 'playing' || this._mode !== 'play') return;
    this.instance.input?.(event);
  }

  /** A template's sound request: heard only while a play-mode run is going. */
  private playSound(slot: string, delay: number): void {
    if (this.seeking || this._state !== 'playing' || this._mode !== 'play') return;
    this.sounds.play(this.soundKey(slot), delay);
  }

  private onScore(score: number): void {
    if (this.seeking) {
      this._score = score;
      return;
    }
    if (this._state !== 'playing') return;
    this._score = score;
    if (this._mode === 'play') this.send({ type: 'sap:score', score });
  }

  private onOver(score: number, won = false): void {
    if (this.seeking || this._state !== 'playing') return;
    this._score = score;
    if (this._mode === 'preview') {
      // A preview loops: start again without telling the host, and without the title card (step 22:
      // it showed when the preview started; on every loop it would cover the game every few seconds).
      this.introOn = false;
      // v1.2 step 4: a preview the editor scrubbed to a point loops back to that point.
      if (this.loopFrom > 0) {
        this.fastForward(this.loopFrom, 'preview');
        this.firstFramePending = false;
        return;
      }
      this.instance.start('preview');
      this.elapsed = 0;
      return;
    }
    this.stopLoop();
    this.sounds.play(this.soundKey(OVER_SOUND_SLOT), OVER_STING_DELAY);
    this.setState('over');
    // The fix after v2.0 step 25: a card host shows the result: the template's win goes to it (the toast is not drawn there).
    if (this.hostResult) {
      const words: OverWords = { won, lines: [] };
      this.send({ type: 'sap:event', name: OVER_WORDS_EVENT, data: words });
    }
    // Step 34: a template with rewards says which this game over can still take (none after a finish).
    const rewards = this.declaredRewards.length ? { rewards: (this.instance.rewards?.() ?? this.declaredRewards).filter((kind) => this.declaredRewards.includes(kind)) } : {};
    this.send({ type: 'sap:over', score, seconds: Math.round(this.elapsed * 10) / 10, ...rewards });
  }

  /**
   * Every run of an engine template opens on its title card (`titleCard`) for `TITLE_CARD_SECONDS`:
   * `sap:event intro {mode, seconds}` says so on the run's first frame (a preview's silent loop shows
   * none). Hosts may ignore it; the clip recorder (step 22) cuts no clip there.
   */
  private sendIntro(): void {
    this.send({ type: 'sap:event', name: 'intro', data: { mode: this._mode, seconds: TITLE_CARD_SECONDS } });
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
    const real = this.lastFrameAt === null ? 0 : Math.min(MAX_DT, Math.max(0, (t - this.lastFrameAt) / 1000));
    // v1.2 step 5: an Edit-mode pace slows the clock; at 1 the frame's time is used as it is.
    const dt = this.pace === 1 ? real : real * this.pace;
    this.lastFrameAt = t;
    this.elapsed += dt;
    this.instance.tick(dt, this.elapsed);
    this.observeFrame?.(t);
    if (this.firstFramePending) {
      // The first frame of a run, in either mode: the host measures its time-to-play from it
      // (`sap:mode` is a wish; this is the game on screen). Sent once per `start()`.
      this.firstFramePending = false;
      this.send({ type: 'sap:event', name: 'first-frame', data: { mode: this._mode } });
      this.sendIntro();
    }
    if (this._state === 'playing') this.frame = this.raf(this.tick);
  };
}
