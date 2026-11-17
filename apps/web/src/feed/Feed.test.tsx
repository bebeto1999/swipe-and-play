import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { END_TITLE, FEED_WINDOW, Feed, indexAt, initialIndex, keyTarget, windowAround } from './Feed';

// The feed in jsdom: the scroller has no layout here, so its height is stubbed (`clientHeight`),
// `Element.scrollTo` (missing in jsdom) is installed as a spy that moves `scrollTop`, and a settled
// scroll is reported the way the browser does it, with a `scrollend` event on the scroller.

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

function mount(search = '/') {
  window.history.replaceState({}, '', search);
  const utils = render(<Feed games={CATALOG} gamesOrigin={GAMES} />);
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
  return { ...utils, feed, items, cards, activeItems, activeCard, activeTitle, live, param, settleAt, key };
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
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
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
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    // The card that left forgot its run: back to Play, no result.
    expect(within(card).getByRole('button', { name: 'Play' })).toBeDefined();
    expect(within(card).queryByTestId('over')).toBeNull();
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
