import { StrictMode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyTarget } from '../feed/Feed';
import { labels, named, testTracker } from '../test/events';
import { ActionRail, SIDE_ACTIONS } from './ActionRail';
import { createReactionsStore, type ReactionsStore } from './reactions';
import { LINK_COPIED, SHARE_NOTE_MS, shareUrl, type ShareEnv } from './share';
import { createCountsCache } from './counts';
import type { SocialSource } from './creators';

// The card's side rail (step 29) on its own: the toggles, their events, Share's routes and its note. v2.0 step 24: icon-only,
// Like, Save, Challenge a friend (Share's place: the card's challenge, else Share's route) and More (Remix, Report).

const ENTRY = { id: 'dune-dash', title: 'Dune Dash', template: 'runner' };
const named_ = (name: string) => Object.assign(new Error(name), { name });

function mount(options: { reactions?: ReactionsStore; share?: ShareEnv; strict?: boolean; onChallenge?: () => boolean } = {}) {
  const reactions = options.reactions ?? createReactionsStore({ storage: null, owner: () => 'guest-1' });
  const events = testTracker();
  const rail = <ActionRail entry={ENTRY} reactions={reactions} events={events} shareEnv={options.share ?? {}} soonId="soon" onChallenge={options.onChallenge} />;
  const utils = render(options.strict ? <StrictMode>{rail}</StrictMode> : rail);
  const button = (name: string) => screen.getByRole('button', { name });
  const note = () => screen.getByTestId('share-note');
  return { ...utils, reactions, events, button, note };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ActionRail (step 29): Like and Save', () => {
  it('are toggles with a pressed state, in the rail’s order, with no counts', () => {
    const { button } = mount();
    const rail = screen.getByRole('list', { name: 'Actions' });
    expect(within(rail).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(SIDE_ACTIONS.map((a) => a.label));
    expect(SIDE_ACTIONS.map((a) => a.label)).toEqual(['Like', 'Save', 'Challenge a friend', 'More']);
    expect(rail.textContent, 'icon-only: no words on the rail').toBe('');
    expect(button('Like').getAttribute('aria-pressed')).toBe('false');
    expect(button('Save').getAttribute('aria-pressed')).toBe('false');
    expect(rail.textContent).not.toMatch(/\d/);
  });

  it('a tap turns one on at once (optimistic), tracks it with the game, and a second tap takes it back as undo', () => {
    const { button, reactions, events } = mount({ strict: true });
    act(() => button('Like').click());
    expect(button('Like').getAttribute('aria-pressed')).toBe('true');
    expect(button('Save').getAttribute('aria-pressed'), 'independent').toBe('false');
    expect(reactions.has('like', 'dune-dash')).toBe(true);
    act(() => button('Save').click());
    act(() => button('Like').click());
    expect(button('Like').getAttribute('aria-pressed')).toBe('false');
    expect(reactions.of('dune-dash')).toEqual({ like: false, save: true });
    expect(labels(events.recent())).toEqual(['like:dune-dash', 'save:dune-dash', 'like:dune-dash']);
    expect(events.recent().map((e) => e.data)).toEqual([{}, {}, { undo: true }]);
    expect(named(events.recent(), 'like')[0]?.template).toBe('runner');
  });

  it('shows what the store already holds, and follows a change made elsewhere (another card, another tab)', () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    reactions.set('save', 'dune-dash', true);
    const { button } = mount({ reactions });
    expect(button('Save').getAttribute('aria-pressed')).toBe('true');
    act(() => void reactions.set('save', 'dune-dash', false));
    expect(button('Save').getAttribute('aria-pressed')).toBe('false');
  });

  it('pops the icon once when one turns on (never on mount, never when it turns off)', () => {
    const { button } = mount();
    const icon = () => button('Like').querySelector('.rail__icon');
    expect(icon()?.hasAttribute('data-pop')).toBe(false);
    act(() => button('Like').click());
    expect(icon()?.getAttribute('data-pop')).toBe('true');
    act(() => button('Like').click());
    expect(icon()?.hasAttribute('data-pop')).toBe(false);
  });

  it('is keyboard operable: native buttons in the Tab order, and Enter and Space are not feed keys', () => {
    const { button } = mount();
    for (const name of ['Like', 'Save', 'Challenge a friend', 'More']) {
      const el = button(name);
      expect(el.tagName).toBe('BUTTON');
      expect(el.getAttribute('type')).toBe('button');
      expect(el.tabIndex).toBe(0);
      el.focus();
      expect(document.activeElement).toBe(el);
    }
    // The feed pages on its keys from anywhere; Enter and Space stay the focused button's.
    expect(keyTarget('Enter', 3, 10)).toBeNull();
    expect(keyTarget(' ', 3, 10)).toBeNull();
    button('Save').focus();
    act(() => (document.activeElement as HTMLButtonElement).click()); // what Enter or Space does on a focused button
    expect(button('Save').getAttribute('aria-pressed')).toBe('true');
  });

  it('Report waits under More (v2.0 step 24: two taps), a described placeholder without the app’s sheet', () => {
    const { button, events } = mount();
    const more = button('More');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    act(() => more.click());
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('rail-menu').id).toBe(more.getAttribute('aria-controls'));
    const report = button('Report');
    expect(report.getAttribute('aria-disabled')).toBe('true');
    expect(report.getAttribute('aria-describedby')).toBe('soon');
    act(() => report.click());
    expect(events.recent()).toEqual([]);
  });
});

describe('ActionRail (step 29; v2.0 step 24): Challenge a friend with no score to beat is Share', () => {
  it('Web Share: the sheet gets the deep link, the share is tracked as native, no note', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const { button, events, note } = mount({ share: { share } });
    act(() => button('Challenge a friend').click());
    await waitFor(() => expect(named(events.recent(), 'share')).toHaveLength(1));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dune Dash', url: shareUrl('dune-dash') }));
    expect(named(events.recent(), 'share')[0]).toMatchObject({ game: 'dune-dash', template: 'runner', data: { via: 'native' } });
    expect(note().textContent).toBe('');
  });

  it('the clipboard fallback copies the link and says so politely, for a moment', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const writeText = vi.fn(async (_text: string) => {});
    const { button, events, note } = mount({ share: { writeText } });
    expect(note().getAttribute('aria-live')).toBe('polite');
    await act(async () => button('Challenge a friend').click());
    expect(writeText).toHaveBeenCalledWith(shareUrl('dune-dash'));
    expect(note().textContent).toBe(LINK_COPIED);
    expect(named(events.recent(), 'share')[0]?.data).toEqual({ via: 'link' });
    act(() => void vi.advanceTimersByTime(SHARE_NOTE_MS));
    expect(note().textContent).toBe('');
  });

  it('a dismissed sheet is tracked as cancelled, copies nothing and says nothing', async () => {
    const writeText = vi.fn(async () => {});
    const { button, events, note } = mount({ share: { share: () => Promise.reject(named_('AbortError')), writeText } });
    await act(async () => button('Challenge a friend').click());
    expect(named(events.recent(), 'share')[0]?.data).toEqual({ via: 'native', cancelled: true });
    expect(writeText).not.toHaveBeenCalled();
    expect(note().textContent).toBe('');
  });

  it('when nothing can copy, the link is shown to copy by hand and nothing is tracked', async () => {
    const { button, events, note } = mount({ share: { copyByHand: () => false } });
    await act(async () => button('Challenge a friend').click());
    expect(note().textContent).toContain(shareUrl('dune-dash'));
    expect(named(events.recent(), 'share')).toEqual([]);
  });

  it('a second tap while the sheet is still open does not open another', async () => {
    let finish: () => void = () => {};
    const share = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { button, events } = mount({ share: { share } });
    act(() => button('Challenge a friend').click());
    act(() => button('Challenge a friend').click());
    expect(share).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(named(events.recent(), 'share')).toHaveLength(1);
  });
});

describe('ActionRail (step 31): the card’s one note', () => {
  it('with onNote, Challenge a friend (Share’s route) hands its note to the card and keeps no note of its own', async () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const onNote = vi.fn();
    render(<ActionRail entry={ENTRY} reactions={reactions} events={testTracker()} shareEnv={{ writeText: async () => {} }} soonId="soon" onNote={onNote} />);
    expect(screen.queryByTestId('share-note')).toBeNull();
    await act(async () => screen.getByRole('button', { name: 'Challenge a friend' }).click());
    expect(onNote).toHaveBeenLastCalledWith({ text: LINK_COPIED, ms: SHARE_NOTE_MS });
    expect(onNote).toHaveBeenCalledWith(null);
  });
});

describe('the rail’s real counts (v1.1 step 3)', () => {
  it('shows the server’s like and save counts under the icons, only for a game with 20 plays; else the icon alone', async () => {
    const source = {
      counts: vi.fn(async () => new Map([['dune-dash', { plays: 40, likes: 1240, saves: 12 }]])),
    } as unknown as SocialSource;
    const counts = createCountsCache({ source });
    render(<ActionRail entry={ENTRY} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} events={testTracker()} soonId="soon" counts={counts} />);
    const like = await screen.findByRole('button', { name: 'Like, 1,240 likes' });
    expect(like.textContent).toContain('1,240');
    expect(like.getAttribute('data-count')).toBe('1240');
    expect(screen.getByRole('button', { name: 'Save, 12 saves' }).textContent).toContain('12');
    render(<ActionRail entry={{ id: 'moon-hop', title: 'Moon Hop', template: 'runner' }} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} events={testTracker()} soonId="soon2" counts={counts} />);
    await waitFor(() => expect(source.counts).toHaveBeenCalledTimes(2));
    const rails = screen.getAllByRole('list', { name: 'Actions' });
    expect(within(rails[1]!).getByRole('button', { name: 'Like' }).textContent, 'under 20 plays: the icon alone').toBe('');
  });
});

describe('ActionRail (v2.0 step 24): Challenge a friend and More', () => {
  it('Challenge a friend hands the card’s challenge on when it has a score to beat (no share of the game then)', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const onChallenge = vi.fn(() => true);
    const { button, events } = mount({ share: { share }, onChallenge });
    await act(async () => button('Challenge a friend').click());
    expect(onChallenge).toHaveBeenCalledTimes(1);
    expect(share).not.toHaveBeenCalled();
    expect(named(events.recent(), 'share')).toEqual([]);
  });

  it('More opens Remix (behind the gate) and Report; Report opens the app’s sheet and closes More; Escape and a tap outside close it', () => {
    const onReport = vi.fn();
    const open = vi.fn();
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const entry = { ...ENTRY, source: 'engine' as const, url: '/catalog/dune-dash.json', creator: 'Swipe And Play' };
    const { rerender } = render(<ActionRail entry={entry} reactions={reactions} events={testTracker()} shareEnv={{}} soonId="soon" onReport={onReport} remix={{ open }} />);
    const more = screen.getByRole('button', { name: 'More' });
    act(() => more.click());
    const menu = screen.getByTestId('rail-menu');
    expect(within(menu).getAllByRole('button').map((b) => b.getAttribute('data-action'))).toEqual(['remix', 'report']);
    expect(menu.getAttribute('aria-label')).toBe('More for Dune Dash');
    act(() => within(menu).getByRole('button', { name: 'Report' }).click());
    expect(onReport).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('rail-menu')).toBeNull();

    act(() => more.click());
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(screen.queryByTestId('rail-menu')).toBeNull();
    expect(document.activeElement).toBe(more);

    act(() => more.click());
    act(() => screen.getByTestId('rail-scrim').click());
    expect(screen.queryByTestId('rail-menu')).toBeNull();

    // The card goes into play (the chrome quiet): More closes.
    act(() => more.click());
    rerender(<ActionRail entry={entry} reactions={reactions} events={testTracker()} shareEnv={{}} soonId="soon" onReport={onReport} remix={{ open }} quiet />);
    expect(screen.queryByTestId('rail-menu')).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });
});
