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
// - the game origin goes up first, so the web build that names it is never live before it.
// Wrangler must be signed in (`npx wrangler login`, once per PC). Flags: `--dry-run` builds and checks only,
// `--skip-build` deploys the folders already built, `--only=web` or `--only=games` one site.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8'));
const WEB_ENV_FILE = path.join(ROOT, 'apps', 'web', '.env.local');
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
  VITE_HOST_ORIGINS: CONFIG.web.origin,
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
  for (const site of SITES) {
    console.log(`\ndeploy: building ${site.name} into ${site.dist}`);
    const outDir = path.basename(site.dist);
    if (!run(`${NPM} run build -w ${site.workspace} -- --outDir ${outDir} --emptyOutDir`, { env: buildEnv })) fail(`the ${site.name} build failed`);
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
      expectIn(headers, `img-src 'self' data: ${mediaOrigin};`, `${site.dist}/_headers`);
      expectIn(headers, `media-src 'self' ${mediaOrigin};`, `${site.dist}/_headers`);
      expectIn(read(site, 'index.html'), mediaOrigin, `${site.dist}/index.html (its img-src and media-src)`);
      expectIn(read(site, 'sw.js'), 'sap-media', `${site.dist}/sw.js (the media route)`);
      const manifest = JSON.parse(read(site, 'catalog/media.json'));
      if (!manifest || manifest.version !== 1 || Object.keys(manifest.objects ?? {}).length === 0) fail(`${site.dist}/catalog/media.json is empty: run npm run media:upload`);
    }
  } else {
    expectIn(headers, `frame-ancestors ${CONFIG.web.origin}`, `${site.dist}/_headers`);
    expectIn(headers, `connect-src 'self' ${CONFIG.web.origin} ${supabaseOrigin}`, `${site.dist}/_headers`);
    read(site, 'play/index.html');
    if (existsSync(path.join(ROOT, site.dist, 'dev'))) fail(`${site.dist}/dev exists: the dev fixtures must not be deployed`);
    if (mediaOrigin) {
      expectIn(headers, `img-src 'self' data: ${CONFIG.web.origin} ${mediaOrigin};`, `${site.dist}/_headers`);
      expectIn(headers, `media-src 'self' blob: ${CONFIG.web.origin} ${mediaOrigin};`, `${site.dist}/_headers`);
      const bundle = readdirSync(path.join(ROOT, site.dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => read(site, `assets/${f}`)).join('\n');
      expectIn(bundle, buildEnv.VITE_MEDIA_BASE, `the ${site.name} bundle (VITE_MEDIA_BASE for the player)`);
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
for (const site of SITES) {
  console.log(`\ndeploy: ${site.name} -> ${site.origin}`);
  const command = `${NPX} wrangler pages deploy ${site.dist} --project-name ${site.project} --branch ${CONFIG.branch} --commit-dirty=true`;
  if (!run(command)) fail(`the ${site.name} deploy failed (nothing after it was deployed)`);
}
console.log(`\ndeploy: done. Live: ${CONFIG.web.origin} (games: ${CONFIG.games.origin}). Check it: npm run e2e:live`);
