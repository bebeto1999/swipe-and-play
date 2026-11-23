import { useEffect, useRef } from 'react';
import { HeartIcon } from '../feed/icons';

/**
 * v1.1 step 6 (`soctap`): rewarding the tap. A like that lands (the rail's Like turned on, or a double tap
 * on the preview) gets a heart burst and, on a phone that allows it, a short vibration.
 *
 * The burst moves on transform and opacity only, its colours and timing from the tokens (styles/feed.css
 * `.heart-burst`), and is drawn for the eye only (`aria-hidden`: the Like toggle's pressed state is what a
 * screen reader hears). Under reduced motion (the device's or the app's own setting) there is no burst and
 * no vibration: the toggle's filled heart says it.
 */
export const LIKE_VIBRATION_MS = 12;
/** A burst is taken away after this long even if its animation never reports its end (a hidden tab). */
export const HEART_BURST_MAX_MS = 1200;

/** A short buzz when a like lands: only where the browser has `navigator.vibrate` and allows it, never under reduced motion. True when it buzzed. */
export function likeBuzz(reducedMotion: boolean, nav: { vibrate?: (pattern: number) => boolean } | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (reducedMotion || !nav || typeof nav.vibrate !== 'function') return false;
  try {
    return nav.vibrate(LIKE_VIBRATION_MS) === true;
  } catch {
    return false;
  }
}

export interface HeartBurstProps {
  /** Where the burst is centred, in px from its positioned parent's top left; the rail's burst sits on its icon (no point). */
  at?: { x: number; y: number };
  /** `big`: the double tap's heart on the preview; `small`: the rail's ring around Like. */
  size: 'big' | 'small';
  onDone: () => void;
}

export function HeartBurst({ at, size, onDone }: HeartBurstProps) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), HEART_BURST_MAX_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <span
      className={`heart-burst heart-burst--${size}`}
      aria-hidden="true"
      data-testid="heart-burst"
      data-size={size}
      style={at ? { left: `${Math.round(at.x)}px`, top: `${Math.round(at.y)}px` } : undefined}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget.firstElementChild) done.current();
      }}
    >
      <span className="heart-burst__heart">
        <HeartIcon />
      </span>
      <span className="heart-burst__ring" />
    </span>
  );
}
