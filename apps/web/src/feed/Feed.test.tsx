import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { END_TITLE, FEED_MOVE_GRACE_MS, FEED_WINDOW, Feed, PEEK_PAUSE_PX, PLAY_EXIT_FRACTION, exitTarget, indexAt, initialIndex, keyTarget, prefetchTargets, windowAround } from './Feed';
import { GRACE_MS, HANDLE_LABEL, PAUSED_CUE } from './GameCard';
import type { Prefetcher } from './prefetch';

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
  url: `/catalog/game-${i + 1}.json`,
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
  const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win })));
  return { win, posted, say, ready: () => say({ type: 'sap:ready', needsVerticalInput: false }), firstFrame: (mode: string) => say({ type: 'sap:event', name: 'first-frame', data: { mode } }) };
}

function mount(search = '/') {
  window.history.replaceState({}, '', search);
  const { prefetcher, urls } = fakePrefetcher();
  let t = 10_000;
  const clock = { now: () => t, advance: (ms: number) => void (t += ms) };
  const perf = createPerf({ now: clock.now, timeline: null });
  const utils = render(<Feed games={CATALOG} gamesOrigin={GAMES} prefetcher={prefetcher} perf={perf} />);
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
    expect(document.querySelectorAll('iframe'), 'the active frame and the warm next one').toHaveLength(2);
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
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    expect(document.querySelector('iframe')?.getAttribute('src')).toContain(encodeURIComponent('/catalog/game-4.json'));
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
    const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win })));
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 7, seconds: 2.5 });
    const next = within(card).getByRole('button', { name: 'Next' });
    expect(next.hasAttribute('aria-disabled')).toBe(false);
    act(() => next.click());
    expect(activeTitle()).toBe('Game 2');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: HEIGHT });
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    // The card that left forgot its run: back to Play, no result.
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
    expect(within(card).queryByTestId('over')).toBeNull();
  });
});

describe('Feed: the warm next card (step 11)', () => {
  it('holds the card after the active one loaded and ready, never running, and nothing else', () => {
    const { frameAt, hostAt, items } = mount();
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    expect(frameAt(0)?.getAttribute('loading')).toBe('eager');
    expect(frameAt(1)?.getAttribute('loading')).toBe('eager');
    expect(frameAt(2)).toBeNull();
    expect(hostAt(1)?.getAttribute('data-held')).toBe('true');
    expect(hostAt(0)?.getAttribute('data-held')).toBeNull();
    expect(items()[1]?.querySelector('[data-testid="game-card"]')?.getAttribute('data-warm')).toBe('true');
    expect(items()[1]?.hasAttribute('inert'), 'the warm card stays off limits').toBe(true);

    const first = gameIn(frameAt(0));
    const second = gameIn(frameAt(1));
    first.ready();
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
    const second = gameIn(frameAt(1));
    const warmFrame = frameAt(1);
    first.ready();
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
    expect(frameAt(1), 'the card that left got a fresh held frame').not.toBe(ran);
    expect(hostAt(1)?.getAttribute('data-held')).toBe('true');
    expect(frameAt(2), 'only the next card is warm').toBeNull();
    const back = gameIn(frameAt(0));
    back.ready();
    expect(back.posted).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
    clock.advance(400);
    back.firstFrame('preview');
    expect(perf.last('preview-ready')).toMatchObject({ gameId: 'game-1', ms: 400, warm: false });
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
    const second = gameIn(m.frameAt(1));
    first.ready();
    second.ready();
    act(() => within(m.activeCard() as HTMLElement).getByRole('button', { name: 'Play' }).click());
    expect(first.posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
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

  it('locks the scroller while a handle-mode game plays, and the handle (or Escape) unlocks it', () => {
    const { feed, frameAt, activeCard } = mount();
    const first = gameIn(frameAt(0));
    first.say({ type: 'sap:ready', needsVerticalInput: true });
    gameIn(frameAt(1)).ready();
    const card = activeCard() as HTMLElement;
    expect(card.getAttribute('data-handle')).toBe('true');
    expect(feed.getAttribute('data-lock'), 'not locked in preview').toBeNull();
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    expect(feed.getAttribute('data-lock')).toBe('true');
    expect(feed.getAttribute('data-play')).toBe('true');
    act(() => within(card).getByRole('button', { name: HANDLE_LABEL }).click());
    expect(feed.getAttribute('data-lock')).toBeNull();
    expect(feed.getAttribute('data-play')).toBeNull();
    expect(first.posted.at(-1)).toEqual(PAUSE);
    act(() => within(card).getByRole('button', { name: 'Resume' }).click());
    expect(feed.getAttribute('data-lock')).toBe('true');
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(feed.getAttribute('data-lock')).toBeNull();
    expect(card.getAttribute('data-phase')).toBe('paused');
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
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be read: The catalog index answered 500/);
    const { unmount } = render(<Feed gamesOrigin={GAMES} games={[]} />);
    expect(screen.getAllByRole('alert').at(-1)?.textContent).toMatch(/no games yet/);
    unmount();
  });
});
