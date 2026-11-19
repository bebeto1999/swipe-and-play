import { parseReviewRows, type CheckerReport, type ReviewRow } from './plan';

/**
 * The owner's calls to Supabase (step 41): `public.review_submissions` and `public.review_submission`,
 * plain `fetch` to PostgREST with the PUBLISHABLE key (no session: the anon role) and the owner's review
 * secret, which those two functions alone check (Supabase keeps its SHA-256). There is no service key.
 * Errors name the SQLSTATE and the database's message, never the key or the secret.
 */
export interface ReviewApiOptions {
  url: string;
  key: string;
  secret: string;
  fetch?: typeof fetch;
}

export type ReviewAction = 'report' | 'reject' | 'publish';

export interface ReviewApi {
  /** Every uploaded build (newest first), or one. */
  list(id?: number): Promise<ReviewRow[]>;
  /** Records a report, a rejection or a publish: the submission's new state. */
  act(id: number, action: ReviewAction, options?: { report?: CheckerReport; text?: string }): Promise<{ id: number; status: string; verdict: string | null; reason: string | null; game: string | null }>;
}

export class ReviewError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

const HINTS: Record<string, string> = {
  '42501': 'the review secret was not accepted: run npm run submissions:secret and paste the SQL it prints into the SQL editor (docs/submissions.md)',
  P0002: 'no such submission',
};

export function createReviewApi({ url, key, secret, fetch: fetchImpl = (input, init) => fetch(input, init) }: ReviewApiOptions): ReviewApi {
  const base = url.replace(/\/+$/, '');
  const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
    let response: Response;
    try {
      response = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ p_secret: secret, ...args }) });
    } catch (error) {
      throw new ReviewError(`${fn}: Supabase is out of reach (${error instanceof Error ? error.message : String(error)})`, 'network');
    }
    const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
    if (!response.ok) {
      const code = body?.code ?? String(response.status);
      throw new ReviewError(`${fn}: ${HINTS[code] ?? body?.message ?? `HTTP ${response.status}`} (${code})`, code);
    }
    return body;
  };
  return {
    async list(id) {
      return parseReviewRows(await rpc('review_submissions', { p_id: id ?? null }));
    },
    async act(id, action, options = {}) {
      const answer = (await rpc('review_submission', { p_id: id, p_action: action, p_report: options.report ?? null, p_text: options.text ?? null })) as Record<string, unknown> | null;
      if (typeof answer?.status !== 'string') throw new ReviewError('review_submission: an unexpected answer', 'answer');
      return { id, status: answer.status, verdict: (answer.verdict as string | null) ?? null, reason: (answer.reason as string | null) ?? null, game: (answer.game as string | null) ?? null };
    },
  };
}
