// Step 37's live check: `npm run check:photos` (NOT part of `npm test`). Run by vite-node from the repo
// root against the DEPLOYED web origin (infra/deploy.json) and the Supabase dev project, with only the
// publishable key of apps/web/.env.local (never printed) and the app's own session code.
//
// Two throwaway anonymous players (no Google login here; docs/safety.md "Pictures are checked"):
// - refusals: no token, a token that is not a session, a player without a band, a teen (each 401 or 403,
//   before any model call); for the adult: over 200 KB (413) and not a PNG or WebP (415);
// - the path end to end for the player who declared 16 or over (an anonymous session with an adult band,
//   which the server function accepts; the editor offers the tool to accounts only): the e2e fixture
//   picture (a plain drawn ring, safe) through the app's own client (`create/photoCheck.ts`) is approved
//   with its key `photos/<user>/<sha256>.png`, the copy in the R2 bucket answers on the media base (200,
//   image/png, immutable, the same bytes), the player reads its one approved screening, the same bytes
//   again are approved without a second screening, a client cannot call record_photo_check without the
//   secret (42501) nor write photo_checks, submit_game takes a game naming the picture and refuses another
//   player's key, then DELETE /api/photos removes the stored copy and delete_my_data the rows.
// One model call per run (Workers AI, the owner's free allowance). Each run leaves two anonymous users and
// their profiles, marked deleted, in the dev project. Prints one PASS or FAIL line per check.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { runner, starterGame } from '@sap/templates';
import { createPhotoCheck } from '../src/create/photoCheck';
import { writeAgeBand } from '../src/identity/account';
import { randomGuestId } from '../src/identity/guest';
import { randomToken } from '../src/events/track';
import { createSupabaseClient, supabaseConfig, type SupabaseConfig } from '../src/supabase/client';
import { createSupabaseGamesSync } from '../src/supabase/gamesSync';
import { PHOTO_CHECK_PATH, PHOTOS_PATH } from '../src/supabase/photosApi';
import { createCloudSession } from '../src/supabase/session';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(WEB, '..', '..');
const DEPLOY = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { web: { origin: string } };
const FIXTURE = path.join(ROOT, 'tests', 'e2e', 'fixtures', 'photo.png');
const CHECK_URL = `${DEPLOYED()}${PHOTO_CHECK_PATH}`;

function DEPLOYED(): string {
  return process.env.SAP_CHECK_ORIGIN?.replace(/\/+$/, '') || DEPLOY.web.origin;
}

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

async function post(body: Uint8Array, headers: Record<string, string>): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const response = await fetch(CHECK_URL, { method: 'POST', headers, body: body as Uint8Array<ArrayBuffer> });
  return { status: response.status, json: (await response.json().catch(() => null)) as Record<string, unknown> | null };
}

async function main(): Promise<void> {
  const env = parseEnv(readFileSync(path.join(WEB, '.env.local'), 'utf8')) as Record<string, string | undefined>;
  const config = supabaseConfig({ VITE_SUPABASE_URL: env.VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY, MODE: 'check' });
  if (!config || /^sb_secret_|service_role/i.test(config.key)) {
    fail('configuration', 'apps/web/.env.local needs the Supabase URL and the PUBLISHABLE key');
    return;
  }
  const mediaBase = env.VITE_MEDIA_BASE?.trim().replace(/\/+$/, '') ?? '';
  console.log(`Photo check live test: ${CHECK_URL} with Supabase ${new URL(config.url).hostname} (publishable key, not shown)`);
  const picture = new Uint8Array(readFileSync(FIXTURE));
  const png = { 'content-type': 'image/png' };

  // 1. Refusals before anything else happens.
  try {
    const none = await post(picture, png);
    const forged = await post(picture, { ...png, authorization: 'Bearer not.a.session' });
    if (none.status !== 401 || forged.status !== 401) throw new Error(`answered ${none.status} and ${forged.status}`);
    pass('no token and a token that is not a session are refused (401, 401)');
  } catch (error) {
    fail('refuse a call without a session', why(error));
  }

  let adult: Player;
  let teen: Player;
  try {
    [adult, teen] = await Promise.all([player(config), player(config)]);
    pass(`two anonymous check players signed in (${adult.id.slice(0, 8)}..., ${teen.id.slice(0, 8)}...)`);
  } catch (error) {
    fail('sign in the check players', why(error));
    return;
  }

  try {
    const noBand = await post(picture, { ...png, authorization: `Bearer ${await adult.token()}` });
    await writeAgeBand(teen.client, teen.id, 'teen');
    const young = await post(picture, { ...png, authorization: `Bearer ${await teen.token()}` });
    if (noBand.status !== 403 || young.status !== 403 || young.json?.error !== 'not-allowed') throw new Error(`answered ${noBand.status} and ${young.status}`);
    pass('a player without an age band and a teen are refused (403 not-allowed): own pictures are for 16 and over');
  } catch (error) {
    fail('refuse players under 16 or of unknown age', why(error));
  }

  try {
    await writeAgeBand(adult.client, adult.id, 'adult');
    const auth = { authorization: `Bearer ${await adult.token()}` };
    const big = await post(new Uint8Array(205 * 1024).fill(1), { ...png, ...auth });
    const svg = await post(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), { 'content-type': 'image/png', ...auth });
    const mislabelled = await post(picture, { 'content-type': 'image/webp', ...auth });
    if (big.status !== 413 || svg.status !== 415 || mislabelled.status !== 415) throw new Error(`answered ${big.status}, ${svg.status}, ${mislabelled.status}`);
    pass('for an adult: over 200 KB is 413, an SVG and a PNG called WebP are 415');
  } catch (error) {
    fail('refuse what is not a small PNG or WebP', why(error));
  }

  // 2. The path end to end, through the app's own client.
  const check = createPhotoCheck({ token: () => adult.token(), fetch: (input, init) => fetch(new URL(String(input), DEPLOYED()).href, init), timeoutMs: 60_000 });
  const data = `data:image/png;base64,${Buffer.from(picture).toString('base64')}`;
  let key = '';
  try {
    const started = Date.now();
    const result = await check({ type: 'image/png', data });
    if (result.verdict !== 'approved') throw new Error(`the safe test picture was ${result.verdict === 'unavailable' ? `not checked (${result.why})` : 'refused'}`);
    key = result.key;
    if (!key.startsWith(`photos/${adult.id}/`) || !key.endsWith('.png')) throw new Error(`the key is ${key}`);
    pass(`the safe test picture (the e2e fixture) is approved through the app's client in ${((Date.now() - started) / 1000).toFixed(1)} s, keyed photos/<user>/<sha256>.png (its hash checked by the client)`);
  } catch (error) {
    fail('approve a safe picture', why(error));
  }

  if (key && mediaBase) {
    try {
      const response = await fetch(`${mediaBase}/${key}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (response.status !== 200 || response.headers.get('content-type') !== 'image/png' || !/immutable/.test(response.headers.get('cache-control') ?? '') || Buffer.compare(Buffer.from(bytes), Buffer.from(picture)) !== 0) {
        throw new Error(`${response.status} ${response.headers.get('content-type')} ${response.headers.get('cache-control')} ${bytes.length} bytes`);
      }
      pass('its copy in the R2 bucket answers on the media base: 200, image/png, immutable, the same bytes');
    } catch (error) {
      fail('the stored copy', why(error));
    }
  }

  try {
    const { data: rows, error } = await adult.client.from('photo_checks').select('key, verdict, categories, model');
    if (error) throw new Error(error.message);
    const own = (rows ?? []) as Array<{ key: string; verdict: string; categories: string[]; model: string }>;
    if (own.length !== 1 || own[0]?.key !== key || own[0].verdict !== 'approved' || own[0].categories.length !== 0) throw new Error(`reads ${JSON.stringify(own)}`);
    const again = await check({ type: 'image/png', data });
    const after = await adult.client.from('photo_checks').select('id');
    if (again.verdict !== 'approved' || (again.verdict === 'approved' && again.key !== key) || (after.data ?? []).length !== 1) throw new Error(`the second time: ${JSON.stringify(again)}, ${(after.data ?? []).length} rows`);
    const theirs = await teen.client.from('photo_checks').select('id');
    if ((theirs.data ?? []).length !== 0) throw new Error('another player reads the screening');
    pass(`the player reads its one approved screening (model ${own[0].model}); the same bytes again are approved without a second screening; another player reads none`);
  } catch (error) {
    fail('the recorded screening', why(error));
  }

  try {
    const sha = 'a'.repeat(64);
    const forged = await adult.client.rpc('record_photo_check', { p_secret: `guess-${randomToken(40)}`, p_sha256: sha, p_type: 'image/png', p_verdict: 'approved' });
    const written = await adult.client.from('photo_checks').insert({ user_id: adult.id, key: `photos/${adult.id}/${sha}.png`, sha256: sha, verdict: 'approved' });
    if (forged.error?.code !== '42501' || !written.error) throw new Error(`record_photo_check: ${forged.error?.code ?? 'taken'}; insert: ${written.error?.code ?? 'taken'}`);
    pass(`a client cannot record a verdict: record_photo_check without the secret is refused (42501), photo_checks takes no insert (${written.error.code ?? 'refused'})`);
  } catch (error) {
    fail('verdicts are the function’s alone', why(error));
  }

  if (key) {
    const sync = createSupabaseGamesSync({ client: async () => adult.client, ready: adult.ready });
    const id = `check-${randomToken(10).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
    const game = starterGame(runner, { id, creator: 'x', title: 'Picture check' }) as unknown as Record<string, unknown>;
    try {
      const answer = await sync.submit({ ...game, assets: { ...(game.assets as Record<string, string>), runner: key } });
      const other = `photos/${teen.id}/${key.split('/')[2] ?? ''}`;
      const foreign = await adult.client.rpc('submit_game', { p_game: { ...game, id: `${id}-o`, assets: { ...(game.assets as Record<string, string>), runner: other } } });
      await sync.withdraw(id);
      if (!answer.ok || answer.state !== 'review' || foreign.error?.code !== '22023') throw new Error(`own: ${JSON.stringify(answer)}; another player's key: ${foreign.error?.code ?? 'taken'}`);
      pass('submit_game takes a game naming the approved picture (review, then withdrawn) and refuses another player’s key (22023)');
    } catch (error) {
      fail('submit a game with a checked picture', why(error));
    }

    try {
      const response = await fetch(`${DEPLOYED()}${PHOTOS_PATH}`, { method: 'DELETE', headers: { authorization: `Bearer ${await adult.token()}` } });
      const answer = (await response.json().catch(() => null)) as { deleted?: number } | null;
      const gone = mediaBase ? (await fetch(`${mediaBase}/${key}`)).status : 404;
      if (response.status !== 200 || answer?.deleted !== 1 || gone !== 404) throw new Error(`${response.status} ${JSON.stringify(answer)}, then the copy answers ${gone}`);
      pass('DELETE /api/photos removes the player’s stored copy (1 deleted, then 404 on the media base)');
    } catch (error) {
      fail('delete the stored pictures', why(error));
    }
  }

  for (const [who, p, photos] of [['adult', adult, 1], ['teen', teen, 0]] as const) {
    try {
      const { data: counts, error } = await p.client.rpc('delete_my_data');
      if (error) throw new Error(error.message);
      const photoRows = (counts as { photos?: number } | null)?.photos;
      if (who === 'adult' && key && photoRows !== photos) throw new Error(`delete_my_data answered ${JSON.stringify(counts)}`);
      await p.client.auth.signOut({ scope: 'local' });
      if (who === 'adult') pass(`delete_my_data takes the screenings (${photoRows ?? 0}); both check players marked deleted and signed out`);
    } catch (error) {
      fail(`clean up the ${who} check player`, why(error));
    }
  }
}

main()
  .catch((error: unknown) => fail('the check', why(error)))
  .finally(() => {
    console.log(failures === 0 ? 'Photo check live test: all PASS' : `Photo check live test: ${failures} FAIL`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
