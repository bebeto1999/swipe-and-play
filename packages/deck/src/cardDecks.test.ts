import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { packSlotIds, validateAtlasManifest } from './atlas';
import { deckReading } from './cards';
import { deckTexts } from './texts';
import { validateDeck } from './validate';
import { describeIssues } from './validation';

/**
 * v2.0 step 18 (`crtmpl2`): the card kinds beyond Run and Arena, three hand-made decks a kind, beside the loops in
 * `fixtures/cards/`, served in dev only at `/dev/decks/cards/<name>.json`, never in the catalog until step 20. Each
 * validates with the names, wears a pack on disk whose slots it names, reads in plain words, and is visibly its own
 * (a pack, a layout and a twist no other deck of its kind shares). Part 18a: Aim and Beat; 18b: Ask and Tell; 18c: Dress.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CARDS = `${ROOT}packages/deck/fixtures/cards/`;
const json = (file: string): unknown => JSON.parse(readFileSync(`${CARDS}${file}.json`, 'utf8'));
const slotsOf = (pack: string) => {
  const v = validateAtlasManifest(readFileSync(`${ROOT}apps/web/public/packs/${pack}/pack.json`, 'utf8'));
  if (!v.ok) throw new Error(pack);
  return packSlotIds(v.deck);
};

/** The decks: file, title, pack, the kind every card of it shares, and a few words its reading must carry (its twist). */
export const CARD_DECKS = [
  { file: 'pearl-ricochet', title: 'Pearl Ricochet', pack: 'reef', kind: 'aim', reads: ['Bounce off the rocks', 'clear every pearl'] },
  { file: 'ghost-knock', title: 'Ghost Knock', pack: 'creaky-manor', kind: 'aim', reads: ['Pitch black', 'bring ghosts to 11'] },
  { file: 'moon-putt', title: 'Moon Putt', pack: 'moon-camp', kind: 'aim', reads: ['each shot from where the last one stopped', 'reach the flag'] },
  { file: 'dumpling-drums', title: 'Dumpling Drums', pack: 'snack-kitchen', kind: 'beat', reads: ['the notes are strawberries, cookies and cheeses', 'a cupcake appears'] },
  { file: 'keep-the-fire', title: 'Keep the Fire', pack: 'ember', kind: 'beat', reads: ['When you miss 2, the left flame’s light goes out', 'the left flame’s light comes on'] },
  { file: 'rooftop-records', title: 'Rooftop Records', pack: 'night-city', kind: 'beat', reads: ['3 lanes', 'a strict beat', 'Then the chorus'] },
  // Part 18b: Ask and Tell (a deck of mixed kinds names its first card's kind; `kinds` lists them all).
  { file: 'dino-hop-quiz', title: 'Dino Hop Quiz', pack: 'fern-valley', kind: 'ask', reads: ['answers you jump onto', 'jump up through the answers and land on one', 'answers with pictures'] },
  { file: 'ice-quiz-slide', title: 'Ice Quiz Slide', pack: 'ice', kind: 'ask', kinds: ['ask', 'run'], reads: ['a quick clock', 'survive 14 s'] },
  { file: 'sun-riddles', title: 'Sun Riddles', pack: 'desert', kind: 'ask', reads: ['answers with pictures', 'When right answers reach 5, night falls'] },
  { file: 'lost-kite', title: 'The Lost Kite', pack: 'sky-islands', kind: 'tell', kinds: ['tell', 'run', 'aim'], reads: ['the story goes into the chase and the throw', '“Fly after it”'] },
  { file: 'candy-clock', title: 'Candy Clock', pack: 'candy', kind: 'tell', reads: ['8 pages, 3 endings', 'Ten seconds'] },
  { file: 'lantern-path', title: 'Lantern Path', pack: 'creaky-manor', kind: 'tell', reads: ['At 20 s, night falls', 'At 38 s, you lose'] },
  // Part 18c: Dress, a pick worn on the cards after it.
  { file: 'pollen-bug', title: 'Pollen Bug', pack: 'bug-garden', kind: 'dress', kinds: ['dress', 'arena', 'tell'], reads: ['Dress a garden bug in 3 looks', 'bring pollen to 10'] },
  { file: 'show-day', title: 'Show Day', pack: 'sunny-farm', kind: 'dress', kinds: ['dress', 'run', 'ask'], reads: ['the rosette in 3 looks', '“To the show!” tapped'] },
  { file: 'beach-ball', title: 'Beach Ball', pack: 'beach', kind: 'dress', kinds: ['dress', 'aim'], reads: ['Dress a ball in 3 looks', 'reach the bucket'] },
] as const;

describe('the card kinds’ decks (step 18)', () => {
  for (const d of CARD_DECKS) {
    it(`${d.title}: valid with the names, every pack slot it names in ${d.pack}, its cards ${d.kind}, read in plain words`, () => {
      const v = validateDeck(json(d.file), { packSlots: slotsOf(d.pack) });
      expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
      if (!v.ok) return;
      expect(v.deck).toMatchObject({ title: d.title, pack: d.pack, source: 'engine', id: `cards-${d.file}` });
      expect(new Set(v.deck.cards.map((c) => c.kind))).toEqual(new Set('kinds' in d ? d.kinds : [d.kind]));
      expect(v.deck.cards[0]?.kind).toBe(d.kind);
      const reading = JSON.stringify(deckReading(v.deck));
      if (process.env.SAP_PRINT_READING) console.log(reading);
      for (const words of d.reads) expect(reading, d.file).toContain(words);
      // Our names only: no word of a known game.
      expect(deckTexts(v.deck).join(' ')).not.toMatch(/angry bird|golf|guitar hero|piano tiles|\bosu\b|tap tap|beat saber|dance dance|trivia crack|kahoot/i);
    });
  }

  it('the decks are visibly different: no pack twice among a kind, never a loop’s or a starter’s pack', () => {
    const byKind = new Map<string, string[]>();
    for (const d of CARD_DECKS) byKind.set(d.kind, [...(byKind.get(d.kind) ?? []), d.pack]);
    for (const [kind, packs] of byKind) expect(new Set(packs).size, kind).toBe(packs.length);
    const taken = ['puff-sky', 'neon-pulse', 'buggy-hills', 'owlet-keep', 'glow-coils', 'night-road', 'jungle', 'neon', 'stone-keep'];
    for (const d of CARD_DECKS) expect(taken, d.file).not.toContain(d.pack);
  });

  it('refuses the new words written wrong: a reload not on the list, a note of no thing, more note things than lanes', () => {
    const putt = json('moon-putt') as { cards: Array<Record<string, unknown>> };
    const drums = json('dumpling-drums') as { cards: Array<Record<string, unknown>> };
    const messages = (input: unknown) => {
      const v = validateDeck(input);
      return v.ok ? [] : v.issues.map((i) => i.message);
    };
    expect(messages({ ...putt, cards: [{ ...putt.cards[0], reload: 'tee' }] }).join(' ')).toMatch(/start or rest/);
    expect(messages({ ...drums, cards: [{ ...drums.cards[0], notes: ['strawberry', 'kiwi'] }] })).toContain('no thing "kiwi" in this game');
    expect(messages({ ...drums, cards: [{ ...drums.cards[0], lanes: 2 }] })).toContain('one note thing a lane: this card has 2 lanes');
  });

  it('18b: refuses the new words written wrong: pictures not one an answer or of no thing, a page into no card or its own, a page into play with choices, a platforms word not on the list', () => {
    const dino = json('dino-hop-quiz') as { cards: Array<{ questions: Array<Record<string, unknown>> } & Record<string, unknown>> };
    const kite = json('lost-kite') as { cards: Array<{ pages: Array<Record<string, unknown>> } & Record<string, unknown>> };
    const messages = (input: unknown) => {
      const v = validateDeck(input);
      return v.ok ? [] : v.issues.map((i) => i.message);
    };
    const quiz = dino.cards[0]!;
    const withQuestion = (q: Record<string, unknown>) => ({ ...dino, cards: [{ ...quiz, questions: [q, ...quiz.questions.slice(1)] }] });
    expect(messages(withQuestion({ ...quiz.questions[0], shows: ['raptor', 'ptero'] }))).toContain('one picture an answer: 3 answers, 2 pictures');
    expect(messages(withQuestion({ ...quiz.questions[0], shows: ['raptor', 'ptero', 'moose'] }))).toContain('no thing "moose" in this game');
    expect(messages({ ...dino, cards: [{ ...quiz, platforms: 'sticky' }] }).join(' ')).toMatch(/solid or through/);
    const gust = kite.cards[0]!;
    const withPage = (i: number, page: Record<string, unknown>) => ({ ...kite, cards: [{ ...gust, pages: gust.pages.map((p, j) => (j === i ? page : p)) }, ...kite.cards.slice(1)] });
    expect(messages(withPage(1, { ...gust.pages[1], go: 'moon' }))).toContain('no card "moon" in this game');
    expect(messages(withPage(1, { ...gust.pages[1], go: 'gust' }))).toContain('a story cannot go into its own card');
    expect(messages(withPage(1, { ...gust.pages[1], choices: [{ text: 'Back', to: 'start' }] }))).toContain('a page that goes into play has no choices and is not an ending');
  });
});
