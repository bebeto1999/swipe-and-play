import { describe, expect, it } from 'vitest';
import type { Action, Project, Rule, Screen } from '@sap/mminer/core/schema';
import { RuleEngine, applyVarAction, compareValues, describeAction, describeCondition, evalExpr, exprVariables, numOrVar, parseExpr, splitValues } from '@sap/mminer/runtime/rules';
import { OverlayLayer, barPercent, showWhenHolds } from '@sap/mminer/runtime/overlays';
import { codeOnly, compileScript, violatesPolicy } from '@sap/mminer/runtime/scripts';
import { ACTIONS, ACTION_TYPES, CHECK_TYPES, CONDITIONS, exprProblem, renameInExpr, renameVariableEverywhere, ruleProblems, variableUses } from '../src/studio/logic/catalog';
import { offlineRules } from '../src/ai/offline';

function engine(rules: Rule[], vars: Record<string, number | string | boolean>, random = () => 0.5) {
  const fired: string[] = [];
  let time = 0;
  const e = new RuleEngine({
    get time() { return time; },
    find: () => null,
    matchActor: () => false,
    getVar: (n) => vars[n],
    random,
    runActions: (_a, _c, r) => fired.push(r.name ?? r.id),
    log: () => undefined,
  }, rules);
  return { e, fired, tick: () => { time += 0.1; e.update(); } };
}

const vars = (init: Record<string, number | string | boolean>) => {
  const v = { ...init };
  return { v, get: (n: string) => v[n], set: (n: string, x: number | string | boolean) => { v[n] = x; } };
};
const run = (a: Action, s: ReturnType<typeof vars>, random?: () => number) => applyVarAction(a, s.get, s.set, random);

describe('rule conditions: variable vs variable, chance', () => {
  it('compares two variables with every operator', () => {
    for (const [op, want] of [['eq', false], ['ne', true], ['lt', false], ['lte', false], ['gt', true], ['gte', true]] as const) {
      const rule: Rule = { id: op, name: op, on: true, when: [{ type: 'sceneStart', params: {} }, { type: 'varVsVar', params: { name: 'progress', op, other: 'best' } }], then: [{ type: 'log', params: {} }] };
      const h = engine([rule], { progress: 12, best: 10 });
      h.e.start();
      expect(h.fired.length === 1, op).toBe(want);
    }
  });

  it('a state-only "progress is over best" rule fires when it becomes true; missing variables never match', () => {
    const v = { progress: 0, best: 5 } as Record<string, number>;
    const h = engine([{ id: 'r', name: 'newBest', on: true, when: [{ type: 'varVsVar', params: { name: 'progress', op: 'gt', other: 'best' } }], then: [] }], v);
    h.e.start(); h.tick();
    expect(h.fired).toEqual([]);
    v.progress = 6; h.tick(); h.tick();
    expect(h.fired).toEqual(['newBest']);
    const h2 = engine([{ id: 'r', name: 'x', on: true, when: [{ type: 'sceneStart', params: {} }, { type: 'varVsVar', params: { name: 'a', op: 'ne', other: 'nope' } }], then: [] }], { a: 1 });
    h2.e.start();
    expect(h2.fired).toEqual([]);
  });

  it('chance holds that share of the time', () => {
    let r = 0.2;
    const rule: Rule = { id: 'c', name: 'c', on: true, when: [{ type: 'sceneStart', params: {} }, { type: 'chance', params: { percent: 30 } }], then: [] };
    const h = engine([rule], {}, () => r);
    h.e.start();
    expect(h.fired).toEqual(['c']);
    r = 0.31;
    const h2 = engine([rule], {}, () => r);
    h2.e.start();
    expect(h2.fired).toEqual([]);
    // Real dice: roughly the asked share.
    let hits = 0;
    const real = engine([{ ...rule, when: [{ type: 'every', params: { seconds: 0.1 } }, { type: 'chance', params: { percent: 25 } }] }], {}, Math.random);
    real.e.start();
    for (let i = 0; i < 4000; i++) real.tick();
    hits = real.fired.length;
    expect(hits).toBeGreaterThan(800);
    expect(hits).toBeLessThan(1200);
  });

  it('compareValues keeps varCompare semantics', () => {
    expect(compareValues(3, 'eq', '3')).toBe(true);
    expect(compareValues('a', '!=', 'b')).toBe(true);
    expect(compareValues(2, '>=', 2)).toBe(true);
    expect(compareValues(2, 'bogus', 2)).toBe(false);
  });
});

describe('rule maths actions', () => {
  it('multiplies, also by a variable', () => {
    const s = vars({ score: 5, combo: 3 });
    run({ type: 'mulVar', params: { name: 'score', by: 2 } }, s);
    expect(s.v.score).toBe(10);
    run({ type: 'mulVar', params: { name: 'score', by: 'combo' } }, s);
    expect(s.v.score).toBe(30);
  });

  it('clamps between numbers or variables, and skips an empty side', () => {
    const s = vars({ hp: 140, maxHp: 100, low: 5 });
    run({ type: 'clampVar', params: { name: 'hp', min: 0, max: 'maxHp' } }, s);
    expect(s.v.hp).toBe(100);
    s.v.hp = -3;
    run({ type: 'clampVar', params: { name: 'hp', min: 'low', max: 'maxHp' } }, s);
    expect(s.v.hp).toBe(5);
    s.v.hp = 900;
    run({ type: 'clampVar', params: { name: 'hp', min: 0 } }, s);
    expect(s.v.hp).toBe(900);
  });

  it('random whole number includes both ends', () => {
    const s = vars({ roll: 0, top: 6 });
    run({ type: 'randomVar', params: { name: 'roll', min: 1, max: 'top' } }, s, () => 0);
    expect(s.v.roll).toBe(1);
    run({ type: 'randomVar', params: { name: 'roll', min: 1, max: 'top' } }, s, () => 0.9999);
    expect(s.v.roll).toBe(6);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) { run({ type: 'randomVar', params: { name: 'roll', min: 6, max: 1 } }, s); seen.add(s.v.roll as number); }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('works out sums without eval', () => {
    const get = (n: string) => ({ score: 7, bonus: 3, flag: true } as Record<string, number | boolean>)[n];
    expect(evalExpr('score * 2 + bonus', get)).toBe(17);
    expect(evalExpr('(score + bonus) × 2 ÷ 4', get)).toBe(5);
    expect(evalExpr('max(score, 10) - min(bonus, 1)', get)).toBe(9);
    expect(evalExpr('round(score / 3, 1)', get)).toBe(2.3);
    expect(evalExpr('-score + abs(-2) + floor(1.9) + ceil(0.1)', get)).toBe(-3);
    expect(evalExpr('flag + 1', get)).toBe(2);
    expect(evalExpr('score % 4', get)).toBe(3);
    expect(evalExpr('missing + 1', get)).toBeNaN();
    expect(evalExpr('alert(1)', get)).toBeNaN();
    expect(evalExpr('score; 1', get)).toBeNaN();
    expect(typeof parseExpr('constructor.constructor("x")')).toBe('string');
    expect(exprVariables('max(a, b) * c + 2')).toEqual(['a', 'b', 'c']);
    const s = vars({ total: 0, a: 4, b: 6 });
    run({ type: 'calcVar', params: { name: 'total', expr: 'a * b' } }, s);
    expect(s.v.total).toBe(24);
    run({ type: 'calcVar', params: { name: 'total', expr: 'a / 0' } }, s);
    expect(s.v.total).toBe(24); // not finite: left alone
    run({ type: 'calcVar', params: { name: 'total', expr: 'a +' } }, s);
    expect(s.v.total).toBe(24);
  });

  it('picks one of the listed values, typed', () => {
    expect(splitValues('red, 2, true ,, blue')).toEqual(['red', 2, true, 'blue']);
    const s = vars({ colour: '' });
    run({ type: 'pickVar', params: { name: 'colour', values: 'red, green, blue' } }, s, () => 0.5);
    expect(s.v.colour).toBe('green');
    run({ type: 'pickVar', params: { name: 'colour', values: 'red, green, blue' } }, s, () => 0.99999);
    expect(s.v.colour).toBe('blue');
  });

  it('numOrVar reads numbers, numeric text and variables', () => {
    const get = (n: string) => ({ x: 4 } as Record<string, number>)[n];
    expect(numOrVar(3, get)).toBe(3);
    expect(numOrVar(' 2.5 ', get)).toBe(2.5);
    expect(numOrVar('x', get)).toBe(4);
    expect(numOrVar('nope', get)).toBeNaN();
    expect(numOrVar(undefined, get)).toBeNaN();
  });

  it('ignores other action types', () => {
    expect(run({ type: 'addVar', params: { name: 'x', value: 1 } }, vars({ x: 0 }))).toBe(false);
  });
});

describe('studio catalogue for the new rule pieces', () => {
  it('every new type has a label, fields and a description', () => {
    for (const t of ['mulVar', 'clampVar', 'randomVar', 'calcVar', 'pickVar', 'postPulse', 'setLight'] as const) {
      expect(ACTIONS[t].label).toBeTruthy();
      expect(ACTION_TYPES).toContain(t);
      expect(describeAction({ type: t, params: { name: 'x', target: 'Lamp' } })).not.toBe(t);
    }
    for (const t of ['varVsVar', 'chance'] as const) {
      expect(CONDITIONS[t].group).toBe('Checks');
      expect(CHECK_TYPES).toContain(t);
      expect(describeCondition({ type: t, params: { name: 'a', other: 'b', op: 'gt', percent: 20 } })).not.toBe(t);
    }
    expect(describeCondition({ type: 'varVsVar', params: { name: 'progress', op: 'gt', other: 'best' } })).toBe('progress is over best');
  });

  it('flags a chance with no trigger and a broken sum', () => {
    expect(ruleProblems({ when: [{ type: 'chance', params: { percent: 10 } }], then: [{ type: 'log', params: {} }] }).join(' ')).toMatch(/needs a trigger/);
    expect(ruleProblems({ when: [{ type: 'tap', params: {} }], then: [{ type: 'calcVar', params: { name: 'x', expr: '(a + ' } }] }).join(' ')).toMatch(/Sum/);
    expect(exprProblem('score * 2')).toBe('');
    expect(exprProblem('nope(1)')).toMatch(/not a known function/);
  });

  it('renames a variable inside sums, screen conditions and bar limits', () => {
    expect(renameInExpr('max(hp, maxHp) + hp2 + hp', 'hp', 'health')).toBe('max(health, maxHp) + hp2 + health');
    const p = {
      variables: [{ name: 'hp', type: 'number', value: 3, saved: false }],
      scenes: [{ objects: [], rules: [{ id: 'r', on: true, when: [{ type: 'varVsVar', params: { name: 'a', op: 'gt', other: 'hp' } }], then: [{ type: 'calcVar', params: { name: 'x', expr: 'hp * 2' } }, { type: 'clampVar', params: { name: 'x', min: 0, max: 'hp' } }] }] }],
      screens: [{ elements: [{ id: 'e', type: 'bar', anchor: 'top', bind: 'x', maxVar: 'hp', showWhen: { name: 'hp', op: 'gt', value: 0 } }] }],
    } as unknown as Project;
    expect(variableUses(p, 'hp')).toEqual({ rules: 1, screens: 1 });
    renameVariableEverywhere(p, 'hp', 'health');
    const r = p.scenes[0].rules[0];
    expect(r.when[0].params.other).toBe('health');
    expect(r.then[0].params.expr).toBe('health * 2');
    expect(r.then[1].params.max).toBe('health');
    expect(p.screens[0].elements[0].maxVar).toBe('health');
    expect(p.screens[0].elements[0].showWhen?.name).toBe('health');
  });

  it('the offline writer understands the new pieces', () => {
    const req = { words: '', scene: { objects: [], variables: [{ name: 'progress', type: 'number', value: 0 }, { name: 'best', type: 'number', value: 0 }, { name: 'score', type: 'number', value: 0 }, { name: 'roll', type: 'number', value: 0 }] }, scenes: [], screens: [] } as never as Parameters<typeof offlineRules>[0];
    const a = offlineRules({ ...req, words: 'when progress is over best, then show the New best screen' }).rules[0];
    expect(a.when[0]).toEqual({ type: 'varVsVar', params: { name: 'progress', op: 'gt', other: 'best' } });
    const b = offlineRules({ ...req, words: 'every 2 seconds with a 25% chance, then double score' }).rules[0];
    expect(b.when.map((c) => c.type)).toEqual(['every', 'chance']);
    expect(b.then[0]).toEqual({ type: 'mulVar', params: { name: 'score', by: 2 } });
    const c = offlineRules({ ...req, words: 'when the player taps, then set roll to a random number from 1 to 6' }).rules[0];
    expect(c.then[0]).toEqual({ type: 'randomVar', params: { name: 'roll', min: 1, max: 6 } });
  });
});

describe('screen elements: show when, bar limits', () => {
  const get = (n: string) => ({ progress: 12, best: 10, hp: 30, maxHp: 60, low: 20 } as Record<string, number>)[n];
  it('show when compares with a value or a variable', () => {
    expect(showWhenHolds(undefined, get)).toBe(true);
    expect(showWhenHolds({ name: 'progress', op: 'gt', other: 'best' }, get)).toBe(true);
    expect(showWhenHolds({ name: 'progress', op: 'lt', other: 'best' }, get)).toBe(false);
    expect(showWhenHolds({ name: 'progress', op: 'gte', value: 12 }, get)).toBe(true);
    expect(showWhenHolds({ name: 'missing', op: 'ne', value: 1 }, get)).toBe(false);
    expect(showWhenHolds({ name: 'progress', op: 'gt', other: 'missing' }, get)).toBe(false);
  });

  it('bar max and min come from variables when set', () => {
    expect(barPercent({ bind: 'hp', max: 100 }, get)).toBe(30);
    expect(barPercent({ bind: 'hp', maxVar: 'maxHp' }, get)).toBe(50);
    expect(barPercent({ bind: 'hp', maxVar: 'maxHp', minVar: 'low' }, get)).toBe(25);
    expect(barPercent({ bind: 'hp', max: 50, min: 10 }, get)).toBe(50);
    expect(barPercent({ bind: 'hp', maxVar: 'missing', max: 60 }, get)).toBe(50);
    expect(barPercent({ bind: 'hp', max: 30, min: 30 }, get)).toBe(100);
  });
});

// ---- OverlayLayer on a tiny fake DOM (no jsdom in this project) ----

class FakeEl {
  children: FakeEl[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  listeners: Record<string, Array<(ev: unknown) => void>> = {};
  textContent = '';
  className = '';
  title = '';
  parent: FakeEl | null = null;
  constructor(public tag: string) {}
  appendChild(c: FakeEl) { c.parent = this; this.children.push(c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); }
  addEventListener(t: string, fn: (ev: unknown) => void) { (this.listeners[t] ??= []).push(fn); }
  fire(t: string, ev: Record<string, unknown> = {}) { for (const fn of this.listeners[t] ?? []) fn({ stopPropagation() {}, preventDefault() {}, button: 0, detail: 1, ...ev }); }
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}

function overlay(screen: Screen, init: Record<string, number | string | boolean>, preview = false) {
  const g = globalThis as unknown as { document?: unknown };
  const prev = g.document;
  g.document = { createElement: (t: string) => new FakeEl(t) };
  const v = { ...init };
  const ran: string[] = [];
  const container = new FakeEl('div');
  const project = { screens: [screen], variables: [] } as unknown as Project;
  const layer = new OverlayLayer(container as unknown as HTMLElement, project, {
    getVar: (n) => v[n], varsKey: () => JSON.stringify(v), runActions: (a) => ran.push(...a.map((x) => x.type)), assetUrl: async () => undefined, preview,
  });
  layer.show(screen.id);
  const restore = () => { g.document = prev; };
  return { layer, v, ran, container, restore, buttons: () => container.all().filter((e) => e.tag === 'button') };
}

describe('OverlayLayer', () => {
  const screen: Screen = {
    id: 's', name: 'HUD', kind: 'hud', elements: [
      { id: 'b1', type: 'button', text: 'Level {level}', anchor: 'bottom', actions: [{ type: 'addVar', params: { name: 'level', value: 1 } }], color: '#2244AA' },
      { id: 'b2', type: 'button', text: 'HIT', anchor: 'bottom', fireOnPress: true, actions: [{ type: 'log', params: {} }] },
      { id: 't1', type: 'text', text: 'New best!', anchor: 'center', showWhen: { name: 'progress', op: 'gt', other: 'best' } },
    ],
  };

  it('button labels follow their variables live', () => {
    const o = overlay(screen, { level: 1, progress: 0, best: 5 });
    try {
      const [b1] = o.buttons();
      expect(b1.textContent).toBe('Level 1');
      o.v.level = 4; o.layer.update();
      expect(b1.textContent).toBe('Level 4');
    } finally { o.restore(); }
  });

  it('applies the button colour with readable text', () => {
    const o = overlay(screen, { level: 1, progress: 0, best: 5 });
    try {
      const [b1] = o.buttons();
      expect(b1.style.background).toBe('#2244AA');
      expect(b1.style.color).toBe('#FFFFFF');
    } finally { o.restore(); }
  });

  it('fire on press runs on pointerdown and not again on click; default buttons run on click', () => {
    const o = overlay(screen, { level: 1, progress: 0, best: 5 });
    try {
      const [b1, b2] = o.buttons();
      b2.fire('pointerdown'); b2.fire('click');
      expect(o.ran).toEqual(['log']);
      b2.fire('click', { detail: 0 }); // keyboard
      expect(o.ran).toEqual(['log', 'log']);
      b1.fire('pointerdown');
      expect(o.ran).toEqual(['log', 'log']);
      b1.fire('click');
      expect(o.ran).toEqual(['log', 'log', 'addVar']);
    } finally { o.restore(); }
  });

  it('show when hides and shows elements as variables change (faded in the studio preview)', () => {
    const o = overlay(screen, { level: 1, progress: 0, best: 5 });
    try {
      const text = o.container.all().find((e) => e.className === 'mm-text')!;
      expect(text.style.display).toBe('none');
      o.v.progress = 6; o.layer.update();
      expect(text.style.display ?? '').toBe(''); // back to its own display
      o.v.progress = 2; o.layer.update();
      expect(text.style.display).toBe('none');
    } finally { o.restore(); }
    const p = overlay(screen, { level: 1, progress: 0, best: 5 }, true);
    try {
      const text = p.container.all().find((e) => e.className === 'mm-text')!;
      expect(text.style.display).toBeUndefined();
      expect(text.style.opacity).toBe('0.35');
    } finally { p.restore(); }
  });
});

describe('AI script policy: words in comments, strings and names', () => {
  const ok = [
    'behaviour("Timing", { settings: { perfectWindow: 0.12, window: 0.3 }, update(me, game) { if (this.window > this.perfectWindow) game.log("open window"); } })',
    '// the window to hit is short\nbehaviour("A", { start(me, game) { /* not the browser window */ game.log(`window: ${me.name}`); } })',
    'behaviour("B", { start(me, game) { const t = "document.cookie"; me.window = 2; game.log(t + me?.window); } })',
    'behaviour("C", { update(me, game, dt) { const r = /window\'s/; const half = dt / 2 / 1; me.x += half; } })',
  ];
  for (const source of ok) {
    it(`accepts: ${source.slice(0, 60)}`, () => {
      expect(violatesPolicy(source)).toBeNull();
      const r = compileScript({ source, from: 'ai', lang: 'js', name: 'T' });
      expect(r.error).toBeUndefined();
    });
  }

  const bad: Array<[string, RegExp]> = [
    ['behaviour("A", { start() { window.alert(1); } })', /window/],
    ['behaviour("A", { start() { const w = window; } })', /window/],
    ['behaviour("A", { start(me, game) { game.log(`${window.location}`); } })', /window/],
    ['behaviour("A", { start() { const x = { w: window }; } })', /window/],
    ['behaviour("A", { start() { fetch("https://x"); } })', /fetch/],
    ['behaviour("A", { start() { document.title = "x"; } })', /document/],
    ['behaviour("A", { start() { const f = (() => 0)["constructor"]; } })', /constructor/],
    ['behaviour("A", { start() { import("https://x"); } })', /import/],
    ['behaviour("A", { start() { const s = "\'"; eval("1"); } })', /eval/],
    ['behaviour("A", { start() { const r = /\'/; setTimeout(() => 0, 1); const q = /\'/; } })', /setTimeout/],
  ];
  for (const [source, why] of bad) {
    it(`rejects: ${source.slice(0, 60)}`, () => {
      expect(violatesPolicy(source)).toMatch(why);
    });
  }

  it('codeOnly blanks comments and strings but keeps template expressions', () => {
    const out = codeOnly('a = "window" + `x ${b} y` // window\n/* window */ c');
    expect(out).not.toMatch(/window/);
    expect(out).toMatch(/\$\{b\}/);
    expect(out.split('\n')).toHaveLength(2);
  });
});
