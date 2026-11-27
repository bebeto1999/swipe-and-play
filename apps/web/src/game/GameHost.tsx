import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { CATALOG_V2_ALLOWED, catalogV2Page } from '../catalog/gate';
import { HIT_EVENT, HostBridge, INLINE_GAME, INLINE_WANTED_EVENT, PARTS_EVENT, isHitAnswer, isPartsAnswer, type GameMessage, type HitAnswer, type Mode, type PartBox } from '@sap/engine/bridge';
import { BUILD_PATH_RULE, CARD_HOST, ENGINE_SOURCE, HOST_PARAM, isBuildPath, isPhotoPath, isScreenedPhotoPath, isThirdPartySource, ownPicturePathsOf, rewardKinds, type GameSource, type RewardKind } from '@sap/shared';
import { loadDevicePhotos, type PhotoLoader } from '../create/photoRefs';
import { GAMES_ORIGIN } from './origin';

/**
 * GameHost: one game in one sandboxed iframe on the game origin, driven over the postMessage
 * bridge (`@sap/engine` `HostBridge`). The feed treats every game alike through it: engine games
 * and third-party builds (step 21), same messages, one loading path (`hostPage`) that picks the
 * page and the sandbox by the game's `source`:
 * - `engine` (the default): the engine player page with the game JSON, `ENGINE_SANDBOX`, the bridge
 *   bound to the game origin and the frame's window.
 * - `submitted` / `licensed`: the build's own page (`build`, a path on the game origin; anything that
 *   resolves elsewhere is refused and the host shows the error state), `THIRD_PARTY_SANDBOX`
 *   (`allow-scripts` alone: an opaque origin), the bridge in opaque mode: it accepts `'null'` only
 *   from this frame's own window and posts to that window with `'*'`.
 *
 * Isolation (see docs/game-host.md):
 * - The player page lives on another origin (`GAMES_ORIGIN`), so the iframe is cross-origin.
 * - `sandbox="allow-scripts allow-same-origin"`: scripts run; the page keeps its own (game) origin,
 *   which is what the bridge's origin check, the player's cross-origin fetches of the catalog and
 *   its storage need. Without `allow-same-origin` the origin is opaque (`'null'`) and those break.
 *   The pair is safe here because the document can never be same-origin with the feed: a sandboxed
 *   document can only remove its own sandbox when it is same-origin with its embedder. Third-party
 *   games (step 40) get the stricter `allow-scripts` alone: nothing they do needs an origin.
 * - `allow`: sensors only (the engine's tilt input needs them in a cross-origin frame); no camera,
 *   microphone, payment, fullscreen or anything else. `referrerpolicy="no-referrer"`: the game
 *   learns nothing about the feed's URL.
 * - `loading`: eager for the current card, lazy for the others (the feed decides).
 * - Kill on exit: unmounting removes the element (the document unloads, the player destroys itself
 *   on `pagehide`); the bridge, the timer and the listeners are dropped in the effect cleanup.
 * - Held (`mode="hold"`, step 11): the frame loads and the handshake completes, but no `sap:mode`
 *   goes out, so the player sits at `ready` and never runs a frame. The feed warms the next card
 *   this way; when the card becomes active the mode turns to `preview` and the same frame (no
 *   remount, no reload) starts at once. A game that was running when the mode turns to `hold` is
 *   paused (the card decides whether to keep or replace it).
 * - The ad hook (step 34): `onReady` passes the rewards the game declared (`sap:ready.rewards`),
 *   `onOver` the ones that game over can take; the handle's `reward()` sends `sap:reward` after a game
 *   over in play mode (the player watched a rewarded ad) and the run is `playing` again. No ad ever
 *   loads in a game frame: the host owns every ad slot.
 * - The inline route (step 35): `game` (a game JSON object with no URL: the editor's draft, a creation
 *   published on this device) frames the engine player as `/play/?game=inline` (`inlinePlayPageUrl`) and
 *   hands it the game over the bridge (`sap:game`): on the frame's `load`, when the page asks for it
 *   (`sap:event game-wanted`) and whenever `game` changes (a new object: the live preview), on the SAME
 *   frame. Step 36: the creator's own pictures the game names (`photo:` paths) go with it
 *   (`sap:game.photos`), from `photos` or read from this device's photo store first.
 *   The page checks it again and answers `sap:ready` with each new game, which sends the mode
 *   again. Same sandbox, same bridge, same origin checks; `gameUrl` is unused.
 */
export type GameHostState = 'loading' | 'ready' | 'playing' | 'paused' | 'over' | 'error';

/** What the host may be asked for: a bridge mode, or `hold` (loaded and ready, not running). */
export type HostMode = Mode | 'hold';

export interface GameHostError {
  kind: 'ready-timeout' | 'load-error';
  message: string;
  data?: unknown;
}

export interface GameOverResult {
  score: number;
  seconds: number;
  /**
   * Step 34: the rewards this game over can take (`sap:over.rewards`, known names only), when the game
   * said; absent: what it declared at `sap:ready`.
   */
  rewards?: RewardKind[];
}

/** What the game said in `sap:ready`. */
export interface GameReadyInfo {
  needsVerticalInput: boolean;
  /** Step 34: what the game can grant for a rewarded ad (known names only; none when it declared nothing). */
  rewards: RewardKind[];
}

/** Imperative controls for the few things that are actions, not state. */
export interface GameHostHandle {
  readonly state: GameHostState;
  /** Starts the game again in its current mode (`sap:restart`). */
  restart(): void;
  pause(): void;
  resume(): void;
  /**
   * Step 34, the ad hook: grants a reward the player watched a rewarded ad for (`sap:reward`), at a game
   * over in play mode only. The run goes on: the state is `playing` again. Returns whether it was sent.
   */
  reward(kind: RewardKind): boolean;
  /**
   * v1.2 step 5, the editor's tap to edit: asks the engine player what it drew at (`x`, `y`), CSS pixels of the
   * frame (`sap:hit`), and resolves with its answer (`sap:event hit`: the manifest's part and its box, or
   * `target: null`), or null when there is no answer within `HIT_TIMEOUT_MS` (no engine game, not ready yet).
   */
  hitTest(x: number, y: number): Promise<HitAnswer | null>;
  /**
   * v2.0 step 2 (`credit0`), the editor's callouts: asks the engine player for every part its last frame drew, with
   * its box (`sap:parts`, answered `sap:event parts`), and resolves with the list, or null when there is no answer
   * within `HIT_TIMEOUT_MS` (no engine game, not ready yet). Read-only like `hitTest`.
   */
  listParts(): Promise<PartBox[] | null>;
}

/** v1.2 step 5: how long a hit test waits for the frame's answer. */
export const HIT_TIMEOUT_MS = 1500;

/**
 * v1.2 step 4, the editor's scrubbing preview: where in the run the game should be. A new object goes out again
 * (`sap:seek`, in the host's mode); `seconds` 0, or null, starts the run from its beginning (`sap:mode`).
 */
export interface GameSeek {
  seconds: number;
}

export interface GameHostProps {
  /** The game JSON's URL; a relative one resolves against the feed page. Unused for a third-party build (`source`, `build`) and for a game handed over as JSON (`game`, step 35), so optional then. */
  gameUrl?: string;
  /** Where the game comes from (step 21): `engine` by default; `submitted` or `licensed` frames `build` instead of the engine player. */
  source?: GameSource;
  /** A third-party build's page: a root-relative path on the game origin (`/builds/<id>/`), from the catalog entry. */
  build?: string;
  /**
   * Step 35, the inline route: the game JSON itself, for a game with no URL (a draft, a creation on this
   * device). Sent over the bridge (`sap:game`) to the player page opened as `/play/?game=inline`; a new
   * object is sent again on the same frame (the editor's live preview). Engine games only.
   */
  game?: Record<string, unknown>;
  /**
   * Step 36: the creator's own pictures the inline `game` names by `photo:` path (`{path: data URL}`), sent
   * with it in `sap:game.photos`. A path missing here is read from this device's photo store
   * (`loadPhotos`) before the game goes out; one the device does not have goes without (the frame refuses
   * the game: its error state).
   */
  photos?: Readonly<Record<string, string>>;
  /** Step 36: reads pictures from this device (tests pass a fake); the app's photo store, loaded on first use, by default. */
  loadPhotos?: PhotoLoader;

  /**
   * Sent on `sap:ready` and whenever it changes: `preview` on the card, `play` after the Play tap.
   * `hold` sends nothing: the frame is loaded and ready for the mode that follows (the warm next card).
   */
  mode?: HostMode;
  /** `sap:pause` while true, `sap:resume` when it turns false again. */
  paused?: boolean;
  /**
   * v1.2 step 4 (engine games): the run fast-forwarded to `seek.seconds` (`sap:seek`) instead of started from 0
   * (`sap:mode`), in the host's mode, on every start (the ready, a mode change, a new inline game) and whenever a
   * new object is passed. The editor's painter scrubs its preview and plays from a point with it.
   */
  seek?: GameSeek | null;
  /**
   * v1.2 step 5 (engine games): the run's clock against real time (`sap:pace`; the editor's Edit mode runs the
   * preview slowly so a creator can tap what moves). 1, the default, sends nothing; any other value goes out right
   * after `sap:ready` (each new inline game says it again) and whenever it changes.
   */
  pace?: number;
  /**
   * Step 32, the player's Sound setting off: `sap:sound {on: false}` goes out right after `sap:ready`
   * (before the first mode, so a run never makes a sound), and `sap:sound` with the new value whenever
   * it changes, so a running game follows at once. Unmuted by default (nothing is sent).
   */
  muted?: boolean;
  /** `eager` for the current card, `lazy` for the rest. */
  loading?: 'eager' | 'lazy';
  gamesOrigin?: string;
  /** Without `sap:ready` within this time the state is `error` (a late ready still recovers). */
  readyTimeoutMs?: number;
  /** The iframe's accessible name; the game's title. */
  title?: string;
  /** Adds `debug=1` to the player page (`window.__sapInputs` for tests). */
  debug?: boolean;
  /**
   * The fix after v2.0 step 25 (engine games): the host shows the result on its own sticker (the feed card), so the player page is
   * framed with `host=card`: its game draws only a dim at game over, no paper or toast, and in a run of play sends the paper's
   * words (`sap:event over-words`, `@sap/shared` `OverWords`) before `sap:over`. Off by default: Studio's world and Try it,
   * Lite's preview and the clip recorder keep the game's own paper.
   */
  hostResult?: boolean;
  className?: string;
  ref?: Ref<GameHostHandle>;
  onStateChange?: (state: GameHostState) => void;
  onReady?: (info: GameReadyInfo) => void;
  onScore?: (score: number) => void;
  onOver?: (result: GameOverResult) => void;
  onEvent?: (name: string, data: unknown) => void;
  onError?: (error: GameHostError) => void;
}

export const DEFAULT_READY_TIMEOUT_MS = 10_000;
/** What the engine player is allowed: scripts, and its own (game) origin, still cross-origin to the feed. */
export const ENGINE_SANDBOX = 'allow-scripts allow-same-origin';
/**
 * What a third-party build is allowed (step 21, decided in step 8): scripts and nothing else. No
 * `allow-same-origin`, ever: the document gets an opaque origin (no storage, no cookies, no
 * same-origin reach into the game origin), and it posts with origin `'null'`.
 */
export const THIRD_PARTY_SANDBOX = 'allow-scripts';

/** The sandbox for a game's source: the engine player's, or the stricter third-party one. */
export function sandboxFor(source: GameSource | undefined): string {
  return isThirdPartySource(source) ? THIRD_PARTY_SANDBOX : ENGINE_SANDBOX;
}
/**
 * Sensors for tilt, and autoplay (step 19): the Play tap happens on the feed, not in the frame, so
 * the feed delegates its permission to start sound; the engine still starts none before `play`.
 */
export const ENGINE_ALLOW = 'accelerometer; gyroscope; autoplay';

/** The player page URL for a game: `<games origin>/play/?game=<absolute game URL>[&debug=1]`. */
export function playPageUrl(gamesOrigin: string, gameUrl: string, options: { debug?: boolean; hostResult?: boolean } = {}): string {
  const absolute = new URL(gameUrl, window.location.href).toString();
  const url = new URL('/play/', gamesOrigin);
  url.searchParams.set('game', absolute);
  if (options.debug) url.searchParams.set('debug', '1');
  // The fix after v2.0 step 25: the feed card shows the result, so its game draws no over paper.
  if (options.hostResult) url.searchParams.set(HOST_PARAM, CARD_HOST);
  // v2.0 step 20, only while the catalog gate is on (folded away in production): the existing games play converted on the
  // v2 runtime under their own ids (the game origin's `?v2=1`, a dev page's switch; a deck plays on v2 anyway and a game the
  // converter refuses plays on v1). Live, the game origin's own switch decides (`VITE_SAP_V2_CONVERTED`, the owner's).
  if (CATALOG_V2_ALLOWED && catalogV2Page()) url.searchParams.set('v2', '1');
  return url.toString();
}

/** Step 35: the player page for a game handed over the bridge: `<games origin>/play/?game=inline[&debug=1]`. */
export function inlinePlayPageUrl(gamesOrigin: string, options: { debug?: boolean; hostResult?: boolean } = {}): string {
  const url = new URL('/play/', gamesOrigin);
  url.searchParams.set('game', INLINE_GAME);
  if (options.debug) url.searchParams.set('debug', '1');
  if (options.hostResult) url.searchParams.set(HOST_PARAM, CARD_HOST);
  return url.toString();
}

/**
 * A third-party build's page as an absolute URL on the game origin, or null when `build` is not a
 * root-relative path (`isBuildPath`) or would resolve to any other origin: the feed never frames a
 * page off the game origin, whatever the catalog says.
 */
export function buildPageUrl(gamesOrigin: string, build: string | undefined): string | null {
  if (!isBuildPath(build)) return null;
  try {
    const origin = new URL(gamesOrigin).origin;
    const url = new URL(build, origin);
    return url.origin === origin ? url.toString() : null;
  } catch {
    return null;
  }
}

/** What GameHost loads for a game: the page, its sandbox, whether the bridge is opaque, or why it refuses. */
export interface HostPage {
  source: GameSource;
  /** The iframe's `src`; null when the game cannot be framed (`problem` says why). */
  src: string | null;
  sandbox: string;
  /** The frame has an opaque origin (`'null'`): the bridge accepts it from the frame's own window only. */
  opaque: boolean;
  /** Step 35: the engine player's inline page, which takes its game over the bridge (`sap:game`). */
  inline?: boolean;
  problem?: string;
}

/** The one loading path (step 21): the engine player for engine games, the build's own page for third-party ones; step 35: the inline page for a game with no URL. */
/**
 * v2.0 step 16: every own picture a deck names (a `photo:` path on this device, a checked `photos/...` key), each once, in
 * the order met: a deck holds them only in its looks, so a walk over its JSON finds exactly those.
 */
export function deckPicturePaths(game: unknown): string[] {
  const found: string[] = [];
  const walk = (value: unknown, depth: number) => {
    if (depth > 12) return;
    if (typeof value === 'string') {
      if ((isPhotoPath(value) || isScreenedPhotoPath(value)) && !found.includes(value)) found.push(value);
    } else if (Array.isArray(value)) for (const v of value) walk(v, depth + 1);
    else if (value && typeof value === 'object') for (const v of Object.values(value)) walk(v, depth + 1);
  };
  walk(game, 0);
  return found;
}

export function hostPage(options:{ gamesOrigin: string; gameUrl: string; source?: GameSource; build?: string; debug?: boolean; inline?: boolean; hostResult?: boolean }): HostPage {
  const source = options.source ?? ENGINE_SOURCE;
  const page = { debug: options.debug, hostResult: options.hostResult };
  if (!isThirdPartySource(source) && options.inline) return { source, src: inlinePlayPageUrl(options.gamesOrigin, page), sandbox: ENGINE_SANDBOX, opaque: false, inline: true };
  if (!isThirdPartySource(source)) return { source, src: playPageUrl(options.gamesOrigin, options.gameUrl, page), sandbox: ENGINE_SANDBOX, opaque: false };
  const src = buildPageUrl(options.gamesOrigin, options.build);
  return src
    ? { source, src, sandbox: THIRD_PARTY_SANDBOX, opaque: true }
    : { source, src: null, sandbox: THIRD_PARTY_SANDBOX, opaque: true, problem: `The ${source} game names no build on the game origin (${BUILD_PATH_RULE})` };
}

export function GameHost(props: GameHostProps) {
  const {
    gameUrl = '',
    source,
    build,
    mode = 'preview',
    paused = false,
    muted = false,
    loading = 'eager',
    gamesOrigin = GAMES_ORIGIN,
    readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS,
    title = 'Game',
    debug = false,
    hostResult = false,
    className,
    ref,
  } = props;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bridgeRef = useRef<HostBridge | null>(null);
  const readyRef = useRef(false);
  const sentModeRef = useRef<Mode | null>(null);
  // The sound setting the game was last told (null: nothing sent, the game's own default: on).
  const sentSoundRef = useRef<boolean | null>(null);
  const hiddenPausedRef = useRef(false);
  // v1.2 step 4: the seek the last start carried (a mode change and a new seek in one render go out once).
  const sentSeekRef = useRef<GameSeek | null | undefined>(undefined);
  // v1.2 step 5: the pace the frame was last told (1: nothing sent), and the hit tests waiting for an answer.
  const sentPaceRef = useRef(1);
  const hitIdRef = useRef(0);
  const hitWaitersRef = useRef(new Map<number, (answer: HitAnswer | null) => void>());
  // v2.0 step 2: the parts lists waiting for an answer (the editor's callouts), by the same running id.
  const partsWaitersRef = useRef(new Map<number, (answer: PartBox[] | null) => void>());
  const stateRef = useRef<GameHostState>('loading');
  // The latest props, read from handlers without re-running the effects.
  const latest = useRef(props);
  latest.current = props;

  const [state, setStateValue] = useState<GameHostState>('loading');
  const setState = (next: GameHostState) => {
    if (stateRef.current === next) return;
    stateRef.current = next;
    setStateValue(next);
    latest.current.onStateChange?.(next);
  };

  // Step 35: a game handed over as JSON frames the inline page (whatever `gameUrl` says).
  const inline = props.game !== undefined;
  const page = useMemo(() => hostPage({ gamesOrigin, gameUrl, source, build, debug, inline, hostResult }), [gamesOrigin, gameUrl, source, build, debug, inline, hostResult]);
  const { src, opaque } = page;
  // The game object the frame was last handed (the inline route).
  const sentGameRef = useRef<Record<string, unknown> | null>(null);
  // Whether the frame's own page has spoken (until then its window is still the blank one: nothing goes out).
  const heardRef = useRef(false);

  // Step 36: the pictures the inline game names (`photo:` paths): those given, then those read from the
  // device (null: not on this device). The game waits until each one is known. Step 37: a checked picture
  // (`photos/...` key) too: this device's copy goes with the game; without one the frame loads it from the
  // media bucket.
  // v2.0 step 16: a deck (`v: 2`, Studio's) names its pictures in its things' looks, not in `assets`: every own picture it
  // names anywhere goes with it the same way (a v1 game's are its assets', unchanged).
  const wanted = useMemo(() => (props.game ? (props.game.v === 2 ? deckPicturePaths(props.game) : ownPicturePathsOf(props.game.assets)) : []), [props.game]);
  const [read, setRead] = useState<Readonly<Record<string, string | null>>>({});
  const given = props.photos;
  const missing = wanted.filter((path) => !(given && Object.hasOwn(given, path)) && !Object.hasOwn(read, path));
  const photosRef = useRef<{ ready: boolean; photos: Record<string, string> }>({ ready: true, photos: {} });
  photosRef.current = {
    ready: missing.length === 0,
    photos: Object.fromEntries(wanted.flatMap((path) => {
      const data = given && Object.hasOwn(given, path) ? given[path] : read[path];
      return typeof data === 'string' ? [[path, data]] : [];
    })),
  };
  const missingKey = missing.join(',');
  useEffect(() => {
    if (!missingKey) return;
    const paths = missingKey.split(',');
    let live = true;
    const settle = (found: Record<string, string>) => {
      if (live) setRead((was) => ({ ...was, ...Object.fromEntries(paths.map((path) => [path, typeof found[path] === 'string' ? found[path] : null])) }));
    };
    (latest.current.loadPhotos ?? loadDevicePhotos)(paths).then(settle, () => settle({}));
    return () => {
      live = false;
    };
  }, [missingKey]);

  const send = (message: Parameters<HostBridge['send']>[0]) => bridgeRef.current?.send(message);
  /** Step 35: hands the frame its game (the inline page asks, the frame loads, the game changes). */
  const sendGame = () => {
    const game = latest.current.game;
    if (!page.inline || !game) return;
    // Step 36: with its pictures, once each is known (an effect sends it when the last one is read).
    const { ready, photos } = photosRef.current;
    if (!ready) return;
    send(Object.keys(photos).length ? { type: 'sap:game', game, photos } : { type: 'sap:game', game });
    sentGameRef.current = game;
  };
  const sendPace = (rate: number) => {
    if (page.opaque) return;
    send({ type: 'sap:pace', rate });
    sentPaceRef.current = rate;
  };
  const sendSound = (on: boolean) => {
    send({ type: 'sap:sound', on });
    sentSoundRef.current = on;
  };
  const pauseNow = () => {
    if (stateRef.current !== 'playing') return;
    send({ type: 'sap:pause' });
    setState('paused');
  };
  const resumeNow = () => {
    if (stateRef.current !== 'paused' || latest.current.mode === 'hold') return;
    send({ type: 'sap:resume' });
    setState('playing');
  };
  const startMode = (next: HostMode) => {
    if (next === 'hold') {
      // Held: nothing goes out. A game already running stops where it is.
      if (stateRef.current === 'playing') pauseNow();
      return;
    }
    // v1.2 step 4: a scrubbed preview starts where the editor asked (an engine game only).
    const seek = latest.current.seek;
    sentSeekRef.current = seek;
    if (seek && seek.seconds > 0 && !page.opaque) send({ type: 'sap:seek', seconds: Math.min(600, seek.seconds), mode: next });
    else send({ type: 'sap:mode', mode: next });
    sentModeRef.current = next;
    setState('playing');
    if (latest.current.paused) pauseNow();
  };

  // One bridge per loaded page: created when the src is set, dropped on unmount or src change.
  useEffect(() => {
    const iframe = iframeRef.current;
    const target = iframe?.contentWindow;
    if (!iframe || !target) return;
    readyRef.current = false;
    sentModeRef.current = null;
    sentSoundRef.current = null;
    sentGameRef.current = null;
    sentPaceRef.current = 1;
    heardRef.current = false;
    hiddenPausedRef.current = false;
    setState('loading');

    // A third-party frame is opaque: the bridge takes `'null'` from this frame's window and no other.
    const bridge = new HostBridge({ gameOrigin: gamesOrigin, target, source: target, opaque });
    bridgeRef.current = bridge;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const disarm = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const arm = () => {
      if (timer !== null || readyRef.current) return;
      timer = setTimeout(() => {
        timer = null;
        if (readyRef.current) return;
        setState('error');
        latest.current.onError?.({ kind: 'ready-timeout', message: `The game did not say ready within ${readyTimeoutMs} ms` });
      }, readyTimeoutMs);
    };
    // An eager frame is loading now. A lazy one loads when it nears the viewport: the clock starts
    // at its first cross-origin document (`contentDocument` is null once the game origin is in).
    if (loading === 'eager') arm();
    const onLoad = () => {
      if (iframe.contentDocument !== null) return; // not the game origin's page yet
      arm();
      // Step 35: the inline page's scripts have run by its `load`: it listens for its game now.
      sendGame();
    };
    iframe.addEventListener('load', onLoad);

    const onMessage = (message: GameMessage) => {
      heardRef.current = true;
      switch (message.type) {
        case 'sap:ready':
          readyRef.current = true;
          disarm();
          setState('ready');
          latest.current.onReady?.({ needsVerticalInput: message.needsVerticalInput ?? false, rewards: rewardKinds(message.rewards) });
          // Step 32: sound off goes out before the first mode, so the run starts silent.
          if (latest.current.muted) sendSound(false);
          // v1.2 step 5: an Edit-mode pace before the run starts (the inline page keeps it for its next game too).
          if ((latest.current.pace ?? 1) !== 1) sendPace(latest.current.pace ?? 1);
          startMode(latest.current.mode ?? 'preview');
          break;
        case 'sap:score':
          latest.current.onScore?.(message.score);
          break;
        case 'sap:over':
          setState('over');
          latest.current.onOver?.({ score: message.score, seconds: message.seconds, ...(message.rewards ? { rewards: rewardKinds(message.rewards) } : {}) });
          break;
        case 'sap:event':
          // Step 35: the inline page listens and asks for its game.
          if (message.name === INLINE_WANTED_EVENT) sendGame();
          // v1.2 step 5: a hit test's answer goes to the one waiting for it.
          if (message.name === HIT_EVENT && isHitAnswer(message.data)) {
            const waiter = hitWaitersRef.current.get(message.data.id);
            hitWaitersRef.current.delete(message.data.id);
            waiter?.(message.data);
          }
          // v2.0 step 2: a parts list's answer goes to the one waiting for it.
          if (message.name === PARTS_EVENT && isPartsAnswer(message.data)) {
            const waiter = partsWaitersRef.current.get(message.data.id);
            partsWaitersRef.current.delete(message.data.id);
            waiter?.(message.data.parts);
          }
          if (message.name === 'load-error') {
            disarm();
            setState('error');
            latest.current.onError?.({ kind: 'load-error', message: 'The game could not load', data: message.data });
          }
          latest.current.onEvent?.(message.name, message.data);
          break;
      }
    };
    const off = bridge.on(onMessage);

    // Pause while the tab is hidden; resume only what this host paused, and only if the card
    // itself is not paused.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (stateRef.current === 'playing') {
          pauseNow();
          hiddenPausedRef.current = true;
        }
      } else if (hiddenPausedRef.current) {
        hiddenPausedRef.current = false;
        if (!latest.current.paused) resumeNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      off();
      bridge.close();
      disarm();
      iframe.removeEventListener('load', onLoad);
      document.removeEventListener('visibilitychange', onVisibility);
      bridgeRef.current = null;
      readyRef.current = false;
    };
    // The handlers read the latest props through `latest`; only the page identity restarts this.
  }, [src, opaque, gamesOrigin, readyTimeoutMs, loading]);

  // A game that cannot be framed (a third-party entry whose build is not on the game origin): no
  // iframe at all, the error state at once.
  useEffect(() => {
    if (src !== null) return;
    setState('error');
    latest.current.onError?.({ kind: 'load-error', message: page.problem ?? 'The game cannot be framed', data: { source: page.source, build: latest.current.build } });
  }, [src]);

  // Step 35: a new game object (the editor's live preview) goes to the same frame; the page answers
  // `sap:ready` with a new player and the mode goes out again.
  // Step 36: also once the game's last picture is read from the device.
  const photosReady = missing.length === 0;
  useEffect(() => {
    if (!page.inline || !props.game || !bridgeRef.current || !heardRef.current || sentGameRef.current === props.game || !photosReady) return;
    sendGame();
  }, [props.game, photosReady]);

  // A mode change after the handshake: the player restarts in the new mode (`hold`: it waits).
  // `sentModeRef` is reset when the hold begins so the mode that follows always goes out.
  useEffect(() => {
    if (mode === 'hold') sentModeRef.current = null;
    if (!readyRef.current || sentModeRef.current === mode) return;
    startMode(mode);
  }, [mode]);

  // v1.2 step 4: a new seek after the handshake: the run goes there (null: back to its start).
  const seekProp = props.seek;
  useEffect(() => {
    if (seekProp === undefined || sentSeekRef.current === seekProp || !readyRef.current || latest.current.mode === 'hold') return;
    startMode(latest.current.mode ?? 'preview');
  }, [seekProp]);

  useEffect(() => {
    if (!readyRef.current) return;
    if (paused) pauseNow();
    else if (!hiddenPausedRef.current) resumeNow();
  }, [paused]);

  // v1.2 step 5: the pace changed after the handshake (the editor's Edit and Play): the run follows at once.
  const paceProp = props.pace ?? 1;
  useEffect(() => {
    if (!readyRef.current || sentPaceRef.current === paceProp) return;
    sendPace(paceProp);
  }, [paceProp]);

  // Step 32: the Sound setting changed after the handshake: the game follows at once, running or not.
  useEffect(() => {
    if (!readyRef.current) return;
    const on = !muted;
    if (sentSoundRef.current === on || (sentSoundRef.current === null && on)) return;
    sendSound(on);
  }, [muted]);

  useImperativeHandle(
    ref,
    () => ({
      get state() {
        return stateRef.current;
      },
      restart: () => {
        if (!readyRef.current || latest.current.mode === 'hold') return;
        send({ type: 'sap:restart' });
        setState('playing');
        if (latest.current.paused) pauseNow();
      },
      pause: pauseNow,
      resume: resumeNow,
      reward: (kind: RewardKind) => {
        if (!readyRef.current || stateRef.current !== 'over' || latest.current.mode !== 'play') return false;
        send({ type: 'sap:reward', reward: kind });
        setState('playing');
        if (latest.current.paused) pauseNow();
        return true;
      },
      hitTest: (x: number, y: number) =>
        new Promise<HitAnswer | null>((resolve) => {
          if (!readyRef.current || page.opaque || !bridgeRef.current) {
            resolve(null);
            return;
          }
          hitIdRef.current += 1;
          const id = hitIdRef.current;
          hitWaitersRef.current.set(id, resolve);
          send({ type: 'sap:hit', x, y, id });
          setTimeout(() => {
            if (!hitWaitersRef.current.delete(id)) return;
            resolve(null);
          }, HIT_TIMEOUT_MS);
        }),
      listParts: () =>
        new Promise<PartBox[] | null>((resolve) => {
          if (!readyRef.current || page.opaque || !bridgeRef.current) {
            resolve(null);
            return;
          }
          hitIdRef.current += 1;
          const id = hitIdRef.current;
          partsWaitersRef.current.set(id, resolve);
          send({ type: 'sap:parts', id });
          setTimeout(() => {
            if (!partsWaitersRef.current.delete(id)) return;
            resolve(null);
          }, HIT_TIMEOUT_MS);
        }),
    }),
    [page.opaque],
  );

  return (
    <div
      className={className ? `game-host ${className}` : 'game-host'}
      data-state={state}
      data-held={mode === 'hold' ? 'true' : undefined}
      data-source={page.source}
      data-inline={page.inline ? 'true' : undefined}
      data-testid="game-host"
      aria-busy={state === 'loading'}
    >
      {src ? (
        <iframe
          ref={iframeRef}
          className="game-host__frame"
          src={src}
          title={title}
          // Per source (step 21): the engine player keeps its origin; a third-party build never does.
          sandbox={page.sandbox}
          allow={ENGINE_ALLOW}
          referrerPolicy="no-referrer"
          loading={loading}
          // Out of the Tab order: games take pointer and tilt input only, so a keyboard has nothing to
          // do inside the frame, and a cross-origin frame shows no focus ring of its own.
          tabIndex={-1}
        />
      ) : null}
    </div>
  );
}
