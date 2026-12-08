/**
 * The game maker: plan → project builder (valid projects, repairs bad references), the offline
 * templates (every genre × goal makes a playable project), local questions, and the request
 * shapes the studio sends to /api/game/clarify and /api/game/build.
 */
import { describe, expect, it } from 'vitest';
import { loadProblems } from '@sap/mminer/export/checks';
import {
  behaviour, buildProjectFromPlan, planElement, planObject, planRule, planScene, step, type GamePlan,
} from '@/ai/game-plan';
import { detectGenre, isForKids, offlineChoice, offlinePlan, offlineQuestions, OFFLINE_GENRES, type GoalId, type MoodId } from '@/ai/offline-games';
import { capabilitySheet } from '@/ai/capabilities';
import { projectProblems } from '@sap/mminer/test/helpers/project-check';
import { buildRequest, clarifyRequest, parseClarify, parsePlanResponse } from '@/ai/game-maker';

// ---------- a hand-written sample plan with some mistakes ----------

function samplePlan(): GamePlan {
  return {
    title: 'Bug Catcher', pitch: 'Tap the bees.', howToPlay: ['Tap bees'], mode: '2d',
    ui: { theme: 'candy', primary: '#FF7AB6', accent: 'not a colour' },
    variables: [{ name: 'score', value: 0, saved: false }, { name: 'bad name!', value: 0, saved: false }],
    screens: [
      { name: 'HUD', kind: 'hud', pausesGame: false, background: null, elements: [planElement('text', { text: 'Score {score} Lives {lives}' })] },
      { name: 'Menu screen', kind: 'hud', pausesGame: false, background: null, elements: [planElement('button', { text: 'Go', actions: [step('goToScene', { scene: 'play' })] })] },
    ],
    scenes: [
      planScene('Menu', 'menu', { hud: ['Menu screen'], objects: [planObject('Bg', 'sprite', { asset: 'bg-forest' })] }),
      planScene('Play', 'play', {
        hud: ['hud', 'Nope screen'],
        objects: [
          planObject('Bee', 'sprite', { asset: 'bee', position: [0, 1, 0], tags: ['Bug'], physics: 'trigger', behaviours: [behaviour('swooping-bird'), behaviour('notAThing'), behaviour('spin', { speed: 200, nonsense: 3 })] }),
          planObject('Bee', 'sprite', { asset: 'bee', position: [1, 1, 0], tags: ['bug'] }),
          planObject('Ball', 'primitive', { shape: 'sphere', physics: 'dynamic' }),
          planObject('Tree', 'model', { asset: 'lib:tree', size: [3, 3, 3] }),
          planObject('Ghost', 'sprite', { asset: 'no-such-picture' }),
        ],
        rules: [
          planRule('Tap a bug', [step('tap', { target: 'bug' })], [step('addVar', { name: 'score', value: 1 }), step('popText', { text: '+1', at: '$tapped' }), step('playSound', { preset: 'boing' })]),
          planRule('Bad ref', [step('collide', { a: 'Dragon', b: 'Bee' })], [step('addVar', { name: 'score', value: 1 })]),
          planRule('Bad type', [step('explode', {})], [step('addVar', { name: 'score', value: 1 })]),
          planRule('Lose', [step('every', { seconds: 5 })], [step('addVar', { name: 'lives', value: -1 }), step('goToScene', { scene: 'Nowhere' })]),
          planRule('End', [step('varChanged', { name: 'lives' }), step('varCompare', { name: 'lives', op: 'lte', value: '0' })], [step('goToScene', { scene: 'Results' })]),
        ],
      }),
      planScene('Results', 'results', { hud: [] }),
    ],
    scripts: [
      { name: 'Wobble', scene: 'Play', attachTo: ['Ball'], about: '', settings: [], source: 'behaviour("Wobble", { settings: { amount: 2 }, update(me, game, dt) { me.yaw += this.amount; } });' },
      { name: 'Evil', scene: 'Play', attachTo: ['Ball'], about: '', settings: [], source: 'behaviour("Evil", { start() { window.location = "x"; } });' },
      { name: 'Broken', scene: 'Play', attachTo: ['Ball'], about: '', settings: [], source: 'behaviour("Broken", { start( { } });' },
    ],
    notes: [],
  };
}

describe('buildProjectFromPlan', () => {
  const { project: p, issues, fixes } = buildProjectFromPlan(samplePlan());

  it('makes a valid project that loads', () => {
    expect(projectProblems(p), projectProblems(p).join('\n')).toEqual([]);
    expect(p.name).toBe('Bug Catcher');
    expect(p.mode).toBe('2d');
    expect(p.settings.ui).toEqual({ theme: 'candy', primary: '#FF7AB6' });
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play', 'Results']);
    expect(p.start).toBe(p.scenes[0].id);
  });

  it('resolves names loosely and keeps them unique', () => {
    const play = p.scenes[1];
    expect(play.objects.filter((o) => o.name.startsWith('Bee')).map((o) => o.name)).toEqual(['Bee', 'Bee 2']);
    const tapRule = play.rules.find((r) => r.name === 'Tap a bug')!;
    expect(tapRule.when[0].params.target).toBe('tag:bug');
    expect(play.hud).toHaveLength(1);
    const menuBtn = p.screens.find((s) => s.name === 'Menu screen')!.elements[0];
    expect(menuBtn.actions?.[0].params.scene).toBe('Play');
  });

  it('declares variables rules and screens use', () => {
    expect(p.variables.map((v) => v.name)).toEqual(expect.arrayContaining(['score', 'lives']));
    expect(fixes.some((f) => f.includes('lives'))).toBe(true);
    const end = p.scenes[1].rules.find((r) => r.name === 'End')!;
    expect(end.when[1].params.value).toBe(0);
  });

  it('drops what it cannot repair and reports it', () => {
    const names = p.scenes[1].rules.map((r) => r.name);
    expect(names).not.toContain('Bad ref');
    expect(names).not.toContain('Bad type');
    expect(issues.some((i) => i.includes('Dragon'))).toBe(true);
    expect(issues.some((i) => i.includes('explode'))).toBe(true);
    expect(issues.some((i) => i.includes('Nowhere'))).toBe(true);
    expect(issues.some((i) => i.includes('notAThing'))).toBe(true);
    expect(issues.some((i) => i.includes('no-such-picture'))).toBe(true);
    expect(issues.some((i) => i.includes('Evil'))).toBe(true);
    expect(issues.some((i) => i.includes('Broken'))).toBe(true);
    // The rule that went to a missing scene keeps its other action.
    expect(p.scenes[1].rules.find((r) => r.name === 'Lose')!.then.map((a) => a.type)).toEqual(['addVar']);
    expect(p.scenes[1].rules.find((r) => r.name === 'Tap a bug')!.then.find((a) => a.type === 'playSound')!.params.preset).toBe('pop');
  });

  it('wires library assets, presets and built-ins', () => {
    const play = p.scenes[1];
    const bee = play.objects.find((o) => o.name === 'Bee')!;
    expect(bee.sprite?.clips?.[0].name).toBe('fly');
    expect(p.assets.every((a) => typeof a.meta.url === 'string')).toBe(true);
    expect(bee.behaviours.map((b) => b.ref)).toEqual(['pathMove', 'spin']);
    expect(bee.behaviours[1].settings.speed).toBe(200);
    expect('nonsense' in bee.behaviours[1].settings).toBe(false);
    const tree = play.objects.find((o) => o.name === 'Tree')!;
    expect(tree.kind).toBe('group');
    expect(play.objects.filter((o) => o.parent === tree.id).length).toBeGreaterThan(1);
    const bg = p.scenes[0].objects.find((o) => o.name === 'Bg')!;
    expect(bg.position[2]).toBe(-6);
    expect(bg.sprite!.height).toBeGreaterThan(12);
    const ball = play.objects.find((o) => o.name === 'Ball')!;
    expect(ball.physics?.lockZ).toBe(true);
    expect(ball.behaviours.filter((b) => b.kind === 'script')).toHaveLength(1);
    expect(p.scripts.map((s) => s.name)).toEqual(['Wobble']);
    expect(p.scripts[0].settings[0]).toMatchObject({ key: 'amount', value: 2 });
  });

  it('adds the missing Play again button and notices a game with no ending', () => {
    const res = p.scenes[2];
    const btns = p.screens.filter((s) => res.hud.includes(s.id)).flatMap((s) => s.elements).filter((e) => e.type === 'button');
    expect(btns.map((b) => b.text)).toEqual(['Play again', 'Menu']);
  });

  it('never throws on garbage', () => {
    for (const junk of [null, {}, { scenes: 'x' }, { scenes: [{}] }, { title: 3, scenes: [{ name: 'A', objects: [{ kind: 'zzz' }], rules: [{}] }] }]) {
      const r = buildProjectFromPlan(junk as unknown as GamePlan);
      expect(r.project.scenes.length).toBeGreaterThan(0);
      expect(loadProblems(r.project)).toEqual([]);
    }
  });

  it('reads values sent as text (the server schema sends every value as a string)', () => {
    const plan: GamePlan = {
      ...samplePlan(), scripts: [],
      variables: [{ name: 'score', value: '0', saved: false }, { name: 'alive', value: 'true', saved: false }, { name: 'word', value: 'Fish', saved: false }],
      screens: [{ name: 'HUD', kind: 'hud', pausesGame: false, background: '', elements: [planElement('text', { text: '{score}', showWhen: { name: 'score', op: 'gte', value: '3' } })] }],
      scenes: [planScene('Play', 'play', { hud: ['HUD'], objects: [planObject('Dot', 'primitive', { behaviours: [behaviour('spin', { speed: '45' })] })], rules: [
        planRule('Tick', [step('every', { seconds: '2' })], [step('addVar', { name: 'score', value: '5' }), step('popText', { text: '+1', at: 'Dot' }), step('burst', { at: 'Dot', count: '12', color: '#FFFFFF' })]),
      ] })],
    };
    const { project } = buildProjectFromPlan(plan);
    expect(project.variables.map((v) => v.value)).toEqual([0, true, 'Fish']);
    const r = project.scenes[0].rules[0];
    expect(r.when[0].params.seconds).toBe(2);
    expect(r.then[0].params.value).toBe(5);
    expect(r.then[1].params.text).toBe('+1');
    expect(r.then[2].params.count).toBe(12);
    expect(project.screens[0].elements[0].showWhen).toEqual({ name: 'score', op: 'gte', value: 3 });
    expect(project.scenes[0].objects.find((o) => o.name === 'Dot')!.behaviours[0].settings.speed).toBe(45);
  });

  it('builds a 3D plan with a camera aimed at the target and a floor', () => {
    const plan: GamePlan = { ...samplePlan(), mode: '3d', scenes: [planScene('Play', 'play', { look: 'sunny', floor: true, camera: { position: [0, 8, 8], lookAt: [0, 0, 0], orthoHeight: null, follow: null, followAxis: null }, objects: [planObject('Hero', 'character', { asset: 'runner', color: '#FF0000' }), planObject('Chest', 'model', { asset: 'chest', size: [1, 1, 1] })] })], scripts: [] };
    const { project } = buildProjectFromPlan(plan);
    const s = project.scenes[0];
    const cam = s.objects.find((o) => o.kind === 'camera')!;
    expect(cam.rotation[0]).toBeCloseTo(-45, 0);
    expect(s.objects.some((o) => o.name === 'Ground')).toBe(true);
    expect(s.objects.find((o) => o.name === 'Hero')!.character!.preset).toBe('runner');
    expect(s.objects.find((o) => o.name === 'Chest')!.render!.asset).toBeTruthy();
  });
});

describe('offline templates', () => {
  const goals: GoalId[] = ['endless', 'timed', 'levels'];
  const moods: MoodId[] = ['cute', 'neon', 'cosy', 'retro'];
  for (const genre of OFFLINE_GENRES) {
    for (const goal of goals) {
      it(`${genre} · ${goal} is a valid, playable project`, () => {
        const plan = offlinePlan({ genre, goal, mood: moods[(genre.length + goal.length) % 4], kid: goal === 'timed' });
        const { project, issues } = buildProjectFromPlan(plan);
        expect(issues, issues.join('\n')).toEqual([]);
        expect(projectProblems(project), projectProblems(project).join('\n')).toEqual([]);
        const play = project.scenes.find((s) => s.name === 'Play')!;
        expect(play.hud.length).toBeGreaterThan(0);
        expect(play.rules.length + project.scripts.length).toBeGreaterThan(0);
        expect(project.scenes.find((s) => s.id === project.start)!.name).toBe('Menu');
        // Something ends a round and something scores.
        const all = JSON.stringify(project);
        expect(all.includes('"scene":"Results"')).toBe(true);
        expect(/"name":"score"|add\("score"/.test(all)).toBe(true);
      });
    }
  }
});

describe('offline questions', () => {
  it('detects genres from one-liners', () => {
    expect(detectGenre('make me fishing game')).toBe('fishing');
    expect(detectGenre('a racing game for my little brother')).toBe('racing');
    expect(detectGenre('a cosy farm game')).toBe('farming');
    expect(detectGenre('something fun')).toBeNull();
    expect(isForKids('a racing game for my little brother')).toBe(true);
  });

  it('asks genre only when unclear, and always mood and goal with a recommendation', () => {
    expect(offlineQuestions('make me fishing game').map((q) => q.id)).toEqual(['mood', 'goal']);
    const qs = offlineQuestions('something fun');
    expect(qs.map((q) => q.id)).toEqual(['genre', 'mood', 'goal']);
    for (const q of qs) {
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.options.length).toBeLessThanOrEqual(4);
      expect(q.options.some((o) => o.id === q.recommended)).toBe(true);
    }
    expect(offlineQuestions('a racing game for my little brother').find((q) => q.id === 'mood')!.recommended).toBe('cute');
  });

  it('reads answers and skips', () => {
    const c = offlineChoice('something fun', [{ id: 'genre', question: '', optionId: 'shooter', answer: 'Space shooter' }, { id: 'mood', question: '', answer: '', skipped: true }]);
    expect(c).toMatchObject({ genre: 'shooter', mood: 'neon', goal: 'levels' });
  });
});

describe('request shapes', () => {
  it('sends the description, answers and the capability sheet', () => {
    const r = clarifyRequest('make me fishing game', [], false);
    expect(r).toMatchObject({ description: 'make me fishing game', answers: [], mustDecide: false });
    expect(r.capabilities).toBe(capabilitySheet());
    expect(r.capabilities).toContain('spawner');
    expect(r.capabilities).toContain('bg-underwater');
    expect(r.capabilities).toContain('varChanged');
    const b = buildRequest('make me fishing game', [{ id: 'mood', question: 'How?', optionId: 'cosy', answer: 'Calm and cosy' }], null);
    expect(b.answers[0].answer).toBe('Calm and cosy');
    expect(b.previous).toBeUndefined();
    const plan = offlinePlan({ genre: 'fishing', mood: 'cosy', goal: 'timed', kid: false });
    const repair = buildRequest('x', [], null, { plan, problems: ['Rule "A": nothing called "B"'] });
    expect(repair.previous?.problems).toHaveLength(1);
  });

  it('parses clarify and plan responses defensively', () => {
    const c = parseClarify({ ready: false, understood: 'A fishing game', questions: [{ id: 'q1', question: 'Q?', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], recommended: 'zzz' }], outline: null });
    expect(c.questions[0].recommended).toBe('a');
    expect(c.from).toBe('claude');
    expect(parseClarify({ ready: true, questions: [] }).ready).toBe(true);
    expect(() => parsePlanResponse({})).toThrow();
    expect(parsePlanResponse({ plan: offlinePlan({ genre: 'quiz', mood: 'cute', goal: 'endless', kid: false }) }).title).toBe('Brain Blitz');
  });
});
