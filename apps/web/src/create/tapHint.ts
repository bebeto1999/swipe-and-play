/**
 * v1.2 step 5 (`credit0`): the editor's one-time hint, "Tap anything in the game to change it". It shows the first
 * time the editor opens on this device and goes for good once the creator used tap to edit (a tap on the preview
 * or a Parts chip) or closed it. Kept in `localStorage` (a per-device convenience: nothing breaks without it; a
 * storage that throws reads as "seen", so the hint never nags where it cannot be dismissed for good).
 */
export const TAP_HINT_KEY = 'sap:create-tap-hint';
export const TAP_HINT = 'Tap anything in the game to change it.';
export const TAP_HINT_CLOSE = 'Close the hint';

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStorage = (): KeyValue | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** Whether the hint should show (never shown, or never dismissed). */
export function tapHintWanted(storage: KeyValue | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(TAP_HINT_KEY) === null;
  } catch {
    return false;
  }
}

/** The hint is done for good on this device. */
export function tapHintDone(storage: KeyValue | null = defaultStorage()): void {
  try {
    storage?.setItem(TAP_HINT_KEY, '1');
  } catch {
    // no storage: the hint goes for this visit
  }
}
