import {
  BEAT_MISSES_DEFAULT,
  CARD_KIND_LABELS,
  EFFECT_FEEL,
  RULE_THENS,
  RULE_WHENS,
  TRIGGER_FEEL,
  addMoment,
  effectFitsTrigger,
  momentSentence,
  momentTimeline,
  removeMoment,
  thenReads,
  thenStarter,
  triggerLabel,
  whenStarter,
  type Card,
  type Deck,
  type DeckEdit,
  type Effect,
  type EffectKind,
  type Moment,
  type Trigger,
  type TriggerKind,
} from '@sap/deck';
import { NORMAL_MODE, modeEffects, withNormal } from './modes';
import { effectLabel, ruleReads, ruleValues } from './rule';

/**
 * The rule cards' timeline (v2.0 step 14c; the canvas's screens 6 and 5's rule markers): a card's moments as rows on its
 * timeline (`momentTimeline`: the start, then by time, then the ones that wait), "Rules · 3 of 12 cards", and the composer:
 * a WHEN and a THEN from the one fixed list (`RULE_WHENS`, `RULE_THENS`), each offered filled from the deck (`whenStarter`,
 * `thenStarter`) and only where it fits (`triggerFits`, `effectFitsTrigger`), their values as chips (numbers the canvas
 * writes, never typed but a said line), once or every time, "Reads as", Try it, Stick it on (`addMoment`, `removeMoment`).
 * Pure: the editor holds every result to the player's check (`tryEdit`).
 */
export interface MomentDraft {
  readonly when: Trigger;
  readonly then: Effect;
  readonly every: boolean;
}

/** One row of the card's timeline: where it sits (0:15, the start, or when it comes), the two pills and the sentence. */
export interface TimelineRow {
  readonly index: number;
  readonly at: string;
  readonly when: string;
  readonly then: string;
  readonly sentence: string;
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const START_AT = 'Start';
export const WAITS_AT = 'Any time';

export function timelineRows(deck: Deck, card: Card): TimelineRow[] {
  return momentTimeline(card).map(({ index, moment, at }) => ({
    index,
    at: at === null ? WAITS_AT : moment.when.on === 'start' ? START_AT : clock(at),
    when: triggerLabel(moment.when, deck, card),
    then: thenReads(moment.then, deck, card, moment.when),
    sentence: momentSentence(moment, deck, card),
  }));
}

/** The touch rules of the things on the card, in plain words (shown beside the rule cards: they act on this card too). */
export function touchLines(deck: Deck, card: Card): string[] {
  const placed = [...new Set(card.put.map((p) => p.of))];
  return placed.flatMap((id) => (deck.things.find((t) => t.id === id)?.touch ?? []).map((r) => ruleReads(deck, { thing: id, other: r.with }, { then: r.then, other: r.other ?? 'stays' })));
}

export const momentOf = (draft: MomentDraft): Moment => (draft.every ? { when: draft.when, then: draft.then, every: true } : { when: draft.when, then: draft.then });
export const draftOf = (moment: Moment): MomentDraft => ({ when: moment.when, then: moment.then, every: !!moment.every });

/** The composer's tiles: the WHENs in the canvas's order (null: nothing on this card it could watch). */
export function whenTiles(deck: Deck, card: Card): Array<{ kind: TriggerKind; label: string; trigger: Trigger | null }> {
  return RULE_WHENS.map((kind) => ({ kind, label: TRIGGER_FEEL[kind].label, trigger: whenStarter(kind, deck, card) }));
}
/** The canvas's six THENs and the box's two first (two a row), the rest behind More. */
export const THEN_GRID: readonly EffectKind[] = RULE_THENS.slice(0, 8);
export const THEN_MORE: readonly EffectKind[] = RULE_THENS.slice(8);
export function thenTiles(deck: Deck, card: Card, when: Trigger): Array<{ kind: EffectKind; label: string; effect: Effect | null }> {
  return RULE_THENS.map((kind) => {
    const effect = kind === 'mode' ? (modeEffects(deck)[0]?.effect ?? null) : thenStarter(kind, deck, card, when);
    return { kind, label: effect ? effectLabel(deck, effect, kind) : EFFECT_FEEL[kind].label, effect };
  });
}

/** A new rule card's start: the first WHEN and THEN this card can take (the canvas's "time reaches 30 s → night falls"). */
export function draftStart(deck: Deck, card: Card, then?: Effect): MomentDraft {
  const when = whenTiles(deck, card).find((t) => t.trigger)?.trigger ?? { on: 'start' };
  const first = then ?? thenTiles(deck, card, when).find((t) => t.effect)?.effect ?? { do: 'win' };
  return { when, then: first, every: false };
}

/** A WHEN picked: its starter, the THEN kept when it still fits (else the first that does). */
export function pickWhen(deck: Deck, card: Card, draft: MomentDraft, trigger: Trigger): MomentDraft {
  const every = draft.every && canRepeat(trigger);
  if (effectFitsTrigger(draft.then.do, trigger.on)) return { ...draft, when: trigger, every };
  return { ...draft, when: trigger, every, then: thenTiles(deck, card, trigger).find((t) => t.effect)?.effect ?? { do: 'win' } };
}

export interface ValueChoice {
  readonly key: string;
  readonly label: string;
  readonly chosen: boolean;
  readonly draft: MomentDraft;
}
export interface ValueRow {
  readonly key: string;
  readonly label: string;
  readonly choices: readonly ValueChoice[];
}

const withSeen = (list: readonly number[], n: number) => [...new Set([...list, n])].sort((a, b) => a - b);
export const SECONDS_CHOICES = [5, 10, 15, 20, 30, 45, 60] as const;
export const REACH_CHOICES = [1, 3, 5, 10, 20, 50] as const;
export const SLOWMO_CHOICES = [1, 2, 3, 5] as const;

/** The WHEN's values as chips: the seconds, which count and the number it reaches, the misses, who touches what. */
export function whenRows(deck: Deck, card: Card, draft: MomentDraft): ValueRow[] {
  const w = draft.when;
  const set = (when: Trigger): MomentDraft => ({ ...draft, when });
  const is = (when: Trigger) => JSON.stringify(when) === JSON.stringify(w);
  const row = (key: string, label: string, options: Array<{ key: string; label: string; when: Trigger }>): ValueRow => ({ key, label, choices: options.map((o) => ({ key: o.key, label: o.label, chosen: is(o.when), draft: set(o.when) })) });
  const placed = [...new Set(card.put.map((p) => p.of))];
  const name = (id: string) => deck.things.find((t) => t.id === id)?.name ?? id;
  const counts = deck.counts ?? [];
  switch (w.on) {
    case 'time':
      return [row('seconds', 'At', withSeen(SECONDS_CHOICES, w.seconds).map((n) => ({ key: String(n), label: `${n} s`, when: { on: 'time', seconds: n } })))];
    case 'count': {
      const role = counts.find((c) => c.id === w.count)?.role;
      const numbers = role === 'lives' || role === 'timer' ? withSeen([0, 1, 2], w.reaches) : withSeen(REACH_CHOICES, w.reaches);
      return [
        row('count', 'Which count', counts.map((c) => ({ key: c.id, label: c.label, when: { on: 'count', count: c.id, reaches: c.role === 'lives' || c.role === 'timer' ? 0 : w.reaches } }))),
        row('reaches', 'Reaches', numbers.map((n) => ({ key: String(n), label: String(n), when: { ...w, reaches: n } }))),
      ];
    }
    case 'miss': {
      const most = card.kind === 'beat' ? (card.misses ?? BEAT_MISSES_DEFAULT) : card.kind === 'ask' ? card.questions.length : 0;
      const times = withSeen([1, 2, 3, 4, 5].filter((n) => n <= most), w.times);
      return [row('times', 'How many', times.map((n) => ({ key: String(n), label: n === 1 ? 'Once' : `${n} times`, when: { on: 'miss', times: n } })))];
    }
    case 'best':
      return [row('count', 'Which count', counts.map((c) => ({ key: c.id, label: c.label, when: { on: 'best', count: c.id } })))];
    case 'touch':
      return [
        row('a', 'Who', placed.map((id) => ({ key: id, label: name(id), when: { on: 'touch', a: id, b: id === w.b ? (placed.find((x) => x !== id) ?? w.b) : w.b } }))),
        row('b', 'Touches', placed.filter((id) => id !== w.a).map((id) => ({ key: id, label: name(id), when: { ...w, b: id } }))),
      ];
    case 'light':
      return [
        row('thing', 'Which light', [...new Set((card.lights ?? []).map((l) => l.thing))].map((id) => ({ key: id, label: name(id), when: { ...w, thing: id } }))),
        row('is', 'When it', [
          { key: 'lit', label: 'Lights up', when: { ...w, is: 'lit' } },
          { key: 'dark', label: 'Goes dark', when: { ...w, is: 'dark' } },
        ]),
      ];
    case 'break':
      return [row('thing', 'Which thing', placed.filter((id) => deck.things.find((t) => t.id === id)?.body.breaks).map((id) => ({ key: id, label: name(id), when: { on: 'break', thing: id } })))];
    case 'start':
      return [];
    default:
      return w satisfies never;
  }
}

/** The THEN's values as chips (the counts, the things, the other cards, the words, the seconds), or a typed line for Say a line. */
export function thenRows(deck: Deck, card: Card, draft: MomentDraft): ValueRow[] | 'line' {
  const t = draft.then;
  const set = (then: Effect): MomentDraft => ({ ...draft, then });
  const is = (then: Effect) => JSON.stringify(then) === JSON.stringify(t);
  const row = (key: string, label: string, options: Array<{ key: string; label: string; effect: Effect }>): ValueRow[] =>
    options.length ? [{ key, label, choices: options.map((o) => ({ key: o.key, label: o.label, chosen: is(o.effect), draft: set(o.effect) })) }] : [];
  switch (t.do) {
    case 'say':
      return 'line';
    case 'go':
      return row(
        'card',
        'Which card',
        deck.cards.flatMap((c, i) => (c.id === card.id ? [] : [{ key: c.id, label: c.name ?? `Card ${i + 1}: ${CARD_KIND_LABELS[c.kind]}`, effect: { do: 'go', card: c.id } as Effect }])),
      );
    case 'slowmo':
      return row('seconds', 'For', withSeen(SLOWMO_CHOICES, t.seconds).map((n) => ({ key: String(n), label: `${n} s`, effect: { do: 'slowmo', seconds: n } })));
    case 'spawner': {
      const name = (id: string) => deck.things.find((x) => x.id === id)?.name ?? id;
      return [
        ...row('spawner', 'Which', (card.spawners ?? []).map((s) => ({ key: s.id, label: name(s.thing), effect: { ...t, spawner: s.id } }))),
        ...row('set', 'Turn it', [
          { key: 'on', label: 'On', effect: { ...t, set: 'on' } },
          { key: 'off', label: 'Off', effect: { ...t, set: 'off' } },
        ]),
      ];
    }
    case 'mode':
      return row('mode', 'Which mode', modeEffects(deck));
    case 'light':
      return [
        ...row('thing', 'Which light', [...new Set((card.lights ?? []).map((l) => l.thing))].map((id) => ({ key: id, label: deck.things.find((x) => x.id === id)?.name ?? id, effect: { ...t, thing: id } }))),
        ...valuesRow(deck, t, set, is, 'set', 'Turn it'),
      ];
    case 'count':
      return valuesRow(deck, t, set, is, 'value', 'Which count');
    case 'open':
    case 'spawn':
      return valuesRow(deck, t, set, is, 'value', 'Which thing');
    default:
      return valuesRow(deck, t, set, is, 'value', EFFECT_FEEL[t.do].label);
  }
}

/** The rule sheet's own values for an effect (14b's `ruleValues`: counts, things, words), as one row. */
function valuesRow(deck: Deck, t: Effect, set: (e: Effect) => MomentDraft, is: (e: Effect) => boolean, key: string, label: string): ValueRow[] {
  const values = ruleValues(deck, { thing: '', other: '' }, t);
  if (!Array.isArray(values) || !values.length) return [];
  return [{ key, label, choices: values.map((v) => ({ key: v.key, label: v.label, chosen: is(v.effect), draft: set(v.effect) })) }];
}

/** Whether a WHEN can come again (a moment at the start or at a time comes once: `validateDeck`). */
export const canRepeat = (when: Trigger) => when.on !== 'start' && when.on !== 'time';

/** "Once" / "Every time" (a rule card fires once a run unless it repeats). */
export const HOW_OFTEN = [
  { key: 'once', label: 'Once', every: false },
  { key: 'every', label: 'Every time', every: true },
] as const;

/**
 * The rule card stuck on: a new one at the timeline's end (`index` null), or rule card `index` replaced in place; refused
 * past the cap or where it does not fit, in plain words. A switch back to a thing's Normal mode writes that mode first.
 */
export function withMoment(deck: Deck, cardId: string, index: number | null, draft: MomentDraft): DeckEdit {
  const ready = withNormal(deck, draft.then);
  const moment = momentOf(draft);
  if (index === null) return addMoment(ready, cardId, moment);
  const out = removeMoment(ready, cardId, index);
  if (!out.ok) return out;
  const added = addMoment(out.deck, cardId, moment);
  if (!added.ok) return added;
  const card = added.deck.cards.find((c) => c.id === cardId) as Card;
  const moments = [...(card.moments ?? [])];
  const last = moments.pop() as Moment;
  moments.splice(index, 0, last);
  card.moments = moments;
  return added;
}

/** Rule card `index` taken off its card. */
export const withoutMoment = (deck: Deck, cardId: string, index: number): DeckEdit => removeMoment(deck, cardId, index);

/**
 * "Try it from the moment": the card played with the rule card brought forward to its first second (a WHEN that waits for
 * a time, a count, a miss, a best, a light or a break comes at 1 s), so five seconds of the world show what it does; a touch
 * and the start come as they are. A copy for the world, never saved.
 */
export function tryMoment(deck: Deck, cardId: string, index: number | null, draft: MomentDraft): DeckEdit {
  // (A moment at a time comes once: a repeating one is tried once.)
  const soon: MomentDraft = draft.when.on === 'touch' || draft.when.on === 'start' ? draft : { ...draft, when: { on: 'time', seconds: 1 }, every: false };
  return withMoment(deck, cardId, index, soon);
}

/** Whether `effect` switches a thing back to its Normal mode (the sheet reads it "turn the frog back to normal"). */
export const isNormal = (effect: Effect) => effect.do === 'mode' && effect.mode === NORMAL_MODE;
