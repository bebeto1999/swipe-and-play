import { bioProblems, profileNameProblems, tidyBio, tidyProfileName, type ProfileTextFlag } from '@sap/shared';
import { COMMENT_MODEL, COMMENT_MODEL_SELECTOR, COMMENT_QUESTIONS, readCommentVerdict, screenWords } from './commentFilter';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { Unavailable, readProfile, rpcAs, verifyCaller, type RpcRefusal, type SupabaseTarget } from './supabase';

/**
 * `POST /api/profile` (the Instagram-style profile, the owner's requests of 2026-12-09): the player's name and bio, the only
 * way they are written. The body is `{name, bio}` (JSON, each a string or null; '' or null clears it), with the player's
 * Supabase session as `Authorization: Bearer <access token>`. The comments' path (`comments.ts`), field by field:
 *
 * 1. The session is verified by Supabase Auth, and the player's own profile (read with its token) must be an account's, not
 *    deleted. A name needs 16 and over (`age_band = 'adult'`); 13 to 15 may write a bio only (a name: 403 `not-allowed`).
 * 2. The fields are tidied and checked against `@sap/shared` `profiles.ts` (422 `fields`).
 * 3. `open_profile_text` as the player with the service's secret opens the save: the daily limit (20) BEFORE any filter.
 * 4. Each text that is not empty goes through the comments' word list and patterns (`screenWords`: words, links, emails, phone
 *    numbers, @names, other apps), then the comments' model (`@cf/cloudflare/clef`) with a profile's setting. Anything but a
 *    clean pass refuses the save: nothing is written, and the answer says which field. The names check for other games'
 *    names never runs here: a name is a person's ("Mario Rossi", "Moussa Diop"; the owner, 2026-12-09).
 * 5. Passed: `close_profile_text` writes both (the SQL checks the account, the teen rule and the shapes again).
 *
 * Answers: 200 `{verdict: 'saved', name, bio}` or `{verdict: 'refused', field: 'name' | 'bio'}`; 401 `session`, 403 `not-allowed`, 405 `method`, 413 `too-big`, 422 `fields`, 429 `limit`,
 * 503 `unavailable` or `not-configured`. The log has numbers and flags only, never a text or a player.
 */
export const PROFILE_REQUEST_MAX_BYTES = 4096;
/** What `profile_text_checks.model` says when the word list or the patterns refused (no model call). */
export const WORDS_MODEL = 'words';
/** What it says when there was nothing to screen (both fields cleared). */
export const NOTHING_MODEL = 'none';

const SETTING =
  'A short text a player wrote for their own public profile page in a game app (their display name or their bio). Players of 13 and over read it, and the writer may be a teenager. Judge only the text itself. Ordinary self-descriptions, favourite games, hobbies, jokes and emojis are normal.';

/** The model's input: a profile's setting and the text, with the comments' questions. Nothing else. */
export function profileScreeningInput(text: string): Record<string, unknown> {
  return { model: COMMENT_MODEL_SELECTOR, state: { setting: SETTING, comment: text }, questions: COMMENT_QUESTIONS };
}

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

const isRefusal = (answer: { body: unknown } | RpcRefusal): answer is RpcRefusal => 'refused' in answer;

/** A field as sent: a string, or null / absent (none). Anything else is not a field. */
const field = (value: unknown): string | null | undefined => (value === undefined || value === null ? null : typeof value === 'string' ? value : undefined);

export async function handleProfileText(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  const supabase = target(env, deps);
  if (!supabase || !env.AI || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { AI, PHOTO_CHECK_SECRET: secret } = env;
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > PROFILE_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > PROFILE_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  let fields: { name?: unknown; bio?: unknown };
  try {
    fields = JSON.parse(raw) as { name?: unknown; bio?: unknown };
  } catch {
    return problem(422, 'fields');
  }
  if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) return problem(422, 'fields');
  const givenName = field(fields.name);
  const givenBio = field(fields.bio);
  if (givenName === undefined || givenBio === undefined) return problem(422, 'fields');
  const name = tidyProfileName(givenName ?? '');
  const bio = tidyBio(givenBio ?? '');
  if (profileNameProblems(name).length || bioProblems(bio).length) return problem(422, 'fields');
  const log = deps.log ?? ((line: string) => console.log(line));

  try {
    // 1. Who: an account (a name only at 16 and over; the SQL checks again).
    const caller = await verifyCaller(supabase, token);
    if (!caller) return problem(401, 'session');
    if (caller.anonymous) return problem(403, 'not-allowed');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.deleted) return problem(403, 'not-allowed');
    if (name && profile.band !== 'adult') return problem(403, 'not-allowed');

    // 2. The save opens: the daily limit, before any filter runs.
    const opened = await rpcAs(supabase, caller, 'open_profile_text', { p_secret: secret, p_name: name || null, p_bio: bio || null });
    if (isRefusal(opened)) {
      if (opened.code === '23514') return problem(429, 'limit');
      if (opened.code === '22023') return problem(422, 'fields');
      return problem(403, 'not-allowed');
    }
    const id = (opened.body as { id?: unknown } | null)?.id;
    if (typeof id !== 'number') throw new Unavailable('open_profile_text: an unexpected answer');
    const close = (verdict: 'passed' | 'refused' | 'error', flags: readonly ProfileTextFlag[] = [], model: string = COMMENT_MODEL) =>
      rpcAs(supabase, caller, 'close_profile_text', { p_secret: secret, p_id: id, p_verdict: verdict, p_name: verdict === 'passed' ? name || null : null, p_bio: verdict === 'passed' ? bio || null : null, p_flags: flags, p_model: model });
    const refused = async (which: 'name' | 'bio', flags: readonly ProfileTextFlag[], model?: string) => {
      const closed = await close('refused', flags, model);
      if (isRefusal(closed)) return problem(403, 'not-allowed');
      return json(200, { verdict: 'refused', field: which });
    };

    // 3. The word list and the patterns: no model call for what they already refuse.
    const texts = [...(name ? [{ which: 'name' as const, text: name }] : []), ...(bio ? [{ which: 'bio' as const, text: bio }] : [])];
    for (const { which, text } of texts) {
      const words: ProfileTextFlag[] = [...screenWords(text).flags];
      if (words.length) {
        log(JSON.stringify({ profile: 'words', field: which, flagged: words }));
        return await refused(which, words, WORDS_MODEL);
      }
    }

    // 4. The model, one text at a time (so the answer can say which). Anything but a clean pass refuses.
    for (const { which, text } of texts) {
      let verdict;
      try {
        verdict = readCommentVerdict(await AI.run(COMMENT_MODEL, profileScreeningInput(text)));
      } catch {
        await close('error').catch(() => undefined);
        return problem(503, 'unavailable');
      }
      log(JSON.stringify({ profile: COMMENT_MODEL, field: which, passed: verdict.passed, flagged: verdict.flags, scores: verdict.scores }));
      if (!verdict.passed) return await refused(which, verdict.flags);
    }

    // 5. Passed: written.
    const closed = await close('passed', [], texts.length ? COMMENT_MODEL : NOTHING_MODEL);
    if (isRefusal(closed)) return closed.code === '22023' ? problem(422, 'fields') : problem(403, 'not-allowed');
    return json(200, { verdict: 'saved', name: name || null, bio: bio || null });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}
