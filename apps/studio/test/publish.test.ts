/**
 * Publish's client for Swipe & Play's review (POST and GET /api/reviews): what it sends, how it reads
 * every answer, and the calm words the creator reads.
 */
import { describe, expect, it } from 'vitest';
import {
  feedLink, listReviews, NAME_POLICY, pending, projectReview, PUBLISH_RULES, readReview, reasonWords, rememberReview, REVIEW_MAX_BYTES,
  REVIEW_REASONS, REVIEW_STATUSES, REVIEWS_PATH, sendForReview, sendWords, statusLine, statusWords, type SendProblem,
} from '@/studio/publish';

type Call = { url: string; init?: RequestInit };
function fakeFetch(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => { const call = { url, init }; calls.push(call); return answer(call); };
  return { calls, fetch };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);

describe('sending a build for review', () => {
  it('POSTs the zip as build and rules=yes, with the session as a bearer, to the studio\'s own origin', async () => {
    const f = fakeFetch(() => json(202, { review: { id: 'r-1', status: 'queued', reused: false } }));
    const r = await sendForReview(zip, 'tok', { fetch: f.fetch, filename: 'tap-tower-swipeandplay.zip' });
    expect(r).toEqual({ ok: true, review: { id: 'r-1', status: 'queued', reused: false } });
    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0]!;
    expect(url).toBe(REVIEWS_PATH);
    expect(url.startsWith('/')).toBe(true);
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    const form = init?.body as FormData;
    expect(form.get('rules')).toBe('yes');
    const build = form.get('build') as File;
    expect(build.name).toBe('tap-tower-swipeandplay.zip');
    expect(new Uint8Array(await build.arrayBuffer())).toEqual(zip);
    expect([...form.keys()].sort()).toEqual(['build', 'rules']);
  });

  it('reads a reused review', async () => {
    const f = fakeFetch(() => json(202, { review: { id: 'r-1', status: 'published', reused: true } }));
    expect(await sendForReview(zip, 'tok', { fetch: f.fetch })).toEqual({ ok: true, review: { id: 'r-1', status: 'published', reused: true } });
  });

  it('refuses a zip over 15 MB without sending it', async () => {
    const f = fakeFetch(() => json(202, {}));
    expect(await sendForReview(new Uint8Array(REVIEW_MAX_BYTES + 1), 'tok', { fetch: f.fetch })).toEqual({ ok: false, problem: 'too-big' });
    expect(f.calls).toHaveLength(0);
  });

  it('reads every refusal the endpoint answers', async () => {
    const cases: Array<[number, unknown, SendProblem, string?]> = [
      [401, { error: 'session' }, 'session'],
      [403, { error: 'not-allowed' }, 'not-allowed'],
      [413, { error: 'too-big' }, 'too-big'],
      [422, { error: 'fields', fields: ['rules'] }, 'fields', 'rules'],
      [422, { error: 'zip', problem: 'no-index' }, 'zip', 'no-index'],
      [429, { error: 'limit' }, 'limit'],
      [503, { error: 'unavailable' }, 'unavailable'],
      [503, { error: 'not-configured' }, 'not-configured'],
      [500, { error: 'boom' }, 'other'],
    ];
    for (const [status, body, problem, detail] of cases) {
      const f = fakeFetch(() => json(status, body));
      expect(await sendForReview(zip, 'tok', { fetch: f.fetch }), `${status} ${JSON.stringify(body)}`).toEqual(detail ? { ok: false, problem, detail } : { ok: false, problem });
    }
  });

  it('judges by the status when the answer is not JSON (a 404 page in dev, a proxy\'s error)', async () => {
    expect(await sendForReview(zip, 'tok', { fetch: fakeFetch(() => new Response('<html>', { status: 429 })).fetch })).toEqual({ ok: false, problem: 'limit' });
    expect(await sendForReview(zip, 'tok', { fetch: fakeFetch(() => new Response('<html>', { status: 404 })).fetch })).toEqual({ ok: false, problem: 'other' });
  });

  it('a network failure and a 202 it cannot read are problems, never a success', async () => {
    expect(await sendForReview(zip, 'tok', { fetch: async () => { throw new TypeError('offline'); } })).toEqual({ ok: false, problem: 'network' });
    expect(await sendForReview(zip, 'tok', { fetch: fakeFetch(() => json(202, { review: { id: 'r-1', status: 'done' } })).fetch })).toEqual({ ok: false, problem: 'other' });
    expect(await sendForReview(zip, 'tok', { fetch: fakeFetch(() => new Response('ok', { status: 202 })).fetch })).toEqual({ ok: false, problem: 'other' });
  });
});

describe('where reviews stand', () => {
  const row = { id: 'r-1', title: 'Tap Tower', status: 'refused', reasons: [{ reason: 'words', text: 'screen Intro' }, { reason: 'title' }, { reason: 'flag:xyz', text: 'never shown' }], game: null, created_at: '2026-12-08T10:00:00Z' };

  it('GETs the account\'s reviews with the bearer and reads them; unknown reasons and broken rows are dropped', async () => {
    const f = fakeFetch(() => json(200, { reviews: [row, { id: 'r-2', status: 'published', reasons: [], game: 'u-0123456789ab', title: 'B', created_at: 'x' }, { id: 3 }, null] }));
    const r = await listReviews('tok', { fetch: f.fetch });
    expect(f.calls[0]!.url).toBe(REVIEWS_PATH);
    expect(f.calls[0]!.init?.method).toBe('GET');
    expect((f.calls[0]!.init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(r).toEqual({
      ok: true,
      reviews: [
        { id: 'r-1', title: 'Tap Tower', status: 'refused', reasons: [{ reason: 'words', text: 'screen Intro' }, { reason: 'title' }], game: null, createdAt: '2026-12-08T10:00:00Z' },
        { id: 'r-2', title: 'B', status: 'published', reasons: [], game: 'u-0123456789ab', createdAt: 'x' },
      ],
    });
  });

  it('a failed list is a problem', async () => {
    expect(await listReviews('tok', { fetch: fakeFetch(() => json(401, { error: 'session' })).fetch })).toEqual({ ok: false, problem: 'session' });
    expect(await listReviews('tok', { fetch: async () => { throw new TypeError('offline'); } })).toEqual({ ok: false, problem: 'network' });
  });

  it('readReview wants an id and a known status', () => {
    expect(readReview({ id: 'a', status: 'queued' })).toMatchObject({ id: 'a', status: 'queued', reasons: [], game: null });
    expect(readReview({ id: 'a', status: 'paused' })).toBeNull();
    expect(readReview({ status: 'queued' })).toBeNull();
    expect(readReview('a')).toBeNull();
  });

  it('keeps asking only while a review waits or is under way', () => {
    expect(REVIEW_STATUSES.filter(pending)).toEqual(['uploading', 'queued', 'reviewing']);
  });

  it('a published game links to its card in the feed of the app, on the same site', () => {
    expect(feedLink('u-0123456789ab')).toBe('/?feed=1&g=u-0123456789ab');
    for (const bad of [null, '', 'u-0123456789a', 'u-0123456789abc', 'u-0123456789AB', 'x-0123456789ab', 'u-0123456789ab&x=1', '//evil.example/u-0123456789ab', 'javascript:alert(1)']) {
      expect(feedLink(bad)).toBeNull();
    }
  });
});

describe('what the creator reads', () => {
  it('a queued review is waiting, never an error', () => {
    expect(statusWords('queued')).toBe('Waiting for review');
    expect(statusLine('queued')).not.toMatch(/error|fail|wrong/i);
    for (const s of REVIEW_STATUSES) { expect(statusWords(s).length).toBeGreaterThan(0); expect(statusLine(s).length).toBeGreaterThan(0); }
  });

  it('an error offers to send again, not counted twice', () => {
    expect(statusLine('error')).toMatch(/Send it again/);
  });

  it('words for every reason, with its text where it has one, and never a filter\'s flag', () => {
    for (const reason of REVIEW_REASONS) {
      expect(reasonWords({ reason }).length, reason).toBeGreaterThan(0);
      expect(reasonWords({ reason }), reason).not.toMatch(/flag|score|undefined/);
    }
    expect(reasonWords({ reason: 'words', text: 'script Boss' })).toContain('script Boss');
    expect(reasonWords({ reason: 'picture', text: 'assets/a_1.png' })).toContain('assets/a_1.png');
    expect(reasonWords({ reason: 'build', text: 'game.js was changed.' })).toContain('game.js was changed.');
  });

  it('words for every send problem; the daily limit names both limits (2 while new, then 5)', () => {
    const all: SendProblem[] = ['session', 'not-allowed', 'too-big', 'fields', 'zip', 'limit', 'unavailable', 'not-configured', 'network', 'other'];
    for (const p of all) expect(sendWords(p).length, p).toBeGreaterThan(0);
    expect(sendWords('limit')).toMatch(/send 2 a day/);
    expect(sendWords('limit')).toMatch(/7 days after your first game goes live, you can send 5/);
  });

  it('the rules carry Swipe & Play\'s names policy', () => {
    expect(PUBLISH_RULES[0]).toBe(NAME_POLICY);
    expect(NAME_POLICY).toMatch(/free to borrow/);
    expect(NAME_POLICY).toMatch(/lines may talk about other games; the names you give may not be theirs/);
  });
});

describe('the project\'s last review on this device', () => {
  function memory() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
  }

  it('is kept per project, the latest wins', () => {
    const s = memory();
    expect(projectReview('p1', s)).toBeNull();
    rememberReview('p1', 'r-1', s);
    rememberReview('p2', 'r-2', s);
    rememberReview('p1', 'r-3', s);
    expect(projectReview('p1', s)).toBe('r-3');
    expect(projectReview('p2', s)).toBe('r-2');
  });

  it('survives a broken store and a missing one', () => {
    const s = memory();
    s.setItem('mminer:sap-reviews', '{not json');
    expect(projectReview('p1', s)).toBeNull();
    rememberReview('p1', 'r-1', s);
    expect(projectReview('p1', s)).toBe('r-1');
    expect(projectReview('p1', null)).toBeNull();
    expect(() => rememberReview('p1', 'r-1', null)).not.toThrow();
  });
});
