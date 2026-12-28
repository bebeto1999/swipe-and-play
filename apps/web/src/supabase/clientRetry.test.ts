import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// 2026-12-28: the account part (supabase-js, a file of its own) is asked for again after a download that failed; before, one
// dropped line on a first visit turned the server off until the page was loaded again.
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('MODE', 'production');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://abcdefghijklmnopqrst.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test-key');
  vi.stubEnv('VITE_SUPABASE_OFF', '');
});
afterEach(() => {
  vi.doUnmock('@supabase/supabase-js');
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('a failed download of the account part is not kept: the client, the cloud and the players’ games get the next one', async () => {
  vi.doMock('@supabase/supabase-js', () => {
    throw new Error('Failed to fetch dynamically imported module');
  });
  const { appSupabase } = await import('./client');
  const { appCloud } = await import('./cloud');
  const cloud = appCloud();
  await expect(cloud?.client()).rejects.toThrow();
  const made = { rpc: () => undefined };
  vi.doMock('@supabase/supabase-js', () => ({ createClient: () => made }));
  await expect(cloud?.client()).resolves.toBe(made);
  await expect(appSupabase()).resolves.toBe(made);
  // One client for the whole app from then on.
  expect(appSupabase()).toBe(appSupabase());
});
