import { t } from '@sap/shared/i18n';
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { HostBridge, type GameMessage, type Mode } from '@sap/shared/bridge';
import { CLIP_ANSWER_TIMEOUT_MS } from '@sap/shared/moments';
import { checkClipAnswer, type TakenClip } from './clip';
import { BUILD_PATH_RULE, STUDIO_GAME_PATH, isBuildPath, rewardKinds, type GameSource, type RewardKind } from '@sap/shared';
import { GAMES_ORIGIN } from './origin';

/**
 * GameHost: one game in one sandboxed iframe on the game origin, driven over the postMessage
 * bridge (`@sap/shared/bridge` `HostBridge`). The feed treats every game alike through it, one loading
 * path (`hostPage`): the game's build page (`build`, a root-relative path on the game origin: a catalog
 * build under `/builds/<id>/`, a studio game the review published under `/u/<id>/`), framed with
 * `THIRD_PARTY_SANDBOX`, the bridge in opaque mode (it accepts `'null'` only from this frame's own window
 * and posts to that window with `'*'`). Anything that resolves elsewhere is refused and the host shows the
 * error state.
 *
 * Branch app-without-engine (2026-12-08, the merge's step 9): the engine player page (`/play/`), its
 * `allow-scripts allow-same-origin` sandbox, the inline route (a game handed over as JSON with its pictures)
 * and the editor's seek, pace, hit test and parts went with the old engine. Every game is a build now,
 * whatever its `source` says: an entry without a known source is framed exactly like a submitted one, or
 * not at all (no build on the game origin). Nothing ever gets `allow-same-origin`.
 *
 * Isolation (see docs/game-host.md):
 * - The build lives on another origin (`GAMES_ORIGIN`), so the iframe is cross-origin.
 * - `sandbox="allow-scripts"` alone: scripts run in an opaque origin (no storage, no cookies, no
 *   same-origin reach into the game origin); the frame posts with origin `'null'`.
 * - `allow`: sensors (tilt input needs them in a cross-origin frame) and autoplay; no camera,
 *   microphone, payment, fullscreen or anything else. `referrerpolicy="no-referrer"`: the game
 *   learns nothing about the feed's URL.
 * - `loading`: eager for the current card, lazy for the others (the feed decides).
 * - Kill on exit: unmounting removes the element (the document unloads); the bridge, the timer and the
 *   listeners are dropped in the effect cleanup.
 * - Held (`mode="hold"`, step 11): the frame loads and the handshake completes, but no `sap:mode`
 *   goes out, so the game sits at `ready` and never runs a frame. The feed warms the next card
 *   this way; when the card becomes active the mode turns to `preview` and the same frame (no
 *   remount, no reload) starts at once. A game that was running when the mode turns to `hold` is
 *   paused (the card decides whether to keep or replace it).
 * - The ad hook (step 34): `onReady` passes the rewards the game declared (`sap:ready.rewards`),
 *   `onOver` the ones that game over can take; the handle's `reward()` sends `sap:reward` after a game
 *   over in play mode (the player watched a rewarded ad) and the run is `playing` again. No ad ever
 *   loads in a game frame: the host owns every ad slot.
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
  /** Play was tapped (`sap:wake`): called inside the tap itself, whether the game is ready or still loading, so that Safari lets it start its sound. */
  wake(): void;
  /**
   * Step 34, the ad hook: grants a reward the player watched a rewarded ad for (`sap:reward`), at a game
   * over in play mode only. The run goes on: the state is `playing` again. Returns whether it was sent.
   */
  reward(kind: RewardKind): boolean;
  /**
   * Part 6, "Share my run": at a game over, the last 10 to 20 s of the run from the frame's rolling recorder (`sap:clip`),
   * checked (`clip.ts`: that frame's own answer, a video Blob under the cap, its container true), or null: `keep` off, no
   * answer within `CLIP_ANSWER_TIMEOUT_MS`, a problem, or anything that does not check out. Never rejects.
   */
  takeClip(): Promise<TakenClip | null>;
}

export interface GameHostProps {
  /** Where the game comes from (step 21), reported on the wrapper (`data-source`); every game is framed the same way. */
  source?: GameSource;
  /** The game's build page: a root-relative path on the game origin (`/builds/<id>/`, `/u/<id>/`), from the catalog entry. */
  build?: string;

  /**
   * Sent on `sap:ready` and whenever it changes: `preview` on the card, `play` after the Play tap.
   * `hold` sends nothing: the frame is loaded and ready for the mode that follows (the warm next card).
   */
  mode?: HostMode;
  /** `sap:pause` while true, `sap:resume` when it turns false again. */
  paused?: boolean;
  /**
   * Step 32, the player's Sound setting off: `sap:sound {on: false}` goes out right after `sap:ready`
   * (before the first mode, so a run never makes a sound), and `sap:sound` with the new value whenever
   * it changes, so a running game follows at once. Unmuted by default (nothing is sent).
   */
  muted?: boolean;
  /**
   * Part 6: the rolling recorder on (`sap:keep {on: true}` right after `sap:ready`, before the first mode, and again
   * whenever it changes). The frame's recorder runs only during a run of play; off by default (nothing is sent).
   */
  keep?: boolean;
  /** `eager` for the current card, `lazy` for the rest. */
  loading?: 'eager' | 'lazy';
  gamesOrigin?: string;
  /** Without `sap:ready` within this time, or within `LOADED_READY_MS` of the page's load, the state is `error` (a late ready still recovers). */
  readyTimeoutMs?: number;
  /** The iframe's accessible name; the game's title. */
  title?: string;
  className?: string;
  /** Remix, rethought (2026-12-16): a remix's look, a CSS filter over the whole frame (`@sap/shared/remix` `REMIX_LOOKS`). */
  filter?: string;
  ref?: Ref<GameHostHandle>;
  onStateChange?: (state: GameHostState) => void;
  onReady?: (info: GameReadyInfo) => void;
  onScore?: (score: number) => void;
  onOver?: (result: GameOverResult) => void;
  onEvent?: (name: string, data: unknown) => void;
  onError?: (error: GameHostError) => void;
}

export const DEFAULT_READY_TIMEOUT_MS = 10_000;
/**
 * Once the frame has loaded, the game may take this long to say ready, not the whole timeout, which is for a download
 * (2026-12-28). A page the line lost ends in the browser's own error page: it fires `load` as a game does, and nothing else
 * tells the two apart. Measured on all 89 catalog games on a fast line: our engine's say ready by `load`, a Unity page at most
 * 2.6 s after it (and 5 s after its start in any case, whatever it still downloads).
 */
export const LOADED_READY_MS = 8_000;
/**
 * What every game frame is allowed (step 21, decided in step 8): scripts and nothing else. No
 * `allow-same-origin`, ever: the document gets an opaque origin (no storage, no cookies, no
 * same-origin reach into the game origin), and it posts with origin `'null'`.
 */
export const THIRD_PARTY_SANDBOX = 'allow-scripts';
/**
 * Sensors for tilt, and autoplay (step 19): the Play tap happens on the feed, not in the frame, so
 * the feed delegates its permission to start sound; a game still starts none before `play`.
 */
export const GAME_ALLOW = 'accelerometer; gyroscope; autoplay';

/**
 * A build's page as an absolute URL on the game origin, or null when `build` is not a root-relative
 * path (`isBuildPath`) or would resolve to any other origin: the feed never frames a page off the game
 * origin, whatever the catalog says.
 */
export function buildPageUrl(gamesOrigin: string, build: string | undefined): string | null {
  if (!isBuildPath(build)) return null;
  try {
    const origin = new URL(gamesOrigin).origin;
    const url = new URL(build, origin);
    // 2026-12-29: until this day a creator's page was kept for a year together with a policy under which no iPhone could play it: a new address,
    // so a phone that met it then asks again (the function serves the page whatever the query, apps/games/src/studioGames.ts).
    if (url.pathname.startsWith(STUDIO_GAME_PATH) && !url.search) url.search = '?p=2';
    return url.origin === origin ? url.toString() : null;
  } catch {
    return null;
  }
}

/** What GameHost loads for a game: the page and its sandbox, or why it refuses. */
export interface HostPage {
  /** The entry's source as given (absent when the entry says none). */
  source: GameSource | undefined;
  /** The iframe's `src`; null when the game cannot be framed (`problem` says why). */
  src: string | null;
  /** Always `THIRD_PARTY_SANDBOX`. */
  sandbox: typeof THIRD_PARTY_SANDBOX;
  problem?: string;
}

/**
 * The one loading path: the build's own page on the game origin with `THIRD_PARTY_SANDBOX`, for every
 * source (an entry without a known source included); without a build on the game origin, nothing is framed.
 */
export function hostPage(options: { gamesOrigin: string; source?: GameSource; build?: string }): HostPage {
  const { source } = options;
  const src = buildPageUrl(options.gamesOrigin, options.build);
  return src
    ? { source, src, sandbox: THIRD_PARTY_SANDBOX }
    : { source, src: null, sandbox: THIRD_PARTY_SANDBOX, problem: `The ${source ?? 'catalog'} game names no build on the game origin (${BUILD_PATH_RULE})` };
}

export function GameHost(props: GameHostProps) {
  const {
    source,
    build,
    mode = 'preview',
    paused = false,
    muted = false,
    keep = false,
    loading = 'eager',
    gamesOrigin = GAMES_ORIGIN,
    readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS,
    title = t('Game'),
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
  // Part 6: the keep setting the frame was last told (null: nothing sent, the recorder's own default: off), and the clip
  // requests waiting for their answer (by id).
  const sentKeepRef = useRef<boolean | null>(null);
  const clipIdRef = useRef(0);
  const clipWaitersRef = useRef(new Map<number, (message: GameMessage | null) => void>());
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

  const page = useMemo(() => hostPage({ gamesOrigin, source, build }), [gamesOrigin, source, build]);
  const { src } = page;

  const send = (message: Parameters<HostBridge['send']>[0]) => bridgeRef.current?.send(message);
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
    sentSoundRef.current = null;
    sentKeepRef.current = null;
    hiddenPausedRef.current = false;
    setState('loading');

    // The frame is opaque: the bridge takes `'null'` from this frame's window and no other.
    const bridge = new HostBridge({ gameOrigin: gamesOrigin, target, source: target, opaque: true });
    bridgeRef.current = bridge;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const disarm = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const arm = (ms = readyTimeoutMs) => {
      if (timer !== null || readyRef.current) return;
      timer = setTimeout(() => {
        timer = null;
        if (readyRef.current) return;
        setState('error');
        latest.current.onError?.({ kind: 'ready-timeout', message: `The game did not say ready within ${ms} ms` });
      }, ms);
    };
    // An eager frame is loading now. A lazy one loads when it nears the viewport: the clock starts
    // at its first cross-origin document (`contentDocument` is null once the game origin is in).
    if (loading === 'eager') arm();
    const onLoad = () => {
      if (iframe.contentDocument !== null) return; // not the game origin's page yet
      disarm();
      arm(Math.min(readyTimeoutMs, LOADED_READY_MS));
    };
    iframe.addEventListener('load', onLoad);

    const onMessage = (message: GameMessage) => {
      switch (message.type) {
        case 'sap:ready':
          readyRef.current = true;
          disarm();
          setState('ready');
          latest.current.onReady?.({ needsVerticalInput: message.needsVerticalInput ?? false, rewards: rewardKinds(message.rewards) });
          // Step 32: sound off goes out before the first mode, so the run starts silent.
          if (latest.current.muted) sendSound(false);
          // Part 6: the rolling recorder before the first mode too, so a run of play is kept from its start.
          if (latest.current.keep) {
            send({ type: 'sap:keep', on: true });
            sentKeepRef.current = true;
          }
          startMode(latest.current.mode ?? 'preview');
          break;
        case 'sap:score':
          latest.current.onScore?.(message.score);
          break;
        case 'sap:over':
          setState('over');
          latest.current.onOver?.({ score: message.score, seconds: message.seconds, ...(message.rewards ? { rewards: rewardKinds(message.rewards) } : {}) });
          break;
        case 'sap:clip': {
          // Part 6: the answer to one of this host's own requests (the bridge took it from this frame's window only).
          const waiter = clipWaitersRef.current.get(message.id);
          clipWaitersRef.current.delete(message.id);
          waiter?.(message);
          break;
        }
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

    const waiters = clipWaitersRef.current;
    return () => {
      off();
      bridge.close();
      disarm();
      // A page that goes takes its clip requests with it: each answers null.
      for (const waiter of waiters.values()) waiter(null);
      waiters.clear();
      iframe.removeEventListener('load', onLoad);
      document.removeEventListener('visibilitychange', onVisibility);
      bridgeRef.current = null;
      readyRef.current = false;
    };
    // The handlers read the latest props through `latest`; only the page identity restarts this.
  }, [src, gamesOrigin, readyTimeoutMs, loading]);

  // A game that cannot be framed (an entry whose build is not on the game origin, or names none): no
  // iframe at all, the error state at once.
  useEffect(() => {
    if (src !== null) return;
    setState('error');
    latest.current.onError?.({ kind: 'load-error', message: page.problem ?? 'The game cannot be framed', data: { source: page.source, build: latest.current.build } });
  }, [src]);

  // A mode change after the handshake: the game restarts in the new mode (`hold`: it waits).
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

  // Step 32: the Sound setting changed after the handshake: the game follows at once, running or not.
  useEffect(() => {
    if (!readyRef.current) return;
    const on = !muted;
    if (sentSoundRef.current === on || (sentSoundRef.current === null && on)) return;
    sendSound(on);
  }, [muted]);

  // Part 6: the Keep setting changed after the handshake: the frame's recorder follows (it starts with the next run).
  useEffect(() => {
    if (!readyRef.current) return;
    const on = keep === true;
    if (sentKeepRef.current === on || (sentKeepRef.current === null && !on)) return;
    send({ type: 'sap:keep', on });
    sentKeepRef.current = on;
  }, [keep]);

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
      // Before the game is ready too: what counts is the moment of the tap.
      wake: () => send({ type: 'sap:wake' }),
      reward: (kind: RewardKind) => {
        if (!readyRef.current || stateRef.current !== 'over' || latest.current.mode !== 'play') return false;
        send({ type: 'sap:reward', reward: kind });
        setState('playing');
        if (latest.current.paused) pauseNow();
        return true;
      },
      takeClip: () => {
        if (!readyRef.current || sentKeepRef.current !== true || !bridgeRef.current) return Promise.resolve(null);
        clipIdRef.current += 1;
        const id = clipIdRef.current;
        const waiters = clipWaitersRef.current;
        return new Promise<GameMessage | null>((resolve) => {
          const timer = setTimeout(() => {
            waiters.delete(id);
            resolve(null);
          }, CLIP_ANSWER_TIMEOUT_MS);
          waiters.set(id, (message) => {
            clearTimeout(timer);
            resolve(message);
          });
          send({ type: 'sap:clip', id });
        }).then((message) => (message ? checkClipAnswer(message) : null), () => null);
      },
    }),
    [],
  );

  return (
    <div
      className={className ? `game-host ${className}` : 'game-host'}
      data-state={state}
      data-held={mode === 'hold' ? 'true' : undefined}
      data-source={page.source}
      data-testid="game-host"
      aria-busy={state === 'loading'}
    >
      {src ? (
        <iframe
          ref={iframeRef}
          className="game-host__frame"
          src={src}
          title={title}
          // Every game (step 21; the old engine's own sandbox went with it): scripts alone, an opaque origin.
          sandbox={page.sandbox}
          allow={GAME_ALLOW}
          referrerPolicy="no-referrer"
          loading={loading}
          style={props.filter ? { filter: props.filter } : undefined}
          // Out of the Tab order: games take pointer and tilt input only, so a keyboard has nothing to
          // do inside the frame, and a cross-origin frame shows no focus ring of its own.
          tabIndex={-1}
        />
      ) : null}
    </div>
  );
}
