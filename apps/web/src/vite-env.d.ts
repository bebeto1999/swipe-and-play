/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  /** The game origin the feed embeds (`apps/games`). Unset in dev: `DEV_ORIGINS.games`. */
  readonly VITE_GAMES_ORIGIN?: string;
  /** Step 23: the Supabase project's URL (`https://<ref>.supabase.co`). Unset: no Supabase, the app stays local-first. */
  readonly VITE_SUPABASE_URL?: string;
  /** Step 23: the project's publishable key (browser-safe). Unset: no Supabase. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Step 23: `1` turns the Supabase client off whatever the two values say (the e2e's dev servers). */
  readonly VITE_SUPABASE_OFF?: string;
  /** Step 28: the public base address of the media bucket on Cloudflare R2 (not read yet). */
  readonly VITE_MEDIA_BASE?: string;
}
