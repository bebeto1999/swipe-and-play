import { t } from '@sap/shared/i18n';
import { useEffect, useState } from 'react';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * Offline readiness (v1.1 step 1, `socnobar`): the shell's service worker (vite-plugin-pwa, Workbox
 * precache) makes the app open without a connection once it is installed. Until v1.0 a lime
 * "Offline ready" tag hung off the top bar for the whole app open (and hid during play, step 32);
 * now it is said ONCE per install, as a small note that never shows during play, dismissible and
 * gone on its own (`OfflineToast.tsx`), and stays readable as a line in Settings.
 *
 * Ready = the plugin reported the first install on this page load (`useRegisterSW().offlineReady`:
 * an `installed` event that is not an update), or a service worker is already active for the app (a
 * later load: the plugin says nothing then). "Once per install" is remembered on the device
 * (`OFFLINE_TOLD_KEY`, an `sap:` key, so Clear everything forgets it with the rest).
 */
export const OFFLINE_TOLD_KEY = 'sap:offline-told';
/** How long the note stays before it goes on its own. */
export const OFFLINE_TOAST_MS = 6000;
/** The note, once per install. It promises the app alone: games need the internet (until 2026-12-28 it said "works offline"). */
export const OFFLINE_TOAST = t('The app now opens without internet.');
/** The note's way to dismiss it (its accessible name). */
export const OFFLINE_DISMISS = t('Dismiss');
/** Settings' group and its line. */
export const OFFLINE_TITLE = t('Offline');
export const offlineStatusLine = (ready: boolean): string => ready ? t('Opens offline: ready') : t('Opens offline: not yet');
export const OFFLINE_READY_LINE = t('The app itself opens on this device without a connection. Games need the internet.');
export const OFFLINE_WAITING_LINE = t('It gets ready on its own a moment after the app opens online.');

/** Whether the note was shown on this device already. Without storage: never (it may show once per page load). */
export function offlineTold(storage: KeyValueStore | null = safeLocalStorage()): boolean {
  try {
    return storage?.getItem(OFFLINE_TOLD_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remembers that the note was shown (false when nothing could be stored). */
export function markOfflineTold(storage: KeyValueStore | null = safeLocalStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(OFFLINE_TOLD_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

/** The page's service worker container, as far as readiness needs it. */
export interface ServiceWorkerLike {
  readonly controller: unknown;
  getRegistration(): Promise<{ readonly active: unknown } | undefined>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
  removeEventListener(type: 'controllerchange', listener: () => void): void;
}

/** `navigator.serviceWorker`, or null where there is none (jsdom, an old browser, plain http off localhost). */
export function pageServiceWorker(): ServiceWorkerLike | null {
  try {
    return typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? (navigator.serviceWorker as unknown as ServiceWorkerLike) : null;
  } catch {
    return null;
  }
}

/**
 * Whether the app works offline on this device: `installed` (the plugin's first-install report on this
 * page load), or an active service worker found at mount or when one takes control of the page.
 */
export function useOfflineReady(installed: boolean, sw: ServiceWorkerLike | null = pageServiceWorker()): boolean {
  const [active, setActive] = useState(() => Boolean(sw?.controller));
  useEffect(() => {
    if (!sw || active) return;
    let live = true;
    const check = () => {
      sw.getRegistration().then(
        (registration) => {
          if (live && registration?.active) setActive(true);
        },
        () => undefined,
      );
    };
    check();
    sw.addEventListener('controllerchange', check);
    return () => {
      live = false;
      sw.removeEventListener('controllerchange', check);
    };
  }, [sw, active]);
  return installed || active;
}
