import { VARIANT_ARMS, type SapEvent, type VariantArm, type VariantHow } from '@sap/shared';
import type { Tracker } from '../events/track';
import { mulberry32 } from '../feed/order';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * The swipe-versus-grid test (step 18, `docs/swipe-vs-grid-test.md`): each guest gets one home after
 * the welcome, the swipe feed or a portal-style grid over the same order, and keeps it.
 *
 * - The split: a seeded draw from the guest id (`armOf`: FNV-1a of the id seeds mulberry32, the first
 *   draw under one half is `swipe`), so the arm is a function of the id; it is stored in
 *   `VARIANT_KEY` (`{arm, how}` in `localStorage`, beside the guest id) the first time.
 * - The override: `?variant=swipe` or `?variant=grid` on any app open puts the guest on that arm and
 *   stores it as an override, so a tester's phone stays on its arm on every later open without the
 *   parameter (until the device's storage is cleared, or another `?variant=` link).
 * - The e2e's default (dev builds only): `window.__sapVariant = 'swipe' | 'grid'` set before the app
 *   loads stands in for the split (a stored override and the parameter still win); nothing is stored.
 *
 * The arm is logged once per app open as `variant {arm, how}` right after `app-open`, which carries
 * the arm too (`trackVariant`).
 */
export const VARIANT_PARAM = 'variant';
export const VARIANT_KEY = 'sap:variant';

declare global {
  interface Window {
    /** Dev builds only, set before the app loads (the e2e's `swipeArm(page)`): the arm instead of the split. */
    __sapVariant?: string;
  }
}

export interface Variant {
  arm: VariantArm;
  how: VariantHow;
}

export const isArm = (value: unknown): value is VariantArm => typeof value === 'string' && (VARIANT_ARMS as readonly string[]).includes(value);

/** FNV-1a 32-bit of a string (the guest id), unsigned. */
export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** The seeded split: the arm a guest id draws, the same every time (about half and half over many ids). */
export function armOf(guestId: string): VariantArm {
  return mulberry32(hashText(guestId))() < 0.5 ? 'swipe' : 'grid';
}

/** The stored arm, or null when there is none or it cannot be read. */
export function readVariant(storage: KeyValueStore | null = safeLocalStorage()): Variant | null {
  try {
    const raw = storage?.getItem(VARIANT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Variant> | null;
    if (!value || !isArm(value.arm) || (value.how !== 'assigned' && value.how !== 'override')) return null;
    return { arm: value.arm, how: value.how };
  } catch {
    return null;
  }
}

function writeVariant(storage: KeyValueStore | null, variant: Variant) {
  try {
    storage?.setItem(VARIANT_KEY, JSON.stringify(variant));
  } catch {
    // Refused storage: the split is a function of the guest id, so the next open draws the same arm;
    // an override then lasts for this page only.
  }
}

/** The dev hook, read in dev builds only. */
function devArm(): string | undefined {
  if (!import.meta.env.DEV || typeof window === 'undefined') return undefined;
  return window.__sapVariant;
}

export interface VariantOptions {
  /** The page's query string at load (`?variant=`). */
  search: string;
  /** The guest id the split is drawn from. */
  guestId: string;
  /** Where the arm is kept: the page's `localStorage` by default, null for none. */
  storage?: KeyValueStore | null;
  /** The dev hook's arm (`window.__sapVariant`); read from the window in dev builds by default. */
  hook?: string | null;
}

/**
 * The guest's arm for this app open, in this order: a `?variant=` parameter (stored as an override),
 * a stored override, the dev hook (not stored), a stored assignment, the seeded split of the guest id
 * (stored as an assignment). Call it once per page load.
 */
export function decideVariant(options: VariantOptions): Variant {
  const storage = options.storage === undefined ? safeLocalStorage() : options.storage;
  const asked = new URLSearchParams(options.search).get(VARIANT_PARAM);
  if (isArm(asked)) {
    const variant: Variant = { arm: asked, how: 'override' };
    writeVariant(storage, variant);
    return variant;
  }
  const stored = readVariant(storage);
  if (stored?.how === 'override') return stored;
  const hook = options.hook === undefined ? devArm() : options.hook;
  if (isArm(hook)) return { arm: hook, how: 'override' };
  if (stored) return stored;
  const variant: Variant = { arm: armOf(options.guestId), how: 'assigned' };
  writeVariant(storage, variant);
  return variant;
}

const logged = new WeakSet<object>();

/** Tracks `variant` once for this tracker (one tracker per app open; React's development double effects log nothing more). */
export function trackVariant(tracker: Pick<Tracker, 'track'>, variant: Variant): SapEvent | null {
  if (logged.has(tracker)) return null;
  logged.add(tracker);
  return tracker.track('variant', { arm: variant.arm, how: variant.how });
}
