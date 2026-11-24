import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, quiz, runner, starterGame, type Library, type TemplateManifest } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { Create } from './Create';
import { createCreationsStore, type CreationsStore, type GameJson } from './creations';
import { EDIT_PACE, PREVIEW_COPY, PREVIEW_DEBOUNCE_MS } from './Editor';

// v1.2 step 5 (`credit0`), the preview is the editor, in jsdom: the frame never loads, so its page is played by
// dispatching messages whose source is the preview iframe's window (`sap:ready`, the hit test's answer, the parts
// list), and what the editor sends it is read from a postMessage spy (`sap:hit`, `sap:parts`, `sap:pace`, `sap:game`).
// v2.0 step 2 ("Lite in Style 3"): the editor is the paused game: the pill, the callouts on the things (the frame's
// `sap:parts` answer), the rail (Undo, Shuffle the look, Feel in a sheet), the bottom bar (the doors, Play it, Publish).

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

/** A runner frame as the engine draws it (the proportions of the real one on a 360 by 640 stage): the ground a tall strip, the things on its line. */
const RUNNER_PARTS = [
  { target: { kind: 'part', id: 'sky' }, box: { x: 0, y: 0, w: 360, h: 640 } },
  { target: { kind: 'slot', id: 'ground' }, box: { x: 0, y: 470, w: 360, h: 170 } },
  { target: { kind: 'slot', id: 'obstacle' }, box: { x: 400, y: 436, w: 40, h: 34 } },
  { target: { kind: 'slot', id: 'obstacle' }, box: { x: 240, y: 436, w: 40, h: 34 } },
  { target: { kind: 'slot', id: 'coin' }, box: { x: 200, y: 330, w: 24, h: 24 } },
  { target: { kind: 'slot', id: 'runner' }, box: { x: 60, y: 424, w: 46, h: 46 } },
];

/** The frame answers the editor's last `sap:parts` with `parts` (the paused game plays, so the editor asked). */
async function answerParts(view: ReturnType<typeof openEditor>, parts: unknown[] = RUNNER_PARTS) {
  const asked = view.posted.filter((m) => m.type === 'sap:parts').at(-1) as { id: number } | undefined;
  expect(asked, 'the editor asked the frame for its parts').toBeTruthy();
  view.speak({ type: 'sap:event', name: 'parts', data: { id: asked?.id, parts } });
  await act(async () => {
    await Promise.resolve();
  });
}

const formValue = (path: string) => document.querySelector(`[data-field="${path}"] [data-testid="param-value"]`)?.textContent;
const callout = (key: string) => document.querySelector<HTMLElement>(`[data-testid="callout"][data-part="${key}"]`);

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the preview is the editor (v1.2 step 5)', () => {
  it('Edit is the default: the preview runs slowly under the Paused pill and a tap asks the engine; Play hands the taps to the game', () => {
    const view = openEditor(storeWith(runner));
    expect(screen.getByTestId('create-editor')?.getAttribute('data-preview-mode')).toBe('edit');
    expect(view.posted).toContainEqual({ type: 'sap:pace', rate: EDIT_PACE });
    expect(screen.getByTestId('preview-tap')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByTestId('preview-note')?.textContent).toBe(PREVIEW_COPY.paused);
    expect(screen.getByTestId('undo')).toBeTruthy();
    fireEvent.click(screen.getByTestId('preview-play'));
    expect(screen.queryByTestId('preview-tap')).toBeNull();
    expect(screen.queryByTestId('undo'), 'the rail steps aside while the thumb plays').toBeNull();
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

  it('nothing there: no sheet, the pill says so', async () => {
    const view = openEditor(storeWith(runner));
    await tapPreview(view, null);
    expect(screen.queryByTestId('part-sheet')).toBeNull();
    expect(screen.getByTestId('preview-note')?.textContent).toContain(PREVIEW_COPY.nothing);
  });

  it('feel chips (in the rail’s Feel sheet) and the form are one value: Hectic moves the slider, the slider’s own value reads Custom; one undo covers both', () => {
    openEditor(storeWith(runner));
    expect(screen.queryByTestId('feel-rows')).toBeNull();
    fireEvent.click(screen.getByTestId('feel-open'));
    expect(screen.getByTestId('feel-open')?.getAttribute('aria-expanded')).toBe('true');
    const speed = screen.getByTestId('feel-rows').querySelector('[data-param="speed"]') as HTMLElement;
    expect(speed?.getAttribute('data-feel')).toBe('Normal');
    expect(document.activeElement, 'the chosen word takes the focus').toBe(within(speed).getByRole('button', { name: 'Normal' }));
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
    // Escape shuts the sheet and gives the focus back to the rail's Feel.
    fireEvent.keyDown(screen.getByTestId('feel-sheet'), { key: 'Escape' });
    expect(screen.queryByTestId('feel-sheet')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('feel-open'));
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
    // The chips open the form's Levels group.
    expect(screen.getByTestId('level-chips').closest('[data-section]')?.getAttribute('data-section')).toBe('levels');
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
});

describe('Lite in Style 3: the editor is the paused game (v2.0 step 2)', () => {
  it('asks the frame for its parts as soon as the game plays, and stands one callout on each: the hero in lime, its words from the draft', async () => {
    const view = openEditor(storeWith(runner));
    await answerParts(view);
    const keys = screen.getAllByTestId('callout').map((c) => c.getAttribute('data-part'));
    expect(keys).toEqual(expect.arrayContaining(['part:sky', 'slot:ground', 'slot:obstacle', 'slot:coin', 'slot:runner']));
    expect(keys).not.toContain('text:title');
    const hero = callout('slot:runner') as HTMLElement;
    expect(hero.getAttribute('data-active')).toBe('true');
    expect(hero.textContent).toMatch(/^Your runner: [A-Z][a-z]+tap to change or draw it$/);
    expect(callout('part:sky')?.textContent).toBe('Sky: Daytap for dusk or night');
    expect(callout('part:sky')?.getAttribute('data-side')).toBe('inside');
    expect(callout('slot:ground')?.getAttribute('data-active')).toBeNull();
    // Of the two obstacles the frame drew, the one on the stage is called out; no two callouts overlap.
    expect(callout('slot:obstacle')).toBeTruthy();
    const rects = screen.getAllByTestId('callout').map((c) => ({ x: Number(c.dataset.x), y: Number(c.dataset.y) }));
    for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) expect(Math.abs((rects[i]?.x ?? 0) - (rects[j]?.x ?? 0)) >= 72 || Math.abs((rects[i]?.y ?? 0) - (rects[j]?.y ?? 0)) >= 36).toBe(true);
  });

  it('a tap on a callout opens that part’s sheet in place; the sheet’s part takes the lime; a pick changes the callout’s words', async () => {
    const view = openEditor(storeWith(runner));
    await answerParts(view);
    fireEvent.click(callout('part:sky') as HTMLElement);
    const sheet = screen.getByTestId('part-sheet');
    expect(sheet.getAttribute('data-part')).toBe('part:sky');
    expect(callout('part:sky')?.getAttribute('data-active')).toBe('true');
    expect(callout('part:sky')?.getAttribute('aria-expanded')).toBe('true');
    expect(callout('slot:runner')?.getAttribute('data-active')).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Night' }));
    expect(callout('part:sky')?.textContent).toBe('Sky: Nighttap for day or dusk');
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(screen.queryByTestId('part-sheet')).toBeNull();
    expect(document.activeElement, 'the focus goes back to the callout').toBe(callout('part:sky'));
    expect(callout('slot:runner')?.getAttribute('data-active')).toBe('true');
  });

  it('keeps asking while the paused game idles, and renders again only when a box moved; Play hides the callouts', async () => {
    vi.useFakeTimers();
    const view = openEditor(storeWith(runner));
    await answerParts(view);
    const before = view.posted.filter((m) => m.type === 'sap:parts').length;
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(view.posted.filter((m) => m.type === 'sap:parts').length).toBeGreaterThan(before);
    const was = Number(callout('slot:runner')?.getAttribute('data-y'));
    const moved = RUNNER_PARTS.map((p) => (p.target.id === 'runner' ? { ...p, box: { ...p.box, y: 300 } } : p));
    await answerParts(view, moved);
    const now = Number(callout('slot:runner')?.getAttribute('data-y'));
    expect(now).toBeLessThan(was);
    // The hero's sticker stands beside him (a jump never lands under it), its bottom at his head.
    expect(callout('slot:runner')?.getAttribute('data-side')).toBe('beside');
    expect(now).toBeLessThan(300);
    fireEvent.click(screen.getByTestId('preview-play'));
    expect(screen.queryByTestId('callouts')).toBeNull();
  });

  it('Shuffle the look gives every library picture and the sky another look in ONE undo step; the form agrees', () => {
    let n = 0;
    const randoms = [0.05, 0.95, 0.5, 0.25, 0.75, 0.4];
    window.history.replaceState(null, '', '/?create=1&draft=c-tap1');
    const store = storeWith(runner);
    const before = store.get('c-tap1')?.draft as GameJson;
    render(<Create backLabel="Back" onBack={() => undefined} onPublished={() => undefined} store={store} library={LIBRARY} gamesOrigin={GAMES} playSound={() => undefined} random={() => randoms[n++ % randoms.length] as number} />);
    fireEvent.click(screen.getByTestId('shuffle-look'));
    const runnerLook = document.querySelector('[data-asset-slot="runner"] [aria-pressed="true"], [data-asset-slot="runner"][aria-pressed="true"]');
    expect(runnerLook?.getAttribute('data-look')).not.toBe((before.assets as Record<string, string>).runner?.split('/').at(-1)?.replace('.svg', ''));
    const theme = document.querySelector('[data-field="params.theme"] [aria-pressed="true"]')?.getAttribute('data-choice');
    expect(theme).not.toBe((before.params as Record<string, string>).theme);
    expect(document.querySelector('[data-asset-slot="jump"][aria-pressed="true"]')?.getAttribute('data-look'), 'sounds are not the look').toBe((before.assets as Record<string, string>).jump?.split('/').at(-1)?.replace(/\.[a-z0-9]+$/, ''));
    fireEvent.click(screen.getByTestId('undo'));
    expect(document.querySelector('[data-field="params.theme"] [aria-pressed="true"]')?.getAttribute('data-choice')).toBe((before.params as Record<string, string>).theme);
    expect((screen.getByTestId('undo') as HTMLButtonElement).disabled).toBe(true);
  });

  it('the bottom bar: the doors Look · Sound · Rules · Levels (Words for a quiz), Play it (Test on this phone, pink) beside Publish (cream)', () => {
    openEditor(storeWith(runner));
    const bar = screen.getByTestId('editor-bar');
    expect(within(bar).getAllByTestId('door').map((d) => d.getAttribute('data-door'))).toEqual(['look', 'sound', 'rules', 'levels']);
    expect(within(bar).getByTestId('test-draft').textContent).toBe(PREVIEW_COPY.playIt);
    expect(within(bar).getByTestId('test-draft').className).toContain('btn--primary');
    expect(within(bar).getByTestId('publish').className).toContain('btn--ghost');
    expect(within(bar).getByTestId('publish').textContent).toBe('Publish');
    // The bar comes last in the DOM (so it sticks to the foot while the form scrolls above it).
    expect(bar.nextElementSibling).toBeNull();
    expect(screen.getByTestId('create-editor').getAttribute('data-door')).toBe('look');
    const rules = within(bar).getAllByTestId('door').find((d) => d.getAttribute('data-door') === 'rules') as HTMLElement;
    const target = document.querySelector('[data-section="play"]') as HTMLElement;
    target.scrollIntoView = vi.fn();
    fireEvent.click(rules);
    expect(rules.getAttribute('aria-pressed')).toBe('true');
    expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(screen.getByTestId('create-editor').getAttribute('data-door')).toBe('rules');
  });

  it('a quiz: no character to tap, so the lime goes to the question the game shows; the fourth door is Words', async () => {
    const view = openEditor(storeWith(quiz));
    expect(within(screen.getByTestId('editor-bar')).getAllByTestId('door').map((d) => d.getAttribute('data-door'))).toEqual(['look', 'sound', 'rules', 'words']);
    await answerParts(view, [
      { target: { kind: 'slot', id: 'backdrop' }, box: { x: 0, y: 0, w: 360, h: 640 } },
      { target: { kind: 'slot', id: 'host' }, box: { x: 150, y: 80, w: 60, h: 60 } },
      { target: { kind: 'question', index: 0 }, box: { x: 20, y: 200, w: 320, h: 120 } },
      { target: { kind: 'question', index: 0, answer: 0 }, box: { x: 20, y: 340, w: 320, h: 56 } },
    ]);
    expect(callout('question:0')?.getAttribute('data-active')).toBe('true');
    expect(callout('question:0')?.textContent).toMatch(/^Question 1: .+tap to change the words$/);
    expect(callout('slot:host')?.getAttribute('data-active')).toBeNull();
    expect(screen.getAllByTestId('callout')).toHaveLength(3);
  });
});
