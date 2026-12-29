import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadSite, parseRange, serveStatic, type Site } from './static';

let dir = '';
let site: Site;
const VIDEO = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));

function write(file: string, content: string | Buffer) {
  const full = path.join(dir, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
}

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-site-'));
  write('index.html', '<!doctype html><title>app</title>');
  write('assets/index-3f2a1b.js', 'console.log(1)');
  write('about.html', '<p>about</p>');
  write('docs/index.html', '<p>docs</p>');
  write('studio/index.html', '<p>studio</p>');
  write('studio/assets/boot-1a2b3c.js', 'studio');
  write('catalog/index.json', '{"games":[]}');
  write('clips/a.mp4', VIDEO);
  write('sp ace/file name.txt', 'spaced');
  write('_headers', ['/*', '  X-Robots-Tag: noindex', '  ! Access-Control-Allow-Origin', '/', '  Cache-Control: no-cache', '/assets/*', '  Cache-Control: public, max-age=31536000, immutable', '/studio/assets/*', '  Cache-Control: public, max-age=31536000, immutable'].join('\n'));
  write('_redirects', '/old /new 301');
  site = loadSite(dir);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const get = (url: string, init: RequestInit = {}) => serveStatic(site, new Request(`https://play.sholagames.com${url}`, init));

describe('the built app served as Pages serves it', () => {
  it('serves the files with their type, an ETag and _headers', async () => {
    const home = get('/');
    expect(home.status).toBe(200);
    expect(home.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(home.headers.get('cache-control')).toBe('no-cache');
    expect(home.headers.get('x-robots-tag')).toBe('noindex');
    expect(home.headers.has('access-control-allow-origin')).toBe(false);
    expect(home.headers.get('etag')).toMatch(/^"[0-9a-f]+-[0-9a-f]+"$/);
    expect(await home.text()).toContain('<title>app</title>');
    const script = get('/assets/index-3f2a1b.js');
    // The merge's step 9: the type from `@sap/shared` `contentTypeOf`, the one map (`text/javascript`, RFC 9239).
    expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(script.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(get('/catalog/index.json').headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    expect(await get('/sp%20ace/file%20name.txt').text()).toBe('spaced');
  });

  it('answers every unknown path with the app (a single-page app: no 404.html)', async () => {
    for (const url of ['/some/route', '/game/abc?x=1', '/studio/projects/1', '/_headers', '/_redirects', '/../../etc/passwd', '/%2e%2e/%2e%2e/package.json']) {
      const response = get(url);
      expect(response.status, url).toBe(200);
      expect(await response.text(), url).toContain('<title>app</title>');
    }
    // /index.html's no-cache rule is not this path's: Pages' default caching.
    expect(get('/some/route').headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
  });

  it('2026-12-28: answers 404, never kept, for a part of the bundle that is not in this release (never the app as if it were that script)', async () => {
    for (const url of ['/assets/none.js', '/assets/Create-OLDHASH1.js?v=1', '/studio/assets/gone.css']) {
      const response = get(url);
      expect(response.status, url).toBe(404);
      expect(response.headers.get('cache-control'), url).toBe('no-store');
      expect(response.headers.get('x-robots-tag'), url).toBe('noindex');
      expect(await response.text(), url).not.toContain('<title>');
    }
    expect(get('/studio/assets/boot-1a2b3c.js').status).toBe(200);
    expect(get('/some/page').status).toBe(200);
  });

  it('2026-12-28: a redirect always stays on this site, however many slashes the path starts with', () => {
    for (const url of ['//evil.example/index', '//evil.example/index/', '/%2Fevil.example/index', '///evil.example/index']) {
      const response = get(url);
      expect(response.status, url).toBe(308);
      expect(new URL(response.headers.get('location') ?? '', 'https://play.test').origin, url).toBe('https://play.test');
    }
  });

  it('uses pretty URLs and redirects as Pages does (308, the query kept)', () => {
    expect(get('/about').status).toBe(200);
    const redirects: [string, string][] = [
      ['/about.html', '/about'],
      ['/about.html?x=1', '/about?x=1'],
      ['/index.html', '/'],
      ['/docs', '/docs/'],
      ['/docs/index.html', '/docs/'],
      ['/docs/index', '/docs/'],
      ['/about/', '/about'],
      ['/studio/index.html?a=b%20c', '/studio/?a=b%20c'],
    ];
    for (const [from, to] of redirects) {
      const response = get(from);
      expect(response.status, from).toBe(308);
      expect(response.headers.get('location'), from).toBe(to);
      // _headers applies to redirects too.
      expect(response.headers.get('x-robots-tag'), from).toBe('noindex');
    }
    expect(get('/docs/').status).toBe(200);
  });

  it('answers a repeat visit with 304 and a HEAD with no body', async () => {
    const etag = get('/about').headers.get('etag') ?? '';
    const again = get('/about', { headers: { 'if-none-match': etag } });
    expect(again.status).toBe(304);
    expect(again.body).toBeNull();
    expect(get('/about', { headers: { 'if-none-match': `W/${etag}, "other"` } }).status).toBe(304);
    const head = get('/clips/a.mp4', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe('1000');
    expect(head.body).toBeNull();
  });

  it('answers one byte range (Safari\'s video requests)', async () => {
    const part = get('/clips/a.mp4', { headers: { range: 'bytes=10-19' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 10-19/1000');
    expect(part.headers.get('content-type')).toBe('video/mp4');
    expect(Buffer.from(await part.arrayBuffer()).equals(VIDEO.subarray(10, 20))).toBe(true);
    const tail = get('/clips/a.mp4', { headers: { range: 'bytes=-100' } });
    expect(tail.headers.get('content-range')).toBe('bytes 900-999/1000');
    expect(get('/clips/a.mp4', { headers: { range: 'bytes=2000-' } }).status).toBe(416);
    expect(get('/clips/a.mp4', { headers: { range: 'bytes=0-1,5-6' } }).status).toBe(200);
    expect(get('/clips/a.mp4', { headers: { range: 'bytes=0-1', 'if-range': '"stale"' } }).status).toBe(200);
  });

  it('refuses other methods with 405, as Pages', () => {
    const post = get('/', { method: 'POST', body: 'x' });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD');
  });

  it('never indexes the Pages files and names the ones it does not apply', () => {
    expect(site.files.has('/_headers')).toBe(false);
    expect(site.files.has('/_redirects')).toBe(false);
    expect(site.unsupported).toEqual(['_redirects']);
    expect(site.headerProblems).toEqual([]);
  });

  it('serves the nearest 404.html with 404 when the build has one', async () => {
    write('404.html', '<p>root 404</p>');
    write('docs/404.html', '<p>docs 404</p>');
    const withPages = loadSite(dir);
    const missing = serveStatic(withPages, new Request('https://x.test/docs/deep/missing'));
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe('<p>docs 404</p>');
    expect(await serveStatic(withPages, new Request('https://x.test/nothing')).text()).toBe('<p>root 404</p>');
    rmSync(path.join(dir, '404.html'));
    rmSync(path.join(dir, 'docs', '404.html'));
  });

  it('reads Range headers strictly', () => {
    expect(parseRange(null, 10)).toBeNull();
    expect(parseRange('bytes=0-', 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=5-50', 10)).toEqual({ start: 5, end: 9 });
    expect(parseRange('bytes=-0', 10)).toBe('unsatisfiable');
    expect(parseRange('bytes=8-3', 10)).toBe('unsatisfiable');
    expect(parseRange('items=0-1', 10)).toBeNull();
  });
});
