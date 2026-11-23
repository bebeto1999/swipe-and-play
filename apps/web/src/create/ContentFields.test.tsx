import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, quiz, starterGame, story, type Game, type Library, type QuizContent, type StoryContent, type TemplateManifest } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { Create } from './Create';
import { CONTENT_COPY, contentLengthLine, countLabel, sceneName, slotWord } from './ContentFields';
import { createCreationsStore, type CreationsStore, type GameJson } from './creations';
import { AUTOSAVE_MS, fixSelector } from './Editor';

// v1.2 step 2: the editor's content controls for the text templates, in jsdom, through the real Create screen
// (the draft opened from a store). The list operations themselves are tested in @sap/templates.

const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));

function storeWith(manifest: TemplateManifest, extra: Partial<Game> = {}): CreationsStore {
  let clock = 1_700_000_000_000;
  const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1', now: () => (clock += 1000) });
  store.create({ ...(starterGame(manifest, { id: 'c-text1', creator: 'a guest', library: LIBRARY }) as unknown as GameJson), ...(extra as Record<string, unknown>) }, manifest.category);
  return store;
}

function open(store: CreationsStore) {
  window.history.replaceState(null, '', '/?create=1&draft=c-text1');
  return render(<Create backLabel="Back" onBack={vi.fn()} onPublished={vi.fn()} store={store} library={LIBRARY} gamesOrigin="http://games.test" playSound={() => undefined} />);
}

const draftOf = (store: CreationsStore) => store.get('c-text1')?.draft as unknown as Game;
const saved = () => act(() => vi.advanceTimersByTime(AUTOSAVE_MS + 10));

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

describe('the question list (quiz)', () => {
  it('sits right after the name: questions with their answers, the right one marked, counts as you type', () => {
    open(storeWith(quiz));
    const sections = [...document.querySelectorAll('[data-section]')].map((s) => s.getAttribute('data-section'));
    expect(sections.slice(0, 2)).toEqual(['about', 'content']);
    expect(document.querySelector('[data-section="levels"]')).toBeNull();
    const questions = screen.getAllByTestId('question');
    expect(questions).toHaveLength(2);
    const first = questions[0]!;
    expect(within(first).getAllByTestId('answer')).toHaveLength(3);
    expect(within(first).getAllByTestId('answer')[0]?.getAttribute('data-correct')).toBe('true');
    const text = within(first).getByTestId('question-text') as HTMLTextAreaElement;
    expect(text.maxLength).toBe(100);
    fireEvent.change(text, { target: { value: 'Which is blue?' } });
    expect(within(first).getAllByTestId('char-count')[0]?.textContent).toContain('14/100');
    expect(countLabel('abc', 32)).toBe('3/32');
  });

  it('adds, marks, removes and reorders within the limits, and saves the list', () => {
    const store = storeWith(quiz);
    open(store);
    fireEvent.click(screen.getByTestId('add-question'));
    expect(screen.getAllByTestId('question')).toHaveLength(3);
    // The new question is empty: said next to it, the draft not valid until written.
    expect(screen.getByTestId('create-editor')?.getAttribute('data-valid')).toBe('false');
    const third = screen.getAllByTestId('question')[2]!;
    expect(within(third).getByTestId('question-issues')?.textContent).toContain('Write question 3.');
    fireEvent.change(within(third).getByTestId('question-text'), { target: { value: 'Pick the even one' } });
    within(third).getAllByTestId('answer-text').forEach((input, i) => fireEvent.change(input, { target: { value: ['Three', 'Four'][i] } }));
    fireEvent.click(within(third).getByTestId('add-answer'));
    fireEvent.change(within(third).getAllByTestId('answer-text')[2]!, { target: { value: 'Five' } });
    fireEvent.click(within(third).getAllByTestId('mark-right')[1]!);
    expect(screen.getByTestId('create-editor')?.getAttribute('data-valid')).toBe('true');
    // Two answers is the floor of the second question: no Remove there.
    const second = screen.getAllByTestId('question')[1]!;
    expect(within(second).getAllByTestId('remove-answer').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Move question 3 up' }));
    saved();
    const content = draftOf(store).content as QuizContent;
    expect(content.questions.map((q) => q.text)).toEqual(['Write your first question here?', 'Pick the even one', 'And a second question?']);
    expect(content.questions[1]).toEqual({ text: 'Pick the even one', answers: ['Three', 'Four', 'Five'], correct: 1 });
    expect(screen.getByTestId('length-line')?.textContent).toContain(contentLengthLine('questions', 3 * 13.5, 'short'));
  });

  it('points a refused word at the content first (Fix it), then the text slots', () => {
    open(storeWith(quiz));
    const target = document.querySelector(fixSelector('words') ?? '');
    expect(target?.getAttribute('data-testid')).toBe('question-text');
  });
});

describe('the scene list (story)', () => {
  it('shows the map: the start, its choices, the endings; every scene reached and ending', () => {
    open(storeWith(story));
    const map = screen.getByTestId('story-map');
    expect(within(map).getByTestId('map-summary')?.textContent).toContain('3 scenes, 2 endings (1 good). Every scene is reached and every path ends.');
    expect(within(map).getAllByTestId('map-scene').map((li) => li.getAttribute('data-state'))).toEqual(['start', 'good', 'other']);
    expect(within(map).getAllByTestId('map-scene')[0]?.textContent).toContain('Start, to 2, 3');
    const scenes = screen.getAllByTestId('scene');
    expect(scenes.map((s) => s.getAttribute('data-ending'))).toEqual([null, 'good', 'other']);
    expect(within(scenes[0]!).getByRole('button', { name: slotWord(story, 'outside') })?.getAttribute('aria-pressed')).toBe('true');
    expect(slotWord(story, 'night')).toBe('At night');
  });

  it('a new scene no choice leads to and a choice that leads nowhere are calm notes on the map and the scene', () => {
    const store = storeWith(story);
    open(store);
    fireEvent.click(screen.getByTestId('add-scene'));
    const map = screen.getByTestId('story-map');
    expect(within(map).getAllByTestId('map-scene')[3]?.getAttribute('data-state')).toBe('unreachable');
    expect(within(map).getByTestId('map-summary')?.textContent).toContain('1 scene needs a look before you publish.');
    const added = screen.getAllByTestId('scene')[3]!;
    expect(within(added).getByTestId('content-note')?.textContent).toContain('No choice leads to scene 4 yet.');
    expect(within(added).getByTestId('content-note').className).toBe('create__note');
    expect(screen.getByTestId('create-editor')?.getAttribute('data-valid')).toBe('false');
    // Remove it again; then point the start's second choice at nothing.
    fireEvent.click(within(added).getByTestId('remove-scene'));
    const start = screen.getAllByTestId('scene')[0]!;
    fireEvent.change(within(start).getAllByTestId('choice-to')[1]!, { target: { value: '' } });
    expect(within(screen.getByTestId('story-map')).getAllByTestId('map-scene').map((li) => li.getAttribute('data-state'))).toEqual(['missing', 'good', 'unreachable']);
    expect(within(start).getByTestId('scene-issues')?.textContent).toContain('Pick where choice 2 of scene 1 leads.');
  });

  it('a choice makes a new scene or ending from its list; endings switch kind; a scene becomes an ending', () => {
    const store = storeWith(story);
    open(store);
    const start = screen.getAllByTestId('scene')[0]!;
    const to = within(start).getAllByTestId('choice-to')[1] as HTMLSelectElement;
    expect([...to.options].map((o) => o.textContent)).toEqual([CONTENT_COPY.pickScene, 'Scene 1: Your story starts here. Whe…', 'Scene 2: A happy ending. Well done!', 'Scene 3: The end, for now. Try again?', CONTENT_COPY.newScene, CONTENT_COPY.newEnding]);
    fireEvent.change(to, { target: { value: '__end' } });
    expect(screen.getAllByTestId('scene')).toHaveLength(4);
    expect(screen.getAllByTestId('scene')[3]?.getAttribute('data-ending')).toBe('other');
    // Scene 3 is now reached by nothing: a note. Make the old ending a good one, and the new one too.
    fireEvent.click(within(screen.getAllByTestId('scene')[2]!).getByRole('button', { name: CONTENT_COPY.good }));
    expect(screen.getAllByTestId('scene')[2]?.getAttribute('data-ending')).toBe('good');
    fireEvent.click(within(screen.getAllByTestId('scene')[2]!).getByTestId('give-choices'));
    expect(within(screen.getAllByTestId('scene')[2]!).getAllByTestId('choice')).toHaveLength(2);
    fireEvent.click(within(screen.getAllByTestId('scene')[2]!).getByTestId('make-ending'));
    expect(screen.getAllByTestId('scene')[2]?.getAttribute('data-ending')).toBe('other');
    saved();
    const content = draftOf(store).content as StoryContent;
    expect(content.scenes.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(content.scenes[0]?.choices?.[1]?.to).toBe('s4');
    expect(sceneName(content, 3)).toBe('Scene 4');
  });

  it('a draft whose list cannot be read offers a fresh start', () => {
    const store = storeWith(story, { content: { kind: 'quiz', questions: [] } } as Partial<Game>);
    open(store);
    expect(screen.getByText(CONTENT_COPY.broken)).toBeTruthy();
    fireEvent.click(screen.getByTestId('content-reset'));
    expect(screen.getAllByTestId('scene')).toHaveLength(3);
  });
});
