import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';
import { createAccounts } from './identity/account';
import { IDENTITY_LATER } from './identity/CreatorIdentitySheet';
import { createGuestStore } from './identity/guest';
import { createReportsStore } from './moderation/reports';
import { createHistoryStore } from './profile/history';
import { createChallengesStore } from './social/challenges';
import type { SocialSource } from './social/creators';
import { createReactionsStore } from './social/reactions';
import { createCloudSession } from './supabase/session';
import { testTracker } from './test/events';
import { fakeSupabase, memoryKeyValue } from './test/supabase';
import { WELCOME_KEY } from './welcome/Welcome';

// The sheet to pick a handle after the first sign-in (v1.1 step 3), in the real order (2026-12-28): the app is on screen as a
// guest's, and only then does the return from Google end (boot.tsx). It was asked once, before that, so it never opened.

const INDEX: CatalogIndex = { games: [{ id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Swipe And Play', tags: [], length: 'short', url: '/catalog/dune-dash.json' }] };

/** A guest's app, back from Google; `finish` ends the sign-in. */
async function backFromGoogle(known: { handle: string; avatar: string } | null) {
  const social = {
    creatorPage: async () => null,
    counts: async () => new Map(),
    scoreRank: async () => null,
    creatorGames: async () => [],
    checkHandle: async () => null,
    setIdentity: async () => ({ ok: false, problem: 'account' }),
    myIdentity: vi.fn(async () => known),
  };
  window.__sapSocial = social as unknown as SocialSource;
  const fake = fakeSupabase();
  const storage = memoryKeyValue();
  const guest = createGuestStore({ storage, randomId: () => 'guest-1' });
  const owner = () => guest.who();
  const stores = { reactions: createReactionsStore({ storage: null, owner }), history: createHistoryStore({ storage: null, owner }), challenges: createChallengesStore({ storage: null, owner }), reports: createReportsStore({ storage: null, owner }) };
  const account = () => {
    const now = guest.current();
    return now.kind === 'account' ? now.id : null;
  };
  const accounts = createAccounts({
    client: async () => fake.client,
    session: createCloudSession({ client: async () => fake.client, guestId: () => guest.getGuest().id, account, storage }),
    guest,
    stores: () => stores,
    storage,
    leave: () => {},
  });
  await accounts.start('16-plus');
  render(<App events={testTracker()} reactions={stores.reactions} history={stores.history} challenges={stores.challenges} reports={stores.reports} accounts={accounts} />);
  await screen.findByTestId('feed');
  expect(screen.queryByTestId('identity-sheet'), 'still a guest').toBeNull();
  return { accounts, social, finish: () => act(async () => void (await accounts.finish({ kind: 'code', code: 'one-time' }))) };
}

beforeEach(() => {
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.__sapFeedOrder = 'hand';
  window.__sapLanding = 'feed';
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapLanding;
  delete window.__sapSocial;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('right after an account’s first sign-in', () => {
  it('the sheet to pick a handle opens, once', async () => {
    const { accounts, finish } = await backFromGoogle(null);
    await finish();
    const sheet = await screen.findByTestId('identity-sheet');
    fireEvent.click(within(sheet).getByRole('button', { name: IDENTITY_LATER }));
    expect(screen.queryByTestId('identity-sheet')).toBeNull();
    act(() => accounts.clearNote());
    expect(screen.queryByTestId('identity-sheet'), 'not a second time on this page').toBeNull();
  });

  it('an account that has a handle on the server keeps it: no sheet', async () => {
    const { accounts, social, finish } = await backFromGoogle({ handle: 'ana', avatar: 'star-pink' });
    await finish();
    await waitFor(() => expect(accounts.view()).toMatchObject({ kind: 'account', handle: 'ana' }));
    expect(social.myIdentity).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('identity-sheet')).toBeNull();
  });
});
