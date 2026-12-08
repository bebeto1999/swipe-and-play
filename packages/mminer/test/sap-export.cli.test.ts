/**
 * Not a test: writes Swipe & Play builds of the examples as zips, for the feed's checker and catalog.
 *
 *   SAP_EXPORT_DIR=<folder> [SAP_ONLY=minigolf,fruitdrop] npx vitest run test/sap-export.cli.test.ts
 *
 * Writes, per example: <id>.zip (self-contained: carries runtime.js, so sap:check runs it as is) and
 * <id>.json (its listing), <id>.review.json (what the feed's automated review reads: the creator's own
 * pictures with their sha256, checked against media/library/index.json, and every text players
 * see, see src/export/sap-review.ts); and in shared/: <id>.zip loading the engine from the game origin's
 * /assets/mminer-runtime-<sha8>.js (no runtime.js inside) plus that runtime file itself.
 *
 * Uses the built engine (dist-runtime/mminer-runtime.js: run the runtime build first), the SDK in
 * media/sdk/ and the library art in media/. Skipped when SAP_EXPORT_DIR is not set.
 */
import { it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXAMPLES } from '../src/examples';
import { usedAssetIds } from '../src/export/assets';
import { packSap, projectForFeed, sapListing, sharedRuntimeName } from '../src/export/swipeandplay';
import { sapReviewManifest } from '../src/export/sap-review';
import { mediaFile, RUNTIME_FILE } from './helpers/paths';

const OUT = process.env.SAP_EXPORT_DIR;
const ONLY = process.env.SAP_ONLY?.split(',').map((s) => s.trim()).filter(Boolean);

it.skipIf(!OUT)('exports Swipe & Play zips of the examples', async () => {
  const runtime = readFileSync(RUNTIME_FILE, 'utf8');
  const library = new Set((JSON.parse(readFileSync(mediaFile('library/index.json'), 'utf8')) as { files: Array<{ sha256: string }> }).files.map((x) => x.sha256));
  const sdk = readFileSync(mediaFile('sdk/sap-sdk.js'), 'utf8');
  const sha = createHash('sha256').update(runtime, 'utf8').digest('hex');
  const runtimeName = sharedRuntimeName(sha);
  const runtimeUrl = `/assets/${runtimeName}`;
  mkdirSync(join(OUT!, 'shared'), { recursive: true });
  writeFileSync(join(OUT!, 'shared', runtimeName), runtime);
  const report: Array<Record<string, unknown>> = [];
  for (const ex of EXAMPLES) {
    if (ONLY && !ONLY.includes(ex.id)) continue;
    const project = ex.make();
    const shipped = projectForFeed(project);
    const used = usedAssetIds(shipped);
    const assets: Record<string, Uint8Array> = {};
    for (const a of shipped.assets) {
      const url = a.meta.url;
      if (!used.has(a.id) || typeof url !== 'string') continue;
      const file = mediaFile(url);
      if (existsSync(file)) assets[a.id] = new Uint8Array(readFileSync(file));
    }
    const built = packSap(project, { runtime, sdk, assets });
    const shared = packSap(project, { runtime, sdk, assets, runtimeUrl });
    const listing = sapListing(projectForFeed(project), runtimeUrl);
    writeFileSync(join(OUT!, `${listing.id}.zip`), built.zip);
    writeFileSync(join(OUT!, 'shared', `${listing.id}.zip`), shared.zip);
    writeFileSync(join(OUT!, `${listing.id}.json`), `${JSON.stringify({ ...listing, runtimeSha256: sha }, null, 2)}\n`);
    writeFileSync(join(OUT!, `${listing.id}.review.json`), `${JSON.stringify(await sapReviewManifest(project, { assets, library }), null, 2)}\n`);
    report.push({
      id: listing.id, bytes: built.bytes, zip: built.zip.byteLength, sharedZip: shared.zip.byteLength,
      errors: built.checks.filter((c) => c.level === 'error').map((c) => c.text),
      warnings: built.checks.filter((c) => c.level === 'warn').map((c) => c.text),
    });
  }
  writeFileSync(join(OUT!, 'report.json'), JSON.stringify({ runtime: runtimeName, runtimeSha256: sha, games: report }, null, 2));
}, 600_000);
