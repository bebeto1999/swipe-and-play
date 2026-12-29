/**
 * Media from Cloudflare R2 in the feed (step 28; the rules in `@sap/shared` `media.ts`, the upload in
 * `tools/catalog-form` `npm run media:upload`, docs/deploy.md "Media on R2").
 *
 * One resolver for the page: `mediaUrl(href)` turns a local clip, still, poster or library path into
 * `<VITE_MEDIA_BASE>/<key>` through the media manifest (`/catalog/media.json`), or leaves it as it is.
 * GameCard (clip sources, still, poster), the grid's and the profile's tiles (`previewUrl`) and the
 * prefetch (`assetUrls`) all ask it; the game origin's player makes its own from the same module. The
 * manifest is fetched once, beside the catalog index (`loadCatalogIndex` waits for both), so every
 * card renders with its final URLs. Without a media base (unit tests, the design lint, the e2e's dev
 * servers, a dev build under automation, `VITE_MEDIA_OFF`) nothing is fetched and every URL stays local.
 */
import { createMediaResolver, loadMediaResolver, mediaConfig, type MediaConfig, type MediaManifest, type MediaResolver } from '@sap/shared';
import { earlyFetch } from '../catalog/early';

/** This build's media base, or null (the switch's rules: `@sap/shared` `mediaConfig`). */
export function appMediaConfig(): MediaConfig | null {
  return mediaConfig(import.meta.env, { automated: typeof navigator !== 'undefined' && navigator.webdriver === true });
}

const pageOrigin = (): string => (typeof location === 'undefined' ? 'http://localhost' : location.origin);

let current: MediaResolver | null = null;
let loading: Promise<MediaResolver> | null = null;

/** The page's resolver as it stands: local until `loadAppMedia` has read the manifest. */
export function appMedia(): MediaResolver {
  current ??= createMediaResolver({ origin: pageOrigin() });
  return current;
}

/** Reads the media manifest once per page (no request without a media base). Never rejects. */
export function loadAppMedia(fetchImpl: (input: string, init?: RequestInit) => Promise<Response> = (input, init) => earlyFetch(input, init)): Promise<MediaResolver> {
  loading ??= loadMediaResolver({ config: appMediaConfig(), origin: pageOrigin(), fetchImpl }).then((resolver) => {
    current = resolver;
    return resolver;
  });
  return loading;
}

/** Where to load a media file from: `<base>/<key>` when the manifest lists it, else `href` unchanged. */
export function mediaUrl(href: string): string {
  return appMedia().resolve(href);
}

/**
 * Part 5b: a bucket key the database names (a Studio game's preview video or poster, `creator/<game>/<name>.<hash8>.<ext>`)
 * as the URL to load it from: on the media origin when there is a media base (the resolver maps every `creator/` path
 * there, `@sap/shared` `media.ts`), else the same path on this page's origin (a dev server's own files).
 */
export function mediaKeyUrl(key: string): string {
  return mediaUrl(new URL(`/${key.replace(/^\/+/, '')}`, pageOrigin()).href);
}

/**
 * `crossOrigin` for an `<img>` or `<video>` of a media URL: `anonymous` when it lives on another origin
 * (the bucket), so the request is a CORS one (the bucket allows the web origins, `infra/r2-cors.json`)
 * and the service worker can keep a readable copy (an opaque response can be neither sliced into the
 * ranges a video asks for nor counted at its size); nothing for a local file (exactly as before).
 */
export function mediaCrossOrigin(url: string | undefined): 'anonymous' | undefined {
  if (!url) return undefined;
  try {
    return new URL(url, pageOrigin()).origin === pageOrigin() ? undefined : 'anonymous';
  } catch {
    return undefined;
  }
}

/**
 * The deck media step: add a gated catalog's media manifest to the page's resolver (`catalog/v2.ts`, only on a page whose gate
 * is on, after the published manifest has loaded). Without a media base nothing changes.
 */
export function extendAppMedia(more: MediaManifest): MediaResolver {
  current = appMedia().extend(more);
  loading = Promise.resolve(current);
  return current;
}

/** Tests only: use this resolver (or the default local one with null) and forget any load. */
export function setAppMedia(resolver: MediaResolver | null): void {
  current = resolver;
  loading = resolver ? Promise.resolve(resolver) : null;
}
