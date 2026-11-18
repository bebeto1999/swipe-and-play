import { libraryEntries } from '@sap/templates';
import { LIBRARY_DIR, checkLibrary, writeLibrary } from './disk';
import { buildLibrary } from './library';

// The asset library's command line. `npm run library` (root) writes apps/web/public/library from the
// generators in this package; `--check` only reports how the disk differs and exits 1 when it does.
// `npm run catalog` writes the library too (the catalog's games point into it).
const check = process.argv.includes('--check') || process.env.LIBRARY_CHECK === '1';
const built = buildLibrary();
const entries = libraryEntries(built.library);
const kb = (bytes: number) => `${Math.round(bytes / 102.4) / 10} KB`;
const total = entries.reduce((sum, e) => sum + e.bytes, 0);
const perTemplate = Object.entries(built.library.templates)
  .map(([id, slots]) => `${id} ${Object.values(slots).flat().length}`)
  .join(', ');
const summary = `${entries.length} entries (${perTemplate}), ${kb(total)}`;

if (check) {
  const problems = checkLibrary(LIBRARY_DIR, built);
  if (problems.length === 0) console.log(`library up to date: ${summary}`);
  else {
    console.error(`library out of date (${problems.length}):\n${problems.join('\n')}\nrun: npm run library`);
    process.exitCode = 1;
  }
} else {
  const report = writeLibrary(LIBRARY_DIR, built);
  console.log(`library: ${summary} in ${LIBRARY_DIR}`);
  console.log(`written ${report.written.length}, unchanged ${report.unchanged.length}, removed ${report.removed.length}`);
  for (const path of report.removed) console.log(`  - ${path}`);
}
