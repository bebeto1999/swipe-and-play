import { describe, expect, it, vi } from 'vitest';
import { validateEvent } from '@sap/shared';
import type { KeyValueStore } from '../identity/guest';
import { TEST_WHO, testTracker } from '../test/events';
import { DEFAULT_SETTINGS, PERSONALIZED_DEFAULT, SETTINGS_KEY, connectionSavesData, createSettingsStore, parseSettings, settingsEventData } from './prefs';

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

describe('settings (step 32): the store', () => {
  it('starts on the defaults: personalized (everything stays on the device), sound on, motion as the device says', () => {
    expect(PERSONALIZED_DEFAULT).toBe(true);
    expect(DEFAULT_SETTINGS).toEqual({ personalized: true, sound: true, reduceMotion: false, openInStudio: false, saveData: false, keepClip: true });
    expect(createSettingsStore({ storage: memory() }).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps each change on the device and reads it back on the next load', () => {
    const storage = memory();
    const store = createSettingsStore({ storage });
    const heard = vi.fn();
    store.subscribe(heard);
    expect(store.set('sound', false)).toBe(true);
    expect(store.set('sound', false), 'no change, nothing kept').toBe(false);
    expect(store.set('personalized', false)).toBe(true);
    expect(store.set('reduceMotion', true)).toBe(true);
    expect(heard).toHaveBeenCalledTimes(3);
    expect(store.version()).toBe(3);
    // Save data is not written until the player flips it (part 5b).
    expect(JSON.parse(storage.data.get(SETTINGS_KEY) ?? '{}')).toEqual({ v: 1, personalized: false, sound: false, reduceMotion: true, openInStudio: false, keepClip: true });
    const nextLoad = createSettingsStore({ storage });
    expect(nextLoad.get()).toEqual({ personalized: false, sound: false, reduceMotion: true, openInStudio: false, saveData: false, keepClip: true });
    expect(nextLoad.persisted()).toBe(true);
  });

  it('the merge’s step 9: a stored record that still has the old engine’s remixOpen reads without it', () => {
    const storage = memory();
    storage.data.set(SETTINGS_KEY, JSON.stringify({ v: 1, personalized: true, sound: false, reduceMotion: false, remixOpen: false, openInStudio: false }));
    expect(createSettingsStore({ storage }).get()).toEqual({ personalized: true, sound: false, reduceMotion: false, openInStudio: false, saveData: false, keepClip: true });
  });

  it('hands out copies: a change to one does not touch the store', () => {
    const store = createSettingsStore({ storage: memory() });
    const copy = store.get();
    copy.sound = false;
    expect(store.get().sound).toBe(true);
  });

  it('reads a damaged record as the defaults, keeping each switch that is a boolean', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('[1]')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ v: 1, sound: false, personalized: 'no', extra: 3 }))).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });

  it('lives in memory for the page where storage refuses, and re-reads storage on reload', () => {
    const refusing: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    const store = createSettingsStore({ storage: refusing });
    expect(store.set('sound', false)).toBe(true);
    expect(store.get().sound).toBe(false);
    expect(store.persisted()).toBe(false);
    const storage = memory();
    const kept = createSettingsStore({ storage });
    kept.set('sound', false);
    storage.data.delete(SETTINGS_KEY);
    kept.reload();
    expect(kept.get().sound, 'cleared elsewhere: back to the default').toBe(true);
  });

  it('part 5b: Save data starts on with the browser’s data saver or a 2G or 3G link, else off', () => {
    expect(connectionSavesData(undefined)).toBe(false);
    expect(connectionSavesData({})).toBe(false);
    expect(connectionSavesData({ saveData: true })).toBe(true);
    for (const effectiveType of ['slow-2g', '2g', '3g']) expect(connectionSavesData({ effectiveType }), effectiveType).toBe(true);
    expect(connectionSavesData({ saveData: false, effectiveType: '4g' })).toBe(false);
  });

  it('part 5b: Save data follows the connection, unwritten, until the player flips it; then their choice is kept', () => {
    const storage = memory();
    let slow = true;
    const store = createSettingsStore({ storage, savesData: () => slow });
    expect(store.get().saveData).toBe(true);
    store.set('sound', false);
    expect(JSON.parse(storage.data.get(SETTINGS_KEY) ?? '{}')).not.toHaveProperty('saveData');
    slow = false;
    store.reload();
    expect(store.get().saveData, 'a faster link: off again').toBe(false);
    expect(parseSettings(storage.data.get(SETTINGS_KEY), true).saveData).toBe(true);

    // Flipped: kept, whatever the connection says from then on.
    expect(store.set('saveData', true)).toBe(true);
    expect(JSON.parse(storage.data.get(SETTINGS_KEY) ?? '{}')).toMatchObject({ saveData: true, sound: false });
    expect(createSettingsStore({ storage, savesData: () => false }).get().saveData).toBe(true);
    store.set('saveData', false);
    const fast = createSettingsStore({ storage, savesData: () => true });
    expect(fast.get().saveData, 'turned off on a slow link: stays off').toBe(false);
    fast.set('personalized', false);
    expect(JSON.parse(storage.data.get(SETTINGS_KEY) ?? '{}')).toMatchObject({ saveData: false, personalized: false });
  });

  it('describes a change for the settings event: the key and its value only, a valid app-level event', () => {
    expect(settingsEventData('personalized', false)).toEqual({ key: 'personalized', value: 'off' });
    expect(settingsEventData('sound', true)).toEqual({ key: 'sound', value: 'on' });
    expect(settingsEventData('reduceMotion', true)).toEqual({ key: 'reduce-motion', value: 'on' });
    expect(settingsEventData('saveData', true)).toEqual({ key: 'save-data', value: 'on' });
    expect(validateEvent(testTracker().track('settings', settingsEventData('saveData', false))).ok).toBe(true);
    const event = testTracker().track('settings', settingsEventData('sound', false));
    expect(event).toMatchObject({ who: TEST_WHO, name: 'settings', data: { key: 'sound', value: 'off' } });
    expect(event && 'game' in event).toBe(false);
    expect(validateEvent(event).ok).toBe(true);
  });
});
