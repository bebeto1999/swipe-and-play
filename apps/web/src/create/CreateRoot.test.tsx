import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flick, runner, starterGame } from '@sap/templates';
import type { CatalogV2Deck } from '@sap/shared/catalog-v2';
import type { CatalogEntry } from '../catalog/catalog';
import { createReactionsStore } from '../social/reactions';
import { memoryKeyValue } from '../test/supabase';
import { statsRow } from '../test/stats';
import { CreateRoot, type CreateRootProps } from './CreateRoot';
import { createCreationsStore, type GameJson } from './creations';
import { createRpcStatsSource, type StatsSource } from './gameStats';
import { RemixContext, type RemixActions } from './remixStart';
import { LOOP_STARTERS, ROOT_COPY, type StudioGameRow } from './rootGames';

const NOW = 1_700_000_100_000;

function liteStore(games: Array<{ id: string; title: string; live?: boolean }> = []) {
  let clock = 1_700_000_000_000;
  const store = createCreationsStore({ storage: memoryKeyValue(), owner: () => 'guest-1', now: () => (clock += 1000) });
  for (const g of games) {
    const draft = starterGame(g.live ? flick : runner, { id: g.id, creator: 'a guest', title: g.title }) as unknown as GameJson;
    store.create(draft, g.live ? 'physics' : 'runner');
    if (g.live) store.mark(g.id, { state: 'live', at: 1 });
  }
  return store;
}

const studioRows: StudioGameRow[] = [
  { id: 's-live000001', title: 'Moth Road', kinds: 'Run → Ask', updatedAt: 1_699_999_000_000, state: 'live' },
  { id: 's-remix00001', title: 'Frog Hop', kinds: 'Run', updatedAt: 1_699_998_000_000, state: 'draft', remix: 'Remix of Frog Hop by kofi' },
];

function statsOf(rows: Record<string, unknown>[]): StatsSource & { calls: string[] } {
  const calls: string[] = [];
  return Object.assign(
    createRpcStatsSource(async (fn) => {
      calls.push(fn);
      return rows;
    }),
    { calls },
  );
}

const deck = (id: string): CatalogV2Deck => ({ id, source: 'engine', template: 'deck-run', category: 'runner', kinds: ['run'], shelf: 'run', title: `Deck ${id}`, creator: 'Swipe And Play', creatorHandle: 'swipeandplay', tags: [], length: 'short', url: `/catalog/v2/${id}.json`, pack: 'jungle', entered: '2026-11-27', lite: [] });
const game = (id: string, over: Partial<CatalogEntry> = {}): CatalogEntry => ({ id, template: 'runner', title: `Game ${id}`, creator: 'kofi', tags: [], length: 'short', url: `/catalog/${id}.json`, ...over });

function show(over: Partial<CreateRootProps> = {}, remix: RemixActions | null = null) {
  const props: CreateRootProps = {
    store: liteStore(),
    onOpenLite: vi.fn(),
    onOpenLiteDeck: vi.fn(),
    onOpenStudio: vi.fn(),
    onLiteToStudio: vi.fn(),
    onStats: vi.fn(),
    onNew: vi.fn(),
    onClassic: vi.fn(),
    onStarter: vi.fn(),
    onSubmit: vi.fn(),
    now: () => NOW,
    studioGames: () => [],
    decks: async () => [],
    reactions: createReactionsStore({ storage: memoryKeyValue(), owner: () => 'guest-1' }),
    ...over,
  };
  const utils = render(
    <RemixContext.Provider value={remix}>
      <CreateRoot {...props} />
    </RemixContext.Provider>,
  );
  return { ...utils, props };
}

const row = (id: string) => document.querySelector(`li[data-creation="${id}"]`) as HTMLElement;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Create’s root (v2.0 step 27)', () => {
  it('lists Your games first, Lite and Studio together, with where each stands, plays and hold rate, and a ⋯ into Studio', async () => {
    const stats = statsOf([statsRow({ game: 'c-live000001', plays: 131, hold_rate: 0.229 }), statsRow({ game: 's-live000001', plays: 12, holds: 2, hold_rate: null }), statsRow({ game: 'c-live000001', days: 7, plays: 5 })]);
    const { props } = show({ store: liteStore([{ id: 'c-draft00001', title: 'Sky Run' }, { id: 'c-live000001', title: 'Puck', live: true }]), studioGames: () => studioRows, stats, statsWanted: true });
    await act(async () => {});
    const section = screen.getByTestId('create-yours');
    // The newest edited first: the two Lite games (made last) then the Studio games.
    expect(within(section).getAllByTestId('creation-row').map((r) => [r.getAttribute('data-kind'), r.querySelector('.create__row-title')?.textContent])).toEqual([
      ['lite', 'Puck'],
      ['lite', 'Sky Run'],
      ['studio', 'Moth Road'],
      ['studio', 'Frog Hop'],
    ]);
    expect(within(row('c-live000001')).getByTestId('creation-state').textContent).toBe('Live');
    expect(within(row('c-draft00001')).getByTestId('creation-state').textContent).toBe('Draft');
    expect(within(row('s-live000001')).getByTestId('creation-state').textContent).toBe('Ready');
    expect(within(row('s-remix00001')).getByTestId('creation-state').textContent).toBe('Remix');
    expect(row('s-remix00001').textContent).toContain('Remix of Frog Hop by kofi');
    expect(row('s-live000001').textContent).toContain('Studio: Run → Ask');
    // The figures of the last 28 days, once asked.
    expect(stats.calls).toEqual(['my_games_stats']);
    expect(within(row('c-live000001')).getByTestId('creation-figures').textContent).toBe('131 plays, 23% held');
    expect(within(row('s-live000001')).getByTestId('creation-figures').textContent).toBe('12 plays, a hold rate from 20 plays');
    expect(within(row('c-draft00001')).queryByTestId('creation-figures')).toBeNull();

    // A row opens its game: a Lite game in Lite, a Studio game in Studio.
    fireEvent.click(within(row('c-draft00001')).getByTestId('creation-row'));
    expect(props.onOpenLite).toHaveBeenCalledWith('c-draft00001');
    fireEvent.click(within(row('s-live000001')).getByTestId('creation-row'));
    expect(props.onOpenStudio).toHaveBeenCalledWith('s-live000001');

    // The ⋯ of a Lite game: Studio opens a copy (and says so); of a published one, its stats too.
    const more = within(row('c-live000001')).getByTestId('creation-more');
    expect(more.getAttribute('aria-label')).toBe('More for Puck');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const menu = within(row('c-live000001')).getByTestId('creation-menu');
    expect(menu.textContent).toContain(ROOT_COPY.liteToStudio);
    fireEvent.click(within(menu).getByTestId('creation-stats'));
    expect(props.onStats).toHaveBeenCalledWith('c-live000001');
    expect(screen.queryByTestId('creation-menu')).toBeNull();
    fireEvent.click(more);
    fireEvent.click(within(row('c-live000001')).getByTestId('creation-studio'));
    expect(props.onLiteToStudio).toHaveBeenCalledWith('c-live000001');

    // A draft's ⋯ has no stats; a Studio game's opens the same game.
    fireEvent.click(within(row('c-draft00001')).getByTestId('creation-more'));
    expect(within(row('c-draft00001')).queryByTestId('creation-stats')).toBeNull();
    fireEvent.click(within(row('s-remix00001')).getByTestId('creation-more'));
    expect(screen.getAllByTestId('creation-menu')).toHaveLength(1);
    expect(within(row('s-remix00001')).getByTestId('creation-menu').textContent).toContain(ROOT_COPY.studioToStudio);
    fireEvent.click(within(row('s-remix00001')).getByTestId('creation-studio'));
    expect(props.onOpenStudio).toHaveBeenCalledWith('s-remix00001');

    // Escape closes an open ⋯.
    fireEvent.click(within(row('s-live000001')).getByTestId('creation-more'));
    fireEvent.keyDown(within(row('s-live000001')).getByTestId('creation-studio'), { key: 'Escape' });
    expect(screen.queryByTestId('creation-menu')).toBeNull();
  });

  it('a child with no games sees the starters first, no empty list; the Run fixture, then New game for Lite’s templates', async () => {
    const { props, container } = show();
    await act(async () => {});
    expect(screen.queryByTestId('create-yours')).toBeNull();
    expect(screen.queryByTestId('create-empty')).toBeNull();
    const body = container.querySelector('.create__root') as HTMLElement;
    expect([...body.children].map((c) => c.getAttribute('data-testid') ?? c.className)).toEqual(['grid__head', 'create-starters', 'create__section create__elsewhere']);
    expect(screen.getAllByTestId('root-starter').map((s) => s.getAttribute('data-starter'))).toEqual(['run-hop']);
    fireEvent.click(screen.getByTestId('root-starter'));
    expect(props.onStarter).toHaveBeenCalledWith(expect.objectContaining({ name: 'run-hop', title: 'Frog Hop' }));
    fireEvent.click(screen.getByTestId('create-new'));
    expect(props.onNew).toHaveBeenCalled();
    // No pink on the screen: New game is a ghost here.
    expect(container.querySelector('.btn--primary')).toBeNull();
    expect(screen.getByTestId('create-new').className).toContain('btn--ghost');
    // v2.0 step 28: the classic v1 templates keep a plain link under New game.
    expect(screen.getByTestId('create-classic').textContent).toBe(ROOT_COPY.classic);
    fireEvent.click(screen.getByTestId('create-classic'));
    expect(props.onClassic).toHaveBeenCalled();
  });

  it('v2.0 step 28: a Lite game on a deck reads "Lite: Run", opens Lite’s three questions, and its ⋯ opens the same game in Studio', async () => {
    const rows: StudioGameRow[] = [{ id: 's-lite000001', title: 'Moth Road', kinds: 'Run', updatedAt: 1_699_999_000_000, state: 'draft', lite: true }, ...studioRows];
    const { props } = show({ studioGames: () => rows });
    await act(async () => {});
    const lite = row('s-lite000001');
    expect(lite.getAttribute('data-lite')).toBe('true');
    expect(lite.textContent).toContain('Lite: Run, edited');
    expect(within(lite).getByTestId('creation-row').getAttribute('href')).toContain('lite=s-lite000001');
    fireEvent.click(within(lite).getByTestId('creation-row'));
    expect(props.onOpenLiteDeck).toHaveBeenCalledWith('s-lite000001');
    expect(props.onOpenStudio).not.toHaveBeenCalled();
    fireEvent.click(within(lite).getByTestId('creation-more'));
    expect(within(lite).getByTestId('creation-menu').textContent).toContain(ROOT_COPY.studioToStudio);
    expect(within(lite).getByTestId('creation-studio').getAttribute('href')).toContain('deck=s-lite000001');
    fireEvent.click(within(lite).getByTestId('creation-studio'));
    expect(props.onOpenStudio).toHaveBeenCalledWith('s-lite000001');
    // A Studio game's row still opens Studio's world.
    fireEvent.click(within(row('s-live000001')).getByTestId('creation-row'));
    expect(props.onOpenStudio).toHaveBeenCalledWith('s-live000001');
    expect(props.onOpenLiteDeck).toHaveBeenCalledTimes(1);
  });

  it('v2.0 step 30: with Settings’ "Open my games in Studio" on, a Lite game’s row opens Studio’s world on the same game', async () => {
    const rows: StudioGameRow[] = [{ id: 's-lite000001', title: 'Moth Road', kinds: 'Run', updatedAt: 1_699_999_000_000, state: 'draft', lite: true }, ...studioRows];
    const { props } = show({ studioGames: () => rows, openInStudio: true });
    await act(async () => {});
    const lite = row('s-lite000001');
    expect(lite.getAttribute('data-lite')).toBeNull();
    expect(lite.textContent).toContain('Lite: Run, edited');
    expect(within(lite).getByTestId('creation-row').getAttribute('href')).toContain('deck=s-lite000001');
    fireEvent.click(within(lite).getByTestId('creation-row'));
    expect(props.onOpenStudio).toHaveBeenCalledWith('s-lite000001');
    expect(props.onOpenLiteDeck).not.toHaveBeenCalled();
  });

  it('with the catalog gate on, the five loops join the starters and the liked games to remix', async () => {
    // (Each like a second apart: the newest like first is a time order, and two in one millisecond tied before.)
    let clock = NOW;
    const reactions = createReactionsStore({ storage: memoryKeyValue(), owner: () => 'guest-1', now: () => (clock += 1000) });
    const remix = { open: vi.fn() };
    const games = [game('a'), game('b', { noRemix: true }), game('c'), game('d')];
    show({ decks: async () => [deck('bee-swarm'), ...LOOP_STARTERS.map(deck)], reactions, games }, remix);
    await act(async () => {});
    expect(screen.getAllByTestId('root-starter').map((s) => s.getAttribute('data-starter'))).toEqual(['run-hop', ...LOOP_STARTERS.map((id) => `catalog-${id}`)]);
    // No likes yet: one line says how the list fills.
    expect(screen.getByTestId('create-remix').getAttribute('data-picks')).toBe('0');
    expect(screen.getByTestId('create-remix').textContent).toContain(ROOT_COPY.remixNone);
    // Likes arrive (followed live): the two newest that may be remixed.
    act(() => {
      reactions.set('like', 'a', true);
      reactions.set('like', 'b', true);
      reactions.set('like', 'c', true);
      reactions.set('save', 'd', true);
    });
    const picks = screen.getAllByTestId('remix-pick');
    expect(picks.map((p) => p.getAttribute('data-game'))).toEqual(['c', 'a']);
    expect(picks[0]?.getAttribute('aria-label')).toBe('Remix Game c by kofi');
    fireEvent.click(picks[0] as HTMLElement);
    expect(remix.open).toHaveBeenCalledWith(games[2]);
  });

  it('with the gate off there is no remix section; a guest asks for no numbers and is told where they come from', async () => {
    const stats = statsOf([]);
    show({ store: liteStore([{ id: 'c-live000001', title: 'Puck', live: true }]), stats, statsWanted: false });
    await act(async () => {});
    expect(screen.queryByTestId('create-remix')).toBeNull();
    expect(stats.calls).toEqual([]);
    expect(screen.getByTestId('create-yours').textContent).toContain(ROOT_COPY.guestFigures);
  });
});
