import { useState } from 'react';

// Test double for `virtual:pwa-register/react` (vite-plugin-pwa). Same shape as the real hook,
// never registers a worker. Aliased in apps/web/vitest.config.ts. A test that needs the app ready
// offline (step 32: the offline tag) sets `globalThis.__sapTestOfflineReady = true` before it renders; one that needs a new
// release waiting (2026-12-28) sets `globalThis.__sapTestUpdate` to what taking it should call.
type Flag = [boolean, (value: boolean) => void];

declare global {
  // eslint-disable-next-line no-var
  var __sapTestOfflineReady: boolean | undefined;
  // eslint-disable-next-line no-var
  var __sapTestUpdate: ((reloadPage?: boolean) => void) | undefined;
}

export function useRegisterSW(): {
  offlineReady: Flag;
  needRefresh: Flag;
  updateServiceWorker: (reloadPage?: boolean) => Promise<void>;
} {
  const offlineReady = useState(() => globalThis.__sapTestOfflineReady === true);
  const needRefresh = useState(() => globalThis.__sapTestUpdate !== undefined);
  return { offlineReady, needRefresh, updateServiceWorker: async (reloadPage) => globalThis.__sapTestUpdate?.(reloadPage) };
}
