import { describe, expect, it } from 'vitest';
import { accessToken, accountConfig, accountsOn, cameraAccess, currentAccount, readBand, tokenOf, type Account } from '@/studio/account';

describe('the Swipe & Play account in the studio', () => {
  it('is on only with both values, an https origin (http on localhost), outside tests and VITE_SUPABASE_OFF', () => {
    const env = { VITE_SUPABASE_URL: 'https://abc.supabase.co/', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', MODE: 'production' };
    expect(accountConfig(env)).toEqual({ url: 'https://abc.supabase.co', key: 'sb_publishable_x' });
    expect(accountConfig({ ...env, VITE_SUPABASE_PUBLISHABLE_KEY: ' ' })).toBeNull();
    expect(accountConfig({ ...env, VITE_SUPABASE_URL: undefined })).toBeNull();
    expect(accountConfig({ ...env, VITE_SUPABASE_URL: 'http://abc.supabase.co' })).toBeNull();
    expect(accountConfig({ ...env, VITE_SUPABASE_URL: 'http://localhost:54321' })?.url).toBe('http://localhost:54321');
    expect(accountConfig({ ...env, VITE_SUPABASE_URL: 'not a url' })).toBeNull();
    expect(accountConfig({ ...env, VITE_SUPABASE_OFF: '1' })).toBeNull();
    expect(accountConfig({ ...env, MODE: 'test' })).toBeNull();
  });

  it('sends a real account\'s token to /api/ai, never a guest\'s', () => {
    expect(tokenOf({ access_token: 't1', user: { id: 'u1', is_anonymous: false } })).toBe('t1');
    expect(tokenOf({ access_token: 't1', user: { id: 'u1' } })).toBe('t1');
    expect(tokenOf({ access_token: 't2', user: { id: 'g1', is_anonymous: true } })).toBeNull();
    expect(tokenOf({ access_token: '', user: { id: 'u1' } })).toBeNull();
    expect(tokenOf(null)).toBeNull();
  });

  it('opens the camera for 16 and over only; on its own the studio keeps its age question', () => {
    const acc = (band: 'teen' | 'adult' | null): Account => ({ kind: 'account', id: 'u1', band });
    expect(cameraAccess({ kind: 'off' })).toBe('ask');
    expect(cameraAccess({ kind: 'guest' })).toBe('guest');
    expect(cameraAccess(acc('adult'))).toBe('allowed');
    expect(cameraAccess(acc('teen'))).toBe('teen');
    expect(cameraAccess(acc(null))).toBe('unknown');
  });

  it('reads the band from the account\'s own profile; anything else is no band', async () => {
    const asked: string[] = [];
    const fake = (row: unknown, error: { message: string } | null = null) => ({
      from: (table: string) => ({
        select: (cols: string) => ({
          eq: (col: string, id: string) => ({
            maybeSingle: async () => { asked.push(`${table}.${cols} ${col}=${id}`); return { data: row, error }; },
          }),
        }),
      }),
    }) as never;
    expect(await readBand(fake({ age_band: 'adult' }), 'u1')).toBe('adult');
    expect(await readBand(fake({ age_band: 'teen' }), 'u1')).toBe('teen');
    expect(await readBand(fake({ age_band: 'kid' }), 'u1')).toBeNull();
    expect(await readBand(fake(null), 'u1')).toBeNull();
    await expect(readBand(fake(null, { message: 'denied' }), 'u1')).rejects.toThrow('denied');
    expect(asked[0]).toBe('profiles.age_band id=u1');
  });

  it('is off in tests: no client, no token, the studio as it works on its own', async () => {
    expect(accountsOn()).toBe(false);
    expect(await accessToken()).toBeNull();
    expect(await currentAccount()).toEqual({ kind: 'off' });
  });
});
