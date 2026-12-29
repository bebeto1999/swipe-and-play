import { LANGUAGE_KEY, deviceLanguage, language, languageFor, parseLanguageChoice, readyWords, setLanguage, type Language, type LanguageChoice } from '@sap/shared/i18n';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * The player's language (the owner, 2026-12-22): the device's own ("fr-SN" is French) until they pick one in Settings,
 * kept on this device (`sap:language`). `main.tsx` waits for this before it loads the app (`startApp` below, `boot.tsx`), so
 * every screen's words, the ones made at import too, are in that language. The French list is a file of its own: a player in
 * English never downloads it. If it cannot load (offline before the first visit ended), the app opens in English.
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

/**
 * What the page says when the app's own files do not come (2026-12-28), in both languages right here: the French list may
 * be the file that failed.
 */
export const START_FAILED: Record<Language, { line: string; again: string }> = {
  en: { line: 'Could not load. Check your internet.', again: 'Try again' },
  fr: { line: 'Le chargement a échoué. Vérifie ta connexion.', again: 'Réessayer' },
};

/**
 * The language, then the app (`load`: `boot.tsx`). A line that breaks before the app's file has come left an empty page for
 * good; now the page says so, in the place index.html keeps for it, with a button that loads it again.
 */
export async function startApp(load: () => Promise<unknown>, { root = document.getElementById('root'), reload = () => window.location.reload() }: { root?: HTMLElement | null; reload?: () => void } = {}): Promise<void> {
  try {
    await startLanguage();
    await load();
  } catch (error) {
    console.error('[sap:start]', error);
    const words = START_FAILED[languageFor(languageChoice(), preferred())];
    const box = document.createElement('div');
    box.className = 'start';
    box.setAttribute('role', 'alert');
    const line = document.createElement('p');
    line.textContent = words.line;
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = words.again;
    again.addEventListener('click', () => reload());
    box.append(line, again);
    root?.replaceChildren(box);
  }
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
