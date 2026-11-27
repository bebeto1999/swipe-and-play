import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { CLIP_FPS, DEV_ORIGINS } from '@sap/shared';
import { validateClipManifest, type ClipManifest } from '@sap/templates';
import ffmpegStatic from 'ffmpeg-static';
import { CATALOG_BASE, catalogPath, clipGames, emptyClipManifest, entryProblems, readClipManifest, withClip, writeClipManifest, type ClipGame } from './clips/manifest';
import { recordGame } from './clips/record';
import { CATALOG_V2_BASE, CATALOG_V2_DIR, buildDeckCatalog, sunsetsOnDisk } from './deckCatalog';
import { CATALOG_DEFINITIONS } from './definitions';
import { buildCatalog } from './form';

// The clip recorder's command line (step 22): `npm run catalog:clips [-- --force] [-- --decks] [-- id ...]`.
// Records, from real play, the clip of every catalog game whose clip, still or manifest entry is
// missing, empty or stale (every named game, or every game, with --force) and writes
// apps/web/public/catalog/assets/<id>/preview.{mp4,webm,webp} and catalog/clips.json. See
// clips/record.ts for how. The deck media step: the GATED catalog's decks too (apps/web/catalog-v2: their
// assets/<id>/preview.{mp4,webm,webp} and the gated clips.json), each played through the v2 player as the feed
// frames it, from the record page with the dev server's gate on (`/?record=<id>&catalog=v2`); `--decks` records
// the decks alone. The web and game dev servers are reused when they run (the web one must be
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
const decksOnly = args.includes('--decks');
const takeAt = args.indexOf('--take');
const takeSeconds = takeAt >= 0 ? Number(args[takeAt + 1]) : TAKE_SECONDS;
const ids = args.filter((a, i) => !a.startsWith('--') && !(takeAt >= 0 && i === takeAt + 1));

function fail(message: string): never {
  console.error(`catalog:clips: ${message}`);
  process.exit(2);
}

if (!Number.isFinite(takeSeconds) || takeSeconds < 8) fail('--take wants a number of seconds, at least 8');
const built = buildCatalog(CATALOG_DEFINITIONS);
const decks = buildDeckCatalog(built.games, undefined, sunsetsOnDisk());

/** One catalog the recorder fills: its folder, the URL prefix it is served at, its games and its own clips.json. */
interface Target {
  label: string;
  dir: string;
  base: string;
  games: ClipGame[];
  order: string[];
  recorded: string[];
  manifest: ClipManifest;
  pageUrl?: (game: ClipGame) => string;
}

function manifestOf(dir: string, base: string, label: string): ClipManifest {
  try {
    const json = readClipManifest(dir);
    if (json === null) return emptyClipManifest();
    const checked = validateClipManifest(json, { assets: `${base}assets/` });
    if (checked.ok) return checked.value;
    console.warn(`catalog:clips: the ${label}'s clips.json does not validate; its clips will be recorded again`);
  } catch {
    console.warn(`catalog:clips: the ${label}'s clips.json is not JSON; its clips will be recorded again`);
  }
  return emptyClipManifest();
}

const targets: Target[] = [
  ...(decksOnly ? [] : [{ label: 'catalog', dir: CATALOG_DIR, base: CATALOG_BASE, games: clipGames(built.entries), order: built.entries.map((e) => e.id), recorded: built.recorded, manifest: manifestOf(CATALOG_DIR, CATALOG_BASE, 'catalog') }]),
  {
    label: 'gated decks',
    dir: CATALOG_V2_DIR,
    base: CATALOG_V2_BASE,
    games: clipGames(decks.entries),
    order: decks.entries.map((e) => e.id),
    recorded: decks.recorded,
    manifest: manifestOf(CATALOG_V2_DIR, CATALOG_V2_BASE, 'gated catalog'),
    // The dev server's gate on the record page: the gated index, the deck through the v2 player in the card's frame.
    pageUrl: (game) => `${WEB}/?record=${encodeURIComponent(game.id)}&catalog=v2`,
  },
];
const allGames = targets.flatMap((t) => t.games);
for (const id of ids) if (!allGames.some((g) => g.id === id)) fail(`"${id}" is not a catalog game or deck with a clip`);

/** A game needs recording when forced, or when any of its files is missing or empty, or its manifest entry is absent or stale. */
function needsRecording(target: Target, game: ClipGame): boolean {
  if (force) return true;
  const entry = target.manifest.clips.find((c) => c.id === game.id);
  if (!entry) return true;
  const own = target.recorded.filter((path) => path.startsWith(`assets/${game.id}/`));
  const missing = own.some((path) => !existsSync(join(target.dir, path)) || statSync(join(target.dir, path)).size === 0);
  return missing || entryProblems(target.dir, game, entry, { base: target.base }).length > 0;
}

const wanted = targets.map((target) => ({ target, games: target.games.filter((g) => (ids.length === 0 || ids.includes(g.id)) && needsRecording(target, g)) }));
const count = wanted.reduce((n, w) => n + w.games.length, 0);
if (count === 0) {
  console.log(`catalog:clips: every clip is recorded (${targets.map((t) => `${t.games.length} ${t.label === 'catalog' ? 'games' : 'decks'}`).join(', ')}); use --force to record again`);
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
const started = Date.now();
const browser = await chromium.launch();
let failed = 0;
try {
  console.log(`catalog:clips: recording ${count} of ${allGames.length} (${takeSeconds} s takes at ${CLIP_FPS} fps, raw frames in ${workRoot})`);
  for (const { target, games } of wanted) {
    if (games.length) console.log(`catalog:clips: ${target.label}, ${games.length} to record`);
    for (const game of games) {
      try {
        const entry = await recordGame(browser, game, { web: WEB, ...(target.pageUrl ? { pageUrl: target.pageUrl } : {}), catalogDir: target.dir, base: target.base, workDir: workRoot, keep, ffmpeg, takeSeconds, fps: CLIP_FPS, log: (line) => console.log(line) });
        target.manifest = withClip(target.manifest, entry, target.order);
        writeClipManifest(target.dir, target.manifest);
      } catch (error) {
        failed += 1;
        console.error(`  x ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
} finally {
  await browser.close();
  stopServers();
  if (!keep && !process.env.SAP_CLIPS_WORK) rmSync(workRoot, { recursive: true, force: true });
}
for (const target of targets) {
  const sizes = target.manifest.clips.flatMap((c) => c.files.map((f) => f.bytes));
  if (sizes.length) console.log(`catalog:clips: ${target.label}: ${target.manifest.clips.length} in clips.json, files ${Math.round(Math.min(...sizes) / 1024)} to ${Math.round(Math.max(...sizes) / 1024)} KB`);
  for (const c of target.manifest.clips) {
    for (const f of c.files) {
      const file = join(target.dir, catalogPath(f.url, target.base));
      if (!existsSync(file) || statSync(file).size !== f.bytes) console.warn(`  ! ${f.url} is not what clips.json says`);
    }
  }
}
console.log(`catalog:clips: ${count - failed} recorded in ${Math.round((Date.now() - started) / 1000)} s`);
if (failed > 0) process.exit(1);
