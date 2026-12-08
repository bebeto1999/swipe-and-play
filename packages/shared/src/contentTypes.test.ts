import { describe, expect, it } from 'vitest';
import { CONTENT_TYPES, DEFAULT_CONTENT_TYPE, contentTypeOf } from './contentTypes';

// The merge's step 9: the one extension-to-type map the review, the game origin's function, the owner's server, the build
// checker and the game origin's dev server share.
describe('contentTypeOf', () => {
  it('types a game’s and the app’s files by their extension, in any case', () => {
    expect(contentTypeOf('index.html')).toBe('text/html; charset=utf-8');
    expect(contentTypeOf('game.js')).toBe('text/javascript; charset=utf-8');
    expect(contentTypeOf('assets/index-3f2a1b.mjs')).toBe('text/javascript; charset=utf-8');
    expect(contentTypeOf('style.css')).toBe('text/css; charset=utf-8');
    expect(contentTypeOf('catalog/index.json')).toBe('application/json');
    expect(contentTypeOf('manifest.webmanifest')).toBe('application/manifest+json');
    expect(contentTypeOf('assets/A.PNG')).toBe('image/png');
    expect(contentTypeOf('assets/a1.GLB')).toBe('model/gltf-binary');
    expect(contentTypeOf('assets/sfx.ogg')).toBe('audio/ogg');
    expect(contentTypeOf('x.wasm')).toBe('application/wasm');
    expect(contentTypeOf('clips/preview.mp4')).toBe('video/mp4');
    expect(contentTypeOf('fonts/a.woff2')).toBe('font/woff2');
  });

  it('reads the last part of a path only, `/` or `\\` separated', () => {
    expect(contentTypeOf('/u/u-abc/assets/hero.webp')).toBe('image/webp');
    expect(contentTypeOf('C:\\site\\assets\\hero.svg')).toBe('image/svg+xml');
    expect(contentTypeOf('v1.2/README')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('v1.2\\README')).toBe(DEFAULT_CONTENT_TYPE);
  });

  it('sends anything else as bytes: no extension, a dotfile, an unknown or inherited name', () => {
    expect(DEFAULT_CONTENT_TYPE).toBe('application/octet-stream');
    expect(contentTypeOf('README')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('assets/.png')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('a.')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('data.bin')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('game.exe')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('x.constructor')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('x.__proto__')).toBe(DEFAULT_CONTENT_TYPE);
    expect(contentTypeOf('')).toBe(DEFAULT_CONTENT_TYPE);
  });

  it('keys are lower-case extensions without the dot; every text type says utf-8', () => {
    for (const [extension, type] of Object.entries(CONTENT_TYPES)) {
      expect(extension).toMatch(/^[a-z0-9]+$/);
      if (type.startsWith('text/')) expect(type, extension).toMatch(/; charset=utf-8$/);
    }
  });
});
