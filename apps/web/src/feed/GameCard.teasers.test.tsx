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
import { forgetRunsForTests, lastRun, teaserSeenStore, TeasersContext, USE_FOR_TEASER, type TeaserActions } from '../teasers/teaserState';
import type { TeasersSource } from '../teasers/teaserSource';
import { GameCard } from './GameCard';

// Part 2, "Teasers", on the feed card in jsdom (GameCard.moments.test's pattern): a run of the creator's OWN game is kept
// and its result offers "Use for my teaser"; anyone else's game offers nothing and keeps nothing for a teaser.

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

function actionsFor(handle: string, games?: readonly string[]): TeaserActions {
  return {
    source: { home: vi.fn(), status: vi.fn(), post: vi.fn(), remove: vi.fn() } as unknown as TeasersSource,
    account: () => ({ handle, adult: true, ...(games ? { games } : {}) }),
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

describe('GameCard: Use for my teaser (Part 2)', () => {
  it('keeps a run of one’s own game, offers it for a teaser (the coral action alone), and opens the maker with it', async () => {
    const actions = actionsFor('robin_r');
    const { card, sent, play, answerClip } = mount(actions);
    await play(900);
    expect(sent[0], 'the frame keeps the run').toEqual({ type: 'sap:keep', on: true });
    await answerClip();
    const offer = await within(card).findByTestId('use-for-teaser');
    expect(offer.textContent).toBe(USE_FOR_TEASER);
    expect(offer.classList.contains('btn--primary')).toBe(true);
    expect(within(card).queryByTestId('share-run'), 'no moments here').toBeNull();
    expect(lastRun('dune-dash')?.ms, 'the maker’s "My last run"').toBe(14_000);
    act(() => offer.click());
    expect(actions.make).toHaveBeenCalledWith({ game: 'dune-dash', clip: expect.objectContaining({ ms: 14_000 }) });
  });

  it('another creator’s game: no offer, nothing kept for a teaser', async () => {
    const { card, sent, play } = mount(actionsFor('someone_else'));
    await play(900);
    expect(sent.some((message) => message.type === 'sap:keep' && message.on === true)).toBe(false);
    expect(sent.some((message) => message.type === 'sap:clip')).toBe(false);
    expect(within(card).queryByTestId('use-for-teaser')).toBeNull();
    expect(lastRun('dune-dash')).toBeNull();
  });

  it('a game it may tease (a house game for an account the owner allowed): kept and offered like its own', async () => {
    const actions = actionsFor('bebeto', ['dune-dash']);
    const { card, sent, play, answerClip } = mount(actions);
    await play(900);
    expect(sent[0], 'the frame keeps the run').toEqual({ type: 'sap:keep', on: true });
    await answerClip();
    expect((await within(card).findByTestId('use-for-teaser')).textContent).toBe(USE_FOR_TEASER);
    expect(lastRun('dune-dash')?.ms).toBe(14_000);
  });

  it('a list without this game: no offer', async () => {
    const { card, sent, play } = mount(actionsFor('bebeto', ['another-game']));
    await play(900);
    expect(sent.some((message) => message.type === 'sap:keep' && message.on === true)).toBe(false);
    expect(within(card).queryByTestId('use-for-teaser')).toBeNull();
  });
});
