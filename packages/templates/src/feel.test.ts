import { describe, expect, it } from 'vitest';
import { FEEL_CUSTOM, feelLabel, feelLabelIssues, feelOf, feelParams, feelValue } from './feel';
import type { TemplateManifest } from './manifest';
import { MANIFESTS, flick, quiz, runner, story, tapTiming } from './manifests/index';
import { templateShape } from './editor';
import { validateManifest } from './validation';

const clone = (m: TemplateManifest): TemplateManifest => structuredClone(m);
const speedOf = (m: TemplateManifest) => {
  const param = m.params.find((p) => p.id === 'speed');
  if (param?.type !== 'number') throw new Error('no speed');
  return param;
};

describe('feel words (v1.2 step 5)', () => {
  it('every manifest carries them where a creator feels the number, and they validate', () => {
    for (const m of MANIFESTS) expect(validateManifest(m).ok, m.id).toBe(true);
    const words = (m: TemplateManifest) => Object.fromEntries(feelParams(m).map((p) => [p.id, (feelOf(p) ?? []).map((f) => `${f.label} ${f.value}`)]));
    expect(words(runner)).toEqual({ speed: ['Chill 4.5', 'Normal 6', 'Hectic 9'], gravity: ['Floaty 0.7', 'Normal 1', 'Heavy 1.5'] });
    expect(words(tapTiming)).toEqual({ bpm: ['Chill 80', 'Normal 100', 'Hectic 140'], 'hit-window': ['Strict 80', 'Normal 120', 'Kind 180'] });
    expect(words(flick)).toEqual({ friction: ['Slippery 0.02', 'Normal 0.05', 'Sticky 0.12'], power: ['Gentle 2', 'Normal 3', 'Wild 4.5'], walls: ['Open 0', 'Normal 2', 'Packed 5'] });
    expect(words(quiz)).toEqual({ timer: ['Hectic 6', 'Normal 12', 'Chill 20'] });
    expect(words(story)).toEqual({ timer: ['No rush 0', 'Hectic 5', 'Normal 15', 'Chill 20'] });
  });

  it('each default reads Normal, so a new draft shows a word, not Custom', () => {
    for (const m of MANIFESTS) for (const p of feelParams(m)) expect(feelLabel(p, p.type === 'number' ? p.default : 0), `${m.id}.${p.id}`).toBe('Normal');
  });

  it('refuses a word outside the range or off the grid, values out of order or twice, a word twice, and Custom', () => {
    const base = { min: 3, max: 12, step: 0.5 };
    expect(feelLabelIssues({ ...base, feel: [{ label: 'Chill', value: 4.5 }, { label: 'Hectic', value: 9 }] })).toEqual([]);
    expect(feelLabelIssues({ ...base, feel: [{ label: 'Slow', value: 2 }, { label: 'Fast', value: 9 }] })[0]?.message).toMatch(/between 3 and 12/);
    expect(feelLabelIssues({ ...base, feel: [{ label: 'Slow', value: 4.2 }, { label: 'Fast', value: 9 }] })[0]?.message).toMatch(/step grid/);
    expect(feelLabelIssues({ ...base, feel: [{ label: 'Fast', value: 9 }, { label: 'Slow', value: 4 }] })[0]).toMatchObject({ at: [1, 'value'], message: expect.stringMatching(/ascending/) });
    expect(feelLabelIssues({ ...base, feel: [{ label: 'Same', value: 6 }, { label: 'Other', value: 6 }] })[0]?.message).toMatch(/ascending/);
    expect(feelLabelIssues({ ...base, feel: [{ label: 'Fast', value: 4 }, { label: 'fast', value: 9 }] })[0]).toMatchObject({ at: [1, 'label'], message: expect.stringMatching(/twice/) });
    expect(feelLabelIssues({ ...base, feel: [{ label: 'custom', value: 4 }, { label: 'Fast', value: 9 }] })[0]?.message).toMatch(/Custom/);
  });

  it('the manifest schema says where: params[i].feel[j]', () => {
    const m = clone(runner);
    speedOf(m).feel = [{ label: 'Chill', value: 2 }, { label: 'Hectic', value: 9 }];
    const checked = validateManifest(m);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.issues.map((i) => i.path)).toContain('params[0].feel[0].value');
    const one = clone(runner);
    speedOf(one).feel = [{ label: 'Only', value: 6 }];
    expect(validateManifest(one).ok).toBe(false);
    const five = clone(runner);
    speedOf(five).feel = [3, 4, 5, 6, 7].map((value) => ({ label: `W${value}`, value }));
    expect(validateManifest(five).ok).toBe(false);
  });

  it('maps a value to its word, anything else to Custom; a word back to its value', () => {
    const speed = speedOf(runner);
    expect(feelLabel(speed, 4.5)).toBe('Chill');
    expect(feelLabel(speed, 9)).toBe('Hectic');
    expect(feelLabel(speed, 9 + 1e-12)).toBe('Hectic');
    expect(feelLabel(speed, 9.5)).toBe(FEEL_CUSTOM);
    expect(feelLabel(speed, 'fast')).toBe(FEEL_CUSTOM);
    expect(feelValue(speed, 'Hectic')).toBe(9);
    expect(feelValue(speed, 'Nope')).toBeNull();
    const coins = runner.params.find((p) => p.id === 'coins');
    expect(coins && feelLabel(coins, true)).toBeNull();
    expect(feelParams(runner).map((p) => p.id)).toEqual(['speed', 'gravity']);
  });

  it('changes nothing the server checks: the shape has no feel', () => {
    expect(JSON.stringify(templateShape(runner))).not.toMatch(/feel|Chill/);
  });
});
