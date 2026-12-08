import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAds, type Ads } from '../ads/ads';
import { REWARDED_SECONDS, createPlaceholderProvider } from '../ads/placeholder';
import { createAdPolicy } from '../ads/policy';
import { noAdsProvider } from '../ads/provider';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { named, testTracker } from '../test/events';
import { GameCard, WATCH_TO_CONTINUE, type GameCardProps } from './GameCard';

// Step 34, the rewarded Continue: the card offers it on the result sticker only for a game that
// declared it (`sap:ready.rewards`) while the app's provider is ready; only the player's tap shows the
// ad; watched to its end, the reward reaches the game as `sap:reward`. The game side is played with
// MessageEvents whose `source` is the frame's window (the GameHost.test pattern).

const GAMES = 'http://games.test';
const RUNNER: CatalogEntry = { id: 'moon-hop', template: 'runner', title: 'Moon Hop', creator: 'Studio SAP', tags: ['quick-reflex'], length: 'medium', url: '/catalog/moon-hop.json', build: '/builds/moon-hop/' };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mount(props: Partial<GameCardProps> & { ads?: Ads | null } = {}) {
  const events = testTracker();
  const perf = createPerf({ timeline: null });
  const history = createHistoryStore({ storage: null });
  const ads = props.ads === undefined ? createAds({ provider: createPlaceholderProvider(), policy: createAdPolicy() }) : props.ads;
  const utils = render(<GameCard entry={RUNNER} gamesOrigin={GAMES} previewEnv={{ reducedMotion: false, saveData: false }} events={events} perf={perf} history={history} {...props} ads={ads} />);
  const card = screen.getByTestId('game-card');
  const win = document.querySelector('iframe')?.contentWindow;
  if (!win) throw new Error('no game frame');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  /** The game says ready (declaring `rewards`), the player taps Play, the run ends. */
  const playToOver = (rewards: string[] | null = ['continue'], over: Record<string, unknown> = {}) => {
    fromGame({ type: 'sap:ready', needsVerticalInput: false, ...(rewards ? { rewards } : {}) });
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    fromGame({ type: 'sap:over', score: 12, seconds: 4.5, ...over });
  };
  const offer = () => within(card).queryByTestId('continue-offer');
  const adActs = () => named(events.recent(), 'ad').map((e) => `${e.data.kind}:${e.data.act}`);
  const rewardsSent = () => posted.filter((m) => (m as { type?: string }).type === 'sap:reward');
  return { ...utils, card, posted, fromGame, playToOver, offer, adActs, rewardsSent, events, perf, ads };
}

describe('GameCard: the rewarded Continue (step 34)', () => {
  it('is offered only for a game that declared it, while the provider is ready, at a game over that can take it', () => {
    const declared = mount();
    expect(declared.offer()).toBeNull();
    declared.playToOver();
    expect(declared.card.getAttribute('data-phase')).toBe('over');
    expect(declared.offer()?.textContent).toBe(WATCH_TO_CONTINUE);
    expect(declared.adActs(), 'an offer is not an ad').toEqual([]);
    declared.unmount();

    const silent = mount();
    silent.playToOver(null);
    expect(silent.offer(), 'the game declared nothing').toBeNull();
    silent.unmount();

    const finished = mount();
    finished.playToOver(['continue'], { rewards: [] });
    expect(finished.offer(), 'this game over cannot take it (a finished run)').toBeNull();
    finished.unmount();

    const noAds = mount({ ads: createAds({ provider: noAdsProvider }) });
    noAds.playToOver();
    expect(noAds.offer(), 'no provider ready').toBeNull();
    noAds.unmount();

    const none = mount({ ads: null });
    none.playToOver();
    expect(none.offer(), 'no ads at all').toBeNull();
  });

  it('declined (Play again with the offer up): nothing changes, `declined` once, no reward sent', () => {
    const view = mount();
    view.playToOver();
    act(() => within(view.card).getByRole('button', { name: 'Play again' }).click());
    expect(view.adActs()).toEqual(['rewarded:declined']);
    expect(view.rewardsSent()).toEqual([]);
    expect(view.posted.at(-1)).toEqual({ type: 'sap:restart' });
    expect(view.card.getAttribute('data-phase')).toBe('playing');
    // The new run's game over offers it again (once per run).
    view.fromGame({ type: 'sap:over', score: 3, seconds: 2 });
    expect(view.offer()).not.toBeNull();
  });

  it('watched to the end: the reward reaches the game over the bridge and the run goes on; once per run, counted once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const view = mount();
    view.playToOver();
    expect(view.ads!.policy.state().completed).toBe(1);
    act(() => view.offer()!.click());
    const ad = within(view.card).getByTestId('ad-rewarded');
    expect(within(ad).getByTestId('house-ad').dataset.kind).toBe('rewarded');
    expect(view.card.querySelector('.card__chrome')?.hasAttribute('inert'), 'the result is under the ad').toBe(true);
    expect(document.activeElement).toBe(within(ad).getByTestId('ad-reward'));
    expect(view.adActs()).toEqual(['rewarded:shown']);
    expect(view.rewardsSent(), 'nothing before the end').toEqual([]);
    act(() => void vi.advanceTimersByTime(REWARDED_SECONDS * 1000));
    await act(async () => within(ad).getByTestId('ad-reward').click());
    expect(view.rewardsSent()).toEqual([{ type: 'sap:reward', reward: 'continue' }]);
    expect(view.adActs()).toEqual(['rewarded:shown', 'rewarded:completed', 'rewarded:granted']);
    expect(named(view.events.recent(), 'ad').every((e) => e.game === 'moon-hop')).toBe(true);
    expect(within(view.card).queryByTestId('ad-rewarded')).toBeNull();
    expect(view.card.getAttribute('data-phase')).toBe('playing');
    expect(view.perf.samples().filter((s) => s.metric === 'play-start'), 'the continued run is a play session of its own').toHaveLength(2);
    expect(view.ads!.policy.state().lastAdAt, 'a rewarded ad counts for the time cap').not.toBeNull();
    // The continued run ends: no second offer, and the policy counted the run once.
    view.fromGame({ type: 'sap:over', score: 30, seconds: 9, rewards: ['continue'] });
    expect(view.card.getAttribute('data-phase')).toBe('over');
    expect(view.offer()).toBeNull();
    expect(view.ads!.policy.state().completed).toBe(1);
    expect(within(view.card).getByTestId('over').textContent).toContain('30');
  });

  it('closed early: no reward, the result stays, the offer is spent', async () => {
    const view = mount();
    view.playToOver();
    act(() => view.offer()!.click());
    await act(async () => within(view.card).getByTestId('ad-close').click());
    expect(view.adActs()).toEqual(['rewarded:shown', 'rewarded:skipped']);
    expect(view.rewardsSent()).toEqual([]);
    expect(view.card.getAttribute('data-phase')).toBe('over');
    expect(within(view.card).getByTestId('over')).toBeDefined();
    expect(view.offer()).toBeNull();
  });
});
