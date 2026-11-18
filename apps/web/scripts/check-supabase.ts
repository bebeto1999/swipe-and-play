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
//
// Step 25, the feed API (`public.feed_next` through the app's `feed/ranked.ts`): the first page is 10
// cards, the next page continues the deal with nothing twice, Personalized feed off deals 10 too, a game
// this session reports (Report and hide, through the app's reports sync) never comes back in a fresh
// deal, and the scores and taste profiles are not readable. Each run also leaves that one report
// (reason other, note "npm run check:supabase (automated check)") for the review of step 33.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { EVENT_ID_LENGTH, EVENT_VERSION, SESSION_ID_LENGTH, validateEvent, type SapEvent } from '@sap/shared';
import { randomToken } from '../src/events/track';
import { FEED_PAGE_SIZE, supabaseFeedNext, type FeedNext, type RankedCard } from '../src/feed/ranked';
import { randomGuestId } from '../src/identity/guest';
import { createSupabaseReportsSync } from '../src/supabase/reportsSync';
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

  await checkFeed(client, supabaseFeedNext({ client: async () => client, session }), guest, () => session.ready());

  const { error } = await client.auth.signOut();
  if (error) fail('sign out', error.message);
  else pass('signed out');
}

/** Every page of a deal (at most 20 pages). */
async function dealAll(next: FeedNext, personalized: boolean, seed: number): Promise<RankedCard[]> {
  const cards: RankedCard[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const result = await next({ cursor, size: FEED_PAGE_SIZE, personalized, seed });
    cards.push(...result.cards);
    cursor = result.cursor;
    if (result.done || result.cards.length === 0) break;
  }
  return cards;
}

const slotsOf = (cards: readonly RankedCard[]) => {
  const counts = new Map<string, number>();
  for (const card of cards) counts.set(card.slot, (counts.get(card.slot) ?? 0) + 1);
  return [...counts.entries()].map(([slot, n]) => `${n} ${slot}`).join(', ');
};

/** Step 25: the feed API, as the app calls it. */
async function checkFeed(client: ReturnType<typeof createClient>, next: FeedNext, guest: string, ready: Parameters<typeof createSupabaseReportsSync>[0]['ready']): Promise<void> {
  const seed = Math.floor(Math.random() * 2 ** 32);
  let first: RankedCard[] = [];
  try {
    const page = await next({ cursor: null, size: FEED_PAGE_SIZE, personalized: true, seed });
    first = page.cards;
    if (page.cards.length !== FEED_PAGE_SIZE) throw new Error(`${page.cards.length} cards (is supabase/seed/games.sql applied?)`);
    if (page.done) throw new Error('done after the first page');
    if (!page.opening) throw new Error('a new player got no opening');
    const second = await next({ cursor: page.cursor, size: FEED_PAGE_SIZE, personalized: true, seed });
    const ids = [...page.cards, ...second.cards].map((card) => card.game);
    if (new Set(ids).size !== ids.length) throw new Error('a card came twice');
    pass(`feed_next dealt 10 cards (${slotsOf(page.cards)}), then ${second.cards.length} more with nothing twice (done ${second.done})`);
  } catch (error) {
    fail('feed_next pages', error instanceof Error ? error.message : String(error));
    return;
  }

  try {
    const page = await next({ cursor: null, size: FEED_PAGE_SIZE, personalized: false, seed });
    if (page.cards.length !== FEED_PAGE_SIZE) throw new Error(`${page.cards.length} cards`);
    pass(`feed_next with Personalized feed off dealt 10 cards (${slotsOf(page.cards)})`);
  } catch (error) {
    fail('feed_next not personalized', error instanceof Error ? error.message : String(error));
  }

  const hidden = first[0]?.game ?? '';
  try {
    const reports = createSupabaseReportsSync({ client: async () => client, ready });
    await reports.push(guest, [{ id: randomToken(EVENT_ID_LENGTH), game: hidden, reason: 'other', note: 'npm run check:supabase (automated check)', at: Date.now() }]);
    const deal = await dealAll(next, true, seed);
    const plain = await dealAll(next, false, seed);
    if (deal.some((card) => card.game === hidden) || plain.some((card) => card.game === hidden)) throw new Error(`${hidden} came back`);
    if (deal.length === 0) throw new Error('an empty deal');
    pass(`a game this session reported (hidden) never comes back: ${hidden} absent from fresh deals of ${deal.length} and ${plain.length} cards`);
  } catch (error) {
    fail('feed_next with a hidden game', error instanceof Error ? error.message : String(error));
  }

  try {
    const scores = await client.from('game_scores').select('game').limit(1);
    const tastes = await client.from('player_taste').select('user_id').limit(1);
    if (!scores.error || !tastes.error) throw new Error('a read was allowed');
    pass(`a client cannot read the scores or the taste profiles (${scores.error.code ?? 'refused'}, ${tastes.error.code ?? 'refused'})`);
  } catch (error) {
    fail('read scores', error instanceof Error ? error.message : String(error));
  }
}

main()
  .catch((error: unknown) => fail('the check', error instanceof Error ? error.message : String(error)))
  .finally(() => {
    console.log(failures === 0 ? 'Supabase live check: all PASS' : `Supabase live check: ${failures} FAIL`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
