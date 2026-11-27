import { cardHeroOf, nextCardOf } from './deck';
import type { Card, Count, Deck, Dials, Effect, Goal, Moment, Spawner, Trigger } from './schema';
import { BACKDROP_FEEL, BEGIN_FEEL, CAMERA_FEEL, DRIFT_FEEL, EFFECT_FEEL, GAP_FEEL, andList, capital, fillReads, lowerName, modeThenReads, readerOf, type Feel, type ReadingDeck } from './trays';
import {
  ASK_STYLES,
  BACKDROP_WORDS,
  BEAT_MISSES_DEFAULT,
  BEGIN_WORDS,
  BOUNCE_WORDS,
  CAMERA_WORDS,
  CAPS,
  CARD_KIND_HINTS,
  CARD_KIND_LABELS,
  CARD_KINDS,
  CHAOS_WORDS,
  DARKNESS_WORDS,
  DIALS,
  DIAL_LABELS,
  clampDial,
  dialCustomOf,
  dialNumberLabel,
  DRIFT_WORDS,
  EDGE_WORDS,
  EFFECT_KINDS,
  GAP_WORDS,
  GOAL_KINDS,
  GRAVITY_WORDS,
  MISS_CARDS,
  PLATFORM_WORDS,
  POWER_WORDS,
  RELOAD_WORDS,
  RHYTHM_WORDS,
  SCROLLS,
  SPAWN_FROM,
  SPEED_WORDS,
  TIER_LABELS,
  TIME_OF_DAY_WORDS,
  TIMER_WORDS,
  TRIGGER_KINDS,
  WINDOW_WORDS,
  type AskStyle,
  type CardKind,
  type Dial,
  type DriftWord,
  type EdgeWord,
  type EffectKind,
  type GoalKind,
  type PlatformWord,
  type PowerWord,
  type ReloadWord,
  type RhythmWord,
  type Scroll,
  type SpawnFrom,
  type Tier,
  type TimerWord,
  type TriggerKind,
  type WindowWord,
} from './vocabulary';

/**
 * Cards and Moments as the creator's vocabulary (v2.0 step 12, `crlevel`): a game is a DECK of up to eight cards (fifty in
 * the Studio tier) of the seven kinds; things and counts travel from card to card; each card has a timeline of MOMENTS, the
 * rule cards "when this, then that" from one fixed list (the canvas's screen 6: "The list is fixed on purpose: every card is
 * tested and safe"). This file gives every card word, trigger, goal, dial and spawner word its feel words in step 11's
 * `Feel {label, reads}` shape, says which rule cards fit which card, reads a moment, a card and a deck in plain words (the
 * canvas's screens D, F and 6: "Card 1 of 4 · Run", "When coins reach 10, go to the quiz", "Your frog, your coins and your
 * rules travel with you from card to card"), and holds the small editing rules a deck keeps under its caps. Plain TS like
 * `trays.ts` (the door `@sap/deck/cards`, and the index): the schema's types come in as types only.
 *
 * Numbers a creator typed (seconds, a count's number, the misses, the shots) read as they are, like a count's `+n` in step
 * 11; a pill (`label`) never carries one.
 */

const feel = (label: string, reads: string = label.toLowerCase()): Feel => ({ label, reads });

// ---------------------------------------------------------------------------------------------
// The cards: each kind and each kind's own words
// ---------------------------------------------------------------------------------------------
/** A card kind's pill and what it is (the canvas's "Add a card: six kinds, any order", Dress the boxes' seventh). */
export const CARD_KIND_FEEL: Readonly<Record<CardKind, Feel>> = Object.fromEntries(CARD_KINDS.map((k) => [k, feel(CARD_KIND_LABELS[k], CARD_KIND_HINTS[k])])) as Record<CardKind, Feel>;
/** A Run card's way: the world goes past the hero, who runs that way (right, the default, reads nothing). */
export const SCROLL_FEEL: Readonly<Record<Scroll, Feel>> = { right: feel('Runs right', ''), left: feel('Runs left', 'runs to the left'), up: feel('Climbs', 'climbs up'), down: feel('Drops down', 'goes down') };
/** An Arena card's edges (walls, the default, reads nothing). */
export const EDGE_FEEL: Readonly<Record<EdgeWord, Feel>> = { walls: feel('Walls', ''), wrap: feel('Wraps round', 'wraps round at the edges'), open: feel('Open edges', 'open at the edges') };
/** An Aim card's pull. */
export const POWER_FEEL: Readonly<Record<PowerWord, Feel>> = { gentle: feel('Gentle pull', 'a gentle pull'), normal: feel('Normal pull', ''), mighty: feel('Mighty pull', 'a mighty pull') };
/** v2.0 step 18: where an Aim card's next shot waits (the start, the default, reads nothing). */
export const RELOAD_FEEL: Readonly<Record<ReloadWord, Feel>> = { start: feel('From the start', ''), rest: feel('Where it lies', 'each shot from where the last one stopped') };
/** A Beat card's window. */
export const WINDOW_FEEL: Readonly<Record<WindowWord, Feel>> = { forgiving: feel('Forgiving', 'a forgiving beat'), normal: feel('Normal', ''), strict: feel('Strict', 'a strict beat') };
/** An Ask card's clock per question. */
export const TIMER_FEEL: Readonly<Record<TimerWord, Feel>> = { none: feel('No clock', ''), calm: feel('Calm clock', 'a calm clock'), quick: feel('Quick clock', 'a quick clock') };
/** An Ask card's answers: pills, or platforms you jump onto (the canvas's screen F). */
export const ASK_STYLE_FEEL: Readonly<Record<AskStyle, Feel>> = { tap: feel('Tap the answer', 'answers you tap'), jump: feel('Jump on it', 'answers you jump onto') };
/** v2.0 step 18: an Ask card's platforms (solid, the default, reads nothing). */
export const PLATFORM_FEEL: Readonly<Record<PlatformWord, Feel>> = { solid: feel('Solid', ''), through: feel('Jump up through', 'jump up through the answers and land on one') };
/** How a card is won (the canvas's screen 2 Goal row: Survive, Collect, Reach; Clear for "boss down"). */
export const GOAL_FEEL: Readonly<Record<GoalKind, Feel>> = { survive: feel('Survive', 'survive {seconds} s'), collect: feel('Collect', 'bring {count} to {to}'), reach: feel('Reach', 'reach {thing}'), clear: feel('Clear', 'clear every {thing}') };

/** One closed list of a card's words: the field, the kinds that have it, its words and each word's feel. */
export interface CardPart {
  readonly part: string;
  readonly kinds: ReadonlyArray<CardKind>;
  readonly words: ReadonlyArray<string>;
  readonly feel: Readonly<Record<string, Feel>>;
}
const EVERY_CARD = CARD_KINDS;
/** The card words that are a word from a list (the box's scroll, edges, power, window, timer, ask style, begin, camera, backdrop; the goal). */
export const CARD_WORDS: ReadonlyArray<CardPart> = [
  { part: 'scroll', kinds: ['run'], words: SCROLLS, feel: SCROLL_FEEL },
  { part: 'camera', kinds: ['run', 'arena', 'aim'], words: CAMERA_WORDS, feel: CAMERA_FEEL },
  { part: 'edges', kinds: ['arena'], words: EDGE_WORDS, feel: EDGE_FEEL },
  { part: 'power', kinds: ['aim'], words: POWER_WORDS, feel: POWER_FEEL },
  { part: 'reload', kinds: ['aim'], words: RELOAD_WORDS, feel: RELOAD_FEEL },
  { part: 'window', kinds: ['beat'], words: WINDOW_WORDS, feel: WINDOW_FEEL },
  { part: 'style', kinds: ['ask'], words: ASK_STYLES, feel: ASK_STYLE_FEEL },
  { part: 'timer', kinds: ['ask'], words: TIMER_WORDS, feel: TIMER_FEEL },
  { part: 'platforms', kinds: ['ask'], words: PLATFORM_WORDS, feel: PLATFORM_FEEL },
  { part: 'begin', kinds: EVERY_CARD, words: BEGIN_WORDS, feel: BEGIN_FEEL },
  { part: 'backdrop', kinds: EVERY_CARD, words: BACKDROP_WORDS, feel: BACKDROP_FEEL },
  { part: 'goal', kinds: EVERY_CARD, words: GOAL_KINDS, feel: GOAL_FEEL },
];
/**
 * The card words that are a number, a switch or a reference (a count, a card): each with one feel word whose reading takes
 * the creator's own value (`{n}`, `{counts}`, `{card}`).
 */
/** v2.0 step 13: an Ask card with `pass: 0` (every question played, won at the end whatever the answers: a converted v1 quiz). */
export const PLAY_THROUGH_READS = 'every question played';

export const CARD_STICKERS = {
  screens: { kinds: ['run', 'arena'], feel: feel('Screens', '{n} screens long') },
  shots: { kinds: ['aim'], feel: feel('Shots', '{n} shots') },
  lanes: { kinds: ['beat'], feel: feel('Lanes', '{n} lanes') },
  misses: { kinds: ['beat'], feel: feel('Misses', 'lost at {n} misses') },
  notes: { kinds: ['beat'], feel: feel('Notes', 'the notes are {things}') },
  pass: { kinds: ['ask'], feel: feel('Right to pass', '{n} right to pass') },
  asker: { kinds: ['ask'], feel: feel('Asked by', 'asked by {thing}') },
  limit: { kinds: EVERY_CARD, feel: feel('Clock', 'lost after {n} s') },
  retry: { kinds: EVERY_CARD, feel: feel('Try again', 'a loss starts it again') },
  reset: { kinds: EVERY_CARD, feel: feel('Starts afresh', '{counts} {start} afresh') },
  next: { kinds: EVERY_CARD, feel: feel('Then', 'then {card}') },
} as const satisfies Record<string, { kinds: ReadonlyArray<CardKind>; feel: Feel }>;

// ---------------------------------------------------------------------------------------------
// The dials (the canvas's screen E: feel, not numbers; Lite's Chill · Normal · Hectic)
// ---------------------------------------------------------------------------------------------
export const DIAL_FEEL: Readonly<Record<Dial, Readonly<Record<string, Feel>>>> = {
  gravity: { none: feel('No gravity'), floaty: feel('Floaty'), normal: feel('Normal', ''), heavy: feel('Heavy', 'heavy gravity') },
  speed: { chill: feel('Chill'), normal: feel('Normal', ''), hectic: feel('Hectic') },
  timeOfDay: { dawn: feel('Dawn', 'at dawn'), day: feel('Day', ''), dusk: feel('Dusk', 'at dusk'), night: feel('Night', 'at night') },
  bounce: { none: feel('No bounce'), some: feel('Some bounce', ''), bouncy: feel('Bouncy'), rubber: feel('Rubber', 'rubbery') },
  chaos: { calm: feel('Calm', ''), some: feel('Some chaos', 'a bit wild'), wild: feel('Wild') },
  darkness: { none: feel('Bright', ''), dim: feel('Dim'), dark: feel('Dark'), black: feel('Pitch black') },
};
/** The dials' words as they read, in the dials' order, the defaults left out: "floaty, hectic, at night". */
export function dialsReads(dials: Dials | undefined): string[] {
  if (!dials) return [];
  // v2.0 step 29: a custom number reads as its figure ("gravity 1.6x", "at 7:00", "darkness 40%"), the word beside it left out.
  return DIALS.map((d) => {
    const custom = dialCustomOf(dials as Readonly<Record<string, unknown>>, d);
    if (custom !== null) {
      const figure = dialNumberLabel(d, clampDial(d, custom));
      return d === 'timeOfDay' ? `at ${figure}` : `${DIAL_LABELS[d].toLowerCase()} ${figure}`;
    }
    return dials[d] ? (DIAL_FEEL[d][dials[d] as string]?.reads ?? '') : '';
  }).filter(Boolean);
}
/** Every dial's list, as `TRAY_WORDS` has the trays' (the table the tests walk). */
export const DIAL_PARTS: ReadonlyArray<{ readonly dial: Dial; readonly words: ReadonlyArray<string> }> = [
  { dial: 'gravity', words: GRAVITY_WORDS },
  { dial: 'speed', words: SPEED_WORDS },
  { dial: 'timeOfDay', words: TIME_OF_DAY_WORDS },
  { dial: 'bounce', words: BOUNCE_WORDS },
  { dial: 'chaos', words: CHAOS_WORDS },
  { dial: 'darkness', words: DARKNESS_WORDS },
];

// ---------------------------------------------------------------------------------------------
// Spawners
// ---------------------------------------------------------------------------------------------
export const SPAWN_FROM_FEEL: Readonly<Record<SpawnFrom, Feel>> = {
  right: feel('From the right', 'come in from the right'),
  left: feel('From the left', 'come in from the left'),
  top: feel('From above', 'fall from above'),
  bottom: feel('From below', 'come up from below'),
  anywhere: feel('Anywhere', 'turn up anywhere'),
  here: feel('Right here', 'come from one spot'),
};
export const RHYTHM_FEEL: Readonly<Record<RhythmWord, Feel>> = { rarely: feel('Rarely'), 'now-and-then': feel('Now and then'), often: feel('Often'), nonstop: feel('Non-stop', 'non-stop') };
/** A spawner's lists (the gap's and drift's feel words are step 11's `BESIDE_WORDS`). */
export const SPAWNER_WORDS: ReadonlyArray<{ readonly part: string; readonly words: ReadonlyArray<string>; readonly feel: Readonly<Record<string, Feel>> }> = [
  { part: 'from', words: SPAWN_FROM, feel: SPAWN_FROM_FEEL },
  { part: 'rhythm', words: RHYTHM_WORDS, feel: RHYTHM_FEEL },
  { part: 'gap', words: GAP_WORDS, feel: GAP_FEEL },
  { part: 'drift', words: DRIFT_WORDS, feel: DRIFT_FEEL },
];
export const SPAWNER_STICKERS = {
  beat: feel('On your beat'),
  lane: feel('One lane', 'on one lane'),
  gate: feel('Gate', 'with {thing} in the gap'),
  cap: feel('At most', 'at most {n} at once'),
  on: feel('Starts off', 'waiting to be switched on'),
} as const satisfies Record<string, Feel>;

// ---------------------------------------------------------------------------------------------
// Moments: "when this" (the triggers) and the fixed list
// ---------------------------------------------------------------------------------------------
/** A trigger's pill (the WHEN row before its value) and its reading as a sentence's opening clause, `{slots}` from the rule. */
export const TRIGGER_FEEL: Readonly<Record<TriggerKind, Feel>> = {
  start: feel('The card starts', 'at the start'),
  time: feel('Time reaches', 'at {seconds} s'),
  count: feel('Count reaches', 'when {count} {reach} {n}'),
  touch: feel('Touches', 'when {a} touches {b}'),
  light: feel('Lit or dark', 'when {thing} {is}'),
  best: feel('Beats your best', 'when your {count} {beat} your best'),
  break: feel('Breaks', 'when {thing} breaks'),
  miss: feel('You miss', 'when you miss {n}'),
};
/**
 * The fixed list, in the canvas's order (screen 6: WHEN time reaches 30 s · coins reach 10 · you miss 3 · score beats your
 * best · hero touches a spring; THEN night falls · everything gets faster · slow motion for 3 s · a boss appears · the music
 * changes · you win), the box's light and switch card next, then the rest of the one list of effects a touch rule shares.
 */
export const RULE_WHENS: ReadonlyArray<TriggerKind> = ['time', 'count', 'miss', 'best', 'touch', 'start', 'light', 'break'];
export const RULE_THENS: ReadonlyArray<EffectKind> = ['sky', 'speed', 'slowmo', 'spawn', 'music', 'win', 'light', 'go', 'darkness', 'count', 'say', 'lose', 'spawner', 'mode', 'ouch', 'bounce', 'open', 'carry', 'solid'];

/** The effects that act on what a touch meets (`solid` makes it a floor, `carry` lifts it): only a touch rule card runs them. */
export const TOUCHED_EFFECTS = ['solid', 'carry'] as const satisfies ReadonlyArray<EffectKind>;
/** The card kinds a trigger can fire on (`miss` on the cards with misses; every other on any card). */
export const TRIGGER_CARDS: Readonly<Record<TriggerKind, ReadonlyArray<CardKind>>> = Object.fromEntries(TRIGGER_KINDS.map((t): [TriggerKind, ReadonlyArray<CardKind>] => [t, t === 'miss' ? MISS_CARDS : CARD_KINDS])) as Record<TriggerKind, ReadonlyArray<CardKind>>;
export const triggerFits = (trigger: TriggerKind, kind: CardKind): boolean => TRIGGER_CARDS[trigger].includes(kind);
export const effectFitsTrigger = (effect: EffectKind, trigger: TriggerKind): boolean => !(TOUCHED_EFFECTS as readonly string[]).includes(effect) || trigger === 'touch';
/** Whether a rule card fits a card of that kind: its trigger fires there and its effect has what it acts on. */
export const momentFits = (moment: Pick<Moment, 'when' | 'then'>, kind: CardKind): boolean => triggerFits(moment.when.on, kind) && effectFitsTrigger(moment.then.do, moment.when.on);
/** Every (trigger, effect) pair that fits some card: the moments' pairwise schedule (`randomCardDeck`). */
export const MOMENT_PAIRS: ReadonlyArray<readonly [TriggerKind, EffectKind]> = TRIGGER_KINDS.flatMap((t) => EFFECT_KINDS.filter((e) => effectFitsTrigger(e, t)).map((e) => [t, e] as const));

// ---------------------------------------------------------------------------------------------
// Reading a moment
// ---------------------------------------------------------------------------------------------
type R = ReturnType<typeof readerOf>;
const an = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
const SINGULAR: Readonly<Record<string, string>> = { screens: 'screen', shots: 'shot', lanes: 'lane', misses: 'miss', questions: 'question', pages: 'page', endings: 'ending', looks: 'look', cards: 'card' };
/** "3 shots", "one shot": a creator's number with its noun. */
const many = (n: number, plural: string) => (n === 1 ? `one ${SINGULAR[plural] ?? plural}` : `${n} ${plural}`);
/** A reading template with `{n}` filled, its noun singular for one: "{n} shots" → "one shot". */
const nReads = (template: string, n: number) => (n === 1 ? template.replace(/\{n\} (\w+)/, (_, noun: string) => `one ${SINGULAR[noun] ?? noun}`) : fillReads(template, { n: String(n) }));
/** A count's label reads as many ("Coins", "Lives", "Right answers") or one ("Score", "Homework eaten", "Progress"). */
const pluralLabel = (label: string) => /[^s]s$/i.test(label.trim().split(' ').pop() ?? '');
const seconds = (s: number) => `${Math.round(s * 100) / 100}`;

/** What a reading of a moment needs: the deck (names, counts, cards) and, when known, the card it is on. */
interface At {
  r: R;
  deck: ReadingDeck | undefined;
  card: Card | undefined;
}
function atOf(deck: ReadingDeck | undefined, card: Card | undefined): At {
  return { r: readerOf(deck), deck, card };
}
const countLabel = (at: At, id: string) => lowerName(at.r.count(id)?.label ?? id);
/** The card's hero (the first placed thing with a Control). */
const heroOf = (at: At) => (at.card && at.deck?.things ? cardHeroOf({ things: at.deck.things }, at.card) : undefined);
/** A thing in a sentence: "the frog" (the card's hero, or the one copy placed and nothing spawning more), else "a coin". */
function art(at: At, id: string): string {
  const name = at.r.single(id);
  if (heroOf(at)?.id === id) return `the ${name}`;
  const card = at.card;
  if (card) {
    const copies = card.put.filter((p) => p.of === id).length;
    const spawned = (card.spawners ?? []).some((s) => s.thing === id || s.gate === id) || (card.moments ?? []).some((m) => m.then.do === 'spawn' && m.then.thing === id);
    if (copies === 1 && !spawned) return `the ${name}`;
  }
  return `${an(name)} ${name}`;
}
/** A thing named bare in a pill: "hero touches a spring" (the canvas's chip). */
const bare = (at: At, id: string) => at.r.single(id);
/** A card named in a sentence: its name ("the test"), else "the Ask card"; the card it is on, "this card". */
function cardRef(at: At, id: string): string {
  if (at.card?.id === id) return 'this card';
  return at.r.card(id);
}

/** A trigger as the WHEN pill reads with its values (the canvas's "time reaches 30 s", "coins reach 10", "hero touches a spring"). */
export function triggerLabel(when: Trigger, deck?: ReadingDeck, card?: Card): string {
  const at = atOf(deck, card);
  switch (when.on) {
    case 'start':
      return 'the card starts';
    case 'time':
      return `time reaches ${seconds(when.seconds)} s`;
    case 'count': {
      const label = countLabel(at, when.count);
      return `${label} ${pluralLabel(label) ? 'reach' : 'reaches'} ${when.reaches}`;
    }
    case 'touch':
      return `${bare(at, when.a)} touches ${art(at, when.b)}`;
    case 'light':
      return `${bare(at, when.thing)} ${when.is === 'lit' ? 'lights up' : 'goes dark'}`;
    case 'best': {
      const label = countLabel(at, when.count);
      return `${label} ${pluralLabel(label) ? 'beat' : 'beats'} your best`;
    }
    case 'break':
      return `${art(at, when.thing)} breaks`;
    case 'miss':
      return when.times === 1 ? 'you miss once' : `you miss ${when.times}`;
    default:
      return when satisfies never;
  }
}

/** A trigger as a sentence's opening clause: "at 30 s", "when coins reach 10", "when the frog touches a spring". */
export function triggerReads(when: Trigger, deck?: ReadingDeck, card?: Card): string {
  const at = atOf(deck, card);
  const t = TRIGGER_FEEL[when.on].reads;
  switch (when.on) {
    case 'time':
      return fillReads(t, { seconds: seconds(when.seconds) });
    case 'touch':
      return fillReads(t, { a: art(at, when.a), b: art(at, when.b) });
    case 'light':
      return fillReads(t, { thing: art(at, when.thing), is: when.is === 'lit' ? 'lights up' : 'goes dark' });
    case 'break':
      return fillReads(t, { thing: art(at, when.thing) });
    case 'best': {
      const label = countLabel(at, when.count);
      return fillReads(t, { count: label, beat: pluralLabel(label) ? 'beat' : 'beats' });
    }
    case 'miss':
      return when.times === 1 ? 'when you miss once' : fillReads(t, { n: String(when.times) });
    case 'count':
    case 'start':
      return when.on === 'start' ? t : `when ${triggerLabel(when, deck, card)}`;
    default:
      return when satisfies never;
  }
}

const SKY_READS: Readonly<Record<string, string>> = { dawn: 'dawn breaks', day: 'the day comes back', dusk: 'dusk falls', night: 'night falls' };
const DARKNESS_READS: Readonly<Record<string, string>> = { none: 'the light comes back', dim: 'it gets dim', dark: 'it gets dark', black: 'it goes pitch black' };
const MUSIC_READS: Readonly<Record<string, string>> = { silent: 'the music stops', calm: 'calm music plays', driving: 'driving music plays', spooky: 'spooky music plays', party: 'party music plays' };
const LIGHT_READS: Readonly<Record<string, string>> = { on: 'comes on', off: 'goes out', toggle: 'switches' };

/**
 * An effect as the THEN of a rule card, standing on its own (the canvas's "night falls", "everything gets faster", "slow
 * motion for 3 s", "a boss appears", "you win"); a touch's own reading is step 11's `effectReads` ("give +1"). `when` names
 * the touching pair an effect acts on (a bounce, a hurt, a floor, a lift); else it acts on the card's hero.
 */
export function thenReads(then: Effect, deck?: ReadingDeck, card?: Card, when?: Trigger): string {
  const at = atOf(deck, card);
  const touch = when?.on === 'touch' ? when : undefined;
  const hero = heroOf(at);
  const subject = touch ? art(at, touch.a) : hero ? art(at, hero.id) : 'you';
  const verb = (one: string, you: string) => `${subject} ${subject === 'you' ? you : one}`;
  switch (then.do) {
    case 'count': {
      const label = countLabel(at, then.count);
      if (then.by === 0) return `${label} ${pluralLabel(label) ? 'stay' : 'stays'} as ${pluralLabel(label) ? 'they are' : 'it is'}`;
      return `${label} ${pluralLabel(label) ? 'go' : 'goes'} ${then.by > 0 ? 'up' : 'down'} by ${Math.abs(then.by)}`;
    }
    case 'ouch':
      return verb('gets hurt', 'get hurt');
    case 'bounce':
      return verb('bounces', 'bounce');
    case 'carry':
      return touch ? `${art(at, touch.a)} picks up ${art(at, touch.b)}` : verb('carries it', 'carry it');
    case 'solid': {
      const who = touch ? art(at, touch.b) : 'it';
      return then.while ? `${who} holds you up while ${then.while}` : `${who} turns solid`;
    }
    case 'open': {
      const copies = card?.put.filter((p) => p.of === then.thing).length ?? 1;
      return copies > 1 ? `every ${at.r.single(then.thing)} opens` : `the ${at.r.single(then.thing)} opens`;
    }
    case 'say':
      return `“${then.line}” pops up`;
    case 'go':
      return card?.id === then.card ? 'this card starts again' : `go to ${cardRef(at, then.card)}`;
    case 'win':
      return card && deck?.cards && nextCardOf({ cards: deck.cards }, card) !== null ? 'you win this card' : 'you win';
    case 'lose':
      return card?.retry ? 'you start again' : 'you lose';
    case 'light': {
      const thing = then.thing ?? (touch ? touch.a : hero?.id);
      return `${thing ? `${art(at, thing)}’s light` : 'the light'} ${LIGHT_READS[then.set]}`;
    }
    case 'speed':
      return then.to === 'faster' ? 'everything gets faster' : 'everything slows down';
    case 'sky':
      return SKY_READS[then.to] ?? then.to;
    case 'music':
      return MUSIC_READS[then.to] ?? then.to;
    case 'slowmo':
      return `slow motion for ${then.seconds} s`;
    case 'spawn': {
      const n = then.count ?? 1;
      const name = at.r.single(then.thing);
      return n === 1 ? `${an(name)} ${name} appears` : `${n} ${at.r.many(then.thing)} appear`;
    }
    case 'spawner': {
      const s = card?.spawners?.find((x) => x.id === then.spawner);
      if (!s) return `the spawner “${then.spawner}” switches ${then.set}`;
      return `${at.r.many(s.thing)} ${then.set === 'on' ? 'start' : 'stop'} coming`;
    }
    case 'mode':
      return modeThenReads(art(at, then.thing), then.mode);
    case 'darkness':
      return DARKNESS_READS[then.to] ?? then.to;
    default:
      return then satisfies never;
  }
}

/** A rule card in plain words: "When coins reach 10, go to the quiz." · "At 20 s, everything gets faster." */
export function momentSentence(moment: Moment, deck?: ReadingDeck, card?: Card): string {
  const every = moment.every ? ', every time' : '';
  return `${capital(triggerReads(moment.when, deck, card))}, ${thenReads(moment.then, deck, card, moment.when)}${every}.`;
}

/** A rule card as its two pills: the WHEN with its value and the THEN's label ("time reaches 30 s" → "Sky"). */
export function momentPills(moment: Moment, deck?: ReadingDeck, card?: Card): { when: string; then: string } {
  return { when: triggerLabel(moment.when, deck, card), then: EFFECT_FEEL[moment.then.do].label };
}

/** Where a moment sits on its card's timeline: at the start, at a time, or whenever its WHEN comes. */
export interface TimelineEntry {
  readonly index: number;
  readonly moment: Moment;
  /** Seconds into the card (0 at the start); null for a rule card that waits for something to happen. */
  readonly at: number | null;
}
/** A card's moments on its timeline (the canvas's screen 5 rule markers): the start, then by time, then the ones that wait. */
export function momentTimeline(card: Pick<Card, 'moments'>): TimelineEntry[] {
  const entries = (card.moments ?? []).map((moment, index): TimelineEntry => ({ index, moment, at: moment.when.on === 'start' ? 0 : moment.when.on === 'time' ? moment.when.seconds : null }));
  return entries.sort((a, b) => (a.at ?? Number.POSITIVE_INFINITY) - (b.at ?? Number.POSITIVE_INFINITY) || a.index - b.index);
}

/** "Rules · 3 of 12 cards": a card's rule cards against the cap (the canvas's screen 6 heading). */
export function rulesHeading(card: Pick<Card, 'moments'>, tier: Tier = 'free'): string {
  return `Rules · ${(card.moments ?? []).length} of ${CAPS[tier].moments} cards`;
}

// ---------------------------------------------------------------------------------------------
// The rule cards a card offers (the fixed list, filled from the deck)
// ---------------------------------------------------------------------------------------------
/** The things placed on a card, in order, without repeats. */
const placedOn = (card: Pick<Card, 'put'>) => [...new Set(card.put.map((p) => p.of))];
/** The deck's first count of a role, else its first. */
const countFor = (deck: Pick<Deck, 'counts'>, roles: ReadonlyArray<Count['role']>) => roles.map((role) => deck.counts?.find((c) => c.role === role)).find(Boolean) ?? deck.counts?.[0];

/**
 * A WHEN of the fixed list as the card would first offer it, its values from the deck (the canvas's defaults: 30 s, a count
 * at 10, three misses, the score's best, the hero touching the next thing placed); null when the card cannot take it (no
 * count to watch, nothing placed to touch, no misses on this kind).
 */
export function whenStarter(kind: TriggerKind, deck: Pick<Deck, 'things' | 'counts'>, card: Card): Trigger | null {
  if (!triggerFits(kind, card.kind)) return null;
  const placed = placedOn(card);
  const hero = cardHeroOf(deck, card);
  switch (kind) {
    case 'start':
      return { on: 'start' };
    case 'time':
      return { on: 'time', seconds: 30 };
    case 'count': {
      const c = countFor(deck, ['own', 'score', 'progress', 'distance', 'battery', 'lives', 'timer']);
      return c ? { on: 'count', count: c.id, reaches: c.role === 'lives' || c.role === 'timer' ? 0 : 10 } : null;
    }
    case 'best': {
      const c = countFor(deck, ['score', 'progress', 'distance']);
      return c ? { on: 'best', count: c.id } : null;
    }
    case 'touch': {
      const a = hero?.id ?? placed[0];
      const b = placed.find((id) => id !== a);
      return a && b ? { on: 'touch', a, b } : null;
    }
    case 'light': {
      const light = card.lights?.[0];
      return light ? { on: 'light', thing: light.thing, is: 'dark' } : null;
    }
    case 'break': {
      const thing = placed.find((id) => deck.things.find((t) => t.id === id)?.body.breaks);
      return thing ? { on: 'break', thing } : null;
    }
    case 'miss': {
      const most = card.kind === 'beat' ? (card.misses ?? BEAT_MISSES_DEFAULT) : card.kind === 'ask' ? card.questions.length : 0;
      return most > 0 ? { on: 'miss', times: Math.min(3, most) } : null;
    }
    default:
      return kind satisfies never;
  }
}

/**
 * A THEN of the fixed list as the card would first offer it (night falls, faster, slow motion for 3 s, a boss appears (the
 * deck's biggest thing not on the card, else its last), party music, the win; the next card for a switch); null when the
 * deck has nothing it could name or `when` cannot carry it (a floor or a lift needs a touch).
 */
export function thenStarter(kind: EffectKind, deck: Pick<Deck, 'things' | 'counts' | 'cards'>, card: Card, when?: Trigger): Effect | null {
  if (when && !effectFitsTrigger(kind, when.on)) return null;
  if (!when && (TOUCHED_EFFECTS as readonly string[]).includes(kind)) return null;
  const placed = placedOn(card);
  const hero = cardHeroOf(deck, card);
  const others = deck.things.filter((t) => t.id !== hero?.id);
  switch (kind) {
    case 'sky':
      return { do: 'sky', to: 'night' };
    case 'speed':
      return { do: 'speed', to: 'faster' };
    case 'slowmo':
      return { do: 'slowmo', seconds: 3 };
    case 'spawn': {
      const SIZE = ['tiny', 'small', 'medium', 'big', 'huge'];
      const off = others.filter((t) => !placed.includes(t.id));
      const pool = off.length ? off : others;
      const boss = [...pool].sort((a, b) => SIZE.indexOf(b.look.size ?? 'medium') - SIZE.indexOf(a.look.size ?? 'medium'))[0];
      return boss ? { do: 'spawn', thing: boss.id } : null;
    }
    case 'music':
      return { do: 'music', to: 'party' };
    case 'win':
      return { do: 'win' };
    case 'lose':
      return { do: 'lose' };
    case 'light': {
      const light = card.lights?.[0];
      return light ? { do: 'light', thing: light.thing, set: 'toggle' } : null;
    }
    case 'go': {
      const to = nextCardOf(deck, card) ?? deck.cards.find((c) => c.id !== card.id);
      return to ? { do: 'go', card: to.id } : null;
    }
    case 'darkness':
      return { do: 'darkness', to: 'dark' };
    case 'count': {
      const c = countFor(deck, ['score', 'own', 'battery', 'lives']);
      return c ? { do: 'count', count: c.id, by: 1 } : null;
    }
    case 'say':
      return { do: 'say', line: 'Here we go!' };
    case 'spawner': {
      const s = card.spawners?.[0];
      return s ? { do: 'spawner', spawner: s.id, set: s.on === false ? 'on' : 'off' } : null;
    }
    case 'mode': {
      const moded = deck.things.find((t) => t.modes?.length);
      const mode = moded?.modes?.[0];
      return moded && mode ? { do: 'mode', thing: moded.id, mode: mode.id } : null;
    }
    case 'open': {
      const thing = placed.find((id) => id !== hero?.id);
      return thing ? { do: 'open', thing } : null;
    }
    case 'ouch':
      return { do: 'ouch' };
    case 'bounce':
      return { do: 'bounce' };
    case 'carry':
      return { do: 'carry' };
    case 'solid':
      return { do: 'solid' };
    default:
      return kind satisfies never;
  }
}

/** The canvas's screen 6, as data: its five WHENs and six THENs with their values (the reading's own test reads them). */
export const RULE_CANVAS = {
  when: [
    { on: 'time', seconds: 30 },
    { on: 'count', count: 'coins', reaches: 10 },
    { on: 'miss', times: 3 },
    { on: 'best', count: 'score' },
    { on: 'touch', a: 'hero', b: 'spring' },
  ],
  then: [{ do: 'sky', to: 'night' }, { do: 'speed', to: 'faster' }, { do: 'slowmo', seconds: 3 }, { do: 'spawn', thing: 'boss' }, { do: 'music', to: 'spooky' }, { do: 'win' }],
} as const satisfies { when: ReadonlyArray<Trigger>; then: ReadonlyArray<Effect> };

// ---------------------------------------------------------------------------------------------
// Reading a card and a deck (the canvas's screens D and F)
// ---------------------------------------------------------------------------------------------
type FullDeck = Pick<Deck, 'things' | 'counts' | 'cards'> & Partial<Pick<Deck, 'tier'>>;

/** "Card 1 of 4 · Run" (the canvas's screen D). */
export function cardHeading(card: Card, deck: Pick<Deck, 'cards'>): string {
  return `Card ${deck.cards.indexOf(card) + 1} of ${deck.cards.length} · ${CARD_KIND_LABELS[card.kind]}`;
}

/** A goal as it reads: "survive 30 s", "bring coins to 10", "reach the teacher", "clear every crate". */
export function goalReads(goal: Goal, deck?: ReadingDeck, card?: Card): string {
  const at = atOf(deck, card);
  const t = GOAL_FEEL[goal.kind].reads;
  switch (goal.kind) {
    case 'survive':
      return fillReads(t, { seconds: String(goal.seconds) });
    case 'collect':
      return fillReads(t, { count: countLabel(at, goal.count), to: String(goal.to) });
    case 'reach':
      return fillReads(t, { thing: art(at, goal.thing) });
    case 'clear':
      return fillReads(t, { thing: at.r.single(goal.thing) });
    default:
      return goal satisfies never;
  }
}

/** One way a card moves on: the words on the arrow (screen D's "coins reach 10 →", "3 right →", "boss down →") and where to (null: the game is over, won). */
export interface CardExit {
  readonly when: string;
  readonly to: string | null;
}
/** Every way a card is won and where each goes: its rule cards that switch or win first, then its goal, then its kind's own end. */
export function cardExits(card: Card, deck: FullDeck): CardExit[] {
  const at = atOf(deck, card);
  const following = nextCardOf(deck, card)?.id ?? null;
  const exits: CardExit[] = [];
  for (const { moment } of momentTimeline(card)) {
    if (moment.then.do === 'go') exits.push({ when: triggerLabel(moment.when, deck, card), to: moment.then.card });
    else if (moment.then.do === 'win') exits.push({ when: triggerLabel(moment.when, deck, card), to: following });
  }
  const goal = card.goal;
  if (goal) {
    const when =
      goal.kind === 'survive'
        ? `survive ${goal.seconds} s`
        : goal.kind === 'collect'
          ? `${countLabel(at, goal.count)} ${pluralLabel(countLabel(at, goal.count)) ? 'reach' : 'reaches'} ${goal.to}`
          : goal.kind === 'reach'
            ? `reach ${art(at, goal.thing)}`
            : card.put.filter((p) => p.of === goal.thing).length > 1
              ? `all ${at.r.many(goal.thing)} down`
              : `${at.r.single(goal.thing)} down`;
    exits.push({ when, to: following });
  }
  switch (card.kind) {
    case 'ask':
      // (v2.0 step 13: `pass: 0` plays every question: the card is won at its last answer, a v1 quiz.)
      exits.push({ when: card.pass === 0 ? 'every question answered' : card.pass !== undefined && card.pass < card.questions.length ? `${card.pass} right` : 'every answer right', to: following });
      break;
    case 'beat':
      exits.push({ when: 'every note played', to: following });
      break;
    case 'tell':
      // v2.0 step 18: a page that goes into play is a way out to its card.
      for (const p of card.pages) {
        if (!p.go) continue;
        const by = card.pages.flatMap((q) => q.choices ?? []).find((c) => c.to === p.id);
        exits.push({ when: by ? `“${by.text}”` : 'the story', to: p.go });
      }
      if (card.pages.some((p) => p.ending === 'good')) exits.push({ when: 'a good ending', to: following });
      break;
    case 'dress':
      exits.push({ when: card.more?.length ? `“${card.confirm ?? 'Ready'}” tapped` : 'a look picked', to: following });
      break;
    default:
      break;
  }
  return exits;
}

/** A drift after a comma (step 11's pill reads "drifts gently" after a thing's name). */
const DRIFT_READS: Readonly<Record<DriftWord, string>> = { gentle: 'drifting gently', steep: 'drifting steeply' };

/** A spawner in plain words: "Birds come in from the right often, at most 6 at once." */
export function spawnerSentence(spawner: Spawner, deck?: ReadingDeck): string {
  const r = readerOf(deck);
  const parts = [`${capital(r.many(spawner.thing))} ${SPAWN_FROM_FEEL[spawner.from].reads}`];
  if (spawner.rhythm) parts[0] += ` ${RHYTHM_FEEL[spawner.rhythm].reads}`;
  if (spawner.beat) parts[0] += ` ${SPAWNER_STICKERS.beat.reads}${spawner.lane !== undefined ? ` ${SPAWNER_STICKERS.lane.reads}` : ''}`;
  if (spawner.gap) parts.push(`in pairs with a ${GAP_FEEL[spawner.gap].label.toLowerCase()}`);
  if (spawner.gate) parts.push(fillReads(SPAWNER_STICKERS.gate.reads, { thing: `${an(r.single(spawner.gate))} ${r.single(spawner.gate)}` }));
  if (spawner.drift) parts.push(DRIFT_READS[spawner.drift]);
  parts.push(fillReads(SPAWNER_STICKERS.cap.reads, { n: String(spawner.cap) }));
  if (spawner.on === false) parts.push(SPAWNER_STICKERS.on.reads);
  return `${parts.join(', ')}.`;
}

/** The kind's own words as they read: "eight screens long", "3 shots, a mighty pull", "5 questions, answers you jump onto". */
function kindWords(card: Card, at: At): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    if (s) out.push(s);
  };
  switch (card.kind) {
    case 'run':
      add(SCROLL_FEEL[card.scroll ?? 'right'].reads);
      if (card.screens !== undefined && card.screens > 1) add(nReads(CARD_STICKERS.screens.feel.reads, card.screens));
      if (card.camera === 'follow') add('the camera follows you');
      break;
    case 'arena':
      add(EDGE_FEEL[card.edges ?? 'walls'].reads);
      if (card.camera === 'follow') add(`${many(card.screens ?? 1, 'screens')} each way, the camera follows you`);
      break;
    case 'aim':
      add(nReads(CARD_STICKERS.shots.feel.reads, card.shots));
      add(POWER_FEEL[card.power ?? 'normal'].reads);
      add(RELOAD_FEEL[card.reload ?? 'start'].reads);
      if (card.camera === 'frame') add('framed close');
      break;
    case 'beat':
      if ((card.lanes ?? 1) > 1) add(nReads(CARD_STICKERS.lanes.feel.reads, card.lanes ?? 1));
      add(WINDOW_FEEL[card.window ?? 'normal'].reads);
      add(nReads(CARD_STICKERS.misses.feel.reads, card.misses ?? BEAT_MISSES_DEFAULT));
      if (card.notes?.length) add(fillReads(CARD_STICKERS.notes.feel.reads, { things: andList(card.notes.map((id) => at.r.many(id))) }));
      break;
    case 'ask':
      add(many(card.questions.length, 'questions'));
      add(ASK_STYLE_FEEL[card.style ?? 'tap'].reads);
      if (card.style === 'jump') add(PLATFORM_FEEL[card.platforms ?? 'solid'].reads);
      // v2.0 step 18: answers with pictures.
      if (card.questions.some((q) => q.shows?.length)) add('answers with pictures');
      add(TIMER_FEEL[card.timer ?? 'none'].reads);
      if (card.pass === 0) add(PLAY_THROUGH_READS);
      else if (card.pass !== undefined && card.pass < card.questions.length) add(nReads(CARD_STICKERS.pass.feel.reads, card.pass));
      if (card.asker) add(fillReads(CARD_STICKERS.asker.feel.reads, { thing: art(at, card.asker) }));
      break;
    case 'tell': {
      const endings = card.pages.filter((p) => p.ending).length;
      add(`${many(card.pages.length, 'pages')}, ${many(endings, 'endings')}`);
      // v2.0 step 18: the pages that go into play.
      const into = [...new Set(card.pages.flatMap((p) => (p.go ? [p.go] : [])))];
      if (into.length) add(`the story goes into ${andList(into.map((id) => cardRef(at, id)))}`);
      break;
    }
    case 'dress': {
      const rows = [{ thing: card.thing, options: card.options }, ...(card.more ?? [])];
      add(`dress ${andList(rows.map((row) => `${art(at, row.thing)} in ${many(row.options.length, 'looks')}`))}`);
      break;
    }
    default:
      return card satisfies never;
  }
  return out;
}

/**
 * A card in plain words (screen D's card, screen F's mixed card): what the kind is, its own words, what is on it, its
 * spawners and dials, how it starts, how it is won and lost, its rule cards on the timeline, and where it goes next.
 * "The way to school: the world scrolls, you keep up. Eight screens long. With the frog, grounds, blocks, coins, a bird
 * and a teacher. Win it: reach the teacher. At 15 s, everything gets faster. When homework eaten reaches 10, go to the
 * test. When lives reach 0, you lose. Then the test."
 */
export function cardSentence(card: Card, deck: FullDeck): string {
  const at = atOf(deck, card);
  const hint = CARD_KIND_HINTS[card.kind];
  const sentences = [card.name ? `${capital(card.name)}: ${hint}.` : `${capital(hint)}.`];
  const words = kindWords(card, at);
  if (words.length) sentences.push(`${capital(words.join(', '))}.`);
  const cast = placedOn(card).map((id) => {
    const copies = card.put.filter((p) => p.of === id).length;
    return copies > 1 ? at.r.many(id) : art(at, id);
  });
  if (cast.length) sentences.push(`With ${andList(cast)}.`);
  for (const s of card.spawners ?? []) sentences.push(spawnerSentence(s, deck));
  const dials = dialsReads(card.dials);
  if (dials.length) sentences.push(`${capital(dials.join(', '))}.`);
  if (card.begin === 'tap') sentences.push(`${BEGIN_FEEL.tap.label}.`);
  if (card.backdrop === 'hazy') sentences.push('A hazy backdrop.');
  if (card.backdrop === 'none') sentences.push('The sky only, no scenery.');
  if (card.reset?.length) {
    // v2.0 step 14d: "Score starts afresh", "Lives start afresh", "Lives and coins start afresh".
    const labels = card.reset.map((id) => countLabel(at, id));
    const one = labels.length === 1 && !pluralLabel(labels[0] ?? '');
    sentences.push(`${capital(fillReads(CARD_STICKERS.reset.feel.reads, { counts: andList(labels), start: one ? 'starts' : 'start' }))}.`);
  }
  if (card.goal) sentences.push(`Win it: ${goalReads(card.goal, deck, card)}.`);
  if (card.limit !== undefined) sentences.push(`${capital(nReads(CARD_STICKERS.limit.feel.reads, card.limit))}.`);
  if (card.retry) sentences.push(`${capital(CARD_STICKERS.retry.feel.reads)}.`);
  for (const { moment } of momentTimeline(card)) sentences.push(momentSentence(moment, deck, card));
  const following = nextCardOf(deck, card);
  if (following) sentences.push(`Then ${cardRef(at, following.id)}.`);
  return sentences.join(' ');
}

/** What travels between a deck's cards: the things placed on two cards or more (the hero first), the counts, the touch rules. */
export interface Travel {
  /** Things placed (or dressed) on more than one card, in the order they first come; a card's hero before the others. */
  readonly things: ReadonlyArray<string>;
  /** Every count: one store for the run (a card's `reset` starts some afresh, `resets`). */
  readonly counts: ReadonlyArray<string>;
  /** Per card, the counts it starts afresh. */
  readonly resets: Readonly<Record<string, ReadonlyArray<string>>>;
  /** Things a Dress card dresses that another card places: the pick is worn there. */
  readonly dressed: ReadonlyArray<string>;
  /** Whether a travelling thing of the player's (a Control or a Counts tray) carries touch rules ("your rules"). */
  readonly rules: boolean;
}
export function travelOf(deck: FullDeck): Travel {
  const cardsOf = new Map<string, Set<string>>();
  const order: string[] = [];
  const heroes = new Set(deck.cards.map((c) => cardHeroOf(deck, c)?.id).filter((id): id is string => !!id));
  const on = (thing: string, card: string) => {
    if (!cardsOf.has(thing)) {
      cardsOf.set(thing, new Set());
      order.push(thing);
    }
    cardsOf.get(thing)?.add(card);
  };
  const dressedBy = new Set<string>();
  for (const card of deck.cards) {
    for (const p of card.put) on(p.of, card.id);
    if (card.kind === 'dress') for (const id of [card.thing, ...(card.more ?? []).map((m) => m.thing)]) {
      on(id, card.id);
      dressedBy.add(id);
    }
  }
  const things = order.filter((id) => (cardsOf.get(id)?.size ?? 0) > 1).sort((a, b) => Number(heroes.has(b)) - Number(heroes.has(a)));
  const resets = Object.fromEntries(deck.cards.filter((c) => c.reset?.length).map((c) => [c.id, c.reset ?? []]));
  const dressed = [...dressedBy].filter((id) => deck.cards.some((c) => c.kind !== 'dress' && c.put.some((p) => p.of === id)));
  const rules = things.some((id) => {
    const thing = deck.things.find((t) => t.id === id);
    return (thing?.touch?.length ?? 0) > 0 && ((thing?.control?.length ?? 0) > 0 || (thing?.counts?.length ?? 0) > 0);
  });
  return { things, counts: (deck.counts ?? []).map((c) => c.id), resets, dressed, rules };
}

/**
 * The canvas's line under the deck: "Your frog, your homework eaten, your lives and your rules travel with you from card to
 * card." The travelling things, the counts they carry (or the score and lives), and the rules when they have touch rules;
 * '' for a deck of one card.
 */
export function travelSentence(deck: FullDeck): string {
  if (deck.cards.length < 2) return '';
  const t = travelOf(deck);
  const r = readerOf(deck);
  const carried = new Set(t.things.flatMap((id) => deck.things.find((x) => x.id === id)?.counts ?? []));
  for (const c of deck.counts ?? []) if (c.role === 'score' || c.role === 'lives') carried.add(c.id);
  const counts = (deck.counts ?? []).filter((c) => carried.has(c.id)).map((c) => lowerName(c.label));
  // The things the player owns: the travelling ones with a Control or a Counts tray (the hero, a car), not the ground or a block.
  const yours = t.things.filter((id) => {
    const thing = deck.things.find((x) => x.id === id);
    return (thing?.control?.length ?? 0) > 0 || (thing?.counts?.length ?? 0) > 0;
  });
  const parts = [...yours.map((id) => r.single(id)), ...counts, ...(t.rules ? ['rules'] : [])].map((p) => `your ${p}`);
  if (!parts.length) return '';
  return `${capital(andList(parts))} ${parts.length === 1 ? 'travels' : 'travel'} with you from card to card.`;
}

/** A deck in plain words (the canvas's screen D): its cards as a row, each card's heading, reading and exits, and what travels. */
export interface DeckReading {
  /** "Run → Ask → Arena → Tell". */
  readonly row: string;
  readonly cards: ReadonlyArray<{ readonly id: string; readonly kind: CardKind; readonly heading: string; readonly sentence: string; readonly exits: ReadonlyArray<CardExit> }>;
  readonly travel: string;
}
export function deckReading(deck: FullDeck): DeckReading {
  return {
    row: deck.cards.map((c) => CARD_KIND_LABELS[c.kind]).join(' → '),
    cards: deck.cards.map((card) => ({ id: card.id, kind: card.kind, heading: cardHeading(card, deck), sentence: cardSentence(card, deck), exits: cardExits(card, deck) })),
    travel: travelSentence(deck),
  };
}

// ---------------------------------------------------------------------------------------------
// Editing a deck of cards under its caps (Studio's deck row and rule cards, step 14, call these)
// ---------------------------------------------------------------------------------------------
export type DeckEdit = { ok: true; deck: Deck } | { ok: false; message: string };
const tierOf = (deck: Pick<Deck, 'tier'>): Tier => deck.tier ?? 'free';
const lift = (n: number, studio: number) => (studio > n ? ` (${TIER_LABELS.studio} allows ${studio})` : '');

/** How full a deck's row of cards is: "4 of 8 cards". */
export function cardRoom(deck: Pick<Deck, 'cards' | 'tier'>): { have: number; max: number; full: boolean; words: string } {
  const max = CAPS[tierOf(deck)].cards;
  return { have: deck.cards.length, max, full: deck.cards.length >= max, words: `${deck.cards.length} of ${max} cards` };
}

/** A card added at `at` (absent: the end), refused at the tier's cap or with an id already used. */
export function addCard(deck: Deck, card: Card, at: number = deck.cards.length): DeckEdit {
  const room = cardRoom(deck);
  if (room.full) return { ok: false, message: `the game is full: at most ${room.max} cards in a game${lift(room.max, CAPS.studio.cards)}` };
  if (deck.cards.some((c) => c.id === card.id)) return { ok: false, message: `a second card "${card.id}": ids are unique` };
  const next = structuredClone(deck);
  next.cards.splice(Math.max(0, Math.min(at, next.cards.length)), 0, structuredClone(card));
  return { ok: true, deck: next };
}

/**
 * A card taken out: refused for the last one; a card whose `next` named it follows the deck's order again, and the rule
 * cards that switched to it go with it (nothing points at a card that is not there).
 */
export function removeCard(deck: Deck, id: string): DeckEdit {
  if (!deck.cards.some((c) => c.id === id)) return { ok: false, message: `no card "${id}" in this game` };
  if (deck.cards.length === 1) return { ok: false, message: 'a game has at least one card' };
  // v2.0 step 18: a story's page that goes into this card keeps it (the story would lose its way out).
  if (deck.cards.some((c) => c.kind === 'tell' && c.id !== id && c.pages.some((p) => p.go === id))) return { ok: false, message: 'a story goes into this card: change that page first' };
  const next = structuredClone(deck);
  next.cards = next.cards
    .filter((c) => c.id !== id)
    .map((c) => {
      const out = { ...c };
      if (out.next === id) delete out.next;
      if (out.moments) {
        const kept = out.moments.filter((m) => !(m.then.do === 'go' && m.then.card === id));
        if (kept.length) out.moments = kept;
        else delete out.moments;
      }
      return out;
    });
  return { ok: true, deck: next };
}

/** A card moved to another place in the row (any order: the canvas's "six kinds, any order"); a `next` keeps naming its card. */
export function moveCard(deck: Deck, id: string, to: number): DeckEdit {
  const from = deck.cards.findIndex((c) => c.id === id);
  if (from < 0) return { ok: false, message: `no card "${id}" in this game` };
  const next = structuredClone(deck);
  const [card] = next.cards.splice(from, 1);
  if (card) next.cards.splice(Math.max(0, Math.min(to, next.cards.length)), 0, card);
  return { ok: true, deck: next };
}

/** A rule card stuck on a card's timeline, refused past the cap and when it does not fit the card (`momentFits`). */
export function addMoment(deck: Deck, cardId: string, moment: Moment): DeckEdit {
  const card = deck.cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, message: `no card "${cardId}" in this game` };
  const max = CAPS[tierOf(deck)].moments;
  if ((card.moments?.length ?? 0) >= max) return { ok: false, message: `this card is full: at most ${max} rule cards on a card` };
  if (!triggerFits(moment.when.on, card.kind)) return { ok: false, message: `"${TRIGGER_FEEL[moment.when.on].label}" plays on a Beat or an Ask card` };
  if (!effectFitsTrigger(moment.then.do, moment.when.on)) return { ok: false, message: `"${EFFECT_FEEL[moment.then.do].label}" acts on what a touch meets, so it needs a touch` };
  const next = structuredClone(deck);
  const target = next.cards.find((c) => c.id === cardId) as Card;
  target.moments = [...(target.moments ?? []), structuredClone(moment)];
  return { ok: true, deck: next };
}

/** A rule card taken off a card's timeline (by its index in the card's list). */
export function removeMoment(deck: Deck, cardId: string, index: number): DeckEdit {
  const card = deck.cards.find((c) => c.id === cardId);
  if (!card?.moments?.[index]) return { ok: false, message: `no rule card ${index + 1} on "${cardId}"` };
  const next = structuredClone(deck);
  const target = next.cards.find((c) => c.id === cardId) as Card;
  const kept = (target.moments ?? []).filter((_, i) => i !== index);
  if (kept.length) target.moments = kept;
  else delete target.moments;
  return { ok: true, deck: next };
}
