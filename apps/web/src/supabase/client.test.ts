import { afterEach, describe, expect, it, vi } from 'vitest';
import { appSupabase, appSupabaseConfig, automatedBrowser, clientOptions, createSupabaseClient, keepaliveFetch, KEEPALIVE_MAX_CHARS, SUPABASE_AUTH_KEY, supabaseConfig } from './client';
import { appCloud } from './cloud';

const URL_ = 'https://abcdefghijklmnopqrst.supabase.co';
const KEY = 'sb_publishable_test-key';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('supabaseConfig', () => {
  it('needs both values', () => {
    expect(supabaseConfig({})).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: URL_ })).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: '  ', VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: URL_, VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toEqual({ url: URL_, key: KEY });
  });

  it('keeps the origin of an https URL only (http for localhost)', () => {
    expect(supabaseConfig({ VITE_SUPABASE_URL: `${URL_}/`, VITE_SUPABASE_PUBLISHABLE_KEY: KEY })?.url).toBe(URL_);
    expect(supabaseConfig({ VITE_SUPABASE_URL: 'http://abc.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: 'not a url', VITE_SUPABASE_PUBLISHABLE_KEY: KEY })).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_PUBLISHABLE_KEY: KEY })?.url).toBe('http://localhost:54321');
  });

  it('is off with the flag, in test and lint builds, and in a dev build under automation', () => {
    const env = { VITE_SUPABASE_URL: URL_, VITE_SUPABASE_PUBLISHABLE_KEY: KEY };
    expect(supabaseConfig({ ...env, VITE_SUPABASE_OFF: '1' })).toBeNull();
    expect(supabaseConfig({ ...env, VITE_SUPABASE_OFF: 'true' })).toBeNull();
    expect(supabaseConfig({ ...env, VITE_SUPABASE_OFF: '0' })).not.toBeNull();
    expect(supabaseConfig({ ...env, MODE: 'test' })).toBeNull();
    expect(supabaseConfig({ ...env, MODE: 'lint' })).toBeNull();
    expect(supabaseConfig({ ...env, MODE: 'production' })).not.toBeNull();
    expect(supabaseConfig({ ...env, DEV: true }, { automated: true })).toBeNull();
    expect(supabaseConfig({ ...env, DEV: false }, { automated: true })).not.toBeNull();
    expect(supabaseConfig({ ...env, DEV: true }, { automated: false })).not.toBeNull();
  });

  it('reads navigator.webdriver for automation', () => {
    expect(automatedBrowser({ webdriver: true })).toBe(true);
    expect(automatedBrowser({ webdriver: false })).toBe(false);
    expect(automatedBrowser(undefined)).toBe(false);
  });
});

describe('the app client', () => {
  it('does not exist under Vitest, and nothing reaches the network', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(appSupabaseConfig()).toBeNull();
    expect(appSupabase()).toBeNull();
    expect(appCloud()).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('createSupabaseClient', () => {
  it('makes the client with the URL, the key and the app options', () => {
    const made = {};
    const create = vi.fn(() => made);
    const client = createSupabaseClient({ url: URL_, key: KEY }, create as never);
    expect(client).toBe(made);
    expect(create).toHaveBeenCalledTimes(1);
    const [url, key, options] = create.mock.calls[0] as unknown as [string, string, ReturnType<typeof clientOptions>];
    expect(url).toBe(URL_);
    expect(key).toBe(KEY);
    expect(options.auth).toMatchObject({ storageKey: SUPABASE_AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce' });
    expect(typeof options.global?.fetch).toBe('function');
  });

  it('keeps the session under a sap: key (Clear everything removes it)', () => {
    expect(SUPABASE_AUTH_KEY.startsWith('sap:')).toBe(true);
  });

  it('passes a storage for the session when given', () => {
    const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    expect(clientOptions({ storage }).auth?.storage).toBe(storage);
  });
});

describe('keepaliveFetch', () => {
  const ok = () => Promise.resolve(new Response(null, { status: 201 }));

  it('sends an event insert with keepalive', async () => {
    const base = vi.fn<typeof fetch>(ok);
    await keepaliveFetch(base)(`${URL_}/rest/v1/events?on_conflict=id`, { method: 'POST', body: '[]' });
    expect(base.mock.calls[0]?.[1]).toMatchObject({ keepalive: true, method: 'POST' });
  });

  it('leaves everything else alone', async () => {
    const base = vi.fn<typeof fetch>(ok);
    const f = keepaliveFetch(base);
    await f(`${URL_}/rest/v1/events?select=id`, { method: 'GET' });
    await f(`${URL_}/rest/v1/likes`, { method: 'POST', body: '[]' });
    await f(`${URL_}/auth/v1/signup`, { method: 'POST', body: '{}' });
    await f(`${URL_}/rest/v1/events`, { method: 'POST', body: 'x'.repeat(KEEPALIVE_MAX_CHARS + 1) });
    for (const call of base.mock.calls) expect((call[1] as RequestInit | undefined)?.keepalive).toBeUndefined();
  });

  it('sends again without keepalive when the browser refuses it', async () => {
    const base = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockImplementation(ok);
    const response = await keepaliveFetch(base)(`${URL_}/rest/v1/events`, { method: 'POST', body: '[]' });
    expect(response.status).toBe(201);
    expect(base).toHaveBeenCalledTimes(2);
    expect((base.mock.calls[1]?.[1] as RequestInit).keepalive).toBeUndefined();
  });

  it('fails as the network fails when both tries fail', async () => {
    const base = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(keepaliveFetch(base)(`${URL_}/rest/v1/events`, { method: 'POST', body: '[]' })).rejects.toThrow('Failed to fetch');
  });
});
