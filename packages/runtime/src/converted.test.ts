import { describe, expect, it } from 'vitest';
import type { Card } from '@sap/deck';
import { deck, run, started, tap } from './test/decks';

/**
 * v2.0 step 13 (`e2conv0`): the two seams the converter needs. An Ask card with `pass: 0` plays every question and is
 * won at its end whatever the answers (a v1 quiz ends with its score; its lives still lose it). A `distance` count ADDS
 * the metres the hero goes, on from what it had when the card began and on top of what a touch rule adds (a converted
 * runner's score: its metres plus 5 a coin, across the cards its levels are joined into).
 */
describe('the converter’s seams', () => {
  const quiz = (lives: number) =>
    deck({
      counts: [{ id: 'score', label: 'Score', start: 0, role: 'score' }, ...(lives ? [{ id: 'lives', label: 'Lives', start: lives, role: 'lives' as const }] : [])],
      card: { id: 'quiz', kind: 'ask', style: 'tap', pass: 0, put: [], questions: [{ text: 'One?', answers: ['a', 'b'], right: 1 }, { text: 'Two?', answers: ['a', 'b'], right: 0 }, { text: 'Three?', answers: ['a', 'b'], right: 1 }] } as never,
    });
  const answer = (sim: ReturnType<typeof started>, i: number) => {
    const b = sim.snapshot().ask?.answers[i]?.box;
    if (!b) throw new Error('no pill');
    run(sim, 1, { [sim.tick + 1]: tap(b.x + b.w / 2, b.y + b.h / 2) });
    run(sim, 60 * 1.5);
  };

  it('pass 0: every question is played, a right answer scores, the card is won at its end with wrong answers too', () => {
    const sim = started(quiz(0));
    answer(sim, 1);
    expect(sim.state).toBe('playing');
    answer(sim, 1);
    answer(sim, 0);
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(true);
    expect(sim.score).toBe(1);
  });

  it('pass 0 with lives: the lives still end it', () => {
    const sim = started(quiz(1));
    answer(sim, 0);
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(false);
  });

  it('a distance count adds the metres on top of a touch’s points, and goes on from card to card', () => {
    const run2 = (id: string): Card => ({ id, kind: 'run', scroll: 'right', screens: 2, put: [{ of: 'hero', x: 60, y: 560 }, { of: 'ground', x: 0, y: 600 }, { of: 'coin', x: 200, y: 560 }], goal: { kind: 'survive', seconds: 5 } }) as Card;
    const d = deck({
      hero: { look: { art: 'pack:hero', size: 'small' }, touch: [{ with: 'coin', then: { do: 'count', count: 'score', by: 5 }, other: 'vanishes' }], counts: ['score'] },
      things: [{ id: 'coin', name: 'Coin', look: { art: 'pack:prop-1', size: 'tiny' }, body: { is: 'ghost' } }],
      counts: [{ id: 'score', label: 'Score', start: 0, role: 'distance' }],
      dials: { speed: 'hectic' },
      cards: [run2('one'), run2('two')],
    });
    const sim = started(d);
    run(sim, 60 * 5 - 2);
    const first = sim.score;
    // About 5 s at the hectic pace (13 metres a second and a little) plus the coin's 5.
    expect(first).toBeGreaterThanOrEqual(5 + 60);
    expect(first).toBeLessThanOrEqual(5 + 72);
    run(sim, 4);
    expect(sim.card.id).toBe('two');
    run(sim, 60 * 2);
    // On from where it was: never set back to the new card's few metres.
    expect(sim.score).toBeGreaterThan(first + 5 + 20);
  });
});
