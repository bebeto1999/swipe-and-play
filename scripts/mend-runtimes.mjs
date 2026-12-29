// The hosted engine files (/assets/mminer-runtime-<sha8>.js) stay as they are for good: published games name them. A fault in one is mended by hosting a
// mended copy beside it, under its own hash, and by the game pages loading that one (MENDED_RUNTIMES in apps/games/src/keeper.ts, for our games and the
// creators' alike). This script makes the copies: it changes exactly the piece of code named here and stops when it does not find it once.
//
//   node scripts/mend-runtimes.mjs          writes the mended copies and prints the lines for MENDED_RUNTIMES
//
// 2026-12-29, the sun: when a phone is slow (under 24 pictures a second for three seconds) the engine lowers its quality, and in doing so it turned the sun
// back to the look's standard angle. A scene with a sun of its own changed its light in the middle of a run; Grain Sort and Unscrew went nearly black.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'games', 'public', 'assets');
const SUN = /this\.sunEntity&&(\w+)\(this\.sunEntity,(\w+),this\.quality\),(this\.postFx\?\.setQuality\(this\.quality,\2\),this\.log\(`info`,`Quality: )/g;
const mended = (_, turn, look, rest) =>
  `this.sunEntity?.light&&(this.sunEntity.light.castShadows=${look}.shadows&&this.quality.shadows,this.sunEntity.light.shadowResolution=this.quality.shadowResolution,this.sunEntity.light.shadowDistance=this.quality.shadowDistance),${rest}`;

const files = readdirSync(DIR).filter((file) => /^mminer-runtime-[0-9a-f]{8}\.js$/.test(file));
for (const file of files) {
  const code = readFileSync(path.join(DIR, file), 'utf8');
  const found = code.match(SUN)?.length ?? 0;
  if (found === 0) continue; // a mended copy, or an engine built after the fix
  if (found !== 1) throw new Error(`${file}: the piece to mend is there ${found} times`);
  const next = code.replace(SUN, mended);
  const hash = createHash('sha256').update(next).digest('hex').slice(0, 8);
  writeFileSync(path.join(DIR, `mminer-runtime-${hash}.js`), next);
  console.log(`  '${/([0-9a-f]{8})\.js$/.exec(file)[1]}': '${hash}',`);
}
