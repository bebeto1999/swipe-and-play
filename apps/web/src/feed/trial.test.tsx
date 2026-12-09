import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { GameCard } from './GameCard';
import type { GameStats } from './thompson';
import { TRIAL_DAYS, NEW_TAG, NEW_TAG_LABEL, TRIAL_SHOWN, daysBetween, inTrial, utcToday } from './trial';

const TODAY = '2026-12-09';
const studio = (id: string, added: string) => ({ id, studio: true as const, added });
const records = (games: Record<string, readonly [number, number]>): GameStats => ({ at: TODAY, games });

describe('the "New" chip on a player’s game in its trial (2026-12-09, polish point 1)', () => {
  it('counts whole UTC days', () => {
    expect(daysBetween('2026-12-01', TODAY)).toBe(8);
    expect(daysBetween('nope', TODAY)).toBeNull();
    expect(utcToday(Date.UTC(2026, 11, 9, 23, 59))).toBe(TODAY);
  });

  it('a Studio game published within the last two weeks with few showings (or none recorded)', () => {
    expect(inTrial(studio('u-1', '2026-12-08'), null, TODAY)).toBe(true);
    expect(inTrial(studio('u-1', '2026-12-08'), records({}), TODAY), 'no record yet').toBe(true);
    expect(inTrial(studio('u-1', '2026-12-08'), records({ 'u-1': [TRIAL_SHOWN - 1, 10] }), TODAY)).toBe(true);
    expect(inTrial(studio('u-1', '2026-12-08'), records({ 'u-1': [TRIAL_SHOWN, 10] }), TODAY), 'players have had their say').toBe(false);
  });

  it('never an older game, a catalog game, or a game without a publish day', () => {
    const old = new Date(Date.parse(`${TODAY}T00:00:00Z`) - TRIAL_DAYS * 86_400_000).toISOString().slice(0, 10);
    expect(inTrial(studio('u-2', old), null, TODAY)).toBe(false);
    expect(inTrial({ id: 'meldrop', added: '2026-12-08' }, null, TODAY)).toBe(false);
    expect(inTrial({ id: 'u-3', studio: true }, null, TODAY)).toBe(false);
    expect(inTrial(studio('u-4', '2026-12-10'), null, TODAY), 'a day in the future').toBe(false);
  });

  it('the card wears it first in its top row, and only when told', () => {
    const entry: CatalogEntry = { id: 'u-0123456789ab', template: 'html5', title: 'Tiny Tower', creator: 'Ana', tags: ['brainy'], length: 'short', url: 'https://games.test/u/u-0123456789ab/', build: '/u/u-0123456789ab/', studio: true, added: '2026-12-08' };
    const { rerender } = render(<GameCard entry={entry} gamesOrigin="https://games.test" previewEnv={{ reducedMotion: true, saveData: false }} tutorial={null} mark="new" />);
    const chip = screen.getByTestId('card-mark');
    expect(chip.textContent).toBe(`${NEW_TAG}${NEW_TAG_LABEL}`);
    expect(screen.getByTestId('card-sticker').firstElementChild).toBe(chip);
    rerender(<GameCard entry={entry} gamesOrigin="https://games.test" previewEnv={{ reducedMotion: true, saveData: false }} tutorial={null} />);
    expect(screen.queryByTestId('card-mark')).toBeNull();
  });
});
