/**
 * Media on Cloudflare R2 (step 28, `um0od3s` "Preview clips: short MP4 on Cloudflare R2 with the CDN
 * cache in front"). Plain TS (its one import, `./photo`, has none): the web bundle, the game origin's player, the catalog
 * form's upload tool and both Vite configs (by relative path, they cannot load a workspace package)
 * share it.
 *
 * The media (the clips, stills and posters under `/catalog/assets/<id>/` and the asset library's
 * pictures and sounds under `/library/`) stay committed and served by the feed origin, exactly as
 * before; `npm run media:upload` also puts each file in the R2 bucket under a content-hashed key
 * (`clips/<id>.<hash8>.mp4`, `library/<template>/<slot>/<look>.<hash8>.svg`: cached for a year,
 * immutable) and writes the media manifest `/catalog/media.json` = `{version, objects: {<local
 * path>: <key>}}`. When a build has a media base (`VITE_MEDIA_BASE`, the bucket's public address) the
 * app and the player resolve every local media path through the manifest to `<base>/<key>`; without
 * one (tests, lint, the e2e, offline dev) or without an entry, the local file is used as it always was.
 * Game JSON, the index, the manifests and `library.json` are data and stay on the feed origin.
 *
 * Step 37: one relative import, `./photo` (plain TS without imports itself): a creator's checked picture
 * (`photos/<user>/<sha256>.<ext>`) resolves to `<base>/photos/...` with the base alone. v1.2 step 1: a second
 * one, `./publish` (no imports either): a creator game's poster, clips and still (`creator/<game>/...`) the same way.
 * Part 6 (2026-12-10): a player's moment (`moments/<user>/<moment>.<hash8>.mp4` and `.webp`) the same way too, by the
 * pattern below (kept here, not imported, so this module's imports stay two; `./moments` `MOMENT_FILE_KEY` is the same).
 * Stories (2026-12-15): a story's file (`teasers/<user>/<story>.<hash8>.mp4` and `.webp`) the same way, by its pattern below.
 */
import { isScreenedPhotoPath } from './photo';
import { isCreatorMediaPath } from './publish';

export const MEDIA_MANIFEST_VERSION = 1;

/** Part 6: a moment's made file in the bucket (`@sap/shared/moments` `MOMENT_FILE_KEY`, the same pattern). */
const MOMENT_MEDIA_PATH = /^moments\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}\.(mp4|webp)$/;
export const isMomentMediaPath = (path: unknown): path is string => typeof path === 'string' && MOMENT_MEDIA_PATH.test(path);
/**
 * Stories (2026-12-15, found live: a story's video and cover were asked from the page's own origin, which answers the app's
 * page, so the viewer showed nothing): a story's made file in the bucket (`@sap/shared/teasers` `TEASER_FILE_KEY`, the same
 * pattern; kept here, not imported, as the moment's).
 */
const TEASER_MEDIA_PATH = /^teasers\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}\.(mp4|webp)$/;
export const isTeaserMediaPath = (path: unknown): path is string => typeof path === 'string' && TEASER_MEDIA_PATH.test(path);
/** The media manifest's file name, beside `index.json` and `clips.json` in the catalog folder. */
export const MEDIA_MANIFEST_FILE = 'media.json';
/** Where the feed origin serves it (the catalog's CORS and caching apply: the game origin reads it too). */
export const MEDIA_MANIFEST_URL = '/catalog/media.json';
/** Every media object's `Cache-Control`: its key changes with its bytes, so it never changes. */
export const MEDIA_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** The bucket's key prefixes (the upload writes under these and nothing else; v1.2 step 6: `drawings/`, a catalog game's own drawing). */
export const MEDIA_PREFIXES = ['clips/', 'stills/', 'posters/', 'library/', 'drawings/'] as const;
export type MediaPrefix = (typeof MEDIA_PREFIXES)[number];
/** Build modes that never read media from R2 (the unit tests, the design lint): the same as Supabase's. */
export const MEDIA_OFF_MODES: readonly string[] = ['test', 'lint'];
/** The local paths that are media (the manifest's keys start with one of them). */
export const MEDIA_LOCAL_PREFIXES = ['/catalog/assets/', '/library/'] as const;
/**
 * The deck media step: a GATED catalog's preview files (`/catalog/<folder>/assets/<id>/...`, the decks behind the catalog
 * gate, mapped by the gated folder's own `media.json`) are media too. Matched by shape, never by the folder's name: this module
 * is in every bundle, and a build without the gate must name nothing of the gated catalog.
 */
const GATED_MEDIA_PATH = /^\/catalog\/[a-z0-9]+\/assets\//;

export interface MediaManifest {
  version: typeof MEDIA_MANIFEST_VERSION;
  /** Local root-relative path on the feed origin (`/library/runner/hero/neon.svg`) → its key in the bucket. */
  objects: Record<string, string>;
}

/** The part of the env (`import.meta.env`, or a config's `loadEnv`) the media switch reads. */
export interface MediaEnv {
  VITE_MEDIA_BASE?: string;
  /** `1` turns R2 off whatever the base says (the e2e's dev servers set it). */
  VITE_MEDIA_OFF?: string;
  MODE?: string;
  DEV?: boolean;
}

export interface MediaConfig {
  /** The public base address, no trailing slash (`https://pub-<id>.r2.dev`, later a custom domain). */
  base: string;
  /** Its origin: what the CSPs and the service worker's route name. */
  origin: string;
}

const truthy = (value: string | undefined): boolean => /^(1|true|yes|on)$/i.test(value?.trim() ?? '');
const isLocalHost = (host: string): boolean => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');

/**
 * A media base address, checked: https (http only for a local host), no query, hash or credentials;
 * trailing slashes dropped. Null for anything else (a typo never sends the app elsewhere).
 */
export function mediaBaseOf(raw: string | null | undefined): MediaConfig | null {
  const text = raw?.trim() ?? '';
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname))) return null;
  if (url.search || url.hash || url.username || url.password) return null;
  const base = `${url.origin}${url.pathname}`.replace(/\/+$/, '');
  return { base, origin: url.origin };
}

/**
 * Whether this build reads media from R2, and from where: null when the base is missing or invalid,
 * `VITE_MEDIA_OFF` is set, the build is a test or lint build, or a dev build runs under automation
 * (the e2e and the clip recorder stay hermetic even on a reused dev server). The rules of
 * `supabaseConfig` (step 23).
 */
export function mediaConfig(env: MediaEnv, options: { automated?: boolean } = {}): MediaConfig | null {
  if (truthy(env.VITE_MEDIA_OFF)) return null;
  if (env.MODE !== undefined && MEDIA_OFF_MODES.includes(env.MODE)) return null;
  if (env.DEV === true && options.automated === true) return null;
  return mediaBaseOf(env.VITE_MEDIA_BASE);
}

/** A key the upload may write: under one of `MEDIA_PREFIXES`, lower-case letters, digits, `-`, `_`, `.` and `/` only, no empty or dot segment. */
export function isMediaKey(key: string): boolean {
  if (!MEDIA_PREFIXES.some((prefix) => key.startsWith(prefix))) return false;
  if (!/^[a-z0-9][a-z0-9._/-]*$/.test(key)) return false;
  return key.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/** A local media path: root-relative, under `/catalog/assets/` or `/library/` (or a gated catalog's assets), plain characters only. */
export function isMediaPath(path: string): boolean {
  return (MEDIA_LOCAL_PREFIXES.some((prefix) => path.startsWith(prefix)) || GATED_MEDIA_PATH.test(path)) && /^\/[a-z0-9._/-]+$/i.test(path) && !path.includes('..');
}

/** The manifest from parsed JSON, or null when it is not one (an unknown version, a bad path or key). */
export function parseMediaManifest(json: unknown): MediaManifest | null {
  if (typeof json !== 'object' || json === null) return null;
  const { version, objects } = json as { version?: unknown; objects?: unknown };
  if (version !== MEDIA_MANIFEST_VERSION || typeof objects !== 'object' || objects === null || Array.isArray(objects)) return null;
  const checked: Record<string, string> = {};
  for (const [path, key] of Object.entries(objects as Record<string, unknown>)) {
    if (!isMediaPath(path) || typeof key !== 'string' || !isMediaKey(key)) return null;
    checked[path] = key;
  }
  return { version: MEDIA_MANIFEST_VERSION, objects: checked };
}

export interface MediaResolver {
  /** The base media resolves to, or null when this resolver keeps everything local. */
  readonly base: string | null;
  /** True when a base and a manifest are both there (otherwise `resolve` returns what it is given). */
  readonly active: boolean;
  /**
   * The address to load `href` from: `<base>/<key>` when it is a file of the local origin that the
   * manifest lists, else `href` unchanged (another origin, a query or hash, no entry). A media path the
   * manifest lacks is logged once (it loads locally: run `npm run media:upload`).
   */
  resolve(href: string): string;
  /** The key of a local path, or null. */
  keyOf(path: string): string | null;
  /**
   * The deck media step: this resolver with another manifest's objects too (the gated catalog's `media.json`, read only on a
   * page whose gate is on); the same base, origin and warnings. Without a base it stays local (no manifest makes it active).
   */
  extend(more: MediaManifest): MediaResolver;
}

export interface MediaResolverOptions {
  base?: string | null;
  manifest?: MediaManifest | null;
  /** The local origin (the feed's): where the manifest's paths live; `href`s resolve against it. */
  origin: string;
  /** Where the one line per missing path goes (default `console.warn`). */
  warn?: (message: string) => void;
}

/** The resolver: one per page (the feed) or per game frame (the player). Pure apart from `warn`. */
export function createMediaResolver({ base = null, manifest = null, origin, warn = (message) => console.warn(message) }: MediaResolverOptions): MediaResolver {
  const active = Boolean(base && manifest);
  let local: string | null = null;
  try {
    local = new URL(origin).origin;
  } catch {
    local = null;
  }
  const warned = new Set<string>();
  const keyOf = (path: string): string | null => (manifest && Object.hasOwn(manifest.objects, path) ? (manifest.objects[path] ?? null) : null);
  const resolver: MediaResolver = {
    base: active ? base : null,
    active,
    keyOf,
    extend(more) {
      if (!base) return resolver;
      return createMediaResolver({ base, manifest: { version: MEDIA_MANIFEST_VERSION, objects: { ...(manifest?.objects ?? {}), ...more.objects } }, origin, warn });
    },
    resolve(href) {
      if (!base || !local) return href;
      let url: URL;
      try {
        url = new URL(href, local);
      } catch {
        return href;
      }
      if (url.origin !== local || url.search || url.hash) return href;
      // Step 37: a checked picture's key is its own address in the bucket (content-addressed, immutable),
      // so it needs the base only, no manifest entry.
      // v1.2 step 1: a creator game's poster, clips and still too (`creator/<game>/<name>.<hash8>.<ext>`).
      // Part 6: a player's moment too (`moments/<user>/<moment>.<hash8>.<ext>`).
      // Stories: a story's video and cover too (`teasers/<user>/<story>.<hash8>.<ext>`).
      const bucketPath = url.pathname.slice(1);
      if (isScreenedPhotoPath(bucketPath) || isCreatorMediaPath(bucketPath) || isMomentMediaPath(bucketPath) || isTeaserMediaPath(bucketPath)) return `${base}${url.pathname}`;
      if (!active) return href;
      const key = keyOf(url.pathname);
      if (key) return `${base}/${key}`;
      if (isMediaPath(url.pathname) && !warned.has(url.pathname)) {
        warned.add(url.pathname);
        warn(`media: ${url.pathname} is not in ${MEDIA_MANIFEST_FILE}, loading it from ${local} (run npm run media:upload)`);
      }
      return href;
    },
  };
  return resolver;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The media manifest at `url`, or null (network failure, not JSON, not a manifest). Never rejects. */
export async function fetchMediaManifest(url: string, fetchImpl: FetchLike = (input, init) => fetch(input, init)): Promise<MediaManifest | null> {
  try {
    // The deck media fix: revalidated every time (a stale manifest names keys an upload has since replaced).
    const response = await fetchImpl(url, { credentials: 'omit', cache: 'no-cache' });
    if (!response.ok) return null;
    return parseMediaManifest(await response.json());
  } catch {
    return null;
  }
}

export interface LoadMediaOptions {
  config: MediaConfig | null;
  /** The local origin (see `MediaResolverOptions.origin`); the manifest is `MEDIA_MANIFEST_URL` there. */
  origin: string;
  fetchImpl?: FetchLike;
  warn?: (message: string) => void;
}

/**
 * Fetches the manifest and makes the resolver; without a config, a local resolver at once (no
 * request). A manifest that cannot be read leaves everything local and says so once. Never rejects.
 */
export async function loadMediaResolver({ config, origin, fetchImpl, warn = (message) => console.warn(message) }: LoadMediaOptions): Promise<MediaResolver> {
  if (!config) return createMediaResolver({ origin, warn });
  let manifestUrl: string;
  try {
    manifestUrl = new URL(MEDIA_MANIFEST_URL, origin).href;
  } catch {
    return createMediaResolver({ origin, warn });
  }
  const manifest = await fetchMediaManifest(manifestUrl, fetchImpl);
  if (!manifest) warn(`media: ${manifestUrl} could not be read, every media file loads from ${origin}`);
  return createMediaResolver({ base: config.base, manifest, origin, warn });
}
