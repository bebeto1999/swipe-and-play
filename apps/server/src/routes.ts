import { readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * apps/api's `functions/` folder routed as Cloudflare Pages routes it (wrangler's `functions/routes` and the Pages
 * template worker), so the same modules answer the same URLs:
 *
 * - A file's path is its route: `api/photos/check.ts` is `/api/photos/check`, `index.ts` is its folder
 *   (`api/reviews/index.ts` is `/api/reviews`), `[id].ts` is one segment handed to the function as `params.id`
 *   (`api/comments/[id].ts`), `[[rest]].ts` any number of segments (`params.rest`, an array; none matches too).
 *   Segments are matched raw (still percent-encoded), and a trailing slash is allowed, as Pages does.
 * - A module's exports `onRequest` (every method) and `onRequestGet`, `onRequestPost`, `onRequestPut`,
 *   `onRequestPatch`, `onRequestDelete`, `onRequestHead`, `onRequestOptions` are its handlers.
 * - The most specific route wins: more segments first, then a fixed segment before a parameter before a catch-all, then a
 *   method's own handler before `onRequest`.
 * - A path that a route matches but none of its handlers takes answers 405 with `Allow`; Pages would fall through to the
 *   static files there (the app's index.html), which helps no caller of the API.
 * - `_middleware` files are not supported (apps/api has none): the bundle refuses them.
 */

export type FunctionModule = Record<string, unknown>;
export interface FunctionFile {
  /** Relative to `functions/`, with `/` (`api/comments/[id].ts`). */
  file: string;
  module: FunctionModule;
}

export type PagesHandler = (context: Record<string, unknown>) => Response | Promise<Response>;

type Segment = { kind: 'static'; value: string } | { kind: 'param'; name: string } | { kind: 'catchall'; name: string };

export interface Route {
  file: string;
  /** As Pages writes it (`/api/comments/:id`, `/api/:rest*`). */
  routePath: string;
  segments: Segment[];
  /** Null: every method (`onRequest`). */
  method: string | null;
  handler: PagesHandler;
}

export const HANDLER_METHODS: Record<string, string | null> = {
  onRequest: null,
  onRequestGet: 'GET',
  onRequestPost: 'POST',
  onRequestPut: 'PUT',
  onRequestPatch: 'PATCH',
  onRequestDelete: 'DELETE',
  onRequestHead: 'HEAD',
  onRequestOptions: 'OPTIONS',
};

const MODULE_FILE = /\.(ts|mts|js|mjs)$/;

/** The function files under `dir` (tests and type declarations left out), relative, with `/`, sorted. */
export function listFunctionFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (folder: string, prefix: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(folder, entry.name), rel);
      else if (MODULE_FILE.test(entry.name) && !/\.d\.m?ts$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(rel);
    }
  };
  walk(dir, '');
  return out.sort();
}

/** A function file's segments (`api/comments/[id].ts` is `api`, `comments`, `:id`). */
export function segmentsOf(file: string): Segment[] {
  if (/(^|\/)_middleware\.[^/]+$/.test(file)) throw new Error(`${file}: Pages middleware is not supported by the server host`);
  const parts = file.replace(MODULE_FILE, '').split('/');
  if (parts[parts.length - 1] === 'index') parts.pop();
  return parts.map((part): Segment => {
    const catchall = /^\[\[([A-Za-z_]\w*)\]\]$/.exec(part);
    if (catchall) return { kind: 'catchall', name: catchall[1] ?? '' };
    const param = /^\[([A-Za-z_]\w*)\]$/.exec(part);
    if (param) return { kind: 'param', name: param[1] ?? '' };
    if (/[[\]]/.test(part)) throw new Error(`${file}: "${part}" is not a route segment Pages knows`);
    return { kind: 'static', value: part };
  });
}

export const routePathOf = (segments: readonly Segment[]): string =>
  `/${segments.map((s) => (s.kind === 'static' ? s.value : s.kind === 'param' ? `:${s.name}` : `:${s.name}*`)).join('/')}`;

const rank = (segment: Segment): number => (segment.kind === 'static' ? 0 : segment.kind === 'param' ? 1 : 2);

/** wrangler's `compareRoutes`: more segments first, fixed before parameters before catch-alls, a method before none. */
export function compareRoutes(a: Route, b: Route): number {
  if (a.segments.length !== b.segments.length) return b.segments.length - a.segments.length;
  for (let i = 0; i < a.segments.length; i++) {
    const diff = rank(a.segments[i] as Segment) - rank(b.segments[i] as Segment);
    if (diff !== 0) return diff;
  }
  if (a.method && !b.method) return -1;
  if (!a.method && b.method) return 1;
  return a.routePath < b.routePath ? -1 : a.routePath > b.routePath ? 1 : 0;
}

/** Every handler of every module as a route, most specific first. */
export function compileRoutes(files: readonly FunctionFile[]): Route[] {
  const routes: Route[] = [];
  for (const { file, module } of files) {
    const segments = segmentsOf(file);
    const routePath = routePathOf(segments);
    let handlers = 0;
    for (const [name, method] of Object.entries(HANDLER_METHODS)) {
      const handler = module[name];
      if (typeof handler !== 'function') continue;
      routes.push({ file, routePath, segments, method, handler: handler as PagesHandler });
      handlers++;
    }
    if (handlers === 0) throw new Error(`${file} exports no onRequest handler`);
  }
  return routes.sort(compareRoutes);
}

/** The route's params for a path, or null when it does not match. */
export function matchSegments(segments: readonly Segment[], pathname: string): Record<string, string | string[]> | null {
  const parts = pathname.split('/').filter((part) => part.length > 0);
  const params: Record<string, string | string[]> = {};
  let i = 0;
  for (const segment of segments) {
    if (segment.kind === 'catchall') {
      params[segment.name] = parts.slice(i);
      return params;
    }
    const part = parts[i];
    if (part === undefined) return null;
    if (segment.kind === 'static' && part !== segment.value) return null;
    if (segment.kind === 'param') params[segment.name] = part;
    i++;
  }
  return i === parts.length ? params : null;
}

export type RouteMatch = { route: Route; params: Record<string, string | string[]> } | { allow: string[] } | null;

/** The handler for a request: a route, or the methods the path takes (405), or null (no function here). */
export function matchRoute(routes: readonly Route[], method: string, pathname: string): RouteMatch {
  const allow = new Set<string>();
  for (const route of routes) {
    const params = matchSegments(route.segments, pathname);
    if (!params) continue;
    if (route.method === null || route.method === method) return { route, params };
    allow.add(route.method);
  }
  return allow.size ? { allow: [...allow].sort() } : null;
}
