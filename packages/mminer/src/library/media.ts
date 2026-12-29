/**
 * Where the engine's served files are: the art library (library/), the Swipe & Play SDK (sdk/) and the
 * Draco decoder (draco/). By default the app's own base URL (the studio serves them at /studio/...);
 * VITE_MEDIA_BASE moves them elsewhere (a bucket such as R2) without a code change. Ends with '/'.
 */
export function mediaBase(): string {
  const media = import.meta.env.VITE_MEDIA_BASE as string | undefined;
  const base = media || import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/**
 * The site our songs lie on (library/songs.ts, songPath): the game site, which serves the play frame too. Without one (local
 * development, a preview) the page's own server has them.
 */
export function songBase(): string {
  const play = import.meta.env.VITE_STUDIO_PLAY_URL as string | undefined;
  return new URL(play || '/', typeof location !== 'undefined' ? location.href : 'http://localhost/').origin;
}

/**
 * The absolute URL of an asset's stored url: library art is stored relative ('library/pack/coin.webp')
 * and lives under the media base; anything else resolves against the page.
 */
export function assetUrl(url: string): string {
  const page = typeof location !== 'undefined' ? location.href : 'http://localhost/';
  const lib = /^(?:\.?\/)?library\//;
  return lib.test(url) ? new URL(url.replace(/^\.?\//, ''), new URL(mediaBase(), page)).href : new URL(url, page).href;
}
