import { describe, expect, it } from 'vitest';
import { CAPS, validateDeckForPlay, type Deck } from '@sap/deck';
import { ADD_KINDS, addCardOf, deckRow, moveCardBy, newCard, pickedCardOf, takeOutCard, worldDeck } from './deckrow';
import { STARTERS, deckFromStarter } from './starters';
import { tryEdit } from './tray';

// v2.0 step 14c: screen D as data. The row reads as the canvas draws it (the cards, the arrow words between them); every
// starter takes a card of every kind and still plays (the deck's own player, things and counts travel into it); a card
// moved or taken out keeps the deck playable, and one added then taken out leaves the deck as it was; the world shows the
// picked card by playing the row rotated to it.

const starter = (name: string) => deckFromStarter(STARTERS.find((s) => s.name === name)!, 's-test', 'a guest');

describe('the deck row', () => {
  it('reads the mixed deck as screen D: Run → Ask → Arena → Tell with the rule words between', () => {
    const row = deckRow(starter('mixed-frog'));
    expect(row.map((c) => `${c.n} ${c.label}`)).toEqual(['1 Run', '2 Ask', '3 Arena', '4 Tell']);
    expect(row.map((c) => c.exit)).toEqual(['homework eaten reaches 10', 'right answers reach 3', 'survive 30 s', null]);
  });

  it('shows the picked card in the world by playing the row rotated to it', () => {
    const deck = starter('mixed-frog');
    expect(worldDeck(deck, 'run')).toBe(deck);
    expect(worldDeck(deck, 'arena').cards.map((c) => c.id)).toEqual(['arena', 'tell', 'run', 'ask']);
    expect(deck.cards.map((c) => c.id)).toEqual(['run', 'ask', 'arena', 'tell']);
    expect(validateDeckForPlay(worldDeck(deck, 'tell')).ok).toBe(true);
    expect(pickedCardOf(deck, 'gone').id).toBe('run');
  });

  it('adds a card of every kind to every starter, and the deck still plays', () => {
    for (const s of STARTERS) {
      for (const kind of ADD_KINDS) {
        const deck = starter(s.name);
        const result = addCardOf(deck, kind, deck.cards[0]?.id);
        expect(result.ok, `${s.name} + ${kind}: ${result.ok ? '' : result.message}`).toBe(true);
        if (!result.ok) continue;
        const checked = tryEdit(deck, () => result.deck);
        expect(checked.ok, `${s.name} + ${kind}: ${checked.ok ? '' : checked.message}`).toBe(true);
        expect(result.deck.cards[1]?.kind).toBe(kind);
      }
    }
  });

  it('lets the deck’s own player and counts travel into a new card', () => {
    const deck = starter('run-hop');
    // The frog jumps: an Arena card takes it as its hero; an Aim card needs a shot, so the ball comes with it.
    const arena = newCard(deck, 'arena')!;
    expect(arena.card.put.some((p) => p.of === 'frog')).toBe(true);
    const aim = newCard(deck, 'aim')!;
    expect(aim.things.map((t) => t.id)).toContain('ball');
    // The ground is the deck's own; the Aim card's score is the deck's coins (its score).
    expect(aim.things.map((t) => t.id)).not.toContain('ground');
    expect(aim.counts).toEqual([]);
    const beat = newCard(deck, 'beat')!;
    expect(beat.beats.length).toBe(1);
    expect(newCard(deck, 'run')!.card.id).toBe('run-2');
  });

  it('moves a card and takes one out; one added and taken out leaves the deck as it was', () => {
    const deck = starter('mixed-frog');
    const moved = moveCardBy(deck, 'tell', -1);
    expect(moved.ok && moved.deck.cards.map((c) => c.id)).toEqual(['run', 'ask', 'tell', 'arena']);
    expect(moveCardBy(deck, 'run', -1).ok).toBe(false);
    const out = takeOutCard(deck, 'ask');
    expect(out.ok && validateDeckForPlay(out.deck).ok).toBe(true);
    // The run card's "homework reaches 10 → the quiz" went with the quiz.
    expect(out.ok && out.deck.cards[0]?.moments?.some((m) => m.then.do === 'go')).toBe(false);
    for (const kind of ADD_KINDS) {
      const base = starter('run-hop');
      const added = addCardOf(base, kind);
      expect(added.ok).toBe(true);
      if (!added.ok) continue;
      const id = added.deck.cards[added.deck.cards.length - 1]!.id;
      const back = takeOutCard(added.deck, id);
      expect(back.ok && back.deck, kind).toEqual(base);
    }
    expect(takeOutCard(starter('run-hop'), 'run').ok).toBe(false);
  });

  it('refuses a card past the cap in plain words', () => {
    let deck: Deck = starter('run-hop');
    for (let i = 1; i < CAPS.free.cards; i += 1) {
      const r = addCardOf(deck, 'tell');
      if (!r.ok) throw new Error(r.message);
      deck = r.deck;
    }
    const full = addCardOf(deck, 'run');
    expect(full.ok).toBe(false);
    expect(!full.ok && full.message).toBe('the game is full: at most 8 cards in a game (the Studio tier allows 50)');
  });
});
