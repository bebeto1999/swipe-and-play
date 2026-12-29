import { describe, expect, it } from 'vitest';
import { createChallenge, encodeChallenge } from './challenge';
import { FR_SHARED } from './fr-shared';
import { readyWords, sayIn } from './i18n';
import { appCard, challengeCard, creatorCard, gameCard } from './linkCard';
import { linkAddress, readLink, type AppLink } from './links';

const ORIGIN = 'https://play.example';
const CHALLENGE = createChallenge({ game: 'dune-dash', target: 1240, id: 'Ab3_x-', now: 1_766_000_000_000 });
const TOKEN = encodeChallenge(CHALLENGE);
const read = (search: string) => readLink(new URLSearchParams(search));

describe('the links people share (2026-12-29)', () => {
  it('are written on the app’s own origin, the language only when it is not English', () => {
    expect(linkAddress({ kind: 'app' }, ORIGIN)).toBe(`${ORIGIN}/`);
    expect(linkAddress({ kind: 'game', game: 'dune-dash' }, ORIGIN, 'en')).toBe(`${ORIGIN}/?g=dune-dash&s=share`);
    expect(linkAddress({ kind: 'game', game: 'dune-dash' }, ORIGIN, 'fr')).toBe(`${ORIGIN}/?g=dune-dash&s=share&l=fr`);
    expect(linkAddress({ kind: 'challenge', challenge: CHALLENGE }, ORIGIN, 'fr')).toBe(`${ORIGIN}/?g=dune-dash&c=${TOKEN}&s=challenge&l=fr`);
    expect(linkAddress({ kind: 'creator', handle: 'mia' }, ORIGIN, 'fr')).toBe(`${ORIGIN}/?creator=mia&l=fr`);
  });

  it('read back as they were written', () => {
    const links: AppLink[] = [{ kind: 'app' }, { kind: 'game', game: 'u-0123456789ab' }, { kind: 'challenge', challenge: CHALLENGE }, { kind: 'creator', handle: 'mia_plays' }];
    for (const link of links) for (const language of ['en', 'fr'] as const) expect(readLink(new URL(linkAddress(link, ORIGIN, language)).searchParams)).toEqual({ link, language });
  });

  it('are read as the app opens them: a page over a game, a token only for its own game', () => {
    expect(read('feed=1&g=dune-dash').link).toEqual({ kind: 'game', game: 'dune-dash' });
    expect(read('creator=mia&g=dune-dash').link).toEqual({ kind: 'creator', handle: 'mia' });
    for (const c of ['', 'hello', TOKEN.replace('1240', '9999'), TOKEN.replace('v1.', 'v9.')]) expect(read(`g=dune-dash&c=${c}`).link, c).toEqual({ kind: 'game', game: 'dune-dash' });
    expect(read(`g=neon-metronome&c=${TOKEN}`).link).toEqual({ kind: 'game', game: 'neon-metronome' });
  });

  it('anything else is the app, in English', () => {
    for (const search of ['', 'profile=1', 'g=', 'g=%22%3E%3Cscript%3E', 'g=../../x', 'creator=%40mia%3Cb%3E', `c=${TOKEN}`]) expect(read(search), search).toEqual({ link: { kind: 'app' }, language: 'en' });
    for (const l of ['', 'de', 'FR', '%3Cb%3E']) expect(read(`l=${l}`).language, l).toBe('en');
  });
});

describe('what their preview says', () => {
  const en = sayIn('en');
  const fr = sayIn('fr', readyWords(FR_SHARED));
  const game = { title: 'Hoop', line: 'Throw.', house: true };

  it('a game, with the best score everybody sees on its card', () => {
    expect(gameCard(en, game)).toEqual({ title: 'Hoop', line: 'Throw.', alt: 'A picture from the game Hoop' });
    expect(gameCard(en, game, { score: 5005.4, handle: 'sam' }).line).toBe('Best score: 5,005 by @sam. Throw.');
    expect(gameCard(en, game, { score: 5, handle: null }).line).toBe('Best score: 5 by a player. Throw.');
    expect(gameCard(en, game, { score: 5, handle: 'swipeandplay' }).line).toBe('Best score: 5 by Swipe And Play. Throw.');
    expect(gameCard(fr, game, { score: 5005, handle: 'sam' }).line).toBe('Record\u00a0: 5\u00a0005, par @sam. Throw.');
    expect(gameCard(en, { ...game, line: null }).line).toBe('Play Hoop on Swipe And Play');
  });

  it('a challenge, a player’s page, the app', () => {
    expect(challengeCard(en, game, 5005).title).toBe('Beat 5,005 on Hoop');
    expect(challengeCard(fr, game, 5005).title).toBe('Bats le score de 5\u00a0005 sur Hoop');
    expect(creatorCard(en, 'mia')).toEqual({ title: '@mia on Swipe And Play', line: 'See @mia’s games on Swipe And Play', alt: 'A few of the games on Swipe And Play' });
    expect(appCard(en)).toEqual({ title: 'Swipe And Play', line: 'Swipe. Play. No more choosing.', alt: 'A few of the games on Swipe And Play' });
  });
});
