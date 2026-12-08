/**
 * A stand-in for the /api/ai pass-through in tests: answers POST <base>/v1/messages with Anthropic's
 * server-sent events, after checking the body the way the real pass-through does.
 */
import { vi } from 'vitest';
import { checkMessagesBody } from '../../server/ai-pass.mjs';
import { aiModel } from '@/ai/claude';

export interface FakeAnswer { text?: string; stop?: string; thinking?: boolean; status?: number; error?: unknown; /** Swipe & Play's x-ai-left header. */ left?: string }
export interface Posted { url: string; body: Record<string, unknown>; raw: string; headers: Record<string, string> }

/** The events of one streamed answer, cut into small chunks (events and lines split across reads). */
export function sseResponse(a: FakeAnswer, chunk = 7): Response {
  const ev = (type: string, data: unknown) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  const text = a.text ?? '';
  const parts = [
    ev('message_start', { type: 'message_start', message: { model: aiModel(), usage: { input_tokens: 10, cache_read_input_tokens: 0 } } }),
    ...(a.thinking ? [ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } })] : []),
    ev('ping', { type: 'ping' }),
    ...[0, 1, 2].map((i) => ev('content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: text.slice(Math.floor((i * text.length) / 3), Math.floor(((i + 1) * text.length) / 3)) } })),
    ev('message_delta', { type: 'message_delta', delta: { stop_reason: a.stop ?? 'end_turn' }, usage: { output_tokens: 5 } }),
    ev('message_stop', { type: 'message_stop' }),
  ].join('');
  const bytes = new TextEncoder().encode(parts);
  const stream = new ReadableStream<Uint8Array>({
    start(c) { for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.slice(i, i + chunk)); c.close(); },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream', ...(a.left !== undefined ? { 'x-ai-left': a.left } : {}) } });
}

/** Stubs fetch with a fake pass-through; answer() gets each request body and says what Claude replies. */
export function stubClaude(answer: (body: Record<string, unknown>, posted: Posted) => FakeAnswer): Posted[] {
  const posted: Posted[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!String(url).endsWith('/v1/messages')) return new Response('{}', { status: 404 });
    const raw = String(init?.body ?? '');
    const bad = checkMessagesBody(raw, { model: aiModel() });
    if (bad) return new Response(JSON.stringify({ error: bad }), { status: 400 });
    const body = JSON.parse(raw) as Record<string, unknown>;
    const p: Posted = { url: String(url), body, raw, headers: Object.fromEntries(new Headers(init?.headers).entries()) };
    posted.push(p);
    const a = answer(body, p);
    if (a.status) return new Response(JSON.stringify(a.error ?? { type: 'error', error: { type: 'api_error', message: 'fake' } }), { status: a.status, headers: a.left !== undefined ? { 'x-ai-left': a.left } : {} });
    return sseResponse(a);
  }));
  return posted;
}

/** The text of the system blocks of a posted body. */
export const systemText = (body: Record<string, unknown>) => (body.system as Array<{ text: string }>).map((s) => s.text).join('\n');
