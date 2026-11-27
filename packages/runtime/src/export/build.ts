import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/**
 * The exported game's player as ONE classic script (v2.0 step 21, `e2progr`): `standalone.ts` and the runtime it plays,
 * bundled by esbuild (the version Vite already brings) into an IIFE with no import, no `eval` and no request of its own.
 * The web app serves it at `/export/sap-player.js` (built in dev on request, emitted into the build: `apps/web/vite.config.ts`
 * `exportPlayer`); the node checks bundle it the same way. Node only.
 */
export const STANDALONE_ENTRY = fileURLToPath(new URL('./standalone.ts', import.meta.url));

export async function buildExportPlayer(options: { minify?: boolean } = {}): Promise<string> {
  const result = await build({
    entryPoints: [STANDALONE_ENTRY],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    minify: options.minify ?? true,
    legalComments: 'none',
    // `@sap/shared`'s media config reads Vite's env, which an exported game has none of.
    define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
    banner: { js: '/* Swipe And Play: the player of a game exported from Studio. */' },
    logLevel: 'silent',
  });
  const file = result.outputFiles[0];
  if (!file) throw new Error('the export player did not build');
  return file.text;
}
