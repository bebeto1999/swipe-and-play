import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { CatalogEntry, CatalogIndex } from './catalog/catalog';
import type { StudioCatalog } from './catalog/studioGames';
import { createChallengesStore } from './social/challenges';
import { createHistoryStore } from './profile/history';
import { createReactionsStore } from './social/reactions';
import { setAppStudioCatalog } from './supabase/studioGamesSource';
import { testTracker } from './test/events';
import { WELCOME_KEY } from './welcome/Welcome';

// The merge with mMiner (2026-12-08): the link the studio's Published screen opens, `/?feed=1&g=<id>` on the web origin,
// opens the app on that Studio game's card (its build framed from the game origin's /u/<id>/), though the newest Studio
// games the catalog carries do not hold it, for a player of either arm, with no welcome first.

const OLD = 'u-0000000000aa';
const INDEX: CatalogIndex = {
  games: [
    { id: 'pop-parade', source: 'submitted', template: 'html5', title: 'Pop Parade', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/pop-parade.json', build: '/builds/pop-parade/' },
    { id: 'meldrop', source: 'submitted', template: 'html5', title: 'Meldrop', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/meldrop.json', build: '/builds/meldrop/' },
  ],
};
const old: CatalogEntry = { id: OLD, source: 'submitted', template: 'html5', category: 'timing', title: 'Old But Gold', creator: 'mia_plays', creatorHandle: 'mia_plays', tags: ['chill'], length: 'short', url: `http://games.test/u/${OLD}/`, build: `/u/${OLD}/`, added: '2026-11-01', studio: true };
const stores = () => ({
  reactions: createReactionsStore({ storage: null, owner: () => 'guest-under-test' }),
  history: createHistoryStore({ storage: null, owner: () => 'guest-under-test' }),
  challenges: createChallengesStore({ storage: null, owner: () => 'guest-under-test' }),
});

let byIds: ReturnType<typeof vi.fn>;

beforeEach(() => {
  byIds = vi.fn(async (ids: readonly string[]) => (ids.includes(OLD) ? [old] : []));
  const studio: StudioCatalog = { newest: vi.fn(async () => []), byIds };
  setAppStudioCatalog(studio);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
});

afterEach(() => {
  setAppStudioCatalog(undefined);
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapLanding;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('the deep link to a Studio game', () => {
  for (const landing of ['home', 'feed'] as const) {
    it(`/?feed=1&g=<id> opens on its card, fetched by id, for a player who never saw the welcome (landing: ${landing})`, async () => {
      if (landing === 'feed') window.__sapLanding = 'feed';
      expect(window.localStorage.getItem(WELCOME_KEY)).toBeNull();
      window.history.replaceState({}, '', `/?feed=1&g=${OLD}`);
      render(<App events={testTracker()} {...stores()} />);
      await screen.findByTestId('feed');
      expect(byIds).toHaveBeenCalledWith([OLD]);
      await waitFor(() => expect(document.querySelector('[data-active="true"]')?.textContent).toContain('Old But Gold'));
      const frame = document.querySelector<HTMLIFrameElement>('[data-active="true"] iframe');
      expect(frame?.getAttribute('src')).toContain(`/u/${OLD}/`);
      expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
    });
  }

  it('the card’s own Share link (/?g=<id>&s=share) opens on it too: a game’s link is the Feed at that game, Home being the landing', async () => {
    window.history.replaceState({}, '', `/?g=${OLD}&s=share`);
    render(<App events={testTracker()} {...stores()} />);
    await screen.findByTestId('feed');
    await waitFor(() => expect(document.querySelector('[data-active="true"]')?.textContent).toContain('Old But Gold'));
    expect(byIds).toHaveBeenCalledWith([OLD]);
  });
});
