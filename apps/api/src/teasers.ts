import {
  TEASER_FILE_KEY, TEASER_FORM_FIELDS, TEASER_FORM_OVERHEAD_BYTES, TEASER_ID, TEASER_MEDIA_RULES, TEASER_PIECE_NAME, TEASER_STATUSES, TEASER_UPLOAD_MAX_BYTES,
  TEASERS_PREFIX, parseTeaserFields, teaserPieceKey, type TeaserPieceName,
} from '@sap/shared/teasers';
import { newSealKey, sealPiece, sniffedType } from '@sap/shared/preview';
import { REVIEW_PREFIX } from '@sap/shared';
import type { Deps, Env, MediaBucket } from './env';
import { bearer, json, problem } from './http';
import { PREVIEW_PIECE_TYPE } from './previews';
import { REVIEW_CACHE_CONTROL } from './reviews';
import { Unavailable, readProfile, rpcAs, verifyCaller, type Caller, type SupabaseTarget } from './supabase';

/**
 * `/api/teasers` and `/api/teasers/<id>` (Part 2 of docs/home-b-and-teasers.md, the owner's design of 2026-12-10; the
 * contract: `@sap/shared/teasers`): a creator's teaser about one of their own published games, made of their play of it
 * (the keeper's last run), their face and voice for 16 and over, a track and a sticker. Every call carries the creator's
 * Supabase session. Moments' function (moments.ts) is the pattern, step by step.
 *
 * Part 3 (20261210120000_teasers_more.sql): the clip may be a video the creator chose from their phone (`source=import`,
 * re-recorded by the app at 480x854, at most 15 s), its own sound kept (`sound=yes`) only from 16.
 *
 * `POST /api/teasers` (multipart: `clip`, optionally `face`; the fields `game`, `sticker`, `music`, `corner`, `mirror`,
 * `consent`, `clipMs`, `faceMs`, and Part 3's `source` and `sound`), checked in this order BEFORE anything is stored:
 * 1. the session: a signed-in ACCOUNT, not deleted, whose own profile in the DATABASE says 13 to 15 or 16 and over; the
 *    declared size first (413 before the body is read);
 * 2. the fields: only those names, one each, one file each, the clip always; the sticker and the music from the fixed
 *    lists (no free text anywhere);
 * 3. the age rule from the database's band (never the request's): a face under 16 is refused (403 `age`), and with one,
 *    `consent=yes` and a corner; an imported video's own sound under 16 too (403 `age`: the app sends it without);
 * 4. each piece's cap (`TEASER_MEDIA_RULES`) and the whole: 413;
 * 5. each piece's real container, sniffed from its first bytes (WebM or MP4) against its declared type: 400 `media-type`
 *    (the clip comes from a game's frame: untrusted all the way);
 * 6. the lengths the device's timers give: 400 `media-length` when out of the rules (the review job decodes the real ones);
 * 7. `open_teaser` (the caller's token and the service secret) checks it all again: the account (a handle, not held), the
 *    game being one of the caller's OWN published, visible games (404 `not-found`), at most 3 a day (429 `limit`, a
 *    deleted teaser still counted), an imported video's sound under 16 again (403 `age`); it makes the upload's seal key
 *    place. An import says `source` and `sound` to it; a run says neither (as before Part 3: a run with its sound);
 * 8. each piece is SEALED (part 5b's AES-256-GCM seal, a key made for this upload and kept only in the database) and
 *    stored at `reviews/<user>/teasers/<id>/<name>.sealed`, then `close_teaser` queues it.
 * Answers 202 `{teaser: {id, status}}`; `{error}` 400 (`shape`, `media-type`, `media-missing`, `media-length`), 401
 * `session`, 403 `not-allowed` or `age`, 404 `not-found`, 405 `method`, 413 `too-big`, 429 `limit`, 503 `unavailable` or
 * `not-configured`.
 *
 * `DELETE /api/teasers/<id>`: the caller deletes one of their own teasers, whatever it stands at (`delete_teaser`): its
 * made video and poster (`teasers/<caller>/...`, never another creator's: the key must be under the caller's id) and its
 * sealed pieces leave the bucket. Answers 200 `{deleted: n}` (the files deleted); 401 `session`, 404 `not-found`, 405, 503.
 */
export async function handleTeasers(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  return upload(request, env, deps);
}

export async function handleTeaser(request: Request, env: Env, deps: Deps = {}, id = ''): Promise<Response> {
  if (request.method !== 'DELETE') return problem(405, 'method', { allow: 'DELETE' });
  if (!TEASER_ID.test(id)) return problem(404, 'not-found');
  return remove(request, env, deps, id);
}

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

async function callerOf(request: Request, supabase: SupabaseTarget): Promise<Caller | Response> {
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const caller = await verifyCaller(supabase, token);
  return caller ?? problem(401, 'session');
}

const FIELDS = new Set<string>(TEASER_FORM_FIELDS);

interface Piece { name: TeaserPieceName; type: string; bytes: Uint8Array }

async function upload(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { MEDIA, PHOTO_CHECK_SECRET: secret } = env;
  if (!bearer(request)) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > TEASER_UPLOAD_MAX_BYTES) return problem(413, 'too-big');
  try {
    // 1. Who, and the band from the database (the body is read only after this).
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    if (caller.anonymous) return problem(403, 'not-allowed');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.deleted || (profile.band !== 'adult' && profile.band !== 'teen')) return problem(403, 'not-allowed');

    // 2. The fields: those names once each, one file each, the stickers and tracks from the fixed lists.
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return problem(400, 'shape');
    }
    const files = new Map<TeaserPieceName, File>();
    const seen = new Set<string>();
    for (const [name, value] of form.entries()) {
      if (TEASER_PIECE_NAME.test(name) && typeof value !== 'string' && !files.has(name as TeaserPieceName)) files.set(name as TeaserPieceName, value);
      else if (FIELDS.has(name) && typeof value === 'string' && !seen.has(name)) seen.add(name);
      else return problem(400, 'shape');
    }
    const clip = files.get('clip');
    if (!clip) return problem(400, 'media-missing');
    const fields = parseTeaserFields((name) => {
      const value = form.get(name);
      return typeof value === 'string' ? value : null;
    });
    if (!fields) return problem(400, 'shape');
    const face = files.get('face');

    // 3. The age rule: a face (and its voice) only from 16 and over, with consent, in a corner.
    if (face && (profile.band !== 'adult' || !fields.consent)) return problem(403, 'age');
    if (face && !fields.corner) return problem(400, 'shape');
    // Part 3: an imported video's own sound only from 16 (under 16 the app takes it out: the video and the music only).
    if (fields.source === 'import' && fields.sound && profile.band !== 'adult') return problem(403, 'age');

    // 4. The caps.
    let total = 0;
    for (const [name, file] of files) {
      if (file.size === 0) return problem(400, 'media-missing');
      if (file.size > TEASER_MEDIA_RULES[name].maxBytes) return problem(413, 'too-big');
      total += file.size;
    }
    if (total > TEASER_UPLOAD_MAX_BYTES - TEASER_FORM_OVERHEAD_BYTES) return problem(413, 'too-big');

    // 5. The real container of each piece.
    const pieces: Piece[] = [];
    for (const [name, file] of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = sniffedType(file.type, bytes);
      if (!type || !TEASER_MEDIA_RULES[name].types.includes(type)) return problem(400, 'media-type');
      pieces.push({ name, type, bytes });
    }

    // 6. The lengths as the device timed them (the review job decodes the real ones).
    for (const [name, ms] of [['clip', fields.clipMs], ['face', fields.faceMs]] as const) {
      if (!files.has(name) || ms === null) continue;
      if (ms < TEASER_MEDIA_RULES[name].minMs || ms > TEASER_MEDIA_RULES[name].maxMs) return problem(400, 'media-length');
    }

    // 7. Opened (the account, the creator's own game, the daily limit) before anything is stored.
    const seal = newSealKey();
    const personal = Boolean(face);
    const opened = await rpcAs(supabase, caller, 'open_teaser', {
      p_secret: secret,
      p_upload: {
        game: fields.game, sticker: fields.sticker, music: fields.music, corner: personal ? fields.corner : null, mirror: personal && fields.mirror, consent: personal,
        pieces: pieces.map((p) => ({ name: p.name, type: p.type, bytes: p.bytes.length })), bytes: total, seal,
        // Part 3: only an import says where it came from and whether its sound is kept (a run says neither, as before).
        ...(fields.source === 'import' ? { source: 'import', sound: fields.sound } : {}),
      },
    });
    if ('refused' in opened) {
      if (opened.code === '23514') return problem(429, 'limit');
      if (opened.code === 'P0002') return problem(404, 'not-found');
      if (opened.code === '22023') return problem(400, 'shape');
      return problem(403, opened.hint === 'age' || opened.hint === 'consent' ? 'age' : 'not-allowed');
    }
    const answer = opened.body as { id?: unknown; pieces?: unknown } | null;
    const id = typeof answer?.id === 'string' && TEASER_ID.test(answer.id) ? answer.id : null;
    const keys = Array.isArray(answer?.pieces) ? (answer.pieces as Array<{ name?: unknown; key?: unknown }>) : [];
    if (!id || keys.length !== pieces.length || pieces.some((p) => !keys.some((k) => k.name === p.name && k.key === teaserPieceKey(caller.id, id, p.name)))) {
      throw new Unavailable('open_teaser: an unexpected answer');
    }

    // 8. Sealed and stored, then queued (a store that fails drops the upload and what it stored; it does not count).
    const stored: string[] = [];
    try {
      for (const piece of pieces) {
        const key = teaserPieceKey(caller.id, id, piece.name);
        await MEDIA.put(key, await sealPiece(seal, key, piece.bytes), { httpMetadata: { contentType: PREVIEW_PIECE_TYPE, cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' } });
        stored.push(key);
      }
    } catch {
      if (stored.length) await MEDIA.delete(stored).catch(() => undefined);
      await rpcAs(supabase, caller, 'close_teaser', { p_secret: secret, p_id: id, p_stored: false }).catch(() => undefined);
      return problem(503, 'unavailable');
    }
    const closed = await rpcAs(supabase, caller, 'close_teaser', { p_secret: secret, p_id: id, p_stored: true });
    if ('refused' in closed) return problem(503, 'unavailable');
    const now = (closed.body as { status?: unknown } | null)?.status;
    return json(202, { teaser: { id, status: typeof now === 'string' && (TEASER_STATUSES as readonly string[]).includes(now) ? now : 'queued' } });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

async function remove(request: Request, env: Env, deps: Deps, id: string): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { MEDIA, PHOTO_CHECK_SECRET: secret } = env;
  try {
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    const gone = await rpcAs(supabase, caller, 'delete_teaser', { p_secret: secret, p_id: id });
    if ('refused' in gone) return gone.code === 'P0002' ? problem(404, 'not-found') : gone.code === '42501' ? problem(401, 'session') : problem(503, 'unavailable');
    const row = gone.body as { video?: unknown; poster?: unknown } | null;
    // Only the caller's own made files (the database's answer, checked again here), then the sealed pieces if any are left.
    const own = `${TEASERS_PREFIX}${caller.id}/${id}.`;
    const made = [row?.video, row?.poster].filter((key): key is string => typeof key === 'string' && TEASER_FILE_KEY.test(key) && key.startsWith(own));
    let deleted = 0;
    if (made.length) {
      await MEDIA.delete(made);
      deleted += made.length;
    }
    deleted += await deletePrefix(MEDIA, `${REVIEW_PREFIX}${caller.id}/teasers/${id}/`);
    return json(200, { deleted });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    // The bucket failing after the row went: the files are orphans (teasers/<user>/ of no row; the daily sweep never sees them).
    return problem(503, 'unavailable');
  }
}

async function deletePrefix(bucket: MediaBucket, prefix: string): Promise<number> {
  const page = await bucket.list({ prefix, limit: 100 });
  const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
  if (keys.length) await bucket.delete(keys);
  return keys.length;
}
