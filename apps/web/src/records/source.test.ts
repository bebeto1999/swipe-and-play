import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClaimBestArgs } from '@sap/shared';
import { appRecords, readRecord, rememberRecord, resetAppRecords, seededRecords, sendRecordClaim, type RecordClaimOptions, type RecordSource } from './source';

// The best-score seam's own parts (global best scores, 2026-12-08): the claim through the claim_best RPC (the player's own
// session, the device's events sent first, the answers read), the shared one-a-minute read, the lint's seed and the dev
// stand-ins.

afterEach(() => {
  resetAppRecords();
  delete window.__sapRecords;
  delete window.__sapRecordClaim;
  delete window.__sapRecordReport;
});

const options = (rpc: (args: ClaimBestArgs) => Promise<unknown>, more: Partial<RecordClaimOptions> = {}): RecordClaimOptions => ({ account: async () => true, rpc, ...more });

describe('sendRecordClaim', () => {
  it('sends the events first, then {p_game, p_score, p_seconds} to claim_best, and reads the best it kept', async () => {
    const order: string[] = [];
    const rpc = vi.fn(async (args: ClaimBestArgs) => {
      order.push('claim');
      return { verdict: 'best', best: { game: args.p_game, score: args.p_score, handle: 'robin_r', house: false, mine: true } };
    });
    const flush = vi.fn(async () => void order.push('flush'));
    const result = await sendRecordClaim(options(rpc, { flush }), 'dune-dash', 1340, 42.5);
    expect(result).toEqual({ ok: true, record: { game: 'dune-dash', score: 1340, holder: { handle: 'robin_r', house: false }, mine: true } });
    expect(rpc).toHaveBeenCalledWith({ p_game: 'dune-dash', p_score: 1340, p_seconds: 42.5 });
    expect(order, 'the run’s play-start is on the server before the claim').toEqual(['flush', 'claim']);
  });

  it('a guest sends nothing; held and every refusal read as words; seconds that do not read go as 0', async () => {
    const rpc = vi.fn();
    expect(await sendRecordClaim({ account: async () => false, rpc }, 'g', 1, 10)).toEqual({ ok: false, reason: 'account' });
    expect(rpc).not.toHaveBeenCalled();
    expect(await sendRecordClaim(options(async () => ({ verdict: 'held' })), 'g', 1, 10)).toEqual({ ok: false, reason: 'held' });
    for (const reason of ['account', 'limit', 'gate', 'no-run', 'too-short', 'not-better'] as const) {
      expect(await sendRecordClaim(options(async () => ({ verdict: 'refused', reason })), 'g', 1, 10)).toEqual({ ok: false, reason });
    }
    const seen: ClaimBestArgs[] = [];
    await sendRecordClaim(options(async (args) => (seen.push(args), { verdict: 'held' })), 'g', 1, Number.NaN);
    await sendRecordClaim(options(async (args) => (seen.push(args), { verdict: 'held' })), 'g', 1, -4);
    expect(seen.map((a) => a.p_seconds)).toEqual([0, 0]);
  });

  it('a failed flush still claims; a failed call, an answer that does not read and no answer in time reject (the result says not kept)', async () => {
    const answer = { verdict: 'refused', reason: 'no-run' };
    expect(await sendRecordClaim(options(async () => answer, { flush: async () => Promise.reject(new Error('offline')) }), 'g', 1, 10)).toEqual({ ok: false, reason: 'no-run' });
    await expect(sendRecordClaim(options(async () => Promise.reject(new Error('function claim_best does not exist'))), 'g', 1, 10)).rejects.toThrow('claim_best');
    await expect(sendRecordClaim(options(async () => ({ verdict: 'refused', reason: 'replay' })), 'g', 1, 10)).rejects.toThrow('something else');
    await expect(sendRecordClaim(options(async () => ({ verdict: 'record', record: { game: 'g', score: 5 } })), 'g', 1, 10)).rejects.toThrow('something else');
    let fire: () => void = () => {};
    const late = sendRecordClaim(options(() => new Promise(() => {}), { timeoutMs: 5, setTimer: (run) => (fire = run), clearTimer: () => {} }), 'g', 1, 10);
    await Promise.resolve();
    await Promise.resolve();
    fire();
    await expect(late).rejects.toThrow('in time');
  });
});

describe('readRecord', () => {
  it('reads a game once a minute, shared; a claim’s best replaces it', async () => {
    const source: RecordSource = { records: vi.fn(async () => new Map([['g', { game: 'g', score: 5, holder: null, mine: false }]])), account: async () => false, claim: async () => ({ ok: false, reason: 'account' }) };
    expect(await readRecord(source, 'g', 1000)).toEqual({ game: 'g', score: 5, holder: null, mine: false });
    expect(await readRecord(source, 'g', 30_000)).toEqual({ game: 'g', score: 5, holder: null, mine: false });
    expect(source.records).toHaveBeenCalledTimes(1);
    rememberRecord({ game: 'g', score: 9, holder: null, mine: true }, 40_000);
    expect((await readRecord(source, 'g', 41_000))?.score).toBe(9);
    expect(await readRecord(source, 'other', 41_000)).toBeNull();
    await readRecord(source, 'g', 200_000);
    expect(source.records).toHaveBeenCalledTimes(3);
  });

  it('a read that fails shows no tag and is not asked again for a minute (before the migration, offline)', async () => {
    const source: RecordSource = { records: vi.fn(async () => Promise.reject(new Error('function records_for does not exist'))), account: async () => false, claim: async () => ({ ok: false, reason: 'account' }) };
    expect(await readRecord(source, 'g', 1000)).toBeNull();
    expect(await readRecord(source, 'g', 2000)).toBeNull();
    expect(source.records).toHaveBeenCalledTimes(1);
  });

  it('the lint’s seed: @sam’s 1,300 on every game, or the viewer’s own 1,340; a guest; beaten keeps the claim', async () => {
    expect((await seededRecords('seed').records(['a'])).get('a')).toEqual({ game: 'a', score: 1300, holder: { handle: 'sam', house: false }, mine: false });
    expect((await seededRecords('mine').records(['a'])).get('a')?.mine).toBe(true);
    expect(await seededRecords('seed').account()).toBe(false);
    expect(await seededRecords('beaten').claim('a', 1340, 58)).toEqual({ ok: true, record: { game: 'a', score: 1340, holder: { handle: null, house: false }, mine: true } });
  });
});

describe('appRecords: the dev stand-ins', () => {
  it('reads through __sapRecords and claims through the __sapRecordClaim RPC stand-in (an account); without it, a guest', async () => {
    window.__sapRecords = { records: async (ids) => new Map(ids.map((game) => [game, { game, score: 1300, holder: { handle: 'sam', house: false }, mine: false }])) };
    const guest = appRecords();
    expect(guest).not.toBeNull();
    expect((await guest?.records(['dune-dash']))?.get('dune-dash')?.score).toBe(1300);
    expect(await guest?.account()).toBe(false);
    expect(await guest?.claim('dune-dash', 1340, 20)).toEqual({ ok: false, reason: 'account' });
    resetAppRecords();
    const calls: ClaimBestArgs[] = [];
    window.__sapRecordClaim = (args) => {
      calls.push(args);
      return { verdict: 'best', best: { game: args.p_game, score: args.p_score, handle: null, house: false, mine: true } };
    };
    const account = appRecords();
    expect(await account?.account()).toBe(true);
    expect(await account?.claim('dune-dash', 1340, 20)).toEqual({ ok: true, record: { game: 'dune-dash', score: 1340, holder: { handle: null, house: false }, mine: true } });
    expect(calls).toEqual([{ p_game: 'dune-dash', p_score: 1340, p_seconds: 20 }]);
  });

  it('reports through the __sapRecordReport stand-in; without it, or with an answer that does not read, the report fails', async () => {
    window.__sapRecords = { records: async () => new Map() };
    window.__sapRecordClaim = () => ({ verdict: 'held' });
    const source = appRecords();
    await expect(source?.report?.('dune-dash')).rejects.toThrow('stand-in');
    const asked: unknown[] = [];
    window.__sapRecordReport = (args) => (asked.push(args), 'reported');
    expect(await source?.report?.('dune-dash')).toBe('reported');
    expect(asked).toEqual([{ p_game: 'dune-dash' }]);
    window.__sapRecordReport = () => 'verified';
    await expect(source?.report?.('dune-dash')).rejects.toThrow('something else');
  });
});
