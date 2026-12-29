/**
 * The feed origin's HTTP headers (step 42, docs/deploy.md). Node-safe, no DOM: `apps/web/vite.config.ts`
 * uses it for the dev and preview servers and writes `dist/_headers`, the file Cloudflare Pages reads.
 * Nothing in the app imports it.
 *
 * - The catalog (`/catalog/*`: game JSON, index and assets) is public data the game origin reads: wildcard CORS, CORP
 *   cross-origin, a short freshness with revalidation and no `Vary: Origin`, so the feed's prefetch and the player share one cached copy
 *   (step 11). The only paths another origin may read. Branch app-without-engine (2026-12-07): the asset library
 *   (`/library/*`) and the asset packs (`/packs/*`) went with the engine.
 * - The built shell's hashed `/assets/*` are immutable; the HTML, the service worker and the manifest
 *   are revalidated on every load (a new deploy reaches players on their next open).
 * - Every page: the feed's CSP header (below), `nosniff`, a referrer policy, the features the app never
 *   uses turned off, and `X-Robots-Tag: noindex` while the site is not launched (`SEARCH_INDEXING`).
 *
 * Cloudflare Pages joins the values of a header that two matching rules both set, so no header is set
 * by two rules that can match one path: `/*` sets no `Cache-Control`. Pages' own default
 * `Access-Control-Allow-Origin: *` is detached on `/*` (`DETACHED_DEFAULTS`) and set again on the
 * shared data only: a more specific rule's header survives the detach (checked on the live site).
 */

/** The feed origin's paths that the game origin reads: public game data, CORS-readable and cacheable. */
export const SHARED_DATA_PATHS = ['/catalog/'] as const;
export const isSharedData = (url: string | undefined): boolean => SHARED_DATA_PATHS.some((prefix) => url?.startsWith(prefix) === true);
export const CATALOG_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=86400';
export const ASSETS_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** The HTML, `sw.js` and the manifest: always revalidated, so a deploy is picked up on the next open. */
export const REVALIDATE_CACHE_CONTROL = 'no-cache';
/** Paths answered with `REVALIDATE_CACHE_CONTROL` (Pages serves `index.html` at `/`). */
export const REVALIDATE_PATHS = ['/', '/index.html', '/sw.js', '/manifest.webmanifest'] as const;
/**
 * The pictures of shared links (2026-12-29, `tools/catalog-form` `cards/`): `/share/<id>.<hash8>.jpg`, asked for by the
 * crawlers of the chats. The name carries the picture's hash, so a year, immutable: a changed card has a new address. Their
 * list keeps its name and is revalidated.
 */
export const SHARE_PICTURES = '/share/*.jpg';
export const SHARE_LIST = '/share/cards.json';

/**
 * Step 42: the deployed sites ask search engines not to index them until the owner decides to launch
 * (docs/deploy.md "Not indexed yet"). Launching flips this, the game origin's twin in
 * `apps/games/vite.config.ts` and both `public/robots.txt`.
 */
export const SEARCH_INDEXING = false;
export const NOINDEX_HEADER = { 'X-Robots-Tag': 'noindex' } as const;

/**
 * Features the app never uses, off for the page and every frame (the game frames' sensors and autoplay stay delegable).
 * Part 6 ("Share my run", 2026-12-10): the camera and the microphone for the feed's own page only (`self`), for a moment's
 * reaction (16 and over, after the consent step: `moments/MomentComposer.tsx`); never for a frame (a game runs on the game
 * origin, which `self` does not name, and its iframe delegates nothing). Before part 6 both were off here.
 */
export const PERMISSIONS_POLICY = 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()';

export function catalogHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control': CATALOG_CACHE_CONTROL,
    // Public data: the player page may read its resource timings (the e2e proves the cache hits).
    'Timing-Allow-Origin': '*',
  };
}

/**
 * Step 23: where the built feed may connect (`fetch`, XHR, WebSocket): `'self'` (the catalog, the
 * library) plus the Supabase project of the env, nothing else. A test or lint build, or
 * `VITE_SUPABASE_OFF`, has no Supabase origin. Step 28: plus the media bucket's origin when the build
 * reads media from R2 (the prefetch warms library files there, and the service worker, which runs under
 * this same policy, fetches the clips it caches).
 */
export function connectSrc(supabaseOrigin: string | null, mediaOrigin: string | null = null): string {
  return ['connect-src', "'self'", ...(supabaseOrigin ? [supabaseOrigin] : []), ...(mediaOrigin ? [mediaOrigin] : [])].join(' ');
}

/**
 * Step 28: pictures from the feed origin (posters, icons, Vite's inlined `data:` assets) and the media bucket, nothing else.
 * Remix (2026-12-16): and the game origin, where a remix's own files live (the face wall's faces, `/u/<id>/assets/…`).
 * `blob:` (2026-12-29): the page's own pictures before they are sent (a story's photo, the profile picture); they were blank.
 */
export function imgSrc(mediaOrigin: string | null = null, gamesOrigin: string | null = null): string {
  return ['img-src', "'self'", 'data:', 'blob:', ...(mediaOrigin ? [mediaOrigin] : []), ...(gamesOrigin ? [gamesOrigin] : [])].join(' ');
}

/**
 * Step 28: video and audio (the preview clips) from the feed origin and the media bucket, nothing else. Part 6: and `blob:`,
 * the page's own object URLs: the moment composer plays the kept clip and the reaction from memory before anything is sent.
 */
export function mediaSrc(mediaOrigin: string | null = null, gamesOrigin: string | null = null): string {
  return ['media-src', "'self'", 'blob:', ...(mediaOrigin ? [mediaOrigin] : []), ...(gamesOrigin ? [gamesOrigin] : [])].join(' ');
}

/** An origin named by a policy: the URL's origin, or null when there is none. */
const originOf = (url: string | null | undefined): string | null => (url ? new URL(url).origin : null);

/**
 * The built `index.html`'s `<meta>` policy (for hosts that drop the header): the resource directives of `feedCsp`. A page
 * with both obeys both, so the meta names the game origin wherever the header does (Remix, 2026-12-16).
 */
export function metaCsp(supabaseOrigin: string | null, mediaOrigin: string | null = null, gamesOrigin: string | null = null): string {
  const games = originOf(gamesOrigin);
  return [connectSrc(supabaseOrigin, mediaOrigin), imgSrc(mediaOrigin, games), mediaSrc(mediaOrigin, games)].join('; ');
}

export interface FeedCspOptions {
  /** The game origin the feed frames (`VITE_GAMES_ORIGIN`). */
  gamesOrigin: string;
  /** The Supabase project's origin, or null when the build has none. */
  supabaseOrigin: string | null;
  /** Step 28: the media bucket's origin (`VITE_MEDIA_BASE`), or null/absent when media is local. */
  mediaOrigin?: string | null;
}

/**
 * The feed's CSP header (step 42). Narrow on purpose: the directives that cannot break a screen and
 * close real holes. Frames come from the game origin only (every game, engine or build, runs there),
 * no site may frame the feed, no plugins, no `<base>` rewrites, forms post nowhere else, and the
 * connections are step 23's. Step 28: images and media from the feed origin and the media bucket only
 * (`img-src`, `media-src`). Scripts and styles stay unrestricted until the ads origin is known (a real
 * ad network adds `frame-src <ads origin>`, docs/ads.md); the built `index.html` repeats the resource
 * directives as a `<meta>` for hosts that drop the header (`metaCsp`).
 */
export function feedCsp({ gamesOrigin, supabaseOrigin, mediaOrigin = null }: FeedCspOptions): string {
  const games = new URL(gamesOrigin).origin;
  return [
    connectSrc(supabaseOrigin, mediaOrigin),
    // Remix (2026-12-16): a remix's face on the face wall and its start and end voices are files of its build on the game origin.
    imgSrc(mediaOrigin, games),
    mediaSrc(mediaOrigin, games),
    `frame-src ${games}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/**
 * The merge (2026-12-08, docs/merge-mminer.md step 5): mMiner Studio, built by `apps/studio` (base `/studio/`) and served
 * by this origin at `/studio/*`. The studio never runs game code (play tests and script checks go to the play frame on
 * the game origin, `/studio-play/`, framed from `frame-src <game origin>`), so its pages get the feed's policy plus
 * `script-src 'self'`; and `blob:`/`data:` where it shows, loads and reads the creator's own pictures and sounds (kept in
 * IndexedDB, handed around as `blob:` and `data:` URLs). The mMiner session checked every studio flow under this policy
 * (MOVE.md). The camera is the one feature it may use that the feed never does (`STUDIO_PERMISSIONS_POLICY`): the face
 * photo, which the studio opens only for a signed-in account whose profile says 16 and over (the owner's photo rule;
 * the mMiner session's `apps/studio/src/studio/account.ts`, `cameraAccess`). Never for a frame (`self` only).
 * Part 5b (the owner's decisions of 2026-12-09): the microphone too, for the preview editor's face clips and voice-over
 * (16 and over only, after the consent step; docs/preview-editor.md). The feed's policy keeps both off.
 * Remix (2026-12-16): `connect-src` names the game origin too: the remix screen copies a published game by fetching its
 * build's `game.js` and files from there (`apps/studio/src/studio/remix/source.ts`; the game origin answers them with
 * `Access-Control-Allow-Origin: *`). Without it every remix ended in "Your copy could not be made".
 */
export const STUDIO_PATH = '/studio/';
// Part 6: the feed's policy now gives its own page the camera and microphone too (above), so the two are the same.
export const STUDIO_PERMISSIONS_POLICY = PERMISSIONS_POLICY;

export function studioCsp({ gamesOrigin, supabaseOrigin, mediaOrigin = null }: FeedCspOptions): string {
  const games = new URL(gamesOrigin).origin;
  return [
    "script-src 'self'",
    `${connectSrc(supabaseOrigin, mediaOrigin)} ${games} data: blob:`,
    ['img-src', "'self'", 'data:', 'blob:', ...(mediaOrigin ? [mediaOrigin] : [])].join(' '),
    ['media-src', "'self'", 'data:', 'blob:', ...(mediaOrigin ? [mediaOrigin] : [])].join(' '),
    `frame-src ${games}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/** Headers of every page and file of the feed origin. */
export function siteHeaders(options: FeedCspOptions, { indexing = SEARCH_INDEXING } = {}): Record<string, string> {
  return {
    'Content-Security-Policy': feedCsp(options),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': PERMISSIONS_POLICY,
    ...(indexing ? {} : NOINDEX_HEADER),
  };
}

/**
 * Headers Cloudflare Pages adds to every response that the feed removes (`! Name` in `_headers`):
 * Pages sends `Access-Control-Allow-Origin: *` on every file by default, and CORS belongs on the
 * shared game data only (the more specific `/catalog/*` rule puts it back; checked
 * on the live site in step 42).
 */
export const DETACHED_DEFAULTS = ['Access-Control-Allow-Origin'] as const;

function block(path: string, headers: Record<string, string>, detach: readonly string[] = [], replace: readonly string[] = []): string[] {
  return [path, ...replace.map((name) => `  ! ${name}`), ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ...detach.map((name) => `  ! ${name}`), ''];
}

/** `_headers` for Cloudflare Pages (the feed origin), written into the build by `apps/web/vite.config.ts`. */
export function feedHeadersFile(options: FeedCspOptions, { indexing = SEARCH_INDEXING } = {}): string {
  return [
    '# Headers for the feed origin (Cloudflare Pages format). Generated by apps/web/vite.config.ts from',
    '# src/hosting/headers.ts; see docs/deploy.md. No header is set by two rules that can match one path',
    '# (Pages would join the values). Pages adds Access-Control-Allow-Origin: * everywhere: detached on /*,',
    '# set again on the shared game data only.',
    ...block('/*', siteHeaders(options, { indexing }), DETACHED_DEFAULTS),
    '# The HTML, the service worker and the manifest: revalidated on every load.',
    ...REVALIDATE_PATHS.flatMap((path) => block(path, { 'Cache-Control': REVALIDATE_CACHE_CONTROL })),
    '# Public game data read by the game origin: CORS, shared through the HTTP cache with the prefetch.',
    ...SHARED_DATA_PATHS.flatMap((prefix) => block(`${prefix}*`, catalogHeaders())),
    '# The hashed bundle.',
    ...block('/assets/*', { 'Cache-Control': ASSETS_CACHE_CONTROL }),
    '# The pictures of shared links, each named by its hash, and their list.',
    ...block(SHARE_PICTURES, { 'Cache-Control': ASSETS_CACHE_CONTROL }),
    ...block(SHARE_LIST, { 'Cache-Control': REVALIDATE_CACHE_CONTROL }),
    "# The merge: mMiner Studio. Its own policy and the camera (its face photo, 16 and over) in place of the feed's (detached",
    '# first: Pages applies rules in file order, so the two are never joined), and its hashed bundle immutable.',
    ...block(`${STUDIO_PATH}*`, { 'Content-Security-Policy': studioCsp(options), 'Permissions-Policy': STUDIO_PERMISSIONS_POLICY }, [], ['Content-Security-Policy', 'Permissions-Policy']),
    ...block(`${STUDIO_PATH}assets/*`, { 'Cache-Control': ASSETS_CACHE_CONTROL }),
  ].join('\n');
}
