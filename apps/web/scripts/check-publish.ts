// v1.2 step 1's live check: `npm run check:publish` (NOT part of `npm test`). Run by vite-node from the repo
// root against the DEPLOYED web origin (infra/deploy.json; SAP_CHECK_ORIGIN overrides) and the Supabase dev
// project, with only the publishable key of apps/web/.env.local (never printed) and the app's own session
// code.
//
// Publishing for everyone is for signed-in ACCOUNTS, which only a Google sign-in makes (not from here), so
// this proves the refusals and the gates (docs/safety.md "Creator games"):
// - the function is deployed (GET answers 405 in JSON) and refuses no token and a forged one (401);
// - two throwaway anonymous players (one without a band, one who declared 16 or over at Continue with Google)
//   are refused as guests (`{verdict: 'refused', reason: 'account'}`) before any check or model call, and
//   nothing of theirs is published (`my_games` lists nothing);
// - a client cannot open or close a publish itself: `open_publish` and `close_publish` refuse a missing or
//   wrong secret (42501) and a request without a session (42501);
// - nobody but the owner's recorder marks a clip ready: `set_creator_clip` refuses a wrong secret (42501);
// - `creator_games` answers with the media and `published_at` columns (the migration is applied), and
//   `my_games` with `clip_ready`;
// - v1.2 step 6, drawings: a third throwaway player who said 13 to 15 has a drawing (32 by 32, library palette
//   colours only, the pixel tool's PNG) checked through `POST /api/photos/check`: approved, recorded as a drawing in
//   its own `photo_checks` row, stored on the media base; the same drawing with one pixel off the palette is refused
//   (403, before any model runs: a teen may check drawings only); `DELETE /api/photos` removes the stored copy;
// - `delete_my_data` answers `publishes: 0`.
// The happy path (an account publishes, the filter passes it, it goes live in the exploration slot, the clip
// is marked ready) needs a Google account: proven in SQL (supabase/tests/publish.sql) and the unit tests. No
// model call but the drawing's one screening; nothing kept. Each run leaves three anonymous users and their profiles, marked deleted, in the
// dev project. Prints one PASS or FAIL line per check.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DRAWING_PALETTE, PUBLISH_PATH, blankDrawing, drawingRgba, encodeDrawing, pngOf, type DrawingPixels } from '@sap/shared';
import { runner, starterGame } from '@sap/templates';
import { writeAgeBand } from '../src/identity/account';
import { randomGuestId } from '../src/identity/guest';
import { createSupabaseClient, supabaseConfig, type SupabaseConfig } from '../src/supabase/client';
import { createCloudSession } from '../src/supabase/session';
import { PHOTO_CHECK_PATH, PHOTOS_PATH } from '../src/supabase/photosApi';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(WEB, '..', '..');
const DEPLOY = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { web: { origin: string } };
const ORIGIN = process.env.SAP_CHECK_ORIGIN?.replace(/\/+$/, '') || DEPLOY.web.origin;
const URL_ = `${ORIGIN}${PUBLISH_PATH}`;
const WRONG = 'sap-check-' + 'x'.repeat(40);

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

async function call(method: string, token: string | null, body?: unknown): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const headers: Record<string, string> = body === undefined ? {} : { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(URL_, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, json: (await response.json().catch(() => null)) as Record<string, unknown> | null };
}

/** v1.2 step 6: a 32 by 32 drawing as the pixel tool makes it: a ring of one library colour, a dot of another. */
function sampleDrawing(): DrawingPixels {
  const d = blankDrawing(32);
  for (let y = 0; y < 32; y += 1) for (let x = 0; x < 32; x += 1) {
    const r = Math.hypot(x - 15.5, y - 15.5);
    if (r < 12 && r > 8) d.pixels[y * 32 + x] = 2;
    if (r < 3) d.pixels[y * 32 + x] = Math.max(0, DRAWING_PALETTE.length - 4);
  }
  return d;
}

const game = (id: string) => ({ ...(starterGame(runner, { id, creator: 'a guest', title: 'Check Run' }) as unknown as Record<string, unknown>) });

async function main(): Promise<void> {
  const env = parseEnv(readFileSync(path.join(WEB, '.env.local'), 'utf8')) as Record<string, string | undefined>;
  const config = supabaseConfig({ VITE_SUPABASE_URL: env.VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY, MODE: 'check' });
  if (!config || /^sb_secret_|service_role/i.test(config.key)) {
    fail('configuration', 'apps/web/.env.local needs the Supabase URL and the PUBLISHABLE key');
    return;
  }
  console.log(`Publish live test: ${URL_} with Supabase ${new URL(config.url).hostname} (publishable key, not shown)`);

  // 1. The function is there and refuses a call without a session.
  try {
    const get = await call('GET', null);
    if (get.status !== 405 || get.json?.error !== 'method') throw new Error(`GET answered ${get.status} ${JSON.stringify(get.json)}`);
    const none = await call('POST', null, { game: game('sap-check-pub') });
    const forged = await call('POST', 'not.a.session', { game: game('sap-check-pub') });
    if (none.status !== 401 || forged.status !== 401) throw new Error(`answered ${none.status}, ${forged.status}`);
    pass('the function is deployed (GET 405); no token and a token that is not a session are refused (401)');
  } catch (error) {
    fail('refuse a call without a session', why(error));
  }

  // 2. Is the migration in this project? (creator_games with its media, read without a session.)
  const anon = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const probe = await anon.rpc('creator_games', { p_limit: 1 }).select('id, published_at, preview');
  const migrated = !probe.error;
  if (!migrated) fail('the publish migration', `supabase/migrations/20261123020000_publish_loop.sql is not applied in this Supabase project yet (${probe.error?.code ?? 'error'}: creator_games has no media); only the function's refusals are checked`);
  else pass(`creator_games answers with each game's media and published_at (${(probe.data ?? []).length} row read without a session)`);

  const players: Array<{ what: string; player: Player }> = [];
  try {
    const plain = await player(config);
    const adult = await player(config);
    await writeAgeBand(adult.client, adult.id, 'adult');
    players.push({ what: 'an anonymous player', player: plain }, { what: 'an anonymous player who said 16 or over', player: adult });
  } catch (error) {
    fail('make two anonymous players', why(error));
    return;
  }

  // 3. Guests cannot publish for everyone: refused before any check.
  try {
    const answers: string[] = [];
    for (const { player: p } of players) {
      const answer = await call('POST', await p.token(), { game: game(`sap-check-pub-${p.id.slice(0, 8)}`) });
      if (answer.status !== 200 || answer.json?.verdict !== 'refused' || answer.json?.reason !== 'account') throw new Error(`answered ${answer.status} ${JSON.stringify(answer.json)}`);
      answers.push(String(answer.json.reason));
      if (migrated) {
        const mine = await p.client.rpc('my_games').select('id, status, clip_ready');
        if (mine.error || (mine.data ?? []).length !== 0) throw new Error(`my_games answered ${mine.error?.code ?? JSON.stringify(mine.data)}`);
      }
    }
    pass(`${players.map((p) => p.what).join(' and ')} are refused as guests (${answers.join(', ')}) before any check; nothing of theirs is published${migrated ? ' (my_games, with clip_ready, lists nothing)' : ''}`);
  } catch (error) {
    fail('guests cannot publish for everyone', why(error));
  }

  // 4. A client cannot open or close a publish, nor mark a clip ready.
  if (migrated) {
    try {
      const p = players[1]!.player;
      const codes: string[] = [];
      for (const secret of [WRONG, null]) {
        const opened = await p.client.rpc('open_publish', { p_secret: secret, p_game: game('sap-check-pub-x') });
        if (opened.error?.code !== '42501') throw new Error(`open_publish with ${secret ? 'a wrong' : 'no'} secret answered ${opened.error?.code ?? 'ok'}`);
        codes.push(opened.error.code);
      }
      const closed = await p.client.rpc('close_publish', { p_secret: WRONG, p_id: 1, p_verdict: 'passed' });
      if (closed.error?.code !== '42501') throw new Error(`close_publish answered ${closed.error?.code ?? 'ok'}`);
      const nobody = await anon.rpc('open_publish', { p_secret: WRONG, p_game: game('sap-check-pub-x') });
      if (!nobody.error) throw new Error('open_publish answered a request without a session');
      const clip = await anon.rpc('set_creator_clip', { p_secret: WRONG, p_game: 'sap-check-pub-x', p_published_at: new Date().toISOString(), p_clip: {} });
      if (clip.error?.code !== '42501') throw new Error(`set_creator_clip answered ${clip.error?.code ?? 'ok'}`);
      pass(`open_publish and close_publish refuse a wrong or missing secret (${codes.join(', ')}) and a request without a session (${nobody.error.code ?? 'refused'}); set_creator_clip refuses a wrong secret (42501)`);
    } catch (error) {
      fail('a client cannot publish or mark a clip itself', why(error));
    }
  }

  // 6. v1.2 step 6: a player of 13 to 15 has a DRAWING checked (the pixel tool's PNG: palette colours only), and an
  //    off-palette "drawing" is refused before any model runs (a teen may check drawings only).
  let teen: Player | null = null;
  try {
    teen = await player(config);
    await writeAgeBand(teen.client, teen.id, 'teen');
    players.push({ what: 'an anonymous player who said 13 to 15', player: teen });
  } catch (error) {
    fail('make a teen player', why(error));
  }
  if (teen) {
    const env = parseEnv(readFileSync(path.join(WEB, '.env.local'), 'utf8')) as Record<string, string | undefined>;
    const mediaBase = env.VITE_MEDIA_BASE?.trim().replace(/\/+$/, '') ?? '';
    const drawing = encodeDrawing(sampleDrawing());
    const send = async (bytes: Uint8Array) => {
      const response = await fetch(`${ORIGIN}${PHOTO_CHECK_PATH}`, { method: 'POST', headers: { authorization: `Bearer ${await teen!.token()}`, 'content-type': 'image/png' }, body: bytes as Uint8Array<ArrayBuffer> });
      return { status: response.status, json: (await response.json().catch(() => null)) as Record<string, unknown> | null };
    };
    let key = '';
    try {
      const started = Date.now();
      const answer = await send(drawing);
      key = typeof answer.json?.key === 'string' ? answer.json.key : '';
      if (answer.status !== 200 || answer.json?.verdict !== 'approved' || answer.json?.drawing !== true || !key.startsWith(`photos/${teen.id}/`) || !key.endsWith('.png')) throw new Error(`answered ${answer.status} ${JSON.stringify(answer.json)}`);
      const { data: rows, error } = await teen.client.from('photo_checks').select('key, verdict, drawing');
      const row = (rows ?? []).find((r: { key?: string }) => r.key === key) as { verdict?: string; drawing?: boolean } | undefined;
      if (error || row?.verdict !== 'approved' || row.drawing !== true) throw new Error(`photo_checks answered ${error?.code ?? JSON.stringify(rows)}`);
      const stored = mediaBase ? await fetch(`${mediaBase}/${key}`) : null;
      if (stored && (stored.status !== 200 || stored.headers.get('content-type') !== 'image/png')) throw new Error(`the stored copy answered ${stored.status} ${stored.headers.get('content-type')}`);
      pass(`a teen's drawing (32 by 32, library palette colours only) is checked and approved in ${((Date.now() - started) / 1000).toFixed(1)} s, recorded as a drawing, stored at photos/<user>/<sha256>.png${stored ? ' (200, image/png on the media base)' : ''}`);
    } catch (error) {
      fail('a teen has a drawing checked', why(error));
    }
    try {
      // The same drawing with one pixel a colour off the palette: no longer a drawing, so a teen may not check it.
      const off = sampleDrawing();
      const rgba = drawingRgba(off);
      rgba[(16 * off.width + 6) * 4] = ((rgba[(16 * off.width + 6) * 4] ?? 0) + 7) & 255;
      const raw = new Uint8Array((off.width * 4 + 1) * off.height);
      for (let y = 0; y < off.height; y += 1) raw.set(rgba.subarray(y * off.width * 4, (y + 1) * off.width * 4), y * (off.width * 4 + 1) + 1);
      const fake = pngOf({ width: off.width, height: off.height, colourType: 6 }, raw);
      const answer = await send(fake);
      if (answer.status !== 403 || answer.json?.error !== 'not-allowed') throw new Error(`answered ${answer.status} ${JSON.stringify(answer.json)}`);
      pass('an off-palette "drawing" (one pixel a colour the library lacks) is refused to a teen (403 not-allowed) before any model runs');
    } catch (error) {
      fail('refuse an off-palette drawing', why(error));
    }
    if (key) {
      try {
        const response = await fetch(`${ORIGIN}${PHOTOS_PATH}`, { method: 'DELETE', headers: { authorization: `Bearer ${await teen.token()}` } });
        const answer = (await response.json().catch(() => null)) as { deleted?: number } | null;
        if (response.status !== 200 || answer?.deleted !== 1) throw new Error(`${response.status} ${JSON.stringify(answer)}`);
        pass('DELETE /api/photos removes the teen’s stored drawing');
      } catch (error) {
        fail('delete the stored drawing', why(error));
      }
    }
  }

  // 5. Delete my data says how many publish attempts it took (none).
  try {
    const answers: unknown[] = [];
    for (const { player: p } of players) {
      const { data, error } = await p.client.rpc('delete_my_data');
      if (error) throw new Error(error.message);
      answers.push((data as { publishes?: unknown } | null)?.publishes);
    }
    if (migrated && answers.some((n) => n !== 0)) throw new Error(`publishes ${JSON.stringify(answers)}`);
    pass(`delete_my_data on all ${players.length} players${migrated ? ': publishes 0' : ''}`);
  } catch (error) {
    fail('delete_my_data', why(error));
  }
}

await main().catch((error: unknown) => fail('the check', why(error)));
console.log(failures ? `${failures} check(s) failed` : 'Every check passed.');
if (failures) process.exitCode = 1;
