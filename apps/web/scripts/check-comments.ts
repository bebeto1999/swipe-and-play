// v1.1 step 6's live check: `npm run check:comments` (NOT part of `npm test`). Run by vite-node from the
// repo root against the DEPLOYED web origin (infra/deploy.json; SAP_CHECK_ORIGIN overrides) and the
// Supabase dev project, with only the publishable key of apps/web/.env.local (never printed) and the app's
// own session code.
//
// Comments are for signed-in ACCOUNTS of 16 and over, which only a Google sign-in makes (not from here), so
// this proves the refusals and the gates (docs/safety.md "Comments"):
// - the function is deployed (GET answers 405 in JSON), and refuses no token and a forged one (401, POST and
//   DELETE);
// - three throwaway anonymous players (one who declared 16 or over at Continue with Google, a teen, one
//   without a band) are refused (403 not-allowed) before any filter or model call;
// - nobody but an adult account reads anything: the comments table answers ZERO rows (no error) to a request
//   without a session and to each of the three, `comment_counts` answers no rows to them and refuses a
//   request without a session;
// - a client cannot record, close or delete a comment itself: `open_comment`, `close_comment` and
//   `delete_comment` refuse a missing or wrong secret (42501), a direct insert is refused, `report_comment`
//   refuses a player who is not an adult account (42501);
// - `delete_my_data` answers `comments: 0`.
// The happy path (an adult account posts, the filter passes it, it shows, the author deletes it) needs a
// Google account: proven in SQL (supabase/tests/comments.sql) and the unit tests, and tried by hand by the
// owner (docs/safety.md "Comments"). No model call, nothing stored. Each run leaves three anonymous users
// and their profiles, marked deleted, in the dev project. Prints one PASS or FAIL line per check.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { writeAgeBand } from '../src/identity/account';
import { randomGuestId } from '../src/identity/guest';
import { createSupabaseClient, supabaseConfig, type SupabaseConfig } from '../src/supabase/client';
import { COMMENTS_PATH } from '../src/supabase/commentsSource';
import { createCloudSession } from '../src/supabase/session';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(WEB, '..', '..');
const DEPLOY = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { web: { origin: string } };
const ORIGIN = process.env.SAP_CHECK_ORIGIN?.replace(/\/+$/, '') || DEPLOY.web.origin;
const URL_ = `${ORIGIN}${COMMENTS_PATH}`;
/** A catalog game (the house account's: comments are on there for adults). */
const GAME = 'neon-metronome';

let failures = 0;
const pass = (what: string) => console.log(`PASS  ${what}`);
const fail = (what: string, why: string) => {
  failures += 1;
  console.log(`FAIL  ${what}: ${why}`);
};
const why = (error: unknown) => (error instanceof Error ? error.message : String(error));

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
}

interface Player {
  client: SupabaseClient;
  id: string;
  token: () => Promise<string>;
}

async function player(config: SupabaseConfig): Promise<Player> {
  const client = createSupabaseClient(config, createClient, { storage: memoryStorage() });
  const guest = randomGuestId();
  const session = createCloudSession({ client: async () => client, guestId: () => guest, storage: memoryStorage() });
  const user = await session.ready();
  const token = async () => {
    const { data } = await client.auth.getSession();
    const access = data.session?.access_token;
    if (!access) throw new Error('no access token');
    return access;
  };
  return { client, id: user.id, token };
}

async function call(method: string, url: string, token: string | null, body?: unknown): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const headers: Record<string, string> = body === undefined ? {} : { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(url, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, json: (await response.json().catch(() => null)) as Record<string, unknown> | null };
}

const readRows = async (client: SupabaseClient) => client.from('comments').select('id, game_id, author_handle, author_avatar, body, created_at').limit(5);

async function main(): Promise<void> {
  const env = parseEnv(readFileSync(path.join(WEB, '.env.local'), 'utf8')) as Record<string, string | undefined>;
  const config = supabaseConfig({ VITE_SUPABASE_URL: env.VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY, MODE: 'check' });
  if (!config || /^sb_secret_|service_role/i.test(config.key)) {
    fail('configuration', 'apps/web/.env.local needs the Supabase URL and the PUBLISHABLE key');
    return;
  }
  console.log(`Comments live test: ${URL_} with Supabase ${new URL(config.url).hostname} (publishable key, not shown)`);

  // 1. The function is there, and refuses a call without a session.
  try {
    const get = await call('GET', URL_, null);
    if (get.status !== 405 || get.json?.error !== 'method') throw new Error(`GET answered ${get.status} ${JSON.stringify(get.json)}`);
    const none = await call('POST', URL_, null, { game: GAME, body: 'Nice game' });
    const forged = await call('POST', URL_, 'not.a.session', { game: GAME, body: 'Nice game' });
    const del = await call('DELETE', `${URL_}/1`, null);
    const delForged = await call('DELETE', `${URL_}/1`, 'not.a.session');
    if (none.status !== 401 || forged.status !== 401 || del.status !== 401 || delForged.status !== 401) throw new Error(`answered ${none.status}, ${forged.status}, ${del.status}, ${delForged.status}`);
    pass('the function is deployed (GET 405); no token and a token that is not a session are refused (401) on POST and DELETE');
  } catch (error) {
    fail('refuse a call without a session', why(error));
  }

  // 2. Nothing for a request without a session (and first: is the migration applied in this project?).
  const anon = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const probe = await readRows(anon);
  const migrated = !(probe.error && /PGRST205|42P01/.test(probe.error.code ?? ''));
  if (!migrated) fail('the comments migration', 'supabase/migrations/20261123010000_comments.sql is not applied in this Supabase project yet (docs/supabase.md "Applying migrations"); only the function\'s refusals are checked');
  if (migrated) try {
    const rows = await readRows(anon);
    const counts = await anon.rpc('comment_counts', { p_games: [GAME] });
    if (rows.error || (rows.data ?? []).length !== 0) throw new Error(`the table answered ${rows.error?.code ?? `${rows.data?.length} rows`}`);
    if (!counts.error) throw new Error('comment_counts answered a request without a session');
    pass(`a request without a session reads zero comments (no error) and cannot call comment_counts (${counts.error.code})`);
  } catch (error) {
    fail('nothing for a request without a session', why(error));
  }

  let grown: Player;
  let teen: Player;
  let bandless: Player;
  try {
    [grown, teen, bandless] = await Promise.all([player(config), player(config), player(config)]);
    await writeAgeBand(grown.client, grown.id, 'adult');
    await writeAgeBand(teen.client, teen.id, 'teen');
    pass(`three anonymous check players signed in (said 16 or over, a teen, no band: ${grown.id.slice(0, 8)}..., ${teen.id.slice(0, 8)}..., ${bandless.id.slice(0, 8)}...)`);
  } catch (error) {
    fail('sign in the check players', why(error));
    return;
  }
  const players = [
    ['the player who said 16 or over (anonymous)', grown],
    ['the teen', teen],
    ['the player without a band', bandless],
  ] as const;

  if (!migrated) {
    // The function's refusals need no SQL; then clean up.
    try {
      const answers = await Promise.all(players.map(async ([, p]) => call('POST', URL_, await p.token(), { game: GAME, body: 'Nice game' })));
      if (answers.some((a) => a.status !== 403 || a.json?.error !== 'not-allowed')) throw new Error(answers.map((a) => `${a.status} ${String(a.json?.error)}`).join(', '));
      pass('an anonymous player who said 16 or over, a teen and a player without a band are refused (403 not-allowed) before any filter or model call');
    } catch (error) {
      fail('refuse players who are not adult accounts', why(error));
    }
    for (const [, p] of players) {
      await p.client.rpc('delete_my_data');
      await p.client.auth.signOut({ scope: 'local' });
    }
    return;
  }

  // 3. Not an adult ACCOUNT: refused before any filter.
  try {
    const answers = await Promise.all(players.map(async ([, p]) => call('POST', URL_, await p.token(), { game: GAME, body: 'Nice game' })));
    if (answers.some((a) => a.status !== 403 || a.json?.error !== 'not-allowed')) throw new Error(answers.map((a) => `${a.status} ${String(a.json?.error)}`).join(', '));
    pass('an anonymous player who said 16 or over, a teen and a player without a band are refused (403 not-allowed) before any filter or model call');
  } catch (error) {
    fail('refuse players who are not adult accounts', why(error));
  }

  // 4. They read nothing: zero rows, never an error; no counts.
  try {
    for (const [who, p] of players) {
      const rows = await readRows(p.client);
      const counts = await p.client.rpc('comment_counts', { p_games: [GAME] });
      if (rows.error || (rows.data ?? []).length !== 0) throw new Error(`${who}: the table answered ${rows.error?.code ?? `${rows.data?.length} rows`}`);
      if (counts.error || (counts.data as unknown[] | null)?.length !== 0) throw new Error(`${who}: comment_counts answered ${counts.error?.code ?? JSON.stringify(counts.data)}`);
    }
    pass('the three read zero comments (no error) and comment_counts gives them no rows: nothing tells them comments exist');
  } catch (error) {
    fail('nothing for guests and teens', why(error));
  }

  // 5. No client records, closes or deletes a comment itself.
  try {
    const wrong = `wrong-${'x'.repeat(40)}`;
    const codes: string[] = [];
    for (const secret of [null, wrong]) {
      const opened = await grown.client.rpc('open_comment', { p_secret: secret, p_game: GAME, p_body: 'Nice game' });
      const closed = await grown.client.rpc('close_comment', { p_secret: secret, p_id: 1, p_verdict: 'passed', p_body: 'Nice game' });
      const removed = await grown.client.rpc('delete_comment', { p_secret: secret, p_id: 1 });
      codes.push(opened.error?.code ?? 'taken', closed.error?.code ?? 'taken', removed.error?.code ?? 'taken');
    }
    const inserted = await grown.client.from('comments').insert({ game_id: GAME, author: grown.id, body: 'Nice game', status: 'visible', verdict: 'passed' });
    const reported = await grown.client.rpc('report_comment', { p_id: 1 });
    if (codes.some((code) => code !== '42501') || !inserted.error || reported.error?.code !== '42501') throw new Error(`open/close/delete ${codes.join(',')}; insert ${inserted.error?.code ?? 'taken'}; report ${reported.error?.code ?? 'taken'}`);
    pass('open_comment, close_comment and delete_comment refuse a missing or wrong secret (42501); a direct insert is refused; report_comment refuses a player who is not an adult account (42501)');
  } catch (error) {
    fail('a client cannot record a comment', why(error));
  }

  // 6. Clean up: delete_my_data says no comments.
  let cleaned = 0;
  for (const [who, p] of players) {
    try {
      const { data, error } = await p.client.rpc('delete_my_data');
      if (error) throw new Error(error.message);
      if ((data as { comments?: number } | null)?.comments !== 0) throw new Error(`delete_my_data answered ${JSON.stringify(data)}`);
      await p.client.auth.signOut({ scope: 'local' });
      cleaned += 1;
    } catch (error) {
      fail(`clean up ${who}`, why(error));
    }
  }
  if (cleaned === players.length) pass('delete_my_data answers comments: 0; the three check players marked deleted and signed out');
  console.log('NOTE  the happy path (an adult account posts, the filter passes it, the author deletes it) needs a Google account: docs/safety.md "Comments" says how to try it');
}

main()
  .catch((error: unknown) => fail('the check', why(error)))
  .finally(() => {
    console.log(failures === 0 ? 'Comments live test: all PASS' : `Comments live test: ${failures} FAIL`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
