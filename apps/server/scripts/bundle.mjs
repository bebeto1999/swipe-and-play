// The merge (2026-12-08), hosting: bundles the web app's host and every function of apps/api/functions into one file that
// Node 22 runs in the `web` container (docs/server.md): dist/server.mjs, nothing else to install there.
//
//   npm run bundle -w @sap/server
//
// The functions are found here, at bundle time (the module `virtual:sap-functions`), so a new file in apps/api/functions
// is routed by the next bundle without touching the host. Pages middleware (`_middleware.*`) is refused: the host does not
// run it.
import { build } from 'esbuild';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FUNCTIONS = path.join(HERE, '..', '..', 'api', 'functions');
const OUT = path.join(HERE, '..', 'dist', 'server.mjs');

/** The function modules under functions/ (as src/routes.ts listFunctionFiles), relative, with `/`, sorted. */
function functionFiles(dir, prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...functionFiles(path.join(dir, entry.name), rel));
    else if (/\.(ts|mts|js|mjs)$/.test(entry.name) && !/\.d\.m?ts$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(rel);
  }
  return out.sort();
}

const functionsPlugin = {
  name: 'sap-functions',
  setup(b) {
    b.onResolve({ filter: /^virtual:sap-functions$/ }, () => ({ path: 'functions', namespace: 'sap-functions' }));
    b.onLoad({ filter: /.*/, namespace: 'sap-functions' }, () => {
      const files = functionFiles(FUNCTIONS);
      const middleware = files.filter((file) => /(^|\/)_middleware\./.test(file));
      if (middleware.length) throw new Error(`Pages middleware is not supported by the server host: ${middleware.join(', ')}`);
      if (!files.length) throw new Error(`no functions in ${FUNCTIONS}`);
      const lines = files.map((file, i) => `import * as m${i} from ${JSON.stringify(path.join(FUNCTIONS, file).split(path.sep).join('/'))};`);
      lines.push(`export default [${files.map((file, i) => `{ file: ${JSON.stringify(file)}, module: m${i} }`).join(', ')}];`);
      console.log(`server: ${files.length} functions (${files.join(', ')})`);
      return { contents: lines.join('\n'), resolveDir: FUNCTIONS, loader: 'js' };
    });
  },
};

await build({
  entryPoints: [path.join(HERE, '..', 'src', 'main.ts')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  legalComments: 'none',
  plugins: [functionsPlugin],
  // Some dependencies are CommonJS and call require(): give the ES module one.
  banner: { js: "import { createRequire as __sapCreateRequire } from 'node:module'; const require = __sapCreateRequire(import.meta.url);" },
  logLevel: 'warning',
});
console.log(`server: wrote ${path.relative(process.cwd(), OUT)} (${(statSync(OUT).size / 1024).toFixed(0)} KB)`);
