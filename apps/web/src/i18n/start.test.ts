import { LANGUAGE_KEY, setLanguage, t } from '@sap/shared/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chooseLanguage, languageChoice, startApp, startLanguage } from './start';

const memory = (value?: string) => {
  const kept = new Map(value === undefined ? [] : [[LANGUAGE_KEY, value]]);
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, v: string) => void kept.set(key, v) };
};

afterEach(() => {
  setLanguage('en');
  document.documentElement.lang = 'en';
  vi.restoreAllMocks();
});

describe('the language the app starts in (2026-12-22)', () => {
  it('a phone in French opens the app in French, with nothing picked', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-SN', 'en']);
    expect(await startLanguage('auto')).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
    expect(t('Play again')).toBe('Rejouer');
  });

  it('a phone in another language opens it in English; a pick wins', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
    expect(await startLanguage('auto')).toBe('en');
    expect(await startLanguage('fr')).toBe('fr');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
    expect(await startLanguage('en')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('2026-12-28: an app that does not load says so in the player’s language, with a button that loads the page again', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const root = document.createElement('div');
    root.innerHTML = '<p>Swipe And Play</p>';
    const reload = vi.fn();
    const broken = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    await startApp(broken, { root, reload });
    expect(root.textContent).toBe('Could not load. Check your internet.Try again');
    root.querySelector('button')?.click();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-SN']);
    await startApp(broken, { root, reload });
    expect(root.textContent).toBe('Le chargement a échoué. Vérifie ta connexion.Réessayer');
    // One that loads: the page is the app's.
    root.innerHTML = '<p>Swipe And Play</p>';
    await startApp(async () => undefined, { root, reload });
    expect(root.textContent).toBe('Swipe And Play');
  });

  it('2026-12-28: the page itself has the name on the app’s dark ground while the app’s files are on their way', () => {
    const made = new DOMParser().parseFromString(readFileSync(join(__dirname, '../../index.html'), 'utf8'), 'text/html');
    expect(made.querySelector('#root')?.textContent?.trim()).toBe('Swipe And PlayTry again · Réessayer'); // the link shows by itself after 20 s, when not even the first script came
    expect(made.querySelector('style')?.textContent).toMatch(/html \{ background: #0E0A14; \}/);
  });

  it('keeps the pick on the device and opens the app again', () => {
    const storage = memory();
    const reload = vi.fn();
    expect(languageChoice(storage)).toBe('auto');
    chooseLanguage('fr', { storage, reload });
    expect(languageChoice(storage)).toBe('fr');
    chooseLanguage('auto', { storage, reload });
    expect(languageChoice(storage)).toBe('auto');
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
