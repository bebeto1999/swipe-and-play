import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { GameCard, LENGTH_LABEL, SIDE_ACTIONS, type GameCardProps } from './GameCard';

// GameCard in jsdom: the game side is played by dispatching MessageEvents with the iframe's own
// window as `source` (the GameHost.test pattern); what the card sends is read from a spy on that
// window's postMessage.

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = {
  id: 'neon-metronome',
  template: 'tap-timing',
  title: 'Neon Metronome',
  creator: 'Studio SAP',
  tags: ['timing', 'rhythm', 'neon'],
  length: 'short',
  url: '/catalog/neon-metronome.json',
};

function mount(props: Partial<GameCardProps> = {}) {
  const utils = render(<GameCard entry={ENTRY} gamesOrigin={GAMES} {...props} />);
  const card = screen.getByTestId('game-card');
  const iframe = document.querySelector('iframe');
  const win = iframe?.contentWindow ?? null;
  const posted: unknown[] = [];
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const fromGame = (data: unknown) => {
    if (!win) throw new Error('no game frame to speak for');
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win }));
    });
  };
  const ready = () => fromGame({ type: 'sap:ready', needsVerticalInput: false });
  const phase = () => card.getAttribute('data-phase');
  const chrome = card.querySelector('.card__chrome') as HTMLElement;
  return { ...utils, card, iframe, posted, fromGame, ready, phase, chrome };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GameCard: the chrome', () => {
  it('shows the title, the byline, the tags and the length, with one Play action', () => {
    const { card } = mount();
    expect(within(card).getByRole('heading', { level: 2, name: 'Neon Metronome' })).toBeDefined();
    expect(card.getAttribute('aria-labelledby')).toBe(within(card).getByRole('heading', { level: 2 }).id);
    expect(within(card).getByText('by Studio SAP')).toBeDefined();
    const chips = within(within(card).getByRole('list', { name: 'Tags' })).getAllByRole('listitem');
    expect(chips.map((c) => c.textContent)).toEqual(['timing', 'rhythm', 'neon', LENGTH_LABEL.short]);
    expect(chips.slice(0, 3).every((c) => c.classList.contains('tag'))).toBe(true);
    const play = within(card).getByRole('button', { name: 'Play' });
    expect(play.className.split(' ')).toEqual(expect.arrayContaining(['btn', 'btn--primary']));
    expect(card.querySelectorAll('.btn--primary')).toHaveLength(1);
    expect(play.hasAttribute('disabled')).toBe(false);
  });

  it('has a labelled rail of side-action placeholders that stay focusable', () => {
    const { card } = mount();
    const rail = within(card).getByRole('list', { name: 'Actions' });
    const buttons = within(rail).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(SIDE_ACTIONS.map((a) => a.label));
    expect(SIDE_ACTIONS.map((a) => a.label)).toEqual(['Like', 'Save', 'Share', 'Report']);
    for (const button of buttons) {
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.hasAttribute('disabled')).toBe(false); // focusable: visible focus is part of the step
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(button.getAttribute('aria-describedby')).toBeTruthy();
    }
    expect(screen.getByText('Coming soon').id).toBe(buttons[0]?.getAttribute('aria-describedby'));
  });

  it('mounts no game host when inactive, and keeps the chrome', () => {
    const { card, iframe, phase } = mount({ active: false });
    expect(iframe).toBeNull();
    expect(card.getAttribute('data-active')).toBe('false');
    expect(phase()).toBe('preview');
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
  });
});

describe('GameCard: the game behind it', () => {
  it('hosts the game eagerly in preview on entry, covering it while it loads', () => {
    const { card, iframe, posted, ready, phase } = mount({ debug: true });
    expect(iframe?.getAttribute('loading')).toBe('eager');
    expect(iframe?.getAttribute('title')).toBe('Neon Metronome');
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
    expect(iframe?.getAttribute('src')).toContain(encodeURIComponent(new URL('/catalog/neon-metronome.json', window.location.href).toString()));
    expect(iframe?.getAttribute('src')).toContain('debug=1');
    expect(phase()).toBe('loading');
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(within(card).getByText('Loading the game')).toBeDefined();
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(phase()).toBe('preview');
    expect(within(card).queryByText('Loading the game')).toBeNull();
    expect(within(card).queryByTestId('score')).toBeNull();
  });

  it('Play switches the game to play mode in place and fades the chrome out of the way', () => {
    const { card, posted, ready, fromGame, phase, chrome } = mount();
    ready();
    expect(chrome.hasAttribute('inert')).toBe(false);
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(phase()).toBe('playing');
    expect(chrome.hasAttribute('inert')).toBe(true);
    expect(card.classList.contains('card--playing')).toBe(true);
    expect(within(card).getByTestId('score').textContent).toBe('0');
    fromGame({ type: 'sap:score', score: 12 });
    expect(within(card).getByTestId('score').textContent).toBe('12');
  });

  it('shows the result on over, with Play again restarting and Next a placeholder', () => {
    const { card, posted, ready, fromGame, phase, chrome } = mount();
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 29, seconds: 3.1 });
    expect(phase()).toBe('over');
    expect(chrome.hasAttribute('inert')).toBe(false);
    const over = within(card).getByTestId('over');
    expect(over.getAttribute('role')).toBe('status');
    expect(within(over).getByRole('heading', { level: 3, name: 'Game over' })).toBeDefined();
    expect(over.textContent).toContain('29 points in 3.1 s');
    expect(within(card).queryByRole('button', { name: 'Play' })).toBeNull();
    expect(within(card).queryByTestId('score')).toBeNull();
    const next = within(over).getByRole('button', { name: 'Next' });
    expect(next.getAttribute('aria-disabled')).toBe('true');
    act(() => within(over).getByRole('button', { name: 'Play again' }).click());
    expect(posted.at(-1)).toEqual({ type: 'sap:restart' });
    expect(phase()).toBe('playing');
    expect(within(card).queryByTestId('over')).toBeNull();
  });

  it('wires Next to the feed when given a handler', () => {
    const onNext = vi.fn();
    const { card, ready, fromGame } = mount({ onNext });
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 1, seconds: 2 });
    const next = within(card).getByRole('button', { name: 'Next' });
    expect(next.hasAttribute('aria-disabled')).toBe(false);
    act(() => next.click());
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('puts a load error on the card and disables Play', () => {
    const { card, fromGame, phase } = mount();
    fromGame({ type: 'sap:event', name: 'load-error', data: { url: 'x', issues: [] } });
    expect(phase()).toBe('error');
    expect(within(card).getByRole('alert').textContent).toMatch(/could not load/i);
    expect(within(card).getByRole('button', { name: 'Play' }).hasAttribute('disabled')).toBe(true);
    expect(card.classList.contains('card--error')).toBe(true);
  });

  it('forgets its run when it leaves the screen and comes back in preview with a fresh host', () => {
    const { card, ready, fromGame, phase, rerender } = mount();
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 3, seconds: 1 });
    expect(phase()).toBe('over');

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} active={false} />);
    expect(document.querySelector('iframe')).toBeNull();
    expect(phase()).toBe('preview');
    expect(within(card).queryByTestId('over')).toBeNull();
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} active />);
    expect(phase()).toBe('loading'); // not the stale result, not a game already in play mode
    const win = document.querySelector('iframe')?.contentWindow;
    if (!win) throw new Error('no new frame');
    const posted: unknown[] = [];
    vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
    act(() => void window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:ready', needsVerticalInput: false }, origin: GAMES, source: win })));
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(phase()).toBe('preview');
  });

  it('plays a play wish made while loading as soon as the game is ready', () => {
    const { card, posted, ready, phase } = mount();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(posted).toEqual([]);
    ready();
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'play' }]);
    expect(phase()).toBe('playing');
  });
});

describe('GameCard: the warm next card (step 11)', () => {
  it('mounts the host held and eager while inactive, covers it while it loads, sends nothing on ready, and starts the same frame on activation', () => {
    const { card, iframe, posted, ready, phase, rerender } = mount({ active: false, warm: true, debug: true });
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('loading')).toBe('eager');
    expect(iframe?.getAttribute('src')).toContain('debug=1');
    expect(card.getAttribute('data-active')).toBe('false');
    expect(card.getAttribute('data-warm')).toBe('true');
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held')).toBe('true');
    expect(phase()).toBe('loading');
    expect(within(card).getByText('Loading the game')).toBeDefined();
    ready();
    expect(posted, 'held: no mode goes out').toEqual([]);
    expect(phase()).toBe('preview');
    expect(within(card).queryByText('Loading the game')).toBeNull();
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-state')).toBe('ready');

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} debug active warm={false} />);
    expect(document.querySelector('iframe'), 'the same frame').toBe(iframe);
    expect(posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(phase()).toBe('preview');
    expect(card.getAttribute('data-warm')).toBeNull();
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-state')).toBe('playing');
  });

  it('ignores warm while active, and a card that leaves the screen as the next one re-warms with a fresh held frame', () => {
    const { card, iframe, ready, fromGame, phase, rerender } = mount({ warm: true });
    expect(card.getAttribute('data-warm')).toBeNull();
    ready();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 3, seconds: 1 });
    expect(phase()).toBe('over');

    rerender(<GameCard entry={ENTRY} gamesOrigin={GAMES} active={false} warm />);
    const fresh = document.querySelector('iframe');
    expect(fresh).not.toBeNull();
    expect(fresh, 'the run is not kept: a fresh frame, held').not.toBe(iframe);
    expect(card.querySelector('[data-testid="game-host"]')?.getAttribute('data-held')).toBe('true');
    expect(phase()).toBe('loading');
    expect(within(card).queryByTestId('over')).toBeNull();
    const win = (fresh as HTMLIFrameElement).contentWindow;
    if (!win) throw new Error('no new frame');
    const posted: unknown[] = [];
    vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
    act(() => void window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:ready', needsVerticalInput: false }, origin: GAMES, source: win })));
    expect(posted).toEqual([]);
    expect(phase()).toBe('preview');
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
  });
});
