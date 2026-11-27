import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CREATOR_BRICK_MAX_BYTES, CREATOR_DECK_MAX_BYTES, creatorPacksOf, validateCreatorBrick, creatorPictureRefs, isPictureIssue, libraryBytesOf, validateCreatorDeck, type CreatorDeckOptions } from './creator';
import { deckArtRefs } from './art/weight';
import { deckNameProblems } from './names';
import type { Brick, Deck } from './schema';
import { validateBrick, validateBrickForPlay } from './validate';

/** v2.0 step 14d: a creator's deck as the publish function takes it (the deck branch of the creator check). */
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const json = (path: string) => JSON.parse(readFileSync(at(path), 'utf8')) as unknown;
const packs = creatorPacksOf(json('../../../apps/web/public/packs/packs.json'));
const libraryBytes = libraryBytesOf(json('../../../apps/web/public/library/library.json'));
const base = (): Deck => ({ ...(json('../fixtures/run-hop.json') as Deck), id: 's-abcdefghij' });
const KEY = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'ab'.repeat(32)}.png`;
const options = (more: Partial<CreatorDeckOptions> = {}): CreatorDeckOptions => ({ packs, libraryBytes, ...more });
const withFrogArt = (art: string): Deck => {
  const d = base();
  return { ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, look: { ...t.look, art } } : t)) };
};

describe('validateCreatorDeck (v2.0 step 14d)', () => {
  it('the indexes read: every committed pack with its weight and slots, the library’s pictures by path', () => {
    expect(packs.size).toBeGreaterThanOrEqual(24);
    expect(packs.get('jungle')?.slots).toEqual(expect.arrayContaining(['hero', 'tile', 'prop-1']));
    expect(packs.get('jungle')?.bytes).toBeGreaterThan(50_000);
    expect(libraryBytes('/library/runner/runner/neon.svg')).toBeGreaterThan(0);
    expect(libraryBytes('/library/runner/runner/none.svg')).toBeNull();
  });

  it('takes a Studio deck on its pack, at the Studio tier', () => {
    expect(validateCreatorDeck(base(), options()).ok).toBe(true);
    expect(validateCreatorDeck({ ...base(), tier: 'studio' }, options()).ok).toBe(true);
    // v2.0 step 21: with its progression stickers (a best run, a new game every day); a sticker that cannot work is refused.
    expect(validateCreatorDeck({ ...base(), tier: 'studio', daily: true, progress: { best: 'coins', unlocks: [{ thing: 'coin', best: 5 }] } }, options()).ok).toBe(true);
    expect(validateCreatorDeck({ ...base(), progress: { best: 'lives' } }, options()).ok).toBe(false);
    // v2.0 step 29: a custom dial within its cap passes; past it, refused in the dial's words (the player would clamp it).
    expect(validateCreatorDeck({ ...base(), dials: { gravityX: 1.6, hour: 7 } }, options()).ok).toBe(true);
    const past = validateCreatorDeck({ ...base(), dials: { speedX: 5 } }, options());
    expect(past.ok).toBe(false);
    if (!past.ok) expect(past.issues).toEqual([{ path: 'dials.speedX', message: 'Speed goes from 0.5x to 2x: 5x plays at 2x' }]);
  });

  it('refuses what a creator’s deck cannot carry yet, the size cap, another source, an unknown pack or slot', () => {
    const refused = (deck: unknown) => {
      const checked = validateCreatorDeck(deck, options());
      return checked.ok ? null : checked.issues.map((i) => i.path);
    };
    expect(refused({ ...base(), preview: { poster: 'p.webp' } })).toEqual(['preview']);
    // v2.0 step 22: a remix's credit is allowed in its shape: the chain ends with the game it remixed, never itself.
    expect(refused({ ...base(), remix: { of: 'fixture-run-hop', chain: [] } })).toEqual(['remix.chain']);
    expect(refused({ ...base(), remix: { of: 'fixture-run-hop', chain: [{ id: 'fixture-run-hop', creator: 'kofi', title: 'Frog Hop' }] } })).toBeNull();
    expect(refused({ ...base(), remix: { of: 'b', chain: [{ id: base().id, creator: 'kofi' }, { id: 'b', creator: 'ada' }] } })).toEqual(['remix.chain']);
    expect(refused({ ...base(), source: 'licensed' })).not.toBeNull();
    expect(refused({ ...base(), pack: 'no-such-pack' })).toEqual(['pack']);
    expect(refused(withFrogArt('pack:no-such-slot'))).not.toBeNull();
    const big = { ...base(), title: 'x'.repeat(70_000) };
    expect(JSON.stringify(big).length).toBeGreaterThan(CREATOR_DECK_MAX_BYTES);
    expect(refused(big)).toEqual(['']);
  });

  it('pictures: the pack’s, the library’s or a checked key the bucket weighed; a device picture or an unknown file is a picture issue', () => {
    const picture = (deck: Deck, more: Partial<CreatorDeckOptions> = {}) => {
      const checked = validateCreatorDeck(deck, options(more));
      return checked.ok ? 'ok' : checked.issues.every(isPictureIssue) ? 'picture' : 'game';
    };
    expect(picture(withFrogArt('/library/runner/runner/neon.svg'))).toBe('ok');
    expect(picture(withFrogArt('/library/runner/runner/none.svg'))).toBe('picture');
    expect(picture(withFrogArt('assets/frog.png'))).toBe('picture');
    expect(picture(withFrogArt('photo:p-abcdefghij'))).toBe('picture');
    expect(picture(withFrogArt(KEY))).toBe('picture');
    expect(picture(withFrogArt(KEY), { photos: true })).toBe('picture');
    expect(picture(withFrogArt(KEY), { photos: true, pictureBytes: () => 4096 })).toBe('ok');
    // Weighed: six megabytes of own pictures and a pack are too much (a game issue, not a picture's).
    expect(picture(withFrogArt(KEY), { photos: true, pictureBytes: () => 6 * 1024 * 1024 })).toBe('game');
    expect(creatorPictureRefs(withFrogArt(KEY))).toEqual([KEY]);
  });

  it('every look is a picture: modes, Dress options and a Dress card’s extra rows (step 10b’s garage)', () => {
    const buggy = json('../fixtures/loops/hilltop-buggy.json') as Deck;
    const dress = buggy.cards.find((c) => c.kind === 'dress');
    expect(dress && dress.kind === 'dress' && dress.more?.length).toBeTruthy();
    const rowArt = dress && dress.kind === 'dress' ? dress.more?.[0]?.options[0]?.look.art : undefined;
    expect(deckArtRefs(buggy)).toContain(rowArt);
  });

  it('names come apart from the rules, with their field: the title is title, a thing’s name words, a sentence never', () => {
    const d = base();
    expect(deckNameProblems({ ...d, title: 'Flappy Bird 2' }).map((p) => [p.name, p.field])).toEqual([['Flappy Bird', 'title']]);
    expect(deckNameProblems({ ...d, things: d.things.map((t) => (t.id === 'frog' ? { ...t, name: 'Mighty Eagle' } : t)) }).map((p) => [p.name, p.field, p.path])).toEqual([['Mighty Eagle', 'words', 'things[0].name']]);
    const card = d.cards[0];
    const said = { ...d, cards: [{ ...card, moments: [{ when: { on: 'start' }, then: { do: 'say', line: 'Faster than Mario!' } }] }] };
    expect(deckNameProblems(said)).toEqual([]);
    expect(validateCreatorDeck({ ...d, title: 'Flappy Bird 2' }, options()).ok).toBe(true);
  });
});

describe('validateCreatorBrick (v2.0 step 15: the brick shelf)', () => {
  const brick = (): Brick => ({
    v: 2,
    brick: 'b-coinrun001',
    title: 'Coin run',
    creator: 'Ana',
    counts: [{ id: 'coins', label: 'Coins', start: 0, role: 'score' }],
    things: [
      { id: 'frog', name: 'Frog', look: { art: 'pack:hero' }, body: { is: 'falls' }, control: [{ on: 'tap', does: 'jump' }], touch: [{ with: 'coin', then: { do: 'count', count: 'coins', by: 1 }, other: 'vanishes' }] },
      { id: 'coin', name: 'Coin', look: { art: '/library/runner/runner/neon.svg', size: 'small' }, body: { is: 'ghost' }, modes: [{ id: 'giant', look: { art: 'pack:hero-2', size: 'big' } }] },
    ],
    moments: [{ when: { on: 'count', count: 'coins', reaches: 5 }, then: { do: 'say', line: 'Five!' } }],
    put: [{ of: 'frog', x: 80, y: 480 }],
  });
  const paths = (b: unknown) => {
    const checked = validateCreatorBrick(b, { libraryBytes });
    return checked.ok ? [] : checked.issues.map((i) => i.path);
  };

  it('takes a brick of pack slots (any slot of the fixed kinds) and library pictures the library knows', () => {
    expect(paths(brick())).toEqual([]);
    expect(validateBrickForPlay(brick()).ok).toBe(true);
  });

  it('refuses its size, a thing it places but does not carry, an own picture, an unknown library picture or slot kind, a rule card that needs a card', () => {
    expect(validateCreatorBrick({ ...brick(), things: [{ ...brick().things[0], name: 'x'.repeat(CREATOR_BRICK_MAX_BYTES) }] }, { libraryBytes }).ok).toBe(false);
    expect(paths({ ...brick(), put: [{ of: 'bee', x: 0, y: 0 }] })).toEqual(['put[0].of']);
    const art = (a: string) => ({ ...brick(), things: brick().things.map((t) => (t.id === 'coin' ? { ...t, look: { ...t.look, art: a } } : t)) });
    expect(paths(art(KEY))).toEqual(['things[1].look.art']);
    expect(validateCreatorBrick(art(KEY), { libraryBytes }).ok ? '' : (validateCreatorBrick(art(KEY), { libraryBytes }) as { issues: Array<{ message: string }> }).issues[0]?.message).toMatch(/^a picture of your own/);
    expect(paths(art('photo:p-abcdefghij'))).toEqual(['things[1].look.art']);
    expect(paths(art('/library/runner/runner/none.svg'))).toEqual(['things[1].look.art']);
    expect(paths(art('pack:wizard'))).toEqual(['things[1].look.art']);
    expect(paths({ ...brick(), moments: [{ when: { on: 'start' }, then: { do: 'go', card: 'quiz' } }] }).length).toBeGreaterThan(0);
    expect(paths({ ...brick(), brick: 'B-Coins' })).toEqual(['brick']);
    expect(paths({ ...brick(), cards: [] })).toEqual(['']);
  });

  it('names are not this check’s: validateBrick refuses them, validateCreatorBrick leaves them to the publish (naming the name)', () => {
    const named = { ...brick(), title: 'Flappy Bird coins' };
    expect(paths(named)).toEqual([]);
    expect(validateBrick(named).ok).toBe(false);
    expect(deckNameProblems(named)[0]).toMatchObject({ name: 'Flappy Bird', field: 'title' });
  });

  it('a creator’s deck may credit bricks now (step 14d refused them)', () => {
    expect(validateCreatorDeck({ ...base(), bricks: [{ id: 'b-coinrun001', title: 'Coin run', creator: 'kofi' }] }, options()).ok).toBe(true);
  });
});
