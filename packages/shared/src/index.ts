// Shared constants and types used by the web app, the game origin, the functions and the tools.
export * from './events';
export * from './vocabulary';
export * from './sources';
export * from './clips';
export * from './challenge';
export * from './sha256';
export * from './moderation';
export * from './ads';
export * from './media';
export * from './photo';
export * from './submissions';
export * from './creators';
export * from './comments';
export * from './publish';
export * from './variants';
export * from './hit';
export * from './drawing';
export * from './fold';
// Global best scores (2026-12-08, sensible checks; v2.0 step 23's names): the words, the numbers, the codecs.
export * from './records';
// The fix after v2.0 step 25: the over paper's words for the feed card's result sticker.
export * from './overWords';
// The merge (2026-12-08), step 7: a studio game's automated review (the upload, the queue, the reasons, where a published build lives).
export * from './reviews';
// The merge's step 9: the one extension-to-Content-Type map every server and the review use.
export * from './contentTypes';
// v2.0 step 9: the trademark-name check is its own door, `@sap/shared/names` (names.ts with names-list.ts and
// names-allow.ts), never this index: the main bundle and the player must not host the list.

export const APP_NAME = 'Swipe And Play';
export const TAGLINE = 'Swipe. Play. No more choosing.';

/** Dev origins. Production values come from env in later steps. */
export const DEV_ORIGINS = {
  web: 'http://localhost:5173',
  games: 'http://localhost:5174',
} as const;
