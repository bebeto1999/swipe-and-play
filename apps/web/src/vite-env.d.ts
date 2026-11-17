/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  /** The game origin the feed embeds (`apps/games`). Unset in dev: `DEV_ORIGINS.games`. */
  readonly VITE_GAMES_ORIGIN?: string;
}
