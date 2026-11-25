import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { IMAGE_LOOK_IDS, type ImageLookId } from '@sap/assets';
import { packWeight } from '@sap/deck/atlas';
import { bytesWords } from '@sap/deck/art';
import { buildPack, type BuiltPack } from './build';
import { buildSheetPack } from './fromSheets';
import { PACKS_DIR, checkPacks, writeIndex, writePack } from './disk';
import { contactSheetHtml } from './sheet';
import { openShell } from './shell';
import { SHEETS_DIR, readRecipe, recipeDirs, recipeNameProblems, recipePrompt } from './recipe';
import { buildDerivedPack, deriveDirs, deriveNameProblems } from './derive';

// The packs' command line (v2.0 step 7). `npm run packs` (root) builds every library look into a pack under
// apps/web/public/packs and writes the index; `npm run packs:check` checks what is on disk and exits 1 on a problem.
// Options: `--only <id>[,<id>]` builds some packs; `--sheets <dir>` writes a contact sheet PNG per built pack.
// v2.0 step 8: the generated packs of packages/packs/sheets/<id>/ (recipe.json, sources.json, the saved sheets) are
// built too; `--from-sheets <dir>` builds only those (a recipe folder or a folder of them); `--prompt <dir> <file>`
// prints a sheet's prompt word for word.
const args = process.argv.slice(2);
const flag = (name: string): string | null => {
  const at = args.indexOf(name);
  return at >= 0 ? (args[at + 1] ?? null) : null;
};
const check = args.includes('--check') || process.env.PACKS_CHECK === '1';
/** A path argument, read from where `npm run` was typed (npm runs the workspace's script in its own folder). */
const pathArg = (path: string): string => resolve(process.env.INIT_CWD ?? process.cwd(), path);

function report(): boolean {
  const { packs, problems: onDisk } = checkPacks(PACKS_DIR);
  // v2.0 step 9: the saved recipes' names, themes and cell subjects carry no other game's name either.
  const problems = [...onDisk, ...recipeNameProblems(SHEETS_DIR), ...deriveNameProblems(SHEETS_DIR)];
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
  const promptOf = flag('--prompt');
  if (promptOf) {
    // `--prompt <sheets dir> <file>`: the prompt of one sheet of a recipe, word for word (what is sent and saved).
    const file = args[args.indexOf('--prompt') + 2] ?? 'anchor.png';
    const { text, key } = recipePrompt(readRecipe(pathArg(promptOf)), file);
    console.log(JSON.stringify({ key, length: text.length, text }, null, 2));
    return;
  }
  if (check) {
    if (!report()) process.exitCode = 1;
    return;
  }
  // Which packs: the library looks and every recipe folder under packages/packs/sheets, or `--from-sheets <dir>`
  // (one recipe folder, or a folder of them) alone; `--only` keeps some ids of either.
  const only = flag('--only')?.split(',').map((s) => s.trim());
  const fromSheets = flag('--from-sheets');
  const looks: ImageLookId[] = fromSheets ? [] : IMAGE_LOOK_IDS.filter((id) => !only || only.includes(id));
  const recipes = recipeDirs(fromSheets ? pathArg(fromSheets) : SHEETS_DIR).filter((dir) => !only || only.includes(basename(dir)));
  // v2.0 step 10: the derived packs (slots beside a base pack already on disk), built last so their bases are fresh.
  const derived = deriveDirs(fromSheets ? pathArg(fromSheets) : SHEETS_DIR).filter((dir) => !only || only.includes(basename(dir)));
  if (looks.length + recipes.length + derived.length === 0) throw new Error('no pack to build (check --only and --from-sheets)');
  const sheets = flag('--sheets');
  const sheetsDir = sheets ? pathArg(sheets) : null;
  if (sheetsDir) mkdirSync(sheetsDir, { recursive: true });
  const shell = await openShell();
  const done = (id: string, built: BuiltPack, started: number) => {
    const written = writePack(PACKS_DIR, built);
    console.log(`${id.padEnd(14)} ${bytesWords(packWeight(built.manifest)).padStart(8)}  ${built.frames.length} frames on ${built.atlases.length} atlases, ${built.manifest.palette.length} colours  (written ${written.written.length}, unchanged ${written.unchanged.length}, removed ${written.removed.length}; ${((Date.now() - started) / 1000).toFixed(1)} s)`);
  };
  try {
    for (const id of looks) {
      const started = Date.now();
      const built = await buildPack(id, shell);
      done(id, built, started);
      if (sheetsDir) writeFileSync(join(sheetsDir, `${id}.png`), await shell.screenshot(await contactSheetHtml(built), 1180));
    }
    for (const dir of recipes) {
      const started = Date.now();
      const { built, report: cells, cuts } = await buildSheetPack(dir, shell);
      done(built.manifest.pack, built, started);
      for (const cut of cuts) console.log(`  ${cut.file}: keyed by ${cut.key}${cut.alpha ? '' : ` (drift ${cut.drift})`}, ${cut.specks} specks and ${cut.lines} drawn lines dropped`);
      for (const cell of cells.filter((c) => c.fate !== 'ok' && c.fate !== 'scenery')) console.log(`  ${cell.fate.padEnd(8)} ${cell.slot}.${cell.pose} (${cell.sheet} cell ${cell.cell}) ${cell.issues.join('; ')}`);
      if (sheetsDir) writeFileSync(join(sheetsDir, `${built.manifest.pack}.png`), await shell.screenshot(await contactSheetHtml(built, cells), 1180));
    }
    for (const dir of derived) {
      const started = Date.now();
      const built = await buildDerivedPack(dir, PACKS_DIR, shell);
      done(built.manifest.pack, built, started);
      if (sheetsDir) writeFileSync(join(sheetsDir, `${built.manifest.pack}.png`), await shell.screenshot(await contactSheetHtml(built), 1180));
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
