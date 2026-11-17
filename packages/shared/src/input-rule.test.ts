import { describe, expect, it } from 'vitest';
import { FORBIDDEN_INPUTS, INPUT_KINDS, INPUT_LABELS, INPUT_RULE, isForbiddenInput, isInputKind } from './input-rule';

describe('the input rule', () => {
  it('allows tap, hold, horizontal drag and tilt, and nothing vertical', () => {
    expect(INPUT_KINDS).toEqual(['tap', 'hold', 'hdrag', 'tilt']);
    expect(FORBIDDEN_INPUTS).toEqual(['vswipe', 'vdrag']);
    for (const kind of FORBIDDEN_INPUTS) expect(INPUT_KINDS as ReadonlyArray<string>).not.toContain(kind);
  });

  it('tells allowed from forbidden from unknown', () => {
    for (const kind of INPUT_KINDS) {
      expect(isInputKind(kind)).toBe(true);
      expect(isForbiddenInput(kind)).toBe(false);
    }
    for (const kind of FORBIDDEN_INPUTS) {
      expect(isInputKind(kind)).toBe(false);
      expect(isForbiddenInput(kind)).toBe(true);
    }
    for (const other of ['swipe', 'scroll', '', 3, null, undefined]) {
      expect(isInputKind(other)).toBe(false);
      expect(isForbiddenInput(other)).toBe(false);
    }
  });

  it('labels every kind and states the rule in one paragraph that names them all', () => {
    for (const kind of [...INPUT_KINDS, ...FORBIDDEN_INPUTS]) expect(INPUT_LABELS[kind].length).toBeGreaterThan(0);
    expect(INPUT_RULE).not.toContain('\n');
    for (const kind of [...INPUT_KINDS, ...FORBIDDEN_INPUTS]) expect(INPUT_RULE).toContain(INPUT_LABELS[kind]);
    expect(INPUT_RULE).toMatch(/feed/);
    expect(INPUT_RULE).toMatch(/handle mode/);
  });
});
