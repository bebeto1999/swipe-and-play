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
 * - v2.0 step 30 (`kq0kpj0`), the Creator group: `openInStudio` (off by default: a game made by Lite's three
 *   questions opens in Lite from Create's root; on, its row opens Studio's world on the same game). Its `remixOpen`
 *   (new games open to remixes) went with the old engine (the merge's step 9); a stored record that still has it reads
 *   without it.
 * - Part 5b (2026-12-09): `saveData` ("Save data"): previews (a Studio game's preview video, a catalog game's clip) show
 *   their poster until tapped, so a player on mobile data spends it on games, not on videos scrolled past. Until the
 *   player flips it, it follows the connection (`connectionSavesData`: the browser's data saver, or a 2G or 3G link) and
 *   is not written; once flipped, the player's choice is kept like the rest.
 * - Part 6 (2026-12-10): `keepClip` ("Keep my last 10 seconds"): during a run of play the game's frame keeps its last 10 to
 *   20 s in memory (`moments/keepClip.ts`), so a great run can be shared. On by default; it runs only where the device can
 *   (`keepCapable`) and never with Save data on. Nothing leaves the device unless the player posts it.
 */
export const SETTINGS_KEY = 'sap:settings';
export const SETTINGS_VERSION = 1;
/** On by default while every bit of it stays on the device (see above and docs/safety.md). */
export const PERSONALIZED_DEFAULT = true;

export interface Settings {
  personalized: boolean;
  sound: boolean;
  reduceMotion: boolean;
  openInStudio: boolean;
  /** Part 5b: previews show their poster until tapped (see above). */
  saveData: boolean;
  /** Part 6: the game's frame keeps the run's last 10 s (see above). */
  keepClip: boolean;
}

export type SettingName = keyof Settings;

/** The defaults where the connection says nothing (`saveData` follows the connection until the player flips it). */
export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({ personalized: PERSONALIZED_DEFAULT, sound: true, reduceMotion: false, openInStudio: false, saveData: false, keepClip: true });

/** How the `settings` event names each setting. */
export const SETTING_EVENT_KEYS: Readonly<Record<SettingName, SettingKey>> = { personalized: 'personalized', sound: 'sound', reduceMotion: 'reduce-motion', openInStudio: 'open-in-studio', saveData: 'save-data', keepClip: 'keep-clip' };

/** What the page's Network Information says (`navigator.connection`, Chromium only): every field may be missing. */
export interface ConnectionHints {
  saveData?: boolean;
  effectiveType?: string;
  addEventListener?: (type: 'change', listener: () => void) => void;
}

/** The effective connection types slow enough that Save data starts on: 2G and 3G. */
export const SLOW_CONNECTIONS: readonly string[] = ['slow-2g', '2g', '3g'];

/** The page's connection hints, or undefined where the browser has none. */
export function connectionOf(nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator): ConnectionHints | undefined {
  return (nav as (Navigator & { connection?: ConnectionHints }) | undefined)?.connection;
}

/** Part 5b: whether Save data starts on here: the browser's data saver is on, or the link is 2G or 3G. */
export function connectionSavesData(connection: ConnectionHints | undefined = connectionOf()): boolean {
  if (!connection) return false;
  return connection.saveData === true || (typeof connection.effectiveType === 'string' && SLOW_CONNECTIONS.includes(connection.effectiveType));
}

/** The `settings` event's data for a change: the key and its new value, nothing else. */
export const settingsEventData = (name: SettingName, on: boolean): EventDataMap['settings'] => ({ key: SETTING_EVENT_KEYS[name], value: settingValue(on) });

/** A stored record as an object, or null (none, unreadable, not an object). */
function recordOf(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null; // An unreadable record: the defaults.
  }
}

/**
 * A stored record read back: each known switch that is a boolean, the defaults for the rest (`saveData`'s is
 * `saveDataDefault`, the connection's word, when the player has not chosen).
 */
export function parseSettings(raw: string | null | undefined, saveDataDefault = DEFAULT_SETTINGS.saveData): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS, saveData: saveDataDefault };
  const record = recordOf(raw);
  if (!record) return out;
  for (const name of Object.keys(DEFAULT_SETTINGS) as SettingName[]) {
    const value = record[name];
    if (typeof value === 'boolean') out[name] = value;
  }
  return out;
}

/** Whether the player chose Save data themself (the stored record has it). */
export const saveDataChosen = (raw: string | null | undefined): boolean => typeof recordOf(raw)?.saveData === 'boolean';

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
  /** Part 5b: Save data's default until the player flips it; the page's connection (`connectionSavesData`) when omitted. */
  savesData?: () => boolean;
}

export function createSettingsStore(options: SettingsStoreOptions = {}): SettingsStore {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const savesData = options.savesData ?? (() => connectionSavesData());
  let stored = storage !== null;
  let current: Settings | null = null;
  // Whether the player has flipped Save data (then it is kept; until then it follows the connection and is not written).
  let chosen = false;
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
    chosen = saveDataChosen(raw);
    current = parseSettings(raw, savesData());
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
      if (name === 'saveData') chosen = true;
      if (storage) {
        const { saveData, ...rest } = next;
        try {
          storage.setItem(SETTINGS_KEY, JSON.stringify(chosen ? { v: SETTINGS_VERSION, ...rest, saveData } : { v: SETTINGS_VERSION, ...rest }));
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
    // Part 5b: Save data follows the connection until the player flips it (a reload reads the connection again).
    connectionOf()?.addEventListener?.('change', () => store.reload());
  }
  return store;
}
