// The live check of step 23: `npm run check:supabase` (NOT part of `npm test`, which never touches
// the network). Run by vite-node from the repo root.
//
// With ONLY the publishable key of apps/web/.env.local (git-ignored), through the app's own code
// (`supabase/client.ts`, `session.ts`, `sink.ts`), it: signs in anonymously and makes the profile
// row for a throwaway guest id, inserts one event through the Supabase sink, sends the same event
// again (stored once), reads it back, reads the events table WITHOUT a filter (row level security
// must return this user's row only), checks that it can neither write games nor read the hourly
// aggregates, then signs out. Prints one PASS or FAIL line per check and never the key. Exit code 1
// on any FAIL. Each run leaves one anonymous user, its profile and one event in the DEV project
// (the event goes with the 14-day retention).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { EVENT_ID_LENGTH, EVENT_VERSION, SESSION_ID_LENGTH, validateEvent, type SapEvent } from '@sap/shared';
import { randomToken } from '../src/events/track';
import { randomGuestId } from '../src/identity/guest';
import { createSupabaseClient, supabaseConfig } from '../src/supabase/client';
import { createCloudSession } from '../src/supabase/session';
import { createSupabaseSink } from '../src/supabase/sink';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = path.join(WEB, '.env.local');

let failures = 0;
const pass = (what: string) => console.log(`PASS  ${what}`);
const fail = (what: string, why: string) => {
  failures += 1;
  console.log(`FAIL  ${what}: ${why}`);
};

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

async function main(): Promise<void> {
  let env: Record<string, string | undefined>;
  try {
    env = parseEnv(readFileSync(ENV_FILE, 'utf8'));
  } catch {
    fail('read apps/web/.env.local', 'the file is missing or unreadable');
    return;
  }
  const config = supabaseConfig({ VITE_SUPABASE_URL: env.VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY, MODE: 'check' });
  if (!config) {
    fail('configuration', 'VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY must both be set in apps/web/.env.local (https URL)');
    return;
  }
  if (/^sb_secret_|service_role/i.test(config.key)) {
    fail('configuration', 'the key in apps/web/.env.local is a SECRET key: replace it with the publishable key');
    return;
  }
  console.log(`Supabase live check against ${new URL(config.url).hostname} with the publishable key (not shown)`);

  const client = createSupabaseClient(config, createClient, { storage: memoryStorage() });
  const guest = randomGuestId();
  const session = createCloudSession({ client: async () => client, guestId: () => guest, storage: memoryStorage() });

  let userId: string;
  try {
    const user = await session.ready();
    userId = user.id;
    if (!user.anonymous) throw new Error('the session user is not anonymous');
    pass(`signed in anonymously and created the profile row for a new guest (user ${user.id.slice(0, 8)}...)`);
  } catch (error) {
    fail('anonymous sign-in and profile row', error instanceof Error ? error.message : String(error));
    return;
  }

  const candidate = {
    v: EVENT_VERSION,
    id: randomToken(EVENT_ID_LENGTH),
    at: Date.now(),
    who: guest,
    session: randomToken(SESSION_ID_LENGTH),
    name: 'app-open',
    data: { visit: 'first' },
  };
  const checked = validateEvent(candidate);
  if (!checked.ok) {
    fail('build an event', checked.issues.join('; '));
    return;
  }
  const event: SapEvent = checked.event;
  const sink = createSupabaseSink({ client: async () => client, ready: () => session.ready() });

  try {
    await sink.send([event]);
    pass(`inserted one event through the sink (${event.name} ${event.id})`);
  } catch (error) {
    fail('insert one event', error instanceof Error ? error.message : String(error));
  }

  try {
    await sink.send([event]);
    const { count, error } = await client.from('events').select('id', { count: 'exact', head: true }).eq('id', event.id);
    if (error) throw new Error(error.message);
    if (count !== 1) throw new Error(`${count} rows with that id`);
    pass('the same event sent again is stored once (idempotent on the event id)');
  } catch (error) {
    fail('resend the event', error instanceof Error ? error.message : String(error));
  }

  try {
    const { data, error } = await client.from('events').select('id, name, who, user_id').eq('id', event.id).maybeSingle();
    if (error) throw new Error(error.message);
    const row = data as { id: string; name: string; who: string; user_id: string } | null;
    if (!row) throw new Error('not found');
    if (row.name !== event.name || row.who !== guest || row.user_id !== userId) throw new Error('the row differs from the event');
    pass('read the event back (same name and guest, owned by the session user)');
  } catch (error) {
    fail('read the event back', error instanceof Error ? error.message : String(error));
  }

  try {
    const { data, error } = await client.from('events').select('id, user_id');
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { id: string; user_id: string }[];
    const others = rows.filter((row) => row.user_id !== userId).length;
    if (others > 0 || rows.length !== 1) throw new Error(`${rows.length} rows came back, ${others} of another user`);
    pass(`read the events table without a filter: only its own row (${rows.length})`);
  } catch (error) {
    fail('read without a filter', error instanceof Error ? error.message : String(error));
  }

  try {
    const { error } = await client.from('games').insert({ id: 'check-game', source: 'submitted', template: 'html5', title: 'x', creator: 'x', category: 'timing', length: 'short', build_url: '/builds/x/' });
    if (!error) throw new Error('the insert was allowed');
    pass(`a client cannot write games (${error.code ?? 'refused'})`);
  } catch (error) {
    fail('write games', error instanceof Error ? error.message : String(error));
  }

  try {
    const { error } = await client.from('event_hourly').select('game').limit(1);
    if (!error) throw new Error('the read was allowed');
    pass(`a client cannot read the hourly aggregates (${error.code ?? 'refused'})`);
  } catch (error) {
    fail('read aggregates', error instanceof Error ? error.message : String(error));
  }

  const { error } = await client.auth.signOut();
  if (error) fail('sign out', error.message);
  else pass('signed out');
}

main()
  .catch((error: unknown) => fail('the check', error instanceof Error ? error.message : String(error)))
  .finally(() => {
    console.log(failures === 0 ? 'Supabase live check: all PASS' : `Supabase live check: ${failures} FAIL`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
