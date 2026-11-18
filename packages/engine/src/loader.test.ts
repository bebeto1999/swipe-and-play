import { PHOTO_MAX_BYTES, createMediaResolver } from '@sap/shared';
import { describeIssues, randomGame, runner, starterGame, tapTiming } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { GameLoadError, inlinePhotoIssues, loadGame, resolveGame, resolveInlineGame, withAbsoluteAssets, withPhotos, withResolvedMedia } from './loader';

const fetchJson = (status: number, body: unknown): typeof fetch =>
  (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as typeof fetch;

describe('resolveGame', () => {
  it('returns the game with defaults filled and its manifest', () => {
    const game = randomGame(tapTiming, 1, { overrides: { params: {} } });
    const loaded = resolveGame(game);
    expect(loaded.manifest.id).toBe('tap-timing');
    expect(loaded.game.params.bpm).toBe(100);
    expect(loaded.game.texts.cheer).toBeDefined();
  });

  it('names the issues by path when the game does not fit', () => {
    const game = randomGame(tapTiming, 1);
    const { hero: _hero, ...assets } = game.assets;
    const bad = { ...game, assets, params: { bpm: 999 } };
    expect(() => resolveGame(bad)).toThrowError(GameLoadError);
    try {
      resolveGame(bad, '/dev/broken.json');
      expect.unreachable('resolveGame should throw');
    } catch (error) {
      const e = error as GameLoadError;
      expect(e.url).toBe('/dev/broken.json');
      expect(e.issues.map((i) => i.path).sort()).toEqual(['assets.hero', 'params.bpm']);
      expect(describeIssues(e.issues)).toContain('between 60 and 180');
    }
  });

  it('rejects a missing or unknown template', () => {
    expect(() => resolveGame({ id: 'x' })).toThrowError(/names no template/);
    expect(() => resolveGame({ template: 'chess' })).toThrowError(/Unknown template "chess"/);
  });

  it('sends a submitted or licensed game to its own build, never into the engine player (step 21)', () => {
    const entry = { id: 'pop-parade', source: 'submitted', title: 'Pop Parade', build: '/builds/pop-parade/' };
    expect(() => resolveGame(entry, '/catalog/pop-parade.json')).toThrowError(/submitted game runs its own build \(\/builds\/pop-parade\/\), not the engine player/);
    try {
      resolveGame({ ...entry, source: 'licensed' });
      expect.unreachable('resolveGame should throw');
    } catch (error) {
      expect(error).toBeInstanceOf(GameLoadError);
      expect((error as GameLoadError).issues).toEqual([{ path: 'source', message: expect.stringContaining('build page') }]);
    }
  });

  it('resolves asset URLs against the game JSON URL, so a catalog game fetched cross-origin keeps its origin', () => {
    const game = randomGame(tapTiming, 1, { overrides: { assets: { hero: '/catalog/assets/x/hero.svg', target: 'target.svg', hit: 'https://cdn.example/hit.wav' } } });
    const loaded = resolveGame(game, 'http://localhost:5173/catalog/x.json');
    expect(loaded.game.assets).toEqual({ hero: 'http://localhost:5173/catalog/assets/x/hero.svg', target: 'http://localhost:5173/catalog/target.svg', hit: 'https://cdn.example/hit.wav' });
    // Without a URL the assets stay as written.
    expect(resolveGame(game).game.assets).toEqual(game.assets);
    // In a page, a relative game URL resolves against the page, like fetch does.
    expect(withAbsoluteAssets(game, '/dev/x.json').assets.hero).toBe(`${location.origin}/catalog/assets/x/hero.svg`);
  });

  it('resolves the preview clip and poster the same way (step 12)', () => {
    const game = { ...randomGame(tapTiming, 1), preview: { clip: 'preview.webm', poster: '/catalog/assets/x/poster.svg', seconds: 7 } };
    const loaded = resolveGame(game, 'http://localhost:5173/catalog/x.json');
    expect(loaded.game.preview).toEqual({ clip: 'http://localhost:5173/catalog/preview.webm', poster: 'http://localhost:5173/catalog/assets/x/poster.svg', seconds: 7 });
    expect(resolveGame(game).game.preview).toEqual(game.preview);
    const bare = resolveGame({ ...randomGame(tapTiming, 1), preview: { clip: 'c.mp4' } }, 'http://localhost:5173/catalog/x.json');
    expect(bare.game.preview).toEqual({ clip: 'http://localhost:5173/catalog/c.mp4', seconds: 8 });
    expect('preview' in resolveGame(randomGame(tapTiming, 1), 'http://localhost:5173/catalog/x.json').game).toBe(false);
  });

  it('passes the absolute asset and preview URLs through a media resolver (step 28: the player loads library files from R2)', () => {
    const base = 'https://pub-0123456789abcdef0123456789abcdef.r2.dev';
    const media = createMediaResolver({
      base,
      origin: 'http://localhost:5173',
      warn: () => undefined,
      manifest: { version: 1, objects: { '/library/tap-timing/hero/neon.svg': 'library/tap-timing/hero/neon.10cb889b.svg', '/catalog/assets/x/preview.mp4': 'clips/x.0a1b2c3d.mp4' } },
    });
    const game = { ...randomGame(tapTiming, 1, { overrides: { assets: { hero: '/library/tap-timing/hero/neon.svg', target: '/library/tap-timing/target/neon.svg', hit: '/library/tap-timing/hit/chip.wav' } } }), preview: { clip: '/catalog/assets/x/preview.mp4', clips: ['/catalog/assets/x/preview.mp4'], poster: '/catalog/assets/x/poster.svg' } };
    const resolved = withResolvedMedia(resolveGame(game, 'http://localhost:5173/catalog/x.json').game, media.resolve);
    expect(resolved.assets.hero).toBe(`${base}/library/tap-timing/hero/neon.10cb889b.svg`);
    expect(resolved.assets.target, 'not in the manifest: local').toBe('http://localhost:5173/library/tap-timing/target/neon.svg');
    expect(resolved.preview?.clips).toEqual([`${base}/clips/x.0a1b2c3d.mp4`]);
    expect(resolved.preview?.poster).toBe('http://localhost:5173/catalog/assets/x/poster.svg');
    // A game from another origin (a dev fixture on the game origin) is never mapped.
    expect(withResolvedMedia(resolveGame(game, 'http://localhost:5174/dev/x.json').game, media.resolve).assets.hero).toBe('http://localhost:5174/library/tap-timing/hero/neon.svg');
  });
});

describe('loadGame', () => {
  it('fetches and checks a game JSON', async () => {
    const game = randomGame(tapTiming, 2);
    const loaded = await loadGame('/dev/tap-timing.json', fetchJson(200, game));
    expect(loaded.game.id).toBe(game.id);
  });

  it('turns HTTP errors, bad JSON and failed fetches into GameLoadErrors', async () => {
    await expect(loadGame('/nope.json', fetchJson(404, {}))).rejects.toMatchObject({ name: 'GameLoadError', issues: [{ path: '', message: 'HTTP 404' }] });
    await expect(loadGame('/bad.json', fetchJson(200, '{not json'))).rejects.toMatchObject({ issues: [{ message: 'not valid JSON' }] });
    const down = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(loadGame('/down.json', down)).rejects.toMatchObject({ issues: [{ message: 'Failed to fetch' }] });
  });
});

describe('resolveInlineGame (step 35: a game handed over the bridge is checked again in the frame)', () => {
  const draft = () => starterGame(runner, { id: 'draft-1', creator: 'a guest' });

  it('resolves the library paths against the host origin and fills the defaults', () => {
    const { game, manifest } = resolveInlineGame(draft(), 'http://localhost:5173');
    expect(manifest.id).toBe('runner');
    expect(game.assets.runner).toBe('http://localhost:5173/library/runner/runner/neon.svg');
    expect(game.texts.gameover).toBe('Ouch!');
  });

  it('refuses what the template or the creator rules refuse, naming the issues', () => {
    const bad = (input: unknown) => {
      try {
        resolveInlineGame(input, 'http://localhost:5173');
      } catch (error) {
        expect(error).toBeInstanceOf(GameLoadError);
        expect((error as GameLoadError).url).toBe('inline');
        return (error as GameLoadError).issues.map((i) => i.path);
      }
      throw new Error('expected a refusal');
    };
    expect(bad({ id: 'x' })).toEqual(['template']);
    expect(bad({ ...draft(), template: 'chess' })).toEqual(['template']);
    expect(bad({ ...draft(), params: { speed: 99 } })).toEqual(['params.speed']);
    expect(bad({ ...draft(), handleMode: true })).toEqual(['handleMode']);
    expect(bad({ ...draft(), preview: { clip: '/x.mp4' } })).toEqual(['preview']);
    expect(bad({ ...draft(), assets: { ...draft().assets, runner: 'https://elsewhere.test/a.svg' } })).toEqual(['assets.runner']);
    expect(bad({ ...draft(), texts: { title: 'x', gameover: 'y'.repeat(70_000) } })).toEqual(['']);
  });

  it('refuses a host without an origin', () => {
    expect(() => resolveInlineGame(draft(), 'not an origin')).toThrowError(/origin/);
  });
});

describe('a creator’s own picture (step 36): a photo: path resolves inline only, with its picture, size-capped', () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const png = (size: number) => `data:image/png;base64,${Buffer.concat([Buffer.from(PNG), Buffer.alloc(size - PNG.length)]).toString('base64')}`;
  const PATH = 'photo:p-abcdefghij';
  const draft = () => {
    const game = starterGame(runner, { id: 'draft-1', creator: 'a guest' });
    return { ...game, assets: { ...game.assets, runner: PATH } };
  };
  const issuesOf = (run: () => unknown): string[] => {
    try {
      run();
    } catch (error) {
      expect(error).toBeInstanceOf(GameLoadError);
      return (error as GameLoadError).issues.map((i) => `${i.path}: ${i.message}`);
    }
    throw new Error('expected a refusal');
  };

  it('is accepted inline with its picture, which takes the path’s place (the library paths still resolve on the host)', () => {
    const picture = png(2048);
    const { game } = resolveInlineGame(draft(), 'http://localhost:5173', { [PATH]: picture, 'photo:p-unusedxxxx': 'whatever' });
    expect(game.assets.runner).toBe(picture);
    expect(game.assets.obstacle).toBe('http://localhost:5173/library/runner/obstacle/neon.svg');
  });

  it('is refused without its picture, with a picture that is not a PNG or WebP, and over the size caps', () => {
    expect(issuesOf(() => resolveInlineGame(draft(), 'http://localhost:5173'))).toEqual([expect.stringMatching(/^assets\.runner: its picture did not come with the game/)]);
    expect(issuesOf(() => resolveInlineGame(draft(), 'http://localhost:5173', { [PATH]: 'https://elsewhere.test/a.png' }))).toEqual([expect.stringMatching(/^assets\.runner: its picture is not a PNG or WebP/)]);
    expect(issuesOf(() => resolveInlineGame(draft(), 'http://localhost:5173', { [PATH]: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=' }))).toEqual([expect.stringMatching(/PNG or WebP/)]);
    expect(issuesOf(() => resolveInlineGame(draft(), 'http://localhost:5173', { [PATH]: png(PHOTO_MAX_BYTES + 1024) }))).toEqual([expect.stringMatching(/^assets\.runner: its picture is (larger than|\d+ bytes)/)]);
    expect(inlinePhotoIssues({ assets: { a: PATH, b: 'photo:p-0123456789', c: 'photo:p-zzzzzzzzzz', d: 'photo:p-yyyyyyyyyy', e: 'photo:p-xxxxxxxxxx' } }, Object.fromEntries(['photo:p-abcdefghij', 'photo:p-0123456789', 'photo:p-zzzzzzzzzz', 'photo:p-yyyyyyyyyy', 'photo:p-xxxxxxxxxx'].map((p) => [p, png(PHOTO_MAX_BYTES)])))).toEqual([{ path: 'assets', message: expect.stringMatching(/together, at most/) }]);
    // A sound slot never takes a picture, even inline.
    const sound = { ...draft(), assets: { ...draft().assets, jump: PATH } };
    expect(issuesOf(() => resolveInlineGame(sound, 'http://localhost:5173', { [PATH]: png(512) }))).toEqual([expect.stringMatching(/^assets\.jump: /)]);
  });

  it('is rejected from a URL, whatever comes with it', () => {
    expect(issuesOf(() => resolveGame(draft(), 'https://feed.example/catalog/x.json'))).toEqual([expect.stringMatching(/^assets\.runner: a photo: path is taken over the inline route only/)]);
    expect(issuesOf(() => resolveGame({ ...draft(), assets: { ...draft().assets, runner: 'PHOTO:p-abcdefghij' } }))).toHaveLength(1);
  });

  it('swaps only photo paths it has a picture for', () => {
    const game = starterGame(runner, { id: 'draft-1', creator: 'a guest' });
    expect(withPhotos({ ...game, assets: { ...game.assets, runner: PATH } }, { [PATH]: 'data:x' }).assets.runner).toBe('data:x');
    expect(withPhotos(game, { [PATH]: 'data:x' }).assets).toEqual(game.assets);
  });
});

describe('a checked picture (step 37): its bucket key plays with the copy that came with it, else from the media bucket', () => {
  const KEY = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'c'.repeat(64)}.png`;
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const picture = `data:image/png;base64,${PNG.toString('base64')}`;
  const draft = () => {
    const game = starterGame(runner, { id: 'draft-2', creator: 'Robin' });
    return { ...game, assets: { ...game.assets, runner: KEY } };
  };

  it('takes the copy that came with the game, checked like a device picture', () => {
    expect(resolveInlineGame(draft(), 'http://localhost:5173', { [KEY]: picture }).game.assets.runner).toBe(picture);
    expect(() => resolveInlineGame(draft(), 'http://localhost:5173', { [KEY]: 'https://elsewhere.test/a.png' })).toThrow(GameLoadError);
  });

  it('without a copy, resolves on the host and then, through the media resolver, to the bucket', () => {
    const { game } = resolveInlineGame(draft(), 'https://swipeandplay.pages.dev');
    expect(game.assets.runner).toBe(`https://swipeandplay.pages.dev/${KEY}`);
    const media = createMediaResolver({ base: 'https://pub-x.r2.dev', manifest: null, origin: 'https://swipeandplay.pages.dev', warn: () => undefined });
    expect(withResolvedMedia(game, media.resolve).assets.runner).toBe(`https://pub-x.r2.dev/${KEY}`);
    expect(withResolvedMedia(game, media.resolve).assets.obstacle).toBe('https://swipeandplay.pages.dev/library/runner/obstacle/neon.svg');
  });

  it('leaves a data URL as it is when assets resolve', () => {
    const game = starterGame(runner, { id: 'draft-3', creator: 'Robin' });
    expect(withAbsoluteAssets({ ...game, assets: { ...game.assets, runner: picture } }, 'https://feed.example/x.json').assets.runner).toBe(picture);
  });
});
