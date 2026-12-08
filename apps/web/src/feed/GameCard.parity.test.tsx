import { render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createPerf } from '../perf/perf';
import { createHistoryStore } from '../profile/history';
import { resetAppRecords, seededRecords, type RecordSource } from '../records/source';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore } from '../social/reactions';
import { testTracker } from '../test/events';
import { SEED_OVERS } from './Feed';
import { GameCard, figureOf, type GameCardProps } from './GameCard';

// The canvas parity step (docs/engine-v2/canvas/PARITY.md): the seeds that draw A2's and A4's conditional parts (a best score
// that stands with its rung and holder, a best score beaten; A4's remix line went with Studio) and the end state's one even dim,
// on the card itself. (Global best scores, 2026-12-08: the words say "best score", never "record".)

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: ['quick-reflex'], length: 'short', url: '/catalog/dune-dash.json' };

function mount(props: Partial<GameCardProps> & { records: RecordSource | null }) {
  const t = 1_763_600_000_000;
  render(
    <GameCard
      entry={ENTRY}
      gamesOrigin={GAMES}
      previewEnv={{ reducedMotion: false, saveData: false }}
      perf={createPerf({ now: () => t, timeline: null, timers: { set: () => 0, clear: () => {} } })}
      events={testTracker({ now: () => t })}
      history={createHistoryStore({ storage: null, owner: () => 'guest-1', now: () => t })}
      challenges={createChallengesStore({ storage: null, owner: () => 'guest-1', now: () => t })}
      reactions={createReactionsStore({ storage: null, owner: () => 'guest-1' })}
      share={{ writeText: async () => undefined }}
      social={null}
      tutorial={null}
      {...props}
    />,
  );
  return screen.getByTestId('game-card');
}

beforeEach(() => resetAppRecords());

describe('GameCard: the canvas parity seeds (A2, A4)', () => {
  it('A2, the record stands: Game over with New best, the figure, the next rung, the record that stands and its holder’s tag, one dim', async () => {
    const card = mount({ records: seededRecords('seed'), seedOver: SEED_OVERS.record });
    expect(card.getAttribute('data-phase')).toBe('over');
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(card).getByTestId('new-best').textContent).toBe('New best');
    expect(card.querySelector('.card__figure')?.textContent).toBe('38');
    await waitFor(() => expect(within(card).getByTestId('record-result').getAttribute('data-outcome')).toBe('stands'));
    const lines = [...card.querySelectorAll('.card__record-line')].map((p) => p.textContent);
    expect(lines).toEqual(['Next rung: top 10 at 980.', '@sam’s 1,300 still stands.']);
    expect(within(card).getByTestId('result-record-tag-button').textContent).toBe('Best · @sam · 1,300');
    expect(within(card).queryByTestId('continue-offer'), 'the drawn state offers no Continue').toBeNull();
    // DEFECT 2: one dim, the card's own, over the whole screen.
    expect(card.querySelectorAll('[data-testid="over-dim"]')).toHaveLength(1);
  });

  it('A2, the best score falls: You did it! in the win green with New best score, the figure grouped, You beat …, Best · you · 1,340', async () => {
    const card = mount({ records: seededRecords('beaten'), seedOver: SEED_OVERS.beaten });
    await waitFor(() => expect(within(card).getByTestId('result-title').textContent).toBe('You did it!'));
    expect(within(card).getByTestId('result-title').getAttribute('data-win')).toBe('true');
    expect(within(card).getByTestId('new-record').textContent).toBe('New best score');
    expect(within(card).queryByTestId('new-best')).toBeNull();
    expect(card.querySelector('.card__figure')?.textContent).toBe('1,340');
    await waitFor(() => expect(within(card).getByTestId('result-record-tag').textContent).toBe('Best · you · 1,340'));
    expect(card.querySelector('.card__record-line')?.textContent).toBe('You beat @sam’s 1,300.');
  });

  it('a game with no record: Game over and the figure, no record lines', () => {
    const card = mount({ records: null, seedOver: SEED_OVERS.seed });
    expect(within(card).getByTestId('result-title').textContent).toBe('Game over');
    expect(within(card).queryByTestId('record-result')).toBeNull();
  });

  it('the figure is grouped as the record’s words write a score; a fraction stays', () => {
    expect(figureOf(1340)).toBe('1,340');
    expect(figureOf(42)).toBe('42');
    expect(figureOf(12.5)).toBe('12.5');
  });
});
