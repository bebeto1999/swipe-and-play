import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createFacesStore } from './faces';
import { createBatchCache } from './counts';
import { MadeByEnd } from '../feed/MadeBy';
import { RemixLines } from '../feed/RemixLines';
import { RemixWall, RemixWallContext, type RemixWallRequest } from './RemixWall';
import type { RemixSource, Wall } from './remixes';
import { CreateRoot } from '../create/CreateRoot';

// Remix, rethought (2026-12-16): the end card's red pill, a card's credit, voice and count, the face wall, Create's row.

const faces = () => createFacesStore({ faces: async (handles) => handles.map((handle) => ({ handle, avatar: 'star-pink', verified: false })) }, { delay: 0 });
const ORIGIN = 'https://games.example';

describe('the end card: Remix this game', () => {
  it('a red pill beside Play again (which keeps its ghost look) and the line naming the maker who stays credited', async () => {
    const onRemix = vi.fn();
    render(<MadeByEnd entry={{ creator: 'kofi', creatorHandle: 'kofi' }} actions={null} onPlayAgain={vi.fn()} faces={faces()} onRemix={onRemix} />);
    const pill = await screen.findByTestId('end-remix');
    expect(pill.textContent).toBe('Remix this game');
    expect(pill.classList.contains('made-by-end__remix')).toBe(true);
    expect(screen.getByTestId('made-by-again').classList.contains('btn--ghost')).toBe(true);
    expect(screen.getByTestId('end-remix-line').textContent).toBe('Put your face and your voice in it. @kofi stays credited.');
    fireEvent.click(pill);
    expect(onRemix).toHaveBeenCalledTimes(1);
  });

  it('a house game: no handle in the line; a remix: the original’s maker; no pill without onRemix', async () => {
    const house = render(<MadeByEnd entry={{ creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE }} actions={null} onPlayAgain={vi.fn()} faces={faces()} onRemix={vi.fn()} />);
    expect((await screen.findByTestId('end-remix-line')).textContent).toBe('Put your face and your voice in it.');
    house.unmount();
    const remix = render(<MadeByEnd entry={{ creator: 'bobo', creatorHandle: 'bobo' }} actions={null} onPlayAgain={vi.fn()} faces={faces()} onRemix={vi.fn()} remixCredit="kofi" />);
    expect((await screen.findByTestId('end-remix-line')).textContent).toBe('Put your face and your voice in it. @kofi stays credited.');
    remix.unmount();
    render(<MadeByEnd entry={{ creator: 'kofi', creatorHandle: 'kofi' }} actions={null} onPlayAgain={vi.fn()} faces={faces()} />);
    await screen.findByTestId('made-by-end');
    expect(screen.queryByTestId('end-remix')).toBeNull();
  });
});

const REMIX: Pick<CatalogEntry, 'id' | 'title' | 'build' | 'remix' | 'creator' | 'creatorHandle'> = {
  id: 'u-b0b0b0b0b0b0',
  title: 'Lantern Leap with @amara',
  creator: 'amara',
  creatorHandle: 'amara',
  build: '/u/u-b0b0b0b0b0b0/',
  remix: { of: 'u-a0a0a0a0a0a0', root: 'u-a0a0a0a0a0a0', inFeed: true, sounds: { jump: 'assets/j.wav' }, credit: { id: 'u-a0a0a0a0a0a0', title: 'Lantern Leap', handle: 'kofi', creator: 'kofi' } },
};

describe('a card’s remix lines', () => {
  it('a remix: the credit to the original (a link to it) and "Voice: @them"; no count of its own', () => {
    const counts = createBatchCache<number>({ fetch: vi.fn(async () => new Map([[REMIX.id, 9]])) });
    render(
      <RemixWallContext.Provider value={vi.fn()}>
        <RemixLines entry={REMIX} counts={counts} />
      </RemixWallContext.Provider>,
    );
    const credit = screen.getByTestId('remix-credit');
    expect(credit.textContent).toBe('Remix of Lantern Leap by @kofi');
    expect(credit.getAttribute('href')).toBe('/?g=u-a0a0a0a0a0a0');
    expect(screen.getByTestId('remix-voice').textContent).toBe('Voice: @amara');
    expect(screen.queryByTestId('remix-count')).toBeNull();
  });

  it('the original gone: the calm words, not a link; credits not read yet: nothing', () => {
    const gone = render(<RemixLines entry={{ ...REMIX, remix: { ...REMIX.remix!, credit: null, sounds: {} } }} />);
    expect(screen.getByTestId('remix-credit').tagName).toBe('P');
    expect(screen.getByTestId('remix-credit').textContent).toBe('Remix of a game no longer on Swipe And Play');
    expect(screen.queryByTestId('remix-voice')).toBeNull();
    gone.unmount();
    const { remix } = REMIX;
    const { credit: _credit, ...unread } = remix!;
    render(<RemixLines entry={{ ...REMIX, remix: { ...unread, sounds: {} } }} />);
    expect(screen.queryByTestId('remix-credit')).toBeNull();
  });

  it('an original others remixed: "N remixes", which opens the face wall; none with no wall or no remixes', async () => {
    const open = vi.fn();
    const fetch = vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, id === 'u-a0a0a0a0a0a0' ? 38 : 0])));
    const counts = createBatchCache<number>({ fetch });
    const original = { id: 'u-a0a0a0a0a0a0', title: 'Lantern Leap', creator: 'kofi', creatorHandle: 'kofi', build: '/u/u-a0a0a0a0a0a0/' };
    render(
      <RemixWallContext.Provider value={open}>
        <RemixLines entry={original} counts={counts} />
        <RemixLines entry={{ ...original, id: 'u-c0c0c0c0c0c0', build: '/u/u-c0c0c0c0c0c0/' }} counts={counts} />
      </RemixWallContext.Provider>,
    );
    const pill = await screen.findByTestId('remix-count');
    expect(pill.textContent).toBe('38 remixes');
    expect(screen.getAllByTestId('remix-count')).toHaveLength(1);
    fireEvent.click(pill);
    expect(open).toHaveBeenCalledWith({ game: 'u-a0a0a0a0a0a0', title: 'Lantern Leap', maker: '@kofi' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('the face wall', () => {
  const request: RemixWallRequest = { game: 'u-a0a0a0a0a0a0', title: 'Lantern Leap', maker: '@kofi' };
  const wall: Wall = {
    game: request.game,
    total: 2,
    remixes: [
      { id: 'u-b0b0b0b0b0b0', title: 'Lantern Leap with @amara', creator: 'amara', handle: 'amara', build: '/u/u-b0b0b0b0b0b0/', remix: { face: 'assets/f.webp', faceKind: 'photo' }, added: '2026-12-16' },
      { id: 'u-c0c0c0c0c0c0', title: 'Lantern Leap with @tunde', creator: 'tunde', handle: 'tunde', build: '/u/u-c0c0c0c0c0c0/', remix: { line: 'Hi' }, added: '2026-12-16' },
    ],
  };

  it('"N people put themselves in it", the original with Play, the orders, the faces (a tap plays one) and the red Put yourself in it', async () => {
    const source: RemixSource = { wall: vi.fn(async () => wall), counts: vi.fn() };
    const onPlay = vi.fn();
    const onRemix = vi.fn();
    const onPlayOriginal = vi.fn();
    render(<RemixWall request={request} source={source} signedIn onClose={vi.fn()} onPlay={onPlay} onPlayOriginal={onPlayOriginal} onRemix={onRemix} gamesOrigin={ORIGIN} />);
    const dialog = screen.getByRole('dialog');
    await within(dialog).findByTestId('remix-wall-grid');
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('2 people put themselves in Lantern Leap');
    expect(within(dialog).getByText('The original, by @kofi')).toBeTruthy();
    const faces = within(dialog).getAllByTestId('remix-wall-face');
    expect(faces.map((f) => f.textContent)).toEqual(['@amara', 'T@tunde']);
    expect(faces[0]!.querySelector('img')?.getAttribute('src')).toBe(`${ORIGIN}/u/u-b0b0b0b0b0b0/assets/f.webp`);
    fireEvent.click(faces[1]!);
    expect(onPlay).toHaveBeenCalledWith('u-c0c0c0c0c0c0');
    fireEvent.click(within(dialog).getByTestId('remix-wall-original'));
    expect(onPlayOriginal).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByTestId('remix-wall-remix'));
    expect(onRemix).toHaveBeenCalledTimes(1);
    expect(within(dialog).getAllByRole('button', { pressed: false }).map((b) => b.textContent)).toEqual(['Newest', 'People you follow']);
    await act(async () => within(dialog).getByRole('button', { name: 'Newest' }).click());
    expect(source.wall).toHaveBeenLastCalledWith(request.game, 'new');
  });

  it('a guest has no People you follow; nobody yet: the first-one words; Escape closes', async () => {
    const source: RemixSource = { wall: vi.fn(async () => ({ game: request.game, total: 0, remixes: [] })), counts: vi.fn() };
    const onClose = vi.fn();
    render(<RemixWall request={request} source={source} signedIn={false} onClose={onClose} onPlay={vi.fn()} onPlayOriginal={vi.fn()} onRemix={vi.fn()} />);
    expect((await screen.findByTestId('remix-wall-empty')).textContent).toBe('Nobody has put themselves in Lantern Leap yet. Be the first.');
    expect(screen.queryByRole('button', { name: 'People you follow' })).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe('Create: Remix a game you liked', () => {
  const liked = [
    { id: 'followme', title: 'Follow Me', creator: 'Swipe And Play', creatorHandle: HOUSE_HANDLE, template: 'html5', tags: [], length: 'short', url: '/catalog/followme.json', build: '/builds/followme/' },
    { id: 'u-a0a0a0a0a0a0', title: 'Lantern Leap', creator: 'kofi', creatorHandle: 'kofi', template: 'html5', tags: [], length: 'short', url: '', build: '/u/u-a0a0a0a0a0a0/' },
  ] as CatalogEntry[];

  it('an account sees its liked games, each opening the studio’s remix screen; a guest, or no likes, none', () => {
    const { unmount } = render(<CreateRoot onSubmit={vi.fn()} maker="account" liked={liked} />);
    const section = screen.getByTestId('create-remix');
    expect(within(section).getByRole('heading', { level: 3 }).textContent).toBe('Remix a game you liked');
    const tiles = within(section).getAllByTestId('create-remix-game');
    expect(tiles.map((t) => t.getAttribute('href'))).toEqual(['/studio/#/remix/followme', '/studio/#/remix/u-a0a0a0a0a0a0']);
    expect(tiles.map((t) => t.getAttribute('aria-label'))).toEqual(['Remix Follow Me', 'Remix Lantern Leap']);
    expect(tiles[0]!.textContent).toContain('Swipe And Play');
    unmount();
    const guest = render(<CreateRoot onSubmit={vi.fn()} maker="guest" liked={liked} />);
    expect(screen.queryByTestId('create-remix')).toBeNull();
    guest.unmount();
    render(<CreateRoot onSubmit={vi.fn()} maker="account" liked={[]} />);
    expect(screen.queryByTestId('create-remix')).toBeNull();
  });
});
