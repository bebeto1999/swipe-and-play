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
  if (typeof assets !== 'object' || assets === null || Array.isArray(assets)) return [];
  const out: string[] = [];
  for (const value of Object.values(assets as Record<string, unknown>)) if (isPhotoPath(value) && !out.includes(value)) out.push(value);
  return out;
}
