import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LibrarySchema, flick, runner, starterGame, tapTiming, type Game, type Library, type TemplateManifest } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { Create, paintedSeed } from './Create';
import { PAINT_COPY, SCRUB_DEBOUNCE_MS, WATCH_LEAD } from './Advanced';
import { createCreationsStore, type CreationsStore, type GameJson } from './creations';
import { ADVANCED_NOTE, AUTOSAVE_MS } from './Editor';

// v1.2 step 4 (`crlevel`): the editor's advanced tools in jsdom, through the real Create screen: the painter
// (place, select, change, remove, undo, redo, clear, watch from a second, play from here) and the rule cards
// (the composer adds only whole cards, the list removes them), each change in the saved draft. The editing
// rules themselves are tested in @sap/templates (paint.test.ts, cards.test.ts).

const LIBRARY: Library = LibrarySchema.parse(JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'library', 'library.json'), 'utf8')));

function storeWith(manifest: TemplateManifest, extra: Partial<Game> = {}): CreationsStore {
  let clock = 1_700_000_000_000;
  const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1', now: () => (clock += 1000) });
  store.create({ ...(starterGame(manifest, { id: 'c-paint1', creator: 'a guest', library: LIBRARY }) as unknown as GameJson), ...(extra as Record<string, unknown>) }, manifest.category);
  return store;
}

function open(store: CreationsStore) {
  window.history.replaceState(null, '', '/?create=1&draft=c-paint1');
  return render(<Create backLabel="Back" onBack={vi.fn()} onPublished={vi.fn()} store={store} library={LIBRARY} gamesOrigin="http://games.test" playSound={() => undefined} />);
}

const draftOf = (store: CreationsStore) => store.get('c-paint1')?.draft as unknown as Game;
const saved = () => act(() => vi.advanceTimersByTime(AUTOSAVE_MS + 10));
const spot = (at: number, lane = 0) => {
  const found = screen.getAllByTestId('paint-spot').find((b) => b.getAttribute('data-at') === String(at) && b.getAttribute('data-lane') === String(lane));
  if (!found) throw new Error(`no spot at ${at} lane ${lane}`);
  return found;
};
const kind = (k: string) => {
  const found = screen.getAllByTestId('paint-kind').find((b) => b.getAttribute('data-kind') === k);
  if (!found) throw new Error(`no kind ${k}`);
  return found;
};

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
});

describe('the advanced entry', () => {
  it('keeps the painter and the cards behind one ghost entry under the levels; a beginner never meets them', () => {
    open(storeWith(runner));
    const entry = screen.getByTestId('advanced-open');
    expect(entry.textContent).toBe(PAINT_COPY.entry);
    expect(entry.getAttribute('aria-expanded')).toBe('false');
    expect(entry.closest('[data-section]')?.getAttribute('data-section')).toBe('levels');
    expect(screen.queryByTestId('painter')).toBeNull();
    expect(screen.queryByTestId('rule-cards')).toBeNull();
    fireEvent.click(entry);
    expect(screen.getByTestId('painter')).toBeTruthy();
    expect(screen.getByTestId('rule-cards')).toBeTruthy();
  });

  it('opens by itself on a draft that already has painted levels or cards', () => {
    open(storeWith(runner, { ...paintedSeed(runner), id: 'c-paint1' }));
    expect(screen.getByTestId('advanced-open').getAttribute('aria-expanded')).toBe('true');
  });

  it('flick: rule cards only', () => {
    open(storeWith(flick));
    const entry = screen.getByTestId('advanced-open');
    expect(entry.textContent).toBe(PAINT_COPY.entryCards);
    fireEvent.click(entry);
    expect(screen.queryByTestId('painter')).toBeNull();
    expect(screen.getByTestId('rule-cards')).toBeTruthy();
  });
});

describe('the painter', () => {
  it('places with a tap, selects a placed thing, changes and removes it, undoes and redoes, each change saved', () => {
    const store = storeWith(runner);
    open(store);
    fireEvent.click(screen.getByTestId('advanced-open'));
    expect(screen.getByTestId('paint-line').textContent).toBe(PAINT_COPY.built(1, 'Flat ground', 20));
    // Three obstacles and a coin arc, by taps.
    fireEvent.click(kind('crate'));
    fireEvent.click(spot(3));
    fireEvent.click(kind('tower'));
    fireEvent.click(spot(6));
    fireEvent.click(kind('gap'));
    fireEvent.click(spot(9.5));
    fireEvent.click(kind('coins'));
    fireEvent.click(spot(12));
    saved();
    expect(draftOf(store).levels[0]?.pieces).toEqual([
      { at: 3, kind: 'crate' },
      { at: 6, kind: 'tower' },
      { at: 9.5, kind: 'gap' },
      { at: 12, kind: 'coins' },
    ]);
    expect(spot(6).getAttribute('data-kind')).toBe('tower');
    expect(screen.getByTestId('paint-line').textContent).toBe(PAINT_COPY.painted(1, 20, 4));
    // A tap on a placed thing selects it: Remove, or make it the palette's thing.
    fireEvent.click(kind('row'));
    fireEvent.click(spot(6));
    expect(screen.getByTestId('paint-selected').textContent).toContain('Tower at 6 s.');
    fireEvent.click(screen.getByTestId('paint-change'));
    expect(spot(6).getAttribute('data-kind')).toBe('row');
    fireEvent.click(spot(3));
    fireEvent.click(screen.getByTestId('paint-remove'));
    expect(spot(3).getAttribute('data-kind')).toBeNull();
    saved();
    expect(draftOf(store).levels[0]?.pieces?.map((p) => `${p.at}:${p.kind}`)).toEqual(['6:row', '9.5:gap', '12:coins']);
    // Undo the removal and the change; redo the change.
    const undo = screen.getByTestId('paint-undo');
    const redo = screen.getByTestId('paint-redo');
    expect(redo.hasAttribute('disabled')).toBe(true);
    fireEvent.click(undo);
    expect(spot(3).getAttribute('data-kind')).toBe('crate');
    fireEvent.click(undo);
    expect(spot(6).getAttribute('data-kind')).toBe('tower');
    fireEvent.click(redo);
    expect(spot(6).getAttribute('data-kind')).toBe('row');
    saved();
    expect(draftOf(store).levels[0]?.pieces?.map((p) => `${p.at}:${p.kind}`)).toEqual(['3:crate', '6:row', '9.5:gap', '12:coins']);
    // Clearing builds the level for the creator again (undoable too).
    fireEvent.click(screen.getByTestId('paint-clear'));
    saved();
    expect(draftOf(store).levels[0]?.pieces).toBeUndefined();
    fireEvent.click(undo);
    saved();
    expect(draftOf(store).levels[0]?.pieces).toHaveLength(4);
  });

  it('offers the kinds the variants play: a bar only with duck, a wide gap only with double jump', () => {
    open(storeWith(runner));
    fireEvent.click(screen.getByTestId('advanced-open'));
    const kinds = () => screen.getAllByTestId('paint-kind').map((b) => b.getAttribute('data-kind'));
    expect(kinds()).toEqual(['crate', 'row', 'tower', 'gap', 'coins', 'shield', 'magnet', 'slow']);
    fireEvent.click(screen.getAllByRole('button').find((b) => b.getAttribute('data-choice') === 'duck') as HTMLElement);
    expect(kinds()).toContain('bar');
    expect(kinds()).not.toContain('wide-gap');
  });

  it('paints notes on the lanes of a tap game', () => {
    const store = storeWith(tapTiming, { params: { ...starterGame(tapTiming, { id: 'x', creator: 'a' }).params, lanes: 'two' } });
    open(store);
    fireEvent.click(screen.getByTestId('advanced-open'));
    expect(screen.getByTestId('paint-track').getAttribute('data-lanes')).toBe('2');
    fireEvent.click(spot(2.25, 1));
    saved();
    expect(draftOf(store).levels[0]?.pieces).toEqual([{ at: 2.25, kind: 'note', lane: 1 }]);
  });

  it('scrubs the preview: a placement watches from just before it, the slider from any second, and Play from here hands it to the thumb', () => {
    const store = storeWith(runner);
    open(store);
    fireEvent.click(screen.getByTestId('advanced-open'));
    fireEvent.click(kind('crate'));
    fireEvent.click(spot(8));
    expect(screen.getByTestId('paint-watch-value').textContent).toBe(`${8 - WATCH_LEAD} s`);
    fireEvent.change(screen.getByTestId('paint-watch'), { target: { value: '4.5' } });
    act(() => vi.advanceTimersByTime(SCRUB_DEBOUNCE_MS + 10));
    expect(screen.getByTestId('paint-watch-value').textContent).toBe('4.5 s');
    const play = screen.getByTestId('play-from-here');
    fireEvent.click(play);
    expect(play.getAttribute('aria-pressed')).toBe('true');
    expect(play.textContent).toBe(PAINT_COPY.stop);
    expect(screen.getByTestId('preview-note').getAttribute('data-state')).toBe('playing');
    expect(screen.getByTestId('preview-note').textContent).toContain('Playing from 4.5 s');
    fireEvent.click(play);
    expect(screen.getByTestId('preview-note').getAttribute('data-state')).toBe('live');
  });

  it('shows the calm warnings in the painter and counts them under Publish, never holding it', () => {
    open(storeWith(runner, { ...paintedSeed(runner), id: 'c-paint1' }));
    const warnings = screen.getByTestId('paint-warnings');
    expect(within(warnings).getAllByRole('listitem').map((li) => li.getAttribute('data-kind'))).toEqual(['needs', 'close']);
    expect(screen.getByTestId('advanced-note').textContent).toBe(ADVANCED_NOTE(2));
    expect(screen.getByTestId('publish').getAttribute('aria-disabled')).toBeNull();
    expect(spot(4.5).getAttribute('data-warn')).toBe('close');
  });
});

describe('the rule cards', () => {
  it('adds a card only once it is whole, says it in words, and removes it', () => {
    const store = storeWith(runner);
    open(store);
    fireEvent.click(screen.getByTestId('advanced-open'));
    const add = screen.getByTestId('add-rule');
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByTestId('rule-sentence').textContent).toBe(PAINT_COPY.unfinished);
    fireEvent.click(add);
    expect(screen.queryAllByTestId('rule-card')).toHaveLength(0);
    fireEvent.click(screen.getAllByTestId('rule-when').find((b) => b.getAttribute('data-when') === 'time') as HTMLElement);
    fireEvent.change(screen.getByTestId('rule-value'), { target: { value: '12' } });
    expect(add.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getAllByTestId('rule-effect').find((b) => b.getAttribute('data-effect') === 'sky') as HTMLElement);
    fireEvent.click(screen.getAllByTestId('rule-to').find((b) => b.getAttribute('data-to') === 'night') as HTMLElement);
    fireEvent.click(screen.getAllByTestId('rule-cooldown').find((b) => b.getAttribute('data-cooldown') === '20') as HTMLElement);
    expect(screen.getByTestId('rule-sentence').textContent).toBe('At 12 s: night, again every 20 s.');
    expect(add.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(add);
    saved();
    expect(draftOf(store).rules).toEqual([{ when: 'time', value: 12, effect: 'sky', to: 'night', cooldown: 20 }]);
    expect(screen.getAllByTestId('rule-card')).toHaveLength(1);
    // A level card: chips of the game's levels, no cooldown; a boss takes no value.
    fireEvent.click(screen.getAllByTestId('rule-when').find((b) => b.getAttribute('data-when') === 'level') as HTMLElement);
    expect(screen.queryAllByTestId('rule-cooldown')).toHaveLength(0);
    expect(screen.getAllByTestId('rule-level').map((b) => b.getAttribute('data-level'))).toEqual(['1']);
    fireEvent.click(screen.getAllByTestId('rule-effect').find((b) => b.getAttribute('data-effect') === 'boss') as HTMLElement);
    expect(screen.queryAllByTestId('rule-to')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('add-rule'));
    saved();
    expect(draftOf(store).rules?.[1]).toEqual({ when: 'level', value: 1, effect: 'boss' });
    fireEvent.click(screen.getAllByTestId('remove-rule')[0] as HTMLElement);
    fireEvent.click(screen.getAllByTestId('remove-rule')[0] as HTMLElement);
    saved();
    expect(draftOf(store).rules).toBeUndefined();
  });

  it('offers only the template’s own triggers and effects', () => {
    open(storeWith(tapTiming));
    fireEvent.click(screen.getByTestId('advanced-open'));
    expect(screen.getAllByTestId('rule-when').map((b) => b.getAttribute('data-when'))).toEqual(['time', 'score', 'level']);
    expect(screen.getAllByTestId('rule-effect').map((b) => b.getAttribute('data-effect'))).toEqual(['speed', 'sky', 'sounds', 'boss']);
  });
});
