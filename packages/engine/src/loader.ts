import { PHOTOS_MAX_BYTES, isPhotoPath, isScreenedPhotoPath, isThirdPartySource, looksLikePhotoPath, readPhotoData } from '@sap/shared';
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
  // Step 36: a creator's own picture is named by a local `photo:` path that only its device resolves, and
  // reaches a frame only over the inline route with its data; a game from a URL never takes one.
  const local = isRecord(input) && isRecord(input.assets) ? Object.entries(input.assets).filter(([, href]) => looksLikePhotoPath(href)) : [];
  if (local.length) throw new GameLoadError('A picture from a device plays only on that device, never from a URL', local.map(([slot]) => ({ path: `assets.${slot}`, message: 'a photo: path is taken over the inline route only, with its picture' })), url);
  const checked = validateGame(manifest, input);
  if (!checked.ok) throw new GameLoadError(`The game does not fit template "${template}"`, checked.issues, url);
  const game = withRuleSounds(manifest, checked.value);
  return { game: url ? withAbsoluteAssets(game, url) : game, manifest };
}

/** v1.2 step 4: how a sound slot's other look is keyed in a loaded game's assets (`jump@soft`); no slot id has it. */
export const RULE_SOUND_JOIN = '@';
const LIBRARY_SOUND = /^(\/library\/[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*\/)[a-z][a-z0-9-]*(\.wav)$/;

/**
 * v1.2 step 4: a rule card that changes the sound style names one of the library's sound looks. Each of the
 * game's library sounds in that look joins the game's assets as `<slot>@<look>` (after validation: never a
 * key a game JSON may hold), so it loads and resolves (absolute, then the media bucket) like the slot's own
 * file, and the Player's sound bank plays it once the card fires. A sound that is not a library path gets no
 * other look. Nothing changes for a game without such a card.
 */
export function withRuleSounds(manifest: TemplateManifest, game: Game): Game {
  const looks = [...new Set((game.rules ?? []).flatMap((card) => (card.effect === 'sounds' && card.to ? [card.to] : [])))];
  if (!looks.length) return game;
  const assets: Record<string, string> = { ...game.assets };
  for (const slot of manifest.assetSlots) {
    const match = slot.kind === 'sound' ? LIBRARY_SOUND.exec(game.assets[slot.id] ?? '') : null;
    if (!match) continue;
    for (const look of looks) assets[`${slot.id}${RULE_SOUND_JOIN}${look}`] = `${match[1]}${look}${match[2]}`;
  }
  return { ...game, assets };
}

/**
 * Step 36: the pictures an inline game names by `photo:` path, checked against what came with it: each
 * one there and a PNG or WebP data URL within `PHOTO_MAX_BYTES` (`@sap/shared` `readPhotoData`: type,
 * base64, signature, size), and all of them together within `PHOTOS_MAX_BYTES`. Returns the issues.
 */
export function inlinePhotoIssues(game: Pick<Game, 'assets'>, photos: Readonly<Record<string, unknown>> | undefined): Issue[] {
  const issues: Issue[] = [];
  let total = 0;
  for (const [slot, href] of Object.entries(game.assets)) {
    // Step 37: a checked picture (`photos/<user>/<sha256>.<ext>`) may come with the game (the creator's
    // device has its copy) or not (it loads from the media bucket); what comes is checked the same way.
    const screened = isScreenedPhotoPath(href);
    if (!isPhotoPath(href) && !screened) continue;
    const data = photos && Object.hasOwn(photos, href) ? photos[href] : undefined;
    if (data === undefined) {
      if (!screened) issues.push({ path: `assets.${slot}`, message: 'its picture did not come with the game (it is not on this device any more?)' });
      continue;
    }
    const read = readPhotoData(data);
    if ('problem' in read) issues.push({ path: `assets.${slot}`, message: `its picture is ${read.problem}` });
    else total += read.bytes;
  }
  if (total > PHOTOS_MAX_BYTES) issues.push({ path: 'assets', message: `the pictures are ${total} bytes together, at most ${PHOTOS_MAX_BYTES}` });
  return issues;
}

/**
 * Step 36: the game with each `photo:` asset replaced by its picture's data URL (anything else unchanged).
 * Step 37: a checked picture's key too, when its picture came with the game.
 */
export function withPhotos(game: Game, photos: Readonly<Record<string, string>>): Game {
  const assets: Record<string, string> = {};
  for (const [slot, href] of Object.entries(game.assets)) assets[slot] = (isPhotoPath(href) || isScreenedPhotoPath(href)) && Object.hasOwn(photos, href) ? (photos[href] ?? href) : href;
  return { ...game, assets };
}

/**
 * Step 35, the inline route (`sap:game`, docs/game-host.md): a game handed over the bridge by the host
 * (the editor's draft, a creation published on this device), checked again here whatever the host
 * checked: its template's schema (`validateGame`) and the creator rules (`validateCreatorGame`: an engine
 * game, no clip, no handle mode, every asset a library path of its own slot, at most 64 KB). Its library
 * paths resolve against the HOST's origin (`hostOrigin`, the origin the message came from), which serves
 * `/library/`, exactly as a catalog game's resolve against its JSON's URL there. Throws a GameLoadError
 * (url `inline`) naming the issues.
 *
 * Step 36: `photos` are the creator's own pictures that came with the game (`sap:game.photos`): a picture
 * slot may name one by its `photo:` path; each is checked here (`inlinePhotoIssues`: there, a PNG or WebP
 * data URL, its signature, the size caps) and the game runs with the data URL in its place (the game
 * origin's CSP allows `img-src data:`). A `photo:` path without its picture is refused.
 */
export function resolveInlineGame(input: unknown, hostOrigin: string, photos?: Readonly<Record<string, unknown>>): LoadedGame {
  const url = 'inline';
  const template = isRecord(input) && typeof input.template === 'string' ? input.template : null;
  if (template === null) throw new GameLoadError('The game names no template', [{ path: 'template', message: 'missing' }], url);
  const manifest = getManifest(template);
  if (!manifest) throw new GameLoadError(`Unknown template "${template}"`, [{ path: 'template', message: `unknown template "${template}"` }], url);
  const checked = validateCreatorGame(manifest, input, { photos: true });
  if (!checked.ok) throw new GameLoadError(`The game does not fit template "${template}"`, checked.issues, url);
  const photoIssues = inlinePhotoIssues(checked.value, photos);
  if (photoIssues.length) throw new GameLoadError('A picture of the game cannot be used', photoIssues, url);
  let base: string;
  try {
    base = new URL('/', hostOrigin).href;
  } catch {
    throw new GameLoadError('The host has no origin to load the game’s pictures from', [{ path: '', message: `not an origin: ${hostOrigin}` }], url);
  }
  // Each picture that came with the game is swapped in first (a data URL stays as it is); then library
  // paths, and a checked picture's key that did not come with it, resolve against the host's origin (the
  // player's media resolver then sends `<host>/photos/...` to the media bucket: `@sap/shared` media.ts).
  const sounded = withRuleSounds(manifest, checked.value);
  const own = photos ? withPhotos(sounded, photos as Record<string, string>) : sounded;
  return { game: withAbsoluteAssets(own, base), manifest };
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
    // A picture handed over as data (step 36) is absolute already: kept as it is, never re-parsed.
    if (href.startsWith('data:')) return href;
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
