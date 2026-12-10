import {
  PREVIEW_FORM_OVERHEAD_BYTES, PREVIEW_MEDIA_NAME, PREVIEW_MEDIA_RULES, PREVIEW_STATUSES, PREVIEW_UPLOAD_MAX_BYTES, checkPreviewEdit, mediaKindOf, newSealKey,
  previewPieceKey, sealPiece, sniffedType, type PreviewMediaInfo,
} from '@sap/shared/preview';
import { REVIEW_PREFIX } from '@sap/shared';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { REVIEW_CACHE_CONTROL } from './reviews';
import { Unavailable, readProfile, rpcAs, verifyCaller, type Caller, type SupabaseTarget } from './supabase';

/**
 * `/api/reviews/<review id>/preview` (part 5b, the owner's decisions of 2026-12-09; the contract: docs/preview-editor.md
 * "How it travels" and `@sap/shared/preview`): the short preview a creator made in the Studio, sent with Publish as a
 * second request keyed by the review the first one opened. Every call carries the player's Supabase session.
 *
 * `POST` (multipart: `edit` = the edit list as JSON text; one file per piece, `game`, `face-0` .. `face-3`, `voice`;
 * `consent=yes` with a face or a voice), checked in this order BEFORE anything is stored:
 * 1. the session (Supabase Auth): a signed-in ACCOUNT, not deleted, whose own profile says 13 to 15 or 16 and over; the
 *    declared size first (413 before the body is read);
 * 2. the fields: only those names, one file each, the game band always;
 * 3. the age rule from the DATABASE's band (never the request's): a face or a voice file under 16 is refused (403 `age`),
 *    and with one, `consent=yes` (403 `age`, the contract's one code for both);
 * 4. each piece's cap (`PREVIEW_MEDIA_RULES`) and the whole (`PREVIEW_UPLOAD_MAX_BYTES`): 413;
 * 5. each piece's real container, sniffed from its first bytes (WebM, MP4, Ogg) against its declared type: 400 `media-type`;
 * 6. `checkPreviewEdit` with that band and those types and sizes (400 with the first problem's code; the music id
 *    included); the lengths are checked by the review job, which decodes the pieces;
 * 7. `open_preview` (the caller's token and the service secret) checks again: the review is the caller's (404) and still
 *    open or published within the hour (409 `decided`), the age band and consent again, at most
 *    `PREVIEW_UPLOADS_PER_DAY` a day (429 `limit`, nothing stored); it makes the upload's seal key place;
 * 8. each piece is SEALED (AES-256-GCM, `sealPiece`, a key made for this upload and kept only in the database) and stored
 *    at `reviews/<user>/previews/<job>/<name>.sealed`: the media bucket's public address serves any key it holds, so a
 *    face or a voice that was not screened yet is never stored as it came; then `close_preview` queues it. A preview the
 *    same review sent earlier and the job did not make yet is replaced (its pieces deleted here).
 * Answers 202 `{preview: {id, status: 'queued'}}`; `{error}` 400 (a problem code, `shape` for a body that is not a form),
 * 401 `session`, 403 `not-allowed` or `age`, 404 `not-found`, 405 `method`, 409 `decided`, 413 `too-big`, 429 `limit`,
 * 503 `unavailable` or `not-configured`.
 *
 * `GET`: where the review's preview stands (`my_preview`): 200 `{preview: {status, reason, video, poster, at}}` or
 * `{preview: null}` when it has none. The review job makes it once the review is published (tools/review preview.ts).
 */
export const PREVIEW_PIECE_TYPE = 'application/octet-stream';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

export async function handlePreview(request: Request, env: Env, deps: Deps = {}, reviewId = ''): Promise<Response> {
  if (request.method !== 'POST' && request.method !== 'GET') return problem(405, 'method', { allow: 'GET, POST' });
  if (!UUID.test(reviewId)) return problem(404, 'not-found');
  return request.method === 'POST' ? upload(request, env, deps, reviewId) : status(request, env, deps, reviewId);
}

async function callerOf(request: Request, supabase: SupabaseTarget): Promise<Caller | Response> {
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const caller = await verifyCaller(supabase, token);
  return caller ?? problem(401, 'session');
}

const yes = (value: FormDataEntryValue | null): boolean => value === 'yes' || value === 'true' || value === 'on';

interface Piece { name: string; kind: 'game' | 'face' | 'voice'; type: string; bytes: Uint8Array }

async function upload(request: Request, env: Env, deps: Deps, reviewId: string): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { MEDIA, PHOTO_CHECK_SECRET: secret } = env;
  if (!bearer(request)) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > PREVIEW_UPLOAD_MAX_BYTES + PREVIEW_FORM_OVERHEAD_BYTES) return problem(413, 'too-big');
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
    const files = new Map<string, File>();
    let editText: string | null = null;
    for (const [name, value] of form.entries()) {
      if (name === 'edit' && typeof value === 'string' && editText === null) editText = value;
      else if (name === 'consent' && typeof value === 'string') continue;
      else if (PREVIEW_MEDIA_NAME.test(name) && typeof value !== 'string' && !files.has(name)) files.set(name, value);
      else return problem(400, typeof value === 'string' || PREVIEW_MEDIA_NAME.test(name) ? 'shape' : 'media-unused');
    }
    if (editText === null) return problem(400, 'shape');
    if (!files.has('game')) return problem(400, 'media-missing');

    // 3. The age rule: a face or a voice FILE only from 16 and over, and only with consent.
    const personal = [...files.keys()].some((name) => name !== 'game');
    if (personal && (profile.band !== 'adult' || !yes(form.get('consent')))) return problem(403, 'age');

    // 4. The caps.
    let total = editText.length;
    for (const [name, file] of files) {
      const kind = mediaKindOf(name);
      if (!kind || file.size > PREVIEW_MEDIA_RULES[kind].maxBytes || file.size === 0) return problem(file.size === 0 ? 400 : 413, file.size === 0 ? 'media-missing' : 'too-big');
      total += file.size;
    }
    if (total > PREVIEW_UPLOAD_MAX_BYTES) return problem(413, 'too-big');

    // 5. The real container of each piece.
    const pieces: Piece[] = [];
    const media: Record<string, PreviewMediaInfo> = {};
    for (const [name, file] of files) {
      const kind = mediaKindOf(name);
      if (!kind) return problem(400, 'media-kind');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = sniffedType(file.type, bytes);
      if (!type || !PREVIEW_MEDIA_RULES[kind].types.includes(type)) return problem(400, 'media-type');
      pieces.push({ name, kind, type, bytes });
      media[name] = { type, bytes: bytes.length };
    }

    // 6. The edit list, as the contract checks it, with the database's band and the pieces' own types.
    let raw: unknown;
    try {
      raw = JSON.parse(editText);
    } catch {
      return problem(400, 'shape');
    }
    const checked = checkPreviewEdit(raw, { band: profile.band, media });
    if (!checked.ok) return json(400, { error: checked.problems[0]?.code ?? 'shape', problems: checked.problems });

    // 7. Opened (the review, the band and consent again, the daily limit) before anything is stored.
    const seal = newSealKey();
    const opened = await rpcAs(supabase, caller, 'open_preview', {
      p_secret: secret,
      p_review: reviewId,
      p_upload: { edit: checked.edit, pieces: pieces.map((p) => ({ name: p.name, type: p.type, bytes: p.bytes.length })), bytes: total, seal, consent: personal },
    });
    if ('refused' in opened) {
      if (opened.code === '23514') return problem(429, 'limit');
      if (opened.code === 'P0002') return problem(404, 'not-found');
      if (opened.code === '55000') return problem(409, 'decided');
      if (opened.code === '22023') return problem(400, 'shape');
      return problem(403, opened.hint === 'age' || opened.hint === 'consent' ? 'age' : 'not-allowed');
    }
    const answer = opened.body as { id?: unknown; pieces?: unknown; replaced?: unknown } | null;
    const id = typeof answer?.id === 'string' && UUID.test(answer.id) ? answer.id : null;
    const keys = Array.isArray(answer?.pieces) ? (answer.pieces as Array<{ name?: unknown; key?: unknown }>) : [];
    if (!id || keys.length !== pieces.length || pieces.some((p) => !keys.some((k) => k.name === p.name && k.key === previewPieceKey(caller.id, id, p.name)))) {
      throw new Unavailable('open_preview: an unexpected answer');
    }

    // 8. Sealed and stored, then queued (a store that fails drops the upload and what it stored).
    const stored: string[] = [];
    try {
      for (const piece of pieces) {
        const key = previewPieceKey(caller.id, id, piece.name);
        await MEDIA.put(key, await sealPiece(seal, key, piece.bytes), { httpMetadata: { contentType: PREVIEW_PIECE_TYPE, cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' } });
        stored.push(key);
      }
    } catch {
      if (stored.length) await MEDIA.delete(stored).catch(() => undefined);
      await rpcAs(supabase, caller, 'close_preview', { p_secret: secret, p_id: id, p_stored: false }).catch(() => undefined);
      return problem(503, 'unavailable');
    }
    const closed = await rpcAs(supabase, caller, 'close_preview', { p_secret: secret, p_id: id, p_stored: true });
    if ('refused' in closed) return problem(503, 'unavailable');
    // The pieces of a preview this one replaced (never made: the job had not claimed it, or it will find it replaced).
    const replaced = Array.isArray(answer?.replaced) ? (answer.replaced as unknown[]).filter((r): r is string => typeof r === 'string' && UUID.test(r)) : [];
    for (const old of replaced) await deletePrefix(MEDIA, `${REVIEW_PREFIX}${caller.id}/previews/${old}/`).catch(() => undefined);
    const now = (closed.body as { status?: unknown } | null)?.status;
    return json(202, { preview: { id, status: typeof now === 'string' && (PREVIEW_STATUSES as readonly string[]).includes(now) ? now : 'queued' } });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

async function deletePrefix(bucket: NonNullable<Env['MEDIA']>, prefix: string): Promise<void> {
  const page = await bucket.list({ prefix, limit: 100 });
  const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
  if (keys.length) await bucket.delete(keys);
}

async function status(request: Request, env: Env, deps: Deps, reviewId: string): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase) return problem(503, 'not-configured');
  try {
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    const read = await rpcAs(supabase, caller, 'my_preview', { p_review: reviewId });
    if ('refused' in read) return read.code === '42501' ? problem(401, 'session') : problem(404, 'not-found');
    const row = read.body as Record<string, unknown> | null;
    if (!row || typeof row !== 'object' || typeof row.status !== 'string') return json(200, { preview: null });
    const text = (value: unknown) => (typeof value === 'string' ? value : null);
    return json(200, { preview: { status: row.status, reason: text(row.reason), video: text(row.video), poster: text(row.poster), at: text(row.at) } });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}
