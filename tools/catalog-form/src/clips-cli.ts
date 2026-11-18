import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { CLIP_FPS, DEV_ORIGINS } from '@sap/shared';
import { validateClipManifest, type ClipManifest, type GameEntry } from '@sap/templates';
import ffmpegStatic from 'ffmpeg-static';
import { catalogPath, clipGames, emptyClipManifest, entryProblems, readClipManifest, withClip, writeClipManifest } from './clips/manifest';
import { recordGame } from './clips/record';
import { CATALOG_DEFINITIONS } from './definitions';
import { buildCatalog, missingRecorded } from './form';

// The clip recorder's command line (step 22): `npm run catalog:clips [-- --force] [-- id ...]`.
// Records, from real play, the clip of every catalog game whose clip, still or manifest entry is
// missing, empty or stale (every named game, or every game, with --force) and writes
// apps/web/public/catalog/assets/<id>/preview.{mp4,webm,webp} and catalog/clips.json. See
// clips/record.ts for how. The web and game dev servers are reused when they run (the web one must be
// the DEV server: /?record= is a dev route), else started here and stopped at the end.
// Env: SAP_WEB_ORIGIN (default the dev feed origin), FFMPEG_PATH (default ffmpeg-static's binary),
// SAP_CLIPS_WORK (scratch for the raw takes; default a fresh folder in the system temp, removed after).
// `--keep` keeps the raw takes; `--take <seconds>` changes the take's length (default 20).

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CATALOG_DIR = join(ROOT, 'apps', 'web', 'public', 'catalog');
const WEB = process.env.SAP_WEB_ORIGIN ?? DEV_ORIGINS.web;
const GAMES = process.env.SAP_GAMES_ORIGIN ?? DEV_ORIGINS.games;
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
/** The take: 20 s of the game's preview after its first drawn frame (the clip is 7 s of it). */
const TAKE_SECONDS = 20;

const args = process.argv.slice(2).filter((a) => a !== '--');
const force = args.includes('--force');
const keep = args.includes('--keep');
const takeAt = args.indexOf('--take');
const takeSeconds = takeAt >= 0 ? Number(args[takeAt + 1]) : TAKE_SECONDS;
const ids = args.filter((a, i) => !a.startsWith('--') && !(takeAt >= 0 && i === takeAt + 1));

function fail(message: string): never {
  console.error(`catalog:clips: ${message}`);
  process.exit(2);
}

if (!Number.isFinite(takeSeconds) || takeSeconds < 8) fail('--take wants a number of seconds, at least 8');
const built = buildCatalog(CATALOG_DEFINITIONS);
const games = clipGames(built.entries);
for (const id of ids) if (!games.some((g) => g.id === id)) fail(`"${id}" is not a catalog game with a clip`);

let manifest: ClipManifest = emptyClipManifest();
try {
  const json = readClipManifest(CATALOG_DIR);
  if (json !== null) {
    const checked = validateClipManifest(json);
    if (checked.ok) manifest = checked.value;
    else console.warn('catalog:clips: clips.json does not validate; every clip will be recorded again');
  }
} catch {
  console.warn('catalog:clips: clips.json is not JSON; every clip will be recorded again');
}

/** A game needs recording when forced, or when any of its files is missing or empty, or its manifest entry is absent or stale. */
function needsRecording(game: GameEntry): boolean {
  if (force) return true;
  const entry = manifest.clips.find((c) => c.id === game.id);
  if (!entry) return true;
  const own = { ...built, recorded: built.recorded.filter((path) => path.startsWith(`assets/${game.id}/`)) };
  return missingRecorded(CATALOG_DIR, own).length > 0 || entryProblems(CATALOG_DIR, game, entry).length > 0;
}

const wanted = games.filter((g) => (ids.length === 0 || ids.includes(g.id)) && needsRecording(g));
if (wanted.length === 0) {
  console.log(`catalog:clips: every clip is recorded (${games.length} games); use --force to record again`);
  process.exit(0);
}
const ffmpeg = process.env.FFMPEG_PATH ?? ffmpegStatic;
if (!ffmpeg || !existsSync(ffmpeg)) fail('no ffmpeg: `npm install` fetches ffmpeg-static (a devDependency), or set FFMPEG_PATH');

// The dev servers: reuse the ones running, start the rest.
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
  console.log(`catalog:clips: starting ${workspace} on ${url}`);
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
process.on('exit', stopServers);
await ensureServer(WEB, '@sap/web');
await ensureServer(`${GAMES}/play/`, '@sap/games');

// A relative SAP_CLIPS_WORK is taken from where npm was run (INIT_CWD), not from this workspace.
const workRoot = process.env.SAP_CLIPS_WORK ? resolve(process.env.INIT_CWD ?? process.cwd(), process.env.SAP_CLIPS_WORK) : mkdtempSync(join(tmpdir(), 'sap-clips-'));
mkdirSync(workRoot, { recursive: true });
const order = built.entries.map((e) => e.id);
const started = Date.now();
const browser = await chromium.launch();
let failed = 0;
try {
  console.log(`catalog:clips: recording ${wanted.length} of ${games.length} games (${takeSeconds} s takes at ${CLIP_FPS} fps, raw frames in ${workRoot})`);
  for (const game of wanted) {
    try {
      const entry = await recordGame(browser, game, { web: WEB, catalogDir: CATALOG_DIR, workDir: workRoot, keep, ffmpeg, takeSeconds, fps: CLIP_FPS, log: (line) => console.log(line) });
      manifest = withClip(manifest, entry, order);
      writeClipManifest(CATALOG_DIR, manifest);
    } catch (error) {
      failed += 1;
      console.error(`  x ${error instanceof Error ? error.message : String(error)}`);
    }
  }
} finally {
  await browser.close();
  stopServers();
  if (!keep && !process.env.SAP_CLIPS_WORK) rmSync(workRoot, { recursive: true, force: true });
}
const sizes = manifest.clips.flatMap((c) => c.files.map((f) => f.bytes));
console.log(`catalog:clips: ${wanted.length - failed} recorded in ${Math.round((Date.now() - started) / 1000)} s; ${manifest.clips.length} games in clips.json, files ${Math.round(Math.min(...sizes) / 1024)} to ${Math.round(Math.max(...sizes) / 1024)} KB`);
for (const c of manifest.clips) for (const f of c.files) if (!existsSync(join(CATALOG_DIR, catalogPath(f.url))) || statSync(join(CATALOG_DIR, catalogPath(f.url))).size !== f.bytes) console.warn(`  ! ${f.url} is not what clips.json says`);
if (failed > 0) process.exit(1);
