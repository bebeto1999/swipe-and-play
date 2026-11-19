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

// The card's side rail (step 29) on its own: the toggles, their events, Share's routes and its note.

const ENTRY = { id: 'dune-dash', title: 'Dune Dash', template: 'runner' };
const named_ = (name: string) => Object.assign(new Error(name), { name });

function mount(options: { reactions?: ReactionsStore; share?: ShareEnv; strict?: boolean } = {}) {
  const reactions = options.reactions ?? createReactionsStore({ storage: null, owner: () => 'guest-1' });
  const events = testTracker();
  const rail = <ActionRail entry={ENTRY} reactions={reactions} events={events} shareEnv={options.share ?? {}} soonId="soon" />;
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
    expect(within(rail).getAllByRole('button').map((b) => b.textContent)).toEqual(SIDE_ACTIONS.map((a) => a.label));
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
    for (const name of ['Like', 'Save', 'Share']) {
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

  it('Report stays a described placeholder until step 32', () => {
    const { button, events } = mount();
    const report = button('Report');
    expect(report.getAttribute('aria-disabled')).toBe('true');
    expect(report.getAttribute('aria-describedby')).toBe('soon');
    act(() => report.click());
    expect(events.recent()).toEqual([]);
  });
});

describe('ActionRail (step 29): Share', () => {
  it('Web Share: the sheet gets the deep link, the share is tracked as native, no note', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const { button, events, note } = mount({ share: { share } });
    act(() => button('Share').click());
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
    await act(async () => button('Share').click());
    expect(writeText).toHaveBeenCalledWith(shareUrl('dune-dash'));
    expect(note().textContent).toBe(LINK_COPIED);
    expect(named(events.recent(), 'share')[0]?.data).toEqual({ via: 'link' });
    act(() => void vi.advanceTimersByTime(SHARE_NOTE_MS));
    expect(note().textContent).toBe('');
  });

  it('a dismissed sheet is tracked as cancelled, copies nothing and says nothing', async () => {
    const writeText = vi.fn(async () => {});
    const { button, events, note } = mount({ share: { share: () => Promise.reject(named_('AbortError')), writeText } });
    await act(async () => button('Share').click());
    expect(named(events.recent(), 'share')[0]?.data).toEqual({ via: 'native', cancelled: true });
    expect(writeText).not.toHaveBeenCalled();
    expect(note().textContent).toBe('');
  });

  it('when nothing can copy, the link is shown to copy by hand and nothing is tracked', async () => {
    const { button, events, note } = mount({ share: { copyByHand: () => false } });
    await act(async () => button('Share').click());
    expect(note().textContent).toContain(shareUrl('dune-dash'));
    expect(named(events.recent(), 'share')).toEqual([]);
  });

  it('a second tap while the sheet is still open does not open another', async () => {
    let finish: () => void = () => {};
    const share = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { button, events } = mount({ share: { share } });
    act(() => button('Share').click());
    act(() => button('Share').click());
    expect(share).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(named(events.recent(), 'share')).toHaveLength(1);
  });
});

describe('ActionRail (step 31): the card’s one note', () => {
  it('with onNote, Share hands its note to the card and keeps no note of its own', async () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const onNote = vi.fn();
    render(<ActionRail entry={ENTRY} reactions={reactions} events={testTracker()} shareEnv={{ writeText: async () => {} }} soonId="soon" onNote={onNote} />);
    expect(screen.queryByTestId('share-note')).toBeNull();
    await act(async () => screen.getByRole('button', { name: 'Share' }).click());
    expect(onNote).toHaveBeenLastCalledWith({ text: LINK_COPIED, ms: SHARE_NOTE_MS });
    expect(onNote).toHaveBeenCalledWith(null);
  });
});

describe('the rail’s real counts (v1.1 step 3)', () => {
  it('shows the server’s like and save counts under the icons, only for a game with 20 plays; else the words', async () => {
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
    expect(within(rails[1]!).getByRole('button', { name: 'Like' }).textContent).toBe('Like');
  });
});
