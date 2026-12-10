import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOODS, MOOD_LABELS, TASTE_TIMES, TASTE_TIME_LABELS, tasteCode } from '@sap/shared';
import { App } from '../App';
import type { CatalogEntry, CatalogIndex } from '../catalog/catalog';
import { orderFeed, retasteOrder } from '../feed/order';
import { FEED_SESSION_KEY } from '../feed/session';
import { createSettingsStore } from '../settings/prefs';
import { labels, named, testTracker } from '../test/events';
import { CHANGE_MOODS, PLAY_AS_GUEST, WELCOME_KEY } from '../welcome/Welcome';
import { MOOD_CARD_AFTER, TASTE_KEY } from './answer';
import { DEAL_ME_THESE, MOOD_CARD_LINE, MoodCard, TASTE_TIME_LABEL, TASTE_TITLE } from './MoodCard';

// v1.1 step 5 (`socmood`): the mood question is a card in the feed, not a gate before it. The card on its
// own (six mood chips, three at most; three length chips, one at most; one Deal me these, logged once),
// then its place in the app: Play as guest lands on the first game; the feed deals the card 4th to a
// player who has not answered; Deal me these re-deals the games after it; a swipe past it is the skip
// (logged once, shown once); `?taste=1` and the profile's Change your moods put it first.

const game = (id: string, template: string, tags: string[], length: 'short' | 'medium'): CatalogEntry => ({ id, template, title: id, creator: 'Studio SAP', tags, length, url: `/catalog/${id}.json`, build: `/builds/${id}/` });
/** Nine games, three per template, moods and lengths that make the picks visible. */
const INDEX: CatalogIndex = {
  games: [
    game('tap-1', 'tap-timing', ['rhythm'], 'medium'),
    game('tap-2', 'tap-timing', ['rhythm', 'chill'], 'short'),
    game('tap-3', 'tap-timing', ['silly'], 'short'),
    game('run-1', 'runner', ['quick-reflex'], 'short'),
    game('run-2', 'runner', ['chill'], 'medium'),
    game('run-3', 'runner', ['silly', 'brainy'], 'short'),
    game('flick-1', 'flick', ['aim'], 'short'),
    game('flick-2', 'flick', ['aim', 'brainy'], 'medium'),
    game('flick-3', 'flick', ['chill'], 'short'),
  ],
};
const SEED = 7;

const chip = (scope: HTMLElement, label: string) => within(scope).getByRole('button', { name: label });
const moodCard = () => screen.getByTestId('mood-card');
const moodItem = () => document.querySelector<HTMLElement>('li[data-mood="true"]');
const dealt = () => [...document.querySelectorAll('li[data-game]')].map((li) => li.getAttribute('data-game'));
const activeItem = () => document.querySelector<HTMLElement>('[data-testid="feed"] > li[data-active="true"]');
const press = (key: string) => act(() => void fireEvent.keyDown(window, { key }));
const stored = () => JSON.parse(window.localStorage.getItem(TASTE_KEY) ?? 'null') as unknown;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
  window.__sapFeedSeed = SEED;
  window.__sapLanding = 'feed';
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.__sapFeedOrder;
  delete window.__sapFeedSeed;
  delete window.__sapLanding;
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('MoodCard: the card', () => {
  it('asks in one card: a sticker with the question, six mood chips, three length chips, one pink Deal me these; no select, no Play, no rail', () => {
    const events = testTracker();
    render(<MoodCard onDone={vi.fn()} events={events} />);
    const card = moodCard();
    expect(card.classList.contains('card--mood')).toBe(true);
    expect(within(card).getByRole('heading', { level: 2, name: TASTE_TITLE })).toBeDefined();
    expect(within(card).getByText(MOOD_CARD_LINE)).toBeDefined();
    const moods = within(card).getByRole('group', { name: TASTE_TITLE });
    expect(within(moods).getAllByRole('button').map((c) => c.textContent)).toEqual(MOODS.map((m) => MOOD_LABELS[m]));
    const lengths = within(card).getByRole('group', { name: TASTE_TIME_LABEL });
    expect(within(lengths).getAllByRole('button').map((c) => c.textContent)).toEqual(TASTE_TIMES.map((t) => TASTE_TIME_LABELS[t]));
    expect(within(card).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(0);
    expect(card.querySelector('select'), 'no dropdown').toBeNull();
    expect(card.querySelectorAll('.btn--primary')).toHaveLength(1);
    expect(within(card).getByRole('button', { name: DEAL_ME_THESE }).classList.contains('btn--primary')).toBe(true);
    expect(card.querySelector('iframe, .card__play, .card__rail'), 'no game frame, no Play, no rail').toBeNull();
    expect(within(card).queryByRole('button', { name: /Like|Save|Share|Report|Challenge|More/ })).toBeNull();
    expect((card.textContent ?? '').trim().split(/\s+/).length, 'a short card').toBeLessThanOrEqual(60);
    expect(events.recent(), 'nothing logged before an answer').toEqual([]);
  });

  it('three moods at most (the others turn aria-disabled, a tap on one changes nothing); one length at most (a second tap takes it back)', () => {
    render(<MoodCard onDone={vi.fn()} events={testTracker()} />);
    const card = moodCard();
    for (const label of ['Chill', 'Silly', 'Brainy']) fireEvent.click(chip(card, label));
    expect(chip(card, 'Aim').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(chip(card, 'Aim'));
    expect(chip(card, 'Aim').getAttribute('aria-pressed'), 'a fourth is refused').toBe('false');
    fireEvent.click(chip(card, 'Chill'));
    expect(chip(card, 'Aim').hasAttribute('aria-disabled')).toBe(false);
    fireEvent.click(chip(card, 'A couple of minutes'));
    expect(chip(card, 'A couple of minutes').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip(card, 'Longer'));
    expect(chip(card, 'A couple of minutes').getAttribute('aria-pressed'), 'one length at most').toBe('false');
    expect(chip(card, 'Longer').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip(card, 'Longer'));
    expect(chip(card, 'Longer').getAttribute('aria-pressed'), 'a second tap takes it back').toBe('false');
  });

  it('Deal me these hands the picks on and logs taste once ({moods, time}, never skipped); nothing picked is an answer too', () => {
    const onDone = vi.fn();
    const events = testTracker();
    render(<MoodCard onDone={onDone} events={events} />);
    const card = moodCard();
    fireEvent.click(chip(card, 'Aim'));
    fireEvent.click(chip(card, 'Brainy'));
    fireEvent.click(chip(card, 'About ten minutes'));
    fireEvent.click(chip(card, DEAL_ME_THESE));
    fireEvent.click(chip(card, DEAL_ME_THESE));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ moods: ['aim', 'brainy'], time: 'ten' });
    expect(named(events.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: ['aim', 'brainy'], time: 'ten' }]);

    const empty = vi.fn();
    const other = testTracker();
    render(<MoodCard onDone={empty} events={other} />);
    fireEvent.click(within(screen.getAllByTestId('mood-card')[1] as HTMLElement).getByRole('button', { name: DEAL_ME_THESE }));
    expect(empty).toHaveBeenCalledWith({ moods: [] });
    expect(named(other.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: [] }]);
  });

  it('opened again with a kept answer: its picks start pressed', () => {
    render(<MoodCard initial={{ moods: ['silly', 'chill'], time: 'couple' }} onDone={vi.fn()} events={testTracker()} />);
    const card = moodCard();
    expect(chip(card, 'Silly').getAttribute('aria-pressed')).toBe('true');
    expect(chip(card, 'Chill').getAttribute('aria-pressed')).toBe('true');
    expect(chip(card, 'A couple of minutes').getAttribute('aria-pressed')).toBe('true');
    render(<MoodCard initial={{ moods: [], skipped: true }} onDone={vi.fn()} events={testTracker()} />);
    const second = screen.getAllByTestId('mood-card')[1] as HTMLElement;
    expect(within(second).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true'), 'a skip picked nothing').toHaveLength(0);
  });
});

describe('the mood card in the app (v1.1 step 5)', () => {
  it('Play as guest lands straight on the first game (no mood screen, no taste event); the card waits 4th in the feed', async () => {
    const events = testTracker();
    render(<App events={events} />);
    fireEvent.click(await screen.findByRole('button', { name: PLAY_AS_GUEST }));
    await screen.findByTestId('feed');
    expect(screen.queryByTestId('taste'), 'no mood-and-session screen').toBeNull();
    expect(activeItem()?.getAttribute('data-game'), 'the first game in view').toBe(dealt()[0]);
    await waitFor(() => expect(document.activeElement?.classList.contains('card__play')).toBe(true));
    const item = moodItem();
    expect(item?.getAttribute('data-index'), 'the 4th card').toBe(String(MOOD_CARD_AFTER));
    expect(item?.getAttribute('aria-label')).toBe(TASTE_TITLE);
    expect(item?.hasAttribute('inert'), 'not on screen yet').toBe(true);
    expect(named(events.recent(), 'taste')).toEqual([]);
    expect(labels(events.recent()).slice(0, 4)).toEqual(['app-open', 'welcome-play', 'feed-order', `impression:${dealt()[0]}`]);
    expect(named(events.recent(), 'app-open')[0]?.data).toMatchObject({ flow: 'taste-card' });
  });

  it('Deal me these: kept and logged once, the card goes, the games before it stay and the ones after it are re-dealt with the taste; feed-order says where', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    const events = testTracker();
    render(<App events={events} />);
    await screen.findByTestId('feed');
    const before = dealt();
    const expectedBase = orderFeed(INDEX.games, { seed: SEED, isNewPlayer: true, seen: [], mode: 'personalized' }).map((g) => g.id);
    expect(before).toEqual(expectedBase);
    await waitFor(() => expect(activeItem()?.getAttribute('data-game')).toBe(dealt()[0]));
    for (let i = 0; i < MOOD_CARD_AFTER; i += 1) press('j');
    await waitFor(() => expect(activeItem()?.getAttribute('data-mood')).toBe('true'));
    expect(within(screen.getByTestId('feed-live')).getByText(TASTE_TITLE)).toBeDefined();
    const card = moodCard();
    fireEvent.click(chip(card, 'Brainy'));
    fireEvent.click(chip(card, 'A couple of minutes'));
    fireEvent.click(chip(card, DEAL_ME_THESE));
    await waitFor(() => expect(moodItem()).toBeNull());
    const taste = { moods: ['brainy' as const], time: 'couple' as const };
    const expected = retasteOrder(orderFeed(INDEX.games, { seed: SEED, isNewPlayer: true, seen: [], mode: 'personalized' }), MOOD_CARD_AFTER, taste).map((g) => g.id);
    expect(dealt(), 'the games after the card re-dealt').toEqual(expected);
    expect(dealt().slice(0, MOOD_CARD_AFTER), 'the games before it stay').toEqual(before.slice(0, MOOD_CARD_AFTER));
    // The one brainy game left is a flick, the key of the card before the mood card: it comes second, not first.
    const tagsOf = (id: string | null) => INDEX.games.find((g) => g.id === id)?.tags ?? [];
    expect(dealt().slice(MOOD_CARD_AFTER, MOOD_CARD_AFTER + 2).some((id) => tagsOf(id).includes('brainy')), 'the next cards fit the pick where the catalog allows').toBe(true);
    expect(before.slice(MOOD_CARD_AFTER, MOOD_CARD_AFTER + 2).some((id) => tagsOf(id).includes('brainy')), 'which they did not before').toBe(false);
    expect(activeItem()?.getAttribute('data-game'), 'the first re-dealt game takes the card’s place').toBe(expected[MOOD_CARD_AFTER]);
    expect(stored()).toEqual({ moods: ['brainy'], time: 'couple' });
    expect(named(events.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: ['brainy'], time: 'couple' }]);
    await waitFor(() => expect(named(events.recent(), 'feed-order').map((e) => [e.data.taste, e.data.tasteAt])).toEqual([[undefined, undefined], [tasteCode(taste), MOOD_CARD_AFTER]]));
    expect(JSON.parse(window.sessionStorage.getItem(FEED_SESSION_KEY) ?? '{}').tasteAt, 'a reload deals the same').toBe(MOOD_CARD_AFTER);
    await waitFor(() => expect(named(events.recent(), 'impression').at(-1)).toMatchObject({ game: expected[MOOD_CARD_AFTER], data: { position: MOOD_CARD_AFTER } }));
  });

  it('a swipe past the card is the skip: taste {skipped} once, kept, the card goes; the next app open deals no card', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    window.__sapFeedOrder = 'hand';
    const events = testTracker();
    const { unmount } = render(<App events={events} />);
    await screen.findByTestId('feed');
    expect(dealt()).toEqual(INDEX.games.map((g) => g.id));
    await waitFor(() => expect(activeItem()?.getAttribute('data-game')).toBe(dealt()[0]));
    for (let i = 0; i < MOOD_CARD_AFTER; i += 1) press('j');
    await waitFor(() => expect(activeItem()?.getAttribute('data-mood')).toBe('true'));
    expect(named(events.recent(), 'impression').map((e) => e.data.position), 'no impression for the card').toEqual([0, 1, 2]);
    press('j');
    await waitFor(() => expect(moodItem()).toBeNull());
    expect(activeItem()?.getAttribute('data-game'), 'the game after it, in place').toBe(INDEX.games[MOOD_CARD_AFTER]?.id);
    expect(activeItem()?.getAttribute('data-index')).toBe(String(MOOD_CARD_AFTER));
    expect(named(events.recent(), 'taste').map((e) => e.data)).toEqual([{ moods: [], skipped: true }]);
    expect(named(events.recent(), 'impression').map((e) => e.data.position), 'positions count games only').toEqual([0, 1, 2, 3]);
    press('k');
    press('j');
    expect(named(events.recent(), 'taste'), 'logged once').toHaveLength(1);
    expect(stored()).toEqual({ moods: [], skipped: true });
    unmount();
    render(<App events={testTracker()} />);
    await screen.findByTestId('feed');
    expect(moodItem(), 'shown once').toBeNull();
  });

  it('a returning player who answered never gets the card, nor Personalized feed off; part 4a: with Home the landing, one who has not answered gets it in the Feed (step 18’s grid arm had none)', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    window.localStorage.setItem(TASTE_KEY, JSON.stringify({ moods: ['aim'] }));
    const { unmount } = render(<App events={testTracker()} />);
    await screen.findByTestId('feed');
    expect(moodItem()).toBeNull();
    unmount();
    window.localStorage.removeItem(TASTE_KEY);
    delete window.__sapLanding;
    window.history.replaceState({}, '', '/?feed=1');
    const home = render(<App events={testTracker()} />);
    await screen.findByTestId('feed');
    await waitFor(() => expect(moodItem()).not.toBeNull());
    home.unmount();
    window.history.replaceState({}, '', '/');
    window.__sapLanding = 'feed';
    const settings = createSettingsStore({ storage: null });
    settings.set('personalized', false);
    render(<App events={testTracker()} settings={settings} />);
    await screen.findByTestId('feed');
    expect(moodItem(), 'off: nothing would steer').toBeNull();
  });

  it('?taste=1 puts the card first (picks kept from the answer); Deal me these there re-deals the whole feed and drops the parameter; a swipe past it keeps the answer', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    window.localStorage.setItem(TASTE_KEY, JSON.stringify({ moods: ['chill'] }));
    window.history.replaceState({}, '', '/?taste=1');
    const events = testTracker();
    render(<App events={events} />);
    await screen.findByTestId('feed');
    expect(moodItem()?.getAttribute('data-index')).toBe('0');
    expect(activeItem()?.getAttribute('data-mood')).toBe('true');
    expect(chip(moodCard(), 'Chill').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip(moodCard(), 'Chill'));
    fireEvent.click(chip(moodCard(), 'Aim'));
    fireEvent.click(chip(moodCard(), DEAL_ME_THESE));
    await waitFor(() => expect(moodItem()).toBeNull());
    expect(new URLSearchParams(window.location.search).get('taste')).toBeNull();
    const expected = orderFeed(INDEX.games, { seed: SEED, isNewPlayer: true, seen: [], mode: 'personalized', taste: { moods: ['aim'] } }).map((g) => g.id);
    expect(dealt(), 'the whole feed dealt with the taste').toEqual(expected);
    expect(activeItem()?.getAttribute('data-game')).toBe(expected[0]);
    await waitFor(() => expect(named(events.recent(), 'feed-order').at(-1)?.data).toMatchObject({ taste: tasteCode({ moods: ['aim'] }) }));
    expect(named(events.recent(), 'feed-order').at(-1)?.data.tasteAt, 'from the first card').toBeUndefined();
    expect(stored()).toEqual({ moods: ['aim'] });
  });

  it('the card opened again and swiped past keeps the answer it had (no skip logged)', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    window.localStorage.setItem(TASTE_KEY, JSON.stringify({ moods: ['chill'] }));
    window.history.replaceState({}, '', '/?taste=1');
    const events = testTracker();
    render(<App events={events} />);
    await screen.findByTestId('feed');
    press('j');
    await waitFor(() => expect(moodItem()).toBeNull());
    expect(named(events.recent(), 'taste')).toEqual([]);
    expect(stored()).toEqual({ moods: ['chill'] });
    expect(new URLSearchParams(window.location.search).get('taste')).toBeNull();
  });

  it('the profile’s Change your moods (the welcome’s link moved there) opens the feed with the card first', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    window.localStorage.setItem(TASTE_KEY, JSON.stringify({ moods: ['silly'] }));
    window.history.replaceState({}, '', '/?profile=1');
    render(<App events={testTracker()} />);
    const link = await screen.findByRole('link', { name: CHANGE_MOODS });
    expect(link.getAttribute('href')).toBe('/?taste=1');
    fireEvent.click(link);
    await screen.findByTestId('feed');
    await waitFor(() => expect(activeItem()?.getAttribute('data-mood')).toBe('true'));
    expect(chip(moodCard(), 'Silly').getAttribute('aria-pressed')).toBe('true');
    expect(new URLSearchParams(window.location.search).get('taste')).toBe('1');
    window.history.replaceState(window.history.state, '', '/?welcome=1');
  });
});
