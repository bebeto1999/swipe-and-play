import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateDeckForPlay, type Deck, type PackManifestData } from '@sap/deck';
import { DRAWING_TYPE, blankDrawing, drawingDataUrl, encodeDrawing } from '@sap/shared';
import { INLINE_WANTED_EVENT } from '@sap/engine/bridge';
import { memoryKeyValue } from '../test/supabase';
import { createCreationsStore, type CreationsSync } from '../create/creations';
import type { PhotoCheck } from '../create/photoCheck';
import { DRAW_COPY } from '../create/photoRules';
import { PHOTO_RECORD_VERSION, createMemoryPhotoStore, type PhotoRecord, type PhotoStore } from '../create/photos';
import { deckPicturePaths } from '../game/GameHost';
import { Studio } from './Studio';
import { deckPosterPlan } from './deckPoster';
import { createStudioDrafts, type StudioDrafts } from './drafts';
import { modeRows } from './modes';
import { PICTURE_COPY, localPictureRefs, ownPictureRefs, packTiles, pictureOf, refsKeptBy, slotLabel, tileCrop, withDrawnThing, withPicture, withPictureKeys } from './pictures';
import { deckFromStarter, starterNamed } from './starters';
import { thingTray } from './tray';

/**
 * v2.0 step 16 (`crdraw0`), the Hero tray: a thing's picture (or a mode's) as data, and in Studio's world in jsdom: the
 * Look's picture door opens the Hero tray, a pack picture or a drawing of the game is worn at once, v1.2's pixel tool draws a
 * new one (checked for an account of 13 and over, kept on the device for a guest), "Draw a thing" adds a drawn thing that
 * takes stickers, the world's frame gets the drawing with the deck, and Publish checks a drawing still on the device first.
 */
const GAMES = 'http://games.test';
const KEY = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'c'.repeat(64)}.png`;
const BOX = { left: 0, top: 0, width: 320, height: 320, right: 320, bottom: 320, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
const JUNGLE = JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'packs', 'jungle', 'pack.json'), 'utf8')) as PackManifestData;
const starter = (name: string, id: string): Deck => deckFromStarter(starterNamed(name)!, id, 'a guest');

function drawingRecord(id: string, creation: string): PhotoRecord {
  const d = blankDrawing(32);
  d.pixels[33] = 5;
  const bytes = encodeDrawing(d);
  return { v: PHOTO_RECORD_VERSION, id, creation, slot: 'frog', type: DRAWING_TYPE, data: drawingDataUrl(bytes), bytes: bytes.length, width: 32, height: 32, drawing: true };
}

function draftsWith(...decks: Deck[]): StudioDrafts {
  const drafts = createStudioDrafts({ storage: memoryKeyValue(), owner: () => 'acct-1' });
  for (const deck of decks) drafts.create({ id: deck.id, deck, from: { kind: 'starter', id: 'run-hop' } });
  return drafts;
}

function frame() {
  const iframe = within(screen.getByTestId('studio-preview')).getByTitle(/^Preview of /) as HTMLIFrameElement;
  const win = iframe.contentWindow as Window;
  const posted: Array<{ type?: string; [key: string]: unknown }> = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message as { type?: string })) as typeof win.postMessage);
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:ready', needsVerticalInput: false }, origin: GAMES, source: win }));
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'sap:event', name: INLINE_WANTED_EVENT }, origin: GAMES, source: win }));
  });
  return { games: () => posted.filter((m) => m.type === 'sap:game') as Array<{ game: Deck; photos?: Record<string, string> }> };
}

function open(deck: Deck, options: { photoStore?: PhotoStore; check?: PhotoCheck | null; sync?: CreationsSync | null; poster?: (deck: Deck, pictures?: Readonly<Record<string, string>>) => Promise<string | null>; drafts?: StudioDrafts } = {}) {
  const drafts = options.drafts ?? draftsWith(deck);
  const photoStore = options.photoStore ?? createMemoryPhotoStore();
  render(
    <Studio
      view={{ kind: 'studio-edit', id: deck.id }}
      go={() => undefined}
      back={() => undefined}
      creations={createCreationsStore({ storage: memoryKeyValue(), owner: () => 'acct-1' })}
      drafts={drafts}
      gamesOrigin={GAMES}
      publishSync={options.sync ?? null}
      poster={options.poster ?? (async () => null)}
      brickSync={null}
      drawCheck={options.check ?? null}
      photoStore={photoStore}
    />,
  );
  return { drafts, photoStore };
}

/** The pixel tool: a short stroke on the canvas, then Use this drawing. */
async function drawAndUse() {
  const sheet = await screen.findByTestId('draw-sheet');
  const canvas = within(sheet).getByTestId('draw-canvas');
  const at = (x: number) => ({ pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x * 10 + 5, clientY: 55 });
  fireEvent.pointerDown(canvas, at(2));
  fireEvent.pointerMove(canvas, at(8));
  fireEvent.pointerUp(canvas, at(8));
  await act(async () => void fireEvent.click(within(sheet).getByTestId('draw-use')));
  await act(async () => {});
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (String(input).endsWith('/packs/jungle/pack.json') ? new Response(JSON.stringify(JUNGLE), { status: 200 }) : new Response('', { status: 404 })));
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the Hero tray, as data', () => {
  it('a thing or one of its modes wears a picture; a mode back on the thing’s own look takes its own off', () => {
    const deck = starter('mixed-frog', 's-mixed00001');
    const worn = withPicture(deck, { thing: 'frog' }, 'photo:p-abcdefghij');
    expect(pictureOf(worn, { thing: 'frog' })).toBe('photo:p-abcdefghij');
    expect(worn.things.find((t) => t.id === 'frog')?.look.size).toBe(deck.things.find((t) => t.id === 'frog')?.look.size);
    const hat = withPicture(deck, { thing: 'frog', mode: 'hat' }, 'pack:hero-2');
    expect(pictureOf(hat, { thing: 'frog', mode: 'hat' })).toBe('pack:hero-2');
    expect(pictureOf(hat, { thing: 'frog' })).toBe('pack:hero');
    expect(validateDeckForPlay(hat).ok).toBe(true);
    // A mode that ends up wearing the thing's own look takes its look off.
    const plain = structuredClone(deck);
    const frog = plain.things.find((t) => t.id === 'frog')!;
    frog.modes = [{ id: 'angry', look: { ...frog.look, art: 'pack:hero-2' } }];
    expect(withPicture(plain, { thing: 'frog', mode: 'angry' }, frog.look.art).things.find((t) => t.id === 'frog')?.modes?.[0]?.look).toBeUndefined();
  });

  it('the own pictures a deck names, those on the device only, and their checked keys written everywhere they are worn', () => {
    let deck = starter('mixed-frog', 's-mixed00001');
    deck = withPicture(deck, { thing: 'frog' }, 'photo:p-abcdefghij');
    deck = withPicture(deck, { thing: 'frog', mode: 'hat' }, 'photo:p-abcdefghij');
    deck = withPicture(deck, { thing: 'coin' }, KEY);
    expect(ownPictureRefs(deck)).toEqual(['photo:p-abcdefghij', KEY]);
    expect(localPictureRefs(deck)).toEqual(['photo:p-abcdefghij']);
    expect(deckPicturePaths(deck)).toEqual(['photo:p-abcdefghij', KEY]);
    const keyed = withPictureKeys(deck, { 'photo:p-abcdefghij': KEY });
    expect(localPictureRefs(keyed)).toEqual([]);
    expect(pictureOf(keyed, { thing: 'frog', mode: 'hat' })).toBe(KEY);
    expect(refsKeptBy([deck, keyed])).toEqual(['photo:p-abcdefghij', KEY]);
  });

  it('"Draw a thing": a new still thing wearing the drawing on the card, a free id and name, that plays and takes stickers', () => {
    const deck = starter('run-hop', 's-runhop0001');
    const one = withDrawnThing(deck, 'run', 'photo:p-abcdefghij');
    const two = withDrawnThing(one.deck, 'run', 'photo:p-bbbbbbbbbb');
    expect([one.thing, two.thing]).toEqual(['drawing', 'drawing-2']);
    expect(two.deck.things.slice(-2).map((t) => t.name)).toEqual(['Drawing', 'Drawing 2']);
    expect(two.deck.cards[0]?.put.filter((p) => p.of.startsWith('drawing'))).toHaveLength(2);
    expect(validateDeckForPlay(two.deck).ok).toBe(true);
    const rows = thingTray(two.deck, 'drawing');
    expect(rows.find((r) => r.tray === 'look')?.pills[0]).toMatchObject({ key: 'art', label: 'Made by you', door: 'picture' });
    expect(rows.find((r) => r.tray === 'body')?.pills[0]?.choices?.length).toBeGreaterThan(2);
  });

  it('the pack’s thing pictures as tiles cropped from the atlas (no fx, no layers), in plain words; a mode’s Look has the door too', () => {
    const tiles = packTiles(JUNGLE, '/packs/jungle/');
    expect(tiles.map((t) => t.slot)).toEqual(['hero', 'enemy-1', 'enemy-2', 'enemy-3', 'tile', 'tile-2', 'prop-1', 'prop-2', 'prop-3', 'ui-heart', 'ui-star', 'hero-2']);
    expect(slotLabel('enemy-2')).toBe('Enemy 2');
    expect(slotLabel('ui-heart')).toBe('UI bit: heart');
    const crop = tileCrop(tiles[0]!, 48);
    expect(crop.backgroundImage).toMatch(/^url\("\/packs\/jungle\/.+"\)$/);
    expect(crop.backgroundSize).toMatch(/px \d/);
    expect(modeRows(starter('mixed-frog', 's-mixed00001'), 'frog', 'hat')[0]?.pills[1]).toMatchObject({ key: 'art', door: 'picture' });
  });

  it('the poster draws a CHECKED drawing from this device’s copy, never one still on the device', () => {
    const deck = withPicture(withPicture(starter('run-hop', 's-runhop0001'), { thing: 'frog' }, KEY), { thing: 'coin' }, 'photo:p-abcdefghij');
    const data = drawingRecord('p-abcdefghij', deck.id).data;
    const plan = deckPosterPlan(deck, { [KEY]: data, 'photo:p-abcdefghij': data });
    expect(plan.sprites.filter((s) => s.url === data)).toHaveLength(1);
    expect(plan.sprites.find((s) => s.url === data)?.crisp).toBe(true);
    expect(deckPosterPlan(deck).sprites.some((s) => s.url?.startsWith('data:'))).toBe(false);
  });
});

describe('the Hero tray in Studio’s world', () => {
  it('the Look’s picture opens the Hero tray: a pack picture is worn at once, and the world’s frame plays it', async () => {
    const deck = starter('run-hop', 's-runhop0001');
    const { drafts } = open(deck);
    await screen.findByTestId('studio-world');
    const view = frame();
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="frog"]')!);
    fireEvent.click(await screen.findByTestId('tray-picture'));
    const sheet = await screen.findByTestId('picture-sheet');
    expect(within(sheet).getByRole('heading').textContent).toBe(PICTURE_COPY.title('Frog'));
    // (The line tells the truth: under 13 a drawing stays on this device; from 13 it is checked before it is shared.)
    expect(within(sheet).getByText('Draw it, or pick one from the pack. Under 13, drawings stay on this device; from 13, they’re checked before they’re shared.')).toBeTruthy();
    expect(sheet.textContent).not.toMatch(/any age/);
    expect(within(sheet).getByTestId('picture-drawings').textContent).toContain(PICTURE_COPY.noDrawings);
    await waitFor(() => expect(sheet.querySelectorAll('[data-testid="picture-pack"]').length).toBe(12));
    expect(sheet.querySelector('[data-testid="picture-pack"][data-slot="hero"]')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(sheet.querySelector('[data-testid="picture-pack"][data-slot="hero-2"]')!);
    expect(drafts.get(deck.id)?.deck.things.find((t) => t.id === 'frog')?.look.art).toBe('pack:hero-2');
    expect(view.games().at(-1)?.game.things.find((t) => t.id === 'frog')?.look.art).toBe('pack:hero-2');
    // Undo takes the pick back (one patch step); Done goes back to the tray.
    fireEvent.click(screen.getByTestId('studio-undo'));
    expect(drafts.get(deck.id)?.deck.things.find((t) => t.id === 'frog')?.look.art).toBe('pack:hero');
    fireEvent.click(within(screen.getByTestId('picture-sheet')).getByTestId('picture-done'));
    expect(await screen.findByTestId('tray-sheet')).toBeTruthy();
  });

  it('a guest draws the frog: kept on this device (no check), worn as photo:, handed to the frame with its bytes; Edit and the other drawings', async () => {
    const deck = starter('run-hop', 's-runhop0001');
    const photoStore = createMemoryPhotoStore();
    const { drafts } = open(deck, { photoStore });
    await screen.findByTestId('studio-world');
    const view = frame();
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="frog"]')!);
    fireEvent.click(await screen.findByTestId('tray-picture'));
    expect(within(await screen.findByTestId('picture-sheet')).getByText(PICTURE_COPY.device)).toBeTruthy();
    fireEvent.click(screen.getByTestId('picture-draw'));
    expect(within(await screen.findByTestId('draw-sheet')).getByText(DRAW_COPY.line('Frog'))).toBeTruthy();
    await drawAndUse();
    const art = drafts.get(deck.id)?.deck.things.find((t) => t.id === 'frog')?.look.art ?? '';
    expect(art).toMatch(/^photo:p-[a-z0-9]{10}$/);
    const kept = await photoStore.ofCreation(deck.id);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.drawing).toBe(true);
    await waitFor(() => expect(view.games().at(-1)?.photos?.[art]).toMatch(/^data:image\/png;base64,/));
    const sheet = await screen.findByTestId('picture-sheet');
    expect(sheet.querySelector(`[data-testid="picture-drawing"][data-ref="${art}"]`)?.getAttribute('aria-pressed')).toBe('true');
    // The drawing drops into any other thing of the game too.
    fireEvent.click(within(sheet).getByTestId('picture-close'));
    fireEvent.click(within(await screen.findByTestId('tray-sheet')).getByTestId('tray-close'));
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="coin"]')!);
    fireEvent.click(await screen.findByTestId('tray-picture'));
    fireEvent.click((await screen.findByTestId('picture-sheet')).querySelector(`[data-testid="picture-drawing"][data-ref="${art}"]`)!);
    expect(drafts.get(deck.id)?.deck.things.find((t) => t.id === 'coin')?.look.art).toBe(art);
    // Edit this drawing opens the pixel tool on it.
    fireEvent.click(screen.getByTestId('picture-edit'));
    expect(Number((await screen.findByTestId('draw-sheet')).getAttribute('data-painted'))).toBeGreaterThan(0);
  });

  it('an account’s drawing is checked at Use this drawing: worn under its key; a refused one is not placed', async () => {
    const deck = starter('run-hop', 's-runhop0001');
    const check = vi.fn<PhotoCheck>(async () => ({ verdict: 'approved', key: KEY }));
    const { drafts } = open(deck, { check });
    await screen.findByTestId('studio-world');
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="frog"]')!);
    fireEvent.click(await screen.findByTestId('tray-picture'));
    expect(within(await screen.findByTestId('picture-sheet')).getByText(PICTURE_COPY.checked)).toBeTruthy();
    fireEvent.click(screen.getByTestId('picture-draw'));
    await drawAndUse();
    expect(check).toHaveBeenCalledWith({ type: 'image/png', data: expect.stringMatching(/^data:image\/png;base64,/) });
    expect(drafts.get(deck.id)?.deck.things.find((t) => t.id === 'frog')?.look.art).toBe(KEY);

    check.mockResolvedValueOnce({ verdict: 'refused' });
    fireEvent.click(screen.getByTestId('picture-draw'));
    await drawAndUse();
    expect(within(screen.getByTestId('draw-sheet')).getByTestId('draw-check').textContent).toBe(DRAW_COPY.refused);
    expect(drafts.get(deck.id)?.deck.things.find((t) => t.id === 'frog')?.look.art).toBe(KEY);
  });

  it('"Draw a thing" adds a drawn thing on the card the world shows and opens its tray: it takes stickers like any other', async () => {
    const deck = starter('run-hop', 's-runhop0001');
    const { drafts } = open(deck);
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('studio-draw-thing'));
    await drawAndUse();
    const tray = await screen.findByTestId('tray-sheet');
    expect(tray.getAttribute('data-thing')).toBe('drawing');
    const saved = drafts.get(deck.id)!.deck;
    expect(saved.things.find((t) => t.id === 'drawing')?.look.art).toMatch(/^photo:/);
    expect(saved.cards[0]?.put.some((p) => p.of === 'drawing')).toBe(true);
    expect(document.querySelector('[data-testid="studio-thing"][data-thing="drawing"]')?.textContent).toBe('Drawing');
    // A sticker: it falls now.
    fireEvent.click(within(tray).getByText((_, el) => el?.getAttribute('data-pill') === 'is' && el.closest('[data-tray="body"]') !== null));
    fireEvent.click(tray.querySelector('[data-testid="tray-choice"][data-choice="falls"]')!);
    expect(drafts.get(deck.id)?.deck.things.find((t) => t.id === 'drawing')?.body.is).toBe('falls');
  });

  it('a mode’s own picture: the mode sheet’s Look opens the Hero tray for the mode alone', async () => {
    const deck = starter('mixed-frog', 's-mixed00001');
    const { drafts } = open(deck);
    await screen.findByTestId('studio-world');
    fireEvent.click(document.querySelector('[data-testid="studio-thing"][data-thing="frog"]')!);
    fireEvent.click((await screen.findByTestId('tray-sheet')).querySelector('[data-testid="tray-mode"][data-mode="hat"]')!);
    fireEvent.click(within(await screen.findByTestId('mode-sheet')).getByTestId('mode-picture'));
    const sheet = await screen.findByTestId('picture-sheet');
    expect(sheet.getAttribute('data-mode')).toBe('hat');
    await waitFor(() => expect(sheet.querySelectorAll('[data-testid="picture-pack"]').length).toBeGreaterThan(0));
    fireEvent.click(sheet.querySelector('[data-testid="picture-pack"][data-slot="enemy-1"]')!);
    const frog = drafts.get(deck.id)!.deck.things.find((t) => t.id === 'frog')!;
    expect(frog.modes?.find((m) => m.id === 'hat')?.look?.art).toBe('pack:enemy-1');
    expect(frog.look.art).toBe('pack:hero');
    fireEvent.click(within(sheet).getByTestId('picture-done'));
    expect(await screen.findByTestId('mode-sheet')).toBeTruthy();
  });

  it('Publish checks a drawing still on this device first (an account), sends its key and draws it on the poster; a refused one stops', async () => {
    const deck = starter('run-hop', 's-runhop0001');
    const photoStore = createMemoryPhotoStore();
    const record = drawingRecord('p-localdraw1', deck.id);
    await photoStore.put(record);
    const local = withPicture(deck, { thing: 'frog' }, 'photo:p-localdraw1');
    const sent: Array<Record<string, unknown>> = [];
    const sync: CreationsSync = { submit: vi.fn(async (game: Record<string, unknown>) => (sent.push(game), { ok: true, state: 'live' as const })) } as unknown as CreationsSync;
    const check = vi.fn<PhotoCheck>(async () => ({ verdict: 'approved', key: KEY }));
    const poster = vi.fn(async (_deck: Deck, _pictures?: Readonly<Record<string, string>>) => null);
    const { drafts } = open(local, { photoStore, check, sync, poster });
    await screen.findByTestId('studio-world');
    await act(async () => {
      fireEvent.click(screen.getByTestId('studio-publish'));
      await Promise.resolve();
    });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(check).toHaveBeenCalledTimes(1);
    expect((sent[0] as unknown as Deck).things.find((t) => t.id === 'frog')?.look.art).toBe(KEY);
    expect(drafts.get(deck.id)?.deck.things.find((t) => t.id === 'frog')?.look.art).toBe(KEY);
    expect(poster.mock.calls[0]?.[1]?.[KEY]).toBe(record.data);
    expect((await photoStore.get('p-localdraw1'))?.key).toBe(KEY);
  });

  it('Publish stops on a refused drawing with the calm line and Fix it to its thing; nothing is sent', async () => {
    const deck = starter('run-hop', 's-runhop0001');
    const photoStore = createMemoryPhotoStore();
    await photoStore.put(drawingRecord('p-localdraw1', deck.id));
    const sync = { submit: vi.fn() } as unknown as CreationsSync;
    open(withPicture(deck, { thing: 'coin' }, 'photo:p-localdraw1'), { photoStore, check: async () => ({ verdict: 'refused' }), sync });
    await screen.findByTestId('studio-world');
    await act(async () => {
      fireEvent.click(screen.getByTestId('studio-publish'));
      await Promise.resolve();
    });
    const state = await screen.findByTestId('studio-publish-state');
    await waitFor(() => expect(state.getAttribute('data-reason')).toBe('picture'));
    expect(state.textContent).toContain(DRAW_COPY.refusedPublish);
    expect(sync.submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('studio-publish-fix'));
    expect((await screen.findByTestId('tray-sheet')).getAttribute('data-thing')).toBe('coin');
  });

  it('deleting a Studio game takes its drawings, but for one another Studio game wears', async () => {
    const deck = starter('run-hop', 's-runhop0001');
    const other = withPicture(starter('arena-swarm', 's-arena00001'), { thing: starter('arena-swarm', 's-arena00001').things[0]!.id }, 'photo:p-shareddraw');
    const photoStore = createMemoryPhotoStore();
    await photoStore.put(drawingRecord('p-shareddraw', deck.id));
    await photoStore.put(drawingRecord('p-onlymine01', deck.id));
    open(withPicture(withPicture(deck, { thing: 'frog' }, 'photo:p-shareddraw'), { thing: 'coin' }, 'photo:p-onlymine01'), { photoStore, drafts: draftsWith(withPicture(withPicture(deck, { thing: 'frog' }, 'photo:p-shareddraw'), { thing: 'coin' }, 'photo:p-onlymine01'), other) });
    await screen.findByTestId('studio-world');
    fireEvent.click(screen.getByTestId('studio-delete'));
    await act(async () => void fireEvent.click(screen.getByTestId('studio-delete-yes')));
    await waitFor(async () => expect((await photoStore.ofCreation(deck.id)).map((r) => r.id)).toEqual(['p-shareddraw']));
  });
});
