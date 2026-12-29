/**
 * The web app's host on the owner's server (docs/server.md), bundled to `dist/server.mjs` (scripts/bundle.mjs) and run by
 * Node 22 in the `web` container (apps/server/Dockerfile, infra/server/compose.yml). It serves the built app and runs
 * apps/api's functions, as Cloudflare Pages did for the `swipeandplay` project.
 *
 *   node server.mjs [--site=<dir>] [--port=<port>]
 *   node server.mjs --check --site=<dir>     loads the site and the functions, names what it found, and exits (1 when the
 *                                            site's _headers has lines Pages would ignore or files this host does not apply)
 *
 * The site folder: `--site`, else `SAP_SITE_DIR`, else `site/` beside this file (the image's /app/site). The port:
 * `--port`, else `PORT`, else 8080. `SAP_RELEASE` is the release's stamp (answered by /healthz). The functions' settings
 * come from the environment (`env.ts`): their names are logged at start, never their values. What a shared link shows
 * (`linkPage.ts`) needs `SAP_WEB_ORIGIN`, this site's own address, and takes `SAP_MEDIA_ORIGIN`, where the media bucket is read
 * (both public, set by the release).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import functionFiles from 'virtual:sap-functions';
import { envFrom, originFrom } from './env';
import { createLinkFacts } from './linkFacts';
import { createLinkPages } from './linkPage';
import { compileRoutes } from './routes';
import { createWebServer } from './server';
import { loadSite } from './static';

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);
const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

function main(): void {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const siteDir = path.resolve(arg('site') ?? process.env.SAP_SITE_DIR ?? path.join(here, 'site'));
  const port = Number(arg('port') ?? process.env.PORT ?? '8080');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`the port "${port}" is not a port`);
  const release = process.env.SAP_RELEASE?.trim() || 'dev';

  const site = loadSite(siteDir);
  for (const problem of site.headerProblems) log(`server: _headers line ${problem.lineNumber ?? '?'} ignored, as Pages ignores it: ${problem.message}`);
  for (const name of site.unsupported) log(`server: WARNING ${name} is in the site but this host does not apply it`);
  const routes = compileRoutes(functionFiles);
  const { env, set, missing } = envFrom(process.env);
  log(`server: release ${release}, ${site.files.size} files from ${siteDir}, ${site.headerRules.length} _headers rules`);
  log(`server: functions ${[...new Set(routes.map((r) => `${r.routePath}${r.method ? ` (${r.method})` : ''}`))].join(', ')}`);
  log(`server: settings set: ${set.join(', ') || 'none'}`);
  const origin = originFrom(process.env, 'SAP_WEB_ORIGIN');
  const facts = env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? createLinkFacts({ url: env.SUPABASE_URL, key: env.SUPABASE_PUBLISHABLE_KEY, log }) : null;
  const links = origin ? createLinkPages({ site, origin, mediaOrigin: originFrom(process.env, 'SAP_MEDIA_ORIGIN'), facts }) : null;
  if (links) log(`server: shared links show their game at ${origin}, ${links.pictures.games} of ${links.pictures.of} games with a picture${links.pictures.app ? '' : ', WARNING the app has none'}`);
  if (process.argv.includes('--check')) {
    const clean = site.headerProblems.length === 0 && site.unsupported.length === 0;
    log(`server: --check ${clean ? 'passed' : 'FAILED'} (nothing started)`);
    process.exit(clean ? 0 : 1);
  }
  if (!links) log('server: WARNING SAP_WEB_ORIGIN is not set: a shared link shows no picture and nothing of its game');
  if (missing.length) log(`server: WARNING settings missing (those functions answer 503 not-configured): ${missing.join(', ')}`);

  // As on Workers, a promise a function forgot to handle never takes the whole server down.
  process.on('unhandledRejection', (error) => log(`server: unhandled rejection ${error instanceof Error ? error.message : String(error)}`));

  const running = createWebServer({ site, routes, env, release, log, page: links?.page ?? null });
  running.server.listen(port, '0.0.0.0', () => log(`server: listening on ${port}`));
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      log(`server: ${signal}, stopping`);
      running.stop().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  }
}

try {
  main();
} catch (error) {
  console.error(`server: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
