// Step 42: `npm run deploy` puts the app online (docs/deploy.md). It builds the web PWA and the game origin
// with the production env and deploys both to Cloudflare Pages (free plan) on the owner's account:
// - the projects, origins and output folders are in infra/deploy.json (public values, committed);
// - the Supabase URL, the publishable key and the media base come from apps/web/.env.local (git-ignored)
//   and go to the builds through the child processes' env: never printed, never written to a file
//   (the publishable key ends up in the built JavaScript by design: it is the browser's key);
// - each app is built into its own `dist-deploy` (git-ignored), so the local `dist` stays a localhost build;
// - the output is checked (origins in the CSP and `_headers`, noindex, no dev fixtures) before anything goes up;
// - step 28: `npm run catalog:check` must pass first (every clip, still, poster and library file in the R2
//   bucket as on disk, `catalog/media.json`), and the media bucket's origin must be in both CSPs and the SW;
// - the game origin goes up first, so the web build that names it is never live before it;
// - step 37: the web app is deployed from apps/api, whose functions/ (POST /api/photos/check, DELETE
//   /api/photos; step 41: /api/submissions) and wrangler.toml (Workers AI and R2 bindings, the Supabase URL) go up with it; the two
//   Pages secrets are set once with `npm run photo:secret` (their names are checked here, never values).
// The merge (docs/merge-mminer.md step 5): the mMiner engine's play frame (`npm run dist -w @sap/mminer`) goes up with
// the game origin at /studio-play/ (the games build copies it), and mMiner Studio (apps/studio, built with the play
// frame's URL on the game origin and its asset library on the web origin) goes up with the web app at /studio/.
// The merge, "The review" item 4 ("Play"): the game origin is deployed from apps/games, whose functions/ (GET and HEAD
// /u/<game id>/*, a published studio game read from R2 with the /builds/* headers) and wrangler.toml (the R2 binding,
// the values the function makes those headers from, checked here against the build's) go up with it.
// Wrangler must be signed in (`npx wrangler login`, once per PC). Flags: `--dry-run` builds and checks only,
// `--skip-build` deploys the folders already built, `--only=web` or `--only=games` one site.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentRuntime, hostRuntime, hostedRuntimes } from './engine-runtime.mjs';
import { checkKeeper, hostedKeepers } from './keep-clip.mjs';
import { packSite } from './packed.mjs';
import { wrongUnityFiles } from './unity-files.mjs';

// A program, not a module: it works from its first line on, so importing it (to look at it, or in a test) would build and publish both sites.
if (path.basename(process.argv[1] ?? '').toLowerCase() !== 'deploy.mjs') throw new Error('scripts/deploy.mjs is run, not imported: node scripts/deploy.mjs [--dry-run]');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8'));
/**
 * The feed origins the games let frame them (`VITE_HOST_ORIGINS`, `apps/games/wrangler.toml` `HOST_ORIGINS`, the games'
 * frame-ancestors, img-src, media-src and connect-src): the Pages site (`web.origin`) and, since the merge's hosting
 * (2026-12-08, `docs/server.md`), the owner's server (`server.origin`) once the owner has picked its subdomain (a
 * placeholder with `<`/`>` is left out), in that order.
 */
const SERVER_ORIGIN = typeof CONFIG.server?.origin === 'string' && !/[<>]/.test(CONFIG.server.origin) ? CONFIG.server.origin.replace(/\/+$/, '') : null;
const FEED_ORIGINS = [CONFIG.web.origin, ...(SERVER_ORIGIN && SERVER_ORIGIN !== CONFIG.web.origin ? [SERVER_ORIGIN] : [])];
const WEB_ENV_FILE = path.join(ROOT, 'apps', 'web', '.env.local');
// Step 37: the web project's Pages Functions and their bindings live in apps/api (functions/, wrangler.toml):
// the web app is deployed FROM there, so they go up with it. The merge (/u/*): the game origin's live in apps/games
// (functions/u/[[path]].ts, wrangler.toml), and it is deployed from there (until then it went up from the root).
const API_DIR = path.join(ROOT, 'apps', 'api');
const API_CONFIG = path.join(API_DIR, 'wrangler.toml');
const GAMES_DIR = path.join(ROOT, 'apps', 'games');
const GAMES_CONFIG = path.join(GAMES_DIR, 'wrangler.toml');
const GAMES_FUNCTION = path.join(GAMES_DIR, 'functions', 'u', '[[path]].ts');
// The merge: mMiner Studio, built into its own dist-deploy and copied under the web app's at /studio/.
const STUDIO_DIR = path.join(ROOT, 'apps', 'studio');
const STUDIO_PATH = 'studio';
const STUDIO_PLAY_URL = `${CONFIG.games.origin}/studio-play/`;
const PHOTO_SECRETS = ['SUPABASE_PUBLISHABLE_KEY', 'PHOTO_CHECK_SECRET'];
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const only = args.find((a) => a.startsWith('--only='))?.slice('--only='.length);
const SITES = [
  { name: 'games', workspace: '@sap/games', ...CONFIG.games },
  { name: 'web', workspace: '@sap/web', ...CONFIG.web },
].filter((site) => !only || site.name === only);

function fail(message) {
  console.error(`deploy: ${message}`);
  process.exit(1);
}

function run(command, options = {}) {
  const result = spawnSync(command, { cwd: ROOT, shell: true, stdio: ['ignore', 'inherit', 'inherit'], ...options });
  return result.status === 0;
}

/** KEY=VALUE lines (dotenv's basic form): `#` comments, an optional `export `, optional matching quotes. */
function parseEnvFile(text) {
  const env = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^export\s+/, '');
    const at = line.indexOf('=');
    if (!line || line.startsWith('#') || at < 1) continue;
    let value = line.slice(at + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    env[line.slice(0, at).trim()] = value;
  }
  return env;
}

/** A browser key only: refuse a secret or service-role key that was pasted into the publishable slot. */
function isBrowserKey(key) {
  if (key.startsWith('sb_secret_')) return false;
  const parts = key.split('.');
  if (parts.length !== 3) return true;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role !== 'service_role';
  } catch {
    return true;
  }
}

if (only && SITES.length === 0) fail(`--only must be web or games, not "${only}"`);
for (const site of [CONFIG.web, CONFIG.games]) {
  if (!/^https:\/\/[^/]+$/.test(site.origin)) fail(`infra/deploy.json: "${site.origin}" is not an https origin`);
}

// 1. The production env (names only on screen).
if (!existsSync(WEB_ENV_FILE)) fail('apps/web/.env.local is missing (copy apps/web/.env.example and fill in the Supabase values)');
const local = parseEnvFile(readFileSync(WEB_ENV_FILE, 'utf8'));
const supabaseUrl = local.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseKey = local.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
if (!/^https:\/\/[^/]+\/?$/.test(supabaseUrl)) fail('apps/web/.env.local: VITE_SUPABASE_URL must be the project\'s https URL');
if (!supabaseKey) fail('apps/web/.env.local: VITE_SUPABASE_PUBLISHABLE_KEY is empty');
if (!isBrowserKey(supabaseKey)) fail('apps/web/.env.local: VITE_SUPABASE_PUBLISHABLE_KEY is a SECRET key; only the publishable key may be built into the app');
const supabaseOrigin = new URL(supabaseUrl).origin;
const buildEnv = {
  ...process.env,
  VITE_GAMES_ORIGIN: CONFIG.games.origin,
  VITE_HOST_ORIGINS: FEED_ORIGINS.join(','),
  VITE_SUPABASE_URL: supabaseOrigin,
  VITE_SUPABASE_PUBLISHABLE_KEY: supabaseKey,
  VITE_MEDIA_BASE: local.VITE_MEDIA_BASE?.trim().replace(/\/+$/, '') ?? '',
  VITE_SUPABASE_OFF: '',
};
console.log(`deploy: web ${CONFIG.web.origin} (Pages project ${CONFIG.web.project})`);
console.log(`deploy: games ${CONFIG.games.origin} (Pages project ${CONFIG.games.project})`);
console.log(`deploy: env VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY set; VITE_MEDIA_BASE ${buildEnv.VITE_MEDIA_BASE ? 'set' : 'empty'}`);
// Step 28: the media bucket's origin (clips, stills, posters and library files load from it through
// catalog/media.json); without a base the live app serves them from the web origin, as before.
let mediaOrigin = '';
if (buildEnv.VITE_MEDIA_BASE) {
  if (!/^https:\/\/[^/?#]+(\/[^?#]*)?$/.test(buildEnv.VITE_MEDIA_BASE)) fail('apps/web/.env.local: VITE_MEDIA_BASE must be the bucket\'s https address');
  mediaOrigin = new URL(buildEnv.VITE_MEDIA_BASE).origin;
} else console.log('deploy: no VITE_MEDIA_BASE: media is served from the web origin');

// 2. Build each app into its own dist-deploy (type-checked first by the workspace's build script).
if (!flag('skip-build')) {
  // Step 28: never ship a catalog whose media are not in the bucket as they are on disk (or a stale catalog).
  console.log('\ndeploy: npm run catalog:check (the catalog, its clips and the media manifest)');
  if (!run(`${NPM} run catalog:check`)) fail('npm run catalog:check failed: run npm run catalog / npm run media:upload first');
  // The merge: every copy of the game SDK is the current bundle, mMiner Studio's included (the review rebuilds studio
  // games with packages/sdk's, so a stale studio copy would fail them all).
  if (!run(`${NPM} run sdk:check`)) fail('npm run sdk:check failed: run npm run sdk');
  // The merge: the engine's runtime and play frame first (the games build copies the play frame to /studio-play/).
  console.log('\ndeploy: npm run dist -w @sap/mminer (the engine runtime and the studio play frame)');
  if (!run(`${NPM} run dist -w @sap/mminer`)) fail('the engine build (npm run dist -w @sap/mminer) failed');
  // The engine's runtime, shared by the mMiner games at /assets/mminer-runtime-<sha8>.js: the current build hosted beside
  // every earlier one (a published game loads its runtime for good; scripts/engine-runtime.mjs).
  try {
    const runtime = hostRuntime();
    console.log(runtime.added ? `deploy: added ${runtime.url} to apps/games/public/assets (commit it)` : `deploy: ${runtime.url} already hosted`);
  } catch (error) {
    fail(`the engine runtime: ${error.message}`);
  }
  for (const site of SITES) {
    console.log(`\ndeploy: building ${site.name} into ${site.dist}`);
    const outDir = path.basename(site.dist);
    if (!run(`${NPM} run build -w ${site.workspace} -- --outDir ${outDir} --emptyOutDir`, { env: buildEnv })) fail(`the ${site.name} build failed`);
    if (site.name === 'games') {
      // 2026-12-28: the games' biggest files a quarter smaller (scripts/packed.mjs). A page uses one only once the live site
      // sends it right, so new ones go up with this deploy and are used from the next.
      const packed = await packSite(path.join(ROOT, site.dist), { live: site.origin });
      console.log(`deploy: ${packed.files} packed files, ${packed.named} of ${packed.pages} game pages use them`);
      if (packed.waiting) console.log(`deploy: ${packed.waiting} packed files are not on the live site yet: once this is up, \`npm run deploy -- --only=games\` again lets the pages use them`);
    }
    if (site.name === 'web') {
      // mMiner Studio: its play frame on the game origin, its library, SDK and Draco files under /studio/ (no media base:
      // the library is not in the bucket), its AI through /api/ai (apps/api's pass-through), and the app's Supabase
      // project and publishable key from buildEnv (apps/studio/src/studio/account.ts: the app's session on the same origin).
      console.log(`deploy: building the studio into ${site.dist}/${STUDIO_PATH} (play frame ${STUDIO_PLAY_URL})`);
      // Not VITE_HOST_ORIGINS: that is the games' frame-ancestors list, which the studio never reads, and the studio
      // hands import.meta.env whole to accountConfig, so Vite would build every VITE_ value into its bundle, the Pages
      // origin with it (deploy-server.mjs refuses a built app that names it).
      const { VITE_HOST_ORIGINS: _gamesOnly, ...studioBase } = buildEnv;
      // Part 5b: the preview goes with Publish only when infra/deploy.json studio.previewUpload is true (switch it on at
      // the deploy that has 20261210070000_previews.sql applied and the review job's image with ffmpeg and the music).
      const previewUpload = CONFIG.studio?.previewUpload === true;
      console.log(`deploy: the studio sends previews with Publish: ${previewUpload ? 'on' : 'off'} (infra/deploy.json studio.previewUpload)`);
      const studioEnv = { ...studioBase, VITE_STUDIO_PLAY_URL: STUDIO_PLAY_URL, VITE_MEDIA_BASE: '', VITE_SAP_PREVIEW_UPLOAD: previewUpload ? '1' : '' };
      if (!run(`${NPM} run build -w @sap/studio -- --outDir dist-deploy --emptyOutDir`, { env: studioEnv })) fail('the studio build failed');
      cpSync(path.join(STUDIO_DIR, 'dist-deploy'), path.join(ROOT, site.dist, STUDIO_PATH), { recursive: true });
    }
  }
}

// 3. Check what will go up.
const read = (site, file) => {
  const full = path.join(ROOT, site.dist, file);
  if (!existsSync(full)) fail(`${site.dist}/${file} is missing: build first (drop --skip-build)`);
  return readFileSync(full, 'utf8');
};
const expectIn = (text, needle, what) => void (text.includes(needle) || fail(`${what} lacks "${needle}"`));
for (const site of SITES) {
  const headers = read(site, '_headers');
  expectIn(headers, 'X-Robots-Tag: noindex', `${site.dist}/_headers`);
  expectIn(headers, '! Access-Control-Allow-Origin', `${site.dist}/_headers`);
  expectIn(read(site, 'robots.txt'), 'Disallow: /', `${site.dist}/robots.txt`);
  if (site.name === 'web') {
    expectIn(headers, `frame-src ${CONFIG.games.origin}`, `${site.dist}/_headers`);
    expectIn(headers, `connect-src 'self' ${supabaseOrigin}`, `${site.dist}/_headers`);
    expectIn(read(site, 'index.html'), supabaseOrigin, `${site.dist}/index.html (its connect-src)`);
    read(site, 'sw.js');
    read(site, 'manifest.webmanifest');
    const bundle = readdirSync(path.join(ROOT, site.dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => read(site, `assets/${f}`)).join('\n');
    expectIn(bundle, CONFIG.games.origin, `the ${site.name} bundle (VITE_GAMES_ORIGIN)`);
    if (mediaOrigin) {
      expectIn(headers, `connect-src 'self' ${supabaseOrigin} ${mediaOrigin}`, `${site.dist}/_headers`);
      // Remix (2026-12-16): the game origin too, for a remix's face on the face wall and its voices.
      // `blob:` (2026-12-29): the page's own pictures, before they are sent (a story's photo, the profile picture).
      expectIn(headers, `img-src 'self' data: blob: ${mediaOrigin} ${CONFIG.games.origin};`, `${site.dist}/_headers`);
      // Part 6: `blob:` too, for the moment composer's clip and reaction played back from memory.
      expectIn(headers, `media-src 'self' blob: ${mediaOrigin} ${CONFIG.games.origin};`, `${site.dist}/_headers`);
      expectIn(read(site, 'index.html'), mediaOrigin, `${site.dist}/index.html (its img-src and media-src)`);
      expectIn(read(site, 'sw.js'), 'sap-media', `${site.dist}/sw.js (the media route)`);
      const manifest = JSON.parse(read(site, 'catalog/media.json'));
      if (!manifest || manifest.version !== 1 || Object.keys(manifest.objects ?? {}).length === 0) fail(`${site.dist}/catalog/media.json is empty: run npm run media:upload`);
    }
    // Step 37: the server function's config names this project, the Supabase project the build talks to and
    // the media bucket (nothing secret in it: the secrets are Pages secrets).
    if (!existsSync(path.join(API_DIR, 'functions', 'api', 'photos', 'check.ts'))) fail('apps/api/functions/api/photos/check.ts is missing');
    // Step 41: the developer submissions' function (POST, GET and DELETE /api/submissions).
    if (!existsSync(path.join(API_DIR, 'functions', 'api', 'submissions', 'index.ts'))) fail('apps/api/functions/api/submissions/index.ts is missing');
    // Step 41: the SDK download on Submit a game (kept in step with packages/sdk by npm run sdk).
    read(site, 'sdk/sap-sdk.js');
    // The merge: the studio at /studio/, its own policy (detached from the feed's first), the play frame on the game origin.
    read(site, `${STUDIO_PATH}/index.html`);
    read(site, `${STUDIO_PATH}/library/index.json`);
    expectIn(headers, "/studio/*\n  ! Content-Security-Policy\n  ! Permissions-Policy\n  Content-Security-Policy: script-src 'self';", `${site.dist}/_headers`);
    // Remix (2026-12-16): the remix screen fetches the game's build from the game origin.
    expectIn(headers, `connect-src 'self' ${supabaseOrigin}${mediaOrigin ? ` ${mediaOrigin}` : ''} ${CONFIG.games.origin} data: blob:`, `${site.dist}/_headers (the studio's connect-src)`);
    const studioBundle = readdirSync(path.join(ROOT, site.dist, STUDIO_PATH, 'assets')).filter((f) => f.endsWith('.js')).map((f) => read(site, `${STUDIO_PATH}/assets/${f}`)).join('\n');
    expectIn(studioBundle, STUDIO_PLAY_URL, 'the studio bundle (VITE_STUDIO_PLAY_URL)');
    expectIn(studioBundle, supabaseOrigin, 'the studio bundle (VITE_SUPABASE_URL: its sign-in)');
    expectIn(headers, 'Permissions-Policy: camera=(self), microphone=(self)', `${site.dist}/_headers (the studio's face photo, part 5b's face clips and voice-over)`);
    const apiConfig = readFileSync(API_CONFIG, 'utf8');
    expectIn(apiConfig, `name = "${CONFIG.web.project}"`, 'apps/api/wrangler.toml');
    expectIn(apiConfig, `pages_build_output_dir = "${path.relative(API_DIR, path.join(ROOT, site.dist)).replaceAll('\\', '/')}"`, 'apps/api/wrangler.toml');
    expectIn(apiConfig, `SUPABASE_URL = "${supabaseOrigin}"`, 'apps/api/wrangler.toml (the Supabase project of apps/web/.env.local)');
    expectIn(apiConfig, `bucket_name = "${CONFIG.r2.bucket}"`, 'apps/api/wrangler.toml');
  } else {
    expectIn(headers, `frame-ancestors ${FEED_ORIGINS.join(' ')}`, `${site.dist}/_headers`);
    // Beside 'self' the game origin by its address: without it Safari refuses every fetch of a game (apps/games/src/csp.ts, 2026-12-29).
    expectIn(headers, `connect-src 'self' ${CONFIG.games.origin} ${FEED_ORIGINS.join(' ')} ${supabaseOrigin}`, `${site.dist}/_headers`);
    expectIn(headers, `connect-src 'self' ${CONFIG.games.origin} data: blob:`, `${site.dist}/_headers (the /studio-play/* policy)`);
    // Branch app-without-engine (2026-12-07): no engine player page; the game origin serves the outside builds.
    read(site, 'index.html');
    // The merge: every hosted engine runtime (the 79 example games' and the studio's current one), then the studio's
    // play frame, sandboxed by its own policy (an opaque origin, the full-screen tab too).
    let runtimes = [];
    try {
      runtimes = hostedRuntimes();
      if (!currentRuntime().hosted) throw new Error('the current build is not hosted (npm run engine:runtime)');
    } catch (error) {
      fail(`the engine runtime: ${error.message}`);
    }
    for (const url of runtimes) read(site, url.slice(1));
    // Part 6 ("Share my run"): the rolling recorder the game pages load (apps/games/src/keeper-url.ts names it; every
    // keeper ever hosted stays), and every catalog build's page in the build loads it (vite.config.ts sap:keeper; the
    // /u/* function adds it to the Studio games' pages).
    try {
      const keeper = checkKeeper();
      for (const url of hostedKeepers()) read(site, url.slice(1));
      const builds = path.join(ROOT, site.dist, 'builds');
      for (const id of existsSync(builds) ? readdirSync(builds) : []) {
        if (!existsSync(path.join(builds, id, 'index.html'))) continue;
        const page = read(site, `builds/${id}/index.html`);
        expectIn(page, `<script src="${keeper}"></script>`, `${site.dist}/builds/${id}/index.html`);
        // iPhones: the helper that lets Safari draw a game's own pictures (keeper.ts withOwnFiles), before the page's other scripts.
        const own = /\/assets\/sap-own-[0-9a-f]{8}\.js/.exec(page)?.[0];
        if (!own || page.indexOf(own) > page.search(/<script src="(?!\/assets\/sap-own-)/)) fail(`${site.dist}/builds/${id}/index.html: sap-own is not its first script`);
        read(site, own.slice(1));
        // A new policy makes every page a new page: phones that kept the old one would keep its policy too (withPolicyMark).
        expectIn(page, '<!-- policy ', `${site.dist}/builds/${id}/index.html (the mark of its policy)`);
      }
    } catch (error) {
      fail(`the rolling recorder: ${error.message} (npm run keep:clip)`);
    }
    const unity = wrongUnityFiles(path.join(ROOT, site.dist));
    if (unity.length) fail(`Unity builds whose files don't belong together:\n  ${unity.join('\n  ')}`);
    read(site, 'studio-play/index.html');
    read(site, 'studio-play/tools.html');
    expectIn(headers, 'sandbox allow-scripts allow-pointer-lock', `${site.dist}/_headers (the /studio-play/* policy)`);
    if (existsSync(path.join(ROOT, site.dist, 'dev'))) fail(`${site.dist}/dev exists: the dev fixtures must not be deployed`);
    // The merge, "The review" item 4: the function that serves the published studio games at /u/* (Wrangler builds it
    // and its `_routes.json` from apps/games/functions), nothing in the build that would shadow or reroute it, and its
    // config: this project, this output folder, the media bucket, and the values it makes the /builds/* headers from,
    // which must be the ones this build's `_headers` was made with (Pages does not apply `_headers` to a function).
    if (!existsSync(GAMES_FUNCTION)) fail('apps/games/functions/u/[[path]].ts is missing (the published studio games at /u/*)');
    for (const name of ['u', '_routes.json', '_worker.js']) {
      if (existsSync(path.join(ROOT, site.dist, name))) fail(`${site.dist}/${name} exists: /u/* belongs to the function (apps/games/functions)`);
    }
    if (!existsSync(GAMES_CONFIG)) fail('apps/games/wrangler.toml is missing (the game origin\'s function config)');
    const gamesConfig = readFileSync(GAMES_CONFIG, 'utf8');
    expectIn(gamesConfig, `name = "${CONFIG.games.project}"`, 'apps/games/wrangler.toml');
    expectIn(gamesConfig, `pages_build_output_dir = "${path.relative(GAMES_DIR, path.join(ROOT, site.dist)).replaceAll('\\', '/')}"`, 'apps/games/wrangler.toml');
    expectIn(gamesConfig, 'binding = "MEDIA"', 'apps/games/wrangler.toml');
    expectIn(gamesConfig, `bucket_name = "${CONFIG.r2.bucket}"`, 'apps/games/wrangler.toml');
    expectIn(gamesConfig, `HOST_ORIGINS = "${FEED_ORIGINS.join(',')}"`, 'apps/games/wrangler.toml (the build\'s VITE_HOST_ORIGINS: frame-ancestors; with infra/deploy.json server.origin set, both origins, comma-separated)');
    expectIn(gamesConfig, `SUPABASE_URL = "${supabaseOrigin}"`, 'apps/games/wrangler.toml (the Supabase project of apps/web/.env.local)');
    expectIn(gamesConfig, `MEDIA_ORIGIN = "${mediaOrigin}"`, 'apps/games/wrangler.toml (the origin of VITE_MEDIA_BASE in apps/web/.env.local)');
    if (mediaOrigin) {
      expectIn(headers, `img-src 'self' ${CONFIG.games.origin} data: blob: ${FEED_ORIGINS.join(' ')} ${mediaOrigin};`, `${site.dist}/_headers`);
      expectIn(headers, `media-src 'self' ${CONFIG.games.origin} blob: ${FEED_ORIGINS.join(' ')} ${mediaOrigin};`, `${site.dist}/_headers`);
    }
  }
}
console.log('\ndeploy: the output checks passed');
if (flag('dry-run')) {
  console.log('deploy: --dry-run, nothing deployed');
  process.exit(0);
}

// 4. Deploy (production branch), the game origin first. No prompt can be answered: stdin is closed.
const listing = spawnSync(`${NPX} wrangler pages project list --json`, { cwd: ROOT, shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
let projects = [];
try {
  projects = JSON.parse(listing.stdout.slice(listing.stdout.indexOf('['))).map((p) => p['Project Name']);
} catch {
  fail('could not list the Pages projects: is Wrangler signed in? (npx wrangler login)');
}
for (const site of SITES) {
  if (!projects.includes(site.project)) fail(`the Pages project "${site.project}" does not exist on this account (docs/deploy.md "First time")`);
}
// Step 37: the photo check needs two Pages secrets (names listed, never values). Without them it answers
// "not configured" and the app keeps pictures on the device: said loudly, not a failure.
if (SITES.some((site) => site.name === 'web')) {
  const secrets = spawnSync(`${NPX} wrangler pages secret list --project-name ${CONFIG.web.project}`, { cwd: API_DIR, shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const missing = PHOTO_SECRETS.filter((name) => !(secrets.stdout ?? '').includes(name));
  if (missing.length) console.warn(`\ndeploy: WARNING the Pages secrets ${missing.join(', ')} are not set: the photo check will answer "not configured" (npm run photo:secret, docs/deploy.md)`);
  else console.log(`\ndeploy: the Pages secrets ${PHOTO_SECRETS.join(', ')} are set`);
}
for (const site of SITES) {
  console.log(`\ndeploy: ${site.name} -> ${site.origin}`);
  // The web app goes up from apps/api and (the merge, /u/*) the game origin from apps/games, so each project's Pages
  // Functions and bindings (functions/, wrangler.toml) go with it.
  const cwd = site.name === 'web' ? API_DIR : GAMES_DIR;
  const dist = path.relative(cwd, path.join(ROOT, site.dist)).replaceAll('\\', '/');
  const command = `${NPX} wrangler pages deploy ${dist} --project-name ${site.project} --branch ${CONFIG.branch} --commit-dirty=true`;
  if (!run(command, { cwd })) fail(`the ${site.name} deploy failed (nothing after it was deployed)`);
}
console.log(`\ndeploy: done. Live: ${CONFIG.web.origin} (games: ${CONFIG.games.origin}). Check it: npm run e2e:live`);
