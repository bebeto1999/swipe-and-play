/**
 * Publish's client for Swipe & Play's review (POST and GET /api/reviews): what it sends, how it reads
 * every answer, and the calm words the creator reads.
 */
import { describe, expect, it } from 'vitest';
import {
  conditionsMet, DOWNLOAD_LOCKED_LINE, downloadsLocked, feedLink, forgetGame, gameOfReviews, listReviews, NAME_POLICY, pending, projectGame, projectReview,
  publishButtonWords, publishConditions, PUBLISH_RULES, readReview, reasonWords, rememberGame, rememberReview, REVIEW_MAX_BYTES, REVIEW_REASONS,
  REVIEW_REPLACES_FIELD, REVIEW_STATUSES, REVIEWS_PATH, sendForReview, sendWords, statusLine, statusWords, UPDATE_LINE, type Review, type SendProblem,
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
  it('an upload that stalls ends by itself, as a connection that failed (2026-12-28)', async () => {
    const stalled = (_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => { init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)); });
    expect(await sendForReview(zip, 'tok', { fetch: stalled, limitMs: 20 })).toEqual({ ok: false, problem: 'network' });
    // So does a look at the reviews: the next Publish waits for one.
    const f = fakeFetch(() => json(200, { reviews: [] }));
    await listReviews('tok', { fetch: f.fetch });
    expect(f.calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
  });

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
      [409, { error: 'update-gone' }, 'update-gone'],
      [409, { error: 'update-held' }, 'update-held'],
      [409, { error: 'update-same' }, 'update-same'],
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

describe('game updates: publishing a project that has a game in the feed', () => {
  const GAME = 'u-0123456789ab';

  it('names the game it replaces in the upload; a plain send, or anything that is not a game id, names none', async () => {
    const f = fakeFetch(() => json(202, { review: { id: 'r-2', status: 'queued', reused: false } }));
    expect(await sendForReview(zip, 'tok', { fetch: f.fetch, replaces: GAME })).toEqual({ ok: true, review: { id: 'r-2', status: 'queued', reused: false } });
    const form = f.calls[0]!.init?.body as FormData;
    expect([...form.keys()].sort()).toEqual(['build', REVIEW_REPLACES_FIELD, 'rules'].sort());
    expect(form.get(REVIEW_REPLACES_FIELD)).toBe(GAME);
    for (const replaces of [null, undefined, '', 'pop-parade', 'u-0123456789AB', `${GAME}/`, '../u-0123456789ab']) {
      const plain = fakeFetch(() => json(202, { review: { id: 'r-3', status: 'queued', reused: false } }));
      await sendForReview(zip, 'tok', { fetch: plain.fetch, replaces });
      expect([...(plain.calls[0]!.init?.body as FormData).keys()].sort(), String(replaces)).toEqual(['build', 'rules']);
    }
  });

  it('reads which game a review was sent to update', () => {
    expect(readReview({ id: 'a', status: 'queued', replaces: GAME })).toMatchObject({ replaces: GAME, game: null });
    expect(readReview({ id: 'a', status: 'published', game: GAME, replaces: GAME })).toMatchObject({ replaces: GAME, game: GAME });
    for (const replaces of [null, undefined, '', 7, 'pop-parade']) expect(readReview({ id: 'a', status: 'queued', replaces })?.replaces, String(replaces)).toBeNull();
  });

  it('the words of an update: "Update my game", "Updated", and plainly what is kept; never a second game by surprise', () => {
    expect(publishButtonWords(false)).toBe('Publish to Swipe And Play');
    expect(publishButtonWords(true)).toBe('Update my game');
    expect(UPDATE_LINE).toMatch(/replaces your game in the feed with this version/);
    expect(UPDATE_LINE).toMatch(/keeps its likes, comments and best scores/);
    expect(statusWords('published', true)).toBe('Updated');
    expect(statusWords('published')).toBe('Published');
    expect(statusWords('refused', true)).toBe('Not updated');
    expect(statusLine('published', true)).toMatch(/kept its likes, comments and best scores/);
    expect(statusLine('queued', true)).toMatch(/the feed keeps the version it has/);
    expect(statusLine('refused', true)).toMatch(/The feed keeps the version it has/);
    expect(sendWords('update-gone')).toMatch(/no longer on Swipe And Play.*publish it as a new game/);
    expect(sendWords('update-held')).toMatch(/not in the feed right now/);
    expect(sendWords('update-same')).toMatch(/Change something in the game/);
    // No code names or database words for a creator.
    for (const words of [UPDATE_LINE, sendWords('update-gone'), sendWords('update-held'), sendWords('update-same'), statusLine('published', true), statusLine('queued', true), statusLine('refused', true)]) {
      expect(words).not.toMatch(/review id|replaces=|sha|build_url|u-[0-9a-f]{12}|\(\)/);
    }
  });

  function memory() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, raw: m };
  }

  it('the project\'s game is kept on this device apart from its last review: a refused update does not lose it', () => {
    const s = memory();
    expect(projectGame('p1', s)).toBeNull();
    rememberGame('p1', GAME, s);
    rememberGame('p2', 'u-ffffffffffff', s);
    rememberReview('p1', 'r-refused-update', s);
    expect(projectGame('p1', s)).toBe(GAME);
    expect(projectGame('p2', s)).toBe('u-ffffffffffff');
    expect(projectReview('p1', s)).toBe('r-refused-update');
    // Only a game id is kept or read.
    rememberGame('p3', 'pop-parade', s);
    expect(projectGame('p3', s)).toBeNull();
    s.setItem('mminer:sap-games', JSON.stringify({ p4: '../x', p5: 7 }));
    expect(projectGame('p4', s)).toBeNull();
    expect(projectGame('p5', s)).toBeNull();
    // Forgotten when Swipe & Play says the game is gone; the other projects stay.
    rememberGame('p1', GAME, s);
    rememberGame('p2', 'u-ffffffffffff', s);
    forgetGame('p1', s);
    expect(projectGame('p1', s)).toBeNull();
    expect(projectGame('p2', s)).toBe('u-ffffffffffff');
    // A broken store and a missing one.
    s.setItem('mminer:sap-games', '{not json');
    expect(projectGame('p2', s)).toBeNull();
    expect(projectGame('p1', null)).toBeNull();
    expect(() => { rememberGame('p1', GAME, null); forgetGame('p1', null); }).not.toThrow();
  });

  it('learns the project\'s game from its reviews: the published one\'s game, else the game it was sent to update', () => {
    const review = (over: Partial<Review>): Review => ({ id: 'r-1', title: 'T', status: 'published', reasons: [], game: GAME, replaces: null, createdAt: '', ...over });
    expect(gameOfReviews([review({})], 'r-1')).toBe(GAME);
    expect(gameOfReviews([review({ id: 'r-2', status: 'refused', game: null, replaces: GAME }), review({})], 'r-2')).toBe(GAME);
    expect(gameOfReviews([review({ id: 'r-2', status: 'queued', game: null, replaces: GAME })], 'r-2')).toBe(GAME);
    // A first publish that was refused, a review that is not listed, no review at all: nothing is learnt.
    expect(gameOfReviews([review({ status: 'refused', game: null })], 'r-1')).toBeNull();
    expect(gameOfReviews([review({})], 'r-9')).toBeNull();
    expect(gameOfReviews([review({})], null)).toBeNull();
    // Another project's published game is never taken for this one.
    expect(gameOfReviews([review({ id: 'r-other' }), review({ id: 'r-mine', status: 'refused', game: null })], 'r-mine')).toBeNull();
  });
});

describe('what Publish requires, and when the downloads open', () => {
  const all = { account: 'account' as const, ends: true, problems: [], blocked: false, rulesOk: true };

  it('four conditions, in order, each ticked or not with a plain line; Publish needs all four', () => {
    const met = publishConditions(all);
    expect(met.map((c) => c.id)).toEqual(['account', 'end', 'listing', 'rules']);
    expect(met.every((c) => c.ok)).toBe(true);
    expect(conditionsMet(met)).toBe(true);
    expect(met.map((c) => c.text)).toEqual(['Signed in to Swipe And Play', 'The game has an end', 'Title and kind of game are set', 'You agreed to the rules']);

    const cases: Array<[Partial<Parameters<typeof publishConditions>[0]>, string, RegExp]> = [
      [{ account: 'guest' }, 'account', /^Sign in to your Swipe And Play account$/],
      [{ account: 'checking' }, 'account', /Checking your account/],
      [{ ends: false }, 'end', /Give the game an end/],
      [{ problems: ['Pick what kind of game it is.', 'Give the game a title.'] }, 'listing', /^Pick what kind of game it is\.$/],
      [{ blocked: true }, 'listing', /Blocks the build/],
      [{ rulesOk: false }, 'rules', /^Tick the rules$/],
    ];
    for (const [over, id, text] of cases) {
      const conditions = publishConditions({ ...all, ...over });
      expect(conditionsMet(conditions), id).toBe(false);
      expect(conditions.filter((c) => !c.ok).map((c) => c.id), id).toEqual([id]);
      expect(conditions.find((c) => c.id === id)!.text).toMatch(text);
    }
    // Nothing a creator reads names code.
    for (const c of [...met, ...publishConditions({ account: 'guest', ends: false, problems: [], blocked: true, rulesOk: false })]) expect(c.text).not.toMatch(/feed\.|over\(|endRun|\(\)/);
  });

  it('inside Swipe & Play the downloads wait for a published game; the studio on its own downloads as before', () => {
    expect(downloadsLocked(true, false)).toBe(true);
    expect(downloadsLocked(true, true)).toBe(false);
    expect(downloadsLocked(false, false)).toBe(false);
    expect(downloadsLocked(false, true)).toBe(false);
    expect(DOWNLOAD_LOCKED_LINE).toBe('Publish it on Swipe And Play first, then you can download it.');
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
        { id: 'r-1', title: 'Tap Tower', status: 'refused', reasons: [{ reason: 'words', text: 'screen Intro' }, { reason: 'title' }], game: null, replaces: null, createdAt: '2026-12-08T10:00:00Z' },
        { id: 'r-2', title: 'B', status: 'published', reasons: [], game: 'u-0123456789ab', replaces: null, createdAt: 'x' },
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
    const all: SendProblem[] = ['session', 'not-allowed', 'too-big', 'fields', 'zip', 'limit', 'unavailable', 'not-configured', 'update-gone', 'update-held', 'update-same', 'network', 'other'];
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
