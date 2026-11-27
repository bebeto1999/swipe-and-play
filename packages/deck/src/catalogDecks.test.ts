import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { nameProblems } from '@sap/shared/names';
import { packSlotIds, validateAtlasManifest } from './atlas';
import { deckReading } from './cards';
import { deckTexts } from './texts';
import { validateDeck } from './validate';
import { describeIssues } from './validation';

/**
 * v2.0 step 20c (`e2catlg`): the mixed decks made for the catalog, beside the card kinds' decks in `fixtures/catalog/`,
 * served in dev at `/dev/decks/catalog/<name>.json` and written into the GATED catalog by `npm run catalog` (never public
 * before the owner's switch). Each mixes two card kinds or more into one game (a count, a mode, a beat or a choice carried
 * from one card into the next), validates with the names and its pack's slots, reads in plain words, and wears a pack no
 * other mixed deck wears.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIR = `${ROOT}packages/deck/fixtures/catalog/`;
const json = (file: string): unknown => JSON.parse(readFileSync(`${DIR}${file}.json`, 'utf8'));
const slotsOf = (pack: string) => {
  const v = validateAtlasManifest(readFileSync(`${ROOT}apps/web/public/packs/${pack}/pack.json`, 'utf8'));
  if (!v.ok) throw new Error(pack);
  return packSlotIds(v.deck);
};

/** The decks: file, title, pack, the kinds of its cards in order (each once), and words its reading carries (its twist). */
export const CATALOG_DECKS = [
  { file: 'driving-test', title: 'Driving Test', pack: 'hill-road', kinds: ['ask', 'run'], reads: ['When right answers reach 1, fuel goes up by 5', 'reach the finish flag'] },
  { file: 'pearl-dive', title: 'Pearl Dive', pack: 'reef', kinds: ['run', 'ask'], reads: ['At 10 s, it gets dark', '4 right to pass', 'Your yellow fish, your pearls'] },
  { file: 'snack-shack', title: 'Snack Shack', pack: 'snack-kitchen', kinds: ['ask', 'arena'], reads: ['the dumpling chef grows giant', 'bring snacks to 25'] },
  { file: 'candy-parade', title: 'Candy Parade', pack: 'candy', kinds: ['beat', 'run'], reads: ['the notes are wrapped sweets', 'Cupcakes come in from the right on your beat'] },
  { file: 'moon-base', title: 'Moon Base Lights', pack: 'moon-camp', kinds: ['arena', 'tell'], reads: ['the red beacon’s light comes on', 'Pitch black'] },
  { file: 'ogre-gate', title: 'The Ogre’s Gate', pack: 'stone-keep', kinds: ['tell', 'arena', 'ask', 'run'], reads: ['the story goes into barrels in the yard, the ogre', '“Sneak along the wall”'] },
  { file: 'hatchling-hike', title: 'Hatchling Hike', pack: 'fern-valley', kinds: ['run', 'arena'], reads: ['Find the eggs: they follow you', 'bring eggs to 5'] },
  { file: 'two-pots', title: 'Two Pots Trail', pack: 'desert', kinds: ['aim', 'run', 'ask', 'tell'], reads: ['When the sun stone touches the far pot, go to the cactus shortcut', 'sun stone touches the near pot'] },
] as const;

describe('the catalog’s mixed decks (step 20c)', () => {
  for (const d of CATALOG_DECKS) {
    it(`${d.title}: valid with the names, every pack slot it names in ${d.pack}, its kinds ${d.kinds.join(' → ')}, read in plain words`, () => {
      const v = validateDeck(json(d.file), { packSlots: slotsOf(d.pack) });
      expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
      if (!v.ok) return;
      expect(v.deck).toMatchObject({ pack: d.pack, source: 'engine', id: `catalog-${d.file}`, creator: 'Swipe And Play' });
      expect(v.deck.title.replace("'", '’')).toBe(d.title);
      const kinds: string[] = [];
      for (const c of v.deck.cards) if (!kinds.includes(c.kind)) kinds.push(c.kind);
      expect(kinds).toEqual([...d.kinds]);
      expect(nameProblems([{ text: v.deck.title, title: true }])).toEqual([]);
      const reading = JSON.stringify(deckReading(v.deck));
      if (process.env.SAP_PRINT_READING) console.log(reading);
      for (const words of d.reads) expect(reading, d.file).toContain(words);
      expect(deckTexts(v.deck).join(' ')).not.toMatch(/mario|zelda|pokemon|frogger|crossy|subway surf|temple run|sonic|kirby|donkey kong/i);
    });
  }

  it('the decks are visibly different: no pack twice among them, never a loop’s pack, nor the other mixed decks’ (buggy-hills, jungle)', () => {
    const packs = CATALOG_DECKS.map((d) => d.pack);
    expect(new Set(packs).size).toBe(packs.length);
    for (const taken of ['puff-sky', 'neon-pulse', 'buggy-hills', 'owlet-keep', 'glow-coils', 'night-road', 'jungle']) expect(packs).not.toContain(taken);
    const rows = CATALOG_DECKS.map((d) => d.kinds.join(' → '));
    expect(new Set(rows).size).toBe(rows.length);
  });
});
