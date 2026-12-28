import { PostgrestClient } from '@supabase/postgrest-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { earlyFetch } from '../catalog/early';
import { appSupabaseConfig, type SupabaseConfig } from './client';

/** What the public reads need of the client: its tables and its functions, no session. */
export type PublicReader = Pick<SupabaseClient, 'from' | 'rpc'>;

/**
 * supabase-js's own database reader (the same questions, the same headers as a client without a session), without the rest of it:
 * 6 KB beside the app instead of a file of 58 KB of its own (2026-12-28).
 */
export function createPublicReader(config: SupabaseConfig, fetchImpl: typeof fetch = (input, init) => earlyFetch(String(input), init)): PublicReader {
  return new PostgrestClient(`${config.url}/rest/v1`, { headers: { apikey: config.key, Authorization: `Bearer ${config.key}` }, schema: 'public', fetch: fetchImpl }) as unknown as PublicReader;
}

let reader: Promise<PublicReader> | undefined;

/**
 * Who reads what is the same for everybody (the published players' games, the games' records: the database gives a guest and a
 * signed-in player the same rows), so the first card waits for no other file and no session. Null without Supabase. Anything
 * that depends on the player goes through the app's client (`client.ts`).
 */
export function appReader(): Promise<PublicReader> | null {
  const config = appSupabaseConfig();
  if (!config) return null;
  return (reader ??= Promise.resolve(createPublicReader(config)));
}
