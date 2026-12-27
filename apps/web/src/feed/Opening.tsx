import { t } from '@sap/shared/i18n';
import { useEffect, useState } from 'react';
import { SLOW_CONNECTIONS, connectionOf } from '../settings/prefs';

/** How long the ring turns alone: a line the phone knows is slow (or gone) is named early, a guess only after a real wait. */
export const OPENING_KNOWN_MS = 2500;
export const OPENING_GUESS_MS = 6000;

/** Why a game takes long to open. Only what the browser says is stated as fact; without its word (an iPhone gives none) it is a "may". */
export function openingReason(nav: Navigator | undefined, waited: number): string | null {
  if (waited < OPENING_KNOWN_MS) return null;
  if (nav?.onLine === false) return t('You’re offline. Connect to open this game.');
  if (SLOW_CONNECTIONS.includes(connectionOf(nav)?.effectiveType ?? '')) return t('Your connection is slow. The game is on its way.');
  return waited < OPENING_GUESS_MS ? null : t('This is taking a while. Your connection may be slow.');
}

/**
 * From the tap until the game's first picture (the owner, 2026-12-27): the preview plays on, a little darker, under a turning
 * ring; when it takes long, a line says why. The card itself is `aria-busy`; only the line is announced.
 */
export function Opening() {
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    const look = (waited: number) => setTimeout(() => setReason(openingReason(navigator, waited)), waited);
    const timers = [look(OPENING_KNOWN_MS), look(OPENING_GUESS_MS)];
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div className="card__opening" data-testid="opening">
      <span className="card__opening-ring" aria-hidden="true" />
      <span className="card__cue-line">{t('Loading the game')}</span>
      {reason ? (
        <p className="card__opening-why" role="status" data-testid="opening-why">
          {reason}
        </p>
      ) : null}
    </div>
  );
}
