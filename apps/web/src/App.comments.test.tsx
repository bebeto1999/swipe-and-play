import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { App } from './App';
import type { CatalogIndex } from './catalog/catalog';
import { createAccounts } from './identity/account';
import { createGuestStore } from './identity/guest';
import type { AgeBand } from './identity/age';
import { createHistoryStore } from './profile/history';
import { createChallengesStore } from './social/challenges';
import { createFollowsStore } from './social/follows';
import { createReactionsStore } from './social/reactions';
import type { CommentsSource } from './social/comments';
import { memoryKeyValue } from './test/supabase';
import { testTracker } from './test/events';
import { WELCOME_KEY } from './welcome/Welcome';

// v1.1 step 6: who sees comments in the app. An account of 16 and over gets Comment on the rail and the
// thread over the card (the rest inert); a teen, an account whose band is unknown and a guest get nothing
// at all: no button, no count, nothing asked of the server.

const INDEX: CatalogIndex = {
  games: [
    { id: 'neon-metronome', template: 'tap-timing', title: 'Neon Metronome', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/neon-metronome.json' },
    { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, tags: [], length: 'short', url: '/catalog/dune-dash.json' },
  ],
};
const answer = (index: CatalogIndex) => vi.fn(async () => new Response(JSON.stringify(index), { status: 200, headers: { 'content-type': 'application/json' } }));
const activeCard = () => document.querySelector<HTMLElement>('[data-active="true"] [data-testid="game-card"]')!;

function fakeComments(): CommentsSource & { counts: ReturnType<typeof vi.fn>; list: ReturnType<typeof vi.fn> } {
  return {
    counts: vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, { open: true, comments: 21, shares: 40 }]))),
    list: vi.fn(async () => ({ rows: [{ id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'Love it', at: '2026-11-23T10:00:00Z', likes: 0 }], social: true })),
    post: vi.fn(async () => ({ ok: false as const, problem: 'refused' as const })),
    remove: vi.fn(async () => true),
    report: vi.fn(async () => true),
    like: vi.fn(async () => ({ likes: 1, liked: true })),
    pin: vi.fn(async () => true),
  };
}

function renderAs(who: { band?: AgeBand } | 'guest', comments: CommentsSource) {
  const storage = memoryKeyValue();
  const guest = createGuestStore({ storage, randomId: () => 'guest-under-test' });
  if (who !== 'guest') guest.upgrade('acct-1', { name: 'Mia', handle: 'mia_plays', avatar: 'star-pink', ...(who.band ? { band: who.band } : {}) });
  const accounts = createAccounts({ client: null, session: null, guest, stores: () => ({}) as never, storage });
  return render(
    <App
      events={testTracker()}
      accounts={accounts}
      comments={comments}
      follows={createFollowsStore({ storage: null, owner: () => 'acct-1' })}
      reactions={createReactionsStore({ storage: null, owner: () => 'acct-1' })}
      history={createHistoryStore({ storage: null, owner: () => 'acct-1' })}
      challenges={createChallengesStore({ storage: null, owner: () => 'acct-1' })}
    />,
  );
}

beforeEach(() => {
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.__sapFeedOrder = 'hand';
  window.__sapLanding = 'feed';
  vi.stubGlobal('fetch', answer(INDEX));
  window.history.replaceState({}, '', '/?g=dune-dash');
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapLanding;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('comments in the app (v1.1 step 6)', () => {
  it('an account of 16 and over: Comment with its count on the rail, the thread over the card, the rest inert', async () => {
    const comments = fakeComments();
    renderAs({ band: 'adult' }, comments);
    await screen.findByTestId('feed');
    await waitFor(() => expect(activeCard()?.textContent).toContain('Dune Dash'));
    const button = await within(activeCard()).findByTestId('rail-comment');
    expect(button.textContent).toBe('21');
    act(() => button.click());
    const sheet = await screen.findByTestId('comment-sheet');
    expect(comments.list).toHaveBeenCalledWith('dune-dash');
    expect(await within(sheet).findByText('Love it')).toBeTruthy();
    expect(screen.getByRole('main').hasAttribute('inert')).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('comment-sheet')).toBeNull());
    expect(screen.getByRole('main').hasAttribute('inert')).toBe(false);
  });

  it('the rail’s Share (2026-12-09) opens the app’s Share sheet over the card, the rest inert; Escape closes it', async () => {
    renderAs('guest', fakeComments());
    await screen.findByTestId('feed');
    await waitFor(() => expect(activeCard()?.textContent).toContain('Dune Dash'));
    act(() => within(activeCard()).getByRole('button', { name: 'Share' }).click());
    const sheet = await screen.findByRole('dialog', { name: 'Share' });
    expect(activeCard().contains(sheet), 'the app’s sheet, not the card’s').toBe(false);
    expect(sheet.textContent).toContain('Send Dune Dash to a friend.');
    expect(screen.getByRole('main').hasAttribute('inert')).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('share-sheet')).toBeNull());
    expect(screen.getByRole('main').hasAttribute('inert')).toBe(false);
  });

  for (const [what, who] of [
    ['a teen (13 to 15)', { band: 'teen' as AgeBand }],
    ['an account whose band is unknown', {}],
    ['a guest', 'guest' as const],
  ] as const) {
    it(`${what}: no Comment, no comment counts asked (the share count comes with the likes, for everyone)`, async () => {
      const comments = fakeComments();
      renderAs(who, comments);
      await screen.findByTestId('feed');
      await waitFor(() => expect(activeCard()?.textContent).toContain('Dune Dash'));
      await act(async () => {});
      expect(within(activeCard()).queryByTestId('rail-comment')).toBeNull();
      expect(within(activeCard()).getByRole('button', { name: 'Share' }).textContent, 'no game counts here: the icon alone').toBe('');
      expect(comments.counts).not.toHaveBeenCalled();
      expect(comments.list).not.toHaveBeenCalled();
    });
  }
});
