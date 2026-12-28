import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore } from '../moderation/reports';
import { SheetBackContext, type SheetBack } from '../shell/sheetBack';
import { MOMENTS_AGAIN, MOMENTS_EMPTY, MOMENTS_EMPTY_OWN, MOMENTS_FAILED, MomentsGrid } from './MomentsGrid';
import { parseMoment, type MomentView, type MomentsSource } from './momentSource';

// Part 6: the Moments tab's grid (a player's page, own or anyone's) and its viewer.

const USER = '11111111-2222-4333-8444-555555555555';
const GAME: CatalogEntry = { id: 'paint-grab', template: 'flick', title: 'Paint Grab', creator: 'mia', creatorHandle: 'mia', tags: [], length: 'short', url: '/catalog/paint-grab.json' };
const moment = (n: number): MomentView =>
  parseMoment({
    id: `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`,
    game: 'paint-grab',
    title: 'Paint Grab',
    kind: 'best',
    score: 4210 + n,
    caption: `new best on Paint Grab: ${4210 + n}`,
    video: `moments/${USER}/aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}.0123abcd.mp4`,
    poster: `moments/${USER}/aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}.0123abcd.webp`,
    face: false,
    likes: 0,
    shares: 0,
    liked: false,
    mine: true,
    at: '2026-12-10T08:00:00Z',
    player: { handle: 'moussa', avatar: 'star-pink', house: false, adult: true, verified: false },
  })!;
const sourceOf = (list: MomentView[]) => ({ player: vi.fn(async () => list) }) as unknown as MomentsSource;

describe('MomentsGrid (part 6)', () => {
  it('the posters three a row; a tap opens the moment with its video and Play; a reported one leaves at once', async () => {
    const reports = createReportsStore({ storage: null, owner: () => 'acct-1' });
    const onPlay = vi.fn();
    const source = sourceOf([moment(1), moment(2)]);
    render(<MomentsGrid handle="moussa" games={[GAME]} own onPlay={onPlay} moments={{ source, account: () => null }} reports={reports} />);
    const tiles = await screen.findAllByTestId('moment-tile');
    expect(source.player).toHaveBeenCalledWith('moussa');
    expect(tiles).toHaveLength(2);
    expect(tiles[0]!.getAttribute('aria-label')).toBe('moussa’s run on Paint Grab');
    expect(tiles[0]!.querySelector('img')?.getAttribute('src')).toContain(`/moments/${USER}/`);
    act(() => tiles[0]!.click());
    const viewer = screen.getByTestId('moment-viewer');
    expect(within(viewer).getByTestId('moment-media').getAttribute('data-playing')).toBe('true');
    act(() => within(viewer).getByTestId('moment-play').click());
    expect(onPlay).toHaveBeenCalledWith(GAME);
    expect(screen.queryByTestId('moment-viewer')).toBeNull();
    act(() => void reports.report('moment:aaaaaaaa-bbbb-4ccc-8ddd-000000000002', 'scary'));
    expect(screen.getAllByTestId('moment-tile')).toHaveLength(1);
  });

  it('nothing yet: the own page says how it fills, another player’s says none yet', async () => {
    const { unmount } = render(<MomentsGrid handle="moussa" games={[GAME]} own onPlay={() => {}} moments={{ source: sourceOf([]), account: () => null }} reports={createReportsStore({ storage: null, owner: () => 'a' })} />);
    expect((await screen.findByTestId('moments-empty')).textContent).toBe(MOMENTS_EMPTY_OWN);
    unmount();
    render(<MomentsGrid handle="awa" games={[GAME]} own={false} onPlay={() => {}} moments={{ source: sourceOf([]), account: () => null }} reports={createReportsStore({ storage: null, owner: () => 'a' })} />);
    expect((await screen.findByTestId('moments-empty')).textContent).toBe(MOMENTS_EMPTY);
  });

  it.each(['answers null', 'fails'])('a read that %s is not "nothing yet": it says so, and Try again reads again', async (how) => {
    const player = vi.fn(async (): Promise<MomentView[] | null> => {
      if (how === 'fails') throw new Error('offline');
      return null;
    });
    render(<MomentsGrid handle="moussa" games={[GAME]} own onPlay={() => {}} moments={{ source: { player } as unknown as MomentsSource, account: () => null }} reports={createReportsStore({ storage: null, owner: () => 'a' })} />);
    const failed = await screen.findByTestId('moments-failed');
    expect(failed.textContent).toContain(MOMENTS_FAILED);
    expect(screen.queryByTestId('moments-empty')).toBeNull();
    player.mockImplementation(async () => [moment(1)]);
    act(() => within(failed).getByRole('button', { name: MOMENTS_AGAIN }).click());
    expect(await screen.findAllByTestId('moment-tile')).toHaveLength(1);
    expect(player).toHaveBeenCalledTimes(2);
  });

  it('in the app: the open moment is the phone’s Back’s to close, and Play waits until its sheet is out of the history', async () => {
    const closers: Array<() => void> = [];
    let gone: () => void = () => {};
    const back: SheetBack = { add: (close) => (closers.push(close), () => undefined), open: () => closers.length > 0, settle: () => undefined, hold: () => () => undefined, tookPop: () => false, leave: (go) => void (gone = go) };
    const onPlay = vi.fn();
    render(
      <SheetBackContext.Provider value={back}>
        <MomentsGrid handle="moussa" games={[GAME]} own onPlay={onPlay} moments={{ source: sourceOf([moment(1)]), account: () => null }} reports={createReportsStore({ storage: null, owner: () => 'a' })} />
      </SheetBackContext.Provider>,
    );
    const tile = await screen.findByTestId('moment-tile');
    act(() => tile.click());
    expect(closers).toHaveLength(1);
    await act(async () => closers[0]!());
    expect(screen.queryByTestId('moment-viewer')).toBeNull();
    act(() => screen.getByTestId('moment-tile').click());
    await act(async () => screen.getByTestId('moment-play').click());
    expect(screen.queryByTestId('moment-viewer')).toBeNull();
    expect(onPlay).not.toHaveBeenCalled();
    act(() => gone());
    expect(onPlay).toHaveBeenCalledWith(GAME);
  });

  it('a delete under way: it says so, a second tap asks nothing more, and the first answer decides', async () => {
    let answer: (gone: boolean) => void = () => {};
    // As the server: a second request finds no row, and is told no.
    const remove = vi.fn(async () => false).mockImplementationOnce(() => new Promise<boolean>((resolve) => (answer = resolve)));
    const source = { player: async () => [moment(1)], remove } as unknown as MomentsSource;
    render(<MomentsGrid handle="moussa" games={[GAME]} own onPlay={() => {}} moments={{ source, account: () => ({ handle: 'moussa', adult: true }) }} reports={createReportsStore({ storage: null, owner: () => 'a' })} />);
    const tile = await screen.findByTestId('moment-tile');
    act(() => tile.click());
    act(() => screen.getByTestId('moment-more').click());
    act(() => screen.getByTestId('moment-delete').click());
    const yes = screen.getByTestId('moment-delete-yes') as HTMLButtonElement;
    act(() => {
      yes.click();
      yes.click();
    });
    expect(yes.disabled).toBe(true);
    expect(yes.textContent).toBe('Deleting…');
    expect(remove).toHaveBeenCalledTimes(1);
    await act(async () => answer(true));
    expect(screen.getByTestId('moment-gone').textContent).toBe('Your moment was deleted.');
  });
});
