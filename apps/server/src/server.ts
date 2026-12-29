import { createServer, type Server } from 'node:http';
import { REVIEW_FORM_OVERHEAD_BYTES, REVIEW_MAX_BYTES, SUBMISSION_FORM_OVERHEAD_BYTES, SUBMISSION_MAX_BYTES } from '@sap/shared';
import { PREVIEW_FORM_OVERHEAD_BYTES, PREVIEW_UPLOAD_MAX_BYTES } from '@sap/shared/preview';
import { MOMENT_UPLOAD_MAX_BYTES } from '@sap/shared/moments';
import { TEASER_UPLOAD_MAX_BYTES } from '@sap/shared/teasers';
import type { Env } from '@sap/api/src/env';
import { createApp } from './app';
import { nodeHandler } from './nodeHttp';
import type { Route } from './routes';
import type { AppPage, Site } from './static';

/**
 * The HTTP server: the app (`app.ts`) behind Node's server (`nodeHttp.ts`), the functions' `waitUntil` work tracked, and
 * a clean stop (Docker's SIGTERM): no new connections, the answers under way and the `waitUntil` work finish (up to
 * `graceMs`), then it closes.
 */

/**
 * The largest body any function takes: a studio build for review (15 MB) or a developer's zip, plus the multipart form.
 */
export const MAX_BODY_BYTES = Math.max(REVIEW_MAX_BYTES + REVIEW_FORM_OVERHEAD_BYTES, SUBMISSION_MAX_BYTES + SUBMISSION_FORM_OVERHEAD_BYTES);

/** Part 5b: a preview's pieces (`POST /api/reviews/<id>/preview`, about 29 MB at most) take more, on that path alone. */
export const PREVIEW_BODY_BYTES = PREVIEW_UPLOAD_MAX_BYTES + PREVIEW_FORM_OVERHEAD_BYTES;
const PREVIEW_PATH = /^\/api\/reviews\/[^/]+\/preview\/?$/;

/** The body limit of a request's path: the preview upload's, or every other function's. */
/** A shared run and a story (`POST /api/moments`, `/api/teasers`): up to a 60 s clip and a 30 s face (2026-12-27), on those two paths alone. */
export const bodyLimitFor = (pathname: string): number =>
  PREVIEW_PATH.test(pathname) ? PREVIEW_BODY_BYTES
  : /^\/api\/moments\/?$/.test(pathname) ? MOMENT_UPLOAD_MAX_BYTES
  : /^\/api\/teasers\/?$/.test(pathname) ? TEASER_UPLOAD_MAX_BYTES
  : MAX_BODY_BYTES;

/**
 * The most uploads under way at once (2026-12-28). A function holds the whole upload in memory, about four times its size by
 * the time it is stored: measured with the largest stories (20 MB), one takes the server to about 200 MB, six to about 630 MB,
 * and the container has 1 GB (infra/server/compose.yml). Without this, one account sending several together could stop the
 * server for everybody. The seventh is asked to try again (503); everything small goes on as usual.
 */
export const UPLOADS_AT_ONCE = 6;

export interface ServerOptions {
  site: Site;
  routes: readonly Route[];
  env: Env;
  release: string;
  log(line: string): void;
  maxBodyBytes?: number;
  /** What a shared link shows (`linkPage.ts`); null or absent: the app's page as built. */
  page?: AppPage | null;
}

export interface RunningServer {
  server: Server;
  /** The `waitUntil` work not finished yet. */
  pending(): number;
  /** Requests whose answer is not out yet. */
  active(): number;
  /** Stops taking requests and waits for the ones under way and the `waitUntil` work (at most `graceMs`). */
  stop(graceMs?: number): Promise<void>;
}

export function createWebServer(options: ServerOptions): RunningServer {
  const { log } = options;
  const background = new Set<Promise<unknown>>();
  let inFlight = 0;
  const waitUntil = (promise: Promise<unknown>) => {
    const tracked = promise.then(
      () => undefined,
      (error: unknown) => log(`waitUntil: failed ${error instanceof Error ? error.message : String(error)}`),
    );
    background.add(tracked);
    void tracked.finally(() => background.delete(tracked));
  };
  const app = createApp({ site: options.site, routes: options.routes, env: options.env, release: options.release, waitUntil, log, page: options.page ?? null });
  const handle = nodeHandler((request) => app.fetch(request), {
    maxBodyBytes: options.maxBodyBytes ?? bodyLimitFor,
    maxBigBodies: UPLOADS_AT_ONCE,
    log,
    onSettled: () => {
      inFlight--;
    },
  });
  const server = createServer(
    {
      // The tunnel keeps connections to the origin open: never close one under it first.
      keepAliveTimeout: 95_000,
      headersTimeout: 100_000,
      // A 15 MB upload on a slow phone.
      requestTimeout: 600_000,
      noDelay: true,
    },
    (req, res) => {
      inFlight++;
      handle(req, res);
    },
  );
  return {
    server,
    pending: () => background.size,
    active: () => inFlight,
    async stop(graceMs = 25_000) {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeIdleConnections();
      const deadline = Date.now() + graceMs;
      if (inFlight || background.size) log(`server: stopping after ${inFlight} answers under way and ${background.size} waitUntil tasks`);
      while ((inFlight > 0 || background.size > 0) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        server.closeIdleConnections();
      }
      if (inFlight || background.size) log(`server: stopped with ${inFlight} answers and ${background.size} waitUntil tasks unfinished`);
      server.closeAllConnections();
      await closed;
    },
  };
}
