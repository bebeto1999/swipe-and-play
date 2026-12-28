import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import { TEASER_PHOTO_SHOW_MS, type StoryCreator, type StoryRow } from '@sap/shared/teasers';
import { createSettingsStore } from '../settings/prefs';
import { SettingsContext } from '../settings/useSettings';
import { createReactionsStore } from '../social/reactions';
import { createFollowsStore } from '../social/follows';
import type { CreatorActions } from '../social/CreatorLine';
import { TEASER_PICTURE_WAIT_MS, TEASER_STALL_MS, TEASER_STILL_MS, TEASER_VIEW_COPY, TeaserViewer } from './TeaserViewer';
import { teaserSeenStore } from './teaserState';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const row = (n: number, extra: Partial<StoryRow> = {}): StoryRow => ({
  id: id(n),
  kind: 'video',
  source: 'run',
  game: 'sg-meldrop',
  title: 'Meldrop',
  sticker: 'new-game',
  best: null,
  caption: null,
  video: `teasers/${USER}/${id(n)}.0123abcd.mp4`,
  poster: `teasers/${USER}/${id(n)}.0123abcd.webp`,
  picture: null,
  face: false,
  at: '2026-12-10T09:00:00Z',
  until: '2026-12-11T09:00:00Z',
  mine: false,
  ...extra,
});
const person = (handle: string, adult = true) => ({ handle, avatar: 'a1', house: false, adult, verified: false, photo: null, name: null });
/** A photo story about no game (the photo is its own poster). */
const photo = (n: number, extra: Partial<StoryRow> = {}): StoryRow => row(n, { kind: 'photo', source: 'photo', game: null, title: null, sticker: null, video: null, picture: `teasers/${USER}/${id(n)}.0123abcd.webp`, ...extra });
const CREATORS: StoryCreator[] = [
  { person: person('fatima'), followed: false, rising: true, suggested: false, stories: [row(1), row(2, { sticker: 'beat-my-score', best: 1535 })] },
  { person: person('tia', false), followed: true, rising: false, suggested: false, stories: [row(3, { game: 'sg-hop', title: 'Hop', sticker: null })] },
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the teaser viewer (Part 2)', () => {
  it('shows the creator’s line, one segment per teaser, the sticker over the video, with its sound, and marks it seen', () => {
    const { seen } = setup();
    expect(screen.getByRole('dialog', { name: /fatima/ })).toBeTruthy();
    expect(within(viewer()).getByRole('list').getAttribute('aria-label')).toBe('Story 1 of 2');
    expect(viewer().getAttribute('data-teaser')).toBe(id(1));
    expect(within(viewer()).getAllByRole('listitem')).toHaveLength(2);
    expect(within(viewer()).getByText(TEASER_VIEW_COPY.rising)).toBeTruthy();
    expect(within(viewer()).getByText('3 h')).toBeTruthy();
    expect(within(viewer()).getByTestId('teaser-sticker').textContent).toBe('New game');
    expect((within(viewer()).getByTestId('teaser-video') as HTMLVideoElement).muted).toBe(false);
    expect(within(viewer()).getByTestId('teaser-play').textContent).toBe('Play Meldrop');
    expect(seen.has(id(1))).toBe(true);
    fireEvent.click(within(viewer()).getByTestId('teaser-sound'));
    expect((within(viewer()).getByTestId('teaser-video') as HTMLVideoElement).muted).toBe(true);
    expect(within(viewer()).getByTestId('teaser-sound').getAttribute('aria-pressed')).toBe('false');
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
    expect(props.onReport).toHaveBeenCalledWith(CREATORS[0]?.stories[0], CREATORS[0]);
  });

  it('on one’s own: New story in Follow’s place, and ··· Delete after a word; the last one gone closes it', async () => {
    const mine: StoryCreator[] = [{ person: person('me'), followed: false, rising: false, suggested: false, stories: [row(4, { mine: true })] }];
    const onDelete = vi.fn(async () => true);
    const onMake = vi.fn();
    const { props } = setup({ creators: mine, onDelete, onMake });
    expect(within(viewer()).queryByRole('button', { name: /Follow/ })).toBeNull();
    expect(within(viewer()).getByTestId('teaser-new').textContent).toBe('New story');
    fireEvent.click(within(viewer()).getByTestId('teaser-new'));
    expect(onMake).toHaveBeenCalled();
    fireEvent.click(within(viewer()).getByTestId('teaser-more'));
    expect(within(viewer()).queryByTestId('teaser-report')).toBeNull();
    fireEvent.click(within(viewer()).getByTestId('teaser-delete'));
    expect(within(viewer()).getByTestId('teaser-delete-ask').textContent).toContain('Delete this story? It goes for everyone, now.');
    await act(async () => within(viewer()).getByTestId('teaser-delete-yes').click());
    expect(onDelete).toHaveBeenCalledWith(mine[0]?.stories[0]);
    expect(props.onClose).toHaveBeenCalled();
  });

  it('a delete under way: it says so, a second tap does nothing, and the first answer decides', async () => {
    const mine: StoryCreator[] = [{ person: person('me'), followed: false, rising: false, suggested: false, stories: [row(4, { mine: true }), row(5, { mine: true })] }];
    let answer: (gone: boolean) => void = () => {};
    // As the server: a second request finds no row, and is told no.
    const onDelete = vi.fn(async () => false).mockImplementationOnce(() => new Promise<boolean>((resolve) => (answer = resolve)));
    setup({ creators: mine, onDelete });
    fireEvent.click(within(viewer()).getByTestId('teaser-more'));
    fireEvent.click(within(viewer()).getByTestId('teaser-delete'));
    const yes = within(viewer()).getByTestId('teaser-delete-yes') as HTMLButtonElement;
    // Two taps before the screen has drawn again, and one after.
    act(() => {
      yes.click();
      yes.click();
    });
    expect(yes.disabled).toBe(true);
    expect(yes.textContent).toBe('Deleting…');
    await act(async () => yes.click());
    expect(onDelete).toHaveBeenCalledTimes(1);
    await act(async () => answer(true));
    expect(viewer().getAttribute('data-teaser')).toBe(id(5));
    expect(within(viewer()).getByTestId('teaser-note').textContent).toBe('');
    expect(within(viewer()).queryByTestId('teaser-delete-ask')).toBeNull();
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
    const suggested: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: true, stories: [row(5)] }];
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

describe('the viewer on stories (docs/stories.md, 2026-12-11)', () => {
  /** The frames the viewer's clock runs on, stepped by hand. */
  function clock() {
    let now = 1_000;
    let pending: FrameRequestCallback[] = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => pending.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    return {
      pass(ms: number) {
        now += ms;
        const run = pending;
        pending = [];
        act(() => run.forEach((callback) => callback(now)));
      },
    };
  }

  it('a photo with no game: shown whole, no sound button, no Play, no title, no Like or Share; a swipe up does nothing', () => {
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6)] }];
    const { props } = setup({ creators });
    expect(viewer().getAttribute('data-kind')).toBe('photo');
    expect(viewer().getAttribute('data-game')).toBeNull();
    const picture = within(viewer()).getByTestId('teaser-photo') as HTMLImageElement;
    expect(picture.className).toContain('teaser-view__video--photo');
    expect(picture.getAttribute('src')).toContain(`${id(6)}.0123abcd.webp`);
    expect(picture.alt).toBe('ada’s photo');
    expect(within(viewer()).queryByTestId('teaser-video')).toBeNull();
    expect(within(viewer()).queryByTestId('teaser-sound')).toBeNull();
    expect(within(viewer()).queryByTestId('teaser-play')).toBeNull();
    expect(within(viewer()).queryByText(TEASER_VIEW_COPY.swipe)).toBeNull();
    expect(within(viewer()).queryByTestId('teaser-like')).toBeNull();
    expect(within(viewer()).queryByTestId('teaser-share-game')).toBeNull();
    expect(viewer().textContent).not.toContain('Meldrop');
    // Follow and ··· Report stay.
    expect(within(viewer()).getByRole('button', { name: /Follow/ })).toBeTruthy();
    fireEvent.click(within(viewer()).getByTestId('teaser-more'));
    expect(within(viewer()).getByTestId('teaser-report')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    const media = screen.getByTestId('teaser-media');
    fireEvent.pointerDown(media, { clientX: 150, clientY: 500 });
    fireEvent.pointerUp(media, { clientX: 150, clientY: 300 });
    expect(props.onPlay).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('a photo shows for 5 seconds on the progress bar, then the next story', () => {
    const time = clock();
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6), row(7)] }];
    setup({ creators });
    expect(TEASER_PHOTO_SHOW_MS).toBe(5000);
    expect(viewer().getAttribute('data-teaser')).toBe(id(6));
    fireEvent.load(within(viewer()).getByTestId('teaser-photo'));
    time.pass(2500);
    expect((viewer().querySelector('.teaser-view__fill') as HTMLElement).style.transform).toBe('scaleX(0.5)');
    time.pass(2400);
    expect(viewer().getAttribute('data-teaser'), 'not before 5 s').toBe(id(6));
    time.pass(200);
    expect(viewer().getAttribute('data-teaser')).toBe(id(7));
    expect(within(viewer()).getByTestId('teaser-video')).toBeTruthy();
  });

  it('a photo that takes longer to come than it shows: it is waited for, and seen only once it is there', () => {
    const time = clock();
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6), row(7)] }];
    const { seen } = setup({ creators });
    time.pass(6000);
    time.pass(100);
    expect(viewer().getAttribute('data-teaser'), 'still on its way').toBe(id(6));
    expect(seen.has(id(6))).toBe(false);
    fireEvent.load(within(viewer()).getByTestId('teaser-photo'));
    expect(seen.has(id(6))).toBe(true);
    time.pass(4900);
    expect(viewer().getAttribute('data-teaser')).toBe(id(6));
    time.pass(200);
    expect(viewer().getAttribute('data-teaser')).toBe(id(7));
  });

  it('a photo that never comes says so after a while and gives way, still to be seen; one that comes late shows after all', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const time = clock();
      const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6), photo(7), row(8)] }];
      const { seen } = setup({ creators });
      act(() => void vi.advanceTimersByTime(TEASER_PICTURE_WAIT_MS));
      expect(within(viewer()).getByTestId('teaser-lost').textContent).toBe(TEASER_VIEW_COPY.lost);
      time.pass(5100);
      expect(viewer().getAttribute('data-teaser')).toBe(id(7));
      expect(seen.has(id(6))).toBe(false);
      act(() => void vi.advanceTimersByTime(TEASER_PICTURE_WAIT_MS));
      time.pass(3000);
      fireEvent.load(within(viewer()).getByTestId('teaser-photo'));
      expect(within(viewer()).queryByTestId('teaser-lost')).toBeNull();
      time.pass(4900);
      expect(viewer().getAttribute('data-teaser'), 'its own 5 seconds').toBe(id(7));
      expect(seen.has(id(7))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the app out of sight: the photo’s clock waits', () => {
    const time = clock();
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6), row(7)] }];
    setup({ creators });
    fireEvent.load(within(viewer()).getByTestId('teaser-photo'));
    time.pass(2000);
    const hide = (hidden: boolean) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
    };
    try {
      hide(true);
      time.pass(60_000);
      hide(false);
      time.pass(2900);
      expect(viewer().getAttribute('data-teaser')).toBe(id(6));
      time.pass(200);
      expect(viewer().getAttribute('data-teaser')).toBe(id(7));
    } finally {
      delete (document as { hidden?: boolean }).hidden;
    }
  });

  it('a video that does not start: its cover shows for its whole time, not only for what the wait left', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const time = clock();
      setup();
      time.pass(TEASER_STALL_MS);
      act(() => void vi.advanceTimersByTime(TEASER_STALL_MS));
      fireEvent.load(within(viewer()).getByTestId('teaser-poster'));
      time.pass(TEASER_STILL_MS - 100);
      expect(viewer().getAttribute('data-teaser')).toBe(id(1));
      time.pass(200);
      expect(viewer().getAttribute('data-teaser')).toBe(id(2));
    } finally {
      vi.useRealTimers();
    }
  });

  it('a photo with a tagged game keeps Play <game>, Like and Share', () => {
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6, { game: 'sg-hop', title: 'Hop', sticker: 'devlog' })] }];
    const { props } = setup({ creators });
    expect(viewer().getAttribute('data-game')).toBe('sg-hop');
    expect(within(viewer()).getByTestId('teaser-sticker').textContent).toBe('Devlog');
    fireEvent.click(within(viewer()).getByTestId('teaser-play'));
    expect(props.onPlay).toHaveBeenCalledWith('sg-hop', 'Hop');
    expect(within(viewer()).getByTestId('teaser-like')).toBeTruthy();
    expect(within(viewer()).getByTestId('teaser-share-game')).toBeTruthy();
  });

  it('a video with no game plays as a video, named as the person’s story, with no Play button', () => {
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [row(8, { source: 'import', game: null, title: null, sticker: 'behind-the-scenes' })] }];
    setup({ creators });
    expect(within(viewer()).getByTestId('teaser-video').getAttribute('aria-label')).toBe('ada’s story');
    expect(within(viewer()).getByTestId('teaser-sound')).toBeTruthy();
    expect(within(viewer()).getByTestId('teaser-sticker').textContent).toBe('Behind the scenes');
    expect(within(viewer()).queryByTestId('teaser-play')).toBeNull();
  });

  it('draws the caption as plain text, never as markup', () => {
    const words = '<img src=x onerror=alert(1)> day 3 <b>bold</b>';
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6, { caption: words }), row(7)] }];
    setup({ creators });
    const caption = within(viewer()).getByTestId('teaser-caption');
    expect(caption.textContent).toBe(words);
    expect(caption.children).toHaveLength(0);
    expect(caption.querySelector('img, b')).toBeNull();
    tap(250);
    expect(within(viewer()).queryByTestId('teaser-caption'), 'none on a story without one').toBeNull();
  });

  it('the house’s stories: the house’s name and mark, and Follow by its handle as for anyone', () => {
    const house: StoryCreator[] = [{ person: { handle: HOUSE_HANDLE, avatar: HOUSE_AVATAR, house: true, adult: true, verified: true, photo: null, name: HOUSE_NAME }, followed: false, rising: false, suggested: false, stories: [row(9)] }];
    const { props } = setup({ creators: house });
    expect(screen.getByRole('dialog', { name: new RegExp(`^${HOUSE_NAME}`) })).toBeTruthy();
    expect(viewer().querySelector('.teaser-view__handle')?.textContent, 'no @').toBe(HOUSE_NAME);
    const follow = within(viewer()).getByTestId('follow');
    expect(follow.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(follow);
    expect(props.creatorActions?.follows.has(HOUSE_HANDLE)).toBe(true);
    expect(within(viewer()).getByTestId('follow').getAttribute('aria-pressed')).toBe('true');
    expect(within(viewer()).queryByTestId('teaser-new')).toBeNull();
  });

  it('one’s own stories never show Follow, on the house’s handle either', () => {
    const own: StoryCreator[] = [{ person: { handle: HOUSE_HANDLE, avatar: 'a1', house: true, adult: true, verified: true, photo: null, name: HOUSE_NAME }, followed: false, rising: false, suggested: false, stories: [photo(9, { mine: true })] }];
    setup({ creators: own, onMake: vi.fn(), onDelete: vi.fn(async () => true) });
    expect(within(viewer()).queryByTestId('follow')).toBeNull();
    expect(within(viewer()).getByTestId('teaser-new')).toBeTruthy();
  });
});

// Found live on 2026-12-15: a story's file was refused and the viewer sat on an empty screen.
describe('a story that does not load never leaves an empty screen', () => {
  it('a video that errors gives way to its cover, on the cover\'s 5 second clock', () => {
    setup();
    expect(viewer().getAttribute('data-still')).not.toBe('true');
    fireEvent.error(within(viewer()).getByTestId('teaser-video'));
    expect(within(viewer()).queryByTestId('teaser-video')).toBeNull();
    expect(within(viewer()).getByTestId('teaser-poster')).toBeTruthy();
    expect(within(viewer()).queryByTestId('teaser-lost')).toBeNull();
  });

  it('a video that shows no frame for TEASER_STALL_MS gives way to its cover too; one that plays stays', () => {
    vi.useFakeTimers();
    try {
      setup();
      act(() => void vi.advanceTimersByTime(TEASER_STALL_MS - 100));
      expect(within(viewer()).getByTestId('teaser-video'), 'not before the wait').toBeTruthy();
      act(() => void vi.advanceTimersByTime(200));
      expect(within(viewer()).queryByTestId('teaser-video')).toBeNull();
      expect(within(viewer()).getByTestId('teaser-poster')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
    cleanup();
    vi.useFakeTimers();
    try {
      setup();
      const playing = within(viewer()).getByTestId('teaser-video') as HTMLVideoElement;
      Object.defineProperty(playing, 'readyState', { configurable: true, value: 4 });
      act(() => void vi.advanceTimersByTime(TEASER_STALL_MS + 500));
      expect(within(viewer()).getByTestId('teaser-video'), 'a video with frames is left alone').toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('when the cover does not load either, a plain line says so; a photo the same', () => {
    setup();
    fireEvent.error(within(viewer()).getByTestId('teaser-video'));
    fireEvent.error(within(viewer()).getByTestId('teaser-poster'));
    expect(within(viewer()).getByTestId('teaser-lost').textContent).toBe(TEASER_VIEW_COPY.lost);
    cleanup();
    const creators: StoryCreator[] = [{ person: person('ada'), followed: false, rising: false, suggested: false, stories: [photo(6)] }];
    setup({ creators });
    expect(within(viewer()).queryByTestId('teaser-lost')).toBeNull();
    fireEvent.error(within(viewer()).getByTestId('teaser-photo'));
    expect(within(viewer()).getByTestId('teaser-lost').textContent).toBe(TEASER_VIEW_COPY.lost);
  });
});
