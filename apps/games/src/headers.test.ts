import { describe, expect, it } from 'vitest';
import { cspHeader } from './csp';
import { ASSETS_CACHE_CONTROL, headersFile, headersFor, matchesPath, REVALIDATE_CACHE_CONTROL } from './headers';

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
  it('a build page: the policy, revalidated, no CORS', () => {
    const headers = headersFor('/builds/pop-parade/', PRODUCTION);
    expect(headers['Content-Security-Policy']).toBe(cspHeader(PRODUCTION));
    expect(headers['Cache-Control']).toBe(REVALIDATE_CACHE_CONTROL);
    expect(headers['Access-Control-Allow-Origin']).toBeUndefined();
    expect(headers['X-Robots-Tag']).toBe('noindex');
    expect(headers['Cross-Origin-Resource-Policy']).toBe('cross-origin');
  });

  it('the runtime bundle: immutable and readable from any origin; the player page revalidated', () => {
    expect(headersFor('/assets/play-abc.js', PRODUCTION)).toMatchObject({ 'Cache-Control': ASSETS_CACHE_CONTROL, 'Access-Control-Allow-Origin': '*' });
    expect(headersFor('/play/?game=x', PRODUCTION)['Cache-Control']).toBe(REVALIDATE_CACHE_CONTROL);
    expect(headersFor('/robots.txt', PRODUCTION)['Cache-Control']).toBeUndefined();
  });

  it('agrees with the _headers file for every kind of path', () => {
    const text = headersFile(PRODUCTION);
    for (const path of ['/', '/play/', '/builds/pop-parade/', '/builds/pop-parade/sap-sdk.js', '/assets/a.js', '/robots.txt']) expect(headersFor(path, PRODUCTION), path).toEqual(fromFile(text, path));
  });

  it('matches paths the way Pages does', () => {
    expect(matchesPath('/*', '/anything')).toBe(true);
    expect(matchesPath('/builds/*', '/builds/')).toBe(true);
    expect(matchesPath('/builds/*', '/buildsx')).toBe(false);
    expect(matchesPath('/play/', '/play/?game=1')).toBe(true);
    expect(matchesPath('/play/', '/play/x')).toBe(false);
  });
});
