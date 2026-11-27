import { INPUT_KINDS, type InputKind } from '@sap/shared';
import {
  ART_FEEL,
  BODY_FEEL,
  BODY_KINDS,
  BODY_STICKERS,
  BREAK_BODIES,
  CONTROL_FITS,
  COUNT_ROLE_FEEL,
  DIAL_CUSTOM_KEYS,
  DIAL_DEFAULTS,
  DIAL_FEEL,
  DIAL_LABELS,
  DIAL_OWN_LABEL,
  DIAL_PARTS,
  DIAL_RANGES,
  DIAL_WORD_LEVELS,
  FATE_FEEL,
  LOOK_STICKERS,
  MOVE_FEEL,
  MOVE_KINDS,
  OTHER_FATES,
  OUTLINE_BODIES,
  PACE_FEEL,
  PACE_WORDS,
  PATH_PLAYS,
  PLAY_FEEL,
  SEGMENT_BODIES,
  SHAPE_FEEL,
  SHAPE_WORDS,
  SIZE_FEEL,
  SIZE_WORDS,
  SPIN_BODIES,
  SPIN_FEEL,
  VERB_FEEL,
  WEIGHT_FEEL,
  WEIGHT_WORDS,
  artKind,
  controlLabel,
  clampDial,
  describeIssues,
  dialNumberLabel,
  dialOwnLabel,
  dialReadingsOf,
  dialWordFor,
  moveFits,
  swapControl,
  thingStickers,
  validateDeckForPlay,
  verbFits,
  type BodyKind,
  type ControlVerb,
  type Deck,
  type Dial,
  type DialRange,
  type Thing,
  type Tray,
} from '@sap/deck';

/**
 * Screen A, "Tap a thing: its stickers" (v2.0 step 14): a thing's six trays as rows of pills, each pill the sticker it
 * wears in its feel words, each with the choices it can be swapped for. The choices are the closed lists of step 11,
 * only the words that FIT the thing (a verb its body can do, a move its body can make), each an edit of the deck the
 * world shows. Nothing is typed and no number shows but a count's `+n`. Plus screen E, the dials as rows of feel words.
 * Pure: the editor applies a choice through `tryEdit`, which holds the deck valid (the player's own check).
 */
export interface TrayChoice {
  readonly key: string;
  readonly label: string;
  readonly chosen: boolean;
  /** The edited deck (a copy). */
  readonly apply: (deck: Deck) => Deck;
  /** v2.0 step 14b: not an edit but a door: opens the rule sheet (screen B) for this thing and that other thing. */
  readonly pair?: string;
  /** v2.0 step 14c: the mode this choice adds; its sheet opens once it is on. */
  readonly mode?: string;
}
export interface TrayPill {
  readonly key: string;
  readonly label: string;
  /** The words it can be swapped for (null: it shows what the thing wears, its choices come in a later part). */
  readonly choices: readonly TrayChoice[] | null;
  /** v2.0 step 16: not a list of words but a door: the Look's picture opens the Hero tray (draw it, or pick from the pack). */
  readonly door?: 'picture';
}
export interface TrayRow {
  readonly tray: Tray;
  readonly label: string;
  readonly pills: readonly TrayPill[];
  /** The dashed "+": stickers this row can take that the thing does not wear yet. */
  readonly add: readonly TrayChoice[];
}

export const TRAY_LABELS: Readonly<Record<Tray, string>> = { look: 'Look', body: 'Body', moves: 'Moves', control: 'Control', touch: 'Touch', counts: 'Counts' };
export const TAKE_OFF = 'Take it off';

/** A copy of the deck with one thing changed by `change` (the thing passed is the copy's). */
export function withThing(deck: Deck, id: string, change: (thing: Thing) => void): Deck {
  const next = structuredClone(deck);
  const thing = next.things.find((t) => t.id === id);
  if (thing) change(thing);
  return next;
}

/** Sets an optional word, dropping it at its default (a deck says only what differs). */
function setWord<T extends object>(target: T, key: keyof T, word: string | undefined, fallback?: string) {
  if (word === undefined || word === fallback) delete target[key];
  else (target as Record<keyof T, unknown>)[key] = word;
}

/** Whether `body` suits everything else the thing wears (its verbs, its move, its look's and body's stickers). */
export function bodySuits(thing: Thing, body: BodyKind): boolean {
  if ((thing.control ?? []).some((c) => !verbFits(c.does, body))) return false;
  if (thing.moves && !moveFits(thing.moves.does, body)) return false;
  if (thing.look.spin && !SPIN_BODIES.includes(body)) return false;
  if (thing.look.segment && !SEGMENT_BODIES.includes(body)) return false;
  if (thing.body.outline && !OUTLINE_BODIES.includes(body)) return false;
  if (thing.body.breaks && !BREAK_BODIES.includes(body)) return false;
  return true;
}

const choice = (key: string, label: string, chosen: boolean, apply: (deck: Deck) => Deck): TrayChoice => ({ key, label, chosen, apply });
/** v2.0 step 14b: a choice that opens the rule sheet for the pair (the deck unchanged until the rule sticks on). */
const ruleDoor = (key: string, label: string, other: string): TrayChoice => ({ key, label, chosen: false, apply: (d) => d, pair: other });
/** The worn rule's door: "Change what happens". */
export const CHANGE_RULE = 'Change what happens';

/** The thing's six trays as screen A draws them. */
export function thingTray(deck: Deck, thingId: string): TrayRow[] {
  const thing = deck.things.find((t) => t.id === thingId);
  if (!thing) return [];
  const id = thing.id;
  const edit = (change: (t: Thing) => void) => (d: Deck) => withThing(d, id, change);
  const name = (other: string) => deck.things.find((t) => t.id === other)?.name ?? other;
  const stickers = thingStickers(thing, deck);
  const { look, body, moves } = thing;

  // Look: where the picture comes from (since v2.0 step 16 a door to the Hero tray: draw it, or pick from the pack), the
  // size, mirrored, a flip in the air.
  const lookPills: TrayPill[] = [];
  const art = artKind(look.art);
  if (art) lookPills.push({ key: 'art', label: ART_FEEL[art].label, choices: null, door: 'picture' });
  lookPills.push({ key: 'size', label: SIZE_FEEL[look.size ?? 'medium'].label, choices: SIZE_WORDS.map((w) => choice(w, SIZE_FEEL[w].label, (look.size ?? 'medium') === w, edit((t) => setWord(t.look, 'size', w, 'medium')))) });
  lookPills.push({
    key: 'flip',
    label: look.flip ? LOOK_STICKERS.flip.label : 'Facing ahead',
    choices: [choice('ahead', 'Facing ahead', !look.flip, edit((t) => delete t.look.flip)), choice('flip', LOOK_STICKERS.flip.label, !!look.flip, edit((t) => (t.look.flip = true)))],
  });
  if (SPIN_BODIES.includes(body.is))
    lookPills.push({ key: 'spin', label: look.spin ? SPIN_FEEL.air.label : 'Lands upright', choices: [choice('none', 'Lands upright', !look.spin, edit((t) => delete t.look.spin)), choice('air', SPIN_FEEL.air.label, look.spin === 'air', edit((t) => (t.look.spin = 'air')))] });

  // Body: what it is (only the bodies that suit the rest), its weight, its shape, whether it breaks.
  const bodyPills: TrayPill[] = [
    { key: 'is', label: BODY_FEEL[body.is].label, choices: BODY_KINDS.filter((b) => b === body.is || bodySuits(thing, b)).map((b) => choice(b, BODY_FEEL[b].label, body.is === b, edit((t) => (t.body.is = b)))) },
    { key: 'weight', label: WEIGHT_FEEL[body.weight ?? 'normal'].label, choices: WEIGHT_WORDS.map((w) => choice(w, WEIGHT_FEEL[w].label, (body.weight ?? 'normal') === w, edit((t) => setWord(t.body, 'weight', w, 'normal')))) },
    { key: 'shape', label: SHAPE_FEEL[body.shape ?? 'box'].label, choices: SHAPE_WORDS.map((w) => choice(w, SHAPE_FEEL[w].label, (body.shape ?? 'box') === w, edit((t) => setWord(t.body, 'shape', w, 'box')))) },
  ];
  if (BREAK_BODIES.includes(body.is))
    bodyPills.push({ key: 'breaks', label: body.breaks ? BODY_STICKERS.breaks.label : 'Never breaks', choices: [choice('no', 'Never breaks', !body.breaks, edit((t) => delete t.body.breaks)), choice('yes', BODY_STICKERS.breaks.label, !!body.breaks, edit((t) => (t.body.breaks = true)))] });
  if (body.outline) bodyPills.push({ key: 'outline', label: BODY_STICKERS.outline.label, choices: null });

  // Moves: what it does on its own (a path is taught by doing, so "Walks a path" is offered once it has one), its pace, how it plays its path.
  const does = moves?.does ?? 'none';
  const moveWords = MOVE_KINDS.filter((m) => m === does || (moveFits(m, body.is) && (m !== 'patrols' || !!moves?.path)));
  const movePills: TrayPill[] = [
    {
      key: 'does',
      label: MOVE_FEEL[does].label,
      choices: moveWords.map((m) =>
        choice(m, MOVE_FEEL[m].label, does === m, edit((t) => {
          if (m === 'none') delete t.moves;
          else t.moves = { ...(t.moves ?? {}), does: m };
        })),
      ),
    },
  ];
  if (moves && does !== 'none') movePills.push({ key: 'pace', label: PACE_FEEL[moves.pace ?? 'normal'].label, choices: PACE_WORDS.map((w) => choice(w, PACE_FEEL[w].label, (moves.pace ?? 'normal') === w, edit((t) => t.moves && setWord(t.moves, 'pace', w, 'normal')))) });
  if (moves && does === 'patrols') movePills.push({ key: 'play', label: PLAY_FEEL[moves.play ?? 'repeat'].label, choices: PATH_PLAYS.map((w) => choice(w, PLAY_FEEL[w].label, (moves.play ?? 'repeat') === w, edit((t) => t.moves && setWord(t.moves, 'play', w, 'repeat')))) });

  // Control: one pill per gesture it wears; the card follows the verb (`swapControl`: Drag sideways → Aim makes a runner a slingshot).
  const worn = new Set((thing.control ?? []).map((c) => c.on));
  const verbsFor = (on: InputKind) => CONTROL_FITS[on].filter((v) => verbFits(v, body.is));
  const takeOff = (on: InputKind) => edit((t) => {
    t.control = (t.control ?? []).filter((c) => c.on !== on);
    if (!t.control.length) delete t.control;
  });
  const controlPills: TrayPill[] = (thing.control ?? []).map((c) => ({
    key: `control-${c.on}`,
    label: controlLabel(c),
    choices: [...verbsFor(c.on).map((v: ControlVerb) => choice(v, controlLabel({ on: c.on, does: v }), c.does === v, (d: Deck) => swapControl(d, id, c.on, { on: c.on, does: v }))), choice('off', TAKE_OFF, false, takeOff(c.on))],
  }));
  const controlAdd = INPUT_KINDS.filter((on) => !worn.has(on)).flatMap((on) => verbsFor(on).map((v) => choice(`${on}-${v}`, controlLabel({ on, does: v }), false, (d: Deck) => swapControl(d, id, on, { on, does: v }))));

  // Touch: the rules it wears; each opens the rule sheet ("Change what happens"), changes what happens to the other thing,
  // or comes off; the "+" (like a pinch, v2.0 step 14b) opens the rule sheet with the other thing picked.
  const touchPills: TrayPill[] = (thing.touch ?? []).map((rule, i) => ({
    key: `touch-${i}`,
    label: stickers.touch[i] ?? name(rule.with),
    choices: [
      ...(rule.then.do === 'say' ? [] : [ruleDoor('change', CHANGE_RULE, rule.with)]),
      ...OTHER_FATES.map((f) => choice(f, FATE_FEEL[f].label, (rule.other ?? 'stays') === f, edit((t) => {
        const r = t.touch?.[i];
        if (r) setWord(r, 'other', f, 'stays');
      }))),
      choice('off', TAKE_OFF, false, edit((t) => {
        t.touch = (t.touch ?? []).filter((_, j) => j !== i);
        if (!t.touch.length) delete t.touch;
      })),
    ],
  }));

  // Counts: what it carries, from the deck's counts.
  const carried = thing.counts ?? [];
  const countPills: TrayPill[] = carried.map((cid, i) => ({
    key: `count-${cid}`,
    label: stickers.counts[i] ?? cid,
    choices: [choice('off', TAKE_OFF, false, edit((t) => {
      t.counts = (t.counts ?? []).filter((c) => c !== cid);
      if (!t.counts.length) delete t.counts;
    }))],
  }));
  const countAdd = (deck.counts ?? []).filter((c) => !carried.includes(c.id)).map((c) => choice(c.id, `${c.label} (${COUNT_ROLE_FEEL[c.role].label})`, false, edit((t) => (t.counts = [...(t.counts ?? []), c.id]))));

  return [
    { tray: 'look', label: TRAY_LABELS.look, pills: lookPills, add: [] },
    { tray: 'body', label: TRAY_LABELS.body, pills: bodyPills, add: [] },
    { tray: 'moves', label: TRAY_LABELS.moves, pills: movePills, add: [] },
    { tray: 'control', label: TRAY_LABELS.control, pills: controlPills, add: controlAdd },
    { tray: 'touch', label: TRAY_LABELS.touch, pills: touchPills, add: deck.things.filter((t) => t.id !== id).map((t) => ruleDoor(`rule-${t.id}`, t.name, t.id)) },
    { tray: 'counts', label: TRAY_LABELS.counts, pills: countPills, add: countAdd },
  ];
}

export type TryEdit = { ok: true; deck: Deck } | { ok: false; message: string };
/**
 * An edit held to the player's own check (`validateDeckForPlay`: the schema, the caps, every reference, the fits; a
 * name is checked at Publish): a deck that would not play is refused in its own plain words, the world unchanged.
 */
export function tryEdit(deck: Deck, change: (deck: Deck) => Deck): TryEdit {
  let next: Deck;
  try {
    next = change(deck);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
  const checked = validateDeckForPlay(next, deck.tier ? { tier: deck.tier } : {});
  if (!checked.ok) return { ok: false, message: describeIssues(checked.issues.slice(0, 1)) };
  return { ok: true, deck: next };
}

// ---------------------------------------------------------------------------------------------
// Screen E: the dials, feel not numbers
// ---------------------------------------------------------------------------------------------
export interface DialRow {
  readonly dial: Dial;
  readonly label: string;
  readonly choices: readonly TrayChoice[];
  /** v2.0 step 29: the row's custom value (the dashed "+" at its end). */
  readonly custom: DialCustom;
}
/**
 * v2.0 step 29 (`xovyv8y`): a dial's custom number at this scope: what is in play (null: a word), where a slider starts
 * (the custom, else the chosen word's level), its ends and step from `DIAL_RANGES`, the lime pill's words, and the edit.
 */
export interface DialCustom {
  readonly key: string;
  readonly range: DialRange;
  readonly value: number | null;
  readonly from: number;
  /** "Your own · 1.6x" while a custom is in play, else "Your own". */
  readonly label: string;
  /** The two ends as they read: ["0x", "3x"], ["0:00", "23:00"]. */
  readonly ends: readonly [string, string];
  readonly reads: (value: number) => string;
  readonly set: (deck: Deck, value: number) => Deck;
}

/** The word a dial reads at on card `cardId` (absent: the game's first card): the card's own, else the deck's, else the default (a custom number reads as its nearest word). */
export const dialWord = (deck: Deck, dial: Dial, cardId?: string | null): string => {
  const card = (cardId ? deck.cards.find((c) => c.id === cardId) : undefined) ?? deck.cards[0];
  return dialReadingsOf(deck, card)[dial].word;
};
/** v2.0 step 29: the custom number in play for a dial on card `cardId` (absent: the first card), clamped; null when a word is. */
export const dialCustom = (deck: Deck, dial: Dial, cardId?: string | null): number | null => {
  const card = (cardId ? deck.cards.find((c) => c.id === cardId) : undefined) ?? deck.cards[0];
  return dialReadingsOf(deck, card)[dial].custom;
};

/**
 * A dial set for the whole game ("Every card"): the deck's word, the cards' own value for that dial taken off so every
 * card feels it; a default is dropped. (14a's only way; since 14c a deck of more than one card sets the picked card's own
 * value by default, `setCardDial`.)
 */
export function setDial(deck: Deck, dial: Dial, word: string): Deck {
  const next = structuredClone(deck);
  const key = DIAL_CUSTOM_KEYS[dial];
  const dials: Record<string, unknown> = { ...(next.dials ?? {}) };
  if (word === DIAL_DEFAULTS[dial]) delete dials[dial];
  else dials[dial] = word;
  // v2.0 step 29: a word picked ends the custom number.
  delete dials[key];
  if (Object.keys(dials).length) next.dials = dials as Deck['dials'];
  else delete next.dials;
  for (const card of next.cards) {
    if (!card.dials || !(dial in card.dials || key in card.dials)) continue;
    const own: Record<string, unknown> = { ...card.dials };
    delete own[dial];
    delete own[key];
    if (Object.keys(own).length) card.dials = own as typeof card.dials;
    else delete card.dials;
  }
  return next;
}

/**
 * v2.0 step 29: a custom number set for the whole game ("Every card"): the deck's number under the dial's own key, held
 * to its cap, its nearest word written beside it (so every reader of words, Lite's rows and "Reads as" among them, says
 * what the game feels like; a default word is dropped), the cards' own word and number for that dial taken off.
 */
export function setDialCustom(deck: Deck, dial: Dial, value: number): Deck {
  const n = clampDial(dial, value);
  const next = setDial(deck, dial, dialWordFor(dial, n));
  next.dials = { ...(next.dials ?? {}), [DIAL_CUSTOM_KEYS[dial]]: n } as Deck['dials'];
  return next;
}

/**
 * v2.0 step 14c, per-card dials ("This card"): card `cardId`'s own word for the dial; the word the card would feel anyway
 * (the deck's, else the default) is dropped, so a card says only what differs. A copy.
 */
export function setCardDial(deck: Deck, cardId: string, dial: Dial, word: string): Deck {
  const next = structuredClone(deck);
  const card = next.cards.find((c) => c.id === cardId);
  if (!card) return next;
  const own: Record<string, unknown> = { ...(card.dials ?? {}) };
  // v2.0 step 29: the card's own number goes with a word picked; a deck-level number is a value the card would feel,
  // so the card keeps its word even when it matches the deck's word beside that number.
  delete own[DIAL_CUSTOM_KEYS[dial]];
  const inherited = dialReadingsOf(deck)[dial];
  if (word === inherited.word && inherited.custom === null) delete own[dial];
  else own[dial] = word;
  if (Object.keys(own).length) card.dials = own as typeof card.dials;
  else delete card.dials;
  return next;
}

/**
 * v2.0 step 29: a custom number for card `cardId` alone ("This card"): its own number under the dial's key, held to its
 * cap, its nearest word beside it when that differs from the deck's word (a card says only what differs). A copy.
 */
export function setCardDialCustom(deck: Deck, cardId: string, dial: Dial, value: number): Deck {
  const n = clampDial(dial, value);
  const next = structuredClone(deck);
  const card = next.cards.find((c) => c.id === cardId);
  if (!card) return next;
  const own: Record<string, unknown> = { ...(card.dials ?? {}) };
  const word = dialWordFor(dial, n);
  const inherited = (deck.dials?.[dial] as string | undefined) ?? DIAL_DEFAULTS[dial];
  if (word === inherited) delete own[dial];
  else own[dial] = word;
  own[DIAL_CUSTOM_KEYS[dial]] = n;
  card.dials = own as typeof card.dials;
  return next;
}

/**
 * The dials as rows of feel words: for the whole game (`cardId` null: the first card's reading, every pick the deck's
 * word), or for card `cardId` alone (its reading, every pick its own word).
 */
export function dialRows(deck: Deck, cardId: string | null = null): DialRow[] {
  return DIAL_PARTS.map(({ dial, words }) => {
    const word = dialWord(deck, dial, cardId);
    const value = dialCustom(deck, dial, cardId);
    const range = DIAL_RANGES[dial];
    const reads = (n: number) => dialNumberLabel(dial, n);
    return {
      dial,
      label: DIAL_LABELS[dial],
      // A word is chosen only while no custom number is in play (the lime pill is then the row's state).
      choices: words.map((w) => choice(w, DIAL_FEEL[dial][w]?.label ?? w, value === null && word === w, (d: Deck) => (cardId ? setCardDial(d, cardId, dial, w) : setDial(d, dial, w)))),
      custom: {
        key: DIAL_CUSTOM_KEYS[dial],
        range,
        value,
        from: value ?? DIAL_WORD_LEVELS[dial][word] ?? range.min,
        label: value === null ? DIAL_OWN_LABEL : dialOwnLabel(dial, value),
        ends: [reads(range.min), reads(range.max)],
        reads,
        set: (d: Deck, n: number) => (cardId ? setCardDialCustom(d, cardId, dial, n) : setDialCustom(d, dial, n)),
      },
    };
  });
}

/** "Tap → Jump" etc. for a screen reader's name of a verb alone. */
export const verbLabel = (verb: ControlVerb) => VERB_FEEL[verb].label;
