/**
 * Load-time measurements for the feed (step 11): how long a card takes from the moment it settles
 * on screen until its game draws, and how long Play takes to show its first frame. The numbers
 * are kept in a small ring buffer and, in dev or with `?debug=1`, on `window.__sapPerf` so the e2e
 * and a DevTools console can read them; each sample is also a `performance.measure` so the
 * Performance panel shows it. No event sink exists yet (events are step 16): `subscribe` is the
 * hook that step will use to forward samples.
 *
 * Metrics:
 * - `warm-ready`: a held (warm) frame, from its mount to `sap:ready`: the load the preload hides.
 * - `preview-ready`: from the card settling (scrollend or a key move, or the feed's first render)
 *   to the game's first preview frame (`sap:event first-frame`), `warm` when the card was held.
 * - `time-to-play`: from the Play tap to the first frame in play mode.
 */
export type PerfMetric = 'warm-ready' | 'preview-ready' | 'time-to-play';

export interface PerfSample {
  metric: PerfMetric;
  gameId: string;
  /** Milliseconds, rounded to a tenth. */
  ms: number;
  /** The card was the warm next card when it settled (preview-ready only; false otherwise). */
  warm: boolean;
  /** `performance.now()` when the sample ended. */
  at: number;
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
  samples(): readonly PerfSample[];
  last(metric: PerfMetric): PerfSample | undefined;
  subscribe(listener: (sample: PerfSample) => void): () => void;
  clear(): void;
}

export const PERF_RING_SIZE = 64;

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
  const warmStarts = new Map<string, number>();

  const record = (metric: PerfMetric, gameId: string, from: number, warm: boolean) => {
    const at = now();
    const sample: PerfSample = { metric, gameId, ms: Math.round((at - from) * 10) / 10, warm, at };
    ring.push(sample);
    if (ring.length > size) ring.splice(0, ring.length - size);
    try {
      timeline?.measure(`sap:${metric}`, { start: from, end: at, detail: { gameId, warm } });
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
      warmStarts.clear();
    },
  };
}

/** The app's one ring. */
export const perf: Perf = createPerf();

declare global {
  interface Window {
    /** The feed's load-time samples, in dev or with `?debug=1` (see `apps/web/src/perf/perf.ts`). */
    __sapPerf?: Perf;
  }
}

/** Puts the ring on `window.__sapPerf` for the e2e and the console. Idempotent. */
export function exposePerf(target: Window = window, ring: Perf = perf): void {
  target.__sapPerf = ring;
}
