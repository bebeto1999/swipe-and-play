// Writes media/library/index.json: every file of mMiner's art library with its sha256 and size.
// The Swipe & Play review treats a picture or model in a feed build as library art only when its
// hash is on this list (anything else is the creator's own and goes through the photo check), so the
// list ships with the library. Run after adding or changing library files: npm run library:index
// (test/own-pictures.test.ts fails while the list is out of date).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '..', 'media');
const root = join(publicDir, 'library');
const OUT = 'index.json';

/** Every file under media/library (but the list itself), as served paths: library/pack/coin.webp. */
function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else if (!(dir === root && e.name === OUT)) out.push(full);
  }
  return out;
}

const files = walk(root)
  .map((full) => {
    const bytes = readFileSync(full);
    return { file: relative(publicDir, full).split('\\').join('/'), sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  })
  .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));

// One file per line: small, and a library change reads as a plain diff.
writeFileSync(join(root, OUT), `{"version":1,"files":[\n${files.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`);
console.log(`library/${OUT}: ${files.length} files`);
