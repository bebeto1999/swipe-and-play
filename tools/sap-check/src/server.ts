import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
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

/** Content types the way Cloudflare Pages sends them for the files a web build carries. */
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
};

export const contentType = (file: string): string => TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';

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

/** Starts both origins for one build folder. */
export async function startServers(dir: string, id: string): Promise<CheckServers> {
  const root = resolve(dir);
  const buildPath = `/builds/${id}/`;
  const served: Served[] = [];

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
  const production = { feedOrigins: [hostOrigin], dev: false, supabaseOrigin: null, mediaOrigin: null };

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
    if (!path.startsWith(buildPath)) {
      res.writeHead(404).end();
      return done(404);
    }
    let file = resolve(root, `.${sep}${path.slice(buildPath.length)}`);
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end();
      return done(403);
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return done(404);
    }
    const size = statSync(file).size;
    const type = contentType(file);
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
