// Shared constants and types used by the web app, the game origin and the engine.
export * from './input-rule';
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
export * from './photo-data';
export * from './submissions';
export * from './creators';
export * from './comments';
export * from './publish';
export * from './variants';
export * from './hit';
export * from './drawing';
export * from './fold';
// v2.0 step 23: the replay-verified record per game (its words, its limits, its codecs).
export * from './records';
// The fix after v2.0 step 25: the feed card's host mode (`?host=card`) and the over paper's words for its result sticker.
export * from './overWords';
// v2.0 step 9: the trademark-name check is its own door, `@sap/shared/names` (names.ts with names-list.ts and
// names-allow.ts), never this index: the main bundle and the player must not host the list.

export const APP_NAME = 'Swipe And Play';
export const TAGLINE = 'Swipe. Play. No more choosing.';

/** Dev origins. Production values come from env in later steps. */
export const DEV_ORIGINS = {
  web: 'http://localhost:5173',
  games: 'http://localhost:5174',
} as const;
