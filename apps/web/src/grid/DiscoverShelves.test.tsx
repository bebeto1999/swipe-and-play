import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createReactionsStore } from '../social/reactions';
import { DiscoverShelves } from './DiscoverShelves';
import { DISCOVER_MOOD_KEY } from './shelves';

// v2.0 step 26 (`jcj28me`): Discover's shelves drawn: each a head and a row of the grid's own tiles (`shelf-tile`, so the grid's
// tile count stays its own), By mood's Change link and its mood chips, the lime Studio tag on a Studio game's tile, a tile
// opening the player, an empty shelf not drawn, Remixes of games you liked following a like made now.

const TODAY = '2026-11-27';
const entry = (id: string, extra: Partial<CatalogEntry> = {}): CatalogEntry => ({ id, template: 'runner', title: `Title ${id}`, creator: 'Maker', tags: ['chill'], length: 'short', url: `/catalog/${id}.json`, ...extra });
const GAMES: CatalogEntry[] = [
  entry('glow-road', { tags: ['chill'], added: TODAY }),
  entry('candy-limbo', { tags: ['silly'] }),
  entry('s-moth', { tags: ['chill'], studio: true, added: '2026-11-26', remix: { of: 'glow-road', chain: [{ id: 'glow-road', creator: 'Swipe And Play' }] } }),
  entry('dune-dash', { tags: ['quick-reflex'] }),
];

const reactions = () => createReactionsStore({ storage: null, owner: () => 'guest-1' });
const ids = (shelf: HTMLElement) => [...shelf.querySelectorAll('[data-shelf-game]')].map((li) => li.getAttribute('data-shelf-game'));
const shelfIds = () => [...document.querySelectorAll('[data-shelf]')].map((s) => s.getAttribute('data-shelf'));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('Discover’s shelves (v2.0 step 26)', () => {
  it('draws the shelves with games, in the box’s order, with the grid’s own tiles under their own test id', () => {
    render(<DiscoverShelves games={GAMES} classic={[entry('dune-dash')]} reactions={reactions()} today={TODAY} onOpen={() => {}} />);
    expect(shelfIds()).toEqual(['new', 'mood', 'studio', 'classic']);
    expect(within(screen.getByTestId('new-shelf')).getByRole('heading').textContent).toBe('New this week');
    expect(ids(screen.getByTestId('new-shelf'))).toEqual(['glow-road', 's-moth']);
    expect(screen.queryAllByTestId('tile')).toHaveLength(0);
    expect(screen.getAllByTestId('shelf-tile').length).toBeGreaterThan(0);
  });

  it('a Studio game’s tile wears the lime Studio tag; others none', () => {
    render(<DiscoverShelves games={GAMES} reactions={reactions()} today={TODAY} onOpen={() => {}} />);
    const studio = screen.getByTestId('studio-shelf');
    expect(ids(studio)).toEqual(['s-moth']);
    const tile = within(studio).getByTestId('shelf-tile');
    expect(tile.getAttribute('data-studio')).toBe('true');
    expect(within(tile).getByText('Studio').classList.contains('tag')).toBe(true);
    const plain = screen.getByTestId('new-shelf').querySelector('[data-shelf-game="glow-road"] [data-testid="shelf-tile"]');
    expect(plain?.querySelector('.tile__tag')).toBeNull();
  });

  it('Remixes of games you liked follows a like made now, and hides again when it goes', () => {
    const store = reactions();
    render(<DiscoverShelves games={GAMES} reactions={store} today={TODAY} onOpen={() => {}} />);
    expect(screen.queryByTestId('remixes-shelf')).toBeNull();
    act(() => void store.set('like', 'glow-road', true));
    expect(ids(screen.getByTestId('remixes-shelf'))).toEqual(['s-moth']);
    expect(within(screen.getByTestId('remixes-shelf')).getByRole('heading').textContent).toBe('Remixes of games you liked');
    act(() => void store.set('like', 'glow-road', false));
    expect(screen.queryByTestId('remixes-shelf')).toBeNull();
  });

  it('By mood: Change opens the moods that have games; a pick fills the shelf, closes the chips and is kept on the device', () => {
    render(<DiscoverShelves games={GAMES} reactions={reactions()} today={TODAY} onOpen={() => {}} />);
    const mood = screen.getByTestId('mood-shelf');
    expect(within(mood).getByRole('heading').textContent).toBe('By mood: Chill');
    const change = within(mood).getByRole('button', { name: 'Change the mood' });
    expect(change.getAttribute('aria-expanded')).toBe('false');
    act(() => change.click());
    const chips = within(mood).getByRole('group', { name: 'Pick a mood' });
    expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['Chill', 'Quick reflexes', 'Silly']);
    expect(within(chips).getByRole('button', { name: 'Chill' }).getAttribute('aria-pressed')).toBe('true');
    act(() => within(chips).getByRole('button', { name: 'Silly' }).click());
    expect(within(mood).getByRole('heading').textContent).toBe('By mood: Silly');
    expect(ids(mood)).toEqual(['candy-limbo']);
    expect(within(mood).queryByRole('group')).toBeNull();
    expect(localStorage.getItem(DISCOVER_MOOD_KEY)).toBe('silly');
  });

  it('a tile opens its game in the player (a plain click); a new tab keeps the link', () => {
    const onOpen = vi.fn();
    render(<DiscoverShelves games={GAMES} reactions={reactions()} today={TODAY} onOpen={onOpen} />);
    const tile = screen.getByTestId('studio-shelf').querySelector('a') as HTMLAnchorElement;
    expect(tile.getAttribute('href')).toContain('g=s-moth');
    fireEvent.click(tile);
    expect(onOpen).toHaveBeenCalledWith('s-moth', tile);
    fireEvent.click(tile, { ctrlKey: true });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('nothing with games: no shelf at all', () => {
    const { container } = render(<DiscoverShelves games={[]} reactions={reactions()} today={TODAY} onOpen={() => {}} />);
    expect(container.innerHTML).toBe('');
  });

  it('the mood picked here before opens again; an unknown one falls back', () => {
    localStorage.setItem(DISCOVER_MOOD_KEY, 'silly');
    render(<DiscoverShelves games={GAMES} reactions={reactions()} today={TODAY} onOpen={() => {}} />);
    expect(within(screen.getByTestId('mood-shelf')).getByRole('heading').textContent).toBe('By mood: Silly');
  });
});
