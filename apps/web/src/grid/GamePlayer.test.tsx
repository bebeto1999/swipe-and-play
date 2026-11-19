import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createReactionsStore } from '../social/reactions';
import { ImmersiveContext } from '../shell/immersive';
import { testTracker } from '../test/events';
import { GamePlayer } from './GamePlayer';

// v1.1 step 1: a game opened over a list owns the screen like a feed card: no bar, the way back a
// translucent overlay icon at the card's top left, and the shell told to drop its top bar meanwhile.

const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json' };

describe('GamePlayer (v1.1 step 1)', () => {
  it('has no bar: its Back is one overlay icon over the card, named by its label', () => {
    const onBack = vi.fn();
    render(<GamePlayer entry={ENTRY} backLabel="Back to Saved" onBack={onBack} testId="saved-player" events={testTracker()} reactions={createReactionsStore({ storage: null, owner: () => 'guest-under-test' })} gamesOrigin="http://games.test" />);
    const player = screen.getByTestId('saved-player');
    expect(player.querySelector('.grid-player__bar'), 'the 56px bar went').toBeNull();
    const overlay = within(player).getByTestId('player-overlay');
    expect(overlay.classList.contains('overlay-icons--start')).toBe(true);
    expect(overlay.compareDocumentPosition(within(player).getByTestId('game-card')) & Node.DOCUMENT_POSITION_FOLLOWING, 'first in the Tab order').toBeTruthy();
    const back = within(overlay).getByRole('button', { name: 'Back to Saved' });
    expect(overlay.hasAttribute('data-faded'), 'shown in preview').toBe(false);
    act(() => back.click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('tells the shell it owns the screen while it is mounted (the top bar steps aside)', () => {
    const report = vi.fn();
    const view = render(
      <ImmersiveContext.Provider value={report}>
        <GamePlayer entry={ENTRY} backLabel="Back to the grid" onBack={() => undefined} events={testTracker()} reactions={createReactionsStore({ storage: null, owner: () => 'guest-under-test' })} gamesOrigin="http://games.test" />
      </ImmersiveContext.Provider>,
    );
    expect(report.mock.calls).toEqual([[true]]);
    view.unmount();
    expect(report.mock.calls).toEqual([[true], [false]]);
  });
});
