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

export const APP_NAME = 'Swipe And Play';
export const TAGLINE = 'Swipe. Play. No more choosing.';

/** Dev origins. Production values come from env in later steps. */
export const DEV_ORIGINS = {
  web: 'http://localhost:5173',
  games: 'http://localhost:5174',
} as const;
