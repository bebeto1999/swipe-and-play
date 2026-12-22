/**
 * The browser may say the app can be installed (`beforeinstallprompt`) before the app's own file has run: since 2026-12-22
 * `main.tsx` waits for the player's language first. It says so once, so `main.tsx` catches it here at once and
 * `listenForInstall` (`install.ts`) takes it over.
 */
let early: Event | null = null;

export function catchEarlyPrompt(target: Pick<Window, 'addEventListener'> = window): void {
  target.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    early = event;
  }, { once: true });
}

/** The prompt caught before the app was there, once; null when there was none. */
export function takeEarlyPrompt(): Event | null {
  const event = early;
  early = null;
  return event;
}
