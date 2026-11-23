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
// cards, the next page continues the deal with nothing twice, Personalized feed off deals 10 too, and the
// scores and taste profiles are not readable.
//
// Step 33, moderation: a report on a real game would now pull it from every feed, so the check reports
// reserved "sap-check-" ids only (no game may take one): 11 reports through the app's reports sync (the
// 11th of the day refused with 23514 and dropped), nothing pulled, the review queue, the moderation log
// and restore_game out of a client's reach, then clear_check_reports() deletes this session's reports.
// Each run leaves one anonymous user, its profile and one event (no report).
//
// Step 24, accounts, as far as an anonymous session goes (no Google login here): the age band the
// guest gives before linking is stored through the app's writeAgeBand; the guest cannot claim the
// account kind, lift a teen band, or write play history or challenges; a request without a session
// cannot call delete_my_data; then delete_my_data() runs on the check user. Since step 24 each run
// leaves one anonymous user and its profile, marked deleted (no event, no report).
//
// Step 26, the hold-and-return quality: through `public.ranking_status()` (signed-in users only; the
// cron tables and the scores stay unreadable) the scoring job's last three finished runs succeeded, the
// newest within two 5-minute cycles, and every score was written by the new formula (so a run after the
// change succeeded); a request without a session cannot read it; then feed_next still deals 10 cards.
//
// Step 27, metrics: through `public.metrics_status()` (signed-in users only) the player-days rollup is
// scheduled, its last finished runs (up to three) succeeded, the newest within an hourly cycle, and it
// has rolled up to within that cycle; a request without a session cannot read the status; a client
// cannot read metrics.player_days or any metrics view (the schema is not exposed) or run the rollup;
// delete_my_data reports the player-days it removed.
//
// Step 35, creator games: a request without a session cannot call submit_game; a game made like the
// editor's first draft goes through the app's games sync and lands in review under the check user (its
// name on the card the server's: a guest), listed by my_games() and unreadable through the table; a game
// with a clip is refused in plain words; withdraw_game() takes the game back (nothing is left); and
// delete_my_data reports the games it removed.
//
// Step 37, picture checks: a client cannot call record_photo_check without the photo check function's
// secret (42501), submit_game refuses a picture key without an approved screening (22023), and
// delete_my_data reports the screenings. The function itself is checked live by `npm run check:photos`.
//
// Step 39, creator stats: through the app's stats source, the check user's game in review comes back
// well formed and empty from my_game_stats (two windows, zeros, no rates, nine empty buckets), a game it
// did not create (the catalog's first) returns no rows from the server, my_games_stats lists its own game
// only, a request without a session is refused and the exit histogram is unreadable; then the game is
// withdrawn as before (nothing left).
//
// v1.1 step 2/3: a `nav` event is stored (its migration applied). v1.1 step 3, creators (`checkCreators`):
// the public creator fields only, the house account's page and games (the seed applied), a guest cannot
// pick a handle while the picker's check says the house handle is not free, a follow inserted, read back
// and deleted, real counts only from 20 plays, published creator games with definitions, score_rank, and
// games.submitted_by unreadable.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { COUNTS_MIN, EVENT_ID_LENGTH, EVENT_VERSION, HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME, SESSION_ID_LENGTH, tasteCode, validateEvent, type SapEvent } from '@sap/shared';
import { parseCreatorGames, parseCreatorPage, parseScoreRank } from '../src/social/creators';
import { randomToken } from '../src/events/track';
import { FEED_PAGE_SIZE, cursorAfter, supabaseFeedNext, type FeedNext, type RankedCard } from '../src/feed/ranked';
import { MOOD_CARD_AFTER } from '../src/taste/answer';
import { writeAgeBand } from '../src/identity/account';
import { randomGuestId } from '../src/identity/guest';
import { createSupabaseReportsSync } from '../src/supabase/reportsSync';
import { createSupabaseGamesSync } from '../src/supabase/gamesSync';
import { createSupabaseStatsSource } from '../src/supabase/statsSource';
import { EXIT_BUCKETS, MY_GAME_STATS_RPC, STATS_MIN_SAMPLE } from '../src/create/gameStats';
import { runner, starterGame } from '@sap/templates';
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

  // v1.1 step 2's app-level `nav {tab, from}` (20261119030000_nav_event.sql): stored through the same
  // sink, not refused by the events table's name check (before the migration the sink dropped it, 23514).
  let navStored = false;
  try {
    const nav = validateEvent({ v: EVENT_VERSION, id: randomToken(EVENT_ID_LENGTH), at: Date.now(), who: guest, session: event.session, name: 'nav', data: { tab: 'discover', from: 'feed' } });
    if (!nav.ok) throw new Error(nav.issues.join('; '));
    const dropped: string[] = [];
    const navSink = createSupabaseSink({ client: async () => client, ready: () => session.ready(), onDrop: (row, error) => dropped.push(`${row.name} ${error.code ?? ''}`) });
    await navSink.send([nav.event]);
    const { count, error } = await client.from('events').select('id', { count: 'exact', head: true }).eq('id', nav.event.id).eq('name', 'nav');
    if (error) throw new Error(error.message);
    if (count !== 1) throw new Error(`the nav event was not stored (${dropped.join(', ') || 'no row'}): is 20261119030000_nav_event.sql applied?`);
    navStored = true;
    pass('a nav event (the tab bar) is accepted by the events table and stored');
  } catch (error) {
    fail('store a nav event', error instanceof Error ? error.message : String(error));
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

  await checkCreators(client, config);

  await checkScoring(client, config);

  await checkMetrics(client, config);

  await checkFeed(client, supabaseFeedNext({ client: async () => client, session }), guest, () => session.ready());

  await checkSubmit(client, config, () => session.ready());

  await checkAccounts(client, config, userId, event.id, navStored ? 2 : 1);

  const { error } = await client.auth.signOut();
  if (error) fail('sign out', error.message);
  else pass('signed out');
}

/**
 * v1.1 step 3, creators are people (`20261119040000_creators.sql`), as far as an anonymous session goes:
 * the public creator fields only (a request without a session reads `public.creators`: handle, name, avatar,
 * house; the house account there), the house account's page (its games, the catalog's), a guest cannot pick
 * a handle while the picker's check says the house handle is not free (uniqueness itself is SQL-tested:
 * `supabase/tests/creators.sql`), a follow inserted, read back and deleted (the session's own row only; one
 * for another player refused), real counts only from 20 plays, published creator games with definitions,
 * how many beat a score (null below 20 players), and games.submitted_by unreadable.
 */
async function checkCreators(client: SupabaseClient, config: NonNullable<ReturnType<typeof supabaseConfig>>): Promise<void> {
  const stranger = createSupabaseClient(config, createClient, { storage: memoryStorage() });
  try {
    const { data, error } = await stranger.from('creators').select('*');
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    const house = rows.find((row) => row.handle === HOUSE_HANDLE);
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))].sort();
    if (!house || house.name !== HOUSE_NAME || house.avatar !== HOUSE_AVATAR || house.house !== true) throw new Error(`the house account reads ${JSON.stringify(house)}`);
    if (columns.join(',') !== 'avatar,handle,house,name') throw new Error(`the view has the columns ${columns.join(', ')}`);
    pass(`a request without a session reads public.creators: only handle, name, avatar and house (${rows.length} creator${rows.length === 1 ? '' : 's'}, the house account among them)`);
  } catch (error) {
    fail('the public creator fields', error instanceof Error ? error.message : String(error));
  }

  try {
    const { data, error } = await stranger.rpc('creator_page', { p_handle: HOUSE_HANDLE });
    if (error) throw new Error(error.message);
    const page = parseCreatorPage(data);
    if (!page?.house || page.games.length < 1) throw new Error(`the page reads ${JSON.stringify(data)?.slice(0, 200)}`);
    const counts = [page.plays, page.followers].filter((n) => n !== null);
    if (counts.some((n) => (n ?? 0) < COUNTS_MIN)) throw new Error('a count under the threshold was sent');
    const { count, error: published } = await stranger.from('games').select('id', { count: 'exact', head: true }).eq('creator_handle', HOUSE_HANDLE);
    if (published) throw new Error(published.message);
    if (count !== page.games.length) throw new Error(`${count} published games credit the house account, the page lists ${page.games.length}: is supabase/seed/games.sql applied?`);
    pass(`the house account's page: ${page.games.length} games (every published catalog game credits it), plays ${page.plays ?? 'not shown (under 20)'}, followers ${page.followers ?? 'not shown (under 20)'}`);
  } catch (error) {
    fail('the house account’s page', error instanceof Error ? error.message : String(error));
  }

  try {
    const pick = await client.rpc('set_creator_identity', { p_handle: `sapcheck_${randomToken(6).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`, p_avatar: 'star-pink' });
    if (!pick.error || pick.error.code !== '42501') throw new Error(`a guest picked a handle (${pick.error?.code ?? 'allowed'})`);
    const reserved = await client.rpc('check_handle', { p_handle: HOUSE_HANDLE });
    const free = await client.rpc('check_handle', { p_handle: `free_${randomToken(8).toLowerCase().replace(/[^a-z0-9]/g, 'x')}` });
    if (reserved.error || free.error) throw new Error((reserved.error ?? free.error)?.message);
    if (reserved.data !== 'reserved' || free.data !== null) throw new Error(`check_handle says ${String(reserved.data)} and ${String(free.data)}`);
    pass(`a guest cannot pick a handle (${pick.error.code}); the picker's check: the house handle is not free (${String(reserved.data)}), an unused one is`);
  } catch (error) {
    fail('handles', error instanceof Error ? error.message : String(error));
  }

  try {
    const inserted = await client.from('follows').upsert({ creator: HOUSE_HANDLE }, { onConflict: 'user_id,creator', ignoreDuplicates: true });
    if (inserted.error) throw new Error(inserted.error.message);
    const mine = await client.from('follows').select('creator, user_id');
    if (mine.error) throw new Error(mine.error.message);
    const rows = (mine.data ?? []) as { creator: string }[];
    if (rows.length !== 1 || rows[0]?.creator !== HOUSE_HANDLE) throw new Error(`the follows read back: ${JSON.stringify(rows)}`);
    const other = await client.from('follows').insert({ user_id: '00000000-0000-4000-8000-000000000000', creator: HOUSE_HANDLE });
    if (!other.error) throw new Error('a follow for another player was stored');
    const removed = await client.from('follows').delete().eq('creator', HOUSE_HANDLE).select('creator');
    if (removed.error) throw new Error(removed.error.message);
    const left = await client.from('follows').select('creator', { count: 'exact', head: true });
    if ((removed.data ?? []).length !== 1 || left.count !== 0) throw new Error(`deleted ${(removed.data ?? []).length}, ${String(left.count)} left`);
    pass(`a follow of the house account inserted, read back (own row only) and deleted; one for another player refused (${other.error.code ?? 'refused'})`);
  } catch (error) {
    fail('follow insert and delete', error instanceof Error ? error.message : String(error));
  }

  try {
    const catalog = (await stranger.from('games').select('id').eq('creator_handle', HOUSE_HANDLE)).data as { id: string }[] | null;
    const ids = (catalog ?? []).map((row) => row.id);
    const counts = await stranger.rpc('game_counts', { p_games: ids });
    if (counts.error) throw new Error(counts.error.message);
    const rows = (counts.data ?? []) as { game: string; plays: number }[];
    if (rows.some((row) => row.plays < COUNTS_MIN)) throw new Error('a game under 20 plays has counts');
    const games = await stranger.rpc('creator_games', {});
    if (games.error) throw new Error(games.error.message);
    const published = parseCreatorGames(games.data);
    if (published.length !== ((games.data as unknown[]) ?? []).length) throw new Error('a published creator game came without its definition');
    const rank = await client.rpc('score_rank', { p_game: ids[0] ?? 'neon-metronome', p_score: 0 });
    if (rank.error) throw new Error(rank.error.message);
    if (rank.data !== null && parseScoreRank(rank.data) === null) throw new Error(`score_rank answered ${JSON.stringify(rank.data)}`);
    const hidden = await stranger.from('games').select('submitted_by').limit(1);
    if (!hidden.error) throw new Error('games.submitted_by is readable');
    pass(`real counts only from ${COUNTS_MIN} plays (${rows.length} of ${ids.length} catalog games have them); ${published.length} published creator game${published.length === 1 ? '' : 's'} with definitions; score_rank ${rank.data === null ? 'says nothing under 20 players' : 'answers'}; games.submitted_by unreadable (${hidden.error.code ?? 'refused'})`);
  } catch (error) {
    fail('real counts and creator games', error instanceof Error ? error.message : String(error));
  }
}

/** The formula step 26's scoring job writes on every row of `game_scores` (`plays-v1` before it). */
const QUALITY_FORMULA = 'hold-return-v1';
/** How recent the job's newest finished run and the scores must be: two runs of the 5-minute schedule, plus a minute. */
const SCORES_FRESH_MS = 11 * 60_000;

/** What `public.ranking_status()` answers. */
interface RankingStatus {
  v: number;
  now: string;
  runs: { status: string; start: string; end: string | null }[];
  scored: number;
  scored_at: string | null;
  formulas: Record<string, number>;
}

const minutesAgo = (now: number, at: string | null | undefined) => (now - Date.parse(at ?? '')) / 60_000;

/**
 * Step 26: the scoring job runs the hold-and-return quality. Its last three finished runs succeeded,
 * the newest within two cycles; every score row was written by the new formula (the job rewrites them
 * all, so a run after the change succeeded) and recently; a request without a session cannot read it.
 */
async function checkScoring(client: SupabaseClient, config: NonNullable<ReturnType<typeof supabaseConfig>>): Promise<void> {
  try {
    const { data, error } = await client.rpc('ranking_status');
    if (error) throw new Error(`${error.code ?? ''} ${error.message} (is supabase/migrations/20261118220000_rank_hold_return.sql applied?)`);
    const status = data as RankingStatus | null;
    if (!status || !Array.isArray(status.runs) || typeof status.now !== 'string') throw new Error(`the status reads ${JSON.stringify(status)}`);
    const now = Date.parse(status.now);
    const runs = status.runs;
    if (runs.length < 3) throw new Error(`only ${runs.length} finished runs of sap-feed-scores`);
    if (runs.some((run) => run.status !== 'succeeded')) throw new Error(`the last runs: ${runs.map((run) => run.status).join(', ')}`);
    const newest = minutesAgo(now, runs[0]?.start);
    if (!(newest <= SCORES_FRESH_MS / 60_000)) throw new Error(`the newest run started ${newest.toFixed(1)} min ago`);
    const formulas = status.formulas ?? {};
    const others = Object.keys(formulas).filter((formula) => formula !== QUALITY_FORMULA);
    if (status.scored < 1 || others.length > 0 || formulas[QUALITY_FORMULA] !== status.scored) throw new Error(`${status.scored} scores, by ${JSON.stringify(formulas)}`);
    const age = minutesAgo(now, status.scored_at);
    if (!(age <= SCORES_FRESH_MS / 60_000)) throw new Error(`the scores were written ${age.toFixed(1)} min ago`);
    pass(`the scoring job's last ${runs.length} runs succeeded (newest ${newest.toFixed(1)} min ago); all ${status.scored} scores written by ${QUALITY_FORMULA} ${age.toFixed(1)} min ago`);
  } catch (error) {
    fail('the scoring job after step 26', error instanceof Error ? error.message : String(error));
  }

  try {
    const stranger = createSupabaseClient(config, createClient, { storage: memoryStorage() });
    const { error } = await stranger.rpc('ranking_status');
    if (!error) throw new Error('the call was allowed');
    pass(`a request without a session cannot read the ranking status (${error.code ?? 'refused'})`);
  } catch (error) {
    fail('ranking status without a session', error instanceof Error ? error.message : String(error));
  }
}

/** Step 27: the player-days rollup runs hourly (`12 * * * *`): its newest finished run and how far it rolled must be within one cycle, plus 10 minutes. */
const ROLLUP_FRESH_MS = 70 * 60_000;
/** The owner's metrics (supabase/migrations/20261118230000_metrics.sql, docs/metrics.md): no client may read any of them. */
const METRICS_RELATIONS = ['player_days', 'summary', 'retention', 'time_to_first_play', 'games_per_session', 'engagement'] as const;

/** What `public.metrics_status()` answers. */
interface MetricsStatus {
  v: number;
  now: string;
  scheduled: boolean;
  runs: { status: string; start: string; end: string | null }[];
  rolled_until: string | null;
}

/**
 * Step 27: the player-days rollup (the durable daily table the retention numbers need once raw events
 * expire) is scheduled and its last finished runs succeeded, recently; nobody without a session reads
 * that; and the table and the views stay the owner's: a client reads none of them and cannot run the job.
 */
async function checkMetrics(client: SupabaseClient, config: NonNullable<ReturnType<typeof supabaseConfig>>): Promise<void> {
  try {
    const { data, error } = await client.rpc('metrics_status');
    if (error) throw new Error(`${error.code ?? ''} ${error.message} (is supabase/migrations/20261118230000_metrics.sql applied?)`);
    const status = data as MetricsStatus | null;
    if (!status || !Array.isArray(status.runs) || typeof status.now !== 'string') throw new Error(`the status reads ${JSON.stringify(status)}`);
    if (!status.scheduled) throw new Error('sap-player-days is not scheduled and active');
    const now = Date.parse(status.now);
    const runs = status.runs;
    if (runs.length < 1) throw new Error('no finished run of sap-player-days yet (it runs at 12 minutes past each hour)');
    if (runs.some((run) => run.status !== 'succeeded')) throw new Error(`the last runs: ${runs.map((run) => run.status).join(', ')}`);
    const newest = minutesAgo(now, runs[0]?.start);
    if (!(newest <= ROLLUP_FRESH_MS / 60_000)) throw new Error(`the newest run started ${newest.toFixed(1)} min ago`);
    const rolled = minutesAgo(now, status.rolled_until);
    if (!(rolled <= ROLLUP_FRESH_MS / 60_000)) throw new Error(`the player-days are rolled up to ${rolled.toFixed(1)} min ago`);
    pass(`the player-days rollup's last ${runs.length} run${runs.length === 1 ? '' : 's'} succeeded (newest ${newest.toFixed(1)} min ago); events rolled up to ${rolled.toFixed(1)} min ago`);
  } catch (error) {
    fail('the player-days rollup', error instanceof Error ? error.message : String(error));
  }

  try {
    const stranger = createSupabaseClient(config, createClient, { storage: memoryStorage() });
    const { error } = await stranger.rpc('metrics_status');
    if (!error) throw new Error('the call was allowed');
    pass(`a request without a session cannot read the rollup's status (${error.code ?? 'refused'})`);
  } catch (error) {
    fail('metrics status without a session', error instanceof Error ? error.message : String(error));
  }

  try {
    const codes: string[] = [];
    for (const relation of METRICS_RELATIONS) {
      const { data, error } = await client.schema('metrics').from(relation).select('*').limit(1);
      if (!error) throw new Error(`metrics.${relation} was readable (${JSON.stringify(data)})`);
      codes.push(error.code ?? 'refused');
    }
    const exposed = await client.from('player_days').select('*').limit(1);
    if (!exposed.error) throw new Error('a player_days table is readable in the public schema');
    const rollup = await client.rpc('rollup_player_days');
    if (!rollup.error) throw new Error('the rollup ran');
    pass(`a client cannot read metrics.player_days or any of the ${METRICS_RELATIONS.length - 1} metrics views, or run the rollup (${[...new Set(codes)].join(', ')}; ${exposed.error.code ?? 'refused'}; ${rollup.error.code ?? 'refused'})`);
  } catch (error) {
    fail('the metrics out of reach', error instanceof Error ? error.message : String(error));
  }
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
async function checkFeed(client: SupabaseClient, next: FeedNext, guest: string, ready: Parameters<typeof createSupabaseReportsSync>[0]['ready']): Promise<void> {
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

  // v1.1 step 5: the mood card's re-deal. The app asks again from a cursor of the cards dealt before the
  // card (MOOD_CARD_AFTER, three) with the picks: the server deals the rest, none of the three again, and
  // its next two cards (the opening's last slots) hold at least as many games of the pick as without it.
  try {
    const kept = first.slice(0, MOOD_CARD_AFTER);
    const taste = tasteCode({ moods: ['aim'] });
    const picked = await next({ cursor: cursorAfter(kept), size: FEED_PAGE_SIZE, personalized: true, seed, taste });
    const plain = await next({ cursor: cursorAfter(kept), size: FEED_PAGE_SIZE, personalized: true, seed });
    const keptIds = new Set(kept.map((card) => card.game));
    if (picked.cards.length === 0 || picked.cards.some((card) => keptIds.has(card.game))) throw new Error('the re-deal dealt nothing, or a kept card again');
    const moods = await client.from('games').select('id, moods').in('id', [...picked.cards, ...plain.cards].map((card) => card.game));
    if (moods.error) throw new Error(moods.error.message);
    const aim = new Set((moods.data ?? []).filter((row: { moods?: string[] | null }) => row.moods?.includes('aim')).map((row: { id: string }) => row.id));
    const count = (cards: RankedCard[]) => cards.slice(0, 2).filter((card) => aim.has(card.game)).length;
    if (count(picked.cards) < count(plain.cards)) throw new Error(`the picks dealt fewer aim games next (${count(picked.cards)} against ${count(plain.cards)})`);
    pass(`the mood card's re-deal: feed_next from the ${kept.length} cards before the card with the picks dealt ${picked.cards.length} more, none of them again; aim games in its next two: ${count(picked.cards)} (${count(plain.cards)} without the picks)`);
  } catch (error) {
    fail('feed_next re-deal after the mood card', error instanceof Error ? error.message : String(error));
  }

  try {
    const page = await next({ cursor: null, size: FEED_PAGE_SIZE, personalized: false, seed });
    if (page.cards.length !== FEED_PAGE_SIZE) throw new Error(`${page.cards.length} cards`);
    pass(`feed_next with Personalized feed off dealt 10 cards (${slotsOf(page.cards)})`);
  } catch (error) {
    fail('feed_next not personalized', error instanceof Error ? error.message : String(error));
  }

  await checkReports(client, next, guest, ready, seed, first.length);

  try {
    const scores = await client.from('game_scores').select('game').limit(1);
    const tastes = await client.from('player_taste').select('user_id').limit(1);
    if (!scores.error || !tastes.error) throw new Error('a read was allowed');
    pass(`a client cannot read the scores or the taste profiles (${scores.error.code ?? 'refused'}, ${tastes.error.code ?? 'refused'})`);
  } catch (error) {
    fail('read scores', error instanceof Error ? error.message : String(error));
  }
}

/** Reserved game ids (step 33): no game may take one, so a report on one can never pull a real game. */
const CHECK_GAME_PREFIX = 'sap-check-';
/** The server's daily report limit per player (private.moderation_setting 'reports_per_day'). */
const REPORTS_PER_DAY = 10;

/**
 * Step 33: reports through the app's reports sync, on reserved check ids only (a report on a real game
 * would now pull it from every feed: the pull itself is proven in supabase/tests/moderation.sql). The
 * insert runs both report triggers (the daily limit, the pull's UPDATE) under the API's pg_safeupdate;
 * the 11th report of the day is refused (23514) and dropped; nothing was pulled; the review stays out
 * of reach; and clear_check_reports() leaves none of this session's reports behind.
 */
async function checkReports(client: SupabaseClient, next: FeedNext, guest: string, ready: Parameters<typeof createSupabaseReportsSync>[0]['ready'], seed: number, firstPage: number): Promise<void> {
  const published = async () => {
    const { count, error } = await client.from('games').select('id', { count: 'exact', head: true });
    if (error) throw new Error(error.message);
    return count ?? 0;
  };
  let before = 0;
  try {
    before = await published();
    const dropped: { game: string; code: string }[] = [];
    const reports = createSupabaseReportsSync({ client: async () => client, ready, onDrop: (row, error) => dropped.push({ game: row.game, code: error.code ?? '' }) });
    const token = randomToken(8);
    const queue = Array.from({ length: REPORTS_PER_DAY + 1 }, (_, i) => ({ id: randomToken(EVENT_ID_LENGTH), game: `${CHECK_GAME_PREFIX}${token}-${i + 1}`, reason: 'other' as const, at: Date.now() }));
    await reports.push(guest, queue);
    const { data, error } = await client.from('reports').select('id, game, status');
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { id: string; game: string; status: string }[];
    if (rows.length !== REPORTS_PER_DAY || rows.some((row) => !row.game.startsWith(CHECK_GAME_PREFIX) || row.status !== 'open')) throw new Error(`${rows.length} reports stored`);
    const last = queue[REPORTS_PER_DAY]?.game;
    if (dropped.length !== 1 || dropped[0]?.game !== last || dropped[0]?.code !== '23514') throw new Error(`dropped ${JSON.stringify(dropped)}`);
    pass(`the app's reports sync stored ${rows.length} reports on reserved check ids (both report triggers ran under the API); the ${REPORTS_PER_DAY + 1}th of the day was refused (${dropped[0]?.code}) and dropped`);
  } catch (error) {
    fail('reports and the daily limit', error instanceof Error ? error.message : String(error));
  }

  try {
    const after = await published();
    const deal = await dealAll(next, true, seed);
    if (after !== before) throw new Error(`${before} published games before, ${after} after`);
    if (deal.length < firstPage) throw new Error(`a deal of ${deal.length} cards`);
    pass(`no game was pulled (${after} published before and after); feed_next still deals ${deal.length} cards`);
  } catch (error) {
    fail('nothing pulled', error instanceof Error ? error.message : String(error));
  }

  try {
    const queue = await client.schema('private').from('review_queue').select('game').limit(1);
    const log = await client.from('moderation_log').select('game').limit(1);
    const restore = await client.rpc('restore_game', { p_game: `${CHECK_GAME_PREFIX}none` });
    if (!queue.error || !log.error || !restore.error) throw new Error('a read or a call was allowed');
    pass(`a client cannot read the review queue or the moderation log, or run the review (${queue.error.code ?? 'refused'}, ${log.error.code ?? 'refused'}, ${restore.error.code ?? 'refused'})`);
  } catch (error) {
    fail('the review out of reach', error instanceof Error ? error.message : String(error));
  }

  try {
    const { data, error } = await client.rpc('clear_check_reports');
    if (error) throw new Error(error.message);
    const left = await client.from('reports').select('id', { count: 'exact', head: true });
    if (left.error) throw new Error(left.error.message);
    if (data !== REPORTS_PER_DAY || left.count !== 0) throw new Error(`cleared ${String(data)}, ${String(left.count)} left`);
    pass(`clear_check_reports() removed this session's ${String(data)} check reports: none left behind`);
  } catch (error) {
    fail('clean up the check reports', error instanceof Error ? error.message : String(error));
  }
}

/**
 * Step 35: a creator game through the app's games sync (`submit_game`), in review, then withdrawn. The id is
 * fresh (`check-` and random letters and digits): it can never be a catalog game's, and the game never
 * reaches a feed (only published games are dealt).
 */
async function checkSubmit(client: SupabaseClient, config: NonNullable<ReturnType<typeof supabaseConfig>>, ready: Parameters<typeof createSupabaseGamesSync>[0]['ready']): Promise<void> {
  const id = `check-${randomToken(10).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
  const game = { ...starterGame(runner, { id, creator: 'Someone typed this', title: 'Check run' }) } as unknown as Record<string, unknown>;
  const sync = createSupabaseGamesSync({ client: async () => client, ready });

  try {
    const stranger = createSupabaseClient(config, createClient, { storage: memoryStorage() });
    const { error } = await stranger.rpc('submit_game', { p_game: game });
    if (!error) throw new Error('the call was allowed');
    pass(`a request without a session cannot call submit_game (${error.code ?? 'refused'})`);
  } catch (error) {
    fail('submit without a session', error instanceof Error ? error.message : String(error));
  }

  try {
    const answer = await sync.submit(game);
    if (!answer.ok || answer.state !== 'review') throw new Error(`the server answered ${JSON.stringify(answer)}`);
    const mine = await sync.mine();
    const row = mine.find((g) => g.id === id);
    if (!row || row.status !== 'review' || mine.length !== 1) throw new Error(`my_games lists ${JSON.stringify(mine)}`);
    const { data, error } = await client.from('games').select('id').eq('id', id);
    if (error) throw new Error(error.message);
    if ((data ?? []).length !== 0) throw new Error('the game in review is readable through the table');
    pass(`a creator game sent through the app's games sync landed in review under the check user (${id}), listed by my_games(), unreadable through the table`);
  } catch (error) {
    fail('submit a creator game', error instanceof Error ? error.message : String(error));
  }

  try {
    const answer = await sync.submit({ ...game, preview: { clip: '/x.mp4' } });
    if (answer.ok) throw new Error('a game with a clip was accepted');
    pass(`a game with a creator-supplied clip is refused in plain words ("${answer.message.slice(0, 70)}")`);
  } catch (error) {
    fail('refuse a clip', error instanceof Error ? error.message : String(error));
  }

  // Step 36: a picture from the device (a `photo:` path) never leaves it: the app's sync refuses it before
  // any request, and the server's submit_game refuses it too (library paths only, until step 37).
  try {
    const photo = { ...game, id: `${id}-p`, assets: { ...(game.assets as Record<string, string>), runner: 'photo:p-checkcheck' } };
    const local = await sync.submit(photo);
    if (local.ok) throw new Error('the app sent a game with a picture from the device');
    const { error } = await client.rpc('submit_game', { p_game: photo });
    if (!error) {
      await sync.withdraw(photo.id);
      throw new Error('submit_game took a photo: path');
    }
    pass(`a game with a picture from the device (photo:) is never sent by the app ("${local.message.slice(0, 48)}") and submit_game refuses it too (${error.code ?? 'refused'})`);
  } catch (error) {
    fail('refuse a picture from the device', error instanceof Error ? error.message : String(error));
  }

  // Step 37: a checked picture's key is taken only with an approved screening, which only the photo check
  // function (with its secret) can record: a client cannot record one, and an unscreened key is refused.
  try {
    const { data: session } = await client.auth.getSession();
    const user = session.session?.user.id ?? '';
    const sha = 'c'.repeat(64);
    const forged = await client.rpc('record_photo_check', { p_secret: `not-the-secret-${randomToken(32)}`, p_sha256: sha, p_type: 'image/webp', p_verdict: 'approved' });
    const unscreened = await client.rpc('submit_game', { p_game: { ...game, id: `${id}-k`, assets: { ...(game.assets as Record<string, string>), runner: `photos/${user}/${sha}.webp` } } });
    if (forged.error?.code !== '42501') throw new Error(`record_photo_check without the secret answered ${forged.error?.code ?? 'ok'}`);
    if (unscreened.error?.code !== '22023') {
      await sync.withdraw(`${id}-k`);
      throw new Error(`submit_game took an unscreened picture (${unscreened.error?.code ?? 'ok'})`);
    }
    pass(`a client cannot record a picture verdict without the service's secret (${forged.error.code}), and submit_game refuses an unscreened picture key (${unscreened.error.code})`);
  } catch (error) {
    fail('picture verdicts are the photo check function’s', error instanceof Error ? error.message : String(error));
  }

  await checkStats(client, config, ready, id);

  try {
    if (!(await sync.withdraw(id))) throw new Error('withdraw_game said nothing was taken back');
    if ((await sync.mine()).length !== 0) throw new Error('my_games still lists it');
    pass('withdraw_game() took the check game back: nothing is left on the server');
  } catch (error) {
    fail('withdraw the check game', error instanceof Error ? error.message : String(error));
  }
}

/**
 * Step 39: creator stats through the app's own stats source (`my_game_stats`, `my_games_stats`): the check
 * user's game in review comes back well formed and empty (two windows, every count 0, no rate under the
 * small numbers rule, nine empty buckets); a game the check user did not create (the catalog's first)
 * comes back with no rows, from the server itself; my_games_stats lists the check game only; a request
 * without a session is refused; the exit histogram is not readable by a client.
 */
async function checkStats(client: SupabaseClient, config: NonNullable<ReturnType<typeof supabaseConfig>>, ready: Parameters<typeof createSupabaseStatsSource>[0]['ready'], id: string): Promise<void> {
  const source = createSupabaseStatsSource({ client: async () => client, ready });
  const others = JSON.parse(readFileSync(path.join(WEB, 'public', 'catalog', 'index.json'), 'utf8')) as { games: Array<{ id: string }> };
  const catalogGame = others.games[0]?.id ?? 'neon-metronome';

  try {
    const rows = await source.game(id);
    if (rows.map((row) => row.days).join(',') !== '7,28') throw new Error(`the windows read ${JSON.stringify(rows.map((row) => row.days))}`);
    for (const row of rows) {
      const counts = [row.impressions, row.previewWatches, row.plays, row.playTaps, row.holds, row.replays, row.quickExits, row.playedReturns, row.comebacks, row.likes, row.saves];
      const rates = [row.previewRatio, row.playRate, row.holdRate, row.replayRate, row.quickExitRate, row.comebackRate];
      if (row.status !== 'review' || counts.some((n) => n !== 0) || rates.some((r) => r !== null) || !row.smallSample || row.minSample !== STATS_MIN_SAMPLE) throw new Error(`a window reads ${JSON.stringify(row)}`);
      if (row.exits.length !== EXIT_BUCKETS.length || row.exits.some((b) => b.left !== 0 || b.over !== 0)) throw new Error(`the histogram reads ${JSON.stringify(row.exits)}`);
    }
    pass(`my_game_stats on the check user's own game in review: two windows (7, 28 days), every count 0, no rate under the small numbers rule (${STATS_MIN_SAMPLE}), nine empty buckets`);
  } catch (error) {
    fail('stats of the check user’s own game', error instanceof Error ? error.message : String(error));
  }

  try {
    const { data, error } = await client.rpc(MY_GAME_STATS_RPC, { p_id: catalogGame });
    if (error) throw new Error(`${error.code ?? ''} ${error.message} (is supabase/migrations/20261119010000_creator_stats.sql applied?)`);
    if (!Array.isArray(data) || data.length !== 0) throw new Error(`the server answered ${JSON.stringify(data).slice(0, 200)}`);
    const all = await source.all();
    if (all.length !== 2 || all.some((row) => row.game !== id)) throw new Error(`my_games_stats lists ${JSON.stringify(all.map((row) => [row.game, row.days]))}`);
    pass(`a game the check user did not create (${catalogGame}) has no rows for it; my_games_stats lists its own game only`);
  } catch (error) {
    fail('another creator’s stats', error instanceof Error ? error.message : String(error));
  }

  try {
    const stranger = createSupabaseClient(config, createClient, { storage: memoryStorage() });
    const anonymous = await stranger.rpc(MY_GAME_STATS_RPC, { p_id: id });
    const hist = await client.from('game_exit_hist').select('game').limit(1);
    if (!anonymous.error) throw new Error('a request without a session read stats');
    if (!hist.error) throw new Error('the exit histogram was readable');
    pass(`a request without a session cannot call my_game_stats (${anonymous.error.code ?? 'refused'}); a client cannot read the exit histogram (${hist.error.code ?? 'refused'})`);
  } catch (error) {
    fail('stats out of reach', error instanceof Error ? error.message : String(error));
  }
}

/**
 * Step 24, accounts, as far as an anonymous session can go (the Google round trip itself needs the
 * owner's Google test users: docs/safety.md). Through the app's own `writeAgeBand` the guest stores the
 * band it gave before linking; it cannot claim the account kind, lift a teen band, or write play
 * history or challenges (those are an account's); a request without a session cannot delete anything;
 * then delete_my_data() on the check user removes its event and marks its profile deleted.
 */
async function checkAccounts(client: SupabaseClient, config: NonNullable<ReturnType<typeof supabaseConfig>>, userId: string, eventId: string, events = 1): Promise<void> {
  const profile = async () => {
    const { data, error } = await client.from('profiles').select('kind, age_band, deleted_at, former_guest_id').eq('id', userId).maybeSingle();
    if (error) throw new Error(error.message);
    return data as { kind: string; age_band: string | null; deleted_at: string | null; former_guest_id: string | null } | null;
  };

  try {
    await writeAgeBand(client, userId, 'teen');
    const row = await profile();
    if (row?.age_band !== 'teen' || row.kind !== 'anon') throw new Error(`the profile reads ${JSON.stringify(row)}`);
    pass('the guest stored the age band it gave before linking (teen), its kind still anon (the app’s writeAgeBand)');
  } catch (error) {
    fail('store the age band', error instanceof Error ? error.message : String(error));
  }

  try {
    const claim = await client.from('profiles').update({ kind: 'account' }).eq('id', userId);
    const lift = await client.from('profiles').update({ age_band: 'adult' }).eq('id', userId);
    if (!claim.error || !lift.error) throw new Error('an update was allowed');
    if ((await profile())?.kind !== 'anon') throw new Error('the kind changed');
    pass(`an anonymous session cannot claim the account kind (${claim.error.code ?? 'refused'}) or lift a teen band (${lift.error.code ?? 'refused'})`);
  } catch (error) {
    fail('claim an account while anonymous', error instanceof Error ? error.message : String(error));
  }

  try {
    const history = await client.rpc('push_history', { p_records: [{ game: 'sap-check-history', first_ms: Date.now(), last_ms: Date.now(), plays: 1, seconds: 1 }] });
    const challenges = await client.rpc('push_challenges', { p_records: [{ kind: 'sent', id: 'sapcheck', game: 'sap-check-history', target: 1, at_ms: Date.now() }] });
    if (!history.error || !challenges.error) throw new Error('a write was allowed');
    pass(`a guest cannot write play history or challenges: they stay on the device (${history.error.code ?? 'refused'}, ${challenges.error.code ?? 'refused'})`);
  } catch (error) {
    fail('history and challenges are an account’s', error instanceof Error ? error.message : String(error));
  }

  try {
    const stranger = createSupabaseClient(config, createClient, { storage: memoryStorage() });
    const { error } = await stranger.rpc('delete_my_data');
    if (!error) throw new Error('the call was allowed');
    pass(`a request without a session cannot run delete_my_data (${error.code ?? 'refused'})`);
  } catch (error) {
    fail('delete without a session', error instanceof Error ? error.message : String(error));
  }

  try {
    const { data, error } = await client.rpc('delete_my_data');
    if (error) throw new Error(error.message);
    const counts = data as Record<string, number> | null;
    const left = await client.from('events').select('id', { count: 'exact', head: true }).eq('id', eventId);
    if (left.error) throw new Error(left.error.message);
    const row = await profile();
    if (counts?.events !== events || left.count !== 0) throw new Error(`deleted ${JSON.stringify(counts)}, ${String(left.count)} events left`);
    // Step 27: the player-days go too (0 unless the hourly rollup ran during the check).
    if (typeof counts.days !== 'number') throw new Error(`delete_my_data does not report the player-days (${JSON.stringify(counts)}): is the step 27 migration applied?`);
    // Step 35: and the creator games (0: the check withdrew its own).
    if (counts.games !== 0) throw new Error(`delete_my_data does not report the games as 0 (${JSON.stringify(counts)}): is the step 35 migration applied?`);
    // Step 37: and the picture screenings (0: this check user never screened one).
    if (counts.photos !== 0) throw new Error(`delete_my_data does not report the picture checks as 0 (${JSON.stringify(counts)}): is the step 37 migration applied?`);
    if (!row?.deleted_at || row.former_guest_id !== null || row.age_band !== null) throw new Error(`the profile reads ${JSON.stringify(row)}`);
    pass(`delete_my_data() on the check user: its event deleted (${JSON.stringify(counts)}), the profile marked deleted with no guest id and no band`);
  } catch (error) {
    fail('delete my data', error instanceof Error ? error.message : String(error));
  }
}

main()
  .catch((error: unknown) => fail('the check', error instanceof Error ? error.message : String(error)))
  .finally(() => {
    console.log(failures === 0 ? 'Supabase live check: all PASS' : `Supabase live check: ${failures} FAIL`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
