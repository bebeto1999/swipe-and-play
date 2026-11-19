import { relative } from 'node:path';
import { ROOT_DIR, sdkProblems, writeSdk } from './bundle';

// `npm run sdk`: writes packages/sdk/bundle/ (sap-sdk.js, sap-sdk.mjs, sap-sdk.d.ts) from src/sdk.ts and
// refreshes every build's copy of sap-sdk.js (Pop Parade, the checker's fixtures). `-- --check` writes
// nothing and exits 1 when anything differs.
const check = process.argv.includes('--check');
if (check) {
  const problems = sdkProblems();
  for (const line of problems) console.error(`sdk: ${line}`);
  if (problems.length) process.exit(1);
  console.log('sdk: the bundle and every copy are current');
} else {
  for (const path of writeSdk()) console.log(`sdk: wrote ${relative(ROOT_DIR, path).replace(/\\/g, '/')}`);
}
