import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { discoverShelves } from '../grid/shelves';
import { GameCard } from './GameCard';
import { PICK_LIFT, PICK_TAG, PICK_TAG_LABEL, pickBar, pickRate, playersPicks } from './picks';
import { PRIOR_MEAN_DEFAULT, type GameStats } from './thompson';

const TODAY = '2026-12-09';
const game = (id: string, studio: boolean): CatalogEntry => ({
  id,
  template: studio ? 'html5' : 'runner',
  title: id,
  creator: 'Ana',
  tags: ['brainy'],
  length: 'short',
  url: `https://games.test/u/${id}/`,
  build: `/u/${id}/`,
  added: '2026-11-01',
  ...(studio ? { studio: true as const } : {}),
});
// The catalog's mean: 690 held of 1,800 shown (0.383), so the bar is 0.575.
const STATS: GameStats = {
  at: TODAY,
  games: {
    classic: [1000, 200],
    'u-good': [200, 120], // 0.60: a pick
    'u-ok': [200, 70], // 0.35: not yet
    'u-young': [100, 90], // still in its trial ("New"), never a pick
    'u-best': [300, 210], // 0.70: the best pick
  },
};
const GAMES = ['classic', 'u-ok', 'u-good', 'u-young', 'u-best'].map((id) => game(id, id.startsWith('u-')));

describe('Players’ picks (2026-12-09, polish point 5)', () => {
  it('the bar is the catalog’s mean hold rate times the lift (the default mean with too few records)', () => {
    expect(pickBar(STATS)).toBeCloseTo((690 / 1800) * PICK_LIFT, 6);
    expect(pickBar({ at: TODAY, games: { x: [10, 9] } })).toBeCloseTo(PRIOR_MEAN_DEFAULT * PICK_LIFT, 6);
  });

  it('a player’s game past its trial that players keep playing; the best first', () => {
    expect(playersPicks(GAMES, STATS).map((g) => g.id)).toEqual(['u-best', 'u-good']);
    expect(pickRate(game('classic', false), STATS), 'the catalog’s own games are not picks').toBeNull();
    expect(pickRate(game('u-young', true), STATS), 'a game in its trial').toBeNull();
    expect(pickRate(game('u-none', true), STATS), 'no record').toBeNull();
    expect(playersPicks(GAMES, null)).toEqual([]);
  });

  it('Discover shows them on their own shelf, after New this week, and only with records', () => {
    const shelves = discoverShelves({ games: GAMES, today: TODAY, mood: null, stats: STATS });
    expect(shelves.map((s) => s.id)).toEqual(['picks', 'studio']);
    expect(shelves[0]?.title).toBe('Players’ picks');
    expect(shelves[0]?.games.map((g) => g.id)).toEqual(['u-best', 'u-good']);
    expect(discoverShelves({ games: GAMES, today: TODAY, mood: null }).map((s) => s.id)).toEqual(['studio']);
  });

  it('the card wears the chip first in its top row', () => {
    render(<GameCard entry={game('u-best', true)} gamesOrigin="https://games.test" previewEnv={{ reducedMotion: true, saveData: false }} tutorial={null} mark="pick" />);
    const chip = screen.getByTestId('card-mark');
    expect(chip.dataset.mark).toBe('pick');
    expect(chip.textContent).toBe(`${PICK_TAG}${PICK_TAG_LABEL}`);
    expect(screen.getByTestId('card-sticker').firstElementChild).toBe(chip);
  });
});
