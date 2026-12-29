import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord, RecordClaimAnswer } from '@sap/shared';
import { resetAppRecords, seededWeek, type RecordSource } from './source';
import { useCardRecord } from './useCardRecord';
import { appWaitingRuns } from './waitingRuns';

// The hook on a bad connection (2026-12-28): a claim that did not get through, a best that could not be read, answers that
// come late. The card's own words over it are GameCard.records.test.tsx's.

const GAME = 'dune-dash';
const best = (score: number | null, mine = false): GameRecord => ({ game: GAME, score, holder: score === null || mine ? null : { handle: 'sam', house: false }, mine });
const keptAs = (score: number): RecordClaimAnswer => ({ ok: true, record: best(score, true) });

/** A source whose best, reads and claims the test drives. */
function sourceOf(start: GameRecord | null, options: { account?: boolean } = {}) {
  const server = { best: start, down: false };
  const source = {
    records: vi.fn(async (): Promise<Map<string, GameRecord>> => {
      if (server.down) throw new Error('offline');
      return new Map(server.best ? [[GAME, server.best]] : []);
    }),
    account: vi.fn(async () => options.account ?? true),
    claim: vi.fn(async (_game: string, score: number, _seconds: number): Promise<RecordClaimAnswer> => keptAs(score)),
  } satisfies RecordSource;
  return { source, server };
}

const mount = (source: RecordSource) => renderHook(() => useCardRecord(GAME, source, true));
const online = () => act(() => void window.dispatchEvent(new Event('online')));
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

beforeEach(() => resetAppRecords());
afterEach(() => vi.useRealTimers());

describe('a best score beaten on a bad connection', () => {
  it('the claim that failed waits on the device and goes again when the internet is back', async () => {
    const { source } = sourceOf(best(100));
    source.claim.mockRejectedValueOnce(new Error('Failed to fetch'));
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(100));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'fell', claim: 'waiting' }));
    expect(appWaitingRuns().list()).toMatchObject([{ game: GAME, score: 500, seconds: 60 }]);
    online();
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'fell', score: 500, claim: 'kept' }));
    expect(source.claim.mock.calls).toEqual([[GAME, 500, 60], [GAME, 500, 60]]);
    expect(result.current.record).toMatchObject({ score: 500, mine: true });
    expect(appWaitingRuns().list(), 'nothing waits any more').toEqual([]);
  });

  it('an answer lost on the way: the run is on the board already, so it reads as kept and is not claimed twice', async () => {
    const { source, server } = sourceOf(best(100));
    source.claim.mockImplementationOnce(async () => {
      server.best = best(500, true); // it arrived; nobody heard
      throw new Error('Failed to fetch');
    });
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(100));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ claim: 'waiting' }));
    online();
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'fell', claim: 'kept' }));
    expect(source.claim).toHaveBeenCalledTimes(1);
  });

  it('the same when the try that got through ends between the read and the next claim ("not better", beaten by itself)', async () => {
    const { source, server } = sourceOf(best(100));
    source.claim.mockRejectedValueOnce(new Error('Failed to fetch')).mockImplementationOnce(async () => {
      server.best = best(500, true);
      return { ok: false, reason: 'not-better' };
    });
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(100));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ claim: 'waiting' }));
    online();
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'fell', claim: 'kept' }));
  });

  it('a lesser run on show is answered by the better one that waits', async () => {
    const { source } = sourceOf(best(100));
    source.claim.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(100));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ claim: 'waiting' }));
    act(() => result.current.onOver(450, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ score: 450, claim: 'waiting' }));
    online();
    await waitFor(() => expect(result.current.outcome).toEqual({ kind: 'stands', record: best(500, true), score: 450 }));
    expect(source.claim.mock.calls.map((call) => call[1])).toEqual([500, 450, 500]);
  });

  it('a run for the week’s board waits the same way', async () => {
    const { source } = sourceOf({ ...best(1300), week: seededWeek() });
    source.claim.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true, record: null, week: seededWeek(1200) });
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(1300));
    act(() => result.current.onOver(1200, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'stands', week: 'waiting' }));
    online();
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'stands', week: 'kept' }));
    expect(result.current.record?.week?.mine).toEqual({ place: 2, score: 1200 });
  });
});

describe('a best that could not be read as the card opened', () => {
  it('is read again as the run ends, and the run is claimed', async () => {
    const { source } = sourceOf(best(100));
    source.records.mockRejectedValueOnce(new Error('offline'));
    const { result } = mount(source);
    await waitFor(() => expect(source.records).toHaveBeenCalledTimes(1));
    await settle();
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'fell', score: 500, claim: 'kept' }));
    expect(source.claim).toHaveBeenCalledTimes(1);
  });

  it('still on its way as the run ends (a very slow line): the run is not judged as if there were no best', async () => {
    const { source } = sourceOf(best(100));
    source.records.mockImplementationOnce(() => new Promise<Map<string, GameRecord>>(() => {}));
    const { result } = mount(source);
    await waitFor(() => expect(source.records).toHaveBeenCalledTimes(1));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'fell', score: 500, claim: 'kept' }));
    expect(source.claim).toHaveBeenCalledTimes(1);
  });

  it('is read again when a run starts and when the internet is back, so the target shows', async () => {
    const { source } = sourceOf(best(100));
    source.records.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    const { result } = mount(source);
    await waitFor(() => expect(source.records).toHaveBeenCalledTimes(1));
    await settle();
    act(() => result.current.reset());
    await waitFor(() => expect(source.records).toHaveBeenCalledTimes(2));
    await settle();
    expect(result.current.record).toBeNull();
    online();
    await waitFor(() => expect(result.current.record?.score).toBe(100));
  });

  it('offline to the end: the run waits, and is claimed once the server can be asked, only if it takes something', async () => {
    const { source, server } = sourceOf(best(100));
    server.down = true;
    const { result } = mount(source);
    await waitFor(() => expect(source.records).toHaveBeenCalledTimes(1));
    await settle();
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(appWaitingRuns().list()).toHaveLength(1));
    expect(result.current.outcome, 'nothing is known, so nothing is said').toBeNull();
    server.down = false;
    online();
    await waitFor(() => expect(result.current.record).toMatchObject({ score: 500, mine: true }));
    expect(source.claim).toHaveBeenCalledTimes(1);
  });

  it('a game under the gate is no failure: no claim, and no further read within the minute', async () => {
    const { source } = sourceOf(null);
    const { result } = mount(source);
    await waitFor(() => expect(source.records).toHaveBeenCalledTimes(1));
    await settle();
    act(() => result.current.reset());
    act(() => result.current.onOver(500, 60));
    online();
    await settle();
    expect(result.current.outcome).toBeNull();
    expect(source.records).toHaveBeenCalledTimes(1);
    expect(source.claim).not.toHaveBeenCalled();
    expect(appWaitingRuns().list()).toEqual([]);
  });
});

describe('a late answer', () => {
  it('about one run is never written over the result of the next; the best it brings is known all the same', async () => {
    const { source } = sourceOf(best(100));
    let answer: (value: RecordClaimAnswer) => void = () => {};
    source.claim.mockImplementationOnce(() => new Promise<RecordClaimAnswer>((resolve) => (answer = resolve)));
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(100));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'fell', claim: 'sending' }));
    act(() => result.current.reset());
    act(() => result.current.onOver(3, 2));
    expect(result.current.outcome).toMatchObject({ kind: 'stands', score: 3 });
    await act(async () => answer(keptAs(500)));
    expect(result.current.outcome).toMatchObject({ kind: 'stands', score: 3 });
    expect(result.current.record).toMatchObject({ score: 500, mine: true });
  });

  it('nor over a run on its way', async () => {
    const { source } = sourceOf(best(100));
    let fail: (reason: Error) => void = () => {};
    source.claim.mockImplementationOnce(() => new Promise<RecordClaimAnswer>((_, reject) => (fail = reject)));
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(100));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ claim: 'sending' }));
    act(() => result.current.reset());
    await act(async () => fail(new Error('offline')));
    expect(result.current.outcome, 'the next run is being played').toBeNull();
  });
});

describe('a guest’s run over the best', () => {
  it('is kept for the sign-in its line asks for; nothing is sent meanwhile', async () => {
    const { source } = sourceOf(best(100), { account: false });
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.score).toBe(100));
    act(() => result.current.onOver(500, 60));
    await waitFor(() => expect(result.current.outcome).toMatchObject({ kind: 'guest', score: 500 }));
    expect(appWaitingRuns().list()).toMatchObject([{ game: GAME, score: 500, seconds: 60 }]);
    online();
    await settle();
    expect(source.claim).not.toHaveBeenCalled();
    expect(appWaitingRuns().list(), 'still there').toHaveLength(1);
  });
});

describe('a card that stayed open over the end of a week (2026-12-28)', () => {
  it('reads the new week when the player is back, and the first run of it goes on its board', async () => {
    const { source, server } = sourceOf({ ...best(1300), week: { week: '2026-12-21', top: [{ place: 1, score: 1250, handle: 'kim', mine: false }], mine: { place: 2, score: 900 } } });
    const { result } = mount(source);
    await waitFor(() => expect(result.current.record?.week?.week).toBe('2026-12-21'));
    // Ten hours later it is Monday: nobody has played this week yet.
    server.best = { ...best(1300), week: { week: '2026-12-28', top: [], mine: null } };
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 36_000_000);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(result.current.record?.week).toEqual({ week: '2026-12-28', top: [], mine: null }));
    act(() => result.current.onOver(200, 60));
    await waitFor(() => expect(source.claim).toHaveBeenCalledWith(GAME, 200, 60));
    vi.restoreAllMocks();
  });
});
