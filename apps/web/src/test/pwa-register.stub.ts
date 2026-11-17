import { useState } from 'react';

// Test double for `virtual:pwa-register/react` (vite-plugin-pwa). Same shape as the real hook,
// never registers a worker. Aliased in apps/web/vitest.config.ts.
type Flag = [boolean, (value: boolean) => void];

export function useRegisterSW(): {
  offlineReady: Flag;
  needRefresh: Flag;
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
} {
  const offlineReady = useState(false);
  const needRefresh = useState(false);
  return { offlineReady, needRefresh, updateServiceWorker: async () => undefined };
}
