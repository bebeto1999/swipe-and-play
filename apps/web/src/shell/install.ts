import { t } from '@sap/shared/i18n';
import { useEffect, useState } from 'react';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';
import { takeEarlyPrompt } from './earlyPrompt';

/**
 * The install offer (2026-12-09, the owner: "I want the app to propose the user to install it"). The app is a PWA
 * (vite-plugin-pwa's manifest, `display: standalone`); a browser that can install it says so with `beforeinstallprompt`
 * (Chrome, Edge, Samsung Internet on Android and desktop), which the app keeps (`listenForInstall`, from `boot.tsx`
 * before the first render; one that came sooner is caught by `earlyPrompt.ts`) to show its own offer and call the browser's prompt from the offer's button. iOS has no such
 * event: there, the offer says the two taps that add it (Share, then Add to Home Screen).
 *
 * When (`InstallOffer.tsx`): after the player has played `INSTALL_AFTER_GAMES` games in this page load, between games
 * (never during play), never on the welcome or over a sheet, and never once the app runs installed (`isStandalone`).
 * "Not now" (or iOS's "Got it") puts it away for `INSTALL_SNOOZE_DAYS` (`INSTALL_LATER_KEY`, the time it was put away);
 * installing it (`appinstalled`, or the prompt accepted) ends it on the device (`INSTALL_DONE_KEY`). Both are `sap:` keys,
 * so Clear everything forgets them with the rest.
 */
export const INSTALL_LATER_KEY = 'sap:install-later';
export const INSTALL_DONE_KEY = 'sap:install-done';
/** Games played in this page load before the offer comes. */
export const INSTALL_AFTER_GAMES = 2;
/** How long "Not now" puts the offer away. */
export const INSTALL_SNOOZE_DAYS = 7;

export const INSTALL_TITLE = t('Get the app');
export const INSTALL_LINE = t('Add Swipe And Play to your home screen: full screen, one tap away.');
export const INSTALL_BUTTON = t('Install');
export const INSTALL_LATER = t('Not now');
/** Since iOS 26 Share may stand inside the menu button beside the address (2026-12-29). */
export const INSTALL_IOS_LINE = t('Tap Share (or the menu “…”, then Share), then “Add to Home Screen”.');
export const INSTALL_IOS_OK = t('Got it');
/** The offer's accessible name (a region). */
export const INSTALL_LABEL = t('Install Swipe And Play');

/** The browser's install prompt (`beforeinstallprompt`), as far as the offer needs it. */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** What the device can do: the browser's prompt, iOS's two taps, or nothing to offer. */
export type InstallChance = 'prompt' | 'ios' | null;

let deferred: InstallPromptEvent | null = null;
let installed = false;
const subscribers = new Set<() => void>();
let listeningOn: Window | null = null;
const notify = () => subscribers.forEach((fn) => fn());

/** Keeps the browser's install prompt for the offer, and notes an install. Idempotent; call it before the first render. */
export function listenForInstall(target: Window | null = typeof window === 'undefined' ? null : window, storage: KeyValueStore | null = safeLocalStorage()): void {
  if (!target || listeningOn === target) return;
  listeningOn = target;
  const early = takeEarlyPrompt();
  if (early) deferred = early as InstallPromptEvent;
  target.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // the browser's own mini bar stays away: the offer shows when it suits the player
    deferred = event as InstallPromptEvent;
    notify();
  });
  target.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    markInstalled(storage);
    notify();
  });
}

/** The app runs installed (from the home screen): a standalone window, or iOS's `navigator.standalone`. */
export function isStandalone(win: Pick<Window, 'matchMedia' | 'navigator'> | null = typeof window === 'undefined' ? null : window): boolean {
  if (!win) return false;
  try {
    if (win.matchMedia?.('(display-mode: standalone)').matches) return true;
  } catch {
    // No matchMedia (an old browser, a test): fall through.
  }
  return (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** An iPhone, iPad or iPod (iPadOS says Macintosh, with touch). */
export function isIos(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> | null = typeof navigator === 'undefined' ? null : navigator): boolean {
  if (!nav) return false;
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/** The browser inside another app (a link opened in Instagram, TikTok, Facebook…): on an iPhone it cannot add to the home screen. */
export function isInApp(nav: Pick<Navigator, 'userAgent'> | null = typeof navigator === 'undefined' ? null : navigator): boolean {
  return /FBAN|FBAV|Instagram|musical_ly|BytedanceWebview|TikTok|Snapchat|Twitter|LinkedInApp|Pinterest|\bLine\//i.test(nav?.userAgent ?? '');
}

/**
 * The page's own address for the phone's real browser (2026-12-30): without how the visit arrived (`s`), which would count
 * twice. On Android `browserIntent` asks the phone to open it there; an iPhone has no such address, so its player copies it.
 */
export function pageForBrowser(href: string = window.location.href): string {
  const url = new URL(href);
  url.searchParams.delete('s');
  return url.toString();
}

/** Android's address for "open this page in the browser"; null elsewhere, and for a page that is not https. */
export function browserIntent(href: string = window.location.href, nav: Pick<Navigator, 'userAgent'> | null = typeof navigator === 'undefined' ? null : navigator): string | null {
  const url = pageForBrowser(href);
  if (!/Android/i.test(nav?.userAgent ?? '') || !url.startsWith('https://')) return null;
  const [page, hash] = url.slice('https://'.length).split('#');
  // The part after `#` belongs to the intent itself, so the page's own cannot travel with it.
  void hash;
  return `intent://${page}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
}

/** The offer is put away on this device: installed, or "Not now" less than `INSTALL_SNOOZE_DAYS` ago. */
export function installPutAway(storage: KeyValueStore | null = safeLocalStorage(), now: number = Date.now()): boolean {
  try {
    if (storage?.getItem(INSTALL_DONE_KEY) === '1') return true;
    const later = Number(storage?.getItem(INSTALL_LATER_KEY));
    return Number.isFinite(later) && later > 0 && now - later < INSTALL_SNOOZE_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/** "Not now": the offer stays away for a while. */
export function snoozeInstall(storage: KeyValueStore | null = safeLocalStorage(), now: number = Date.now()): void {
  try {
    storage?.setItem(INSTALL_LATER_KEY, String(now));
  } catch {
    // Without storage it may come again on the next page load: no harm.
  }
}

/** Installed: the offer never comes again on this device. */
export function markInstalled(storage: KeyValueStore | null = safeLocalStorage()): void {
  try {
    storage?.setItem(INSTALL_DONE_KEY, '1');
  } catch {
    // As above.
  }
}

/** What this device can be offered right now (`listenForInstall` must be listening for the browser's prompt). */
export function installChance(win: (Pick<Window, 'matchMedia'> & { navigator: Navigator }) | null = typeof window === 'undefined' ? null : window): InstallChance {
  if (installed || !win || isStandalone(win)) return null;
  if (deferred) return 'prompt';
  return isIos(win.navigator) && !isInApp(win.navigator) ? 'ios' : null;
}

/** Opens the browser's install prompt; true when the player accepted. The prompt can be used once: it is dropped. */
export async function promptInstall(storage: KeyValueStore | null = safeLocalStorage()): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  notify();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'accepted') {
      markInstalled(storage);
      return true;
    }
  } catch {
    // The browser refused (already shown, or not allowed now): nothing to do.
  }
  return false;
}

/** The device's install chance, kept current as the browser's prompt comes and goes. */
export function useInstallChance(): InstallChance {
  const [chance, setChance] = useState<InstallChance>(() => installChance());
  useEffect(() => {
    const update = () => setChance(installChance());
    subscribers.add(update);
    update();
    return () => {
      subscribers.delete(update);
    };
  }, []);
  return chance;
}

/** Tests: forget the kept prompt and listener. */
export function resetInstallForTests(): void {
  deferred = null;
  installed = false;
  listeningOn = null;
  subscribers.clear();
}
