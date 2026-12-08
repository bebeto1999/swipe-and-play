import { describe, expect, it, vi } from 'vitest';
import { AI_DEFAULT_MODEL, AI_LEFT_HEADER, AI_REQUEST_MAX_BYTES, ANTHROPIC_MESSAGES_URL, ANTHROPIC_VERSION, handleAiHealth, handleAiMessages } from './ai';
import type { Env } from './env';
import { OTHER, SUPABASE, USER, envWith, fakeSupabase, type FakeUser } from './testing';

const KEY = 'test-anthropic-key';
const ACCOUNT: FakeUser = { id: USER, band: 'teen' };
const GUEST: FakeUser = { id: OTHER, anonymous: true };
const START = 'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","type":"message","usage":{"input_tokens":2000,"cache_creation_input_tokens":0,"cache_read_input_tokens":10000,"output_tokens":1}}}\n\n';
const STREAM = `${START}event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"A frog."}}\n\nevent: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5000}}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n`;
/** What STREAM used, as the day counts it: 5,000 out, 2,000 in at 0.2, 10,000 cache reads at 0.01. */
const USED = 5500;
/** A stream cut before its usage (no message_delta). */
const CUT = `${START}event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"A fr"}}\n\n`;
const sse = (text: string) => () => new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } });
const body = (maxTokens = 64000, extra: Record<string, unknown> = {}, model = AI_DEFAULT_MODEL) =>
  JSON.stringify({ model, max_tokens: maxTokens, stream: true, messages: [{ role: 'user', content: 'A frog on lily pads.' }], ...extra });

/** Supabase (the fake) and Anthropic behind one fetch, as the function sees the network. */
function setup(options: { users?: FakeUser[]; env?: Partial<Env>; supabase?: Parameters<typeof fakeSupabase>[1]; anthropic?: () => Response | Promise<Response> } = {}) {
  const supabase = fakeSupabase(options.users ?? [ACCOUNT, GUEST], options.supabase);
  const sent: Array<{ headers: Headers; body: string }> = [];
  const anthropic = vi.fn(options.anthropic ?? (() => new Response(STREAM, { status: 200, headers: { 'content-type': 'text/event-stream', 'request-id': 'req_1' } })));
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === ANTHROPIC_MESSAGES_URL) {
      sent.push({ headers: new Headers(init?.headers), body: String(init?.body) });
      return anthropic();
    }
    return supabase.fetch(input, init);
  }) as typeof fetch;
  const env = envWith({ ANTHROPIC_API_KEY: KEY, ...options.env });
  const lines: string[] = [];
  const pending: Array<Promise<unknown>> = [];
  /** The settles handed to waitUntil, ended. */
  const settled = () => Promise.all(pending);
  const post = (text: string, init: { token?: string | null; headers?: Record<string, string>; method?: string } = {}) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', ...init.headers };
    if (init.token !== null) headers.authorization = `Bearer ${init.token ?? `token-${USER}`}`;
    const method = init.method ?? 'POST';
    return handleAiMessages(new Request('https://swipeandplay.pages.dev/api/ai/v1/messages', { method, headers, ...(method === 'GET' ? {} : { body: text }) }), env, { fetch: fetchImpl, log: (line) => lines.push(line), waitUntil: (promise) => void pending.push(promise) });
  };
  return { supabase, sent, anthropic, post, lines, env, settled };
}

const read = async (response: Response) => ({ status: response.status, body: (await response.json()) as Record<string, unknown> });

describe('GET /api/ai/health (the merge)', () => {
  it('says claude with the owner’s key, offline without it, and the model', async () => {
    const ask = async (env: Partial<Env>) => handleAiHealth(new Request('https://swipeandplay.pages.dev/api/ai/health'), envWith(env));
    expect(await read(await ask({ ANTHROPIC_API_KEY: KEY }))).toEqual({ status: 200, body: { ok: true, mode: 'claude', model: 'claude-opus-5-5' } });
    expect(await read(await ask({}))).toEqual({ status: 200, body: { ok: true, mode: 'offline', model: 'claude-opus-5-5' } });
    expect((await read(await ask({ AI_MODEL: 'claude-sonnet-5-5' }))).body.model).toBe('claude-sonnet-5-5');
    expect((await handleAiHealth(new Request('https://swipeandplay.pages.dev/api/ai/health', { method: 'POST' }), envWith())).status).toBe(405);
  });

  it('with an account’s session, x-ai-left: the tokens left today; none for no session, a guest or Supabase down', async () => {
    const supabase = fakeSupabase([ACCOUNT, GUEST]);
    const ask = (token: string | null, fetchImpl: typeof fetch = supabase.fetch) =>
      handleAiHealth(new Request('https://swipeandplay.pages.dev/api/ai/health', token ? { headers: { authorization: `Bearer ${token}` } } : {}), envWith({ ANTHROPIC_API_KEY: KEY }), { fetch: fetchImpl });
    supabase.aiTaken.set(USER, 100000);
    const mine = await ask(`token-${USER}`);
    expect(mine.status).toBe(200);
    expect(mine.headers.get(AI_LEFT_HEADER)).toBe('200000');
    for (const token of [null, `token-${OTHER}`, 'token-nobody']) expect((await ask(token)).headers.get(AI_LEFT_HEADER), String(token)).toBeNull();
    const down = await ask(`token-${USER}`, fakeSupabase([ACCOUNT], { down: true }).fetch);
    expect(down.status).toBe(200);
    expect(down.headers.get(AI_LEFT_HEADER)).toBeNull();
  });
});

describe('POST /api/ai/v1/messages (the merge: the thin pass-through)', () => {
  it('reserves max_tokens on the account’s day, sends the body unchanged with the key, streams Anthropic’s answer back, then settles to what it used', async () => {
    const { supabase, sent, post, lines, settled } = setup();
    const text = body(64000, { fallbacks: 'default' });
    const response = await post(text, { headers: { 'anthropic-beta': 'server-side-fallback-2026-07-01, fast-mode-2026-02-01' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    expect(response.headers.get('request-id')).toBe('req_1');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe(STREAM);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toBe(text);
    expect(sent[0]?.headers.get('x-api-key')).toBe(KEY);
    expect(sent[0]?.headers.get('anthropic-version')).toBe(ANTHROPIC_VERSION);
    expect(sent[0]?.headers.get('anthropic-beta')).toBe('server-side-fallback-2026-07-01');
    expect(sent[0]?.headers.get('authorization')).toBeNull();
    // x-ai-left counts the reservation; the settle gives back what the answer did not use.
    expect(response.headers.get(AI_LEFT_HEADER)).toBe(String(300000 - 64000));
    await settled();
    expect(supabase.aiTaken.get(USER)).toBe(USED);
    expect(supabase.aiTickets.size).toBe(0);
    // The take carries the player's own token and the service secret; the settle the secret and no session; never the key.
    const take = supabase.calls.find((c) => c.path === '/rest/v1/rpc/take_ai_tokens');
    expect(take?.authorization).toBe(`Bearer token-${USER}`);
    const settle = supabase.calls.find((c) => c.path === '/rest/v1/rpc/settle_ai_tokens');
    expect(settle?.authorization).toBeNull();
    expect(settle?.body).toMatchObject({ p_used: USED });
    expect(JSON.stringify(supabase.calls)).not.toContain(KEY);
    expect(lines).toEqual(['ai: 200 tokens=64000', `ai: settled used=${USED} of 64000`]);
  });

  it('the settle: an error answer or an unreachable Anthropic gives the whole reservation back; a stream cut before its usage keeps it', async () => {
    const overloaded = setup({ anthropic: () => new Response('{"type":"error","error":{"type":"overloaded_error"}}', { status: 529, headers: { 'content-type': 'application/json' } }) });
    expect((await overloaded.post(body())).status).toBe(529);
    await overloaded.settled();
    expect(overloaded.supabase.aiTaken.get(USER)).toBe(0);

    const down = setup({
      anthropic: () => {
        throw new TypeError('fetch failed');
      },
    });
    expect((await down.post(body())).status).toBe(502);
    await down.settled();
    expect(down.supabase.aiTaken.get(USER)).toBe(0);

    const cut = setup({ anthropic: sse(CUT) });
    const answer = await cut.post(body());
    expect(await answer.text()).toBe(CUT);
    await cut.settled();
    expect(cut.supabase.aiTaken.get(USER)).toBe(64000);
    expect(cut.supabase.aiTickets.size).toBe(1);
    expect(cut.lines).toContain('ai: unsettled tokens=64000');
  });

  it('an account’s requests open at once: over the limit, 429 busy and nothing is sent', async () => {
    const { post, sent } = setup({ supabase: { aiOpen: 0 } });
    expect(await read(await post(body()))).toMatchObject({ status: 429, body: { error: 'busy' } });
    expect(sent).toHaveLength(0);
  });

  it('without the owner’s key: 503 no-key before anything else (the studio’s offline writer)', async () => {
    const { sent, post, supabase } = setup({ env: { ANTHROPIC_API_KEY: '' } });
    expect(await read(await post(body()))).toMatchObject({ status: 503, body: { error: 'no-key' } });
    expect(sent).toHaveLength(0);
    expect(supabase.calls).toHaveLength(0);
  });

  it('only a signed-in account: no token, a forged one or a guest’s session is 401 session, and nothing is sent', async () => {
    const { sent, post } = setup();
    for (const token of [null, 'token-nobody', `token-${OTHER}`]) {
      expect(await read(await post(body(), { token })), String(token)).toMatchObject({ status: 401, body: { error: 'session', message: 'Sign in to make games with AI.' } });
    }
    expect(sent).toHaveLength(0);
  });

  it('a body that fails the checks is 400 request with the reason, before the session is even asked', async () => {
    const { sent, post, supabase } = setup();
    for (const [text, reason] of [
      [body(64000, {}, 'claude-fable-5-2'), /must start with the model/],
      [body(200000), /max_tokens must be 1 to 100000/],
      [body(1000, { metadata: { model: 'x' } }), /names "model" twice/],
      [body(1000, { speed: 'fast' }), /"speed"/],
      [body(1000, { tools: [{ type: 'web_search_20260209', name: 'web_search' }] }), /web_search_20260209/],
    ] as const) {
      const answer = await read(await post(text));
      expect(answer.status).toBe(400);
      expect(answer.body.error).toBe('request');
      expect(String(answer.body.message)).toMatch(reason);
    }
    expect(sent).toHaveLength(0);
    expect(supabase.calls).toHaveLength(0);
  });

  it('too big: 413 by the declared length or by the body', async () => {
    const { post, sent } = setup();
    expect((await post(body(), { headers: { 'content-length': String(AI_REQUEST_MAX_BYTES + 1) } })).status).toBe(413);
    expect((await post(body(1000, { system: 'x'.repeat(AI_REQUEST_MAX_BYTES) }))).status).toBe(413);
    expect(sent).toHaveLength(0);
  });

  it('the day’s allowance: an account’s share, then the whole app’s, each 429 limit with a sentence; nothing is sent', async () => {
    // Cut streams: nothing is settled, the reservations stay.
    const mine = setup({ supabase: { aiPerAccount: 100000 }, anthropic: sse(CUT) });
    expect((await mine.post(body(64000))).status).toBe(200);
    const over = await read(await mine.post(body(64000)));
    expect(over).toMatchObject({ status: 429, body: { error: 'limit' } });
    expect(String(over.body.message)).toMatch(/You have used today’s AI game making/);
    expect((await mine.post(body(64000))).headers.get(AI_LEFT_HEADER)).toBe('0');
    expect(mine.sent).toHaveLength(1);

    const app = setup({ supabase: { aiAll: 10000 } });
    const busy = await read(await app.post(body(16000)));
    expect(busy).toMatchObject({ status: 429, body: { error: 'limit' } });
    expect(String(busy.body.message)).toMatch(/done all it can for today/);
    expect((await app.post(body(16000))).headers.get(AI_LEFT_HEADER)).toBeNull();
    expect(app.sent).toHaveLength(0);
  });

  it('Anthropic’s own errors come back as they are; an unreachable Anthropic or Supabase is 502 unavailable', async () => {
    const overloaded = setup({ anthropic: () => new Response('{"type":"error","error":{"type":"overloaded_error"}}', { status: 529, headers: { 'content-type': 'application/json', 'retry-after': '30' } }) });
    const answer = await overloaded.post(body());
    expect(answer.status).toBe(529);
    expect(answer.headers.get('retry-after')).toBe('30');
    expect(await answer.text()).toContain('overloaded_error');

    const down = setup({
      anthropic: () => {
        throw new TypeError('fetch failed');
      },
    });
    expect(await read(await down.post(body()))).toMatchObject({ status: 502, body: { error: 'unavailable' } });

    const noSupabase = setup({ supabase: { down: true } });
    expect(await read(await noSupabase.post(body()))).toMatchObject({ status: 502, body: { error: 'unavailable' } });
    expect(noSupabase.sent).toHaveLength(0);
  });

  it('POST only; and without Supabase or the service secret it is not set up (503 not-configured)', async () => {
    const { post } = setup();
    expect((await post('', { method: 'GET' })).status).toBe(405);
    expect(await read(await setup({ env: { PHOTO_CHECK_SECRET: undefined } }).post(body()))).toMatchObject({ status: 503, body: { error: 'not-configured' } });
    expect(await read(await setup({ env: { SUPABASE_URL: undefined } }).post(body()))).toMatchObject({ status: 503, body: { error: 'not-configured' } });
    expect(SUPABASE).toMatch(/^https:/);
  });
});
