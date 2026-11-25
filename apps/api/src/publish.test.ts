import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MEDIA_CACHE_CONTROL, POSTER_MAX_BYTES, blankDrawing, encodeDrawing } from '@sap/shared';
import { PUBLISH_REQUEST_MAX_BYTES, handlePublish, refusalReason } from './publish';
import { COMMENT_MODEL } from './commentFilter';
import { PHOTO_MODEL } from './screen';
import { OTHER, SECRET, USER, cleanAnswer, cleanCommentAnswer, envWith, fakeAi, fakeBucket, fakeSupabase, pngBytes, publishRequest, runnerGame, webpBytes, type FakeUser } from './testing';

const ACCOUNT: FakeUser = { id: USER, band: 'adult', handle: 'robin_r' };
const PHOTO = `photos/${USER}/${'ab'.repeat(32)}.webp`;
const posterData = (bytes: Uint8Array = webpBytes(360, 640)) => `data:image/webp;base64,${Buffer.from(bytes).toString('base64')}`;

/** The model answers: clean text by default; a photo screening answer for the poster when asked about a picture. */
function scriptedAi(text: unknown = cleanCommentAnswer(), picture: unknown = cleanAnswer()) {
  const ai = fakeAi();
  ai.run.mockImplementation(async (model: string, input: Record<string, unknown>) => {
    const answer = Array.isArray(input.images) ? picture : text;
    if (answer instanceof Error) throw answer;
    expect([COMMENT_MODEL, PHOTO_MODEL]).toContain(model);
    return answer;
  });
  return ai;
}

function setup(users: FakeUser[] = [ACCOUNT], options: Parameters<typeof fakeSupabase>[1] = {}, ai = scriptedAi()) {
  const supabase = fakeSupabase(users, options);
  const bucket = fakeBucket();
  const lines: string[] = [];
  const env = envWith({ AI: ai, MEDIA: bucket });
  const publish = (fields: unknown, init: Parameters<typeof publishRequest>[1] = {}) => handlePublish(publishRequest(fields, init), env, { fetch: supabase.fetch, log: (line) => lines.push(line) });
  return { supabase, bucket, ai, lines, env, publish };
}

const read = async (response: Response) => ({ status: response.status, body: (await response.json()) as Record<string, unknown> });
const rpcs = (supabase: ReturnType<typeof fakeSupabase>) => supabase.calls.map((c) => c.path).filter((p) => p.startsWith('/rest/v1/rpc/'));

describe('POST /api/games/publish (v1.2 step 1)', () => {
  it('publishes a clean game from an account: checked, opened, filtered, its poster stored under creator/<id>/, then live', async () => {
    const { supabase, bucket, ai, publish, lines } = setup();
    const answer = await read(await publish({ game: runnerGame(), poster: posterData() }));
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ verdict: 'live', id: 'c-abcdefghij', creator: 'robin_r', publishedAt: '2026-11-23T12:00:00+00:00' });
    const key = answer.body.poster as string;
    expect(key).toMatch(/^creator\/c-abcdefghij\/poster\.[0-9a-f]{8}\.webp$/);
    expect(bucket.objects.get(key)?.options).toMatchObject({ httpMetadata: { contentType: 'image/webp', cacheControl: MEDIA_CACHE_CONTROL } });
    expect(supabase.publishes[0]).toMatchObject({ user: USER, game: 'c-abcdefghij', verdict: 'passed', poster: key });
    // The title, then the other words: one model call each, with nothing of the player in them.
    expect(ai.run).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(ai.run.mock.calls[0])).toContain('Ice Dash');
    expect(JSON.stringify(ai.run.mock.calls[1])).toContain('Ouch!');
    expect(JSON.stringify(ai.run.mock.calls)).not.toMatch(new RegExp(`${USER}|robin_r|c-abcdefghij`));
    // The player's own token on every Supabase call; the secret to the two RPCs only.
    for (const call of supabase.calls) expect(call.authorization).toBe(`Bearer token-${USER}`);
    expect(supabase.calls.filter((c) => (c.body as { p_secret?: string } | undefined)?.p_secret === SECRET).map((c) => c.path)).toEqual(['/rest/v1/rpc/open_publish', '/rest/v1/rpc/close_publish']);
    // Numbers only in the log.
    expect(lines.join('\n')).not.toMatch(/Ice Dash|Ouch|robin_r/);
  });

  it('refuses no session, a forged one, the wrong method, an unreadable body and a bad poster', async () => {
    const { publish, supabase } = setup();
    expect((await read(await publish({ game: runnerGame() }, { token: null }))).status).toBe(401);
    expect((await read(await publish({ game: runnerGame() }, { token: 'token-nobody' }))).status).toBe(401);
    expect(await read(await publish(null, { method: 'GET' }))).toEqual({ status: 405, body: { error: 'method' } });
    expect((await read(await publish(null, { raw: '{not json' }))).body).toEqual({ error: 'fields' });
    expect((await read(await publish({ game: 'x' }))).body).toEqual({ error: 'fields' });
    expect((await read(await publish({ game: runnerGame(), poster: 'data:image/gif;base64,R0lGOD' }))).body).toEqual({ error: 'fields' });
    expect((await read(await publish({ game: runnerGame(), poster: `data:image/webp;base64,${Buffer.from('not a picture').toString('base64')}` }))).body).toEqual({ error: 'fields' });
    expect((await read(await publish({ game: runnerGame(), poster: 'x'.repeat(300_000) }))).status).toBe(413);
    expect(rpcs(supabase)).toEqual([]);
  });

  it('answers not-configured without its bindings or secret', async () => {
    const supabase = fakeSupabase([ACCOUNT]);
    for (const env of [envWith({ AI: undefined }), envWith({ MEDIA: undefined }), envWith({ PHOTO_CHECK_SECRET: undefined }), envWith({ SUPABASE_URL: undefined })]) {
      expect((await read(await handlePublish(publishRequest({ game: runnerGame() }), env, { fetch: supabase.fetch }))).body).toEqual({ error: 'not-configured' });
    }
  });

  it('guests cannot publish for everyone: an anonymous session and a deleted account are refused (account) before anything opens', async () => {
    for (const user of [{ id: USER, anonymous: true, band: 'adult' as const }, { id: USER, band: 'adult' as const, deleted: true }]) {
      const { publish, supabase, ai } = setup([user]);
      expect(await read(await publish({ game: runnerGame() }))).toEqual({ status: 200, body: { verdict: 'refused', reason: 'account' } });
      expect(rpcs(supabase)).toEqual([]);
      expect(ai.run).not.toHaveBeenCalled();
    }
  });

  it('v1.2 step 3: takes the variant params (a double-jump runner with a shield, a three-lane tap game with hold notes) and refuses a made-up value (game) before anything opens', async () => {
    const live = setup();
    expect((await read(await live.publish({ game: runnerGame({ params: { speed: 6, move: 'double-jump', obstacles: 'towers', powerup: 'shield' } }) }))).body).toMatchObject({ verdict: 'live' });
    const tap = setup();
    const tapGame = runnerGame({
      template: 'tap-timing',
      assets: { hero: '/library/tap-timing/hero/beach.svg', target: '/library/tap-timing/target/beach.svg', hit: '/library/tap-timing/hit/soft.wav' },
      params: { lanes: 'three', holds: true },
      texts: { title: 'Ice Dash' },
      levels: [{ pattern: 'steady', seed: 1 }],
    });
    expect((await read(await tap.publish({ game: tapGame }))).body).toMatchObject({ verdict: 'live' });
    const { publish, supabase } = setup();
    for (const params of [{ move: 'fly' }, { powerup: 'laser' }, { obstacles: 3 }]) {
      expect((await read(await publish({ game: runnerGame({ params }) }))).body, JSON.stringify(params)).toEqual({ verdict: 'refused', reason: 'game' });
    }
    expect((await read(await publish({ game: { ...tapGame, params: { holds: 'yes' } } }))).body).toEqual({ verdict: 'refused', reason: 'game' });
    expect(rpcs(supabase)).toEqual([]);
  });

  it('v1.2 step 4: takes painted levels and rule cards, refuses a broken painting or a half-made card (game) before anything opens', async () => {
    const painted = runnerGame({
      levels: [{ pattern: 'flat', seed: 1, pieces: [{ at: 2, kind: 'crate' }, { at: 5.5, kind: 'gap' }, { at: 8, kind: 'coins' }] }],
      rules: [{ when: 'time', value: 10, effect: 'sky', to: 'night' }, { when: 'coins', value: 4, effect: 'boss', cooldown: 20 }],
    });
    expect((await read(await setup().publish({ game: painted, poster: posterData() }))).body).toMatchObject({ verdict: 'live' });
    const { publish, supabase } = setup();
    for (const broken of [
      { levels: [{ pattern: 'flat', seed: 1, pieces: [{ at: 2.25, kind: 'crate' }] }] },
      { levels: [{ pattern: 'flat', seed: 1, pieces: [{ at: 2, kind: 'laser' }] }] },
      { rules: [{ when: 'time', value: 10 }] },
      { rules: [{ when: 'time', value: 10, effect: 'wind', to: 'left' }] },
    ]) {
      expect((await read(await publish({ game: runnerGame(broken) }))).body, JSON.stringify(broken)).toEqual({ verdict: 'refused', reason: 'game' });
    }
    expect(rpcs(supabase)).toEqual([]);
  });

  it('v1.2 step 4, the request’s size limits: the biggest painted game a creator can make goes through with a full poster; a game past 64 KB is refused, a request past the cap is 413', async () => {
    // Five 30 s levels of 32 things each (160, the game's most) and eight cards: what the editor can make at most.
    const spots = Array.from({ length: 32 }, (_, i) => 2 + i * 0.5);
    const kinds = ['crate', 'row', 'tower', 'gap', 'coins', 'shield', 'magnet', 'slow'];
    const levels = Array.from({ length: 5 }, (_, l) => ({ pattern: 'hills', seed: 100 + l, pieces: spots.map((at, i) => ({ at, kind: kinds[(i + l) % kinds.length] })) }));
    const rules = Array.from({ length: 8 }, (_, i) => ({ when: 'coins', value: 10 + i, effect: 'power', to: 'magnet', cooldown: 120 }));
    const biggest = runnerGame({ levels, rules, length: 'medium' });
    const fullPoster = `data:image/webp;base64,${Buffer.from(webpBytes(360, 640, 'VP8L', POSTER_MAX_BYTES - 64)).toString('base64')}`;
    const body = JSON.stringify({ game: biggest, poster: fullPoster });
    expect(new TextEncoder().encode(body).length).toBeLessThan(PUBLISH_REQUEST_MAX_BYTES);
    expect((await read(await setup().publish({ game: biggest, poster: fullPoster }))).body).toMatchObject({ verdict: 'live' });
    // Past the game's own cap (64 KB): refused as a game before anything opens.
    const tooBig = { ...biggest, filler: 'x'.repeat(70_000) };
    const { publish, supabase } = setup();
    expect((await read(await publish({ game: tooBig }))).body).toEqual({ verdict: 'refused', reason: 'game' });
    expect(rpcs(supabase)).toEqual([]);
    expect((await read(await publish({ game: { ...biggest, filler: 'x'.repeat(PUBLISH_REQUEST_MAX_BYTES) } }))).status).toBe(413);
  });

  it('validates the game with the template schema: a broken game is refused (game), a device picture or a teen’s checked picture (picture), nothing opened', async () => {
    const { publish, supabase } = setup();
    expect((await read(await publish({ game: runnerGame({ params: { speed: 99 } }) }))).body).toEqual({ verdict: 'refused', reason: 'game' });
    expect((await read(await publish({ game: runnerGame({ template: 'nope' }) }))).body).toEqual({ verdict: 'refused', reason: 'game' });
    expect((await read(await publish({ game: runnerGame({ preview: { clip: 'x.mp4' } }) }))).body).toEqual({ verdict: 'refused', reason: 'game' });
    expect((await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: 'photo:p-abcdefghij' } }) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
    expect(rpcs(supabase)).toEqual([]);
    const teen = setup([{ id: USER, band: 'teen', handle: 'tia_t' }]);
    expect((await read(await teen.publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: PHOTO } }) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
    expect(rpcs(teen.supabase)).toEqual([]);
  });

  it('checks every picture against its screening verdict in SQL: an unscreened or another player’s picture is refused (picture) before the model runs', async () => {
    const { publish, ai, supabase } = setup();
    expect((await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: PHOTO } }) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
    const other = `photos/${OTHER}/${'cd'.repeat(32)}.webp`;
    expect((await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: other } }) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
    expect(ai.run).not.toHaveBeenCalled();
    expect(supabase.publishes).toEqual([]);
  });

  it('a game with an approved picture is published, and its poster (which shows the picture) is screened like a photo first', async () => {
    const { publish, supabase, ai, bucket } = setup();
    supabase.rows.push({ user: USER, key: PHOTO, sha256: 'ab'.repeat(32), verdict: 'approved', categories: [] });
    const answer = await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: PHOTO } }), poster: posterData() }));
    expect(answer.body).toMatchObject({ verdict: 'live' });
    expect(ai.run.mock.calls.map((call) => call[0])).toEqual([COMMENT_MODEL, COMMENT_MODEL, PHOTO_MODEL]);
    expect(bucket.objects.size).toBe(1);
  });

  describe('v1.2 step 6: a teen (13 to 15) publishes a DRAWING, never a photo', () => {
    const TEEN: FakeUser = { id: USER, band: 'teen', handle: 'tia_t' };
    const drawn = () => {
      const d = blankDrawing(32);
      for (let i = 0; i < 40; i += 1) d.pixels[200 + i] = 9;
      return encodeDrawing(d);
    };
    const keyOf = async (bytes: Uint8Array) => `photos/${USER}/${createHash('sha256').update(bytes).digest('hex')}.png`;

    it('a checked drawing goes live: read back from the bucket, checked as a drawing, its screening a drawing’s in SQL, the poster screened', async () => {
      const bytes = drawn();
      const key = await keyOf(bytes);
      const { publish, supabase, bucket, ai } = setup([TEEN]);
      await bucket.put(key, bytes);
      supabase.rows.push({ user: USER, key, sha256: key.slice(-68, -4), verdict: 'approved', categories: [], drawing: true });
      const answer = await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: key } }), poster: posterData() }));
      expect(answer.body).toMatchObject({ verdict: 'live' });
      expect(bucket.get).toHaveBeenCalledWith(key);
      expect(ai.run.mock.calls.map((call) => call[0])).toEqual([COMMENT_MODEL, COMMENT_MODEL, PHOTO_MODEL]);
    });

    it('a photo dressed as a drawing (its stored bytes are no drawing), or a key the bucket lacks, is refused (picture) before anything opens', async () => {
      const photo = pngBytes(64, 64);
      const key = await keyOf(photo);
      const { publish, supabase, bucket, ai } = setup([TEEN]);
      await bucket.put(key, photo);
      supabase.rows.push({ user: USER, key, sha256: key.slice(-68, -4), verdict: 'approved', categories: [], drawing: true });
      for (const runner of [key, await keyOf(drawn())]) {
        expect((await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner } }) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      }
      expect(rpcs(supabase)).toEqual([]);
      expect(ai.run).not.toHaveBeenCalled();
    });

    it('SQL refuses a drawing whose screening was not recorded as one (picture); an account without a band is refused at once', async () => {
      const bytes = drawn();
      const key = await keyOf(bytes);
      const { publish, supabase, bucket } = setup([TEEN]);
      await bucket.put(key, bytes);
      supabase.rows.push({ user: USER, key, sha256: key.slice(-68, -4), verdict: 'approved', categories: [], drawing: false });
      expect((await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: key } }) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      expect(supabase.publishes).toEqual([]);
      const unknown = setup([{ id: USER, band: null, handle: 'x_y' }]);
      await unknown.bucket.put(key, bytes);
      expect((await read(await unknown.publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: key } }) }))).body).toEqual({ verdict: 'refused', reason: 'picture' });
      expect(rpcs(unknown.supabase)).toEqual([]);
    });

    it('an adult’s photo is unchanged: no bucket read, the photo rule as before', async () => {
      const { publish, supabase, bucket } = setup();
      supabase.rows.push({ user: USER, key: PHOTO, sha256: 'ab'.repeat(32), verdict: 'approved', categories: [] });
      expect((await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: PHOTO } }) }))).body).toMatchObject({ verdict: 'live' });
      expect(bucket.get).not.toHaveBeenCalled();
    });
  });

  it('a poster of a picture game that the screening does not approve is left out; the game still goes live', async () => {
    const flagged = cleanAnswer({ violence: { type: 'noul', noul: 0.9 } });
    const { publish, supabase, bucket } = setup([ACCOUNT], {}, scriptedAi(cleanCommentAnswer(), flagged));
    supabase.rows.push({ user: USER, key: PHOTO, sha256: 'ab'.repeat(32), verdict: 'approved', categories: [] });
    const answer = await read(await publish({ game: runnerGame({ assets: { ...(runnerGame().assets as object), runner: PHOTO } }), poster: posterData() }));
    expect(answer.body).toMatchObject({ verdict: 'live', poster: null });
    expect(bucket.objects.size).toBe(0);
    expect(supabase.publishes[0]?.poster).toBeNull();
  });

  it('runs the title and the words through the comment filter: the word list refuses without a model call (title), the model refuses the words (words); the attempt closes refused, nothing is published', async () => {
    const words = setup();
    expect((await read(await words.publish({ game: runnerGame({ title: 'Add me on snapchat', texts: { title: 'Ice Dash' } }) }))).body).toEqual({ verdict: 'refused', reason: 'title' });
    expect(words.ai.run).not.toHaveBeenCalled();
    expect(words.supabase.publishes[0]).toMatchObject({ verdict: 'refused', reason: 'title' });
    expect(words.supabase.published['c-abcdefghij']).toBeUndefined();

    const flagged = setup([ACCOUNT], {}, scriptedAi());
    flagged.ai.run.mockImplementation(async (_model: string, input: Record<string, unknown>) => (JSON.stringify(input).includes('Ouch!') ? cleanCommentAnswer({ insult: { type: 'noul', noul: 0.93 } }) : cleanCommentAnswer()));
    expect((await read(await flagged.publish({ game: runnerGame() }))).body).toEqual({ verdict: 'refused', reason: 'words' });
    expect(flagged.supabase.publishes[0]).toMatchObject({ verdict: 'refused', reason: 'words' });
    expect(flagged.bucket.objects.size).toBe(0);
  });

  it('v2.0 step 9: refuses another game’s name without a model call, naming it (title, then words); the attempt closes refused under its field; the log names the listed name, never the creator’s words', async () => {
    const titled = setup();
    const answer = await read(await titled.publish({ game: runnerGame({ title: 'Flappy Bird 2', texts: { title: 'Flappy Bird 2' } }) }));
    expect(answer).toEqual({
      status: 200,
      body: { verdict: 'refused', reason: 'title', names: [{ name: 'Flappy Bird', kind: 'game', field: 'title', message: 'Flappy Bird is the name of a game by .GEARS: pick your own name.' }] },
    });
    expect(titled.ai.run).not.toHaveBeenCalled();
    expect(rpcs(titled.supabase)).toEqual(['/rest/v1/rpc/open_publish', '/rest/v1/rpc/close_publish']);
    expect(titled.supabase.publishes[0]).toMatchObject({ verdict: 'refused', reason: 'title' });
    expect(titled.supabase.published['c-abcdefghij']).toBeUndefined();
    expect(titled.bucket.objects.size).toBe(0);
    expect(titled.lines).toEqual([JSON.stringify({ publish: 'names', field: 'title', names: ['Flappy Bird'] })]);

    // The start card's title is a name (field words).
    const words = setup();
    const said = await read(await words.publish({ game: runnerGame({ texts: { title: 'Mighty Eagle Run', gameover: 'Ouch' } }) }));
    expect(said.body).toMatchObject({ verdict: 'refused', reason: 'words', names: [{ name: 'Mighty Eagle', kind: 'character', field: 'words' }] });
    expect(words.supabase.publishes[0]).toMatchObject({ verdict: 'refused', reason: 'words' });
    expect(words.ai.run).not.toHaveBeenCalled();

    // An ordinary title that only looks close goes on to the filter and live.
    const fine = setup();
    expect((await read(await fine.publish({ game: runnerGame({ title: 'Hill Climb Racer', texts: { title: 'Hill Climb Racer' } }) }))).body).toMatchObject({ verdict: 'live' });
    // Names, not sentences (2026-11-25): a game-over line may mention a game; the text filter still reads it.
    const sentence = setup();
    expect((await read(await sentence.publish({ game: runnerGame({ texts: { title: 'Ice Dash', gameover: 'Mario wins on the Xbox' } }) }))).body).toMatchObject({ verdict: 'live' });
    expect(sentence.ai.run).toHaveBeenCalled();
  });

  it('fails closed: an uncertain answer refuses, a model out of reach answers unavailable (the attempt closed as an error)', async () => {
    const uncertain = setup([ACCOUNT], {}, scriptedAi({ answers: {} }));
    expect((await read(await uncertain.publish({ game: runnerGame() }))).body).toEqual({ verdict: 'refused', reason: 'title' });
    const down = setup([ACCOUNT], {}, scriptedAi(new Error('neurons used up')));
    expect(await read(await down.publish({ game: runnerGame() }))).toEqual({ status: 503, body: { error: 'unavailable' } });
    expect(down.supabase.publishes[0]?.verdict).toBe('error');
    const offline = setup([ACCOUNT], { down: true });
    expect((await read(await offline.publish({ game: runnerGame() }))).status).toBe(503);
  });

  it('the SQL’s refusals come back as calm reasons: another player’s id (owner), a pulled game (paused), a removed one (removed), the daily limit (limit)', async () => {
    const owner = setup([ACCOUNT], { published: { 'c-abcdefghij': { owner: OTHER } } });
    expect((await read(await owner.publish({ game: runnerGame() }))).body).toEqual({ verdict: 'refused', reason: 'owner' });
    const paused = setup([ACCOUNT], { published: { 'c-abcdefghij': { owner: USER, status: 'review', reported: true } } });
    expect((await read(await paused.publish({ game: runnerGame() }))).body).toEqual({ verdict: 'refused', reason: 'paused' });
    const removed = setup([ACCOUNT], { published: { 'c-abcdefghij': { owner: USER, status: 'hidden' } } });
    expect((await read(await removed.publish({ game: runnerGame() }))).body).toEqual({ verdict: 'refused', reason: 'removed' });
    const limit = setup([ACCOUNT], { publishLimit: 1 });
    expect((await read(await limit.publish({ game: runnerGame() }))).body).toMatchObject({ verdict: 'live' });
    expect((await read(await limit.publish({ game: runnerGame({ id: 'c-bcdefghijk' }) }))).body).toEqual({ verdict: 'refused', reason: 'limit' });
    expect(limit.ai.run).toHaveBeenCalledTimes(2);
  });

  it('reads a refusal’s category from its message', () => {
    expect(refusalReason({ refused: true, code: '23514', message: 'publish limit' })).toBe('limit');
    expect(refusalReason({ refused: true, code: '42501', message: 'open_publish: paused: the game x waits' })).toBe('paused');
    expect(refusalReason({ refused: true, code: '22023', message: 'open_publish: game: title is too long' })).toBe('game');
    expect(refusalReason({ refused: true, code: '22023', message: 'open_publish: picture: assets.runner has no approved check' })).toBe('picture');
    expect(refusalReason({ refused: true, code: '42501', message: 'open_publish: only the publish function opens a publish' })).toBe('account');
  });
});

describe('the text templates publish through the same checks (v1.2 step 2)', () => {
  const quizGame = () =>
    runnerGame({
      template: 'quiz',
      version: '1.0.0',
      title: 'Space Quiz',
      assets: { backdrop: '/library/quiz/backdrop/neon.svg', right: '/library/quiz/right/chip.wav' },
      params: { timer: 10 },
      texts: { title: 'Space Quiz' },
      levels: [{ pattern: 'quiz', seed: 1 }],
      content: { kind: 'quiz', questions: [{ text: 'Which planet is red?', answers: ['Mars', 'Venus'], correct: 0 }, { text: 'Which planet has rings?', answers: ['Saturn', 'Mercury'], correct: 0 }] },
    });
  const storyGame = (scenes?: unknown) =>
    runnerGame({
      template: 'story',
      version: '1.0.0',
      title: 'The Key',
      assets: Object.fromEntries([...['outside', 'inside', 'night', 'hero', 'friend'].map((slot) => [slot, `/library/story/${slot}/beach.svg`]), ['choose', '/library/story/choose/soft.wav']]),
      params: { timer: 10 },
      texts: { title: 'The Key' },
      levels: [{ pattern: 'story', seed: 1 }],
      content: {
        kind: 'story',
        scenes: scenes ?? [
          { id: 's1', place: 'outside', who: 'hero', text: 'A key on the sand.', choices: [{ text: 'Take it', to: 's2' }, { text: 'Leave it', to: 's3' }] },
          { id: 's2', place: 'inside', text: 'It opens a secret door.', ending: 'good' },
          { id: 's3', place: 'night', text: 'The tide takes it away.', ending: 'other' },
        ],
      },
    });

  it('a quiz from a teen account with library art goes live; its questions and answers reach the filter', async () => {
    const teen: FakeUser = { id: USER, band: 'teen', handle: 'robin_r' };
    const { ai, publish } = setup([teen]);
    const answer = await read(await publish({ game: quizGame() }));
    expect(answer.body).toMatchObject({ verdict: 'live' });
    expect(ai.run).toHaveBeenCalledTimes(2);
    const words = (ai.run.mock.calls[1]?.[1] as { state?: { text?: string } } | undefined)?.state?.text;
    expect(words?.split('\n').slice(0, 3)).toEqual(['Which planet is red?', 'Mars', 'Venus']);
  });

  it('a story whose words are refused stays a draft (reason words); a broken graph is refused before SQL (reason game)', async () => {
    const { publish, supabase } = setup([ACCOUNT], {}, scriptedAi());
    const rude = storyGame([
      { id: 's1', place: 'outside', text: 'A key on the sand.', choices: [{ text: 'add me on snapchat', to: 's2' }, { text: 'Leave it', to: 's3' }] },
      { id: 's2', place: 'inside', text: 'It opens a door.', ending: 'good' },
      { id: 's3', place: 'night', text: 'Gone.', ending: 'other' },
    ]);
    expect((await read(await publish({ game: rude }))).body).toMatchObject({ verdict: 'refused', reason: 'words' });
    const lost = storyGame([
      { id: 's1', place: 'outside', text: 'A key.', choices: [{ text: 'Take it', to: 's2' }, { text: 'Leave it', to: 'nowhere' }] },
      { id: 's2', place: 'inside', text: 'A door.', ending: 'good' },
      { id: 's3', place: 'night', text: 'Gone.', ending: 'other' },
    ]);
    const before = rpcs(supabase).length;
    expect((await read(await publish({ game: lost }))).body).toMatchObject({ verdict: 'refused', reason: 'game' });
    expect(rpcs(supabase).length, 'no SQL for a game the template refuses').toBe(before);
    expect((await read(await publish({ game: storyGame() }))).body).toMatchObject({ verdict: 'live' });
  });
});
