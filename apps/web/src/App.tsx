import { useRegisterSW } from 'virtual:pwa-register/react';
import { APP_NAME, TAGLINE } from '@sap/shared';

// Step 1 shell. The feed, cards and game host arrive in M1; the Hallmark theme in step 3.
export function App() {
  const { offlineReady } = useRegisterSW();

  return (
    <main className="shell" data-testid="shell">
      <h1 className="shell__title">{APP_NAME}</h1>
      <p className="shell__tagline">{TAGLINE}</p>
      {offlineReady[0] ? <p className="shell__status">Ready to work offline</p> : null}
    </main>
  );
}
