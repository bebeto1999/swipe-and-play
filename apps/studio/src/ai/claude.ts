/**
 * The studio's line to Claude. Every AI request goes through a thin pass-through at /api/ai
 * (server/ai-server.mjs on this computer; a Pages Function in Swipe & Play), which adds the key,
 * counts the account's quota and streams Anthropic's answer back untouched. The studio builds the
 * Messages request, reads the server-sent events and checks the answer against its schema.
 *
 * The contract with the pass-through (it never parses the body; see server/ai-pass.mjs):
 *   GET  /api/ai/health        { ok, mode: 'claude' | 'offline', model }
 *   POST /api/ai/v1/messages   a Messages API request that starts exactly with
 *                              {"model":"<the model /health named>","max_tokens":<n>,"stream":true,
 *                              and names none of those keys again; an anthropic-beta header only
 *                              from the pass-through's short list
 *   refusals are { error: <code>, message } (see errorFor): only 503 hands over to the offline writer;
 *   anything else is Anthropic's own status and answer
 *   in Swipe & Play: Authorization: Bearer <the account's access token> (setAiSession), and the
 *   answer's x-ai-left header says how many tokens the account has left today (noteTokensLeft)
 */
import { t as tr, told } from '@sap/shared/i18n';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { stageOf } from './prompts';

export const DEFAULT_MODEL = 'claude-opus-5-5';
/** Server-side fallback: when Opus declines a harmless game idea, another model finishes the request. */
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

let base = (import.meta.env?.VITE_AI_ENDPOINT as string | undefined) ?? '/api/ai';
let model = DEFAULT_MODEL;

/** Where the pass-through is (tests and the live check point it at a server of their own). */
export function setAiBase(url: string): void { base = url.replace(/\/+$/, ''); }
export function aiBase(): string { return base; }
/** The model the pass-through runs, as /health names it: requests must name exactly that one. */
export function setAiModel(m: string | null | undefined): void { if (m) model = m; }
export function aiModel(): string { return model; }

/**
 * The signed-in account's access token, for Swipe & Play's /api/ai (sent as Authorization: Bearer).
 * The host app sets it; the studio on its own sends none (the local pass-through needs no session).
 */
type TokenSource = () => string | null | undefined | Promise<string | null | undefined>;
let tokenSource: TokenSource | null = null;
export function setAiSession(source: TokenSource | null): void { tokenSource = source; }
/** Headers for an /api/ai request: the session's bearer token when there is one. */
export async function aiAuthHeaders(): Promise<Record<string, string>> {
  const t = tokenSource ? await Promise.resolve(tokenSource()).catch(() => null) : null;
  return t ? { authorization: `Bearer ${t}` } : {};
}

/**
 * x-ai-left: the account's AI tokens left today (UTC). Swipe & Play reserves each request's max_tokens
 * when it starts (it must fit in what is left) and settles it to what the answer really used when the
 * stream ends (chargeOf). An answer's header still counts its own reservation; /health gives the
 * settled figure. "0" on the account's own 429; none from the local pass-through.
 */
let leftListener: ((n: number) => void) | null = null;
export function whenTokensLeft(fn: ((n: number) => void) | null): void { leftListener = fn; }
/** What Swipe & Play settles an answer at: output + 0.2 input + 0.4 cache writes + 0.01 cache reads (Opus's price ratios). */
export function chargeOf(usage: Record<string, number | undefined>): number {
  return Math.ceil((usage.output_tokens ?? 0) + 0.2 * (usage.input_tokens ?? 0) + 0.4 * (usage.cache_creation_input_tokens ?? 0) + 0.01 * (usage.cache_read_input_tokens ?? 0));
}
let charged = 0;
/** The tokens this studio's finished answers have been charged since it loaded (a build's cost is the difference). */
export function aiCharged(): number { return charged; }

export function noteTokensLeft(headers: Headers): number | null {
  const v = headers.get('x-ai-left');
  if (v === null || !/^\d+$/.test(v.trim())) return null;
  const n = Number(v);
  leftListener?.(n);
  return n;
}

/** offline: no key here (the offline writer steps in); signin: the account's session ran out. */
export type AiErrorKind = 'offline' | 'signin' | 'quota' | 'refused' | 'server' | 'network' | 'too-long';
export class AiError extends Error {
  /** code: the pass-through's refusal code (limit, busy, session, ...), when it gave one. */
  constructor(message: string, public kind: AiErrorKind = 'server', public status = 0, public code = '') { super(message); }
}

/** How far a streamed answer is: thinking, or the section of the JSON being written; characters so far. */
export interface AiProgress { stage: string; chars: number; seconds: number }

export interface SystemPart { text: string; /** Cache it (the long capability sheet). */ cache?: boolean }
export type UserContent = string | Array<Record<string, unknown>>;

export interface AskOptions<T> {
  system: SystemPart[];
  user: UserContent;
  schema: z.ZodType<T>;
  effort: 'low' | 'medium' | 'high';
  maxTokens: number;
  /**
   * false: ask for the JSON as plain text, described by the schema, and read it leniently (the game
   * plan's schema compiles to a grammar the API refuses as too large; the plan builder repairs small
   * slips). A structured request the API refuses for its grammar falls back the same way.
   */
  structured?: boolean;
  onProgress?: (p: AiProgress) => void;
  signal?: AbortSignal;
}

/** The request body, with model, max_tokens and stream first (the pass-through checks that prefix). */
export function messagesBody(o: { maxTokens: number; system: SystemPart[]; user: UserContent; effort: string; format?: { type: string; schema: unknown }; fallback?: boolean }): string {
  const body: Record<string, unknown> = {
    model, max_tokens: o.maxTokens, stream: true,
    system: o.system.map((s) => ({ type: 'text', text: s.text, ...(s.cache ? { cache_control: { type: 'ephemeral' } } : {}) })),
    messages: [{ role: 'user', content: o.user }],
    output_config: { effort: o.effort, ...(o.format ? { format: o.format } : {}) },
  };
  if (o.fallback) body.fallbacks = 'default';
  return JSON.stringify(body);
}

/** Asks Claude through the pass-through and returns the answer, checked against the schema. */
export async function ask<T>(o: AskOptions<T>): Promise<T> {
  const fmt = zodOutputFormat(o.schema as never) as { type: string; schema: unknown; parse: (s: string) => T };
  const run = async (structured: boolean) => {
    const system = structured ? o.system : [...o.system, { text: `Reply with ONLY one JSON object (no prose, no code fences) that matches this JSON schema; every field is required:\n${JSON.stringify(z.toJSONSchema(o.schema))}` }];
    const send = (fallback: boolean) => streamMessage(
      messagesBody({ maxTokens: o.maxTokens, system, user: o.user, effort: o.effort, format: structured ? { type: fmt.type, schema: fmt.schema } : undefined, fallback }),
      fallback ? FALLBACK_BETA : undefined, o.onProgress, o.signal,
    );
    let m: StreamedMessage;
    try { m = await send(true); } catch (e) {
      // A key or a server without the fallback beta: the same request without it.
      if (!(e instanceof AiError && e.status === 400 && /fallback/i.test(e.message))) throw e;
      m = await send(false);
    }
    if (m.stopReason === 'refusal') throw new AiError(tr('The AI declined this request.'), 'refused', 422);
    if (m.stopReason === 'max_tokens') throw new AiError(tr('The game plan was too long to finish. Try a simpler idea.'), 'too-long');
    charged += chargeOf(m.usage);
    console.info(`[ai] ${m.model ?? model} in ${m.usage.input_tokens ?? '?'} (cached ${m.usage.cache_read_input_tokens ?? 0}) out ${m.usage.output_tokens ?? '?'}`);
    return m.text;
  };
  if (o.structured !== false) {
    try {
      const text = await run(true);
      try { return fmt.parse(text); } catch { throw new AiError(tr('The AI returned no usable answer.')); }
    } catch (e) {
      if (!(e instanceof AiError && e.status === 400 && /grammar|schema/i.test(e.message))) throw e;
      console.warn('[ai] structured output refused, asking for plain JSON:', e.message.slice(0, 160));
    }
  }
  return readJsonLeniently(await run(false), o.schema);
}

/** The first {...} of a text answer; the schema's version when it fits, else the raw object for the builder to repair. */
export function readJsonLeniently<T>(body: string, schema: z.ZodType<T>): T {
  let data: unknown;
  try { data = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)); } catch (err) {
    throw new AiError(tr`The AI's plan could not be read (${String((err as Error).message).slice(0, 120)}).`);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) console.warn('[ai] plan differs from the schema in', parsed.error.issues.length, 'places (the studio repairs it)');
  return (parsed.success ? parsed.data : data) as T;
}

interface StreamedMessage { text: string; stopReason: string | null; model?: string; usage: Record<string, number | undefined> }

/** Sends one request and reads Anthropic's server-sent events into the answer's text. */
export async function streamMessage(body: string, beta: string | undefined, onProgress?: (p: AiProgress) => void, signal?: AbortSignal): Promise<StreamedMessage> {
  const began = Date.now();
  let r: Response;
  try {
    const headers = { 'content-type': 'application/json', ...(beta ? { 'anthropic-beta': beta } : {}), ...(await aiAuthHeaders()) };
    r = await fetch(`${base}/v1/messages`, { method: 'POST', headers, body, signal });
  } catch (e) {
    if (signal?.aborted) throw new AiError(tr('Stopped.'), 'network');
    throw new AiError(tr`The AI service could not be reached (${(e as Error).message}).`, 'network');
  }
  noteTokensLeft(r.headers);
  if (!r.ok) throw errorFor(r.status, await r.text().catch(() => ''));
  if (!r.body) throw new AiError(tr('The AI service sent no answer.'));
  const out: StreamedMessage = { text: '', stopReason: null, usage: {} };
  let stage = 'thinking';
  const tick = () => onProgress?.({ stage, chars: out.text.length, seconds: Math.round((Date.now() - began) / 1000) });
  tick();
  try {
    for await (const ev of serverSentEvents(r.body)) {
      let d: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      try { d = JSON.parse(ev.data); } catch { continue; }
      if (d.type === 'message_start') { out.model = d.message?.model; Object.assign(out.usage, d.message?.usage ?? {}); }
      else if (d.type === 'content_block_delta' && d.delta?.type === 'text_delta' && typeof d.delta.text === 'string') { out.text += d.delta.text; stage = stageOf(out.text); tick(); }
      else if (d.type === 'content_block_delta' && d.delta?.type === 'thinking_delta') { stage = 'thinking'; tick(); }
      else if (d.type === 'message_delta') { out.stopReason = d.delta?.stop_reason ?? out.stopReason; Object.assign(out.usage, d.usage ?? {}); }
      else if (d.type === 'error') throw errorFor(d.error?.type === 'overloaded_error' ? 529 : 500, JSON.stringify(d));
    }
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (signal?.aborted) throw new AiError(tr('Stopped.'), 'network');
    throw new AiError(tr`The AI's answer broke off (${(e as Error).message}).`, 'network');
  }
  return out;
}

/** Splits a text/event-stream into its events (event name and data). */
export async function* serverSentEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: string }> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const parse = (chunk: string) => {
    let event = 'message';
    const data: string[] = [];
    for (const line of chunk.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    return data.length ? { event, data: data.join('\n') } : null;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    // Line ends may be \r\n or \r; a \r at the end of a chunk waits for the next one (it may be half of \r\n).
    const cr = buf.endsWith('\r');
    buf = (cr ? buf.slice(0, -1) : buf).replace(/\r\n?/g, '\n') + (cr ? '\r' : '');
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const ev = parse(buf.slice(0, i));
      buf = buf.slice(i + 2);
      if (ev) yield ev;
    }
  }
  const last = buf.trim() ? parse(buf) : null;
  if (last) yield last;
}

/**
 * A plain-language error for an answer that is not a stream. The pass-through refuses with
 * { error: <code>, message: <a sentence for the screen> }: 400 request, 401 session, 403 not-allowed,
 * 413 too-big, 429 limit, 502 unavailable, 503 no-key / not-configured. Anything else is Anthropic's
 * own { type: 'error', error: { type, message } }.
 */
export function errorFor(status: number, body: string): AiError {
  let code = '', message = '';
  try {
    const j = JSON.parse(body) as { error?: string | { type?: string; message?: string }; message?: unknown };
    if (typeof j.message === 'string') { message = j.message; code = typeof j.error === 'string' ? j.error : ''; }
    else message = typeof j.error === 'string' ? j.error : j.error?.message ?? '';
  } catch { message = body.slice(0, 200); }
  message = told(message);
  if (status === 503) return new AiError(message || tr('The AI is not set up here.'), 'offline', status, code);
  if (status === 401 && code === 'session') return new AiError(message || tr('Sign in again to use the AI.'), 'signin', status, code);
  // 429 limit: the account's (or the app's) AI for today is used up; busy: four of its requests are still running.
  if (status === 429) return new AiError(message || tr('The AI is busy right now. Wait a minute and try again.'), 'quota', status, code);
  if (status === 529) return new AiError(tr('The AI is busy right now. Wait a minute and try again.'), 'quota', status);
  if (status === 502) return new AiError(message || tr('The AI could not be reached. Try again in a moment.'), 'network', status);
  if (status === 401) return new AiError(message || tr('The AI key here was not accepted.'), 'server', status);
  if (status === 422) return new AiError(tr('The AI declined this idea.'), 'refused', status);
  if (status === 400 || status === 403 || status === 413) return new AiError(message || tr`The AI service refused the request (${status}).`, 'server', status);
  return new AiError(tr`The AI service had a problem (${status})${message ? `: ${message.slice(0, 160)}` : '.'}`, 'server', status);
}
