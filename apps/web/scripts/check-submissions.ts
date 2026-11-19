// Step 41's live check: `npm run check:submissions` (NOT part of `npm test`). Run by vite-node from the repo
// root against the DEPLOYED web origin (infra/deploy.json; SAP_CHECK_ORIGIN overrides) and the Supabase dev
// project, with only the publishable key of apps/web/.env.local (never printed) and the app's own session
// and client code, plus the OWNER's side from the root .env.local (the review secret and the R2 key, never
// printed): what the owner's CLI uses.
//
// Uploading needs a signed-in Google account of 16 and over, which no check can make here (no Google
// login), so the happy path (a zip lands in review, the owner reports, rejects, publishes) is proven in SQL
// (supabase/tests/submissions.sql) and by the function's unit tests; live, this proves every refusal and
// the read paths:
// - the function: no token and a token that is not a session are refused (401) on GET and POST; a player
//   without a band, a teen and an anonymous player who declared 16 and over are refused (403) with a small
//   valid zip, and nothing lands in the bucket under their prefix;
// - SQL through the API: open_submission without the service secret (42501), the table unreadable, the
//   owner's review_submissions with a wrong secret (42501);
// - one list (GET /api/submissions): empty, then the player's creator game sent through the app's games
//   sync shows as a creator game in review, then it is withdrawn and the list is empty again;
// - the owner: review_submissions answers the owner's review secret (the CLI's client), and the owner's R2
//   key lists submissions/ and downloads an object (a library file, compared with its public copy);
// - DELETE /api/submissions answers for the player (0 deleted); delete_my_data reports `submissions: 0`.
// Each run leaves three anonymous users and their profiles, marked deleted, in the dev project. Prints one
// PASS or FAIL line per check.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { runner, starterGame } from '@sap/templates';
import { storedZip } from '@sap/shared';
import { createR2Client, readR2Env } from '@sap/catalog-form/r2';
import { createReviewApi } from '@sap/submissions';
import { createSubmissionsApi, type SubmissionForm } from '../src/create/submissions';
import { writeAgeBand } from '../src/identity/account';
import { randomGuestId } from '../src/identity/guest';
import { randomToken } from '../src/events/track';
import { createSupabaseClient, supabaseConfig, type SupabaseConfig } from '../src/supabase/client';
import { createSupabaseGamesSync } from '../src/supabase/gamesSync';
import { createCloudSession } from '../src/supabase/session';
import { SUBMISSIONS_PATH } from '../src/supabase/submissionsApi';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(WEB, '..', '..');
const DEPLOY = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { web: { origin: string }; r2: { bucket: string } };
const ORIGIN = process.env.SAP_CHECK_ORIGIN?.replace(/\/+$/, '') || DEPLOY.web.origin;
const URL_ = `${ORIGIN}${SUBMISSIONS_PATH}`;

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
  ready: () => ReturnType<ReturnType<typeof createCloudSession>['ready']>;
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
  return { client, id: user.id, token, ready: () => session.ready() };
}

const BUILD = storedZip([
  ['index.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Check build</title></head><body><script src="sap-sdk.js"></script><script src="game.js"></script></body></html>'],
  ['game.js', 'SAP.ready({ needsVerticalInput: false });'],
]);
const form = (): SubmissionForm => ({ title: 'Submission check', moods: ['chill'], length: 'short', category: 'timing', note: 'npm run check:submissions', rights: true, rules: true, file: new File([BUILD as Uint8Array<ArrayBuffer>], 'check.zip', { type: 'application/zip' }) });

async function raw(method: string, token: string | null, body?: FormData): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const response = await fetch(URL_, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(body ? { body } : {}) });
  return { status: response.status, json: (await response.json().catch(() => null)) as Record<string, unknown> | null };
}

async function main(): Promise<void> {
  const env = parseEnv(readFileSync(path.join(WEB, '.env.local'), 'utf8')) as Record<string, string | undefined>;
  const config = supabaseConfig({ VITE_SUPABASE_URL: env.VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY, MODE: 'check' });
  if (!config || /^sb_secret_|service_role/i.test(config.key)) {
    fail('configuration', 'apps/web/.env.local needs the Supabase URL and the PUBLISHABLE key');
    return;
  }
  console.log(`Submissions live test: ${URL_} with Supabase ${new URL(config.url).hostname} (publishable key, not shown)`);
  const r2 = readR2Env(path.join(ROOT, '.env.local'), DEPLOY.r2.bucket);
  const bucket = r2.ok ? createR2Client(r2.env) : null;

  // 1. No session.
  try {
    const answers = [await raw('GET', null), await raw('GET', 'not.a.session'), await raw('POST', null, new FormData()), await raw('POST', 'not.a.session', new FormData())];
    if (answers.some((a) => a.status !== 401 || a.json?.error !== 'session')) throw new Error(`answered ${answers.map((a) => a.status).join(', ')}`);
    pass('no token and a token that is not a session are refused on GET and POST (401 session)');
  } catch (error) {
    fail('refuse a call without a session', why(error));
  }

  let none: Player;
  let teen: Player;
  let adult: Player;
  try {
    [none, teen, adult] = await Promise.all([player(config), player(config), player(config)]);
    await writeAgeBand(teen.client, teen.id, 'teen');
    await writeAgeBand(adult.client, adult.id, 'adult');
    pass(`three anonymous check players signed in, one without a band, a teen and one who said 16 and over (${adult.id.slice(0, 8)}...)`);
  } catch (error) {
    fail('sign in the check players', why(error));
    return;
  }

  // 2. Only an account of 16 and over uploads: each is refused with a small valid zip, nothing stored.
  try {
    const answers: string[] = [];
    for (const [who, p] of [['no band', none], ['a teen', teen], ['an anonymous adult', adult]] as const) {
      const result = await createSubmissionsApi({ token: () => p.token(), fetch: (input, init) => fetch(new URL(String(input), ORIGIN).href, init) }).send(form());
      if (result.outcome !== 'refused' || result.reason !== 'not-allowed') throw new Error(`${who}: ${JSON.stringify(result)}`);
      answers.push(`${who} 403`);
    }
    if (bucket) {
      for (const p of [none, teen, adult]) {
        const stored = await bucket.list(`submissions/${p.id}/`);
        if (stored.count !== 0) throw new Error(`${stored.count} objects under submissions/${p.id.slice(0, 8)}.../`);
      }
    }
    pass(`uploads are for signed-in accounts of 16 and over: ${answers.join(', ')} (not-allowed) through the app's own client, a valid zip each${bucket ? '; nothing under their submissions/ prefix in the bucket' : ''}`);
  } catch (error) {
    fail('refuse players who may not upload', why(error));
  }

  // 3. SQL through the API: no secret, no table, no owner's list.
  try {
    const sha = 'e'.repeat(64);
    const open = await adult.client.rpc('open_submission', { p_secret: `guess-${randomToken(40)}`, p_build: { sha256: sha, bytes: 100, files: 1, entry: 'index.html', title: 'x', moods: ['chill'], length: 'short', category: 'timing', rights: true, rules: true } });
    const read = await adult.client.from('submissions').select('id');
    const owner = await adult.client.rpc('review_submissions', { p_secret: `guess-${randomToken(40)}` });
    if (open.error?.code !== '42501' || !read.error || owner.error?.code !== '42501') throw new Error(`open_submission: ${open.error?.code ?? 'taken'}; table: ${read.error?.code ?? 'read'}; review_submissions: ${owner.error?.code ?? 'answered'}`);
    pass(`a client cannot open a submission without the service secret (42501), read the table (${read.error.code ?? 'refused'}) or the owner's list with a wrong secret (42501)`);
  } catch (error) {
    fail('submissions are the function’s and the owner’s alone', why(error));
  }

  // 4. One list: a creator game shows up beside the builds, then goes.
  const api = createSubmissionsApi({ token: () => adult.token(), fetch: (input, init) => fetch(new URL(String(input), ORIGIN).href, init) });
  const sync = createSupabaseGamesSync({ client: async () => adult.client, ready: adult.ready });
  const id = `check-${randomToken(10).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
  try {
    const empty = await api.list();
    const answer = await sync.submit(starterGame(runner, { id, creator: 'x', title: 'Submissions check' }) as unknown as Record<string, unknown>);
    const listed = await api.list();
    const row = listed.find((item) => item.id === id);
    if (empty.length !== 0 || !answer.ok || listed.length !== 1 || row?.kind !== 'game' || row.status !== 'review') throw new Error(`before ${JSON.stringify(empty)}, after ${JSON.stringify(listed)}`);
    if (!(await sync.withdraw(id)) || (await api.list()).length !== 0) throw new Error('the withdrawn game is still listed');
    pass('GET /api/submissions lists the player’s creator game (kind game, in review) beside its builds through the app’s own client; withdrawn, the list is empty again');
  } catch (error) {
    await sync.withdraw(id).catch(() => false);
    fail('one list for builds and creator games', why(error));
  }

  // 5. The owner's side (the CLI's): the review secret, and the R2 key reading the bucket.
  const rootEnv = parseEnv(readFileSync(path.join(ROOT, '.env.local'), 'utf8')) as Record<string, string | undefined>;
  const secret = rootEnv.SAP_REVIEW_SECRET?.trim();
  try {
    if (!secret) throw new Error('the root .env.local has no SAP_REVIEW_SECRET (npm run submissions:secret)');
    const rows = await createReviewApi({ url: config.url, key: config.key, secret }).list();
    pass(`the owner's review_submissions answers the review secret through the publishable key (${rows.length} build${rows.length === 1 ? '' : 's'} on the server)`);
  } catch (error) {
    fail('the owner’s list', why(error));
  }
  try {
    if (!bucket || !r2.ok) throw new Error(r2.ok ? 'no bucket' : r2.problem);
    const listed = await bucket.list('submissions/');
    const media = JSON.parse(readFileSync(path.join(WEB, 'public', 'catalog', 'media.json'), 'utf8')) as { objects: Record<string, string> };
    const key = Object.values(media.objects).find((k) => k.startsWith('library/') && k.endsWith('.svg'));
    if (!key) throw new Error('no library object in media.json');
    const got = await bucket.get(key);
    const base = env.VITE_MEDIA_BASE?.trim().replace(/\/+$/, '');
    const publicCopy = base ? new Uint8Array(await (await fetch(`${base}/${key}`)).arrayBuffer()) : null;
    if (!got || (publicCopy && Buffer.compare(Buffer.from(got), Buffer.from(publicCopy)) !== 0)) throw new Error(`GET ${key}: ${got ? `${got.length} bytes, not the public copy` : 'missing'}`);
    pass(`the owner's R2 key lists submissions/ (${listed.count} zip${listed.count === 1 ? '' : 's'}) and downloads an object signed (${key.split('/').slice(0, 3).join('/')}..., the same bytes as its public copy): what submissions:pull does`);
  } catch (error) {
    fail('the owner’s download path', why(error));
  }

  // 6. Clean up: DELETE answers for the player; delete_my_data reports the submissions.
  try {
    const deleted = await raw('DELETE', await adult.token());
    if (deleted.status !== 200 || deleted.json?.deleted !== 0) throw new Error(`DELETE answered ${deleted.status} ${JSON.stringify(deleted.json)}`);
    const counts: unknown[] = [];
    for (const p of [none, teen, adult]) {
      const { data, error } = await p.client.rpc('delete_my_data');
      if (error) throw new Error(error.message);
      counts.push((data as { submissions?: number } | null)?.submissions);
      await p.client.auth.signOut({ scope: 'local' });
    }
    if (counts.some((n) => n !== 0)) throw new Error(`delete_my_data answered submissions ${JSON.stringify(counts)}`);
    pass('DELETE /api/submissions answers the player (0 zips); delete_my_data reports submissions 0; the three check players marked deleted and signed out');
  } catch (error) {
    fail('clean up', why(error));
  }
}

main()
  .catch((error: unknown) => fail('the check', why(error)))
  .finally(() => {
    console.log(failures === 0 ? 'Submissions live test: all PASS' : `Submissions live test: ${failures} FAIL`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
