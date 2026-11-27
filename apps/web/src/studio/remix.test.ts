import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { creatorPictureRefs, validateCreatorDeck, creatorPacksOf, libraryBytesOf, type Deck } from '@sap/deck';
import { resetCatalogV2Page } from '../catalog/gate';
import { checkCreatorGame } from '../catalog/checkCreatorGame';
import type { CatalogEntry } from '../catalog/catalog';
import { remixRequestOf, remixableOf, requestRemix, takeRemix } from '../create/remixStart';
import type { CreatorGameRow } from '../social/creators';
import { REMIX_COPY, makeRemix, remixRequestFor, remixWordsOf, withNoRemix } from './remix';

/** v2.0 step 22 (`e2remix`): a card's game handed to Studio, and the remixer's own copy. */
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const json = (path: string) => JSON.parse(readFileSync(at(path), 'utf8')) as Record<string, unknown>;
const packs = creatorPacksOf(json('../../public/packs/packs.json'));
const libraryBytes = libraryBytesOf(json('../../public/library/library.json'));
const glow = json('../../catalog-v2/glow-road.json');
const dune = json('../../public/catalog/dune-dash.json');
const INTO = { id: 's-mira000001', creator: 'mira' };
const fetcherOf = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const row = (definition: Record<string, unknown>, over: Partial<CreatorGameRow> = {}): CreatorGameRow => ({ id: 's-kofi000001', template: 'deck-run', category: 'runner', title: 'Frog Hop', creator: 'kofi', creator_handle: 'kofi', avatar: 'star-pink', moods: ['silly'], length: 'short', definition, ...over });

afterEach(() => resetCatalogV2Page());

describe('remix across games, Studio’s side', () => {
  it('a catalog deck fetched from its URL: the remixer’s copy, credited as its card shows it; it publishes', async () => {
    const made = await makeRemix({ id: 'glow-road', title: 'Glow Road', creator: 'Swipe And Play', url: 'http://localhost/catalog/v2/glow-road.json' }, INTO, fetcherOf(glow));
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.deck).toMatchObject({ id: INTO.id, creator: 'mira', remix: { of: 'glow-road', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }] } });
    expect(made.notes).toEqual([]);
    expect(remixWordsOf(made.deck)).toBe('Remix of Glow Road by Swipe And Play');
    expect(validateCreatorDeck({ ...made.deck, tier: 'studio' }, { packs, libraryBytes }).ok).toBe(true);
  });

  it('a v1 game (a catalog game, or a creator’s inline) opens through the converter, its notes kept', async () => {
    const made = await makeRemix({ id: 'dune-dash', title: 'Dune Dash', creator: 'Swipe And Play', game: dune }, INTO);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.deck.remix?.of).toBe('dune-dash');
    expect(made.deck.lite?.template).toBe('runner');
  });

  it('a game whose maker said no does not open; a game that cannot be read says so', async () => {
    const no = await makeRemix({ id: 'glow-road', title: 'Glow Road', creator: 'Swipe And Play', game: { ...glow, noRemix: true } }, INTO);
    expect(no).toEqual({ ok: false, message: REMIX_COPY.no });
    expect(await makeRemix({ id: 'glow-road', title: 'Glow Road', creator: 'Swipe And Play', url: 'http://localhost/x.json' }, INTO, fetcherOf({}, 404))).toEqual({ ok: false, message: REMIX_COPY.failed });
    expect(await makeRemix({ id: 'x', title: 'X', creator: 'a' }, INTO)).toEqual({ ok: false, message: REMIX_COPY.failed });
    expect(await makeRemix({ id: 'x', title: 'X', creator: 'a', game: { nonsense: true } }, INTO)).toEqual({ ok: false, message: REMIX_COPY.cannot });
  });

  it('a creator’s remix remixed again: the chain as its card read it, then the parent; their drawing stays theirs', async () => {
    const parent: Deck = { ...(glow as unknown as Deck), id: 's-kofi000001', creator: 'kofi', remix: { of: 'glow-road', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }] } };
    const hero = parent.things[0]!;
    parent.things = [{ ...hero, look: { ...hero.look, art: `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'ab'.repeat(32)}.png` } }, ...parent.things.slice(1)];
    const made = await makeRemix({ id: 's-kofi000001', title: 'Moth Road', creator: 'kofi', game: parent as unknown as Record<string, unknown> }, INTO);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.deck.remix?.chain.map((c) => `${c.title} by ${c.creator}`)).toEqual(['Glow Road by Swipe And Play', 'Moth Road by kofi']);
    expect(creatorPictureRefs(made.deck)).toEqual([]);
    expect(made.notes[0]).toBe(REMIX_COPY.swapped(1));
  });

  it('the hand-over, the card’s door and a request found by id in the catalog', async () => {
    const entry = { id: 'glow-road', title: 'Glow Road', creator: 'Swipe And Play', url: '/catalog/v2/glow-road.json', source: 'engine' } as CatalogEntry;
    const request = remixRequestOf(entry, 'http://localhost:5173/?catalog=v2');
    expect(request).toEqual({ id: 'glow-road', title: 'Glow Road', creator: 'Swipe And Play', url: 'http://localhost:5173/catalog/v2/glow-road.json' });
    requestRemix(request);
    expect(takeRemix('other')).toBeNull();
    requestRemix(request);
    expect(takeRemix('glow-road')).toEqual(request);
    expect(takeRemix('glow-road')).toBeNull();
    expect(remixableOf(entry)).toBe('yes');
    expect(remixableOf({ ...entry, noRemix: true })).toBe('no');
    expect(remixableOf({ ...entry, source: 'submitted' })).toBeNull();
    expect(await remixRequestFor('glow-road', async () => ({ games: [entry] }))).toMatchObject({ id: 'glow-road', title: 'Glow Road' });
    expect(await remixRequestFor('nope', async () => ({ games: [entry] }))).toBeNull();
    expect(await remixRequestFor('b', async () => ({ games: [{ ...entry, id: 'b', source: 'submitted' }] }))).toBeNull();
  });

  it('"no remix" as one edit, on and off', () => {
    const deck = glow as unknown as Deck;
    expect(withNoRemix(deck, true).noRemix).toBe(true);
    expect(withNoRemix(withNoRemix(deck, true), false)).not.toHaveProperty('noRemix');
  });

  it('behind the catalog gate a published Studio game plays from the feed with its credit and its "no remix"; with the gate off it is dropped', () => {
    const remixed = { ...glow, id: 's-mira000001', creator: 'mira', noRemix: true, remix: { of: 'glow-road', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }] } };
    resetCatalogV2Page(true);
    const entry = checkCreatorGame(row(remixed, { id: 's-mira000001', creator: 'mira', creator_handle: 'mira_m', published_at: '2026-11-26T23:30:00+00:00' }));
    // v2.0 step 26: a published Studio game is "Made in Studio" and came in on its publish day (UTC).
    expect(entry).toMatchObject({ studio: true, added: '2026-11-26' });
    expect(entry).toMatchObject({ id: 's-mira000001', creator: 'mira', creatorHandle: 'mira_m', kinds: ['run'], noRemix: true, remix: { of: 'glow-road', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }] } });
    expect(entry?.game).toMatchObject({ v: 2, id: 's-mira000001' });
    // A deck that would not play is dropped.
    expect(checkCreatorGame(row({ ...remixed, cards: [] }))).toBeNull();
    resetCatalogV2Page(false);
    expect(checkCreatorGame(row(remixed))).toBeNull();
  });
});
