import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { liftPerf } from '../events/fromPerf';
import { createPerf } from '../perf/perf';
import { createReactionsStore, type ReactionsStore } from '../social/reactions';
import { labels, named, testTracker } from '../test/events';
import { BACK_TO_FEED, BACK_TO_SAVED, SAVED_EMPTY, SAVED_FILTERS, SAVED_GAME_STATE, SAVED_TITLE, Saved, savedGames, savedLine, savedWanted } from './Saved';

// The Saved screen (step 29) in jsdom: a list of the device's saves (and likes), newest first, as the
// grid's tiles; a tile opens the game in the grid's player (the same card and GameHost). The open
// game's frame is spoken for with MessageEvents whose `source` is its window (the Grid.test pattern).

const GAMES = 'http://games.test';
const CATALOG: CatalogEntry[] = ['tap-timing', 'runner', 'flick', 'tap-timing'].map((template, i) => ({
  id: `game-${i + 1}`,
  template,
  title: `Game ${i + 1}`,
  creator: `Maker ${i + 1}`,
  tags: [],
  length: 'short',
  url: `/catalog/game-${i + 1}.json`, build: `/builds/game-${i + 1}/`,
  preview: { poster: `/catalog/assets/game-${i + 1}/poster.svg` },
}));

function seeded(saves: string[] = [], likes: string[] = []): ReactionsStore {
  let t = 1_000;
  const store = createReactionsStore({ storage: null, owner: () => 'guest-1', now: () => (t += 1) });
  for (const id of saves) store.set('save', id, true);
  for (const id of likes) store.set('like', id, true);
  return store;
}

function mount(reactions: ReactionsStore, props: { games?: CatalogEntry[] } = {}) {
  let t = Date.now();
  const perf = createPerf({ now: () => t, timeline: null });
  const events = testTracker({ now: () => t });
  liftPerf(perf, events);
  const onBack = vi.fn();
  const utils = render(<Saved games={props.games ?? CATALOG} backLabel={BACK_TO_FEED} onBack={onBack} reactions={reactions} events={events} perf={perf} gamesOrigin={GAMES} />);
  const tiles = () => within(screen.getByTestId('saved')).queryAllByTestId('tile');
  const shown = () => tiles().map((tile) => tile.closest('li')?.dataset.game);
  const chip = (name: string) => within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name });
  const player = () => screen.queryByTestId('saved-player');
  return { ...utils, events, perf, onBack, tiles, shown, chip, player, tick: (ms: number) => void (t += ms) };
}

function gameIn() {
  const win = document.querySelector('iframe')?.contentWindow;
  if (!win) throw new Error('no game frame');
  const posted: unknown[] = [];
  vi.spyOn(win, 'postMessage').mockImplementation(((message: unknown) => void posted.push(message)) as typeof win.postMessage);
  const say = (data: unknown) => act(() => void window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: win })));
  return { posted, say, ready: () => say({ type: 'sap:ready', needsVerticalInput: false }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

describe('Saved (step 29): the list', () => {
  it('lists the saved games newest first as the grid’s tiles: poster, title, creator, a link to the game; no game frame', () => {
    const { shown, tiles } = mount(seeded(['game-2', 'game-4', 'game-1']));
    const saved = screen.getByTestId('saved');
    expect(within(saved).getByRole('heading', { level: 2, name: SAVED_TITLE })).toBeDefined();
    expect(shown()).toEqual(['game-1', 'game-4', 'game-2']);
    expect(within(saved).getByRole('list', { name: 'Saved games' })).toBeDefined();
    expect(screen.getByTestId('saved-line').textContent).toBe('3 games you saved, newest first.');
    const first = tiles()[0] as HTMLAnchorElement;
    expect(first.getAttribute('href')).toBe('/?g=game-1');
    expect(first.textContent).toBe('Game 1by Maker 1');
    expect(first.querySelector('img')?.getAttribute('src')).toBe(new URL('/catalog/assets/game-1/poster.svg', window.location.href).toString());
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('button', { name: BACK_TO_FEED })).toBeDefined();
  });

  it('the Liked chip shows the liked games; the chips are a pressed pair, Saved first and focused', () => {
    const { shown, chip } = mount(seeded(['game-1'], ['game-3', 'game-2']));
    expect(SAVED_FILTERS.map((f) => f.label)).toEqual(['Saved', 'Liked']);
    expect(chip('Saved').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Liked').getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(chip('Saved'));
    act(() => chip('Liked').click());
    expect(chip('Liked').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Saved').getAttribute('aria-pressed')).toBe('false');
    expect(shown()).toEqual(['game-2', 'game-3']);
    expect(screen.getByRole('list', { name: 'Liked games' })).toBeDefined();
    expect(screen.getByTestId('saved-line').textContent).toBe('2 games you liked, newest first.');
    act(() => chip('Saved').click());
    expect(shown()).toEqual(['game-1']);
    expect(screen.getByTestId('saved-line').textContent).toBe('One game you saved.');
  });

  it('an empty list says how to fill it, without a button that pushes; each chip its own', () => {
    const { chip } = mount(seeded([], ['game-1']));
    const empty = screen.getByTestId('saved-empty');
    expect(within(empty).getByRole('heading', { level: 3 }).textContent).toBe(SAVED_EMPTY.save.title);
    expect(empty.textContent).toContain('Tap Save on a game’s card');
    expect(within(empty).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Saved games' })).toBeNull();
    act(() => chip('Liked').click());
    expect(screen.queryByTestId('saved-empty')).toBeNull();
    const none = mount(seeded());
    act(() => within(none.container).getByRole('button', { name: 'Liked' }).click());
    expect(within(none.container).getByTestId('saved-empty').textContent).toContain(SAVED_EMPTY.like.title);
  });

  it('follows the store: a game saved or un-saved elsewhere appears or goes; a game no longer in the catalog is left out', () => {
    const reactions = seeded(['game-1', 'gone-game']);
    const { shown } = mount(reactions);
    expect(shown()).toEqual(['game-1']);
    act(() => void reactions.set('save', 'game-3', true));
    expect(shown()).toEqual(['game-3', 'game-1']);
    act(() => void reactions.set('save', 'game-1', false));
    expect(shown()).toEqual(['game-3']);
    expect(savedGames([{ game: 'x', at: 1 }], CATALOG)).toEqual([]);
  });

  it('Back to the feed leaves the screen', () => {
    const { onBack } = mount(seeded());
    act(() => screen.getByRole('button', { name: BACK_TO_FEED }).click());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('loads the catalog itself when the app has none yet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ games: CATALOG }), { status: 200 })));
    render(<Saved backLabel={BACK_TO_FEED} onBack={() => {}} reactions={seeded(['game-2'])} events={testTracker()} gamesOrigin={GAMES} />);
    expect(screen.getByText('Finding your games')).toBeDefined();
    await waitFor(() => expect(within(screen.getByTestId('saved')).getAllByTestId('tile')).toHaveLength(1));
  });

  it('the helpers: savedWanted, savedLine', () => {
    expect(savedWanted('?saved=1')).toBe(true);
    expect(savedWanted('?g=a&saved=1')).toBe(true);
    expect(savedWanted('?saved=0')).toBe(false);
    expect(savedLine('like', 1)).toBe('One game you liked.');
  });
});

describe('Saved (step 29): playing a saved game', () => {
  it('a tap opens it in the same card and GameHost (one frame, Play focused), over the list kept behind, as a history entry', () => {
    const { tiles, player } = mount(seeded(['game-3', 'game-1']));
    const before = window.history.length;
    act(() => (tiles()[1] as HTMLElement).click()); // game-3, the older save
    const open = player();
    expect(open?.getAttribute('aria-label')).toBe('Game 3');
    const card = within(open!).getByTestId('game-card');
    expect(card.classList.contains('card--standalone')).toBe(true);
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe(`${GAMES}/builds/game-3/`);
    expect(document.activeElement).toBe(within(card).getByRole('button', { name: 'Play' }));
    expect(within(card).getByRole('button', { name: 'Save', pressed: true }), 'the same rail, showing the save').toBeDefined();
    expect(screen.getByTestId('saved-home').dataset.open).toBe('true');
    expect(screen.getByTestId('saved').closest('.saved__screen')?.hasAttribute('inert')).toBe(true);
    expect(window.history.length).toBe(before + 1);
    expect((window.history.state as Record<string, unknown>)[SAVED_GAME_STATE]).toBe('game-3');
  });

  it('Play, then Back to Saved: the run closes as back, the list returns with focus on the tile, one frame at most', async () => {
    const { tiles, player, events, tick } = mount(seeded(['game-2']));
    act(() => (tiles()[0] as HTMLElement).click());
    const game = gameIn();
    game.ready();
    act(() => within(player()!).getByRole('button', { name: 'Play' }).click());
    expect(game.posted.at(-1)).toEqual({ type: 'sap:mode', mode: 'play' });
    game.say({ type: 'sap:event', name: 'first-frame', data: { mode: 'play' } }); // drawn: the play clock runs
    tick(2000);
    act(() => within(player()!).getByRole('button', { name: BACK_TO_SAVED }).click());
    expect(player()).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
    expect(document.activeElement).toBe(tiles()[0]);
    expect(labels(events.recent()).filter((l) => /^play-/.test(l))).toEqual(['play-start:game-2', 'play-exit:game-2']);
    expect(named(events.recent(), 'play-exit')[0]?.data.reason).toBe('back');
    expect(named(events.recent(), 'play-start')[0]?.template, 'the template from the catalog').toBe('runner');
    await waitFor(() => expect((window.history.state as Record<string, unknown> | null)?.[SAVED_GAME_STATE]).toBeUndefined());
  });

  it('un-saving the open game keeps it open; Back shows the list without it', async () => {
    const { tiles, player, shown } = mount(seeded(['game-1', 'game-2']));
    act(() => (tiles()[0] as HTMLElement).click()); // game-2
    act(() => within(player()!).getByRole('button', { name: 'Save' }).click());
    expect(player()?.getAttribute('aria-label')).toBe('Game 2');
    expect(within(player()!).getByRole('button', { name: 'Save', pressed: false })).toBeDefined();
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(player()).toBeNull();
    expect(shown()).toEqual(['game-1']);
  });

  it('the browser’s Back closes the open game', async () => {
    const { tiles, player } = mount(seeded(['game-1']));
    act(() => (tiles()[0] as HTMLElement).click());
    expect(player()).not.toBeNull();
    act(() => window.history.back());
    await waitFor(() => expect(player()).toBeNull());
  });
});
