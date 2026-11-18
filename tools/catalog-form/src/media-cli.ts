import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, builtLibrary, checkLibrary } from '@sap/assets';
import { MEDIA_CACHE_CONTROL, MEDIA_MANIFEST_FILE, mediaBaseOf } from '@sap/shared';
import { CATALOG_DEFINITIONS } from './definitions';
import { buildCatalog, checkCatalog } from './form';
import { writeMediaManifest } from './media/check';
import { buildMediaManifest, collectMedia, sizeText, planUpload, type MediaFile, type Presence } from './media/plan';
import { createR2Client, eachLimit, parseEnvFile, readR2Env } from './media/r2';

// `npm run media:upload [-- --dry-run]` (step 28): puts the catalog's preview clips, stills and posters
// and the asset library's pictures and sounds in the R2 bucket under content-hashed keys, then writes
// apps/web/public/catalog/media.json (local path → key), which the app and the player read when the build
// has VITE_MEDIA_BASE. Idempotent: every key is HEAD-checked first and only the missing ones are PUT
// (a key holding other bytes stops the run: nothing is ever overwritten or deleted). The R2 key comes
// from the ROOT .env.local and is never printed. `--dry-run` lists what would be uploaded and writes
// nothing (with the key it still HEAD-checks, read only; without it, it lists every file).

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CATALOG_DIR = join(ROOT, 'apps', 'web', 'public', 'catalog');
const deploy = JSON.parse(readFileSync(join(ROOT, 'infra', 'deploy.json'), 'utf8')) as { web: { origin: string }; r2: { bucket: string } };
const dryRun = process.argv.includes('--dry-run');

function fail(message: string): never {
  console.error(`media: ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  // 1. The catalog and the library as the definitions make them: never upload a stale disk.
  const built = buildCatalog(CATALOG_DEFINITIONS);
  const library = builtLibrary();
  const floor = [...checkLibrary(LIBRARY_DIR, library), ...checkCatalog(CATALOG_DIR, built)];
  if (floor.length) fail(`the catalog or the library differs from its definitions (${floor.length} problems): run npm run catalog:check first`);
  const files = collectMedia(built.entries, library.library, { catalogDir: CATALOG_DIR, libraryDir: LIBRARY_DIR });
  const keys = new Set(files.map((f) => f.key)).size;
  console.log(`media: ${files.length} files (${keys} keys), ${sizeText(files.reduce((s, f) => s + f.bytes, 0))}, for bucket ${deploy.r2.bucket}`);

  // 2. The key, never echoed.
  const env = readR2Env(join(ROOT, '.env.local'), deploy.r2.bucket);
  if (!env.ok) {
    if (!dryRun) fail(env.problem);
    console.log(`media: --dry-run without the bucket (${env.problem}): every file listed, none checked`);
    for (const file of files) console.log(`  ? ${file.key} (${sizeText(file.bytes)}, ${file.type})`);
    return;
  }
  const client = createR2Client(env.env);

  // 3. HEAD every key, then plan.
  const presence = new Map<string, Presence>();
  const unique = [...new Map(files.map((f) => [f.key, f])).values()];
  await eachLimit(unique, 8, async (file) => void presence.set(file.key, await client.head(file.key)));
  const plan = planUpload(files, (key) => presence.get(key) ?? { present: false });
  console.log(`media: ${plan.present.length} already in the bucket, ${plan.upload.length} to upload (${sizeText(plan.uploadBytes)})`);
  if (plan.conflicts.length) {
    for (const file of plan.conflicts) console.error(`  ! ${file.key}: the bucket holds other bytes under this key (${file.path})`);
    fail(`${plan.conflicts.length} keys hold other bytes; nothing was uploaded and nothing is overwritten`);
  }
  if (dryRun) {
    for (const file of plan.upload) console.log(`  + ${file.key} (${sizeText(file.bytes)}, ${file.type}) from ${file.path}`);
    console.log(`media: --dry-run, nothing uploaded, ${MEDIA_MANIFEST_FILE} not written`);
    return;
  }

  // 4. Upload what is missing (Content-Type, the immutable Cache-Control, the SHA-256 as metadata).
  let sent = 0;
  await eachLimit(plan.upload, 4, async (file: MediaFile) => {
    await client.put(file, readFileSync(file.file));
    sent += 1;
    console.log(`  + ${file.key} (${sizeText(file.bytes)}, ${file.type}) [${sent}/${plan.upload.length}]`);
  });

  // 5. The manifest: every file is in the bucket now.
  const written = writeMediaManifest(CATALOG_DIR, buildMediaManifest(files));
  console.log(`media: uploaded ${plan.upload.length} objects (${sizeText(plan.uploadBytes)}), skipped ${plan.present.length}; ${MEDIA_MANIFEST_FILE} ${written ? 'written' : 'unchanged'}`);

  // 6. One object per kind from the public address, as a browser on the web origin asks for it.
  const media = mediaBaseOf(parseEnvFile(readFileSync(join(ROOT, 'apps', 'web', '.env.local'), 'utf8')).VITE_MEDIA_BASE);
  if (media) {
    for (const role of ['clip', 'still', 'poster', 'library'] as const) {
      const file = files.find((f) => f.role === role);
      if (!file) continue;
      const response = await fetch(`${media.base}/${file.key}`, { method: 'HEAD', headers: { Origin: deploy.web.origin } });
      const type = response.headers.get('content-type') ?? '';
      const cache = response.headers.get('cache-control') ?? '';
      const cors = response.headers.get('access-control-allow-origin') ?? '';
      const ok = response.status === 200 && type === file.type && cache === MEDIA_CACHE_CONTROL && cors === deploy.web.origin;
      console.log(`  ${ok ? 'ok' : 'NOT OK'} public ${file.key}: ${response.status}, ${type || 'no type'}, ${cache === MEDIA_CACHE_CONTROL ? 'immutable' : `cache "${cache}"`}, CORS ${cors === deploy.web.origin ? 'for the web origin' : `"${cors}"`}`);
      if (!ok) process.exitCode = 1;
    }
  } else console.log('media: no VITE_MEDIA_BASE in apps/web/.env.local, the public address was not checked');

  // 7. What the bucket holds in all (older objects of re-recorded clips included).
  const total = await client.list();
  console.log(`media: the bucket holds ${total.count} objects, ${sizeText(total.bytes)} (${total.bytes} bytes)`);
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
