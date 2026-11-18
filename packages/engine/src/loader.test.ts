import { describeIssues, randomGame, tapTiming } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { GameLoadError, loadGame, resolveGame, withAbsoluteAssets } from './loader';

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
