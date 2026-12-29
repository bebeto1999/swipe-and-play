import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REVIEW_FORM_OVERHEAD_BYTES, REVIEW_MAX_BYTES } from '@sap/shared';
import { PREVIEW_FORM_OVERHEAD_BYTES, PREVIEW_UPLOAD_MAX_BYTES } from '@sap/shared/preview';
import { MOMENT_UPLOAD_MAX_BYTES } from '@sap/shared/moments';
import { TEASER_UPLOAD_MAX_BYTES } from '@sap/shared/teasers';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { compileRoutes, listFunctionFiles, type FunctionFile, type FunctionModule } from './routes';
import { createLinkPages } from './linkPage';
import { BIG_BODY_BYTES } from './nodeHttp';
import { MAX_BODY_BYTES, PREVIEW_BODY_BYTES, UPLOADS_AT_ONCE, bodyLimitFor, createWebServer, type RunningServer } from './server';
import { loadSite, type AppPage, type Site } from './static';

let dir = '';
let site: Site;
const running: RunningServer[] = [];

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-server-'));
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(path.join(dir, 'assets', 'a-1.js'), 'x');
  writeFileSync(path.join(dir, '_headers'), '/*\n  X-Robots-Tag: noindex\n  ! Access-Control-Allow-Origin\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n');
  site = loadSite(dir);
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.stop(1000)));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function start(files: FunctionFile[], options: { maxBodyBytes?: number; page?: AppPage } = {}) {
  const lines: string[] = [];
  const server = createWebServer({ site, routes: compileRoutes(files), env: {}, release: 'test-1', log: (line) => lines.push(line), page: options.page ?? null, ...(options.maxBodyBytes ? { maxBodyBytes: options.maxBodyBytes } : {}) });
  running.push(server);
  await new Promise<void>((resolve) => server.server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.server.address() as AddressInfo).port;
  return { server, lines, port, base: `http://127.0.0.1:${port}` };
}

interface RawAnswer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

/** A plain HTTP/1.1 request (chunked when `chunks` is given without a length), tolerant of a server that closes early. */
function raw(port: number, options: { method?: string; path: string; headers?: Record<string, string>; chunks?: Buffer[] }): Promise<RawAnswer> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: options.method ?? 'GET', path: options.path, headers: options.headers ?? {} }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (chunk: Buffer) => parts.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', () => undefined);
    for (const chunk of options.chunks ?? []) req.write(chunk);
    req.end();
  });
}

const fn = (file: string, module: FunctionModule): FunctionFile => ({ file, module });

describe('the server', () => {
  it('answers its health route with the release', async () => {
    const { base } = await start([]);
    const response = await fetch(`${base}/healthz`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: true, release: 'test-1' });
  });

  it('takes a body as big as a studio build for review, and no bigger', () => {
    expect(MAX_BODY_BYTES).toBeGreaterThanOrEqual(REVIEW_MAX_BYTES + REVIEW_FORM_OVERHEAD_BYTES);
    expect(MAX_BODY_BYTES).toBeLessThan(REVIEW_MAX_BYTES + 1024 * 1024);
  });

  it('part 5b: takes a preview’s pieces on the preview path alone (about 29 MB), every other path as before', async () => {
    expect(PREVIEW_BODY_BYTES).toBe(PREVIEW_UPLOAD_MAX_BYTES + PREVIEW_FORM_OVERHEAD_BYTES);
    expect(PREVIEW_BODY_BYTES).toBeGreaterThan(MAX_BODY_BYTES);
    expect(bodyLimitFor('/api/reviews/0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e/preview')).toBe(PREVIEW_BODY_BYTES);
    expect(bodyLimitFor('/api/reviews/0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e/preview/')).toBe(PREVIEW_BODY_BYTES);
    for (const other of ['/api/reviews', '/api/reviews/x/preview/more', '/api/photos/check', '/api/reviews/x/previewx']) expect(bodyLimitFor(other), other).toBe(MAX_BODY_BYTES);
    let called = 0;
    const { port } = await start([fn('api/reviews/[id]/preview.ts', { onRequestPost: () => ((called += 1), new Response('read')) }), fn('api/upload.ts', { onRequestPost: () => ((called += 1), new Response('read')) })]);
    const over = String(PREVIEW_BODY_BYTES + 1);
    expect((await raw(port, { method: 'POST', path: '/api/reviews/abc/preview', headers: { 'content-length': over } })).status).toBe(413);
    expect((await raw(port, { method: 'POST', path: '/api/upload', headers: { 'content-length': String(MAX_BODY_BYTES + 1) } })).status).toBe(413);
    expect(called).toBe(0);
  });

  it('part 6: a moment’s pieces have their own limit, on their path alone', () => {
    expect(bodyLimitFor('/api/moments')).toBe(MOMENT_UPLOAD_MAX_BYTES);
    expect(bodyLimitFor('/api/moments/x')).toBe(MAX_BODY_BYTES);
  });

  it('Part 2: a story’s pieces have their own limit, on their path alone', () => {
    expect(bodyLimitFor('/api/teasers')).toBe(TEASER_UPLOAD_MAX_BYTES);
    expect(bodyLimitFor('/api/teasers/x')).toBe(MAX_BODY_BYTES);
  });

  it('refuses a declared body over the limit before any function reads it', async () => {
    let called = false;
    const { port } = await start([fn('api/upload.ts', { onRequestPost: () => ((called = true), new Response('read')) })], { maxBodyBytes: 1024 });
    const answer = await raw(port, { method: 'POST', path: '/api/upload', headers: { 'content-length': '2000' }, chunks: [Buffer.alloc(2000)] });
    expect(answer.status).toBe(413);
    expect(JSON.parse(answer.body)).toEqual({ error: 'too-big' });
    expect(answer.headers.connection).toBe('close');
    expect(called).toBe(false);
  });

  it('cuts a chunked body where it passes the limit, whatever the function answered', async () => {
    let seen = '';
    const { port } = await start(
      [
        fn('api/upload.ts', {
          onRequestPost: async ({ request }: { request: Request }) => {
            try {
              await request.formData();
              return new Response('read');
            } catch (error) {
              seen = (error as Error).name;
              // What apps/api's reviews.ts answers when the form cannot be read: replaced by 413 here.
              return Response.json({ error: 'fields', fields: ['build'] }, { status: 422 });
            }
          },
        }),
      ],
      { maxBodyBytes: 1024 },
    );
    const answer = await raw(port, { method: 'POST', path: '/api/upload', headers: { 'content-type': 'multipart/form-data; boundary=x', 'transfer-encoding': 'chunked' }, chunks: [Buffer.alloc(600, 97), Buffer.alloc(600, 97), Buffer.alloc(600, 97)] });
    expect(answer.status).toBe(413);
    expect(JSON.parse(answer.body)).toEqual({ error: 'too-big' });
    expect(seen).not.toBe('');
  });

  it('streams a body under the limit to the function', async () => {
    const { port } = await start([fn('api/upload.ts', { onRequestPost: async ({ request }: { request: Request }) => new Response(String((await request.arrayBuffer()).byteLength)) })], { maxBodyBytes: 1024 });
    expect((await raw(port, { method: 'POST', path: '/api/upload', headers: { 'transfer-encoding': 'chunked' }, chunks: [Buffer.alloc(500), Buffer.alloc(500)] })).body).toBe('1000');
    expect((await raw(port, { method: 'POST', path: '/api/upload', headers: { 'content-length': '1024' }, chunks: [Buffer.alloc(1024)] })).body).toBe('1024');
  });

  it('streams an answer through chunk by chunk (the AI maker), never gathering it', async () => {
    let release!: () => void;
    const later = new Promise<void>((resolve) => (release = resolve));
    let secondSent = false;
    const { port } = await start([
      fn('api/stream.ts', {
        onRequest: () =>
          new Response(
            new ReadableStream<Uint8Array>({
              async start(controller) {
                controller.enqueue(new TextEncoder().encode('event: first\n\n'));
                await later;
                secondSent = true;
                controller.enqueue(new TextEncoder().encode('event: second\n\n'));
                controller.close();
              },
            }),
            { headers: { 'content-type': 'text/event-stream' } },
          ),
      }),
    ]);
    const received = await new Promise<{ firstAlone: boolean; all: string; headers: IncomingHttpHeaders }>((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port, path: '/api/stream' }, (res) => {
        let all = '';
        let firstAlone = false;
        res.on('data', (chunk: Buffer) => {
          all += chunk.toString('utf8');
          if (all.includes('first') && !all.includes('second')) {
            firstAlone = !secondSent;
            release();
          }
        });
        res.on('end', () => resolve({ firstAlone, all, headers: res.headers }));
      });
      req.on('error', reject);
      req.end();
    });
    expect(received.firstAlone).toBe(true);
    expect(received.all).toBe('event: first\n\nevent: second\n\n');
    expect(received.headers['transfer-encoding']).toBe('chunked');
    expect(received.headers['content-type']).toBe('text/event-stream');
  });

  it('hands the function the visitor\'s address and the public URL', async () => {
    const { port } = await start([
      fn('api/echo.ts', { onRequest: ({ request }: { request: Request }) => Response.json({ ip: request.headers.get('cf-connecting-ip'), url: request.url, method: request.method }) }),
    ]);
    const answer = await raw(port, { path: '/api/echo?x=1', headers: { host: 'play.sholagames.com', 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-proto': 'https' } });
    expect(JSON.parse(answer.body)).toEqual({ ip: '203.0.113.9', url: 'https://play.sholagames.com/api/echo?x=1', method: 'GET' });
    const bad = await raw(port, { path: '/api/echo', headers: { host: 'evil.test/other' } });
    expect(JSON.parse(bad.body).url).toBe('http://localhost/api/echo');
  });

  it('answers 405 with Allow, 404 under /api, and 500 for a function that throws', async () => {
    const { base, lines } = await start([fn('api/only-post.ts', { onRequestPost: () => new Response('ok') }), fn('api/broken.ts', { onRequest: () => Promise.reject(new Error('boom')) })]);
    const wrong = await fetch(`${base}/api/only-post`);
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get('allow')).toBe('POST');
    expect(await wrong.json()).toEqual({ error: 'method' });
    const missing = await fetch(`${base}/api/nothing-here`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'not-found' });
    const broken = await fetch(`${base}/api/broken`);
    expect(broken.status).toBe(500);
    expect(await broken.json()).toEqual({ error: 'server' });
    expect(lines.some((line) => line.includes('/api/broken threw Error: boom'))).toBe(true);
  });

  it('tracks the functions\' waitUntil work, logs a failure, and waits for it when stopping', async () => {
    let finish!: () => void;
    const { base, server, lines } = await start([
      fn('api/later.ts', {
        onRequest: ({ waitUntil }: { waitUntil(p: Promise<unknown>): void }) => {
          waitUntil(new Promise<void>((resolve) => (finish = resolve)));
          waitUntil(Promise.reject(new Error('settle failed')));
          return new Response('answered');
        },
      }),
    ]);
    expect(await (await fetch(`${base}/api/later`)).text()).toBe('answered');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.pending()).toBe(1);
    expect(lines).toContain('waitUntil: failed settle failed');
    setTimeout(() => finish(), 100);
    await server.stop(5000);
    expect(server.pending()).toBe(0);
  });

  it('2026-12-28: a visitor who left before the answer began is not waited for: a release never holds the site for them', async () => {
    let cancelled = false;
    const { server, port } = await start([
      fn('api/slow.ts', {
        onRequest: async () => {
          await new Promise((resolve) => setTimeout(resolve, 200));
          // More than the socket takes in one go, and never finished: only a visitor who is there reads on.
          return new Response(new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(new Uint8Array(256 * 1024)), cancel: () => void (cancelled = true) }));
        },
      }),
    ]);
    const req = httpRequest({ host: '127.0.0.1', port, path: '/api/slow' });
    req.on('error', () => undefined);
    req.end();
    setTimeout(() => req.destroy(), 50);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(server.active()).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(server.active()).toBe(0);
    expect(cancelled).toBe(true);
    const from = Date.now();
    await server.stop(5000);
    expect(Date.now() - from).toBeLessThan(500);
  });

  it('2026-12-28: takes so many big uploads at once; the next is told to try again before it is read, and small calls go on', async () => {
    const held: (() => void)[] = [];
    const { port, base, server } = await start([
      fn('api/teasers/index.ts', { onRequestPost: () => new Promise<Response>((resolve) => held.push(() => resolve(new Response('stored')))) }),
      fn('api/small.ts', { onRequestPost: async ({ request }: { request: Request }) => new Response(await request.text()) }),
    ]);
    const upload = () => {
      const req = httpRequest({ host: '127.0.0.1', port, path: '/api/teasers', method: 'POST', headers: { 'content-length': String(BIG_BODY_BYTES + 1) } });
      const status = new Promise<{ status: number; body: string }>((resolve) =>
        req.on('response', (res) => {
          let body = '';
          res.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
        }),
      );
      req.on('error', () => undefined);
      // Only its beginning: the server must answer on what the upload says of itself.
      req.write(Buffer.alloc(1000));
      return { req, status };
    };
    const first = Array.from({ length: UPLOADS_AT_ONCE }, upload);
    while (held.length < UPLOADS_AT_ONCE) await new Promise((resolve) => setTimeout(resolve, 10));
    const refused = await upload().status;
    expect(refused).toEqual({ status: 503, body: '{"error":"unavailable"}' });
    expect(held).toHaveLength(UPLOADS_AT_ONCE);
    expect(await (await fetch(`${base}/api/small`, { method: 'POST', body: 'hi' })).text()).toBe('hi');
    // One done: there is room again.
    held[0]?.();
    expect((await first[0]?.status)?.status).toBe(200);
    while (server.active() >= UPLOADS_AT_ONCE) await new Promise((resolve) => setTimeout(resolve, 10));
    const next = upload();
    while (held.length <= UPLOADS_AT_ONCE) await new Promise((resolve) => setTimeout(resolve, 10));
    for (const done of held) done();
    expect((await next.status).status).toBe(200);
    for (const { req } of [...first, next]) req.destroy();
  });

  it('serves the built app around the functions, with _headers', async () => {
    const { base } = await start([]);
    const home = await fetch(`${base}/anything/at/all`);
    expect(home.status).toBe(200);
    expect(await home.text()).toContain('<title>app</title>');
    expect(home.headers.get('x-robots-tag')).toBe('noindex');
    expect(home.headers.has('access-control-allow-origin')).toBe(false);
    const asset = await fetch(`${base}/assets/a-1.js`, { method: 'HEAD' });
    expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(asset.headers.get('content-length')).toBe('1');
  });

  it('says in the app\'s page what a shared link shows: GET, HEAD and 304 as they go over the wire (2026-12-29)', async () => {
    const { port } = await start([], { page: createLinkPages({ site, origin: 'https://play.example' }).page });
    const ask = (method: string, headers: Record<string, string> = {}) => raw(port, { method, path: '/?creator=swipeandplay&l=fr&x=%22%3E%3Cb%3E', headers: { host: 'evil.example', 'user-agent': 'WhatsApp/2.23.20.0', ...headers } });
    const page = await ask('GET');
    expect(page.status).toBe(200);
    expect(page.body).toContain('<meta property="og:url" content="https://play.example/?creator=swipeandplay&amp;l=fr" />');
    expect(page.body).toContain('Découvre les jeux de Swipe And Play');
    expect(page.body).not.toMatch(/evil\.example|<b>/);
    expect(page.headers['content-length']).toBe(String(Buffer.byteLength(page.body)));
    expect(page.headers['x-robots-tag']).toBe('noindex');
    const head = await ask('HEAD');
    const same = ({ date: _date, ...headers }: IncomingHttpHeaders) => headers;
    expect([head.status, head.body, same(head.headers)]).toEqual([200, '', same(page.headers)]);
    const kept = await ask('GET', { 'if-none-match': String(page.headers.etag) });
    expect([kept.status, kept.body, kept.headers.etag]).toEqual([304, '', page.headers.etag]);
  });

  it('runs apps/api\'s real functions with the env it is given', async () => {
    const FUNCTIONS = path.resolve(__dirname, '..', '..', 'api', 'functions');
    const files = await Promise.all(listFunctionFiles(FUNCTIONS).map(async (file) => fn(file, (await import(pathToFileURL(path.join(FUNCTIONS, file)).href)) as FunctionModule)));
    const { base } = await start(files);
    const health = await fetch(`${base}/api/ai/health`);
    expect(await health.json()).toEqual({ ok: true, mode: 'offline', model: 'claude-opus-5-5' });
    const check = await fetch(`${base}/api/photos/check`, { method: 'POST', body: new Uint8Array(10) });
    expect(check.status).toBe(503);
    expect(await check.json()).toEqual({ error: 'not-configured' });
    const wrong = await fetch(`${base}/api/reviews`, { method: 'PUT' });
    expect(wrong.status).toBe(405);
  });
});
