import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { tasteCode } from '@sap/shared';
import { tasteOf } from '../taste/answer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { named, testTracker } from '../test/events';
import { END_TITLE, Feed, MORE_TITLE, isAppended } from './Feed';
import type { Prefetcher } from './prefetch';
import { FEED_PAGE_AHEAD, RANKED_ALGO, type FeedNext, type FeedNextRequest, type RankedPage } from './ranked';
import { applyPlan, planWithTaste, type FeedPlan } from './session';

// Step 25: the feed over the server's ranked deal (`ranked.ts`), with a fake `feed_next` in place of
// Supabase (unit tests never reach the network). The scroller is stubbed as in Feed.test.tsx: a height,
// a `scrollTo` that moves `scrollTop`, and `scrollend` for a settled scroll.

const HEIGHT = 800;
const TEMPLATES = ['tap-timing', 'runner', 'flick'] as const;
const CATALOG: CatalogEntry[] = Array.from({ length: 12 }, (_, i) => ({
  id: `game-${i + 1}`,
  template: TEMPLATES[i % 3] ?? 'tap-timing',
  title: `Game ${i + 1}`,
  creator: 'Studio SAP',
  tags: [],
  length: 'short',
  url: `/catalog/game-${i + 1}.json`,
}));
const PLAN: FeedPlan = { algo: 'shuffle-v1', mode: 'personalized', seed: 2024, seen: [] };
/** The server's order: the catalog backwards (unlike any local order). */
const RANKED = CATALOG.map((game) => game.id).reverse();

beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT);
  Object.defineProperty(Element.prototype, 'scrollTo', {
    configurable: true,
    writable: true,
    value: function scrollToStub(this: Element, options: ScrollToOptions) {
      if (typeof options.top === 'number') this.scrollTop = options.top;
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'scrollTo');
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.history.replaceState({}, '', '/');
});

const prefetcher: Prefetcher = { prefetch: async (url: string) => ({ url, assets: [], ok: true }), has: () => false, size: 0 };

/** A page of the server's order from `start`: slot `opening` for the first five, `explore` at 6, else `ranked`. */
function pageOf(start: number, size: number): RankedPage {
  const games = RANKED.slice(start, start + size);
  return {
    cards: games.map((game, i) => ({ game, slot: start + i < 5 ? 'opening' : start + i === 6 ? 'explore' : 'ranked', score: 0.5 - (start + i) / 100 })),
    cursor: `v1:${RANKED.slice(0, start + size).join(',')}`,
    done: start + size >= RANKED.length,
    opening: true,
  };
}

/** A `feed_next` the test answers by hand. */
function fakeNext() {
  const calls: { request: FeedNextRequest; resolve: (page: RankedPage) => void; reject: (error: Error) => void }[] = [];
  const next = vi.fn<FeedNext>((request) => new Promise<RankedPage>((resolve, reject) => void calls.push({ request, resolve, reject })));
  const answer = async (page: RankedPage | Error, call = calls.length - 1) => {
    const pending = calls[call];
    if (!pending) throw new Error(`no call ${call}`);
    await act(async () => {
      if (page instanceof Error) pending.reject(page);
      else pending.resolve(page);
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  return { next, calls, answer };
}

function mount(ranking: FeedNext | null, plan: FeedPlan = PLAN) {
  const events = testTracker();
  render(<Feed games={CATALOG} order={plan} ranking={ranking} events={events} prefetcher={prefetcher} perf={createPerf({ timeline: null })} gamesOrigin="http://games.test" />);
  const feed = () => screen.getByRole('list', { name: 'Games' });
  const order = () => [...feed().querySelectorAll('li[data-game]')].map((li) => li.getAttribute('data-game'));
  const settleAt = (i: number) => {
    feed().scrollTop = i * HEIGHT;
    act(() => void feed().dispatchEvent(new Event('scrollend')));
  };
  return { events, feed, order, settleAt };
}

describe('Feed (step 25): the ranked feed', () => {
  it('waits for the first page (the finding note), then deals the server’s order; feed-order says ranked-v1, each impression its slot and score', async () => {
    const server = fakeNext();
    const view = mount(server.next);
    expect(screen.getByText('Finding a game')).toBeTruthy();
    expect(server.calls[0]?.request).toEqual({ cursor: null, size: 10, personalized: true, seed: 2024 });
    await server.answer(pageOf(0, 10));
    expect(view.order()).toEqual(RANKED.slice(0, 10));
    const order = named(view.events.recent(), 'feed-order')[0]?.data;
    expect(order).toMatchObject({ algo: RANKED_ALGO, mode: 'personalized', seed: 2024, opening: 'variety' });
    expect(named(view.events.recent(), 'impression')[0]).toMatchObject({ game: RANKED[0], data: { position: 0, slot: 'opening', score: 0.5 } });
    view.settleAt(6);
    expect(named(view.events.recent(), 'impression').at(-1)).toMatchObject({ game: RANKED[6], data: { position: 6, slot: 'explore', score: 0.44 } });
  });

  it(`asks for the next page ${FEED_PAGE_AHEAD} cards before the end and appends it below, the card in view unmoved; the closing card waits until the last page`, async () => {
    const server = fakeNext();
    const view = mount(server.next);
    await server.answer(pageOf(0, 10));
    expect(screen.getByTestId('feed-more').textContent).toBe(MORE_TITLE);
    view.settleAt(10 - FEED_PAGE_AHEAD - 1);
    expect(server.calls).toHaveLength(1);
    view.settleAt(10 - FEED_PAGE_AHEAD);
    expect(server.calls).toHaveLength(2);
    expect(server.calls[1]?.request.cursor).toBe(pageOf(0, 10).cursor);
    const scrolled = view.feed().scrollTop;
    await server.answer(pageOf(10, 10));
    expect(view.order()).toEqual(RANKED);
    expect(view.feed().getAttribute('data-active-index')).toBe(String(10 - FEED_PAGE_AHEAD));
    expect(view.feed().scrollTop).toBe(scrolled);
    expect(screen.queryByTestId('feed-more')).toBeNull();
    expect(screen.getByTestId('feed-end').textContent).toContain(END_TITLE);
  });

  it('a player who reached the closing card while the next page was on its way stands on its first card when it lands', async () => {
    const server = fakeNext();
    const view = mount(server.next);
    await server.answer(pageOf(0, 10));
    view.settleAt(10);
    expect(screen.getByTestId('feed-live').textContent).toBe(MORE_TITLE);
    await server.answer(pageOf(10, 10));
    expect(view.feed().getAttribute('data-active-index')).toBe('10');
    expect(named(view.events.recent(), 'impression').at(-1)).toMatchObject({ game: RANKED[10], data: { position: 10, slot: 'ranked' } });
    expect(named(view.events.recent(), 'impression').at(-1)?.data.warm).toBeUndefined();
  });

  it('falls back to the device’s own order, unchanged, when the server fails: shuffle-v1, impressions without a slot', async () => {
    const server = fakeNext();
    const view = mount(server.next);
    await server.answer(new Error('offline'));
    expect(view.order()).toEqual(applyPlan(CATALOG, PLAN).map((game) => game.id));
    expect(named(view.events.recent(), 'feed-order')[0]?.data.algo).toBe('shuffle-v1');
    expect(named(view.events.recent(), 'impression')[0]?.data).toEqual({ position: 0 });
    expect(screen.getByTestId('feed-end')).toBeTruthy();
  });

  it('a later page that fails: the cards dealt stay, the rest of the catalog follows in the device’s order', async () => {
    const server = fakeNext();
    const view = mount(server.next);
    await server.answer(pageOf(0, 10));
    view.settleAt(8);
    await server.answer(new Error('offline'));
    const rest = applyPlan(CATALOG, PLAN).map((game) => game.id).filter((id) => !RANKED.slice(0, 10).includes(id));
    expect(view.order()).toEqual([...RANKED.slice(0, 10), ...rest]);
    expect(view.feed().getAttribute('data-active-index')).toBe('8');
    expect(screen.getByTestId('feed-end')).toBeTruthy();
  });

  it('Personalized feed off asks for the non-personalized feed (no picks) and logs it so', async () => {
    const server = fakeNext();
    const view = mount(server.next, { ...PLAN, mode: 'non-personalized', taste: { moods: ['aim'] } });
    expect(server.calls[0]?.request).toEqual({ cursor: null, size: 10, personalized: false, seed: 2024 });
    await server.answer({ ...pageOf(0, 10), opening: true });
    expect(named(view.events.recent(), 'feed-order')[0]?.data).toMatchObject({ algo: RANKED_ALGO, mode: 'non-personalized', opening: 'variety' });
    expect(named(view.events.recent(), 'feed-order')[0]?.data.taste).toBeUndefined();
  });

  it('the hand order (the e2e and the lint) and a feed without a plan never ask the server', () => {
    const server = fakeNext();
    const view = mount(server.next, { ...PLAN, algo: 'hand', mode: 'non-personalized' });
    expect(server.next).not.toHaveBeenCalled();
    expect(view.order()).toEqual(CATALOG.map((game) => game.id));
    expect(named(view.events.recent(), 'feed-order')[0]?.data.algo).toBe('hand');
  });

  it('a game the server deals that the catalog lacks is skipped', async () => {
    const server = fakeNext();
    const view = mount(server.next);
    const page = pageOf(0, 10);
    await server.answer({ ...page, cards: [{ game: 'not-in-the-catalog', slot: 'ranked', score: 1 }, ...page.cards] });
    expect(view.order()).toEqual(RANKED.slice(0, 10));
  });

  it('knows a page added below from any other change of the list', () => {
    const a = { id: 'a' };
    const b = { id: 'b' };
    expect(isAppended([a], [a, b])).toBe(true);
    expect(isAppended([a, b], [a, b])).toBe(false);
    expect(isAppended([a, b], [b, a, { id: 'c' }])).toBe(false);
    expect(isAppended([a, b], [a])).toBe(false);
  });
});

describe('Feed (v1.1 step 5): the mood card on the ranked feed', () => {
  it('Deal me these keeps the cards before it and asks feed_next from the card’s place with the picks; the first new card takes the card’s place', async () => {
    const server = fakeNext();
    const events = testTracker();
    function Host() {
      const [plan, setPlan] = useState<FeedPlan>(PLAN);
      const [asked, setAsked] = useState(true);
      return (
        <Feed
          games={CATALOG}
          order={plan}
          ranking={server.next}
          events={events}
          prefetcher={prefetcher}
          perf={createPerf({ timeline: null })}
          gamesOrigin="http://games.test"
          moodCard={asked ? { at: 3, onAnswer: (answer, at) => (setAsked(false), setPlan(planWithTaste(PLAN, tasteOf(answer), at))) } : undefined}
        />
      );
    }
    render(<Host />);
    await server.answer(pageOf(0, 10));
    const feed = () => screen.getByRole('list', { name: 'Games' });
    const order = () => [...feed().querySelectorAll('li[data-game]')].map((li) => li.getAttribute('data-game'));
    feed().scrollTop = 3 * HEIGHT;
    act(() => void feed().dispatchEvent(new Event('scrollend')));
    const card = screen.getByTestId('mood-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Aim' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Deal me these' }));
    expect(screen.queryByTestId('mood-card')).toBeNull();
    expect(order(), 'the cards before the card stay while the rest is asked for').toEqual(RANKED.slice(0, 3));
    expect(screen.getByTestId('feed-more').textContent).toBe(MORE_TITLE);
    expect(server.calls.at(-1)?.request).toEqual({ cursor: `v1:${RANKED.slice(0, 3).join(',')}`, size: 10, personalized: true, seed: 2024, taste: tasteCode({ moods: ['aim'] }) });
    const fresh: RankedPage = { cards: ['game-1', 'game-4', 'game-7'].map((game) => ({ game, slot: 'opening', score: 0.3 })), cursor: 'v1:x', done: true, opening: true };
    await server.answer(fresh);
    expect(order()).toEqual([...RANKED.slice(0, 3), 'game-1', 'game-4', 'game-7']);
    expect(feed().getAttribute('data-active-index'), 'the first new card in the card’s place').toBe('3');
    expect(named(events.recent(), 'feed-order').at(-1)?.data).toMatchObject({ algo: RANKED_ALGO, taste: tasteCode({ moods: ['aim'] }), tasteAt: 3 });
    expect(named(events.recent(), 'impression').at(-1)).toMatchObject({ game: 'game-1', data: { position: 3, slot: 'opening' } });
  });
});
