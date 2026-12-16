import { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyTarget } from '../feed/Feed';
import { labels, named, testTracker } from '../test/events';
import { ActionRail, SIDE_ACTIONS, remixFrom } from './ActionRail';
import { ShareContext, type ShareRequest } from './ShareSheet';
import { createReactionsStore, type ReactionsStore } from './reactions';
import { LINK_COPIED, SHARE_NOTE_MS, shareUrl, type ShareEnv } from './share';
import { createCountsCache } from './counts';
import type { SocialSource } from './creators';
import { CreatorContext, type CreatorActions } from './CreatorLine';
import { createFollowsStore } from './follows';

// The card's side rail (step 29) on its own: the toggles, their events, Share's routes and its note. v2.0 step 24: icon-only;
// since the owner's request of 2026-12-09 Instagram's order: Like, Share (its sheet: the link, and Challenge a friend with a
// score to beat), Save, More (Report).

const ENTRY = { id: 'dune-dash', title: 'Dune Dash', template: 'runner' };
const named_ = (name: string) => Object.assign(new Error(name), { name });

function mount(options: { reactions?: ReactionsStore; share?: ShareEnv; strict?: boolean; target?: number; onChallenge?: (target: number) => void } = {}) {
  const reactions = options.reactions ?? createReactionsStore({ storage: null, owner: () => 'guest-1' });
  const events = testTracker();
  const rail = <ActionRail entry={ENTRY} reactions={reactions} events={events} shareEnv={options.share ?? {}} soonId="soon" challengeTarget={() => options.target} onChallenge={options.onChallenge} />;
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
    // A game that cannot be remixed (no build of ours): no Remix.
    expect(within(rail).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(SIDE_ACTIONS.filter((a) => a.id !== 'remix').map((a) => a.label));
    expect(SIDE_ACTIONS.map((a) => a.label)).toEqual(['Like', 'Share', 'Save', 'Remix', 'More']);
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
    for (const name of ['Like', 'Share', 'Save', 'More']) {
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

describe('ActionRail (2026-12-09): Share opens the Share sheet', () => {
  /** Opens the sheet from the rail's Share, then taps one of its rows. */
  const shareVia = (button: (name: string) => HTMLElement, row: string) => {
    act(() => button('Share').click());
    act(() => button(row).click());
  };

  it('a dialog named Share: the link alone with no score to beat, Cancel, and the rest of the rail under it', () => {
    const { button } = mount({ share: { share: async () => {} } });
    const share = button('Share');
    expect(share.getAttribute('aria-haspopup')).toBe('dialog');
    act(() => share.click());
    const sheet = screen.getByRole('dialog', { name: 'Share' });
    expect(sheet.textContent).toContain('Send Dune Dash to a friend.');
    expect(within(sheet).getAllByRole('button').map((b) => b.textContent)).toEqual(['Share linkSend it with your phone’s share menu.', 'Cancel']);
    expect(within(sheet).getByRole('button', { name: 'Share link' }), 'the first row has focus').toBe(document.activeElement);
    expect(within(sheet).queryByRole('button', { name: 'Challenge a friend' })).toBeNull();
  });

  it('Escape, the scrim and Cancel close it, and focus goes back to Share', () => {
    const { button } = mount();
    for (const close of [
      () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      () => screen.getByTestId('share-sheet').click(),
      () => button('Cancel').click(),
    ]) {
      button('Share').focus();
      act(() => button('Share').click());
      expect(screen.getByTestId('share-sheet')).toBeTruthy();
      act(close);
      expect(screen.queryByTestId('share-sheet')).toBeNull();
      expect(document.activeElement).toBe(button('Share'));
    }
  });

  it('Web Share: the menu gets the deep link, the share is tracked as native, no note', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const { button, events, note } = mount({ share: { share } });
    shareVia(button, 'Share link');
    expect(screen.queryByTestId('share-sheet'), 'the sheet closes as the menu opens').toBeNull();
    await waitFor(() => expect(named(events.recent(), 'share')).toHaveLength(1));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dune Dash', url: shareUrl('dune-dash') }));
    expect(named(events.recent(), 'share')[0]).toMatchObject({ game: 'dune-dash', template: 'runner', data: { via: 'native' } });
    expect(note().textContent).toBe('');
  });

  it('without a share menu the row says Copy link: it copies the link and says so politely, for a moment', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const writeText = vi.fn(async (_text: string) => {});
    const { button, events, note } = mount({ share: { writeText } });
    expect(note().getAttribute('aria-live')).toBe('polite');
    act(() => button('Share').click());
    expect(screen.queryByRole('button', { name: 'Share link' })).toBeNull();
    await act(async () => button('Copy link').click());
    expect(writeText).toHaveBeenCalledWith(shareUrl('dune-dash'));
    expect(note().textContent).toBe(LINK_COPIED);
    expect(named(events.recent(), 'share')[0]?.data).toEqual({ via: 'link' });
    act(() => void vi.advanceTimersByTime(SHARE_NOTE_MS));
    expect(note().textContent).toBe('');
  });

  it('a dismissed share menu is tracked as cancelled, copies nothing and says nothing', async () => {
    const writeText = vi.fn(async () => {});
    const { button, events, note } = mount({ share: { share: () => Promise.reject(named_('AbortError')), writeText } });
    act(() => button('Share').click());
    await act(async () => button('Share link').click());
    expect(named(events.recent(), 'share')[0]?.data).toEqual({ via: 'native', cancelled: true });
    expect(writeText).not.toHaveBeenCalled();
    expect(note().textContent).toBe('');
  });

  it('when nothing can copy, the link is shown to copy by hand and nothing is tracked', async () => {
    const { button, events, note } = mount({ share: { copyByHand: () => false } });
    act(() => button('Share').click());
    await act(async () => button('Copy link').click());
    expect(note().textContent).toContain(shareUrl('dune-dash'));
    expect(named(events.recent(), 'share')).toEqual([]);
  });

  it('Share does nothing while the share menu is still open (no second sheet, no second menu)', async () => {
    let finish: () => void = () => {};
    const share = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { button, events } = mount({ share: { share } });
    shareVia(button, 'Share link');
    act(() => button('Share').click());
    expect(screen.queryByTestId('share-sheet')).toBeNull();
    expect(share).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(named(events.recent(), 'share')).toHaveLength(1);
  });

  it('with a score to beat the sheet offers Challenge a friend: the card sends it (no share of the game then)', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const onChallenge = vi.fn();
    const { button, events } = mount({ share: { share }, target: 1340, onChallenge });
    act(() => button('Share').click());
    const row = button('Challenge a friend');
    expect(row.textContent).toContain('They get your 1,340 to beat.');
    await act(async () => row.click());
    expect(onChallenge).toHaveBeenCalledWith(1340);
    expect(share).not.toHaveBeenCalled();
    expect(named(events.recent(), 'share')).toEqual([]);
    expect(screen.queryByTestId('share-sheet')).toBeNull();
  });

  it('in the app the sheet is the app’s (the rail hands it the request and draws none)', () => {
    const open = vi.fn<(request: ShareRequest) => void>();
    const onChallenge = vi.fn();
    render(
      <ShareContext.Provider value={open}>
        <ActionRail entry={ENTRY} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} events={testTracker()} shareEnv={{ writeText: async () => {} }} soonId="soon" challengeTarget={() => 980} onChallenge={onChallenge} />
      </ShareContext.Provider>,
    );
    act(() => screen.getByRole('button', { name: 'Share' }).click());
    expect(screen.queryByTestId('share-sheet')).toBeNull();
    expect(open).toHaveBeenCalledTimes(1);
    const request = open.mock.calls[0]![0];
    expect(request).toMatchObject({ title: 'Dune Dash', native: false, challenge: { score: 980 } });
    request.challenge?.send();
    expect(onChallenge).toHaveBeenCalledWith(980);
  });
});

describe('ActionRail (step 31): the card’s one note', () => {
  it('with onNote, Share’s link hands its note to the card and keeps no note of its own', async () => {
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const onNote = vi.fn();
    render(<ActionRail entry={ENTRY} reactions={reactions} events={testTracker()} shareEnv={{ writeText: async () => {} }} soonId="soon" onNote={onNote} />);
    expect(screen.queryByTestId('share-note')).toBeNull();
    act(() => screen.getByRole('button', { name: 'Share' }).click());
    await act(async () => screen.getByRole('button', { name: 'Copy link' }).click());
    expect(onNote).toHaveBeenLastCalledWith({ text: LINK_COPIED, ms: SHARE_NOTE_MS });
    expect(onNote).toHaveBeenCalledWith(null);
  });
});

describe('the rail’s real counts (v1.1 step 3; from the first event since 2026-12-09)', () => {
  it('shows the server’s like, share and save counts under the icons, Instagram’s way, from the first event; a 0 shows the icon alone', async () => {
    const source = {
      counts: vi.fn(async (ids: string[]) =>
        new Map(ids.flatMap((id) => (id === 'dune-dash' ? [[id, { plays: 3, likes: 1240, saves: 12, shares: 1 }]] : id === 'moon-hop' ? [[id, { plays: 2, likes: 0, saves: 0, shares: 0 }]] : []))),
      ),
    } as unknown as SocialSource;
    const counts = createCountsCache({ source });
    render(<ActionRail entry={ENTRY} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} events={testTracker()} soonId="soon" counts={counts} />);
    const like = await screen.findByRole('button', { name: 'Like, 1,240 likes' });
    expect(like.textContent).toBe('1.2K');
    expect(like.getAttribute('data-count')).toBe('1240');
    expect(screen.getByRole('button', { name: 'Save, 12 saves' }).textContent).toBe('12');
    expect(screen.getByRole('button', { name: 'Share, 1 share' }).textContent, 'a guest sees the share count too').toBe('1');
    render(<ActionRail entry={{ id: 'moon-hop', title: 'Moon Hop', template: 'runner' }} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} events={testTracker()} soonId="soon2" counts={counts} />);
    await waitFor(() => expect(source.counts).toHaveBeenCalledTimes(2));
    const rails = screen.getAllByRole('list', { name: 'Actions' });
    for (const name of ['Like', 'Share', 'Save']) {
      expect(within(rails[1]!).getByRole('button', { name }).textContent, `${name} at 0: the icon alone`).toBe('');
    }
  });
});

describe('ActionRail (Remix, rethought, 2026-12-16): the fifth button', () => {
  const rail = (entry: Record<string, unknown>, creators: CreatorActions | null, onRemix?: () => void) =>
    render(
      <CreatorContext.Provider value={creators}>
        <ActionRail entry={{ ...ENTRY, ...entry }} reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })} events={testTracker()} shareEnv={{}} soonId="soon" {...(onRemix ? { onRemix } : {})} />
      </CreatorContext.Provider>,
    );
  const creatorsFor = (account: CreatorActions['account']) => ({ follows: createFollowsStore({ storage: null }), account, open: vi.fn(), signIn: vi.fn() }) satisfies CreatorActions;

  it('on a game made in the studio: Remix after Save, before More, the one round in red with its word under it', () => {
    rail({ build: '/u/u-a0a0a0a0a0a0/' }, creatorsFor({ handle: 'awa' }));
    const list = screen.getByRole('list', { name: 'Actions' });
    expect(within(list).getAllByRole('button').map((b) => b.getAttribute('data-action'))).toEqual(['like', 'share', 'save', 'remix', 'more']);
    const remix = screen.getByTestId('rail-remix');
    expect(remix.getAttribute('aria-label')).toBe('Remix this game');
    expect(remix.textContent).toBe('Remix');
    expect(remix.querySelector('.rail__icon--remix')).not.toBeNull();
  });

  it('a house game built in the studio has it; the two that were not, and a game without a build of ours, do not', () => {
    for (const [build, shown] of [['/builds/followme/', true], ['/builds/meldrop/', false], ['/builds/pop-parade/', false], [undefined, false], ['https://elsewhere.example/g/', false]] as const) {
      const { unmount } = rail(build ? { build } : {}, creatorsFor({}));
      expect(screen.queryByTestId('rail-remix') !== null, String(build)).toBe(shown);
      unmount();
    }
  });

  it('an account goes to the studio’s remix screen; a guest is asked to sign in', () => {
    const assign = vi.fn();
    remixFrom('u-a0a0a0a0a0a0', creatorsFor({ handle: 'awa' }), assign);
    expect(assign).toHaveBeenCalledWith('/studio/#/remix/u-a0a0a0a0a0a0');
    remixFrom('followme', null, assign);
    expect(assign).toHaveBeenLastCalledWith('/studio/#/remix/followme');
    const guest = creatorsFor(null);
    remixFrom('followme', guest, assign);
    expect(guest.signIn).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledTimes(2);
    // On the rail: the same name, and the tap asks to sign in.
    rail({ build: '/builds/followme/' }, guest);
    expect(screen.getByTestId('rail-remix').getAttribute('aria-label'), 'one name for everyone: the feed has no "Sign in" of its own').toBe('Remix this game');
    act(() => screen.getByTestId('rail-remix').click());
    expect(guest.signIn).toHaveBeenCalledTimes(2);
    // The rail's own way when given (tests, the dev routes).
    const onRemix = vi.fn();
    cleanup();
    rail({ build: '/builds/followme/' }, guest, onRemix);
    act(() => screen.getByTestId('rail-remix').click());
    expect(onRemix).toHaveBeenCalledTimes(1);
  });
});

describe('ActionRail (v2.0 step 24): More', () => {
  it('More opens Report (Remix is the rail’s own fifth button since 2026-12-16); Report opens the app’s sheet and closes More; Escape and a tap outside close it', () => {
    const onReport = vi.fn();
    const reactions = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    const entry = { ...ENTRY, source: 'engine' as const, url: '/catalog/dune-dash.json', creator: 'Swipe And Play' };
    const { rerender } = render(<ActionRail entry={entry} reactions={reactions} events={testTracker()} shareEnv={{}} soonId="soon" onReport={onReport} />);
    const more = screen.getByRole('button', { name: 'More' });
    act(() => more.click());
    const menu = screen.getByTestId('rail-menu');
    expect(within(menu).getAllByRole('button').map((b) => b.getAttribute('data-action'))).toEqual(['report']);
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
    rerender(<ActionRail entry={entry} reactions={reactions} events={testTracker()} shareEnv={{}} soonId="soon" onReport={onReport} quiet />);
    expect(screen.queryByTestId('rail-menu')).toBeNull();
  });
});
