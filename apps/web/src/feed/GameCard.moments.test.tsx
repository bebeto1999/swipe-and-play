import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { resetAppRecords, type RecordSource } from '../records/source';
import { testTracker } from '../test/events';
import { MOMENT_CONSENT_KEY } from '../moments/MomentComposer';
import { keepSlowed, resetKeepSlowForTests } from '../moments/keepClip';
import type { MomentStatusView, MomentUpload, MomentsSource } from '../moments/momentSource';
import { MomentsContext, type MomentAccount } from '../moments/offer';
import { GameCard } from './GameCard';

// Part 6, "Share my run", on the feed card in jsdom (the GameCard.records pattern: the game side is spoken for with
// MessageEvents whose `source` is the frame's window). The moments source is a fake; the claim's truth is the SQL's
// (supabase/tests/moments.sql), the upload's checks apps/api's (moments.test.ts).

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' };
const SAM: GameRecord = { game: 'dune-dash', score: 1300, holder: { handle: 'sam', house: false }, mine: false };
// An EBML header whose DocType says webm, as a recorder writes it.
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02]);

function records(): RecordSource {
  return {
    records: vi.fn(async (ids: readonly string[]) => new Map(ids.includes(SAM.game) ? [[SAM.game, SAM]] : [])),
    account: async () => true,
    claim: async (game, score) => ({ ok: true, record: { game, score, holder: { handle: 'robin_r', house: false }, mine: true } }),
  };
}

function moments(claim: MomentStatusView['claim'] = { kind: 'record', caption: "beat @sam's record on Dune Dash" }) {
  const posted: MomentUpload[] = [];
  const asked: Array<[string | undefined, number | undefined]> = [];
  const source: MomentsSource = {
    status: vi.fn(async (game?: string, score?: number) => {
      asked.push([game, score]);
      return { today: 0, limit: 3, claim, recent: [] };
    }),
    post: vi.fn(async (upload: MomentUpload) => {
      posted.push(upload);
      return { ok: true as const, id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', status: 'queued' as const, caption: claim?.caption ?? '' };
    }),
    remove: vi.fn(async () => true),
    like: vi.fn(async () => null),
    share: vi.fn(async () => null),
    player: vi.fn(async () => []),
  };
  return { source, posted, asked };
}

function mount(account: MomentAccount | null, source: MomentsSource) {
  let t = 1_763_600_000_000;
  const perf = createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } });
  const events = testTracker({ now: () => t });
  render(
    <MomentsContext.Provider value={{ source, account: () => account }}>
      <GameCard
        entry={ENTRY}
        gamesOrigin={GAMES}
        previewEnv={{ reducedMotion: false, saveData: false }}
        perf={perf}
        events={events}
        history={createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t })}
        challenges={createChallengesStore({ storage: null, owner: () => 'guest-1', now: () => t })}
        reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })}
        share={{ writeText: async () => undefined }}
        social={null}
        records={records()}
      />
    </MomentsContext.Provider>,
  );
  const card = screen.getByTestId('game-card');
  const win = document.querySelector('iframe')?.contentWindow;
  const sent: Array<{ type: string; id?: number; on?: boolean }> = [];
  if (win) vi.spyOn(win, 'postMessage').mockImplementation(((message: { type: string }) => void ((message as { type: string }).type === 'sap:wake' || sent.push(message))) as typeof win.postMessage);
  const fromGame = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  const start = async () => {
    // The game's best is read once the card is on screen (@sam's 1,300 to beat).
    await within(card).findByTestId('record-tag-button');
    fromGame({ type: 'sap:ready', needsVerticalInput: false });
    act(() => within(card).getByRole('button', { name: 'Play' }).click());
  };
  const over = async (score: number) => {
    t += 3000;
    fromGame({ type: 'sap:over', score, seconds: 12 });
    await act(async () => {
      await Promise.resolve();
    });
  };
  // The frame's answer to the card's `sap:clip`.
  const answerClip = async () => {
    const request = sent.find((message) => message.type === 'sap:clip');
    expect(request, 'the card asked for the clip at the game over').toBeTruthy();
    fromGame({ type: 'sap:clip', id: request!.id, clip: new Blob([WEBM, new Uint8Array(3000)], { type: 'video/webm' }), ms: 14_000, width: 480, height: 854, sound: true });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  return { card, sent, start, over, answerClip, fromGame };
}

beforeEach(() => {
  resetAppRecords();
  resetKeepSlowForTests();
  localStorage.removeItem(MOMENT_CONSENT_KEY);
  // A device that can keep clips (jsdom has neither).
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

describe('GameCard: Share my run (part 6)', () => {
  it('keeps the run, takes the clip at the game over, and offers Share my run after a new record; Post sends the gameplay', async () => {
    const { source, posted, asked } = moments();
    const { card, sent, start, over, answerClip } = mount({ handle: 'robin_r', adult: true }, source);
    await start();
    expect(sent, 'keep on right after ready, before any mode (the recorder starts with the run of play)').toEqual([{ type: 'sap:keep', on: true }, { type: 'sap:mode', mode: 'preview' }, { type: 'sap:mode', mode: 'play' }]);
    await over(1400);
    await answerClip();
    const offer = await within(card).findByTestId('share-run');
    expect(asked).toEqual([['dune-dash', 1400]]);
    expect(offer.textContent).toBe('Share my run');
    act(() => offer.click());
    const composer = screen.getByTestId('moment-composer');
    expect(within(composer).getByTestId('moment-caption').textContent).toBe("@robin_r beat @sam's record on Dune Dash");
    expect(within(composer).getByTestId('moment-react').textContent).toContain('Add my reaction');
    await act(async () => within(composer).getByTestId('moment-post').click());
    await waitFor(() => expect(within(composer).getByTestId('moment-checking').textContent).toContain('Checking your moment…'));
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ game: 'dune-dash', score: 1400, kind: 'record', clipMs: 14_000 });
    expect(posted[0]!.face, 'no reaction recorded: gameplay only').toBeUndefined();
    expect(within(card).getByTestId('moment-sent').textContent).toBe('Checking your moment…');
  });

  it('the sheet closed while it is sent: "Checking your moment…" once it is in, and never under a later run’s result', async () => {
    const { source } = moments();
    const arrive: Array<() => void> = [];
    source.post = vi.fn(() => new Promise<Awaited<ReturnType<MomentsSource['post']>>>((resolve) => arrive.push(() => resolve({ ok: true, id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', status: 'queued', caption: '' }))));
    const { card, sent, start, over, answerClip } = mount({ handle: 'robin_r', adult: true }, source);
    const shareAndClose = async () => {
      act(() => within(card).getByTestId('share-run').click());
      await act(async () => screen.getByTestId('moment-post').click());
      act(() => within(screen.getByTestId('moment-composer')).getByRole('button', { name: 'Close' }).click());
      expect(screen.queryByTestId('moment-composer')).toBeNull();
      expect(within(card).queryByTestId('moment-sent')).toBeNull();
    };
    await start();
    await over(1400);
    await answerClip();
    await shareAndClose();
    await act(async () => arrive[0]!());
    expect(within(card).getByTestId('moment-sent').textContent).toBe('Checking your moment…');
    const again = async (score: number) => {
      act(() => within(card).getByRole('button', { name: 'Play again' }).click());
      sent.length = 0;
      await over(score);
      await answerClip();
    };
    await again(1500);
    await shareAndClose();
    await again(1600);
    await act(async () => arrive[1]!());
    expect(within(card).queryByTestId('moment-sent'), 'this run was not shared').toBeNull();
    expect(within(card).getByTestId('share-run')).toBeTruthy();
  });

  it('under 16: the composer draws no reaction controls at all', async () => {
    const { source } = moments();
    const { card, start, over, answerClip } = mount({ handle: 'kid_k', adult: false }, source);
    await start();
    await over(1400);
    await answerClip();
    act(() => within(card).getByTestId('share-run').click());
    const composer = screen.getByTestId('moment-composer');
    expect(within(composer).queryByTestId('moment-react')).toBeNull();
    expect(within(composer).queryByText(/reaction|face|voice/i)).toBeNull();
    expect(within(composer).getByTestId('moment-post')).toBeTruthy();
  });

  it('a guest: the frame keeps nothing, and nothing is offered', async () => {
    const { source } = moments();
    const { card, sent, start, over } = mount(null, source);
    await start();
    await over(1400);
    expect(sent.some((message) => message.type === 'sap:keep' || message.type === 'sap:clip')).toBe(false);
    expect(within(card).queryByTestId('share-run')).toBeNull();
    expect(source.status).not.toHaveBeenCalled();
  });

  it('the adaptive stop: the frame says the game ran too slowly; keeping goes off for the session, that run gets no offer', async () => {
    const { source } = moments();
    const { card, sent, start, over, fromGame } = mount({ handle: 'robin_r', adult: true }, source);
    await start();
    fromGame({ type: 'sap:event', name: 'keep-slow' });
    expect(keepSlowed()).toBe(true);
    expect(sent.at(-1)).toEqual({ type: 'sap:keep', on: false });
    await over(1400);
    expect(sent.some((message) => message.type === 'sap:clip')).toBe(false);
    expect(within(card).queryByTestId('share-run')).toBeNull();
    expect(source.status).not.toHaveBeenCalled();
  });

  it('no offer when the server says the claim is not true (or not fresh)', async () => {
    const { source, asked } = moments(null);
    const { card, start, over, answerClip } = mount({ handle: 'robin_r', adult: true }, source);
    await start();
    await over(1400);
    await answerClip();
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(within(card).queryByTestId('share-run')).toBeNull();
  });
});
