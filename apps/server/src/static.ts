import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { contentTypeOf } from '@sap/shared';
import { attachHeaders, compileHeaderRules, matchHeaderRules, parseHeaders, type CompiledHeaderRule, type InvalidHeaderLine } from './headers';

/**
 * The built web app (apps/web/dist-deploy) served as Cloudflare Pages serves a project's static files (workers-sdk
 * `pages-shared` asset server), so nothing in the app can tell the two apart:
 *
 * - Every file is indexed once at start (the image never changes); a request is looked up in that index only, so no path
 *   can reach outside the folder. `_headers`, `_redirects`, `_routes.json`, `_worker.js`, `.DS_Store` and anything under
 *   `node_modules` or `.git` are never served (Pages never uploads them).
 * - Pretty URLs as Pages: `/a` serves `a.html` or redirects to `a/` when `a/index.html` exists; `/a.html` and
 *   `/a/index.html` redirect (308) to `/a` and `/a/`; `/` serves `index.html`.
 * - Not found: the nearest `404.html` up the path with status 404; with no `404.html` anywhere up the path, the app is a
 *   single-page app and `/index.html` answers with 200 (the web app has no 404.html: every unknown path is the app).
 *   One thing differs from Pages (2026-12-28): a file missing under `/assets/`, `/studio/assets/` or `/share/` (2026-12-29:
 *   the link pictures) answers 404, never kept (`BUNDLE_PATH`). A page left open across a release asks for its old parts by
 *   their old names; Pages' answer (the app's page, 200, kept for a year as if it were that script) broke it for good.
 * - The app's page is the same for every address, but for the tags in its head that say what a shared link shows
 *   (2026-12-29, `linkPage.ts`, through `serveSite`).
 * - GET and HEAD only (405 otherwise, as Pages); an ETag on every file, `If-None-Match` answered 304; Pages' default
 *   `Cache-Control: public, max-age=0, must-revalidate`, which `_headers` replaces (`/assets/*` and `/studio/assets/*`
 *   are a year, immutable: their names carry their hash). One `Range` (videos in Safari) answered 206, as Cloudflare's
 *   edge would; anything else gets the whole file.
 * - `_headers` applied to every answer here (redirects, 304 and 404 included), matched on the request's own path.
 */

export const DEFAULT_CACHE_CONTROL = 'public, max-age=0, must-revalidate';
/** The built files whose names carry their hash (the link pictures too): a name that is not there is a file of another release, never a page of the app. */
const BUNDLE_PATH = /^\/(?:(?:studio\/)?assets|share)\//;
const NEVER_SERVED = new Set(['/_headers', '/_redirects', '/_routes.json', '/_worker.js']);
// A file's Content-Type is `@sap/shared` `contentTypeOf`'s, the one map the review and the game origin use too (the merge's
// step 9: this file kept its own copy until then, with `.js` as `application/javascript`).

export interface SiteFile {
  /** The file on disk. */
  file: string;
  size: number;
  mtimeMs: number;
  etag: string;
  type: string;
}

export interface Site {
  dir: string;
  files: Map<string, SiteFile>;
  headerRules: CompiledHeaderRule[];
  /** `_headers` lines Pages would refuse (logged at start). */
  headerProblems: InvalidHeaderLine[];
  /** Pages files this host does not apply (`_redirects`), named at start. */
  unsupported: string[];
}

function skipped(name: string): boolean {
  return name === '.DS_Store' || name === 'node_modules' || name === '.git';
}

/** Every file under `dir`, keyed by its URL path (`/a/b.js`). */
export function indexFiles(dir: string): Map<string, SiteFile> {
  const files = new Map<string, SiteFile>();
  const walk = (folder: string, prefix: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (skipped(entry.name)) continue;
      const full = path.join(folder, entry.name);
      const urlPath = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(full, urlPath);
      else if (entry.isFile() && !NEVER_SERVED.has(urlPath)) {
        const stat = statSync(full);
        files.set(urlPath, { file: full, size: stat.size, mtimeMs: stat.mtimeMs, etag: `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`, type: contentTypeOf(entry.name) });
      }
    }
  };
  walk(dir, '');
  return files;
}

/** The site in `dir`: its files and its `_headers`. */
export function loadSite(dir: string): Site {
  if (!existsSync(path.join(dir, 'index.html'))) throw new Error(`${dir} has no index.html: is it the built web app (apps/web/dist-deploy)?`);
  const headersFile = path.join(dir, '_headers');
  const parsed = existsSync(headersFile) ? parseHeaders(readFileSync(headersFile, 'utf8')) : { rules: [], invalid: [] };
  const unsupported = ['_redirects', '_routes.json', '_worker.js'].filter((name) => existsSync(path.join(dir, name)));
  return { dir, files: indexFiles(dir), headerRules: compileHeaderRules(parsed.rules), headerProblems: parsed.invalid, unsupported };
}

/** One `bytes=` range of a file of `size` bytes: the range, `'unsatisfiable'`, or null (serve the whole file). */
export function parseRange(header: string | null, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, from = '', to = ''] = match;
  if (from === '' && to === '') return null;
  if (from === '') {
    const suffix = Number(to);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(size - suffix, 0), end: size - 1 };
  }
  const start = Number(from);
  const end = to === '' ? size - 1 : Math.min(Number(to), size - 1);
  if (start >= size || end < start) return 'unsatisfiable';
  return { start, end };
}

const fileBody = (file: string, range?: { start: number; end: number }): ReadableStream<Uint8Array> =>
  Readable.toWeb(createReadStream(file, range ? { start: range.start, end: range.end } : {})) as ReadableStream<Uint8Array>;

export const etagMatches = (header: string | null, etag: string): boolean =>
  !!header && header.split(',').some((tag) => {
    const t = tag.trim();
    return t === '*' || t === etag || t === `W/${etag}`;
  });

function serveFile(request: Request, entry: SiteFile, status = 200): Response {
  const headers = new Headers({ 'content-type': entry.type, etag: entry.etag, 'cache-control': DEFAULT_CACHE_CONTROL, 'last-modified': new Date(entry.mtimeMs).toUTCString() });
  if (status === 200) headers.set('accept-ranges', 'bytes');
  if (etagMatches(request.headers.get('if-none-match'), entry.etag)) return new Response(null, { status: 304, headers });
  const range = status === 200 ? parseRange(request.headers.get('range'), entry.size) : null;
  const ifRange = request.headers.get('if-range');
  const useRange = range && (!ifRange || ifRange === entry.etag) ? range : null;
  if (useRange === 'unsatisfiable') {
    headers.set('content-range', `bytes */${entry.size}`);
    return new Response(null, { status: 416, headers });
  }
  const head = request.method === 'HEAD';
  if (useRange) {
    headers.set('content-range', `bytes ${useRange.start}-${useRange.end}/${entry.size}`);
    headers.set('content-length', String(useRange.end - useRange.start + 1));
    return new Response(head ? null : fileBody(entry.file, useRange), { status: 206, headers });
  }
  headers.set('content-length', String(entry.size));
  return new Response(head || entry.size === 0 ? null : fileBody(entry.file), { status, headers });
}

/**
 * A 308 to `pathPart` (a decoded path, encoded again here) with the request's own query. Always a path of this site: a
 * browser reads a location that starts with two slashes as another site's address (`//evil.example/`), so they become one.
 */
const redirect = (pathPart: string, search = ''): Response =>
  new Response(null, { status: 308, headers: { location: `${pathPart.replace(/^\/{2,}/, '/').split('/').map(encodeURIComponent).join('/')}${search}` } });

/** The answer Pages' asset server gives, before `_headers`; `app` answers for the app's own page (`/`, and every path that is no file). */
function resolve<T>(site: Site, request: Request, url: URL, app: (entry: SiteFile) => T): Response | T {
  const find = (p: string) => site.files.get(p);
  let pathname = url.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Pages keeps the raw path when it cannot be decoded.
  }
  const search = url.search;
  const notFound = (): Response | T => {
    let cwd = pathname;
    while (cwd) {
      cwd = cwd.slice(0, cwd.lastIndexOf('/'));
      const page = find(`${cwd}/404.html`);
      if (page) return serveFile(request, page, 404);
    }
    const index = BUNDLE_PATH.test(pathname) ? undefined : find('/index.html');
    if (index) return app(index);
    return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  };

  let entry: SiteFile | undefined;
  if (pathname.endsWith('/')) {
    if ((entry = find(`${pathname}index.html`))) return pathname === '/' ? app(entry) : serveFile(request, entry);
    if (pathname.endsWith('/index/')) return redirect(`/${pathname.slice(1, -'index/'.length)}`, search);
    if (find(pathname.replace(/\/$/, '.html'))) return redirect(`/${pathname.slice(1, -1)}`, search);
    return notFound();
  }
  if ((entry = find(pathname))) {
    if (!pathname.endsWith('.html')) return serveFile(request, entry);
    const extensionless = pathname.slice(0, -'.html'.length);
    if (extensionless.endsWith('/index')) return redirect(extensionless.replace(/\/index$/, '/'), search);
    if (find(extensionless) || extensionless === '/') return serveFile(request, entry);
    return redirect(extensionless, search);
  }
  if (pathname.endsWith('/index')) return redirect(`/${pathname.slice(1, -'index'.length)}`, search);
  if ((entry = find(`${pathname}.html`))) return serveFile(request, entry);
  if (find(`${pathname}/index.html`)) return redirect(`${pathname}/`, search);
  return notFound();
}

/** `_headers` over an answer: the last step of every one. */
function finish(site: Site, url: URL, response: Response): Response {
  const headers = attachHeaders(response.headers, matchHeaderRules(site.headerRules, url));
  // The year `_headers` gives the bundle is for its files, not for the answer that one is not there.
  if (response.status === 404) headers.set('cache-control', 'no-store');
  return new Response([101, 204, 205, 304].includes(response.status) ? null : response.body, { status: response.status, headers });
}

const notAllowed = (): Response => new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' } });
const reads = (request: Request): boolean => request.method === 'GET' || request.method === 'HEAD';

/** A static answer as Pages gives it: the file (or redirect, 304, 404, the app) with Pages' defaults and `_headers`. */
export function serveStatic(site: Site, request: Request): Response {
  const url = new URL(request.url);
  return finish(site, url, reads(request) ? resolve(site, request, url, (entry) => serveFile(request, entry)) : notAllowed());
}

/** The app's page made for one address (`linkPage.ts`): its answer before `_headers`, or null for the page as built. */
export type AppPage = (request: Request, url: URL, entry: SiteFile) => Response | Promise<Response> | null;

/** The same, but for the app's own page, which `page` makes for the address asked (2026-12-29: what a shared link shows). */
export async function serveSite(site: Site, request: Request, page: AppPage | null): Promise<Response> {
  if (!page || !reads(request)) return serveStatic(site, request);
  const url = new URL(request.url);
  return finish(site, url, await resolve(site, request, url, (entry) => page(request, url, entry) ?? serveFile(request, entry)));
}
