import { describe, expect, it } from 'vitest';
import { CAPS, validateDeckForPlay, type Deck } from '@sap/deck';
import { STARTERS, deckFromStarter } from './starters';
import { tryEdit } from './tray';
import { draftOf, draftStart, pickWhen, thenRows, thenTiles, timelineRows, touchLines, tryMoment, whenRows, whenTiles, withMoment, withoutMoment, type MomentDraft } from './moments';

// v2.0 step 14c: the rule cards' timeline (screen 6) as data. A card's rule cards read on its timeline as the canvas writes
// them; every WHEN and THEN the composer offers on every card of every starter sticks on and plays (or is refused in plain
// words); a rule card is replaced in place and taken off; Try it brings the moment to the first second; the cap holds.

const starter = (name: string) => deckFromStarter(STARTERS.find((s) => s.name === name)!, 's-test', 'a guest');
const stick = (deck: Deck, cardId: string, index: number | null, draft: MomentDraft) => {
  const made = withMoment(deck, cardId, index, draft);
  return made.ok ? tryEdit(deck, () => made.deck) : made;
};

describe('the rule cards’ timeline', () => {
  it('reads a card’s rule cards on its timeline: the start, by time, then the ones that wait', () => {
    const deck = starter('mixed-frog');
    const run = deck.cards[0]!;
    expect(timelineRows(deck, run).map((r) => [r.at, r.sentence])).toEqual([
      ['0:15', 'At 15 s, everything gets faster.'],
      ['Any time', 'When homework eaten reaches 10, go to the test.'],
      ['Any time', 'When lives reach 0, you lose.'],
    ]);
    const arena = deck.cards[2]!;
    expect(timelineRows(deck, arena)[0]).toMatchObject({ at: 'Start', then: '“Detention for everyone who is late!” pops up' });
    expect(touchLines(deck, run)[0]).toBe('When Frog touches the coin: coins give +1 and vanish.');
  });

  it('offers only WHENs and THENs that fit the card, each filled from the deck', () => {
    const deck = starter('mixed-frog');
    const run = deck.cards[0]!;
    const ask = deck.cards[1]!;
    expect(whenTiles(deck, run).find((t) => t.kind === 'miss')?.trigger).toBeNull();
    expect(whenTiles(deck, ask).find((t) => t.kind === 'miss')?.trigger).toEqual({ on: 'miss', times: 3 });
    const start = draftStart(deck, run);
    expect(start).toEqual({ when: { on: 'time', seconds: 30 }, then: { do: 'sky', to: 'night' }, every: false });
    // Solid and Carry act on what a touch meets: not after a time.
    const tiles = thenTiles(deck, run, start.when);
    expect(tiles.find((t) => t.kind === 'solid')?.effect).toBeNull();
    const touch = whenTiles(deck, run).find((t) => t.kind === 'touch')!.trigger!;
    expect(thenTiles(deck, run, touch).find((t) => t.kind === 'solid')?.effect).toEqual({ do: 'solid' });
    // A Solid THEN gives way when the WHEN changes to a time.
    const solid = { when: touch, then: { do: 'solid' }, every: false } as MomentDraft;
    expect(pickWhen(deck, run, solid, { on: 'time', seconds: 30 }).then.do).not.toBe('solid');
    expect(whenRows(deck, run, start)[0]?.choices.map((c) => c.label)).toEqual(['5 s', '10 s', '15 s', '20 s', '30 s', '45 s', '60 s']);
    const go = thenRows(deck, run, { ...start, then: { do: 'go', card: 'ask' } });
    expect(Array.isArray(go) && go[0]?.choices.map((c) => c.label)).toEqual(['The test', 'The playground', 'After the bell']);
    expect(thenRows(deck, run, { ...start, then: { do: 'say', line: 'Hi' } })).toBe('line');
  });

  it('sticks every offered WHEN and THEN on every card of every starter, and the deck plays or is refused in words', () => {
    let stuck = 0;
    for (const s of STARTERS) {
      const deck = starter(s.name);
      for (const card of deck.cards) {
        for (const w of whenTiles(deck, card)) {
          if (!w.trigger) continue;
          const base = pickWhen(deck, card, draftStart(deck, card), w.trigger);
          const drafts = [...thenTiles(deck, card, w.trigger).flatMap((t) => (t.effect ? [{ ...base, then: t.effect }] : [])), ...whenRows(deck, card, base).flatMap((r) => r.choices.map((c) => c.draft))];
          for (const draft of drafts) {
            const result = stick(deck, card.id, null, draft);
            if (result.ok) {
              stuck += 1;
              expect(validateDeckForPlay(result.deck).ok).toBe(true);
            } else expect(result.message).toMatch(/\w/);
          }
        }
      }
    }
    expect(stuck).toBeGreaterThan(600);
  }, 30_000);

  it('replaces a rule card in place, takes one off, and tries one from its moment', () => {
    const deck = starter('mixed-frog');
    const faster = draftOf(deck.cards[0]!.moments![0]!);
    const slower = { ...faster, then: { do: 'speed', to: 'slower' } } as MomentDraft;
    const replaced = withMoment(deck, 'run', 0, slower);
    expect(replaced.ok && replaced.deck.cards[0]!.moments![0]).toEqual({ when: { on: 'time', seconds: 15 }, then: { do: 'speed', to: 'slower' } });
    expect(replaced.ok && replaced.deck.cards[0]!.moments!.length).toBe(3);
    const off = withoutMoment(deck, 'run', 1);
    expect(off.ok && off.deck.cards[0]!.moments!.map((m) => m.then.do)).toEqual(['speed', 'lose']);
    // Try it: "when homework eaten reaches 10" comes at the first second; a touch stays a touch.
    const tried = tryMoment(deck, 'run', 1, draftOf(deck.cards[0]!.moments![1]!));
    expect(tried.ok && tried.deck.cards[0]!.moments![1]!.when).toEqual({ on: 'time', seconds: 1 });
    expect(deck.cards[0]!.moments![1]!.when.on).toBe('count');
    // A rule card that comes every time is tried once (a moment at a time comes once), and only a WHEN that can come again repeats.
    const every = tryMoment(deck, 'run', 1, { ...draftOf(deck.cards[0]!.moments![1]!), every: true });
    expect(every.ok && every.deck.cards[0]!.moments![1]!.every).toBeUndefined();
    expect(pickWhen(deck, deck.cards[0]!, { ...faster, when: { on: 'count', count: 'homework', reaches: 3 }, every: true }, { on: 'time', seconds: 5 }).every).toBe(false);
  });

  it('holds a card to its 12 rule cards', () => {
    let deck = starter('run-hop');
    const draft = draftStart(deck, deck.cards[0]!);
    for (let i = deck.cards[0]!.moments?.length ?? 0; i < CAPS.free.moments; i += 1) {
      const r = withMoment(deck, 'run', null, { ...draft, when: { on: 'time', seconds: i + 1 } });
      if (!r.ok) throw new Error(r.message);
      deck = r.deck;
    }
    const full = withMoment(deck, 'run', null, draft);
    expect(!full.ok && full.message).toBe('this card is full: at most 12 rule cards on a card');
  });
});
