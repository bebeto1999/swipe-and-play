import type { AiBinding } from '@sap/api/src/env';

/**
 * apps/api's `AI` (the Workers AI binding of apps/api/wrangler.toml) over Workers AI's REST API, for the owner's server:
 * the same call as the review job's `workersAiScreen` (tools/review/src/services.ts). `run(model, input)` posts the input
 * as JSON to `https://api.cloudflare.com/client/v4/accounts/<account>/ai/run/<model>` with an API token that has Workers
 * AI access only, and answers the result as the binding does (`result`), or the answer's stream when the input asks for
 * `stream: true`. A failure throws, as the binding does (the functions answer 503 then); so does no answer within
 * `WORKERS_AI_WAIT_MS`, but for a stream, which may well take longer and is let go when the visitor leaves. Bytes in the input
 * (`Uint8Array`, `ArrayBuffer`) go as arrays of numbers, as the binding takes them.
 */

export interface WorkersAiOptions {
  account: string;
  /** An API token with Workers AI access only. */
  token: string;
  fetch?: typeof fetch;
}

export const WORKERS_AI_BASE = 'https://api.cloudflare.com/client/v4/accounts';
export const WORKERS_AI_WAIT_MS = 60_000;
/** A model name (`@cf/cloudflare/clef`): each part starts with a letter, a digit or `@`, so never `..`. */
const MODEL = /^@?[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9@][A-Za-z0-9._@:-]*)*$/;

const bytesAsArrays = (_key: string, value: unknown): unknown =>
  value instanceof Uint8Array ? Array.from(value) : value instanceof ArrayBuffer ? Array.from(new Uint8Array(value)) : value;

export function workersAi(options: WorkersAiOptions): AiBinding {
  const send = options.fetch ?? ((input, init) => fetch(input, init));
  return {
    async run(model, input) {
      if (!MODEL.test(model)) throw new Error(`Workers AI: "${model}" is not a model name`);
      const response = await send(`${WORKERS_AI_BASE}/${encodeURIComponent(options.account)}/ai/run/${model}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(input, bytesAsArrays),
        ...(input.stream === true ? {} : { signal: AbortSignal.timeout(WORKERS_AI_WAIT_MS) }),
      });
      if (input.stream === true && response.ok && response.body) return response.body;
      const text = await response.text();
      let body: { success?: unknown; result?: unknown; errors?: { message?: unknown }[] } = {};
      try {
        body = JSON.parse(text) as typeof body;
      } catch {
        // Not JSON: reported by status below.
      }
      if (!response.ok || body.success !== true) {
        const first = Array.isArray(body.errors) && typeof body.errors[0]?.message === 'string' ? `: ${body.errors[0].message.slice(0, 200)}` : '';
        throw new Error(`Workers AI ${model} answered ${response.status}${first}`);
      }
      return body.result;
    },
  };
}
