import { describe, expect, it } from 'vitest';
import type { Project, Rule, SceneObject } from '@sap/mminer/core/schema';
import { newObject, newProject, newVariable } from '@sap/mminer/core/defaults';
import {
  ACTIONS, ACTION_TYPES, CONDITIONS, CONDITION_TYPES, TRIGGER_TYPES, CHECK_TYPES,
  coerceValue, defaultParams, eventRefsFor, findObjectByRef, groupsIn, isValidVariableName, newAction, newCondition, objectsInRule,
  parseTypedValue, polishDescription, prettyRef, renameVariableEverywhere, retypeParams, ruleProblems, timerNames, uniqueVariableName, variableUses,
  type DefaultsContext,
} from '../src/studio/logic/catalog';

function fixture(): { project: Project; objects: SceneObject[]; ctx: DefaultsContext } {
  const project = newProject('Test');
  const scene = project.scenes[0];
  const player = newObject('character', 'Player');
  const shuttle = newObject('primitive', 'Shuttle');
  const net = newObject('primitive', 'Net');
  const serve = newObject('marker', 'Serve player');
  const point = newObject('sound', 'Point sound');
  scene.objects.push(player, shuttle, net, serve, point);
  project.variables = [newVariable('playerScore', 0), newVariable('rally', 0), newVariable('winner', ''), newVariable('muted', false)];
  const ctx: DefaultsContext = { objects: scene.objects, variables: project.variables, sceneNames: project.scenes.map((s) => s.name), screenNames: [] };
  return { project, objects: scene.objects, ctx };
}

describe('catalogue', () => {
  it('covers every condition and action type with a label and fields', () => {
    expect(CONDITION_TYPES.length).toBe(19);
    expect(ACTION_TYPES.length).toBe(45);
    for (const t of CONDITION_TYPES) { expect(CONDITIONS[t].type).toBe(t); expect(CONDITIONS[t].label.length).toBeGreaterThan(3); }
    for (const t of ACTION_TYPES) { expect(ACTIONS[t].type).toBe(t); expect(ACTIONS[t].label.length).toBeGreaterThan(3); }
    expect(new Set(ACTION_TYPES).size).toBe(Object.keys(ACTIONS).length);
    expect([...TRIGGER_TYPES, ...CHECK_TYPES].sort()).toEqual(Object.keys(CONDITIONS).sort());
  });

  it('gives sensible defaults', () => {
    const { ctx, objects } = fixture();
    expect(newCondition('tap', ctx).params).toEqual({ target: '*' });
    expect(newCondition('swipe', ctx).params.target).toBe('anywhere');
    expect(newCondition('lands', ctx).params).toMatchObject({ side: 'any', in: 'any' });
    const collide = newCondition('collide', ctx);
    expect(collide.params).toEqual({ a: '*', b: '*' });
    const near = newCondition('near', ctx);
    // Two different objects: the character first, then a thing; cameras and lights skipped.
    const player = objects.find((o) => o.name === 'Player')!;
    expect(near.params.a).toBe(player.id);
    const b = objects.find((o) => o.id === near.params.b)!;
    expect(b).toBeDefined();
    expect(b.id).not.toBe(player.id);
    expect(['primitive', 'model', 'sprite']).toContain(b.kind);
    expect(near.params.distance).toBe(1.5);
    expect(newAction('playAnim', ctx).params.target).toBe(player.id);
    expect(newAction('addVar', ctx).params).toEqual({ name: 'playerScore', value: 1 });
    expect(newAction('playSound', ctx).params).toEqual({ preset: 'pop', volume: 0.8 });
    expect(newAction('goToScene', ctx).params).toMatchObject({ scene: 'Main' });
    expect(newAction('spawn', ctx).params.at).toBeUndefined();
    expect(newAction('teleport', ctx).params.to).toBe(objects.find((o) => o.kind === 'marker')!.id);
    expect(defaultParams(ACTIONS.effect.fields, ctx).target).toBe('');
  });

  it('keeps matching params when the type changes', () => {
    const { ctx } = fixture();
    const next = retypeParams(CONDITIONS.varCompare.fields, ctx, { name: 'rally', op: 'gt', value: 10 });
    expect(next.name).toBe('rally');
    expect(next.value).toBe(10);
    expect(next.op).toBe('gte'); // selects reset to their default
    const moved = retypeParams(ACTIONS.hide.fields, ctx, { target: 'Shuttle', clip: 'jump' });
    expect(moved).toEqual({ target: 'Shuttle' });
  });

  it('offers the event objects the trigger provides', () => {
    expect(eventRefsFor({ when: [{ type: 'tap', params: {} }] }).map((e) => e.value)).toEqual(['$tapped']);
    expect(eventRefsFor({ when: [{ type: 'collide', params: {} }, { type: 'near', params: {} }] }).map((e) => e.value)).toEqual(['$a', '$b']);
    expect(eventRefsFor({ when: [{ type: 'varCompare', params: {} }] })).toEqual([]);
  });
});

describe('the beat and the music', () => {
  const { ctx } = fixture();

  it('starts each new block with what the engine expects', () => {
    // A number, as schema.ts has it, not the text of the list.
    expect(newCondition('beat', ctx).params).toEqual({ every: 1 });
    expect(newCondition('onBeat', ctx).params).toEqual({ window: 'normal' });
    expect(newAction('playMusic', ctx).params).toEqual({ song: '', restart: false });
    expect(newAction('stopMusic', ctx).params).toEqual({ seconds: 1 });
    expect(TRIGGER_TYPES).toContain('beat');
    expect(CHECK_TYPES).toContain('onBeat');
  });

  it('asks for the song, and for something to judge', () => {
    const rule = (when: Rule['when'], then: Rule['then']) => ruleProblems({ when, then });
    const pop = newAction('playSound', ctx);
    expect(rule([newCondition('beat', ctx)], [newAction('playMusic', ctx)])).toEqual(['Choose the song for Change the music.']);
    expect(rule([newCondition('beat', ctx)], [{ type: 'playMusic', params: { song: 'gecko-grand-prix' } }])).toEqual([]);
    expect(rule([newCondition('onBeat', ctx)], [pop])).toEqual(['Right on the beat needs a trigger to judge, such as The player taps.']);
    expect(rule([newCondition('tap', ctx), newCondition('onBeat', ctx)], [pop])).toEqual([]);
  });

  it('never says "bar", which only musicians count in', () => {
    const shown = JSON.stringify([CONDITIONS.beat, CONDITIONS.onBeat, ACTIONS.playMusic, ACTIONS.stopMusic]);
    expect(shown).toContain('Every 4 beats');
    expect(shown).not.toMatch(/\bbars?\b/i);
  });
});

describe('reading rules', () => {
  const rule: Rule = {
    id: 'r1', on: true, group: 'scoring',
    when: [{ type: 'lands', params: { target: 'Shuttle', side: 'opponent', in: 'in' } }],
    then: [{ type: 'addVar', params: { name: 'playerScore', value: 1 } }, { type: 'playSound', params: { target: 'Point sound' } }, { type: 'launch', params: { target: 'shuttle', direction: 'towards:Net' } }],
  };

  it('finds objects by id or name', () => {
    const { objects } = fixture();
    const shuttle = objects.find((o) => o.name === 'Shuttle')!;
    expect(findObjectByRef(objects, shuttle.id)).toBe(shuttle);
    expect(findObjectByRef(objects, 'shuttle')).toBe(shuttle);
    expect(findObjectByRef(objects, 'pointsound')?.name).toBe('Point sound');
    expect(findObjectByRef(objects, '*')).toBeUndefined();
    expect(findObjectByRef(objects, '$tapped')).toBeUndefined();
    expect(findObjectByRef(objects, 'tag:ball')).toBeUndefined();
  });

  it('lists the objects a rule mentions once each, in order', () => {
    const { objects } = fixture();
    expect(objectsInRule(rule, objects).map((o) => o.name)).toEqual(['Shuttle', 'Point sound', 'Net']);
  });

  it('collects groups and timers', () => {
    const other: Rule = { id: 'r2', on: true, group: 'player', when: [{ type: 'timerDone', params: { name: 'serve' } }], then: [{ type: 'startTimer', params: { name: 'next', seconds: 1 } }] };
    expect(groupsIn([rule, other, { ...rule, id: 'r3' }])).toEqual(['scoring', 'player']);
    expect(timerNames([other]).sort()).toEqual(['next', 'serve']);
  });

  it('turns references into words', () => {
    const name = (id: string) => (id === 'o_1' ? 'Shuttle' : id);
    expect(prettyRef('$tapped')).toBe('the tapped object');
    expect(prettyRef('tag:ball')).toBe('anything tagged ball');
    expect(prettyRef('*')).toBe('anything');
    expect(prettyRef('o_1', name)).toBe('Shuttle');
    expect(polishDescription('Launch Ball towards:o_1', name)).toBe('Launch Ball towards Shuttle');
    const byId = (id: string) => (id === 'o_ab12cd3' ? 'Point sound' : id);
    expect(polishDescription('Sound: o_ab12cd3', byId)).toBe('Sound: Point sound');
    expect(polishDescription('Sound: o_unknown1', byId)).toBe('Sound: o_unknown1');
  });

  it('spots rules that cannot run', () => {
    expect(ruleProblems({ when: [], then: [] })).toHaveLength(2);
    expect(ruleProblems(rule)).toEqual([]);
    expect(ruleProblems({ when: [{ type: 'tap', params: {} }, { type: 'swipe', params: {} }], then: [{ type: 'pause', params: {} }] })[0]).toMatch(/first trigger/);
  });
});

describe('variables', () => {
  it('validates identifier-style names and finds free ones', () => {
    expect(isValidVariableName('score')).toBe(true);
    expect(isValidVariableName('player_score2')).toBe(true);
    expect(isValidVariableName('2fast')).toBe(false);
    expect(isValidVariableName('my score')).toBe(false);
    expect(isValidVariableName('')).toBe(false);
    expect(uniqueVariableName([])).toBe('score');
    expect(uniqueVariableName([{ name: 'score' }, { name: 'Lives' }])).toBe('coins');
    expect(uniqueVariableName([{ name: 'score' }], 'score')).toBe('score2');
    expect(uniqueVariableName([], 'my score')).toBe('my_score');
  });

  it('renames a variable everywhere it is used', () => {
    const { project } = fixture();
    const scene = project.scenes[0];
    scene.rules.push({ id: 'r', on: true, when: [{ type: 'varCompare', params: { name: 'rally', op: 'gt', value: 10 } }], then: [{ type: 'addVar', params: { name: 'rally', value: 1 } }, { type: 'maxVar', params: { name: 'best', from: 'rally' } }] });
    project.screens.push({ id: 'sc', name: 'HUD', kind: 'hud', elements: [{ id: 'e', type: 'text', text: 'Rally {rally}', anchor: 'top' }, { id: 'b', type: 'bar', bind: 'rally', anchor: 'top' }] });
    expect(variableUses(project, 'rally')).toEqual({ rules: 1, screens: 1 });
    renameVariableEverywhere(project, 'rally', 'hits');
    expect(project.variables.map((v) => v.name)).toContain('hits');
    expect(scene.rules[0].when[0].params.name).toBe('hits');
    expect(scene.rules[0].then[0].params.name).toBe('hits');
    expect(scene.rules[0].then[1].params.from).toBe('hits');
    expect(project.screens[0].elements[0].text).toBe('Rally {hits}');
    expect(project.screens[0].elements[1].bind).toBe('hits');
    expect(variableUses(project, 'rally')).toEqual({ rules: 0, screens: 0 });
  });

  it('converts values between types', () => {
    expect(coerceValue('12', 'number')).toBe(12);
    expect(coerceValue('abc', 'number')).toBe(0);
    expect(coerceValue(1, 'boolean')).toBe(true);
    expect(coerceValue('true', 'boolean')).toBe(true);
    expect(coerceValue(0, 'string')).toBe('0');
    expect(parseTypedValue('21')).toBe(21);
    expect(parseTypedValue('true')).toBe(true);
    expect(parseTypedValue('You')).toBe('You');
    expect(parseTypedValue('21', 'string')).toBe('21');
    expect(parseTypedValue('yes', 'boolean')).toBe(true);
  });
});
