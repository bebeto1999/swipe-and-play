import { useEffect, useRef } from 'react';

/**
 * A new release, taken at a quiet moment (2026-12-28). The new version of the app is downloaded behind the page and then
 * waits; until now it took over the moment it was ready, and the page loaded itself again under the player's finger, a run,
 * a search or an open sheet gone. Now the page is loaded again only when nobody can lose anything by it: at once while the
 * player has not touched the page yet, else as the app goes out of sight (another app, the phone locked), and never while
 * `busy` says something is open or under way. A moment that does not come is no loss: the version that waits is the one the
 * next full opening shows.
 */
const TOUCHES = ['pointerdown', 'keydown', 'wheel'] as const;

export interface QuietUpdate {
  /** A new version is on the device and waits (`useRegisterSW().needRefresh`). */
  waiting: boolean;
  /** Something would be lost if the page loaded again now. */
  busy: () => boolean;
  /** Takes the new version: the page loads again. */
  apply: () => void;
}

export function useQuietUpdate({ waiting, busy, apply }: QuietUpdate): void {
  const latest = useRef({ busy, apply });
  latest.current = { busy, apply };
  const touched = useRef(false);
  const taken = useRef(false);

  useEffect(() => {
    const touch = () => {
      touched.current = true;
    };
    for (const type of TOUCHES) window.addEventListener(type, touch, { capture: true, passive: true });
    return () => {
      for (const type of TOUCHES) window.removeEventListener(type, touch, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (!waiting) return;
    const take = () => {
      if (taken.current || latest.current.busy()) return;
      taken.current = true;
      latest.current.apply();
    };
    if (!touched.current && document.visibilityState === 'visible') take();
    // Only as it goes: a page that is already out of sight may be on its way back.
    const onChange = () => {
      if (document.visibilityState === 'hidden') take();
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [waiting]);
}

/** Whether the player is writing: the cursor stands in a field. */
export function writing(): boolean {
  const at = document.activeElement;
  return at instanceof HTMLElement && (at.matches('input, textarea, select') || at.isContentEditable);
}
