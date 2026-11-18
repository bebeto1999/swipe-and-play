// Records the preview clips the catalog names (step 12): `npm run catalog:clips [--force] [id ...]`.
// For every game whose JSON has `preview.clip` and whose file is missing (or every one with --force),
// Playwright opens the game origin's play page in preview mode on a phone-sized context (480×854,
// "480p portrait"), records the window with its own recorder, then Playwright's bundled ffmpeg cuts
// the lead-in (page load, blank frames) and encodes `preview.seconds` of gameplay as a muted VP9
// WebM under 1 MB into apps/web/public/catalog/assets/<id>/. WebM is what this toolchain can make
// without new native tools; the MP4 transcode is step 22's recorder (with the R2 upload in step 28).
// The two dev servers are reused when they run, else started here and stopped at the end.
// Env: SAP_WEB_ORIGIN / SAP_GAMES_ORIGIN (default the dev ports), FFMPEG_PATH (default Playwright's).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = path.join(ROOT, 'apps', 'web', 'public', 'catalog');
const WEB = process.env.SAP_WEB_ORIGIN ?? 'http://localhost:5173';
const GAMES = process.env.SAP_GAMES_ORIGIN ?? 'http://localhost:5174';
const WIDTH = 480;
const HEIGHT = 854;
const MAX_BYTES = 1024 * 1024;
/** Cut this much after the first drawn frame: the recorder's clock and the page's are not the same clock. */
const LEAD_MARGIN_MS = 300;
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const args = process.argv.slice(2);
const force = args.includes('--force');
const ids = args.filter((a) => !a.startsWith('--'));

function fail(message) {
  console.error(`catalog:clips: ${message}`);
  process.exit(2);
}

/** Playwright's ffmpeg sits beside its browsers (`ffmpeg-<rev>/ffmpeg-<platform>`). */
function playwrightFfmpeg() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const browsers = path.dirname(path.dirname(path.dirname(chromium.executablePath())));
  if (!existsSync(browsers)) return null;
  for (const dir of readdirSync(browsers).filter((d) => d.startsWith('ffmpeg-')).sort().reverse()) {
    const hit = readdirSync(path.join(browsers, dir)).find((f) => /^ffmpeg(-[a-z0-9]+)?(\.exe)?$/.test(f));
    if (hit) return path.join(browsers, dir, hit);
  }
  return null;
}

const index = JSON.parse(readFileSync(path.join(CATALOG, 'index.json'), 'utf8'));
const clipPath = (game) => path.join(CATALOG, game.preview.clip.replace(/^\/catalog\//, '').split('/').join(path.sep));
const wanted = index.games
  .filter((g) => g.preview?.clip)
  .filter((g) => ids.length === 0 || ids.includes(g.id))
  .filter((g) => force || !existsSync(clipPath(g)) || statSync(clipPath(g)).size === 0);
if (wanted.length === 0) {
  console.log(`catalog:clips: every clip is recorded (${index.games.filter((g) => g.preview?.clip).length} named in index.json); use --force to record again`);
  process.exit(0);
}
const ffmpeg = playwrightFfmpeg();
if (!ffmpeg || !existsSync(ffmpeg)) fail('no ffmpeg: Playwright installs one with its browsers (npx playwright install chromium), or set FFMPEG_PATH');

// The dev servers: reuse the ones running, start the rest.
const children = [];
async function answers(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}
async function ensureServer(url, workspace) {
  if (await answers(url)) return;
  console.log(`catalog:clips: starting ${workspace} on ${url}`);
  const child = spawn(`${NPM} run dev -w ${workspace}`, { cwd: ROOT, stdio: 'ignore', shell: true });
  children.push(child);
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    if (await answers(url)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  fail(`${workspace} did not answer on ${url}`);
}
function stopServers() {
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
}
process.on('exit', stopServers);
await ensureServer(WEB, '@sap/web');
await ensureServer(GAMES, '@sap/games');

/** Cuts `seconds` of gameplay out of the raw recording from `fromMs`, scaled to the clip size, under the byte cap. */
function encode(raw, out, fromMs, seconds) {
  mkdirSync(path.dirname(out), { recursive: true });
  for (const kbps of [500, 350, 240, 160]) {
    const run = spawnSync(
      ffmpeg,
      ['-y', '-hide_banner', '-loglevel', 'error', '-ss', String(fromMs / 1000), '-i', raw, '-t', String(seconds), '-an', '-vf', `scale=${WIDTH}:${HEIGHT}`, '-r', '24', '-pix_fmt', 'yuv420p', '-c:v', 'libvpx-vp9', '-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.4)}k`, '-crf', '34', '-deadline', 'good', '-cpu-used', '2', '-row-mt', '1', out],
      { encoding: 'utf8' },
    );
    if (run.status !== 0) fail(`ffmpeg failed on ${out}\n${run.stderr}`);
    const size = statSync(out).size;
    if (size < MAX_BYTES) return { size, kbps };
  }
  fail(`${out} stays over ${MAX_BYTES} bytes`);
}

const browser = await chromium.launch();
try {
  for (const game of wanted) {
    const seconds = game.preview.seconds ?? 8;
    const tmp = mkdtempSync(path.join(tmpdir(), 'sap-clip-'));
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      recordVideo: { dir: tmp, size: { width: WIDTH, height: HEIGHT } },
    });
    const page = await context.newPage();
    const started = Date.now();
    // No `debug=1`: the page's state label would be in the picture. The preview is running once
    // the player says so and two animation frames have passed (the first frame is drawn).
    const url = `${GAMES}/play/?game=${encodeURIComponent(`${WEB}${game.url}`)}&mode=preview`;
    await page.goto(url);
    await page.waitForFunction(() => document.body.dataset.state === 'playing', undefined, { timeout: 20_000 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const leadMs = Date.now() - started;
    await page.waitForTimeout(seconds * 1000 + LEAD_MARGIN_MS + 600);
    const video = page.video();
    await context.close();
    const raw = await video.path();
    const out = clipPath(game);
    const { size, kbps } = encode(raw, out, leadMs + LEAD_MARGIN_MS, seconds);
    rmSync(tmp, { recursive: true, force: true });
    console.log(`  + ${path.relative(ROOT, out)}  ${seconds} s, ${WIDTH}x${HEIGHT}, ${(size / 1024).toFixed(0)} KB at ${kbps} kbps (lead ${leadMs} ms cut)`);
  }
} finally {
  await browser.close();
  stopServers();
}
console.log(`catalog:clips: ${wanted.length} clip${wanted.length === 1 ? '' : 's'} recorded`);
