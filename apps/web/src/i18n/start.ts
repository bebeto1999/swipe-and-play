import { LANGUAGE_KEY, deviceLanguage, language, languageFor, parseLanguageChoice, readyWords, setLanguage, type Language, type LanguageChoice } from '@sap/shared/i18n';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * The player's language (the owner, 2026-12-22): the device's own ("fr-SN" is French) until they pick one in Settings,
 * kept on this device (`sap:language`). `main.tsx` waits for this before it loads the app (`boot.tsx`), so every screen's
 * words, the ones made at import too, are in that language. The French list is a file of its own: a player in English
 * never downloads it. If it cannot load (offline before the first visit ended), the app opens in English.
 */
export function languageChoice(storage: KeyValueStore | null = safeLocalStorage()): LanguageChoice {
  try {
    return parseLanguageChoice(storage?.getItem(LANGUAGE_KEY));
  } catch {
    return 'auto';
  }
}

const preferred = (): readonly string[] => (typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]);

/** What the device itself asks for (the "Auto" choice's word). */
export const deviceSays = (): Language => deviceLanguage(preferred());

export async function startLanguage(choice: LanguageChoice = languageChoice()): Promise<Language> {
  const wanted = languageFor(choice, preferred());
  if (wanted === 'fr') {
    try {
      const { FR } = await import('./fr');
      setLanguage('fr', readyWords(FR));
    } catch {
      setLanguage('en');
    }
  } else setLanguage('en');
  if (typeof document !== 'undefined') document.documentElement.lang = language();
  return language();
}

/** Keeps the pick and opens the app again on the same page: every word of it starts in the new language. */
export function chooseLanguage(choice: LanguageChoice, { storage = safeLocalStorage(), reload = () => window.location.reload() }: { storage?: KeyValueStore | null; reload?: () => void } = {}): void {
  try {
    storage?.setItem(LANGUAGE_KEY, choice);
  } catch {
    // A private window: the pick cannot be kept, so the device's language stays.
  }
  reload();
}
