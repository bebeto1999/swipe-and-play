import { z } from 'zod';
import type { Game } from './game';
import type { TemplateManifest } from './manifest';
import type { Issue } from './validation';

/**
 * Rule cards (v1.2 step 4, `crlevel`): a fixed vocabulary of "when this, then that" a creator puts on an
 * action game, the advanced tool instead of scripting. A card is DATA: one trigger from a closed list with
 * one number, one effect from a closed list with at most one value from its closed list, and an optional
 * cooldown. No expressions, no free text, no loops; at most `RULE_CARDS_MAX` per game.
 *
 * Triggers (`RULE_TRIGGERS`): `time` (the run has lasted N s), `score` (the score reached N), `coins` (N coins
 * taken), `level` (level N started). Effects (`RULE_EFFECTS`): `speed` (faster or slower, within the template's
 * own range), `sky` (day, dusk, night), `sounds` (the sound style: one of the library's sound looks, the
 * library holds no music), `boss` (a big obstacle from the library's obstacle picture), `power` (a power-up of
 * v1.2 step 3, granted at once), `wind` (flick: calm, blowing left or right).
 *
 * Firing (`createRuleRunner`, what the engine runs): every tick each card is looked at in order; a card fires
 * the first time its measure has reached its value (a level card: once that level has started); with a
 * `cooldown` it may fire again once that many seconds of the run have passed since it last fired and its
 * measure is still at or past its value; without one it fires once per run. Same game, same run, same firings.
 *
 * A manifest's optional `rules` spec says which triggers and effects its template takes and how many cards a
 * game may hold: runner (time, score, coins, level; speed, sky, sounds, boss, power), tap-timing (time,
 * score, level; speed, sky, sounds, boss), flick (time, score, level; sky, sounds, boss, wind). Quiz and story
 * take none: their run is their words. Checked by `ruleIssues` inside `validateGame`, on the server
 * (`templateShape(m).rules`, SQL) and drawn by `randomGame` for the harness.
 */

export const RULE_TRIGGERS = ['time', 'score', 'coins', 'level'] as const;
export type RuleTrigger = (typeof RULE_TRIGGERS)[number];
export const RULE_EFFECTS = ['speed', 'sky', 'sounds', 'boss', 'power', 'wind'] as const;
export type RuleEffect = (typeof RULE_EFFECTS)[number];

/** The values each effect takes (`boss` takes none). Closed lists, append only. */
export const RULE_EFFECT_VALUES: Readonly<Record<RuleEffect, readonly string[]>> = {
  speed: ['faster', 'slower'],
  sky: ['day', 'dusk', 'night'],
  // The library's sound looks (`@sap/assets` SOUND_LOOK_IDS; a test keeps the two equal).
  sounds: ['chip', 'soft', 'bubble', 'buzz'],
  boss: [],
  power: ['shield', 'magnet', 'slow'],
  wind: ['calm', 'left', 'right'],
};

/** A trigger's number: its range and step (a `level` card's value is also at most the game's level count). */
export const RULE_TRIGGER_RANGES: Readonly<Record<RuleTrigger, { min: number; max: number; step: number }>> = {
  time: { min: 1, max: 300, step: 1 },
  score: { min: 5, max: 5000, step: 5 },
  coins: { min: 1, max: 100, step: 1 },
  level: { min: 1, max: 32, step: 1 },
};
/** A cooldown, in seconds of the run (absent: the card fires once). A level card has none. */
export const RULE_COOLDOWN = { min: 5, max: 120, step: 5 } as const;
/** The cooldowns the editor offers as chips. */
export const RULE_COOLDOWN_CHOICES = [10, 20, 30] as const;
export const RULE_CARDS_MAX = 8;

/** The editor's words. */
export const RULE_TRIGGER_LABELS: Readonly<Record<RuleTrigger, string>> = { time: 'Time reaches', score: 'Score reaches', coins: 'Coins reach', level: 'A level starts' };
export const RULE_TRIGGER_UNITS: Readonly<Record<RuleTrigger, string>> = { time: 's', score: 'points', coins: 'coins', level: '' };
export const RULE_EFFECT_LABELS: Readonly<Record<RuleEffect, string>> = { speed: 'Speed', sky: 'Time of day', sounds: 'Sound style', boss: 'A boss obstacle', power: 'A power-up', wind: 'Wind' };
export const RULE_VALUE_LABELS: Readonly<Record<string, string>> = {
  faster: 'Faster',
  slower: 'Slower',
  day: 'Day',
  dusk: 'Dusk',
  night: 'Night',
  chip: 'Chiptune',
  soft: 'Soft',
  bubble: 'Bubble',
  buzz: 'Buzz',
  shield: 'Shield',
  magnet: 'Magnet',
  slow: 'Slow-mo',
  calm: 'Calm',
  left: 'Blows left',
  right: 'Blows right',
};

export const RuleTriggerSchema = z.enum(RULE_TRIGGERS, { error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not a trigger (${RULE_TRIGGERS.join(', ')})` });
export const RuleEffectSchema = z.enum(RULE_EFFECTS, { error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not an effect (${RULE_EFFECTS.join(', ')})` });

export const RuleSpecSchema = z.strictObject({
  triggers: z.array(RuleTriggerSchema).min(1).max(RULE_TRIGGERS.length),
  effects: z.array(RuleEffectSchema).min(1).max(RULE_EFFECTS.length),
  max: z.number().int().min(1).max(RULE_CARDS_MAX),
});
export type RuleSpec = z.infer<typeof RuleSpecSchema>;

export const RuleCardSchema = z.strictObject({
  when: RuleTriggerSchema,
  value: z.number(),
  effect: RuleEffectSchema,
  /** The effect's value (absent for `boss`). */
  to: z.string().min(1).max(16).optional(),
  /** Seconds before the card may fire again; absent: once per run. */
  cooldown: z.number().optional(),
});
export type RuleCard = z.infer<typeof RuleCardSchema>;

const onStep = (value: number, min: number, step: number) => Math.abs((value - min) / step - Math.round((value - min) / step)) < 1e-6;

/** What is wrong with one card against a spec (paths relative to the card). Shared by `ruleIssues` and the editor's composer. */
export function cardIssues(spec: RuleSpec | undefined, card: Partial<RuleCard>, levels?: number): Issue[] {
  const issues: Issue[] = [];
  if (!spec) return [{ path: '', message: 'this template takes no rule cards' }];
  if (card.when === undefined || !spec.triggers.includes(card.when)) issues.push({ path: 'when', message: `a trigger of this template (${spec.triggers.join(', ')})` });
  else {
    const range = RULE_TRIGGER_RANGES[card.when];
    const max = card.when === 'level' && levels !== undefined ? Math.min(range.max, levels) : range.max;
    if (typeof card.value !== 'number' || !Number.isFinite(card.value)) issues.push({ path: 'value', message: 'a number' });
    else if (card.value < range.min || card.value > max) issues.push({ path: 'value', message: card.when === 'level' && levels !== undefined && card.value > levels ? `level ${card.value}: the game has ${levels} levels` : `between ${range.min} and ${max}` });
    else if (!onStep(card.value, range.min, range.step)) issues.push({ path: 'value', message: `in steps of ${range.step}` });
    if (card.cooldown !== undefined) {
      if (card.when === 'level') issues.push({ path: 'cooldown', message: 'a level card fires once per level' });
      else if (card.cooldown < RULE_COOLDOWN.min || card.cooldown > RULE_COOLDOWN.max || !onStep(card.cooldown, RULE_COOLDOWN.min, RULE_COOLDOWN.step))
        issues.push({ path: 'cooldown', message: `${RULE_COOLDOWN.min} to ${RULE_COOLDOWN.max} s, in steps of ${RULE_COOLDOWN.step}` });
    }
  }
  if (card.effect === undefined || !spec.effects.includes(card.effect)) issues.push({ path: 'effect', message: `an effect of this template (${spec.effects.join(', ')})` });
  else {
    const values = RULE_EFFECT_VALUES[card.effect];
    if (values.length === 0) {
      if (card.to !== undefined) issues.push({ path: 'to', message: `"${card.effect}" takes no value` });
    } else if (card.to === undefined || !values.includes(card.to)) issues.push({ path: 'to', message: `one of ${values.join(', ')}` });
  }
  return issues;
}

/** Whether a card is whole: what the composer may add (a half-made card is never in a game). */
export const isCompleteCard = (spec: RuleSpec | undefined, card: Partial<RuleCard>, levels?: number): card is RuleCard => cardIssues(spec, card, levels).length === 0;

/** What is wrong with a game's rule cards against its manifest (`validateGame` adds these). */
export function ruleIssues(manifest: Pick<TemplateManifest, 'rules'>, game: Pick<Game, 'rules' | 'levels'>): Issue[] {
  const cards = game.rules;
  if (cards === undefined) return [];
  const spec = manifest.rules;
  if (!spec) return [{ path: 'rules', message: 'this template takes no rule cards' }];
  const issues: Issue[] = [];
  if (cards.length > spec.max) issues.push({ path: 'rules', message: `at most ${spec.max} rule cards, has ${cards.length}` });
  cards.forEach((card, i) => {
    for (const issue of cardIssues(spec, card, game.levels.length)) issues.push({ path: issue.path ? `rules[${i}].${issue.path}` : `rules[${i}]`, message: issue.message });
  });
  return issues;
}

/** One card in words: "At 30 s: night." / "When coins reach 10: faster, again every 20 s." */
export function ruleSentence(card: Pick<RuleCard, 'when' | 'value' | 'effect' | 'to' | 'cooldown'>): string {
  const when =
    card.when === 'time' ? `At ${card.value} s` : card.when === 'score' ? `When the score reaches ${card.value}` : card.when === 'coins' ? `When coins reach ${card.value}` : `When level ${card.value} starts`;
  const what =
    card.effect === 'boss'
      ? 'a boss obstacle'
      : card.effect === 'power'
        ? `a ${(RULE_VALUE_LABELS[card.to ?? ''] ?? card.to ?? '').toLowerCase()} power-up`
        : card.effect === 'sounds'
          ? `${(RULE_VALUE_LABELS[card.to ?? ''] ?? card.to ?? '').toLowerCase()} sounds`
          : card.effect === 'wind'
            ? card.to === 'calm'
              ? 'the wind drops'
              : `wind ${card.to === 'left' ? 'to the left' : 'to the right'}`
            : (RULE_VALUE_LABELS[card.to ?? ''] ?? card.to ?? '').toLowerCase();
  return `${when}: ${what}${card.cooldown ? `, again every ${card.cooldown} s` : ''}.`;
}

/** What a template measures for its cards each tick. */
export interface RuleMeasures {
  /** Seconds of the run. */
  time: number;
  score: number;
  coins: number;
  /** The level playing now, 1 the first. */
  level: number;
}

export interface RuleRunner {
  /** A new run: no card has fired. */
  reset(): void;
  /** The cards that fire now, in order (each fires at most once per call). */
  check(measures: RuleMeasures): RuleCard[];
  /** How many times cards fired this run. */
  readonly fired: number;
}

/** Runs a game's cards (see the module comment): deterministic, no randomness, nothing but the measures. */
export function createRuleRunner(cards: readonly RuleCard[] | undefined): RuleRunner {
  const list = cards ?? [];
  let last = list.map(() => Number.NEGATIVE_INFINITY);
  let fired = 0;
  return {
    reset() {
      last = list.map(() => Number.NEGATIVE_INFINITY);
      fired = 0;
    },
    check(m) {
      const out: RuleCard[] = [];
      list.forEach((card, i) => {
        const reached = card.when === 'level' ? m.level >= card.value : m[card.when] >= card.value;
        if (!reached) return;
        const before = last[i] ?? Number.NEGATIVE_INFINITY;
        const first = before === Number.NEGATIVE_INFINITY;
        if (!first && (card.cooldown === undefined || card.when === 'level' || m.time - before < card.cooldown - 1e-9)) return;
        last[i] = m.time;
        fired += 1;
        out.push(card);
      });
      return out;
    },
    get fired() {
      return fired;
    },
  };
}
