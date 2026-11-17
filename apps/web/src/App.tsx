import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME, TAGLINE } from '@sap/shared';

// The app shell in the locked Sticker theme (design.md): a top bar with the wordmark and a stage.
// The feed, cards and game host take over the stage in M1.
export function App() {
  const { offlineReady } = useRegisterSW();

  return (
    <div className="app" data-testid="shell">
      <header className="topbar">
        <h1 className="wordmark">{APP_NAME}</h1>
      </header>
      <main className="stage">
        <p className="tagline diecut fill fill--tilt">{TAGLINE}</p>
        {offlineReady[0] ? (
          <p className="tag" role="status">
            Ready to work offline
          </p>
        ) : null}
      </main>
    </div>
  );
}
