/**
 * Where the engine's files are on disk, wherever the tests run from (this package's folder, or the
 * monorepo root with the root vitest config): paths are found from this file, never from the cwd.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The engine package's folder (packages/mminer). */
export const PKG = fileURLToPath(new URL('../../', import.meta.url));
/** The files the studio serves at its base URL: library/, draco/, sdk/. */
export const MEDIA = join(PKG, 'media');
/** The file behind a served url such as 'library/pack/coin.webp' or './sdk/sap-sdk.js'. */
export const mediaFile = (url: string) => join(MEDIA, url.replace(/^\.?\//, ''));
/** The built runtime (npm run build:runtime in this package). */
export const RUNTIME_FILE = join(PKG, 'dist-runtime', 'mminer-runtime.js');
