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
  /**
   * Step 28: the public base address of the media bucket on Cloudflare R2 (`https://pub-<id>.r2.dev`, a
   * custom domain before launch). Set: clips, stills, posters and library files load from the bucket
   * through `/catalog/media.json` (`src/media/media.ts`). Unset: the feed origin's own files.
   */
  readonly VITE_MEDIA_BASE?: string;
  /** Step 28: `1` keeps every media file local whatever the base says (the e2e's dev servers set it). */
  readonly VITE_MEDIA_OFF?: string;
  /**
   * v2.0 step 20: `1` turns the gated catalog on for every page of this build (the first-party decks, the converted games,
   * the Classic shelf, retirement: `src/catalog/gate.ts`). Unset in production until the owner's five-teen Studio test.
   */
  readonly VITE_SAP_V2_CATALOG?: string;
}
