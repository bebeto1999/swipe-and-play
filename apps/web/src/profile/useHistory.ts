import { useSyncExternalStore } from 'react';
import type { HistoryStore } from './history';

/** Re-renders the component whenever the history changes (a run here, a clear, another tab); returns the store. */
export function useHistory(store: HistoryStore): HistoryStore {
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store;
}
