import { describe, expect, it } from 'vitest';
import { BRICKS_MAX, cardHeroOf, validateBrick, validateBrickForPlay, validateCreatorBrick, validateDeckForPlay, type Deck } from '@sap/deck';
import { brickChoices, brickSentence, brickTitleOf, creditLine, dropBrick, makeBrick } from './brick';
import { STARTERS, deckFromStarter, starterNamed } from './starters';

/** v2.0 step 15 (`e2brick`): Brick Maker (a brick of things and rule cards) and the drop into any deck. */
const starter = (name: string, id = `s-${name.replace(/-/g, '').slice(0, 10)}`): Deck => deckFromStarter(starterNamed(name)!, id, 'a guest');
const META = { id: 'b-testbrick1', title: 'Test brick', creator: 'Ana' };
const first = (deck: Deck) => deck.cards[0]!;

describe('makeBrick', () => {
  it('takes the coin of the Run starter with the count its rules name and where it stood; the rule cards picked come too', () => {
    const deck = starter('run-hop');
    const card = first(deck);
    const made = makeBrick(deck, card, { things: ['frog'], moments: [1] }, META);
    if (!made.ok) throw new Error(made.message);
    const { brick } = made;
    // The frog with its stickers, and what its rules name: the coin and the block (brought along), the counts it carries.
    expect(brick.things.map((t) => t.id)).toEqual(['frog', 'coin', 'block']);
    expect(brick.things[0]).toEqual(deck.things.find((t) => t.id === 'frog'));
    expect(brick.counts?.map((c) => c.id)).toEqual(['coins', 'lives']);
    expect(made.along).toEqual(['Coin', 'Block', 'Coins', 'Lives']);
    // The rule card "when coins reach 3, the sky turns to dusk", and every placement of its things on the card.
    expect(brick.moments).toEqual([card.moments![1]]);
    expect(brick.put?.filter((p) => p.of === 'coin')).toHaveLength(4);
    expect(brick.put?.some((p) => p.of === 'ground')).toBe(false);
    expect(validateBrickForPlay(brick).ok).toBe(true);
    expect(validateBrick(brick).ok).toBe(true);
    expect(validateCreatorBrick(brick).ok).toBe(true);
    expect(brickSentence(brick)).toBe('Frog, coin and block, with 1 rule card');
    expect(brickTitleOf(deck, ['frog', 'coin'])).toBe('Frog and Coin');
    // The game itself is untouched.
    expect(deck).toEqual(starter('run-hop'));
  });

  it('a rule card that goes to a card or starts a spawner stays in the game: not offered, not taken; a touch rule that goes to a card stays too', () => {
    const deck = starter('mixed-frog');
    for (const card of deck.cards) {
      const choices = brickChoices(deck, card);
      for (const m of choices.moments) {
        const then = card.moments![m.index]!.then.do;
        expect(m.fits, `${card.id} ${then}`).toBe(then !== 'go' && then !== 'spawner');
      }
      const all = choices.moments.map((m) => m.index);
      const made = makeBrick(deck, card, { things: deck.things.map((t) => t.id), moments: all }, META);
      if (!made.ok) throw new Error(`${card.id}: ${made.message}`);
      expect(made.brick.moments?.some((m) => m.then.do === 'go' || m.then.do === 'spawner') ?? false).toBe(false);
      expect(made.brick.things.some((t) => t.touch?.some((r) => r.then.do === 'go'))).toBe(false);
      expect(made.left).toBe(choices.moments.filter((m) => !m.fits).length + deck.things.flatMap((t) => t.touch ?? []).filter((r) => r.then.do === 'go' || r.then.do === 'spawner').length);
      expect(validateBrickForPlay(made.brick).ok).toBe(true);
    }
  });

  it('every thing of every starter makes a brick that passes the shelf’s check, alone and with every rule card that fits', () => {
    let n = 0;
    for (const s of STARTERS) {
      const deck = starter(s.name);
      for (const card of deck.cards) {
        const fitting = brickChoices(deck, card).moments.filter((m) => m.fits).map((m) => m.index);
        for (const thing of deck.things) {
          for (const moments of [[], fitting]) {
            const made = makeBrick(deck, card, { things: [thing.id], moments }, META);
            if (!made.ok) throw new Error(`${s.name} ${card.id} ${thing.id}: ${made.message}`);
            const checked = validateCreatorBrick(made.brick, { libraryBytes: () => 1 });
            expect(checked.ok ? [] : checked.issues, `${s.name} ${thing.id}`).toEqual([]);
            n += 1;
          }
        }
      }
    }
    expect(n).toBeGreaterThan(80);
  });

  it('nothing picked is refused in words', () => {
    const deck = starter('run-hop');
    expect(makeBrick(deck, first(deck), { things: [], moments: [0] }, META)).toEqual({ ok: false, message: 'Pick at least one thing to make a brick of.' });
  });
});

describe('dropBrick', () => {
  it('drops the Run starter’s coin brick into its own game: every thing a new one (coin-2), the score the game’s own, its rule card and placements on the card', () => {
    const deck = starter('run-hop');
    const card = first(deck);
    const made = makeBrick(deck, card, { things: ['coin'], moments: [1] }, META);
    if (!made.ok) throw new Error(made.message);
    const dropped = dropBrick(deck, made.brick, card.id);
    if (!dropped.ok) throw new Error(dropped.message);
    expect(dropped.ids).toEqual(['coin-2']);
    expect(dropped.deck.things.at(-1)).toMatchObject({ id: 'coin-2', name: 'Coin' });
    // The coins count is the game's own (the same role): no new count.
    expect(dropped.deck.counts).toEqual(deck.counts);
    const after = first(dropped.deck);
    expect(after.put.filter((p) => p.of === 'coin-2')).toHaveLength(4);
    expect(after.moments?.length).toBe((card.moments?.length ?? 0) + 1);
    expect(after.moments?.at(-1)).toEqual(card.moments![1]);
    // An own brick carries no credit.
    expect(dropped.deck.bricks).toBeUndefined();
    expect(validateDeckForPlay(dropped.deck).ok).toBe(true);
    // Again: coin-3.
    const twice = dropBrick(dropped.deck, made.brick, card.id);
    expect(twice.ok && twice.ids).toEqual(['coin-3']);
  });

  it('a brick of a thing with its own count, path and rules lands renamed where it clashes; the rules point at the renamed ids', () => {
    const deck = starter('run-hop');
    const brick = {
      v: 2 as const,
      brick: 'b-bees000001',
      title: 'Bees',
      creator: 'kofi',
      counts: [
        { id: 'coins', label: 'Honey', start: 0, role: 'own' as const },
        { id: 'lives', label: 'Lives', start: 3, role: 'lives' as const, max: 3 },
      ],
      things: [
        { id: 'frog', name: 'Bee', look: { art: 'pack:enemy-1', size: 'small' as const }, body: { is: 'floats' as const }, touch: [{ with: 'coin', then: { do: 'count' as const, count: 'coins', by: 1 }, other: 'vanishes' as const }] },
        { id: 'coin', name: 'Flower', look: { art: 'pack:prop-2', size: 'small' as const }, body: { is: 'ghost' as const } },
      ],
      moments: [{ when: { on: 'count' as const, count: 'coins', reaches: 3 }, then: { do: 'say' as const, line: 'Sweet!' } }],
      put: [
        { of: 'frog', x: 200, y: 300 },
        { of: 'coin', x: 260, y: 300 },
      ],
    };
    expect(validateBrickForPlay(brick).ok).toBe(true);
    const dropped = dropBrick(deck, brick, first(deck).id, { id: brick.brick, title: brick.title, creator: 'kofi' });
    if (!dropped.ok) throw new Error(dropped.message);
    expect(dropped.ids).toEqual(['frog-2', 'coin-2']);
    const bee = dropped.deck.things.find((t) => t.id === 'frog-2')!;
    // Its own count (role own) came as coins-2; a lives count is the game's own.
    expect(dropped.deck.counts?.map((c) => c.id)).toEqual(['coins', 'lives', 'coins-2']);
    expect(bee.touch).toEqual([{ with: 'coin-2', then: { do: 'count', count: 'coins-2', by: 1 }, other: 'vanishes' }]);
    expect(first(dropped.deck).moments?.at(-1)).toEqual({ when: { on: 'count', count: 'coins-2', reaches: 3 }, then: { do: 'say', line: 'Sweet!' } });
    expect(first(dropped.deck).put.slice(-2)).toEqual([
      { of: 'frog-2', x: 200, y: 300 },
      { of: 'coin-2', x: 260, y: 300 },
    ]);
    // The card's hero is still the frog; a brick from the shelf is credited, once.
    expect(cardHeroOf(dropped.deck, first(dropped.deck))?.id).toBe('frog');
    expect(dropped.deck.bricks).toEqual([{ id: 'b-bees000001', title: 'Bees', creator: 'kofi' }]);
    expect(creditLine(dropped.deck)).toBe('Bees by kofi');
    const again = dropBrick(dropped.deck, brick, first(deck).id, { id: brick.brick, title: brick.title, creator: 'kofi' });
    expect(again.ok && again.deck.bricks).toEqual([{ id: 'b-bees000001', title: 'Bees', creator: 'kofi' }]);
  });

  it('every starter’s brick of each thing drops into every starter and plays (or is refused in words, the game unchanged)', () => {
    let played = 0;
    let refused = 0;
    for (const from of STARTERS) {
      const source = starter(from.name);
      for (const thing of source.things) {
        const made = makeBrick(source, first(source), { things: [thing.id], moments: [] }, META);
        if (!made.ok) throw new Error(made.message);
        for (const to of STARTERS) {
          const target = starter(to.name);
          for (const card of target.cards) {
            const dropped = dropBrick(target, made.brick, card.id);
            if (dropped.ok) {
              expect(validateDeckForPlay(dropped.deck).ok).toBe(true);
              played += 1;
            } else {
              expect(dropped.message).toMatch(/^This game can’t take /);
              refused += 1;
            }
          }
        }
      }
    }
    expect(played).toBeGreaterThan(refused * 4);
  });

  it('a one-screen card keeps what lands inside the world; a full credit list refuses in words', () => {
    const run = starter('run-hop');
    const made = makeBrick(run, first(run), { things: ['coin'], moments: [] }, META);
    if (!made.ok) throw new Error(made.message);
    const aim = starter('aim-knock');
    const card = aim.cards.find((c) => c.kind === 'aim')!;
    const dropped = dropBrick(aim, made.brick, card.id);
    if (!dropped.ok) throw new Error(dropped.message);
    for (const p of dropped.deck.cards.find((c) => c.id === card.id)!.put.filter((x) => x.of === dropped.ids[0])) expect(p.x).toBeLessThanOrEqual(360);
    const full = { ...run, bricks: Array.from({ length: BRICKS_MAX }, (_, i) => ({ id: `b-credit${String(i).padStart(4, '0')}`, title: `Brick ${i}`, creator: 'kofi' })) };
    expect(dropBrick(full, made.brick, first(run).id, { id: 'b-another001', title: 'Another', creator: 'ada' })).toEqual({ ok: false, message: `This game credits ${BRICKS_MAX} bricks already.` });
  });
});
