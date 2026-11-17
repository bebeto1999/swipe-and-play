import { DEV_ORIGINS } from '@sap/shared';

/**
 * The game origin (`apps/games`), where the engine player page lives. It is a different origin
 * from the feed on purpose: the iframe sandbox isolates the game because the two never share an
 * origin. Production sets `VITE_GAMES_ORIGIN` at build time; dev uses `DEV_ORIGINS.games`.
 */
const fromEnv = (import.meta.env.VITE_GAMES_ORIGIN as string | undefined)?.trim().replace(/\/+$/, '');
export const GAMES_ORIGIN: string = fromEnv || DEV_ORIGINS.games;
