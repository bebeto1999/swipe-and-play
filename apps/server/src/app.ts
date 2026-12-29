import type { Env } from '@sap/api/src/env';
import { matchRoute, type Route } from './routes';
import { serveSite, serveStatic, type AppPage, type Site } from './static';

/**
 * The web origin as one fetch handler (docs/server.md): what Cloudflare Pages did for the `swipeandplay` project.
 *
 * 1. `GET /healthz`: `{ok: true, release}` (Docker's healthcheck and the deploy's check; nothing about the setup).
 * 2. A path a function of apps/api routes (`routes.ts`): the function, with a Pages Function's context (`request`, `env`,
 *    `params`, `waitUntil`, `next`, `data`). A path a function routes but none of its handlers takes: 405 `method`. Any
 *    other `/api/*`: 404 `not-found` (Pages would answer the app's index.html). A function that throws: 500 `server`
 *    (the error's message logged, never the request).
 * 3. Everything else: the built app (`static.ts`), exactly as Pages serves it, its page with what a shared link shows
 *    (`linkPage.ts`).
 */

export interface AppOptions {
  site: Site;
  routes: readonly Route[];
  env: Env;
  /** The release's stamp (`SAP_RELEASE`), answered by the health route. */
  release: string;
  /** Work a function hands over to finish after its answer (tracked by the server, awaited at shutdown). */
  waitUntil(promise: Promise<unknown>): void;
  log(line: string): void;
  /** The app's page for one address, with what a shared link of it shows; null: the page as built. */
  page?: AppPage | null;
}

export const HEALTH_PATH = '/healthz';

const json = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });

export function createApp(options: AppOptions): { fetch(request: Request): Promise<Response> } {
  const { site, routes, env, release, log } = options;
  const waitUntil = (promise: Promise<unknown>) => options.waitUntil(promise);
  return {
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === HEALTH_PATH && (request.method === 'GET' || request.method === 'HEAD')) return json(200, { ok: true, release });

      const found = matchRoute(routes, request.method, url.pathname);
      if (found && 'route' in found) {
        const started = Date.now();
        const { route, params } = found;
        let response: Response;
        try {
          response = await route.handler({
            request,
            env,
            params,
            waitUntil,
            passThroughOnException: () => undefined,
            next: async (input?: Request | string, init?: RequestInit) => serveStatic(site, input === undefined ? request : new Request(input, init)),
            data: {},
            functionPath: route.routePath,
          });
        } catch (error) {
          // A body over the limit surfaces here as the stream's error: the server answers 413 for it.
          if (error instanceof Error && error.name === 'BodyTooLarge') throw error;
          log(`api: ${request.method} ${url.pathname} threw ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
          response = json(500, { error: 'server' });
        }
        log(`api: ${request.method} ${route.routePath} ${response.status} ${Date.now() - started}ms`);
        return response;
      }
      if (found) return json(405, { error: 'method' }, { allow: found.allow.join(', ') });
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return json(404, { error: 'not-found' });

      const response = await serveSite(site, request, options.page ?? null);
      if (response.status >= 500) log(`static: ${request.method} ${url.pathname} ${response.status}`);
      return response;
    },
  };
}
