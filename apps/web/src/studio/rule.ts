import {
  CARD_KIND_LABELS,
  DARKNESS_WORDS,
  EFFECT_FEEL,
  FATE_FEEL,
  LIGHT_SETS,
  MUSIC_WORDS,
  OTHER_FATES,
  SPEED_CHANGES,
  TIME_OF_DAY_WORDS,
  TOUCH_EFFECTS,
  capital,
  cardHeroOf,
  effectReads,
  readerOf,
  thenStarter,
  type Card,
  type Deck,
  type Effect,
  type EffectKind,
  type OtherFate,
  type Thing,
  type TouchRule,
} from '@sap/deck';
import { modeEffects, withNormal } from './modes';

/**
 * Screen B, "Pinch two things: a rule" (v2.0 step 14b): two fingers on two things (or the tray's Touch "+") make a touch
 * rule, "When Frog touches Coin…", picked from the ONE fixed list every touch shares (`TOUCH_EFFECTS`: the canvas's eight
 * first, then the rest), each effect with the value the deck can give it (`thenStarter`), what becomes of the other thing
 * (`OTHER_FATES`), and the rule in plain words. Pure: the editor holds the result to the player's check (`tryEdit`).
 */
export type TouchEffectKind = (typeof TOUCH_EFFECTS)[number];
/** The canvas's eight, in its order: "+1 homework, Ouch, Bounce, Carry it, Open a door, Say a line, Go to a card, Win". */
export const RULE_GRID: readonly TouchEffectKind[] = TOUCH_EFFECTS.slice(0, 8);
/** The rest of the list, behind "More". */
export const RULE_MORE: readonly TouchEffectKind[] = TOUCH_EFFECTS.slice(8);

export interface RulePair {
  /** The thing that wears the rule ("When Frog touches…"). */
  readonly thing: string;
  /** The other thing ("…Coin"). */
  readonly other: string;
}
export interface RuleDraft {
  readonly then: Effect;
  readonly other: OtherFate;
}
export interface RuleEffect {
  readonly kind: TouchEffectKind;
  readonly label: string;
  /** The effect as the deck would first offer it (null: nothing here it could name, e.g. Go to a card with one card). */
  readonly effect: Effect | null;
}
export interface RuleValue {
  readonly key: string;
  readonly label: string;
  readonly effect: Effect;
}

/**
 * The first card that places `thing` (else the game's first): where a rule's values come from. Since 14c the card picked
 * in the deck row comes first when it places the thing (`prefer`).
 */
export const cardOf = (deck: Deck, thing: string, prefer?: string | null): Card =>
  deck.cards.find((c) => c.id === prefer && c.put.some((p) => p.of === thing)) ?? deck.cards.find((c) => c.put.some((p) => p.of === thing)) ?? (deck.cards[0] as Card);

/**
 * Which of two pinched things wears the rule: the card's hero (the player's own), else the one with a Control or Counts tray
 * (also the player's), else the first finger's. "When Frog touches Coin", never "When Coin touches Frog".
 */
export function pairOf(deck: Deck, a: string, b: string): RulePair {
  const card = cardOf(deck, a);
  const hero = cardHeroOf(deck, card)?.id;
  if (hero === b) return { thing: b, other: a };
  if (hero === a) return { thing: a, other: b };
  const own = (id: string) => {
    const t = deck.things.find((x) => x.id === id);
    return !!(t?.control?.length || t?.counts?.length);
  };
  if (own(b) && !own(a)) return { thing: b, other: a };
  return { thing: a, other: b };
}

const thingOf = (deck: Deck, id: string): Thing | undefined => deck.things.find((t) => t.id === id);
const nameOf = (deck: Deck, id: string) => thingOf(deck, id)?.name ?? id;

/** "When Frog touches Coin…" (the sheet's head). */
export const ruleTitle = (deck: Deck, pair: RulePair) => `When ${nameOf(deck, pair.thing)} touches ${nameOf(deck, pair.other)}…`;
/** "And the coin" (the fates' row). */
export const fateTitle = (deck: Deck, pair: RulePair) => `And the ${readerOf(deck).single(pair.other)}`;

/** A count effect's label: "+1" for the score, "+1 Coins", "−1 Lives". */
function countLabel(deck: Deck, effect: Extract<Effect, { do: 'count' }>): string {
  const c = deck.counts?.find((x) => x.id === effect.count);
  const n = effect.by >= 0 ? `+${effect.by}` : `−${-effect.by}`;
  return c && c.role !== 'score' ? `${n} ${c.label}` : n;
}

/** The label an effect wears on its tile: its feel word, a count its `+1 …`. */
export function effectLabel(deck: Deck, effect: Effect | null, kind: EffectKind): string {
  if (effect?.do === 'count') return countLabel(deck, effect);
  return EFFECT_FEEL[kind].label;
}

/** The rule's tiles: every touch effect, each with the value this deck would give it first. */
export function ruleEffects(deck: Deck, pair: RulePair): RuleEffect[] {
  const card = cardOf(deck, pair.thing);
  const when = { on: 'touch', a: pair.thing, b: pair.other } as const;
  return TOUCH_EFFECTS.map((kind) => {
    let effect = thenStarter(kind, deck, card, when);
    // "Open a door" opens the other thing by default (the pinched door), not the card's first.
    if (effect?.do === 'open') effect = { do: 'open', thing: pair.other };
    return { kind, label: effectLabel(deck, effect, kind), effect };
  });
}

const DARKNESS_LABELS: Readonly<Record<(typeof DARKNESS_WORDS)[number], string>> = { none: 'Bright', dim: 'Dim', dark: 'Dark', black: 'Pitch black' };
const LIGHT_LABELS: Readonly<Record<(typeof LIGHT_SETS)[number], string>> = { on: 'On', off: 'Off', toggle: 'On or off' };

/**
 * The values an effect can take here, as chips under the grid (null: it has none to pick, or a typed line for `say`): the
 * deck's counts (+1 each, −1 for lives), its things, its other cards, the words of a sky, a speed, a music, a darkness.
 */
export function ruleValues(deck: Deck, pair: RulePair, effect: Effect): RuleValue[] | 'line' | null {
  const others = deck.things.filter((t) => t.id !== pair.thing);
  switch (effect.do) {
    case 'say':
      return 'line';
    case 'count':
      return (deck.counts ?? []).flatMap((c) => {
        const up: Effect = { do: 'count', count: c.id, by: 1 };
        const values: RuleValue[] = [{ key: `${c.id}+1`, label: countLabel(deck, up as Extract<Effect, { do: 'count' }>), effect: up }];
        if (c.role === 'lives') {
          const down: Effect = { do: 'count', count: c.id, by: -1 };
          values.push({ key: `${c.id}-1`, label: countLabel(deck, down as Extract<Effect, { do: 'count' }>), effect: down });
        }
        return values;
      });
    case 'open':
      return others.map((t) => ({ key: t.id, label: t.name, effect: { do: 'open', thing: t.id } }));
    case 'spawn':
      return others.map((t) => ({ key: t.id, label: t.name, effect: { do: 'spawn', thing: t.id } }));
    case 'go': {
      const from = cardOf(deck, pair.thing);
      return deck.cards.flatMap((c, i) => (c.id === from.id ? [] : [{ key: c.id, label: c.name ?? `Card ${i + 1} · ${CARD_KIND_LABELS[c.kind]}`, effect: { do: 'go', card: c.id } as Effect }]));
    }
    case 'speed':
      return SPEED_CHANGES.map((w) => ({ key: w, label: capital(w), effect: { do: 'speed', to: w } }));
    case 'sky':
      return TIME_OF_DAY_WORDS.map((w) => ({ key: w, label: capital(w), effect: { do: 'sky', to: w } }));
    case 'music':
      return MUSIC_WORDS.map((w) => ({ key: w, label: capital(w), effect: { do: 'music', to: w } }));
    case 'darkness':
      return DARKNESS_WORDS.map((w) => ({ key: w, label: DARKNESS_LABELS[w], effect: { do: 'darkness', to: w } }));
    case 'light':
      return LIGHT_SETS.map((w) => ({ key: w, label: LIGHT_LABELS[w], effect: { ...effect, set: w } }));
    case 'mode':
      // v2.0 step 14c: every moded thing's modes and its Normal (written when a rule switches back to it).
      return modeEffects(deck);
    default:
      return null;
  }
}

/** Whether two effects are the same choice (the chip to press). */
export const sameEffect = (a: Effect, b: Effect) => JSON.stringify(a) === JSON.stringify(b);

/** The pair's rule as it stands (the first rule `thing` wears for `other`), else the deck's first offer. */
export function ruleStart(deck: Deck, pair: RulePair): RuleDraft {
  const worn = thingOf(deck, pair.thing)?.touch?.find((r) => r.with === pair.other);
  if (worn) return { then: worn.then, other: worn.other ?? 'stays' };
  const first = ruleEffects(deck, pair).find((e) => e.effect)?.effect ?? { do: 'ouch' };
  // A pickup vanishes; anything else stays (the canvas's "+1 … and the coin disappears").
  return { then: first, other: first.do === 'count' ? 'vanishes' : 'stays' };
}

/** The fates' chips: "Disappears", "Stays", "Comes back", "Follows you". */
export const FATE_CHOICES = OTHER_FATES.map((f) => ({ key: f, label: FATE_FEEL[f].label }));

/** The rule in plain words, as `thingSentence` reads a touch: "Coins give +1 and vanish." */
export function ruleReads(deck: Deck, pair: RulePair, draft: RuleDraft): string {
  const at = readerOf(deck);
  const tail = [effectReads(draft.then, deck), FATE_FEEL[draft.other].reads].filter(Boolean).join(' ');
  return `When ${nameOf(deck, pair.thing)} touches ${at.one(pair.other)}: ${at.many(pair.other)} ${tail}.`;
}

/** The deck with the pair's rule set (the first rule for that pair replaced, its face kept; else a new one). A copy. */
export function withRule(deck: Deck, pair: RulePair, draft: RuleDraft): Deck {
  const next = structuredClone(withNormal(deck, draft.then));
  const thing = next.things.find((t) => t.id === pair.thing);
  if (!thing) return next;
  const rules = [...(thing.touch ?? [])];
  const at = rules.findIndex((r) => r.with === pair.other);
  const rule: TouchRule = { with: pair.other, then: structuredClone(draft.then) };
  if (draft.other !== 'stays') rule.other = draft.other;
  const face = at >= 0 ? rules[at]?.face : undefined;
  if (face) rule.face = face;
  if (at >= 0) rules[at] = rule;
  else rules.push(rule);
  thing.touch = rules;
  return next;
}
