import { describe, expect, it } from 'vitest';
import type { Action, Rule } from '../src/core/schema';
import { RuleEngine, describeRule, type RuleContext } from '../src/runtime/rules';
import type { Actor } from '../src/runtime/api';

function fakeActor(name: string, pos: [number, number, number]): Actor {
  return { id: `id-${name}`, name, position: pos, distanceTo: (t: { position: [number, number, number] }) => Math.hypot(t.position[0] - pos[0], t.position[1] - pos[1], t.position[2] - pos[2]), y: pos[1], hasTag: () => false } as unknown as Actor;
}

function harness(rules: Rule[], vars: Record<string, number | string | boolean> = {}) {
  const actors = [fakeActor('Player', [0, 0, 4]), fakeActor('Shuttle', [0, 1, 3])];
  const fired: Array<{ rule: string; actions: Action[]; ctx: RuleContext }> = [];
  let time = 0;
  const engine = new RuleEngine({
    get time() { return time; },
    find: (ref) => actors.find((a) => a.id === ref || a.name === ref) ?? null,
    matchActor: (ref, actor) => !!actor && (ref === '*' || actor.id === ref || actor.name === ref),
    getVar: (n) => vars[n],
    runActions: (actions, ctx, rule) => fired.push({ rule: rule.name ?? '', actions, ctx }),
    log: () => undefined,
  }, rules);
  return { engine, fired, actors, vars, tick: (dt: number) => { time += dt; engine.update(); } };
}

describe('rules', () => {
  it('fires on scene start', () => {
    const h = harness([{ id: 'r1', name: 'start', on: true, when: [{ type: 'sceneStart', params: {} }], then: [{ type: 'log', params: { text: 'hi' } }] }]);
    h.engine.start();
    expect(h.fired.map((f) => f.rule)).toEqual(['start']);
  });

  it('swipe with a near check only fires when the shuttle is close', () => {
    const rule: Rule = { id: 'r2', name: 'swing', on: true, when: [{ type: 'swipe', params: { target: 'anywhere' } }, { type: 'near', params: { a: 'Player', b: 'Shuttle', distance: 2 } }], then: [{ type: 'playAnim', params: { target: 'Player', clip: 'swing' } }] };
    const h = harness([rule]);
    h.engine.start();
    h.engine.event('swipe', { swipe: { x: 0, y: 0, dx: 0, dy: -100, dirX: 0, dirY: -1, speed: 800, distance: 100, ms: 150 } });
    expect(h.fired.filter((f) => f.rule === 'swing')).toHaveLength(1);
    h.actors[1].position = [10, 1, 3];
    h.engine.event('swipe', { swipe: { x: 0, y: 0, dx: 0, dy: -100, dirX: 0, dirY: -1, speed: 800, distance: 100, ms: 150 } });
    expect(h.fired.filter((f) => f.rule === 'swing')).toHaveLength(1);
  });

  it('a state-only rule fires once when it becomes true', () => {
    const rule: Rule = { id: 'r3', name: 'win', on: true, when: [{ type: 'varCompare', params: { name: 'score', op: 'gte', value: 21 } }], then: [{ type: 'goToScene', params: { scene: 'Results' } }] };
    const h = harness([rule], { score: 0 });
    h.engine.start();
    h.tick(0.1); h.tick(0.1);
    expect(h.fired.filter((f) => f.rule === 'win')).toHaveLength(0);
    h.vars.score = 21;
    h.tick(0.1); h.tick(0.1); h.tick(0.1);
    expect(h.fired.filter((f) => f.rule === 'win')).toHaveLength(1);
    h.vars.score = 0; h.tick(0.1); h.vars.score = 22; h.tick(0.1);
    expect(h.fired.filter((f) => f.rule === 'win')).toHaveLength(2);
  });

  it('every N seconds fires on the timer', () => {
    const rule: Rule = { id: 'r4', name: 'tick', on: true, when: [{ type: 'every', params: { seconds: 1 } }], then: [{ type: 'addVar', params: { name: 'n', value: 1 } }] };
    const h = harness([rule]);
    h.engine.start();
    for (let i = 0; i < 35; i++) h.tick(0.1);
    expect(h.fired.filter((f) => f.rule === 'tick')).toHaveLength(3);
  });

  it('lands respects side and in/out', () => {
    const rules: Rule[] = [
      { id: 'a', name: 'opp-in', on: true, when: [{ type: 'lands', params: { target: 'Shuttle', side: 'opponent', in: 'in' } }], then: [] },
      { id: 'b', name: 'opp-out', on: true, when: [{ type: 'lands', params: { target: 'Shuttle', side: 'opponent', in: 'out' } }], then: [] },
    ];
    const h = harness(rules);
    h.engine.start();
    h.engine.event('lands', { land: { actor: h.actors[1], side: 'opponent', inside: true, pos: [0, 0, -3] }, a: h.actors[1] });
    expect(h.fired.map((f) => f.rule)).toEqual(['opp-in']);
    h.engine.event('lands', { land: { actor: h.actors[1], side: 'opponent', inside: false, pos: [0, 0, -9] }, a: h.actors[1] });
    expect(h.fired.map((f) => f.rule)).toEqual(['opp-in', 'opp-out']);
  });

  it('describes a rule in plain words', () => {
    const rule: Rule = { id: 'r', on: true, when: [{ type: 'collide', params: { a: 'Shuttle', b: 'Net' } }], then: [{ type: 'playSound', params: { preset: 'pop' } }, { type: 'addVar', params: { name: 'rally', value: -1 } }] };
    expect(describeRule(rule)).toBe('When Shuttle touches Net → Sound: pop, rally - 1');
  });
});
