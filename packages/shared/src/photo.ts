/**
 * A creator's own picture as a game asset (step 36, `engphot`). Plain TS, no imports: the web bundle,
 * the engine and the templates all read it.
 *
 * The picture never leaves the device in this step: the editor keeps it in the device's photo store
 * (IndexedDB, `apps/web/src/create/photos.ts`) and the game JSON names it by a LOCAL path, `photo:<id>`,
 * that only this device can resolve. The editor's preview, Test on this phone and the device's own feed
 * hand the picture to the game frame together with the game over the inline route (`sap:game {game,
 * photos}`, docs/game-host.md), and the frame checks it again (`photo-data.ts` `readPhotoData`: a PNG or WebP data URL,
 * its signature, at most `PHOTO_MAX_BYTES`). A game loaded from a URL never takes a `photo:` path, and the
 * server's `submit_game` refuses anything but library paths, so a game with a picture stays on the device
 * until step 37 screens pictures.
 *
 * Ids are immutable: a new or edited picture gets a new id, so the same path always means the same bytes.
 * Step 37: a picture that passed the screening is named by its bucket key instead (below).
 */
export const PHOTO_PATH_PREFIX = 'photo:';
/** A picture's id: `p-` and ten lower-case letters or digits (about 52 bits). */
export const PHOTO_ID_PATTERN = /^p-[a-z0-9]{10}$/;
/** What a stored picture may be: WebP (smaller) or PNG (where the browser cannot encode WebP); both keep transparency. */
export const PHOTO_TYPES = ['image/webp', 'image/png'] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];
/** The largest picture, in bytes (the board's "under about 200 KB"). */
export const PHOTO_MAX_BYTES = 200 * 1024;
/** The most pictures one game may carry (the templates have at most four picture slots). */
export const PHOTOS_PER_GAME_MAX = 4;
/** The most picture bytes one `sap:game` may carry. */
export const PHOTOS_MAX_BYTES = PHOTOS_PER_GAME_MAX * PHOTO_MAX_BYTES;

/** The local path of picture `id`. */
export const photoPath = (id: string): string => `${PHOTO_PATH_PREFIX}${id}`;

/** The id a `photo:` path names, or null for anything else (a library path, a URL, a malformed id). */
export function photoIdOf(path: unknown): string | null {
  if (typeof path !== 'string' || !path.startsWith(PHOTO_PATH_PREFIX)) return null;
  const id = path.slice(PHOTO_PATH_PREFIX.length);
  return PHOTO_ID_PATTERN.test(id) ? id : null;
}

export const isPhotoPath = (path: unknown): path is string => photoIdOf(path) !== null;

/** Whether a value starts like a `photo:` path, valid or not: what a game loaded from a URL must never hold. */
export const looksLikePhotoPath = (path: unknown): boolean => typeof path === 'string' && path.trim().toLowerCase().startsWith(PHOTO_PATH_PREFIX);

/** The `photo:` paths a game's `assets` name, each once, in slot order. */
export function photoPathsOf(assets: unknown): string[] {
  return pathsOf(assets, isPhotoPath);
}

function pathsOf(assets: unknown, keep: (value: unknown) => boolean): string[] {
  if (typeof assets !== 'object' || assets === null || Array.isArray(assets)) return [];
  const out: string[] = [];
  for (const value of Object.values(assets as Record<string, unknown>)) if (typeof value === 'string' && keep(value) && !out.includes(value)) out.push(value);
  return out;
}

/**
 * Step 37 (`engpimg`): a picture that passed the screening (`POST /api/photos/check`, a Cloudflare Pages
 * Function with Workers AI, docs/safety.md "Pictures are checked") is stored in the R2 media bucket under
 * `photos/<user id>/<sha256 of its bytes>.<webp|png>`, and the game names it by THAT key in place of its
 * local `photo:` path. The key is content-addressed (the same bytes, the same key; immutable) and carries
 * the owner's id, so `submit_game` can tell the caller's own checked pictures from anyone else's (it also
 * wants an approved row in `photo_checks`). A player frame loads it from the media base
 * (`<VITE_MEDIA_BASE>/photos/...`, `media.ts`); the creator's own device still hands its local copy over
 * with the game.
 */
export const SCREENED_PHOTO_PREFIX = 'photos/';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** `photos/<user id (a lower-case UUID)>/<64 hex>.<webp|png>`. */
export const SCREENED_PHOTO_PATTERN = new RegExp(`^photos/(${UUID})/([0-9a-f]{64})\\.(webp|png)$`);
/** The smallest and largest side a picture may have, in pixels (the photo tool draws at most 1280). */
export const PHOTO_MIN_SIDE_PX = 8;
export const PHOTO_MAX_SIDE_PX = 1280;

/** The extension a picture type is stored with. */
export const photoExtension = (type: PhotoType): 'webp' | 'png' => (type === 'image/png' ? 'png' : 'webp');

/** The bucket key (and the game's asset path) of a checked picture. */
export const screenedPhotoPath = (user: string, sha256: string, type: PhotoType): string => `${SCREENED_PHOTO_PREFIX}${user}/${sha256}.${photoExtension(type)}`;

/** The parts of a checked picture's key, or null for anything else. */
export function screenedPhotoParts(path: unknown): { user: string; sha256: string; type: PhotoType } | null {
  if (typeof path !== 'string') return null;
  const match = SCREENED_PHOTO_PATTERN.exec(path);
  if (!match) return null;
  const [, user = '', sha256 = '', ext = ''] = match;
  return { user, sha256, type: ext === 'png' ? 'image/png' : 'image/webp' };
}

export const isScreenedPhotoPath = (path: unknown): path is string => screenedPhotoParts(path) !== null;

/** The checked pictures (`photos/...` keys) a game's `assets` name, each once, in slot order. */
export function screenedPhotoPathsOf(assets: unknown): string[] {
  return pathsOf(assets, isScreenedPhotoPath);
}

/** Every own picture a game names: local `photo:` paths and checked `photos/...` keys (what a device may hold a copy of). */
export function ownPicturePathsOf(assets: unknown): string[] {
  return pathsOf(assets, (value) => isPhotoPath(value) || isScreenedPhotoPath(value));
}
