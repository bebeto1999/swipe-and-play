import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { CreatorLine, FOLLOW, FOLLOWING, creatorHref, type CreatorActions } from './CreatorLine';
import { createFacesStore } from './faces';
import { createFollowsStore } from './follows';

// v1.1 step 3: the card's creator line (avatar, handle, Follow) in place of the grey "by <creator>".

const HOUSE = { creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE } as const;
const MIA = { creator: 'mia_plays', creatorHandle: 'mia_plays', creatorAvatar: 'star-pink' } as const;

function actions(account: CreatorActions['account']): CreatorActions & { open: ReturnType<typeof vi.fn>; signIn: ReturnType<typeof vi.fn> } {
  return { follows: createFollowsStore({ storage: null, owner: () => 'acct-1' }), account, open: vi.fn(), signIn: vi.fn() };
}

describe('the creator line', () => {
  it('shows the house account as "Swipe And Play" with its mark, a link to its page', () => {
    render(<CreatorLine entry={HOUSE} actions={null} />);
    const link = screen.getByRole('link', { name: 'Swipe And Play' });
    expect(link.getAttribute('href')).toBe(creatorHref(HOUSE_HANDLE));
    expect(link.querySelector('[data-avatar="mark"]')).not.toBeNull();
    expect(screen.queryByTestId('follow')).toBeNull();
  });

  it('shows a player as @handle with their library avatar; a plain click opens the page in the app', () => {
    const a = actions({});
    render(<CreatorLine entry={MIA} actions={a} />);
    const link = screen.getByRole('link', { name: '@mia_plays' });
    expect(link.querySelector('[data-avatar="star-pink"]')).not.toBeNull();
    fireEvent.click(link);
    expect(a.open).toHaveBeenCalledWith('mia_plays');
    fireEvent.click(link, { ctrlKey: true });
    expect(a.open).toHaveBeenCalledTimes(1);
  });

  it('a game by a guest: the name on the card, no link, no Follow', () => {
    render(<CreatorLine entry={{ creator: 'a guest' }} actions={actions({})} />);
    const line = screen.getByTestId('creator-line');
    expect(within(line).getByText('a guest')).toBeTruthy();
    expect(within(line).queryByRole('link')).toBeNull();
    expect(within(line).queryByTestId('follow')).toBeNull();
  });
});

describe('Follow', () => {
  it('a guest is asked to sign in (no follow is kept)', () => {
    const a = actions(null);
    render(<CreatorLine entry={HOUSE} actions={a} />);
    const pill = screen.getByTestId('follow');
    expect(pill.getAttribute('data-state')).toBe('guest');
    expect(pill.getAttribute('aria-pressed')).toBeNull();
    expect(pill.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(pill);
    expect(a.signIn).toHaveBeenCalledTimes(1);
    expect(a.follows.has(HOUSE_HANDLE)).toBe(false);
  });

  it('an account follows and unfollows: a toggle that says so', () => {
    const a = actions({});
    render(<CreatorLine entry={HOUSE} actions={a} />);
    const pill = screen.getByTestId('follow');
    expect(pill.textContent).toBe(`${FOLLOW} Swipe And Play`);
    expect(pill.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pill);
    expect(a.follows.has(HOUSE_HANDLE)).toBe(true);
    expect(pill.getAttribute('aria-pressed')).toBe('true');
    expect(pill.textContent).toContain(FOLLOWING);
    fireEvent.click(pill);
    expect(a.follows.has(HOUSE_HANDLE)).toBe(false);
    expect(pill.textContent).toContain(FOLLOW);
  });

  it('never on the creator’s own games', () => {
    render(<CreatorLine entry={MIA} actions={actions({ handle: 'mia_plays' })} />);
    expect(screen.queryByTestId('follow')).toBeNull();
  });

  it('ends in what the card hands it (v1.1 step 4: the length), after Follow, on the same line; without one nothing is added', () => {
    const { unmount } = render(<CreatorLine entry={MIA} actions={actions(null)} trailing={<span>Short</span>} />);
    const line = screen.getByTestId('creator-line');
    const end = within(line).getByTestId('creator-line-end');
    expect(end.textContent).toBe('Short');
    expect(line.lastElementChild).toBe(end);
    expect(end.previousElementSibling).toBe(within(line).getByTestId('follow'));
    unmount();
    // A game by a guest keeps it too; a line without a trailing part has no end slot.
    render(<CreatorLine entry={{ creator: 'a guest' }} actions={null} trailing={<span>Medium</span>} />);
    expect(screen.getByTestId('creator-line-end').textContent).toBe('Medium');
    render(<CreatorLine entry={HOUSE} actions={null} />);
    expect(screen.getAllByTestId('creator-line')[1]?.querySelector('[data-testid="creator-line-end"]')).toBeNull();
  });
});

describe('the creator chip (part 4b: faces everywhere)', () => {
  const PHOTO = `photos/2f1c9a2e-1111-4222-8333-944455556666/${'b'.repeat(64)}.webp`;

  it('shows the creator’s photo and badge once the faces read answers (16 and over: the server sends the photo)', async () => {
    const faces = createFacesStore({ faces: async () => [{ handle: 'mia_plays', avatar: 'star-pink', photo: PHOTO, verified: true }] }, { delay: 0 });
    render(<CreatorLine entry={MIA} actions={actions(null)} faces={faces} />);
    // The game's own avatar first.
    expect(screen.getByTestId('creator-link').querySelector('[data-avatar="star-pink"]')).not.toBeNull();
    const photo = await screen.findByTestId('creator-link').then((link) => new Promise<Element | null>((resolve) => setTimeout(() => resolve(link.querySelector('[data-face="photo"]')), 10)));
    expect(photo?.getAttribute('src')).toContain(PHOTO);
    expect(within(screen.getByTestId('creator-link')).getByTestId('verified').textContent).toBe('Verified');
  });

  it('a teen’s face is the drawn avatar: no photo comes, no photo shows', async () => {
    const faces = createFacesStore({ faces: async () => [{ handle: 'mia_plays', avatar: 'star-pink', verified: false }] }, { delay: 0 });
    render(<CreatorLine entry={MIA} actions={actions(null)} faces={faces} />);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const link = screen.getByTestId('creator-link');
    expect(link.querySelector('[data-face="photo"]')).toBeNull();
    expect(link.querySelector('[data-avatar="star-pink"]')).not.toBeNull();
    expect(within(link).queryByTestId('verified')).toBeNull();
  });

  it('Follow only when the card came in unfollowed; after a tap it stays, as Following', () => {
    const a = actions({});
    a.follows.toggle('mia_plays');
    const { unmount } = render(<CreatorLine entry={MIA} actions={a} faces={null} />);
    expect(screen.queryByTestId('follow')).toBeNull();
    unmount();
    a.follows.toggle('mia_plays');
    render(<CreatorLine entry={MIA} actions={a} faces={null} />);
    const pill = screen.getByTestId('follow');
    fireEvent.click(pill);
    expect(screen.getByTestId('follow').textContent).toContain(FOLLOWING);
  });
});
