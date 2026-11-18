/**
 * Step 36, the little the feed's own bundle knows about a creator's own pictures (everything else lives in
 * the Create chunk): the device's photo store's database (Clear everything deletes it) and a reader that
 * loads the store's module on first use, so GameHost can hand a creation's pictures to its frame without
 * the store's code in the main bundle.
 */
export const PHOTOS_DB_NAME = 'sap-photos';

/** Reads pictures from this device by their `photo:` paths: `{path: data URL}` for those it has. */
export type PhotoLoader = (paths: readonly string[]) => Promise<Record<string, string>>;

/** The app's photo store, loaded on first use. */
export const loadDevicePhotos: PhotoLoader = (paths) => import('./photos').then((module) => module.appPhotos().dataUrls(paths));
