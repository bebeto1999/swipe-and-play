// Self-hosted faces (latin subsets) so the PWA keeps the theme offline. Afterglow (2026-12-07): Unbounded 700 for the
// heads, Manrope 500 to 800 for everything else. See design.md.
import '@fontsource/unbounded/latin-700.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './styles/app.css';
import { askForFirstCard } from './catalog/early';
import { startApp } from './i18n/start';
import { catchEarlyPrompt } from './shell/earlyPrompt';
import { appSupabaseConfig } from './supabase/client';

catchEarlyPrompt();

// 2026-12-28: what the first card needs is on its way while the app's own file still comes (`catalog/early.ts`). Built app
// only: the dev server's tests count what a page asks for.
if (import.meta.env.PROD) askForFirstCard({ config: appSupabaseConfig(), media: Boolean(import.meta.env.VITE_MEDIA_BASE) });

// 2026-12-22: the player's language first, then the app (`boot.tsx`): the screens' words are read as their modules load.
// The build preloads the app's file with this one (vite.config.ts `sap:preload-app`), so nothing waits for the other.
void startApp(() => import('./boot'));
