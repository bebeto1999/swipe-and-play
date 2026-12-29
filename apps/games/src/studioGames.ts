/**
 * The merge (2026-12-08), docs/merge-mminer.md "The review" item 4 ("Play"): the game origin serves a studio game the
 * automated review published. The review job (`tools/review`, on the owner's server) writes the game's files to the
 * media bucket under `games/<game id>/<path>` (`studioGameKey` of `@sap/shared`), index.html last, each with its
 * content type and a year's immutable cache; the `games` row's `build_url` is `/u/<game id>/`. This module answers
 * `/u/<game id>/<path>` from the bucket for the Pages Function `functions/u/[[path]].ts` of the `swipeandplay-games`
 * project (the R2 binding `MEDIA` and the `[vars]` below: `apps/games/wrangler.toml`; docs/deploy.md "The game
 * origin's function").
 *
 * - GET and HEAD only (anything else 405). `/u/<id>` redirects to `/u/<id>/`, which serves `index.html`; no listing.
 * - The id must be a studio game id and the path one `studioGameKey` takes, after one percent-decoding per segment: an
 *   encoded slash or backslash, an empty, `.` or `..` segment (`%2e%2e` too), anything outside its letters: 404.
 * - The stored content type and Cache-Control (by extension and `no-cache` when the object has none); `ETag`, and
 *   `If-None-Match` answers 304. A missing object is 404.
 * - Part 6 ("Share my run"): the game's page (`/u/<id>/index.html`, its root) is served with the game origin's rolling
 *   recorder added before `</body>` (keeper.ts `withKeeper`), under an ETag of its own (`keeperEtag`); the stored
 *   object is never changed, every other file streams as it is.
 * - Pages does not apply `_headers` to a function's responses, so EVERY answer here (the file, 304, 404, 405, the
 *   redirect, 503) carries what a catalog build gets on `/builds/*`, from `studioGameHeaders` (headers.ts, the one
 *   source), made with the values the build's `_headers` was made with (`[vars]`; scripts/deploy.mjs holds them equal).
 *
 * Web APIs only; the bucket is typed minimally (no `@cloudflare/workers-types`, as apps/api/src/env.ts), so Node runs
 * the tests with a fake one (`studioGames.test.ts`).
 */
import { STUDIO_GAME_ID_PATTERN, STUDIO_GAME_PATH, contentTypeOf, studioGameKey } from '@sap/shared';
import { originListFrom, type CspOptions } from './csp';
import { policyMark, studioGameHeaders } from './headers';
import { KEEPER_URL, OWN_FILES_URL, keeperEtag, withKeeper, withOwnFiles } from './keeper';

/** What the function reads of an R2 object (`R2Object`). */
export interface GameObject {
  size: number;
  /** The quoted ETag (`R2Object.httpEtag`). */
  httpEtag: string;
  httpMetadata?: { contentType?: string; cacheControl?: string };
}

/** An R2 object with its bytes (`R2ObjectBody`). */
export interface GameObjectBody extends GameObject {
  body: ReadableStream;
}

/** The R2 media bucket (`[[r2_buckets]] binding = "MEDIA"`): this function only reads it. */
export interface GameBucket {
  get(key: string): Promise<GameObjectBody | null>;
  head(key: string): Promise<GameObject | null>;
}

/** What the games project's function gets: the binding and the `[vars]` of `apps/games/wrangler.toml`. */
export interface GamesEnv {
  MEDIA?: GameBucket;
  /** `[vars]`: the feed origins, comma-separated: the build's `VITE_HOST_ORIGINS` (`frame-ancestors`, the data origins). */
  HOST_ORIGINS?: string;
  /** `[vars]`: the Supabase project's origin, the build's `VITE_SUPABASE_URL` (`connect-src`). */
  SUPABASE_URL?: string;
  /** `[vars]`: the media bucket's origin, the origin of the build's `VITE_MEDIA_BASE` (`img-src`, `media-src`, `connect-src`); empty when media is local. */
  MEDIA_ORIGIN?: string;
}

/** The part of a Pages Function's context the function reads. */
export interface GamesFunctionContext {
  request: Request;
  env: GamesEnv;
}

export const STUDIO_GAME_METHODS = 'GET, HEAD';
const TEXT = 'text/plain; charset=utf-8';


/** An https origin (http for localhost only), as the build reads its Supabase URL and media base; null otherwise. */
function originOf(raw: string | undefined): string | null {
  const text = raw?.trim() ?? '';
  if (!text) return null;
  try {
    const url = new URL(text);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.origin : null;
  } catch {
    return null;
  }
}

/** The production policy's options from the function's `[vars]`, or null without a feed origin (nothing may frame it). */
export function studioGameCspOptions(env: GamesEnv, gamesOrigin: string | null = null): CspOptions | null {
  const feedOrigins = originListFrom(env.HOST_ORIGINS);
  if (feedOrigins.length === 0) return null;
  return { feedOrigins, dev: false, gamesOrigin, supabaseOrigin: originOf(env.SUPABASE_URL), mediaOrigin: originOf(env.MEDIA_ORIGIN) };
}

export type StudioGameRoute = { kind: 'file'; game: string; path: string; key: string } | { kind: 'folder'; location: string };

/**
 * What a request path (the URL's pathname, still percent-encoded) asks for: a file of a game (its bucket key), the
 * game's folder without its slash (where to redirect), or null (404). Each segment is decoded once; a segment that
 * does not decode, or decodes to one holding `/` or `\`, is refused, and `studioGameKey` refuses the rest (empty, `.`
 * and `..` segments, anything but letters, digits, `_`, `.`, `-` and `/`, a path not starting with a letter or digit).
 */
export function studioGameRoute(pathname: string): StudioGameRoute | null {
  if (!pathname.startsWith(STUDIO_GAME_PATH)) return null;
  const rest = pathname.slice(STUDIO_GAME_PATH.length);
  const slash = rest.indexOf('/');
  const game = slash < 0 ? rest : rest.slice(0, slash);
  if (!STUDIO_GAME_ID_PATTERN.test(game)) return null;
  if (slash < 0) return { kind: 'folder', location: `${STUDIO_GAME_PATH}${game}/` };
  const raw = rest.slice(slash + 1);
  const parts: string[] = [];
  for (const segment of raw === '' ? ['index.html'] : raw.split('/')) {
    let part: string;
    try {
      part = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (part.includes('/') || part.includes('\\')) return null;
    parts.push(part);
  }
  const path = parts.join('/');
  try {
    return { kind: 'file', game, path, key: studioGameKey(game, path) };
  } catch {
    return null;
  }
}

/** Whether an `If-None-Match` value names this ETag (weak comparison, RFC 9110 13.1.2; `*` names any). */
export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (ifNoneMatch === null) return false;
  const bare = (tag: string) => tag.trim().replace(/^W\//, '');
  return ifNoneMatch.split(',').some((tag) => tag.trim() === '*' || bare(tag) === bare(etag));
}

/** Serves `/u/<game id>/<path>` from the media bucket (the module comment above). */
export async function serveStudioGame(request: Request, env: GamesEnv): Promise<Response> {
  const url = new URL(request.url);
  // The address it was asked at is the game origin's own (src/csp.ts: Safari needs it named).
  const options = studioGameCspOptions(env, url.origin);
  if (!options) {
    // Misconfigured (no `HOST_ORIGINS`): no policy can be made, so no game is served at all.
    return new Response(request.method === 'HEAD' ? null : 'The game origin is not configured.\n', {
      status: 503,
      headers: { 'Content-Type': TEXT, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  const origin = studioGameHeaders(options);
  const head = request.method === 'HEAD';
  const answer = (status: number, body: string | ReadableStream | null, extra: Record<string, string> = {}): Response => {
    const headers = new Headers(origin);
    for (const [name, value] of Object.entries(extra)) headers.set(name, value);
    return new Response(head || status === 304 ? null : body, { status, headers });
  };
  const plain = (status: number, text: string, extra: Record<string, string> = {}) => answer(status, `${text}\n`, { 'Content-Type': TEXT, ...extra });

  if (request.method !== 'GET' && !head) return plain(405, 'Method not allowed', { Allow: STUDIO_GAME_METHODS });
  const route = studioGameRoute(url.pathname);
  if (!route) return plain(404, 'Not found');
  if (route.kind === 'folder') return answer(308, null, { Location: `${route.location}${url.search}` });
  if (!env.MEDIA) return plain(503, 'The game origin is not configured', { 'Cache-Control': 'no-store' });

  let object: GameObject | null;
  let body: ReadableStream | null = null;
  try {
    if (head) object = await env.MEDIA.head(route.key);
    else {
      const got = await env.MEDIA.get(route.key);
      object = got;
      body = got?.body ?? null;
    }
  } catch {
    return plain(503, 'Try again', { 'Cache-Control': 'no-store' });
  }
  if (!object) return plain(404, 'Not found');
  // Part 6: the game's page gets the rolling recorder, under an ETag of its own. 2026-12-29: the policy's mark is in it too, and the page is asked
  // for again each time (its stored year would keep an old policy on a phone: `withPolicyMark` in headers.ts).
  const page = route.path === 'index.html';
  const etag = page ? keeperEtag(object.httpEtag, KEEPER_URL).replace(/"$/, `-p${policyMark(`${origin['Content-Security-Policy'] ?? ''} ${OWN_FILES_URL}`)}"`) : object.httpEtag;
  const cache = { ...(object.httpMetadata?.cacheControl && !page ? { 'Cache-Control': object.httpMetadata.cacheControl } : {}), ETag: etag };
  if (etagMatches(request.headers.get('If-None-Match'), etag)) {
    await body?.cancel().catch(() => undefined);
    return answer(304, null, cache);
  }
  const type = object.httpMetadata?.contentType || contentTypeOf(route.path);
  if (page && body) {
    let html: string;
    try {
      html = await new Response(body).text();
    } catch {
      return plain(503, 'Try again', { 'Cache-Control': 'no-store' });
    }
    return answer(200, withOwnFiles(withKeeper(html, KEEPER_URL)), { 'Content-Type': type, ...cache });
  }
  return answer(200, body, {
    // An object stored without a type (the review always stores one) gets the type of its extension from the map the
    // review stores by (`@sap/shared` `contentTypeOf`; the merge's step 9: this file kept its own copy until then).
    'Content-Type': type,
    ...cache,
    // The page's length with the keeper is known only once it is read (GET); HEAD leaves it out.
    ...(head && !page ? { 'Content-Length': String(object.size) } : {}),
  });
}
