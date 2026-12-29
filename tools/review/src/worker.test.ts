/**
 * The review job's loop and its services, with the network faked: a queued build is published (its files up,
 * index.html last, the game's row fields from its listing) or refused; a missing or changed zip, a screening
 * that cannot answer or a failure mid-way ends in `error`; the account rule comes from the claim; the
 * services send what Supabase, R2 and Workers AI expect.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { contentTypeOf, type ReviewRefusal } from '@sap/shared';
import { usedAssetIds } from '@sap/mminer/export/assets';
import { assembleSapFiles, projectForFeed } from '@sap/mminer/export/swipeandplay';
import { EXAMPLES } from '@sap/mminer/examples';
import { repoInputs } from './inputs';
import { readSettings } from './main';
import { PERSON_AT, photoScreen, r2Bucket, readFinished, readJob, readListing, showsPerson, supabaseJobs, workersAiScreen, type FinishedReview, type GameFields, type Job } from './services';
import { GAME_FILE_CACHE_CONTROL, OPTIONAL_GAME_FIELDS, gameFields, reviewOne, run, type WorkerDeps } from './worker';
import { READINESS_IDS } from '@sap/mminer/export/readiness';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const INPUTS = repoInputs(REPO);
const RUNTIME_URL = [...INPUTS.runtimes].sort().at(-1) ?? '';
const REVIEW = '8f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9';
const USER = '0b6c3f0e-1d2a-4c5b-9e8f-7a6b5c4d3e2f';
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** The zip the studio uploads for the first example (with a description when one is given). */
function exampleZip(description?: string): { zip: Uint8Array; title: string } {
  const example = EXAMPLES[0]!.make();
  if (description !== undefined) example.settings.feed = { ...(example.settings.feed ?? {}), description };
  const p = projectForFeed(example);
  const used = usedAssetIds(p);
  const assets: Record<string, Uint8Array> = {};
  for (const a of p.assets) {
    const url = a.meta.url;
    if (!used.has(a.id) || typeof url !== 'string') continue;
    const file = `${REPO}packages/mminer/media/${url.replace(/^\.?\//, '')}`;
    if (existsSync(file)) assets[a.id] = new Uint8Array(readFileSync(file));
  }
  return { zip: zipSync(assembleSapFiles(example, { runtime: '', runtimeUrl: RUNTIME_URL, sdk: INPUTS.sdk, assets })), title: example.name };
}

interface Finished { id: string; verdict: string; reasons: readonly ReviewRefusal[]; game: GameFields | null }

/** `finish_review`'s answer for a review that ended so: a new game or none (not an update, nothing stale). */
const ended = (status: string): FinishedReview => ({ status, game: null, updated: false, stale: [] });

function fakes(job: Partial<Job> | null, zip: Uint8Array | null, screen: WorkerDeps['screen'] = async () => ({ approved: true, person: false }), finishAs?: string, finishWith: Partial<FinishedReview> = {}) {
  const finished: Finished[] = [];
  const puts: Array<{ key: string; type: string; cache: string }> = [];
  const deleted: string[] = [];
  const logs: string[] = [];
  let claimed = false;
  const deps: WorkerDeps = {
    jobs: {
      async claim() {
        if (claimed || !job) return null;
        claimed = true;
        return { id: REVIEW, user: USER, key: `reviews/${USER}/${zip ? sha256(zip) : 'x'}.zip`, sha256: zip ? sha256(zip) : 'x', band: 'teen', accountOk: true, ...job };
      },
      async finish(id, verdict, reasons, game) { finished.push({ id, verdict, reasons, game }); return { ...ended(finishAs ?? verdict), ...finishWith }; },
    },
    bucket: {
      async get() { return zip; },
      async put(key, _bytes, type, cache) { puts.push({ key, type, cache }); },
      async delete(keys) { deleted.push(...keys); },
    },
    inputs: async () => INPUTS,
    screen,
    log: (line) => logs.push(line),
  };
  return { deps, finished, puts, deleted, logs };
}

describe('the review job', () => {
  it('publishes a queued build: every file up under games/<id>/, index.html last, then the row', async () => {
    const { zip, title } = exampleZip();
    const { deps, finished, puts, deleted } = fakes({}, zip);
    expect(await reviewOne(deps)).toEqual({ idle: false, id: REVIEW, verdict: 'published' });
    expect(deleted).toEqual([]);
    expect(puts.length).toBeGreaterThan(5);
    expect(puts.every((p) => p.key.startsWith('games/u-8f1e2d3c4b5a/') && p.cache === GAME_FILE_CACHE_CONTROL)).toBe(true);
    expect(puts.at(-1)).toEqual({ key: 'games/u-8f1e2d3c4b5a/index.html', type: 'text/html; charset=utf-8', cache: GAME_FILE_CACHE_CONTROL });
    // Each file is stored with the type of the one shared map (the merge's step 9), the game origin's fallback too.
    expect(puts.filter((p) => p.type !== contentTypeOf(p.key))).toEqual([]);
    // The game's readiness goes with its row (the polish plan, point 3: games.readiness), ids and oks only.
    const readiness = { score: expect.any(Number), passed: true, checks: READINESS_IDS.map((id) => ({ id, ok: expect.any(Boolean) })) };
    expect(finished).toEqual([{ id: REVIEW, verdict: 'published', reasons: [], game: { title, moods: expect.any(Array), length: expect.stringMatching(/^(short|medium)$/), category: expect.any(String), handleMode: expect.any(Boolean), readiness } }]);
    expect(await reviewOne(deps)).toEqual({ idle: true });
  }, 60_000);

  it('sends the readiness only when the review worked it out', () => {
    const listing = { id: 'x', title: 'Sky Hop', length: 'short', moods: ['chill'], category: 'runner', needsVerticalInput: false, engine: 'mMiner', sdk: '1' } as const;
    const fields = { title: 'Sky Hop', moods: ['chill'], length: 'short', category: 'runner', handleMode: false };
    expect(gameFields('Sky Hop', { ...listing, moods: ['chill'] })).toEqual(fields);
    expect(gameFields('Sky Hop', { ...listing, moods: ['chill'] }, null)).toEqual(fields);
    const readiness = { score: 86, passed: true, checks: [{ id: 'light', ok: true }] };
    expect(gameFields('Sky Hop', { ...listing, moods: ['chill'] }, readiness)).toEqual({ ...fields, readiness });
  });

  it('finishes again without the readiness when the database does not take it yet (the migration not applied)', async () => {
    const { zip } = exampleZip();
    const older = fakes({}, zip);
    older.deps.jobs.finish = async (id, verdict, reasons, game) => {
      older.finished.push({ id, verdict, reasons, game });
      if (game && 'readiness' in game) throw new Error('finish_review answered 400: {"code":"22023","message":"finish_review: game: readiness: not a field of a published game"}');
      return ended(verdict);
    };
    expect(await reviewOne(older.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'published' });
    expect(older.finished.map((f) => [f.verdict, f.game && 'readiness' in f.game])).toEqual([['published', true], ['published', false]]);
    expect(older.deleted).toEqual([]);
    expect(older.logs.some((line) => line.includes('without it'))).toBe(true);
  }, 60_000);

  it('sends the song its creator picked (2026-12-22: games.preview_song), never one we do not have', () => {
    const listing = { id: 'x', title: 'Sky Hop', length: 'short', moods: ['chill'], category: 'runner', needsVerticalInput: false, engine: 'mMiner', sdk: '1' } as const;
    const fields = { title: 'Sky Hop', moods: ['chill'], length: 'short', category: 'runner', handleMode: false };
    expect(gameFields('Sky Hop', { ...listing, moods: ['chill'], song: 'retro' })).toEqual({ ...fields, song: 'retro' });
    expect(gameFields('Sky Hop', { ...listing, moods: ['chill'], song: 'my-own.mp3' as never })).toEqual(fields);
    expect(OPTIONAL_GAME_FIELDS, 'a database without the column yet: the game goes up without it').toContain('song');
  });

  it('sends the description with the row when the game has one (2026-12-09: games.description)', async () => {
    const listing = { id: 'x', title: 'Sky Hop', length: 'short', moods: ['chill'], category: 'runner', needsVerticalInput: false, engine: 'mMiner', sdk: '1' } as const;
    const fields = { title: 'Sky Hop', moods: ['chill'], length: 'short', category: 'runner', handleMode: false };
    expect(gameFields('Sky Hop', { ...listing, moods: ['chill'], description: 'Hop the clouds.\nMind the gaps.' })).toEqual({ ...fields, description: 'Hop the clouds.\nMind the gaps.' });
    expect(gameFields('Sky Hop', { ...listing, moods: ['chill'], description: '' })).toEqual(fields);
    const { zip } = exampleZip('Tap to swing, let go to fly.');
    const { deps, finished } = fakes({}, zip);
    expect(await reviewOne(deps)).toEqual({ idle: false, id: REVIEW, verdict: 'published' });
    expect(finished[0]?.game?.description).toBe('Tap to swing, let go to fly.');
  }, 60_000);

  it('finishes again without the description, then without the readiness, on a database that takes neither yet', async () => {
    const { zip } = exampleZip('Tap to swing, let go to fly.');
    const older = fakes({}, zip);
    older.deps.jobs.finish = async (id, verdict, reasons, game) => {
      older.finished.push({ id, verdict, reasons, game });
      const unknown = game ? ['description', 'readiness'].find((key) => key in game) : undefined;
      if (unknown) throw new Error(`finish_review answered 400: {"code":"22023","message":"finish_review: game: ${unknown}: not a field of a published game"}`);
      return ended(verdict);
    };
    expect(await reviewOne(older.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'published' });
    expect(older.finished.map((f) => [f.game && 'description' in f.game, f.game && 'readiness' in f.game])).toEqual([[true, true], [false, true], [false, false]]);
    expect(older.logs.filter((line) => line.includes('without it'))).toHaveLength(2);
    expect(older.deleted).toEqual([]);
  }, 60_000);

  it('takes the files back when the account may no longer publish at the finish, or the finish fails', async () => {
    const { zip } = exampleZip();
    const late = fakes({}, zip, undefined, 'refused');
    expect(await reviewOne(late.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'refused' });
    expect(late.deleted.sort()).toEqual(late.puts.map((p) => p.key).sort());
    const failing = fakes({}, zip);
    failing.deps.jobs.finish = async (id, verdict, reasons, game) => {
      failing.finished.push({ id, verdict, reasons, game });
      if (verdict === 'published') throw new Error('finish_review answered 400');
      return ended(verdict);
    };
    expect(await reviewOne(failing.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'error' });
    expect(failing.deleted.length).toBe(failing.puts.length);
    expect(failing.finished.map((f) => f.verdict)).toEqual(['published', 'error']);
  }, 60_000);

  it('2026-12-28, the last finish\'s ANSWER is lost: the game is live, the database refuses the second end, and every file stays; an unreachable database leaves them too; a review that is gone does not', async () => {
    const { zip } = exampleZip();
    const lost = fakes({}, zip);
    // finish_review as the SQL is: it closes a review once, and refuses any other end.
    let row = 'reviewing';
    lost.deps.jobs.finish = async (id, verdict, reasons, game) => {
      lost.finished.push({ id, verdict, reasons, game });
      if (row !== 'reviewing') throw new Error(`finish_review answered 400: {"code":"22023","details":null,"hint":null,"message":"finish_review: ${id} is ${row}, not reviewing"}`);
      row = verdict;
      throw new TypeError('fetch failed');
    };
    expect(await reviewOne(lost.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'error' });
    expect(lost.finished.map((f) => f.verdict)).toEqual(['published', 'error']);
    expect(row).toBe('published');
    expect(lost.puts.length).toBeGreaterThan(5);
    expect(lost.deleted).toEqual([]);
    expect(lost.logs.at(-1)).toContain('its files stay under games/');

    // No answer to either: the review may be live or still open (then it is made again under the same keys).
    const away = fakes({}, zip);
    away.deps.jobs.finish = async () => { throw new TypeError('fetch failed'); };
    await reviewOne(away.deps);
    expect(away.deleted).toEqual([]);

    // The review went meanwhile (Delete my data): nothing of it is left.
    const gone = fakes({}, zip);
    gone.deps.jobs.finish = async (id) => { throw new Error(`finish_review answered 404: {"code":"P0002","details":null,"hint":null,"message":"finish_review: no review ${id}"}`); };
    await reviewOne(gone.deps);
    expect(gone.deleted.sort()).toEqual(gone.puts.map((p) => p.key).sort());
  }, 60_000);

  it('game updates (2026-12-14): an update\'s build goes under its own review\'s folder, the game it updates is the one logged, and the earlier builds finish_review names are cleared (never the new one)', async () => {
    const { zip } = exampleZip();
    const update = fakes({}, zip, undefined, undefined, { game: 'u-0123456789ab', updated: true, stale: ['u-aaaaaaaaaaaa', 'u-8f1e2d3c4b5a', 'u-aaaaaaaaaaaa'] });
    const listed: string[] = [];
    update.deps.bucket.list = async (prefix) => {
      listed.push(prefix);
      return prefix === 'games/u-aaaaaaaaaaaa/' ? ['games/u-aaaaaaaaaaaa/game.js', 'games/u-aaaaaaaaaaaa/index.html', 'games/u-bbbbbbbbbbbb/index.html'] : ['games/u-8f1e2d3c4b5a/index.html'];
    };
    expect(await reviewOne(update.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'published' });
    // The files are this review's own build, whatever game it updates.
    expect(update.puts.every((p) => p.key.startsWith('games/u-8f1e2d3c4b5a/'))).toBe(true);
    // Only the stale build's own files go: once, never this review's build, never a key outside the folder asked for.
    expect(listed).toEqual(['games/u-aaaaaaaaaaaa/']);
    expect(update.deleted).toEqual(['games/u-aaaaaaaaaaaa/game.js', 'games/u-aaaaaaaaaaaa/index.html']);
    expect(update.logs.some((line) => line.includes('published (u-0123456789ab, updated: now plays build u-8f1e2d3c4b5a)'))).toBe(true);

    // A listing that fails leaves the review published; a bucket that cannot list deletes nothing.
    const failing = fakes({}, zip, undefined, undefined, { game: 'u-0123456789ab', updated: true, stale: ['u-aaaaaaaaaaaa'] });
    failing.deps.bucket.list = async () => { throw new Error('R2 list answered 500'); };
    expect(await reviewOne(failing.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'published' });
    expect(failing.deleted).toEqual([]);
    expect(failing.logs.some((line) => line.includes('an earlier build left under games/u-aaaaaaaaaaaa/'))).toBe(true);
    const plain = fakes({}, zip, undefined, undefined, { game: 'u-0123456789ab', updated: true, stale: ['u-aaaaaaaaaaaa'] });
    expect(await reviewOne(plain.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'published' });
    expect(plain.deleted).toEqual([]);

    // An update whose game is held at the finish ends refused: its files are taken back, nothing stale is touched.
    const held = fakes({}, zip, undefined, 'refused', { stale: ['u-aaaaaaaaaaaa'] });
    held.deps.bucket.list = async () => ['games/u-aaaaaaaaaaaa/index.html'];
    expect(await reviewOne(held.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'refused' });
    expect(held.deleted.sort()).toEqual(held.puts.map((p) => p.key).sort());
  }, 120_000);

  it('refuses an account that may not publish, without reading the zip', async () => {
    for (const job of [{ accountOk: false }, { band: 'child' }, { band: null }]) {
      const { deps, finished, puts } = fakes(job, null);
      await reviewOne(deps);
      expect(finished).toEqual([{ id: REVIEW, verdict: 'refused', reasons: [{ reason: 'account' }], game: null }]);
      expect(puts).toEqual([]);
    }
  });

  it('ends in error when the zip is missing or is not the one uploaded', async () => {
    const missing = fakes({}, null);
    await reviewOne(missing.deps);
    expect(missing.finished.map((f) => f.verdict)).toEqual(['error']);
    const { zip } = exampleZip();
    const other = fakes({ sha256: 'f'.repeat(64) }, zip);
    await reviewOne(other.deps);
    expect(other.finished.map((f) => f.verdict)).toEqual(['error']);
    expect(other.puts).toEqual([]);
  });

  it('refuses a file that is not a zip, and a changed build, with nothing put up', async () => {
    const junk = fakes({}, strToU8('not a zip at all'));
    await reviewOne(junk.deps);
    expect(junk.finished).toEqual([{ id: REVIEW, verdict: 'refused', reasons: [{ reason: 'build', text: expect.stringContaining('zip') }], game: null }]);
    const files = { 'index.html': strToU8('<!doctype html><title>x</title>'), 'game.js': strToU8('alert(1)') };
    const changed = fakes({}, zipSync(files));
    await reviewOne(changed.deps);
    expect(changed.finished[0]?.verdict).toBe('refused');
    expect(changed.puts).toEqual([]);
  });

  it('closes a review that failed mid-way as error, and keeps going after a queue failure', async () => {
    const { zip } = exampleZip();
    const broken = fakes({}, zip);
    broken.deps.bucket.put = async () => { throw new Error('R2 is down'); };
    expect(await reviewOne(broken.deps)).toEqual({ idle: false, id: REVIEW, verdict: 'error' });
    expect(broken.finished.map((f) => f.verdict)).toEqual(['error']);

    const stop = new AbortController();
    const waits: number[] = [];
    let calls = 0;
    const flaky = fakes(null, null);
    flaky.deps.jobs.claim = async () => {
      calls += 1;
      if (calls === 1) throw new Error('Supabase is down');
      if (calls === 3) stop.abort();
      return null;
    };
    await run(flaky.deps, { pollSeconds: 10, signal: stop.signal, sleep: async (ms) => { waits.push(ms); } });
    expect(waits).toEqual([20_000, 10_000, 10_000]);
    expect(flaky.logs[0]).toContain('Supabase is down');
  });

  it('serves each kind of file with its type', () => {
    expect(contentTypeOf('game.js')).toBe('text/javascript; charset=utf-8');
    expect(contentTypeOf('assets/a1.GLB')).toBe('model/gltf-binary');
    expect(contentTypeOf('assets/x.bin')).toBe('application/octet-stream');
  });
});

describe('the services', () => {
  const answer = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

  it('reads a claim strictly, and an empty queue as null', () => {
    expect(readJob([])).toBeNull();
    expect(readJob(null)).toBeNull();
    expect(readJob([{ id: REVIEW, user_id: USER, key: 'k', sha256: 's', band: 'adult', account_ok: true }])).toEqual({ id: REVIEW, user: USER, key: 'k', sha256: 's', band: 'adult', accountOk: true });
    expect(readJob({ id: REVIEW, user_id: USER, key: 'k', sha256: 's', band: null, account_ok: 'yes' })).toEqual({ id: REVIEW, user: USER, key: 'k', sha256: 's', band: null, accountOk: false });
    expect(() => readJob([{ id: REVIEW }])).toThrow();
  });

  it('calls claim_review and finish_review with the job secret and the publishable key', async () => {
    const sent: Array<{ url: string; init: RequestInit }> = [];
    const jobs = supabaseJobs({ url: 'https://p.supabase.co/', key: 'pk', secret: 'job-secret', fetch: async (url, init) => { sent.push({ url: String(url), init: init ?? {} }); return answer(sent.length === 1 ? [] : { id: REVIEW, status: 'refused' }); } });
    expect(await jobs.claim()).toBeNull();
    expect(await jobs.finish(REVIEW, 'refused', [{ reason: 'title' }], { title: 'X' })).toEqual({ status: 'refused', game: null, updated: false, stale: [] });
    await jobs.finish(REVIEW, 'error', [], null);
    expect(sent.map((s) => s.url)).toEqual(['https://p.supabase.co/rest/v1/rpc/claim_review', 'https://p.supabase.co/rest/v1/rpc/finish_review', 'https://p.supabase.co/rest/v1/rpc/finish_review']);
    expect(JSON.parse(String(sent[2]!.init.body)).p_reasons).toBeNull();
    expect((sent[0]!.init.headers as Record<string, string>).apikey).toBe('pk');
    expect(JSON.parse(String(sent[1]!.init.body))).toEqual({ p_secret: 'job-secret', p_id: REVIEW, p_verdict: 'refused', p_reasons: [{ reason: 'title' }], p_game: { title: 'X' } });
    const refusing = supabaseJobs({ url: 'https://p.supabase.co', key: 'pk', secret: 'wrong', fetch: async () => answer({ message: 'not allowed' }, 403) });
    await expect(refusing.claim()).rejects.toThrow('403');
  });

  it('game updates: reads what finish_review says of an update (the game, updated, the stale builds: ids of builds only), and nothing from an older database', () => {
    expect(readFinished({ id: REVIEW, status: 'published', game: 'u-0123456789ab', updated: true, stale: ['u-aaaaaaaaaaaa', '../x', 7, 'u-AAAAAAAAAAAA', 'games/u-bbbbbbbbbbbb'] })).toEqual({ status: 'published', game: 'u-0123456789ab', updated: true, stale: ['u-aaaaaaaaaaaa'] });
    expect(readFinished({ id: REVIEW, status: 'published', game: 'u-8f1e2d3c4b5a', title: 'X', reasons: [] })).toEqual({ status: 'published', game: 'u-8f1e2d3c4b5a', updated: false, stale: [] });
    expect(readFinished({ status: 'refused', game: null, updated: 'yes', stale: 'u-aaaaaaaaaaaa' })).toEqual({ status: 'refused', game: null, updated: false, stale: [] });
    expect(() => readFinished({ game: 'u-8f1e2d3c4b5a' })).toThrow('without a status');
    expect(() => readFinished(null)).toThrow('without a status');
  });

  it('game updates: lists a build\'s files page by page, keeping only keys under the prefix asked for', async () => {
    const page = (keys: string[], next?: string) => `<?xml version="1.0"?><ListBucketResult><Name>b</Name>${keys.map((key) => `<Contents><Key>${key}</Key><Size>1</Size></Contents>`).join('')}<IsTruncated>${next ? 'true' : 'false'}</IsTruncated>${next ? `<NextContinuationToken>${next}</NextContinuationToken>` : ''}</ListBucketResult>`;
    expect(readListing(page(['games/u-aaaaaaaaaaaa/a&amp;b.js'], 't1'))).toEqual({ keys: ['games/u-aaaaaaaaaaaa/a&b.js'], next: 't1' });
    expect(readListing(page([]))).toEqual({ keys: [], next: null });
    expect(() => readListing('<Error><Code>AccessDenied</Code></Error>')).toThrow('ListBucketResult');
    const seen: Request[] = [];
    const bucket = r2Bucket({ endpoint: 'https://acc.r2.cloudflarestorage.com/', bucket: 'swipeandplay-media', accessKeyId: 'id', secretAccessKey: 'secret', fetch: async (request) => {
      seen.push(request as Request);
      return answer(seen.length === 1 ? page(['games/u-aaaaaaaaaaaa/game.js', 'games/u-bbbbbbbbbbbb/index.html'], 'next page') : page(['games/u-aaaaaaaaaaaa/index.html']));
    } });
    expect(await bucket.list!('games/u-aaaaaaaaaaaa/')).toEqual(['games/u-aaaaaaaaaaaa/game.js', 'games/u-aaaaaaaaaaaa/index.html']);
    expect(seen.map((r) => r.method)).toEqual(['GET', 'GET']);
    const first = new URL(seen[0]!.url);
    expect(`${first.origin}${first.pathname}`).toBe('https://acc.r2.cloudflarestorage.com/swipeandplay-media');
    expect([first.searchParams.get('list-type'), first.searchParams.get('prefix'), first.searchParams.get('continuation-token')]).toEqual(['2', 'games/u-aaaaaaaaaaaa/', null]);
    expect(new URL(seen[1]!.url).searchParams.get('continuation-token')).toBe('next page');
    expect(seen[0]!.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=id\//);
    const failing = r2Bucket({ endpoint: 'https://acc.r2.cloudflarestorage.com', bucket: 'b', accessKeyId: 'id', secretAccessKey: 'secret', fetch: async () => answer('', 403) });
    await expect(failing.list!('games/u-aaaaaaaaaaaa/')).rejects.toThrow('403');
  });

  it('signs R2 requests, reads a missing object as null', async () => {
    const seen: Request[] = [];
    const bucket = r2Bucket({ endpoint: 'https://acc.r2.cloudflarestorage.com', bucket: 'swipeandplay-media', accessKeyId: 'id', secretAccessKey: 'secret', fetch: async (request) => { seen.push(request as Request); return answer('', seen.length === 1 || seen.length === 4 ? 404 : 200); } });
    expect(await bucket.get('reviews/a b.zip')).toBeNull();
    await bucket.put('games/u-8f1e2d3c4b5a/index.html', strToU8('<html>'), 'text/html; charset=utf-8', GAME_FILE_CACHE_CONTROL);
    expect(seen[0]!.url).toBe('https://acc.r2.cloudflarestorage.com/swipeandplay-media/reviews/a%20b.zip');
    expect(seen[1]!.method).toBe('PUT');
    expect(seen[1]!.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=id\//);
    expect(seen[1]!.headers.get('cache-control')).toBe(GAME_FILE_CACHE_CONTROL);
    await bucket.delete(['games/u-8f1e2d3c4b5a/game.js', 'games/u-8f1e2d3c4b5a/index.html']);
    expect(seen.slice(2).map((r) => r.method)).toEqual(['DELETE', 'DELETE']);
  });

  it('reads the screening as the photo API does, and a person when one or several are likely (unreadable: yes)', () => {
    const output = (one: number, several: number, sexual = 0.01) => ({ answers: {
      sexual: { type: 'noul', noul: sexual }, violence: { type: 'noul', noul: 0.01 }, hate: { type: 'noul', noul: 0.01 }, child: { type: 'noul', noul: 0.01 },
      people: { type: 'choice', probabilities: { none: 1 - one - several, one, several } },
    } });
    expect(photoScreen(output(0.02, 0.01))).toEqual({ approved: true, person: false });
    expect(photoScreen(output(0.9, 0.01))).toEqual({ approved: true, person: true });
    expect(photoScreen(output(0.02, 0.01, 0.8))).toEqual({ approved: false, person: false });
    expect(showsPerson(output(PERSON_AT, 0))).toBe(true);
    expect(showsPerson({})).toBe(true);
    expect(photoScreen({}).approved).toBe(false);
  });

  it('sends only the picture to Workers AI and fails when it does not succeed', async () => {
    const sent: Array<{ url: string; body: unknown }> = [];
    const screen = workersAiScreen({ account: 'acc', token: 'tok', fetch: async (url, init) => { sent.push({ url: String(url), body: JSON.parse(String(init?.body)) }); return answer({ success: sent.length === 1, result: {} }); } });
    const photo = { file: 'assets/a.png', sha256: 'x', mime: 'image/png', bytes: strToU8('png'), use: 'sprite' as const };
    expect(await screen(photo)).toEqual({ approved: false, person: true });
    await expect(screen(photo)).rejects.toThrow('did not succeed');
    expect(sent[0]!.url).toBe('https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/cloudflare/clef');
    expect(sent[0]!.body).toEqual(expect.objectContaining({ images: [{ content_type: 'image/png', base64: expect.any(String) }] }));
  });

  it('names every missing setting', () => {
    expect(readSettings({})).toEqual({ missing: expect.arrayContaining(['SUPABASE_URL', 'REVIEW_JOB_SECRET', 'CF_AI_TOKEN']) });
  });
});
