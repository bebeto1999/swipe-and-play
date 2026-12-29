/**
 * When has the feed's scroller come to rest? (step 14) The active card is the item the scroller
 * has SETTLED on, and during play the rest position decides whether a swipe leaves. Chrome and
 * Firefox say so with `scrollend`, which by its definition waits for the gesture to end. Where it is
 * missing (Safari) the feed used to count a quiet spell after the last `scroll` event as a settle,
 * which fires under a finger that rests mid-drag during play and would glide the scroller back under
 * it. This tracker is the one place that decides, for both paths:
 * - `ended()` (a `scrollend`): settle at once, and drop the timer that stands behind it (a longer one, 2026-12-29).
 * - `scrolled()` (a `scroll` event, timer path): arm `settleMs`; when it fires with a finger down the
 *   settle is deferred and the timer re-armed, until the finger lifts (then a fresh `settleMs`, so a
 *   fling that follows the lift is waited out) or until the rest has lasted `restMaxMs`, the safety
 *   cap against a lift the page never saw (then the settle goes through as before).
 * - `finger(id, down)`: a finger on `id`: the feed's own document, or a game frame, which reports
 *   its touches over the bridge (`sap:event finger`) because a touch that starts over a cross-origin
 *   frame is invisible to the page. Several fingers are fine: the set must be empty to settle.
 * Nothing here touches the scroll itself.
 */
export interface SettleTracker {
  /** The scroller moved (a `scroll` event): on the timer path, and behind `scrollend` should it never come. */
  scrolled(): void;
  /** The browser says the scroll is over (`scrollend`): settles at once. */
  ended(): void;
  /** A finger went down (`down`) or up on `id`. */
  finger(id: string, down: boolean): void;
  /** Whether any finger is known to be down. */
  readonly fingers: number;
  /** Drops the timer. */
  dispose(): void;
}

export interface SettleOptions {
  /** Without `scrollend`, the scroller counts as settled this long after its last scroll event. */
  settleMs: number;
  /** A finger may defer the settle this long at most. */
  restMaxMs: number;
  now?: () => number;
}

export function createSettleTracker(commit: () => void, options: SettleOptions): SettleTracker {
  const now = options.now ?? (() => performance.now());
  const fingers = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  // A scroll happened that has not been committed yet.
  let pending = false;
  // When the first settle was deferred under a finger, for the rest cap.
  let deferredSince: number | null = null;

  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const settle = () => {
    pending = false;
    deferredSince = null;
    commit();
  };
  const fire = () => {
    timer = null;
    if (!pending) return;
    if (fingers.size > 0) {
      deferredSince ??= now();
      if (now() - deferredSince < options.restMaxMs) {
        arm();
        return;
      }
    }
    settle();
  };
  const arm = () => {
    clear();
    timer = setTimeout(fire, options.settleMs);
  };

  return {
    scrolled() {
      pending = true;
      arm();
    },
    ended() {
      clear();
      settle();
    },
    finger(id, down) {
      if (down) {
        fingers.add(id);
        return;
      }
      fingers.delete(id);
      // The lift may start a fling: wait for the scroll to go quiet again.
      if (fingers.size === 0 && pending) arm();
    },
    get fingers() {
      return fingers.size;
    },
    dispose: clear,
  };
}
