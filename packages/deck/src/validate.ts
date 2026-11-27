import { INPUT_LABELS, isForbiddenInput } from '@sap/shared';
import { BrickSchema, DeckSchema, type Body, type Brick, type Card, type Control, type Deck, type Effect, type Look, type Moment, type Moves, type Thing, type Trigger } from './schema';
import { checkDeckWeight, type DeckWeights } from './art/weight';
import { cardHeroOf } from './deck';
import { deckNameIssues } from './names';
import { progressProblems } from './progress';
import { TRIGGER_FEEL, effectFitsTrigger, triggerFits, triggerLabel, triggerReads } from './cards';
import { BODY_FEEL, BODY_STICKERS, BREAK_BODIES, CARD_VERBS, EFFECT_FEEL, MOVE_BODIES, MOVE_FEEL, OUTLINE_BODIES, SPIN_BODIES, SPIN_FEEL, VERB_BODIES, VERB_FEEL, VERB_HOME, bodiesWords, cardPlays, controlLabel, orList } from './trays';
import { fail, issuesOf, type Issue, type Validation } from './validation';
import { BEAT_MISSES_DEFAULT, CAPS, CARD_KIND_LABELS, CONTROL_FITS, CONTROL_VERB_LABELS, DIALS, DIAL_CUSTOM_KEYS, DIAL_LABELS, DIAL_RANGES, GAME_MAX_BYTES, PACK_ART_PREFIX, TIER_LABELS, TIERS, artKind, capMessage, clampDial, dialInRange, dialNumberLabel, type BodyKind, type Caps, type CardKind, type Tier } from './vocabulary';

/**
 * `validateDeck` (v2.0 step 3): the one check of a deck, in the style of `@sap/templates` `validateGame`:
 * the schema (`DeckSchema`), then the tier's caps, then every reference (a placed thing, a touch rule's pair,
 * a moment's count, card or thing, a light on a thing placed or spawned on its card, a patrol's path, a Beat card's beat,
 * a Tell card's graph), then the input rule by name (the schema already refuses a vertical gesture; this says
 * it in the rule's words wherever one hides). Issues come with readable paths; the first failing layer answers
 * (a deck that is not even the right shape gets the schema's issues alone).
 */

export interface ValidateDeckOptions {
  /** The account's tier: a deck that declares a higher one is refused at `tier`. Absent: the deck's own tier applies. */
  tier?: Tier;
  /** The deck's pack's slot ids (step 7): `pack:` art outside them is an issue. Absent: pack slots are not checked. */
  packSlots?: ReadonlyArray<string>;
  /**
   * v2.0 step 6: the files' weights (`checkDeckWeight`): with them the whole game (JSON, pack, own pictures) is held
   * under `GAME_MAX_BYTES`, and a part that cannot be weighed is an issue. Absent: only the JSON is held to the cap.
   */
  weights?: DeckWeights;
}

const rank = (tier: Tier) => TIERS.indexOf(tier);
/** "a Run card", "an Aim card", "an Arena card". */
const aCard = (kind: CardKind) => `${/^[AEIOU]/.test(CARD_KIND_LABELS[kind]) ? 'an' : 'a'} ${CARD_KIND_LABELS[kind]} card`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Checks a deck: JSON text or a parsed value. On success the value is the parsed deck (nothing is filled in:
 * `DIAL_DEFAULTS` are the runtime's). v2.0 step 9: last, other games' names (`deckNameIssues`: a title, a thing's
 * name, a label, a card's name cannot carry a listed game's, character's or studio's name; a sentence may) — the gates' rule:
 * Studio, publish, the catalog and the tests run this.
 */
export function validateDeck(input: unknown, options: ValidateDeckOptions = {}): Validation<Deck> {
  const checked = validateDeckForPlay(input, options);
  if (!checked.ok) return checked;
  // v2.0 step 29: a custom dial past its cap is a publishing issue, not a playing one (the runtime clamps it).
  const dials = dialRangeIssues(checked.deck);
  if (dials.length) return fail(dials);
  const names = deckNameIssues(checked.deck);
  return names.length ? fail(names) : checked;
}

/**
 * v2.0 step 29: every custom dial number past its cap, in plain words ("Gravity goes from 0x to 3x: 4x plays at 3x."),
 * on the deck's dials and on each card's. `validateDeckForPlay` never asks: the runtime plays such a deck at the clamp.
 */
export function dialRangeIssues(deck: Pick<Deck, 'dials' | 'cards'>): Issue[] {
  const issues: Issue[] = [];
  const check = (path: string, dials: Readonly<Record<string, unknown>> | undefined) => {
    if (!dials) return;
    for (const dial of DIALS) {
      const key = DIAL_CUSTOM_KEYS[dial];
      const raw = dials[key];
      if (raw === undefined) continue;
      const r = DIAL_RANGES[dial];
      const label = DIAL_LABELS[dial];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) issues.push({ path: `${path}.${key}`, message: `${label} wants a number from ${dialNumberLabel(dial, r.min)} to ${dialNumberLabel(dial, r.max)}` });
      else if (!dialInRange(dial, raw)) issues.push({ path: `${path}.${key}`, message: `${label} goes from ${dialNumberLabel(dial, r.min)} to ${dialNumberLabel(dial, r.max)}: ${dialNumberLabel(dial, raw)} plays at ${dialNumberLabel(dial, clampDial(dial, raw))}` });
    }
  };
  check('dials', deck.dials as Readonly<Record<string, unknown>> | undefined);
  deck.cards.forEach((card, i) => check(`cards.${i}.dials`, card.dials as Readonly<Record<string, unknown>> | undefined));
  return issues;
}

/**
 * Every rule of `validateDeck` but the names (v2.0 step 9): the player's check (`@sap/runtime` `loadDeck`). A name is a
 * publishing rule, not a playing one: a game already out never stops playing when the list grows, and the list stays
 * out of the player's bundle.
 */
export function validateDeckForPlay(input: unknown, options: ValidateDeckOptions = {}): Validation<Deck> {
  let value = input;
  let text: string | null = null;
  if (typeof input === 'string') {
    text = input;
    try {
      value = JSON.parse(input);
    } catch {
      return fail([{ path: '', message: 'not JSON' }]);
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail([{ path: '', message: 'a deck is a JSON object' }]);
  // The size before the shape: a deck past the game cap is not read any further.
  const bytes = text !== null ? text.length : JSON.stringify(value).length;
  if (bytes > GAME_MAX_BYTES) return fail([{ path: '', message: capMessage('bytes in a game', GAME_MAX_BYTES, bytes) }]);
  const parsed = DeckSchema.safeParse(value);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const issues = deckIssues(parsed.data, options);
  return issues.length ? fail(issues) : { ok: true, deck: parsed.data };
}

/** Checks a brick (step 15): the schema, then its own references (its moments and touch rules may name only its own things and counts), then (v2.0 step 9) other games' names. */
export function validateBrick(input: unknown): Validation<Brick> {
  const checked = validateBrickForPlay(input);
  if (!checked.ok) return checked;
  const names = deckNameIssues(checked.deck);
  return names.length ? fail(names) : checked;
}

/**
 * Every rule of `validateBrick` but the names (v2.0 step 15, as `validateDeckForPlay` is to `validateDeck`): Studio's Brick
 * Maker holds a brick to it as it is made (names are refused at the shelf's publish, naming the name), and a brick dropped
 * into a deck is then held to the deck's own check. Since step 15 a brick's `put` (where its things stood) may place only
 * its own things.
 */
export function validateBrickForPlay(input: unknown): Validation<Brick> {
  const parsed = BrickSchema.safeParse(input);
  if (!parsed.success) return fail(issuesOf(parsed.error));
  const brick = parsed.data;
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  const things = new Set(brick.things.map((t) => t.id));
  const counts = new Set((brick.counts ?? []).map((c) => c.id));
  const paths = new Set((brick.paths ?? []).map((p) => p.id));
  const beats = new Set((brick.beats ?? []).map((b) => b.id));
  const world: World = { things, counts, paths, beats, cards: new Set(), modes: modesOf(brick.things), cast: brick.things };
  unique(brick.things, 'things', add);
  unique(brick.counts ?? [], 'counts', add);
  unique(brick.paths ?? [], 'paths', add);
  unique(brick.beats ?? [], 'beats', add);
  brick.things.forEach((thing, i) => thingIssues(thing, `things[${i}]`, world, undefined, undefined, add));
  (brick.moments ?? []).forEach((m, i) => momentIssues(m, `moments[${i}]`, world, new Set(), add));
  (brick.put ?? []).forEach((p, i) => {
    if (!things.has(p.of)) add(`put[${i}].of`, `no thing "${p.of}" in this brick to place`);
  });
  return issues.length ? fail(issues) : { ok: true, deck: brick };
}

/** What the references of a deck (or a brick) may point at. */
interface World {
  things: ReadonlySet<string>;
  counts: ReadonlySet<string>;
  paths: ReadonlySet<string>;
  beats: ReadonlySet<string>;
  cards: ReadonlySet<string>;
  /** Each thing's mode ids. */
  modes: ReadonlyMap<string, ReadonlySet<string>>;
  /** v2.0 step 11: the things themselves (a card's hero and its verbs). */
  cast: ReadonlyArray<Thing>;
}

type Add = (path: string, message: string) => void;

function modesOf(things: ReadonlyArray<Thing>): Map<string, Set<string>> {
  return new Map(things.map((t) => [t.id, new Set((t.modes ?? []).map((m) => m.id))]));
}

function unique(list: ReadonlyArray<{ id: string }>, key: string, add: Add) {
  const seen = new Set<string>();
  list.forEach((item, i) => {
    if (seen.has(item.id)) add(`${key}[${i}].id`, `a second "${item.id}": ids are unique`);
    seen.add(item.id);
  });
}

/** Every issue of a parsed deck beyond its shape (what `validateDeck` adds). */
export function deckIssues(deck: Deck, options: ValidateDeckOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const add: Add = (path, message) => issues.push({ path, message });

  // The tier and its caps.
  const tier: Tier = deck.tier ?? 'free';
  if (options.tier !== undefined && rank(tier) > rank(options.tier)) add('tier', `this game needs ${TIER_LABELS[tier]} (its creator has ${TIER_LABELS[options.tier]})`);
  const caps = CAPS[tier];
  const lift = CAPS.studio;
  if (deck.cards.length > caps.cards) add('cards', capMessage('cards in a game', caps.cards, deck.cards.length, lift.cards));
  if (deck.things.length > caps.things) add('things', capMessage('things in a game', caps.things, deck.things.length, lift.things));

  // Ids once each.
  unique(deck.things, 'things', add);
  unique(deck.counts ?? [], 'counts', add);
  unique(deck.paths ?? [], 'paths', add);
  unique(deck.beats ?? [], 'beats', add);
  unique(deck.cards, 'cards', add);
  if (deck.remix && deck.remix.of === deck.id) add('remix.of', 'a remix of itself');

  const world: World = {
    things: new Set(deck.things.map((t) => t.id)),
    counts: new Set((deck.counts ?? []).map((c) => c.id)),
    paths: new Set((deck.paths ?? []).map((p) => p.id)),
    beats: new Set((deck.beats ?? []).map((b) => b.id)),
    cards: new Set(deck.cards.map((c) => c.id)),
    modes: modesOf(deck.things),
    cast: deck.things,
  };
  const packSlots = options.packSlots ? new Set(options.packSlots) : null;
  deck.things.forEach((thing, i) => thingIssues(thing, `things[${i}]`, world, deck.pack ?? null, packSlots, add));
  deck.cards.forEach((card, i) => cardIssues(card, `cards[${i}]`, world, caps, add));
  // v2.0 step 10b: a Dress card's looks are pack art too (every row's).
  deck.cards.forEach((card, i) => {
    if (card.kind !== 'dress') return;
    card.options.forEach((o, j) => artIssue(o.look.art, `cards[${i}].options[${j}].look.art`, deck.pack ?? null, packSlots, add));
    card.more?.forEach((row, r) => row.options.forEach((o, j) => artIssue(o.look.art, `cards[${i}].more[${r}].options[${j}].look.art`, deck.pack ?? null, packSlots, add)));
  });
  // v2.0 step 21: the progression stickers (a kept count of the deck, unlocks on things that may wait, a level within it).
  for (const p of progressProblems(deck)) add(p.path, p.message);
  if (options.weights) issues.push(...checkDeckWeight(deck, options.weights).issues);
  return issues;
}

/** `pack` null: the deck has none (a `pack:` ref is an issue); undefined: not checked (a brick, which takes the deck's pack it lands in). */
function artIssue(art: string, path: string, pack: string | null | undefined, packSlots: ReadonlySet<string> | null | undefined, add: Add) {
  if (pack === undefined || artKind(art) !== 'pack') return;
  const slot = art.slice(PACK_ART_PREFIX.length);
  if (pack === null) add(path, `"${art}" names a pack slot, but the deck has no pack`);
  else if (packSlots && !packSlots.has(slot)) add(path, `"${slot}" is not a slot of the pack "${pack}"`);
}

function thingIssues(thing: Thing, at: string, world: World, pack: string | null | undefined, packSlots: ReadonlySet<string> | null | undefined, add: Add) {
  artIssue(thing.look.art, `${at}.look.art`, pack, packSlots, add);
  // v2.0 step 10c: a snake's segment picture is pack art like any other, and only a snake has segments.
  if (thing.look.segment !== undefined) {
    artIssue(thing.look.segment, `${at}.look.segment`, pack, packSlots, add);
    if (thing.body.is !== 'slithers') add(`${at}.look.segment`, 'only a snake (a body that slithers) has segments to draw');
  }
  // v2.0 step 19: the lit picture (a stone gold in the beam) is pack art like any other.
  if (thing.look.lit !== undefined) artIssue(thing.look.lit, `${at}.look.lit`, pack, packSlots, add);
  if (thing.body.outline !== undefined && !world.paths.has(thing.body.outline)) add(`${at}.body.outline`, `no path "${thing.body.outline}" to trace`);
  // v2.0 step 10c: what a broken thing leaves is a thing of the game (another than itself), and only a thing that breaks leaves one.
  if (thing.body.drops !== undefined) {
    if (!world.things.has(thing.body.drops)) add(`${at}.body.drops`, `no thing "${thing.body.drops}" in this game`);
    else if (thing.body.drops === thing.id) add(`${at}.body.drops`, 'a thing cannot leave a copy of itself');
    else if (!thing.body.breaks) add(`${at}.body.drops`, 'only a thing that breaks leaves something behind');
  }
  movesIssues(thing.moves, `${at}.moves`, world, add);
  thing.control?.forEach((c, i) => {
    // The schema refuses a vertical gesture already; said again in the rule's words, so no reader of the issues misses it.
    if (isForbiddenInput(c.on)) add(`${at}.control[${i}].on`, `a ${INPUT_LABELS[c.on]} is the feed's gesture: a game never takes one`);
    else if (!CONTROL_FITS[c.on].includes(c.does))
      add(`${at}.control[${i}].does`, `a ${INPUT_LABELS[c.on]} cannot ${CONTROL_VERB_LABELS[c.does].toLowerCase()}; it does ${CONTROL_FITS[c.on].join(', ')}`);
  });
  thing.touch?.forEach((rule, i) => {
    if (!world.things.has(rule.with)) add(`${at}.touch[${i}].with`, `no thing "${rule.with}" to touch`);
    else if (rule.with === thing.id) add(`${at}.touch[${i}].with`, 'a thing cannot touch itself');
    effectIssues(rule.then, `${at}.touch[${i}].then`, world, null, add);
  });
  thing.counts?.forEach((id, i) => {
    if (!world.counts.has(id)) add(`${at}.counts[${i}]`, `no count "${id}" in this game`);
  });
  const modes = new Set<string>();
  thing.modes?.forEach((mode, i) => {
    if (modes.has(mode.id)) add(`${at}.modes[${i}].id`, `a second "${mode.id}": ids are unique`);
    modes.add(mode.id);
    if (mode.look) artIssue(mode.look.art, `${at}.modes[${i}].look.art`, pack, packSlots, add);
    if (mode.body?.outline !== undefined && !world.paths.has(mode.body.outline)) add(`${at}.modes[${i}].body.outline`, `no path "${mode.body.outline}" to trace`);
    movesIssues(mode.moves, `${at}.modes[${i}].moves`, world, add);
  });
  fitIssues(thing, at, add);
}

/** `"Tap → Jump" needs a body that falls, floats, bounces, slides or rolls (this one stays put)`: a fit refused in the feel words. */
const needs = (label: string, bodies: ReadonlyArray<BodyKind>, body: BodyKind) => `"${label}" needs ${bodiesWords(bodies)} (this one ${BODY_FEEL[body].reads})`;

/**
 * v2.0 step 11: what fits what across the trays (`trays.ts`): each verb (`VERB_BODIES`, once its gesture fits), the move
 * (`MOVE_BODIES`), a flip in the air (`SPIN_BODIES`), a traced ground (`OUTLINE_BODIES`) and a break (`BREAK_BODIES`) on the
 * body that carries them; a mode is checked on what it swaps (its body with the thing's controls and moves, its moves or
 * its look on the thing's body).
 */
function fitIssues(thing: Thing, at: string, add: Add) {
  const check = (body: Body, look: Look | undefined, moves: Moves | undefined, control: ReadonlyArray<Control> | undefined, path: string, bodyPath: string) => {
    control?.forEach((c, i) => {
      if (!CONTROL_FITS[c.on].includes(c.does) || VERB_BODIES[c.does].includes(body.is)) return;
      add(bodyPath || `${path}.control[${i}].does`, needs(controlLabel(c), VERB_BODIES[c.does], body.is));
    });
    if (moves && !MOVE_BODIES[moves.does].includes(body.is)) add(bodyPath || `${path}.moves.does`, needs(MOVE_FEEL[moves.does].label, MOVE_BODIES[moves.does], body.is));
    if (look?.spin && !SPIN_BODIES.includes(body.is)) add(bodyPath || `${path}.look.spin`, needs(SPIN_FEEL[look.spin].label, SPIN_BODIES, body.is));
    if (body.outline !== undefined && !OUTLINE_BODIES.includes(body.is)) add(`${path}.body.outline`, needs(BODY_STICKERS.outline.label, OUTLINE_BODIES, body.is));
    if (body.breaks && !BREAK_BODIES.includes(body.is)) add(`${path}.body.breaks`, needs(BODY_STICKERS.breaks.label, BREAK_BODIES, body.is));
  };
  check(thing.body, thing.look, thing.moves, thing.control, at, '');
  thing.modes?.forEach((mode, i) => {
    const path = `${at}.modes[${i}]`;
    if (mode.body) check(mode.body, mode.look ?? thing.look, mode.moves ?? thing.moves, thing.control, path, `${path}.body.is`);
    else if (mode.moves || mode.look) check({ is: thing.body.is }, mode.look, mode.moves, undefined, path, '');
  });
}

function movesIssues(moves: Thing['moves'], at: string, world: World, add: Add) {
  if (!moves) return;
  if (moves.does === 'patrols') {
    if (moves.path === undefined) add(`${at}.path`, 'a patrol needs the path it walks');
    else if (!world.paths.has(moves.path)) add(`${at}.path`, `no path "${moves.path}" to walk`);
  } else if (moves.path !== undefined) add(`${at}.path`, `only a patrol walks a path (this thing ${moves.does === 'none' ? 'does nothing' : moves.does})`);
}

/** The references an effect makes; `spawners` is the card's (null in a touch rule or a brick: a `spawner` effect needs a card). */
function effectIssues(effect: Effect, at: string, world: World, spawners: ReadonlySet<string> | null, add: Add) {
  switch (effect.do) {
    case 'count':
      if (!world.counts.has(effect.count)) add(`${at}.count`, `no count "${effect.count}" in this game`);
      return;
    case 'open':
    case 'spawn':
      if (!world.things.has(effect.thing)) add(`${at}.thing`, `no thing "${effect.thing}" in this game`);
      return;
    case 'light':
      if (effect.thing !== undefined && !world.things.has(effect.thing)) add(`${at}.thing`, `no thing "${effect.thing}" in this game`);
      return;
    case 'go':
      if (!world.cards.has(effect.card)) add(`${at}.card`, `no card "${effect.card}" in this game`);
      return;
    case 'spawner':
      if (spawners === null) add(`${at}.spawner`, 'a spawner lives on a card: only a moment there can switch one');
      else if (!spawners.has(effect.spawner)) add(`${at}.spawner`, `no spawner "${effect.spawner}" on this card`);
      return;
    case 'mode': {
      const modes = world.modes.get(effect.thing);
      if (!modes) add(`${at}.thing`, `no thing "${effect.thing}" in this game`);
      else if (!modes.has(effect.mode)) add(`${at}.mode`, `"${effect.thing}" has no mode "${effect.mode}"`);
      return;
    }
    default:
      return;
  }
}

function triggerIssues(when: Trigger, at: string, world: World, add: Add) {
  switch (when.on) {
    case 'count':
    case 'best':
      if (!world.counts.has(when.count)) add(`${at}.count`, `no count "${when.count}" in this game`);
      return;
    case 'touch':
      if (!world.things.has(when.a)) add(`${at}.a`, `no thing "${when.a}" in this game`);
      if (!world.things.has(when.b)) add(`${at}.b`, `no thing "${when.b}" in this game`);
      return;
    case 'light':
    // v2.0 step 10b: a break names the thing whose copies break.
    case 'break':
      if (!world.things.has(when.thing)) add(`${at}.thing`, `no thing "${when.thing}" in this game`);
      return;
    default:
      return;
  }
}

/** `card`: the card the moment is on (absent in a brick: its moments join the card it lands on, checked there). */
function momentIssues(moment: Moment, at: string, world: World, spawners: ReadonlySet<string>, add: Add, card?: Card) {
  triggerIssues(moment.when, `${at}.when`, world, add);
  effectIssues(moment.then, `${at}.then`, world, spawners, add);
  if (moment.every && (moment.when.on === 'start' || moment.when.on === 'time')) add(`${at}.every`, `a moment at ${moment.when.on === 'start' ? 'the start' : 'a time'} comes once`);
  // v2.0 step 12: the rule cards that can never work: a floor or a lift with no touch to name what it acts on, a miss where
  // nothing can be missed or more misses than the card ever sees (`cards.ts` `momentFits`).
  if (!effectFitsTrigger(moment.then.do, moment.when.on))
    add(`${at}.then.do`, `"${EFFECT_FEEL[moment.then.do].label}" acts on what a touch meets, so it needs a "${TRIGGER_FEEL.touch.label}" rule card (this one comes ${triggerReads(moment.when, { things: [...world.cast] })})`);
  if (!card || moment.when.on !== 'miss') return;
  if (!triggerFits('miss', card.kind)) {
    add(`${at}.when.on`, `"${TRIGGER_FEEL.miss.label}" plays on a Beat or an Ask card (this rule card is on ${aCard(card.kind)})`);
    return;
  }
  const most = card.kind === 'beat' ? (card.misses ?? BEAT_MISSES_DEFAULT) : card.kind === 'ask' ? card.questions.length : 0;
  const why = card.kind === 'beat' ? `this Beat card is lost at ${plural(most, 'miss', 'misses')}` : `this Ask card asks ${plural(most, 'question')}`;
  if (moment.when.times > most) add(`${at}.when.times`, `"${triggerLabel(moment.when)}" never comes: ${why}`);
}

function cardIssues(card: Card, at: string, world: World, caps: Caps, add: Add) {
  const placed = new Map<string, number>();
  card.put.forEach((p, i) => {
    if (!world.things.has(p.of)) add(`${at}.put[${i}].of`, `no thing "${p.of}" in this game`);
    placed.set(p.of, (placed.get(p.of) ?? 0) + 1);
  });
  if (card.put.length > caps.onScreen) add(`${at}.put`, capMessage('things on a card', caps.onScreen, card.put.length));
  const moments = card.moments ?? [];
  if (moments.length > caps.moments) add(`${at}.moments`, capMessage('rule cards on a card', caps.moments, moments.length));
  const spawners = new Set((card.spawners ?? []).map((s) => s.id));
  unique(card.spawners ?? [], `${at}.spawners`, add);
  (card.spawners ?? []).forEach((s, i) => {
    if (!world.things.has(s.thing)) add(`${at}.spawners[${i}].thing`, `no thing "${s.thing}" in this game`);
    if (s.beat !== undefined && !world.beats.has(s.beat)) add(`${at}.spawners[${i}].beat`, `no beat "${s.beat}" in this game`);
    // v2.0 step 10: a pair's gate is a thing of the game.
    if (s.gate !== undefined && !world.things.has(s.gate)) add(`${at}.spawners[${i}].gate`, `no thing "${s.gate}" in this game`);
  });
  moments.forEach((m, i) => momentIssues(m, `${at}.moments[${i}]`, world, spawners, add, card));
  (card.joints ?? []).forEach((j, i) => {
    if (j.a === j.b) add(`${at}.joints[${i}].b`, 'a joint ties two different things');
    for (const end of ['a', 'b'] as const) {
      if (!placed.has(j[end])) add(`${at}.joints[${i}].${end}`, `"${j[end]}" is not placed on this card`);
    }
  });
  // Eight lights at once: a light is on every placed copy of its thing. Since v2.0 step 5 a light may also sit on a
  // thing the card spawns (a spawner's, or a rule card's `spawn`): its copies carry it, and the runtime counts them
  // when they come (the dimmest beyond eight are dropped), so only the placed copies count here.
  const spawned = new Set<string>((card.spawners ?? []).flatMap((s) => (s.gate ? [s.thing, s.gate] : [s.thing])));
  for (const m of moments) if (m.then.do === 'spawn') spawned.add(m.then.thing);
  let lit = 0;
  (card.lights ?? []).forEach((light, i) => {
    const copies = placed.get(light.thing);
    if (copies !== undefined) lit += copies;
    else if (!spawned.has(light.thing)) add(`${at}.lights[${i}].thing`, `"${light.thing}" is not placed or spawned on this card, so the light would light nothing`);
  });
  if (lit > caps.lights) add(`${at}.lights`, capMessage('lights lit at once on a card (a light counts once per placed copy of its thing)', caps.lights, lit));
  card.reset?.forEach((id, i) => {
    if (!world.counts.has(id)) add(`${at}.reset[${i}]`, `no count "${id}" in this game`);
  });
  if (card.goal) {
    const g = card.goal;
    if (g.kind === 'collect' && !world.counts.has(g.count)) add(`${at}.goal.count`, `no count "${g.count}" in this game`);
    if ((g.kind === 'reach' || g.kind === 'clear') && !placed.has(g.thing)) add(`${at}.goal.thing`, `"${g.thing}" is not placed on this card`);
  }
  if (card.next !== undefined) {
    if (!world.cards.has(card.next)) add(`${at}.next`, `no card "${card.next}" in this game`);
    else if (card.next === card.id) add(`${at}.next`, 'a card cannot follow itself');
  }
  // v2.0 step 11: the card's hero (the first placed thing with a Control) needs a verb that plays on this kind (`CARD_VERBS`).
  const hero = cardHeroOf({ things: world.cast }, card);
  if (hero) {
    const verbs = (hero.control ?? []).map((c) => c.does);
    if (!cardPlays(card.kind, verbs)) {
      const elsewhere = (hero.control ?? []).find((c) => VERB_HOME[c.does] !== card.kind);
      const plays = CARD_VERBS[card.kind] ?? [];
      add(
        `${at}.kind`,
        `${hero.name} is the hero of ${aCard(card.kind)}, but nothing it does plays there (that hero can ${orList(plays.map((v) => VERB_FEEL[v].reads))})` +
          (elsewhere ? `; "${controlLabel(elsewhere)}" plays on ${aCard(VERB_HOME[elsewhere.does])}` : ''),
      );
    }
  }
  // v2.0 step 10c: each camera word on the cards it fits: `follow` on a Run or Arena card, `frame` on an Aim card.
  if ('camera' in card && card.camera === 'frame' && card.kind !== 'aim') add(`${at}.camera`, 'only an Aim card frames its play (`frame`)');
  if ('camera' in card && card.camera === 'follow' && card.kind === 'aim') add(`${at}.camera`, 'an Aim card stays still or frames its play (`scroll` or `frame`)');
  switch (card.kind) {
    case 'arena':
      // v2.0 step 10c: an arena bigger than the screen needs the camera that follows the hero across it.
      if ((card.screens ?? 1) > 1 && card.camera !== 'follow') add(`${at}.screens`, 'an arena bigger than one screen needs `camera: follow`');
      return;
    case 'beat':
      if (!world.beats.has(card.beat)) add(`${at}.beat`, `no beat "${card.beat}" in this game`);
      // v2.0 step 18: the notes wear things of the game, one a lane.
      card.notes?.forEach((id, i) => {
        if (!world.things.has(id)) add(`${at}.notes[${i}]`, `no thing "${id}" in this game`);
      });
      if (card.notes && card.notes.length > (card.lanes ?? 1)) add(`${at}.notes`, `one note thing a lane: this card has ${plural(card.lanes ?? 1, 'lane')}`);
      return;
    case 'ask':
      card.questions.forEach((q, i) => {
        if (q.right >= q.answers.length) add(`${at}.questions[${i}].right`, `the right answer is number ${q.right + 1}, the question has ${plural(q.answers.length, 'answer')}`);
        // v2.0 step 18: a picture for every answer, each a thing of the game.
        if (q.shows && q.shows.length !== q.answers.length) add(`${at}.questions[${i}].shows`, `one picture an answer: ${plural(q.answers.length, 'answer')}, ${plural(q.shows.length, 'picture')}`);
        q.shows?.forEach((id, j) => {
          if (!world.things.has(id)) add(`${at}.questions[${i}].shows[${j}]`, `no thing "${id}" in this game`);
        });
        const seen = new Set<string>();
        q.answers.forEach((a, j) => {
          const key = a.trim().toLowerCase();
          if (seen.has(key)) add(`${at}.questions[${i}].answers[${j}]`, 'the same answer twice');
          seen.add(key);
        });
      });
      if (card.pass !== undefined && card.pass > card.questions.length) add(`${at}.pass`, `${card.pass} right answers wanted, the card asks ${plural(card.questions.length, 'question')}`);
      if (card.asker !== undefined && !placed.has(card.asker)) add(`${at}.asker`, `"${card.asker}" is not placed on this card`);
      return;
    case 'tell':
      tellIssues(card.pages, `${at}.pages`, world, add, card.id);
      return;
    case 'dress': {
      if (!world.things.has(card.thing)) add(`${at}.thing`, `no thing "${card.thing}" in this game`);
      // v2.0 step 10b: each row dresses a thing of the game, a different one each.
      const dressed = new Set([card.thing]);
      card.more?.forEach((row, r) => {
        if (!world.things.has(row.thing)) add(`${at}.more[${r}].thing`, `no thing "${row.thing}" in this game`);
        else if (dressed.has(row.thing)) add(`${at}.more[${r}].thing`, `"${row.thing}" has a row already: one row a thing`);
        dressed.add(row.thing);
      });
      return;
    }
    default:
      return;
  }
}

/** A Tell card's graph: every choice leads to a page, every page is reached from the first, every page still reaches an ending, one ending is good. */
function tellIssues(pages: ReadonlyArray<{ id: string; who?: string; choices?: ReadonlyArray<{ to: string }>; ending?: string; go?: string }>, at: string, world: World, add: Add, cardId?: string) {
  unique(pages, at, add);
  const index = new Map<string, number>();
  pages.forEach((p, i) => {
    if (!index.has(p.id)) index.set(p.id, i);
  });
  const next = pages.map((p) => (p.ending || p.go ? [] : (p.choices ?? []).map((c) => index.get(c.to)).filter((i): i is number => i !== undefined)));
  pages.forEach((p, i) => {
    if (p.who !== undefined && !world.things.has(p.who)) add(`${at}[${i}].who`, `no thing "${p.who}" in this game`);
    // v2.0 step 18: a page that goes into play ends the story there (the card is won): no choices, no ending, a card of the game.
    if (p.go !== undefined) {
      if (!world.cards.has(p.go)) add(`${at}[${i}].go`, `no card "${p.go}" in this game`);
      else if (p.go === cardId) add(`${at}[${i}].go`, 'a story cannot go into its own card');
      if (p.choices?.length || p.ending) add(`${at}[${i}].go`, 'a page that goes into play has no choices and is not an ending');
      return;
    }
    if (p.ending) {
      if (p.choices?.length) add(`${at}[${i}].choices`, 'an ending has no choices');
      return;
    }
    if (!p.choices?.length) add(`${at}[${i}].choices`, 'a page has choices or is an ending');
    p.choices?.forEach((c, j) => {
      if (!index.has(c.to)) add(`${at}[${i}].choices[${j}].to`, `leads to a page "${c.to}" that is not there`);
    });
  });
  const depth = pages.map(() => -1);
  if (pages.length) {
    depth[0] = 0;
    const queue = [0];
    while (queue.length) {
      const here = queue.shift() as number;
      for (const to of next[here] ?? []) {
        if ((depth[to] ?? -1) < 0) {
          depth[to] = (depth[here] ?? 0) + 1;
          queue.push(to);
        }
      }
    }
  }
  const toEnding = pages.map((p) => p.ending !== undefined || p.go !== undefined);
  let grew = true;
  while (grew) {
    grew = false;
    next.forEach((targets, i) => {
      if (!toEnding[i] && targets.some((t) => toEnding[t])) {
        toEnding[i] = true;
        grew = true;
      }
    });
  }
  pages.forEach((_, i) => {
    if ((depth[i] ?? -1) < 0) add(`${at}[${i}]`, 'no choice leads to this page from the first');
    else if (!toEnding[i]) add(`${at}[${i}]`, 'this page never leads to an ending');
  });
  const endings = pages.filter((p) => p.ending !== undefined || p.go !== undefined);
  if (endings.length === 0) add(at, 'a story needs an ending');
  else if (!endings.some((p) => p.ending === 'good' || p.go !== undefined)) add(at, 'no ending is marked good');
}
