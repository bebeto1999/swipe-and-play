/**
 * Load-time and preview measurements for the feed (steps 11 and 12): how long a card takes from
 * the moment it settles on screen until its game draws, how long Play takes to show its first
 * frame, and how much of each card's preview was watched. The samples are kept in a small ring
 * buffer and, in dev or with `?debug=1`, on `window.__sapPerf` so the e2e and a DevTools console
 * can read them; each sample is also a `performance.measure` so the Performance panel shows it.
 * Step 16: the ranking samples (`preview-watch`, `play-start`, `hold-20s`, `replay`, `play-exit`)
 * are lifted into the event pipeline by `events/fromPerf.ts` (`liftPerf`), which is how they reach
 * `track`; the load-time metrics (`warm-ready`, `preview-ready`, `time-to-play`) stay here as dev
 * diagnostics. The ring is the play session's clock; its own copy of the ranking samples is for the
 * e2e and the console, and retires once the events carry everything the specs read (step 25).
 *
 * Metrics:
 * - `warm-ready`: a held (warm) frame, from its mount to `sap:ready`: the load the preload hides.
 * - `preview-ready`: from the card settling (scrollend or a key move, or the feed's first render)
 *   to the game's first preview frame (`sap:event first-frame`), `warm` when the card was held.
 * - `time-to-play`: from the Play tap to the first frame in play mode.
 * - `preview-watch` (step 12): one per card visit, when the preview ends (the card leaves, or Play
 *   starts the game). `ms` is how long the preview was on screen; `watch` says what it was
 *   (`clip`, the `live` engine preview, or the still `poster`), the `seconds` it was measured
 *   against (the clip's length; `WATCH_CAP_SECONDS` for the others), the `ratio` ms / seconds
 *   capped at 1, `skipped` when the visit lasted under `SKIP_UNDER_MS`, and how it `ended`.
 * - `play-start` (step 14): a play session opened: Play, or Play again (then a `replay` sample
 *   precedes it). A point event: `ms` is 0. The card stops the clock at once and starts it with the
 *   game's first picture (2026-12-28): a wait for a slow line is not play, and earns no hold.
 * - `replay` (step 14): Play again was used (the yes signal). A point event, `ms` 0.
 * - `play-exit` (step 14): the play session closed, once and only once. `ms` is the time played with
 *   every pause excluded (the peek, the grace, Escape and the handle, a hidden tab); `exit` says
 *   why (`reason`), `secondsPlayed` (tenths), `exitSecond` (the whole second of play at which the
 *   player left: where players swipe out, for creator analytics), the `score` when the game ended
 *   itself, and the two board flags: `swipeOutUnder5s` (the player left the game before it ended,
 *   under `EXIT_STRONG_NO_SECONDS` of play, and did not replay: the strong no) and `heldPast20s`
 *   (play reached `HELD_YES_SECONDS`: the key yes). The reasons: `over` (the game ended on its own,
 *   written at `sap:over`), `swipe` (the feed moved on from the run, by finger or key, and the
 *   player did not come back within the grace: written when the grace runs out or the card leaves
 *   the DOM), `next` (the player stopped the run in place and paged on with Next or a second
 *   Escape), `escape` / `handle` (the player stopped the run in place with Escape or the edge handle
 *   and dropped it another way: Play again (`replayed`), a swipe away whose grace ran out, or the
 *   card leaving the DOM). A Resume, or a swipe back within the grace, closes nothing: the same
 *   session goes on and its clock resumes. Step 16 lifts these into the event schema.
 * - `hold-20s` (step 16): the open session reached `HELD_YES_SECONDS` of play, pauses excluded: a
 *   timer per running session, stopped by every pause and re-armed for the rest on resume; written
 *   once per session, at the moment it happens (or at the exit, before `play-exit`, when a throttled
 *   timer has not fired yet), so it is present exactly when the exit says `heldPast20s`. `ms` is the
 *   time played.
 *
 * Every sample carries `who` (step 15): the visitor's guest id from `identity/guest.ts` (the account
 * id once step 24 upgrades the guest), so step 16 can attribute events. Nothing else about the
 * visitor is recorded.
 */
import { who as currentWho } from '../identity/guest';

export type PerfMetric = 'warm-ready' | 'preview-ready' | 'time-to-play' | 'preview-watch' | 'play-start' | 'play-exit' | 'replay' | 'hold-20s';

/**
 * Why a play session ended (see the file comment). `back` (step 18): the player left a game the grid
 * opened, by its Back control, Escape, the browser's Back, or the player closing with the run open.
 */
export type ExitReason = 'swipe' | 'handle' | 'escape' | 'next' | 'over' | 'back';

export interface PlayExit {
  reason: ExitReason;
  /** Time played, pauses excluded, in seconds to a tenth. */
  secondsPlayed: number;
  /** The whole second of play at which the player left: `Math.floor(secondsPlayed)`. */
  exitSecond: number;
  /** The last score the game reported in the run (at `over`, the final one); absent when it reported none. */
  score?: number;
  /** Left before the game ended, under `EXIT_STRONG_NO_SECONDS` of play, not replayed: the strong no. */
  swipeOutUnder5s: boolean;
  /** Play reached `HELD_YES_SECONDS`: the key yes signal. */
  heldPast20s: boolean;
  /** Play again closed this session (a `replay` sample follows). */
  replayed: boolean;
}

/** What a card shows before its game runs. */
export type PreviewKind = 'clip' | 'live' | 'poster';
/** Why a preview ended: the card left the screen, or Play started the game. */
export type PreviewEnd = 'left' | 'play';

export interface PreviewWatch {
  kind: PreviewKind;
  /** The length the watch time is measured against, in seconds. */
  seconds: number;
  /** Watched time over `seconds`, 0 to 1. */
  ratio: number;
  /** The visit lasted under `SKIP_UNDER_MS`: a flick past the card. */
  skipped: boolean;
  ended: PreviewEnd;
}

export interface PerfSample {
  metric: PerfMetric;
  gameId: string;
  /** Milliseconds, rounded to a tenth. */
  ms: number;
  /** The card was the warm next card when it settled (preview-ready only; false otherwise). */
  warm: boolean;
  /** `performance.now()` when the sample ended. */
  at: number;
  /** Who it was (step 15): the guest id, or the account id after step 24's upgrade. Never a name or an email. */
  who: string;
  /** `preview-watch` only. */
  watch?: PreviewWatch;
  /** `play-exit` only. */
  exit?: PlayExit;
}

export interface Perf {
  /** The active card changed to `gameId` (null for the closing card); `warm` when it was the held next card. */
  settle(gameId: string | null, warm: boolean): void;
  /** A held frame mounted for `gameId`. */
  warmMounted(gameId: string): void;
  /** The held frame for `gameId` said ready. */
  warmReady(gameId: string): void;
  /** The game drew its first frame in `mode`. */
  firstFrame(gameId: string, mode: unknown): void;
  /** Play was tapped on the active card. */
  playTapped(gameId: string): void;
  /** The card for `gameId` is on screen with its preview (`kind`): the watch clock starts. A repeat for the same game is ignored. */
  previewShown(gameId: string, kind: PreviewKind): void;
  /**
   * The preview for `gameId` is over: records `preview-watch`. `clipSeconds` is the clip's length
   * when known (a clip without one counts as `PREVIEW_DEFAULT_SECONDS`); ignored unless the kind is `clip`.
   */
  previewEnded(gameId: string, ended: PreviewEnd, clipSeconds?: number): void;
  /** A play session opens for `gameId` (Play or Play again): records `play-start`, the clock runs. An open session for the same game is dropped unrecorded. */
  playStarted(gameId: string): void;
  /** The game of `gameId` holds still: its clock stops. Ignored without an open, running session. */
  playPaused(gameId: string): void;
  /** The game of `gameId` goes on: its clock runs again. Ignored without an open, paused session. */
  playResumed(gameId: string): void;
  /**
   * The play session of `gameId` is over for good: records `play-exit` once and closes it (a second
   * call, or one without a session, records nothing). Returns the exit, or undefined when nothing was open.
   */
  playExited(gameId: string, reason: ExitReason, options?: { score?: number; replayed?: boolean }): PlayExit | undefined;
  /** The play session of `gameId` came to nothing (the player never saw the game, or it failed): closed unrecorded, no hold, no exit. */
  playDropped(gameId: string): void;
  /** Play again was used on `gameId`: records `replay`. */
  replay(gameId: string): void;
  samples(): readonly PerfSample[];
  last(metric: PerfMetric): PerfSample | undefined;
  subscribe(listener: (sample: PerfSample) => void): () => void;
  clear(): void;
}

export const PERF_RING_SIZE = 64;
/** The live preview and the poster have no length: their watch ratio is measured against this. */
export const WATCH_CAP_SECONDS = 10;
/** A clip whose length is unknown counts as this long (the schema's default). */
export const PREVIEW_DEFAULT_SECONDS = 8;
/** A visit shorter than this is a skip. */
export const SKIP_UNDER_MS = 1000;
/** A play left (not ended, not replayed) under this many seconds is the board's strong no. */
export const EXIT_STRONG_NO_SECONDS = 5;
/** Play that reaches this many seconds is the board's key yes signal. */
export const HELD_YES_SECONDS = 20;

/** The exit figures for a session that played `playedMs` (pauses excluded). Pure. */
export function playExit(playedMs: number, reason: ExitReason, options: { score?: number; replayed?: boolean } = {}): PlayExit {
  const played = Math.max(0, playedMs);
  const secondsPlayed = Math.round(played / 100) / 10;
  const replayed = options.replayed === true;
  const exit: PlayExit = {
    reason,
    secondsPlayed,
    exitSecond: Math.floor(played / 1000),
    swipeOutUnder5s: reason !== 'over' && !replayed && played < EXIT_STRONG_NO_SECONDS * 1000,
    heldPast20s: played >= HELD_YES_SECONDS * 1000,
    replayed,
  };
  if (typeof options.score === 'number') exit.score = options.score;
  return exit;
}

/** The watch figures for a preview that was on screen `watchedMs`. Pure. */
export function previewWatch(watchedMs: number, kind: PreviewKind, ended: PreviewEnd, clipSeconds?: number): PreviewWatch {
  const seconds = kind === 'clip' ? (typeof clipSeconds === 'number' && Number.isFinite(clipSeconds) && clipSeconds > 0 ? clipSeconds : PREVIEW_DEFAULT_SECONDS) : WATCH_CAP_SECONDS;
  const watched = Math.max(0, watchedMs);
  const ratio = Math.min(1, Math.round((watched / (seconds * 1000)) * 1000) / 1000);
  return { kind, seconds, ratio, skipped: watched < SKIP_UNDER_MS, ended };
}

export interface PerfOptions {
  now?: () => number;
  size?: number;
  /** Where `performance.measure` goes; the page's `performance` by default, null for none. */
  timeline?: Pick<Performance, 'measure'> | null;
  /** The id stamped on every sample as `who`; the app's guest (`identity/guest.ts`) by default. */
  who?: () => string;
  /** The hold timer's clock; the page's `setTimeout` / `clearTimeout` by default (tests use fake timers). */
  timers?: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
}

const pageTimers = {
  set: (fn: () => void, ms: number): unknown => setTimeout(fn, ms),
  clear: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createPerf(options: PerfOptions = {}): Perf {
  const now = options.now ?? (() => performance.now());
  const who = options.who ?? currentWho;
  const size = options.size ?? PERF_RING_SIZE;
  const timeline = options.timeline === undefined ? (typeof performance !== 'undefined' && typeof performance.measure === 'function' ? performance : null) : options.timeline;
  const ring: PerfSample[] = [];
  const listeners = new Set<(sample: PerfSample) => void>();
  let settled: { gameId: string; at: number; warm: boolean } | null = null;
  let tapped: { gameId: string; at: number } | null = null;
  let visit: { gameId: string; at: number; kind: PreviewKind } | null = null;
  const warmStarts = new Map<string, number>();
  const timers = options.timers ?? pageTimers;
  const HOLD_MS = HELD_YES_SECONDS * 1000;
  // Open play sessions by game: the time played so far and, while running, when the clock last started;
  // whether `hold-20s` was written, and the timer that will write it.
  type Session = { playedMs: number; runningSince: number | null; held: boolean; timer: unknown };
  const sessions = new Map<string, Session>();
  const playedOf = (session: Session) => session.playedMs + (session.runningSince === null ? 0 : now() - session.runningSince);
  const disarm = (session: Session) => {
    if (session.timer !== null) timers.clear(session.timer);
    session.timer = null;
  };
  const held = (gameId: string, session: Session, played: number) => {
    session.held = true;
    disarm(session);
    record('hold-20s', gameId, now() - played, false);
  };
  // While the session runs, a timer for the play time it still lacks; a pause disarms it.
  const arm = (gameId: string, session: Session) => {
    disarm(session);
    if (session.held || session.runningSince === null) return;
    session.timer = timers.set(() => {
      session.timer = null;
      if (sessions.get(gameId) !== session || session.held || session.runningSince === null) return;
      const played = playedOf(session);
      if (played >= HOLD_MS - 1) held(gameId, session, played);
      else arm(gameId, session); // early by the injected clock: wait for the rest
    }, Math.max(0, HOLD_MS - playedOf(session)));
  };

  const record = (metric: PerfMetric, gameId: string, from: number, warm: boolean, extra: { watch?: PreviewWatch; exit?: PlayExit } = {}) => {
    const at = now();
    const sample: PerfSample = { metric, gameId, ms: Math.round((at - from) * 10) / 10, warm, at, who: who() };
    if (extra.watch) sample.watch = extra.watch;
    if (extra.exit) sample.exit = extra.exit;
    ring.push(sample);
    if (ring.length > size) ring.splice(0, ring.length - size);
    try {
      timeline?.measure(`sap:${metric}`, { start: from, end: at, detail: { gameId, warm, ...extra } });
    } catch {
      // An older timeline without the options form: the sample is still in the ring.
    }
    for (const listener of listeners) listener(sample);
  };

  return {
    settle(gameId, warm) {
      settled = gameId ? { gameId, at: now(), warm } : null;
      tapped = null;
    },
    warmMounted(gameId) {
      warmStarts.set(gameId, now());
    },
    warmReady(gameId) {
      const from = warmStarts.get(gameId);
      if (from === undefined) return;
      warmStarts.delete(gameId);
      record('warm-ready', gameId, from, true);
    },
    firstFrame(gameId, mode) {
      if (mode === 'preview' && settled?.gameId === gameId) {
        record('preview-ready', gameId, settled.at, settled.warm);
        settled = null;
      } else if (mode === 'play' && tapped?.gameId === gameId) {
        record('time-to-play', gameId, tapped.at, false);
        tapped = null;
      }
    },
    playTapped(gameId) {
      tapped = { gameId, at: now() };
    },
    previewShown(gameId, kind) {
      if (visit?.gameId === gameId) return;
      visit = { gameId, at: now(), kind };
    },
    previewEnded(gameId, ended, clipSeconds) {
      if (visit?.gameId !== gameId) return;
      const { at, kind } = visit;
      visit = null;
      record('preview-watch', gameId, at, false, { watch: previewWatch(now() - at, kind, ended, clipSeconds) });
    },
    playStarted(gameId) {
      const at = now();
      const open = sessions.get(gameId);
      if (open) disarm(open);
      const session: Session = { playedMs: 0, runningSince: at, held: false, timer: null };
      sessions.set(gameId, session);
      record('play-start', gameId, at, false);
      arm(gameId, session);
    },
    playPaused(gameId) {
      const session = sessions.get(gameId);
      if (!session || session.runningSince === null) return;
      session.playedMs += now() - session.runningSince;
      session.runningSince = null;
      disarm(session);
    },
    playResumed(gameId) {
      const session = sessions.get(gameId);
      if (!session || session.runningSince !== null) return;
      session.runningSince = now();
      arm(gameId, session);
    },
    playExited(gameId, reason, options) {
      const session = sessions.get(gameId);
      if (!session) return undefined;
      disarm(session);
      const at = now();
      const played = session.playedMs + (session.runningSince === null ? 0 : at - session.runningSince);
      // A timer the page throttled (or one that never got to run): the hold is written before the exit that reports it.
      if (!session.held && played >= HOLD_MS) held(gameId, session, played);
      sessions.delete(gameId);
      const exit = playExit(played, reason, options);
      record('play-exit', gameId, at - played, false, { exit });
      return exit;
    },
    playDropped(gameId) {
      const session = sessions.get(gameId);
      if (!session) return;
      disarm(session);
      sessions.delete(gameId);
    },
    replay(gameId) {
      record('replay', gameId, now(), false);
    },
    samples: () => ring.slice(),
    last: (metric) => ring.filter((s) => s.metric === metric).at(-1),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    clear() {
      ring.length = 0;
      settled = null;
      tapped = null;
      visit = null;
      warmStarts.clear();
      for (const session of sessions.values()) disarm(session);
      sessions.clear();
    },
  };
}

/** The app's one ring. */
export const perf: Perf = createPerf();

declare global {
  interface Window {
    /** The feed's load-time and preview samples, in dev or with `?debug=1` (see `apps/web/src/perf/perf.ts`). */
    __sapPerf?: Perf;
  }
}

/** Puts the ring on `window.__sapPerf` for the e2e and the console. Idempotent. */
export function exposePerf(target: Window = window, ring: Perf = perf): void {
  target.__sapPerf = ring;
}
