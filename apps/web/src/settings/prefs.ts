import { settingValue, type EventDataMap, type SettingKey } from '@sap/shared';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * The player's settings (step 32), kept on this device (`sap:settings`), not per guest: they are the
 * device's way of playing (sound, motion) and the feed's mode, and "Clear everything" removes them
 * with the rest. Nothing here talks to a server.
 *
 * - `personalized`: the feed may use what the player told it and what this device saw. Today that is
 *   the picks on the mood-and-session screen (the opening) and the games seen in earlier sessions
 *   (moved later); off, every player gets the same seeded shuffle (`feed/order.ts`, `mode:
 *   'non-personalized'`), the switch the EU DSA and the UK Children's Code want available. On by
 *   default (`PERSONALIZED_DEFAULT`): nothing leaves the device and nothing is inferred (the picks are
 *   used as said, the freshness rule is computed here), so the board's rule (the non-personalized
 *   option stays available) allows it; step 25's server ranking is profiling and must revisit the
 *   default for young players (docs/safety.md).
 * - `sound`: game sound on or off, sent to every game frame (`GameHost` `muted`, `sap:sound`).
 * - `reduceMotion`: the app's own animations end at once (the `reduce-motion` class on the root, read
 *   by the same CSS that follows the system's `prefers-reduced-motion`). The system's setting always
 *   applies; this one adds to it.
 * - v2.0 step 30 (`kq0kpj0`), the Creator group: `remixOpen` (on by default: a NEW game made from a starter
 *   may be remixed by other players; off, each new game starts with "No remix" on its deck, which Studio's
 *   This game can still change per game) and `openInStudio` (off by default: a game made by Lite's three
 *   questions opens in Lite from Create's root; on, its row opens Studio's world on the same game).
 */
export const SETTINGS_KEY = 'sap:settings';
export const SETTINGS_VERSION = 1;
/** On by default while every bit of it stays on the device (see above and docs/safety.md). */
export const PERSONALIZED_DEFAULT = true;

export interface Settings {
  personalized: boolean;
  sound: boolean;
  reduceMotion: boolean;
  remixOpen: boolean;
  openInStudio: boolean;
}

export type SettingName = keyof Settings;

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({ personalized: PERSONALIZED_DEFAULT, sound: true, reduceMotion: false, remixOpen: true, openInStudio: false });

/** How the `settings` event names each setting. */
export const SETTING_EVENT_KEYS: Readonly<Record<SettingName, SettingKey>> = { personalized: 'personalized', sound: 'sound', reduceMotion: 'reduce-motion', remixOpen: 'remix-open', openInStudio: 'open-in-studio' };

/** The `settings` event's data for a change: the key and its new value, nothing else. */
export const settingsEventData = (name: SettingName, on: boolean): EventDataMap['settings'] => ({ key: SETTING_EVENT_KEYS[name], value: settingValue(on) });

/** A stored record read back: each known switch that is a boolean, the defaults for the rest. */
export function parseSettings(raw: string | null | undefined): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (!raw) return out;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    const record = value as Record<string, unknown>;
    for (const name of Object.keys(DEFAULT_SETTINGS) as SettingName[]) if (typeof record[name] === 'boolean') out[name] = record[name];
  } catch {
    // An unreadable record: the defaults.
  }
  return out;
}

export interface SettingsStore {
  /** The settings now (a fresh copy). */
  get(): Settings;
  /** Changes one setting; true when it changed (and was kept). */
  set(name: SettingName, on: boolean): boolean;
  /** Whether the record is in storage (false: memory only, gone on reload). */
  persisted(): boolean;
  /** Reads the record again (another tab wrote it, or it was cleared). */
  reload(): void;
  /** A number that changes with every change (for `useSyncExternalStore`). */
  version(): number;
  subscribe(listener: () => void): () => void;
}

export interface SettingsStoreOptions {
  /** Where the record is kept: the page's `localStorage` when omitted, null for memory only. */
  storage?: KeyValueStore | null;
}

export function createSettingsStore(options: SettingsStoreOptions = {}): SettingsStore {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  let stored = storage !== null;
  let current: Settings | null = null;
  let version = 0;
  const listeners = new Set<() => void>();

  const load = (): Settings => {
    if (current) return current;
    let raw: string | null = null;
    try {
      raw = storage?.getItem(SETTINGS_KEY) ?? null;
    } catch {
      stored = false;
    }
    current = parseSettings(raw);
    return current;
  };

  const notify = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  return {
    get: () => ({ ...load() }),
    set(name, on) {
      const state = load();
      if (state[name] === on) return false;
      const next = { ...state, [name]: on };
      current = next;
      if (storage) {
        try {
          storage.setItem(SETTINGS_KEY, JSON.stringify({ v: SETTINGS_VERSION, ...next }));
        } catch {
          stored = false; // quota, a private window: the setting lives for this page
        }
      }
      notify();
      return true;
    },
    persisted: () => {
      load();
      return stored;
    },
    reload() {
      current = null;
      notify();
    },
    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

// The app's one store, made on first use; another tab's change (the storage event) re-reads it.
let appStore: SettingsStore | null = null;

/** The app's settings, in `localStorage` (memory where it refuses). */
export function appSettings(): SettingsStore {
  if (appStore) return appStore;
  const store = createSettingsStore();
  appStore = store;
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === null || event.key === SETTINGS_KEY) store.reload();
    });
  }
  return store;
}
