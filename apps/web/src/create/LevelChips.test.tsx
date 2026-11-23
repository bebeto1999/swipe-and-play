import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runner, starterGame, type Game } from '@sap/templates';
import { LONG_PRESS_MS, LevelChips } from './LevelChips';

// v1.2 step 5 (`credit0`): the level chips' drag in jsdom. There is no layout, so each chip reports a box by its
// index (100 px apart, 80 px wide); the finger is pointer events on a chip's main button.

function draft(): Game {
  const game = starterGame(runner, { id: 'chips', creator: 'a guest' });
  game.levels = [
    { pattern: 'flat', seed: 1, pieces: [{ at: 2, kind: 'crate' }] },
    { pattern: 'hills', seed: 2 },
    { pattern: 'gaps', seed: 3 },
  ];
  game.rules = [{ when: 'level', value: 1, effect: 'boss' }];
  return game;
}

function mount(game = draft()) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const index = Number((this as HTMLElement).dataset?.index ?? -1);
    const left = index >= 0 ? index * 100 : 0;
    return { left, right: left + 80, width: index >= 0 ? 80 : 400, top: 0, bottom: 44, height: 44, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
  });
  const changes: Game[] = [];
  const selected: number[] = [];
  let current = game;
  const view = render(<LevelChips manifest={runner} draft={current} selected={0} onSelect={(i) => selected.push(i)} onChange={(next) => changes.push((current = next))} />);
  const main = (i: number) => within(screen.getAllByTestId('level-chip')[i] as HTMLElement).getByTestId('level-chip-main');
  return { view, changes, selected, main };
}

const finger = (el: Element, type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number, y = 20) => fireEvent[type](el, { pointerId: 7, pointerType: 'touch', button: 0, clientX: x, clientY: y });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('level chips (v1.2 step 5)', () => {
  it('a long press lifts a chip, a sideways drag puts it where the finger is, letting go moves the level and its card', () => {
    vi.useFakeTimers();
    const { changes, selected, main } = mount();
    const first = main(0);
    finger(first, 'pointerDown', 40);
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS + 10);
    });
    expect(screen.getAllByTestId('level-chip')[0]?.getAttribute('data-lifted')).toBe('true');
    finger(first, 'pointerMove', 160);
    finger(first, 'pointerMove', 260);
    // While lifted, the chip shows at its landing place (CSS order), the DOM untouched.
    expect((screen.getAllByTestId('level-chip')[0] as HTMLElement).style.order).toBe('2');
    finger(first, 'pointerUp', 260);
    fireEvent.click(first);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.levels.map((l) => l.pattern)).toEqual(['hills', 'gaps', 'flat']);
    expect(changes[0]?.levels[2]?.pieces).toEqual([{ at: 2, kind: 'crate' }]);
    expect(changes[0]?.rules).toEqual([{ when: 'level', value: 3, effect: 'boss' }]);
    // The click after the drag is swallowed; the moved level is the one shown.
    expect(selected).toEqual([2]);
  });

  it('a vertical move before the long press is the page’s: nothing lifts, nothing moves', () => {
    vi.useFakeTimers();
    const { changes, main } = mount();
    finger(main(1), 'pointerDown', 140, 20);
    finger(main(1), 'pointerMove', 141, 60);
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS + 10);
    });
    expect(screen.getAllByTestId('level-chip').some((li) => li.getAttribute('data-lifted'))).toBe(false);
    finger(main(1), 'pointerUp', 141, 60);
    expect(changes).toHaveLength(0);
  });

  it('a sideways move before the long press scrolls the row instead (the chips leave the browser no sideways pan)', () => {
    vi.useFakeTimers();
    const { changes, main } = mount();
    const row = screen.getByRole('list');
    row.scrollLeft = 100;
    finger(main(1), 'pointerDown', 140);
    finger(main(1), 'pointerMove', 110);
    finger(main(1), 'pointerMove', 80);
    expect(row.scrollLeft).toBeGreaterThan(100);
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS + 10);
    });
    expect(screen.getAllByTestId('level-chip').some((li) => li.getAttribute('data-lifted'))).toBe(false);
    finger(main(1), 'pointerUp', 80);
    expect(changes).toHaveLength(0);
  });

  it('a tap shows the level; the menu moves it earlier or later for the keyboard; Escape closes the menu', () => {
    const { changes, selected, main } = mount();
    fireEvent.click(main(2));
    expect(selected).toEqual([2]);
    fireEvent.click(screen.getAllByTestId('level-chip-menu')[1] as HTMLElement);
    expect(screen.getAllByTestId('level-chip-menu')[1]?.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByTestId('level-move-later'));
    expect(changes.at(-1)?.levels.map((l) => l.pattern)).toEqual(['flat', 'gaps', 'hills']);
    expect(selected.at(-1)).toBe(2);
    fireEvent.click(screen.getAllByTestId('level-chip-menu')[0] as HTMLElement);
    expect((screen.getByTestId('level-move-earlier') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByTestId('level-menu'), { key: 'Escape' });
    expect(screen.queryByTestId('level-menu')).toBeNull();
  });

  it('every chip and its menu have a name that says the level', () => {
    mount();
    expect(screen.getAllByTestId('level-chip-main').map((b) => b.getAttribute('aria-label'))).toEqual(['Level 1: Flat ground', 'Level 2: Hills', 'Level 3: Gaps']);
    expect(screen.getAllByTestId('level-chip-menu').map((b) => b.getAttribute('aria-label'))).toEqual(['More for level 1', 'More for level 2', 'More for level 3']);
  });
});
