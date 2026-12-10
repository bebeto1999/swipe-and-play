/**
 * Part 5b follow-up: a failure of the moment, worth trying again later, as opposed to a real answer. The owner is on free
 * plans, so Workers AI's daily allowance running out is ordinary: a preview whose checks fail that way waits and is tried
 * again (`finish_preview` 'retry', @sap/shared PREVIEW_RETRY) instead of being dropped.
 *
 * Temporary: no answer at all (the network, a timeout), 429, any 5xx, and Workers AI saying its daily allowance, a quota,
 * a rate limit or its capacity is used up (in any status). The wording of the allowance answer is Cloudflare's as known
 * on 2026-12-09 ("you have used up your daily free allocation of 10,000 neurons", codes 3036 and 4006; 3040 "Capacity
 * temporarily exceeded"); it was never seen live from here, so the match is wide.
 */
export class TemporaryError extends Error {
  override readonly name = 'TemporaryError';
}

export const isTemporary = (error: unknown): boolean => error instanceof TemporaryError;

/** 429 and 5xx: try again later. */
export const temporaryStatus = (status: number): boolean => status === 429 || status >= 500;

/** Workers AI's answers that mean "later": the daily free allocation, a quota or rate limit, no capacity now. */
export function aiSaysLater(body: string): boolean {
  return /daily free allocation|neurons|quota|rate.?limit|capacity|too many requests/i.test(body) || /"code"\s*:\s*(3036|3040|4006)\b/.test(body);
}

const said = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** A call that never answered (the network, a DNS failure, a timeout) becomes a TemporaryError. */
export async function reach<T>(what: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof TemporaryError) throw error;
    throw new TemporaryError(`${what} did not answer: ${said(error)}`);
  }
}

/** How long a call to Workers AI or the bucket may take before it counts as no answer. */
export const CALL_TIMEOUT_MS = 90_000;
