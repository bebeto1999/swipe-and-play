import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { createFacesStore } from '../social/faces';
import { createFollowsStore } from '../social/follows';
import type { CreatorActions } from '../social/CreatorLine';
import { MADE_BY, MORE_FROM, MadeByEnd, MadeByTitle, TITLE_CARD_MS, useTitleCard } from './MadeBy';

// Part 4b: the "Made by" title card (as a run starts) and end card (under the result).

const MIA = { creator: 'mia_plays', creatorHandle: 'mia_plays', creatorAvatar: 'star-pink' } as const;
const HOUSE = { creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE } as const;
const PHOTO = 'photos/00000000-0000-4000-8000-000000000001/' + 'a'.repeat(64) + '.webp';
const faces = (verified: boolean, photo?: string) => createFacesStore({ faces: async (handles) => handles.map((handle) => ({ handle, avatar: 'star-pink', ...(photo ? { photo } : {}), verified })) }, { delay: 0 });

function actions(account: CreatorActions['account']): CreatorActions & { open: ReturnType<typeof vi.fn> } {
  return { follows: createFollowsStore({ storage: null, owner: () => 'acct-1' }), account, open: vi.fn(), signIn: vi.fn() };
}

afterEach(() => vi.useRealTimers());

describe('the title card', () => {
  it('comes as the first run starts playing, goes after about 1.2 s, and not again on Play again; again on a later visit', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ active, playing }) => useTitleCard(active, playing), { initialProps: { active: true, playing: false } });
    expect(result.current).toBe(false);
    rerender({ active: true, playing: true });
    expect(result.current).toBe(true);
    act(() => void vi.advanceTimersByTime(TITLE_CARD_MS));
    expect(result.current).toBe(false);
    rerender({ active: true, playing: false });
    rerender({ active: true, playing: true });
    expect(result.current, 'Play again').toBe(false);
    rerender({ active: false, playing: false });
    rerender({ active: true, playing: true });
    expect(result.current, 'a later visit').toBe(true);
    rerender({ active: true, playing: false });
    expect(result.current, 'gone as the run stops').toBe(false);
  });

  it('shows the face, "Made by @handle" and the badge, for the eye only; nothing for the house’s games or a guest’s', async () => {
    const { unmount } = render(<MadeByTitle entry={MIA} faces={faces(true, PHOTO)} />);
    const card = screen.getByTestId('made-by-title');
    expect(card.getAttribute('aria-hidden')).toBe('true');
    expect(card.textContent).toContain('Made by');
    expect(card.textContent).toContain('@mia_plays');
    await waitFor(() => expect(within(card).queryByTestId('verified')).not.toBeNull());
    expect(card.querySelector('img')?.getAttribute('src')).toContain(PHOTO);
    unmount();
    const house = render(<MadeByTitle entry={HOUSE} faces={faces(false)} />);
    expect(screen.queryByTestId('made-by-title')).toBeNull();
    house.unmount();
    render(<MadeByTitle entry={{ creator: 'a guest' }} faces={faces(false)} />);
    expect(screen.queryByTestId('made-by-title')).toBeNull();
  });
});

describe('the end card', () => {
  it('names the creator with Follow, More from them (their page) and Play again', () => {
    const a = actions({});
    const again = vi.fn();
    render(<MadeByEnd entry={MIA} actions={a} onPlayAgain={again} faces={faces(false)} />);
    const card = screen.getByRole('region', { name: MADE_BY('@mia_plays') });
    expect(within(card).getByTestId('follow').textContent).toBe('Follow @mia_plays');
    // 2026-12-11: the "Made by" row itself opens their page (no pill of its own), so the end card stays short.
    expect(within(card).getByTestId('made-by-more').textContent).toBe('Made by@mia_plays');
    expect(within(card).getAllByRole('button', { hidden: true })).toHaveLength(3);
    fireEvent.click(within(card).getByRole('button', { name: MORE_FROM('@mia_plays') }));
    expect(a.open).toHaveBeenCalledWith('mia_plays');
    const playAgain = within(card).getByTestId('made-by-again');
    expect(playAgain.getAttribute('aria-hidden'), 'the result’s quiet Play again is the one to hear').toBe('true');
    fireEvent.click(playAgain);
    expect(again).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getByTestId('follow'));
    expect(within(card).getByTestId('follow').getAttribute('aria-pressed')).toBe('true');
  });

  it('no Follow on one’s own game nor the house’s (named "Swipe And Play"); nothing for a guest’s game', () => {
    const own = render(<MadeByEnd entry={MIA} actions={actions({ handle: 'mia_plays' })} onPlayAgain={() => {}} faces={faces(false)} />);
    expect(screen.getByTestId('made-by-end')).toBeDefined();
    expect(screen.queryByTestId('follow')).toBeNull();
    own.unmount();
    const house = render(<MadeByEnd entry={HOUSE} actions={actions({})} onPlayAgain={() => {}} faces={faces(false)} />);
    expect(screen.getByRole('region', { name: MADE_BY('Swipe And Play') })).toBeDefined();
    expect(screen.queryByTestId('follow')).toBeNull();
    expect(screen.getByRole('button', { name: MORE_FROM('Swipe And Play') })).toBeDefined();
    house.unmount();
    render(<MadeByEnd entry={{ creator: 'a guest' }} actions={actions({})} onPlayAgain={() => {}} faces={faces(false)} />);
    expect(screen.queryByTestId('made-by-end')).toBeNull();
  });
});
