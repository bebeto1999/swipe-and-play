import { allowedBetas, answerUsage, checkMessagesBody, costProblem, requestedTokens } from './aiPass';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { Unavailable, rpcAs, rpcService, verifyCaller, type SupabaseTarget } from './supabase';

/**
 * `/api/ai/*` (the merge, docs/merge-mminer.md step 6, 2026-12-08): the AI game maker's thin pass-through to Claude.
 * The owner's decisions: no paid plan (decision 2), so the function fits Cloudflare's free 10 ms of CPU and never
 * parses a body; only signed-in accounts make games (decision 3); the owner's Anthropic key is the Pages secret
 * `ANTHROPIC_API_KEY`, set by the owner at the deploy. The mMiner studio builds the prompts, reads the stream and
 * validates the plans itself (the contract agreed with the mMiner session; its local stand-in is `server/ai-server.mjs`).
 *
 * `GET /api/ai/health`: `{ok, mode: 'claude' | 'offline', model}`; offline when no key is set (the studio's own writer).
 * With a signed-in account's session it also carries `x-ai-left`, the account's tokens left today (`ai_tokens_left`);
 * without one, or when Supabase cannot answer, it still answers, without the header.
 *
 * `POST /api/ai/v1/messages` with `Authorization: Bearer <the player's Supabase access token>` and a Messages API body
 * that starts `{"model":"<model>","max_tokens":<n>,"stream":true,` (`aiPass.ts`):
 * 1. no key: 503 `no-key` (the studio switches to its offline writer);
 * 2. the body: at most `AI_REQUEST_MAX_BYTES`; it must pass `checkMessagesBody` (the model, the cap, no second model,
 *    cap or stream key, no `\u` letters) and `costProblem` (nothing billed beyond tokens): else 400 `request`;
 * 3. the session, verified by Supabase Auth: none or a guest's, 401 `session`;
 * 4. `take_ai_tokens` RESERVES the request's max_tokens on the day BEFORE anything is sent: an account's share or the
 *    app's whole day used up, 429 `limit` with a sentence the studio shows; the account's requests already open
 *    (reserved, not settled), 429 `busy`;
 * 5. the body goes to Anthropic unchanged (only the allowed `anthropic-beta` values with it), and Anthropic's status and
 *    stream come back unchanged, with `x-ai-left`: the account's tokens left today with this request's reservation taken
 *    (0 with an account's 429 `limit`);
 * 6. once the stream has ended, `settle_ai_tokens` replaces the reservation with what the answer really used: its usage
 *    (`answerUsage`), read from a copy of the stream that the runtime gathers (no script runs per chunk, so the free
 *    plan's 10 ms of CPU holds). An error answer used nothing and gives the whole reservation back; a stream cut before
 *    its usage keeps it. A copy read to the end also means an answer the player stopped reading still runs to its end,
 *    and is counted.
 * Every refusal is `{error, message}` (a short code and a sentence for the screen); 405 `method`, 413 `too-big`,
 * 502 `unavailable` (Supabase or Anthropic unreachable), 503 `not-configured`.
 */
export const AI_DEFAULT_MODEL = 'claude-opus-5-5';
export const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
/** The API version the studio's requests are written for (the contract with the mMiner session). */
export const ANTHROPIC_VERSION = '2026-10-21';
/** A review sends up to about 2 MB (the plan and four phone screenshots). */
export const AI_REQUEST_MAX_BYTES = 4 * 1024 * 1024;
/** The answer header with the account's tokens left today (the mMiner studio shows it once its count moves to the account). */
export const AI_LEFT_HEADER = 'x-ai-left';
/** The most one settled answer may count (`settle_ai_tokens`' tokens_per_answer). */
export const AI_ANSWER_MAX_TOKENS = 1000000;
/** How much of a stream's start and end the settle decodes: its first and last events are small. */
const USAGE_WINDOW = 16 * 1024;

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

const modelOf = (env: Env): string => env.AI_MODEL?.trim() || AI_DEFAULT_MODEL;

const refuse = (status: number, error: string, message: string, headers: Record<string, string> = {}): Response => json(status, { error, message }, headers);

/** The left of an answer (`take_ai_tokens` or `ai_tokens_left`), when it is a count. */
const leftOf = (body: unknown): string | null => {
  const left = (body as { left?: unknown } | null)?.left;
  return typeof left === 'number' && Number.isFinite(left) && left >= 0 ? String(Math.floor(left)) : null;
};

/** The ticket that settles a request (`take_ai_tokens`' answer). */
const ticketOf = (body: unknown): string | null => {
  const ticket = (body as { ticket?: unknown } | null)?.ticket;
  return typeof ticket === 'string' && ticket.length > 0 ? ticket : null;
};

/** What a streamed answer used: the runtime gathers the copy whole, and only its two ends are decoded. */
async function usedBy(stream: ReadableStream<Uint8Array>): Promise<number | null> {
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const decoder = new TextDecoder();
  return answerUsage(decoder.decode(bytes.subarray(0, USAGE_WINDOW)), decoder.decode(bytes.subarray(Math.max(bytes.length - USAGE_WINDOW, 0))));
}

/** Settles a request with what its answer used (never throws: a settle that fails leaves the reservation, the safe side). */
async function settle(supabase: SupabaseTarget, secret: string, ticket: string, reserved: number, used: number | Promise<number | null>, log: (line: string) => void): Promise<void> {
  try {
    const tokens = await used;
    if (tokens === null) {
      log(`ai: unsettled tokens=${reserved}`);
      return;
    }
    const answer = await rpcService(supabase, 'settle_ai_tokens', { p_secret: secret, p_ticket: ticket, p_used: Math.min(tokens, AI_ANSWER_MAX_TOKENS) });
    log('refused' in answer ? `ai: settle refused ${answer.code}` : `ai: settled used=${tokens} of ${reserved}`);
  } catch (error) {
    log(`ai: settle failed ${error instanceof Error ? error.message : 'error'}`);
  }
}

/** `GET /api/ai/health`. */
export async function handleAiHealth(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'GET') return problem(405, 'method', { allow: 'GET' });
  const body = { ok: true, mode: env.ANTHROPIC_API_KEY?.trim() ? 'claude' : 'offline', model: modelOf(env) };
  const supabase = target(env, deps);
  const token = bearer(request);
  if (!supabase || !token) return json(200, body);
  try {
    const caller = await verifyCaller(supabase, token);
    if (!caller || caller.anonymous) return json(200, body);
    const answer = await rpcAs(supabase, caller, 'ai_tokens_left', {});
    const left = 'refused' in answer ? null : leftOf(answer.body);
    return json(200, body, left === null ? {} : { [AI_LEFT_HEADER]: left });
  } catch (error) {
    if (error instanceof Unavailable) return json(200, body);
    throw error;
  }
}

/** `POST /api/ai/v1/messages`. */
export async function handleAiMessages(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) return refuse(503, 'no-key', 'The AI game maker is not switched on here, so the studio’s own writer takes over.');
  const supabase = target(env, deps);
  if (!supabase || !env.PHOTO_CHECK_SECRET) return refuse(503, 'not-configured', 'The AI game maker is not set up yet.');
  const token = bearer(request);
  if (!token) return refuse(401, 'session', 'Sign in to make games with AI.');

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > AI_REQUEST_MAX_BYTES) return refuse(413, 'too-big', 'This request is too big to send.');
  const body = await request.text();
  // Characters, not bytes: a cheap upper bound's twin (a byte count would cost an encode of up to 4 MB).
  if (body.length > AI_REQUEST_MAX_BYTES) return refuse(413, 'too-big', 'This request is too big to send.');
  const model = modelOf(env);
  const wrong = checkMessagesBody(body, { model }) ?? costProblem(body);
  if (wrong) return refuse(400, 'request', wrong);
  const tokens = requestedTokens(body, model);
  if (tokens === null) return refuse(400, 'request', 'The request must give max_tokens right after the model.');

  const log = deps.log ?? ((line: string) => console.log(line));
  const later = deps.waitUntil ?? ((promise: Promise<unknown>) => void promise);
  let left: string | null = null;
  let ticket: string | null = null;
  try {
    const caller = await verifyCaller(supabase, token);
    if (!caller || caller.anonymous) return refuse(401, 'session', 'Sign in to make games with AI.');
    const taken = await rpcAs(supabase, caller, 'take_ai_tokens', { p_secret: env.PHOTO_CHECK_SECRET, p_tokens: tokens });
    if ('refused' in taken) {
      if (taken.code === '23514' && /^ai busy/.test(taken.message)) {
        log(`ai: busy tokens=${tokens}`);
        return refuse(429, 'busy', 'Your AI requests are all still running. Try again when one has finished.');
      }
      if (taken.code === '23514') {
        const mine = /per account/.test(taken.message);
        log(`ai: limit ${mine ? 'account' : 'app'} tokens=${tokens}`);
        return refuse(
          429,
          'limit',
          mine ? 'You have used today’s AI game making. It is back tomorrow; the studio’s own writer still works.' : 'The AI game maker has done all it can for today. It is back tomorrow; the studio’s own writer still works.',
          mine ? { [AI_LEFT_HEADER]: '0' } : {},
        );
      }
      if (taken.code === '22023') return refuse(400, 'request', 'max_tokens is out of range.');
      return refuse(403, 'not-allowed', 'The AI game maker is for signed-in accounts.');
    }
    left = leftOf(taken.body);
    ticket = ticketOf(taken.body);
  } catch (error) {
    if (error instanceof Unavailable) return refuse(502, 'unavailable', 'The AI game maker cannot be reached right now. Try again in a moment.');
    throw error;
  }

  const secret = env.PHOTO_CHECK_SECRET;
  const settleWith = (used: number | Promise<number | null>) => {
    if (ticket) later(settle(supabase, secret, ticket, tokens, used, log));
  };
  const betas = allowedBetas(request.headers.get('anthropic-beta'));
  let upstream: Response;
  try {
    upstream = await (deps.fetch ?? ((input, init) => fetch(input, init)))(ANTHROPIC_MESSAGES_URL, {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json', ...(betas ? { 'anthropic-beta': betas } : {}) },
      body,
    });
  } catch {
    settleWith(0);
    return refuse(502, 'unavailable', 'The AI game maker cannot be reached right now. Try again in a moment.');
  }
  log(`ai: ${upstream.status} tokens=${tokens}`);
  const headers: Record<string, string> = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-type': upstream.headers.get('content-type') ?? 'application/json' };
  for (const name of ['request-id', 'retry-after']) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  if (left !== null) headers[AI_LEFT_HEADER] = left;
  if (!upstream.ok || !upstream.body) {
    // Anthropic bills no error answer: the whole reservation comes back.
    settleWith(0);
    return new Response(upstream.body, { status: upstream.status, headers });
  }
  const [toPlayer, toCount] = upstream.body.tee();
  settleWith(usedBy(toCount));
  return new Response(toPlayer, { status: upstream.status, headers });
}
