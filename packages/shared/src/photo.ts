/**
 * A picture the photo check screened (step 37, `engpimg`). Plain TS, no imports: the web bundle, the functions
 * (`apps/api`: `POST /api/photos/check` and the photo delete) and the review job read it.
 *
 * Branch app-without-engine (2026-12-08, the merge's step 9): the engine's local `photo:<id>` paths (a picture
 * kept on the device and handed to the player frame with an inline game, step 36) and the data-URL reader
 * (`photo-data.ts`) went with the engine; what stays is the screened picture's bucket key.
 */
/** What a stored picture may be: WebP (smaller) or PNG (where the browser cannot encode WebP); both keep transparency. */
export const PHOTO_TYPES = ['image/webp', 'image/png'] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];
/** The largest picture, in bytes (the board's "under about 200 KB"). */
export const PHOTO_MAX_BYTES = 200 * 1024;

/**
 * Step 37 (`engpimg`): a picture that passed the screening (`POST /api/photos/check`, a Cloudflare Pages
 * Function with Workers AI, docs/safety.md "Pictures are checked") is stored in the R2 media bucket under
 * `photos/<user id>/<sha256 of its bytes>.<webp|png>`. The key is content-addressed (the same bytes, the same
 * key; immutable) and carries the owner's id, so the server can tell the caller's own checked pictures from
 * anyone else's (it also wants an approved row in `photo_checks`). A page loads it from the media base
 * (`<VITE_MEDIA_BASE>/photos/...`, `media.ts`).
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

/** The bucket key of a checked picture. */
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
