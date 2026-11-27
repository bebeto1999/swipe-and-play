import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { liftPerf } from '../events/fromPerf';
import { DAY_MS, SEEN_KEY } from '../events/visits';
import type { FeedNext, FeedNextRequest, RankedPage } from '../feed/ranked';
import { applyPlan, feedOrderData, type FeedPlan } from '../feed/session';
import { createPerf, type Perf } from '../perf/perf';
import { createReactionsStore } from '../social/reactions';
import { labels, named, testTracker } from '../test/events';
import { BACK_TO_GRID, GRID_GAME_STATE, GRID_TITLE, Grid, IMPRESSION_RATIO } from './Grid';
import { createAds, type Ads } from '../ads/ads';
import { INTERSTITIAL_SKIP_SECONDS, createPlaceholderProvider } from '../ads/placeholder';
import { AD_POLICY, createAdPolicy } from '../ads/policy';
import { createCreationsStore } from '../create/creations';
import { memoryKeyValue } from '../test/supabase';

// The grid arm of the swipe-versus-grid test (step 18) in jsdom. jsdom has no IntersectionObserver:
// a fake one stands in and reports tiles in view on demand. The open game's frame is spoken for with
// MessageEvents whose `source` is its window (the GameCard.test pattern).

const GAMES = 'http://games.test';
const CATALOG: CatalogEntry[] = ['tap-timing', 'runner', 'flick', 'tap-timing', 'runner', 'flick'].map((template, i) => ({
  id: `game-${i + 1}`,
  template,
  title: `Game ${i + 1}`,
  creator: `Maker ${i + 1}`,
  tags: [],
  length: 'short',
  url: `/catalog/game-${i + 1}.json`,
  preview: { poster: `/catalog/assets/game-${i + 1}/poster.svg` },
}));
const PLAN: FeedPlan = { algo: 'shuffle-v1', mode: 'non-personalized', seed: 7, seen: [] };
const ORDERED = applyPlan(CATALOG, PLAN);

class FakeObserver {
  static last: FakeObserver | null = null;
  readonly targets = new Set<Element>();
  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeObserver.last = this;
  }
  observe(target: Element) {
    this.targets.add(target);
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
  }
  takeRecords() {
    return [];
  }
}

/** The observer reports the tiles at these places in view, `ratio` of each. */
function show(positions: number[], ratio = 1) {
  const observer = FakeObserver.last;
  if (!observer) throw new Error('no observer');
  const items = positions.map((p) => document.querySelector(`li[data-index="${p}"]`)).filter((el): el is Element => el !== null);
  for (const item of items) expect(observer.targets.has(item), 'observed').toBe(true);
  const entries = items.map((target) => ({ target, isIntersecting: ratio > 0, intersectionRatio: ratio }) as unknown as IntersectionObserverEntry);
  act(() => observer.callback(entries, observer as unknown as IntersectionObserver));
}

function pipeline() {
  let t = Date.now();
  const perf: Perf = createPerf({ now: () => t, timeline: null });
  const events = testTracker({ now: () => t });
  liftPerf(perf, events);
  return { perf, events, tick: (ms: number) => void (t += ms) };
}

function mount(options: { strict?: boolean; plan?: FeedPlan | undefined; ads?: Ads } = {}) {
  const { perf, events, tick } = pipeline();
  const grid = <Grid games={CATALOG} order={'plan' in options ? options.plan : PLAN} gamesOrigin={GAMES} perf={perf} events={events} ads={options.ads} />;
  const utils = render(options.strict ? <StrictMode>{grid}</StrictMode> : grid);
  const tiles = () => screen.getAllByTestId('tile');
  const tile = (position: number) => tiles()[position] as HTMLAnchorElement;
  const player = () => screen.queryByTestId('grid-player');
  return { ...utils, perf, events, tick, tiles, tile, player };
}

/** Speaks for the open game's frame. */
function gameIn() {
  const win = document.querySelector('iframe')?.contentWindow;
  if (!win) throw new Error('no game frame');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win })));
  return { posted, say, ready: () => say({ type: 'sap:ready', needsVerticalInput: false }) };
}

beforeEach(() => {
  FakeObserver.last = null;
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

describe('Grid (step 18): the tiles', () => {
  it('shows every game as a tile in the session’s order: poster, title and creator, a link to the game; no game frame', () => {
    const { tiles } = mount();
    const grid = screen.getByTestId('grid');
    expect(within(grid).getByRole('heading', { level: 2, name: GRID_TITLE })).toBeDefined();
    expect(within(grid).getByText('6 games. Tap one to play it.')).toBeDefined();
    const list = within(grid).getByRole('list', { name: 'Games' });
    expect([...list.querySelectorAll('li')].map((li) => li.dataset.game)).toEqual(ORDERED.map((g) => g.id));
    expect(ORDERED.map((g) => g.id), 'the plan changes the catalog’s order').not.toEqual(CATALOG.map((g) => g.id));
    const first = tiles()[0] as HTMLAnchorElement;
    const entry = ORDERED[0]!;
    expect(first.tagName).toBe('A');
    expect(first.getAttribute('href')).toBe(`/?g=${entry.id}`);
    expect(first.textContent).toBe(`${entry.title}by ${entry.creator}`);
    expect(within(first).getByText(entry.title).className).toBe('tile__title');
    const poster = first.querySelector('img');
    expect(poster?.getAttribute('src')).toBe(new URL(entry.preview?.poster ?? '', window.location.href).toString());
    expect(poster?.getAttribute('alt')).toBe('');
    expect(document.querySelector('iframe'), 'tiles are pictures').toBeNull();
    expect(screen.queryByTestId('grid-player')).toBeNull();
  });

  it('keeps the games as given without a plan, and a poster that fails gives way to an ink block', () => {
    const { tiles } = mount({ plan: undefined });
    expect(tiles().map((t) => t.closest('li')?.dataset.game)).toEqual(CATALOG.map((g) => g.id));
    const img = tiles()[2]!.querySelector('img')!;
    fireEvent.error(img);
    expect(tiles()[2]!.querySelector('img')).toBeNull();
    expect(tiles()[2]!.querySelector('.tile__poster--none')).not.toBeNull();
  });

  it('logs the order first, then an impression per tile half in view, once each, at its place in the order; no skip', () => {
    const { events } = mount({ strict: true });
    expect(labels(events.recent())).toEqual(['feed-order']);
    expect(named(events.recent(), 'feed-order')[0]?.data).toEqual(feedOrderData(CATALOG, PLAN));
    expect(FakeObserver.last?.options?.root === screen.getByTestId('grid'), 'the grid scroller is the root').toBe(true);
    expect(FakeObserver.last?.options?.threshold).toEqual([IMPRESSION_RATIO]);
    show([1, 0]);
    show([0, 1, 2], 0.3); // under half: not yet
    show([3], 0); // leaving
    show([2, 3], 0.6);
    show([0]); // seen already
    expect(labels(events.recent())).toEqual(['feed-order', ...[0, 1, 2, 3].map((p) => `impression:${ORDERED[p]!.id}`)]);
    expect(named(events.recent(), 'impression').map((e) => e.data)).toEqual([{ position: 0 }, { position: 1 }, { position: 2 }, { position: 3 }]);
    expect(named(events.recent(), 'impression')[0]?.template, 'the template from the catalog').toBe(ORDERED[0]!.template);
    expect(named(events.recent(), 'skip')).toHaveLength(0);
  });

  it('a tile whose game this device saw in an earlier session is a return too', () => {
    const seenId = ORDERED[1]!.id;
    window.localStorage.setItem(SEEN_KEY, JSON.stringify({ [seenId]: [Date.now() - 3 * DAY_MS - 60_000, 1] }));
    const { events } = mount();
    show([0, 1]);
    expect(labels(events.recent())).toEqual(['feed-order', `impression:${ORDERED[0]!.id}`, `impression:${seenId}`, `return:${seenId}`]);
    expect(named(events.recent(), 'return')[0]?.data).toEqual({ daysSince: 3, played: true });
  });
});

describe('Grid (step 18): playing a tile', () => {
  it('a tap opens the game full screen in the card (one frame, Play focused), over the grid kept behind, as a history entry', () => {
    const { tile, player } = mount();
    const entry = ORDERED[2]!;
    const before = window.history.length;
    act(() => tile(2).click());
    const open = player();
    expect(open).not.toBeNull();
    expect(open?.getAttribute('aria-label')).toBe(entry.title);
    const card = within(open!).getByTestId('game-card');
    expect(card.classList.contains('card--standalone')).toBe(true);
    expect(within(card).getByRole('heading', { level: 2, name: entry.title })).toBeDefined();
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(document.querySelector('iframe')?.getAttribute('src')).toContain(encodeURIComponent(new URL(entry.url, window.location.href).toString()));
    expect(document.activeElement).toBe(within(card).getByRole('button', { name: 'Play' }));
    const grid = screen.getByTestId('grid');
    expect(grid.hasAttribute('inert')).toBe(true);
    expect(grid.classList.contains('grid--behind')).toBe(true);
    expect(within(open!).getByTestId('player-corner')).toBeDefined();
    expect(within(open!).getByRole('button', { name: BACK_TO_GRID })).toBeDefined();
    expect(window.history.length).toBe(before + 1);
    expect((window.history.state as Record<string, unknown>)[GRID_GAME_STATE]).toBe(entry.id);
    expect(window.location.search, 'the URL stays').toBe('');
  });

  it('a modified click (a new tab) is left to the link', () => {
    const { tile, player } = mount();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    act(() => void tile(0).dispatchEvent(event));
    expect(player()).toBeNull();
  });

  it('Play, then the phone’s back (mid-run the Back icon has faded with the chrome): the run closes as back, the grid returns with focus on the tile, the frame goes, the history entry too', async () => {
    const { tile, player, events, tick } = mount();
    const entry = ORDERED[0]!;
    act(() => tile(0).click());
    const game = gameIn();
    game.ready();
    const overlay = within(player()!).getByTestId('player-corner');
    expect(overlay.hasAttribute('data-hidden'), 'v1.1 step 1: the Back icon shows in preview').toBe(false);
    act(() => within(player()!).getByRole('button', { name: 'Play' }).click());
    expect(game.posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(overlay.getAttribute('data-hidden'), 'and fades in play').toBe('true');
    expect(overlay.hasAttribute('inert')).toBe(true);
    expect(within(player()!).getByTestId('pause-corner'), 'v1.1 step 2: the pause corner instead').toBeDefined();
    tick(3400);
    act(() => window.history.back());
    await waitFor(() => expect(player()).toBeNull());
    expect(document.querySelector('iframe')).toBeNull();
    const grid = screen.getByTestId('grid');
    expect(grid.hasAttribute('inert')).toBe(false);
    expect(grid.classList.contains('grid--behind')).toBe(false);
    expect(document.activeElement).toBe(tile(0));
    const runs = events.recent().filter((e) => e.game === entry.id && ['play-start', 'play-exit'].includes(e.name));
    expect(labels(runs)).toEqual([`play-start:${entry.id}`, `play-exit:${entry.id}`]);
    expect(named(events.recent(), 'play-exit')[0]?.data).toEqual({ reason: 'back', secondsPlayed: 3.4, exitSecond: 3, swipeOutUnder5s: true });
    await waitFor(() => expect((window.history.state as Record<string, unknown> | null)?.[GRID_GAME_STATE]).toBeUndefined());
    expect(player(), 'the popstate of our own Back closes nothing more').toBeNull();
  });

  it('Escape goes back to the grid from any phase; Play again on the result is a replay', () => {
    const { tile, player, events, tick } = mount();
    act(() => tile(1).click());
    const game = gameIn();
    game.ready();
    act(() => within(player()!).getByRole('button', { name: 'Play' }).click());
    tick(25_000);
    game.say({ type: 'sap:over', score: 12, seconds: 25 });
    const result = within(player()!).getByTestId('over');
    expect(within(result).getAllByRole('button').map((b) => b.textContent), 'no Next: the bar’s Back is the way out (step 31: an engine game’s run can be a challenge)').toEqual(['Play again', 'Challenge a friend']);
    act(() => within(result).getByRole('button', { name: 'Play again' }).click());
    expect(labels(events.recent()).filter((l) => /^(play-start|play-exit|replay)/.test(l))).toEqual([`play-start:${ORDERED[1]!.id}`, `play-exit:${ORDERED[1]!.id}`, `replay:${ORDERED[1]!.id}`, `play-start:${ORDERED[1]!.id}`]);
    tick(1000);
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(player()).toBeNull();
    expect(named(events.recent(), 'play-exit').map((e) => e.data.reason)).toEqual(['over', 'back']);
  });

  it('the browser’s Back closes the open game', async () => {
    const { tile, player } = mount();
    act(() => tile(3).click());
    expect(player()).not.toBeNull();
    act(() => window.history.back());
    await waitFor(() => expect(player()).toBeNull());
    expect(document.activeElement).toBe(tile(3));
  });

  it('one game at a time: opening another tile after Back mounts a fresh card for it, never two frames', async () => {
    const { tile, player } = mount();
    act(() => tile(0).click());
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    act(() => within(player()!).getByRole('button', { name: BACK_TO_GRID }).click());
    await waitFor(() => expect((window.history.state as Record<string, unknown> | null)?.[GRID_GAME_STATE]).toBeUndefined());
    act(() => tile(4).click());
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(within(player()!).getByRole('heading', { level: 2 }).textContent).toBe(ORDERED[4]!.title);
    expect(document.querySelectorAll('[data-testid="game-card"]')).toHaveLength(1);
  });

  it('the open game offers the feed’s rail (step 29; v2.0 step 24: Like, Save, Challenge a friend, More), so both arms of the test can react the same way', () => {
    const { perf, events } = pipeline();
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    render(<Grid games={CATALOG} order={PLAN} gamesOrigin={GAMES} perf={perf} events={events} reactions={reactions} />);
    act(() => screen.getAllByTestId('tile')[0]!.click());
    const rail = within(screen.getByTestId('grid-player')).getByRole('list', { name: 'Actions' });
    expect(within(rail).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Like', 'Save', 'Challenge a friend', 'More']);
    for (const name of ['Like', 'Save', 'Challenge a friend', 'More']) expect(within(rail).getByRole('button', { name }).hasAttribute('aria-disabled')).toBe(false);
    act(() => within(rail).getByRole('button', { name: 'Save' }).click());
    expect(reactions.has('save', ORDERED[0]!.id)).toBe(true);
    expect(named(events.recent(), 'save')).toMatchObject([{ game: ORDERED[0]!.id, data: {} }]);
  });

  it('the app’s pause (the Sign in sheet) holds the open game still', () => {
    const { perf, events } = pipeline();
    const { rerender } = render(<Grid games={CATALOG} gamesOrigin={GAMES} perf={perf} events={events} />);
    act(() => screen.getAllByTestId('tile')[0]!.click());
    const game = gameIn();
    game.ready();
    act(() => screen.getByRole('button', { name: 'Play' }).click());
    rerender(<Grid games={CATALOG} gamesOrigin={GAMES} perf={perf} events={events} paused />);
    expect(game.posted.at(-1)).toEqual({ type: 'sap:pause' });
  });
});

describe('Grid (step 34): the interstitial, the same policy as the feed', () => {
  /** Opens tile `p`, plays it and lets the game end its run. */
  function finish(view: ReturnType<typeof mount>, p: number) {
    act(() => view.tile(p).click());
    const game = gameIn();
    game.ready();
    act(() => within(view.player()!).getByRole('button', { name: 'Play' }).click());
    game.say({ type: 'sap:over', score: 5, seconds: 4 });
  }
  const back = (view: ReturnType<typeof mount>) => act(() => within(view.player()!).getByRole('button', { name: BACK_TO_GRID }).click());
  const adActs = (events: ReturnType<typeof testTracker>) => named(events.recent(), 'ad').map((e) => `${e.data.act}:${e.game}`);

  it('never on the first games; after the 3rd completed game, Back shows the break in the player’s place; its skip returns to the grid', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const ads = createAds({ provider: createPlaceholderProvider(), policy: createAdPolicy(AD_POLICY) });
      const view = mount({ ads });
      for (const p of [0, 1]) {
        finish(view, p);
        back(view);
        expect(screen.queryByTestId('grid-ad'), `after game ${p + 1}`).toBeNull();
      }
      finish(view, 2);
      back(view);
      const ad = screen.getByTestId('grid-ad');
      expect(within(ad).getByTestId('house-ad')).toBeDefined();
      const grid = screen.getByTestId('grid');
      expect(grid.hasAttribute('inert')).toBe(true);
      expect(grid.classList.contains('grid--behind')).toBe(true);
      expect(adActs(view.events)).toEqual([`shown:${ORDERED[2]!.id}`]);
      act(() => void vi.advanceTimersByTime(INTERSTITIAL_SKIP_SECONDS * 1000));
      await act(async () => within(ad).getByTestId('ad-skip').click());
      expect(screen.queryByTestId('grid-ad')).toBeNull();
      expect(grid.hasAttribute('inert')).toBe(false);
      expect(adActs(view.events)).toEqual([`shown:${ORDERED[2]!.id}`, `skipped:${ORDERED[2]!.id}`]);
      expect(ads.policy.state()).toMatchObject({ completed: 3, sinceBreak: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('never after a game left without a finished run, even when a break is due', () => {
    const ads = createAds({ provider: createPlaceholderProvider(), policy: createAdPolicy({ firstAfterGames: 0, everyGames: 0, everyMs: 0 }) });
    const view = mount({ ads });
    act(() => view.tile(0).click());
    back(view);
    expect(screen.queryByTestId('grid-ad'), 'opened and left').toBeNull();
    act(() => view.tile(1).click());
    const game = gameIn();
    game.ready();
    act(() => within(view.player()!).getByRole('button', { name: 'Play' }).click());
    back(view);
    expect(screen.queryByTestId('grid-ad'), 'left mid-run').toBeNull();
    expect(named(view.events.recent(), 'ad')).toHaveLength(0);
  });
});

describe('Grid (step 25): the ranked order, the same deal as the feed', () => {
  it('shows the server’s order once its first page is here (the finding note before), asks for the next tiles near the end; impressions carry slot and score', async () => {
    const pages: { request: FeedNextRequest; resolve: (page: RankedPage) => void }[] = [];
    const next = vi.fn<FeedNext>((request) => new Promise<RankedPage>((resolve) => void pages.push({ request, resolve })));
    const ids = CATALOG.map((game) => game.id).reverse();
    const page = (from: number, to: number): RankedPage => ({ cards: ids.slice(from, to).map((game, i) => ({ game, slot: from + i === 0 ? 'opening' : 'ranked', score: 0.3 })), cursor: `v1:${ids.slice(0, to).join(',')}`, done: to >= ids.length, opening: true });
    const { events } = pipeline();
    render(<Grid games={CATALOG} order={{ ...PLAN, mode: 'personalized' }} ranking={next} gamesOrigin={GAMES} events={events} />);
    expect(screen.getByText('Finding the games')).toBeTruthy();
    await act(async () => {
      pages[0]?.resolve(page(0, 5));
      await Promise.resolve();
    });
    expect(screen.getAllByTestId('tile').map((tile) => tile.closest('li')?.getAttribute('data-game'))).toEqual(ids.slice(0, 5));
    expect(named(events.recent(), 'feed-order')[0]?.data).toMatchObject({ algo: 'ranked-v1', mode: 'personalized' });
    show([0]);
    expect(named(events.recent(), 'impression')[0]).toMatchObject({ game: ids[0], data: { position: 0, slot: 'opening', score: 0.3 } });
    expect(pages, 'the first tile is far from the end').toHaveLength(1);
    show([1, 2]);
    expect(pages).toHaveLength(2);
    expect(pages[1]?.request.cursor).toBe(page(0, 5).cursor);
    await act(async () => {
      pages[1]?.resolve(page(5, 6));
      await Promise.resolve();
    });
    expect(screen.getAllByTestId('tile')).toHaveLength(6);
    show([3, 4, 5]);
    expect(pages, 'done: nothing more to ask').toHaveLength(2);
  });
});

describe('Grid (step 35): the creator’s games published on this device join it', () => {
  it('shows a published creation as a tile with its creator (first when the page opened on it) and plays it over the inline route', () => {
    const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1' });
    const game = { id: 'c-mine00002', template: 'flick', version: '1.1.0', title: 'My Puck', creator: 'Sam', source: 'engine', tags: [], length: 'short', assets: {}, params: {}, texts: {}, levels: [{ pattern: 'open' }] };
    store.create(game, 'physics');
    void store.publish('c-mine00002', game);
    window.history.replaceState({}, '', '/?g=c-mine00002');
    const { perf, events } = pipeline();
    render(<Grid games={CATALOG} order={PLAN} gamesOrigin={GAMES} perf={perf} events={events} creations={store} />);
    const first = screen.getAllByTestId('tile')[0] as HTMLAnchorElement;
    expect(first.textContent).toBe('My Puckby Sam');
    expect(first.getAttribute('href')).toBe('/?g=c-mine00002');
    expect(screen.getAllByTestId('tile')).toHaveLength(CATALOG.length + 1);
    fireEvent.click(first);
    const host = within(screen.getByTestId('grid-player')).getByTestId('game-host');
    expect(host.getAttribute('data-inline')).toBe('true');
  });
});
