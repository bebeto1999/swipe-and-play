import { describe, expect, it } from 'vitest';
import {
  ASSETS_CACHE_CONTROL,
  CATALOG_CACHE_CONTROL,
  DETACHED_DEFAULTS,
  REVALIDATE_PATHS,
  SEARCH_INDEXING,
  SHARE_LIST,
  SHARE_PICTURES,
  STUDIO_PATH,
  STUDIO_PERMISSIONS_POLICY,
  catalogHeaders,
  connectSrc,
  feedCsp,
  feedHeadersFile,
  imgSrc,
  isSharedData,
  mediaSrc,
  metaCsp,
  siteHeaders,
  studioCsp,
} from './headers';

const GAMES = 'https://games.example.dev';
const SUPABASE = 'https://ref.supabase.co';
const MEDIA = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';

interface Rule {
  path: string;
  headers: Record<string, string>;
  detach: string[];
}

/** Cloudflare Pages' `_headers` format: a path line, then indented `Name: value` or `! Name` lines. */
function parseHeaders(text: string): Rule[] {
  const rules: Rule[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!line.startsWith(' ')) {
      rules.push({ path: line, headers: {}, detach: [] });
      continue;
    }
    const rule = rules.at(-1);
    if (!rule) throw new Error(`a header line before any path: ${line}`);
    const body = line.trim();
    if (body.startsWith('! ')) rule.detach.push(body.slice(2));
    else rule.headers[body.slice(0, body.indexOf(':'))] = body.slice(body.indexOf(':') + 1).trim();
  }
  return rules;
}

describe('the feed origin headers (step 42)', () => {
  it('keeps connect-src to self and the Supabase origin (step 23)', () => {
    expect(connectSrc(SUPABASE)).toBe(`connect-src 'self' ${SUPABASE}`);
    expect(connectSrc(null)).toBe("connect-src 'self'");
  });

  it('builds a narrow CSP: frames from the game origin only, nobody frames the feed, pictures and media from itself', () => {
    const csp = feedCsp({ gamesOrigin: `${GAMES}/`, supabaseOrigin: SUPABASE });
    expect(csp.split('; ')).toEqual([
      `connect-src 'self' ${SUPABASE}`,
      `img-src 'self' data: blob: ${GAMES}`,
      `media-src 'self' blob: ${GAMES}`,
      `frame-src ${GAMES}`,
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ]);
    expect(feedCsp({ gamesOrigin: 'http://localhost:5174', supabaseOrigin: null })).toContain("connect-src 'self'; img-src 'self' data: blob: http://localhost:5174; media-src 'self' blob: http://localhost:5174; frame-src http://localhost:5174;");
    expect(csp).not.toContain('default-src');
  });

  it('lets the media bucket in for pictures, clips and fetches (step 28), and nothing broader', () => {
    const csp = feedCsp({ gamesOrigin: GAMES, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA });
    expect(csp.split('; ').slice(0, 3)).toEqual([`connect-src 'self' ${SUPABASE} ${MEDIA}`, `img-src 'self' data: blob: ${MEDIA} ${GAMES}`, `media-src 'self' blob: ${MEDIA} ${GAMES}`]);
    expect(csp.match(/r2\.dev/g)).toHaveLength(3);
    expect(csp).not.toMatch(/\*|https:(\s|;|$)/);
    expect(connectSrc(null, MEDIA)).toBe(`connect-src 'self' ${MEDIA}`);
    expect(imgSrc()).toBe("img-src 'self' data: blob:");
    expect(mediaSrc(MEDIA)).toBe(`media-src 'self' blob: ${MEDIA}`);
    // The built index.html's <meta> repeats the resource directives (frame-ancestors is header-only).
    expect(metaCsp(SUPABASE, MEDIA)).toBe(`connect-src 'self' ${SUPABASE} ${MEDIA}; img-src 'self' data: blob: ${MEDIA}; media-src 'self' blob: ${MEDIA}`);
    expect(metaCsp(null)).toBe("connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:");
    // Remix (2026-12-16): a page obeys the header and the meta both, so the meta names the game origin where the header does.
    expect(metaCsp(SUPABASE, MEDIA, `${GAMES}/`)).toBe(`connect-src 'self' ${SUPABASE} ${MEDIA}; img-src 'self' data: blob: ${MEDIA} ${GAMES}; media-src 'self' blob: ${MEDIA} ${GAMES}`);
    expect(imgSrc(MEDIA, GAMES)).toBe(`img-src 'self' data: blob: ${MEDIA} ${GAMES}`);
    expect(mediaSrc(null, GAMES)).toBe(`media-src 'self' blob: ${GAMES}`);
    expect(parseHeaders(feedHeadersFile({ gamesOrigin: GAMES, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA }))[0]?.headers['Content-Security-Policy']).toBe(csp);
  });

  it('asks search engines not to index the site until launch', () => {
    expect(SEARCH_INDEXING).toBe(false);
    expect(siteHeaders({ gamesOrigin: GAMES, supabaseOrigin: null })['X-Robots-Tag']).toBe('noindex');
    expect(siteHeaders({ gamesOrigin: GAMES, supabaseOrigin: null }, { indexing: true })['X-Robots-Tag']).toBeUndefined();
  });

  it('writes every rule of _headers: security on every path, the HTML revalidated, CORS on the shared data only, the bundle immutable', () => {
    const rules = parseHeaders(feedHeadersFile({ gamesOrigin: GAMES, supabaseOrigin: SUPABASE }));
    const rule = (path: string) => rules.find((r) => r.path === path);
    const all = rule('/*');
    expect(all?.headers).toMatchObject({
      'Content-Security-Policy': feedCsp({ gamesOrigin: GAMES, supabaseOrigin: SUPABASE }),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Robots-Tag': 'noindex',
    });
    expect(all?.detach).toEqual([...DETACHED_DEFAULTS]);
    for (const path of REVALIDATE_PATHS) expect(rule(path)?.headers).toEqual({ 'Cache-Control': 'no-cache' });
    expect(rule('/catalog/*')?.headers).toEqual(catalogHeaders());
    // Branch app-without-engine (2026-12-07): /library/* and /packs/* went with the engine.
    expect(rule('/library/*')).toBeUndefined();
    expect(rule('/packs/*')).toBeUndefined();
    expect(rule('/catalog/*')?.headers['Cache-Control']).toBe(CATALOG_CACHE_CONTROL);
    expect(rule('/assets/*')?.headers).toEqual({ 'Cache-Control': ASSETS_CACHE_CONTROL });
    expect(rules.map((r) => r.path)).toEqual(['/*', ...REVALIDATE_PATHS, '/catalog/*', '/assets/*', SHARE_PICTURES, SHARE_LIST, '/studio/*', '/studio/assets/*']);
    // 2026-12-29: a shared link's picture is named by its hash, so it is kept for a year; their list is asked for each time.
    expect(rule('/share/*.jpg')?.headers).toEqual({ 'Cache-Control': ASSETS_CACHE_CONTROL });
    expect(rule('/share/cards.json')?.headers).toEqual({ 'Cache-Control': 'no-cache' });
  });

  it('the merge: the studio at /studio/ gets the feed policy plus script-src self and blob:/data: for its own media, in place of the feed’s', () => {
    const options = { gamesOrigin: GAMES, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA };
    expect(STUDIO_PATH).toBe('/studio/');
    expect(studioCsp(options).split('; ')).toEqual([
      "script-src 'self'",
      // Remix (2026-12-16): the remix screen fetches the game's build from the game origin.
      `connect-src 'self' ${SUPABASE} ${MEDIA} ${GAMES} data: blob:`,
      `img-src 'self' data: blob: ${MEDIA}`,
      `media-src 'self' data: blob: ${MEDIA}`,
      `frame-src ${GAMES}`,
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ]);
    // Never eval or inline scripts: game code runs in the play frame on the game origin only.
    expect(studioCsp(options)).not.toMatch(/unsafe/);
    const text = feedHeadersFile(options);
    const studio = parseHeaders(text).find((r) => r.path === '/studio/*');
    // The camera for the face photo and (part 5b) the camera and microphone for the preview editor's face clips and voice-over
    // (the studio opens them for accounts of 16 and over), for the page itself only; the rest stays off.
    expect(STUDIO_PERMISSIONS_POLICY).toBe('camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');
    expect(studio?.headers).toEqual({ 'Content-Security-Policy': studioCsp(options), 'Permissions-Policy': STUDIO_PERMISSIONS_POLICY });
    expect(studio?.detach).toEqual(['Content-Security-Policy', 'Permissions-Policy']);
    expect(parseHeaders(text)[0]?.headers['Permissions-Policy']).toBe('camera=(self), microphone=(self), geolocation=(), payment=(), usb=()');
    // The detaches come BEFORE the rule's own values (Pages applies rules in file order): one value each, never joined.
    const at = text.indexOf('/studio/*\n');
    expect(text.slice(at).split('\n').slice(1, 5)).toEqual([
      '  ! Content-Security-Policy',
      '  ! Permissions-Policy',
      `  Content-Security-Policy: ${studioCsp(options)}`,
      `  Permissions-Policy: ${STUDIO_PERMISSIONS_POLICY}`,
    ]);
    expect(parseHeaders(text).find((r) => r.path === '/studio/assets/*')?.headers).toEqual({ 'Cache-Control': ASSETS_CACHE_CONTROL });
  });

  it('never sets one header in two rules that can match the same path (Pages would join the values)', () => {
    const rules = parseHeaders(feedHeadersFile({ gamesOrigin: GAMES, supabaseOrigin: SUPABASE }));
    const everywhere = Object.keys(rules[0]?.headers ?? {});
    for (const rule of rules.slice(1)) {
      // A rule may set a header of /* only after detaching it (the studio's own policy).
      for (const name of Object.keys(rule.headers)) if (!rule.detach.includes(name)) expect(everywhere, `${rule.path} ${name}`).not.toContain(name);
    }
    // The specific paths never overlap one another.
    const specific = rules.slice(1).map((r) => r.path);
    expect(new Set(specific).size).toBe(specific.length);
  });

  it('knows the shared data paths', () => {
    expect(isSharedData('/catalog/index.json')).toBe(true);
    expect(isSharedData('/library/library.json')).toBe(false);
    expect(isSharedData('/packs/neon/pack.json')).toBe(false);
    expect(isSharedData('/assets/index.js')).toBe(false);
    expect(isSharedData(undefined)).toBe(false);
  });
});
