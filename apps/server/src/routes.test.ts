import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compileRoutes, listFunctionFiles, matchRoute, segmentsOf, routePathOf, type FunctionModule } from './routes';

const FUNCTIONS = path.resolve(__dirname, '..', '..', 'api', 'functions');
const answer = (name: string) => () => new Response(name);

describe('apps/api/functions routed as Pages routes them', () => {
  it('maps every function file of apps/api to its URL', () => {
    const files = listFunctionFiles(FUNCTIONS);
    expect(Object.fromEntries(files.map((file) => [file, routePathOf(segmentsOf(file))]))).toEqual({
      'api/ai/health.ts': '/api/ai/health',
      'api/ai/v1/messages.ts': '/api/ai/v1/messages',
      'api/comments/[id].ts': '/api/comments/:id',
      'api/comments/index.ts': '/api/comments',
      'api/games/[id].ts': '/api/games/:id',
      'api/moments/[id].ts': '/api/moments/:id',
      'api/moments/index.ts': '/api/moments',
      'api/photos/[name].ts': '/api/photos/:name',
      'api/photos/check.ts': '/api/photos/check',
      'api/photos/index.ts': '/api/photos',
      'api/profile/index.ts': '/api/profile',
      'api/reviews/[id]/preview.ts': '/api/reviews/:id/preview',
      'api/reviews/index.ts': '/api/reviews',
      'api/submissions/index.ts': '/api/submissions',
      'api/teasers/[id].ts': '/api/teasers/:id',
      'api/teasers/index.ts': '/api/teasers',
    });
  });

  it('loads the real modules: each exports a Pages handler and routes the paths the app calls', async () => {
    const files = await Promise.all(listFunctionFiles(FUNCTIONS).map(async (file) => ({ file, module: (await import(pathToFileURL(path.join(FUNCTIONS, file)).href)) as FunctionModule })));
    const routes = compileRoutes(files);
    const at = (method: string, pathname: string) => {
      const found = matchRoute(routes, method, pathname);
      return found && 'route' in found ? { file: found.route.file, params: found.params } : found;
    };
    expect(at('POST', '/api/photos/check')).toEqual({ file: 'api/photos/check.ts', params: {} });
    expect(at('DELETE', '/api/photos')).toEqual({ file: 'api/photos/index.ts', params: {} });
    // 2026-12-09: one picture by its name; check stays its own route.
    expect(at('DELETE', `/api/photos/${'a'.repeat(64)}.webp`)).toEqual({ file: 'api/photos/[name].ts', params: { name: `${'a'.repeat(64)}.webp` } });
    expect(at('DELETE', '/api/photos/check')).toEqual({ file: 'api/photos/check.ts', params: {} });
    expect(at('POST', '/api/reviews/')).toEqual({ file: 'api/reviews/index.ts', params: {} });
    // Part 5b: a preview for a review.
    expect(at('POST', '/api/reviews/0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e/preview')).toEqual({ file: 'api/reviews/[id]/preview.ts', params: { id: '0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e' } });
    // Part 6: a moment, and the player's own moment deleted.
    expect(at('POST', '/api/moments')).toEqual({ file: 'api/moments/index.ts', params: {} });
    expect(at('DELETE', '/api/moments/0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e')).toEqual({ file: 'api/moments/[id].ts', params: { id: '0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e' } });
    // Part 2 of home-b-and-teasers: a teaser, and the creator's own teaser deleted.
    expect(at('POST', '/api/teasers')).toEqual({ file: 'api/teasers/index.ts', params: {} });
    expect(at('DELETE', '/api/teasers/0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e')).toEqual({ file: 'api/teasers/[id].ts', params: { id: '0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e' } });
    expect(at('DELETE', '/api/comments/0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e')).toEqual({ file: 'api/comments/[id].ts', params: { id: '0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e' } });
    expect(at('POST', '/api/comments')).toEqual({ file: 'api/comments/index.ts', params: {} });
    expect(at('POST', '/api/profile')).toEqual({ file: 'api/profile/index.ts', params: {} });
    expect(at('POST', '/api/ai/v1/messages')).toEqual({ file: 'api/ai/v1/messages.ts', params: {} });
    expect(at('GET', '/api/nothing')).toBeNull();
    expect(at('GET', '/api/comments/a/b')).toBeNull();
    expect(at('GET', '/')).toBeNull();
  });

  it('prefers a method\'s handler, then onRequest, and answers which methods a path takes', async () => {
    const routes = compileRoutes([
      { file: 'api/items/[id].ts', module: { onRequestGet: answer('get one'), onRequestDelete: answer('delete one') } },
      { file: 'api/items/new.ts', module: { onRequestPost: answer('make') } },
      { file: 'api/items/index.ts', module: { onRequest: answer('all'), onRequestGet: answer('list') } },
    ]);
    const call = async (method: string, pathname: string) => {
      const found = matchRoute(routes, method, pathname);
      if (!found) return null;
      if ('allow' in found) return { allow: found.allow };
      return { text: await (await found.route.handler({ params: found.params })).text(), params: found.params };
    };
    expect(await call('GET', '/api/items')).toEqual({ text: 'list', params: {} });
    expect(await call('POST', '/api/items')).toEqual({ text: 'all', params: {} });
    // A fixed segment before a parameter: /api/items/new is new.ts, and for a GET (which new.ts does not take) [id].ts.
    expect(await call('POST', '/api/items/new')).toEqual({ text: 'make', params: {} });
    expect(await call('GET', '/api/items/new')).toEqual({ text: 'get one', params: { id: 'new' } });
    expect(await call('GET', '/api/items/7')).toEqual({ text: 'get one', params: { id: '7' } });
    // Parameters are handed over raw, as Pages does.
    expect(await call('GET', '/api/items/a%20b')).toEqual({ text: 'get one', params: { id: 'a%20b' } });
    expect(await call('PUT', '/api/items/7')).toEqual({ allow: ['DELETE', 'GET'] });
    expect(await call('PUT', '/api/items/new')).toEqual({ allow: ['DELETE', 'GET', 'POST'] });
  });

  it('routes catch-alls last, with their segments as an array', () => {
    const routes = compileRoutes([
      { file: 'api/files/[[path]].ts', module: { onRequest: answer('rest') } },
      { file: 'api/files/[name].ts', module: { onRequest: answer('one') } },
    ]);
    const params = (pathname: string) => {
      const found = matchRoute(routes, 'GET', pathname);
      return found && 'route' in found ? [found.route.file, found.params] : found;
    };
    expect(params('/api/files/a')).toEqual(['api/files/[name].ts', { name: 'a' }]);
    expect(params('/api/files/a/b/c')).toEqual(['api/files/[[path]].ts', { path: ['a', 'b', 'c'] }]);
    expect(params('/api/files')).toEqual(['api/files/[[path]].ts', { path: [] }]);
    expect(routes.map((route) => route.routePath)).toEqual(['/api/files/:name', '/api/files/:path*']);
  });

  it('refuses what the host does not run', () => {
    expect(() => segmentsOf('api/_middleware.ts')).toThrow(/middleware is not supported/);
    expect(() => compileRoutes([{ file: 'api/x.ts', module: { handler: answer('x') } }])).toThrow(/exports no onRequest/);
    expect(() => segmentsOf('api/[bad-name].ts')).toThrow(/not a route segment/);
  });
});
