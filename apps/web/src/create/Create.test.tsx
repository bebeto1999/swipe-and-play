import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, MANIFESTS, editorForm, flick, runner, starterGame, tapTiming, type Library, type TemplateManifest } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { Create, STATE_WORDS } from './Create';
import { PHOTO_HELD_MESSAGE, createCreationsStore, type CreationsStore, type GameJson } from './creations';
import { AUTOSAVE_MS, PREVIEW_DEBOUNCE_MS, PREVIEW_STALE, inputRuleLine, lengthLine } from './Editor';
import { PHOTO_COPY, type PhotoAccess } from './photoRules';
import { createMemoryPhotoStore, type PhotoRecord, type PhotoStore } from './photos';
import { publishedNote } from './route';

// The Create screens in jsdom: the library is the committed library.json; the game frames never load
// (jsdom fetches nothing), so the frame's side of the inline route is played by dispatching messages
// whose source is the preview iframe's window, and what the host sends is read from a postMessage spy.

const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));
const GAMES = 'http://games.test';

function storeOf(): CreationsStore {
  let clock = 1_700_000_000_000;
  return createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1', now: () => (clock += 1000) });
}

function open(search: string, store: CreationsStore = storeOf(), extra: { onPublished?: (id: string, title: string) => void; onBack?: () => void } = {}) {
  window.history.replaceState(null, '', `/${search}`);
  const onPublished = vi.fn(extra.onPublished ?? (() => undefined));
  const onBack = vi.fn(extra.onBack ?? (() => undefined));
  const utils = render(<Create backLabel="Back to your profile" onBack={onBack} onPublished={onPublished} store={store} library={LIBRARY} gamesOrigin={GAMES} playSound={() => undefined} />);
  return { ...utils, store, onPublished, onBack };
}

function withDraft(manifest: TemplateManifest = runner, id = 'c-test1', extra: Partial<Record<string, unknown>> = {}): CreationsStore {
  const store = storeOf();
  store.create({ ...(starterGame(manifest, { id, creator: 'a guest', library: LIBRARY }) as unknown as GameJson), ...extra }, manifest.category);
  return store;
}

/** The preview frame, its posted messages, and a way to speak for its page. */
function previewFrame() {
  const iframe = within(screen.getByTestId('create-preview')).getByTitle(/^Preview of /) as HTMLIFrameElement;
  const win = iframe.contentWindow as Window;
  const posted: Array<{ type?: string; game?: GameJson }> = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message as { type?: string })) as typeof win.postMessage);
  const speak = (data: unknown) =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win }));
    });
  return { iframe, posted, speak, games: () => posted.filter((m) => m.type === 'sap:game').map((m) => m.game as GameJson) };
}

const field = (path: string) => document.querySelector<HTMLElement>(`[data-field="${path}"]`) as HTMLElement;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('Your games and New game', () => {
  it('lists the creator’s games with where each stands, and opens a template pick with three live previews', () => {
    const store = withDraft(runner, 'c-draft1');
    store.create(starterGame(flick, { id: 'c-pub1', creator: 'a guest', title: 'Puck' }) as unknown as GameJson, 'physics');
    void store.publish('c-pub1', starterGame(flick, { id: 'c-pub1', creator: 'a guest', title: 'Puck' }) as unknown as GameJson);
    open('?create=1', store);
    const rows = screen.getAllByTestId('creation-row');
    expect(rows.map((row) => row.querySelector('.create__row-title')?.textContent)).toEqual(['Puck', 'My runner game']);
    expect(screen.getAllByTestId('creation-state').map((s) => s.textContent)).toEqual([STATE_WORDS.local, STATE_WORDS.draft]);

    fireEvent.click(screen.getByTestId('create-classic'));
    expect(window.location.search).toBe('?create=1&new=1');
    const pick = screen.getByTestId('template-pick');
    const frames = within(pick).getAllByTitle(/ preview$/) as HTMLIFrameElement[];
    expect(frames).toHaveLength(MANIFESTS.length);
    for (const frame of frames) {
      expect(frame.getAttribute('src')).toBe(`${GAMES}/play/?game=inline`);
      expect(frame.getAttribute('loading')).toBe('lazy');
    }
    expect(within(pick).getAllByTestId('pick-template').map((b) => b.getAttribute('data-template'))).toEqual(MANIFESTS.map((m) => m.id));
  });

  it('a pick makes a new draft from the template and opens it in the editor (the pick is replaced in the history)', () => {
    const { store } = open('?create=1&new=1');
    fireEvent.click(screen.getByRole('button', { name: 'Use Runner' }));
    const [created] = store.list();
    expect(created?.template).toBe('runner');
    expect(created?.id).toMatch(/^c-[a-z0-9]{10}$/);
    expect(window.location.search).toBe(`?create=1&draft=${created?.id}`);
    expect(screen.getByTestId('create-editor').getAttribute('data-template')).toBe('runner');
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
  });
});

describe('the editor is generated from each manifest', () => {
  it.each(MANIFESTS.map((m) => [m.id, m] as const))('%s: one field per path of editorForm, the looks of each slot from the library, the input rule from the manifest', (_, manifest) => {
    open(`?create=1&draft=c-${manifest.id.replace('-', '')}`, withDraft(manifest, `c-${manifest.id.replace('-', '')}`));
    const paths = [...document.querySelectorAll('[data-testid="field"]')].map((f) => f.getAttribute('data-field'));
    // v1.2 step 4: the painter and the rule cards are fields too, behind the one Advanced entry under the levels.
    const fields = editorForm(manifest).sections.flatMap((s) => s.fields);
    const advanced = fields.filter((f) => f.kind === 'paint' || f.kind === 'rules');
    expect(paths).toEqual(fields.filter((f) => f.kind !== 'paint' && f.kind !== 'rules').map((f) => f.path));
    expect(screen.queryByTestId('advanced-open') !== null).toBe(advanced.length > 0);
    for (const slot of manifest.assetSlots) {
      const looks = within(field(`assets.${slot.id}`)).getAllByTestId('look').map((l) => l.getAttribute('data-look'));
      const offered = (LIBRARY.templates[manifest.id]?.[slot.id] ?? []).map((e) => e.look);
      expect(looks).toEqual(slot.optional ? ['none', ...offered] : offered);
    }
    expect(screen.getByText(inputRuleLine(manifest.inputs))).toBeTruthy();
    expect(screen.getByText(inputRuleLine(manifest.inputs)).textContent).not.toMatch(/vertical (swipe|drag)[^:]*$/);
  });

  it('gives each number param a slider within its min, max and step, a switch to booleans and chips to choices', () => {
    open('?create=1&draft=c-test1', withDraft());
    for (const param of runner.params) {
      const box = field(`params.${param.id}`);
      if (param.type === 'number') {
        const range = box.querySelector('input[type="range"]') as HTMLInputElement;
        expect([range.min, range.max, range.step, range.value]).toEqual([String(param.min), String(param.max), String(param.step), String(param.default)]);
      } else if (param.type === 'boolean') expect(within(box).getByRole('switch').getAttribute('aria-checked')).toBe(String(param.default));
      else expect(within(box).getAllByRole('button').map((b) => b.getAttribute('data-choice'))).toEqual(param.choices.map((c) => c.id));
    }
  });
});

describe('editing keeps the draft inside the rules and says what is wrong next to the field', () => {
  it('snaps a slider onto its grid and within its bounds', () => {
    const { store } = open('?create=1&draft=c-test1', withDraft());
    const range = field('params.speed').querySelector('input') as HTMLInputElement;
    fireEvent.change(range, { target: { value: '7.3' } });
    expect(within(field('params.speed')).getByTestId('param-value').textContent).toBe('7.5');
    fireEvent.change(range, { target: { value: '99' } });
    expect(within(field('params.speed')).getByTestId('param-value').textContent).toBe('12');
    act(() => void store);
  });

  it('names a missing name, a required picture and a long card text in plain words, and Publish then asks to fix them', () => {
    const { onPublished } = open('?create=1&draft=c-test1', withDraft(runner, 'c-test1', { assets: { obstacle: '/library/runner/obstacle/neon.svg', jump: '/library/runner/jump/chip.wav', crash: '/library/runner/crash/chip.wav' } }));
    expect(within(field('assets.runner')).getByTestId('field-error').textContent).toBe('Pick a picture for “Runner”.');
    const name = within(field('title')).getByRole('textbox');
    fireEvent.change(name, { target: { value: '' } });
    expect(within(field('title')).getByTestId('field-error').textContent).toBe('Give your game a name, up to 60 letters.');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByTestId('preview-note').textContent).toBe(PREVIEW_STALE);
    expect(screen.getByTestId('publish').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('publish'));
    expect(onPublished).not.toHaveBeenCalled();
    expect(screen.getByTestId('publish-blocked').textContent).toBe('Fix the marked fields first.');
    // Fixed: a picture picked, a name given.
    fireEvent.change(name, { target: { value: 'Back again' } });
    fireEvent.click(within(field('assets.runner')).getAllByTestId('look')[1] as HTMLElement);
    expect(document.querySelectorAll('[data-testid="field-error"]')).toHaveLength(0);
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
  });

  it('the start card’s title follows the name until it is written; moods stop at three', () => {
    open('?create=1&draft=c-test1', withDraft());
    fireEvent.change(within(field('title')).getByRole('textbox'), { target: { value: 'Rooftop Run' } });
    expect((within(field('texts.title')).getByRole('textbox') as HTMLInputElement).value).toBe('Rooftop Run');
    const moods = within(field('tags')).getAllByRole('button');
    for (const chip of moods.slice(0, 4)) fireEvent.click(chip);
    expect(moods.filter((m) => m.getAttribute('aria-pressed') === 'true')).toHaveLength(3);
    expect(moods[3]?.getAttribute('aria-disabled')).toBe('true');
  });

  it('adds, reorders and removes levels within the manifest’s bounds, the length following the pacing', () => {
    open('?create=1&draft=c-test1', withDraft());
    const levels = () => screen.getAllByTestId('level').map((l) => l.getAttribute('data-pattern'));
    expect(levels()).toEqual(['flat']);
    expect((screen.getByTestId('remove-level') as HTMLButtonElement).disabled, 'never below the minimum').toBe(true);
    fireEvent.change(screen.getByTestId('level-pattern'), { target: { value: 'gaps' } });
    fireEvent.click(screen.getByTestId('add-level'));
    fireEvent.change(screen.getByTestId('level-pattern'), { target: { value: 'hills' } });
    fireEvent.click(screen.getByTestId('add-level'));
    expect(levels()).toEqual(['flat', 'gaps', 'hills']);
    expect(screen.getByTestId('length-line').textContent).toContain(lengthLine(80, 'medium'));
    fireEvent.click(screen.getByRole('button', { name: 'Move level 3 up' }));
    expect(levels()).toEqual(['flat', 'hills', 'gaps']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove level 1' }));
    expect(levels()).toEqual(['hills', 'gaps']);
    for (let i = 0; i < 6; i += 1) fireEvent.click(screen.getByTestId('add-level'));
    expect(levels()).toHaveLength(runner.levels.max);
    expect((screen.getByTestId('add-level') as HTMLButtonElement).disabled, 'never above the maximum').toBe(true);
  });
});

describe('the live preview: the draft reaches the real player over the inline route', () => {
  it('hands the frame the draft when its page asks, and every valid change a moment later, never an invalid one', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    open('?create=1&draft=c-test1', withDraft());
    const frame = previewFrame();
    expect(frame.iframe.getAttribute('src')).toBe(`${GAMES}/play/?game=inline`);
    frame.speak({ type: 'sap:event', name: 'game-wanted' });
    expect(frame.games()).toHaveLength(1);
    expect(frame.games()[0]).toMatchObject({ id: 'c-test1', template: 'runner', assets: { runner: '/library/runner/runner/neon.svg' } });
    frame.speak({ type: 'sap:ready', needsVerticalInput: false });

    fireEvent.change(field('params.speed').querySelector('input') as HTMLInputElement, { target: { value: '9' } });
    act(() => void vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS - 1));
    expect(frame.games()).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(1));
    expect(frame.games()).toHaveLength(2);
    expect(frame.games()[1]?.params).toMatchObject({ speed: 9 });
    expect(PREVIEW_DEBOUNCE_MS).toBeLessThan(500);

    fireEvent.change(within(field('title')).getByRole('textbox'), { target: { value: '' } });
    act(() => void vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS * 2));
    expect(frame.games(), 'an invalid draft never reaches the frame').toHaveLength(2);
  });
});

describe('autosave and restore', () => {
  it('saves the draft a moment after a change and when the editor goes; reopening restores it', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const store = withDraft();
    const first = open('?create=1&draft=c-test1', store);
    fireEvent.change(within(field('title')).getByRole('textbox'), { target: { value: 'Saved title' } });
    expect(store.get('c-test1')?.draft.title).toBe('My runner game');
    act(() => void vi.advanceTimersByTime(AUTOSAVE_MS));
    expect(store.get('c-test1')?.draft.title).toBe('Saved title');
    fireEvent.change(field('params.speed').querySelector('input') as HTMLInputElement, { target: { value: '4' } });
    first.unmount();
    expect(store.get('c-test1')?.draft.params).toMatchObject({ speed: 4 });
    open('?create=1&draft=c-test1', store);
    expect((within(field('title')).getByRole('textbox') as HTMLInputElement).value).toBe('Saved title');
    expect(within(field('params.speed')).getByTestId('param-value').textContent).toBe('4');
  });
});

describe('Test on this phone and Publish', () => {
  it('opens the draft full-screen like a feed card, with Play, and Back returns to the editor', () => {
    open('?create=1&draft=c-test1', withDraft());
    fireEvent.click(screen.getByTestId('test-draft'));
    expect(window.location.search).toBe('?create=1&draft=c-test1&test=1');
    const player = screen.getByTestId('test-player');
    const card = within(player).getByTestId('game-card');
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('My runner game');
    expect(within(card).getByTestId('creator-line')).toBeTruthy();
    expect(within(card).getByText('a guest')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Play' })).toBeTruthy();
    expect(within(player).getByTestId('game-host').getAttribute('data-inline')).toBe('true');
  });

  it('publishes on this device with the creator’s name and hands the app the game', async () => {
    const { store, onPublished } = open('?create=1&draft=c-test1', withDraft());
    fireEvent.change(within(field('title')).getByRole('textbox'), { target: { value: 'Rooftop Run' } });
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    expect(onPublished).toHaveBeenCalledWith('c-test1', 'Rooftop Run');
    const creation = store.get('c-test1');
    expect(creation?.published).toMatchObject({ id: 'c-test1', title: 'Rooftop Run', creator: 'a guest', source: 'engine', length: 'short' });
    expect(creation?.published?.assets).toMatchObject({ runner: '/library/runner/runner/neon.svg' });
    expect(creation?.submission?.state).toBe('local');
  });

  it('says so when a draft is not on this device', () => {
    open('?create=1&draft=c-gone', storeOf());
    expect(screen.getByTestId('create-missing')).toBeTruthy();
  });

  it('step 36: a draft without a picture still hands the app only its id and title', async () => {
    const { onPublished } = open('?create=1&draft=c-test1', withDraft());
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    expect(onPublished.mock.calls[0]).toEqual(['c-test1', 'My runner game']);
  });

  it('keeps the tap timing and flick drafts valid from their starters too', () => {
    for (const manifest of [tapTiming, flick]) {
      const { unmount } = open(`?create=1&draft=c-${manifest.id.replace('-', '')}`, withDraft(manifest, `c-${manifest.id.replace('-', '')}`));
      expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
      unmount();
    }
  });
});

describe('your own picture (step 36): who gets it, and a draft that has one', () => {
  const PATH = 'photo:p-aaaaaaaaaa';
  const PICTURE = `data:image/png;base64,${btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(52).fill(0)))}`;
  const record = (id = 'p-aaaaaaaaaa', creation = 'c-test1'): PhotoRecord => ({ v: 1, id, creation, slot: 'runner', type: 'image/png', data: PICTURE, bytes: 60, width: 256, height: 256 });

  function openAs(access: PhotoAccess, store: CreationsStore = withDraft(), photoStore: PhotoStore = createMemoryPhotoStore()) {
    window.history.replaceState(null, '', '/?create=1&draft=c-test1');
    const onPublished = vi.fn();
    const utils = render(<Create backLabel="Back to your profile" onBack={vi.fn()} onPublished={onPublished} store={store} library={LIBRARY} gamesOrigin={GAMES} playSound={() => undefined} photoAccess={access} photoStore={photoStore} />);
    return { ...utils, store, onPublished, photoStore };
  }

  it('an adult account gets “Use your own picture” on every picture slot, never a sound; no sign-in line', async () => {
    openAs('allowed');
    await act(async () => {});
    expect(screen.getAllByTestId('photo-open').map((b) => b.getAttribute('data-asset-slot'))).toEqual(['runner', 'obstacle', 'coin', 'ground']);
    expect(screen.getAllByTestId('photo-open')[0]?.textContent).toBe(PHOTO_COPY.use);
    expect(screen.queryByTestId('photo-sign-in')).toBeNull();
  });

  it('a teen sees the library only; a guest sees the library and one line inviting a sign-in', () => {
    const teen = openAs('teen');
    expect(screen.queryAllByTestId('photo-open')).toEqual([]);
    expect(screen.queryByTestId('photo-sign-in')).toBeNull();
    teen.unmount();
    const unknown = openAs('unknown');
    expect(screen.queryAllByTestId('photo-open')).toEqual([]);
    unknown.unmount();
    openAs('guest');
    expect(screen.queryAllByTestId('photo-open')).toEqual([]);
    expect(screen.getAllByTestId('photo-sign-in').map((p) => p.textContent)).toEqual([PHOTO_COPY.signIn]);
  });

  it('opens the photo tool for its slot (a lazy sheet over the editor) and Cancel closes it', async () => {
    openAs('allowed');
    await act(async () => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    fireEvent.click(screen.getAllByTestId('photo-open')[1] as HTMLElement);
    const sheetEl = await screen.findByTestId('photo-sheet');
    expect(within(sheetEl).getByText(PHOTO_COPY.line('Obstacle'))).toBeTruthy();
    fireEvent.click(within(sheetEl).getByTestId('photo-cancel'));
    expect(screen.queryByTestId('photo-sheet')).toBeNull();
  });

  it('restores a draft with a picture from the device: its tile chosen, the preview gets the picture with the game; Publish keeps it on this device', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const photoStore = createMemoryPhotoStore();
    await photoStore.put(record());
    const store = withDraft(runner, 'c-test1');
    store.save('c-test1', { ...(store.get('c-test1')?.draft as GameJson), assets: { ...((store.get('c-test1')?.draft as { assets: Record<string, string> }).assets), runner: PATH } });
    const { onPublished } = openAs('allowed', store, photoStore);
    await act(async () => {});
    const tile = document.querySelector('[data-asset-slot="runner"][data-look="photo"]') as HTMLElement;
    expect(tile.getAttribute('aria-pressed')).toBe('true');
    expect(tile.getAttribute('aria-label')).toBe(PHOTO_COPY.yours);
    expect(tile.querySelector('img')?.getAttribute('src')).toBe(PICTURE);
    expect(screen.getByTestId('photo-held').textContent).toBe(PHOTO_COPY.held);
    act(() => void vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS));
    const frame = previewFrame();
    frame.speak({ type: 'sap:event', name: 'game-wanted' });
    const sent = frame.posted.filter((m) => m.type === 'sap:game') as Array<{ game: GameJson; photos?: Record<string, string> }>;
    expect(sent.at(-1)?.photos).toEqual({ [PATH]: PICTURE });
    expect((sent.at(-1)?.game.assets as Record<string, string>).runner).toBe(PATH);

    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    expect(onPublished).toHaveBeenCalledWith('c-test1', 'My runner game', { photos: true });
    expect(store.get('c-test1')?.submission?.state).toBe('held');
    expect(publishedNote('My runner game', { photos: true })).toBe('My runner game is in your feed on this device. Its picture wasn’t checked, so it stays here.');
  });

  it('step 37: a draft with a CHECKED picture names its bucket key: no held line, the preview gets this device’s copy, and Publish sends it like any game', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const KEY = `photos/0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab/${'a'.repeat(64)}.png`;
    const photoStore = createMemoryPhotoStore();
    await photoStore.put({ ...record(), key: KEY });
    const store = withDraft(runner, 'c-test1');
    store.save('c-test1', { ...(store.get('c-test1')?.draft as GameJson), assets: { ...((store.get('c-test1')?.draft as { assets: Record<string, string> }).assets), runner: KEY } });
    const { onPublished } = openAs('allowed', store, photoStore);
    await act(async () => {});
    const tile = document.querySelector('[data-asset-slot="runner"][data-look="photo"]') as HTMLElement;
    expect(tile.getAttribute('aria-pressed')).toBe('true');
    expect(tile.querySelector('img')?.getAttribute('src')).toBe(PICTURE);
    expect(screen.queryByTestId('photo-held')).toBeNull();
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
    act(() => void vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS));
    const frame = previewFrame();
    frame.speak({ type: 'sap:event', name: 'game-wanted' });
    const sent = frame.posted.filter((m) => m.type === 'sap:game') as Array<{ game: GameJson; photos?: Record<string, string> }>;
    expect(sent.at(-1)?.photos).toEqual({ [KEY]: PICTURE });
    expect((sent.at(-1)?.game.assets as Record<string, string>).runner).toBe(KEY);
    await act(async () => void fireEvent.click(screen.getByTestId('publish')));
    expect(onPublished).toHaveBeenCalledWith('c-test1', 'My runner game');
    expect(store.get('c-test1')?.submission?.state).not.toBe('held');
    // Closing the editor keeps the checked picture (the draft names it by its key).
    expect(await photoStore.prune('c-test1', [KEY])).toBe(0);
  });

  it('a picture the device no longer has is said next to its field, and nothing plays the draft', async () => {
    const store = withDraft(runner, 'c-test1');
    store.save('c-test1', { ...(store.get('c-test1')?.draft as GameJson), assets: { ...((store.get('c-test1')?.draft as { assets: Record<string, string> }).assets), runner: PATH } });
    openAs('allowed', store);
    await act(async () => {});
    expect(within(field('assets.runner')).getByTestId('field-error').textContent).toBe(PHOTO_COPY.missing('Runner'));
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('false');
  });

  it('a teen’s draft that names a picture asks for one of the library’s (the rule holds on any draft)', async () => {
    const photoStore = createMemoryPhotoStore();
    await photoStore.put(record());
    const store = withDraft(runner, 'c-test1');
    store.save('c-test1', { ...(store.get('c-test1')?.draft as GameJson), assets: { ...((store.get('c-test1')?.draft as { assets: Record<string, string> }).assets), runner: PATH } });
    openAs('teen', store, photoStore);
    await act(async () => {});
    expect(within(field('assets.runner')).getByTestId('field-error').textContent).toBe('Pick one of the library’s pictures for “Runner”.');
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('false');
    expect(document.querySelector('[data-look="photo"]')).toBeNull();
  });

  it('lists a published game with a picture as kept on this device, saying why', async () => {
    const store = withDraft(runner, 'c-test1');
    const draft = store.get('c-test1')?.draft as GameJson;
    await store.publish('c-test1', { ...draft, assets: { ...(draft.assets as Record<string, string>), runner: PATH } });
    window.history.replaceState(null, '', '/?create=1');
    render(<Create backLabel="Back to your profile" onBack={vi.fn()} onPublished={vi.fn()} store={store} library={LIBRARY} gamesOrigin={GAMES} photoAccess="allowed" photoStore={createMemoryPhotoStore()} />);
    expect(screen.getByTestId('creation-state').textContent).toBe(STATE_WORDS.held);
    expect(screen.getByText(PHOTO_HELD_MESSAGE)).toBeTruthy();
  });
});

describe('the variants under "How it plays" (v1.2 step 3)', () => {
  afterEach(() => vi.useRealTimers());

  it('the runner: chips for the move, the obstacles and the power-up, the chosen one’s hint under each, the input rule above them', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const store = withDraft();
    open('?create=1&draft=c-test1', store);
    const play = document.querySelector<HTMLElement>('[data-section="play"]') as HTMLElement;
    expect(within(play).getByRole('heading').textContent).toBe('How it plays');
    expect(within(play).getByText(inputRuleLine(runner.inputs))).toBeTruthy();
    expect(document.querySelector('[data-section="rules"]')?.textContent).not.toContain('Never a vertical swipe');
    expect([...play.querySelectorAll('[data-testid="field"]')].map((f) => f.getAttribute('data-field'))).toEqual(['params.move', 'params.obstacles', 'params.powerup']);
    const move = field('params.move');
    expect(within(move).getAllByRole('button').map((b) => [b.getAttribute('data-choice'), b.getAttribute('aria-pressed')])).toEqual([
      ['jump', 'true'],
      ['duck', 'false'],
      ['double-jump', 'false'],
    ]);
    expect(within(move).getByTestId('param-hint').textContent).toBe('Tap to jump, hold to jump higher.');
    fireEvent.click(within(move).getByRole('button', { name: 'Double jump' }));
    expect(within(field('params.move')).getByRole('button', { name: 'Double jump' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(field('params.move')).getByTestId('param-hint').textContent).toBe('Tap again in the air for a second jump over wide gaps.');
    fireEvent.click(within(field('params.powerup')).getByRole('button', { name: 'Shield' }));
    act(() => void vi.advanceTimersByTime(AUTOSAVE_MS));
    expect(store.get('c-test1')?.draft.params).toMatchObject({ move: 'double-jump', powerup: 'shield' });
    expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
    // The chips are described by their hint.
    const group = within(field('params.move')).getByRole('group');
    expect(group.getAttribute('aria-describedby')).toBe(within(field('params.move')).getByTestId('param-hint').id);
  });

  it('tap-timing: lane chips and a hold-notes switch', () => {
    open('?create=1&draft=c-taptiming', withDraft(tapTiming, 'c-taptiming'));
    expect(within(field('params.lanes')).getAllByRole('button').map((b) => b.textContent)).toEqual(['1 lane', '2 lanes', '3 lanes']);
    const holds = within(field('params.holds')).getByRole('switch');
    expect(holds.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(holds);
    expect(within(field('params.holds')).getByRole('switch').getAttribute('aria-checked')).toBe('true');
    expect(within(field('params.holds')).getByTestId('param-hint').textContent).toMatch(/keep holding to the end/);
    expect(screen.getByText(inputRuleLine(tapTiming.inputs)).textContent).toBe('Players tap and hold. Never a vertical swipe: that one is the feed’s.');
  });

  it('flick: moving goals and wind as switches under How it plays', () => {
    open('?create=1&draft=c-flick', withDraft(flick, 'c-flick'));
    const play = document.querySelector<HTMLElement>('[data-section="play"]') as HTMLElement;
    expect(within(play).getAllByRole('switch')).toHaveLength(2);
    fireEvent.click(within(field('params.wind')).getByRole('switch'));
    expect(within(field('params.wind')).getByRole('switch').getAttribute('aria-checked')).toBe('true');
    expect(within(field('params.wind')).getByTestId('param-hint').textContent).toBe('Wind pushes the puck sideways: aim against it.');
  });
});
