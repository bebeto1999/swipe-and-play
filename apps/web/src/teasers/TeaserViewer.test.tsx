import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TeaserCreator, TeaserRow } from '@sap/shared/teasers';
import { createSettingsStore } from '../settings/prefs';
import { SettingsContext } from '../settings/useSettings';
import { createReactionsStore } from '../social/reactions';
import { createFollowsStore } from '../social/follows';
import type { CreatorActions } from '../social/CreatorLine';
import { TEASER_VIEW_COPY, TeaserViewer } from './TeaserViewer';
import { teaserSeenStore } from './teaserState';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const row = (n: number, extra: Partial<TeaserRow> = {}): TeaserRow => ({
  id: id(n),
  game: 'sg-meldrop',
  title: 'Meldrop',
  sticker: 'new-game',
  best: null,
  video: `teasers/${USER}/${id(n)}.0123abcd.mp4`,
  poster: `teasers/${USER}/${id(n)}.0123abcd.webp`,
  face: false,
  at: '2026-12-10T09:00:00Z',
  until: '2026-12-11T09:00:00Z',
  mine: false,
  ...extra,
});
const person = (handle: string, adult = true) => ({ handle, avatar: 'a1', house: false, adult, verified: false, photo: null, name: null });
const CREATORS: TeaserCreator[] = [
  { person: person('fatima'), followed: false, rising: true, suggested: false, teasers: [row(1), row(2, { sticker: 'beat-my-score', best: 1535 })] },
  { person: person('tia', false), followed: true, rising: false, suggested: false, teasers: [row(3, { game: 'sg-hop', title: 'Hop', sticker: null })] },
];

function setup(extra: Partial<Parameters<typeof TeaserViewer>[0]> = {}, saveData = false) {
  const seen = teaserSeenStore(null);
  const reactions = createReactionsStore({ storage: null });
  const actions: CreatorActions = { follows: createFollowsStore({ storage: null }), account: { handle: 'me' }, open: vi.fn(), signIn: vi.fn() };
  const props = { creators: CREATORS, start: 0, seen, reactions, creatorActions: actions, onClose: vi.fn(), onPlay: vi.fn(), onReport: vi.fn(), now: () => NOW, ...extra };
  const settings = createSettingsStore({ storage: null, savesData: () => saveData });
  const utils = render(
    <SettingsContext.Provider value={settings}>
      <TeaserViewer {...props} />
    </SettingsContext.Provider>,
  );
  return { ...utils, props, seen, reactions };
}

const viewer = () => screen.getByTestId('teaser-viewer');
const tap = (x: number) => {
  const media = screen.getByTestId('teaser-media');
  media.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 600, right: 300, bottom: 600, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.pointerDown(media, { clientX: x, clientY: 300 });
  fireEvent.pointerUp(media, { clientX: x, clientY: 300 });
};

afterEach(() => vi.restoreAllMocks());

describe('the teaser viewer (Part 2)', () => {
  it('shows the creator’s line, one segment per teaser, the sticker over the video, muted, and marks it seen', () => {
    const { seen } = setup();
    expect(screen.getByRole('dialog', { name: /fatima/ })).toBeTruthy();
    expect(viewer().getAttribute('data-teaser')).toBe(id(1));
    expect(within(viewer()).getAllByRole('listitem')).toHaveLength(2);
    expect(within(viewer()).getByText(TEASER_VIEW_COPY.rising)).toBeTruthy();
    expect(within(viewer()).getByText('3 h')).toBeTruthy();
    expect(within(viewer()).getByTestId('teaser-sticker').textContent).toBe('New game');
    expect((within(viewer()).getByTestId('teaser-video') as HTMLVideoElement).muted).toBe(true);
    expect(within(viewer()).getByTestId('teaser-play').textContent).toBe('Play Meldrop');
    expect(seen.has(id(1))).toBe(true);
    fireEvent.click(within(viewer()).getByTestId('teaser-sound'));
    expect((within(viewer()).getByTestId('teaser-video') as HTMLVideoElement).muted).toBe(false);
  });

  it('a tap on the right moves on (across creators), on the left back; the end closes it; arrows too', () => {
    const { props } = setup();
    tap(250);
    expect(viewer().getAttribute('data-teaser')).toBe(id(2));
    expect(within(viewer()).getByTestId('teaser-sticker').textContent).toBe('Beat my 1,535');
    tap(250);
    expect(viewer().getAttribute('data-creator')).toBe('tia');
    expect(within(viewer()).queryByTestId('teaser-sticker'), 'no sticker').toBeNull();
    tap(20);
    expect(viewer().getAttribute('data-teaser')).toBe(id(2));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(viewer().getAttribute('data-creator')).toBe('tia');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('starts at a creator’s first teaser not seen; Escape closes', () => {
    const seen = teaserSeenStore(null);
    seen.mark(id(1));
    const { props } = setup({ seen });
    expect(viewer().getAttribute('data-teaser')).toBe(id(2));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalled();
  });

  it('Play <game> and a swipe up play the game; Like likes the game; Follow; ··· Report on another’s', () => {
    const { props, reactions } = setup();
    fireEvent.click(within(viewer()).getByTestId('teaser-play'));
    expect(props.onPlay).toHaveBeenCalledWith('sg-meldrop', 'Meldrop');
    const media = screen.getByTestId('teaser-media');
    fireEvent.pointerDown(media, { clientX: 150, clientY: 500 });
    fireEvent.pointerUp(media, { clientX: 150, clientY: 300 });
    expect(props.onPlay).toHaveBeenCalledTimes(2);
    fireEvent.click(within(viewer()).getByTestId('teaser-like'));
    expect(reactions.has('like', 'sg-meldrop')).toBe(true);
    expect(within(viewer()).getByTestId('teaser-like').getAttribute('aria-pressed')).toBe('true');
    expect(within(viewer()).getByRole('button', { name: /Follow/ })).toBeTruthy();
    fireEvent.click(within(viewer()).getByTestId('teaser-more'));
    expect(within(viewer()).queryByTestId('teaser-delete')).toBeNull();
    fireEvent.click(within(viewer()).getByTestId('teaser-report'));
    expect(props.onReport).toHaveBeenCalledWith(CREATORS[0]?.teasers[0], CREATORS[0]);
  });

  it('on one’s own: New teaser in Follow’s place, and ··· Delete after a word; the last one gone closes it', async () => {
    const mine: TeaserCreator[] = [{ person: person('me'), followed: false, rising: false, suggested: false, teasers: [row(4, { mine: true })] }];
    const onDelete = vi.fn(async () => true);
    const onMake = vi.fn();
    const { props } = setup({ creators: mine, onDelete, onMake });
    expect(within(viewer()).queryByRole('button', { name: /Follow/ })).toBeNull();
    fireEvent.click(within(viewer()).getByTestId('teaser-new'));
    expect(onMake).toHaveBeenCalled();
    fireEvent.click(within(viewer()).getByTestId('teaser-more'));
    expect(within(viewer()).queryByTestId('teaser-report')).toBeNull();
    fireEvent.click(within(viewer()).getByTestId('teaser-delete'));
    expect(within(viewer()).getByTestId('teaser-delete-ask').textContent).toContain(TEASER_VIEW_COPY.removeAsk);
    await act(async () => within(viewer()).getByTestId('teaser-delete-yes').click());
    expect(onDelete).toHaveBeenCalledWith(mine[0]?.teasers[0]);
    expect(props.onClose).toHaveBeenCalled();
  });

  it('on Save data: the poster for a few seconds instead of the video; under 16 the drawn avatar only', () => {
    setup({ start: 1 }, true);
    expect(viewer().getAttribute('data-still')).toBe('true');
    expect(within(viewer()).getByTestId('teaser-poster')).toBeTruthy();
    expect(within(viewer()).queryByTestId('teaser-video')).toBeNull();
    expect(within(viewer()).queryByTestId('teaser-sound')).toBeNull();
    expect(viewer().querySelector('img.face__photo')).toBeNull();
  });
});

describe('the teaser viewer: suggested creators (Part 3)', () => {
  it('reads "Suggested" where a Rising creator’s line reads "Rising", with Follow as usual', () => {
    const suggested: TeaserCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: true, teasers: [row(5)] }];
    setup({ creators: suggested });
    expect(within(viewer()).getByTestId('teaser-suggested').textContent).toBe(TEASER_VIEW_COPY.suggested);
    expect(within(viewer()).queryByText(TEASER_VIEW_COPY.rising)).toBeNull();
    expect(within(viewer()).getByRole('button', { name: /Follow/ })).toBeTruthy();
  });

  it('a Rising creator stays "Rising"; a followed one says neither', () => {
    setup({ creators: [{ ...CREATORS[0]!, suggested: true }, CREATORS[1]!] });
    expect(within(viewer()).getByText(TEASER_VIEW_COPY.rising)).toBeTruthy();
    expect(within(viewer()).queryByTestId('teaser-suggested')).toBeNull();
  });
});
