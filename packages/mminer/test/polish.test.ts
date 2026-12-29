/**
 * The polish touches (src/library/polish.ts): what the report sees, what each touch adds, that the added
 * rules load and run as meant (the rule engine itself plays the ramp and the game-over beat), that the
 * report never changes a project, that adding twice adds nothing, and that a polished game still passes
 * the feed's check against an engine the game origin already hosts (no new runtime needed).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { clone, newBehaviour, newObject, newProject, newScene, newScreen, newVariable } from '../src/core/defaults';
import type { Action, Project, Rule, Scene } from '../src/core/schema';
import { EXAMPLES } from '../src/examples';
import { loadProblems } from '../src/export/checks';
import { usedAssetIds } from '../src/export/assets';
import { verifySapBuild } from '../src/export/sap-verify';
import { assembleSapFiles, projectForFeed, sapChecks } from '../src/export/swipeandplay';
import {
  addMissingPolish, addPolish, isPolishRule, livesVarOf, playSceneOf, polishReport,
  POLISH_RAMP, POLISH_RAMP_VAR, POLISH_SPOT_TAG, type PolishId, type PolishState,
} from '../src/library/polish';
import { RuleEngine, type RuleHost } from '../src/runtime/rules';
import { projectProblems } from './helpers/project-check';
import { mediaFile } from './helpers/paths';

const states = (p: Project) => Object.fromEntries(polishReport(p).map((s) => [s.id, s.state])) as Record<PolishId, PolishState>;
const rule = (id: string, name: string, when: Rule['when'], then: Action[]): Rule => ({ id, name, on: true, when, then });
const a = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });
const types = (r: Rule) => r.then.map((x) => x.type);

/** A small beginner's game: tap the coins, dodge the rocks, three lives, a results scene. Nothing juicy. */
function plainGame(): { p: Project; play: Scene } {
  const p = newProject('Coin Tap', '2d');
  const play = p.scenes[0];
  play.name = 'Play';
  const results = newScene('Results', '2d');
  p.scenes.push(results);
  p.variables.push(newVariable('score', 0), newVariable('lives', 3));
  const player = newObject('sprite', 'Player', [0, -4, 0]);
  player.tags = ['player'];
  const coin = newObject('sprite', 'Coin', [0, -20, 0]);
  coin.tags = ['coin']; coin.visible = false;
  const rock = newObject('sprite', 'Rock', [0, -20, 0]);
  rock.tags = ['rock']; rock.visible = false;
  const coins = newObject('marker', 'Coin cloud', [0, 7, 0]);
  coins.behaviours.push(newBehaviour('builtin', 'spawner', 'Spawner', { template: 'Coin', every: 1, vy: -3 }));
  const rocks = newObject('marker', 'Rock cloud', [0, 7, 0]);
  rocks.behaviours.push(newBehaviour('builtin', 'spawner', 'Spawner', { template: 'Rock', every: 2, vy: -4 }));
  play.objects.push(player, coin, rock, coins, rocks);
  play.rules.push(
    rule('r1', 'Tap a coin', [{ type: 'tap', params: { target: 'tag:coin' } }], [a('addVar', { name: 'score', value: 1 }), a('destroy', { target: '$tapped' })]),
    rule('r2', 'Hit by a rock', [{ type: 'enter', params: { a: 'Player', b: 'tag:rock' } }], [a('addVar', { name: 'lives', value: -1 }), a('destroy', { target: '$b' })]),
    rule('r3', 'Out of lives', [{ type: 'varChanged', params: { name: 'lives' } }, { type: 'varCompare', params: { name: 'lives', op: 'lte', value: 0 } }], [a('goToScene', { scene: 'Results' })]),
    rule('r4', 'Points for time', [{ type: 'every', params: { seconds: 1 } }], [a('addVar', { name: 'score', value: 1 })]),
  );
  return { p, play };
}

describe('the polish report', () => {
  it('reads a new empty game: only the soft start applies', () => {
    const p = newProject('Empty', '2d');
    expect(states(p)).toEqual({ tapSound: 'na', scoreFx: 'na', hitFx: 'na', hitShake: 'na', smoothStart: 'missing', smoothOver: 'na', ramp: 'na' });
    expect(polishReport(p).every((s) => s.detail.length > 0)).toBe(true);
  });

  it('reads a plain game: every touch is missing, each with the places it would change', () => {
    const { p } = plainGame();
    const report = polishReport(p);
    expect(Object.fromEntries(report.map((s) => [s.id, [s.state, s.places]]))).toEqual({
      tapSound: ['missing', 1], scoreFx: ['missing', 1], hitFx: ['missing', 1], hitShake: ['missing', 1],
      smoothStart: ['missing', 1], smoothOver: ['missing', 1], ramp: ['missing', 1],
    });
    expect(livesVarOf(p)).toBe('lives');
    expect(playSceneOf(p)?.name).toBe('Play');
  });

  it('never changes the project it reads', () => {
    for (const e of EXAMPLES) {
      const p = e.make();
      const before = JSON.stringify(p);
      polishReport(p);
      expect(JSON.stringify(p), e.id).toBe(before);
    }
  });

  it('takes a life lost to a clock or to the beat for no hit', () => {
    for (const when of [{ type: 'every', params: { seconds: 1 } }, { type: 'beat', params: { every: 4 } }] as Rule['when']) {
      const { p, play } = plainGame();
      play.rules.find((r) => r.id === 'r2')!.when = [when];
      expect([states(p).hitFx, states(p).hitShake], when.type).toEqual(['na', 'na']);
    }
  });

  it('counts what builtins and scripts already do: tap-to-jump sounds, collectibles, health, later waves', () => {
    const { p, play } = plainGame();
    play.rules = play.rules.filter((r) => r.id === 'r3');
    const player = play.objects.find((o) => o.name === 'Player')!;
    player.behaviours.push(newBehaviour('builtin', 'tapJump', 'Tap to jump', {}), newBehaviour('builtin', 'health', 'Health', { variable: 'lives', shake: 0.15 }));
    play.objects.find((o) => o.name === 'Coin')!.behaviours.push(newBehaviour('builtin', 'collectible', 'Collectible', { variable: 'score' }));
    play.objects.find((o) => o.name === 'Rock cloud')!.behaviours[0].settings.delay = 12;
    const s = states(p);
    expect([s.tapSound, s.scoreFx, s.hitFx, s.hitShake, s.ramp]).toEqual(['has', 'has', 'has', 'has', 'has']);
  });
});

describe('adding the touches', () => {
  it('adds each missing touch where it belongs, and the game still loads', () => {
    const { p, play } = plainGame();
    const added = addMissingPolish(p);
    // The tap rule scores, so the score sparkle gives it its sound and the tap sound has nothing left to add.
    expect(added).toEqual(['scoreFx', 'hitFx', 'hitShake', 'smoothStart', 'smoothOver', 'ramp']);
    expect(states(p)).toEqual({ tapSound: 'has', scoreFx: 'has', hitFx: 'has', hitShake: 'has', smoothStart: 'has', smoothOver: 'has', ramp: 'has' });
    expect(loadProblems(p)).toEqual([]);
    expect(projectProblems(p)).toEqual([]);

    const tap = play.rules.find((r) => r.id === 'r1')!;
    expect(types(tap)).toEqual(['playSound', 'burst', 'popText', 'addVar', 'destroy']);
    expect(tap.then[1].params.at).toBe('$tapped');
    expect(tap.then[2].params.text).toBe('+1');
    const hit = play.rules.find((r) => r.id === 'r2')!;
    expect(types(hit)).toEqual(['shake', 'playSound', 'flash', 'vibrate', 'addVar', 'destroy']);
    expect(hit.then[0].params).toEqual({ strength: 0.12, seconds: 0.2 });
    // The clock's points stay quiet: only an action earns sparkles.
    expect(types(play.rules.find((r) => r.id === 'r4')!)).toEqual(['addVar']);

    const over = play.rules.find((r) => r.id === 'r3')!;
    expect(types(over)).toEqual(['playSound', 'slowMotion', 'startTimer']);
    const then = play.rules.find((r) => isPolishRule(r) && r.when[0].type === 'timerDone')!;
    expect(then.when[0].params.name).toBe(over.then[2].params.name);
    expect(then.then).toEqual([a('goToScene', { scene: 'Results' })]);
    expect(then.group).toBe('polish');

    // The soft start and its spot: a marker riding on the camera, on the 2D plane.
    const spot = play.objects.find((o) => o.marker?.tag === POLISH_SPOT_TAG)!;
    const cam = play.objects.find((o) => o.camera?.main)!;
    expect(spot.parent).toBe(cam.id);
    expect(spot.position[2] + cam.position[2]).toBe(0);
    expect(play.transition).toBe('fade');
    expect(play.rules.some((r) => isPolishRule(r) && r.when[0].type === 'sceneStart' && r.then.some((x) => x.type === 'popText' && x.params.text === 'Go!'))).toBe(true);
    expect(p.variables.some((v) => v.name === POLISH_RAMP_VAR && v.saved === false)).toBe(true);
  });

  it('adds nothing the second time, and nothing to a touch the game has', () => {
    const { p } = plainGame();
    addMissingPolish(p);
    const once = JSON.stringify(p);
    expect(addMissingPolish(p)).toEqual([]);
    for (const t of polishReport(p)) expect(addPolish(p, t.id), t.id).toBe(0);
    expect(JSON.stringify(p)).toBe(once);
  });

  it('adds one touch alone when asked', () => {
    const { p, play } = plainGame();
    expect(addPolish(p, 'hitShake')).toBe(1);
    expect(states(p)).toMatchObject({ hitShake: 'has', hitFx: 'missing', scoreFx: 'missing', tapSound: 'missing' });
    expect(addPolish(p, 'tapSound')).toBe(1);
    expect(play.rules.find((r) => r.id === 'r1')!.then[0]).toEqual(a('playSound', { preset: 'pop', volume: 0.5 }));
    // The score sparkle then adds only what the tap rule still lacks: the sparkles, not a second sound.
    expect(addPolish(p, 'scoreFx')).toBe(1);
    expect(types(play.rules.find((r) => r.id === 'r1')!)).toEqual(['burst', 'popText', 'playSound', 'addVar', 'destroy']);
  });

  it('sparkles at the polish spot when the scoring tap has no place of its own', () => {
    const { p, play } = plainGame();
    play.rules[0].when = [{ type: 'tap', params: { target: '*' } }];
    addPolish(p, 'scoreFx');
    const fx = play.rules[0].then;
    expect(fx[1]).toMatchObject({ type: 'burst', params: { at: POLISH_SPOT_TAG, lift: 0 } });
    expect(projectProblems(p)).toEqual([]);
  });

  it('keeps an ending that names the thing touched where it is (no wait), with the beat before it', () => {
    const { p, play } = plainGame();
    play.rules.push(rule('r5', 'Touch the flag', [{ type: 'enter', params: { a: 'Player', b: 'tag:rock' } }], [a('playSound', { preset: 'cheer' }), a('destroy', { target: '$b' }), a('endRun', {})]));
    addPolish(p, 'smoothOver');
    const r5 = play.rules.find((r) => r.id === 'r5')!;
    // Its own cheer stays the only sound; the end waits for the beat on a timer.
    expect(types(r5)).toEqual(['playSound', 'destroy', 'slowMotion', 'startTimer']);
    const { p: q, play: qPlay } = plainGame();
    qPlay.rules.push(rule('r6', 'Pop and end', [{ type: 'tap', params: { target: 'tag:rock' } }], [a('endRun', {}), a('destroy', { target: '$tapped' })]));
    addPolish(q, 'smoothOver');
    expect(types(qPlay.rules.find((r) => r.id === 'r6')!)).toEqual(['playSound', 'slowMotion', 'endRun', 'destroy']);
  });

  it('works in 3D: the spot sits in front of the camera', () => {
    const p = newProject('Cube', '3d');
    addMissingPolish(p);
    const scene = p.scenes[0];
    const spot = scene.objects.find((o) => o.marker?.tag === POLISH_SPOT_TAG)!;
    expect(spot.position).toEqual([0, 0.6, -6]);
    expect(loadProblems(p)).toEqual([]);
  });
});

/** A host for the rule engine that keeps variables and records the actions it does not model. */
function ruleHost() {
  const vars = new Map<string, number | string | boolean>();
  const done: Action[] = [];
  const host: RuleHost & { time: number } = {
    time: 0,
    find: () => null,
    matchActor: () => false,
    getVar: (n) => vars.get(n),
    runActions(actions) {
      for (const x of actions) {
        const name = String(x.params.name ?? '');
        if (x.type === 'setVar') vars.set(name, x.params.value);
        else if (x.type === 'addVar') vars.set(name, Number(vars.get(name) ?? 0) + Number(x.params.value ?? 1));
        else done.push(x);
      }
    },
    log() {},
  };
  return { host, vars, done };
}

describe('the added rules, played by the rule engine', () => {
  it('ramps six times in the first 30 seconds, then holds', () => {
    const { p, play } = plainGame();
    addPolish(p, 'ramp');
    const { host, vars, done } = ruleHost();
    for (const v of p.variables) vars.set(v.name, v.value);
    const engine = new RuleEngine(host, play.rules.filter(isPolishRule));
    engine.start();
    const steps = (until: number) => { for (; host.time <= until; host.time = Math.round((host.time + 0.1) * 10) / 10) engine.update(); };
    steps(29.9);
    expect(vars.get(POLISH_RAMP_VAR)).toBe(5);
    steps(31);
    expect(vars.get(POLISH_RAMP_VAR)).toBe(POLISH_RAMP.steps);
    steps(90);
    expect(vars.get(POLISH_RAMP_VAR)).toBe(POLISH_RAMP.steps);
    const scaled = done.filter((x) => x.type === 'setSpeedScale');
    const spawners = play.objects.filter((o) => o.behaviours.some((b) => b.ref === 'spawner')).map((o) => o.id);
    expect(scaled).toHaveLength(POLISH_RAMP.steps * spawners.length);
    expect(new Set(scaled.map((x) => x.params.target))).toEqual(new Set(spawners));
    expect(POLISH_RAMP.factor ** POLISH_RAMP.steps).toBeLessThan(1.4);
  });

  it('plays the game-over beat, then ends when its timer is done', () => {
    const { p, play } = plainGame();
    addPolish(p, 'smoothOver');
    const { host, vars, done } = ruleHost();
    vars.set('lives', 1);
    const engine = new RuleEngine(host, play.rules);
    engine.start();
    vars.set('lives', 0);
    engine.update();
    expect(done.map((x) => x.type)).toEqual(['playSound', 'slowMotion', 'startTimer']);
    const timer = String(done[2].params.name);
    engine.event('timerDone', { timer });
    expect(done.map((x) => x.type)).toEqual(['playSound', 'slowMotion', 'startTimer', 'goToScene']);
    // A life won back during the beat saves the run: the end checks lives again.
    done.length = 0;
    vars.set('lives', 1);
    engine.update();
    vars.set('lives', 0);
    engine.update();
    vars.set('lives', 1);
    engine.event('timerDone', { timer });
    expect(done.map((x) => x.type)).toEqual(['playSound', 'slowMotion', 'startTimer']);
  });
});

describe('the examples (the feed\'s house games) stay as they are', () => {
  it('polish only a copy: the example itself is untouched, and its polished copy still loads', () => {
    for (const e of EXAMPLES) {
      const p = e.make();
      const before = JSON.stringify(p);
      const copy = clone(p);
      const problemsBefore = new Set(projectProblems(copy));
      addMissingPolish(copy);
      expect(JSON.stringify(p), e.id).toBe(before);
      expect(projectProblems(copy).filter((x) => !problemsBefore.has(x)), e.id).toEqual([]);
      expect(sapChecks(copy).filter((c) => c.level === 'error'), e.id).toEqual([]);
      expect(addMissingPolish(copy), e.id).toEqual([]);
    }
  }, 120_000);
});

describe('a polished game in the feed', () => {
  const LIBRARY = new Set((JSON.parse(readFileSync(mediaFile('library/index.json'), 'utf8')) as { files: Array<{ sha256: string }> }).files.map((x) => x.sha256));
  const SDK = readFileSync(mediaFile('sdk/sap-sdk.js'), 'utf8');
  // The engine files the game origin hosts today: a polished game needs no new runtime.
  const HOSTED = ['/assets/mminer-runtime-44e11e55.js', '/assets/mminer-runtime-a3465215.js'];
  const shipped = (project: Project) => {
    const q = projectForFeed(project);
    const used = usedAssetIds(q);
    const out: Record<string, Uint8Array> = {};
    for (const x of q.assets) {
      const url = x.meta.url;
      if (used.has(x.id) && typeof url === 'string' && existsSync(mediaFile(url))) out[x.id] = new Uint8Array(readFileSync(mediaFile(url)));
    }
    return out;
  };

  it('passes the feed\'s check of a build, rebuilt byte for byte, on an engine already hosted', async () => {
    const games = [plainGame().p, ...EXAMPLES.slice(0, 6).map((e) => e.make())];
    for (const g of games) {
      addMissingPolish(g);
      const assets = shipped(g);
      const files = assembleSapFiles(g, { runtime: '', runtimeUrl: HOSTED[0], sdk: SDK, assets });
      const r = await verifySapBuild(files, { sdk: SDK, library: LIBRARY, runtimes: new Set(HOSTED) });
      expect(r.problems, g.name).toEqual([]);
      expect(r.ok).toBe(true);
    }
  }, 120_000);

  it('the screen text of a new empty game is the same before and after (only rules, a marker and the transition change)', () => {
    const p = newProject('Empty', '2d');
    p.screens.push(newScreen('HUD', 'hud'));
    const screens = JSON.stringify(p.screens);
    addMissingPolish(p);
    expect(JSON.stringify(p.screens)).toBe(screens);
  });
});
