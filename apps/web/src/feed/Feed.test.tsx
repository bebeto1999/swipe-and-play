import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { AD_ANNOUNCEMENT, END_TITLE, FEED_END_LOST_MS, FEED_FENCE_MS, FEED_MOVE_GRACE_MS, FEED_REST_MAX_MS, FEED_SETTLE_MS, FEED_WINDOW, Feed, PEEK_PAUSE_PX, PLAY_EXIT_FRACTION, exitTarget, fenceTop, indexAt, initialIndex, isAdBreakItem, isGameItem, isMoodCardItem, keyTarget, MOOD_CARD_ID, positionOf, prefetchTargets, supportsScrollEnd, warmIndexOf, windowAround, withAdBreak, withMoodCard, type FeedProps } from './Feed';
import { DEAL_ME_THESE, TASTE_TITLE } from '../taste/MoodCard';
import { GRACE_MS, HANDLE_LABEL, HOUSE_REVEAL_FALLBACK_MS, PAUSED_CUE, WATCH_TO_CONTINUE } from './GameCard';
import { createAds } from '../ads/ads';
import { INTERSTITIAL_SKIP_SECONDS, createPlaceholderProvider } from '../ads/placeholder';
import { AD_POLICY, createAdPolicy } from '../ads/policy';
import { catalogHash } from './order';
import type { Prefetcher } from './prefetch';
import { applyPlan, type FeedPlan } from './session';
import { labels, named, testTracker } from '../test/events';
import { createReportsStore } from '../moderation/reports';

// The feed in jsdom: the scroller has no layout here, so its height is stubbed (`clientHeight`),
// `Element.scrollTo` (missing in jsdom) is installed as a spy that moves `scrollTop`, and a settled
// scroll is reported the way the browser does it, with a `scrollend` event on the scroller. The
// game side of a frame is played by dispatching MessageEvents with that iframe's window as `source`
// (the GameHost.test pattern). Prefetching goes to a fake that only records the URLs.

const GAMES = 'http://games.test';
const HEIGHT = 800;
const TEMPLATES = ['tap-timing', 'runner', 'flick'] as const;
const CATALOG: CatalogEntry[] = Array.from({ length: 12 }, (_, i) => ({
  id: `game-${i + 1}`,
  template: TEMPLATES[i % 3] ?? 'tap-timing',
  title: `Game ${i + 1}`,
  creator: 'Studio SAP',
  tags: ['one', 'two'],
  length: i % 2 ? 'medium' : 'short',
  url: `/catalog/game-${i + 1}.json`, build: `/builds/game-${i + 1}/`,
}));

type ScrollToSpy = ReturnType<typeof vi.fn<(options: ScrollToOptions) => void>>;
let scrollTo: ScrollToSpy;

beforeEach(() => {
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT);
  scrollTo = vi.fn<(options: ScrollToOptions) => void>();
  Object.defineProperty(Element.prototype, 'scrollTo', {
    configurable: true,
    writable: true,
    value: function scrollToStub(this: Element, options: ScrollToOptions) {
      scrollTo(options);
      if (typeof options.top === 'number') this.scrollTop = options.top;
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'scrollTo');
  window.history.replaceState({}, '', '/');
});

function fakePrefetcher() {
  const urls: string[] = [];
  const prefetcher: Prefetcher = {
    prefetch: vi.fn(async (url: string) => {
      urls.push(url);
      return { url, assets: [], ok: true };
    }),
    has: (url) => urls.includes(url),
    get size() {
      return new Set(urls).size;
    },
  };
  return { prefetcher, urls };
}

/** Speaks for the game inside `iframe`: records what the host posts to it and lets the test answer. */
function gameIn(iframe: Element | null) {
  const win = (iframe as HTMLIFrameElement | null)?.contentWindow;
  if (!win) throw new Error('no game frame');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  return { win, posted, say, ready: () => say({ type: 'sap:ready', needsVerticalInput: false }), firstFrame: (mode: string) => say({ type: 'sap:event', name: 'first-frame', data: { mode } }) };
}

function mount(search = '/', props: Partial<FeedProps> = {}) {
  window.history.replaceState({}, '', search);
  const { prefetcher, urls } = fakePrefetcher();
  let t = 10_000;
  const clock = { now: () => t, advance: (ms: number) => void (t += ms) };
  const perf = createPerf({ now: clock.now, timeline: null });
  const utils = render(<Feed games={CATALOG} gamesOrigin={GAMES} prefetcher={prefetcher} perf={perf} {...props} />);
  const feed = screen.getByRole('list', { name: 'Games' });
  const items = () => [...feed.querySelectorAll(':scope > li')];
  const cards = () => feed.querySelectorAll('[data-testid="game-card"]');
  const activeItems = () => feed.querySelectorAll('li[data-active="true"]');
  const activeCard = () => feed.querySelector<HTMLElement>('[data-testid="game-card"][data-active="true"]');
  const activeTitle = () => activeCard()?.querySelector('h2')?.textContent ?? null;
  const live = () => screen.getByTestId('feed-live').textContent;
  const param = () => new URLSearchParams(window.location.search).get('g');
  /** The browser finished a scroll to item `i`. */
  const settleAt = (i: number) => {
    feed.scrollTop = i * HEIGHT;
    act(() => {
      feed.dispatchEvent(new Event('scrollend'));
    });
  };
  const key = (k: string, target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key: k }));
  const frameAt = (i: number) => feed.querySelector(`[data-index="${i}"] iframe`);
  const hostAt = (i: number) => feed.querySelector(`[data-index="${i}"] [data-testid="game-host"]`);
  const absolute = (i: number) => new URL(`/catalog/game-${i + 1}.json`, window.location.href).toString();
  return { ...utils, feed, items, cards, activeItems, activeCard, activeTitle, live, param, settleAt, key, frameAt, hostAt, absolute, prefetched: urls, prefetcher, perf, clock };
}

describe('Feed: the helpers', () => {
  it('finds the settled item from the scroll position, clamped, and keeps the old one without a height', () => {
    expect(indexAt(0, 800, 13, 5)).toBe(0);
    expect(indexAt(1590, 800, 13, 0)).toBe(2);
    expect(indexAt(2410, 800, 13, 0)).toBe(3);
    expect(indexAt(99_999, 800, 13, 0)).toBe(12);
    expect(indexAt(1600, 0, 13, 4)).toBe(4);
  });

  it('keeps about ten cards around the active one', () => {
    expect(FEED_WINDOW).toEqual({ before: 1, after: 8 });
    expect(windowAround(0, 12)).toEqual({ first: 0, last: 8 });
    expect(windowAround(5, 12)).toEqual({ first: 4, last: 11 });
    expect(windowAround(11, 12)).toEqual({ first: 10, last: 11 });
    expect(windowAround(12, 12)).toEqual({ first: 11, last: 11 });
  });

  it('opens on the game the URL names, else the first', () => {
    expect(initialIndex(CATALOG, '')).toBe(0);
    expect(initialIndex(CATALOG, '?g=game-5')).toBe(4);
    expect(initialIndex(CATALOG, '?debug=1&g=game-12')).toBe(11);
    expect(initialIndex(CATALOG, '?g=no-such-game')).toBe(0);
  });

  it('maps the paging keys', () => {
    for (const k of ['ArrowDown', 'PageDown', 'j']) expect(keyTarget(k, 3, 12)).toBe(4);
    for (const k of ['ArrowUp', 'PageUp', 'k']) expect(keyTarget(k, 3, 12)).toBe(2);
    expect(keyTarget('Home', 3, 12)).toBe(0);
    expect(keyTarget('End', 3, 12)).toBe(12);
    expect(keyTarget(' ', 3, 12)).toBeNull();
    expect(keyTarget('Enter', 3, 12)).toBeNull();
  });
});

describe('Feed: the scroller', () => {
  it('lists every game plus the closing card, renders a window of cards and keeps exactly one active', () => {
    const { feed, items, cards, activeItems, activeCard, live, param } = mount();
    expect(feed.tagName).toBe('OL');
    expect(items()).toHaveLength(13);
    expect(items().map((li) => li.getAttribute('aria-label'))).toEqual([...CATALOG.map((g) => g.title), END_TITLE]);
    expect(cards()).toHaveLength(9); // [0, 8] at the first card
    expect(feed.querySelectorAll('.card--blank')).toHaveLength(3);
    expect(activeItems()).toHaveLength(1);
    expect(feed.querySelectorAll('[data-testid="game-card"][data-active="true"]')).toHaveLength(1);
    expect(activeCard()?.querySelector('h2')?.textContent).toBe('Game 1');
    expect(document.querySelectorAll('iframe'), 'the active frame alone while its game loads').toHaveLength(1);
    expect(items()[0]?.getAttribute('aria-current')).toBe('true');
    expect(items()[0]?.hasAttribute('inert')).toBe(false);
    expect(items().slice(1).every((li) => li.hasAttribute('inert'))).toBe(true);
    expect(live()).toBe('Game 1, 1 of 12');
    expect(param()).toBe('game-1');
    expect(screen.getByTestId('feed-live').getAttribute('aria-live')).toBe('polite');
  });

  it('follows a settled scroll: the new card is the only active one, the window moves, the URL names it', () => {
    const { settleAt, cards, activeItems, activeTitle, live, param } = mount();
    settleAt(3);
    expect(activeTitle()).toBe('Game 4');
    expect(activeItems()).toHaveLength(1);
    expect(cards()).toHaveLength(10); // [2, 11]
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe(`${GAMES}/builds/game-4/`);
    expect(live()).toBe('Game 4, 4 of 12');
    expect(param()).toBe('game-4');
    settleAt(2);
    expect(activeTitle()).toBe('Game 3');
    expect(param()).toBe('game-3');
  });

  it('pages with the keyboard: next, previous, first, end, and ignores keys typed in a field', () => {
    const { key, activeTitle, param, settleAt } = mount();
    key('ArrowDown');
    expect(activeTitle()).toBe('Game 2');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: HEIGHT });
    expect(param()).toBe('game-2');
    key('j');
    expect(activeTitle()).toBe('Game 3');
    key('PageDown');
    expect(activeTitle()).toBe('Game 4');
    key('ArrowUp');
    expect(activeTitle()).toBe('Game 3');
    key('k');
    key('PageUp');
    expect(activeTitle()).toBe('Game 1');
    key('ArrowUp');
    expect(activeTitle()).toBe('Game 1'); // clamped at the first
    key('End');
    expect(activeTitle()).toBeNull();
    expect(screen.getByTestId('feed-end').closest('li')?.getAttribute('data-active')).toBe('true');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 12 * HEIGHT });
    key('Home');
    expect(activeTitle()).toBe('Game 1');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });

    const input = document.createElement('input');
    document.body.append(input);
    key('ArrowDown', input);
    expect(activeTitle()).toBe('Game 1');
    input.remove();
    settleAt(0);
  });

  it('ignores a stale settle right after a key move (the previous scroll ending), and follows the user after the grace', () => {
    let t = 50_000;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    const { key, settleAt, activeTitle } = mount();
    key('ArrowDown');
    expect(activeTitle()).toBe('Game 2');
    t += 30;
    settleAt(0); // the first card's own scroll ending, reported after the key
    expect(activeTitle(), 'not flipped back').toBe('Game 2');
    settleAt(1); // the key's scroll arrives
    expect(activeTitle()).toBe('Game 2');
    key('PageDown');
    expect(activeTitle()).toBe('Game 3');
    t += FEED_MOVE_GRACE_MS + 1;
    settleAt(1); // long after: the user scrolled back
    expect(activeTitle()).toBe('Game 2');
    expect(FEED_MOVE_GRACE_MS).toBeLessThan(400); // a snap animation takes longer than the grace
  });

  it('moves focus to the new card’s Play after a keyboard move', () => {
    const { key, activeCard } = mount();
    key('ArrowDown');
    expect(document.activeElement).toBe(within(activeCard() as HTMLElement).getByRole('button', { name: 'Play' }));
  });

  it('shows the closing card after the last game, with no game running and a way back', () => {
    const { settleAt, activeTitle, live, param, cards } = mount();
    settleAt(12);
    expect(activeTitle()).toBeNull();
    const end = screen.getByTestId('feed-end');
    expect(within(end).getByRole('heading', { level: 2, name: END_TITLE })).toBeDefined();
    expect(end.closest('li')?.hasAttribute('inert')).toBe(false);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(cards()).toHaveLength(1); // the last game stays rendered, inactive
    expect(live()).toBe(END_TITLE);
    expect(param()).toBeNull();
    act(() => within(end).getByRole('button', { name: 'Back to the first game' }).click());
    expect(activeTitle()).toBe('Game 1');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });
  });

  it('opens on the game the URL names and puts the scroller there at once', () => {
    const { activeTitle, cards, param } = mount('/?debug=1&g=game-6');
    expect(activeTitle()).toBe('Game 6');
    expect(scrollTo).toHaveBeenCalledWith({ top: 5 * HEIGHT, behavior: 'instant' });
    expect(cards()).toHaveLength(8); // [4, 11]
    expect(param()).toBe('game-6');
    expect(new URLSearchParams(window.location.search).get('debug')).toBe('1'); // other params kept
  });

  it('Next on the result sticker pages to the next card', () => {
    const { activeCard, activeTitle } = mount();
    const card = activeCard() as HTMLElement;
    const win = card.querySelector('iframe')?.contentWindow;
    if (!win) throw new Error('no game frame');
    vi.spyOn(win, 'postMessage').mockImplementation(() => undefined);
    const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 7, seconds: 2.5 });
    const next = within(card).getByRole('button', { name: 'Next' });
    expect(next.hasAttribute('aria-disabled')).toBe(false);
    act(() => next.click());
    expect(activeTitle()).toBe('Game 2');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: HEIGHT });
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    // The card that left forgot its run: back to Play, no result.
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
    expect(within(card).queryByTestId('over')).toBeNull();
  });
});

describe('Feed: the warm next card (step 11)', () => {
  it('holds the card after the active one loaded and ready, never running, and nothing else', () => {
    const { frameAt, hostAt, items } = mount();
    const first = gameIn(frameAt(0));
    first.ready();
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    expect(frameAt(0)?.getAttribute('loading')).toBe('eager');
    expect(frameAt(1)?.getAttribute('loading')).toBe('eager');
    expect(frameAt(2)).toBeNull();
    expect(hostAt(1)?.getAttribute('data-held')).toBe('true');
    expect(hostAt(0)?.getAttribute('data-held')).toBeNull();
    expect(items()[1]?.querySelector('[data-testid="game-card"]')?.getAttribute('data-warm')).toBe('true');
    expect(items()[1]?.hasAttribute('inert'), 'the warm card stays off limits').toBe(true);

    const second = gameIn(frameAt(1));
    second.ready();
    expect(first.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(second.posted, 'the held frame is told nothing').toEqual([]);
    expect(hostAt(0)?.getAttribute('data-state')).toBe('playing');
    expect(hostAt(1)?.getAttribute('data-state')).toBe('ready');
    expect(document.querySelectorAll('[data-testid="game-host"][data-state="playing"]'), 'one game runs').toHaveLength(1);
  });

  it('starts the warm card on the same frame when the swipe settles, and warms the one after it', () => {
    const { frameAt, hostAt, settleAt, activeTitle, perf, clock } = mount();
    const first = gameIn(frameAt(0));
    first.ready();
    const second = gameIn(frameAt(1));
    const warmFrame = frameAt(1);
    second.ready();
    expect(perf.last('warm-ready')).toMatchObject({ gameId: 'game-2', warm: true });

    clock.advance(500);
    settleAt(1);
    expect(activeTitle()).toBe('Game 2');
    expect(frameAt(1), 'no remount: the held frame is the one that runs').toBe(warmFrame);
    expect(second.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(hostAt(1)?.getAttribute('data-state')).toBe('playing');
    expect(hostAt(1)?.getAttribute('data-held')).toBeNull();
    expect(frameAt(0), 'the card that left has no host').toBeNull();
    expect(frameAt(2), 'the next card is warm now').not.toBeNull();
    expect(hostAt(2)?.getAttribute('data-held')).toBe('true');
    expect(document.querySelectorAll('iframe')).toHaveLength(2);

    clock.advance(20);
    second.firstFrame('preview');
    expect(perf.last('preview-ready')).toMatchObject({ gameId: 'game-2', ms: 20, warm: true });
    gameIn(frameAt(2)).ready();
    expect(document.querySelectorAll('[data-testid="game-host"][data-state="playing"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-testid="game-host"][data-state="ready"]')).toHaveLength(1);
  });

  it('gives a swipe back a cold host on a hot cache: the previous card is not warm, the card that left re-warms with a fresh frame', () => {
    const { frameAt, hostAt, settleAt, activeTitle, perf, clock } = mount();
    gameIn(frameAt(0)).ready();
    gameIn(frameAt(1)).ready();
    settleAt(1);
    const ran = frameAt(1);
    clock.advance(100);
    settleAt(0);
    expect(activeTitle()).toBe('Game 1');
    expect(frameAt(0), 'a fresh frame for the card coming back').not.toBeNull();
    expect(hostAt(0)?.getAttribute('data-state')).toBe('loading');
    expect(frameAt(1), 'the card that left waits: the one on screen loads first').toBeNull();
    const back = gameIn(frameAt(0));
    back.ready();
    expect(frameAt(1), 'then it gets a fresh held frame').not.toBeNull();
    expect(frameAt(1)).not.toBe(ran);
    expect(hostAt(1)?.getAttribute('data-held')).toBe('true');
    expect(frameAt(2), 'only the next card is warm').toBeNull();
    expect(back.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    clock.advance(400);
    back.firstFrame('preview');
    expect(perf.last('preview-ready')).toMatchObject({ gameId: 'game-1', ms: 400, warm: false });
  });

  it('starts no second game beside one that still loads (2026-12-28): the next card’s frame waits for the active game to come, to be drawn after a tap, or to fail; one that is there stays', () => {
    const events = testTracker();
    const { feed, frameAt, hostAt, activeCard, settleAt } = mount('/', { events });
    const play = () => act(() => within(activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
    expect(frameAt(1), 'the first card still loads').toBeNull();
    play(); // tapped before it came
    const first = gameIn(frameAt(0));
    first.ready();
    expect(hostAt(0)?.getAttribute('data-state')).toBe('playing');
    expect(frameAt(1), 'ready is not drawn: a Unity page says it while it still downloads').toBeNull();
    first.firstFrame('play');
    const second = frameAt(1);
    expect(second, 'drawn: now the next one').not.toBeNull();

    // The next card is on screen before its game came: the one after it waits, and the impression does not call it preloaded.
    settleAt(1);
    expect(frameAt(1), 'the frame that had started goes on').toBe(second);
    expect(frameAt(2)).toBeNull();
    settleAt(2);
    expect(named(events.recent(), 'impression').map((e) => e.data)).toEqual([{ position: 0 }, { position: 1, warm: true }, { position: 2 }]);
    expect(frameAt(3)).toBeNull();
    // Failed: the line is free.
    gameIn(frameAt(2)).say({ type: 'sap:event', name: 'load-error', data: {} });
    const fourth = frameAt(3);
    expect(fourth).not.toBeNull();
    // Another try on the active card: the frame that is there stays.
    act(() => within(activeCard() as HTMLElement).getByRole('button', { name: 'Try again' }).click());
    expect(hostAt(2)?.getAttribute('data-state')).toBe('loading');
    expect(frameAt(3)).toBe(fourth);
    expect(feed.querySelectorAll('[data-index="3"] [data-warm="true"]')).toHaveLength(1);
  });

  it('a big game keeps the line to itself until its files are there (2026-12-28), although its Unity page said ready early', () => {
    const { frameAt } = mount();
    const first = gameIn(frameAt(0));
    const files = (coming: boolean) => first.say({ type: 'sap:event', name: 'files', data: { coming } });
    files(true);
    first.ready();
    expect(frameAt(1)).toBeNull();
    files(false);
    expect(frameAt(1)).not.toBeNull();
  });

  it('and so does a house game shown by the fallback, its own loading page on the card: until it is drawn', () => {
    vi.useFakeTimers();
    try {
      const { frameAt, activeCard } = mount('/', { games: CATALOG.map((game) => ({ ...game, creatorHandle: 'swipeandplay' })) });
      act(() => within(activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
      const first = gameIn(frameAt(0));
      first.ready();
      act(() => void vi.advanceTimersByTime(HOUSE_REVEAL_FALLBACK_MS));
      expect(activeCard()?.getAttribute('data-revealed')).toBe('true');
      expect(frameAt(1)).toBeNull();
      first.firstFrame('play');
      expect(frameAt(1)).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('prefetches the game JSON of the next and the previous card, through the prefetcher, as absolute URLs', () => {
    expect(prefetchTargets(0, 12)).toEqual([1]);
    expect(prefetchTargets(5, 12)).toEqual([6, 4]);
    expect(prefetchTargets(11, 12)).toEqual([10]);
    expect(prefetchTargets(12, 12)).toEqual([11]); // the closing card: the last game stays close
    const { prefetched, absolute, settleAt, prefetcher } = mount();
    expect(prefetched).toEqual([absolute(1)]);
    settleAt(1);
    expect(prefetched.slice(1)).toEqual([absolute(2), absolute(0)]);
    settleAt(2);
    expect(prefetched.slice(3)).toEqual([absolute(3), absolute(1)]);
    expect(prefetcher.prefetch).toHaveBeenCalledTimes(5);
    for (const url of prefetched) expect(url.startsWith('http')).toBe(true);
  });

  it('measures the first card from the feed’s first render, cold', () => {
    const { frameAt, perf, clock } = mount();
    const first = gameIn(frameAt(0));
    clock.advance(700);
    first.ready();
    first.firstFrame('preview');
    expect(perf.last('preview-ready')).toMatchObject({ gameId: 'game-1', ms: 700, warm: false });
    expect(window.__sapPerf, 'exposed for the e2e and the console').toBeDefined();
  });
});

describe('Feed: leaving a game (step 13)', () => {
  const PAUSE = { type: 'sap:pause' };
  const RESUME = { type: 'sap:resume' };
  const running = () => document.querySelectorAll('[data-testid="game-host"][data-state="playing"]').length;
  /** The browser scrolled to `top` (a finger mid-drag, or a fling come to rest), then reported the end of the scroll. */
  const dragTo = (feed: HTMLElement, top: number) => {
    feed.scrollTop = top;
    act(() => void fireEvent.scroll(feed));
  };
  const settleAtTop = (feed: HTMLElement, top: number) => {
    feed.scrollTop = top;
    act(() => void feed.dispatchEvent(new Event('scrollend')));
  };
  /** The first card ready and in play, the second card held and ready. */
  const playFirst = () => {
    const m = mount();
    const first = gameIn(m.frameAt(0));
    first.ready();
    const second = gameIn(m.frameAt(1));
    second.ready();
    act(() => within(m.activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
    expect(first.posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    first.firstFrame('play');
    expect(m.feed.getAttribute('data-play'), 'the snap is off while the game plays').toBe('true');
    return { ...m, first, second };
  };

  it('decides where a swipe during play ends from where the scroller rests: half a screen past the card moves on, less glides back', () => {
    expect(PLAY_EXIT_FRACTION).toBe(0.5);
    expect(exitTarget(0, 800)).toBe(0);
    expect(exitTarget(399, 800)).toBe(0);
    expect(exitTarget(400, 800)).toBe(1);
    expect(exitTarget(1300, 800)).toBe(1);
    expect(exitTarget(-399, 800)).toBe(0);
    expect(exitTarget(-400, 800)).toBe(-1);
    expect(exitTarget(300, 800, 0.25)).toBe(1);
    expect(exitTarget(500, 0), 'no height: stay').toBe(0);
  });

  it('in preview the snap is on and a settle commits as before', () => {
    const { feed, settleAt, activeTitle } = mount();
    expect(feed.getAttribute('data-play')).toBeNull();
    expect(feed.getAttribute('data-lock')).toBeNull();
    settleAt(1);
    expect(activeTitle()).toBe('Game 2');
  });

  it('fences a swipe during play at one card either way: past a neighbour the scroller goes back onto it (the owner’s 2026-12-09 report)', () => {
    const count = CATALOG.length + 1; // the games and the closing card
    expect(fenceTop(3 * HEIGHT, 3, HEIGHT, count), 'on the playing card').toBeNull();
    expect(fenceTop(3.4 * HEIGHT, 3, HEIGHT, count), 'a peek').toBeNull();
    expect(fenceTop(4 * HEIGHT, 3, HEIGHT, count), 'on the next card').toBeNull();
    expect(fenceTop(4 * HEIGHT + 1, 3, HEIGHT, count), 'rounding').toBeNull();
    expect(fenceTop(2 * HEIGHT, 3, HEIGHT, count), 'on the previous card').toBeNull();
    expect(fenceTop(5.6 * HEIGHT, 3, HEIGHT, count), 'a fling that ran past the next card').toBe(4 * HEIGHT);
    expect(fenceTop(0.7 * HEIGHT, 3, HEIGHT, count), 'a fling that ran past the previous card').toBe(2 * HEIGHT);
    expect(fenceTop(3 * HEIGHT, 0, HEIGHT, count), 'from the first card').toBe(HEIGHT);
    expect(fenceTop(12 * HEIGHT, 11, HEIGHT, count), 'the last game: the closing card is its neighbour').toBeNull();
    expect(fenceTop(9 * HEIGHT, 11, HEIGHT, count)).toBe(10 * HEIGHT);
    expect(fenceTop(5 * HEIGHT, 3, 0, count), 'no height: no fence').toBeNull();
  });

  it('a hard fling during play moves exactly one card, on and back: the scroller never rests past the neighbour, so nothing glides back over skipped cards', () => {
    vi.useFakeTimers();
    try {
      const m = mount('/?g=game-4');
      expect(m.activeTitle()).toBe('Game 4');
      const fourth = gameIn(m.frameAt(3));
      fourth.ready();
      const fifth = gameIn(m.frameAt(4));
      fifth.ready();
      act(() => within(m.activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
      expect(m.feed.getAttribute('data-play')).toBe('true');
      scrollTo.mockClear();

      // On (a swipe up, the owner's): the fling ran on to the middle of the 6th card (with the snap off nothing stopped it before).
      dragTo(m.feed, 3 * HEIGHT + 2.6 * HEIGHT);
      expect(scrollTo, 'put back on the next card at once').toHaveBeenLastCalledWith({ top: 4 * HEIGHT, behavior: 'instant' });
      expect(m.feed.scrollTop).toBe(4 * HEIGHT);
      expect(m.feed.getAttribute('data-fence'), 'the momentum is dropped').toBe('true');
      expect(fourth.posted.at(-1), 'the peek holds the game still').toEqual(PAUSE);
      settleAtTop(m.feed, m.feed.scrollTop);
      expect(m.activeTitle(), 'one card on').toBe('Game 5');
      expect(m.param()).toBe('game-5');
      expect(scrollTo.mock.calls.filter(([options]) => options.behavior !== 'instant'), 'no glide back from past the card').toHaveLength(0);
      act(() => void vi.advanceTimersByTime(FEED_FENCE_MS));
      expect(m.feed.getAttribute('data-fence'), 'the scroller is free again').toBeNull();
      expect(m.feed.getAttribute('data-play'), 'the new card is in preview').toBeNull();

      // Back (a swipe down), during play on the new card: the fling ran past the 4th card, up to the 2nd; back onto the 4th, within its
      // grace. The finger is still on the game's frame (its card reports it): the fence holds until it lifts.
      gameIn(m.frameAt(5)).ready();
      act(() => within(m.activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
      expect(m.feed.getAttribute('data-play')).toBe('true');
      scrollTo.mockClear();
      fifth.say({ type: 'sap:event', name: 'finger', data: { down: true } });
      dragTo(m.feed, 4 * HEIGHT - 2.7 * HEIGHT);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 3 * HEIGHT, behavior: 'instant' });
      expect(m.feed.scrollTop).toBe(3 * HEIGHT);
      expect(m.feed.getAttribute('data-fence')).toBe('true');
      settleAtTop(m.feed, m.feed.scrollTop);
      expect(m.activeTitle(), 'one card back').toBe('Game 4');
      expect(m.param()).toBe('game-4');
      expect(scrollTo.mock.calls.filter(([options]) => options.behavior !== 'instant')).toHaveLength(0);
      expect(fourth.posted.at(-1), 'back within its grace: the same run goes on').toEqual(RESUME);
      expect(m.feed.getAttribute('data-play')).toBe('true');
      act(() => void vi.advanceTimersByTime(FEED_FENCE_MS * 3));
      expect(m.feed.getAttribute('data-fence'), 'the finger is still down: no scroll past the card yet').toBe('true');
      fifth.say({ type: 'sap:event', name: 'finger', data: { down: false } });
      act(() => void vi.advanceTimersByTime(FEED_FENCE_MS));
      expect(m.feed.getAttribute('data-fence'), 'lifted: the scroller is free again').toBeNull();
      expect(running()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a finger the page never hears lift cannot hold the fence past the rest cap', () => {
    vi.useFakeTimers();
    try {
      const { feed, first } = playFirst();
      first.say({ type: 'sap:event', name: 'finger', data: { down: true } });
      dragTo(feed, 2.5 * HEIGHT);
      expect(feed.scrollTop).toBe(HEIGHT);
      expect(feed.getAttribute('data-fence')).toBe('true');
      act(() => void vi.advanceTimersByTime(FEED_REST_MAX_MS - 100));
      expect(feed.getAttribute('data-fence')).toBe('true');
      act(() => void vi.advanceTimersByTime(FEED_FENCE_MS + 100));
      expect(feed.getAttribute('data-fence')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a scroll in preview is never fenced (the snap’s scroll-snap-stop stops it at each card there)', () => {
    const { feed, settleAt, activeTitle } = mount();
    dragTo(feed, 3 * HEIGHT);
    expect(scrollTo, 'preview: the browser’s snap, untouched').not.toHaveBeenCalled();
    expect(feed.getAttribute('data-fence')).toBeNull();
    settleAt(1);
    expect(activeTitle()).toBe('Game 2');
  });

  it('during play a scroll within one card of the playing card is never fenced', () => {
    const { feed } = playFirst();
    scrollTo.mockClear();
    for (const top of [PEEK_PAUSE_PX, 300, 450, HEIGHT - 1, HEIGHT]) dragTo(feed, top);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(feed.getAttribute('data-fence')).toBeNull();
  });

  it('during play a drag off the card holds the game still (the peek), and a settle short of half a screen glides back and lets it go on', () => {
    const { feed, first, activeTitle, hostAt } = playFirst();
    dragTo(feed, PEEK_PAUSE_PX); // a hair: no peek yet
    expect(first.posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    dragTo(feed, 200);
    expect(first.posted.at(-1), 'the peek pauses the game').toEqual(PAUSE);
    expect(hostAt(0)?.getAttribute('data-state')).toBe('paused');
    expect(activeTitle(), 'still the playing card').toBe('Game 1');
    expect(feed.getAttribute('data-play')).toBe('true');

    settleAtTop(feed, 300); // the finger lifted short of half a screen
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });
    expect(activeTitle()).toBe('Game 1');
    settleAtTop(feed, 0); // the glide back ended
    expect(first.posted.at(-1), 'back on the card: the game goes on').toEqual(RESUME);
    expect(hostAt(0)?.getAttribute('data-state')).toBe('playing');
    expect(running()).toBe(1);
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
  });

  it('a settle half a screen past the card glides on and commits there; the card that left keeps its game paused in its grace, one game running', () => {
    const { feed, first, second, activeTitle, frameAt, hostAt, param } = playFirst();
    const ran = frameAt(0);
    dragTo(feed, 450);
    expect(first.posted.at(-1)).toEqual(PAUSE);
    settleAtTop(feed, 450);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: HEIGHT });
    expect(activeTitle(), 'not committed until the glide ends').toBe('Game 1');
    settleAtTop(feed, HEIGHT);
    expect(activeTitle()).toBe('Game 2');
    expect(param()).toBe('game-2');
    expect(feed.getAttribute('data-play'), 'the new card is in preview: the snap is back').toBeNull();
    expect(second.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    expect(hostAt(1)?.getAttribute('data-state')).toBe('playing');

    const left = feed.querySelector('[data-index="0"] [data-testid="game-card"]');
    expect(frameAt(0), 'the card that left keeps its frame').toBe(ran);
    expect(hostAt(0)?.getAttribute('data-state')).toBe('paused');
    expect(first.posted.at(-1)).toEqual(PAUSE);
    expect(left?.getAttribute('data-phase')).toBe('paused');
    expect(left?.getAttribute('data-grace')).toBe('true');
    expect(left?.textContent).toContain(PAUSED_CUE);
    expect(document.querySelectorAll('iframe'), 'the paused one, the running one, the warm one').toHaveLength(3);
    expect(running(), 'a paused game is not running').toBe(1);
    expect(hostAt(2)?.getAttribute('data-held')).toBe('true');

    // Back within the grace: the same frame resumes where it was, no mode sent, the other card re-warms afresh.
    const wasWarm = frameAt(1);
    settleAtTop(feed, 0);
    expect(activeTitle()).toBe('Game 1');
    expect(frameAt(0)).toBe(ran);
    expect(first.posted.at(-1)).toEqual(RESUME);
    expect(first.posted.filter((m) => (m as { type: string }).type === 'sap:mode')).toHaveLength(2);
    expect(hostAt(0)?.getAttribute('data-state')).toBe('playing');
    expect(left?.getAttribute('data-grace')).toBeNull();
    expect(left?.getAttribute('data-phase')).toBe('playing');
    expect(feed.getAttribute('data-play')).toBe('true');
    expect(frameAt(1)).not.toBe(wasWarm);
    expect(hostAt(1)?.getAttribute('data-held')).toBe('true');
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    expect(running()).toBe(1);
  });

  it('turning the phone during a run stays on the card (2026-12-28): the scroller is put back on it at its new height, and the game is not paused', () => {
    let resized: () => void = () => undefined;
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly run: () => void) {}
      observe(node: Element) {
        if (node.getAttribute('data-testid') === 'feed') resized = this.run;
      }
      disconnect() {}
    });
    const m = mount('/?g=game-4');
    const game = gameIn(m.frameAt(3));
    game.ready();
    act(() => within(m.activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
    game.firstFrame('play');
    expect(m.feed.scrollTop).toBe(3 * HEIGHT);

    // On its side: 360 px tall. During play the scroller ends at the next card, so the browser can keep only 4 x 360.
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(360);
    m.feed.scrollTop = 4 * 360;
    act(() => resized());
    expect(m.feed.scrollTop).toBe(3 * 360);
    act(() => void fireEvent.scroll(m.feed));
    act(() => void m.feed.dispatchEvent(new Event('scrollend')));
    expect(m.activeTitle()).toBe('Game 4');
    expect(m.hostAt(3)?.getAttribute('data-state')).toBe('playing');
    expect(game.posted).not.toContainEqual(PAUSE);
    // The same height again (a report about nothing): the scroll is the player's.
    m.feed.scrollTop = 3 * 360 + 20;
    act(() => resized());
    expect(m.feed.scrollTop).toBe(3 * 360 + 20);
  });

  it('after the grace the card that left is gone from the game: no host, back in preview', () => {
    vi.useFakeTimers();
    try {
      const { feed, settleAt, frameAt, activeTitle } = playFirst();
      settleAt(1);
      expect(activeTitle()).toBe('Game 2');
      expect(frameAt(0)).not.toBeNull();
      act(() => void vi.advanceTimersByTime(GRACE_MS - 1));
      expect(frameAt(0)).not.toBeNull();
      act(() => void vi.advanceTimersByTime(1));
      expect(frameAt(0), 'the grace is over').toBeNull();
      const left = feed.querySelector('[data-index="0"] [data-testid="game-card"]');
      expect(left?.getAttribute('data-phase')).toBe('preview');
      expect(left?.getAttribute('data-grace')).toBeNull();
      expect(document.querySelectorAll('iframe')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a key move during play leaves at once (the game paused in its grace), and the snap comes back', () => {
    const { feed, first, key, activeTitle, hostAt } = playFirst();
    key('ArrowDown');
    expect(activeTitle()).toBe('Game 2');
    expect(first.posted.at(-1)).toEqual(PAUSE);
    expect(hostAt(0)?.getAttribute('data-state')).toBe('paused');
    expect(feed.getAttribute('data-play')).toBeNull();
  });

  it('locks the scroller while a handle-mode game plays; Escape stops it in place and unlocks, and the Skip button pages on, unlocked, the game left paused in its grace', () => {
    const { feed, frameAt, activeCard, activeTitle, hostAt } = mount();
    const first = gameIn(frameAt(0));
    first.say({ type: 'sap:ready', needsVerticalInput: true });
    gameIn(frameAt(1)).ready();
    const card = activeCard() as HTMLElement;
    expect(card.getAttribute('data-handle')).toBe('true');
    expect(feed.getAttribute('data-lock'), 'not locked in preview').toBeNull();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(feed.getAttribute('data-lock'), 'still opening: a swipe moves on').toBeNull();
    first.say({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
    expect(feed.getAttribute('data-lock')).toBe('true');
    expect(feed.getAttribute('data-play')).toBe('true');
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(feed.getAttribute('data-lock')).toBeNull();
    expect(feed.getAttribute('data-play')).toBeNull();
    expect(card.getAttribute('data-phase')).toBe('paused');
    expect(first.posted.at(-1)).toEqual(PAUSE);
    act(() => within(card).getByRole('button', { name: 'Resume' }).click());
    expect(feed.getAttribute('data-lock')).toBe('true');
    act(() => within(card).getByRole('button', { name: HANDLE_LABEL }).click());
    expect(activeTitle()).toBe('Game 2');
    expect(feed.getAttribute('data-lock')).toBeNull();
    expect(feed.getAttribute('data-play')).toBeNull();
    expect(first.posted.at(-1)).toEqual(PAUSE);
    expect(hostAt(0)?.getAttribute('data-state'), 'left mid-run: paused in its grace').toBe('paused');
  });
});

describe('Feed: the landing rule and the settle fallback (step 14)', () => {
  const running = () => document.querySelectorAll('[data-testid="game-host"][data-state="playing"]').length;
  const exits = (perf: ReturnType<typeof createPerf>) => perf.samples().filter((s) => s.metric === 'play-exit');
  const dragTo = (feed: HTMLElement, top: number) => {
    feed.scrollTop = top;
    act(() => void fireEvent.scroll(feed));
  };
  const settleAtTop = (feed: HTMLElement, top: number) => {
    feed.scrollTop = top;
    act(() => void feed.dispatchEvent(new Event('scrollend')));
  };
  /** The first card ready and in play, the second card held and ready. */
  const playFirst = (props: Partial<FeedProps> = {}) => {
    const m = mount('/', props);
    const first = gameIn(m.frameAt(0));
    first.ready();
    const second = gameIn(m.frameAt(1));
    second.ready();
    act(() => within(m.activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
    first.firstFrame('play');
    expect(m.feed.getAttribute('data-play')).toBe('true');
    return { ...m, first, second };
  };

  it('Escape stops the game in place; a second Escape pages on: the next card is active and in preview, the snap is back, the run closes once as next, one game runs', () => {
    const { feed, key, activeTitle, activeCard, frameAt, hostAt, perf, clock, param } = playFirst();
    expect(perf.last('play-start')).toMatchObject({ gameId: 'game-1' });
    clock.advance(1200);
    key('Escape');
    expect(activeTitle()).toBe('Game 1');
    expect(activeCard()?.getAttribute('data-phase')).toBe('paused');
    expect(feed.getAttribute('data-play'), 'stopped: the snap is back').toBeNull();
    expect(within(activeCard() as HTMLElement).getByTestId('paused')).toBeDefined();
    expect(exits(perf)).toHaveLength(0);

    key('Escape');
    expect(activeTitle()).toBe('Game 2');
    expect(param()).toBe('game-2');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: HEIGHT });
    expect(activeCard()?.getAttribute('data-phase')).toBe('preview');
    expect(feed.getAttribute('data-play')).toBeNull();
    expect(frameAt(0), 'the choice was explicit: no grace, the host is gone').toBeNull();
    expect(document.querySelectorAll('iframe'), 'the active frame and the warm one').toHaveLength(2);
    expect(hostAt(1)?.getAttribute('data-state')).toBe('playing');
    expect(running()).toBe(1);
    expect(exits(perf)).toHaveLength(1);
    expect(perf.last('play-exit')).toMatchObject({ gameId: 'game-1', exit: { reason: 'next', secondsPlayed: 1.2, swipeOutUnder5s: true } });
  });

  it('Escape stops a handle-mode game in place and releases the lock; Next on the sticker pages on, unlocked, with the run closed as next', () => {
    const { feed, frameAt, activeCard, activeTitle, perf, clock } = mount();
    const first = gameIn(frameAt(0));
    first.say({ type: 'sap:ready', needsVerticalInput: true });
    gameIn(frameAt(1)).ready();
    const card = activeCard() as HTMLElement;
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    first.say({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
    expect(feed.getAttribute('data-lock')).toBe('true');
    clock.advance(900);
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(feed.getAttribute('data-lock')).toBeNull();
    expect(exits(perf)).toHaveLength(0);
    act(() => within(within(card).getByTestId('paused')).getByRole('button', { name: 'Next' }).click());
    expect(activeTitle()).toBe('Game 2');
    expect(feed.getAttribute('data-lock')).toBeNull();
    expect(feed.getAttribute('data-play')).toBeNull();
    expect(perf.last('play-exit')).toMatchObject({ gameId: 'game-1', exit: { reason: 'next', secondsPlayed: 0.9, swipeOutUnder5s: true } });
    expect(exits(perf)).toHaveLength(1);
    expect(running()).toBe(1);
  });

  it('Next on the result and a long swipe land the same way: the next card active in preview with the snap on, one exit per run (over at once, swipe when the grace runs out)', () => {
    vi.useFakeTimers();
    try {
      const { feed, first, second, activeCard, activeTitle, frameAt, perf, clock, param } = playFirst();
      clock.advance(2500);
      first.say({ type: 'sap:over', score: 7, seconds: 2.5 });
      expect(perf.last('play-exit')).toMatchObject({ gameId: 'game-1', exit: { reason: 'over', score: 7, secondsPlayed: 2.5, swipeOutUnder5s: false } });
      act(() => within(activeCard() as HTMLElement).getByRole('button', { name: 'Next' }).click());
      expect(activeTitle()).toBe('Game 2');
      expect(param()).toBe('game-2');
      expect(activeCard()?.getAttribute('data-phase')).toBe('preview');
      expect(feed.getAttribute('data-play')).toBeNull();
      expect(frameAt(0)).toBeNull();
      expect(document.querySelectorAll('iframe')).toHaveLength(2);
      expect(running()).toBe(1);
      expect(exits(perf), 'leaving the result is navigation, not another exit').toHaveLength(1);
      act(() => void vi.advanceTimersByTime(FEED_MOVE_GRACE_MS + 1)); // the glide after Next is over

      // The second card: play, then a long swipe.
      gameIn(frameAt(2)).ready();
      act(() => within(activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
      expect(second.posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
      second.firstFrame('play');
      clock.advance(1800);
      dragTo(feed, HEIGHT + 450);
      settleAtTop(feed, HEIGHT + 450);
      settleAtTop(feed, 2 * HEIGHT);
      expect(activeTitle()).toBe('Game 3');
      expect(param()).toBe('game-3');
      expect(activeCard()?.getAttribute('data-phase')).toBe('preview');
      expect(feed.getAttribute('data-play')).toBeNull();
      expect(feed.querySelector('[data-index="1"] [data-testid="game-card"]')?.getAttribute('data-grace')).toBe('true');
      expect(running()).toBe(1);
      expect(exits(perf), 'the grace may still be reversed').toHaveLength(1);
      clock.advance(GRACE_MS);
      act(() => void vi.advanceTimersByTime(GRACE_MS));
      expect(exits(perf)).toHaveLength(2);
      expect(perf.last('play-exit')).toMatchObject({ gameId: 'game-2', exit: { reason: 'swipe', secondsPlayed: 1.8, exitSecond: 1, swipeOutUnder5s: true, heldPast20s: false } });
      expect(frameAt(1), 'after the grace the host is gone').toBeNull();
      expect(document.querySelectorAll('iframe')).toHaveLength(2);
      expect(running()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a key move during play closes the run as swipe at the grace end, and a swipe back within it keeps the session open', () => {
    vi.useFakeTimers();
    try {
      const { feed, key, settleAt, activeTitle, perf, clock } = playFirst();
      clock.advance(600);
      key('ArrowDown');
      expect(activeTitle()).toBe('Game 2');
      act(() => void vi.advanceTimersByTime(GRACE_MS / 2));
      expect(exits(perf)).toHaveLength(0);
      settleAt(0); // back within the grace
      expect(activeTitle()).toBe('Game 1');
      expect(feed.getAttribute('data-play'), 'the run goes on').toBe('true');
      act(() => void vi.advanceTimersByTime(GRACE_MS * 2));
      expect(exits(perf), 'the swipe was forgiven').toHaveLength(0);
      clock.advance(400);
      key('ArrowDown');
      clock.advance(GRACE_MS);
      act(() => void vi.advanceTimersByTime(GRACE_MS));
      expect(exits(perf)).toHaveLength(1);
      expect(perf.last('play-exit')).toMatchObject({ exit: { reason: 'swipe', secondsPlayed: 1, swipeOutUnder5s: true } });
    } finally {
      vi.useRealTimers();
    }
  });

  it('settles on a timer all the same when the browser has scrollend but never says it', () => {
    vi.useFakeTimers();
    try {
      const { feed, activeTitle } = mount('/', { settle: 'scrollend' });
      feed.scrollTop = HEIGHT;
      act(() => void fireEvent.scroll(feed));
      act(() => void vi.advanceTimersByTime(FEED_SETTLE_MS * 2));
      expect(activeTitle(), 'the browser’s own word is waited for first').toBe('Game 1');
      act(() => void vi.advanceTimersByTime(FEED_END_LOST_MS));
      expect(activeTitle()).toBe('Game 2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('without scrollend, settles a quiet spell after the last scroll event and waits for a finger on the feed or on a game frame to lift', () => {
    expect(supportsScrollEnd(), 'jsdom has scrollend: the timer path is forced here').toBe(true);
    expect(supportsScrollEnd({} as Window)).toBe(false);
    vi.useFakeTimers();
    try {
      const { feed, frameAt, activeTitle } = mount('/', { settle: 'timer' });
      gameIn(frameAt(0)).ready();
      gameIn(frameAt(1)).ready();
      feed.scrollTop = HEIGHT;
      act(() => void feed.dispatchEvent(new Event('scrollend')));
      expect(activeTitle(), 'scrollend is not listened to on this path').toBe('Game 1');
      act(() => void fireEvent.scroll(feed));
      act(() => void vi.advanceTimersByTime(FEED_SETTLE_MS - 1));
      expect(activeTitle()).toBe('Game 1');
      act(() => void vi.advanceTimersByTime(1));
      expect(activeTitle()).toBe('Game 2');

      // A finger on the feed's own document holds the settle until it lifts.
      act(() => void feed.dispatchEvent(new Event('touchstart')));
      feed.scrollTop = 2 * HEIGHT;
      act(() => void fireEvent.scroll(feed));
      act(() => void vi.advanceTimersByTime(FEED_SETTLE_MS * 4));
      expect(activeTitle(), 'no settle under a resting finger').toBe('Game 2');
      act(() => void feed.dispatchEvent(new Event('touchend')));
      act(() => void vi.advanceTimersByTime(FEED_SETTLE_MS - 1));
      expect(activeTitle()).toBe('Game 2');
      act(() => void vi.advanceTimersByTime(1));
      expect(activeTitle()).toBe('Game 3');

      // A finger on the active game's frame, reported by the player page, holds it too.
      const third = gameIn(frameAt(2));
      third.ready();
      third.say({ type: 'sap:event', name: 'finger', data: { down: true } });
      feed.scrollTop = 3 * HEIGHT;
      act(() => void fireEvent.scroll(feed));
      act(() => void vi.advanceTimersByTime(FEED_SETTLE_MS * 4));
      expect(activeTitle()).toBe('Game 3');
      third.say({ type: 'sap:event', name: 'finger', data: { down: false } });
      act(() => void vi.advanceTimersByTime(FEED_SETTLE_MS));
      expect(activeTitle()).toBe('Game 4');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Feed: the catalog', () => {
  it('loads the catalog index when no games are given', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ games: CATALOG.slice(0, 2) }), { status: 200 })));
    render(<Feed gamesOrigin={GAMES} />);
    expect(screen.getByText('Finding a game')).toBeDefined();
    const feed = await screen.findByRole('list', { name: 'Games' });
    expect(feed.querySelectorAll(':scope > li')).toHaveLength(3);
  });

  it('says so when the catalog is empty or cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    render(<Feed gamesOrigin={GAMES} />);
    expect((await screen.findByRole('alert')).textContent).toContain('No connection. Check your internet and try again.');
    const { unmount } = render(<Feed gamesOrigin={GAMES} games={[]} />);
    expect(screen.getAllByRole('alert').at(-1)?.textContent).toMatch(/no games yet/);
    unmount();
  });
});

describe('Feed: the session order (step 17)', () => {
  const plan = (extra: Partial<FeedPlan> = {}): FeedPlan => ({ algo: 'shuffle-v1', mode: 'non-personalized', seed: 2024, seen: [], ...extra });
  const dealt = (feed: HTMLElement) => [...feed.querySelectorAll('li[data-game]')].map((li) => li.getAttribute('data-game'));
  const ORDER = applyPlan(CATALOG, plan()).map((g) => g.id);
  // The visit memory (`sap:seen`) the earlier tests of this file wrote would add `return` events.
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  it('deals the games in the plan’s order and logs feed-order once, before the first impression; each impression carries its place in that order', () => {
    const events = testTracker();
    const { feed, settleAt, key } = mount('/', { order: plan(), events });
    expect(ORDER, 'the seed reorders the catalog').not.toEqual(CATALOG.map((g) => g.id));
    expect(dealt(feed)).toEqual(ORDER);
    expect(labels(events.recent())).toEqual(['feed-order', `impression:${ORDER[0]}`]);
    expect(named(events.recent(), 'feed-order')[0]?.data).toEqual({ algo: 'shuffle-v1', mode: 'non-personalized', seed: 2024, catalog: catalogHash(CATALOG), opening: 'variety' });
    settleAt(1);
    key('ArrowDown');
    expect(named(events.recent(), 'impression').map((e) => [e.game, e.data.position])).toEqual([
      [ORDER[0], 0],
      [ORDER[1], 1],
      [ORDER[2], 2],
    ]);
  });

  it('logs nothing more when the feed mounts again in the same app open (the About round trip)', () => {
    const events = testTracker();
    mount('/', { order: plan(), events }).unmount();
    const { feed } = mount('/', { order: plan(), events });
    expect(dealt(feed), 'the same order').toEqual(ORDER);
    expect(named(events.recent(), 'feed-order')).toHaveLength(1);
  });

  it('opens a deep link’s plan on its game, first, the rest in the session’s order', () => {
    const events = testTracker();
    const { feed, activeTitle } = mount('/?g=game-7', { order: plan({ first: 'game-7' }), events });
    expect(dealt(feed)).toEqual(['game-7', ...ORDER.filter((id) => id !== 'game-7')]);
    expect(feed.getAttribute('data-active-index')).toBe('0');
    expect(activeTitle()).toBe('Game 7');
    expect(named(events.recent(), 'feed-order')[0]?.data.linked).toBe(true);
    expect(named(events.recent(), 'impression')[0]).toMatchObject({ game: 'game-7', data: { position: 0 } });
  });

  it('keeps the catalog order under the hand plan (logged as hand), and without a plan logs no order at all', () => {
    const events = testTracker();
    const hand = mount('/', { order: plan({ algo: 'hand' }), events });
    expect(dealt(hand.feed)).toEqual(CATALOG.map((g) => g.id));
    expect(named(events.recent(), 'feed-order')[0]?.data).toMatchObject({ algo: 'hand', seed: 2024 });
    hand.unmount();
    window.localStorage.clear(); // a new device: no return for game-1
    const bare = testTracker();
    const { feed } = mount('/', { events: bare });
    expect(dealt(feed)).toEqual(CATALOG.map((g) => g.id));
    expect(labels(bare.recent())).toEqual(['impression:game-1']);
  });

  it('applies the plan to the catalog it loads itself', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ games: CATALOG }), { status: 200 })));
    const events = testTracker();
    render(<Feed gamesOrigin={GAMES} order={plan()} events={events} prefetcher={fakePrefetcher().prefetcher} perf={createPerf({ timeline: null })} />);
    const feed = await screen.findByRole('list', { name: 'Games' });
    expect(dealt(feed)).toEqual(ORDER);
    // The list's mount effects log the order and the first impression: wait for them (a loaded machine runs them late).
    await waitFor(() => expect(labels(events.recent()).slice(0, 2)).toEqual(['feed-order', `impression:${ORDER[0]}`]));
  });
});

describe('Feed: a game reported on this device leaves it (step 32)', () => {
  const memoryReports = () => createReportsStore({ storage: null, owner: () => 'guest-under-test' });
  const dealt = (feed: HTMLElement) => [...feed.querySelectorAll('li[data-game]')].map((li) => li.getAttribute('data-game'));

  it('the reported card goes at once, the warm card after it takes its place (no load), counted as an impression there', () => {
    const reports = memoryReports();
    const events = testTracker();
    const { feed, settleAt, activeTitle, param, hostAt, frameAt } = mount('/', { reports, events });
    gameIn(frameAt(0)).ready();
    settleAt(1);
    expect(activeTitle()).toBe('Game 2');
    gameIn(frameAt(1)).ready();
    expect(hostAt(2)?.getAttribute('data-held'), 'game 3 is the warm card').toBe('true');
    const warmFrame = feed.querySelector('[data-index="2"] iframe');
    act(() => void reports.report('game-2', 'broken', 'it froze'));
    expect(dealt(feed)).not.toContain('game-2');
    expect(dealt(feed)).toHaveLength(11);
    expect(feed.getAttribute('data-active-index')).toBe('1');
    expect(activeTitle()).toBe('Game 3');
    const item = feed.querySelector('li[data-active="true"]');
    expect(item?.getAttribute('data-game')).toBe('game-3');
    expect(item?.getAttribute('data-arrived')).toBe('true');
    expect(feed.querySelector('[data-index="1"] iframe'), 'the same frame: the warm card did not reload').toBe(warmFrame);
    expect(param()).toBe('game-3');
    expect(named(events.recent(), 'impression').map((e) => [e.game, e.data])).toEqual([
      ['game-1', { position: 0 }],
      ['game-2', { position: 1, warm: true }],
      ['game-3', { position: 1, warm: true }],
    ]);
    expect(feed.scrollTop).toBe(HEIGHT);
  });

  it('a game hidden elsewhere in the list (another tab) leaves the card in view where it is', () => {
    const reports = memoryReports();
    const { feed, settleAt, activeTitle } = mount('/', { reports });
    settleAt(4);
    expect(activeTitle()).toBe('Game 5');
    act(() => void reports.report('game-2', 'copied'));
    expect(activeTitle(), 'the same card').toBe('Game 5');
    expect(feed.getAttribute('data-active-index')).toBe('3');
    expect(feed.scrollTop).toBe(3 * HEIGHT);
    expect(feed.querySelector('li[data-arrived]')).toBeNull();
  });

  it('a reported last game gives way to the closing card; a hidden game stays out on the next load, a deep link included', () => {
    const reports = memoryReports();
    const first = mount('/?g=game-12', { reports });
    expect(first.activeTitle()).toBe('Game 12');
    act(() => void reports.report('game-12', 'scary'));
    expect(first.feed.querySelector('li[data-active="true"] [data-testid="feed-end"]')).not.toBeNull();
    first.unmount();
    const again = mount('/?g=game-12', { reports });
    expect(dealt(again.feed)).not.toContain('game-12');
    expect(again.activeTitle(), 'the link’s game is hidden: the feed opens on its first card').toBe('Game 1');
  });
});

describe('Feed (step 34): the interstitial between games', () => {
  const dueAlways = () => createAds({ provider: createPlaceholderProvider(), policy: createAdPolicy({ firstAfterGames: 0, everyGames: 0, everyMs: 0 }) });
  const adItems = (feed: HTMLElement) => feed.querySelectorAll('li[data-ad="true"]');

  /** Plays the card at item `i` to its game over (the game frame spoken for). */
  function finishAt(view: ReturnType<typeof mount>, i: number, score = 3) {
    const game = gameIn(view.frameAt(i));
    game.ready();
    const card = view.feed.querySelector<HTMLElement>(`[data-index="${i}"] [data-testid="game-card"]`)!;
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    game.say({ type: 'sap:over', score, seconds: 2.5 });
    return card;
  }
  const next = (card: HTMLElement) => act(() => within(card).getByRole('button', { name: 'Next' }).click());

  it('never in the first games; after the 3rd completed game moving on lands on a break, locked until it can be skipped; the skip brings the next card', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const events = testTracker();
      const ads = createAds({ provider: createPlaceholderProvider(), policy: createAdPolicy(AD_POLICY) });
      const view = mount('/', { ads, events });
      const { feed, activeTitle, live, param, key } = view;
      for (const i of [0, 1]) {
        next(finishAt(view, i));
        expect(adItems(feed), `after game ${i + 1}`).toHaveLength(0);
        expect(activeTitle()).toBe(`Game ${i + 2}`);
      }
      const third = finishAt(view, 2);
      // Armed out of sight right after the card that ended: the card in view stays where it is.
      expect(adItems(feed)).toHaveLength(1);
      expect(adItems(feed)[0]?.getAttribute('data-index')).toBe('3');
      expect(activeTitle()).toBe('Game 3');
      expect(feed.getAttribute('data-active-index')).toBe('2');
      expect(view.items()).toHaveLength(14);
      next(third);
      const ad = adItems(feed)[0] as HTMLElement;
      expect(ad.getAttribute('data-active')).toBe('true');
      expect(ad.hasAttribute('inert')).toBe(false);
      expect(within(ad).getByTestId('house-ad')).toBeDefined();
      expect(live()).toBe(AD_ANNOUNCEMENT);
      expect(param(), 'the URL keeps the game before the break').toBe('game-3');
      expect(feed.getAttribute('data-lock'), 'the swipe waits for the skip').toBe('true');
      expect(document.activeElement, 'Next moves focus to the break’s control').toBe(within(ad).getByTestId('ad-skip'));
      key('ArrowDown');
      expect(feed.getAttribute('data-active-index'), 'the keys wait too').toBe('3');
      // The game after the break is the warm one.
      expect(feed.querySelector('[data-index="4"] [data-testid="game-card"]')?.getAttribute('data-warm')).toBe('true');
      act(() => void vi.advanceTimersByTime(INTERSTITIAL_SKIP_SECONDS * 1000));
      expect(feed.getAttribute('data-lock')).toBeNull();
      await act(async () => within(ad).getByTestId('ad-skip').click());
      expect(adItems(feed)).toHaveLength(0);
      expect(activeTitle()).toBe('Game 4');
      expect(feed.getAttribute('data-active-index')).toBe('3');
      expect(view.items()).toHaveLength(13);
      expect(param()).toBe('game-4');
      expect(named(events.recent(), 'ad').map((e) => [e.data, e.game])).toEqual([
        [{ kind: 'interstitial', act: 'shown', provider: 'placeholder' }, 'game-3'],
        [{ kind: 'interstitial', act: 'skipped', provider: 'placeholder' }, 'game-3'],
      ]);
      // Positions count games, never the break: Game 4 is the fourth card.
      expect(named(events.recent(), 'impression').map((e) => [e.game, e.data.position])).toEqual([
        ['game-1', 0],
        ['game-2', 1],
        ['game-3', 2],
        ['game-4', 3],
      ]);
      expect(ads.policy.state()).toMatchObject({ completed: 3, sinceBreak: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a swipe on once the break can be skipped moves on as the skip does, and the break goes', async () => {
    // `performance` too: the feed ignores a settle elsewhere just after Next (FEED_MOVE_GRACE_MS); the countdown outlasts it.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      const events = testTracker();
      const view = mount('/', { ads: dueAlways(), events });
      next(finishAt(view, 0));
      expect(adItems(view.feed)[0]?.getAttribute('data-active')).toBe('true');
      act(() => void vi.advanceTimersByTime(INTERSTITIAL_SKIP_SECONDS * 1000));
      view.settleAt(2);
      await act(async () => void vi.advanceTimersByTime(1)); // the break left is aborted a tick later
      expect(adItems(view.feed)).toHaveLength(0);
      expect(view.activeTitle()).toBe('Game 2');
      expect(view.feed.getAttribute('data-active-index'), 'one item up: the break above is gone').toBe('1');
      expect(named(events.recent(), 'ad').map((e) => e.data.act)).toEqual(['shown', 'skipped']);
      expect(named(events.recent(), 'impression').at(-1)?.data).toEqual({ position: 1, warm: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it('never after a card left without play, never mid-run, and Play again takes an armed break away unseen', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    onTestFinished(() => void vi.useRealTimers());
    const events = testTracker();
    const view = mount('/', { ads: dueAlways(), events });
    const { feed, settleAt, key } = view;
    // Swiped and keyed past, never played: no break anywhere.
    settleAt(1);
    settleAt(2);
    key('ArrowDown');
    key('ArrowUp');
    expect(adItems(feed)).toHaveLength(0);
    act(() => void vi.advanceTimersByTime(FEED_MOVE_GRACE_MS + 1)); // the key moves' glide is over
    // Played, then swiped away mid-run: no break.
    const game = gameIn(view.frameAt(2));
    game.ready();
    act(() => within(view.activeCard()!).getByRole('button', { name: 'Play' }).click());
    settleAt(3);
    expect(adItems(feed)).toHaveLength(0);
    // A finished run arms one; Play again (no natural break after all) takes it away.
    const card = finishAt(view, 3);
    expect(adItems(feed)).toHaveLength(1);
    act(() => within(card).getByRole('button', { name: 'Play again' }).click());
    expect(adItems(feed)).toHaveLength(0);
    expect(named(events.recent(), 'ad')).toHaveLength(0);
  });

  it('without ads (the default outside the app) nothing is ever armed', () => {
    const view = mount('/', { ads: null });
    next(finishAt(view, 0));
    expect(adItems(view.feed)).toHaveLength(0);
    expect(view.activeTitle()).toBe('Game 2');
  });

  it('the helpers count games only, and warm the game after a break', () => {
    const games = CATALOG.slice(0, 3);
    const items = withAdBreak(games, { id: 'ad-1', after: 'game-1' });
    expect(items.map((item) => item.id)).toEqual(['game-1', 'ad-1', 'game-2', 'game-3']);
    expect(withAdBreak(games, null)).toBe(games);
    expect(withAdBreak(games, { id: 'ad-1', after: 'gone' }), 'its game left the list').toBe(games);
    expect(withAdBreak(games, { id: 'ad-0', after: null }).map((item) => item.id)[0]).toBe('ad-0');
    expect(isAdBreakItem(items[1])).toBe(true);
    expect([0, 2, 3].map((i) => positionOf(items, i))).toEqual([0, 1, 2]);
    expect(warmIndexOf(items, 0)).toBe(2);
    expect(warmIndexOf(items, 1)).toBe(2);
    expect(warmIndexOf(items, 3)).toBe(-1);
  });

  it('the design lint’s seeds: a break before the first card, and a card on its result with the Continue offer', () => {
    const ads = createAds({ provider: createPlaceholderProvider(), policy: createAdPolicy() });
    const view = mount('/?g=game-1', { ads, seed: { adBreak: true } });
    expect(adItems(view.feed)[0]?.getAttribute('data-active')).toBe('true');
    expect(view.live()).toBe(AD_ANNOUNCEMENT);
    view.unmount();
    const over = mount('/?g=game-1', { ads, seed: { over: 'seed' } });
    const card = over.activeCard()!;
    expect(card.getAttribute('data-phase')).toBe('over');
    expect(within(card).getByTestId('continue-offer').textContent).toBe(WATCH_TO_CONTINUE);
    expect(card.querySelector('iframe'), 'a picture: no frame loads').toBeNull();
  });
});

describe('Feed: the mood card (v1.1 step 5)', () => {
  const moodLi = (feed: HTMLElement) => feed.querySelector<HTMLElement>('li[data-mood="true"]');

  it('the helpers: the card after `at` games, counted by nothing (positions, the warm card)', () => {
    const games = CATALOG.slice(0, 5);
    const items = withMoodCard(games, 3);
    expect(items.map((item) => item.id)).toEqual(['game-1', 'game-2', 'game-3', MOOD_CARD_ID, 'game-4', 'game-5']);
    expect(withMoodCard(games, null)).toBe(games);
    expect(withMoodCard(games, 0)[0]?.id).toBe(MOOD_CARD_ID);
    expect(withMoodCard(games.slice(0, 2), 3).map((item) => item.id), 'fewer games: at the end').toEqual(['game-1', 'game-2', MOOD_CARD_ID]);
    expect(isMoodCardItem(items[3])).toBe(true);
    expect(isGameItem(items[3])).toBe(false);
    expect(isGameItem(items[2])).toBe(true);
    expect(isAdBreakItem(items[3])).toBe(false);
    expect([0, 1, 2, 4, 5].map((i) => positionOf(items, i))).toEqual([0, 1, 2, 3, 4]);
    expect(warmIndexOf(items, 2), 'the game after the card is the warm one').toBe(4);
    expect(warmIndexOf(items, 3)).toBe(4);
    expect(initialIndex(items, '?g=game-4'), 'a link names its item').toBe(4);
    const both = withAdBreak(items, { id: 'ad-1', after: 'game-4' });
    expect(both.map((item) => item.id)).toEqual(['game-1', 'game-2', 'game-3', MOOD_CARD_ID, 'game-4', 'ad-1', 'game-5']);
    expect(positionOf(both, 6)).toBe(4);
  });

  it('deals the card 4th: no game frame, no impression, the live region names it, the game after it is warm', () => {
    const events = testTracker();
    const onAnswer = vi.fn();
    const view = mount('/', { events, moodCard: { at: 3, onAnswer } });
    const li = moodLi(view.feed);
    expect(li?.getAttribute('data-index')).toBe('3');
    expect(li?.querySelector('iframe, [data-testid="game-card"]')).toBeNull();
    view.settleAt(1);
    view.settleAt(2);
    view.settleAt(3);
    expect(li?.getAttribute('data-active')).toBe('true');
    expect(view.live()).toBe(TASTE_TITLE);
    expect(view.hostAt(4)?.getAttribute('data-held'), 'the game after it is warm').toBe('true');
    expect(named(events.recent(), 'impression').map((e) => e.data.position)).toEqual([0, 1, 2]);
    expect(view.param(), 'the address keeps the game before it').toBe('game-3');
  });

  it('a swipe past it is the skip, once: taste {skipped}, onSkip, the card goes and the game in view keeps its place', () => {
    const events = testTracker();
    const onSkip = vi.fn();
    const view = mount('/', { events, moodCard: { at: 3, onAnswer: vi.fn(), onSkip } });
    view.settleAt(3);
    view.settleAt(4);
    expect(named(events.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: [], skipped: true }]);
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledWith(3);
    expect(moodLi(view.feed)).toBeNull();
    expect(view.activeTitle()).toBe('Game 4');
    expect(view.feed.getAttribute('data-active-index')).toBe('3');
    expect(named(events.recent(), 'impression').at(-1)?.data.position).toBe(3);
    view.settleAt(2);
    view.settleAt(3);
    expect(named(events.recent(), 'taste'), 'once').toHaveLength(1);
  });

  it('a card opened again (an answer kept) is left without a skip; a card never reached logs nothing', () => {
    const events = testTracker();
    const onSkip = vi.fn();
    const view = mount('/', { events, moodCard: { at: 0, initial: { moods: ['aim'] }, onAnswer: vi.fn(), onSkip } });
    expect(moodLi(view.feed)?.getAttribute('data-active'), 'at the top, in view').toBe('true');
    view.settleAt(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(named(events.recent(), 'taste')).toEqual([]);
    view.unmount();
    const quiet = testTracker();
    const other = mount('/', { events: quiet, moodCard: { at: 3, onAnswer: vi.fn(), onSkip } });
    other.settleAt(1);
    expect(named(quiet.recent(), 'taste')).toEqual([]);
  });

  it('Deal me these hands the answer and the card’s place to the app; the card goes and the next game takes its place', () => {
    const events = testTracker();
    const onAnswer = vi.fn();
    const view = mount('/', { events, moodCard: { at: 3, onAnswer } });
    view.settleAt(3);
    const card = screen.getByTestId('mood-card');
    fireEvent.click(within(card).getByRole('button', { name: 'Aim' }));
    fireEvent.click(within(card).getByRole('button', { name: DEAL_ME_THESE }));
    expect(onAnswer).toHaveBeenCalledWith({ moods: ['aim'] }, 3);
    expect(moodLi(view.feed)).toBeNull();
    expect(view.activeTitle()).toBe('Game 4');
    expect(named(events.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: ['aim'] }]);
  });
});
