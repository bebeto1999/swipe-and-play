import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { attachHeaders, compileHeaderRules, matchHeaderRules, parseHeaders } from './headers';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const GAMES = 'https://swipeandplay-games.pages.dev';
const SUPABASE = 'https://abcdefghijklmnopqrst.supabase.co';
const MEDIA = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';

/** The web build's real `_headers`, from its generator (apps/web/src/hosting/headers.ts), as `npm run deploy` writes it. */
async function realHeadersFile(): Promise<string> {
  const generator = (await import(pathToFileURL(path.join(ROOT, 'apps', 'web', 'src', 'hosting', 'headers.ts')).href)) as {
    feedHeadersFile(options: { gamesOrigin: string; supabaseOrigin: string | null; mediaOrigin?: string | null }): string;
  };
  return generator.feedHeadersFile({ gamesOrigin: GAMES, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA });
}

/** What the server answers on `path` for a file whose own headers are `own`. */
function headersFor(text: string, url: string, own: Record<string, string> = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' }): Headers {
  const rules = compileHeaderRules(parseHeaders(text).rules);
  return attachHeaders(new Headers(own), matchHeaderRules(rules, new URL(url)));
}

describe('the real _headers of the web build', () => {
  it('parses with no line Pages would refuse', async () => {
    const parsed = parseHeaders(await realHeadersFile());
    expect(parsed.invalid).toEqual([]);
    expect(parsed.rules.map((rule) => rule.path)).toEqual(['/*', '/', '/index.html', '/sw.js', '/manifest.webmanifest', '/catalog/*', '/assets/*', '/share/*.jpg', '/share/cards.json', '/studio/*', '/studio/assets/*']);
    expect(parsed.rules.find((rule) => rule.path === '/studio/*')?.unset).toEqual(['Content-Security-Policy', 'Permissions-Policy']);
  });

  it('gives the feed its policy, no CORS and a revalidated shell', async () => {
    const text = await realHeadersFile();
    const home = headersFor(text, 'https://play.sholagames.com/');
    expect(home.get('content-security-policy')).toContain(`frame-src ${GAMES}`);
    expect(home.get('content-security-policy')).toContain(`connect-src 'self' ${SUPABASE} ${MEDIA}`);
    expect(home.get('cache-control')).toBe('no-cache');
    expect(home.get('x-robots-tag')).toBe('noindex');
    expect(home.get('x-content-type-options')).toBe('nosniff');
    expect(home.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    // Part 6: the feed's own page may open the camera and microphone (a moment's reaction); frames never.
    expect(home.get('permissions-policy')).toBe('camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');
    // Pages' default `Access-Control-Allow-Origin: *` is detached by `! Access-Control-Allow-Origin` on /*.
    expect(home.has('access-control-allow-origin')).toBe(false);
    expect(headersFor(text, 'https://play.sholagames.com/sw.js').get('cache-control')).toBe('no-cache');
    // A path the app answers with index.html (the SPA fallback) keeps Pages' default caching: /index.html's rule is not its path.
    expect(headersFor(text, 'https://play.sholagames.com/some/route').get('cache-control')).toBe('public, max-age=0, must-revalidate');
  });

  it('makes the hashed bundle immutable and the catalog readable by the game origin', async () => {
    const text = await realHeadersFile();
    const script = headersFor(text, 'https://play.sholagames.com/assets/index-3f2a1b.js', { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' });
    expect(script.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(script.get('content-security-policy')).toContain("frame-ancestors 'none'");
    const catalog = headersFor(text, 'https://play.sholagames.com/catalog/index.json', { 'content-type': 'application/json; charset=utf-8' });
    // The detach on /* comes first in the file, so the catalog rule's own header survives it (as checked on Pages).
    expect(catalog.get('access-control-allow-origin')).toBe('*');
    expect(catalog.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(catalog.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=86400');
  });

  it('gives the studio its own policy in place of the feed\'s, never both joined', async () => {
    const text = await realHeadersFile();
    const studio = headersFor(text, 'https://play.sholagames.com/studio/index.html');
    const csp = studio.get('content-security-policy') ?? '';
    expect(csp.startsWith("script-src 'self'; ")).toBe(true);
    expect(csp.split('frame-ancestors')).toHaveLength(2);
    // Part 5b: the preview's face clips and voice-over record sound, in the studio only.
    expect(studio.get('permissions-policy')).toBe('camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');
    expect(headersFor(text, 'https://play.sholagames.com/studio/assets/a-1.js').get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  const built = ['apps/web/dist-deploy/_headers', 'apps/web/dist/_headers'].map((file) => path.join(ROOT, file)).filter((file) => existsSync(file));
  it.skipIf(built.length === 0)('reads the files the build wrote on this PC without a problem', () => {
    for (const file of built) {
      const parsed = parseHeaders(readFileSync(file, 'utf8'));
      expect(parsed.invalid, file).toEqual([]);
      expect(parsed.rules[0]?.path, file).toBe('/*');
      expect(parsed.rules[0]?.unset, file).toEqual(['Access-Control-Allow-Origin']);
    }
  });
});

describe('_headers as Pages reads it', () => {
  it('joins two lines of one name in a rule, and two rules that both set a header', () => {
    const text = ['/a/*', '  Link: </x.css>; rel=preload', '  Link: </y.js>; rel=preload', '', '/*', '  X-Two: first', '/a/*', '  X-Three: one', '/a/b', '  X-Two: second'].join('\n');
    const parsed = parseHeaders(text);
    // The same path twice: the later rule wins, in the earlier's place.
    expect(parsed.rules.map((rule) => rule.path)).toEqual(['/a/*', '/*', '/a/b']);
    expect(parsed.rules[0]?.set).toEqual({ 'x-three': 'one' });
    const headers = headersFor(text, 'https://x.test/a/b');
    expect(headers.get('x-two')).toBe('first, second');
    expect(headersFor('/*\n  Link: </x.css>\n  Link: </y.js>', 'https://x.test/').get('link')).toBe('</x.css>, </y.js>');
  });

  it('detaches only what came before, and a later rule may set the header again', () => {
    const text = ['/*', '  X-Frame-Options: DENY', '  Cache-Control: no-store', '/open/*', '  ! X-Frame-Options', '  ! Referrer-Policy', '/open/again', '  X-Frame-Options: SAMEORIGIN'].join('\n');
    const open = headersFor(text, 'https://x.test/open/page');
    expect(open.has('x-frame-options')).toBe(false);
    expect(open.has('referrer-policy')).toBe(false);
    expect(open.get('cache-control')).toBe('no-store');
    expect(headersFor(text, 'https://x.test/open/again').get('x-frame-options')).toBe('SAMEORIGIN');
    expect(headersFor(text, 'https://x.test/closed').get('x-frame-options')).toBe('DENY');
  });

  it('matches splats across slashes, placeholders within one segment, and fills them into values', () => {
    const text = ['/files/*', '  X-Path: /from/:splat', '/users/:id/card', '  X-User: :id', 'https://:sub.example.com/*', '  X-Host: :sub'].join('\n');
    expect(headersFor(text, 'https://x.test/files/a/b/c.txt').get('x-path')).toBe('/from/a/b/c.txt');
    expect(headersFor(text, 'https://x.test/users/42/card').get('x-user')).toBe('42');
    expect(headersFor(text, 'https://x.test/users/4/2/card').has('x-user')).toBe(false);
    expect(headersFor(text, 'https://play.example.com/any').get('x-host')).toBe('play');
    expect(headersFor(text, 'https://x.test/any').has('x-host')).toBe(false);
  });

  it('puts Pages\' defaults on every answer and lets the file override them', () => {
    const plain = headersFor('', 'https://x.test/a.png', { 'content-type': 'image/png' });
    expect(plain.get('access-control-allow-origin')).toBe('*');
    expect(plain.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(plain.get('x-content-type-options')).toBe('nosniff');
    expect(headersFor('/*\n  Referrer-Policy: no-referrer', 'https://x.test/').get('referrer-policy')).toBe('no-referrer');
    expect(headersFor('', 'https://x.test/', {}).has('x-content-type-options')).toBe(false);
  });

  it('skips and lists what Pages refuses', () => {
    const parsed = parseHeaders(['X-Early: before any path', '/ok', '  Bad Name: x', '  X-Empty:', '  no colon here', '/empty', '//double', `/long\n  X-Long: ${'a'.repeat(2001)}`].join('\n'));
    expect(parsed.rules.map((rule) => rule.path)).toEqual([]);
    expect(parsed.invalid.map((problem) => problem.message)).toEqual([
      'Path should come before header (x-early: before any path)',
      'Header name cannot include spaces',
      'No header value specified',
      'Expected a colon-separated header pair (e.g. name: value)',
      'No headers specified',
      'No headers specified',
      'URLs should either be relative (e.g. begin with a forward-slash), or use HTTPS (e.g. begin with "https://").',
      'Ignoring line 9 as it exceeds the maximum allowed length of 2000.',
      'No headers specified',
    ]);
  });

  it('stops at the rule limit as Pages counts it, and drops a rule with two splats', () => {
    const many = Array.from({ length: 105 }, (_, i) => `/r${i}\n  X-N: ${i}`).join('\n');
    const parsed = parseHeaders(many);
    // Pages checks the rules closed so far at each new path, and still keeps the one open when it stops.
    expect(parsed.rules).toHaveLength(101);
    expect(parsed.rules.at(-1)?.path).toBe('/r100');
    expect(parsed.invalid[0]?.message).toMatch(/^Maximum number of rules supported is 100/);
    expect(compileHeaderRules(parseHeaders('/a/*/b/*\n  X-A: 1').rules)).toEqual([]);
  });
});
