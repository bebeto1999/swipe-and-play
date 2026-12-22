import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { CatalogIndex } from '../catalog/catalog';
import { SKIPPED_ANSWER, TASTE_KEY } from '../taste/answer';
import { WELCOME_KEY } from '../welcome/Welcome';
import { WHATS_NEW_CLOSE, WHATS_NEW_OK, WHATS_NEW_TITLE, WhatsNew } from './WhatsNew';
import { UPDATES_SEEN_KEY, type UpdateNote } from './updates';

const NEWER: UpdateNote = { id: '2027-01-10-more-games', date: '2027-01-10', title: 'Ten new games', lines: ['Ten new games are in the feed.', 'Find them on Home.'] };
const OLDER: UpdateNote = { id: '2026-12-22-drag-games', date: '2026-12-22', title: 'Drag games stay put', lines: ['The feed stays still in drag games.'] };

describe('the update notice (a sheet the player reads or closes)', () => {
  it('shows each update with its day, head and lines under "What’s new"; Got it, the close corner, Escape and the scrim close it', () => {
    const onClose = vi.fn();
    render(<WhatsNew updates={[NEWER, OLDER]} onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: WHATS_NEW_TITLE });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const updates = within(dialog).getAllByTestId('whats-new-update');
    expect(updates.map((u) => u.getAttribute('data-update'))).toEqual([NEWER.id, OLDER.id]);
    expect(within(updates[0] as HTMLElement).getByRole('heading', { level: 3 }).textContent).toBe('Ten new games');
    expect(updates[0]?.querySelector('time')?.textContent).toBe('10 January 2027');
    expect(updates[0]?.querySelector('time')?.getAttribute('datetime')).toBe('2027-01-10');
    expect(within(updates[0] as HTMLElement).getAllByRole('listitem').map((li) => li.textContent)).toEqual(NEWER.lines);
    // The one action has the focus: Enter or a tap is "read".
    const ok = within(dialog).getByRole('button', { name: WHATS_NEW_OK });
    expect(document.activeElement).toBe(ok);
    act(() => ok.click());
    act(() => within(dialog).getByRole('button', { name: WHATS_NEW_CLOSE }).click());
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    act(() => void fireEvent.click(screen.getByTestId('whats-new')));
    expect(onClose).toHaveBeenCalledTimes(4);
    // A tap inside the panel is not the scrim; other keys stop at the sheet (the feed under it hears none).
    act(() => void fireEvent.click(dialog));
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    act(() => void fireEvent.keyDown(window, { key: 'ArrowDown' }));
    window.removeEventListener('keydown', heard);
    expect(heard).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(4);
  });
});

describe('the app shows it once per update, to a player who was here before', () => {
  const INDEX: CatalogIndex = { games: [{ id: 'sky-hop', template: 'tap-timing', title: 'Sky Hop', creator: 'Studio SAP', tags: [], length: 'short', url: '/catalog/sky-hop.json', build: '/builds/sky-hop/' }] };

  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
    window.localStorage.setItem(TASTE_KEY, JSON.stringify(SKIPPED_ANSWER));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(INDEX), { status: 200, headers: { 'content-type': 'application/json' } })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('a returning player gets the notice over an inert app; Got it closes it for good on this device', async () => {
    window.localStorage.setItem(WELCOME_KEY, '1');
    const first = render(<App updates={[OLDER]} ads={null} comments={null} />);
    const dialog = await screen.findByRole('dialog', { name: WHATS_NEW_TITLE });
    expect(within(dialog).getByRole('heading', { level: 3 }).textContent).toBe(OLDER.title);
    expect(document.querySelector('main')?.hasAttribute('inert'), 'the app under it is inert').toBe(true);
    expect(window.localStorage.getItem(UPDATES_SEEN_KEY), 'not seen until closed').toBeNull();
    act(() => within(dialog).getByRole('button', { name: WHATS_NEW_OK }).click());
    expect(screen.queryByTestId('whats-new')).toBeNull();
    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(false);
    expect(window.localStorage.getItem(UPDATES_SEEN_KEY)).toBe(OLDER.id);
    first.unmount();

    // The next open: nothing. The next update: its note alone.
    const second = render(<App updates={[OLDER]} ads={null} comments={null} />);
    expect(screen.queryByTestId('whats-new')).toBeNull();
    second.unmount();
    render(<App updates={[NEWER, OLDER]} ads={null} comments={null} />);
    const next = await screen.findByRole('dialog', { name: WHATS_NEW_TITLE });
    expect(within(next).getAllByTestId('whats-new-update').map((u) => u.getAttribute('data-update'))).toEqual([NEWER.id]);
  });

  it('a first-time visitor meets the welcome and no notice; the device notes the update, so it never shows them an old one', () => {
    const first = render(<App updates={[OLDER]} ads={null} comments={null} />);
    expect(screen.queryByTestId('whats-new')).toBeNull();
    expect(window.localStorage.getItem(UPDATES_SEEN_KEY)).toBe(OLDER.id);
    first.unmount();
    window.localStorage.setItem(WELCOME_KEY, '1');
    render(<App updates={[OLDER]} ads={null} comments={null} />);
    expect(screen.queryByTestId('whats-new')).toBeNull();
  });
});
