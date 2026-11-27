import { CARD_KINDS, CARD_KIND_LABELS, TITLE_MAX_CHARS, artKind, cardHeroOf, deckNameProblems, type CardKind, type Deck, type Dial, type Thing } from '@sap/deck';
import { LITE_QUESTIONS } from '../create/route';
import type { StudioDraft } from '../studio/drafts';
import { withPicture } from '../studio/pictures';
import { STARTERS, deckFromStarter, type Starter } from '../studio/starters';

/**
 * v2.0 step 28 (`o875u25`, from the Engine UI/UX canvas's L1 to L5): Lite as three questions, as data. A Lite game IS a
 * Studio draft (`studio/drafts.ts`, the record `sap:studio:<owner>`): the same deck Studio edits, under the same id, so a game
 * can start in Lite and continue in Studio with no conversion, and Lite can open it again. Lite asks three questions, each
 * writing the deck fields Studio writes:
 * 1. who's your hero: the hero thing's picture (`look.art`: a pack picture or a drawing, step 16's Hero tray rules);
 * 2. how does it play: the card kind (the starter deck of that kind, the hero's picture, the look and the name carried over)
 *    and the kind's one or two biggest knobs (the deck's dials: Studio's Feel sheet writes the same);
 * 3. make it look yours: the sky (the Time of day dial), the pack (`deck.pack`) and the name (`deck.title`).
 * Then Play once (a real run on the v2 runtime) and Publish through Studio's deck branch (every check runs again).
 *
 * What marks a Lite game is the DRAFT's `lite` field (`StudioDraft.lite`, this device's record), not the deck: the deck that is
 * published is exactly what Studio would publish (its feed order key stays `deck-<kind>`). A game Studio has changed past the
 * three questions (another card, other things, rules) still opens in Lite: its hero, knobs, look and name still work, and only
 * "how it plays" is locked with a line (`kindLock`), so Studio's work is never thrown away.
 */
export const LITE_COPY = {
  /** The screens' pill: "Step 1 of 3". */
  step: (n: number) => `Step ${n} of ${LITE_QUESTIONS.length}`,
  back: 'Back to your games',
  backStep: 'Back a step',
  more: 'More',
  moreLine: 'Studio opens this same game, with every thing, card and rule in it. What you change there shows here too.',
  openStudio: 'Open in Studio',
  next: 'Next',
  hero: {
    title: 'Who’s your hero?',
    line: 'Pick a picture from the pack, or draw one. The game behind plays it at once.',
    drawings: 'Your drawings',
    pack: 'From the pack',
    draw: 'Draw it',
    edit: 'Edit this drawing',
    noPack: 'This game wears no pack.',
  },
  play: {
    title: 'How does it play?',
    line: 'Pick a kind of game. Then set its feel: every pick changes the game you can see.',
    kinds: 'The kind of game',
    knobs: 'How it feels',
    /** A game built past the three questions (a loop, a game Studio changed): the kind stays. */
    locked: (kinds: string) => `This game is built past Lite’s three questions, so it keeps playing as ${kinds}. Change how it plays in Studio.`,
    swapLine: 'A new kind starts from that kind’s small game: your hero, your look and your name come along.',
  },
  look: {
    title: 'Make it look yours',
    line: 'A sky, a pack of pictures and sounds, and a name.',
    sky: 'The sky',
    pack: 'The look',
    shuffle: 'Shuffle the look',
    name: 'Name it',
    nameEmpty: 'Give your game a name: its card shows it.',
    play: 'Play it once',
  },
  tryBack: 'Back to your game',
  publish: {
    title: 'Ready to publish?',
    line: 'This is the card players get. The checks run when you publish: the name, the words and the pictures.',
    card: 'Your card',
    by: (creator: string) => `by ${creator}`,
    checks: 'What gets checked',
    checksLine: 'The name (no other game’s name), the words and the pictures. A game that passes goes live for everyone.',
    remix: 'Remix',
    remixOpen: 'Others may remix it',
    remixNo: 'Keep it as it is',
    publish: 'Publish to the feed',
    guest: 'Sign in on your profile to publish it for everyone. You can play it and keep making it meanwhile.',
    playAgain: 'Play it again',
    studio: 'Keep going in Studio',
    notPlayed: 'Play it once first: a quick run shows you what players get.',
  },
  missing: 'This game is not on this device any more.',
  making: 'Making your game…',
} as const;

/** The draft's Lite mark. */
export const LITE_MARK_VERSION = 1;
export interface LiteMark {
  /** The starter it began from (`run-hop`, `catalog-puff-flyer`). */
  readonly starter: string;
  readonly version: typeof LITE_MARK_VERSION;
}
export const liteMark = (starter: string): LiteMark => ({ starter, version: LITE_MARK_VERSION });
/** Whether a draft is a Lite game (made by the three questions; it may since have been changed in Studio). */
export const isLiteDraft = (draft: Pick<StudioDraft, 'lite'>): boolean => draft.lite?.version === LITE_MARK_VERSION;

/**
 * Question 2's knobs: each kind's one or two biggest dials (the deck's own dials, which Studio's Feel sheet writes too). The
 * sky (Time of day) is question 3's; Darkness stays Studio's.
 */
export const LITE_KNOBS: Readonly<Record<CardKind, readonly Dial[]>> = {
  run: ['speed', 'gravity'],
  arena: ['speed', 'chaos'],
  aim: ['gravity', 'bounce'],
  beat: ['speed'],
  ask: ['speed', 'gravity'],
  tell: ['speed'],
  dress: ['speed', 'bounce'],
};

/** The hero: the first card's player (the first placed thing with a Control), else the first thing with a Control, else the first thing. */
export function heroOf(deck: Deck): Thing | undefined {
  const first = deck.cards[0];
  return (first ? cardHeroOf(deck, first) : undefined) ?? deck.things.find((t) => (t.control?.length ?? 0) > 0) ?? deck.things[0];
}

/** The kind the game plays as: its first card's. */
export const kindOf = (deck: Deck): CardKind => deck.cards[0]?.kind ?? 'run';

/** The starter deck of a kind (Studio's eight: one per kind; the mixed one is no kind's). */
export const kindStarter = (kind: CardKind): Starter | undefined => STARTERS.find((s) => s.kind === kind);

/** The kinds question 2 offers, each with its starter's title. */
export const LITE_KINDS: ReadonlyArray<{ kind: CardKind; label: string; starter: Starter }> = CARD_KINDS.flatMap((kind) => {
  const starter = kindStarter(kind);
  return starter ? [{ kind, label: CARD_KIND_LABELS[kind], starter }] : [];
});

/**
 * The deck's shape, the part the three questions never touch: its cards (kind, what is placed, its rule cards), its things
 * (what each is, its stickers but the picture), its counts. Lite's fields (the hero's picture, the dials, the pack, the
 * title, the remix flag) are left out, so a game Lite made and nobody changed in Studio has its starter's shape.
 */
export function liteShape(deck: Deck): string {
  const thing = (t: Thing) => ({
    id: t.id,
    body: t.body,
    moves: t.moves ?? null,
    control: t.control ?? null,
    touch: t.touch ?? null,
    counts: t.counts ?? null,
    modes: (t.modes ?? []).map((m) => m.id),
    size: t.look.size ?? 'medium',
  });
  return JSON.stringify({
    cards: deck.cards.map((c) => {
      const { dials: _dials, name: _name, ...rest } = c as typeof c & { name?: string };
      return rest;
    }),
    things: deck.things.map(thing),
    counts: deck.counts ?? null,
    paths: deck.paths ?? null,
    beats: deck.beats ?? null,
  });
}

/** Two decks of one shape (the fields above equal). */
export const sameShape = (a: Deck, b: Deck): boolean => liteShape(a) === liteShape(b);

/**
 * Whether "how it plays" may be swapped: only on a game that still has its kind starter's shape (Lite's own game, untouched
 * past the three questions). A loop, a catalog deck or a game Studio changed keeps its kind here (`locked`), with its kinds
 * named for the line ("Dress → Run").
 */
export function kindLock(deck: Deck): { locked: boolean; kinds: string } {
  const kinds: string[] = [];
  for (const card of deck.cards) if (!kinds.includes(card.kind)) kinds.push(card.kind);
  const words = kinds.map((k) => CARD_KIND_LABELS[k as CardKind] ?? k).join(' → ') || CARD_KIND_LABELS.run;
  const starter = kindStarter(kindOf(deck));
  if (!starter) return { locked: true, kinds: words };
  const plain = deckFromStarter(starter, deck.id, deck.creator);
  return { locked: !sameShape(deck, plain), kinds: words };
}

/** The hero's picture, when it is one that carries to another hero (a pack slot, a drawing on the device or checked); null for a URL or none. */
export function heroPicture(deck: Deck): string | null {
  const hero = heroOf(deck);
  const art = hero?.look.art ?? null;
  if (!art) return null;
  const kind = artKind(art);
  return kind === 'pack' || kind === 'local' || kind === 'screened' ? art : null;
}

/**
 * Question 2's kind swap: the game becomes that kind's starter under the same id, and what the other questions set comes
 * along: the title, the pack, the deck's dials, the remix flag, and the hero's picture onto the new hero (a pack slot the new
 * pack has too; a drawing of this game, which lives under the game's id). Pure; the caller holds it to the player's check.
 */
export function swapKind(deck: Deck, starter: Starter, creator: string = deck.creator): Deck {
  const next = deckFromStarter(starter, deck.id, creator);
  const picture = heroPicture(deck);
  const hero = heroOf(next);
  const carried: Deck = {
    ...next,
    title: deck.title,
    pack: deck.pack ?? next.pack,
    ...(deck.dials ? { dials: { ...next.dials, ...deck.dials } } : {}),
    ...(deck.noRemix ? { noRemix: true } : {}),
    ...(deck.tags.length ? { tags: [...deck.tags] } : {}),
  };
  return picture && hero && picture !== hero.look.art ? withPicture(carried, { thing: hero.id }, picture) : carried;
}

/** Question 3's name check: another game's name in the title (the names list reads names, not sentences; the words go at Publish). */
export function nameProblem(deck: Deck, title: string): string | null {
  const trimmed = title.trim().slice(0, TITLE_MAX_CHARS);
  if (!trimmed) return null;
  return deckNameProblems({ ...deck, title: trimmed }).find((p) => p.field === 'title')?.message ?? null;
}

// ---------------------------------------------------------------------------------------------
// Question 3's looks: the packs, read from `/packs/packs.json` once a page.
// ---------------------------------------------------------------------------------------------

export interface LiteLook {
  readonly id: string;
  readonly name: string;
  /** Three of the pack's colours (its palette, spread), the tile's swatch. */
  readonly swatch: readonly string[];
}

/** Three colours spread over a palette (the tile is a swatch, not an atlas crop: no canvas, one small index for every pack). */
export function swatchOf(palette: readonly string[]): string[] {
  if (!palette.length) return ['#888', '#aaa', '#ccc'];
  const at = (f: number) => palette[Math.min(palette.length - 1, Math.floor(f * palette.length))] as string;
  return [at(0.15), at(0.5), at(0.85)];
}

export const PACK_INDEX_URL = '/packs/packs.json';
let looks: Promise<LiteLook[]> | null = null;

/** Every pack as a look (none when the index cannot be read), once a page. */
export function liteLooks(fetcher: typeof fetch = fetch): Promise<LiteLook[]> {
  looks ??= fetcher(new URL(PACK_INDEX_URL, typeof window === 'undefined' ? 'http://localhost/' : window.location.href).toString())
    .then((r) => (r.ok ? (r.json() as Promise<{ packs?: Array<{ id?: unknown; name?: unknown; palette?: unknown }> }>) : null))
    .then((index) =>
      (index?.packs ?? [])
        .filter((p): p is { id: string; name: string; palette: string[] } => typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.palette))
        .map((p) => ({ id: p.id, name: p.name, swatch: swatchOf(p.palette.filter((c): c is string => typeof c === 'string')) })),
    )
    .catch(() => []);
  return looks;
}

/** Tests only: forget the page's looks. */
export function resetLiteLooks(): void {
  looks = null;
}

/** Shuffle the look: another pack than the one worn (the same one when there is no other). */
export function shuffledLook(current: string | undefined, all: readonly LiteLook[], random: () => number = Math.random): LiteLook | undefined {
  const others = all.filter((l) => l.id !== current);
  if (!others.length) return all[0];
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))];
}

/** The deck wearing pack `id` (every pack has the same slots, so the things' pictures keep their names). */
export const withPack = (deck: Deck, id: string): Deck => ({ ...deck, pack: id });
