/**
 * The merge (docs/merge-mminer.md step 6, 2026-12-08): the AI pass-through's body checks. `checkMessagesBody` and
 * `allowedBetas` are the mMiner session's `server/ai-pass.mjs` (C:\mMiner), copied as they are and typed; the studio's
 * side (`src/ai/claude.ts` there) writes bodies that pass them. The function has 10 ms of CPU a request (Cloudflare's
 * free plan, the owner's decision 2), so it never parses the body (a review sends up to about 2 MB): it checks a fixed
 * prefix and scans for keys that could override it, then streams the body to Anthropic and the answer back.
 *
 * The studio's body starts exactly with
 *   {"model":"<MODEL>","max_tokens":<n>,"stream":true,
 * and names none of those keys again: JSON parsers differ on duplicate keys, so a second one could swap the model or
 * lift the cap. A key spelled with \u escapes of letters is refused for the same reason (JSON.stringify never writes
 * those).
 *
 * `costProblem` is this side's addition (the owner pays per use): no fast mode or service tier, no MCP servers or
 * containers, and no versioned built-in tool or context edit (`"type":"<name>_<yyyymmdd>"`, such as web search or code
 * execution, which bill beyond tokens). A key or value inside a JSON string is escaped there, so it never matches.
 */

/** anthropic-beta values the pass-through forwards; any other header value is dropped. */
export const ALLOWED_BETAS = ['server-side-fallback-2026-07-01'];
/** The most output tokens a request may ask for (a game build or review). */
export const MAX_TOKENS = 100000;

/** null when the body may go to Anthropic as it is; else the reason it may not (answer 400). */
export function checkMessagesBody(body: unknown, { model, maxTokens = MAX_TOKENS }: { model: string; maxTokens?: number }): string | null {
  if (typeof body !== 'string') return 'The request has no body.';
  const prefix = `{"model":${JSON.stringify(model)},"max_tokens":`;
  if (!body.startsWith(prefix)) return `The request must start with the model (${model}).`;
  const m = /^(\d{1,7}),"stream":true,/.exec(body.slice(prefix.length, prefix.length + 32));
  if (!m) return 'The request must give max_tokens and then "stream":true right after the model.';
  const n = Number(m[1]);
  if (n < 1 || n > maxTokens) return `max_tokens must be 1 to ${maxTokens}.`;
  const rest = body.slice(prefix.length + m[0].length);
  // A key's opening quote is not escaped: an even run of backslashes (none) before it.
  const key = /"(model|max_tokens|stream)"\s*:/g;
  for (let x = key.exec(rest); x; x = key.exec(rest)) {
    if (!escaped(rest, x.index)) return `The request names "${x[1]}" twice.`;
  }
  const letter = /\\u00[4-7][0-9a-fA-F]/g;
  for (let x = letter.exec(rest); x; x = letter.exec(rest)) {
    if (!escaped(rest, x.index)) return 'The request spells a letter with a \\u escape.';
  }
  return null;
}

/** The allowed anthropic-beta values in a request header ('' when none). */
export function allowedBetas(header: string | null | undefined): string {
  return String(header ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((b) => ALLOWED_BETAS.includes(b))
    .join(',');
}

/** True when the character at i is escaped (an odd run of backslashes right before it). */
function escaped(s: string, i: number): boolean {
  let k = 0;
  while (i - 1 - k >= 0 && s[i - 1 - k] === '\\') k++;
  return k % 2 === 1;
}

/** The max_tokens of a body that passed `checkMessagesBody` (what the daily allowance is charged), else null. */
export function requestedTokens(body: string, model: string): number | null {
  const prefix = `{"model":${JSON.stringify(model)},"max_tokens":`;
  if (!body.startsWith(prefix)) return null;
  const m = /^(\d{1,7}),"stream":true,/.exec(body.slice(prefix.length, prefix.length + 32));
  return m ? Number(m[1]) : null;
}

/** Top-level request keys that cost more than tokens or reach beyond the model. */
const COSTLY_KEYS = ['speed', 'service_tier', 'mcp_servers', 'container'] as const;

/** null when the body asks for nothing that bills beyond its tokens; else the reason (answer 400). */
export function costProblem(body: string): string | null {
  const key = new RegExp(`"(${COSTLY_KEYS.join('|')})"\\s*:`, 'g');
  for (let x = key.exec(body); x; x = key.exec(body)) {
    if (!escaped(body, x.index)) return `The request may not set "${x[1]}".`;
  }
  const versioned = /"type"\s*:\s*"([a-z0-9_]+_20\d{6})"/g;
  for (let x = versioned.exec(body); x; x = versioned.exec(body)) {
    if (!escaped(body, x.index)) return `The request may not use ${x[1]}.`;
  }
  return null;
}

type Usage = Record<string, unknown>;

/**
 * What an answer's usage counts on the day, in output tokens (the unit the allowance reserves, max_tokens): its output,
 * plus its input weighed at the input's price. Claude Opus 5.5 is $4 a million in and $20 out, so input weighs 0.2; cache
 * reads ($0.20) 0.01; cache writes at most twice the input (the 1-hour TTL), 0.4. Claude Sonnet 5.5 has the same ratios.
 */
export const USAGE_WEIGHTS: Readonly<Record<string, number>> = { input_tokens: 0.2, cache_creation_input_tokens: 0.4, cache_read_input_tokens: 0.01 };

const count = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

/** The data of the first (or last) event of `type` in a piece of an SSE stream; null when none parses. */
function eventIn(text: string, type: string, last: boolean): Record<string, unknown> | null {
  const marker = new RegExp(`"type"\\s*:\\s*"${type}"`);
  const lines = text.split(/\r?\n/);
  for (let k = 0; k < lines.length; k++) {
    const line = lines[last ? lines.length - 1 - k : k] ?? '';
    if (!line.startsWith('data:') || !marker.test(line)) continue;
    try {
      const data = JSON.parse(line.slice(5)) as Record<string, unknown> | null;
      if (data?.type === type) return data;
    } catch {
      // A line cut by the window: look further.
    }
  }
  return null;
}

/**
 * The tokens a streamed answer used (`USAGE_WEIGHTS`), from the stream's start (its `message_start` event carries the
 * input's usage) and its end (the last `message_delta` carries the output's; after a mid-stream fallback it may carry the
 * input's again: the larger count is kept). Null when either is missing (a cut or failed stream): the request then keeps
 * its whole reservation.
 */
export function answerUsage(head: string, tail: string): number | null {
  const start = eventIn(head, 'message_start', false);
  const delta = eventIn(tail, 'message_delta', true);
  const input = ((start?.message ?? null) as { usage?: Usage } | null)?.usage;
  const output = (delta?.usage ?? null) as Usage | null;
  if (!input || !output || typeof output.output_tokens !== 'number') return null;
  let used = count(output.output_tokens);
  for (const [name, weight] of Object.entries(USAGE_WEIGHTS)) used += weight * Math.max(count(input[name]), count(output[name]));
  return Math.ceil(used);
}
