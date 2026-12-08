/**
 * What the review compares a build with (`ReviewInputs`): the feed SDK the studio puts in every build, the
 * hashes of the engine's library files (pictures with these bytes are mMiner's art, not the creator's), and
 * the engine runtimes the game origin hosts.
 *
 * - `repoInputs(root)`: from this repository (the tests, a review run on the PC).
 * - `siteInputs(...)`: from the live sites, so the owner's server follows every deploy without being updated:
 *   the SDK and the library list as the web origin serves them under `/studio/` (what the studio builds with),
 *   and the runtime a build names, fetched from the game origin and kept only when its bytes match its name.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ReviewInputs } from './review';

/** A hosted runtime's file name: its sha256's first 8 hex digits (scripts/engine-runtime.mjs). */
export const RUNTIME_NAME = /^mminer-runtime-([0-9a-f]{8})\.js$/;
const RUNTIME_URL = /^\/assets\/(mminer-runtime-[0-9a-f]{8}\.js)$/;

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** The library's sha256 list out of `library/index.json` (`{files: [{sha256}]}`). */
export function libraryHashes(index: unknown): Set<string> {
  const files = typeof index === 'object' && index !== null ? (index as { files?: unknown }).files : undefined;
  if (!Array.isArray(files)) throw new Error('library/index.json has no files list');
  const out = new Set<string>();
  for (const file of files) {
    const hash = typeof file === 'object' && file !== null ? (file as { sha256?: unknown }).sha256 : undefined;
    if (typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)) out.add(hash);
  }
  if (!out.size) throw new Error('library/index.json lists no file');
  return out;
}

/** The inputs as this repository has them (`root` ends with a slash or not). */
export function repoInputs(root: string): ReviewInputs {
  const sdk = readFileSync(join(root, 'packages', 'sdk', 'bundle', 'sap-sdk.js'), 'utf8');
  const library = libraryHashes(JSON.parse(readFileSync(join(root, 'packages', 'mminer', 'media', 'library', 'index.json'), 'utf8')));
  const dir = join(root, 'apps', 'games', 'public', 'assets');
  const runtimes = new Set<string>();
  for (const file of existsSync(dir) ? readdirSync(dir) : []) {
    const match = RUNTIME_NAME.exec(file);
    if (!match) continue;
    if (!sha256(new Uint8Array(readFileSync(join(dir, file)))).startsWith(match[1] ?? '-')) throw new Error(`${file}: its bytes do not match its name`);
    runtimes.add(`/assets/${file}`);
  }
  return { sdk, library, runtimes };
}

/** The runtime URL a build's `swipeandplay.json` names, or null. */
export function namedRuntime(files: Record<string, Uint8Array>): string | null {
  try {
    const listing = JSON.parse(new TextDecoder().decode(files['swipeandplay.json'])) as { runtime?: unknown };
    return typeof listing.runtime === 'string' ? listing.runtime : null;
  } catch {
    return null;
  }
}

export interface SiteInputsOptions {
  /** The web origin (`https://swipeandplay.pages.dev`): `/studio/sdk/sap-sdk.js` and `/studio/library/index.json`. */
  web: string;
  /** The game origin (`https://swipeandplay-games.pages.dev`): `/assets/mminer-runtime-<sha8>.js`. */
  games: string;
  fetch?: typeof fetch;
  /** How long the SDK and the library list are kept before they are read again (default 5 minutes). */
  keepMs?: number;
  now?: () => number;
}

/** The inputs from the live sites, for one build at a time. */
export function siteInputs(options: SiteInputsOptions): (files: Record<string, Uint8Array>) => Promise<ReviewInputs> {
  const get = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const keepMs = options.keepMs ?? 5 * 60_000;
  const web = options.web.replace(/\/+$/, '');
  const games = options.games.replace(/\/+$/, '');
  let kept: { at: number; sdk: string; library: Set<string> } | null = null;
  const hosted = new Set<string>();

  const read = async (url: string): Promise<Uint8Array> => {
    const response = await get(url, { headers: { 'cache-control': 'no-cache' } });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  };

  return async (files) => {
    if (!kept || now() - kept.at > keepMs) {
      const [sdk, index] = await Promise.all([read(`${web}/studio/sdk/sap-sdk.js`), read(`${web}/studio/library/index.json`)]);
      kept = { at: now(), sdk: new TextDecoder().decode(sdk), library: libraryHashes(JSON.parse(new TextDecoder().decode(index))) };
    }
    const runtimes = new Set<string>();
    const named = namedRuntime(files);
    const match = named ? RUNTIME_URL.exec(named) : null;
    if (named && match) {
      if (!hosted.has(named)) {
        const response = await get(`${games}${named}`);
        if (response.ok) {
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (sha256(bytes).startsWith(RUNTIME_NAME.exec(match[1] ?? '')?.[1] ?? '-')) hosted.add(named);
        } else if (response.status !== 404) throw new Error(`${games}${named} answered ${response.status}`);
      }
      if (hosted.has(named)) runtimes.add(named);
    }
    return { sdk: kept.sdk, library: kept.library, runtimes };
  };
}
