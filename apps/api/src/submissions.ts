import { SUBMISSION_FORM_OVERHEAD_BYTES, SUBMISSION_MAX_BYTES, SUBMISSION_PREFIX, inspectZip, submissionFieldIssues, submissionKey, type SubmissionFields } from '@sap/shared';
import { submissionTitleProblem } from '@sap/shared/names';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { sha256Hex } from './image';
import { Unavailable, closeSubmission, mySubmissions, openSubmission, readProfile, verifyCaller, type Caller, type SupabaseTarget } from './supabase';

/**
 * `/api/submissions` (step 41, `u70s587`): developer submissions on the web origin (Cloudflare Pages
 * Functions of the `swipeandplay` project; docs/submissions.md). Every call carries the player's Supabase
 * session as `Authorization: Bearer <access token>`.
 *
 * `POST` (multipart/form-data: `title`, `moods` (repeated), `length`, `category`, `note`, `rights=yes`,
 * `rules=yes`, and the zip as `build`):
 * 1. the session is verified by Supabase Auth; the caller must be a signed-in ACCOUNT (an anonymous session
 *    is refused even with an adult band: uploads are up to 15 MB) whose own profile says adult, not deleted;
 * 2. the fields (`@sap/shared` `submissionFieldIssues`) and the zip (`inspectZip`: a zip, at most 15 MB, the
 *    checker's limits, no path that climbs out, an index.html) are checked BEFORE anything is recorded;
 * 3. `open_submission` (the caller's token and the service secret) checks again and enforces the daily
 *    limit (3) before the zip is stored; the same zip again answers its submission (stored once);
 * 4. the zip goes to the media bucket at `submissions/<user>/<sha256>.zip` (never served by the app, no
 *    client key; docs/submissions.md "Where the zip lives"), then `close_submission` puts it in review.
 * Answers 200 `{submission: {id, status, reused}}`; `{error}` 401 `session`, 403 `not-allowed`, 405
 * `method`, 413 `too-big`, 422 `fields` (with `fields`, the names) or `zip` (with `problem`, an `inspectZip`
 * code), 429 `limit`, 503 `unavailable` or `not-configured`.
 *
 * `GET`: the caller's list (`my_submissions`: its uploaded builds and its creator games), any signed-in
 * player (guests' creator games included). 200 `{submissions: [...]}`.
 *
 * `DELETE`: the caller's zips under `submissions/<user>/` (Delete my data calls it first). 200 `{deleted}`.
 */
export const SUBMISSION_CACHE_CONTROL = 'private, no-store';
export const DELETE_PAGE_SIZE = 1000;
export const DELETE_MAX_PAGES = 10;

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

export async function handleSubmissions(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method === 'POST') return upload(request, env, deps);
  if (request.method === 'GET') return list(request, env, deps);
  if (request.method === 'DELETE') return remove(request, env, deps);
  return problem(405, 'method', { allow: 'GET, POST, DELETE' });
}

/** The verified caller, or the answer that refuses it. */
async function callerOf(request: Request, supabase: SupabaseTarget): Promise<Caller | Response> {
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const caller = await verifyCaller(supabase, token);
  return caller ?? problem(401, 'session');
}

const formText = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

const yes = (value: string): boolean => value === 'yes' || value === 'true' || value === 'on';

async function upload(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { MEDIA, PHOTO_CHECK_SECRET: secret } = env;
  if (!bearer(request)) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > SUBMISSION_MAX_BYTES + SUBMISSION_FORM_OVERHEAD_BYTES) return problem(413, 'too-big');
  try {
    // 1. Who: a signed-in account of 16 and over (the body is read only after this).
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    if (caller.anonymous) return problem(403, 'not-allowed');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.band !== 'adult' || profile.deleted) return problem(403, 'not-allowed');

    // 2. The fields and the zip, before anything is recorded.
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json(422, { error: 'fields', fields: ['build'] });
    }
    const fields: SubmissionFields = {
      title: formText(form, 'title'),
      moods: form.getAll('moods').filter((m): m is string => typeof m === 'string'),
      length: formText(form, 'length'),
      category: formText(form, 'category'),
      note: formText(form, 'note'),
      rights: yes(formText(form, 'rights')),
      rules: yes(formText(form, 'rules')),
    };
    const issues = Object.keys(submissionFieldIssues(fields));
    // v2.0 step 9: a title with another game's name (the page says which; here it is a field to fix).
    if (!issues.includes('title') && submissionTitleProblem(fields.title)) issues.push('title');
    const file = form.get('build');
    if (!file || typeof file === 'string') issues.push('build');
    if (issues.length || !file || typeof file === 'string') return json(422, { error: 'fields', fields: issues });
    if (file.size > SUBMISSION_MAX_BYTES) return problem(413, 'too-big');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const zip = inspectZip(bytes);
    if (!zip.ok) return zip.problem === 'too-big' ? problem(413, 'too-big') : json(422, { error: 'zip', problem: zip.problem });

    // 3. Recorded (the daily limit) before it is stored.
    const sha256 = await sha256Hex(bytes);
    const key = submissionKey(caller.id, sha256);
    const opened = await openSubmission(supabase, caller, secret, {
      sha256,
      bytes: bytes.length,
      files: zip.files,
      entry: zip.entry,
      title: fields.title.trim(),
      moods: fields.moods,
      length: fields.length,
      category: fields.category,
      note: fields.note.trim() || null,
      rights: true,
      rules: true,
    });
    if ('refused' in opened) return opened.refused === 'limit' ? problem(429, 'limit') : opened.refused === 'fields' ? json(422, { error: 'fields', fields: [] }) : problem(403, 'not-allowed');
    if (opened.key !== key) throw new Unavailable('open_submission named another key');
    if (opened.reused && opened.status !== 'uploading') return json(200, { submission: { id: opened.id, status: opened.status, reused: true } });

    // 4. Stored, then in review (a store that fails drops the submission: nothing half-made stays).
    try {
      await MEDIA.put(key, bytes, { httpMetadata: { contentType: 'application/zip', cacheControl: SUBMISSION_CACHE_CONTROL, contentDisposition: 'attachment' }, customMetadata: { sha256 }, sha256 });
    } catch {
      await closeSubmission(supabase, caller, secret, opened.id, false).catch(() => undefined);
      return problem(503, 'unavailable');
    }
    const closed = await closeSubmission(supabase, caller, secret, opened.id, true);
    if ('refused' in closed) return problem(503, 'unavailable');
    return json(200, { submission: { id: opened.id, status: closed.status, reused: opened.reused } });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

async function list(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase) return problem(503, 'not-configured');
  try {
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    const rows = await mySubmissions(supabase, caller);
    if ('refused' in rows) return problem(401, 'session');
    return json(200, { submissions: rows });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

async function remove(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA) return problem(503, 'not-configured');
  const { MEDIA } = env;
  try {
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    const prefix = `${SUBMISSION_PREFIX}${caller.id}/`;
    // Each page is deleted before the next listing (which starts from the top again); capped.
    let deleted = 0;
    for (let round = 0; round < DELETE_MAX_PAGES; round += 1) {
      const page = await MEDIA.list({ prefix, limit: DELETE_PAGE_SIZE });
      const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
      if (keys.length) await MEDIA.delete(keys);
      deleted += keys.length;
      if (!page.truncated || keys.length === 0) break;
    }
    return json(200, { deleted });
  } catch {
    return problem(503, 'unavailable');
  }
}
