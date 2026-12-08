/**
 * The studio's Claude client (src/ai/claude.ts): it reads Anthropic's server-sent events through the
 * pass-through, checks answers against their schema, and turns failures into plain words.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { aiCharged, AiError, ask, chargeOf, errorFor, FALLBACK_BETA, serverSentEvents, setAiModel } from '@/ai/claude';
import { sseResponse, stubClaude } from './helpers/fake-claude';

const Out = z.object({ name: z.string(), n: z.number() });
const opts = { system: [{ text: 'Answer.' }], user: 'hi', schema: Out, effort: 'medium' as const, maxTokens: 1000 };

afterEach(() => { vi.unstubAllGlobals(); setAiModel('claude-opus-5-5'); });

describe('server-sent events', () => {
  it('splits a stream into events, whatever the chunks and line ends', async () => {
    const text = 'event: a\r\ndata: {"x":1}\r\n\r\nevent: b\ndata: line1\ndata: line2\n\n: a comment\n\ndata: last';
    const bytes = new TextEncoder().encode(text);
    const stream = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.slice(i, i + 3)); c.close(); } });
    const events: Array<{ event: string; data: string }> = [];
    for await (const e of serverSentEvents(stream)) events.push(e);
    expect(events).toEqual([{ event: 'a', data: '{"x":1}' }, { event: 'b', data: 'line1\nline2' }, { event: 'message', data: 'last' }]);
  });
});

describe('ask', () => {
  it('asks with a structured format and returns the parsed answer, with progress', async () => {
    const posted = stubClaude(() => ({ text: '{"name":"Fox","n":3}', thinking: true }));
    const stages: string[] = [];
    const out = await ask({ ...opts, onProgress: (p) => stages.push(p.stage) });
    expect(out).toEqual({ name: 'Fox', n: 3 });
    expect(posted).toHaveLength(1);
    const body = posted[0].body;
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.max_tokens).toBe(1000);
    expect(body.stream).toBe(true);
    expect((body.output_config as { format: { type: string } }).format.type).toBe('json_schema');
    expect(body.fallbacks).toBe('default');
    expect(posted[0].headers['anthropic-beta']).toBe(FALLBACK_BETA);
    expect(stages[0]).toBe('thinking');
  });

  it('uses the model the pass-through named', async () => {
    setAiModel('claude-sonnet-5-5');
    const posted = stubClaude(() => ({ text: '{"name":"a","n":1}' }));
    await ask(opts);
    expect(posted[0].body.model).toBe('claude-sonnet-5-5');
  });

  it('asks for plain JSON when structured is off, and reads it leniently', async () => {
    const posted = stubClaude(() => ({ text: 'Here: {"name":"Fox","n":"3"} done' }));
    const out = await ask({ ...opts, structured: false }) as unknown as Record<string, unknown>;
    // Not the schema's shape (n as text): the raw object comes back for the builder to repair.
    expect(out).toEqual({ name: 'Fox', n: '3' });
    const sys = (posted[0].body.system as Array<{ text: string }>).map((s) => s.text).join('\n');
    expect(sys).toMatch(/Reply with ONLY one JSON object/);
    expect((posted[0].body.output_config as Record<string, unknown>).format).toBeUndefined();
  });

  it('falls back to plain JSON when the API refuses the schema grammar', async () => {
    let n = 0;
    stubClaude(() => (++n === 1 ? { status: 400, error: { type: 'error', error: { type: 'invalid_request_error', message: 'The compiled grammar is too large' } } } : { text: '{"name":"B","n":2}' }));
    expect(await ask(opts)).toEqual({ name: 'B', n: 2 });
    expect(n).toBe(2);
  });

  it('asks again without the fallback beta when the API does not take it', async () => {
    const posted = stubClaude((body) => (body.fallbacks ? { status: 400, error: { type: 'error', error: { type: 'invalid_request_error', message: 'fallbacks: unknown field' } } } : { text: '{"name":"C","n":1}' }));
    expect(await ask(opts)).toEqual({ name: 'C', n: 1 });
    expect(posted).toHaveLength(2);
    expect(posted[1].headers['anthropic-beta']).toBeUndefined();
  });

  it('says so when the AI declines, runs out of room, or answers nothing usable', async () => {
    stubClaude(() => ({ text: '', stop: 'refusal' }));
    await expect(ask(opts)).rejects.toMatchObject({ kind: 'refused' });
    stubClaude(() => ({ text: '{"name":', stop: 'max_tokens' }));
    await expect(ask(opts)).rejects.toMatchObject({ kind: 'too-long' });
    stubClaude(() => ({ text: 'not json' }));
    await expect(ask(opts)).rejects.toThrow(/no usable answer/);
    stubClaude(() => ({ text: 'not json' }));
    await expect(ask({ ...opts, structured: false })).rejects.toThrow(/could not be read/);
  });

  it('maps the pass-through\'s answers to plain words', async () => {
    stubClaude(() => ({ status: 503, error: { error: 'No ANTHROPIC_API_KEY set.', mode: 'offline' } }));
    await expect(ask(opts)).rejects.toMatchObject({ kind: 'offline' });
    stubClaude(() => ({ status: 429, error: { error: 'Today\'s AI quota is used up.' } }));
    await expect(ask(opts)).rejects.toMatchObject({ kind: 'quota', message: 'Today\'s AI quota is used up.' });
    expect(errorFor(529, '')).toMatchObject({ kind: 'quota' });
    // Swipe & Play's refusals: { error: code, message: words for the screen }.
    expect(errorFor(401, '{"error":"session","message":"Sign in to use the AI."}')).toMatchObject({ kind: 'signin', message: 'Sign in to use the AI.' });
    expect(errorFor(429, '{"error":"limit","message":"Your AI for today is used up."}')).toMatchObject({ kind: 'quota', message: 'Your AI for today is used up.' });
    expect(errorFor(502, '{"error":"unavailable","message":"The AI could not be reached."}')).toMatchObject({ kind: 'network' });
    expect(errorFor(503, '{"error":"not-configured","message":"The AI is not set up yet."}')).toMatchObject({ kind: 'offline' });
    expect(errorFor(413, '{"error":"too-big","message":"Too big."}')).toMatchObject({ kind: 'server', message: 'Too big.' });
    // Anthropic's own 401 (a key it does not accept) is no sign-in matter.
    expect(errorFor(401, '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}')).toMatchObject({ kind: 'server' });
    expect(errorFor(500, '{"type":"error","error":{"type":"api_error","message":"boom"}}').message).toMatch(/problem \(500\): boom/);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(ask(opts)).rejects.toMatchObject({ kind: 'network' });
  });

  it('settles an answer the way Swipe & Play does, and keeps the refusal code', async () => {
    expect(chargeOf({ output_tokens: 1000, input_tokens: 5000, cache_creation_input_tokens: 10000, cache_read_input_tokens: 30000 })).toBe(1000 + 1000 + 4000 + 300);
    const before = aiCharged();
    stubClaude(() => ({ text: '{"name":"Fox","n":3}' }));
    await ask(opts);
    // The fake answer: 10 in, 5 out.
    expect(aiCharged() - before).toBe(Math.ceil(5 + 0.2 * 10));
    expect(errorFor(429, '{"error":"busy","message":"Your AI requests are all still running."}')).toMatchObject({ kind: 'quota', code: 'busy' });
  });

  it('turns an error event in the stream into an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      const body = 'event: message_start\ndata: {"type":"message_start","message":{"usage":{}}}\n\nevent: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n';
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }));
    const e = await ask(opts).catch((x) => x);
    expect(e).toBeInstanceOf(AiError);
    expect(e.kind).toBe('quota');
  });

  it('reads a stream however it is cut', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseResponse({ text: '{"name":"Ünïcode ✓","n":7}' }, 1)));
    expect(await ask(opts)).toEqual({ name: 'Ünïcode ✓', n: 7 });
  });
});
