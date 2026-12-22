import { LANGUAGE_KEY, setLanguage, t } from '@sap/shared/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseLanguage, languageChoice, startLanguage } from './start';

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
