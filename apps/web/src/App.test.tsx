import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_NAME } from '@sap/shared';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Studio SAP', tags: ['timing', 'rhythm'], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' },
  ],
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
});

afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('App shell', () => {
  it('renders a top bar with the wordmark and a stage with the first catalog game as a full-screen card', async () => {
    render(<App />);
    const shell = screen.getByTestId('shell');
    expect(shell.className.split(' ')).toEqual(expect.arrayContaining(['app', 'app--feed']));
    const topbar = within(shell).getByRole('banner');
    expect(within(topbar).getByRole('heading', { level: 1, name: APP_NAME })).toBeDefined();
    const stage = within(shell).getByRole('main');
    expect(stage.classList.contains('stage--feed')).toBe(true);
    const card = await within(stage).findByTestId('game-card');
    expect(within(card).getByRole('heading', { level: 2, name: 'Neon Metronome' })).toBeDefined();
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
    expect(screen.getAllByTestId('game-card')).toHaveLength(1);
    expect(document.querySelector('iframe[sandbox]')).not.toBeNull();
  });

  it('sets the Play pill as the one pink fill of the screen (design.md: Sticker)', async () => {
    render(<App />);
    await screen.findByTestId('game-card');
    expect(document.querySelectorAll('.btn--primary, .fill')).toHaveLength(1);
    expect(document.querySelector('.tagline')).toBeNull();
  });

  it('does not claim offline readiness before the service worker reports it', async () => {
    render(<App />);
    await screen.findByTestId('game-card');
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

  it('passes /?debug=1 to the card’s game', async () => {
    window.history.replaceState({}, '', '/?debug=1');
    render(<App />);
    await screen.findByTestId('game-card');
    expect(document.querySelector('iframe')?.getAttribute('src')).toContain('debug=1');
  });
});
