import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, quiz, runner, starterGame, type Library, type TemplateManifest } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { Create } from './Create';
import { createCreationsStore, type CreationsStore, type GameJson } from './creations';
import { EDIT_PACE, PREVIEW_COPY, PREVIEW_DEBOUNCE_MS } from './Editor';
import { TAP_HINT, TAP_HINT_KEY } from './tapHint';

// v1.2 step 5 (`credit0`), the preview is the editor, in jsdom: the frame never loads, so its page is played by
// dispatching messages whose source is the preview iframe's window (`sap:ready`, the hit test's answer), and what
// the editor sends it is read from a postMessage spy (`sap:hit`, `sap:pace`, `sap:game`).

const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));
const GAMES = 'http://games.test';

function storeWith(manifest: TemplateManifest, extra: Partial<Record<string, unknown>> = {}): CreationsStore {
  let clock = 1_700_000_000_000;
  const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1', now: () => (clock += 1000) });
  store.create({ ...(starterGame(manifest, { id: 'c-tap1', creator: 'a guest', library: LIBRARY }) as unknown as GameJson), ...extra }, manifest.category);
  return store;
}

function openEditor(store: CreationsStore) {
  window.history.replaceState(null, '', '/?create=1&draft=c-tap1');
  const utils = render(<Create backLabel="Back" onBack={() => undefined} onPublished={() => undefined} store={store} library={LIBRARY} gamesOrigin={GAMES} playSound={() => undefined} />);
  const iframe = within(screen.getByTestId('create-preview')).getByTitle(/^Preview of /) as HTMLIFrameElement;
  const win = iframe.contentWindow as Window;
  const posted: Array<{ type?: string; [key: string]: unknown }> = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message as { type?: string })) as typeof win.postMessage);
  const speak = (data: unknown) =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin: GAMES, source: win }));
    });
  speak({ type: 'sap:ready', needsVerticalInput: false });
  return { ...utils, posted, speak, games: () => posted.filter((m) => m.type === 'sap:game').map((m) => m.game as GameJson) };
}

/** A tap on the preview, answered by the frame with `target` (and a box). */
async function tapPreview(view: ReturnType<typeof openEditor>, target: unknown, box = { x: 20, y: 300, w: 46, h: 46 }) {
  fireEvent.click(screen.getByTestId('preview-tap'), { clientX: 40, clientY: 320 });
  const hit = view.posted.filter((m) => m.type === 'sap:hit').at(-1) as { id: number; x: number; y: number };
  expect(hit).toMatchObject({ x: 40, y: 320 });
  view.speak({ type: 'sap:event', name: 'hit', data: target === null ? { id: hit.id, target: null } : { id: hit.id, target, box } });
  await act(async () => {
    await Promise.resolve();
  });
}

const formValue = (path: string) => document.querySelector(`[data-field="${path}"] [data-testid="param-value"]`)?.textContent;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the preview is the editor (v1.2 step 5)', () => {
  it('Edit is the default: the preview runs slowly and a tap asks the engine; Play hands the taps to the game', () => {
    const view = openEditor(storeWith(runner));
    expect(screen.getByTestId('create-editor')?.getAttribute('data-preview-mode')).toBe('edit');
    expect(view.posted).toContainEqual({ type: 'sap:pace', rate: EDIT_PACE });
    expect(screen.getByTestId('preview-tap')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(screen.getByTestId('preview-play'));
    expect(screen.queryByTestId('preview-tap')).toBeNull();
    expect(screen.getByTestId('preview-play')?.getAttribute('aria-pressed')).toBe('true');
    expect(view.posted).toContainEqual({ type: 'sap:pace', rate: 1 });
    expect(view.posted.filter((m) => m.type === 'sap:mode').at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    expect(screen.getByTestId('preview-note')?.textContent).toContain(PREVIEW_COPY.playing);
    fireEvent.click(screen.getByTestId('preview-edit'));
    expect(screen.getByTestId('preview-tap')).toBeTruthy();
    expect(view.posted.filter((m) => m.type === 'sap:mode').at(-1)).toEqual({ type: 'sap:mode', mode: 'preview' });
  });

  it('a tapped part is highlighted and its looks open in place; a pick reaches the form and the frame at once', async () => {
    const view = openEditor(storeWith(runner));
    await tapPreview(view, { kind: 'slot', id: 'runner' });
    const sheet = screen.getByTestId('part-sheet');
    expect(sheet?.getAttribute('data-part')).toBe('slot:runner');
    expect(within(sheet).getByRole('heading')?.textContent).toContain('Runner');
    const highlight = screen.getByTestId('hit-highlight');
    expect(highlight?.getAttribute('data-part')).toBe('slot:runner');
    expect(highlight.style.left).toBe('20px');
    expect(highlight.style.width).toBe('46px');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Ice' }));
    expect(document.querySelector('[data-asset-slot="runner"][data-look="ice"]')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, PREVIEW_DEBOUNCE_MS + 50));
    });
    expect(view.games().at(-1)?.assets).toMatchObject({ runner: '/library/runner/runner/ice.svg' });
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(screen.queryByTestId('part-sheet')).toBeNull();
  });

  it('the sky is a scene part: its time of day as chips, the same value as the form’s', async () => {
    const view = openEditor(storeWith(runner));
    await tapPreview(view, { kind: 'part', id: 'sky' }, { x: 0, y: 0, w: 160, h: 285 });
    fireEvent.click(within(screen.getByTestId('part-sheet')).getByRole('button', { name: 'Dusk' }));
    expect(document.querySelector('[data-field="params.theme"] [data-choice="dusk"]')?.getAttribute('aria-pressed')).toBe('true');
    // And back: the form's chip shows in the sheet.
    fireEvent.click(document.querySelector('[data-field="params.theme"] [data-choice="night"]') as HTMLElement);
    expect(within(screen.getByTestId('part-sheet')).getByRole('button', { name: 'Night' })?.getAttribute('aria-pressed')).toBe('true');
  });

  it('nothing there: no sheet, one calm line', async () => {
    const view = openEditor(storeWith(runner));
    await tapPreview(view, null);
    expect(screen.queryByTestId('part-sheet')).toBeNull();
    expect(screen.getByTestId('preview-note')?.textContent).toContain(PREVIEW_COPY.nothing);
  });

  it('feel chips and the form are one value: Hectic moves the slider, the slider’s own value reads Custom; one undo covers both', () => {
    openEditor(storeWith(runner));
    const speed = screen.getByTestId('feel-rows').querySelector('[data-param="speed"]') as HTMLElement;
    expect(speed?.getAttribute('data-feel')).toBe('Normal');
    fireEvent.click(within(speed).getByRole('button', { name: 'Hectic' }));
    expect(formValue('params.speed')).toBe('9');
    fireEvent.change(document.querySelector('[data-field="params.speed"] input[type="range"]') as HTMLInputElement, { target: { value: '9.5' } });
    expect(speed?.getAttribute('data-feel')).toBe('Custom');
    expect(within(speed).getByTestId('feel-custom')?.textContent).toContain('Custom');
    fireEvent.click(screen.getByTestId('undo'));
    expect(formValue('params.speed')).toBe('9');
    expect(within(speed).getByRole('button', { name: 'Hectic' })?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('undo'));
    expect(formValue('params.speed')).toBe('6');
    expect((screen.getByTestId('undo') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('redo'));
    fireEvent.click(screen.getByTestId('redo'));
    expect(formValue('params.speed')).toBe('9.5');
    expect((screen.getByTestId('redo') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a level moved from its chip’s menu takes its card with it; the form’s list agrees; Undo puts both back', () => {
    const store = storeWith(runner, {
      levels: [
        { pattern: 'flat', seed: 1 },
        { pattern: 'hills', seed: 2, pieces: [{ at: 3, kind: 'crate' }] },
      ],
      rules: [{ when: 'level', value: 2, effect: 'sky', to: 'night' }],
    });
    openEditor(store);
    const order = () => screen.getAllByTestId('level').map((li) => li.getAttribute('data-pattern'));
    expect(screen.getByTestId('rule-card')?.textContent).toContain('level 2');
    fireEvent.click(screen.getAllByTestId('level-chip-menu')[1] as HTMLElement);
    fireEvent.click(screen.getByTestId('level-move-earlier'));
    expect(screen.getAllByTestId('level-chip').map((li) => li.getAttribute('data-pattern'))).toEqual(['hills', 'flat']);
    expect(order()).toEqual(['hills', 'flat']);
    expect(screen.getAllByTestId('level-chip')[0]?.getAttribute('data-painted')).toBe('true');
    expect(screen.getByTestId('rule-card')?.textContent).toContain('level 1');
    // The moved level is the one shown, in the chips, the form and the painter.
    expect(within(screen.getAllByTestId('level-chip')[0] as HTMLElement).getByTestId('level-chip-main')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByTestId('level')[0]?.getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByTestId('undo'));
    expect(order()).toEqual(['flat', 'hills']);
    expect(screen.getByTestId('rule-card')?.textContent).toContain('level 2');
  });

  it('duplicate and delete from the chip menu, add from the chips’ end', () => {
    openEditor(storeWith(runner));
    fireEvent.click(screen.getAllByTestId('level-chip-menu')[0] as HTMLElement);
    fireEvent.click(screen.getByTestId('level-duplicate'));
    expect(screen.getAllByTestId('level-chip')).toHaveLength(2);
    fireEvent.click(screen.getByTestId('level-chip-add'));
    fireEvent.click(screen.getAllByTestId('level-add-pattern').find((b) => b.getAttribute('data-pattern') === 'gaps') as HTMLElement);
    expect(screen.getAllByTestId('level').map((li) => li.getAttribute('data-pattern'))).toEqual(['flat', 'flat', 'gaps']);
    fireEvent.click(screen.getAllByTestId('level-chip-menu')[0] as HTMLElement);
    fireEvent.click(screen.getByTestId('level-delete'));
    expect(screen.getAllByTestId('level').map((li) => li.getAttribute('data-pattern'))).toEqual(['flat', 'gaps']);
  });

  it('the Parts row lists every tappable part and opens the same sheet; Escape gives the focus back to the chip', () => {
    openEditor(storeWith(runner));
    const chips = within(screen.getByTestId('parts-row')).getAllByTestId('part');
    expect(chips.map((c) => c.textContent)).toEqual(['Runner', 'Obstacle', 'Coin', 'Ground strip', 'Sky', 'Power-up', 'Title']);
    const title = chips.at(-1) as HTMLElement;
    title.focus();
    fireEvent.click(title);
    const sheet = screen.getByTestId('part-sheet');
    expect(sheet?.getAttribute('data-part')).toBe('text:title');
    expect(title?.getAttribute('aria-expanded')).toBe('true');
    const input = within(sheet).getByTestId('sheet-text') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'Night Run' } });
    expect((document.querySelector('[data-field="texts.title"] input') as HTMLInputElement).value).toBe('Night Run');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByTestId('part-sheet')).toBeNull();
    expect(document.activeElement).toBe(title);
  });

  it('a quiz question tapped in the preview opens its words and answers, the tapped answer focused', async () => {
    const view = openEditor(storeWith(quiz));
    await tapPreview(view, { kind: 'question', index: 1, answer: 1 });
    const sheet = screen.getByTestId('part-sheet');
    expect(sheet?.getAttribute('data-part')).toBe('question:1');
    const answers = within(sheet).getAllByTestId('sheet-answer-text');
    expect(document.activeElement).toBe(answers[1]);
    fireEvent.change(within(sheet).getByTestId('sheet-question-text'), { target: { value: 'Which planet is red?' } });
    expect((screen.getAllByTestId('question-text')[1] as HTMLTextAreaElement).value).toBe('Which planet is red?');
    expect(within(sheet).getByTestId('sheet-question-text').getAttribute('maxlength')).toBe(String(quiz.content?.kind === 'quiz' ? quiz.content.questionMax : 0));
  });

  it('the hint shows the first time and goes for good once closed', () => {
    const first = openEditor(storeWith(runner));
    expect(screen.getByTestId('tap-hint')?.textContent).toContain(TAP_HINT);
    fireEvent.click(screen.getByTestId('tap-hint-close'));
    expect(screen.queryByTestId('tap-hint')).toBeNull();
    expect(window.localStorage.getItem(TAP_HINT_KEY)).toBe('1');
    first.unmount();
    openEditor(storeWith(runner));
    expect(screen.queryByTestId('tap-hint')).toBeNull();
  });

  it('the hint also goes once the creator used tap to edit', async () => {
    const view = openEditor(storeWith(runner));
    expect(screen.getByTestId('tap-hint')).toBeTruthy();
    await tapPreview(view, { kind: 'slot', id: 'coin' });
    expect(screen.queryByTestId('tap-hint')).toBeNull();
    expect(window.localStorage.getItem(TAP_HINT_KEY)).toBe('1');
  });
});
