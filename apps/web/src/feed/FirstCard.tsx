import { useEffect, useState } from 'react';
import { loadCatalogIndex, type CatalogEntry } from '../catalog/catalog';
import { GameCard } from './GameCard';

/**
 * The home screen until the swipe feed lands (step 10): the first catalog game as one full-screen
 * GameCard. The feed will page through `index.games` from here; this component goes with it.
 */
export interface FirstCardProps {
  /** Adds `debug=1` to the player page (`/?debug=1`, for the e2e proofs). */
  debug?: boolean;
}

type Lookup = { status: 'loading' } | { status: 'empty' } | { status: 'failed'; message: string } | { status: 'found'; entry: CatalogEntry };

export function FirstCard({ debug = false }: FirstCardProps) {
  const [lookup, setLookup] = useState<Lookup>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    loadCatalogIndex(controller.signal)
      .then((index) => {
        const entry = index.games[0];
        setLookup(entry ? { status: 'found', entry } : { status: 'empty' });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setLookup({ status: 'failed', message: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => controller.abort();
  }, []);

  if (lookup.status === 'loading') return <p className="feed__note">Finding a game</p>;
  if (lookup.status === 'empty') {
    return (
      <p className="feed__note" role="alert">
        The catalog has no games yet.
      </p>
    );
  }
  if (lookup.status === 'failed') {
    return (
      <p className="feed__note" role="alert">
        The catalog could not be read: {lookup.message}
      </p>
    );
  }
  return <GameCard entry={lookup.entry} active debug={debug} />;
}
