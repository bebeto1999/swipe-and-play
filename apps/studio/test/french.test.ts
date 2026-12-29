import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { readyWords, setLanguage } from '@sap/shared/i18n';
import { FR_SHARED } from '@sap/shared/fr-shared';
import { describeAction as englishAction, describeCondition as englishCondition, describeRule as englishRule } from '@sap/mminer/runtime/rules';
import type { Action, ActionType, Condition, ConditionType, Rule } from '@sap/mminer/core/schema';
import { FR } from '../src/i18n/fr';
import { bothWords, named, said, saidTest } from '../src/i18n/say';
import { describeAction, describeCondition, describeRule } from '../src/studio/logic/say';
import { ACTIONS, ACTION_TYPES, CHECK_TYPES, CONDITIONS, TRIGGER_TYPES, ruleProblems } from '../src/studio/logic/catalog';
import { behaviourPrompt } from '../src/ai/client';
import { clarifyPrompt } from '../src/ai/game-maker';

/** The studio in French (2026-12-22): the word lists against the code and the engine, and the engine's words said again on the screens. */
const ROOT = join(import.meta.dirname, '../../..');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(path);
    return /\.(tsx?|json)$/.test(entry.name) && !/\.test\.|^fr[-.]/.test(entry.name) ? [path] : [];
  });
}

const used = new Map<string, string>();
for (const file of files(join(ROOT, 'apps/studio/src'))) {
  if (!/\.tsx?$/.test(file)) continue;
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node: ts.Node): void => {
    if (ts.isTaggedTemplateExpression(node) && /^(t|tr)$/.test(node.tag.getText())) {
      const { template } = node;
      used.set(ts.isTemplateExpression(template) ? template.head.text + template.templateSpans.map((span, i) => `{${i}}${span.literal.text}`).join('') : template.text, file);
    } else if (ts.isCallExpression(node) && /^(t|tr|tn|mark)$/.test(node.expression.getText())) {
      for (const arg of node.arguments) if (ts.isStringLiteral(arg)) used.set(arg.text, file);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

const plain = (key: string): string => key.replace(/⟨[a-z]+⟩$/, '');
const slots = (text: string): string => [...text.matchAll(/\{(?:\d+|n)\}/g)].map((m) => m[0]).sort().join(' ');

afterEach(() => setLanguage('en'));

describe('the studio in French: the lists', () => {
  it('has the French of every sentence the studio marks', () => {
    expect(used.size).toBeGreaterThan(1700);
    expect([...used].filter(([key]) => !(key in FR)).map(([key, file]) => `${key} (${file})`)).toEqual([]);
  });

  it('keeps no line that neither the studio nor the engine says', () => {
    const said = [...files(join(ROOT, 'apps/studio/src')), ...files(join(ROOT, 'packages/mminer/src')), ...files(join(ROOT, 'packages/shared/src')), join(ROOT, 'apps/api/src/ai.ts'),
      ...['review.ts', 'worker.ts'].map((name) => join(ROOT, 'tools/review/src', name))]
      .map((file) => readFileSync(file, 'utf8')).join('\n').replace(/\\(['"`])/g, '$1');
    const gone = Object.keys(FR).filter((key) => !(key in FR_SHARED) && !used.has(key) && plain(key).split(/\{(?:\d+|n)\}/).some((piece) => /[A-Za-z]{3}/.test(piece) && !said.includes(piece.trim())));
    // Put together from pieces: a light's kind, the test play's findings (runtime/test.ts) and the review's too long sound.
    const pieced = ['spot light⟨kind⟩', 'no errors, {0} play problems', 'never ended ({0})', 'A recorded sound is longer than 2 seconds ({0})'];
    expect(gone.filter((key) => !pieced.includes(key))).toEqual([]);
  });

  it('keeps every value of a sentence', () => {
    expect(Object.entries(FR).filter(([key, text]) => slots(key) !== slots(text) && !/\b1\b/.test(key))).toEqual([]);
  });

  it('is written with ordinary spaces and typographic apostrophes', () => {
    expect(Object.values(FR).filter((text) => /['\u00a0\u202f]/.test(text))).toEqual([]);
    // Words that show in a game ("Go!", "LAST CARD!") and code (`on: { }`) keep their own signs.
    expect(Object.values(FR).filter((text) => /[^\s?!][?!;]|[a-zà-ÿ}]:/.test(text.replace(/Go!|LAST CARD!|on: \{ \}/g, '')))).toEqual([]);
  });
});

const params = { target: 'Ball', a: 'Ball', b: 'Paddle', name: 'score', value: 3, op: 'eq', other: '', scene: 'Play', screen: 'HUD', to: 'Goal', from: 'Ball', at: 'Goal', direction: 'up', clip: 'run', sound: 'coin', seconds: 2, amount: 1, key: 'Space', text: 'Hi', template: 'Coin', message: 'go' };
const id = { id: 'r1', on: true };

describe('the studio in French: rules in words', () => {
  it('says every condition, action and rule as the engine does, in English', () => {
    for (const type of [...TRIGGER_TYPES, ...CHECK_TYPES] as ConditionType[]) {
      for (const p of [params, {}]) {
        const c = { type, params: p } as unknown as Condition;
        expect(describeCondition(c), type).toBe(englishCondition(c));
      }
    }
    for (const type of ACTION_TYPES as ActionType[]) {
      for (const p of [params, {}]) {
        const a = { type, params: p } as unknown as Action;
        expect(describeAction(a), type).toBe(englishAction(a));
      }
    }
    const rule = { ...id, name: '', when: [{ type: TRIGGER_TYPES[0], params }, { type: CHECK_TYPES[0], params }], then: [{ type: ACTION_TYPES[0], params }, { type: ACTION_TYPES[1], params }] } as unknown as Rule;
    expect(describeRule(rule)).toBe(englishRule(rule));
  });

  it('says every condition and action in French', () => {
    const conditions = ([...TRIGGER_TYPES, ...CHECK_TYPES] as ConditionType[]).map((type) => ({ type, params }) as unknown as Condition);
    const actions = (ACTION_TYPES as ActionType[]).map((type) => ({ type, params }) as unknown as Action);
    setLanguage('fr', readyWords(FR));
    // "score = 3" is the same in both.
    expect(conditions.filter((c) => describeCondition(c) === englishCondition(c)).map((c) => c.type)).toEqual(['varCompare', 'varVsVar']);
    // "score = 3", "score + 3", a script's own function and "Pause" are too.
    expect(actions.filter((a) => describeAction(a) === englishAction(a)).map((a) => a.type)).toEqual(['setVar', 'addVar', 'mulVar', 'calcVar', 'callScript', 'pause']);
  });

  it('keeps the rule tables in English, which the AI reads, and has the French of all they show', () => {
    setLanguage('fr', readyWords(FR));
    const shown = [...Object.values(CONDITIONS), ...Object.values(ACTIONS)].flatMap((def) => [def.label, def.hint, ...def.fields.flatMap((field) => [field.label, field.hint])]).filter((text): text is string => !!text);
    expect(shown).toContain('The scene starts');
    expect([...new Set(shown)].filter((text) => !(text in FR) && !/^[XYZ]$/.test(text))).toEqual([]);
    expect(ruleProblems({ ...id, when: [], then: [] } as unknown as Rule).filter((problem) => said(problem) === problem)).toEqual([]);
  });
});

describe('the studio in French: the engine’s words', () => {
  it('gives the English back in English', () => {
    expect(named('Coin', 'library')).toBe('Coin');
    expect(bothWords('Coin', 'library')).toBe('Coin');
    expect(said('No scene.')).toBe('No scene.');
    expect(saidTest('No errors. 10 s played.')).toBe('No errors. 10 s played.');
  });

  it('says a word by where it stands, and finds it by both', () => {
    setLanguage('fr', readyWords(FR));
    expect(named('sprite', 'kind')).toBe('image');
    expect(named('A name nobody wrote', 'library')).toBe('A name nobody wrote');
    expect(bothWords('Coin', 'library')).toMatch(/^Coin .+/);
  });

  it('keeps the names a maker gave, even one that is a word of the library', () => {
    setLanguage('fr', readyWords(FR));
    const [key] = Object.entries(FR).find(([k]) => /^\{0\} has no /.test(k)) ?? [];
    if (key) expect(said(key.replace(/\{0\}/, 'Coin').replace(/\{\d\}/g, 'x'))).toContain('Coin');
    expect(describeAction({ type: 'destroy', params: { target: 'Coin' } } as unknown as Action, (ref) => ref)).toContain('Coin');
  });
});

describe('the studio in French: the AI', () => {
  const ask = { description: 'un jeu de pêche', answers: [], mustDecide: false } as unknown as Parameters<typeof clarifyPrompt>[0];
  const write = { object: { name: 'Fish' }, scene: {}, words: 'swims' } as unknown as Parameters<typeof behaviourPrompt>[0];

  it('asks for French only when the studio is in French', () => {
    expect(clarifyPrompt(ask, 'a pick')).not.toMatch(/French/);
    expect(behaviourPrompt(write)).not.toMatch(/French/);
    setLanguage('fr', readyWords(FR));
    expect(clarifyPrompt(ask, 'a pick')).toMatch(/The creator reads French\./);
    expect(behaviourPrompt(write)).toMatch(/The creator reads French\./);
  });
});
