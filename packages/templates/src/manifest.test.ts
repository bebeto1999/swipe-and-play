import { INPUT_KINDS as SHARED_INPUT_KINDS, isInputKind } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { INPUT_KINDS, type TemplateManifest } from './manifest';
import { MANIFESTS, tapTiming } from './manifests/index';
import { describeIssues, validateManifest } from './validation';

const clone = (m: TemplateManifest): TemplateManifest => structuredClone(m);
const issuesOf = (input: unknown) => {
  const v = validateManifest(input);
  return v.ok ? [] : v.issues;
};

describe('template manifests', () => {
  it('ships five valid first-party manifests with distinct ids (v1.2 step 2 appended quiz and story)', () => {
    expect(MANIFESTS.map((m) => m.id)).toEqual(['tap-timing', 'runner', 'flick', 'quiz', 'story']);
    for (const m of MANIFESTS) {
      const v = validateManifest(m);
      expect(v.ok, `${m.id}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
    }
  });

  it('only ever offers tap, hold, horizontal drag and tilt (no vertical swipe, by schema)', () => {
    expect(INPUT_KINDS).toEqual(['tap', 'hold', 'hdrag', 'tilt']);
    for (const bad of ['vswipe', 'swipe', 'vdrag', 'scroll']) {
      const m = clone(tapTiming);
      (m.inputs as string[]).push(bad);
      const issues = issuesOf(m);
      // v1.2 step 3: tap-timing lists tap and hold (its hold notes), so the third input is the bad one.
      expect(issues.map((i) => i.path), bad).toContain('inputs[2]');
      expect(issues[0]?.message, bad).toMatch(/vertical swipe and vertical drag are the feed's/);
    }
  });

  it('takes its list of inputs from the shared input rule (one source of truth)', () => {
    expect(INPUT_KINDS).toBe(SHARED_INPUT_KINDS);
    expect([...MANIFESTS.flatMap((m) => m.inputs)].every(isInputKind)).toBe(true);
  });

  it('names the duplicate when two slots share an id', () => {
    const m = clone(tapTiming);
    m.assetSlots[1] = { ...m.assetSlots[1]!, id: 'hero' };
    const issues = issuesOf(m);
    expect(issues).toEqual([{ path: 'assetSlots[1].id', message: 'duplicate id "hero"' }]);
  });

  it('keeps number defaults inside the range and on the step grid', () => {
    const m = clone(tapTiming);
    const bpm = m.params[0];
    if (bpm?.type !== 'number') throw new Error('expected bpm first');
    bpm.default = 1000;
    expect(issuesOf(m)).toEqual([{ path: 'params[0].default', message: 'default must be between 60 and 180' }]);
    bpm.default = 102;
    expect(issuesOf(m)[0]).toMatchObject({ path: 'params[0].default', message: expect.stringMatching(/step/) });
  });

  it('keeps choice defaults among the choices', () => {
    const m = clone(tapTiming);
    const beat = m.params[4];
    if (beat?.type !== 'choice') throw new Error('expected beat fifth');
    beat.default = 'waltz';
    expect(issuesOf(m)).toEqual([{ path: 'params[4].default', message: 'default is not one of the choices' }]);
  });

  it('rejects unknown fields, so typos never pass silently', () => {
    const issues = issuesOf({ ...tapTiming, colour: 'pink' });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => i.message).join(' ')).toMatch(/colour/);
  });

  it('accepts a minimal manifest', () => {
    const v = validateManifest({
      id: 'blank',
      name: 'Blank',
      version: '0.1.0',
      description: 'Nothing but a tap.',
      category: 'timing',
      inputs: ['tap'],
      assetSlots: [],
      textSlots: [],
      params: [],
      levelPatterns: [{ id: 'one', label: 'One', seconds: 10 }],
      levels: { min: 1, max: 1 },
    });
    expect(v.ok).toBe(true);
  });

  it('declares a category from the vocabulary (step 20): required, never free text', () => {
    expect(MANIFESTS.map((m) => [m.id, m.category])).toEqual([
      ['tap-timing', 'timing'],
      ['runner', 'runner'],
      ['flick', 'physics'],
      ['quiz', 'quiz'],
      ['story', 'story'],
    ]);
    const { category: _category, ...uncategorised } = tapTiming;
    expect(issuesOf(uncategorised).map((i) => i.path)).toEqual(['category']);
    const puzzle = issuesOf({ ...tapTiming, category: 'puzzle' });
    expect(puzzle).toEqual([{ path: 'category', message: '"puzzle" is not a category (timing, runner, physics, quiz, story)' }]);
  });
});
