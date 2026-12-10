import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogEntry } from '../catalog/catalog';
import { createReportsStore } from '../moderation/reports';
import { MOMENTS_EMPTY, MOMENTS_EMPTY_OWN, MomentsGrid } from './MomentsGrid';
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
});
