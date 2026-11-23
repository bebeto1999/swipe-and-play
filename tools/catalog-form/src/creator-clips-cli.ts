import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from '@playwright/test';
import { CLIP_FPS, DEV_ORIGINS, mediaBaseOf } from '@sap/shared';
import type { GameEntry } from '@sap/templates';
import ffmpegStatic from 'ffmpeg-static';
import { recordGame } from './clips/record';
import { afterAttempt, clipOf, clipsDue, parseCreatorClipRows, picturesOf, takePaths, type ClipFailure, type CreatorClipRow } from './creator-clips/plan';
import { CLIP_SECONDS } from './definitions';
import { sha256Hex, type MediaFile } from './media/plan';
import { createR2Client, parseEnvFile, readR2Env, type R2Client } from './media/r2';

// `npm run clips:watch [-- --once] [-- --every <minutes>] [-- --limit <n>]` (v1.2 step 1, `crpub01`): the
// owner's recorder for creator games, run on the owner's PC during the beta (docs/deploy.md "Creator clips").
// A creator game goes live poster first; every few minutes (3 by default) this asks Supabase for the
// published creator games (`public.creator_games`, the publishable key), records each one without a clip
// with the catalog's recorder (clips/record.ts: the web DEV server's `/?record=<id>` with the game seeded by
// init script, Playwright's headless shell on a fake clock, real play, the liveliest 7 s window, MP4 + WebM
// under the budget, the still), puts the files in the R2 bucket under creator/<game id>/ (content-hashed keys,
// HEAD first, never overwritten) with the ROOT .env.local key, and marks the clip ready with
// `public.set_creator_clip` and the owner's review secret (SAP_REVIEW_SECRET in the root .env.local). Nothing
// is printed of either file's values. Idempotent and safe to stop (Ctrl+C) and start again: a game with a
// clip is never recorded again, a game published again meanwhile is refused as stale and recorded at the next
// pass, a failure backs off (10 minutes, doubling). The dev servers are reused when they run, else started here
// and stopped on exit. `--once` runs one pass and exits (exit 1 when a game failed).

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WEB = process.env.SAP_WEB_ORIGIN ?? DEV_ORIGINS.web;
const GAMES = process.env.SAP_GAMES_ORIGIN ?? DEV_ORIGINS.games;
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const TAKE_SECONDS = 20;
const deploy = JSON.parse(readFileSync(join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { r2: { bucket: string } };

const args = process.argv.slice(2).filter((a) => a !== '--');
const once = args.includes('--once');
const valueOf = (name: string): number | null => {
  const at = args.indexOf(name);
  return at >= 0 ? Number(args[at + 1]) : null;
};
const everyMinutes = valueOf('--every') ?? 3;
const limit = valueOf('--limit') ?? 3;

const stamp = () => new Date().toISOString().slice(11, 19);
const log = (line: string) => console.log(`${stamp()} clips:watch ${line}`);
function fail(message: string): never {
  console.error(`clips:watch: ${message}`);
  process.exit(2);
}

if (!Number.isFinite(everyMinutes) || everyMinutes < 1) fail('--every wants a number of minutes, at least 1');
if (!Number.isFinite(limit) || limit < 1) fail('--limit wants a number of games, at least 1');

// The keys, never printed: the R2 key and the review secret from the ROOT .env.local, the Supabase URL,
// publishable key and media base from apps/web/.env.local.
const rootEnvFile = join(ROOT, '.env.local');
const r2 = readR2Env(rootEnvFile, deploy.r2.bucket);
if (!r2.ok) fail(r2.problem);
const reviewSecret = parseEnvFile(readFileSync(rootEnvFile, 'utf8')).SAP_REVIEW_SECRET?.trim() ?? '';
if (reviewSecret.length < 32) fail('the root .env.local lacks SAP_REVIEW_SECRET (npm run submissions:secret makes it)');
const webEnvFile = join(ROOT, 'apps', 'web', '.env.local');
if (!existsSync(webEnvFile)) fail('apps/web/.env.local is missing (the Supabase URL and publishable key)');
const webEnv = parseEnvFile(readFileSync(webEnvFile, 'utf8'));
const supabaseUrl = webEnv.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
const publishableKey = webEnv.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
if (!supabaseUrl || !publishableKey) fail('apps/web/.env.local needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY');
if (/^sb_secret_|service_role/i.test(publishableKey)) fail('apps/web/.env.local holds a secret key where the publishable one belongs');
const media = mediaBaseOf(webEnv.VITE_MEDIA_BASE);
const ffmpeg = process.env.FFMPEG_PATH ?? ffmpegStatic;
if (!ffmpeg || !existsSync(ffmpeg)) fail('no ffmpeg: `npm install` fetches ffmpeg-static (a devDependency), or set FFMPEG_PATH');
const bucket: R2Client = createR2Client(r2.env);

async function rpc(fn: string, body: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: publishableKey, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  const answer = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const code = (answer as { code?: unknown } | null)?.code;
    throw new Error(`${fn} answered ${response.status}${typeof code === 'string' ? ` ${code}` : ''}${response.status === 404 ? ' (is supabase/migrations/20261123020000_publish_loop.sql applied?)' : ''}`);
  }
  return answer;
}

// The dev servers: reuse the ones running, start the rest (stopped on exit).
const children: ChildProcess[] = [];
async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}
async function ensureServer(url: string, workspace: string): Promise<void> {
  if (await answers(url)) return;
  log(`starting ${workspace} on ${url}`);
  children.push(spawn(`${NPM} run dev -w ${workspace}`, { cwd: ROOT, stdio: 'ignore', shell: true }));
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    if (await answers(url)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  fail(`${workspace} did not answer on ${url}`);
}
function stopServers(): void {
  for (const child of children) {
    if (child.exitCode !== null || child.pid === undefined) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
}

/** A checked picture's bytes from the bucket's public address, as the data URL the record page hands the game. */
async function pictureData(key: string): Promise<string> {
  if (!media) throw new Error(`${key}: VITE_MEDIA_BASE is not set in apps/web/.env.local`);
  const response = await fetch(`${media.base}/${key}`, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${key}: the bucket answered ${response.status}`);
  const type = key.endsWith('.png') ? 'image/png' : 'image/webp';
  return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`;
}

/** Puts one recorded file in the bucket under its content key (HEAD first; a key holding other bytes stops). */
async function upload(file: string, key: string, type: string, role: MediaFile['role']): Promise<void> {
  const body = new Uint8Array(readFileSync(file));
  const sha256 = sha256Hex(body);
  const found = await bucket.head(key);
  if (found.present) {
    if (found.sha256 && found.sha256 !== sha256) throw new Error(`${key} holds other bytes in the bucket (nothing overwritten)`);
    return;
  }
  await bucket.put({ path: `/${key}`, role, file, bytes: body.length, sha256, type, key }, body);
}

async function recordOne(browser: Browser, row: CreatorClipRow, workRoot: string): Promise<void> {
  const photos: Record<string, string> = {};
  for (const key of picturesOf(row.definition)) photos[key] = await pictureData(key);
  const paths = takePaths(row.id);
  const outDir = join(workRoot, 'out');
  const entry = { id: row.id, preview: { clip: paths.webm, clips: [paths.mp4, paths.webm], still: paths.still, seconds: CLIP_SECONDS } } as unknown as GameEntry;
  const seed = { id: row.id, template: row.template, title: row.title, game: row.definition, photos };
  await recordGame(browser, entry, {
    web: WEB,
    catalogDir: outDir,
    workDir: join(workRoot, 'frames'),
    ffmpeg: ffmpeg as string,
    takeSeconds: TAKE_SECONDS,
    fps: CLIP_FPS,
    log,
    pageUrl: () => `${WEB}/?record=${encodeURIComponent(row.id)}`,
    setup: async (context) => {
      await context.addInitScript((given) => {
        (window as unknown as { __sapRecordGame?: unknown }).__sapRecordGame = given;
      }, seed);
    },
  });
  const file = (path: string) => join(outDir, path);
  const sha = { mp4: sha256Hex(readFileSync(file(paths.mp4))), webm: sha256Hex(readFileSync(file(paths.webm))), still: sha256Hex(readFileSync(file(paths.still))) };
  const clip = clipOf(row.id, sha);
  await upload(file(paths.mp4), clip.clips[0], 'video/mp4', 'clip');
  await upload(file(paths.webm), clip.clips[1], 'video/webm', 'clip');
  await upload(file(paths.still), clip.still, 'image/webp', 'still');
  const marked = (await rpc('set_creator_clip', { p_secret: reviewSecret, p_game: row.id, p_published_at: row.publishedAt, p_clip: clip })) as { stale?: unknown } | null;
  if (marked?.stale === true) log(`  ~ ${row.id}: published again while it was recorded; it is recorded again at the next pass`);
  else log(`  + ${row.id}: clip ready (${clip.clips.join(', ')})`);
}

let failures: Map<string, ClipFailure> = new Map();
let stopping = false;

async function pass(browser: Browser): Promise<number> {
  const rows = parseCreatorClipRows(await rpc('creator_games', { p_ids: null, p_limit: 100 }));
  const due = clipsDue(rows, failures, Date.now(), limit);
  log(`${rows.length} published creator game${rows.length === 1 ? '' : 's'}, ${rows.filter((r) => !r.media?.clips).length} without a clip, ${due.length} to record now`);
  let failed = 0;
  for (const row of due) {
    if (stopping) break;
    const workRoot = mkdtempSync(join(tmpdir(), 'sap-creator-clips-'));
    try {
      await recordOne(browser, row, workRoot);
      failures = afterAttempt(failures, row, true, Date.now());
    } catch (error) {
      failed += 1;
      failures = afterAttempt(failures, row, false, Date.now());
      log(`  x ${row.id}: ${error instanceof Error ? error.message : String(error)} (tried ${failures.get(row.id)?.count ?? 1} time(s); it waits before the next try)`);
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  }
  return failed;
}

async function main(): Promise<void> {
  log(`recording creator games' clips from ${supabaseUrl.replace(/^https:\/\//, '')} into bucket ${deploy.r2.bucket} (keys not shown)${once ? ', one pass' : `, every ${everyMinutes} min (Ctrl+C stops)`}`);
  await ensureServer(WEB, '@sap/web');
  await ensureServer(`${GAMES}/play/`, '@sap/games');
  const browser = await chromium.launch();
  const stop = () => {
    if (stopping) return;
    stopping = true;
    log('stopping after the game in hand (Ctrl+C again kills it)');
    process.once('SIGINT', () => {
      stopServers();
      process.exit(130);
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    do {
      let failed = 0;
      try {
        failed = await pass(browser);
      } catch (error) {
        failed = 1;
        log(`the pass failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (once) {
        if (failed) process.exitCode = 1;
        break;
      }
      const until = Date.now() + everyMinutes * 60_000;
      while (!stopping && Date.now() < until) await new Promise((r) => setTimeout(r, 1000));
    } while (!stopping);
  } finally {
    await browser.close();
    stopServers();
  }
}

process.on('exit', stopServers);
await main();
