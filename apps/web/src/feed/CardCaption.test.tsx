import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { CardCaption } from './CardCaption';
import { GameCard, type PreviewEnv } from './GameCard';

// Game descriptions (2026-12-09): the caption under the title on the card, like an Instagram caption. jsdom lays nothing
// out, so "clipped" (the text runs past its two lines) is played by the element's heights.

const GAMES = 'http://games.test';
const MOVING: PreviewEnv = { reducedMotion: false, saveData: false };
const ENTRY: CatalogEntry = {
  id: 'neon-metronome',
  template: 'tap-timing',
  title: 'Neon Metronome',
  creator: 'Swipe And Play',
  creatorHandle: 'swipeandplay',
  tags: ['rhythm'],
  length: 'short',
  url: '/catalog/neon-metronome.json', build: '/builds/neon-metronome/',
};
/** 106 characters: within the rule, three lines on a phone. */
const LONG = 'Tap on the beat as the lights swing past, chain perfect hits to build a streak, and keep the rhythm going.';

/** Lays the caption out `lines` lines tall, two showing. */
function layout(lines: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(18 * lines);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(18 * Math.min(lines, 2));
}

afterEach(() => vi.restoreAllMocks());

describe('the card caption', () => {
  it('shows a description that fits as text that takes no tap', () => {
    layout(1);
    render(<CardCaption text={'Tap on the beat.\nKeep the streak.'} />);
    expect(screen.getByTestId('card-caption').textContent).toBe('Tap on the beat.\nKeep the streak.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows nothing for no description, or one that does not read', () => {
    for (const text of [undefined, null, '', '   ', 42, 'x'.repeat(121), 'One\ntwo\nthree', 'See mygames.com']) {
      const { container, unmount } = render(<CardCaption text={text} />);
      expect(container.innerHTML, String(text)).toBe('');
      unmount();
    }
  });

  it('clips a long one with "… more", which opens it in place and closes it again', () => {
    layout(3);
    render(<CardCaption text={LONG} />);
    const more = screen.getByRole('button', { name: '… more' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.getAttribute('aria-controls')).toBe(screen.getByText(LONG).id);
    act(() => void fireEvent.click(more));
    expect(screen.getByTestId('card-caption').hasAttribute('data-open')).toBe(true);
    const less = screen.getByRole('button', { name: 'Less' });
    expect(less.getAttribute('aria-expanded')).toBe('true');
    act(() => void fireEvent.click(less));
    expect(screen.getByTestId('card-caption').hasAttribute('data-open')).toBe(false);
    expect(screen.getByRole('button', { name: '… more' })).toBeTruthy();
  });

  it('sits under the title at the card foot; "… more" opens it without starting the game', () => {
    layout(3);
    render(<GameCard entry={{ ...ENTRY, description: LONG }} gamesOrigin={GAMES} previewEnv={MOVING} tutorial={null} />);
    const card = screen.getByTestId('game-card');
    const win = document.querySelector('iframe')?.contentWindow ?? null;
    const posted: unknown[] = [];
    if (win) vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
    const foot = card.querySelector('.card__foot');
    expect(foot?.lastElementChild?.getAttribute('data-testid')).toBe('card-caption');
    expect(foot?.querySelector('.card__title + .card__caption')).not.toBeNull();
    act(() => void fireEvent.click(screen.getByRole('button', { name: '… more' })));
    expect(screen.getByTestId('card-caption').hasAttribute('data-open')).toBe(true);
    expect(posted.filter((m) => (m as { type?: string }).type === 'sap:mode')).toEqual([]);
    expect(card.getAttribute('data-phase')).not.toBe('playing');
  });

  it('a card without a description has no caption', () => {
    render(<GameCard entry={ENTRY} gamesOrigin={GAMES} previewEnv={MOVING} tutorial={null} />);
    expect(screen.queryByTestId('card-caption')).toBeNull();
  });
});
