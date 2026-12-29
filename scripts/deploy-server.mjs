// The merge (2026-12-08), hosting: `npm run deploy:server` puts Swipe And Play on the owner's Ubuntu server as its own
// website (docs/server.md), when the merge is finished. The game origin stays on Cloudflare Pages (`npm run deploy
// -- --only=games`); this deploys the web app (the built app and its server functions, apps/server) and the automated
// review (tools/review), each in a container behind the Cloudflare Tunnel.
//
// 1. Builds and checks the web app with `node scripts/deploy.mjs --dry-run --only=web` (the same build as for Pages; it
//    names no web origin of its own, checked here), then bundles the host (`npm run bundle -w @sap/server`, checked
//    against the built app with `server.mjs --check`) and the review (`npm run bundle -w @sap/review`).
// 2. Assembles the release in apps/server/dist/release (git-ignored): compose.yml and activate.sh (infra/server), a
//    `.env` of public values (the stamp, the port, the origins, the Supabase URL from apps/api/wrangler.toml, the bucket),
//    release.json, web/ (the host's Dockerfile, dist/server.mjs, site/) and review/ (its Dockerfile and bundle).
// 3. Without --dry-run only: asks the game origin for the engine and the songs this app names, and stops when one is not there yet (the games go up
//    first: a game published with an engine that is not hosted is refused), then streams the release as a tar over `ssh <server.host>` into
//    <server.path>/releases/<stamp>, then runs its activate.sh there over `ssh -t` (sudo asks the owner's password):
//    `current` -> the release, `sudo docker compose up -d --build`, curl /healthz until it names the stamp, else back to
//    the previous release.
//
// The settings are infra/deploy.json's `server` block. `server.origin` is a placeholder until the owner picks the
// subdomain: a real deploy refuses it, --dry-run goes on with a warning. Never a secret here: the containers read theirs
// from /etc/swipeandplay/*.env on the server, typed by the owner.
//
//   node scripts/deploy-server.mjs --dry-run        everything local, then the remote plan printed; never connects
//   node scripts/deploy-server.mjs [--skip-build]   the deploy (--skip-build: the web app already in apps/web/dist-deploy)
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { currentRuntime } from './engine-runtime.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RELEASE_DIR = path.join(ROOT, 'apps', 'server', 'dist', 'release');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

// ---------------------------------------------------------------------------------------------
// The settings.
// ---------------------------------------------------------------------------------------------

/**
 * Which of `files` (each named after the first 8 hex of its sha256) the game origin does not have as they should be under /assets/. Asked for with
 * `?check=`, so that no wrong answer is kept anywhere under the real address.
 */
export async function missingOnGames(origin, files, stamp, get = fetch) {
  const missing = [], left = [...files];
  const right = async (file) => {
    const answer = await get(`${origin}/assets/${file}?check=${stamp}`);
    if (!answer.ok) return false;
    return createHash('sha256').update(Buffer.from(await answer.arrayBuffer())).digest('hex').startsWith(/-([0-9a-f]{8})\.\w+$/.exec(file)?.[1] ?? 'no hash');
  };
  const ask = async () => { for (let file = left.shift(); file; file = left.shift()) if (!(await right(file).catch(() => right(file)).catch(() => false))) missing.push(file); };
  await Promise.all(Array.from({ length: 6 }, ask));
  return files.filter((file) => missing.includes(file));
}

/** infra/deploy.json's `server` block, checked: `{settings}` or `{problems}`. A placeholder origin is a problem unless `dryRun`. */
export function serverSettings(deploy, { dryRun = false } = {}) {
  const server = deploy?.server ?? {};
  const problems = [];
  const warnings = [];
  const host = String(server.host ?? '');
  const root = String(server.path ?? '');
  const port = Number(server.port);
  const origin = String(server.origin ?? '');
  const keep = Number(server.keepReleases ?? 5);
  const envDir = String(server.envDir ?? '/etc/swipeandplay');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(host)) problems.push(`server.host "${host}" is not an ssh host alias`);
  if (!/^(~|\/)[A-Za-z0-9._/-]*$/.test(root) || root.includes('..') || root === '/' || root === '~') problems.push(`server.path "${root}" must be a folder like ~/sites/swipeandplay`);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) problems.push(`server.port "${server.port}" is not a port from 1024 to 65535`);
  else if (port === 8080) problems.push('server.port 8080 is the owner\'s main site (hello-web-1): pick another (8081)');
  if (!Number.isInteger(keep) || keep < 2 || keep > 50) problems.push(`server.keepReleases "${server.keepReleases}" must be 2 to 50`);
  if (!/^\/[A-Za-z0-9._/-]+$/.test(envDir)) problems.push(`server.envDir "${envDir}" must be an absolute folder like /etc/swipeandplay`);
  const placeholder = origin.includes('<') || origin.includes('>');
  if (placeholder) {
    const line = `server.origin is still the placeholder "${origin}": the owner has not picked the subdomain (docs/server.md "The address")`;
    if (dryRun) warnings.push(line);
    else problems.push(line);
  } else if (!/^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?\.sholagames\.com$/.test(origin)) problems.push(`server.origin "${origin}" must be https://<sub>.sholagames.com`);
  else if (/^https:\/\/(www|ssh)\.sholagames\.com$/.test(origin)) problems.push(`server.origin "${origin}" is one of the owner's own hostnames`);
  if (problems.length) return { problems, warnings };
  return { settings: { host, root, port, origin, keep, envDir, placeholder }, warnings };
}

/** A release's name: the UTC time and the commit (`20261208-153012-22c5385`). Sorts by time. */
export function releaseStamp(date, commit) {
  const iso = date.toISOString();
  const stamp = `${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 19).replaceAll(':', '')}`;
  return commit && /^[0-9a-f]{7,40}$/.test(commit) ? `${stamp}-${commit.slice(0, 7)}` : stamp;
}

/** The release's `.env` (public values only; read by compose and by activate.sh with bash, so every value is quoted). */
export function releaseEnv(values) {
  const lines = ['# Written by scripts/deploy-server.mjs for this release: public values only. The secrets are in the env files on the server.'];
  for (const [name, value] of Object.entries(values)) {
    const text = String(value);
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error(`.env: "${name}" is not a name`);
    if (/["$`\\\n\r]/.test(text)) throw new Error(`.env: the value of ${name} has a character the shell would read`);
    lines.push(`${name}="${text}"`);
  }
  return `${lines.join('\n')}\n`;
}

/** The two remote steps, exactly as they run (and as --dry-run prints them). */
export function remotePlan(settings, stamp, { tty = true } = {}) {
  const releases = `${settings.root}/releases`;
  const incoming = `${releases}/.incoming-${stamp}`;
  const upload = `set -eu; rm -rf ${releases}/.incoming-*; mkdir -p ${incoming}; tar -xf - -C ${incoming}; mv ${incoming} ${releases}/${stamp}`;
  const activate = `bash ${releases}/${stamp}/activate.sh`;
  return {
    upload: { command: 'ssh', args: [settings.host, upload], stdin: 'the release as a tar stream' },
    activate: { command: 'ssh', args: [...(tty ? ['-t'] : []), settings.host, activate] },
    health: `http://127.0.0.1:${settings.port}/healthz`,
  };
}

const quote = (arg) => (/^[A-Za-z0-9._/:=@~-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`);
export const showCommand = (step) => [step.command, ...step.args.map(quote)].join(' ');

// ---------------------------------------------------------------------------------------------
// The tar stream (POSIX ustar, PAX for long names), written here so the upload needs no tar on this PC.
// ---------------------------------------------------------------------------------------------

const BLOCK = 512;

function octal(value, width) {
  return `${value.toString(8).padStart(width - 1, '0')}\0`;
}

function header(name, { size = 0, mode = 0o644, mtime = 0, type = '0' } = {}) {
  const block = Buffer.alloc(BLOCK);
  const raw = Buffer.from(name, 'utf8');
  let base = raw;
  let prefix = Buffer.alloc(0);
  if (raw.length > 100) {
    // ustar's prefix/name split at a slash, when it fits.
    const cut = name.lastIndexOf('/', name.length - 1);
    const p = cut > 0 ? Buffer.from(name.slice(0, cut), 'utf8') : null;
    const n = cut > 0 ? Buffer.from(name.slice(cut + 1), 'utf8') : null;
    if (p && n && p.length <= 155 && n.length <= 100 && n.length > 0) {
      prefix = p;
      base = n;
    } else base = raw.subarray(0, 100);
  }
  base.copy(block, 0);
  block.write(octal(mode, 8), 100, 'ascii');
  block.write(octal(0, 8), 108, 'ascii');
  block.write(octal(0, 8), 116, 'ascii');
  block.write(octal(size, 12), 124, 'ascii');
  block.write(octal(Math.floor(mtime), 12), 136, 'ascii');
  block.write('        ', 148, 'ascii');
  block.write(type, 156, 'ascii');
  block.write('ustar\u000000', 257, 'ascii');
  block.write('root', 265, 'ascii');
  block.write('root', 297, 'ascii');
  prefix.copy(block, 345);
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'ascii');
  return block;
}

const padding = (size) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

/** A PAX record `"<len> path=<name>\n"`, its length counting itself. */
function paxRecord(key, value) {
  const body = ` ${key}=${value}\n`;
  let length = Buffer.byteLength(body) + 1;
  while (String(length).length + Buffer.byteLength(body) !== length) length = String(length).length + Buffer.byteLength(body);
  return `${length}${body}`;
}

function needsPax(name) {
  const raw = Buffer.from(name, 'utf8');
  if (raw.length !== name.length) return true;
  if (raw.length <= 100) return false;
  const cut = name.lastIndexOf('/');
  return !(cut > 0 && cut <= 155 && raw.length - cut - 1 <= 100 && raw.length - cut - 1 > 0);
}

/** Every entry of a tar of `dir` (sorted, folders first in each folder; `.sh` files executable), as buffers. */
export function* tarChunks(dir) {
  function* entry(name, options) {
    if (needsPax(name)) {
      const record = Buffer.from(paxRecord('path', name), 'utf8');
      yield header(`PaxHeader/${name.slice(-80).replace(/^\/+/, '')}`, { size: record.length, type: 'x', mtime: options.mtime });
      yield record;
      yield padding(record.length);
    }
    yield header(name, options);
  }
  function* walk(folder, prefix) {
    const entries = readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const item of entries) {
      const full = path.join(folder, item.name);
      const name = prefix ? `${prefix}/${item.name}` : item.name;
      const stat = statSync(full);
      if (item.isDirectory()) {
        yield* entry(`${name}/`, { mode: 0o755, mtime: stat.mtimeMs / 1000, type: '5' });
        yield* walk(full, name);
      } else if (item.isFile()) {
        yield* entry(name, { size: stat.size, mode: name.endsWith('.sh') ? 0o755 : 0o644, mtime: stat.mtimeMs / 1000, type: '0' });
        const bytes = readFileSync(full);
        yield bytes;
        yield padding(bytes.length);
      }
    }
  }
  yield* walk(dir, '');
  yield Buffer.alloc(BLOCK * 2);
}

/** The tar's size and SHA-256 without writing it anywhere. */
export function tarSummary(dir) {
  const hash = createHash('sha256');
  let bytes = 0;
  for (const chunk of tarChunks(dir)) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { bytes, sha256: hash.digest('hex') };
}

// ---------------------------------------------------------------------------------------------
// The checks of the build.
// ---------------------------------------------------------------------------------------------

const TEXT_FILE = /\.(html|js|mjs|css|json|webmanifest|txt|xml|svg)$|^_headers$/;

/** Files of the built app that name `origin` (the build should name no web origin of its own). */
export function filesNaming(dir, origin) {
  const found = [];
  const walk = (folder, prefix) => {
    for (const item of readdirSync(folder, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) walk(path.join(folder, item.name), rel);
      else if (TEXT_FILE.test(item.name) && readFileSync(path.join(folder, item.name), 'utf8').includes(origin)) found.push(rel);
    }
  };
  walk(dir, '');
  return found;
}

/** Whether the game origin's built `_headers` lets `origin` frame its games (every frame-ancestors names it). */
export function gamesAllowFraming(headersText, origin) {
  const lists = [...headersText.matchAll(/frame-ancestors ([^;\n]*)/g)].map((m) => (m[1] ?? '').trim().split(/\s+/));
  const framed = lists.filter((list) => !list.includes("'none'"));
  return framed.length > 0 && framed.every((list) => list.includes(origin));
}

// ---------------------------------------------------------------------------------------------
// The deploy.
// ---------------------------------------------------------------------------------------------

function fail(message) {
  console.error(`deploy-server: ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  // npm.cmd needs a shell on Windows: one command line then (the arguments here are fixed words).
  const viaShell = process.platform === 'win32' && command.endsWith('.cmd');
  const result = viaShell
    ? spawnSync([command, ...args].join(' '), { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], shell: true, ...options })
    : spawnSync(command, args, { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], ...options });
  return result.status === 0;
}

/** Copies a text file into the release with Unix line ends (the server's bash and compose read them). */
function copyText(from, to) {
  writeFileSync(to, readFileSync(from, 'utf8').replace(/\r\n/g, '\n'));
}

function gitCommit() {
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  return { commit: head.status === 0 ? head.stdout.trim() : '', dirty: status.status === 0 ? status.stdout.trim().length > 0 : true };
}

export function countFiles(dir) {
  let files = 0;
  let bytes = 0;
  const walk = (folder) => {
    for (const item of readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, item.name);
      if (item.isDirectory()) walk(full);
      else {
        files++;
        bytes += statSync(full).size;
      }
    }
  };
  walk(dir);
  return { files, bytes };
}

/**
 * The release folder `target` (emptied first): compose.yml, activate.sh and the env templates from infra/server, the
 * `.env` of public values and release.json, web/ (the host's Dockerfile, its bundle, the built app as site/) and review/
 * (its Dockerfile and bundle). Text files get Unix line ends. `webDist`, `serverBundle` and `reviewBundle` are the built
 * parts; the rest comes from the repository (`root`).
 */
export function assembleRelease(target, { root = ROOT, stamp, commit = '', dirty = false, settings, gamesOrigin, mediaOrigin, supabaseUrl, bucket, webDist, serverBundle, reviewBundle }) {
  rmSync(target, { recursive: true, force: true });
  for (const folder of ['web/dist', 'review/dist', 'env']) mkdirSync(path.join(target, folder), { recursive: true });
  copyText(path.join(root, 'infra', 'server', 'compose.yml'), path.join(target, 'compose.yml'));
  copyText(path.join(root, 'infra', 'server', 'activate.sh'), path.join(target, 'activate.sh'));
  for (const name of ['web.env.example', 'review.env.example']) copyText(path.join(root, 'infra', 'server', name), path.join(target, 'env', name));
  writeFileSync(
    path.join(target, '.env'),
    releaseEnv({
      SAP_RELEASE: stamp,
      SAP_PORT: settings.port,
      SAP_ENV_DIR: settings.envDir,
      SAP_KEEP: settings.keep,
      SAP_WEB_ORIGIN: settings.origin,
      SAP_GAMES_ORIGIN: gamesOrigin,
      SAP_MEDIA_ORIGIN: mediaOrigin,
      SUPABASE_URL: supabaseUrl,
      R2_BUCKET: bucket,
    }),
  );
  writeFileSync(path.join(target, 'release.json'), `${JSON.stringify({ stamp, commit, dirty, origin: settings.origin, gamesOrigin }, null, 2)}\n`);
  copyText(path.join(root, 'apps', 'server', 'Dockerfile'), path.join(target, 'web', 'Dockerfile'));
  copyText(path.join(root, 'apps', 'server', '.dockerignore'), path.join(target, 'web', '.dockerignore'));
  cpSync(serverBundle, path.join(target, 'web', 'dist', 'server.mjs'));
  cpSync(webDist, path.join(target, 'web', 'site'), { recursive: true });
  copyText(path.join(root, 'tools', 'review', 'Dockerfile'), path.join(target, 'review', 'Dockerfile'));
  copyText(path.join(root, 'tools', 'review', '.dockerignore'), path.join(target, 'review', '.dockerignore'));
  cpSync(reviewBundle, path.join(target, 'review', 'dist', 'review-worker.mjs'));
  // Part 5b: the six preview music tracks the bundle step put beside the bundle (the image copies them in).
  cpSync(path.join(path.dirname(reviewBundle), 'preview-music'), path.join(target, 'review', 'dist', 'preview-music'), { recursive: true });
  return countFiles(target);
}

/** The plan's lines, as the deploy prints them. */
export function describePlan(settings, stamp, plan) {
  return [
    `  1. upload    ${showCommand(plan.upload)}   < ${plan.upload.stdin}`,
    `  2. activate  ${showCommand(plan.activate)}`,
    `     activate.sh: current -> releases/${stamp}; sudo docker compose up -d --build (web on 127.0.0.1:${settings.port}, review);`,
    `     curl ${plan.health} until it answers release ${stamp}, else back to the previous release; keeps ${settings.keep} releases`,
  ];
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const skipBuild = argv.includes('--skip-build');
  const unknown = argv.filter((a) => !['--dry-run', '--skip-build'].includes(a));
  if (unknown.length) fail(`unknown flags: ${unknown.join(' ')} (--dry-run, --skip-build)`);

  const deploy = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8'));
  const checked = serverSettings(deploy, { dryRun });
  for (const warning of checked.warnings) console.warn(`deploy-server: WARNING ${warning}${dryRun ? ' (a real deploy refuses it)' : ''}`);
  if (!checked.settings) fail(`infra/deploy.json:\n  ${checked.problems.join('\n  ')}`);
  const settings = checked.settings;
  const webDist = path.join(ROOT, deploy.web.dist);
  const apiConfig = readFileSync(path.join(ROOT, 'apps', 'api', 'wrangler.toml'), 'utf8');
  const supabaseUrl = /^SUPABASE_URL\s*=\s*"(https:\/\/[^"/]+)\/?"/m.exec(apiConfig)?.[1];
  if (!supabaseUrl) fail('apps/api/wrangler.toml names no SUPABASE_URL under [vars]');
  // Where the media bucket is read in public (the picture of a creator's game under a shared link): the game origin's config names it.
  const mediaOrigin = /^MEDIA_ORIGIN\s*=\s*"(https:\/\/[^"/]+)\/?"/m.exec(readFileSync(path.join(ROOT, 'apps', 'games', 'wrangler.toml'), 'utf8'))?.[1];
  if (!mediaOrigin) fail('apps/games/wrangler.toml names no MEDIA_ORIGIN under [vars]');
  const { commit, dirty } = gitCommit();
  const stamp = releaseStamp(new Date(), commit);
  console.log(`deploy-server: release ${stamp}${dirty ? ' (uncommitted changes included)' : ''} for ${settings.origin} on ${settings.host}:${settings.root}, port 127.0.0.1:${settings.port}`);
  // The plan first, so a dry run always shows it, even when the build below stops.
  const plan = remotePlan(settings, stamp, { tty: process.stdin.isTTY === true });
  console.log(`deploy-server: the remote plan${dryRun ? ' (NOT run: --dry-run; nothing connects)' : ', once the release is built'}:`);
  for (const line of describePlan(settings, stamp, plan)) console.log(line);

  // 1. The web app, as for Pages (built and checked by deploy.mjs; it uploads nothing with --dry-run).
  console.log(`\ndeploy-server: node scripts/deploy.mjs --dry-run --only=web${skipBuild ? ' --skip-build' : ''}`);
  if (!run(process.execPath, ['scripts/deploy.mjs', '--dry-run', '--only=web', ...(skipBuild ? ['--skip-build'] : [])])) fail('the web build or its checks failed (above)');
  const naming = filesNaming(webDist, deploy.web.origin);
  if (naming.length) fail(`the built app names the Pages origin ${deploy.web.origin} (${naming.slice(0, 5).join(', ')}): it would not work at ${settings.origin}`);
  console.log(`deploy-server: the built app names no web origin of its own: it serves ${settings.origin} as it is`);
  if (!readFileSync(path.join(webDist, '_headers'), 'utf8').includes(mediaOrigin)) console.warn(`deploy-server: WARNING the built app reads no media from ${mediaOrigin} (apps/games/wrangler.toml MEDIA_ORIGIN): a shared link of a creator's game would show no picture`);
  const gamesHeaders = path.join(ROOT, deploy.games.dist, '_headers');
  if (!existsSync(gamesHeaders) || !gamesAllowFraming(readFileSync(gamesHeaders, 'utf8'), settings.origin)) {
    console.warn(`deploy-server: WARNING the game origin's last build (${deploy.games.dist}/_headers) does not let ${settings.origin} frame its games: deploy the games with that origin first (docs/server.md "The address")`);
  }

  // 2. The host and the review, bundled; the host checked against the built app.
  console.log('\ndeploy-server: npm run bundle -w @sap/server');
  if (!run(NPM, ['run', 'bundle', '-w', '@sap/server'])) fail('the host bundle failed');
  const serverBundle = path.join(ROOT, 'apps', 'server', 'dist', 'server.mjs');
  // With the two public addresses of the release, so what a shared link shows is made ready here too (its log counts the pictures).
  if (!run(process.execPath, [serverBundle, '--check', `--site=${webDist}`], { env: { PATH: process.env.PATH ?? '', SYSTEMROOT: process.env.SYSTEMROOT ?? '', ...(settings.placeholder ? {} : { SAP_WEB_ORIGIN: settings.origin, SAP_MEDIA_ORIGIN: mediaOrigin }) } })) fail('server.mjs --check refused the built app (above)');
  console.log('\ndeploy-server: npm run bundle -w @sap/review');
  if (!run(NPM, ['run', 'bundle', '-w', '@sap/review'])) fail('the review bundle failed');
  const reviewBundle = path.join(ROOT, 'tools', 'review', 'dist', 'review-worker.mjs');

  // 3. The release folder.
  const size = assembleRelease(RELEASE_DIR, { stamp, commit, dirty, settings, gamesOrigin: deploy.games.origin, mediaOrigin, supabaseUrl, bucket: deploy.r2.bucket, webDist, serverBundle, reviewBundle });
  const tar = tarSummary(RELEASE_DIR);
  console.log(`\ndeploy-server: the release is in ${path.relative(ROOT, RELEASE_DIR)}: ${size.files} files, ${mb(size.bytes)}; as a tar ${mb(tar.bytes)} (sha256 ${tar.sha256.slice(0, 16)}...)`);
  if (dryRun) {
    console.log('deploy-server: --dry-run, nothing uploaded, nothing changed on the server (the plan is above)');
    return;
  }

  // The games go up first: a game sent with an engine the game origin does not have is refused, and a song that is not there is silence.
  const songs = JSON.parse(readFileSync(path.join(ROOT, 'packages', 'mminer', 'src', 'library', 'songs.json'), 'utf8')).map((s) => s.file);
  const missing = await missingOnGames(deploy.games.origin, [currentRuntime().name, ...songs], stamp);
  if (missing.length) fail(`the game origin does not have ${missing.length} of the files this app needs (${missing.slice(0, 5).join(', ')}): deploy the games first (npm run deploy -- --only=games)`);
  console.log(`deploy-server: the game origin has the engine and the ${songs.length} songs this app names`);

  // 4. The remote steps.
  console.log(`\ndeploy-server: uploading to ${settings.host}`);
  const upload = spawn(plan.upload.command, plan.upload.args, { cwd: ROOT, stdio: ['pipe', 'inherit', 'inherit'] });
  const uploaded = new Promise((resolve) => upload.on('close', (code) => resolve(code === 0)));
  await pipeline(Readable.from(tarChunks(RELEASE_DIR)), upload.stdin).catch(() => undefined);
  if (!(await uploaded)) fail('the upload failed (nothing was switched on the server)');
  console.log(`\ndeploy-server: activating ${stamp} (sudo may ask the server password)`);
  const activate = spawnSync(plan.activate.command, plan.activate.args, { cwd: ROOT, stdio: 'inherit' });
  if (activate.status !== 0) fail(`activate.sh failed: the server runs the previous release if there was one (docs/server.md "Rollback")`);
  console.log(`\ndeploy-server: done. ${settings.origin} serves release ${stamp} (once the tunnel's hostname rule exists: docs/server.md)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => fail(error instanceof Error ? error.message : String(error)));
}
