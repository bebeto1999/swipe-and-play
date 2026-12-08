/**
 * The AI pass-through's checks, shared by the dev server (server/ai-server.mjs) and written to be
 * copied as is into Swipe & Play's Pages Function under /api/ai/*. That function has 10 ms of CPU a
 * request, so it never parses the body (a review sends up to about 2 MB): it checks a fixed prefix and
 * scans for keys that could override it, then streams the body to Anthropic and the answer back.
 *
 * The studio's body (src/ai/claude.ts) starts exactly with
 *   {"model":"<MODEL>","max_tokens":<n>,"stream":true,
 * and names none of those keys again: JSON parsers differ on duplicate keys, so a second one could
 * swap the model or lift the cap. A key spelled with \u escapes of letters is refused for the same
 * reason (JSON.stringify never writes those).
 */

/** anthropic-beta values the pass-through forwards; any other header value is dropped. */
export const ALLOWED_BETAS = ['server-side-fallback-2026-07-01'];
/** The most output tokens a request may ask for (a game build or review). */
export const MAX_TOKENS = 100000;

/** null when the body may go to Anthropic as it is; else the reason it may not (answer 400). */
export function checkMessagesBody(body, { model, maxTokens = MAX_TOKENS }) {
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
export function allowedBetas(header) {
  return String(header ?? '').split(',').map((s) => s.trim()).filter((b) => ALLOWED_BETAS.includes(b)).join(',');
}

/** True when the character at i is escaped (an odd run of backslashes right before it). */
function escaped(s, i) {
  let k = 0;
  while (i - 1 - k >= 0 && s[i - 1 - k] === '\\') k++;
  return k % 2 === 1;
}
