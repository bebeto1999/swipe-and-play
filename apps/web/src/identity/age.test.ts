import { afterEach, describe, expect, it, vi } from 'vitest';
import { FR } from '../i18n/fr';
import { memoryKeyValue } from '../test/supabase';
import { AGE_BRACKETS, AGE_BRACKET_LABELS, bandOf, rememberUnderAge, underAgeOnDevice, youngerBand } from './age';

describe('the age rule', () => {
  it('asks in three neutral brackets and keeps only a band: under 13 none, 13 to 15 teen, 16 and over adult', () => {
    expect(AGE_BRACKETS.map((b) => AGE_BRACKET_LABELS[b])).toEqual(['Under 13', '13 to 15', '16 or over']);
    expect(bandOf('under-13')).toBeNull();
    expect(bandOf('13-15')).toBe('teen');
    expect(bandOf('16-plus')).toBe('adult');
  });

  it('two answers for one account: the younger band wins', () => {
    expect(youngerBand('adult', 'teen')).toBe('teen');
    expect(youngerBand('teen', 'adult')).toBe('teen');
    expect(youngerBand(null, 'adult')).toBe('adult');
    expect(youngerBand(undefined, undefined)).toBeNull();
  });

  it('remembers an under-13 answer on this device only (a time, nothing else)', () => {
    const storage = memoryKeyValue();
    expect(underAgeOnDevice(storage)).toBe(false);
    expect(rememberUnderAge(storage, 123)).toBe(true);
    expect(underAgeOnDevice(storage)).toBe(true);
    expect(JSON.parse(storage.getItem('sap:age-gate') ?? '{}')).toEqual({ v: 1, at: 123 });
    expect(rememberUnderAge(null)).toBe(false);
  });
});

describe('the age question in French', () => {
  afterEach(() => vi.resetModules());

  it('all three choices are in French (2026-12-28: two stayed in English)', async () => {
    // The words are read once, as the file loads: a French phone sets the language first.
    vi.resetModules();
    const i18n = await import('@sap/shared/i18n');
    i18n.setLanguage('fr', FR);
    const french = await import('./age');
    expect(french.AGE_BRACKETS.map((b) => french.AGE_BRACKET_LABELS[b])).toEqual(['Moins de 13 ans', '13 à 15 ans', '16 ans ou plus']);
  });
});
