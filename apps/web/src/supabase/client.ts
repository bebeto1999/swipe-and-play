import type { SupabaseClient, createClient as CreateClientFn } from '@supabase/supabase-js';

/**
 * The Supabase client (step 23; the project, the schema and the rules in `docs/supabase.md`).
 *
 * The app talks to Supabase only when BOTH `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`
 * are set (`apps/web/.env.local`, git-ignored; the publishable key is meant for the browser, every
 * table is behind row level security). Without them there is no client and no request: the app runs
 * fully offline and local-first, as it did before this step. The client is also off:
 * - with `VITE_SUPABASE_OFF=1` (the e2e's dev servers set it: `tests/e2e/playwright.config.ts`);
 * - in Vitest (`MODE` test) and in the design lint's build (`MODE` lint): unit tests and the lint
 *   never reach the network;
 * - in a dev build driven by automation (`navigator.webdriver`: Playwright, the lint's browser, the
 *   clip recorder), so an e2e run that reuses an `npm run dev` server stays hermetic too.
 *
 * `@supabase/supabase-js` is loaded with a dynamic import when the client is first needed, so it
 * stays out of the feed's first bundle (`appSupabase()` resolves it).
 */

/** What the app needs to reach the project. */
export interface SupabaseConfig {
  /** The project's origin, `https://<ref>.supabase.co`. */
  url: string;
  /** The publishable key (`sb_publishable_...`, or a legacy anon key). Never a secret key. */
  key: string;
}

/** The part of `import.meta.env` the config reads (tests pass their own). */
export interface SupabaseEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_OFF?: string;
  MODE?: string;
  DEV?: boolean;
}

/** Builds in which the client never exists, whatever the env says. */
export const SUPABASE_OFF_MODES: readonly string[] = ['test', 'lint'];
/** Where the auth session is kept: a `sap:` key, so Settings' "Clear everything" removes it with the guest. */
export const SUPABASE_AUTH_KEY = 'sap:auth';
/** A `fetch` body larger than this is never sent with `keepalive` (browsers cap keepalive bodies at 64 KB in flight). */
export const KEEPALIVE_MAX_CHARS = 32_000;

const truthy = (value: string | undefined): boolean => /^(1|true|yes|on)$/i.test(value?.trim() ?? '');
const isLocalHost = (host: string): boolean => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');

/** Whether the page is driven by automation (WebDriver, Playwright, Puppeteer). */
export function automatedBrowser(nav: { webdriver?: boolean } | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  return nav?.webdriver === true;
}

/**
 * The project to talk to, or null: when either value is missing or empty, the URL is not an https
 * origin (http only for localhost), `VITE_SUPABASE_OFF` is set, the build is a test or lint build,
 * or a dev build runs under automation.
 */
export function supabaseConfig(env: SupabaseEnv, options: { automated?: boolean } = {}): SupabaseConfig | null {
  if (truthy(env.VITE_SUPABASE_OFF)) return null;
  if (env.MODE !== undefined && SUPABASE_OFF_MODES.includes(env.MODE)) return null;
  if (env.DEV === true && options.automated === true) return null;
  const rawUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  if (!rawUrl || !key) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname))) return null;
  return { url: url.origin, key };
}

type Fetch = typeof fetch;

const urlOf = (input: Parameters<Fetch>[0]): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);

/**
 * `fetch` for the client: an event insert (a POST to `/rest/v1/events`) goes with `keepalive`, so a
 * batch sent as the page goes away (`pagehide`) can finish after it. A browser that refuses a
 * keepalive request (a network error) gets the same request again without it; a resend is harmless,
 * the insert ignores ids it already has.
 */
export function keepaliveFetch(base: Fetch = (input, init) => fetch(input, init)): Fetch {
  return async (input, init) => {
    const wanted =
      init?.method === 'POST' && typeof init.body === 'string' && init.body.length <= KEEPALIVE_MAX_CHARS && /\/rest\/v1\/events(?:\?|$)/.test(urlOf(input));
    if (!wanted) return base(input, init);
    try {
      return await base(input, { ...init, keepalive: true });
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      return base(input, init);
    }
  };
}

type ClientOptions = NonNullable<Parameters<typeof CreateClientFn>[2]>;

export interface ClientFactoryOptions {
  /** The network; the page's `fetch` by default (wrapped by `keepaliveFetch`). */
  fetch?: Fetch;
  /** Where the auth session is kept; the page's `localStorage` (under `SUPABASE_AUTH_KEY`) by default. */
  storage?: NonNullable<ClientOptions['auth']>['storage'];
}

/** The options the app's client is made with. */
export function clientOptions(options: ClientFactoryOptions = {}): ClientOptions {
  return {
    auth: {
      storageKey: SUPABASE_AUTH_KEY,
      persistSession: true,
      autoRefreshToken: true,
      // Step 24: Google sign-in returns with a one-time code (PKCE: no token ever in the address bar).
      // The app reads the return itself before its first render (`identity/authReturn.ts`, `main.tsx`)
      // and finishes it in `identity/account.ts`, so the client never parses the URL on its own.
      flowType: 'pkce',
      detectSessionInUrl: false,
      ...(options.storage ? { storage: options.storage } : {}),
    },
    global: { fetch: keepaliveFetch(options.fetch) },
  };
}

/** Makes a client for `config` with `createClient` (supabase-js's, or a test's). */
export function createSupabaseClient(config: SupabaseConfig, create: typeof CreateClientFn, options: ClientFactoryOptions = {}): SupabaseClient {
  return create(config.url, config.key, clientOptions(options));
}

/** Loads supabase-js (its own chunk) and makes a client. */
export async function loadSupabaseClient(config: SupabaseConfig, options: ClientFactoryOptions = {}): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js');
  return createSupabaseClient(config, createClient, options);
}

/** The app's config, from the build's env (null when the client is off). */
export function appSupabaseConfig(): SupabaseConfig | null {
  return supabaseConfig(import.meta.env, { automated: automatedBrowser() });
}

let app: Promise<SupabaseClient> | null | undefined;

/** The app's one client, loaded on first use; null when Supabase is not configured (or off). */
export function appSupabase(): Promise<SupabaseClient> | null {
  if (app === undefined) {
    const config = appSupabaseConfig();
    const made = config ? loadSupabaseClient(config) : null;
    app = made;
    // 2026-12-28: a file that did not come (the line dropped) is asked for again at the next use, not given up for the visit.
    made?.catch(() => {
      if (app === made) app = undefined;
    });
  }
  return app;
}
