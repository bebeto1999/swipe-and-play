import { describe, expect, it } from 'vitest';
import { validateGame, withDefaults, type Game } from './game';
import type { TemplateManifest } from './manifest';
import { MANIFESTS, runner, tapTiming } from './manifests/index';
import { randomGame } from './random';
import { describeIssues } from './validation';

const issuesOf = (manifest: TemplateManifest, game: unknown) => {
  const v = validateGame(manifest, game);
  return v.ok ? [] : v.issues;
};
const paths = (manifest: TemplateManifest, game: unknown) => issuesOf(manifest, game).map((i) => i.path);
const base = (): Game =>
  randomGame(tapTiming, 1, { overrides: { params: { bpm: 120 }, texts: { title: 'Beat It' } } });

describe('randomGame', () => {
  it('makes a valid game for every manifest and seed', () => {
    for (const m of MANIFESTS) {
      for (let seed = 0; seed < 40; seed += 1) {
        const v = validateGame(m, randomGame(m, seed));
        expect(v.ok, `${m.id} seed ${seed}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
      }
    }
  });

  it('is the same game for the same seed and another for the next', () => {
    expect(randomGame(runner, 7)).toEqual(randomGame(runner, 7));
    expect(randomGame(runner, 7)).not.toEqual(randomGame(runner, 8));
  });

  it('survives a JSON round trip', () => {
    const game: unknown = JSON.parse(JSON.stringify(randomGame(runner, 3)));
    expect(validateGame(runner, game).ok).toBe(true);
  });
});

describe('validateGame', () => {
  it('fills missing params and defaulted texts from the manifest', () => {
    const v = validateGame(tapTiming, base());
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.value.params).toEqual({ bpm: 120, 'hit-window': 120, lives: 3, mirror: false, beat: 'pulse' });
    expect(v.value.texts).toEqual({ title: 'Beat It', cheer: 'Nice!' });
  });

  it('points at a missing required asset and ignores a missing optional one', () => {
    const g = base();
    delete g.assets['backdrop'];
    delete g.assets['hero'];
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'assets.hero', message: 'missing image for slot "Hero"' }]);
  });

  it('rejects unknown asset slots, text slots and params', () => {
    const g = base();
    g.assets['sky'] = '/x.svg';
    g.texts['motto'] = 'hi';
    g.params['speed'] = 3;
    expect(paths(tapTiming, g)).toEqual(['assets.sky', 'texts.motto', 'params.speed']);
  });

  it('checks number params against the range and the step', () => {
    const g = base();
    g.params['bpm'] = 999;
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'params.bpm', message: '"Beats per minute" must be between 60 and 180' }]);
    g.params['bpm'] = 102;
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'params.bpm', message: '"Beats per minute" moves in steps of 5' }]);
  });

  it('checks boolean and choice params', () => {
    const g = base();
    g.params['mirror'] = 'yes';
    g.params['beat'] = 'disco';
    expect(issuesOf(tapTiming, g)).toEqual([
      { path: 'params.mirror', message: '"Mirror the targets" expects true or false' },
      { path: 'params.beat', message: '"Beat style" must be one of pulse, ring, bounce' },
    ]);
  });

  it('checks text length', () => {
    const g = base();
    g.texts['title'] = 'x'.repeat(30);
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'texts.title', message: '"Title on the start card" is 30 characters, max 24' }]);
  });

  it('checks the level count and the pattern ids', () => {
    const g = base();
    g.levels = [];
    expect(paths(tapTiming, g)).toEqual(['levels']);
    g.levels = Array.from({ length: 7 }, () => ({ pattern: 'steady' }));
    expect(issuesOf(tapTiming, g)[0]?.message).toBe('needs between 1 and 6 levels, has 7');
    g.levels = [{ pattern: 'waltz' }];
    expect(issuesOf(tapTiming, g)).toEqual([{ path: 'levels[0].pattern', message: 'unknown level pattern "waltz"' }]);
  });

  it('refuses a game made for another template or another major version', () => {
    expect(paths(tapTiming, { ...base(), template: 'runner' })).toEqual(['template']);
    expect(paths(tapTiming, { ...base(), version: '2.0.0' })).toEqual(['version']);
    expect(validateGame(tapTiming, { ...base(), version: '1.3.0' }).ok).toBe(true);
  });

  it('reports schema errors with readable paths', () => {
    const p = paths(tapTiming, { ...base(), title: '', levels: [{ pattern: 'steady', speed: 9 }] });
    expect(p).toEqual(expect.arrayContaining(['title', 'levels[0].speed']));
  });

  it('withDefaults leaves given values alone', () => {
    const g = withDefaults(tapTiming, base());
    expect(g.params['bpm']).toBe(120);
    expect(g.texts['title']).toBe('Beat It');
  });
});
