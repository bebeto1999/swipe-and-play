/**
 * Step 36, the little the feed's own bundle knows about a creator's own pictures: the device's photo store's
 * database (Clear everything deletes it).
 *
 * Branch app-without-engine (2026-12-07): the makers and their photo store are gone with the engine, so nothing on
 * this device writes pictures any more. The database name stays so Clear everything still deletes pictures an earlier
 * version kept. The merge's step 9 (2026-12-08): the reader GameHost asked for an inline game's `photo:` pictures went
 * with the inline route.
 */
export const PHOTOS_DB_NAME = 'sap-photos';
