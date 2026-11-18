// Step 37: `npm run photo:secret` sets the photo check function's Pages secrets on the web project
// (infra/deploy.json `web.project`), then prints the SQL that lets that secret record verdicts in Supabase.
//
// - SUPABASE_PUBLISHABLE_KEY: the browser key of apps/web/.env.local (the function calls Supabase with it,
//   always beside the player's own token). Refused if it looks like a secret key.
// - PHOTO_CHECK_SECRET: 32 random bytes made here and piped straight into Wrangler: never printed, never
//   written to a file. Supabase keeps only its SHA-256 (`private.photo_check_secrets`), which the printed
//   SQL inserts (paste it into the dev project's SQL editor; a hash is not the secret).
//
// Flags: `--key-only` sets the publishable key alone (no new secret). A new secret is a ROTATION: run this,
// apply the printed insert, `npm run deploy` (Pages reads secrets at deploy), check with
// `npm run check:photos`, then apply the printed delete so only the new hash is accepted. docs/deploy.md.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8'));
const API_DIR = path.join(ROOT, 'apps', 'api');
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const keyOnly = process.argv.includes('--key-only');

function fail(message) {
  console.error(`photo:secret: ${message}`);
  process.exit(1);
}

/** KEY=VALUE lines of apps/web/.env.local (the deploy script's rules). */
function envValue(name) {
  const text = readFileSync(path.join(ROOT, 'apps', 'web', '.env.local'), 'utf8');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^export\s+/, '');
    const at = line.indexOf('=');
    if (!line || line.startsWith('#') || at < 1 || line.slice(0, at).trim() !== name) continue;
    let value = line.slice(at + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    return value;
  }
  return '';
}

/** One Pages secret, its value on Wrangler's stdin (never on a command line, never echoed). */
function put(name, value) {
  const result = spawnSync(`${NPX} wrangler pages secret put ${name} --project-name ${CONFIG.web.project}`, { cwd: API_DIR, shell: true, input: value, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  if (result.status !== 0) fail(`wrangler could not set ${name} (is it signed in? npx wrangler login): ${(result.stderr || result.stdout || '').split('\n').filter((l) => /error/i.test(l)).slice(0, 3).join(' ')}`);
  console.log(`photo:secret: ${name} set on the Pages project ${CONFIG.web.project}`);
}

const key = envValue('VITE_SUPABASE_PUBLISHABLE_KEY');
if (!key) fail('apps/web/.env.local has no VITE_SUPABASE_PUBLISHABLE_KEY');
if (key.startsWith('sb_secret_') || /service_role/.test(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8'))) fail('VITE_SUPABASE_PUBLISHABLE_KEY looks like a SECRET key: only the publishable key may be used');
put('SUPABASE_PUBLISHABLE_KEY', key);

if (!keyOnly) {
  const secret = randomBytes(32).toString('base64url');
  put('PHOTO_CHECK_SECRET', secret);
  const hash = createHash('sha256').update(secret, 'utf8').digest('hex');
  console.log('\nphoto:secret: apply in the Supabase SQL editor (the hash only: the secret itself is in the Pages project alone):\n');
  console.log(`insert into private.photo_check_secrets (hash, note) values ('${hash}', 'set ${new Date().toISOString().slice(0, 10)}') on conflict (hash) do nothing;`);
  console.log('\nphoto:secret: then npm run deploy (Pages reads secrets at deploy) and npm run check:photos; once it passes, retire older secrets:\n');
  console.log(`delete from private.photo_check_secrets where hash <> '${hash}';`);
}
