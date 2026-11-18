import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_NAME } from '@sap/shared';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';
import { WELCOME_KEY } from './welcome/Welcome';

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Studio SAP', tags: ['timing', 'rhythm'], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' },
  ],
};

beforeEach(() => {
  // A returning visitor: the welcome (step 15, welcome/Welcome.test.tsx) is behind them, `/` opens on the feed.
  window.localStorage.setItem(WELCOME_KEY, '1');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
});

afterEach(() => {
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('App shell', () => {
  it('renders a top bar with the wordmark and a stage with the feed: the catalog as cards, the first one active', async () => {
    render(<App />);
    const shell = screen.getByTestId('shell');
    expect(shell.className.split(' ')).toEqual(expect.arrayContaining(['app', 'app--feed']));
    const topbar = within(shell).getByRole('banner');
    expect(within(topbar).getByRole('heading', { level: 1, name: APP_NAME })).toBeDefined();
    const stage = within(shell).getByRole('main');
    expect(stage.classList.contains('stage--feed')).toBe(true);
    const feed = await within(stage).findByRole('list', { name: 'Games' });
    expect(feed.querySelectorAll(':scope > li')).toHaveLength(3); // two games and the closing card
    const cards = screen.getAllByTestId('game-card');
    expect(cards).toHaveLength(2);
    const active = document.querySelectorAll('[data-testid="game-card"][data-active="true"]');
    expect(active).toHaveLength(1);
    const card = active[0] as HTMLElement;
    expect(within(card).getByRole('heading', { level: 2, name: 'Neon Metronome' })).toBeDefined();
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
    expect(document.querySelectorAll('iframe[sandbox]'), 'the active frame and the warm next one').toHaveLength(2);
    expect(document.querySelectorAll('[data-testid="game-host"][data-held="true"]')).toHaveLength(1);
    // The URL is written by an effect after the list renders: wait for it (a loaded machine runs it late).
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('g')).toBe('neon-metronome'));
  });

  it('sets the Play pill as the one pink fill of the screen (design.md: Sticker): the other cards are inert, off-screen', async () => {
    render(<App />);
    await screen.findByTestId('feed');
    expect(document.querySelectorAll('[data-active="true"] .btn--primary, .fill')).toHaveLength(1);
    for (const pill of document.querySelectorAll('.btn--primary')) {
      const item = pill.closest('li');
      if (item?.getAttribute('data-active') !== 'true') expect(item?.hasAttribute('inert')).toBe(true);
    }
    expect(document.querySelector('.tagline')).toBeNull();
  });

  it('does not claim offline readiness before the service worker reports it', async () => {
    render(<App />);
    await screen.findByTestId('feed');
    expect(screen.queryByText(/offline/i)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says so when the catalog cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be read/);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('keeps the game host demo on a scrolling stage for /?host=<id>', async () => {
    window.history.replaceState({}, '', '/?host=dune-dash');
    render(<App />);
    expect(screen.getByTestId('shell').classList.contains('app--feed')).toBe(false);
    expect(screen.getByRole('main').classList.contains('stage--feed')).toBe(false);
    expect(await screen.findByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();
    expect(screen.queryByTestId('game-card')).toBeNull();
    expect(document.querySelector('iframe[sandbox]')).not.toBeNull();
  });

  it('passes /?debug=1 to the card’s game and keeps it in the URL beside the game id', async () => {
    window.history.replaceState({}, '', '/?debug=1');
    render(<App />);
    await screen.findByTestId('feed');
    expect(document.querySelector('iframe')?.getAttribute('src')).toContain('debug=1');
    await waitFor(() => expect(window.location.search).toBe('?debug=1&g=neon-metronome'));
  });

  it('opens on the game /?g=<id> names', async () => {
    window.history.replaceState({}, '', '/?g=dune-dash');
    render(<App />);
    await screen.findByTestId('feed');
    const active = document.querySelector('[data-testid="game-card"][data-active="true"]') as HTMLElement;
    expect(within(active).getByRole('heading', { level: 2, name: 'Dune Dash' })).toBeDefined();
    expect(document.querySelector('iframe')?.getAttribute('src')).toContain(encodeURIComponent('/catalog/dune-dash.json'));
  });
});
