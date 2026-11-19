import { describe, expect, it, vi } from 'vitest';
import { createReviewApi, ReviewError } from './api';

const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';
const ROW = { id: 3, user_id: USER, creator: 'Ana', title: 'Lantern Leap', moods: ['aim'], length: 'short', category: 'runner', note: null, key: `submissions/${USER}/${'c'.repeat(64)}.zip`, sha256: 'c'.repeat(64), bytes: 100, files: 2, entry: 'index.html', status: 'review', verdict: null, reason: null, game: null, created_at: 'x', updated_at: 'x', checked_at: null, decided_at: null };

function server(status = 200, body: unknown = [ROW]) {
  return vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
}

describe('the owner’s review client (step 41)', () => {
  it('calls review_submissions with the publishable key and the review secret only (no session)', async () => {
    const fetchImpl = server();
    const api = createReviewApi({ url: 'https://ref.supabase.co/', key: 'sb_publishable_x', secret: 'review-secret', fetch: fetchImpl as unknown as typeof fetch });
    expect(await api.list(3)).toEqual([ROW]);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://ref.supabase.co/rest/v1/rpc/review_submissions');
    expect(init?.headers).toEqual({ apikey: 'sb_publishable_x', 'content-type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual({ p_secret: 'review-secret', p_id: 3 });
  });

  it('records a decision through review_submission', async () => {
    const fetchImpl = server(200, { id: 3, status: 'rejected', verdict: null, reason: 'Copied art.', game: null });
    const api = createReviewApi({ url: 'https://ref.supabase.co', key: 'k', secret: 's', fetch: fetchImpl as unknown as typeof fetch });
    expect(await api.act(3, 'reject', { text: 'Copied art.' })).toEqual({ id: 3, status: 'rejected', verdict: null, reason: 'Copied art.', game: null });
    expect(JSON.parse(String(fetchImpl.mock.calls[0]![1]?.body))).toEqual({ p_secret: 's', p_id: 3, p_action: 'reject', p_report: null, p_text: 'Copied art.' });
  });

  it('says what to do when the secret is refused, and never echoes it', async () => {
    const api = createReviewApi({ url: 'https://ref.supabase.co', key: 'k', secret: 'the-secret-value', fetch: server(400, { code: '42501', message: 'wrong' }) as unknown as typeof fetch });
    const error = await api.list().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ReviewError);
    expect((error as ReviewError).code).toBe('42501');
    expect((error as Error).message).toMatch(/npm run submissions:secret/);
    expect((error as Error).message).not.toContain('the-secret-value');
    const refused = createReviewApi({ url: 'https://ref.supabase.co', key: 'k', secret: 's', fetch: server(400, { code: '22023', message: 'review_submission: only a checked build that passed is published' }) as unknown as typeof fetch });
    await expect(refused.act(3, 'publish', { text: 'x' })).rejects.toThrow(/only a checked build that passed.*22023/);
    const offline = createReviewApi({ url: 'https://ref.supabase.co', key: 'k', secret: 's', fetch: (async () => Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch });
    await expect(offline.list()).rejects.toThrow(/out of reach/);
  });
});
