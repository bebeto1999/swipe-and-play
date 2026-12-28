import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SUPABASE_AUTH_KEY } from './client';

// 2026-12-28: the players' games and the records waited for the account part (supabase-js, 58 KB of its own) and for the session.
const loaded = vi.fn();
let sent: Headers[];
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('MODE', 'production');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://abcdefghijklmnopqrst.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test-key');
  vi.stubEnv('VITE_SUPABASE_OFF', '');
  loaded.mockClear();
  vi.doMock('@supabase/supabase-js', () => (loaded(), { createClient: () => ({ auth: {} }) }));
  sent = [];
  vi.stubGlobal('fetch', async (_input: unknown, init?: RequestInit) => (sent.push(new Headers(init?.headers)), new Response('[]', { status: 200 })));
  window.localStorage.clear();
});
afterEach(() => {
  vi.doUnmock('@supabase/supabase-js');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.localStorage.clear();
});

it('what is the same for everybody is read without the account part and without the player’s session', async () => {
  window.localStorage.setItem(SUPABASE_AUTH_KEY, '{"access_token":"the-players-own"}');
  const { appReader } = await import('./reader');
  const reader = await appReader();
  expect(await appReader(), 'one for the page').toBe(reader);
  await reader!.from('games').select('id');
  expect(sent[0]?.get('authorization')).toBe('Bearer sb_publishable_test-key');
  expect(loaded).not.toHaveBeenCalled();
});

it('the app’s games and records go through it', async () => {
  const [{ appStudioCatalog }, { appGameStats }] = await Promise.all([import('./studioGamesSource'), import('../feed/stats')]);
  await appStudioCatalog()!.newest();
  await appGameStats()!().catch(() => undefined);
  expect(sent).toHaveLength(2);
  expect(loaded).not.toHaveBeenCalled();
});

it('none without a server', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', '');
  const { appReader } = await import('./reader');
  expect(appReader()).toBeNull();
});
