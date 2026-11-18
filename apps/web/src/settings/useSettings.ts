import { createContext, useSyncExternalStore } from 'react';
import type { Settings, SettingsStore } from './prefs';

/** Re-renders the component whenever the settings change (here or in another tab); returns them. */
export function useSettings(store: SettingsStore): Settings {
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store.get();
}

/** The app's settings store for the cards deep in its screens (the app provides it; without it the cards read `appSettings()`). */
export const SettingsContext = createContext<SettingsStore | null>(null);
