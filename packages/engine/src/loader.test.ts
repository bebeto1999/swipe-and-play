import { describeIssues, randomGame, tapTiming } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { GameLoadError, loadGame, resolveGame } from './loader';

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
