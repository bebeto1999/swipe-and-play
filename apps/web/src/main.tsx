import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { appAccounts } from './identity/appAccounts';
import { readAuthReturn, returnUrl } from './identity/authReturn';
import { landingAfterSignIn } from './identity/landing';
import { listenForInstall } from './shell/install';
import { markWelcomed } from './welcome/Welcome';
import { appReports } from './moderation/reports';
import { appHistory } from './profile/history';
import { appChallenges } from './social/challenges';
import { appReactions } from './social/reactions';
import { appCloud, startCloud } from './supabase/cloud';
import { appFollows } from './social/follows';
// Self-hosted faces (latin subsets) so the PWA keeps the theme offline. Afterglow (2026-12-07): Unbounded 700 for the
// heads, Manrope 500 to 800 for everything else. See design.md.
import '@fontsource/unbounded/latin-700.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

// 2026-12-09: the browser's install prompt is kept from the start for the app's own offer (`shell/install.ts`).
listenForInstall();

// Step 24: back from Google? Read what came back BEFORE the first render and put the page back where
// the player was (or the same address without the sign-in parameters), so every screen and deep link
// (`/?g=<id>`, `/?profile=1`) opens as usual and nothing of the sign-in stays in the address bar.
// 2026-12-09 (the owner): a sign-in lands on Home since part 4a (`landingAfterSignIn`: the Feed at the game the player
// was on, Create stays Create), and the welcome is done with: signing in was the player's choice to play.
const authReturn = readAuthReturn(window.location.href);
if (authReturn) {
  const back = appAccounts().backFor();
  markWelcomed();
  window.history.replaceState(window.history.state, '', returnUrl(window.location.href, landingAfterSignIn(back)));
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Step 23: with Supabase configured, the guest's anonymous session, then the likes and saves'
// two-way merge and any reports left queued. Never blocks the first paint; offline, it all waits.
// Step 24: a sign-in that just came back is finished first (the account becomes the device's, its
// records adopted), and for an account the history and challenges sync too.
const cloud = appCloud();
if (cloud) {
  const accounts = appAccounts();
  void (async () => {
    if (authReturn) {
      const finished = await accounts.finish(authReturn);
      // On the way to Google again (another device's account), or signed in with the seams just run.
      if (finished.outcome === 'leaving' || finished.outcome === 'linked' || finished.outcome === 'merged') return;
    } else await accounts.resume();
    const result = await startCloud(cloud, { reactions: appReactions(), reports: appReports(), history: appHistory(), challenges: appChallenges(), follows: appFollows(), onAccountLost: () => accounts.lost() });
    if (import.meta.env.DEV && result.error) console.info(`[sap:cloud] start: ${result.error}`);
  })();
}
