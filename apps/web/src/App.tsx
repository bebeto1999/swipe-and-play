import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME, TAGLINE } from '@sap/shared';
import { HostDemo } from './game/HostDemo';

// The app shell in the locked Sticker theme (design.md): a top bar with the wordmark and a stage.
// The feed, cards and game host take over the stage in M1. Until the card lands (step 9),
// `/?host=<catalog id>` puts the game host demo on the stage instead of the tagline.
export function App() {
  const { offlineReady } = useRegisterSW();
  const search = window.location.search;
  const hostDemo = new URLSearchParams(search).has('host');

  return (
    <div className="app" data-testid="shell">
      <header className="topbar">
        <h1 className="wordmark">{APP_NAME}</h1>
      </header>
      <main className="stage">
        {hostDemo ? (
          <HostDemo search={search} />
        ) : (
          <>
            <p className="tagline diecut fill fill--tilt">{TAGLINE}</p>
            {offlineReady[0] ? (
              <p className="tag" role="status">
                Ready to work offline
              </p>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
