import { describe, expect, it } from 'vitest';
import { onRequest } from '../functions/u/[[path]]';
import { originListFrom } from './csp';
import { headersFile, headersFor, REVALIDATE_CACHE_CONTROL, studioGameHeaders, policyMark } from './headers';
import { KEEPER_URL, keeperEtag, OWN_FILES_URL } from './keeper';
import { etagMatches, serveStudioGame, studioGameCspOptions, studioGameRoute, type GameBucket, type GameObject, type GamesEnv } from './studioGames';

const GAME = 'u-8f1e2d3c4b5a';
const OTHER = 'u-0123456789ab';
const IMMUTABLE = 'public, max-age=31536000, immutable';
const OPTIONS = { feedOrigins: ['https://feed.example'], dev: false, gamesOrigin: 'https://games.example', supabaseOrigin: 'https://proj.supabase.co', mediaOrigin: 'https://media.example' };
const VARS = { HOST_ORIGINS: 'https://feed.example', SUPABASE_URL: 'https://proj.supabase.co', MEDIA_ORIGIN: 'https://media.example' };
/** What Pages sends for a catalog build's page (`/builds/*`), names in lower case as `Headers` gives them. */
const BUILD_PAGE = Object.fromEntries(Object.entries(headersFor('/builds/pop-parade/', OPTIONS)).map(([name, value]) => [name.toLowerCase(), value]));
/** What every `/u/*` answer carries: a catalog build page's headers, its policy plus the feed frame's sandbox. */
const BUILD = { ...BUILD_PAGE, 'content-security-policy': `${BUILD_PAGE['content-security-policy']}; sandbox allow-scripts` };
/** A key the review could have written (`studioGameKey`): the only kind the function may ask the bucket for. */
const GAME_KEY = /^games\/u-[0-9a-f]{12}\/[A-Za-z0-9][A-Za-z0-9_./-]*$/;

interface FakeFile {
  text: string;
  contentType?: string;
  cacheControl?: string;
}

/** An R2 bucket in memory: what was asked (`get` or `head`, the key) and which bodies were cancelled unread. */
function fakeBucket(files: Record<string, FakeFile>, { fail = false } = {}) {
  const calls: Array<[method: 'get' | 'head', key: string]> = [];
  const cancelled: string[] = [];
  const meta = (key: string): GameObject | null => {
    const file = files[key];
    if (!file) return null;
    return {
      size: new TextEncoder().encode(file.text).byteLength,
      httpEtag: `"etag-${key.length}"`,
      httpMetadata: { ...(file.contentType ? { contentType: file.contentType } : {}), ...(file.cacheControl ? { cacheControl: file.cacheControl } : {}) },
    };
  };
  const bucket: GameBucket = {
    async get(key) {
      calls.push(['get', key]);
      if (fail) throw new Error('R2 is down');
      const object = meta(key);
      if (!object) return null;
      const bytes = new TextEncoder().encode(files[key]?.text ?? '');
      // Pulled only when read (highWaterMark 0), so a cancel before any read is seen.
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
          cancel() {
            cancelled.push(key);
          },
        },
        { highWaterMark: 0 },
      );
      return { ...object, body };
    },
    async head(key) {
      calls.push(['head', key]);
      if (fail) throw new Error('R2 is down');
      return meta(key);
    },
  };
  return { bucket, calls, cancelled };
}

const env = (bucket?: GameBucket, vars: Partial<typeof VARS> = VARS): GamesEnv => ({ ...vars, ...(bucket ? { MEDIA: bucket } : {}) });
const call = (e: GamesEnv, path: string, init: RequestInit = {}) => serveStudioGame(new Request(`https://games.example${path}`, init), e);
const headersOf = (response: Response) => Object.fromEntries(response.headers);
const etagOf = (key: string) => `"etag-${key.length}"`;

const FILES: Record<string, FakeFile> = {
  [`games/${GAME}/index.html`]: { text: '<!doctype html><script src="game.js"></script>', contentType: 'text/html; charset=utf-8', cacheControl: IMMUTABLE },
  [`games/${GAME}/game.js`]: { text: 'go()', contentType: 'text/javascript; charset=utf-8', cacheControl: IMMUTABLE },
  [`games/${GAME}/assets/a1.GLB`]: { text: 'glTF' },
  [`games/${GAME}/a/b.js`]: { text: 'nested', contentType: 'text/javascript; charset=utf-8', cacheControl: IMMUTABLE },
  // What a traversal would reach if it got through: none of these may ever be served.
  [`games/${GAME}/secret`]: { text: 'no' },
  [`games/${OTHER}/index.html`]: { text: 'other game', contentType: 'text/html; charset=utf-8', cacheControl: IMMUTABLE },
  ['games/secret']: { text: 'no' },
  ['secret']: { text: 'no' },
  ['reviews/x/y.zip']: { text: 'no' },
};

describe('the game origin serves published studio games at /u/<game id>/ (the merge, step 7 "Play")', () => {
  it('serves a file with its stored type and cache, an ETag, and exactly the /builds/* headers otherwise', async () => {
    const { bucket, calls } = fakeBucket(FILES);
    const response = await call(env(bucket), `/u/${GAME}/game.js`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('go()');
    expect(headersOf(response)).toEqual({
      ...BUILD,
      'cache-control': IMMUTABLE,
      'content-type': 'text/javascript; charset=utf-8',
      etag: etagOf(`games/${GAME}/game.js`),
    });
    expect(calls).toEqual([['get', `games/${GAME}/game.js`]]);
    // The security headers themselves: the build policy (WebAssembly, the feed as the only frame ancestor), CORS, noindex.
    expect(response.headers.get('Content-Security-Policy')).toContain("script-src 'self' https://games.example 'wasm-unsafe-eval';");
    expect(response.headers.get('Content-Security-Policy')).toMatch(/frame-ancestors https:\/\/feed\.example; sandbox allow-scripts$/);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    // The one source: what headers.ts gives `_headers` for a build page.
    const page = headersFor('/builds/x/index.html', OPTIONS);
    expect(studioGameHeaders(OPTIONS)).toEqual({ ...page, 'Content-Security-Policy': `${page['Content-Security-Policy']}; sandbox allow-scripts` });
    expect(headersFile(OPTIONS)).toContain(`  Content-Security-Policy: ${BUILD_PAGE['content-security-policy']}\n`);
  });

  it('the folder serves its index.html; without its slash it redirects there (the query kept, nothing read)', async () => {
    const { bucket, calls } = fakeBucket(FILES);
    for (const path of [`/u/${GAME}/`, `/u/${GAME}/?from=feed`, `/u/${GAME}/index.html`]) {
      const response = await call(env(bucket), path);
      expect(response.status, path).toBe(200);
      expect(await response.text(), path).toContain('<!doctype html>');
      expect(response.headers.get('Content-Type'), path).toBe('text/html; charset=utf-8');
      expect(response.headers.get('Content-Security-Policy'), path).toBe(BUILD['content-security-policy']);
    }
    expect(calls.map(([, key]) => key)).toEqual(Array(3).fill(`games/${GAME}/index.html`));
    calls.length = 0;
    for (const [path, location, method] of [
      [`/u/${GAME}`, `/u/${GAME}/`, 'GET'],
      [`/u/${GAME}?from=feed&x=1`, `/u/${GAME}/?from=feed&x=1`, 'GET'],
      [`/u/${GAME}`, `/u/${GAME}/`, 'HEAD'],
    ] as const) {
      const response = await call(env(bucket), path, { method });
      expect(response.status, path).toBe(308);
      expect(headersOf(response), path).toEqual({ ...BUILD, location });
      expect(await response.text()).toBe('');
    }
    expect(calls).toEqual([]);
  });

  it('404, with the origin headers: not a game id, no such game or file, the bare prefix, a folder (no listing)', async () => {
    const { bucket } = fakeBucket(FILES);
    const paths = [
      '/u/',
      '/u',
      '/u/abc/',
      `/u/${GAME.toUpperCase()}/index.html`,
      `/u/${GAME.slice(0, -1)}/`,
      `/u/${GAME}0/`,
      `/u/x${GAME}/`,
      '/u/u-aaaaaaaaaaaa/',
      `/u/${GAME}/missing.js`,
      `/u/${GAME}/assets/`,
      `/u/${GAME}/a/`,
      `/u/${GAME}/assets`,
      '/builds/pop-parade/',
      '/',
    ];
    for (const path of paths) {
      const response = await call(env(bucket), path);
      expect(response.status, path).toBe(404);
      expect(headersOf(response), path).toEqual({ ...BUILD, 'content-type': 'text/plain; charset=utf-8' });
      expect(await response.text(), path).toBe('Not found\n');
    }
    const head = await call(env(bucket), `/u/${GAME}/missing.js`, { method: 'HEAD' });
    expect(head.status).toBe(404);
    expect(head.headers.get('Content-Security-Policy')).toBe(BUILD['content-security-policy']);
    expect(await head.text()).toBe('');
  });

  it('traversal and odd paths are 404, and the bucket is never asked for a key outside a game’s folder', async () => {
    const { bucket, calls } = fakeBucket(FILES);
    const attempts = [
      `/u/${GAME}/../secret`,
      `/u/${GAME}/../../secret`,
      `/u/${GAME}/%2e%2e/secret`,
      `/u/${GAME}/%2E%2E/%2e%2e/secret`,
      `/u/${GAME}/.%2e/secret`,
      `/u/${GAME}/%2e%2e%2fsecret`,
      `/u/${GAME}/..%2fsecret`,
      `/u/${GAME}/a%2Fb.js`,
      `/u/${GAME}/a%2fb.js`,
      `/u/${GAME}/a%5Cb.js`,
      `/u/${GAME}/a%5cb.js`,
      `/u/${GAME}/%5c..%5csecret`,
      `/u/${GAME}/%252e%252e/secret`,
      `/u/${GAME}/%252fsecret`,
      `/u/${GAME}//game.js`,
      `/u/${GAME}/a//b.js`,
      `/u/${GAME}/a%20b.js`,
      `/u/${GAME}/%00game.js`,
      `/u/${GAME}/~game.js`,
      `/u/${GAME}/_game.js`,
      `/u/${GAME}/%E0%A4%A`,
      `/u/${GAME}/%`,
      `/u/%2e%2e/reviews/x/y.zip`,
      `/u/${GAME}%2f..%2f..%2fsecret`,
      `/u/${GAME}%2Fgame.js`,
    ];
    for (const path of attempts) {
      const response = await call(env(bucket), path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('Content-Security-Policy'), path).toBe(BUILD['content-security-policy']);
    }
    for (const [, key] of calls) {
      expect(key).toMatch(GAME_KEY);
      expect(key.split('/')).not.toContain('..');
    }
    // A path the URL parser resolves first lands on a plain address of the origin (another game's folder is just that game).
    expect((await call(env(bucket), `/u/${GAME}/%2e%2e/${OTHER}/`)).status).toBe(200);
  });

  it('reads the raw path itself, so a path no URL parser has resolved is refused too', () => {
    for (const raw of [
      `/u/${GAME}/../secret`,
      `/u/${GAME}/./index.html`,
      `/u/${GAME}/%2e/index.html`,
      `/u/${GAME}/a/../../${OTHER}/index.html`,
      `/u/${GAME}/%2e%2e/secret`,
      `/u/${GAME}/%2E%2e/secret`,
      `/u/${GAME}/.%2E/secret`,
      `/u/${GAME}/a\\b.js`,
      `/u/${GAME}/a%2fb.js`,
      `/u/${GAME}/a%5Cb.js`,
      `/u/${GAME}//index.html`,
      `/u/${GAME}/%`,
      '/u/../secret',
      '/u//index.html',
      '/x/u/u-8f1e2d3c4b5a/',
    ]) {
      expect(studioGameRoute(raw), raw).toBeNull();
    }
    expect(studioGameRoute(`/u/${GAME}/`)).toEqual({ kind: 'file', game: GAME, path: 'index.html', key: `games/${GAME}/index.html` });
    expect(studioGameRoute(`/u/${GAME}/assets/a1.GLB`)).toEqual({ kind: 'file', game: GAME, path: 'assets/a1.GLB', key: `games/${GAME}/assets/a1.GLB` });
    // One decoding per segment: a plain character written encoded is that character.
    expect(studioGameRoute(`/u/${GAME}/a%2Db.js`)).toMatchObject({ key: `games/${GAME}/a-b.js` });
    expect(studioGameRoute(`/u/${GAME}`)).toEqual({ kind: 'folder', location: `/u/${GAME}/` });
  });

  it('304 when If-None-Match names the ETag (weak, in a list, or *): no body, the stored cache, the origin headers', async () => {
    const key = `games/${GAME}/game.js`;
    const { bucket, cancelled } = fakeBucket(FILES);
    for (const value of [etagOf(key), `W/${etagOf(key)}`, `"other", ${etagOf(key)}`, '*']) {
      const response = await call(env(bucket), `/u/${GAME}/game.js`, { headers: { 'If-None-Match': value } });
      expect(response.status, value).toBe(304);
      expect(await response.text()).toBe('');
      expect(headersOf(response), value).toEqual({ ...BUILD, 'cache-control': IMMUTABLE, etag: etagOf(key) });
    }
    expect(cancelled).toEqual(Array(4).fill(key));
    const changed = await call(env(bucket), `/u/${GAME}/game.js`, { headers: { 'If-None-Match': '"older"' } });
    expect(changed.status).toBe(200);
    expect(await changed.text()).toBe('go()');
    const head = await call(env(bucket), `/u/${GAME}/game.js`, { method: 'HEAD', headers: { 'If-None-Match': etagOf(key) } });
    expect(head.status).toBe(304);
    expect(etagMatches(null, '"a"')).toBe(false);
    expect(etagMatches('"a" , W/"b"', 'W/"b"')).toBe(true);
    expect(etagMatches('"ab"', '"a"')).toBe(false);
  });

  it('part 6: the game’s page gets the rolling recorder before </body>, under an ETag of its own; no other file changes', async () => {
    const { bucket } = fakeBucket({
      ...FILES,
      [`games/${GAME}/index.html`]: { text: '<!doctype html><body><script src="game.js"></script></body></html>', contentType: 'text/html; charset=utf-8', cacheControl: IMMUTABLE },
    });
    const key = `games/${GAME}/index.html`;
    // 2026-12-29: and its policy's mark: Safari keeps an old policy when the page is answered "not changed".
    const pageEtag = keeperEtag(etagOf(key)).replace(/"$/, `-p${policyMark(`${BUILD['content-security-policy']} ${OWN_FILES_URL}`)}"`);
    const response = await call(env(bucket), `/u/${GAME}/`);
    // Asked for again each time, whatever the review stored with it (a year).
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    expect(await response.text()).toBe(`<!doctype html><body><script src="${OWN_FILES_URL}"></script>\n<script src="game.js"></script><script src="${KEEPER_URL}"></script>\n</body></html>`);
    expect(response.headers.get('ETag')).toBe(pageEtag);
    expect(response.headers.get('ETag')).not.toBe(etagOf(key));
    // The stored ETag no longer answers 304 for the page (an old copy without the keeper is fetched again); the new one does.
    expect((await call(env(bucket), `/u/${GAME}/`, { headers: { 'If-None-Match': etagOf(key) } })).status).toBe(200);
    expect((await call(env(bucket), `/u/${GAME}/`, { headers: { 'If-None-Match': keeperEtag(etagOf(key)) } })).status).toBe(200);
    expect((await call(env(bucket), `/u/${GAME}/`, { headers: { 'If-None-Match': pageEtag } })).status).toBe(304);
    // HEAD of the page: the ETag, no length (known only once read).
    const head = await call(env(bucket), `/u/${GAME}/index.html`, { method: 'HEAD' });
    expect(head.headers.get('ETag')).toBe(pageEtag);
    expect(head.headers.get('Content-Length')).toBeNull();
    // Any other file streams as stored.
    const js = await call(env(bucket), `/u/${GAME}/game.js`);
    expect(js.headers.get('ETag')).toBe(etagOf(`games/${GAME}/game.js`));
    expect(await js.text()).not.toContain('sap-keep');
  });

  it('HEAD: the GET’s headers and the length, no body, read with head() (never get())', async () => {
    const { bucket, calls } = fakeBucket(FILES);
    const response = await call(env(bucket), `/u/${GAME}/game.js`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
    expect(headersOf(response)).toEqual({
      ...BUILD,
      'cache-control': IMMUTABLE,
      'content-type': 'text/javascript; charset=utf-8',
      'content-length': '4',
      etag: etagOf(`games/${GAME}/game.js`),
    });
    expect(calls).toEqual([['head', `games/${GAME}/game.js`]]);
  });

  it('405 for every other method, with Allow and the origin headers; the bucket untouched', async () => {
    const { bucket, calls } = fakeBucket(FILES);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const response = await call(env(bucket), `/u/${GAME}/game.js`, { method });
      expect(response.status, method).toBe(405);
      expect(headersOf(response), method).toEqual({ ...BUILD, allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
    }
    expect(calls).toEqual([]);
  });

  it('falls back to the type of the extension, and to the builds’ no-cache, when the object has neither', async () => {
    const { bucket } = fakeBucket(FILES);
    const response = await call(env(bucket), `/u/${GAME}/assets/a1.GLB`);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('model/gltf-binary');
    expect(response.headers.get('Cache-Control')).toBe(REVALIDATE_CACHE_CONTROL);
    expect(response.headers.get('Content-Security-Policy')).toBe(BUILD['content-security-policy']);
    // The map itself is `@sap/shared` `contentTypeOf`'s, tested there (contentTypes.test.ts; the merge's step 9).
  });

  it('misconfigured or failing: no feed origin serves nothing; no bucket or a bucket error answers 503 (no-store)', async () => {
    const { bucket, calls } = fakeBucket(FILES);
    const unset = await call(env(bucket, { ...VARS, HOST_ORIGINS: ' , ' }), `/u/${GAME}/game.js`);
    expect(unset.status).toBe(503);
    expect(unset.headers.get('Cache-Control')).toBe('no-store');
    expect(unset.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(calls).toEqual([]);
    const unbound = await call(env(undefined), `/u/${GAME}/game.js`);
    expect(unbound.status).toBe(503);
    expect(headersOf(unbound)).toEqual({ ...BUILD, 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' });
    const down = fakeBucket(FILES, { fail: true });
    for (const method of ['GET', 'HEAD']) {
      const response = await call(env(down.bucket), `/u/${GAME}/game.js`, { method });
      expect(response.status, method).toBe(503);
      expect(headersOf(response), method).toEqual({ ...BUILD, 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' });
    }
  });

  it('makes its policy from [vars] as the build makes it from VITE_* (the same list rules, https origins only)', () => {
    expect(studioGameCspOptions(VARS, 'https://games.example')).toEqual(OPTIONS);
    expect(studioGameCspOptions({ HOST_ORIGINS: ' https://feed.example/ , ', SUPABASE_URL: 'https://proj.supabase.co/', MEDIA_ORIGIN: 'https://media.example/' }, 'https://games.example')).toEqual(OPTIONS);
    expect(studioGameCspOptions({ HOST_ORIGINS: 'https://feed.example', MEDIA_ORIGIN: '' }, 'https://games.example')).toEqual({ ...OPTIONS, supabaseOrigin: null, mediaOrigin: null });
    expect(studioGameCspOptions({ HOST_ORIGINS: 'https://feed.example', SUPABASE_URL: 'http://proj.supabase.co', MEDIA_ORIGIN: 'not a url' }, 'https://games.example')).toEqual({ ...OPTIONS, supabaseOrigin: null, mediaOrigin: null });
    expect(studioGameCspOptions({})).toBeNull();
    expect(originListFrom(' https://a.example/, ,https://b.example//')).toEqual(['https://a.example', 'https://b.example']);
    expect(originListFrom(undefined)).toEqual([]);
  });

  it('the Pages Function (functions/u/[[path]].ts) hands its request and env to serveStudioGame', async () => {
    const { bucket } = fakeBucket(FILES);
    const response = await onRequest({ request: new Request(`https://games.example/u/${GAME}/`), env: env(bucket) });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Security-Policy')).toBe(BUILD['content-security-policy']);
  });
});
