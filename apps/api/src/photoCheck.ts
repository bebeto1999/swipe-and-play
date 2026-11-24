import { checkFrame, decodePng, isUploadSlotKind, type ArtSlotKind } from '@sap/deck/art';
import { MEDIA_CACHE_CONTROL, PHOTO_MAX_BYTES, isDrawing, screenedPhotoPath } from '@sap/shared';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { readPicture, sha256Hex } from './image';
import { PHOTO_MODEL, readVerdict, screeningInput } from './screen';
import { Unavailable, readProfile, recordCheck, verifyCaller, type Caller, type RecordArgs, type SupabaseTarget } from './supabase';

/**
 * `POST /api/photos/check` (step 37, `engpimg`): a creator's own picture screened before a game with it can
 * be shared. The body is the picture itself (`Content-Type: image/webp` or `image/png`, at most 200 KB),
 * with the player's Supabase session as `Authorization: Bearer <access token>`.
 *
 * 1. The session is verified by Supabase Auth (`/auth/v1/user`), and the player's own profile (read with
 *    the player's token) must say `age_band = 'adult'` and not deleted; an anonymous session passes only
 *    with an adult band (a guest who answered 16 or over at Continue with Google).
 * 2. The bytes: a PNG or WebP by its own signature (the declared type must agree), each side 8 to 1280 px.
 * 3. `record_photo_check(..., 'pending')` as the player with the service's secret opens the screening: the
 *    daily limit (20) is checked there, BEFORE any model call; a verdict already given on the same bytes
 *    stands (no second model call).
 * 4. The model (`screen.ts`): only the picture goes to it. Anything but a clean pass is not approved.
 * 5. Approved: the picture is stored in the R2 bucket at `photos/<user>/<sha256>.<ext>` (immutable, a
 *    year), THEN the screening is closed approved; refused: closed refused with what was flagged (never told
 *    to the player). A model or bucket failure closes it `error` and answers 503 (the app keeps the picture
 *    on the device, as before step 37).
 *
 * Answers: 200 `{verdict: 'approved', key, drawing}` or `{verdict: 'refused'}`; 401 `session`, 403 `not-allowed`,
 * 405 `method`, 413 `too-big`, 415 `not-a-picture`, 422 `not-a-picture` (its size in pixels), 429 `limit`,
 * 503 `unavailable` or `not-configured`.
 *
 * v1.2 step 6 (`crdraw0`): a DRAWING (`@sap/shared` `drawingProblem`: the editor's pixel tool's PNG, at most 64 by
 * 64, every pixel a library palette colour or transparent) may also be checked by a player of 13 to 15 (band
 * `teen`); anything else still needs 16 and over (a teen's photo, or a photo dressed as a drawing: 403). The
 * screening records `drawing` (`record_photo_check`'s `p_drawing`), which the publish checks read for a teen. A
 * drawing is screened exactly like a photo.
 *
 * v2.0 step 6 (`e2artsp`): a v2 ASSET for a pack slot is the same call with `?slot=<kind>` (`@sap/deck/art`
 * `UPLOAD_SLOT_KINDS`: hero, enemy, prop, tile, fx, ui; a layer is pack art). It must be a PNG of the slot's fixed size
 * (`ART_SLOTS`: the checker reads its pixels) and pass every rule of the art spec (`checkFrame`: the byte cap, a clear
 * edge, flat or cel shading, no glow, no soft or drop shadow), AFTER the caller is known and BEFORE the screening opens:
 * a refused frame counts against no daily limit and calls no model. Answers 422 `{error: 'art', issues: [{code,
 * message}]}`, 415 `not-a-picture` for a WebP, 422 `slot` for an unknown kind. Without `slot` (every v1 photo and
 * drawing) nothing here changes: no pixel is read and no art rule applies (`docs/engine-v2/art-spec.md` records what
 * the v1 pictures would score).
 */
export async function handlePhotoCheck(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  const { AI, MEDIA, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, PHOTO_CHECK_SECRET } = env;
  if (!AI || !MEDIA || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const slotParam = new URL(request.url).searchParams.get('slot');
  const slot: ArtSlotKind | null | undefined = slotParam === null ? null : isUploadSlotKind(slotParam) ? slotParam : undefined;
  if (slot === undefined) return problem(422, 'slot');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > PHOTO_MAX_BYTES) return problem(413, 'too-big');

  const bytes = new Uint8Array(await request.arrayBuffer());
  const picture = readPicture(bytes);
  if ('problem' in picture) return picture.problem === 'too-big' ? problem(413, 'too-big') : problem(picture.problem === 'size' ? 422 : 415, 'not-a-picture');
  const declaredType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (declaredType !== picture.type) return problem(415, 'not-a-picture');
  // v1.2 step 6: what the bytes are decides who may check them (a teen: a drawing only).
  const drawing = picture.type === 'image/png' && isDrawing(bytes);

  const target: SupabaseTarget = { url: SUPABASE_URL.replace(/\/+$/, ''), key: SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) };
  const log = deps.log ?? ((line: string) => console.log(line));
  let caller: Caller;
  try {
    const found = await verifyCaller(target, token);
    if (!found) return problem(401, 'session');
    const profile = await readProfile(target, found);
    if (!profile || profile.deleted || !(profile.band === 'adult' || (profile.band === 'teen' && drawing))) return problem(403, 'not-allowed');
    caller = found;
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }

  // v2.0 step 6: a v2 asset for a slot passes the art spec before the screening opens (no limit spent, no model).
  if (slot) {
    if (picture.type !== 'image/png') return problem(415, 'not-a-picture');
    const image = await decodePng(bytes);
    if ('problem' in image) return problem(415, 'not-a-picture');
    const { issues } = checkFrame(image, slot, { bytes: bytes.length });
    if (issues.length) return json(422, { error: 'art', issues: issues.map(({ code, message }) => ({ code, message })) });
  }

  const sha256 = await sha256Hex(bytes);
  const key = screenedPhotoPath(caller.id, sha256, picture.type);
  const record = (verdict: RecordArgs['verdict'], categories: readonly string[] = []) => recordCheck(target, caller, { secret: PHOTO_CHECK_SECRET, sha256, type: picture.type, verdict, categories, model: PHOTO_MODEL, drawing });
  const store = () => MEDIA.put(key, bytes, { httpMetadata: { contentType: picture.type, cacheControl: MEDIA_CACHE_CONTROL }, customMetadata: { sha256 }, sha256 });
  const approved = () => json(200, { verdict: 'approved', key, drawing });
  const refused = () => json(200, { verdict: 'refused' });

  try {
    const opened = await record('pending');
    if ('refused' in opened) return opened.refused === 'limit' ? problem(429, 'limit') : problem(403, 'not-allowed');
    if (opened.key !== key) throw new Unavailable('record_photo_check named another key');
    // The same bytes were screened before: that verdict stands (the stored copy is put back if it went).
    if (opened.verdict === 'approved') {
      if (!(await MEDIA.head(key))) await store();
      return approved();
    }
    if (opened.verdict === 'refused') return refused();

    let verdict;
    let tokens: unknown;
    try {
      const output = await AI.run(PHOTO_MODEL, screeningInput(bytes, picture.type));
      verdict = readVerdict(output);
      tokens = (output as { usage?: { input_tokens?: unknown } } | null)?.usage?.input_tokens;
    } catch {
      await record('error').catch(() => undefined);
      return problem(503, 'unavailable');
    }
    // Numbers only (what the owner tunes and pays by): no player, no key, no picture.
    log(JSON.stringify({ screening: PHOTO_MODEL, approved: verdict.approved, flagged: verdict.categories, scores: verdict.scores, tokens: typeof tokens === 'number' ? tokens : null }));
    if (verdict.approved) {
      try {
        await store();
      } catch {
        await record('error').catch(() => undefined);
        return problem(503, 'unavailable');
      }
    }
    const closed = await record(verdict.approved ? 'approved' : 'refused', verdict.categories);
    if ('refused' in closed) return problem(403, 'not-allowed');
    return verdict.approved ? approved() : refused();
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}
