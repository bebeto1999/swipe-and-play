/**
 * Load-time and preview measurements for the feed (steps 11 and 12): how long a card takes from
 * the moment it settles on screen until its game draws, how long Play takes to show its first
 * frame, and how much of each card's preview was watched. The samples are kept in a small ring
 * buffer and, in dev or with `?debug=1`, on `window.__sapPerf` so the e2e and a DevTools console
 * can read them; each sample is also a `performance.measure` so the Performance panel shows it.
 * No event sink exists yet (events are step 16): `subscribe` is the hook that step will use to
 * forward samples, and `preview-watch` is the ranking signal it lifts into the event schema.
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
 */
export type PerfMetric = 'warm-ready' | 'preview-ready' | 'time-to-play' | 'preview-watch';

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
  /** `preview-watch` only. */
  watch?: PreviewWatch;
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
}

export function createPerf(options: PerfOptions = {}): Perf {
  const now = options.now ?? (() => performance.now());
  const size = options.size ?? PERF_RING_SIZE;
  const timeline = options.timeline === undefined ? (typeof performance !== 'undefined' && typeof performance.measure === 'function' ? performance : null) : options.timeline;
  const ring: PerfSample[] = [];
  const listeners = new Set<(sample: PerfSample) => void>();
  let settled: { gameId: string; at: number; warm: boolean } | null = null;
  let tapped: { gameId: string; at: number } | null = null;
  let visit: { gameId: string; at: number; kind: PreviewKind } | null = null;
  const warmStarts = new Map<string, number>();

  const record = (metric: PerfMetric, gameId: string, from: number, warm: boolean, watch?: PreviewWatch) => {
    const at = now();
    const sample: PerfSample = { metric, gameId, ms: Math.round((at - from) * 10) / 10, warm, at };
    if (watch) sample.watch = watch;
    ring.push(sample);
    if (ring.length > size) ring.splice(0, ring.length - size);
    try {
      timeline?.measure(`sap:${metric}`, { start: from, end: at, detail: watch ? { gameId, warm, watch } : { gameId, warm } });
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
      record('preview-watch', gameId, at, false, previewWatch(now() - at, kind, ended, clipSeconds));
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
