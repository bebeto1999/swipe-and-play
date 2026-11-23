import { describe, expect, it } from 'vitest';
import {
  RULE_CARDS_MAX,
  RULE_EFFECTS,
  RULE_EFFECT_VALUES,
  RULE_TRIGGERS,
  cardIssues,
  createRuleRunner,
  isCompleteCard,
  ruleIssues,
  ruleSentence,
  type RuleCard,
} from './cards';
import { fieldIssues, starterGame, templateShape } from './editor';
import { validateGame, type Game } from './game';
import { MANIFESTS, flick, quiz, runner, story, tapTiming } from './manifests/index';
import { addRuleCard, removeRuleCard, ruleCardRules, ruleWarnings, triggerRange } from './paintEdit';

// v1.2 step 4 (`crlevel`): rule cards, a fixed vocabulary of "when this, then that": the format, the checks,
// the firing (once, or again after a cooldown), the editor's list and composer, the calm warnings.

const game = (manifest = runner, rules?: RuleCard[]): Game => ({ ...starterGame(manifest, { id: 'g', creator: 'a guest' }), ...(rules ? { rules } : {}) });

describe('the vocabulary, per template', () => {
  it('is closed: four triggers, six effects, each effect’s values a closed list', () => {
    expect(RULE_TRIGGERS).toEqual(['time', 'score', 'coins', 'level']);
    expect(RULE_EFFECTS).toEqual(['speed', 'sky', 'sounds', 'boss', 'power', 'wind']);
    expect(RULE_EFFECT_VALUES.boss).toEqual([]);
  });

  it('names four sound styles, the library’s sound looks (the library holds no music; packages/assets checks the two lists agree)', () => {
    expect([...RULE_EFFECT_VALUES.sounds]).toEqual(['chip', 'soft', 'bubble', 'buzz']);
  });

  it('says per manifest what each template takes; quiz and story take none', () => {
    expect(runner.rules).toEqual({ triggers: ['time', 'score', 'coins', 'level'], effects: ['speed', 'sky', 'sounds', 'boss', 'power'], max: 8 });
    expect(tapTiming.rules?.triggers).not.toContain('coins');
    expect(tapTiming.rules?.effects).not.toContain('power');
    expect(flick.rules?.effects).toEqual(['sky', 'sounds', 'boss', 'wind']);
    expect([quiz.rules, story.rules]).toEqual([undefined, undefined]);
    for (const m of MANIFESTS) expect((m.rules?.max ?? 0) <= RULE_CARDS_MAX).toBe(true);
  });
});

describe('the checks (client, server Function and harness share them)', () => {
  it('takes whole cards of the template’s own vocabulary', () => {
    const cards: RuleCard[] = [
      { when: 'time', value: 30, effect: 'sky', to: 'night' },
      { when: 'coins', value: 10, effect: 'speed', to: 'faster', cooldown: 20 },
      { when: 'score', value: 250, effect: 'boss' },
      { when: 'level', value: 1, effect: 'power', to: 'shield' },
    ];
    const v = validateGame(runner, game(runner, cards));
    expect(v.ok).toBe(true);
  });

  it('refuses a trigger or effect the template does not take, a value out of range or off its step, a value an effect lacks', () => {
    const issues = (card: Partial<RuleCard>, m = runner, levels = 1) => cardIssues(m.rules, card, levels).map((i) => i.path);
    expect(issues({ when: 'coins', value: 5, effect: 'sky', to: 'day' }, tapTiming)).toEqual(['when']);
    expect(issues({ when: 'time', value: 5, effect: 'power', to: 'shield' }, flick)).toEqual(['effect']);
    expect(issues({ when: 'time', value: 0, effect: 'boss' })).toEqual(['value']);
    expect(issues({ when: 'time', value: 301, effect: 'boss' })).toEqual(['value']);
    expect(issues({ when: 'score', value: 12, effect: 'boss' })).toEqual(['value']);
    expect(issues({ when: 'time', value: 5, effect: 'sky', to: 'noon' })).toEqual(['to']);
    expect(issues({ when: 'time', value: 5, effect: 'boss', to: 'big' })).toEqual(['to']);
    expect(issues({ when: 'time', value: 5, effect: 'sky' })).toEqual(['to']);
    expect(issues({ when: 'level', value: 3, effect: 'boss' }, runner, 2)).toEqual(['value']);
    expect(issues({ when: 'level', value: 1, effect: 'boss', cooldown: 10 })).toEqual(['cooldown']);
    expect(issues({ when: 'time', value: 5, effect: 'boss', cooldown: 7 })).toEqual(['cooldown']);
    expect(issues({ when: 'time', value: 5, effect: 'boss', cooldown: 125 })).toEqual(['cooldown']);
  });

  it('refuses a half-made card, an unknown key, more cards than the template takes, cards on a template without them', () => {
    expect(isCompleteCard(runner.rules, { when: 'time', value: 30 })).toBe(false);
    expect(isCompleteCard(runner.rules, { when: 'time', value: 30, effect: 'boss' })).toBe(true);
    expect(validateGame(runner, { ...game(), rules: [{ when: 'time', value: 30 }] }).ok).toBe(false);
    expect(validateGame(runner, { ...game(), rules: [{ when: 'time', value: 30, effect: 'boss', note: 'x' }] }).ok).toBe(false);
    const nine = Array.from({ length: 9 }, () => ({ when: 'time' as const, value: 5, effect: 'boss' as const }));
    expect(validateGame(runner, game(runner, nine)).ok).toBe(false);
    expect(ruleIssues(quiz, game(quiz, [{ when: 'time', value: 5, effect: 'boss' }]))).toEqual([{ path: 'rules', message: 'this template takes no rule cards' }]);
  });

  it('says what is wrong in plain words, under the card list', () => {
    const v = validateGame(runner, { ...game(), levels: [{ pattern: 'flat', seed: 1 }], rules: [{ when: 'level', value: 4, effect: 'boss' }] });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(fieldIssues(runner, v.issues).rules).toEqual(['Card 1 waits for a level the game does not have: level 4: the game has 1 levels.']);
  });

  it('is in the server’s shape with every range and value', () => {
    expect(templateShape(runner).rules?.triggers.coins).toEqual({ min: 1, max: 100, step: 1 });
    expect(templateShape(tapTiming).rules?.effects).toEqual({ speed: ['faster', 'slower'], sky: ['day', 'dusk', 'night'], sounds: ['chip', 'soft', 'bubble', 'buzz'], boss: [] });
  });
});

describe('firing: once, or again after a cooldown while the measure stays reached', () => {
  const at = (time: number, more: Partial<{ score: number; coins: number; level: number }> = {}) => ({ time, score: 0, coins: 0, level: 1, ...more });

  it('fires a card the first time its measure reaches its value, once', () => {
    const r = createRuleRunner([{ when: 'time', value: 3, effect: 'sky', to: 'night' }]);
    expect(r.check(at(2.9))).toEqual([]);
    expect(r.check(at(3))).toHaveLength(1);
    expect(r.check(at(10))).toEqual([]);
    expect(r.fired).toBe(1);
  });

  it('fires again each cooldown, and only while the measure is still reached', () => {
    const r = createRuleRunner([{ when: 'coins', value: 5, effect: 'boss', cooldown: 10 }]);
    expect(r.check(at(1, { coins: 5 }))).toHaveLength(1);
    expect(r.check(at(10.9, { coins: 6 }))).toEqual([]);
    expect(r.check(at(11, { coins: 6 }))).toHaveLength(1);
    expect(r.check(at(25, { coins: 7 }))).toHaveLength(1);
    expect(r.fired).toBe(3);
  });

  it('fires a level card when its level starts (or a later one already has), once', () => {
    const r = createRuleRunner([{ when: 'level', value: 2, effect: 'speed', to: 'faster' }]);
    expect(r.check(at(5, { level: 1 }))).toEqual([]);
    expect(r.check(at(20, { level: 2 }))).toHaveLength(1);
    expect(r.check(at(50, { level: 3 }))).toEqual([]);
  });

  it('fires the cards that are due in their order, and starts over on reset (the same run, the same firings)', () => {
    const cards: RuleCard[] = [{ when: 'score', value: 50, effect: 'boss' }, { when: 'time', value: 1, effect: 'sky', to: 'dusk' }];
    const r = createRuleRunner(cards);
    expect(r.check(at(2, { score: 60 }))).toEqual(cards);
    r.reset();
    expect(r.fired).toBe(0);
    expect(r.check(at(2, { score: 60 }))).toEqual(cards);
    expect(createRuleRunner(undefined).check(at(100))).toEqual([]);
  });
});

describe('the editor’s card list and composer', () => {
  it('adds a whole card, refuses a half-made one or one past the most, removes one (none left: no rules)', () => {
    const start = game();
    expect(addRuleCard(runner, start, { when: 'time', value: 30 })).toBeNull();
    const one = addRuleCard(runner, start, { when: 'time', value: 30, effect: 'sky', to: 'night' });
    expect(one).toEqual([{ when: 'time', value: 30, effect: 'sky', to: 'night' }]);
    const full = game(runner, Array.from({ length: 8 }, () => ({ when: 'time' as const, value: 5, effect: 'boss' as const })));
    expect(ruleCardRules(runner, full)).toEqual({ max: 8, count: 8, canAdd: false });
    expect(addRuleCard(runner, full, { when: 'time', value: 6, effect: 'boss' })).toBeNull();
    expect(removeRuleCard({ rules: one! }, 0)).toBeUndefined();
    expect(removeRuleCard({ rules: one! }, 3)).toBeNull();
    expect(addRuleCard(quiz, game(quiz), { when: 'time', value: 6, effect: 'boss' })).toBeNull();
  });

  it('keeps the level slider within the game’s levels', () => {
    expect(triggerRange('level', 3)).toEqual({ min: 1, max: 3, step: 1 });
    expect(triggerRange('time', 3)).toEqual({ min: 1, max: 300, step: 1 });
  });

  it('says a card in words, and warns calmly when a time card waits past the run', () => {
    expect(ruleSentence({ when: 'time', value: 30, effect: 'sky', to: 'night' })).toBe('At 30 s: night.');
    expect(ruleSentence({ when: 'coins', value: 10, effect: 'speed', to: 'faster', cooldown: 20 })).toBe('When coins reach 10: faster, again every 20 s.');
    expect(ruleSentence({ when: 'level', value: 2, effect: 'boss' })).toBe('When level 2 starts: a boss obstacle.');
    expect(ruleSentence({ when: 'score', value: 100, effect: 'wind', to: 'left' })).toBe('When the score reaches 100: wind to the left.');
    expect(ruleWarnings(runner, game(runner, [{ when: 'time', value: 25, effect: 'boss' }, { when: 'time', value: 5, effect: 'boss' }]))).toEqual([{ index: 0, message: 'Card 1 waits for 25 s; your levels run 20 s.' }]);
  });
});
