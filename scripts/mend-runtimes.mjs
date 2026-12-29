// The hosted engine files (/assets/mminer-runtime-<sha8>.js) stay as they are for good: published games name them. A fault in one is mended by hosting a
// mended copy beside it, under its own hash, and by the game pages loading that one (MENDED_RUNTIMES in apps/games/src/keeper.ts, for our games and the
// creators' alike). This script makes the copies: it changes exactly the piece of code named here and stops when it does not find it once.
//
//   node scripts/mend-runtimes.mjs          writes the mended copies and prints the lines for MENDED_RUNTIMES
//
// 2026-12-29, the sun: when a phone is slow (under 24 pictures a second for three seconds) the engine lowers its quality, and in doing so it turned the sun
// back to the look's standard angle. A scene with a sun of its own changed its light in the middle of a run; Grain Sort and Unscrew went nearly black.
//
// 2026-12-29, iPhones: the engine asked for its sound only as a finger came down, which an iPhone refuses, so every effect stayed silent there. Now it asks as
// the finger lifts too and when the Play tap un-mutes the game, and again after a phone call (Safari's state 'interrupted').
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'games', 'public', 'assets');
const SUN = /this\.sunEntity&&(\w+)\(this\.sunEntity,(\w+),this\.quality\),(this\.postFx\?\.setQuality\(this\.quality,\2\),this\.log\(`info`,`Quality: )/g;
const mended = (_, turn, look, rest) =>
  `this.sunEntity?.light&&(this.sunEntity.light.castShadows=${look}.shadows&&this.quality.shadows,this.sunEntity.light.shadowResolution=this.quality.shadowResolution,this.sunEntity.light.shadowDistance=this.quality.shadowDistance),${rest}`;

const SOUND = [
  ['this.ctx.state===`suspended`&&!this.suspended&&this.ctx.resume(),', 'this.ctx.state!==`running`&&!this.suspended&&this.ctx.resume().catch(()=>void 0),'],
  ['this.ctx&&this.ctx.state===`suspended`&&this.ctx.resume().catch(', 'this.ctx&&this.ctx.state!==`running`&&this.ctx.resume().catch('],
  ['e.on(`up`,e=>{this.controls.up(', 'e.on(`up`,e=>{this.audio.unlock(),this.controls.up('],
  ['setMuted:e=>{this.audio.muted=e,e&&this.audio.stopAll()}', 'setMuted:e=>{this.audio.muted=e,e?this.audio.stopAll():this.audio.unlock()}'],
];

/** The engine files with these faults: every one that games were published with before 2026-12-29. */
const FAULTY = ['3ed224e9', '44e11e55', 'a3465215'];

/** The code of a hosted engine file, mended; throws when a piece is not there exactly once. */
export function mend(code) {
  const found = code.match(SUN)?.length ?? 0;
  if (found !== 1) throw new Error(`the sun's piece is there ${found} times`);
  let next = code.replace(SUN, mended);
  for (const [from, to] of SOUND) {
    if (next.split(from).length !== 2) throw new Error(`not there once: ${from}`);
    next = next.replace(from, () => to);
  }
  return next;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) for (const old of FAULTY) {
  const next = mend(readFileSync(path.join(DIR, `mminer-runtime-${old}.js`), 'utf8'));
  const hash = createHash('sha256').update(next).digest('hex').slice(0, 8);
  writeFileSync(path.join(DIR, `mminer-runtime-${hash}.js`), next);
  console.log(`  '${old}': '${hash}',`);
}
