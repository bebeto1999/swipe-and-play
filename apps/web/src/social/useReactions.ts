import { useSyncExternalStore } from 'react';
import type { ReactionsStore } from './reactions';

/** Re-renders the component whenever the store changes (a toggle here, in another card, or in another tab); returns the store. */
export function useReactions(store: ReactionsStore): ReactionsStore {
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store;
}
