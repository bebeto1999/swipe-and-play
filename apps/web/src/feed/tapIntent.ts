import { useEffect, useRef, useState } from 'react';

/**
 * v1.1 step 4 (`soclite`): tapping the preview starts the game, like the Play pill (the pill stays the
 * hint, and the keyboard's way in: the tap layer is not a control). The card lays a transparent layer
 * over its screen while it shows its preview, never in play (a tap then is the game's), and hands the
 * layer's clicks to this recogniser. A click is the browser's own tap: a pan (the feed's swipe) or a
 * pinch never makes one, and the layer's `touch-action: pan-y pinch-zoom` leaves no double-tap-zoom
 * wait in front of it.
 *
 * Ready for step 6's double tap to like (in preview, never in play) without rework: today the card
 * passes `onSingle` only, so a tap fires at once. Given `onDouble`, a tap waits `DOUBLE_TAP_MS` for a
 * second one within `DOUBLE_TAP_SLOP_PX` of it: a second tap there is the double (the single never
 * fires), none is the single, a second tap far away settles the first as a single and is dropped (one
 * gesture, one answer: the preview is ending). The layer, the click source and the card's `play()`
 * stay as they are; step 6 adds the handler (and, for the heart, the point the double landed on).
 */
export const DOUBLE_TAP_MS = 280;
export const DOUBLE_TAP_SLOP_PX = 40;

export interface TapPoint {
  x: number;
  y: number;
}

export interface TapHandlers {
  /** A single tap (at once without `onDouble`; after `DOUBLE_TAP_MS` with it). */
  onSingle(at: TapPoint): void;
  /** Step 6's double tap. Absent: every tap is a single, at once. */
  onDouble?(at: TapPoint): void;
}

export interface TapTimers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface TapIntentOptions {
  doubleMs?: number;
  slopPx?: number;
  timers?: TapTimers;
}

export interface TapIntent {
  /** One tap (a click) at a point of the screen. */
  tap(at: TapPoint): void;
  /** Drops a single still waiting for its second tap (the preview went: the card left, or Play was pressed). */
  cancel(): void;
  /** A single is waiting for a possible second tap. */
  readonly pending: boolean;
}

const browserTimers: TapTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The recogniser. `handlers` is read at each tap and when a wait ends, so a caller may hand in fresh closures. */
export function createTapIntent(handlers: () => TapHandlers, options: TapIntentOptions = {}): TapIntent {
  const doubleMs = options.doubleMs ?? DOUBLE_TAP_MS;
  const slop = options.slopPx ?? DOUBLE_TAP_SLOP_PX;
  const timers = options.timers ?? browserTimers;
  let waiting: { at: TapPoint; handle: unknown } | null = null;

  const cancel = () => {
    if (waiting) timers.clear(waiting.handle);
    waiting = null;
  };

  return {
    tap(at) {
      const { onSingle, onDouble } = handlers();
      if (!onDouble) {
        cancel();
        onSingle(at);
        return;
      }
      if (waiting) {
        const first = waiting.at;
        cancel();
        if (Math.hypot(at.x - first.x, at.y - first.y) <= slop) onDouble(at);
        else onSingle(first);
        return;
      }
      const handle = timers.set(() => {
        if (!waiting) return;
        const first = waiting.at;
        waiting = null;
        handlers().onSingle(first);
      }, doubleMs);
      waiting = { at, handle };
    },
    cancel,
    get pending() {
      return waiting !== null;
    },
  };
}

/**
 * The card's preview tap: the layer's click handler, live while `enabled`. Turning it off (the preview
 * went) or unmounting drops a waiting single. The handlers may change every render.
 */
export function useTapIntent(enabled: boolean, handlers: TapHandlers, options?: TapIntentOptions): (event: { clientX: number; clientY: number }) => void {
  const latest = useRef(handlers);
  latest.current = handlers;
  const [intent] = useState(() => createTapIntent(() => latest.current, options));
  useEffect(() => {
    if (!enabled) intent.cancel();
  }, [enabled, intent]);
  useEffect(() => () => intent.cancel(), [intent]);
  return (event) => {
    if (enabled) intent.tap({ x: event.clientX, y: event.clientY });
  };
}
