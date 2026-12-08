import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { checkBuild } from './check';
import { formatReport } from './report';

// `npm run sap:check -- <build folder | build.zip | native file> [--id <id>] [--json <file>] [--shared <folder>] [--no-compare] [--quiet]`
// (step 40, docs/sdk.md "What the checker checks"): serves the build on a local game origin with the
// deployed game origin's headers, frames it from a local host page the way the feed does
// (sandbox="allow-scripts"), runs it headless on the Pixel 7 profile and prints one PASS, WARN or FAIL
// per rule, the verdict and the catalog entry fields it decides (handleMode). `--json` also writes the
// report as JSON. Exit code 0 when nothing failed (warnings allowed), 1 when a check failed (a native
// game, too), 2 on a usage error. Relative paths are taken from where npm ran (INIT_CWD). `--shared` serves a
// folder at the game origin's `/assets/` beside the build, for a build that loads a shared file from there
// (an mMiner build's runtime, `/assets/mminer-runtime-<hash>.js`).
const args = process.argv.slice(2).filter((a) => a !== '--');
const valueOf = (flag: string) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const flags = new Set(['--id', '--json', '--shared']);
const positional = args.filter((a, i) => !a.startsWith('--') && !flags.has(args[i - 1] ?? ''));
if (positional.length !== 1 || args.includes('--help')) {
  console.error('usage: npm run sap:check -- <build folder | build.zip | native file> [--id <id>] [--json <report.json>] [--shared <folder>] [--no-compare] [--quiet]');
  process.exit(2);
}
const base = process.env.INIT_CWD ?? process.cwd();
const path = resolve(base, positional[0] ?? '');
const id = valueOf('--id');
if (id !== undefined && !/^[a-z][a-z0-9-]{0,39}$/.test(id)) {
  console.error('sap:check: --id is lower-case letters, digits and dashes, starting with a letter (at most 40)');
  process.exit(2);
}
const sharedArg = valueOf('--shared');
const shared = sharedArg ? resolve(base, sharedArg) : null;
const quiet = args.includes('--quiet');
const report = await checkBuild(path, { id, compare: !args.includes('--no-compare'), shared, log: quiet ? undefined : (line) => console.log(line) });
process.stdout.write(formatReport(report));
const json = valueOf('--json');
if (json) {
  const out = resolve(base, json);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`sap:check: wrote ${out}`);
}
process.exit(report.verdict === 'fail' ? 1 : 0);
