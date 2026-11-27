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
 * (a pack, a layout and a twist no other deck of its kind shares). Part 18a: Aim and Beat.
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
] as const;

describe('the card kinds’ decks (step 18)', () => {
  for (const d of CARD_DECKS) {
    it(`${d.title}: valid with the names, every pack slot it names in ${d.pack}, its cards ${d.kind}, read in plain words`, () => {
      const v = validateDeck(json(d.file), { packSlots: slotsOf(d.pack) });
      expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
      if (!v.ok) return;
      expect(v.deck).toMatchObject({ title: d.title, pack: d.pack, source: 'engine', id: `cards-${d.file}` });
      expect(new Set(v.deck.cards.map((c) => c.kind))).toEqual(new Set([d.kind]));
      const reading = JSON.stringify(deckReading(v.deck));
      if (process.env.SAP_PRINT_READING) console.log(reading);
      for (const words of d.reads) expect(reading, d.file).toContain(words);
      // Our names only: no word of a known game.
      expect(deckTexts(v.deck).join(' ')).not.toMatch(/angry|bird|golf|guitar|hero|tiles|osu|tap tap|beat saber|dance/i);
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
});
