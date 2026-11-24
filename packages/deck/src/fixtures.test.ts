import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { deckKinds, deckTemplateKey, dialsOf, heroesOf, isDeckJson, nextCardOf } from './deck';
import { deckTexts } from './texts';
import { validateDeck } from './validate';
import { describeIssues } from './validation';
import { CARD_KINDS, type CardKind } from './vocabulary';

/** The fixtures as the harness and the runtime read them: JSON files under `packages/deck/fixtures/`. */
const DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));
const files = readdirSync(DIR).filter((name) => name.endsWith('.json'));
const load = (name: string): unknown => JSON.parse(readFileSync(`${DIR}${name}`, 'utf8'));
const deckOf = (name: string) => {
  const v = validateDeck(load(name));
  if (!v.ok) throw new Error(`${name}: ${describeIssues(v.issues)}`);
  return v.deck;
};

describe('the fixtures', () => {
  it('are at least one small valid deck per card kind and one mixed deck', () => {
    expect(files.length).toBeGreaterThanOrEqual(CARD_KINDS.length + 1);
    const kinds = new Set<CardKind>();
    for (const name of files) {
      const v = validateDeck(load(name));
      expect(v.ok, `${name}: ${v.ok ? '' : describeIssues(v.issues)}`).toBe(true);
      if (v.ok) for (const kind of deckKinds(v.deck)) kinds.add(kind);
    }
    expect([...kinds].sort()).toEqual([...CARD_KINDS].sort());
  });

  it('every file is a deck by its version field and keeps its own id', () => {
    for (const name of files) {
      const json = load(name);
      expect(isDeckJson(json), name).toBe(true);
      expect((json as { id: string }).id).toBe(`fixture-${name.replace(/\.json$/, '')}`);
    }
  });

  it('the Run and Aim decks are what step 4 must play first: a thumb-driven hero and a goal', () => {
    const run = deckOf('run-hop.json');
    expect(deckKinds(run)).toEqual(['run']);
    expect(heroesOf(run).map((t) => t.id)).toEqual(['frog']);
    expect(run.cards[0]?.goal).toEqual({ kind: 'survive', seconds: 40 });
    const aim = deckOf('aim-knock.json');
    expect(deckKinds(aim)).toEqual(['aim']);
    expect(heroesOf(aim)[0]?.control).toEqual([{ on: 'hdrag', does: 'aim' }]);
    expect(aim.cards[0]?.joints?.[0]?.kind).toBe('rope');
    expect(aim.cards[0]?.goal).toEqual({ kind: 'clear', thing: 'crate' });
  });

  it('the mixed deck is the canvas screen D: Run into Ask into Arena into Tell, the frog and the counts travelling', () => {
    const deck = deckOf('mixed-frog.json');
    expect(deckKinds(deck)).toEqual(['run', 'ask', 'arena', 'tell']);
    const [run, ask, arena, tell] = deck.cards;
    expect(run?.moments?.some((m) => m.then.do === 'go' && m.then.card === 'ask')).toBe(true);
    expect(ask?.moments?.some((m) => m.then.do === 'go' && m.then.card === 'arena')).toBe(true);
    // The frog is placed on every card; the counts are the deck's, so they travel by construction.
    for (const card of deck.cards) expect(card.put.some((p) => p.of === 'frog'), card.id).toBe(true);
    expect(deck.counts?.map((c) => c.id)).toEqual(['homework', 'lives', 'right']);
    expect(nextCardOf(deck, run!)?.id).toBe('ask');
    expect(nextCardOf(deck, tell!)).toBeNull();
    expect(dialsOf(deck, arena)).toMatchObject({ timeOfDay: 'dusk', chaos: 'some', gravity: 'normal', darkness: 'none' });
    expect(deck.remix?.chain[0]?.creator).toBe('ada');
    expect(deckTemplateKey(deck)).toBe('deck-run');
    expect(deckTemplateKey({ ...deck, lite: { template: 'runner', version: '1.1.0' } })).toBe('runner');
  });

  it('deckTexts lists every word the publish filter must see, once, in a stable order', () => {
    const texts = deckTexts(load('mixed-frog.json'));
    expect(texts.slice(0, 5)).toEqual(['Frog Goes to School', 'Frog', 'Coin', 'Block', 'Ground']);
    expect(texts).toContain('Homework eaten');
    expect(texts).toContain('How many legs has a frog?');
    expect(texts).toContain('A tadpole');
    expect(texts).toContain('Detention for everyone who is late!');
    expect(texts).toContain('Sorry I was late');
    expect(texts).toContain('The headmaster smiles. You may keep the homework you ate.');
    expect(new Set(texts).size).toBe(texts.length);
    // Nothing that is not a word a creator typed: no ids, no art refs.
    expect(texts.some((t) => t.startsWith('pack:') || t === 'frog' || t === 'homework')).toBe(false);
    expect(deckTexts(load('dress-frog.json'))).toContain('Top hat');
  });
});
