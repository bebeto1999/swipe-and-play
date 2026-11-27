import { describe, expect, it } from 'vitest';
import { validateDeckForPlay, type Deck } from '@sap/deck';
import { addCardOf } from '../studio/deckrow';
import { withPicture } from '../studio/pictures';
import { STARTERS, deckFromStarter, starterNamed } from '../studio/starters';
import { setDial } from '../studio/tray';
import { LITE_KINDS, LITE_KNOBS, heroOf, heroPicture, isLiteDraft, kindLock, kindOf, liteLooks, liteMark, nameProblem, resetLiteLooks, sameShape, shuffledLook, swapKind, swatchOf, withPack } from './liteDeck';

// v2.0 step 28 (`o875u25`): Lite as three questions, the model. A Lite game is a Studio draft marked `lite`; question 2 swaps
// the kind for that kind's starter with the hero's picture, the look and the name carried over, and is locked on a game built
// past the three questions (a loop, a game Studio changed); the looks are the packs as swatches.

const starter = (name: string, id = 's-lite000001'): Deck => deckFromStarter(starterNamed(name)!, id, 'a guest');

describe('Lite as three questions: the model', () => {
  it('marks a draft as Lite’s, and reads the mark back', () => {
    expect(liteMark('run-hop')).toEqual({ starter: 'run-hop', version: 1 });
    expect(isLiteDraft({ lite: liteMark('catalog-puff-flyer') })).toBe(true);
    expect(isLiteDraft({})).toBe(false);
  });

  it('offers every kind that has a starter, each with one or two dials as its knobs', () => {
    expect(LITE_KINDS.map((k) => k.kind)).toEqual(['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress']);
    for (const k of LITE_KINDS) {
      expect(k.starter.kind).toBe(k.kind);
      expect(LITE_KNOBS[k.kind].length).toBeGreaterThanOrEqual(1);
      expect(LITE_KNOBS[k.kind].length).toBeLessThanOrEqual(2);
    }
  });

  it('finds the hero (the first card’s player) and its picture when it carries', () => {
    const run = starter('run-hop');
    expect(heroOf(run)?.id).toBe('frog');
    expect(heroPicture(run)).toBe('pack:hero');
    expect(kindOf(run)).toBe('run');
    const drawn = withPicture(run, { thing: 'frog' }, 'photo:p-0000000001');
    expect(heroPicture(drawn)).toBe('photo:p-0000000001');
  });

  it('a fresh Lite game has its starter’s shape, whatever its hero, dials, pack and name; one Studio changed past the questions is locked', () => {
    const run = starter('run-hop');
    expect(kindLock(run)).toEqual({ locked: false, kinds: 'Run' });
    let dressed = withPicture(run, { thing: 'frog' }, 'pack:enemy-1');
    dressed = setDial(dressed, 'speed', 'hectic');
    dressed = withPack({ ...dressed, title: 'Moth Road', noRemix: true }, 'reef');
    expect(sameShape(run, dressed)).toBe(true);
    expect(kindLock(dressed).locked).toBe(false);
    // Studio adds a card: the kind is locked and the line names the kinds.
    const added = addCardOf(run, 'ask');
    if (!added.ok) throw new Error(added.message);
    expect(kindLock(added.deck)).toEqual({ locked: true, kinds: 'Run → Ask' });
    // A thing's sticker changed in Studio: locked too (the kind swap would throw it away).
    const bouncy: Deck = { ...run, things: run.things.map((t) => (t.id === 'frog' ? { ...t, body: { is: 'bounces' } } : t)) };
    expect(kindLock(bouncy).locked).toBe(true);
    // The mixed starter is no kind's plain game.
    expect(kindLock(starter('mixed-frog')).locked).toBe(true);
  });

  it('swaps the kind for that kind’s starter under the same id, carrying the name, the pack, the dials, the remix flag and the hero’s picture; every swap plays', () => {
    let run = starter('run-hop');
    run = withPack({ ...setDial(run, 'speed', 'hectic'), title: 'Moth Road', noRemix: true }, 'reef');
    run = withPicture(run, { thing: 'frog' }, 'pack:enemy-2');
    const aim = swapKind(run, starterNamed('aim-knock')!, 'kofi');
    expect(aim.id).toBe(run.id);
    expect(aim.creator).toBe('kofi');
    expect(kindOf(aim)).toBe('aim');
    expect(aim.title).toBe('Moth Road');
    expect(aim.pack).toBe('reef');
    expect(aim.dials?.speed).toBe('hectic');
    expect(aim.noRemix).toBe(true);
    expect(heroPicture(aim)).toBe('pack:enemy-2');
    expect(heroOf(aim)?.id).toBe('ball');
    expect(kindLock(aim).locked).toBe(false);
    for (const k of LITE_KINDS) {
      const swapped = swapKind(run, k.starter);
      expect(validateDeckForPlay(swapped).ok, k.kind).toBe(true);
      expect(swapped.title).toBe('Moth Road');
    }
    // A hero with no picture that carries (none at all): the new hero keeps its own.
    const bare: Deck = { ...starter('run-hop'), things: starter('run-hop').things.map((t) => (t.id === 'frog' ? { ...t, look: { ...t.look, art: 'https://example.test/frog.png' } } : t)) };
    expect(heroPicture(bare)).toBeNull();
    expect(heroOf(swapKind(bare, starterNamed('arena-swarm')!))?.look.art).toBe(heroOf(starter('arena-swarm'))?.look.art);
  });

  it('the names check reads the name, not sentences', () => {
    const run = starter('run-hop');
    expect(nameProblem(run, 'Moth Road')).toBeNull();
    expect(nameProblem(run, '   ')).toBeNull();
    expect(nameProblem(run, 'Flappy Bird')).toMatch(/Flappy Bird is the name of a game/);
  });

  it('reads the packs as looks (three colours of each palette), once a page; shuffles to another look', async () => {
    resetLiteLooks();
    let asked = 0;
    const fetcher = (async () => {
      asked += 1;
      return new Response(JSON.stringify({ packs: [{ id: 'jungle', name: 'Jungle', palette: ['#111', '#222', '#333', '#444', '#555'] }, { id: 'reef', name: 'Coral Reef', palette: ['#aaa'] }, { id: 7, name: 'bad' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const looks = await liteLooks(fetcher);
    expect(looks).toEqual([
      { id: 'jungle', name: 'Jungle', swatch: ['#111', '#333', '#555'] },
      { id: 'reef', name: 'Coral Reef', swatch: ['#aaa', '#aaa', '#aaa'] },
    ]);
    await liteLooks(fetcher);
    expect(asked).toBe(1);
    expect(swatchOf([])).toHaveLength(3);
    expect(shuffledLook('jungle', looks, () => 0.9)?.id).toBe('reef');
    expect(shuffledLook('reef', looks, () => 0.1)?.id).toBe('jungle');
    expect(shuffledLook('jungle', looks.slice(0, 1))?.id).toBe('jungle');
    expect(shuffledLook(undefined, [])).toBeUndefined();
    resetLiteLooks();
    expect(await liteLooks((async () => new Response('nope', { status: 500 })) as unknown as typeof fetch)).toEqual([]);
    resetLiteLooks();
  });

  it('every starter plays in every pack (the packs share one set of slots)', () => {
    for (const s of STARTERS) for (const pack of ['jungle', 'reef', 'stone-keep', 'neon', 'snack-kitchen']) expect(validateDeckForPlay(withPack(deckFromStarter(s, 's-p', 'a guest'), pack)).ok, `${s.name} in ${pack}`).toBe(true);
  });
});
