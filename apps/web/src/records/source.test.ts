import { afterEach, describe, expect, it, vi } from 'vitest';
import { RECORD_PATH } from '@sap/shared';
import { postRecordClaim, readRecord, rememberRecord, resetAppRecords, seededRecords, type RecordSource } from './source';

// v2.0 step 23: the record seam's own parts: the claim through the records function (the session's token, the answers read),
// the shared one-a-minute read, and the lint's seed.

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => resetAppRecords());

describe('postRecordClaim', () => {
  it('posts {game, score, run} with the bearer token and reads the record it kept', async () => {
    const fetchImpl = vi.fn(async () => answer(200, { verdict: 'record', record: { game: 'dune-dash', score: 1340, handle: 'robin_r', house: false, mine: true } }));
    const run = { seed: 0, ticks: 10, log: [] };
    const result = await postRecordClaim({ account: async () => true, token: async () => 'tok', fetch: fetchImpl as unknown as typeof fetch }, 'dune-dash', 1340, run);
    expect(result).toEqual({ ok: true, record: { game: 'dune-dash', score: 1340, holder: { handle: 'robin_r', house: false }, mine: true } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RECORD_PATH);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(String(init.body))).toEqual({ game: 'dune-dash', score: 1340, run });
  });

  it('a guest sends nothing; a refusal reads its word; 401, 413 and 422 read as words; anything else rejects', async () => {
    const fetchImpl = vi.fn();
    expect(await postRecordClaim({ account: async () => false, token: async () => 'tok', fetch: fetchImpl as unknown as typeof fetch }, 'g', 1, {})).toEqual({ ok: false, reason: 'account' });
    expect(fetchImpl).not.toHaveBeenCalled();
    const with_ = (response: Response) => ({ account: async () => true, token: async () => 'tok', fetch: (async () => response) as unknown as typeof fetch });
    expect(await postRecordClaim(with_(answer(200, { verdict: 'refused', reason: 'replay' })), 'g', 1, {})).toEqual({ ok: false, reason: 'replay' });
    expect(await postRecordClaim(with_(answer(401, { error: 'session' })), 'g', 1, {})).toEqual({ ok: false, reason: 'account' });
    expect(await postRecordClaim(with_(answer(413, { error: 'too-big' })), 'g', 1, {})).toEqual({ ok: false, reason: 'run' });
    expect(await postRecordClaim(with_(answer(422, { error: 'fields' })), 'g', 1, {})).toEqual({ ok: false, reason: 'run' });
    await expect(postRecordClaim(with_(answer(503, { error: 'unavailable' })), 'g', 1, {})).rejects.toThrow('503');
  });
});

describe('readRecord', () => {
  it('reads a game once a minute, shared; a claim’s record replaces it', async () => {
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

  it('the lint’s seed: @sam’s 1,300 on every game, or the viewer’s own 1,340; a guest', async () => {
    expect((await seededRecords('seed').records(['a'])).get('a')).toEqual({ game: 'a', score: 1300, holder: { handle: 'sam', house: false }, mine: false });
    expect((await seededRecords('mine').records(['a'])).get('a')?.mine).toBe(true);
    expect(await seededRecords('seed').account()).toBe(false);
  });
});
