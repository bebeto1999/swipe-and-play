import { createServer, type Server } from 'node:http';
import { REVIEW_FORM_OVERHEAD_BYTES, REVIEW_MAX_BYTES, SUBMISSION_FORM_OVERHEAD_BYTES, SUBMISSION_MAX_BYTES } from '@sap/shared';
import type { Env } from '@sap/api/src/env';
import { createApp } from './app';
import { nodeHandler } from './nodeHttp';
import type { Route } from './routes';
import type { Site } from './static';

/**
 * The HTTP server: the app (`app.ts`) behind Node's server (`nodeHttp.ts`), the functions' `waitUntil` work tracked, and
 * a clean stop (Docker's SIGTERM): no new connections, the answers under way and the `waitUntil` work finish (up to
 * `graceMs`), then it closes.
 */

/** The largest body any function takes: a studio build for review (15 MB) or a developer's zip, plus the multipart form. */
export const MAX_BODY_BYTES = Math.max(REVIEW_MAX_BYTES + REVIEW_FORM_OVERHEAD_BYTES, SUBMISSION_MAX_BYTES + SUBMISSION_FORM_OVERHEAD_BYTES);

export interface ServerOptions {
  site: Site;
  routes: readonly Route[];
  env: Env;
  release: string;
  log(line: string): void;
  maxBodyBytes?: number;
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
  const app = createApp({ site: options.site, routes: options.routes, env: options.env, release: options.release, waitUntil, log });
  const handle = nodeHandler((request) => app.fetch(request), {
    maxBodyBytes: options.maxBodyBytes ?? MAX_BODY_BYTES,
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
