// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { validateDeckForPlay, type Deck } from '@sap/deck';
import { ProgressSheet } from './GameSheets';
import { PROGRESS_COPY, progressLines, progressRows, unlockThings, unlockWhens } from './progress';
import { STARTERS, deckFromStarter } from './starters';
import { tryEdit } from './tray';

const starter = (name: string): Deck => {
  const s = STARTERS.find((x) => x.name === name);
  if (!s) throw new Error(name);
  return deckFromStarter(s, 's-test', 'me');
};
const apply = (deck: Deck, row: string, key: string): Deck => {
  const c = progressRows(deck).find((r) => r.key === row)?.choices.find((x) => x.key === key);
  if (!c) throw new Error(`${row}/${key}`);
  const r = tryEdit(deck, c.apply);
  if (!r.ok) throw new Error(r.message);
  return r.deck;
};

describe("Studio's Progress sheet (v2.0 step 21)", () => {
  it('a starter keeps nothing; Best run, Levels and a daily game turn on as one edit each and read in plain words', () => {
    const frog = starter('mixed-frog');
    expect(progressLines(frog)).toEqual([PROGRESS_COPY.nothing]);
    const rows = progressRows(frog);
    expect(rows.map((r) => r.key)).toEqual(['best', 'levels', 'daily']);
    expect(rows[0]?.choices.map((c) => c.label)).toEqual(['Off', 'Homework eaten', 'Right answers']);
    let deck = apply(frog, 'best', 'homework');
    deck = apply(deck, 'levels', 'on');
    deck = apply(deck, 'daily', 'on');
    expect(validateDeckForPlay(deck).ok).toBe(true);
    expect(progressLines(deck)).toEqual(['Keeps your best homework eaten of the day.', 'Every card is a level (4 in all), and you go on from the one you reached.', 'A new game every day, the same for everyone.']);
    expect(progressRows(deck).every((r) => r.choices.filter((c) => c.chosen).length === 1)).toBe(true);
  });

  it('a one-card game has no levels to make; unlocks wait for Best run or Levels', () => {
    const run = starter('run-hop');
    expect(progressRows(run).find((r) => r.key === 'levels')?.line).toBe(PROGRESS_COPY.levelsOne);
    expect(unlockWhens(run, 'coin').map((c) => c.key)).toEqual(['start']);
    const best = apply(run, 'best', 'coins');
    expect(unlockWhens(best, 'coin').map((c) => c.label)).toEqual(['From the start', 'Best 5', 'Best 10', 'Best 25', 'Best 50', 'Best 100', 'Best 250']);
    // The frog plays the card: never a thing that waits.
    expect(unlockThings(best).map((t) => t.id)).not.toContain('frog');
    const pick = unlockWhens(best, 'block').find((c) => c.key === 'best-10');
    const next = pick && tryEdit(best, pick.apply);
    expect(next?.ok && next.deck.progress).toEqual({ best: 'coins', unlocks: [{ thing: 'block', best: 10 }] });
    expect(next?.ok && progressLines(next.deck).at(-1)).toBe('The block comes when your best run reaches 10 coins.');
  });

  it('the sheet: a pill is one pick; a thing chip opens when it comes', () => {
    const deck = apply(starter('mixed-frog'), 'levels', 'on');
    const onPick = vi.fn();
    render(<ProgressSheet deck={deck} refused={null} onPick={onPick} onClose={() => undefined} />);
    expect(screen.getByTestId('progress-sheet')).toBeTruthy();
    fireEvent.click(screen.getAllByTestId('progress-pill').find((b) => b.getAttribute('data-key') === 'homework') as HTMLElement);
    expect(onPick).toHaveBeenCalledTimes(1);
    const thing = screen.getAllByTestId('progress-thing')[0] as HTMLElement;
    fireEvent.click(thing);
    const whens = screen.getAllByTestId('progress-when-pill').map((b) => b.textContent);
    expect(whens).toEqual(['From the start', 'Level 2', 'Level 3', 'Level 4']);
    expect(screen.getByTestId('progress-reads').textContent).toContain('Every card is a level (4 in all)');
  });
});
