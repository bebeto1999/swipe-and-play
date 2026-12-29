import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve, sep } from 'node:path';
import { contentTypeOf } from '@sap/shared';
import { headersFor } from '@sap/games/headers';
import { HOST_PAGE, HOST_SCRIPT } from './host-page';

/**
 * The checker's two local origins (step 40). The GAME origin (`http://127.0.0.1:<port>`) serves the
 * build at `/builds/<id>/`, exactly where the deployed game origin will, with the deployed game origin's
 * headers (`@sap/games/headers` `headersFor`: the same Content-Security-Policy, CORS and caching rules
 * as `dist/_headers`, the feed origin being the host below). The HOST origin (`http://localhost:<port>`,
 * another site, as the live feed is) serves a page that frames the build like the feed does
 * (`sandbox="allow-scripts"`, the same `allow`, no referrer) and records what it says.
 * Every response the game origin sends is logged with its size: the build's transfer.
 *
 * With a shared folder, the game origin also serves it at `/assets/`, where the deployed game origin keeps
 * files every build may share (an engine runtime at a hashed name, `docs/merge-mminer.md` step 4), so a
 * build that points at `/assets/<file>` is checked as it will run.
 */
export interface Served {
  path: string;
  status: number;
  bytes: number;
  type: string;
  at: number;
}

export interface CheckServers {
  gameOrigin: string;
  hostOrigin: string;
  /** `/builds/<id>/`. */
  buildPath: string;
  /** The build's page on the game origin. */
  buildUrl: string;
  /** The host page framing the build (`record` for the clip recorder: held until `go()`). */
  hostUrl(options?: { record?: boolean; title?: string; id?: string }): string;
  served: Served[];
  close(): Promise<void>;
}

const listen = (server: Server, host: string): Promise<number> =>
  new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, host, () => done((server.address() as AddressInfo).port));
  });

const closeServer = (server: Server): Promise<void> =>
  new Promise((done) => {
    server.closeAllConnections?.();
    server.close(() => done());
  });

/** Where the game origin keeps the files builds share (`/assets/`). */
export const SHARED_PATH = '/assets/';

/** Starts both origins for one build folder (and the shared folder at `/assets/`, when given). */
export async function startServers(dir: string, id: string, shared: string | null = null): Promise<CheckServers> {
  const root = resolve(dir);
  const buildPath = `/builds/${id}/`;
  const served: Served[] = [];
  const mounts = [{ prefix: buildPath, root }, ...(shared ? [{ prefix: SHARED_PATH, root: resolve(shared) }] : [])];

  const host = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    res.setHeader('Cache-Control', 'no-store');
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(HOST_PAGE);
    } else if (url.pathname === '/host.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(HOST_SCRIPT);
    } else res.writeHead(404).end();
  });
  const hostPort = await listen(host, 'localhost');
  const hostOrigin = `http://localhost:${hostPort}`;
  // The game origin's own address is known once it listens (below); nothing asks before.
  const production = { feedOrigins: [hostOrigin], dev: false, gamesOrigin: null as string | null, supabaseOrigin: null, mediaOrigin: null };

  const game = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const at = Date.now();
    for (const [name, value] of Object.entries(headersFor(url.pathname, production))) res.setHeader(name, value);
    const done = (status: number, bytes = 0, type = '') => served.push({ path: url.pathname + url.search, status, bytes, type, at });
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return done(405);
    }
    let path: string;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end();
      return done(400);
    }
    const mount = mounts.find((m) => path.startsWith(m.prefix));
    if (!mount) {
      res.writeHead(404).end();
      return done(404);
    }
    let file = resolve(mount.root, `.${sep}${path.slice(mount.prefix.length)}`);
    if (file !== mount.root && !file.startsWith(mount.root + sep)) {
      res.writeHead(403).end();
      return done(403);
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return done(404);
    }
    const size = statSync(file).size;
    // The one Content-Type map the game origin and the review use (`@sap/shared`; the merge's step 9: this file kept its own until then).
    const type = contentTypeOf(file);
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    let start = 0;
    let end = size - 1;
    let status = 200;
    if (range && size > 0) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
      if (start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
        return done(416);
      }
      status = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    }
    const length = size === 0 ? 0 : end - start + 1;
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': String(length), 'Accept-Ranges': 'bytes' });
    if (req.method === 'HEAD' || length === 0) {
      res.end();
      return done(status, 0, type);
    }
    createReadStream(file, { start, end }).pipe(res);
    done(status, length, type);
  });
  const gamePort = await listen(game, '127.0.0.1');
  const gameOrigin = `http://127.0.0.1:${gamePort}`;
  production.gamesOrigin = gameOrigin;
  const buildUrl = `${gameOrigin}${buildPath}`;

  return {
    gameOrigin,
    hostOrigin,
    buildPath,
    buildUrl,
    hostUrl: ({ record = false, title = 'game', id: gameId = id } = {}) => `${hostOrigin}/?${new URLSearchParams({ src: buildUrl, id: gameId, title, ...(record ? { record: '1' } : {}) }).toString()}`,
    served,
    close: async () => {
      await Promise.all([closeServer(host), closeServer(game)]);
    },
  };
}
