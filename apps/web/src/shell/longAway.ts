import { useEffect, useRef } from 'react';

/**
 * Back after a long time out of sight (2026-12-28). An installed app stays in memory for days and comes back as it was left:
 * Home kept yesterday's game of the day, last week's crowns and the stories of the day it was opened, until its tab was tapped
 * twice. After `LONG_AWAY_MS` out of sight it starts over, once the server has answered (without a line the old one stays, it
 * is better than none) and only when nothing is lost by it (`busy`). What could not be done is tried at the next return.
 */
export const LONG_AWAY_MS = 60 * 60_000;

export interface LongAway {
  /** Asks the server something small: false when it did not answer. */
  reach: () => Promise<boolean>;
  /** Something would be lost now; `touched`: the player has touched the page since they came back. */
  busy: (touched: boolean) => boolean;
  startOver: () => void;
}

export function useLongAway(options: LongAway): void {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    let hiddenAt: number | null = document.visibilityState === 'hidden' ? Date.now() : null;
    let old = false;
    let touched = false;
    let visit = 0;
    const onTouch = () => {
      touched = true;
    };
    const onChange = () => {
      const own = (visit += 1);
      if (document.visibilityState === 'hidden') {
        hiddenAt ??= Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= LONG_AWAY_MS) old = true;
      hiddenAt = null;
      if (!old) return;
      touched = false;
      latest.current.reach().then(
        (reached) => {
          if (!reached || own !== visit || !old || latest.current.busy(touched)) return;
          old = false;
          latest.current.startOver();
        },
        () => undefined,
      );
    };
    document.addEventListener('visibilitychange', onChange);
    window.addEventListener('pointerdown', onTouch, { capture: true, passive: true });
    return () => {
      visit += 1;
      document.removeEventListener('visibilitychange', onChange);
      window.removeEventListener('pointerdown', onTouch, { capture: true });
    };
  }, []);
}
