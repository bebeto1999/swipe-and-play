/**
 * The `score` signal (step 16): a game reports its score with every point (`sap:score`), far too
 * often for an event each. The reporter keeps the latest and emits it once the score has been still
 * for `SCORE_DEBOUNCE_MS` (a burst becomes one event); `flush()` emits a pending score at once (the
 * card calls it before the run's `play-exit`, so the last score of a run always precedes its exit);
 * the same score is never emitted twice in a row.
 */
export const SCORE_DEBOUNCE_MS = 2000;

export interface ScoreReporter {
  report(score: number): void;
  /** Emits the pending score now, if any. */
  flush(): void;
  /** A new run: nothing pending, nothing emitted yet. */
  reset(): void;
}

export function createScoreReporter(emit: (score: number) => void, waitMs: number = SCORE_DEBOUNCE_MS): ScoreReporter {
  let pending: number | null = null;
  let emitted: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const flush = () => {
    stop();
    if (pending === null) return;
    const score = pending;
    pending = null;
    if (score === emitted) return;
    emitted = score;
    emit(score);
  };
  return {
    report(score) {
      if (!Number.isFinite(score)) return;
      pending = score;
      stop();
      timer = setTimeout(flush, waitMs);
    },
    flush,
    reset() {
      stop();
      pending = null;
      emitted = null;
    },
  };
}
