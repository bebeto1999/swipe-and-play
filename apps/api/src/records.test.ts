import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { RECORD_REQUEST_MAX_BYTES } from '@sap/shared';
import type { Deck } from '@sap/deck';
import { Demo, record, type Replay } from '@sap/runtime';
import { handleRecordClaim, recordDeck } from './records';
import { SECRET, SUPABASE, USER, envWith } from './testing';

/**
 * v2.0 step 23: `POST /api/records` against a small Supabase fake (Auth, `open_record_claim`, `close_record_claim`, following
 * the SQL's answers). The runs are real: recorded on the runtime by the demo thumb from the same definitions the fake hands
 * back as the games table's, so the function's replay is the one that runs in production.
 */
const read = (path: string): Record<string, unknown> => JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')) as Record<string, unknown>;
const RUN_HOP = read('../../../packages/deck/fixtures/run-hop.json');
const DUNE_DASH = read('../../web/public/catalog/dune-dash.json');

/** A finished run of `definition` as the game origin plays it (its deck, its own seed), with its score. */
function finished(definition: unknown): { run: Replay; score: number } {
  const deck = recordDeck(definition) as Deck;
  const demo = new Demo(3);
  const { replay, result } = record(deck, deck.seed ?? 0, 20_000, (sim, tick, queue) => demo.tick(sim, tick, queue));
  if (result.state !== 'over') throw new Error('the demo run did not end');
  return { run: JSON.parse(JSON.stringify(replay)) as Replay, score: result.score };
}

interface FakeOptions {
  anonymous?: boolean;
  definition?: unknown;
  open?: { code: string; message: string };
  close?: unknown;
  down?: boolean;
}

function fakeSupabase(options: FakeOptions = {}) {
  const calls: Array<{ fn: string; body: Record<string, unknown> }> = [];
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (options.down) throw new TypeError('fetch failed');
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const headers = new Headers(init?.headers);
    if (url.origin !== SUPABASE || headers.get('apikey') !== 'publishable-key') return answer(401, {});
    if (headers.get('authorization') !== `Bearer token-${USER}`) return answer(401, { message: 'invalid JWT' });
    if (url.pathname === '/auth/v1/user') return answer(200, { id: USER, is_anonymous: options.anonymous === true });
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const fn = url.pathname.replace('/rest/v1/rpc/', '');
    calls.push({ fn, body });
    if (body.p_secret !== SECRET) return answer(400, { code: '42501', message: 'only the records function' });
    if (fn === 'open_record_claim') {
      if (options.open) return answer(400, options.open);
      return answer(200, { id: 7, game: body.p_game, definition: options.definition ?? RUN_HOP, record: 3 });
    }
    if (fn === 'close_record_claim') {
      if (body.p_verdict !== 'verified') return answer(200, { verdict: body.p_verdict });
      return answer(200, options.close ?? { verdict: 'record', record: { game: 'run-hop', score: 4, handle: 'robin_r', house: false, mine: true } });
    }
    return answer(404, {});
  });
  return { fetch: fetchImpl as unknown as typeof fetch, calls };
}

function claimRequest(fields: unknown, options: { token?: string | null; method?: string; raw?: string; length?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.token !== null) headers.authorization = `Bearer ${options.token ?? `token-${USER}`}`;
  if (options.length) headers['content-length'] = options.length;
  const method = options.method ?? 'POST';
  return new Request('https://swipeandplay.pages.dev/api/records', { method, headers, ...(method === 'GET' ? {} : { body: options.raw ?? JSON.stringify(fields) }) });
}

const send = async (fields: unknown, fake: ReturnType<typeof fakeSupabase>, options: Parameters<typeof claimRequest>[1] = {}) => {
  const lines: string[] = [];
  const response = await handleRecordClaim(claimRequest(fields, options), envWith(), { fetch: fake.fetch, log: (line) => lines.push(line) });
  return { status: response.status, body: (await response.json()) as Record<string, unknown>, lines };
};

describe('POST /api/records', () => {
  const hop = finished(RUN_HOP);

  it('a run that replays to its score is the record: kept with its run and its seconds', async () => {
    const fake = fakeSupabase();
    const { status, body, lines } = await send({ game: 'run-hop', score: hop.score, run: hop.run }, fake);
    expect(status).toBe(200);
    expect(body).toEqual({ verdict: 'record', record: { game: 'run-hop', score: 4, handle: 'robin_r', house: false, mine: true } });
    expect(fake.calls.map((c) => c.fn)).toEqual(['open_record_claim', 'close_record_claim']);
    expect(fake.calls[0]?.body).toMatchObject({ p_game: 'run-hop', p_score: hop.score });
    expect(fake.calls[1]?.body).toMatchObject({ p_id: 7, p_verdict: 'verified', p_reason: null, p_run: hop.run, p_seconds: Math.round((hop.run.ticks / 60) * 10) / 10 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^record run-hop: record \d+ after \d+ ticks, replayed in \d+ ms$/);
    expect(lines[0]).not.toContain(USER);
  });

  it('a score its replay does not reach, or an edited log, is refused as replay; a run that is not one as run', async () => {
    let fake = fakeSupabase();
    let answer = await send({ game: 'run-hop', score: hop.score + 100, run: hop.run }, fake);
    expect(answer.body).toEqual({ verdict: 'refused', reason: 'replay' });
    expect(fake.calls[1]?.body).toMatchObject({ p_verdict: 'refused', p_reason: 'replay', p_run: null });
    fake = fakeSupabase();
    answer = await send({ game: 'run-hop', score: hop.score, run: { ...hop.run, log: [] } }, fake);
    expect(answer.body).toEqual({ verdict: 'refused', reason: 'replay' });
    fake = fakeSupabase();
    answer = await send({ game: 'run-hop', score: hop.score, run: { ...hop.run, seed: 99 } }, fake);
    expect(answer.body).toEqual({ verdict: 'refused', reason: 'run' });
    expect(fake.calls[1]?.body).toMatchObject({ p_verdict: 'refused', p_reason: 'run' });
  });

  it('a v1 catalog game is replayed on its converted deck, as the game origin plays it', async () => {
    const dune = finished(DUNE_DASH);
    const fake = fakeSupabase({ definition: DUNE_DASH, close: { verdict: 'record', record: { game: 'dune-dash', score: dune.score, handle: null, house: false, mine: true } } });
    const { body } = await send({ game: 'dune-dash', score: dune.score, run: dune.run }, fake);
    expect(body).toEqual({ verdict: 'record', record: { game: 'dune-dash', score: dune.score, handle: null, house: false, mine: true } });
  });

  it('no deck to replay on (a third-party build) keeps no record', async () => {
    let fake = fakeSupabase({ definition: { id: 'pop-parade', source: 'submitted' } });
    expect((await send({ game: 'pop-parade', score: 3, run: hop.run }, fake)).body).toEqual({ verdict: 'refused', reason: 'game' });
    expect(fake.calls[1]?.body).toMatchObject({ p_verdict: 'refused', p_reason: 'game' });
  });

  it('the SQL’s refusals in their words; a guest is not asked; a race lost reads beaten', async () => {
    const cases: Array<[{ code: string; message: string }, string]> = [
      [{ code: '22023', message: 'record: game' }, 'game'],
      [{ code: '22023', message: 'record: not-a-record' }, 'not-a-record'],
      [{ code: '42501', message: 'record: account' }, 'account'],
      [{ code: '23514', message: 'record limit: at most 20 record claims a day per player' }, 'limit'],
    ];
    for (const [open, reason] of cases) {
      const fake = fakeSupabase({ open });
      const { body } = await send({ game: 'run-hop', score: hop.score, run: hop.run }, fake);
      expect(body, reason).toEqual({ verdict: 'refused', reason });
      expect(fake.calls.map((c) => c.fn)).toEqual(['open_record_claim']);
    }
    const guest = fakeSupabase({ anonymous: true });
    expect((await send({ game: 'run-hop', score: hop.score, run: hop.run }, guest)).body).toEqual({ verdict: 'refused', reason: 'account' });
    expect(guest.calls).toEqual([]);
    const late = fakeSupabase({ close: { verdict: 'beaten' } });
    expect((await send({ game: 'run-hop', score: hop.score, run: hop.run }, late)).body).toEqual({ verdict: 'refused', reason: 'beaten' });
  });

  it('the request: POST only, a session, at most the size, the fields; Supabase out of reach is 503', async () => {
    const fake = fakeSupabase();
    expect((await send({}, fake, { method: 'GET' })).status).toBe(405);
    expect((await send({ game: 'run-hop', score: 1, run: hop.run }, fake, { token: null })).status).toBe(401);
    expect((await send({ game: 'run-hop', score: 1, run: hop.run }, fake, { token: 'someone-else' })).status).toBe(401);
    expect((await send({}, fake, { length: String(RECORD_REQUEST_MAX_BYTES + 1) })).status).toBe(413);
    expect((await send({}, fake, { raw: 'x'.repeat(RECORD_REQUEST_MAX_BYTES + 1) })).status).toBe(413);
    for (const fields of [{ game: 'Not An Id', score: 1, run: hop.run }, { game: 'run-hop', score: 'lots', run: hop.run }, { game: 'run-hop', score: 1 }, null]) {
      expect((await send(fields, fake)).status, JSON.stringify(fields)).toBe(422);
    }
    expect((await send({ game: 'run-hop', score: 1, run: hop.run }, fake, { raw: '{' })).status).toBe(422);
    expect((await send({ game: 'run-hop', score: hop.score, run: hop.run }, fakeSupabase({ down: true }))).status).toBe(503);
    const bare = await handleRecordClaim(claimRequest({ game: 'run-hop', score: 1, run: hop.run }), envWith({ PHOTO_CHECK_SECRET: undefined }), { fetch: fake.fetch });
    expect(bare.status).toBe(503);
  });
});
