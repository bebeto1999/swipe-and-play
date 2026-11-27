import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { creatorPacksOf, creatorPictureRefs, libraryBytesOf, validateCreatorBrick, validateCreatorDeck } from './creator';
import { deckArtRefs } from './art/weight';
import { canRemix, remixBrick, remixChainOf, remixChainWords, remixDeck, remixEarlier, remixLine, remixOf, remixProblems, REMIX_FALLBACK_PACK } from './remix';
import type { Brick, Deck } from './schema';
import { validateDeckForPlay } from './validate';
import { REMIX_CHAIN_MAX } from './vocabulary';

/** v2.0 step 22 (`e2remix`): a remix's copy and its chain of credit. */
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const json = (path: string) => JSON.parse(readFileSync(at(path), 'utf8')) as unknown;
const packs = creatorPacksOf(json('../../../apps/web/public/packs/packs.json'));
const libraryBytes = libraryBytesOf(json('../../../apps/web/public/library/library.json'));
const fixture = (name: string) => json(`../fixtures/${name}.json`) as Deck;
const KEY = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'ab'.repeat(32)}.png`;
const INTO = { id: 's-remix00001', creator: 'mira' };

describe('remix across games', () => {
  it('the chain: the parent’s chain, then the parent; past the cap the original stays', () => {
    expect(remixChainOf({ id: 'puff-flyer', creator: 'Swipe And Play', title: 'Puff Flyer' })).toEqual([{ id: 'puff-flyer', creator: 'Swipe And Play', title: 'Puff Flyer' }]);
    const parent = { id: 's-b', creator: 'kofi', title: 'Puff Party', remix: remixOf({ id: 'puff-flyer', creator: 'Swipe And Play', title: 'Puff Flyer' }) };
    expect(remixChainOf(parent).map((c) => c.id)).toEqual(['puff-flyer', 's-b']);
    let source = { id: 'g-0', creator: 'a', title: 'Zero' } as { id: string; creator: string; title: string; remix?: ReturnType<typeof remixOf> };
    for (let i = 1; i <= REMIX_CHAIN_MAX + 4; i += 1) source = { id: `g-${i}`, creator: 'a', title: `Game ${i}`, remix: remixOf(source) };
    const chain = remixChainOf(source);
    expect(chain).toHaveLength(REMIX_CHAIN_MAX);
    expect(chain[0]?.id).toBe('g-0');
    expect(chain.at(-1)?.id).toBe(source.id);
  });

  it('a catalog deck’s remix: a new id and creator, credited, every part kept, the parent’s preview and "no remix" left behind; it publishes', () => {
    const deck = { ...fixture('mixed-frog'), id: 'frog-goes-to-school', noRemix: true, preview: { poster: 'p.webp' } } as Deck;
    delete deck.remix;
    const { deck: made, swapped } = remixDeck(deck, { id: deck.id, creator: 'Swipe And Play', title: 'Frog Goes to School' }, INTO);
    expect(swapped).toBe(0);
    expect(made).toMatchObject({ id: INTO.id, creator: 'mira', remix: { of: 'frog-goes-to-school', chain: [{ id: 'frog-goes-to-school', creator: 'Swipe And Play', title: 'Frog Goes to School' }] } });
    expect(made).not.toHaveProperty('noRemix');
    expect(made).not.toHaveProperty('preview');
    expect(made.cards).toEqual(deck.cards);
    expect(made.things).toEqual(deck.things);
    expect(validateDeckForPlay(made).ok).toBe(true);
    expect(validateCreatorDeck({ ...made, tier: 'studio' }, { packs, libraryBytes }).ok).toBe(true);
  });

  it('someone’s own pictures stay theirs: the pack stands in (the hero’s slot for the thing played), a Dress option of theirs left out', () => {
    const run = fixture('run-hop');
    const drawn: Deck = { ...run, id: 's-kofi000001', things: run.things.map((t) => (t.control?.length ? { ...t, look: { ...t.look, art: KEY } } : t.id === 'coin' ? { ...t, look: { ...t.look, art: 'photo:abc' } } : t)) };
    expect(creatorPictureRefs(drawn)).toHaveLength(2);
    const { deck: made, swapped } = remixDeck(drawn, { id: drawn.id, creator: 'kofi', title: 'Frog Hop' }, INTO);
    expect(swapped).toBe(2);
    expect(creatorPictureRefs(made)).toEqual([]);
    const hero = made.things.find((t) => t.control?.length);
    expect(hero?.look.art).toBe('pack:hero');
    expect(made.things.find((t) => t.id === 'coin')?.look.art).toBe('pack:prop-1');
    expect(validateCreatorDeck({ ...made, tier: 'studio' }, { packs, libraryBytes }).ok).toBe(true);
    // The Dress starter's sample "Drawn by you" (another account's key) is left out of the remix.
    const dress = fixture('dress-frog');
    const dressed = remixDeck({ ...dress, id: 's-dress00001' }, { id: 's-dress00001', creator: 'kofi', title: 'Dress' }, INTO);
    expect(creatorPictureRefs(dressed.deck)).toEqual([]);
    expect(dressed.swapped).toBeGreaterThan(0);
    expect(validateDeckForPlay(dressed.deck).ok).toBe(true);
  });

  it('a deck without a pack (a Lite game opened in Studio keeps library art) takes the fallback pack for a stand-in', () => {
    const run = fixture('run-hop');
    const plain: Deck = { ...run, id: 's-lite000001', things: run.things.map((t, i) => ({ ...t, look: { ...t.look, art: i === 0 ? KEY : '/library/runner/ground/neon.svg' } })) };
    delete plain.pack;
    const made = remixDeck(plain, { id: plain.id, creator: 'kofi', title: 'Sky' }, INTO).deck;
    expect(made.pack).toBe(REMIX_FALLBACK_PACK);
    expect(deckArtRefs(made).some((r) => r.startsWith('photos/'))).toBe(false);
    // Without a picture to stand in for, the deck keeps no pack.
    const library: Deck = { ...plain, things: plain.things.map((t) => ({ ...t, look: { ...t.look, art: '/library/runner/ground/neon.svg' } })) };
    expect(remixDeck(library, { id: plain.id, creator: 'kofi', title: 'Sky' }, INTO).deck.pack).toBeUndefined();
  });

  it('a brick from the shelf remixes as a brick, credited, its "no remix" left behind', () => {
    const brick: Brick = { v: 2, brick: 'b-coinrun001', title: 'Coin run', creator: 'kofi', noRemix: false, things: [{ id: 'coin', name: 'Coin', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'still' } }] } as Brick;
    const made = remixBrick(brick, { id: brick.brick, creator: 'kofi', title: brick.title }, { id: 'b-mira000001', creator: 'mira' });
    expect(made).toMatchObject({ brick: 'b-mira000001', creator: 'mira', remix: { of: 'b-coinrun001', chain: [{ id: 'b-coinrun001', creator: 'kofi', title: 'Coin run' }] } });
    expect(made).not.toHaveProperty('noRemix');
    expect(validateCreatorBrick(made, { libraryBytes }).ok).toBe(true);
    expect(validateCreatorBrick({ ...made, remix: { of: 'b-x', chain: [] } }, { libraryBytes }).ok).toBe(false);
  });

  it('the credit in words, the "no remix" flag, the shape’s problems', () => {
    const remix = { of: 's-b', chain: [{ id: 'puff-flyer', creator: 'Swipe And Play', title: 'Puff Flyer' }, { id: 's-b', creator: 'kofi', title: 'Puff Party' }] };
    expect(remixLine(remix)).toBe('Remix of Puff Party by kofi');
    expect(remixLine({ chain: [{ id: 'x', creator: 'ada' }] })).toBe('Remix of a game by ada');
    expect(remixLine({ chain: [{ id: 'x', creator: 'ada' }] }, 'brick')).toBe('Remix of a brick by ada');
    expect(remixLine({ chain: [] })).toBeNull();
    expect(remixChainWords(remix)).toBe('Puff Flyer by Swipe And Play, then Puff Party by kofi');
    expect(remixEarlier(remix)).toBe(1);
    expect(canRemix({})).toBe(true);
    expect(canRemix({ noRemix: true })).toBe(false);
    expect(remixProblems(undefined, 'a')).toEqual([]);
    expect(remixProblems(remix, 's-c')).toEqual([]);
    expect(remixProblems(remix, 's-b').map((p) => p.path)).toEqual(['remix.of', 'remix.chain']);
    expect(remixProblems({ of: 's-b', chain: [{ id: 'other', creator: 'x' }] }, 's-c').map((p) => p.path)).toEqual(['remix.chain']);
  });
});
