import { t } from '@sap/shared/i18n';
import { useEffect, useRef } from 'react';

/**
 * A screen without the list of games (2026-12-28): it did not come, nearly always because the phone has no internet. Until
 * now the Feed, Home and the lists ended there, on the browser's own words ("Failed to fetch"). Now the player can try
 * again, and the screen does so itself once the phone is back online. `message` is what went wrong, for `?debug=1` only.
 */
export const CATALOG_FAILED = t('No connection. Check your internet and try again.');
export const CATALOG_AGAIN = t('Try again');

export function CatalogFailed({ message, onAgain }: { message: string; onAgain: () => void }) {
  const again = useRef(onAgain);
  again.current = onAgain;
  useEffect(() => {
    const online = () => again.current();
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, []);
  return (
    <div className="feed__note feed__note--failed" role="alert">
      <p>{CATALOG_FAILED}</p>
      <button type="button" className="btn btn--ghost" onClick={onAgain}>
        {CATALOG_AGAIN}
      </button>
      {new URLSearchParams(window.location.search).get('debug') === '1' ? <p>{message}</p> : null}
    </div>
  );
}
