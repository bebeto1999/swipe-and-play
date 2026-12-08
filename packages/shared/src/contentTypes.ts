/**
 * The merge's step 9 (2026-12-08): one map from a file's extension to the `Content-Type` it is sent with, for every place
 * that serves or stores files: the review's published game files (tools/review `worker.ts`, which stores the type with
 * each object in R2), the game origin's `/u/<id>/` function for an object stored without one (apps/games
 * `studioGames.ts`), the owner's server's static files (apps/server `static.ts`), the build checker's local game origin
 * (tools/sap-check `server.ts`) and the game origin's dev server for the studio's play frame (apps/games
 * `vite.config.ts`, which imports this file by its path). Each used to keep its own list, and they had drifted apart.
 *
 * Plain TS with no imports: the Pages Function, the Node bundles and the Vite config all take it as it is. A name with no
 * extension, a dotfile (`.png` alone) and an extension not listed get `application/octet-stream`, which a browser never
 * runs or renders as a page.
 */

/** The type of a file whose extension is not listed (or that has none). */
export const DEFAULT_CONTENT_TYPE = 'application/octet-stream';

const TEXT = (type: string) => `${type}; charset=utf-8`;

/** Lower-case extension (no dot) to its type. Text types carry `charset=utf-8`; JSON, XML and SVG declare their own. */
export const CONTENT_TYPES: Readonly<Record<string, string>> = {
  html: TEXT('text/html'),
  htm: TEXT('text/html'),
  js: TEXT('text/javascript'),
  mjs: TEXT('text/javascript'),
  cjs: TEXT('text/javascript'),
  css: TEXT('text/css'),
  txt: TEXT('text/plain'),
  md: TEXT('text/markdown'),
  csv: TEXT('text/csv'),
  json: 'application/json',
  map: 'application/json',
  webmanifest: 'application/manifest+json',
  xml: 'application/xml',
  wasm: 'application/wasm',
  zip: 'application/zip',
  pdf: 'application/pdf',
  bin: DEFAULT_CONTENT_TYPE,
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  ktx2: 'image/ktx2',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

/**
 * The type of a file by its name or path (`/` or `\` separated): the extension of its last part, as `path.extname`
 * reads it (after the last dot that is not the name's first character), in any case.
 */
export function contentTypeOf(path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return DEFAULT_CONTENT_TYPE;
  const extension = name.slice(dot + 1).toLowerCase();
  // Own keys only: `x.constructor` is no type.
  return Object.prototype.hasOwnProperty.call(CONTENT_TYPES, extension) ? (CONTENT_TYPES[extension] ?? DEFAULT_CONTENT_TYPE) : DEFAULT_CONTENT_TYPE;
}
