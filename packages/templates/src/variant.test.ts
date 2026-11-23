import { variantKey } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { EDITOR_SECTION_TITLES, editorForm, paramHint, templateShape, validateCreatorGame } from './editor';
import type { Game } from './game';
import { validateGame } from './game';
import type { TemplateManifest } from './manifest';
import { MANIFESTS, flick, quiz, runner, tapTiming } from './manifests/index';
import { randomGame } from './random';
import { describeIssues, validateManifest } from './validation';
import { gameVariantKey, variantOf, variantParams, variantWord } from './variant';

// v1.2 step 3 (`crvarnt`): template variants as manifest knobs.
const clone = (m: TemplateManifest): TemplateManifest => structuredClone(m);
const runnerGame = (params: Record<string, string | number | boolean>): Game => ({
  id: 'my-run',
  template: 'runner',
  version: '1.1.0',
  title: 'My run',
  creator: 'ada',
  source: 'engine',
  tags: ['quick-reflex'],
  length: 'short',
  assets: { runner: '/library/runner/runner/neon.svg', obstacle: '/library/runner/obstacle/neon.svg', jump: '/library/runner/jump/chip.wav', crash: '/library/runner/crash/chip.wav' },
  params,
  texts: { title: 'My run' },
  levels: [{ pattern: 'flat', seed: 1 }],
});

describe('variants in the manifests', () => {
  it('each action template lists its variants: choices and switches with a default (the old game)', () => {
    expect(runner.variants).toEqual(['move', 'obstacles', 'powerup']);
    expect(tapTiming.variants).toEqual(['lanes', 'holds']);
    expect(flick.variants).toEqual(['moving', 'wind']);
    expect(quiz.variants).toBeUndefined();
    const defaults = Object.fromEntries(MANIFESTS.flatMap((m) => variantParams(m).map((p) => [`${m.id}.${p.id}`, p.default])));
    expect(defaults).toEqual({
      'tap-timing.lanes': 'one',
      'tap-timing.holds': false,
      'runner.move': 'jump',
      'runner.obstacles': 'crates',
      'runner.powerup': 'none',
      'flick.moving': false,
      'flick.wind': false,
    });
    expect(runner.params.find((p) => p.id === 'move')).toMatchObject({ type: 'choice', choices: [{ id: 'jump' }, { id: 'duck' }, { id: 'double-jump' }] });
    expect(runner.params.find((p) => p.id === 'powerup')).toMatchObject({ type: 'choice', choices: [{ id: 'none' }, { id: 'shield' }, { id: 'magnet' }, { id: 'slow' }] });
    expect(tapTiming.params.find((p) => p.id === 'lanes')).toMatchObject({ type: 'choice', choices: [{ id: 'one' }, { id: 'two' }, { id: 'three' }] });
    // Tap-timing's hold notes need the hold input; nothing vertical is ever listed.
    expect(tapTiming.inputs).toEqual(['tap', 'hold']);
  });

  it('the old params keep their names and places: the variants are appended', () => {
    expect(runner.params.slice(0, 4).map((p) => p.id)).toEqual(['speed', 'gravity', 'coins', 'theme']);
    expect(tapTiming.params.slice(0, 5).map((p) => p.id)).toEqual(['bpm', 'hit-window', 'lives', 'mirror', 'beat']);
    expect(flick.params.slice(0, 5).map((p) => p.id)).toEqual(['friction', 'power', 'walls', 'tilt-assist', 'table']);
  });

  it('the schema refuses a variant that is no param, a number param, or one listed twice', () => {
    const issues = (m: TemplateManifest) => {
      const v = validateManifest(m);
      return v.ok ? [] : v.issues;
    };
    const unknown = clone(runner);
    unknown.variants = ['move', 'fly'];
    expect(issues(unknown)).toEqual([{ path: 'variants[1]', message: '"fly" is not a param of this template' }]);
    const number = clone(runner);
    number.variants = ['speed'];
    expect(issues(number)[0]?.message).toMatch(/a variant is a choice or a switch/);
    const twice = clone(runner);
    twice.variants = ['move', 'move'];
    expect(issues(twice)).toEqual([{ path: 'variants[1].id', message: 'duplicate id "move"' }]);
    for (const m of MANIFESTS) {
      const v = validateManifest(m);
      expect(v.ok, `${m.id}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
    }
  });
});

describe('a game variant (variantOf) and the diversity key', () => {
  it('is empty on the defaults, missing or given, and names what is off them in the manifest order', () => {
    expect(variantOf(runner, {})).toBe('');
    expect(variantOf(runner, { move: 'jump', obstacles: 'crates', powerup: 'none', speed: 9 })).toBe('');
    expect(variantOf(runner, { powerup: 'shield', move: 'double-jump' })).toBe('double-jump+shield');
    expect(variantOf(runner, { move: 'duck', obstacles: 'towers', powerup: 'magnet' })).toBe('duck+towers+magnet');
    expect(variantOf(tapTiming, { lanes: 'three', holds: true })).toBe('three+holds');
    expect(variantOf(tapTiming, { holds: false, lanes: 'two' })).toBe('two');
    expect(variantOf(flick, { moving: true, wind: true })).toBe('moving+wind');
    expect(variantOf(quiz, { timer: 5 })).toBe('');
    expect(variantWord({ id: 'holds', label: 'Hold notes', type: 'boolean', default: true }, false)).toBe('no-holds');
  });

  it('keys the feed: the template alone for an old game, template:variant for a variant', () => {
    expect(gameVariantKey(runner, { params: {} })).toBe('runner');
    expect(gameVariantKey(runner, { params: { move: 'duck' } })).toBe('runner:duck');
    expect(variantKey('tap-timing', variantOf(tapTiming, { lanes: 'two', holds: true }))).toBe('tap-timing:two+holds');
  });
});

describe('validation of the variant fields', () => {
  it('validateGame takes every value the manifest offers and fills the defaults', () => {
    const v = validateGame(runner, runnerGame({ move: 'double-jump', obstacles: 'rows', powerup: 'slow' }));
    expect(v.ok).toBe(true);
    const d = validateGame(runner, runnerGame({}));
    expect(d.ok && d.value.params).toMatchObject({ move: 'jump', obstacles: 'crates', powerup: 'none' });
  });

  it('refuses a bad value of each variant, in its field', () => {
    const paths = (m: TemplateManifest, game: Game) => {
      const v = validateGame(m, game);
      return v.ok ? [] : v.issues.map((i) => i.path);
    };
    expect(paths(runner, runnerGame({ move: 'fly' }))).toEqual(['params.move']);
    expect(paths(runner, runnerGame({ powerup: 'laser', obstacles: true }))).toEqual(['params.obstacles', 'params.powerup']);
    const tap = randomGame(tapTiming, 5, { overrides: { params: { lanes: 'four', holds: 'yes' } } });
    expect(paths(tapTiming, tap)).toEqual(['params.lanes', 'params.holds']);
    const fl = randomGame(flick, 5, { overrides: { params: { moving: 1, wind: 'strong' } } });
    expect(paths(flick, fl)).toEqual(['params.moving', 'params.wind']);
  });

  it('validateCreatorGame (the editor, the frame and the publish Function) takes a double-jump runner and refuses a made-up move', () => {
    expect(validateCreatorGame(runner, runnerGame({ move: 'double-jump', powerup: 'shield' })).ok).toBe(true);
    const bad = validateCreatorGame(runner, runnerGame({ move: 'teleport' }));
    expect(bad.ok ? [] : bad.issues.map((i) => i.path)).toEqual(['params.move']);
  });
});

describe('randomGame and the editor pick the variants up from the manifest', () => {
  it('randomGame draws every value of every variant over a few hundred seeds, and leaves them out sometimes', () => {
    for (const m of MANIFESTS) {
      for (const p of variantParams(m)) {
        const seen = new Set<string>();
        let missing = 0;
        for (let seed = 1; seed <= 300; seed += 1) {
          const value = randomGame(m, seed).params[p.id];
          if (value === undefined) missing += 1;
          else seen.add(String(value));
        }
        const all = p.type === 'boolean' ? ['false', 'true'] : p.choices.map((c) => c.id);
        expect([...seen].sort(), `${m.id}.${p.id}`).toEqual([...all].sort());
        expect(missing, `${m.id}.${p.id}`).toBeGreaterThan(0);
      }
    }
    // Every random game is valid.
    for (let seed = 1; seed <= 60; seed += 1) for (const m of MANIFESTS) expect(validateGame(m, randomGame(m, seed)).ok).toBe(true);
  });

  it('randomGame leaves given params alone (the harness and the catalog get exactly what they pass)', () => {
    const g = randomGame(runner, 9, { overrides: { params: { speed: 6 } } });
    expect(g.params).toEqual({ speed: 6 });
  });

  it('the editor shows the variants first under "How it plays", chips for choices and switches for the rest, each with its hint', () => {
    expect(EDITOR_SECTION_TITLES.play).toBe('How it plays');
    const form = editorForm(runner);
    const play = form.sections.find((s) => s.id === 'play');
    expect(form.sections.map((s) => s.id).slice(0, 2)).toEqual(['about', 'play']);
    expect(play?.fields.map((f) => (f.kind === 'param' ? [f.id, f.control] : null))).toEqual([
      ['move', 'choice'],
      ['obstacles', 'choice'],
      ['powerup', 'choice'],
    ]);
    const tap = editorForm(tapTiming).sections.find((s) => s.id === 'play');
    expect(tap?.fields.map((f) => (f.kind === 'param' ? [f.id, f.control] : null))).toEqual([
      ['lanes', 'choice'],
      ['holds', 'switch'],
    ]);
    const fl = editorForm(flick).sections.find((s) => s.id === 'play');
    expect(fl?.fields.map((f) => (f.kind === 'param' ? [f.id, f.control] : null))).toEqual([
      ['moving', 'switch'],
      ['wind', 'switch'],
    ]);
    expect(editorForm(quiz).sections.some((s) => s.id === 'play')).toBe(false);
    const move = runner.params.find((p) => p.id === 'move');
    if (!move) throw new Error('move');
    expect(paramHint(move, 'duck')).toBe('Tap the top half to jump, the lower half to duck under bars.');
    const holds = tapTiming.params.find((p) => p.id === 'holds');
    if (!holds) throw new Error('holds');
    expect(paramHint(holds, true)).toMatch(/keep holding/);
    const speed = runner.params.find((p) => p.id === 'speed');
    if (!speed) throw new Error('speed');
    expect(paramHint(speed, 6)).toBeNull();
  });

  it('templateShape carries the variants with their defaults for the server (private.game_variant)', () => {
    expect(templateShape(tapTiming).variants).toEqual([
      { id: 'lanes', default: 'one' },
      { id: 'holds', default: false },
    ]);
    expect(templateShape(flick).variants).toEqual([
      { id: 'moving', default: false },
      { id: 'wind', default: false },
    ]);
    expect(templateShape(quiz).variants).toBeUndefined();
    expect(templateShape(runner).params.move).toEqual({ type: 'choice', choices: ['jump', 'duck', 'double-jump'] });
  });
});
