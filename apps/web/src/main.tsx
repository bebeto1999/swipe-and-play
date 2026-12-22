// Self-hosted faces (latin subsets) so the PWA keeps the theme offline. Afterglow (2026-12-07): Unbounded 700 for the
// heads, Manrope 500 to 800 for everything else. See design.md.
import '@fontsource/unbounded/latin-700.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './styles/app.css';
import { startLanguage } from './i18n/start';
import { catchEarlyPrompt } from './shell/earlyPrompt';

catchEarlyPrompt();

// 2026-12-22: the player's language first, then the app (`boot.tsx`): the screens' words are read as their modules load.
// The build preloads the app's file with this one (vite.config.ts `sap:preload-app`), so nothing waits for the other.
void startLanguage().then(() => import('./boot'));
