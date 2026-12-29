import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { PAUSE_LABEL } from '../feed/GameCard';
import { liftPerf } from '../events/fromPerf';
import { createPerf } from '../perf/perf';
import { createReactionsStore } from '../social/reactions';
import { ImmersiveContext } from '../shell/immersive';
import { named, testTracker } from '../test/events';
import { GamePlayer } from './GamePlayer';

// v1.1 step 1: a game opened over a list owns the screen like a feed card: no bar, the way back a
// translucent round at the card's top left, and the shell told to drop its top bar meanwhile. v1.1 step 2:
// mid-run (no feed swipe here, no back button on an iPhone) a faint pause corner at the top right stops
// the run in place: the Paused sticker, the Back again.

const GAMES = 'http://games.test';
const ENTRY: CatalogEntry = { id: 'dune-dash', template: 'runner', title: 'Dune Dash', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/dune-dash.json', build: '/builds/dune-dash/' };
const reactions = () => createReactionsStore({ storage: null, owner: () => 'guest-under-test' });

/** Speaks for the card's frame (the GameCard.test pattern). */
function gameIn() {
  const win = document.querySelector('iframe')?.contentWindow;
  if (!win) throw new Error('no game frame');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  return { posted, say, ready: (needsVerticalInput = false) => say({ type: 'sap:ready', needsVerticalInput }) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GamePlayer (v1.1 step 1)', () => {
  it('has no bar: its Back is one translucent round over the card, named by its label', () => {
    const onBack = vi.fn();
    render(<GamePlayer entry={ENTRY} backLabel="Back to Saved" onBack={onBack} testId="saved-player" events={testTracker()} reactions={reactions()} gamesOrigin={GAMES} />);
    const player = screen.getByTestId('saved-player');
    expect(player.querySelector('.grid-player__bar'), 'the 56px bar went').toBeNull();
    const corner = within(player).getByTestId('player-corner');
    expect(corner.compareDocumentPosition(within(player).getByTestId('game-card')) & Node.DOCUMENT_POSITION_FOLLOWING, 'first in the Tab order').toBeTruthy();
    const back = within(corner).getByRole('button', { name: 'Back to Saved' });
    expect(back.classList.contains('corner-icon')).toBe(true);
    expect(corner.hasAttribute('data-hidden'), 'shown in preview').toBe(false);
    act(() => back.click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('tells the shell it owns the screen while it is mounted (the top bar steps aside)', () => {
    const report = vi.fn();
    const view = render(
      <ImmersiveContext.Provider value={report}>
        <GamePlayer entry={ENTRY} backLabel="Back to the grid" onBack={() => undefined} events={testTracker()} reactions={reactions()} gamesOrigin={GAMES} />
      </ImmersiveContext.Provider>,
    );
    expect(report.mock.calls).toEqual([[true]]);
    view.unmount();
    expect(report.mock.calls).toEqual([[true], [false]]);
  });
});

describe('GamePlayer (v1.1 step 2): the way out mid-run', () => {
  it('in play the Back fades and a faint pause corner shows at the top right; a tap stops the run in place (the Paused sticker, the Back again), logged as a handle stop when it is left', () => {
    const perf = createPerf({ timeline: null });
    const events = testTracker();
    liftPerf(perf, events);
    const onBack = vi.fn();
    const view = render(<GamePlayer entry={ENTRY} backLabel="Back to the grid" onBack={onBack} perf={perf} events={events} reactions={reactions()} gamesOrigin={GAMES} />);
    const game = gameIn();
    game.ready();
    const player = screen.getByTestId('grid-player');
    expect(within(player).queryByTestId('pause-corner'), 'not before the run').toBeNull();
    act(() => within(player).getByRole('button', { name: 'Play' }).click());
    expect(game.posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    game.say({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } });
    const card = within(player).getByTestId('game-card');
    expect(card.getAttribute('data-phase')).toBe('playing');
    expect(within(player).getByTestId('player-corner').getAttribute('data-hidden'), 'the Back fades in play').toBe('true');
    const pause = within(player).getByRole('button', { name: PAUSE_LABEL });
    expect(pause.getAttribute('data-testid')).toBe('pause-corner');
    expect(pause.classList.contains('card__pause')).toBe(true);
    // Not a swipe and not the game's: a button of the card's own, outside the frame.
    expect(pause.closest('.card__screen')).toBeNull();
    act(() => pause.click());
    expect(game.posted.at(-1)).toEqual({ type: 'sap:pause' });
    expect(card.getAttribute('data-phase')).toBe('paused');
    expect(within(card).getByTestId('paused')).toBeDefined();
    expect(within(player).queryByTestId('pause-corner'), 'gone with the run stopped').toBeNull();
    expect(within(player).getByTestId('player-corner').hasAttribute('data-hidden'), 'the Back is there again').toBe(false);
    expect(onBack).not.toHaveBeenCalled();
    // Leaving from the Paused sticker closes the run as the stop it was.
    view.unmount();
    expect(named(events.recent(), 'play-exit')[0]?.data.reason).toBe('handle');
  });

  it('a game in handle mode gets the pause corner too, and no Skip button (an opened game has no next card; one way out, not two)', () => {
    render(<GamePlayer entry={{ ...ENTRY, handleMode: true }} backLabel="Back to the grid" onBack={() => undefined} events={testTracker()} reactions={reactions()} gamesOrigin={GAMES} />);
    const game = gameIn();
    game.ready(true);
    act(() => screen.getByRole('button', { name: 'Play' }).click());
    expect(screen.queryByTestId('handle')).toBeNull();
    expect(screen.getByTestId('pause-corner')).toBeDefined();
  });
});
