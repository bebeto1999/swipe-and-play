import { describe, expect, it, vi } from 'vitest';
import type { GameRecord, RecordClaimAnswer } from '@sap/shared';
import type { RecordSource } from './source';
import { WAITING_RUN_MS, createWaitingRuns, waitingRunsKey, type WaitingRun } from './waitingRuns';

const T = Date.UTC(2026, 11, 28, 12, 0, 0);

function setup() {
  const map = new Map<string, string>();
  const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
  const phone = { owner: 'acct-1', now: T };
  const make = () => createWaitingRuns({ storage, owner: () => phone.owner, now: () => phone.now });
  const bests = new Map<string, GameRecord>();
  const source = {
    records: vi.fn(async (ids: readonly string[]) => new Map([...bests].filter(([game]) => ids.includes(game)))),
    account: vi.fn(async () => true),
    claim: vi.fn(async (game: string, score: number): Promise<RecordClaimAnswer> => ({ ok: true, record: { game, score, holder: null, mine: true } })),
  } satisfies RecordSource;
  const open = (game: string, score: number | null = null) => bests.set(game, { game, score, holder: null, mine: false });
  const run = (game: string, score: number, at = T): WaitingRun => ({ game, score, seconds: 30, at });
  return { map, storage, phone, make, source, open, run, bests };
}

describe('the runs that wait to be claimed', () => {
  it('a run is on the device before its claim leaves, so the next page sends it if this one is closed; it goes with the answer', async () => {
    const { map, make, source, open, run } = setup();
    open('g', 10);
    let answer: (value: RecordClaimAnswer) => void = () => {};
    source.claim.mockImplementationOnce(() => new Promise<RecordClaimAnswer>((resolve) => (answer = resolve)));
    const runs = make();
    const claimed = runs.claim(source, run('g', 50));
    expect(make().list(), 'what another page finds').toEqual([run('g', 50)]);
    expect(await runs.send(source), 'it is on its way: not sent twice').toBe(false);
    expect(source.claim).toHaveBeenCalledTimes(1);
    answer({ ok: false, reason: 'held' });
    expect(await claimed).toEqual({ ok: false, reason: 'held' });
    expect(map.has(waitingRunsKey('acct-1'))).toBe(false);
  });

  it('keeps the better of two runs on a game, and none longer than the server can look back', async () => {
    const { phone, make, source, open, run } = setup();
    open('g', 10);
    const runs = make();
    runs.keep(run('g', 50));
    runs.keep(run('g', 40, T + 1));
    expect(runs.list()).toEqual([run('g', 50)]);
    runs.keep(run('g', 60, T + 2));
    expect(runs.list()).toEqual([run('g', 60, T + 2)]);
    phone.now = T + 2 + WAITING_RUN_MS;
    expect(runs.list()).toEqual([]);
    expect(await runs.send(source)).toBe(true);
    expect(source.claim).not.toHaveBeenCalled();
  });

  it('asks the boards first: what takes nothing any more is not claimed; the server has the last word on the rest', async () => {
    const { make, source, open, run } = setup();
    open('taken', 100);
    open('new', null);
    const runs = make();
    for (const one of [run('taken', 90), run('gone', 90), run('new', 5)]) runs.keep(one);
    source.claim.mockResolvedValueOnce({ ok: false, reason: 'no-run' });
    const heard: string[] = [];
    runs.subscribe((one, answer) => heard.push(`${one.game}: ${answer.ok ? 'kept' : answer.reason}`));
    expect(await runs.send(source)).toBe(true);
    expect(heard).toEqual(['taken: not-better', 'gone: gate', 'new: no-run']);
    expect(source.claim.mock.calls).toEqual([['new', 5, 30]]);
  });

  it('stays until it is answered: the line down, or the server without the account yet', async () => {
    const { make, source, open, run } = setup();
    open('g', 10);
    const runs = make();
    runs.keep(run('g', 50));
    source.records.mockRejectedValueOnce(new Error('offline'));
    expect(await runs.send(source)).toBe(false);
    source.claim.mockResolvedValueOnce({ ok: false, reason: 'account' });
    expect(await runs.send(source)).toBe(false);
    expect(runs.list()).toHaveLength(1);
    expect(await runs.send(source)).toBe(true);
  });

  it('a guest’s is never sent; it goes to the account Google is linked to, and to no other', async () => {
    const { map, phone, make, source, open, run } = setup();
    open('g', 10);
    phone.owner = 'guest-1';
    const runs = make();
    runs.keep(run('g', 50));
    source.account.mockResolvedValueOnce(false);
    expect(await runs.send(source)).toBe(false);
    expect(source.claim).not.toHaveBeenCalled();
    phone.owner = 'acct-1';
    runs.adopt('guest-1');
    expect(runs.list()).toEqual([run('g', 50)]);
    expect(map.has(waitingRunsKey('guest-1'))).toBe(false);
    runs.drop('acct-1');
    expect(runs.list()).toEqual([]);
  });

  it('reads only what is well formed (the server checks the rest, as for any claim)', () => {
    const { storage, make, run } = setup();
    storage.setItem(waitingRunsKey('acct-1'), JSON.stringify({ v: 1, runs: [run('g', 50), { game: 'g2', score: 'lots', seconds: 1, at: T }, { game: '../x', score: 1, seconds: 1, at: T }, null] }));
    expect(make().list()).toEqual([run('g', 50)]);
    storage.setItem(waitingRunsKey('acct-1'), 'not json');
    expect(make().list()).toEqual([]);
  });

  it('where storage refuses, it lives as long as the page', async () => {
    const { source, open, run } = setup();
    open('g', 10);
    const refuses = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
    const runs = createWaitingRuns({ storage: refuses, owner: () => 'acct-1', now: () => T });
    runs.keep(run('g', 50));
    expect(runs.list()).toHaveLength(1);
    expect(await runs.send(source)).toBe(true);
    expect(runs.list()).toEqual([]);
  });
});
