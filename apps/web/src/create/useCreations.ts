import { useMemo, useState, useSyncExternalStore } from 'react';
import type { CatalogEntry } from '../catalog/catalog';
import { creationEntries, withCreations, type CreationsStore } from './creations';

/** Re-renders the component whenever the creator's games change (an autosave, a publish, another tab); returns the store. */
export function useCreations(store: CreationsStore): CreationsStore {
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store;
}

/**
 * The device's published creations as feed entries (step 35). The same array while the published
 * copies do not change (an autosave of a draft keeps it), so the feed's list keeps its identity.
 */
export function useCreationEntries(store: CreationsStore): CatalogEntry[] {
  useCreations(store);
  const key = store
    .published()
    .map((c) => `${c.id}:${c.publishedAt ?? 0}`)
    .join(',');
  // The key names exactly what `creationEntries` reads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => creationEntries(store), [store, key]);
}

/**
 * A home's list (the feed's or the grid's) with the device's own creations in it (`withCreations`): the
 * one the page was opened on (`?g=<id>`, read once) first, the others after the opening. `games` null
 * stays null (still dealing).
 */
export function useWithCreations(games: readonly CatalogEntry[] | null | undefined, store: CreationsStore, param = 'g'): CatalogEntry[] | null | undefined {
  const mine = useCreationEntries(store);
  const [linked] = useState(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(param)));
  return useMemo(() => (games ? withCreations<CatalogEntry>(games, mine, linked) : (games as null | undefined)), [games, mine, linked]);
}
