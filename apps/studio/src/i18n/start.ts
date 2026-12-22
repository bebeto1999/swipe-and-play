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

export async function startLanguage(): Promise<Language> {
  const wanted = languageFor(parseLanguageChoice(choice()), navigator.languages?.length ? navigator.languages : [navigator.language]);
  if (wanted === 'fr') {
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
