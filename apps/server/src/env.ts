import type { Env } from '@sap/api/src/env';
import { r2Media } from './r2';
import { workersAi } from './workersAi';

/**
 * apps/api's `Env` from the process environment (docs/server.md; the container reads `/etc/swipeandplay/web.env`, typed
 * by the owner on the server, mode 600, plus the release's public values). Pages had wrangler.toml's `[vars]` and
 * bindings and the Pages secrets; here:
 *
 *   SUPABASE_URL                         the project's origin (public; the release sets it from apps/api/wrangler.toml)
 *   SUPABASE_PUBLISHABLE_KEY             the browser key the functions call Supabase with
 *   PHOTO_CHECK_SECRET                   the web functions' service secret (Supabase keeps its SHA-256)
 *   ANTHROPIC_API_KEY                    optional: the owner's key for the AI game maker (unset: the studio's offline writer)
 *   AI_MODEL                             optional: the AI game maker's model
 *   R2_ENDPOINT, R2_BUCKET               MEDIA: https://<account id>.r2.cloudflarestorage.com, swipeandplay-media
 *   R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY   MEDIA: an R2 token for that bucket only (Object Read & Write)
 *   CF_ACCOUNT_ID, CF_AI_TOKEN           AI: Workers AI through its REST API (a token with Workers AI access only)
 *
 * A function whose settings are missing answers 503 `not-configured`, as on Pages. Only names are ever logged.
 */

export const PLAIN_NAMES = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'PHOTO_CHECK_SECRET', 'ANTHROPIC_API_KEY', 'AI_MODEL'] as const;
export const MEDIA_NAMES = ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'] as const;
export const AI_NAMES = ['CF_ACCOUNT_ID', 'CF_AI_TOKEN'] as const;
/** What every function needs (ANTHROPIC_API_KEY and AI_MODEL are optional). */
export const REQUIRED_NAMES = ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'PHOTO_CHECK_SECRET', ...MEDIA_NAMES, ...AI_NAMES] as const;

/** A site's address among the public settings (`https://play.sholagames.com`, nothing after it), or null when it is not set. */
export function originFrom(source: Record<string, string | undefined>, name: string): string | null {
  const value = source[name]?.trim().replace(/\/$/, '');
  if (!value) return null;
  if (!/^https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(value)) throw new Error(`${name} must be a site's address like https://play.sholagames.com`);
  return value;
}

export interface EnvDeps {
  fetch?: typeof fetch;
}

export interface EnvReport {
  env: Env;
  /** Names set and missing (never a value). */
  set: string[];
  missing: string[];
}

export function envFrom(source: Record<string, string | undefined>, deps: EnvDeps = {}): EnvReport {
  const value = (name: string): string | undefined => {
    const v = source[name]?.trim();
    return v ? v : undefined;
  };
  const env: Env = {};
  for (const name of PLAIN_NAMES) {
    const v = value(name);
    if (v !== undefined) env[name] = v;
  }
  const [endpoint, bucket, accessKeyId, secretAccessKey] = MEDIA_NAMES.map(value);
  if (endpoint && bucket && accessKeyId && secretAccessKey) {
    if (!/^https:\/\/[^/]+\/?$/.test(endpoint)) throw new Error('R2_ENDPOINT must be https://<account id>.r2.cloudflarestorage.com');
    env.MEDIA = r2Media({ endpoint, bucket, accessKeyId, secretAccessKey, ...(deps.fetch ? { fetch: (request: Request) => (deps.fetch as typeof fetch)(request) } : {}) });
  }
  const [account, token] = AI_NAMES.map(value);
  if (account && token) env.AI = workersAi({ account, token, ...(deps.fetch ? { fetch: deps.fetch } : {}) });
  const all = [...PLAIN_NAMES, ...MEDIA_NAMES, ...AI_NAMES];
  return { env, set: all.filter((name) => value(name) !== undefined), missing: REQUIRED_NAMES.filter((name) => value(name) === undefined) };
}
