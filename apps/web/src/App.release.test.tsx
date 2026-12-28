import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { SKIPPED_ANSWER, TASTE_KEY } from './taste/answer';
import { createReportsStore } from './moderation/reports';
import { MOMENTS_TAB } from './moments/MomentsGrid';
import { parseMoment, type MomentsSource } from './moments/momentSource';
import { testTracker } from './test/events';
import { WELCOME_KEY } from './welcome/Welcome';

// 2026-12-28: a new release waits for a quiet moment (`shell/quietUpdate.ts`); before, the page loaded itself again the moment
// it was there.
const GAMES = ['neon-metronome', 'dune-dash'].map((id) => ({ id, template: 'html5', title: id, creator: 'Studio SAP', tags: [], length: 'short', url: `/catalog/${id}.json`, build: `/builds/${id}/` }));

const memoryReports = () => createReportsStore({ storage: null, owner: () => 'guest-under-test' });

let sight: DocumentVisibilityState = 'visible';
const hide = () => {
  sight = 'hidden';
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
  sight = 'visible';
};
const activeCard = () => document.querySelector('[data-testid="game-card"][data-active="true"]') as HTMLElement;

beforeEach(() => {
  window.localStorage.setItem(WELCOME_KEY, '1');
  window.localStorage.setItem(TASTE_KEY, JSON.stringify(SKIPPED_ANSWER));
  window.__sapFeedOrder = 'hand';
  window.__sapLanding = 'feed';
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ games: GAMES }), { status: 200 }));
  sight = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sight);
});

afterEach(() => {
  globalThis.__sapTestUpdate = undefined;
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapLanding;
  delete window.__sapMoments;
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = async (props: Parameters<typeof App>[0] = {}) => {
  const take = vi.fn();
  globalThis.__sapTestUpdate = take;
  render(<App events={testTracker()} reports={memoryReports()} {...props} />);
  await screen.findByTestId('shell');
  await act(async () => {});
  return take;
};

describe('a new release that waits', () => {
  it('is taken at once while nobody has touched the page', async () => {
    const take = await open();
    expect(take.mock.calls).toEqual([[true]]);
    hide();
    expect(take).toHaveBeenCalledTimes(1);
  });

  it('is not taken when the page opened out of sight, but as it goes out of sight later', async () => {
    sight = 'hidden';
    const take = await open();
    expect(take).not.toHaveBeenCalled();
    hide();
    expect(take).toHaveBeenCalledTimes(1);
  });

  it('is never taken on a friend’s challenge, whose token has left the address', async () => {
    const { encodeChallenge, createChallenge } = await import('@sap/shared');
    window.history.replaceState({}, '', `/?g=dune-dash&c=${encodeChallenge(createChallenge({ game: 'dune-dash', target: 12 }))}`);
    const take = await open();
    hide();
    expect(take).not.toHaveBeenCalled();
  });

  it('waits for the update notice to be read, and is taken once the app goes out of sight', async () => {
    const take = await open({ updates: [{ id: 'one', date: '2026-12-28', title: 'New', lines: ['A line.'] }] });
    const sheet = screen.getByTestId('whats-new');
    hide();
    expect(take).not.toHaveBeenCalled();
    act(() => within(sheet).getByTestId('whats-new-ok').click());
    hide();
    expect(take).toHaveBeenCalledTimes(1);
  });
});

describe('a new release while the player is at it', () => {
  /** The page touched before the release is there: only its going out of sight may take it. */
  const touched = async () => {
    // The first render reads whether one waits; the finger is on the page before the effects run.
    const add = window.addEventListener.bind(window);
    const spy = vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, listener: EventListener, options?: AddEventListenerOptions) => {
      add(type, listener, options);
      if (type === 'pointerdown') listener(new Event('pointerdown'));
    }) as typeof window.addEventListener);
    const take = await open();
    spy.mockRestore();
    expect(take).not.toHaveBeenCalled();
    return take;
  };

  it('never under a finger: it comes as the app goes out of sight, once', async () => {
    const take = await touched();
    fireEvent.pointerDown(activeCard());
    expect(take).not.toHaveBeenCalled();
    hide();
    hide();
    expect(take).toHaveBeenCalledTimes(1);
  });

  it('not with a game played on this screen, on pause and on its result too; on another screen it may', async () => {
    const take = await touched();
    const win = (activeCard().querySelector('iframe') as HTMLIFrameElement).contentWindow as Window;
    const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
    say({ type: 'sap:ready', needsVerticalInput: false });
    act(() => within(activeCard()).getByRole('button', { name: 'Play' }).click());
    hide();
    say({ type: 'sap:over', score: 2, seconds: 3 });
    hide();
    expect(take).not.toHaveBeenCalled();
    act(() => within(screen.getByTestId('tab-bar')).getByRole('link', { name: 'Activity' }).click());
    await act(async () => {});
    hide();
    expect(take).toHaveBeenCalledTimes(1);
  });

  it('not with a sheet open', async () => {
    const take = await touched();
    act(() => within(activeCard()).getByRole('button', { name: 'More' }).click());
    act(() => within(activeCard()).getByRole('button', { name: 'Report' }).click());
    hide();
    expect(take).not.toHaveBeenCalled();
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    hide();
    expect(take).toHaveBeenCalledTimes(1);
  });

  it('nor with one that a screen draws itself (a moment open on a player’s page)', async () => {
    const user = '11111111-2222-4333-8444-555555555555';
    const id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
    const player = { handle: 'mia_plays', avatar: 'star-pink', house: false, adult: true, verified: false };
    const moment = parseMoment({ id, game: 'dune-dash', title: 'Dune Dash', kind: 'best', score: 12, caption: 'new best', video: `moments/${user}/${id}.0123abcd.mp4`, poster: `moments/${user}/${id}.0123abcd.webp`, face: false, likes: 0, shares: 0, liked: false, mine: false, at: '2026-12-10T08:00:00Z', player })!;
    window.__sapMoments = { player: async () => [moment], feed: async () => [], status: async () => null } as unknown as MomentsSource;
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ games: GAMES.map((game) => ({ ...game, creatorHandle: 'mia_plays' })) }), { status: 200 }));
    window.history.replaceState({}, '', '/?creator=mia_plays');
    const take = await touched();
    const page = await screen.findByTestId('creator-page');
    act(() => within(page).getByRole('tab', { name: MOMENTS_TAB }).click());
    const tile = await within(page).findByTestId('moment-tile');
    act(() => tile.click());
    const viewer = screen.getByTestId('moment-viewer');
    hide();
    expect(take).not.toHaveBeenCalled();
    act(() => within(viewer).getByRole('button', { name: 'Close' }).click());
    await act(async () => {});
    hide();
    expect(take).toHaveBeenCalledTimes(1);
  });
});
