import { useSyncExternalStore } from 'react';
import type { ChallengesStore } from './challenges';

/** The challenges store, re-rendering on every change (step 31). */
export function useChallenges(store: ChallengesStore): ChallengesStore {
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store;
}
