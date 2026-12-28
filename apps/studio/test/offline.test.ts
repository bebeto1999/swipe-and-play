import { describe, expect, it } from 'vitest';
import { offlineBehaviour, offlineRules } from '../src/ai/offline';
import { compileScript } from '@sap/mminer/runtime/scripts';
import type { BehaviourRequest, RulesRequest } from '../src/ai/types';

const scene: BehaviourRequest['scene'] = {
  name: 'Match', mode: '3d',
  objects: [
    { name: 'Player', kind: 'character', tags: ['player'], builtins: ['mover', 'animator'], scripts: [] },
    { name: 'Opponent', kind: 'character', tags: ['opponent'], builtins: ['mover', 'animator'], scripts: [] },
    { name: 'Shuttle', kind: 'primitive', tags: [], builtins: ['projectile'], scripts: [], physics: 'dynamic' },
    { name: 'Court', kind: 'primitive', tags: [], builtins: ['court'], scripts: [] },
    { name: 'Coin', kind: 'sprite', tags: ['coin'], builtins: [], scripts: [] },
  ],
  variables: [{ name: 'rally', type: 'number', value: 0 }, { name: 'playerScore', type: 'number', value: 0 }, { name: 'cpuScore', type: 'number', value: 0 }],
  rules: [],
};

function req(words: string, objectName = 'Opponent'): BehaviourRequest {
  const o = scene.objects.find((x) => x.name === objectName)!;
  return { words, object: { id: 'o1', name: o.name, kind: o.kind, tags: o.tags, behaviours: o.builtins.map((b) => ({ kind: 'builtin', ref: b, name: b, settings: {} })) }, scene, scenes: ['Main menu', 'Match', 'Results'], screens: ['Pause', 'Scoreboard'] };
}

describe('offline behaviour writer', () => {
  it('writes the badminton return with smash chance and misses', () => {
    const r = offlineBehaviour(req('The opponent runs to where the shuttle will land. When he can reach it, he hits it to the corner furthest from the player. He is not perfect and sometimes misses a little. One time out of four he smashes.'));
    expect(r.name).toBe('Return the shuttle');
    expect(r.settings.find((s) => s.key === 'smashChance')?.value).toBeCloseTo(0.25);
    expect(r.settings.find((s) => s.key === 'skill')?.value).toBeCloseTo(0.7);
    expect(r.source).toContain('farCornerFrom');
    const compiled = compileScript({ source: r.source, from: 'ai', lang: 'js', name: r.name });
    expect(compiled.error).toBeUndefined();
    expect(compiled.behaviours[0].def.settings?.smashChance).toBeCloseTo(0.25);
  });

  it('writes stamina from a rally sentence', () => {
    const r = offlineBehaviour(req('The opponent gets slower when a rally lasts more than 12 hits.'));
    expect(r.name).toBe('Stamina');
    expect(r.settings.find((s) => s.key === 'tiredAfter')?.value).toBe(12);
    expect(compileScript({ source: r.source, from: 'ai', lang: 'js', name: r.name }).error).toBeUndefined();
  });

  it('every pattern compiles under the AI policy', () => {
    const sentences = [
      'Opponent follows the player and stops one metre away.',
      'Opponent runs away from the Player when it gets close.',
      'Coin spins slowly all the time.',
      'Coin hovers up and down.',
      'When tapped, Player jumps and plays a sound.',
      'Player patrols back and forth.',
      'Every 2 seconds, Opponent spawns a Coin nearby.',
      'Opponent looks at the Player.',
      'Coin grows over time.',
      'Shuttle moves forward at 3 m/s.',
      'The camera follows the Player.',
      'Count down from 30.',
      'Something nobody can understand, really.',
    ];
    for (const s of sentences) {
      const r = offlineBehaviour(req(s));
      const c = compileScript({ source: r.source, from: 'ai', lang: 'js', name: r.name });
      expect(c.error, s).toBeUndefined();
    }
  });

  it('turns sentences into rules', () => {
    const rr: RulesRequest = { words: 'when the rally passes 20 hits, the crowd starts clapping', scene, scenes: ['Main menu', 'Match', 'Results'], screens: ['Pause'] };
    const r = offlineRules(rr);
    expect(r.rules[0].when[0]).toEqual({ type: 'varCompare', params: { name: 'rally', op: 'gt', value: 20 } });
    expect(r.rules[0].then[0].type).toBe('playSound');
    const r2 = offlineRules({ ...rr, words: 'when Shuttle touches Court, point for the player' });
    expect(r2.rules[0].when[0].type).toBe('collide');
    expect(r2.rules[0].then.some((a) => a.type === 'addVar' && a.params.name === 'playerScore')).toBe(true);
    const r3 = offlineRules({ ...rr, words: 'when the player taps anywhere, go to Results' });
    expect(r3.rules[0].when[0].type).toBe('tap');
    expect(r3.rules[0].then[0]).toEqual({ type: 'goToScene', params: { scene: 'Results' } });
  });

  it('in a new game keeps the points in "score", the variable the feed shows (2026-12-28)', () => {
    const empty = { ...scene, variables: [] };
    const add = (words: string) => offlineRules({ words, scene: empty, scenes: ['Main'], screens: [] }).rules[0].then[0];
    expect(add('when the player taps anywhere, add 1 to score')).toEqual({ type: 'addVar', params: { name: 'score', value: 1 } });
    expect(add('when the player taps anywhere, add 5 points')).toEqual({ type: 'addVar', params: { name: 'score', value: 5 } });
    expect(add('when the player taps anywhere, point for the cpu')).toEqual({ type: 'addVar', params: { name: 'cpuScore', value: 1 } });
  });
});

describe('offline writer number words', () => {
  it('reads "one metre" as 1', () => {
    const r = offlineBehaviour(req('Opponent follows the player and stops one metre away.'));
    expect(r.settings.find((s) => s.key === 'keepDistance')?.value).toBe(1);
  });
});
