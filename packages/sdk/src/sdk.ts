/**
 * @sap/sdk: the Swipe And Play game SDK (step 40), the game side of the platform bridge for
 * third-party HTML5 games. One small file, no dependencies; the developer guide is `SDK_GUIDE_URL`
 * (its source in this repo: `docs/sdk.md`).
 *
 * Your game runs in an iframe of the feed, sandboxed with `allow-scripts` alone: its document has an
 * opaque origin ("null"), no storage, no cookies, no popups. It talks to the feed (the host) only by
 * postMessage, flat objects whose `type` starts with `sap:` (the protocol of `@sap/engine` bridge.ts):
 *
 *   game to host: `sap:ready {needsVerticalInput?, rewards?}`, `sap:score {score}`,
 *                 `sap:over {score, seconds, rewards?}`, `sap:event {name, data?}`
 *   host to game: `sap:mode {mode: 'preview' | 'play'}`, `sap:pause`, `sap:resume`, `sap:restart`,
 *                 `sap:sound {on}`, `sap:reward {reward}`
 *
 * The SDK posts to the parent window only (with `'*'` until the host has spoken: a sandboxed page
 * cannot know the feed's origin; then to the host's own origin) and takes messages from the parent
 * window only. It also does three things for you: it sends `sap:event first-frame {mode}` on the
 * first animation frame after each start (the card reveals your game on it), `sap:event finger
 * {down}` on every touch start and end (the feed's swipe settles after the finger lifts), and it keeps
 * the play clock for `sap:over` (seconds played, pauses left out).
 *
 * The same code ships as an ES module (`import { SAP } from '@sap/sdk'`) and as one classic script
 * (`bundle/sap-sdk.js`, `<script src="sap-sdk.js"></script>`, `window.SAP`), served from your own build:
 * the game origin's Content-Security-Policy allows scripts from that origin only.
 */

/**
 * The SDK's version (semver). The protocol it speaks is the bridge of step 21 and step 34's ad hook.
 * 1.1.0 (2026-12-22): drag mode is a normal choice. `ready({ needsVerticalInput: true })` now also hands
 * every touch on the page to the game (`touch-action: none`), and `safeArea()` keeps the top band only:
 * the feed's Skip button sits in that band, so the strip on the right edge is the game's again.
 */
export const SDK_VERSION = '1.1.0';
/** The guide for game makers, a public page next to the SDK file on the app's own address. */
export const SDK_GUIDE_URL = 'https://play.sholagames.com/sdk/guide.html';

/** `preview`: the card shows your game playing itself, silent, never scoring or ending. `play`: a real run. */
export type Mode = 'preview' | 'play';
/** What a game may grant for a rewarded ad the player watched at its game over (step 34). */
export type RewardKind = 'continue';
export const REWARD_KINDS: ReadonlyArray<RewardKind> = ['continue'];

/** The host messages the SDK handles (every host type of the bridge but `sap:game`, the engine's inline route). */
export const SDK_HOST_TYPES: ReadonlyArray<string> = ['sap:mode', 'sap:pause', 'sap:resume', 'sap:restart', 'sap:sound', 'sap:reward'];

/**
 * The band at the top of the frame the feed may cover while a game plays: its live score sticker sits
 * at the top right of it and, while a drag game plays, the Skip button beside the score. Nothing else
 * of the frame is covered during play (until 1.1.0 a drag game also lost a 48px strip on the right edge).
 */
export const SAFE_AREA_TOP_PX = 64;

export interface ReadyOptions {
  /**
   * Which of the feed's two input modes the game plays in.
   * Swipe mode (default, false): taps, holds and sideways drags are the game's; a finger that sets off
   * up or down is the feed's swipe, during play too, so the game must let vertical pans through.
   * Drag mode (true): for a game played with drags or swipes in any direction. While it plays, the feed
   * holds still and every touch is the game's; the player moves on with the feed's Skip button, in the
   * top band. The SDK then sets `touch-action: none` on the page, so the browser hands over every drag.
   */
  needsVerticalInput?: boolean;
  /** What the game can grant for a rewarded ad at its game over (`['continue']`); default none. */
  rewards?: ReadonlyArray<RewardKind>;
  /**
   * `auto` (default): the SDK sends `first-frame` on the first animation frame after each start.
   * `manual`: call `SAP.firstFrame()` yourself once the first frame of the run is on screen (a game
   * that starts drawing later, after an async load).
   */
  firstFrame?: 'auto' | 'manual';
}

export interface OverOptions {
  /** Seconds played; default the SDK's own play clock (since the run started, pauses left out). */
  seconds?: number;
  /** Narrows the declared rewards for this game over (`[]`: nothing to continue). */
  rewards?: ReadonlyArray<RewardKind>;
}

/** Passed to `onMode` handlers: true when the host asked to play the same mode again (`sap:restart`). */
export interface StartInfo {
  restart: boolean;
}

/** Insets in CSS pixels from each edge of the game's frame that the feed may cover while the game plays. */
export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type Unsubscribe = () => void;

export interface SapSdk {
  /** `'1.1.0'`. */
  readonly version: string;
  /** The mode the host last started (null before the first `sap:mode`). */
  readonly mode: Mode | null;
  /** True between `sap:pause` and `sap:resume`. */
  readonly paused: boolean;
  /** The host's sound setting (`sap:sound`); true until the host says otherwise. */
  readonly sound: boolean;
  /** True when the page runs in a frame (the feed, the checker); false when opened on its own (then `?mode=play|preview` starts a run by itself). */
  readonly framed: boolean;
  /** Tells the host the game can start: send it once the game is loaded and listening. */
  ready(options?: ReadyOptions): void;
  /** Called on every start: a new mode, or the same mode again (`info.restart`). Start the run (or the demo) here. */
  onMode(handler: (mode: Mode, info: StartInfo) => void): Unsubscribe;
  /** Hold everything still: no frames, no sound, no clock (the player is peeking at the next card). */
  onPause(handler: () => void): Unsubscribe;
  /** Go on where the game stopped. */
  onResume(handler: () => void): Unsubscribe;
  /** The player's Sound setting changed (on or off). */
  onSound(handler: (on: boolean) => void): Unsubscribe;
  /** The host granted a reward (the player watched a rewarded ad at the game over): continue the run. */
  onReward(handler: (reward: RewardKind) => void): Unsubscribe;
  /** The live score, on every change during a run (dropped in preview). */
  score(score: number): void;
  /** The run ended: the final score (dropped in preview). */
  over(score: number, options?: OverOptions): void;
  /** Any other event (`intro {mode, seconds}` for your title card, for example). */
  event(name: string, data?: unknown): void;
  /** The first frame of this start is on screen (with `ready({firstFrame: 'manual'})`; once per start). */
  firstFrame(): void;
  /**
   * After `over`: resolves with the reward when the host grants one (continue the run), or null once the
   * offer is gone (a new start). Resolves null at once when the game declared no rewards.
   */
  rewarded(): Promise<RewardKind | null>;
  /** Where the feed may cover the game while it plays (the top band): keep HUD text and buttons inside these insets. */
  safeArea(): SafeArea;
}

/** Where a message goes: the parent window (the feed). */
export interface MessageSink {
  postMessage(message: unknown, targetOrigin: string): void;
}

/** The part of `window` the SDK uses (tests hand in a fake). */
export interface SdkHost {
  readonly parent: MessageSink;
  addEventListener(type: string, listener: (event: Event) => void, options?: AddEventListenerOptions): void;
  requestAnimationFrame?(callback: (time: number) => void): number;
  readonly performance?: { now(): number };
  readonly location?: { readonly search: string };
  readonly document?: Document;
  getComputedStyle?(element: Element): CSSStyleDeclaration;
  setTimeout?(callback: () => void, ms?: number): unknown;
}

/** A host message the SDK acts on. */
export type SdkHostMessage =
  | { type: 'sap:mode'; mode: Mode }
  | { type: 'sap:pause' }
  | { type: 'sap:resume' }
  | { type: 'sap:restart' }
  | { type: 'sap:sound'; on: boolean }
  | { type: 'sap:reward'; reward: RewardKind };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isReward = (value: unknown): value is RewardKind => typeof value === 'string' && (REWARD_KINDS as ReadonlyArray<string>).includes(value);

/** The host messages the SDK acts on, checked field by field (anything else is ignored unread). */
export function readHostMessage(value: unknown): SdkHostMessage | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  switch (value.type) {
    case 'sap:mode':
      return value.mode === 'preview' || value.mode === 'play' ? { type: 'sap:mode', mode: value.mode } : null;
    case 'sap:pause':
    case 'sap:resume':
    case 'sap:restart':
      return { type: value.type };
    case 'sap:sound':
      return typeof value.on === 'boolean' ? { type: 'sap:sound', on: value.on } : null;
    case 'sap:reward':
      return isReward(value.reward) ? { type: 'sap:reward', reward: value.reward } : null;
    default:
      return null;
  }
}

/** A listener the SDK adds itself (its touch reports): marked so the checker does not count it as the game's own. */
export const SDK_LISTENER_MARK = '__sapSdk';

const rewardList = (list: ReadonlyArray<unknown> | undefined): RewardKind[] => [...new Set((list ?? []).filter(isReward))];
const round1 = (value: number): number => Math.round(value * 10) / 10;

/**
 * Makes an SDK bound to a window. `window.SAP` (the one most games use) is made by this module on
 * load; call this only to bind another window (tests). Without a host (Node) the SDK does nothing.
 */
export function createSdk(host: SdkHost | undefined): SapSdk {
  const self = host as unknown as object | undefined;
  const framed = !!host && host.parent !== undefined && (host.parent as unknown) !== self;
  const handlers = {
    mode: new Set<(mode: Mode, info: StartInfo) => void>(),
    pause: new Set<() => void>(),
    resume: new Set<() => void>(),
    sound: new Set<(on: boolean) => void>(),
    reward: new Set<(reward: RewardKind) => void>(),
  };
  let hostOrigin = '*';
  let mode: Mode | null = null;
  let paused = false;
  let sound = true;
  let declared: RewardKind[] = [];
  let firstFrameMode: 'auto' | 'manual' = 'auto';
  let start = 0; // when the current run started (ms, the host's performance clock)
  let stoppedMs = 0; // time held still in this run (pauses, and the wait at a game over before a continue)
  let stoppedAt: number | null = null;
  let firstFrameSent = true;
  let overSent = false;
  let offer: RewardKind[] = [];
  let pending: Array<(reward: RewardKind | null) => void> = [];
  let warned = false;
  let dragPage = false;

  const now = (): number => host?.performance?.now() ?? Date.now();
  // Always to the parent window: the feed when framed; the page itself when opened on its own (harmless,
  // and a developer can watch the messages there).
  const post = (message: Record<string, unknown>): void => {
    host?.parent.postMessage(message, hostOrigin);
  };
  const call = <A extends unknown[]>(set: Set<(...args: A) => void>, ...args: A): void => {
    for (const handler of [...set]) {
      try {
        handler(...args);
      } catch (error) {
        // One failing handler must not keep the others (or the SDK) from running.
        setTimeoutOf(host)(() => {
          throw error;
        });
      }
    }
  };
  const settle = (reward: RewardKind | null): void => {
    const waiting = pending;
    pending = [];
    for (const resolve of waiting) resolve(reward);
  };
  const subscribe = <T>(set: Set<T>, handler: T): Unsubscribe => {
    set.add(handler);
    return () => void set.delete(handler);
  };
  const playedSeconds = (): number => {
    const held = stoppedMs + (stoppedAt === null ? 0 : now() - stoppedAt);
    return Math.max(0, round1((now() - start - held) / 1000));
  };
  const sendFirstFrame = (): void => {
    if (firstFrameSent || mode === null) return;
    firstFrameSent = true;
    post({ type: 'sap:event', name: 'first-frame', data: { mode } });
  };
  const begin = (next: Mode, restart: boolean): void => {
    mode = next;
    paused = false;
    start = now();
    stoppedMs = 0;
    stoppedAt = null;
    overSent = false;
    offer = [];
    firstFrameSent = false;
    settle(null);
    call(handlers.mode, next, { restart });
    if (firstFrameMode === 'auto') {
      const frame = host?.requestAnimationFrame?.bind(host);
      if (frame) frame(() => sendFirstFrame());
      else sendFirstFrame();
    }
  };
  const playing = (what: string): boolean => {
    if (mode === 'preview') {
      if (!warned) {
        warned = true;
        console.warn(`SAP.${what}: dropped in preview mode (the preview never scores or ends)`);
      }
      return false;
    }
    return true;
  };

  const onMessage = (event: Event): void => {
    const { data, source, origin } = event as MessageEvent;
    if (!host || source !== host.parent) return;
    const message = readHostMessage(data);
    if (!message) return;
    if (typeof origin === 'string' && origin !== '' && origin !== 'null') hostOrigin = origin;
    switch (message.type) {
      case 'sap:mode':
        begin(message.mode, false);
        break;
      case 'sap:restart':
        if (mode !== null) begin(mode, true);
        break;
      case 'sap:pause':
        if (!paused && mode !== null) {
          paused = true;
          if (stoppedAt === null) stoppedAt = now();
          call(handlers.pause);
        }
        break;
      case 'sap:resume':
        if (paused) {
          paused = false;
          if (stoppedAt !== null && !overSent) {
            stoppedMs += now() - stoppedAt;
            stoppedAt = null;
          }
          call(handlers.resume);
        }
        break;
      case 'sap:sound':
        sound = message.on;
        call(handlers.sound, message.on);
        break;
      case 'sap:reward':
        if (mode !== 'play' || !overSent || !offer.includes(message.reward)) break;
        overSent = false;
        offer = [];
        if (stoppedAt !== null) {
          stoppedMs += now() - stoppedAt;
          stoppedAt = null;
        }
        settle(message.reward);
        call(handlers.reward, message.reward);
        break;
    }
  };

  if (host) {
    host.addEventListener('message', onMessage);
    // The feed's swipe settles once every finger is up; a touch over the game is only seen in here.
    const finger = (event: Event): void => {
      const touches = (event as TouchEvent).touches;
      post({ type: 'sap:event', name: 'finger', data: { down: event.type === 'touchstart' || (touches?.length ?? 0) > 0 } });
    };
    (finger as unknown as Record<string, boolean>)[SDK_LISTENER_MARK] = true;
    for (const type of ['touchstart', 'touchend', 'touchcancel']) host.addEventListener(type, finger, { passive: true });
  }

  const sdk: SapSdk = {
    version: SDK_VERSION,
    get mode() {
      return mode;
    },
    get paused() {
      return paused;
    },
    get sound() {
      return sound;
    },
    framed,
    ready(options: ReadyOptions = {}) {
      // Drag mode: every touch on the page is the game's (the feed holds still while it plays), so the browser must not
      // keep a finger that sets off up or down for a pan. CSSOM, not a style attribute: the game origin's CSP refuses those.
      const root = host?.document?.documentElement;
      if (options.needsVerticalInput === true) {
        root?.style?.setProperty('touch-action', 'none');
        dragPage = true;
      } else if (dragPage) {
        // Only what the SDK set itself is taken back: a page's own rule is never touched.
        root?.style?.removeProperty('touch-action');
        dragPage = false;
      }
      declared = rewardList(options.rewards);
      firstFrameMode = options.firstFrame === 'manual' ? 'manual' : 'auto';
      const message: Record<string, unknown> = { type: 'sap:ready', needsVerticalInput: options.needsVerticalInput === true };
      if (declared.length) message.rewards = [...declared];
      post(message);
      // Opened on its own (no feed around it), like the engine's player page: `?mode=play` or
      // `?mode=preview` in the page's address starts that mode by itself, so the page can be tried by hand.
      if (!framed && host) {
        const wanted = new URLSearchParams(host.location?.search ?? '').get('mode');
        if (wanted === 'play' || wanted === 'preview') setTimeoutOf(host)(() => begin(wanted, false), 0);
      }
    },
    onMode: (handler) => subscribe(handlers.mode, handler),
    onPause: (handler) => subscribe(handlers.pause, handler),
    onResume: (handler) => subscribe(handlers.resume, handler),
    onSound: (handler) => subscribe(handlers.sound, handler),
    onReward: (handler) => subscribe(handlers.reward, handler),
    score(score: number) {
      if (typeof score !== 'number' || !Number.isFinite(score)) {
        console.warn('SAP.score wants a finite number');
        return;
      }
      if (!playing('score')) return;
      post({ type: 'sap:score', score });
    },
    over(score: number, options: OverOptions = {}) {
      if (typeof score !== 'number' || !Number.isFinite(score)) {
        console.warn('SAP.over wants a finite number');
        return;
      }
      if (!playing('over')) return;
      const seconds = typeof options.seconds === 'number' && Number.isFinite(options.seconds) && options.seconds >= 0 ? round1(options.seconds) : playedSeconds();
      offer = options.rewards === undefined ? [...declared] : rewardList(options.rewards).filter((r) => declared.includes(r));
      overSent = true;
      if (stoppedAt === null) stoppedAt = now();
      const message: Record<string, unknown> = { type: 'sap:over', score, seconds };
      if (options.rewards !== undefined) message.rewards = [...offer];
      post(message);
    },
    event(name: string, data?: unknown) {
      if (typeof name !== 'string' || name === '') {
        console.warn('SAP.event wants a name');
        return;
      }
      if (name === 'first-frame') {
        sendFirstFrame();
        return;
      }
      post(data === undefined ? { type: 'sap:event', name } : { type: 'sap:event', name, data });
    },
    firstFrame: () => sendFirstFrame(),
    rewarded() {
      if (declared.length === 0 || mode !== 'play') return Promise.resolve(null);
      return new Promise<RewardKind | null>((resolve) => void pending.push(resolve));
    },
    safeArea() {
      const inset = envInsets(host);
      return { top: inset.top + SAFE_AREA_TOP_PX, right: inset.right, bottom: inset.bottom, left: inset.left };
    },
  };
  return sdk;
}

function setTimeoutOf(host: SdkHost | undefined): (callback: () => void, ms?: number) => void {
  const timer = host?.setTimeout?.bind(host) ?? (typeof setTimeout === 'function' ? setTimeout : undefined);
  return (callback, ms) => void (timer ? timer(callback, ms) : callback());
}

/** The device's own safe-area insets inside the frame (`env(safe-area-inset-*)`, usually 0 in a frame). */
function envInsets(host: SdkHost | undefined): SafeArea {
  const none = { top: 0, right: 0, bottom: 0, left: 0 };
  const doc = host?.document;
  if (!doc?.body || !host?.getComputedStyle) return none;
  const probe = doc.createElement('div');
  // CSSOM, not a style attribute: the game origin's CSP refuses inline style attributes.
  probe.style.setProperty('position', 'fixed');
  probe.style.setProperty('visibility', 'hidden');
  probe.style.setProperty('pointer-events', 'none');
  for (const side of ['top', 'right', 'bottom', 'left'] as const) probe.style.setProperty(`padding-${side}`, `env(safe-area-inset-${side}, 0px)`);
  doc.body.appendChild(probe);
  try {
    const style = host.getComputedStyle(probe);
    const read = (side: string) => Number.parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
    return { top: read('top'), right: read('right'), bottom: read('bottom'), left: read('left') };
  } finally {
    probe.remove();
  }
}

/** The SDK on this page: `window.SAP`, shared by the classic script and the module (made once). */
const scope = globalThis as unknown as { SAP?: SapSdk };
export const SAP: SapSdk = scope.SAP ?? createSdk(typeof window === 'undefined' ? undefined : (window as unknown as SdkHost));
if (typeof window !== 'undefined' && !scope.SAP) scope.SAP = SAP;
