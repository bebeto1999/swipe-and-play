import {
  ART_FEEL,
  BODY_FEEL,
  BODY_KINDS,
  MODES_MAX,
  MODE_WORDS,
  MOVE_FEEL,
  MOVE_KINDS,
  SIZE_FEEL,
  NORMAL_MODE,
  SIZE_WORDS,
  artKind,
  capital,
  momentSentence,
  moveFits,
  thingSentence,
  type Deck,
  type Effect,
  type Mode,
  type Thing,
} from '@sap/deck';
import { ruleReads } from './rule';
import { bodySuits, withThing, type TrayChoice, type TrayRow } from './tray';

/**
 * Modes (v2.0 step 14c; the box's "a small state machine per thing as cards"): a thing's other states, each swapping its
 * Look (the size), its Body or its Moves (`ModeSchema`; the runtime wears a mode's trays over the thing's own from step 4),
 * and the rule cards and touch rules whose THEN is a `mode` effect are the arrows between them. "Normal" is the thing as it
 * is: a mode with nothing swapped, written only once a rule switches back to it. Mode names come from a closed list (nothing
 * is typed). Pure: the editor holds every result to the player's check (`tryEdit`).
 */

/** The thing as it is (a mode that swaps nothing, written when a rule card switches back to it) and the names a mode can take
 * (a closed list; a mode's id is its name): since v2.0 step 14d `@sap/deck`'s, which reads every switch in plain English. */
export { MODE_WORDS, NORMAL_MODE };
export const modeLabel = (id: string) => (id === NORMAL_MODE ? 'Normal' : capital(id.replace(/-/g, ' ')));

/** The thing's own modes (not Normal), in order. */
export const modesOf = (thing: Thing | undefined): Mode[] => (thing?.modes ?? []).filter((m) => m.id !== NORMAL_MODE);

/** The thing as it wears mode `mode`: the mode's look, body and moves over its own. */
export function inMode(thing: Thing, mode: Mode): Thing {
  const worn: Thing = { ...thing, look: mode.look ?? thing.look, body: mode.body ?? thing.body };
  const moves = mode.moves ?? thing.moves;
  if (moves) worn.moves = moves;
  else delete worn.moves;
  return worn;
}

/** A copy of the deck with thing `id`'s mode `mode` changed by `change` (the mode passed is the copy's). */
function withMode(deck: Deck, id: string, mode: string, change: (mode: Mode, thing: Thing) => void): Deck {
  return withThing(deck, id, (t) => {
    const m = t.modes?.find((x) => x.id === mode);
    if (m) change(m, t);
  });
}

/** A new mode for the thing, named `word`: one size up (a huge thing one down), so it shows the moment it is switched on. */
export function addMode(deck: Deck, thingId: string, word: string): Deck {
  return withThing(deck, thingId, (t) => {
    const size = t.look.size ?? 'medium';
    const at = SIZE_WORDS.indexOf(size);
    const bigger = SIZE_WORDS[at + 1] ?? SIZE_WORDS[at - 1] ?? 'big';
    t.modes = [...(t.modes ?? []), { id: word, look: { ...t.look, size: bigger } }];
  });
}

/** The words a new mode can be named here (none at the cap: Normal takes a place once a rule switches back to it). */
export function modeWords(thing: Thing): string[] {
  const used = new Set((thing.modes ?? []).map((m) => m.id));
  if (used.size >= MODES_MAX) return [];
  return MODE_WORDS.filter((w) => !used.has(w));
}

/** Whether an effect switches `thing` to `mode`. */
const switchesTo = (effect: Effect, thing: string, mode: string) => effect.do === 'mode' && effect.thing === thing && effect.mode === mode;

/**
 * Mode `mode` taken off the thing, with every rule card and touch rule that switched to it (nothing points at a mode that
 * is not there); Normal goes too once no other mode is left.
 */
export function removeMode(deck: Deck, thingId: string, mode: string): Deck {
  let next = withThing(deck, thingId, (t) => {
    const kept = (t.modes ?? []).filter((m) => m.id !== mode);
    if (kept.length) t.modes = kept;
    else delete t.modes;
  });
  next = withoutSwitches(next, thingId, mode);
  const left = next.things.find((t) => t.id === thingId);
  if (left?.modes?.length && !modesOf(left).length) next = removeMode(next, thingId, NORMAL_MODE);
  return next;
}

function withoutSwitches(deck: Deck, thingId: string, mode: string): Deck {
  const next = structuredClone(deck);
  for (const card of next.cards) {
    if (!card.moments) continue;
    const kept = card.moments.filter((m) => !switchesTo(m.then, thingId, mode));
    if (kept.length) card.moments = kept;
    else delete card.moments;
  }
  for (const t of next.things) {
    if (!t.touch) continue;
    const kept = t.touch.filter((r) => !switchesTo(r.then, thingId, mode));
    if (kept.length) t.touch = kept;
    else delete t.touch;
  }
  return next;
}

/** The deck ready for `effect`: a switch back to Normal writes the thing's Normal mode first (a mode that swaps nothing). */
export function withNormal(deck: Deck, effect: Effect): Deck {
  if (effect.do !== 'mode' || effect.mode !== NORMAL_MODE) return deck;
  const thing = deck.things.find((t) => t.id === effect.thing);
  if (!thing || thing.modes?.some((m) => m.id === NORMAL_MODE)) return deck;
  return withThing(deck, effect.thing, (t) => (t.modes = [{ id: NORMAL_MODE }, ...(t.modes ?? [])]));
}

/** The mode effects a rule can name: every moded thing's modes, then its Normal ("Frog: Hat", "Frog: Normal"). */
export function modeEffects(deck: Deck): Array<{ key: string; label: string; effect: Effect }> {
  return deck.things.flatMap((t) => {
    const own = modesOf(t);
    if (!own.length) return [];
    return [...own.map((m) => m.id), NORMAL_MODE].map((id) => ({ key: `${t.id}:${id}`, label: `${t.name}: ${modeLabel(id)}`, effect: { do: 'mode', thing: t.id, mode: id } as Effect }));
  });
}

/** Two plain objects with the same keys and values (key order aside). */
const same = (a: object, b: object) => {
  const sorted = (o: object) => JSON.stringify(Object.entries(o).filter(([, v]) => v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)));
  return sorted(a) === sorted(b);
};

const choice = (key: string, label: string, chosen: boolean, apply: (deck: Deck) => Deck): TrayChoice => ({ key, label, chosen, apply });

/**
 * A mode's sheet as rows (the tray's build): Look (its size), Body (what it is: only the bodies that suit the thing's
 * controls and the mode's moves), Moves (what it does on its own: only the moves its body can make). A word the same as the
 * thing's own takes that swap off.
 */
export function modeRows(deck: Deck, thingId: string, modeId: string): TrayRow[] {
  const thing = deck.things.find((t) => t.id === thingId);
  const mode = thing?.modes?.find((m) => m.id === modeId);
  if (!thing || !mode) return [];
  const worn = inMode(thing, mode);
  const edit = (change: (m: Mode, t: Thing) => void) => (d: Deck) => withMode(d, thingId, modeId, change);
  const size = worn.look.size ?? 'medium';
  const art = artKind(worn.look.art);
  const look: TrayRow = {
    tray: 'look',
    label: 'Look',
    add: [],
    pills: [
      {
        key: 'size',
        label: SIZE_FEEL[size].label,
        choices: SIZE_WORDS.map((w) =>
          choice(w, SIZE_FEEL[w].label, size === w, edit((m, t) => {
            const next = { ...(m.look ?? t.look), size: w };
            if (same({ ...next, size: w }, { ...t.look, size: t.look.size ?? 'medium' })) delete m.look;
            else m.look = next;
          })),
        ),
      },
      // v2.0 step 16: the mode's own picture (14c left it for the Hero tray): a door, as on the thing's own tray.
      ...(art ? [{ key: 'art', label: ART_FEEL[art].label, choices: null, door: 'picture' as const }] : []),
    ],
  };
  const is = worn.body.is;
  const body: TrayRow = {
    tray: 'body',
    label: 'Body',
    add: [],
    pills: [
      {
        key: 'is',
        label: BODY_FEEL[is].label,
        choices: BODY_KINDS.filter((b) => b === is || bodySuits({ ...worn, body: { ...worn.body, is: b } }, b)).map((b) =>
          choice(b, BODY_FEEL[b].label, is === b, edit((m, t) => {
            const next = { ...(m.body ?? t.body), is: b };
            if (same(next, t.body)) delete m.body;
            else m.body = next;
          })),
        ),
      },
    ],
  };
  const does = worn.moves?.does ?? 'none';
  const moves: TrayRow = {
    tray: 'moves',
    label: 'Moves',
    add: [],
    pills: [
      {
        key: 'does',
        label: MOVE_FEEL[does].label,
        choices: MOVE_KINDS.filter((w) => w === does || (moveFits(w, is) && (w !== 'patrols' || !!thing.moves?.path))).map((w) =>
          choice(w, MOVE_FEEL[w].label, does === w, edit((m, t) => {
            if (w === (t.moves?.does ?? 'none')) delete m.moves;
            else m.moves = w === 'patrols' ? { ...(t.moves ?? { does: 'patrols' }), does: 'patrols' } : { does: w };
          })),
        ),
      },
    ],
  };
  return [look, body, moves];
}

/** "In its Hat mode: Frog is a big…" (the thing's sentence as it wears the mode). */
export function modeSentence(deck: Deck, thingId: string, modeId: string): string {
  const thing = deck.things.find((t) => t.id === thingId);
  const mode = thing?.modes?.find((m) => m.id === modeId);
  if (!thing || !mode) return '';
  return `In its ${modeLabel(modeId)} mode: ${thingSentence(inMode(thing, mode), deck)}`;
}

/** The rule cards and touch rules that switch the thing to `mode`, in plain words (the state machine's arrows into it). */
export function modeSwitches(deck: Deck, thingId: string, mode: string): string[] {
  const lines: string[] = [];
  for (const card of deck.cards) for (const m of card.moments ?? []) if (switchesTo(m.then, thingId, mode)) lines.push(momentSentence(m, deck, card));
  for (const t of deck.things)
    for (const r of t.touch ?? []) if (switchesTo(r.then, thingId, mode)) lines.push(ruleReads(deck, { thing: t.id, other: r.with }, { then: r.then, other: r.other ?? 'stays' }));
  return lines;
}

/** The tray's Modes section: Normal, the thing's modes (each opens its sheet), and the dashed "+" (the free names). */
export function modesSection(deck: Deck, thingId: string): { modes: Array<{ id: string; label: string }>; add: TrayChoice[] } {
  const thing = deck.things.find((t) => t.id === thingId);
  if (!thing) return { modes: [], add: [] };
  return {
    modes: modesOf(thing).map((m) => ({ id: m.id, label: modeLabel(m.id) })),
    add: modeWords(thing).map((w) => ({ ...choice(`mode-${w}`, modeLabel(w), false, (d) => addMode(d, thingId, w)), mode: w })),
  };
}
