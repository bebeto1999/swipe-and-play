import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { resetAppRecords, type RecordSource } from '../records/source';
import { testTracker } from '../test/events';
import { resetKeepSlowForTests } from '../moments/keepClip';
import { forgetRunsForTests, lastRun, newestRun, SHARE_TO_STORY, teaserSeenStore, TeasersContext, type TeaserAccount, type TeaserActions } from '../teasers/teaserState';
import type { TeasersSource } from '../teasers/teaserSource';
import { GameCard } from './GameCard';

// Stories (docs/stories.md, 2026-12-11; it was "Use for my teaser", on one's own games only), on the feed card in jsdom
// (GameCard.moments.test's pattern): a run of ANY game is kept, with its game's title, and its result offers "Share to my
// story" to every signed-in account with a handle; a guest, and an account the server said cannot post, get nothing.

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'robin_r', creatorHandle: 'robin_r', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' };
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02]);

function records(): RecordSource {
  return {
    // @sam's 5,000 stands: the runs here beat nothing (so no moment would be offered either).
    records: vi.fn(async (ids: readonly string[]) => new Map(ids.includes('dune-dash') ? [['dune-dash', { game: 'dune-dash', score: 5000, holder: { handle: 'sam', house: false }, mine: false }]] : [])),
    account: async () => true,
    claim: async (game, score) => ({ ok: true, record: { game, score, holder: { handle: 'robin_r', house: false }, mine: true } }),
  };
}

function actionsFor(account: TeaserAccount | null): TeaserActions {
  return {
    source: { home: vi.fn(), status: vi.fn(), post: vi.fn(), remove: vi.fn() } as unknown as TeasersSource,
    account: () => account,
    make: vi.fn(),
    view: vi.fn(),
    seen: teaserSeenStore(null),
    version: 0,
  };
}

function mount(actions: TeaserActions, entry: CatalogEntry = ENTRY) {
  let t = 1_763_600_000_000;
  const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
  render(
    <TeasersContext.Provider value={actions}>
      <GameCard
        entry={entry}
        gamesOrigin={GAMES}
        previewEnv={{ reducedMotion: false, saveData: false }}
        perf={perf}
        events={testTracker({ now: () => t })}
        history={createHistoryStore({ storage: null, owner: () => 'acct-1', now: () => t })}
        challenges={createChallengesStore({ storage: null, owner: () => 'acct-1', now: () => t })}
        reactions={createReactionsStore({ storage: null, owner: () => 'acct-1' })}
        share={{ writeText: async () => undefined }}
        social={null}
        records={records()}
      />
    </TeasersContext.Provider>,
  );
  const card = screen.getByTestId('game-card');
  const win = document.querySelector('iframe')?.contentWindow;
  const sent: Array<{ type: string; id?: number; on?: boolean }> = [];
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(((message: { type: string }) => void sent.push(message)) as typeof win.postMessage);
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  const play = async (score: number) => {
    await within(card).findByTestId('record-tag-button');
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
    t += 3000;
    fromGame({ type: 'sap:over', score, seconds: 12 });
    await act(async () => {
      await Promise.resolve();
    });
  };
  const answerClip = async () => {
    const request = sent.find((message) => message.type === 'sap:clip');
    expect(request, 'the card asked for the clip at the game over').toBeTruthy();
    fromGame({ type: 'sap:clip', id: request!.id, clip: new Blob([WEBM, new Uint8Array(3000)], { type: 'video/webm' }), ms: 14_000, width: 480, height: 854, sound: true });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  return { card, sent, play, answerClip };
}

beforeEach(() => {
  window.localStorage.removeItem('sap:share-tip');
  resetAppRecords();
  resetKeepSlowForTests();
  forgetRunsForTests();
  vi.stubGlobal('MediaRecorder', class {});
  Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', { value: () => null, configurable: true });
  if (!URL.createObjectURL) Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:test', configurable: true });
  if (!URL.revokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', { value: () => undefined, configurable: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (HTMLCanvasElement.prototype as { captureStream?: unknown }).captureStream;
});

describe('GameCard: Share to my story (stories)', () => {
  it('keeps a run of one’s own game, offers it for a story (the coral action alone), and opens the maker with it', async () => {
    const actions = actionsFor({ handle: 'robin_r', adult: true });
    const { card, sent, play, answerClip } = mount(actions);
    await play(900);
    expect(sent[0], 'the frame keeps the run').toEqual({ type: 'sap:keep', on: true });
    await answerClip();
    const offer = await within(card).findByTestId('share-to-story');
    expect(offer.textContent).toBe(SHARE_TO_STORY);
    // The tip, over the first run this device can share, and never again (2026-12-27).
    expect(within(card).getByTestId('share-tip').textContent).toBe('Your last 14 seconds are ready. Tap “Share to my story” to post them.');
    expect(window.localStorage.getItem('sap:share-tip')).toBe('1');
    expect(offer.textContent).toBe('Share to my story');
    expect(offer.classList.contains('btn--primary')).toBe(true);
    expect(within(card).queryByTestId('share-run'), 'no moments here').toBeNull();
    expect(lastRun('dune-dash')?.ms, 'the maker’s "My last run"').toBe(14_000);
    act(() => offer.click());
    expect(actions.make).toHaveBeenCalledWith({ game: 'dune-dash', title: 'Dune Dash', clip: expect.objectContaining({ ms: 14_000 }) });
  });

  it('SOMEONE ELSE’S game: kept with its title and offered just the same, to an account with no game of its own', async () => {
    const actions = actionsFor({ handle: 'someone_else', adult: false, can: true });
    const { card, sent, play, answerClip } = mount(actions);
    await play(900);
    expect(sent[0], 'the frame keeps the run').toEqual({ type: 'sap:keep', on: true });
    await answerClip();
    const offer = await within(card).findByTestId('share-to-story');
    expect(offer.textContent).toBe('Share to my story');
    expect(newestRun()).toMatchObject({ game: 'dune-dash', title: 'Dune Dash' });
    act(() => offer.click());
    expect(actions.make).toHaveBeenCalledWith({ game: 'dune-dash', title: 'Dune Dash', clip: expect.objectContaining({ ms: 14_000 }) });
    expect(within(card).queryByTestId('use-for-teaser'), 'the offer of before is gone').toBeNull();
  });

  it('an account the server said cannot post (held, under 13): no offer, nothing kept', async () => {
    const { card, sent, play } = mount(actionsFor({ handle: 'held_one', adult: true, can: false }));
    await play(900);
    expect(sent.some((message) => message.type === 'sap:keep' && message.on === true)).toBe(false);
    expect(sent.some((message) => message.type === 'sap:clip')).toBe(false);
    expect(within(card).queryByTestId('share-to-story')).toBeNull();
    expect(newestRun()).toBeNull();
  });

  it('a guest (no account with a handle): no offer, nothing kept', async () => {
    const { card, sent, play } = mount(actionsFor(null));
    await play(900);
    expect(sent.some((message) => message.type === 'sap:keep' && message.on === true)).toBe(false);
    expect(within(card).queryByTestId('share-to-story')).toBeNull();
    expect(newestRun()).toBeNull();
  });
});
