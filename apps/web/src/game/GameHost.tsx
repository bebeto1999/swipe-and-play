import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { HostBridge, type GameMessage, type Mode } from '@sap/engine/bridge';
import { GAMES_ORIGIN } from './origin';

/**
 * GameHost: one game in one sandboxed iframe on the game origin, driven over the postMessage
 * bridge (`@sap/engine` `HostBridge`). The feed treats every game alike through it: engine games
 * today, third-party games later (step 40), same messages.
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
}

/** Imperative controls for the few things that are actions, not state. */
export interface GameHostHandle {
  readonly state: GameHostState;
  /** Starts the game again in its current mode (`sap:restart`). */
  restart(): void;
  pause(): void;
  resume(): void;
}

export interface GameHostProps {
  /** The game JSON's URL; a relative one resolves against the feed page. */
  gameUrl: string;
  /**
   * Sent on `sap:ready` and whenever it changes: `preview` on the card, `play` after the Play tap.
   * `hold` sends nothing: the frame is loaded and ready for the mode that follows (the warm next card).
   */
  mode?: HostMode;
  /** `sap:pause` while true, `sap:resume` when it turns false again. */
  paused?: boolean;
  /** `eager` for the current card, `lazy` for the rest. */
  loading?: 'eager' | 'lazy';
  gamesOrigin?: string;
  /** Without `sap:ready` within this time the state is `error` (a late ready still recovers). */
  readyTimeoutMs?: number;
  /** The iframe's accessible name; the game's title. */
  title?: string;
  /** Adds `debug=1` to the player page (`window.__sapInputs` for tests). */
  debug?: boolean;
  className?: string;
  ref?: Ref<GameHostHandle>;
  onStateChange?: (state: GameHostState) => void;
  onReady?: (info: { needsVerticalInput: boolean }) => void;
  onScore?: (score: number) => void;
  onOver?: (result: GameOverResult) => void;
  onEvent?: (name: string, data: unknown) => void;
  onError?: (error: GameHostError) => void;
}

export const DEFAULT_READY_TIMEOUT_MS = 10_000;
/** What the engine player is allowed; third-party games (step 40) will drop `allow-same-origin`. */
export const ENGINE_SANDBOX = 'allow-scripts allow-same-origin';
/**
 * Sensors for tilt, and autoplay (step 19): the Play tap happens on the feed, not in the frame, so
 * the feed delegates its permission to start sound; the engine still starts none before `play`.
 */
export const ENGINE_ALLOW = 'accelerometer; gyroscope; autoplay';

/** The player page URL for a game: `<games origin>/play/?game=<absolute game URL>[&debug=1]`. */
export function playPageUrl(gamesOrigin: string, gameUrl: string, options: { debug?: boolean } = {}): string {
  const absolute = new URL(gameUrl, window.location.href).toString();
  const url = new URL('/play/', gamesOrigin);
  url.searchParams.set('game', absolute);
  if (options.debug) url.searchParams.set('debug', '1');
  return url.toString();
}

export function GameHost(props: GameHostProps) {
  const {
    gameUrl,
    mode = 'preview',
    paused = false,
    loading = 'eager',
    gamesOrigin = GAMES_ORIGIN,
    readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS,
    title = 'Game',
    debug = false,
    className,
    ref,
  } = props;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bridgeRef = useRef<HostBridge | null>(null);
  const readyRef = useRef(false);
  const sentModeRef = useRef<Mode | null>(null);
  const hiddenPausedRef = useRef(false);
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

  const src = useMemo(() => playPageUrl(gamesOrigin, gameUrl, { debug }), [gamesOrigin, gameUrl, debug]);

  const send = (message: Parameters<HostBridge['send']>[0]) => bridgeRef.current?.send(message);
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
    send({ type: 'sap:mode', mode: next });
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
    hiddenPausedRef.current = false;
    setState('loading');

    const bridge = new HostBridge({ gameOrigin: gamesOrigin, target, source: target });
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
      if (iframe.contentDocument === null) arm();
    };
    iframe.addEventListener('load', onLoad);

    const onMessage = (message: GameMessage) => {
      switch (message.type) {
        case 'sap:ready':
          readyRef.current = true;
          disarm();
          setState('ready');
          latest.current.onReady?.({ needsVerticalInput: message.needsVerticalInput ?? false });
          startMode(latest.current.mode ?? 'preview');
          break;
        case 'sap:score':
          latest.current.onScore?.(message.score);
          break;
        case 'sap:over':
          setState('over');
          latest.current.onOver?.({ score: message.score, seconds: message.seconds });
          break;
        case 'sap:event':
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
  }, [src, gamesOrigin, readyTimeoutMs, loading]);

  // A mode change after the handshake: the player restarts in the new mode (`hold`: it waits).
  // `sentModeRef` is reset when the hold begins so the mode that follows always goes out.
  useEffect(() => {
    if (mode === 'hold') sentModeRef.current = null;
    if (!readyRef.current || sentModeRef.current === mode) return;
    startMode(mode);
  }, [mode]);

  useEffect(() => {
    if (!readyRef.current) return;
    if (paused) pauseNow();
    else if (!hiddenPausedRef.current) resumeNow();
  }, [paused]);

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
    }),
    [],
  );

  return (
    <div className={className ? `game-host ${className}` : 'game-host'} data-state={state} data-held={mode === 'hold' ? 'true' : undefined} data-testid="game-host" aria-busy={state === 'loading'}>
      <iframe
        ref={iframeRef}
        className="game-host__frame"
        src={src}
        title={title}
        sandbox={ENGINE_SANDBOX}
        allow={ENGINE_ALLOW}
        referrerPolicy="no-referrer"
        loading={loading}
        // Out of the Tab order: the engine takes pointer and tilt input only, so a keyboard has
        // nothing to do inside the frame, and a cross-origin frame shows no focus ring of its own.
        tabIndex={-1}
      />
    </div>
  );
}
