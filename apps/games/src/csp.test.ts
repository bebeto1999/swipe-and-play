import { describe, expect, it } from 'vitest';
import { BUILD_SCRIPT_SRC, cspDirectives, cspHeader, supabaseOriginFrom } from './csp';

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
    // Every other directive is the same: no eval, no inline code, no workers, nothing from elsewhere.
    expect({ ...build, 'script-src': player['script-src'] }).toEqual(player);
    expect(Object.values(build).flat()).not.toContain("'unsafe-eval'");
    expect(Object.values(build).flat()).not.toContain("'unsafe-inline'");
    expect(build['worker-src']).toEqual(["'none'"]);
    expect(cspHeader({ ...options, build: true })).toBe(cspHeader(options).replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval';"));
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
