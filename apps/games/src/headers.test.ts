import { describe, expect, it } from 'vitest';
import { cspHeader } from './csp';
import { ASSETS_CACHE_CONTROL, headersFile, headersFor, matchesPath, REVALIDATE_CACHE_CONTROL, studioGameHeaders, policyMark, withPolicyMark } from './headers';

const PRODUCTION = { feedOrigins: ['https://feed.example'], dev: false, supabaseOrigin: null, mediaOrigin: null };

/** What Pages would send for a path, read from the `_headers` text itself (rules in order, `!` detaches). */
function fromFile(text: string, path: string): Record<string, string> {
  const headers: Record<string, string> = {};
  let current: string | null = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('#') || line.trim() === '') continue;
    if (!line.startsWith(' ')) {
      current = line.trim();
      continue;
    }
    if (!current || !matchesPath(current, path)) continue;
    const body = line.trim();
    if (body.startsWith('! ')) delete headers[body.slice(2)];
    else {
      const at = body.indexOf(': ');
      headers[body.slice(0, at)] = body.slice(at + 2);
    }
  }
  return headers;
}

describe('the game origin headers (step 40: one source for _headers, the preview server and the checker)', () => {
  it('step 41: a build page gets its own policy (WebAssembly allowed) and CORS, revalidated', () => {
    for (const path of ['/builds/pop-parade/', '/builds/pop-parade/game.wasm', '/builds/x/Build/x.loader.js']) {
      const headers = headersFor(path, PRODUCTION);
      expect(headers['Content-Security-Policy'], path).toBe(cspHeader({ ...PRODUCTION, build: true }));
      expect(headers['Content-Security-Policy'], path).toContain("script-src 'self' 'wasm-unsafe-eval';");
      expect(headers['Access-Control-Allow-Origin'], path).toBe('*');
      expect(headers['Cache-Control']).toBe(REVALIDATE_CACHE_CONTROL);
      expect(headers['X-Robots-Tag']).toBe('noindex');
      expect(headers['Cross-Origin-Resource-Policy']).toBe('cross-origin');
    }
  });

  it('the merge (2026-12-08): the studio’s play frame gets its own policy (eval, data:/blob:) and CORS, revalidated', () => {
    for (const path of ['/studio-play/', '/studio-play/index.html', '/studio-play/play.js']) {
      const headers = headersFor(path, PRODUCTION);
      expect(headers['Content-Security-Policy'], path).toBe(cspHeader({ ...PRODUCTION, studioPlay: true }));
      expect(headers['Content-Security-Policy'], path).toContain("script-src 'self' 'unsafe-eval';");
      expect(headers['Content-Security-Policy'], path).toContain("connect-src 'self' data: blob:;");
      expect(headers['Content-Security-Policy'], path).toContain('frame-ancestors https://feed.example');
      // MOVE.md: its own sandbox (ask 1), and no opener policy, so the full-screen tab keeps its opener (ask 2).
      expect(headers['Content-Security-Policy'], path).toMatch(/; sandbox allow-scripts allow-pointer-lock$/);
      expect(headers['Cross-Origin-Opener-Policy'], path).toBeUndefined();
      expect(headers['Access-Control-Allow-Origin'], path).toBe('*');
      expect(headers['Cache-Control']).toBe(REVALIDATE_CACHE_CONTROL);
    }
    expect(headersFor('/builds/x/', PRODUCTION)['Content-Security-Policy']).not.toContain("'unsafe-eval'");
  });

  it('step 41: every page but the builds and the studio’s play frame keeps the strict policy, without WebAssembly, eval or CORS', () => {
    for (const path of ['/', '/?x=1', '/robots.txt', '/buildsx', '/studio-playx', '/studio-play']) {
      const headers = headersFor(path, PRODUCTION);
      expect(headers['Content-Security-Policy'], path).toBe(cspHeader(PRODUCTION));
      expect(headers['Content-Security-Policy'], path).not.toContain('wasm');
      expect(headers['Content-Security-Policy'], path).not.toContain("'unsafe-eval'");
      expect(headers['Access-Control-Allow-Origin'], path).toBeUndefined();
    }
  });

  it('step 41: the builds rule detaches the origin’s policy before it sets its own (Pages applies rules in file order: no joined policy)', () => {
    const text = headersFile(PRODUCTION);
    const builds = text.slice(text.indexOf('\n/builds/*\n') + 1).split('\n\n')[0] ?? '';
    const lines = builds.split('\n').map((line) => line.trim());
    expect(lines[0]).toBe('/builds/*');
    expect(lines.indexOf('! Content-Security-Policy')).toBeGreaterThan(0);
    expect(lines.indexOf('! Content-Security-Policy')).toBeLessThan(lines.findIndex((line) => line.startsWith('Content-Security-Policy:')));
    expect(text.match(/^\s+Content-Security-Policy: /gm)).toHaveLength(3);
    expect(text).toContain(`  Content-Security-Policy: ${cspHeader({ ...PRODUCTION, build: true })}\n  Access-Control-Allow-Origin: *`);
  });

  it('the bundle: immutable and readable from any origin; the origin page revalidated', () => {
    expect(headersFor('/assets/index-abc.js', PRODUCTION)).toMatchObject({ 'Cache-Control': ASSETS_CACHE_CONTROL, 'Access-Control-Allow-Origin': '*' });
    expect(headersFor('/', PRODUCTION)['Cache-Control']).toBe(REVALIDATE_CACHE_CONTROL);
    expect(headersFor('/robots.txt', PRODUCTION)['Cache-Control']).toBeUndefined();
  });

  it('2026-12-28: the packed files say that they are packed, and the edge leaves them alone; their names are hashed, so they are kept', () => {
    expect(headersFor('/packed/unity-code-1.wasm', PRODUCTION)).toMatchObject({ 'Content-Encoding': 'br', 'Cache-Control': `${ASSETS_CACHE_CONTROL}, no-transform`, 'Access-Control-Allow-Origin': '*' });
    for (const path of ['/', '/assets/a.js', '/builds/x/data.bin']) expect(headersFor(path, PRODUCTION)['Content-Encoding'], path).toBeUndefined();
  });

  it('2026-12-28: the models of the builds go out as a type the edge packs; every other file keeps its own type', () => {
    expect(headersFor('/builds/cardclash/assets/a_1.glb', PRODUCTION)).toEqual({ ...headersFor('/builds/cardclash/', PRODUCTION), 'Content-Type': 'application/x-protobuf' });
    for (const path of ['/builds/cardclash/assets/a_1.webp', '/builds/cardclash/game.js', '/assets/a.glb', '/builds/glb']) expect(headersFor(path, PRODUCTION)['Content-Type'], path).toBeUndefined();
  });

  it('agrees with the _headers file for every kind of path', () => {
    const text = headersFile(PRODUCTION);
    for (const path of ['/', '/builds/pop-parade/', '/builds/pop-parade/sap-sdk.js', '/builds/x/x.wasm', '/studio-play/', '/studio-play/play.js', '/assets/a.js', '/packed/unity-code-1.wasm', '/builds/x/assets/a_1.glb', '/robots.txt']) expect(headersFor(path, PRODUCTION), path).toEqual(fromFile(text, path));
  });

  it('the merge (/u/*): a published studio game’s headers are what the _headers file gives a build page plus the feed frame’s sandbox, and the file has no /u/* rule', () => {
    const options = { ...PRODUCTION, supabaseOrigin: 'https://proj.supabase.co', mediaOrigin: 'https://media.example' };
    const text = headersFile(options);
    // Everything a build page gets; its policy also carries the feed frame's sandbox (anyone with an account may publish).
    const withoutPolicy = (headers: Record<string, string>) => Object.fromEntries(Object.entries(headers).filter(([name]) => name !== 'Content-Security-Policy'));
    for (const path of ['/builds/', '/builds/pop-parade/', '/builds/x/game.js']) expect(withoutPolicy(studioGameHeaders(options)), path).toEqual(withoutPolicy(fromFile(text, path)));
    expect(studioGameHeaders(options)['Content-Security-Policy']).toBe(`${cspHeader({ ...options, build: true })}; sandbox allow-scripts`);
    expect(fromFile(text, '/builds/x/game.js')['Content-Security-Policy']).not.toContain('sandbox');
    expect(studioGameHeaders(options)['Access-Control-Allow-Origin']).toBe('*');
    expect(text).not.toContain('/u/');
  });

  it('matches paths the way Pages does', () => {
    expect(matchesPath('/*', '/anything')).toBe(true);
    expect(matchesPath('/builds/*', '/builds/')).toBe(true);
    expect(matchesPath('/builds/*', '/buildsx')).toBe(false);
    expect(matchesPath('/', '/?x=1')).toBe(true);
    expect(matchesPath('/', '/x')).toBe(false);
    expect(matchesPath('/builds/*.glb', '/builds/x/assets/a.glb?v=1')).toBe(true);
    expect(matchesPath('/builds/*.glb', '/builds/x/assets/a.glb/y')).toBe(false);
  });
});

describe('a page carries the mark of its policy (2026-12-29)', () => {
  it('a new policy is a new page, the same policy the same page, and a marked page is marked anew', () => {
    const page = '<!doctype html>\n<html><body></body></html>\n';
    const first = withPolicyMark(page, "connect-src 'self'");
    expect(first).toBe(`<!doctype html>\n<html><body></body></html>\n<!-- policy ${policyMark("connect-src 'self'")} -->\n`);
    expect(withPolicyMark(page, "connect-src 'self'")).toBe(first);
    const second = withPolicyMark(first, "connect-src 'self' https://games.example");
    expect(second).not.toBe(first);
    expect(second.match(/<!-- policy /g)).toHaveLength(1);
  });
});
