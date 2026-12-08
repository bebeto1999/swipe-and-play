import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ffmpegStatic from 'ffmpeg-static';
import { packageBuild, PackageError } from './package';
import { formatReport } from './report';

// `npm run sap:package -- <build folder | build.zip> --id <id> --title "<title>" --creator "<name>"
//   --moods <mood,mood> --length short|medium --category timing|runner|physics|quiz|story
//   [--source submitted|licensed] [--out <folder>] [--shared <folder>] [--to-games] [--no-clip] [--no-compare] [--force]`
// (step 40, docs/sdk.md "Packaging"): runs the checker; a build that passed (warnings allowed) becomes a
// folder ready to publish under <out>/<id>/ (default sap-packages/ at the repo root, git-ignored): the
// build untouched, its validated `submitted` catalog entry (the catalog form's external kind, with the
// checker's handleMode), a stand-in poster, the preview clip recorded from the build's own preview mode,
// the definition to add to the catalog and the checker's report. `--to-games` also copies the build into
// apps/games/public/builds/<id>/. `--shared` serves a folder at the game origin's `/assets/` while checking
// and recording (an mMiner build's shared runtime); it is not packaged. Exit 0 packaged, 1 the checker failed
// it, 2 a usage error.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const args = process.argv.slice(2).filter((a) => a !== '--');
const VALUED = new Set(['--id', '--title', '--creator', '--moods', '--length', '--category', '--source', '--out', '--shared']);
const valueOf = (flag: string) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUED.has(args[i - 1] ?? ''));
const usage = 'usage: npm run sap:package -- <build folder | build.zip> --id <id> --title "<title>" --creator "<name>" --moods <mood,mood> --length short|medium --category timing|runner|physics|quiz|story [--source submitted|licensed] [--out <folder>] [--shared <folder>] [--to-games] [--no-clip] [--no-compare] [--force]';
const id = valueOf('--id');
const title = valueOf('--title');
const creator = valueOf('--creator');
const moods = valueOf('--moods');
const length = valueOf('--length');
const category = valueOf('--category');
const source = valueOf('--source') ?? 'submitted';
if (positional.length !== 1 || !id || !title || !creator || !moods || !length || !category || (source !== 'submitted' && source !== 'licensed')) {
  console.error(usage);
  process.exit(2);
}
const base = process.env.INIT_CWD ?? process.cwd();
const ffmpeg = process.env.FFMPEG_PATH ?? ffmpegStatic ?? undefined;
try {
  const result = await packageBuild({
    build: resolve(base, positional[0] ?? ''),
    id,
    title,
    creator,
    moods: moods.split(',').map((m) => m.trim()).filter(Boolean),
    length,
    category,
    source,
    out: valueOf('--out') ? resolve(base, valueOf('--out') ?? '') : join(ROOT, 'sap-packages'),
    clip: !args.includes('--no-clip'),
    ffmpeg: ffmpeg && existsSync(ffmpeg) ? ffmpeg : undefined,
    toGames: args.includes('--to-games') ? join(ROOT, 'apps', 'games', 'public', 'builds') : undefined,
    force: args.includes('--force'),
    compare: !args.includes('--no-compare'),
    shared: valueOf('--shared') ? resolve(base, valueOf('--shared') ?? '') : null,
    log: (line) => console.log(line),
  });
  process.stdout.write(formatReport(result.report));
  console.log(`\nPackaged ${id} in ${result.dir}${result.report.handleMode ? ' (handleMode: true)' : ''}${result.clip ? `; clip window ${result.clip.window.from} to ${result.clip.window.to} s` : ''}`);
  if (result.games) console.log(`The build is on the game origin's folder: ${result.games}`);
  console.log('Publish: see package.json in the package (definition.json goes into EXTERNAL_DEFINITIONS; catalog files and clip; npm run catalog, media:upload, deploy).');
} catch (error) {
  if (error instanceof PackageError) {
    if (error.report) process.stdout.write(formatReport(error.report));
    console.error(`sap:package: ${error.message}`);
    process.exit(error.report ? 1 : 2);
  }
  throw error;
}
