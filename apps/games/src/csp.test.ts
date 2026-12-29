import { describe, expect, it } from 'vitest';
import { BUILD_SCRIPT_SRC, STUDIO_PLAY_SCRIPT_SRC, cspDirectives, cspHeader, supabaseOriginFrom } from './csp';

const WEB = 'https://swipeandplay.pages.dev';
const SUPABASE = 'https://ref.supabase.co';
const MEDIA = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';

describe('the game origin CSP', () => {
  it('lets the media bucket in for images, media and fetches, and nothing broader (step 28)', () => {
    const csp = cspDirectives({ feedOrigins: [WEB], dev: false, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA });
    expect(csp['img-src']).toEqual(["'self'", 'data:', WEB, MEDIA]);
    expect(csp['media-src']).toEqual(["'self'", 'blob:', WEB, MEDIA]);
    expect(csp['connect-src']).toEqual(["'self'", WEB, SUPABASE, MEDIA]);
    for (const name of ['default-src', 'script-src', 'style-src', 'font-src', 'frame-ancestors', 'frame-src']) expect(csp[name], name).not.toContain(MEDIA);
    expect(Object.values(csp).flat().some((value) => /\*|r2\.dev$|^https:$/.test(value) && value !== MEDIA)).toBe(false);
  });

  it('names no media origin when media is local', () => {
    const csp = cspDirectives({ feedOrigins: [WEB], dev: false });
    expect(csp['img-src']).toEqual(["'self'", 'data:', WEB]);
    expect(csp['media-src']).toEqual(["'self'", 'blob:', WEB]);
    expect(csp['connect-src']).toEqual(["'self'", WEB]);
  });

  it('writes the production header with frame-ancestors, and the <meta> without it', () => {
    const header = cspHeader({ feedOrigins: [WEB], dev: false, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA });
    expect(header).toBe(
      `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: ${WEB} ${MEDIA}; media-src 'self' blob: ${WEB} ${MEDIA}; connect-src 'self' ${WEB} ${SUPABASE} ${MEDIA}; font-src 'self'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors ${WEB}`,
    );
    expect(cspHeader({ feedOrigins: [WEB], dev: false }, { frameAncestors: false })).not.toContain('frame-ancestors');
  });

  it('step 41: a third-party build’s policy adds WebAssembly compilation and nothing else; the player’s stays strict', () => {
    const options = { feedOrigins: [WEB], dev: false, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA };
    const player = cspDirectives(options);
    const build = cspDirectives({ ...options, build: true });
    expect(BUILD_SCRIPT_SRC).toBe("'wasm-unsafe-eval'");
    expect(player['script-src']).toEqual(["'self'"]);
    expect(build['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    // A picture inside a 3D model comes from a blob: address in Safari (2026-12-29); one of the page's own making, so nothing from elsewhere.
    expect(build['img-src']).toEqual(["'self'", 'data:', 'blob:', WEB, MEDIA]);
    // Every other directive is the same: no eval, no inline code, no workers, nothing from elsewhere.
    expect({ ...build, 'script-src': player['script-src'], 'img-src': player['img-src'] }).toEqual(player);
    expect(Object.values(build).flat()).not.toContain("'unsafe-eval'");
    expect(Object.values(build).flat()).not.toContain("'unsafe-inline'");
    expect(build['worker-src']).toEqual(["'none'"]);
    expect(cspHeader({ ...options, build: true })).toBe(cspHeader(options).replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval';").replace("img-src 'self' data:", "img-src 'self' data: blob:"));
  });

  it('the merge (the owner’s decision 1, 2026-12-08): the studio’s play frame adds eval and data:/blob:, fetches nowhere else, and nothing more', () => {
    const options = { feedOrigins: [WEB], dev: false, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA };
    const origin = cspDirectives(options);
    const play = cspDirectives({ ...options, studioPlay: true });
    expect(STUDIO_PLAY_SCRIPT_SRC).toBe("'unsafe-eval'");
    expect(play['script-src']).toEqual(["'self'", "'unsafe-eval'"]);
    expect(play['img-src']).toEqual(["'self'", 'data:', 'blob:', WEB, MEDIA]);
    expect(play['media-src']).toEqual(["'self'", 'blob:', 'data:', WEB, MEDIA]);
    // Fetches: this origin and the URLs the studio hands in, never the feed, Supabase or the bucket.
    expect(play['connect-src']).toEqual(["'self'", 'data:', 'blob:']);
    // Framed by the web origin only; no workers, no inline code, no plugins, no forms, no frames of its own.
    expect(play['frame-ancestors']).toEqual([WEB]);
    expect(play['worker-src']).toEqual(["'none'"]);
    expect(Object.values(play).flat()).not.toContain("'unsafe-inline'");
    // MOVE.md ask 1: its own sandbox (an opaque origin for the full-screen tab too), scripts and pointer lock only.
    expect(play['sandbox']).toEqual(['allow-scripts', 'allow-pointer-lock']);
    expect(origin['sandbox']).toBeUndefined();
    expect(cspDirectives({ ...options, build: true })['sandbox']).toBeUndefined();
    expect(cspHeader({ ...options, studioPlay: true })).toMatch(/; sandbox allow-scripts allow-pointer-lock$/);
    expect(cspHeader({ ...options, studioPlay: true }, { frameAncestors: false })).not.toMatch(/sandbox|frame-ancestors/);
    const same = (d: Record<string, string[]>) => Object.fromEntries(Object.entries(d).filter(([name]) => !['script-src', 'img-src', 'media-src', 'connect-src', 'sandbox'].includes(name)));
    expect(same(play)).toEqual(same(origin));
    // Never anywhere else: the origin's pages and the builds keep no eval.
    expect(Object.values(origin).flat()).not.toContain("'unsafe-eval'");
    expect(Object.values(cspDirectives({ ...options, build: true })).flat()).not.toContain("'unsafe-eval'");
    expect(() => cspDirectives({ ...options, build: true, studioPlay: true })).toThrow();
    // In dev, Vite's socket as well.
    expect(cspDirectives({ feedOrigins: ['http://localhost:5173'], dev: true, studioPlay: true })['connect-src']).toEqual(["'self'", 'data:', 'blob:', 'ws://localhost:5174']);
  });

  it('2026-12-29, iPhones: names the game origin beside every ‘self’, which Safari does not match in a sandboxed frame, and opens nothing else', () => {
    const GAMES = 'https://games.example';
    for (const kind of [{}, { build: true }, { studioPlay: true }]) {
      const options = { feedOrigins: [WEB], dev: false, supabaseOrigin: SUPABASE, mediaOrigin: MEDIA, ...kind };
      const plain = cspDirectives(options);
      const named = cspDirectives({ ...options, gamesOrigin: GAMES });
      expect(Object.keys(named)).toEqual(Object.keys(plain));
      for (const [name, values] of Object.entries(plain)) {
        const at = values.indexOf("'self'");
        expect(named[name], name).toEqual(at < 0 ? values : [...values.slice(0, at + 1), GAMES, ...values.slice(at + 1)]);
      }
      expect(named['connect-src']?.slice(0, 2)).toEqual(["'self'", GAMES]);
    }
  });

  it('adds only what Vite needs in dev', () => {
    const dev = cspDirectives({ feedOrigins: ['http://localhost:5173'], dev: true, mediaOrigin: MEDIA });
    expect(dev['style-src']).toEqual(["'self'", "'unsafe-inline'"]);
    expect(dev['connect-src']).toEqual(["'self'", 'http://localhost:5173', MEDIA, 'ws://localhost:5174']);
    expect(dev['frame-ancestors']).toEqual(["'self'", 'http://localhost:5173']);
  });

  it('takes the Supabase origin under the feed’s rules (step 23)', () => {
    const env = { VITE_SUPABASE_URL: `${SUPABASE}/`, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' };
    expect(supabaseOriginFrom(env, 'production')).toBe(SUPABASE);
    expect(supabaseOriginFrom(env, 'lint')).toBeNull();
    expect(supabaseOriginFrom({ ...env, VITE_SUPABASE_OFF: '1' }, 'development')).toBeNull();
  });
});
