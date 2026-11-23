import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blankDrawing, drawingDataUrl, encodeDrawing } from '@sap/shared';
import { LibrarySchema, runner, starterGame, type Library } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { Create } from './Create';
import { createCreationsStore, type CreationsStore, type CreationsSync, type GameJson } from './creations';
import type { PhotoCheck } from './photoCheck';
import { DRAW_COPY, PHOTO_COPY, type PhotoAccess } from './photoRules';
import { createMemoryPhotoStore, type PhotoRecord, type PhotoStore } from './photos';
import { publishedNote } from './route';

// v1.2 step 6 (`crdraw0`): "Draw your own" in the editor. Every creator gets it under each picture slot (the form
// and the preview's part sheet); a drawing becomes the slot's tile and the draft passes the creator rules for a teen
// (its bytes are a drawing); an account's drawing is checked at "Use this drawing", or at Publish when it was
// kept on the device; a guest's game stays in its own feed and the note asks for a sign-in.

const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));
const GAMES = 'http://games.test';
const KEY = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'b'.repeat(64)}.png`;
const BOX = { left: 0, top: 0, width: 320, height: 320, right: 320, bottom: 320, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;

function storeWith(sync: CreationsSync | null = null): CreationsStore {
  let clock = 1_700_000_000_000;
  const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'account-1', now: () => (clock += 1000), sync });
  store.create(starterGame(runner, { id: 'c-draw1', creator: 'robin_r', library: LIBRARY, title: 'Pixel Dash' }) as unknown as GameJson, runner.category);
  return store;
}

function open(access: PhotoAccess, options: { store?: CreationsStore; photoStore?: PhotoStore; check?: PhotoCheck | null } = {}) {
  window.history.replaceState(null, '', '/?create=1&draft=c-draw1');
  const onPublished = vi.fn();
  const store = options.store ?? storeWith();
  const photoStore = options.photoStore ?? createMemoryPhotoStore();
  render(<Create onPublished={onPublished} store={store} library={LIBRARY} gamesOrigin={GAMES} playSound={() => undefined} statsSource={null} photoAccess={access} photoStore={photoStore} photoCheck={options.check ?? null} />);
  return { onPublished, store, photoStore };
}

/** The pixel tool on the runner slot: a short stroke, then Use this drawing. */
async function drawRunner() {
  fireEvent.click(document.querySelector('[data-testid="draw-open"][data-asset-slot="runner"]') as HTMLElement);
  const sheet = await screen.findByTestId('draw-sheet', {}, { timeout: 10_000 });
  const canvas = within(sheet).getByTestId('draw-canvas');
  const at = (x: number) => ({ pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x * 10 + 5, clientY: 55 });
  fireEvent.pointerDown(canvas, at(2));
  fireEvent.pointerMove(canvas, at(8));
  fireEvent.pointerUp(canvas, at(8));
  await act(async () => void fireEvent.click(within(sheet).getByTestId('draw-use')));
  await act(async () => {});
}

const savedRunner = (store: CreationsStore) => (store.get('c-draw1')?.draft as { assets: Record<string, string> }).assets.runner;

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Draw your own in the editor (v1.2 step 6)', () => {
  it('every creator gets it under each picture slot, never a sound; photos stay for 16 and over', async () => {
    for (const access of ['teen', 'guest', 'allowed', 'unknown'] as const) {
      const view = open(access);
      await act(async () => {});
      expect(screen.getAllByTestId('draw-open').map((b) => b.getAttribute('data-asset-slot')), access).toEqual(['runner', 'obstacle', 'coin', 'ground']);
      expect(screen.getAllByTestId('draw-open')[0]?.textContent).toBe(DRAW_COPY.open);
      expect(screen.queryAllByTestId('photo-open').length, access).toBe(access === 'allowed' ? 4 : 0);
      void view;
      document.body.innerHTML = '';
    }
  });

  it('a teen’s drawing (checked) becomes the slot’s tile, named by its key; the draft passes the rules', async () => {
    const check = vi.fn<PhotoCheck>(async () => ({ verdict: 'approved', key: KEY }));
    const { store, photoStore } = open('teen', { check });
    await act(async () => {});
    await drawRunner();
    expect(check).toHaveBeenCalledWith({ type: 'image/png', data: expect.stringMatching(/^data:image\/png;base64,/) });
    expect(screen.queryByTestId('draw-sheet')).toBeNull();
    const tile = document.querySelector('[data-asset-slot="runner"][data-look="drawing"]') as HTMLElement;
    expect(tile.getAttribute('aria-pressed')).toBe('true');
    expect(tile.getAttribute('aria-label')).toBe(DRAW_COPY.yours);
    expect(tile.className).toContain('create__chip--drawing');
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
    await vi.waitFor(() => expect(savedRunner(store)).toBe(KEY));
    const kept = (await photoStore.ofCreation('c-draw1'))[0];
    expect(kept).toMatchObject({ drawing: true, key: KEY, type: 'image/png', width: 32 });
    // The slot now says it holds a drawing to edit again.
    expect(document.querySelector('[data-testid="draw-open"][data-asset-slot="runner"]')?.textContent).toBe(DRAW_COPY.edit);
    expect(screen.queryByTestId('photo-held')).toBeNull();
  });

  it('a teen’s photo in the draft is still refused next to its field (the photo rule is unchanged)', async () => {
    const photoStore = createMemoryPhotoStore();
    const PICTURE = `data:image/png;base64,${btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(52).fill(0)))}`;
    const photo: PhotoRecord = { v: 1, id: 'p-photo00001', creation: 'c-draw1', slot: 'runner', type: 'image/png', data: PICTURE, bytes: 60, width: 256, height: 256 };
    await photoStore.put(photo);
    const store = storeWith();
    store.save('c-draw1', { ...(store.get('c-draw1')?.draft as GameJson), assets: { ...((store.get('c-draw1')?.draft as { assets: Record<string, string> }).assets), runner: 'photo:p-photo00001' } });
    open('teen', { store, photoStore });
    await act(async () => {});
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('false');
    expect(document.querySelector('[data-field="assets.runner"] [data-testid="field-error"]')?.textContent).toContain('library');
  });

  it('a guest draws and tests on the device; Publish keeps the game in its own feed and asks for a sign-in', async () => {
    const { onPublished, store } = open('guest');
    await act(async () => {});
    await drawRunner();
    await vi.waitFor(() => expect(savedRunner(store)).toMatch(/^photo:p-[a-z0-9]{10}$/));
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    expect(onPublished).toHaveBeenCalledWith('c-draw1', 'Pixel Dash', { guest: true });
    expect(publishedNote('Pixel Dash', { guest: true })).toBe('Pixel Dash is in your feed on this device. Sign in on your profile to publish it for everyone.');
  });

  it('an account’s drawing kept on the device (the check was out of reach) is checked at Publish, then published by its key', async () => {
    let answer: Awaited<ReturnType<PhotoCheck>> = { verdict: 'unavailable', why: 'offline' };
    const check = vi.fn<PhotoCheck>(async () => answer);
    const submit = vi.fn<CreationsSync['submit']>(async () => ({ ok: true, state: 'live' }));
    const store = storeWith({ submit });
    const { onPublished } = open('teen', { check, store });
    await act(async () => {});
    await drawRunner();
    await vi.waitFor(() => expect(savedRunner(store)).toMatch(/^photo:/));
    answer = { verdict: 'approved', key: KEY };
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect((submit.mock.calls[0]?.[0] as { assets: Record<string, string> }).assets.runner).toBe(KEY);
    await vi.waitFor(() => expect(onPublished).toHaveBeenCalledWith('c-draw1', 'Pixel Dash', { live: true }));
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('a drawing the check refuses at Publish: one calm line next to Publish, nothing sent', async () => {
    let answer: Awaited<ReturnType<PhotoCheck>> = { verdict: 'unavailable', why: 'offline' };
    const check = vi.fn<PhotoCheck>(async () => answer);
    const submit = vi.fn<CreationsSync['submit']>(async () => ({ ok: true, state: 'live' }));
    open('teen', { check, store: storeWith({ submit }) });
    await act(async () => {});
    await drawRunner();
    answer = { verdict: 'refused' };
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    const state = await screen.findByTestId('publish-state');
    expect(state.getAttribute('data-reason')).toBe('picture');
    expect(state.textContent).toContain(DRAW_COPY.refusedPublish);
    expect(submit).not.toHaveBeenCalled();
  });

  it('opens again on the slot’s drawing to edit it, from the part sheet too', async () => {
    const photoStore = createMemoryPhotoStore();
    const drawing = blankDrawing(32);
    drawing.pixels[40] = 5;
    const bytes = encodeDrawing(drawing);
    await photoStore.put({ v: 1, id: 'p-drawn00001', creation: 'c-draw1', slot: 'runner', type: 'image/png', data: drawingDataUrl(bytes), bytes: bytes.length, width: 32, height: 32, drawing: true });
    const store = storeWith();
    store.save('c-draw1', { ...(store.get('c-draw1')?.draft as GameJson), assets: { ...((store.get('c-draw1')?.draft as { assets: Record<string, string> }).assets), runner: 'photo:p-drawn00001' } });
    open('teen', { store, photoStore });
    await act(async () => {});
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
    fireEvent.click(screen.getAllByTestId('part').find((p) => p.getAttribute('data-part') === 'slot:runner') as HTMLElement);
    const sheet = screen.getByTestId('part-sheet');
    expect(within(sheet).getByTestId('sheet-draw-open').textContent).toBe(DRAW_COPY.edit);
    expect(within(sheet).queryByTestId('sheet-photo-open')).toBeNull();
    expect((within(sheet).getAllByTestId('sheet-look').find((l) => l.getAttribute('data-look') === 'drawing') as HTMLElement).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(sheet).getByTestId('sheet-draw-open'));
    const draw = await screen.findByTestId('draw-sheet', {}, { timeout: 10_000 });
    // The drawing as it was: nothing to undo yet, and the slot's word in the line.
    expect(within(draw).getByTestId('draw-undo').hasAttribute('disabled')).toBe(true);
    expect(within(draw).getByText(DRAW_COPY.line('Runner'))).toBeTruthy();
    void PHOTO_COPY;
  });
});
