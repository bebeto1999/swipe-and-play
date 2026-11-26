import { describe, expect, it } from 'vitest';
import { validateDeckForPlay, type Deck } from '@sap/deck';
import { copyThingInto } from './copy';
import { STARTERS, deckFromStarter, starterNamed } from './starters';

/** v2.0 step 14d: Copy to another game (a thing into another Studio game, one edit of that game). */
const starter = (name: string, id = `s-${name.replace(/-/g, '').slice(0, 10)}`): Deck => deckFromStarter(starterNamed(name)!, id, 'a guest');

describe('copyThingInto', () => {
  it('copies the frog of the Run starter into the Arena starter with its trays, rules and carried counts, renamed where they clash', () => {
    const from = starter('run-hop');
    const to = starter('arena-swarm');
    const result = copyThingInto(from, 'frog', to);
    if (!result.ok) throw new Error(result.message);
    const ids = to.things.map((t) => t.id);
    expect(result.id).toBe(ids.includes('frog') ? 'frog-2' : 'frog');
    const copy = result.deck.things.find((t) => t.id === result.id)!;
    const frog = from.things.find((t) => t.id === 'frog')!;
    expect(copy.name).toBe('Frog');
    expect(copy.body).toEqual(frog.body);
    expect(copy.control).toEqual(frog.control);
    // Its rules came, and what they name: the other game's own of the same id, else brought in (unplaced).
    for (const rule of copy.touch ?? []) expect(result.deck.things.some((t) => t.id === rule.with), rule.with).toBe(true);
    // Its counts: a count of the same role is the other game's own; the rest come renamed.
    for (const count of copy.counts ?? []) expect(result.deck.counts?.some((c) => c.id === count), count).toBe(true);
    // Placed on the first card, where it stood, inside the world; the other cards and the source untouched.
    expect(result.deck.cards[0]?.put.at(-1)).toMatchObject({ of: result.id });
    expect(result.deck.cards.slice(1)).toEqual(to.cards.slice(1));
    expect(validateDeckForPlay(result.deck).ok).toBe(true);
    expect(from).toEqual(starter('run-hop'));
  });

  it('a thing copied into a game that has one of its id gets a free id; copying twice gives -2 then -3', () => {
    const from = starter('run-hop');
    const once = copyThingInto(from, 'frog', from);
    if (!once.ok) throw new Error(once.message);
    expect(once.id).toBe('frog-2');
    const twice = copyThingInto(from, 'frog', once.deck);
    if (!twice.ok) throw new Error(twice.message);
    expect(twice.id).toBe('frog-3');
    // The copy's rules still point at the game's own coin and block (same ids).
    expect(twice.deck.things.filter((t) => t.id === 'coin')).toHaveLength(1);
  });

  it('a rule that goes to a card stays behind and says so; a mode and its switch come along', () => {
    const from = starter('mixed-frog');
    const frog = from.things.find((t) => t.id === 'frog')!;
    const withGo: Deck = { ...from, things: from.things.map((t) => (t.id === 'frog' ? { ...t, touch: [...(t.touch ?? []), { with: 'ground', then: { do: 'go', card: from.cards[1]!.id } }] } : t)) };
    const result = copyThingInto(withGo, 'frog', starter('run-hop', 's-target0001'));
    if (!result.ok) throw new Error(result.message);
    const copy = result.deck.things.find((t) => t.id === result.id)!;
    expect(copy.touch?.some((r) => r.then.do === 'go')).toBe(false);
    expect(result.left).toEqual(['One rule that goes to a card stayed behind.']);
    expect(copy.modes?.map((m) => m.id)).toEqual(frog.modes?.map((m) => m.id));
    expect(validateDeckForPlay(result.deck).ok).toBe(true);
  });

  it('every thing of every starter into every other starter plays, or is refused in words with nothing changed', () => {
    let copied = 0;
    const refused: string[] = [];
    for (const a of STARTERS) {
      const from = starter(a.name);
      for (const b of STARTERS) {
        if (a === b) continue;
        const to = starter(b.name, 's-targetdeck');
        for (const thing of from.things) {
          const result = copyThingInto(from, thing.id, to);
          if (result.ok) {
            copied += 1;
            expect(validateDeckForPlay(result.deck).ok, `${a.name}:${thing.id} → ${b.name}`).toBe(true);
            expect(result.deck.things.length).toBeGreaterThan(to.things.length);
          } else {
            expect(result.message.length, `${a.name}:${thing.id} → ${b.name}`).toBeGreaterThan(10);
            refused.push(`${a.name}:${thing.id} → ${b.name}: ${result.message}`);
          }
        }
      }
    }
    expect(copied).toBeGreaterThan(100);
    expect(refused).toEqual([]);
  });
});
