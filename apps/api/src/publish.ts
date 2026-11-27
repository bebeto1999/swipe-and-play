import { MEDIA_CACHE_CONTROL, POSTER_MAX_BYTES, creatorMediaKey, drawingProblem, photoExtension, photoPathsOf, screenedPhotoPathsOf, type PublishReason } from '@sap/shared';
import { LIBRARY_ART_PATTERN, PACK_INDEX_URL, creatorPacksOf, creatorPictureRefs, deckArtRefs, deckNameProblems, isDeckJson, isPictureIssue, libraryBytesOf, validateCreatorBrick, validateCreatorDeck, validateDeckForPlay } from '@sap/deck';
import { gameNameProblems, getManifest, validateCreatorGame } from '@sap/templates';
import type { AssetsBinding, Deps, Env, MediaBucket } from './env';
import { screenGameText, TextModelUnavailable } from './gameText';
import { bearer, json, problem } from './http';
import { readPicture, sha256Hex } from './image';
import { PHOTO_MODEL, readVerdict, screeningInput } from './screen';
import { Unavailable, readProfile, rpcAs, verifyCaller, type RpcRefusal, type SupabaseTarget } from './supabase';

/**
 * `POST /api/games/publish` (v1.2 step 1, `crpub01`): a creator game is published for everyone once its
 * checks pass, replacing step 35's manual review (the owner's decision). Every call carries the player's
 * Supabase session as `Authorization: Bearer <access token>`; the function calls Supabase with that token and
 * the web functions' service secret (step 37's `PHOTO_CHECK_SECRET`), so `auth.uid()` is the creator and no
 * client can publish by itself. JSON `{game, poster?}`: the game as the editor made it, and the poster the
 * device drew from the game's own pictures (`data:image/webp;base64,...`, at most `POSTER_MAX_BYTES`).
 *
 * The checks, in order (each refusal leaves the game a draft and names a calm reason category):
 * 1. the session (Supabase Auth): a signed-in ACCOUNT (an anonymous guest cannot publish for everyone:
 *    `account`), its profile not deleted;
 * 2. the template schema and the creator rules (`validateCreatorGame` of `@sap/templates`, bundled here:
 *    `game`), a picture slot holding a checked key (`photos/<user>/<sha256>`) only for a creator of 16 and
 *    over and never a device path (`picture`); v1.2 step 6: for a creator of 13 to 15 only a DRAWING, its bytes
 *    read back from the bucket and checked by `validateCreatorGame`'s `drawings` (`picture`);
 * 3. `open_publish` in SQL: the shape as far as SQL can check it, every picture the caller's own with an
 *    approved screening (step 37's verdict: `picture`), the id the sender's (`owner`), not removed by the
 *    review (`removed`), not pulled by a report or held with its creator (`paused`), then the daily limit
 *    (`limit`), all BEFORE the model runs; it opens the attempt;
 * 4. v2.0 step 9: other games' names (`@sap/templates` `gameNameProblems` over `@sap/shared` `nameProblems`, the
 *    list in `names-list.ts`; no model; names, not sentences: the title and the start card's title, never a message
 *    line or a quiz's or story's words): refused as `title` or `words` with `names: [{name, kind, field, message}]`
 *    (the message names the name: "Flappy Bird is the name of a game by .GEARS: pick your own name."), logged as
 *    the listed names only (never the creator's words); then the text filter on the title and the words
 *    (`gameText.ts`: comments' word list, patterns and Workers AI clef, fail closed: `title` or `words`; the model
 *    out of reach: 503 `unavailable`);
 * 5. the poster: a PNG or WebP of at most `POSTER_MAX_BYTES`; a poster of a game with the creator's own
 *    picture is screened like a photo (it shows that picture) and left out unless it passes; stored in R2 at
 *    `creator/<game id>/poster.<sha256 first 8>.<ext>` (immutable);
 * 6. `close_publish`: every check again, then the game is stored PUBLISHED at once (`feed_next` deals it in
 *    the exploration slot; every app that loads adds it from `creator_games`), poster first, no clip yet (the
 *    owner's recorder adds it later: `npm run clips:watch`).
 *
 * v2.0 step 14d, the DECK branch (Studio's Publish: a JSON v2 deck, `v: 2`, in `game`): step 2 is `@sap/deck`
 * `validateCreatorDeck` (the player's check, the creator rules, every picture the pack's, the library's or a checked key,
 * the game's weight under 6 MB from the bucket's sizes and the web app's own `packs.json` and `library.json` through the
 * `ASSETS` binding: `game`, or `picture` for a picture), a teen's checked pictures read back as drawings first; step 3's
 * SQL takes a deck since the migration `20261126010000_studio_decks.sql`; step 4's names are `deckNameProblems` (the
 * title is `title`, every other name `words`) and its words `deckTexts` (`gameText.ts`). Everything else is the same.
 *
 * v2.0 step 15, the BRICK branch (Studio's Brick Maker: `{brick}` in place of `{game}`, a brick for the shelf): step 2 is
 * `@sap/deck` `validateCreatorBrick` (the brick's own check, pack and library pictures only); step 3 is `open_brick_publish`
 * (`20261126020000_brick_shelf.sql`: the shape, the owner, removed, the creator's standing, the daily limit); step 4 the
 * same names (`deckNameProblems` over the brick: its title `title`, its things' and counts' names `words`) and the same
 * text filter (its title, then its words); no poster; step 6 `close_brick_publish` stores it on the shelf for everyone.
 * Answers 200 `{verdict: 'live', id, creator, publishedAt}` or a refusal as for a game.
 *
 * Answers 200 `{verdict: 'live', id, creator, publishedAt, poster}` or `{verdict: 'refused', reason, names?}`
 * (reason: title, words, picture, game, limit, paused, removed, owner, account); `{error}` 401 `session`,
 * 405 `method`, 413 `too-big`, 422 `fields`, 503 `unavailable` or `not-configured`. A refusal by a check is
 * 200 with its reason (the app shows it next to the game), never the filter's flags.
 */
export const PUBLISH_REQUEST_MAX_BYTES = 64 * 1024 + Math.ceil((POSTER_MAX_BYTES * 4) / 3) + 4096;
const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const POSTER_DATA = /^data:(image\/(?:webp|png));base64,([A-Za-z0-9+/]+={0,2})$/;

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

const isRefusal = (answer: { body: unknown } | RpcRefusal): answer is RpcRefusal => 'refused' in answer;

/** v2.0 step 14d: the web app's library index (each picture's bytes). */
export const LIBRARY_INDEX_URL = '/library/library.json';

/** One of the web app's own static indexes, read through `ASSETS` (the deck's weight); unreadable: the check cannot run. */
async function readIndex(assets: AssetsBinding, origin: string, path: string): Promise<unknown> {
  let response: Response;
  try {
    response = await assets.fetch(new Request(new URL(path, origin).toString()));
  } catch {
    throw new Unavailable(`${path} did not answer`);
  }
  if (!response.ok) throw new Unavailable(`${path} answered ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new Unavailable(`${path} is not JSON`);
  }
}

/**
 * v2.0 step 14d: a creator's DECK checked before anything opens (the deck branch of step 2): its own pictures first (one
 * still on the device: `picture`; checked keys: an adult's weighed by the bucket, a teen's read back and checked as
 * drawings, an account without a band refused), then `validateCreatorDeck` with the pack's and the library's sizes.
 * Answers the photos it names (the poster is screened when there are any) or a refusal.
 */
async function checkDeck(game: Record<string, unknown>, band: 'teen' | 'adult' | null, media: MediaBucket, assets: AssetsBinding, origin: string): Promise<{ photos: string[] } | { refused: PublishReason }> {
  const shaped = validateDeckForPlay(game, { tier: 'studio' });
  if (!shaped.ok) return { refused: 'game' };
  const deck = shaped.deck;
  const own = creatorPictureRefs(deck);
  if (own.some((ref) => !ref.startsWith('photos/'))) return { refused: 'picture' };
  if (own.length && band !== 'adult' && band !== 'teen') return { refused: 'picture' };
  const sizes = new Map<string, number>();
  for (const key of own) {
    if (band === 'teen') {
      let object;
      try {
        object = await media.get(key);
      } catch {
        throw new Unavailable('the media bucket did not answer');
      }
      if (!object) return { refused: 'picture' };
      const bytes = new Uint8Array(await object.arrayBuffer());
      // Under 16 an own picture must be a DRAWING (v1.2 step 6's rule): its stored bytes decide.
      if (drawingProblem(bytes) !== null) return { refused: 'picture' };
      sizes.set(key, bytes.length);
    } else {
      let head;
      try {
        head = await media.head(key);
      } catch {
        throw new Unavailable('the media bucket did not answer');
      }
      if (!head) return { refused: 'picture' };
      if (typeof head.size === 'number') sizes.set(key, head.size);
    }
  }
  const packs = deck.pack !== undefined ? creatorPacksOf(await readIndex(assets, origin, PACK_INDEX_URL)) : new Map();
  const library = deckArtRefs(deck).some((ref) => LIBRARY_ART_PATTERN.test(ref)) ? libraryBytesOf(await readIndex(assets, origin, LIBRARY_INDEX_URL)) : () => null;
  const checked = validateCreatorDeck(game, { packs, libraryBytes: library, pictureBytes: (key) => sizes.get(key) ?? null, photos: own.length > 0 });
  if (!checked.ok) return { refused: checked.issues.some(isPictureIssue) ? 'picture' : 'game' };
  return { photos: own };
}
const refused = (reason: PublishReason): Response => json(200, { verdict: 'refused', reason });

/** A refusal of `open_publish` or `close_publish` as the creator reads it. */
export function refusalReason(refusal: RpcRefusal): PublishReason {
  if (refusal.code === '23514') return 'limit';
  const lead = /: (account|game|picture|owner|removed|paused|remix):/.exec(refusal.message)?.[1];
  if (lead === 'game' || lead === 'picture' || lead === 'owner' || lead === 'removed' || lead === 'paused' || lead === 'remix') return lead;
  if (refusal.code === '22023') return /picture/.test(refusal.message) ? 'picture' : 'game';
  return 'account';
}

/** The poster's bytes from its data URL, or a problem. */
function readPoster(value: unknown): { bytes: Uint8Array; type: 'image/webp' | 'image/png' } | null | 'bad' {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return 'bad';
  const match = POSTER_DATA.exec(value);
  if (!match) return 'bad';
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(match[2] ?? ''), (c) => c.charCodeAt(0));
  } catch {
    return 'bad';
  }
  if (bytes.length === 0 || bytes.length > POSTER_MAX_BYTES) return 'bad';
  const picture = readPicture(bytes);
  if ('problem' in picture || picture.type !== match[1]) return 'bad';
  return { bytes, type: picture.type };
}

export async function handlePublish(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  const supabase = target(env, deps);
  if (!supabase || !env.AI || !env.MEDIA || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { AI, MEDIA, PHOTO_CHECK_SECRET: secret } = env;
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > PUBLISH_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > PUBLISH_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  let fields: { game?: unknown; poster?: unknown; brick?: unknown };
  try {
    fields = JSON.parse(text) as { game?: unknown; poster?: unknown; brick?: unknown };
  } catch {
    return problem(422, 'fields');
  }
  // v2.0 step 15: a brick for the shelf (its own branch, below).
  if (typeof fields === 'object' && fields !== null && fields.brick !== undefined && fields.game === undefined) {
    return publishBrickBranch(fields.brick, request, env, { supabase, ai: AI, secret, token, log: deps.log ?? ((line: string) => console.log(line)) });
  }
  if (typeof fields !== 'object' || fields === null || typeof fields.game !== 'object' || fields.game === null || Array.isArray(fields.game)) return problem(422, 'fields');
  const game = fields.game as Record<string, unknown>;
  // v2.0 step 14d: a deck (Studio's) has no template; the web app's own indexes weigh it.
  const deck = isDeckJson(game);
  if (typeof game.id !== 'string' || !GAME_ID.test(game.id) || (!deck && typeof game.template !== 'string')) return problem(422, 'fields');
  if (deck && !env.ASSETS) return problem(503, 'not-configured');
  const poster = readPoster(fields.poster);
  if (poster === 'bad') return problem(422, 'fields');
  const id = game.id;
  const log = deps.log ?? ((line: string) => console.log(line));

  try {
    // 1. Who: a signed-in account (a guest's games stay on its device).
    const caller = await verifyCaller(supabase, token);
    if (!caller) return problem(401, 'session');
    if (caller.anonymous) return refused('account');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.deleted) return refused('account');

    // 2. The template schema and the creator rules, here (the editor checked the same; the SQL checks again). v2.0 step
    //    14d: a deck's are `validateCreatorDeck`'s (`checkDeck`).
    let photos: string[];
    if (deck) {
      const answer = await checkDeck(game, profile.band, MEDIA, env.ASSETS as AssetsBinding, new URL(request.url).origin);
      if ('refused' in answer) return refused(answer.refused);
      photos = answer.photos;
    } else {
    const manifest = getManifest(game.template as string);
    if (!manifest) return refused('game');
    if (photoPathsOf(game.assets).length) return refused('picture');
    photos = screenedPhotoPathsOf(game.assets);
    // v1.2 step 6: under 16 an own picture must be a DRAWING: its stored bytes, read back from the bucket, decide
    // in `validateCreatorGame` (a photo dressed as a drawing is refused here, and SQL wants a drawing's screening).
    let drawings: Record<string, Uint8Array> | null = null;
    if (photos.length && profile.band !== 'adult') {
      if (profile.band !== 'teen') return refused('picture');
      drawings = {};
      for (const key of photos) {
        let object;
        try {
          object = await MEDIA.get(key);
        } catch {
          throw new Unavailable('the media bucket did not answer');
        }
        if (!object) return refused('picture');
        drawings[key] = new Uint8Array(await object.arrayBuffer());
      }
    }
    const checked = validateCreatorGame(manifest, game, drawings ? { drawings } : { photos: profile.band === 'adult' });
    if (!checked.ok) return refused(checked.issues.some((issue) => issue.path.startsWith('assets.') && photos.length) ? 'picture' : 'game');
    }

    // 3. The attempt opens in SQL: its checks, then the daily limit, before any model runs.
    const opened = await rpcAs(supabase, caller, 'open_publish', { p_secret: secret, p_game: game });
    if (isRefusal(opened)) return refused(refusalReason(opened));
    const attempt = (opened.body as { id?: unknown } | null)?.id;
    if (typeof attempt !== 'number') throw new Unavailable('open_publish: an unexpected answer');
    const close = (verdict: 'passed' | 'refused' | 'error', reason: PublishReason | null = null, posterKey: string | null = null) =>
      rpcAs(supabase, caller, 'close_publish', { p_secret: secret, p_id: attempt, p_verdict: verdict, p_reason: reason, p_poster: posterKey });

    // 4. v2.0 step 9: other games' names (`gameNameProblems`, no model): refused with the name named, recorded in SQL
    //    under the field it was found in (the attempt's reasons stay title and words: no migration). Fail closed.
    const names = deck ? deckNameProblems(game) : gameNameProblems(game);
    const first = names[0];
    if (first) {
      log(JSON.stringify({ publish: 'names', field: first.field, names: [...new Set(names.map((n) => n.name))] }));
      await close('refused', first.field);
      return json(200, { verdict: 'refused', reason: first.field, names: names.map(({ name, kind, field, message }) => ({ name, kind, field, message })) });
    }

    // 4b. The text filter: the title, then the words. Fail closed.
    let words;
    try {
      words = await screenGameText(AI, game, log);
    } catch (error) {
      if (!(error instanceof TextModelUnavailable)) throw error;
      await close('error').catch(() => undefined);
      return problem(503, 'unavailable');
    }
    if (!words.passed) {
      await close('refused', words.field);
      return refused(words.field);
    }

    // 5. The poster: screened like a photo when it shows the creator's own picture; stored only if fine.
    let posterKey: string | null = null;
    if (poster) {
      let fine = true;
      if (photos.length) {
        try {
          const verdict = readVerdict(await AI.run(PHOTO_MODEL, screeningInput(poster.bytes, poster.type)));
          fine = verdict.approved;
          log(JSON.stringify({ publish: 'poster', approved: verdict.approved, flagged: verdict.categories }));
        } catch {
          fine = false;
        }
      }
      if (fine) {
        const sha = await sha256Hex(poster.bytes);
        const key = creatorMediaKey(id, 'poster', sha, photoExtension(poster.type));
        try {
          await MEDIA.put(key, poster.bytes, { httpMetadata: { contentType: poster.type, cacheControl: MEDIA_CACHE_CONTROL }, customMetadata: { sha256: sha } });
          posterKey = key;
        } catch {
          log(JSON.stringify({ publish: 'poster', stored: false }));
        }
      }
    }

    // 6. Published: every check again in SQL, then live for everyone.
    const closed = await close('passed', null, posterKey);
    if (isRefusal(closed)) return refused(refusalReason(closed));
    const body = (closed.body ?? {}) as { creator?: unknown; published_at?: unknown };
    log(JSON.stringify({ publish: 'live', calls: words.calls, poster: posterKey !== null }));
    return json(200, {
      verdict: 'live',
      id,
      creator: typeof body.creator === 'string' ? body.creator : null,
      publishedAt: typeof body.published_at === 'string' ? body.published_at : new Date().toISOString(),
      poster: posterKey,
    });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

/**
 * v2.0 step 15 (`e2brick`): the brick branch (the head comment's): a brick put on the shelf for everyone. The account and
 * its profile, `validateCreatorBrick` (library sizes read through `ASSETS` when the brick names a library picture), then
 * `open_brick_publish`, the names, the text filter and `close_brick_publish`, each refusal a calm reason as a game's.
 */
async function publishBrickBranch(raw: unknown, request: Request, env: Env, ctx: { supabase: SupabaseTarget; ai: NonNullable<Env['AI']>; secret: string; token: string; log: (line: string) => void }): Promise<Response> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return problem(422, 'fields');
  const brick = raw as Record<string, unknown>;
  if (typeof brick.brick !== 'string' || !GAME_ID.test(brick.brick)) return problem(422, 'fields');
  const library = JSON.stringify(brick).includes('"/library/');
  if (library && !env.ASSETS) return problem(503, 'not-configured');
  const { supabase, ai, secret, token, log } = ctx;
  try {
    const caller = await verifyCaller(supabase, token);
    if (!caller) return problem(401, 'session');
    if (caller.anonymous) return refused('account');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.deleted) return refused('account');

    // 2. The brick's own check: its schema and references, pack and library pictures only.
    const sizes = library ? libraryBytesOf(await readIndex(env.ASSETS as AssetsBinding, new URL(request.url).origin, LIBRARY_INDEX_URL)) : () => null;
    const checked = validateCreatorBrick(brick, { libraryBytes: sizes });
    if (!checked.ok) return refused(checked.issues.some(isPictureIssue) ? 'picture' : 'game');

    // 3. The attempt opens in SQL (the shape, the owner, removed, paused, the daily limit) before any model runs.
    const opened = await rpcAs(supabase, caller, 'open_brick_publish', { p_secret: secret, p_brick: brick });
    if (isRefusal(opened)) return refused(refusalReason(opened));
    const attempt = (opened.body as { id?: unknown } | null)?.id;
    if (typeof attempt !== 'number') throw new Unavailable('open_brick_publish: an unexpected answer');
    const close = (verdict: 'passed' | 'refused' | 'error', reason: PublishReason | null = null) => rpcAs(supabase, caller, 'close_brick_publish', { p_secret: secret, p_id: attempt, p_verdict: verdict, p_reason: reason });

    // 4. Other games' names (no model), then the text filter on its title and its words. Fail closed.
    const names = deckNameProblems(brick);
    const first = names[0];
    if (first) {
      log(JSON.stringify({ publish: 'names', brick: true, field: first.field, names: [...new Set(names.map((n) => n.name))] }));
      await close('refused', first.field);
      return json(200, { verdict: 'refused', reason: first.field, names: names.map(({ name, kind, field, message }) => ({ name, kind, field, message })) });
    }
    let words;
    try {
      words = await screenGameText(ai, brick, log);
    } catch (error) {
      if (!(error instanceof TextModelUnavailable)) throw error;
      await close('error').catch(() => undefined);
      return problem(503, 'unavailable');
    }
    if (!words.passed) {
      await close('refused', words.field);
      return refused(words.field);
    }

    // 6. On the shelf: every check again in SQL, then stored for everyone.
    const closed = await close('passed');
    if (isRefusal(closed)) return refused(refusalReason(closed));
    const body = (closed.body ?? {}) as { creator?: unknown; published_at?: unknown };
    log(JSON.stringify({ publish: 'shelf', calls: words.calls }));
    return json(200, {
      verdict: 'live',
      id: brick.brick,
      creator: typeof body.creator === 'string' ? body.creator : null,
      publishedAt: typeof body.published_at === 'string' ? body.published_at : new Date().toISOString(),
    });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}
