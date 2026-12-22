import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_MUSIC } from '@sap/shared/preview';
import { createSettingsStore, type SettingsStore } from '../settings/prefs';
import { SettingsContext } from '../settings/useSettings';
import { PreviewMedia, PreviewSoundButton } from './PreviewMedia';
import { previewSongOf, usePreviewSong } from './previewSong';
import { createPreviewSound, usePreviewSound } from './previewSound';

// 2026-12-22 ("sound are on by default"): one sound for every preview. jsdom has no media pipeline: play and pause are spies.

const refuse = (name: string) => Promise.reject(Object.assign(new Error(name), { name }));
let play: ReturnType<typeof vi.fn>;
let pause: ReturnType<typeof vi.fn>;
beforeEach(() => {
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play as unknown as HTMLMediaElement['play']);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause as unknown as HTMLMediaElement['pause']);
});
afterEach(() => vi.restoreAllMocks());
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));
const store = () => createSettingsStore({ storage: null });

describe('the previews’ one sound', () => {
  it('is on by default, off with the Sound setting; a button’s choice stands until the setting changes', () => {
    const settings = store();
    const sound = createPreviewSound(settings);
    const heard = vi.fn();
    const off = sound.subscribe(heard);
    expect(sound.audible()).toBe(true);
    expect(sound.toggle()).toBe(false);
    expect(sound.toggle()).toBe(true);
    expect(sound.toggle()).toBe(false);
    settings.set('sound', false);
    expect(sound.audible()).toBe(false);
    expect(sound.toggle(), 'a tap turns it on for the visit').toBe(true);
    settings.set('sound', true);
    expect(sound.audible(), 'the setting decides again').toBe(true);
    expect(heard).toHaveBeenCalledTimes(6);
    off();
  });

  it('refused by the browser: off until the first tap or key anywhere, which turns it on inside that tap', () => {
    const sound = createPreviewSound(store());
    const states: boolean[] = [];
    const off = sound.subscribe(() => states.push(sound.audible()));
    sound.refused();
    expect(sound.audible()).toBe(false);
    fireEvent.pointerUp(document.body);
    expect(states).toEqual([false, true]);
    fireEvent.click(document.body);
    expect(states, 'nothing more to turn on').toHaveLength(2);
    off();
  });

  it('refused, then a tap on a sound button: on, not on and off again', () => {
    const settings = store();
    let sound: ReturnType<typeof usePreviewSound> | null = null;
    const Probe = () => ((sound = usePreviewSound()), null);
    render(
      <SettingsContext.Provider value={settings}>
        <Probe />
        <PreviewSoundButton title="Moon Hop" />
      </SettingsContext.Provider>,
    );
    act(() => sound!.refused());
    const button = screen.getByTestId('preview-sound');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('is silent while the page is hidden', () => {
    const sound = createPreviewSound(store());
    const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    expect(sound.audible()).toBe(false);
    visible.mockReturnValue('visible');
    expect(sound.audible()).toBe(true);
  });
});

describe('a preview video with sound', () => {
  const box = (settings: SettingsStore, props: Partial<Parameters<typeof PreviewMedia>[0]> = {}) => (
    <SettingsContext.Provider value={settings}>
      <PreviewMedia video="https://media.test/a.mp4" active title="Moon Hop" still={false} {...props} />
    </SettingsContext.Provider>
  );
  const video = () => screen.getByTestId('preview-video') as HTMLVideoElement;

  it('refused with sound, it plays muted and keeps its video; the first tap gives it its sound', async () => {
    play.mockImplementationOnce(() => refuse('NotAllowedError'));
    const onFail = vi.fn();
    render(box(store(), { onFail }));
    await settle();
    expect(play).toHaveBeenCalledTimes(2);
    expect(video().muted).toBe(true);
    expect(onFail).not.toHaveBeenCalled();
    fireEvent.pointerUp(document.body);
    expect(video().muted).toBe(false);
  });

  it('is silent under a sheet, its button still there, and sounds again after', () => {
    const settings = store();
    const { rerender } = render(box(settings));
    expect(video().muted).toBe(false);
    rerender(box(settings, { silent: true }));
    expect(video().muted).toBe(true);
    expect(screen.getByTestId('preview-sound')).toBeDefined();
    rerender(box(settings));
    expect(video().muted).toBe(false);
  });

  it('one choice for every preview: turned off on one, the next starts silent', () => {
    const settings = store();
    const { unmount } = render(box(settings));
    act(() => screen.getByTestId('preview-sound').click());
    unmount();
    render(box(settings));
    expect(video().muted).toBe(true);
  });
});

describe('the song under a silent preview', () => {
  it('is the creator’s pick, else one that goes with the game, always the same for a game', () => {
    const songs = PREVIEW_MUSIC.map((track) => track.id);
    expect(previewSongOf({ id: 'a', tags: ['chill'], song: 'epic' })).toBe('epic');
    expect(previewSongOf({ id: 'a', tags: ['chill'], song: 'not-ours' as never })).toMatch(/^(chill|calm)$/);
    for (const mood of ['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'] as const) {
      const picked = previewSongOf({ id: 'fruitdrop', tags: [mood] });
      expect(songs).toContain(picked);
      expect(previewSongOf({ id: 'fruitdrop', tags: [mood] })).toBe(picked);
    }
    expect(previewSongOf({ id: 'b', tags: [], category: 'quiz' })).toBe('chill');
    expect(previewSongOf({ id: 'b', tags: [] })).toBe('upbeat');
  });

  it('plays on one audio while it may, stops when it may not, and waits for a tap when refused', async () => {
    const settings = store();
    const Song = ({ song, playing }: { song: string | null; playing: boolean }) => {
      usePreviewSong(song, playing, usePreviewSound());
      return <PreviewSoundButton title="Moon Hop" />;
    };
    const view = (song: string | null, playing: boolean) => (
      <SettingsContext.Provider value={settings}>
        <Song song={song} playing={playing} />
      </SettingsContext.Provider>
    );
    const { rerender } = render(view('chill', false));
    expect(play).not.toHaveBeenCalled();
    rerender(view('chill', true));
    const audio = play.mock.contexts[0] as HTMLAudioElement;
    expect(audio.src).toContain('/studio/preview-music/chill.mp3');
    expect(audio.loop).toBe(true);
    expect(audio.volume).toBeGreaterThan(0.3);
    expect(audio.volume).toBeLessThan(0.7);
    act(() => screen.getByTestId('preview-sound').click());
    expect(pause).toHaveBeenCalled();
    play.mockImplementationOnce(() => refuse('NotAllowedError'));
    act(() => screen.getByTestId('preview-sound').click());
    await settle();
    expect(screen.getByTestId('preview-sound').getAttribute('aria-pressed')).toBe('false');
    const before = play.mock.calls.length;
    act(() => void fireEvent.pointerUp(document.body));
    expect(play.mock.calls.length).toBe(before + 1);
    expect(play.mock.contexts.every((el) => el === audio), 'one audio for the app').toBe(true);
    const paused = pause.mock.calls.length;
    rerender(view('chill', false));
    expect(pause.mock.calls.length).toBe(paused + 1);
  });
});
