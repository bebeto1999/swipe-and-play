import { LANGUAGE_KEY, language, languageFor, parseLanguageChoice, readyWords, setLanguage, type Language } from '@sap/shared/i18n';

/**
 * The studio's language (the owner, 2026-12-22): the one the player has in Swipe And Play. The two share an address, so
 * the pick made in the app's Settings (`sap:language`) is read here; without one, the device's own language. The games
 * made here stay in the language their maker writes them in.
 */
function choice(): string | null {
  try {
    return window.localStorage.getItem(LANGUAGE_KEY);
  } catch {
    return null;
  }
}

const wanted = (): Language => languageFor(parseLanguageChoice(choice()), navigator.languages?.length ? navigator.languages : [navigator.language]);

export async function startLanguage(): Promise<Language> {
  if (wanted() === 'fr') {
    try {
      const { FR } = await import('./fr');
      setLanguage('fr', readyWords(FR));
    } catch {
      setLanguage('en');
    }
  } else setLanguage('en');
  document.documentElement.lang = language();
  return language();
}

/** What the page says when the studio's own files do not come (2026-12-28), in both languages here: the French list may be the file that failed. */
export const START_FAILED: Record<Language, { line: string; again: string }> = {
  en: { line: 'Could not load. Check your internet.', again: 'Try again' },
  fr: { line: 'Le chargement a échoué. Vérifie ta connexion.', again: 'Réessayer' },
};

/** The language, then the studio (`load`: `boot.tsx`). When its file does not come, the page says so where index.html shows its ring, which would turn for good. */
export async function startStudio(load: () => Promise<unknown>, root = document.getElementById('app'), reload = () => window.location.reload()): Promise<void> {
  try {
    await startLanguage();
    await load();
  } catch (error) {
    console.error('[sap:start]', error);
    const words = START_FAILED[wanted()];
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
