import {
  MOMENT_CORNERS, MOMENT_FILE_KEY, MOMENT_FORM_FIELDS, MOMENT_FORM_OVERHEAD_BYTES, MOMENT_ID, MOMENT_MEDIA_RULES, MOMENT_PIECE_NAME, MOMENT_STATUSES,
  MOMENT_UPLOAD_MAX_BYTES, MOMENTS_PREFIX, isMomentKind, momentPieceKey, type MomentPieceName,
} from '@sap/shared/moments';
import { newSealKey, sealPiece, sniffedType } from '@sap/shared/preview';
import { REVIEW_PREFIX } from '@sap/shared';
import type { Deps, Env, MediaBucket } from './env';
import { bearer, json, problem } from './http';
import { PREVIEW_PIECE_TYPE } from './previews';
import { REVIEW_CACHE_CONTROL } from './reviews';
import { Unavailable, readProfile, rpcAs, verifyCaller, type Caller, type SupabaseTarget } from './supabase';

/**
 * `/api/moments` and `/api/moments/<id>` (part 6, "Share my run", the owner's design of 2026-12-09; the contract:
 * `@sap/shared/moments`): a player's moment, the last 10 seconds of a great run kept by the game's frame, with their face
 * and voice for 16 and over. Every call carries the player's Supabase session.
 *
 * `POST /api/moments` (multipart: `clip`, optionally `face`; the fields `game`, `score`, `kind`, `corner`, `mirror`,
 * `consent`, `clipMs`, `faceMs`), checked in this order BEFORE anything is stored:
 * 1. the session: a signed-in ACCOUNT, not deleted, whose own profile in the DATABASE says 13 to 15 or 16 and over; the
 *    declared size first (413 before the body is read);
 * 2. the fields: only those names, one file each, the clip always, the score a number;
 * 3. the age rule from the database's band (never the request's): a face under 16 is refused (403 `age`), and with one,
 *    `consent=yes` and a corner;
 * 4. each piece's cap (`MOMENT_MEDIA_RULES`) and the whole: 413;
 * 5. each piece's real container, sniffed from its first bytes (WebM or MP4) against its declared type: 400 `media-type`
 *    (the clip comes from a game's frame, which may be a creator's code: it is untrusted all the way);
 * 6. the lengths the device's timers give (`clipMs`, `faceMs`): 400 `media-length` when out of the rules; the review job
 *    decodes each piece to its end and refuses one whose real length is not (`media`);
 * 7. `open_moment` (the caller's token and the service secret) checks it all again and decides the CLAIM itself: the
 *    player's handle, a published game, and the run's score being the player's best, the game's record or a top-3 place
 *    of this week, set within the last 20 minutes (it reads `game_records`, `weekly_bests` and `game_bests`; the
 *    request's `kind` is only a hint): 409 `claim`; the same run twice: 409 `posted`; at most 3 a day: 429 `limit`. It
 *    writes the caption from what is true and makes the upload's seal key place;
 * 8. each piece is SEALED (part 5b's AES-256-GCM seal, a key made for this upload and kept only in the database) and
 *    stored at `reviews/<user>/moments/<id>/<name>.sealed`, then `close_moment` queues it.
 * Answers 202 `{moment: {id, status, kind, caption}}`; `{error}` 400 (`shape`, `media-type`, `media-missing`,
 * `media-length`), 401 `session`, 403 `not-allowed` or `age`, 404 `not-found`, 405 `method`, 409 `claim` or `posted`,
 * 413 `too-big`, 429 `limit`, 503 `unavailable` or `not-configured`.
 *
 * `DELETE /api/moments/<id>`: the caller deletes one of their own moments, whatever it stands at (`delete_moment`): its
 * made video and poster (`moments/<caller>/...`, never another player's: the key must be under the caller's id) and its
 * sealed pieces leave the bucket. Answers 200 `{deleted: n}` (the files deleted); 401 `session`, 404 `not-found`, 405,
 * 503.
 */
export async function handleMoments(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  return upload(request, env, deps);
}

export async function handleMoment(request: Request, env: Env, deps: Deps = {}, id = ''): Promise<Response> {
  if (request.method !== 'DELETE') return problem(405, 'method', { allow: 'DELETE' });
  if (!MOMENT_ID.test(id)) return problem(404, 'not-found');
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

const yes = (value: FormDataEntryValue | null): boolean => value === 'yes' || value === 'true' || value === 'on';
const FIELDS = new Set<string>(MOMENT_FORM_FIELDS);
/** A number field as the device sent it, or null (absent); NaN when it does not read. */
function numberField(value: FormDataEntryValue | null): number | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value.trim())) return Number.NaN;
  return Number(value.trim());
}

interface Piece { name: MomentPieceName; type: string; bytes: Uint8Array }

async function upload(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { MEDIA, PHOTO_CHECK_SECRET: secret } = env;
  if (!bearer(request)) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MOMENT_UPLOAD_MAX_BYTES) return problem(413, 'too-big');
  try {
    // 1. Who, and the band from the database (the body is read only after this).
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    if (caller.anonymous) return problem(403, 'not-allowed');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.deleted || (profile.band !== 'adult' && profile.band !== 'teen')) return problem(403, 'not-allowed');

    // 2. The fields.
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return problem(400, 'shape');
    }
    const files = new Map<MomentPieceName, File>();
    const seen = new Set<string>();
    for (const [name, value] of form.entries()) {
      if (MOMENT_PIECE_NAME.test(name) && typeof value !== 'string' && !files.has(name as MomentPieceName)) files.set(name as MomentPieceName, value);
      else if (FIELDS.has(name) && typeof value === 'string' && !seen.has(name)) seen.add(name);
      else return problem(400, 'shape');
    }
    const clip = files.get('clip');
    if (!clip) return problem(400, 'media-missing');
    const game = form.get('game');
    const score = numberField(form.get('score'));
    if (typeof game !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(game) || score === null || !Number.isFinite(score)) return problem(400, 'shape');
    const kindHint = form.get('kind');
    const hint = typeof kindHint === 'string' && isMomentKind(kindHint) ? kindHint : null;
    const face = files.get('face');
    const cornerText = form.get('corner');
    const corner = typeof cornerText === 'string' && (MOMENT_CORNERS as readonly string[]).includes(cornerText) ? cornerText : null;

    // 3. The age rule: a face (and its voice) only from 16 and over, with consent, in a corner.
    if (face && (profile.band !== 'adult' || !yes(form.get('consent')))) return problem(403, 'age');
    if (face && !corner) return problem(400, 'shape');

    // 4. The caps.
    let total = 0;
    for (const [name, file] of files) {
      if (file.size === 0) return problem(400, 'media-missing');
      if (file.size > MOMENT_MEDIA_RULES[name].maxBytes) return problem(413, 'too-big');
      total += file.size;
    }
    if (total > MOMENT_UPLOAD_MAX_BYTES - MOMENT_FORM_OVERHEAD_BYTES) return problem(413, 'too-big');

    // 5. The real container of each piece.
    const pieces: Piece[] = [];
    for (const [name, file] of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = sniffedType(file.type, bytes);
      if (!type || !MOMENT_MEDIA_RULES[name].types.includes(type)) return problem(400, 'media-type');
      pieces.push({ name, type, bytes });
    }

    // 6. The lengths as the device timed them (the review job decodes the real ones).
    for (const [name, field] of [['clip', 'clipMs'], ['face', 'faceMs']] as const) {
      if (!files.has(name)) continue;
      const ms = numberField(form.get(field));
      if (ms === null) continue;
      if (!Number.isFinite(ms) || ms < MOMENT_MEDIA_RULES[name].minMs || ms > MOMENT_MEDIA_RULES[name].maxMs) return problem(400, 'media-length');
    }

    // 7. Opened (the account, the game, the claim, the same run, the daily limit) before anything is stored.
    const seal = newSealKey();
    const personal = Boolean(face);
    const opened = await rpcAs(supabase, caller, 'open_moment', {
      p_secret: secret,
      p_upload: {
        game, score, kind: hint, corner: personal ? corner : null, mirror: personal && yes(form.get('mirror')), consent: personal,
        pieces: pieces.map((p) => ({ name: p.name, type: p.type, bytes: p.bytes.length })), bytes: total, seal,
      },
    });
    if ('refused' in opened) {
      if (opened.code === '23514') return problem(429, 'limit');
      if (opened.code === 'P0002') return problem(404, 'not-found');
      if (opened.code === '55000') return problem(409, opened.hint === 'posted' ? 'posted' : 'claim');
      if (opened.code === '22023') return problem(400, 'shape');
      return problem(403, opened.hint === 'age' || opened.hint === 'consent' ? 'age' : 'not-allowed');
    }
    const answer = opened.body as { id?: unknown; kind?: unknown; caption?: unknown; pieces?: unknown } | null;
    const id = typeof answer?.id === 'string' && MOMENT_ID.test(answer.id) ? answer.id : null;
    const keys = Array.isArray(answer?.pieces) ? (answer.pieces as Array<{ name?: unknown; key?: unknown }>) : [];
    if (!id || keys.length !== pieces.length || pieces.some((p) => !keys.some((k) => k.name === p.name && k.key === momentPieceKey(caller.id, id, p.name)))) {
      throw new Unavailable('open_moment: an unexpected answer');
    }

    // 8. Sealed and stored, then queued (a store that fails drops the upload and what it stored; it does not count).
    const stored: string[] = [];
    try {
      for (const piece of pieces) {
        const key = momentPieceKey(caller.id, id, piece.name);
        await MEDIA.put(key, await sealPiece(seal, key, piece.bytes), { httpMetadata: { contentType: PREVIEW_PIECE_TYPE, cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' } });
        stored.push(key);
      }
    } catch {
      if (stored.length) await MEDIA.delete(stored).catch(() => undefined);
      await rpcAs(supabase, caller, 'close_moment', { p_secret: secret, p_id: id, p_stored: false }).catch(() => undefined);
      return problem(503, 'unavailable');
    }
    const closed = await rpcAs(supabase, caller, 'close_moment', { p_secret: secret, p_id: id, p_stored: true });
    if ('refused' in closed) return problem(503, 'unavailable');
    const now = (closed.body as { status?: unknown } | null)?.status;
    const kind = answer && isMomentKind(answer.kind) ? answer.kind : null;
    const caption = typeof answer?.caption === 'string' ? answer.caption : null;
    return json(202, { moment: { id, status: typeof now === 'string' && (MOMENT_STATUSES as readonly string[]).includes(now) ? now : 'queued', kind, caption } });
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
    const gone = await rpcAs(supabase, caller, 'delete_moment', { p_secret: secret, p_id: id });
    if ('refused' in gone) return gone.code === 'P0002' ? problem(404, 'not-found') : gone.code === '42501' ? problem(401, 'session') : problem(503, 'unavailable');
    const row = gone.body as { video?: unknown; poster?: unknown } | null;
    // Only the caller's own made files (the database's answer, checked again here), then the sealed pieces if any are left.
    const own = `${MOMENTS_PREFIX}${caller.id}/${id}.`;
    const made = [row?.video, row?.poster].filter((key): key is string => typeof key === 'string' && MOMENT_FILE_KEY.test(key) && key.startsWith(own));
    let deleted = 0;
    if (made.length) {
      await MEDIA.delete(made);
      deleted += made.length;
    }
    deleted += await deletePrefix(MEDIA, `${REVIEW_PREFIX}${caller.id}/moments/${id}/`);
    return json(200, { deleted });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    // The bucket failing after the row went: the files are orphans the owner's sweep finds (moments/<user>/ of no row).
    return problem(503, 'unavailable');
  }
}

async function deletePrefix(bucket: MediaBucket, prefix: string): Promise<number> {
  const page = await bucket.list({ prefix, limit: 100 });
  const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
  if (keys.length) await bucket.delete(keys);
  return keys.length;
}
