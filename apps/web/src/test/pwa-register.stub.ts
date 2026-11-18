import { useState } from 'react';

// Test double for `virtual:pwa-register/react` (vite-plugin-pwa). Same shape as the real hook,
// never registers a worker. Aliased in apps/web/vitest.config.ts. A test that needs the app ready
// offline (step 32: the offline tag) sets `globalThis.__sapTestOfflineReady = true` before it renders.
type Flag = [boolean, (value: boolean) => void];

declare global {
  // eslint-disable-next-line no-var
  var __sapTestOfflineReady: boolean | undefined;
}

export function useRegisterSW(): {
  offlineReady: Flag;
  needRefresh: Flag;
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
} {
  const offlineReady = useState(() => globalThis.__sapTestOfflineReady === true);
  const needRefresh = useState(false);
  return { offlineReady, needRefresh, updateServiceWorker: async () => undefined };
}
