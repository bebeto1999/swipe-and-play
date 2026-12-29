import { afterEach, describe, expect, it } from 'vitest';
import { formatCount } from './counts';
import { deviceLanguage, language, languageFor, num, parseLanguageChoice, readyWords, sayIn, setLanguage, t, tn, told } from './i18n';
import { ordinal, standsLine } from './records';

const FR = readyWords({
  'Play again': 'Rejouer',
  'Beat my {0} on {1}': 'Bats mes {0} points sur {1}',
  '{n} like': '{n} j’aime',
  '{n} plays': '{n} parties',
  '{n} play': '{n} partie',
  'What’s wrong?': 'Qu’est-ce qui ne va pas ?',
  'No games for “{0}”.': 'Aucun jeu pour « {0} ».',
  'The {0} of {1} still stands.': 'Avec {0} points, {1} garde le record.',
  'Your story couldn’t be used: {0}': 'Ta story n’a pas pu être utilisée : {0}',
  'the video could not be read.': 'la vidéo n’a pas pu être lue.',
  'a player': 'un joueur',
});

afterEach(() => setLanguage('en'));

describe('the app’s languages (2026-12-22)', () => {
  it('follows the device: the first language the app speaks, else English', () => {
    expect(deviceLanguage(['fr-SN', 'en'])).toBe('fr');
    expect(deviceLanguage(['wo', 'fr-FR', 'en'])).toBe('fr');
    expect(deviceLanguage(['en-GB', 'fr'])).toBe('en');
    expect(deviceLanguage(['pt-BR'])).toBe('en');
    expect(deviceLanguage([])).toBe('en');
    expect(deviceLanguage(undefined)).toBe('en');
  });

  it('a pick wins over the device; anything else stored is auto', () => {
    expect(languageFor('en', ['fr'])).toBe('en');
    expect(languageFor('fr', ['en'])).toBe('fr');
    expect(languageFor('auto', ['fr-CA'])).toBe('fr');
    expect(parseLanguageChoice('fr')).toBe('fr');
    expect(parseLanguageChoice('de')).toBe('auto');
    expect(parseLanguageChoice(null)).toBe('auto');
  });

  it('says every sentence as written until a language is set', () => {
    expect(language()).toBe('en');
    expect(t('Play again')).toBe('Play again');
    expect(t`Beat my ${40} on ${'Hop'}`).toBe('Beat my 40 on Hop');
    expect(tn(1, '{n} play', '{n} plays')).toBe('1 play');
    expect(tn(0, '{n} play', '{n} plays')).toBe('0 plays');
    expect(num(1240)).toBe('1,240');
    expect(told('anything at all')).toBe('anything at all');
  });

  it('in French: the list’s words, a missing one in English, unbreakable spaces', () => {
    setLanguage('fr', FR);
    expect(t('Play again')).toBe('Rejouer');
    expect(t('Not in the list')).toBe('Not in the list');
    expect(t`Beat my ${num(1240)} on ${'Hop {0}'}`, 'a value with braces is left alone').toBe('Bats mes 1\u00a0240 points sur Hop {0}');
    expect(t('What’s wrong?')).toBe('Qu’est-ce qui ne va pas\u00a0?');
    expect(t`No games for “${'zzz'}”.`).toBe('Aucun jeu pour «\u00a0zzz\u00a0».');
  });

  it('speaks one language beside the app’s own, which stays (2026-12-29: the server, a link at a time)', () => {
    const fr = sayIn('fr', FR);
    expect(fr.t('Play again')).toBe('Rejouer');
    expect(fr.t`Beat my ${fr.num(1240)} on ${'Hop {0}'}`).toBe('Bats mes 1\u00a0240 points sur Hop {0}');
    expect([language(), t('Play again'), num(1240)]).toEqual(['en', 'Play again', '1,240']);
    setLanguage('fr', FR);
    const en = sayIn('en');
    expect([en.t('Play again'), en.num(1240), language()]).toEqual(['Play again', '1,240', 'fr']);
  });

  it('counts the French way: 0 and 1 are singular', () => {
    setLanguage('fr', FR);
    expect(tn(0, '{n} play', '{n} plays')).toBe('0 partie');
    expect(tn(1, '{n} play', '{n} plays')).toBe('1 partie');
    expect(tn(2, '{n} play', '{n} plays')).toBe('2 parties');
    expect(ordinal(1)).toBe('1er');
    expect(ordinal(2)).toBe('2e');
    expect(formatCount(1234)).toBe('1,2\u00a0k');
    expect(formatCount(999)).toBe('999');
  });

  it('words that came from the server in English are found whole or by their pattern', () => {
    setLanguage('fr', FR);
    expect(told('Play again')).toBe('Rejouer');
    expect(told('Your story couldn’t be used: the video could not be read.')).toBe('Ta story n’a pas pu être utilisée\u00a0: la vidéo n’a pas pu être lue.');
    expect(told('What a player wrote')).toBe('What a player wrote');
  });

  it('a possessive has its own sentence in French', () => {
    const record = { score: 1300, mine: false, holder: { handle: 'sam', house: false } } as unknown as Parameters<typeof standsLine>[0];
    expect(standsLine(record)).toBe('@sam’s 1,300 still stands.');
    setLanguage('fr', FR);
    expect(standsLine(record)).toBe('Avec 1\u00a0300 points, @sam garde le record.');
  });
});
