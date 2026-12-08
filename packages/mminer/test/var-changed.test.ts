/** "A variable changes" trigger and the small engine fixes from the game-update round. */
import { describe, expect, it } from 'vitest';
import { RuleEngine, type RuleHost } from '../src/runtime/rules';
import { barPercent } from '../src/runtime/overlays';
import type { Rule } from '../src/core/schema';

describe('varChanged trigger', () => {
  it('fires once per change, not at scene start, and respects checks', () => {
    const vars = new Map<string, number | string | boolean>([['hp', 10], ['armed', true]]);
    const fired: string[] = [];
    const host: RuleHost = {
      time: 0, find: () => null, matchActor: () => false, getVar: (n) => vars.get(n),
      runActions: (_a, _c, r) => { fired.push(r.id); }, log: () => {},
    };
    const rule: Rule = { id: 'r1', name: 'hp changes', on: true, when: [{ type: 'varChanged', params: { name: 'hp' } }, { type: 'varCompare', params: { name: 'armed', op: 'eq', value: true } }], then: [] } as unknown as Rule;
    const eng = new RuleEngine(host, [rule]);
    eng.start(); eng.update();
    expect(fired).toEqual([]);
    vars.set('hp', 9); eng.update(); eng.update();
    expect(fired).toEqual(['r1']);
    vars.set('armed', false); vars.set('hp', 8); eng.update();
    expect(fired).toEqual(['r1']);
  });
});

describe('bar with an empty range', () => {
  it('shows empty at 0 of 0 and full only past it', () => {
    const vars: Record<string, number> = { got: 0, total: 0 };
    expect(barPercent({ bind: 'got', maxVar: 'total' }, (n) => vars[n])).toBe(0);
    vars.got = 1;
    expect(barPercent({ bind: 'got', maxVar: 'total' }, (n) => vars[n])).toBe(100);
  });
});
