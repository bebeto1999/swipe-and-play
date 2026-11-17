import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME } from '@sap/shared';
import { FirstCard } from './feed/FirstCard';
import { HostDemo } from './game/HostDemo';

// The app shell in the locked Sticker theme (design.md): a top bar with the wordmark and a stage.
// The stage holds one full-screen game card (the first catalog game until the swipe feed pages
// through the rest in step 10). `/?host=<catalog id>` keeps the game host demo (a dev route) on a
// scrolling stage; `/?debug=1` adds the player's input log to the card's game for the e2e proofs.
export function App() {
  const { offlineReady } = useRegisterSW();
  const search = window.location.search;
  const query = new URLSearchParams(search);
  const hostDemo = query.has('host');
  const debug = query.get('debug') === '1';

  return (
    <div className={hostDemo ? 'app' : 'app app--feed'} data-testid="shell">
      <header className="topbar">
        <h1 className="wordmark">{APP_NAME}</h1>
        {offlineReady[0] ? (
          <p className="tag" role="status">
            Offline ready
          </p>
        ) : null}
      </header>
      <main className={hostDemo ? 'stage' : 'stage stage--feed'}>{hostDemo ? <HostDemo search={search} /> : <FirstCard debug={debug} />}</main>
    </div>
  );
}
