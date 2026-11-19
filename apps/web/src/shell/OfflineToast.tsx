import { useEffect, useState } from 'react';
import { CloseIcon } from '../feed/icons';
import type { KeyValueStore } from '../identity/guest';
import { OFFLINE_DISMISS, OFFLINE_TOAST, OFFLINE_TOAST_MS, markOfflineTold, offlineTold } from './offline';

/**
 * The one-time offline note (v1.1 step 1): when the app first becomes ready to open offline (`ready`,
 * `offline.ts`) and no game is in play, a white note sticker says so under the top (the app's toast
 * place: under the bar, or under the overlay icons on the feed) for `OFFLINE_TOAST_MS`, with a way to
 * dismiss it. It is remembered on the device the moment it shows, so a reload never shows it again.
 * Never during play: while a game plays it waits, and a game that starts takes it away at once.
 * A polite live region (empty, and letting touches through, at rest).
 */
export interface OfflineToastProps {
  /** The app works offline on this device (`useOfflineReady`). */
  ready: boolean;
  /** A game is in play right now (the app's `PlayingContext` set). */
  playing: boolean;
  /** Where "told" is kept: the page's `localStorage` when omitted, null for memory only (tests). */
  storage?: KeyValueStore | null;
  /** How long it stays (tests). */
  showMs?: number;
}

type ToastPhase = 'waiting' | 'shown' | 'done';

export function OfflineToast({ ready, playing, storage, showMs = OFFLINE_TOAST_MS }: OfflineToastProps) {
  const [phase, setPhase] = useState<ToastPhase>(() => (offlineTold(storage) ? 'done' : 'waiting'));

  // Due (ready, never told, no game in play): shown, and remembered at once.
  useEffect(() => {
    if (phase !== 'waiting' || !ready || playing) return;
    markOfflineTold(storage);
    setPhase('shown');
  }, [phase, ready, playing, storage]);

  // It goes on its own after a while, and at once when a game starts.
  useEffect(() => {
    if (phase !== 'shown') return;
    if (playing) {
      setPhase('done');
      return;
    }
    const timer = setTimeout(() => setPhase('done'), showMs);
    return () => clearTimeout(timer);
  }, [phase, playing, showMs]);

  // Gone in the very render a game starts in (the app learns it in a layout effect), never a frame later.
  const shown = phase === 'shown' && !playing;
  return (
    <div className="app__toast" aria-live="polite" data-testid="offline-toast-region">
      {shown ? (
        <span className="card__note offline-toast" data-testid="offline-toast">
          <span className="offline-toast__line">{OFFLINE_TOAST}</span>
          <button type="button" className="offline-toast__dismiss" aria-label={OFFLINE_DISMISS} onClick={() => setPhase('done')}>
            <CloseIcon width={20} height={20} />
          </button>
        </span>
      ) : null}
    </div>
  );
}
