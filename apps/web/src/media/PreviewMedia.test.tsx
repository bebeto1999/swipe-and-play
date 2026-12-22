import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSettingsStore } from '../settings/prefs';
import { SettingsContext } from '../settings/useSettings';
import { PLAY_PREVIEW, PreviewMedia, playPreviewLabel, previewSoundLabel, type PreviewMediaProps } from './PreviewMedia';

// Part 5b: the creator preview's box (the card's media area, Home's posts). jsdom has no media pipeline: play and pause are spies.

const VIDEO = 'https://media.test/creator/u-0123456789ab/preview.0123abcd.mp4';
const POSTER = 'https://media.test/creator/u-0123456789ab/poster.89abcdef.webp';

let play: ReturnType<typeof vi.fn>;
let pause: ReturnType<typeof vi.fn>;
beforeEach(() => {
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as HTMLMediaElement['play']);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause as unknown as HTMLMediaElement['pause']);
});
afterEach(() => vi.restoreAllMocks());

function mount(props: Partial<PreviewMediaProps> = {}) {
  const parentTap = vi.fn();
  const all: PreviewMediaProps = { video: VIDEO, poster: POSTER, active: true, title: 'Moon Hop', still: false, ...props };
  const view = (next: PreviewMediaProps) => (
    <div onClick={parentTap}>
      <PreviewMedia {...next} />
    </div>
  );
  const utils = render(view(all));
  const box = screen.getByTestId('preview-media');
  const video = () => box.querySelector('video');
  const again = (more: Partial<PreviewMediaProps>) => utils.rerender(view({ ...all, ...more }));
  return { ...utils, box, video, parentTap, again };
}

describe('PreviewMedia (part 5b)', () => {
  it('shows the poster first and plays the video with its sound, looping and inline while active', () => {
    const { box, video } = mount();
    const poster = box.querySelector('img.preview-media__poster');
    expect(poster?.getAttribute('src')).toBe(POSTER);
    expect(poster?.getAttribute('alt')).toBe('');
    expect(poster?.getAttribute('crossorigin'), 'the bucket is another origin').toBe('anonymous');
    const el = video();
    if (!el) throw new Error('no video');
    expect(el.getAttribute('src')).toBe(VIDEO);
    expect(el.getAttribute('poster')).toBe(POSTER);
    expect(el.muted, '2026-12-22: sound is on by default').toBe(false);
    expect(el.loop).toBe(true);
    expect(el.playsInline).toBe(true);
    expect(el.getAttribute('preload')).toBe('metadata');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(box.getAttribute('data-state')).toBe('playing');
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('pauses and rewinds when no longer active, and plays again when it is', () => {
    const { box, video, again } = mount({ active: false });
    expect(play).not.toHaveBeenCalled();
    expect(box.getAttribute('data-state')).toBe('paused');
    expect(screen.queryByTestId('preview-sound'), 'no controls off screen').toBeNull();
    again({ active: true });
    expect(play).toHaveBeenCalledTimes(1);
    const el = video()!;
    el.currentTime = 3;
    again({ active: false });
    expect(pause).toHaveBeenCalled();
    expect(el.currentTime).toBe(0);
  });

  it('has a sound toggle, on until tapped, whose tap never reaches the parent; leaving and coming back keeps the choice', () => {
    const { video, parentTap, again } = mount();
    const sound = screen.getByRole('button', { name: previewSoundLabel('Moon Hop') });
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    act(() => sound.click());
    expect(sound.getAttribute('aria-pressed')).toBe('false');
    expect(video()!.muted).toBe(true);
    expect(parentTap).not.toHaveBeenCalled();
    again({ active: false });
    again({ active: true });
    expect(screen.getByRole('button', { name: previewSoundLabel('Moon Hop') }).getAttribute('aria-pressed')).toBe('false');
    expect(video()!.muted).toBe(true);
    act(() => screen.getByTestId('preview-sound').click());
    expect(video()!.muted).toBe(false);
    again({ active: false });
    expect(video()!.muted, 'never heard off screen').toBe(true);
  });

  it('goes quiet when asked: no controls, no sound', () => {
    const { video, again } = mount();
    expect(video()!.muted).toBe(false);
    again({ quiet: true });
    expect(screen.queryByTestId('preview-sound')).toBeNull();
    expect(video()!.muted).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('still (Save data, less motion): the poster and Play preview, no video asked for, until the player taps it', () => {
    const onAsk = vi.fn();
    const { box, video, parentTap } = mount({ still: true, onAsk });
    expect(video()).toBeNull();
    expect(box.getAttribute('data-state')).toBe('waiting');
    expect(box.querySelector('img.preview-media__poster')).not.toBeNull();
    const ask = screen.getByRole('button', { name: playPreviewLabel('Moon Hop') });
    expect(ask.textContent).toBe(PLAY_PREVIEW);
    expect(screen.queryByTestId('preview-sound')).toBeNull();
    act(() => ask.click());
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(parentTap).not.toHaveBeenCalled();
    expect(video()).not.toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('preview-sound')).toBeDefined();
  });

  it('without its own word, waits for a tap when the app’s Save data setting is on', () => {
    const settings = createSettingsStore({ storage: null, savesData: () => true });
    render(
      <SettingsContext.Provider value={settings}>
        <PreviewMedia video={VIDEO} poster={POSTER} active title="Moon Hop" />
      </SettingsContext.Provider>,
    );
    expect(screen.getByTestId('preview-media').getAttribute('data-state')).toBe('waiting');
    act(() => void settings.set('saveData', false));
    expect(screen.getByTestId('preview-media').getAttribute('data-state')).toBe('playing');
  });

  it('says once when the video cannot load, or the browser refuses to play it, and keeps the poster', async () => {
    const onFail = vi.fn();
    const broken = mount({ onFail });
    const el = broken.video()!;
    fireEvent.error(el);
    fireEvent.error(el);
    expect(onFail).toHaveBeenCalledTimes(1);
    expect(onFail).toHaveBeenCalledWith('load');
    expect(broken.video()).toBeNull();
    expect(broken.box.getAttribute('data-state')).toBe('failed');
    expect(screen.queryByTestId('preview-sound')).toBeNull();
    broken.unmount();

    // Refused with sound and refused muted too (a low-power mode): only then the video is given up (previewSound.test.tsx: muted works).
    play.mockImplementation(() => Promise.reject(Object.assign(new Error('no autoplay'), { name: 'NotAllowedError' })));
    const refused = mount({ onFail });
    await act(async () => void (await new Promise((done) => setTimeout(done, 0))));
    play.mockImplementation(() => Promise.resolve());
    expect(onFail).toHaveBeenLastCalledWith('refused');
    expect(refused.box.querySelector('img.preview-media__poster')).not.toBeNull();
    refused.unmount();

    play.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' })));
    const interrupted = mount({ onFail });
    await act(async () => void (await Promise.resolve()));
    expect(onFail).toHaveBeenCalledTimes(2);
    expect(interrupted.box.getAttribute('data-state')).toBe('playing');
  });
});
