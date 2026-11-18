import { isThirdPartySource } from '@sap/shared';
import { getManifest, validateCreatorGame, validateGame, type Game, type Issue, type TemplateManifest } from '@sap/templates';

export interface LoadedGame {
  game: Game;
  manifest: TemplateManifest;
}

/** A game JSON that cannot run, with the issues named by path. */
export class GameLoadError extends Error {
  readonly issues: ReadonlyArray<Issue>;
  readonly url: string | null;

  constructor(message: string, issues: ReadonlyArray<Issue>, url: string | null = null) {
    super(message);
    this.name = 'GameLoadError';
    this.issues = issues;
    this.url = url;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * Checks a parsed game JSON against its template's manifest. Pure; no network. With `url`, the
 * game's asset URLs are made absolute against it (`/catalog/assets/x.svg` in a game fetched from
 * the feed origin points at the feed origin, not at the player's), like links in an HTML page.
 */
export function resolveGame(input: unknown, url: string | null = null): LoadedGame {
  // Step 21: a submitted or licensed game is its own page on the game origin (its entry's `build`);
  // the feed frames that page, never this player. Say so instead of "names no template".
  if (isRecord(input) && isThirdPartySource(input.source)) {
    const where = typeof input.build === 'string' ? ` (${input.build})` : '';
    throw new GameLoadError(`A ${input.source} game runs its own build${where}, not the engine player`, [{ path: 'source', message: `${input.source}: open its build page, not /play/` }], url);
  }
  const template = isRecord(input) && typeof input.template === 'string' ? input.template : null;
  if (template === null) throw new GameLoadError('The game JSON names no template', [{ path: 'template', message: 'missing' }], url);
  const manifest = getManifest(template);
  if (!manifest) throw new GameLoadError(`Unknown template "${template}"`, [{ path: 'template', message: `unknown template "${template}"` }], url);
  const checked = validateGame(manifest, input);
  if (!checked.ok) throw new GameLoadError(`The game does not fit template "${template}"`, checked.issues, url);
  return { game: url ? withAbsoluteAssets(checked.value, url) : checked.value, manifest };
}

/**
 * Step 35, the inline route (`sap:game`, docs/game-host.md): a game handed over the bridge by the host
 * (the editor's draft, a creation published on this device), checked again here whatever the host
 * checked: its template's schema (`validateGame`) and the creator rules (`validateCreatorGame`: an engine
 * game, no clip, no handle mode, every asset a library path of its own slot, at most 64 KB). Its library
 * paths resolve against the HOST's origin (`hostOrigin`, the origin the message came from), which serves
 * `/library/`, exactly as a catalog game's resolve against its JSON's URL there. Throws a GameLoadError
 * (url `inline`) naming the issues.
 */
export function resolveInlineGame(input: unknown, hostOrigin: string): LoadedGame {
  const url = 'inline';
  const template = isRecord(input) && typeof input.template === 'string' ? input.template : null;
  if (template === null) throw new GameLoadError('The game names no template', [{ path: 'template', message: 'missing' }], url);
  const manifest = getManifest(template);
  if (!manifest) throw new GameLoadError(`Unknown template "${template}"`, [{ path: 'template', message: `unknown template "${template}"` }], url);
  const checked = validateCreatorGame(manifest, input);
  if (!checked.ok) throw new GameLoadError(`The game does not fit template "${template}"`, checked.issues, url);
  let base: string;
  try {
    base = new URL('/', hostOrigin).href;
  } catch {
    throw new GameLoadError('The host has no origin to load the game’s pictures from', [{ path: '', message: `not an origin: ${hostOrigin}` }], url);
  }
  return { game: withAbsoluteAssets(checked.value, base), manifest };
}

/**
 * Asset URLs (and the preview's clip and poster, step 12) resolved against the game JSON's URL;
 * a URL that cannot be resolved is kept as written.
 */
export function withAbsoluteAssets(game: Game, url: string): Game {
  let base: URL;
  try {
    base = new URL(url, typeof location === 'undefined' ? undefined : location.href);
  } catch {
    return game;
  }
  return mapGameUrls(game, (href) => {
    try {
      return new URL(href, base).href;
    } catch {
      return href;
    }
  });
}

/**
 * Step 28: the game's asset and preview URLs passed through a media resolver (`@sap/shared`
 * `createMediaResolver(...).resolve`): a library picture or sound, clip, still or poster that the media
 * manifest lists loads from the R2 bucket (`<base>/<key>`), anything else stays as it is. Apply it after
 * `withAbsoluteAssets` (the resolver matches absolute URLs on the feed origin). The player page does,
 * when its build has a media base.
 */
export function withResolvedMedia(game: Game, resolve: (href: string) => string): Game {
  return mapGameUrls(game, resolve);
}

/** Every asset URL and preview URL of a game through `map`; nothing else changes. */
function mapGameUrls(game: Game, map: (href: string) => string): Game {
  const assets: Record<string, string> = {};
  for (const [slot, href] of Object.entries(game.assets)) assets[slot] = map(href);
  if (!game.preview) return { ...game, assets };
  const preview = { ...game.preview };
  if (preview.clip !== undefined) preview.clip = map(preview.clip);
  if (preview.clips !== undefined) preview.clips = preview.clips.map(map);
  if (preview.poster !== undefined) preview.poster = map(preview.poster);
  if (preview.still !== undefined) preview.still = map(preview.still);
  return { ...game, assets, preview };
}

/** Fetches a game JSON by URL and checks it. Rejects with a GameLoadError. */
export async function loadGame(url: string, fetchImpl: typeof fetch = fetch): Promise<LoadedGame> {
  let response: Response;
  try {
    response = await fetchImpl(url, { credentials: 'omit' });
  } catch (error) {
    throw new GameLoadError(`Could not fetch ${url}`, [{ path: '', message: error instanceof Error ? error.message : 'network error' }], url);
  }
  if (!response.ok) throw new GameLoadError(`Could not fetch ${url}`, [{ path: '', message: `HTTP ${response.status}` }], url);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new GameLoadError(`${url} is not JSON`, [{ path: '', message: 'not valid JSON' }], url);
  }
  return resolveGame(json, url);
}
