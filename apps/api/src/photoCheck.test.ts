import { describe, expect, it, vi } from 'vitest';
import { DRAWING_PALETTE, MEDIA_CACHE_CONTROL, PHOTO_MAX_BYTES, blankDrawing, encodeDrawing, hexRgb, pngOf } from '@sap/shared';
import { handlePhotoCheck } from './photoCheck';
import { PHOTO_MODEL } from './screen';
import { OTHER, SECRET, USER, checkRequest, cleanAnswer, envWith, fakeAi, fakeBucket, fakeSupabase, pngBytes, webpBytes, type FakeUser } from './testing';
import { sha256Hex } from './image';

const ADULT: FakeUser = { id: USER, band: 'adult' };

async function run(bytes: Uint8Array, options: { users?: FakeUser[]; answer?: unknown; request?: Parameters<typeof checkRequest>[1]; limit?: number; down?: boolean; env?: Parameters<typeof envWith>[0] } = {}) {
  const supabase = fakeSupabase(options.users ?? [ADULT], { ...(options.limit !== undefined ? { limit: options.limit } : {}), ...(options.down ? { down: true } : {}) });
  const ai = fakeAi(options.answer === undefined ? cleanAnswer() : options.answer);
  const bucket = fakeBucket();
  const log = vi.fn();
  const env = envWith({ AI: ai, MEDIA: bucket, ...options.env });
  const response = await handlePhotoCheck(checkRequest(bytes, options.request), env, { fetch: supabase.fetch, log });
  const body = (await response.json()) as Record<string, unknown>;
  return { response, body, supabase, ai, bucket, log, env };
}

describe('POST /api/photos/check (step 37): the request', () => {
  it('answers POST only, and says so', async () => {
    const response = await handlePhotoCheck(checkRequest(pngBytes(64, 64), { method: 'GET' }), envWith());
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('is not configured without its bindings, its Supabase values or its secret', async () => {
    for (const missing of ['AI', 'MEDIA', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'PHOTO_CHECK_SECRET'] as const) {
      const response = await handlePhotoCheck(checkRequest(pngBytes(64, 64)), envWith({ [missing]: undefined }));
      expect(response.status, missing).toBe(503);
      expect(await response.json()).toEqual({ error: 'not-configured' });
    }
  });

  it('wants a live session: none, a malformed one or one Supabase refuses is 401, before anything else is read', async () => {
    expect((await run(pngBytes(64, 64), { request: { token: null } })).response.status).toBe(401);
    const expired = await run(pngBytes(64, 64), { request: { token: 'token-nobody' } });
    expect(expired.response.status).toBe(401);
    expect(expired.body).toEqual({ error: 'session' });
    expect(expired.ai.run).not.toHaveBeenCalled();
  });

  it('refuses over 200 KB (413), what is not a PNG or WebP or says another type (415), and a side under 8 or over 1280 px (422)', async () => {
    expect((await run(pngBytes(64, 64, PHOTO_MAX_BYTES))).response.status).toBe(413);
    expect((await run(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), { request: { type: 'image/png' } })).response.status).toBe(415);
    expect((await run(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(60).fill(1)]), { request: { type: 'image/jpeg' } })).response.status).toBe(415);
    expect((await run(pngBytes(64, 64), { request: { type: 'image/webp' } })).response.status).toBe(415);
    expect((await run(new Uint8Array(), {})).response.status).toBe(415);
    for (const [w, h] of [[4, 64], [64, 1281], [3000, 3000]] as const) {
      const { response, ai } = await run(pngBytes(w, h));
      expect(response.status, `${w}x${h}`).toBe(422);
      expect(ai.run).not.toHaveBeenCalled();
    }
  });

  it('is for players of 16 and over: a teen, no band, a deleted profile, an anonymous guest without a band are 403, and no model runs', async () => {
    for (const user of [
      { id: USER, band: 'teen' },
      { id: USER, band: null },
      { id: USER, band: 'adult', deleted: true },
      { id: USER, anonymous: true, band: null },
    ] satisfies FakeUser[]) {
      const { response, body, ai, bucket, supabase } = await run(pngBytes(64, 64), { users: [user] });
      expect(response.status, JSON.stringify(user)).toBe(403);
      expect(body).toEqual({ error: 'not-allowed' });
      expect(ai.run).not.toHaveBeenCalled();
      expect(bucket.objects.size).toBe(0);
      expect(supabase.rows).toEqual([]);
    }
  });

  it('takes an anonymous session that declared 16 or over (a guest who pressed Continue with Google)', async () => {
    const { response, body } = await run(pngBytes(64, 64), { users: [{ id: USER, anonymous: true, band: 'adult' }] });
    expect(response.status).toBe(200);
    expect(body.verdict).toBe('approved');
  });
});

describe('POST /api/photos/check: drawings (v1.2 step 6)', () => {
  const TEEN: FakeUser = { id: USER, band: 'teen' };
  /** A 32 by 32 drawing from the tool: a few palette pixels on transparent. */
  const drawing = () => {
    const pixels = blankDrawing(32);
    for (let i = 0; i < 64; i += 1) pixels.pixels[100 + i] = i % 7;
    return encodeDrawing(pixels);
  };

  it('a teen’s drawing is screened like a photo, stored, and recorded as a drawing', async () => {
    const bytes = drawing();
    const sha = await sha256Hex(bytes);
    const { response, body, supabase, ai, bucket } = await run(bytes, { users: [TEEN] });
    expect(response.status).toBe(200);
    expect(body).toEqual({ verdict: 'approved', key: `photos/${USER}/${sha}.png`, drawing: true });
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(bucket.objects.get(`photos/${USER}/${sha}.png`)?.bytes).toEqual(bytes);
    expect(supabase.rows).toEqual([{ user: USER, key: `photos/${USER}/${sha}.png`, sha256: sha, verdict: 'approved', categories: [], drawing: true }]);
    const records = supabase.calls.filter((call) => call.path === '/rest/v1/rpc/record_photo_check').map((call) => call.body as Record<string, unknown>);
    expect(records.map((r) => r.p_drawing)).toEqual([true, true]);
  });

  it('a teen’s drawing the model flags is refused like a photo (one calm verdict, nothing stored)', async () => {
    const { response, body, bucket } = await run(drawing(), { users: [TEEN], answer: cleanAnswer({ hate: { type: 'noul', noul: 0.9 } }) });
    expect(response.status).toBe(200);
    expect(body).toEqual({ verdict: 'refused' });
    expect(bucket.objects.size).toBe(0);
  });

  it('a teen’s photo, or a photo dressed as a drawing (off the palette, too big, compressed), is 403 before any model', async () => {
    const [r, g, b] = hexRgb(DRAWING_PALETTE[1] as string);
    const offPalette = pngOf({ width: 16, height: 16, colourType: 6 }, Uint8Array.from(Array.from({ length: 16 }, () => [0, ...Array.from({ length: 16 }, () => [r, (g + 9) & 255, b, 255]).flat()]).flat()));
    for (const bytes of [pngBytes(64, 64), offPalette, encodeDrawing(blankDrawing(96))]) {
      const { response, body, ai, supabase } = await run(bytes, { users: [TEEN] });
      expect(response.status).toBe(403);
      expect(body).toEqual({ error: 'not-allowed' });
      expect(ai.run).not.toHaveBeenCalled();
      expect(supabase.rows).toEqual([]);
    }
    expect((await run(webpBytes(32, 32), { users: [TEEN], request: { type: 'image/webp' } })).response.status).toBe(403);
  });

  it('an adult’s drawing is recorded as a drawing too; a guest without a band still gets 403', async () => {
    const adult = await run(drawing());
    expect(adult.body.drawing).toBe(true);
    expect(adult.supabase.rows[0]?.drawing).toBe(true);
    expect((await run(drawing(), { users: [{ id: USER, anonymous: true, band: null }] })).response.status).toBe(403);
  });
});

describe('POST /api/photos/check: the screening', () => {
  it('approves a clean picture: stored at photos/<user>/<sha256>.<ext>, immutable, then recorded approved, as the player with the secret', async () => {
    const bytes = webpBytes(512, 384, 'VP8X');
    const sha = await sha256Hex(bytes);
    const { response, body, bucket, supabase, ai } = await run(bytes, { request: { type: 'image/webp' } });
    expect(response.status).toBe(200);
    expect(body).toEqual({ verdict: 'approved', key: `photos/${USER}/${sha}.webp`, drawing: false });
    const stored = bucket.objects.get(`photos/${USER}/${sha}.webp`);
    expect(stored?.bytes).toEqual(bytes);
    expect(stored?.options).toEqual({ httpMetadata: { contentType: 'image/webp', cacheControl: MEDIA_CACHE_CONTROL }, customMetadata: { sha256: sha }, sha256: sha });
    expect(supabase.rows).toEqual([{ user: USER, key: `photos/${USER}/${sha}.webp`, sha256: sha, verdict: 'approved', categories: [], drawing: false }]);
    // Every Supabase call carries the player's own token and the publishable key; the recorder the secret.
    for (const call of supabase.calls) expect(call.authorization).toBe(`Bearer token-${USER}`);
    const records = supabase.calls.filter((call) => call.path === '/rest/v1/rpc/record_photo_check').map((call) => call.body as Record<string, unknown>);
    expect(records.map((r) => r.p_verdict)).toEqual(['pending', 'approved']);
    expect(records.every((r) => r.p_secret === SECRET && r.p_model === PHOTO_MODEL && r.p_sha256 === sha)).toBe(true);
    // The model saw the picture and the questions only: nothing about the player.
    expect(ai.run).toHaveBeenCalledTimes(1);
    const [model, input] = ai.run.mock.calls[0] as [string, Record<string, unknown>];
    expect(model).toBe('@cf/cloudflare/clef');
    expect(Object.keys(input).sort()).toEqual(['images', 'model', 'questions', 'state']);
    expect(JSON.stringify(input)).not.toContain(USER);
  });

  it('logs the scores only (no player id, no key)', async () => {
    const { log } = await run(pngBytes(64, 64));
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({ screening: PHOTO_MODEL, approved: true, flagged: [] });
    expect(line).not.toContain(USER);
    expect(line).not.toContain('photos/');
  });

  it('refuses a flagged picture without saying why: nothing stored, recorded refused with what was flagged', async () => {
    const cases: Array<[Record<string, unknown>, string[]]> = [
      [{ sexual: { type: 'noul', noul: 0.92 } }, ['sexual']],
      [{ violence: { type: 'noul', noul: 0.4 } }, ['violence']],
      [{ hate: { type: 'noul', noul: 0.25 } }, ['hate']],
      [{ child: { type: 'noul', noul: 0.6 } }, ['child']],
      [{ people: { type: 'choice', choice: 'several', probabilities: { none: 0.05, one: 0.15, several: 0.8 }, confidence: 0.7 } }, ['people']],
    ];
    for (const [override, categories] of cases) {
      const { response, body, bucket, supabase } = await run(pngBytes(64, 64), { answer: cleanAnswer(override) });
      expect(response.status).toBe(200);
      expect(body, JSON.stringify(override)).toEqual({ verdict: 'refused' });
      expect(bucket.put).not.toHaveBeenCalled();
      expect(supabase.rows.map((row) => [row.verdict, row.categories])).toEqual([['refused', categories]]);
    }
  });

  it('fails closed: an answer missing, malformed or out of range is not approved (uncertain)', async () => {
    const malformed: unknown[] = [
      null,
      'yes it is fine',
      {},
      { answers: {} },
      cleanAnswer({ child: undefined }),
      cleanAnswer({ hate: { type: 'noul', noul: '0.01' } }),
      cleanAnswer({ sexual: { type: 'noul', noul: 1.5 } }),
      cleanAnswer({ violence: { type: 'choice', noul: 0.01 } }),
      cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.3, one: 0.3 } } }),
      cleanAnswer({ people: { type: 'choice', probabilities: { none: 0.9, one: 0.9, several: 0.01 } } }),
    ];
    for (const answer of malformed) {
      const { body, bucket, supabase } = await run(pngBytes(64, 64), { answer });
      expect(body, JSON.stringify(answer)).toEqual({ verdict: 'refused' });
      expect(bucket.put).not.toHaveBeenCalled();
      expect(supabase.rows[0]?.categories).toContain('uncertain');
    }
  });

  it('a model failure is "unavailable" (503): recorded as an error, nothing stored, so the app keeps the picture on the device', async () => {
    const { response, body, bucket, supabase } = await run(pngBytes(64, 64), { answer: new Error('daily free allocation used up') });
    expect(response.status).toBe(503);
    expect(body).toEqual({ error: 'unavailable' });
    expect(bucket.put).not.toHaveBeenCalled();
    expect(supabase.rows.map((row) => row.verdict)).toEqual(['error']);
  });

  it('a bucket failure is 503 too, recorded as an error: never approved without its stored copy', async () => {
    const bucket = fakeBucket();
    bucket.put.mockRejectedValueOnce(new Error('R2 down'));
    const { response, supabase } = await run(pngBytes(64, 64), { env: { MEDIA: bucket } });
    expect(response.status).toBe(503);
    expect(supabase.rows.map((row) => row.verdict)).toEqual(['error']);
  });

  it('the daily limit (in SQL) is 429 before any model call', async () => {
    const { response, body, ai } = await run(pngBytes(64, 64), { limit: 0 });
    expect(response.status).toBe(429);
    expect(body).toEqual({ error: 'limit' });
    expect(ai.run).not.toHaveBeenCalled();
  });

  it('a recorder that refuses the secret (a wrong or rotated secret) is 403, and no model runs', async () => {
    const { response, ai } = await run(pngBytes(64, 64), { env: { PHOTO_CHECK_SECRET: 'a-rotated-secret-that-supabase-no-longer-lists' } });
    expect(response.status).toBe(403);
    expect(ai.run).not.toHaveBeenCalled();
  });

  it('Supabase out of reach is 503', async () => {
    expect((await run(pngBytes(64, 64), { down: true })).response.status).toBe(503);
  });

  it('the same bytes again: the verdict stands, no second model call; a lost copy is stored again', async () => {
    const supabase = fakeSupabase([ADULT]);
    const ai = fakeAi();
    const bucket = fakeBucket();
    const env = envWith({ AI: ai, MEDIA: bucket });
    const bytes = pngBytes(100, 100);
    const first = (await (await handlePhotoCheck(checkRequest(bytes), env, { fetch: supabase.fetch, log: () => undefined })).json()) as { key: string };
    bucket.objects.clear();
    const again = await handlePhotoCheck(checkRequest(bytes), env, { fetch: supabase.fetch, log: () => undefined });
    expect(await again.json()).toEqual({ verdict: 'approved', key: first.key, drawing: false });
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(bucket.objects.has(first.key)).toBe(true);
    expect(supabase.rows).toHaveLength(1);
  });

  it('each player’s pictures are keyed under that player', async () => {
    const supabase = fakeSupabase([ADULT, { id: OTHER, band: 'adult' }]);
    const env = envWith();
    const bytes = pngBytes(64, 64);
    const mine = (await (await handlePhotoCheck(checkRequest(bytes), env, { fetch: supabase.fetch, log: () => undefined })).json()) as { key: string };
    const theirs = (await (await handlePhotoCheck(checkRequest(bytes, { token: `token-${OTHER}` }), env, { fetch: supabase.fetch, log: () => undefined })).json()) as { key: string };
    expect(mine.key.startsWith(`photos/${USER}/`)).toBe(true);
    expect(theirs.key.startsWith(`photos/${OTHER}/`)).toBe(true);
  });
});
