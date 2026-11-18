import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, MANIFESTS, editorForm, flick, runner, starterGame, tapTiming, type Library, type TemplateManifest } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { Create, STATE_WORDS } from './Create';
import { createCreationsStore, type CreationsStore, type GameJson } from './creations';
import { AUTOSAVE_MS, PREVIEW_DEBOUNCE_MS, PREVIEW_STALE, inputRuleLine, lengthLine } from './Editor';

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

    fireEvent.click(screen.getByTestId('create-new'));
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
    expect(paths).toEqual(editorForm(manifest).sections.flatMap((s) => s.fields.map((f) => f.path)));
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
    expect(within(card).getByText('by a guest')).toBeTruthy();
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

  it('keeps the tap timing and flick drafts valid from their starters too', () => {
    for (const manifest of [tapTiming, flick]) {
      const { unmount } = open(`?create=1&draft=c-${manifest.id.replace('-', '')}`, withDraft(manifest, `c-${manifest.id.replace('-', '')}`));
      expect(screen.getByTestId('create-editor').getAttribute('data-valid')).toBe('true');
      unmount();
    }
  });
});
