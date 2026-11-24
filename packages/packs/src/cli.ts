import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IMAGE_LOOK_IDS, isImageLook, type ImageLookId } from '@sap/assets';
import { packWeight } from '@sap/deck/atlas';
import { bytesWords } from '@sap/deck/art';
import { buildPack } from './build';
import { PACKS_DIR, checkPacks, writeIndex, writePack } from './disk';
import { contactSheetHtml } from './sheet';
import { openShell } from './shell';

// The packs' command line (v2.0 step 7). `npm run packs` (root) builds every library look into a pack under
// apps/web/public/packs and writes the index; `npm run packs:check` checks what is on disk and exits 1 on a problem.
// Options: `--only <id>[,<id>]` builds some packs; `--sheets <dir>` writes a contact sheet PNG per built pack.
const args = process.argv.slice(2);
const flag = (name: string): string | null => {
  const at = args.indexOf(name);
  return at >= 0 ? (args[at + 1] ?? null) : null;
};
const check = args.includes('--check') || process.env.PACKS_CHECK === '1';

function report(): boolean {
  const { packs, problems } = checkPacks(PACKS_DIR);
  for (const pack of packs) {
    const atlases = pack.manifest.atlases.reduce((n, a) => n + a.bytes, 0);
    const sounds = (pack.manifest.sounds ?? []).reduce((n, s) => n + s.bytes, 0);
    console.log(`${pack.id.padEnd(12)} ${bytesWords(pack.weight).padStart(8)}  atlases ${bytesWords(atlases).padStart(7)}  sounds ${bytesWords(sounds).padStart(7)}  ${pack.manifest.slots.length} slots, ${pack.manifest.palette.length} colours${pack.problems.length ? `  PROBLEMS ${pack.problems.length}` : ''}`);
  }
  if (problems.length) {
    console.error(`packs: ${problems.length} problem(s):\n${problems.join('\n')}`);
    return false;
  }
  console.log(`packs up to date: ${packs.length} packs, ${bytesWords(packs.reduce((n, p) => n + p.weight, 0))} in ${PACKS_DIR}`);
  return true;
}

async function main(): Promise<void> {
  if (check) {
    if (!report()) process.exitCode = 1;
    return;
  }
  const only = flag('--only');
  const ids: ImageLookId[] = only ? only.split(',').map((s) => s.trim()).filter(isImageLook) : [...IMAGE_LOOK_IDS];
  const sheets = flag('--sheets');
  if (sheets) mkdirSync(sheets, { recursive: true });
  const shell = await openShell();
  try {
    for (const id of ids) {
      const started = Date.now();
      const built = await buildPack(id, shell);
      const written = writePack(PACKS_DIR, built);
      console.log(`${id.padEnd(12)} ${bytesWords(packWeight(built.manifest)).padStart(8)}  ${built.frames.length} frames on ${built.atlases.length} atlases, ${built.manifest.palette.length} colours  (written ${written.written.length}, unchanged ${written.unchanged.length}, removed ${written.removed.length}; ${((Date.now() - started) / 1000).toFixed(1)} s)`);
      if (sheets) writeFileSync(join(sheets, `${id}.png`), await shell.screenshot(await contactSheetHtml(built), 1180));
    }
  } finally {
    await shell.close();
  }
  writeIndex(PACKS_DIR);
  if (!report()) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
