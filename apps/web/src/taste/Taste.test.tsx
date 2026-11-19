import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_NAME, MOODS, MOOD_LABELS, tasteCode } from '@sap/shared';
import { App } from '../App';
import type { CatalogEntry, CatalogIndex } from '../catalog/catalog';
import { gamePrefetcher } from '../feed/prefetch';
import { labels, named, testTracker } from '../test/events';
import { CHANGE_MOODS, PLAY_AS_GUEST, WELCOME_KEY } from '../welcome/Welcome';
import { TASTE_KEY } from './answer';
import { SKIP_TASTE, START_PLAYING, TASTE_LINE, TASTE_TIME_LABEL, TASTE_TIME_UNSAID, TASTE_TITLE, Taste } from './Taste';

// The mood-and-session screen of step 20: the component on its own, then its place in the app (after
// Play as guest, once; Skip in one tap; the picks seed the feed's opening; reachable again from the
// welcome; logged as `taste`).

const game = (id: string, template: string, tags: string[], length: 'short' | 'medium'): CatalogEntry => ({ id, template, title: id, creator: 'Studio SAP', tags, length, url: `/catalog/${id}.json` });
/** Six games, two per template, moods and lengths that make the picks visible. */
const INDEX: CatalogIndex = {
  games: [
    game('tap-1', 'tap-timing', ['rhythm'], 'medium'),
    game('tap-2', 'tap-timing', ['rhythm', 'chill'], 'short'),
    game('run-1', 'runner', ['quick-reflex'], 'short'),
    game('run-2', 'runner', ['chill'], 'medium'),
    game('flick-1', 'flick', ['aim'], 'short'),
    game('flick-2', 'flick', ['aim', 'brainy'], 'medium'),
  ],
};

const chip = (mood: string) => screen.getByRole('button', { name: MOOD_LABELS[mood as keyof typeof MOOD_LABELS] });
const timeSelect = () => screen.getByLabelText(TASTE_TIME_LABEL) as HTMLSelectElement;
const activeCard = () => document.querySelector<HTMLElement>('[data-testid="game-card"][data-active="true"]');
const dealt = () => [...document.querySelectorAll('li[data-game]')].map((li) => li.getAttribute('data-game'));
const banner = () => screen.getByRole('banner');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
  // The shuffle with a fixed seed (step 17's dev hook) and the swipe arm (step 18's).
  window.__sapFeedSeed = 7;
  window.__sapVariant = 'swipe';
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapFeedSeed;
  delete window.__sapVariant;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('Taste: the screen', () => {
  it('asks for up to three moods and the time in one short screen: a sticker, six chips, a select, the pink Start and Skip', () => {
    const events = testTracker();
    render(<Taste onDone={vi.fn()} events={events} />);
    const taste = screen.getByTestId('taste');
    expect(within(taste).getByRole('heading', { level: 2, name: TASTE_TITLE })).toBeDefined();
    expect(within(taste).getByText(TASTE_LINE)).toBeDefined();
    const group = within(taste).getByRole('group', { name: TASTE_TITLE });
    const chips = within(group).getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual(MOODS.map((m) => MOOD_LABELS[m]));
    expect(chips.every((c) => c.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(chips.map((c) => c.dataset.mood)).toEqual([...MOODS]);
    expect(document.activeElement, 'focus on the first chip').toBe(chips[0]);
    expect([...timeSelect().options].map((o) => o.textContent)).toEqual([TASTE_TIME_UNSAID, 'A couple of minutes', 'About ten minutes', 'Longer']);
    expect(timeSelect().value).toBe('');
    expect(taste.querySelectorAll('.btn--primary')).toHaveLength(1);
    expect(within(taste).getByRole('button', { name: START_PLAYING }).classList.contains('btn--primary')).toBe(true);
    expect(within(taste).getByRole('button', { name: SKIP_TASTE })).toBeDefined();
    expect((taste.textContent ?? '').trim().split(/\s+/).length, 'the welcome’s 80-word rule').toBeLessThanOrEqual(80);
    expect(taste.querySelector('[data-slot]'), 'the Floor reserves data-slot for pictures').toBeNull();
    expect(events.recent(), 'nothing logged before an answer').toEqual([]);
  });

  it('chips toggle, three at most: the others turn aria-disabled and a tap on one changes nothing; every change is reported', () => {
    const onChange = vi.fn();
    render(<Taste onDone={vi.fn()} onChange={onChange} events={testTracker()} />);
    fireEvent.click(chip('aim'));
    expect(chip('aim').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip('aim'));
    expect(chip('aim').getAttribute('aria-pressed')).toBe('false');
    for (const mood of ['chill', 'silly', 'brainy']) fireEvent.click(chip(mood));
    expect(['chill', 'silly', 'brainy'].every((m) => chip(m).getAttribute('aria-pressed') === 'true')).toBe(true);
    for (const mood of ['aim', 'rhythm', 'quick-reflex']) expect(chip(mood).getAttribute('aria-disabled'), mood).toBe('true');
    const calls = onChange.mock.calls.length;
    fireEvent.click(chip('rhythm'));
    expect(chip('rhythm').getAttribute('aria-pressed'), 'a fourth is refused').toBe('false');
    expect(onChange.mock.calls.length, 'and reports nothing').toBe(calls);
    fireEvent.click(chip('chill'));
    expect(chip('rhythm').hasAttribute('aria-disabled'), 'room again').toBe(false);
    expect(onChange).toHaveBeenLastCalledWith({ moods: ['silly', 'brainy'] });
    fireEvent.change(timeSelect(), { target: { value: 'couple' } });
    expect(onChange).toHaveBeenLastCalledWith({ moods: ['silly', 'brainy'], time: 'couple' });
    fireEvent.change(timeSelect(), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ moods: ['silly', 'brainy'] });
  });

  it('Start playing hands over the picks and the time, logged once as taste', () => {
    const onDone = vi.fn();
    const events = testTracker();
    render(<Taste onDone={onDone} events={events} />);
    fireEvent.click(chip('quick-reflex'));
    fireEvent.click(chip('aim'));
    fireEvent.change(timeSelect(), { target: { value: 'ten' } });
    const start = screen.getByRole('button', { name: START_PLAYING });
    fireEvent.click(start);
    fireEvent.click(start);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ moods: ['quick-reflex', 'aim'], time: 'ten' });
    expect(labels(events.recent())).toEqual(['taste']);
    expect(named(events.recent(), 'taste')[0]?.data).toEqual({ moods: ['quick-reflex', 'aim'], time: 'ten' });
  });

  it('Skip is one tap: nothing picked, logged once as a skip, even with picks made', () => {
    const onDone = vi.fn();
    const events = testTracker();
    render(<Taste onDone={onDone} events={events} />);
    fireEvent.click(chip('chill'));
    fireEvent.click(screen.getByRole('button', { name: SKIP_TASTE }));
    fireEvent.click(screen.getByRole('button', { name: START_PLAYING }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ moods: [], skipped: true });
    expect(named(events.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: [], skipped: true }]);
  });

  it('opened again, it starts from the earlier picks', () => {
    render(<Taste initial={{ moods: ['brainy', 'silly'], time: 'longer' }} onDone={vi.fn()} events={testTracker()} />);
    expect(chip('brainy').getAttribute('aria-pressed')).toBe('true');
    expect(chip('silly').getAttribute('aria-pressed')).toBe('true');
    expect(chip('aim').getAttribute('aria-pressed')).toBe('false');
    expect(timeSelect().value).toBe('longer');
  });
});

describe('Taste in the app', () => {
  it('a new player: Play as guest opens the screen once; Skip lands on the feed in one tap; a reload goes straight to the feed', async () => {
    const events = testTracker();
    const prefetch = vi.spyOn(gamePrefetcher, 'prefetch');
    const first = render(<App events={events} />);
    await waitFor(() => expect(prefetch, 'the catalog behind the welcome').toHaveBeenCalled());
    prefetch.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: PLAY_AS_GUEST }));
    expect(screen.getByTestId('taste')).toBeDefined();
    expect(screen.queryByTestId('feed'), 'the feed waits for the answer').toBeNull();
    expect(screen.getByTestId('shell').classList.contains('app--taste')).toBe(true);
    expect(within(banner()).queryByRole('button', { name: 'Sign in' }), 'onboarding: no Sign in in the bar').toBeNull();
    expect(window.localStorage.getItem(WELCOME_KEY), 'Play as guest was the choice to play').toBe('1');

    fireEvent.click(screen.getByRole('button', { name: SKIP_TASTE }));
    expect(screen.queryByTestId('taste')).toBeNull();
    expect(await screen.findByTestId('feed')).toBeDefined();
    await waitFor(() => expect(document.activeElement, 'focus on the first card’s Play').toBe(within(activeCard()!).getByRole('button', { name: 'Play' })));
    expect(JSON.parse(window.localStorage.getItem(TASTE_KEY) ?? 'null')).toEqual({ moods: [], skipped: true });
    expect(labels(events.recent()).filter((l) => !l.startsWith('impression'))).toEqual(['app-open', 'variant', 'welcome-play', 'taste', 'feed-order']);
    expect(named(events.recent(), 'feed-order')[0]?.data.taste, 'a skip steers nothing').toBeUndefined();
    first.unmount();

    render(<App events={testTracker()} />);
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(screen.queryByTestId('taste')).toBeNull();
    expect(await screen.findByTestId('feed')).toBeDefined();
  });

  it('picks and Start: the first card matches a pick, feed-order carries the taste code, and the welcome links back to the screen', async () => {
    const events = testTracker();
    const prefetch = vi.spyOn(gamePrefetcher, 'prefetch');
    render(<App events={events} />);
    await waitFor(() => expect(prefetch, 'the catalog behind the welcome').toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: PLAY_AS_GUEST }));
    prefetch.mockClear();
    fireEvent.click(chip('brainy'));
    fireEvent.change(timeSelect(), { target: { value: 'couple' } });
    expect(prefetch.mock.calls.some(([url]) => url.includes('/catalog/flick-2.json')), 'the picks warm their first card').toBe(true);
    prefetch.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: START_PLAYING }));
    await screen.findByTestId('feed');
    expect(activeCard()?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dealt()[0], 'the one brainy game first').toBe('flick-2');
    expect(new Set(dealt().slice(0, 3).map((id) => id?.split('-')[0])), 'still every template in the first three').toEqual(new Set(['tap', 'run', 'flick']));
    const order = named(events.recent(), 'feed-order');
    expect(order.map((e) => e.data.taste)).toEqual([tasteCode({ moods: ['brainy'], time: 'couple' })]);
    expect(named(events.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: ['brainy'], time: 'couple' }]);
    expect(JSON.parse(window.localStorage.getItem(TASTE_KEY) ?? 'null')).toEqual({ moods: ['brainy'], time: 'couple' });

    // Reachable again: About (the wordmark, on the profile's bar since v1.1 step 1) shows the welcome with a link back to the screen.
    act(() => within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Profile' }).click());
    await screen.findByTestId('profile');
    fireEvent.click(within(banner()).getByRole('link', { name: APP_NAME }));
    const link = screen.getByRole('link', { name: CHANGE_MOODS });
    expect(link.getAttribute('href')).toBe('/?taste=1');
    fireEvent.click(link);
    expect(screen.getByTestId('taste')).toBeDefined();
    expect(new URLSearchParams(window.location.search).get('taste')).toBe('1');
    expect(new URLSearchParams(window.location.search).get('welcome')).toBeNull();
    expect(chip('brainy').getAttribute('aria-pressed'), 'the earlier picks').toBe('true');
    fireEvent.click(chip('brainy'));
    fireEvent.click(chip('quick-reflex'));
    fireEvent.click(screen.getByRole('button', { name: START_PLAYING }));
    await screen.findByTestId('feed');
    expect(window.location.search).not.toContain('taste=1');
    expect(named(events.recent(), 'taste')).toHaveLength(2);
    expect(named(events.recent(), 'feed-order').map((e) => e.data.taste), 'the new taste deals a new opening, logged').toEqual([tasteCode({ moods: ['brainy'], time: 'couple' }), tasteCode({ moods: ['quick-reflex'], time: 'couple' })]);
  });

  it('?taste=1 opens the screen directly (the welcome wins over it); the welcome has no link before an answer', async () => {
    window.history.replaceState({}, '', '/?taste=1');
    const first = render(<App events={testTracker()} />);
    expect(screen.getByTestId('taste')).toBeDefined();
    expect(screen.queryByTestId('welcome')).toBeNull();
    first.unmount();
    window.history.replaceState({}, '', '/?welcome=1&taste=1');
    render(<App events={testTracker()} />);
    expect(screen.getByTestId('welcome')).toBeDefined();
    expect(screen.queryByRole('link', { name: CHANGE_MOODS })).toBeNull();
    await act(async () => {});
  });

  it('both arms deal the same order: the grid takes the taste too', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    window.localStorage.setItem(TASTE_KEY, JSON.stringify({ moods: ['brainy'] }));
    const feed = render(<App events={testTracker()} />);
    await screen.findByTestId('feed');
    const feedOrder = dealt();
    feed.unmount();
    window.__sapVariant = 'grid';
    render(<App events={testTracker()} />);
    await screen.findByTestId('grid');
    expect(dealt()).toEqual(feedOrder);
    expect(feedOrder[0]).toBe('flick-2');
  });
});
